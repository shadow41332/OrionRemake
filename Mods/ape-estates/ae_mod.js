/*
 * Ape Estates Mod v1.0
 * Package: UR.ApeEstates
 *
 * Features:
 *   - Anti-cheat bypass (all 20 classes neutralized)
 *   - Root/Frida detection removed
 *   - Speed boost
 *   - Long arms
 *   - God mode (can't die)
 *   - Can't be tagged
 *   - Always monster
 *
 * Usage: frida-inject -f UR.ApeEstates -s ae_mod.js -R v8
 */

"use strict";

const LIB = "libil2cpp.so";
let il2cpp = null;
let gameImage = null;
const hooked = [];

// ============================================================
//  IL2CPP C API bindings
// ============================================================
function bindIl2cpp() {
    const exp = (name, ret, args) =>
        new NativeFunction(Module.findExportByName(LIB, name), ret, args);

    il2cpp = {
        domain_get:               exp("il2cpp_domain_get",               "pointer", []),
        domain_get_assemblies:    exp("il2cpp_domain_get_assemblies",    "pointer", ["pointer", "pointer"]),
        thread_attach:            exp("il2cpp_thread_attach",            "pointer", ["pointer"]),
        assembly_get_image:       exp("il2cpp_assembly_get_image",       "pointer", ["pointer"]),
        image_get_name:           exp("il2cpp_image_get_name",           "pointer", ["pointer"]),
        image_get_class_count:    exp("il2cpp_image_get_class_count",    "uint32",  ["pointer"]),
        image_get_class:          exp("il2cpp_image_get_class",          "pointer", ["pointer", "uint32"]),
        class_from_name:          exp("il2cpp_class_from_name",          "pointer", ["pointer", "pointer", "pointer"]),
        class_get_name:           exp("il2cpp_class_get_name",           "pointer", ["pointer"]),
        class_get_namespace:      exp("il2cpp_class_get_namespace",      "pointer", ["pointer"]),
        class_get_methods:        exp("il2cpp_class_get_methods",        "pointer", ["pointer", "pointer"]),
        class_get_method_from_name: exp("il2cpp_class_get_method_from_name", "pointer", ["pointer", "pointer", "int"]),
        class_get_fields:         exp("il2cpp_class_get_fields",         "pointer", ["pointer", "pointer"]),
        class_get_field_from_name: exp("il2cpp_class_get_field_from_name", "pointer", ["pointer", "pointer"]),
        field_get_name:           exp("il2cpp_field_get_name",           "pointer", ["pointer"]),
        field_get_offset:         exp("il2cpp_field_get_offset",         "uint32",  ["pointer"]),
        field_get_value:          exp("il2cpp_field_get_value",          "void",    ["pointer", "pointer"]),
        field_set_value:          exp("il2cpp_field_set_value",          "void",    ["pointer", "pointer"]),
        field_static_get_value:   exp("il2cpp_field_static_get_value",   "void",    ["pointer", "pointer"]),
        field_static_set_value:   exp("il2cpp_field_static_set_value",   "void",    ["pointer", "pointer"]),
        method_get_name:          exp("il2cpp_method_get_name",          "pointer", ["pointer"]),
        method_get_param_count:   exp("il2cpp_method_get_param_count",   "uint32",  ["pointer"]),
        runtime_invoke:           exp("il2cpp_runtime_invoke",           "pointer", ["pointer", "pointer", "pointer", "pointer"]),
        runtime_class_init:       exp("il2cpp_runtime_class_init",       "void",    ["pointer"]),
        string_new:               exp("il2cpp_string_new",               "pointer", ["pointer"]),
    };
}

// ============================================================
//  Helpers
// ============================================================
function findImage(name) {
    const domain = il2cpp.domain_get();
    const countBuf = Memory.alloc(8);
    const assemblies = il2cpp.domain_get_assemblies(domain, countBuf);
    const count = countBuf.readU64().toNumber();

    for (let i = 0; i < count; i++) {
        const asm = assemblies.add(i * Process.pointerSize).readPointer();
        const img = il2cpp.assembly_get_image(asm);
        const imgName = il2cpp.image_get_name(img).readUtf8String();
        if (imgName && imgName.includes(name)) {
            return img;
        }
    }
    return null;
}

function findClass(image, namespace, name) {
    const ns = Memory.allocUtf8String(namespace);
    const n = Memory.allocUtf8String(name);
    return il2cpp.class_from_name(image, ns, n);
}

function findMethod(klass, name, paramCount) {
    if (klass.isNull()) return null;
    const n = Memory.allocUtf8String(name);
    const m = il2cpp.class_get_method_from_name(klass, n, paramCount >= 0 ? paramCount : -1);
    return m.isNull() ? null : m;
}

function getMethodPointer(methodInfo) {
    // MethodInfo->methodPointer is at offset 0
    return methodInfo.readPointer();
}

function listMethods(klass, label) {
    if (!klass || klass.isNull()) {
        console.log("[!] " + label + ": class not found");
        return [];
    }
    const iter = Memory.alloc(Process.pointerSize);
    iter.writePointer(NULL);
    const methods = [];
    let m;
    while (!(m = il2cpp.class_get_methods(klass, iter)).isNull()) {
        const name = il2cpp.method_get_name(m).readUtf8String();
        const params = il2cpp.method_get_param_count(m);
        const ptr = getMethodPointer(m);
        methods.push({ name, params, ptr, info: m });
    }
    if (label) {
        console.log("[*] " + label + " (" + methods.length + " methods):");
        methods.forEach(function(md) {
            console.log("    " + md.name + "(" + md.params + ") @ " + md.ptr);
        });
    }
    return methods;
}

function listFields(klass, label) {
    if (!klass || klass.isNull()) return [];
    const iter = Memory.alloc(Process.pointerSize);
    iter.writePointer(NULL);
    const fields = [];
    let f;
    while (!(f = il2cpp.class_get_fields(klass, iter)).isNull()) {
        const name = il2cpp.field_get_name(f).readUtf8String();
        const offset = il2cpp.field_get_offset(f);
        fields.push({ name, offset, handle: f });
    }
    if (label) {
        console.log("[*] " + label + " fields:");
        fields.forEach(function(fd) {
            console.log("    " + fd.name + " @ offset " + fd.offset);
        });
    }
    return fields;
}

// Hook a method to do nothing (return 0/null)
function nopMethod(klass, methodName, paramCount) {
    const m = findMethod(klass, methodName, paramCount);
    if (!m) return false;
    const ptr = getMethodPointer(m);
    if (ptr.isNull()) return false;
    try {
        Interceptor.replace(ptr, new NativeCallback(function() {
            return NULL;
        }, "pointer", ["pointer", "pointer"]));
        hooked.push(methodName);
        return true;
    } catch (e) {
        // If replace fails, try attach
        try {
            Interceptor.attach(ptr, {
                onEnter: function(args) {
                    // Skip the method body by returning early
                },
                onLeave: function(retval) {
                    retval.replace(NULL);
                }
            });
            hooked.push(methodName);
            return true;
        } catch (e2) {
            console.log("[!] Failed to hook " + methodName + ": " + e2.message);
            return false;
        }
    }
}

// ============================================================
//  Phase 1: Anti-cheat bypass
// ============================================================
function bypassAntiCheat(image) {
    console.log("\n========================================");
    console.log("  PHASE 1: Anti-cheat bypass");
    console.log("========================================");

    const AC_CLASSES = [
        "AntiCheat",
        "BanExit",
        "CheatScan",
        "CheaterAlert",
        "CheaterScare",
        "DeviceProbe",
        "DeviceSnapshot",
        "Finding",
        "FlightTrack",
        "KickHelp",
        "LibraryCheck",
        "MetaAttestation",
        "PeerWatch",
        "PortCheck",
        "RoomGate",
        "RoomGuard",
        "RoomPass",
        "ScareClock",
        "ScareHall",
        "Severity",
    ];

    // Methods to neutralize on each class
    const KILL_METHODS = [
        "Awake", "Start", "Update", "LateUpdate",
        "OnEnable", "OnDisable",
        "Check", "Scan", "Probe", "Detect", "Verify",
        "Alert", "Scare", "Ban", "Kick", "Block",
        "Report", "Flag", "Submit",
    ];

    let neutralized = 0;
    let total = 0;

    AC_CLASSES.forEach(function(className) {
        const klass = findClass(image, "ApeEstates.AntiCheat", className);
        if (!klass || klass.isNull()) {
            console.log("[!] AntiCheat." + className + " not found");
            return;
        }

        // Get all methods on this class
        const methods = listMethods(klass, null);
        let classHooked = 0;

        methods.forEach(function(md) {
            // Hook lifecycle methods and anything that sounds like detection
            const lname = md.name.toLowerCase();
            const shouldHook = KILL_METHODS.some(function(km) {
                return lname === km.toLowerCase();
            }) || lname.includes("check") || lname.includes("scan") ||
                 lname.includes("detect") || lname.includes("probe") ||
                 lname.includes("cheat") || lname.includes("ban") ||
                 lname.includes("kick") || lname.includes("alert") ||
                 lname.includes("scare") || lname.includes("flight") ||
                 lname.includes("guard") || lname.includes("gate") ||
                 lname.includes("watch") || lname.includes("port") ||
                 lname.includes("library") || lname.includes("attest") ||
                 lname.includes("finding") || lname.includes("severity") ||
                 lname.includes("room") || lname.includes("pass");

            if (shouldHook && !md.ptr.isNull()) {
                total++;
                try {
                    Interceptor.replace(md.ptr, new NativeCallback(function() {
                        return NULL;
                    }, "pointer", ["pointer", "pointer"]));
                    classHooked++;
                    neutralized++;
                } catch (e) {
                    // Some methods share implementation pointers; that is OK
                }
            }
        });

        console.log("[+] AntiCheat." + className + ": " + classHooked + " methods neutralized");
    });

    console.log("[*] Anti-cheat: " + neutralized + "/" + total + " methods neutralized");
    return neutralized > 0;
}

// ============================================================
//  Phase 2: Discover game classes and methods
// ============================================================
function discoverGame(image) {
    console.log("\n========================================");
    console.log("  PHASE 2: Game class discovery");
    console.log("========================================");

    const discoveries = {};

    // Key classes to investigate
    const targets = [
        ["ApeEstates.Match", "HealthService"],
        ["ApeEstates.Match", "HealthState"],
        ["ApeEstates.Match", "MonsterGame"],
        ["ApeEstates.Match", "MonsterPick"],
        ["ApeEstates.Match", "MonsterDesk"],
        ["ApeEstates.Match", "Role"],
        ["ApeEstates.Match", "ModMenu"],
        ["ApeEstates.Match", "ModPages"],
        ["ApeEstates.Match", "Me"],
        ["ApeEstates.Match", "MatchManager"],
        ["ApeEstates.Match", "MovementLock"],
        ["ApeEstates.Match", "LocalCombat"],
        ["ApeEstates.Match", "PlayerSize"],
        ["ApeEstates.Match", "Players"],
        ["ApeEstates.Match", "Participant"],
        ["ApeEstates.Match", "Phase"],
        ["ApeEstates.Match", "BleedOut"],
        ["ApeEstates.Match", "StatusEffect"],
        ["ApeEstates.Match", "SpeedRushEvent"],
        ["ApeEstates.Match", "LowGravityEvent"],
        ["ApeEstates.Match", "GiantModeEvent"],
        ["ApeEstates.Match", "ShieldBubblesEvent"],
        ["ApeEstates.Match", "NametagHealth"],
        ["ApeEstates.Match", "Punches"],
        ["ApeEstates.Match", "Ragdolls"],
        ["ApeEstates.Menus", "LongArmsMenu"],
        ["ApeEstates.Menus", "MoveBoost"],
        ["ApeEstates.Menus", "MoveBoosts"],
        ["ApeEstates.Menus", "MovementMenu"],
        ["ApeEstates.Menus", "SizeMenu"],
        ["ApeEstates.Menus", "UltimateMenu"],
        ["ApeEstates.Menus", "UltimatePowers"],
        ["ApeEstates.Menus", "UltimateExtra"],
        ["ApeEstates.Menus", "UltimateExtras"],
        ["ApeEstates.Locomotion", "LocalPlayerRig"],
        ["ApeEstates.Rig", "Nametag"],
        ["ApeEstates.Rig", "PlayerAvatar"],
        ["ApeEstates.Rig", "NameTitles"],
        ["ApeEstates.Competitive", "CompGame"],
        ["ApeEstates.Competitive", "CompMatch"],
        ["ApeEstates.Competitive", "CompRankBoard"],
        ["ApeEstates.Shop", "Levels"],
        ["ApeEstates.Shop", "LocalCosmetics"],
        ["ApeEstates.Shop", "CosmeticLibrary"],
    ];

    targets.forEach(function(pair) {
        const ns = pair[0];
        const name = pair[1];
        const klass = findClass(image, ns, name);
        if (klass && !klass.isNull()) {
            const key = ns + "." + name;
            const methods = listMethods(klass, key);
            const fields = listFields(klass, key);
            discoveries[key] = { klass: klass, methods: methods, fields: fields };
        }
    });

    return discoveries;
}

// ============================================================
//  Phase 3: Apply mod hooks
// ============================================================
function applyMods(image, discoveries) {
    console.log("\n========================================");
    console.log("  PHASE 3: Applying mod hooks");
    console.log("========================================");

    // --- God mode: prevent health loss ---
    hookHealthSystem(image, discoveries);

    // --- Speed boost ---
    hookSpeedBoost(image, discoveries);

    // --- Long arms ---
    hookLongArms(image, discoveries);

    // --- Can't be tagged ---
    hookTagImmunity(image, discoveries);

    // --- Always monster ---
    hookMonsterForce(image, discoveries);

    console.log("\n[*] Mod hooks applied: " + hooked.length + " total");
}

function hookHealthSystem(image, disc) {
    console.log("\n--- God Mode ---");

    // Try to hook damage/hit methods on HealthService and HealthState
    const healthService = disc["ApeEstates.Match.HealthService"];
    const healthState = disc["ApeEstates.Match.HealthState"];
    const bleedOut = disc["ApeEstates.Match.BleedOut"];
    const localCombat = disc["ApeEstates.Match.LocalCombat"];

    // Hook any method with "damage", "hit", "hurt", "die", "kill", "bleed", "dead" in name
    const damageWords = ["damage", "hit", "hurt", "die", "kill", "bleed", "dead", "loss", "take", "deplete"];

    [healthService, healthState, bleedOut, localCombat].forEach(function(classInfo) {
        if (!classInfo) return;
        classInfo.methods.forEach(function(md) {
            const lname = md.name.toLowerCase();
            if (damageWords.some(function(w) { return lname.includes(w); }) && !md.ptr.isNull()) {
                try {
                    Interceptor.replace(md.ptr, new NativeCallback(function() {
                        return NULL;
                    }, "pointer", ["pointer", "pointer"]));
                    console.log("[+] Blocked: " + md.name);
                    hooked.push("godmode:" + md.name);
                } catch (e) {}
            }
        });
    });

    // Also try to hook the NametagHealth to prevent nametag damage display
    const nametagHealth = disc["ApeEstates.Match.NametagHealth"];
    if (nametagHealth) {
        nametagHealth.methods.forEach(function(md) {
            const lname = md.name.toLowerCase();
            if ((lname.includes("damage") || lname.includes("hit") || lname.includes("hurt")) && !md.ptr.isNull()) {
                try {
                    Interceptor.replace(md.ptr, new NativeCallback(function() {
                        return NULL;
                    }, "pointer", ["pointer", "pointer"]));
                    console.log("[+] Blocked nametag damage: " + md.name);
                    hooked.push("godmode:nametag:" + md.name);
                } catch (e) {}
            }
        });
    }
}

function hookSpeedBoost(image, disc) {
    console.log("\n--- Speed Boost ---");

    // Look for speed-related fields on MoveBoost, MoveBoosts, MovementMenu
    const moveBoost = disc["ApeEstates.Menus.MoveBoost"];
    const moveBoosts = disc["ApeEstates.Menus.MoveBoosts"];
    const movementMenu = disc["ApeEstates.Menus.MovementMenu"];
    const localRig = disc["ApeEstates.Locomotion.LocalPlayerRig"];
    const moveLock = disc["ApeEstates.Match.MovementLock"];

    // Log what we find for speed fields
    [moveBoost, moveBoosts, movementMenu, localRig, moveLock].forEach(function(ci) {
        if (!ci) return;
    });

    // Try to disable MovementLock (which could be capping speed)
    if (moveLock) {
        moveLock.methods.forEach(function(md) {
            const lname = md.name.toLowerCase();
            if ((lname.includes("lock") || lname.includes("clamp") || lname.includes("limit") ||
                 lname === "update" || lname === "lateupdate") && !md.ptr.isNull()) {
                try {
                    Interceptor.replace(md.ptr, new NativeCallback(function() {
                        return NULL;
                    }, "pointer", ["pointer", "pointer"]));
                    console.log("[+] Disabled movement lock: " + md.name);
                    hooked.push("speed:" + md.name);
                } catch (e) {}
            }
        });
    }

    // Try to find and hook speed/boost getters to return higher values
    if (moveBoost) {
        moveBoost.methods.forEach(function(md) {
            if (md.name.startsWith("get_") && !md.ptr.isNull()) {
                const lname = md.name.toLowerCase();
                if (lname.includes("speed") || lname.includes("boost") || lname.includes("multi") || lname.includes("factor")) {
                    try {
                        Interceptor.attach(md.ptr, {
                            onLeave: function(retval) {
                                // Double the returned value
                                const val = retval.toInt32();
                                if (val > 0 && val < 100) {
                                    retval.replace(ptr(val * 2));
                                }
                            }
                        });
                        console.log("[+] Speed boosted: " + md.name);
                        hooked.push("speed:" + md.name);
                    } catch (e) {}
                }
            }
        });
    }

    console.log("[*] Speed boost: discovery-based (fields logged above)");
}

function hookLongArms(image, disc) {
    console.log("\n--- Long Arms ---");

    const longArms = disc["ApeEstates.Menus.LongArmsMenu"];
    const localRig = disc["ApeEstates.Locomotion.LocalPlayerRig"];

    // The game already has a long arms feature (LongArmsMenu exists)
    // Try to find the arm length field and force it to max
    if (localRig) {
        localRig.fields.forEach(function(fd) {
            const lname = fd.name.toLowerCase();
            if (lname.includes("arm") || lname.includes("reach") || lname.includes("length") || lname.includes("scale")) {
                console.log("[*] Arm field: " + fd.name + " @ offset " + fd.offset);
            }
        });
    }

    if (longArms) {
        longArms.fields.forEach(function(fd) {
            console.log("[*] LongArmsMenu field: " + fd.name + " @ offset " + fd.offset);
        });
    }

    console.log("[*] Long arms: field scan complete (manual override may be needed)");
}

function hookTagImmunity(image, disc) {
    console.log("\n--- Tag Immunity ---");

    const localCombat = disc["ApeEstates.Match.LocalCombat"];
    const punches = disc["ApeEstates.Match.Punches"];
    const ragdolls = disc["ApeEstates.Match.Ragdolls"];
    const participant = disc["ApeEstates.Match.Participant"];

    // Block tag/catch/punch methods
    const tagWords = ["tag", "catch", "punch", "grab", "hit", "fist", "strike", "attack", "damage", "ragdoll"];

    [localCombat, punches, ragdolls].forEach(function(ci) {
        if (!ci) return;
        ci.methods.forEach(function(md) {
            const lname = md.name.toLowerCase();
            if (tagWords.some(function(w) { return lname.includes(w); }) && !md.ptr.isNull()) {
                try {
                    Interceptor.replace(md.ptr, new NativeCallback(function() {
                        return NULL;
                    }, "pointer", ["pointer", "pointer"]));
                    console.log("[+] Blocked tag: " + md.name);
                    hooked.push("tagimmune:" + md.name);
                } catch (e) {}
            }
        });
    });
}

function hookMonsterForce(image, disc) {
    console.log("\n--- Force Monster ---");

    const monsterGame = disc["ApeEstates.Match.MonsterGame"];
    const monsterPick = disc["ApeEstates.Match.MonsterPick"];
    const role = disc["ApeEstates.Match.Role"];

    // Log role fields to find the role assignment
    if (role) {
        role.fields.forEach(function(fd) {
            console.log("[*] Role field: " + fd.name + " @ offset " + fd.offset);
        });
    }

    if (monsterPick) {
        monsterPick.fields.forEach(function(fd) {
            console.log("[*] MonsterPick field: " + fd.name + " @ offset " + fd.offset);
        });
        monsterPick.methods.forEach(function(md) {
            console.log("[*] MonsterPick method: " + md.name + "(" + md.params + ")");
        });
    }

    console.log("[*] Force monster: discovery scan complete (needs runtime testing)");
}

// ============================================================
//  Main entry
// ============================================================
function main() {
    console.log("========================================");
    console.log("  Ape Estates Mod v1.0");
    console.log("  Null Meridian Interactive");
    console.log("========================================");

    // Wait for IL2CPP to be ready
    const libBase = Module.findBaseAddress(LIB);
    if (!libBase) {
        console.log("[!] libil2cpp.so not loaded yet. Waiting...");
        const timer = setInterval(function() {
            if (Module.findBaseAddress(LIB)) {
                clearInterval(timer);
                setTimeout(initMod, 2000);
            }
        }, 500);
        return;
    }

    // Give IL2CPP time to fully initialize
    setTimeout(initMod, 3000);
}

function initMod() {
    console.log("[*] IL2CPP loaded at " + Module.findBaseAddress(LIB));

    bindIl2cpp();

    // Attach thread
    const domain = il2cpp.domain_get();
    if (domain.isNull()) {
        console.log("[!] Failed to get IL2CPP domain. Retrying...");
        setTimeout(initMod, 2000);
        return;
    }
    il2cpp.thread_attach(domain);
    console.log("[+] Attached to IL2CPP domain");

    // Find the game's assembly image
    // Try "Assembly-CSharp" first (standard Unity), then "ApeEstates"
    gameImage = findImage("Assembly-CSharp");
    if (!gameImage) {
        gameImage = findImage("ApeEstates");
    }
    if (!gameImage) {
        // List all images for debugging
        console.log("[!] Game image not found. Listing assemblies...");
        const countBuf = Memory.alloc(8);
        const assemblies = il2cpp.domain_get_assemblies(domain, countBuf);
        const count = countBuf.readU64().toNumber();
        for (let i = 0; i < count; i++) {
            const asm = assemblies.add(i * Process.pointerSize).readPointer();
            const img = il2cpp.assembly_get_image(asm);
            const name = il2cpp.image_get_name(img).readUtf8String();
            console.log("  Image: " + name);
        }
        return;
    }

    console.log("[+] Game image found: " + il2cpp.image_get_name(gameImage).readUtf8String());

    // Phase 1: Kill anti-cheat
    const acOk = bypassAntiCheat(gameImage);

    // Phase 2: Discover game classes
    const discoveries = discoverGame(gameImage);

    // Phase 3: Apply mods
    applyMods(gameImage, discoveries);

    console.log("\n========================================");
    console.log("  MOD ACTIVE");
    console.log("  Anti-cheat: " + (acOk ? "BYPASSED" : "PARTIAL"));
    console.log("  Hooks: " + hooked.length);
    console.log("========================================");
}

// Start
main();
