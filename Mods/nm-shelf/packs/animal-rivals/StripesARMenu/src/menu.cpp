#include <android/log.h>
#include <dlfcn.h>
#include <elf.h>
#include <errno.h>
#include <float.h>
#include <fcntl.h>
#include <link.h>
#include <math.h>
#include <pthread.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/mman.h>
#include <sys/stat.h>
#include <sys/syscall.h>
#include <time.h>
#include <unistd.h>

#include "ui/stripes.h"
#include "mr_mods.h"

#define TAG "StripesARMenu"
#define LOGI(...) __android_log_print(ANDROID_LOG_INFO, TAG, __VA_ARGS__)
#define LOGW(...) __android_log_print(ANDROID_LOG_WARN, TAG, __VA_ARGS__)
#define LOGE(...) __android_log_print(ANDROID_LOG_ERROR, TAG, __VA_ARGS__)

/* ---------------------------------- math ------------------------------------ */
struct Vec2 { float x, y; };
struct Vec3 { float x, y, z; };
struct Quat { float x, y, z, w; };
struct Color { float r, g, b, a; };
struct Rect { float x, y, w, h; };

static inline Vec3 v3(float x, float y, float z) { Vec3 v = {x, y, z}; return v; }
static inline Vec3 v3_add(Vec3 a, Vec3 b) { return v3(a.x + b.x, a.y + b.y, a.z + b.z); }
static inline Vec3 v3_sub(Vec3 a, Vec3 b) { return v3(a.x - b.x, a.y - b.y, a.z - b.z); }
static inline Vec3 v3_mul(Vec3 a, float s) { return v3(a.x * s, a.y * s, a.z * s); }
static inline float v3_dot(Vec3 a, Vec3 b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
static inline float v3_len(Vec3 a) { return sqrtf(v3_dot(a, a)); }
static Quat q_ident(void) { Quat q = {0, 0, 0, 1}; return q; }
static Quat q_mul(Quat a, Quat b) {
    Quat q;
    q.x = a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y;
    q.y = a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x;
    q.z = a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w;
    q.w = a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z;
    return q;
}
static Quat q_conj(Quat q) { Quat r = {-q.x, -q.y, -q.z, q.w}; return r; }
static inline float clampf(float v, float lo, float hi) { return v < lo ? lo : (v > hi ? hi : v); }
static inline Color rgba(float r, float g, float b, float a) { Color c = {r, g, b, a}; return c; }

static Vec3 quat_rotate(Quat q, Vec3 v) {
    Vec3 u = {q.x, q.y, q.z};
    float s = q.w;
    Vec3 uv = {u.y * v.z - u.z * v.y, u.z * v.x - u.x * v.z, u.x * v.y - u.y * v.x};
    Vec3 uuv = {u.y * uv.z - u.z * uv.y, u.z * uv.x - u.x * uv.z, u.x * uv.y - u.y * uv.x};
    return v3_add(v3_add(v, v3_mul(uv, 2.f * s)), v3_mul(uuv, 2.f));
}
static long long mono_ns(void) {
    struct timespec ts;
    clock_gettime(CLOCK_MONOTONIC, &ts);
    return (long long)ts.tv_sec * 1000000000LL + ts.tv_nsec;
}

/* ------------------------------- IL2CPP API ---------------------------------- */
struct Il2CppApi {
    void *handle;
    void *(*domain_get)(void);
    const void *const *(*domain_get_assemblies)(const void *, size_t *);
    void *(*assembly_get_image)(const void *);
    void *(*class_from_name)(const void *, const char *, const char *);
    void *(*class_get_method_from_name)(void *, const char *, int);
    const void *(*class_get_methods)(void *, void **);
    const char *(*method_get_name)(const void *);
    int (*method_get_param_count)(const void *);
    const void *(*method_get_param)(const void *, int);
    const char *(*type_get_name)(const void *);
    void *(*class_get_type)(void *);
    void *(*type_get_object)(const void *);
    void *(*object_new)(void *);
    void *(*object_unbox)(void *);
    void *(*runtime_invoke)(const void *, void *, void **, void **);
    void (*runtime_class_init)(void *);
    void *(*string_new)(const char *);
    void *(*array_new)(void *, size_t);
    int (*array_length)(void *);
    void *(*gchandle_new)(void *, int);
    void (*free_fn)(void *);
    int (*format_exception)(void *, char *, int);
    /* Reflection surface used by the Animal Rivals mod engine. */
    void *(*thread_attach)(void *);
    void *(*class_get_field_from_name)(void *, const char *);
    uint32_t (*field_get_offset)(const void *);
    void (*field_get_value)(void *, void *, void *);
    void (*field_set_value)(void *, void *, void *);
    void (*field_static_get_value)(void *, void *);
    void (*field_static_set_value)(void *, void *);
    void *(*field_get_type)(const void *);
    void *(*object_get_class)(void *);
    bool (*class_is_assignable_from)(void *, void *);
    size_t (*image_get_class_count)(const void *);
    void *(*image_get_class)(const void *, size_t);
    const char *(*class_get_name)(void *);
    const char *(*class_get_namespace)(void *);
    void *(*class_get_parent)(void *);
    void *(*class_get_fields)(void *, void **);
    const char *(*field_get_name)(const void *);
    const void *(*method_get_return_type)(const void *);
    const void *(*method_get_param_type_by_name)(void *);
} g_api;
static void *g_il2cpp_handle = nullptr;
static bool g_api_ready = false;


#include "ar_api_order.h"

typedef struct {
    uint64_t addr;
    uint64_t size;
    const char *name;
} ArExport;

static void **g_api_by_index = nullptr;
static bool g_api_table_ready = false;
static bool g_api_table_failed = false;
static bool g_api_warned = false;

static int ar_export_cmp(const void *a, const void *b) {
    uint64_t x = ((const ArExport *)a)->addr, y = ((const ArExport *)b)->addr;
    return x < y ? -1 : (x > y ? 1 : 0);
}


typedef struct {
    uintptr_t base;
    char path[512];
    bool found;
} ArLibInfo;

static int ar_lib_cb(struct dl_phdr_info *info, size_t size, void *data) {
    (void)size;
    ArLibInfo *li = (ArLibInfo *)data;
    if (!info->dlpi_name || !strstr(info->dlpi_name, "libil2cpp.so")) return 0;
    if (info->dlpi_addr == 0) return 0;
    bool has_exec = false;
    for (int i = 0; i < info->dlpi_phnum; i++) {
        const ElfW(Phdr) *ph = &info->dlpi_phdr[i];
        if (ph->p_type == PT_LOAD && (ph->p_flags & PF_X)) has_exec = true;
    }
    if (!has_exec) return 0;
    li->base = (uintptr_t)info->dlpi_addr;
    snprintf(li->path, sizeof(li->path), "%s", info->dlpi_name);
    li->found = true;
    return 1; /* stop at the first executable match */
}

static bool ar_read_libil2cpp_map(char *path, size_t path_sz, uintptr_t *base_out) {
    FILE *f = fopen("/proc/self/maps", "r");
    if (!f) return false;
    char line[1024];
    bool ok = false;
    while (fgets(line, sizeof(line), f)) {
        char *p = strstr(line, "libil2cpp.so");
        if (!p) continue;
        unsigned long long start = 0, end = 0, off = 0;
        char perms[8] = {0};
        if (sscanf(line, "%llx-%llx %7s %llx", &start, &end, perms, &off) != 4) continue;
        if (off != 0) continue;
        size_t i = 0;
        while (p[i] && p[i] != '\n' && p[i] != '\r' && p[i] != ' ' && i + 12 < path_sz) {
            path[i] = p[i];
            i++;
        }
        path[i] = 0;
        if (i > 10 && strcmp(path + i - 10, " (deleted)") == 0) path[i - 10] = 0;
        *base_out = (uintptr_t)start;
        ok = true;
        break;
    }
    fclose(f);
    return ok;
}

static uint64_t ar_adrp_page(uint32_t w, uint64_t pc) {
    int64_t immlo = (int64_t)((w >> 29) & 3u);
    int64_t immhi = (int64_t)((w >> 5) & 0x7FFFFu);
    int64_t imm = (immhi << 2) | immlo;
    if (imm & (1LL << 20)) imm -= (1LL << 21);
    return (pc & ~0xFFFULL) + ((uint64_t)imm << 12);
}

static uint64_t ar_guard_global(uintptr_t fn, uint64_t size) {
    if (size < 40) return 0;
    const uint32_t *w = (const uint32_t *)fn;
    uint64_t rv[32];
    uint8_t rk[32];
    memset(rv, 0, sizeof(rv));
    memset(rk, 0, sizeof(rk));
    uint64_t ldar_val = 0;
    bool ok = false;
    int lim = (int)(size / 4);
    if (lim > 12) lim = 12;
    for (int k = 0; k < lim; k++) {
        uint32_t ins = w[k];
        uint64_t pc = (uint64_t)fn + (uint64_t)k * 4;
        if ((ins & 0x9F000000u) == 0x90000000u) {           /* adrp Xd, page */
            unsigned rd = ins & 31u;
            rv[rd] = ar_adrp_page(ins, pc);
            rk[rd] = 1;
        } else if ((ins & 0xFF800000u) == 0x91000000u) {    /* add Xd, Xn, #imm */
            unsigned rd = ins & 31u, rn = (ins >> 5) & 31u;
            uint64_t imm = (ins >> 10) & 0xFFFu;
            if (rk[rn]) { rv[rd] = rv[rn] + imm; rk[rd] = 2; } else rk[rd] = 0;
        } else if ((ins & 0xFFFFFC00u) == 0xC8DFFC00u) {    /* ldar Xt, [Xn] */
            unsigned rn = (ins >> 5) & 31u;
            if (rk[rn] == 2) ldar_val = rv[rn];
        } else if ((ins & 0xFF80001Fu) == 0xB100001Fu) {    /* cmn Xn, #1 */
            unsigned rn = (ins >> 5) & 31u;
            uint64_t imm = (ins >> 10) & 0xFFFu;
            if (imm == 1 && rk[rn] == 2 && ldar_val && rv[rn] == ldar_val) ok = true;
        }
    }
    return ok ? ldar_val : 0;
}

static bool ar_resolve_protected_api(void) {
    if (g_api_table_ready) return true;
    if (g_api_table_failed) return false;
    g_api_table_failed = true;
    bool ok = false;
    char path[512];
    uintptr_t base = 0;
    int fd = -1;
    struct stat st;
    void *map = MAP_FAILED;
    size_t fsz = 0;
    ArExport *ex = nullptr;
    size_t n = 0;
    uint64_t *pairs = nullptr;
    void **tbl = nullptr;
    {
        ArLibInfo li;
        memset(&li, 0, sizeof(li));
        dl_iterate_phdr(ar_lib_cb, &li);
        bool have_map = ar_read_libil2cpp_map(path, sizeof(path), &base) && base;
        if (li.found) {
            base = li.base;
            if (li.path[0] == '/') snprintf(path, sizeof(path), "%s", li.path);
            else if (!have_map) path[0] = 0;
        } else if (!have_map) {
            LOGW("il2cpp table: libil2cpp.so not found");
            return false;
        }
    }
    fd = open(path, O_RDONLY);
    if (fd < 0) {
        LOGW("il2cpp table: open %s failed: %s", path, strerror(errno));
        return false;
    }
    if (fstat(fd, &st) != 0 || st.st_size < (off_t)sizeof(Elf64_Ehdr)) {
        close(fd);
        return false;
    }
    fsz = (size_t)st.st_size;
    map = mmap(nullptr, fsz, PROT_READ, MAP_PRIVATE, fd, 0);
    close(fd);
    if (map == MAP_FAILED) {
        LOGW("il2cpp table: mmap failed: %s", strerror(errno));
        return false;
    }
    do {
        const uint8_t *file = (const uint8_t *)map;
        const Elf64_Ehdr *eh = (const Elf64_Ehdr *)file;
        if (memcmp(eh->e_ident, ELFMAG, SELFMAG) != 0 || eh->e_ident[EI_CLASS] != ELFCLASS64) {
            LOGW("il2cpp table: %s is not an ELF64 file", path);
            break;
        }
        if (eh->e_shoff == 0 || eh->e_shnum == 0 || eh->e_shentsize != sizeof(Elf64_Shdr) ||
            eh->e_shoff + (uint64_t)eh->e_shnum * sizeof(Elf64_Shdr) > fsz) {
            LOGW("il2cpp table: section headers missing");
            break;
        }
        const Elf64_Shdr *sh = (const Elf64_Shdr *)(file + eh->e_shoff);
        const Elf64_Shdr *dyn = nullptr;
        for (int i = 0; i < eh->e_shnum; i++) {
            if (sh[i].sh_type == SHT_DYNSYM) { dyn = &sh[i]; break; }
        }
        if (!dyn || dyn->sh_link >= eh->e_shnum) { LOGW("il2cpp table: no .dynsym"); break; }
        const Elf64_Shdr *str = &sh[dyn->sh_link];
        if (dyn->sh_offset + dyn->sh_size > fsz || str->sh_offset + str->sh_size > fsz) {
            LOGW("il2cpp table: .dynsym outside file");
            break;
        }
        uint64_t nsyms = dyn->sh_size / sizeof(Elf64_Sym);
        const Elf64_Sym *syms = (const Elf64_Sym *)(file + dyn->sh_offset);
        const char *strs = (const char *)(file + str->sh_offset);
        uint64_t strsz = str->sh_size;
        ex = (ArExport *)calloc((size_t)(nsyms ? nsyms : 1), sizeof(ArExport));
        if (!ex) break;
        for (uint64_t i = 0; i < nsyms; i++) {
            if (syms[i].st_shndx == SHN_UNDEF || syms[i].st_value == 0) continue;
            if (ELF64_ST_TYPE(syms[i].st_info) != STT_FUNC) continue;
            if (syms[i].st_name >= strsz) continue;
            if (syms[i].st_size < 4) continue;
            ex[n].addr = syms[i].st_value;
            ex[n].size = syms[i].st_size;
            ex[n].name = strs + syms[i].st_name;
            n++;
        }
        if (n < AR_IL2CPP_API_COUNT) { LOGW("il2cpp table: only %u function exports", (unsigned)n); break; }
        qsort(ex, n, sizeof(ArExport), ar_export_cmp);
        pairs = (uint64_t *)calloc(n, sizeof(uint64_t));
        if (!pairs) break;
        /* The guard global is the address used by the most exported functions. */
        for (size_t i = 0; i < n; i++) {
            if (ex[i].size < 40) continue;
            pairs[i] = ar_guard_global(base + (uintptr_t)ex[i].addr, ex[i].size);
        }
        uint64_t guard = 0;
        int best = 0;
        for (size_t i = 0; i < n; i++) {
            if (!pairs[i]) continue;
            int c = 0;
            for (size_t j = i; j < n; j++) if (pairs[j] == pairs[i]) c++;
            if (c > best) { best = c; guard = pairs[i]; }
        }
        if (best < 100 || !guard) {
            LOGW("il2cpp table: guard stubs not found (best=%d)", best);
            break;
        }
        size_t first = n, last = 0;
        for (size_t i = 0; i < n; i++) {
            if (pairs[i] != guard) continue;
            if (i < first) first = i;
            last = i;
        }
        uint64_t bstart = ex[first].addr;
        uint64_t bend = ex[last].addr + ex[last].size;
        size_t start_i = n;
        for (size_t i = 0; i < n; i++) {
            if (ex[i].addr >= bstart) { start_i = i; break; }
        }
        /* Count every export from the first guard stub on, crossing small gaps
         * (guard-less thunks and constant getters live inside the block). */
        size_t cnt = 0, last_in = start_i;
        uint64_t cur_end = bend;
        for (size_t i = start_i; i < n && cnt < AR_IL2CPP_API_COUNT; i++) {
            if (ex[i].addr < cur_end) {
                if (ex[i].addr + ex[i].size > cur_end) cur_end = ex[i].addr + ex[i].size;
                cnt++;
                last_in = i;
            } else if (cnt > 0 && ex[i].addr - cur_end <= 0x200) {
                cur_end = ex[i].addr + ex[i].size;
                cnt++;
                last_in = i;
            } else {
                break;
            }
        }
        if (cnt != AR_IL2CPP_API_COUNT) {
            LOGW("il2cpp table: stub block has %u functions, expected %u", (unsigned)cnt,
                 (unsigned)AR_IL2CPP_API_COUNT);
            break;
        }
        tbl = (void **)calloc(AR_IL2CPP_API_COUNT, sizeof(void *));
        if (!tbl) break;
        size_t k = 0;
        for (size_t i = start_i; i <= last_in && k < AR_IL2CPP_API_COUNT; i++)
            tbl[k++] = (void *)(base + (uintptr_t)ex[i].addr);
        if (k != AR_IL2CPP_API_COUNT) break;
        g_api_by_index = tbl;
        tbl = nullptr;
        g_api_table_ready = true;
        g_api_table_failed = false;
        LOGI("[+] il2cpp API via protected export stubs: %u functions, block %p..%p", (unsigned)k,
             (void *)(base + bstart), (void *)(base + cur_end));
        ok = true;
    } while (0);
    free(tbl);
    free(pairs);
    free(ex);
    munmap(map, fsz);
    return ok;
}

static void *api_sym(const char *name) {
    void *p = g_il2cpp_handle ? dlsym(g_il2cpp_handle, name) : nullptr;
    if (p) return p;
    if (!g_api_table_ready && !g_api_table_failed) ar_resolve_protected_api();
    if (g_api_by_index) {
        for (int i = 0; i < AR_IL2CPP_API_COUNT; i++)
            if (strcmp(kIl2CppApiOrder[i], name) == 0) return g_api_by_index[i];
    }
    if (g_api_table_ready) LOGW("il2cpp API table has no entry for %s", name);
    else if (!g_api_warned) {
        g_api_warned = true;
        LOGW("no il2cpp API table for this game build (cannot resolve %s)", name);
    }
    return nullptr;
}

static bool api_load(void) {
    if (g_api_ready) return true;
    if (!g_api.handle) {
        void *h = dlopen("libil2cpp.so", RTLD_NOW | RTLD_NOLOAD);
        if (!h) h = dlopen("libil2cpp.so", RTLD_NOW);
        if (!h) { LOGW("dlopen libil2cpp.so failed: %s", dlerror()); return false; }
        g_il2cpp_handle = h;
        g_api.handle = h;
    }
    *(void **)&g_api.domain_get = api_sym("il2cpp_domain_get");
    *(void **)&g_api.domain_get_assemblies = api_sym("il2cpp_domain_get_assemblies");
    *(void **)&g_api.assembly_get_image = api_sym("il2cpp_assembly_get_image");
    *(void **)&g_api.class_from_name = api_sym("il2cpp_class_from_name");
    *(void **)&g_api.class_get_method_from_name = api_sym("il2cpp_class_get_method_from_name");
    *(void **)&g_api.class_get_methods = api_sym("il2cpp_class_get_methods");
    *(void **)&g_api.method_get_name = api_sym("il2cpp_method_get_name");
    *(void **)&g_api.method_get_param_count = api_sym("il2cpp_method_get_param_count");
    *(void **)&g_api.method_get_param = api_sym("il2cpp_method_get_param");
    *(void **)&g_api.type_get_name = api_sym("il2cpp_type_get_name");
    *(void **)&g_api.class_get_type = api_sym("il2cpp_class_get_type");
    *(void **)&g_api.type_get_object = api_sym("il2cpp_type_get_object");
    *(void **)&g_api.object_new = api_sym("il2cpp_object_new");
    *(void **)&g_api.object_unbox = api_sym("il2cpp_object_unbox");
    *(void **)&g_api.runtime_invoke = api_sym("il2cpp_runtime_invoke");
    *(void **)&g_api.runtime_class_init = api_sym("il2cpp_runtime_class_init");
    *(void **)&g_api.string_new = api_sym("il2cpp_string_new");
    *(void **)&g_api.array_new = api_sym("il2cpp_array_new");
    *(void **)&g_api.array_length = api_sym("il2cpp_array_length");
    *(void **)&g_api.gchandle_new = api_sym("il2cpp_gchandle_new");
    *(void **)&g_api.free_fn = api_sym("il2cpp_free");
    *(void **)&g_api.format_exception = api_sym("il2cpp_format_exception");
    *(void **)&g_api.thread_attach = api_sym("il2cpp_thread_attach");
    *(void **)&g_api.class_get_field_from_name = api_sym("il2cpp_class_get_field_from_name");
    *(void **)&g_api.field_get_offset = api_sym("il2cpp_field_get_offset");
    *(void **)&g_api.field_get_value = api_sym("il2cpp_field_get_value");
    *(void **)&g_api.field_set_value = api_sym("il2cpp_field_set_value");
    *(void **)&g_api.field_static_get_value = api_sym("il2cpp_field_static_get_value");
    *(void **)&g_api.field_static_set_value = api_sym("il2cpp_field_static_set_value");
    *(void **)&g_api.field_get_type = api_sym("il2cpp_field_get_type");
    *(void **)&g_api.object_get_class = api_sym("il2cpp_object_get_class");
    *(void **)&g_api.class_is_assignable_from = api_sym("il2cpp_class_is_assignable_from");
    *(void **)&g_api.image_get_class_count = api_sym("il2cpp_image_get_class_count");
    *(void **)&g_api.image_get_class = api_sym("il2cpp_image_get_class");
    *(void **)&g_api.class_get_name = api_sym("il2cpp_class_get_name");
    *(void **)&g_api.class_get_namespace = api_sym("il2cpp_class_get_namespace");
    *(void **)&g_api.class_get_parent = api_sym("il2cpp_class_get_parent");
    *(void **)&g_api.class_get_fields = api_sym("il2cpp_class_get_fields");
    *(void **)&g_api.field_get_name = api_sym("il2cpp_field_get_name");
    *(void **)&g_api.method_get_return_type = api_sym("il2cpp_method_get_return_type");
    bool ok = g_api.domain_get && g_api.domain_get_assemblies && g_api.assembly_get_image &&
              g_api.class_from_name && g_api.class_get_method_from_name && g_api.class_get_methods &&
              g_api.method_get_name && g_api.method_get_param_count && g_api.method_get_param &&
              g_api.type_get_name && g_api.class_get_type && g_api.type_get_object && g_api.object_new &&
              g_api.object_unbox && g_api.runtime_invoke && g_api.string_new && g_api.array_new &&
              g_api.array_length && g_api.gchandle_new && g_api.class_get_field_from_name &&
              g_api.field_get_value && g_api.field_set_value && g_api.field_static_get_value &&
              g_api.field_static_set_value && g_api.object_get_class;
    g_api_ready = ok;
    return ok;
}

static void *pin_obj(void *o) {
    if (o && g_api.gchandle_new) g_api.gchandle_new(o, 0);
    return o;
}

static bool g_exc_logged[32];
static const void *g_exc_methods[32];
static int g_exc_count = 0;

static void *invoke_m(const void *m, void *obj, void **params) {
    if (!m || !g_api.runtime_invoke) return nullptr;
    void *exc = nullptr;
    void *r = g_api.runtime_invoke(m, obj, params, &exc);
    if (exc) {
        int slot = -1;
        for (int i = 0; i < g_exc_count; i++) if (g_exc_methods[i] == m) { slot = i; break; }
        if (slot < 0 && g_exc_count < 32) { slot = g_exc_count; g_exc_methods[g_exc_count++] = m; g_exc_logged[slot] = false; }
        if (slot >= 0 && !g_exc_logged[slot]) {
            g_exc_logged[slot] = true;
            char buf[512] = {0};
            if (g_api.format_exception) g_api.format_exception(exc, buf, (int)sizeof(buf) - 1);
            const char *mn = g_api.method_get_name ? g_api.method_get_name(m) : nullptr;
            LOGE("IL2CPP exception in %s (%p): %s", mn ? mn : "?", m, buf[0] ? buf : "(no text)");
        }
    }
    return r;
}
static void *invoke0(const void *m, void *obj) { return invoke_m(m, obj, nullptr); }
static void *invoke1(const void *m, void *obj, void *a0) { void *p[1] = {a0}; return invoke_m(m, obj, p); }
static void *invoke2(const void *m, void *obj, void *a0, void *a1) { void *p[2] = {a0, a1}; return invoke_m(m, obj, p); }
static void *invoke3(const void *m, void *obj, void *a0, void *a1, void *a2) { void *p[3] = {a0, a1, a2}; return invoke_m(m, obj, p); }
static void *invoke4(const void *m, void *obj, void *a0, void *a1, void *a2, void *a3) { void *p[4] = {a0, a1, a2, a3}; return invoke_m(m, obj, p); }

static inline int32_t r_i32(void *o) { return o ? *(int32_t *)g_api.object_unbox(o) : 0; }
static inline bool r_bool(void *o) { return o ? (*(uint8_t *)g_api.object_unbox(o) != 0) : false; }
static inline float r_f32(void *o) { return o ? *(float *)g_api.object_unbox(o) : 0.f; }
static inline Vec2 r_vec2(void *o) { Vec2 v = {0, 0}; if (o) v = *(Vec2 *)g_api.object_unbox(o); return v; }
static inline Vec3 r_vec3(void *o) { Vec3 v = {0, 0, 0}; if (o) v = *(Vec3 *)g_api.object_unbox(o); return v; }
static inline Quat r_quat(void *o) { Quat q = {0, 0, 0, 1}; if (o) q = *(Quat *)g_api.object_unbox(o); return q; }

/* --------------------------- class / method lookup --------------------------- */
static void *g_domain = nullptr;

static void *find_class_ns(const char *ns, const char *name) {
    if (!g_domain) g_domain = g_api.domain_get ? g_api.domain_get() : nullptr;
    if (!g_domain) return nullptr;
    size_t n = 0;
    const void *const *asms = g_api.domain_get_assemblies(g_domain, &n);
    if (!asms) return nullptr;
    for (size_t i = 0; i < n; i++) {
        void *asm_ = (void *)asms[i];
        void *image = g_api.assembly_get_image(asm_);
        if (!image) continue;
        void *k = g_api.class_from_name(image, ns, name);
        if (k) return k;
    }
    return nullptr;
}
static void *find_class_flex(const char *ns, const char *name) {
    void *k = find_class_ns(ns, name);
    if (k) return k;
    if (ns && ns[0]) { k = find_class_ns("", name); if (k) return k; }
    if (strcmp(ns, "OVR") != 0) { k = find_class_ns("OVR", name); if (k) return k; }
    return nullptr;
}
/* Scan every loaded image by short class name. */
static void *scan_class_by_name(const char *name) {
    if (!g_domain) g_domain = g_api.domain_get ? g_api.domain_get() : nullptr;
    if (!g_domain || !g_api.domain_get_assemblies || !g_api.image_get_class_count ||
        !g_api.image_get_class || !g_api.class_get_name)
        return nullptr;
    size_t n = 0;
    const void *const *asms = g_api.domain_get_assemblies(g_domain, &n);
    if (!asms) return nullptr;
    for (size_t i = 0; i < n; i++) {
        void *image = g_api.assembly_get_image((void *)asms[i]);
        if (!image) continue;
        size_t cnt = g_api.image_get_class_count(image);
        for (size_t c = 0; c < cnt; c++) {
            void *k = g_api.image_get_class(image, c);
            if (!k) continue;
            const char *cn = g_api.class_get_name(k);
            if (cn && strcmp(cn, name) == 0) return k;
        }
    }
    return nullptr;
}
static void *find_class_any(const char *full) {
    if (!full || !full[0]) return nullptr;
    static char keys[512][96];
    static void *vals[512];
    static int ncache = 0;
    for (int i = 0; i < ncache; i++)
        if (strcmp(keys[i], full) == 0) return vals[i];
    void *k = nullptr;
    const char *dot = strrchr(full, '.');
    if (dot) {
        char ns[80];
        size_t nl = (size_t)(dot - full);
        if (nl >= sizeof(ns)) nl = sizeof(ns) - 1;
        memcpy(ns, full, nl);
        ns[nl] = 0;
        k = find_class_ns(ns, dot + 1);
    }
    if (!k) k = find_class_ns("", full);
    if (!k) {
        const char *shortn = dot ? dot + 1 : full;
        k = scan_class_by_name(shortn);
    }
    if (k && g_api.runtime_class_init) g_api.runtime_class_init(k);
    if (ncache < 512) {
        snprintf(keys[ncache], sizeof(keys[0]), "%s", full);
        vals[ncache] = k;
        ncache++;
    }
    return k;
}
static const char *type_name_dup(const void *type) {
    if (!type || !g_api.type_get_name) return nullptr;
    const char *n = g_api.type_get_name(type);
    if (!n) return nullptr;
    char *copy = strdup(n);
    if (g_api.free_fn) g_api.free_fn((void *)n);
    return copy;
}
static const char *type_short_name(const char *n) {
    const char *s = n;
    for (const char *p = n; p && *p; p++)
        if (*p == '.' || *p == '/' || *p == '+') s = p + 1;
    return s;
}
static bool type_name_is(const void *type, const char *short_or_full) {
    const char *n = type_name_dup(type);
    if (!n) return false;
    bool ok = strcmp(n, short_or_full) == 0 ||
              strcmp(type_short_name(n), type_short_name(short_or_full)) == 0;
    free((void *)n);
    return ok;
}
static const void *find_overload(void *klass, const char *name, int argc, const char *p0, const char *p1,
                                 const char *p2, const char *p3) {
    if (!klass) return nullptr;
    void *iter = nullptr;
    const char *want[4] = {p0, p1, p2, p3};
    const void *m;
    while ((m = g_api.class_get_methods(klass, &iter)) != nullptr) {
        const char *mn = g_api.method_get_name(m);
        if (!mn || strcmp(mn, name) != 0) continue;
        if (g_api.method_get_param_count(m) != argc) continue;
        bool ok = true;
        for (int i = 0; i < argc && i < 4; i++) {
            if (!want[i]) continue;
            const void *pt = g_api.method_get_param(m, (uint32_t)i);
            if (!type_name_is(pt, want[i])) { ok = false; break; }
        }
        if (ok) return m;
    }
    return nullptr;
}
static void *meth(void *klass, const char *name, int argc) {
    if (!klass || !g_api.class_get_method_from_name) return nullptr;
    return g_api.class_get_method_from_name(klass, name, argc);
}
static void *fld(void *klass, const char *name) {
    if (!klass || !g_api.class_get_field_from_name) return nullptr;
    return g_api.class_get_field_from_name(klass, name);
}

/* ---------------------------------- state ----------------------------------- */
static const int FBW = 1080, FBH = 720; /* StripesIMGUI design size */
static const float PANEL_W = 0.40f, PANEL_H = 0.2667f; /* 1080 x 720 panel, 0.40 m wide */
static const float HOVER_DIST = 0.40f;
static const float TRIG_THRESH = 0.55f;

static void *k_go = nullptr, *k_tr = nullptr, *k_rt = nullptr, *k_component = nullptr;
static void *k_canvas = nullptr, *k_image = nullptr, *k_texture = nullptr, *k_tex2d = nullptr;
static void *k_sprite = nullptr, *k_object = nullptr;
static void *k_camera = nullptr, *k_ovrinput = nullptr, *k_byte = nullptr;

struct Methods {
    const void *go_ctor1, *go_addcomp, *go_getcomp, *go_set_active;
    const void *comp_get_transform;
    const void *tr_set_parent, *tr_set_pos, *tr_set_rot, *tr_set_scale, *tr_get_rot;
    const void *tr_get_parent, *tr_transform_point;
    const void *rt_set_amin, *rt_set_amax, *rt_set_pivot, *rt_set_apos, *rt_set_size;
    const void *canvas_set_mode, *canvas_set_sort, *canvas_set_cam;
    const void *graphic_set_color, *graphic_set_raycast, *image_set_sprite;
    const void *tex_set_wrap, *tex_set_filter, *tex2d_ctor4, *tex2d_loadraw, *tex2d_apply;
    const void *sprite_create4, *object_find_one, *camera_main, *dont_destroy;
    const void *ovr_get_btn, *ovr_get_axis1d, *ovr_get_axis2d, *ovr_pos, *ovr_rot, *ovr_vibrate;
} M2;
static bool g_methods_ready = false;
/* m_CachedPtr offset in UnityEngine.Object (read from FieldInfo at startup). */
static uint32_t g_object_cached_off = 0x10;

static void *g_cam = nullptr, *g_eye = nullptr, *g_track = nullptr;
static long long g_last_rig_try = 0;
static uint8_t *g_fb = nullptr;
static void *g_panel_go = nullptr, *g_panel_rt = nullptr, *g_panel_canvas = nullptr;
static void *g_fb_tex = nullptr, *g_fb_arr = nullptr, *g_fb_sprite = nullptr;
static bool g_ui_ready = false, g_panel_active = false, g_menu_open = false;
static float g_anim = 0.0f;
static void *g_cursor_go = nullptr, *g_cursor_rt = nullptr;
static bool g_cursor_shown = false;
static float g_cursor_x = -1000.0f, g_cursor_y = -1000.0f;
static const float CURSOR_PX = 34.0f; /* cursor image size, in menu pixels (1080 x 720) */
static Vec3 g_local_offset = {0.0f, 0.10f, 0.04f};
static Quat g_local_rot = {0.537300f, 0.0f, 0.0f, 0.843391f}; /* Euler(65, 0, 0) */
static Vec3 g_panel_pos = {0, 0, 0};
static Quat g_panel_rot = {0, 0, 0, 1};
static bool g_prev_toggle = false, g_prev_clicked = false, g_scroll_click_block = false;
static bool g_haptic_on = false;
static long long g_haptic_until = 0;

/* --------------------------- IL2CPP object helpers --------------------------- */
static void *go_new(const char *name) {
    if (!k_go || !M2.go_ctor1) return nullptr;
    void *go = g_api.object_new(k_go);
    if (!go) return nullptr;
    invoke1(M2.go_ctor1, go, g_api.string_new(name));
    return go;
}
static void *go_add_comp(void *go, void *klass) {
    if (!go || !klass || !M2.go_addcomp) return nullptr;
    void *type = g_api.type_get_object(g_api.class_get_type(klass));
    if (!type) return nullptr;
    return invoke1(M2.go_addcomp, go, type);
}
static void *go_get_comp(void *go, void *klass) {
    if (!go || !klass || !M2.go_getcomp) return nullptr;
    void *type = g_api.type_get_object(g_api.class_get_type(klass));
    if (!type) return nullptr;
    return invoke1(M2.go_getcomp, go, type);
}
static void go_set_active(void *go, bool on) {
    if (!go || !M2.go_set_active) return;
    bool v = on;
    invoke1(M2.go_set_active, go, &v);
}
static void tr_set_parent(void *child, void *parent, bool world_stays) {
    if (!child || !parent || !M2.tr_set_parent) return;
    bool ws = world_stays;
    invoke2(M2.tr_set_parent, child, parent, &ws);
}
static void tr_set_pos(void *tr, Vec3 p) { if (tr && M2.tr_set_pos) invoke1(M2.tr_set_pos, tr, &p); }
static void tr_set_rot(void *tr, Quat q) { if (tr && M2.tr_set_rot) invoke1(M2.tr_set_rot, tr, &q); }
static void tr_set_scale(void *tr, Vec3 s) { if (tr && M2.tr_set_scale) invoke1(M2.tr_set_scale, tr, &s); }
static Quat tr_get_rot(void *tr) { return (tr && M2.tr_get_rot) ? r_quat(invoke0(M2.tr_get_rot, tr)) : q_ident(); }
static Vec3 tr_transform_point(void *tr, Vec3 p) {
    return (tr && M2.tr_transform_point) ? r_vec3(invoke1(M2.tr_transform_point, tr, &p)) : p;
}
static void rt_set_amin(void *rt, float x, float y) { Vec2 v = {x, y}; if (rt && M2.rt_set_amin) invoke1(M2.rt_set_amin, rt, &v); }
static void rt_set_amax(void *rt, float x, float y) { Vec2 v = {x, y}; if (rt && M2.rt_set_amax) invoke1(M2.rt_set_amax, rt, &v); }
static void rt_set_pivot(void *rt, float x, float y) { Vec2 v = {x, y}; if (rt && M2.rt_set_pivot) invoke1(M2.rt_set_pivot, rt, &v); }
static void rt_set_apos(void *rt, float x, float y) { Vec2 v = {x, y}; if (rt && M2.rt_set_apos) invoke1(M2.rt_set_apos, rt, &v); }
static void rt_set_size(void *rt, float w, float h) { Vec2 v = {w, h}; if (rt && M2.rt_set_size) invoke1(M2.rt_set_size, rt, &v); }
static void rt_box(void *rt, float x, float y, float w, float h) {
    rt_set_amin(rt, 0.f, 1.f);
    rt_set_amax(rt, 0.f, 1.f);
    rt_set_pivot(rt, 0.f, 1.f);
    rt_set_apos(rt, x, -y);
    rt_set_size(rt, w, h);
}
static void set_color(void *comp, Color c) { if (comp && M2.graphic_set_color) invoke1(M2.graphic_set_color, comp, &c); }
static void set_raycast_off(void *comp) {
    if (comp && M2.graphic_set_raycast) { int32_t z = 0; invoke1(M2.graphic_set_raycast, comp, &z); }
}

/* ------------------------------ texture helpers ------------------------------ */
static void *make_rgba_texture(int w, int h, void **out_arr) {
    if (!k_tex2d || !M2.tex2d_ctor4 || !k_byte) return nullptr;
    void *tex = g_api.object_new(k_tex2d);
    if (!tex) return nullptr;
    int32_t tw = w, th = h, fmt = 4 /* RGBA32 */, mip = 0;
    invoke4(M2.tex2d_ctor4, tex, &tw, &th, &fmt, &mip);
    void *arr = g_api.array_new(k_byte, (size_t)w * (size_t)h * 4);
    if (arr) {
        memset((uint8_t *)arr + 0x20, 0, (size_t)w * (size_t)h * 4);
        invoke1(M2.tex2d_loadraw, tex, arr);
    }
    invoke0(M2.tex2d_apply, tex);
    int32_t clampMode = 1, bilinear = 1;
    invoke1(M2.tex_set_wrap, tex, &clampMode);
    invoke1(M2.tex_set_filter, tex, &bilinear);
    pin_obj(tex);
    if (out_arr) *out_arr = pin_obj(arr);
    return tex;
}
static void *make_sprite_from_tex(void *tex, int w, int h) {
    if (!tex || !M2.sprite_create4) return nullptr;
    Rect rc = {0.f, 0.f, (float)w, (float)h};
    Vec2 pv = {0.5f, 0.5f};
    float ppu = 100.0f;
    void *spr = invoke4(M2.sprite_create4, nullptr, tex, &rc, &pv, &ppu);
    if (spr) pin_obj(spr);
    return spr;
}
static void upload_texture(void *tex, void *arr, const uint8_t *pixels, size_t bytes) {
    if (!tex || !arr || !pixels) return;
    memcpy((uint8_t *)arr + 0x20, pixels, bytes);
    invoke1(M2.tex2d_loadraw, tex, arr);
    invoke0(M2.tex2d_apply, tex);
}
static void *make_image_full(void *parent_rt, void *sprite, float w, float h) {
    void *go = pin_obj(go_new("menu_img"));
    if (!go) return nullptr;
    void *comp = go_add_comp(go, k_image);
    void *rt = go_get_comp(go, k_rt);
    if (!comp || !rt) return nullptr;
    pin_obj(comp);
    pin_obj(rt);
    tr_set_parent(rt, parent_rt, false);
    rt_box(rt, 0.f, 0.f, w, h);
    if (sprite) invoke1(M2.image_set_sprite, comp, sprite);
    set_color(comp, rgba(1.f, 1.f, 1.f, 1.f));
    set_raycast_off(comp);
    return go;
}
/* ----------------------------- method resolution ----------------------------- */
static void xr_init(void);
static bool resolve_all(void) {
    if (!api_load()) return false;
    if (!g_domain) g_domain = g_api.domain_get();
    if (!g_domain) return false;

    if (!k_go) k_go = find_class_ns("UnityEngine", "GameObject");
    if (!k_tr) k_tr = find_class_ns("UnityEngine", "Transform");
    if (!k_rt) k_rt = find_class_ns("UnityEngine", "RectTransform");
    if (!k_component) k_component = find_class_ns("UnityEngine", "Component");
    if (!k_canvas) k_canvas = find_class_ns("UnityEngine", "Canvas");
    if (!k_image) k_image = find_class_ns("UnityEngine.UI", "Image");
    if (!k_texture) k_texture = find_class_ns("UnityEngine", "Texture");
    if (!k_tex2d) k_tex2d = find_class_ns("UnityEngine", "Texture2D");
    if (!k_sprite) k_sprite = find_class_ns("UnityEngine", "Sprite");
    if (!k_object) k_object = find_class_ns("UnityEngine", "Object");
    if (!k_camera) k_camera = find_class_ns("UnityEngine", "Camera");
    if (!k_ovrinput) k_ovrinput = find_class_flex("OVR", "OVRInput");
    if (!k_byte) k_byte = find_class_ns("System", "Byte");

    bool classes_ok = k_go && k_tr && k_rt && k_component && k_canvas && k_image && k_texture && k_tex2d &&
                      k_sprite && k_object && k_camera && k_byte;
    if (!classes_ok) {
        static long long last_missing_log = 0;
        long long now = mono_ns();
        if (now - last_missing_log > 3000000000LL) {
            last_missing_log = now;
            LOGW("waiting for classes: go=%d tr=%d rt=%d canvas=%d image=%d tex2d=%d sprite=%d byte=%d",
                 !!k_go, !!k_tr, !!k_rt, !!k_canvas, !!k_image, !!k_tex2d, !!k_sprite, !!k_byte);
        }
        return false;
    }
    if (g_methods_ready) return true;

    static bool inited = false;
    if (!inited) {
        void *all[] = {k_go, k_tr, k_rt, k_component, k_canvas, k_image, k_texture, k_tex2d, k_sprite,
                       k_object, k_camera, k_ovrinput};
        for (size_t i = 0; i < sizeof(all) / sizeof(all[0]); i++)
            if (all[i] && g_api.runtime_class_init) g_api.runtime_class_init(all[i]);
        inited = true;
    }

    M2.go_ctor1 = meth(k_go, ".ctor", 1);
    M2.go_addcomp = meth(k_go, "AddComponent", 1);
    M2.go_getcomp = meth(k_go, "GetComponent", 1);
    M2.go_set_active = meth(k_go, "SetActive", 1);
    M2.comp_get_transform = meth(k_component, "get_transform", 0);
    M2.tr_set_parent = meth(k_tr, "SetParent", 2);
    M2.tr_set_pos = meth(k_tr, "set_position", 1);
    M2.tr_set_rot = meth(k_tr, "set_rotation", 1);
    M2.tr_set_scale = meth(k_tr, "set_localScale", 1);
    M2.tr_get_rot = meth(k_tr, "get_rotation", 0);
    M2.tr_get_parent = meth(k_tr, "get_parent", 0);
    M2.tr_transform_point = meth(k_tr, "TransformPoint", 1);
    M2.rt_set_amin = meth(k_rt, "set_anchorMin", 1);
    M2.rt_set_amax = meth(k_rt, "set_anchorMax", 1);
    M2.rt_set_pivot = meth(k_rt, "set_pivot", 1);
    M2.rt_set_apos = meth(k_rt, "set_anchoredPosition", 1);
    M2.rt_set_size = meth(k_rt, "set_sizeDelta", 1);
    M2.canvas_set_mode = meth(k_canvas, "set_renderMode", 1);
    M2.canvas_set_sort = meth(k_canvas, "set_sortingOrder", 1);
    M2.canvas_set_cam = meth(k_canvas, "set_worldCamera", 1);
    void *k_graphic = find_class_ns("UnityEngine.UI", "Graphic");
    M2.graphic_set_color = meth(k_graphic, "set_color", 1);
    M2.graphic_set_raycast = meth(k_graphic, "set_raycastTarget", 1);
    M2.image_set_sprite = meth(k_image, "set_sprite", 1);
    M2.tex_set_wrap = meth(k_texture, "set_wrapMode", 1);
    M2.tex_set_filter = meth(k_texture, "set_filterMode", 1);
    M2.tex2d_ctor4 = find_overload(k_tex2d, ".ctor", 4, nullptr, nullptr, "UnityEngine.TextureFormat", nullptr);
    M2.tex2d_loadraw = meth(k_tex2d, "LoadRawTextureData", 1);
    M2.tex2d_apply = meth(k_tex2d, "Apply", 0);
    M2.sprite_create4 = meth(k_sprite, "Create", 4);
    M2.object_find_one = find_overload(k_object, "FindObjectOfType", 1, "System.Type", nullptr, nullptr, nullptr);
    M2.camera_main = meth(k_camera, "get_main", 0);
    M2.dont_destroy = meth(k_object, "DontDestroyOnLoad", 1);
    {
        const void *cpf = g_api.class_get_field_from_name ? fld(k_object, "m_CachedPtr") : nullptr;
        if (cpf && g_api.field_get_offset) {
            uint32_t off = g_api.field_get_offset(cpf);
            if (off >= 8 && off <= 0x100) g_object_cached_off = off;
        }
    }
    if (k_ovrinput) {
        M2.ovr_get_btn = find_overload(k_ovrinput, "Get", 2, "OVRInput.Button", "OVRInput.Controller", nullptr, nullptr);
        M2.ovr_get_axis1d = find_overload(k_ovrinput, "Get", 2, "OVRInput.Axis1D", "OVRInput.Controller", nullptr, nullptr);
        M2.ovr_get_axis2d = find_overload(k_ovrinput, "Get", 2, "OVRInput.Axis2D", "OVRInput.Controller", nullptr, nullptr);
        M2.ovr_pos = meth(k_ovrinput, "GetLocalControllerPosition", 1);
        M2.ovr_rot = meth(k_ovrinput, "GetLocalControllerRotation", 1);
        M2.ovr_vibrate = meth(k_ovrinput, "SetControllerVibration", 3);
    }

    bool ok = M2.go_ctor1 && M2.go_addcomp && M2.go_getcomp && M2.go_set_active && M2.comp_get_transform &&
              M2.tr_set_parent && M2.tr_set_pos && M2.tr_set_rot && M2.tr_set_scale && M2.tr_get_rot &&
              M2.tr_transform_point && M2.rt_set_amin && M2.rt_set_amax &&
              M2.rt_set_pivot && M2.rt_set_apos && M2.rt_set_size && M2.canvas_set_mode && M2.canvas_set_sort &&
              M2.canvas_set_cam && M2.graphic_set_color && M2.graphic_set_raycast && M2.image_set_sprite &&
              M2.tex_set_wrap && M2.tex_set_filter && M2.tex2d_ctor4 && M2.tex2d_loadraw && M2.tex2d_apply &&
              M2.sprite_create4 && M2.camera_main;
    if (!ok) {
        static bool logged = false;
        if (!logged) {
            logged = true;
            LOGE("method resolution incomplete");
            LOGW("methods: go=%d add=%d comp=%d tr=%d rt=%d canvas=%d graphic=%d image=%d tex2d=%d sprite=%d",
                 !!M2.go_ctor1, !!M2.go_addcomp, !!M2.comp_get_transform, !!M2.tr_set_parent, !!M2.rt_set_amin,
                 !!M2.canvas_set_mode, !!M2.graphic_set_color, !!M2.image_set_sprite, !!M2.tex2d_ctor4,
                 !!M2.sprite_create4);
        }
        return false;
    }
    g_methods_ready = true;
    LOGI("[+] IL2CPP API ready: classes and methods resolved (ovr=%d/%d/%d)", !!M2.ovr_get_btn, !!M2.ovr_get_axis1d,
         !!M2.ovr_get_axis2d);
    xr_init();
    return true;
}

/* ------------------------------ menu UI (StripesIMGUI) ----------------------- */
/* The template draws the menu with the processor and copies the picture into a
 * Unity texture. Both are heavy, so the template runs on its own thread. The game
 * thread only hands over the pointer each tick and uploads a finished picture.
 * That keeps the game smooth while the menu animates, scrolls or is hovered. */
struct UiInput { float x, y, dt, scroll; int on, down; };
static pthread_mutex_t g_ui_mx = PTHREAD_MUTEX_INITIALIZER;
static pthread_cond_t g_ui_cv = PTHREAD_COND_INITIALIZER;
static UiInput g_ui_in = {0, 0, 1.0f / 60.0f, 0, 0, 0};
static uint64_t g_ui_seq = 0;        /* bumped by the game thread every tick */
static bool g_ui_want_open = false;  /* game thread -> UI thread */
static bool g_ui_x_closed = false;   /* UI thread -> game thread: the X was clicked */
static bool g_ui_fresh = false;      /* g_fb_join holds a picture not yet uploaded */
static uint8_t *g_fb_join = nullptr; /* latest finished picture (front buffer) */
static volatile int g_ui_visible_flag = 1;
static volatile int g_ui_msz = 1000; /* template "Menu size" in 1/1000 */
static bool g_ui_thread_started = false;

static void ui_lock(void) { pthread_mutex_lock(&g_ui_mx); }
static void ui_unlock(void) { pthread_mutex_unlock(&g_ui_mx); }
static void ui_wait_locked(uint64_t seen, int ms) { /* lock is held */
    if (g_ui_seq != seen) return;
    struct timespec ts;
    clock_gettime(CLOCK_REALTIME, &ts);
    ts.tv_nsec += (long)ms * 1000000L;
    if (ts.tv_nsec >= 1000000000L) { ts.tv_sec += 1; ts.tv_nsec -= 1000000000L; }
    pthread_cond_timedwait(&g_ui_cv, &g_ui_mx, &ts);
}
static void *ui_worker(void *arg) {
    (void)arg;
    /* Warm up: build the font atlas and the sound stream before the menu opens. */
    {
        stripes::Pointer none;
        stripes::Frame(g_fb, FBW, FBH, none, 1.0f / 60.0f, 0);
    }
    LOGI("[+] StripesIMGUI ready: menu %dx%d, %d mods", FBW, FBH, (int)M_COUNT);
    uint64_t seen = 0;
    bool applied_open = false;
    bool x_pending = false; /* the X was clicked; wait until the game thread has seen it */
    for (;;) {
        UiInput in;
        bool open;
        ui_lock();
        ui_wait_locked(seen, 8);
        seen = g_ui_seq;
        in = g_ui_in;
        open = g_ui_want_open;
        ui_unlock();

        if (open && x_pending) open = false; /* game thread has not seen the X close yet */
        if (!open) x_pending = false;        /* handshake done */
        if (open != applied_open) {
            stripes::SetOpen(open);
            applied_open = open;
        }
        bool visible = open || stripes::IsVisible();
        __atomic_store_n(&g_ui_visible_flag, visible ? 1 : 0, __ATOMIC_RELAXED);
        __atomic_store_n(&g_ui_msz, (int)(stripes::MenuSize() * 1000.0f + 0.5f), __ATOMIC_RELAXED);
        if (!visible) {
            ui_lock();
            ui_wait_locked(seen, 20);
            seen = g_ui_seq;
            ui_unlock();
            continue;
        }
        stripes::Pointer ptr;
        ptr.on = in.on != 0;
        ptr.x = in.x;
        ptr.y = in.y;
        ptr.down = in.down != 0;
        ptr.scroll = in.scroll;
        bool fresh = stripes::Frame(g_fb, FBW, FBH, ptr, in.dt, 0);
        if (open && !stripes::IsOpen()) {
            /* The template's X button closed the menu: tell the game thread. */
            applied_open = false;
            x_pending = true;
            ui_lock();
            g_ui_x_closed = true;
            g_ui_want_open = false;
            ui_unlock();
        }
        if (fresh) {
            ui_lock();
            uint8_t *t = g_fb;
            g_fb = g_fb_join;
            g_fb_join = t;
            g_ui_fresh = true;
            ui_unlock();
        }
        ui_lock();
        ui_wait_locked(seen, fresh ? 4 : 14);
        seen = g_ui_seq;
        ui_unlock();
    }
    return nullptr;
}
static void ui_init(void) {
    if (!g_fb) g_fb = (uint8_t *)calloc((size_t)FBW * FBH * 4, 1);
    if (!g_fb_join) g_fb_join = (uint8_t *)calloc((size_t)FBW * FBH * 4, 1);
    if (!g_fb || !g_fb_join || g_ui_thread_started) return;
    pthread_t th;
    if (pthread_create(&th, nullptr, ui_worker, nullptr) == 0) {
        pthread_detach(th);
        pthread_setname_np(th, "StripesUI");
        g_ui_thread_started = true;
    } else {
        LOGE("failed to start menu UI thread");
    }
}
/* Called on the game thread: copies a finished picture into the Unity texture. */
static void ui_upload_if_ready(void) {
    if (!g_fb_tex || !g_fb_arr) return;
    ui_lock();
    if (g_ui_fresh && g_fb_join) {
        upload_texture(g_fb_tex, g_fb_arr, g_fb_join, (size_t)FBW * FBH * 4);
        g_ui_fresh = false;
    }
    ui_unlock();
}

/* ------------------------------- panel build --------------------------------- */
static void build_panel(void) {
    g_panel_go = pin_obj(go_new(MR_MENU_TITLE));
    if (!g_panel_go) return;
    /* Keep the menu alive across scene loads (splash -> menu -> match). */
    if (M2.dont_destroy) invoke1(M2.dont_destroy, nullptr, g_panel_go);
    else LOGW("DontDestroyOnLoad not found: panel will not survive scene loads");
    g_panel_canvas = go_add_comp(g_panel_go, k_canvas);
    g_panel_rt = go_get_comp(g_panel_go, k_rt);
    if (!g_panel_canvas || !g_panel_rt) { LOGE("panel canvas creation failed"); return; }
    pin_obj(g_panel_canvas);
    pin_obj(g_panel_rt);
    int32_t mode = 2, order = 1000; /* RenderMode.WorldSpace */
    invoke1(M2.canvas_set_mode, g_panel_canvas, &mode);
    invoke1(M2.canvas_set_sort, g_panel_canvas, &order);
    invoke1(M2.canvas_set_cam, g_panel_canvas, g_cam);
    rt_set_amin(g_panel_rt, 0.5f, 0.5f);
    rt_set_amax(g_panel_rt, 0.5f, 0.5f);
    rt_set_pivot(g_panel_rt, 0.5f, 0.5f);
    rt_set_size(g_panel_rt, (float)FBW, (float)FBH);
    rt_set_apos(g_panel_rt, 0.f, 0.f);
    tr_set_scale(g_panel_rt, v3(1.f, 1.f, 1.f));
    g_fb_tex = make_rgba_texture(FBW, FBH, &g_fb_arr);
    g_fb_sprite = make_sprite_from_tex(g_fb_tex, FBW, FBH);
    if (!g_fb_tex || !g_fb_sprite) { LOGE("panel texture creation failed"); return; }
    make_image_full(g_panel_rt, g_fb_sprite, (float)FBW, (float)FBH);
    /* Cursor: a white dot with a dark halo. Unity draws it, so it stays smooth:
     * the game thread only moves it to where the right-hand ray hits the panel. */
    {
        void *carr = nullptr;
        void *ctex = make_rgba_texture(32, 32, &carr);
        if (ctex && carr) {
            static uint8_t cpix[32 * 32 * 4];
            for (int y = 0; y < 32; y++)
                for (int x = 0; x < 32; x++) {
                    float dx = (float)x + 0.5f - 16.0f, dy = (float)y + 0.5f - 16.0f;
                    float r = sqrtf(dx * dx + dy * dy);
                    float core = clampf(9.0f - r, 0.0f, 1.0f);          /* white center, radius 9 */
                    float halo = clampf(15.5f - r, 0.0f, 1.0f) * 0.62f; /* dark ring, radius 15.5 */
                    float a = core + halo * (1.0f - core);
                    uint8_t *px = cpix + ((size_t)y * 32 + x) * 4;
                    uint8_t c = a > 0.004f ? (uint8_t)(255.0f * clampf(core / a, 0.0f, 1.0f) + 0.5f) : 0;
                    px[0] = c;
                    px[1] = c;
                    px[2] = c;
                    px[3] = (uint8_t)(a * 255.0f + 0.5f);
                }
            upload_texture(ctex, carr, cpix, sizeof(cpix));
            void *cspr = make_sprite_from_tex(ctex, 32, 32);
            if (cspr) {
                g_cursor_go = make_image_full(g_panel_rt, cspr, CURSOR_PX, CURSOR_PX);
                if (g_cursor_go) {
                    g_cursor_rt = go_get_comp(g_cursor_go, k_rt); /* make_image_full pinned it */
                    go_set_active(g_cursor_go, false);
                }
            }
        }
    }
    go_set_active(g_panel_go, false);
    g_panel_active = false;
}

/* ---------------------------------- camera ----------------------------------- */
static void close_menu(void);
static bool obj_alive(void *o) {
    if (!o) return false;
    const void *cached = *(void *const *)((const uint8_t *)o + g_object_cached_off);
    return cached != nullptr;
}

static bool refresh_rig(void) {
    long long now = mono_ns();
    bool switched = false;
    if (obj_alive(g_cam) && obj_alive(g_eye) && obj_alive(g_track)) {
        /* Camera.main can change while the old camera stays alive: check slowly. */
        if (now - g_last_rig_try < 1000000000LL) return true;
        g_last_rig_try = now;
        if (!k_camera || !M2.camera_main) return true;
        void *cam = invoke0(M2.camera_main, nullptr);
        if (!obj_alive(cam) || cam == g_cam) return true;
        g_cam = pin_obj(cam);
        switched = true;
    } else {
        if (now - g_last_rig_try < 300000000LL) return false;
        g_last_rig_try = now;
        if (!k_camera || !M2.camera_main) return false;
        void *cam = invoke0(M2.camera_main, nullptr);
        if (!obj_alive(cam)) return false;
        g_cam = pin_obj(cam);
        switched = true;
    }
    if (!M2.comp_get_transform) return false;
    g_eye = nullptr;
    g_track = nullptr;
    void *eye_tr = invoke0(M2.comp_get_transform, g_cam);
    if (!obj_alive(eye_tr)) return false;
    void *parent_tr = M2.tr_get_parent ? invoke0(M2.tr_get_parent, eye_tr) : nullptr;
    g_eye = pin_obj(eye_tr);
    g_track = pin_obj(obj_alive(parent_tr) ? parent_tr : eye_tr);
    if (g_panel_canvas && M2.canvas_set_cam) invoke1(M2.canvas_set_cam, g_panel_canvas, g_cam);
    if (switched && g_menu_open) close_menu();
    LOGI("[+] camera rig ready (cam=%p eye=%p track=%p)", g_cam, g_eye, g_track);
    return true;
}

typedef float (*GetDeltaTimeFn)(void);
static GetDeltaTimeFn g_dt_orig = nullptr;
static volatile int g_dt_installed = 0;
static volatile int g_in_tick = 0;
static long long g_last_tick_ns = 0;
static void menu_tick(float dt);

static bool is_unity_main_thread(void) {
    static volatile int main_tid = 0;
    int tid = (int)syscall(SYS_gettid);
    if (tid == main_tid) return true;
    char path[64];
    snprintf(path, sizeof(path), "/proc/self/task/%d/comm", tid);
    int fd = open(path, O_RDONLY);
    if (fd < 0) return false;
    char nm[16] = {0};
    ssize_t n = read(fd, nm, sizeof(nm) - 1);
    close(fd);
    /* Unity names its main thread "UnityMain" on some versions and
     * "Unity Main" on others. */
    if (n > 0 && (strncmp(nm, "UnityMain", 9) == 0 || strncmp(nm, "Unity Main", 10) == 0)) {
        main_tid = tid;
        LOGI("[+] Unity main thread found: tid=%d (comm=%s)", tid, nm);
        return true;
    }
    return false;
}

extern "C" __attribute__((used, noinline)) float ar_delta_hook(void) {
    GetDeltaTimeFn orig = g_dt_orig;
    float dt = orig ? orig() : 0.016f;
    if (!g_in_tick && !g_api.handle) api_load();
    if (!g_in_tick && is_unity_main_thread()) {
        long long now = mono_ns();
        if (now - g_last_tick_ns >= 5000000LL) {
            float tick_dt = dt;
            if (g_last_tick_ns > 0) tick_dt = clampf((float)(now - g_last_tick_ns) * 1e-9f, 0.001f, 0.05f);
            g_last_tick_ns = now;
            g_in_tick = 1;
            menu_tick(tick_dt);
            g_in_tick = 0;
        }
    }
    return dt;
}

static uint64_t g_dt_slot = 0;
static const void *g_dt_wrapper = nullptr;

static uint64_t resolve_dt_slot(void) {
    if (!g_api.class_get_method_from_name) return 0;
    void *k_time = find_class_ns("UnityEngine", "Time");
    if (!k_time) return 0;
    const void *m = g_api.class_get_method_from_name(k_time, "get_deltaTime", 0);
    if (!m) return 0;
    const void *wrapper = *(const void *const *)m; /* MethodInfo.methodPointer */
    if (!wrapper) return 0;
    const uint32_t *w = (const uint32_t *)wrapper;
    if (w[0] != 0xA9BF4FFEu) return 0;                 /* stp x30, x19, [sp, #-0x10]! */
    if ((w[1] & 0x9F000000u) != 0x90000000u) return 0; /* adrp x19, page */
    if ((w[1] & 0x1Fu) != 19u) return 0;
    if ((w[2] & 0xFFC00000u) != 0xF9400000u) return 0; /* ldr x0, [x19, #imm] */
    if ((w[2] & 0x1Fu) != 0u || ((w[2] >> 5) & 0x1Fu) != 19u) return 0;
    uint64_t imm = (uint64_t)((w[2] >> 10) & 0xFFFu) << 3;
    int64_t immlo = (int64_t)((w[1] >> 29) & 3u);
    int64_t immhi = (int64_t)((w[1] >> 5) & 0x7FFFFu);
    int64_t simm = (immhi << 2) | immlo;
    if (simm & (1LL << 20)) simm -= (1LL << 21);
    uint64_t pc = (uint64_t)(uintptr_t)wrapper + 4; /* PC of the adrp instruction */
    uint64_t page = (pc & ~0xFFFULL) + (uint64_t)(simm << 12);
    g_dt_wrapper = wrapper;
    return page + imm;
}

static void *dt_hook_thread(void *) {
    for (int i = 0; i < 4000 && (!g_api_ready || !g_domain); i++) {
        if (!g_api_ready) api_load();
        if (g_api_ready && !g_domain) g_domain = g_api.domain_get ? g_api.domain_get() : nullptr;
        if (!g_api_ready || !g_domain) usleep(15000);
    }
    if (!g_api_ready || !g_domain) { LOGE("tick hook: IL2CPP API not ready"); return nullptr; }
    if (g_api.thread_attach) g_api.thread_attach(g_domain);
    long ps = sysconf(_SC_PAGESIZE);
    if (ps <= 0) ps = 4096;
    for (int i = 0; i < 3600; i++) {
        if (!g_dt_slot) g_dt_slot = resolve_dt_slot();
        if (g_dt_slot) {
            uint64_t cur = __atomic_load_n((uint64_t *)(uintptr_t)g_dt_slot, __ATOMIC_ACQUIRE);
            if (cur != 0 && cur != (uint64_t)(uintptr_t)&ar_delta_hook) {
                if (mprotect((void *)(g_dt_slot & ~(uint64_t)(ps - 1)), (size_t)ps, PROT_READ | PROT_WRITE) != 0) {
                    LOGE("tick hook: mprotect slot failed: %s", strerror(errno));
                    return nullptr;
                }
                g_dt_orig = (GetDeltaTimeFn)(uintptr_t)cur;
                __atomic_store_n((uint64_t *)(uintptr_t)g_dt_slot, (uint64_t)(uintptr_t)&ar_delta_hook, __ATOMIC_RELEASE);
                __builtin___clear_cache((char *)g_dt_slot, (char *)g_dt_slot + 8);
                g_dt_installed = 1;
                LOGI("[+] main-thread tick installed (wrapper=%p slot=%p orig=%p)", g_dt_wrapper,
                     (void *)(uintptr_t)g_dt_slot, (void *)(uintptr_t)cur);
                return nullptr;
            }
        }
        usleep(15000);
    }
    LOGE("tick hook: Time.get_deltaTime slot never resolved");
    return nullptr;
}

/* ---------------------------------- input ------------------------------------ */
/* XR fallback: OVRInput stays first; UnityEngine.XR.InputDevices fills in when
 * OVRInput is missing or returns zero. XRNode 4 = LeftHand, 5 = RightHand. */
static void *k_xr_devices = nullptr, *k_xr_device = nullptr, *k_xr_common = nullptr;
struct XrUsage {
    alignas(16) unsigned char bytes[64];
    bool ok;
};
static XrUsage ux_primaryButton, ux_secondaryButton, ux_gripButton, ux_triggerButton, ux_trigger, ux_stick;
static XrUsage ux_pointerPos, ux_pointerRot, ux_aimPos, ux_aimRot, ux_devicePos, ux_deviceRot;
static const void *xr_try_bool_m = nullptr, *xr_try_float_m = nullptr, *xr_try_vec2_m = nullptr;
static const void *xr_try_vec3_m = nullptr, *xr_try_quat_m = nullptr;
static void *xr_dev_left = nullptr, *xr_dev_right = nullptr; /* boxed XR.InputDevice */
static bool g_xr_ready = false, g_xr_tried = false;
static long long g_xr_last_dev_refresh = 0;
static int g_xr_pose_mode[2] = {-1, -1};

static void *xr_get_device(int xrnode) {
    if (!k_xr_devices) return nullptr;
    const void *m = meth(k_xr_devices, "GetDeviceAtXRNode", 1);
    if (!m) return nullptr;
    int32_t node = xrnode;
    return invoke1(m, nullptr, &node);
}

static bool xr_load_usage(const char *name, XrUsage *u) {
    memset(u, 0, sizeof(*u));
    if (!k_xr_common) return false;
    void *f = fld(k_xr_common, name);
    if (f) {
        g_api.field_static_get_value(f, u->bytes);
        u->ok = true;
        return true;
    }
    char mname[96];
    snprintf(mname, sizeof(mname), "get_%s", name);
    const void *fn = meth(k_xr_common, mname, 0);
    if (fn) {
        void *o = invoke0(fn, nullptr);
        if (o) {
            void *raw = g_api.object_unbox(o);
            if (raw) {
                memcpy(u->bytes, raw, 8);
                u->ok = true;
                return true;
            }
        }
    }
    return false;
}

static void xr_classify_try(const void *m) {
    const void *pt = g_api.method_get_param(m, 0);
    const char *tn = type_name_dup(pt);
    if (!tn) return;
    if (strstr(tn, "Boolean") || strstr(tn, "bool")) xr_try_bool_m = m;
    else if (strstr(tn, "Single") || strstr(tn, "float")) xr_try_float_m = m;
    else if (strstr(tn, "Vector2")) xr_try_vec2_m = m;
    else if (strstr(tn, "Vector3")) xr_try_vec3_m = m;
    else if (strstr(tn, "Quaternion")) xr_try_quat_m = m;
    free((void *)tn);
}

static void xr_refresh_devices(void) {
    if (!g_xr_ready) return;
    long long now = mono_ns();
    if (now - g_xr_last_dev_refresh < 1000000000LL && xr_dev_left && xr_dev_right) return;
    g_xr_last_dev_refresh = now;
    void *l = xr_get_device(4);
    void *r = xr_get_device(5);
    if (l) {
        xr_dev_left = l;
        if (g_api.gchandle_new) g_api.gchandle_new(l, 0);
    }
    if (r) {
        xr_dev_right = r;
        if (g_api.gchandle_new) g_api.gchandle_new(r, 0);
    }
}

static void xr_init(void) {
    if (g_xr_tried) return;
    g_xr_tried = true;
    k_xr_devices = find_class_ns("UnityEngine.XR", "InputDevices");
    k_xr_device = find_class_ns("UnityEngine.XR", "InputDevice");
    k_xr_common = find_class_ns("UnityEngine.XR", "CommonUsages");
    if (!k_xr_devices || !k_xr_device || !k_xr_common || !g_api.class_get_methods || !g_api.method_get_name ||
        !g_api.method_get_param) {
        LOGW("xr: UnityEngine.XR input classes missing; using OVRInput only");
        return;
    }
    void *iter = nullptr;
    const void *m;
    while ((m = g_api.class_get_methods(k_xr_device, &iter)) != nullptr) {
        const char *nm = g_api.method_get_name(m);
        if (nm && strcmp(nm, "TryGetFeatureValue") == 0 && g_api.method_get_param_count(m) == 2) xr_classify_try(m);
    }
    bool uok = true;
    uok = xr_load_usage("primaryButton", &ux_primaryButton) && uok;
    uok = xr_load_usage("secondaryButton", &ux_secondaryButton) && uok;
    uok = xr_load_usage("gripButton", &ux_gripButton) && uok;
    uok = xr_load_usage("triggerButton", &ux_triggerButton) && uok;
    uok = xr_load_usage("trigger", &ux_trigger) && uok;
    uok = xr_load_usage("primary2DAxis", &ux_stick) && uok;
    xr_load_usage("pointerPosition", &ux_pointerPos);
    xr_load_usage("pointerRotation", &ux_pointerRot);
    xr_load_usage("aimPosition", &ux_aimPos);
    xr_load_usage("aimRotation", &ux_aimRot);
    xr_load_usage("devicePosition", &ux_devicePos);
    xr_load_usage("deviceRotation", &ux_deviceRot);
    g_xr_ready = uok && xr_try_bool_m && xr_try_float_m && xr_try_vec2_m && xr_try_vec3_m && xr_try_quat_m;
    LOGI("[+] XR input %s: try bool=%d float=%d v2=%d v3=%d quat=%d usages=%d", g_xr_ready ? "ready" : "incomplete",
         !!xr_try_bool_m, !!xr_try_float_m, !!xr_try_vec2_m, !!xr_try_vec3_m, !!xr_try_quat_m, uok ? 1 : 0);
    if (g_xr_ready) {
        xr_dev_left = xr_get_device(4);
        xr_dev_right = xr_get_device(5);
        if (xr_dev_left && g_api.gchandle_new) g_api.gchandle_new(xr_dev_left, 0);
        if (xr_dev_right && g_api.gchandle_new) g_api.gchandle_new(xr_dev_right, 0);
        g_xr_last_dev_refresh = mono_ns();
        LOGI("[+] XR devices: left=%p right=%p", xr_dev_left, xr_dev_right);
    }
}

static bool xr_try(const void *method, void *dev_boxed, const XrUsage *usage, void *out) {
    if (!method || !dev_boxed || !usage || !usage->ok) return false;
    void *self = g_api.object_unbox(dev_boxed);
    if (!self) return false;
    void *p[2] = {(void *)usage->bytes, out};
    void *r = invoke_m(method, self, p);
    return r && r_bool(r);
}
static bool xr_bool_atom(const XrUsage *u, void *dev) {
    bool v = false;
    return xr_try(xr_try_bool_m, dev, u, &v) && v;
}
static float xr_float_atom(const XrUsage *u, void *dev) {
    float v = 0.f;
    return xr_try(xr_try_float_m, dev, u, &v) ? v : 0.f;
}
static Vec2 xr_vec2_atom(const XrUsage *u, void *dev) {
    Vec2 v = {0.f, 0.f};
    xr_try(xr_try_vec2_m, dev, u, &v);
    return v;
}
static bool xr_vec3_atom(const XrUsage *u, void *dev, Vec3 *v) {
    Vec3 t = {0.f, 0.f, 0.f};
    if (!xr_try(xr_try_vec3_m, dev, u, &t)) return false;
    *v = t;
    return true;
}
static bool xr_quat_atom(const XrUsage *u, void *dev, Quat *q) {
    Quat t = {0.f, 0.f, 0.f, 1.f};
    if (!xr_try(xr_try_quat_m, dev, u, &t)) return false;
    *q = t;
    return true;
}

static bool xr_pose_atom(int hand, Vec3 *pos, Quat *rot) {
    if (!g_xr_ready) return false;
    xr_refresh_devices();
    void *dev = hand == 0 ? xr_dev_left : xr_dev_right;
    if (!dev) return false;
    const XrUsage *pp[3] = {&ux_pointerPos, &ux_aimPos, &ux_devicePos};
    const XrUsage *rr[3] = {&ux_pointerRot, &ux_aimRot, &ux_deviceRot};
    int start = g_xr_pose_mode[hand];
    if (start < 0 || start > 2) start = 0;
    for (int attempt = 0; attempt < 3; attempt++) {
        int idx = (start + attempt) % 3;
        Vec3 p;
        Quat q;
        if (xr_vec3_atom(pp[idx], dev, &p) && xr_quat_atom(rr[idx], dev, &q)) {
            g_xr_pose_mode[hand] = idx;
            *pos = p;
            *rot = q;
            return true;
        }
    }
    return false;
}

/* Test channel: a root-only command file in the game's files folder lets a test
 * script press switches and hold grips/triggers, so mods can be checked without
 * hands on the controllers. It does nothing when the file is absent. */
static volatile int g_test_rg = 0, g_test_lg = 0, g_test_rt = 0, g_test_lt = 0, g_test_y = 0, g_test_b = 0, g_test_demo = 0;
static bool ovr_btn(int button, int ctrl) {
    if (ctrl == 1) {
        if (button == 0x4000 && g_test_lg) return true;
        if (button == 0x2000 && g_test_lt) return true;
        if (button == 0x200000 && g_test_lt) return true;
        if (button == 2 && g_test_y) return true;
    } else if (ctrl == 2) {
        if (button == 0x2000 && g_test_rt) return true;
        if (button == 2 && g_test_b) return true;
    }
    if (M2.ovr_get_btn) {
        int32_t b = button, c = ctrl;
        if (r_bool(invoke2(M2.ovr_get_btn, nullptr, &b, &c))) return true;
    }
    if (!g_xr_ready) return false;
    xr_refresh_devices();
    if (ctrl == 1) { /* LeftHand: Y = secondaryButton, grip = gripButton, L trigger */
        if (button == 2) return xr_bool_atom(&ux_secondaryButton, xr_dev_left);
        if (button == 0x4000) return xr_bool_atom(&ux_gripButton, xr_dev_left);
        if (button == 0x2000)
            return xr_bool_atom(&ux_triggerButton, xr_dev_left) || xr_float_atom(&ux_trigger, xr_dev_left) > TRIG_THRESH;
    } else if (ctrl == 2) { /* RightHand: A = primaryButton, R trigger, B = secondaryButton */
        if (button == 1) return xr_bool_atom(&ux_primaryButton, xr_dev_right);
        if (button == 0x2000)
            return xr_bool_atom(&ux_triggerButton, xr_dev_right) || xr_float_atom(&ux_trigger, xr_dev_right) > TRIG_THRESH;
        if (button == 2) return xr_bool_atom(&ux_secondaryButton, xr_dev_right);
    }
    return false;
}
static bool btn_right_grip(void) {
    if (g_test_rg) return true;
    if (M2.ovr_get_btn) {
        int32_t b = 0x4000, c = 2;
        if (r_bool(invoke2(M2.ovr_get_btn, nullptr, &b, &c))) return true;
    }
    if (!g_xr_ready) return false;
    xr_refresh_devices();
    return xr_bool_atom(&ux_gripButton, xr_dev_right);
}
static float ovr_axis1d(int axis, int ctrl) {
    if (ctrl == 2 && axis == 1 && g_test_rt) return 1.f;
    if (ctrl == 1 && axis == 0 && g_test_lt) return 1.f;
    float v = 0.f;
    if (M2.ovr_get_axis1d) {
        int32_t a = axis, c = ctrl;
        v = r_f32(invoke2(M2.ovr_get_axis1d, nullptr, &a, &c));
    }
    if (v > 0.01f || !g_xr_ready) return v;
    xr_refresh_devices();
    void *dev = ctrl == 2 ? xr_dev_right : (ctrl == 1 ? xr_dev_left : nullptr);
    if (!dev) return v;
    float t = xr_float_atom(&ux_trigger, dev);
    if (t > 0.f) return t;
    if (xr_bool_atom(&ux_triggerButton, dev)) return 1.f;
    return v;
}
static Vec2 ovr_axis2d(int axis, int ctrl) {
    Vec2 v = {0.f, 0.f};
    if (M2.ovr_get_axis2d) {
        int32_t a = axis, c = ctrl;
        v = r_vec2(invoke2(M2.ovr_get_axis2d, nullptr, &a, &c));
        if (fabsf(v.x) < 0.01f && fabsf(v.y) < 0.01f) {
            int32_t a2 = axis == 1 ? 2 : 1;
            Vec2 v2 = r_vec2(invoke2(M2.ovr_get_axis2d, nullptr, &a2, &c));
            if (fabsf(v2.x) > fabsf(v.x) || fabsf(v2.y) > fabsf(v.y)) v = v2;
        }
    }
    if (fabsf(v.x) > 0.01f || fabsf(v.y) > 0.01f || !g_xr_ready) return v;
    xr_refresh_devices();
    void *dev = ctrl == 2 ? xr_dev_right : (ctrl == 1 ? xr_dev_left : nullptr);
    if (dev) return xr_vec2_atom(&ux_stick, dev);
    return v;
}
static void ovr_vibrate(float freq, float amp, int ctrl) {
    if (!M2.ovr_vibrate) return;
    int32_t c = ctrl;
    void *p[3] = {&freq, &amp, &c};
    invoke_m(M2.ovr_vibrate, nullptr, p);
}
static bool quat_is_ident(Quat q) {
    return fabsf(q.x) < 1e-4f && fabsf(q.y) < 1e-4f && fabsf(q.z) < 1e-4f && fabsf(fabsf(q.w) - 1.f) < 1e-4f;
}
static void input_hand_pose(int ctrl, Vec3 *out_pos, Quat *out_rot) {
    Vec3 p = {0.f, 0.f, 0.f};
    Quat q = {0.f, 0.f, 0.f, 1.f};
    bool ovr_ok = false;
    if (M2.ovr_pos && M2.ovr_rot) {
        int32_t c = ctrl;
        Vec3 op = r_vec3(invoke1(M2.ovr_pos, nullptr, &c));
        Quat oq = r_quat(invoke1(M2.ovr_rot, nullptr, &c));
        bool fin = isfinite(op.x) && isfinite(op.y) && isfinite(op.z);
        if (fin && v3_len(op) > 0.0001f && !quat_is_ident(oq)) { p = op; q = oq; ovr_ok = true; }
    }
    if (!ovr_ok && g_xr_ready) {
        Vec3 xp;
        Quat xq;
        if (xr_pose_atom(ctrl == 2 ? 1 : 0, &xp, &xq)) {
            *out_pos = xp;
            *out_rot = xq;
            return;
        }
    }
    *out_pos = p;
    *out_rot = q;
}
/* Right-hand pointer ray onto the panel plane. Tries +z then -z forward
 * because OpenXR pointer poses aim along -z while Unity poses aim along +z. */
static bool project_ray(Vec3 panel_pos, Quat panel_rot, Vec3 origin, Quat hand_rot, float pw, float ph, int fbw,
                        int fbh, Vec2 *out_mouse, float *out_depth) {
    out_mouse->x = -FLT_MAX;
    out_mouse->y = -FLT_MAX;
    *out_depth = -1.f;
    Quat inv = q_conj(panel_rot);
    Vec3 o = quat_rotate(inv, v3_sub(origin, panel_pos));
    float halfw = pw * 0.5f, halfh = ph * 0.5f;
    for (int attempt = 0; attempt < 2; attempt++) {
        Vec3 dir_w = quat_rotate(hand_rot, v3(0.f, 0.f, attempt == 0 ? 1.f : -1.f));
        Vec3 d = quat_rotate(inv, dir_w);
        if (fabsf(d.z) < 1e-4f) continue;
        float t = -o.z / d.z;
        if (t < 0.0f || t > HOVER_DIST) continue;
        Vec3 hit = {o.x + d.x * t, o.y + d.y * t, 0.f};
        float u = (hit.x + halfw) / pw;
        float v = 1.f - (hit.y + halfh) / ph;
        if (u >= -0.02f && u <= 1.02f && v >= -0.02f && v <= 1.02f) {
            out_mouse->x = clampf(u, 0.f, 1.f) * (float)fbw;
            out_mouse->y = clampf(v, 0.f, 1.f) * (float)fbh;
            *out_depth = t;
            return true;
        }
    }
    return false;
}

/* ----------------------------------- mods ----------------------------------- */
/* The menu theme color (red, green, blue from 0 to 1). menu_tick copies it from the
 * template every tick; the laser and the platforms use it so they match the menu. */
static float g_ar_theme_rgb[3] = {0.1725f, 0.4706f, 0.9490f};
static inline Color ar_theme_color(void) { return rgba(g_ar_theme_rgb[0], g_ar_theme_rgb[1], g_ar_theme_rgb[2], 1.f); }
static inline int ar_theme_key(void) {
    return ((int)(g_ar_theme_rgb[0] * 255.f + 0.5f) << 16) | ((int)(g_ar_theme_rgb[1] * 255.f + 0.5f) << 8) |
           (int)(g_ar_theme_rgb[2] * 255.f + 0.5f);
}
static void test_cmd_run(const char *line) {
    while (*line == ' ') line++;
    if (strncmp(line, "off", 3) == 0) {
        for (int i = 0; i < M_COUNT; i++) g_mods[i].enabled = false;
        g_test_rg = g_test_lg = g_test_rt = g_test_lt = g_test_y = g_test_b = g_test_demo = 0;
        LOGI("[cmd] all off");
        return;
    }
    if (strncmp(line, "demo", 4) == 0) {
        g_test_demo = strchr(line, 'x') ? 2 : 1;
        LOGI("[cmd] demo %d", g_test_demo);
        return;
    }
    if (strncmp(line, "in ", 3) == 0) {
        char w[16] = {0};
        int v = 0;
        if (sscanf(line + 3, "%15s %d", w, &v) == 2) {
            if (!strcmp(w, "rg")) g_test_rg = v;
            else if (!strcmp(w, "lg")) g_test_lg = v;
            else if (!strcmp(w, "rt")) g_test_rt = v;
            else if (!strcmp(w, "lt")) g_test_lt = v;
            else if (!strcmp(w, "y")) g_test_y = v;
            else if (!strcmp(w, "b")) g_test_b = v;
            LOGI("[cmd] in %s = %d", w, v);
        }
        return;
    }
    if ((line[0] == 't' || line[0] == 'b' || line[0] == 'v') && line[1] == ' ') {
        char kind = line[0];
        int idx = atoi(line + 2);
        if (idx < 0 || idx >= M_COUNT) return;
        if (kind == 'v') {
            float val = 0.f;
            if (sscanf(line + 2, "%*d %f", &val) == 1) {
                g_mods[idx].value = val;
                LOGI("[cmd] value %d (%s) = %.2f", idx, g_mods[idx].name, (double)val);
            }
            return;
        }
        if (kind == 't' && g_mods[idx].kind == MR_TOGGLE) g_mods[idx].enabled = !g_mods[idx].enabled;
        else g_mods[idx].enabled = true;
        LOGI("[cmd] %s %d (%s) -> %d", kind == 't' ? "toggle" : "press", idx, g_mods[idx].name, g_mods[idx].enabled ? 1 : 0);
    }
}
#include "ar_engine.h"

static void mr_apply_mods(float dt) {
    ar_mods_tick(dt);
}

static void close_menu(void) {
    if (g_menu_open) LOGI("[*] menu closed");
    g_menu_open = false;
    g_prev_clicked = false;
    g_scroll_click_block = false;
}

/* ----------------------------------- tick ----------------------------------- */
static void menu_tick(float dt) {
    { /* test channel: commands from the game's files folder (root only) */
        static int poll = 0;
        if (++poll >= 15) {
            poll = 0;
            FILE *cf = fopen("/data/data/com.dogelabs.deadeye/files/stripes_cmd", "r");
            if (cf) {
                char buf[256];
                while (fgets(buf, sizeof(buf), cf)) {
                    char *nl = strchr(buf, '\n');
                    if (nl) *nl = 0;
                    char *cr = strchr(buf, '\r');
                    if (cr) *cr = 0;
                    if (buf[0]) test_cmd_run(buf);
                }
                fclose(cf);
                remove("/data/data/com.dogelabs.deadeye/files/stripes_cmd");
            }
        }
    }
    {
        float tc[3] = {0.f, 0.f, 0.f};
        stripes::ThemeColor(tc);
        if (isfinite(tc[0]) && isfinite(tc[1]) && isfinite(tc[2])) {
            static int theme_logged = -1;
            int tk = ((int)(tc[0] * 255.f + 0.5f) << 16) | ((int)(tc[1] * 255.f + 0.5f) << 8) | (int)(tc[2] * 255.f + 0.5f);
            if (tk != theme_logged) {
                theme_logged = tk;
                LOGI("[mod] theme color #%06X", tk);
            }
            g_ar_theme_rgb[0] = tc[0];
            g_ar_theme_rgb[1] = tc[1];
            g_ar_theme_rgb[2] = tc[2];
        }
    }
    if (!g_ui_ready) {
        static long long last_try = 0;
        long long now = mono_ns();
        if (now - last_try < 200000000LL) return;
        last_try = now;
        if (!resolve_all()) return;
        if (!refresh_rig()) return;
        ui_init(); /* allocates both picture buffers and starts the menu UI thread */
        if (!g_fb || !g_fb_join || !g_ui_thread_started) { LOGE("menu UI thread failed to start"); return; }
        build_panel();
        if (!g_panel_go || !g_panel_rt || !g_panel_canvas || !g_fb_tex || !g_fb_sprite) {
            LOGE("panel build failed");
            return;
        }
        g_ui_ready = true;
        LOGI("[+] menu ready: press Y on the left controller to open it");
        return;
    }
    long long now = mono_ns();
    long long eng0 = mono_ns();
    mr_apply_mods(dt);
    long long eng1 = mono_ns();
    /* Perf line every 5 s: game frame rate and the cost of the mod engine on this thread. */
    {
        static long long perf_last = 0, perf_sum = 0, perf_max = 0;
        static int perf_n = 0;
        if (!perf_last) perf_last = eng1;
        perf_sum += eng1 - eng0;
        if (eng1 - eng0 > perf_max) perf_max = eng1 - eng0;
        perf_n++;
        if (eng1 - perf_last >= 5000000000LL) {
            double secs = (double)(eng1 - perf_last) * 1e-9;
            LOGI("[perf] game ticks %d/s, mod tick avg %.2f ms, max %.1f ms", (int)((double)perf_n / secs + 0.5),
                 (double)perf_sum / (double)(perf_n ? perf_n : 1) * 1e-6, (double)perf_max * 1e-6);
            perf_last = eng1;
            perf_sum = perf_max = 0;
            perf_n = 0;
        }
    }
    if (!refresh_rig()) return;

    Vec3 lhand_p = {0, 0, 0}, rhand_p = {0, 0, 0};
    Quat lhand_r = {0, 0, 0, 1}, rhand_r = {0, 0, 0, 1};
    input_hand_pose(1, &lhand_p, &lhand_r);
    input_hand_pose(2, &rhand_p, &rhand_r);
    Quat track_rot = tr_get_rot(g_track);
    Vec3 lpos = tr_transform_point(g_track, lhand_p);
    Quat lrot = q_mul(track_rot, lhand_r);
    Vec3 rpos = tr_transform_point(g_track, rhand_p);
    Quat rrot = q_mul(track_rot, rhand_r);

    /* The template's X button closed the menu: the UI thread tells us here. */
    bool x_closed = false;
    ui_lock();
    if (g_ui_x_closed) {
        g_ui_x_closed = false;
        x_closed = true;
    }
    ui_unlock();
    if (x_closed && g_menu_open) close_menu();

    /* Y on the left controller toggles the menu. The grips are left alone: the game
     * uses them to grab things, so grabbing must never open the menu on the wrist. */
    bool toggle_held = ovr_btn(2, 1);
    if (toggle_held && !g_prev_toggle) {
        if (!g_menu_open) {
            g_menu_open = true;
            LOGI("[*] menu opened");
        } else {
            close_menu();
        }
    }
    g_prev_toggle = toggle_held;

    /* Panel scale animation, in step with the template's open (0.20 s) and close (0.15 s) fade. */
    float adt = clampf(dt, 1.0f / 240.0f, 0.05f);
    if (g_menu_open) g_anim = fminf(1.0f, g_anim + adt / 0.20f);
    else g_anim = fmaxf(0.0f, g_anim - adt / 0.15f);
    bool visible = g_anim > 0.001f;
    if (visible != g_panel_active) {
        go_set_active(g_panel_go, visible);
        g_panel_active = visible;
    }
    float p = g_anim;
    float eased = 1.0f - (1.0f - p) * (1.0f - p) * (1.0f - p);
    /* The panel sticks to the left hand: it follows it every tick while the menu is open. */
    g_panel_pos = v3_add(lpos, quat_rotate(lrot, g_local_offset));
    g_panel_rot = q_mul(lrot, g_local_rot);
    tr_set_pos(g_panel_rt, g_panel_pos);
    tr_set_rot(g_panel_rt, g_panel_rot);
    /* The template's "Menu size" setting (Settings > Window) scales the panel too. */
    float msz = eased * ((float)__atomic_load_n(&g_ui_msz, __ATOMIC_RELAXED) / 1000.0f);
    tr_set_scale(g_panel_rt, v3(PANEL_W * msz / (float)FBW, PANEL_H * msz / (float)FBH, 1.0f));

    float trig = ovr_axis1d(1, 2); /* Axis1D.PrimaryIndexTrigger, RTouch */
    bool triggerheld = trig > TRIG_THRESH;
    Vec2 lstick = ovr_axis2d(1, 1); /* Axis2D.PrimaryThumbstick, LTouch */
    Vec2 rstick = ovr_axis2d(1, 2); /* Axis2D.PrimaryThumbstick, RTouch */
    float sticky = fabsf(lstick.y) > fabsf(rstick.y) ? lstick.y : rstick.y;
    bool scrolling = fabsf(sticky) > 0.25f;

    Vec2 mouse = {-FLT_MAX, -FLT_MAX};
    float depth = 0.f;
    bool over = project_ray(g_panel_pos, g_panel_rot, rpos, rrot, PANEL_W, PANEL_H, FBW, FBH, &mouse, &depth);

    if (g_haptic_on && now >= g_haptic_until) {
        ovr_vibrate(0.0f, 0.0f, 2);
        g_haptic_on = false;
    }

    /* Thumbstick: one scroll nudge every 80 ms while it is pushed. */
    float wheely = 0.0f;
    if (g_menu_open && scrolling) {
        static long long last_wheel_ns = 0;
        if (now - last_wheel_ns >= 80000000LL) {
            last_wheel_ns = now;
            wheely = sticky * 0.40f;
        }
    }
    if (scrolling) g_scroll_click_block = true;
    else if (!triggerheld) g_scroll_click_block = false;
    bool clicknow = g_menu_open && over && triggerheld && !scrolling && !g_scroll_click_block;
    if (clicknow && !g_prev_clicked) {
        ovr_vibrate(0.5f, 0.5f, 2);
        g_haptic_on = true;
        g_haptic_until = now + 40000000LL;
        static bool click_logged = false;
        if (!click_logged) {
            click_logged = true;
            LOGI("[*] first click at panel uv %.2f %.2f", mouse.x / (float)FBW, mouse.y / (float)FBH);
        }
    }
    g_prev_clicked = clicknow;

    /* Cursor: shown at the spot where the right-hand ray hits the panel. It stays
     * while the panel fades out. */
    if (g_cursor_go && g_cursor_rt) {
        bool ui_vis = __atomic_load_n(&g_ui_visible_flag, __ATOMIC_RELAXED) != 0;
        bool show = over && visible && (g_menu_open || ui_vis);
        if (show != g_cursor_shown) {
            go_set_active(g_cursor_go, show);
            g_cursor_shown = show;
        }
        if (show && (fabsf(mouse.x - g_cursor_x) > 0.25f || fabsf(mouse.y - g_cursor_y) > 0.25f)) {
            g_cursor_x = mouse.x;
            g_cursor_y = mouse.y;
            rt_set_apos(g_cursor_rt, mouse.x - CURSOR_PX * 0.5f, -(mouse.y - CURSOR_PX * 0.5f));
        }
    }

    /* Hand this tick's pointer to the UI thread and upload a new picture if one is ready. */
    ui_lock();
    g_ui_in.x = mouse.x;
    g_ui_in.y = mouse.y;
    g_ui_in.dt = adt;
    g_ui_in.scroll = wheely;
    g_ui_in.on = (g_menu_open && over) ? 1 : 0;
    g_ui_in.down = clicknow ? 1 : 0;
    uint64_t seq0 = g_ui_seq;
    g_ui_want_open = g_menu_open;
    g_ui_seq = seq0 + 1;
    pthread_cond_broadcast(&g_ui_cv);
    ui_unlock();
    ui_upload_if_ready();
}

/* ---------------------------------- exports ---------------------------------- */
extern "C" __attribute__((visibility("default"))) void mr_menu_tick(float dt) {
    menu_tick(dt);
}

__attribute__((constructor)) static void payload_entry(void) {
    LOGI("[+] Stripes AR Menu payload loaded into Animal Rivals");
    {
        Dl_info di;
        if (dladdr((void *)&payload_entry, &di)) LOGI("[+] payload base=%p", di.dli_fbase);
    }
    pthread_t th;
    if (pthread_create(&th, nullptr, dt_hook_thread, nullptr) == 0) {
        pthread_detach(th);
    } else {
        LOGE("failed to start tick hook thread");
    }
}
