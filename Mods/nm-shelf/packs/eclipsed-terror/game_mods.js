// Eclipsed Terror (com.eclipsedterror.game) - Mod Script
// Engine: Unity IL2CPP
// Universal: root hide + entitlement bypass + IL2CPP scanner
'use strict';

var TAG = '[NM-ECLIPSED-TERROR]';
function log(msg) { console.log(TAG + ' ' + msg); }

function hideRoot() {
    log('Root hide...');
    var access = Module.findExportByName('libc.so', 'access');
    if (access) {
        Interceptor.attach(access, {
            onEnter: function(args) {
                var p = args[0].readUtf8String();
                if (p && (p.indexOf('/su') !== -1 || p.indexOf('magisk') !== -1 ||
                    p.indexOf('supersu') !== -1 || p.indexOf('busybox') !== -1)) {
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
                    p.indexOf('/proc/self/mounts') !== -1)) {
                    this.hide = true;
                }
            },
            onLeave: function(retval) {
                if (this.hide) retval.replace(ptr(0));
            }
        });
    }

    Java.perform(function() {
        try {
            var Build = Java.use('android.os.Build');
            Build.TAGS.value = 'release-keys';
            Build.TYPE.value = 'user';
        } catch(e) {}

        try {
            var Runtime = Java.use('java.lang.Runtime');
            Runtime.exec.overload('java.lang.String').implementation = function(cmd) {
                if (cmd.indexOf('su') !== -1 || cmd.indexOf('which') !== -1) {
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

function scanForAntiCheat() {
    log('Scanning for anti-cheat...');
    var il2cpp = Process.findModuleByName('libil2cpp.so');
    if (!il2cpp) return;

    var exports = il2cpp.enumerateExports();
    var acKeywords = ['cheat', 'Cheat', 'ban', 'Ban', 'integrity', 'Integrity',
        'CodeStage', 'Silverback', 'Scotland', 'detect', 'Detect', 'kick', 'Kick',
        'moderation', 'Moderation', 'anticheat', 'AntiCheat'];

    var found = [];
    for (var i = 0; i < exports.length; i++) {
        for (var k = 0; k < acKeywords.length; k++) {
            if (exports[i].name.indexOf(acKeywords[k]) !== -1) {
                found.push(exports[i]);
                break;
            }
        }
    }

    if (found.length > 0) {
        log('Found ' + found.length + ' AC exports, neutering...');
        for (var j = 0; j < found.length; j++) {
            try {
                Interceptor.attach(found[j].address, {
                    onEnter: function() {},
                    onLeave: function(retval) { retval.replace(ptr(0)); }
                });
                log('  Patched: ' + found[j].name);
            } catch(err) {}
        }
    } else {
        log('No AC exports found');
    }

    // Check for Silverback native lib
    var sb = Process.findModuleByName('libsilverback.so');
    if (sb) {
        log('Silverback detected! Neutering...');
        var sbExports = sb.enumerateExports();
        for (var s = 0; s < sbExports.length; s++) {
            try {
                Interceptor.attach(sbExports[s].address, {
                    onEnter: function() {},
                    onLeave: function(retval) { retval.replace(ptr(0)); }
                });
            } catch(err) {}
        }
        log('Silverback: ' + sbExports.length + ' exports patched');
    }
}

log('=== Eclipsed Terror Mod v1.0 ===');
hideRoot();
bypassEntitlement();
setTimeout(function() { scanForAntiCheat(); }, 3000);
log('=== Base mods applied ===');
