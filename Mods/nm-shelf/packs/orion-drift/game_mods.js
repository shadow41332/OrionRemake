// NM Orion Drift mods - signing bypass + root hide
// Works with v1.0.85682 (UE5)
"use strict";

Java.perform(function () {
    var TAG = "[NM-OD]";

    // ---- Signing bypass ----
    // RegisterSigningKeyCallback at RVA 0x41D805C in libUnreal.so
    // Patches the function to return immediately (ret)
    try {
        var libUnreal = Process.findModuleByName("libUnreal.so");
        if (libUnreal) {
            var signRVA = 0x41D805C;
            var signAddr = libUnreal.base.add(signRVA);
            Memory.protect(signAddr, 4, "rwx");
            signAddr.writeU32(0xD65F03C0);  // ARM64: ret
            console.log(TAG + " [sign] Patched -> ret");
        }
    } catch (e) {
        console.log(TAG + " [sign] " + e.message);
    }

    // ---- Build.TAGS spoofing (extra root hide layer) ----
    try {
        var Build = Java.use("android.os.Build");
        Build.TAGS.value = "release-keys";
        Build.TYPE.value = "user";
        console.log(TAG + " [build] Spoofed TAGS/TYPE");
    } catch (e) {}

    // ---- OD-specific anti-cheat hooks ----
    // Block crash reporting / analytics that might flag mods
    try {
        var Runtime = Java.use("java.lang.Runtime");
        var origExec = Runtime.exec.overload("java.lang.String");
        origExec.implementation = function (cmd) {
            if (cmd && (cmd.indexOf("su") >= 0 || cmd.indexOf("magisk") >= 0 || cmd.indexOf("busybox") >= 0)) {
                console.log(TAG + " [exec] Blocked: " + cmd);
                throw Java.use("java.io.IOException").$new("NM: blocked");
            }
            return origExec.call(this, cmd);
        };
    } catch (e) {}

    console.log(TAG + " [+] UNLOCK_OK");
});
