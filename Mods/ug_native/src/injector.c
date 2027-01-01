/*
 * NM Injector - ptrace-based .so injection for Android ARM64
 * Null Meridian Interactive
 *
 * Usage: nm_injector --package <pkg> --payload <path_to_so> [--wait <seconds>]
 */
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>
#include <fcntl.h>
#include <dirent.h>
#include <errno.h>
#include <signal.h>
#include <dlfcn.h>
#include <sys/ptrace.h>
#include <sys/wait.h>
#include <sys/mman.h>
#include <sys/uio.h>
#include <linux/elf.h>

#define TAG "[NM-INJ]"
#define LOG(fmt, ...) fprintf(stderr, TAG " " fmt "\n", ##__VA_ARGS__)

static pid_t find_pid(const char *pkg) {
    DIR *d = opendir("/proc");
    if (!d) return -1;
    struct dirent *e;
    char buf[512];
    while ((e = readdir(d))) {
        if (e->d_type != DT_DIR) continue;
        int p = atoi(e->d_name);
        if (p <= 0) continue;
        snprintf(buf, sizeof(buf), "/proc/%d/cmdline", p);
        int fd = open(buf, O_RDONLY);
        if (fd < 0) continue;
        int n = read(fd, buf, sizeof(buf) - 1);
        close(fd);
        if (n <= 0) continue;
        buf[n] = 0;
        if (strcmp(buf, pkg) == 0) {
            closedir(d);
            return (pid_t)p;
        }
    }
    closedir(d);
    return -1;
}

static int wait_for_lib(pid_t pid, const char *lib, int timeout_s) {
    char path[64];
    snprintf(path, sizeof(path), "/proc/%d/maps", pid);
    for (int i = 0; i < timeout_s * 5; i++) {
        if (kill(pid, 0) != 0) return -1;
        FILE *f = fopen(path, "r");
        if (!f) { usleep(200000); continue; }
        char line[512];
        while (fgets(line, sizeof(line), f)) {
            if (strstr(line, lib)) {
                fclose(f);
                return 0;
            }
        }
        fclose(f);
        usleep(200000);
    }
    return -1;
}

static unsigned long find_remote_func(pid_t pid, const char *lib_name, const char *func_name) {
    unsigned long local_lib = 0, remote_lib = 0;
    char line[512];

    void *handle = dlopen(lib_name, RTLD_NOW);
    if (!handle) return 0;
    void *local_func = dlsym(handle, func_name);
    if (!local_func) { dlclose(handle); return 0; }

    FILE *f = fopen("/proc/self/maps", "r");
    if (!f) { dlclose(handle); return 0; }
    while (fgets(line, sizeof(line), f)) {
        if (strstr(line, lib_name)) {
            local_lib = strtoul(line, NULL, 16);
            break;
        }
    }
    fclose(f);

    char rpath[64];
    snprintf(rpath, sizeof(rpath), "/proc/%d/maps", pid);
    f = fopen(rpath, "r");
    if (!f) { dlclose(handle); return 0; }
    while (fgets(line, sizeof(line), f)) {
        if (strstr(line, lib_name)) {
            remote_lib = strtoul(line, NULL, 16);
            break;
        }
    }
    fclose(f);
    dlclose(handle);

    if (!local_lib || !remote_lib) return 0;
    return (unsigned long)local_func - local_lib + remote_lib;
}

static int inject_so(pid_t pid, const char *so_path) {
    struct iovec iov;
    struct user_pt_regs regs, saved_regs;
    iov.iov_base = &regs;
    iov.iov_len = sizeof(regs);

    if (ptrace(PTRACE_ATTACH, pid, NULL, NULL) < 0) {
        LOG("ptrace attach failed: %s", strerror(errno));
        return -1;
    }

    int status;
    for (int i = 0; i < 50; i++) {
        int r = waitpid(pid, &status, WNOHANG);
        if (r > 0 && WIFSTOPPED(status)) break;
        if (r < 0) {
            LOG("waitpid failed: %s", strerror(errno));
            ptrace(PTRACE_DETACH, pid, NULL, NULL);
            return -1;
        }
        usleep(100000);
    }

    if (ptrace(PTRACE_GETREGSET, pid, NT_PRSTATUS, &iov) < 0) {
        LOG("getregs failed: %s", strerror(errno));
        ptrace(PTRACE_DETACH, pid, NULL, NULL);
        return -1;
    }
    memcpy(&saved_regs, &regs, sizeof(regs));

    unsigned long mmap_addr = find_remote_func(pid, "libc.so", "mmap");
    unsigned long dlopen_addr = find_remote_func(pid, "libdl.so", "__loader_dlopen");
    if (!dlopen_addr)
        dlopen_addr = find_remote_func(pid, "libdl.so", "dlopen");
    if (!dlopen_addr)
        dlopen_addr = find_remote_func(pid, "libc.so", "__loader_dlopen");

    if (!mmap_addr || !dlopen_addr) {
        LOG("can't find mmap(%lx) or dlopen(%lx) in target", mmap_addr, dlopen_addr);
        ptrace(PTRACE_DETACH, pid, NULL, NULL);
        return -1;
    }
    LOG("remote mmap=%lx dlopen=%lx", mmap_addr, dlopen_addr);

    /* call mmap to allocate space for the so path */
    regs.regs[0] = 0;
    regs.regs[1] = 0x1000;
    regs.regs[2] = PROT_READ | PROT_WRITE;
    regs.regs[3] = MAP_ANONYMOUS | MAP_PRIVATE;
    regs.regs[4] = (unsigned long)-1;
    regs.regs[5] = 0;
    regs.regs[8] = 222; /* __NR_mmap on ARM64 */
    regs.pc = mmap_addr;
    regs.regs[30] = 0; /* lr = 0, causes SIGSEGV on return */

    iov.iov_base = &regs;
    iov.iov_len = sizeof(regs);
    ptrace(PTRACE_SETREGSET, pid, NT_PRSTATUS, &iov);
    ptrace(PTRACE_CONT, pid, NULL, NULL);
    waitpid(pid, &status, 0);

    ptrace(PTRACE_GETREGSET, pid, NT_PRSTATUS, &iov);
    unsigned long map_base = regs.regs[0];
    if (map_base == 0 || map_base == (unsigned long)-1) {
        LOG("remote mmap failed: %lx", map_base);
        goto restore;
    }
    LOG("remote buffer at %lx", map_base);

    /* write so path to remote memory */
    {
        size_t len = strlen(so_path) + 1;
        size_t aligned = (len + 7) & ~7;
        long *words = (long *)calloc(1, aligned);
        memcpy(words, so_path, len);
        for (size_t i = 0; i < aligned / sizeof(long); i++) {
            if (ptrace(PTRACE_POKEDATA, pid, map_base + i * sizeof(long), words[i]) < 0) {
                LOG("pokedata failed at offset %zu: %s", i * sizeof(long), strerror(errno));
                free(words);
                goto restore;
            }
        }
        free(words);
    }

    /* call dlopen(path, RTLD_NOW) */
    regs.regs[0] = map_base;
    regs.regs[1] = RTLD_NOW;
    regs.regs[2] = 0; /* caller_addr for __loader_dlopen */
    regs.pc = dlopen_addr;
    regs.regs[30] = 0;

    ptrace(PTRACE_SETREGSET, pid, NT_PRSTATUS, &iov);
    ptrace(PTRACE_CONT, pid, NULL, NULL);
    waitpid(pid, &status, 0);

    ptrace(PTRACE_GETREGSET, pid, NT_PRSTATUS, &iov);
    if (regs.regs[0] == 0) {
        LOG("dlopen returned NULL (library failed to load)");
    } else {
        LOG("dlopen returned handle %llx - injection OK", (unsigned long long)regs.regs[0]);
    }

restore:
    memcpy(&regs, &saved_regs, sizeof(regs));
    iov.iov_base = &regs;
    iov.iov_len = sizeof(regs);
    ptrace(PTRACE_SETREGSET, pid, NT_PRSTATUS, &iov);
    ptrace(PTRACE_DETACH, pid, NULL, NULL);
    return (regs.regs[0] != 0) ? 0 : -1;
}

int main(int argc, char **argv) {
    const char *pkg = NULL, *payload = NULL;
    int wait_s = 90;
    int early = 0;

    for (int i = 1; i < argc; i++) {
        if (!strcmp(argv[i], "--package") && i + 1 < argc) pkg = argv[++i];
        else if (!strcmp(argv[i], "--payload") && i + 1 < argc) payload = argv[++i];
        else if (!strcmp(argv[i], "--wait") && i + 1 < argc) wait_s = atoi(argv[++i]);
        else if (!strcmp(argv[i], "--early")) early = 1;
    }

    if (!pkg || !payload) {
        fprintf(stderr, "Usage: %s --package <pkg> --payload <so> [--wait <sec>] [--early]\n", argv[0]);
        return 1;
    }

    LOG("waiting for %s (max %ds)%s", pkg, wait_s, early ? " [EARLY MODE]" : "");
    pid_t pid = -1;
    for (int i = 0; i < wait_s * 2; i++) {
        pid = find_pid(pkg);
        if (pid > 0) break;
        usleep(500000);
    }
    if (pid <= 0) {
        LOG("game process not found after %ds", wait_s);
        return 2;
    }
    LOG("game pid=%d", pid);

    if (early) {
        /* early mode: wait for libc.so (needed for ptrace/dlopen) then inject immediately */
        LOG("early mode: waiting for libc.so...");
        if (wait_for_lib(pid, "libc.so", 30) < 0) {
            LOG("libc.so not found");
            return 3;
        }
        /* small delay for linker to finish loading core libs */
        usleep(500000);
        LOG("libc.so loaded, injecting EARLY (before il2cpp)");
    } else {
        LOG("waiting for libil2cpp.so...");
        if (wait_for_lib(pid, "libil2cpp.so", 60) < 0) {
            LOG("libil2cpp.so not found (game may have exited)");
            return 3;
        }
        LOG("libil2cpp.so loaded");
        usleep(500000);
    }

    LOG("injecting %s", payload);
    int rc = inject_so(pid, payload);
    if (rc == 0) {
        LOG("injection successful");
    } else {
        LOG("injection failed");
    }
    return rc;
}
