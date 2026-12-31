/*
 * la_mods.h - S1lents Menu mod engine for Lethal Ape 2.1.21.
 *
 * Every mod uses IL2CPP runtime reflection (class / method / field names), so
 * it follows the game if names stay the same. Missing classes skip the mod.
 * Categories: Movement, Guns, Combat, Monster, Modes, Visuals, Unlocks.
 */
#pragma once

#define LA_ESP_SLOTS 24

struct LaEspSlot {
    void *go, *comp, *rt;
    void *tgo, *tcomp, *trt;
    char last[56];
    bool vis;
};

struct LaState {
    bool any, scanned, ready_logged;
    long long last_try;
    /* classes */
    void *k_laplayer, *k_player, *k_gmp, *k_weapon, *k_wdata, *k_gununlock;
    void *k_health, *k_netplayer, *k_monster_mgr, *k_scrap, *k_keys, *k_photon_net;
    void *k_net_asm; /* assembly-scanned classes */
    /* cached members */
    void *f_vel, *f_maxjump, *f_jumpmul, *f_arm, *f_tscale;
    void *m_snapscale, *m_teleport_raw;
    void *m_gmp_local, *m_gmp_ismon, *m_gmp_setmon, *m_gmp_elim, *m_gmp_setelim;
    void *m_gmp_frozen, *m_gmp_rigvis, *m_gmp_rigs, *m_gmp_setreach, *m_gmp_rpckill;
    void *m_weapon_testfire, *m_weapon_refill, *m_weapon_fireonce;
    void *f_w_ammo, *f_w_reserve, *f_w_nextfire, *f_w_held, *f_w_data;
    void *f_wd_damage, *f_wd_head, *f_wd_rate, *f_wd_spread, *f_wd_range, *f_wd_pellets;
    void *f_wd_mag, *f_wd_reserve, *f_wd_expl, *f_wd_fork, *f_wd_burst;
    /* saved WeaponData originals */
    struct WdSave { void *wd; float dmg, head, rate, spread, range, expl; int pellets, mag, reserve, fork, burst; } wds[64];
    int wds_n;
    void *m_ph_health_apply; /* PlayerHealth.ApplyDamage */
    int32_t local_actor;
    bool local_actor_ok;
    void *pl_last;
    bool pl_base_ok;
    float base_vel, base_maxjump, base_jumpmul, base_arm, base_scale;
    uint32_t rng;
    long long next_ammo, next_auto, next_gunop, next_health;
    bool wd_dirty;
    /* ESP */
    void *esp_canvas, *esp_root;
    bool esp_active;
    LaEspSlot esp[LA_ESP_SLOTS];
    void *m_w2s, *m_cam_pw, *m_cam_ph;
    void *f_np_head, *f_np_gmp;
    /* legacy Player (GorillaLocomotion.Player) mirror of the movement mods */
    void *pl2_last;
    bool pl2_base_ok;
    float p_base_vel, p_base_maxjump, p_base_jumpmul, p_base_arm, p_base_speedmul, p_base_armmul;
    bool move_bases_ok;
    /* super push (LAPlayer.maxGrabPushOut) */
    void *f_push, *push_last;
    float base_push;
    bool push_base_ok;
    /* unlock all guns */
    long long next_unlock, next_killaura, next_diag, next_cmd;
    int gunop_patch_count;
    char last_cmd[512];
    /* player size (Giant / Tiny / Giant Monster) */
    float want_scale;
    bool want_scale_set;
    bool scale_snap_pending;
    long long next_scale_tick;
    int scale_logged;
};
static LaState g_la;

/* ------------------------------ small helpers ------------------------------- */
static void *la_cls(const char *ns, const char *name) {
    void *k = find_class_ns(ns, name);
    if (!k) k = find_class_ns("", name);
    if (!k) k = scan_class_by_name(name);
    if (k && g_api.runtime_class_init) g_api.runtime_class_init(k);
    return k;
}
static void *la_static_obj(void *klass, const char *field) {
    if (!klass || !g_api.field_static_get_value) return nullptr;
    void *f = fld(klass, field);
    if (!f) return nullptr;
    void *out = nullptr;
    g_api.field_static_get_value(f, &out);
    return out;
}
static void *la_inst_obj(void *obj, void *klass, const char *field) {
    if (!obj || !klass || !g_api.field_get_value) return nullptr;
    void *f = fld(klass, field);
    if (!f) return nullptr;
    void *out = nullptr;
    g_api.field_get_value(obj, f, &out);
    return out;
}
static float la_inst_f32(void *obj, void *f) {
    if (!obj || !f || !g_api.field_get_value) return 0.f;
    float v = 0.f;
    g_api.field_get_value(obj, f, &v);
    return v;
}
static int la_inst_i32(void *obj, void *f) {
    if (!obj || !f || !g_api.field_get_value) return 0;
    int32_t v = 0;
    g_api.field_get_value(obj, f, &v);
    return v;
}
static bool la_inst_bool(void *obj, void *f) {
    if (!obj || !f || !g_api.field_get_value) return false;
    uint8_t v = 0;
    g_api.field_get_value(obj, f, &v);
    return v != 0;
}
static void la_set_inst(void *obj, void *f, const void *val) {
    if (!obj || !f || !g_api.field_set_value) return;
    g_api.field_set_value(obj, f, (void *)val);
}
static float la_fget(void *obj, void *f) {
    float v = 0.f;
    if (obj && f && g_api.field_get_value) g_api.field_get_value(obj, f, &v);
    return v;
}
static void la_fset(void *obj, void *f, float v) {
    if (obj && f && g_api.field_set_value) g_api.field_set_value(obj, f, &v);
}
static void *la_call(void *klass, const char *name, int argc, void *obj, void **args) {
    if (!klass) return nullptr;
    void *m = meth(klass, name, argc);
    if (!m) return nullptr;
    return invoke_m(m, obj, args);
}
static void *la_singleton(void *klass, const char *getter) {
    if (!klass) return nullptr;
    void *m = meth(klass, getter, 0);
    return m ? invoke0(m, nullptr) : nullptr;
}
static void *la_local_gmp(void) {
    if (!g_la.k_gmp || !g_la.m_gmp_local) return nullptr;
    return invoke0(g_la.m_gmp_local, nullptr);
}
static void *la_find_all_arr(void *klass) {
    if (!klass || !g_api.type_get_object || !g_api.class_get_type) return nullptr;
    void *type = g_api.type_get_object(g_api.class_get_type(klass));
    if (!type) return nullptr;
    return find_obj_all(type);
}
static int la_arr_len(void *arr) { return arr ? g_api.array_length(arr) : 0; }
static void **la_arr_data(void *arr) { return arr ? (void **)((uint8_t *)arr + 0x20) : nullptr; }

static int32_t la_local_actor_number(void) {
    if (g_la.local_actor_ok) return g_la.local_actor;
    if (!g_la.k_photon_net) return -1;
    void *lp = la_call(g_la.k_photon_net, "get_LocalPlayer", 0, nullptr, nullptr);
    if (lp) {
        void *m = meth(g_api.object_get_class ? g_api.object_get_class(lp) : (void *)0, "get_ActorNumber", 0);
        if (m) {
            g_la.local_actor = r_i32(invoke0(m, lp));
            g_la.local_actor_ok = g_la.local_actor >= 0;
        }
    }
    return g_la.local_actor_ok ? g_la.local_actor : -1;
}
static bool la_is_local_health(void *ph) {
    int32_t local = la_local_actor_number();
    if (local < 0 || !g_la.k_health) return false;
    void *m = meth(g_la.k_health, "get_ActorNumber", 0);
    return m ? r_i32(invoke0(m, ph)) == local : false;
}

/* ------------------------------- ensure ------------------------------------- */
static bool la_ensure(void) {
    long long now = mono_ns();
    if (now - g_la.last_try < 500000000LL) return g_la.any;
    g_la.last_try = now;
    if (!g_la.rng) g_la.rng = (uint32_t)now | 1u;
    if (!g_la.k_laplayer) g_la.k_laplayer = la_cls("LALocomotion", "LAPlayer");
    if (!g_la.k_player) g_la.k_player = la_cls("GorillaLocomotion", "Player");
    if (!g_la.k_gmp) g_la.k_gmp = la_cls("", "GameModePlayer");
    if (!g_la.k_weapon) g_la.k_weapon = la_cls("LethalApeR.Rivals.Weapons", "Weapon");
    if (!g_la.k_wdata) g_la.k_wdata = la_cls("LethalApeR.Rivals.Weapons", "WeaponData");
    if (!g_la.k_gununlock) g_la.k_gununlock = la_cls("LethalApeR.Rivals.Weapons", "GunUnlocker");
    if (!g_la.k_health) g_la.k_health = la_cls("LethalApeR.Rivals.Combat", "PlayerHealth");
    if (!g_la.k_netplayer) g_la.k_netplayer = la_cls("LethalApeR.Networking", "MonkeDevNetworkingPlayer");
    if (!g_la.k_monster_mgr) g_la.k_monster_mgr = la_cls("LethalApeR", "MonsterManager");
    if (!g_la.k_scrap) g_la.k_scrap = la_cls("LethalApeR.Gameplay.Scrap", "ScrapWallet");
    if (!g_la.k_keys) g_la.k_keys = la_cls("LethalApeR.Rivals.Economy", "KeyManager");
    if (!g_la.k_photon_net) g_la.k_photon_net = find_class_ns("Photon.Pun", "PhotonNetwork");

    if (g_la.k_laplayer) {
        if (!g_la.f_vel) g_la.f_vel = fld(g_la.k_laplayer, "velocityLimit");
        if (!g_la.f_maxjump) g_la.f_maxjump = fld(g_la.k_laplayer, "maxJumpSpeed");
        if (!g_la.f_jumpmul) g_la.f_jumpmul = fld(g_la.k_laplayer, "jumpMultiplier");
        if (!g_la.f_arm) g_la.f_arm = fld(g_la.k_laplayer, "maxArmLength");
        if (!g_la.f_tscale) g_la.f_tscale = fld(g_la.k_laplayer, "targetScale");
        if (!g_la.m_snapscale) g_la.m_snapscale = meth(g_la.k_laplayer, "SnapScale", 1);
        if (!g_la.f_push) g_la.f_push = fld(g_la.k_laplayer, "maxGrabPushOut");
    }
    if (g_la.k_player && !g_la.m_teleport_raw) g_la.m_teleport_raw = meth(g_la.k_player, "TeleportPlayerRaw", 4);
    if (g_la.k_gmp) {
        if (!g_la.m_gmp_local) g_la.m_gmp_local = meth(g_la.k_gmp, "get_LocalPlayer", 0);
        if (!g_la.m_gmp_ismon) g_la.m_gmp_ismon = meth(g_la.k_gmp, "get_IsMonster", 0);
        if (!g_la.m_gmp_setmon) g_la.m_gmp_setmon = meth(g_la.k_gmp, "set_IsMonster", 1);
        if (!g_la.m_gmp_elim) g_la.m_gmp_elim = meth(g_la.k_gmp, "get_IsEliminated", 0);
        if (!g_la.m_gmp_setelim) g_la.m_gmp_setelim = meth(g_la.k_gmp, "set_IsEliminated", 1);
        if (!g_la.m_gmp_frozen) g_la.m_gmp_frozen = fld(g_la.k_gmp, "isFrozen");
        if (!g_la.m_gmp_rigvis) g_la.m_gmp_rigvis = meth(g_la.k_gmp, "ApplyRigVisibility", 0);
        if (!g_la.m_gmp_rigs) g_la.m_gmp_rigs = meth(g_la.k_gmp, "SetMonsterRigsActive", 1);
        if (!g_la.m_gmp_setreach) g_la.m_gmp_setreach = meth(g_la.k_gmp, "SetReachPerk", 1);
        if (!g_la.m_gmp_rpckill) g_la.m_gmp_rpckill = meth(g_la.k_gmp, "RPC_NotifyKill", 2);
    }
    if (g_la.k_weapon) {
        if (!g_la.m_weapon_testfire) g_la.m_weapon_testfire = meth(g_la.k_weapon, "TestFire", 0);
        if (!g_la.m_weapon_refill) g_la.m_weapon_refill = meth(g_la.k_weapon, "RefillAmmo", 0);
        if (!g_la.m_weapon_fireonce) g_la.m_weapon_fireonce = meth(g_la.k_weapon, "FireOnce", 0);
        if (!g_la.f_w_ammo) g_la.f_w_ammo = fld(g_la.k_weapon, "_currentAmmo");
        if (!g_la.f_w_reserve) g_la.f_w_reserve = fld(g_la.k_weapon, "_reserveAmmo");
        if (!g_la.f_w_nextfire) g_la.f_w_nextfire = fld(g_la.k_weapon, "_nextFireTime");
        if (!g_la.f_w_held) g_la.f_w_held = fld(g_la.k_weapon, "_isHeld");
        if (!g_la.f_w_data) g_la.f_w_data = fld(g_la.k_weapon, "data");
    }
    if (g_la.k_wdata) {
        if (!g_la.f_wd_damage) g_la.f_wd_damage = fld(g_la.k_wdata, "damage");
        if (!g_la.f_wd_head) g_la.f_wd_head = fld(g_la.k_wdata, "headshotMultiplier");
        if (!g_la.f_wd_rate) g_la.f_wd_rate = fld(g_la.k_wdata, "fireRate");
        if (!g_la.f_wd_spread) g_la.f_wd_spread = fld(g_la.k_wdata, "spreadDegrees");
        if (!g_la.f_wd_range) g_la.f_wd_range = fld(g_la.k_wdata, "range");
        if (!g_la.f_wd_pellets) g_la.f_wd_pellets = fld(g_la.k_wdata, "pelletCount");
        if (!g_la.f_wd_mag) g_la.f_wd_mag = fld(g_la.k_wdata, "magazineSize");
        if (!g_la.f_wd_reserve) g_la.f_wd_reserve = fld(g_la.k_wdata, "reserveAmmo");
        if (!g_la.f_wd_expl) g_la.f_wd_expl = fld(g_la.k_wdata, "explosionRadius");
        if (!g_la.f_wd_fork) g_la.f_wd_fork = fld(g_la.k_wdata, "beamForkCount");
        if (!g_la.f_wd_burst) g_la.f_wd_burst = fld(g_la.k_wdata, "burstCount");
    }
    if (g_la.k_health && !g_la.m_ph_health_apply) g_la.m_ph_health_apply = meth(g_la.k_health, "ApplyDamage", 1);
    if (g_la.k_netplayer) {
        if (!g_la.f_np_head) g_la.f_np_head = fld(g_la.k_netplayer, "Head");
        if (!g_la.f_np_gmp) g_la.f_np_gmp = fld(g_la.k_netplayer, "gameModePlayer");
    }
    g_la.any = g_la.k_laplayer || g_la.k_player || g_la.k_gmp || g_la.k_weapon || g_la.k_health || g_la.k_netplayer;
    if (!g_la.ready_logged && g_la.k_laplayer && g_la.k_netplayer) {
        g_la.ready_logged = true;
        LOGI("[+] Lethal Ape mods ready: laplayer=%d player=%d gmp=%d weapon=%d wdata=%d health=%d net=%d scrap=%d keys=%d",
             !!g_la.k_laplayer, !!g_la.k_player, !!g_la.k_gmp, !!g_la.k_weapon, !!g_la.k_wdata,
             !!g_la.k_health, !!g_la.k_netplayer, !!g_la.k_scrap, !!g_la.k_keys);
    }
    return g_la.any;
}

static bool la_fire(int id) {
    if (id < 0 || id >= M_COUNT || !g_mods[id].enabled) return false;
    g_mods[id].enabled = false;
    g_mods[id].was = false;
    return true;
}
static int la_edge(int id) {
    if (id < 0 || id >= M_COUNT) return 0;
    bool e = g_mods[id].enabled;
    if (e == g_mods[id].was) return 0;
    g_mods[id].was = e;
    return e ? 1 : -1;
}

/* -------------------------------- Movement ---------------------------------- */
static void la_move_tick(float dt) {
    float spd = g_mods[M_MOVE_SPEED].enabled ? g_mods[M_MOVE_SPEED].value : 0.f;
    float jmp = g_mods[M_MOVE_JUMP].enabled ? g_mods[M_MOVE_JUMP].value : 1.f;
    float arm = g_mods[M_MOVE_ARMS].enabled ? g_mods[M_MOVE_ARMS].value : 0.f;
    if (jmp < 1.f) jmp = 1.f;
    if (spd < 0.f) spd = 0.f;
    if (arm < 0.f) arm = 0.f;
    bool active = spd > 0.f || jmp > 1.001f || arm > 0.f;
    long long now = mono_ns();

    if (active || g_la.pl_base_ok || g_la.pl2_base_ok) {
        /* New locomotion (LALocomotion.LAPlayer) */
        void *pl = g_la.k_laplayer ? la_singleton(g_la.k_laplayer, "get_Instance") : nullptr;
        if (pl && g_la.f_vel && g_la.f_maxjump && g_la.f_jumpmul && g_la.f_arm) {
            if (pl != g_la.pl_last) { g_la.pl_last = pl; g_la.pl_base_ok = false; }
            if (!g_la.pl_base_ok) {
                g_api.field_get_value(pl, g_la.f_vel, &g_la.base_vel);
                g_api.field_get_value(pl, g_la.f_maxjump, &g_la.base_maxjump);
                g_api.field_get_value(pl, g_la.f_jumpmul, &g_la.base_jumpmul);
                g_api.field_get_value(pl, g_la.f_arm, &g_la.base_arm);
                g_la.pl_base_ok = true;
                LOGI("[+] LAPlayer movement base: velocityLimit=%.2f maxJumpSpeed=%.2f jumpMultiplier=%.2f maxArmLength=%.2f",
                     g_la.base_vel, g_la.base_maxjump, g_la.base_jumpmul, g_la.base_arm);
            }
            la_fset(pl, g_la.f_vel, g_la.base_vel + spd);
            la_fset(pl, g_la.f_jumpmul, g_la.base_jumpmul * jmp);
            la_fset(pl, g_la.f_maxjump, g_la.base_maxjump * jmp);
            la_fset(pl, g_la.f_arm, g_la.base_arm + arm);
        }
        /* Legacy locomotion (GorillaLocomotion.Player): same fields plus
         * speedMultiplier and armReachMultiplier, which the old driver reads. */
        void *p2 = g_la.k_player ? la_singleton(g_la.k_player, "get_Instance") : nullptr;
        if (p2) {
            void *f_v = fld(g_la.k_player, "velocityLimit"), *f_mj = fld(g_la.k_player, "maxJumpSpeed");
            void *f_jm = fld(g_la.k_player, "jumpMultiplier"), *f_ar = fld(g_la.k_player, "maxArmLength");
            void *f_sm = fld(g_la.k_player, "speedMultiplier"), *f_am = fld(g_la.k_player, "armReachMultiplier");
            if (p2 != g_la.pl2_last) { g_la.pl2_last = p2; g_la.pl2_base_ok = false; }
            if (!g_la.pl2_base_ok) {
                g_la.p_base_vel = la_fget(p2, f_v);
                g_la.p_base_maxjump = la_fget(p2, f_mj);
                g_la.p_base_jumpmul = la_fget(p2, f_jm);
                g_la.p_base_arm = la_fget(p2, f_ar);
                g_la.p_base_speedmul = f_sm ? la_fget(p2, f_sm) : 1.f;
                g_la.p_base_armmul = f_am ? la_fget(p2, f_am) : 1.f;
                g_la.pl2_base_ok = true;
                LOGI("[+] Player movement base: velocityLimit=%.2f maxJumpSpeed=%.2f jumpMultiplier=%.2f maxArmLength=%.2f speedMul=%.2f armMul=%.2f",
                     g_la.p_base_vel, g_la.p_base_maxjump, g_la.p_base_jumpmul, g_la.p_base_arm,
                     g_la.p_base_speedmul, g_la.p_base_armmul);
            }
            la_fset(p2, f_v, g_la.p_base_vel + spd);
            la_fset(p2, f_jm, g_la.p_base_jumpmul * jmp);
            la_fset(p2, f_mj, g_la.p_base_maxjump * jmp);
            la_fset(p2, f_ar, g_la.p_base_arm + arm);
            if (f_sm) la_fset(p2, f_sm, g_la.p_base_speedmul * (1.f + spd / (g_la.p_base_vel > 0.5f ? g_la.p_base_vel : 0.5f)));
            if (f_am) la_fset(p2, f_am, g_la.p_base_armmul * (1.f + arm / (g_la.p_base_arm > 0.5f ? g_la.p_base_arm : 0.5f)));
        }
        g_la.move_bases_ok = g_la.pl_base_ok || g_la.pl2_base_ok;
        /* read-back check once a second (shows if the game overwrites the fields) */
        if (active && now >= g_la.next_diag) {
            g_la.next_diag = now + 1000000000LL;
            void *f2v = g_la.k_player ? fld(g_la.k_player, "velocityLimit") : nullptr;
            void *f2a = g_la.k_player ? fld(g_la.k_player, "maxArmLength") : nullptr;
            void *f2s = g_la.k_player ? fld(g_la.k_player, "speedMultiplier") : nullptr;
            void *f2m = g_la.k_player ? fld(g_la.k_player, "armReachMultiplier") : nullptr;
            LOGI("[dbg move] LA=%d vel=%.2f arm=%.2f | PL=%d vel=%.2f arm=%.2f spdMul=%.2f armMul=%.2f | want spd=%.1f arm=%.1f",
                 !!pl, la_fget(pl, g_la.f_vel), la_fget(pl, g_la.f_arm),
                 !!p2, la_fget(p2, f2v), la_fget(p2, f2a), la_fget(p2, f2s), la_fget(p2, f2m), spd, arm);
        }
    }

    /* Fly is hold-to-fly so it can always be stopped. While the menu is closed:
     * right trigger = forward (look direction), right grip = back,
     * A (right) = up, B (right) = down. Release all buttons to hover in place. */
    if (g_mods[M_MOVE_FLY].enabled && g_track && !g_menu_open) {
        float speed = g_mods[M_MOVE_FLYSPD].value;
        if (speed < 1.f) speed = 1.f;
        float fwd = (ovr_btn(0x2000, 2) ? speed : 0.f) - (btn_right_grip() ? speed : 0.f);
        float vert = (ovr_btn(1, 2) ? speed * 0.6f : 0.f) - (ovr_btn(2, 2) ? speed * 0.6f : 0.f);
        if (fwd != 0.f || vert != 0.f) {
            Vec3 p = tr_get_pos(g_track);
            if (fwd != 0.f) p = v3_add(p, v3_mul(g_cam_fwd, fwd * dt));
            if (vert != 0.f) p.y += vert * dt;
            tr_set_pos(g_track, p);
        }
    }
}
static void la_push_tick(void) {
    float mul = g_mods[M_MOVE_PUSH].enabled ? g_mods[M_MOVE_PUSH].value : 1.f;
    if (mul < 1.f) mul = 1.f;
    bool active = mul > 1.001f;
    if (!active && !g_la.push_base_ok) return;
    void *pl = g_la.k_laplayer ? la_singleton(g_la.k_laplayer, "get_Instance") : nullptr;
    if (!pl || !g_la.f_push) return;
    if (pl != g_la.push_last) { g_la.push_last = pl; g_la.push_base_ok = false; }
    if (!g_la.push_base_ok) {
        g_la.base_push = la_fget(pl, g_la.f_push);
        g_la.push_base_ok = true;
        LOGI("[+] Super Push base maxGrabPushOut=%.2f", g_la.base_push);
    }
    la_fset(pl, g_la.f_push, g_la.base_push * mul);
}
/* Player size: SnapScale on BOTH player classes (new LAPlayer + legacy Player),
 * then keep targetScale set every 0.1 s because game modes may reset it. */
static void la_scale_tick(void) {
    if (!g_la.want_scale_set) return;
    float s = g_la.want_scale;
    long long now = mono_ns();
    if (now < g_la.next_scale_tick) return;
    g_la.next_scale_tick = now + 100000000LL;
    bool snap = g_la.scale_snap_pending;
    g_la.scale_snap_pending = false;
    int la = 0, pl = 0;
    void *p1 = g_la.k_laplayer ? la_singleton(g_la.k_laplayer, "get_Instance") : nullptr;
    if (p1) {
        void *ft = fld(g_la.k_laplayer, "targetScale");
        if (ft) la_fset(p1, ft, s);
        if (snap && g_la.m_snapscale) { float v = s; invoke1(g_la.m_snapscale, p1, &v); }
        la = 1;
    }
    void *p2 = g_la.k_player ? la_singleton(g_la.k_player, "get_Instance") : nullptr;
    if (p2) {
        void *ft = fld(g_la.k_player, "targetScale");
        if (ft) la_fset(p2, ft, s);
        if (snap) {
            void *m = meth(g_la.k_player, "SnapScale", 1);
            if (m) { float v = s; invoke1(m, p2, &v); }
        }
        pl = 1;
    }
    int sl = (int)(s * 100.0f);
    if (sl != g_la.scale_logged) {
        g_la.scale_logged = sl;
        LOGI("[mod] scale apply %.2f (LA=%d PL=%d)", s, la, pl);
    }
}
static void la_scale_set(float s) {
    g_la.want_scale = s;
    g_la.want_scale_set = true;
    g_la.scale_snap_pending = true;
    g_la.next_scale_tick = 0;
    la_scale_tick();
    LOGI("[mod] scale -> %.2f", s);
}
static void la_teleport_pos(Vec3 aim) {
    if (g_la.k_player && g_la.m_teleport_raw) {
        void *pl = la_singleton(g_la.k_player, "get_Instance");
        if (pl) {
            Quat q = g_cam_rot;
            bool setrot = false, resetvel = true;
            void *args[4] = {&aim, &q, &setrot, &resetvel};
            invoke_m(g_la.m_teleport_raw, pl, args);
            LOGI("[mod] teleport -> (%.1f, %.1f, %.1f)", aim.x, aim.y, aim.z);
            return;
        }
    }
    if (g_track) {
        tr_set_pos(g_track, v3_add(tr_get_pos(g_track), aim));
        LOGW("[mod] teleport fallback (tracking space shift)");
    } else LOGW("[mod] teleport: no target");
}
static void la_tp_aim(float fwd, float up) {
    Vec3 aim = v3_add(v3_add(g_cam_pos, v3_mul(g_cam_fwd, fwd)), v3(0.f, up, 0.f));
    la_teleport_pos(aim);
}

/* ---------------------------------- Guns ------------------------------------ */
static void *la_wdata_all_arr(void) {
    if (!g_la.k_wdata || !g_api.type_get_object || !g_api.class_get_type) return nullptr;
    void *type = g_api.type_get_object(g_api.class_get_type(g_la.k_wdata));
    void *arr = find_obj_all_incl(type);
    if (!arr) arr = find_obj_all(type);
    return arr;
}
static void la_wd_patch(void *wd, bool on) {
    LaState::WdSave *s = nullptr;
    for (int k = 0; k < g_la.wds_n; k++) if (g_la.wds[k].wd == wd) { s = &g_la.wds[k]; break; }
    if (!s) {
        if (!on) return;
        if (g_la.wds_n >= 64 || !g_la.f_wd_damage) return;
        s = &g_la.wds[g_la.wds_n++];
        memset(s, 0, sizeof(*s));
        s->wd = wd;
        g_api.field_get_value(wd, g_la.f_wd_damage, &s->dmg);
        if (g_la.f_wd_head) g_api.field_get_value(wd, g_la.f_wd_head, &s->head);
        if (g_la.f_wd_rate) g_api.field_get_value(wd, g_la.f_wd_rate, &s->rate);
        if (g_la.f_wd_spread) g_api.field_get_value(wd, g_la.f_wd_spread, &s->spread);
        if (g_la.f_wd_range) g_api.field_get_value(wd, g_la.f_wd_range, &s->range);
        if (g_la.f_wd_expl) g_api.field_get_value(wd, g_la.f_wd_expl, &s->expl);
        if (g_la.f_wd_pellets) g_api.field_get_value(wd, g_la.f_wd_pellets, &s->pellets);
        if (g_la.f_wd_mag) g_api.field_get_value(wd, g_la.f_wd_mag, &s->mag);
        if (g_la.f_wd_reserve) g_api.field_get_value(wd, g_la.f_wd_reserve, &s->reserve);
        if (g_la.f_wd_fork) g_api.field_get_value(wd, g_la.f_wd_fork, &s->fork);
        if (g_la.f_wd_burst) g_api.field_get_value(wd, g_la.f_wd_burst, &s->burst);
    }
    if (on) {
        float f;
        f = 99999.f; la_fset(wd, g_la.f_wd_damage, f);
        f = 99.f; if (g_la.f_wd_head) la_fset(wd, g_la.f_wd_head, f);
        f = 0.02f; if (g_la.f_wd_rate) la_fset(wd, g_la.f_wd_rate, f);
        f = 0.f; if (g_la.f_wd_spread) la_fset(wd, g_la.f_wd_spread, f);
        f = 500.f; if (g_la.f_wd_range) la_fset(wd, g_la.f_wd_range, f);
        f = 8.f; if (g_la.f_wd_expl) la_fset(wd, g_la.f_wd_expl, f);
        int32_t iv;
        iv = 8; if (g_la.f_wd_pellets) la_set_inst(wd, g_la.f_wd_pellets, &iv);
        iv = 999; if (g_la.f_wd_mag) la_set_inst(wd, g_la.f_wd_mag, &iv);
        iv = 9999; if (g_la.f_wd_reserve) la_set_inst(wd, g_la.f_wd_reserve, &iv);
        iv = 6; if (g_la.f_wd_fork) la_set_inst(wd, g_la.f_wd_fork, &iv);
        iv = 1; if (g_la.f_wd_burst) la_set_inst(wd, g_la.f_wd_burst, &iv);
    } else {
        la_fset(wd, g_la.f_wd_damage, s->dmg);
        if (g_la.f_wd_head) la_fset(wd, g_la.f_wd_head, s->head);
        if (g_la.f_wd_rate) la_fset(wd, g_la.f_wd_rate, s->rate);
        if (g_la.f_wd_spread) la_fset(wd, g_la.f_wd_spread, s->spread);
        if (g_la.f_wd_range) la_fset(wd, g_la.f_wd_range, s->range);
        if (g_la.f_wd_expl) la_fset(wd, g_la.f_wd_expl, s->expl);
        if (g_la.f_wd_pellets) la_set_inst(wd, g_la.f_wd_pellets, &s->pellets);
        if (g_la.f_wd_mag) la_set_inst(wd, g_la.f_wd_mag, &s->mag);
        if (g_la.f_wd_reserve) la_set_inst(wd, g_la.f_wd_reserve, &s->reserve);
        if (g_la.f_wd_fork) la_set_inst(wd, g_la.f_wd_fork, &s->fork);
        if (g_la.f_wd_burst) la_set_inst(wd, g_la.f_wd_burst, &s->burst);
    }
}
static void la_gunop_apply(bool on) {
    if (!g_la.k_wdata || !g_la.f_wd_damage) return;
    if (!on) {
        for (int k = 0; k < g_la.wds_n; k++) la_wd_patch(g_la.wds[k].wd, false);
        LOGI("[mod] OP Guns: restored %d WeaponData", g_la.wds_n);
        g_la.gunop_patch_count = 0;
        return;
    }
    /* Save + patch every WeaponData asset (Resources.FindObjectsOfTypeAll).
     * Weapons hold a reference to these assets, so every gun in the game is
     * covered, including guns that are not spawned in the scene yet. */
    int changed = 0;
    void *arr = la_wdata_all_arr();
    int n = la_arr_len(arr);
    if (n > 64) n = 64;
    void **data = la_arr_data(arr);
    for (int i = 0; i < n; i++) {
        void *wd = data[i];
        if (!wd) continue;
        la_wd_patch(wd, true);
        changed++;
    }
    /* Fallback: Weapon objects already in the scene. */
    if (changed == 0 && g_la.k_weapon && g_la.f_w_data) {
        void *warr = la_find_all_arr(g_la.k_weapon);
        int wn = la_arr_len(warr);
        if (wn > 64) wn = 64;
        void **wd2 = la_arr_data(warr);
        for (int i = 0; i < wn; i++) {
            void *w = wd2[i];
            if (!w) continue;
            void *wd = nullptr;
            g_api.field_get_value(w, g_la.f_w_data, &wd);
            if (!wd) continue;
            la_wd_patch(wd, true);
            changed++;
        }
    }
    if (changed != g_la.gunop_patch_count) {
        g_la.gunop_patch_count = changed;
        LOGI("[mod] OP Guns: patched %d WeaponData (saved %d)", changed, g_la.wds_n);
    }
}
static void la_ammo_tick(long long now) {
    if (now < g_la.next_ammo) return;
    g_la.next_ammo = now + 250000000LL;
    if (!g_la.k_weapon) return;
    void *arr = la_find_all_arr(g_la.k_weapon);
    int n = la_arr_len(arr);
    if (n > 64) n = 64;
    void **data = la_arr_data(arr);
    for (int i = 0; i < n; i++) {
        void *w = data[i];
        if (!w) continue;
        if (g_la.m_weapon_refill) invoke0(g_la.m_weapon_refill, w);
        int32_t a = 999, r = 9999;
        if (g_la.f_w_ammo) la_set_inst(w, g_la.f_w_ammo, &a);
        if (g_la.f_w_reserve) la_set_inst(w, g_la.f_w_reserve, &r);
    }
}
static void la_autofire_tick(long long now) {
    if (now < g_la.next_auto) return;
    g_la.next_auto = now + 40000000LL;
    if (!g_la.k_weapon) return;
    void *arr = la_find_all_arr(g_la.k_weapon);
    int n = la_arr_len(arr);
    if (n > 64) n = 64;
    void **data = la_arr_data(arr);
    float zero = 0.f;
    for (int i = 0; i < n; i++) {
        void *w = data[i];
        if (!w) continue;
        if (g_la.f_w_held && !la_inst_bool(w, g_la.f_w_held)) continue;
        if (g_la.f_w_nextfire) la_set_inst(w, g_la.f_w_nextfire, &zero);
        if (g_la.m_weapon_testfire) invoke0(g_la.m_weapon_testfire, w);
        else if (g_la.m_weapon_fireonce) invoke0(g_la.m_weapon_fireonce, w);
        break; /* only the held weapon */
    }
}
static void la_unlock_guns(bool on) {
    bool any = false;
    void *gu = nullptr;
    if (g_la.k_gununlock) {
        gu = la_singleton(g_la.k_gununlock, "get_Instance");
        if (!gu) gu = la_static_obj(g_la.k_gununlock, "<Instance>k__BackingField");
        if (!gu && g_api.type_get_object && g_api.class_get_type) {
            void *arr = find_obj_all_incl(g_api.type_get_object(g_api.class_get_type(g_la.k_gununlock)));
            if (arr && la_arr_len(arr) > 0) gu = la_arr_data(arr)[0];
        }
    }
    if (gu) {
        void *m = meth(g_la.k_gununlock, "SetTrialUnlockAll", 1);
        if (m) { bool b = on; invoke1(m, gu, &b); any = true; }
        void *f = fld(g_la.k_gununlock, "_trialUnlockAll");
        if (f) { uint8_t b = on ? 1 : 0; la_set_inst(gu, f, &b); any = true; }
    }
    /* Fallback: every WeaponData becomes free + unlocked by default (memory only). */
    if (on && g_la.k_wdata) {
        void *f_def = fld(g_la.k_wdata, "unlockedByDefault");
        void *f_price = fld(g_la.k_wdata, "unlockPrice");
        if (f_def || f_price) {
            void *arr = la_wdata_all_arr();
            int n = la_arr_len(arr);
            if (n > 64) n = 64;
            void **data = la_arr_data(arr);
            for (int i = 0; i < n; i++) {
                void *wd = data[i];
                if (!wd) continue;
                if (f_def) { uint8_t b = 1; la_set_inst(wd, f_def, &b); }
                if (f_price) { int32_t z = 0; la_set_inst(wd, f_price, &z); }
                any = true;
            }
        }
    }
    if (!any) LOGW("[mod] Unlock All Guns: GunUnlocker and WeaponData not found");
    else LOGI("[mod] Unlock All Guns: %s (unlocker=%d)", on ? "on" : "off", !!gu);
}

/* --------------------------------- Combat ----------------------------------- */
static void la_god_tick(long long now) {
    if (now < g_la.next_health) return;
    g_la.next_health = now + 400000000LL;
    if (!g_la.k_health) return;
    void *arr = la_find_all_arr(g_la.k_health);
    int n = la_arr_len(arr);
    if (n > 64) n = 64;
    void **data = la_arr_data(arr);
    void *f_max = fld(g_la.k_health, "maxHealth");
    void *f_cur = fld(g_la.k_health, "currentHealth");
    void *f_prot = fld(g_la.k_health, "spawnProtectionEndTime");
    void *f_safe = fld(g_la.k_health, "isInSafeZone");
    float big = 1000000.f;
    for (int i = 0; i < n; i++) {
        void *h = data[i];
        if (!h) continue;
        if (f_max) la_set_inst(h, f_max, &big);
        if (f_cur) la_set_inst(h, f_cur, &big);
        if (f_prot) { float t = 1.0e9f; la_set_inst(h, f_prot, &t); }
        if (f_safe) { uint8_t b = 1; la_set_inst(h, f_safe, &b); }
    }
}
static bool la_health_apply(void *ph, float amount) {
    if (!ph || !g_la.m_ph_health_apply) return false;
    void *kdi = find_class_ns("LethalApeR.Rivals.Combat", "DamageInfo");
    if (!kdi) return false;
    const void *m_create = find_overload(kdi, "Create", 8, "System.Single", "System.Int32", "LethalApeR.Rivals.Combat.WeaponType",
                                   "System.String");
    if (!m_create) return false;
    float amt = amount;
    int32_t zero = 0;
    int32_t wtype = 0;
    void *src = g_api.string_new("S1lents");
    Vec3 hp = g_cam_pos, hn = v3(0, 1, 0);
    bool hs = true;
    float hsm = 2.0f;
    void *args[8] = {&amt, &zero, &wtype, &src, &hp, &hn, &hs, &hsm};
    void *boxed = invoke_m(m_create, nullptr, args);
    if (!boxed) return false;
    void *raw = g_api.object_unbox(boxed);
    invoke1(g_la.m_ph_health_apply, ph, raw);
    return true;
}
/* Damage one PlayerHealth. Falls back to zeroing the health fields if the
 * DamageInfo path is missing. */
static bool la_damage_target(void *h, float amount) {
    if (!h) return false;
    if (la_health_apply(h, amount)) return true;
    void *f_cur = g_la.k_health ? fld(g_la.k_health, "currentHealth") : nullptr;
    void *f_alive = g_la.k_health ? fld(g_la.k_health, "isAlive") : nullptr;
    if (f_cur) { float z = 0.f; la_set_inst(h, f_cur, &z); }
    if (f_alive) { uint8_t b = 0; la_set_inst(h, f_alive, &b); }
    return f_cur != nullptr;
}
static void la_killaura_tick(long long now) {
    float r = g_mods[M_CBT_AURA].enabled ? g_mods[M_CBT_AURA].value : 0.f;
    if (r <= 0.f || !g_la.k_health) return;
    if (now < g_la.next_killaura) return;
    g_la.next_killaura = now + 400000000LL;
    void *arr = la_find_all_arr(g_la.k_health);
    int n = la_arr_len(arr);
    if (n > 64) n = 64;
    void **data = la_arr_data(arr);
    int hit = 0;
    for (int i = 0; i < n; i++) {
        void *h = data[i];
        if (!h || la_is_local_health(h)) continue;
        if (!M2.comp_get_transform) continue;
        void *tr = invoke0(M2.comp_get_transform, h);
        if (!tr) continue;
        Vec3 wp = tr_get_pos(tr);
        float d = v3_len(v3_sub(wp, g_cam_pos));
        if (d > r) continue;
        if (la_damage_target(h, 5000.f)) hit++;
    }
    if (hit) LOGI("[mod] Kill Aura: hit %d target(s) within %.0f m", hit, r);
}
static void la_kill_all(void) {
    if (!g_la.k_health) { LOGW("[mod] Kill: PlayerHealth missing"); return; }
    void *arr = la_find_all_arr(g_la.k_health);
    int n = la_arr_len(arr);
    if (n > 64) n = 64;
    void **data = la_arr_data(arr);
    int killed = 0, skipped = 0;
    for (int i = 0; i < n; i++) {
        void *h = data[i];
        if (!h) continue;
        if (la_is_local_health(h)) { skipped++; continue; }
        if (la_damage_target(h, 99999.f)) killed++;
    }
    LOGI("[mod] Kill All: %d targets damaged, %d skipped (local)", killed, skipped);
}

/* --------------------------------- Monster ---------------------------------- */
static void la_set_monster(bool on) {
    void *gmp = la_local_gmp();
    if (!gmp) { LOGW("[mod] Monster toggle: local GameModePlayer missing"); return; }
    if (g_la.m_gmp_setmon) { bool b = on; invoke1(g_la.m_gmp_setmon, gmp, &b); }
    if (g_la.m_gmp_rigs) { bool b = on; invoke1(g_la.m_gmp_rigs, gmp, &b); }
    if (g_la.m_gmp_rigvis) invoke0(g_la.m_gmp_rigvis, gmp);
    LOGI("[mod] %s: set_IsMonster(%d)", on ? "Become Monster" : "Become Human", (int)on);
}
static void la_survivors(bool freeze, bool eliminate) {
    void *arr = la_find_all_arr(g_la.k_gmp);
    int n = la_arr_len(arr);
    if (n > 64) n = 64;
    void **data = la_arr_data(arr);
    void *local = la_local_gmp();
    int cnt = 0;
    for (int i = 0; i < n; i++) {
        void *g = data[i];
        if (!g || g == local) continue;
        if (freeze && g_la.m_gmp_frozen) { uint8_t b = 1; la_set_inst(g, g_la.m_gmp_frozen, &b); }
        if (eliminate && g_la.m_gmp_setelim) { bool b = true; invoke1(g_la.m_gmp_setelim, g, &b); }
        cnt++;
    }
    LOGI("[mod] Survivors: %d touched (freeze=%d elim=%d)", cnt, (int)freeze, (int)eliminate);
}
static void la_respawn_monsters(void) {
    void *mm = g_la.k_monster_mgr ? la_static_obj(g_la.k_monster_mgr, "Instance") : nullptr;
    if (!mm && g_la.k_monster_mgr) mm = la_singleton(g_la.k_monster_mgr, "get_Instance");
    if (!mm && g_la.k_monster_mgr && g_api.type_get_object && g_api.class_get_type) {
        void *arr = find_obj_all_incl(g_api.type_get_object(g_api.class_get_type(g_la.k_monster_mgr)));
        if (arr && la_arr_len(arr) > 0) mm = la_arr_data(arr)[0];
    }
    if (!mm) { LOGW("[mod] Respawn Monsters: MonsterManager missing"); return; }
    void *m = meth(g_la.k_monster_mgr, "RespawnPlayer", 0);
    if (m) { invoke0(m, mm); LOGI("[mod] Respawn Monsters sent"); }
    else LOGW("[mod] Respawn Monsters: method missing");
}
static void la_reach(void) {
    void *gmp = la_local_gmp();
    if (!gmp || !g_la.m_gmp_setreach) { LOGW("[mod] Mega Reach: missing"); return; }
    float p = 25.f;
    invoke1(g_la.m_gmp_setreach, gmp, &p);
    LOGI("[mod] Mega Reach: SetReachPerk(25)");
}

/* -------------------------------- Unlocks ----------------------------------- */
static void la_give_scrap(void) {
    void *w = g_la.k_scrap ? la_singleton(g_la.k_scrap, "get_Instance") : nullptr;
    if (!w) { LOGW("[mod] Give Scrap: ScrapWallet missing"); return; }
    int32_t amt = 100000;
    la_call(g_la.k_scrap, "Add", 1, w, (void **)&amt);
    LOGI("[mod] Give 100k Scrap sent");
}
static void la_give_keys(void) {
    void *w = g_la.k_keys ? la_singleton(g_la.k_keys, "get_Instance") : nullptr;
    if (!w) { LOGW("[mod] Give Keys: KeyManager missing"); return; }
    int32_t amt = 100000;
    void *a[1] = {&amt};
    la_call(g_la.k_keys, "Add", 1, w, a);
    LOGI("[mod] Give 100k Keys sent");
}

/* ----------------------------------- ESP ------------------------------------ */
static bool la_esp_init(void) {
    if (g_la.esp_canvas) return true;
    if (!k_canvas || !k_rt || !M2.canvas_set_mode) return false;
    void *go = go_new("s1lents_esp");
    if (!go) return false;
    void *cv = go_add_comp(go, k_canvas);
    void *rt = go_get_comp(go, k_rt);
    if (!cv || !rt) return false;
    int32_t mode = 0, order = 30000;
    invoke1(M2.canvas_set_mode, cv, &mode);
    if (M2.canvas_set_sort) invoke1(M2.canvas_set_sort, cv, &order);
    void *ddol = k_object ? meth(k_object, "DontDestroyOnLoad", 1) : nullptr;
    if (ddol) { void *a[1] = {go}; invoke_m(ddol, nullptr, a); }
    g_la.esp_canvas = pin_obj(go);
    g_la.esp_root = pin_obj(rt);
    LOGI("[+] ESP overlay canvas created");
    return true;
}
static bool la_esp_make_slot(int i) {
    LaEspSlot *s = &g_la.esp[i];
    if (s->go) return true;
    if (!g_la.esp_root) return false;
    Txt t = make_text(g_la.esp_root, "", 0.f, 0.f, 280.f, 22.f, 14, rgba(1.f, 1.f, 1.f, 1.f), 4, true, true);
    if (!t.go || !t.comp || !t.rt) return false;
    s->go = pin_obj(t.go);
    s->comp = pin_obj(t.comp);
    s->rt = pin_obj(t.rt);
    void *tgo = go_new("s1lents_esp_line");
    if (tgo) {
        void *ic = go_add_comp(tgo, k_image);
        void *trt = go_get_comp(tgo, k_rt);
        if (ic && trt) {
            tr_set_parent(trt, g_la.esp_root, false);
            set_raycast_off(ic);
            s->tgo = pin_obj(tgo);
            s->tcomp = pin_obj(ic);
            s->trt = pin_obj(trt);
        }
    }
    s->last[0] = 0;
    s->vis = false;
    return true;
}
static void la_esp_hide(int i) {
    LaEspSlot *s = &g_la.esp[i];
    if (s->go && s->vis) go_set_active(s->go, false);
    if (s->tgo) go_set_active(s->tgo, false);
    s->vis = false;
}
static void la_esp_show(int i, Vec3 sp, const char *label, Color col, bool tracer, float sw) {
    LaEspSlot *s = &g_la.esp[i];
    go_set_active(s->go, true);
    s->vis = true;
    rt_set_amin(s->rt, 0.f, 0.f);
    rt_set_amax(s->rt, 0.f, 0.f);
    rt_set_pivot(s->rt, 0.5f, 0.5f);
    rt_set_apos(s->rt, sp.x, sp.y);
    rt_set_size(s->rt, 280.f, 22.f);
    if (strncmp(s->last, label, sizeof(s->last) - 1) != 0) {
        snprintf(s->last, sizeof(s->last), "%s", label);
        text_set(s->comp, label);
    }
    set_color(s->comp, col);
    if (tracer && s->tgo) {
        go_set_active(s->tgo, true);
        float ox = sw * 0.5f, oy = 0.f;
        float dx = sp.x - ox, dy = sp.y - oy;
        float len = sqrtf(dx * dx + dy * dy);
        if (len < 1.f) len = 1.f;
        float ha = atan2f(dy, dx) * 0.5f;
        Quat q; q.x = 0.f; q.y = 0.f; q.z = sinf(ha); q.w = cosf(ha);
        rt_set_amin(s->trt, 0.f, 0.f);
        rt_set_amax(s->trt, 0.f, 0.f);
        rt_set_pivot(s->trt, 0.5f, 0.5f);
        rt_set_apos(s->trt, (ox + sp.x) * 0.5f, (oy + sp.y) * 0.5f);
        rt_set_size(s->trt, len, 2.2f);
        tr_set_lrot(s->trt, q);
        Color tc; tc.r = col.r; tc.g = col.g; tc.b = col.b; tc.a = 0.55f;
        set_color(s->tcomp, tc);
    } else if (s->tgo) go_set_active(s->tgo, false);
}
static void la_esp_tick(void) {
    bool on = g_mods[M_VIS_ESP].enabled;
    bool tr_on = g_mods[M_VIS_TRACER].enabled;
    if (!on) {
        if (g_la.esp_active && g_la.esp_canvas) {
            go_set_active(g_la.esp_canvas, false);
            g_la.esp_active = false;
            for (int i = 0; i < LA_ESP_SLOTS; i++) la_esp_hide(i);
        }
        return;
    }
    /* The ESP builds UI text and calls WorldToScreenPoint, which is too heavy to
     * run every frame. Update it 4 times a second instead. */
    static long long next_esp = 0;
    long long now = mono_ns();
    if (now < next_esp) return;
    next_esp = now + 250000000LL;
    if (!g_la.esp_canvas && !la_esp_init()) return;
    if (!g_la.esp_active) { go_set_active(g_la.esp_canvas, true); g_la.esp_active = true; }
    if (!g_cam || !g_la.k_netplayer) return;
    if (!g_la.m_w2s) {
        g_la.m_w2s = meth(k_camera, "WorldToScreenPoint", 1);
        g_la.m_cam_pw = meth(k_camera, "get_pixelWidth", 0);
        g_la.m_cam_ph = meth(k_camera, "get_pixelHeight", 0);
        if (!g_la.m_w2s) return;
    }
    float sw = g_la.m_cam_pw ? (float)r_i32(invoke0(g_la.m_cam_pw, g_cam)) : 1920.f;
    float sh = g_la.m_cam_ph ? (float)r_i32(invoke0(g_la.m_cam_ph, g_cam)) : 1080.f;
    if (sw < 8.f) sw = 1920.f;
    if (sh < 8.f) sh = 1080.f;
    void *local_gmp = la_local_gmp();
    bool local_mon = (local_gmp && g_la.m_gmp_ismon) ? r_bool(invoke0(g_la.m_gmp_ismon, local_gmp)) : false;
    void *arr = la_find_all_arr(g_la.k_netplayer);
    int n = la_arr_len(arr);
    if (n > 64) n = 64;
    void **data = la_arr_data(arr);
    int used = 0;
    for (int i = 0; i < n && used < LA_ESP_SLOTS; i++) {
        void *np = data[i];
        if (!np || !M2.comp_get_transform) continue;
        void *tr = invoke0(M2.comp_get_transform, np);
        Vec3 wp = tr_get_pos(tr);
        float d = v3_len(v3_sub(wp, g_cam_pos));
        if (d < 0.45f || d > 250.f) continue; /* skip self */
        bool is_mon = false;
        if (g_la.f_np_gmp && g_la.m_gmp_ismon) {
            void *g = nullptr;
            g_api.field_get_value(np, g_la.f_np_gmp, &g);
            if (g && g != local_gmp) is_mon = r_bool(invoke0(g_la.m_gmp_ismon, g));
        }
        wp.y += 0.75f;
        char label[56];
        Color col;
        /* No distance in the label: the text only changes when the role changes,
         * so the game does not rebuild the text mesh every update. */
        if (is_mon) { col = rgba(1.f, 0.3f, 0.2f, 1.f); snprintf(label, sizeof(label), "MONSTER"); }
        else if (local_mon) { col = rgba(1.f, 0.65f, 0.15f, 1.f); snprintf(label, sizeof(label), "PREY"); }
        else { col = rgba(0.45f, 0.85f, 1.f, 1.f); snprintf(label, sizeof(label), "PLAYER"); }
        Vec3 sp = r_vec3(invoke1(g_la.m_w2s, g_cam, &wp));
        if (sp.z < 0.05f || sp.x < -80.f || sp.y < -40.f || sp.x > sw + 80.f || sp.y > sh + 40.f) continue;
        if (!la_esp_make_slot(used)) continue;
        la_esp_show(used, sp, label, col, tr_on, sw);
        used++;
    }
    for (int i = used; i < LA_ESP_SLOTS; i++) la_esp_hide(i);
}

/* ---------------------------------- engine ---------------------------------- */
/* Debug helper: adb can drive mods by writing /data/local/tmp/la_cmd.txt, e.g.
 *   set 0 30      (slider mod 0 = Speed Boost, value 30)
 *   on 18         (toggle mod 18)
 *   run 6         (one-shot mod 6)
 * The file is applied once when its text changes. */
static void la_cmd_tick(long long now) {
    if (now < g_la.next_cmd) return;
    g_la.next_cmd = now + 250000000LL;
    FILE *f = fopen("/data/local/tmp/la_cmd.txt", "rb");
    if (!f) return;
    char buf[512] = {0};
    size_t n = fread(buf, 1, sizeof(buf) - 1, f);
    fclose(f);
    if (n == 0 || strcmp(buf, g_la.last_cmd) == 0) return;
    snprintf(g_la.last_cmd, sizeof(g_la.last_cmd), "%s", buf);
    char *save = nullptr;
    for (char *ln = strtok_r(buf, "\r\n", &save); ln; ln = strtok_r(nullptr, "\r\n", &save)) {
        char op[16] = {0};
        int id = -1;
        float val = 0.f;
        if (sscanf(ln, "%15s %d %f", op, &id, &val) < 2) continue;
        if (id < 0 || id >= M_COUNT) continue;
        MrMod &m = g_mods[id];
        if (strcmp(op, "probe") == 0) {
            int wda = la_arr_len(la_wdata_all_arr());
            int wpn = g_la.k_weapon ? la_arr_len(la_find_all_arr(g_la.k_weapon)) : -1;
            int lap = g_la.k_laplayer ? la_arr_len(la_find_all_arr(g_la.k_laplayer)) : -1;
            int ply = g_la.k_player ? la_arr_len(la_find_all_arr(g_la.k_player)) : -1;
            int hp = g_la.k_health ? la_arr_len(la_find_all_arr(g_la.k_health)) : -1;
            LOGI("[probe2] find_all_incl=%d wdata=%d weapons=%d laplayers=%d players=%d health=%d LAinst=%d PLinst=%d",
                 !!M2.resources_find_all, wda, wpn, lap, ply, hp,
                 g_la.k_laplayer ? !!la_singleton(g_la.k_laplayer, "get_Instance") : -1,
                 g_la.k_player ? !!la_singleton(g_la.k_player, "get_Instance") : -1);
            continue;
        }
        if (strcmp(op, "on") == 0 || strcmp(op, "run") == 0) m.enabled = true;
        else if (strcmp(op, "off") == 0) m.enabled = false;
        else if (strcmp(op, "set") == 0) {
            m.value = val;
            if (m.kind == MR_SETTING) m.enabled = true;
            else if (m.kind == MR_SLIDER) m.enabled = fabsf(val - m.vdef) > 1e-4f;
            else m.enabled = true;
        }
        LOGI("[cmd] %s %d %.2f -> enabled=%d value=%.2f", op, id, val, (int)m.enabled, m.value);
    }
}
static void la_mods_tick(float dt, Vec3 rpos, Quat rrot) {
    (void)rpos; (void)rrot;
    if (!g_api_ready || !la_ensure()) return;
    long long now = mono_ns();
    la_cmd_tick(now);
    int e;

    /* Guns */
    if ((e = la_edge(M_GUN_OP)) != 0) la_gunop_apply(e > 0);
    if (g_mods[M_GUN_OP].enabled && now >= g_la.next_gunop) {
        g_la.next_gunop = now + 2000000000LL;
        la_gunop_apply(true);
    }
    if (g_mods[M_GUN_AMMO].enabled) la_ammo_tick(now);
    if (g_mods[M_GUN_AUTO].enabled) la_autofire_tick(now);
    if ((e = la_edge(M_GUN_UNLOCK)) != 0) la_unlock_guns(e > 0);
    if (g_mods[M_GUN_UNLOCK].enabled && now >= g_la.next_unlock) {
        g_la.next_unlock = now + 1500000000LL;
        la_unlock_guns(true);
    }

    /* Combat */
    if ((e = la_edge(M_CBT_GOD)) != 0) {
        LOGI("[mod] God Mode: %s", e > 0 ? "on" : "off");
        if (e > 0) la_god_tick(0);
    }
    if (g_mods[M_CBT_GOD].enabled) la_god_tick(now);
    if (la_fire(M_CBT_KILL)) la_kill_all();
    if (g_mods[M_CBT_AURA].enabled) la_killaura_tick(now);

    /* Monster */
    if (la_fire(M_MON_BECOME)) la_set_monster(true);
    if (la_fire(M_MON_HUMAN)) la_set_monster(false);
    if ((e = la_edge(M_MON_GIANT)) != 0) la_scale_set(e > 0 ? 3.5f : 1.0f);
    if (la_fire(M_MON_REACH)) la_reach();
    if ((e = la_edge(M_MON_FREEZE)) != 0) {
        if (e > 0) la_survivors(true, false);
        LOGI("[mod] Freeze Survivors: %s", e > 0 ? "on" : "off");
    }
    if (la_fire(M_MON_KILLALL)) la_survivors(false, true);
    if (la_fire(M_MON_RESPAWN)) la_respawn_monsters();

    /* Modes */
    if (la_fire(M_MOD_KILLALL)) la_survivors(true, true);
    if (la_fire(M_MOD_REVIVE)) {
        void *gmp = la_local_gmp();
        if (gmp) {
            if (g_la.m_gmp_setelim) { bool b = false; invoke1(g_la.m_gmp_setelim, gmp, &b); }
            if (g_la.m_gmp_frozen) { uint8_t b = 0; la_set_inst(gmp, g_la.m_gmp_frozen, &b); }
            if (g_la.m_gmp_rigvis) invoke0(g_la.m_gmp_rigvis, gmp);
            LOGI("[mod] Un-eliminate Me sent");
        }
    }

    /* Movement */
    la_move_tick(dt);
    la_push_tick();
    la_scale_tick();
    if (la_fire(M_MOVE_TP)) la_tp_aim(4.0f, 0.0f);
    if (la_fire(M_MOVE_UP)) la_tp_aim(0.0f, 25.0f);
    if ((e = la_edge(M_MOVE_SCALE)) != 0) la_scale_set(e > 0 ? 2.5f : 1.0f);
    if ((e = la_edge(M_MOVE_TINY)) != 0) la_scale_set(e > 0 ? 0.5f : 1.0f);
    if ((e = la_edge(M_CBT_INVIS)) != 0) {
        bool b = e > 0;
        void *m = g_la.k_netplayer ? meth(g_la.k_netplayer, "SetLocalInvisible", 1) : nullptr;
        if (m) invoke1(m, nullptr, &b);
        LOGI("[mod] Invisible: %s", b ? "on" : "off");
    }

    /* Unlocks */
    if (la_fire(M_UNL_GUNS)) la_unlock_guns(true);
    if (la_fire(M_UNL_KEYS)) la_give_keys();
    if (la_fire(M_UNL_SCRAP)) la_give_scrap();

    /* Visuals */
    la_esp_tick();
}
