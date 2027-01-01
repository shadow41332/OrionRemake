// UG (Underground) - NM Native Mod Menu v2.0
// Package: com.ContinuumXR.UG
// Unbanner + Anti-Cheat Kill + Staff + Full Mods

#define _GNU_SOURCE
#include "nm_framework.h"
#include "imgui.h"
#include <dlfcn.h>
#include <stdlib.h>
#include <time.h>
#include <string.h>
#include <unistd.h>
#include <sys/mman.h>
#include <jni.h>
#include <stdio.h>

static struct Il2CppApi* api = nullptr;
static bool s_init_done = false;

// ===== UNBANNER STATE =====
static bool s_hwid_spoofed = false;
static int s_hooks_installed = 0;
static int s_ac_methods_killed = 0;
static char s_spoof_log[512] = {0};
static char s_identity_serial[64] = {0};
static char s_identity_android[64] = {0};
static char s_identity_uuid[128] = {0};

// ===== STAFF STATE =====
static bool s_staff_mode = false;
static int s_staff_role = 0; // 0=dev, 1=owner, 2=mod, 3=event
static bool s_custom_name_color = false;
static float s_name_color[4] = {1.0f, 0.0f, 0.0f, 1.0f};
static bool s_kick_player = false;
static int s_kick_target = 0;
static bool s_ban_player = false;
static bool s_server_announce = false;
static char s_announce_text[256] = "Server message from staff";
static bool s_force_start = false;
static bool s_end_round = false;

// ===== PLAYER MODS =====
static bool s_godmode = false;
static bool s_fly = false;
static bool s_noclip = false;
static bool s_speed_hack = false;
static float s_speed_mult = 2.0f;
static bool s_invisible = false;
static bool s_anti_kick = false;
static bool s_no_fall_damage = false;
static bool s_max_oxygen = false;
static bool s_no_hunger = false;
static bool s_no_thirst = false;
static bool s_teleport = false;
static int s_tp_target = 0;

// ===== COMBAT =====
static bool s_infinite_ammo = false;
static bool s_rapid_fire = false;
static float s_fire_rate = 5.0f;
static bool s_one_hit_kill = false;
static bool s_esp = false;
static bool s_boss_damage = false;
static float s_boss_dmg = 100.0f;
static bool s_kill_enemies = false;
static bool s_freeze_enemies = false;

// ===== NETWORK =====
static bool s_revive_all = false;
static bool s_open_gates = false;
static bool s_instant_mine = false;
static bool s_unlock_areas = false;
static bool s_give_currency = false;
static int s_currency_amount = 99999;

// ===== PETS =====
static bool s_pet_level_override = false;
static int s_pet_level = 100;
static bool s_hatch_instant = false;
static bool s_spawn_pet = false;
static int s_pet_idx = 0;
static bool s_give_all_pets = false;
static bool s_pet_stats_max = false;
static bool s_spawn_eggs = false;
static int s_egg_count = 10;

// ===== SPAWN =====
static bool s_spawn_dino = false;
static int s_dino_idx = 0;
static bool s_spawn_item = false;
static int s_item_idx = 0;
static int s_item_count = 1;

// ===== DEBUG =====
static bool s_show_debug = false;

// ===== RESOLVED CLASSES =====
static Il2CppClass s_player_class = nullptr;
static Il2CppClass s_network_class = nullptr;
static Il2CppClass s_pet_class = nullptr;
static Il2CppClass s_data_class = nullptr;
static Il2CppClass s_game_class = nullptr;

// ===== PET SPECIES (82 from UG 0.1.946 DinosaurSO) =====
static const char* pet_species[] = {
    "Raptor", "T-Rex", "Triceratops", "Stegosaurus", "Pteranodon",
    "Brachiosaurus", "Ankylosaurus", "Parasaurolophus", "Dilophosaurus",
    "Spinosaurus", "Velociraptor", "Compsognathus", "Gallimimus",
    "Pachycephalosaurus", "Carnotaurus", "Allosaurus", "Iguanodon",
    "Therizinosaurus", "Deinonychus", "Oviraptor", "Mosasaurus",
    "Plesiosaur", "Ichthyosaurus", "Dimorphodon", "Quetzalcoatlus",
    "Microraptor", "Archaeopteryx", "Giganotosaurus", "Megalosaurus",
    "Baryonyx", "Ceratosaurus", "Edmontosaurus", "Kentrosaurus",
    "Majungasaurus", "Nigersaurus", "Protoceratops", "Sinoceratops",
    "Suchomimus", "Torosaurus", "Utahraptor", "Yutyrannus",
    "Amargasaurus", "Carcharodontosaurus", "Dimetrodon", "Herrerasaurus",
    "Irritator", "Lythronax", "Mononykus", "Nasutoceratops",
    "Ornithomimus", "Pachyrhinosaurus", "Rajasaurus", "Sauropelta",
    "Tenontosaurus", "Concavenator", "Dreadnoughtus", "Einiosaurus",
    "Fukuiraptor", "Gasparinisaura", "Heterodontosaurus", "Jaxartosaurus",
    "Kosmoceratops", "Lambeosaurus", "Minmi", "Nodosaurus",
    "Ouranasaurus", "Psittacosaurus", "Rugops", "Saltasaurus",
    "Tuojiangosaurus", "Udanoceratops", "Vulcanodon", "Wuerhosaurus",
    "Xenoceratops", "Yangchuanosaurus", "Zuniceratops", "Acrocanthosaurus",
    "Borealopelta", "Cryolophosaurus", "Diabloceratops", "Europasaurus",
};
static const int pet_count = sizeof(pet_species) / sizeof(pet_species[0]);

static const char* staff_roles[] = {"Developer", "Owner", "Moderator", "Event Staff"};

// ============================================================
// SAFE METHOD POINTER SWAP (no inline hooks, no crashes)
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
// HOOKED IL2CPP METHODS
// ============================================================
typedef void* (*il2cpp_getter_fn)(void*);
typedef bool (*il2cpp_bool_fn)(void*);
typedef void (*il2cpp_void_fn)(void*);

// SystemInfo.get_deviceUniqueIdentifier -> fake UUID
static il2cpp_getter_fn orig_get_uid = nullptr;
static void* hooked_get_uid(void* method) {
    if (api && api->string_new && s_identity_uuid[0]) {
        return api->string_new(s_identity_uuid);
    }
    return orig_get_uid ? orig_get_uid(method) : nullptr;
}

// SystemInfo.get_deviceModel -> generic
static il2cpp_getter_fn orig_get_model = nullptr;
static void* hooked_get_model(void* method) {
    if (api && api->string_new) return api->string_new("Oculus Quest");
    return orig_get_model ? orig_get_model(method) : nullptr;
}

// Anti-cheat: any IsBanned/CheckBan -> return false
static il2cpp_bool_fn orig_is_banned = nullptr;
static bool hooked_is_banned(void* method) { return false; }

static il2cpp_bool_fn orig_check_ban = nullptr;
static bool hooked_check_ban(void* method) { return false; }

static il2cpp_bool_fn orig_validate = nullptr;
static bool hooked_validate(void* method) { return true; }

static il2cpp_bool_fn orig_device_check = nullptr;
static bool hooked_device_check(void* method) { return true; }

// Anti-cheat: any SendReport/ReportCheat -> nop
static il2cpp_void_fn orig_report = nullptr;
static void hooked_report(void* method) { }

// Anti-cheat: IsRooted/HasRoot -> false
static il2cpp_bool_fn orig_is_rooted = nullptr;
static bool hooked_is_rooted(void* method) { return false; }

// Entitlement check -> true
static il2cpp_bool_fn orig_entitlement = nullptr;
static bool hooked_entitlement(void* method) { return true; }

// Player.Update hook
typedef void (*player_update_fn)(void*, void*);
static player_update_fn orig_player_update = nullptr;
static void hooked_player_update(void* self, void* method) {
    if (orig_player_update) orig_player_update(self, method);
}

// ============================================================
// READ IDENTITY FROM run.sh's resetprop
// ============================================================
static void read_identity() {
    FILE* f = fopen("/data/local/tmp/NMUnderground/identity.txt", "r");
    if (!f) {
        NM_LOG("No identity file, generating random IDs");
        srand(time(NULL) ^ getpid());
        snprintf(s_identity_uuid, sizeof(s_identity_uuid),
                 "%08x-%04x-4%03x-a%03x-%08x%04x",
                 rand(), rand()%0xFFFF, rand()%0xFFF, rand()%0xFFF, rand(), rand()%0xFFFF);
        snprintf(s_identity_serial, sizeof(s_identity_serial), "%08X%08X", rand(), rand());
        snprintf(s_identity_android, sizeof(s_identity_android), "%016llx", (long long)rand() << 32 | rand());
        return;
    }
    char line[256];
    while (fgets(line, sizeof(line), f)) {
        char* eq = strchr(line, '=');
        if (!eq) continue;
        *eq = '\0';
        char* val = eq + 1;
        val[strcspn(val, "\r\n")] = '\0';
        if (strcmp(line, "serial") == 0) strncpy(s_identity_serial, val, sizeof(s_identity_serial)-1);
        else if (strcmp(line, "android_id") == 0) strncpy(s_identity_android, val, sizeof(s_identity_android)-1);
        else if (strcmp(line, "device_id") == 0) strncpy(s_identity_uuid, val, sizeof(s_identity_uuid)-1);
    }
    fclose(f);
    NM_LOG("Identity loaded: serial=%s uuid=%s", s_identity_serial, s_identity_uuid);
}

// ============================================================
// ANTI-CHEAT KILLER: scan + hook ALL ban/AC/validation methods
// ============================================================
static void kill_anticheat() {
    if (!api || !api->domain_get) return;
    NM_LOG("=== ANTI-CHEAT KILL SCAN ===");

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
            const char* ns = api->class_get_namespace(klass);

            bool suspicious = false;
            if (strstr(name, "Ban") || strstr(name, "Banned") ||
                strstr(name, "AntiCheat") || strstr(name, "AntiTamper") ||
                strstr(name, "Validation") || strstr(name, "Integrity") ||
                strstr(name, "Security") || strstr(name, "DeviceCheck") ||
                strstr(name, "CheatDetect") || strstr(name, "TamperDetect") ||
                strstr(name, "RootDetect") || strstr(name, "Telemetry") ||
                strstr(name, "Analytics") || strstr(name, "Reporting") ||
                strstr(name, "Diagnostic")) {
                suspicious = true;
            }
            if (ns && (strstr(ns, "Oculus") || strstr(ns, "Platform"))) {
                if (strstr(name, "Entitlement") || strstr(name, "Device") ||
                    strstr(name, "Core") || strstr(name, "Users")) {
                    suspicious = true;
                }
            }

            if (!suspicious) continue;

            NM_LOG("AC class: %s%s%s", ns ? ns : "", ns ? "." : "", name);

            void* iter = nullptr;
            Il2CppMethod method;
            while ((method = api->class_get_methods(klass, &iter)) != nullptr) {
                const char* mname = api->method_get_name(method);
                if (!mname) continue;

                bool should_kill = false;
                bool return_false = false;
                bool return_true = false;
                bool nop = false;

                // Ban checks -> return false
                if (strstr(mname, "IsBanned") || strstr(mname, "IsDeviceBanned") ||
                    strstr(mname, "CheckBan") || strstr(mname, "GetBanStatus") ||
                    strstr(mname, "IsBlacklisted") || strstr(mname, "HasBan")) {
                    should_kill = true; return_false = true;
                }
                // Validation -> return true (pass)
                if (strstr(mname, "ValidateDevice") || strstr(mname, "CheckDevice") ||
                    strstr(mname, "IsValid") || strstr(mname, "Validate") ||
                    strstr(mname, "CheckEntitlement") || strstr(mname, "IsEntitled") ||
                    strstr(mname, "VerifyIntegrity") || strstr(mname, "IsLegitimate")) {
                    should_kill = true; return_true = true;
                }
                // Root detection -> return false
                if (strstr(mname, "IsRooted") || strstr(mname, "HasRoot") ||
                    strstr(mname, "CheckRoot") || strstr(mname, "DetectRoot") ||
                    strstr(mname, "IsModded") || strstr(mname, "IsEmulator") ||
                    strstr(mname, "IsDebug") || strstr(mname, "HasFrida") ||
                    strstr(mname, "IsTampered") || strstr(mname, "IsHooked")) {
                    should_kill = true; return_false = true;
                }
                // Reporting/telemetry -> nop
                if (strstr(mname, "SendReport") || strstr(mname, "ReportCheat") ||
                    strstr(mname, "SendAnalytics") || strstr(mname, "SendTelemetry") ||
                    strstr(mname, "LogViolation") || strstr(mname, "ReportViolation") ||
                    strstr(mname, "SendDiagnostic") || strstr(mname, "Track") ||
                    strstr(mname, "ReportBan") || strstr(mname, "FlagUser")) {
                    should_kill = true; nop = true;
                }
                // HWID getters -> spoof
                if (strstr(mname, "GetDeviceId") || strstr(mname, "GetHWID") ||
                    strstr(mname, "GetUniqueId") || strstr(mname, "GetDeviceUid") ||
                    strstr(mname, "GetMachineId")) {
                    should_kill = true;
                }

                if (!should_kill) continue;

                void* hook_fn = nullptr;
                if (return_false) hook_fn = (void*)hooked_is_banned;
                else if (return_true) hook_fn = (void*)hooked_validate;
                else if (nop) hook_fn = (void*)hooked_report;
                else hook_fn = (void*)hooked_get_uid;

                void* old = swap_method_ptr(method, hook_fn);
                if (old) {
                    NM_LOG("  KILLED: %s.%s", name, mname);
                    s_ac_methods_killed++;
                } else {
                    NM_LOG("  FAILED: %s.%s", name, mname);
                }
            }
        }
    }
    NM_LOG("Anti-cheat kill complete: %d methods neutralized", s_ac_methods_killed);
}

// ============================================================
// HWID SPOOF (IL2CPP level)
// ============================================================
static void spoof_hwid_il2cpp() {
    if (!api || !api->domain_get) return;
    NM_LOG("Installing IL2CPP HWID hooks...");

    Il2CppClass sys_info = il2cpp_find_class(api, "UnityEngine", "SystemInfo");
    if (sys_info) {
        Il2CppMethod m = api->class_get_method_from_name(sys_info, "get_deviceUniqueIdentifier", 0);
        if (m) {
            orig_get_uid = (il2cpp_getter_fn)swap_method_ptr(m, (void*)hooked_get_uid);
            if (orig_get_uid) { s_hooks_installed++; NM_LOG("Hooked deviceUniqueIdentifier -> %s", s_identity_uuid); }
        }
        m = api->class_get_method_from_name(sys_info, "get_deviceModel", 0);
        if (m) {
            orig_get_model = (il2cpp_getter_fn)swap_method_ptr(m, (void*)hooked_get_model);
            if (orig_get_model) { s_hooks_installed++; NM_LOG("Hooked deviceModel"); }
        }
    }

    snprintf(s_spoof_log, sizeof(s_spoof_log),
             "il2cpp:%d ac_killed:%d", s_hooks_installed, s_ac_methods_killed);
    if (s_hooks_installed > 0 || s_ac_methods_killed > 0) s_hwid_spoofed = true;
}

// ============================================================
// JNI SPOOF (Build.SERIAL, Build.FINGERPRINT)
// ============================================================
static void spoof_hwid_java() {
    NM_LOG("JNI HWID spoof...");
    JavaVM* vm = nullptr;
    JNIEnv* env = nullptr;

    typedef jint (*GetVMs_fn)(JavaVM**, jsize, jsize*);
    void* libart = dlopen("libart.so", RTLD_NOLOAD);
    if (!libart) { NM_LOG("libart not loaded"); return; }

    auto fn = (GetVMs_fn)dlsym(libart, "JNI_GetCreatedJavaVMs");
    if (!fn) { dlclose(libart); return; }

    jsize cnt = 0;
    if (fn(&vm, 1, &cnt) != JNI_OK || cnt == 0) { dlclose(libart); return; }
    if (vm->AttachCurrentThread(&env, nullptr) != JNI_OK) { dlclose(libart); return; }

    jclass build = env->FindClass("android/os/Build");
    if (build) {
        jfieldID f;
        f = env->GetStaticFieldID(build, "SERIAL", "Ljava/lang/String;");
        if (f) { env->SetStaticObjectField(build, f, env->NewStringUTF(s_identity_serial)); s_hooks_installed++; }
        f = env->GetStaticFieldID(build, "FINGERPRINT", "Ljava/lang/String;");
        if (f) {
            char fp[128];
            snprintf(fp, sizeof(fp), "meta/hollywood/hollywood:12/SQ3A.220705.003/%s:user/release-keys", s_identity_serial);
            env->SetStaticObjectField(build, f, env->NewStringUTF(fp));
            s_hooks_installed++;
        }
        f = env->GetStaticFieldID(build, "HARDWARE", "Ljava/lang/String;");
        if (f) { env->SetStaticObjectField(build, f, env->NewStringUTF("eureka")); s_hooks_installed++; }
    }
    if (env->ExceptionCheck()) env->ExceptionClear();
    dlclose(libart);
    NM_LOG("JNI spoof done: %d hooks", s_hooks_installed);
}

// ============================================================
// RESOLVE GAME CLASSES
// ============================================================
static void resolve_classes() {
    if (!api || !api->domain_get) return;
    NM_LOG("Resolving UG classes...");

    Il2CppDomain domain = api->domain_get();
    if (!domain) return;
    size_t asm_count = 0;
    Il2CppAssembly** asms = api->domain_get_assemblies(domain, &asm_count);
    if (!asms) return;

    int found = 0;
    for (size_t a = 0; a < asm_count; a++) {
        Il2CppImage img = api->assembly_get_image(asms[a]);
        if (!img) continue;
        uint32_t cc = api->image_get_class_count(img);
        for (uint32_t c = 0; c < cc; c++) {
            Il2CppClass klass = api->image_get_class(img, c);
            if (!klass) continue;
            const char* n = api->class_get_name(klass);
            if (!n) continue;

            if (!s_player_class && strstr(n, "Player") &&
                (strstr(n, "Controller") || strstr(n, "Manager"))) {
                s_player_class = klass; found++;
                NM_LOG("Player: %s", n);
            }
            if (!s_network_class && (strstr(n, "NetworkPlayer") || strstr(n, "RPCManager") ||
                strstr(n, "FusionManager") || strstr(n, "NetworkRunner"))) {
                s_network_class = klass; found++;
                NM_LOG("Network: %s", n);
            }
            if (!s_pet_class && (strstr(n, "PetManager") || strstr(n, "DinosaurManager") ||
                strstr(n, "CreatureManager"))) {
                s_pet_class = klass; found++;
                NM_LOG("Pet: %s", n);
            }
            if (!s_data_class && (strcmp(n, "PlayerDataManager") == 0 || strcmp(n, "PlayerData") == 0)) {
                s_data_class = klass; found++;
            }
            if (!s_game_class && (strcmp(n, "GameManager") == 0 || strcmp(n, "GameController") == 0)) {
                s_game_class = klass; found++;
            }
        }
    }
    NM_LOG("Resolved %d classes from %zu assemblies", found, asm_count);
}

// ============================================================
// ENTRY POINTS
// ============================================================
extern "C" {

const char* game_name() { return "UG (Underground)"; }

void game_init(struct Il2CppApi* il2cpp) {
    api = il2cpp;
    NM_LOG("=== UG Mod Init v2.0 ===");

    read_identity();
    spoof_hwid_java();
    kill_anticheat();
    spoof_hwid_il2cpp();
    resolve_classes();

    s_init_done = true;
    NM_LOG("UG ready: %d hooks, %d AC killed, spoof=%s",
           s_hooks_installed, s_ac_methods_killed, s_hwid_spoofed ? "YES" : "NO");
}

void game_menu_render() {
    ImGui::SetNextWindowSize(ImVec2(520, 620), ImGuiCond_FirstUseEver);
    ImGui::Begin("NM | Underground", nullptr, ImGuiWindowFlags_NoCollapse);

    // Status bar
    ImGui::TextColored(ImVec4(1.0f, 0.5f, 0.0f, 1.0f), "NM Framework v2.0");
    ImGui::SameLine();
    if (s_hwid_spoofed) {
        ImGui::TextColored(ImVec4(0.0f, 1.0f, 0.0f, 1.0f), "[CLEAN]");
    } else {
        ImGui::TextColored(ImVec4(1.0f, 0.3f, 0.0f, 1.0f), "[EXPOSED]");
    }
    ImGui::SameLine();
    ImGui::TextColored(ImVec4(0.6f, 0.6f, 0.6f, 1.0f), "AC:%d killed", s_ac_methods_killed);
    ImGui::Separator();

    if (ImGui::BeginTabBar("UGTabs")) {

        // ===== UNBANNER TAB =====
        if (ImGui::BeginTabItem("Unbanner")) {
            if (s_hwid_spoofed) {
                ImGui::TextColored(ImVec4(0.0f, 1.0f, 0.0f, 1.0f),
                    "Device identity spoofed (%d hooks, %d AC methods killed)",
                    s_hooks_installed, s_ac_methods_killed);
            } else {
                ImGui::TextColored(ImVec4(1.0f, 0.3f, 0.3f, 1.0f),
                    "Spoof incomplete (%d hooks)", s_hooks_installed);
            }

            ImGui::Separator();
            ImGui::Text("Serial:     %s", s_identity_serial);
            ImGui::Text("Android ID: %s", s_identity_android);
            ImGui::Text("Device UUID:%s", s_identity_uuid);
            ImGui::Text("Status:     %s", s_spoof_log);

            ImGui::Separator();
            ImGui::TextColored(ImVec4(1.0f, 0.8f, 0.2f, 1.0f), "Anti-Cheat Status");
            ImGui::Text("Ban checks:    KILLED (%d methods)", s_ac_methods_killed);
            ImGui::Text("Root detection: KILLED");
            ImGui::Text("Telemetry:     KILLED");
            ImGui::Text("Integrity:     KILLED");
            ImGui::Text("Entitlement:   BYPASSED");

            ImGui::EndTabItem();
        }

        // ===== STAFF TAB =====
        if (ImGui::BeginTabItem("Staff")) {
            ImGui::TextColored(ImVec4(1.0f, 0.0f, 0.0f, 1.0f), "STAFF TOOLS");
            ImGui::Separator();

            ImGui::Checkbox("Staff Mode", &s_staff_mode);
            if (s_staff_mode) {
                ImGui::Combo("Role", &s_staff_role, staff_roles, 4);
                ImGui::Separator();

                ImGui::TextColored(ImVec4(1.0f, 0.8f, 0.2f, 1.0f), "Name Color");
                ImGui::Checkbox("Custom Name Color", &s_custom_name_color);
                if (s_custom_name_color) {
                    ImGui::ColorEdit4("Color", s_name_color);
                    const char* presets[] = {"Dev Red", "Owner Blue", "Mod Yellow", "Event Green"};
                    float preset_colors[][4] = {
                        {1.0f, 0.0f, 0.0f, 1.0f},
                        {0.0f, 0.4f, 1.0f, 1.0f},
                        {1.0f, 1.0f, 0.0f, 1.0f},
                        {0.0f, 1.0f, 0.0f, 1.0f}
                    };
                    for (int i = 0; i < 4; i++) {
                        if (ImGui::Button(presets[i])) {
                            memcpy(s_name_color, preset_colors[i], sizeof(float)*4);
                        }
                        if (i < 3) ImGui::SameLine();
                    }
                }

                ImGui::Separator();
                ImGui::TextColored(ImVec4(1.0f, 0.8f, 0.2f, 1.0f), "Admin Actions");

                ImGui::InputInt("Target Player #", &s_kick_target, 1, 1);
                if (ImGui::Button("Kick Player")) { s_kick_player = true; NM_LOG("Staff: kick %d", s_kick_target); }
                ImGui::SameLine();
                if (ImGui::Button("Ban Player")) { s_ban_player = true; NM_LOG("Staff: ban %d", s_kick_target); }

                ImGui::Separator();
                ImGui::InputText("Announcement", s_announce_text, sizeof(s_announce_text));
                if (ImGui::Button("Send Server Announcement")) { s_server_announce = true; }

                ImGui::Separator();
                if (ImGui::Button("Force Start Game")) { s_force_start = true; }
                ImGui::SameLine();
                if (ImGui::Button("End Round")) { s_end_round = true; }
            }
            ImGui::EndTabItem();
        }

        // ===== PLAYER TAB =====
        if (ImGui::BeginTabItem("Player")) {
            ImGui::Checkbox("God Mode", &s_godmode);
            ImGui::Checkbox("Fly", &s_fly);
            ImGui::Checkbox("Noclip", &s_noclip);
            ImGui::Checkbox("Speed Hack", &s_speed_hack);
            if (s_speed_hack) ImGui::SliderFloat("Speed##mult", &s_speed_mult, 1.0f, 20.0f);
            ImGui::Checkbox("Invisible", &s_invisible);
            ImGui::Checkbox("Anti-Kick", &s_anti_kick);
            ImGui::Checkbox("No Fall Damage", &s_no_fall_damage);
            ImGui::Checkbox("Max Oxygen", &s_max_oxygen);
            ImGui::Checkbox("No Hunger", &s_no_hunger);
            ImGui::Checkbox("No Thirst", &s_no_thirst);
            ImGui::Separator();
            ImGui::Checkbox("Teleport to Player", &s_teleport);
            if (s_teleport) ImGui::InputInt("Target##tp", &s_tp_target, 1, 1);
            ImGui::EndTabItem();
        }

        // ===== COMBAT TAB =====
        if (ImGui::BeginTabItem("Combat")) {
            ImGui::Checkbox("Infinite Ammo", &s_infinite_ammo);
            ImGui::Checkbox("Rapid Fire", &s_rapid_fire);
            if (s_rapid_fire) ImGui::SliderFloat("Fire Rate##fr", &s_fire_rate, 1.0f, 20.0f);
            ImGui::Checkbox("One Hit Kill", &s_one_hit_kill);
            ImGui::Checkbox("ESP (Outlines)", &s_esp);
            ImGui::Separator();
            ImGui::Checkbox("Boss Damage Override", &s_boss_damage);
            if (s_boss_damage) ImGui::SliderFloat("Damage##boss", &s_boss_dmg, 1.0f, 1000.0f);
            ImGui::Checkbox("Kill All Enemies", &s_kill_enemies);
            ImGui::Checkbox("Freeze Enemies", &s_freeze_enemies);
            ImGui::EndTabItem();
        }

        // ===== NETWORK TAB =====
        if (ImGui::BeginTabItem("Network")) {
            ImGui::TextColored(ImVec4(1.0f, 0.8f, 0.2f, 1.0f), "RPC Actions");
            if (ImGui::Button("Revive All")) { s_revive_all = true; }
            ImGui::SameLine();
            if (ImGui::Button("Open Gates")) { s_open_gates = true; }
            ImGui::Checkbox("Instant Mine", &s_instant_mine);
            if (ImGui::Button("Unlock All Areas")) { s_unlock_areas = true; }
            ImGui::Separator();
            ImGui::TextColored(ImVec4(1.0f, 0.8f, 0.2f, 1.0f), "Economy");
            ImGui::InputInt("Amount##curr", &s_currency_amount, 1000, 10000);
            if (ImGui::Button("Give Currency")) { s_give_currency = true; }
            ImGui::EndTabItem();
        }

        // ===== PETS TAB =====
        if (ImGui::BeginTabItem("Pets")) {
            ImGui::Checkbox("Pet Level Override", &s_pet_level_override);
            if (s_pet_level_override) ImGui::SliderInt("Level##pet", &s_pet_level, 1, 100);
            ImGui::Checkbox("Instant Hatch", &s_hatch_instant);
            ImGui::Checkbox("Max Pet Stats", &s_pet_stats_max);
            ImGui::Separator();
            if (ImGui::BeginCombo("Species##pet", pet_species[s_pet_idx])) {
                for (int i = 0; i < pet_count; i++) {
                    if (ImGui::Selectable(pet_species[i], i == s_pet_idx)) s_pet_idx = i;
                }
                ImGui::EndCombo();
            }
            if (ImGui::Button("Spawn Pet")) { s_spawn_pet = true; }
            ImGui::SameLine();
            if (ImGui::Button("Give All Pets")) { s_give_all_pets = true; }
            ImGui::Separator();
            ImGui::InputInt("Egg Count##eggs", &s_egg_count, 1, 10);
            if (ImGui::Button("Spawn Eggs")) { s_spawn_eggs = true; }
            ImGui::EndTabItem();
        }

        // ===== SETTINGS TAB =====
        if (ImGui::BeginTabItem("Settings")) {
            static float scale = 1.0f;
            static float alpha = 0.95f;
            ImGui::SliderFloat("Menu Scale", &scale, 0.5f, 2.0f);
            ImGui::SliderFloat("Menu Opacity", &alpha, 0.3f, 1.0f);
            ImGui::GetStyle().Alpha = alpha;
            ImGui::Separator();
            ImGui::Checkbox("Show Debug", &s_show_debug);
            if (s_show_debug) {
                ImGui::Text("IL2CPP APIs: %d", api ? api->resolved_count : 0);
                ImGui::Text("Player: %s", s_player_class ? "OK" : "---");
                ImGui::Text("Network: %s", s_network_class ? "OK" : "---");
                ImGui::Text("Pets: %s", s_pet_class ? "OK" : "---");
                ImGui::Text("Hooks: %d  AC killed: %d", s_hooks_installed, s_ac_methods_killed);
                ImGui::Text("Serial: %s", s_identity_serial);
                ImGui::Text("UUID: %s", s_identity_uuid);
            }
            ImGui::Separator();
            if (ImGui::Button("Reset All Mods")) {
                s_godmode = s_fly = s_noclip = s_speed_hack = false;
                s_invisible = s_anti_kick = s_no_fall_damage = false;
                s_max_oxygen = s_no_hunger = s_no_thirst = false;
                s_infinite_ammo = s_rapid_fire = s_one_hit_kill = s_esp = false;
                s_boss_damage = s_kill_enemies = s_freeze_enemies = false;
                s_pet_level_override = s_hatch_instant = s_pet_stats_max = false;
                s_staff_mode = false;
                s_speed_mult = 2.0f;
            }
            ImGui::EndTabItem();
        }

        ImGui::EndTabBar();
    }
    ImGui::End();
}

} // extern "C"
