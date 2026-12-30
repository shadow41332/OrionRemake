/*
 * Null Point - Root Mod Hooks (v10)
 * Null Meridian Interactive
 *
 * Fixed: retry loop polling il2cpp API during init was breaking
 * the game's startup. Now hooks il2cpp_init directly (fires when
 * il2cpp finishes) with a one-shot delayed fallback. No polling.
 */

'use strict';

(function() {

var TAG = '[np]';
var hooks = 0;
var installed = false;

function log(msg) { console.log(TAG + ' ' + msg); }

var api = {};

function initApi() {
    var names = [
        'il2cpp_domain_get',
        'il2cpp_domain_get_assemblies',
        'il2cpp_assembly_get_image',
        'il2cpp_image_get_name',
        'il2cpp_image_get_class_count',
        'il2cpp_image_get_class',
        'il2cpp_class_get_name',
        'il2cpp_class_get_namespace',
        'il2cpp_class_get_method_from_name',
        'il2cpp_init',
    ];
    var sigs = {
        il2cpp_domain_get:                 ['pointer', []],
        il2cpp_domain_get_assemblies:      ['pointer', ['pointer', 'pointer']],
        il2cpp_assembly_get_image:         ['pointer', ['pointer']],
        il2cpp_image_get_name:             ['pointer', ['pointer']],
        il2cpp_image_get_class_count:      ['uint32',  ['pointer']],
        il2cpp_image_get_class:            ['pointer', ['pointer', 'uint32']],
        il2cpp_class_get_name:             ['pointer', ['pointer']],
        il2cpp_class_get_namespace:        ['pointer', ['pointer']],
        il2cpp_class_get_method_from_name: ['pointer', ['pointer', 'pointer', 'int']],
        il2cpp_init:                       ['pointer', ['pointer']],
    };
    var ok = 0;
    for (var i = 0; i < names.length; i++) {
        var n = names[i];
        var a = Module.findExportByName('libil2cpp.so', n);
        if (a) {
            if (sigs[n]) {
                api[n] = new NativeFunction(a, sigs[n][0], sigs[n][1]);
            } else {
                api[n] = a;
            }
            ok++;
        }
    }
    log('resolved ' + ok + '/10 API');
    return ok;
}

function rs(p) {
    if (!p || p.isNull()) return '';
    try { return p.readUtf8String(); } catch(e) { return ''; }
}

function getImg() {
    var dom = api.il2cpp_domain_get();
    if (!dom || dom.isNull()) { log('domain null'); return null; }

    var sp = Memory.alloc(8);
    var asms = api.il2cpp_domain_get_assemblies(dom, sp);
    if (!asms || asms.isNull()) { log('assemblies null'); return null; }

    var c = sp.readU32();
    log('assemblies: ' + c);
    if (c === 0) return null;

    for (var i = 0; i < c; i++) {
        var a = asms.add(i * Process.pointerSize).readPointer();
        if (!a || a.isNull()) continue;
        var im = api.il2cpp_assembly_get_image(a);
        if (!im || im.isNull()) continue;
        var nm = rs(api.il2cpp_image_get_name(im));
        if (nm.indexOf('Assembly-CSharp') !== -1) return im;
    }
    log('Assembly-CSharp not in list');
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
            onLeave: function(retval) { retval.replace(ptr(val)); }
        });
        hooks++;
        log('  OK: ' + label);
    } catch(e) {
        log('  err: ' + label + ' ' + e.message);
    }
}

function safe(p) {
    if (!p || p.isNull()) return false;
    return p.compare(ptr(0x10000)) > 0;
}

// ============================================================

function go() {
    if (installed) return;
    installed = true;

    log('installing...');
    var img;
    try {
        img = getImg();
    } catch(e) {
        log('getImg error: ' + e.message);
        return;
    }
    if (!img) { log('no image found'); return; }

    var Weapon = findCls(img, 'NullPoint', 'Weapon');
    var Match = findCls(img, 'NullPoint', 'Match');
    var Skin = findCls(img, 'NullPoint', 'Skin');
    var Skins = findCls(img, 'NullPoint', 'Skins');
    var Shop = findCls(img, 'NullPoint', 'Shop');
    var Account = findCls(img, 'NullPoint', 'Account');
    var PlayerRig = findCls(img, 'NullPoint', 'PlayerRig');
    var Hitbox = findCls(img, 'NullPoint', 'Hitbox');

    // --- Weapon/Match ---
    if (Weapon) hookRet(Weapon, 'get_Reloading', 0, 0, 'Reloading=false');
    if (Match) hookRet(Match, 'get_DamageAllowed', 0, 1, 'DamageAllowed=true');

    // --- Skins to locker (safe after il2cpp_init) ---
    if (Skin) {
        hookRet(Skin, 'get_Price', 0, 0, 'Skin.Price=0');
        hookRet(Skin, 'get_Mine', 0, 1, 'Skin.Mine=true');
    }
    if (Skins) {
        hookRet(Skins, 'Has', 2, 1, 'Skins.Has=true');
        hookRet(Skins, 'Owned', 2, 1, 'Skins.Owned=true');
        hookRet(Skins, 'Can', 1, 1, 'Skins.Can=true');
        hookRet(Skins, 'get_Purse', 0, 99999, 'Skins.Purse=99999');
    }
    if (Shop) {
        hookRet(Shop, 'Can', 1, 1, 'Shop.Can=true');
        hookRet(Shop, 'get_Points', 0, 99999, 'Shop.Points=99999');
    }
    if (Account) hookRet(Account, 'get_Purse', 0, 99999, 'Account.Purse=99999');

    // --- Gameplay-only: infinite ammo + no recoil ---
    if (Weapon) {
        var tryFire = getImpl(Weapon, 'TryFire', 4);
        if (tryFire) {
            try {
                Interceptor.attach(tryFire, {
                    onEnter: function(args) {
                        try {
                            var w = args[0];
                            if (!safe(w)) return;
                            w.add(0x38).writeS32(999);
                            w.add(0x3c).writeFloat(0.0);
                            w.add(0x50).writeFloat(0.0);
                            w.add(0x54).writeFloat(0.0);
                            w.add(0x58).writeFloat(0.0);
                            var def = w.add(0x20).readPointer();
                            if (safe(def)) {
                                def.add(0x28).writeFloat(9999.0); // damage
                                def.add(0x30).writeFloat(0.0);    // spread
                                def.add(0x40).writeFloat(0.0);    // kick
                                def.add(0x44).writeFloat(0.0);    // recoil
                                def.add(0x3c).writeFloat(100.0);  // headMult
                            }
                        } catch(e) {}
                    }
                });
                hooks++;
                log('  OK: TryFire');
            } catch(e) { log('  err: TryFire ' + e.message); }
        }
    }

    // --- Gameplay-only: headshot ---
    if (Hitbox) {
        var hitAdd = getImpl(Hitbox, 'Add', 3);
        if (hitAdd) {
            try {
                Interceptor.attach(hitAdd, {
                    onEnter: function(args) {
                        try {
                            var hb = args[0];
                            if (safe(hb)) hb.add(0x28).writeU8(1);
                        } catch(e) {}
                    }
                });
                hooks++;
                log('  OK: Hitbox.Add');
            } catch(e) { log('  err: Hitbox.Add ' + e.message); }
        }
    }

    // --- Gameplay-only: tank (minimize incoming damage) ---
    if (PlayerRig) {
        var netHurt = getImpl(PlayerRig, 'NetHurt', 2);
        if (netHurt) {
            try {
                Interceptor.attach(netHurt, {
                    onEnter: function(args) {
                        try { args[1] = ptr(1); } catch(e) {}
                    }
                });
                hooks++;
                log('  OK: NetHurt (tank)');
            } catch(e) { log('  err: NetHurt ' + e.message); }
        }

        var onHurt = getImpl(PlayerRig, 'OnHurt', 2);
        if (onHurt) {
            try {
                Interceptor.attach(onHurt, {
                    onEnter: function(args) {
                        try { args[1] = ptr(1); } catch(e) {}
                    }
                });
                hooks++;
                log('  OK: OnHurt (tank)');
            } catch(e) { log('  err: OnHurt ' + e.message); }
        }
    }

    // --- Gameplay-only: speed ---
    if (PlayerRig) {
        var boost = getImpl(PlayerRig, 'Boosting', 0);
        if (boost) {
            try {
                Interceptor.attach(boost, {
                    onEnter: function(args) {
                        try {
                            if (safe(args[0])) args[0].add(0xa4).writeFloat(999.0);
                        } catch(e) {}
                    }
                });
                hooks++;
                log('  OK: Boosting');
            } catch(e) { log('  err: Boosting ' + e.message); }
        }

        var fly = getImpl(PlayerRig, 'Fly', 2);
        if (fly) {
            try {
                Interceptor.attach(fly, {
                    onEnter: function(args) {
                        try {
                            if (safe(args[0])) args[0].add(0xa4).writeFloat(999.0);
                        } catch(e) {}
                    }
                });
                hooks++;
                log('  OK: Fly');
            } catch(e) { log('  err: Fly ' + e.message); }
        }
    }

    log('=== ' + hooks + ' hooks ===');
}

// ============================================================
// ENTRY: two paths to install hooks, whichever fires first wins

function onModuleReady(mod) {
    log('il2cpp at ' + mod.base + ' (' + mod.size + ' bytes)');
    initApi();

    // Path A: hook il2cpp_init, fires when il2cpp finishes setup
    var initAddr = Module.findExportByName('libil2cpp.so', 'il2cpp_init');
    if (initAddr) {
        try {
            Interceptor.attach(initAddr, {
                onLeave: function() {
                    log('il2cpp_init returned');
                    setTimeout(go, 100);
                }
            });
            log('hooked il2cpp_init (waiting for it to fire)');
        } catch(e) {
            log('il2cpp_init hook failed: ' + e.message);
        }
    } else {
        log('il2cpp_init not found');
    }

    // Path B: delayed fallback in case il2cpp_init already ran
    setTimeout(function() {
        if (!installed) {
            log('fallback: trying API after 5s delay');
            try { go(); } catch(e) { log('fallback error: ' + e.message); }
        }
    }, 5000);

    // Path C: second fallback at 10s
    setTimeout(function() {
        if (!installed) {
            log('fallback2: trying API after 10s delay');
            try { go(); } catch(e) { log('fallback2 error: ' + e.message); }
        }
    }, 10000);
}

log('wait...');

var wt = setInterval(function() {
    var m = Process.findModuleByName('libil2cpp.so');
    if (m) {
        clearInterval(wt);
        onModuleReady(m);
    }
}, 200);

})();
