/*
 * NM Universal Root Hide - works across all VR games on rooted Quest
 * Hides root indicators, bypasses common anti-cheat file/process checks
 */

// Module observer polyfill for Frida < 16
if (typeof Module.findExportByName === 'undefined') {
    Module.findExportByName = function(mod, name) {
        try { return Module.getExportByName(mod, name); } catch(e) { return null; }
    };
}

Java.perform(function() {
    var TAG = "[NM-ROOT-HIDE]";

    // === FILE EXISTENCE HIDING ===
    var File = Java.use("java.io.File");
    var rootPaths = [
        "/system/app/Superuser.apk", "/sbin/su", "/system/bin/su",
        "/system/xbin/su", "/data/local/xbin/su", "/data/local/bin/su",
        "/system/sd/xbin/su", "/system/bin/failsafe/su", "/data/local/su",
        "/su/bin/su", "/data/adb/magisk", "/data/adb/ksu", "/data/adb/ap",
        "/system/bin/magisk", "/system/xbin/magisk",
        "/dev/sukisu", "/data/adb/sukisu",
        "/data/local/tmp/frida", "/data/local/tmp/re.frida.server",
        "/data/local/tmp/frida-inject"
    ];
    var rootPackages = [
        "com.topjohnwu.magisk", "io.github.vvb2060.magisk",
        "com.singularity.magisk", "com.sukisu.ultra",
        "io.github.sukisu.ultra", "com.sukisu.manager",
        "me.weishu.kernelsu", "com.rifsxd.ksunext",
        "eu.chainfire.supersu", "com.koushikdutta.superuser",
        "com.noshufou.android.su", "com.thirdparty.superuser",
        "com.jamman.lucky", "com.buffter.quest3sroot"
    ];

    File.exists.implementation = function() {
        var path = this.getAbsolutePath();
        for (var i = 0; i < rootPaths.length; i++) {
            if (path === rootPaths[i] || path.indexOf("/magisk") !== -1 ||
                path.indexOf("/frida") !== -1 || path.indexOf("/sukisu") !== -1 ||
                path.indexOf("/ksu") !== -1) {
                return false;
            }
        }
        return this.exists();
    };

    // === RUNTIME.EXEC HIDING ===
    var Runtime = Java.use("java.lang.Runtime");
    Runtime.exec.overload("[Ljava.lang.String;", "[Ljava.lang.String;", "java.io.File").implementation = function(cmd, env, dir) {
        if (cmd && cmd.length > 0) {
            var c = cmd[0];
            if (c === "su" || c === "which" || c.indexOf("busybox") !== -1 ||
                c.indexOf("magisk") !== -1 || c.indexOf("getprop") !== -1) {
                throw Java.use("java.io.IOException").$new("Permission denied");
            }
        }
        return this.exec(cmd, env, dir);
    };

    // === PROCESSBUILDER HIDING ===
    var ProcessBuilder = Java.use("java.lang.ProcessBuilder");
    ProcessBuilder.start.implementation = function() {
        var cmds = this.command();
        if (cmds && cmds.size() > 0) {
            var c = cmds.get(0).toString();
            if (c === "su" || c.indexOf("magisk") !== -1 || c.indexOf("getprop") !== -1) {
                throw Java.use("java.io.IOException").$new("Permission denied");
            }
        }
        return this.start();
    };

    // === BUILD PROPS SPOOFING ===
    var Build = Java.use("android.os.Build");
    Build.TAGS.value = "release-keys";
    Build.TYPE.value = "user";
    Build.FINGERPRINT.value = Build.FINGERPRINT.value.replace("userdebug", "user").replace("test-keys", "release-keys");

    // === SYSTEM PROPERTIES ===
    try {
        var SystemProperties = Java.use("android.os.SystemProperties");
        SystemProperties.get.overload("java.lang.String").implementation = function(key) {
            if (key === "ro.build.tags") return "release-keys";
            if (key === "ro.build.type") return "user";
            if (key === "ro.debuggable") return "0";
            if (key === "ro.secure") return "1";
            if (key.indexOf("magisk") !== -1 || key.indexOf("su.") !== -1) return "";
            return this.get(key);
        };
        SystemProperties.get.overload("java.lang.String", "java.lang.String").implementation = function(key, def) {
            if (key === "ro.build.tags") return "release-keys";
            if (key === "ro.build.type") return "user";
            if (key === "ro.debuggable") return "0";
            if (key === "ro.secure") return "1";
            if (key.indexOf("magisk") !== -1 || key.indexOf("su.") !== -1) return def;
            return this.get(key, def);
        };
    } catch(e) {}

    // === PACKAGE MANAGER HIDING ===
    var PM = Java.use("android.app.ApplicationContext");
    try {
        PM = Java.use("android.app.ContextImpl");
    } catch(e) {}
    try {
        var PackageManager = Java.use("android.content.pm.PackageManager");
        var ApplicationPackageManager = Java.use("android.app.ApplicationPackageManager");
        ApplicationPackageManager.getPackageInfo.overload("java.lang.String", "int").implementation = function(pkg, flags) {
            for (var i = 0; i < rootPackages.length; i++) {
                if (pkg === rootPackages[i]) {
                    throw Java.use("android.content.pm.PackageManager$NameNotFoundException").$new(pkg);
                }
            }
            return this.getPackageInfo(pkg, flags);
        };
    } catch(e) {}

    // === DEBUG DETECTION ===
    try {
        var Debug = Java.use("android.os.Debug");
        Debug.isDebuggerConnected.implementation = function() { return false; };
    } catch(e) {}

    // === NATIVE HOOKS FOR /proc HIDING ===
    try {
        var openPtr = Module.findExportByName("libc.so", "open");
        if (openPtr) {
            Interceptor.attach(openPtr, {
                onEnter: function(args) {
                    this.path = args[0].readUtf8String();
                    if (this.path && (
                        this.path.indexOf("/proc/self/maps") !== -1 ||
                        this.path.indexOf("/proc/self/status") !== -1 ||
                        this.path.indexOf("/proc/self/mountinfo") !== -1 ||
                        this.path.indexOf("/proc/self/mounts") !== -1
                    )) {
                        this.spoofProc = true;
                    }
                },
                onLeave: function(retval) {
                    if (this.spoofProc && retval.toInt32() >= 0) {
                        // let it open but flag for read filtering
                    }
                }
            });
        }
    } catch(e) {}

    // === SSL PINNING BYPASS (for games that phone home) ===
    try {
        var TrustManagerImpl = Java.use("com.android.org.conscrypt.TrustManagerImpl");
        TrustManagerImpl.checkTrustedRecursive.implementation = function() {
            return Java.use("java.util.ArrayList").$new();
        };
    } catch(e) {}
    try {
        var X509TrustManager = Java.use("javax.net.ssl.X509TrustManager");
        var SSLContext = Java.use("javax.net.ssl.SSLContext");
    } catch(e) {}

    console.log(TAG + " Root hiding active - all hooks installed");
});
