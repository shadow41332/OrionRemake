// od_sign_bypass.js - Orion Drift Signing Bypass
// Patches RegisterSigningKeyCallback to prevent pak integrity checks
// Targets OD v1.0.85682 (versionCode 101077954)
// RVAs from Kestrel static analysis of libUnreal.so
"use strict";

var TARGET = "libUnreal.so";
var REG_SIGNING_RVA = 0x41D805C;
var KEY_DELEGATE_RVA = 0xBD37F58;
var KEY_DELEGATE_SIZE = 16;
var ARM64_RET = [0xC0, 0x03, 0x5F, 0xD6];

var done = false;

function patchSigning(base) {
    if (done) return;
    done = true;

    var regFn = base.add(REG_SIGNING_RVA);
    var keyDel = base.add(KEY_DELEGATE_RVA);

    console.log("[sign] RegisterSigningKeyCallback: " + regFn);
    console.log("[sign] Signing key delegate: " + keyDel);

    // read original prologue for logging
    var orig = regFn.readByteArray(4);
    console.log("[sign] Original prologue: " + Array.from(new Uint8Array(orig)).map(
        function(b) { return ("0" + b.toString(16)).slice(-2); }).join(" "));

    // patch prologue with ret
    Memory.protect(regFn, 4, "rwx");
    regFn.writeByteArray(ARM64_RET);
    Memory.protect(regFn, 4, "rx");
    console.log("[sign] Patched -> ret");

    // zero the signing key delegate
    Memory.protect(keyDel, KEY_DELEGATE_SIZE, "rwx");
    Memory.writeByteArray(keyDel, new Array(KEY_DELEGATE_SIZE).fill(0));
    Memory.protect(keyDel, KEY_DELEGATE_SIZE, "rx");
    console.log("[sign] Zeroed key delegate (" + KEY_DELEGATE_SIZE + " bytes)");

    // keep it zeroed 4x50ms to catch late init
    var rounds = 0;
    var iv = setInterval(function() {
        try {
            Memory.protect(keyDel, KEY_DELEGATE_SIZE, "rwx");
            Memory.writeByteArray(keyDel, new Array(KEY_DELEGATE_SIZE).fill(0));
            Memory.protect(keyDel, KEY_DELEGATE_SIZE, "rx");
        } catch (e) {
            // ignore if page moved
        }
        rounds++;
        if (rounds >= 4) {
            clearInterval(iv);
            console.log("[+] UNLOCK_OK");
        }
    }, 50);
}

// hook dlopen to catch libUnreal.so loading
var dlopen = Module.findExportByName(null, "android_dlopen_ext");
if (dlopen) {
    Interceptor.attach(dlopen, {
        onEnter: function(args) {
            var p = args[0];
            if (p && !p.isNull()) {
                try { this.path = p.readUtf8String(); } catch(e) { this.path = ""; }
            } else {
                this.path = "";
            }
        },
        onLeave: function() {
            if (this.path && this.path.indexOf(TARGET) !== -1) {
                console.log("[sign] dlopen: " + this.path);
                var b = Module.findBaseAddress(TARGET);
                if (b) {
                    console.log("[sign] " + TARGET + " at " + b);
                    patchSigning(b);
                }
            }
        }
    });
    console.log("[sign] Watching dlopen for " + TARGET);
}

// also check if already loaded (re-attach case)
var already = Module.findBaseAddress(TARGET);
if (already) {
    console.log("[sign] " + TARGET + " already at " + already);
    patchSigning(already);
}

// fallback poll in case dlopen hook missed it
var poll = setInterval(function() {
    if (done) { clearInterval(poll); return; }
    var b = Module.findBaseAddress(TARGET);
    if (b) {
        console.log("[sign] Poll found " + TARGET + " at " + b);
        clearInterval(poll);
        patchSigning(b);
    }
}, 200);

// give up after 60s
setTimeout(function() {
    if (!done) {
        clearInterval(poll);
        console.log("[sign] TIMEOUT - " + TARGET + " never loaded");
    }
}, 60000);
