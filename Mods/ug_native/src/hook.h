#ifndef NM_HOOK_H
#define NM_HOOK_H

#include <stdint.h>
#include <sys/mman.h>
#include <string.h>
#include <android/log.h>

#define HOOK_TAG "NMHook"
#define HOOK_LOG(...) __android_log_print(ANDROID_LOG_INFO, HOOK_TAG, __VA_ARGS__)

/* ARM64 inline hook: overwrites the first 16 bytes of target with a branch to replacement.
   Saves the original 16 bytes in trampoline (caller must allocate 32 bytes, RWX).
   trampoline layout: [original 16 bytes] [branch back to target+16] */

static inline int nm_hook(void *target, void *replacement, void *trampoline) {
    if (!target || !replacement) return -1;

    uintptr_t page = (uintptr_t)target & ~0xFFFUL;
    if (mprotect((void*)page, 0x2000, PROT_READ | PROT_WRITE | PROT_EXEC) != 0) {
        HOOK_LOG("mprotect RWX failed for %p", target);
        return -1;
    }

    /* save original bytes to trampoline */
    if (trampoline) {
        uintptr_t tp = (uintptr_t)trampoline & ~0xFFFUL;
        mprotect((void*)tp, 0x2000, PROT_READ | PROT_WRITE | PROT_EXEC);

        memcpy(trampoline, target, 16);
        /* write branch back: LDR X16, [PC, #8]; BR X16; <addr> */
        uint32_t *t = (uint32_t*)((uint8_t*)trampoline + 16);
        t[0] = 0x58000050; /* LDR X16, [PC, #8] */
        t[1] = 0xD61F0200; /* BR X16 */
        uintptr_t ret_addr = (uintptr_t)target + 16;
        memcpy(&t[2], &ret_addr, 8);

        __builtin___clear_cache(trampoline, (uint8_t*)trampoline + 32);
    }

    /* write hook: LDR X16, [PC, #8]; BR X16; <replacement_addr> */
    uint32_t stub[4];
    stub[0] = 0x58000050; /* LDR X16, [PC, #8] */
    stub[1] = 0xD61F0200; /* BR X16 */
    uintptr_t rep = (uintptr_t)replacement;
    memcpy(&stub[2], &rep, 8);

    memcpy(target, stub, 16);
    __builtin___clear_cache(target, (uint8_t*)target + 16);

    mprotect((void*)page, 0x2000, PROT_READ | PROT_EXEC);
    return 0;
}

/* simple replace: just overwrite with branch, no trampoline */
static inline int nm_replace(void *target, void *replacement) {
    return nm_hook(target, replacement, NULL);
}

/* patch to return a constant integer */
static inline int nm_patch_ret_int(void *target, int val) {
    if (!target) return -1;
    uintptr_t page = (uintptr_t)target & ~0xFFFUL;
    if (mprotect((void*)page, 0x2000, PROT_READ | PROT_WRITE | PROT_EXEC) != 0)
        return -1;

    uint32_t code[2];
    /* MOV W0, #val; RET */
    if (val >= 0 && val < 65536) {
        code[0] = 0x52800000 | ((val & 0xFFFF) << 5); /* MOV W0, #imm16 */
    } else {
        code[0] = 0x52800000; /* MOV W0, #0 */
    }
    code[1] = 0xD65F03C0; /* RET */

    /* atomic 64-bit store for safety */
    uint64_t combined;
    memcpy(&combined, code, 8);
    *(volatile uint64_t*)target = combined;

    __builtin___clear_cache(target, (uint8_t*)target + 8);
    mprotect((void*)page, 0x2000, PROT_READ | PROT_EXEC);
    return 0;
}

/* patch to return void (just RET) */
static inline int nm_patch_ret_void(void *target) {
    if (!target) return -1;
    uintptr_t page = (uintptr_t)target & ~0xFFFUL;
    if (mprotect((void*)page, 0x2000, PROT_READ | PROT_WRITE | PROT_EXEC) != 0)
        return -1;

    uint32_t ret = 0xD65F03C0; /* RET */
    *(volatile uint32_t*)target = ret;
    __builtin___clear_cache(target, (uint8_t*)target + 4);
    mprotect((void*)page, 0x2000, PROT_READ | PROT_EXEC);
    return 0;
}

#endif
