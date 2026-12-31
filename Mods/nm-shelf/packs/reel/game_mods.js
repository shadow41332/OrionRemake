/*
 * Reel (com.mostsanestudios.reel) - Frida Mod Script
 * Null Meridian Interactive
 *
 * Bypasses: Entitlement, DeviceIntegrity, BanCheck
 * Mods: Cosmetic/boat/rod/pet unlocks, store bypass, ban bypass
 *
 * MINIMAL anti-cheat. UNENCRYPTED metadata.
 * Uses frida-il2cpp-bridge for runtime IL2CPP class access.
 */
"use strict";

(function rootHide() {
    var fopen = Module.findExportByName("libc.so", "fopen");
    if (fopen) {
        Interceptor.attach(fopen, {
            onEnter: function(args) {
                var path = args[0].readUtf8String();
                if (path && (/su$|magisk|supersu|busybox/i.test(path) ||
                    path === "/system/xbin/su" || path === "/system/bin/su" ||
                    path === "/sbin/su")) { this.block = true; }
            },
            onLeave: function(retval) { if (this.block) retval.replace(ptr(0)); }
        });
    }
    var access_fn = Module.findExportByName("libc.so", "access");
    if (access_fn) {
        Interceptor.attach(access_fn, {
            onEnter: function(args) {
                var path = args[0].readUtf8String();
                if (path && (/su$|magisk|supersu|busybox/i.test(path))) { this.block = true; }
            },
            onLeave: function(retval) { if (this.block) retval.replace(ptr(-1)); }
        });
    }
})();

function hookEntitlement() {
    var lib = Process.findModuleByName("libovrplatformloader.so");
    if (!lib) return false;
    var ent = Module.findExportByName("libovrplatformloader.so", "ovr_Entitlement_GetIsViewerEntitled");
    if (ent) {
        Interceptor.attach(ent, { onLeave: function(r) { r.replace(ptr(1)); } });
        console.log("[REEL] Entitlement bypassed");
    }
    ["ovr_DeviceApplicationIntegrity_GetAttestationToken",
     "ovr_DeviceApplicationIntegrity_GetIntegrityToken"].forEach(function(name) {
        var fn = Module.findExportByName("libovrplatformloader.so", name);
        if (fn) {
            Interceptor.attach(fn, { onLeave: function(r) { r.replace(ptr(1)); } });
            console.log("[REEL] " + name + " bypassed");
        }
    });
    return true;
}

var g_patched = {}, g_classes = {};

function findClass(name) {
    if (g_classes[name]) return g_classes[name];
    try {
        var asm = Il2Cpp.Domain.assemblies;
        for (var i = 0; i < asm.length; i++) {
            var cls = asm[i].image.classes;
            for (var j = 0; j < cls.length; j++) {
                if (cls[j].name === name) { g_classes[name] = cls[j]; return cls[j]; }
            }
        }
    } catch(e) {}
    return null;
}

function noop(c, m) {
    var k = c+"."+m; if (g_patched[k]) return;
    var kl = findClass(c); if (!kl) return;
    try { kl.method(m).implementation = function(){}; g_patched[k]=1; console.log("[REEL] NOOP: "+k); } catch(e){}
}
function retTrue(c, m) {
    var k = c+"."+m; if (g_patched[k]) return;
    var kl = findClass(c); if (!kl) return;
    try { kl.method(m).implementation = function(){return true;}; g_patched[k]=1; console.log("[REEL] TRUE: "+k); } catch(e){}
}
function retFalse(c, m) {
    var k = c+"."+m; if (g_patched[k]) return;
    var kl = findClass(c); if (!kl) return;
    try { kl.method(m).implementation = function(){return false;}; g_patched[k]=1; console.log("[REEL] FALSE: "+k); } catch(e){}
}
function dumpClass(name) {
    var kl = findClass(name);
    if (!kl) { console.log("[REEL] NOT FOUND: "+name); return; }
    console.log("[REEL] === "+kl.type.name+" ===");
    try { kl.methods.forEach(function(m){console.log("[REEL]   M: "+m.name+" ("+m.parameterCount+"p) -> "+m.returnType.name);}); } catch(e){}
    try { kl.fields.forEach(function(f){console.log("[REEL]   F: "+f.name+" : "+f.type.name);}); } catch(e){}
}

function applyMods() {
    try {
        Il2Cpp.perform(function() {
            console.log("[REEL] IL2CPP domain attached");

            // --- BAN / VERSION BYPASS ---
            retFalse("BanHammerTool", "get_IsBanned"); retFalse("BanMain", "get_IsBanned");
            retFalse("BanSystem", "get_IsBanned"); noop("BanCheck", "CheckBan");
            noop("ForceUpdate", "Check"); retTrue("VersionCheck", "get_IsValid");
            retTrue("TestBuild", "get_IsAllowed");

            // --- COSMETIC UNLOCKS ---
            console.log("[REEL] Unlocking cosmetics...");
            retTrue("CosmeticSource", "IsOwned"); retTrue("CosmeticSource", "IsUnlocked");
            retTrue("CosmeticSource", "get_IsOwned"); retTrue("CosmeticSource", "get_IsUnlocked");
            retTrue("EquipCosmetic", "CanEquip"); retTrue("EquipCosmetic", "IsAvailable");

            // --- BOAT / ROD / PET UNLOCKS ---
            console.log("[REEL] Unlocking boats, rods, pets...");
            retTrue("UnlockBoatNode", "get_IsUnlocked"); retTrue("BoatData", "get_IsUnlocked");
            retTrue("BoatData", "get_IsOwned"); retTrue("UnlockRodNode", "get_IsUnlocked");
            retTrue("RodData", "get_IsUnlocked"); retTrue("RodData", "get_IsOwned");
            retTrue("PetData", "get_IsUnlocked"); retTrue("PetData", "get_IsOwned");

            // --- STORE BYPASS ---
            retTrue("StoreItem", "get_IsOwned"); retTrue("StoreItem", "get_CanAfford");
            retTrue("ShopItem", "get_IsOwned"); retTrue("ShopItem", "get_CanAfford");

            // --- CLASS DISCOVERY ---
            console.log("[REEL] Discovering classes...");
            ["PlayerLocomotion", "LocomotionTuning", "FishingRod", "FishingLine",
             "CatchFish", "FishData", "CurrencyManager", "PlayerInventory",
             "PlayerData", "BoatController", "PetManager", "CosmeticManager",
             "UnlockManager"].forEach(dumpClass);

            console.log("[REEL] Total patches: " + Object.keys(g_patched).length);
            console.log("[REEL] UI ready: Reel mods loaded");
        });
    } catch(e) { console.log("[REEL] Error: "+e); }
}

console.log("=== Reel Mod Script (Null Meridian) ===");
hookEntitlement();
var w = setInterval(function() {
    if (Process.findModuleByName("libil2cpp.so")) {
        clearInterval(w); console.log("[REEL] libil2cpp.so loaded");
        setTimeout(applyMods, 5000);
    }
}, 500);
