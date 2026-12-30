/*
 * Null Point - Root Mod Hooks (v17)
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
    var PlayerRig = findCls(img, 'NullPoint', 'PlayerRig');
    var Hitbox = findCls(img, 'NullPoint', 'Hitbox');

    // --- proven safe retval hooks ---
    if (Weapon) hookRet(Weapon, 'get_Reloading', 0, 0, 'NoReload');
    if (Match) hookRet(Match, 'get_DamageAllowed', 0, 1, 'DmgAllowed');

    // --- WEAPON: no recoil + stealth ammo (NO damage/stat mods) ---
    var fireCount = 0;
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
                            fireCount++;
                            if (fireCount <= 5) log('FIRE #' + fireCount + ' ammo=' + this.savedAmmo);
                            w.add(0x3c).writeFloat(0.0);  // reloadLeft=0
                            w.add(0x50).writeFloat(0.0);  // kickBack=0
                            w.add(0x54).writeFloat(0.0);  // kickUp=0
                            w.add(0x58).writeFloat(0.0);  // kickSide=0
                            var def = w.add(0x20).readPointer();
                            if (safe(def)) {
                                def.add(0x30).writeFloat(0.0);    // spread=0
                                def.add(0x40).writeFloat(0.0);    // kick=0
                                def.add(0x44).writeFloat(0.0);    // recoil=0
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
                log('  OK: TryFire (no recoil, stealth ammo)');
            } catch(e) { log('  err: TryFire ' + e.message); }
        }
    }

    // --- HEADSHOT: multiple approaches ---

    // approach 1: Hitbox.Add - log to see when it fires
    var hbCount = 0;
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
                                hb.add(0x29).writeU8(0); // limb=false
                            }
                            hbCount++;
                            if (hbCount <= 10) log('HB.Add #' + hbCount);
                        } catch(e) {}
                    }
                });
                hooks++;
                log('  OK: Hitbox.Add');
            } catch(e) { log('  err: Hitbox.Add ' + e.message); }
        }
    }

    // approach 2: hook OnDealt - fires when YOU deal damage
    if (PlayerRig) {
        var onDealt = getImpl(PlayerRig, 'OnDealt', 4);
        if (onDealt) {
            try {
                var dealCount = 0;
                Interceptor.attach(onDealt, {
                    onEnter: function(args) {
                        try {
                            dealCount++;
                            if (dealCount <= 10) {
                                log('DEALT #' + dealCount +
                                    ' a1=' + args[1] +
                                    ' a2=' + args[2] +
                                    ' a3=' + args[3] +
                                    ' a4=' + args[4]);
                            }
                        } catch(e) {}
                    }
                });
                hooks++;
                log('  OK: OnDealt (logging)');
            } catch(e) { log('  err: OnDealt ' + e.message); }
        }

        // approach 3: hook Trace - the raycast that determines what was hit
        var trace = getImpl(Weapon, 'Trace', 7);
        if (trace) {
            try {
                var trCount = 0;
                Interceptor.attach(trace, {
                    onEnter: function(args) {
                        try {
                            trCount++;
                            if (trCount <= 5) log('TRACE #' + trCount);
                        } catch(e) {}
                    }
                });
                hooks++;
                log('  OK: Trace (logging)');
            } catch(e) { log('  err: Trace ' + e.message); }
        }

        // approach 4: hook Ray - the actual raycast
        var ray = getImpl(Weapon, 'Ray', 3);
        if (ray) {
            try {
                var rayCount = 0;
                Interceptor.attach(ray, {
                    onEnter: function(args) {
                        try {
                            rayCount++;
                            if (rayCount <= 5) log('RAY #' + rayCount);
                        } catch(e) {}
                    }
                });
                hooks++;
                log('  OK: Ray (logging)');
            } catch(e) { log('  err: Ray ' + e.message); }
        }
    }

    // --- SPEED: boost + fly ---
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
