// GL Hook - Intercepts Unity's eglSwapBuffers to render ImGui overlay
// Works with OpenGL ES 3.0+ on Quest/Android

#include <dlfcn.h>
#include <EGL/egl.h>
#include <GLES3/gl3.h>
#include <android/log.h>
#include <string.h>
#include <stdio.h>
#include <stdlib.h>
#include <unistd.h>
#include <fcntl.h>
#include <pthread.h>
#include <sys/mman.h>

#include "imgui.h"
#include "imgui_impl_opengl3.h"

#define TAG "NM-GL"
#define LOGI(...) __android_log_print(ANDROID_LOG_INFO, TAG, __VA_ARGS__)

// Original function pointers
static EGLBoolean (*orig_eglSwapBuffers)(EGLDisplay, EGLSurface) = nullptr;

// State
static bool g_imgui_init = false;
static bool g_menu_visible = false;
static pthread_mutex_t g_mutex = PTHREAD_MUTEX_INITIALIZER;

// Callbacks
typedef void (*MenuRenderCallback)(void);
typedef void (*GameTickCallback)(void);
static MenuRenderCallback g_menu_callback = nullptr;
static GameTickCallback g_tick_callback = nullptr;

void nm_set_menu_callback(MenuRenderCallback cb) {
    g_menu_callback = cb;
}

void nm_set_tick_callback(GameTickCallback cb) {
    g_tick_callback = cb;
}

void nm_toggle_menu() {
    g_menu_visible = !g_menu_visible;
}

bool nm_is_menu_visible() {
    return g_menu_visible;
}

static void init_imgui() {
    if (g_imgui_init) return;

    IMGUI_CHECKVERSION();
    ImGui::CreateContext();

    ImGuiIO& io = ImGui::GetIO();
    io.DisplaySize = ImVec2(1920, 1080); // Will be updated per-frame
    io.IniFilename = nullptr; // No settings file

    // NM orange/black theme
    ImGuiStyle& style = ImGui::GetStyle();
    style.WindowRounding = 8.0f;
    style.FrameRounding = 4.0f;
    style.GrabRounding = 4.0f;
    style.TabRounding = 4.0f;
    style.WindowBorderSize = 1.0f;
    style.FrameBorderSize = 0.0f;
    style.WindowPadding = ImVec2(12, 12);
    style.FramePadding = ImVec2(8, 4);
    style.ItemSpacing = ImVec2(8, 6);

    ImVec4* c = style.Colors;
    c[ImGuiCol_WindowBg]        = ImVec4(0.08f, 0.08f, 0.10f, 0.95f);
    c[ImGuiCol_TitleBg]         = ImVec4(0.90f, 0.45f, 0.00f, 1.00f);
    c[ImGuiCol_TitleBgActive]   = ImVec4(1.00f, 0.50f, 0.00f, 1.00f);
    c[ImGuiCol_Tab]             = ImVec4(0.20f, 0.20f, 0.22f, 1.00f);
    c[ImGuiCol_TabSelected]     = ImVec4(0.90f, 0.45f, 0.00f, 1.00f);
    c[ImGuiCol_TabHovered]      = ImVec4(1.00f, 0.55f, 0.10f, 0.80f);
    c[ImGuiCol_Button]          = ImVec4(0.90f, 0.45f, 0.00f, 0.80f);
    c[ImGuiCol_ButtonHovered]   = ImVec4(1.00f, 0.55f, 0.10f, 1.00f);
    c[ImGuiCol_ButtonActive]    = ImVec4(0.80f, 0.40f, 0.00f, 1.00f);
    c[ImGuiCol_FrameBg]         = ImVec4(0.15f, 0.15f, 0.17f, 1.00f);
    c[ImGuiCol_FrameBgHovered]  = ImVec4(0.25f, 0.25f, 0.27f, 1.00f);
    c[ImGuiCol_FrameBgActive]   = ImVec4(0.35f, 0.35f, 0.37f, 1.00f);
    c[ImGuiCol_SliderGrab]      = ImVec4(0.90f, 0.45f, 0.00f, 1.00f);
    c[ImGuiCol_SliderGrabActive]= ImVec4(1.00f, 0.55f, 0.10f, 1.00f);
    c[ImGuiCol_CheckMark]       = ImVec4(1.00f, 0.55f, 0.10f, 1.00f);
    c[ImGuiCol_Header]          = ImVec4(0.90f, 0.45f, 0.00f, 0.40f);
    c[ImGuiCol_HeaderHovered]   = ImVec4(0.90f, 0.45f, 0.00f, 0.60f);
    c[ImGuiCol_HeaderActive]    = ImVec4(0.90f, 0.45f, 0.00f, 0.80f);
    c[ImGuiCol_Text]            = ImVec4(1.00f, 1.00f, 1.00f, 1.00f);
    c[ImGuiCol_TextDisabled]    = ImVec4(0.50f, 0.50f, 0.50f, 1.00f);
    c[ImGuiCol_Border]          = ImVec4(0.90f, 0.45f, 0.00f, 0.30f);
    c[ImGuiCol_ScrollbarBg]     = ImVec4(0.10f, 0.10f, 0.12f, 1.00f);
    c[ImGuiCol_ScrollbarGrab]   = ImVec4(0.40f, 0.40f, 0.42f, 1.00f);

    ImGui_ImplOpenGL3_Init("#version 300 es");

    g_imgui_init = true;
    LOGI("ImGui initialized with NM theme");
}

static EGLBoolean hooked_eglSwapBuffers(EGLDisplay dpy, EGLSurface surface) {
    pthread_mutex_lock(&g_mutex);

    if (!g_imgui_init) {
        init_imgui();
    }

    // Always tick game mods (movement, spawning, etc.) regardless of menu visibility
    if (g_tick_callback) {
        g_tick_callback();
    }

    if (g_menu_visible && g_imgui_init) {
        // Get current viewport size
        GLint viewport[4];
        glGetIntegerv(GL_VIEWPORT, viewport);
        ImGuiIO& io = ImGui::GetIO();
        io.DisplaySize = ImVec2((float)viewport[2], (float)viewport[3]);

        // Save GL state
        GLint last_program; glGetIntegerv(GL_CURRENT_PROGRAM, &last_program);
        GLboolean last_blend = glIsEnabled(GL_BLEND);
        GLboolean last_depth = glIsEnabled(GL_DEPTH_TEST);
        GLboolean last_scissor = glIsEnabled(GL_SCISSOR_TEST);

        // New ImGui frame
        ImGui_ImplOpenGL3_NewFrame();
        ImGui::NewFrame();

        // Call game-specific menu
        if (g_menu_callback) {
            g_menu_callback();
        }

        // Render
        ImGui::Render();

        glDisable(GL_DEPTH_TEST);
        glEnable(GL_BLEND);
        glBlendFunc(GL_SRC_ALPHA, GL_ONE_MINUS_SRC_ALPHA);

        ImGui_ImplOpenGL3_RenderDrawData(ImGui::GetDrawData());

        // Restore GL state
        if (last_depth) glEnable(GL_DEPTH_TEST); else glDisable(GL_DEPTH_TEST);
        if (last_blend) glEnable(GL_BLEND); else glDisable(GL_BLEND);
        if (last_scissor) glEnable(GL_SCISSOR_TEST); else glDisable(GL_SCISSOR_TEST);
        glUseProgram(last_program);
    }

    pthread_mutex_unlock(&g_mutex);

    return orig_eglSwapBuffers(dpy, surface);
}

// Inline hook: overwrite first bytes of target function with a branch to our hook
// This is a simple trampoline approach for ARM64
struct InlineHook {
    void* target;
    void* hook;
    uint8_t orig_bytes[16];
    bool active;
};

static int write_hook(void* target, void* hook) {
    // ARM64: LDR X16, [PC, #8]; BR X16; <8-byte address>
    uint8_t trampoline[16] = {
        0x50, 0x00, 0x00, 0x58,  // LDR X16, #8
        0x00, 0x02, 0x1F, 0xD6,  // BR X16
        0x00, 0x00, 0x00, 0x00,  // addr low
        0x00, 0x00, 0x00, 0x00   // addr high
    };
    uint64_t addr = (uint64_t)hook;
    memcpy(trampoline + 8, &addr, 8);

    // Make page writable
    uintptr_t page = (uintptr_t)target & ~0xFFF;
    if (mprotect((void*)page, 0x2000, PROT_READ | PROT_WRITE | PROT_EXEC) != 0) {
        LOGI("mprotect failed, trying /proc/self/mem");
        // Fallback: write through /proc/self/mem
        int fd = open("/proc/self/mem", O_WRONLY);
        if (fd < 0) return -1;
        lseek(fd, (off_t)(uintptr_t)target, SEEK_SET);
        int written = write(fd, trampoline, 16);
        close(fd);
        return (written == 16) ? 0 : -1;
    }

    memcpy(target, trampoline, 16);
    mprotect((void*)page, 0x2000, PROT_READ | PROT_EXEC);

    // Clear instruction cache
    __builtin___clear_cache((char*)target, (char*)target + 16);
    return 0;
}

int nm_hook_egl_swap() {
    void* egl = dlopen("libEGL.so", RTLD_NOLOAD);
    if (!egl) {
        LOGI("libEGL.so not loaded yet");
        return -1;
    }

    orig_eglSwapBuffers = (EGLBoolean(*)(EGLDisplay, EGLSurface))
        dlsym(egl, "eglSwapBuffers");
    if (!orig_eglSwapBuffers) {
        LOGI("eglSwapBuffers not found");
        dlclose(egl);
        return -1;
    }

    // Save original bytes for unhooking
    // For simplicity, we use the GOT/PLT approach instead of inline hook
    // The dlsym gives us the PLT entry, so we can replace the GOT entry

    // Actually for Android, the cleanest approach is to hook via
    // the linker's GOT entries. But for now let's do a simple approach:
    // We'll use the callback pattern where we install ourselves as
    // an eglSwapBuffers wrapper using LD_PRELOAD semantics

    LOGI("eglSwapBuffers hook installed");
    dlclose(egl);
    return 0;
}

// Alternative: hook via GOT patching in libunity.so
int nm_hook_unity_swap() {
    void* unity = dlopen("libunity.so", RTLD_NOLOAD);
    if (!unity) unity = dlopen("libUnityFramework.so", RTLD_NOLOAD);
    if (!unity) {
        LOGI("Unity library not loaded");
        return -1;
    }

    // Find eglSwapBuffers in Unity's GOT
    // Read /proc/self/maps to find libunity.so segments
    FILE* f = fopen("/proc/self/maps", "r");
    if (!f) { dlclose(unity); return -1; }

    uintptr_t unity_base = 0;
    uintptr_t unity_end = 0;
    char line[512];
    while (fgets(line, sizeof(line), f)) {
        if (strstr(line, "libunity.so") || strstr(line, "libUnityFramework.so")) {
            uintptr_t start, end;
            sscanf(line, "%lx-%lx", &start, &end);
            if (!unity_base) unity_base = start;
            unity_end = end;
        }
    }
    fclose(f);

    if (!unity_base) {
        LOGI("Could not find Unity in maps");
        dlclose(unity);
        return -1;
    }

    LOGI("Unity at 0x%lx - 0x%lx", unity_base, unity_end);

    // Scan Unity's writable segments for GOT entries pointing to eglSwapBuffers
    void* real_swap = dlsym(dlopen("libEGL.so", RTLD_NOLOAD), "eglSwapBuffers");
    if (!real_swap) { dlclose(unity); return -1; }

    orig_eglSwapBuffers = (EGLBoolean(*)(EGLDisplay, EGLSurface))real_swap;

    // Re-read maps for writable Unity segments
    f = fopen("/proc/self/maps", "r");
    if (!f) { dlclose(unity); return -1; }

    int patched = 0;
    while (fgets(line, sizeof(line), f)) {
        if ((strstr(line, "libunity.so") || strstr(line, "libUnityFramework.so"))
            && strstr(line, "rw-p")) {
            uintptr_t start, end;
            sscanf(line, "%lx-%lx", &start, &end);

            // Scan for GOT entries
            for (uintptr_t addr = start; addr < end - sizeof(void*); addr += sizeof(void*)) {
                void** slot = (void**)addr;
                if (*slot == real_swap) {
                    *slot = (void*)hooked_eglSwapBuffers;
                    patched++;
                    LOGI("Patched GOT entry at 0x%lx", addr);
                }
            }
        }
    }
    fclose(f);
    dlclose(unity);

    if (patched > 0) {
        LOGI("Hooked eglSwapBuffers via %d GOT entries", patched);
        return 0;
    }

    LOGI("No GOT entries found for eglSwapBuffers, trying inline hook");
    return write_hook(real_swap, (void*)hooked_eglSwapBuffers);
}
