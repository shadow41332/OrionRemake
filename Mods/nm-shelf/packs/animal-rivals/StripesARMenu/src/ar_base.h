/* ar_base.h - IL2CPP helpers, replace-only code patches, shared engine state.
 * Part of Stripes AR Menu (Animal Rivals native port of AnimalRivalsMenu.js). */
#pragma once

/* ------------------------------- type names -------------------------------- */
static void ar_type_name(const void *type, char *out, size_t cap) {
    out[0] = 0;
    if (!type || !g_api.type_get_name) return;
    const char *n = g_api.type_get_name(type);
    if (n) snprintf(out, cap, "%s", n);
    if (n && g_api.free_fn) g_api.free_fn((void *)n);
}
static bool ar_type_has(const void *type, const char *needle) {
    char tn[96] = {0};
    ar_type_name(type, tn, sizeof(tn));
    return strstr(tn, needle) != nullptr;
}
/* Reads a boxed number using the declared return type. Never reinterprets a
 * struct/class as a float. Returns false when the type is not numeric. */
static bool ar_num_from(void *r, const void *type, float *out) {
    if (!r || !out || !type) return false;
    void *raw = g_api.object_unbox ? g_api.object_unbox(r) : nullptr;
    if (!raw) return false;
    char tn[64] = {0};
    ar_type_name(type, tn, sizeof(tn));
    if (strstr(tn, "Single")) {
        *out = *(float *)raw;
        return true;
    }
    if (strstr(tn, "Double")) {
        *out = (float)*(double *)raw;
        return true;
    }
    if (strstr(tn, "Boolean")) {
        *out = *(uint8_t *)raw ? 1.f : 0.f;
        return true;
    }
    if (strstr(tn, "Byte") || strstr(tn, "SByte")) {
        *out = (float)*(uint8_t *)raw;
        return true;
    }
    if (strstr(tn, "Int16") || strstr(tn, "UInt16")) {
        *out = (float)*(int16_t *)raw;
        return true;
    }
    if (strstr(tn, "Int64") || strstr(tn, "UInt64")) {
        *out = (float)*(int64_t *)raw;
        return true;
    }
    if (strstr(tn, "Int32") || strstr(tn, "UInt32")) {
        *out = (float)*(int32_t *)raw;
        return true;
    }
    return false;
}

/* ------------------------------- patch engine ------------------------------- */
/* Replace-only patches: the first two AArch64 words of a compiled method are
 * replaced with `ret` / `mov w0,#imm; ret` / `fmov s0,wzr; ret` after mprotect.
 * The original 8 bytes are kept and restored when the owning mod turns off. */
enum { AR_RET_VOID = 0, AR_RET_FALSE, AR_RET_TRUE, AR_RET_ZERO };
#define AR_PATCH_MAX 192
struct ArPatch {
    const void *m;
    uint32_t orig[2];
    bool saved;
    bool active;
};
static ArPatch g_ar_patches[AR_PATCH_MAX];
static int g_ar_patch_n = 0;

static bool ar_mem_write(void *dst, const void *src, size_t len) {
    long ps = sysconf(_SC_PAGESIZE);
    if (ps <= 0) ps = 4096;
    uintptr_t lo = (uintptr_t)dst & ~(uintptr_t)(ps - 1);
    uintptr_t hi = ((uintptr_t)dst + len + (uintptr_t)ps - 1) & ~(uintptr_t)(ps - 1);
    if (mprotect((void *)lo, (size_t)(hi - lo), PROT_READ | PROT_WRITE | PROT_EXEC) != 0) return false;
    memcpy(dst, src, len);
    __builtin___clear_cache((char *)dst, (char *)dst + len);
    mprotect((void *)lo, (size_t)(hi - lo), PROT_READ | PROT_EXEC);
    return true;
}
static void *ar_method_code(const void *m) {
    void *code = nullptr;
    if (!m) return nullptr;
    memcpy(&code, m, sizeof(code));
    return code;
}
static int ar_method_ret_zero_kind(const void *m) {
    if (!m || !g_api.method_get_return_type) return 0;
    const void *rt = g_api.method_get_return_type(m);
    char tn[64] = {0};
    ar_type_name(rt, tn, sizeof(tn));
    if (strstr(tn, "Single")) return 1;
    if (strstr(tn, "Double")) return 2;
    return 0;
}
static ArPatch *ar_patch_slot(const void *m) {
    if (!m) return nullptr;
    for (int i = 0; i < g_ar_patch_n; i++)
        if (g_ar_patches[i].m == m) return &g_ar_patches[i];
    if (g_ar_patch_n >= AR_PATCH_MAX) return nullptr;
    ArPatch *p = &g_ar_patches[g_ar_patch_n++];
    memset(p, 0, sizeof(*p));
    p->m = m;
    return p;
}
static bool ar_patch_apply(const void *m, int retk) {
    if (!m) return false;
    ArPatch *p = ar_patch_slot(m);
    if (!p) return false;
    if (p->active) return true;
    void *code = ar_method_code(m);
    if (!code) return false;
    if (!p->saved) {
        memcpy(p->orig, code, 8);
        p->saved = true;
    }
    uint32_t buf[2] = {p->orig[0], p->orig[1]};
    if (retk == AR_RET_VOID) {
        buf[0] = 0xD65F03C0u; /* ret */
    } else if (retk == AR_RET_FALSE) {
        buf[0] = 0x52800000u; /* mov w0, #0 */
        buf[1] = 0xD65F03C0u;
    } else if (retk == AR_RET_TRUE) {
        buf[0] = 0x52800020u; /* mov w0, #1 */
        buf[1] = 0xD65F03C0u;
    } else {
        int zk = ar_method_ret_zero_kind(m);
        buf[0] = zk == 0 ? 0x52800000u : (zk == 1 ? 0x1E2703E0u : 0x9E2703E0u);
        buf[1] = 0xD65F03C0u;
    }
    if (!ar_mem_write(code, buf, 8)) return false;
    p->active = true;
    return true;
}
static void ar_patch_restore(const void *m) {
    ArPatch *p = ar_patch_slot(m);
    if (!p || !p->active || !p->saved) return;
    void *code = ar_method_code(m);
    if (code && ar_mem_write(code, p->orig, 8)) p->active = false;
}

/* --------------------------- IL2CPP object helpers --------------------------- */
static void *ar_cls(const char *full) { return find_class_any(full); }
static void *ar_obj_cls(void *o) { return (o && g_api.object_get_class) ? g_api.object_get_class(o) : nullptr; }
static void *ar_type_of(void *klass) {
    if (!klass || !g_api.class_get_type || !g_api.type_get_object) return nullptr;
    return g_api.type_get_object(g_api.class_get_type(klass));
}
static void ar_str_read(void *s, char *out, size_t cap) {
    if (!out || cap == 0) return;
    out[0] = 0;
    if (!s) return;
    int32_t len = *(int32_t *)((uint8_t *)s + 0x10);
    if (len < 0) len = 0;
    const uint16_t *chars = (const uint16_t *)((uint8_t *)s + 0x14);
    size_t i = 0;
    for (; i < (size_t)len && i + 1 < cap; i++) out[i] = (chars[i] && chars[i] < 0x80) ? (char)chars[i] : '?';
    out[i] = 0;
}
static void *ar_call(void *obj, const char *name, int argc, void **args) {
    if (!obj) return nullptr;
    void *m = meth(ar_obj_cls(obj), name, argc);
    return m ? invoke_m(m, obj, args) : nullptr;
}
static void *ar_call0(void *obj, const char *name) { return ar_call(obj, name, 0, nullptr); }
static void *ar_call1(void *obj, const char *name, void *a0) {
    void *p[1] = {a0};
    return ar_call(obj, name, 1, p);
}
static bool ar_has(void *obj, const char *name, int argc) { return obj && meth(ar_obj_cls(obj), name, argc) != nullptr; }

static void ar_name_of(void *o, char *out, size_t cap) {
    if (out && cap) out[0] = 0;
    if (!o) return;
    void *s = ar_call0(o, "get_name");
    if (s) ar_str_read(s, out, cap);
}

/* Instance fields. */
static void *ar_fld_of(void *obj, const char *field) { return obj ? fld(ar_obj_cls(obj), field) : nullptr; }
static bool ar_fget_bool(void *obj, const char *field) {
    void *f = ar_fld_of(obj, field);
    if (!f || !g_api.field_get_value) return false;
    uint8_t v = 0;
    g_api.field_get_value(obj, f, &v);
    return v != 0;
}
static void *ar_fget_obj(void *obj, const char *field) {
    void *f = ar_fld_of(obj, field);
    if (!f || !g_api.field_get_value) return nullptr;
    void *v = nullptr;
    g_api.field_get_value(obj, f, &v);
    return v;
}
static float ar_fget_num(void *obj, const char *field) {
    void *f = ar_fld_of(obj, field);
    if (!f || !g_api.field_get_value) return 0.f;
    char tn[64] = {0};
    if (g_api.field_get_type) ar_type_name(g_api.field_get_type(f), tn, sizeof(tn));
    if (strstr(tn, "Single")) {
        float v = 0.f;
        g_api.field_get_value(obj, f, &v);
        return v;
    }
    if (strstr(tn, "Double")) {
        double v = 0.0;
        g_api.field_get_value(obj, f, &v);
        return (float)v;
    }
    if (strstr(tn, "Int64") || strstr(tn, "UInt64")) {
        int64_t v = 0;
        g_api.field_get_value(obj, f, &v);
        return (float)v;
    }
    if (strstr(tn, "Boolean")) {
        uint8_t v = 0;
        g_api.field_get_value(obj, f, &v);
        return v ? 1.f : 0.f;
    }
    if (strstr(tn, "Int16") || strstr(tn, "UInt16")) {
        int16_t v = 0;
        g_api.field_get_value(obj, f, &v);
        return (float)v;
    }
    if (strstr(tn, "Byte") || strstr(tn, "SByte")) {
        uint8_t v = 0;
        g_api.field_get_value(obj, f, &v);
        return (float)v;
    }
    int32_t v = 0;
    g_api.field_get_value(obj, f, &v);
    return (float)v;
}
static bool ar_fset_num(void *obj, const char *field, float x) {
    void *f = ar_fld_of(obj, field);
    if (f && g_api.field_set_value) {
        char tn[64] = {0};
        if (g_api.field_get_type) ar_type_name(g_api.field_get_type(f), tn, sizeof(tn));
        if (strstr(tn, "Single")) {
            g_api.field_set_value(obj, f, &x);
        } else if (strstr(tn, "Double")) {
            double v = (double)x;
            g_api.field_set_value(obj, f, &v);
        } else if (strstr(tn, "Int64") || strstr(tn, "UInt64")) {
            int64_t v = (int64_t)x;
            g_api.field_set_value(obj, f, &v);
        } else if (strstr(tn, "Boolean")) {
            uint8_t v = x != 0.f ? 1 : 0;
            g_api.field_set_value(obj, f, &v);
        } else if (strstr(tn, "Int16") || strstr(tn, "UInt16")) {
            int16_t v = (int16_t)x;
            g_api.field_set_value(obj, f, &v);
        } else if (strstr(tn, "Byte") || strstr(tn, "SByte")) {
            uint8_t v = (uint8_t)x;
            g_api.field_set_value(obj, f, &v);
        } else {
            int32_t v = (int32_t)x;
            g_api.field_set_value(obj, f, &v);
        }
        return true;
    }
    /* Property fallback: set_<field>. */
    if (!obj) return false;
    char sm[96];
    snprintf(sm, sizeof(sm), "set_%s", field);
    void *m = meth(ar_obj_cls(obj), sm, 1);
    if (!m) return false;
    const void *pt = g_api.method_get_param ? g_api.method_get_param(m, 0) : nullptr;
    if (ar_type_has(pt, "Single") || ar_type_has(pt, "Double")) {
        invoke1(m, obj, &x);
    } else {
        int32_t v = (int32_t)x;
        invoke1(m, obj, &v);
    }
    return true;
}
static bool ar_fset_bool(void *obj, const char *field, bool val) {
    uint8_t v = val ? 1 : 0;
    void *f = ar_fld_of(obj, field);
    if (f && g_api.field_set_value) {
        g_api.field_set_value(obj, f, &v);
        return true;
    }
    return ar_fset_num(obj, field, val ? 1.f : 0.f);
}

/* Static fields. */
static void *ar_sget_obj(void *klass, const char *field) {
    void *f = klass ? fld(klass, field) : nullptr;
    if (!f || !g_api.field_static_get_value) return nullptr;
    void *v = nullptr;
    g_api.field_static_get_value(f, &v);
    return v;
}
static bool ar_sset_bool(void *klass, const char *field, bool val) {
    void *f = klass ? fld(klass, field) : nullptr;
    if (!f || !g_api.field_static_set_value) return false;
    uint8_t v = val ? 1 : 0;
    g_api.field_static_set_value(f, &v);
    return true;
}
static float ar_sget_num(void *klass, const char *field) {
    void *f = klass ? fld(klass, field) : nullptr;
    if (!f || !g_api.field_static_get_value) return 0.f;
    char tn[64] = {0};
    if (g_api.field_get_type) ar_type_name(g_api.field_get_type(f), tn, sizeof(tn));
    if (strstr(tn, "Single")) {
        float v = 0.f;
        g_api.field_static_get_value(f, &v);
        return v;
    }
    int32_t v = 0;
    g_api.field_static_get_value(f, &v);
    return (float)v;
}

/* Method search with return-type / parameter-type filtering. */
static void *ar_find_method(void *klass, const char *name, int argc, const char *ret_type, const char *p0,
                            const char *p1) {
    if (!klass || !g_api.class_get_methods) return nullptr;
    void *iter = nullptr;
    const void *m;
    while ((m = g_api.class_get_methods(klass, &iter)) != nullptr) {
        const char *mn = g_api.method_get_name(m);
        if (!mn || strcmp(mn, name) != 0) continue;
        if (g_api.method_get_param_count(m) != argc) continue;
        if (ret_type && g_api.method_get_return_type && !ar_type_has(g_api.method_get_return_type(m), ret_type))
            continue;
        if (p0 && argc >= 1 && !type_name_is(g_api.method_get_param(m, 0), p0)) continue;
        if (p1 && argc >= 2 && !type_name_is(g_api.method_get_param(m, 1), p1)) continue;
        return (void *)m;
    }
    return nullptr;
}
/* ------------------------------ Unity helpers ------------------------------- */
static void *k_ar_object = nullptr, *k_ar_go = nullptr, *k_ar_component = nullptr, *k_ar_transform = nullptr;
static void *k_ar_resources = nullptr, *k_ar_camera = nullptr, *k_ar_quaternion = nullptr, *k_ar_shader = nullptr;
static void *k_ar_material = nullptr, *k_ar_debug = nullptr;
static const void *m_ar_native_alive = nullptr, *m_ar_destroy = nullptr, *m_ar_instantiate = nullptr;
static const void *m_ar_find_by_type2 = nullptr, *m_ar_find_by_type3 = nullptr, *m_ar_find_of_type = nullptr;
static const void *m_ar_find_assets = nullptr, *m_ar_go_ctor = nullptr, *m_ar_primitive = nullptr;
static const void *m_ar_q_euler = nullptr, *m_ar_q_mul = nullptr, *m_ar_q_fromto = nullptr, *m_ar_q_look = nullptr;
static const void *m_ar_q_ident = nullptr;

static bool ar_is_alive(void *o) {
    if (!o) return false;
    if (m_ar_native_alive) {
        void *r = invoke1(m_ar_native_alive, nullptr, o);
        /* No answer counts as dead: calling into a dead Unity object crashes. */
        if (!r || !r_bool(r)) return false;
    }
    return true;
}
struct ArList {
    void *arr;
    int n;
};
static int ar_arr_len(void *arr) { return (arr && g_api.array_length) ? g_api.array_length(arr) : 0; }
static void *ar_arr_at(void *arr, int i) {
    if (!arr || i < 0 || i >= ar_arr_len(arr)) return nullptr;
    return ((void **)((uint8_t *)arr + 0x20))[i];
}
/* mode: 0 = active scene objects, 1 = include inactive, 2 = loaded assets. */
static ArList ar_find(void *klass, int mode) {
    ArList l = {nullptr, 0};
    void *type = ar_type_of(klass);
    if (!type) return l;
    void *arr = nullptr;
    if (mode == 2) {
        if (m_ar_find_assets) arr = invoke1(m_ar_find_assets, nullptr, type);
    } else if (mode == 1 && m_ar_find_by_type3) {
        int32_t inc = 1, sort = 0;
        void *p[3] = {type, &inc, &sort};
        arr = invoke_m(m_ar_find_by_type3, nullptr, p);
    }
    if (!arr && m_ar_find_by_type2) {
        int32_t sort = 0;
        arr = invoke2(m_ar_find_by_type2, nullptr, type, &sort);
    }
    if (!arr && m_ar_find_of_type) arr = invoke1(m_ar_find_of_type, nullptr, type);
    l.arr = arr;
    l.n = ar_arr_len(arr);
    return l;
}
static void ar_go_set_active(void *go, bool on) {
    if (!go) return;
    void *m = meth(ar_obj_cls(go), "SetActive", 1);
    if (m) invoke1(m, go, &on);
}
static bool ar_go_active(void *go) {
    if (!go) return false;
    void *m = meth(ar_obj_cls(go), "get_activeInHierarchy", 0);
    return m && r_bool(invoke0(m, go));
}
static void *ar_go_of(void *o) {
    if (!o) return nullptr;
    void *go = ar_call0(o, "get_gameObject");
    return go ? go : o;
}
static void *ar_get_comp(void *o, void *klass) {
    if (!o || !klass) return nullptr;
    void *type = ar_type_of(klass);
    if (!type) return nullptr;
    void *m = meth(ar_obj_cls(o), "GetComponent", 1);
    return m ? invoke1(m, o, type) : nullptr;
}
static void *ar_add_comp(void *go, void *klass) {
    if (!go || !klass) return nullptr;
    void *type = ar_type_of(klass);
    if (!type) return nullptr;
    void *m = meth(ar_obj_cls(go), "AddComponent", 1);
    return m ? invoke1(m, go, type) : nullptr;
}
static void *ar_children_arr(void *o, void *klass, bool includeInactive) {
    if (!o || !klass) return nullptr;
    void *type = ar_type_of(klass);
    if (!type) return nullptr;
    const void *m = find_overload(ar_obj_cls(o), "GetComponentsInChildren", 2, "System.Type", "System.Boolean",
                                  nullptr, nullptr);
    if (m) {
        bool inc = includeInactive;
        return invoke2(m, o, type, &inc);
    }
    m = meth(ar_obj_cls(o), "GetComponentsInChildren", 1);
    return m ? invoke1(m, o, type) : nullptr;
}
static void ar_destroy(void *o) {
    if (!o || !m_ar_destroy) return;
    invoke1(m_ar_destroy, nullptr, o);
}
static void *ar_instantiate(void *obj, Vec3 pos, Quat rot) {
    if (!obj || !m_ar_instantiate) return nullptr;
    return invoke3(m_ar_instantiate, nullptr, obj, &pos, &rot);
}
static void *ar_tr_of(void *o) {
    if (!o) return nullptr;
    void *t = ar_call0(o, "get_transform");
    return t ? t : o;
}
static Vec3 ar_tr_pos(void *tr) {
    if (!tr) return v3(0, 0, 0);
    void *m = meth(ar_obj_cls(tr), "get_position", 0);
    return m ? r_vec3(invoke0(m, tr)) : v3(0, 0, 0);
}
static void ar_tr_set_pos(void *tr, Vec3 p) {
    if (!tr) return;
    void *m = meth(ar_obj_cls(tr), "set_position", 1);
    if (m) invoke1(m, tr, &p);
}
static Quat ar_tr_rot(void *tr) {
    if (!tr) return q_ident();
    void *m = meth(ar_obj_cls(tr), "get_rotation", 0);
    return m ? r_quat(invoke0(m, tr)) : q_ident();
}
static void ar_tr_set_rot(void *tr, Quat q) {
    if (!tr) return;
    void *m = meth(ar_obj_cls(tr), "set_rotation", 1);
    if (m) invoke1(m, tr, &q);
}
static Vec3 ar_tr_fwd(void *tr) {
    if (!tr) return v3(0, 0, 1);
    void *m = meth(ar_obj_cls(tr), "get_forward", 0);
    return m ? r_vec3(invoke0(m, tr)) : v3(0, 0, 1);
}
static Vec3 ar_tr_scale(void *tr) {
    if (!tr) return v3(1, 1, 1);
    void *m = meth(ar_obj_cls(tr), "get_localScale", 0);
    return m ? r_vec3(invoke0(m, tr)) : v3(1, 1, 1);
}
static void ar_tr_set_scale(void *tr, Vec3 s) {
    if (!tr) return;
    void *m = meth(ar_obj_cls(tr), "set_localScale", 1);
    if (m) invoke1(m, tr, &s);
}
static void ar_tr_set_parent(void *tr, void *parent, bool worldPosStays) {
    if (!tr) return;
    const void *m = find_overload(ar_obj_cls(tr), "SetParent", 2, "UnityEngine.Transform", "System.Boolean",
                                  nullptr, nullptr);
    if (m) {
        bool w = worldPosStays;
        invoke2(m, tr, parent, &w);
    }
}
static Quat ar_q_euler(float x, float y, float z) {
    if (!m_ar_q_euler) return q_ident();
    float a[3] = {x, y, z};
    void *p[3] = {&a[0], &a[1], &a[2]};
    return r_quat(invoke_m(m_ar_q_euler, nullptr, p));
}
static void *ar_shader_find(const char *name) {
    if (!k_ar_shader) return nullptr;
    const void *m = find_overload(k_ar_shader, "Find", 1, "System.String", nullptr, nullptr, nullptr);
    if (!m) return nullptr;
    void *s = g_api.string_new(name);
    void *r = invoke1(m, nullptr, s);
    return ar_is_alive(r) ? r : nullptr;
}
static void *ar_material_new(void *shader) {
    if (!k_ar_material || !shader) return nullptr;
    void *mat = g_api.object_new(k_ar_material);
    if (!mat) return nullptr;
    const void *m = find_overload(k_ar_material, ".ctor", 1, "UnityEngine.Shader", nullptr, nullptr, nullptr);
    if (m) invoke1(m, mat, shader);
    return mat;
}
static void ar_mat_set_color(void *mat, const char *prop, Color c) {
    if (!mat) return;
    const void *m = find_overload(ar_obj_cls(mat), "SetColor", 2, "System.String", "UnityEngine.Color", nullptr, nullptr);
    if (m) invoke2(m, mat, g_api.string_new(prop), &c);
}
static void ar_mat_set_float(void *mat, const char *prop, float v) {
    if (!mat) return;
    const void *m = find_overload(ar_obj_cls(mat), "SetFloat", 2, "System.String", "System.Single", nullptr, nullptr);
    if (m) invoke2(m, mat, g_api.string_new(prop), &v);
}
static void ar_rend_set_mat(void *rend, void *mat) {
    if (!rend || !mat) return;
    void *m = meth(ar_obj_cls(rend), "set_sharedMaterial", 1);
    if (m) invoke1(m, rend, mat);
}
static void ar_rend_set_enabled(void *rend, bool on) {
    if (!rend) return;
    void *m = meth(ar_obj_cls(rend), "set_enabled", 1);
    if (m) invoke1(m, rend, &on);
}

static void ar_core_init(void) {
    k_ar_object = ar_cls("UnityEngine.Object");
    k_ar_go = ar_cls("UnityEngine.GameObject");
    k_ar_component = ar_cls("UnityEngine.Component");
    k_ar_transform = ar_cls("UnityEngine.Transform");
    k_ar_resources = ar_cls("UnityEngine.Resources");
    k_ar_camera = ar_cls("UnityEngine.Camera");
    k_ar_quaternion = ar_cls("UnityEngine.Quaternion");
    k_ar_shader = ar_cls("UnityEngine.Shader");
    k_ar_material = ar_cls("UnityEngine.Material");
    k_ar_debug = ar_cls("UnityEngine.Debug");
    if (k_ar_object) {
        m_ar_native_alive = ar_find_method(k_ar_object, "IsNativeObjectAlive", 1, nullptr, nullptr, nullptr);
        m_ar_destroy = ar_find_method(k_ar_object, "Destroy", 1, nullptr, "UnityEngine.Object", nullptr);
        m_ar_find_by_type2 = find_overload(k_ar_object, "FindObjectsByType", 2, "System.Type",
                                           "UnityEngine.FindObjectsSortMode", nullptr, nullptr);
        m_ar_find_by_type3 = find_overload(k_ar_object, "FindObjectsByType", 3, "System.Type",
                                           "UnityEngine.FindObjectsInactive", "UnityEngine.FindObjectsSortMode",
                                           nullptr);
        m_ar_find_of_type = find_overload(k_ar_object, "FindObjectsOfType", 1, "System.Type", nullptr, nullptr,
                                          nullptr);
        m_ar_instantiate = find_overload(k_ar_object, "Instantiate", 3, "UnityEngine.Object", "UnityEngine.Vector3",
                                         "UnityEngine.Quaternion", nullptr);
    }
    if (k_ar_resources)
        m_ar_find_assets = find_overload(k_ar_resources, "FindObjectsOfTypeAll", 1, "System.Type", nullptr, nullptr,
                                         nullptr);
    if (k_ar_go) m_ar_go_ctor = find_overload(k_ar_go, ".ctor", 1, "System.String", nullptr, nullptr, nullptr);
    if (k_ar_quaternion) {
        m_ar_q_euler = find_overload(k_ar_quaternion, "Euler", 3, "System.Single", "System.Single", "System.Single",
                                     nullptr);
        m_ar_q_mul = find_overload(k_ar_quaternion, "op_Multiply", 2, "UnityEngine.Quaternion",
                                   "UnityEngine.Quaternion", nullptr, nullptr);
        m_ar_q_fromto = find_overload(k_ar_quaternion, "FromToRotation", 2, "UnityEngine.Vector3",
                                      "UnityEngine.Vector3", nullptr, nullptr);
        m_ar_q_look = find_overload(k_ar_quaternion, "LookRotation", 1, "UnityEngine.Vector3", nullptr, nullptr,
                                    nullptr);
        m_ar_q_ident = find_overload(k_ar_quaternion, "get_identity", 0, "UnityEngine.Quaternion", nullptr, nullptr,
                                     nullptr);
    }
}

/* -------------------------------- engine state ------------------------------- */
#define AR_GRENADE_COUNT 9
#define AR_VIS_MAX 16
#define AR_RATE_MAX 8
#define AR_HB_MAX 256
#define AR_INVIS_MAX 96
#define AR_CHAM_MAX 20
#define AR_VFX_MAX 24
#define AR_SPAM_MAX 6
#define AR_TITLE_COUNT 87

struct ArGrenadeVar {
    const char *name;
    const char *prefab;
    const char *paths[3];
};
static const ArGrenadeVar g_ar_grenades[AR_GRENADE_COUNT] = {
    {"Frag", "FragGrenadeProjectile", {"FragGrenadeProjectile", "Weapons/FragGrenadeProjectile", "Projectiles/FragGrenadeProjectile"}},
    {"Flashbang", "FlashbangProjectile", {"FlashbangProjectile", "Weapons/FlashbangProjectile", "Projectiles/FlashbangProjectile"}},
    {"Smoke", "SmokeGrenadeProjectile", {"SmokeGrenadeProjectile", "Weapons/SmokeGrenadeProjectile", "Projectiles/SmokeGrenadeProjectile"}},
    {"Sticky Frag", "StickyFragProjectile", {"StickyFragProjectile", "Weapons/StickyFragProjectile", "Projectiles/StickyFragProjectile"}},
    {"Sticky Ranger", "StickyFragProjectile_SpaceRanger", {"StickyFragProjectile_SpaceRanger", "Weapons/StickyFragProjectile_SpaceRanger", "Projectiles/StickyFragProjectile_SpaceRanger"}},
    {"Sticky Ranger Blue", "StickyFragProjectile_SpaceRanger_Blue", {"StickyFragProjectile_SpaceRanger_Blue", "Weapons/StickyFragProjectile_SpaceRanger_Blue", "Projectiles/StickyFragProjectile_SpaceRanger_Blue"}},
    {"Sticky Ranger Red", "StickyFragProjectile_SpaceRanger_Red", {"StickyFragProjectile_SpaceRanger_Red", "Weapons/StickyFragProjectile_SpaceRanger_Red", "Projectiles/StickyFragProjectile_SpaceRanger_Red"}},
    {"Instant Blast", "InstantExplodeProjectile", {"InstantExplodeProjectile", "Weapons/InstantExplodeProjectile", "Projectiles/InstantExplodeProjectile"}},
    {"Instant Vertical", "InstantExplodeProjectile_VerticalCylinder", {"InstantExplodeProjectile_VerticalCylinder", "Weapons/InstantExplodeProjectile_VerticalCylinder", "Projectiles/InstantExplodeProjectile_VerticalCylinder"}},
};

struct ArRateSave {
    void *settings;
    float rate;
    bool hasRate;
    bool autoFire;
    bool hasAuto;
};
struct ArHbSave {
    void *col;
    int kind; /* 0 box, 1 sphere, 2 capsule */
    Vec3 size;
    float radius;
    float height;
};
struct ArInvisSave {
    void *renderer;
    bool enabled;
};
struct ArVisTarget {
    bool used;
    void *player;
    void *tracerGo;
    void *tracer;
    void *hpGo;
    void *hpText;
    void *hpRend;
    int lastCham;
    int hpFrame;
    int chamN;
    void *chamR[AR_CHAM_MAX];
    void *chamOrig[AR_CHAM_MAX];
    bool chamChanged[AR_CHAM_MAX];
};

struct ArState {
    int frame;
    float dt;
    void *pc;       /* local PlayerController */
    void *net_local; /* local DLARX_NetworkPlayer */
    int last_pc;
    int last_ammo;
    int last_god;
    int last_invis;
    int last_hp_text;
    int last_title;
    int last_unlock_refresh;
    int unlock_refreshes;
    int last_lobby_checkapprox;
    bool cooldown_reset_pending;
    /* transitions */
    bool prev_unlock, prev_god, prev_invis, prev_chams, prev_tracers, prev_hp, prev_hbvis, prev_hitboxes;
    bool prev_speed, prev_long, prev_joy, prev_trigger, prev_platforms, prev_rapid, prev_nocooldown, prev_recoil;
    int lobby_state;
    bool lobby_static_done;
    bool lobby_static_saved;
    bool lobby_static_orig;
    bool god_applied;
    /* weapon rate snapshots */
    ArRateSave rate[AR_RATE_MAX];
    int rate_n;
    float orig_vel_cap;
    bool has_vel_cap;
    /* movement */
    bool move_init;
    void *move_comp;
    void *fail_move_comp; /* component that answered but could not be modified */
    float base_jump_l, base_jump_r, base_maxjump_l, base_maxjump_r, base_vth_l, base_vth_r;
    bool has_jump_l, has_jump_r, has_maxjump_l, has_maxjump_r, has_vth_l, has_vth_r;
    bool joy_init;
    bool joy_grav;
    /* long arms */
    bool long_init;
    void *long_owner;
    bool long_is_movement;
    float base_arm_len;
    bool has_arm_len;
    Vec3 long_scale;
    /* rig spin */
    bool spin_init;
    void *spin_rig;
    Quat spin_base_rot;
    float spin_angle;
    /* rig spam */
    void *spam_clones[AR_SPAM_MAX];
    long long spam_born[AR_SPAM_MAX];
    int spam_n;
    long long last_spam_spawn;
    /* platforms */
    void *plat_go[2];
    void *plat_pc[2]; /* player object that was current when the platform was made */
    /* invisibility */
    ArInvisSave invis[AR_INVIS_MAX];
    int invis_n;
    void *invis_player;
    /* hitboxes */
    ArHbSave hb[AR_HB_MAX];
    int hb_n;
    int last_hb_scan;
    /* visuals */
    ArVisTarget vis[AR_VIS_MAX];
    int last_vis_scan;
    void *vis_root;
    void *vis_mat[6];
    void *vis_hp_mat;
    void *vis_shader;
    bool vis_mat_tried;
    /* grenades */
    int grenade_variant;
    void *grenade_prefab[AR_GRENADE_COUNT];
    int last_grenade_prefab_try;
    int last_grenade_dump;
    int nuke_pending;
    long long last_grenade;
    /* vfx / spawn gun */
    void *vfx_objs[AR_VFX_MAX];
    long long vfx_born[AR_VFX_MAX];
    int vfx_n;
    long long last_vfx_fire;
    void *spawn_prefab;
    char spawn_prefab_name[96];
    int last_prefab_dump;
    bool prefab_dump_done;
    void *prefab_list[64];
    char prefab_names[64][64];
    int prefab_n;
    /* titles */
    const char *title_target;
    int title_pending;
    long long last_title_apply;
    long long last_title_spam;
    int title_spam_idx;
    bool title_sticky;
    int title_sticky_frames;
    long long last_action;
    bool logged_no_prefabs;
    /* gravity / time scale */
    bool grav_saved;
    Vec3 grav_orig;
    bool timescale_saved;
    float timescale_orig;
    /* giant players */
    void *giant_tr[AR_VIS_MAX];
    Vec3 giant_scale[AR_VIS_MAX];
    int giant_n;
    /* aimbot */
    void *aim_target;
    void *aim_line_go, *aim_line;
    void *aim_ring_go, *aim_ring;
    int aim_scan_frame;
    void *aim_scan_pc;
    /* spawn gun laser */
    void *laser_go, *laser_tip;
    void *laser_pc;
    /* spawn gun hit cache */
    void *spawn_hit;
    int spawn_scan_frame;
    void *spawn_scan_pc;
    long long last_spawn_log;
};
static ArState g_ar;
