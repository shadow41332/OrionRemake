/*
 * Null Point - Root Mod Hooks (v3 - Targeted)
 * Null Meridian Interactive
 *
 * Direct IL2CPP API hooks using actual discovered class/method names.
 * Features: inf ammo, no recoil/spread, headshot boost, all skins, fast fly
 */

'use strict';

(function() {

var TAG = '[np]';
var hookCount = 0;

function log(msg) { console.log(TAG + ' ' + msg); }

function waitForModule(name, cb) {
    var attempts = 0;
    var timer = setInterval(function() {
        attempts++;
        var mod = Process.findModuleByName(name);
        if (mod) {
            clearInterval(timer);
            log(name + ' loaded (' + mod.size + ' bytes)');
            cb(mod);
        } else if (attempts >= 300) {
            clearInterval(timer);
            log('ERROR: ' + name + ' not found');
        }
    }, 200);
}

function resolveApi() {
    var api = {};
    var funcs = {
        'il2cpp_domain_get': ['pointer', []],
        'il2cpp_domain_get_assemblies': ['pointer', ['pointer', 'pointer']],
        'il2cpp_assembly_get_image': ['pointer', ['pointer']],
        'il2cpp_image_get_name': ['pointer', ['pointer']],
        'il2cpp_image_get_class_count': ['uint32', ['pointer']],
        'il2cpp_image_get_class': ['pointer', ['pointer', 'uint32']],
        'il2cpp_class_get_name': ['pointer', ['pointer']],
        'il2cpp_class_get_namespace': ['pointer', ['pointer']],
        'il2cpp_class_get_methods': ['pointer', ['pointer', 'pointer']],
        'il2cpp_class_get_method_from_name': ['pointer', ['pointer', 'pointer', 'int']],
        'il2cpp_method_get_name': ['pointer', ['pointer']],
        'il2cpp_method_get_param_count': ['uint32', ['pointer']],
        'il2cpp_class_get_fields': ['pointer', ['pointer', 'pointer']],
        'il2cpp_field_get_name': ['pointer', ['pointer']],
        'il2cpp_field_get_offset': ['int32', ['pointer']],
        'il2cpp_field_static_get_value': ['void', ['pointer', 'pointer']],
        'il2cpp_field_static_set_value': ['void', ['pointer', 'pointer']],
    };
    var ok = 0;
    for (var n in funcs) {
        var a = Module.findExportByName('libil2cpp.so', n);
        if (a) { api[n] = new NativeFunction(a, funcs[n][0], funcs[n][1]); ok++; }
    }
    log('API: ' + ok + '/' + Object.keys(funcs).length);
    return api;
}

function readStr(p) {
    if (p.isNull()) return '';
    try { return p.readUtf8String(); } catch(e) { return ''; }
}

function getImage(api) {
    var dom = api.il2cpp_domain_get();
    var szP = Memory.alloc(4);
    var asms = api.il2cpp_domain_get_assemblies(dom, szP);
    var cnt = szP.readU32();
    for (var i = 0; i < cnt; i++) {
        var asm = asms.add(i * Process.pointerSize).readPointer();
        if (asm.isNull()) continue;
        var img = api.il2cpp_assembly_get_image(asm);
        if (img.isNull()) continue;
        var nm = readStr(api.il2cpp_image_get_name(img));
        if (nm === 'Assembly-CSharp.dll' || nm === 'Assembly-CSharp') return img;
    }
    return null;
}

function findClass(api, image, namespace, name) {
    var cnt = api.il2cpp_image_get_class_count(image);
    for (var i = 0; i < cnt; i++) {
        var k = api.il2cpp_image_get_class(image, i);
        if (k.isNull()) continue;
        var cn = readStr(api.il2cpp_class_get_name(k));
        var ns = readStr(api.il2cpp_class_get_namespace(k));
        if (cn === name && ns === namespace) return k;
    }
    return null;
}

function getMethod(api, klass, name, paramCount) {
    var nameStr = Memory.allocUtf8String(name);
    var m = api.il2cpp_class_get_method_from_name(klass, nameStr, paramCount);
    if (!m.isNull()) return m;
    return null;
}

function getMethodImpl(methodInfo) {
    return methodInfo.readPointer();
}

function findField(api, klass, name) {
    var iter = Memory.alloc(Process.pointerSize);
    iter.writePointer(ptr(0));
    while (true) {
        var f = api.il2cpp_class_get_fields(klass, iter);
        if (f.isNull()) break;
        var fn = readStr(api.il2cpp_field_get_name(f));
        if (fn === name) return f;
    }
    return null;
}

function findStaticField(api, klass, name) {
    var f = findField(api, klass, name);
    if (!f) return null;
    var off = api.il2cpp_field_get_offset(f);
    if (off === 0) return f;
    return null;
}

function hookReplace(methodInfo, retType, argTypes, fn, label) {
    var impl = getMethodImpl(methodInfo);
    if (impl.isNull()) { log('  skip (null): ' + label); return false; }
    try {
        Interceptor.replace(impl, new NativeCallback(fn, retType, argTypes));
        hookCount++;
        log('  HOOK: ' + label);
        return true;
    } catch(e) {
        log('  fail: ' + label + ' ' + e.message);
        return false;
    }
}

function hookAttach(methodInfo, callbacks, label) {
    var impl = getMethodImpl(methodInfo);
    if (impl.isNull()) { log('  skip (null): ' + label); return false; }
    try {
        Interceptor.attach(impl, callbacks);
        hookCount++;
        log('  HOOK: ' + label);
        return true;
    } catch(e) {
        log('  fail: ' + label + ' ' + e.message);
        return false;
    }
}

// ============================================================

function main() {
    var api = resolveApi();
    if (!api.il2cpp_domain_get) { log('ERROR: no API'); return; }

    setTimeout(function() {
        var img = getImage(api);
        if (!img) { log('ERROR: no Assembly-CSharp'); return; }
        log('Assembly-CSharp found');

        // Resolve classes
        var cWeapon = findClass(api, img, 'NullPoint', 'Weapon');
        var cWeaponDef = findClass(api, img, 'NullPoint', 'WeaponDef');
        var cHitbox = findClass(api, img, 'NullPoint', 'Hitbox');
        var cPlayerRig = findClass(api, img, 'NullPoint', 'PlayerRig');
        var cMatch = findClass(api, img, 'NullPoint', 'Match');
        var cSkin = findClass(api, img, 'NullPoint', 'Skin');
        var cSkins = findClass(api, img, 'NullPoint', 'Skins');
        var cShop = findClass(api, img, 'NullPoint', 'Shop');
        var cStore = findClass(api, img, 'NullPoint', 'Store');
        var cAccount = findClass(api, img, 'NullPoint', 'Account');

        log('Classes: Weapon=' + !!cWeapon + ' WeaponDef=' + !!cWeaponDef +
            ' Hitbox=' + !!cHitbox + ' PlayerRig=' + !!cPlayerRig +
            ' Match=' + !!cMatch + ' Skin=' + !!cSkin + ' Skins=' + !!cSkins +
            ' Shop=' + !!cShop + ' Store=' + !!cStore + ' Account=' + !!cAccount);

        // ============================================================
        // INFINITE AMMO + NO RECOIL + NO SPREAD + HEADSHOT BOOST
        // ============================================================
        log('--- Weapon ---');
        if (cWeapon) {
            // Hook TryFire: after each shot, restore ammo and zero recoil fields on def
            var mTryFire = getMethod(api, cWeapon, 'TryFire', 4);
            if (mTryFire) {
                hookAttach(mTryFire, {
                    onEnter: function(args) {
                        var self = args[0];
                        // ammo field at 0x38 (int32)
                        self.add(0x38).writeS32(999);
                        // reloadLeft field at 0x3c (float) = 0
                        self.add(0x3c).writeFloat(0);
                        // Modify WeaponDef fields via def pointer at 0x20
                        var def = self.add(0x20).readPointer();
                        if (!def.isNull()) {
                            def.add(0x30).writeFloat(0);     // spread = 0
                            def.add(0x40).writeFloat(0);     // kick = 0
                            def.add(0x44).writeFloat(0);     // recoil = 0
                            def.add(0x3c).writeFloat(100.0); // headMult = 100x
                            def.add(0x4c).writeS32(999);     // mag = 999
                        }
                    }
                }, 'TryFire -> inf ammo + no recoil + headMult 100x');
            }

            // Kick() -> noop (prevents visual kick)
            var mKick = getMethod(api, cWeapon, 'Kick', 0);
            if (mKick) {
                hookReplace(mKick, 'void', ['pointer', 'pointer'],
                    function() {}, 'Kick -> noop');
            }

            // Reload() -> noop (never need to reload)
            var mReload = getMethod(api, cWeapon, 'Reload', 0);
            if (mReload) {
                hookReplace(mReload, 'void', ['pointer', 'pointer'],
                    function() {}, 'Reload -> noop');
            }

            // get_Reloading -> false
            var mReloading = getMethod(api, cWeapon, 'get_Reloading', 0);
            if (mReloading) {
                hookReplace(mReloading, 'int', ['pointer', 'pointer'],
                    function() { return 0; }, 'get_Reloading -> false');
            }

            // get_AimPoint -> hook to log (diagnostic)
            var mAimPoint = getMethod(api, cWeapon, 'get_AimPoint', 0);
            if (mAimPoint) {
                log('  found: get_AimPoint');
            }
        }

        // ============================================================
        // HITBOX: force every hit to be a headshot
        // ============================================================
        log('--- Hitbox ---');
        if (cHitbox) {
            // Hook Add(3): when a hit registers, set head=true on the hitbox
            var mAdd = getMethod(api, cHitbox, 'Add', 3);
            if (mAdd) {
                hookAttach(mAdd, {
                    onEnter: function(args) {
                        var self = args[0];
                        // head field at 0x28 (bool/byte)
                        self.add(0x28).writeU8(1);
                    }
                }, 'Hitbox.Add -> force head=true (every hit is headshot)');
            }
        }

        // ============================================================
        // MATCH: damage always allowed
        // ============================================================
        log('--- Match ---');
        if (cMatch) {
            var mDmg = getMethod(api, cMatch, 'get_DamageAllowed', 0);
            if (mDmg) {
                hookReplace(mDmg, 'int', ['pointer', 'pointer'],
                    function() { return 1; }, 'get_DamageAllowed -> true');
            }
        }

        // ============================================================
        // ALL SKINS UNLOCKED
        // ============================================================
        log('--- Skins ---');
        if (cSkin) {
            // get_Mine -> true (you own every skin)
            var mMine = getMethod(api, cSkin, 'get_Mine', 0);
            if (mMine) {
                hookReplace(mMine, 'int', ['pointer', 'pointer'],
                    function() { return 1; }, 'Skin.get_Mine -> true (own all)');
            }
            // get_Price -> 0
            var mPrice = getMethod(api, cSkin, 'get_Price', 0);
            if (mPrice) {
                hookReplace(mPrice, 'int', ['pointer', 'pointer'],
                    function() { return 0; }, 'Skin.get_Price -> 0');
            }
            // get_Sold -> true (available in shop)
            var mSold = getMethod(api, cSkin, 'get_Sold', 0);
            if (mSold) {
                hookReplace(mSold, 'int', ['pointer', 'pointer'],
                    function() { return 1; }, 'Skin.get_Sold -> true');
            }
        }

        if (cSkins) {
            // Has(2) -> true
            var mHas = getMethod(api, cSkins, 'Has', 2);
            if (mHas) {
                hookReplace(mHas, 'int', ['pointer', 'pointer', 'pointer', 'pointer'],
                    function() { return 1; }, 'Skins.Has -> true');
            }
            // Owned(2) -> true
            var mOwned = getMethod(api, cSkins, 'Owned', 2);
            if (mOwned) {
                hookReplace(mOwned, 'int', ['pointer', 'pointer', 'pointer', 'pointer'],
                    function() { return 1; }, 'Skins.Owned -> true');
            }
            // Can(1) -> true (can afford)
            var mCan = getMethod(api, cSkins, 'Can', 1);
            if (mCan) {
                hookReplace(mCan, 'int', ['pointer', 'pointer', 'pointer'],
                    function() { return 1; }, 'Skins.Can -> true');
            }
            // get_Purse -> 999999 (currency)
            var mPurse = getMethod(api, cSkins, 'get_Purse', 0);
            if (mPurse) {
                hookReplace(mPurse, 'int', ['pointer', 'pointer'],
                    function() { return 999999; }, 'Skins.get_Purse -> 999999');
            }
            // get_Endless -> true (unlimited)
            var mEndless = getMethod(api, cSkins, 'get_Endless', 0);
            if (mEndless) {
                hookReplace(mEndless, 'int', ['pointer', 'pointer'],
                    function() { return 1; }, 'Skins.get_Endless -> true');
            }
            // Pay(1) -> noop (don't actually deduct)
            var mPay = getMethod(api, cSkins, 'Pay', 1);
            if (mPay) {
                hookReplace(mPay, 'void', ['pointer', 'pointer', 'pointer'],
                    function() {}, 'Skins.Pay -> noop');
            }
            // Buy(1) -> hook to force ownership
            var mBuy = getMethod(api, cSkins, 'Buy', 1);
            if (mBuy) {
                hookAttach(mBuy, {
                    onEnter: function(args) {
                        log('  Skins.Buy called');
                    }
                }, 'Skins.Buy (monitor)');
            }
        }

        // Shop: in-match buy
        log('--- Shop ---');
        if (cShop) {
            // get_Points -> 999999
            var mPoints = getMethod(api, cShop, 'get_Points', 0);
            if (mPoints) {
                hookReplace(mPoints, 'int', ['pointer', 'pointer'],
                    function() { return 999999; }, 'Shop.get_Points -> 999999');
            }
            // Can(1) -> true
            var mShopCan = getMethod(api, cShop, 'Can', 1);
            if (mShopCan) {
                hookReplace(mShopCan, 'int', ['pointer', 'pointer', 'pointer'],
                    function() { return 1; }, 'Shop.Can -> true');
            }
            // Bought(1) -> true (everything already bought)
            var mBought = getMethod(api, cShop, 'Bought', 1);
            if (mBought) {
                hookReplace(mBought, 'int', ['pointer', 'pointer', 'pointer'],
                    function() { return 1; }, 'Shop.Bought -> true');
            }
        }

        // Store (cosmetic store)
        if (cStore) {
            var mStoreBuy = getMethod(api, cStore, 'Buy', 1);
            if (mStoreBuy) {
                hookAttach(mStoreBuy, {
                    onEnter: function(args) {
                        log('  Store.Buy called');
                    }
                }, 'Store.Buy (monitor)');
            }
        }

        // Account currency
        log('--- Account ---');
        if (cAccount) {
            var mAccPurse = getMethod(api, cAccount, 'get_Purse', 0);
            if (mAccPurse) {
                hookReplace(mAccPurse, 'int', ['pointer', 'pointer'],
                    function() { return 999999; }, 'Account.get_Purse -> 999999');
            }
            // Spend(3) -> noop
            var mSpend = getMethod(api, cAccount, 'Spend', 3);
            if (mSpend) {
                hookReplace(mSpend, 'void', ['pointer', 'pointer', 'pointer', 'pointer', 'pointer'],
                    function() {}, 'Account.Spend -> noop');
            }
        }

        // ============================================================
        // FAST FLY: modify static speed fields on PlayerRig
        // ============================================================
        log('--- Speed ---');
        if (cPlayerRig) {
            var speedFields = {
                'MaxSpeed': 50.0,
                'BoostSpeed': 80.0,
                'Cruise': 40.0,
                'Pace': 30.0,
                'Thrust': 60.0,
                'ThrustSpeed': 80.0,
                'MaxBoost': 999.0,
                'FreeBoost': 999.0,
                'BoostRefill': 100.0,
            };

            for (var fname in speedFields) {
                var field = findStaticField(api, cPlayerRig, fname);
                if (field) {
                    var val = speedFields[fname];
                    var buf = Memory.alloc(4);
                    buf.writeFloat(val);
                    api.il2cpp_field_static_set_value(field, buf);
                    hookCount++;
                    log('  SET: PlayerRig.' + fname + ' = ' + val);
                }
            }

            // Also try hooking Fly method to boost velocity
            var mFly = getMethod(api, cPlayerRig, 'Fly', 2);
            if (mFly) {
                log('  found: PlayerRig.Fly(2)');
            }

            // Hook Boosting to always allow boost
            var mBoosting = getMethod(api, cPlayerRig, 'Boosting', 0);
            if (mBoosting) {
                hookAttach(mBoosting, {
                    onEnter: function(args) {
                        var self = args[0];
                        // boost field at 0xa4 (float) = max
                        self.add(0xa4).writeFloat(999.0);
                    }
                }, 'Boosting -> inf boost');
            }
        }

        log('');
        log('=== DONE: ' + hookCount + ' hooks ===');

    }, 3000);
}

log('Waiting for libil2cpp.so...');
waitForModule('libil2cpp.so', function() {
    main();
});

})();
