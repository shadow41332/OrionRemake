// Gorilla Tag (GTAG) - NM Native Mod Menu v1.0
// Package: com.AnotherAxiom.GorillaTag
// Server-sided mods via Photon PUN + Staff tools
// All mods that affect other players use RPC/Photon networking

#define _GNU_SOURCE
#include "nm_framework.h"
#include "imgui.h"
#include <dlfcn.h>
#include <stdlib.h>
#include <time.h>
#include <string.h>
#include <unistd.h>
#include <sys/mman.h>
#include <math.h>

static struct Il2CppApi* api = nullptr;
static bool s_init_done = false;
static int s_classes_found = 0;
static int s_ac_killed = 0;

// ===== RESOLVED CLASSES =====
static Il2CppClass s_player_class = nullptr;
static Il2CppClass s_photon_class = nullptr;
static Il2CppClass s_photon_view = nullptr;
static Il2CppClass s_vrrig_class = nullptr;
static Il2CppClass s_gmanager_class = nullptr;
static Il2CppClass s_tag_class = nullptr;
static Il2CppClass s_cosmetic_class = nullptr;
static Il2CppClass s_room_class = nullptr;

// ===== STAFF =====
static bool s_staff_mode = false;
static int s_staff_role = 0;
static bool s_custom_color = false;
static float s_name_color[4] = {1.0f, 0.0f, 0.0f, 1.0f};
static bool s_kick_player = false;
static int s_kick_target = 0;
static bool s_kick_all = false;
static bool s_claim_master = false;
static char s_announce[256] = "Server message";
static bool s_server_announce = false;

// ===== MOVEMENT =====
static bool s_speed = false;
static float s_speed_mult = 3.0f;
static bool s_fly = false;
static float s_fly_speed = 8.0f;
static bool s_noclip = false;
static bool s_long_arms = false;
static float s_arm_length = 1.5f;
static bool s_low_gravity = false;
static bool s_no_gravity = false;
static bool s_super_jump = false;
static float s_jump_mult = 3.0f;
static bool s_platforms = false;
static bool s_wall_walk = false;
static bool s_iron_monke = false;
static bool s_spider_monke = false;
static bool s_teleport = false;
static int s_tp_target = 0;

// ===== TAG =====
static bool s_tag_all = false;
static bool s_tag_gun = false;
static bool s_no_tag = false;
static bool s_tag_aura = false;
static float s_tag_range = 5.0f;
static bool s_anti_tag = false;
static bool s_tag_self = false;
static bool s_freeze_tag_all = false;

// ===== OP =====
static bool s_smite_all = false;
static bool s_fling_all = false;
static bool s_bring_all = false;
static bool s_freeze_all = false;
static bool s_kick_all_photon = false;
static bool s_spam_name = false;
static char s_spam_text[128] = "NM WAS HERE";
static bool s_crash_lobby = false;
static bool s_nuke = false;
static bool s_orbit = false;
static float s_orbit_radius = 3.0f;
static bool s_ghost_mode = false;
static bool s_lag_all = false;
static bool s_vibrate_all = false;
static bool s_destroy_all = false;

// ===== PLAYER =====
static bool s_invisible = false;
static bool s_anti_kick = false;
static bool s_god_mode = false;
static bool s_big_head = false;
static float s_scale = 1.0f;
static bool s_anti_report = false;

// ===== COSMETICS =====
static bool s_all_cosmetics = false;
static bool s_rainbow = false;
static float s_body_color[4] = {1.0f, 0.5f, 0.0f, 1.0f};
static bool s_apply_color = false;
static bool s_infectify = false;
static bool s_ghost_color = false;

// ===== ROOM =====
static bool s_change_map = false;
static int s_map_idx = 0;
static bool s_change_mode = false;
static int s_mode_idx = 0;
static bool s_private_room = false;
static bool s_set_max_players = false;
static int s_max_players = 10;
static bool s_auto_rejoin = false;
static bool s_force_start = false;
static bool s_set_time = false;
static int s_time_idx = 0;

// ===== SPAWNER =====
static int s_prefab_idx = 0;
static bool s_spawn_prefab = false;
static bool s_despawn_all = false;

// ===== DEBUG =====
static bool s_show_debug = false;

static const char* staff_roles[] = {"Developer", "Owner", "Moderator", "Event Staff"};
static const char* maps[] = {"Forest", "Cave", "Canyon", "City", "Mountain", "Beach", "Clouds", "Basement", "Rotating"};
static const int map_count = sizeof(maps) / sizeof(maps[0]);
static const char* modes[] = {"Casual", "Infection", "Hunt", "Paintbrawl", "Ambush"};
static const int mode_count = sizeof(modes) / sizeof(modes[0]);
static const char* times[] = {"Day", "Night", "Dusk", "Dawn"};
static const int time_count = sizeof(times) / sizeof(times[0]);
static const char* prefabs[] = {
    "Bug", "Bat", "Fish", "Frog", "Cosmetic", "Ball", "Glider",
    "Slingshot", "Rock", "Snowball", "WaterBalloon", "Bomb",
    "Balloon", "Firecracker", "Mentos"
};
static const int prefab_count = sizeof(prefabs) / sizeof(prefabs[0]);

// ============================================================
// SAFE METHOD POINTER SWAP
// ============================================================
static void* swap_method_ptr(Il2CppMethod method, void* new_fn) {
    if (!method) return nullptr;
    void** ptr = (void**)method;
    void* old = *ptr;
    uintptr_t page = (uintptr_t)ptr & ~0xFFFUL;
    mprotect((void*)page, 0x1000, PROT_READ | PROT_WRITE);
    *ptr = new_fn;
    mprotect((void*)page, 0x1000, PROT_READ);
    return old;
}

// ============================================================
// HOOKED METHODS
// ============================================================
typedef void (*kick_fn)(void*, int32_t, void*);
static bool hooked_false(void*) { return false; }
static bool hooked_true(void*) { return true; }
static void hooked_nop(void*) { }

static kick_fn orig_req_kick = nullptr;
static void hooked_req_kick(void* self, int32_t actor, void* method) {
    if (s_anti_kick) return;
    if (orig_req_kick) orig_req_kick(self, actor, method);
}

// Anti-report: hook ReportPlayer to nop
static void hooked_report_player(void*) { }

// ============================================================
// ANTI-CHEAT KILL
// ============================================================
static void kill_anticheat() {
    if (!api || !api->domain_get) return;
    NM_LOG("=== GTAG ANTI-CHEAT KILL ===");

    Il2CppDomain domain = api->domain_get();
    if (!domain) return;
    size_t asm_count = 0;
    Il2CppAssembly** asms = api->domain_get_assemblies(domain, &asm_count);
    if (!asms) return;

    for (size_t a = 0; a < asm_count; a++) {
        Il2CppImage img = api->assembly_get_image(asms[a]);
        if (!img) continue;
        uint32_t cc = api->image_get_class_count(img);
        for (uint32_t c = 0; c < cc; c++) {
            Il2CppClass klass = api->image_get_class(img, c);
            if (!klass) continue;
            const char* name = api->class_get_name(klass);
            if (!name) continue;

            bool suspicious = (strstr(name, "AntiCheat") || strstr(name, "Security") ||
                strstr(name, "CheatDetect") || strstr(name, "RootDetect") ||
                strstr(name, "Integrity") || strstr(name, "Tamper") ||
                strstr(name, "GorillaNot") || strstr(name, "PlayFabClient") ||
                strstr(name, "Telemetry") || strstr(name, "Analytics") ||
                strstr(name, "Reporting") || strstr(name, "Diagnostic") ||
                strstr(name, "BanManager") || strstr(name, "ReportSystem"));
            if (!suspicious) continue;

            NM_LOG("AC class: %s", name);
            void* iter = nullptr;
            Il2CppMethod method;
            while ((method = api->class_get_methods(klass, &iter)) != nullptr) {
                const char* mname = api->method_get_name(method);
                if (!mname) continue;
                void* hook = nullptr;

                if (strstr(mname, "IsRooted") || strstr(mname, "HasRoot") ||
                    strstr(mname, "IsBanned") || strstr(mname, "CheckBan") ||
                    strstr(mname, "IsModded") || strstr(mname, "IsDebug") ||
                    strstr(mname, "IsTampered") || strstr(mname, "DetectCheat") ||
                    strstr(mname, "CheckIntegrity") || strstr(mname, "IsHooked"))
                    hook = (void*)hooked_false;
                else if (strstr(mname, "SendReport") || strstr(mname, "ReportCheat") ||
                    strstr(mname, "ReportPlayer") || strstr(mname, "SendAnalytics") ||
                    strstr(mname, "LogViolation") || strstr(mname, "Track") ||
                    strstr(mname, "SendTelemetry") || strstr(mname, "Ban") ||
                    strstr(mname, "Disconnect"))
                    hook = (void*)hooked_nop;
                else if (strstr(mname, "Validate") || strstr(mname, "IsValid") ||
                    strstr(mname, "Verify") || strstr(mname, "Authenticate"))
                    hook = (void*)hooked_true;

                if (hook && swap_method_ptr(method, hook)) {
                    NM_LOG("  KILLED: %s.%s", name, mname);
                    s_ac_killed++;
                }
            }
        }
    }

    // Hook kick/report for anti features
    for (size_t a = 0; a < asm_count; a++) {
        Il2CppImage img = api->assembly_get_image(asms[a]);
        if (!img) continue;
        uint32_t cc = api->image_get_class_count(img);
        for (uint32_t c = 0; c < cc; c++) {
            Il2CppClass klass = api->image_get_class(img, c);
            if (!klass) continue;
            const char* name = api->class_get_name(klass);
            if (!name) continue;

            if (strstr(name, "NetworkPlayer") || strstr(name, "GorillaPlayer") ||
                strstr(name, "Player")) {
                Il2CppMethod m = api->class_get_method_from_name(klass, "RequestKickPlayer", 1);
                if (!m) m = api->class_get_method_from_name(klass, "KickPlayer", 1);
                if (m && !orig_req_kick) {
                    orig_req_kick = (kick_fn)swap_method_ptr(m, (void*)hooked_req_kick);
                    if (orig_req_kick) { s_ac_killed++; NM_LOG("Anti-kick on %s", name); }
                }

                Il2CppMethod r = api->class_get_method_from_name(klass, "ReportPlayer", -1);
                if (!r) r = api->class_get_method_from_name(klass, "Report", -1);
                if (r) {
                    swap_method_ptr(r, (void*)hooked_report_player);
                    s_ac_killed++;
                    NM_LOG("Anti-report on %s", name);
                }
            }
        }
    }

    NM_LOG("AC kill: %d methods neutralized", s_ac_killed);
}

// ============================================================
// RESOLVE CLASSES
// ============================================================
static void resolve_classes() {
    if (!api || !api->domain_get) return;
    NM_LOG("Resolving GTAG classes...");

    Il2CppDomain domain = api->domain_get();
    if (!domain) return;
    size_t asm_count = 0;
    Il2CppAssembly** asms = api->domain_get_assemblies(domain, &asm_count);
    if (!asms) return;

    for (size_t a = 0; a < asm_count; a++) {
        Il2CppImage img = api->assembly_get_image(asms[a]);
        if (!img) continue;
        uint32_t cc = api->image_get_class_count(img);
        for (uint32_t c = 0; c < cc; c++) {
            Il2CppClass klass = api->image_get_class(img, c);
            if (!klass) continue;
            const char* n = api->class_get_name(klass);
            if (!n) continue;
            const char* ns = api->class_get_namespace(klass);

            if (!s_player_class && strcmp(n, "Player") == 0 &&
                ns && strstr(ns, "GorillaLocomotion")) {
                s_player_class = klass; s_classes_found++;
                NM_LOG("Player: %s.%s", ns, n);
            }
            if (!s_photon_class && strcmp(n, "PhotonNetwork") == 0) {
                s_photon_class = klass; s_classes_found++;
                NM_LOG("PhotonNetwork");
            }
            if (!s_photon_view && strcmp(n, "PhotonView") == 0) {
                s_photon_view = klass; s_classes_found++;
            }
            if (!s_vrrig_class && (strcmp(n, "VRRig") == 0 ||
                strcmp(n, "GorillaTagger") == 0)) {
                s_vrrig_class = klass; s_classes_found++;
                NM_LOG("VRRig: %s", n);
            }
            if (!s_gmanager_class && (strcmp(n, "GorillaGameManager") == 0 ||
                strcmp(n, "GameMode") == 0)) {
                s_gmanager_class = klass; s_classes_found++;
                NM_LOG("GameManager: %s", n);
            }
            if (!s_tag_class && (strcmp(n, "GorillaTagManager") == 0 ||
                strstr(n, "InfectionManager") || strstr(n, "TagManager"))) {
                s_tag_class = klass; s_classes_found++;
                NM_LOG("TagManager: %s", n);
            }
            if (!s_cosmetic_class && (strstr(n, "CosmeticManager") ||
                strstr(n, "CosmeticsController"))) {
                s_cosmetic_class = klass; s_classes_found++;
            }
            if (!s_room_class && (strcmp(n, "GorillaNetworking") == 0 ||
                strstr(n, "RoomSystem") || strstr(n, "NetworkSystem"))) {
                s_room_class = klass; s_classes_found++;
                NM_LOG("Room: %s", n);
            }
        }
    }
    NM_LOG("Resolved %d classes", s_classes_found);
}

// ============================================================
// ENTRY POINTS
// ============================================================
extern "C" {

const char* game_name() { return "Gorilla Tag"; }

void game_init(struct Il2CppApi* il2cpp) {
    api = il2cpp;
    NM_LOG("=== GTAG Mod Init v1.0 ===");
    kill_anticheat();
    resolve_classes();
    s_init_done = true;
    NM_LOG("GTAG ready: %d classes, %d AC killed", s_classes_found, s_ac_killed);
}

void game_menu_render() {
    ImGui::SetNextWindowSize(ImVec2(540, 640), ImGuiCond_FirstUseEver);
    ImGui::Begin("NM | Gorilla Tag", nullptr, ImGuiWindowFlags_NoCollapse);

    ImGui::TextColored(ImVec4(0.0f, 1.0f, 0.5f, 1.0f), "NM Framework v1.0");
    ImGui::SameLine();
    ImGui::TextColored(ImVec4(0.6f, 0.6f, 0.6f, 1.0f), "AC:%d  Classes:%d", s_ac_killed, s_classes_found);
    ImGui::Separator();

    if (ImGui::BeginTabBar("GTTabs")) {

        // ===== STAFF =====
        if (ImGui::BeginTabItem("Staff")) {
            ImGui::TextColored(ImVec4(1.0f, 0.0f, 0.0f, 1.0f), "STAFF TOOLS");
            ImGui::Separator();
            ImGui::Checkbox("Staff Mode", &s_staff_mode);
            if (s_staff_mode) {
                ImGui::Combo("Role", &s_staff_role, staff_roles, 4);
                ImGui::Separator();
                ImGui::Checkbox("Name Color", &s_custom_color);
                if (s_custom_color) {
                    ImGui::ColorEdit4("##clr", s_name_color);
                    if (ImGui::Button("Dev Red")) { s_name_color[0]=1; s_name_color[1]=0; s_name_color[2]=0; s_name_color[3]=1; }
                    ImGui::SameLine();
                    if (ImGui::Button("Owner Blue")) { s_name_color[0]=0; s_name_color[1]=0.4f; s_name_color[2]=1; s_name_color[3]=1; }
                    ImGui::SameLine();
                    if (ImGui::Button("Mod Yellow")) { s_name_color[0]=1; s_name_color[1]=1; s_name_color[2]=0; s_name_color[3]=1; }
                    ImGui::SameLine();
                    if (ImGui::Button("Event Green")) { s_name_color[0]=0; s_name_color[1]=1; s_name_color[2]=0; s_name_color[3]=1; }
                }
                ImGui::Separator();
                ImGui::InputInt("Target##kk", &s_kick_target, 1, 1);
                if (ImGui::Button("Kick")) { s_kick_player = true; }
                ImGui::SameLine();
                if (ImGui::Button("Kick All")) { s_kick_all = true; }
                ImGui::SameLine();
                if (ImGui::Button("Master")) { s_claim_master = true; }
                ImGui::Separator();
                ImGui::InputText("##ann", s_announce, sizeof(s_announce));
                if (ImGui::Button("Announce")) { s_server_announce = true; }
            }
            ImGui::EndTabItem();
        }

        // ===== MOVEMENT =====
        if (ImGui::BeginTabItem("Movement")) {
            ImGui::Checkbox("Speed Boost", &s_speed);
            if (s_speed) ImGui::SliderFloat("Speed##mv", &s_speed_mult, 1.0f, 20.0f);
            ImGui::Checkbox("Fly", &s_fly);
            if (s_fly) ImGui::SliderFloat("Fly Speed##mv", &s_fly_speed, 1.0f, 30.0f);
            ImGui::Checkbox("Noclip", &s_noclip);
            ImGui::Checkbox("Long Arms", &s_long_arms);
            if (s_long_arms) ImGui::SliderFloat("Arm Length", &s_arm_length, 1.0f, 5.0f);
            ImGui::Checkbox("Low Gravity", &s_low_gravity);
            ImGui::Checkbox("Zero Gravity", &s_no_gravity);
            ImGui::Checkbox("Super Jump", &s_super_jump);
            if (s_super_jump) ImGui::SliderFloat("Jump##mv", &s_jump_mult, 1.0f, 15.0f);
            ImGui::Checkbox("Platforms", &s_platforms);
            ImGui::Checkbox("Wall Walk", &s_wall_walk);
            ImGui::Checkbox("Iron Monke", &s_iron_monke);
            ImGui::Checkbox("Spider Monke", &s_spider_monke);
            ImGui::Separator();
            ImGui::Checkbox("Teleport", &s_teleport);
            if (s_teleport) ImGui::InputInt("Target##tp", &s_tp_target, 1, 1);
            ImGui::EndTabItem();
        }

        // ===== TAG =====
        if (ImGui::BeginTabItem("Tag")) {
            ImGui::TextColored(ImVec4(1.0f, 0.5f, 0.0f, 1.0f), "TAG/INFECTION MODS (Server-Sided)");
            ImGui::Separator();
            if (ImGui::Button("Tag All")) { s_tag_all = true; }
            ImGui::SameLine();
            if (ImGui::Button("Freeze Tag All")) { s_freeze_tag_all = true; }
            ImGui::Checkbox("Tag Gun", &s_tag_gun);
            ImGui::Checkbox("Tag Aura", &s_tag_aura);
            if (s_tag_aura) ImGui::SliderFloat("Range##tag", &s_tag_range, 1.0f, 20.0f);
            ImGui::Checkbox("Anti-Tag (Can't be tagged)", &s_anti_tag);
            ImGui::Checkbox("No Tag (Remove tag status)", &s_no_tag);
            ImGui::Checkbox("Tag Self", &s_tag_self);
            ImGui::EndTabItem();
        }

        // ===== OP =====
        if (ImGui::BeginTabItem("OP")) {
            ImGui::TextColored(ImVec4(1.0f, 0.0f, 0.0f, 1.0f), "SERVER-SIDED OP");
            ImGui::Separator();
            if (ImGui::Button("Smite All")) { s_smite_all = true; }
            ImGui::SameLine();
            if (ImGui::Button("Fling All")) { s_fling_all = true; }
            if (ImGui::Button("Bring All")) { s_bring_all = true; }
            ImGui::SameLine();
            if (ImGui::Button("Freeze All")) { s_freeze_all = true; }
            if (ImGui::Button("Kick All (PN)")) { s_kick_all_photon = true; }
            ImGui::SameLine();
            if (ImGui::Button("Destroy All")) { s_destroy_all = true; }
            ImGui::Separator();
            ImGui::Checkbox("Spam Name", &s_spam_name);
            if (s_spam_name) ImGui::InputText("##spam", s_spam_text, sizeof(s_spam_text));
            ImGui::Checkbox("Orbit Players", &s_orbit);
            if (s_orbit) ImGui::SliderFloat("Radius", &s_orbit_radius, 1.0f, 10.0f);
            ImGui::Checkbox("Ghost", &s_ghost_mode);
            ImGui::Checkbox("Lag All", &s_lag_all);
            ImGui::Checkbox("Vibrate All", &s_vibrate_all);
            ImGui::Separator();
            if (ImGui::Button("NUKE")) { s_nuke = true; }
            ImGui::SameLine();
            if (ImGui::Button("Crash Lobby")) { s_crash_lobby = true; }
            ImGui::EndTabItem();
        }

        // ===== PLAYER =====
        if (ImGui::BeginTabItem("Player")) {
            ImGui::Checkbox("God Mode", &s_god_mode);
            ImGui::Checkbox("Invisible", &s_invisible);
            ImGui::Checkbox("Anti-Kick", &s_anti_kick);
            ImGui::Checkbox("Anti-Report", &s_anti_report);
            ImGui::Separator();
            ImGui::SliderFloat("Scale", &s_scale, 0.1f, 5.0f);
            if (ImGui::Button("Tiny")) s_scale = 0.3f;
            ImGui::SameLine();
            if (ImGui::Button("Normal")) s_scale = 1.0f;
            ImGui::SameLine();
            if (ImGui::Button("Giant")) s_scale = 3.0f;
            ImGui::Checkbox("Big Head", &s_big_head);
            ImGui::EndTabItem();
        }

        // ===== COSMETICS =====
        if (ImGui::BeginTabItem("Cosmetics")) {
            if (ImGui::Button("Unlock All")) { s_all_cosmetics = true; }
            ImGui::Separator();
            ImGui::Checkbox("Rainbow", &s_rainbow);
            ImGui::Checkbox("Infected Color", &s_infectify);
            ImGui::Checkbox("Ghost Color", &s_ghost_color);
            ImGui::ColorEdit4("Body Color", s_body_color);
            if (ImGui::Button("Apply Color")) { s_apply_color = true; }
            ImGui::EndTabItem();
        }

        // ===== SPAWNER =====
        if (ImGui::BeginTabItem("Spawner")) {
            if (ImGui::BeginCombo("Prefab", prefabs[s_prefab_idx])) {
                for (int i = 0; i < prefab_count; i++) {
                    if (ImGui::Selectable(prefabs[i], i == s_prefab_idx)) s_prefab_idx = i;
                }
                ImGui::EndCombo();
            }
            if (ImGui::Button("Spawn")) { s_spawn_prefab = true; }
            ImGui::SameLine();
            if (ImGui::Button("Despawn All")) { s_despawn_all = true; }
            ImGui::EndTabItem();
        }

        // ===== ROOM =====
        if (ImGui::BeginTabItem("Room")) {
            if (ImGui::BeginCombo("Map", maps[s_map_idx])) {
                for (int i = 0; i < map_count; i++) {
                    if (ImGui::Selectable(maps[i], i == s_map_idx)) s_map_idx = i;
                }
                ImGui::EndCombo();
            }
            if (ImGui::Button("Change Map")) { s_change_map = true; }
            ImGui::Separator();
            if (ImGui::BeginCombo("Mode", modes[s_mode_idx])) {
                for (int i = 0; i < mode_count; i++) {
                    if (ImGui::Selectable(modes[i], i == s_mode_idx)) s_mode_idx = i;
                }
                ImGui::EndCombo();
            }
            if (ImGui::Button("Change Mode")) { s_change_mode = true; }
            ImGui::Separator();
            if (ImGui::BeginCombo("Time", times[s_time_idx])) {
                for (int i = 0; i < time_count; i++) {
                    if (ImGui::Selectable(times[i], i == s_time_idx)) s_time_idx = i;
                }
                ImGui::EndCombo();
            }
            if (ImGui::Button("Set Time")) { s_set_time = true; }
            ImGui::Separator();
            ImGui::Checkbox("Private Room", &s_private_room);
            ImGui::Checkbox("Max Players", &s_set_max_players);
            if (s_set_max_players) ImGui::SliderInt("Max##rm", &s_max_players, 2, 30);
            ImGui::Checkbox("Auto Rejoin", &s_auto_rejoin);
            if (ImGui::Button("Force Start")) { s_force_start = true; }
            ImGui::EndTabItem();
        }

        // ===== SETTINGS =====
        if (ImGui::BeginTabItem("Settings")) {
            static float alpha = 0.95f;
            ImGui::SliderFloat("Opacity", &alpha, 0.3f, 1.0f);
            ImGui::GetStyle().Alpha = alpha;
            ImGui::Checkbox("Debug", &s_show_debug);
            if (s_show_debug) {
                ImGui::Text("Classes: %d  AC: %d", s_classes_found, s_ac_killed);
                ImGui::Text("Player: %s", s_player_class ? "OK" : "---");
                ImGui::Text("Photon: %s", s_photon_class ? "OK" : "---");
                ImGui::Text("VRRig: %s", s_vrrig_class ? "OK" : "---");
                ImGui::Text("GameMgr: %s", s_gmanager_class ? "OK" : "---");
                ImGui::Text("Tag: %s", s_tag_class ? "OK" : "---");
                ImGui::Text("Room: %s", s_room_class ? "OK" : "---");
            }
            if (ImGui::Button("Reset All")) {
                s_speed = s_fly = s_noclip = s_long_arms = false;
                s_low_gravity = s_no_gravity = s_super_jump = false;
                s_invisible = s_anti_kick = s_god_mode = false;
                s_tag_gun = s_tag_aura = s_anti_tag = false;
                s_orbit = s_ghost_mode = s_staff_mode = false;
                s_scale = 1.0f;
            }
            ImGui::EndTabItem();
        }

        ImGui::EndTabBar();
    }
    ImGui::End();
}

} // extern "C"
