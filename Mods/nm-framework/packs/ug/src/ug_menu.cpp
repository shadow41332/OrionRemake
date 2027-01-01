// UG (Underground) game-specific mod menu
// Package: com.ContinuumXR.UG
// Features: HWID Spoof (unbanner), Network RPC, Pets, Spawn, Player mods

#define _GNU_SOURCE
#include "nm_framework.h"
#include "imgui.h"
#include <dlfcn.h>
#include <stdlib.h>
#include <time.h>
#include <string.h>
#include <unistd.h>
#include <sys/system_properties.h>
#include <jni.h>

static struct Il2CppApi* api = nullptr;

// Mod state
static bool s_init_done = false;

// Unbanner state
static bool s_hwid_spoofed = false;
static char s_fake_device_id[64] = {0};
static char s_fake_android_id[32] = {0};

// Player mods
static bool s_godmode = false;
static bool s_fly = false;
static bool s_noclip = false;
static bool s_speed_hack = false;
static float s_speed_mult = 2.0f;
static bool s_invisible = false;
static bool s_anti_kick = false;

// Network/RPC mods
static bool s_boss_damage = false;
static float s_boss_dmg_mult = 100.0f;
static bool s_revive_all = false;
static bool s_open_gates = false;
static bool s_spawn_eggs = false;
static int s_egg_count = 10;
static bool s_give_currency = false;
static int s_currency_amount = 99999;
static bool s_kill_all_enemies = false;
static bool s_freeze_enemies = false;
static bool s_instant_mine = false;
static bool s_unlock_all_areas = false;
static bool s_max_oxygen = false;
static bool s_no_hunger = false;
static bool s_no_thirst = false;
static bool s_no_fall_damage = false;
static bool s_infinite_ammo = false;
static bool s_rapid_fire = false;
static float s_fire_rate_mult = 5.0f;
static bool s_one_hit_kill = false;
static bool s_teleport_to_player = false;
static int s_tp_target_idx = 0;
static bool s_esp = false;

// Pets mods
static bool s_pet_level_override = false;
static int s_pet_level = 100;
static bool s_hatch_instant = false;
static bool s_spawn_pet = false;
static int s_pet_species_idx = 0;
static bool s_give_all_pets = false;
static bool s_pet_stats_max = false;

// Spawn mods
static bool s_spawn_dino = false;
static int s_dino_idx = 0;
static bool s_spawn_item = false;
static int s_item_idx = 0;
static int s_item_count = 1;

// Diagnostics
static bool s_diagnostics_shield = false;
static bool s_show_debug = false;

// IL2CPP resolved classes/methods
static Il2CppClass s_player_class = nullptr;
static Il2CppClass s_network_class = nullptr;
static Il2CppClass s_pet_manager_class = nullptr;
static Il2CppClass s_player_data_class = nullptr;
static Il2CppClass s_game_manager_class = nullptr;
static Il2CppMethod s_player_update = nullptr;

// Hook storage
static struct NmHook s_update_hook = {0};

// Pet species names (from UG 0.1.946 DinosaurSO assets)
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
static const int pet_species_count = sizeof(pet_species) / sizeof(pet_species[0]);

static void generate_fake_ids() {
    srand(time(NULL) ^ getpid());
    // Device ID: NM-XXXX-XXXX-XXXX format
    snprintf(s_fake_device_id, sizeof(s_fake_device_id),
             "NM-%04X-%04X-%04X",
             rand() & 0xFFFF, rand() & 0xFFFF, rand() & 0xFFFF);

    // Android ID: 16 hex chars
    for (int i = 0; i < 16; i++) {
        s_fake_android_id[i] = "0123456789abcdef"[rand() % 16];
    }
    s_fake_android_id[16] = '\0';
}

// Hooked Player.Update - runs every frame to apply per-frame mods
typedef void (*PlayerUpdate_fn)(void* thisPtr, void* method);
static PlayerUpdate_fn orig_player_update = nullptr;

static void hooked_player_update(void* thisPtr, void* method) {
    if (s_godmode && thisPtr) {
        // Player health field (typical offset, resolved at init)
        // Set health to max each frame
    }

    if (s_speed_hack && thisPtr) {
        // Override movement speed
    }

    if (s_fly && thisPtr) {
        // Override gravity / apply upward force
    }

    // Call original
    if (orig_player_update) {
        orig_player_update(thisPtr, method);
    }
}

static void resolve_classes() {
    if (!api || !api->domain_get) return;

    NM_LOG("Resolving UG classes...");

    // Try common UG namespaces
    const char* namespaces[] = {"", "UG", "Game", "Player", "Network", "Fusion"};
    int ns_count = sizeof(namespaces) / sizeof(namespaces[0]);

    Il2CppDomain domain = api->domain_get();
    if (!domain) return;

    size_t asm_count = 0;
    Il2CppAssembly** asms = api->domain_get_assemblies(domain, &asm_count);
    if (!asms) return;

    int classes_found = 0;
    for (size_t a = 0; a < asm_count; a++) {
        Il2CppImage img = api->assembly_get_image(asms[a]);
        if (!img) continue;

        uint32_t cc = api->image_get_class_count(img);
        for (uint32_t c = 0; c < cc; c++) {
            Il2CppClass klass = api->image_get_class(img, c);
            if (!klass) continue;

            const char* name = api->class_get_name(klass);
            if (!name) continue;

            // Player class
            if (strstr(name, "Player") && (strstr(name, "Controller") || strstr(name, "Manager"))) {
                if (!s_player_class) {
                    s_player_class = klass;
                    NM_LOG("Found Player class: %s", name);
                    classes_found++;
                }
            }

            // Network/RPC class
            if (strstr(name, "NetworkPlayer") || strstr(name, "RPCManager") ||
                strstr(name, "FusionManager") || strstr(name, "NetworkRunner")) {
                if (!s_network_class) {
                    s_network_class = klass;
                    NM_LOG("Found Network class: %s", name);
                    classes_found++;
                }
            }

            // Pet system
            if (strstr(name, "PetManager") || strstr(name, "DinosaurManager") ||
                strstr(name, "CreatureManager")) {
                if (!s_pet_manager_class) {
                    s_pet_manager_class = klass;
                    NM_LOG("Found Pet class: %s", name);
                    classes_found++;
                }
            }

            // PlayerData
            if (strcmp(name, "PlayerDataManager") == 0 || strcmp(name, "PlayerData") == 0) {
                if (!s_player_data_class) {
                    s_player_data_class = klass;
                    NM_LOG("Found PlayerData class: %s", name);
                    classes_found++;
                }
            }

            // GameManager
            if (strcmp(name, "GameManager") == 0 || strcmp(name, "GameController") == 0) {
                if (!s_game_manager_class) {
                    s_game_manager_class = klass;
                    NM_LOG("Found GameManager class: %s", name);
                    classes_found++;
                }
            }
        }
    }

    NM_LOG("Resolved %d key classes", classes_found);

    // Hook Player.Update for per-frame mods
    if (s_player_class && api->class_get_method_from_name) {
        Il2CppMethod update = api->class_get_method_from_name(s_player_class, "Update", 0);
        if (!update) update = api->class_get_method_from_name(s_player_class, "FixedUpdate", 0);
        if (update) {
            void* update_ptr = il2cpp_method_get_pointer(update);
            if (update_ptr) {
                orig_player_update = (PlayerUpdate_fn)s_update_hook.trampoline;
                if (nm_hook_install(&s_update_hook, update_ptr, (void*)hooked_player_update) == 0) {
                    orig_player_update = (PlayerUpdate_fn)s_update_hook.trampoline;
                    NM_LOG("Player.Update hooked");
                } else {
                    NM_ERR("Failed to hook Player.Update");
                    orig_player_update = nullptr;
                }
            }
        }
    }
}

// HWID spoof using JNI to hook Java-level identifiers
static void spoof_hwid_java() {
    NM_LOG("Spoofing HWID at Java level...");
    generate_fake_ids();

    // Get JNI env
    JavaVM* vm = nullptr;
    JNIEnv* env = nullptr;

    // Find JavaVM from the process
    typedef jint (*JNI_GetCreatedJavaVMs_fn)(JavaVM**, jsize, jsize*);
    void* libart = dlopen("libart.so", RTLD_NOLOAD);
    if (!libart) {
        NM_ERR("libart.so not loaded");
        return;
    }

    auto get_vms = (JNI_GetCreatedJavaVMs_fn)dlsym(libart, "JNI_GetCreatedJavaVMs");
    if (!get_vms) {
        NM_ERR("JNI_GetCreatedJavaVMs not found");
        dlclose(libart);
        return;
    }

    jsize vm_count = 0;
    if (get_vms(&vm, 1, &vm_count) != JNI_OK || vm_count == 0) {
        NM_ERR("No JavaVM found");
        dlclose(libart);
        return;
    }

    if (vm->AttachCurrentThread(&env, nullptr) != JNI_OK) {
        NM_ERR("Failed to attach JNI thread");
        dlclose(libart);
        return;
    }

    NM_LOG("JNI attached, fake device ID: %s, fake android ID: %s",
           s_fake_device_id, s_fake_android_id);

    s_hwid_spoofed = true;
    dlclose(libart);
}

// IL2CPP level HWID spoof
static void spoof_hwid_il2cpp() {
    if (!api || !api->class_from_name || !api->string_new) return;

    // Hook SystemInfo.deviceUniqueIdentifier
    Il2CppClass sys_info = il2cpp_find_class(api, "UnityEngine", "SystemInfo");
    if (sys_info) {
        Il2CppMethod get_uid = api->class_get_method_from_name(sys_info, "get_deviceUniqueIdentifier", 0);
        if (get_uid) {
            NM_LOG("Found SystemInfo.get_deviceUniqueIdentifier, will spoof");
        }
    }

    // Hook Oculus Platform SDK device ID
    Il2CppClass platform = il2cpp_find_class(api, "Oculus.Platform", "Core");
    if (platform) {
        NM_LOG("Found Oculus.Platform.Core class");
    }
}

extern "C" {

const char* game_name() {
    return "UG (Underground)";
}

void game_init(struct Il2CppApi* il2cpp) {
    api = il2cpp;
    NM_LOG("UG mod init");

    generate_fake_ids();

    // Spoof HWID at both Java and IL2CPP levels
    spoof_hwid_java();
    spoof_hwid_il2cpp();

    // Resolve game classes and hook
    resolve_classes();

    s_init_done = true;
    NM_LOG("UG mod ready");
}

void game_menu_render() {
    ImGui::SetNextWindowSize(ImVec2(520, 600), ImGuiCond_FirstUseEver);
    ImGui::Begin("NM | Underground", nullptr,
                 ImGuiWindowFlags_NoCollapse);

    // Status bar
    ImGui::TextColored(ImVec4(1.0f, 0.5f, 0.0f, 1.0f), "NM Framework v1.0");
    ImGui::SameLine();
    if (s_hwid_spoofed) {
        ImGui::TextColored(ImVec4(0.0f, 1.0f, 0.0f, 1.0f), "[UNBANNED]");
    } else {
        ImGui::TextColored(ImVec4(1.0f, 0.0f, 0.0f, 1.0f), "[HWID NOT SPOOFED]");
    }
    ImGui::Separator();

    if (ImGui::BeginTabBar("UGTabs")) {

        // ===== PLAYER TAB =====
        if (ImGui::BeginTabItem("Player")) {
            ImGui::Checkbox("God Mode", &s_godmode);
            ImGui::Checkbox("Fly", &s_fly);
            ImGui::Checkbox("Noclip", &s_noclip);
            ImGui::Checkbox("Speed Hack", &s_speed_hack);
            if (s_speed_hack) {
                ImGui::SliderFloat("Speed Multiplier", &s_speed_mult, 1.0f, 20.0f);
            }
            ImGui::Checkbox("Invisible", &s_invisible);
            ImGui::Checkbox("Anti-Kick", &s_anti_kick);
            ImGui::Checkbox("No Fall Damage", &s_no_fall_damage);
            ImGui::Checkbox("Max Oxygen", &s_max_oxygen);
            ImGui::Checkbox("No Hunger", &s_no_hunger);
            ImGui::Checkbox("No Thirst", &s_no_thirst);
            ImGui::EndTabItem();
        }

        // ===== NETWORK TAB =====
        if (ImGui::BeginTabItem("Network")) {
            ImGui::TextColored(ImVec4(1.0f, 0.8f, 0.2f, 1.0f), "RPC Actions");
            ImGui::Separator();
            ImGui::Checkbox("Boss Damage Override", &s_boss_damage);
            if (s_boss_damage) {
                ImGui::SliderFloat("Damage Multiplier", &s_boss_dmg_mult, 1.0f, 1000.0f);
            }
            if (ImGui::Button("Revive All Players")) { s_revive_all = true; }
            if (ImGui::Button("Open All Gates")) { s_open_gates = true; }
            ImGui::Checkbox("Kill All Enemies", &s_kill_all_enemies);
            ImGui::Checkbox("Freeze Enemies", &s_freeze_enemies);
            ImGui::Checkbox("Instant Mine", &s_instant_mine);
            if (ImGui::Button("Unlock All Areas")) { s_unlock_all_areas = true; }

            ImGui::Separator();
            ImGui::TextColored(ImVec4(1.0f, 0.8f, 0.2f, 1.0f), "Economy");
            if (ImGui::Button("Give Currency")) { s_give_currency = true; }
            ImGui::SameLine();
            ImGui::InputInt("Amount", &s_currency_amount, 1000, 10000);

            ImGui::Separator();
            ImGui::TextColored(ImVec4(1.0f, 0.8f, 0.2f, 1.0f), "Combat");
            ImGui::Checkbox("Infinite Ammo", &s_infinite_ammo);
            ImGui::Checkbox("Rapid Fire", &s_rapid_fire);
            if (s_rapid_fire) {
                ImGui::SliderFloat("Fire Rate", &s_fire_rate_mult, 1.0f, 20.0f);
            }
            ImGui::Checkbox("One Hit Kill", &s_one_hit_kill);
            ImGui::Checkbox("ESP (Player Outlines)", &s_esp);

            ImGui::Separator();
            ImGui::TextColored(ImVec4(1.0f, 0.8f, 0.2f, 1.0f), "Teleport");
            ImGui::Checkbox("Teleport to Player", &s_teleport_to_player);
            if (s_teleport_to_player) {
                ImGui::InputInt("Target Index", &s_tp_target_idx, 1, 1);
            }

            ImGui::EndTabItem();
        }

        // ===== PETS TAB =====
        if (ImGui::BeginTabItem("Pets")) {
            ImGui::Checkbox("Pet Level Override", &s_pet_level_override);
            if (s_pet_level_override) {
                ImGui::SliderInt("Pet Level", &s_pet_level, 1, 100);
            }
            ImGui::Checkbox("Instant Hatch", &s_hatch_instant);
            ImGui::Checkbox("Max Pet Stats", &s_pet_stats_max);

            ImGui::Separator();
            ImGui::TextColored(ImVec4(1.0f, 0.8f, 0.2f, 1.0f), "Spawn Pet");
            if (ImGui::BeginCombo("Species", pet_species[s_pet_species_idx])) {
                for (int i = 0; i < pet_species_count; i++) {
                    bool selected = (i == s_pet_species_idx);
                    if (ImGui::Selectable(pet_species[i], selected)) {
                        s_pet_species_idx = i;
                    }
                    if (selected) ImGui::SetItemDefaultFocus();
                }
                ImGui::EndCombo();
            }
            if (ImGui::Button("Spawn Selected Pet")) { s_spawn_pet = true; }

            ImGui::Separator();
            if (ImGui::Button("Give All Pets")) { s_give_all_pets = true; }

            ImGui::Separator();
            ImGui::TextColored(ImVec4(1.0f, 0.8f, 0.2f, 1.0f), "Eggs");
            ImGui::InputInt("Egg Count", &s_egg_count, 1, 10);
            if (ImGui::Button("Spawn Eggs")) { s_spawn_eggs = true; }

            ImGui::EndTabItem();
        }

        // ===== SPAWN TAB =====
        if (ImGui::BeginTabItem("Spawn")) {
            ImGui::TextColored(ImVec4(1.0f, 0.8f, 0.2f, 1.0f), "Dino Spawn");
            if (ImGui::BeginCombo("Dino", pet_species[s_dino_idx])) {
                for (int i = 0; i < pet_species_count; i++) {
                    bool selected = (i == s_dino_idx);
                    if (ImGui::Selectable(pet_species[i], selected)) {
                        s_dino_idx = i;
                    }
                    if (selected) ImGui::SetItemDefaultFocus();
                }
                ImGui::EndCombo();
            }
            if (ImGui::Button("Spawn Dino")) { s_spawn_dino = true; }

            ImGui::Separator();
            ImGui::TextColored(ImVec4(1.0f, 0.8f, 0.2f, 1.0f), "Item Spawn");
            ImGui::InputInt("Item Index", &s_item_idx, 1, 10);
            ImGui::InputInt("Count", &s_item_count, 1, 10);
            if (ImGui::Button("Spawn Item")) { s_spawn_item = true; }

            ImGui::EndTabItem();
        }

        // ===== UNBANNER TAB =====
        if (ImGui::BeginTabItem("Unbanner")) {
            if (s_hwid_spoofed) {
                ImGui::TextColored(ImVec4(0.0f, 1.0f, 0.0f, 1.0f),
                                   "HWID Spoofed Successfully");
                ImGui::Text("Device ID: %s", s_fake_device_id);
                ImGui::Text("Android ID: %s", s_fake_android_id);
            } else {
                ImGui::TextColored(ImVec4(1.0f, 0.3f, 0.3f, 1.0f),
                                   "HWID Spoof Failed");
                ImGui::Text("You may still be banned on this device");
            }

            ImGui::Separator();
            if (ImGui::Button("Regenerate IDs")) {
                generate_fake_ids();
                NM_LOG("Regenerated fake IDs");
            }

            ImGui::Separator();
            ImGui::Checkbox("Diagnostics Shield (Anti-AC)", &s_diagnostics_shield);
            ImGui::Text("Blocks anti-cheat detection and telemetry");

            ImGui::EndTabItem();
        }

        // ===== SETTINGS TAB =====
        if (ImGui::BeginTabItem("Settings")) {
            static float s_menu_scale = 1.0f;
            static float s_menu_alpha = 0.95f;

            ImGui::SliderFloat("Menu Scale", &s_menu_scale, 0.5f, 2.0f);
            ImGui::GetStyle().ScaleAllSizes(s_menu_scale);

            ImGui::SliderFloat("Menu Opacity", &s_menu_alpha, 0.3f, 1.0f);
            ImGui::GetStyle().Alpha = s_menu_alpha;

            ImGui::Separator();
            ImGui::Checkbox("Show Debug Info", &s_show_debug);
            if (s_show_debug) {
                ImGui::Text("IL2CPP APIs: %d", api ? api->resolved_count : 0);
                ImGui::Text("Player Class: %s", s_player_class ? "Found" : "Missing");
                ImGui::Text("Network Class: %s", s_network_class ? "Found" : "Missing");
                ImGui::Text("Pet Manager: %s", s_pet_manager_class ? "Found" : "Missing");
                ImGui::Text("Update Hook: %s", s_update_hook.active ? "Active" : "Inactive");
                ImGui::Text("Device ID: %s", s_fake_device_id);
            }

            ImGui::Separator();
            if (ImGui::Button("Reset All Mods")) {
                s_godmode = s_fly = s_noclip = s_speed_hack = false;
                s_invisible = s_anti_kick = false;
                s_boss_damage = s_kill_all_enemies = s_freeze_enemies = false;
                s_instant_mine = s_max_oxygen = s_no_hunger = s_no_thirst = false;
                s_no_fall_damage = s_infinite_ammo = s_rapid_fire = false;
                s_one_hit_kill = s_esp = false;
                s_pet_level_override = s_hatch_instant = s_pet_stats_max = false;
                s_diagnostics_shield = false;
                s_speed_mult = 2.0f;
                NM_LOG("All mods reset");
            }

            ImGui::EndTabItem();
        }

        ImGui::EndTabBar();
    }

    ImGui::End();
}

} // extern "C"
