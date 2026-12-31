// Extension module: Projectile Mods.
//
// What is real in this module: a local (you-only) projectile system built from pooled Unity
// spheres (api.createObject, collider removed, gravity, 5 s lifetime, max 110 alive). Seralyth's
// projectile mods fire modded snowballs over the network; other players cannot see or be pushed
// by these spheres, so every mod here acts on YOUR screen:
//   - "Grab Projectile [G]": hold Grip to hold a snowball in your right hand; release to throw it
//     with your real hand movement.
//   - "Projectile Spam [G]" / "Laser Spam [G]" / "Laser Eyes [G]" / "Urine..Spit [G]": streams
//     spawned from your hand (or your eyes) while you hold Grip.
//   - "Projectile Gun" / "Laser Eyes Gun" / "Urine Gun..Spit Gun" / "Sn... Particle Gun" /
//     "Snowball Impact Effect Gun" / "Give Projectile Spam Gun": hold right Grip to show the gun
//     (api.renderGun), hold Trigger to fire at the point you aim at. With a player under the gun
//     the body-fluid "Gun" mods spray from that player's position instead (visual only).
//   - "Projectile Rain/Hail/Fountain/Orbit/Aura [T]" and "Projectile Positional Fountain [G]":
//     continuous local spawners (rain/hail/fountain/orbit/aura run while the toggle is on;
//     positional fountain holds Grip + Trigger).
//   - "Snowball Punch Mod" / "Snowball Boxing" / "Snowball Dash [A]" / "Snowball High Jump":
//     local snowballs + a small self velocity boost (A = right primary button).
//   - "Snowball Fling Zone [G]" / "Snowball Fling Gun" / "Snowball Fling All [T]" /
//     "Snowball Safety Bubble" / "Snowball Protect Gun" / "Snowball Protect All" /
//     "Snowball Fling Vertical Gun" / "Snowball Fling Vertical All [T]" / "Snowball Bring Gun" /
//     "Snowball Push Gun": push / launch / pull the local projectiles near a point away, up,
//     toward the aim point, or along the gun direction.
//
// NOT ported (left unregistered on purpose):
//   - Projectile Blind Gun/All, Projectile Lag Gun/All, Projectile Nuke Gun: these blind, lag or
//     flood OTHER players. Not implemented.
//   - Snowball Bring/Push Player Gun and Bring/Push All Players: these fling other players.
//     Other players' movement is network-authoritative here and this is a griefing tool.
//   - Snowball Buttocks / Snowball Breasts: not implemented.
//   - Anti Report [Snowball Fling]: the anti-report system is not part of this port.
import { ExtApi } from "./api";

const GRAVITY = -9.81;
const LIFETIME = 5; // seconds
const MAX_ACTIVE = 110;
const SNOW: number[] = [1, 1, 1, 1];
const LASER: number[] = [1, 0.12, 0.1, 1];

interface Orbit {
    angle: number;
    radius: number;
    height: number;
    speed: number;
}

interface Proj {
    go: any;
    t: any;
    pos: number[];
    vel: number[];
    born: number;
    scale: number;
    held: boolean;
    orbit?: Orbit;
}

interface BodyKind {
    name: string;
    key: string;
    color: number[];
    scale: number;
    drop: number; // downward speed while streaming from the body
}

export function install(api: ExtApi): void {
    // Toggle state by short name ("gun" = Projectile Gun, "urine" = Urine [G], "urineGun" = Urine Gun, ...).
    const S: Record<string, boolean> = {};
    function is(name: string): boolean {
        return !!S[name];
    }

    const projs: Proj[] = [];
    let heldProj: Proj | null = null;
    let gunDrawn = false;
    let lastFrame = -1;
    let lastHandT = 0;
    let lastR: number[] = [0, 0, 0];
    let lastL: number[] = [0, 0, 0];
    let rHandVel: number[] = [0, 0, 0];
    let lHandVel: number[] = [0, 0, 0];
    let prevPrimary = false;
    let orbitPhase = 0;
    let lastErr = "";

    const next: Record<string, number> = {};
    function due(key: string, interval: number, now: number): boolean {
        const t = next[key] || 0;
        if (now < t) return false;
        next[key] = now + interval;
        return true;
    }

    function logOnce(where: string, e: any) {
        if (lastErr === where) return;
        lastErr = where;
        try {
            console.error("[Seralyth] projectiles " + where + ":", e && e.stack ? e.stack : e);
        } catch (e2) {
            /* logging is best effort */
        }
    }

    function readVec(v: any): number[] {
        return [v.field("x").value, v.field("y").value, v.field("z").value];
    }
    function rnd(a: number, b: number): number {
        return a + Math.random() * (b - a);
    }
    function dist3(a: number[], b: number[]): number {
        const dx = a[0] - b[0];
        const dy = a[1] - b[1];
        const dz = a[2] - b[2];
        return Math.sqrt(dx * dx + dy * dy + dz * dz);
    }
    // Direction from a to b as a unit [x,y,z]; falls back to `fallback` when a == b.
    function dirTo(a: number[], b: number[], fallback: number[]): number[] {
        const dx = b[0] - a[0];
        const dy = b[1] - a[1];
        const dz = b[2] - a[2];
        const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (d < 1e-4) return fallback;
        return [dx / d, dy / d, dz / d];
    }
    function validRig(rig: any): boolean {
        if (rig == null) return false;
        try {
            if (rig.handle != null && rig.handle.isNull()) return false;
            return !api.playerIsLocal(rig);
        } catch (e) {
            return false;
        }
    }

    function spawnAt(p: number[], v: number[], scale: number, color: number[]): Proj | null {
        if (projs.length >= MAX_ACTIVE) return null;
        let go: any;
        try {
            go = api.createObject([p[0], p[1], p[2]], api.identityQuaternion, [scale, scale, scale], 0, color);
        } catch (e) {
            logOnce("spawn", e);
            return null;
        }
        // CreatePrimitive adds a SphereCollider; remove it at once so the spheres never push the
        // player, the menu or anything else around.
        try {
            const col = api.getComponent(go, api.Collider);
            if (col != null) {
                api.cm(col, "set_enabled").invoke(false);
                api.Destroy(col);
            }
        } catch (e) {
            /* collider cleanup is best effort */
        }
        const proj: Proj = { go, t: api.getTransform(go), pos: [p[0], p[1], p[2]], vel: [v[0], v[1], v[2]], born: api.getTime(), scale, held: false };
        projs.push(proj);
        return proj;
    }

    function releaseHeld() {
        if (heldProj != null) {
            heldProj.held = false;
            heldProj.born = api.getTime(); // full lifetime once thrown
            heldProj = null;
        }
    }

    function clearAll() {
        releaseHeld();
        for (const p of projs) {
            try {
                api.Destroy(p.go);
            } catch (e) {
                /* object already gone */
            }
        }
        projs.length = 0;
        if (gunDrawn) {
            gunDrawn = false;
            try {
                api.cleanupGun();
            } catch (e) {
                /* gun helpers are cosmetic */
            }
        }
    }

    function anyOn(): boolean {
        for (const k in S) if (S[k]) return true;
        return false;
    }

    // Push / launch / pull the local projectiles inside `radius` of `point`.
    //   "fling"    : away from the point, with a little lift
    //   "vertical" : straight up
    //   "bring"    : toward the point
    //   "pushDir"  : along `fwd`
    function pushNear(point: number[], radius: number, mode: string, now: number, strength: number, fwd?: number[]) {
        const r2 = radius * radius;
        for (let i = 0; i < projs.length; i++) {
            const p = projs[i];
            if (p.held) continue;
            const dx = p.pos[0] - point[0];
            const dy = p.pos[1] - point[1];
            const dz = p.pos[2] - point[2];
            const d2 = dx * dx + dy * dy + dz * dz;
            if (d2 > r2) continue;
            const d = Math.sqrt(d2);
            if (mode === "fling") {
                if (d < 0.05) {
                    p.vel[1] += strength;
                } else {
                    const k = strength / d;
                    p.vel[0] += dx * k;
                    p.vel[1] += dy * k + strength * 0.25;
                    p.vel[2] += dz * k;
                }
            } else if (mode === "vertical") {
                p.vel[1] += strength;
            } else if (mode === "bring") {
                if (d < 0.05) continue;
                const k = strength / d;
                p.vel[0] = -dx * k;
                p.vel[1] = -dy * k;
                p.vel[2] = -dz * k;
            } else if (mode === "pushDir" && fwd != null) {
                p.vel[0] += fwd[0] * strength;
                p.vel[1] += fwd[1] * strength;
                p.vel[2] += fwd[2] * strength;
            }
            p.born = Math.min(p.born, now - 0.01);
        }
    }

    const BODY: BodyKind[] = [
        { name: "urine", key: "Projectiles.Urine", color: [1, 0.9, 0.15, 1], scale: 0.055, drop: -2.5 },
        { name: "feces", key: "Projectiles.Feces", color: [0.45, 0.28, 0.12, 1], scale: 0.075, drop: -1.5 },
        { name: "period", key: "Projectiles.Period", color: [0.8, 0.05, 0.05, 1], scale: 0.045, drop: -1.8 },
        { name: "semen", key: "Projectiles.Semen", color: [0.97, 0.97, 0.95, 1], scale: 0.045, drop: -1.2 },
        { name: "vomit", key: "Projectiles.Vomit", color: [0.55, 0.75, 0.2, 1], scale: 0.065, drop: -2.0 },
        { name: "spit", key: "Projectiles.Spit", color: [0.75, 0.9, 1, 1], scale: 0.035, drop: 0.4 }
    ];
    const BODY_GUN_KEYS: Record<string, string> = {
        urineGun: "Projectiles.UrineGun",
        fecesGun: "Projectiles.FecesGun",
        periodGun: "Projectiles.PeriodGun",
        semenGun: "Projectiles.SemenGun",
        vomitGun: "Projectiles.VomitGun",
        spitGun: "Projectiles.SpitGun"
    };

    // Gun-style toggles: hold right Grip to show the gun, hold Trigger to fire.
    const GUN_MODES = [
        "gun",
        "giveGun",
        "laserEyesGun",
        "urineGun",
        "fecesGun",
        "periodGun",
        "semenGun",
        "vomitGun",
        "spitGun",
        "particleGun",
        "impactEffectGun",
        "flingZone",
        "flingGun",
        "protectGun",
        "flingVerticalGun",
        "bringGun",
        "pushGun"
    ];

    function moveAll(now: number, dt: number, bodyPos: number[]) {
        for (let i = projs.length - 1; i >= 0; i--) {
            const p = projs[i];
            if (p.held) continue;
            const age = now - p.born;
            if (age > LIFETIME || p.pos[1] < -80) {
                try {
                    api.Destroy(p.go);
                } catch (e) {
                    /* object already gone */
                }
                projs.splice(i, 1);
                continue;
            }
            if (p.orbit != null) {
                const o = p.orbit;
                o.angle += o.speed * dt;
                p.pos[0] = bodyPos[0] + Math.cos(o.angle) * o.radius;
                p.pos[1] = bodyPos[1] + o.height;
                p.pos[2] = bodyPos[2] + Math.sin(o.angle) * o.radius;
            } else {
                p.vel[1] += GRAVITY * dt;
                p.pos[0] += p.vel[0] * dt;
                p.pos[1] += p.vel[1] * dt;
                p.pos[2] += p.vel[2] * dt;
            }
            try {
                api.cm(p.t, "set_position").invoke([p.pos[0], p.pos[1], p.pos[2]]);
            } catch (e) {
                logOnce("move", e);
            }
        }
    }

    function tick(): void {
        try {
            const frame = api.getFrame();
            if (frame === lastFrame) return; // every toggle in this module shares one tick per frame
            lastFrame = frame;
            const now = api.getTime();
            const dt = Math.min(0.05, Math.max(0, api.getDeltaTime()));
            const inp = api.inputs();

            const rightPos = readVec(api.getPos(api.rightHandTransform));
            const rightFwd = readVec(api.getFwd(api.rightHandTransform));
            const leftPos = readVec(api.getPos(api.leftHandTransform));
            const leftFwd = readVec(api.getFwd(api.leftHandTransform));
            const headT = api.getTransform(api.GorillaTagger);
            const headPos = readVec(api.getPos(headT));
            const headFwd = readVec(api.getFwd(headT));
            const bodyPos = readVec(api.getPos(api.getTransform(api.bodyCollider)));

            if (lastHandT > 0 && now > lastHandT) {
                const hdt = now - lastHandT;
                if (hdt >= 0.008) {
                    rHandVel = [(rightPos[0] - lastR[0]) / hdt, (rightPos[1] - lastR[1]) / hdt, (rightPos[2] - lastR[2]) / hdt];
                    lHandVel = [(leftPos[0] - lastL[0]) / hdt, (leftPos[1] - lastL[1]) / hdt, (leftPos[2] - lastL[2]) / hdt];
                    lastHandT = now;
                    lastR = rightPos;
                    lastL = leftPos;
                }
            } else {
                lastHandT = now;
                lastR = rightPos;
                lastL = leftPos;
            }

            const primaryEdge = !!inp.rightPrimary && !prevPrimary;
            prevPrimary = !!inp.rightPrimary;

            // --- Gun (shared by all gun-style toggles) ---
            let showGun = false;
            for (let i = 0; i < GUN_MODES.length; i++) {
                if (is(GUN_MODES[i])) {
                    showGun = true;
                    break;
                }
            }
            showGun = showGun && !!inp.rightGrab;
            let gunPoint: number[] | null = null;
            let gunRig: any = null;
            let gunFwd = rightFwd;
            if (showGun) {
                gunDrawn = true;
                const gun = api.renderGun();
                if (gun != null && gun.ray != null) {
                    try {
                        gunPoint = readVec(gun.ray.method("get_point").invoke());
                        gunRig = api.getComponentInParent(gun.ray.method("get_collider").invoke(), api.VRRig);
                        if (!validRig(gunRig)) gunRig = null;
                    } catch (e) {
                        gunPoint = null;
                        gunRig = null;
                    }
                }
                if (gunPoint == null) {
                    gunPoint = [rightPos[0] + rightFwd[0] * 18, rightPos[1] + rightFwd[1] * 18, rightPos[2] + rightFwd[2] * 18];
                }
                gunFwd = dirTo(rightPos, gunPoint, rightFwd);
            } else if (gunDrawn) {
                gunDrawn = false;
                api.cleanupGun();
            }
            const firing = showGun && !!inp.rightTrigger && gunPoint != null;

            // --- Grab Projectile [G] ---
            if (is("grab")) {
                if (inp.rightGrab) {
                    if (heldProj == null) {
                        heldProj = spawnAt(rightPos, [0, 0, 0], 0.11, SNOW);
                        if (heldProj != null) heldProj.held = true;
                    }
                    if (heldProj != null) {
                        heldProj.pos = [rightPos[0], rightPos[1], rightPos[2]];
                        heldProj.vel = [rHandVel[0], rHandVel[1], rHandVel[2]];
                        try {
                            api.cm(heldProj.t, "set_position").invoke([rightPos[0], rightPos[1], rightPos[2]]);
                        } catch (e) {
                            logOnce("grab", e);
                        }
                    }
                } else {
                    releaseHeld();
                }
            }

            // --- Projectile Spam [G] / Laser Spam [G] / Laser Eyes [G] ---
            if (is("spam") && inp.rightGrab && due("spam", 0.06, now)) {
                spawnAt(rightPos, [rightFwd[0] * 22 + rnd(-2, 2), rightFwd[1] * 22 + rnd(-2, 2), rightFwd[2] * 22 + rnd(-2, 2)], 0.09, SNOW);
            }
            if (is("laserSpam") && inp.rightGrab && due("laserSpam", 0.05, now)) {
                spawnAt([headPos[0] + headFwd[0] * 0.3, headPos[1] + headFwd[1] * 0.3, headPos[2] + headFwd[2] * 0.3], [headFwd[0] * 45, headFwd[1] * 45, headFwd[2] * 45], 0.035, LASER);
            }
            if (is("laserEyes") && inp.rightGrab && due("laserEyes", 0.05, now)) {
                const dir = dirTo(headPos, gunPoint != null ? gunPoint : [headPos[0] + headFwd[0] * 20, headPos[1] + headFwd[1] * 20, headPos[2] + headFwd[2] * 20], headFwd);
                spawnAt([headPos[0] + dir[0] * 0.3, headPos[1] + dir[1] * 0.3, headPos[2] + dir[2] * 0.3], [dir[0] * 48, dir[1] * 48, dir[2] * 48], 0.035, LASER);
            }

            // --- Body streams: Urine/Feces/Period/Semen/Vomit/Spit [G] ---
            for (let i = 0; i < BODY.length; i++) {
                const b = BODY[i];
                if (is(b.name) && inp.rightGrab && due(b.name, 0.07, now)) {
                    spawnAt(
                        [bodyPos[0] + rnd(-0.12, 0.12), bodyPos[1] - 0.25 + rnd(-0.1, 0.1), bodyPos[2] + rnd(-0.12, 0.12)],
                        [rightFwd[0] * 1.8 + rnd(-0.6, 0.6), b.drop + rnd(-0.5, 0.5), rightFwd[2] * 1.8 + rnd(-0.6, 0.6)],
                        b.scale,
                        b.color
                    );
                }
            }

            // --- Projectile Gun / Give Projectile Spam Gun ---
            if ((is("gun") || is("giveGun")) && firing && due("gun", 0.075, now)) {
                const dir = dirTo(rightPos, gunPoint!, gunFwd);
                spawnAt([rightPos[0] + dir[0] * 0.15, rightPos[1] + dir[1] * 0.15, rightPos[2] + dir[2] * 0.15], [dir[0] * 28, dir[1] * 28, dir[2] * 28], 0.09, SNOW);
            }

            // --- Laser Eyes Gun ---
            if (is("laserEyesGun") && firing && due("laserEyesGun", 0.05, now)) {
                let src = headPos;
                let target = gunPoint!;
                if (gunRig != null) {
                    // Player under the gun: lasers come out of that player's position toward you.
                    try {
                        src = readVec(api.getPos(api.getTransform(gunRig)));
                    } catch (e) {
                        src = headPos;
                    }
                    target = headPos;
                }
                const dir = dirTo(src, target, headFwd);
                spawnAt([src[0] + dir[0] * 0.3, src[1] + dir[1] * 0.3, src[2] + dir[2] * 0.3], [dir[0] * 48, dir[1] * 48, dir[2] * 48], 0.035, LASER);
            }

            // --- Body Gun mods ---
            for (let i = 0; i < BODY.length; i++) {
                const b = BODY[i];
                const gunName = b.name + "Gun";
                if (!is(gunName) || !firing || !due(gunName, 0.06, now)) continue;
                if (gunRig != null) {
                    let src = rightPos;
                    try {
                        src = readVec(api.getPos(api.getTransform(gunRig)));
                    } catch (e) {
                        src = rightPos;
                    }
                    const dir = dirTo(src, headPos, gunFwd);
                    spawnAt([src[0], src[1], src[2]], [dir[0] * 14, dir[1] * 14, dir[2] * 14], b.scale, b.color);
                } else {
                    const dir = dirTo(rightPos, gunPoint!, gunFwd);
                    spawnAt([rightPos[0] + dir[0] * 0.15, rightPos[1] + dir[1] * 0.15, rightPos[2] + dir[2] * 0.15], [dir[0] * 22, dir[1] * 22, dir[2] * 22], b.scale, b.color);
                }
            }

            // --- Projectile Rain / Hail / Fountain / Orbit / Aura ---
            if (is("rain") && due("rain", 0.1, now)) {
                spawnAt([bodyPos[0] + rnd(-7, 7), bodyPos[1] + rnd(8, 11), bodyPos[2] + rnd(-7, 7)], [rnd(-1, 1), -22, rnd(-1, 1)], 0.1, SNOW);
            }
            if (is("hail") && due("hail", 0.06, now)) {
                spawnAt([bodyPos[0] + rnd(-8, 8), bodyPos[1] + rnd(9, 11), bodyPos[2] + rnd(-8, 8)], [rnd(-2, 2), -45, rnd(-2, 2)], 0.08, [0.8, 0.95, 1, 1]);
            }
            if (is("fountain") && due("fountain", 0.08, now)) {
                spawnAt([bodyPos[0] + rnd(-0.3, 0.3), bodyPos[1] + 0.8, bodyPos[2] + rnd(-0.3, 0.3)], [rnd(-4, 4), 10 + rnd(0, 4), rnd(-4, 4)], 0.09, SNOW);
            }
            if (is("posFountain") && firing && due("posFountain", 0.08, now)) {
                spawnAt([gunPoint![0], gunPoint![1] + 0.05, gunPoint![2]], [rnd(-5, 5), 10 + rnd(0, 5), rnd(-5, 5)], 0.09, SNOW);
            }
            if (is("orbit") && due("orbit", 0.3, now)) {
                orbitPhase += 0.5;
                if (orbitPhase > Math.PI * 2) orbitPhase -= Math.PI * 2;
                const radius = 2.2;
                const o = spawnAt([bodyPos[0] + Math.cos(orbitPhase) * radius, bodyPos[1] + 0.7, bodyPos[2] + Math.sin(orbitPhase) * radius], [0, 0, 0], 0.09, SNOW);
                if (o != null) o.orbit = { angle: orbitPhase, radius, height: 0.7 + rnd(-0.2, 0.2), speed: 1.5 };
            }
            if (is("aura") && due("aura", 0.12, now)) {
                const a = rnd(0, Math.PI * 2);
                const r = rnd(1.4, 2.6);
                spawnAt([bodyPos[0] + Math.cos(a) * r, bodyPos[1] + rnd(0.2, 2.2), bodyPos[2] + Math.sin(a) * r], [rnd(-0.3, 0.3), rnd(-0.25, 0.2), rnd(-0.3, 0.3)], 0.08, SNOW);
            }

            // --- Impact Spam [G] / Impact Orbit [G] (same catalog key Projectiles.ImpactSpam) ---
            if (is("impact") && showGun && due("impact", 0.06, now)) {
                spawnAt([gunPoint![0], gunPoint![1], gunPoint![2]], [rnd(-3, 3), rnd(-3, 3), rnd(-3, 3)], 0.05, SNOW);
            }

            // --- Snowball Particle Gun / Snowball Impact Effect Gun ---
            if (is("particleGun") && firing && due("particleGun", 0.1, now)) {
                for (let k = 0; k < 5; k++) {
                    spawnAt([gunPoint![0] + rnd(-0.15, 0.15), gunPoint![1] + rnd(-0.15, 0.15), gunPoint![2] + rnd(-0.15, 0.15)], [rnd(-1.5, 1.5), rnd(-1.5, 1.5), rnd(-1.5, 1.5)], 0.03, [0.95, 0.97, 1, 1]);
                }
            }
            if (is("impactEffectGun") && firing && due("impactEffectGun", 0.08, now)) {
                for (let k = 0; k < 6; k++) {
                    spawnAt([gunPoint![0], gunPoint![1], gunPoint![2]], [rnd(-6, 6), rnd(-6, 6), rnd(-6, 6)], 0.035, SNOW);
                }
            }

            // --- Snowball Punch Mod: snowballs pop out when your hand touches another player's hand ---
            if (is("punch") && due("punch", 0.12, now)) {
                const count = api.rigCount();
                for (let i = 0; i < count && projs.length < MAX_ACTIVE; i++) {
                    const rig = api.rigAt(i);
                    if (!validRig(rig)) continue;
                    let rh: number[] | null = null;
                    let lh: number[] | null = null;
                    try {
                        const rt = rig.field("rightHandTransform").value;
                        const lt = rig.field("leftHandTransform").value;
                        if (rt != null) rh = readVec(api.getPos(rt));
                        if (lt != null) lh = readVec(api.getPos(lt));
                    } catch (e) {
                        continue;
                    }
                    const hands = [
                        { pos: rightPos, fwd: rightFwd },
                        { pos: leftPos, fwd: leftFwd }
                    ];
                    for (let h = 0; h < hands.length; h++) {
                        const hand = hands[h];
                        let target: number[] | null = null;
                        if (rh != null && dist3(hand.pos, rh) < 0.3) target = rh;
                        else if (lh != null && dist3(hand.pos, lh) < 0.3) target = lh;
                        if (target == null) continue;
                        const dir = dirTo(hand.pos, target, hand.fwd);
                        spawnAt(hand.pos, [dir[0] * 16, dir[1] * 16, dir[2] * 16], 0.09, SNOW);
                    }
                }
            }

            // --- Snowball Boxing: alternating snowballs from both fists while a trigger is held ---
            if (is("boxing") && (inp.leftTrigger || inp.rightTrigger) && due("boxing", 0.18, now)) {
                const useLeft = ((next.boxingSide = (next.boxingSide || 0) + 1) & 1) === 0;
                const p = useLeft ? leftPos : rightPos;
                const f = useLeft ? leftFwd : rightFwd;
                spawnAt([p[0] + f[0] * 0.15, p[1] + f[1] * 0.15, p[2] + f[2] * 0.15], [f[0] * 22, f[1] * 22, f[2] * 22], 0.1, SNOW);
            }

            // --- Snowball Dash [A] / Snowball High Jump: A button (right primary) ---
            if (is("dash") && primaryEdge && due("dash", 0.5, now)) {
                const v = readVec(api.getVel());
                api.setVel([v[0] + headFwd[0] * 8, v[1] + Math.max(2, headFwd[1] * 8), v[2] + headFwd[2] * 8]);
                spawnAt([bodyPos[0], bodyPos[1] - 0.4, bodyPos[2]], [headFwd[0] * 4, -2, headFwd[2] * 4], 0.1, SNOW);
            }
            if (is("highJump") && primaryEdge && due("highJump", 0.5, now)) {
                const v = readVec(api.getVel());
                if (v[1] < 3) api.setVel([v[0], 9, v[2]]);
                spawnAt([bodyPos[0], bodyPos[1] - 0.4, bodyPos[2]], [0, -3, 0], 0.1, SNOW);
            }

            // --- Snowball Fling Zone [G] / Fling Gun / Protect Gun / Fling Vertical Gun / Bring Gun / Push Gun ---
            if (is("flingZone") && firing && due("flingZone", 0.05, now)) {
                pushNear(gunPoint!, 5, "fling", now, 12);
            }
            if (is("flingGun") && firing && due("flingGun", 0.05, now)) {
                pushNear(gunPoint!, 5, "fling", now, 13);
            }
            if (is("protectGun") && firing && due("protectGun", 0.05, now)) {
                pushNear(gunPoint!, 4, "fling", now, 10);
            }
            if (is("flingVerticalGun") && firing && due("flingVerticalGun", 0.05, now)) {
                pushNear(gunPoint!, 5, "vertical", now, 12);
            }
            if (is("bringGun") && firing && due("bringGun", 0.05, now)) {
                pushNear(gunPoint!, 6, "bring", now, 14);
            }
            if (is("pushGun") && firing && due("pushGun", 0.05, now)) {
                pushNear(gunPoint!, 6, "pushDir", now, 14, gunFwd);
            }

            // --- Snowball Fling All [T] / Fling Vertical All [T] / Protect All / Safety Bubble ---
            if (is("flingAll") && due("flingAll", 0.12, now)) {
                pushNear(bodyPos, 14, "fling", now, 13);
            }
            if (is("flingVerticalAll") && due("flingVerticalAll", 0.15, now)) {
                pushNear(bodyPos, 14, "vertical", now, 12);
            }
            if (is("protectAll") && due("protectAll", 0.12, now)) {
                pushNear(bodyPos, 3.5, "fling", now, 10);
            }
            if (is("bubble")) {
                pushNear(bodyPos, 1.35, "fling", now, 7);
            }

            // --- Move / age every sphere ---
            moveAll(now, dt, bodyPos);
        } catch (e) {
            logOnce("tick", e);
        }
    }

    // Toggle helper: every projectile toggle shares `tick`. When the last toggle of this module
    // goes off, the local spheres and the gun pointer are removed.
    function tog(name: string, onEnable?: () => void, onDisable?: () => void): any {
        const apply = (on: boolean) => {
            try {
                if (on) {
                    S[name] = true;
                    if (onEnable) onEnable();
                } else {
                    S[name] = false;
                    if (onDisable) onDisable();
                    if (!anyOn()) clearAll();
                }
            } catch (e) {
                logOnce("toggle " + name, e);
            }
        };
        return { enable: () => apply(true), disable: () => apply(false), tick };
    }

    // --- Registration (catalog keys from seralyth_buttons.ts) ---
    // [G] mods that use right Grip directly.
    api.reg("Projectiles.GrabProjectile", tog("grab"));
    api.reg("Projectiles.ProjectileSpam", tog("spam"));
    api.reg("Projectiles.LazerSpam", tog("laserSpam"));
    api.reg("Projectiles.LazerEyes", tog("laserEyes"));
    api.reg("Projectiles.ImpactSpam", tog("impact")); // covers "Impact Spam [G]" and "Impact Orbit [G]"
    for (let i = 0; i < BODY.length; i++) api.reg(BODY[i].key, tog(BODY[i].name));

    // Gun-style mods (Grip shows the gun, Trigger fires at the aim point).
    api.reg("Projectiles.ProjectileGun", tog("gun"));
    api.reg("Projectiles.GiveProjectileSpamGun", tog("giveGun"));
    api.reg("Projectiles.LazerEyesGun", tog("laserEyesGun"));
    for (const n in BODY_GUN_KEYS) api.reg(BODY_GUN_KEYS[n], tog(n));
    api.reg("Projectiles.SnowballParticleGun", tog("particleGun"));
    api.reg("Projectiles.SnowballImpactEffectGun", tog("impactEffectGun"));
    api.reg("Projectiles.SnowballFlingZone", tog("flingZone"));
    api.reg("Projectiles.SnowballFlingGun", tog("flingGun"));
    api.reg("Projectiles.SnowballProtectGun", tog("protectGun"));
    api.reg("Projectiles.SnowballFlingVerticalGun", tog("flingVerticalGun"));
    api.reg("Projectiles.SnowballBringGun", tog("bringGun"));
    api.reg("Projectiles.SnowballPushGun", tog("pushGun"));

    // Continuous spawners.
    api.reg("Projectiles.ProjectileRain", tog("rain"));
    api.reg("Projectiles.ProjectileHail", tog("hail"));
    api.reg("Projectiles.ProjectileFountain", tog("fountain"));
    api.reg("Projectiles.ProjectilePositionalFountain", tog("posFountain"));
    api.reg("Projectiles.ProjectileOrbit", tog("orbit"));
    api.reg("Projectiles.ProjectileAura", tog("aura"));

    // Self snowball mods.
    api.reg("Projectiles.SnowballPunchMod", tog("punch"));
    api.reg("Projectiles.SnowballBoxing", tog("boxing"));
    api.reg("Projectiles.SnowballDash", tog("dash"));
    api.reg("Projectiles.SnowballHighJump", tog("highJump"));

    // Fling / protect / bring / push the local projectiles.
    api.reg("Projectiles.SnowballFlingAll", tog("flingAll"));
    api.reg("Projectiles.SnowballFlingVerticalAll", tog("flingVerticalAll"));
    api.reg("Projectiles.SnowballProtectAll", tog("protectAll"));
    api.reg("Projectiles.SnowballSafetyBubble", tog("bubble"));

    // Catalog off-keys that do not match an on-key above.
    api.reg("λ:() => Projectiles.previousGripHeld.Clear()", { disable: () => releaseHeld() });
    api.reg("Projectiles.DisableProjectilePositionalFountain", {
        disable: () => {
            S["posFountain"] = false;
            if (!anyOn()) clearAll();
        }
    });
    api.reg("Projectiles.DisableSnowballFlingZone", {
        disable: () => {
            S["flingZone"] = false;
            if (!anyOn()) clearAll();
        }
    });
}
