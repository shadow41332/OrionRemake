/*
 * Gilla (com.AnotherAxiom.Gilla / Scotland2 game) - Frida Mod Script
 * Null Meridian Interactive
 *
 * Scotland2 already installed in this build.
 * This script provides additional Frida-based mods on top of Scotland2.
 * Root hide + entitlement bypass + cosmetic unlocks.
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
        console.log("[GILLA] Entitlement bypassed");
    }
    ["ovr_DeviceApplicationIntegrity_GetAttestationToken",
     "ovr_DeviceApplicationIntegrity_GetIntegrityToken"].forEach(function(name) {
        var fn = Module.findExportByName("libovrplatformloader.so", name);
        if (fn) {
            Interceptor.attach(fn, { onLeave: function(r) { r.replace(ptr(1)); } });
            console.log("[GILLA] " + name + " bypassed");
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
    try { kl.method(m).implementation = function(){}; g_patched[k]=1; console.log("[GILLA] NOOP: "+k); } catch(e){}
}
function retTrue(c, m) {
    var k = c+"."+m; if (g_patched[k]) return;
    var kl = findClass(c); if (!kl) return;
    try { kl.method(m).implementation = function(){return true;}; g_patched[k]=1; console.log("[GILLA] TRUE: "+k); } catch(e){}
}
function retFalse(c, m) {
    var k = c+"."+m; if (g_patched[k]) return;
    var kl = findClass(c); if (!kl) return;
    try { kl.method(m).implementation = function(){return false;}; g_patched[k]=1; console.log("[GILLA] FALSE: "+k); } catch(e){}
}
function dumpClass(name) {
    var kl = findClass(name);
    if (!kl) { console.log("[GILLA] NOT FOUND: "+name); return; }
    console.log("[GILLA] === "+kl.type.name+" ===");
    try { kl.methods.forEach(function(m){console.log("[GILLA]   M: "+m.name);}); } catch(e){}
    try { kl.fields.forEach(function(f){console.log("[GILLA]   F: "+f.name+" : "+f.type.name);}); } catch(e){}
}

function applyMods() {
    try {
        Il2Cpp.perform(function() {
            console.log("[GILLA] IL2CPP domain attached");

            // --- BAN / VERSION BYPASS ---
            retFalse("BanSystem", "get_IsBanned"); noop("BanCheck", "CheckBan");
            retTrue("VersionCheck", "get_IsValid");

            // --- COSMETIC / UNLOCK ALL ---
            console.log("[GILLA] Unlocking all...");
            retTrue("CosmeticData", "get_IsUnlocked"); retTrue("CosmeticData", "get_IsOwned");
            retTrue("CosmeticSource", "IsOwned"); retTrue("CosmeticSource", "IsUnlocked");
            retTrue("UnlockNode", "get_IsUnlocked");
            retTrue("StoreItem", "get_IsOwned"); retTrue("StoreItem", "get_CanAfford");
            retTrue("ShopItem", "get_IsOwned");

            // --- DISCOVER KEY CLASSES ---
            console.log("[GILLA] Discovering classes...");
            ["GorillaLocomotion", "Player", "PlayerController", "NetworkPlayer",
             "CosmeticManager", "UnlockManager", "StoreManager",
             "AntiCheat", "AntiCheatManager", "SecurityManager"].forEach(dumpClass);

            console.log("[GILLA] Total patches: " + Object.keys(g_patched).length);
            console.log("[GILLA] UI ready: Gilla mods loaded");
        });
    } catch(e) { console.log("[GILLA] Error: "+e); }
}

console.log("=== Gilla Mod Script (Null Meridian) ===");
hookEntitlement();
var w = setInterval(function() {
    if (Process.findModuleByName("libil2cpp.so")) {
        clearInterval(w); console.log("[GILLA] libil2cpp.so loaded");
        setTimeout(applyMods, 5000);
    }
}, 500);
