/*
 * Null Point - Root Mod Hooks (v24)
 * Null Meridian Interactive
 *
 * Anti-cheat stripped. 120 body damage.
 * ESP: layer trick + method scan diagnostic.
 * Zero spread/recoil for laser aim.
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
        'il2cpp_class_get_methods',
        'il2cpp_method_get_name',
        'il2cpp_method_get_param_count',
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
        il2cpp_class_get_methods:          ['pointer', ['pointer', 'pointer']],
        il2cpp_method_get_name:            ['pointer', ['pointer']],
        il2cpp_method_get_param_count:     ['uint32',  ['pointer']],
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
    log('resolved ' + ok + '/13 API');
    return ok;
}

function rs(p) {
    if (!p || p.isNull()) return '';
    try { return p.readUtf8String(); } catch(e) { return ''; }
}

function getImg() {
    var dom = api.il2cpp_domain_get();
    if (!dom || dom.isNull()) return null;
    var sp = Memory.alloc(8);
    var asms = api.il2cpp_domain_get_assemblies(dom, sp);
    if (!asms || asms.isNull()) return null;
    var c = sp.readU32();
    log('assemblies: ' + c);
    for (var i = 0; i < c; i++) {
        var a = asms.add(i * Process.pointerSize).readPointer();
        if (!a || a.isNull()) continue;
        var im = api.il2cpp_assembly_get_image(a);
        if (!im || im.isNull()) continue;
        if (rs(api.il2cpp_image_get_name(im)).indexOf('Assembly-CSharp') !== -1) return im;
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
            onLeave: function(retval) { retval.replace(ptr(val)); }
        });
        hooks++;
        log('  OK: ' + label);
    } catch(e) { log('  err: ' + label + ' ' + e.message); }
}

function safe(p) {
    if (!p || p.isNull()) return false;
    return p.compare(ptr(0x10000)) > 0;
}

// ============================================================
// ESP MODULE
// ============================================================

var matchRef = null;
var espFns = {};
var espLog1 = false;

function scanMethods(klass, label) {
    if (!api.il2cpp_class_get_methods) return;
    try {
        var iter = Memory.alloc(8);
        iter.writePointer(ptr(0));
        var out = [];
        var m;
        while (!(m = api.il2cpp_class_get_methods(klass, iter)).isNull()) {
            var n = rs(api.il2cpp_method_get_name(m));
            var pc = api.il2cpp_method_get_param_count(m);
            out.push(n + '(' + pc + ')');
        }
        log('  [SCAN] ' + label + ': ' + out.join(', '));
    } catch(e) { log('  [SCAN] ' + label + ' err: ' + e.message); }
}

function setupEsp(Match, PlayerRig, img) {
    scanMethods(PlayerRig, 'PlayerRig');
    scanMethods(Match, 'Match');

    var getFoesImpl = getImpl(Match, 'get_foes', 0);
    var getFoesMI = api.il2cpp_class_get_method_from_name(
        Match, Memory.allocUtf8String('get_foes'), 0);

    if (getFoesImpl && getFoesMI && !getFoesMI.isNull()) {
        espFns.getFoes = new NativeFunction(getFoesImpl, 'pointer', ['pointer', 'pointer']);
        espFns.getFoesMI = getFoesMI;
        log('  ESP: get_foes OK');
    } else {
        log('  ESP: get_foes MISS');
        return;
    }

    // try get_gameObject (inherited from Component) for layer trick
    var getGOImpl = getImpl(PlayerRig, 'get_gameObject', 0);
    var getGOMI = api.il2cpp_class_get_method_from_name(
        PlayerRig, Memory.allocUtf8String('get_gameObject'), 0);
    if (getGOImpl && getGOMI && !getGOMI.isNull()) {
        espFns.getGO = new NativeFunction(getGOImpl, 'pointer', ['pointer', 'pointer']);
        espFns.getGOMI = getGOMI;
        log('  ESP: get_gameObject OK');
    }

    // try set_layer on GameObject class (search all assemblies)
    var GOCls = null;
    try {
        var dom = api.il2cpp_domain_get();
        var sp = Memory.alloc(8);
        var asms = api.il2cpp_domain_get_assemblies(dom, sp);
        var ac = sp.readU32();
        for (var i = 0; i < ac && !GOCls; i++) {
            var a = asms.add(i * Process.pointerSize).readPointer();
            if (!a || a.isNull()) continue;
            var im = api.il2cpp_assembly_get_image(a);
            if (!im || im.isNull()) continue;
            var cc = api.il2cpp_image_get_class_count(im);
            for (var j = 0; j < cc; j++) {
                var k = api.il2cpp_image_get_class(im, j);
                if (k.isNull()) continue;
                if (rs(api.il2cpp_class_get_name(k)) === 'GameObject' &&
                    rs(api.il2cpp_class_get_namespace(k)) === 'UnityEngine') {
                    GOCls = k;
                    break;
                }
            }
        }
    } catch(e) {}

    if (GOCls) {
        var setLayerImpl = getImpl(GOCls, 'set_layer', 1);
        var setLayerMI = api.il2cpp_class_get_method_from_name(
            GOCls, Memory.allocUtf8String('set_layer'), 1);
        if (setLayerImpl && setLayerMI && !setLayerMI.isNull()) {
            espFns.setLayer = new NativeFunction(setLayerImpl, 'void', ['pointer', 'int', 'pointer']);
            espFns.setLayerMI = setLayerMI;
            log('  ESP: set_layer OK');
        }
        scanMethods(GOCls, 'GameObject');
    } else {
        log('  ESP: GameObject class not found');
    }

    setInterval(espTick, 800);
    log('  ESP: timer ON (800ms)');
}

function readList(obj) {
    if (!safe(obj)) return [];
    var out = [];
    try {
        var inner = obj.add(0x10).readPointer();
        var size = obj.add(0x18).readS32();
        if (safe(inner) && size > 0 && size < 32) {
            for (var i = 0; i < size; i++) {
                var e = inner.add(0x20 + i * 8).readPointer();
                if (safe(e)) out.push(e);
            }
            if (out.length > 0) return out;
        }
    } catch(e) {}
    try {
        var len = obj.add(0x18).readU32();
        if (len > 0 && len < 32) {
            for (var j = 0; j < len; j++) {
                var e2 = obj.add(0x20 + j * 8).readPointer();
                if (safe(e2)) out.push(e2);
            }
        }
    } catch(e) {}
    return out;
}

function espTick() {
    if (!matchRef) {
        if (!espLog1) { log('ESP: waiting for matchRef...'); espLog1 = true; }
        return;
    }
    if (!espFns.getFoes) return;
    try {
        var foes = espFns.getFoes(matchRef, espFns.getFoesMI);
        var enemies = readList(foes);

        if (enemies.length > 0 && !espFns.loggedCount) {
            log('ESP: ' + enemies.length + ' enemies found');
            espFns.loggedCount = true;
        }

        for (var i = 0; i < enemies.length; i++) {
            try {
                // try setting enemy layer to make them render differently
                if (espFns.getGO && espFns.setLayer) {
                    var go = espFns.getGO(enemies[i], espFns.getGOMI);
                    if (safe(go)) {
                        // layer 10 often used for highlighted/always-visible
                        espFns.setLayer(go, 10, espFns.setLayerMI);
                    }
                }
            } catch(e) {}
        }
    } catch(e) {
        if (!espFns.loggedErr) {
            log('ESP tick err: ' + e.message);
            espFns.loggedErr = true;
        }
    }
}

// ============================================================

function go() {
    if (installed) return;
    installed = true;
    log('installing...');

    var img;
    try { img = getImg(); } catch(e) { log('err: ' + e.message); return; }
    if (!img) { log('no image'); return; }

    var Weapon = findCls(img, 'NullPoint', 'Weapon');
    var Match = findCls(img, 'NullPoint', 'Match');
    var PlayerRig = findCls(img, 'NullPoint', 'PlayerRig');
    var Hitbox = findCls(img, 'NullPoint', 'Hitbox');

    var Shop = findCls(img, 'NullPoint', 'Shop');
    var Account = findCls(img, 'NullPoint', 'Account');

    // --- ANTI-CHEAT BYPASS (all known checks) ---
    if (Weapon) hookRet(Weapon, 'get_Reloading', 0, 0, 'NoReload');
    if (Match) {
        var dmgImpl = getImpl(Match, 'get_DamageAllowed', 0);
        if (dmgImpl) {
            try {
                Interceptor.attach(dmgImpl, {
                    onEnter: function(args) {
                        if (safe(args[0])) matchRef = args[0];
                    },
                    onLeave: function(retval) { retval.replace(ptr(1)); }
                });
                hooks++;
                log('  OK: DmgOK + Match capture');
            } catch(e) { log('  err: DmgOK ' + e.message); }
        }
        hookRet(Match, 'Harms', 1, 1, 'Harms');
    }

    // --- MAX CREDITS (rifle every round) ---
    if (Account) hookRet(Account, 'Purse', 0, 9999, 'MaxCredits');
    if (Shop) hookRet(Shop, 'Points', 0, 9999, 'MaxPoints');

    // --- TryFire: 120 dmg + no recoil + stealth ammo ---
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

                            // zero recoil/kick on weapon instance
                            w.add(0x3c).writeFloat(0.0);
                            w.add(0x50).writeFloat(0.0);
                            w.add(0x54).writeFloat(0.0);
                            w.add(0x58).writeFloat(0.0);

                            var def = w.add(0x20).readPointer();
                            if (safe(def)) {
                                this.def = def;
                                this.origDmg = def.add(0x28).readFloat();
                                this.origSpread = def.add(0x30).readFloat();
                                this.origHead = def.add(0x3c).readFloat();
                                this.origKick = def.add(0x40).readFloat();
                                this.origRecoil = def.add(0x44).readFloat();
                                this.origAuto = def.add(0x54).readU8();

                                // 120 body damage
                                def.add(0x28).writeFloat(120.0);
                                // zero spread (laser aim)
                                def.add(0x30).writeFloat(0.0);
                                // headMult 2.0 (headshots = 240)
                                def.add(0x3c).writeFloat(2.0);
                                // zero kick/recoil on weapon def
                                def.add(0x40).writeFloat(0.0);
                                def.add(0x44).writeFloat(0.0);
                                // full auto (all guns)
                                def.add(0x54).writeU8(1);
                            }
                        } catch(e) {}
                    },
                    onLeave: function() {
                        try {
                            // restore ammo count (stealth: shows real count, never drops)
                            if (this.w && safe(this.w))
                                this.w.add(0x38).writeS32(this.savedAmmo);
                            // restore all weapon stats after shot sent
                            if (this.def && safe(this.def)) {
                                if (this.origDmg > 0)
                                    this.def.add(0x28).writeFloat(this.origDmg);
                                this.def.add(0x30).writeFloat(this.origSpread);
                                if (this.origHead > 0)
                                    this.def.add(0x3c).writeFloat(this.origHead);
                                this.def.add(0x40).writeFloat(this.origKick);
                                this.def.add(0x44).writeFloat(this.origRecoil);
                                this.def.add(0x54).writeU8(this.origAuto);
                            }
                        } catch(e) {}
                    }
                });
                hooks++;
                log('  OK: TryFire (120dmg + laser aim + stealth ammo + full auto)');
            } catch(e) { log('  err: TryFire ' + e.message); }
        }
    }

    // --- HITBOX: force all zones to head ---
    if (Hitbox) {
        var hitAdd = getImpl(Hitbox, 'Add', 3);
        if (hitAdd) {
            try {
                Interceptor.attach(hitAdd, {
                    onEnter: function(args) {
                        try {
                            this.hb = args[0];
                            // force params (might be owner, isHead, isLimb)
                            args[2] = ptr(1);
                            args[3] = ptr(0);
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
                log('  OK: Hitbox.Add (all zones = head)');
            } catch(e) { log('  err: Hitbox.Add ' + e.message); }
        }
    }

    // --- SPEED ---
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

    // --- ESP: enemy visibility ---
    if (Match && PlayerRig) {
        try { setupEsp(Match, PlayerRig, img); } catch(e) { log('  ESP setup err: ' + e.message); }
    }
}

// ============================================================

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
            log('hooked il2cpp_init');
        } catch(e) { log('il2cpp_init hook failed: ' + e.message); }
    }

    setTimeout(function() {
        if (!installed) { try { go(); } catch(e) {} }
    }, 5000);

    setTimeout(function() {
        if (!installed) { try { go(); } catch(e) {} }
    }, 10000);
}

log('wait...');
var wt = setInterval(function() {
    var m = Process.findModuleByName('libil2cpp.so');
    if (m) { clearInterval(wt); onModuleReady(m); }
}, 200);

})();
