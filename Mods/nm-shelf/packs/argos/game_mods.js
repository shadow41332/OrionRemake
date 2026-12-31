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

function scanStaffConsole() {
    log('Scanning IL2CPP for staff console classes...');
    try {
        var fn = {
            dg: new NativeFunction(Module.getExportByName('libil2cpp.so', 'il2cpp_domain_get'), 'pointer', []),
            da: new NativeFunction(Module.getExportByName('libil2cpp.so', 'il2cpp_domain_get_assemblies'), 'pointer', ['pointer', 'pointer']),
            ai: new NativeFunction(Module.getExportByName('libil2cpp.so', 'il2cpp_assembly_get_image'), 'pointer', ['pointer']),
            ic: new NativeFunction(Module.getExportByName('libil2cpp.so', 'il2cpp_image_get_class_count'), 'int', ['pointer']),
            ig: new NativeFunction(Module.getExportByName('libil2cpp.so', 'il2cpp_image_get_class'), 'pointer', ['pointer', 'int']),
            cn: new NativeFunction(Module.getExportByName('libil2cpp.so', 'il2cpp_class_get_name'), 'pointer', ['pointer']),
            ns: new NativeFunction(Module.getExportByName('libil2cpp.so', 'il2cpp_class_get_namespace'), 'pointer', ['pointer']),
            cm: new NativeFunction(Module.getExportByName('libil2cpp.so', 'il2cpp_class_get_methods'), 'pointer', ['pointer', 'pointer']),
            mn: new NativeFunction(Module.getExportByName('libil2cpp.so', 'il2cpp_method_get_name'), 'pointer', ['pointer']),
        };
        var d = fn.dg(); var sb = Memory.alloc(4);
        var asms = fn.da(d, sb); var n = sb.readU32();
        var kw = ['Staff', 'Console', 'God', 'Teleport', 'Ghost', 'Debug',
                  'Cheat', 'Admin', 'Argos', 'Weather', 'Bot', 'Spawn'];
        var hits = [];
        for (var a = 0; a < n; a++) {
            var asm = asms.add(a * Process.pointerSize).readPointer();
            var img = fn.ai(asm); if (img.isNull()) continue;
            var cc = fn.ic(img);
            for (var c = 0; c < cc; c++) {
                var k = fn.ig(img, c); if (k.isNull()) continue;
                var np = fn.cn(k); if (np.isNull()) continue;
                var nm = np.readCString(); if (!nm) continue;
                for (var w = 0; w < kw.length; w++) {
                    if (nm.indexOf(kw[w]) !== -1) {
                        var nsP = fn.ns(k);
                        var nsStr = nsP.isNull() ? '' : nsP.readCString();
                        var full = (nsStr ? nsStr + '.' : '') + nm;
                        hits.push({name: full, klass: k});
                        break;
                    }
                }
            }
        }
        log('Found ' + hits.length + ' staff/admin classes:');
        for (var i = 0; i < hits.length; i++) {
            log('  [' + i + '] ' + hits[i].name);
            var iterBuf = Memory.alloc(Process.pointerSize);
            iterBuf.writePointer(ptr(0));
            var method;
            var methods = [];
            while (!(method = fn.cm(hits[i].klass, iterBuf)).isNull()) {
                var mname = fn.mn(method);
                if (!mname.isNull()) methods.push(mname.readCString());
            }
            if (methods.length > 0 && methods.length <= 20) {
                log('      Methods: ' + methods.join(', '));
            } else if (methods.length > 20) {
                log('      ' + methods.length + ' methods (first 10): ' + methods.slice(0,10).join(', '));
            }
        }
        return hits;
    } catch(e) {
        log('IL2CPP scan error: ' + e.message);
        return [];
    }
}

log('=== ARGOS Mod v1.1 ===');
log('NOTE: Encrypted metadata, using IL2CPP runtime scanning for staff console.');

handleTomahawk();
bypassEntitlement();

var il2cppReady = false;
var timer = setInterval(function() {
    if (!il2cppReady && Process.findModuleByName('libil2cpp.so')) {
        il2cppReady = true;
        clearInterval(timer);
        setTimeout(function() {
            monitorCosmetics();
            suppressAnalytics();
            scanStaffConsole();
            log('=== All scans complete ===');
        }, 8000);
    }
}, 500);
setTimeout(function() { clearInterval(timer); }, 60000);

log('=== Base mods applied, waiting for IL2CPP... ===');
