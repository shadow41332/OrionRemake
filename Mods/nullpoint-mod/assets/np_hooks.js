/*
 * Null Point - Root Mod Hooks (v2 - Direct IL2CPP API)
 * Null Meridian Interactive
 *
 * Uses il2cpp C API directly from libil2cpp.so exports.
 * No frida-il2cpp-bridge dependency.
 */

'use strict';

(function() {

var TAG = '[np]';
var hookCount = 0;

function log(msg) { console.log(TAG + ' ' + msg); }
function logErr(msg) { console.log(TAG + ' ERROR: ' + msg); }

function waitForModule(name, cb) {
    var attempts = 0;
    var maxAttempts = 300;
    var timer = setInterval(function() {
        attempts++;
        var mod = Process.findModuleByName(name);
        if (mod) {
            clearInterval(timer);
            log(name + ' found at ' + mod.base + ' (' + mod.size + ' bytes)');
            cb(mod);
        } else if (attempts >= maxAttempts) {
            clearInterval(timer);
            logErr(name + ' not found after ' + maxAttempts + ' attempts');
        }
    }, 200);
}

function resolveApi(mod) {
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
    };

    var resolved = 0;
    var missing = [];
    for (var name in funcs) {
        var addr = Module.findExportByName('libil2cpp.so', name);
        if (addr) {
            var sig = funcs[name];
            api[name] = new NativeFunction(addr, sig[0], sig[1]);
            resolved++;
        } else {
            missing.push(name);
        }
    }
    log('Resolved ' + resolved + '/' + Object.keys(funcs).length + ' API functions');
    if (missing.length > 0) {
        log('Missing: ' + missing.join(', '));
    }
    return api;
}

function readStr(ptr) {
    if (ptr.isNull()) return '';
    try { return ptr.readUtf8String(); } catch(e) { return ''; }
}

function getGameImage(api) {
    var domain = api.il2cpp_domain_get();
    if (domain.isNull()) { logErr('domain is null'); return null; }

    var sizePtr = Memory.alloc(4);
    var assemblies = api.il2cpp_domain_get_assemblies(domain, sizePtr);
    var count = sizePtr.readU32();
    log('Found ' + count + ' assemblies');

    for (var i = 0; i < count; i++) {
        var assembly = assemblies.add(i * Process.pointerSize).readPointer();
        if (assembly.isNull()) continue;
        var image = api.il2cpp_assembly_get_image(assembly);
        if (image.isNull()) continue;
        var namePtr = api.il2cpp_image_get_name(image);
        var name = readStr(namePtr);
        if (name === 'Assembly-CSharp.dll' || name === 'Assembly-CSharp') {
            log('Found Assembly-CSharp image');
            return image;
        }
    }
    logErr('Assembly-CSharp not found');
    return null;
}

function scanClasses(api, image) {
    var classCount = api.il2cpp_image_get_class_count(image);
    log('Scanning ' + classCount + ' classes...');

    var found = {};
    var keywords = [
        'weapon', 'gun', 'pistol', 'smg', 'grenade', 'rifle',
        'ammo', 'reload', 'magazine', 'clip', 'bullet',
        'aim', 'shoot', 'fire', 'recoil', 'spread',
        'damage', 'health', 'hitbox', 'hit',
        'skin', 'cosmetic', 'shop', 'store', 'inventory', 'loadout', 'unlock', 'purchase',
        'player', 'team', 'enemy', 'character',
        'move', 'speed', 'fly', 'locomotion',
        'score', 'kill', 'match', 'lobby',
        'armor', 'shield', 'projectile',
        'nullpoint', 'account', 'tag'
    ];

    for (var i = 0; i < classCount; i++) {
        var klass = api.il2cpp_image_get_class(image, i);
        if (klass.isNull()) continue;

        var namePtr = api.il2cpp_class_get_name(klass);
        var className = readStr(namePtr);
        if (!className || className.length < 2) continue;

        var lower = className.toLowerCase();
        var matched = false;
        for (var k = 0; k < keywords.length; k++) {
            if (lower.indexOf(keywords[k]) !== -1) {
                matched = true;
                break;
            }
        }
        if (!matched) continue;

        var nsPtr = api.il2cpp_class_get_namespace(klass);
        var ns = readStr(nsPtr);
        var fullName = ns ? ns + '.' + className : className;

        var methods = [];
        var iterPtr = Memory.alloc(Process.pointerSize);
        iterPtr.writePointer(ptr(0));
        while (true) {
            var method = api.il2cpp_class_get_methods(klass, iterPtr);
            if (method.isNull()) break;
            var mNamePtr = api.il2cpp_method_get_name(method);
            var mName = readStr(mNamePtr);
            var pCount = api.il2cpp_method_get_param_count(method);
            methods.push({ name: mName, params: pCount, ptr: method });
        }

        var fields = [];
        var fIterPtr = Memory.alloc(Process.pointerSize);
        fIterPtr.writePointer(ptr(0));
        while (true) {
            var field = api.il2cpp_class_get_fields(klass, fIterPtr);
            if (field.isNull()) break;
            var fNamePtr = api.il2cpp_field_get_name(field);
            var fName = readStr(fNamePtr);
            var offset = api.il2cpp_field_get_offset(field);
            fields.push({ name: fName, offset: offset, ptr: field });
        }

        found[fullName] = { klass: klass, methods: methods, fields: fields };

        log('CLASS: ' + fullName + ' (' + methods.length + 'm, ' + fields.length + 'f)');
        for (var m = 0; m < methods.length; m++) {
            log('  M: ' + methods[m].name + '(' + methods[m].params + ')');
        }
        for (var f = 0; f < fields.length; f++) {
            log('  F: ' + fields[f].name + ' @0x' + fields[f].offset.toString(16));
        }
    }

    log('Found ' + Object.keys(found).length + ' game classes');
    return found;
}

function getMethodImpl(m) {
    return m.ptr.readPointer();
}

function hookReturnInt(m, val, label) {
    if (!m) return false;
    var impl = getMethodImpl(m);
    if (impl.isNull()) return false;
    try {
        Interceptor.replace(impl, new NativeCallback(function() {
            return val;
        }, 'int', ['pointer']));
        hookCount++;
        log('  HOOK: ' + label);
        return true;
    } catch(e) {
        log('  hook fail: ' + label + ' (' + e.message + ')');
        return false;
    }
}

function hookReturnFloat(m, val, label) {
    if (!m) return false;
    var impl = getMethodImpl(m);
    if (impl.isNull()) return false;
    try {
        Interceptor.replace(impl, new NativeCallback(function() {
            return val;
        }, 'float', ['pointer']));
        hookCount++;
        log('  HOOK: ' + label);
        return true;
    } catch(e) {
        log('  hook fail: ' + label + ' (' + e.message + ')');
        return false;
    }
}

function hookVoidNoop(m, label) {
    if (!m) return false;
    var impl = getMethodImpl(m);
    if (impl.isNull()) return false;
    try {
        Interceptor.replace(impl, new NativeCallback(function() {}, 'void', ['pointer']));
        hookCount++;
        log('  HOOK: ' + label);
        return true;
    } catch(e) {
        log('  hook fail: ' + label + ' (' + e.message + ')');
        return false;
    }
}

function installHooks(classes) {
    log('');
    log('=== Installing hooks ===');

    for (var name in classes) {
        var info = classes[name];
        var lower = name.toLowerCase();

        for (var i = 0; i < info.methods.length; i++) {
            var m = info.methods[i];
            var ml = m.name.toLowerCase();

            // --- AMMO ---
            if (ml.indexOf('consumeammo') !== -1 || ml.indexOf('useammo') !== -1 ||
                ml.indexOf('spendammo') !== -1 || ml.indexOf('removeammo') !== -1 ||
                ml.indexOf('decreaseammo') !== -1 || ml.indexOf('subtractammo') !== -1) {
                hookVoidNoop(m, name + '.' + m.name + ' -> noop');
            }
            if (ml === 'set_ammot' || ml === 'set_ammo' || ml === 'set_currentammo' ||
                ml === 'set_clipammo' || ml === 'set_magazineammo' ||
                ml === 'set_ammocount' || ml === 'set_bulletsleft') {
                hookVoidNoop(m, name + '.' + m.name + ' -> blocked');
            }
            if (ml === 'get_ammot' || ml === 'get_ammo' || ml === 'get_currentammo' ||
                ml === 'get_clipammo' || ml === 'get_ammocount' ||
                ml === 'get_bulletsleft' || ml === 'get_remainingammo' ||
                ml === 'get_magazineammo') {
                hookReturnInt(m, 999, name + '.' + m.name + ' -> 999');
            }

            // --- RELOAD ---
            if (ml === 'get_reloading' || ml === 'get_isreloading') {
                hookReturnInt(m, 0, name + '.' + m.name + ' -> false');
            }
            if (ml === 'get_reloadleft' || ml === 'get_reloadtime' || ml === 'get_reloadtimer') {
                hookReturnFloat(m, 0.0, name + '.' + m.name + ' -> 0');
            }
            if (ml === 'get_canfire' || ml === 'get_canshoot') {
                hookReturnInt(m, 1, name + '.' + m.name + ' -> true');
            }

            // --- AIM / RECOIL / SPREAD ---
            if (ml === 'get_spread' || ml === 'get_currentspread' || ml === 'get_hipspread' ||
                ml === 'get_adsspread' || ml === 'get_bloomspread' || ml === 'get_spreadangle') {
                hookReturnFloat(m, 0.001, name + '.' + m.name + ' -> 0');
            }
            if (ml === 'get_recoil' || ml === 'get_recoilamount' || ml === 'get_verticalrecoil' ||
                ml === 'get_horizontalrecoil' || ml === 'get_recoilforce') {
                hookReturnFloat(m, 0.0, name + '.' + m.name + ' -> 0');
            }
            if (ml === 'applyrecoil' || ml === 'addrecoil') {
                hookVoidNoop(m, name + '.' + m.name + ' -> noop');
            }
            if (ml === 'get_aimerror' || ml === 'get_aimoffset') {
                hookReturnFloat(m, 0.001, name + '.' + m.name + ' -> min');
            }

            // --- DAMAGE ---
            if (ml === 'get_damageallowed') {
                hookReturnInt(m, 1, name + '.' + m.name + ' -> true');
            }
            if (ml === 'get_isheadshot' || ml === 'get_iscritical' || ml === 'isheadshot') {
                hookReturnInt(m, 1, name + '.' + m.name + ' -> true');
            }
            if (ml === 'get_headshotmultiplier' || ml === 'get_criticalmultiplier') {
                hookReturnFloat(m, 10.0, name + '.' + m.name + ' -> 10x');
            }

            // --- SKINS / COSMETICS ---
            if (ml === 'get_isowned' || ml === 'get_owned' || ml === 'get_isunlocked' ||
                ml === 'get_unlocked' || ml === 'get_hasitem' || ml === 'get_ispurchased' ||
                ml === 'get_available' || ml === 'get_isavailable' || ml === 'get_canequip' ||
                ml === 'isowned' || ml === 'isunlocked' || ml === 'hasitem' || ml === 'ispurchased') {
                hookReturnInt(m, 1, name + '.' + m.name + ' -> true');
            }
            if (ml === 'get_price' || ml === 'get_cost') {
                hookReturnInt(m, 0, name + '.' + m.name + ' -> 0');
            }
            if (ml === 'get_balance' || ml === 'get_coins' || ml === 'get_currency' ||
                ml === 'get_credits' || ml === 'get_money') {
                hookReturnInt(m, 999999, name + '.' + m.name + ' -> 999999');
            }

            // --- MOVEMENT / FLY SPEED ---
            if (ml === 'get_speed' || ml === 'get_movespeed' || ml === 'get_movementspeed' ||
                ml === 'get_flyspeed' || ml === 'get_maxspeed' || ml === 'get_runspeed' ||
                ml === 'get_walkspeed' || ml === 'get_sprintspeed') {
                hookReturnFloat(m, 20.0, name + '.' + m.name + ' -> 20 (fast)');
            }
            if (ml === 'get_speedlimit' || ml === 'get_maxvelocity') {
                hookReturnFloat(m, 100.0, name + '.' + m.name + ' -> 100');
            }
        }
    }

    log('=== COMPLETE: ' + hookCount + ' hooks installed ===');
}

function main(mod) {
    log('Initializing direct IL2CPP hooks...');

    var api = resolveApi(mod);
    if (!api.il2cpp_domain_get) {
        logErr('Critical API functions missing');
        return;
    }

    setTimeout(function() {
        var image = getGameImage(api);
        if (!image) return;

        var classes = scanClasses(api, image);
        installHooks(classes);

    }, 3000);
}

log('Waiting for libil2cpp.so...');
waitForModule('libil2cpp.so', main);

})();
