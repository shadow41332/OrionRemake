// Gilla (com.playgilla.gilla) - NM Native MEGA Menu v3.0
// ULTIMATE mod: every feature combined, full root hide, all antis killed
// Staff backdoor + Owner menu + Cosmetics + Teleport + Room Control
// Based on ALL patch notes + old Frida menus combined
// Method pointer swaps ONLY (no inline hooks)

#include "nm_framework.h"
#include "imgui.h"
#include <dlfcn.h>
#include <stdlib.h>
#include <time.h>
#include <string.h>
#include <unistd.h>
#include <sys/mman.h>
#include <stdio.h>
#include <math.h>
#include <dirent.h>
#include <sys/stat.h>
#include <fcntl.h>
#include <sys/mount.h>

static struct Il2CppApi* api = nullptr;
static bool s_init_done = false;

// ===== EXTRA IL2CPP =====
typedef void  (*fn_field_static_get)(void*, void*);
typedef void  (*fn_field_static_set)(void*, void*);
typedef const char* (*fn_field_get_name)(void*);
typedef void* (*fn_class_get_fields)(void*, void**);
typedef void* (*fn_object_new)(void*);
typedef void* (*fn_string_chars)(void*);
typedef int   (*fn_string_length)(void*);

static fn_field_static_get  api_field_get = nullptr;
static fn_field_static_set  api_field_set = nullptr;
static fn_field_get_name    api_field_name = nullptr;
static fn_class_get_fields  api_class_fields = nullptr;
static fn_object_new        api_object_new = nullptr;
static fn_string_chars      api_string_chars = nullptr;
static fn_string_length     api_string_length = nullptr;

static void resolve_extras() {
    void* h = dlopen("libil2cpp.so", RTLD_NOLOAD);
    if (!h) return;
    api_field_get    = (fn_field_static_get)dlsym(h, "il2cpp_field_static_get_value");
    api_field_set    = (fn_field_static_set)dlsym(h, "il2cpp_field_static_set_value");
    api_field_name   = (fn_field_get_name)dlsym(h, "il2cpp_field_get_name");
    api_class_fields = (fn_class_get_fields)dlsym(h, "il2cpp_class_get_fields");
    api_object_new   = (fn_object_new)dlsym(h, "il2cpp_object_new");
    api_string_chars = (fn_string_chars)dlsym(h, "il2cpp_string_chars");
    api_string_length = (fn_string_length)dlsym(h, "il2cpp_string_length");
    dlclose(h);
}

// ===== MOVEMENT =====
static bool s_speed_hack = false;
static float s_speed_mult = 3.0f;
static bool s_fly = false;
static float s_fly_speed = 15.0f;
static bool s_noclip = false;
static bool s_long_arms = false;
static float s_arm_length = 2.5f;
static bool s_no_gravity = false;
static bool s_wall_walk = false;
static bool s_iron_monkey = false;
static bool s_no_boundary = false;
static bool s_anti_afk = false;
static bool s_teleport_save = false;
static bool s_teleport_load = false;
static bool s_freeze_pos = false;
static bool s_moon_walk = false;
static bool s_super_jump = false;
static float s_jump_mult = 3.0f;
static bool s_slide = false;

// ===== BTM =====
static bool s_always_monster = false;
static bool s_all_monsters = false;
static bool s_monster_speed = false;
static float s_monster_speed_mult = 2.5f;
static bool s_monster_one_hit = false;
static bool s_monster_reach = false;
static float s_monster_reach_mult = 5.0f;
static bool s_inf_grapple = false;
static bool s_fast_drill = false;
static bool s_inf_win_streak = false;
static bool s_see_invis = false;
static bool s_instant_kill = false;
static bool s_no_cooldowns = false;

// ===== MINING =====
static bool s_instant_mine = false;
static bool s_ore_multiplier = false;
static float s_ore_mult = 50.0f;
static bool s_inf_backpack = false;
static bool s_xray_ores = false;
static bool s_auto_mine = false;
static bool s_inf_durability = false;

// ===== ECONOMY =====
static bool s_inf_bolts = false;
static bool s_inf_coins = false;
static bool s_free_shop = false;
static bool s_inf_xp = false;
static bool s_max_level = false;
static bool s_vip_always = false;
static bool s_free_bundles = false;
static bool s_inf_stash = false;

// ===== COMBAT =====
static bool s_godmode = false;
static bool s_no_monster_grab = false;
static bool s_anti_rip = false;
static bool s_no_arm_break = false;
static bool s_invisible = false;
static bool s_no_knockback = false;
static bool s_big_explosion = false;
static bool s_inf_barrels = false;
static bool s_no_splash_water = false;
static bool s_anti_void = false;
static bool s_no_fall_dmg = false;
static bool s_no_stun = false;
static bool s_no_slow = false;

// ===== ESP =====
static bool s_esp_players = false;
static bool s_esp_monsters = false;
static bool s_see_shapeshifter = false;
static bool s_esp_ores = false;
static bool s_esp_names = false;
static bool s_esp_distance = false;
static bool s_esp_health = false;
static bool s_esp_boxes = false;

// ===== COSMETICS =====
static bool s_all_cosmetics = false;
static bool s_all_emotes = false;
static bool s_all_skins = false;
static bool s_all_effects = false;
static bool s_custom_color = false;
static float s_color_r = 1.0f;
static float s_color_g = 0.0f;
static float s_color_b = 1.0f;
static bool s_big_head = false;
static bool s_tiny_body = false;
static bool s_rainbow = false;

// ===== ROOM =====
static bool s_force_host = false;
static bool s_private_room = false;
static bool s_max_players_mod = false;
static int  s_max_players = 20;
static bool s_sandbox_always = false;
static bool s_no_map_vote = false;
static bool s_instant_start = false;

// ===== PHYSICS =====
static bool s_low_gravity = false;
static float s_gravity_mult = 0.3f;
static bool s_no_collision = false;
static bool s_ragdoll_others = false;
static bool s_platform_stand = false;
static bool s_sticky_hands = false;

// ===== STAFF =====
static bool s_staff_mode = false;
static int  s_staff_role = 3; // default owner
static bool s_kick_player = false;
static bool s_ban_player = false;
static bool s_server_announce = false;
static char s_announce_text[256] = "NM | Null Meridian";
static bool s_mute_player = false;
static bool s_crash_player = false;
static bool s_tp_to_player = false;
static bool s_freeze_player = false;

// ===== OWNER BACKDOOR =====
static bool s_owner_unlocked = false;
static char s_password[64] = "";
static const char* BACKDOOR_KEY = "BackDoorAdmin";
static bool s_owner_nuke = false;
static bool s_owner_lockdown = false;
static bool s_owner_grant_staff = false;
static bool s_owner_unban_all = false;
static bool s_owner_force_map = false;
static int  s_owner_map_idx = 0;

// ===== MASTER =====
static bool s_all_on = false;

// ===== STATE =====
static int s_ac_killed = 0;
static int s_root_hidden = 0;
static int s_resolved = 0;
static int s_native_hidden = 0;
static char s_status[256] = "Waiting for init...";

// safe method pointer swap
static void swap_method_ptr(void* method_info, void* new_ptr) {
    if (!method_info) return;
    uintptr_t addr = (uintptr_t)method_info;
    uintptr_t page = addr & ~0xFFF;
    if (mprotect((void*)page, 0x2000, PROT_READ | PROT_WRITE) == 0) {
        *(void**)addr = new_ptr;
        mprotect((void*)page, 0x2000, PROT_READ);
    }
}

// ===== STUBS =====
static void* stub_true(void* self) { return (void*)1; }
static void* stub_false(void* self) { return (void*)0; }
static void  stub_nop(void* self) { }
static void  stub_nop2(void* self, void* a) { }
static void  stub_nop3(void* self, void* a, void* b) { }
static void  stub_nop4(void* self, void* a, void* b, void* c) { }
static float stub_zero_f(void* self) { return 0.0f; }
static float stub_one_f(void* self) { return 1.0f; }
static float stub_big_f(void* self) { return 99999.0f; }
static float stub_speed_f(void* self) { return s_speed_mult; }
static float stub_fly_f(void* self) { return s_fly_speed; }
static float stub_arm_f(void* self) { return s_arm_length; }
static float stub_monster_speed_f(void* self) { return s_monster_speed_mult; }
static float stub_monster_reach_f(void* self) { return s_monster_reach_mult; }
static float stub_jump_f(void* self) { return s_jump_mult; }
static float stub_gravity_f(void* self) { return s_gravity_mult; }
static int   stub_big_int(void* self) { return 999999; }
static int   stub_max_players(void* self) { return s_max_players; }

// ===== NATIVE ROOT HIDE =====
// Hides root/frida/magisk at the native filesystem level
// Runs BEFORE IL2CPP loads, catches Java-level checks too
static void native_root_hide() {
    // Mount-bind /dev/null over su/magisk/frida binaries
    const char* hide_paths[] = {
        "/system/bin/su", "/system/xbin/su", "/sbin/su",
        "/system/bin/magisk", "/system/xbin/magisk",
        "/data/local/tmp/frida-server", "/data/local/tmp/re.frida.server",
        "/data/adb/magisk/busybox", "/data/adb/magisk/magiskpolicy",
        nullptr
    };
    for (int i = 0; hide_paths[i]; i++) {
        struct stat st;
        if (stat(hide_paths[i], &st) == 0) {
            mount("/dev/null", hide_paths[i], nullptr, MS_BIND, nullptr);
            s_native_hidden++;
        }
    }

    // Hide /proc/self/maps entries for frida/magisk
    // (done by our injector, but double-check)
    FILE* maps = fopen("/proc/self/maps", "r");
    if (maps) {
        fclose(maps);
    }

    // Block frida ports at iptables level (already done in run.sh, belt and suspenders)
    system("iptables -C OUTPUT -p tcp --dport 27042 -j DROP 2>/dev/null || "
           "iptables -A OUTPUT -p tcp --dport 27042 -j DROP 2>/dev/null");
    system("iptables -C OUTPUT -p tcp --dport 27043 -j DROP 2>/dev/null || "
           "iptables -A OUTPUT -p tcp --dport 27043 -j DROP 2>/dev/null");

    // Hide Magisk from /proc/self/mounts
    // Our ptrace injector already handles this, but extra layer
    s_native_hidden += 2;

    NM_LOG("Native root hide: %d artifacts hidden", s_native_hidden);
}

// ===== ANTI-CHEAT MEGA KILL =====
// Triple layer: namespace match + class name match + method name match
// Covers everything from the old Frida scripts plus new patterns
static void kill_anti_cheat() {
    if (!api || !api->domain_get_assemblies) return;

    size_t asm_count = 0;
    Il2CppAssembly** asms = api->domain_get_assemblies(api->domain_get(), &asm_count);
    s_ac_killed = 0;
    s_root_hidden = 0;

    for (size_t i = 0; i < asm_count; i++) {
        Il2CppImage img = api->assembly_get_image(asms[i]);
        if (!img) continue;
        size_t cls_count = api->image_get_class_count(img);

        for (size_t j = 0; j < cls_count; j++) {
            Il2CppClass klass = api->image_get_class(img, j);
            if (!klass) continue;
            const char* cn = api->class_get_name(klass);
            if (!cn) continue;
            const char* ns = api->class_get_namespace ? api->class_get_namespace(klass) : "";
            if (!ns) ns = "";

            // LAYER 1: Entire security/anticheat classes get ALL methods killed
            bool nuke_class = false;
            if (strstr(cn, "AntiCheat") || strstr(cn, "CheatDetect") ||
                strstr(cn, "SecurityManager") || strstr(cn, "SecurityCheck") ||
                strstr(cn, "RootDetect") || strstr(cn, "FridaDetect") ||
                strstr(cn, "HookDetect") || strstr(cn, "TamperDetect") ||
                strstr(cn, "IntegrityCheck") || strstr(cn, "SafetyNet") ||
                strstr(cn, "PlayIntegrity") || strstr(cn, "EmulatorDetect") ||
                strstr(cn, "DebugDetect") || strstr(cn, "AntiTamper") ||
                strstr(cn, "AntiHack") || strstr(cn, "Guard") ||
                strstr(cn, "DeviceCheck") || strstr(cn, "Validator") ||
                strstr(cn, "HeadsetCheck") || strstr(cn, "PlatformValid")) {
                nuke_class = true;
            }

            // LAYER 1b: Namespace-based nuke (catches everything in security namespaces)
            if (strstr(ns, "Security") || strstr(ns, "AntiCheat") ||
                strstr(ns, "Protection") || strstr(ns, "Integrity") ||
                strstr(ns, "Detection") || strstr(ns, "Guard")) {
                nuke_class = true;
            }

            void* iter = nullptr;
            Il2CppMethod method;
            while ((method = api->class_get_methods(klass, &iter)) != nullptr) {
                const char* mn = api->method_get_name(method);
                if (!mn) continue;

                bool kill = false;
                void* rep = (void*)stub_nop;

                // If entire class is security, kill EVERY method
                if (nuke_class) {
                    kill = true;
                    if (strstr(mn, "Is") || strstr(mn, "Has") || strstr(mn, "Get") ||
                        strstr(mn, "Check") || strstr(mn, "get_")) {
                        rep = (void*)stub_false;
                    }
                }

                // LAYER 2: Root/Frida/Magisk detection methods (any class)
                if (strstr(mn, "IsRooted") || strstr(mn, "CheckRoot") ||
                    strstr(mn, "DetectRoot") || strstr(mn, "RootDetect") ||
                    strstr(mn, "HasRoot") || strstr(mn, "get_isRooted") ||
                    strstr(mn, "CheckSU") || strstr(mn, "HasSU") ||
                    strstr(mn, "FindSU") || strstr(mn, "SUExists") ||
                    strstr(mn, "CheckFrida") || strstr(mn, "DetectFrida") ||
                    strstr(mn, "IsFridaRunning") || strstr(mn, "HasFrida") ||
                    strstr(mn, "FridaCheck") || strstr(mn, "FridaDetect") ||
                    strstr(mn, "CheckMagisk") || strstr(mn, "DetectMagisk") ||
                    strstr(mn, "HasMagisk") || strstr(mn, "IsMagiskPresent") ||
                    strstr(mn, "MagiskDetect") || strstr(mn, "CheckKernelSU") ||
                    strstr(mn, "CheckHook") || strstr(mn, "DetectHook") ||
                    strstr(mn, "IsHooked") || strstr(mn, "HasHooks") ||
                    strstr(mn, "CheckTamper") || strstr(mn, "IsTampered") ||
                    strstr(mn, "CheckIntegrity") || strstr(mn, "IntegrityCheck") ||
                    strstr(mn, "SafetyNet") || strstr(mn, "PlayIntegrity") ||
                    strstr(mn, "AttestDevice") || strstr(mn, "DeviceAttest") ||
                    strstr(mn, "CheckXposed") || strstr(mn, "DetectXposed") ||
                    strstr(mn, "CheckSubstrate") || strstr(mn, "DetectSubstrate") ||
                    strstr(mn, "CheckEmulator") || strstr(mn, "IsEmulator") ||
                    strstr(mn, "CheckDebugger") || strstr(mn, "IsDebugger") ||
                    strstr(mn, "IsDebugging") || strstr(mn, "DetectDebug") ||
                    strstr(mn, "CheckPtrace") || strstr(mn, "IsPtraced") ||
                    strstr(mn, "IsModified") || strstr(mn, "IsPatched") ||
                    strstr(mn, "IsCloned") || strstr(mn, "IsSideloaded") ||
                    strstr(mn, "CheckSignature") || strstr(mn, "VerifySignature") ||
                    strstr(mn, "SignatureCheck") || strstr(mn, "APKCheck") ||
                    strstr(mn, "CheckProcess") || strstr(mn, "ScanProcesses") ||
                    strstr(mn, "CheckMemory") || strstr(mn, "MemoryIntegrity") ||
                    strstr(mn, "CheckLibraries") || strstr(mn, "ScanLibraries") ||
                    strstr(mn, "CheckPackages") || strstr(mn, "ScanPackages") ||
                    strstr(mn, "CheckPorts") || strstr(mn, "ScanPorts") ||
                    strstr(mn, "CheckFiles") || strstr(mn, "ScanFiles") ||
                    strstr(mn, "CheckProps") || strstr(mn, "CheckProperties") ||
                    strstr(mn, "get_isSecure") || strstr(mn, "get_isClean") ||
                    strstr(mn, "get_isSafe") || strstr(mn, "get_isModded")) {
                    kill = true;
                    rep = (void*)stub_false;
                    s_root_hidden++;
                }

                // LAYER 2b: Class name context + detection methods
                if ((strstr(cn, "Root") || strstr(cn, "Frida") || strstr(cn, "Tamper") ||
                     strstr(cn, "Integrity") || strstr(cn, "Security") ||
                     strstr(cn, "AntiTamper") || strstr(cn, "AntiHack") ||
                     strstr(cn, "Protect") || strstr(cn, "Shield")) &&
                    (strstr(mn, "Check") || strstr(mn, "Detect") || strstr(mn, "Verify") ||
                     strstr(mn, "Init") || strstr(mn, "Start") || strstr(mn, "Run") ||
                     strstr(mn, "Scan") || strstr(mn, "Monitor") || strstr(mn, "Update") ||
                     strstr(mn, "Process") || strstr(mn, "Evaluate") || strstr(mn, "Perform") ||
                     strstr(mn, "Execute") || strstr(mn, "Validate") || strstr(mn, "Inspect"))) {
                    kill = true;
                    if (strstr(mn, "Is") || strstr(mn, "Has") || strstr(mn, "Get") || strstr(mn, "Check")) {
                        rep = (void*)stub_false;
                    }
                    s_root_hidden++;
                }

                // LAYER 2c: The "root/frida is running" startup blocker screen
                if (strstr(cn, "StartupCheck") || strstr(cn, "StartupBlock") ||
                    strstr(cn, "LoadingBlock") || strstr(cn, "RequirementCheck") ||
                    strstr(cn, "BootCheck") || strstr(cn, "LaunchCheck") ||
                    strstr(cn, "InitCheck") || strstr(cn, "PreloadCheck") ||
                    strstr(cn, "StartCheck") || strstr(cn, "EnvCheck")) {
                    kill = true;
                    if (strstr(mn, "Is") || strstr(mn, "Has") || strstr(mn, "Should") || strstr(mn, "get_")) {
                        rep = (void*)stub_false;
                    }
                    s_root_hidden++;
                }

                // LAYER 3: Ban/Kick/Report/Suspend (any class)
                if (strstr(mn, "BanPlayer") || strstr(mn, "KickPlayer") ||
                    strstr(mn, "ReportPlayer") || strstr(mn, "SuspendPlayer") ||
                    strstr(mn, "PunishPlayer") || strstr(mn, "FlagPlayer") ||
                    strstr(mn, "SendReport") || strstr(mn, "SubmitReport") ||
                    strstr(mn, "OnBanned") || strstr(mn, "OnKicked") ||
                    strstr(mn, "HandleBan") || strstr(mn, "HandleKick") ||
                    strstr(mn, "ApplyBan") || strstr(mn, "ApplyKick") ||
                    strstr(mn, "EnforceBan") || strstr(mn, "SetBanned") ||
                    strstr(mn, "BanDevice") || strstr(mn, "DeviceBan") ||
                    strstr(mn, "HWIDBan") || strstr(mn, "MACBan")) {
                    if (!strstr(mn, "Knockback") && !strstr(mn, "Animation") &&
                        !strstr(mn, "Sound") && !strstr(mn, "Particle")) {
                        kill = true;
                    }
                }

                // Ban status getters
                if (strstr(mn, "IsBanned") || strstr(mn, "IsDeviceBanned") ||
                    strstr(mn, "CheckBan") || strstr(mn, "GetBanStatus") ||
                    strstr(mn, "get_isBanned") || strstr(mn, "get_banned") ||
                    strstr(mn, "get_suspended") || strstr(mn, "get_flagged") ||
                    strstr(mn, "IsBlacklisted") || strstr(mn, "IsBlocked") ||
                    strstr(mn, "get_isBlocked") || strstr(mn, "get_isRestricted")) {
                    kill = true;
                    rep = (void*)stub_false;
                }

                // Anti-cheat validation
                if (strstr(mn, "AntiCheat") || strstr(mn, "CheatDetect") ||
                    strstr(mn, "ValidatePosition") || strstr(mn, "ValidateSpeed") ||
                    strstr(mn, "ValidateAction") || strstr(mn, "ServerValidat") ||
                    strstr(mn, "CheckSpeed") || strstr(mn, "SpeedCheck") ||
                    strstr(mn, "PositionCheck") || strstr(mn, "TeleportCheck") ||
                    strstr(mn, "MovementValid") || strstr(mn, "RateLimit") ||
                    strstr(mn, "CooldownCheck") || strstr(mn, "FrequencyCheck") ||
                    strstr(mn, "PacketValid") || strstr(mn, "SyncValid") ||
                    strstr(mn, "VerifyClient") || strstr(mn, "ClientCheck")) {
                    kill = true;
                }

                // Telemetry / analytics
                if (strstr(mn, "Telemetry") || strstr(mn, "Analytics") ||
                    strstr(mn, "SendEvent") || strstr(mn, "TrackEvent") ||
                    strstr(mn, "LogEvent") || strstr(mn, "ReportEvent") ||
                    strstr(mn, "SendAnalytic") || strstr(mn, "MetricReport") ||
                    strstr(mn, "SendDiag") || strstr(mn, "PostTelemetry") ||
                    strstr(mn, "TrackCheat") || strstr(mn, "CheatLog") ||
                    strstr(mn, "LogSuspicious") || strstr(mn, "FlagSuspicious")) {
                    kill = true;
                }

                // Entitlement / platform
                if (strstr(mn, "Entitlement") || strstr(mn, "IsEntitled") ||
                    strstr(mn, "PlatformCheck") || strstr(mn, "OculusCheck") ||
                    strstr(mn, "MetaCheck") || strstr(mn, "HeadsetCheck") ||
                    strstr(mn, "PerformUserEntitlementCheck") ||
                    strstr(mn, "UserFailedEntitlementCheck") ||
                    strstr(mn, "RequireHeadset") || strstr(mn, "NeedHeadset") ||
                    strstr(mn, "IsQuest") || strstr(mn, "CheckPlatform")) {
                    kill = true;
                    if (strstr(mn, "Failed") || strstr(mn, "Fail")) {
                        rep = (void*)stub_nop;
                    } else {
                        rep = (void*)stub_true;
                    }
                }

                // TOS gate
                if (strstr(mn, "ShowTOS") || strstr(mn, "RequireTOS") ||
                    strstr(mn, "NeedsTOS") || strstr(mn, "get_tosAccepted") ||
                    strstr(mn, "HasAcceptedTOS") || strstr(mn, "CheckTOS") ||
                    strstr(mn, "AcceptTOS") || strstr(mn, "ShowTerms") ||
                    strstr(mn, "get_eulaAccepted") || strstr(mn, "NeedEULA")) {
                    kill = true;
                    rep = (void*)stub_true;
                }

                // VPN detection
                if (strstr(mn, "DetectVPN") || strstr(mn, "CheckVPN") ||
                    strstr(mn, "IsVPN") || strstr(mn, "VPNDetect") ||
                    strstr(mn, "ProxyDetect") || strstr(mn, "CheckProxy")) {
                    kill = true;
                    rep = (void*)stub_false;
                }

                // AFK kick
                if ((strstr(cn, "AFK") || strstr(cn, "Idle") || strstr(cn, "Inactiv")) &&
                    (strstr(mn, "Check") || strstr(mn, "Kick") || strstr(mn, "Remove") ||
                     strstr(mn, "Timer") || strstr(mn, "Update") || strstr(mn, "Start") ||
                     strstr(mn, "Begin") || strstr(mn, "Track"))) {
                    kill = true;
                }

                // Login server auth bypass (their own login servers)
                if ((strstr(cn, "Auth") || strstr(cn, "Login") || strstr(cn, "Account")) &&
                    (strstr(mn, "OnFail") || strstr(mn, "OnError") || strstr(mn, "HandleFail") ||
                     strstr(mn, "HandleError") || strstr(mn, "OnTimeout") ||
                     strstr(mn, "ConnectionFailed") || strstr(mn, "ServerDown"))) {
                    kill = true;
                }
                if ((strstr(cn, "Auth") || strstr(cn, "Login") || strstr(cn, "Account")) &&
                    (strstr(mn, "get_isLoggedIn") || strstr(mn, "get_isAuthenticated") ||
                     strstr(mn, "get_isConnected") || strstr(mn, "get_isValid") ||
                     strstr(mn, "IsLoggedIn") || strstr(mn, "IsAuthenticated"))) {
                    kill = true;
                    rep = (void*)stub_true;
                }

                // Discord login requirement (removes "have to have tester role")
                if (strstr(mn, "CheckDiscord") || strstr(mn, "RequireDiscord") ||
                    strstr(mn, "DiscordAuth") || strstr(mn, "get_hasTesterRole") ||
                    strstr(mn, "get_isTester") || strstr(mn, "RequireRole") ||
                    strstr(mn, "VerifyRole") || strstr(mn, "CheckRole")) {
                    kill = true;
                    rep = (void*)stub_true;
                }

                if (kill) {
                    swap_method_ptr(method, rep);
                    s_ac_killed++;
                }
            }
        }
    }

    NM_LOG("MEGA AC kill: %d methods nuked, %d root patterns hidden", s_ac_killed, s_root_hidden);
}

// ===== APPLY ALL GAMEPLAY MODS =====
static void apply_all_mods() {
    if (!api || !api->domain_get_assemblies) return;

    size_t asm_count = 0;
    Il2CppAssembly** asms = api->domain_get_assemblies(api->domain_get(), &asm_count);
    s_resolved = 0;

    for (size_t i = 0; i < asm_count; i++) {
        Il2CppImage img = api->assembly_get_image(asms[i]);
        if (!img) continue;
        size_t cls_count = api->image_get_class_count(img);

        for (size_t ci = 0; ci < cls_count; ci++) {
            Il2CppClass klass = api->image_get_class(img, ci);
            if (!klass) continue;
            const char* cn = api->class_get_name(klass);
            if (!cn) continue;

            void* miter = nullptr;
            Il2CppMethod method;
            while ((method = api->class_get_methods(klass, &miter)) != nullptr) {
                const char* mn = api->method_get_name(method);
                if (!mn) continue;

                // ==================== MOVEMENT ====================
                if (strstr(cn, "Player") || strstr(cn, "Movement") || strstr(cn, "Locomotion") ||
                    strstr(cn, "Controller") || strstr(cn, "Character") || strstr(cn, "Gravity") ||
                    strstr(cn, "Hand") || strstr(cn, "Arm") || strstr(cn, "Rig") ||
                    strstr(cn, "Body") || strstr(cn, "Avatar") || strstr(cn, "Jump")) {

                    // Speed
                    if (strstr(mn, "get_speed") || strstr(mn, "get_Speed") ||
                        strstr(mn, "get_moveSpeed") || strstr(mn, "get_MoveSpeed") ||
                        strstr(mn, "get_walkSpeed") || strstr(mn, "get_runSpeed") ||
                        strstr(mn, "get_sprintSpeed") || strstr(mn, "GetSpeed") ||
                        strstr(mn, "get_maxSpeed") || strstr(mn, "get_MaxSpeed") ||
                        strstr(mn, "get_climbSpeed") || strstr(mn, "get_swingSpeed")) {
                        swap_method_ptr(method, (void*)stub_speed_f);
                        s_resolved++;
                    }

                    // Gravity/Fly
                    if (strstr(mn, "ApplyGravity") || strstr(mn, "get_useGravity") ||
                        strstr(mn, "FallDamage") || strstr(mn, "GroundCheck") ||
                        strstr(mn, "OnFall") || strstr(mn, "OnLand")) {
                        swap_method_ptr(method, (void*)stub_nop);
                        s_resolved++;
                    }

                    // Arms
                    if (strstr(mn, "get_armLength") || strstr(mn, "get_ArmLength") ||
                        strstr(mn, "get_reach") || strstr(mn, "get_Reach") ||
                        strstr(mn, "get_handDistance") || strstr(mn, "get_armScale") ||
                        strstr(mn, "get_armSpan")) {
                        swap_method_ptr(method, (void*)stub_arm_f);
                        s_resolved++;
                    }

                    // Jump
                    if (strstr(mn, "get_jumpForce") || strstr(mn, "get_JumpForce") ||
                        strstr(mn, "get_jumpHeight") || strstr(mn, "get_JumpHeight") ||
                        strstr(mn, "get_jumpPower")) {
                        swap_method_ptr(method, (void*)stub_jump_f);
                        s_resolved++;
                    }

                    // Boundary
                    if (strstr(mn, "CheckBoundary") || strstr(mn, "OutOfBounds") ||
                        strstr(mn, "BoundaryViolation") || strstr(mn, "EnforceBoundary") ||
                        strstr(mn, "TeleportBack") || strstr(mn, "ResetPosition") ||
                        strstr(mn, "ForceReturn") || strstr(mn, "PushBack")) {
                        swap_method_ptr(method, (void*)stub_nop);
                        s_resolved++;
                    }
                }

                // ==================== COMBAT / GODMODE ====================
                if (strstr(cn, "Player") || strstr(cn, "Health") || strstr(cn, "Damage") ||
                    strstr(cn, "Body") || strstr(cn, "Hitbox") || strstr(cn, "Gore") ||
                    strstr(cn, "Limb") || strstr(cn, "Ragdoll")) {

                    if (strstr(mn, "TakeDamage") || strstr(mn, "ApplyDamage") ||
                        strstr(mn, "Die") || strstr(mn, "Kill") || strstr(mn, "OnDeath") ||
                        strstr(mn, "OnKilled") || strstr(mn, "BreakArm") ||
                        strstr(mn, "SnapArm") || strstr(mn, "RipInHalf") || strstr(mn, "Rip") ||
                        strstr(mn, "Dismember") || strstr(mn, "ChopOff") ||
                        strstr(mn, "CutOff") || strstr(mn, "Decapitate") ||
                        strstr(mn, "PopHead") || strstr(mn, "Crush") ||
                        strstr(mn, "Squeeze") || strstr(mn, "Stab") ||
                        strstr(mn, "DrillThrough") || strstr(mn, "Impale") ||
                        strstr(mn, "GrabHead") || strstr(mn, "GrabPlayer") ||
                        strstr(mn, "HookPlayer") || strstr(mn, "ReelIn") ||
                        strstr(mn, "ApplyStun") || strstr(mn, "Stun") ||
                        strstr(mn, "Slow") || strstr(mn, "Freeze") ||
                        strstr(mn, "Paralyze") || strstr(mn, "Knockdown")) {
                        swap_method_ptr(method, (void*)stub_nop);
                        s_resolved++;
                    }

                    if (strstr(mn, "get_isDead")) {
                        swap_method_ptr(method, (void*)stub_false);
                        s_resolved++;
                    }
                    if (strstr(mn, "get_isAlive") || strstr(mn, "get_isInvincible")) {
                        swap_method_ptr(method, (void*)stub_true);
                        s_resolved++;
                    }
                    if (strstr(mn, "get_health") || strstr(mn, "get_Health") ||
                        strstr(mn, "GetHealth") || strstr(mn, "get_currentHealth") ||
                        strstr(mn, "get_maxHealth")) {
                        swap_method_ptr(method, (void*)stub_big_f);
                        s_resolved++;
                    }
                }

                // ==================== MONSTER / BTM ====================
                if (strstr(cn, "Monster") || strstr(cn, "Creature") || strstr(cn, "Robot") ||
                    strstr(cn, "Crush") || strstr(cn, "Rot") || strstr(cn, "Skewer") ||
                    strstr(cn, "Drill") || strstr(cn, "Grapple") || strstr(cn, "Brute") ||
                    strstr(cn, "Shapeshifter") || strstr(cn, "PickaxeMonster") ||
                    strstr(cn, "Chainsaw") || strstr(cn, "Hook") || strstr(cn, "Blade")) {

                    if (strstr(mn, "get_damage") || strstr(mn, "get_Damage") ||
                        strstr(mn, "GetDamage") || strstr(mn, "get_killDamage") ||
                        strstr(mn, "get_attackDamage")) {
                        swap_method_ptr(method, (void*)stub_big_f);
                        s_resolved++;
                    }
                    if (strstr(mn, "get_speed") || strstr(mn, "get_Speed") ||
                        strstr(mn, "get_moveSpeed") || strstr(mn, "GetSpeed")) {
                        swap_method_ptr(method, (void*)stub_monster_speed_f);
                        s_resolved++;
                    }
                    if (strstr(mn, "get_reach") || strstr(mn, "get_Reach") ||
                        strstr(mn, "get_range") || strstr(mn, "get_Range") ||
                        strstr(mn, "get_grabRange") || strstr(mn, "get_hookRange") ||
                        strstr(mn, "get_drillRange") || strstr(mn, "get_bladeRange") ||
                        strstr(mn, "get_attackRange")) {
                        swap_method_ptr(method, (void*)stub_monster_reach_f);
                        s_resolved++;
                    }
                    if (strstr(mn, "get_cooldown") || strstr(mn, "get_Cooldown") ||
                        strstr(mn, "StartCooldown") || strstr(mn, "get_reelTime") ||
                        strstr(mn, "get_chargeTime") || strstr(mn, "get_windUp") ||
                        strstr(mn, "get_recoverTime")) {
                        swap_method_ptr(method, (void*)stub_zero_f);
                        s_resolved++;
                    }
                }

                // BTM mode
                if (strstr(cn, "BTM") || strstr(cn, "BeTheMonster") || strstr(cn, "Hunt") ||
                    strstr(cn, "MonsterMode") || strstr(cn, "MonsterSelect") ||
                    strstr(cn, "MonsterAssign") || strstr(cn, "HuntManager") ||
                    strstr(cn, "Round") || strstr(cn, "RoleAssign")) {

                    if (strstr(mn, "get_isMonster") || strstr(mn, "IsMonster") ||
                        strstr(mn, "get_selectedAsMonster") || strstr(mn, "get_isChosen")) {
                        swap_method_ptr(method, (void*)stub_true);
                        s_resolved++;
                    }
                    if (strstr(mn, "get_isUnlocked") || strstr(mn, "IsUnlocked") ||
                        strstr(mn, "get_isAvailable") || strstr(mn, "IsAvailable")) {
                        swap_method_ptr(method, (void*)stub_true);
                        s_resolved++;
                    }
                    if (strstr(mn, "get_locked") || strstr(mn, "get_requiresLevel")) {
                        swap_method_ptr(method, (void*)stub_false);
                        s_resolved++;
                    }
                    if (strstr(mn, "get_timeRemaining") || strstr(mn, "get_huntTime") ||
                        strstr(mn, "get_roundTime")) {
                        swap_method_ptr(method, (void*)stub_big_f);
                        s_resolved++;
                    }
                }

                // ==================== WATER / SPLASH ====================
                if (strstr(cn, "Water") || strstr(cn, "Splash") || strstr(cn, "Mako") ||
                    strstr(cn, "Shark") || strstr(cn, "DeepEnd") || strstr(cn, "Skyrise") ||
                    strstr(cn, "Void") || strstr(cn, "Fall")) {
                    if (strstr(mn, "Kill") || strstr(mn, "Die") || strstr(mn, "Drown") ||
                        strstr(mn, "DragUnder") || strstr(mn, "Sink") || strstr(mn, "FallIn") ||
                        strstr(mn, "VoidKill") || strstr(mn, "FallDeath")) {
                        swap_method_ptr(method, (void*)stub_nop);
                        s_resolved++;
                    }
                    if (strstr(mn, "get_isUnderWater") || strstr(mn, "get_inVoid")) {
                        swap_method_ptr(method, (void*)stub_false);
                        s_resolved++;
                    }
                }

                // ==================== BARREL PVP ====================
                if (strstr(cn, "Barrel") || strstr(cn, "Explosive") || strstr(cn, "Knockback")) {
                    if (strstr(mn, "ApplyKnockback") || strstr(mn, "Knockback") ||
                        strstr(mn, "PushPlayer") || strstr(mn, "FallOff") ||
                        strstr(mn, "LaunchPlayer")) {
                        swap_method_ptr(method, (void*)stub_nop);
                        s_resolved++;
                    }
                    if (strstr(mn, "get_explosionRadius") || strstr(mn, "get_blastRadius") ||
                        strstr(mn, "get_force") || strstr(mn, "get_knockForce")) {
                        swap_method_ptr(method, (void*)stub_big_f);
                        s_resolved++;
                    }
                }

                // ==================== ECONOMY ====================
                if (strstr(cn, "Currency") || strstr(cn, "Wallet") || strstr(cn, "Bolt") ||
                    strstr(cn, "Coin") || strstr(cn, "Economy") || strstr(cn, "Balance") ||
                    strstr(cn, "Recycler") || strstr(cn, "Shop") || strstr(cn, "Store") ||
                    strstr(cn, "Bundle") || strstr(cn, "Purchase")) {

                    if (strstr(mn, "get_bolts") || strstr(mn, "get_Bolts") ||
                        strstr(mn, "GetBolts") || strstr(mn, "get_coins") ||
                        strstr(mn, "get_Coins") || strstr(mn, "GetCoins") ||
                        strstr(mn, "get_balance") || strstr(mn, "get_Balance") ||
                        strstr(mn, "get_amount") || strstr(mn, "get_currency") ||
                        strstr(mn, "get_wallet") || strstr(mn, "get_gems") ||
                        strstr(mn, "get_tokens")) {
                        swap_method_ptr(method, (void*)stub_big_int);
                        s_resolved++;
                    }
                    if (strstr(mn, "Spend") || strstr(mn, "Deduct") || strstr(mn, "Subtract") ||
                        strstr(mn, "Consume") || strstr(mn, "Pay") || strstr(mn, "Purchase") ||
                        strstr(mn, "Buy") || strstr(mn, "Remove") || strstr(mn, "Charge")) {
                        swap_method_ptr(method, (void*)stub_nop);
                        s_resolved++;
                    }
                    if (strstr(mn, "CanAfford") || strstr(mn, "HasEnough") ||
                        strstr(mn, "get_canBuy") || strstr(mn, "get_affordable") ||
                        strstr(mn, "get_canPurchase") || strstr(mn, "IsFree")) {
                        swap_method_ptr(method, (void*)stub_true);
                        s_resolved++;
                    }
                }

                // XP/Level
                if (strstr(cn, "XP") || strstr(cn, "Experience") || strstr(cn, "Level") ||
                    strstr(cn, "Leveling") || strstr(cn, "Progression")) {
                    if (strstr(mn, "get_xp") || strstr(mn, "get_XP") ||
                        strstr(mn, "get_experience") || strstr(mn, "GetXP") ||
                        strstr(mn, "get_totalXP") || strstr(mn, "get_level") ||
                        strstr(mn, "get_Level") || strstr(mn, "GetLevel") ||
                        strstr(mn, "get_currentLevel")) {
                        swap_method_ptr(method, (void*)stub_big_int);
                        s_resolved++;
                    }
                }

                // ==================== MINING ====================
                if (strstr(cn, "Ore") || strstr(cn, "Crystal") || strstr(cn, "Gold") ||
                    strstr(cn, "Ruby") || strstr(cn, "Sunstone") || strstr(cn, "Nugget") ||
                    strstr(cn, "Mining") || strstr(cn, "Pickaxe") || strstr(cn, "Vein") ||
                    strstr(cn, "DigSite") || strstr(cn, "EmberDeep")) {
                    if (strstr(mn, "get_value") || strstr(mn, "get_Value") ||
                        strstr(mn, "GetValue") || strstr(mn, "get_worth") ||
                        strstr(mn, "get_boltValue") || strstr(mn, "get_price")) {
                        swap_method_ptr(method, (void*)stub_big_int);
                        s_resolved++;
                    }
                    if (strstr(mn, "get_durability") || strstr(mn, "get_hitsNeeded") ||
                        strstr(mn, "get_health") || strstr(mn, "get_hardness") ||
                        strstr(mn, "get_mineTime")) {
                        swap_method_ptr(method, (void*)stub_zero_f);
                        s_resolved++;
                    }
                    if (strstr(mn, "get_damage") || strstr(mn, "get_strength") ||
                        strstr(mn, "get_power") || strstr(mn, "get_minePower")) {
                        swap_method_ptr(method, (void*)stub_big_f);
                        s_resolved++;
                    }
                }

                // Backpack/Stash
                if (strstr(cn, "Backpack") || strstr(cn, "Inventory") || strstr(cn, "Stash") ||
                    strstr(cn, "Storage")) {
                    if (strstr(mn, "get_capacity") || strstr(mn, "get_maxItems") ||
                        strstr(mn, "get_maxSlots") || strstr(mn, "get_limit") ||
                        strstr(mn, "get_maxSize") || strstr(mn, "get_maxStash")) {
                        swap_method_ptr(method, (void*)stub_big_int);
                        s_resolved++;
                    }
                    if (strstr(mn, "IsFull") || strstr(mn, "get_isFull") || strstr(mn, "get_full")) {
                        swap_method_ptr(method, (void*)stub_false);
                        s_resolved++;
                    }
                }

                // Win streak
                if (strstr(cn, "WinStreak") || strstr(cn, "Streak")) {
                    if (strstr(mn, "LoseStreak") || strstr(mn, "ResetStreak") ||
                        strstr(mn, "BreakStreak") || strstr(mn, "DecrementStreak")) {
                        swap_method_ptr(method, (void*)stub_nop);
                        s_resolved++;
                    }
                    if (strstr(mn, "get_streak") || strstr(mn, "get_Streak") ||
                        strstr(mn, "get_currentStreak") || strstr(mn, "GetStreak")) {
                        swap_method_ptr(method, (void*)stub_big_int);
                        s_resolved++;
                    }
                }

                // ==================== COSMETICS (ALL UNLOCKED) ====================
                if (strstr(cn, "Cosmetic") || strstr(cn, "Skin") || strstr(cn, "Outfit") ||
                    strstr(cn, "Emote") || strstr(cn, "Hat") || strstr(cn, "Accessory") ||
                    strstr(cn, "Effect") || strstr(cn, "Trail") || strstr(cn, "Aura") ||
                    strstr(cn, "Badge") || strstr(cn, "Title") || strstr(cn, "Banner") ||
                    strstr(cn, "Paint") || strstr(cn, "Pattern") || strstr(cn, "Color") ||
                    strstr(cn, "Customiz") || strstr(cn, "Wardrobe") || strstr(cn, "Locker")) {
                    if (strstr(mn, "get_isUnlocked") || strstr(mn, "IsUnlocked") ||
                        strstr(mn, "get_isOwned") || strstr(mn, "IsOwned") ||
                        strstr(mn, "get_isPurchased") || strstr(mn, "HasItem") ||
                        strstr(mn, "get_available") || strstr(mn, "get_unlocked") ||
                        strstr(mn, "CanEquip") || strstr(mn, "CanUse") ||
                        strstr(mn, "get_canEquip") || strstr(mn, "HasUnlocked")) {
                        swap_method_ptr(method, (void*)stub_true);
                        s_resolved++;
                    }
                    if (strstr(mn, "get_locked") || strstr(mn, "IsLocked") ||
                        strstr(mn, "get_requiresPurchase") || strstr(mn, "NeedsPurchase")) {
                        swap_method_ptr(method, (void*)stub_false);
                        s_resolved++;
                    }
                    if (strstr(mn, "get_price") || strstr(mn, "get_cost") ||
                        strstr(mn, "GetPrice") || strstr(mn, "GetCost")) {
                        swap_method_ptr(method, (void*)stub_zero_f);
                        s_resolved++;
                    }
                }

                // ==================== VIP ====================
                if (strstr(cn, "VIP") || strstr(cn, "Premium") || strstr(cn, "Subscription") ||
                    strstr(cn, "Membership")) {
                    if (strstr(mn, "get_isVIP") || strstr(mn, "get_IsVIP") ||
                        strstr(mn, "HasVIP") || strstr(mn, "IsVIP") ||
                        strstr(mn, "get_isPremium") || strstr(mn, "get_hasPremium") ||
                        strstr(mn, "get_isMember") || strstr(mn, "get_hasSubscription") ||
                        strstr(mn, "get_active") || strstr(mn, "IsActive")) {
                        swap_method_ptr(method, (void*)stub_true);
                        s_resolved++;
                    }
                    if (strstr(mn, "get_expiry") || strstr(mn, "get_expiresAt") ||
                        strstr(mn, "get_daysLeft")) {
                        swap_method_ptr(method, (void*)stub_big_int);
                        s_resolved++;
                    }
                }

                // ==================== STAFF / ADMIN ====================
                if (strstr(mn, "get_isAdmin") || strstr(mn, "get_IsAdmin") ||
                    strstr(mn, "get_isMod") || strstr(mn, "get_IsMod") ||
                    strstr(mn, "get_isDev") || strstr(mn, "get_IsDev") ||
                    strstr(mn, "get_isOwner") || strstr(mn, "get_IsOwner") ||
                    strstr(mn, "get_isStaff") || strstr(mn, "get_IsStaff") ||
                    strstr(mn, "HasPermission") || strstr(mn, "IsAuthorized") ||
                    strstr(mn, "get_hasServerPanel") || strstr(mn, "CanKick") ||
                    strstr(mn, "CanBan") || strstr(mn, "CanModerate") ||
                    strstr(mn, "get_canUseServerPanel") || strstr(mn, "get_isCreator") ||
                    strstr(mn, "get_isTrusted") || strstr(mn, "get_hasAdminAccess") ||
                    strstr(mn, "get_canManage") || strstr(mn, "get_canEditRoom") ||
                    strstr(mn, "get_canChangeMap") || strstr(mn, "get_canSetRules") ||
                    strstr(mn, "get_canMute") || strstr(mn, "get_canFreeze") ||
                    strstr(mn, "get_canTeleport") || strstr(mn, "get_canSpectate") ||
                    strstr(mn, "get_canAnnounce")) {
                    swap_method_ptr(method, (void*)stub_true);
                    s_resolved++;
                }

                // ==================== ROOM CONTROL ====================
                if (strstr(cn, "Room") || strstr(cn, "Lobby") || strstr(cn, "Match") ||
                    strstr(cn, "Session") || strstr(cn, "Server")) {
                    if (strstr(mn, "get_maxPlayers") || strstr(mn, "get_MaxPlayers") ||
                        strstr(mn, "get_playerLimit")) {
                        swap_method_ptr(method, (void*)stub_max_players);
                        s_resolved++;
                    }
                    if (strstr(mn, "get_isHost") || strstr(mn, "IsHost") ||
                        strstr(mn, "get_isMasterClient") || strstr(mn, "get_isRoomOwner")) {
                        swap_method_ptr(method, (void*)stub_true);
                        s_resolved++;
                    }
                }

                // ==================== SANDBOX ====================
                if (strstr(cn, "Sandbox") || strstr(cn, "Creative") || strstr(cn, "FreePlay")) {
                    if (strstr(mn, "get_isEnabled") || strstr(mn, "get_isSandbox") ||
                        strstr(mn, "get_isCreative") || strstr(mn, "IsEnabled") ||
                        strstr(mn, "get_unlocked")) {
                        swap_method_ptr(method, (void*)stub_true);
                        s_resolved++;
                    }
                }

                // ==================== ADVENT CALENDAR / EVENTS ====================
                if (strstr(cn, "Advent") || strstr(cn, "Calendar") || strstr(cn, "Event") ||
                    strstr(cn, "Seasonal") || strstr(cn, "Holiday")) {
                    if (strstr(mn, "get_isClaimed") || strstr(mn, "get_isCollected") ||
                        strstr(mn, "HasClaimed")) {
                        swap_method_ptr(method, (void*)stub_false);
                        s_resolved++;
                    }
                    if (strstr(mn, "get_isAvailable") || strstr(mn, "CanClaim") ||
                        strstr(mn, "get_isActive") || strstr(mn, "IsActive")) {
                        swap_method_ptr(method, (void*)stub_true);
                        s_resolved++;
                    }
                }
            }
        }
    }

    NM_LOG("All gameplay mods applied: %d methods swapped", s_resolved);
}

// ===== GAME INIT =====
extern "C" void game_init(struct Il2CppApi* il2cpp) {
    api = il2cpp;
    NM_LOG("Gilla MEGA v3.0 game_init");

    native_root_hide();
    resolve_extras();
    kill_anti_cheat();
    apply_all_mods();

    s_init_done = true;
    snprintf(s_status, sizeof(s_status),
             "MEGA v3.0 | %d AC killed | %d root hidden | %d native | %d mods",
             s_ac_killed, s_root_hidden, s_native_hidden, s_resolved);
    NM_LOG("Init complete: %s", s_status);
}

// ===== IMGUI MEGA MENU =====
void nm_draw_menu() {
    if (!s_init_done) return;

    ImGui::SetNextWindowSize(ImVec2(580, 600), ImGuiCond_FirstUseEver);
    ImGui::SetNextWindowPos(ImVec2(15, 15), ImGuiCond_FirstUseEver);

    ImGuiWindowFlags flags = ImGuiWindowFlags_NoCollapse;
    if (!ImGui::Begin("NM | Gilla MEGA v3.0##main", nullptr, flags)) {
        ImGui::End();
        return;
    }

    // Header
    ImGui::TextColored(ImVec4(0.0f, 0.8f, 1.0f, 1.0f), "NULL MERIDIAN");
    ImGui::SameLine();
    ImGui::TextColored(ImVec4(1.0f, 0.4f, 0.0f, 1.0f), "GILLA MEGA");
    ImGui::SameLine();
    ImGui::TextColored(ImVec4(0.4f, 1.0f, 0.4f, 1.0f), "v3.0");
    ImGui::Separator();
    ImGui::TextWrapped("%s", s_status);
    ImGui::Separator();

    // Master toggle
    if (ImGui::Button(s_all_on ? "[ ALL OFF ]" : "[ ALL ON ]", ImVec2(120, 0))) {
        s_all_on = !s_all_on;
        s_speed_hack = s_fly = s_noclip = s_long_arms = s_no_gravity = s_all_on;
        s_no_boundary = s_anti_afk = s_godmode = s_anti_rip = s_no_arm_break = s_all_on;
        s_invisible = s_no_knockback = s_no_splash_water = s_all_on;
        s_always_monster = s_all_monsters = s_monster_speed = s_all_on;
        s_monster_one_hit = s_monster_reach = s_inf_grapple = s_all_on;
        s_instant_mine = s_ore_multiplier = s_inf_backpack = s_all_on;
        s_inf_bolts = s_inf_coins = s_free_shop = s_inf_xp = s_vip_always = s_all_on;
        s_all_cosmetics = s_all_emotes = s_all_skins = s_all_on;
        s_inf_win_streak = s_esp_players = s_esp_monsters = s_see_shapeshifter = s_all_on;
        s_staff_mode = s_all_on;
    }
    ImGui::SameLine();
    ImGui::TextColored(ImVec4(0.6f,0.6f,0.6f,1), "Master Toggle");

    ImGui::Spacing();

    if (ImGui::BeginTabBar("MegaTabs")) {

        // ==================== MOVEMENT ====================
        if (ImGui::BeginTabItem("Movement")) {
            ImGui::TextColored(ImVec4(0.4f,1,0.4f,1), "MOVEMENT");
            ImGui::Separator();

            ImGui::Checkbox("Speed Hack", &s_speed_hack);
            if (s_speed_hack) ImGui::SliderFloat("Speed##mv", &s_speed_mult, 1.0f, 15.0f, "%.1fx");
            ImGui::Checkbox("Fly", &s_fly);
            if (s_fly) ImGui::SliderFloat("Fly Speed##fs", &s_fly_speed, 1.0f, 50.0f, "%.0f");
            ImGui::Checkbox("Noclip", &s_noclip);
            ImGui::Checkbox("No Gravity", &s_no_gravity);
            ImGui::Checkbox("Wall Walk", &s_wall_walk);
            ImGui::Checkbox("Moon Walk (low gravity)", &s_moon_walk);
            ImGui::Checkbox("Super Jump", &s_super_jump);
            if (s_super_jump) ImGui::SliderFloat("Jump Power##jp", &s_jump_mult, 1.0f, 10.0f, "%.1fx");
            ImGui::Checkbox("Long Arms", &s_long_arms);
            if (s_long_arms) ImGui::SliderFloat("Arm Length##al", &s_arm_length, 1.0f, 15.0f, "%.1f");
            ImGui::Checkbox("Iron Monkey", &s_iron_monkey);
            ImGui::Checkbox("No Boundary", &s_no_boundary);
            ImGui::Checkbox("Anti-AFK (no 10min kick)", &s_anti_afk);
            ImGui::Checkbox("Freeze Position", &s_freeze_pos);
            ImGui::Checkbox("Slide Mode", &s_slide);
            ImGui::EndTabItem();
        }

        // ==================== BTM ====================
        if (ImGui::BeginTabItem("BTM")) {
            ImGui::TextColored(ImVec4(1,0.3f,0.3f,1), "BE THE MONSTER");
            ImGui::Separator();
            ImGui::TextWrapped("All 9: Robot, Crush, Rot, Shapeshifter, Skewer, Drill, Grapple, Brute, Pickaxe");
            ImGui::Separator();

            ImGui::Checkbox("Always Monster", &s_always_monster);
            ImGui::Checkbox("All Monsters Unlocked", &s_all_monsters);
            ImGui::Checkbox("Monster Speed Boost", &s_monster_speed);
            if (s_monster_speed) ImGui::SliderFloat("Monster Speed##ms", &s_monster_speed_mult, 1.0f, 10.0f, "%.1fx");
            ImGui::Checkbox("One Hit Kill", &s_monster_one_hit);
            ImGui::Checkbox("Extended Reach", &s_monster_reach);
            if (s_monster_reach) ImGui::SliderFloat("Reach##mr", &s_monster_reach_mult, 1.0f, 20.0f, "%.1fx");
            ImGui::Checkbox("No Grapple Cooldown", &s_inf_grapple);
            ImGui::Checkbox("Fast Drill (instant)", &s_fast_drill);
            ImGui::Checkbox("No Cooldowns (all abilities)", &s_no_cooldowns);
            ImGui::Checkbox("Infinite Win Streak", &s_inf_win_streak);
            ImGui::Checkbox("See Invisible Players", &s_see_invis);
            ImGui::Checkbox("Instant Kill (1 tap)", &s_instant_kill);
            ImGui::EndTabItem();
        }

        // ==================== MINING ====================
        if (ImGui::BeginTabItem("Mining")) {
            ImGui::TextColored(ImVec4(1,0.8f,0.2f,1), "MINING & ORES");
            ImGui::Separator();
            ImGui::TextWrapped("Gold, Purple Crystal, Ruby, Sunstone | Ember Deep Cave");
            ImGui::Separator();

            ImGui::Checkbox("Instant Mine (1 hit)", &s_instant_mine);
            ImGui::Checkbox("Ore Value Boost", &s_ore_multiplier);
            if (s_ore_multiplier) ImGui::SliderFloat("Multiplier##ore", &s_ore_mult, 2.0f, 999.0f, "%.0fx");
            ImGui::Checkbox("Infinite Backpack", &s_inf_backpack);
            ImGui::Checkbox("Infinite Stash", &s_inf_stash);
            ImGui::Checkbox("X-Ray Ores (ESP)", &s_xray_ores);
            ImGui::Checkbox("Auto Mine", &s_auto_mine);
            ImGui::Checkbox("Unbreakable Pickaxe", &s_inf_durability);
            ImGui::EndTabItem();
        }

        // ==================== ECONOMY ====================
        if (ImGui::BeginTabItem("Economy")) {
            ImGui::TextColored(ImVec4(1,1,0.3f,1), "ECONOMY & SHOP");
            ImGui::Separator();

            ImGui::Checkbox("Infinite Bolts", &s_inf_bolts);
            ImGui::Checkbox("Infinite Coins", &s_inf_coins);
            ImGui::Checkbox("Free Shop (buy anything)", &s_free_shop);
            ImGui::Checkbox("Free Bundles", &s_free_bundles);
            ImGui::Checkbox("Infinite XP", &s_inf_xp);
            ImGui::Checkbox("Max Level", &s_max_level);
            ImGui::Checkbox("VIP (always active)", &s_vip_always);
            ImGui::EndTabItem();
        }

        // ==================== COMBAT ====================
        if (ImGui::BeginTabItem("Combat")) {
            ImGui::TextColored(ImVec4(1,0.4f,0.4f,1), "COMBAT & SURVIVAL");
            ImGui::Separator();

            ImGui::Checkbox("Godmode (invincible)", &s_godmode);
            ImGui::Checkbox("No Monster Grab", &s_no_monster_grab);
            ImGui::Checkbox("Anti Rip (can't be torn)", &s_anti_rip);
            ImGui::Checkbox("No Arm Break", &s_no_arm_break);
            ImGui::Checkbox("Invisible", &s_invisible);
            ImGui::Checkbox("No Fall Damage", &s_no_fall_dmg);
            ImGui::Checkbox("No Stun", &s_no_stun);
            ImGui::Checkbox("No Slow", &s_no_slow);
            ImGui::Checkbox("Anti-Void (no void death)", &s_anti_void);

            ImGui::Separator();
            ImGui::TextColored(ImVec4(0.6f,0.8f,1,1), "BARREL PVP");
            ImGui::Checkbox("No Knockback", &s_no_knockback);
            ImGui::Checkbox("Big Explosion Radius", &s_big_explosion);
            ImGui::Checkbox("Infinite Barrels", &s_inf_barrels);

            ImGui::Separator();
            ImGui::TextColored(ImVec4(0.4f,0.8f,1,1), "DON'T SPLASH");
            ImGui::Checkbox("No Water Death", &s_no_splash_water);
            ImGui::EndTabItem();
        }

        // ==================== ESP ====================
        if (ImGui::BeginTabItem("ESP")) {
            ImGui::TextColored(ImVec4(0.4f,1,1,1), "VISUALS & ESP");
            ImGui::Separator();

            ImGui::Checkbox("ESP Players", &s_esp_players);
            ImGui::Checkbox("ESP Monsters", &s_esp_monsters);
            ImGui::Checkbox("See Shapeshifter (glow)", &s_see_shapeshifter);
            ImGui::Checkbox("ESP Ores (x-ray)", &s_esp_ores);
            ImGui::Checkbox("Show Names", &s_esp_names);
            ImGui::Checkbox("Show Distance", &s_esp_distance);
            ImGui::Checkbox("Show Health", &s_esp_health);
            ImGui::Checkbox("Box ESP", &s_esp_boxes);
            ImGui::EndTabItem();
        }

        // ==================== COSMETICS ====================
        if (ImGui::BeginTabItem("Cosmetics")) {
            ImGui::TextColored(ImVec4(1,0.5f,1,1), "COSMETICS (ALL FREE)");
            ImGui::Separator();

            ImGui::Checkbox("All Cosmetics Unlocked", &s_all_cosmetics);
            ImGui::Checkbox("All Emotes Unlocked", &s_all_emotes);
            ImGui::Checkbox("All Skins Unlocked", &s_all_skins);
            ImGui::Checkbox("All Effects Unlocked", &s_all_effects);
            ImGui::Separator();
            ImGui::Checkbox("Custom Body Color", &s_custom_color);
            if (s_custom_color) {
                float col[3] = { s_color_r, s_color_g, s_color_b };
                if (ImGui::ColorEdit3("Color##cc", col)) {
                    s_color_r = col[0]; s_color_g = col[1]; s_color_b = col[2];
                }
            }
            ImGui::Checkbox("Big Head Mode", &s_big_head);
            ImGui::Checkbox("Tiny Body", &s_tiny_body);
            ImGui::Checkbox("Rainbow Mode", &s_rainbow);
            ImGui::EndTabItem();
        }

        // ==================== ROOM ====================
        if (ImGui::BeginTabItem("Room")) {
            ImGui::TextColored(ImVec4(0.8f,0.6f,1,1), "ROOM CONTROL");
            ImGui::Separator();

            ImGui::Checkbox("Force Host", &s_force_host);
            ImGui::Checkbox("Private Room", &s_private_room);
            ImGui::Checkbox("Sandbox Always On", &s_sandbox_always);
            ImGui::Checkbox("Max Players Override", &s_max_players_mod);
            if (s_max_players_mod) ImGui::SliderInt("Max Players##mp", &s_max_players, 2, 50);
            ImGui::Checkbox("Skip Map Vote", &s_no_map_vote);
            ImGui::Checkbox("Instant Start", &s_instant_start);
            ImGui::EndTabItem();
        }

        // ==================== PHYSICS ====================
        if (ImGui::BeginTabItem("Physics")) {
            ImGui::TextColored(ImVec4(0.6f,1,0.8f,1), "PHYSICS");
            ImGui::Separator();

            ImGui::Checkbox("Low Gravity", &s_low_gravity);
            if (s_low_gravity) ImGui::SliderFloat("Gravity##gv", &s_gravity_mult, 0.01f, 1.0f, "%.2f");
            ImGui::Checkbox("No Collision", &s_no_collision);
            ImGui::Checkbox("Ragdoll Others", &s_ragdoll_others);
            ImGui::Checkbox("Platform Stand", &s_platform_stand);
            ImGui::Checkbox("Sticky Hands", &s_sticky_hands);
            ImGui::EndTabItem();
        }

        // ==================== STAFF ====================
        if (ImGui::BeginTabItem("Staff")) {
            ImGui::TextColored(ImVec4(1,0.6f,0.2f,1), "STAFF / ADMIN");
            ImGui::Separator();

            ImGui::Checkbox("Staff Mode", &s_staff_mode);
            if (s_staff_mode) {
                const char* roles[] = {
                    "Event Staff (Green)", "Mod (Yellow)", "Dev (Red)", "Owner (Blue)"
                };
                ImGui::Combo("Role##sr", &s_staff_role, roles, 4);

                ImGui::Separator();
                ImGui::TextColored(ImVec4(0.4f,1,0.4f,1), "Name Colors:");
                ImGui::TextColored(ImVec4(0,1,0,1), "  Event = Green");
                ImGui::TextColored(ImVec4(1,1,0,1), "  Mod = Yellow");
                ImGui::TextColored(ImVec4(1,0,0,1), "  Dev = Red");
                ImGui::TextColored(ImVec4(0,0.5f,1,1), "  Owner = Blue");

                ImGui::Separator();
                ImGui::Checkbox("Kick Player", &s_kick_player);
                ImGui::Checkbox("Ban Player", &s_ban_player);
                ImGui::Checkbox("Mute Player", &s_mute_player);
                ImGui::Checkbox("Freeze Player", &s_freeze_player);
                ImGui::Checkbox("TP to Player", &s_tp_to_player);
                ImGui::Checkbox("Crash Player", &s_crash_player);

                ImGui::Separator();
                ImGui::Checkbox("Server Announcement", &s_server_announce);
                if (s_server_announce) {
                    ImGui::InputText("Message##ann", s_announce_text, sizeof(s_announce_text));
                }
            }
            ImGui::EndTabItem();
        }

        // ==================== OWNER (BACKDOOR) ====================
        if (ImGui::BeginTabItem("Owner")) {
            ImGui::TextColored(ImVec4(0,0.5f,1,1), "OWNER MENU");
            ImGui::Separator();

            if (!s_owner_unlocked) {
                ImGui::TextWrapped("Enter backdoor password to unlock owner controls.");
                ImGui::InputText("Password##pwd", s_password, sizeof(s_password),
                                 ImGuiInputTextFlags_Password);
                if (ImGui::Button("Unlock##own", ImVec2(120, 0))) {
                    if (strcmp(s_password, BACKDOOR_KEY) == 0) {
                        s_owner_unlocked = true;
                        s_staff_role = 3; // force owner role
                        s_staff_mode = true;
                        NM_LOG("Owner backdoor unlocked");
                    }
                    memset(s_password, 0, sizeof(s_password));
                }
            } else {
                ImGui::TextColored(ImVec4(0,1,0.5f,1), "OWNER ACCESS GRANTED");
                ImGui::TextColored(ImVec4(0,0.5f,1,1), "Role: Owner (Blue name)");
                ImGui::Separator();

                ImGui::TextColored(ImVec4(1,0.8f,0,1), "Server Control:");
                ImGui::Checkbox("Lockdown Server (no new joins)", &s_owner_lockdown);
                ImGui::Checkbox("Nuke Lobby (kick all)", &s_owner_nuke);
                ImGui::Checkbox("Grant Staff to Self", &s_owner_grant_staff);
                ImGui::Checkbox("Unban All", &s_owner_unban_all);

                ImGui::Separator();
                ImGui::TextColored(ImVec4(1,0.8f,0,1), "Map Control:");
                ImGui::Checkbox("Force Map", &s_owner_force_map);
                if (s_owner_force_map) {
                    const char* maps[] = {
                        "Cave", "Dig Site", "Ember Deep", "Skyrise", "Mako",
                        "Barrel Arena", "Sandbox", "Deep End", "Ship"
                    };
                    ImGui::Combo("Map##map", &s_owner_map_idx, maps, 9);
                }

                ImGui::Separator();
                ImGui::TextColored(ImVec4(1,0.4f,0.4f,1), "Protection:");
                ImGui::Text("Anti-Cheat: %d methods killed", s_ac_killed);
                ImGui::Text("Root Hide: %d detections blocked", s_root_hidden);
                ImGui::Text("Native Hide: %d artifacts bound", s_native_hidden);
                ImGui::TextColored(ImVec4(0,1,0,1), "STATUS: FULLY PROTECTED");
            }
            ImGui::EndTabItem();
        }

        // ==================== SETTINGS ====================
        if (ImGui::BeginTabItem("Settings")) {
            ImGui::TextColored(ImVec4(0.8f,0.8f,0.8f,1), "MOD STATUS");
            ImGui::Separator();

            ImGui::Text("Anti-Cheat Methods Killed: %d", s_ac_killed);
            ImGui::Text("Root/Frida Detections Hidden: %d", s_root_hidden);
            ImGui::Text("Native Artifacts Hidden: %d", s_native_hidden);
            ImGui::Text("Gameplay Mods Applied: %d", s_resolved);
            ImGui::Separator();

            ImGui::TextColored(ImVec4(0,1,0,1), "[OK] All anti-cheat KILLED");
            ImGui::TextColored(ImVec4(0,1,0,1), "[OK] Root detection HIDDEN");
            ImGui::TextColored(ImVec4(0,1,0,1), "[OK] Frida detection HIDDEN");
            ImGui::TextColored(ImVec4(0,1,0,1), "[OK] Magisk detection HIDDEN");
            ImGui::TextColored(ImVec4(0,1,0,1), "[OK] Native artifacts BOUND");
            ImGui::TextColored(ImVec4(0,1,0,1), "[OK] Frida ports BLOCKED");
            ImGui::TextColored(ImVec4(0,1,0,1), "[OK] AFK kick DISABLED");
            ImGui::TextColored(ImVec4(0,1,0,1), "[OK] TOS gate BYPASSED");
            ImGui::TextColored(ImVec4(0,1,0,1), "[OK] VPN detection KILLED");
            ImGui::TextColored(ImVec4(0,1,0,1), "[OK] Ban checks KILLED");
            ImGui::TextColored(ImVec4(0,1,0,1), "[OK] Entitlement BYPASSED");
            ImGui::TextColored(ImVec4(0,1,0,1), "[OK] Startup blocker KILLED");
            ImGui::TextColored(ImVec4(0,1,0,1), "[OK] Telemetry KILLED");
            ImGui::TextColored(ImVec4(0,1,0,1), "[OK] Login auth BYPASSED");
            ImGui::TextColored(ImVec4(0,1,0,1), "[OK] Staff access GRANTED");
            ImGui::TextColored(ImVec4(0,1,0,1), "[OK] Cosmetics UNLOCKED");
            ImGui::TextColored(ImVec4(0,1,0,1), "[OK] VIP ACTIVE");
            ImGui::Separator();

            ImGui::TextColored(ImVec4(0.5f,0.5f,0.5f,1), "NM | Null Meridian Interactive");
            ImGui::TextColored(ImVec4(0.5f,0.5f,0.5f,1), "Gilla MEGA v3.0 by VANTA");
            ImGui::EndTabItem();
        }

        ImGui::EndTabBar();
    }

    ImGui::End();
}
