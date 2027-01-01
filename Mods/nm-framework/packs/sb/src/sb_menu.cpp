// Scary Baboon (com.BabTeam.Baboon) mod module for NM Framework
// Native port of SB Frida menu: Movement, Misc, OP, VFX, Monsters,
// Spawner, Player, Physics, Cosmetics, Room, Audio, All, User tabs.
// Uses IL2CPP runtime reflection (class/method/field names).

#include "nm_framework.h"
#include "imgui.h"
#include <dlfcn.h>
#include <math.h>
#include <time.h>
#include <string.h>
#include <stdlib.h>
#include <unistd.h>
#include <errno.h>
#include <sys/mman.h>

#define TAG "NM-SB"
#define LOGI(...) __android_log_print(ANDROID_LOG_INFO, TAG, __VA_ARGS__)
#define LOGW(...) __android_log_print(ANDROID_LOG_WARN, TAG, __VA_ARGS__)

// ----------------------------------------------------------------
// Extra IL2CPP functions not in the base framework
// ----------------------------------------------------------------
typedef void  (*il2cpp_field_static_get_value_fn)(void*, void*);
typedef void  (*il2cpp_field_static_set_value_fn)(void*, void*);
typedef void* (*il2cpp_type_get_object_fn)(void*);
typedef void* (*il2cpp_gchandle_new_fn)(void*, int);
typedef const char* (*il2cpp_field_get_name_fn)(void*);
typedef void* (*il2cpp_class_get_fields_fn)(void*, void**);
typedef void* (*il2cpp_field_get_type_fn)(void*);

static il2cpp_field_static_get_value_fn api_field_static_get = nullptr;
static il2cpp_field_static_set_value_fn api_field_static_set = nullptr;
static il2cpp_type_get_object_fn api_type_get_object = nullptr;
static il2cpp_gchandle_new_fn api_gchandle_new = nullptr;
static il2cpp_field_get_name_fn api_field_get_name = nullptr;
static il2cpp_class_get_fields_fn api_class_get_fields = nullptr;
static il2cpp_field_get_type_fn api_field_get_type = nullptr;

static struct Il2CppApi* g_api = nullptr;

static void resolve_extras() {
    void* h = dlopen("libil2cpp.so", RTLD_NOLOAD);
    if (!h) return;
    api_field_static_get = (il2cpp_field_static_get_value_fn)dlsym(h, "il2cpp_field_static_get_value");
    api_field_static_set = (il2cpp_field_static_set_value_fn)dlsym(h, "il2cpp_field_static_set_value");
    api_type_get_object = (il2cpp_type_get_object_fn)dlsym(h, "il2cpp_type_get_object");
    api_gchandle_new = (il2cpp_gchandle_new_fn)dlsym(h, "il2cpp_gchandle_new");
    api_field_get_name = (il2cpp_field_get_name_fn)dlsym(h, "il2cpp_field_get_name");
    api_class_get_fields = (il2cpp_class_get_fields_fn)dlsym(h, "il2cpp_class_get_fields");
    api_field_get_type = (il2cpp_field_get_type_fn)dlsym(h, "il2cpp_field_get_type");
    dlclose(h);
}

// ----------------------------------------------------------------
// Math helpers
// ----------------------------------------------------------------
struct Vec3 { float x, y, z; };
struct Quat { float x, y, z, w; };

static Vec3 v3(float x, float y, float z) { return {x, y, z}; }
static Vec3 v3_add(Vec3 a, Vec3 b) { return {a.x+b.x, a.y+b.y, a.z+b.z}; }
static Vec3 v3_sub(Vec3 a, Vec3 b) { return {a.x-b.x, a.y-b.y, a.z-b.z}; }
static Vec3 v3_mul(Vec3 a, float s) { return {a.x*s, a.y*s, a.z*s}; }
static float v3_dot(Vec3 a, Vec3 b) { return a.x*b.x + a.y*b.y + a.z*b.z; }
static float v3_len(Vec3 a) { return sqrtf(v3_dot(a, a)); }
static Quat q_ident() { return {0,0,0,1}; }

static Vec3 quat_rotate(Quat q, Vec3 v) {
    Vec3 u = {q.x, q.y, q.z};
    float s = q.w;
    Vec3 uv = {u.y*v.z - u.z*v.y, u.z*v.x - u.x*v.z, u.x*v.y - u.y*v.x};
    Vec3 uuv = {u.y*uv.z - u.z*uv.y, u.z*uv.x - u.x*uv.z, u.x*uv.y - u.y*uv.x};
    return v3_add(v3_add(v, v3_mul(uv, 2.f*s)), v3_mul(uuv, 2.f));
}

static long long mono_ns() {
    struct timespec ts;
    clock_gettime(CLOCK_MONOTONIC, &ts);
    return (long long)ts.tv_sec * 1000000000LL + ts.tv_nsec;
}

// ----------------------------------------------------------------
// IL2CPP helpers
// ----------------------------------------------------------------
static void* sb_domain = nullptr;

static void* invoke_m(void* method, void* obj, void** params) {
    if (!method || !g_api->runtime_invoke) return nullptr;
    void* exc = nullptr;
    void* r = g_api->runtime_invoke(method, obj, params, &exc);
    return r;
}
static void* invoke0(void* m, void* obj) { return invoke_m(m, obj, nullptr); }
static void* invoke1(void* m, void* obj, void* a) { void* p[1]={a}; return invoke_m(m, obj, p); }
static void* invoke2(void* m, void* obj, void* a, void* b) { void* p[2]={a,b}; return invoke_m(m, obj, p); }

static int32_t r_i32(void* o) { return (o && g_api->object_unbox) ? *(int32_t*)g_api->object_unbox(o) : 0; }
static float r_f32(void* o) { return (o && g_api->object_unbox) ? *(float*)g_api->object_unbox(o) : 0.f; }
static bool r_bool(void* o) { return (o && g_api->object_unbox) ? (*(uint8_t*)g_api->object_unbox(o) != 0) : false; }
static Vec3 r_vec3(void* o) { Vec3 v={0,0,0}; if (o && g_api->object_unbox) v = *(Vec3*)g_api->object_unbox(o); return v; }
static Quat r_quat(void* o) { Quat q={0,0,0,1}; if (o && g_api->object_unbox) q = *(Quat*)g_api->object_unbox(o); return q; }

static void* find_class_ns(const char* ns, const char* name) {
    if (!sb_domain) sb_domain = g_api->domain_get ? g_api->domain_get() : nullptr;
    if (!sb_domain || !g_api->domain_get_assemblies) return nullptr;
    size_t n = 0;
    auto asms = g_api->domain_get_assemblies(sb_domain, &n);
    if (!asms) return nullptr;
    for (size_t i = 0; i < n; i++) {
        void* img = g_api->assembly_get_image(asms[i]);
        if (!img) continue;
        void* k = g_api->class_from_name(img, ns, name);
        if (k) return k;
    }
    return nullptr;
}

static void* scan_class_by_name(const char* name) {
    if (!sb_domain || !g_api->image_get_class_count || !g_api->image_get_class || !g_api->class_get_name) return nullptr;
    size_t n = 0;
    auto asms = g_api->domain_get_assemblies(sb_domain, &n);
    if (!asms) return nullptr;
    for (size_t i = 0; i < n; i++) {
        void* img = g_api->assembly_get_image(asms[i]);
        if (!img) continue;
        uint32_t cnt = g_api->image_get_class_count(img);
        for (uint32_t c = 0; c < cnt; c++) {
            void* k = g_api->image_get_class(img, c);
            if (!k) continue;
            const char* cn = g_api->class_get_name(k);
            if (cn && strcmp(cn, name) == 0) return k;
        }
    }
    return nullptr;
}

static void* sb_cls(const char* ns, const char* name) {
    void* k = find_class_ns(ns, name);
    if (!k) k = find_class_ns("", name);
    if (!k) k = scan_class_by_name(name);
    if (k && g_api->runtime_class_init) g_api->runtime_class_init(k);
    return k;
}

static void* meth(void* klass, const char* name, int argc) {
    return (klass && g_api->class_get_method_from_name) ?
        g_api->class_get_method_from_name(klass, name, argc) : nullptr;
}

static void* fld(void* klass, const char* name) {
    return (klass && g_api->class_get_field_from_name) ?
        g_api->class_get_field_from_name(klass, name) : nullptr;
}

static void* sb_type(void* klass) {
    if (!klass || !api_type_get_object || !g_api->class_get_type) return nullptr;
    return api_type_get_object(g_api->class_get_type(klass));
}

static void* find_obj_all(void* type) {
    static void* k_object = nullptr;
    if (!k_object) k_object = find_class_ns("UnityEngine", "Object");
    if (!k_object || !type) return nullptr;
    void* m = meth(k_object, "FindObjectsOfType", 1);
    if (!m) m = meth(k_object, "FindObjectsOfType", 2);
    if (!m) return nullptr;
    return invoke1(m, nullptr, type);
}

static void tr_set_pos(void* tr, Vec3 p) {
    static void* k_tr = nullptr;
    static void* m = nullptr;
    if (!k_tr) { k_tr = find_class_ns("UnityEngine", "Transform"); m = meth(k_tr, "set_position", 1); }
    if (tr && m) invoke1(m, tr, &p);
}

static Vec3 tr_get_pos(void* tr) {
    static void* k_tr = nullptr;
    static void* m = nullptr;
    if (!k_tr) { k_tr = find_class_ns("UnityEngine", "Transform"); m = meth(k_tr, "get_position", 0); }
    return (tr && m) ? r_vec3(invoke0(m, tr)) : v3(0,0,0);
}

static void tr_set_rot(void* tr, Quat q) {
    static void* k_tr = nullptr;
    static void* m = nullptr;
    if (!k_tr) { k_tr = find_class_ns("UnityEngine", "Transform"); m = meth(k_tr, "set_rotation", 1); }
    if (tr && m) invoke1(m, tr, &q);
}

static void tr_set_scale(void* tr, Vec3 s) {
    static void* k_tr = nullptr;
    static void* m = nullptr;
    if (!k_tr) { k_tr = find_class_ns("UnityEngine", "Transform"); m = meth(k_tr, "set_localScale", 1); }
    if (tr && m) invoke1(m, tr, &s);
}

// ----------------------------------------------------------------
// SB Prefab catalog
// ----------------------------------------------------------------
static const char* const g_sb_prefabs[] = {
    "AIVision","AMacrena","ArtistReward","AttackRat","AttackTrigger","Axe",
    "BaboonBackpack","BaboonDisplay","BaboonFighterNetwork","BaboonFling",
    "BaboonMiner","BaboonNet","BaboonNetworkPlayer","BaboonNetworkPlayer_SquidGame",
    "BaboonRagdoll","BaboonRPGNetwork","BaboonSaddle","BaboonSprayCan",
    "BabooPlayerGhost","BadWordManager","Banana","BananaPeel","BasicBoomBox",
    "BasketBall","BeachUmbrella","BearTrap","BigExplosion","BigFlashLight",
    "monsters/BigLarry","BigMushroom","BigSoda","BlackBlock","monsters/BlackGooGoo",
    "BloodFX","BlueBabooAi","BluePoolNoodle","Brick","BrickBlock","Bring",
    "Bullet","Bullet 1","Bullet 2","Bullet 3","Bullet 4","Bullet 5",
    "BurnedBaboonRagdoll","ButterflyWings","Club","CommandoSlingshot",
    "CompanionPet_Prototype","Confetti","CowboyRevolver","DaddyJonah",
    "DanceGrenade","DirtBlock","DiscoBlock","DoctorOutfit","DonPollo",
    "DracoGun","DreamSoda","EboyAhhSong","ElectricBoneSaw","EpicBoomBox",
    "ExtraLife","Fein","Flare","FlareGunProjectile","Flashlight","Football",
    "ForcefieldCone","monsters/Fred","Frisbee","GasMine","GiantWaterBalloon",
    "GlassBlock","Glock","GlueTrap","GoldenBat","GoldenGun","GooBall",
    "GrabbableEgg","GreenPoolNoodle","Grenade","GrenadeLauncher",
    "GrenadeLauncherCommon","Hit","ImprovisedGun","InvisibilitySoda",
    "JellyBean","Jetski","JumpScareSoda","LavaBlock","Lighting",
    "LongArmSodaLvl1","LongArmSodaLvl2","MachineGunBullet",
    "monsters/MeatMan","monsters/MeatManFast","MetalBow","MetalSlingshot",
    "MetalThrowingAxe","MonsterBait","MonsterPlayerBaboonNetworkPlayer",
    "MonsterXraySoda","MouseTrap","MusicalBlastBall","Pan","Pickaxe",
    "Pistol","PistolCommon","Platform","PoisonedBaboonRagdoll",
    "PrankSoda","Ragdoll","RagdollNoForce","RagdollSoda","RagdollV2",
    "RageSoda","RcCar","RedPoolNoodle","RestartGuns","Rifle","Rock",
    "RocketMissile","Rpg","RpgMissile","RustyPipe","ScarCommon",
    "ScrappyBow","ScrappyGrenade","ScrappySlingshot","Shank","Shield",
    "ShotgunCommon","SimpleHandGun","SkateBoard","Skibidi","SlappingFish",
    "SlappingKit","SmallerSoda","SmallSoda","SMGCommon","Sniper",
    "SniperCommon","SogSoda","SpecialBoomBox","Stick","StinkBomb",
    "StinkySoda","StopSign","Storm1","Storm2","Storm3","Storm4",
    "SuperSoakerGun","TeleporterDevice","ThrowingHook","Tire",
    "TranqGun","Ukulele","UnluckyGun","WaterBalloon","WaterGun",
    "WFX_Explosion Simple","WFX_Explosion Small","monsters/White",
    "WhitePillow","Wings","WoodenBat","WoodenBow","WoodenSlingshot",
    "WoodenThrowingAxe","XraySoda",
};
static const int g_prefab_count = (int)(sizeof(g_sb_prefabs) / sizeof(g_sb_prefabs[0]));

// ----------------------------------------------------------------
// Mod enum and mod table
// ----------------------------------------------------------------
enum ModKind { MK_TOGGLE, MK_ONESHOT, MK_SLIDER };

struct SbMod {
    const char* name;
    const char* cat;
    ModKind kind;
    bool enabled;
    bool was;
    float value;
    float vmin, vmax;
    const char* arg;
};

enum {
    // Movement
    M_FLY, M_FLYSPD, M_PLATFORMS, M_NOCLIP, M_JUMP, M_LOWGRAV, M_TPGUN, M_SPEED, M_GHOST, M_SCALER,
    // Misc
    M_ANTIKICK, M_RGB, M_PINK, M_CUSTOMNAME, M_FREEZEITEMS, M_OPENSTAFF,
    // OP
    M_LIGHTNING, M_RIGSPAM, M_RAGDOLLEXPLODE, M_FAKELAG, M_SPAMNAME, M_BIGHEAD, M_AUTOLEAVE, M_DESTROYALL,
    // VFX
    M_RPGPROJ, M_RPGSPAM, M_FLARE, M_SMITEGUN, M_PUSHALL, M_NUKEALARM, M_SMITEALL,
    // Monsters
    M_MONSPAWN,
    // Spawner
    M_SPAWN_PREV, M_SPAWN_NEXT, M_SPAWN_GUN, M_SPAWN_HAND, M_SPAWN_DESPAWN,
    // Player
    M_KICKGUN, M_FLINGGUN, M_TELEKINESIS,
    // Physics
    M_ORBIT, M_ORBIT_RAD, M_PULL,
    // Room
    M_SETMASTER, M_BRINGALL, M_LEAVE, M_AUTOMASTER,
    // All Players
    M_ALL_SMITE, M_ALL_KICK, M_ALL_DESTROY, M_ALL_FLING, M_ALL_BRING,
    M_ALL_MONSTER, M_ALL_UNMONSTER,
    // User
    M_USER_SMITE, M_USER_KILL, M_USER_VOICE, M_USER_MONSTER, M_USER_UNMONSTER,
    M_USER_TPGUN, M_USER_RGB,
    // Weapons (table-driven)
    M_WPN_PISTOL, M_WPN_SHOTGUN, M_WPN_RIFLE, M_WPN_SNIPER, M_WPN_GLOCK,
    M_WPN_RPG, M_WPN_GRENADE, M_WPN_WATERGUN, M_WPN_SOAKER,
    // Audio (table-driven)
    M_AUD_FEIN, M_AUD_SKIBIDI, M_AUD_EBOY,
    M_COUNT
};

static SbMod g_mods[M_COUNT];
static char g_sel_label[128] = "Banana (1/?)";
static int g_prefab_idx = 0;

static void register_mods() {
    memset(g_mods, 0, sizeof(g_mods));
    auto reg = [](int id, const char* cat, const char* name, ModKind k, float v=0, float mn=0, float mx=0, const char* a=nullptr) {
        g_mods[id] = {name, cat, k, false, false, v, mn, mx, a};
    };
    // Movement
    reg(M_FLY, "Movement", "Fly [B]", MK_TOGGLE);
    reg(M_FLYSPD, "Movement", "Fly Speed", MK_SLIDER, 15.f, 1.f, 50.f);
    reg(M_PLATFORMS, "Movement", "Platforms [Grip]", MK_TOGGLE);
    reg(M_NOCLIP, "Movement", "No Clip [RT]", MK_TOGGLE);
    reg(M_JUMP, "Movement", "Super Jump [RT]", MK_TOGGLE);
    reg(M_LOWGRAV, "Movement", "Low Gravity", MK_TOGGLE);
    reg(M_TPGUN, "Movement", "TP Gun [Grip+RT]", MK_TOGGLE);
    reg(M_SPEED, "Movement", "Speed Boost", MK_TOGGLE);
    reg(M_GHOST, "Movement", "Ghost Monkey [B]", MK_TOGGLE);
    reg(M_SCALER, "Movement", "Monke Scaler [RT/LT]", MK_TOGGLE);
    // Misc
    reg(M_ANTIKICK, "Misc", "Anti Kick", MK_TOGGLE);
    reg(M_RGB, "Misc", "RGB Color", MK_TOGGLE);
    reg(M_PINK, "Misc", "J0ker Pink", MK_ONESHOT);
    reg(M_CUSTOMNAME, "Misc", "Custom Name", MK_ONESHOT);
    reg(M_FREEZEITEMS, "Misc", "Freeze Item Gun", MK_TOGGLE);
    reg(M_OPENSTAFF, "Misc", "Open Staff", MK_ONESHOT);
    // OP
    reg(M_LIGHTNING, "OP", "Lightning Hands [RT]", MK_TOGGLE);
    reg(M_RIGSPAM, "OP", "Rig Spam [B]", MK_TOGGLE);
    reg(M_RAGDOLLEXPLODE, "OP", "Ragdoll Explode Gun", MK_TOGGLE);
    reg(M_FAKELAG, "OP", "Fake Lag All", MK_TOGGLE);
    reg(M_SPAMNAME, "OP", "Spam Name", MK_TOGGLE);
    reg(M_BIGHEAD, "OP", "Big Head", MK_TOGGLE);
    reg(M_AUTOLEAVE, "OP", "Auto Leave", MK_TOGGLE);
    reg(M_DESTROYALL, "OP", "Destroy All", MK_ONESHOT);
    // VFX
    reg(M_RPGPROJ, "VFX", "RPG Projectile [RT]", MK_TOGGLE);
    reg(M_RPGSPAM, "VFX", "RPG Spam [RT]", MK_TOGGLE);
    reg(M_FLARE, "VFX", "Flare Gun [RT]", MK_TOGGLE);
    reg(M_SMITEGUN, "VFX", "Smite Gun [Grip+RT]", MK_TOGGLE);
    reg(M_PUSHALL, "VFX", "Push All (Restart Guns)", MK_ONESHOT);
    reg(M_NUKEALARM, "VFX", "Nuke Alarm (Storm4)", MK_ONESHOT);
    reg(M_SMITEALL, "VFX", "Smite All", MK_ONESHOT);
    // Monsters
    reg(M_MONSPAWN, "Monsters", "Spawn All Monsters [RT]", MK_TOGGLE);
    // Spawner
    reg(M_SPAWN_PREV, "Spawner", "< Previous", MK_ONESHOT);
    reg(M_SPAWN_NEXT, "Spawner", "Next >", MK_ONESHOT);
    reg(M_SPAWN_GUN, "Spawner", "Spawn Gun [Grip+RT]", MK_TOGGLE);
    reg(M_SPAWN_HAND, "Spawner", "Spawn Hand [RT]", MK_TOGGLE);
    reg(M_SPAWN_DESPAWN, "Spawner", "Despawn All", MK_ONESHOT);
    // Player
    reg(M_KICKGUN, "Player", "Kick Gun [Grip+RT]", MK_TOGGLE);
    reg(M_FLINGGUN, "Player", "Fling Gun [Grip+RT]", MK_TOGGLE);
    reg(M_TELEKINESIS, "Player", "Telekinesis [Grip+RT]", MK_TOGGLE);
    // Physics
    reg(M_ORBIT, "Physics", "Orbit Items", MK_TOGGLE);
    reg(M_ORBIT_RAD, "Physics", "Orbit Radius", MK_SLIDER, 2.f, 0.5f, 8.f);
    reg(M_PULL, "Physics", "Pull Items Here", MK_ONESHOT);
    // Room
    reg(M_SETMASTER, "Room", "Set Master", MK_ONESHOT);
    reg(M_BRINGALL, "Room", "Bring All", MK_ONESHOT);
    reg(M_LEAVE, "Room", "Leave Room", MK_ONESHOT);
    reg(M_AUTOMASTER, "Room", "Auto Master", MK_TOGGLE);
    // All Players
    reg(M_ALL_SMITE, "All Players", "Smite All", MK_ONESHOT);
    reg(M_ALL_KICK, "All Players", "Kick All", MK_ONESHOT);
    reg(M_ALL_DESTROY, "All Players", "Destroy All Others", MK_ONESHOT);
    reg(M_ALL_FLING, "All Players", "Fling All", MK_ONESHOT);
    reg(M_ALL_BRING, "All Players", "Bring All", MK_ONESHOT);
    reg(M_ALL_MONSTER, "All Players", "Monster All", MK_ONESHOT);
    reg(M_ALL_UNMONSTER, "All Players", "Unmonster All", MK_ONESHOT);
    // User
    reg(M_USER_SMITE, "User", "Smite Self", MK_ONESHOT);
    reg(M_USER_KILL, "User", "Kill Self", MK_ONESHOT);
    reg(M_USER_VOICE, "User", "Change Voice", MK_ONESHOT);
    reg(M_USER_MONSTER, "User", "Monster Self", MK_ONESHOT);
    reg(M_USER_UNMONSTER, "User", "Unmonster Self", MK_ONESHOT);
    reg(M_USER_TPGUN, "User", "TP Gun [Grip+RT]", MK_TOGGLE);
    reg(M_USER_RGB, "User", "RGB Color", MK_TOGGLE);
    // Weapons (prefab guns)
    reg(M_WPN_PISTOL, "Weapons", "Pistol Gun", MK_TOGGLE, 0,0,0, "PistolCommon");
    reg(M_WPN_SHOTGUN, "Weapons", "Shotgun Gun", MK_TOGGLE, 0,0,0, "ShotgunCommon");
    reg(M_WPN_RIFLE, "Weapons", "Rifle Gun", MK_TOGGLE, 0,0,0, "Rifle");
    reg(M_WPN_SNIPER, "Weapons", "Sniper Gun", MK_TOGGLE, 0,0,0, "SniperCommon");
    reg(M_WPN_GLOCK, "Weapons", "Glock Gun", MK_TOGGLE, 0,0,0, "Glock");
    reg(M_WPN_RPG, "Weapons", "RPG Gun", MK_TOGGLE, 0,0,0, "Rpg");
    reg(M_WPN_GRENADE, "Weapons", "Grenade Gun", MK_TOGGLE, 0,0,0, "Grenade");
    reg(M_WPN_WATERGUN, "Weapons", "Water Gun", MK_TOGGLE, 0,0,0, "WaterGun");
    reg(M_WPN_SOAKER, "Weapons", "Super Soaker Gun", MK_TOGGLE, 0,0,0, "SuperSoakerGun");
    // Audio (prefab one-shots)
    reg(M_AUD_FEIN, "Audio", "Fein", MK_ONESHOT, 0,0,0, "Fein");
    reg(M_AUD_SKIBIDI, "Audio", "Skibidi", MK_ONESHOT, 0,0,0, "Skibidi");
    reg(M_AUD_EBOY, "Audio", "Eboy Ahh Song", MK_ONESHOT, 0,0,0, "EboyAhhSong");

    g_mods[M_ANTIKICK].enabled = true; // antikick on by default

    g_prefab_idx = 0;
    snprintf(g_sel_label, sizeof(g_sel_label), "%s (%d/%d)", g_sb_prefabs[0], 1, g_prefab_count);
}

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

// ----------------------------------------------------------------
// SB Game State
// ----------------------------------------------------------------
struct SbState {
    bool ready, ready_logged;
    long long last_try;
    uint32_t rng;
    // classes
    void *k_player, *k_pn, *k_pv, *k_np, *k_nps, *k_rb, *k_collider, *k_behaviour;
    void *k_cosmgr, *k_punsync, *k_monster, *k_hammer, *k_voicemod, *k_voicetype;
    void *k_go, *k_object;
    // PhotonNetwork statics
    void *m_pn_local, *m_pn_inroom, *m_pn_ismaster, *m_pn_setmaster, *m_pn_inst, *m_pn_sendall;
    void *m_pn_destroyobjs, *m_pn_leave, *m_pn_others, *m_pn_setnick, *m_pn_destroy;
    // GameObject/Object
    void *m_go_find, *m_go_getcomp, *m_go_createprim;
    void *m_obj_destroy;
    // Player
    void *m_player_inst;
    void *f_player_rb, *f_player_maxjump, *f_player_head;
    // NetworkPlayer
    void *f_np_pv, *f_np_head, *f_np_root, *f_np_body;
    // Rigidbody
    void *m_rb_setvel, *m_rb_getvel, *m_rb_grav, *m_rb_kine, *m_rb_setang;
    // Collider
    void *m_col_seten, *m_col_istrig;
    // NPS color
    void *m_nps_setcolor;
    // runtime
    int prefab_idx;
    long long next_light, next_rig, next_fake, next_spamname, next_auto, next_autoleave, next_ghost;
    long long next_rpg, next_rpg1000, next_flare, next_mon, next_spawn, next_gun, next_orbit_scan, next_despawn;
    bool despawn_pending;
    void *plat_l, *plat_r, *tk_obj, *rig_obj, *light_obj;
    long long rig_destroy_at;
    void *orbit[64];
    int orbit_n;
    float orbit_angle;
    bool ghost;
    float scale;
    int voice_idx, hue;
    void *pl_base_for;
    bool pl_base_ok;
    float base_maxjump;
    bool grav_saved;
    bool antikick_installed;
    Vec3 cam_pos;
};
static SbState g_sb;

// ----------------------------------------------------------------
// SB string helper
// ----------------------------------------------------------------
static void sb_str(void* s, char* out, size_t n) {
    if (!out || n == 0) return;
    out[0] = 0;
    if (!s) return;
    int32_t len = *(int32_t*)((uint8_t*)s + 0x10);
    const uint16_t* ch = (const uint16_t*)((uint8_t*)s + 0x14);
    if (len < 0) len = 0;
    if ((size_t)len > n - 1) len = (int32_t)(n - 1);
    size_t k = 0;
    for (int32_t i = 0; i < len; i++) out[k++] = ch[i] < 128 ? (char)ch[i] : '?';
    out[k] = 0;
}

// ----------------------------------------------------------------
// SB object helpers
// ----------------------------------------------------------------
static void* sb_obj_class(void* o) { return (o && g_api->object_get_class) ? g_api->object_get_class(o) : nullptr; }

static void* sb_ocall0(void* o, const char* name) {
    void* k = sb_obj_class(o);
    void* m = k ? meth(k, name, 0) : nullptr;
    return m ? invoke0(m, o) : nullptr;
}
static int32_t sb_ocall_i32(void* o, const char* name) { return r_i32(sb_ocall0(o, name)); }
static bool sb_ocall_bool(void* o, const char* name) { return r_bool(sb_ocall0(o, name)); }

static void* sb_go_comp(void* go, void* klass) {
    void* t = sb_type(klass);
    if (!go || !t || !g_sb.m_go_getcomp) return nullptr;
    return invoke1(g_sb.m_go_getcomp, go, t);
}

static void* sb_find_all_klass(void* klass) {
    void* t = sb_type(klass);
    return t ? find_obj_all(t) : nullptr;
}

static int sb_len(void* arr) { return (arr && g_api->array_length) ? (int)g_api->array_length(arr) : 0; }
static void** sb_data(void* arr) { return arr ? (void**)((uint8_t*)arr + 0x20) : nullptr; }

// ----------------------------------------------------------------
// Photon helpers
// ----------------------------------------------------------------
static int32_t sb_actor(void* pn_player) { return pn_player ? sb_ocall_i32(pn_player, "get_ActorNumber") : -1; }
static void* sb_local_pn() { return g_sb.m_pn_local ? invoke0(g_sb.m_pn_local, nullptr) : nullptr; }
static int32_t sb_local_actor() { return sb_actor(sb_local_pn()); }
static void sb_send_all() { if (g_sb.m_pn_sendall) invoke0(g_sb.m_pn_sendall, nullptr); }

static void sb_claim_master() {
    void* lp = sb_local_pn();
    if (lp && g_sb.m_pn_setmaster) invoke1(g_sb.m_pn_setmaster, nullptr, lp);
}

static void sb_set_nick(const char* s) {
    if (g_sb.m_pn_setnick && g_api->string_new) invoke1(g_sb.m_pn_setnick, nullptr, g_api->string_new(s));
}

static void* sb_inst(const char* prefab, Vec3 pos, Quat rot) {
    if (!g_sb.m_pn_inst || !g_api->string_new) return nullptr;
    void* s = g_api->string_new(prefab);
    if (!s) return nullptr;
    uint8_t group = 0;
    void* args[5] = {s, &pos, &rot, &group, nullptr};
    return invoke_m(g_sb.m_pn_inst, nullptr, args);
}

static void* sb_spawn(const char* prefab, Vec3 pos, Quat rot) {
    void* r = sb_inst(prefab, pos, rot);
    sb_send_all();
    return r;
}

static void sb_destroy(void* obj) {
    if (obj && g_sb.m_obj_destroy) invoke1(g_sb.m_obj_destroy, nullptr, obj);
}

// ----------------------------------------------------------------
// NetworkPlayer helpers
// ----------------------------------------------------------------
static void* sb_np_all() { return sb_find_all_klass(g_sb.k_np); }

static void* sb_np_pv(void* np) {
    if (!np || !g_sb.f_np_pv || !g_api->field_get_value) return nullptr;
    void* pv = nullptr;
    g_api->field_get_value(np, g_sb.f_np_pv, &pv);
    return pv;
}

static void* sb_np_owner(void* np) {
    void* pv = sb_np_pv(np);
    return pv ? sb_ocall0(pv, "get_Owner") : nullptr;
}

static int32_t sb_np_actor(void* np) { return sb_actor(sb_np_owner(np)); }
static void* sb_np_go(void* np) { return np ? sb_ocall0(np, "get_gameObject") : nullptr; }

static void* sb_obj_tr(void* obj) { return obj ? sb_ocall0(obj, "get_transform") : nullptr; }

static bool sb_is_self(void* np, int32_t me) {
    int32_t a = sb_np_actor(np);
    return me >= 0 && a == me;
}

static void* sb_np_field_tr(void* np, void* field) {
    if (!np || !field || !g_api->field_get_value) return nullptr;
    void* o = nullptr;
    g_api->field_get_value(np, field, &o);
    return o ? sb_obj_tr(o) : nullptr;
}

static Vec3 sb_np_pos(void* np) {
    void* tr = sb_np_field_tr(np, g_sb.f_np_head);
    if (!tr) tr = sb_np_field_tr(np, g_sb.f_np_root);
    if (!tr) tr = sb_obj_tr(sb_np_go(np));
    return tr ? tr_get_pos(tr) : v3(0,0,0);
}

static void* sb_np_rb(void* np) {
    void* go = sb_np_go(np);
    return go ? sb_go_comp(go, g_sb.k_rb) : nullptr;
}

static Vec3 sb_hand_fwd(Quat r) { return quat_rotate(r, v3(0.f, 0.f, 1.f)); }
static Vec3 sb_aim_point(Vec3 rpos, Quat rrot) { return v3_add(rpos, v3_mul(sb_hand_fwd(rrot), 4.0f)); }

static float sb_rand01() {
    g_sb.rng = g_sb.rng * 1664525u + 1013904223u;
    return (float)((g_sb.rng >> 8) & 0xFFFFFFu) / 16777216.0f;
}

// ----------------------------------------------------------------
// Rigidbody helpers
// ----------------------------------------------------------------
static void sb_rb_vel(void* rb, Vec3 v) { if (rb && g_sb.m_rb_setvel) invoke1(g_sb.m_rb_setvel, rb, &v); }
static Vec3 sb_rb_getvel(void* rb) { return (rb && g_sb.m_rb_getvel) ? r_vec3(invoke0(g_sb.m_rb_getvel, rb)) : v3(0,0,0); }
static void sb_rb_gravity(void* rb, bool on) { if (rb && g_sb.m_rb_grav) { bool b=on; invoke1(g_sb.m_rb_grav, rb, &b); } }
static void sb_rb_kinematic(void* rb, bool on) { if (rb && g_sb.m_rb_kine) { bool b=on; invoke1(g_sb.m_rb_kine, rb, &b); } }

// ----------------------------------------------------------------
// Player helpers
// ----------------------------------------------------------------
static void* sb_player() { return g_sb.m_player_inst ? invoke0(g_sb.m_player_inst, nullptr) : nullptr; }

static void* sb_player_rb_from(void* player) {
    if (!player || !g_sb.f_player_rb || !g_api->field_get_value) return nullptr;
    void* rb = nullptr;
    g_api->field_get_value(player, g_sb.f_player_rb, &rb);
    return rb;
}
static void* sb_player_rb() { return sb_player_rb_from(sb_player()); }

static void* sb_player_head_obj(void* player) {
    if (!player || !g_sb.f_player_head || !g_api->field_get_value) return nullptr;
    void* hc = nullptr;
    g_api->field_get_value(player, g_sb.f_player_head, &hc);
    return hc;
}

// ----------------------------------------------------------------
// Antikick hook
// ----------------------------------------------------------------
typedef void (*ReqKickFn)(void*, int32_t, const void*);
static ReqKickFn g_reqkick_orig = nullptr;

static void sb_hook_reqkick(void* self, int32_t actor, const void* method) {
    if (g_mods[M_ANTIKICK].enabled) {
        int32_t me = sb_local_actor();
        if (me >= 0 && actor == me) return;
    }
    if (g_reqkick_orig) g_reqkick_orig(self, actor, method);
}

static void sb_install_antikick() {
    if (g_sb.antikick_installed || !g_sb.k_punsync) return;
    void* m = meth(g_sb.k_punsync, "RequestKickActor", 1);
    if (!m) { g_sb.antikick_installed = true; return; }
    const void* cur = *(const void* const*)m;
    if (!cur || cur == (const void*)&sb_hook_reqkick) { g_sb.antikick_installed = true; return; }
    long ps = sysconf(_SC_PAGESIZE);
    if (ps <= 0) ps = 4096;
    uintptr_t page = (uintptr_t)m & ~(uintptr_t)(ps - 1);
    if (mprotect((void*)page, (size_t)ps, PROT_READ | PROT_WRITE) != 0) {
        g_sb.antikick_installed = true;
        return;
    }
    g_reqkick_orig = (ReqKickFn)(uintptr_t)cur;
    *(const void**)m = (const void*)&sb_hook_reqkick;
    __builtin___clear_cache((char*)m, (char*)m + sizeof(void*));
    g_sb.antikick_installed = true;
    LOGI("[+] Antikick hook installed");
}

// ----------------------------------------------------------------
// Action implementations
// ----------------------------------------------------------------
static void sb_smite_all() {
    int32_t me = sb_local_actor();
    void* arr = sb_np_all();
    int n = sb_len(arr); if (n > 64) n = 64;
    void** d = sb_data(arr);
    for (int i = 0; i < n; i++) {
        void* np = d ? d[i] : nullptr;
        if (!np) continue;
        void* owner = sb_np_owner(np);
        if (!owner || (me >= 0 && sb_actor(owner) == me)) continue;
        Vec3 base = sb_np_pos(np);
        Quat q = {0.707f, 0.707f, 0.0f, 0.0f};
        sb_inst("Lighting", v3_add(base, v3(2.f, 3.f, 0.f)), q);
    }
    sb_send_all();
}

static void sb_kick_actor_list(int32_t actor) {
    void* arr = sb_find_all_klass(g_sb.k_punsync);
    int n = sb_len(arr); if (n > 32) n = 32;
    void** d = sb_data(arr);
    void* m = meth(g_sb.k_punsync, "RequestKickActor", 1);
    if (!m) return;
    for (int i = 0; i < n; i++) {
        void* sync = d ? d[i] : nullptr;
        if (!sync) continue;
        int32_t a = actor;
        invoke1(m, sync, &a);
    }
}

static void sb_kick_all() {
    int32_t me = sb_local_actor();
    void* arr = sb_np_all();
    int n = sb_len(arr); if (n > 64) n = 64;
    void** d = sb_data(arr);
    for (int i = 0; i < n; i++) {
        void* np = d ? d[i] : nullptr;
        if (!np) continue;
        int32_t a = sb_np_actor(np);
        if (a >= 0 && a != me) sb_kick_actor_list(a);
    }
    sb_send_all();
}

static void sb_destroy_all_others() {
    if (!g_sb.m_pn_others || !g_sb.m_pn_destroyobjs) return;
    void* arr = invoke0(g_sb.m_pn_others, nullptr);
    int n = sb_len(arr); if (n > 64) n = 64;
    void** d = sb_data(arr);
    sb_claim_master();
    for (int i = 0; i < n; i++) {
        void* pl = d ? d[i] : nullptr;
        if (pl) invoke1(g_sb.m_pn_destroyobjs, nullptr, pl);
    }
    sb_send_all();
}

static void sb_fling_all() {
    int32_t me = sb_local_actor();
    Vec3 my_pos = g_sb.cam_pos;
    void* arr = sb_np_all();
    int n = sb_len(arr); if (n > 64) n = 64;
    void** d = sb_data(arr);
    for (int i = 0; i < n; i++) {
        void* np = d ? d[i] : nullptr;
        if (!np || sb_is_self(np, me)) continue;
        Vec3 p = sb_np_pos(np);
        Vec3 dir = v3_sub(p, my_pos);
        float len = v3_len(dir);
        if (len < 0.05f) continue;
        sb_rb_vel(sb_np_rb(np), v3_mul(v3_mul(dir, 1.0f/len), 40.0f));
    }
}

static void sb_bring_all() {
    int32_t me = sb_local_actor();
    Vec3 my_pos = g_sb.cam_pos;
    void* arr = sb_np_all();
    int n = sb_len(arr); if (n > 64) n = 64;
    void** d = sb_data(arr);
    for (int i = 0; i < n; i++) {
        void* np = d ? d[i] : nullptr;
        if (!np || sb_is_self(np, me)) continue;
        void* tr = sb_obj_tr(sb_np_go(np));
        if (tr) tr_set_pos(tr, my_pos);
        sb_rb_vel(sb_np_rb(np), v3(0,0,0));
    }
}

static void sb_monster_all(bool on) {
    if (!g_sb.k_monster) return;
    int32_t me = sb_local_actor();
    void* arr = sb_find_all_klass(g_sb.k_monster);
    int n = sb_len(arr); if (n > 64) n = 64;
    void** d = sb_data(arr);
    void* m = meth(g_sb.k_monster, on ? "ActivateMonster" : "DeactivateMonster", 0);
    if (!m) return;
    for (int i = 0; i < n; i++) {
        void* ctrl = d ? d[i] : nullptr;
        if (ctrl) invoke0(m, ctrl);
    }
    sb_send_all();
}

static void sb_tp_to(Vec3 dest) {
    void* pl = sb_player();
    if (!pl) return;
    void* rb = sb_player_rb_from(pl);
    sb_rb_vel(rb, v3(0,0,0));
    void* go = sb_ocall0(pl, "get_gameObject");
    void* tr = go ? sb_obj_tr(go) : nullptr;
    if (tr) tr_set_pos(tr, dest);
}

// ----------------------------------------------------------------
// OVRInput stubs (resolved at runtime)
// ----------------------------------------------------------------
static void* k_ovrinput = nullptr;
static void* m_ovr_btn = nullptr;
static void* m_ovr_axis1d = nullptr;
static void* m_ovr_pos = nullptr;
static void* m_ovr_rot = nullptr;

static bool ovr_btn(int btn, int ctrl) {
    if (!m_ovr_btn) return false;
    int32_t b = btn, c = ctrl;
    void* args[2] = {&b, &c};
    return r_bool(invoke_m(m_ovr_btn, nullptr, args));
}

static float ovr_axis1d(int axis, int ctrl) {
    if (!m_ovr_axis1d) return 0.f;
    int32_t a = axis, c = ctrl;
    void* args[2] = {&a, &c};
    return r_f32(invoke_m(m_ovr_axis1d, nullptr, args));
}

static Vec3 ovr_pos(int ctrl) {
    if (!m_ovr_pos) return v3(0,0,0);
    int32_t c = ctrl;
    return r_vec3(invoke1(m_ovr_pos, nullptr, &c));
}

static Quat ovr_rot(int ctrl) {
    if (!m_ovr_rot) return q_ident();
    int32_t c = ctrl;
    return r_quat(invoke1(m_ovr_rot, nullptr, &c));
}

// Controller constants
#define CTRL_LEFT  1
#define CTRL_RIGHT 2
#define BTN_B      2
#define BTN_RTRIG  0x2000
#define BTN_LGRIP  0x4000
#define BTN_RGRIP  0x8000

static bool sb_rt_held() { return ovr_btn(BTN_RTRIG, CTRL_RIGHT); }
static bool sb_rgrip() { return ovr_axis1d(2, CTRL_RIGHT) > 0.55f; }
static bool sb_b_held() { return ovr_btn(BTN_B, CTRL_RIGHT); }
static bool sb_lt_held() { return ovr_axis1d(1, CTRL_LEFT) > 0.55f; }

static bool g_prev_rt = false, g_prev_b = false;
static bool sb_rt_pressed() { return sb_rt_held() && !g_prev_rt; }
static bool sb_b_pressed() { return sb_b_held() && !g_prev_b; }

// ----------------------------------------------------------------
// Class/method resolution
// ----------------------------------------------------------------
static bool sb_ensure() {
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
    g_sb.k_go = find_class_ns("UnityEngine", "GameObject");
    g_sb.k_object = find_class_ns("UnityEngine", "Object");
    g_sb.k_cosmgr = sb_cls("ScaryBaboon.Features2_0.Cosmetics", "CosmeticManager");
    g_sb.k_punsync = sb_cls("ScaryBaboon.Features2_0.Cosmetics", "PunCosmeticSync");
    g_sb.k_monster = sb_cls("ScaryBaboon.Player", "BaboonMonsterPlayerController");
    g_sb.k_hammer = sb_cls("ScaryBaboon.Features2_0.Cosmetics.Behaviours", "ThunderHammerBehaviour");
    g_sb.k_voicemod = sb_cls("ScaryBaboon.GameModes.MonsterPlayer", "VoiceModifier");
    g_sb.k_voicetype = sb_cls("ScaryBaboon.GameModes.MonsterPlayer", "BaboonPlayerVoiceType");

    // OVRInput
    if (!k_ovrinput) {
        k_ovrinput = find_class_ns("", "OVRInput");
        if (k_ovrinput) {
            // Find the overloads with 2 params
            void* iter = nullptr;
            void* m;
            while ((m = g_api->class_get_methods(k_ovrinput, &iter)) != nullptr) {
                const char* mn = g_api->method_get_name(m);
                if (!mn) continue;
                if (strcmp(mn, "Get") == 0 && g_api->method_get_param_count(m) == 2) {
                    if (!m_ovr_btn) m_ovr_btn = m;
                    else if (!m_ovr_axis1d) m_ovr_axis1d = m;
                }
                if (strcmp(mn, "GetLocalControllerPosition") == 0) m_ovr_pos = m;
                if (strcmp(mn, "GetLocalControllerRotation") == 0) m_ovr_rot = m;
            }
        }
    }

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
    if (g_sb.k_go) {
        g_sb.m_go_find = meth(g_sb.k_go, "Find", 1);
        g_sb.m_go_getcomp = meth(g_sb.k_go, "GetComponent", 1);
        g_sb.m_go_createprim = meth(g_sb.k_go, "CreatePrimitive", 1);
    }
    if (g_sb.k_object) {
        g_sb.m_obj_destroy = meth(g_sb.k_object, "Destroy", 1);
    }
    if (g_sb.k_player) {
        g_sb.m_player_inst = meth(g_sb.k_player, "get_Instance", 0);
        g_sb.f_player_maxjump = fld(g_sb.k_player, "maxJumpSpeed");
        g_sb.f_player_head = fld(g_sb.k_player, "headCollider");
        // Find rigidbody field by type
        if (!g_sb.f_player_rb && api_class_get_fields && api_field_get_type && g_api->type_get_name) {
            void* iter = nullptr;
            void* f;
            while ((f = api_class_get_fields(g_sb.k_player, &iter)) != nullptr) {
                void* ft = api_field_get_type(f);
                const char* tn = ft ? g_api->type_get_name(ft) : nullptr;
                bool hit = tn && strstr(tn, "Rigidbody") != nullptr;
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
    g_sb.ready = g_sb.k_player && g_sb.k_pn && g_sb.k_np && g_sb.k_pv &&
                 g_sb.m_pn_inst && g_sb.m_player_inst && g_sb.m_rb_setvel;

    if (!g_sb.ready_logged) {
        LOGI("[SB] mods %s: player=%d pn=%d pv=%d np=%d rb=%d cosmgr=%d monster=%d ovr=%d",
             g_sb.ready ? "ready" : "waiting", !!g_sb.k_player, !!g_sb.k_pn, !!g_sb.k_pv,
             !!g_sb.k_np, !!g_sb.k_rb, !!g_sb.k_cosmgr, !!g_sb.k_monster, !!m_ovr_btn);
        if (g_sb.ready) g_sb.ready_logged = true;
    }
    return g_sb.ready;
}

// ----------------------------------------------------------------
// Mod tick (runs every frame)
// ----------------------------------------------------------------
static void sb_mods_tick() {
    if (!g_sb.ready || !sb_ensure()) return;
    long long now = mono_ns();

    // Get camera/hand poses from OVRInput
    Vec3 rpos = ovr_pos(CTRL_RIGHT);
    Quat rrot = ovr_rot(CTRL_RIGHT);
    Vec3 lpos = ovr_pos(CTRL_LEFT);
    Quat lrot = ovr_rot(CTRL_LEFT);
    g_sb.cam_pos = ovr_pos(0); // center eye

    void* player = sb_player();
    void* rb = sb_player_rb_from(player);

    // Save baselines
    if (player && player != g_sb.pl_base_for) {
        g_sb.pl_base_for = player;
        g_sb.pl_base_ok = false;
        g_sb.grav_saved = false;
    }
    if (player && !g_sb.pl_base_ok && g_sb.f_player_maxjump && g_api->field_get_value) {
        g_sb.base_maxjump = 0.f;
        g_api->field_get_value(player, g_sb.f_player_maxjump, &g_sb.base_maxjump);
        g_sb.pl_base_ok = g_sb.base_maxjump > 0.f;
    }

    // --- Movement ---
    if (g_mods[M_FLY].enabled && rb && sb_b_held()) {
        float spd = g_mods[M_FLYSPD].value;
        if (spd < 1.f) spd = 1.f;
        sb_rb_vel(rb, v3_mul(sb_hand_fwd(rrot), spd));
    }

    if (g_mods[M_JUMP].enabled && sb_rt_pressed() && rb)
        sb_rb_vel(rb, v3(0.f, 35.f, 0.f));

    if (g_mods[M_LOWGRAV].enabled) {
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

    if ((g_mods[M_TPGUN].enabled || g_mods[M_USER_TPGUN].enabled) && sb_rgrip() && sb_rt_pressed())
        sb_tp_to(sb_aim_point(rpos, rrot));

    int eb = sb_edge(M_SPEED);
    if (eb != 0 && player && g_sb.f_player_maxjump && g_api->field_set_value) {
        float v = eb > 0 ? 29.5f : (g_sb.pl_base_ok ? g_sb.base_maxjump : 9.5f);
        g_api->field_set_value(player, g_sb.f_player_maxjump, &v);
    }

    if (g_mods[M_GHOST].enabled && sb_b_pressed()) {
        if (now >= g_sb.next_ghost) {
            g_sb.next_ghost = now + 500000000LL;
            g_sb.ghost = !g_sb.ghost;
        }
    }

    if (g_mods[M_SCALER].enabled) {
        if (sb_rt_held()) g_sb.scale = fminf(g_sb.scale + 0.05f, 10.0f);
        else if (sb_lt_held()) g_sb.scale = fmaxf(g_sb.scale - 0.05f, 0.1f);
    } else if (g_sb.scale != 1.0f) {
        g_sb.scale = 1.0f;
    }

    // --- Misc ---
    bool rgb_on = g_mods[M_RGB].enabled || g_mods[M_USER_RGB].enabled;
    if (rgb_on && g_sb.m_nps_setcolor) {
        g_sb.hue = (g_sb.hue + 3) % 360;
        float h = (float)g_sb.hue / 60.0f;
        float x = 1.0f - fabsf(fmodf(h, 2.0f) - 1.0f);
        float r=1,g=1,b=1;
        if (h<1) {r=1;g=x;b=0;} else if (h<2) {r=x;g=1;b=0;} else if (h<3) {r=0;g=1;b=x;}
        else if (h<4) {r=0;g=x;b=1;} else if (h<5) {r=x;g=0;b=1;} else {r=1;g=0;b=x;}
        float a = 1.0f;
        void* args[4] = {&r, &g, &b, &a};
        invoke_m(g_sb.m_nps_setcolor, nullptr, args);
    }

    if (sb_fire(M_PINK) && g_sb.m_nps_setcolor) {
        float r=-9990.f, g=0.f, b=0.f, a=0.f;
        void* args[4] = {&r, &g, &b, &a};
        invoke_m(g_sb.m_nps_setcolor, nullptr, args);
    }

    if (sb_fire(M_CUSTOMNAME)) {
        static const char* names[5] = {
            "<color=red>HACKER</color>",
            "<color=cyan>GOD</color>",
            "<color=#FF00FF>MOD</color>",
            "<color=yellow>ZEUS</color>",
            "<color=#00FF00>GHOST</color>",
        };
        sb_set_nick(names[(int)(sb_rand01()*5.f)%5]);
    }

    if (sb_fire(M_OPENSTAFF) && g_sb.m_go_find && g_api->string_new) {
        void* go = invoke1(g_sb.m_go_find, nullptr, g_api->string_new("Mod"));
        if (go) sb_destroy(go);
    }

    // --- OP ---
    if (g_mods[M_LIGHTNING].enabled && sb_rt_held() && now >= g_sb.next_light) {
        g_sb.next_light = now + 500000000LL;
        if (g_sb.light_obj) sb_destroy(g_sb.light_obj);
        g_sb.light_obj = sb_spawn("Lighting", v3_add(rpos, v3(0.f, 0.2f, 0.f)), q_ident());
    }
    if (g_sb.light_obj && (!g_mods[M_LIGHTNING].enabled || !sb_rt_held())) {
        sb_destroy(g_sb.light_obj);
        g_sb.light_obj = nullptr;
    }

    if (g_sb.rig_obj && now >= g_sb.rig_destroy_at) { sb_destroy(g_sb.rig_obj); g_sb.rig_obj = nullptr; }
    if (g_mods[M_RIGSPAM].enabled && sb_b_held() && now >= g_sb.next_rig) {
        g_sb.next_rig = now + 100000000LL;
        g_sb.rig_obj = sb_spawn("BaboonNetworkPlayer_SquidGame", g_sb.cam_pos, q_ident());
        g_sb.rig_destroy_at = now + 150000000LL;
    }

    if (g_mods[M_RAGDOLLEXPLODE].enabled && sb_rgrip() && sb_rt_pressed()) {
        Vec3 aim = sb_aim_point(rpos, rrot);
        for (int i = 0; i < 15; i++) sb_inst("RagdollV2", aim, q_ident());
        sb_send_all();
    }

    if (g_mods[M_FAKELAG].enabled && now >= g_sb.next_fake) {
        g_sb.next_fake = now + 50000000LL;
        for (int i = 0; i < 20; i++) { void* o = sb_inst("ShotgunCommon", v3(0,-9999,0), q_ident()); sb_destroy(o); }
        sb_send_all();
    }

    if (g_mods[M_SPAMNAME].enabled && now >= g_sb.next_spamname) {
        g_sb.next_spamname = now + 500000000LL;
        char name[160];
        snprintf(name, sizeof(name), "<color=#%06x>NULLMOD_%04d</color>",
                 (unsigned)(sb_rand01() * 0xFFFFFFu) & 0xFFFFFFu, (int)(sb_rand01()*9999));
        sb_set_nick(name);
    }

    if (g_mods[M_AUTOLEAVE].enabled && g_sb.m_pn_leave && now >= g_sb.next_autoleave) {
        g_sb.next_autoleave = now + 10000000000LL;
        bool b = true;
        invoke1(g_sb.m_pn_leave, nullptr, &b);
    }

    if (sb_fire(M_DESTROYALL)) sb_destroy_all_others();

    // --- VFX ---
    if (g_mods[M_RPGPROJ].enabled && sb_rt_pressed()) sb_spawn("Bullet 3", rpos, rrot);
    if (g_mods[M_RPGSPAM].enabled && sb_rt_held() && now >= g_sb.next_rpg) {
        g_sb.next_rpg = now + 50000000LL;
        sb_spawn("Bullet 3", rpos, rrot);
    }
    if (g_mods[M_FLARE].enabled && sb_rt_held() && now >= g_sb.next_flare) {
        g_sb.next_flare = now + 100000000LL;
        sb_spawn("Flare", rpos, rrot);
    }
    if (g_mods[M_SMITEGUN].enabled && sb_rgrip() && sb_rt_held() && now >= g_sb.next_gun) {
        g_sb.next_gun = now + 250000000LL;
        Quat q = {0.707f, 0.707f, 0.0f, 0.0f};
        sb_spawn("Lighting", v3_add(sb_aim_point(rpos, rrot), v3(2,3,0)), q);
    }
    if (sb_fire(M_PUSHALL)) sb_spawn("RestartGuns", rpos, q_ident());
    if (sb_fire(M_NUKEALARM)) sb_spawn("Storm4", rpos, q_ident());
    if (sb_fire(M_SMITEALL)) sb_smite_all();

    // --- Monsters ---
    if (g_mods[M_MONSPAWN].enabled && sb_rt_held() && now >= g_sb.next_mon) {
        g_sb.next_mon = now + 150000000LL;
        static const char* mons[7] = {"monsters/BigLarry","monsters/MeatMan","monsters/MeatManFast",
            "monsters/White","monsters/BlackGooGoo","monsters/Fred","BabooBlue"};
        for (int i = 0; i < 7; i++) sb_inst(mons[i], rpos, rrot);
        sb_send_all();
    }

    // --- Spawner ---
    if (sb_fire(M_SPAWN_PREV)) {
        g_prefab_idx = (g_prefab_idx - 1 + g_prefab_count) % g_prefab_count;
        snprintf(g_sel_label, sizeof(g_sel_label), "%s (%d/%d)", g_sb_prefabs[g_prefab_idx], g_prefab_idx+1, g_prefab_count);
    }
    if (sb_fire(M_SPAWN_NEXT)) {
        g_prefab_idx = (g_prefab_idx + 1) % g_prefab_count;
        snprintf(g_sel_label, sizeof(g_sel_label), "%s (%d/%d)", g_sb_prefabs[g_prefab_idx], g_prefab_idx+1, g_prefab_count);
    }
    if (sb_fire(M_SPAWN_DESPAWN)) { g_sb.despawn_pending = true; g_sb.next_despawn = now + 1500000000LL; }
    if (g_sb.despawn_pending && now >= g_sb.next_despawn) {
        g_sb.despawn_pending = false;
        sb_claim_master();
        void* arr = sb_find_all_klass(g_sb.k_pv);
        int n = sb_len(arr); if (n > 256) n = 256;
        void** d = sb_data(arr);
        for (int i = 0; i < n; i++) {
            void* pv = d ? d[i] : nullptr;
            void* go = pv ? sb_ocall0(pv, "get_gameObject") : nullptr;
            if (!go) continue;
            if (g_sb.m_pn_destroy) invoke1(g_sb.m_pn_destroy, nullptr, go);
            else sb_destroy(go);
        }
        sb_send_all();
    }
    const char* sel = g_sb_prefabs[g_prefab_idx];
    if (g_mods[M_SPAWN_GUN].enabled && sb_rgrip() && sb_rt_held() && now >= g_sb.next_spawn) {
        g_sb.next_spawn = now + 50000000LL;
        sb_spawn(sel, sb_aim_point(rpos, rrot), q_ident());
    }
    if (g_mods[M_SPAWN_HAND].enabled && sb_rt_held() && now >= g_sb.next_spawn) {
        g_sb.next_spawn = now + 50000000LL;
        sb_spawn(sel, rpos, q_ident());
    }

    // --- Player ---
    if (g_mods[M_KICKGUN].enabled && sb_rgrip() && sb_rt_pressed()) {
        // Find nearest player to aim point
        Vec3 aim = sb_aim_point(rpos, rrot);
        int32_t me = sb_local_actor();
        void* arr = sb_np_all();
        int n = sb_len(arr); if (n > 64) n = 64;
        void** d = sb_data(arr);
        void* best = nullptr; float bestd = 3.0f;
        for (int i = 0; i < n; i++) {
            void* np = d ? d[i] : nullptr;
            if (!np || sb_is_self(np, me)) continue;
            float dist = v3_len(v3_sub(sb_np_pos(np), aim));
            if (dist < bestd) { bestd = dist; best = np; }
        }
        if (best) {
            int32_t a = sb_np_actor(best);
            if (a >= 0 && a != me) { sb_kick_actor_list(a); sb_send_all(); }
        }
    }

    if (g_mods[M_FLINGGUN].enabled && sb_rgrip() && sb_rt_pressed()) {
        Vec3 aim = sb_aim_point(rpos, rrot);
        int32_t me = sb_local_actor();
        void* arr = sb_np_all();
        int n = sb_len(arr); if (n > 64) n = 64;
        void** d = sb_data(arr);
        void* best = nullptr; float bestd = 3.0f;
        for (int i = 0; i < n; i++) {
            void* np = d ? d[i] : nullptr;
            if (!np || sb_is_self(np, me)) continue;
            float dist = v3_len(v3_sub(sb_np_pos(np), aim));
            if (dist < bestd) { bestd = dist; best = np; }
        }
        if (best) {
            Vec3 p = sb_np_pos(best);
            Vec3 dir = v3_sub(p, rpos);
            float len = v3_len(dir);
            if (len > 0.05f) sb_rb_vel(sb_np_rb(best), v3_mul(v3_mul(dir, 1.0f/len), 40.0f));
        }
    }

    // --- Weapons (table-driven prefab guns) ---
    for (int id = M_WPN_PISTOL; id <= M_WPN_SOAKER; id++) {
        if (!g_mods[id].enabled || !g_mods[id].arg) continue;
        if (sb_rgrip() && sb_rt_held() && now >= g_sb.next_gun) {
            g_sb.next_gun = now + 120000000LL;
            sb_spawn(g_mods[id].arg, sb_aim_point(rpos, rrot), q_ident());
        }
    }

    // --- Audio (table-driven one-shots) ---
    for (int id = M_AUD_FEIN; id <= M_AUD_EBOY; id++) {
        if (!sb_fire(id) || !g_mods[id].arg) continue;
        sb_spawn(g_mods[id].arg, rpos, q_ident());
    }

    // --- Room ---
    if (sb_fire(M_SETMASTER)) { sb_claim_master(); sb_send_all(); }
    if (sb_fire(M_BRINGALL)) sb_bring_all();
    if (sb_fire(M_LEAVE) && g_sb.m_pn_leave) { bool b=true; invoke1(g_sb.m_pn_leave, nullptr, &b); }
    if (g_mods[M_AUTOMASTER].enabled && now >= g_sb.next_auto) {
        g_sb.next_auto = now + 1000000000LL;
        bool inroom = g_sb.m_pn_inroom ? r_bool(invoke0(g_sb.m_pn_inroom, nullptr)) : false;
        bool ismaster = g_sb.m_pn_ismaster ? r_bool(invoke0(g_sb.m_pn_ismaster, nullptr)) : false;
        if (inroom && !ismaster) { sb_claim_master(); sb_send_all(); }
    }

    // --- All Players ---
    if (sb_fire(M_ALL_SMITE)) sb_smite_all();
    if (sb_fire(M_ALL_KICK)) sb_kick_all();
    if (sb_fire(M_ALL_DESTROY)) sb_destroy_all_others();
    if (sb_fire(M_ALL_FLING)) sb_fling_all();
    if (sb_fire(M_ALL_BRING)) sb_bring_all();
    if (sb_fire(M_ALL_MONSTER)) sb_monster_all(true);
    if (sb_fire(M_ALL_UNMONSTER)) sb_monster_all(false);

    // --- User ---
    if (sb_fire(M_USER_SMITE)) {
        Quat q = {0.707f, 0.707f, 0.0f, 0.0f};
        sb_spawn("Lighting", v3_add(g_sb.cam_pos, v3(2,3,0)), q);
    }
    if (sb_fire(M_USER_KILL)) {
        Quat q = {0.707f, 0.707f, 0.0f, 0.0f};
        sb_spawn("Lighting", v3_add(g_sb.cam_pos, v3(2,3,0)), q);
    }
    if (sb_fire(M_USER_MONSTER)) sb_monster_all(true); // simplified: monsters self
    if (sb_fire(M_USER_UNMONSTER)) sb_monster_all(false);

    // --- Physics: Orbit ---
    if (g_mods[M_ORBIT].enabled) {
        if (now >= g_sb.next_orbit_scan) {
            g_sb.next_orbit_scan = now + 2000000000LL;
            g_sb.orbit_n = 0;
            void* arr = sb_find_all_klass(g_sb.k_pv);
            int n = sb_len(arr); if (n > 256) n = 256;
            void** d = sb_data(arr);
            int32_t me = sb_local_actor();
            for (int i = 0; i < n && g_sb.orbit_n < 64; i++) {
                void* pv = d ? d[i] : nullptr;
                if (!pv) continue;
                void* owner = sb_ocall0(pv, "get_Owner");
                if (!owner || (me >= 0 && sb_actor(owner) != me)) continue;
                void* go = sb_ocall0(pv, "get_gameObject");
                if (!go) continue;
                void* orb_rb = sb_go_comp(go, g_sb.k_rb);
                if (!orb_rb) continue;
                sb_rb_kinematic(orb_rb, true);
                g_sb.orbit[g_sb.orbit_n++] = go;
            }
        }
        if (g_sb.orbit_n > 0) {
            g_sb.orbit_angle = fmodf(g_sb.orbit_angle + 3.0f, 360.0f);
            float radius = g_mods[M_ORBIT_RAD].value;
            if (radius < 0.5f) radius = 0.5f;
            float step = 360.0f / (float)g_sb.orbit_n;
            for (int i = 0; i < g_sb.orbit_n; i++) {
                void* tr = sb_obj_tr(g_sb.orbit[i]);
                if (!tr) continue;
                float a = (g_sb.orbit_angle + (float)i * step) * 0.017453292f;
                tr_set_pos(tr, v3(g_sb.cam_pos.x + cosf(a)*radius, g_sb.cam_pos.y, g_sb.cam_pos.z + sinf(a)*radius));
            }
        }
    } else if (g_sb.orbit_n > 0) {
        for (int i = 0; i < g_sb.orbit_n; i++) {
            void* orb_rb = g_sb.orbit[i] ? sb_go_comp(g_sb.orbit[i], g_sb.k_rb) : nullptr;
            if (orb_rb) sb_rb_kinematic(orb_rb, false);
        }
        g_sb.orbit_n = 0;
    }

    if (sb_fire(M_PULL) && sb_rgrip()) {
        Vec3 aim = sb_aim_point(rpos, rrot);
        sb_claim_master();
        void* arr = sb_find_all_klass(g_sb.k_pv);
        int n = sb_len(arr); if (n > 256) n = 256;
        void** d = sb_data(arr);
        for (int i = 0; i < n; i++) {
            void* pv = d ? d[i] : nullptr;
            void* go = pv ? sb_ocall0(pv, "get_gameObject") : nullptr;
            if (!go) continue;
            void* tr = sb_obj_tr(go);
            if (tr) tr_set_pos(tr, aim);
        }
    }

    g_prev_rt = sb_rt_held();
    g_prev_b = sb_b_held();
}

// ----------------------------------------------------------------
// ImGui menu rendering
// ----------------------------------------------------------------
static void draw_tab(const char* cat) {
    for (int i = 0; i < M_COUNT; i++) {
        SbMod& m = g_mods[i];
        if (!m.name || !m.cat || strcmp(m.cat, cat) != 0) continue;

        ImGui::PushID(i);
        if (m.kind == MK_TOGGLE) {
            ImGui::Checkbox(m.name, &m.enabled);
        } else if (m.kind == MK_ONESHOT) {
            if (ImGui::Button(m.name, ImVec2(-1, 0))) {
                m.enabled = true;
            }
        } else if (m.kind == MK_SLIDER) {
            ImGui::SliderFloat(m.name, &m.value, m.vmin, m.vmax);
        }
        ImGui::PopID();
    }
}

extern "C" void game_menu_render() {
    ImGui::SetNextWindowPos(ImVec2(20, 20), ImGuiCond_FirstUseEver);
    ImGui::SetNextWindowSize(ImVec2(460, 400), ImGuiCond_FirstUseEver);

    ImGui::Begin("NM | Scary Baboon", nullptr,
        ImGuiWindowFlags_NoCollapse);

    if (!g_sb.ready) {
        ImGui::TextColored(ImVec4(1,0.5f,0,1), "Resolving IL2CPP classes...");
        ImGui::Text("Player: %s", g_sb.k_player ? "OK" : "...");
        ImGui::Text("PhotonNetwork: %s", g_sb.k_pn ? "OK" : "...");
        ImGui::Text("NetworkPlayer: %s", g_sb.k_np ? "OK" : "...");
        ImGui::Text("OVRInput: %s", m_ovr_btn ? "OK" : "...");
    } else {
        if (ImGui::BeginTabBar("SBTabs")) {
            if (ImGui::BeginTabItem("Movement")) { draw_tab("Movement"); ImGui::EndTabItem(); }
            if (ImGui::BeginTabItem("Misc")) { draw_tab("Misc"); ImGui::EndTabItem(); }
            if (ImGui::BeginTabItem("OP")) { draw_tab("OP"); ImGui::EndTabItem(); }
            if (ImGui::BeginTabItem("VFX")) { draw_tab("VFX"); ImGui::EndTabItem(); }
            if (ImGui::BeginTabItem("Weapons")) { draw_tab("Weapons"); ImGui::EndTabItem(); }
            if (ImGui::BeginTabItem("Monsters")) { draw_tab("Monsters"); ImGui::EndTabItem(); }
            if (ImGui::BeginTabItem("Spawner")) {
                ImGui::TextColored(ImVec4(1,0.6f,0,1), "%s", g_sel_label);
                draw_tab("Spawner");
                ImGui::EndTabItem();
            }
            if (ImGui::BeginTabItem("Player")) { draw_tab("Player"); ImGui::EndTabItem(); }
            if (ImGui::BeginTabItem("Physics")) { draw_tab("Physics"); ImGui::EndTabItem(); }
            if (ImGui::BeginTabItem("Room")) { draw_tab("Room"); ImGui::EndTabItem(); }
            if (ImGui::BeginTabItem("Audio")) { draw_tab("Audio"); ImGui::EndTabItem(); }
            if (ImGui::BeginTabItem("All")) { draw_tab("All Players"); ImGui::EndTabItem(); }
            if (ImGui::BeginTabItem("User")) { draw_tab("User"); ImGui::EndTabItem(); }
            ImGui::EndTabBar();
        }
    }

    ImGui::End();
}

// ----------------------------------------------------------------
// Game tick callback (runs every frame, menu visible or not)
// ----------------------------------------------------------------
static void sb_tick() {
    if (!g_api) return;
    if (!sb_domain) sb_domain = g_api->domain_get ? g_api->domain_get() : nullptr;
    sb_ensure();
    sb_mods_tick();
}

// ----------------------------------------------------------------
// Framework exports
// ----------------------------------------------------------------
extern "C" const char* game_name() {
    return "Scary Baboon";
}

extern "C" void game_init(struct Il2CppApi* api) {
    g_api = api;
    memset(&g_sb, 0, sizeof(g_sb));
    resolve_extras();
    register_mods();

    // Attach IL2CPP thread
    if (!sb_domain && g_api->domain_get) sb_domain = g_api->domain_get();
    if (sb_domain && g_api->thread_attach) g_api->thread_attach(sb_domain);

    // Register tick callback so mods run every frame
    nm_set_tick_callback(sb_tick);

    LOGI("=== Scary Baboon module initialized ===");
    LOGI("Package: com.BabTeam.Baboon");
    LOGI("Mods: %d | Prefabs: %d", M_COUNT, g_prefab_count);
}
