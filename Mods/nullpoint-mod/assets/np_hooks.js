/*
 * Null Point - Root Mod Hooks (v16 ULTIMATE)
 * Null Meridian Interactive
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
        'il2cpp_class_get_field_from_name',
        'il2cpp_field_get_offset',
        'il2cpp_field_static_get_value',
        'il2cpp_field_static_set_value',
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
        il2cpp_class_get_field_from_name:  ['pointer', ['pointer', 'pointer']],
        il2cpp_field_get_offset:           ['int',     ['pointer']],
        il2cpp_field_static_get_value:     ['void',    ['pointer', 'pointer']],
        il2cpp_field_static_set_value:     ['void',    ['pointer', 'pointer']],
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
    log('resolved ' + ok + '/' + names.length + ' API');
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

function setStaticFloat(klass, fieldName, val) {
    if (!api.il2cpp_class_get_field_from_name) return false;
    try {
        var s = Memory.allocUtf8String(fieldName);
        var fi = api.il2cpp_class_get_field_from_name(klass, s);
        if (!fi || fi.isNull()) return false;
        var buf = Memory.alloc(4);
        buf.writeFloat(val);
        api.il2cpp_field_static_set_value(fi, buf);
        log('  static ' + fieldName + ' = ' + val);
        return true;
    } catch(e) {
        log('  static ' + fieldName + ' err: ' + e.message);
        return false;
    }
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
    var PlayerRig = findCls(img, 'NullPoint', 'PlayerRig');
    var Hitbox = findCls(img, 'NullPoint', 'Hitbox');

    // --- core retval hooks ---
    if (Weapon) hookRet(Weapon, 'get_Reloading', 0, 0, 'NoReload');
    if (Match) {
        hookRet(Match, 'get_DamageAllowed', 0, 1, 'DmgAllowed');
        hookRet(Match, 'Harms', 1, 1, 'Harms=true');
    }

    // --- WEAPON: infinite ammo + 135 dmg + full auto + silent + laser ---
    if (Weapon) {
        var tryFire = getImpl(Weapon, 'TryFire', 4);
        if (tryFire) {
            try {
                Interceptor.attach(tryFire, {
                    onEnter: function(args) {
                        try {
                            var w = args[0];
                            if (!safe(w)) return;
                            this.w = w;
                            this.savedAmmo = w.add(0x38).readS32();
                            w.add(0x3c).writeFloat(0.0);  // reloadLeft=0
                            w.add(0x50).writeFloat(0.0);  // kickBack=0
                            w.add(0x54).writeFloat(0.0);  // kickUp=0
                            w.add(0x58).writeFloat(0.0);  // kickSide=0
                            var def = w.add(0x20).readPointer();
                            if (safe(def)) {
                                def.add(0x28).writeFloat(135.0);  // damage
                                def.add(0x30).writeFloat(0.0);    // spread=0
                                def.add(0x34).writeFloat(0.0);    // reload time=0
                                def.add(0x38).writeFloat(999.0);  // range
                                def.add(0x3c).writeFloat(1.5);    // headMult
                                def.add(0x40).writeFloat(0.0);    // kick=0
                                def.add(0x44).writeFloat(0.0);    // recoil=0
                                def.add(0x54).writeU8(1);         // auto=true (full auto)
                                def.add(0x91).writeU8(1);         // silent=true
                                def.add(0x92).writeU8(1);         // laser=true
                            }
                        } catch(e) {}
                    },
                    onLeave: function() {
                        try {
                            if (this.w && safe(this.w))
                                this.w.add(0x38).writeS32(this.savedAmmo);
                        } catch(e) {}
                    }
                });
                hooks++;
                log('  OK: TryFire (dmg+auto+silent+laser)');
            } catch(e) { log('  err: TryFire ' + e.message); }
        }
    }

    // --- HEADSHOT: force every hit to headshot (onLeave so it sticks) ---
    if (Hitbox) {
        var hitAdd = getImpl(Hitbox, 'Add', 3);
        if (hitAdd) {
            try {
                Interceptor.attach(hitAdd, {
                    onEnter: function(args) {
                        try {
                            var hb = args[0];
                            if (safe(hb)) {
                                hb.add(0x28).writeU8(1); // head=true
                                hb.add(0x29).writeU8(0); // limb=false (not a limb shot)
                            }
                        } catch(e) {}
                    },
                    onLeave: function() {
                        try {
                            if (this.hb && safe(this.hb)) {
                                this.hb.add(0x28).writeU8(1);
                                this.hb.add(0x29).writeU8(0);
                            }
                        } catch(e) {}
                    }
                });
                hooks++;
                log('  OK: Hitbox (force head, onEnter+onLeave)');
            } catch(e) { log('  err: Hitbox ' + e.message); }
        }
    }

    // --- SPEED: boost + fly + static speed fields ---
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
                log('  OK: Boosting (inf)');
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
                log('  OK: Fly (inf boost)');
            } catch(e) { log('  err: Fly ' + e.message); }
        }

        // static speed fields
        setStaticFloat(PlayerRig, 'MaxSpeed', 15.0);
        setStaticFloat(PlayerRig, 'BoostSpeed', 25.0);
        setStaticFloat(PlayerRig, 'ThrustSpeed', 30.0);
        setStaticFloat(PlayerRig, 'Cruise', 12.0);
        setStaticFloat(PlayerRig, 'BoostRefill', 999.0);
    }

    // --- ANTI-FLASH: prevent dazzle ---
    if (PlayerRig) {
        var dazzle = getImpl(PlayerRig, 'Dazzle', 1);
        if (dazzle) {
            try {
                Interceptor.attach(dazzle, {
                    onEnter: function(args) {
                        try { args[1] = ptr(0); } catch(e) {}
                    }
                });
                hooks++;
                log('  OK: Anti-flash');
            } catch(e) { log('  err: Dazzle ' + e.message); }
        }
    }

    log('=== ' + hooks + ' hooks ===');
}

// ============================================================
// ENTRY

function onModuleReady(mod) {
    log('il2cpp at ' + mod.base + ' (' + mod.size + ' bytes)');
    initApi();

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

    setTimeout(function() {
        if (!installed) {
            log('fallback: trying API after 5s delay');
            try { go(); } catch(e) { log('fallback error: ' + e.message); }
        }
    }, 5000);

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
