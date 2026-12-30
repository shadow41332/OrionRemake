/*
 * Null Point - Root Mod Hooks (v5 - minimal, crash-safe)
 * Null Meridian Interactive
 *
 * Stripped to core hooks only. Each hook is isolated with try/catch.
 * Features added incrementally to find crash source.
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
        else if (n >= 300) { clearInterval(t); log('timeout: ' + name); }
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
        if (rs(api.il2cpp_class_get_name(k)) === name && rs(api.il2cpp_class_get_namespace(k)) === ns)
            return k;
    }
    return null;
}

function getM(klass, name, pc) {
    var s = Memory.allocUtf8String(name);
    var m = api.il2cpp_class_get_method_from_name(klass, s, pc);
    if (m && !m.isNull()) return m.readPointer();
    return null;
}

function safe_attach(impl, cbs, label) {
    if (!impl || impl.isNull()) { log('  skip: ' + label); return; }
    try {
        Interceptor.attach(impl, cbs);
        hooks++;
        log('  OK: ' + label);
    } catch(e) {
        log('  err: ' + label + ' ' + e.message);
    }
}

// ============================================================

function main() {
    initApi();
    log('API ready');

    setTimeout(function() {
        try {
            var img = getImg();
            if (!img) { log('no Assembly-CSharp'); return; }

            // Find classes
            var Weapon = findCls(img, 'NullPoint', 'Weapon');
            var Hitbox = findCls(img, 'NullPoint', 'Hitbox');
            var Match = findCls(img, 'NullPoint', 'Match');
            var Skin = findCls(img, 'NullPoint', 'Skin');
            var Skins = findCls(img, 'NullPoint', 'Skins');
            var Shop = findCls(img, 'NullPoint', 'Shop');
            var Account = findCls(img, 'NullPoint', 'Account');
            var PlayerRig = findCls(img, 'NullPoint', 'PlayerRig');

            log('found: W=' + !!Weapon + ' H=' + !!Hitbox + ' M=' + !!Match +
                ' Sk=' + !!Skin + ' Ss=' + !!Skins + ' Sh=' + !!Shop +
                ' Ac=' + !!Account + ' PR=' + !!PlayerRig);

            // ---- WEAPON: inf ammo + subtle accuracy ----
            if (Weapon) {
                var tryFire = getM(Weapon, 'TryFire', 4);
                safe_attach(tryFire, {
                    onEnter: function(args) {
                        try {
                            var w = args[0];
                            if (w.isNull()) return;
                            // ammo @0x38 (int32)
                            w.add(0x38).writeS32(999);
                            // reloadLeft @0x3c (float) = 0
                            w.add(0x3c).writeFloat(0.0);
                            // WeaponDef @0x20
                            var d = w.add(0x20).readPointer();
                            if (!d.isNull()) {
                                // subtle: small spread, not zero (less blatant)
                                d.add(0x30).writeFloat(0.3);   // spread (normal ~2-4)
                                d.add(0x40).writeFloat(0.0);   // kick = 0
                                d.add(0x44).writeFloat(0.0);   // recoil = 0
                                // headMult: keep it reasonable (normal ~1.5)
                                d.add(0x3c).writeFloat(2.5);   // subtle boost
                            }
                        } catch(e) {}
                    }
                }, 'TryFire (ammo+accuracy)');
            }

            // ---- HITBOX: headshot ----
            if (Hitbox) {
                var hitAdd = getM(Hitbox, 'Add', 3);
                safe_attach(hitAdd, {
                    onEnter: function(args) {
                        try {
                            var h = args[0];
                            if (!h.isNull()) h.add(0x28).writeU8(1); // head=true
                        } catch(e) {}
                    }
                }, 'Hitbox.Add (headshot)');
            }

            // ---- MATCH ----
            if (Match) {
                var dmg = getM(Match, 'get_DamageAllowed', 0);
                safe_attach(dmg, {
                    onLeave: function(ret) { try { ret.replace(ptr(1)); } catch(e) {} }
                }, 'DamageAllowed');
            }

            // ---- SKINS ----
            if (Skin) {
                var mine = getM(Skin, 'get_Mine', 0);
                safe_attach(mine, {
                    onLeave: function(ret) { try { ret.replace(ptr(1)); } catch(e) {} }
                }, 'Skin.Mine=true');

                var price = getM(Skin, 'get_Price', 0);
                safe_attach(price, {
                    onLeave: function(ret) { try { ret.replace(ptr(0)); } catch(e) {} }
                }, 'Skin.Price=0');
            }

            if (Skins) {
                var has = getM(Skins, 'Has', 2);
                safe_attach(has, {
                    onLeave: function(ret) { try { ret.replace(ptr(1)); } catch(e) {} }
                }, 'Skins.Has=true');

                var owned = getM(Skins, 'Owned', 2);
                safe_attach(owned, {
                    onLeave: function(ret) { try { ret.replace(ptr(1)); } catch(e) {} }
                }, 'Skins.Owned=true');

                var canS = getM(Skins, 'Can', 1);
                safe_attach(canS, {
                    onLeave: function(ret) { try { ret.replace(ptr(1)); } catch(e) {} }
                }, 'Skins.Can=true');

                var purse = getM(Skins, 'get_Purse', 0);
                safe_attach(purse, {
                    onLeave: function(ret) { try { ret.replace(ptr(99999)); } catch(e) {} }
                }, 'Skins.Purse');

                var endless = getM(Skins, 'get_Endless', 0);
                safe_attach(endless, {
                    onLeave: function(ret) { try { ret.replace(ptr(1)); } catch(e) {} }
                }, 'Skins.Endless');
            }

            // ---- SHOP ----
            if (Shop) {
                var pts = getM(Shop, 'get_Points', 0);
                safe_attach(pts, {
                    onLeave: function(ret) { try { ret.replace(ptr(99999)); } catch(e) {} }
                }, 'Shop.Points');

                var canB = getM(Shop, 'Can', 1);
                safe_attach(canB, {
                    onLeave: function(ret) { try { ret.replace(ptr(1)); } catch(e) {} }
                }, 'Shop.Can');
            }

            // ---- ACCOUNT ----
            if (Account) {
                var accP = getM(Account, 'get_Purse', 0);
                safe_attach(accP, {
                    onLeave: function(ret) { try { ret.replace(ptr(99999)); } catch(e) {} }
                }, 'Account.Purse');
            }

            // ---- SPEED ----
            if (PlayerRig) {
                var boost = getM(PlayerRig, 'Boosting', 0);
                safe_attach(boost, {
                    onEnter: function(args) {
                        try {
                            var p = args[0];
                            if (!p.isNull()) p.add(0xa4).writeFloat(999.0);
                        } catch(e) {}
                    }
                }, 'Boosting (inf boost)');
            }

            log('=== ' + hooks + ' hooks ===');
        } catch(e) {
            log('FATAL: ' + e.message);
            log(e.stack);
        }

    }, 5000); // extra wait for init
}

log('wait il2cpp...');
waitForModule('libil2cpp.so', function(m) {
    log('il2cpp loaded');
    main();
});

})();
