// od_root_hide.js - Root hiding for Orion Drift (com.AnotherAxiom.A2)
// Hides Magisk/su/root indicators from UE5 native and Java detection
// Must be injected BEFORE game init completes
// Frida 17.x compatible (no static Module.findExportByName)
'use strict';

const TAG = '[od-root-hide]';

function log(msg) { send({ hide: TAG + ' ' + msg }); }

log('=== OD Root Hide v1.0 ===');

// ─── paths to hide ───
const ROOT_PATHS = [
    '/system/app/Superuser.apk', '/system/xbin/su', '/system/bin/su',
    '/sbin/su', '/sbin/magisk', '/sbin/.magisk',
    '/data/adb/magisk', '/data/adb/modules', '/data/adb/ksu',
    '/system/etc/init.d', '/system/bin/daemonsu',
    '/dev/com.koushikdutta.superuser.daemon',
    '/data/data/com.topjohnwu.magisk', '/data/user_de/0/com.topjohnwu.magisk',
    '/data/local/tmp/frida', '/data/local/tmp/re.frida.server',
    '/data/local/tmp/od_mod', '/data/local/tmp/od_mod/frida-inject',
    '/apex/com.android.art/bin/dex2oat', // sometimes checked
];

const ROOT_PACKAGES = [
    'com.topjohnwu.magisk', 'eu.chainfire.supersu',
    'com.koushikdutta.superuser', 'com.thirdparty.superuser',
    'com.noshufou.android.su', 'me.phh.superuser',
    'com.kingroot.kinguser', 'com.kingo.root',
    'io.github.vvb2060.magisk', // Magisk delta
    'com.fox2code.mmm', // Magisk module manager
];

const ROOT_PROPS = {
    'ro.debuggable': '0',
    'ro.secure': '1',
    'ro.build.selinux': '1',
    'ro.build.tags': 'release-keys',
    'ro.build.type': 'user',
    'service.bootanim.exit': '1',
    'init.svc.magisk_daemon': '',
    'init.svc.magiskd': '',
    'persist.magisk.hide': '',
    'magisk.version': '',
};

// ─── libc hooks ───

const libc = Process.findModuleByName('libc.so');
if (!libc) { log('FATAL: libc.so not found'); }

function hookNative(name, retType, argTypes, callback) {
    try {
        const addr = libc.getExportByName(name);
        if (!addr) { log('export not found: ' + name); return; }
        Interceptor.attach(addr, callback);
        log('hooked ' + name);
    } catch (e) { log('hook failed ' + name + ': ' + e.message); }
}

function isRootPath(path) {
    if (!path) return false;
    const p = path.toLowerCase();
    for (const rp of ROOT_PATHS) {
        if (p.indexOf(rp) !== -1) return true;
    }
    if (p.indexOf('magisk') !== -1 || p.indexOf('supersu') !== -1 ||
        p.indexOf('/su') !== -1 && (p.endsWith('/su') || p.indexOf('/su/') !== -1) ||
        p.indexOf('frida') !== -1 || p.indexOf('xposed') !== -1) {
        return true;
    }
    return false;
}

// access() - return -1 (ENOENT) for root paths
hookNative('access', 'int', ['pointer', 'int'], {
    onEnter: function(args) {
        try {
            const path = args[0].readUtf8String();
            if (isRootPath(path)) {
                this.hide = true;
                log('access HIDE: ' + path);
            }
        } catch (e) {}
    },
    onLeave: function(ret) {
        if (this.hide) ret.replace(-1);
    }
});

// stat/lstat - return -1 for root paths
for (const fn of ['stat', 'lstat', '__lxstat', 'stat64', 'lstat64']) {
    hookNative(fn, 'int', ['pointer', 'pointer'], {
        onEnter: function(args) {
            try {
                const path = args[0].readUtf8String();
                if (isRootPath(path)) {
                    this.hide = true;
                }
            } catch (e) {}
        },
        onLeave: function(ret) {
            if (this.hide) ret.replace(-1);
        }
    });
}

// open/openat - return -1 for root paths
hookNative('open', 'int', ['pointer', 'int'], {
    onEnter: function(args) {
        try {
            const path = args[0].readUtf8String();
            if (isRootPath(path)) {
                this.hide = true;
                log('open HIDE: ' + path);
            }
        } catch (e) {}
    },
    onLeave: function(ret) {
        if (this.hide) ret.replace(-1);
    }
});

hookNative('openat', 'int', ['int', 'pointer', 'int'], {
    onEnter: function(args) {
        try {
            const path = args[1].readUtf8String();
            if (isRootPath(path)) {
                this.hide = true;
            }
        } catch (e) {}
    },
    onLeave: function(ret) {
        if (this.hide) ret.replace(-1);
    }
});

// fopen - return NULL for root paths
hookNative('fopen', 'pointer', ['pointer', 'pointer'], {
    onEnter: function(args) {
        try {
            const path = args[0].readUtf8String();
            if (isRootPath(path)) {
                this.hide = true;
            }
        } catch (e) {}
    },
    onLeave: function(ret) {
        if (this.hide) ret.replace(ptr(0));
    }
});

// readlink - hide /proc/self/exe magisk references
hookNative('readlink', 'int', ['pointer', 'pointer', 'int'], {
    onEnter: function(args) {
        try {
            const path = args[0].readUtf8String();
            if (path && path.indexOf('/proc/') !== -1) {
                this.buf = args[1];
                this.check = true;
            }
        } catch (e) {}
    },
    onLeave: function(ret) {
        if (this.check && this.buf && ret.toInt32() > 0) {
            try {
                const result = this.buf.readUtf8String();
                if (result && (result.indexOf('magisk') !== -1 || result.indexOf('frida') !== -1)) {
                    ret.replace(-1);
                }
            } catch (e) {}
        }
    }
});

// __system_property_get - spoof root-indicating props
hookNative('__system_property_get', 'int', ['pointer', 'pointer'], {
    onEnter: function(args) {
        try {
            this.name = args[0].readUtf8String();
            this.buf = args[1];
        } catch (e) {}
    },
    onLeave: function(ret) {
        if (this.name && this.buf) {
            const spoof = ROOT_PROPS[this.name];
            if (spoof !== undefined) {
                this.buf.writeUtf8String(spoof);
                ret.replace(spoof.length);
            }
        }
    }
});

// fgets - filter /proc/mounts and /proc/self/maps lines containing root indicators
hookNative('fgets', 'pointer', ['pointer', 'int', 'pointer'], {
    onLeave: function(ret) {
        if (ret.isNull()) return;
        try {
            const line = ret.readUtf8String();
            if (line && (line.indexOf('magisk') !== -1 || line.indexOf('/sbin/') !== -1 ||
                         line.indexOf('frida') !== -1 || line.indexOf('supersu') !== -1 ||
                         line.indexOf('od_mod') !== -1)) {
                ret.writeUtf8String('');
                return;
            }
        } catch (e) {}
    }
});

// strstr - block string matching for root detection
hookNative('strstr', 'pointer', ['pointer', 'pointer'], {
    onEnter: function(args) {
        try {
            const needle = args[1].readUtf8String();
            if (needle && (needle === 'su' || needle === 'magisk' || needle === 'Superuser' ||
                           needle === 'frida' || needle === 'xposed' || needle === 'root' ||
                           needle === 'test-keys')) {
                this.block = true;
            }
        } catch (e) {}
    },
    onLeave: function(ret) {
        if (this.block && !ret.isNull()) {
            ret.replace(ptr(0));
        }
    }
});

// ─── Java hooks (if Java runtime is available) ───
if (Java.available) {
    Java.perform(function() {
        log('Java hooks starting...');

        // Runtime.exec - block 'which su', 'su', 'id' commands
        try {
            const Runtime = Java.use('java.lang.Runtime');
            Runtime.exec.overload('[Ljava.lang.String;').implementation = function(cmd) {
                const c0 = cmd[0] ? cmd[0].toString().toLowerCase() : '';
                if (c0.indexOf('su') !== -1 || c0 === 'which' || c0 === 'id') {
                    log('blocked Runtime.exec: ' + cmd[0]);
                    throw Java.use('java.io.IOException').$new('Permission denied');
                }
                return this.exec(cmd);
            };
            Runtime.exec.overload('java.lang.String').implementation = function(cmd) {
                const c = cmd.toString().toLowerCase();
                if (c.indexOf('su') !== -1 || c.indexOf('which') !== -1 || c === 'id') {
                    log('blocked Runtime.exec: ' + cmd);
                    throw Java.use('java.io.IOException').$new('Permission denied');
                }
                return this.exec(cmd);
            };
        } catch (e) { log('Runtime.exec hook skip: ' + e.message); }

        // File.exists - hide root files
        try {
            const File = Java.use('java.io.File');
            File.exists.implementation = function() {
                const path = this.getAbsolutePath().toString();
                if (isRootPath(path)) {
                    log('File.exists HIDE: ' + path);
                    return false;
                }
                return this.exists();
            };
        } catch (e) { log('File.exists hook skip: ' + e.message); }

        // PackageManager - hide root packages
        try {
            const PM = Java.use('android.app.ApplicationContext');
            // Alternative: hook getPackageInfo to throw NameNotFound for root packages
        } catch (e) {}

        try {
            const PMImpl = Java.use('android.app.ApplicationPackageManager');
            PMImpl.getPackageInfo.overload('java.lang.String', 'int').implementation = function(pkg, flags) {
                for (const rp of ROOT_PACKAGES) {
                    if (pkg === rp) {
                        log('PM.getPackageInfo HIDE: ' + pkg);
                        throw Java.use('android.content.pm.PackageManager$NameNotFoundException').$new(pkg);
                    }
                }
                return this.getPackageInfo(pkg, flags);
            };
        } catch (e) { log('PM hook skip: ' + e.message); }

        log('Java hooks complete');
    });
}

// ─── ptrace anti-debug block ───
hookNative('ptrace', 'int', ['int', 'int', 'pointer', 'pointer'], {
    onEnter: function(args) {
        const req = args[0].toInt32();
        if (req === 0) { // PTRACE_TRACEME
            this.block = true;
        }
    },
    onLeave: function(ret) {
        if (this.block) ret.replace(0);
    }
});

log('=== root hide active ===');
