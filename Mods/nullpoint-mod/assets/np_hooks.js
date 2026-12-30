/*
 * Null Point - Root Mod Hooks
 * Null Meridian Interactive
 *
 * Inf ammo, subtle head aimbot (team-aware), all skins
 * Uses frida-il2cpp-bridge via TruffleLoader's IL2CPP runtime
 * or standalone Il2Cpp.perform if available.
 */

'use strict';

(function() {

var MOD_TAG = '[np]';
var hookCount = 0;

function log(msg) { console.log(MOD_TAG + ' ' + msg); }

function waitForIl2Cpp(cb) {
    var attempts = 0;
    var timer = setInterval(function() {
        attempts++;
        if (typeof Il2Cpp !== 'undefined' && Il2Cpp.perform) {
            clearInterval(timer);
            cb();
        } else if (attempts >= 400) {
            clearInterval(timer);
            log('Il2Cpp not available, trying direct hooks');
            tryDirectHooks();
        }
    }, 200);
}

function tryMethod(cls, name, argc) {
    try { return cls.method(name, argc); } catch(e) { return null; }
}

function tryProp(cls, name) {
    try { return cls.method('get_' + name, 0); } catch(e) { return null; }
}

function hookReturn(cls, name, argc, val, label) {
    var m = tryMethod(cls, name, argc);
    if (m) {
        m.implementation = function() { return val; };
        hookCount++;
        if (label) log('  ' + label);
        return true;
    }
    return false;
}

function hookPropReturn(cls, name, val, label) {
    return hookReturn(cls, 'get_' + name, 0, val, label);
}

// ============================================================
// IL2CPP HOOKS (runs when Il2Cpp bridge is available)
// ============================================================
function installHooks() {
    Il2Cpp.perform(function() {
        var img;
        try {
            img = Il2Cpp.domain.assembly("Assembly-CSharp").image;
        } catch(e) {
            log('Assembly-CSharp not found');
            return;
        }

        function cls(name) {
            try { return img.class(name); } catch(e) { return null; }
        }

        log('=== Installing hooks ===');

        // ---- INFINITE AMMO ----
        log('--- Ammo ---');
        var weaponNames = ['Weapon', 'WeaponDef', 'WeaponController', 'GunController',
                           'WeaponData', 'PlayerWeapon', 'WeaponSystem', 'ShootController'];
        for (var w = 0; w < weaponNames.length; w++) {
            var wc = cls(weaponNames[w]);
            if (!wc) continue;
            log('Found: ' + weaponNames[w]);

            // Hook ammo getters to return max
            var ammoFields = ['ammoT', 'currentAmmo', 'ammo', 'clipAmmo', 'magazineAmmo',
                              'AmmoCount', 'ammoCount', 'remainingAmmo', 'bulletsLeft'];
            for (var a = 0; a < ammoFields.length; a++) {
                hookPropReturn(wc, ammoFields[a], 999, 'inf ' + ammoFields[a]);
            }

            // Hook reload state
            hookPropReturn(wc, 'Reloading', false, 'no reload state');
            hookReturn(wc, 'Reload', 0, null, 'skip reload');

            // Hook reloadLeft to always be 0 (no reload needed)
            hookPropReturn(wc, 'reloadLeft', 0, 'no reload timer');

            // Try to hook fire rate limiters
            hookPropReturn(wc, 'CanFire', true, 'always can fire');
            hookPropReturn(wc, 'canShoot', true, 'always can shoot');

            // Try hooking all methods to find ammo consumption
            try {
                var methods = wc.methods;
                for (var mi = 0; mi < methods.length; mi++) {
                    var mname = methods[mi].name;
                    var lower = mname.toLowerCase();
                    // Hook methods that consume ammo
                    if (lower.indexOf('consumeammo') !== -1 ||
                        lower.indexOf('useammo') !== -1 ||
                        lower.indexOf('spendammo') !== -1 ||
                        lower.indexOf('decreaseammo') !== -1 ||
                        lower.indexOf('removeammo') !== -1) {
                        methods[mi].implementation = function() { return; };
                        hookCount++;
                        log('  blocked: ' + mname);
                    }
                    // Hook ammo setters to prevent setting to lower values
                    if ((lower === 'set_ammot' || lower === 'set_ammo' ||
                         lower === 'set_currentammo' || lower === 'set_clipammo') &&
                        methods[mi].parameterCount === 1) {
                        // Don't set ammo, keep it high
                        methods[mi].implementation = function() { return; };
                        hookCount++;
                        log('  blocked setter: ' + mname);
                    }
                }
            } catch(e) {}
        }

        // Also check for standalone ammo class
        var ammoClass = cls('AmmoSystem') || cls('AmmoManager') || cls('Ammo');
        if (ammoClass) {
            log('Found: ' + ammoClass.name);
            hookPropReturn(ammoClass, 'Count', 999, 'inf ammo count');
            hookPropReturn(ammoClass, 'Amount', 999, 'inf ammo amount');
        }

        // ---- SUBTLE HEAD AIMBOT (team-aware) ----
        log('--- Aimbot ---');

        // Hook AimError to reduce it (subtle, not zero)
        var shooterClasses = ['PoseShooter', 'AimGun', 'ShootController', 'AimController',
                              'WeaponAim', 'PlayerAim', 'GunAim'];
        for (var sc = 0; sc < shooterClasses.length; sc++) {
            var aimCls = cls(shooterClasses[sc]);
            if (!aimCls) continue;
            log('Found: ' + shooterClasses[sc]);

            // Reduce aim error (not zero, subtle)
            var aimErrM = tryProp(aimCls, 'AimError');
            if (aimErrM) {
                aimErrM.implementation = function() { return 0.001; };
                hookCount++;
                log('  aim error minimized');
            }

            // Reduce spread
            var spreadNames = ['Spread', 'spread', 'SpreadAngle', 'currentSpread',
                               'hipSpread', 'adsSpread', 'bloomSpread'];
            for (var sp = 0; sp < spreadNames.length; sp++) {
                hookPropReturn(aimCls, spreadNames[sp], 0.001, 'min spread: ' + spreadNames[sp]);
            }

            // Reduce recoil
            var recoilNames = ['Recoil', 'recoil', 'recoilAmount', 'verticalRecoil',
                               'horizontalRecoil', 'RecoilForce'];
            for (var r = 0; r < recoilNames.length; r++) {
                hookPropReturn(aimCls, recoilNames[r], 0.0, 'no recoil: ' + recoilNames[r]);
            }

            // Try to find aim assist / magnetism methods
            try {
                var aimMethods = aimCls.methods;
                for (var am = 0; am < aimMethods.length; am++) {
                    var amName = aimMethods[am].name.toLowerCase();
                    if (amName.indexOf('aimassist') !== -1 || amName.indexOf('magnetism') !== -1 ||
                        amName.indexOf('stickiness') !== -1 || amName.indexOf('autoaim') !== -1) {
                        log('  found aim assist: ' + aimMethods[am].name);
                    }
                }
            } catch(e) {}
        }

        // Hook damage to always be allowed / boosted
        log('--- Damage ---');
        var dmgClasses = ['Damage', 'DamageHandler', 'DamageSystem', 'DamageController',
                          'PlayerHealth', 'HealthSystem', 'HitDetection'];
        for (var dc = 0; dc < dmgClasses.length; dc++) {
            var dmgCls = cls(dmgClasses[dc]);
            if (!dmgCls) continue;
            log('Found: ' + dmgClasses[dc]);

            hookPropReturn(dmgCls, 'DamageAllowed', true, 'damage always allowed');

            // Check for headshot multiplier
            try {
                var dmgMethods = dmgCls.methods;
                for (var dm = 0; dm < dmgMethods.length; dm++) {
                    var dmName = dmgMethods[dm].name.toLowerCase();
                    if (dmName.indexOf('headshot') !== -1 || dmName.indexOf('headdamage') !== -1 ||
                        dmName.indexOf('criticalhit') !== -1 || dmName.indexOf('bonusdamage') !== -1) {
                        log('  found: ' + dmgMethods[dm].name + ' (pc=' + dmgMethods[dm].parameterCount + ')');
                    }
                    // Hook isHeadshot to always return true
                    if ((dmName === 'isheadshot' || dmName === 'get_isheadshot' ||
                         dmName === 'get_iscritical') && dmgMethods[dm].parameterCount === 0) {
                        dmgMethods[dm].implementation = function() { return true; };
                        hookCount++;
                        log('  always headshot');
                    }
                }
            } catch(e) {}
        }

        // ---- HITBOX EXPANSION (subtle head aimbot approach) ----
        log('--- Hitbox ---');
        var hitboxCls = cls('Hitbox') || cls('HitboxController') || cls('HitboxSystem') ||
                        cls('PlayerHitbox') || cls('DamageHitbox');
        if (hitboxCls) {
            log('Found: ' + hitboxCls.name);
            // Look for head hitbox size/scale
            try {
                var hbMethods = hitboxCls.methods;
                for (var hb = 0; hb < hbMethods.length; hb++) {
                    var hbName = hbMethods[hb].name.toLowerCase();
                    if (hbName.indexOf('head') !== -1 || hbName.indexOf('size') !== -1 ||
                        hbName.indexOf('radius') !== -1 || hbName.indexOf('scale') !== -1) {
                        log('  hitbox method: ' + hbMethods[hb].name + ' (pc=' + hbMethods[hb].parameterCount + ')');
                    }
                }
            } catch(e) {}
        }

        // ---- ALL SKINS / COSMETICS ----
        log('--- Skins ---');
        var skinClasses = ['SkinManager', 'CosmeticManager', 'ShopManager', 'StoreManager',
                           'InventoryManager', 'ItemManager', 'PlayerInventory', 'Loadout',
                           'LoadoutManager', 'UnlockManager', 'WeaponSkin', 'SkinData',
                           'CosmeticData', 'ItemData', 'ShopItem', 'StoreItem', 'PurchaseManager'];
        for (var ski = 0; ski < skinClasses.length; ski++) {
            var skinCls = cls(skinClasses[ski]);
            if (!skinCls) continue;
            log('Found: ' + skinClasses[ski]);

            // Hook ownership checks
            var ownNames = ['IsOwned', 'isOwned', 'IsUnlocked', 'isUnlocked', 'HasItem',
                           'hasItem', 'IsPurchased', 'isPurchased', 'Owned', 'Unlocked',
                           'CanEquip', 'canEquip', 'Available', 'isAvailable'];
            for (var oi = 0; oi < ownNames.length; oi++) {
                hookPropReturn(skinCls, ownNames[oi], true, 'unlocked: ' + ownNames[oi]);
                // Also try as regular method with 0 and 1 params
                hookReturn(skinCls, ownNames[oi], 0, true, 'unlocked: ' + ownNames[oi] + '()');
                hookReturn(skinCls, ownNames[oi], 1, true, 'unlocked: ' + ownNames[oi] + '(1)');
            }

            // Hook price to 0
            hookPropReturn(skinCls, 'Price', 0, 'free price');
            hookPropReturn(skinCls, 'price', 0, 'free price');
            hookPropReturn(skinCls, 'Cost', 0, 'free cost');
            hookPropReturn(skinCls, 'cost', 0, 'free cost');
        }

        // NullPoint.Store.Tag (found in metadata)
        var storeTag = cls('NullPoint.Store.Tag') || cls('Tag');
        if (storeTag) {
            log('Found: NullPoint.Store.Tag');
            hookPropReturn(storeTag, 'Owned', true, 'tag owned');
            hookPropReturn(storeTag, 'Unlocked', true, 'tag unlocked');
        }

        // ---- AUTH / ONLINE ----
        log('--- Online ---');
        var authClasses = ['NullPoint.Account.Outer', 'NullPoint.Account.Reply',
                           'AuthManager', 'LoginManager', 'SessionManager',
                           'OculusAuth', 'PlatformAuth'];
        for (var ai = 0; ai < authClasses.length; ai++) {
            var authCls = cls(authClasses[ai]);
            if (!authCls) continue;
            log('Found: ' + authClasses[ai]);
            // Don't break auth, just log what's there
            try {
                var authMethods = authCls.methods;
                for (var ami = 0; ami < authMethods.length; ami++) {
                    log('  method: ' + authMethods[ami].name + ' (pc=' + authMethods[ami].parameterCount + ')');
                }
            } catch(e) {}
        }

        // ---- DISCOVERY: scan for all game classes ----
        log('--- Scanning game classes ---');
        try {
            var classes = img.classes;
            for (var ci = 0; ci < classes.length; ci++) {
                var cname = classes[ci].name;
                // Log game-specific classes (not Unity/System internals)
                if (cname && cname.length > 2 && cname.length < 60) {
                    var lower = cname.toLowerCase();
                    if (lower.indexOf('ammo') !== -1 || lower.indexOf('weapon') !== -1 ||
                        lower.indexOf('gun') !== -1 || lower.indexOf('shoot') !== -1 ||
                        lower.indexOf('aim') !== -1 || lower.indexOf('damage') !== -1 ||
                        lower.indexOf('health') !== -1 || lower.indexOf('skin') !== -1 ||
                        lower.indexOf('cosmetic') !== -1 || lower.indexOf('shop') !== -1 ||
                        lower.indexOf('store') !== -1 || lower.indexOf('unlock') !== -1 ||
                        lower.indexOf('inventory') !== -1 || lower.indexOf('loadout') !== -1 ||
                        lower.indexOf('player') !== -1 || lower.indexOf('team') !== -1 ||
                        lower.indexOf('enemy') !== -1 || lower.indexOf('hitbox') !== -1 ||
                        lower.indexOf('recoil') !== -1 || lower.indexOf('spread') !== -1 ||
                        lower.indexOf('lobby') !== -1 || lower.indexOf('match') !== -1 ||
                        lower.indexOf('score') !== -1 || lower.indexOf('kill') !== -1 ||
                        lower.indexOf('armor') !== -1 || lower.indexOf('shield') !== -1 ||
                        lower.indexOf('grenade') !== -1 || lower.indexOf('projectile') !== -1 ||
                        lower.indexOf('bullet') !== -1 || lower.indexOf('fire') !== -1 ||
                        lower.indexOf('reload') !== -1 || lower.indexOf('pickup') !== -1 ||
                        lower.indexOf('loot') !== -1 || lower.indexOf('equip') !== -1 ||
                        lower.indexOf('currency') !== -1 || lower.indexOf('coin') !== -1 ||
                        lower.indexOf('purchase') !== -1 || lower.indexOf('auth') !== -1 ||
                        lower.indexOf('nullpoint') !== -1) {
                        // Print class name and method count
                        try {
                            var mc = classes[ci].methods.length;
                            log('  CLASS: ' + cname + ' (' + mc + ' methods)');
                            // Also print method names for small classes
                            if (mc <= 30) {
                                var ms = classes[ci].methods;
                                for (var mi2 = 0; mi2 < ms.length; mi2++) {
                                    log('    -> ' + ms[mi2].name + '(' + ms[mi2].parameterCount + ')');
                                }
                            }
                        } catch(e2) {
                            log('  CLASS: ' + cname);
                        }
                    }
                }
            }
        } catch(e) {
            log('class scan error: ' + e);
        }

        log('=== DONE: ' + hookCount + ' hooks installed ===');
    });
}

// Direct native hooks as fallback if Il2Cpp bridge unavailable
function tryDirectHooks() {
    log('Direct hooks not implemented for Null Point (needs Il2Cpp bridge)');
}

// Start
waitForIl2Cpp(function() {
    log('Il2Cpp bridge found');
    installHooks();
});

})();
