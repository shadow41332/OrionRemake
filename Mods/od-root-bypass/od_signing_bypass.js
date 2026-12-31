/*
 * OD Signing Bypass for Frida
 * Patches RegisterSigningKeyCallback and zeroes the signing key delegate
 * so unsigned _P pak containers can mount without AxPakIntegrity aborting.
 *
 * Target: OD 1.0.85682 (versionCode 101077954), Android ARM64
 * RVAs from Kestrel OD pack v2.0.9 static analysis.
 */

var REGISTER_SIGNING_KEY_CB_RVA = 0x41D805C;
var SIGNING_KEY_DELEGATE_RVA    = 0xBD37F58;

function findLibUnreal() {
    var modules = Process.enumerateModules();
    for (var i = 0; i < modules.length; i++) {
        if (modules[i].name === "libUnreal.so") {
            return modules[i];
        }
    }
    return null;
}

function patchSigningBypass() {
    var mod = findLibUnreal();
    if (!mod) {
        console.log("[signing] libUnreal.so not found, retrying in 500ms...");
        setTimeout(patchSigningBypass, 500);
        return;
    }

    console.log("[signing] libUnreal.so at " + mod.base + " size=" + mod.size);

    var registerCb = mod.base.add(REGISTER_SIGNING_KEY_CB_RVA);
    var keyDelegate = mod.base.add(SIGNING_KEY_DELEGATE_RVA);

    // Check that the RVA is within the module
    if (REGISTER_SIGNING_KEY_CB_RVA >= mod.size) {
        console.log("[signing] ERROR: RegisterSigningKeyCallback RVA 0x" +
            REGISTER_SIGNING_KEY_CB_RVA.toString(16) + " is past module end (size=0x" +
            mod.size.toString(16) + ")");
        return;
    }

    // Patch RegisterSigningKeyCallback prologue with RET (0xD65F03C0)
    try {
        Memory.protect(registerCb, 4, 'rwx');
        registerCb.writeU32(0xD65F03C0);
        Memory.protect(registerCb, 4, 'r-x');
        console.log("[signing] RegisterSigningKeyCallback patched with RET at " + registerCb);
    } catch (e) {
        console.log("[signing] ERROR patching RegisterSigningKeyCallback: " + e);
        return;
    }

    // Zero the 16-byte signing key delegate
    if (SIGNING_KEY_DELEGATE_RVA < mod.size) {
        try {
            Memory.protect(keyDelegate, 16, 'rwx');
            keyDelegate.writeU64(0);
            keyDelegate.add(8).writeU64(0);
            Memory.protect(keyDelegate, 16, 'r-x');
            console.log("[signing] signing key delegate zeroed at " + keyDelegate);
        } catch (e) {
            console.log("[signing] ERROR zeroing key delegate: " + e);
            return;
        }
    } else {
        console.log("[signing] WARNING: key delegate RVA past module end, skipping");
    }

    // Keep it zeroed for a bit (the game might write it back)
    var keepZeroCount = 0;
    var keepZeroTimer = setInterval(function() {
        try {
            if (SIGNING_KEY_DELEGATE_RVA < mod.size) {
                Memory.protect(keyDelegate, 16, 'rwx');
                keyDelegate.writeU64(0);
                keyDelegate.add(8).writeU64(0);
                Memory.protect(keyDelegate, 16, 'r-x');
            }
        } catch (e) {
            // ignore
        }
        keepZeroCount++;
        if (keepZeroCount >= 4) {
            clearInterval(keepZeroTimer);
            console.log("[signing] UNLOCK_OK - signing bypass active");
        }
    }, 50);
}

// Start patching
console.log("[signing] OD signing bypass starting...");
patchSigningBypass();
