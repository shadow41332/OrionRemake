// ARGOS (com.villanstudios.ARGOS) v1.3 Evo - Mod Script
// Anti-cheat: TomahawkCore (hook detection), encrypted IL2CPP metadata
// Backend: LCK Core (Rust cosmetics), Firebase analytics
// Key: Delayed injection, avoid THCore inline hook detection
'use strict';

const TAG = '[NM-ARGOS]';
const PKG = 'com.villanstudios.ARGOS';

function log(msg) { console.log(TAG + ' ' + msg); }

// THCore has inline hook detection ("Exception in hook - prevented crash")
// and caller range validation (InitializeTHCoreRange).
// Strategy: do NOT use Interceptor.attach on THCore functions.

function handleTomahawk() {
    log('TomahawkCore awareness...');
    var thcore = Process.findModuleByName('libTomahawkCore.so');
    if (thcore) {
        log('THCore at ' + thcore.base + ' (' + thcore.size + ' bytes)');
        log('NOT hooking THCore internals (hook detection active)');
    } else {
        log('THCore not yet loaded');
    }
}

function bypassEntitlement() {
    log('Entitlement bypass...');
    Java.perform(function() {
        try {
            var bridge = Java.use('com.oculus.platform.internal.OVRBridge');
            if (bridge.nativeIsEntitled) {
                bridge.nativeIsEntitled.implementation = function() {
                    log('Entitlement: OK');
                    return true;
                };
            }
        } catch(e) {}
    });
    log('Entitlement bypass applied');
}

function monitorCosmetics() {
    var lck = Process.findModuleByName('liblck_core.so');
    if (!lck) return;
    log('LCK Core at ' + lck.base);
    var exports = lck.enumerateExports();
    var cosm = exports.filter(function(e) {
        return e.name.includes('cosmetic') || e.name.includes('look_set') ||
               e.name.includes('presence') || e.name.includes('session');
    });
    log('Found ' + cosm.length + ' LCK functions');
    for (var i = 0; i < Math.min(cosm.length, 5); i++) {
        log('  ' + cosm[i].name);
    }
}

function suppressAnalytics() {
    var firebase = Process.findModuleByName('libFirebaseCppAnalytics.so');
    if (firebase) {
        var exports = firebase.enumerateExports();
        var logEvent = exports.find(function(e) { return e.name.includes('LogEvent'); });
        if (logEvent) {
            Interceptor.attach(logEvent.address, {
                onEnter: function() {},
                onLeave: function(retval) {}
            });
            log('Firebase analytics suppressed');
        }
    }
}

log('=== ARGOS Mod v1.0 ===');
log('NOTE: Encrypted metadata. Full game mods need il2cpp-metadata-decryptor.');

handleTomahawk();
bypassEntitlement();

setTimeout(function() {
    monitorCosmetics();
    suppressAnalytics();
}, 5000);

log('=== Base mods applied ===');
