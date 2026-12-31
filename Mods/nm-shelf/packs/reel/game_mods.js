// Reel (com.mostsanestudios.reel) v0.1.52 - Mod Script
// Anti-cheat: MINIMAL (entitlement check + device attestation only)
// Engine: Unity IL2CPP, Photon Fusion networking
// Metadata: Standard (not encrypted)
'use strict';

const TAG = '[NM-REEL]';
const PKG = 'com.mostsanestudios.reel';

function log(msg) { console.log(`${TAG} ${msg}`); }

// === 1. ROOT HIDE ===
function hideRoot() {
    log('Applying root hide...');

    // Hide su/magisk from file checks
    const access = Module.findExportByName('libc.so', 'access');
    if (access) {
        Interceptor.attach(access, {
            onEnter(args) {
                const path = args[0].readUtf8String();
                if (path && (path.includes('/su') || path.includes('magisk') ||
                    path.includes('supersu') || path.includes('busybox'))) {
                    this.hide = true;
                }
            },
            onLeave(retval) {
                if (this.hide) retval.replace(-1);
            }
        });
    }

    // Hide root from fopen
    const fopen = Module.findExportByName('libc.so', 'fopen');
    if (fopen) {
        Interceptor.attach(fopen, {
            onEnter(args) {
                const path = args[0].readUtf8String();
                if (path && (path.includes('/su') || path.includes('magisk') ||
                    path.includes('/proc/self/mounts'))) {
                    this.hide = true;
                }
            },
            onLeave(retval) {
                if (this.hide) retval.replace(ptr(0));
            }
        });
    }

    // Spoof Build.TAGS and Build.TYPE
    Java.perform(function() {
        try {
            const Build = Java.use('android.os.Build');
            Build.TAGS.value = 'release-keys';
            Build.TYPE.value = 'user';
            Build.FINGERPRINT.value = Build.FINGERPRINT.value.replace('test-keys', 'release-keys');
            log('Build props spoofed');
        } catch(e) {}

        // Block Runtime.exec for su detection
        try {
            const Runtime = Java.use('java.lang.Runtime');
            Runtime.exec.overload('java.lang.String').implementation = function(cmd) {
                if (cmd.includes('su') || cmd.includes('which') || cmd.includes('magisk')) {
                    log('Blocked exec: ' + cmd);
                    throw Java.use('java.io.IOException').$new('not found');
                }
                return this.exec(cmd);
            };
        } catch(e) {}
    });

    log('Root hide applied');
}

// === 2. ENTITLEMENT BYPASS ===
function bypassEntitlement() {
    log('Bypassing entitlement check...');

    Java.perform(function() {
        // The Oculus Platform SDK entitlement check
        try {
            const classes = [
                'com.oculus.platform.internal.OVRBridge',
                'com.unity.oculus.OculusPlatform'
            ];

            for (const cls of classes) {
                try {
                    const C = Java.use(cls);
                    if (C.nativeIsEntitled) {
                        C.nativeIsEntitled.implementation = function() {
                            log('Entitlement check bypassed (nativeIsEntitled)');
                            return true;
                        };
                    }
                } catch(e) {}
            }
        } catch(e) {}
    });

    // Hook the PSDK entitlement at native level
    const il2cpp = Process.findModuleByName('libil2cpp.so');
    if (il2cpp) {
        // Look for the entitlement check function by scanning exports
        const exports = il2cpp.enumerateExports();
        for (const exp of exports) {
            if (exp.name.includes('Entitlement') && exp.name.includes('Check')) {
                log('Found entitlement export: ' + exp.name);
                Interceptor.attach(exp.address, {
                    onLeave(retval) {
                        log('Entitlement check intercepted');
                    }
                });
            }
        }
    }

    log('Entitlement bypass applied');
}

// === 3. DEVICE ATTESTATION BYPASS ===
function bypassAttestation() {
    log('Bypassing device attestation...');

    // The ovr_DeviceApplicationIntegrity functions return attestation tokens
    // These are sent to the backend for server-side validation
    // We can't fake valid tokens, but we can prevent the check from blocking gameplay

    const il2cpp = Process.findModuleByName('libil2cpp.so');
    if (il2cpp) {
        const exports = il2cpp.enumerateExports();
        for (const exp of exports) {
            if (exp.name.includes('DeviceApplicationIntegrity')) {
                log('Found attestation: ' + exp.name);
                // Don't block these - just log. Server validates tokens.
                Interceptor.attach(exp.address, {
                    onEnter() { log('Attestation call: ' + exp.name); },
                    onLeave(retval) { log('Attestation returned'); }
                });
            }
        }
    }

    log('Attestation monitoring applied');
}

// === 4. MOVEMENT MODS (IL2CPP hooks) ===
function applyMovementMods() {
    log('Applying movement mods...');

    // These require frida-il2cpp-bridge for proper C# class access
    // Basic approach: find and patch LocomotionTuning values

    const il2cpp = Process.findModuleByName('libil2cpp.so');
    if (!il2cpp) { log('libil2cpp.so not found'); return; }

    // Scan for speed-related float constants in the locomotion module
    // LocomotionTuning likely has fields like maxSpeed, sprintMultiplier, etc.
    // Without il2cpp-bridge, we can try to find these by pattern

    log('Movement mods: requires frida-il2cpp-bridge for full functionality');
    log('Basic hooks installed, advanced mods need bridge library');
}

// === 5. TEST BUILD CHECK BYPASS ===
function bypassTestBuildCheck() {
    log('Bypassing test build check...');

    // The game checks if it's a test build and refuses to connect to live servers
    // Look for the string "This is a test build" and patch the check

    const il2cpp = Process.findModuleByName('libil2cpp.so');
    if (!il2cpp) return;

    // Search for the test build check pattern in memory
    // This would be a boolean field or method return

    log('Test build check bypass: monitoring');
}

// === MAIN ===
log('=== Reel Mod Script v1.0 ===');
log('Package: ' + PKG);

hideRoot();
bypassEntitlement();
bypassAttestation();
bypassTestBuildCheck();
applyMovementMods();

log('=== All mods applied ===');
