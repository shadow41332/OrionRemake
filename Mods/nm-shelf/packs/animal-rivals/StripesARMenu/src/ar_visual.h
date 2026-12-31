/* ar_visual.h - tracers, chams, HP labels, hitbox wireframes, titles. */
#pragma once

/* --------------------------------- team color -------------------------------- */
static float ar_read_team(void *player) {
    if (!ar_is_alive(player)) return 0.f;
    const char *names[] = {"get_TeamNumber", "get_Team", "get_TeamId", "get_TeamIndex", "get_PlayerTeam",
                           "get_CurrentTeam", "get_Side"};
    for (int i = 0; i < 7; i++) {
        void *m = meth(ar_obj_cls(player), names[i], 0);
        if (!m) continue;
        void *r = invoke0(m, player);
        if (!r) continue;
        const void *rt = g_api.method_get_return_type ? g_api.method_get_return_type(m) : nullptr;
        float v = 0.f;
        if (ar_num_from(r, rt, &v) && v != 0.f) return v;
    }
    const char *fields[] = {"_TeamNumber", "TeamNumber", "teamNumber", "_teamNumber", "TeamId", "teamId",
                            "TeamIndex", "teamIndex", "PlayerTeam", "playerTeam", "CurrentTeam", "currentTeam"};
    for (int i = 0; i < 12; i++) {
        if (!ar_fld_of(player, fields[i])) continue;
        float v = ar_fget_num(player, fields[i]);
        if (v != 0.f) return v;
    }
    return 0.f;
}

/* ------------------------------ visual materials ----------------------------- */
static void *ar_vis_shader_get(void) {
    if (g_ar.vis_shader && ar_is_alive(g_ar.vis_shader)) return g_ar.vis_shader;
    static const char *names[] = {"Universal Render Pipeline/Unlit", "Universal Render Pipeline/Unlit/Simple",
                                  "Unlit/Color", "Sprites/Default", "Standard"};
    for (int i = 0; i < 5; i++) {
        void *s = ar_shader_find(names[i]);
        if (s) {
            g_ar.vis_shader = s;
            LOGI("[+] visual shader: %s", names[i]);
            return s;
        }
    }
    return nullptr;
}
static void *g_ar_vis_mat[8];
static int g_ar_vis_mat_key[8];
static int g_ar_vis_mat_n = 0;
static void *ar_vis_mat(Color c) {
    int key = ((int)(c.r * 255.f) << 16) | ((int)(c.g * 255.f) << 8) | (int)(c.b * 255.f);
    for (int i = 0; i < g_ar_vis_mat_n; i++)
        if (g_ar_vis_mat_key[i] == key && ar_is_alive(g_ar_vis_mat[i])) return g_ar_vis_mat[i];
    void *sh = ar_vis_shader_get();
    if (!sh) return nullptr;
    void *mat = ar_material_new(sh);
    if (!mat) return nullptr;
    ar_mat_set_color(mat, "_BaseColor", c);
    ar_mat_set_color(mat, "_Color", c);
    ar_mat_set_float(mat, "_ZTest", 8.f);
    ar_mat_set_float(mat, "unity_GUIZTestMode", 8.f);
    ar_mat_set_float(mat, "_ZWrite", 0.f);
    ar_mat_set_float(mat, "_Cull", 0.f);
    void *sq = meth(ar_obj_cls(mat), "set_renderQueue", 1);
    if (sq) {
        int32_t q = 5000;
        invoke1(sq, mat, &q);
    }
    if (g_ar_vis_mat_n < 8) {
        g_ar_vis_mat[g_ar_vis_mat_n] = mat;
        g_ar_vis_mat_key[g_ar_vis_mat_n] = key;
        g_ar_vis_mat_n++;
    }
    return mat;
}
static void *ar_vis_hp_mat_get(void) {
    if (g_ar.vis_hp_mat && ar_is_alive(g_ar.vis_hp_mat)) return g_ar.vis_hp_mat;
    void *fk = ar_cls("UnityEngine.Font");
    if (!fk) return nullptr;
    void *font = nullptr;
    void *gm = ar_find_method(fk, "GetDefault", 0, "Font", "String", nullptr);
    if (gm) font = invoke0(gm, nullptr);
    if (!font) {
        void *m = meth(fk, "get_defaultFont", 0);
        if (m) font = invoke0(m, nullptr);
    }
    if (!ar_is_alive(font)) return nullptr;
    void *fmat = ar_fget_obj(font, "material");
    if (!fmat) fmat = ar_call0(font, "get_material");
    if (!ar_is_alive(fmat)) return nullptr;
    void *mk = ar_cls("UnityEngine.Material");
    if (!mk) return nullptr;
    void *mat = g_api.object_new(mk);
    if (!mat) return nullptr;
    const void *ct = find_overload(mk, ".ctor", 1, "UnityEngine.Material", nullptr, nullptr, nullptr);
    if (ct) invoke1(ct, mat, fmat);
    ar_mat_set_float(mat, "_ZTest", 8.f);
    ar_mat_set_float(mat, "unity_GUIZTestMode", 8.f);
    ar_mat_set_float(mat, "_ZWrite", 0.f);
    ar_mat_set_float(mat, "_Cull", 0.f);
    void *sq = meth(ar_obj_cls(mat), "set_renderQueue", 1);
    if (sq) {
        int32_t q = 5000;
        invoke1(sq, mat, &q);
    }
    g_ar.vis_hp_mat = mat;
    return mat;
}

/* ---------------------------------- visuals ---------------------------------- */
static void *ar_vis_root_get(void) {
    if (ar_is_alive(g_ar.vis_root)) return ar_tr_of(g_ar.vis_root);
    void *go = go_new("StripesARVisuals");
    g_ar.vis_root = go ? pin_obj(go) : nullptr;
    return g_ar.vis_root ? ar_tr_of(g_ar.vis_root) : nullptr;
}
static void ar_vis_target_clear(ArVisTarget *t) {
    for (int k = 0; k < t->chamN; k++) {
        if (ar_is_alive(t->chamR[k]) && ar_is_alive(t->chamOrig[k])) ar_rend_set_mat(t->chamR[k], t->chamOrig[k]);
        t->chamChanged[k] = false;
    }
    if (t->tracerGo && ar_is_alive(t->tracerGo)) ar_destroy(t->tracerGo);
    if (t->hpGo && ar_is_alive(t->hpGo)) ar_destroy(t->hpGo);
    memset(t, 0, sizeof(*t));
}
static void *ar_vis_new_line(const char *name, int points, float width, Color c) {
    void *go = go_new(name);
    if (!go) return nullptr;
    void *tr = ar_tr_of(go);
    void *root = ar_vis_root_get();
    if (root) ar_tr_set_parent(tr, root, false);
    void *lk = ar_cls("UnityEngine.LineRenderer");
    if (!lk) return go;
    void *line = ar_add_comp(go, lk);
    if (!ar_is_alive(line)) line = ar_get_comp(go, lk);
    if (!ar_is_alive(line)) return go;
    void *m;
    m = meth(ar_obj_cls(line), "set_useWorldSpace", 1);
    if (m) {
        bool t = true;
        invoke1(m, line, &t);
    }
    m = meth(ar_obj_cls(line), "set_positionCount", 1);
    if (m) invoke1(m, line, &points);
    m = meth(ar_obj_cls(line), "set_startWidth", 1);
    if (m) invoke1(m, line, &width);
    m = meth(ar_obj_cls(line), "set_endWidth", 1);
    if (m) invoke1(m, line, &width);
    int32_t corner = 2;
    m = meth(ar_obj_cls(line), "set_numCornerVertices", 1);
    if (m) invoke1(m, line, &corner);
    m = meth(ar_obj_cls(line), "set_numCapVertices", 1);
    if (m) invoke1(m, line, &corner);
    m = meth(ar_obj_cls(line), "set_startColor", 1);
    if (m) invoke1(m, line, &c);
    m = meth(ar_obj_cls(line), "set_endColor", 1);
    if (m) invoke1(m, line, &c);
    void *mat = ar_vis_mat(c);
    if (mat) ar_rend_set_mat(line, mat);
    /* stash line component on the transform's game object lookup later; return the GO and
     * fetch the component with ar_get_comp when needed. */
    return go;
}
static void *ar_line_comp(void *go) {
    if (!ar_is_alive(go)) return nullptr;
    void *lk = ar_cls("UnityEngine.LineRenderer");
    if (!lk) return nullptr;
    void *l = ar_get_comp(go, lk);
    if (ar_is_alive(l)) return l;
    /* GameObject.GetComponent does not match components on a parent, so this is the line itself. */
    return nullptr;
}
static void ar_vis_apply_chams(ArVisTarget *t, Color c) {
    if (!t->player) return;
    void *mat = ar_vis_mat(c);
    if (!mat) return;
    void *root = nullptr;
    const char *roots[] = {"networkRig", "playerAvatar", "avatar", "rig", "body", "playerBody"};
    for (int j = 0; j < 6 && !root; j++) {
        void *v = ar_fget_obj(t->player, roots[j]);
        if (ar_is_alive(v)) root = ar_go_of(v);
    }
    if (!root) root = ar_go_of(t->player);
    void *rk = ar_cls("UnityEngine.Renderer");
    if (!root || !rk) return;
    void *arr = ar_children_arr(root, rk, true);
    int n = ar_arr_len(arr);
    t->chamN = 0;
    for (int i = 0; i < n && t->chamN < AR_CHAM_MAX; i++) {
        void *r = ar_arr_at(arr, i);
        if (!ar_is_alive(r)) continue;
        char nm[96];
        ar_name_of(ar_go_of(r), nm, sizeof(nm));
        if (ar_renderer_excluded_name(nm)) continue;
        void *orig = ar_call0(r, "get_sharedMaterial");
        int idx = t->chamN++;
        t->chamR[idx] = r;
        t->chamOrig[idx] = orig;
        t->chamChanged[idx] = true;
        ar_rend_set_mat(r, mat);
    }
    t->lastCham = g_ar.frame;
}
static void ar_vis_reset_chams(ArVisTarget *t) {
    for (int k = 0; k < t->chamN; k++) {
        if (t->chamChanged[k] && ar_is_alive(t->chamR[k]) && ar_is_alive(t->chamOrig[k]))
            ar_rend_set_mat(t->chamR[k], t->chamOrig[k]);
        t->chamChanged[k] = false;
    }
    t->chamN = 0;
}
static void ar_vis_tracer_update(ArVisTarget *t, void *pc) {
    if (!t->tracerGo || !ar_is_alive(t->tracerGo)) {
        char nm[64];
        snprintf(nm, sizeof(nm), "StripesARTracer");
        t->tracerGo = ar_vis_new_line(nm, 2, 0.008f, rgba(1.f, 1.f, 1.f, 0.88f));
        t->tracer = ar_line_comp(t->tracerGo);
    }
    if (!ar_is_alive(t->tracer) || !ar_is_alive(t->player)) return;
    void *rh = ar_hand_transform(pc, false);
    if (!ar_is_alive(rh)) return;
    Vec3 origin = ar_tr_pos(rh);
    Vec3 dest = ar_head_pos(t->player);
    void *sp = meth(ar_obj_cls(t->tracer), "SetPosition", 2);
    if (!sp) return;
    int32_t i0 = 0, i1 = 1;
    invoke2(sp, t->tracer, &i0, &origin);
    invoke2(sp, t->tracer, &i1, &dest);
}
static void ar_vis_hp_update(ArVisTarget *t) {
    if (!t->hpGo || !ar_is_alive(t->hpGo)) {
        void *go = go_new("StripesARHp");
        if (!go) return;
        void *root = ar_vis_root_get();
        if (root) ar_tr_set_parent(ar_tr_of(go), root, false);
        t->hpGo = go;
        void *tk = ar_cls("UnityEngine.TextMesh");
        if (tk) {
            void *tm = ar_add_comp(go, tk);
            if (!ar_is_alive(tm)) tm = ar_get_comp(go, tk);
            if (ar_is_alive(tm)) {
                t->hpText = tm;
                void *m;
                m = meth(ar_obj_cls(tm), "set_fontSize", 1);
                if (m) {
                    int32_t fs = 64;
                    invoke1(m, tm, &fs);
                }
                m = meth(ar_obj_cls(tm), "set_characterSize", 1);
                if (m) {
                    float cs = 0.032f;
                    invoke1(m, tm, &cs);
                }
                m = meth(ar_obj_cls(tm), "set_anchor", 1);
                if (m) {
                    int32_t a = 7;
                    invoke1(m, tm, &a);
                }
                m = meth(ar_obj_cls(tm), "set_alignment", 1);
                if (m) {
                    int32_t a = 1;
                    invoke1(m, tm, &a);
                }
                m = meth(ar_obj_cls(tm), "set_richText", 1);
                if (m) {
                    bool f = false;
                    invoke1(m, tm, &f);
                }
                void *rend = ar_get_comp(go, ar_cls("UnityEngine.Renderer"));
                if (ar_is_alive(rend)) {
                    t->hpRend = rend;
                    void *mat = ar_vis_hp_mat_get();
                    if (mat) ar_rend_set_mat(rend, mat);
                }
            }
        }
    }
    if (!ar_is_alive(t->hpText) || !ar_is_alive(t->player)) return;
    if (g_ar.frame - t->hpFrame < 12) return;
    t->hpFrame = g_ar.frame;
    float hp = ar_read_health(t->player);
    char buf[48];
    if (hp < 0.f || !isfinite(hp)) snprintf(buf, sizeof(buf), "HP: ?");
    else {
        int ih = (int)(hp + 0.5f);
        if (fabsf(hp - (float)ih) < 0.05f) snprintf(buf, sizeof(buf), "HP: %d", ih);
        else snprintf(buf, sizeof(buf), "HP: %.1f", hp);
    }
    void *st = meth(ar_obj_cls(t->hpText), "set_text", 1);
    if (st) invoke1(st, t->hpText, g_api.string_new(buf));
    Vec3 p = ar_head_pos(t->player);
    ar_tr_set_pos(ar_tr_of(t->hpGo), v3(p.x, p.y + 0.35f, p.z));
    void *pc = ar_pc();
    void *cam = ar_cam_of(pc);
    if (ar_is_alive(cam)) ar_tr_set_rot(ar_tr_of(t->hpGo), ar_tr_rot(cam));
    void *rend = meth(ar_obj_cls(t->hpText), "set_color", 1);
    if (rend) {
        float frac = hp < 0.f ? 1.f : clampf(hp / 200.f, 0.f, 1.f);
        Color c = rgba(1.f - frac * 0.9f, 0.15f + frac * 0.85f, 0.15f, 1.f);
        invoke1(rend, t->hpText, &c);
    }
}
/* Wireframe boxes for Show Hitboxes (one per visible target slot). */
static void *g_ar_hb_go[AR_VIS_MAX];
static void *g_ar_hb_line[AR_VIS_MAX];
static void ar_vis_wires_clear(void) {
    for (int i = 0; i < AR_VIS_MAX; i++) {
        if (g_ar_hb_go[i] && ar_is_alive(g_ar_hb_go[i])) ar_destroy(g_ar_hb_go[i]);
        g_ar_hb_go[i] = nullptr;
        g_ar_hb_line[i] = nullptr;
    }
}
static bool ar_vis_wire_make(int k) {
    void *go = go_new("StripesARHitbox");
    if (!go) return false;
    void *root = ar_vis_root_get();
    if (root) ar_tr_set_parent(ar_tr_of(go), root, false);
    void *lk = ar_cls("UnityEngine.LineRenderer");
    if (!lk) return false;
    void *line = ar_add_comp(go, lk);
    if (!ar_is_alive(line)) line = ar_get_comp(go, lk);
    if (!ar_is_alive(line)) return false;
    Color c = rgba(1.f, 0.9f, 0.1f, 1.f);
    void *m;
    m = meth(ar_obj_cls(line), "set_useWorldSpace", 1);
    if (m) {
        bool tt = true;
        invoke1(m, line, &tt);
    }
    m = meth(ar_obj_cls(line), "set_positionCount", 1);
    if (m) {
        int32_t pcnt = 24;
        invoke1(m, line, &pcnt);
    }
    m = meth(ar_obj_cls(line), "set_startWidth", 1);
    if (m) {
        float w = 0.012f;
        invoke1(m, line, &w);
    }
    m = meth(ar_obj_cls(line), "set_endWidth", 1);
    if (m) {
        float w = 0.012f;
        invoke1(m, line, &w);
    }
    m = meth(ar_obj_cls(line), "set_startColor", 1);
    if (m) invoke1(m, line, &c);
    m = meth(ar_obj_cls(line), "set_endColor", 1);
    if (m) invoke1(m, line, &c);
    void *mat = ar_vis_mat(c);
    if (mat) ar_rend_set_mat(line, mat);
    g_ar_hb_go[k] = go;
    g_ar_hb_line[k] = line;
    return true;
}
static void ar_vis_wires_tick(void) {
    bool on = g_mods[M_VIS_SHOW_HITBOXES].enabled;
    if (!on) {
        if (g_ar_hb_line[0]) ar_vis_wires_clear();
        g_ar.prev_hitboxes = false;
        return;
    }
    g_ar.prev_hitboxes = true;
    if ((g_ar.frame % 3) != 0) return;
    for (int k = 0; k < AR_VIS_MAX; k++) {
        ArVisTarget *t = &g_ar.vis[k];
        bool live = t->used && ar_is_alive(t->player);
        if (!live) {
            if (g_ar_hb_go[k] && ar_is_alive(g_ar_hb_go[k])) ar_go_set_active(g_ar_hb_go[k], false);
            continue;
        }
        if (!g_ar_hb_line[k] || !ar_is_alive(g_ar_hb_line[k])) {
            if (!ar_vis_wire_make(k)) continue;
        }
        void *line = g_ar_hb_line[k];
        if (g_ar_hb_go[k] && ar_is_alive(g_ar_hb_go[k]) && !ar_go_active(g_ar_hb_go[k]))
            ar_go_set_active(g_ar_hb_go[k], true);
        Vec3 o = ar_tr_pos(ar_tr_of(t->player));
        Vec3 ctr = v3(o.x, o.y + 0.9f, o.z);
        float ex = 0.5f, ey = 0.9f, ez = 0.5f;
        Vec3 corners[8] = {
            v3(ctr.x - ex, ctr.y - ey, ctr.z - ez), v3(ctr.x + ex, ctr.y - ey, ctr.z - ez),
            v3(ctr.x + ex, ctr.y - ey, ctr.z + ez), v3(ctr.x - ex, ctr.y - ey, ctr.z + ez),
            v3(ctr.x - ex, ctr.y + ey, ctr.z - ez), v3(ctr.x + ex, ctr.y + ey, ctr.z - ez),
            v3(ctr.x + ex, ctr.y + ey, ctr.z + ez), v3(ctr.x - ex, ctr.y + ey, ctr.z + ez),
        };
        static const int edges[12][2] = {{0, 1}, {1, 2}, {2, 3}, {3, 0}, {4, 5}, {5, 6},
                                         {6, 7}, {7, 4}, {0, 4}, {1, 5}, {2, 6}, {3, 7}};
        void *sp = meth(ar_obj_cls(line), "SetPosition", 2);
        if (!sp) continue;
        int32_t pi = 0;
        for (int e = 0; e < 12; e++) {
            int32_t a = pi++;
            invoke2(sp, line, &a, &corners[edges[e][0]]);
            int32_t b = pi++;
            invoke2(sp, line, &b, &corners[edges[e][1]]);
        }
    }
}

static void ar_vis_clear_all(void) {
    for (int i = 0; i < AR_VIS_MAX; i++) ar_vis_target_clear(&g_ar.vis[i]);
    if (ar_is_alive(g_ar.vis_root)) ar_go_set_active(g_ar.vis_root, false);
}
static void ar_visuals_tick(void) {
    bool tracers = g_mods[M_VIS_TRACERS].enabled;
    bool chams = g_mods[M_VIS_CHAMS].enabled;
    bool showhp = g_mods[M_VIS_SHOW_HP].enabled;
    bool hbvis = g_mods[M_VIS_SHOW_HITBOXES].enabled;
    bool any = tracers || chams || showhp || hbvis;
    static bool prev_any = false;
    if (!any) {
        if (prev_any) {
            ar_vis_clear_all();
            LOGI("[mod] visuals cleared");
        }
        prev_any = false;
        g_ar.prev_tracers = g_ar.prev_chams = g_ar.prev_hp = g_ar.prev_hbvis = false;
        return;
    }
    if (tracers != g_ar.prev_tracers || chams != g_ar.prev_chams || showhp != g_ar.prev_hp ||
        hbvis != g_ar.prev_hbvis) {
        /* toggle changed: drop stale per-target extras for the disabled feature */
        for (int i = 0; i < AR_VIS_MAX; i++) {
            ArVisTarget *t = &g_ar.vis[i];
            if (!t->used) continue;
            if (!tracers && t->tracerGo) {
                if (ar_is_alive(t->tracerGo)) ar_destroy(t->tracerGo);
                t->tracerGo = nullptr;
                t->tracer = nullptr;
            }
            if (!showhp && t->hpGo) {
                if (ar_is_alive(t->hpGo)) ar_destroy(t->hpGo);
                t->hpGo = nullptr;
                t->hpText = nullptr;
                t->hpRend = nullptr;
            }
            if (!chams) ar_vis_reset_chams(t);
        }
        g_ar.prev_tracers = tracers;
        g_ar.prev_chams = chams;
        g_ar.prev_hp = showhp;
        g_ar.prev_hbvis = hbvis;
    }
    prev_any = true;
    void *root = ar_vis_root_get();
    if (root && g_ar.vis_root) ar_go_set_active(g_ar.vis_root, true);
    void *pc = ar_pc();
    void *nk = ar_net_class();
    if (!nk) return;
    void *local = ar_is_alive(g_ar.net_local) ? g_ar.net_local : ar_local_net_refresh();
    bool rescan = (g_ar.frame - g_ar.last_vis_scan >= 360);
    if (rescan) {
        g_ar.last_vis_scan = g_ar.frame;
        ArList players = ar_find(nk, 0);
        bool seen[AR_VIS_MAX];
        memset(seen, 0, sizeof(seen));
        float lteam = ar_read_team(local);
        for (int i = 0; i < players.n; i++) {
            void *p = ar_arr_at(players.arr, i);
            if (!ar_is_alive(p) || (local && p == local)) continue;
            int slot = -1;
            for (int k = 0; k < AR_VIS_MAX; k++) {
                if (g_ar.vis[k].used && g_ar.vis[k].player == p) {
                    slot = k;
                    break;
                }
            }
            if (slot < 0) {
                for (int k = 0; k < AR_VIS_MAX; k++) {
                    if (!g_ar.vis[k].used) {
                        slot = k;
                        memset(&g_ar.vis[k], 0, sizeof(g_ar.vis[k]));
                        g_ar.vis[k].used = true;
                        g_ar.vis[k].player = p;
                        g_ar.vis[k].lastCham = -1000;
                        break;
                    }
                }
            }
            if (slot < 0) continue;
            seen[slot] = true;
            ArVisTarget *t = &g_ar.vis[slot];
            t->player = p;
            float tteam = ar_read_team(p);
            Color col;
            if (lteam == 0.f || tteam == 0.f) col = rgba(1.f, 1.f, 1.f, 0.88f);
            else if (lteam == tteam) col = rgba(0.10f, 1.0f, 0.20f, 0.88f);
            else col = rgba(1.0f, 0.08f, 0.08f, 0.88f);
            if (tracers) {
                Color tc = col;
                t->hpFrame = t->hpFrame;
                (void)tc;
                ar_vis_tracer_update(t, pc);
            }
            if (chams) {
                if (g_ar.frame - t->lastCham >= 240 || t->chamN == 0) {
                    ar_vis_reset_chams(t);
                    ar_vis_apply_chams(t, col);
                }
            }
            if (showhp) ar_vis_hp_update(t);
        }
        for (int k = 0; k < AR_VIS_MAX; k++) {
            if (g_ar.vis[k].used && !seen[k] && (!ar_is_alive(g_ar.vis[k].player) || rescan)) {
                /* keep targets that are simply not listed this scan only if still alive */
                if (!ar_is_alive(g_ar.vis[k].player)) ar_vis_target_clear(&g_ar.vis[k]);
            }
        }
    }
    if (tracers && (g_ar.frame % 3) == 0) {
        for (int k = 0; k < AR_VIS_MAX; k++) {
            ArVisTarget *t = &g_ar.vis[k];
            if (t->used && ar_is_alive(t->player)) ar_vis_tracer_update(t, pc);
        }
    }
    if (showhp) {
        for (int k = 0; k < AR_VIS_MAX; k++) {
            ArVisTarget *t = &g_ar.vis[k];
            if (t->used && ar_is_alive(t->player)) ar_vis_hp_update(t);
        }
    }
}

/* ---------------------------------- titles ----------------------------------- */
#define AR_TN(n) n,
static const char *g_ar_title_names[AR_TITLE_COUNT] = {AR_TITLE_LIST(AR_TN)};
#undef AR_TN

static bool ar_parse_hex_color(const char *s, Color *out) {
    if (!s) return false;
    while (*s == ' ' || *s == '#') s++;
    size_t len = strlen(s);
    if (len < 6) return false;
    unsigned int v = 0;
    for (int i = 0; i < 6; i++) {
        char ch = s[i];
        v <<= 4;
        if (ch >= '0' && ch <= '9') v |= (unsigned int)(ch - '0');
        else if (ch >= 'a' && ch <= 'f') v |= (unsigned int)(ch - 'a' + 10);
        else if (ch >= 'A' && ch <= 'F') v |= (unsigned int)(ch - 'A' + 10);
        else return false;
    }
    out->r = (float)((v >> 16) & 0xFF) / 255.f;
    out->g = (float)((v >> 8) & 0xFF) / 255.f;
    out->b = (float)(v & 0xFF) / 255.f;
    out->a = 1.f;
    return true;
}
static void ar_title_apply(int idx) {
    if (idx < 0) idx = 0;
    if (idx >= AR_TITLE_COUNT) idx = AR_TITLE_COUNT - 1;
    void *local = ar_is_alive(g_ar.net_local) ? g_ar.net_local : ar_local_net_refresh();
    if (!ar_is_alive(local)) return;
    const char *title = g_ar_title_names[idx];
    int lvl = idx + 1;
    int32_t xp = 0;
    void *pm = ar_cls("ARProgressionManager");
    if (pm) {
        const void *gm = ar_find_method(pm, "GetLevel", 1, "Int32", "Int32", nullptr);
        if (!gm) gm = meth(pm, "GetLevel", 1);
        if (gm) {
            int32_t lo = 0, hi = 1000000000;
            for (int it = 0; it < 40 && lo < hi; it++) {
                int32_t mid = lo + (hi - lo) / 2;
                int32_t lv = r_i32(invoke1(gm, nullptr, &mid));
                if (lv >= lvl) hi = mid;
                else lo = mid + 1;
            }
            xp = lo;
        }
    }
    void *sm = meth(ar_obj_cls(local), "set_XP", 1);
    if (sm) {
        int32_t v = xp;
        invoke1(sm, local, &v);
    }
    /* Gradient + rank text. */
    void *pk = ar_cls("GradientPalette");
    if (pk) {
        void *by = ar_sget_obj(pk, "ByLevel");
        if (by) {
            const void *gi = ar_find_method(ar_obj_cls(by), "get_Item", 1, nullptr, "Int32", nullptr);
            if (gi) {
                int32_t l = lvl;
                void *entry = invoke1(gi, by, &l);
                Color cc[4];
                const char *cn[4] = {"<TopLeft>k__BackingField", "<TopRight>k__BackingField",
                                     "<BottomLeft>k__BackingField", "<BottomRight>k__BackingField"};
                bool ok = entry != nullptr;
                for (int i = 0; i < 4 && ok; i++) {
                    char hx[32];
                    ar_str_read(ar_fget_obj(entry, cn[i]), hx, sizeof(hx));
                    if (!ar_parse_hex_color(hx, &cc[i])) ok = false;
                }
                void *vgk = ar_cls("TMPro.VertexGradient");
                void *vg = (ok && vgk) ? g_api.object_new(vgk) : nullptr;
                if (vg && g_api.field_set_value) {
                    void *f;
                    const char *fn[4] = {"topLeft", "topRight", "bottomLeft", "bottomRight"};
                    for (int i = 0; i < 4; i++) {
                        f = fld(vgk, fn[i]);
                        if (f) g_api.field_set_value(vg, f, &cc[i]);
                    }
                }
                const char *tf[] = {"textRank", "worldRank"};
                for (int i = 0; i < 2; i++) {
                    void *txt = ar_fget_obj(local, tf[i]);
                    if (!ar_is_alive(txt)) continue;
                    void *st = ar_find_method(ar_obj_cls(txt), "set_text", 1, nullptr, "String", nullptr);
                    if (st) invoke1(st, txt, g_api.string_new(title));
                    if (vg) {
                        void *em = ar_find_method(ar_obj_cls(txt), "set_enableVertexGradient", 1, nullptr, "Boolean", nullptr);
                        if (em) {
                            bool t = true;
                            invoke1(em, txt, &t);
                        }
                        void *cg = ar_find_method(ar_obj_cls(txt), "set_colorGradient", 1, nullptr, "VertexGradient", nullptr);
                        void *raw = g_api.object_unbox ? g_api.object_unbox(vg) : nullptr;
                        if (cg && raw) invoke1(cg, txt, raw);
                    }
                }
            }
        }
    }
    void *gxm = meth(ar_obj_cls(local), "get_XP", 0);
    int32_t cur = gxm ? r_i32(invoke0(gxm, local)) : -1;
    if (sm && cur != xp) {
        int32_t v = xp;
        invoke1(sm, local, &v);
    }
    LOGI("[mod] title -> %s (level %d, xp=%d%s)", title, lvl, xp, sm ? "" : " [set_XP missing]");
}
static void ar_titles_tick(void) {
    if (g_ar.title_pending > 0) {
        int idx = g_ar.title_pending - 1;
        g_ar.title_pending = 0;
        ar_title_apply(idx);
    }
    if (g_mods[M_TITLE_SPAM].enabled) {
        long long now = mono_ns();
        if (now - g_ar.last_title_spam >= 120000000LL) {
            g_ar.last_title_spam = now;
            g_ar.title_spam_idx = (g_ar.title_spam_idx + 1) % AR_TITLE_COUNT;
            ar_title_apply(g_ar.title_spam_idx);
        }
    }
}
