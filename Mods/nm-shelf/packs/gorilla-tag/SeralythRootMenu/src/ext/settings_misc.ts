// Extension module: settings categories (Fun Settings, Advantage Settings, Overpowered Settings,
// Safety Settings, Friend Settings, Soundboard Settings, Keybind Settings, Rebind Settings,
// Detected Settings, Projectile Settings, Room Settings, Patreon Settings, Plugin Settings).
//
// What is real in this module: the "Projectile Settings" group. It is a self-contained,
// client-side (you-only) projectile shooter built from Unity primitives:
//   - "Shoot Projectiles": while enabled, hold Grip on your right hand (or left hand too when
//     "Left Handed Projectiles" / "Both Handed Projectiles" is on) to launch the selected
//     projectile forward from that hand.
//   - The other registered settings change real properties of those shots: preset ("Change
//     Projectile"), random preset / random direction / random color, hand rules, shoot speed,
//     hand velocity, rainbow / custom color, forced preset index, fire delay, growing-snowball
//     size and growth factor.
// The remaining categories in this file only configure Seralyth systems that do not exist in
// this Quest runtime (soundboard, keybinds/rebinds, friends, anti-report, FPS/ping spoofing, tag
// advantages, bugs/blocks/entities, lag/kick, voice, plugins, reconnect timing), so those
// buttons stay unregistered instead of being faked. "Friend Sided Projectiles", "Friend
// Projectile Scale", "Client Sided Projectiles" and "Disable Snowball Impact Effect" are also
// left out: this local shooter is not networked, so they would have nothing real to change.
import { ExtApi } from "./api";

interface ProjPreset {
    name: string;
    color: number[];
    scale: number;
    growing: boolean;
}

// Presets shown by "Change Projectile". Each one is the sphere color + size used by the local
// shooter; "Growing Snowball" uses the snowball size / multiplication settings below.
const PRESETS: ProjPreset[] = [
    { name: "Snowball", color: [1, 1, 1, 1], scale: 0.12, growing: false },
    { name: "Growing Snowball", color: [0.95, 0.97, 1, 1], scale: 0.1, growing: true },
    { name: "Water Balloon", color: [0.2, 0.5, 1, 1], scale: 0.13, growing: false },
    { name: "Ice Cream Scoop", color: [1, 0.6, 0.8, 1], scale: 0.12, growing: false },
    { name: "Ice Cream", color: [0.95, 0.82, 0.6, 1], scale: 0.13, growing: false },
    { name: "Walnut", color: [0.5, 0.33, 0.16, 1], scale: 0.1, growing: false },
    { name: "Pumpkin", color: [1, 0.5, 0.05, 1], scale: 0.16, growing: false },
    { name: "Apple", color: [0.9, 0.1, 0.1, 1], scale: 0.11, growing: false }
];

// Seralyth Projectiles.ShootStrengthTypes / ShootStrengthNames (same order and values).
const SHOOT_SPEED_VALUES = [9.72, 19.44, 38.88, 200, 1000000];
const SHOOT_SPEED_NAMES = ["Slow", "Medium", "Fast", "Ultra Fast", "Instant"];

const DEFAULT_DELAY = 0.15; // seconds between shots while "Change Projectile Delay" is Default
const MAX_ACTIVE = 80;
const LIFETIME = 6; // seconds before a projectile is removed
const GRAVITY = -9.81;

export function install(api: ExtApi): void {
    // --- Projectile Settings state ---
    let shootOn = false;
    let projMode = 0;
    let randomProjectile = false;
    let randomDirection = false;
    let randomColor = false;
    let alternateHand = false;
    let alternateLeft = false;
    let leftHanded = false;
    let bothHanded = false;
    let shootSpeedIndex = 1; // "Medium"
    let includeHandVelocity = false;
    let rainbowOn = false;
    let hardRainbowOn = false;
    let projR = 10; // RedProj 0..10 (Seralyth defaults 10 / 5 / 0)
    let projG = 5;
    let projB = 0;
    let customColor = false;
    let overrideIndex = false;
    let targetIndex = 0; // shown as 1..16 like Seralyth
    let delayIndex = -1; // -1 = Default, 0..20 = index / 20 seconds
    let snowballSizeIndex = 5; // 0..5, shown as 1..6
    let snowballMult = 1; // 1..5

    let nextShot = 0;
    let lastFrame = -1;
    let lastHandT = 0;
    let handVelL: number[] = [0, 0, 0];
    let handVelR: number[] = [0, 0, 0];
    let lastHandL: number[] | null = null;
    let lastHandR: number[] | null = null;
    let lastErr = "";

    interface Proj {
        go: any;
        t: any;
        pos: number[];
        vel: number[];
        born: number;
        scale: number;
        growRate: number;
    }
    const active: Proj[] = [];

    function logOnce(where: string, e: any) {
        if (lastErr === where) return;
        lastErr = where;
        try {
            console.error("[Seralyth] settings_misc " + where + ":", e && e.stack ? e.stack : e);
        } catch (e2) {
            /* logging is best effort */
        }
    }

    function wrapInt(v: number, min: number, max: number): number {
        const n = max - min + 1;
        return ((((v - min) % n) + n) % n) + min;
    }
    function rnd(a: number, b: number): number {
        return a + Math.random() * (b - a);
    }
    function rndInt(a: number, b: number): number {
        return Math.floor(rnd(a, b + 1));
    }
    function readVec(v: any): number[] {
        return [v.field("x").value, v.field("y").value, v.field("z").value];
    }
    function hsvToRgb(h: number, s: number, v: number): number[] {
        const i = Math.floor(h * 6);
        const f = h * 6 - i;
        const p = v * (1 - s);
        const q = v * (1 - f * s);
        const t = v * (1 - (1 - f) * s);
        switch (i % 6) {
            case 0:
                return [v, t, p, 1];
            case 1:
                return [q, v, p, 1];
            case 2:
                return [p, v, t, 1];
            case 3:
                return [p, q, v, 1];
            case 4:
                return [t, p, v, 1];
            default:
                return [v, p, q, 1];
        }
    }

    // Same rules as Seralyth Projectiles.CalculateProjectileColor, starting from the preset color.
    function pickColor(preset: ProjPreset): number[] {
        let c = preset.color.slice();
        if (randomColor) c = [Math.random(), Math.random(), Math.random(), 1];
        if (rainbowOn) c = hsvToRgb((api.getFrame() / 180) % 1, 1, 1);
        if (hardRainbowOn) {
            const raw = hsvToRgb((api.getFrame() / 180) % 1, 1, 1);
            c = [Math.floor(raw[0] * 2) / 2, Math.floor(raw[1] * 2) / 2, Math.floor(raw[2] * 2) / 2, 1];
        }
        if (customColor) c = [projR / 10, projG / 10, projB / 10, 1];
        return c;
    }

    function trackHands(now: number) {
        const dt = now - lastHandT;
        if (dt < 0.01) return;
        try {
            const l = readVec(api.getPos(api.leftHandTransform));
            const r = readVec(api.getPos(api.rightHandTransform));
            if (lastHandL != null) {
                handVelL = [(l[0] - lastHandL[0]) / dt, (l[1] - lastHandL[1]) / dt, (l[2] - lastHandL[2]) / dt];
            }
            if (lastHandR != null) {
                handVelR = [(r[0] - lastHandR[0]) / dt, (r[1] - lastHandR[1]) / dt, (r[2] - lastHandR[2]) / dt];
            }
            lastHandL = l;
            lastHandR = r;
            lastHandT = now;
        } catch (e) {
            /* hand transforms are not ready yet */
        }
    }

    function shootFrom(fromLeft: boolean, now: number) {
        if (active.length >= MAX_ACTIVE) return;
        let useLeft = fromLeft;
        if (alternateHand) {
            alternateLeft = !alternateLeft;
            useLeft = alternateLeft;
        }
        const hand = useLeft ? api.leftHandTransform : api.rightHandTransform;
        const pos = readVec(api.getPos(hand));

        let idx = projMode;
        if (randomProjectile) idx = rndInt(0, PRESETS.length - 1);
        if (overrideIndex) idx = targetIndex % PRESETS.length;
        const preset = PRESETS[wrapInt(idx, 0, PRESETS.length - 1)];

        let vel: number[];
        if (randomDirection) {
            vel = [rnd(-100, 100), rnd(-100, 100), rnd(-100, 100)];
        } else if (includeHandVelocity) {
            vel = (useLeft ? handVelL : handVelR).slice();
        } else {
            const fwd = readVec(api.getFwd(hand));
            const strength = SHOOT_SPEED_VALUES[shootSpeedIndex];
            vel = [fwd[0] * strength, fwd[1] * strength, fwd[2] * strength];
        }

        const color = pickColor(preset);
        let scale = preset.scale;
        let growRate = 0;
        if (preset.growing) {
            scale = 0.04 * (snowballSizeIndex + 1);
            growRate = 0.03 * snowballMult * (snowballSizeIndex + 1);
        }

        let go: any;
        try {
            go = api.createObject([pos[0], pos[1], pos[2]], api.identityQuaternion, [scale, scale, scale], 0, color);
        } catch (e) {
            logOnce("spawn", e);
            return;
        }
        // CreatePrimitive adds a SphereCollider; remove it at once so projectiles never push the
        // player or the menu around.
        try {
            const col = api.getComponent(go, api.Collider);
            if (col != null) {
                api.cm(col, "set_enabled").invoke(false);
                api.Destroy(col);
            }
        } catch (e) {
            /* collider cleanup is best effort */
        }
        active.push({ go, t: api.getTransform(go), pos, vel, born: now, scale, growRate });
    }

    function moveProjectiles(now: number) {
        const dt = Math.min(0.05, Math.max(0, api.getDeltaTime()));
        for (let i = active.length - 1; i >= 0; i--) {
            const p = active[i];
            const age = now - p.born;
            if (age > LIFETIME || p.pos[1] < -60) {
                try {
                    api.Destroy(p.go);
                } catch (e) {
                    /* object already gone */
                }
                active.splice(i, 1);
                continue;
            }
            p.vel[1] += GRAVITY * dt;
            p.pos[0] += p.vel[0] * dt;
            p.pos[1] += p.vel[1] * dt;
            p.pos[2] += p.vel[2] * dt;
            try {
                api.cm(p.t, "set_position").invoke([p.pos[0], p.pos[1], p.pos[2]]);
                if (p.growRate > 0) {
                    const s = Math.min(0.8, p.scale + p.growRate * age);
                    api.cm(p.t, "set_localScale").invoke([s, s, s]);
                }
            } catch (e) {
                logOnce("move", e);
            }
        }
    }

    function projTick() {
        try {
            const frame = api.getFrame();
            if (frame === lastFrame) return; // several enabled toggles share this tick; run once a frame
            lastFrame = frame;
            const now = api.getTime();
            trackHands(now);
            if (shootOn) {
                const inp = api.inputs();
                const fireL = (leftHanded || bothHanded) && !!inp.leftGrab;
                const fireR = !!inp.rightGrab;
                if ((fireL || fireR) && now >= nextShot && active.length < MAX_ACTIVE) {
                    const delay = delayIndex < 0 ? DEFAULT_DELAY : delayIndex / 20;
                    if (fireR) shootFrom(false, now);
                    if (fireL && active.length < MAX_ACTIVE) shootFrom(true, now);
                    nextShot = now + delay;
                }
            }
            moveProjectiles(now);
        } catch (e) {
            logOnce("tick", e);
        }
    }

    // Toggle helper: every projectile toggle carries the shared tick so flying projectiles keep
    // moving (and fire) while any of them is on.
    function toggle(set: (on: boolean) => void): any {
        const apply = (on: boolean) => {
            try {
                set(on);
            } catch (e) {
                logOnce("toggle", e);
            }
        };
        return { enable: () => apply(true), disable: () => apply(false), tick: projTick };
    }

    // --- Projectile Settings: the real handlers ---
    api.reg("Shoot Projectiles", { enable: () => (shootOn = true), disable: () => (shootOn = false), tick: projTick });
    api.reg("Random Projectile", toggle((on) => (randomProjectile = on)));
    api.reg("Random Direction", toggle((on) => (randomDirection = on)));
    api.reg("Random Color", toggle((on) => (randomColor = on)));
    api.reg("Alternate Projectile Hand", toggle((on) => (alternateHand = on)));
    api.reg("Left Handed Projectiles", toggle((on) => (leftHanded = on)));
    api.reg("Both Handed Projectiles", toggle((on) => (bothHanded = on)));
    api.reg("Include Hand Velocity", toggle((on) => (includeHandVelocity = on)));
    api.reg("Rainbow Projectiles", toggle((on) => (rainbowOn = on)));
    api.reg("Hard Rainbow Projectiles", toggle((on) => (hardRainbowOn = on)));
    api.reg("Custom Colored Projectiles", toggle((on) => (customColor = on)));
    api.reg(["λ:() => IndexPatch.enabled = true", "λ:() => IndexPatch.enabled = false"], toggle((on) => (overrideIndex = on)));

    api.reg("Change Projectile", {
        cycle: (dir: number) => {
            projMode = wrapInt(projMode + dir, 0, PRESETS.length - 1);
        },
        text: () => PRESETS[wrapInt(projMode, 0, PRESETS.length - 1)].name
    });
    api.reg("Change Shoot Speed", {
        cycle: (dir: number) => {
            shootSpeedIndex = wrapInt(shootSpeedIndex + dir, 0, SHOOT_SPEED_NAMES.length - 1);
        },
        text: () => SHOOT_SPEED_NAMES[shootSpeedIndex]
    });
    api.reg("RedProj", {
        cycle: (dir: number) => {
            projR = wrapInt(projR + dir, 0, 10);
        },
        text: () => String(projR)
    });
    api.reg("GreenProj", {
        cycle: (dir: number) => {
            projG = wrapInt(projG + dir, 0, 10);
        },
        text: () => String(projG)
    });
    api.reg("BlueProj", {
        cycle: (dir: number) => {
            projB = wrapInt(projB + dir, 0, 10);
        },
        text: () => String(projB)
    });
    api.reg("Change Projectile Index", {
        cycle: (dir: number) => {
            targetIndex = wrapInt(targetIndex + dir, 0, 15);
        },
        text: () => String(targetIndex + 1)
    });
    api.reg("Change Projectile Delay", {
        cycle: (dir: number) => {
            delayIndex = wrapInt(delayIndex + dir, -1, 20);
        },
        text: () => (delayIndex < 0 ? "Default" : String(delayIndex / 20))
    });
    api.reg("Change Snowball Size", {
        cycle: (dir: number) => {
            snowballSizeIndex = wrapInt(snowballSizeIndex + dir, 0, 5);
        },
        text: () => String(snowballSizeIndex + 1)
    });
    api.reg("Random Growing Snowball Size", {
        click: () => {
            snowballSizeIndex = rndInt(0, 5);
            api.sendNotification(
                `<color=grey>[</color><color=green>SETTING</color><color=grey>]</color> Snowball Size <color=grey>[</color><color=green>${snowballSizeIndex + 1}</color><color=grey>]</color>`,
                false,
                4
            );
        }
    });
    api.reg("Change Snowball Multiplication Factor", {
        cycle: (dir: number) => {
            snowballMult = wrapInt(snowballMult + dir, 1, 5);
        },
        text: () => String(snowballMult)
    });
}
