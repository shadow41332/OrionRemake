// Gorilla Tag (com.AnotherAxiom.GorillaTag) - Root Hide + Entitlement
// Companion to Seralyth Menu (uses its own injector for mods)
// This provides the safety layer: root hide, entitlement, install source spoof
'use strict';

var TAG = '[NM-GT]';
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

log('=== Gorilla Tag Root Hide + Entitlement v1.0 ===');
hideRoot();
bypassEntitlement();
log('=== Applied (Seralyth menu handles game mods) ===');
