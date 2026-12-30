/*
 * Null Point - Root Mod Hooks (v9)
 * Null Meridian Interactive
 *
 * Only 3 loading-safe retval hooks (proven in v2) + gameplay-only
 * field writes. Shop/Skins/Account currency hooks removed (they
 * hang the loading screen).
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
    };
    var ok = 0;
    for (var i = 0; i < names.length; i++) {
        var n = names[i];
        var a = Module.findExportByName('libil2cpp.so', n);
        if (a) {
            api[n] = new NativeFunction(a, sigs[n][0], sigs[n][1]);
            ok++;
        }
    }
    log('resolved ' + ok + '/' + names.length + ' API');
}

function rs(p) {
    if (!p || p.isNull()) return '';
    try { return p.readUtf8String(); } catch(e) { return ''; }
}

function tryGetImg() {
    try {
        var dom = api.il2cpp_domain_get();
        if (!dom || dom.isNull()) return null;
        var sp = Memory.alloc(8);
        var asms = api.il2cpp_domain_get_assemblies(dom, sp);
        if (!asms || asms.isNull()) return null;
        var c = sp.readU32();
        if (c === 0) return null;
        for (var i = 0; i < c; i++) {
            var a = asms.add(i * Process.pointerSize).readPointer();
            if (!a || a.isNull()) continue;
            var im = api.il2cpp_assembly_get_image(a);
            if (!im || im.isNull()) continue;
            if (rs(api.il2cpp_image_get_name(im)).indexOf('Assembly-CSharp') !== -1) return im;
        }
    } catch(e) { return null; }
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
    if (!impl) { log('  miss: ' + label); return false; }
    try {
        Interceptor.attach(impl, {
            onLeave: function(retval) { retval.replace(ptr(val)); }
        });
        hooks++;
        log('  OK: ' + label);
        return true;
    } catch(e) {
        log('  err: ' + label + ' ' + e.message);
        return false;
    }
}

function safe(p) {
    if (!p || p.isNull()) return false;
    return p.compare(ptr(0x10000)) > 0;
}

// ============================================================

function installHooks(img) {
    log('installing hooks...');

    var Weapon = findCls(img, 'NullPoint', 'Weapon');
    var Match = findCls(img, 'NullPoint', 'Match');
    var Skin = findCls(img, 'NullPoint', 'Skin');
    var PlayerRig = findCls(img, 'NullPoint', 'PlayerRig');
    var Hitbox = findCls(img, 'NullPoint', 'Hitbox');

    // === LOADING-SAFE HOOKS (proven in v2) ===
    if (Weapon) hookRet(Weapon, 'get_Reloading', 0, 0, 'Reloading=false');
    if (Match) hookRet(Match, 'get_DamageAllowed', 0, 1, 'DamageAllowed=true');
    if (Skin) hookRet(Skin, 'get_Price', 0, 0, 'Skin.Price=0');

    // === GAMEPLAY-ONLY HOOKS (never called during loading) ===

    // Infinite ammo + no recoil + no spread
    if (Weapon) {
        var tryFire = getImpl(Weapon, 'TryFire', 4);
        if (tryFire) {
            try {
                Interceptor.attach(tryFire, {
                    onEnter: function(args) {
                        try {
                            var w = args[0];
                            if (!safe(w)) return;
                            w.add(0x38).writeS32(999);     // ammo
                            w.add(0x3c).writeFloat(0.0);   // reloadLeft
                            w.add(0x50).writeFloat(0.0);   // kickBack
                            w.add(0x54).writeFloat(0.0);   // kickUp
                            w.add(0x58).writeFloat(0.0);   // kickSide
                            var def = w.add(0x20).readPointer();
                            if (safe(def)) {
                                def.add(0x30).writeFloat(0.0); // spread
                                def.add(0x40).writeFloat(0.0); // kick
                                def.add(0x44).writeFloat(0.0); // recoil
                                def.add(0x3c).writeFloat(3.0); // headMult
                            }
                        } catch(e) {}
                    }
                });
                hooks++;
                log('  OK: TryFire (ammo+recoil+spread)');
            } catch(e) { log('  err: TryFire ' + e.message); }
        }
    }

    // Force headshot on every hit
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
                log('  OK: Hitbox.Add (headshot)');
            } catch(e) { log('  err: Hitbox.Add ' + e.message); }
        }
    }

    // Faster fly (infinite boost)
    if (PlayerRig) {
        var boost = getImpl(PlayerRig, 'Boosting', 0);
        if (boost) {
            try {
                Interceptor.attach(boost, {
                    onEnter: function(args) {
                        try {
                            var p = args[0];
                            if (safe(p)) p.add(0xa4).writeFloat(999.0);
                        } catch(e) {}
                    }
                });
                hooks++;
                log('  OK: Boosting (inf boost)');
            } catch(e) { log('  err: Boosting ' + e.message); }
        }

        var fly = getImpl(PlayerRig, 'Fly', 2);
        if (fly) {
            try {
                Interceptor.attach(fly, {
                    onEnter: function(args) {
                        try {
                            var p = args[0];
                            if (safe(p)) p.add(0xa4).writeFloat(999.0);
                        } catch(e) {}
                    }
                });
                hooks++;
                log('  OK: Fly (keep boost)');
            } catch(e) { log('  err: Fly ' + e.message); }
        }
    }

    log('=== done: ' + hooks + ' hooks ===');
}

function main() {
    initApi();
    log('waiting for il2cpp init...');
    var attempts = 0;
    var timer = setInterval(function() {
        attempts++;
        var img = tryGetImg();
        if (img) {
            clearInterval(timer);
            log('found (attempt ' + attempts + ')');
            installHooks(img);
        } else if (attempts >= 60) {
            clearInterval(timer);
            log('failed after 30s');
        }
    }, 500);
}

log('wait...');
waitForModule('libil2cpp.so', function() {
    log('il2cpp loaded');
    main();
});

})();
