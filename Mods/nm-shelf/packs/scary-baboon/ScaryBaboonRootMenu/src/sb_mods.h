/*
 * sb_mods.h - Scary Baboon (com.BabTeam.Baboon) mod engine.
 *
 * Native port of scarybaboonmods.ts. Every game call goes through IL2CPP
 * runtime reflection (class / method / field names), so a game update that
 * keeps its names keeps the mods working; a missing class or method logs and
 * skips that mod. Included by menu.cpp after the IL2CPP + UI helpers, so it
 * can use meth()/fld()/invoke*(), go_new(), the M2 table, g_cam_pos and the
 * OVRInput helpers (ovr_btn, ovr_axis1d, btn_right_grip).
 *
 * Hand poses come from the payload input path in world space (same poses that
 * drive the menu pointer). "Aim point" is 4 m along the right hand forward
 * ray; the original Frida menu raycast to find it.
 */
#pragma once
#include "sb_prefabs.h"

#define SB_MAX_ITEMS 64
#define SB_TRIG 0.55f

struct SbState {
    bool ready, ready_logged;
    long long last_try;
    uint32_t rng;

    /* classes */
    void *k_player, *k_pn, *k_pv, *k_np, *k_nps, *k_rb, *k_collider, *k_behaviour, *k_component;
    void *k_cosmgr, *k_punsync, *k_monster, *k_hammer, *k_voicemod, *k_voicetype;

    /* PhotonNetwork statics */
    const void *m_pn_local, *m_pn_inroom, *m_pn_ismaster, *m_pn_setmaster, *m_pn_inst, *m_pn_sendall,
        *m_pn_destroyobjs, *m_pn_leave, *m_pn_others, *m_pn_setnick, *m_pn_destroy;
    /* GameObject / Object / Transform extras */
    const void *m_go_createprim, *m_obj_destroy, *m_go_find, *m_go_getcomp, *m_go_getcomp_parent, *m_go_getcomp_child;
    /* GorillaLocomotion.Player */
    const void *m_player_inst;
    void *f_player_rb, *f_player_maxjump, *f_player_head;
    /* NetworkPlayer */
    void *f_np_pv, *f_np_head, *f_np_root, *f_np_body;
    /* Rigidbody + Collider */
    const void *m_rb_setvel, *m_rb_getvel, *m_rb_grav, *m_rb_kine, *m_rb_setang;
    const void *m_col_seten, *m_col_istrig;
    /* NetworkPlayerSpawner.SetColor(float,float,float,float) */
    const void *m_nps_setcolor;

    /* runtime state */
    int prefab_idx;
    long long next_light, next_rig, next_fake, next_spamname, next_auto, next_autoleave, next_ghost;
    long long next_rpg, next_rpg1000, next_flare, next_mon, next_spawn, next_gun, next_orbit_scan, next_despawn;
    long long next_cmd;
    bool despawn_pending;
    void *plat_l, *plat_r;
    void *tk_obj;
    void *rig_obj, *light_obj;
    long long rig_destroy_at;
    void *orbit[SB_MAX_ITEMS];
    int orbit_n;
    float orbit_angle;
    bool orbit_kine[SB_MAX_ITEMS];
    bool ghost;
    float scale;
    int voice_idx;
    int hue;
    bool prev_rt, prev_b;
    long long last_log;
    /* player baselines */
    void *pl_base_for;
    bool pl_base_ok;
    float base_maxjump;
    bool grav_saved, grav_was;
    /* antikick hook */
    bool antikick_installed;
};
static SbState g_sb;

/* ------------------------------ small helpers ------------------------------- */
static void sb_str(void *s, char *out, size_t n) {
    if (!out || n == 0) return;
    out[0] = 0;
    if (!s || !g_api.object_unbox) return;
    int32_t len = *(int32_t *)((const uint8_t *)s + 0x10);
    const uint16_t *ch = (const uint16_t *)((const uint8_t *)s + 0x14);
    if (len < 0) len = 0;
    if ((size_t)len > n - 1) len = (int32_t)(n - 1);
    size_t k = 0;
    for (int32_t i = 0; i < len; i++) out[k++] = ch[i] < 128 ? (char)ch[i] : '?';
    out[k] = 0;
}

static void sb_free_type_name(const char *tn) {
    if (!tn) return;
    if (g_api.free_fn) g_api.free_fn((void *)tn);
}

static void *sb_cls(const char *ns, const char *name) {
    void *k = find_class_ns(ns, name);
    if (!k) k = find_class_ns("", name);
    if (!k) k = scan_class_by_name(name);
    if (k && g_api.runtime_class_init) g_api.runtime_class_init(k);
    return k;
}

static void *sb_obj_class(void *o) { return (o && g_api.object_get_class) ? g_api.object_get_class(o) : nullptr; }

static void *sb_ocall(void *o, const char *name, int argc, void **args) {
    void *k = sb_obj_class(o);
    const void *m = k ? meth(k, name, argc) : nullptr;
    return m ? invoke_m(m, o, args) : nullptr;
}
static void *sb_ocall0(void *o, const char *name) { return sb_ocall(o, name, 0, nullptr); }
static int32_t sb_ocall_i32(void *o, const char *name) { return r_i32(sb_ocall0(o, name)); }
static bool sb_ocall_bool(void *o, const char *name) { return r_bool(sb_ocall0(o, name)); }

static void *sb_type(void *klass) {
    if (!klass || !g_api.type_get_object || !g_api.class_get_type) return nullptr;
    return g_api.type_get_object(g_api.class_get_type(klass));
}
static void *sb_go_comp(void *go, void *klass) {
    void *t = sb_type(klass);
    if (!go || !t || !g_sb.m_go_getcomp) return nullptr;
    return invoke1(g_sb.m_go_getcomp, go, t);
}
static void *sb_go_comp_parent(void *go, void *klass) {
    void *t = sb_type(klass);
    if (!go || !t || !g_sb.m_go_getcomp_parent) return nullptr;
    return invoke1(g_sb.m_go_getcomp_parent, go, t);
}
static void *sb_go_comp_child(void *go, void *klass) {
    void *t = sb_type(klass);
    if (!go || !t || !g_sb.m_go_getcomp_child) return nullptr;
    return invoke1(g_sb.m_go_getcomp_child, go, t);
}
static void *sb_find_all_klass(void *klass) {
    void *t = sb_type(klass);
    return t ? find_obj_all(t) : nullptr;
}
static int sb_len(void *arr) { return (arr && g_api.array_length) ? (int)g_api.array_length(arr) : 0; }
static void **sb_data(void *arr) { return arr ? (void **)((uint8_t *)arr + 0x20) : nullptr; }

static int32_t sb_actor(void *pn_player) {
    if (!pn_player) return -1;
    return sb_ocall_i32(pn_player, "get_ActorNumber");
}
static void *sb_local_pn(void) { return g_sb.m_pn_local ? invoke0(g_sb.m_pn_local, nullptr) : nullptr; }
static int32_t sb_local_actor(void) { return sb_actor(sb_local_pn()); }

static void sb_send_all(void) { if (g_sb.m_pn_sendall) invoke0(g_sb.m_pn_sendall, nullptr); }
static void sb_claim_master(void) {
    void *lp = sb_local_pn();
    if (lp && g_sb.m_pn_setmaster) invoke1(g_sb.m_pn_setmaster, nullptr, lp);
}
static void sb_set_nick(const char *s) {
    if (g_sb.m_pn_setnick && g_api.string_new) invoke1(g_sb.m_pn_setnick, nullptr, g_api.string_new(s));
}
static void *sb_inst(const char *prefab, Vec3 pos, Quat rot) {
    if (!g_sb.m_pn_inst || !g_api.string_new) return nullptr;
    void *s = g_api.string_new(prefab);
    if (!s) return nullptr;
    uint8_t group = 0;
    void *args[5] = {s, &pos, &rot, &group, nullptr};
    return invoke_m(g_sb.m_pn_inst, nullptr, args);
}
static void *sb_spawn(const char *prefab, Vec3 pos, Quat rot) {
    void *r = sb_inst(prefab, pos, rot);
    sb_send_all();
    return r;
}
static void sb_destroy(void *obj) {
    if (obj && g_sb.m_obj_destroy) invoke1(g_sb.m_obj_destroy, nullptr, obj);
}
static bool sb_name_is_prefab(const char *name) {
    if (!name || !name[0]) return false;
    for (int i = 0; i < g_sb_prefab_count; i++)
        if (strstr(name, g_sb_prefabs[i])) return true;
    return false;
}

/* ------------------------------ input helpers ------------------------------- */
static bool sb_rt_held(void) { return ovr_btn(0x2000, 2); }
static bool sb_rt_pressed(void) { return sb_rt_held() && !g_sb.prev_rt; }
static bool sb_lt_held(void) { return ovr_axis1d(1, 1) > SB_TRIG; }
static bool sb_rgrip(void) { return btn_right_grip(); }
static bool sb_b_held(void) { return ovr_btn(2, 2); }
static bool sb_b_pressed(void) { return sb_b_held() && !g_sb.prev_b; }
static Vec3 sb_hand_fwd(Quat r) { return quat_rotate(r, v3(0.f, 0.f, 1.f)); }
static Vec3 sb_aim_point(Vec3 rpos, Quat rrot) { return v3_add(rpos, v3_mul(sb_hand_fwd(rrot), 4.0f)); }

static float sb_rand01(void) {
    g_sb.rng = g_sb.rng * 1664525u + 1013904223u;
    return (float)((g_sb.rng >> 8) & 0xFFFFFFu) / 16777216.0f;
}

/* ------------------------------- player / rig ------------------------------- */
static void *sb_player(void) {
    return (g_sb.m_player_inst) ? invoke0(g_sb.m_player_inst, nullptr) : nullptr;
}
static void *sb_player_rb_from(void *player) {
    if (!player || !g_sb.f_player_rb || !g_api.field_get_value) return nullptr;
    void *rb = nullptr;
    g_api.field_get_value(player, g_sb.f_player_rb, &rb);
    return rb;
}
static void *sb_player_rb(void) { return sb_player_rb_from(sb_player()); }
static void *sb_player_head_obj(void *player) {
    if (!player || !g_sb.f_player_head || !g_api.field_get_value) return nullptr;
    void *hc = nullptr;
    g_api.field_get_value(player, g_sb.f_player_head, &hc);
    return hc;
}

static void sb_rb_vel(void *rb, Vec3 v) { if (rb && g_sb.m_rb_setvel) invoke1(g_sb.m_rb_setvel, rb, &v); }
static Vec3 sb_rb_getvel(void *rb) { return (rb && g_sb.m_rb_getvel) ? r_vec3(invoke0(g_sb.m_rb_getvel, rb)) : v3(0, 0, 0); }
static void sb_rb_gravity(void *rb, bool on) {
    if (rb && g_sb.m_rb_grav) { bool b = on; invoke1(g_sb.m_rb_grav, rb, &b); }
}
static void sb_rb_kinematic(void *rb, bool on) {
    if (rb && g_sb.m_rb_kine) { bool b = on; invoke1(g_sb.m_rb_kine, rb, &b); }
}
static void sb_rb_angvel(void *rb, Vec3 v) { if (rb && g_sb.m_rb_setang) invoke1(g_sb.m_rb_setang, rb, &v); }

static void sb_set_scale_fields(void *player, float s) {
    if (!player || !g_sb.k_player) return;
    if (g_api.class_get_fields && g_api.field_get_name && g_api.field_get_type && g_api.type_get_name) {
        void *iter = nullptr;
        void *f;
        while ((f = g_api.class_get_fields(g_sb.k_player, &iter)) != nullptr) {
            const char *fn = g_api.field_get_name(f);
            if (!fn) continue;
            const void *ft = g_api.field_get_type(f);
            const char *tn = ft ? g_api.type_get_name(ft) : nullptr;
            bool is_float = tn && strstr(tn, "System.Single") != nullptr;
            sb_free_type_name(tn);
            if (!is_float) continue;
            char low[96];
            size_t k = 0;
            for (; fn[k] && k < sizeof(low) - 1; k++) low[k] = (char)tolower((unsigned char)fn[k]);
            low[k] = 0;
            if (strstr(low, "scale") && g_api.field_set_value) g_api.field_set_value(player, f, &s);
        }
    }
    void *fs = fld(g_sb.k_player, "scale");
    if (fs && g_api.field_set_value) g_api.field_set_value(player, fs, &s);
}

/* ------------------------------ photon players ------------------------------ */
static void *sb_np_all(void) { return sb_find_all_klass(g_sb.k_np); }
static void *sb_np_pv(void *np) {
    if (!np || !g_sb.f_np_pv || !g_api.field_get_value) return nullptr;
    void *pv = nullptr;
    g_api.field_get_value(np, g_sb.f_np_pv, &pv);
    return pv;
}
static void *sb_np_owner(void *np) {
    void *pv = sb_np_pv(np);
    return pv ? sb_ocall0(pv, "get_Owner") : nullptr;
}
static int32_t sb_np_actor(void *np) { return sb_actor(sb_np_owner(np)); }
static void *sb_np_go(void *np) { return np ? sb_ocall0(np, "get_gameObject") : nullptr; }
static void *sb_obj_tr(void *obj) {
    if (!obj) return nullptr;
    void *tr = sb_ocall0(obj, "get_transform");
    return tr;
}
static void *sb_tr_from_go(void *go) { return sb_obj_tr(go); }
static bool sb_is_self(void *np, int32_t me) {
    int32_t a = sb_np_actor(np);
    return me >= 0 && a == me;
}
static void *sb_np_field_tr(void *np, void *field) {
    if (!np || !field || !g_api.field_get_value) return nullptr;
    void *o = nullptr;
    g_api.field_get_value(np, field, &o);
    return o ? sb_obj_tr(o) : nullptr;
}
static Vec3 sb_np_pos(void *np) {
    void *tr = sb_np_field_tr(np, g_sb.f_np_head);
    if (!tr) tr = sb_np_field_tr(np, g_sb.f_np_root);
    if (!tr) tr = sb_obj_tr(sb_np_go(np));
    return tr ? tr_get_pos(tr) : v3(0, 0, 0);
}
static void *sb_np_rb(void *np) {
    void *go = sb_np_go(np);
    if (!go) return nullptr;
    void *rb = sb_go_comp(go, g_sb.k_rb);
    if (!rb) rb = sb_go_comp_parent(go, g_sb.k_rb);
    return rb;
}
static void *sb_local_np(void) {
    void *lp = sb_local_pn();
    if (!lp) return nullptr;
    char uid[80];
    sb_str(sb_ocall0(lp, "get_UserId"), uid, sizeof(uid));
    if (!uid[0]) return nullptr;
    void *arr = sb_np_all();
    int n = sb_len(arr);
    if (n > 64) n = 64;
    void **d = sb_data(arr);
    for (int i = 0; i < n; i++) {
        void *np = d ? d[i] : nullptr;
        void *owner = sb_np_owner(np);
        if (!owner) continue;
        char oid[80];
        sb_str(sb_ocall0(owner, "get_UserId"), oid, sizeof(oid));
        if (oid[0] && strcmp(oid, uid) == 0) return np;
    }
    return nullptr;
}
static void *sb_np_nearest_aim(Vec3 rpos, Quat rrot, float max_perp) {
    Vec3 origin = rpos;
    Vec3 dir = sb_hand_fwd(rrot);
    int32_t me = sb_local_actor();
    void *arr = sb_np_all();
    int n = sb_len(arr);
    if (n > 64) n = 64;
    void **d = sb_data(arr);
    void *best = nullptr;
    float best_d = max_perp;
    for (int i = 0; i < n; i++) {
        void *np = d ? d[i] : nullptr;
        if (!np) continue;
        void *owner = sb_np_owner(np);
        if (!owner) continue;
        if (me >= 0 && sb_actor(owner) == me) continue;
        Vec3 p = sb_np_pos(np);
        Vec3 to = v3_sub(p, origin);
        float dot = v3_dot(to, dir);
        if (dot < 0.2f) continue;
        Vec3 proj = v3_add(origin, v3_mul(dir, dot));
        float perp = v3_len(v3_sub(p, proj));
        if (perp < best_d) { best_d = perp; best = np; }
    }
    return best;
}

/* ------------------------------ player actions ------------------------------ */
static void sb_smite_all(void) {
    int32_t me = sb_local_actor();
    void *arr = sb_np_all();
    int n = sb_len(arr);
    if (n > 64) n = 64;
    void **d = sb_data(arr);
    int count = 0;
    for (int i = 0; i < n; i++) {
        void *np = d ? d[i] : nullptr;
        if (!np) continue;
        void *owner = sb_np_owner(np);
        if (!owner) continue;
        if (me >= 0 && sb_actor(owner) == me) continue;
        void *tr = sb_np_field_tr(np, g_sb.f_np_body);
        Vec3 base = tr ? tr_get_pos(tr) : sb_np_pos(np);
        Quat q = {0.707f, 0.707f, 0.0f, 0.0f};
        sb_inst("Lighting", v3_add(base, v3(2.f, 3.f, 0.f)), q);
        count++;
    }
    sb_send_all();
    LOGI("[mod] Smite All: %d target(s)", count);
}
static void sb_kick_actor_list(int32_t actor) {
    void *arr = sb_find_all_klass(g_sb.k_punsync);
    int n = sb_len(arr);
    if (n > 32) n = 32;
    void **d = sb_data(arr);
    const void *m = meth(g_sb.k_punsync, "RequestKickActor", 1);
    if (!m) return;
    for (int i = 0; i < n; i++) {
        void *sync = d ? d[i] : nullptr;
        if (!sync) continue;
        int32_t a = actor;
        invoke1(m, sync, &a);
    }
}
static void sb_kick_target(void *np) {
    int32_t actor = sb_np_actor(np);
    int32_t me = sb_local_actor();
    if (actor < 0 || actor == me) return;
    sb_kick_actor_list(actor);
    sb_send_all();
}
static void sb_kick_all(void) {
    int32_t me = sb_local_actor();
    void *arr = sb_np_all();
    int n = sb_len(arr);
    if (n > 64) n = 64;
    void **d = sb_data(arr);
    for (int i = 0; i < n; i++) {
        void *np = d ? d[i] : nullptr;
        if (!np) continue;
        int32_t a = sb_np_actor(np);
        if (a >= 0 && a != me) sb_kick_actor_list(a);
    }
    sb_send_all();
}
static void sb_destroy_all_others(void) {
    if (!g_sb.m_pn_others || !g_sb.m_pn_destroyobjs) return;
    void *arr = invoke0(g_sb.m_pn_others, nullptr);
    int n = sb_len(arr);
    if (n > 64) n = 64;
    void **d = sb_data(arr);
    sb_claim_master();
    for (int i = 0; i < n; i++) {
        void *pl = d ? d[i] : nullptr;
        if (pl) invoke1(g_sb.m_pn_destroyobjs, nullptr, pl);
    }
    sb_send_all();
    LOGI("[mod] Destroy All Others: %d player(s)", n);
}
static void sb_fling_all(void) {
    int32_t me = sb_local_actor();
    Vec3 my_pos = g_cam_pos;
    void *arr = sb_np_all();
    int n = sb_len(arr);
    if (n > 64) n = 64;
    void **d = sb_data(arr);
    for (int i = 0; i < n; i++) {
        void *np = d ? d[i] : nullptr;
        if (!np || sb_is_self(np, me)) continue;
        void *go = sb_np_go(np);
        void *tr = sb_obj_tr(go);
        if (!tr) continue;
        Vec3 p = tr_get_pos(tr);
        Vec3 dir = v3_sub(p, my_pos);
        float len = v3_len(dir);
        if (len < 0.05f) continue;
        Vec3 vel = v3_mul(v3_mul(dir, 1.0f / len), 40.0f);
        void *rb = sb_np_rb(np);
        sb_rb_vel(rb, vel);
    }
}
static void sb_bring_all(void) {
    int32_t me = sb_local_actor();
    Vec3 my_pos = g_cam_pos;
    void *arr = sb_np_all();
    int n = sb_len(arr);
    if (n > 64) n = 64;
    void **d = sb_data(arr);
    for (int i = 0; i < n; i++) {
        void *np = d ? d[i] : nullptr;
        if (!np || sb_is_self(np, me)) continue;
        void *tr = sb_obj_tr(sb_np_go(np));
        if (tr) tr_set_pos(tr, my_pos);
        void *rb = sb_np_rb(np);
        sb_rb_vel(rb, v3(0, 0, 0));
    }
}
static void *sb_monster_of(void *np) {
    if (!np || !g_sb.k_monster) return nullptr;
    void *go = sb_np_go(np);
    void *ctrl = sb_go_comp_child(go, g_sb.k_monster);
    if (ctrl) return ctrl;
    ctrl = sb_go_comp(go, g_sb.k_monster);
    if (ctrl) return ctrl;
    int32_t want = sb_np_actor(np);
    void *arr = sb_find_all_klass(g_sb.k_monster);
    int n = sb_len(arr);
    if (n > 64) n = 64;
    void **d = sb_data(arr);
    for (int i = 0; i < n; i++) {
        void *c = d ? d[i] : nullptr;
        if (!c) continue;
        void *cgo = sb_ocall0(c, "get_gameObject");
        if (!cgo) continue;
        void *pv = sb_go_comp_parent(cgo, g_sb.k_pv);
        if (pv && sb_actor(sb_ocall0(pv, "get_Owner")) == want) return c;
    }
    return nullptr;
}
static void sb_monster_all(bool on) {
    int32_t me = sb_local_actor();
    void *arr = sb_np_all();
    int n = sb_len(arr);
    if (n > 64) n = 64;
    void **d = sb_data(arr);
    int count = 0;
    for (int i = 0; i < n; i++) {
        void *np = d ? d[i] : nullptr;
        if (!np || sb_is_self(np, me)) continue;
        void *ctrl = sb_monster_of(np);
        if (!ctrl) continue;
        const void *m = meth(g_sb.k_monster, on ? "ActivateMonster" : "DeactivateMonster", 0);
        if (m) { invoke0(m, ctrl); count++; }
    }
    sb_send_all();
    LOGI("[mod] Monster %s: %d controller(s)", on ? "All" : "Un-monster All", count);
}
static void sb_monster_self(bool on) {
    void *ctrl = nullptr;
    void *lnp = sb_local_np();
    if (lnp) ctrl = sb_monster_of(lnp);
    if (!ctrl) {
        void *pl = sb_player();
        void *go = pl ? sb_ocall0(pl, "get_gameObject") : nullptr;
        if (go) ctrl = sb_go_comp_child(go, g_sb.k_monster);
        if (!ctrl && go) ctrl = sb_go_comp(go, g_sb.k_monster);
    }
    if (!ctrl) { LOGW("[mod] Monster self: controller missing"); return; }
    const void *m = meth(g_sb.k_monster, on ? "ActivateMonster" : "DeactivateMonster", 0);
    if (m) invoke0(m, ctrl);
    sb_send_all();
}
static void sb_smite_self(void) {
    Quat q = {0.707f, 0.707f, 0.0f, 0.0f};
    sb_spawn("Lighting", v3_add(g_cam_pos, v3(2.f, 3.f, 0.f)), q);
}
static void sb_kill_self(void) {
    if (!g_sb.k_hammer) { sb_smite_self(); return; }
    void *arr = sb_find_all_klass(g_sb.k_hammer);
    int n = sb_len(arr);
    if (n > 32) n = 32;
    void **d = sb_data(arr);
    void *hammer = nullptr;
    for (int i = 0; i < n; i++) {
        void *h = d ? d[i] : nullptr;
        if (!h) continue;
        if (!hammer) hammer = h;
        if (sb_ocall_bool(h, "get_IsLocalOwner")) { hammer = h; break; }
    }
    if (!hammer) { LOGW("[mod] Kill Self: no thunder hammer"); sb_smite_self(); return; }
    float big = 9999.f;
    void *fd = fld(g_sb.k_hammer, "damage");
    void *ff = fld(g_sb.k_hammer, "hitForce");
    if (fd && g_api.field_set_value) g_api.field_set_value(hammer, fd, &big);
    if (ff && g_api.field_set_value) g_api.field_set_value(hammer, ff, &big);
    void *col = nullptr;
    void *pl = sb_player();
    void *hc = sb_player_head_obj(pl);
    if (hc) col = hc;
    if (!col) {
        void *lnp = sb_local_np();
        void *go = lnp ? sb_np_go(lnp) : nullptr;
        if (go) col = sb_go_comp_child(go, g_sb.k_collider);
    }
    if (!col) { LOGW("[mod] Kill Self: no collider"); sb_smite_self(); return; }
    const void *m = meth(g_sb.k_hammer, "TryHit", 2);
    if (m) {
        Vec3 v = v3(0.f, -100.f, 0.f);
        invoke2(m, hammer, col, &v);
        sb_send_all();
    } else sb_smite_self();
}
static void sb_change_voice(void) {
    static const char *const types[4] = {"High", "Low", "WalkieTalkie", "Default"};
    void *lnp = sb_local_np();
    if (!lnp || !g_sb.k_voicemod) { LOGW("[mod] Change Voice: local NetworkPlayer missing"); return; }
    void *go = sb_np_go(lnp);
    void *vm = go ? sb_go_comp_child(go, g_sb.k_voicemod) : nullptr;
    if (!vm && go) vm = sb_go_comp_parent(go, g_sb.k_voicemod);
    if (!vm) { LOGW("[mod] Change Voice: VoiceModifier missing"); return; }
    const char *t = types[g_sb.voice_idx & 3];
    g_sb.voice_idx++;
    void *vf = fld(g_sb.k_voicetype, t);
    if (!vf || !g_api.field_static_get_value) { LOGW("[mod] Change Voice: enum field %s missing", t); return; }
    int32_t vt = 0;
    g_api.field_static_get_value(vf, &vt);
    const void *rpc = meth(g_sb.k_voicemod, "SetNewAudioMixerRpc", 1);
    bool done = false;
    if (rpc) { invoke1(rpc, vm, &vt); done = true; }
    if (!done) {
        const void *m2 = meth(g_sb.k_voicemod, "SetNewAudioMixer", 3);
        if (m2) {
            bool b = false;
            float z = 0.f;
            void *args[3] = {&vt, &b, &z};
            invoke_m(m2, vm, args);
            done = true;
        }
    }
    sb_send_all();
    LOGI("[mod] Change Voice -> %s (%s)", t, done ? "sent" : "method missing");
}

/* ------------------------------ cosmetics ----------------------------------- */
static void sb_set_cosmetic(const char *id, bool on) {
    void *arr = sb_find_all_klass(g_sb.k_cosmgr);
    int n = sb_len(arr);
    if (n > 32) n = 32;
    void **d = sb_data(arr);
    const void *eq = meth(g_sb.k_cosmgr, on ? "EquipCosmetic" : "UnequipCosmetic", 1);
    const void *save = meth(g_sb.k_cosmgr, "SaveAndSync", 0);
    const void *note = meth(g_sb.k_cosmgr, "NotifyCosmeticsChanged", 0);
    int hit = 0;
    for (int i = 0; i < n; i++) {
        void *mgr = d ? d[i] : nullptr;
        if (!mgr) continue;
        if (eq && g_api.string_new) invoke1(eq, mgr, g_api.string_new(id));
        if (save) invoke0(save, mgr);
        if (note) invoke0(note, mgr);
        hit++;
    }
    if (!eq) LOGW("[cosmetic] %s: method missing", id);
    else LOGI("[cosmetic] %s %s (%d manager)", on ? "equip" : "unequip", id, hit);
}

/* ------------------------------ item scans ---------------------------------- */
static int32_t sb_pv_actor(void *pv) {
    void *owner = pv ? sb_ocall0(pv, "get_Owner") : nullptr;
    return sb_actor(owner);
}
static void *sb_item_go_from_pv(void *pv) { return pv ? sb_ocall0(pv, "get_gameObject") : nullptr; }
static bool sb_local_owned_pv(void *pv) {
    int32_t me = sb_local_actor();
    return me >= 0 && sb_pv_actor(pv) == me;
}
static void *sb_nearest_item(Vec3 aim, float max_dist, bool need_rb) {
    if (!g_sb.k_pv) return nullptr;
    void *arr = sb_find_all_klass(g_sb.k_pv);
    int n = sb_len(arr);
    if (n > 128) n = 128;
    void **d = sb_data(arr);
    void *best = nullptr;
    float best_d = max_dist;
    for (int i = 0; i < n; i++) {
        void *pv = d ? d[i] : nullptr;
        if (!pv || !sb_local_owned_pv(pv)) continue;
        void *go = sb_item_go_from_pv(pv);
        if (!go) continue;
        char nm[96];
        sb_str(sb_ocall0(go, "get_name"), nm, sizeof(nm));
        if (!sb_name_is_prefab(nm)) continue;
        if (need_rb && !sb_go_comp(go, g_sb.k_rb)) continue;
        void *tr = sb_obj_tr(go);
        if (!tr) continue;
        float dist = v3_len(v3_sub(tr_get_pos(tr), aim));
        if (dist < best_d) { best_d = dist; best = go; }
    }
    return best;
}

/* ------------------------------ UI helpers ---------------------------------- */
static int sb_fire(int id) {
    if (id < 0 || id >= M_COUNT || !g_mods[id].enabled) return 0;
    g_mods[id].enabled = false;
    g_mods[id].was = false;
    return 1;
}
static int sb_edge(int id) {
    if (id < 0 || id >= M_COUNT) return 0;
    bool e = g_mods[id].enabled;
    if (e == g_mods[id].was) return 0;
    g_mods[id].was = e;
    return e ? 1 : -1;
}

/* ------------------------------ setup --------------------------------------- */
static void sb_install_antikick(void);
static void sb_update_sel_label(void) {
    int i = g_sb.prefab_idx;
    if (i < 0) i = 0;
    if (i >= g_sb_prefab_count) i = g_sb_prefab_count - 1;
    g_sb.prefab_idx = i;
    snprintf(g_sb_sel_label, sizeof(g_sb_sel_label), "%s  (%d/%d)", g_sb_prefabs[i], i + 1, g_sb_prefab_count);
}

static bool sb_ensure(void) {
    long long now = mono_ns();
    if (g_sb.ready) {
        if (!g_sb.antikick_installed) sb_install_antikick();
        return true;
    }
    if (now - g_sb.last_try < 500000000LL) return false;
    g_sb.last_try = now;
    if (!g_sb.rng) g_sb.rng = (uint32_t)now | 1u;

    g_sb.k_player = sb_cls("GorillaLocomotion", "Player");
    g_sb.k_pn = sb_cls("Photon.Pun", "PhotonNetwork");
    g_sb.k_pv = sb_cls("Photon.Pun", "PhotonView");
    g_sb.k_np = sb_cls("", "NetworkPlayer");
    g_sb.k_nps = sb_cls("", "NetworkPlayerSpawner");
    g_sb.k_rb = sb_cls("UnityEngine", "Rigidbody");
    g_sb.k_collider = sb_cls("UnityEngine", "Collider");
    g_sb.k_behaviour = sb_cls("UnityEngine", "Behaviour");
    g_sb.k_component = sb_cls("UnityEngine", "Component");
    g_sb.k_cosmgr = sb_cls("ScaryBaboon.Features2_0.Cosmetics", "CosmeticManager");
    g_sb.k_punsync = sb_cls("ScaryBaboon.Features2_0.Cosmetics", "PunCosmeticSync");
    g_sb.k_monster = sb_cls("ScaryBaboon.Player", "BaboonMonsterPlayerController");
    g_sb.k_hammer = sb_cls("ScaryBaboon.Features2_0.Cosmetics.Behaviours", "ThunderHammerBehaviour");
    g_sb.k_voicemod = sb_cls("ScaryBaboon.GameModes.MonsterPlayer", "VoiceModifier");
    g_sb.k_voicetype = sb_cls("ScaryBaboon.GameModes.MonsterPlayer", "BaboonPlayerVoiceType");

    if (g_sb.k_pn) {
        g_sb.m_pn_local = meth(g_sb.k_pn, "get_LocalPlayer", 0);
        g_sb.m_pn_inroom = meth(g_sb.k_pn, "get_InRoom", 0);
        g_sb.m_pn_ismaster = meth(g_sb.k_pn, "get_IsMasterClient", 0);
        g_sb.m_pn_setmaster = meth(g_sb.k_pn, "SetMasterClient", 1);
        g_sb.m_pn_inst = meth(g_sb.k_pn, "Instantiate", 5);
        g_sb.m_pn_sendall = meth(g_sb.k_pn, "SendAllOutgoingCommands", 0);
        g_sb.m_pn_destroyobjs = meth(g_sb.k_pn, "DestroyPlayerObjects", 1);
        g_sb.m_pn_leave = meth(g_sb.k_pn, "LeaveRoom", 1);
        g_sb.m_pn_destroy = meth(g_sb.k_pn, "Destroy", 1);
        g_sb.m_pn_others = meth(g_sb.k_pn, "get_PlayerListOthers", 0);
        g_sb.m_pn_setnick = meth(g_sb.k_pn, "set_NickName", 1);
    }
    if (k_go) {
        g_sb.m_go_createprim = meth(k_go, "CreatePrimitive", 1);
        g_sb.m_go_find = meth(k_go, "Find", 1);
        g_sb.m_go_getcomp = M2.go_getcomp;
        g_sb.m_go_getcomp_parent = meth(k_go, "GetComponentInParent", 1);
        g_sb.m_go_getcomp_child = meth(k_go, "GetComponentInChildren", 1);
    }
    if (k_object) {
        g_sb.m_obj_destroy = meth(k_object, "Destroy", 1);
    }
    if (g_sb.k_player) {
        g_sb.m_player_inst = meth(g_sb.k_player, "get_Instance", 0);
        g_sb.f_player_maxjump = fld(g_sb.k_player, "maxJumpSpeed");
        g_sb.f_player_head = fld(g_sb.k_player, "headCollider");
        if (!g_sb.f_player_rb && g_api.class_get_fields && g_api.field_get_type && g_api.type_get_name) {
            void *iter = nullptr;
            void *f;
            while ((f = g_api.class_get_fields(g_sb.k_player, &iter)) != nullptr) {
                const void *ft = g_api.field_get_type(f);
                const char *tn = ft ? g_api.type_get_name(ft) : nullptr;
                bool hit = tn && strstr(tn, "UnityEngine.Rigidbody") != nullptr;
                sb_free_type_name(tn);
                if (hit) { g_sb.f_player_rb = f; break; }
            }
        }
    }
    if (g_sb.k_np) {
        g_sb.f_np_pv = fld(g_sb.k_np, "photonView");
        g_sb.f_np_head = fld(g_sb.k_np, "head");
        g_sb.f_np_root = fld(g_sb.k_np, "root");
        g_sb.f_np_body = fld(g_sb.k_np, "disableBodyObj");
    }
    if (g_sb.k_rb) {
        g_sb.m_rb_setvel = meth(g_sb.k_rb, "set_velocity", 1);
        g_sb.m_rb_getvel = meth(g_sb.k_rb, "get_velocity", 0);
        g_sb.m_rb_grav = meth(g_sb.k_rb, "set_useGravity", 1);
        g_sb.m_rb_kine = meth(g_sb.k_rb, "set_isKinematic", 1);
        g_sb.m_rb_setang = meth(g_sb.k_rb, "set_angularVelocity", 1);
    }
    if (g_sb.k_collider) {
        g_sb.m_col_seten = meth(g_sb.k_collider, "set_enabled", 1);
        g_sb.m_col_istrig = meth(g_sb.k_collider, "get_isTrigger", 0);
    }
    if (g_sb.k_nps) g_sb.m_nps_setcolor = meth(g_sb.k_nps, "SetColor", 4);

    g_sb.scale = 1.0f;
    g_sb.ready = g_sb.k_player && g_sb.k_pn && g_sb.k_np && g_sb.k_pv && g_sb.m_pn_inst && g_sb.m_player_inst &&
                 g_sb.m_rb_setvel;
    if (g_sb.ready) sb_update_sel_label();
    if (!g_sb.ready_logged || now - g_sb.last_log > 3000000000LL) {
        g_sb.last_log = now;
        LOGI("[+] Scary Baboon mods %s: player=%d pn=%d pv=%d np=%d rb=%d cosmgr=%d punsync=%d monster=%d hammer=%d",
             g_sb.ready ? "ready" : "waiting", !!g_sb.k_player, !!g_sb.k_pn, !!g_sb.k_pv, !!g_sb.k_np,
             !!g_sb.k_rb, !!g_sb.k_cosmgr, !!g_sb.k_punsync, !!g_sb.k_monster, !!g_sb.k_hammer);
        if (g_sb.ready) g_sb.ready_logged = true;
    }
    return g_sb.ready;
}

/* ------------------------------ antikick hook ------------------------------- */
typedef void (*SbReqKickFn)(void *self, int32_t actor, const void *method);
static SbReqKickFn g_reqkick_orig = nullptr;
static void sb_hook_reqkick(void *self, int32_t actor, const void *method) {
    if (g_mods[M_MISC_ANTIKICK].enabled) {
        int32_t me = sb_local_actor();
        if (me >= 0 && actor == me) return;
    }
    if (g_reqkick_orig) g_reqkick_orig(self, actor, method);
}
static void sb_install_antikick(void) {
    if (g_sb.antikick_installed) return;
    if (!g_sb.k_punsync) return;
    /* Fail closed: install once, right after the first real world tick. */
    const void *m = meth(g_sb.k_punsync, "RequestKickActor", 1);
    if (!m) { g_sb.antikick_installed = true; LOGW("[antikick] RequestKickActor missing"); return; }
    const void *cur = *(const void *const *)m; /* MethodInfo.methodPointer */
    if (!cur) return;
    if (cur == (const void *)&sb_hook_reqkick) { g_sb.antikick_installed = true; return; }
    long ps = sysconf(_SC_PAGESIZE);
    if (ps <= 0) ps = 4096;
    uintptr_t page = (uintptr_t)m & ~(uintptr_t)(ps - 1);
    if (mprotect((void *)page, (size_t)ps, PROT_READ | PROT_WRITE) != 0) {
        LOGW("[antikick] mprotect failed: %s", strerror(errno));
        g_sb.antikick_installed = true;
        return;
    }
    g_reqkick_orig = (SbReqKickFn)(uintptr_t)cur;
    *(const void **)m = (const void *)&sb_hook_reqkick;
    __builtin___clear_cache((char *)m, (char *)m + sizeof(void *));
    /* Keep the MethodInfo page writable: IL2CPP may write other MethodInfos on it. */
    g_sb.antikick_installed = true;
    LOGI("[+] Antikick hook installed on PunCosmeticSync.RequestKickActor");
}

/* ------------------------------ movement ------------------------------------ */
static void sb_noclip_apply(bool enable) {
    if (!g_sb.k_collider || !g_sb.m_col_seten || !g_sb.m_col_istrig) return;
    void *arr = sb_find_all_klass(g_sb.k_collider);
    int n = sb_len(arr);
    if (n > 2048) n = 2048;
    void **d = sb_data(arr);
    int touched = 0;
    for (int i = 0; i < n; i++) {
        void *col = d ? d[i] : nullptr;
        if (!col) continue;
        if (r_bool(invoke0(g_sb.m_col_istrig, col))) continue;
        void *go = sb_ocall0(col, "get_gameObject");
        if (go && sb_go_comp(go, g_sb.k_pv)) continue;
        bool b = enable;
        invoke1(g_sb.m_col_seten, col, &b);
        touched++;
    }
    if (enable) {
        void *rb = sb_player_rb();
        sb_rb_vel(rb, v3(0, 0, 0));
    }
    LOGI("[mod] No Clip: %s (%d colliders)", enable ? "restored" : "disabled", touched);
}

static void sb_platforms_tick(Vec3 lpos, Quat lrot, Vec3 rpos, Quat rrot) {
    if (!g_sb.m_go_createprim) return;
    bool lg = ovr_btn(0x4000, 1);
    bool rg = sb_rgrip();
    if (lg && !g_sb.plat_l) {
        int32_t cube = 3;
        void *go = invoke1(g_sb.m_go_createprim, nullptr, &cube);
        void *tr = go ? sb_tr_from_go(go) : nullptr;
        if (tr) {
            Vec3 off = quat_rotate(lrot, v3(0.01f, -0.035f, 0.0f));
            tr_set_pos(tr, v3_add(lpos, off));
            tr_set_rot(tr, lrot);
            tr_set_scale(tr, v3(0.025f, 0.25f, 0.3f));
            g_sb.plat_l = go;
        }
    } else if (!lg && g_sb.plat_l) {
        sb_destroy(g_sb.plat_l);
        g_sb.plat_l = nullptr;
    }
    if (rg && !g_sb.plat_r) {
        int32_t cube = 3;
        void *go = invoke1(g_sb.m_go_createprim, nullptr, &cube);
        void *tr = go ? sb_tr_from_go(go) : nullptr;
        if (tr) {
            Vec3 off = quat_rotate(rrot, v3(0.0f, -0.035f, 0.0f));
            tr_set_pos(tr, v3_add(rpos, off));
            tr_set_rot(tr, rrot);
            tr_set_scale(tr, v3(0.025f, 0.25f, 0.3f));
            g_sb.plat_r = go;
        }
    } else if (!rg && g_sb.plat_r) {
        sb_destroy(g_sb.plat_r);
        g_sb.plat_r = nullptr;
    }
}

static void sb_tp_to(Vec3 dest) {
    void *pl = sb_player();
    if (!pl) { LOGW("[mod] TP: Player missing"); return; }
    void *rb = sb_player_rb_from(pl);
    sb_rb_vel(rb, v3(0, 0, 0));
    void *go = sb_ocall0(pl, "get_gameObject");
    void *tr = go ? sb_tr_from_go(go) : nullptr;
    if (tr) tr_set_pos(tr, dest);
    void *hc = sb_player_head_obj(pl);
    void *htr = hc ? sb_obj_tr(hc) : nullptr;
    if (htr) tr_set_pos(htr, v3(dest.x, dest.y + 0.5f, dest.z));
}

static void sb_movement_tick(float dt, Vec3 lpos, Quat lrot, Vec3 rpos, Quat rrot) {
    void *player = sb_player();
    void *rb = sb_player_rb_from(player);
    if (player && player != g_sb.pl_base_for) {
        g_sb.pl_base_for = player;
        g_sb.pl_base_ok = false;
        g_sb.grav_saved = false;
    }
    if (player && !g_sb.pl_base_ok && g_sb.f_player_maxjump && g_api.field_get_value) {
        g_sb.base_maxjump = 0.f;
        g_api.field_get_value(player, g_sb.f_player_maxjump, &g_sb.base_maxjump);
        g_sb.pl_base_ok = g_sb.base_maxjump > 0.f;
    }

    /* Fly [B] */
    if (g_mods[M_MOVE_FLY].enabled && rb && sb_b_held()) {
        float spd = g_mods[M_MOVE_FLYSPD].value;
        if (spd < 1.f) spd = 1.f;
        sb_rb_vel(rb, v3_mul(sb_hand_fwd(rrot), spd));
    }

    /* Platforms [G] */
    if (g_mods[M_MOVE_PLATFORMS].enabled) sb_platforms_tick(lpos, lrot, rpos, rrot);
    else {
        if (g_sb.plat_l) { sb_destroy(g_sb.plat_l); g_sb.plat_l = nullptr; }
        if (g_sb.plat_r) { sb_destroy(g_sb.plat_r); g_sb.plat_r = nullptr; }
    }

    /* No Clip: hold right trigger to drop world colliders */
    static bool noclip_off = false;
    if (g_mods[M_MOVE_NOCLIP].enabled) {
        bool want = !sb_rt_held();
        if (want != noclip_off) { noclip_off = want; sb_noclip_apply(want); }
    } else if (noclip_off) {
        noclip_off = false;
        sb_noclip_apply(true);
    }

    /* Super Jump */
    if (g_mods[M_MOVE_JUMP].enabled && sb_rt_pressed() && rb) sb_rb_vel(rb, v3(0.f, 35.f, 0.f));

    /* Low Gravity */
    if (g_mods[M_MOVE_LOWGRAV].enabled) {
        if (rb) {
            if (!g_sb.grav_saved) { g_sb.grav_saved = true; sb_rb_gravity(rb, false); }
            Vec3 vel = sb_rb_getvel(rb);
            float ny = vel.y - 0.05f;
            if (ny < -2.0f) ny = -2.0f;
            sb_rb_vel(rb, v3(vel.x, ny, vel.z));
        }
    } else if (g_sb.grav_saved) {
        if (rb) sb_rb_gravity(rb, true);
        g_sb.grav_saved = false;
    }

    /* TP to Gun */
    if ((g_mods[M_MOVE_TPGUN].enabled || g_mods[M_USER_TPGUN].enabled) && sb_rgrip() && sb_rt_pressed())
        sb_tp_to(sb_aim_point(rpos, rrot));

    /* Monke Scaler */
    if (g_mods[M_MOVE_SCALER].enabled) {
        if (sb_rt_held()) g_sb.scale = fminf(g_sb.scale + 0.05f, 10.0f);
        else if (sb_lt_held()) g_sb.scale = fmaxf(g_sb.scale - 0.05f, 0.1f);
        if (player) sb_set_scale_fields(player, g_sb.scale);
    } else if (g_sb.scale != 1.0f) {
        g_sb.scale = 1.0f;
        if (player) sb_set_scale_fields(player, 1.0f);
    }

    /* Speed Boost */
    int eb = sb_edge(M_MOVE_SPEED);
    if (eb != 0 && player && g_sb.f_player_maxjump && g_api.field_set_value) {
        float v = eb > 0 ? 29.5f : (g_sb.pl_base_ok ? g_sb.base_maxjump : 9.5f);
        g_api.field_set_value(player, g_sb.f_player_maxjump, &v);
    }

    /* Ghost Monkey */
    if (g_mods[M_MOVE_GHOST].enabled && sb_b_pressed()) {
        long long now = mono_ns();
        if (g_sb.next_ghost == 0 || now >= g_sb.next_ghost) {
            g_sb.next_ghost = now + 500000000LL;
            void *lnp = sb_local_np();
            if (lnp && g_sb.k_behaviour) {
                g_sb.ghost = !g_sb.ghost;
                bool en = !g_sb.ghost;
                const void *m = meth(g_sb.k_behaviour, "set_enabled", 1);
                if (m) invoke1(m, lnp, &en);
                LOGI("[mod] Ghost Monkey: %s", g_sb.ghost ? "ghost" : "visible");
            }
        }
    }
}

/* ------------------------------ misc ---------------------------------------- */
static void sb_misc_tick(long long now, Vec3 rpos, Quat rrot) {
    /* Open Staff */
    if (sb_fire(M_MISC_OPENSTAFF)) {
        if (g_sb.m_go_find && g_api.string_new) {
            void *go = invoke1(g_sb.m_go_find, nullptr, g_api.string_new("Mod"));
            if (go) { sb_destroy(go); LOGI("[mod] Open Staff: Mod object destroyed"); }
            else LOGW("[mod] Open Staff: Mod object not found");
        }
    }
    /* J0kerModZ Name */
    if (sb_fire(M_MISC_J0KERNAME)) {
        sb_set_nick("<size=100><sprite=12>J0kerModZ<sprite=12>");
        LOGI("[mod] J0kerModZ Name sent");
    }
    /* RGB */
    bool rgb_on = g_mods[M_MISC_RGB].enabled || g_mods[M_USER_RGB].enabled;
    if (rgb_on && g_sb.m_nps_setcolor) {
        g_sb.hue = (g_sb.hue + 3) % 360;
        float h = (float)g_sb.hue / 60.0f;
        float x = 1.0f - fabsf(fmodf(h, 2.0f) - 1.0f);
        float r = 1.f, g = 1.f, b = 1.f;
        if (h < 1.f) { r = 1; g = x; b = 0; }
        else if (h < 2.f) { r = x; g = 1; b = 0; }
        else if (h < 3.f) { r = 0; g = 1; b = x; }
        else if (h < 4.f) { r = 0; g = x; b = 1; }
        else if (h < 5.f) { r = x; g = 0; b = 1; }
        else { r = 1; g = 0; b = x; }
        float a = 1.0f;
        void *args[4] = {&r, &g, &b, &a};
        invoke_m(g_sb.m_nps_setcolor, nullptr, args);
    }
    /* J0ker Pink */
    if (sb_fire(M_MISC_PINK) && g_sb.m_nps_setcolor) {
        float r = -9990.f, g = 0.f, b = 0.f, a = 0.f;
        void *args[4] = {&r, &g, &b, &a};
        invoke_m(g_sb.m_nps_setcolor, nullptr, args);
        LOGI("[mod] J0ker Pink sent");
    }
    /* Freeze Item Gun */
    if (g_mods[M_MISC_FREEZEITEMS].enabled && sb_rgrip() && sb_rt_pressed()) {
        Vec3 aim = sb_aim_point(rpos, rrot);
        void *go = sb_nearest_item(aim, 3.0f, false);
        if (go) {
            void *rb2 = sb_go_comp(go, g_sb.k_rb);
            if (rb2) {
                sb_rb_kinematic(rb2, true);
                sb_rb_vel(rb2, v3(0, 0, 0));
                sb_rb_angvel(rb2, v3(0, 0, 0));
                LOGI("[mod] Freeze Item Gun: item frozen");
            }
        }
    }
    /* Custom Name */
    if (sb_fire(M_MISC_CUSTOMNAME)) {
        static const char *const names[5] = {
            "<color=red>\xE2\x98\xA0 HACKER \xE2\x98\xA0</color>",
            "<color=cyan>\xF0\x9F\x91\x91 GOD \xF0\x9F\x91\x91</color>",
            "<color=#FF00FF>\xE2\x9C\xA8 MOD \xE2\x9C\xA8</color>",
            "<color=yellow>\xE2\x9A\xA1 ZEUS \xE2\x9A\xA1</color>",
            "<color=#00FF00>\xF0\x9F\x8C\x80 GHOST \xF0\x9F\x8C\x80</color>",
        };
        int pick = (int)(sb_rand01() * 5.0f) % 5;
        sb_set_nick(names[pick]);
        LOGI("[mod] Custom Name sent: %s", names[pick]);
    }
}

/* ------------------------------ OP / prefab guns ---------------------------- */
static void sb_prefab_gun_tick(const char *prefab, long long now, Vec3 rpos, Quat rrot, long long cooldown) {
    if (!sb_rgrip() || !sb_rt_held()) return;
    if (now - g_sb.next_gun < cooldown) return;
    g_sb.next_gun = now;
    sb_spawn(prefab, sb_aim_point(rpos, rrot), q_ident());
}
static void sb_op_tick(long long now, Vec3 rpos, Quat rrot) {
    /* Lightning Hands: one live Lightning at the right hand while RT is held;
     * it is re-placed every 0.5 s and destroyed when RT is released or the row is off. */
    if (g_mods[M_OP_LIGHTNING].enabled && sb_rt_held() && now >= g_sb.next_light) {
        g_sb.next_light = now + 500000000LL;
        if (g_sb.light_obj) sb_destroy(g_sb.light_obj);
        g_sb.light_obj = sb_spawn("Lighting", v3_add(rpos, v3(0.f, 0.2f, 0.f)), q_ident());
    }
    if (g_sb.light_obj && (!g_mods[M_OP_LIGHTNING].enabled || !sb_rt_held())) {
        sb_destroy(g_sb.light_obj);
        g_sb.light_obj = nullptr;
    }
    /* Rig Spam (B): each spawned rig clone is destroyed after 150 ms so clones
     * do not pile up in the room. */
    if (g_sb.rig_obj && now >= g_sb.rig_destroy_at) {
        sb_destroy(g_sb.rig_obj);
        g_sb.rig_obj = nullptr;
    }
    if (g_mods[M_OP_RIGSPAM].enabled && sb_b_held() && now >= g_sb.next_rig) {
        g_sb.next_rig = now + 100000000LL;
        g_sb.rig_obj = sb_spawn("BaboonNetworkPlayer_SquidGame", g_cam_pos, q_ident());
        g_sb.rig_destroy_at = now + 150000000LL;
    }
    /* Ragdoll Explode Gun: 15 ragdolls per press */
    if (g_mods[M_OP_RAGDOLLEXPLODE].enabled && sb_rgrip() && sb_rt_pressed()) {
        Vec3 aim = sb_aim_point(rpos, rrot);
        for (int i = 0; i < 15; i++) sb_inst("RagdollV2", aim, q_ident());
        sb_send_all();
    }
    /* Fake Lag All */
    if (g_mods[M_OP_FAKELAG].enabled && now >= g_sb.next_fake) {
        g_sb.next_fake = now + 50000000LL;
        for (int i = 0; i < 20; i++) {
            void *o = sb_inst("ShotgunCommon", v3(0.f, -9999.f, 0.f), q_ident());
            sb_destroy(o);
        }
        sb_send_all();
    }
    /* Spam Name */
    if (g_mods[M_OP_SPAMNAME].enabled && now >= g_sb.next_spamname) {
        g_sb.next_spamname = now + 500000000LL;
        static const char *const glitch[15] = {"\xE2\x96\x93", "\xE2\x96\x92", "\xE2\x96\x91", "\xE2\x96\x88", "\xE2\x96\x84",
                                              "\xE2\x96\x8C", "\xE2\x96\x90", "\xE2\x96\x80", "\xE2\x96\xA0", "\xE2\x96\xA1",
                                              "\xE2\x96\xAA", "\xE2\x96\xAB", "\xE2\x97\x98", "\xE2\x97\x99", "\xE2\x97\xA6"};
        char name[160];
        char rnd[64];
        rnd[0] = 0;
        for (int i = 0; i < 12; i++) strncat(rnd, glitch[(int)(sb_rand01() * 15.0f) % 15], sizeof(rnd) - strlen(rnd) - 1);
        snprintf(name, sizeof(name), "<color=#%06x>%s</color>", (unsigned)(sb_rand01() * 0xFFFFFFu) & 0xFFFFFFu, rnd);
        sb_set_nick(name);
    }
    /* Big Head */
    int ebh = sb_edge(M_OP_BIGHEAD);
    if (ebh != 0) {
        void *pl = sb_player();
        void *hc = sb_player_head_obj(pl);
        void *tr = hc ? sb_obj_tr(hc) : nullptr;
        if (tr) tr_set_scale(tr, ebh > 0 ? v3(1.5f, 1.5f, 1.5f) : v3(1.f, 1.f, 1.f));
        LOGI("[mod] Big Head: %s", ebh > 0 ? "on" : "off");
    }
    /* Auto Leave */
    if (g_mods[M_OP_AUTOLEAVE].enabled && g_sb.m_pn_leave && now >= g_sb.next_autoleave) {
        g_sb.next_autoleave = now + 10000000000LL;
        bool b = true;
        invoke1(g_sb.m_pn_leave, nullptr, &b);
        LOGI("[mod] Auto Leave sent");
    }
    /* Destroy All */
    if (sb_fire(M_OP_DESTROYALL)) sb_destroy_all_others();
}

/* ------------------------------ VFX ----------------------------------------- */
static void sb_vfx_tick(long long now, Vec3 rpos, Quat rrot) {
    bool rt = sb_rt_held();
    if (g_mods[M_VFX_RPGPROJ].enabled && sb_rt_pressed())
        sb_spawn("Bullet 3", rpos, rrot);
    if (g_mods[M_VFX_RPGSPAM].enabled && rt && now >= g_sb.next_rpg) {
        g_sb.next_rpg = now + 50000000LL;
        sb_spawn("Bullet 3", rpos, rrot);
    }
    if (g_mods[M_VFX_RPG1000].enabled && rt && now >= g_sb.next_rpg1000) {
        g_sb.next_rpg1000 = now + 10000000LL;
        sb_spawn("Bullet 3", rpos, rrot);
    }
    if (g_mods[M_VFX_FLARE].enabled && rt && now >= g_sb.next_flare) {
        g_sb.next_flare = now + 100000000LL;
        sb_spawn("Flare", rpos, rrot);
    }
    /* Smite Gun: gun that calls lightning down on the aim point */
    if (g_mods[M_VFX_SMITEGUN].enabled && sb_rgrip() && rt && now >= g_sb.next_gun) {
        g_sb.next_gun = now + 250000000LL;
        Quat q = {0.707f, 0.707f, 0.0f, 0.0f};
        sb_spawn("Lighting", v3_add(sb_aim_point(rpos, rrot), v3(2.f, 3.f, 0.f)), q);
    }
    if (sb_fire(M_VFX_PUSHALLSS)) sb_spawn("RestartGuns", rpos, q_ident());
    if (sb_fire(M_VFX_NUKEALARM)) sb_spawn("Storm4", rpos, q_ident());
    if (sb_fire(M_VFX_SMITEALL)) sb_smite_all();
}

/* ------------------------------ monsters / spawner -------------------------- */
static void sb_monster_tick(long long now, Vec3 rpos, Quat rrot) {
    if (!g_mods[M_MON_SPAWNALL].enabled || !sb_rt_held()) return;
    if (now < g_sb.next_mon) return;
    g_sb.next_mon = now + 150000000LL;
    static const char *const mons[7] = {"monsters/BigLarry", "monsters/MeatMan", "monsters/MeatManFast", "monsters/White",
                                        "monsters/BlackGooGoo", "monsters/Fred", "BabooBlue"};
    for (int i = 0; i < 7; i++) sb_inst(mons[i], rpos, rrot);
    sb_send_all();
}
static void sb_despawn_due(void) {
    if (!g_sb.despawn_pending) return;
    if (mono_ns() < g_sb.next_despawn) return;
    g_sb.despawn_pending = false;
    sb_claim_master();
    void *arr = sb_find_all_klass(g_sb.k_pv);
    int n = sb_len(arr);
    if (n > 256) n = 256;
    void **d = sb_data(arr);
    int gone = 0;
    for (int i = 0; i < n; i++) {
        void *pv = d ? d[i] : nullptr;
        void *go = sb_item_go_from_pv(pv);
        if (!go) continue;
        char nm[96];
        sb_str(sb_ocall0(go, "get_name"), nm, sizeof(nm));
        if (!sb_name_is_prefab(nm)) continue;
        /* PhotonNetwork.Destroy removes the object for every client too. */
        if (g_sb.m_pn_destroy) invoke1(g_sb.m_pn_destroy, nullptr, go);
        else sb_destroy(go);
        gone++;
    }
    sb_send_all();
    LOGI("[mod] Despawn All: %d object(s)", gone);
}
static void sb_spawner_tick(long long now, Vec3 rpos, Quat rrot) {
    sb_despawn_due();
    if (sb_fire(M_SPAWN_PREV)) {
        g_sb.prefab_idx = (g_sb.prefab_idx - 1 + g_sb_prefab_count) % g_sb_prefab_count;
        sb_update_sel_label();
        LOGI("[mod] Spawner selection: %s", g_sb_prefabs[g_sb.prefab_idx]);
    }
    if (sb_fire(M_SPAWN_NEXT)) {
        g_sb.prefab_idx = (g_sb.prefab_idx + 1) % g_sb_prefab_count;
        sb_update_sel_label();
        LOGI("[mod] Spawner selection: %s", g_sb_prefabs[g_sb.prefab_idx]);
    }
    if (sb_fire(M_SPAWN_DESPAWN)) {
        g_sb.despawn_pending = true;
        g_sb.next_despawn = now + 1500000000LL;
        LOGI("[mod] Despawn All armed (1.5 s)");
    }
    const char *sel = g_sb_prefabs[g_sb.prefab_idx];
    if (g_mods[M_SPAWN_GUN].enabled && sb_rgrip() && sb_rt_held() && now >= g_sb.next_spawn) {
        g_sb.next_spawn = now + 50000000LL;
        sb_spawn(sel, sb_aim_point(rpos, rrot), q_ident());
    }
    if (g_mods[M_SPAWN_HAND].enabled && sb_rt_held() && now >= g_sb.next_spawn) {
        g_sb.next_spawn = now + 50000000LL;
        sb_spawn(sel, rpos, q_ident());
    }
}

/* ------------------------------ player guns / physics ----------------------- */
static void sb_player_tick(long long now, Vec3 rpos, Quat rrot) {
    if (g_mods[M_PLR_KICKGUN].enabled && sb_rgrip() && sb_rt_pressed()) {
        void *np = sb_np_nearest_aim(rpos, rrot, 3.0f);
        if (np) sb_kick_target(np);
        else LOGW("[mod] Kick Gun: no target");
    }
    if (g_mods[M_PLR_FLINGGUN].enabled && sb_rgrip() && sb_rt_pressed()) {
        void *np = sb_np_nearest_aim(rpos, rrot, 3.0f);
        if (np) {
            Vec3 p = sb_np_pos(np);
            Vec3 dir = v3_sub(p, rpos);
            float len = v3_len(dir);
            if (len > 0.05f) sb_rb_vel(sb_np_rb(np), v3_mul(v3_mul(dir, 1.0f / len), 40.0f));
            LOGI("[mod] Fling Gun: flung target");
        } else LOGW("[mod] Fling Gun: no target");
    }
    if (g_mods[M_PLR_TELEKINESIS].enabled && sb_rgrip()) {
        if (sb_rt_held()) {
            if (!g_sb.tk_obj) {
                Vec3 aim = sb_aim_point(rpos, rrot);
                void *go = sb_nearest_item(aim, 2.5f, true);
                if (go) {
                    g_sb.tk_obj = go;
                    sb_rb_kinematic(sb_go_comp(go, g_sb.k_rb), true);
                    sb_rb_vel(sb_go_comp(go, g_sb.k_rb), v3(0, 0, 0));
                    LOGI("[mod] Telekinesis: locked item");
                }
            } else {
                void *tr = sb_obj_tr(g_sb.tk_obj);
                if (tr) tr_set_pos(tr, sb_aim_point(rpos, rrot));
            }
        } else if (g_sb.tk_obj) {
            void *rb = sb_go_comp(g_sb.tk_obj, g_sb.k_rb);
            if (rb) { sb_rb_vel(rb, v3(0, 0, 0)); sb_rb_kinematic(rb, false); }
            g_sb.tk_obj = nullptr;
        }
    } else if (g_sb.tk_obj) {
        void *rb = sb_go_comp(g_sb.tk_obj, g_sb.k_rb);
        if (rb) { sb_rb_vel(rb, v3(0, 0, 0)); sb_rb_kinematic(rb, false); }
        g_sb.tk_obj = nullptr;
    }
    (void)now;
}

static void sb_physics_tick(long long now) {
    if (g_mods[M_PHYS_ORBIT].enabled) {
        if (now >= g_sb.next_orbit_scan) {
            g_sb.next_orbit_scan = now + 2000000000LL;
            g_sb.orbit_n = 0;
            void *arr = sb_find_all_klass(g_sb.k_pv);
            int n = sb_len(arr);
            if (n > 256) n = 256;
            void **d = sb_data(arr);
            int32_t me = sb_local_actor();
            for (int i = 0; i < n && g_sb.orbit_n < SB_MAX_ITEMS; i++) {
                void *pv = d ? d[i] : nullptr;
                if (!pv || me < 0 || sb_pv_actor(pv) != me) continue;
                void *go = sb_item_go_from_pv(pv);
                if (!go) continue;
                char nm[96];
                sb_str(sb_ocall0(go, "get_name"), nm, sizeof(nm));
                if (!sb_name_is_prefab(nm)) continue;
                void *rb = sb_go_comp(go, g_sb.k_rb);
                if (!rb) continue;
                sb_rb_kinematic(rb, true);
                g_sb.orbit[g_sb.orbit_n] = go;
                g_sb.orbit_kine[g_sb.orbit_n] = true;
                g_sb.orbit_n++;
            }
            LOGI("[mod] Orbit Items: %d item(s) locked", g_sb.orbit_n);
        }
        if (g_sb.orbit_n > 0) {
            g_sb.orbit_angle = fmodf(g_sb.orbit_angle + 3.0f, 360.0f);
            float radius = g_mods[M_PHYS_RADIUS].value;
            if (radius < 0.5f) radius = 0.5f;
            float step = 360.0f / (float)g_sb.orbit_n;
            for (int i = 0; i < g_sb.orbit_n; i++) {
                void *tr = sb_obj_tr(g_sb.orbit[i]);
                if (!tr) continue;
                float a = (g_sb.orbit_angle + (float)i * step) * 0.017453292f;
                tr_set_pos(tr, v3(g_cam_pos.x + cosf(a) * radius, g_cam_pos.y, g_cam_pos.z + sinf(a) * radius));
            }
        }
    } else if (g_sb.orbit_n > 0) {
        for (int i = 0; i < g_sb.orbit_n; i++) {
            void *rb = g_sb.orbit[i] ? sb_go_comp(g_sb.orbit[i], g_sb.k_rb) : nullptr;
            if (rb) sb_rb_kinematic(rb, false);
        }
        g_sb.orbit_n = 0;
    }
}
static void sb_pull_items(Vec3 rpos, Quat rrot) {
    Vec3 aim = sb_aim_point(rpos, rrot);
    sb_claim_master();
    void *arr = sb_find_all_klass(g_sb.k_pv);
    int n = sb_len(arr);
    if (n > 256) n = 256;
    void **d = sb_data(arr);
    int moved = 0;
    for (int i = 0; i < n; i++) {
        void *pv = d ? d[i] : nullptr;
        void *go = sb_item_go_from_pv(pv);
        if (!go) continue;
        char nm[96];
        sb_str(sb_ocall0(go, "get_name"), nm, sizeof(nm));
        if (!sb_name_is_prefab(nm)) continue;
        void *tr = sb_obj_tr(go);
        if (!tr) continue;
        void *rb = sb_go_comp(go, g_sb.k_rb);
        if (rb) { sb_rb_kinematic(rb, true); sb_rb_vel(rb, v3(0, 0, 0)); }
        tr_set_pos(tr, aim);
        if (rb) sb_rb_kinematic(rb, false);
        moved++;
    }
    LOGI("[mod] Pull Items Here: %d item(s)", moved);
}

/* ------------------------------ room / all / user --------------------------- */
static void sb_room_tick(long long now) {
    if (sb_fire(M_ROOM_SETMASTER)) {
        sb_claim_master();
        sb_send_all();
        LOGI("[mod] Set Master sent");
    }
    if (sb_fire(M_ROOM_BRINGALL)) sb_bring_all();
    if (sb_fire(M_ROOM_LEAVE) && g_sb.m_pn_leave) {
        bool b = true;
        invoke1(g_sb.m_pn_leave, nullptr, &b);
        LOGI("[mod] Leave Room sent");
    }
    if (g_mods[M_ROOM_AUTOMASTER].enabled && now >= g_sb.next_auto) {
        g_sb.next_auto = now + 1000000000LL;
        bool inroom = g_sb.m_pn_inroom ? r_bool(invoke0(g_sb.m_pn_inroom, nullptr)) : false;
        bool ismaster = g_sb.m_pn_ismaster ? r_bool(invoke0(g_sb.m_pn_ismaster, nullptr)) : false;
        if (inroom && !ismaster) { sb_claim_master(); sb_send_all(); LOGI("[mod] Auto Masterclient: claimed"); }
    }
}
static void sb_all_tick(void) {
    if (sb_fire(M_ALL_SMITE)) sb_smite_all();
    if (sb_fire(M_ALL_KICK)) sb_kick_all();
    if (sb_fire(M_ALL_DESTROY)) sb_destroy_all_others();
    if (sb_fire(M_ALL_FLING)) sb_fling_all();
    if (sb_fire(M_ALL_BRING)) sb_bring_all();
    if (sb_fire(M_ALL_MONSTER)) sb_monster_all(true);
    if (sb_fire(M_ALL_UNMONSTER)) sb_monster_all(false);
    if (sb_fire(M_USER_SMITE)) sb_smite_self();
    if (sb_fire(M_USER_KILL)) sb_kill_self();
    if (sb_fire(M_USER_VOICE)) sb_change_voice();
    if (sb_fire(M_USER_MONSTER)) sb_monster_self(true);
    if (sb_fire(M_USER_UNMONSTER)) sb_monster_self(false);
}

/* ------------------------------ table-driven rows --------------------------- */
static void sb_table_tick(long long now, Vec3 rpos, Quat rrot) {
    for (int id = 0; id < M_COUNT; id++) {
        MrMod &m = g_mods[id];
        if (!m.arg) continue;
        if (m.kind == MR_TOGGLE) {
            /* Generic prefab gun (Weapons, OP, VFX, Spawner, Audio, All, User). */
            if (!m.enabled) continue;
            if (id == M_AUD_LOUDFEIN) {
                if (sb_rgrip() && sb_rt_held() && now >= g_sb.next_gun) {
                    g_sb.next_gun = now + 500000000LL;
                    Vec3 aim = sb_aim_point(rpos, rrot);
                    for (int k = 0; k < 1000; k++) sb_inst(m.arg, aim, q_ident());
                    sb_send_all();
                }
            } else {
                sb_prefab_gun_tick(m.arg, now, rpos, rrot, 120000000LL);
            }
        } else if (m.kind == MR_ONESHOT) {
            if (!sb_fire(id)) continue;
            if (strcmp(m.cat, "Cosmetics") == 0) {
                bool on = strncmp(m.name, "ENABLE ", 7) == 0;
                sb_set_cosmetic(m.arg, on);
            } else {
                /* Audio one-shots: spawn the sound prefab at the right hand. */
                sb_spawn(m.arg, rpos, q_ident());
            }
        }
    }
}

/* ---------------------------------- engine ---------------------------------- */
static void sb_mods_tick(float dt, Vec3 lpos, Quat lrot, Vec3 rpos, Quat rrot) {
    (void)dt;
    if (!g_api_ready || !sb_ensure()) return;
    long long now = mono_ns();

    sb_movement_tick(dt, lpos, lrot, rpos, rrot);
    sb_misc_tick(now, rpos, rrot);
    sb_op_tick(now, rpos, rrot);
    sb_vfx_tick(now, rpos, rrot);
    sb_monster_tick(now, rpos, rrot);
    sb_spawner_tick(now, rpos, rrot);
    sb_player_tick(now, rpos, rrot);
    sb_table_tick(now, rpos, rrot);
    if (g_mods[M_PHYS_PULL].enabled && sb_rgrip() && sb_rt_pressed()) sb_pull_items(rpos, rrot);
    sb_physics_tick(now);
    sb_room_tick(now);
    sb_all_tick();

    g_sb.prev_rt = sb_rt_held();
    g_sb.prev_b = sb_b_held();
}
