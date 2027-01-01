// NM Root/Frida Bypass v4 - UG Edition
// Hides root, Frida, and mod detection from Meta App Safety + UG anti-cheat
// Runs in QuickJS runtime via frida-inject

(function() {
    'use strict';

    var TAG = '[NM-BYPASS]';

    // ===== NATIVE HOOKS =====

    // Hide /su, /magisk, /data/local/tmp/frida from file checks
    var openPtr = Module.findExportByName('libc.so', 'open');
    if (openPtr) {
        Interceptor.attach(openPtr, {
            onEnter: function(args) {
                var path = args[0].readCString();
                if (path) {
                    var lower = path.toLowerCase();
                    if (lower.indexOf('su') !== -1 ||
                        lower.indexOf('magisk') !== -1 ||
                        lower.indexOf('frida') !== -1 ||
                        lower.indexOf('xposed') !== -1 ||
                        lower.indexOf('substrate') !== -1 ||
                        lower.indexOf('superuser') !== -1) {
                        args[0] = Memory.allocUtf8String('/dev/null');
                        // send({type: 'bypass', detail: 'open: ' + path});
                    }
                }
            }
        });
    }

    // Hide Frida from /proc/self/maps
    var fgetsPtr = Module.findExportByName('libc.so', 'fgets');
    if (fgetsPtr) {
        Interceptor.attach(fgetsPtr, {
            onLeave: function(retval) {
                if (!retval.isNull()) {
                    try {
                        var line = retval.readCString();
                        if (line && (line.indexOf('frida') !== -1 ||
                                     line.indexOf('gadget') !== -1 ||
                                     line.indexOf('linjector') !== -1)) {
                            // Replace with empty line
                            retval.writeUtf8String('');
                        }
                    } catch(e) {}
                }
            }
        });
    }

    // Block Frida default port connections
    var connectPtr = Module.findExportByName('libc.so', 'connect');
    if (connectPtr) {
        Interceptor.attach(connectPtr, {
            onEnter: function(args) {
                try {
                    var family = args[1].readU16();
                    if (family === 2) { // AF_INET
                        var port = (args[1].add(2).readU8() << 8) | args[1].add(3).readU8();
                        if (port === 27042 || port === 27043) {
                            // Frida default ports - block
                            args[1].add(2).writeU8(0);
                            args[1].add(3).writeU8(0);
                        }
                    }
                } catch(e) {}
            }
        });
    }

    // Hide process name from being detected
    var strstrPtr = Module.findExportByName('libc.so', 'strstr');
    if (strstrPtr) {
        Interceptor.attach(strstrPtr, {
            onEnter: function(args) {
                try {
                    this.needle = args[1].readCString();
                } catch(e) { this.needle = null; }
            },
            onLeave: function(retval) {
                if (this.needle && !retval.isNull()) {
                    var n = this.needle.toLowerCase();
                    if (n === 'frida' || n === 'xposed' || n === 'magisk' ||
                        n === 'substrate' || n === 'supersu') {
                        retval.replace(ptr(0));
                    }
                }
            }
        });
    }

    // ===== JAVA HOOKS =====
    if (Java.available) {
        Java.perform(function() {
            // Hide root from Build.TAGS
            try {
                var Build = Java.use('android.os.Build');
                Build.TAGS.value = 'release-keys';
            } catch(e) {}

            // Block File.exists() for root/frida paths
            try {
                var File = Java.use('java.io.File');
                File.exists.implementation = function() {
                    var path = this.getAbsolutePath();
                    if (path.indexOf('su') !== -1 ||
                        path.indexOf('magisk') !== -1 ||
                        path.indexOf('frida') !== -1 ||
                        path.indexOf('xposed') !== -1 ||
                        path.indexOf('Superuser') !== -1 ||
                        path.indexOf('busybox') !== -1) {
                        return false;
                    }
                    return this.exists();
                };
            } catch(e) {}

            // Block PackageManager checks for root apps
            try {
                var PM = Java.use('android.app.ApplicationPackageManager');
                PM.getPackageInfo.overload('java.lang.String', 'int').implementation = function(name, flags) {
                    var blocked = ['com.topjohnwu.magisk', 'eu.chainfire.supersu',
                                   'com.koushikdutta.superuser', 'com.thirdparty.superuser',
                                   'com.noshufou.android.su', 'me.phh.superuser',
                                   'de.robv.android.xposed.installer',
                                   'com.saurik.substrate'];
                    for (var i = 0; i < blocked.length; i++) {
                        if (name === blocked[i]) {
                            throw Java.use('android.content.pm.PackageManager$NameNotFoundException').$new();
                        }
                    }
                    return this.getPackageInfo(name, flags);
                };
            } catch(e) {}

            // Block Runtime.exec for root detection commands
            try {
                var Runtime = Java.use('java.lang.Runtime');
                Runtime.exec.overload('java.lang.String').implementation = function(cmd) {
                    if (cmd.indexOf('su') !== -1 || cmd.indexOf('which') !== -1 ||
                        cmd.indexOf('magisk') !== -1) {
                        throw Java.use('java.io.IOException').$new('Permission denied');
                    }
                    return this.exec(cmd);
                };
            } catch(e) {}

            // Hide system properties
            try {
                var SystemProperties = Java.use('android.os.SystemProperties');
                SystemProperties.get.overload('java.lang.String').implementation = function(key) {
                    if (key === 'ro.build.tags') return 'release-keys';
                    if (key === 'ro.build.selinux') return '1';
                    if (key === 'ro.debuggable') return '0';
                    if (key === 'ro.secure') return '1';
                    return this.get(key);
                };
            } catch(e) {}
        });
    }

    // send({type: 'ready', detail: 'NM Bypass v4 active'});
})();
