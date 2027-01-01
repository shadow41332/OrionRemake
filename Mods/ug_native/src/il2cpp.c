#include "il2cpp.h"
#include <dlfcn.h>
#include <string.h>
#include <stdio.h>
#include <android/log.h>

#define TAG "NMPayload"
#define LOG(...) __android_log_print(ANDROID_LOG_INFO, TAG, __VA_ARGS__)

struct Il2CppApi il2 = {0};

/* standard export names */
static const char *api_names[] = {
    "il2cpp_domain_get",
    "il2cpp_domain_get_assemblies",
    "il2cpp_assembly_get_image",
    "il2cpp_image_get_class_count",
    "il2cpp_image_get_class",
    "il2cpp_class_get_name",
    "il2cpp_class_get_namespace",
    "il2cpp_class_get_method_from_name",
    "il2cpp_class_get_methods",
    "il2cpp_method_get_name",
    "il2cpp_method_get_param_count",
    "il2cpp_runtime_invoke",
    "il2cpp_string_new",
    "il2cpp_object_get_class",
    "il2cpp_class_from_name",
    "il2cpp_class_get_type",
    "il2cpp_resolve_icall",
    "il2cpp_thread_attach",
    NULL
};

int il2cpp_api_resolve(void) {
    void *handle = dlopen("libil2cpp.so", RTLD_NOW);
    if (!handle) {
        LOG("can't dlopen libil2cpp.so: %s", dlerror());
        return -1;
    }

    void **slots = (void**)&il2;
    int found = 0;

    /* try standard names first */
    for (int i = 0; api_names[i]; i++) {
        slots[i] = dlsym(handle, api_names[i]);
        if (slots[i]) found++;
    }

    if (found >= 14) {
        LOG("IL2CPP API resolved: %d/%d exports (standard)", found, 18);
        return 0;
    }

    /* UG obfuscates exports. Scan the ELF symbol table for patterns. */
    LOG("standard resolve got %d/18, trying obfuscated scan...", found);

    /* read /proc/self/maps to find libil2cpp.so base */
    FILE *f = fopen("/proc/self/maps", "r");
    if (!f) return -1;
    char line[512];
    unsigned long base = 0;
    while (fgets(line, sizeof(line), f)) {
        if (strstr(line, "libil2cpp.so") && strstr(line, "r-xp")) {
            base = strtoul(line, NULL, 16);
            break;
        }
    }
    fclose(f);

    if (!base) {
        LOG("can't find libil2cpp.so base");
        return -1;
    }

    /* try dlsym with any symbol that might be an il2cpp function */
    /* UG keeps some standard names and renames others to random strings */
    /* the key ones we MUST have: domain_get, domain_get_assemblies, string_new */
    /* try common fallback names */
    static const char *alt_domain[] = {"il2cpp_init", "il2cpp_domain_get", NULL};
    static const char *alt_sn[] = {"il2cpp_string_new", "il2cpp_string_new_wrapper", NULL};

    if (!il2.domain_get) {
        for (int i = 0; alt_domain[i]; i++) {
            void *p = dlsym(handle, alt_domain[i]);
            if (p) { il2.domain_get = (il2cpp_domain_get_fn)p; break; }
        }
    }
    if (!il2.string_new) {
        for (int i = 0; alt_sn[i]; i++) {
            void *p = dlsym(handle, alt_sn[i]);
            if (p) { il2.string_new = (il2cpp_string_new_fn)p; break; }
        }
    }

    found = 0;
    for (int i = 0; i < 18; i++) {
        if (slots[i]) found++;
    }
    LOG("IL2CPP API resolved: %d/18 after fallback", found);
    return (found >= 10) ? 0 : -1;
}

Il2CppClass* il2cpp_find_class(const char *ns, const char *name) {
    if (!il2.domain_get || !il2.domain_get_assemblies) return NULL;

    Il2CppDomain *domain = il2.domain_get();
    size_t count = 0;
    Il2CppAssembly **asms = il2.domain_get_assemblies(domain, &count);
    if (!asms || count == 0) return NULL;

    for (size_t a = 0; a < count && a < 100; a++) {
        Il2CppImage *img = il2.assembly_get_image(asms[a]);
        if (!img) continue;

        /* try class_from_name if available (fast path) */
        if (il2.class_from_name) {
            Il2CppClass *kl = il2.class_from_name(img, ns ? ns : "", name);
            if (kl) return kl;
        }

        /* slow path: enumerate */
        if (il2.image_get_class_count && il2.image_get_class) {
            uint32_t cc = il2.image_get_class_count(img);
            for (uint32_t c = 0; c < cc; c++) {
                Il2CppClass *kl = il2.image_get_class(img, c);
                if (!kl) continue;
                const char *cn = il2.class_get_name(kl);
                const char *cns = il2.class_get_namespace(kl);
                if (!cn) continue;
                if (strcmp(cn, name) != 0) continue;
                if (ns && ns[0] && cns && strcmp(cns, ns) != 0) continue;
                return kl;
            }
        }
    }
    return NULL;
}

void* il2cpp_find_method_ptr(Il2CppClass *klass, const char *name, int argc) {
    if (!klass || !il2.class_get_method_from_name) return NULL;
    Il2CppMethodInfo *mi = il2.class_get_method_from_name(klass, name, argc);
    return method_get_ptr(mi);
}

void il2cpp_visit_methods(Il2CppClass *klass, method_visitor_fn visitor, void *ctx) {
    if (!klass || !il2.class_get_methods || !il2.method_get_name) return;
    void *iter = NULL;
    for (int i = 0; i < 500; i++) {
        Il2CppMethodInfo *m = il2.class_get_methods(klass, &iter);
        if (!m) break;
        const char *mn = il2.method_get_name(m);
        if (!mn) continue;
        int pc = il2.method_get_param_count ? il2.method_get_param_count(m) : -1;
        void *ptr = method_get_ptr(m);
        visitor(klass, mn, ptr, pc, ctx);
    }
}

static int str_match_any(const char *str, const char **keywords, int count) {
    if (!str) return 0;
    for (int k = 0; k < count; k++) {
        if (strcasestr(str, keywords[k])) return 1;
    }
    return 0;
}

void il2cpp_find_classes_matching(const char **keywords, int count, class_visitor_fn visitor, void *ctx) {
    if (!il2.domain_get || !il2.domain_get_assemblies) return;
    Il2CppDomain *domain = il2.domain_get();
    size_t acount = 0;
    Il2CppAssembly **asms = il2.domain_get_assemblies(domain, &acount);
    if (!asms) return;

    for (size_t a = 0; a < acount && a < 100; a++) {
        Il2CppImage *img = il2.assembly_get_image(asms[a]);
        if (!img || !il2.image_get_class_count || !il2.image_get_class) continue;
        uint32_t cc = il2.image_get_class_count(img);
        for (uint32_t c = 0; c < cc; c++) {
            Il2CppClass *kl = il2.image_get_class(img, c);
            if (!kl) continue;
            const char *cn = il2.class_get_name(kl);
            const char *ns = il2.class_get_namespace(kl);
            if (!cn) continue;
            char full[256];
            snprintf(full, sizeof(full), "%s.%s", ns ? ns : "", cn);
            if (str_match_any(cn, keywords, count) || str_match_any(full, keywords, count)) {
                visitor(kl, ns, cn, ctx);
            }
        }
    }
}
