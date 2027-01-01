// od_discover.js - Orion Drift UE5 class/object discovery
// Run: frida-inject -p <pid> -s od_discover.js
// Target: com.AnotherAxiom.A2 (Orion Drift)
'use strict';

const TAG = '[od-discover]';
const BLOCKS_OFFSETS = [0x720d040, 0x7254820]; // try VMX-known offsets first
const GO_OFFSETS_DELTA = [0x47e0]; // GUObjectArray is usually near FNamePool

let mod = null;
let Blocks = null;
let GO = null;

function findLibUnreal() {
    for (const m of Process.enumerateModules()) {
        if (m.name.indexOf('libUnreal') !== -1) return m;
    }
    return null;
}

function tryBindEngine() {
    mod = findLibUnreal();
    if (!mod) { send({ discover: TAG + ' libUnreal.so not loaded yet' }); return false; }
    send({ discover: TAG + ' libUnreal.so base=' + mod.base + ' size=' + mod.size });

    // scan for FNamePool::Blocks and GUObjectArray by signature
    // FNamePool: look for the pattern of block pointers (first block is non-null, rest mostly null)
    // GUObjectArray: look for reasonable object count (1000-2000000) near chunk array pointer

    // Try known VMX offsets first (may work if same UE5 version)
    for (const boff of [0x720d040]) {
        try {
            const testBlocks = mod.base.add(boff);
            const p0 = testBlocks.readPointer();
            if (!p0.isNull()) {
                const h = p0.readU16();
                const len = h >>> 6;
                if (len > 0 && len < 256) {
                    Blocks = testBlocks;
                    send({ discover: TAG + ' FNamePool found at offset 0x' + boff.toString(16) + ' (VMX match)' });
                    break;
                }
            }
        } catch (e) {}
    }

    // Try known GO offset
    for (const goOff of [0x7254820]) {
        try {
            const testGO = mod.base.add(goOff);
            const n = testGO.add(0x24).readS32();
            const nc = testGO.add(0x2C).readS32();
            if (n > 1000 && n < 2000000 && nc > 0 && nc < 64) {
                GO = testGO;
                send({ discover: TAG + ' GUObjectArray found at offset 0x' + goOff.toString(16) + ' numElements=' + n + ' numChunks=' + nc });
                break;
            }
        } catch (e) {}
    }

    if (!Blocks || !GO) {
        send({ discover: TAG + ' scanning for FNamePool and GUObjectArray...' });
        scanForStructures();
    }

    return !!(Blocks && GO);
}

function scanForStructures() {
    if (!mod) return;
    const scanRange = Math.min(mod.size, 0x10000000);
    const step = 0x1000;

    // Scan for GUObjectArray: look for plausible {ptr, pad, numElements(>1000), pad, numChunks(<64)}
    for (let off = 0x6000000; off < scanRange; off += step) {
        try {
            const p = mod.base.add(off);
            const n = p.add(0x24).readS32();
            const nc = p.add(0x2C).readS32();
            if (n > 5000 && n < 2000000 && nc > 0 && nc < 64) {
                const arr = p.add(0x10).readPointer();
                if (!arr.isNull()) {
                    const ch0 = arr.readPointer();
                    if (!ch0.isNull()) {
                        GO = p;
                        send({ discover: TAG + ' GUObjectArray scan hit at offset 0x' + off.toString(16) + ' n=' + n + ' chunks=' + nc });
                        break;
                    }
                }
            }
        } catch (e) {}
    }

    // Scan for FNamePool near GO
    if (GO && !Blocks) {
        const goOff = GO.sub(mod.base).toInt32();
        for (let delta = -0x100000; delta < 0; delta += 0x10) {
            try {
                const p = mod.base.add(goOff + delta);
                const b0 = p.readPointer();
                if (!b0.isNull()) {
                    const h = b0.readU16();
                    const len = h >>> 6;
                    if (len > 0 && len < 64) {
                        const name = b0.add(2).readCString(len);
                        if (name === 'None' || name === 'ByteProperty' || name === 'IntProperty') {
                            Blocks = p;
                            send({ discover: TAG + ' FNamePool scan hit at offset 0x' + (goOff + delta).toString(16) + ' first_name="' + name + '"' });
                            break;
                        }
                    }
                }
            } catch (e) {}
        }
    }
}

const nameCache = new Map();
function resolveName(index) {
    let r = nameCache.get(index);
    if (r !== undefined) return r;
    try {
        const b = index >>> 16, o = (index & 0xffff) * 2;
        const p = Blocks.add(b * 8).readPointer();
        const h = p.add(o).readU16();
        const len = h >>> 6, wide = h & 1;
        if (len > 1024) r = '<bad>';
        else if (wide) {
            let s = '';
            for (let k = 0; k < len; k++) s += String.fromCharCode(p.add(o + 2 + k * 2).readU16());
            r = s;
        } else {
            r = p.add(o + 2).readCString(len);
        }
    } catch (e) { r = '<err>'; }
    nameCache.set(index, r);
    return r;
}

function itemPtr(i) {
    const nc = GO.add(0x2C).readS32();
    const arr = GO.add(0x10).readPointer();
    const c = i >>> 16;
    if (c >= nc) return null;
    const ch = arr.add(c * 8).readPointer();
    if (ch.isNull()) return null;
    try {
        const o = ch.add((i & 0xffff) * 0x14).readPointer();
        return o.isNull() ? null : o;
    } catch (e) { return null; }
}

function objClass(o) {
    try {
        const c = o.add(0x10).readPointer();
        return c.isNull() ? '' : resolveName(c.add(0x18).readU32());
    } catch (e) { return ''; }
}

function objName(o) {
    try { return resolveName(o.add(0x18).readU32()); } catch (e) { return ''; }
}

function discover() {
    if (!tryBindEngine()) {
        send({ discover: TAG + ' FAILED: could not find engine structures' });
        return;
    }

    const numEl = GO.add(0x24).readS32();
    send({ discover: TAG + ' scanning ' + numEl + ' objects...' });

    const classCounts = new Map();
    const interesting = [];
    const INTEREST_RE = /Player|Ball|Drift|Goal|Cosmetic|Pawn|Controller|State|Movement|Hand|Arm|Avatar|Score|Team|Boost|Hit|Spawn|Force|Knock|Ragdoll|Stun|Net|Repl|Thruster|Climb|Slide|Brake|MotionController|VR.Controller|Cheat|AntiCheat|Prevent|Quest|Progression|Robot|Badge|Entitle/i;

    for (let i = 0; i < numEl; i++) {
        const o = itemPtr(i);
        if (!o) continue;
        const cn = objClass(o);
        if (!cn) continue;

        classCounts.set(cn, (classCounts.get(cn) || 0) + 1);

        if (INTEREST_RE.test(cn)) {
            const name = objName(o);
            if (name.indexOf('Default__') === 0) continue;
            if (interesting.length < 500) {
                interesting.push({ idx: i, cls: cn, name: name, addr: o.toString() });
            }
        }
    }

    // Sort classes by count, dump top ones
    const sorted = [...classCounts.entries()].sort((a, b) => b[1] - a[1]);
    send({ discover: TAG + ' === TOP CLASSES (by instance count) ===' });
    for (let i = 0; i < Math.min(80, sorted.length); i++) {
        send({ discover: TAG + ' ' + sorted[i][1] + 'x ' + sorted[i][0] });
    }

    // Dump all BP_ classes
    send({ discover: TAG + ' === ALL BP_ CLASSES ===' });
    const bpClasses = sorted.filter(e => e[0].indexOf('BP_') === 0 || e[0].indexOf('BPI_') === 0);
    for (const [name, count] of bpClasses) {
        send({ discover: TAG + ' ' + count + 'x ' + name });
    }

    // Dump interesting objects
    send({ discover: TAG + ' === INTERESTING LIVE OBJECTS ===' });
    for (const obj of interesting) {
        send({ discover: TAG + ' [' + obj.idx + '] ' + obj.cls + ' "' + obj.name + '" @ ' + obj.addr });
    }

    // Look for UFunction objects related to gameplay
    send({ discover: TAG + ' === KEY FUNCTIONS ===' });
    const FN_RE = /HitBall|ServerHit|Boost|Knock|Cosmetic|Equip|Score|Spawn|Teleport|AddForce|SetVelocity|GetVelocity|GetActorLocation|AddActorWorldOffset|GetComponentLocation/;
    let fnCount = 0;
    for (let i = 0; i < numEl && fnCount < 200; i++) {
        const o = itemPtr(i);
        if (!o) continue;
        if (objClass(o) !== 'Function') continue;
        const fn = objName(o);
        if (FN_RE.test(fn)) {
            let outerName = '';
            try { outerName = objName(o.add(0x20).readPointer()); } catch (e) {}
            send({ discover: TAG + ' fn ' + fn + ' @ ' + outerName + ' ptr=' + o });
            fnCount++;
        }
    }

    // Report engine offsets
    send({ discover: TAG + ' === ENGINE OFFSETS ===' });
    send({ discover: TAG + ' libUnreal.so base=' + mod.base });
    send({ discover: TAG + ' FNamePool::Blocks offset=0x' + Blocks.sub(mod.base).toString(16) });
    send({ discover: TAG + ' GUObjectArray offset=0x' + GO.sub(mod.base).toString(16) });
    send({ discover: TAG + ' numElements=' + numEl });

    send({ discover: TAG + ' === DISCOVERY COMPLETE ===' });
}

// Wait for libUnreal to load
if (findLibUnreal()) {
    setTimeout(discover, 2000);
} else {
    send({ discover: TAG + ' waiting for libUnreal.so...' });
    const poll = setInterval(() => {
        if (findLibUnreal()) {
            clearInterval(poll);
            setTimeout(discover, 3000);
        }
    }, 500);
}
