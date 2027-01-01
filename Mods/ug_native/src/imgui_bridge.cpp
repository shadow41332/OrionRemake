/*
 * ImGui bridge for Android/Quest OpenGL ES 3.0
 * Renders the NM mod menu overlay via eglSwapBuffers hook
 */
#include "imgui/imgui.h"
#include "imgui/imgui_impl_opengl3.h"
#include <GLES3/gl3.h>
#include <android/log.h>
#include <time.h>

#define TAG "NMImGui"
#define LOG(...) __android_log_print(ANDROID_LOG_INFO, TAG, __VA_ARGS__)

/* mod state from payload.c */
extern "C" {
    extern bool g_menu_visible;
    extern int g_mods_ready;
    extern const char *mod_names[];
    extern bool mod_enabled[];
    extern float mod_speed;
    extern float mod_jump;
    extern float mod_arm_scale;
    extern float mod_fly_speed;
    #define MOD_COUNT 16
}

static bool s_init = false;
static int s_width = 0, s_height = 0;
static GLuint s_saved_fbo = 0;
static float s_time = 0.0f;

/* NM orange theme */
static void setup_theme() {
    ImGuiStyle &s = ImGui::GetStyle();
    s.WindowRounding = 8.0f;
    s.FrameRounding = 4.0f;
    s.GrabRounding = 4.0f;
    s.ScrollbarRounding = 4.0f;
    s.WindowPadding = ImVec2(12, 12);
    s.FramePadding = ImVec2(8, 4);
    s.ItemSpacing = ImVec2(8, 6);
    s.Alpha = 0.95f;

    ImVec4 *c = s.Colors;
    ImVec4 orange(1.0f, 0.4f, 0.0f, 1.0f);
    ImVec4 dark_orange(0.8f, 0.3f, 0.0f, 1.0f);
    ImVec4 bg(0.05f, 0.05f, 0.10f, 0.92f);
    ImVec4 dark_bg(0.03f, 0.03f, 0.07f, 1.0f);

    c[ImGuiCol_WindowBg] = bg;
    c[ImGuiCol_TitleBg] = dark_bg;
    c[ImGuiCol_TitleBgActive] = ImVec4(0.15f, 0.10f, 0.05f, 1.0f);
    c[ImGuiCol_Tab] = ImVec4(0.15f, 0.10f, 0.05f, 0.9f);
    c[ImGuiCol_TabHovered] = orange;
    c[ImGuiCol_TabActive] = dark_orange;
    c[ImGuiCol_Button] = ImVec4(0.20f, 0.15f, 0.08f, 1.0f);
    c[ImGuiCol_ButtonHovered] = orange;
    c[ImGuiCol_ButtonActive] = dark_orange;
    c[ImGuiCol_FrameBg] = ImVec4(0.10f, 0.08f, 0.05f, 1.0f);
    c[ImGuiCol_FrameBgHovered] = ImVec4(0.20f, 0.15f, 0.08f, 1.0f);
    c[ImGuiCol_FrameBgActive] = ImVec4(0.30f, 0.20f, 0.10f, 1.0f);
    c[ImGuiCol_CheckMark] = orange;
    c[ImGuiCol_SliderGrab] = orange;
    c[ImGuiCol_SliderGrabActive] = dark_orange;
    c[ImGuiCol_Header] = ImVec4(0.20f, 0.15f, 0.08f, 0.8f);
    c[ImGuiCol_HeaderHovered] = orange;
    c[ImGuiCol_HeaderActive] = dark_orange;
    c[ImGuiCol_Text] = ImVec4(1.0f, 0.95f, 0.9f, 1.0f);
    c[ImGuiCol_TextDisabled] = ImVec4(0.5f, 0.45f, 0.4f, 1.0f);
    c[ImGuiCol_Separator] = ImVec4(0.3f, 0.2f, 0.1f, 0.5f);
    c[ImGuiCol_ScrollbarBg] = dark_bg;
    c[ImGuiCol_ScrollbarGrab] = ImVec4(0.3f, 0.2f, 0.1f, 1.0f);
    c[ImGuiCol_ScrollbarGrabHovered] = orange;
    c[ImGuiCol_ScrollbarGrabActive] = dark_orange;
}

extern "C" void nm_imgui_init(int width, int height) {
    if (s_init) return;

    IMGUI_CHECKVERSION();
    ImGui::CreateContext();
    ImGuiIO &io = ImGui::GetIO();
    io.DisplaySize = ImVec2((float)width, (float)height);
    io.DeltaTime = 1.0f / 72.0f; /* Quest runs at 72Hz */
    io.IniFilename = NULL;

    /* scale font for VR readability */
    io.FontGlobalScale = 2.0f;

    ImGui_ImplOpenGL3_Init("#version 300 es");
    setup_theme();

    s_width = width;
    s_height = height;
    s_init = true;
    LOG("ImGui initialized %dx%d", width, height);
}

extern "C" int nm_imgui_is_init(void) {
    return s_init ? 1 : 0;
}

extern "C" void nm_imgui_frame_begin(int width, int height) {
    if (!s_init) return;

    /* save GL state */
    glGetIntegerv(GL_FRAMEBUFFER_BINDING, (GLint*)&s_saved_fbo);

    ImGuiIO &io = ImGui::GetIO();
    io.DisplaySize = ImVec2((float)width, (float)height);

    struct timespec ts;
    clock_gettime(CLOCK_MONOTONIC, &ts);
    float now = (float)ts.tv_sec + (float)ts.tv_nsec / 1e9f;
    io.DeltaTime = (s_time > 0) ? (now - s_time) : (1.0f / 72.0f);
    if (io.DeltaTime <= 0) io.DeltaTime = 1.0f / 72.0f;
    s_time = now;

    ImGui_ImplOpenGL3_NewFrame();
    ImGui::NewFrame();

    /* ---- DRAW THE MENU ---- */
    ImGui::SetNextWindowPos(ImVec2(20, 20), ImGuiCond_FirstUseEver);
    ImGui::SetNextWindowSize(ImVec2(500, 700), ImGuiCond_FirstUseEver);

    if (ImGui::Begin("Jollys Loader - UG", &g_menu_visible,
            ImGuiWindowFlags_NoCollapse)) {

        ImGui::TextColored(ImVec4(1.0f, 0.4f, 0.0f, 1.0f), "Null Meridian Interactive");
        ImGui::TextDisabled("UG Unbanner + Mods v1.0.0");
        ImGui::Separator();

        if (ImGui::BeginTabBar("ModTabs")) {
            /* ---- UNBANNER TAB ---- */
            if (ImGui::BeginTabItem("Unbanner")) {
                ImGui::TextColored(ImVec4(0.0f, 1.0f, 0.0f, 1.0f), "* Active on load *");
                ImGui::Spacing();
                ImGui::Checkbox("HWID Spoof", &mod_enabled[9]);
                ImGui::Checkbox("Anti-Cheat Bypass", &mod_enabled[10]);
                ImGui::Checkbox("Server Auth Bypass", &mod_enabled[11]);
                ImGui::Checkbox("Root Hide", &mod_enabled[12]);
                ImGui::Spacing();
                ImGui::TextDisabled("Ban methods blocked at load.");
                ImGui::TextDisabled("Device ID spoofed before auth.");
                ImGui::EndTabItem();
            }

            /* ---- MOVEMENT TAB ---- */
            if (ImGui::BeginTabItem("Movement")) {
                ImGui::Checkbox("Speed Boost", &mod_enabled[0]);
                if (mod_enabled[0]) {
                    ImGui::SliderFloat("Speed", &mod_speed, 1.0f, 10.0f, "%.1fx");
                }
                ImGui::Checkbox("Super Jump", &mod_enabled[1]);
                if (mod_enabled[1]) {
                    ImGui::SliderFloat("Jump", &mod_jump, 1.0f, 10.0f, "%.1fx");
                }
                ImGui::Checkbox("Long Arms", &mod_enabled[2]);
                if (mod_enabled[2]) {
                    ImGui::SliderFloat("Arm Scale", &mod_arm_scale, 1.0f, 5.0f, "%.1fx");
                }
                ImGui::Checkbox("Fly Mode", &mod_enabled[3]);
                if (mod_enabled[3]) {
                    ImGui::SliderFloat("Fly Speed", &mod_fly_speed, 1.0f, 20.0f, "%.1f");
                }
                ImGui::Checkbox("No Clip", &mod_enabled[5]);
                ImGui::Checkbox("Low Gravity", &mod_enabled[6]);
                ImGui::EndTabItem();
            }

            /* ---- COMBAT TAB ---- */
            if (ImGui::BeginTabItem("Combat")) {
                ImGui::Checkbox("God Mode", &mod_enabled[4]);
                ImGui::TextDisabled("Blocks damage methods");
                ImGui::EndTabItem();
            }

            /* ---- VISUALS TAB ---- */
            if (ImGui::BeginTabItem("Visuals")) {
                ImGui::Checkbox("Fullbright", &mod_enabled[7]);
                ImGui::Checkbox("ESP Players", &mod_enabled[8]);
                ImGui::EndTabItem();
            }

            /* ---- PETS TAB ---- */
            if (ImGui::BeginTabItem("Pets")) {
                ImGui::Checkbox("Spawn Random Pet", &mod_enabled[13]);
                ImGui::Checkbox("All Pets Unlocked", &mod_enabled[14]);
                ImGui::TextDisabled("Pet spawning via PlayerDataManager");
                ImGui::EndTabItem();
            }

            /* ---- SERVER TAB ---- */
            if (ImGui::BeginTabItem("Server")) {
                ImGui::Checkbox("Infinite Resources", &mod_enabled[15]);
                ImGui::Spacing();
                if (ImGui::Button("Leave Room")) {
                    /* TODO: call PhotonNetwork.LeaveRoom */
                }
                if (ImGui::Button("Disconnect")) {
                    /* TODO: call PhotonNetwork.Disconnect */
                }
                ImGui::EndTabItem();
            }

            /* ---- SETTINGS TAB ---- */
            if (ImGui::BeginTabItem("Settings")) {
                if (ImGui::Button("Panic: All Mods Off")) {
                    for (int i = 0; i < MOD_COUNT; i++) {
                        if (i < 9) mod_enabled[i] = 0; /* keep unbanner on */
                    }
                }
                ImGui::Spacing();
                ImGui::TextDisabled("Null Meridian Interactive");
                ImGui::TextDisabled("discord.gg/F9hGKcV5e");
                ImGui::EndTabItem();
            }

            ImGui::EndTabBar();
        }
    }
    ImGui::End();
}

extern "C" void nm_imgui_frame_end(void) {
    if (!s_init) return;

    ImGui::Render();

    /* save and set viewport */
    GLint vp[4];
    glGetIntegerv(GL_VIEWPORT, vp);
    glViewport(0, 0, s_width, s_height);

    /* disable depth test for overlay */
    GLboolean depth_was = glIsEnabled(GL_DEPTH_TEST);
    glDisable(GL_DEPTH_TEST);

    /* enable blending */
    GLboolean blend_was = glIsEnabled(GL_BLEND);
    glEnable(GL_BLEND);
    glBlendFunc(GL_SRC_ALPHA, GL_ONE_MINUS_SRC_ALPHA);

    ImGui_ImplOpenGL3_RenderDrawData(ImGui::GetDrawData());

    /* restore state */
    if (depth_was) glEnable(GL_DEPTH_TEST);
    if (!blend_was) glDisable(GL_BLEND);
    glViewport(vp[0], vp[1], vp[2], vp[3]);
    glBindFramebuffer(GL_FRAMEBUFFER, s_saved_fbo);
}
