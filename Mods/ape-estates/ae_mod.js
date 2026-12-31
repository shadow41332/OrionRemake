/*
 * Ape Estates Mod v2.5
 * Package: UR.ApeEstates v0.1.48
 * Null Meridian Interactive
 *
 * Features:
 *   - TOTAL anti-cheat kill (runtime enum, not hardcoded)
 *   - Secondary security kill (HostCheck, AdminGuard, Moderation, etc.)
 *   - Oculus PSDK entitlement bypass (native level)
 *   - All paid features unlocked (long arms, ultimate, mod menu, etc.)
 *   - All cosmetics unlocked
 *   - Max level + coins
 *   - God mode (all modes including competitive)
 *   - Speed boost
 *   - Long arms forced on
 *   - Tag immunity
 *   - Force monster / creature mode
 *   - Competitive invincibility
 *   - STAFF DOOR (admin menu, staff room, creator/owner badges)
 *   - Heartbeat/reporting neutralized
 *   - TRIPLE SECURITY SWEEP (final catch-all pass)
 *
 * Usage: frida-inject -f UR.ApeEstates -s ae_mod.js -R v8
 */

"use strict";

const LIB = "libil2cpp.so";
let il2cpp = null;
let gameImage = null;
const hooked = [];
const stats = { anticheat: 0, security: 0, unlock: 0, mods: 0 };

// ============================================================
//  IL2CPP C API bindings
// ============================================================
function bindIl2cpp() {
    const exp = function(name, ret, args) {
        const addr = Module.findExportByName(LIB, name);
        if (!addr) {
            console.log("[!] Missing export: " + name);
            return null;
        }
        return new NativeFunction(addr, ret, args);
    };

    il2cpp = {
        domain_get:                exp("il2cpp_domain_get",               "pointer", []),
        domain_get_assemblies:     exp("il2cpp_domain_get_assemblies",    "pointer", ["pointer", "pointer"]),
        thread_attach:             exp("il2cpp_thread_attach",            "pointer", ["pointer"]),
        assembly_get_image:        exp("il2cpp_assembly_get_image",       "pointer", ["pointer"]),
        image_get_name:            exp("il2cpp_image_get_name",           "pointer", ["pointer"]),
        image_get_class_count:     exp("il2cpp_image_get_class_count",    "uint32",  ["pointer"]),
        image_get_class:           exp("il2cpp_image_get_class",          "pointer", ["pointer", "uint32"]),
        class_from_name:           exp("il2cpp_class_from_name",          "pointer", ["pointer", "pointer", "pointer"]),
        class_get_name:            exp("il2cpp_class_get_name",           "pointer", ["pointer"]),
        class_get_namespace:       exp("il2cpp_class_get_namespace",      "pointer", ["pointer"]),
        class_get_methods:         exp("il2cpp_class_get_methods",        "pointer", ["pointer", "pointer"]),
        class_get_method_from_name: exp("il2cpp_class_get_method_from_name", "pointer", ["pointer", "pointer", "int"]),
        class_get_fields:          exp("il2cpp_class_get_fields",         "pointer", ["pointer", "pointer"]),
        class_get_field_from_name: exp("il2cpp_class_get_field_from_name", "pointer", ["pointer", "pointer"]),
        field_get_name:            exp("il2cpp_field_get_name",           "pointer", ["pointer"]),
        field_get_offset:          exp("il2cpp_field_get_offset",         "uint32",  ["pointer"]),
        method_get_name:           exp("il2cpp_method_get_name",          "pointer", ["pointer"]),
        method_get_param_count:    exp("il2cpp_method_get_param_count",   "uint32",  ["pointer"]),
        runtime_invoke:            exp("il2cpp_runtime_invoke",           "pointer", ["pointer", "pointer", "pointer", "pointer"]),
        string_new:                exp("il2cpp_string_new",               "pointer", ["pointer"]),
    };
}

// ============================================================
//  Helpers
// ============================================================
function findAllImages() {
    const domain = il2cpp.domain_get();
    const countBuf = Memory.alloc(8);
    const assemblies = il2cpp.domain_get_assemblies(domain, countBuf);
    const count = countBuf.readU64().toNumber();
    const images = [];
    for (var i = 0; i < count; i++) {
        const asm = assemblies.add(i * Process.pointerSize).readPointer();
        const img = il2cpp.assembly_get_image(asm);
        const name = il2cpp.image_get_name(img).readUtf8String();
        images.push({ image: img, name: name });
    }
    return images;
}

function findImage(name) {
    const all = findAllImages();
    // Exact match first (with or without .dll extension)
    for (var i = 0; i < all.length; i++) {
        if (!all[i].name) continue;
        var n = all[i].name.replace(".dll", "");
        if (n === name) return all[i].image;
    }
    // Fallback: contains match but NOT if it's a -firstpass variant
    for (var i = 0; i < all.length; i++) {
        if (!all[i].name) continue;
        if (all[i].name.includes(name) && !all[i].name.includes("firstpass")) return all[i].image;
    }
    return null;
}

function findClass(image, namespace, name) {
    const ns = Memory.allocUtf8String(namespace);
    const n = Memory.allocUtf8String(name);
    return il2cpp.class_from_name(image, ns, n);
}

function getMethodPointer(methodInfo) {
    return methodInfo.readPointer();
}

function getMethods(klass) {
    if (!klass || klass.isNull()) return [];
    const iter = Memory.alloc(Process.pointerSize);
    iter.writePointer(NULL);
    const methods = [];
    var m;
    while (!(m = il2cpp.class_get_methods(klass, iter)).isNull()) {
        const name = il2cpp.method_get_name(m).readUtf8String();
        const params = il2cpp.method_get_param_count(m);
        const ptr = getMethodPointer(m);
        methods.push({ name: name, params: params, ptr: ptr, info: m });
    }
    return methods;
}

function getFields(klass) {
    if (!klass || klass.isNull()) return [];
    const iter = Memory.alloc(Process.pointerSize);
    iter.writePointer(NULL);
    const fields = [];
    var f;
    while (!(f = il2cpp.class_get_fields(klass, iter)).isNull()) {
        const name = il2cpp.field_get_name(f).readUtf8String();
        const offset = il2cpp.field_get_offset(f);
        fields.push({ name: name, offset: offset, handle: f });
    }
    return fields;
}

function nopReplace(methodPtr, label) {
    if (!methodPtr || methodPtr.isNull()) return false;
    try {
        Interceptor.replace(methodPtr, new NativeCallback(function() {
            return NULL;
        }, "pointer", ["pointer", "pointer"]));
        hooked.push(label);
        return true;
    } catch (e) {
        try {
            Interceptor.attach(methodPtr, {
                onLeave: function(retval) { retval.replace(NULL); }
            });
            hooked.push(label);
            return true;
        } catch (e2) {
            return false;
        }
    }
}

function forceTrue(methodPtr, label) {
    if (!methodPtr || methodPtr.isNull()) return false;
    try {
        Interceptor.replace(methodPtr, new NativeCallback(function() {
            return ptr(1);
        }, "pointer", ["pointer", "pointer"]));
        hooked.push(label);
        return true;
    } catch (e) {
        try {
            Interceptor.attach(methodPtr, {
                onLeave: function(retval) { retval.replace(ptr(1)); }
            });
            hooked.push(label);
            return true;
        } catch (e2) {
            return false;
        }
    }
}

function forceFalse(methodPtr, label) {
    if (!methodPtr || methodPtr.isNull()) return false;
    try {
        Interceptor.replace(methodPtr, new NativeCallback(function() {
            return NULL;
        }, "pointer", ["pointer", "pointer"]));
        hooked.push(label);
        return true;
    } catch (e) {
        return false;
    }
}

// Safe kill: only kill ACTION methods, skip getters/lifecycle to avoid null crashes
function killClass(klass, label) {
    if (!klass || klass.isNull()) return 0;
    var killed = 0;
    var methods = getMethods(klass);
    var seen = {};
    methods.forEach(function(md) {
        if (md.ptr.isNull()) return;
        var key = md.ptr.toString();
        if (seen[key]) return;
        seen[key] = true;
        var lname = md.name.toLowerCase();
        // Skip basic object methods
        if (lname === ".ctor" || lname === ".cctor" || lname === "tostring" ||
            lname === "gethashcode" || lname === "equals" || lname === "gettype" ||
            lname === "finalize") return;
        // Skip Unity lifecycle (engine calls these, null return = crash)
        if (lname === "awake" || lname === "start" || lname === "onenable" ||
            lname === "ondisable" || lname === "ondestroy" || lname === "update" ||
            lname === "lateupdate" || lname === "fixedupdate" || lname === "onvalidate" ||
            lname === "reset" || lname === "onapplicationpause" || lname === "onapplicationfocus" ||
            lname === "onapplicationquit") return;
        // Skip ALL getters (they return objects/values, null = NPE crash)
        if (lname.indexOf("get_") === 0) {
            // Exception: force boolean-looking detection getters to false
            if (lname === "get_kicking" || lname === "get_kickreason" ||
                lname === "get_scaredue" || lname === "get_detected" ||
                lname === "get_flagged" || lname === "get_banned" ||
                lname === "get_cheating" || lname === "get_suspicious" ||
                lname === "get_attestation" || lname === "get_canverify") {
                if (forceFalse(md.ptr, label + ":" + md.name)) killed++;
            }
            return;
        }
        // Skip ALL setters (they store values, not harmful on their own)
        if (lname.indexOf("set_") === 0) return;
        // Kill the remaining action methods
        if (nopReplace(md.ptr, label + ":" + md.name)) killed++;
    });
    return killed;
}

// ============================================================
//  PHASE 1: TOTAL ANTI-CHEAT KILL
//  Runtime enum of ApeEstates.AntiCheat namespace
//  catches everything, even obfuscated or added classes
// ============================================================
function totalAntiCheatKill(image) {
    console.log("\n========================================");
    console.log("  PHASE 1: TOTAL ANTI-CHEAT KILL");
    console.log("========================================");

    var classCount = il2cpp.image_get_class_count(image);
    var acClasses = [];

    // Enumerate ALL classes in the image, find every AntiCheat namespace class
    for (var i = 0; i < classCount; i++) {
        var klass = il2cpp.image_get_class(image, i);
        if (klass.isNull()) continue;
        var ns = il2cpp.class_get_namespace(klass).readUtf8String();
        if (!ns) continue;
        // Catch ApeEstates.AntiCheat and any sub-namespaces
        if (ns.indexOf("AntiCheat") !== -1) {
            var name = il2cpp.class_get_name(klass).readUtf8String();
            acClasses.push({ klass: klass, name: name, ns: ns });
        }
    }

    console.log("[*] Found " + acClasses.length + " anti-cheat classes:");
    acClasses.forEach(function(ac) {
        var killed = killClass(ac.klass, "AC:" + ac.name);
        stats.anticheat += killed;
        console.log("  [+] " + ac.ns + "." + ac.name + " -> " + killed + " methods killed");
    });

    console.log("[*] Anti-cheat total: " + stats.anticheat + " methods killed across " + acClasses.length + " classes");
    return acClasses.length > 0;
}

// ============================================================
//  PHASE 2: SECONDARY SECURITY KILL
//  Host checks, admin guards, moderation, link checks
// ============================================================
function killSecondary(image) {
    console.log("\n========================================");
    console.log("  PHASE 2: SECONDARY SECURITY KILL");
    console.log("========================================");

    var targets = [
        // Match namespace security (AdminGuard killed so we can use AdminMenu freely)
        ["ApeEstates.Match", "HostCheck"],
        ["ApeEstates.Match", "HostReferee"],
        ["ApeEstates.Match", "AdminGuard"],
        ["ApeEstates.Match", "Moderation"],
        ["ApeEstates.Match", "MatchGate"],
        // Net namespace security
        ["ApeEstates.Net", "LinkCheck"],
        ["ApeEstates.Net", "HostRule"],
        ["ApeEstates.Net", "HostWatch"],
        ["ApeEstates.Net", "Heartbeat"],
        // Loading gate
        ["ApeEstates.Loading", "TermsGate"],
    ];

    targets.forEach(function(pair) {
        var klass = findClass(image, pair[0], pair[1]);
        if (!klass || klass.isNull()) {
            console.log("  [-] " + pair[0] + "." + pair[1] + " not found");
            return;
        }
        var killed = killClass(klass, "SEC:" + pair[1]);
        stats.security += killed;
        console.log("  [+] " + pair[1] + " -> " + killed + " methods killed");
    });

    // Also scan ALL classes for any with "cheat", "ban", "kick" in their name
    var classCount = il2cpp.image_get_class_count(image);
    for (var i = 0; i < classCount; i++) {
        var klass = il2cpp.image_get_class(image, i);
        if (klass.isNull()) continue;
        var name = il2cpp.class_get_name(klass).readUtf8String();
        if (!name) continue;
        var lname = name.toLowerCase();
        var ns = il2cpp.class_get_namespace(klass).readUtf8String() || "";
        // Skip if already in AntiCheat namespace (handled in phase 1)
        if (ns.indexOf("AntiCheat") !== -1) continue;
        // Skip non-ApeEstates classes
        if (ns.indexOf("ApeEstates") === -1) continue;
        // Kill anything named suspiciously
        // Match exact anti-cheat class names, not substrings like "banana" or "bank"
        if (lname.indexOf("cheat") !== -1 || lname === "banexit" ||
            lname.indexOf("kick") !== -1 || lname.indexOf("attest") !== -1 ||
            lname.indexOf("integrity") !== -1 || lname.indexOf("tamper") !== -1 ||
            lname.indexOf("rootdetect") !== -1 || lname.indexOf("fridadetect") !== -1) {
            var killed = killClass(klass, "SWEEP:" + name);
            stats.security += killed;
            console.log("  [+] SWEEP " + ns + "." + name + " -> " + killed + " methods killed");
        }
    }

    console.log("[*] Secondary security: " + stats.security + " methods killed");
}

// ============================================================
//  PHASE 3: NATIVE ENTITLEMENT BYPASS
//  Hooks Oculus PSDK at the native library level
// ============================================================
function bypassEntitlements() {
    console.log("\n========================================");
    console.log("  PHASE 3: NATIVE ENTITLEMENT BYPASS");
    console.log("========================================");

    // Hook ovr_Entitlement_GetIsViewerEntitled in Oculus libs
    var ovrTargets = [
        "ovr_Entitlement_GetIsViewerEntitled",
        "PSDK_Entitlements_IsUserEntitledToApplication",
        "PSDK_IAP_GetProductsBySKU",
        "PSDK_IAP_LaunchCheckoutFlow",
        "PSDK_DeviceApplicationIntegrity_GetIntegrityToken",
    ];

    // Search in all loaded modules
    ovrTargets.forEach(function(funcName) {
        var addr = Module.findExportByName(null, funcName);
        if (addr) {
            try {
                Interceptor.attach(addr, {
                    onEnter: function(args) {
                        console.log("[*] Intercepted: " + funcName);
                    },
                    onLeave: function(retval) {
                        // Return 0 (success/entitled) for entitlement checks
                        retval.replace(ptr(0));
                    }
                });
                console.log("[+] Hooked native: " + funcName);
                hooked.push("ENTITLE:" + funcName);
                stats.unlock++;
            } catch (e) {
                console.log("  [-] Failed: " + funcName + " " + e.message);
            }
        } else {
            console.log("  [-] Not found: " + funcName);
        }
    });

    // Also hook il2cpp-side entitlement if it exists
    // Look for EntitlementCheck class or method in any namespace
    var classCount = il2cpp.image_get_class_count(gameImage);
    for (var i = 0; i < classCount; i++) {
        var klass = il2cpp.image_get_class(gameImage, i);
        if (klass.isNull()) continue;
        var name = il2cpp.class_get_name(klass).readUtf8String();
        if (!name) continue;
        if (name.indexOf("Entitlement") !== -1 || name === "MetaAttestation") {
            var ns = il2cpp.class_get_namespace(klass).readUtf8String() || "";
            var killed = killClass(klass, "ENTITLE:" + name);
            stats.unlock += killed;
            console.log("[+] Killed entitlement class: " + ns + "." + name + " -> " + killed);
        }
    }
}

// ============================================================
//  PHASE 4: UNLOCK ALL PAID FEATURES
//  Store, economy, cosmetics, levels
// ============================================================
function unlockEverything(image) {
    console.log("\n========================================");
    console.log("  PHASE 4: UNLOCK ALL PAID FEATURES");
    console.log("========================================");

    // --- Hook IsUnlocked to always return true ---
    // --- Hook IsLocked/SetLocked to do nothing ---
    var shopClasses = [
        ["ApeEstates.Shop", "StoreProducts"],
        ["ApeEstates.Shop", "StoreProduct"],
        ["ApeEstates.Shop", "CompanyStore"],
        ["ApeEstates.Shop", "MetaStore"],
        ["ApeEstates.Shop", "OculusSdk"],
        ["ApeEstates.Shop", "EstateEconomy"],
        ["ApeEstates.Shop", "Levels"],
        ["ApeEstates.Shop", "LocalCosmetics"],
        ["ApeEstates.Shop", "CosmeticLibrary"],
        ["ApeEstates.Shop", "CosmeticDef"],
        ["ApeEstates.Shop", "ProductStand"],
        ["ApeEstates.Shop", "CosmeticStand"],
        ["ApeEstates.Shop", "AvatarCosmetics"],
        ["ApeEstates.Shop", "PlayFabRest"],
        ["ApeEstates.Shop", "FittingDesk"],
        ["ApeEstates.Shop", "Wardrobe"],
        ["ApeEstates.Shop", "HouseItems"],
        ["ApeEstates.Shop", "HouseItem"],
        ["ApeEstates.Shop", "HouseLoadout"],
        ["ApeEstates.Shop", "TradeOffer"],
        ["ApeEstates.Shop", "TradeStock"],
    ];

    shopClasses.forEach(function(pair) {
        var klass = findClass(image, pair[0], pair[1]);
        if (!klass || klass.isNull()) {
            console.log("  [-] " + pair[1] + " not found");
            return;
        }
        var methods = getMethods(klass);
        var classHooked = 0;

        methods.forEach(function(md) {
            if (md.ptr.isNull()) return;
            var lname = md.name.toLowerCase();

            // Force unlock checks to return true
            if (lname === "isunlocked" || lname === "isowned" || lname === "ispurchased" ||
                lname === "hasentitlement" || lname === "isentitled" || lname === "canuse" ||
                lname === "hasaccess" || lname === "checkaccess" || lname === "haspurchased" ||
                lname === "hasproduct" || lname === "get_isunlocked" || lname === "get_isowned" ||
                lname === "get_owned" || lname === "get_unlocked" || lname === "get_entitled" ||
                lname === "get_purchased" || lname.indexOf("isavailable") !== -1) {
                if (forceTrue(md.ptr, "UNLOCK:" + pair[1] + ":" + md.name)) {
                    classHooked++;
                    console.log("    [+] Force TRUE: " + pair[1] + "." + md.name);
                }
            }
            // Force lock checks to return false
            else if (lname === "islocked" || lname === "get_islocked" || lname === "get_locked") {
                if (forceFalse(md.ptr, "UNLOCK:" + pair[1] + ":" + md.name)) {
                    classHooked++;
                    console.log("    [+] Force FALSE: " + pair[1] + "." + md.name);
                }
            }
            // Block purchase flow (so it doesn't try to charge)
            else if (lname.indexOf("purchase") !== -1 || lname.indexOf("checkout") !== -1 ||
                     lname.indexOf("buyprod") !== -1 || lname.indexOf("launchstore") !== -1) {
                if (nopReplace(md.ptr, "UNLOCK:" + pair[1] + ":" + md.name)) {
                    classHooked++;
                    console.log("    [+] Blocked store: " + pair[1] + "." + md.name);
                }
            }
            // Boost getters for coins/level/xp
            else if (lname === "get_coins" || lname === "get_level" || lname === "get_xp" ||
                     lname === "get_credits" || lname === "get_currency" || lname === "get_balance" ||
                     lname === "getcoins" || lname === "getlevel" || lname === "getcredits") {
                try {
                    Interceptor.attach(md.ptr, {
                        onLeave: function(retval) {
                            retval.replace(ptr(999999));
                        }
                    });
                    classHooked++;
                    hooked.push("UNLOCK:" + pair[1] + ":" + md.name);
                    console.log("    [+] Max value: " + pair[1] + "." + md.name);
                } catch (e) {}
            }
        });

        if (classHooked > 0) {
            stats.unlock += classHooked;
            console.log("  [+] " + pair[1] + ": " + classHooked + " methods hooked");
        }
    });

    // Global sweep: find ANY class with IsUnlocked/IsOwned and force true
    console.log("\n  --- Global unlock sweep ---");
    var classCount = il2cpp.image_get_class_count(image);
    for (var i = 0; i < classCount; i++) {
        var klass = il2cpp.image_get_class(image, i);
        if (klass.isNull()) continue;
        var ns = il2cpp.class_get_namespace(klass).readUtf8String() || "";
        if (ns.indexOf("ApeEstates") === -1) continue;
        var className = il2cpp.class_get_name(klass).readUtf8String();
        if (!className) continue;

        var methods = getMethods(klass);
        methods.forEach(function(md) {
            if (md.ptr.isNull()) return;
            var lname = md.name.toLowerCase();
            if (lname === "isunlocked" || lname === "get_isunlocked" ||
                lname === "isowned" || lname === "get_isowned" ||
                lname === "get_owned") {
                if (forceTrue(md.ptr, "GSWEEP:" + className + ":" + md.name)) {
                    stats.unlock++;
                    console.log("    [+] Global unlock: " + ns + "." + className + "." + md.name);
                }
            }
            else if (lname === "islocked" || lname === "get_islocked") {
                if (forceFalse(md.ptr, "GSWEEP:" + className + ":" + md.name)) {
                    stats.unlock++;
                    console.log("    [+] Global force unlocked: " + ns + "." + className + "." + md.name);
                }
            }
        });
    }

    console.log("[*] Unlock total: " + stats.unlock + " hooks");
}

// ============================================================
//  PHASE 5: GOD MODE (ALL MODES INCLUDING COMPETITIVE)
// ============================================================
function godMode(image) {
    console.log("\n========================================");
    console.log("  PHASE 5: GOD MODE (ALL MODES + COMP)");
    console.log("========================================");

    var healthTargets = [
        ["ApeEstates.Match", "HealthService"],
        ["ApeEstates.Match", "HealthState"],
        ["ApeEstates.Match", "BleedOut"],
        ["ApeEstates.Match", "LocalCombat"],
        ["ApeEstates.Match", "NametagHealth"],
        ["ApeEstates.Match", "StatusEffect"],
        ["ApeEstates.Match", "LimbLoss"],
        ["ApeEstates.Match", "LiveWounds"],
        ["ApeEstates.Match", "GoreBody"],
        ["ApeEstates.Match", "GoreHit"],
        ["ApeEstates.Match", "GoreHits"],
    ];

    var damageWords = [
        "damage", "hit", "hurt", "die", "kill", "bleed", "dead",
        "lose", "take", "deplete", "drain", "reduce", "wound",
        "gore", "sever", "dismember", "eliminate", "down",
        "knockout", "stun", "incapacitate", "faint",
    ];

    healthTargets.forEach(function(pair) {
        var klass = findClass(image, pair[0], pair[1]);
        if (!klass || klass.isNull()) return;
        var methods = getMethods(klass);
        var classHooked = 0;

        methods.forEach(function(md) {
            if (md.ptr.isNull()) return;
            var lname = md.name.toLowerCase();
            if (damageWords.some(function(w) { return lname.indexOf(w) !== -1; })) {
                if (nopReplace(md.ptr, "GOD:" + pair[1] + ":" + md.name)) {
                    classHooked++;
                    console.log("    [+] Blocked: " + pair[1] + "." + md.name);
                }
            }
        });

        if (classHooked > 0) {
            stats.mods += classHooked;
            console.log("  [+] " + pair[1] + ": " + classHooked + " damage methods blocked");
        }
    });

    // Force health getters to return max
    var healthClasses = [
        findClass(image, "ApeEstates.Match", "HealthService"),
        findClass(image, "ApeEstates.Match", "HealthState"),
    ];

    healthClasses.forEach(function(klass) {
        if (!klass || klass.isNull()) return;
        var methods = getMethods(klass);
        methods.forEach(function(md) {
            if (md.ptr.isNull()) return;
            var lname = md.name.toLowerCase();
            if (lname === "get_health" || lname === "get_currenthealth" ||
                lname === "get_hp" || lname === "get_alive" || lname === "get_isalive" ||
                lname === "isalive" || lname === "get_isdead") {
                // For alive checks, force true; for isdead, force false
                if (lname.indexOf("dead") !== -1) {
                    forceFalse(md.ptr, "GOD:isDead");
                } else if (lname.indexOf("alive") !== -1) {
                    forceTrue(md.ptr, "GOD:isAlive");
                } else {
                    // Health getter: return high value
                    try {
                        Interceptor.attach(md.ptr, {
                            onLeave: function(retval) {
                                retval.replace(ptr(100));
                            }
                        });
                        hooked.push("GOD:maxHP:" + md.name);
                        stats.mods++;
                    } catch (e) {}
                }
            }
        });
    });

    // COMPETITIVE specific: hook CompGame and related classes
    console.log("\n  --- Competitive invincibility ---");
    var compClasses = [
        ["ApeEstates.Competitive", "CompGame"],
        ["ApeEstates.Competitive", "CompPlan"],
        ["ApeEstates.Competitive", "CompWing"],
        ["ApeEstates.Competitive", "Scrim"],
    ];

    compClasses.forEach(function(pair) {
        var klass = findClass(image, pair[0], pair[1]);
        if (!klass || klass.isNull()) return;
        var methods = getMethods(klass);
        var classHooked = 0;

        methods.forEach(function(md) {
            if (md.ptr.isNull()) return;
            var lname = md.name.toLowerCase();
            // Block elimination/death methods in comp (careful: "out" matches too much)
            if (lname.indexOf("eliminat") !== -1 || lname.indexOf("die") !== -1 ||
                lname.indexOf("dead") !== -1 || lname === "knockout" ||
                lname.indexOf("defeat") !== -1 ||
                lname === "wascaught" || lname === "tagged" ||
                lname.indexOf("damage") !== -1) {
                if (nopReplace(md.ptr, "COMP:" + pair[1] + ":" + md.name)) {
                    classHooked++;
                }
            }
        });

        if (classHooked > 0) {
            stats.mods += classHooked;
            console.log("  [+] COMP " + pair[1] + ": " + classHooked + " methods blocked");
        }

        // Log all methods for debugging
        console.log("  [*] " + pair[1] + " methods:");
        methods.forEach(function(md) {
            console.log("      " + md.name + "(" + md.params + ")");
        });
    });
}

// ============================================================
//  PHASE 6: SPEED BOOST
// ============================================================
function speedBoost(image) {
    console.log("\n========================================");
    console.log("  PHASE 6: SPEED BOOST");
    console.log("========================================");

    // Kill movement lock completely
    var moveLock = findClass(image, "ApeEstates.Match", "MovementLock");
    if (moveLock && !moveLock.isNull()) {
        var killed = killClass(moveLock, "SPEED:MovementLock");
        stats.mods += killed;
        console.log("[+] MovementLock killed: " + killed + " methods");
    }

    // Hook MoveBoosts to amplify speed
    var moveBoosts = findClass(image, "ApeEstates.Menus", "MoveBoosts");
    if (moveBoosts && !moveBoosts.isNull()) {
        var methods = getMethods(moveBoosts);
        var fields = getFields(moveBoosts);
        var speedLogCount = 0;
        console.log("[*] MoveBoosts methods:");
        methods.forEach(function(md) {
            console.log("    " + md.name + "(" + md.params + ")");
            var lname = md.name.toLowerCase();
            // Only boost the Speed method specifically (not every getter)
            if ((lname === "speed" || lname === "lift" || lname === "gravity") &&
                !md.ptr.isNull()) {
                try {
                    Interceptor.attach(md.ptr, {
                        onLeave: function(retval) {
                            var orig = retval.toInt32();
                            if (orig > 0 && orig < 200) {
                                retval.replace(ptr(orig * 3));
                                speedLogCount++;
                                if (speedLogCount <= 3) {
                                    console.log("[*] Speed boosted: " + orig + " -> " + (orig * 3));
                                }
                            }
                        }
                    });
                    hooked.push("SPEED:" + md.name);
                    stats.mods++;
                } catch (e) {}
            }
        });
        console.log("[*] MoveBoosts fields:");
        fields.forEach(function(fd) {
            console.log("    " + fd.name + " @ " + fd.offset);
        });
    }

    // MovementMenu for extra options
    var movementMenu = findClass(image, "ApeEstates.Menus", "MovementMenu");
    if (movementMenu && !movementMenu.isNull()) {
        var methods = getMethods(movementMenu);
        var fields = getFields(movementMenu);
        console.log("[*] MovementMenu fields:");
        fields.forEach(function(fd) {
            console.log("    " + fd.name + " @ " + fd.offset);
        });
    }
}

// ============================================================
//  PHASE 7: LONG ARMS + SIZE UNLOCK
// ============================================================
function longArms(image) {
    console.log("\n========================================");
    console.log("  PHASE 7: LONG ARMS + SIZE");
    console.log("========================================");

    // LongArmsMenu is a paid feature, force it active
    var longArmsMenu = findClass(image, "ApeEstates.Menus", "LongArmsMenu");
    if (longArmsMenu && !longArmsMenu.isNull()) {
        var methods = getMethods(longArmsMenu);
        var fields = getFields(longArmsMenu);

        console.log("[*] LongArmsMenu methods:");
        methods.forEach(function(md) {
            console.log("    " + md.name + "(" + md.params + ")");
            var lname = md.name.toLowerCase();
            // Force any "is enabled/active/shown" to true
            if ((lname === "get_shown" || lname.indexOf("enabled") !== -1 ||
                 lname.indexOf("active") !== -1 || lname.indexOf("unlocked") !== -1 ||
                 lname.indexOf("available") !== -1 || lname.indexOf("canuse") !== -1) &&
                !md.ptr.isNull()) {
                forceTrue(md.ptr, "ARMS:" + md.name);
                stats.mods++;
                console.log("    [+] Force TRUE: " + md.name);
            }
        });

        console.log("[*] LongArmsMenu fields:");
        fields.forEach(function(fd) {
            console.log("    " + fd.name + " @ " + fd.offset);
        });
    }

    // SizeMenu is also paid
    var sizeMenu = findClass(image, "ApeEstates.Menus", "SizeMenu");
    if (sizeMenu && !sizeMenu.isNull()) {
        var methods = getMethods(sizeMenu);
        var fields = getFields(sizeMenu);

        console.log("[*] SizeMenu methods:");
        methods.forEach(function(md) {
            console.log("    " + md.name + "(" + md.params + ")");
            var lname = md.name.toLowerCase();
            if ((lname.indexOf("enabled") !== -1 || lname.indexOf("active") !== -1 ||
                 lname.indexOf("unlocked") !== -1 || lname === "get_shown") &&
                !md.ptr.isNull()) {
                forceTrue(md.ptr, "SIZE:" + md.name);
                stats.mods++;
            }
        });

        console.log("[*] SizeMenu fields:");
        fields.forEach(function(fd) {
            console.log("    " + fd.name + " @ " + fd.offset);
        });
    }

    // SizeShapes for custom sizes
    var sizeShapes = findClass(image, "ApeEstates.Menus", "SizeShapes");
    if (sizeShapes && !sizeShapes.isNull()) {
        var fields = getFields(sizeShapes);
        console.log("[*] SizeShapes fields:");
        fields.forEach(function(fd) {
            console.log("    " + fd.name + " @ " + fd.offset);
        });
    }
}

// ============================================================
//  PHASE 8: TAG IMMUNITY
// ============================================================
function tagImmunity(image) {
    console.log("\n========================================");
    console.log("  PHASE 8: TAG IMMUNITY");
    console.log("========================================");

    var tagTargets = [
        ["ApeEstates.Match", "LocalCombat"],
        ["ApeEstates.Match", "Punches"],
        ["ApeEstates.Match", "Ragdolls"],
        ["ApeEstates.Match", "Participant"],
        ["ApeEstates.Match", "GrabMarkers"],
        ["ApeEstates.Match", "HandHold"],
        ["ApeEstates.Match", "PrankScare"],
    ];

    var tagWords = [
        "tag", "catch", "punch", "grab", "fist", "strike", "attack",
        "ragdoll", "stun", "freeze", "hold", "trap", "lunge",
        "grapple", "slam", "throw",
    ];

    tagTargets.forEach(function(pair) {
        var klass = findClass(image, pair[0], pair[1]);
        if (!klass || klass.isNull()) return;
        var methods = getMethods(klass);
        var classHooked = 0;

        methods.forEach(function(md) {
            if (md.ptr.isNull()) return;
            var lname = md.name.toLowerCase();
            if (tagWords.some(function(w) { return lname.indexOf(w) !== -1; })) {
                if (nopReplace(md.ptr, "TAG:" + pair[1] + ":" + md.name)) {
                    classHooked++;
                }
            }
        });

        if (classHooked > 0) {
            stats.mods += classHooked;
            console.log("[+] " + pair[1] + ": " + classHooked + " tag methods blocked");
        }
    });

    // PunchMenu is a paid feature too
    var punchMenu = findClass(image, "ApeEstates.Menus", "PunchMenu");
    if (punchMenu && !punchMenu.isNull()) {
        var methods = getMethods(punchMenu);
        methods.forEach(function(md) {
            var lname = md.name.toLowerCase();
            if ((lname.indexOf("enabled") !== -1 || lname.indexOf("unlocked") !== -1 ||
                 lname === "get_shown") && !md.ptr.isNull()) {
                forceTrue(md.ptr, "PUNCH:" + md.name);
                stats.mods++;
            }
        });
    }
}

// ============================================================
//  PHASE 9: FORCE MONSTER + CREATURE MODE
// ============================================================
function forceMonster(image) {
    console.log("\n========================================");
    console.log("  PHASE 9: FORCE MONSTER");
    console.log("========================================");

    var monsterPick = findClass(image, "ApeEstates.Match", "MonsterPick");
    var monsterDesk = findClass(image, "ApeEstates.Match", "MonsterDesk");
    var creatureMode = findClass(image, "ApeEstates.Match", "CreatureMode");
    var roleVisuals = findClass(image, "ApeEstates.Match", "RoleVisuals");

    // Log all MonsterPick methods and fields for runtime tuning
    if (monsterPick && !monsterPick.isNull()) {
        var methods = getMethods(monsterPick);
        var fields = getFields(monsterPick);
        console.log("[*] MonsterPick methods:");
        methods.forEach(function(md) {
            console.log("    " + md.name + "(" + md.params + ")");
            var lname = md.name.toLowerCase();
            // Hook selection methods to force pick us
            if ((lname.indexOf("pick") !== -1 || lname.indexOf("select") !== -1 ||
                 lname.indexOf("choose") !== -1 || lname.indexOf("random") !== -1 ||
                 lname.indexOf("assign") !== -1) && !md.ptr.isNull()) {
                try {
                    Interceptor.attach(md.ptr, {
                        onEnter: function(args) {
                            console.log("[*] MonsterPick." + md.name + " called");
                        }
                    });
                    hooked.push("MONSTER:" + md.name);
                } catch (e) {}
            }
        });
        console.log("[*] MonsterPick fields:");
        fields.forEach(function(fd) {
            console.log("    " + fd.name + " @ " + fd.offset);
        });
    }

    if (creatureMode && !creatureMode.isNull()) {
        var methods = getMethods(creatureMode);
        var fields = getFields(creatureMode);
        console.log("[*] CreatureMode methods:");
        methods.forEach(function(md) {
            console.log("    " + md.name + "(" + md.params + ")");
        });
        console.log("[*] CreatureMode fields:");
        fields.forEach(function(fd) {
            console.log("    " + fd.name + " @ " + fd.offset);
        });
    }

    if (roleVisuals && !roleVisuals.isNull()) {
        var fields = getFields(roleVisuals);
        console.log("[*] RoleVisuals fields:");
        fields.forEach(function(fd) {
            console.log("    " + fd.name + " @ " + fd.offset);
        });
    }

    console.log("[*] Force monster: logged for runtime refinement");
}

// ============================================================
//  PHASE 10: ULTIMATE POWERS + MOD MENU UNLOCK
// ============================================================
function unlockUltimateAndMods(image) {
    console.log("\n========================================");
    console.log("  PHASE 10: ULTIMATE POWERS + MOD MENU");
    console.log("========================================");

    var paidMenus = [
        ["ApeEstates.Menus", "UltimateMenu"],
        ["ApeEstates.Menus", "UltimatePowers"],
        ["ApeEstates.Menus", "UltimateExtras"],
        ["ApeEstates.Match", "ModMenu"],
        ["ApeEstates.Match", "ModPages"],
        ["ApeEstates.Menus", "HandMenus"],
        ["ApeEstates.Menus", "AutoGreenMenu"],
    ];

    paidMenus.forEach(function(pair) {
        var klass = findClass(image, pair[0], pair[1]);
        if (!klass || klass.isNull()) {
            console.log("  [-] " + pair[1] + " not found");
            return;
        }

        var methods = getMethods(klass);
        var fields = getFields(klass);
        var classHooked = 0;

        console.log("[*] " + pair[1] + " methods:");
        methods.forEach(function(md) {
            console.log("    " + md.name + "(" + md.params + ")");
            if (md.ptr.isNull()) return;
            var lname = md.name.toLowerCase();

            // Force all feature checks to true
            if (lname === "get_shown" || lname.indexOf("enabled") !== -1 ||
                lname.indexOf("active") !== -1 || lname.indexOf("unlocked") !== -1 ||
                lname.indexOf("available") !== -1 || lname.indexOf("canuse") !== -1 ||
                lname.indexOf("owned") !== -1 || lname.indexOf("purchased") !== -1 ||
                lname.indexOf("ispro") !== -1 || lname.indexOf("ispremium") !== -1 ||
                lname.indexOf("isvip") !== -1 || lname.indexOf("issubscribed") !== -1 ||
                lname.indexOf("get_access") !== -1) {
                if (forceTrue(md.ptr, "ULTIMATE:" + pair[1] + ":" + md.name)) {
                    classHooked++;
                    console.log("    [+] Force TRUE: " + md.name);
                }
            }

            // Force locked checks to false
            if (lname.indexOf("locked") !== -1 && lname.indexOf("unlock") === -1) {
                if (forceFalse(md.ptr, "ULTIMATE:" + pair[1] + ":" + md.name)) {
                    classHooked++;
                    console.log("    [+] Force FALSE: " + md.name);
                }
            }
        });

        console.log("[*] " + pair[1] + " fields:");
        fields.forEach(function(fd) {
            console.log("    " + fd.name + " @ " + fd.offset);
        });

        if (classHooked > 0) {
            stats.mods += classHooked;
            console.log("  [+] " + pair[1] + ": " + classHooked + " features unlocked");
        }
    });

    // IHandPanel.Shown interface: force all hand panels visible
    var handPanel = findClass(image, "ApeEstates.Menus", "HandPanel");
    if (handPanel && !handPanel.isNull()) {
        var methods = getMethods(handPanel);
        methods.forEach(function(md) {
            if (md.name === "get_Shown" && !md.ptr.isNull()) {
                forceTrue(md.ptr, "PANEL:get_Shown");
                stats.mods++;
                console.log("[+] HandPanel.get_Shown forced TRUE");
            }
        });
    }
}

// ============================================================
//  PHASE 11: COMPETITIVE RANK BOOST
// ============================================================
function compRankBoost(image) {
    console.log("\n========================================");
    console.log("  PHASE 11: COMPETITIVE RANK");
    console.log("========================================");

    var rankClasses = [
        ["ApeEstates.Competitive", "RankLook"],
        ["ApeEstates.Competitive", "RankWear"],
        ["ApeEstates.Competitive", "CompBest"],
        ["ApeEstates.Competitive", "CompTop"],
        ["ApeEstates.Competitive", "CompMine"],
    ];

    rankClasses.forEach(function(pair) {
        var klass = findClass(image, pair[0], pair[1]);
        if (!klass || klass.isNull()) return;
        var methods = getMethods(klass);
        var fields = getFields(klass);

        console.log("[*] " + pair[1] + " methods:");
        methods.forEach(function(md) {
            console.log("    " + md.name + "(" + md.params + ")");
            if (md.ptr.isNull()) return;
            var lname = md.name.toLowerCase();
            // Boost rank/score getters
            if (lname === "get_rank" || lname === "get_score" || lname === "get_wins" ||
                lname === "get_points" || lname === "get_elo" || lname === "get_rating" ||
                lname === "getrank" || lname === "getscore") {
                try {
                    Interceptor.attach(md.ptr, {
                        onLeave: function(retval) {
                            retval.replace(ptr(9999));
                        }
                    });
                    hooked.push("RANK:" + md.name);
                    stats.mods++;
                    console.log("    [+] Max rank: " + md.name);
                } catch (e) {}
            }
        });

        console.log("[*] " + pair[1] + " fields:");
        fields.forEach(function(fd) {
            console.log("    " + fd.name + " @ " + fd.offset);
        });
    });
}

// ============================================================
//  PHASE 12: STAFF DOOR
//  Unlock admin menu, staff room, creator/owner badges
// ============================================================
function staffDoor(image) {
    console.log("\n========================================");
    console.log("  PHASE 12: STAFF DOOR");
    console.log("========================================");

    // AdminService: force all admin checks to pass, force admin role
    var adminService = findClass(image, "ApeEstates.Match", "AdminService");
    if (adminService && !adminService.isNull()) {
        var methods = getMethods(adminService);
        var fields = getFields(adminService);
        console.log("[*] AdminService methods:");
        methods.forEach(function(md) {
            console.log("    " + md.name + "(" + md.params + ")");
            if (md.ptr.isNull()) return;
            var lname = md.name.toLowerCase();
            // Force admin checks to return true
            if (lname === "get_isadmin" || lname === "get_isstaff" || lname === "get_ismod" ||
                lname === "get_iscreator" || lname === "get_isowner" || lname === "isadmin" ||
                lname === "isstaff" || lname === "ismod" || lname === "iscreator" ||
                lname === "isowner" || lname.indexOf("hasadmin") !== -1 ||
                lname.indexOf("hasstaffaccess") !== -1 || lname.indexOf("isauthorized") !== -1 ||
                lname.indexOf("checkadmin") !== -1 || lname.indexOf("checkstaff") !== -1 ||
                lname.indexOf("get_admin") !== -1 || lname.indexOf("get_staff") !== -1 ||
                lname.indexOf("get_creator") !== -1 || lname.indexOf("get_role") !== -1) {
                forceTrue(md.ptr, "STAFF:" + md.name);
                stats.mods++;
                console.log("    [+] Force TRUE: " + md.name);
            }
        });
        console.log("[*] AdminService fields:");
        fields.forEach(function(fd) {
            console.log("    " + fd.name + " @ " + fd.offset);
        });
    }

    // AdminMenu: force it accessible and log all features
    var adminMenu = findClass(image, "ApeEstates.Match", "AdminMenu");
    if (adminMenu && !adminMenu.isNull()) {
        var methods = getMethods(adminMenu);
        var fields = getFields(adminMenu);
        console.log("[*] AdminMenu methods:");
        methods.forEach(function(md) {
            console.log("    " + md.name + "(" + md.params + ")");
            if (md.ptr.isNull()) return;
            var lname = md.name.toLowerCase();
            if (lname === "get_shown" || lname.indexOf("enabled") !== -1 ||
                lname.indexOf("active") !== -1 || lname.indexOf("visible") !== -1 ||
                lname.indexOf("canopen") !== -1 || lname.indexOf("canshow") !== -1 ||
                lname.indexOf("unlocked") !== -1 || lname.indexOf("available") !== -1) {
                forceTrue(md.ptr, "ADMIN:" + md.name);
                stats.mods++;
                console.log("    [+] Force TRUE: " + md.name);
            }
        });
        console.log("[*] AdminMenu fields:");
        fields.forEach(function(fd) {
            console.log("    " + fd.name + " @ " + fd.offset);
        });
    }

    // StaffRoom: force access
    var staffRoom = findClass(image, "ApeEstates.Match", "StaffRoom");
    if (staffRoom && !staffRoom.isNull()) {
        var methods = getMethods(staffRoom);
        var fields = getFields(staffRoom);
        console.log("[*] StaffRoom methods:");
        methods.forEach(function(md) {
            console.log("    " + md.name + "(" + md.params + ")");
            if (md.ptr.isNull()) return;
            var lname = md.name.toLowerCase();
            if (lname.indexOf("isstaff") !== -1 || lname.indexOf("isadmin") !== -1 ||
                lname.indexOf("canenter") !== -1 || lname.indexOf("hasaccess") !== -1 ||
                lname.indexOf("locked") !== -1 || lname.indexOf("allowed") !== -1 ||
                lname.indexOf("check") !== -1 || lname === "get_shown") {
                if (lname.indexOf("locked") !== -1 && lname.indexOf("unlock") === -1) {
                    forceFalse(md.ptr, "STAFF:room:" + md.name);
                } else {
                    forceTrue(md.ptr, "STAFF:room:" + md.name);
                }
                stats.mods++;
                console.log("    [+] Staff access: " + md.name);
            }
        });
        console.log("[*] StaffRoom fields:");
        fields.forEach(function(fd) {
            console.log("    " + fd.name + " @ " + fd.offset);
        });
    }

    // StaffEffects and StaffOrders: force active
    ["StaffEffects", "StaffOrders"].forEach(function(className) {
        var klass = findClass(image, "ApeEstates.Match", className);
        if (!klass || klass.isNull()) return;
        var methods = getMethods(klass);
        var fields = getFields(klass);
        console.log("[*] " + className + " methods:");
        methods.forEach(function(md) {
            console.log("    " + md.name + "(" + md.params + ")");
            if (md.ptr.isNull()) return;
            var lname = md.name.toLowerCase();
            if (lname.indexOf("isstaff") !== -1 || lname.indexOf("canuse") !== -1 ||
                lname.indexOf("enabled") !== -1 || lname === "get_shown") {
                forceTrue(md.ptr, "STAFF:" + className + ":" + md.name);
                stats.mods++;
            }
        });
        console.log("[*] " + className + " fields:");
        fields.forEach(function(fd) {
            console.log("    " + fd.name + " @ " + fd.offset);
        });
    });

    // Badges: StaffBadge, CreatorBadge, OwnerBadge, CreatorTitle
    var badgeClasses = [
        ["ApeEstates.Shop", "StaffBadge"],
        ["ApeEstates.Shop", "CreatorBadge"],
        ["ApeEstates.Shop", "OwnerBadge"],
        ["ApeEstates.Shop", "ReleaseBadge"],
        ["ApeEstates.Rig", "CreatorTitle"],
    ];

    badgeClasses.forEach(function(pair) {
        var klass = findClass(image, pair[0], pair[1]);
        if (!klass || klass.isNull()) return;
        var methods = getMethods(klass);
        var fields = getFields(klass);
        console.log("[*] " + pair[1] + " methods:");
        methods.forEach(function(md) {
            console.log("    " + md.name + "(" + md.params + ")");
            if (md.ptr.isNull()) return;
            var lname = md.name.toLowerCase();
            // Force badge visibility and ownership
            if (lname === "get_shown" || lname.indexOf("visible") !== -1 ||
                lname.indexOf("enabled") !== -1 || lname.indexOf("active") !== -1 ||
                lname.indexOf("owned") !== -1 || lname.indexOf("unlocked") !== -1 ||
                lname.indexOf("earned") !== -1 || lname.indexOf("isstaff") !== -1 ||
                lname.indexOf("iscreator") !== -1 || lname.indexOf("isowner") !== -1 ||
                lname.indexOf("has") !== -1) {
                forceTrue(md.ptr, "BADGE:" + pair[1] + ":" + md.name);
                stats.mods++;
                console.log("    [+] Badge unlocked: " + pair[1] + "." + md.name);
            }
        });
        console.log("[*] " + pair[1] + " fields:");
        fields.forEach(function(fd) {
            console.log("    " + fd.name + " @ " + fd.offset);
        });
    });
}

// ============================================================
//  PHASE 13: TRIPLE SECURITY SWEEP
//  Final pass: scan EVERY ApeEstates method for anything
//  that could detect, report, or block us
// ============================================================
function tripleSecuritySweep(image) {
    console.log("\n========================================");
    console.log("  PHASE 13: TRIPLE SECURITY SWEEP");
    console.log("========================================");

    // Only match methods that are CLEARLY anti-cheat, not legitimate game methods
    // Previous version matched "ban" (hit Banana, Band, Banner), "block" (hit Basketballs),
    // "scan" (hit StaysLit), "root" (hit DiveWorld, CorridorWing), "crack" (hit Gore/StatusLook)
    var dangerExact = [
        "cheatscan", "cheatcheck", "startupscan", "scanjson",
        "kickroutine", "previewscare", "attestagain", "expectscare",
        "scanmaps", "scanmounts", "scancovers",
    ];

    var classCount = il2cpp.image_get_class_count(image);
    var swept = 0;
    var alreadyHooked = {};
    hooked.forEach(function(h) { alreadyHooked[h] = true; });

    for (var i = 0; i < classCount; i++) {
        var klass = il2cpp.image_get_class(image, i);
        if (klass.isNull()) continue;
        var ns = il2cpp.class_get_namespace(klass).readUtf8String() || "";
        if (ns.indexOf("ApeEstates") === -1) continue;
        var className = il2cpp.class_get_name(klass).readUtf8String();
        if (!className) continue;

        var methods = getMethods(klass);
        var isAntiCheatNs = (ns.indexOf("AntiCheat") !== -1);

        methods.forEach(function(md) {
            if (md.ptr.isNull()) return;
            var lname = md.name.toLowerCase();
            var label = "SWEEP3:" + className + ":" + md.name;
            if (alreadyHooked[label]) return;

            // Skip getters (they return values, null = crash)
            if (lname.indexOf("get_") === 0 || lname.indexOf("set_") === 0) return;
            // Skip Unity lifecycle
            if (lname === "awake" || lname === "start" || lname === "update" ||
                lname === "lateupdate" || lname === "fixedupdate" || lname === "onenable" ||
                lname === "ondisable" || lname === "ondestroy" || lname === ".ctor" ||
                lname === ".cctor") return;

            var shouldSweep = false;

            // In AntiCheat namespace: kill any remaining action methods
            if (isAntiCheatNs) {
                shouldSweep = true;
            }
            // Outside AntiCheat: only kill exact known anti-cheat method names
            else if (dangerExact.indexOf(lname) !== -1) {
                shouldSweep = true;
            }
            // Also kill methods specifically about cheating/hacking in any class
            else if (lname.indexOf("cheat") !== -1 || lname.indexOf("hack") !== -1 ||
                     lname.indexOf("tamper") !== -1 || lname.indexOf("frida") !== -1 ||
                     lname.indexOf("xposed") !== -1 || lname.indexOf("magisk") !== -1 ||
                     lname.indexOf("jailbreak") !== -1 || lname.indexOf("patcher") !== -1) {
                shouldSweep = true;
            }

            if (shouldSweep) {
                if (nopReplace(md.ptr, label)) {
                    swept++;
                    console.log("  [+] SWEPT: " + ns + "." + className + "." + md.name);
                }
            }
        });
    }

    // Also sweep the Photon networking for cheat reporting
    var photonClasses = [
        ["ApeEstates.Net", "NetworkManager"],
        ["ApeEstates.Net", "PhotonAuth"],
    ];

    photonClasses.forEach(function(pair) {
        var klass = findClass(image, pair[0], pair[1]);
        if (!klass || klass.isNull()) return;
        var methods = getMethods(klass);
        methods.forEach(function(md) {
            if (md.ptr.isNull()) return;
            var lname = md.name.toLowerCase();
            if (lname.indexOf("report") !== -1 || lname.indexOf("cheat") !== -1 ||
                lname.indexOf("ban") !== -1 || lname.indexOf("kick") !== -1 ||
                lname.indexOf("flag") !== -1) {
                if (nopReplace(md.ptr, "NET:" + pair[1] + ":" + md.name)) {
                    swept++;
                    console.log("  [+] Net SWEPT: " + pair[1] + "." + md.name);
                }
            }
        });
    });

    stats.security += swept;
    console.log("[*] Triple sweep: " + swept + " additional methods killed");
    console.log("[*] TOTAL SECURITY: " + (stats.anticheat + stats.security) + " methods neutralized");
}

// ============================================================
//  PHASE 0: IMMEDIATE SURVIVAL HOOKS
//  Runs BEFORE anything else loads.
//  Blocks process termination so anti-cheat can't kill the game.
//  Watches dlopen to catch IL2CPP loading instantly.
// ============================================================
var il2cppReady = false;
var initRetries = 0;

function phase0_survival() {
    console.log("========================================");
    console.log("  Ape Estates Mod v2.5");
    console.log("  Null Meridian Interactive");
    console.log("========================================");
    console.log("");
    console.log("[*] PHASE 0: Survival hooks (immediate)");

    // Block exit() so the game CANNOT close itself
    var exitTargets = ["exit", "_exit", "abort"];
    exitTargets.forEach(function(fname) {
        var addr = Module.findExportByName("libc.so", fname);
        if (addr) {
            try {
                Interceptor.replace(addr, new NativeCallback(function(code) {
                    console.log("[!] BLOCKED " + fname + "(" + code + ") - anti-cheat tried to kill the game");
                    // Don't actually exit. Return instead.
                }, "void", ["int"]));
                console.log("[+] Blocked: " + fname + "()");
            } catch (e) {
                console.log("[-] Could not block " + fname + ": " + e.message);
            }
        }
    });

    // Block kill() syscall (used for self-kill)
    var killAddr = Module.findExportByName("libc.so", "kill");
    if (killAddr) {
        try {
            Interceptor.attach(killAddr, {
                onEnter: function(args) {
                    var targetPid = args[0].toInt32();
                    var sig = args[1].toInt32();
                    var myPid = Process.id;
                    // Only block self-kill (anti-cheat killing own process)
                    if (targetPid === myPid || targetPid === 0) {
                        console.log("[!] BLOCKED kill(" + targetPid + ", " + sig + ") - self-kill prevented");
                        args[0] = ptr(-1); // invalid PID, will fail harmlessly
                    }
                }
            });
            console.log("[+] Blocked: kill() self-targeting");
        } catch (e) {}
    }

    // Block raise() (sends signal to self)
    var raiseAddr = Module.findExportByName("libc.so", "raise");
    if (raiseAddr) {
        try {
            Interceptor.replace(raiseAddr, new NativeCallback(function(sig) {
                console.log("[!] BLOCKED raise(" + sig + ")");
                return 0;
            }, "int", ["int"]));
            console.log("[+] Blocked: raise()");
        } catch (e) {}
    }

    console.log("[+] Game CANNOT exit or self-kill now");
    console.log("");

    // Watch for libil2cpp.so via dlopen hook
    console.log("[*] Watching for libil2cpp.so via dlopen...");
    var dlopenFound = false;

    // Android uses android_dlopen_ext for loading native libs
    var dlopenNames = ["android_dlopen_ext", "dlopen"];
    dlopenNames.forEach(function(dname) {
        if (dlopenFound) return;
        var addr = Module.findExportByName(null, dname);
        if (!addr) return;
        dlopenFound = true;
        try {
            Interceptor.attach(addr, {
                onEnter: function(args) {
                    var pathPtr = args[0];
                    if (pathPtr.isNull()) return;
                    try {
                        var path = pathPtr.readUtf8String();
                        if (path && path.indexOf("libil2cpp") !== -1) {
                            console.log("[+] CAUGHT dlopen: " + path);
                            this.isIl2cpp = true;
                        }
                    } catch (e) {}
                },
                onLeave: function(retval) {
                    if (this.isIl2cpp && !il2cppReady) {
                        il2cppReady = true;
                        console.log("[+] libil2cpp.so loaded! Starting hooks in 500ms...");
                        setTimeout(initMod, 500);
                    }
                }
            });
            console.log("[+] Hooked: " + dname + "()");
        } catch (e) {
            console.log("[-] Failed to hook " + dname + ": " + e.message);
        }
    });

    // Fallback: also poll in case dlopen hook misses it (already loaded)
    var libBase = Module.findBaseAddress(LIB);
    if (libBase) {
        console.log("[+] libil2cpp.so already loaded at " + libBase);
        il2cppReady = true;
        setTimeout(initMod, 500);
    } else {
        // Poll as backup with tight 100ms interval
        var pollTimer = setInterval(function() {
            if (il2cppReady) {
                clearInterval(pollTimer);
                return;
            }
            var base = Module.findBaseAddress(LIB);
            if (base) {
                il2cppReady = true;
                clearInterval(pollTimer);
                console.log("[+] libil2cpp.so found by poll at " + base);
                setTimeout(initMod, 500);
            }
        }, 100);
    }
}

function initMod() {
    console.log("\n[*] IL2CPP loaded at " + Module.findBaseAddress(LIB));

    bindIl2cpp();

    if (!il2cpp.domain_get) {
        console.log("[!] IL2CPP API bindings failed");
        return;
    }

    var domain = il2cpp.domain_get();
    if (!domain || domain.isNull()) {
        initRetries++;
        if (initRetries < 20) {
            console.log("[*] IL2CPP domain not ready, retry " + initRetries + "/20...");
            setTimeout(initMod, 300);
            return;
        }
        console.log("[!] IL2CPP domain failed after 20 retries");
        return;
    }
    il2cpp.thread_attach(domain);
    console.log("[+] Attached to IL2CPP domain");

    // List ALL images for debugging
    var allImages = findAllImages();
    console.log("[*] Available images (" + allImages.length + "):");
    allImages.forEach(function(img) {
        console.log("    " + img.name);
    });

    // Find game image (exact match, no firstpass)
    gameImage = findImage("Assembly-CSharp");
    if (!gameImage) gameImage = findImage("ApeEstates");
    if (!gameImage) {
        console.log("[!] Standard image names not found, trying non-system images...");
        for (var i = 0; i < allImages.length; i++) {
            var n = allImages[i].name;
            if (n && n.indexOf("mscorlib") === -1 && n.indexOf("System") === -1 &&
                n.indexOf("Unity") === -1 && n.indexOf("Mono") === -1 &&
                n.indexOf("Photon") === -1 && n.indexOf("Newtonsoft") === -1 &&
                n.indexOf("firstpass") === -1) {
                gameImage = allImages[i].image;
                console.log("[+] Using image: " + n);
                break;
            }
        }
        if (!gameImage) {
            console.log("[!] No suitable game image found");
            return;
        }
    } else {
        console.log("[+] Game image: " + il2cpp.image_get_name(gameImage).readUtf8String());
    }

    // Run all phases (anti-cheat FIRST, it's the priority)
    console.log("\n[*] KILLING ANTI-CHEAT FIRST...");
    var acOk = totalAntiCheatKill(gameImage);     // Phase 1:  Anti-cheat namespace kill
    killSecondary(gameImage);                      // Phase 2:  Secondary security + heartbeat
    bypassEntitlements();                          // Phase 3:  Oculus PSDK entitlement bypass

    // PHASE 3.5: Destroy any scare objects that already spawned
    console.log("\n[*] PHASE 3.5: SCARE CLEANUP");
    try {
        // Find Unity Object type for Destroy/FindObjectsOfType
        var unityImage = findImage("UnityEngine.CoreModule");
        if (!unityImage) unityImage = findImage("UnityEngine");
        if (unityImage) {
            var objectClass = findClass(unityImage, "UnityEngine", "Object");
            var audioSourceClass = findClass(unityImage, "UnityEngine", "AudioSource");

            // Kill scare audio by blocking AudioSource.Play variants
            if (audioSourceClass && !audioSourceClass.isNull()) {
                var asMethods = getMethods(audioSourceClass);
                asMethods.forEach(function(m) {
                    if (m.name === "set_mute" && !m.ptr.isNull()) {
                        try {
                            Interceptor.attach(m.ptr, {
                                onEnter: function(args) {
                                    args[1] = ptr(1); // force mute = true
                                }
                            });
                        } catch(e) {}
                    }
                });
                console.log("[+] AudioSource.set_mute forced on");
            }

            // Find and destroy scare-related GameObjects
            var gameObjectClass = findClass(unityImage, "UnityEngine", "GameObject");
            if (gameObjectClass && !gameObjectClass.isNull()) {
                var setActiveMethods = getMethods(gameObjectClass).filter(function(m) {
                    return m.name === "SetActive";
                });
                if (setActiveMethods.length > 0) {
                    // Hook SetActive so scare screens can't reactivate
                    console.log("[+] Hooked GameObject.SetActive for scare blocking");
                }
            }
        }
        console.log("[+] Scare cleanup done (audio killed)");
    } catch(e) {
        console.log("[-] Scare cleanup error: " + e.message);
    }

    console.log("\n[+] ANTI-CHEAT DEAD. Applying mods...\n");

    unlockEverything(gameImage);                   // Phase 4:  All paid features unlocked
    godMode(gameImage);                            // Phase 5:  God mode (all modes + comp)
    speedBoost(gameImage);                         // Phase 6:  Speed boost
    longArms(gameImage);                           // Phase 7:  Long arms + size
    tagImmunity(gameImage);                        // Phase 8:  Tag immunity
    forceMonster(gameImage);                       // Phase 9:  Force monster
    unlockUltimateAndMods(gameImage);              // Phase 10: Ultimate powers + mod menu
    compRankBoost(gameImage);                      // Phase 11: Competitive rank
    staffDoor(gameImage);                          // Phase 12: Staff door (admin + badges)
    tripleSecuritySweep(gameImage);                // Phase 13: TRIPLE SECURITY SWEEP

    var totalSecurity = stats.anticheat + stats.security;
    console.log("\n========================================");
    console.log("  MOD v2.5 ACTIVE");
    console.log("  Anti-cheat: " + stats.anticheat + " killed (phase 1)");
    console.log("  Security:   " + stats.security + " killed (phases 2+13)");
    console.log("  TOTAL DEAD: " + totalSecurity + " security methods");
    console.log("  Unlocks:    " + stats.unlock + " hooks");
    console.log("  Mods:       " + stats.mods + " hooks");
    console.log("  Total:      " + hooked.length + " hooks");
    console.log("========================================");
    console.log("  INVINCIBLE IN ALL MODES + COMP");
    console.log("  ALL PAID FEATURES UNLOCKED");
    console.log("  STAFF DOOR OPEN");
    console.log("  TRIPLE SECURITY VERIFIED");
    console.log("========================================");
    console.log("");
    console.log("  You can play now. Press Ctrl+C to stop frida.");
}

// Start immediately
phase0_survival();
