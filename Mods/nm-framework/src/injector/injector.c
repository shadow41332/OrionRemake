// NM Injector - ptrace-based .so injector for Android ARM64
// Attaches to target process, allocates memory, writes dlopen shellcode,
// loads our payload .so, then detaches cleanly.

#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>
#include <fcntl.h>
#include <errno.h>
#include <signal.h>
#include <dlfcn.h>
#include <sys/ptrace.h>
#include <sys/wait.h>
#include <sys/mman.h>
#include <sys/user.h>
#include <linux/elf.h>
#include <sys/uio.h>

#define TAG "[NM-INJ]"
#define LOG(fmt, ...) fprintf(stderr, TAG " " fmt "\n", ##__VA_ARGS__)

// ARM64 register context
struct arm64_regs {
    uint64_t regs[31];
    uint64_t sp;
    uint64_t pc;
    uint64_t pstate;
};

static int ptrace_getregs(pid_t pid, struct arm64_regs* regs) {
    struct iovec iov = { regs, sizeof(*regs) };
    return ptrace(PTRACE_GETREGSET, pid, (void*)NT_PRSTATUS, &iov);
}

static int ptrace_setregs(pid_t pid, struct arm64_regs* regs) {
    struct iovec iov = { regs, sizeof(*regs) };
    return ptrace(PTRACE_SETREGSET, pid, (void*)NT_PRSTATUS, &iov);
}

static long ptrace_call(pid_t pid, uintptr_t func_addr, uintptr_t* args, int nargs,
                         struct arm64_regs* save) {
    struct arm64_regs regs;
    ptrace_getregs(pid, &regs);
    memcpy(save, &regs, sizeof(regs));

    // ARM64 calling convention: x0-x7 for first 8 args
    for (int i = 0; i < nargs && i < 8; i++) {
        regs.regs[i] = args[i];
    }

    regs.pc = func_addr;
    // Set LR to 0 so we get a SIGSEGV when the function returns
    regs.regs[30] = 0;

    ptrace_setregs(pid, &regs);

    if (ptrace(PTRACE_CONT, pid, NULL, NULL) < 0) {
        LOG("PTRACE_CONT failed: %s", strerror(errno));
        return -1;
    }

    int status;
    waitpid(pid, &status, 0);

    // Get return value from x0
    ptrace_getregs(pid, &regs);
    long ret = (long)regs.regs[0];

    // Restore original registers
    ptrace_setregs(pid, save);
    return ret;
}

// Find a function address in the target process by finding the library base
// and computing the offset from our own process
static uintptr_t find_remote_func(pid_t pid, const char* lib_name, void* local_func) {
    char path[256];
    char line[512];
    uintptr_t local_base = 0, remote_base = 0;

    // Find local base
    FILE* f = fopen("/proc/self/maps", "r");
    if (f) {
        while (fgets(line, sizeof(line), f)) {
            if (strstr(line, lib_name) && strstr(line, "r-xp")) {
                local_base = strtoull(line, NULL, 16);
                break;
            }
        }
        fclose(f);
    }

    // Find remote base
    snprintf(path, sizeof(path), "/proc/%d/maps", pid);
    f = fopen(path, "r");
    if (f) {
        while (fgets(line, sizeof(line), f)) {
            if (strstr(line, lib_name) && strstr(line, "r-xp")) {
                remote_base = strtoull(line, NULL, 16);
                break;
            }
        }
        fclose(f);
    }

    if (!local_base || !remote_base) return 0;
    return remote_base + ((uintptr_t)local_func - local_base);
}

// Wait for a library to appear in the target's maps
static int wait_for_lib(pid_t pid, const char* lib_name, int timeout_sec) {
    char path[256];
    char line[512];
    snprintf(path, sizeof(path), "/proc/%d/maps", pid);

    for (int i = 0; i < timeout_sec * 10; i++) {
        FILE* f = fopen(path, "r");
        if (!f) return 0;
        while (fgets(line, sizeof(line), f)) {
            if (strstr(line, lib_name)) {
                fclose(f);
                return 1;
            }
        }
        fclose(f);
        usleep(100000); // 100ms
    }
    return 0;
}

static pid_t find_pid(const char* pkg) {
    char cmdline[256];
    char path[128];
    for (int tries = 0; tries < 3; tries++) {
        // Try pidof first
        char cmd[256];
        snprintf(cmd, sizeof(cmd), "pidof %s 2>/dev/null", pkg);
        FILE* f = popen(cmd, "r");
        if (f) {
            pid_t pid = 0;
            if (fscanf(f, "%d", &pid) == 1 && pid > 0) {
                pclose(f);
                return pid;
            }
            pclose(f);
        }
        sleep(1);
    }
    return 0;
}

static void usage(const char* argv0) {
    fprintf(stderr, "Usage: %s -p <pid> -s <payload.so> [-w <lib>] [-t <timeout>]\n", argv0);
    fprintf(stderr, "  -p <pid>     Target process PID\n");
    fprintf(stderr, "  -s <so>      Path to .so payload to inject\n");
    fprintf(stderr, "  -w <lib>     Wait for this library before injecting (e.g. libil2cpp.so)\n");
    fprintf(stderr, "  -t <sec>     Timeout for library wait (default 120)\n");
    fprintf(stderr, "  -P <pkg>     Find PID by package name\n");
}

int main(int argc, char** argv) {
    pid_t pid = 0;
    const char* so_path = NULL;
    const char* wait_lib = NULL;
    const char* pkg_name = NULL;
    int timeout = 120;

    for (int i = 1; i < argc; i++) {
        if (!strcmp(argv[i], "-p") && i+1 < argc) pid = atoi(argv[++i]);
        else if (!strcmp(argv[i], "-s") && i+1 < argc) so_path = argv[++i];
        else if (!strcmp(argv[i], "-w") && i+1 < argc) wait_lib = argv[++i];
        else if (!strcmp(argv[i], "-t") && i+1 < argc) timeout = atoi(argv[++i]);
        else if (!strcmp(argv[i], "-P") && i+1 < argc) pkg_name = argv[++i];
    }

    if (pkg_name && !pid) {
        LOG("Finding PID for %s...", pkg_name);
        pid = find_pid(pkg_name);
        if (!pid) {
            LOG("Could not find process %s", pkg_name);
            return 1;
        }
        LOG("Found PID: %d", pid);
    }

    if (!pid || !so_path) {
        usage(argv[0]);
        return 1;
    }

    // Verify .so exists
    if (access(so_path, R_OK) != 0) {
        LOG("Cannot read %s: %s", so_path, strerror(errno));
        return 1;
    }

    // Get absolute path
    char abs_path[PATH_MAX];
    if (!realpath(so_path, abs_path)) {
        LOG("realpath failed: %s", strerror(errno));
        return 1;
    }

    LOG("Target PID: %d", pid);
    LOG("Payload: %s", abs_path);

    // Wait for library if requested
    if (wait_lib) {
        LOG("Waiting for %s (timeout %ds)...", wait_lib, timeout);
        if (!wait_for_lib(pid, wait_lib, timeout)) {
            LOG("Timeout waiting for %s", wait_lib);
            return 2;
        }
        LOG("%s found in target maps", wait_lib);
        // Extra delay for metadata init
        usleep(2000000);
    }

    // Check process is alive
    if (kill(pid, 0) != 0) {
        LOG("Process %d is not alive", pid);
        return 1;
    }

    // Attach
    LOG("Attaching...");
    if (ptrace(PTRACE_ATTACH, pid, NULL, NULL) < 0) {
        LOG("PTRACE_ATTACH failed: %s", strerror(errno));
        return 1;
    }

    int status;
    // Wait for stop with timeout
    for (int i = 0; i < 50; i++) {
        int ret = waitpid(pid, &status, WNOHANG);
        if (ret > 0) break;
        if (ret < 0) {
            LOG("waitpid failed: %s", strerror(errno));
            ptrace(PTRACE_DETACH, pid, NULL, NULL);
            return 1;
        }
        usleep(100000);
    }

    if (!WIFSTOPPED(status)) {
        LOG("Process did not stop after attach");
        ptrace(PTRACE_DETACH, pid, NULL, NULL);
        return 1;
    }
    LOG("Attached");

    // Find dlopen in target
    void* local_dlopen = dlsym(RTLD_DEFAULT, "__loader_dlopen");
    if (!local_dlopen) local_dlopen = dlsym(RTLD_DEFAULT, "dlopen");
    if (!local_dlopen) {
        LOG("Cannot find dlopen locally");
        ptrace(PTRACE_DETACH, pid, NULL, NULL);
        return 1;
    }

    uintptr_t remote_dlopen = find_remote_func(pid, "linker64", local_dlopen);
    if (!remote_dlopen) {
        // Try libc/libdl
        remote_dlopen = find_remote_func(pid, "libdl.so", local_dlopen);
    }
    if (!remote_dlopen) {
        LOG("Cannot find dlopen in target");
        ptrace(PTRACE_DETACH, pid, NULL, NULL);
        return 1;
    }
    LOG("Remote dlopen at 0x%lx", (unsigned long)remote_dlopen);

    // Find mmap in target for allocating string space
    uintptr_t remote_mmap = find_remote_func(pid, "libc.so", (void*)mmap);
    if (!remote_mmap) {
        LOG("Cannot find mmap in target");
        ptrace(PTRACE_DETACH, pid, NULL, NULL);
        return 1;
    }

    // Allocate memory in target for the path string
    struct arm64_regs save_regs;
    uintptr_t mmap_args[6] = {
        0,                  // addr
        0x1000,             // length (4KB page)
        PROT_READ | PROT_WRITE,
        MAP_PRIVATE | MAP_ANONYMOUS,
        (uintptr_t)-1,     // fd
        0                   // offset
    };
    long remote_buf = ptrace_call(pid, remote_mmap, mmap_args, 6, &save_regs);
    if (remote_buf == -1 || remote_buf == 0) {
        LOG("Remote mmap failed");
        ptrace(PTRACE_DETACH, pid, NULL, NULL);
        return 1;
    }
    LOG("Allocated buffer at 0x%lx", (unsigned long)remote_buf);

    // Write the .so path into the remote buffer using PTRACE_POKEDATA
    size_t path_len = strlen(abs_path) + 1;
    for (size_t i = 0; i < path_len; i += sizeof(long)) {
        long val = 0;
        memcpy(&val, abs_path + i, (path_len - i >= sizeof(long)) ? sizeof(long) : (path_len - i));
        if (ptrace(PTRACE_POKEDATA, pid, remote_buf + i, val) < 0) {
            LOG("POKEDATA failed at offset %zu: %s", i, strerror(errno));
            ptrace(PTRACE_DETACH, pid, NULL, NULL);
            return 1;
        }
    }

    // Call dlopen(path, RTLD_NOW)
    LOG("Calling dlopen(\"%s\", RTLD_NOW)...", abs_path);
    uintptr_t dlopen_args[2] = { (uintptr_t)remote_buf, RTLD_NOW };
    long handle = ptrace_call(pid, remote_dlopen, dlopen_args, 2, &save_regs);

    if (handle == 0) {
        LOG("dlopen returned NULL (injection failed)");
        // Try to get dlerror
        uintptr_t remote_dlerror = find_remote_func(pid, "linker64", dlsym(RTLD_DEFAULT, "dlerror"));
        if (remote_dlerror) {
            uintptr_t no_args[1] = {0};
            long err_ptr = ptrace_call(pid, remote_dlerror, no_args, 0, &save_regs);
            if (err_ptr) {
                // Read error string
                char err_buf[256] = {0};
                for (size_t i = 0; i < sizeof(err_buf) - 8; i += sizeof(long)) {
                    long val = ptrace(PTRACE_PEEKDATA, pid, err_ptr + i, NULL);
                    memcpy(err_buf + i, &val, sizeof(long));
                    if (memchr(&val, 0, sizeof(long))) break;
                }
                LOG("dlerror: %s", err_buf);
            }
        }
        ptrace(PTRACE_DETACH, pid, NULL, NULL);
        return 3;
    }

    LOG("dlopen returned handle 0x%lx - INJECTED", (unsigned long)handle);

    // Free the allocated buffer
    uintptr_t remote_munmap = find_remote_func(pid, "libc.so", (void*)munmap);
    if (remote_munmap) {
        uintptr_t munmap_args[2] = { (uintptr_t)remote_buf, 0x1000 };
        ptrace_call(pid, remote_munmap, munmap_args, 2, &save_regs);
    }

    // Detach
    ptrace(PTRACE_DETACH, pid, NULL, NULL);
    LOG("Detached. Payload running in target.");

    return 0;
}
