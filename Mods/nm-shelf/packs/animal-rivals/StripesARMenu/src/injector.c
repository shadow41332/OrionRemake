/*
 * Stripes AR Menu - ARM64 ptrace injector (runs as root on the Quest) for Animal Rivals.
 *
 * Finds the running Gilla process once libil2cpp.so is mapped, hijacks one
 * sleeping thread, and calls the dynamic linker's __loader_dlopen() with a
 * caller address inside libil2cpp.so so the payload is loaded into the app's
 * own linker namespace.  Nothing else is left behind in the target process
 * except the payload itself.
 */
#define _GNU_SOURCE
#include <dirent.h>
#include <elf.h>
#include <errno.h>
#include <fcntl.h>
#include <signal.h>
#include <stdarg.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/ptrace.h>
#include <sys/stat.h>
#include <sys/types.h>
#include <sys/uio.h>
#include <sys/wait.h>
#include <time.h>
#include <unistd.h>
#include <asm/ptrace.h>

#ifndef PTRACE_GETREGSET
#define PTRACE_GETREGSET 0x4204
#endif
#ifndef PTRACE_SETREGSET
#define PTRACE_SETREGSET 0x4205
#endif
#ifndef NT_PRSTATUS
#define NT_PRSTATUS 1
#endif
#ifndef NT_PRFPREG
#define NT_PRFPREG 2
#endif
#ifndef __WALL
#define __WALL 0x40000000
#endif

#define LOG_PATH "/data/local/tmp/StripesARMenu.log"
#define MAX_MAPS 2048

static FILE *g_log;
static int g_verbose = 1;

static void log_msg(const char *fmt, ...) {
    char buf[1024];
    va_list ap;
    va_start(ap, fmt);
    vsnprintf(buf, sizeof(buf), fmt, ap);
    va_end(ap);
    if (g_log) {
        fprintf(g_log, "%s\n", buf);
        fflush(g_log);
    }
    if (g_verbose) {
        fprintf(stderr, "%s\n", buf);
        fflush(stderr);
    }
}

static void close_log(void) {
    if (g_log) {
        fclose(g_log);
        g_log = NULL;
    }
}

static void open_log(void) {
    g_log = fopen(LOG_PATH, "a");
}

/* ---------- /proc helpers ---------- */

typedef struct {
    uint64_t start;
    uint64_t end;
    uint64_t offset;
    char perms[8];
    char path[512];
} MapEntry;

static int parse_map_line(char *line, MapEntry *m) {
    unsigned long long a = 0, b = 0, o = 0;
    char perms[8] = {0};
    int used = 0;
    if (sscanf(line, "%llx-%llx %7s %llx %*s %*s %n", &a, &b, perms, &o, &used) < 4)
        return 0;
    memset(m, 0, sizeof(*m));
    m->start = a;
    m->end = b;
    m->offset = o;
    snprintf(m->perms, sizeof(m->perms), "%s", perms);
    const char *rest = line + used;
    while (*rest == ' ') rest++;
    size_t rl = strlen(rest);
    while (rl > 0 && (rest[rl - 1] == '\n' || rest[rl - 1] == '\r')) rl--;
    if (rl >= sizeof(m->path)) rl = sizeof(m->path) - 1;
    memcpy(m->path, rest, rl);
    m->path[rl] = 0;
    return 1;
}

static int path_has(const char *path, const char *needle) {
    return strstr(path, needle) != NULL;
}

/* These two scan every line of /proc/<pid>/maps. A fixed entry table
 * (MAX_MAPS) missed linker64 when the game had more mappings than the table. */
static int maps_has(pid_t pid, const char *needle) {
    char p[64];
    snprintf(p, sizeof(p), "/proc/%d/maps", pid);
    FILE *f = fopen(p, "r");
    if (!f) return 0;
    char line[1024];
    MapEntry m;
    int found = 0;
    while (fgets(line, sizeof(line), f)) {
        if (parse_map_line(line, &m) && path_has(m.path, needle)) { found = 1; break; }
    }
    fclose(f);
    return found;
}

/* Find the load bias for a mapped ELF file. */
static uint64_t maps_load_bias(pid_t pid, const char *needle, char *path_out, size_t path_out_sz) {
    char p[64];
    snprintf(p, sizeof(p), "/proc/%d/maps", pid);
    FILE *f = fopen(p, "r");
    if (!f) return 0;
    if (path_out && path_out_sz) path_out[0] = 0;
    uint64_t best_offset = UINT64_MAX;
    uint64_t best_bias = 0;
    int have_zero = 0;
    uint64_t zero_bias = 0;
    char zero_path[512] = {0};
    char line[1024];
    MapEntry m;
    while (fgets(line, sizeof(line), f)) {
        if (!parse_map_line(line, &m)) continue;
        if (!path_has(m.path, needle)) continue;
        if (path_out && path_out_sz && path_out[0] == 0)
            snprintf(path_out, path_out_sz, "%s", m.path);
        if (m.offset == 0) {
            have_zero = 1;
            zero_bias = m.start;
            snprintf(zero_path, sizeof(zero_path), "%s", m.path);
            break;
        }
        if (m.offset < best_offset) {
            best_offset = m.offset;
            best_bias = m.start - m.offset;
        }
    }
    fclose(f);
    if (have_zero) {
        if (path_out && path_out_sz) snprintf(path_out, path_out_sz, "%s", zero_path);
        return zero_bias;
    }
    return best_bias;
}

static int read_first_token(const char *path, char *out, size_t out_sz) {
    FILE *f = fopen(path, "rb");
    if (!f) return -1;
    size_t n = fread(out, 1, out_sz - 1, f);
    fclose(f);
    if (n == 0) return -1;
    for (size_t i = 0; i < n; i++) {
        if (out[i] == '\0' || out[i] == '\n' || out[i] == '\r') {
            out[i] = 0;
            return 0;
        }
    }
    out[out_sz - 1] = 0;
    return 0;
}

static int read_line_file(const char *path, char *out, size_t out_sz) {
    FILE *f = fopen(path, "r");
    if (!f) return -1;
    if (!fgets(out, (int)out_sz, f)) {
        fclose(f);
        return -1;
    }
    fclose(f);
    return 0;
}

/* ---------- tiny ELF dynamic symbol reader (pread based) ---------- */

typedef struct {
    int fd;
    Elf64_Ehdr eh;
    Elf64_Phdr *ph;
    int phnum;
    uint64_t symtab_va, strtab_va, strsz;
    int nsyms;
} ElfDyn;

static void elf_close(ElfDyn *e) {
    if (e->fd >= 0) close(e->fd);
    free(e->ph);
    e->fd = -1;
    e->ph = NULL;
}

static uint64_t elf_va_to_off(const ElfDyn *e, uint64_t va) {
    for (int i = 0; i < e->phnum; i++) {
        if (e->ph[i].p_type != PT_LOAD) continue;
        uint64_t s = e->ph[i].p_vaddr;
        uint64_t en = s + e->ph[i].p_filesz;
        if (va >= s && va < en)
            return e->ph[i].p_offset + (va - s);
    }
    return UINT64_MAX;
}

static int pread_full(int fd, void *buf, size_t len, uint64_t off) {
    uint8_t *p = (uint8_t *)buf;
    size_t done = 0;
    while (done < len) {
        ssize_t r = pread(fd, p + done, len - done, (off_t)(off + done));
        if (r <= 0) return -1;
        done += (size_t)r;
    }
    return 0;
}

/* computes number of symbols from DT_HASH or DT_GNU_HASH, returns <0 on failure */
static int elf_count_syms(ElfDyn *e, uint64_t hash_va, uint64_t gnu_hash_va) {
    if (hash_va) {
        uint64_t off = elf_va_to_off(e, hash_va);
        uint32_t hdr[2];
        if (off != UINT64_MAX && pread_full(e->fd, hdr, sizeof(hdr), off) == 0) {
            if (hdr[1] > 0 && hdr[1] < 2000000) return (int)hdr[1];
        }
    }
    if (gnu_hash_va) {
        uint64_t off = elf_va_to_off(e, gnu_hash_va);
        if (off == UINT64_MAX) return -1;
        uint32_t hdr[4];
        if (pread_full(e->fd, hdr, sizeof(hdr), off) != 0) return -1;
        uint32_t nbuckets = hdr[0], symoffset = hdr[1], bloom_size = hdr[2];
        uint64_t buckets_off = off + 16 + (uint64_t)bloom_size * 8;
        if (nbuckets == 0 || nbuckets > 2000000 || bloom_size > 100000) return -1;
        uint32_t *buckets = (uint32_t *)malloc((size_t)nbuckets * 4);
        if (!buckets) return -1;
        if (pread_full(e->fd, buckets, (size_t)nbuckets * 4, buckets_off) != 0) {
            free(buckets);
            return -1;
        }
        uint32_t max_sym = 0;
        for (uint32_t i = 0; i < nbuckets; i++)
            if (buckets[i] > max_sym) max_sym = buckets[i];
        free(buckets);
        if (max_sym < symoffset) return (int)symoffset;
        uint64_t chains_off = buckets_off + (uint64_t)nbuckets * 4;
        uint32_t sym = max_sym;
        for (int guard = 0; guard < 2000000; guard++) {
            uint32_t chain = 0;
            if (pread_full(e->fd, &chain, 4, chains_off + (uint64_t)(sym - symoffset) * 4) != 0)
                return -1;
            if (chain & 1u) return (int)(sym + 1);
            sym++;
        }
    }
    return -1;
}

static int elf_open(ElfDyn *e, const char *path) {
    memset(e, 0, sizeof(*e));
    e->fd = -1;
    e->fd = open(path, O_RDONLY | O_CLOEXEC);
    if (e->fd < 0) return -1;
    if (pread_full(e->fd, &e->eh, sizeof(e->eh), 0) != 0) goto fail;
    if (memcmp(e->eh.e_ident, ELFMAG, SELFMAG) != 0 || e->eh.e_ident[EI_CLASS] != ELFCLASS64)
        goto fail;
    if (e->eh.e_phnum == 0 || e->eh.e_phnum > 64) goto fail;
    e->phnum = e->eh.e_phnum;
    e->ph = (Elf64_Phdr *)calloc((size_t)e->phnum, sizeof(Elf64_Phdr));
    if (!e->ph) goto fail;
    if (pread_full(e->fd, e->ph, (size_t)e->phnum * sizeof(Elf64_Phdr), e->eh.e_phoff) != 0)
        goto fail;
    uint64_t dyn_off = UINT64_MAX, dyn_size = 0;
    uint64_t symtab = 0, strtab = 0, hash = 0, gnu_hash = 0;
    for (int i = 0; i < e->phnum; i++) {
        if (e->ph[i].p_type == PT_DYNAMIC) {
            dyn_off = e->ph[i].p_offset;
            dyn_size = e->ph[i].p_filesz;
        }
    }
    if (dyn_off == UINT64_MAX || dyn_size == 0 || dyn_size > 65536) goto fail;
    size_t ndyn = (size_t)(dyn_size / sizeof(Elf64_Dyn));
    Elf64_Dyn *dyn = (Elf64_Dyn *)calloc(ndyn, sizeof(Elf64_Dyn));
    if (!dyn) goto fail;
    if (pread_full(e->fd, dyn, ndyn * sizeof(Elf64_Dyn), dyn_off) != 0) {
        free(dyn);
        goto fail;
    }
    uint64_t strsz = 0;
    for (size_t i = 0; i < ndyn; i++) {
        switch (dyn[i].d_tag) {
            case DT_SYMTAB: symtab = dyn[i].d_un.d_ptr; break;
            case DT_STRTAB: strtab = dyn[i].d_un.d_ptr; break;
            case DT_STRSZ: strsz = dyn[i].d_un.d_val; break;
            case DT_HASH: hash = dyn[i].d_un.d_ptr; break;
            case DT_GNU_HASH: gnu_hash = dyn[i].d_un.d_ptr; break;
            default: break;
        }
    }
    free(dyn);
    e->symtab_va = symtab;
    e->strtab_va = strtab;
    e->strsz = strsz;
    e->nsyms = elf_count_syms(e, hash, gnu_hash);
    if (!e->symtab_va || !e->strtab_va || e->nsyms <= 0 || e->strsz == 0) goto fail;
    return 0;
fail:
    elf_close(e);
    return -1;
}

/* returns runtime address (load_bias + st_value) or 0 */
static uint64_t elf_lookup_runtime(ElfDyn *e, uint64_t load_bias, const char *name,
                                   const char *const *fallbacks, int nfallbacks) {
    uint64_t sym_off = elf_va_to_off(e, e->symtab_va);
    uint64_t str_off = elf_va_to_off(e, e->strtab_va);
    if (sym_off == UINT64_MAX || str_off == UINT64_MAX) return 0;
    int nnames = 1 + nfallbacks;
    const char *names[8];
    uint64_t found[8];
    for (int i = 0; i < 8; i++) found[i] = 0;
    names[0] = name;
    for (int i = 0; i < nfallbacks && i < 7; i++) names[i + 1] = fallbacks[i];
    int remaining = nnames;
    for (int i = 0; i < e->nsyms && remaining > 0; i++) {
        Elf64_Sym sym;
        if (pread_full(e->fd, &sym, sizeof(sym), sym_off + (uint64_t)i * sizeof(Elf64_Sym)) != 0)
            break;
        if (sym.st_shndx == SHN_UNDEF || sym.st_value == 0 || sym.st_name == 0) continue;
        char nm[256];
        if (pread_full(e->fd, nm, sizeof(nm) - 1, str_off + sym.st_name) != 0) continue;
        nm[sizeof(nm) - 1] = 0;
        for (int k = 0; k < nnames; k++) {
            if (found[k] == 0 && strcmp(nm, names[k]) == 0) {
                found[k] = load_bias + sym.st_value;
                remaining--;
            }
        }
    }
    for (int k = 1; k < nnames; k++)
        if (found[k]) log_msg("[i] symbol %s -> 0x%llx", names[k], (unsigned long long)found[k]);
    return found[0];
}

/* ---------- process / thread discovery ---------- */

static pid_t find_target_pid(const char *pkg, int need_il2cpp, int *saw_pkg) {
    DIR *d = opendir("/proc");
    if (!d) return -1;
    struct dirent *de;
    pid_t best = -1;
    while ((de = readdir(d)) != NULL) {
        if (de->d_name[0] < '0' || de->d_name[0] > '9') continue;
        pid_t pid = (pid_t)atoi(de->d_name);
        if (pid <= 0 || pid == getpid()) continue;
        char path[128], cmd[512];
        snprintf(path, sizeof(path), "/proc/%d/cmdline", pid);
        if (read_first_token(path, cmd, sizeof(cmd)) != 0) continue;
        if (strcmp(cmd, pkg) != 0) continue;
        *saw_pkg = 1;
        if (!need_il2cpp) {
            closedir(d);
            return pid;
        }
        if (maps_has(pid, "libil2cpp.so")) {
            best = pid;
            break;
        }
    }
    closedir(d);
    return best;
}

static int get_thread_state(pid_t pid, pid_t tid, char *state_out, long *syscall_out) {
    char path[128], buf[512];
    snprintf(path, sizeof(path), "/proc/%d/task/%d/stat", pid, tid);
    if (read_line_file(path, buf, sizeof(buf)) != 0) return -1;
    char *rp = strrchr(buf, ')');
    if (!rp || rp[1] != ' ' || rp[2] == 0) return -1;
    *state_out = rp[2];
    *syscall_out = -1;
    snprintf(path, sizeof(path), "/proc/%d/task/%d/syscall", pid, tid);
    if (read_line_file(path, buf, sizeof(buf)) == 0) {
        if (buf[0] >= '0' && buf[0] <= '9') *syscall_out = strtol(buf, NULL, 10);
    }
    return 0;
}

/* Prefer a thread sleeping in a blocking syscall so we do not interrupt code
 * that might hold the dynamic linker or allocator locks. */
static pid_t pick_thread(pid_t pid) {
    char path[128];
    snprintf(path, sizeof(path), "/proc/%d/task", pid);
    DIR *d = opendir(path);
    if (!d) return pid;
    struct dirent *de;
    pid_t best = -1, sleeper = -1;
    while ((de = readdir(d)) != NULL) {
        if (de->d_name[0] < '0' || de->d_name[0] > '9') continue;
        pid_t tid = (pid_t)atoi(de->d_name);
        if (tid <= 0) continue;
        if (best < 0) best = tid;
        char st = 0;
        long sc = -1;
        if (get_thread_state(pid, tid, &st, &sc) != 0) continue;
        if (st == 'R') continue;
        /* futex 98, epoll_pwait 22, ppoll 73, pselect6 72, nanosleep 101,
         * clock_nanosleep 115, read 63, poll 7 (arm64 numbers) */
        if (sc == 98 || sc == 22 || sc == 73 || sc == 72 || sc == 101 || sc == 115 || sc == 63 || sc == 7) {
            sleeper = tid;
            if (sc == 98 || sc == 22 || sc == 73 || sc == 72) break;
        }
    }
    closedir(d);
    return sleeper > 0 ? sleeper : (best > 0 ? best : pid);
}

/* ---------- ptrace memory access ---------- */

static int ptrace_read(pid_t pid, uint64_t addr, void *buf, size_t len) {
    uint8_t *out = (uint8_t *)buf;
    size_t done = 0;
    while (done < len) {
        uint64_t a = (addr + done) & ~7ULL;
        size_t skip = (size_t)((addr + done) - a);
        errno = 0;
        long word = ptrace(PTRACE_PEEKDATA, pid, (void *)(uintptr_t)a, NULL);
        if (word == -1 && errno != 0) return -1;
        size_t take = 8 - skip;
        if (take > len - done) take = len - done;
        memcpy(out + done, ((uint8_t *)&word) + skip, take);
        done += take;
    }
    return 0;
}

static int ptrace_write(pid_t pid, uint64_t addr, const void *buf, size_t len) {
    const uint8_t *in = (const uint8_t *)buf;
    size_t done = 0;
    while (done < len) {
        uint64_t a = (addr + done) & ~7ULL;
        size_t skip = (size_t)((addr + done) - a);
        errno = 0;
        long word = ptrace(PTRACE_PEEKDATA, pid, (void *)(uintptr_t)a, NULL);
        if (word == -1 && errno != 0) return -1;
        size_t take = 8 - skip;
        if (take > len - done) take = len - done;
        memcpy(((uint8_t *)&word) + skip, in + done, take);
        if (ptrace(PTRACE_POKEDATA, pid, (void *)(uintptr_t)a, (void *)(uintptr_t)word) != 0)
            return -1;
        done += take;
    }
    return 0;
}

static int ptrace_read_string(pid_t pid, uint64_t addr, char *out, size_t out_sz) {
    if (!addr) return -1;
    for (size_t i = 0; i < out_sz; i += 8) {
        long word = ptrace(PTRACE_PEEKDATA, pid, (void *)(uintptr_t)(addr + i), NULL);
        if (word == -1 && errno != 0) {
            out[0] = 0;
            return -1;
        }
        size_t chunk = out_sz - i;
        if (chunk > 8) chunk = 8;
        memcpy(out + i, &word, chunk);
    }
    out[out_sz - 1] = 0;
    return 0;
}

/* ---------- remote call via register hijack ---------- */

typedef struct {
    struct user_pt_regs gp;
    struct user_fpsimd_state fp;
    int have_fp;
} SavedRegs;

static int get_regs(pid_t tid, SavedRegs *sv) {
    struct iovec iov;
    memset(sv, 0, sizeof(*sv));
    iov.iov_base = &sv->gp;
    iov.iov_len = sizeof(sv->gp);
    if (ptrace(PTRACE_GETREGSET, tid, (void *)(uintptr_t)NT_PRSTATUS, &iov) != 0) return -1;
    struct iovec fiov;
    fiov.iov_base = &sv->fp;
    fiov.iov_len = sizeof(sv->fp);
    if (ptrace(PTRACE_GETREGSET, tid, (void *)(uintptr_t)NT_PRFPREG, &fiov) == 0)
        sv->have_fp = 1;
    return 0;
}

static int set_regs(pid_t tid, const SavedRegs *sv) {
    struct iovec iov;
    iov.iov_base = (void *)&sv->gp;
    iov.iov_len = sizeof(sv->gp);
    if (ptrace(PTRACE_SETREGSET, tid, (void *)(uintptr_t)NT_PRSTATUS, &iov) != 0) return -1;
    if (sv->have_fp) {
        struct iovec fiov;
        fiov.iov_base = (void *)&sv->fp;
        fiov.iov_len = sizeof(sv->fp);
        ptrace(PTRACE_SETREGSET, tid, (void *)(uintptr_t)NT_PRFPREG, &fiov);
    }
    return 0;
}

static void sleep_ms(int ms);

/* Performs a remote function call with up to 4 args.
 * sp_slot must be 16-byte aligned writable memory with some room above it. */
static int remote_call(pid_t tid, uint64_t fn, uint64_t trap_addr, uint64_t sp_slot,
                       const SavedRegs *orig, uint64_t a0, uint64_t a1, uint64_t a2, uint64_t a3,
                       uint64_t *result) {
    SavedRegs r = *orig;
    r.gp.pc = fn;
    r.gp.regs[0] = a0;
    r.gp.regs[1] = a1;
    r.gp.regs[2] = a2;
    r.gp.regs[3] = a3;
    r.gp.regs[4] = 0;
    r.gp.regs[5] = 0;
    r.gp.regs[6] = 0;
    r.gp.regs[7] = 0;
    r.gp.regs[30] = trap_addr;
    r.gp.sp = sp_slot;
    if (set_regs(tid, &r) != 0) {
        log_msg("[-] PTRACE_SETREGSET failed: %s", strerror(errno));
        return -1;
    }
    if (ptrace(PTRACE_CONT, tid, NULL, NULL) != 0) {
        log_msg("[-] PTRACE_CONT failed: %s", strerror(errno));
        return -1;
    }
    time_t deadline = time(NULL) + 10;
    for (;;) {
        int status = 0;
        pid_t w = waitpid(tid, &status, __WALL | WNOHANG);
        if (w < 0) {
            if (errno == EINTR) continue;
            log_msg("[-] waitpid failed: %s", strerror(errno));
            return -1;
        }
        if (w == 0) {
            if (time(NULL) >= deadline) {
                log_msg("[-] remote call timed out after 10s");
                return -4;
            }
            sleep_ms(10);
            continue;
        }
        if (WIFEXITED(status) || WIFSIGNALED(status)) {
            log_msg("[-] target thread died during remote call (status=0x%x)", status);
            return -2;
        }
        if (WIFSTOPPED(status)) {
            int sig = WSTOPSIG(status);
            SavedRegs now;
            if (get_regs(tid, &now) != 0) return -1;
            if (sig == SIGTRAP && (now.gp.pc == trap_addr || now.gp.pc == trap_addr + 4)) {
                if (result) *result = now.gp.regs[0];
                return 0;
            }
            log_msg("[-] stopped with signal %d at pc=0x%llx (expected trap at 0x%llx)",
                    sig, (unsigned long long)now.gp.pc, (unsigned long long)trap_addr);
            if (result) *result = now.gp.regs[0];
            return -3;
        }
    }
}

static int find_stack_slot(pid_t pid, uint64_t orig_sp, uint64_t *slot_out) {
    char p[64];
    snprintf(p, sizeof(p), "/proc/%d/maps", pid);
    for (int pass = 0; pass < 2; pass++) {
        FILE *f = fopen(p, "r");
        if (!f) return -1;
        char line[1024];
        MapEntry m;
        while (fgets(line, sizeof(line), f)) {
            if (!parse_map_line(line, &m)) continue;
            if (pass == 0) {
                if (orig_sp >= m.start && orig_sp < m.end &&
                    m.perms[0] == 'r' && m.perms[1] == 'w') {
                    uint64_t low = m.start + 0x400;
                    uint64_t cand = (orig_sp - 0x800) & ~15ULL;
                    if (cand >= low && cand + 0x600 <= orig_sp) {
                        fclose(f);
                        *slot_out = cand;
                        return 0;
                    }
                    cand = (orig_sp - 0x4000) & ~15ULL;
                    if (cand >= low && cand + 0x600 <= m.end) {
                        fclose(f);
                        *slot_out = cand;
                        return 0;
                    }
                    fclose(f);
                    break;
                }
            } else {
                /* fallback: look for a large anonymous writable mapping */
                if (m.perms[0] == 'r' && m.perms[1] == 'w' && m.path[0] == 0 &&
                    m.end - m.start >= 0x8000) {
                    fclose(f);
                    *slot_out = (m.end - 0x1000) & ~15ULL;
                    return 0;
                }
            }
        }
        fclose(f);
    }
    return -1;
}

static void sleep_ms(int ms) {
    struct timespec ts;
    ts.tv_sec = ms / 1000;
    ts.tv_nsec = (long)(ms % 1000) * 1000000L;
    nanosleep(&ts, NULL);
}

static int inject_into(pid_t pid, const char *payload_path) {
    char libpath[600] = {0};
    uint64_t il2cpp_bias = maps_load_bias(pid, "libil2cpp.so", libpath, sizeof(libpath));
    if (!il2cpp_bias) {
        log_msg("[-] libil2cpp.so mapping not found");
        return -1;
    }
    log_msg("[i] target pid=%d libil2cpp base=0x%llx", pid, (unsigned long long)il2cpp_bias);

    /* Locate linker64 in target and resolve __loader_dlopen / __loader_dlerror. */
    char linker_path[600] = {0};
    uint64_t linker_bias = maps_load_bias(pid, "linker64", linker_path, sizeof(linker_path));
    if (!linker_bias) {
        log_msg("[-] linker64 mapping not found");
        return -1;
    }
    {
        size_t l = strlen(linker_path);
        if (l > 10 && strcmp(linker_path + l - 10, " (deleted)") == 0)
            linker_path[l - 10] = 0;
    }
    log_msg("[i] linker64 base=0x%llx path=%s", (unsigned long long)linker_bias, linker_path);
    char rootpath[768];
    snprintf(rootpath, sizeof(rootpath), "/proc/%d/root%s", pid, linker_path);
    ElfDyn elf;
    if (elf_open(&elf, rootpath) != 0 && elf_open(&elf, linker_path) != 0) {
        log_msg("[-] cannot read linker64 ELF (%s): %s", rootpath, strerror(errno));
        return -1;
    }
    uint64_t fn_dlopen = elf_lookup_runtime(&elf, linker_bias, "__loader_dlopen", NULL, 0);
    uint64_t fn_dlerror = elf_lookup_runtime(&elf, linker_bias, "__loader_dlerror", NULL, 0);
    int use_ext = 0;
    if (!fn_dlopen) {
        log_msg("[!] __loader_dlopen missing, trying __loader_android_dlopen_ext");
        fn_dlopen = elf_lookup_runtime(&elf, linker_bias, "__loader_android_dlopen_ext", NULL, 0);
        use_ext = 1;
    }
    elf_close(&elf);
    if (!fn_dlopen) {
        log_msg("[-] cannot resolve __loader_dlopen in linker64");
        return -1;
    }

    /* Find a rarely-called exported function in libil2cpp to hold the BRK trap. */
    char il2cpp_root[768];
    snprintf(il2cpp_root, sizeof(il2cpp_root), "/proc/%d/root%s", pid, libpath);
    ElfDyn libelf;
    if (elf_open(&libelf, il2cpp_root) != 0 && elf_open(&libelf, libpath) != 0) {
        log_msg("[-] cannot open libil2cpp.so for symbols: %s", strerror(errno));
        return -1;
    }
    /* Pick a rarely-called export to hold the BRK trap. Current Animal Rivals
     * builds rename the il2cpp_* exports, so JNI_OnUnload (never called while
     * the game runs) is the first choice; the plain il2cpp_* names stay as
     * fallbacks for builds that still export them. */
    static const char *const trap_fallbacks[] = {
        "JNI_OnLoad", "il2cpp_shutdown", "il2cpp_stats_dump_to_file", "il2cpp_profiler_install",
        "il2cpp_debug_foreach_method", "il2cpp_capture_memory_snapshot"
    };
    uint64_t trap_addr = elf_lookup_runtime(&libelf, il2cpp_bias, "JNI_OnUnload",
                                            trap_fallbacks, 6);
    elf_close(&libelf);
    if (!trap_addr) {
        /* No rare export found: do not guess an RVA. */
        log_msg("[-] libil2cpp.so has no usable export for the trap site; cannot inject");
        return -1;
    }
    log_msg("[i] trap site=0x%llx dlopen=0x%llx dlerror=0x%llx ext=%d",
            (unsigned long long)trap_addr, (unsigned long long)fn_dlopen,
            (unsigned long long)fn_dlerror, use_ext);

    pid_t tid = pick_thread(pid);
    log_msg("[i] attaching to tid=%d", tid);
    if (ptrace(PTRACE_ATTACH, tid, NULL, NULL) != 0) {
        log_msg("[-] PTRACE_ATTACH failed: %s", strerror(errno));
        return -1;
    }
    int status = 0;
    if (waitpid(tid, &status, __WALL) < 0 || !WIFSTOPPED(status)) {
        log_msg("[-] attach wait failed (status=0x%x, errno=%s)", status, strerror(errno));
        ptrace(PTRACE_DETACH, tid, NULL, NULL);
        return -1;
    }
    SavedRegs orig;
    if (get_regs(tid, &orig) != 0) {
        log_msg("[-] PTRACE_GETREGSET failed: %s", strerror(errno));
        ptrace(PTRACE_DETACH, tid, NULL, NULL);
        return -1;
    }
    uint64_t sp_slot = 0;
    if (find_stack_slot(pid, orig.gp.sp, &sp_slot) != 0) {
        log_msg("[-] no writable stack slot near sp=0x%llx", (unsigned long long)orig.gp.sp);
        ptrace(PTRACE_DETACH, tid, NULL, NULL);
        return -1;
    }
    log_msg("[i] orig pc=0x%llx sp=0x%llx slot=0x%llx",
            (unsigned long long)orig.gp.pc, (unsigned long long)orig.gp.sp,
            (unsigned long long)sp_slot);

    /* Put the payload path into the target stack slot. */
    uint64_t path_addr = sp_slot + 0x100;
    size_t plen = strlen(payload_path) + 1;
    if (plen > 0x480) {
        log_msg("[-] payload path too long");
        ptrace(PTRACE_DETACH, tid, NULL, NULL);
        return -1;
    }
    if (ptrace_write(pid, path_addr, payload_path, plen) != 0) {
        log_msg("[-] writing payload path failed: %s", strerror(errno));
        ptrace(PTRACE_DETACH, tid, NULL, NULL);
        return -1;
    }

    /* Plant BRK #0 at trap site. */
    uint32_t orig_insn = 0;
    if (ptrace_read(pid, trap_addr, &orig_insn, 4) != 0) {
        log_msg("[-] cannot read trap site: %s", strerror(errno));
        ptrace(PTRACE_DETACH, tid, NULL, NULL);
        return -1;
    }
    uint32_t brk_insn = 0xD4200000u; /* brk #0 */
    if (ptrace_write(pid, trap_addr, &brk_insn, 4) != 0) {
        log_msg("[-] cannot plant breakpoint: %s", strerror(errno));
        ptrace(PTRACE_DETACH, tid, NULL, NULL);
        return -1;
    }

    uint64_t caller_addr = il2cpp_bias + 0x1000; /* any address inside libil2cpp's mapping */
    uint64_t result = 0;
    int rc;
    if (use_ext) {
        rc = remote_call(tid, fn_dlopen, trap_addr, sp_slot, &orig,
                         path_addr, 2 /* RTLD_NOW */, 0 /* extinfo */, caller_addr, &result);
    } else {
        rc = remote_call(tid, fn_dlopen, trap_addr, sp_slot, &orig,
                         path_addr, 2 /* RTLD_NOW */, caller_addr, 0, &result);
    }
    if (rc == -4) {
        log_msg("[-] injection timed out; restoring breakpoint and detaching");
        ptrace_write(pid, trap_addr, &orig_insn, 4);
        ptrace(PTRACE_DETACH, tid, NULL, NULL);
        return 1;
    }
    if (rc != 0 || result == 0) {
        log_msg("[-] dlopen failed rc=%d handle=0x%llx", rc, (unsigned long long)result);
        if (fn_dlerror) {
            uint64_t errptr = 0;
            int erc = remote_call(tid, fn_dlerror, trap_addr, sp_slot, &orig, 0, 0, 0, 0, &errptr);
            if (erc == 0 && errptr) {
                char ebuf[512] = {0};
                if (ptrace_read_string(pid, errptr, ebuf, sizeof(ebuf)) == 0)
                    log_msg("[!] loader error: %s", ebuf);
            }
        }
    } else {
        log_msg("[+] payload loaded: handle=0x%llx", (unsigned long long)result);
    }

    /* Restore trap instruction and the thread registers. */
    if (ptrace_write(pid, trap_addr, &orig_insn, 4) != 0)
        log_msg("[!] warning: restoring trap instruction failed: %s", strerror(errno));
    if (set_regs(tid, &orig) != 0)
        log_msg("[!] warning: restoring registers failed: %s", strerror(errno));
    if (ptrace(PTRACE_DETACH, tid, NULL, NULL) != 0)
        log_msg("[!] warning: PTRACE_DETACH failed: %s", strerror(errno));
    return (rc == 0 && result != 0) ? 0 : 1;
}

int main(int argc, char **argv) {
    const char *pkg = "com.dogelabs.deadeye";
    const char *payload = NULL;
    int timeout = 180;
    int verbose = 1;
    for (int i = 1; i < argc; i++) {
        if (strcmp(argv[i], "--package") == 0 && i + 1 < argc) pkg = argv[++i];
        else if (strcmp(argv[i], "--payload") == 0 && i + 1 < argc) payload = argv[++i];
        else if (strcmp(argv[i], "--timeout") == 0 && i + 1 < argc) timeout = atoi(argv[++i]);
        else if (strcmp(argv[i], "--quiet") == 0) verbose = 0;
        else if (strcmp(argv[i], "--help") == 0 || strcmp(argv[i], "-h") == 0) {
            fprintf(stderr, "usage: %s --package PKG --payload PATH [--timeout SEC]\n", argv[0]);
            return 0;
        }
    }
    if (!payload) {
        fprintf(stderr, "missing --payload\n");
        return 2;
    }
    g_verbose = verbose;
    open_log();
    log_msg("=== StripesARMenu injector start (%s) ===", pkg);
    int saw_pkg = 0;
    time_t deadline = time(NULL) + timeout;
    pid_t pid = -1;
    int announced_wait = 0;
    while (time(NULL) < deadline) {
        pid = find_target_pid(pkg, 1, &saw_pkg);
        if (pid > 0) break;
        if (saw_pkg && !announced_wait) {
            log_msg("[i] process found, waiting for libil2cpp.so to load...");
            announced_wait = 1;
        }
        sleep_ms(80);
    }
    if (pid <= 0) {
        if (!saw_pkg) log_msg("[-] game process never started within %ds", timeout);
        else log_msg("[-] libil2cpp.so never appeared within %ds", timeout);
        close_log();
        return 3;
    }
    /* Small settle delay so startup code and linker locks are finished. */
    sleep_ms(400);
    if (!maps_has(pid, "libil2cpp.so")) {
        log_msg("[-] game exited before injection");
        close_log();
        return 3;
    }
    int rc = inject_into(pid, payload);
    if (rc == 0) log_msg("[+] INJECT_OK pid=%d", pid);
    else log_msg("[-] INJECT_FAILED rc=%d", rc);
    close_log();
    return rc == 0 ? 0 : 1;
}
