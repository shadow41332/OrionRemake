/* ar_engine.h - Stripes AR Menu native mod engine (Animal Rivals).
 * Native ARM64 port of AnimalRivalsMenu.js: IL2CPP reflection + replace-only
 * code patches for guards, tick-driven state enforcement for the rest. */
#pragma once
#include "ar_base.h"
#include "ar_combat.h"
#include "ar_move.h"
#include "ar_visual.h"

static bool g_ar_core = false;
static char g_ar_grenade_label[64];

static void ar_handle_oneshots(void) {
    if (g_mods[M_WPN_GRENADE_VARIANT].enabled) {
        g_mods[M_WPN_GRENADE_VARIANT].enabled = false;
        g_ar.grenade_variant = (g_ar.grenade_variant + 1) % AR_GRENADE_COUNT;
        snprintf(g_ar_grenade_label, sizeof(g_ar_grenade_label), "Grenade: %s",
                 g_ar_grenades[g_ar.grenade_variant].name);
        g_mods[M_WPN_GRENADE_VARIANT].name = g_ar_grenade_label;
        LOGI("[mod] grenade variant -> %s", g_ar_grenades[g_ar.grenade_variant].name);
    }
    if (g_mods[M_WPN_DUMP_THROWABLES].enabled) {
        g_mods[M_WPN_DUMP_THROWABLES].enabled = false;
        ar_dump_throwables();
    }
    if (g_mods[M_OP_TP_ALL].enabled) {
        g_mods[M_OP_TP_ALL].enabled = false;
        LOGI("[mod] TP All (12 teleports)");
        for (int i = 0; i < 12; i++) ar_tp_all_once();
    }
    if (g_mods[M_OP_KILL_ALL].enabled) {
        g_mods[M_OP_KILL_ALL].enabled = false;
        ar_kill_all();
    }
    if (g_mods[M_OP_NUKE].enabled) {
        g_mods[M_OP_NUKE].enabled = false;
        g_ar.nuke_pending = 50;
        LOGI("[mod] Nuke: 50 grenades queued");
    }
    if (g_mods[M_MOVE_LAUNCH].enabled) {
        g_mods[M_MOVE_LAUNCH].enabled = false;
        ar_launch_self();
    }
    if (g_mods[M_OP_KNOCK_ALL].enabled) {
        g_mods[M_OP_KNOCK_ALL].enabled = false;
        ar_knock_all();
    }
    if (g_mods[M_OP_MAX_LEVEL].enabled) {
        g_mods[M_OP_MAX_LEVEL].enabled = false;
        g_ar.title_pending = AR_TITLE_COUNT;
        LOGI("[mod] Max Level XP: setting the top rank");
    }
    if (g_mods[M_SPAWN_SELECTED].enabled) {
        g_mods[M_SPAWN_SELECTED].enabled = false;
        ar_spawn_cycle();
    }
    if (g_mods[M_SPAWN_REDUMP].enabled) {
        g_mods[M_SPAWN_REDUMP].enabled = false;
        ar_prefab_catalog_build();
        ar_spawn_label_update();
        ar_spawn_dump_list();
    }
    if (g_mods[M_SPAWN_DUMP_LIST].enabled) {
        g_mods[M_SPAWN_DUMP_LIST].enabled = false;
        ar_spawn_dump_list();
    }
    for (int i = 0; i < AR_TITLE_COUNT; i++) {
        if (g_mods[AR_TITLE_BASE + i].enabled) {
            g_mods[AR_TITLE_BASE + i].enabled = false;
            g_ar.title_pending = i + 1;
        }
    }
}

static void ar_mods_tick(float dt) {
    if (!g_api_ready || !g_domain) return;
    if (!g_ar_core) {
        ar_core_init();
        if (!k_ar_object || !k_ar_go || !k_ar_transform || !m_ar_q_euler) return;
        g_ar_core = true;
        snprintf(g_ar_grenade_label, sizeof(g_ar_grenade_label), "Grenade: %s", g_ar_grenades[0].name);
        g_mods[M_WPN_GRENADE_VARIANT].name = g_ar_grenade_label;
        LOGI("[+] AR engine ready (Object=%p GO=%p TR=%p)", k_ar_object, k_ar_go, k_ar_transform);
    }
    g_ar.frame++;
    g_ar.dt = clampf(dt, 0.001f, 0.05f);
    if (g_test_demo) {
        int m = g_test_demo;
        g_test_demo = 0;
        ar_prim_demo(m == 2 ? 2 : 1);
    }

    ar_anticheat_apply();
    ar_refresh_pc();
    /* Search for the local NetworkPlayer only while it is missing (and only when a player
     * exists): the scene search is slow, so it must not run on a timer while it is found. */
    if (ar_is_alive(g_ar.pc) && !ar_is_alive(g_ar.net_local)) ar_local_net_refresh();
    ar_handle_oneshots();

    /* --------------------- patches: unlock, lobby, recoil --------------------- */
    ar_unlock_sync(g_mods[M_OP_UNLOCK_ALL].enabled);
    ar_unlock_refresh();
    ar_lobby_sync(g_mods[M_WPN_USE_GUNS_IN_LOBBY].enabled, g_mods[M_WPN_KILL_IN_LOBBY].enabled);
    {
        bool on = g_mods[M_WPN_NO_RECOIL].enabled;
        if (on != g_ar.prev_recoil) {
            g_ar.prev_recoil = on;
            void *rk = ar_cls("DLAR_XRHandRecoilController");
            const void *m = rk ? ar_find_method(rk, "WeaponRecoil", 0, "Void", nullptr, nullptr) : nullptr;
            if (m) {
                bool ok = on ? ar_patch_apply(m, AR_RET_VOID) : (ar_patch_restore(m), true);
                LOGI("[mod] no recoil %s (%s)", on ? "on" : "off", ok ? "ok" : "method missing");
            } else {
                LOGW("[mod] no recoil: WeaponRecoil not found");
            }
        }
    }

    /* ---------------------------- invincibility lock --------------------------- */
    {
        bool on = g_mods[M_OP_INVINCIBILITY].enabled;
        if (on) {
            if (!g_ar.god_applied || g_ar.frame - g_ar.last_god >= 12) {
                g_ar.last_god = g_ar.frame;
                g_ar.god_applied = ar_set_god_mode(true);
            }
        } else if (g_ar.prev_god) {
            ar_set_god_mode(false);
            g_ar.god_applied = false;
            LOGI("[mod] invincibility off");
        }
        g_ar.prev_god = on;
    }

    /* ------------------------- ammo sweep + fire rate -------------------------- */
    {
        bool inf = g_mods[M_WPN_INFINITE_AMMO].enabled;
        if (inf && (g_ar.frame - g_ar.last_ammo >= 6)) {
            g_ar.last_ammo = g_ar.frame;
            ar_sweep_ammo();
        }
        bool rapid = g_mods[M_WPN_RAPID_FIRE].enabled;
        bool nocd = g_mods[M_WPN_NO_COOLDOWN].enabled;
        bool was_on = g_ar.prev_rapid || g_ar.prev_nocooldown;
        bool now_on = rapid || nocd;
        if (now_on && !was_on) g_ar.cooldown_reset_pending = true;
        if (g_ar.cooldown_reset_pending) {
            ar_apply_weapon_rate(rapid, nocd);
            if (g_ar.rate_n > 0) {
                ar_reset_fire_rate_timers();
                g_ar.cooldown_reset_pending = false;
            } else if (g_ar.frame - g_ar.last_ammo > 60) {
                g_ar.cooldown_reset_pending = false;
            }
        } else {
            ar_apply_weapon_rate(rapid, nocd);
        }
        g_ar.prev_rapid = rapid;
        g_ar.prev_nocooldown = nocd;
    }

    ar_aimbot_tick();
    ar_grenade_tick();
    ar_speed_boost_tick();
    ar_long_arms_tick();
    ar_joystick_fly_tick();
    ar_trigger_fly_tick();
    ar_platforms_tick();
    ar_gravity_tick();
    ar_timescale_tick();
    ar_rig_spin_tick();
    ar_rig_spam_tick();
    ar_invis_tick();
    ar_hitboxes_tick();
    ar_giant_players_tick();
    ar_vfx_tick();
    ar_visuals_tick();
    ar_vis_wires_tick();
    ar_titles_tick();

    /* ------------------------------ remove streak ------------------------------ */
    {
        static bool prev_trig = false;
        bool now = ar_trigger_right();
        if (g_mods[M_OP_REMOVE_STREAK].enabled && now && !prev_trig && !g_menu_open) {
            long long t = mono_ns();
            if (t - g_ar.last_action >= 120000000LL) {
                g_ar.last_action = t;
                ar_remove_streak();
            }
        }
        prev_trig = now;
    }
}
