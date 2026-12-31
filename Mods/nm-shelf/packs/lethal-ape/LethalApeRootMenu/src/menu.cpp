/*
 * StripedClient - native ARM64 payload for Lethal Ape (libs1lents.so)
 *
 * Loaded inside the running Gilla process by the root injector.
 *  - Anti-cheat bypass, data only (no code page is patched, so the
 *    GillaCodeCheck / GillaCodeEntry / ShiftAuth code hashes still match):
 *    overwrites the cached detection strings in GillaText.cache (root paths,
 *    hook keywords, cheat package names, /proc needles, shell probes) and
 *    forces GillaAntiCheat.ReportsEnabled / KickOnDetect / Strikes off.
 *  - Runs the same menu as MonkRotRootMenu ("StripedClient"): Dear ImGui
 *    1.91.5, software-rasterized to a 540x360 framebuffer on the Unity main
 *    thread (Time.get_deltaTime icall slot, resolved at runtime) and shown on
 *    a 0.40 x 0.27 m world-space panel. The mod engine (src/gilla_mods.h) adds
 *    Ore (spawn gun, duper, nuke), Move, Visuals (player / monster ESP), Troll
 *    (RPCs), OP and Cosmetics unlockers, each in its own tab.
 *
 * Built for Lethal Ape 2.1.21 (Unity 6000.4.2f1), package com.playgilla.gilla.
 */
#include <android/log.h>
#include <dlfcn.h>
#include <errno.h>
#include <fcntl.h>
#include <float.h>
#include <link.h>
#include <math.h>
#include <pthread.h>
#include <stdarg.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/mman.h>
#include <sys/syscall.h>
#include <time.h>
#include <unistd.h>

#include "imgui/imgui.h"
#include "imgui/imgui_internal.h"
#include "swrender.h"
#include "mr_ui.h"
#include "mr_fonts.h"

#define TAG "S1lentsMenu"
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

/* ------------------------------- IL2CPP API ---------------------------------- */
struct Il2CppApi {
    void *handle;
    void *(*domain_get)(void);
    void *(*thread_attach)(void *);
    const void *const *(*domain_get_assemblies)(const void *, size_t *);
    void *(*assembly_get_image)(const void *);
    void *(*class_from_name)(const void *, const char *, const char *);
    void *(*class_get_method_from_name)(void *, const char *, int);
    void *(*class_get_field_from_name)(void *, const char *);
    const void *(*class_get_methods)(void *, void **);
    const char *(*method_get_name)(const void *);
    int (*method_get_param_count)(const void *);
    const void *(*method_get_param)(const void *, int);
    const char *(*type_get_name)(const void *);
    void *(*class_get_type)(void *);
    void *(*type_get_object)(const void *);
    size_t (*field_get_offset)(void *);
    void (*field_get_value)(void *, void *, void *);
    void (*field_set_value)(void *, void *, void *);
    void (*field_static_get_value)(void *, void *);
    void (*field_static_set_value)(void *, void *);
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
    /* Optional lookups used by the 0.8.4 extra classes and XR fallback. */
    void *(*object_get_class)(void *);
    size_t (*image_get_class_count)(const void *);
    void *(*image_get_class)(const void *, size_t);
    const char *(*class_get_name)(void *);
    const char *(*class_get_namespace)(void *);
    /* Optional lookups used by the kick/ban gun and Room Size. */
    const void *(*field_get_type)(void *);
    void *(*class_from_type)(const void *);
    uint32_t (*method_get_flags)(const void *, uint32_t *);
    bool (*class_is_valuetype)(void *);
} g_api;
static void *g_il2cpp_handle = nullptr;
static bool g_api_ready = false;

/* Lethal Ape 2.1.21 (Unity 6000.4.2f1) libil2cpp.so exports no il2cpp_* symbols.
 * The functions below were located by matching the Unity 6 runtime bodies and
 * the in-binary API shim table against a reference libil2cpp that still has
 * exports. The payload first tries dlsym (other Gilla builds); if that fails
 * it uses base + RVA for 510281. */
static uintptr_t g_il2cpp_base = 0;
static int gilla_phdr_cb(struct dl_phdr_info *info, size_t size, void *data) {
    (void)size; (void)data;
    if (info->dlpi_name && strstr(info->dlpi_name, "libil2cpp.so")) {
        g_il2cpp_base = (uintptr_t)info->dlpi_addr;
        return 1;
    }
    return 0;
}
static uintptr_t il2cpp_base(void) {
    if (g_il2cpp_base) return g_il2cpp_base;
    dl_iterate_phdr(gilla_phdr_cb, nullptr);
    return g_il2cpp_base;
}
static void *api_sym(const char *name, uintptr_t rva) {
    void *p = g_il2cpp_handle ? dlsym(g_il2cpp_handle, name) : nullptr;
    if (!p) {
        uintptr_t b = il2cpp_base();
        if (b && rva) p = (void *)(b + rva);
    }
    if (!p) LOGW("missing il2cpp function: %s", name);
    return p;
}

static bool api_load(void) {
    if (g_api_ready) return true;
    if (g_api.handle) return false;
    void *h = dlopen("libil2cpp.so", RTLD_NOW | RTLD_NOLOAD);
    if (!h) h = dlopen("libil2cpp.so", RTLD_NOW);
    if (!h) { LOGW("dlopen libil2cpp.so failed: %s", dlerror()); return false; }
    g_il2cpp_handle = h;
    g_api.handle = h;
    /* Lethal Ape 2.1.21 hides the il2cpp exports behind Mfuscator. These RVAs
     * point at the in-binary il2cpp API shim table (same order as a reference
     * exported libil2cpp 6000.6.8, aligned against the 6000.4.2 shim). */
    *(void **)&g_api.domain_get = api_sym("il2cpp_domain_get", 0x15c4574);
    *(void **)&g_api.thread_attach = api_sym("il2cpp_thread_attach", 0x15c49d0);
    *(void **)&g_api.domain_get_assemblies = api_sym("il2cpp_domain_get_assemblies", 0x15c4580);
    *(void **)&g_api.assembly_get_image = api_sym("il2cpp_assembly_get_image", 0x15c4078);
    *(void **)&g_api.class_from_name = api_sym("il2cpp_class_from_name", 0x15c40b0);
    *(void **)&g_api.class_get_method_from_name = api_sym("il2cpp_class_get_method_from_name", 0x15c40d8);
    *(void **)&g_api.class_get_field_from_name = api_sym("il2cpp_class_get_field_from_name", 0x15c40d0);
    *(void **)&g_api.class_get_methods = api_sym("il2cpp_class_get_methods", 0x15c40d4);
    *(void **)&g_api.method_get_name = api_sym("il2cpp_method_get_name", 0x15c48b8);
    *(void **)&g_api.method_get_param_count = api_sym("il2cpp_method_get_param_count", 0x15c48c8);
    *(void **)&g_api.method_get_param = api_sym("il2cpp_method_get_param", 0x15c48cc);
    *(void **)&g_api.type_get_name = api_sym("il2cpp_type_get_name", 0x15c4a30);
    *(void **)&g_api.class_get_type = api_sym("il2cpp_class_get_type", 0x15c4158);
    *(void **)&g_api.type_get_object = api_sym("il2cpp_type_get_object", 0x15c4a24);
    *(void **)&g_api.field_get_offset = api_sym("il2cpp_field_get_offset", 0x15c474c);
    *(void **)&g_api.field_get_value = api_sym("il2cpp_field_get_value", 0x15c4754);
    *(void **)&g_api.field_set_value = api_sym("il2cpp_field_set_value", 0x15c4760);
    *(void **)&g_api.field_static_get_value = api_sym("il2cpp_field_static_get_value", 0x15c4768);
    *(void **)&g_api.field_static_set_value = api_sym("il2cpp_field_static_set_value", 0x15c476c);
    *(void **)&g_api.object_new = api_sym("il2cpp_object_new", 0x15c4950);
    *(void **)&g_api.object_unbox = api_sym("il2cpp_object_unbox", 0x15c4970);
    *(void **)&g_api.runtime_invoke = api_sym("il2cpp_runtime_invoke", 0x15c4998);
    *(void **)&g_api.runtime_class_init = api_sym("il2cpp_runtime_class_init", 0x15c499c);
    *(void **)&g_api.string_new = api_sym("il2cpp_string_new", 0x15c49b4);
    *(void **)&g_api.array_new = api_sym("il2cpp_array_new", 0x15c4064);
    *(void **)&g_api.array_length = api_sym("il2cpp_array_length", 0x15c405c);
    *(void **)&g_api.gchandle_new = api_sym("il2cpp_gchandle_new", 0x15c47ec);
    *(void **)&g_api.free_fn = api_sym("il2cpp_free", 0x15c4054);
    *(void **)&g_api.format_exception = api_sym("il2cpp_format_exception", 0x15c45b8);
    *(void **)&g_api.object_get_class = api_sym("il2cpp_object_get_class", 0x15c4944);
    *(void **)&g_api.image_get_class_count = nullptr;
    *(void **)&g_api.image_get_class = nullptr;
    *(void **)&g_api.class_get_name = api_sym("il2cpp_class_get_name", 0x15c40e8);
    *(void **)&g_api.class_get_namespace = api_sym("il2cpp_class_get_namespace", 0x15c40e0);
    *(void **)&g_api.field_get_type = api_sym("il2cpp_field_get_type", 0x15c4750);
    *(void **)&g_api.class_from_type = api_sym("il2cpp_class_from_il2cpp_type", 0x15c40a8);
    *(void **)&g_api.method_get_flags = api_sym("il2cpp_method_get_flags", 0x15c48dc);
    *(void **)&g_api.class_is_valuetype = api_sym("il2cpp_class_is_valuetype", 0x15c40f4);
    bool ok = g_api.domain_get && g_api.domain_get_assemblies && g_api.assembly_get_image &&
              g_api.class_from_name && g_api.class_get_method_from_name && g_api.class_get_field_from_name &&
              g_api.class_get_methods && g_api.method_get_name && g_api.method_get_param_count &&
              g_api.method_get_param && g_api.type_get_name && g_api.class_get_type && g_api.type_get_object &&
              g_api.field_get_value && g_api.field_set_value && g_api.field_static_get_value &&
              g_api.field_static_set_value && g_api.object_new && g_api.object_unbox && g_api.runtime_invoke &&
              g_api.string_new && g_api.array_new && g_api.array_length && g_api.gchandle_new;
    g_api_ready = ok;
    return ok;
}

static void *pin_obj(void *o) {
    if (o && g_api.gchandle_new) g_api.gchandle_new(o, 0);
    return o;
}

static bool g_exc_logged[48];
static const void *g_exc_methods[48];
static int g_exc_count = 0;

static void *invoke_m(const void *m, void *obj, void **params) {
    if (!m || !g_api.runtime_invoke) return nullptr;
    void *exc = nullptr;
    void *r = g_api.runtime_invoke(m, obj, params, &exc);
    if (exc) {
        int slot = -1;
        for (int i = 0; i < g_exc_count; i++) if (g_exc_methods[i] == m) { slot = i; break; }
        if (slot < 0 && g_exc_count < 48) { slot = g_exc_count; g_exc_methods[g_exc_count++] = m; g_exc_logged[slot] = false; }
        if (slot >= 0 && !g_exc_logged[slot]) {
            g_exc_logged[slot] = true;
            char buf[512] = {0};
            if (g_api.format_exception) g_api.format_exception(exc, buf, (int)sizeof(buf) - 1);
            LOGE("IL2CPP exception in method %p: %s", m, buf[0] ? buf : "(no text)");
        }
    }
    return r;
}
static void *invoke0(const void *m, void *obj) { return invoke_m(m, obj, nullptr); }
static void *invoke1(const void *m, void *obj, void *a0) { void *p[1] = {a0}; return invoke_m(m, obj, p); }
static void *invoke2(const void *m, void *obj, void *a0, void *a1) { void *p[2] = {a0, a1}; return invoke_m(m, obj, p); }
static void *invoke4(const void *m, void *obj, void *a0, void *a1, void *a2, void *a3) { void *p[4] = {a0, a1, a2, a3}; return invoke_m(m, obj, p); }
static void *invoke6(const void *m, void *obj, void *a0, void *a1, void *a2, void *a3, void *a4, void *a5) {
    void *p[6] = {a0, a1, a2, a3, a4, a5};
    return invoke_m(m, obj, p);
}

static inline int32_t r_i32(void *o) { return o ? *(int32_t *)g_api.object_unbox(o) : 0; }
static inline float r_f32(void *o) { return o ? *(float *)g_api.object_unbox(o) : 0.f; }
static inline bool r_bool(void *o) { return o ? (*(uint8_t *)g_api.object_unbox(o) != 0) : false; }
static inline Vec2 r_vec2(void *o) { Vec2 v = {0, 0}; if (o) v = *(Vec2 *)g_api.object_unbox(o); return v; }
static inline Vec3 r_vec3(void *o) { Vec3 v = {0, 0, 0}; if (o) v = *(Vec3 *)g_api.object_unbox(o); return v; }
static inline Quat r_quat(void *o) { Quat q = {0, 0, 0, 1}; if (o) q = *(Quat *)g_api.object_unbox(o); return q; }
static inline Color r_color(void *o) { Color c = {1, 1, 1, 1}; if (o) c = *(Color *)g_api.object_unbox(o); return c; }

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

/* Scan every loaded image by short class name. Used once at startup for the
 * optional Troll/Kick classes so a namespace change in a game update does not
 * disable them. */
static void *scan_class_by_name(const char *name) {
    if (!g_domain || !g_api.domain_get_assemblies || !g_api.image_get_class_count || !g_api.image_get_class ||
        !g_api.class_get_name)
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

static void *find_class_any(const char *const *namespaces, int nns, const char *const *names, int nnames) {
    for (int j = 0; j < nnames; j++) {
        for (int i = 0; i < nns; i++) {
            void *k = find_class_ns(namespaces[i], names[j]);
            if (k) return k;
        }
    }
    for (int j = 0; j < nnames; j++) {
        void *k = scan_class_by_name(names[j]);
        if (k) return k;
    }
    return nullptr;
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

/* IL2CPP method/field lookup helpers (defined after the input/rig code). */
static void *meth(void *klass, const char *name, int argc);
static void *fld(void *klass, const char *name);
static bool method_is_static(const void *m);

/* -------------------------- deltaTime main-thread tick ----------------------- */
typedef float (*GetDeltaTimeFn)(void);
static GetDeltaTimeFn g_dt_orig = nullptr;
static volatile int g_dt_installed = 0;
static volatile int g_in_tick = 0;
static long long g_last_tick_ns = 0;
static void menu_tick(float dt);
static void bypass_tick(void);
static bool g_bypass_seeded = false;

static inline long long mono_ns(void) {
    struct timespec ts;
    clock_gettime(CLOCK_MONOTONIC, &ts);
    return (long long)ts.tv_sec * 1000000000LL + ts.tv_nsec;
}

/* Unity 6 runs the Unity main thread under its own tid (not the process pid).
 * Cache the tid of the thread named "Unity Main ..." and only run the menu
 * tick on that thread, so Unity API calls stay on the main thread. */
static volatile int g_main_tid = 0;
static bool is_unity_main_thread(void) {
    int tid = (int)syscall(SYS_gettid);
    if (tid == g_main_tid) return true;
    char path[64];
    snprintf(path, sizeof(path), "/proc/self/task/%d/comm", tid);
    int fd = open(path, O_RDONLY);
    if (fd < 0) return false;
    char nm[16] = {0};
    ssize_t n = read(fd, nm, sizeof(nm) - 1);
    close(fd);
    if (n > 0 && strncmp(nm, "Unity Main", 10) == 0) {
        g_main_tid = tid;
        LOGI("[+] Unity main thread found: tid=%d", tid);
        return true;
    }
    return false;
}

extern "C" __attribute__((used, noinline)) float la_delta_hook(void) {
    GetDeltaTimeFn orig = g_dt_orig;
    float dt = orig ? orig() : 0.016f;
    if (!g_in_tick && !g_api.handle) api_load();
    if (!g_in_tick && is_unity_main_thread()) {
        bypass_tick();
        long long now = mono_ns();
        if (now - g_last_tick_ns >= 5000000LL) {
            /* Real elapsed time between ticks, so the menu animation does not
             * depend on how often the game calls get_deltaTime per frame. */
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

/* Unity 6 IL2CPP wrapper for UnityEngine.Time.get_deltaTime:
 *   stp x30, x19, [sp, #-0x10]!
 *   adrp x19, page
 *   ldr  x0, [x19, #imm]        ; cached icall pointer
 *   ...
 * The slot address is decoded from the wrapper at runtime, not hardcoded. */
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


static uintptr_t g_winner_rva = 0;
/* --- guarded probe: try candidate table cells for domain_get_assemblies --- */
#include <setjmp.h>
static jmp_buf g_probe_jmp;
static volatile sig_atomic_t g_probe_live = 0;
static void la_probe_fault(int sig, siginfo_t *si, void *uc) {
    if (g_probe_live) { g_probe_live = 0; longjmp(g_probe_jmp, 1); }
    uintptr_t pc = 0;
    if (uc) pc = (uintptr_t)((ucontext_t *)uc)->uc_mcontext.pc;
    uintptr_t b = il2cpp_base();
    LOGI("[!] fatal signal %d at rva 0x%lx (pc %p) fault %p", sig,
         (unsigned long)(pc > b ? pc - b : 0), (void *)pc, si ? si->si_addr : nullptr);
    _exit(139);
}
static void la_install_probe_handlers(void) {
    static char alt[65536];
    stack_t ss = {alt, 0, sizeof(alt)};
    sigaltstack(&ss, nullptr);
    struct sigaction sa = {};
    sa.sa_sigaction = la_probe_fault;
    sa.sa_flags = SA_SIGINFO | SA_ONSTACK | SA_NODEFER;
    sigemptyset(&sa.sa_mask);
    sigaction(SIGSEGV, &sa, nullptr);
    sigaction(SIGBUS, &sa, nullptr);
    sigaction(SIGILL, &sa, nullptr);
}
static void la_probe_dga(const char *tag, uintptr_t rva) {
    if (!g_domain) return;
    typedef const void *const *(*dga_fn)(void *, size_t *);
    void *fnp = (void *)(il2cpp_base() + rva);
    dga_fn fn = nullptr;
    memcpy(&fn, &fnp, sizeof(fn));
    size_t n = 0;
    const void *const *asms = nullptr;
    if (setjmp(g_probe_jmp) != 0) { g_probe_live = 0; LOGI("[probe] %s %lx: fault", tag, (unsigned long)rva); return; }
    g_probe_live = 1;
    asms = fn(g_domain, &n);
    g_probe_live = 0;
    LOGI("[probe] %s %lx: asms=%p n=%zu", tag, (unsigned long)rva, (const void *)asms, n);
    if (!asms || n == 0 || n > 5000) return;
    void *k = nullptr; size_t found_at = 0;
    for (size_t i = 0; i < n && !k; i++) {
        void *a = (void *)asms[i];
        if (!a) continue;
        void *image = g_api.assembly_get_image(a);
        if (!image) continue;
        k = g_api.class_from_name(image, "UnityEngine", "Time");
        if (k) found_at = i;
    }
    LOGI("[probe] %s: Time class=%p (asm #%zu)", tag, k, found_at);
    if (!k) return;
    if (g_api.class_get_name) { const char *s1 = g_api.class_get_name(k); LOGI("[probe] %s: class name='%s'", tag, s1 ? s1 : "(null)"); }
    if (g_api.class_get_namespace) { const char *s2 = g_api.class_get_namespace(k); LOGI("[probe] %s: ns='%s'", tag, s2 ? s2 : "(null)"); }
    if (g_api.class_get_type) { void *ty = (void *)g_api.class_get_type(k); LOGI("[probe] %s: class_get_type=%p", tag, ty); }
    if (g_api.type_get_object) { void *to = (void *)g_api.type_get_object((void *)g_api.class_get_type(k)); LOGI("[probe] %s: type_get_object=%p", tag, to); }
    g_winner_rva = rva;
}

static void *dt_hook_thread(void *) {
    for (int i = 0; i < 4000 && (!g_api_ready || !g_domain); i++) {
        if (!g_api_ready) { api_load(); LOGI("[dbg] api_load=%d domain_get=%p", (int)g_api_ready, (void *)g_api.domain_get); }
        if (g_api_ready && !g_domain) {
            /* Wait until il2cpp_init has created the domain (global slot at 0x39e5378). */
            void *dom_slot = *(void **)(il2cpp_base() + 0x39e5000 + 0x378);
            if (dom_slot) {
                g_domain = g_api.domain_get ? g_api.domain_get() : nullptr;
                LOGI("[dbg] domain slot=%p domain_get()=%p", dom_slot, g_domain);
            }
        }
        if (!g_api_ready || !g_domain) usleep(15000);
    }
    if (!g_api_ready || !g_domain) { LOGE("tick hook: IL2CPP API not ready"); return nullptr; }
    LOGI("[dbg] api ready; domain=%p domain_get=%p dga=%p thread_attach=%p", g_domain, (void *)g_api.domain_get,
         (void *)g_api.domain_get_assemblies, (void *)g_api.thread_attach);
    la_install_probe_handlers();
    if (g_api.thread_attach) { g_api.thread_attach(g_domain); LOGI("[dbg] attached"); }
    {
        static const uintptr_t cands[] = {0x15c4580, 0x15c457c, 0x15c4598, 0x15c4588, 0x15c44e0, 0x15c44f0, 0x15c4518, 0x15c4574, 0x15c43a4, 0x15c45b4, 0x15c40a8};
        for (unsigned i = 0; i < sizeof(cands) / sizeof(cands[0]); i++) {
            la_probe_dga("dga", cands[i]);
            if (g_winner_rva) break;
        }
        if (g_winner_rva) {
            LOGI("[+] domain_get_assemblies RVA = 0x%lx", (unsigned long)g_winner_rva);
            *(void **)&g_api.domain_get_assemblies = (void *)(il2cpp_base() + g_winner_rva);
        }
    }
    long ps = sysconf(_SC_PAGESIZE);
    if (ps <= 0) ps = 4096;
    LOGI("[dbg] resolving dt slot");
    for (int i = 0; i < 3600; i++) {
        if (!g_dt_slot) { g_dt_slot = resolve_dt_slot(); if (!g_dt_slot && i == 5) { LOGI("[dbg] dt slot still 0"); } }
        if (g_dt_slot) {
            uint64_t cur = __atomic_load_n((uint64_t *)(uintptr_t)g_dt_slot, __ATOMIC_ACQUIRE);
            if (cur != 0 && cur != (uint64_t)(uintptr_t)&la_delta_hook) {
                if (mprotect((void *)(g_dt_slot & ~(uint64_t)(ps - 1)), (size_t)ps, PROT_READ | PROT_WRITE) != 0) {
                    LOGE("tick hook: mprotect slot failed: %s", strerror(errno));
                    return nullptr;
                }
                g_dt_orig = (GetDeltaTimeFn)(uintptr_t)cur;
                __atomic_store_n((uint64_t *)(uintptr_t)g_dt_slot, (uint64_t)(uintptr_t)&la_delta_hook, __ATOMIC_RELEASE);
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

/* ---------------------------------- state ----------------------------------- */
static void *k_go = nullptr, *k_tr = nullptr, *k_rt = nullptr, *k_canvas = nullptr;
static void *k_image = nullptr, *k_text = nullptr, *k_shadow = nullptr, *k_outline = nullptr;
static void *k_texture = nullptr, *k_tex2d = nullptr, *k_sprite = nullptr, *k_font = nullptr;
static void *k_resources = nullptr, *k_object = nullptr, *k_camera = nullptr, *k_rendersettings = nullptr;
static void *k_rig = nullptr, *k_ovrinput = nullptr, *k_byte = nullptr, *k_component = nullptr;
/* UnityEngine.XR input fallback */
static void *k_xr_devices = nullptr, *k_xr_device = nullptr, *k_xr_common = nullptr;
/* Gilla anti-cheat classes (optional: the menu still starts without them). */
static void *k_gilla_text = nullptr, *k_gilla_ac = nullptr;
/* camera rig objects */
static void *g_rig = nullptr, *g_track = nullptr, *g_eye = nullptr, *g_cam = nullptr;

struct Methods {
    const void *go_ctor1, *go_addcomp, *go_getcomp, *go_get_transform, *go_set_active;
    const void *comp_get_transform;
    const void *tr_set_parent, *tr_set_pos, *tr_set_rot, *tr_set_scale, *tr_set_lrot;
    const void *tr_get_pos, *tr_get_rot, *tr_get_fwd, *tr_get_right, *tr_get_lscale, *tr_get_lrot;
    const void *tr_transform_point, *tr_get_parent;
    const void *rt_set_amin, *rt_set_amax, *rt_set_pivot, *rt_set_apos, *rt_set_size;
    const void *canvas_set_mode, *canvas_set_sort, *canvas_set_cam;
    const void *graphic_set_color, *graphic_set_raycast;
    const void *image_set_sprite;
    const void *text_set_font, *text_set_text, *text_set_size, *text_set_align, *text_set_style;
    const void *text_set_rich, *text_set_hoff, *text_set_voff, *text_set_lspacing;
    const void *shadow_set_color, *shadow_set_dist, *shadow_set_alpha;
    const void *tex_set_wrap, *tex_set_filter;
    const void *tex2d_ctor4, *tex2d_loadraw, *tex2d_apply;
    const void *sprite_create4; /* 4-arg Create, or 6-arg Create in Unity 6000.5 */
    int sprite_create_argc;
    const void *resources_get_builtin;
    const void *resources_find_all;
    const void *object_find_all, *object_find_one;
    int object_find_all_argc, object_find_one_argc;
    const void *camera_main;
    const void *object_dontdestroy;
    const void *rs_set_fog, *rs_set_amode, *rs_set_sky, *rs_set_eq, *rs_set_gr, *rs_set_int;
    const void *rs_get_fog, *rs_get_amode, *rs_get_sky, *rs_get_eq, *rs_get_gr, *rs_get_int;
    const void *ovr_get_btn, *ovr_get_axis1d, *ovr_get_axis2d, *ovr_pos, *ovr_rot, *ovr_vibrate;
    const void *rig_get_tracking, *rig_get_eye;
} M2;
static bool g_methods_ready = false;

/* --------------------------------- runtime ---------------------------------- */
static const int FBW = 540, FBH = 360;
static const int KBW = 540, KBH = 220;
static const float PANEL_W = 0.40f, PANEL_H = 0.27f;
static const float KB_W = 0.55f, KB_H = 0.22f;
static const float HOVER_DIST = 0.40f;
static const float TRIG_THRESH = 0.55f;

static void *g_font = nullptr;
static ImGuiContext *g_imgui = nullptr;
static ImGuiContext *g_kb_ctx = nullptr;
static uint8_t *g_fb = nullptr;
static uint8_t *g_atlas = nullptr;
static int g_atlas_w = 0, g_atlas_h = 0;
static uint8_t *g_kb_fb = nullptr;
static uint8_t *g_kb_atlas = nullptr;
static int g_kb_atlas_w = 0, g_kb_atlas_h = 0;

static void *g_panel_go = nullptr, *g_panel_rt = nullptr, *g_panel_canvas = nullptr;
static void *g_fb_tex = nullptr, *g_fb_arr = nullptr, *g_fb_sprite = nullptr;
static void *g_kb_go = nullptr, *g_kb_rt = nullptr, *g_kb_canvas = nullptr;
static void *g_kb_tex = nullptr, *g_kb_arr = nullptr, *g_kb_sprite = nullptr;
static bool g_ui_ready = false;
static bool g_panel_active = false, g_kb_active = false;
static bool g_menu_open = false, g_frozen = false;
static float g_anim = 0.0f;
static Vec3 g_local_offset = {0.0f, 0.10f, 0.04f};
static Quat g_local_rot = {0.537300f, 0.0f, 0.0f, 0.843391f}; /* Euler(65, 0, 0) */
static Vec3 g_panel_pos = {0, 0, 0};
static Quat g_panel_rot = {0, 0, 0, 1};
static bool g_prev_toggle = false, g_prev_clicked = false, g_kb_prev_clicked = false;
static bool g_scroll_click_block = false;
static bool g_haptic_on = false;
static long long g_haptic_until = 0;
static Vec3 g_cam_pos = {0, 0, 0}, g_cam_fwd = {0, 0, 1};
static Quat g_cam_rot = {0, 0, 0, 1};

/* Lethal Ape: no Gilla-style client anti-cheat calls wired here. */
static void bypass_tick(void) {}
static bool bypass_needs_seed(void) { return false; }
static void bypass_prefill_text(void) {}

/* --------------------------- IL2CPP object helpers --------------------------- */
static void *go_new(const char *name) {
    if (!k_go || !M2.go_ctor1) return nullptr;
    void *go = g_api.object_new(k_go);
    if (!go) return nullptr;
    void *s = g_api.string_new(name);
    invoke1(M2.go_ctor1, go, s);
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
static void tr_set_lrot(void *tr, Quat q) { if (tr && M2.tr_set_lrot) invoke1(M2.tr_set_lrot, tr, &q); }
static Vec3 tr_get_pos(void *tr) { return (tr && M2.tr_get_pos) ? r_vec3(invoke0(M2.tr_get_pos, tr)) : v3(0, 0, 0); }
static Quat tr_get_rot(void *tr) { return (tr && M2.tr_get_rot) ? r_quat(invoke0(M2.tr_get_rot, tr)) : q_ident(); }
static Vec3 tr_get_fwd(void *tr) { return (tr && M2.tr_get_fwd) ? r_vec3(invoke0(M2.tr_get_fwd, tr)) : v3(0, 0, 1); }
static Vec3 tr_get_lscale(void *tr) { return (tr && M2.tr_get_lscale) ? r_vec3(invoke0(M2.tr_get_lscale, tr)) : v3(1, 1, 1); }
static Quat tr_get_lrot(void *tr) { return (tr && M2.tr_get_lrot) ? r_quat(invoke0(M2.tr_get_lrot, tr)) : q_ident(); }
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
static void rt_attach(void *rt, void *parent_rt, float x, float y, float w, float h) {
    if (!rt || !parent_rt) return;
    tr_set_parent(rt, parent_rt, false);
    rt_box(rt, x, y, w, h);
}
static void set_color(void *comp, Color c) { if (comp && M2.graphic_set_color) invoke1(M2.graphic_set_color, comp, &c); }
static void set_raycast_off(void *comp) {
    if (comp && M2.graphic_set_raycast) { int32_t z = 0; invoke1(M2.graphic_set_raycast, comp, &z); }
}

struct Txt { void *go = nullptr, *comp = nullptr, *rt = nullptr; };

static Txt make_text(void *parent_rt, const char *text, float x, float y, float w, float h, int size, Color col,
                     int anchor, bool bold, bool outline) {
    Txt t;
    t.go = go_new("mr_text");
    if (!t.go) return t;
    t.comp = go_add_comp(t.go, k_text);
    t.rt = go_get_comp(t.go, k_rt);
    if (!t.comp || !t.rt) { LOGE("make_text: missing Text/RectTransform"); return t; }
    pin_obj(t.comp);
    pin_obj(t.rt);
    rt_attach(t.rt, parent_rt, x, y, w, h);
    if (g_font) invoke1(M2.text_set_font, t.comp, g_font);
    int32_t sz = size;
    invoke1(M2.text_set_size, t.comp, &sz);
    int32_t al = anchor;
    invoke1(M2.text_set_align, t.comp, &al);
    int32_t style = bold ? 1 : 0;
    invoke1(M2.text_set_style, t.comp, &style);
    int32_t on = 1;
    invoke1(M2.text_set_rich, t.comp, &on);
    int32_t ov = 1;
    invoke1(M2.text_set_hoff, t.comp, &ov);
    invoke1(M2.text_set_voff, t.comp, &ov);
    float spacing = 1.0f;
    invoke1(M2.text_set_lspacing, t.comp, &spacing);
    invoke1(M2.text_set_text, t.comp, g_api.string_new(text ? text : ""));
    set_color(t.comp, col);
    set_raycast_off(t.comp);
    if (outline && k_outline && M2.shadow_set_color) {
        void *ol = go_add_comp(t.go, k_outline);
        if (ol) {
            Color oc = rgba(0.f, 0.f, 0.f, 1.f);
            invoke1(M2.shadow_set_color, ol, &oc);
            Vec2 dist = {1.5f, -1.5f};
            invoke1(M2.shadow_set_dist, ol, &dist);
            int32_t ga = 1;
            invoke1(M2.shadow_set_alpha, ol, &ga);
        }
    }
    return t;
}

static void text_set(void *comp, const char *s) {
    if (!comp || !M2.text_set_text) return;
    invoke1(M2.text_set_text, comp, g_api.string_new(s ? s : ""));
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
    /* Bilinear filtering keeps the world-space panel text smooth when it is
     * viewed at an angle or at a different size. */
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
    void *spr;
    if (M2.sprite_create_argc >= 6) {
        uint32_t extrude = 0;
        int32_t mesh_type = 0; /* SpriteMeshType.FullRect */
        spr = invoke6(M2.sprite_create4, nullptr, tex, &rc, &pv, &ppu, &extrude, &mesh_type);
    } else {
        spr = invoke4(M2.sprite_create4, nullptr, tex, &rc, &pv, &ppu);
    }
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
    void *go = pin_obj(go_new("mr_img"));
    if (!go) return nullptr;
    void *comp = go_add_comp(go, k_image);
    void *rt = go_get_comp(go, k_rt);
    if (!comp || !rt) return nullptr;
    pin_obj(comp);
    pin_obj(rt);
    rt_attach(rt, parent_rt, 0.f, 0.f, w, h);
    if (sprite) invoke1(M2.image_set_sprite, comp, sprite);
    set_color(comp, rgba(1.f, 1.f, 1.f, 1.f));
    set_raycast_off(comp);
    return go;
}

static void *load_font(void) {
    if (!k_font || !k_resources || !M2.resources_get_builtin) return nullptr;
    void *type = g_api.type_get_object(g_api.class_get_type(k_font));
    if (!type) return nullptr;
    const char *names[3] = {"LegacyRuntime.ttf", "Arial.ttf", "Roboto.ttf"};
    for (int i = 0; i < 3; i++) {
        void *s = g_api.string_new(names[i]);
        void *f = invoke2(M2.resources_get_builtin, nullptr, type, s);
        if (f) {
            LOGI("[+] font loaded: %s (%p)", names[i], f);
            return pin_obj(f);
        }
    }
    LOGE("no builtin font found");
    return nullptr;
}

/* ----------------------------- method resolution ----------------------------- */
static void *meth(void *klass, const char *name, int argc) {
    if (!klass || !g_api.class_get_method_from_name) return nullptr;
    return g_api.class_get_method_from_name(klass, name, argc);
}
static void *fld(void *klass, const char *name) {
    if (!klass || !g_api.class_get_field_from_name) return nullptr;
    return g_api.class_get_field_from_name(klass, name);
}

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
    if (!k_text) k_text = find_class_ns("UnityEngine.UI", "Text");
    if (!k_shadow) k_shadow = find_class_ns("UnityEngine.UI", "Shadow");
    if (!k_outline) k_outline = find_class_ns("UnityEngine.UI", "Outline");
    if (!k_texture) k_texture = find_class_ns("UnityEngine", "Texture");
    if (!k_tex2d) k_tex2d = find_class_ns("UnityEngine", "Texture2D");
    if (!k_sprite) k_sprite = find_class_ns("UnityEngine", "Sprite");
    if (!k_font) k_font = find_class_ns("UnityEngine", "Font");
    if (!k_resources) k_resources = find_class_ns("UnityEngine", "Resources");
    if (!k_object) k_object = find_class_ns("UnityEngine", "Object");
    if (!k_camera) k_camera = find_class_ns("UnityEngine", "Camera");
    if (!k_rendersettings) k_rendersettings = find_class_ns("UnityEngine", "RenderSettings");
    if (!k_rig) k_rig = find_class_flex("OVR", "OVRCameraRig");
    if (!k_ovrinput) k_ovrinput = find_class_flex("OVR", "OVRInput");
    if (!k_byte) k_byte = find_class_ns("System", "Byte");

    /* Rig and OVRInput are optional: the menu must still start without them. */
    bool classes_ok = k_go && k_tr && k_rt && k_component && k_canvas && k_image && k_text && k_shadow && k_outline &&
                      k_texture && k_tex2d && k_sprite && k_font && k_resources && k_object && k_camera &&
                      k_rendersettings && k_byte;
    if (!classes_ok) {
        static long long last_missing_log = 0;
        long long now = mono_ns();
        if (now - last_missing_log > 3000000000LL) {
            last_missing_log = now;
            LOGW("waiting for classes: go=%d tr=%d rt=%d canvas=%d image=%d text=%d tex2d=%d sprite=%d font=%d res=%d obj=%d cam=%d byte=%d",
                 !!k_go, !!k_tr, !!k_rt, !!k_canvas, !!k_image, !!k_text, !!k_tex2d, !!k_sprite, !!k_font,
                 !!k_resources, !!k_object, !!k_camera, !!k_byte);
        }
        return false;
    }
    if (g_methods_ready) return true;

    static bool inited = false;
    if (!inited) {
        inited = true;
        void *all[] = {k_go, k_tr, k_rt, k_component, k_canvas, k_image, k_text, k_shadow, k_outline,
                       k_texture, k_tex2d, k_sprite, k_font, k_resources, k_object, k_camera, k_rendersettings,
                       k_rig, k_ovrinput};
        for (size_t i = 0; i < sizeof(all) / sizeof(all[0]); i++) {
            if (all[i] && g_api.runtime_class_init) g_api.runtime_class_init(all[i]);
        }
    }

    M2.go_ctor1 = meth(k_go, ".ctor", 1);
    M2.go_addcomp = meth(k_go, "AddComponent", 1);
    M2.go_getcomp = meth(k_go, "GetComponent", 1);
    M2.go_get_transform = meth(k_go, "get_transform", 0);
    M2.go_set_active = meth(k_go, "SetActive", 1);
    M2.comp_get_transform = meth(k_component, "get_transform", 0);
    M2.tr_set_parent = meth(k_tr, "SetParent", 2);
    M2.tr_set_pos = meth(k_tr, "set_position", 1);
    M2.tr_set_rot = meth(k_tr, "set_rotation", 1);
    M2.tr_set_scale = meth(k_tr, "set_localScale", 1);
    M2.tr_set_lrot = meth(k_tr, "set_localRotation", 1);
    M2.tr_get_pos = meth(k_tr, "get_position", 0);
    M2.tr_get_rot = meth(k_tr, "get_rotation", 0);
    M2.tr_get_fwd = meth(k_tr, "get_forward", 0);
    M2.tr_get_right = meth(k_tr, "get_right", 0);
    M2.tr_get_lscale = meth(k_tr, "get_localScale", 0);
    M2.tr_get_lrot = meth(k_tr, "get_localRotation", 0);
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
    M2.text_set_font = meth(k_text, "set_font", 1);
    M2.text_set_text = meth(k_text, "set_text", 1);
    M2.text_set_size = meth(k_text, "set_fontSize", 1);
    M2.text_set_align = meth(k_text, "set_alignment", 1);
    M2.text_set_style = meth(k_text, "set_fontStyle", 1);
    M2.text_set_rich = meth(k_text, "set_supportRichText", 1);
    M2.text_set_hoff = meth(k_text, "set_horizontalOverflow", 1);
    M2.text_set_voff = meth(k_text, "set_verticalOverflow", 1);
    M2.text_set_lspacing = meth(k_text, "set_lineSpacing", 1);
    M2.shadow_set_color = meth(k_shadow, "set_effectColor", 1);
    M2.shadow_set_dist = meth(k_shadow, "set_effectDistance", 1);
    M2.shadow_set_alpha = meth(k_shadow, "set_useGraphicAlpha", 1);
    M2.tex_set_wrap = meth(k_texture, "set_wrapMode", 1);
    M2.tex_set_filter = meth(k_texture, "set_filterMode", 1);
    M2.tex2d_ctor4 = find_overload(k_tex2d, ".ctor", 4, nullptr, nullptr, "UnityEngine.TextureFormat", nullptr);
    M2.tex2d_loadraw = meth(k_tex2d, "LoadRawTextureData", 1);
    M2.tex2d_apply = meth(k_tex2d, "Apply", 0);
    /* Unity 6000.5 removed Sprite.Create(tex, rect, pivot, ppu); the smallest
     * overload now takes 6 args (tex, rect, pivot, ppu, extrude, meshType). */
    M2.sprite_create4 = meth(k_sprite, "Create", 4);
    M2.sprite_create_argc = 4;
    if (!M2.sprite_create4) {
        M2.sprite_create4 = meth(k_sprite, "Create", 6);
        if (M2.sprite_create4) M2.sprite_create_argc = 6;
    }
    M2.resources_get_builtin = meth(k_resources, "GetBuiltinResource", 2);
    M2.resources_find_all = k_resources ? meth(k_resources, "FindObjectsOfTypeAll", 1) : nullptr;
    /* Unity 6000.5 removed the 1-arg FindObjectsOfType/FindObjectOfType(Type);
     * they take (Type, bool includeInactive) now, or FindAnyObjectByType. */
    M2.object_find_all = find_overload(k_object, "FindObjectsOfType", 1, "System.Type", nullptr, nullptr, nullptr);
    M2.object_find_all_argc = 1;
    if (!M2.object_find_all) {
        M2.object_find_all = find_overload(k_object, "FindObjectsOfType", 2, "System.Type", "System.Boolean", nullptr, nullptr);
        if (M2.object_find_all) M2.object_find_all_argc = 2;
    }
    M2.object_find_one = find_overload(k_object, "FindObjectOfType", 1, "System.Type", nullptr, nullptr, nullptr);
    M2.object_find_one_argc = 1;
    if (!M2.object_find_one) {
        M2.object_find_one = find_overload(k_object, "FindObjectOfType", 2, "System.Type", "System.Boolean", nullptr, nullptr);
        if (M2.object_find_one) M2.object_find_one_argc = 2;
    }
    if (!M2.object_find_one) {
        M2.object_find_one = find_overload(k_object, "FindAnyObjectByType", 2, "System.Type", nullptr, nullptr, nullptr);
        if (M2.object_find_one) M2.object_find_one_argc = 2;
    }
    M2.camera_main = meth(k_camera, "get_main", 0);
    M2.object_dontdestroy = meth(k_object, "DontDestroyOnLoad", 1);
    M2.rs_set_fog = meth(k_rendersettings, "set_fog", 1);
    M2.rs_set_amode = meth(k_rendersettings, "set_ambientMode", 1);
    M2.rs_set_sky = meth(k_rendersettings, "set_ambientSkyColor", 1);
    M2.rs_set_eq = meth(k_rendersettings, "set_ambientEquatorColor", 1);
    M2.rs_set_gr = meth(k_rendersettings, "set_ambientGroundColor", 1);
    M2.rs_set_int = meth(k_rendersettings, "set_ambientIntensity", 1);
    M2.rs_get_fog = meth(k_rendersettings, "get_fog", 0);
    M2.rs_get_amode = meth(k_rendersettings, "get_ambientMode", 0);
    M2.rs_get_sky = meth(k_rendersettings, "get_ambientSkyColor", 0);
    M2.rs_get_eq = meth(k_rendersettings, "get_ambientEquatorColor", 0);
    M2.rs_get_gr = meth(k_rendersettings, "get_ambientGroundColor", 0);
    M2.rs_get_int = meth(k_rendersettings, "get_ambientIntensity", 0);
    M2.ovr_get_btn = find_overload(k_ovrinput, "Get", 2, "OVRInput.Button", "OVRInput.Controller", nullptr, nullptr);
    M2.ovr_get_axis1d = find_overload(k_ovrinput, "Get", 2, "OVRInput.Axis1D", "OVRInput.Controller", nullptr, nullptr);
    M2.ovr_get_axis2d = find_overload(k_ovrinput, "Get", 2, "OVRInput.Axis2D", "OVRInput.Controller", nullptr, nullptr);
    M2.ovr_pos = meth(k_ovrinput, "GetLocalControllerPosition", 1);
    M2.ovr_rot = meth(k_ovrinput, "GetLocalControllerRotation", 1);
    M2.ovr_vibrate = meth(k_ovrinput, "SetControllerVibration", 3);
    M2.rig_get_tracking = meth(k_rig, "get_trackingSpace", 0);
    M2.rig_get_eye = meth(k_rig, "get_centerEyeAnchor", 0);

    bool ok = M2.go_ctor1 && M2.go_addcomp && M2.go_getcomp && M2.go_get_transform && M2.go_set_active &&
              M2.comp_get_transform && M2.tr_set_parent && M2.tr_set_pos && M2.tr_set_rot && M2.tr_set_scale &&
              M2.tr_set_lrot && M2.tr_get_pos && M2.tr_get_rot && M2.tr_get_fwd && M2.tr_get_right &&
              M2.tr_get_lscale && M2.tr_get_lrot && M2.tr_get_parent && M2.tr_transform_point &&
              M2.rt_set_amin && M2.rt_set_amax && M2.rt_set_pivot && M2.rt_set_apos && M2.rt_set_size &&
              M2.canvas_set_mode && M2.canvas_set_sort && M2.canvas_set_cam && M2.graphic_set_color &&
              M2.graphic_set_raycast && M2.image_set_sprite && M2.text_set_font && M2.text_set_text &&
              M2.text_set_size && M2.text_set_align && M2.text_set_style && M2.text_set_rich && M2.text_set_hoff &&
              M2.text_set_voff && M2.text_set_lspacing && M2.shadow_set_color && M2.shadow_set_dist &&
              M2.shadow_set_alpha && M2.tex_set_wrap && M2.tex_set_filter && M2.tex2d_ctor4 && M2.tex2d_loadraw &&
              M2.tex2d_apply && M2.sprite_create4 && M2.resources_get_builtin && M2.object_find_all &&
              M2.object_find_one && M2.camera_main;
    if (!ok) {
        static bool logged = false;
        if (!logged) {
            logged = true;
            LOGE("method resolution incomplete");
            LOGW("methods: go=%d add=%d comp=%d tr=%d rt=%d canvas=%d graphic=%d image=%d text=%d", !!M2.go_ctor1,
                 !!M2.go_addcomp, !!M2.comp_get_transform, !!M2.tr_set_parent, !!M2.rt_set_amin,
                 !!M2.canvas_set_mode, !!M2.graphic_set_color, !!M2.image_set_sprite, !!M2.text_set_font);
            LOGW("methods2: shadow=%d tex=%d tex2d=%d sprite=%d res=%d obj=%d cam=%d", !!M2.shadow_set_color,
                 !!M2.tex_set_wrap, !!M2.tex2d_ctor4, !!M2.sprite_create4, !!M2.resources_get_builtin,
                 !!M2.object_find_all, !!M2.camera_main);
        }
        return false;
    }
    LOGI("[+] IL2CPP API ready: classes and methods resolved");
    LOGI("[+] input: ovr=%d rig=%d", !!M2.ovr_get_btn, !!k_rig);
    xr_init();
    g_methods_ready = true;
    return true;
}

/* --------------------------------- ImGui init -------------------------------- */
static void imgui_init(void) {
    if (g_imgui) return;
    g_imgui = ImGui::CreateContext();
    ImGui::SetCurrentContext(g_imgui);
    ImGuiIO &io = ImGui::GetIO();
    io.DisplaySize = ImVec2((float)FBW, (float)FBH);
    io.IniFilename = nullptr;
    io.LogFilename = nullptr;
    io.DeltaTime = 1.0f / 72.0f;
    io.MouseDrawCursor = true;
    io.BackendFlags |= ImGuiBackendFlags_HasMouseCursors;
    io.ConfigFlags |= ImGuiConfigFlags_NoMouseCursorChange;
    /* Two smooth Roboto fonts: 17 px body and 13 px small labels. */
    static const ImWchar ascii_ranges[] = {0x0020, 0x007E, 0};
    ImFontConfig fcfg;
    fcfg.FontDataOwnedByAtlas = false;
    fcfg.OversampleH = 2;
    fcfg.OversampleV = 1;
    fcfg.PixelSnapH = false;
    io.Fonts->AddFontFromMemoryTTF((void *)g_mr_font_regular, g_mr_font_regular_size, 17.0f, &fcfg,
                                   ascii_ranges);
    ImFontConfig scfg;
    scfg.FontDataOwnedByAtlas = false;
    scfg.OversampleH = 2;
    scfg.OversampleV = 1;
    scfg.PixelSnapH = false;
    io.Fonts->AddFontFromMemoryTTF((void *)g_mr_font_medium, g_mr_font_medium_size, 13.0f, &scfg,
                                   ascii_ranges);
    if (io.Fonts->Fonts.Size == 0) {
        ImFontConfig dcfg;
        dcfg.SizePixels = 17.0f;
        io.Fonts->AddFontDefault(&dcfg);
    }
    io.FontGlobalScale = 1.0f;
    unsigned char *px = nullptr;
    int aw = 0, ah = 0;
    io.Fonts->GetTexDataAsRGBA32(&px, &aw, &ah);
    g_atlas_w = aw;
    g_atlas_h = ah;
    if (px && aw > 0 && ah > 0) {
        g_atlas = (uint8_t *)malloc((size_t)aw * (size_t)ah * 4);
        if (g_atlas) memcpy(g_atlas, px, (size_t)aw * (size_t)ah * 4);
    }
    io.Fonts->SetTexID((ImTextureID)(intptr_t)1);
    mr_ui_style(ImGui::GetStyle(), io);

    g_kb_ctx = ImGui::CreateContext();
    ImGui::SetCurrentContext(g_kb_ctx);
    ImGuiIO &kbio = ImGui::GetIO();
    kbio.DisplaySize = ImVec2((float)KBW, (float)KBH);
    kbio.IniFilename = nullptr;
    kbio.LogFilename = nullptr;
    kbio.DeltaTime = 1.0f / 72.0f;
    kbio.MouseDrawCursor = true;
    kbio.BackendFlags |= ImGuiBackendFlags_HasMouseCursors;
    kbio.ConfigFlags |= ImGuiConfigFlags_NoMouseCursorChange;
    kbio.FontGlobalScale = 1.2f;
    ImFontConfig kcfg;
    kcfg.FontDataOwnedByAtlas = false;
    kcfg.OversampleH = 2;
    kcfg.OversampleV = 1;
    kbio.Fonts->AddFontFromMemoryTTF((void *)g_mr_font_regular, g_mr_font_regular_size, 14.0f, &kcfg,
                                     ascii_ranges);
    if (kbio.Fonts->Fonts.Size == 0) kbio.Fonts->AddFontDefault();
    unsigned char *kpx = nullptr;
    int kaw = 0, kah = 0;
    kbio.Fonts->GetTexDataAsRGBA32(&kpx, &kaw, &kah);
    g_kb_atlas_w = kaw;
    g_kb_atlas_h = kah;
    if (kpx && kaw > 0 && kah > 0) {
        g_kb_atlas = (uint8_t *)malloc((size_t)kaw * (size_t)kah * 4);
        if (g_kb_atlas) memcpy(g_kb_atlas, kpx, (size_t)kaw * (size_t)kah * 4);
    }
    kbio.Fonts->SetTexID((ImTextureID)(intptr_t)1);
    mr_kb_style(ImGui::GetStyle(), kbio);
    ImGui::SetCurrentContext(g_imgui);

    g_fb = (uint8_t *)calloc((size_t)FBW * FBH * 4, 1);
    g_kb_fb = (uint8_t *)calloc((size_t)KBW * KBH * 4, 1);
    mr_ui_register_mods();
    LOGI("[+] ImGui %s ready: atlas %dx%d, kb atlas %dx%d, %d mods in %d tabs", IMGUI_VERSION, g_atlas_w,
         g_atlas_h, g_kb_atlas_w, g_kb_atlas_h, g_mod_count, g_cat_count);
}

/* ------------------------------- panel build --------------------------------- */
/* Keep a scene object alive across scene loads (Enter Play -> lobby -> match). */
static void keep_alive(void *obj) {
    if (obj && M2.object_dontdestroy) invoke1(M2.object_dontdestroy, nullptr, obj);
}

static void build_panel(void) {
    g_panel_go = pin_obj(go_new("StripedClient"));
    if (!g_panel_go) return;
    keep_alive(g_panel_go);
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

    /* Hidden keyboard panel: the search button was removed, so this panel stays inactive. */
    g_kb_go = pin_obj(go_new("StripedClient kb"));
    if (g_kb_go) {
        keep_alive(g_kb_go);
        g_kb_canvas = go_add_comp(g_kb_go, k_canvas);
        g_kb_rt = go_get_comp(g_kb_go, k_rt);
        if (g_kb_canvas && g_kb_rt) {
            pin_obj(g_kb_canvas);
            pin_obj(g_kb_rt);
            int32_t kmode = 2, korder = 1001;
            invoke1(M2.canvas_set_mode, g_kb_canvas, &kmode);
            invoke1(M2.canvas_set_sort, g_kb_canvas, &korder);
            invoke1(M2.canvas_set_cam, g_kb_canvas, g_cam);
            tr_set_parent(g_kb_rt, g_panel_rt, false);
            rt_set_amin(g_kb_rt, 0.5f, 0.5f);
            rt_set_amax(g_kb_rt, 0.5f, 0.5f);
            rt_set_pivot(g_kb_rt, 0.5f, 0.5f);
            rt_set_size(g_kb_rt, (float)KBW, (float)KBH);
            rt_set_apos(g_kb_rt, 0.f, -(float)FBH); /* local (0, -1.00, 0) in quad units */
            Quat krot = {0.052336f, 0.0f, 0.0f, 0.998630f}; /* Euler(6, 0, 0) */
            tr_set_lrot(g_kb_rt, krot);
            tr_set_scale(g_kb_rt, v3((KB_W / PANEL_W) * ((float)FBW / (float)KBW),
                                     (KB_H / PANEL_H) * ((float)FBH / (float)KBH), 1.0f));
            g_kb_tex = make_rgba_texture(KBW, KBH, &g_kb_arr);
            g_kb_sprite = make_sprite_from_tex(g_kb_tex, KBW, KBH);
            if (g_kb_tex && g_kb_sprite) make_image_full(g_kb_rt, g_kb_sprite, (float)KBW, (float)KBH);
        }
    }
    go_set_active(g_kb_go, false);
    go_set_active(g_panel_go, false);
    g_panel_active = false;
    g_kb_active = false;
}

/* ---------------------------------- input ----------------------------------- */
/* XR fallback for game 0.8.4: OVRInput.Get returns 0 there, so real input
 * comes from UnityEngine.XR.InputDevices (XRNode 4 = LeftHand, 5 = RightHand).
 * The OVRInput calls stay first and the XR path fills in when they return 0. */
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
    if (l) xr_dev_left = l;
    if (r) xr_dev_right = r;
}

static void xr_init(void) {
    if (g_xr_tried) return;
    g_xr_tried = true;
    k_xr_devices = find_class_ns("UnityEngine.XR", "InputDevices");
    k_xr_device = find_class_ns("UnityEngine.XR", "InputDevice");
    k_xr_common = find_class_ns("UnityEngine.XR", "CommonUsages");
    if (!k_xr_devices || !k_xr_device || !k_xr_common || !g_api.class_get_methods || !g_api.method_get_name ||
        !g_api.method_get_param) {
        LOGW("xr: UnityEngine.XR input classes missing (devices=%d device=%d common=%d); using OVRInput only",
             !!k_xr_devices, !!k_xr_device, !!k_xr_common);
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
            if (idx != g_xr_pose_mode[hand]) {
                g_xr_pose_mode[hand] = idx;
                static const char *mn[3] = {"pointer", "aim", "device"};
                LOGI("[+] XR hand %s pose source: %s", hand == 0 ? "left" : "right", mn[idx]);
            }
            *pos = p;
            *rot = q;
            return true;
        }
    }
    return false;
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
        p = r_vec3(invoke1(M2.ovr_pos, nullptr, &c));
        q = r_quat(invoke1(M2.ovr_rot, nullptr, &c));
        bool fin = isfinite(p.x) && isfinite(p.y) && isfinite(p.z);
        ovr_ok = fin && v3_len(p) > 0.0001f && !quat_is_ident(q);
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

static bool ovr_btn(int button, int ctrl) {
    if (M2.ovr_get_btn) {
        int32_t b = button, c = ctrl;
        if (r_bool(invoke2(M2.ovr_get_btn, nullptr, &b, &c))) return true;
    }
    if (!g_xr_ready) return false;
    xr_refresh_devices();
    if (ctrl == 1) { /* LeftHand: Y = secondaryButton, grip = gripButton, L trigger */
        if (button == 2) return xr_bool_atom(&ux_secondaryButton, xr_dev_left);
        if (button == 0x4000) return xr_bool_atom(&ux_gripButton, xr_dev_left);
        if (button == 0x200000)
            return xr_bool_atom(&ux_triggerButton, xr_dev_left) || xr_float_atom(&ux_trigger, xr_dev_left) > TRIG_THRESH;
    } else if (ctrl == 2) { /* RightHand: A = primaryButton, R trigger, B = secondaryButton */
        if (button == 1) return xr_bool_atom(&ux_primaryButton, xr_dev_right);
        if (button == 0x2000)
            return xr_bool_atom(&ux_triggerButton, xr_dev_right) || xr_float_atom(&ux_trigger, xr_dev_right) > TRIG_THRESH;
        if (button == 2) return xr_bool_atom(&ux_secondaryButton, xr_dev_right);
    }
    return false;
}
/* Right grip (hold). OVRInput.Button.PrimaryHandTrigger = 0x00004000 with the
 * RTouch controller; XR fallback reads gripButton on the right hand. */
static bool btn_right_grip(void) {
    if (M2.ovr_get_btn) {
        int32_t b = 0x4000, c = 2;
        if (r_bool(invoke2(M2.ovr_get_btn, nullptr, &b, &c))) return true;
    }
    if (!g_xr_ready) return false;
    xr_refresh_devices();
    return xr_bool_atom(&ux_gripButton, xr_dev_right);
}
static float ovr_axis1d(int axis, int ctrl) {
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

/* Right-hand pointer ray onto a panel plane. Tries +z then -z forward because
 * OpenXR pointer poses aim along -z while Unity device poses aim along +z. */
static bool project_ray(Vec3 panel_pos, Quat panel_rot, Vec3 origin, Quat hand_rot, float pw, float ph, int fbw,
                        int fbh, ImVec2 *out_mouse, float *out_depth) {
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

/* --------------------------------- rig lookup -------------------------------- */
static long long g_last_rig_try = 0;

static void *find_obj_one(void *type) {
    if (!type || !M2.object_find_one) return nullptr;
    if (M2.object_find_one_argc >= 2) {
        int32_t inc = 0;
        return invoke2(M2.object_find_one, nullptr, type, &inc);
    }
    return invoke1(M2.object_find_one, nullptr, type);
}
/* Finds scene objects AND loaded assets (ScriptableObjects such as WeaponData). */
static void *find_obj_all_incl(void *type) {
    if (!type || !M2.resources_find_all) return nullptr;
    return invoke1(M2.resources_find_all, nullptr, type);
}
static void *find_obj_all(void *type) {
    if (!type || !M2.object_find_all) return nullptr;
    if (M2.object_find_all_argc >= 2) {
        int32_t inc = 0;
        return invoke2(M2.object_find_all, nullptr, type, &inc);
    }
    return invoke1(M2.object_find_all, nullptr, type);
}

static void rig_update_canvas(void) {
    if (!g_cam) return;
    if (g_panel_canvas && M2.canvas_set_cam) invoke1(M2.canvas_set_cam, g_panel_canvas, g_cam);
    if (g_kb_canvas && M2.canvas_set_cam) invoke1(M2.canvas_set_cam, g_kb_canvas, g_cam);
}

static bool refresh_rig(void) {
    long long now = mono_ns();
    static long long last_cam_check = 0;
    if (M2.camera_main && k_camera && now - last_cam_check >= 100000000LL) {
        last_cam_check = now;
        void *cam_now = invoke0(M2.camera_main, nullptr);
        if (!cam_now) return false; /* scene is loading; skip this frame */
        if (cam_now != g_cam) {
            LOGI("[+] camera changed %p -> %p; re-resolving rig", g_cam, cam_now);
            g_cam = nullptr; g_rig = nullptr; g_track = nullptr; g_eye = nullptr;
            g_last_rig_try = 0;
        }
    }
    if (g_eye && g_track && g_cam) return true;
    if (now - g_last_rig_try < 300000000LL) return false;
    g_last_rig_try = now;
    if (!k_camera || !k_object || !M2.camera_main) return false;
    void *cam = invoke0(M2.camera_main, nullptr);
    if (cam) g_cam = pin_obj(cam);
    if (!g_cam) return false;
    /* Preferred: OVRCameraRig (0.8.2 and older Unity XR rigs). */
    if (k_rig && !g_rig && M2.rig_get_tracking && M2.rig_get_eye) {
        void *type = g_api.type_get_object(g_api.class_get_type(k_rig));
        void *rig = type ? find_obj_one(type) : nullptr;
        if (!rig && type && M2.object_find_all) {
            void *arr = find_obj_all(type);
            if (arr && g_api.array_length(arr) > 0) rig = ((void **)((uint8_t *)arr + 0x20))[0];
        }
        if (rig) {
            void *tr = invoke0(M2.rig_get_tracking, rig);
            void *ey = invoke0(M2.rig_get_eye, rig);
            if (tr && ey) {
                g_rig = pin_obj(rig);
                g_track = pin_obj(tr);
                g_eye = pin_obj(ey);
                LOGI("[+] camera rig ready (rig=%p track=%p eye=%p cam=%p)", g_rig, g_track, g_eye, g_cam);
                rig_update_canvas();
                return true;
            }
        }
    }
    /* 0.8.4: no OVRCameraRig. Camera.main is under TrackingSpace; the camera
     * pose and the XR/OVR hand poses are both relative to that tracking space. */
    if (!g_eye && M2.comp_get_transform && M2.tr_get_parent) {
        void *eye_tr = invoke0(M2.comp_get_transform, g_cam);
        if (eye_tr) {
            void *parent_tr = invoke0(M2.tr_get_parent, eye_tr);
            void *track = parent_tr ? parent_tr : eye_tr;
            g_eye = pin_obj(eye_tr);
            g_track = pin_obj(track);
            LOGI("[+] camera rig ready (cam=%p eye=%p track=%p source=%s)", g_cam, g_eye, g_track,
                 parent_tr ? "parent" : "camera");
            rig_update_canvas();
        }
    }
    return g_eye && g_track && g_cam;
}

/* Close the menu from the toggle or the minimise button. Queues a mouse-up on
 * the main ImGui context so the first click after reopening is not swallowed. */
static void imgui_mouse_release(void) {
    if (!g_imgui) return;
    ImGuiContext *prev = ImGui::GetCurrentContext();
    ImGui::SetCurrentContext(g_imgui);
    ImGui::GetIO().AddMouseButtonEvent(0, false);
    ImGui::SetCurrentContext(prev);
}
static void close_menu(void) {
    g_menu_open = false;
    g_frozen = false;
    g_prev_clicked = false;
    g_scroll_click_block = false;
    kb_close();
    imgui_mouse_release();
}

/* ----------------------------------- tick ----------------------------------- */
#include "la_mods.h"

static void menu_tick(float dt) {
    bypass_tick();
    if (!g_ui_ready) {
        static bool init_dead = false;
        if (init_dead) return;
        static long long last_try = 0;
        long long now = mono_ns();
        if (now - last_try < 200000000LL) return;
        last_try = now;
        if (!resolve_all()) return;
        if (!refresh_rig()) return;
        if (!g_font) g_font = load_font();
        if (!g_font) return;
        imgui_init();
        if (!g_fb || !g_kb_fb) { LOGE("framebuffer allocation failed"); return; }
        build_panel();
        if (!g_panel_go || !g_panel_rt || !g_panel_canvas || !g_fb_tex || !g_fb_sprite) {
            LOGE("panel build failed; menu disabled");
            init_dead = true;
            return;
        }
        g_ui_ready = true;
        LOGI("[+] UI ready: %d mods, %d tabs", g_mod_count, g_cat_count + 1);
        return;
    }
    long long now = mono_ns();
    if (!refresh_rig()) return;

    Vec3 cam_pos = tr_get_pos(g_eye);
    Quat cam_rot = tr_get_rot(g_eye);
    Vec3 cam_fwd = tr_get_fwd(g_eye);
    if (v3_len(cam_fwd) < 0.01f) cam_fwd = quat_rotate(cam_rot, v3(0, 0, 1));
    g_cam_pos = cam_pos;
    g_cam_rot = cam_rot;
    g_cam_fwd = cam_fwd;

    /* Hand poses in world space (OVRInput or XR InputDevice local poses through
     * the tracking space). */
    Vec3 lhand_p = {0, 0, 0}, rhand_p = {0, 0, 0};
    Quat lhand_r = {0, 0, 0, 1}, rhand_r = {0, 0, 0, 1};
    input_hand_pose(1, &lhand_p, &lhand_r);
    input_hand_pose(2, &rhand_p, &rhand_r);
    Quat track_rot = tr_get_rot(g_track);
    Vec3 lpos = tr_transform_point(g_track, lhand_p);
    Quat lrot = q_mul(track_rot, lhand_r);
    Vec3 rpos = tr_transform_point(g_track, rhand_p);
    Quat rrot = q_mul(track_rot, rhand_r);

    /* Game mods (Ore, Move, Troll, OP, Cosmetics) and the ESP overlay run every
     * frame, whether the menu is open or not. */
    la_mods_tick(clampf(dt, 1.0f / 240.0f, 0.05f), rpos, rrot);

    /* Y (left) or left grip opens and closes the menu. While it is open it
     * stays stuck to the left hand and follows the hand every frame. */
    bool toggle_held = ovr_btn(2, 1) || ovr_btn(0x4000, 1);
    if (toggle_held && !g_prev_toggle) {
        if (!g_menu_open) {
            g_menu_open = true;
        } else {
            close_menu();
        }
    }
    g_prev_toggle = toggle_held;

    /* Open/close scale animation. */
    float adt = clampf(dt, 1.0f / 240.0f, 0.05f);
    const float animspeed = 1.0f / 0.40f;
    if (g_menu_open) g_anim = fminf(1.0f, g_anim + adt * animspeed);
    else g_anim = fmaxf(0.0f, g_anim - adt * animspeed);
    bool visible = g_anim > 0.001f;
    if (visible != g_panel_active) {
        go_set_active(g_panel_go, visible);
        g_panel_active = visible;
    }
    float p = g_anim;
    float eased = 1.0f - (1.0f - p) * (1.0f - p) * (1.0f - p);
    g_frozen = false; /* always follow the hand, never freeze in the air */
    g_panel_pos = v3_add(lpos, quat_rotate(lrot, g_local_offset));
    g_panel_rot = q_mul(lrot, g_local_rot);
    tr_set_pos(g_panel_rt, g_panel_pos);
    tr_set_rot(g_panel_rt, g_panel_rot);
    tr_set_scale(g_panel_rt, v3(PANEL_W * eased / (float)FBW, PANEL_H * eased / (float)FBH, 1.0f));

    float trig = ovr_axis1d(1, 2); /* Axis1D.PrimaryIndexTrigger, RTouch */
    bool triggerheld = trig > TRIG_THRESH;
    Vec2 lstick = ovr_axis2d(2, 1); /* Axis2D.SecondaryThumbstick, LTouch */
    Vec2 rstick = ovr_axis2d(1, 2); /* Axis2D.PrimaryThumbstick, RTouch */
    float sticky = fabsf(lstick.y) > fabsf(rstick.y) ? lstick.y : rstick.y;
    bool scrolling = fabsf(sticky) > 0.25f;

    ImVec2 mouse = ImVec2(-FLT_MAX, -FLT_MAX);
    float depth = 0.f;
    bool over = project_ray(g_panel_pos, g_panel_rot, rpos, rrot, PANEL_W, PANEL_H, FBW, FBH, &mouse, &depth);

    if (g_haptic_on && now >= g_haptic_until) {
        ovr_vibrate(0.0f, 0.0f, 2);
        g_haptic_on = false;
    }

    if (g_menu_open && visible) {
        ImGui::SetCurrentContext(g_imgui);
        ImGuiIO &io = ImGui::GetIO();
        io.DeltaTime = adt;
        io.DisplaySize = ImVec2((float)FBW, (float)FBH);
        bool freezemouse = scrolling;
        if (!freezemouse) {
            if (over) io.AddMousePosEvent(mouse.x, mouse.y);
            else io.AddMousePosEvent(-FLT_MAX, -FLT_MAX);
        }
        float wheely = 0.0f;
        if (scrolling) {
            static long long last_wheel_ns = 0;
            if (now - last_wheel_ns >= 80000000LL) {
                last_wheel_ns = now;
                wheely = sticky * 0.4f;
            }
        }
        if (wheely != 0.0f) io.AddMouseWheelEvent(0.0f, wheely);
        /* After scrolling, wait for the trigger to be released so a held
         * trigger does not turn into an accidental click. */
        if (scrolling) g_scroll_click_block = true;
        else if (!triggerheld) g_scroll_click_block = false;
        bool clicknow = over && triggerheld && !scrolling && !g_scroll_click_block;
        if (clicknow != g_prev_clicked) {
            io.AddMouseButtonEvent(0, clicknow);
            if (clicknow) {
                ovr_vibrate(0.5f, 0.5f, 2);
                g_haptic_on = true;
                g_haptic_until = now + 40000000LL;
            }
        }
        g_prev_clicked = clicknow;

        ImGui::NewFrame();
        mr_buildui();
        ImGui::Render();

        static float lastmx = -99999.0f, lastmy = -99999.0f;
        static bool lastclickreg = false;
        static int idlecount = 0;
        bool inputchanged = false;
        if (over) {
            if (fabsf(mouse.x - lastmx) > 1.0f || fabsf(mouse.y - lastmy) > 1.0f) inputchanged = true;
            lastmx = mouse.x;
            lastmy = mouse.y;
        } else if (lastmx > -99000.0f) {
            inputchanged = true;
            lastmx = -99999.0f;
        }
        if (clicknow != lastclickreg) inputchanged = true;
        lastclickreg = clicknow;
        if (fabsf(sticky) > 0.18f) inputchanged = true;

        /* Redraw only when the input or a UI animation changed something, and at
         * most ~30 times a second. The software raster + texture upload is too
         * heavy to run every frame (it stalled the game). */
        (void)idlecount;
        static long long last_raster_ns = 0;
        bool want = inputchanged || g_mr_anim;
        bool shouldraster = want && (now - last_raster_ns >= 33000000LL);
        if (shouldraster) {
            last_raster_ns = now;
            ImDrawData *dd = ImGui::GetDrawData();
            if (dd && dd->CmdListsCount > 0 && dd->TotalVtxCount > 0 && g_fb && g_atlas) {
                swr_rasterize(dd, g_fb, FBW, FBH, g_atlas, g_atlas_w, g_atlas_h);
                upload_texture(g_fb_tex, g_fb_arr, g_fb, (size_t)FBW * FBH * 4);
            }
            idlecount = 0;
        } else {
            idlecount++;
        }
    } else {
        if (g_prev_clicked) imgui_mouse_release();
        g_prev_clicked = false;
    }

    /* Hidden keyboard panel (dormant: g_kb_open is never set without the search button). */
    bool kbvisible = g_kb_open && visible && g_menu_open;
    if (kbvisible != g_kb_active) {
        go_set_active(g_kb_go, kbvisible);
        g_kb_active = kbvisible;
    }
    if (kbvisible && g_kb_ctx) {
        ImGui::SetCurrentContext(g_kb_ctx);
        ImGuiIO &kbio = ImGui::GetIO();
        kbio.DeltaTime = adt;
        kbio.DisplaySize = ImVec2((float)KBW, (float)KBH);
        ImVec2 kbmouse = ImVec2(-FLT_MAX, -FLT_MAX);
        float kbdepth = 0.f;
        Vec3 kbpos = tr_get_pos(g_kb_rt);
        Quat kbrot = tr_get_rot(g_kb_rt);
        bool kbover = project_ray(kbpos, kbrot, rpos, rrot, KB_W, KB_H, KBW, KBH, &kbmouse, &kbdepth);
        if (kbover) kbio.AddMousePosEvent(kbmouse.x, kbmouse.y);
        else kbio.AddMousePosEvent(-FLT_MAX, -FLT_MAX);
        bool kbclick = kbover && triggerheld;
        bool kbclickchanged = (kbclick != g_kb_prev_clicked);
        if (kbclickchanged) kbio.AddMouseButtonEvent(0, kbclick);
        g_kb_prev_clicked = kbclick;

        static float kblastmx = -99999.0f, kblastmy = -99999.0f;
        static int kbidle = 0;
        bool kbchanged = false;
        if (kbover) {
            if (fabsf(kbmouse.x - kblastmx) > 1.0f || fabsf(kbmouse.y - kblastmy) > 1.0f) kbchanged = true;
            kblastmx = kbmouse.x;
            kblastmy = kbmouse.y;
        } else if (kblastmx > -99000.0f) {
            kbchanged = true;
            kblastmx = -99999.0f;
        }
        if (kbclickchanged) kbchanged = true;

        ImGui::NewFrame();
        mr_kb_draw();
        ImGui::Render();

        bool kbshouldraster = kbchanged || (kbidle >= 3);
        if (kbshouldraster) {
            ImDrawData *kbdd = ImGui::GetDrawData();
            if (kbdd && kbdd->CmdListsCount > 0 && kbdd->TotalVtxCount > 0 && g_kb_fb && g_kb_atlas) {
                swr_rasterize(kbdd, g_kb_fb, KBW, KBH, g_kb_atlas, g_kb_atlas_w, g_kb_atlas_h);
                upload_texture(g_kb_tex, g_kb_arr, g_kb_fb, (size_t)KBW * KBH * 4);
            }
            kbidle = 0;
        } else {
            kbidle++;
        }
        ImGui::SetCurrentContext(g_imgui);
    }

}

/* ---------------------------------- entry ----------------------------------- */
__attribute__((constructor)) static void payload_entry(void) {
    LOGI("[+] payload loaded into Lethal Ape");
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
