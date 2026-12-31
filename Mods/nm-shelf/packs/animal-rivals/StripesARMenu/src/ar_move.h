/* ar_move.h - hand helpers, movement mods (fly, speed, long arms, platforms),
 * rig mods (spin bot, rig spam), invisibility, extend hitboxes, spawn gun. */
#pragma once

/* --------------------------------- helpers ---------------------------------- */
static void *ar_hand_transform(void *pc, bool left) {
    if (!ar_is_alive(pc)) return nullptr;
    static const char *l[] = {"handLeftAnchor", "leftHandAnchor",  "LeftHandAnchor",         "leftHand",
                              "handLeft",        "leftHandTransform", "leftController",      "leftControllerTransform",
                              "leftControllerAnchor"};
    static const char *r[] = {"handRightAnchor", "rightHandAnchor", "RightHandAnchor",       "handRight",
                              "rightHand",        "rightHandTransform", "rightController",   "rightControllerTransform",
                              "rightControllerAnchor", "offhand", "secondaryHand"};
    if (left) {
        for (int i = 0; i < 9; i++) {
            void *v = ar_fget_obj(pc, l[i]);
            if (ar_is_alive(v)) {
                void *tr = ar_tr_of(v);
                if (ar_is_alive(tr)) return tr;
            }
        }
    } else {
        for (int i = 0; i < 11; i++) {
            void *v = ar_fget_obj(pc, r[i]);
            if (ar_is_alive(v)) {
                void *tr = ar_tr_of(v);
                if (ar_is_alive(tr)) return tr;
            }
        }
    }
    return nullptr;
}
static void *ar_cam_of(void *pc) {
    if (ar_is_alive(pc)) {
        void *v = ar_fget_obj(pc, "playerCamera");
        if (ar_is_alive(v)) {
            void *tr = ar_tr_of(v);
            if (ar_is_alive(tr)) return tr;
        }
    }
    if (ar_is_alive(g_cam)) {
        void *tr = ar_tr_of(g_cam);
        if (ar_is_alive(tr)) return tr;
    }
    return nullptr;
}
static bool ar_rb_set_vel(void *rb, Vec3 v) {
    if (!ar_is_alive(rb)) return false;
    void *m = meth(ar_obj_cls(rb), "set_linearVelocity", 1);
    if (m) {
        invoke1(m, rb, &v);
        return true;
    }
    m = meth(ar_obj_cls(rb), "set_velocity", 1);
    if (m) {
        invoke1(m, rb, &v);
        return true;
    }
    return false;
}
static Vec3 ar_rb_pos(void *rb) {
    if (!ar_is_alive(rb)) return v3(0, 0, 0);
    void *m = meth(ar_obj_cls(rb), "get_position", 0);
    return m ? r_vec3(invoke0(m, rb)) : v3(0, 0, 0);
}
static void ar_rb_set_pos(void *rb, Vec3 p) {
    if (!ar_is_alive(rb)) return;
    void *m = meth(ar_obj_cls(rb), "set_position", 1);
    if (m) invoke1(m, rb, &p);
}
static Quat ar_tr_local_rot(void *tr) {
    if (!tr) return q_ident();
    void *m = meth(ar_obj_cls(tr), "get_localRotation", 0);
    return m ? r_quat(invoke0(m, tr)) : q_ident();
}
static void ar_tr_set_local_rot(void *tr, Quat q) {
    if (!tr) return;
    void *m = meth(ar_obj_cls(tr), "set_localRotation", 1);
    if (m) invoke1(m, tr, &q);
}

/* ------------------------------- trigger fly -------------------------------- */
static void ar_trigger_fly_tick(void) {
    bool on = g_mods[M_MOVE_TRIGGER_FLY].enabled;
    if (on && !g_mods[M_MOVE_JOYSTICK_FLY].enabled && !g_menu_open) {
        float lt = ovr_axis1d(0, 1);
        bool ltb = ovr_btn(0x200000, 1);
        if (lt > TRIG_THRESH || ltb) {
            void *pc = ar_pc();
            void *rb = ar_is_alive(pc) ? ar_fget_obj(pc, "Rigidbody") : nullptr;
            if (!ar_is_alive(rb)) return;
            void *hand = ar_hand_transform(pc, true);
            void *src = ar_is_alive(hand) ? hand : ar_cam_of(pc);
            if (!ar_is_alive(src)) return;
            Vec3 f = ar_tr_fwd(src);
            ar_rb_set_vel(rb, v3_mul(f, 40.6f));
        }
    }
    g_ar.prev_trigger = on;
}

/* ------------------------------- joystick fly ------------------------------- */
static void ar_joystick_fly_tick(void) {
    bool on = g_mods[M_MOVE_JOYSTICK_FLY].enabled;
    void *pc = ar_pc();
    void *rb = ar_is_alive(pc) ? ar_fget_obj(pc, "Rigidbody") : nullptr;
    if (!on) {
        if (g_ar.joy_init && ar_is_alive(rb)) {
            void *sg = meth(ar_obj_cls(rb), "set_useGravity", 1);
            if (sg) {
                bool g = g_ar.joy_grav;
                invoke1(sg, rb, &g);
            }
            ar_rb_set_vel(rb, v3(0, 0, 0));
        }
        g_ar.joy_init = false;
        return;
    }
    if (!ar_is_alive(rb)) {
        g_ar.joy_init = false;
        return;
    }
    if (!g_ar.joy_init) {
        void *gg = meth(ar_obj_cls(rb), "get_useGravity", 0);
        g_ar.joy_grav = gg ? r_bool(invoke0(gg, rb)) : true;
        g_ar.joy_init = true;
    }
    void *sg = meth(ar_obj_cls(rb), "set_useGravity", 1);
    if (sg) {
        bool f = false;
        invoke1(sg, rb, &f);
    }
    if (g_menu_open) {
        ar_rb_set_vel(rb, v3(0, 0, 0));
        return;
    }
    void *cam = ar_cam_of(pc);
    if (!ar_is_alive(cam)) return;
    Vec3 fwd = ar_tr_fwd(cam);
    Vec3 fh = v3(fwd.x, 0.f, fwd.z);
    float fl = v3_len(fh);
    fh = fl > 0.001f ? v3_mul(fh, 1.f / fl) : v3(0, 0, 1);
    Vec3 right = v3(fh.z, 0.f, -fh.x);
    Vec2 ls = ovr_axis2d(1, 1); /* left stick */
    Vec2 rs = ovr_axis2d(1, 2); /* right stick */
    const float dz = 0.08f;
    float lx = fabsf(ls.x) > dz ? ls.x : 0.f;
    float ly = fabsf(ls.y) > dz ? ls.y : 0.f;
    float rx = fabsf(rs.x) > dz ? rs.x : 0.f;
    float ry = fabsf(rs.y) > dz ? rs.y : 0.f;
    Vec3 move = v3_add(v3_add(v3_mul(fh, ly), v3_mul(right, lx)), v3(0.f, ry, 0.f));
    float ml = v3_len(move);
    if (ml > 1.f) move = v3_mul(move, 1.f / ml);
    ar_rb_set_vel(rb, v3(0, 0, 0));
    Vec3 pos = ar_rb_pos(rb);
    pos = v3_add(pos, v3_mul(move, 9.0f * g_ar.dt));
    ar_rb_set_pos(rb, pos);
    if (fabsf(rx) > 0.001f) {
        void *rt = ar_tr_of(pc);
        Quat cur = ar_tr_rot(rt);
        Quat yaw = ar_q_euler(0.f, rx * 105.f * g_ar.dt, 0.f);
        ar_tr_set_rot(rt, q_mul(yaw, cur));
    }
}

/* ------------------------------- speed boost -------------------------------- */
static void *ar_gorilla_cls(void) {
    static void *k = nullptr;
    static bool tried = false;
    if (!tried) {
        tried = true;
        k = ar_cls("GorillaMovement");
        if (k) LOGI("[+] GorillaMovement class: %s", g_api.class_get_name ? g_api.class_get_name(k) : "?");
    }
    return k;
}
static void *ar_movement_of(void *pc) {
    if (!ar_is_alive(pc)) return nullptr;
    void *gm = ar_gorilla_cls();
    void *v = ar_fget_obj(pc, "ActiveGorillaPlayer");
    if (ar_is_alive(v) && gm && g_api.class_is_assignable_from && g_api.class_is_assignable_from(gm, ar_obj_cls(v)))
        return v;
    if (g_api.class_get_fields && g_api.field_get_type && g_api.field_get_name) {
        void *iter = nullptr;
        void *f;
        int guard = 0;
        while ((f = g_api.class_get_fields(ar_obj_cls(pc), &iter)) != nullptr && guard++ < 256) {
            if (!ar_type_has(g_api.field_get_type(f), "GorillaMovement")) continue;
            const char *fn = g_api.field_get_name(f);
            if (!fn) continue;
            void *cand = ar_fget_obj(pc, fn);
            if (ar_is_alive(cand)) return cand;
        }
    }
    if (gm) {
        void *c = ar_get_comp(ar_go_of(pc), gm);
        if (ar_is_alive(c)) return c;
    }
    return nullptr;
}
static const char *g_ar_sb_names[6][3] = {
    {"jumpMultiplierLeft", "leftJumpMultiplier", "jumpMultLeft"},
    {"jumpMultiplierRight", "rightJumpMultiplier", "jumpMultRight"},
    {"maxJumpSpeedLeft", "leftMaxJumpSpeed", "maxJumpSpeedLeftHand"},
    {"maxJumpSpeedRight", "rightMaxJumpSpeed", "maxJumpSpeedRightHand"},
    {"velocityChangeThresholdLeft", "leftVelocityChangeThreshold", nullptr},
    {"velocityChangeThresholdRight", "rightVelocityChangeThreshold", nullptr},
};
static const char *ar_move_field_name(void *m, int group) {
    void *cls = ar_obj_cls(m);
    if (!cls) return nullptr;
    for (int i = 0; i < 3; i++) {
        const char *nm = g_ar_sb_names[group][i];
        if (!nm) break;
        if (fld(cls, nm)) return nm;
    }
    return nullptr;
}
static void ar_move_power_changed(void *m) {
    if (!ar_is_alive(m)) return;
    void *im = ar_find_method(ar_obj_cls(m), "InvokeIfMovePowerChanged", 0, nullptr, nullptr, nullptr);
    if (im) {
        invoke0(im, m);
        return;
    }
    im = ar_find_method(ar_obj_cls(m), "InvokeIfMovePowerChanged", 1, nullptr, nullptr, nullptr);
    if (im) {
        bool b = true;
        invoke1(im, m, &b);
    }
}
static void ar_speed_boost_restore(void) {
    if (g_ar.move_init && ar_is_alive(g_ar.move_comp)) {
        void *m = g_ar.move_comp;
        const char *nm;
        nm = ar_move_field_name(m, 0);
        if (nm && g_ar.has_jump_l) ar_fset_num(m, nm, g_ar.base_jump_l);
        nm = ar_move_field_name(m, 1);
        if (nm && g_ar.has_jump_r) ar_fset_num(m, nm, g_ar.base_jump_r);
        nm = ar_move_field_name(m, 2);
        if (nm && g_ar.has_maxjump_l) ar_fset_num(m, nm, g_ar.base_maxjump_l);
        nm = ar_move_field_name(m, 3);
        if (nm && g_ar.has_maxjump_r) ar_fset_num(m, nm, g_ar.base_maxjump_r);
        nm = ar_move_field_name(m, 4);
        if (nm && g_ar.has_vth_l) ar_fset_num(m, nm, g_ar.base_vth_l);
        nm = ar_move_field_name(m, 5);
        if (nm && g_ar.has_vth_r) ar_fset_num(m, nm, g_ar.base_vth_r);
        ar_move_power_changed(m);
    }
    void *pc = ar_pc();
    void *rb = ar_is_alive(pc) ? ar_fget_obj(pc, "Rigidbody") : nullptr;
    if (g_ar.has_vel_cap && ar_is_alive(rb)) {
        void *sm = meth(ar_obj_cls(rb), "set_maxLinearVelocity", 1);
        if (sm) {
            float c = g_ar.orig_vel_cap;
            invoke1(sm, rb, &c);
        }
    }
    g_ar.has_vel_cap = false;
    g_ar.move_init = false;
    g_ar.move_comp = nullptr;
}
static void ar_speed_boost_tick(void) {
    bool on = g_mods[M_MOVE_SPEED_BOOST].enabled;
    if (!on) {
        if (g_ar.move_init) {
            ar_speed_boost_restore();
            LOGI("[mod] speed boost restored");
        }
        return;
    }
    void *pc = ar_pc();
    void *m = ar_movement_of(pc);
    if (!ar_is_alive(m)) return;
    if (!g_ar.move_init || g_ar.move_comp != m) {
        if (g_ar.move_init) ar_speed_boost_restore();
        g_ar.move_comp = m;
        g_ar.has_jump_l = g_ar.has_jump_r = g_ar.has_maxjump_l = g_ar.has_maxjump_r = false;
        g_ar.has_vth_l = g_ar.has_vth_r = false;
        const char *nm;
        nm = ar_move_field_name(m, 0);
        if (nm) {
            g_ar.base_jump_l = ar_fget_num(m, nm);
            g_ar.has_jump_l = true;
        }
        nm = ar_move_field_name(m, 1);
        if (nm) {
            g_ar.base_jump_r = ar_fget_num(m, nm);
            g_ar.has_jump_r = true;
        }
        nm = ar_move_field_name(m, 2);
        if (nm) {
            g_ar.base_maxjump_l = ar_fget_num(m, nm);
            g_ar.has_maxjump_l = true;
        }
        nm = ar_move_field_name(m, 3);
        if (nm) {
            g_ar.base_maxjump_r = ar_fget_num(m, nm);
            g_ar.has_maxjump_r = true;
        }
        nm = ar_move_field_name(m, 4);
        if (nm) {
            g_ar.base_vth_l = ar_fget_num(m, nm);
            g_ar.has_vth_l = true;
        }
        nm = ar_move_field_name(m, 5);
        if (nm) {
            g_ar.base_vth_r = ar_fget_num(m, nm);
            g_ar.has_vth_r = true;
        }
        void *rb = ar_fget_obj(pc, "Rigidbody");
        if (ar_is_alive(rb)) {
            void *gm = meth(ar_obj_cls(rb), "get_maxLinearVelocity", 0);
            if (gm) {
                float c = r_f32(invoke0(gm, rb));
                if (isfinite(c) && c > 0.f) {
                    g_ar.orig_vel_cap = c;
                    g_ar.has_vel_cap = true;
                }
            }
        }
        g_ar.move_init = true;
        LOGI("[mod] speed boost fields: jl=%d jr=%d mjl=%d mjr=%d", g_ar.has_jump_l ? 1 : 0, g_ar.has_jump_r ? 1 : 0,
             g_ar.has_maxjump_l ? 1 : 0, g_ar.has_maxjump_r ? 1 : 0);
    }
    const char *nm;
    nm = ar_move_field_name(m, 0);
    if (nm && g_ar.has_jump_l) ar_fset_num(m, nm, g_ar.base_jump_l + 1.5f);
    nm = ar_move_field_name(m, 1);
    if (nm && g_ar.has_jump_r) ar_fset_num(m, nm, g_ar.base_jump_r + 1.5f);
    nm = ar_move_field_name(m, 2);
    if (nm && g_ar.has_maxjump_l) ar_fset_num(m, nm, g_ar.base_maxjump_l + 9.0f);
    nm = ar_move_field_name(m, 3);
    if (nm && g_ar.has_maxjump_r) ar_fset_num(m, nm, g_ar.base_maxjump_r + 9.0f);
    ar_move_power_changed(m);
    void *rb = ar_fget_obj(pc, "Rigidbody");
    if (ar_is_alive(rb)) {
        void *sm = meth(ar_obj_cls(rb), "set_maxLinearVelocity", 1);
        if (sm) {
            float cap = 28.f;
            invoke1(sm, rb, &cap);
        }
    }
}

/* -------------------------------- long arms --------------------------------- */
static void ar_long_arms_restore(void) {
    if (!g_ar.long_init) return;
    if (ar_is_alive(g_ar.long_owner)) {
        if (g_ar.long_is_movement && g_ar.has_arm_len) ar_fset_num(g_ar.long_owner, "maxArmLength", g_ar.base_arm_len);
        void *tr = ar_tr_of(g_ar.long_owner);
        ar_tr_set_scale(tr, g_ar.long_scale);
    }
    g_ar.long_init = false;
    g_ar.long_owner = nullptr;
}
static void ar_long_arms_tick(void) {
    bool on = g_mods[M_MOVE_LONG_ARMS].enabled;
    if (!on) {
        if (g_ar.long_init) {
            ar_long_arms_restore();
            LOGI("[mod] long arms restored");
        }
        return;
    }
    void *pc = ar_pc();
    if (!ar_is_alive(pc)) return;
    void *gm = ar_movement_of(pc);
    void *owner = ar_is_alive(gm) ? gm : pc;
    if (!g_ar.long_init || g_ar.long_owner != owner) {
        if (g_ar.long_init) ar_long_arms_restore();
        g_ar.long_owner = owner;
        g_ar.long_is_movement = ar_is_alive(gm);
        g_ar.has_arm_len = false;
        g_ar.base_arm_len = 0.f;
        if (g_ar.long_is_movement && fld(ar_obj_cls(gm), "maxArmLength")) {
            float b = ar_fget_num(gm, "maxArmLength");
            if (isfinite(b) && b > 0.f) {
                g_ar.base_arm_len = b;
                g_ar.has_arm_len = true;
            }
        }
        g_ar.long_scale = ar_tr_scale(ar_tr_of(owner));
        g_ar.long_init = true;
        LOGI("[mod] long arms: movement=%d len=%d", g_ar.long_is_movement ? 1 : 0, g_ar.has_arm_len ? 1 : 0);
    }
    if (g_ar.long_is_movement && g_ar.has_arm_len) {
        float target = clampf(g_ar.base_arm_len * 2.5f, 3.5f, 5.0f);
        float cur = ar_fget_num(owner, "maxArmLength");
        if (fabsf(cur - target) > 0.001f) ar_fset_num(owner, "maxArmLength", target);
    }
    Vec3 s = v3_mul(g_ar.long_scale, 1.6f);
    ar_tr_set_scale(ar_tr_of(owner), s);
}

/* -------------------------------- primitives -------------------------------- */
static const void *m_ar_create_primitive = nullptr;
static bool g_ar_plat_make_tried = false;
/* Sets the color of an object that ar_prim_make made (after a theme change). */
static void ar_recolor(void *go, Color color) {
    if (!ar_is_alive(go)) return;
    void *rend = ar_get_comp(go, ar_cls("UnityEngine.Renderer"));
    if (!ar_is_alive(rend)) return;
    void *gm = meth(ar_obj_cls(rend), "get_material", 0);
    void *mat = gm ? invoke0(gm, rend) : nullptr;
    if (!ar_is_alive(mat)) return;
    void *setcol = meth(ar_obj_cls(mat), "set_color", 1);
    if (setcol) invoke1(setcol, mat, &color);
    ar_mat_set_color(mat, "_BaseColor", color);
}
/* type: 0 = Sphere, 2 = Cylinder, 3 = Cube. */
static void *ar_prim_make(int type, const char *name, Vec3 scale, Color color, bool with_collider) {
    if (!g_ar_plat_make_tried) {
        g_ar_plat_make_tried = true;
        k_ar_go = k_ar_go ? k_ar_go : ar_cls("UnityEngine.GameObject");
        if (k_ar_go) m_ar_create_primitive = meth(k_ar_go, "CreatePrimitive", 1);
        if (!m_ar_create_primitive && k_ar_go)
            m_ar_create_primitive = find_overload(k_ar_go, "CreatePrimitive", 1, "UnityEngine.PrimitiveType", nullptr, nullptr, nullptr);
        LOGI("[mod] create primitive: %s", m_ar_create_primitive ? "ok" : "not found");
    }
    if (!m_ar_create_primitive) return nullptr;
    int32_t pt = type;
    void *go = invoke1(m_ar_create_primitive, nullptr, &pt);
    if (!ar_is_alive(go)) return nullptr;
    void *nm = g_api.string_new(name);
    void *setn = meth(ar_obj_cls(go), "set_name", 1);
    if (setn) invoke1(setn, go, nm);
    void *tr = ar_tr_of(go);
    ar_tr_set_scale(tr, scale);
    ar_tr_set_rot(tr, q_ident());
    void *rend = ar_get_comp(go, ar_cls("UnityEngine.Renderer"));
    if (ar_is_alive(rend)) {
        ar_rend_set_enabled(rend, true);
        void *gm = meth(ar_obj_cls(rend), "get_material", 0);
        void *mat = gm ? invoke0(gm, rend) : nullptr;
        if (ar_is_alive(mat)) {
            void *sh = ar_shader_find("Universal Render Pipeline/Unlit");
            if (!sh) sh = ar_shader_find("Unlit/Color");
            if (!sh) sh = ar_shader_find("Sprites/Default");
            void *setsh = meth(ar_obj_cls(mat), "set_shader", 1);
            if (sh && setsh) invoke1(setsh, mat, sh);
            void *setcol = meth(ar_obj_cls(mat), "set_color", 1);
            if (setcol) invoke1(setcol, mat, &color);
            ar_mat_set_color(mat, "_BaseColor", color);
        }
    }
    void *col = ar_get_comp(go, ar_cls("UnityEngine.Collider"));
    if (ar_is_alive(col)) {
        void *se = meth(ar_obj_cls(col), "set_enabled", 1);
        if (se) {
            bool t = with_collider;
            invoke1(se, col, &t);
        }
        void *st = meth(ar_obj_cls(col), "set_isTrigger", 1);
        if (st) {
            bool f = false;
            invoke1(st, col, &f);
        }
    }
    return go;
}
/* Test only: a small cube in front of the camera, made with the same code and the
 * menu theme color as the laser and the platforms (for the test channel). */
static void *s_ar_demo = nullptr;
static void ar_prim_demo(int mode) {
    if (s_ar_demo && ar_is_alive(s_ar_demo)) ar_destroy(s_ar_demo);
    s_ar_demo = nullptr;
    if (mode != 1) return;
    void *pc = ar_pc();
    void *cam = ar_is_alive(pc) ? ar_cam_of(pc) : nullptr;
    Vec3 cp = ar_tr_pos(cam), cf = ar_tr_fwd(cam);
    float l = v3_len(cf);
    cf = l > 0.001f ? v3_mul(cf, 1.f / l) : v3(0, 0, 1);
    Vec3 p = v3_add(cp, v3_mul(cf, 1.4f));
    p.y -= 0.35f;
    void *go = ar_prim_make(3, "StripesARDemo", v3(0.3f, 0.3f, 0.3f), ar_theme_color(), false);
    if (go) {
        ar_tr_set_pos(ar_tr_of(go), p);
        s_ar_demo = go;
        LOGI("[mod] demo cube at %.2f %.2f %.2f", (double)p.x, (double)p.y, (double)p.z);
    } else LOGW("[mod] demo cube failed");
}
/* -------------------------------- platforms --------------------------------- */
static void *ar_make_platform(const char *name, Color color) {
    void *go = ar_prim_make(3, name, v3(0.35f, 0.03f, 0.35f), color, true);
    if (go) ar_go_set_active(go, false);
    return go;
}
static void ar_platform_destroy_all(void) {
    for (int i = 0; i < 2; i++) {
        if (g_ar.plat_go[i] && ar_is_alive(g_ar.plat_go[i])) ar_destroy(g_ar.plat_go[i]);
        g_ar.plat_go[i] = nullptr;
        g_ar.plat_pc[i] = nullptr;
    }
}
static void ar_platform_update(int hand, bool held) {
    void *go = g_ar.plat_go[hand];
    if (!held) {
        if (go && ar_is_alive(go) && ar_go_active(go)) ar_go_set_active(go, false);
        return;
    }
    if (go && ar_is_alive(go) && ar_go_active(go)) return; /* stays where the grip was pressed */
    void *pc = ar_pc();
    void *ht = ar_hand_transform(pc, hand == 0);
    if (!ar_is_alive(ht)) return;
    if (!go || !ar_is_alive(go)) {
        go = ar_make_platform(hand == 0 ? "StripesARLeftPlatform" : "StripesARRightPlatform", ar_theme_color());
        if (!go) return;
        g_ar.plat_go[hand] = go;
        g_ar.plat_pc[hand] = pc;
    }
    Vec3 p = ar_tr_pos(ht);
    ar_tr_set_pos(ar_tr_of(go), v3(p.x, p.y - 0.06f, p.z));
    ar_tr_set_rot(ar_tr_of(go), q_ident());
    ar_go_set_active(go, true);
}
static void ar_platforms_tick(void) {
    bool on = g_mods[M_MOVE_PLATFORMS].enabled;
    if (!on) {
        if (g_ar.plat_go[0] || g_ar.plat_go[1]) {
            ar_platform_destroy_all();
            LOGI("[mod] platforms cleared");
        }
        return;
    }
    /* A scene change or respawn destroys the platform without a word. Forget it
     * without touching it; a new one is made on the next grip press. */
    void *pc = ar_pc();
    for (int i = 0; i < 2; i++) {
        if (g_ar.plat_go[i] && (g_ar.plat_pc[i] != pc || !ar_is_alive(g_ar.plat_go[i]))) {
            if (ar_is_alive(g_ar.plat_go[i])) ar_destroy(g_ar.plat_go[i]);
            g_ar.plat_go[i] = nullptr;
            g_ar.plat_pc[i] = nullptr;
        }
    }
    /* Follow the menu theme: recolor the platforms when the theme color changes. */
    static int last_key = -1;
    int key = ar_theme_key();
    if (key != last_key) {
        last_key = key;
        for (int i = 0; i < 2; i++)
            if (g_ar.plat_go[i] && ar_is_alive(g_ar.plat_go[i])) ar_recolor(g_ar.plat_go[i], ar_theme_color());
    }
    bool lg = ovr_btn(0x4000, 1);
    bool rg = btn_right_grip();
    ar_platform_update(0, lg && !g_menu_open);
    ar_platform_update(1, rg && !g_menu_open);
}

/* --------------------------------- rig spin --------------------------------- */
static void *ar_local_network_rig(void) {
    void *local = ar_is_alive(g_ar.net_local) ? g_ar.net_local : ar_local_net_refresh();
    if (ar_is_alive(local)) {
        const char *names[] = {"networkRig", "NetworkRig", "rig"};
        for (int i = 0; i < 3; i++) {
            void *v = ar_fget_obj(local, names[i]);
            if (ar_is_alive(v)) return v;
        }
    }
    void *k = ar_cls("NetworkRig");
    if (!k) return nullptr;
    ArList l = ar_find(k, 0);
    void *fallback = nullptr;
    for (int i = 0; i < l.n; i++) {
        void *r = ar_arr_at(l.arr, i);
        if (!ar_is_alive(r)) continue;
        if (!fallback) fallback = r;
        if (ar_has(r, "get_Object", 0)) {
            void *no = ar_call0(r, "get_Object");
            if (no) {
                const char *names[] = {"get_HasInputAuthority", "get_HasStateAuthority"};
                for (int j = 0; j < 2; j++)
                    if (ar_has(no, names[j], 0) && r_bool(ar_call0(no, names[j]))) return r;
            }
        }
    }
    return fallback;
}
static void ar_rig_spin_restore(void) {
    if (!g_ar.spin_init) return;
    if (ar_is_alive(g_ar.spin_rig)) {
        void *tr = ar_tr_of(g_ar.spin_rig);
        ar_tr_set_local_rot(tr, g_ar.spin_base_rot);
    }
    g_ar.spin_init = false;
    g_ar.spin_rig = nullptr;
}
static void ar_rig_spin_tick(void) {
    bool on = g_mods[M_RIG_SPIN_BOT].enabled;
    if (!on) {
        if (g_ar.spin_init) {
            ar_rig_spin_restore();
            LOGI("[mod] spin bot restored");
        }
        return;
    }
    void *rig = ar_local_network_rig();
    if (!ar_is_alive(rig)) return;
    if (!g_ar.spin_init || g_ar.spin_rig != rig) {
        ar_rig_spin_restore();
        g_ar.spin_rig = rig;
        g_ar.spin_base_rot = ar_tr_local_rot(ar_tr_of(rig));
        g_ar.spin_init = true;
        LOGI("[mod] spin bot attached to NetworkRig");
    }
    float speed = g_mods[M_RIG_SPIN_SPEED].value;
    if (speed < 1.f) speed = 1.f;
    if (speed > 10.f) speed = 10.f;
    g_ar.spin_angle += 2.5f * speed;
    if (g_ar.spin_angle >= 360.f) g_ar.spin_angle -= 360.f;
    Quat yaw = ar_q_euler(0.f, g_ar.spin_angle, 0.f);
    ar_tr_set_local_rot(ar_tr_of(rig), q_mul(yaw, g_ar.spin_base_rot));
}

/* --------------------------------- rig spam --------------------------------- */
static void ar_rig_spam_tick(void) {
    bool on = g_mods[M_RIG_SPAM].enabled;
    long long now = mono_ns();
    int count = 0;
    for (int i = 0; i < AR_SPAM_MAX; i++) {
        if (!g_ar.spam_clones[i]) continue;
        if (!ar_is_alive(g_ar.spam_clones[i]) || now - g_ar.spam_born[i] > 10000000000LL) {
            if (ar_is_alive(g_ar.spam_clones[i])) ar_destroy(g_ar.spam_clones[i]);
            g_ar.spam_clones[i] = nullptr;
            continue;
        }
        count++;
    }
    if (!on || g_menu_open) return;
    if (!ovr_btn(2, 2)) return; /* B on the right controller */
    if (now - g_ar.last_spam_spawn < 180000000LL) return;
    g_ar.last_spam_spawn = now;
    if (count >= AR_SPAM_MAX) return;
    void *local = ar_is_alive(g_ar.net_local) ? g_ar.net_local : ar_local_net_refresh();
    if (!ar_is_alive(local)) return;
    void *src = nullptr;
    const char *roots[] = {"networkRig", "playerAvatar", "avatar", "rig", "body", "playerBody"};
    for (int i = 0; i < 6 && !src; i++) {
        void *v = ar_fget_obj(local, roots[i]);
        if (ar_is_alive(v)) src = ar_go_of(v);
    }
    if (!src) src = ar_go_of(local);
    if (!ar_is_alive(src)) return;
    void *tr = ar_tr_of(src);
    void *clone = ar_instantiate(src, ar_tr_pos(tr), ar_tr_rot(tr));
    if (!ar_is_alive(clone)) return;
    ar_go_set_active(clone, true);
    void *ck = ar_cls("UnityEngine.Collider");
    if (ck) {
        void *arr = ar_children_arr(clone, ck, true);
        int n = ar_arr_len(arr);
        for (int i = 0; i < n; i++) {
            void *c = ar_arr_at(arr, i);
            if (ar_is_alive(c)) {
                void *se = meth(ar_obj_cls(c), "set_enabled", 1);
                if (se) {
                    bool f = false;
                    invoke1(se, c, &f);
                }
            }
        }
    }
    /* Strip Fusion behaviours from the clone so it never fights the real rig. */
    void *nb = ar_cls("Fusion.NetworkBehaviour");
    if (nb) {
        void *arr = ar_children_arr(clone, nb, true);
        int n = ar_arr_len(arr);
        for (int i = 0; i < n; i++) {
            void *c = ar_arr_at(arr, i);
            if (ar_is_alive(c)) ar_rend_set_enabled(c, false);
        }
    }
    for (int i = 0; i < AR_SPAM_MAX; i++) {
        if (!g_ar.spam_clones[i]) {
            g_ar.spam_clones[i] = clone;
            g_ar.spam_born[i] = now;
            break;
        }
    }
    LOGI("[mod] rig spam clone spawned (%d/%d)", count + 1, AR_SPAM_MAX);
}

/* ------------------------------- invisibility -------------------------------- */
static void ar_invis_restore(void) {
    for (int i = 0; i < g_ar.invis_n; i++) {
        void *r = g_ar.invis[i].renderer;
        if (ar_is_alive(r)) ar_rend_set_enabled(r, g_ar.invis[i].enabled);
    }
    g_ar.invis_n = 0;
    g_ar.invis_player = nullptr;
}
static bool ar_renderer_excluded_name(const char *nm) {
    static const char *bad[] = {"weapon", "gun", "item", "holster", "muzzle", "projectile", "grenade", "clipboard",
                                "AnimalRivalsMenu", "StripesAR", "Stripes AR"};
    for (int i = 0; i < 11; i++) {
        const char *b = bad[i];
        size_t bl = strlen(b);
        for (const char *p = nm; *p; p++) {
            size_t j = 0;
            while (j < bl && p[j]) {
                char a = p[j], c = b[j];
                if (a >= 'A' && a <= 'Z') a = (char)(a + 32);
                if (c >= 'A' && c <= 'Z') c = (char)(c + 32);
                if (a != c && !(c == ' ' && a == ' ')) break;
                j++;
            }
            if (j == bl) return true;
        }
    }
    return false;
}
static void ar_invis_scan(void *local) {
    void *root = nullptr;
    const char *roots[] = {"networkRig", "playerAvatar", "avatar", "rig", "body", "playerBody"};
    for (int i = 0; i < 6 && !root; i++) {
        void *v = ar_fget_obj(local, roots[i]);
        if (ar_is_alive(v)) root = ar_go_of(v);
    }
    if (!root) root = ar_go_of(local);
    void *rk = ar_cls("UnityEngine.Renderer");
    if (!root || !rk) return;
    void *arr = ar_children_arr(root, rk, true);
    int n = ar_arr_len(arr);
    g_ar.invis_n = 0;
    for (int i = 0; i < n && g_ar.invis_n < AR_INVIS_MAX; i++) {
        void *r = ar_arr_at(arr, i);
        if (!ar_is_alive(r)) continue;
        char nm[96];
        ar_name_of(ar_go_of(r), nm, sizeof(nm));
        if (ar_renderer_excluded_name(nm)) continue;
        void *ge = meth(ar_obj_cls(r), "get_enabled", 0);
        bool en = ge ? r_bool(invoke0(ge, r)) : true;
        g_ar.invis[g_ar.invis_n].renderer = r;
        g_ar.invis[g_ar.invis_n].enabled = en;
        g_ar.invis_n++;
        ar_rend_set_enabled(r, false);
    }
    g_ar.invis_player = local;
    g_ar.last_invis = g_ar.frame;
    LOGI("[mod] invisibility: %d renderer(s) hidden", g_ar.invis_n);
}
static void ar_invis_tick(void) {
    bool on = g_mods[M_OP_INVISIBILITY].enabled;
    if (!on) {
        if (g_ar.invis_n > 0 || g_ar.invis_player) {
            ar_invis_restore();
            LOGI("[mod] invisibility restored");
        }
        return;
    }
    void *local = ar_is_alive(g_ar.net_local) ? g_ar.net_local : ar_local_net_refresh();
    if (!ar_is_alive(local)) {
        if (g_ar.invis_n > 0) ar_invis_restore();
        return;
    }
    if (g_ar.invis_player && g_ar.invis_player != local) ar_invis_restore();
    if (g_ar.invis_player == local && g_ar.frame - g_ar.last_invis < 240) {
        if ((g_ar.frame % 30) == 0) {
            for (int i = 0; i < g_ar.invis_n; i++) {
                void *r = g_ar.invis[i].renderer;
                if (ar_is_alive(r)) ar_rend_set_enabled(r, false);
            }
        }
        return;
    }
    if (g_ar.invis_n > 0) ar_invis_restore();
    ar_invis_scan(local);
}

/* ----------------------------- extend hitboxes ------------------------------ */
static int ar_hitbox_layer(void) {
    static int cached = -2;
    if (cached != -2) return cached;
    cached = 13;
    void *lm = ar_cls("UnityEngine.LayerMask");
    if (lm) {
        void *m = ar_find_method(lm, "NameToLayer", 1, "Int32", "String", nullptr);
        if (m) {
            int32_t v = r_i32(invoke1(m, nullptr, g_api.string_new("HitBox")));
            if (v >= 0) cached = v;
        }
    }
    return cached;
}
static int ar_collider_kind(void *c) {
    void *cls = ar_obj_cls(c);
    if (!cls) return -1;
    if (g_api.class_is_assignable_from) {
        void *kb = ar_cls("UnityEngine.BoxCollider");
        void *ks = ar_cls("UnityEngine.SphereCollider");
        void *kc = ar_cls("UnityEngine.CapsuleCollider");
        if (kb && g_api.class_is_assignable_from(kb, cls)) return 0;
        if (ks && g_api.class_is_assignable_from(ks, cls)) return 1;
        if (kc && g_api.class_is_assignable_from(kc, cls)) return 2;
        return -1;
    }
    return -1;
}
static bool ar_col_get_vec(void *c, const char *prop, Vec3 *out) {
    void *m = meth(ar_obj_cls(c), prop, 0);
    if (!m) return false;
    *out = r_vec3(invoke0(m, c));
    return true;
}
static bool ar_col_set_vec(void *c, const char *prop, Vec3 v) {
    void *m = meth(ar_obj_cls(c), prop, 1);
    if (!m) return false;
    invoke1(m, c, &v);
    return true;
}
static bool ar_col_get_f(void *c, const char *prop, float *out) {
    void *m = meth(ar_obj_cls(c), prop, 0);
    if (!m) return false;
    *out = r_f32(invoke0(m, c));
    return true;
}
static bool ar_col_set_f(void *c, const char *prop, float v) {
    void *m = meth(ar_obj_cls(c), prop, 1);
    if (!m) return false;
    invoke1(m, c, &v);
    return true;
}
static void ar_hitboxes_restore_all(void) {
    for (int i = 0; i < g_ar.hb_n; i++) {
        ArHbSave *s = &g_ar.hb[i];
        if (!ar_is_alive(s->col)) continue;
        if (s->kind == 0) ar_col_set_vec(s->col, "set_size", s->size);
        else if (s->kind == 1) ar_col_set_f(s->col, "set_radius", s->radius);
        else if (s->kind == 2) {
            ar_col_set_f(s->col, "set_radius", s->radius);
            ar_col_set_f(s->col, "set_height", s->height);
        }
    }
    g_ar.hb_n = 0;
}
static void ar_hitboxes_tick(void) {
    bool on = g_mods[M_OP_EXTEND_HITBOXES].enabled;
    if (!on) {
        if (g_ar.hb_n > 0) {
            ar_hitboxes_restore_all();
            LOGI("[mod] hitboxes restored");
        }
        g_ar.last_hb_scan = -1000;
        return;
    }
    if (g_ar.frame - g_ar.last_hb_scan < 1500) return;
    g_ar.last_hb_scan = g_ar.frame;
    ar_hitboxes_restore_all();
    void *nk = ar_net_class();
    void *ck = ar_cls("UnityEngine.Collider");
    if (!nk || !ck) return;
    void *local = ar_is_alive(g_ar.net_local) ? g_ar.net_local : ar_local_net_refresh();
    int layer = ar_hitbox_layer();
    const float scale = 2.8f;
    ArList players = ar_find(nk, 0);
    int applied = 0;
    for (int i = 0; i < players.n; i++) {
        void *p = ar_arr_at(players.arr, i);
        if (!ar_is_alive(p) || (local && p == local)) continue;
        void *root = nullptr;
        const char *roots[] = {"networkRig", "playerAvatar", "avatar", "rig", "body", "playerBody"};
        for (int j = 0; j < 6 && !root; j++) {
            void *v = ar_fget_obj(p, roots[j]);
            if (ar_is_alive(v)) root = ar_go_of(v);
        }
        if (!root) root = ar_go_of(p);
        if (!root) continue;
        void *arr = ar_children_arr(root, ck, true);
        int n = ar_arr_len(arr);
        for (int j = 0; j < n && g_ar.hb_n < AR_HB_MAX; j++) {
            void *col = ar_arr_at(arr, j);
            if (!ar_is_alive(col)) continue;
            void *cgo = ar_go_of(col);
            bool has_layer = cgo && fld(ar_obj_cls(cgo), "m_Layer") != nullptr;
            int32_t lay = has_layer ? (int32_t)ar_fget_num(cgo, "m_Layer") : layer;
            if (lay != layer) continue;
            int kind = ar_collider_kind(col);
            if (kind < 0) continue;
            ArHbSave *s = &g_ar.hb[g_ar.hb_n];
            memset(s, 0, sizeof(*s));
            s->col = col;
            s->kind = kind;
            bool ok = false;
            if (kind == 0) {
                if (ar_col_get_vec(col, "get_size", &s->size)) ok = ar_col_set_vec(col, "set_size", v3_mul(s->size, scale));
            } else if (kind == 1) {
                if (ar_col_get_f(col, "get_radius", &s->radius)) ok = ar_col_set_f(col, "set_radius", s->radius * scale);
            } else {
                bool r = ar_col_get_f(col, "get_radius", &s->radius);
                bool h = ar_col_get_f(col, "get_height", &s->height);
                if (r) ar_col_set_f(col, "set_radius", s->radius * scale);
                if (h) ar_col_set_f(col, "set_height", s->height * scale);
                ok = r || h;
            }
            if (ok) {
                g_ar.hb_n++;
                applied++;
            }
        }
    }
    LOGI("[mod] extend hitboxes: %d collider(s) scaled (layer %d)", applied, layer);
}

/* --------------------------------- spawn gun -------------------------------- */
static bool ar_prefab_skip(const char *nm) {
    static const char *bad[] = {"NetworkPlayer", "(Clone)", "VFX_", "[", "indexR", "indexL", "FreeplayGameActivity",
                                "DuelsRanked", "DailyStore", "LCKTabletGhost", "Networked", "Whoosh", "MouthTrigger",
                                "PRFB_Casing", "HighspeedBullet", "ImpactProjectile", "PRFB_MiniGame"};
    for (int i = 0; i < 17; i++)
        if (strstr(nm, bad[i])) return true;
    return false;
}
static void ar_prefab_catalog_build(void) {
    g_ar.prefab_n = 0;
    const char *classes[] = {"Fusion.NetworkObject", "UnityEngine.Rigidbody", "ProjectileWeapon",
                             "Deadeye.Throwables.GrenadeProjectile", "GrenadeLauncher"};
    for (int c = 0; c < 5; c++) {
        void *k = ar_cls(classes[c]);
        if (!k) continue;
        ArList l = ar_find(k, 2);
        for (int i = 0; i < l.n && g_ar.prefab_n < 64; i++) {
            void *o = ar_arr_at(l.arr, i);
            if (!ar_is_alive(o)) continue;
            void *go = ar_go_of(o);
            if (!ar_is_alive(go)) continue;
            char nm[64];
            ar_name_of(go, nm, sizeof(nm));
            if (!nm[0]) continue;
            if (ar_prefab_skip(nm)) continue;
            bool dup = false;
            for (int j = 0; j < g_ar.prefab_n; j++)
                if (strcmp(g_ar.prefab_names[j], nm) == 0) dup = true;
            if (dup) continue;
            g_ar.prefab_list[g_ar.prefab_n] = go;
            snprintf(g_ar.prefab_names[g_ar.prefab_n], sizeof(g_ar.prefab_names[0]), "%s", nm);
            g_ar.prefab_n++;
        }
    }
    if (g_ar.prefab_n > 0) {
        int pick = 0;
        for (int i = 0; i < g_ar.prefab_n; i++) {
            const char *nm = g_ar.prefab_names[i];
            if (strncmp(nm, "PRFB_", 5) == 0 || strstr(nm, "Sports") || strstr(nm, "Trampoline") ||
                strstr(nm, "Grenade") || strstr(nm, "Cannon")) {
                pick = i;
                break;
            }
        }
        g_ar.spawn_prefab = g_ar.prefab_list[pick];
        snprintf(g_ar.spawn_prefab_name, sizeof(g_ar.spawn_prefab_name), "%s", g_ar.prefab_names[pick]);
    }
    g_ar.prefab_dump_done = true;
    LOGI("[mod] prefab catalog: %d entries", g_ar.prefab_n);
}
static void ar_spawn_label_update(void) {
    static char buf[128];
    if (g_ar.prefab_n <= 0)
        snprintf(buf, sizeof(buf), "Selected: Scanning...");
    else
        snprintf(buf, sizeof(buf), "Selected: %.90s", g_ar.spawn_prefab_name[0] ? g_ar.spawn_prefab_name : "?");
    g_mods[M_SPAWN_SELECTED].name = buf;
}
static void ar_spawn_cycle(void) {
    if (g_ar.prefab_n <= 0) {
        ar_prefab_catalog_build();
        ar_spawn_label_update();
        return;
    }
    int idx = 0;
    for (int i = 0; i < g_ar.prefab_n; i++)
        if (g_ar.prefab_list[i] == g_ar.spawn_prefab) idx = i;
    idx = (idx + 1) % g_ar.prefab_n;
    g_ar.spawn_prefab = g_ar.prefab_list[idx];
    snprintf(g_ar.spawn_prefab_name, sizeof(g_ar.spawn_prefab_name), "%s", g_ar.prefab_names[idx]);
    ar_spawn_label_update();
    LOGI("[mod] selected prefab #%d: %s", idx, g_ar.spawn_prefab_name);
}
static void ar_spawn_dump_list(void) {
    if (g_ar.prefab_n <= 0) ar_prefab_catalog_build();
    LOGI("[mod] prefab list (%d):", g_ar.prefab_n);
    for (int i = 0; i < g_ar.prefab_n; i++) LOGI("[mod]   prefab #%d: %s", i, g_ar.prefab_names[i]);
}
static void ar_vfx_spawn(void *pc, Vec3 target) {
    if (!ar_is_alive(g_ar.spawn_prefab)) {
        if (mono_ns() - g_ar.last_spawn_log > 2000000000LL) {
            g_ar.last_spawn_log = mono_ns();
            LOGW("[mod] spawn gun: no prefab selected");
        }
        return;
    }
    Vec3 origin = ar_right_hand_pos(pc);
    Vec3 dir = v3_sub(target, origin);
    float l = v3_len(dir);
    if (l < 0.05f) return;
    dir = v3_mul(dir, 1.f / l);
    Vec3 pos = target;
    void *obj = ar_instantiate(g_ar.spawn_prefab, pos, q_ident());
    if (!ar_is_alive(obj)) {
        if (mono_ns() - g_ar.last_spawn_log > 2000000000LL) {
            g_ar.last_spawn_log = mono_ns();
            LOGW("[mod] spawn gun: instantiate failed for %s", g_ar.spawn_prefab_name);
        }
        return;
    }
    ar_go_set_active(obj, true);
    if (mono_ns() - g_ar.last_spawn_log > 500000000LL) {
        g_ar.last_spawn_log = mono_ns();
        LOGI("[mod] spawn gun: fired %s", g_ar.spawn_prefab_name[0] ? g_ar.spawn_prefab_name : "?");
    }
    void *rb = ar_get_comp(obj, ar_cls("UnityEngine.Rigidbody"));
    if (ar_is_alive(rb)) ar_rb_set_vel(rb, v3_mul(dir, 6.f));
    /* Simple ray hit: scan remote players' heads for nearest hit along the ray. */
    void *nk = ar_net_class();
    if (nk) {
        ArList players = ar_find(nk, 0);
        float best = 40.f;
        bool found = false;
        Vec3 hitp = v3(0, 0, 0);
        void *local = ar_is_alive(g_ar.net_local) ? g_ar.net_local : ar_local_net_refresh();
        for (int i = 0; i < players.n; i++) {
            void *p = ar_arr_at(players.arr, i);
            if (!ar_is_alive(p) || (local && p == local)) continue;
            Vec3 hp = ar_head_pos(p);
            Vec3 to = v3_sub(hp, origin);
            float t = v3_dot(to, dir);
            if (t < 0.f || t > 40.f) continue;
            Vec3 closest = v3_add(origin, v3_mul(dir, t));
            Vec3 off = v3_sub(hp, closest);
            if (v3_len(off) < 0.55f && t < best) {
                best = t;
                hitp = closest;
                found = true;
            }
        }
        if (found) {
            ar_tr_set_pos(ar_tr_of(obj), hitp);
            if (ar_is_alive(rb)) ar_rb_set_vel(rb, v3(0, 0, 0));
        }
    }
    for (int i = 0; i < AR_VFX_MAX; i++) {
        if (!g_ar.vfx_objs[i] || !ar_is_alive(g_ar.vfx_objs[i])) {
            g_ar.vfx_objs[i] = obj;
            g_ar.vfx_born[i] = mono_ns();
            if (i + 1 > g_ar.vfx_n) g_ar.vfx_n = i + 1;
            break;
        }
    }
}
static void ar_vfx_cleanup(void) {
    for (int i = 0; i < g_ar.vfx_n; i++) {
        if (!g_ar.vfx_objs[i]) continue;
        if (!ar_is_alive(g_ar.vfx_objs[i]) || mono_ns() - g_ar.vfx_born[i] > 5000000000LL) {
            if (ar_is_alive(g_ar.vfx_objs[i])) ar_destroy(g_ar.vfx_objs[i]);
            g_ar.vfx_objs[i] = nullptr;
        }
    }
}
static void ar_laser_hide(void) {
    if (g_ar.laser_go && ar_is_alive(g_ar.laser_go)) ar_go_set_active(g_ar.laser_go, false);
    if (g_ar.laser_tip && ar_is_alive(g_ar.laser_tip)) ar_go_set_active(g_ar.laser_tip, false);
}
static bool ar_laser_ensure(void *pc) {
    /* Player changed (respawn or scene change): forget the old laser, make a new one. */
    if (g_ar.laser_pc != pc || !g_ar.laser_go || !ar_is_alive(g_ar.laser_go)) {
        g_ar.laser_go = ar_prim_make(3, "StripesARLaser", v3(0.012f, 1.f, 0.012f), ar_theme_color(), false);
        g_ar.laser_tip = ar_prim_make(0, "StripesARLaserTip", v3(0.14f, 0.14f, 0.14f), ar_theme_color(), false);
        g_ar.laser_pc = pc;
    }
    return ar_is_alive(g_ar.laser_go);
}
/* Spawn Gun: hold the right grip to show a laser cylinder from the right hand; pull
 * the right trigger while the grip is held to spawn the selected prefab at its end. */
static void ar_vfx_tick(void) {
    ar_vfx_cleanup();
    bool on = g_mods[M_SPAWN_GUN].enabled;
    if (!on) {
        ar_laser_hide();
        return;
    }
    if (!g_ar.prefab_dump_done) {
        ar_prefab_catalog_build();
        ar_spawn_label_update();
    }
    void *pc = ar_pc();
    if (!ar_is_alive(pc)) return;
    bool rg = btn_right_grip();
    bool trig = ar_trigger_right();
    if (!rg || g_menu_open) {
        ar_laser_hide();
        return;
    }
    void *rh = ar_hand_transform(pc, false);
    if (!ar_is_alive(rh)) return;
    Vec3 dir = ar_tr_fwd(rh);
    float dl = v3_len(dir);
    if (dl < 0.001f) return;
    dir = v3_mul(dir, 1.f / dl);
    Vec3 origin = v3_add(ar_tr_pos(rh), v3_mul(dir, 0.06f));
    /* The laser ends on an enemy head under it, else 30 m ahead. */
    if (g_ar.spawn_scan_pc != pc || g_ar.frame - g_ar.spawn_scan_frame >= 90) {
        g_ar.spawn_scan_frame = g_ar.frame;
        g_ar.spawn_scan_pc = pc;
        void *hit = nullptr;
        void *nk = ar_net_class();
        if (nk) {
            void *local = ar_is_alive(g_ar.net_local) ? g_ar.net_local : nullptr;
            ArList players = ar_find(nk, 0);
            float best = 30.f;
            for (int i = 0; i < players.n; i++) {
                void *p = ar_arr_at(players.arr, i);
                if (!ar_is_alive(p) || (local && p == local)) continue;
                Vec3 hp = ar_head_pos(p);
                float t = v3_dot(v3_sub(hp, origin), dir);
                if (t < 0.3f || t > 45.f) continue;
                Vec3 closest = v3_add(origin, v3_mul(dir, t));
                if (v3_len(v3_sub(hp, closest)) < 0.5f && t < best) {
                    best = t;
                    hit = p;
                }
            }
        }
        g_ar.spawn_hit = hit;
    }
    Vec3 target = v3_add(origin, v3_mul(dir, 30.f));
    if (ar_is_alive(g_ar.spawn_hit)) {
        Vec3 hp = ar_head_pos(g_ar.spawn_hit);
        float t = v3_dot(v3_sub(hp, origin), dir);
        if (t > 0.3f && t < 45.f) target = hp;
    }
    if (ar_laser_ensure(pc)) {
        Vec3 d = v3_sub(target, origin);
        float len = v3_len(d);
        if (len > 0.05f) {
            Vec3 dn = v3_mul(d, 1.f / len);
            void *tr = ar_tr_of(g_ar.laser_go);
            ar_tr_set_pos(tr, v3_add(origin, v3_mul(d, 0.5f)));
            if (m_ar_q_fromto) {
                Vec3 up = v3(0, 1, 0);
                ar_tr_set_rot(tr, r_quat(invoke2(m_ar_q_fromto, nullptr, &up, &dn)));
            }
            ar_tr_set_scale(tr, v3(0.012f, len, 0.012f));
            /* Follow the menu theme: recolor the laser when the theme color changes. */
            static int last_lkey = -1;
            int lkey = ar_theme_key();
            if (lkey != last_lkey) {
                last_lkey = lkey;
                ar_recolor(g_ar.laser_go, ar_theme_color());
                if (g_ar.laser_tip && ar_is_alive(g_ar.laser_tip)) ar_recolor(g_ar.laser_tip, ar_theme_color());
            }
            ar_go_set_active(g_ar.laser_go, true);
            if (g_ar.laser_tip && ar_is_alive(g_ar.laser_tip)) {
                ar_tr_set_pos(ar_tr_of(g_ar.laser_tip), target);
                ar_go_set_active(g_ar.laser_tip, true);
            }
        }
    }
    if (!trig) return;
    long long now = mono_ns();
    if (now - g_ar.last_vfx_fire < 220000000LL) return;
    g_ar.last_vfx_fire = now;
    ar_vfx_spawn(pc, target);
}

/* ------------------------------ moon gravity -------------------------------- */
static void ar_gravity_tick(void) {
    static bool prev = false;
    bool on = g_mods[M_MOVE_MOON_GRAVITY].enabled;
    if (on == prev) return;
    prev = on;
    void *pk = ar_cls("UnityEngine.Physics");
    if (!pk) return;
    if (on) {
        void *gm = meth(pk, "get_gravity", 0);
        g_ar.grav_orig = gm ? r_vec3(invoke0(gm, nullptr)) : v3(0.f, -9.81f, 0.f);
        g_ar.grav_saved = true;
        void *sm = meth(pk, "set_gravity", 1);
        if (sm) {
            Vec3 v = v3(0.f, -1.8f, 0.f);
            invoke1(sm, nullptr, &v);
        }
        LOGI("[mod] moon gravity on (%.2f -> -1.8)", (double)g_ar.grav_orig.y);
    } else if (g_ar.grav_saved) {
        g_ar.grav_saved = false;
        void *sm = meth(pk, "set_gravity", 1);
        if (sm) {
            Vec3 v = g_ar.grav_orig;
            invoke1(sm, nullptr, &v);
        }
        LOGI("[mod] moon gravity off");
    }
}

/* ------------------------------- slow motion -------------------------------- */
static void ar_timescale_tick(void) {
    static bool prev = false;
    bool on = g_mods[M_MOVE_SLOW_MOTION].enabled;
    if (on == prev) return;
    prev = on;
    void *tk = ar_cls("UnityEngine.Time");
    if (!tk) return;
    if (on) {
        void *gm = meth(tk, "get_timeScale", 0);
        float cur = gm ? r_f32(invoke0(gm, nullptr)) : 1.f;
        g_ar.timescale_orig = (isfinite(cur) && cur > 0.01f) ? cur : 1.f;
        g_ar.timescale_saved = true;
        void *sm = meth(tk, "set_timeScale", 1);
        if (sm) {
            float v = 0.35f;
            invoke1(sm, nullptr, &v);
        }
        LOGI("[mod] slow motion on (%.2f -> 0.35)", (double)g_ar.timescale_orig);
    } else if (g_ar.timescale_saved) {
        g_ar.timescale_saved = false;
        void *sm = meth(tk, "set_timeScale", 1);
        if (sm) {
            float v = g_ar.timescale_orig;
            invoke1(sm, nullptr, &v);
        }
        LOGI("[mod] slow motion off");
    }
}

/* --------------------------------- launch ----------------------------------- */
static void ar_launch_self(void) {
    void *pc = ar_pc();
    void *rb = ar_is_alive(pc) ? ar_fget_obj(pc, "Rigidbody") : nullptr;
    if (!ar_is_alive(rb)) {
        LOGW("[mod] launch: no Rigidbody");
        return;
    }
    ar_rb_set_vel(rb, v3(0.f, 22.f, 0.f));
    LOGI("[mod] launch");
}

/* ------------------------------- knock all ---------------------------------- */
static void ar_knock_all(void) {
    void *pc = ar_pc();
    if (!ar_is_alive(pc)) return;
    Vec3 origin = ar_tr_pos(ar_tr_of(pc));
    void *nk = ar_net_class();
    if (!nk) return;
    ArList players = ar_find(nk, 0);
    int n = 0;
    void *rk = ar_cls("UnityEngine.Rigidbody");
    for (int i = 0; i < players.n; i++) {
        void *p = ar_arr_at(players.arr, i);
        if (!ar_is_alive(p) || ar_net_is_local(p)) continue;
        void *rb = ar_fget_obj(p, "Rigidbody");
        if (!ar_is_alive(rb) && rk) rb = ar_get_comp(ar_go_of(p), rk);
        if (!ar_is_alive(rb)) continue;
        Vec3 hp = ar_head_pos(p);
        Vec3 d = v3_sub(hp, origin);
        d.y = 0.f;
        float l = v3_len(d);
        d = l > 0.01f ? v3_mul(d, 1.f / l) : v3(0, 0, 0);
        Vec3 vel = v3_add(v3_mul(d, 14.f), v3(0.f, 11.f, 0.f));
        ar_rb_set_vel(rb, vel);
        n++;
    }
    LOGI("[mod] Knock All: %d player(s) pushed", n);
}
