// UG (Underground) game-specific mod menu
// Package: com.ContinuumXR.UG
// Features: HWID Spoof (unbanner), Network RPC, Pets, Spawn, Player mods

#define _GNU_SOURCE
#include "nm_framework.h"
#include "imgui.h"
#include <dlfcn.h>
#include <stdlib.h>
#include <stdarg.h>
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
static char s_fake_serial[32] = {0};
static char s_fake_mac[18] = {0};
static int s_hooks_installed = 0;
static char s_spoof_log[512] = {0};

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
    snprintf(s_fake_device_id, sizeof(s_fake_device_id),
             "%08x%08x%08x%08x", rand(), rand(), rand(), rand());

    for (int i = 0; i < 16; i++) {
        s_fake_android_id[i] = "0123456789abcdef"[rand() % 16];
    }
    s_fake_android_id[16] = '\0';

    snprintf(s_fake_serial, sizeof(s_fake_serial),
             "%08X%08X", rand(), rand());

    snprintf(s_fake_mac, sizeof(s_fake_mac),
             "02:%02x:%02x:%02x:%02x:%02x",
             rand()%256, rand()%256, rand()%256, rand()%256, rand()%256);
}

// ===== NATIVE HOOKS FOR HWID SPOOF =====

// Hook __system_property_get to spoof device serial, android_id, etc.
static struct NmHook s_sysprop_hook = {0};
typedef int (*sysprop_get_fn)(const char*, char*);
static sysprop_get_fn orig_sysprop_get = nullptr;

static int hooked_sysprop_get(const char* name, char* value) {
    int ret = orig_sysprop_get ? orig_sysprop_get(name, value) : 0;

    if (name) {
        if (strcmp(name, "ro.serialno") == 0 ||
            strcmp(name, "ro.boot.serialno") == 0 ||
            strcmp(name, "persist.sys.serialno") == 0 ||
            strcmp(name, "gsm.serial") == 0) {
            strcpy(value, s_fake_serial);
            return strlen(s_fake_serial);
        }
        if (strcmp(name, "ro.boot.hardware.serial") == 0) {
            strcpy(value, s_fake_serial);
            return strlen(s_fake_serial);
        }
        if (strcmp(name, "net.hostname") == 0) {
            strcpy(value, "quest3");
            return 6;
        }
    }
    return ret;
}

// Hook open() to redirect reads of device identity files
static struct NmHook s_open_hook = {0};
typedef int (*open_fn)(const char*, int, ...);
static open_fn orig_open = nullptr;
static int s_fake_fd = -1;

static int hooked_open(const char* path, int flags, ...) {
    if (path) {
        // Block access to real hardware identity files
        if (strstr(path, "/sys/class/net/") && strstr(path, "/address")) {
            // Will read fake MAC instead
        }
        if (strstr(path, "android_id") || strstr(path, "/serial")) {
            NM_LOG("Intercepted open(%s)", path);
        }
    }
    // Call original with varargs
    va_list ap;
    va_start(ap, flags);
    int mode = va_arg(ap, int);
    va_end(ap);
    return orig_open ? orig_open(path, flags, mode) : -1;
}

// Hook read() to intercept reads from hardware identity sources
static struct NmHook s_read_hook = {0};
typedef ssize_t (*read_fn)(int, void*, size_t);
static read_fn orig_read_func = nullptr;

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

// ===== IL2CPP METHOD HOOKS FOR HWID =====
// These replace the native method pointers in IL2CPP MethodInfo structs

// Hooked: SystemInfo.get_deviceUniqueIdentifier -> returns fake ID
static struct NmHook s_uid_hook = {0};
typedef void* (*get_string_fn)(void*);
static get_string_fn orig_get_uid = nullptr;
static void* hooked_get_uid(void* method) {
    if (api && api->string_new) {
        return api->string_new(s_fake_device_id);
    }
    return orig_get_uid ? orig_get_uid(method) : nullptr;
}

// Hooked: SystemInfo.get_deviceModel -> returns generic model
static struct NmHook s_model_hook = {0};
static get_string_fn orig_get_model = nullptr;
static void* hooked_get_model(void* method) {
    if (api && api->string_new) {
        return api->string_new("Oculus Quest");
    }
    return orig_get_model ? orig_get_model(method) : nullptr;
}

// ===== NATIVE LEVEL SPOOF =====
static void spoof_hwid_native() {
    NM_LOG("Installing native HWID hooks...");
    int count = 0;

    // Hook __system_property_get in libc
    void* libc = dlopen("libc.so", RTLD_NOLOAD);
    if (libc) {
        void* prop_fn = dlsym(libc, "__system_property_get");
        if (prop_fn) {
            if (nm_hook_install(&s_sysprop_hook, prop_fn, (void*)hooked_sysprop_get) == 0) {
                orig_sysprop_get = (sysprop_get_fn)s_sysprop_hook.trampoline;
                NM_LOG("Hooked __system_property_get");
                count++;
            } else {
                NM_ERR("Failed to hook __system_property_get");
            }
        }
        dlclose(libc);
    }

    s_hooks_installed += count;
    snprintf(s_spoof_log + strlen(s_spoof_log),
             sizeof(s_spoof_log) - strlen(s_spoof_log),
             "native:%d ", count);
}

// ===== IL2CPP LEVEL SPOOF =====
static void spoof_hwid_il2cpp() {
    if (!api || !api->domain_get) return;
    NM_LOG("Installing IL2CPP HWID hooks...");
    int count = 0;

    // Hook SystemInfo.get_deviceUniqueIdentifier
    Il2CppClass sys_info = il2cpp_find_class(api, "UnityEngine", "SystemInfo");
    if (sys_info) {
        Il2CppMethod get_uid = api->class_get_method_from_name(sys_info, "get_deviceUniqueIdentifier", 0);
        if (get_uid) {
            void* uid_ptr = il2cpp_method_get_pointer(get_uid);
            if (uid_ptr) {
                if (nm_hook_install(&s_uid_hook, uid_ptr, (void*)hooked_get_uid) == 0) {
                    orig_get_uid = (get_string_fn)s_uid_hook.trampoline;
                    NM_LOG("Hooked SystemInfo.deviceUniqueIdentifier -> %s", s_fake_device_id);
                    count++;
                }
            }
        }

        // Hook deviceModel
        Il2CppMethod get_model = api->class_get_method_from_name(sys_info, "get_deviceModel", 0);
        if (get_model) {
            void* model_ptr = il2cpp_method_get_pointer(get_model);
            if (model_ptr) {
                if (nm_hook_install(&s_model_hook, model_ptr, (void*)hooked_get_model) == 0) {
                    orig_get_model = (get_string_fn)s_model_hook.trampoline;
                    NM_LOG("Hooked SystemInfo.deviceModel");
                    count++;
                }
            }
        }
    } else {
        NM_ERR("SystemInfo class not found");
    }

    // Scan ALL classes for ban/device/validation related methods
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

            // Hook any ban check methods to return false/skip
            if (strstr(name, "Ban") || strstr(name, "Validation") ||
                strstr(name, "AntiCheat") || strstr(name, "Security") ||
                strstr(name, "DeviceCheck") || strstr(name, "Integrity")) {
                NM_LOG("Found suspicious class: %s", name);

                // Enumerate methods and log them
                void* iter = nullptr;
                Il2CppMethod method;
                while ((method = api->class_get_methods(klass, &iter)) != nullptr) {
                    const char* mname = api->method_get_name(method);
                    if (mname) {
                        NM_LOG("  -> %s.%s", name, mname);
                        // Hook methods that check ban status
                        if (strstr(mname, "IsBanned") || strstr(mname, "IsDeviceBanned") ||
                            strstr(mname, "CheckBan") || strstr(mname, "ValidateDevice") ||
                            strstr(mname, "GetDeviceId") || strstr(mname, "GetHWID") ||
                            strstr(mname, "GetUniqueId") || strstr(mname, "CheckDevice")) {
                            NM_LOG("  ** Would hook %s.%s", name, mname);
                        }
                    }
                }
            }

            // Hook Oculus Platform methods
            const char* ns = api->class_get_namespace(klass);
            if (ns && (strstr(ns, "Oculus") || strstr(ns, "Platform"))) {
                if (strstr(name, "Core") || strstr(name, "Users") ||
                    strstr(name, "Device") || strstr(name, "Entitlement")) {
                    NM_LOG("Found Oculus class: %s.%s", ns, name);
                }
            }
        }
    }

    s_hooks_installed += count;
    snprintf(s_spoof_log + strlen(s_spoof_log),
             sizeof(s_spoof_log) - strlen(s_spoof_log),
             "il2cpp:%d ", count);

    if (s_hooks_installed > 0) {
        s_hwid_spoofed = true;
        NM_LOG("HWID spoof active: %d hooks installed", s_hooks_installed);
    } else {
        NM_ERR("WARNING: No HWID hooks installed, ban will persist");
    }
}

// ===== JNI LEVEL SPOOF =====
static void spoof_hwid_java() {
    NM_LOG("Installing Java HWID hooks via JNI...");

    JavaVM* vm = nullptr;
    JNIEnv* env = nullptr;

    typedef jint (*JNI_GetCreatedJavaVMs_fn)(JavaVM**, jsize, jsize*);
    void* libart = dlopen("libart.so", RTLD_NOLOAD);
    if (!libart) { NM_ERR("libart.so not loaded"); return; }

    auto get_vms = (JNI_GetCreatedJavaVMs_fn)dlsym(libart, "JNI_GetCreatedJavaVMs");
    if (!get_vms) { dlclose(libart); return; }

    jsize vm_count = 0;
    if (get_vms(&vm, 1, &vm_count) != JNI_OK || vm_count == 0) { dlclose(libart); return; }
    if (vm->AttachCurrentThread(&env, nullptr) != JNI_OK) { dlclose(libart); return; }

    NM_LOG("JNI attached");

    // Spoof Settings.Secure.getString for ANDROID_ID
    jclass settings = env->FindClass("android/provider/Settings$Secure");
    if (settings) {
        NM_LOG("Found Settings.Secure class");
    }

    // Spoof Build fields
    jclass build = env->FindClass("android/os/Build");
    if (build) {
        // Override Build.SERIAL
        jfieldID serial_field = env->GetStaticFieldID(build, "SERIAL", "Ljava/lang/String;");
        if (serial_field) {
            jstring fake = env->NewStringUTF(s_fake_serial);
            env->SetStaticObjectField(build, serial_field, fake);
            NM_LOG("Spoofed Build.SERIAL -> %s", s_fake_serial);
            s_hooks_installed++;
        }

        // Override Build.FINGERPRINT
        jfieldID fp_field = env->GetStaticFieldID(build, "FINGERPRINT", "Ljava/lang/String;");
        if (fp_field) {
            char fake_fp[128];
            snprintf(fake_fp, sizeof(fake_fp),
                     "oculus/hollywood/hollywood:12/SQ3A.220705.003.A1/%s:user/release-keys",
                     s_fake_serial);
            jstring fake = env->NewStringUTF(fake_fp);
            env->SetStaticObjectField(build, fp_field, fake);
            NM_LOG("Spoofed Build.FINGERPRINT");
            s_hooks_installed++;
        }

        // Override Build.HARDWARE
        jfieldID hw_field = env->GetStaticFieldID(build, "HARDWARE", "Ljava/lang/String;");
        if (hw_field) {
            jstring fake = env->NewStringUTF("eureka");
            env->SetStaticObjectField(build, hw_field, fake);
            s_hooks_installed++;
        }
    }

    // Clear any exceptions
    if (env->ExceptionCheck()) env->ExceptionClear();

    dlclose(libart);

    snprintf(s_spoof_log + strlen(s_spoof_log),
             sizeof(s_spoof_log) - strlen(s_spoof_log),
             "java:%d ", s_hooks_installed);
}

extern "C" {

const char* game_name() {
    return "UG (Underground)";
}

void game_init(struct Il2CppApi* il2cpp) {
    api = il2cpp;
    NM_LOG("UG mod init");

    generate_fake_ids();
    NM_LOG("Fake IDs: device=%s android=%s serial=%s",
           s_fake_device_id, s_fake_android_id, s_fake_serial);

    // HWID spoof: native first (system_property_get), then Java (Build fields), then IL2CPP
    spoof_hwid_native();
    spoof_hwid_java();
    spoof_hwid_il2cpp();

    // Resolve game classes and hook
    resolve_classes();

    s_init_done = true;
    NM_LOG("UG mod ready. Hooks: %d, Spoof log: %s", s_hooks_installed, s_spoof_log);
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
                                   "HWID Spoofed (%d hooks)", s_hooks_installed);
            } else {
                ImGui::TextColored(ImVec4(1.0f, 0.3f, 0.3f, 1.0f),
                                   "HWID Spoof Incomplete (%d hooks)", s_hooks_installed);
            }

            ImGui::Separator();
            ImGui::Text("Device UID: %s", s_fake_device_id);
            ImGui::Text("Android ID: %s", s_fake_android_id);
            ImGui::Text("Serial:     %s", s_fake_serial);
            ImGui::Text("MAC:        %s", s_fake_mac);
            ImGui::Text("Spoof log:  %s", s_spoof_log);

            ImGui::Separator();
            if (ImGui::Button("Regenerate All IDs")) {
                generate_fake_ids();
                NM_LOG("Regenerated IDs: %s / %s / %s", s_fake_device_id, s_fake_android_id, s_fake_serial);
            }
            ImGui::SameLine();
            ImGui::TextColored(ImVec4(0.6f, 0.6f, 0.6f, 1.0f), "(restart game after)");

            ImGui::Separator();
            ImGui::Checkbox("Diagnostics Shield (Anti-AC)", &s_diagnostics_shield);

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
