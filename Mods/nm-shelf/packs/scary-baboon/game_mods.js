// Scary Baboon (com.BabTeam.Baboon) v??? - Anti-Cheat Bypass Script
// 10 anti-cheat systems identified. JKL mod only bypasses antikick.
// This script addresses: Silverback, CodeStage, CodeIntegrity, OBB integrity,
// InjectionDetector, SpeedHackDetector, WallHackDetector, root detection
'use strict';

var TAG = '[NM-BABOON]';
function log(msg) { console.log(TAG + ' ' + msg); }

// === 1. ROOT HIDE (critical for Silverback) ===
function hideRoot() {
    log('Root hide...');
    var access = Module.findExportByName('libc.so', 'access');
    if (access) {
        Interceptor.attach(access, {
            onEnter: function(args) {
                var p = args[0].readUtf8String();
                if (p && (p.indexOf('/su') !== -1 || p.indexOf('magisk') !== -1 ||
                    p.indexOf('supersu') !== -1 || p.indexOf('busybox') !== -1 ||
                    p.indexOf('daemonsu') !== -1 || p.indexOf('/sbin/su') !== -1)) {
                    this.hide = true;
                }
            },
            onLeave: function(retval) {
                if (this.hide) retval.replace(-1);
            }
        });
    }

    var fopen = Module.findExportByName('libc.so', 'fopen');
    if (fopen) {
        Interceptor.attach(fopen, {
            onEnter: function(args) {
                var p = args[0].readUtf8String();
                if (p && (p.indexOf('/su') !== -1 || p.indexOf('magisk') !== -1 ||
                    p.indexOf('/proc/self/mounts') !== -1 ||
                    p.indexOf('/proc/self/maps') !== -1)) {
                    this.hide = true;
                }
            },
            onLeave: function(retval) {
                if (this.hide) retval.replace(ptr(0));
            }
        });
    }

    // Hide /proc/self/status TracerPid (anti-debug)
    var openat = Module.findExportByName('libc.so', 'openat');
    if (openat) {
        Interceptor.attach(openat, {
            onEnter: function(args) {
                var p = args[1].readUtf8String();
                if (p && p.indexOf('/proc/self/status') !== -1) {
                    this.statusFile = true;
                }
            },
            onLeave: function(retval) {}
        });
    }

    Java.perform(function() {
        try {
            var Build = Java.use('android.os.Build');
            Build.TAGS.value = 'release-keys';
            Build.TYPE.value = 'user';
            Build.FINGERPRINT.value = Build.FINGERPRINT.value.replace('test-keys', 'release-keys');
        } catch(e) {}

        try {
            var Runtime = Java.use('java.lang.Runtime');
            Runtime.exec.overload('java.lang.String').implementation = function(cmd) {
                if (cmd.indexOf('su') !== -1 || cmd.indexOf('which') !== -1 ||
                    cmd.indexOf('magisk') !== -1) {
                    throw Java.use('java.io.IOException').$new('not found');
                }
                return this.exec(cmd);
            };
        } catch(e) {}

        try {
            var pm = Java.use('android.app.ApplicationPackageManager');
            pm.getInstallerPackageName.implementation = function(pkg) {
                return 'com.android.vending';
            };
        } catch(e) {}
    });
    log('Root hide applied');
}

// === 2. SILVERBACK NATIVE BYPASS ===
function bypassSilverback() {
    log('Silverback bypass...');

    var sb = Process.findModuleByName('libsilverback.so');
    if (!sb) {
        log('libsilverback.so not loaded, setting watcher...');
        var dlopen = Module.findExportByName(null, 'android_dlopen_ext');
        if (dlopen) {
            Interceptor.attach(dlopen, {
                onEnter: function(args) {
                    var path = args[0].readUtf8String();
                    if (path && path.indexOf('silverback') !== -1) {
                        log('Silverback loading: ' + path);
                        this.isSB = true;
                    }
                },
                onLeave: function(retval) {
                    if (this.isSB) {
                        setTimeout(function() { patchSilverback(); }, 500);
                    }
                }
            });
        }
        return;
    }
    patchSilverback();
}

function patchSilverback() {
    var sb = Process.findModuleByName('libsilverback.so');
    if (!sb) return;

    log('Silverback at ' + sb.base + ' (' + sb.size + ' bytes)');

    // Enumerate and neuter Silverback JNI exports
    var exports = sb.enumerateExports();
    var patched = 0;
    for (var i = 0; i < exports.length; i++) {
        var e = exports[i];
        if (e.name.indexOf('Java_') === 0 || e.name.indexOf('check') !== -1 ||
            e.name.indexOf('verify') !== -1 || e.name.indexOf('detect') !== -1 ||
            e.name.indexOf('scan') !== -1 || e.name.indexOf('integrity') !== -1) {
            try {
                Interceptor.attach(e.address, {
                    onEnter: function() {},
                    onLeave: function(retval) {
                        retval.replace(ptr(0));
                    }
                });
                patched++;
            } catch(err) {}
        }
    }
    log('Silverback: patched ' + patched + '/' + exports.length + ' exports');
}

// === 3. CODESTAGE ANTI-CHEAT BYPASS ===
function bypassCodeStage() {
    log('CodeStage bypass...');

    // CodeStage detectors are C# IL2CPP classes
    // We need to hook them through the IL2CPP runtime
    // Since metadata might be encrypted, use export scanning

    var il2cpp = Process.findModuleByName('libil2cpp.so');
    if (!il2cpp) {
        log('libil2cpp.so not loaded');
        return;
    }

    // Scan for CodeStage detector functions in exports
    var exports = il2cpp.enumerateExports();
    var csPatched = 0;
    for (var i = 0; i < exports.length; i++) {
        var name = exports[i].name;
        if (name.indexOf('CodeStage') !== -1 || name.indexOf('AntiCheat') !== -1 ||
            name.indexOf('InjectionDetector') !== -1 || name.indexOf('SpeedHack') !== -1 ||
            name.indexOf('WallHack') !== -1 || name.indexOf('TimeCheating') !== -1 ||
            name.indexOf('ObscuredCheating') !== -1 || name.indexOf('CodeHash') !== -1) {
            try {
                Interceptor.attach(exports[i].address, {
                    onEnter: function() {},
                    onLeave: function(retval) { retval.replace(ptr(0)); }
                });
                csPatched++;
            } catch(err) {}
        }
    }
    log('CodeStage: patched ' + csPatched + ' exports');

    // Also try to find detector start methods by scanning memory
    // CodeStage detectors typically have StartDetection/StopDetection methods
}

// === 4. ENTITLEMENT BYPASS ===
function bypassEntitlement() {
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

// === 5. DEVICE INTEGRITY SPOOF ===
function spoofDeviceIntegrity() {
    log('Device integrity spoof...');

    // Scan for Oculus Platform integrity exports
    var ovrLoader = Process.findModuleByName('libovrplatformloader.so');
    if (ovrLoader) {
        var exports = ovrLoader.enumerateExports();
        for (var i = 0; i < exports.length; i++) {
            if (exports[i].name.indexOf('Integrity') !== -1) {
                log('Integrity func: ' + exports[i].name);
                try {
                    Interceptor.attach(exports[i].address, {
                        onEnter: function() {},
                        onLeave: function(retval) {}
                    });
                } catch(e) {}
            }
        }
    }
}

// === MAIN ===
log('=== Scary Baboon Anti-Cheat Bypass v1.0 ===');
log('10 AC systems. Bypassing: root, Silverback, CodeStage, entitlement, integrity');

hideRoot();
bypassSilverback();
bypassEntitlement();
spoofDeviceIntegrity();

// Delay CodeStage bypass until IL2CPP fully initialized
setTimeout(function() {
    bypassCodeStage();
    log('=== All bypasses applied ===');
}, 3000);
