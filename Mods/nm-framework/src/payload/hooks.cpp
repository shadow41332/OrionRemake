// NM Inline Hooking - ARM64 trampoline-based function redirect

#include "nm_framework.h"
#include <sys/mman.h>
#include <unistd.h>
#include <stdlib.h>
#include <fcntl.h>

static int make_writable(void* addr, size_t len) {
    uintptr_t page = (uintptr_t)addr & ~0xFFF;
    size_t page_len = ((uintptr_t)addr + len - page + 0xFFF) & ~0xFFF;
    if (mprotect((void*)page, page_len, PROT_READ | PROT_WRITE | PROT_EXEC) == 0) {
        return 0;
    }
    return -1;
}

static int make_executable(void* addr, size_t len) {
    uintptr_t page = (uintptr_t)addr & ~0xFFF;
    size_t page_len = ((uintptr_t)addr + len - page + 0xFFF) & ~0xFFF;
    return mprotect((void*)page, page_len, PROT_READ | PROT_EXEC);
}

int nm_hook_install(struct NmHook* hook, void* target, void* replacement) {
    if (!hook || !target || !replacement) return -1;

    hook->target = target;
    hook->replacement = replacement;
    hook->active = false;

    // Save original bytes
    memcpy(hook->orig_bytes, target, 16);

    // Allocate trampoline (execute original instruction then jump back)
    // We use mmap to get executable memory
    hook->trampoline = mmap(NULL, 4096, PROT_READ | PROT_WRITE | PROT_EXEC,
                           MAP_PRIVATE | MAP_ANONYMOUS, -1, 0);
    if (hook->trampoline == MAP_FAILED) {
        NM_ERR("Failed to allocate trampoline");
        return -1;
    }

    // Build trampoline: original 4 instructions + jump back to target+16
    uint8_t* t = (uint8_t*)hook->trampoline;
    memcpy(t, hook->orig_bytes, 16);
    // LDR X16, [PC, #8]; BR X16; <address of target+16>
    uint8_t jmp_back[] = {
        0x50, 0x00, 0x00, 0x58,  // LDR X16, #8
        0x00, 0x02, 0x1F, 0xD6,  // BR X16
        0x00, 0x00, 0x00, 0x00,
        0x00, 0x00, 0x00, 0x00
    };
    uint64_t back_addr = (uint64_t)target + 16;
    memcpy(jmp_back + 8, &back_addr, 8);
    memcpy(t + 16, jmp_back, 16);

    __builtin___clear_cache((char*)hook->trampoline, (char*)hook->trampoline + 32);

    // Patch target: LDR X16, [PC, #8]; BR X16; <address of replacement>
    uint8_t patch[] = {
        0x50, 0x00, 0x00, 0x58,
        0x00, 0x02, 0x1F, 0xD6,
        0x00, 0x00, 0x00, 0x00,
        0x00, 0x00, 0x00, 0x00
    };
    uint64_t hook_addr = (uint64_t)replacement;
    memcpy(patch + 8, &hook_addr, 8);

    if (make_writable(target, 16) != 0) {
        // Try /proc/self/mem fallback
        int fd = open("/proc/self/mem", O_WRONLY);
        if (fd < 0) {
            munmap(hook->trampoline, 4096);
            return -1;
        }
        lseek(fd, (off_t)(uintptr_t)target, SEEK_SET);
        int w = write(fd, patch, 16);
        close(fd);
        if (w != 16) {
            munmap(hook->trampoline, 4096);
            return -1;
        }
    } else {
        memcpy(target, patch, 16);
        make_executable(target, 16);
    }

    __builtin___clear_cache((char*)target, (char*)target + 16);

    hook->active = true;
    NM_LOG("Hook installed at %p -> %p (trampoline %p)", target, replacement, hook->trampoline);
    return 0;
}

int nm_hook_remove(struct NmHook* hook) {
    if (!hook || !hook->active) return -1;

    if (make_writable(hook->target, 16) == 0) {
        memcpy(hook->target, hook->orig_bytes, 16);
        make_executable(hook->target, 16);
    } else {
        int fd = open("/proc/self/mem", O_WRONLY);
        if (fd < 0) return -1;
        lseek(fd, (off_t)(uintptr_t)hook->target, SEEK_SET);
        write(fd, hook->orig_bytes, 16);
        close(fd);
    }

    __builtin___clear_cache((char*)hook->target, (char*)hook->target + 16);

    if (hook->trampoline && hook->trampoline != MAP_FAILED) {
        munmap(hook->trampoline, 4096);
    }

    hook->active = false;
    NM_LOG("Hook removed at %p", hook->target);
    return 0;
}
