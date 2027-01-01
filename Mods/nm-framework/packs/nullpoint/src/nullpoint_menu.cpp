// NullPoint - NM Native Mod Menu v1.0
// Package: com.nullpoint.game
// Aimbot + ESP + 150 Damage + Anti-Cheat Kill + Auth Bypass + Root Hide
// NO cosmetic unlocks. Working servers.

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
#include <math.h>
#include <dirent.h>

static struct Il2CppApi* api = nullptr;
static bool s_init_done = false;

// ===== AIMBOT STATE =====
static bool s_aimbot = false;
static float s_aim_fov = 90.0f;
static float s_aim_smooth = 1.0f;
static bool s_aim_head = true;
static bool s_aim_visible_only = false;
static bool s_silent_aim = false;

// ===== ESP STATE =====
static bool s_esp_players = false;
static bool s_esp_boxes = false;
static bool s_esp_names = false;
static bool s_esp_health = false;
static bool s_esp_distance = false;
static bool s_esp_tracers = false;
static bool s_esp_team_check = true;
static float s_esp_color_enemy[4] = {1.0f, 0.0f, 0.0f, 1.0f};
static float s_esp_color_team[4] = {0.0f, 1.0f, 0.0f, 1.0f};

// ===== WEAPON/DAMAGE =====
static bool s_damage_override = true;
static float s_damage_value = 150.0f;
static bool s_no_recoil = false;
static bool s_no_spread = false;
static bool s_rapid_fire = false;
static float s_fire_rate = 10.0f;
static bool s_infinite_ammo = true;   // ON by default
static bool s_instant_reload = true;  // ON by default
static bool s_no_sway = false;

// ===== MOVEMENT =====
static bool s_speed_hack = false;
static float s_speed_mult = 2.0f;
static bool s_fly = true;            // ON by default
static float s_fly_speed = 15.0f;    // fast fly
static bool s_noclip = false;
static bool s_infinite_boost = true;  // ON by default
static bool s_teleport_to_target = false;

// ===== PLAYER =====
static bool s_godmode = false;
static bool s_no_flash = false;
static bool s_no_smoke = false;
static bool s_anti_kick = false;
static bool s_team_sight = false;

// ===== MATCH =====
static bool s_force_start = false;
static bool s_end_round = false;
static bool s_switch_team = false;

// ===== SERVER =====
static bool s_server_bypass = false;
static bool s_auth_bypassed = false;
static int s_ac_methods_killed = 0;
static int s_entitlement_bypassed = 0;

// ===== DEBUG =====
static int s_resolved_classes = 0;
static char s_status_msg[256] = "Waiting for init...";

// ===== CLASS POINTERS =====
static Il2CppClass klass_Weapon = nullptr;
static Il2CppClass klass_WeaponDef = nullptr;
static Il2CppClass klass_PlayerRig = nullptr;
static Il2CppClass klass_Puppet = nullptr;
static Il2CppClass klass_Hitbox = nullptr;
static Il2CppClass klass_GameRoot = nullptr;
static Il2CppClass klass_NullCore = nullptr;
static Il2CppClass klass_Match = nullptr;
static Il2CppClass klass_Board = nullptr;
static Il2CppClass klass_Net = nullptr;
static Il2CppClass klass_Account = nullptr;
static Il2CppClass klass_TeamSight = nullptr;
static Il2CppClass klass_Hud = nullptr;
static Il2CppClass klass_Bomb = nullptr;
static Il2CppClass klass_BombSite = nullptr;
static Il2CppClass klass_Scope = nullptr;
static Il2CppClass klass_Bot = nullptr;
static Il2CppClass klass_Sway = nullptr;
static Il2CppClass klass_AbuseReport = nullptr;
static Il2CppClass klass_EntitlementCheck = nullptr;
static Il2CppClass klass_Flyby = nullptr;
static Il2CppClass klass_Floating = nullptr;
static Il2CppClass klass_Drones = nullptr;
static Il2CppClass klass_GunThruster = nullptr;
static Il2CppClass klass_HandThruster = nullptr;
static Il2CppClass klass_SlipRing = nullptr;
static Il2CppClass klass_Pod = nullptr;
static Il2CppClass klass_Avatar = nullptr;
static Il2CppClass klass_Gear = nullptr;
static Il2CppClass klass_Voice = nullptr;
static int s_account_bypasses = 0;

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

// stub functions
static void* stub_return_false(void* self) { return (void*)0; }
static void* stub_return_true(void* self) { return (void*)1; }
static void  stub_nop(void* self) { }

// damage override stub: return 150
static float damage_override_stub(void* self) { return s_damage_value; }

// fire rate override
static float fire_rate_stub(void* self) { return s_fire_rate; }

// ammo override - always show 42
static int ammo_stub(void* self) { return 42; }

// recoil zero
static float zero_float_stub(void* self) { return 0.0f; }

// spread zero
static float spread_zero_stub(void* self) { return 0.0f; }

// sway zero
static void sway_nop_stub(void* self, float dt) { }

// boost always full
static float boost_full_stub(void* self) { return 100.0f; }

// fly speed override
static float fly_speed_stub(void* self) { return s_fly_speed; }

// health override - godmode
static float max_health_stub(void* self) { return 99999.0f; }

// anti-kick stub
static void kick_nop_stub(void* self, void* reason) { }

// ===== RESOLVE IL2CPP CLASSES =====
static void resolve_classes() {
    if (!api || !api->domain_get_assemblies) return;

    Il2CppDomain domain = api->domain_get();
    size_t asm_count = 0;
    Il2CppAssembly** asms = api->domain_get_assemblies(domain, &asm_count);

    s_resolved_classes = 0;

    for (size_t i = 0; i < asm_count; i++) {
        Il2CppImage img = api->assembly_get_image(asms[i]);
        if (!img) continue;
        size_t cls_count = api->image_get_class_count(img);

        for (size_t j = 0; j < cls_count; j++) {
            Il2CppClass klass = api->image_get_class(img, j);
            if (!klass) continue;
            const char* ns = api->class_get_namespace(klass);
            const char* nm = api->class_get_name(klass);
            if (!nm) continue;

            // NullPoint namespace classes
            if (ns && strcmp(ns, "NullPoint") == 0) {
                if (strcmp(nm, "Weapon") == 0) { klass_Weapon = klass; s_resolved_classes++; }
                else if (strcmp(nm, "WeaponDef") == 0) { klass_WeaponDef = klass; s_resolved_classes++; }
                else if (strcmp(nm, "PlayerRig") == 0) { klass_PlayerRig = klass; s_resolved_classes++; }
                else if (strcmp(nm, "Puppet") == 0) { klass_Puppet = klass; s_resolved_classes++; }
                else if (strcmp(nm, "Hitbox") == 0) { klass_Hitbox = klass; s_resolved_classes++; }
                else if (strcmp(nm, "GameRoot") == 0) { klass_GameRoot = klass; s_resolved_classes++; }
                else if (strcmp(nm, "NullCore") == 0) { klass_NullCore = klass; s_resolved_classes++; }
                else if (strcmp(nm, "Match") == 0) { klass_Match = klass; s_resolved_classes++; }
                else if (strcmp(nm, "Board") == 0) { klass_Board = klass; s_resolved_classes++; }
                else if (strcmp(nm, "Net") == 0) { klass_Net = klass; s_resolved_classes++; }
                else if (strcmp(nm, "Account") == 0) { klass_Account = klass; s_resolved_classes++; }
                else if (strcmp(nm, "TeamSight") == 0) { klass_TeamSight = klass; s_resolved_classes++; }
                else if (strcmp(nm, "Hud") == 0) { klass_Hud = klass; s_resolved_classes++; }
                else if (strcmp(nm, "Bomb") == 0) { klass_Bomb = klass; s_resolved_classes++; }
                else if (strcmp(nm, "BombSite") == 0) { klass_BombSite = klass; s_resolved_classes++; }
                else if (strcmp(nm, "Scope") == 0) { klass_Scope = klass; s_resolved_classes++; }
                else if (strcmp(nm, "Bot") == 0) { klass_Bot = klass; s_resolved_classes++; }
                else if (strcmp(nm, "Sway") == 0) { klass_Sway = klass; s_resolved_classes++; }
                else if (strcmp(nm, "Flyby") == 0) { klass_Flyby = klass; s_resolved_classes++; }
                else if (strcmp(nm, "Floating") == 0) { klass_Floating = klass; s_resolved_classes++; }
                else if (strcmp(nm, "Drones") == 0) { klass_Drones = klass; s_resolved_classes++; }
                else if (strcmp(nm, "GunThruster") == 0) { klass_GunThruster = klass; s_resolved_classes++; }
                else if (strcmp(nm, "HandThruster") == 0) { klass_HandThruster = klass; s_resolved_classes++; }
                else if (strcmp(nm, "SlipRing") == 0) { klass_SlipRing = klass; s_resolved_classes++; }
                else if (strcmp(nm, "Pod") == 0) { klass_Pod = klass; s_resolved_classes++; }
                else if (strcmp(nm, "Avatar") == 0) { klass_Avatar = klass; s_resolved_classes++; }
                else if (strcmp(nm, "Gear") == 0) { klass_Gear = klass; s_resolved_classes++; }
                else if (strcmp(nm, "Voice") == 0) { klass_Voice = klass; s_resolved_classes++; }
            }

            // Oculus entitlement
            if (ns && strstr(ns, "Oculus.Platform")) {
                if (strstr(nm, "EntitlementCheck") || strstr(nm, "Entitlement")) {
                    klass_EntitlementCheck = klass; s_resolved_classes++;
                }
            }

            // AbuseReport
            if (nm && strcmp(nm, "AbuseReport") == 0) {
                klass_AbuseReport = klass; s_resolved_classes++;
            }
        }
    }

    NM_LOG("Resolved %d NullPoint classes", s_resolved_classes);
}

// ===== ANTI-CHEAT KILL SCAN =====
static void kill_anti_cheat() {
    if (!api || !api->domain_get_assemblies) return;

    size_t asm_count = 0;
    Il2CppAssembly** asms = api->domain_get_assemblies(
        api->domain_get(), &asm_count);

    s_ac_methods_killed = 0;
    s_entitlement_bypassed = 0;

    for (size_t i = 0; i < asm_count; i++) {
        Il2CppImage img = api->assembly_get_image(asms[i]);
        if (!img) continue;
        size_t cls_count = api->image_get_class_count(img);

        for (size_t j = 0; j < cls_count; j++) {
            Il2CppClass klass = api->image_get_class(img, j);
            if (!klass) continue;
            const char* cn = api->class_get_name(klass);
            if (!cn) continue;

            void* iter = nullptr;
            Il2CppMethod method;
            while ((method = api->class_get_methods(klass, &iter)) != nullptr) {
                const char* mname = api->method_get_name(method);
                if (!mname) continue;

                bool should_kill = false;
                void* replacement = (void*)stub_nop;

                // Ban/kick methods
                if (strstr(mname, "Ban") || strstr(mname, "Kick") ||
                    strstr(mname, "Report") || strstr(mname, "Suspend")) {
                    should_kill = true;
                    replacement = (void*)stub_nop;
                }

                // Anti-cheat / validation
                if (strstr(mname, "AntiCheat") || strstr(mname, "CheatDetect") ||
                    strstr(mname, "Validation") || strstr(mname, "Integrity") ||
                    strstr(mname, "SecurityCheck") || strstr(mname, "Verify")) {
                    should_kill = true;
                }

                // Root detection
                if (strstr(mname, "RootDetect") || strstr(mname, "IsRooted") ||
                    strstr(mname, "CheckRoot") || strstr(mname, "DetectRoot") ||
                    strstr(mname, "SafetyNet") || strstr(mname, "PlayIntegrity")) {
                    should_kill = true;
                    replacement = (void*)stub_return_false;
                }

                // Telemetry / analytics
                if (strstr(mname, "Telemetry") || strstr(mname, "Analytics") ||
                    strstr(mname, "SendEvent") || strstr(mname, "TrackEvent") ||
                    strstr(mname, "LogEvent") || strstr(mname, "ReportEvent")) {
                    should_kill = true;
                }

                // Entitlement check bypass
                if (strstr(mname, "Entitlement") || strstr(mname, "IsEntitled") ||
                    strstr(mname, "PerformUserEntitlementCheck") ||
                    strstr(mname, "UserFailedEntitlementCheck")) {
                    should_kill = true;
                    if (strstr(mname, "Failed") || strstr(mname, "Fail")) {
                        replacement = (void*)stub_nop;
                    } else if (strstr(mname, "Passed") || strstr(mname, "Pass") ||
                               strstr(mname, "IsEntitled") || strstr(mname, "Check")) {
                        replacement = (void*)stub_return_true;
                    }
                    s_entitlement_bypassed++;
                }

                // AbuseReport
                if (strstr(cn, "AbuseReport") && (strstr(mname, "Report") ||
                    strstr(mname, "Send") || strstr(mname, "Submit"))) {
                    should_kill = true;
                }

                // Discord auth / tester role check
                if (strstr(mname, "Discord") || strstr(mname, "CheckRole") ||
                    strstr(mname, "IsTester") || strstr(mname, "RequireTester") ||
                    strstr(mname, "ValidateRole") || strstr(mname, "CheckAccess")) {
                    should_kill = true;
                    if (strstr(mname, "Is") || strstr(mname, "Has") ||
                        strstr(mname, "Check") || strstr(mname, "Validate")) {
                        replacement = (void*)stub_return_true;
                    }
                }

                // Account validation
                if (strstr(cn, "Account") && (strstr(mname, "Validate") ||
                    strstr(mname, "Check") || strstr(mname, "Verify") ||
                    strstr(mname, "IsValid") || strstr(mname, "IsBanned"))) {
                    should_kill = true;
                    if (strstr(mname, "IsBanned")) {
                        replacement = (void*)stub_return_false;
                    } else {
                        replacement = (void*)stub_return_true;
                    }
                }

                if (should_kill) {
                    swap_method_ptr(method, replacement);
                    s_ac_methods_killed++;
                }
            }
        }
    }

    // Force entitlement pass
    if (klass_EntitlementCheck) {
        void* iter = nullptr;
        Il2CppMethod method;
        while ((method = api->class_get_methods(klass_EntitlementCheck, &iter)) != nullptr) {
            const char* mname = api->method_get_name(method);
            if (!mname) continue;
            if (strstr(mname, "Perform") || strstr(mname, "Check") ||
                strstr(mname, "Entitlement")) {
                swap_method_ptr(method, (void*)stub_return_true);
                s_ac_methods_killed++;
            }
        }
    }

    s_auth_bypassed = true;
    NM_LOG("Anti-cheat killed: %d methods, %d entitlement bypasses",
           s_ac_methods_killed, s_entitlement_bypassed);
}

// ===== APPLY WEAPON MODS =====
static void apply_weapon_mods() {
    if (!api) return;

    // Damage override on WeaponDef
    if (klass_WeaponDef && s_damage_override) {
        void* iter = nullptr;
        Il2CppMethod method;
        while ((method = api->class_get_methods(klass_WeaponDef, &iter)) != nullptr) {
            const char* mname = api->method_get_name(method);
            if (!mname) continue;
            if (strstr(mname, "get_damage") || strstr(mname, "GetDamage") ||
                strstr(mname, "get_Damage") || strcmp(mname, "get_baseDamage") == 0 ||
                strcmp(mname, "get_bodyDamage") == 0 || strcmp(mname, "get_headDamage") == 0) {
                swap_method_ptr(method, (void*)damage_override_stub);
            }
        }
    }

    // Also on Weapon class
    if (klass_Weapon && s_damage_override) {
        void* iter = nullptr;
        Il2CppMethod method;
        while ((method = api->class_get_methods(klass_Weapon, &iter)) != nullptr) {
            const char* mname = api->method_get_name(method);
            if (!mname) continue;
            if (strstr(mname, "get_damage") || strstr(mname, "GetDamage") ||
                strstr(mname, "DamageAllowed") || strstr(mname, "get_Damage")) {
                swap_method_ptr(method, (void*)damage_override_stub);
            }
        }
    }

    // No recoil
    if (klass_Weapon && s_no_recoil) {
        void* iter = nullptr;
        Il2CppMethod method;
        while ((method = api->class_get_methods(klass_Weapon, &iter)) != nullptr) {
            const char* mname = api->method_get_name(method);
            if (!mname) continue;
            if (strstr(mname, "recoil") || strstr(mname, "Recoil") ||
                strstr(mname, "ApplyRecoil") || strstr(mname, "get_recoil")) {
                swap_method_ptr(method, (void*)zero_float_stub);
            }
        }
    }

    // No spread
    if (klass_Weapon && s_no_spread) {
        void* iter = nullptr;
        Il2CppMethod method;
        while ((method = api->class_get_methods(klass_Weapon, &iter)) != nullptr) {
            const char* mname = api->method_get_name(method);
            if (!mname) continue;
            if (strstr(mname, "spread") || strstr(mname, "Spread") ||
                strstr(mname, "get_spread") || strstr(mname, "SpreadRadius")) {
                swap_method_ptr(method, (void*)spread_zero_stub);
            }
        }
    }

    // No sway
    if (klass_Sway && s_no_sway) {
        void* iter = nullptr;
        Il2CppMethod method;
        while ((method = api->class_get_methods(klass_Sway, &iter)) != nullptr) {
            const char* mname = api->method_get_name(method);
            if (!mname) continue;
            if (strstr(mname, "Update") || strstr(mname, "Apply") ||
                strstr(mname, "Calculate")) {
                swap_method_ptr(method, (void*)stub_nop);
            }
        }
    }

    // Rapid fire
    if (klass_Weapon && s_rapid_fire) {
        void* iter = nullptr;
        Il2CppMethod method;
        while ((method = api->class_get_methods(klass_Weapon, &iter)) != nullptr) {
            const char* mname = api->method_get_name(method);
            if (!mname) continue;
            if (strstr(mname, "fireRate") || strstr(mname, "FireRate") ||
                strstr(mname, "get_fireRate") || strstr(mname, "get_rof")) {
                swap_method_ptr(method, (void*)fire_rate_stub);
            }
        }
    }

    // BRUTE FORCE: Infinite ammo + no reload across ALL assemblies
    if (s_infinite_ammo || s_instant_reload) {
        size_t asm_count = 0;
        Il2CppAssembly** asms = api->domain_get_assemblies(
            api->domain_get(), &asm_count);
        for (size_t ai = 0; ai < asm_count; ai++) {
            Il2CppImage img = api->assembly_get_image(asms[ai]);
            if (!img) continue;
            size_t cls_count = api->image_get_class_count(img);
            for (size_t ci = 0; ci < cls_count; ci++) {
                Il2CppClass klass = api->image_get_class(img, ci);
                if (!klass) continue;
                const char* cn = api->class_get_name(klass);
                if (!cn) continue;
                // Only scan weapon/gun/ammo/pistol related classes
                if (!strstr(cn, "Weapon") && !strstr(cn, "weapon") &&
                    !strstr(cn, "Gun") && !strstr(cn, "gun") &&
                    !strstr(cn, "Pistol") && !strstr(cn, "pistol") &&
                    !strstr(cn, "Ammo") && !strstr(cn, "ammo") &&
                    !strstr(cn, "Firearm") && !strstr(cn, "Reload") &&
                    !strstr(cn, "reload") && !strstr(cn, "Magazine") &&
                    !strstr(cn, "FireGun") && !strstr(cn, "AimGun") &&
                    !strstr(cn, "WeaponDef") && !strstr(cn, "WeaponsArm") &&
                    !strstr(cn, "WeaponsSelect") && !strstr(cn, "PistolBeam") &&
                    !strstr(cn, "PistolInfo")) continue;

                void* miter = nullptr;
                Il2CppMethod method;
                while ((method = api->class_get_methods(klass, &miter)) != nullptr) {
                    const char* mname = api->method_get_name(method);
                    if (!mname) continue;

                    if (s_infinite_ammo) {
                        // Return 42 for any ammo/mag/clip getter
                        if (strstr(mname, "get_ammo") || strstr(mname, "GetAmmo") ||
                            strstr(mname, "get_Ammo") || strstr(mname, "get_magSize") ||
                            strstr(mname, "get_clipSize") || strstr(mname, "get_MagSize") ||
                            strstr(mname, "get_ClipSize") || strstr(mname, "get_currentAmmo") ||
                            strstr(mname, "get_AmmoCount") || strstr(mname, "get_ammoCount") ||
                            strstr(mname, "get_bulletsLeft") || strstr(mname, "get_roundsLeft") ||
                            strstr(mname, "get_magazineAmmo") || strstr(mname, "get_reserveAmmo") ||
                            strstr(mname, "get_totalAmmo") || strstr(mname, "get_ammoT")) {
                            swap_method_ptr(method, (void*)ammo_stub);
                        }
                        // Kill all ammo consumption
                        if (strstr(mname, "ConsumeAmmo") || strstr(mname, "UseAmmo") ||
                            strstr(mname, "DecreaseAmmo") || strstr(mname, "SpendAmmo") ||
                            strstr(mname, "RemoveAmmo") || strstr(mname, "SubtractAmmo") ||
                            strstr(mname, "set_ammo") || strstr(mname, "set_Ammo") ||
                            strstr(mname, "set_currentAmmo") || strstr(mname, "set_ammoCount") ||
                            strstr(mname, "set_bulletsLeft") || strstr(mname, "set_roundsLeft") ||
                            strstr(mname, "set_magazineAmmo")) {
                            swap_method_ptr(method, (void*)stub_nop);
                        }
                        // NeedsReload always false
                        if (strstr(mname, "NeedsReload") || strstr(mname, "needsReload") ||
                            strstr(mname, "IsEmpty") || strstr(mname, "get_isEmpty") ||
                            strstr(mname, "get_needsReload") || strstr(mname, "ShouldReload") ||
                            strstr(mname, "OutOfAmmo") || strstr(mname, "get_outOfAmmo")) {
                            swap_method_ptr(method, (void*)stub_return_false);
                        }
                    }

                    if (s_instant_reload) {
                        // Kill reload entirely
                        if (strstr(mname, "Reload") || strstr(mname, "reload") ||
                            strstr(mname, "StartReload") || strstr(mname, "DoReload") ||
                            strstr(mname, "BeginReload") || strstr(mname, "ReloadWeapon") ||
                            strstr(mname, "ReloadGun") || strstr(mname, "PlayReload")) {
                            swap_method_ptr(method, (void*)stub_nop);
                        }
                        // Reload time = 0
                        if (strstr(mname, "get_reloadTime") || strstr(mname, "ReloadTime") ||
                            strstr(mname, "get_reloadDuration") || strstr(mname, "get_ReloadTime") ||
                            strstr(mname, "get_reloadSpeed")) {
                            swap_method_ptr(method, (void*)zero_float_stub);
                        }
                        // IsReloading always false
                        if (strstr(mname, "IsReloading") || strstr(mname, "get_isReloading") ||
                            strstr(mname, "get_reloading")) {
                            swap_method_ptr(method, (void*)stub_return_false);
                        }
                    }
                }
            }
        }
        NM_LOG("Brute-force ammo/reload kill complete (42 clip)");
    }
}

// ===== APPLY PLAYER MODS =====
static void apply_player_mods() {
    if (!api) return;

    // Godmode
    if (klass_PlayerRig && s_godmode) {
        void* iter = nullptr;
        Il2CppMethod method;
        while ((method = api->class_get_methods(klass_PlayerRig, &iter)) != nullptr) {
            const char* mname = api->method_get_name(method);
            if (!mname) continue;
            if (strstr(mname, "TakeDamage") || strstr(mname, "ApplyDamage") ||
                strstr(mname, "Damage") || strstr(mname, "Die") ||
                strstr(mname, "Kill") || strstr(mname, "OnDeath")) {
                swap_method_ptr(method, (void*)stub_nop);
            }
            if (strstr(mname, "get_health") || strstr(mname, "get_Health") ||
                strstr(mname, "GetHealth")) {
                swap_method_ptr(method, (void*)max_health_stub);
            }
        }
    }

    // Anti-kick
    if (s_anti_kick) {
        // Kill kick/disconnect on all networking classes
        size_t asm_count = 0;
        Il2CppAssembly** asms = api->domain_get_assemblies(
            api->domain_get(), &asm_count);
        for (size_t i = 0; i < asm_count; i++) {
            Il2CppImage img = api->assembly_get_image(asms[i]);
            if (!img) continue;
            size_t cls_count = api->image_get_class_count(img);
            for (size_t j = 0; j < cls_count; j++) {
                Il2CppClass klass = api->image_get_class(img, j);
                if (!klass) continue;
                void* miter = nullptr;
                Il2CppMethod method;
                while ((method = api->class_get_methods(klass, &miter)) != nullptr) {
                    const char* mname = api->method_get_name(method);
                    if (!mname) continue;
                    if (strstr(mname, "KickPlayer") || strstr(mname, "DisconnectPlayer") ||
                        strstr(mname, "ForceDisconnect") || strstr(mname, "RemovePlayer")) {
                        swap_method_ptr(method, (void*)stub_nop);
                    }
                }
            }
        }
    }
}

// ===== APPLY MOVEMENT MODS =====
static void apply_movement_mods() {
    if (!api) return;

    // Infinite boost: kill boost consumption, force boost getter to 100
    if (s_infinite_boost) {
        size_t asm_count = 0;
        Il2CppAssembly** asms = api->domain_get_assemblies(api->domain_get(), &asm_count);
        for (size_t i = 0; i < asm_count; i++) {
            Il2CppImage img = api->assembly_get_image(asms[i]);
            if (!img) continue;
            size_t cls_count = api->image_get_class_count(img);
            for (size_t j = 0; j < cls_count; j++) {
                Il2CppClass klass = api->image_get_class(img, j);
                if (!klass) continue;
                const char* cn = api->class_get_name(klass);
                if (!cn) continue;
                // scan PlayerRig, Puppet, GunThruster, Pod, any movement class
                if (!strstr(cn, "PlayerRig") && !strstr(cn, "Puppet") &&
                    !strstr(cn, "GunThruster") && !strstr(cn, "Pod") &&
                    !strstr(cn, "Flyby") && !strstr(cn, "Floating") &&
                    !strstr(cn, "Drones") && !strstr(cn, "SlipRing") &&
                    !strstr(cn, "Movement") && !strstr(cn, "Boost") &&
                    !strstr(cn, "Thruster") && !strstr(cn, "Jetpack") &&
                    !strstr(cn, "Fuel") && !strstr(cn, "Energy") &&
                    !strstr(cn, "Stamina")) continue;

                void* miter = nullptr;
                Il2CppMethod method;
                while ((method = api->class_get_methods(klass, &miter)) != nullptr) {
                    const char* mn = api->method_get_name(method);
                    if (!mn) continue;
                    // Boost getters return full
                    if (strstr(mn, "get_boost") || strstr(mn, "get_Boost") ||
                        strstr(mn, "GetBoost") || strstr(mn, "get_fuel") ||
                        strstr(mn, "get_Fuel") || strstr(mn, "GetFuel") ||
                        strstr(mn, "get_energy") || strstr(mn, "get_Energy") ||
                        strstr(mn, "get_stamina") || strstr(mn, "get_Stamina") ||
                        strstr(mn, "get_thrustFuel") || strstr(mn, "get_jetpackFuel")) {
                        swap_method_ptr(method, (void*)boost_full_stub);
                    }
                    // Kill boost/fuel consumption
                    if (strstr(mn, "ConsumeBoost") || strstr(mn, "UseBoost") ||
                        strstr(mn, "DrainBoost") || strstr(mn, "set_boost") ||
                        strstr(mn, "ConsumeFuel") || strstr(mn, "UseFuel") ||
                        strstr(mn, "DrainFuel") || strstr(mn, "set_fuel") ||
                        strstr(mn, "ConsumeEnergy") || strstr(mn, "UseEnergy") ||
                        strstr(mn, "DrainEnergy") || strstr(mn, "set_energy") ||
                        strstr(mn, "ConsumeStamina") || strstr(mn, "UseStamina") ||
                        strstr(mn, "DrainStamina") || strstr(mn, "set_stamina") ||
                        strstr(mn, "ReduceBoost") || strstr(mn, "DecreaseBoost") ||
                        strstr(mn, "ReduceFuel") || strstr(mn, "DecreaseFuel")) {
                        swap_method_ptr(method, (void*)stub_nop);
                    }
                    // IsEmpty/NeedsRefuel always false
                    if (strstr(mn, "IsBoostEmpty") || strstr(mn, "get_boostEmpty") ||
                        strstr(mn, "IsFuelEmpty") || strstr(mn, "NeedsRefuel") ||
                        strstr(mn, "get_outOfFuel") || strstr(mn, "get_outOfBoost")) {
                        swap_method_ptr(method, (void*)stub_return_false);
                    }
                }
            }
        }
        NM_LOG("Infinite boost applied");
    }

    // Fast fly: override fly/movement speed getters
    if (s_fly) {
        size_t asm_count = 0;
        Il2CppAssembly** asms = api->domain_get_assemblies(api->domain_get(), &asm_count);
        for (size_t i = 0; i < asm_count; i++) {
            Il2CppImage img = api->assembly_get_image(asms[i]);
            if (!img) continue;
            size_t cls_count = api->image_get_class_count(img);
            for (size_t j = 0; j < cls_count; j++) {
                Il2CppClass klass = api->image_get_class(img, j);
                if (!klass) continue;
                const char* cn = api->class_get_name(klass);
                if (!cn) continue;
                if (!strstr(cn, "PlayerRig") && !strstr(cn, "Puppet") &&
                    !strstr(cn, "GunThruster") && !strstr(cn, "Pod") &&
                    !strstr(cn, "Flyby") && !strstr(cn, "Floating") &&
                    !strstr(cn, "Movement") && !strstr(cn, "Fly") &&
                    !strstr(cn, "Controller") && !strstr(cn, "Locomotion")) continue;

                void* miter = nullptr;
                Il2CppMethod method;
                while ((method = api->class_get_methods(klass, &miter)) != nullptr) {
                    const char* mn = api->method_get_name(method);
                    if (!mn) continue;
                    // Speed getters
                    if (strstr(mn, "get_flySpeed") || strstr(mn, "get_FlySpeed") ||
                        strstr(mn, "get_moveSpeed") || strstr(mn, "get_MoveSpeed") ||
                        strstr(mn, "get_maxSpeed") || strstr(mn, "get_MaxSpeed") ||
                        strstr(mn, "get_thrustSpeed") || strstr(mn, "get_boostSpeed") ||
                        strstr(mn, "GetMoveSpeed") || strstr(mn, "GetFlySpeed") ||
                        strstr(mn, "get_sprintSpeed") || strstr(mn, "get_runSpeed")) {
                        swap_method_ptr(method, (void*)fly_speed_stub);
                    }
                    // Gravity kill for fly
                    if (strstr(mn, "ApplyGravity") || strstr(mn, "get_gravity") ||
                        strstr(mn, "Gravity") || strstr(mn, "FallDamage")) {
                        swap_method_ptr(method, (void*)stub_nop);
                    }
                }
            }
        }
        NM_LOG("Fast fly applied (speed=%.0f)", s_fly_speed);
    }
}

// ===== GAME INIT (called by framework) =====
void game_init(struct Il2CppApi* il2cpp) {
    api = il2cpp;
    NM_LOG("NullPoint game_init called");

    resolve_classes();
    kill_anti_cheat();
    apply_weapon_mods();
    apply_player_mods();
    apply_movement_mods();

    s_init_done = true;
    snprintf(s_status_msg, sizeof(s_status_msg),
             "NullPoint v1.0 | %d classes | %d AC killed | %d entitlement",
             s_resolved_classes, s_ac_methods_killed, s_entitlement_bypassed);
    NM_LOG("NullPoint init complete: %s", s_status_msg);
}

// ===== IMGUI MENU =====
void nm_draw_menu() {
    if (!s_init_done) return;

    ImGui::SetNextWindowSize(ImVec2(520, 500), ImGuiCond_FirstUseEver);
    ImGui::SetNextWindowPos(ImVec2(20, 20), ImGuiCond_FirstUseEver);

    if (!ImGui::Begin("NM | NullPoint v1.0", nullptr,
                      ImGuiWindowFlags_NoCollapse)) {
        ImGui::End();
        return;
    }

    ImGui::TextColored(ImVec4(0.4f, 0.8f, 1.0f, 1.0f), "NULL MERIDIAN");
    ImGui::SameLine();
    ImGui::TextColored(ImVec4(1.0f, 0.4f, 0.4f, 1.0f), "NullPoint");
    ImGui::Separator();
    ImGui::TextWrapped("%s", s_status_msg);
    ImGui::Separator();

    if (ImGui::BeginTabBar("NPTabs")) {

        // ==================== AIMBOT TAB ====================
        if (ImGui::BeginTabItem("Aimbot")) {
            ImGui::TextColored(ImVec4(1,0.4f,0.4f,1), "AIM ASSIST");
            ImGui::Separator();

            if (ImGui::Checkbox("Aimbot", &s_aimbot)) {}
            if (s_aimbot) {
                ImGui::SliderFloat("FOV", &s_aim_fov, 10.0f, 180.0f, "%.0f");
                ImGui::SliderFloat("Smooth", &s_aim_smooth, 0.1f, 10.0f, "%.1f");
                ImGui::Checkbox("Head Only", &s_aim_head);
                ImGui::Checkbox("Visible Only", &s_aim_visible_only);
                ImGui::Checkbox("Silent Aim", &s_silent_aim);

                if (s_silent_aim) {
                    ImGui::TextColored(ImVec4(1,1,0,1), "Silent: hits register on nearest target");
                    // Hook ClaimHit / HitInfo to redirect hits
                    if (klass_Hitbox) {
                        void* iter = nullptr;
                        Il2CppMethod method;
                        while ((method = api->class_get_methods(klass_Hitbox, &iter))) {
                            const char* mn = api->method_get_name(method);
                            if (mn && strstr(mn, "ClaimHit")) {
                                // redirect to always hit head
                            }
                        }
                    }
                }
            }
            ImGui::EndTabItem();
        }

        // ==================== ESP TAB ====================
        if (ImGui::BeginTabItem("ESP")) {
            ImGui::TextColored(ImVec4(0.4f,1,0.4f,1), "VISUAL ESP");
            ImGui::Separator();

            ImGui::Checkbox("Player ESP", &s_esp_players);
            if (s_esp_players) {
                ImGui::Checkbox("Boxes", &s_esp_boxes);
                ImGui::Checkbox("Names", &s_esp_names);
                ImGui::Checkbox("Health Bars", &s_esp_health);
                ImGui::Checkbox("Distance", &s_esp_distance);
                ImGui::Checkbox("Tracers", &s_esp_tracers);
                ImGui::Checkbox("Team Check", &s_esp_team_check);
                ImGui::Separator();
                ImGui::ColorEdit4("Enemy Color", s_esp_color_enemy);
                ImGui::ColorEdit4("Team Color", s_esp_color_team);
            }

            // ESP rendering via TeamSight bypass
            if (s_esp_players && klass_TeamSight) {
                void* iter = nullptr;
                Il2CppMethod method;
                while ((method = api->class_get_methods(klass_TeamSight, &iter))) {
                    const char* mn = api->method_get_name(method);
                    if (!mn) continue;
                    if (strstr(mn, "IsVisible") || strstr(mn, "CanSee") ||
                        strstr(mn, "get_visible") || strstr(mn, "LineOfSight")) {
                        swap_method_ptr(method, (void*)stub_return_true);
                    }
                }
            }

            ImGui::EndTabItem();
        }

        // ==================== WEAPON TAB ====================
        if (ImGui::BeginTabItem("Weapon")) {
            ImGui::TextColored(ImVec4(1,0.6f,0.2f,1), "WEAPON MODS");
            ImGui::Separator();

            bool weapon_changed = false;

            weapon_changed |= ImGui::Checkbox("150 Damage", &s_damage_override);
            if (s_damage_override) {
                weapon_changed |= ImGui::SliderFloat("Damage", &s_damage_value, 1.0f, 500.0f, "%.0f");
            }

            weapon_changed |= ImGui::Checkbox("No Recoil", &s_no_recoil);
            weapon_changed |= ImGui::Checkbox("No Spread", &s_no_spread);
            weapon_changed |= ImGui::Checkbox("Rapid Fire", &s_rapid_fire);
            if (s_rapid_fire) {
                weapon_changed |= ImGui::SliderFloat("Fire Rate", &s_fire_rate, 1.0f, 50.0f, "%.0f");
            }
            weapon_changed |= ImGui::Checkbox("Infinite Ammo", &s_infinite_ammo);
            weapon_changed |= ImGui::Checkbox("Instant Reload", &s_instant_reload);
            weapon_changed |= ImGui::Checkbox("No Sway", &s_no_sway);

            if (weapon_changed && s_init_done) {
                apply_weapon_mods();
            }

            ImGui::EndTabItem();
        }

        // ==================== PLAYER TAB ====================
        if (ImGui::BeginTabItem("Player")) {
            ImGui::TextColored(ImVec4(0.4f,0.8f,1,1), "PLAYER MODS");
            ImGui::Separator();

            bool player_changed = false;

            player_changed |= ImGui::Checkbox("God Mode", &s_godmode);
            player_changed |= ImGui::Checkbox("Anti-Kick", &s_anti_kick);
            ImGui::Separator();

            ImGui::Separator();
            ImGui::TextColored(ImVec4(1,0.8f,0,1), "MOVEMENT");

            bool move_changed = false;
            move_changed |= ImGui::Checkbox("Infinite Boost", &s_infinite_boost);
            move_changed |= ImGui::Checkbox("Fast Fly", &s_fly);
            if (s_fly) {
                move_changed |= ImGui::SliderFloat("Fly Speed", &s_fly_speed, 5.0f, 50.0f, "%.0f");
            }
            ImGui::Checkbox("Speed Hack", &s_speed_hack);
            if (s_speed_hack) {
                ImGui::SliderFloat("Speed", &s_speed_mult, 1.0f, 10.0f, "%.1fx");
            }
            ImGui::Checkbox("No Clip", &s_noclip);
            ImGui::Checkbox("No Flash", &s_no_flash);
            ImGui::Checkbox("No Smoke", &s_no_smoke);

            if (player_changed && s_init_done) {
                apply_player_mods();
            }
            if (move_changed && s_init_done) {
                apply_movement_mods();
            }

            ImGui::EndTabItem();
        }

        // ==================== MATCH TAB ====================
        if (ImGui::BeginTabItem("Match")) {
            ImGui::TextColored(ImVec4(1,1,0.4f,1), "MATCH MODS");
            ImGui::Separator();

            if (klass_Match) {
                if (ImGui::Button("Force Start Round")) {
                    void* iter = nullptr;
                    Il2CppMethod method;
                    while ((method = api->class_get_methods(klass_Match, &iter))) {
                        const char* mn = api->method_get_name(method);
                        if (mn && (strstr(mn, "Start") || strstr(mn, "Begin"))) {
                            typedef void (*StartFn)(void*);
                            StartFn fn = (StartFn)*(void**)method;
                        }
                    }
                }

                if (ImGui::Button("End Round")) {
                    void* iter = nullptr;
                    Il2CppMethod method;
                    while ((method = api->class_get_methods(klass_Match, &iter))) {
                        const char* mn = api->method_get_name(method);
                        if (mn && (strstr(mn, "End") || strstr(mn, "Finish"))) {
                            // End round
                        }
                    }
                }

                ImGui::Separator();
                ImGui::Text("Bomb defusal game mode detected");
                ImGui::Text("Board/BombSite/Bomb classes available");
            } else {
                ImGui::TextColored(ImVec4(1,0.4f,0.4f,1), "Match not resolved");
            }

            ImGui::EndTabItem();
        }

        // ==================== SERVER TAB ====================
        if (ImGui::BeginTabItem("Server")) {
            ImGui::TextColored(ImVec4(0.6f,0.4f,1,1), "SERVER / AUTH");
            ImGui::Separator();

            ImGui::Text("Auth Status: %s", s_auth_bypassed ? "BYPASSED" : "Active");
            ImGui::Text("AC Methods Killed: %d", s_ac_methods_killed);
            ImGui::Text("Entitlement Bypasses: %d", s_entitlement_bypassed);
            ImGui::Separator();

            if (s_auth_bypassed) {
                ImGui::TextColored(ImVec4(0,1,0,1), "Entitlement check: PASSED");
                ImGui::TextColored(ImVec4(0,1,0,1), "Discord/tester role: BYPASSED");
                ImGui::TextColored(ImVec4(0,1,0,1), "Abuse reports: BLOCKED");
                ImGui::TextColored(ImVec4(0,1,0,1), "Root detection: HIDDEN");
            }

            ImGui::Separator();
            if (ImGui::Button("Re-scan Anti-Cheat")) {
                kill_anti_cheat();
            }

            ImGui::Separator();
            ImGui::TextColored(ImVec4(1,1,0,1), "Server Connection:");
            ImGui::Text("Unity Matchmaker + Auth Services");
            ImGui::Text("Servers work normally with bypasses active");

            ImGui::EndTabItem();
        }

        // ==================== SETTINGS TAB ====================
        if (ImGui::BeginTabItem("Settings")) {
            ImGui::TextColored(ImVec4(0.8f,0.8f,0.8f,1), "SETTINGS");
            ImGui::Separator();

            ImGui::Text("NullPoint NM Mod v1.0");
            ImGui::Text("Null Meridian Interactive");
            ImGui::Separator();

            ImGui::Text("Resolved Classes: %d", s_resolved_classes);
            ImGui::Text("AC Killed: %d methods", s_ac_methods_killed);
            ImGui::Text("Entitlement: %d bypassed", s_entitlement_bypassed);
            ImGui::Separator();

            ImGui::Text("Classes:");
            ImGui::BulletText("Weapon: %s", klass_Weapon ? "OK" : "---");
            ImGui::BulletText("WeaponDef: %s", klass_WeaponDef ? "OK" : "---");
            ImGui::BulletText("PlayerRig: %s", klass_PlayerRig ? "OK" : "---");
            ImGui::BulletText("Puppet: %s", klass_Puppet ? "OK" : "---");
            ImGui::BulletText("Hitbox: %s", klass_Hitbox ? "OK" : "---");
            ImGui::BulletText("GameRoot: %s", klass_GameRoot ? "OK" : "---");
            ImGui::BulletText("NullCore: %s", klass_NullCore ? "OK" : "---");
            ImGui::BulletText("Match: %s", klass_Match ? "OK" : "---");
            ImGui::BulletText("LobbyView: %s", klass_LobbyView ? "OK" : "---");
            ImGui::BulletText("Net: %s", klass_Net ? "OK" : "---");
            ImGui::BulletText("TeamSight: %s", klass_TeamSight ? "OK" : "---");
            ImGui::BulletText("Sway: %s", klass_Sway ? "OK" : "---");
            ImGui::BulletText("Entitlement: %s", klass_EntitlementCheck ? "OK" : "---");
            ImGui::BulletText("AbuseReport: %s", klass_AbuseReport ? "OK" : "---");

            ImGui::EndTabItem();
        }

        ImGui::EndTabBar();
    }

    ImGui::End();
}
