#pragma once
// IL2CPP Runtime API resolver for Null Meridian mod framework
// Resolves il2cpp_* functions from libil2cpp.so at runtime,
// handling obfuscated exports (UG, Big Scary) via ELF symbol table walk

#include <stdint.h>
#include <stddef.h>

#ifdef __cplusplus
extern "C" {
#endif

typedef void* Il2CppDomain;
typedef void* Il2CppAssembly;
typedef void* Il2CppImage;
typedef void* Il2CppClass;
typedef void* Il2CppMethod;
typedef void* Il2CppObject;
typedef void* Il2CppString;
typedef void* Il2CppArray;
typedef void* Il2CppType;
typedef void* Il2CppThread;

// Function pointer types for all IL2CPP API functions we use
typedef Il2CppDomain  (*il2cpp_domain_get_fn)(void);
typedef Il2CppAssembly** (*il2cpp_domain_get_assemblies_fn)(Il2CppDomain, size_t*);
typedef Il2CppImage   (*il2cpp_assembly_get_image_fn)(Il2CppAssembly*);
typedef uint32_t      (*il2cpp_image_get_class_count_fn)(Il2CppImage);
typedef Il2CppClass   (*il2cpp_image_get_class_fn)(Il2CppImage, uint32_t);
typedef const char*   (*il2cpp_class_get_name_fn)(Il2CppClass);
typedef const char*   (*il2cpp_class_get_namespace_fn)(Il2CppClass);
typedef Il2CppMethod  (*il2cpp_class_get_method_from_name_fn)(Il2CppClass, const char*, int);
typedef Il2CppMethod  (*il2cpp_class_get_methods_fn)(Il2CppClass, void**);
typedef const char*   (*il2cpp_method_get_name_fn)(Il2CppMethod);
typedef int           (*il2cpp_method_get_param_count_fn)(Il2CppMethod);
typedef Il2CppObject  (*il2cpp_runtime_invoke_fn)(Il2CppMethod, void*, void**, void**);
typedef Il2CppString  (*il2cpp_string_new_fn)(const char*);
typedef Il2CppObject  (*il2cpp_object_new_fn)(Il2CppClass);
typedef Il2CppClass   (*il2cpp_object_get_class_fn)(Il2CppObject);
typedef Il2CppType    (*il2cpp_class_get_type_fn)(Il2CppClass);
typedef const char*   (*il2cpp_type_get_name_fn)(Il2CppType);
typedef Il2CppThread  (*il2cpp_thread_attach_fn)(Il2CppDomain);
typedef void          (*il2cpp_thread_detach_fn)(Il2CppThread);
typedef Il2CppArray   (*il2cpp_array_new_fn)(Il2CppClass, size_t);
typedef uint32_t      (*il2cpp_array_length_fn)(Il2CppArray);
typedef void*         (*il2cpp_object_unbox_fn)(Il2CppObject);
typedef Il2CppClass   (*il2cpp_class_from_name_fn)(Il2CppImage, const char*, const char*);
typedef void          (*il2cpp_runtime_class_init_fn)(Il2CppClass);
typedef void*         (*il2cpp_field_get_value_fn)(Il2CppObject, void*, void*);
typedef void          (*il2cpp_field_set_value_fn)(Il2CppObject, void*, void*);
typedef void*         (*il2cpp_class_get_field_from_name_fn)(Il2CppClass, const char*);
typedef uint32_t      (*il2cpp_field_get_offset_fn)(void*);

// The resolved API table
struct Il2CppApi {
    il2cpp_domain_get_fn                domain_get;
    il2cpp_domain_get_assemblies_fn     domain_get_assemblies;
    il2cpp_assembly_get_image_fn        assembly_get_image;
    il2cpp_image_get_class_count_fn     image_get_class_count;
    il2cpp_image_get_class_fn           image_get_class;
    il2cpp_class_get_name_fn            class_get_name;
    il2cpp_class_get_namespace_fn       class_get_namespace;
    il2cpp_class_get_method_from_name_fn class_get_method_from_name;
    il2cpp_class_get_methods_fn         class_get_methods;
    il2cpp_method_get_name_fn           method_get_name;
    il2cpp_method_get_param_count_fn    method_get_param_count;
    il2cpp_runtime_invoke_fn            runtime_invoke;
    il2cpp_string_new_fn                string_new;
    il2cpp_object_new_fn                object_new;
    il2cpp_object_get_class_fn          object_get_class;
    il2cpp_class_get_type_fn            class_get_type;
    il2cpp_type_get_name_fn             type_get_name;
    il2cpp_thread_attach_fn             thread_attach;
    il2cpp_thread_detach_fn             thread_detach;
    il2cpp_array_new_fn                 array_new;
    il2cpp_array_length_fn              array_length;
    il2cpp_object_unbox_fn              object_unbox;
    il2cpp_class_from_name_fn           class_from_name;
    il2cpp_runtime_class_init_fn        runtime_class_init;
    il2cpp_field_get_value_fn           field_get_value;
    il2cpp_field_set_value_fn           field_set_value;
    il2cpp_class_get_field_from_name_fn class_get_field_from_name;
    il2cpp_field_get_offset_fn          field_get_offset;
    int resolved_count;
};

// Resolve all IL2CPP API functions. Returns number resolved.
// Tries dlsym first, falls back to ELF symbol table walk for obfuscated games.
int il2cpp_api_resolve(struct Il2CppApi* api);

// Helper: find a class by namespace + name across all assemblies
Il2CppClass il2cpp_find_class(struct Il2CppApi* api, const char* ns, const char* name);

// Helper: get method's native pointer (for hooking)
void* il2cpp_method_get_pointer(Il2CppMethod method);

// Helper: read MethodInfo->methodPointer (offset 0 in MethodInfo struct)
static inline void* il2cpp_method_ptr(Il2CppMethod m) {
    return m ? *(void**)m : NULL;
}

#ifdef __cplusplus
}
#endif
