/*
 * MonkRot (Scotland2 game) - Frida Mod Script
 * Null Meridian Interactive
 *
 * Scotland2 already installed. Additional Frida bypasses.
 */
"use strict";

(function rootHide() {
    var fopen = Module.findExportByName("libc.so", "fopen");
    if (fopen) {
        Interceptor.attach(fopen, {
            onEnter: function(args) {
                var p = args[0].readUtf8String();
                if (p && (/su$|magisk|supersu|busybox/i.test(p) ||
                    p==="/system/xbin/su"||p==="/system/bin/su"||p==="/sbin/su")) { this.b=true; }
            },
            onLeave: function(r) { if(this.b) r.replace(ptr(0)); }
        });
    }
    var acc = Module.findExportByName("libc.so", "access");
    if (acc) {
        Interceptor.attach(acc, {
            onEnter: function(a) { var p=a[0].readUtf8String(); if(p&&/su$|magisk|supersu|busybox/i.test(p)){this.b=true;} },
            onLeave: function(r) { if(this.b) r.replace(ptr(-1)); }
        });
    }
})();

function hookEntitlement() {
    var lib = Process.findModuleByName("libovrplatformloader.so");
    if (!lib) return;
    var ent = Module.findExportByName("libovrplatformloader.so", "ovr_Entitlement_GetIsViewerEntitled");
    if (ent) { Interceptor.attach(ent, { onLeave: function(r){r.replace(ptr(1));} }); console.log("[MONKROT] Entitlement bypassed"); }
    ["ovr_DeviceApplicationIntegrity_GetAttestationToken","ovr_DeviceApplicationIntegrity_GetIntegrityToken"].forEach(function(n) {
        var fn = Module.findExportByName("libovrplatformloader.so", n);
        if (fn) { Interceptor.attach(fn, { onLeave: function(r){r.replace(ptr(1));} }); console.log("[MONKROT] "+n+" bypassed"); }
    });
}

var g_patched={}, g_classes={};
function findClass(n){if(g_classes[n])return g_classes[n];try{var a=Il2Cpp.Domain.assemblies;for(var i=0;i<a.length;i++){var c=a[i].image.classes;for(var j=0;j<c.length;j++){if(c[j].name===n){g_classes[n]=c[j];return c[j];}}}}catch(e){}return null;}
function noop(c,m){var k=c+"."+m;if(g_patched[k])return;var kl=findClass(c);if(!kl)return;try{kl.method(m).implementation=function(){};g_patched[k]=1;console.log("[MONKROT] NOOP: "+k);}catch(e){}}
function retTrue(c,m){var k=c+"."+m;if(g_patched[k])return;var kl=findClass(c);if(!kl)return;try{kl.method(m).implementation=function(){return true;};g_patched[k]=1;console.log("[MONKROT] TRUE: "+k);}catch(e){}}
function retFalse(c,m){var k=c+"."+m;if(g_patched[k])return;var kl=findClass(c);if(!kl)return;try{kl.method(m).implementation=function(){return false;};g_patched[k]=1;console.log("[MONKROT] FALSE: "+k);}catch(e){}}
function dumpClass(n){var kl=findClass(n);if(!kl){console.log("[MONKROT] NOT FOUND: "+n);return;}console.log("[MONKROT] === "+kl.type.name+" ===");try{kl.methods.forEach(function(m){console.log("[MONKROT]   M: "+m.name);});}catch(e){}try{kl.fields.forEach(function(f){console.log("[MONKROT]   F: "+f.name+" : "+f.type.name);});}catch(e){}}

function applyMods() {
    try {
        Il2Cpp.perform(function() {
            console.log("[MONKROT] IL2CPP domain attached");
            retFalse("BanSystem","get_IsBanned"); noop("BanCheck","CheckBan");
            retTrue("VersionCheck","get_IsValid");
            retTrue("CosmeticData","get_IsUnlocked"); retTrue("CosmeticData","get_IsOwned");
            retTrue("CosmeticSource","IsOwned"); retTrue("CosmeticSource","IsUnlocked");
            retTrue("UnlockNode","get_IsUnlocked");
            retTrue("StoreItem","get_IsOwned"); retTrue("StoreItem","get_CanAfford");
            console.log("[MONKROT] Discovering classes...");
            ["Player","PlayerController","NetworkPlayer","GorillaLocomotion",
             "CosmeticManager","AntiCheat","AntiCheatManager","SecurityManager",
             "StoreManager","UnlockManager"].forEach(dumpClass);
            console.log("[MONKROT] Total patches: "+Object.keys(g_patched).length);
            console.log("[MONKROT] UI ready: MonkRot mods loaded");
        });
    } catch(e) { console.log("[MONKROT] Error: "+e); }
}

console.log("=== MonkRot Mod Script (Null Meridian) ===");
hookEntitlement();
var w=setInterval(function(){if(Process.findModuleByName("libil2cpp.so")){clearInterval(w);console.log("[MONKROT] libil2cpp.so loaded");setTimeout(applyMods,5000);}},500);
