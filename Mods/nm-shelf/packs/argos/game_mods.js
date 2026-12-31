/*
 * ARGOS (com.villanstudios.ARGOS) - Frida Mod Script
 * Null Meridian Interactive
 *
 * Bypasses: Entitlement, DeviceIntegrity, ArgosFrameSpy, StaffConsoleAccess
 * Unlocks: StaffGodMode, StaffInstantBuild, Teleport, StaffWheel, WeatherCommand
 *
 * Uses frida-il2cpp-bridge for runtime IL2CPP class enumeration
 * (works even with encrypted global-metadata.dat)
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
        console.log("[ARGOS] Entitlement bypassed");
    }
    ["ovr_DeviceApplicationIntegrity_GetAttestationToken",
     "ovr_DeviceApplicationIntegrity_GetIntegrityToken"].forEach(function(name) {
        var fn = Module.findExportByName("libovrplatformloader.so", name);
        if (fn) {
            Interceptor.attach(fn, { onLeave: function(r) { r.replace(ptr(1)); } });
            console.log("[ARGOS] " + name + " bypassed");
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
    try { kl.method(m).implementation = function(){}; g_patched[k]=1; console.log("[ARGOS] NOOP: "+k); } catch(e){}
}
function retTrue(c, m) {
    var k = c+"."+m; if (g_patched[k]) return;
    var kl = findClass(c); if (!kl) return;
    try { kl.method(m).implementation = function(){return true;}; g_patched[k]=1; console.log("[ARGOS] TRUE: "+k); } catch(e){}
}
function retFalse(c, m) {
    var k = c+"."+m; if (g_patched[k]) return;
    var kl = findClass(c); if (!kl) return;
    try { kl.method(m).implementation = function(){return false;}; g_patched[k]=1; console.log("[ARGOS] FALSE: "+k); } catch(e){}
}
function retInt(c, m, v) {
    var k = c+"."+m; if (g_patched[k]) return;
    var kl = findClass(c); if (!kl) return;
    try { kl.method(m).implementation = function(){return v;}; g_patched[k]=1; console.log("[ARGOS] INT("+v+"): "+k); } catch(e){}
}
function dumpClass(name) {
    var kl = findClass(name);
    if (!kl) { console.log("[ARGOS] NOT FOUND: "+name); return; }
    console.log("[ARGOS] === "+kl.type.name+" ===");
    try { kl.methods.forEach(function(m){console.log("[ARGOS]   M: "+m.name+" ("+m.parameterCount+"p)");}); } catch(e){}
    try { kl.fields.forEach(function(f){console.log("[ARGOS]   F: "+f.name+" : "+f.type.name);}); } catch(e){}
}

function applyMods() {
    try {
        Il2Cpp.perform(function() {
            console.log("[ARGOS] IL2CPP domain attached");

            // --- ANTI-CHEAT BYPASS ---
            noop("ArgosFrameSpy", "Bootstrap"); noop("ArgosFrameSpy", "OnFrame");
            noop("ArgosFrameSpy", "Update"); noop("ArgosFrameSpy", "FixedUpdate");
            noop("ArgosPerfWatch", "Bootstrap"); noop("ArgosPerfWatch", "Update");
            retTrue("ArgosIdentityProof", "get_IsVerified"); retTrue("ArgosIdentityProof", "Verify");
            noop("ArgosIdentityProof", "ResetStatics");
            retTrue("ArgosStanding", "get_IsGoodStanding"); retTrue("ArgosStanding", "get_HasGoodStanding");
            noop("ArgosStanding", "OnViolation"); noop("ArgosStanding", "ReportViolation");
            noop("ArgosTelemetry", "Report"); noop("ArgosTelemetry", "Send"); noop("ArgosTelemetry", "Track");
            noop("ArgosLogGate", "Apply");
            retTrue("ArgosVersion", "get_IsValid"); noop("ArgosVersion", "StampNetworkVersion");

            // --- STAFF CONSOLE UNLOCK ---
            console.log("[ARGOS] Unlocking Staff Console...");
            retTrue("StaffConsoleAccess", "get_HasAccess"); retTrue("StaffConsoleAccess", "get_IsStaff");
            retTrue("StaffConsoleAccess", "get_IsAdmin"); retTrue("StaffConsoleAccess", "get_IsDeveloper");
            retTrue("StaffConsoleAccess", "get_IsModerator"); retTrue("StaffConsoleAccess", "CheckAccess");
            retTrue("StaffConsoleAccess", "Validate"); retTrue("StaffConsoleAccess", "get_Enabled");
            retTrue("StaffGodMode", "get_IsAvailable"); retTrue("StaffGodMode", "get_CanActivate");
            retTrue("StaffInstantBuild", "get_IsAvailable"); retTrue("StaffInstantBuild", "get_CanActivate");
            retTrue("StaffRoom", "get_CanEnter"); retTrue("StaffRoom", "get_IsAvailable");
            retTrue("StaffWheel", "get_IsAvailable"); retTrue("StaffWheel", "get_IsEnabled");
            retTrue("StaffVisuals", "get_IsAvailable");
            retTrue("StaffGhostHeldItems", "get_IsAvailable");
            retTrue("StaffDestination", "get_IsAvailable"); retTrue("StaffDestination", "get_CanTeleport");
            noop("DevConsoleOff", "Off"); noop("DevConsoleOff", "Disable");

            // --- GAMEPLAY MODS ---
            console.log("[ARGOS] Applying gameplay mods...");
            retInt("BuildPieceCap", "get_MaxPieces", 99999); retTrue("BuildPieceCap", "get_CanBuild");
            retTrue("Wardrobe", "IsOwned"); retTrue("Wardrobe", "IsUnlocked");
            retTrue("Wardrobe", "get_IsOwned"); retTrue("Wardrobe", "get_IsUnlocked");
            retTrue("ArgosPurchases", "HasPurchased"); retTrue("ArgosPurchases", "IsPurchased");
            retTrue("SkillPerks", "HasPerk"); retTrue("SkillPerks", "IsPerkUnlocked");
            retTrue("TeleportMeToPlace", "get_CanExecute");
            retTrue("WeatherCommand", "get_CanExecute");
            retTrue("BotCommand", "get_CanExecute");

            // --- DUMP KEY CLASSES ---
            dumpClass("StaffConsoleAccess"); dumpClass("StaffGodMode"); dumpClass("StaffWheel");

            console.log("[ARGOS] Total patches: " + Object.keys(g_patched).length);
            console.log("[ARGOS] UI ready: ARGOS mods loaded");
        });
    } catch(e) { console.log("[ARGOS] Error: "+e); }
}

console.log("=== ARGOS Mod Script (Null Meridian) ===");
hookEntitlement();
var w = setInterval(function() {
    if (Process.findModuleByName("libil2cpp.so")) {
        clearInterval(w); console.log("[ARGOS] libil2cpp.so loaded");
        setTimeout(applyMods, 5000);
    }
}, 500);
