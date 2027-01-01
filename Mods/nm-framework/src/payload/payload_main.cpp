// NM Framework payload entry point
// This is compiled into libnm.so and injected into the game process.
// On load (__attribute__((constructor))), it:
// 1. Resolves IL2CPP API
// 2. Hooks eglSwapBuffers via Unity's GOT
// 3. Calls game-specific init
// 4. Toggles menu on by default

#include "nm_framework.h"
#include "imgui.h"
#include <dlfcn.h>
#include <unistd.h>
#include <pthread.h>

// Game-specific init and menu render (defined per-game)
extern void game_init(struct Il2CppApi* api);
extern void game_menu_render(void);
extern const char* game_name(void);

static struct Il2CppApi g_api;
static bool g_initialized = false;

struct Il2CppApi* nm_get_api() {
    return &g_api;
}

static void* init_thread(void* arg) {
    NM_LOG("=== NM Framework v1.0 ===");
    NM_LOG("Game: %s", game_name());
    NM_LOG("Init thread started");

    // Wait for IL2CPP to be fully loaded
    int attempts = 0;
    while (attempts < 300) { // 30 second timeout
        void* lib = dlopen("libil2cpp.so", RTLD_NOLOAD);
        if (lib) {
            dlclose(lib);
            break;
        }
        usleep(100000); // 100ms
        attempts++;
    }

    if (attempts >= 300) {
        NM_ERR("Timeout waiting for libil2cpp.so");
        return NULL;
    }

    // Small extra delay for IL2CPP to finish initializing
    usleep(2000000); // 2s

    // Resolve IL2CPP API
    int resolved = il2cpp_api_resolve(&g_api);
    NM_LOG("Resolved %d IL2CPP API functions", resolved);

    if (resolved < 10) {
        NM_ERR("Too few IL2CPP functions resolved, game may be heavily obfuscated");
    }

    // Hook Unity's GL pipeline for ImGui rendering
    int hook_result = nm_hook_unity_swap();
    if (hook_result != 0) {
        NM_ERR("Failed to hook eglSwapBuffers (code %d)", hook_result);
    } else {
        NM_LOG("eglSwapBuffers hooked successfully");
    }

    // Set up the menu callback
    nm_set_menu_callback(game_menu_render);

    // Call game-specific initialization
    game_init(&g_api);

    // Show menu by default
    nm_toggle_menu();

    g_initialized = true;
    NM_LOG("=== NM Framework initialized ===");

    return NULL;
}

__attribute__((constructor))
void nm_payload_entry() {
    NM_LOG("Payload loaded, spawning init thread");
    pthread_t tid;
    pthread_create(&tid, NULL, init_thread, NULL);
    pthread_detach(tid);
}
