/*
 * NM UG Payload - libnm_ug.so
 * Loaded into com.ContinuumXR.UG via nm_injector
 * Resolves IL2CPP, hooks methods, renders ImGui menu via eglSwapBuffers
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

#include "il2cpp.h"
#include "hook.h"

#define TAG "NMPayload"
#define LOG(...) __android_log_print(ANDROID_LOG_INFO, TAG, __VA_ARGS__)

/* ---- state ---- */
#include <stdbool.h>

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
static void *ptr_get_speed = NULL;
static void *ptr_get_jump = NULL;
static void *ptr_update = NULL;

/* ---- hook trampolines (32 bytes each, RWX) ---- */
static uint8_t tramp_swap[32] __attribute__((aligned(16)));
static uint8_t tramp_update[32] __attribute__((aligned(16)));

/* ---- original eglSwapBuffers ---- */
typedef EGLBoolean (*eglSwapBuffers_fn)(EGLDisplay, EGLSurface);
static eglSwapBuffers_fn orig_swap = NULL;

/* ---- ImGui forward declarations (implemented in imgui_bridge.cpp) ---- */
extern void nm_imgui_init(int width, int height);
extern void nm_imgui_frame_begin(int width, int height);
extern void nm_imgui_frame_end(void);
extern int nm_imgui_is_init(void);

/* ---- ban/AC class nop visitor ---- */
static void ban_method_visitor(Il2CppClass *klass, const char *name, void *ptr, int argc, void *ctx) {
    if (!ptr) return;
    const char *lname = name;
    /* check for ban/kick/detect methods */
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
    /* bool checks -> false */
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

/* ---- device ID spoof visitor ---- */
static void id_method_visitor(Il2CppClass *klass, const char *name, void *ptr, int argc, void *ctx) {
    if (!ptr) return;
    if ((strcasestr(name, "Get") || strcasestr(name, "get_")) &&
        (strcasestr(name, "DeviceId") || strcasestr(name, "UniqueId") ||
         strcasestr(name, "HardwareId") || strcasestr(name, "HWID") ||
         strcasestr(name, "Serial") || strcasestr(name, "Identifier") ||
         strcasestr(name, "MachineId"))) {
        /* return a spoofed IL2CPP string */
        if (il2.string_new) {
            /* patch to return our fake ID */
            /* for simplicity, nop the method so it returns null and the caller uses a fallback */
            nm_patch_ret_int(ptr, 0);
            int *count = (int*)ctx;
            (*count)++;
            LOG("[id] spoofed %s", name);
        }
    }
}

/* ---- validation bypass visitor ---- */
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
    int blocked = 0;

    /* scan for ban/AC classes */
    const char *ban_kw[] = {"Ban", "Kick", "Suspend", "AntiCheat", "CheatDetect",
        "Integrity", "TrustCheck", "SafetyNet", "DeviceCheck", "RootDetect",
        "TamperDetect", "Moderation", "Penalty", "Sanction", "Blacklist",
        "Diagnostics", "Shield", "Safety", "Security"};
    il2cpp_find_classes_matching(ban_kw, 19, (class_visitor_fn)NULL, NULL);

    /* scan all assemblies for ban methods */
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
            /* check class name for ban keywords */
            for (int k = 0; k < 19; k++) {
                if (strcasestr(cn, ban_kw[k])) {
                    LOG("[ban] found class: %s", cn);
                    il2cpp_visit_methods(kl, ban_method_visitor, &blocked);
                    break;
                }
            }
        }
    }

    /* scan for device ID classes */
    int spoofed = 0;
    const char *id_kw[] = {"DeviceId", "UniqueId", "HardwareId", "HWID", "DeviceInfo",
        "MachineId", "SystemInfo", "DeviceIdentifier"};
    for (size_t a = 0; a < acount && a < 100; a++) {
        Il2CppImage *img = il2.assembly_get_image(asms[a]);
        if (!img) continue;
        uint32_t cc = il2.image_get_class_count(img);
        for (uint32_t c = 0; c < cc; c++) {
            Il2CppClass *kl = il2.image_get_class(img, c);
            if (!kl) continue;
            const char *cn = il2.class_get_name(kl);
            if (!cn) continue;
            for (int k = 0; k < 8; k++) {
                if (strcasestr(cn, id_kw[k])) {
                    LOG("[id] found class: %s", cn);
                    il2cpp_visit_methods(kl, id_method_visitor, &spoofed);
                    break;
                }
            }
        }
    }

    /* spoof Unity SystemInfo.deviceUniqueIdentifier */
    Il2CppClass *sysinfo = il2cpp_find_class("UnityEngine", "SystemInfo");
    if (sysinfo) {
        void *duid = il2cpp_find_method_ptr(sysinfo, "get_deviceUniqueIdentifier", 0);
        if (duid) {
            /* patch to return null so game uses fallback or we intercept later */
            nm_patch_ret_int(duid, 0);
            spoofed++;
            LOG("[id] SystemInfo.deviceUniqueIdentifier spoofed");
        }
    }

    /* scan for validation classes */
    int validated = 0;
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

    /* block Application.Quit to prevent ban force-close */
    Il2CppClass *app_class = il2cpp_find_class("UnityEngine", "Application");
    if (app_class) {
        void *quit = il2cpp_find_method_ptr(app_class, "Quit", 0);
        if (quit) {
            nm_patch_ret_void(quit);
            LOG("[ban] Application.Quit blocked");
        }
        void *quit1 = il2cpp_find_method_ptr(app_class, "Quit", 1);
        if (quit1) {
            nm_patch_ret_void(quit1);
            LOG("[ban] Application.Quit(int) blocked");
        }
    }

    LOG("=== UNBANNER DONE: %d blocked, %d spoofed, %d validated ===", blocked, spoofed, validated);
}

static void setup_gameplay_mods(void) {
    LOG("=== GAMEPLAY MODS SETUP ===");

    /* find player-related classes */
    const char *player_kw[] = {"Player", "Character", "Locomotion", "Controller"};
    Il2CppDomain *domain = il2.domain_get();
    size_t acount = 0;
    Il2CppAssembly **asms = il2.domain_get_assemblies(domain, &acount);

    /* scan for player data and network classes */
    for (size_t a = 0; a < acount && a < 100; a++) {
        Il2CppImage *img = il2.assembly_get_image(asms[a]);
        if (!img) continue;
        uint32_t cc = il2.image_get_class_count(img);
        for (uint32_t c = 0; c < cc; c++) {
            Il2CppClass *kl = il2.image_get_class(img, c);
            if (!kl) continue;
            const char *cn = il2.class_get_name(kl);
            if (!cn) continue;
            if (strcmp(cn, "PlayerDataManager") == 0) {
                klass_playerdata = kl;
                LOG("[mod] found PlayerDataManager");
            }
            if (strcasestr(cn, "PhotonNetwork") || strcasestr(cn, "NetworkManager")) {
                klass_photon = kl;
                LOG("[mod] found network class: %s", cn);
            }
        }
    }

    g_mods_ready = 1;
    LOG("=== GAMEPLAY MODS READY ===");
}

/* ---- hooked eglSwapBuffers: renders ImGui overlay each frame ---- */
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

        /* draw our menu */
        /* (ImGui calls go here from imgui_bridge.cpp) */

        nm_imgui_frame_end();
    }

    /* call original */
    eglSwapBuffers_fn orig = (eglSwapBuffers_fn)tramp_swap;
    return orig(dpy, surface);
}

/* ---- main payload thread ---- */
static void *payload_thread(void *arg) {
    LOG("=== NM UG Payload v1.0.0 ===");
    LOG("=== Null Meridian Interactive ===");

    /* attach IL2CPP thread */
    sleep(2);

    if (il2cpp_api_resolve() != 0) {
        LOG("FATAL: IL2CPP API resolve failed");
        return NULL;
    }

    if (il2.thread_attach && il2.domain_get) {
        il2.thread_attach(il2.domain_get());
        LOG("IL2CPP thread attached");
    }

    /* hook eglSwapBuffers for rendering */
    void *egl_lib = dlopen("libEGL.so", RTLD_NOW);
    if (egl_lib) {
        void *swap_fn = dlsym(egl_lib, "eglSwapBuffers");
        if (swap_fn) {
            /* make trampoline executable */
            uintptr_t tp = (uintptr_t)tramp_swap & ~0xFFFUL;
            mprotect((void*)tp, 0x2000, PROT_READ | PROT_WRITE | PROT_EXEC);

            if (nm_hook(swap_fn, (void*)hooked_swap, tramp_swap) == 0) {
                orig_swap = (eglSwapBuffers_fn)tramp_swap;
                LOG("eglSwapBuffers hooked for ImGui rendering");
            }
        }
    }

    /* setup unbanner (FIRST PRIORITY) */
    setup_unbanner();

    /* enable unbanner mods by default */
    mod_enabled[9] = 1;  /* Unbanner (HWID Spoof) */
    mod_enabled[10] = 1; /* Anti-Cheat Bypass */
    mod_enabled[11] = 1; /* Server Auth Bypass */
    mod_enabled[12] = 1; /* Root Hide */

    /* setup gameplay mods */
    setup_gameplay_mods();

    LOG("=== PAYLOAD READY - press Y to toggle menu ===");
    g_menu_visible = 1;
    g_menu_visible_int = 1;

    return NULL;
}

/* ---- library entry point ---- */
__attribute__((constructor))
static void nm_entry(void) {
    LOG("libnm_ug.so loaded - starting payload thread");
    pthread_t t;
    pthread_create(&t, NULL, payload_thread, NULL);
    pthread_detach(t);
}
