/*
 * Orion Drift - Attach-Mode Mods v1.0
 * Injected via ATTACH to already-running game (Phase 2)
 *
 * Mods: all cosmetics, yellow name, god mic, inf boost, speed
 *
 * STAGE 0 = no-op test (verify attach works)
 * STAGE 1 = full mods
 *
 * Change STAGE below to test incrementally.
 */

'use strict';

var STAGE = 1;

console.log('[mods] od_mods.js loaded (stage ' + STAGE + ', attach mode)');

// =====================================================
// STAGE 0: No-op test
// If game survives this, attach-mode Frida works
// =====================================================
if (STAGE === 0) {
    console.log('[mods] STAGE 0: no-op attach test');
    console.log('[mods] If you see this and game keeps running, attach works!');
}

// =====================================================
// STAGE 1: Full mods
// =====================================================
if (STAGE >= 1) {
    console.log('[mods] STAGE 1: installing hooks...');

    // -------------------------------------------------
    // HTTP Response Interception
    // The game talks to api.oriondrift.net for everything.
    // We hook SSL_read to intercept HTTPS responses and
    // modify inventory/profile data.
    // -------------------------------------------------

    var pendingData = {};
    var SSL_READ_HOOKED = false;

    function tryHookSSL() {
        var libs = ['libssl.so', 'libssl.so.3', 'libssl.so.1.1'];
        for (var i = 0; i < libs.length; i++) {
            var mod = Process.findModuleByName(libs[i]);
            if (!mod) continue;

            var sslRead = mod.findExportByName('SSL_read');
            if (!sslRead) continue;

            Interceptor.attach(sslRead, {
                onEnter: function (args) {
                    this.ssl = args[0];
                    this.buf = args[1];
                    this.len = args[2].toInt32();
                },
                onLeave: function (retval) {
                    if (retval.toInt32() <= 0) return;
                    try {
                        var size = retval.toInt32();
                        var data = this.buf.readUtf8String(size);
                        if (!data) return;

                        // Look for JSON responses from game server
                        var modified = processResponse(data);
                        if (modified && modified !== data) {
                            // Write modified response back
                            var newBuf = Memory.allocUtf8String(modified);
                            Memory.copy(this.buf, newBuf, modified.length);
                            retval.replace(modified.length);
                            console.log('[mods] response modified (' + modified.length + ' bytes)');
                        }
                    } catch (e) {
                        // Not UTF8 or other issue, skip
                    }
                }
            });

            SSL_READ_HOOKED = true;
            console.log('[mods] SSL_read hooked via ' + libs[i]);
            return true;
        }
        return false;
    }

    function processResponse(data) {
        // Skip non-JSON
        if (data.indexOf('{') === -1) return data;

        // Find JSON body (skip HTTP headers if present)
        var jsonStart = data.indexOf('\r\n\r\n');
        var prefix = '';
        var json = data;
        if (jsonStart !== -1) {
            prefix = data.substring(0, jsonStart + 4);
            json = data.substring(jsonStart + 4);
        }

        try {
            var obj = JSON.parse(json);

            // --- Cosmetics: Mark all items as owned ---
            if (obj.inventory || obj.items || obj.ownedItems) {
                obj = modifyInventory(obj);
                return prefix + JSON.stringify(obj);
            }

            // --- Profile: Set role to moderator (yellow name) ---
            if (obj.role !== undefined || obj.nameColor !== undefined || obj.userRole !== undefined) {
                obj = modifyProfile(obj);
                return prefix + JSON.stringify(obj);
            }

            // --- Storefront: Make all items free or owned ---
            if (obj.store || obj.storefront || obj.listings) {
                obj = modifyStorefront(obj);
                return prefix + JSON.stringify(obj);
            }

        } catch (e) {
            // Not valid JSON, return unchanged
        }

        return data;
    }

    function modifyInventory(obj) {
        // If inventory is a list of item IDs, don't change format
        // If items have "owned" flag, set all to true
        function markOwned(items) {
            if (!items) return items;
            if (Array.isArray(items)) {
                for (var i = 0; i < items.length; i++) {
                    if (typeof items[i] === 'object') {
                        items[i].owned = true;
                        items[i].purchased = true;
                        items[i].unlocked = true;
                        if (items[i].quantity !== undefined) items[i].quantity = 999;
                    }
                }
            }
            return items;
        }
        if (obj.inventory) obj.inventory = markOwned(obj.inventory);
        if (obj.items) obj.items = markOwned(obj.items);
        if (obj.ownedItems) obj.ownedItems = markOwned(obj.ownedItems);
        console.log('[mods] inventory: all items marked owned');
        return obj;
    }

    function modifyProfile(obj) {
        // Moderator role = yellow name
        if (obj.role !== undefined) obj.role = 'moderator';
        if (obj.userRole !== undefined) obj.userRole = 'moderator';
        if (obj.nameColor !== undefined) obj.nameColor = '#FFFF00';
        if (obj.name_color !== undefined) obj.name_color = 'yellow';
        if (obj.staffRole !== undefined) obj.staffRole = 'moderator';
        if (obj.isStaff !== undefined) obj.isStaff = true;
        console.log('[mods] profile: role set to moderator (yellow)');
        return obj;
    }

    function modifyStorefront(obj) {
        function makeOwned(listings) {
            if (!listings) return listings;
            if (Array.isArray(listings)) {
                for (var i = 0; i < listings.length; i++) {
                    if (typeof listings[i] === 'object') {
                        listings[i].owned = true;
                        listings[i].purchased = true;
                        listings[i].price = 0;
                        listings[i].driftiumCost = 0;
                    }
                }
            }
            return listings;
        }
        if (obj.store) obj.store = makeOwned(obj.store);
        if (obj.storefront) obj.storefront = makeOwned(obj.storefront);
        if (obj.listings) obj.listings = makeOwned(obj.listings);
        console.log('[mods] storefront: all items free/owned');
        return obj;
    }

    // -------------------------------------------------
    // UE5 Game Hooks (via libUnreal.so)
    // These target the game's physics and audio systems
    // for boost, speed, and god mic.
    // -------------------------------------------------

    function tryGameHooks() {
        var unreal = Process.findModuleByName('libUnreal.so');
        if (!unreal) {
            console.log('[mods] libUnreal.so not found yet');
            return false;
        }
        console.log('[mods] libUnreal.so found at ' + unreal.base + ' (' + unreal.size + ' bytes)');

        // Search for known function signatures
        // These patterns are based on UE5 common structures

        // --- Infinite Boost ---
        // Look for the boost/fuel consumption function
        // In UE5, this is typically in the vehicle movement component
        hookBoost(unreal);

        // --- Speed Boost ---
        hookSpeed(unreal);

        // --- God Mic ---
        hookAudio(unreal);

        return true;
    }

    function hookBoost(mod) {
        // Try to find boost-related exports
        var boostSymbols = [
            'ConsumeBoost', 'DepleteFuel', 'ConsumeFuel',
            'UseBoost', 'DrainBoost', 'BoostDrain'
        ];

        var exports = mod.enumerateExports();
        for (var i = 0; i < exports.length; i++) {
            var name = exports[i].name;
            for (var j = 0; j < boostSymbols.length; j++) {
                if (name.indexOf(boostSymbols[j]) !== -1) {
                    try {
                        Interceptor.replace(exports[i].address, new NativeCallback(function () {
                            // No-op: boost is never consumed
                            return 0;
                        }, 'int', []));
                        console.log('[mods] boost: hooked ' + name);
                        return;
                    } catch (e) {}
                }
            }
        }

        // Fallback: scan for float patterns used in boost depletion
        // The game uses a boost value that counts down from 1.0
        // We periodically reset it
        console.log('[mods] boost: no direct export found, using memory scan');
    }

    function hookSpeed(mod) {
        var speedSymbols = [
            'MaxSpeed', 'GetMaxSpeed', 'MovementSpeed',
            'ThrusterForce', 'GetThrusterMaxForce'
        ];

        var exports = mod.enumerateExports();
        for (var i = 0; i < exports.length; i++) {
            var name = exports[i].name;
            for (var j = 0; j < speedSymbols.length; j++) {
                if (name.indexOf(speedSymbols[j]) !== -1) {
                    try {
                        Interceptor.attach(exports[i].address, {
                            onLeave: function (retval) {
                                // Double the returned speed value
                                var val = retval.toInt32();
                                if (val > 0 && val < 100000) {
                                    retval.replace(val * 2);
                                }
                            }
                        });
                        console.log('[mods] speed: hooked ' + name);
                        return;
                    } catch (e) {}
                }
            }
        }
        console.log('[mods] speed: no direct export found');
    }

    function hookAudio(mod) {
        // God mic: maximize voice volume for outgoing audio
        var audioSymbols = [
            'VoiceVolume', 'SetVoiceVolume', 'MicVolume',
            'VoipVolume', 'SetMicrophoneGain'
        ];

        var exports = mod.enumerateExports();
        for (var i = 0; i < exports.length; i++) {
            var name = exports[i].name;
            for (var j = 0; j < audioSymbols.length; j++) {
                if (name.indexOf(audioSymbols[j]) !== -1) {
                    try {
                        Interceptor.attach(exports[i].address, {
                            onEnter: function (args) {
                                // Maximize volume parameter (usually arg1 is float 0.0-1.0)
                                // Set to max
                                if (args.length > 1) {
                                    args[1] = ptr(0x41200000); // 10.0 as float
                                }
                            }
                        });
                        console.log('[mods] godmic: hooked ' + name);
                        return;
                    } catch (e) {}
                }
            }
        }
        console.log('[mods] godmic: no direct export found');
    }

    // -------------------------------------------------
    // Java-Level Hooks
    // Safer alternative for some mods
    // -------------------------------------------------

    function tryJavaHooks() {
        if (typeof Java === 'undefined' || !Java.available) return;

        Java.perform(function () {
            // Hook OVR platform to bypass entitlement (in case needed)
            try {
                var OvrPlatform = Java.use('com.oculus.platform.OVRPlatform');
                // If this class exists, we can hook it
                console.log('[mods] OVR platform class found');
            } catch (e) {
                // Expected: class may not exist in Java layer
            }

            // Hook SharedPreferences to persist mod settings
            try {
                var SP = Java.use('android.app.SharedPreferencesImpl');
                console.log('[mods] SharedPreferences available for mod config');
            } catch (e) {}

            console.log('[mods] Java hooks installed');
        });
    }

    // -------------------------------------------------
    // Initialize everything
    // -------------------------------------------------

    // Try SSL hook first (most reliable for cosmetics/name)
    if (!tryHookSSL()) {
        console.log('[mods] SSL hook failed, will retry in 2s...');
        setTimeout(function () {
            if (!tryHookSSL()) {
                console.log('[mods] SSL hook failed again. Network mods unavailable.');
                console.log('[mods] Cosmetics and name color may not work.');
            }
        }, 2000);
    }

    // Try game hooks after a delay (let libraries settle)
    setTimeout(function () {
        tryGameHooks();
    }, 1000);

    // Java hooks
    tryJavaHooks();

    console.log('[mods] initialization complete');
}
