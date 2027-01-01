#pragma once
// NM Framework - shared header for all game payloads
// Provides GL hook, ImGui, IL2CPP API, and inline hooking utilities

#include "il2cpp_api.h"
#include <android/log.h>
#include <string.h>
#include <pthread.h>

#define NM_TAG "NM-MOD"
#define NM_LOG(fmt, ...) __android_log_print(ANDROID_LOG_INFO, NM_TAG, fmt, ##__VA_ARGS__)
#define NM_ERR(fmt, ...) __android_log_print(ANDROID_LOG_ERROR, NM_TAG, fmt, ##__VA_ARGS__)

#ifdef __cplusplus
extern "C" {
#endif

// GL Hook API
void nm_set_menu_callback(void (*cb)(void));
void nm_set_tick_callback(void (*cb)(void));
void nm_toggle_menu();
bool nm_is_menu_visible();
int nm_hook_unity_swap();

// Inline function hooking for ARM64
struct NmHook {
    void* target;
    void* replacement;
    void* trampoline;
    uint8_t orig_bytes[16];
    bool active;
};

// Install an inline hook: redirect target to replacement, store original for calling
int nm_hook_install(struct NmHook* hook, void* target, void* replacement);
int nm_hook_remove(struct NmHook* hook);

// Field access helpers (IL2CPP object field read/write at offset)
static inline void* nm_field_ptr(void* obj, int offset) {
    return (void*)((uintptr_t)obj + offset);
}

static inline float nm_read_float(void* obj, int offset) {
    return *(float*)((uintptr_t)obj + offset);
}

static inline void nm_write_float(void* obj, int offset, float val) {
    *(float*)((uintptr_t)obj + offset) = val;
}

static inline int32_t nm_read_int(void* obj, int offset) {
    return *(int32_t*)((uintptr_t)obj + offset);
}

static inline void nm_write_int(void* obj, int offset, int32_t val) {
    *(int32_t*)((uintptr_t)obj + offset) = val;
}

static inline bool nm_read_bool(void* obj, int offset) {
    return *(bool*)((uintptr_t)obj + offset);
}

static inline void nm_write_bool(void* obj, int offset, bool val) {
    *(bool*)((uintptr_t)obj + offset) = val;
}

static inline void* nm_read_ptr(void* obj, int offset) {
    return *(void**)((uintptr_t)obj + offset);
}

static inline void nm_write_ptr(void* obj, int offset, void* val) {
    *(void**)((uintptr_t)obj + offset) = val;
}

#ifdef __cplusplus
}
#endif
