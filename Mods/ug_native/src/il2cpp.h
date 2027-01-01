#ifndef NM_IL2CPP_H
#define NM_IL2CPP_H

#include <stdint.h>
#include <stddef.h>

typedef void Il2CppDomain;
typedef void Il2CppAssembly;
typedef void Il2CppImage;
typedef void Il2CppClass;
typedef void Il2CppMethodInfo;
typedef void Il2CppObject;
typedef void Il2CppString;
typedef void Il2CppArray;
typedef void Il2CppType;

/* function pointer types */
typedef Il2CppDomain* (*il2cpp_domain_get_fn)(void);
typedef Il2CppAssembly** (*il2cpp_domain_get_assemblies_fn)(Il2CppDomain*, size_t*);
typedef Il2CppImage* (*il2cpp_assembly_get_image_fn)(const Il2CppAssembly*);
typedef uint32_t (*il2cpp_image_get_class_count_fn)(const Il2CppImage*);
typedef Il2CppClass* (*il2cpp_image_get_class_fn)(const Il2CppImage*, uint32_t);
typedef const char* (*il2cpp_class_get_name_fn)(const Il2CppClass*);
typedef const char* (*il2cpp_class_get_namespace_fn)(const Il2CppClass*);
typedef Il2CppMethodInfo* (*il2cpp_class_get_method_from_name_fn)(Il2CppClass*, const char*, int);
typedef Il2CppMethodInfo* (*il2cpp_class_get_methods_fn)(Il2CppClass*, void**);
typedef const char* (*il2cpp_method_get_name_fn)(const Il2CppMethodInfo*);
typedef int (*il2cpp_method_get_param_count_fn)(const Il2CppMethodInfo*);
typedef Il2CppObject* (*il2cpp_runtime_invoke_fn)(Il2CppMethodInfo*, void*, void**, void**);
typedef Il2CppString* (*il2cpp_string_new_fn)(const char*);
typedef Il2CppClass* (*il2cpp_object_get_class_fn)(Il2CppObject*);
typedef Il2CppClass* (*il2cpp_class_from_name_fn)(Il2CppImage*, const char*, const char*);
typedef Il2CppType* (*il2cpp_class_get_type_fn)(Il2CppClass*);
typedef void* (*il2cpp_resolve_icall_fn)(const char*);
typedef void (*il2cpp_thread_attach_fn)(Il2CppDomain*);

/* global API table */
struct Il2CppApi {
    il2cpp_domain_get_fn domain_get;
    il2cpp_domain_get_assemblies_fn domain_get_assemblies;
    il2cpp_assembly_get_image_fn assembly_get_image;
    il2cpp_image_get_class_count_fn image_get_class_count;
    il2cpp_image_get_class_fn image_get_class;
    il2cpp_class_get_name_fn class_get_name;
    il2cpp_class_get_namespace_fn class_get_namespace;
    il2cpp_class_get_method_from_name_fn class_get_method_from_name;
    il2cpp_class_get_methods_fn class_get_methods;
    il2cpp_method_get_name_fn method_get_name;
    il2cpp_method_get_param_count_fn method_get_param_count;
    il2cpp_runtime_invoke_fn runtime_invoke;
    il2cpp_string_new_fn string_new;
    il2cpp_object_get_class_fn object_get_class;
    il2cpp_class_from_name_fn class_from_name;
    il2cpp_class_get_type_fn class_get_type;
    il2cpp_resolve_icall_fn resolve_icall;
    il2cpp_thread_attach_fn thread_attach;
};

extern struct Il2CppApi il2;

/* resolve all il2cpp API functions (handles obfuscated exports) */
int il2cpp_api_resolve(void);

/* find a class by name across all assemblies */
Il2CppClass* il2cpp_find_class(const char *ns, const char *name);

/* find method, returns the method pointer (address of compiled code) */
void* il2cpp_find_method_ptr(Il2CppClass *klass, const char *name, int argc);

/* iterate all methods of a class */
typedef void (*method_visitor_fn)(Il2CppClass *klass, const char *name, void *method_ptr, int argc, void *ctx);
void il2cpp_visit_methods(Il2CppClass *klass, method_visitor_fn visitor, void *ctx);

/* find classes matching keywords */
typedef void (*class_visitor_fn)(Il2CppClass *klass, const char *ns, const char *name, void *ctx);
void il2cpp_find_classes_matching(const char **keywords, int count, class_visitor_fn visitor, void *ctx);

/* get method pointer from MethodInfo (first field is the compiled code ptr) */
static inline void* method_get_ptr(Il2CppMethodInfo *m) {
    if (!m) return NULL;
    return *(void**)m;
}

#endif
