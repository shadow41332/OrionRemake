// NM Injector v2 - ptrace-based .so injector for Android ARM64
// Finds remote functions by parsing ELF symbol tables directly
// from /proc/<pid>/maps, no dlsym dependency on self.
// Works on Android 12+ (Quest 2/3/Pro)

#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>
#include <fcntl.h>
#include <errno.h>
#include <signal.h>
#include <sys/ptrace.h>
#include <sys/wait.h>
#include <sys/mman.h>
#include <sys/uio.h>
#include <elf.h>
#include <limits.h>

#ifndef RTLD_NOW
#define RTLD_NOW 0x00002
#endif

#define TAG "[NM-INJ]"
#define LOG(fmt, ...) fprintf(stderr, TAG " " fmt "\n", ##__VA_ARGS__)

struct arm64_regs {
    uint64_t regs[31];
    uint64_t sp;
    uint64_t pc;
    uint64_t pstate;
};

static int ptrace_getregs(pid_t pid, struct arm64_regs* regs) {
    struct iovec iov = { regs, sizeof(*regs) };
    return ptrace(PTRACE_GETREGSET, pid, (void*)1 /* NT_PRSTATUS */, &iov);
}

static int ptrace_setregs(pid_t pid, struct arm64_regs* regs) {
    struct iovec iov = { regs, sizeof(*regs) };
    return ptrace(PTRACE_SETREGSET, pid, (void*)1, &iov);
}

// Read memory from target process via /proc/pid/mem (more reliable than PEEKDATA)
static ssize_t read_remote(pid_t pid, uintptr_t addr, void* buf, size_t len) {
    char path[64];
    snprintf(path, sizeof(path), "/proc/%d/mem", pid);
    int fd = open(path, O_RDONLY);
    if (fd < 0) return -1;
    ssize_t n = pread(fd, buf, len, (off_t)addr);
    close(fd);
    return n;
}

// Find library base address and file path from /proc/pid/maps
static uintptr_t find_lib_base(pid_t pid, const char* lib_name, char* out_path, size_t path_sz) {
    char maps_path[64];
    char line[1024];
    snprintf(maps_path, sizeof(maps_path), "/proc/%d/maps", pid);
    FILE* f = fopen(maps_path, "r");
    if (!f) return 0;

    uintptr_t base = 0;
    while (fgets(line, sizeof(line), f)) {
        if (strstr(line, lib_name) && strstr(line, "r-xp")) {
            base = strtoull(line, NULL, 16);
            if (out_path) {
                // Extract file path (after the 5th column)
                char* p = line;
                int spaces = 0;
                while (*p && spaces < 5) { if (*p == ' ') { spaces++; while(*(p+1)==' ') p++; } p++; }
                if (*p) {
                    size_t len = strlen(p);
                    if (len > 0 && p[len-1] == '\n') p[len-1] = '\0';
                    while (*p == ' ') p++;
                    snprintf(out_path, path_sz, "%s", p);
                }
            }
            break;
        }
    }
    fclose(f);
    return base;
}

// Find exported symbol in an ELF file by parsing its symbol table
static uintptr_t find_elf_symbol(const char* elf_path, const char* sym_name) {
    int fd = open(elf_path, O_RDONLY);
    if (fd < 0) return 0;

    Elf64_Ehdr ehdr;
    if (read(fd, &ehdr, sizeof(ehdr)) != sizeof(ehdr)) { close(fd); return 0; }
    if (memcmp(ehdr.e_ident, ELFMAG, SELFMAG) != 0) { close(fd); return 0; }

    // Read section headers
    Elf64_Shdr* shdrs = (Elf64_Shdr*)malloc(ehdr.e_shnum * sizeof(Elf64_Shdr));
    if (!shdrs) { close(fd); return 0; }
    pread(fd, shdrs, ehdr.e_shnum * sizeof(Elf64_Shdr), ehdr.e_shoff);

    uintptr_t result = 0;

    // Find .dynsym and .dynstr
    for (int i = 0; i < ehdr.e_shnum; i++) {
        if (shdrs[i].sh_type != SHT_DYNSYM) continue;

        Elf64_Shdr* symtab = &shdrs[i];
        Elf64_Shdr* strtab = &shdrs[symtab->sh_link];

        // Read string table
        char* strings = (char*)malloc(strtab->sh_size);
        if (!strings) continue;
        pread(fd, strings, strtab->sh_size, strtab->sh_offset);

        // Read symbol table
        int sym_count = symtab->sh_size / sizeof(Elf64_Sym);
        Elf64_Sym* syms = (Elf64_Sym*)malloc(symtab->sh_size);
        if (!syms) { free(strings); continue; }
        pread(fd, syms, symtab->sh_size, symtab->sh_offset);

        for (int j = 0; j < sym_count; j++) {
            if (syms[j].st_name == 0) continue;
            if (syms[j].st_value == 0) continue;
            const char* name = strings + syms[j].st_name;
            if (strcmp(name, sym_name) == 0) {
                result = syms[j].st_value;
                break;
            }
        }

        free(syms);
        free(strings);
        if (result) break;
    }

    free(shdrs);
    close(fd);
    return result;
}

// Find function address in remote process by parsing ELF directly
static uintptr_t find_remote_func_elf(pid_t pid, const char* lib_name, const char* func_name) {
    char lib_path[512] = {0};
    uintptr_t base = find_lib_base(pid, lib_name, lib_path, sizeof(lib_path));
    if (!base || !lib_path[0]) {
        LOG("Library %s not found in PID %d maps", lib_name, pid);
        return 0;
    }

    uintptr_t sym_offset = find_elf_symbol(lib_path, func_name);
    if (!sym_offset) {
        LOG("Symbol %s not found in %s", func_name, lib_path);
        return 0;
    }

    return base + sym_offset;
}

static long ptrace_call(pid_t pid, uintptr_t func_addr, uintptr_t* args, int nargs,
                         struct arm64_regs* save) {
    struct arm64_regs regs;
    if (ptrace_getregs(pid, &regs) < 0) {
        LOG("getregs failed: %s", strerror(errno));
        return -1;
    }
    memcpy(save, &regs, sizeof(regs));

    for (int i = 0; i < nargs && i < 8; i++) {
        regs.regs[i] = args[i];
    }

    regs.pc = func_addr;
    regs.regs[30] = 0; // LR = 0, causes SIGSEGV on return

    if (ptrace_setregs(pid, &regs) < 0) {
        LOG("setregs failed: %s", strerror(errno));
        return -1;
    }

    if (ptrace(PTRACE_CONT, pid, NULL, NULL) < 0) {
        LOG("PTRACE_CONT failed: %s", strerror(errno));
        return -1;
    }

    int status;
    waitpid(pid, &status, 0);

    ptrace_getregs(pid, &regs);
    long ret = (long)regs.regs[0];

    // Restore
    ptrace_setregs(pid, save);
    return ret;
}

static void usage(const char* argv0) {
    fprintf(stderr, "Usage: %s -p <pid> -s <payload.so>\n", argv0);
    fprintf(stderr, "  -p <pid>     Target process PID\n");
    fprintf(stderr, "  -s <so>      Path to .so payload to inject\n");
    fprintf(stderr, "  -P <pkg>     Find PID by package name\n");
}

int main(int argc, char** argv) {
    pid_t pid = 0;
    const char* so_path = NULL;
    const char* pkg_name = NULL;

    LOG("NM Injector v2");

    for (int i = 1; i < argc; i++) {
        if (!strcmp(argv[i], "-p") && i+1 < argc) pid = atoi(argv[++i]);
        else if (!strcmp(argv[i], "-s") && i+1 < argc) so_path = argv[++i];
        else if (!strcmp(argv[i], "-P") && i+1 < argc) pkg_name = argv[++i];
    }

    if (pkg_name && !pid) {
        LOG("Finding PID for %s...", pkg_name);
        char cmd[256];
        snprintf(cmd, sizeof(cmd), "pidof %s", pkg_name);
        FILE* f = popen(cmd, "r");
        if (f) {
            fscanf(f, "%d", &pid);
            pclose(f);
        }
        if (pid <= 0) {
            LOG("Process not found");
            return 1;
        }
        LOG("Found PID: %d", pid);
    }

    if (!pid || !so_path) { usage(argv[0]); return 1; }

    if (access(so_path, R_OK) != 0) {
        LOG("Cannot read %s: %s", so_path, strerror(errno));
        return 1;
    }

    char abs_path[PATH_MAX];
    if (!realpath(so_path, abs_path)) {
        LOG("realpath failed: %s", strerror(errno));
        return 1;
    }

    LOG("Target PID: %d", pid);
    LOG("Payload: %s", abs_path);

    // Set SELinux permissive (best effort)
    system("setenforce 0 2>/dev/null");

    // Check process alive
    if (kill(pid, 0) != 0) {
        LOG("Process %d not alive", pid);
        return 1;
    }

    // Find remote functions by ELF parsing (no dlsym on self)
    LOG("Resolving remote functions...");

    // Try multiple dlopen symbol names (varies by Android version)
    const char* dlopen_names[] = {
        "__loader_dlopen", "dlopen", "__dl__Z9do_dlopenPKciPK17android_dlextinfoPKv", NULL
    };
    uintptr_t remote_dlopen = 0;
    for (int i = 0; dlopen_names[i]; i++) {
        remote_dlopen = find_remote_func_elf(pid, "linker64", dlopen_names[i]);
        if (remote_dlopen) {
            LOG("Found %s at 0x%lx", dlopen_names[i], (unsigned long)remote_dlopen);
            break;
        }
    }
    if (!remote_dlopen) {
        // Try libdl.so
        remote_dlopen = find_remote_func_elf(pid, "libdl.so", "dlopen");
        if (remote_dlopen) LOG("Found dlopen in libdl at 0x%lx", (unsigned long)remote_dlopen);
    }
    if (!remote_dlopen) {
        LOG("ERROR: Cannot find dlopen in target");
        return 4;
    }

    uintptr_t remote_mmap = find_remote_func_elf(pid, "libc.so", "mmap");
    if (!remote_mmap) {
        // Try mmap64
        remote_mmap = find_remote_func_elf(pid, "libc.so", "mmap64");
    }
    if (!remote_mmap) {
        LOG("ERROR: Cannot find mmap in target");
        return 4;
    }
    LOG("Found mmap at 0x%lx", (unsigned long)remote_mmap);

    uintptr_t remote_munmap = find_remote_func_elf(pid, "libc.so", "munmap");

    // Attach
    LOG("Attaching to PID %d...", pid);
    if (ptrace(PTRACE_ATTACH, pid, NULL, NULL) < 0) {
        LOG("PTRACE_ATTACH failed: %s", strerror(errno));
        if (errno == EPERM) {
            LOG("Permission denied. Is SELinux enforcing? Try: setenforce 0");
        }
        return 1;
    }

    int status;
    if (waitpid(pid, &status, 0) < 0) {
        LOG("waitpid failed: %s", strerror(errno));
        ptrace(PTRACE_DETACH, pid, NULL, NULL);
        return 1;
    }

    if (!WIFSTOPPED(status)) {
        LOG("Process did not stop (status=0x%x)", status);
        ptrace(PTRACE_DETACH, pid, NULL, NULL);
        return 1;
    }
    LOG("Attached (stopped by signal %d)", WSTOPSIG(status));

    // Find a writable memory region to write .so path into (no mmap needed)
    struct arm64_regs save_regs;
    uintptr_t remote_buf = 0;

    // Strategy 1: Find a RW region in the target's maps (stack, heap, or data segment)
    char maps_path[64];
    snprintf(maps_path, sizeof(maps_path), "/proc/%d/maps", pid);
    FILE* maps = fopen(maps_path, "r");
    if (maps) {
        char line[512];
        while (fgets(line, sizeof(line), maps)) {
            uintptr_t start, end;
            char perms[8];
            if (sscanf(line, "%lx-%lx %4s", &start, &end, perms) == 3) {
                // Need rw- region with enough space, prefer [stack] or [heap] or anon
                if (perms[0] == 'r' && perms[1] == 'w' && (end - start) >= 0x1000) {
                    // Use the END of the region minus 512 bytes to avoid clobbering active data
                    // Pick a spot at the end of the writable region
                    remote_buf = end - 0x200;
                    // Prefer regions that look like stack or heap (high addresses, anonymous)
                    if (strstr(line, "[stack]") || strstr(line, "[heap]") ||
                        (start > 0x7000000000UL && !strstr(line, ".so"))) {
                        LOG("Using RW region: %s", line);
                        break;
                    }
                }
            }
        }
        fclose(maps);
    }

    if (!remote_buf) {
        // Strategy 2: Try mmap as fallback
        LOG("No suitable RW region found, trying mmap...");
        uintptr_t mmap_args[6] = {
            0, 0x1000,
            PROT_READ | PROT_WRITE,
            MAP_PRIVATE | MAP_ANONYMOUS,
            (uintptr_t)-1, 0
        };
        remote_buf = (uintptr_t)ptrace_call(pid, remote_mmap, mmap_args, 6, &save_regs);
        if (remote_buf == 0 || remote_buf == (uintptr_t)-1) {
            LOG("Remote mmap also failed (returned 0x%lx)", (unsigned long)remote_buf);
            ptrace(PTRACE_DETACH, pid, NULL, NULL);
            return 5;
        }
    }
    LOG("Remote buffer at 0x%lx", (unsigned long)remote_buf);

    // Write .so path via PTRACE_POKEDATA
    size_t path_len = strlen(abs_path) + 1;
    for (size_t i = 0; i < path_len; i += sizeof(long)) {
        long val = 0;
        size_t chunk = (path_len - i >= sizeof(long)) ? sizeof(long) : (path_len - i);
        memcpy(&val, abs_path + i, chunk);
        if (ptrace(PTRACE_POKEDATA, pid, (void*)(remote_buf + i), (void*)val) < 0) {
            LOG("POKEDATA failed at +%zu: %s", i, strerror(errno));
            ptrace(PTRACE_DETACH, pid, NULL, NULL);
            return 5;
        }
    }

    // Call dlopen
    LOG("Calling dlopen(\"%s\", RTLD_NOW)...", abs_path);
    uintptr_t dlopen_args[3] = { (uintptr_t)remote_buf, RTLD_NOW, 0 };
    long handle = ptrace_call(pid, remote_dlopen, dlopen_args, 3, &save_regs);

    if (handle == 0) {
        LOG("dlopen returned NULL");
        // Try dlerror
        uintptr_t remote_dlerror = find_remote_func_elf(pid, "linker64", "__loader_dlerror");
        if (!remote_dlerror) remote_dlerror = find_remote_func_elf(pid, "linker64", "dlerror");
        if (!remote_dlerror) remote_dlerror = find_remote_func_elf(pid, "libdl.so", "dlerror");
        if (remote_dlerror) {
            uintptr_t no_args[1] = {0};
            long err_ptr = ptrace_call(pid, remote_dlerror, no_args, 0, &save_regs);
            if (err_ptr > 0) {
                char err_buf[256] = {0};
                for (size_t i = 0; i < sizeof(err_buf) - 8; i += sizeof(long)) {
                    errno = 0;
                    long val = ptrace(PTRACE_PEEKDATA, pid, (void*)(err_ptr + i), NULL);
                    if (errno) break;
                    memcpy(err_buf + i, &val, sizeof(long));
                    if (memchr(&val, 0, sizeof(long))) break;
                }
                LOG("dlerror: %s", err_buf);
            }
        }
        // Cleanup
        if (remote_munmap) {
            uintptr_t mu_args[2] = { (uintptr_t)remote_buf, 0x1000 };
            ptrace_call(pid, remote_munmap, mu_args, 2, &save_regs);
        }
        ptrace(PTRACE_DETACH, pid, NULL, NULL);
        return 3;
    }

    LOG("SUCCESS: dlopen returned handle 0x%lx", (unsigned long)handle);

    // Cleanup remote buffer
    if (remote_munmap) {
        uintptr_t mu_args[2] = { (uintptr_t)remote_buf, 0x1000 };
        ptrace_call(pid, remote_munmap, mu_args, 2, &save_regs);
    }

    ptrace(PTRACE_DETACH, pid, NULL, NULL);
    LOG("Detached. Payload running.");
    return 0;
}
