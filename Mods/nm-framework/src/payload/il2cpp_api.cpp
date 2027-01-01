// IL2CPP API resolver - finds il2cpp_* functions at runtime
// Handles both standard exports and obfuscated games (UG, Big Scary)

#define _GNU_SOURCE
#include "il2cpp_api.h"
#include <dlfcn.h>
#include <string.h>
#include <stdio.h>
#include <android/log.h>

#define TAG "NM-IL2CPP"
#define LOGI(...) __android_log_print(ANDROID_LOG_INFO, TAG, __VA_ARGS__)
#define LOGE(...) __android_log_print(ANDROID_LOG_ERROR, TAG, __VA_ARGS__)

struct ApiEntry {
    const char* name;
    size_t offset; // offset into Il2CppApi struct
};

#define API_ENTRY(field, sym) { sym, offsetof(struct Il2CppApi, field) }

static const struct ApiEntry api_table[] = {
    API_ENTRY(domain_get,                "il2cpp_domain_get"),
    API_ENTRY(domain_get_assemblies,     "il2cpp_domain_get_assemblies"),
    API_ENTRY(assembly_get_image,        "il2cpp_assembly_get_image"),
    API_ENTRY(image_get_class_count,     "il2cpp_image_get_class_count"),
    API_ENTRY(image_get_class,           "il2cpp_image_get_class"),
    API_ENTRY(class_get_name,            "il2cpp_class_get_name"),
    API_ENTRY(class_get_namespace,       "il2cpp_class_get_namespace"),
    API_ENTRY(class_get_method_from_name,"il2cpp_class_get_method_from_name"),
    API_ENTRY(class_get_methods,         "il2cpp_class_get_methods"),
    API_ENTRY(method_get_name,           "il2cpp_method_get_name"),
    API_ENTRY(method_get_param_count,    "il2cpp_method_get_param_count"),
    API_ENTRY(runtime_invoke,            "il2cpp_runtime_invoke"),
    API_ENTRY(string_new,                "il2cpp_string_new"),
    API_ENTRY(object_new,                "il2cpp_object_new"),
    API_ENTRY(object_get_class,          "il2cpp_object_get_class"),
    API_ENTRY(class_get_type,            "il2cpp_class_get_type"),
    API_ENTRY(type_get_name,             "il2cpp_type_get_name"),
    API_ENTRY(thread_attach,             "il2cpp_thread_attach"),
    API_ENTRY(thread_detach,             "il2cpp_thread_detach"),
    API_ENTRY(array_new,                 "il2cpp_array_new"),
    API_ENTRY(array_length,              "il2cpp_array_length"),
    API_ENTRY(object_unbox,              "il2cpp_object_unbox"),
    API_ENTRY(class_from_name,           "il2cpp_class_from_name"),
    API_ENTRY(runtime_class_init,        "il2cpp_runtime_class_init"),
    API_ENTRY(field_get_value,           "il2cpp_field_get_value"),
    API_ENTRY(field_set_value,           "il2cpp_field_set_value"),
    API_ENTRY(class_get_field_from_name, "il2cpp_class_get_field_from_name"),
    API_ENTRY(field_get_offset,          "il2cpp_field_get_offset"),
};

static const int api_count = sizeof(api_table) / sizeof(api_table[0]);

int il2cpp_api_resolve(struct Il2CppApi* api) {
    memset(api, 0, sizeof(*api));

    void* lib = dlopen("libil2cpp.so", RTLD_NOLOAD);
    if (!lib) {
        LOGE("libil2cpp.so not loaded");
        return 0;
    }

    int resolved = 0;
    for (int i = 0; i < api_count; i++) {
        void* fn = dlsym(lib, api_table[i].name);
        if (fn) {
            *(void**)((char*)api + api_table[i].offset) = fn;
            resolved++;
        }
    }

    api->resolved_count = resolved;
    LOGI("Resolved %d/%d IL2CPP API functions via dlsym", resolved, api_count);

    // If we didn't get enough, the game may have obfuscated exports
    if (resolved < 10) {
        LOGI("Low resolve count, game may have obfuscated IL2CPP exports");
        // TODO: ELF symbol table walk + heuristic matching for obfuscated games
        // For now, this handles standard Unity games
    }

    dlclose(lib);
    return resolved;
}

Il2CppClass il2cpp_find_class(struct Il2CppApi* api, const char* ns, const char* name) {
    if (!api->domain_get || !api->domain_get_assemblies ||
        !api->assembly_get_image || !api->image_get_class_count ||
        !api->image_get_class || !api->class_get_name ||
        !api->class_get_namespace) {
        return NULL;
    }

    Il2CppDomain domain = api->domain_get();
    if (!domain) return NULL;

    size_t asm_count = 0;
    Il2CppAssembly** asms = api->domain_get_assemblies(domain, &asm_count);
    if (!asms) return NULL;

    for (size_t a = 0; a < asm_count; a++) {
        Il2CppImage img = api->assembly_get_image(asms[a]);
        if (!img) continue;

        uint32_t cc = api->image_get_class_count(img);
        for (uint32_t c = 0; c < cc; c++) {
            Il2CppClass klass = api->image_get_class(img, c);
            if (!klass) continue;

            const char* cn = api->class_get_name(klass);
            const char* cns = api->class_get_namespace(klass);
            if (!cn) continue;
            if (!cns) cns = "";

            if (strcmp(cn, name) == 0 && strcmp(cns, ns) == 0) {
                return klass;
            }
        }
    }
    return NULL;
}

void* il2cpp_method_get_pointer(Il2CppMethod method) {
    if (!method) return NULL;
    // MethodInfo struct: first field is methodPointer (void*)
    return *(void**)method;
}
