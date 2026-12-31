/* ar_combat.h - players, anti-cheat bypass, guard/unlock patches, weapons,
 * aimbot, grenades and overpowered actions. */
#pragma once

/* ----------------------------- player / network ----------------------------- */
static void *ar_net_class(void) {
    static void *k = nullptr;
    static bool tried = false;
    if (tried) return k;
    tried = true;
    k = ar_cls("DLARX_NetworkPlayer");
    if (!k) k = ar_cls("NetworkPlayer");
    if (!k) k = ar_cls("DLAR.Networking.DLARX_NetworkPlayer");
    if (k) LOGI("[+] NetworkPlayer class: %s", g_api.class_get_name ? g_api.class_get_name(k) : "?");
    return k;
}
static bool ar_has_input_authority(void *player) {
    if (!player) return false;
    const char *names[] = {"get_HasInputAuthority", "HasInputAuthority"};
    for (int i = 0; i < 2; i++)
        if (ar_has(player, names[i], 0)) return r_bool(ar_call0(player, names[i]));
    void *obj = ar_call0(player, "get_Object");
    if (obj) {
        for (int i = 0; i < 2; i++)
            if (ar_has(obj, names[i], 0)) return r_bool(ar_call0(obj, names[i]));
    }
    return false;
}
static Vec3 ar_head_pos(void *player) {
    if (!ar_is_alive(player)) return v3(0, 0, 0);
    const char *fields[] = {"headTransform", "head", "Head", "headAnchor", "cameraAnchor"};
    for (int i = 0; i < 5; i++) {
        void *f = ar_fld_of(player, fields[i]);
        if (!f || !g_api.field_get_type) continue;
        char tn[64] = {0};
        ar_type_name(g_api.field_get_type(f), tn, sizeof(tn));
        if (strstr(tn, "Transform") || strstr(tn, "GameObject") || strstr(tn, "Camera")) {
            void *v = ar_fget_obj(player, fields[i]);
            if (ar_is_alive(v)) {
                void *tr = ar_tr_of(v);
                Vec3 p = ar_tr_pos(tr);
                if (v3_len(p) > 0.01f) return p;
            }
        }
    }
    Vec3 p = ar_tr_pos(ar_tr_of(player));
    return v3(p.x, p.y + 1.35f, p.z);
}
static float ar_read_health(void *player) {
    if (!ar_is_alive(player)) return -1.f;
    const char *names[] = {"get_DLAR_Player_Health", "get_Health", "get_CurrentHealth"};
    for (int i = 0; i < 3; i++) {
        void *m = meth(ar_obj_cls(player), names[i], 0);
        if (!m) continue;
        void *r = invoke0(m, player);
        if (!r) continue;
        const void *rt = g_api.method_get_return_type ? g_api.method_get_return_type(m) : nullptr;
        float v = 0.f;
        if (ar_num_from(r, rt, &v)) return v;
        /* Health can be a wrapper object: read its value accessors by type. */
        if (!g_api.class_is_assignable_from || !k_ar_object || !g_api.class_is_assignable_from(k_ar_object, ar_obj_cls(r))) {
            const char *acc[] = {"get_CurrentHealth", "get_currentHealth", "get_Health", "get_health", "get_CurrentHP",
                                 "get_HP", "GetCurrentHealth", "GetHealth", "get_HealthValue"};
            for (int k = 0; k < 9; k++) {
                void *am = meth(ar_obj_cls(r), acc[k], 0);
                if (!am) continue;
                float n = 0.f;
                const void *at = g_api.method_get_return_type ? g_api.method_get_return_type(am) : nullptr;
                if (ar_num_from(invoke0(am, r), at, &n)) return n;
            }
            const char *flds[] = {"currentHealth", "_currentHealth", "CurrentHealth", "health", "_health", "Health",
                                  "currentHP", "_currentHP", "CurrentHP", "HP", "<CurrentHealth>k__BackingField",
                                  "<Health>k__BackingField"};
            for (int k = 0; k < 12; k++) {
                if (!ar_fld_of(r, flds[k])) continue;
                float n = ar_fget_num(r, flds[k]);
                if (isfinite(n)) return n;
            }
        }
    }
    return -1.f;
}
static bool ar_net_is_local(void *p) { return p && g_ar.net_local && p == g_ar.net_local; }
static void *ar_local_net_refresh(void) {
    /* FindObjectsByType looks through every loaded object. It takes very long on a scene
     * that is still loading (100 ms to 1 s), and while loading there is no NetworkPlayer
     * yet. Search at most every 0.25 s when a player is found, every 1 s while nothing is
     * found, and back off up to 8 s while each search is slow. */
    static long long last_try = 0, wait_ns = 1000000000LL;
    long long begin = mono_ns();
    if (last_try && begin - last_try < wait_ns) return g_ar.net_local;
    last_try = begin;
    void *k = ar_net_class();
    if (!k) return nullptr;
    ArList l = ar_find(k, 0);
    long long searched = mono_ns();
    void *best = nullptr;
    for (int i = 0; i < l.n; i++) {
        void *p = ar_arr_at(l.arr, i);
        if (!ar_is_alive(p)) continue;
        if (ar_has_input_authority(p)) {
            best = p;
            break;
        }
    }
    if (!best && g_ar.pc) {
        Vec3 o = ar_tr_pos(ar_tr_of(g_ar.pc));
        float bestd = 1e9f;
        for (int i = 0; i < l.n; i++) {
            void *p = ar_arr_at(l.arr, i);
            if (!ar_is_alive(p)) continue;
            Vec3 q = ar_tr_pos(ar_tr_of(p));
            Vec3 d = v3_sub(q, o);
            float dd = v3_dot(d, d);
            if (dd < bestd) {
                bestd = dd;
                best = p;
            }
        }
    }
    g_ar.net_local = best;
    {
        long long cost = searched - begin;
        if (best) wait_ns = 250000000LL;
        else if (cost > 40000000LL) {
            wait_ns *= 2;
            if (wait_ns > 8000000000LL) wait_ns = 8000000000LL;
        } else wait_ns = 1000000000LL;
    }
    if (searched - begin > 30000000LL)
        LOGI("[perf] NetworkPlayer search %.0f ms, found %d, list %d", (double)(searched - begin) * 1e-6, best ? 1 : 0,
             l.n);
    return best;
}
static void ar_refresh_pc(void) {
    /* FindObjectsByType scans every loaded object (about 25 ms in a busy scene, up to
     * 1 s while a scene loads). Once the player is found, keep it until the game destroys
     * it. While it is missing, search at most twice a second, and back off up to 8 s
     * while each search is slow. */
    if (ar_is_alive(g_ar.pc)) return;
    static long long last_try = 0, wait_ns = 500000000LL;
    long long nn = mono_ns();
    if (last_try && nn - last_try < wait_ns) return;
    last_try = nn;
    g_ar.last_pc = g_ar.frame;
    void *k = ar_cls("PlayerController");
    g_ar.pc = nullptr;
    if (!k) return;
    ArList l = ar_find(k, 0);
    long long searched = mono_ns();
    void *first = nullptr;
    for (int i = 0; i < l.n; i++) {
        void *pc = ar_arr_at(l.arr, i);
        if (!ar_is_alive(pc)) continue;
        if (!first) first = pc;
        void *cam = ar_fget_obj(pc, "playerCamera");
        if (ar_is_alive(cam)) {
            g_ar.pc = pc;
            break;
        }
    }
    if (!g_ar.pc) g_ar.pc = first;
    {
        long long cost = searched - nn;
        if (g_ar.pc) wait_ns = 500000000LL;
        else if (cost > 40000000LL) {
            wait_ns *= 2;
            if (wait_ns > 8000000000LL) wait_ns = 8000000000LL;
        } else wait_ns = 500000000LL;
    }
    if (searched - nn > 30000000LL)
        LOGI("[perf] PlayerController search %.0f ms, found %d, list %d", (double)(searched - nn) * 1e-6,
             g_ar.pc ? 1 : 0, l.n);
}
static void *ar_pc(void) {
    if (!ar_is_alive(g_ar.pc)) {
        g_ar.last_pc = -1000;
        ar_refresh_pc();
    }
    return g_ar.pc;
}

/* ------------------------------ anti-cheat bypass --------------------------- */
struct ArAcPatch {
    const char *cls;
    const char *method;
    char kind; /* b false, t true, v void noop, a noop all void/bool overloads */
};
static const ArAcPatch g_ar_ac[] = {
    {"ExitGamePunisher", "get_IsSupported", 'b'},
    {"ExitGamePunisher", "get_IsActive", 'b'},
    {"ExitGamePunisher", "get_PunishOnce", 'b'},
    {"ExitGamePunisher", "get_HasPunished", 'b'},
    {"ExitGamePunisher", "Punish", 'v'},
    {"ExitGamePunisher", "OnTemperingDetected", 'v'},
    {"FlipCameraPunisher", "get_IsSupported", 'b'},
    {"FlipCameraPunisher", "get_IsActive", 'b'},
    {"FlipCameraPunisher", "Punish", 'v'},
    {"ReduceFpsPunisher", "get_IsSupported", 'b'},
    {"ReduceFpsPunisher", "get_IsActive", 'b'},
    {"ReduceFpsPunisher", "Punish", 'v'},
    {"AntiCheatMonitor", "OnNext", 'a'},
    {"AntiCheatMonitor", "FixedUpdate", 'v'},
    {"AntiCheatMonitor", "RegisterDetector", 'a'},
    {"AntiCheatMonitor", "RegisterPunisher", 'a'},
    {"AntiCheatManager", "RegisterDetector", 'a'},
    {"AntiCheatManager", "HandleDetectorLifecycleTamper", 'a'},
    {"AntiCheatManager", "HandleDetectorValueTamper", 'a'},
    {"AntiCheatManager", "OnTemperingDetected", 'v'},
    {"AntiCheatManager", "add_TamperDetected", 'a'},
    {"AntiCheatManager", "TriggerTamper", 'a'},
    {"AntiCheatManager", "ReportTamper", 'a'},
    {"AntiCheatManager", "DelayedLifecycleEvaluation", 'v'},
    {"AntiCheatManager", "DiscoverDetectors", 'v'},
    {"AntiCheatRuntimeGuards", "get_ShouldIgnoreTamperCheck", 't'},
    {"AntiCheatRuntimeGuards", "RunAfterDelay", 'v'},
    {"AntiCheatRuntimeGuards", "ArmSceneGuard", 'v'},
    {"AntiCheatRuntimeGuards", "Initialize", 'v'},
    {"AntiCheatValueDetector", "get_UseUpdateLoop", 'b'},
    {"AntiCheatValueDetector", "ShouldEvaluateThisFrame", 'b'},
    {"AntiCheatValueDetector", "AttachToManager", 'a'},
    {"AntiCheatValueDetector", "TryReadValue", 'a'},
    {"AntiCheatValueDetector", "EvaluateLifecycleTamper", 'v'},
    {"AntiCheatValueDetector", "ReportValueTamper", 'a'},
    {"PrimitiveCheatingDetector", "get_IsSupported", 'b'},
    {"PrimitiveCheatingDetector", "get_PossibleCheatingDetected", 'b'},
    {"PrimitiveCheatingDetector", "OnNext", 'a'},
    {"DeviceTimeCheatingDetector", "get_IsSupported", 'b'},
    {"DeviceTimeCheatingDetector", "get_PossibleCheatingDetected", 'b'},
    {"DeviceTimeCheatingDetector", "OnNext", 'a'},
    {"DeviceTimeCheatingDetector", "FixedUpdate", 'v'},
    {"DeviceTimeCheatingDetector", "Start", 'v'},
    {"GameTimeCheatingDetector", "get_IsSupported", 'b'},
    {"GameTimeCheatingDetector", "get_PossibleCheatingDetected", 'b'},
    {"GameTimeCheatingDetector", "OnNext", 'a'},
    {"GameTimeCheatingDetector", "FixedUpdate", 'v'},
    {"GameTimeCheatingDetector", "Start", 'v'},
    {"AndroidDeviceCheatingDetector", "get_IsSupported", 'b'},
    {"AndroidDeviceCheatingDetector", "get_PossibleCheatingDetected", 'b'},
    {"AndroidDeviceCheatingDetector", "OnNext", 'a'},
    {"AndroidDeviceCheatingDetector", "OnDetectCheating", 'a'},
    {"AndroidDeviceCheatingDetector", "Awake", 'v'},
    {"AndroidPackageTamperingDetector", "get_IsSupported", 'b'},
    {"AndroidPackageTamperingDetector", "get_PossibleCheatingDetected", 'b'},
    {"AndroidPackageTamperingDetector", "OnNext", 'a'},
    {"AndroidPackageTamperingDetector", "OnDetectCheating", 'a'},
    {"AndroidPackageTamperingDetector", "Awake", 'v'},
    {"AndroidInstalledApplicationMonitor", "OnStart", 'v'},
    {"AndroidPackageLibraryMonitor", "OnStart", 'v'},
    {"AndroidPackageFingerprintMonitor", "OnStart", 'v'},
    {"AndroidPackageHashMonitor", "OnStart", 'v'},
    {"AndroidPackageSourceMonitor", "OnStart", 'v'},
    {"ADetector", "Notify", 'a'},
    {"ADetector", "Awake", 'v'},
    {"AMonitor", "Notify", 'a'},
    {"AMonitor", "Start", 'v'},
    {"AMonitor", "OnUpdate", 'v'},
    {"DeviceTimeMonitor", "OnStart", 'v'},
    {"GameTimeMonitor", "OnStart", 'v'},
    {"AppLoader", "AntiTamperAsync", 'a'},
    {"GUPSLibraryTamperReporter", "OnAndroidCheatingDetected", 'a'},
};
static bool g_ar_ac_done = false;
static void ar_anticheat_apply(void) {
    if (g_ar_ac_done) return;
    g_ar_ac_done = true;
    int applied = 0, missing = 0;
    for (size_t i = 0; i < sizeof(g_ar_ac) / sizeof(g_ar_ac[0]); i++) {
        const ArAcPatch *e = &g_ar_ac[i];
        void *k = ar_cls(e->cls);
        if (!k) {
            missing++;
            continue;
        }
        if (e->kind == 'v' || e->kind == 'b' || e->kind == 't') {
            const void *m = meth(k, e->method, 0);
            if (!m) {
                missing++;
                continue;
            }
            int rk = e->kind == 'v' ? AR_RET_VOID : (e->kind == 'b' ? AR_RET_FALSE : AR_RET_TRUE);
            if (ar_patch_apply(m, rk)) applied++;
        } else {
            void *iter = nullptr;
            const void *m;
            while ((m = g_api.class_get_methods(k, &iter)) != nullptr) {
                const char *mn = g_api.method_get_name(m);
                if (!mn || strcmp(mn, e->method) != 0) continue;
                const void *rt = g_api.method_get_return_type ? g_api.method_get_return_type(m) : nullptr;
                int rk;
                if (ar_type_has(rt, "Void")) rk = AR_RET_VOID;
                else if (ar_type_has(rt, "Boolean")) rk = AR_RET_FALSE;
                else continue;
                if (ar_patch_apply(m, rk)) applied++;
            }
        }
    }
    LOGI("[+] anti-cheat bypass applied: %d patches, %d missing entries", applied, missing);
}

/* --------------------------- guard / unlock patching ------------------------- */
struct ArBoolPatch {
    const char *cls;
    const char *method;
    int argc;
    int retk;
    const char *p0;
};
/* Resolved guard methods are cached: resolving a method by name takes about 10 ms,
 * so a full Unlock All switch-on took about 370 ms without this cache. */
struct ArBoolCache {
    const ArBoolPatch *e;
    const void *m;
};
static ArBoolCache g_ar_bool_cache[128];
static int g_ar_bool_cache_n = 0;
static bool ar_bool_apply(const ArBoolPatch *e, bool on) {
    const void *m = nullptr;
    for (int i = 0; i < g_ar_bool_cache_n; i++)
        if (g_ar_bool_cache[i].e == e) {
            m = g_ar_bool_cache[i].m;
            break;
        }
    if (!m) {
        void *k = ar_cls(e->cls);
        if (!k) return false;
        m = ar_find_method(k, e->method, e->argc, "Boolean", e->p0, nullptr);
        if (!m) return false;
        if (g_ar_bool_cache_n < 128) {
            g_ar_bool_cache[g_ar_bool_cache_n].e = e;
            g_ar_bool_cache[g_ar_bool_cache_n].m = m;
            g_ar_bool_cache_n++;
        }
    }
    if (on) return ar_patch_apply(m, e->retk);
    ar_patch_restore(m);
    return true;
}

/* Lobby guards: "Use Guns in Lobby" patches bool guards to true. */
static const ArBoolPatch g_ar_lobby_guards[] = {
    {"DLAR_WeaponBase", "CanShootWeapon", 0, AR_RET_TRUE, nullptr},
    {"DLAR_WeaponBase", "IsShootingValid", 0, AR_RET_TRUE, nullptr},
    {"DLAR_WeaponBase", "CanShoot", 0, AR_RET_TRUE, nullptr},
    {"DLAR_WeaponBase", "CanUseWeapon", 0, AR_RET_TRUE, nullptr},
    {"DLAR_WeaponBase", "get_CanShoot", 0, AR_RET_TRUE, nullptr},
    {"DLAR_WeaponBase", "get_CanFire", 0, AR_RET_TRUE, nullptr},
    {"PlayerController", "CanUseWeapons", 0, AR_RET_TRUE, nullptr},
    {"PlayerController", "get_CanUseWeapons", 0, AR_RET_TRUE, nullptr},
    {"PlayerController", "get_CanUseGuns", 0, AR_RET_TRUE, nullptr},
    {"ClipboardWeapon", "CanUseClipboard", 0, AR_RET_TRUE, nullptr},
    {"ClipboardWeapon", "IsPlayerValid", 1, AR_RET_TRUE, nullptr},
    {"ClipboardWeapon", "EnforceDeveloperAccess", 0, AR_RET_TRUE, nullptr},
};
/* Kill in Lobby: health/in-match boolean guards patched to true. */
static const ArBoolPatch g_ar_kill_guards[] = {
    {"HealthManager", "get_CanTakeDamage", 0, AR_RET_TRUE, nullptr},
    {"HealthManager", "CanTakeDamage", 0, AR_RET_TRUE, nullptr},
    {"HealthManager", "get_IsAlive", 0, AR_RET_TRUE, nullptr},
    {"HealthManager", "IsAlive", 0, AR_RET_TRUE, nullptr},
    {"HealthManager", "get_IsInMatch", 0, AR_RET_TRUE, nullptr},
    {"HealthManager", "IsInMatch", 0, AR_RET_TRUE, nullptr},
    {"HealthManager", "get_IsGameActive", 0, AR_RET_TRUE, nullptr},
    {"HealthManager", "IsGameActive", 0, AR_RET_TRUE, nullptr},
    {"HealthManager", "get_DamageEnabled", 0, AR_RET_TRUE, nullptr},
    {"HealthManager", "DamageEnabled", 0, AR_RET_TRUE, nullptr},
    {"HealthManager", "get_CanBeDamaged", 0, AR_RET_TRUE, nullptr},
    {"HealthManager", "CanBeDamaged", 0, AR_RET_TRUE, nullptr},
    {"PlayerHealth", "get_CanTakeDamage", 0, AR_RET_TRUE, nullptr},
    {"PlayerHealth", "CanTakeDamage", 0, AR_RET_TRUE, nullptr},
    {"PlayerHealth", "get_IsAlive", 0, AR_RET_TRUE, nullptr},
    {"PlayerHealth", "get_IsInMatch", 0, AR_RET_TRUE, nullptr},
    {"DLARHealth", "get_CanTakeDamage", 0, AR_RET_TRUE, nullptr},
    {"DLARHealth", "get_IsAlive", 0, AR_RET_TRUE, nullptr},
    {"DLAR_HealthManager", "get_CanTakeDamage", 0, AR_RET_TRUE, nullptr},
    {"DLAR_HealthManager", "get_IsInMatch", 0, AR_RET_TRUE, nullptr},
    {"DLAR_PlayerHealth", "get_CanTakeDamage", 0, AR_RET_TRUE, nullptr},
    {"DLAR_PlayerHealth", "get_IsAlive", 0, AR_RET_TRUE, nullptr},
    {"DLARX_NetworkPlayer", "get_CanTakeDamage", 0, AR_RET_TRUE, nullptr},
};
static void ar_lobby_sync(bool guns, bool kill) {
    int state = (guns ? 1 : 0) | (kill ? 2 : 0);
    if (state == g_ar.lobby_state) return;
    bool want_guns = (state & 1) != 0, want_kill = (state & 2) != 0;
    g_ar.lobby_state = state;
    int n = 0;
    for (size_t i = 0; i < sizeof(g_ar_lobby_guards) / sizeof(g_ar_lobby_guards[0]); i++)
        if (ar_bool_apply(&g_ar_lobby_guards[i], want_guns)) n++;
    for (size_t i = 0; i < sizeof(g_ar_kill_guards) / sizeof(g_ar_kill_guards[0]); i++)
        if (ar_bool_apply(&g_ar_kill_guards[i], want_kill)) n++;
    void *wb = ar_cls("DLAR_WeaponBase");
    if (wb) {
        if (want_kill) {
            if (!g_ar.lobby_static_saved) {
                void *f = fld(wb, "canAnyWeaponShootOrDamage");
                if (f && g_api.field_static_get_value) {
                    uint8_t v = 0;
                    g_api.field_static_get_value(f, &v);
                    g_ar.lobby_static_orig = v != 0;
                    g_ar.lobby_static_saved = true;
                }
            }
            ar_sset_bool(wb, "canAnyWeaponShootOrDamage", true);
        } else if (g_ar.lobby_static_saved) {
            ar_sset_bool(wb, "canAnyWeaponShootOrDamage", g_ar.lobby_static_orig);
        }
    }
    LOGI("[mod] lobby guards: guns=%d kill=%d entries=%d", want_guns, want_kill, n);
}

/* Unlock All: boolean patches (true/false) across locker, loadout and store. */
static const ArBoolPatch g_ar_unlock_list[] = {
    {"PlayfabItem", "IsItemUnlocked", 0, AR_RET_TRUE, nullptr},
    {"PlayerCosmeticsLockerPanel", "IsItemOwned", 1, AR_RET_TRUE, "String"},
    {"UITouchCosmeticSelection", "get_IsOwned", 0, AR_RET_TRUE, nullptr},
    {"UITouchWeaponSelection", "IsCurrentInventoryWeaponLicensed", 0, AR_RET_TRUE, nullptr},
    {"MannequinLockerManager", "CheckIfCanSetNewEquippedItem", 2, AR_RET_TRUE, "Int32"},
    {"DL.Networking.DLPlayFabManagerClient", "get_ItemTestingOverrideEnabled", 0, AR_RET_TRUE, nullptr},
    {"DL.Networking.DLPlayFabManagerClient", "IsItemTestingExcluded", 1, AR_RET_FALSE, "String"},
    {"DL.Networking.DLPlayFabManagerClient", "IsCatalogItemAvailable", 2, AR_RET_TRUE, "DLCatalogItem"},
    {"DL.Networking.DLPlayFabManagerClient", "IsDLItemInCachedInventory", 2, AR_RET_TRUE, "DLCatalogItem"},
    {"DL.Networking.DLPlayFabManagerClient", "IsDLItemInCachedInventoryForStackOrGlobal", 2, AR_RET_TRUE, "DLCatalogItem"},
    {"DL.Networking.DLPlayFabManagerClient", "IsCatalogItemInInventory", 2, AR_RET_TRUE, "String"},
    {"DL.Networking.DLPlayFabManagerClient", "IsCatalogItemInInventoryForStackOrGlobal", 2, AR_RET_TRUE, "String"},
    {"DL.Networking.DLPlayFabManagerClient", "IsBundleItemInInventory", 1, AR_RET_TRUE, "DLCatalogItem"},
    {"UITouchWeaponSelection", "ShouldLockWeapon", 1, AR_RET_FALSE, "DLAR_WeaponBase"},
    {"WeaponsManager", "IsLocalAccountOwnedWeapon", 1, AR_RET_TRUE, "String"},
    {"WeaponsManager", "IsLocalAccountLicensedInventoryWeapon", 2, AR_RET_TRUE, "DLAR_WeaponBase"},
    {"WeaponsManager", "get_ShouldRestrictCurrentLoadoutByActiveInventory", 0, AR_RET_FALSE, nullptr},
    {"WeaponsManager", "ShouldUseActiveInventoryRestriction", 1, AR_RET_FALSE, nullptr},
    {"WeaponsManager", "IsLoadoutWeaponLegitimate", 1, AR_RET_TRUE, nullptr},
    {"UIPanelLoadout", "CanShowPrivilegedWeapon", 1, AR_RET_TRUE, "DLAR_WeaponBase"},
    {"UIPanelLoadout", "IsWeaponAllowedInCurrentMode", 1, AR_RET_TRUE, "DLAR_WeaponBase"},
    {"UIPanelLoadout", "IsWeaponAllowedInCurrentMode", 2, AR_RET_TRUE, "DLAR_WeaponBase"},
    {"UIPanelLoadout", "IsWeaponAllowedByCurrentGameMode", 1, AR_RET_TRUE, "DLAR_WeaponBase"},
    {"UIPanelLoadout", "ShouldIgnoreLoadoutCostInCurrentMode", 0, AR_RET_TRUE, nullptr},
    {"UIPanelLoadout", "RemoveLoadoutWeaponsNotAvailableInInventory", 1, AR_RET_FALSE, nullptr},
    {"UIPanelLoadout", "GetEffectiveLoadoutCost", 1, AR_RET_ZERO, "DLAR_WeaponBase"},
    {"UIPanelWeaponSkins", "get_HideUnavailableAppearanceItems", 0, AR_RET_FALSE, nullptr},
    {"UIPanelWeaponSkins", "ShouldShowSkinInScroller", 1, AR_RET_TRUE, "WeaponSkin"},
    {"UIPanelWeaponSkins", "ShouldShowWrapInScroller", 2, AR_RET_TRUE, "WeaponSkin"},
    {"UIPanelWeaponSkins", "IsSkinUnlockedForUI", 1, AR_RET_TRUE, "WeaponSkin"},
    {"UIPanelWeaponSkins", "IsWrapUnlockedForUI", 1, AR_RET_TRUE, "WeaponWrapScriptable"},
    {"UIPanelWeaponSkins", "IsWrapAppearanceUnlockedForUI", 2, AR_RET_TRUE, "WeaponSkin"},
    {"UIPanelWeaponSkins", "IsCharmUnlockedForUI", 1, AR_RET_TRUE, "WeaponCharm"},
    {"WeaponSkins", "IsStoreUnlockedContract", 1, AR_RET_TRUE, "SkinContractScriptable"},
    {"UITechNode", "IsLockedInBackend", 0, AR_RET_FALSE, nullptr},
    {"UITechNode", "IsAllParentsUnlocked", 0, AR_RET_TRUE, nullptr},
    {"TechNodeWeaponWrap", "IsContractUnlocked", 0, AR_RET_TRUE, nullptr},
};
static bool g_ar_unlock_state = false;
static int g_ar_unlock_entries = 0;
static void ar_unlock_sync(bool on) {
    if (on == g_ar_unlock_state && (on || g_ar_unlock_entries == 0)) {
        if (on && g_ar_unlock_entries > 0) return;
        if (!on && g_ar_unlock_entries == 0) return;
    }
    g_ar_unlock_state = on;
    int n = 0;
    for (size_t i = 0; i < sizeof(g_ar_unlock_list) / sizeof(g_ar_unlock_list[0]); i++)
        if (ar_bool_apply(&g_ar_unlock_list[i], on)) n++;
    g_ar_unlock_entries = on ? n : 0;
    g_ar.unlock_refreshes = on ? 2 : 0;
    LOGI("[mod] unlock all: %s (%d/%d guards)", on ? "on" : "off", n,
         (int)(sizeof(g_ar_unlock_list) / sizeof(g_ar_unlock_list[0])));
}
/* Update panels that were open when Unlock All was switched on. Only two passes run
 * after each switch-on: the searches in here take about 300 ms per pass, and panels
 * opened later already see the patched methods. */
static void ar_unlock_refresh(void) {
    if (!g_mods[M_OP_UNLOCK_ALL].enabled || g_ar.unlock_refreshes <= 0 || g_ar.frame - g_ar.last_unlock_refresh < 30) return;
    g_ar.last_unlock_refresh = g_ar.frame;
    g_ar.unlock_refreshes--;
    struct {
        const char *cls;
        const char *m;
    } calls[] = {
        {"UIPanelLoadout", "LoadWeapons"},
        {"UITouchWeaponSelection", "ResetLockStatus"},
        {"UIPanelWeaponSkins", "RefreshHiddenAppearanceRows"},
        {"UIPanelWeaponSkins", "RefreshUnlocks"},
        {"UIPanelWeaponSkins", "RefreshCharmUnlocks"},
        {"PlayerCosmeticsLockerPanel", "RefreshActiveSlots"},
        {"UITechNode", "SetInitialLockState"},
        {"TechNodeWeaponWrap", "RefreshSecondaryLock"},
    };
    for (size_t i = 0; i < sizeof(calls) / sizeof(calls[0]); i++) {
        void *k = ar_cls(calls[i].cls);
        if (!k) continue;
        ArList l = ar_find(k, 0);
        for (int j = 0; j < l.n; j++) {
            void *o = ar_arr_at(l.arr, j);
            if (ar_is_alive(o)) ar_call0(o, calls[i].m);
        }
    }
}

/* ------------------------- god mode / recoil patches ------------------------- */
static bool ar_set_god_mode(bool enabled) {
    void *local = ar_is_alive(g_ar.net_local) ? g_ar.net_local : ar_local_net_refresh();
    float god_health = 9997999.f, max_health = 200.f;
    void *cw = ar_cls("ClipboardWeapon");
    if (cw) {
        float cfg = ar_sget_num(cw, "GodModeHealth");
        if (isfinite(cfg) && cfg > 0.f) god_health = (float)(int)cfg;
    }
    if (ar_is_alive(local)) {
        void *gm = meth(ar_obj_cls(local), "GetMaxPlayerHealth", 0);
        if (gm) {
            float mh = r_f32(invoke0(gm, local));
            if (isfinite(mh) && mh > 0.f) max_health = (float)(int)mh;
        }
        float cur = ar_read_health(local);
        float want = enabled ? god_health : (max_health < 1.f ? 1.f : max_health);
        bool done = isfinite(cur) && (enabled ? cur >= god_health : cur <= max_health);
        if (!done) {
            const char *setters[] = {"set_DLAR_Player_Health", "set_Health"};
            for (int i = 0; i < 2; i++) {
                void *sm = meth(ar_obj_cls(local), setters[i], 1);
                if (!sm) continue;
                const void *pt = g_api.method_get_param ? g_api.method_get_param(sm, 0) : nullptr;
                if (ar_type_has(pt, "Int32")) {
                    int32_t v = (int32_t)want;
                    invoke1(sm, local, &v);
                } else {
                    invoke1(sm, local, &want);
                }
                break;
            }
            ar_call0(local, "OnVitalsChanged");
            ar_call0(local, "RPC_UpdatePlayerUI");
        }
        float after = ar_read_health(local);
        if (isfinite(after) && (enabled ? after >= god_health : after <= max_health)) return true;
    }
    if (cw) {
        ArList l = ar_find(cw, 1);
        for (int i = 0; i < l.n; i++) {
            void *cb = ar_arr_at(l.arr, i);
            if (!ar_is_alive(cb) || !ar_go_active(ar_go_of(cb))) continue;
            bool cur = r_bool(ar_call0(cb, "IsGodModeEnabled"));
            if (cur != enabled) ar_call0(cb, "ToggleGodMode");
            return r_bool(ar_call0(cb, "IsGodModeEnabled")) == enabled;
        }
    }
    return false;
}

/* --------------------------------- weapons ---------------------------------- */
static int ar_held_weapons(void *pc, void **out, int max) {
    int n = 0;
    if (!ar_is_alive(pc)) return 0;
    const char *names[] = {"GetPreferredHandWeapon", "GetOffHandWeapon"};
    for (int i = 0; i < 2; i++) {
        void *m = meth(ar_obj_cls(pc), names[i], 0);
        if (!m) continue;
        void *w = invoke0(m, pc);
        if (!ar_is_alive(w)) continue;
        bool dup = false;
        for (int j = 0; j < n; j++)
            if (out[j] == w) dup = true;
        if (!dup && n < max) out[n++] = w;
    }
    return n;
}
static bool ar_is_local_weapon(void *w, void **held, int n) {
    for (int i = 0; i < n; i++)
        if (held[i] == w) return true;
    return false;
}
static void *ar_weapon_settings(void *w) {
    if (!ar_is_alive(w)) return nullptr;
    void *s = ar_fget_obj(w, "weaponSettings");
    return ar_is_alive(s) ? s : nullptr;
}
static void ar_topup_weapon(void *w) {
    void *settings = ar_weapon_settings(w);
    if (!settings) return;
    int mag = (int)ar_fget_num(settings, "MagazineCapacity");
    int total = (int)ar_fget_num(settings, "TotalAmmo");
    if (mag > 0) ar_fset_num(w, "<currentAmmo>k__BackingField", (float)mag);
    if (total > 0) {
        int t = total < mag ? mag : total;
        ar_fset_num(w, "<currentTotalAmmo>k__BackingField", (float)t);
    }
}
static void ar_sweep_ammo(void) {
    void *pc = ar_pc();
    void *held[4];
    int n = ar_held_weapons(pc, held, 4);
    for (int i = 0; i < n; i++) ar_topup_weapon(held[i]);
    /* The scene search for ammo storage is slow: do it every 240 frames, not every 6. */
    static int last_storage = 0;
    if (g_ar.frame - last_storage < 240) return;
    last_storage = g_ar.frame;
    void *sk = ar_cls("Weapons.WeaponAmmoStorage");
    if (!sk) return;
    ArList l = ar_find(sk, 0);
    for (int i = 0; i < l.n; i++) {
        void *st = ar_arr_at(l.arr, i);
        if (!ar_is_alive(st)) continue;
        void *w = ar_fget_obj(st, "_weapon");
        if (w && ar_is_local_weapon(w, held, n)) ar_call0(st, "SetMaxAmmo");
    }
}
static void ar_reset_fire_rate_timers(void) {
    void *cm = ar_cls("WeaponFireRateCooldownManager");
    if (!cm) return;
    void *m = meth(cm, "get_Instance", 0);
    if (!m) return;
    void *inst = invoke0(m, nullptr);
    if (inst) ar_call0(inst, "ResetAllTimers");
}
static ArRateSave *ar_rate_slot(void *settings) {
    for (int i = 0; i < g_ar.rate_n; i++)
        if (g_ar.rate[i].settings == settings) return &g_ar.rate[i];
    if (g_ar.rate_n >= AR_RATE_MAX) return nullptr;
    ArRateSave *r = &g_ar.rate[g_ar.rate_n++];
    memset(r, 0, sizeof(*r));
    r->settings = settings;
    return r;
}
static void ar_restore_fire_rates(void) {
    for (int i = 0; i < g_ar.rate_n; i++) {
        ArRateSave *r = &g_ar.rate[i];
        if (!ar_is_alive(r->settings)) continue;
        if (r->hasRate) ar_fset_num(r->settings, "FireRateSeconds", r->rate);
        if (r->hasAuto) ar_fset_bool(r->settings, "isAutomatic", r->autoFire);
    }
    g_ar.rate_n = 0;
}
/* Applies rapid fire / no cooldown to the local held weapons each tick. */
static void ar_apply_weapon_rate(bool rapid, bool nocooldown) {
    if (!rapid && !nocooldown) {
        if (g_ar.rate_n > 0) {
            ar_restore_fire_rates();
            LOGI("[mod] fire rate restored");
        }
        return;
    }
    void *pc = ar_pc();
    void *held[4];
    int n = ar_held_weapons(pc, held, 4);
    for (int i = 0; i < n; i++) {
        void *settings = ar_weapon_settings(held[i]);
        if (!settings) continue;
        ArRateSave *r = ar_rate_slot(settings);
        if (!r) continue;
        if (!r->hasRate) {
            void *f = fld(ar_obj_cls(settings), "FireRateSeconds");
            if (f) {
                r->rate = ar_fget_num(settings, "FireRateSeconds");
                r->hasRate = true;
            }
        }
        if (rapid && !r->hasAuto) {
            void *f = fld(ar_obj_cls(settings), "isAutomatic");
            if (f) {
                r->autoFire = ar_fget_bool(settings, "isAutomatic");
                r->hasAuto = true;
            }
        }
        if (nocooldown) {
            if (r->hasRate && r->rate != 0.f) ar_fset_num(settings, "FireRateSeconds", 0.f);
        } else if (rapid && r->hasRate) {
            float want = r->rate < 0.03f ? r->rate : 0.03f;
            ar_fset_num(settings, "FireRateSeconds", want);
        }
        if (rapid && r->hasAuto && !r->autoFire) ar_fset_bool(settings, "isAutomatic", true);
    }
}
static void *ar_weapon_aim_transform(void *w) {
    const char *fields[] = {"muzzleTransform", "MuzzleTransform", "muzzle", "Muzzle", "barrelTransform",
                            "BarrelTransform", "barrel", "Barrel", "firePoint", "FirePoint", "shootPoint",
                            "ShootPoint", "projectileSpawnPoint", "bulletSpawnPoint", "aimTransform"};
    for (int i = 0; i < 15; i++) {
        void *v = ar_fget_obj(w, fields[i]);
        if (ar_is_alive(v)) {
            void *tr = ar_tr_of(v);
            if (ar_is_alive(tr)) return tr;
        }
    }
    const char *methods[] = {"GetMuzzleTransform", "GetMuzzle", "GetBarrelTransform", "GetFirePoint", "GetShootPoint",
                             "GetProjectileSpawnPoint"};
    for (int i = 0; i < 6; i++) {
        void *v = ar_call0(w, methods[i]);
        if (ar_is_alive(v)) {
            void *tr = ar_tr_of(v);
            if (ar_is_alive(tr)) return tr;
        }
    }
    void *tr = ar_tr_of(w);
    return ar_is_alive(tr) ? tr : nullptr;
}
/* ------------------------------ aimbot -------------------------------------- */
static void *ar_rh_tr(void *pc) {
    if (!ar_is_alive(pc)) return nullptr;
    static const char *r[] = {"handRightAnchor", "rightHandAnchor", "RightHandAnchor", "handRight", "rightHand",
                              "rightHandTransform", "rightController", "rightControllerTransform",
                              "rightControllerAnchor"};
    for (int i = 0; i < 9; i++) {
        void *v = ar_fget_obj(pc, r[i]);
        if (ar_is_alive(v)) {
            void *tr = ar_tr_of(v);
            if (ar_is_alive(tr)) return tr;
        }
    }
    return nullptr;
}
static void *ar_aim_mat_get(void) {
    static void *mat = nullptr;
    if (mat && ar_is_alive(mat)) return mat;
    void *sh = ar_shader_find("Universal Render Pipeline/Unlit");
    if (!sh) sh = ar_shader_find("Unlit/Color");
    if (!sh) sh = ar_shader_find("Sprites/Default");
    if (!sh) return nullptr;
    mat = ar_material_new(sh);
    if (!mat) return nullptr;
    Color c = rgba(1.f, 0.2f, 0.2f, 1.f);
    ar_mat_set_color(mat, "_BaseColor", c);
    ar_mat_set_color(mat, "_Color", c);
    ar_mat_set_float(mat, "_ZTest", 8.f);
    ar_mat_set_float(mat, "_ZWrite", 0.f);
    return mat;
}
/* Makes a LineRenderer on a new GameObject and returns the line component. */
static void *ar_aim_line_new(const char *name, int points, float width, bool loop) {
    void *go = go_new(name);
    if (!go) return nullptr;
    void *lk = ar_cls("UnityEngine.LineRenderer");
    if (!lk) return nullptr;
    void *line = ar_add_comp(go, lk);
    if (!ar_is_alive(line)) line = ar_get_comp(go, lk);
    if (!ar_is_alive(line)) return nullptr;
    void *mat = ar_aim_mat_get();
    if (mat) ar_rend_set_mat(line, mat);
    void *m;
    m = meth(ar_obj_cls(line), "set_useWorldSpace", 1);
    if (m) {
        bool t = true;
        invoke1(m, line, &t);
    }
    m = meth(ar_obj_cls(line), "set_positionCount", 1);
    if (m) {
        int32_t n = points;
        invoke1(m, line, &n);
    }
    m = meth(ar_obj_cls(line), "set_startWidth", 1);
    if (m) invoke1(m, line, &width);
    m = meth(ar_obj_cls(line), "set_endWidth", 1);
    if (m) invoke1(m, line, &width);
    m = meth(ar_obj_cls(line), "set_loop", 1);
    if (m) {
        bool lp = loop;
        invoke1(m, line, &lp);
    }
    return line;
}
static void ar_aim_line_pt(void *line, int i, Vec3 p) {
    if (!ar_is_alive(line)) return;
    void *sp = meth(ar_obj_cls(line), "SetPosition", 2);
    if (!sp) return;
    int32_t idx = i;
    invoke2(sp, line, &idx, &p);
}
static void ar_aimbot_show(bool show) {
    if (g_ar.aim_line && ar_is_alive(g_ar.aim_line)) ar_go_set_active(ar_go_of(g_ar.aim_line), show);
    if (g_ar.aim_ring && ar_is_alive(g_ar.aim_ring)) ar_go_set_active(ar_go_of(g_ar.aim_ring), show);
}
static void ar_aimbot_tick(void) {
    static bool prev_on = false;
    bool on = g_mods[M_WPN_AIMBOT].enabled;
    if (!on) {
        if (prev_on) {
            if (g_ar.aim_line && ar_is_alive(g_ar.aim_line)) ar_destroy(ar_go_of(g_ar.aim_line));
            if (g_ar.aim_ring && ar_is_alive(g_ar.aim_ring)) ar_destroy(ar_go_of(g_ar.aim_ring));
            g_ar.aim_line = g_ar.aim_ring = nullptr;
            g_ar.aim_target = nullptr;
            LOGI("[mod] aimbot off");
        }
        prev_on = false;
        return;
    }
    if (!prev_on) {
        prev_on = true;
        LOGI("[mod] aimbot on");
    }
    void *pc = ar_pc();
    if (!ar_is_alive(pc)) return;
    void *local = ar_is_alive(g_ar.net_local) ? g_ar.net_local : ar_local_net_refresh();
    void *nk = ar_net_class();
    if (!nk) return;
    /* The player list is cached: the scene search is slow, so it runs at most every 360 frames. */
    static ArList players;
    if (!players.arr || g_ar.aim_scan_pc != pc || g_ar.frame - g_ar.aim_scan_frame >= 360) {
        players = ar_find(nk, 0);
        g_ar.aim_scan_frame = g_ar.frame;
        g_ar.aim_scan_pc = pc;
    }
    void *rh = ar_rh_tr(pc);
    Vec3 origin = ar_tr_pos(ar_tr_of(pc));
    Vec3 fwd = v3(0, 0, 1);
    if (ar_is_alive(rh)) {
        origin = ar_tr_pos(rh);
        fwd = ar_tr_fwd(rh);
    }
    float fl = v3_len(fwd);
    fwd = fl > 0.001f ? v3_mul(fwd, 1.f / fl) : v3(0, 0, 1);
    /* Pick the enemy closest to where the right hand points. */
    float best = 1e9f;
    void *bestplayer = nullptr;
    Vec3 target = v3(0, 0, 0);
    for (int i = 0; i < players.n; i++) {
        void *p = ar_arr_at(players.arr, i);
        if (!ar_is_alive(p) || (local && p == local)) continue;
        float hp = ar_read_health(p);
        if (hp >= 0.f && hp <= 0.f) continue;
        Vec3 head = ar_head_pos(p);
        if (v3_len(head) < 0.01f) continue;
        Vec3 d = v3_sub(head, origin);
        float along = v3_dot(d, fwd);
        if (along < 0.3f || along > 70.f) continue;
        Vec3 perp = v3_sub(d, v3_mul(fwd, along));
        float off = v3_len(perp);
        if (off > 4.f) continue;
        float score = off + along * 0.01f;
        if (score < best) {
            best = score;
            bestplayer = p;
            target = head;
        }
    }
    g_ar.aim_target = bestplayer;
    if (!bestplayer) {
        ar_aimbot_show(false);
        return;
    }
    Vec3 dir = v3_sub(target, origin);
    float len = v3_len(dir);
    if (len < 0.05f) {
        ar_aimbot_show(false);
        return;
    }
    dir = v3_mul(dir, 1.f / len);
    /* Aim: turn the right hand (what the game fires from) toward the target. */
    if (ar_is_alive(rh) && fl > 0.001f && m_ar_q_fromto) {
        Quat cur = ar_tr_rot(rh);
        Quat delta = r_quat(invoke2(m_ar_q_fromto, nullptr, &fwd, &dir));
        ar_tr_set_rot(rh, q_mul(delta, cur));
    }
    /* Turn the held weapons toward the target too. */
    void *held[4];
    int n = ar_held_weapons(pc, held, 4);
    for (int i = 0; i < n; i++) {
        void *w = held[i];
        void *root = ar_tr_of(w);
        void *aim = ar_weapon_aim_transform(w);
        if (!ar_is_alive(root) || !ar_is_alive(aim)) continue;
        Vec3 o = ar_tr_pos(aim);
        Vec3 dd = v3_sub(target, o);
        float dl = v3_len(dd);
        if (dl < 0.001f) continue;
        Vec3 d2 = v3_mul(dd, 1.f / dl);
        void *cur_fwd_m = meth(ar_obj_cls(aim), "get_forward", 0);
        void *cur_rot_m = meth(ar_obj_cls(root), "get_rotation", 0);
        if (cur_fwd_m && cur_rot_m && m_ar_q_fromto) {
            Vec3 wf = r_vec3(invoke0(cur_fwd_m, aim));
            Quat wc = r_quat(invoke0(cur_rot_m, root));
            Quat delta = r_quat(invoke2(m_ar_q_fromto, nullptr, &wf, &d2));
            ar_tr_set_rot(root, q_mul(delta, wc));
        } else if (m_ar_q_look) {
            ar_tr_set_rot(root, r_quat(invoke1(m_ar_q_look, nullptr, &d2)));
        }
    }
    /* Line from the hand to the target and a ring around the target head. */
    if (!g_ar.aim_line || !ar_is_alive(g_ar.aim_line)) {
        g_ar.aim_line = ar_aim_line_new("StripesARAimLine", 2, 0.02f, false);
        ar_aimbot_show(true);
    }
    if (!g_ar.aim_ring || !ar_is_alive(g_ar.aim_ring)) {
        g_ar.aim_ring = ar_aim_line_new("StripesARAimRing", 16, 0.035f, true);
        ar_aimbot_show(true);
    } else ar_aimbot_show(true);
    if (g_ar.aim_line && ar_is_alive(g_ar.aim_line)) {
        ar_aim_line_pt(g_ar.aim_line, 0, v3_add(origin, v3_mul(dir, 0.12f)));
        ar_aim_line_pt(g_ar.aim_line, 1, target);
    }
    if (g_ar.aim_ring && ar_is_alive(g_ar.aim_ring)) {
        /* ring in the plane that faces the shooter */
        Vec3 up = v3(0, 1, 0);
        float d = v3_dot(dir, up);
        Vec3 u = v3_sub(up, v3_mul(dir, d));
        float ul = v3_len(u);
        if (ul < 0.01f) u = v3(1, 0, 0);
        else u = v3_mul(u, 1.f / ul);
        Vec3 v = v3(dir.y * u.z - dir.z * u.y, dir.z * u.x - dir.x * u.z, dir.x * u.y - dir.y * u.x);
        for (int k = 0; k < 16; k++) {
            float a = 6.2831853f * (float)k / 16.f;
            Vec3 p = v3_add(target, v3_add(v3_mul(u, cosf(a) * 0.17f), v3_mul(v, sinf(a) * 0.17f)));
            ar_aim_line_pt(g_ar.aim_ring, k, p);
        }
    }
}

/* --------------------------------- grenades --------------------------------- */
static void *ar_find_grenade_prefab(int variant, bool force) {
    if (variant < 0 || variant >= AR_GRENADE_COUNT) variant = 0;
    if (!force && ar_is_alive(g_ar.grenade_prefab[variant])) return g_ar.grenade_prefab[variant];
    if (!force && g_ar.frame - g_ar.last_grenade_prefab_try < 300) return g_ar.grenade_prefab[variant];
    g_ar.last_grenade_prefab_try = g_ar.frame;
    const ArGrenadeVar *v = &g_ar_grenades[variant];
    void *gk = ar_cls("UnityEngine.GameObject");
    void *found = nullptr;
    if (gk && m_ar_find_assets) {
        for (int i = 0; i < 3 && !found; i++) {
            const void *m = find_overload(k_ar_resources, "Load", 2, "System.String", "System.Type", nullptr, nullptr);
            if (!m) break;
            void *s = g_api.string_new(v->paths[i]);
            void *type = ar_type_of(gk);
            void *r = invoke2(m, nullptr, s, type);
            if (ar_is_alive(r)) {
                char nm[96];
                ar_name_of(r, nm, sizeof(nm));
                if (strcmp(nm, v->prefab) == 0 || strstr(nm, v->prefab)) found = r;
            }
        }
        if (!found) {
            /* Search loaded throwables by class: a handful of objects, so this is fast. */
            const char *cls[] = {"Deadeye.Throwables.GrenadeProjectile", "GrenadeProjectile", "GrenadeLauncher"};
            for (int c = 0; c < 3 && !found; c++) {
                void *k = ar_cls(cls[c]);
                if (!k) continue;
                ArList l = ar_find(k, 2);
                for (int i = 0; i < l.n && !found; i++) {
                    void *o = ar_arr_at(l.arr, i);
                    if (!ar_is_alive(o)) continue;
                    char nm[96];
                    ar_name_of(o, nm, sizeof(nm));
                    if (strcmp(nm, v->prefab) == 0) found = ar_go_of(o);
                }
            }
        }
    }
    if (found) {
        g_ar.grenade_prefab[variant] = found;
        char nm[96];
        ar_name_of(found, nm, sizeof(nm));
        LOGI("[+] grenade prefab [%s]: %s", v->name, nm);
    }
    return found;
}
static void ar_dump_throwables(void) {
    LOGI("[mod] Throwable dump start");
    void *gk = ar_cls("UnityEngine.GameObject");
    int matches = 0;
    if (gk) {
        ArList l = ar_find(gk, 2);
        for (int i = 0; i < l.n; i++) {
            void *o = ar_arr_at(l.arr, i);
            if (!ar_is_alive(o)) continue;
            char nm[96];
            ar_name_of(o, nm, sizeof(nm));
            const char *low = nm;
            bool hit = false;
            const char *keys[] = {"grenade", "Grenade", "Projectile", "projectile", "Explosive", "Throwable", "Bomb",
                                  "Rocket", "Molotov"};
            for (int k = 0; k < 9; k++)
                if (strstr(low, keys[k])) hit = true;
            if (!hit) continue;
            if (strstr(low, "VFX") || strstr(low, "vfx") || strstr(low, "Visual")) continue;
            LOGI("[mod] THROWABLE [GameObject] %s", nm);
            matches++;
            if (matches >= 80) break;
        }
    }
    const char *cls[] = {"Deadeye.Throwables.GrenadeProjectile", "GrenadeProjectile", "GrenadeLauncher"};
    for (int c = 0; c < 3; c++) {
        void *k = ar_cls(cls[c]);
        if (!k) continue;
        ArList l = ar_find(k, 2);
        for (int i = 0; i < l.n && i < 20; i++) {
            void *o = ar_arr_at(l.arr, i);
            if (!ar_is_alive(o)) continue;
            char nm[96];
            ar_name_of(o, nm, sizeof(nm));
            LOGI("[mod] THROWABLE [%s] %s", cls[c], nm);
            matches++;
        }
    }
    LOGI("[mod] Throwable dump done: %d entries", matches);
}
static Vec3 ar_right_hand_pos(void *pc) {
    void *h = ar_fget_obj(pc, "handRightAnchor");
    if (!ar_is_alive(h)) h = nullptr;
    if (h) return ar_tr_pos(ar_tr_of(h));
    void *t = ar_tr_of(pc);
    Vec3 p = ar_tr_pos(t);
    Quat q = ar_tr_rot(t);
    return v3_add(p, quat_rotate(q, v3(0.25f, 1.0f, 0.25f)));
}
static Quat ar_right_hand_rot(void *pc) {
    void *h = ar_fget_obj(pc, "handRightAnchor");
    if (ar_is_alive(h)) {
        Quat q = ar_tr_rot(ar_tr_of(h));
        if (!quat_is_ident(q)) return q;
    }
    return ar_tr_rot(ar_tr_of(pc));
}
/* Launches one grenade of the selected variant along the right hand forward.
 * Uses a local prefab instantiation with launch velocity (no network spawn,
 * so other clients may not see remote grenades; damage/explosion is local). */
static bool ar_launch_grenade(bool bulk) {
    void *pc = ar_pc();
    if (!ar_is_alive(pc)) return false;
    int variant = g_ar.grenade_variant;
    if (variant < 0 || variant >= AR_GRENADE_COUNT) variant = 0;
    void *prefab = ar_find_grenade_prefab(variant, false);
    if (!ar_is_alive(prefab)) return false;
    Vec3 origin = ar_right_hand_pos(pc);
    Quat rot = ar_right_hand_rot(pc);
    Vec3 fwd = quat_rotate(rot, v3(0, 0, 1));
    Vec3 pos = v3_add(origin, v3_mul(fwd, 0.22f));
    void *obj = ar_instantiate(prefab, pos, rot);
    if (!ar_is_alive(obj)) return false;
    ar_go_set_active(obj, true);
    void *rb = ar_get_comp(obj, ar_cls("UnityEngine.Rigidbody"));
    Vec3 vel = v3_mul(fwd, 22.f);
    if (ar_is_alive(rb)) {
        void *m = meth(ar_obj_cls(rb), "set_linearVelocity", 1);
        if (m) invoke1(m, rb, &vel);
        else {
            m = meth(ar_obj_cls(rb), "set_velocity", 1);
            if (m) invoke1(m, rb, &vel);
        }
    }
    /* Keep the spawned object in the VFX list so it can be cleaned up on disable. */
    for (int i = 0; i < AR_VFX_MAX; i++) {
        if (!g_ar.vfx_objs[i] || !ar_is_alive(g_ar.vfx_objs[i])) {
            g_ar.vfx_objs[i] = obj;
            g_ar.vfx_born[i] = mono_ns();
            if (i + 1 > g_ar.vfx_n) g_ar.vfx_n = i + 1;
            break;
        }
    }
    (void)bulk;
    return true;
}
static bool ar_trigger_right(void) {
    return ovr_axis1d(1, 2) > TRIG_THRESH || ovr_btn(0x2000, 2);
}
static void ar_grenade_tick(void) {
    if (g_ar.nuke_pending > 0) {
        static int stalled = 0;
        if (ar_launch_grenade(true)) {
            g_ar.nuke_pending--;
            stalled = 0;
        } else {
            stalled++;
            if (stalled >= 300) {
                LOGW("[mod] nuke stopped: grenade prefab unavailable (%d launched)", 50 - g_ar.nuke_pending);
                g_ar.nuke_pending = 0;
                stalled = 0;
            }
        }
        return;
    }
    if (!g_mods[M_WPN_GRENADE_LAUNCHER].enabled) return;
    if (g_menu_open) return;
    if (!ar_trigger_right()) return;
    long long now = mono_ns();
    if (now - g_ar.last_grenade < 75000000LL) return;
    g_ar.last_grenade = now;
    ar_launch_grenade(false);
}

/* --------------------------- overpowered actions ---------------------------- */
static void *ar_find_clipboard(void) {
    void *k = ar_cls("ClipboardWeapon");
    if (!k) return nullptr;
    ArList l = ar_find(k, 0);
    for (int i = 0; i < l.n; i++) {
        void *c = ar_arr_at(l.arr, i);
        if (ar_is_alive(c)) return c;
    }
    return nullptr;
}
static void ar_kill_all(void) {
    void *cb = ar_find_clipboard();
    void *nk = ar_net_class();
    if (!cb || !nk) {
        LOGW("[mod] Kill All: clipboard service unavailable");
        return;
    }
    ArList players = ar_find(nk, 0);
    void *prev = ar_call0(cb, "get_SelectedPlayer");
    int killed = 0;
    for (int i = 0; i < players.n; i++) {
        void *p = ar_arr_at(players.arr, i);
        if (!ar_is_alive(p) || ar_net_is_local(p)) continue;
        void *vm = meth(ar_obj_cls(cb), "IsPlayerValid", 1);
        if (vm && !r_bool(invoke1(vm, cb, p))) continue;
        ar_call1(cb, "SetSelectedPlayer", p);
        ar_call0(cb, "KillSelectedPlayer");
        killed++;
    }
    if (ar_is_alive(prev)) ar_call1(cb, "SetSelectedPlayer", prev);
    LOGI("[mod] Kill All targeted %d player(s)", killed);
}
static void ar_tp_all_once(void) {
    void *pc = ar_pc();
    if (!ar_is_alive(pc)) return;
    void *at = ar_cls("AdminTeleport");
    if (!at) return;
    const void *m = ar_find_method(at, "RPC_TeleportPlayerToPosition", 2, nullptr, nullptr, nullptr);
    if (!m) return;
    void *recv = nullptr;
    ArList tl = ar_find(at, 1);
    for (int i = 0; i < tl.n && !recv; i++) {
        void *o = ar_arr_at(tl.arr, i);
        if (ar_is_alive(o)) recv = o;
    }
    if (!recv) return; /* the RPC is an instance method and needs its scene receiver */
    Vec3 pos = ar_tr_pos(ar_tr_of(pc));
    void *nk = ar_net_class();
    if (!nk) return;
    ArList players = ar_find(nk, 0);
    for (int i = 0; i < players.n; i++) {
        void *p = ar_arr_at(players.arr, i);
        if (!ar_is_alive(p) || ar_net_is_local(p)) continue;
        void *obj = ar_call0(p, "get_Object");
        if (!ar_is_alive(obj)) continue;
        void *rm = meth(ar_obj_cls(obj), "get_InputAuthority", 0);
        if (!rm) continue;
        void *ref = invoke0(rm, obj);
        void *raw = (ref && g_api.object_unbox) ? g_api.object_unbox(ref) : nullptr;
        if (!raw) continue;
        invoke2(m, recv, raw, &pos);
    }
}
static void ar_remove_streak(void) {
    void *pc = ar_pc();
    if (!ar_is_alive(pc)) return;
    Vec3 origin = ar_right_hand_pos(pc);
    Quat rot = ar_right_hand_rot(pc);
    Vec3 fwd = quat_rotate(rot, v3(0, 0, 1));
    float len = v3_len(fwd);
    if (len > 0.0001f) fwd = v3_mul(fwd, 1.f / len);
    void *nk = ar_net_class();
    if (!nk) return;
    ArList players = ar_find(nk, 0);
    void *best = nullptr;
    float bestscore = 0.f;
    for (int i = 0; i < players.n; i++) {
        void *p = ar_arr_at(players.arr, i);
        if (!ar_is_alive(p) || ar_net_is_local(p)) continue;
        Vec3 t = v3_sub(ar_head_pos(p), origin);
        float l = v3_len(t);
        if (l < 0.32f || l > 90.f) continue;
        float dot = v3_dot(t, fwd) / l;
        if (dot <= 0.55f) continue;
        float score = dot / l;
        if (!best || score > bestscore) {
            best = p;
            bestscore = score;
        }
    }
    if (!best) return;
    /* Zero the streak counter fields on the aimed player and refresh. */
    bool cleared = false;
    const char *names[] = {"streak", "killStreak", "currentStreak", "streakCount", "KillStreak", "Streak",
                           "streakKills", "currentKillStreak", "StreakCount", "killsWithoutDeath"};
    for (int i = 0; i < 10; i++) {
        void *f = ar_fld_of(best, names[i]);
        if (!f || !g_api.field_get_type) continue;
        char tn[64] = {0};
        ar_type_name(g_api.field_get_type(f), tn, sizeof(tn));
        if (strstr(tn, "Single") || strstr(tn, "Int32") || strstr(tn, "Int16") || strstr(tn, "Byte")) {
            if (ar_fset_num(best, names[i], 0.f)) cleared = true;
        }
    }
    ar_call0(best, "OnVitalsChanged");
    ar_call0(best, "RPC_UpdatePlayerUI");
    LOGI("[mod] Remove Streak Gun: aimed player cleared=%d", cleared ? 1 : 0);
}

/* ---------------------------- giant players --------------------------------- */
static void *ar_player_root_tr(void *p) {
    static const char *roots[] = {"networkRig", "playerAvatar", "avatar", "rig", "body", "playerBody"};
    for (int j = 0; j < 6; j++) {
        void *v = ar_fget_obj(p, roots[j]);
        if (ar_is_alive(v)) {
            void *tr = ar_tr_of(ar_go_of(v));
            if (ar_is_alive(tr)) return tr;
        }
    }
    void *tr = ar_tr_of(ar_go_of(p));
    return ar_is_alive(tr) ? tr : nullptr;
}
static void ar_giant_restore(void) {
    for (int i = 0; i < g_ar.giant_n; i++) {
        if (ar_is_alive(g_ar.giant_tr[i])) ar_tr_set_scale(g_ar.giant_tr[i], g_ar.giant_scale[i]);
        g_ar.giant_tr[i] = nullptr;
    }
    g_ar.giant_n = 0;
}
static void ar_giant_players_tick(void) {
    static bool prev_on = false;
    bool on = g_mods[M_OP_GIANT_PLAYERS].enabled;
    if (!on) {
        if (prev_on) {
            ar_giant_restore();
            LOGI("[mod] giant players off");
        }
        prev_on = false;
        return;
    }
    if (!prev_on) {
        prev_on = true;
        LOGI("[mod] giant players on");
    }
    void *nk = ar_net_class();
    if (!nk) return;
    /* New players are looked up every 90 frames; the cached ones are scaled every 15. */
    if ((g_ar.frame % 90) == 0) {
        ArList players = ar_find(nk, 0);
        void *local = ar_is_alive(g_ar.net_local) ? g_ar.net_local : nullptr;
        for (int i = 0; i < players.n; i++) {
            void *p = ar_arr_at(players.arr, i);
            if (!ar_is_alive(p) || (local && p == local)) continue;
            void *tr = ar_player_root_tr(p);
            if (!ar_is_alive(tr)) continue;
            bool known = false;
            for (int k = 0; k < g_ar.giant_n; k++)
                if (g_ar.giant_tr[k] == tr) known = true;
            if (known || g_ar.giant_n >= AR_VIS_MAX) continue;
            g_ar.giant_tr[g_ar.giant_n] = tr;
            g_ar.giant_scale[g_ar.giant_n] = ar_tr_scale(tr);
            g_ar.giant_n++;
        }
    }
    if ((g_ar.frame % 15) == 0) {
        for (int k = 0; k < g_ar.giant_n; k++) {
            void *tr = g_ar.giant_tr[k];
            if (!ar_is_alive(tr)) {
                g_ar.giant_tr[k] = g_ar.giant_tr[g_ar.giant_n - 1];
                g_ar.giant_scale[k] = g_ar.giant_scale[g_ar.giant_n - 1];
                g_ar.giant_tr[g_ar.giant_n - 1] = nullptr;
                g_ar.giant_n--;
                k--;
                continue;
            }
            ar_tr_set_scale(tr, v3_mul(g_ar.giant_scale[k], 1.8f));
        }
    }
}
