/*
 * NM UG Payload v2 - libnm_ug.so
 * Loaded via LD_PRELOAD BEFORE game starts
 * Early hooks spoof device IDs at system level
 * Late hooks patch IL2CPP ban methods after Unity init
 */
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>
#include <pthread.h>
#include <dlfcn.h>
#include <jni.h>
#include <android/log.h>
#include <EGL/egl.h>
#include <GLES3/gl3.h>
#include <stdbool.h>
#include <fcntl.h>
#include <sys/system_properties.h>
#include <time.h>
#include <errno.h>

#include "il2cpp.h"
#include "hook.h"

#define TAG "NMPayload"
#define LOG(...) __android_log_print(ANDROID_LOG_INFO, TAG, __VA_ARGS__)

/* ---- spoofed device IDs (generated once at load) ---- */
static char fake_android_id[17];
static char fake_serial[17];
static char fake_device_id[37];
static char fake_hwid[33];
static int g_ids_generated = 0;

static void generate_fake_ids(void) {
    if (g_ids_generated) return;
    srand((unsigned)(time(NULL) ^ getpid()));
    const char hex[] = "0123456789abcdef";
    for (int i = 0; i < 16; i++) fake_android_id[i] = hex[rand() % 16];
    fake_android_id[16] = 0;
    for (int i = 0; i < 16; i++) fake_serial[i] = hex[rand() % 16];
    fake_serial[16] = 0;
    /* UUID format */
    const char *fmt = "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx";
    for (int i = 0; fmt[i]; i++) {
        if (fmt[i] == 'x') fake_device_id[i] = hex[rand() % 16];
        else if (fmt[i] == 'y') fake_device_id[i] = hex[8 + rand() % 4];
        else fake_device_id[i] = fmt[i];
    }
    fake_device_id[36] = 0;
    for (int i = 0; i < 32; i++) fake_hwid[i] = hex[rand() % 16];
    fake_hwid[32] = 0;
    g_ids_generated = 1;
    LOG("[early] fake android_id=%s serial=%s uuid=%s", fake_android_id, fake_serial, fake_device_id);
}

/* ---- state ---- */
static int g_initialized = 0;
int g_menu_visible_int = 0;
int g_mods_ready = 0;
bool g_menu_visible = false;

/* ---- mod toggles ---- */
#define MOD_COUNT 16
const char *mod_names[MOD_COUNT] = {
    "Speed Boost",
    "Super Jump",
    "Long Arms",
    "Fly Mode",
    "God Mode",
    "No Clip",
    "Low Gravity",
    "Fullbright",
    "ESP Players",
    "Unbanner (HWID Spoof)",
    "Anti-Cheat Bypass",
    "Server Auth Bypass",
    "Root Hide",
    "Spawn Random Pet",
    "All Pets Unlocked",
    "Infinite Resources",
};
bool mod_enabled[MOD_COUNT] = {false};
float mod_speed = 2.0f;
float mod_jump = 3.0f;
float mod_arm_scale = 2.0f;
float mod_fly_speed = 5.0f;

/* ---- cached IL2CPP pointers ---- */
static Il2CppClass *klass_player = NULL;
static Il2CppClass *klass_playerdata = NULL;
static Il2CppClass *klass_photon = NULL;

/* ---- hook trampolines ---- */
static uint8_t tramp_swap[32] __attribute__((aligned(16)));
static uint8_t tramp_prop[32] __attribute__((aligned(16)));
static uint8_t tramp_open[32] __attribute__((aligned(16)));
static uint8_t tramp_read[32] __attribute__((aligned(16)));

typedef EGLBoolean (*eglSwapBuffers_fn)(EGLDisplay, EGLSurface);
static eglSwapBuffers_fn orig_swap = NULL;

extern void nm_imgui_init(int width, int height);
extern void nm_imgui_frame_begin(int width, int height);
extern void nm_imgui_frame_end(void);
extern int nm_imgui_is_init(void);

/* ==================================================================
 * EARLY HOOKS - run before game init, spoof device identity at OS level
 * ================================================================== */

/* hook __system_property_get to spoof device serials and IDs */
typedef int (*prop_get_fn)(const char *name, char *value);
static prop_get_fn orig_prop_get = NULL;

static int hooked_prop_get(const char *name, char *value) {
    int ret = orig_prop_get(name, value);
    if (strcmp(name, "ro.serialno") == 0 || strcmp(name, "ro.boot.serialno") == 0 ||
        strcmp(name, "persist.sys.serialno") == 0) {
        strcpy(value, fake_serial);
        LOG("[prop] spoofed %s -> %s", name, fake_serial);
        return strlen(value);
    }
    if (strcmp(name, "ro.boot.hardware.chipid") == 0 || strcmp(name, "ro.hardware.chipid") == 0) {
        strcpy(value, fake_hwid);
        return strlen(value);
    }
    /* hide root indicators */
    if (strcmp(name, "ro.debuggable") == 0) { strcpy(value, "0"); return 1; }
    if (strcmp(name, "ro.secure") == 0) { strcpy(value, "1"); return 1; }
    if (strcmp(name, "ro.build.type") == 0) { strcpy(value, "user"); return 4; }
    if (strcmp(name, "ro.build.tags") == 0) { strcpy(value, "release-keys"); return 12; }
    if (strstr(name, "magisk") || strstr(name, "su.") || strstr(name, "supersu")) {
        value[0] = 0;
        return 0;
    }
    return ret;
}

/* hook open() to intercept device ID file reads and root detection */
typedef int (*open_fn)(const char *path, int flags, ...);
static open_fn orig_open = NULL;

static int hooked_open(const char *path, int flags, ...) {
    /* block root detection file checks */
    if (path && (strstr(path, "/su") || strstr(path, "magisk") ||
                 strstr(path, "Superuser") || strstr(path, "/sbin/su") ||
                 strstr(path, "com.topjohnwu") || strstr(path, "busybox"))) {
        errno = ENOENT;
        return -1;
    }
    /* block frida detection */
    if (path && (strstr(path, "frida") || strstr(path, "linjector"))) {
        errno = ENOENT;
        return -1;
    }
    open_fn real_open = (open_fn)tramp_open;
    return real_open(path, flags);
}

/* hook dlopen to intercept OVR Platform SDK loading */
typedef void* (*dlopen_fn)(const char *filename, int flag);
static dlopen_fn orig_dlopen = NULL;
static uint8_t tramp_dlopen[32] __attribute__((aligned(16)));
static int g_ovr_hooked = 0;

/* OVR Platform SDK function types */
typedef int (*ovr_msg_is_error_fn)(void *msg);
typedef void* (*ovr_entitlement_fn)(void);

static int fake_ovr_msg_is_error(void *msg) { return 0; /* never error */ }
static void* fake_ovr_entitlement(void) { return (void*)1; /* always entitled */ }

static void hook_ovr_platform(void *handle) {
    if (g_ovr_hooked || !handle) return;
    const char *ovr_fns[] = {
        "ovr_Message_IsError",
        "ovr_Http_IsError",
        "ovr_Error_GetMessage",
    };
    void *fn;
    fn = dlsym(handle, "ovr_Message_IsError");
    if (fn) { nm_patch_ret_int(fn, 0); LOG("[ovr] patched ovr_Message_IsError -> 0"); }
    fn = dlsym(handle, "ovr_Entitlement_GetIsViewerEntitled");
    if (fn) { LOG("[ovr] found entitlement check"); }
    fn = dlsym(handle, "ovr_User_GetLoggedInUser");
    if (fn) { LOG("[ovr] found user check"); }
    /* patch all error checks to return false */
    fn = dlsym(handle, "ovr_Http_IsError");
    if (fn) { nm_patch_ret_int(fn, 0); LOG("[ovr] patched ovr_Http_IsError -> 0"); }
    g_ovr_hooked = 1;
}

static void* hooked_dlopen(const char *filename, int flag) {
    dlopen_fn real = (dlopen_fn)tramp_dlopen;
    void *handle = real(filename, flag);
    if (filename && handle) {
        if (strstr(filename, "libovrplatformloader") || strstr(filename, "ovrplatform")) {
            LOG("[dlopen] intercepted OVR Platform: %s", filename);
            hook_ovr_platform(handle);
        }
    }
    return handle;
}

static void install_early_hooks(void) {
    LOG("[early] installing pre-init hooks...");

    /* hook __system_property_get */
    void *libc = dlopen("libc.so", RTLD_NOW);
    if (libc) {
        void *pg = dlsym(libc, "__system_property_get");
        if (pg) {
            uintptr_t tp = (uintptr_t)tramp_prop & ~0xFFFUL;
            mprotect((void*)tp, 0x2000, PROT_READ | PROT_WRITE | PROT_EXEC);
            if (nm_hook(pg, (void*)hooked_prop_get, tramp_prop) == 0) {
                orig_prop_get = (prop_get_fn)tramp_prop;
                LOG("[early] __system_property_get hooked");
            }
        }
        /* hook open */
        void *open_ptr = dlsym(libc, "open");
        if (open_ptr) {
            uintptr_t tp = (uintptr_t)tramp_open & ~0xFFFUL;
            mprotect((void*)tp, 0x2000, PROT_READ | PROT_WRITE | PROT_EXEC);
            if (nm_hook(open_ptr, (void*)hooked_open, tramp_open) == 0) {
                orig_open = (open_fn)tramp_open;
                LOG("[early] open() hooked for root hiding");
            }
        }
    }

    /* hook dlopen to catch OVR Platform SDK */
    void *dl = dlopen("libdl.so", RTLD_NOW);
    if (dl) {
        void *dlo = dlsym(dl, "dlopen");
        if (dlo) {
            uintptr_t tp = (uintptr_t)tramp_dlopen & ~0xFFFUL;
            mprotect((void*)tp, 0x2000, PROT_READ | PROT_WRITE | PROT_EXEC);
            if (nm_hook(dlo, (void*)hooked_dlopen, tramp_dlopen) == 0) {
                orig_dlopen = (dlopen_fn)tramp_dlopen;
                LOG("[early] dlopen() hooked for OVR intercept");
            }
        }
    }

    LOG("[early] pre-init hooks installed");
}

/* ==================================================================
 * LATE HOOKS - after IL2CPP loads, patch managed methods
 * ================================================================== */

static void ban_method_visitor(Il2CppClass *klass, const char *name, void *ptr, int argc, void *ctx) {
    if (!ptr) return;
    if (strcasestr(name, "ban") || strcasestr(name, "kick") ||
        strcasestr(name, "detect") || strcasestr(name, "cheat") ||
        strcasestr(name, "punish") || strcasestr(name, "suspend") ||
        strcasestr(name, "report") || strcasestr(name, "disconnect") ||
        strcasestr(name, "terminate") || strcasestr(name, "security")) {
        nm_patch_ret_void(ptr);
        int *count = (int*)ctx;
        (*count)++;
        LOG("[ban] blocked %s", name);
    }
    if ((strncasecmp(name, "Is", 2) == 0 || strncasecmp(name, "Get", 3) == 0 || strncasecmp(name, "Has", 3) == 0) &&
        (strcasestr(name, "Banned") || strcasestr(name, "Detected") ||
         strcasestr(name, "Cheating") || strcasestr(name, "Rooted") ||
         strcasestr(name, "Modified") || strcasestr(name, "Tamper"))) {
        nm_patch_ret_int(ptr, 0);
        int *count = (int*)ctx;
        (*count)++;
        LOG("[ban] forced false: %s", name);
    }
}

static void id_method_visitor(Il2CppClass *klass, const char *name, void *ptr, int argc, void *ctx) {
    if (!ptr) return;
    if ((strcasestr(name, "Get") || strcasestr(name, "get_")) &&
        (strcasestr(name, "DeviceId") || strcasestr(name, "UniqueId") ||
         strcasestr(name, "HardwareId") || strcasestr(name, "HWID") ||
         strcasestr(name, "Serial") || strcasestr(name, "Identifier") ||
         strcasestr(name, "MachineId"))) {
        nm_patch_ret_int(ptr, 0);
        int *count = (int*)ctx;
        (*count)++;
        LOG("[id] spoofed %s", name);
    }
}

static void val_method_visitor(Il2CppClass *klass, const char *name, void *ptr, int argc, void *ctx) {
    if (!ptr) return;
    if (strcasestr(name, "Validate") || strcasestr(name, "Verify") ||
        strcasestr(name, "Check") || strcasestr(name, "IsValid") ||
        strcasestr(name, "Authenticate") || strcasestr(name, "License")) {
        nm_patch_ret_int(ptr, 1);
        int *count = (int*)ctx;
        (*count)++;
        LOG("[val] bypassed %s", name);
    }
}

static void setup_unbanner(void) {
    LOG("=== UNBANNER SETUP ===");
    int blocked = 0, spoofed = 0, validated = 0;

    const char *ban_kw[] = {"Ban", "Kick", "Suspend", "AntiCheat", "CheatDetect",
        "Integrity", "TrustCheck", "SafetyNet", "DeviceCheck", "RootDetect",
        "TamperDetect", "Moderation", "Penalty", "Sanction", "Blacklist",
        "Diagnostics", "Shield", "Safety", "Security"};

    Il2CppDomain *domain = il2.domain_get();
    size_t acount = 0;
    Il2CppAssembly **asms = il2.domain_get_assemblies(domain, &acount);
    LOG("[ban] scanning %zu assemblies", acount);

    for (size_t a = 0; a < acount && a < 100; a++) {
        Il2CppImage *img = il2.assembly_get_image(asms[a]);
        if (!img) continue;
        uint32_t cc = il2.image_get_class_count(img);
        for (uint32_t c = 0; c < cc; c++) {
            Il2CppClass *kl = il2.image_get_class(img, c);
            if (!kl) continue;
            const char *cn = il2.class_get_name(kl);
            if (!cn) continue;
            for (int k = 0; k < 19; k++) {
                if (strcasestr(cn, ban_kw[k])) {
                    LOG("[ban] found class: %s", cn);
                    il2cpp_visit_methods(kl, ban_method_visitor, &blocked);
                    break;
                }
            }
        }
    }

    /* device ID classes */
    const char *id_kw[] = {"DeviceId", "UniqueId", "HardwareId", "HWID", "DeviceInfo",
        "MachineId", "SystemInfo", "DeviceIdentifier", "Platform", "OculusId"};
    for (size_t a = 0; a < acount && a < 100; a++) {
        Il2CppImage *img = il2.assembly_get_image(asms[a]);
        if (!img) continue;
        uint32_t cc = il2.image_get_class_count(img);
        for (uint32_t c = 0; c < cc; c++) {
            Il2CppClass *kl = il2.image_get_class(img, c);
            if (!kl) continue;
            const char *cn = il2.class_get_name(kl);
            if (!cn) continue;
            for (int k = 0; k < 10; k++) {
                if (strcasestr(cn, id_kw[k])) {
                    LOG("[id] found class: %s", cn);
                    il2cpp_visit_methods(kl, id_method_visitor, &spoofed);
                    break;
                }
            }
        }
    }

    /* Unity SystemInfo.deviceUniqueIdentifier */
    Il2CppClass *sysinfo = il2cpp_find_class("UnityEngine", "SystemInfo");
    if (sysinfo) {
        void *duid = il2cpp_find_method_ptr(sysinfo, "get_deviceUniqueIdentifier", 0);
        if (duid) { nm_patch_ret_int(duid, 0); spoofed++; LOG("[id] SystemInfo.deviceUniqueIdentifier patched"); }
    }

    /* validation classes */
    const char *val_kw[] = {"Validat", "Verif", "License", "DRM", "Ownership", "Entitlement"};
    for (size_t a = 0; a < acount && a < 100; a++) {
        Il2CppImage *img = il2.assembly_get_image(asms[a]);
        if (!img) continue;
        uint32_t cc = il2.image_get_class_count(img);
        for (uint32_t c = 0; c < cc; c++) {
            Il2CppClass *kl = il2.image_get_class(img, c);
            if (!kl) continue;
            const char *cn = il2.class_get_name(kl);
            if (!cn) continue;
            for (int k = 0; k < 6; k++) {
                if (strcasestr(cn, val_kw[k])) {
                    LOG("[val] found class: %s", cn);
                    il2cpp_visit_methods(kl, val_method_visitor, &validated);
                    break;
                }
            }
        }
    }

    /* block Application.Quit */
    Il2CppClass *app_class = il2cpp_find_class("UnityEngine", "Application");
    if (app_class) {
        void *quit = il2cpp_find_method_ptr(app_class, "Quit", 0);
        if (quit) { nm_patch_ret_void(quit); LOG("[ban] Application.Quit blocked"); }
        void *quit1 = il2cpp_find_method_ptr(app_class, "Quit", 1);
        if (quit1) { nm_patch_ret_void(quit1); LOG("[ban] Application.Quit(int) blocked"); }
    }

    LOG("=== UNBANNER DONE: %d blocked, %d spoofed, %d validated ===", blocked, spoofed, validated);
}

static void setup_gameplay_mods(void) {
    LOG("=== GAMEPLAY MODS SETUP ===");
    Il2CppDomain *domain = il2.domain_get();
    size_t acount = 0;
    Il2CppAssembly **asms = il2.domain_get_assemblies(domain, &acount);
    for (size_t a = 0; a < acount && a < 100; a++) {
        Il2CppImage *img = il2.assembly_get_image(asms[a]);
        if (!img) continue;
        uint32_t cc = il2.image_get_class_count(img);
        for (uint32_t c = 0; c < cc; c++) {
            Il2CppClass *kl = il2.image_get_class(img, c);
            if (!kl) continue;
            const char *cn = il2.class_get_name(kl);
            if (!cn) continue;
            if (strcmp(cn, "PlayerDataManager") == 0) { klass_playerdata = kl; LOG("[mod] found PlayerDataManager"); }
            if (strcasestr(cn, "PhotonNetwork") || strcasestr(cn, "NetworkManager")) { klass_photon = kl; LOG("[mod] found network: %s", cn); }
        }
    }
    g_mods_ready = 1;
    LOG("=== GAMEPLAY MODS READY ===");
}

/* ---- hooked eglSwapBuffers ---- */
static EGLBoolean hooked_swap(EGLDisplay dpy, EGLSurface surface) {
    if (!g_initialized) {
        EGLint w = 0, h = 0;
        eglQuerySurface(dpy, surface, EGL_WIDTH, &w);
        eglQuerySurface(dpy, surface, EGL_HEIGHT, &h);
        if (w > 0 && h > 0) {
            nm_imgui_init(w, h);
            g_initialized = 1;
            LOG("ImGui initialized %dx%d", w, h);
        }
    }
    if (g_initialized && g_menu_visible) {
        EGLint w = 0, h = 0;
        eglQuerySurface(dpy, surface, EGL_WIDTH, &w);
        eglQuerySurface(dpy, surface, EGL_HEIGHT, &h);
        nm_imgui_frame_begin(w, h);
        nm_imgui_frame_end();
    }
    eglSwapBuffers_fn orig = (eglSwapBuffers_fn)tramp_swap;
    return orig(dpy, surface);
}

/* ---- immediate IL2CPP setup (runs right after dlopen, no delays) ---- */
static void do_il2cpp_patches(void) {
    LOG("[patch] resolving IL2CPP API immediately...");

    if (il2cpp_api_resolve() != 0) {
        LOG("FATAL: IL2CPP API resolve failed");
        return;
    }
    LOG("[patch] IL2CPP API resolved");

    if (il2.thread_attach && il2.domain_get) {
        il2.thread_attach(il2.domain_get());
        LOG("[patch] thread attached");
    }

    /* UNBANNER FIRST (highest priority) */
    setup_unbanner();

    mod_enabled[9] = 1;
    mod_enabled[10] = 1;
    mod_enabled[11] = 1;
    mod_enabled[12] = 1;

    /* hook eglSwapBuffers for rendering */
    void *egl_lib = dlopen("libEGL.so", RTLD_NOW);
    if (egl_lib) {
        void *swap_fn = dlsym(egl_lib, "eglSwapBuffers");
        if (swap_fn) {
            uintptr_t tp = (uintptr_t)tramp_swap & ~0xFFFUL;
            mprotect((void*)tp, 0x2000, PROT_READ | PROT_WRITE | PROT_EXEC);
            if (nm_hook(swap_fn, (void*)hooked_swap, tramp_swap) == 0) {
                orig_swap = (eglSwapBuffers_fn)tramp_swap;
                LOG("[patch] eglSwapBuffers hooked");
            }
        }
    }

    setup_gameplay_mods();

    LOG("=== PAYLOAD READY - menu active ===");
    g_menu_visible = true;
    g_menu_visible_int = 1;
}

/* ---- watcher: wait for libil2cpp.so then patch ---- */
static void *il2cpp_patch_thread(void *arg) {
    LOG("[watcher] waiting for libil2cpp.so...");
    for (int i = 0; i < 120; i++) {
        usleep(500000);
        FILE *f = fopen("/proc/self/maps", "r");
        if (!f) continue;
        char line[512];
        int found = 0;
        while (fgets(line, sizeof(line), f)) {
            if (strstr(line, "libil2cpp.so")) { found = 1; break; }
        }
        fclose(f);
        if (found) {
            LOG("[watcher] libil2cpp.so found after %d.%ds", (i+1)/2, ((i+1)%2)*5);
            usleep(2000000);
            do_il2cpp_patches();
            return NULL;
        }
    }
    LOG("[watcher] timeout waiting for libil2cpp.so (60s)");
    return NULL;
}

/* ---- delayed re-scan thread ---- */
static void *rescan_thread(void *arg) {
    sleep(10);
    LOG("[rescan] re-scanning for late-loaded ban classes...");
    setup_unbanner();
    return NULL;
}

/* ---- library entry point (runs BEFORE game init when using LD_PRELOAD) ---- */
__attribute__((constructor))
static void nm_entry(void) {
    LOG("=== NM UG Payload v2.0 ===");
    LOG("=== Null Meridian Interactive ===");
    LOG("PID=%d UID=%d", getpid(), getuid());

    /* generate spoofed device IDs */
    generate_fake_ids();

    /* install early native hooks IMMEDIATELY (before Unity/IL2CPP init) */
    install_early_hooks();

    /* start watcher thread: wait for libil2cpp.so then patch */
    pthread_t t, t2;
    pthread_create(&t, NULL, il2cpp_patch_thread, NULL);
    pthread_detach(t);
    pthread_create(&t2, NULL, rescan_thread, NULL);
    pthread_detach(t2);

    LOG("[early] constructor done, game will start with spoofed IDs");
}
