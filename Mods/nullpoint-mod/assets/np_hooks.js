/*
 * Null Point - Root Mod Hooks (v6 - safe getters only)
 * Null Meridian Interactive
 *
 * Only retval.replace on getters (proven safe in v2).
 * NO field memory writes (TryFire/Hitbox writes caused crashes).
 * Skins: give currency so you can buy everything (not force-own).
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

function getImg() {
    var dom = api.il2cpp_domain_get();
    if (dom.isNull()) return null;
    var sp = Memory.alloc(4);
    var asms = api.il2cpp_domain_get_assemblies(dom, sp);
    var c = sp.readU32();
    for (var i = 0; i < c; i++) {
        var a = asms.add(i * Process.pointerSize).readPointer();
        if (a.isNull()) continue;
        var im = api.il2cpp_assembly_get_image(a);
        if (im.isNull()) continue;
        if (rs(api.il2cpp_image_get_name(im)).indexOf('Assembly-CSharp') !== -1) return im;
    }
    return null;
}

function findCls(img, ns, name) {
    var c = api.il2cpp_image_get_class_count(img);
    for (var i = 0; i < c; i++) {
        var k = api.il2cpp_image_get_class(img, i);
        if (k.isNull()) continue;
        if (rs(api.il2cpp_class_get_name(k)) === name &&
            rs(api.il2cpp_class_get_namespace(k)) === ns) return k;
    }
    return null;
}

function getImpl(klass, name, pc) {
    var s = Memory.allocUtf8String(name);
    var m = api.il2cpp_class_get_method_from_name(klass, s, pc);
    if (m && !m.isNull()) {
        var p = m.readPointer();
        if (p && !p.isNull()) return p;
    }
    return null;
}

// Only safe pattern: attach + onLeave + retval.replace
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

function main() {
    initApi();

    var img = getImg();
    if (!img) { log('no Assembly-CSharp'); return; }
    log('Assembly-CSharp found');

    var Weapon = findCls(img, 'NullPoint', 'Weapon');
    var Match = findCls(img, 'NullPoint', 'Match');
    var Skin = findCls(img, 'NullPoint', 'Skin');
    var Skins = findCls(img, 'NullPoint', 'Skins');
    var Shop = findCls(img, 'NullPoint', 'Shop');
    var Account = findCls(img, 'NullPoint', 'Account');

    // --- PROVEN SAFE (worked in v2) ---
    log('--- Weapon ---');
    if (Weapon) {
        hookRet(Weapon, 'get_Reloading', 0, 0, 'Reloading=false');
    }

    log('--- Match ---');
    if (Match) {
        hookRet(Match, 'get_DamageAllowed', 0, 1, 'DamageAllowed=true');
    }

    // --- SKINS: free prices + big currency ---
    log('--- Skins ---');
    if (Skin) {
        hookRet(Skin, 'get_Price', 0, 0, 'Skin.Price=0');
        hookRet(Skin, 'get_Sold', 0, 1, 'Skin.Sold=true');
    }

    if (Skins) {
        hookRet(Skins, 'get_Purse', 0, 99999, 'Skins.Purse=99999');
        hookRet(Skins, 'get_Endless', 0, 1, 'Skins.Endless=true');
        hookRet(Skins, 'Can', 1, 1, 'Skins.Can=true');
    }

    // --- SHOP: big points ---
    log('--- Shop ---');
    if (Shop) {
        hookRet(Shop, 'get_Points', 0, 99999, 'Shop.Points=99999');
        hookRet(Shop, 'Can', 1, 1, 'Shop.Can=true');
    }

    // --- ACCOUNT: big purse ---
    log('--- Account ---');
    if (Account) {
        hookRet(Account, 'get_Purse', 0, 99999, 'Account.Purse=99999');
    }

    log('=== ' + hooks + ' hooks (safe getters only) ===');
    log('If game loads: ammo/aimbot/speed need field writes.');
    log('Report back what works and what does not.');
}

log('waiting...');
waitForModule('libil2cpp.so', function() {
    log('il2cpp loaded');
    main();
});

})();
