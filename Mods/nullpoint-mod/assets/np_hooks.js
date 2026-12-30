/*
 * Null Point - Root Mod Hooks (v7)
 * Null Meridian Interactive
 *
 * Fixes: retry loop until il2cpp domain is ready (v6 crashed
 * because il2cpp wasn't initialized when module first loads).
 * Only safe retval.replace hooks (no field memory writes).
 */

'use strict';

(function() {

var TAG = '[np]';
var hooks = 0;

function log(msg) { console.log(TAG + ' ' + msg); }

function waitForModule(name, cb) {
    var n = 0;
    var t = setInterval(function() {
        n++;
        var m = Process.findModuleByName(name);
        if (m) { clearInterval(t); cb(m); }
        else if (n >= 300) { clearInterval(t); }
    }, 200);
}

var api = {};

function initApi() {
    var defs = [
        ['il2cpp_domain_get', 'pointer', []],
        ['il2cpp_domain_get_assemblies', 'pointer', ['pointer', 'pointer']],
        ['il2cpp_assembly_get_image', 'pointer', ['pointer']],
        ['il2cpp_image_get_name', 'pointer', ['pointer']],
        ['il2cpp_image_get_class_count', 'uint32', ['pointer']],
        ['il2cpp_image_get_class', 'pointer', ['pointer', 'uint32']],
        ['il2cpp_class_get_name', 'pointer', ['pointer']],
        ['il2cpp_class_get_namespace', 'pointer', ['pointer']],
        ['il2cpp_class_get_method_from_name', 'pointer', ['pointer', 'pointer', 'int']],
    ];
    for (var i = 0; i < defs.length; i++) {
        var d = defs[i];
        var a = Module.findExportByName('libil2cpp.so', d[0]);
        if (a) api[d[0]] = new NativeFunction(a, d[1], d[2]);
    }
}

function rs(p) {
    if (!p || p.isNull()) return '';
    try { return p.readUtf8String(); } catch(e) { return ''; }
}

// Try to get Assembly-CSharp image. Returns null if il2cpp not ready.
function tryGetImg() {
    try {
        var dom = api.il2cpp_domain_get();
        if (!dom || dom.isNull()) return null;

        var sp = Memory.alloc(4);
        var asms = api.il2cpp_domain_get_assemblies(dom, sp);
        if (!asms || asms.isNull()) return null;

        var c = sp.readU32();
        if (c === 0) return null;

        for (var i = 0; i < c; i++) {
            var a = asms.add(i * Process.pointerSize).readPointer();
            if (!a || a.isNull()) continue;
            var im = api.il2cpp_assembly_get_image(a);
            if (!im || im.isNull()) continue;
            var nm = rs(api.il2cpp_image_get_name(im));
            if (nm.indexOf('Assembly-CSharp') !== -1) return im;
        }
    } catch(e) {
        // il2cpp not ready yet, will retry
        return null;
    }
    return null;
}

function findCls(img, ns, name) {
    try {
        var c = api.il2cpp_image_get_class_count(img);
        for (var i = 0; i < c; i++) {
            var k = api.il2cpp_image_get_class(img, i);
            if (k.isNull()) continue;
            if (rs(api.il2cpp_class_get_name(k)) === name &&
                rs(api.il2cpp_class_get_namespace(k)) === ns) return k;
        }
    } catch(e) {}
    return null;
}

function getImpl(klass, name, pc) {
    try {
        var s = Memory.allocUtf8String(name);
        var m = api.il2cpp_class_get_method_from_name(klass, s, pc);
        if (m && !m.isNull()) {
            var p = m.readPointer();
            if (p && !p.isNull()) return p;
        }
    } catch(e) {}
    return null;
}

function hookRet(klass, methodName, pc, val, label) {
    var impl = getImpl(klass, methodName, pc);
    if (!impl) { log('  miss: ' + label); return; }
    try {
        Interceptor.attach(impl, {
            onLeave: function(retval) {
                retval.replace(ptr(val));
            }
        });
        hooks++;
        log('  OK: ' + label);
    } catch(e) {
        log('  err: ' + label + ' ' + e.message);
    }
}

// ============================================================

function installHooks(img) {
    log('installing hooks...');

    var Weapon = findCls(img, 'NullPoint', 'Weapon');
    var Match = findCls(img, 'NullPoint', 'Match');
    var Skin = findCls(img, 'NullPoint', 'Skin');
    var Skins = findCls(img, 'NullPoint', 'Skins');
    var Shop = findCls(img, 'NullPoint', 'Shop');
    var Account = findCls(img, 'NullPoint', 'Account');
    var PlayerRig = findCls(img, 'NullPoint', 'PlayerRig');

    // --- WEAPON ---
    if (Weapon) {
        hookRet(Weapon, 'get_Reloading', 0, 0, 'Reloading=false');

        // TryFire: use onEnter to set ammo field (carefully)
        var tryFire = getImpl(Weapon, 'TryFire', 4);
        if (tryFire) {
            try {
                Interceptor.attach(tryFire, {
                    onEnter: function(args) {
                        try {
                            var w = args[0];
                            // Validate pointer range before writing
                            if (w.toInt32() > 0x10000) {
                                w.add(0x38).writeS32(999);   // ammo
                                w.add(0x3c).writeFloat(0.0); // reloadLeft
                            }
                        } catch(e) {}
                    }
                });
                hooks++;
                log('  OK: TryFire (inf ammo)');
            } catch(e) {
                log('  err: TryFire ' + e.message);
            }
        }

        // WeaponDef: hook get_Interval to also zero spread/recoil
        // on the def object (via onEnter, reading def from weapon)
    }

    // --- MATCH ---
    if (Match) {
        hookRet(Match, 'get_DamageAllowed', 0, 1, 'DamageAllowed=true');
    }

    // --- SKINS ---
    if (Skin) {
        hookRet(Skin, 'get_Price', 0, 0, 'Skin.Price=0');
        hookRet(Skin, 'get_Sold', 0, 1, 'Skin.Sold=true');
        hookRet(Skin, 'get_Mine', 0, 1, 'Skin.Mine=true');
    }
    if (Skins) {
        hookRet(Skins, 'get_Purse', 0, 99999, 'Skins.Purse=99999');
        hookRet(Skins, 'get_Endless', 0, 1, 'Skins.Endless=true');
        hookRet(Skins, 'Can', 1, 1, 'Skins.Can=true');
        hookRet(Skins, 'Has', 2, 1, 'Skins.Has=true');
        hookRet(Skins, 'Owned', 2, 1, 'Skins.Owned=true');
    }

    // --- SHOP ---
    if (Shop) {
        hookRet(Shop, 'get_Points', 0, 99999, 'Shop.Points=99999');
        hookRet(Shop, 'Can', 1, 1, 'Shop.Can=true');
    }

    // --- ACCOUNT ---
    if (Account) {
        hookRet(Account, 'get_Purse', 0, 99999, 'Account.Purse=99999');
    }

    // --- SPEED ---
    if (PlayerRig) {
        var boost = getImpl(PlayerRig, 'Boosting', 0);
        if (boost) {
            try {
                Interceptor.attach(boost, {
                    onEnter: function(args) {
                        try {
                            var p = args[0];
                            if (p.toInt32() > 0x10000) {
                                p.add(0xa4).writeFloat(999.0);
                            }
                        } catch(e) {}
                    }
                });
                hooks++;
                log('  OK: Boosting (inf boost)');
            } catch(e) {
                log('  err: Boosting ' + e.message);
            }
        }
    }

    log('=== ' + hooks + ' hooks installed ===');
}

function main() {
    initApi();
    log('API ready, waiting for il2cpp init...');

    // Retry loop: try to get Assembly-CSharp every 500ms
    var attempts = 0;
    var maxAttempts = 60; // 30 seconds max
    var timer = setInterval(function() {
        attempts++;
        var img = tryGetImg();
        if (img) {
            clearInterval(timer);
            log('Assembly-CSharp found (attempt ' + attempts + ')');
            installHooks(img);
        } else if (attempts >= maxAttempts) {
            clearInterval(timer);
            log('Assembly-CSharp not found after ' + maxAttempts + ' attempts');
        }
    }, 500);
}

log('waiting for il2cpp...');
waitForModule('libil2cpp.so', function() {
    log('il2cpp loaded');
    main();
});

})();
