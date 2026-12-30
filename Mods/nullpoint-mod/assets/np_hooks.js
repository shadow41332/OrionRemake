/*
 * Null Point - Root Mod Hooks (v4 - attach-only, no replace)
 * Null Meridian Interactive
 *
 * Uses Interceptor.attach exclusively (safer than replace).
 * All return values modified via onLeave + retval.replace().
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
            log(name + ' loaded');
            cb(mod);
        } else if (attempts >= 300) {
            clearInterval(timer);
            log('ERROR: ' + name + ' timeout');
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
        'il2cpp_class_get_method_from_name': ['pointer', ['pointer', 'pointer', 'int']],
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
    if (m && !m.isNull()) return m;
    return null;
}

function getImpl(methodInfo) {
    var p = methodInfo.readPointer();
    if (p.isNull()) return null;
    return p;
}

// Safe hook: attach only, modify return value
function hookRetVal(api, klass, methodName, paramCount, newVal, label) {
    var m = getMethod(api, klass, methodName, paramCount);
    if (!m) { log('  miss: ' + label); return false; }
    var impl = getImpl(m);
    if (!impl) { log('  null: ' + label); return false; }
    try {
        Interceptor.attach(impl, {
            onLeave: function(retval) {
                retval.replace(ptr(newVal));
            }
        });
        hookCount++;
        log('  HOOK: ' + label);
        return true;
    } catch(e) {
        log('  fail: ' + label + ' ' + e.message);
        return false;
    }
}

// Safe hook: attach onEnter to modify fields
function hookOnEnter(api, klass, methodName, paramCount, fn, label) {
    var m = getMethod(api, klass, methodName, paramCount);
    if (!m) { log('  miss: ' + label); return false; }
    var impl = getImpl(m);
    if (!impl) { log('  null: ' + label); return false; }
    try {
        Interceptor.attach(impl, { onEnter: fn });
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

        var cWeapon = findClass(api, img, 'NullPoint', 'Weapon');
        var cHitbox = findClass(api, img, 'NullPoint', 'Hitbox');
        var cMatch = findClass(api, img, 'NullPoint', 'Match');
        var cSkin = findClass(api, img, 'NullPoint', 'Skin');
        var cSkins = findClass(api, img, 'NullPoint', 'Skins');
        var cShop = findClass(api, img, 'NullPoint', 'Shop');
        var cAccount = findClass(api, img, 'NullPoint', 'Account');
        var cPlayerRig = findClass(api, img, 'NullPoint', 'PlayerRig');

        log('Weapon=' + !!cWeapon + ' Hitbox=' + !!cHitbox + ' Match=' + !!cMatch +
            ' Skin=' + !!cSkin + ' Skins=' + !!cSkins + ' Shop=' + !!cShop +
            ' Account=' + !!cAccount + ' PlayerRig=' + !!cPlayerRig);

        // ============================================================
        // INFINITE AMMO + NO RECOIL/SPREAD + HEADSHOT BOOST
        // ============================================================
        log('--- Weapon ---');
        if (cWeapon) {
            // TryFire: before each shot, set ammo=999 and modify def
            hookOnEnter(api, cWeapon, 'TryFire', 4, function(args) {
                try {
                    var self = args[0];
                    // ammo at 0x38, reloadLeft at 0x3c
                    self.add(0x38).writeS32(999);
                    self.add(0x3c).writeFloat(0);
                    // def at 0x20 -> WeaponDef fields
                    var def = self.add(0x20).readPointer();
                    if (!def.isNull()) {
                        def.add(0x30).writeFloat(0);     // spread
                        def.add(0x40).writeFloat(0);     // kick
                        def.add(0x44).writeFloat(0);     // recoil
                        def.add(0x3c).writeFloat(50.0);  // headMult
                        def.add(0x4c).writeS32(999);     // mag
                    }
                } catch(e) {}
            }, 'TryFire -> inf ammo + no recoil + headMult');

            // get_Reloading -> false
            hookRetVal(api, cWeapon, 'get_Reloading', 0, 0, 'get_Reloading -> false');
        }

        // ============================================================
        // HITBOX: every hit = headshot
        // ============================================================
        log('--- Hitbox ---');
        if (cHitbox) {
            hookOnEnter(api, cHitbox, 'Add', 3, function(args) {
                try {
                    var self = args[0];
                    // head at 0x28 (byte/bool)
                    self.add(0x28).writeU8(1);
                } catch(e) {}
            }, 'Hitbox.Add -> head=true');
        }

        // ============================================================
        // DAMAGE
        // ============================================================
        log('--- Match ---');
        if (cMatch) {
            hookRetVal(api, cMatch, 'get_DamageAllowed', 0, 1, 'DamageAllowed -> true');
        }

        // ============================================================
        // SKINS: own everything
        // ============================================================
        log('--- Skins ---');
        if (cSkin) {
            hookRetVal(api, cSkin, 'get_Mine', 0, 1, 'Skin.Mine -> true');
            hookRetVal(api, cSkin, 'get_Price', 0, 0, 'Skin.Price -> 0');
            hookRetVal(api, cSkin, 'get_Sold', 0, 1, 'Skin.Sold -> true');
        }
        if (cSkins) {
            hookRetVal(api, cSkins, 'Has', 2, 1, 'Skins.Has -> true');
            hookRetVal(api, cSkins, 'Owned', 2, 1, 'Skins.Owned -> true');
            hookRetVal(api, cSkins, 'Can', 1, 1, 'Skins.Can -> true');
            hookRetVal(api, cSkins, 'get_Purse', 0, 999999, 'Skins.Purse -> 999999');
            hookRetVal(api, cSkins, 'get_Endless', 0, 1, 'Skins.Endless -> true');
        }

        // ============================================================
        // SHOP: everything unlocked + rich
        // ============================================================
        log('--- Shop ---');
        if (cShop) {
            hookRetVal(api, cShop, 'get_Points', 0, 999999, 'Shop.Points -> 999999');
            hookRetVal(api, cShop, 'Can', 1, 1, 'Shop.Can -> true');
        }
        if (cAccount) {
            hookRetVal(api, cAccount, 'get_Purse', 0, 999999, 'Account.Purse -> 999999');
        }

        // ============================================================
        // SPEED: boost field on every Boosting call
        // ============================================================
        log('--- Speed ---');
        if (cPlayerRig) {
            hookOnEnter(api, cPlayerRig, 'Boosting', 0, function(args) {
                try {
                    var self = args[0];
                    // boost at 0xa4 (float)
                    self.add(0xa4).writeFloat(999.0);
                } catch(e) {}
            }, 'Boosting -> inf boost');

            // Fly: try to boost velocity
            hookOnEnter(api, cPlayerRig, 'Fly', 2, function(args) {
                try {
                    var self = args[0];
                    self.add(0xa4).writeFloat(999.0);
                } catch(e) {}
            }, 'Fly -> boost refill');
        }

        log('');
        log('=== DONE: ' + hookCount + ' hooks ===');

    }, 4000);
}

log('Waiting for libil2cpp.so...');
waitForModule('libil2cpp.so', function() { main(); });

})();
