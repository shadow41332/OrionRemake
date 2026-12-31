// Extension module: remaining Movement Mods + Movement Settings.
// Ports the Seralyth Mods/Movement.cs behavior that maps onto the Quest runtime API (see ./api.ts).
//
// Quest input note: this runtime exposes buttons (primary A/X, secondary B/Y, grip, trigger), not
// analog joystick axes, so the joystick-driven originals (Bark Fly, Drive, Hard Drive) are driven
// by the pointer-hand trigger / primary buttons instead. Mods that need PC keyboard keys, custom
// VRRig animation patches, object parenting/grapple joints that are not exposed, or that grief
// other players stay unregistered (listed in the module report).
import { ExtApi } from "./api";

export function install(api: ExtApi): void {
    // -----------------------------------------------------------------------
    // Small helpers
    // -----------------------------------------------------------------------
    const V = (x: number, y: number, z: number): any => {
        try {
            return api.Vector3.new(x, y, z);
        } catch (e) {
            return [x, y, z];
        }
    };
    const vx = (v: any): number => v.field("x").value;
    const vy = (v: any): number => v.field("y").value;
    const vz = (v: any): number => v.field("z").value;
    const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
    const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
    const err = (where: string, e: any) => api.logError("movement ext " + where, e);

    const inputs = () => api.inputs();
    const bodyPos = () => api.getPos(api.getTransform(api.bodyCollider));
    const bodyFwd = () => api.getFwd(api.getTransform(api.bodyCollider));
    const localRigEnabled = (on: boolean) => api.LocalRig.method("set_enabled").invoke(on);
    const postTickRig = () => {
        try {
            api.LocalRig.method("PostTick").invoke();
        } catch (e) {
            /* PostTick name differs on some game builds */
        }
    };
    const maxJumpSpeed = (): number => {
        try {
            return api.GTPlayer.field("maxJumpSpeed").value;
        } catch (e) {
            return 7.5;
        }
    };
    const getJumpMultiplier = (): number => {
        try {
            return api.GTPlayer.method("get_jumpMultiplier").invoke();
        } catch (e) {
            try {
                return api.GTPlayer.field("jumpMultiplier").value;
            } catch (e2) {
                return 1.1;
            }
        }
    };
    const setJumpMultiplier = (v: number) => {
        try {
            api.GTPlayer.method("set_jumpMultiplier").invoke(v);
        } catch (e) {
            try {
                api.GTPlayer.field("jumpMultiplier").value = v;
            } catch (e2) {
                err("jumpMultiplier", e2);
            }
        }
    };
    const isHandTouching = (left: boolean): boolean => {
        try {
            return !!api.GTPlayer.method("IsHandTouching").invoke(left);
        } catch (e) {
            return false;
        }
    };
    const movePlayer = (delta: any) => {
        const t = api.getTransform(api.GTPlayer);
        t.method("set_position").invoke(api.vAdd(api.getPos(t), delta));
    };

    function raycastHits(origin: any, dir: any, distance: number, mask: number): any[] {
        const hits = api.Physics.method("RaycastAll", 4).invoke(origin, dir, distance, mask);
        const n = hits.length !== undefined ? hits.length : hits.method("get_Length").invoke();
        const out: any[] = [];
        for (let i = 0; i < n; i++) out.push(hits.get ? hits.get(i) : hits.method("get_Item").invoke(i));
        return out;
    }
    // Nearest hit of a downward ray (all layers). A ray that starts inside a collider ignores that
    // collider, so the player's own body collider is never returned.
    function groundCast(origin: any, maxDist: number): { d: number; point: any } {
        let best = Infinity;
        let point: any = null;
        try {
            for (const h of raycastHits(origin, api.downVector, maxDist, -1)) {
                try {
                    const p = h.method("get_point").invoke();
                    const d = api.vDist(p, origin);
                    if (d < best) {
                        best = d;
                        point = p;
                    }
                } catch (e) {
                    /* skip this hit */
                }
            }
        } catch (e) {
            err("raycast", e);
        }
        return { d: best, point };
    }

    // -----------------------------------------------------------------------
    // Settings state (Movement Settings)
    // -----------------------------------------------------------------------
    const PLAYSPACE_NAMES = ["Normal", "Fast", "Extra Fast", "Extra Slow", "Slow"];
    const PLAYSPACE_POWERS = [0.004, 0.01, 0.1, 0.001, 0.002];
    const PULL_NAMES = ["Normal", "Medium", "Strong", "Powerful"];
    const PULL_POWERS = [0.05, 0.1, 0.2, 0.4];
    const DRIVE_NAMES = ["Normal", "Fast", "Ultra Fast", "The Flash", "Slow"];
    const DRIVE_SPEEDS = [10, 30, 50, 100, 3];
    let playspaceIdx = 0;
    let pullIdx = 0;
    let driveIdx = 0;
    let timerIdx = 15; // 1..50 -> time scale timerIdx / 10 (Seralyth default 1.5x)
    let handOrientedStrafe = false;
    let factoredSpeedBoost = false;
    let disableMaxSpeedMod = false;
    let elevatedStickyDrive = false;

    // -----------------------------------------------------------------------
    // Slingshot fly family
    // -----------------------------------------------------------------------
    function slingshotFlyTick() {
        try {
            if (!inputs().rightPrimary) return;
            api.setVel(api.vAdd(api.getVel(), api.vMul(api.getFwd(api.getTransform(api.headCollider)), api.getDeltaTime() * (api.getFlySpeed() * 2))));
        } catch (e) {
            err("slingshot fly", e);
        }
    }
    function zeroGravitySlingshotFlyTick() {
        try {
            if (!inputs().rightPrimary) return;
            api.rigidbody.method("AddForce", 2).invoke(api.vMul(api.upVector, 9.81), 5);
            api.setVel(api.vAdd(api.getVel(), api.vMul(api.getFwd(api.getTransform(api.headCollider)), api.getDeltaTime() * api.getFlySpeed())));
        } catch (e) {
            err("zero gravity slingshot fly", e);
        }
    }

    // -----------------------------------------------------------------------
    // Bark fly family: joystick-less adaptation. Pointer trigger flies along the pointer hand,
    // right primary rises, right secondary sinks; zero gravity force is applied each frame.
    // -----------------------------------------------------------------------
    function barkFlyTick() {
        try {
            const inp = inputs();
            let dir = api.zeroVector;
            if (inp.rightTrigger) dir = api.vAdd(dir, api.getFwd(api.rightHandTransform));
            if (inp.rightPrimary) dir = api.vAdd(dir, api.upVector);
            if (inp.rightSecondary) dir = api.vAdd(dir, api.downVector);
            const target = api.vMul(dir, api.getFlySpeed());
            api.setVel(api.vLerp(api.getVel(), target, 0.12875));
            api.rigidbody.method("AddForce", 2).invoke(api.vMul(api.upVector, 9.81), 5);
        } catch (e) {
            err("bark fly", e);
        }
    }

    // -----------------------------------------------------------------------
    // Fly Towards Gun: hold right grip to draw the gun line, press trigger to lock the rig under
    // the gun, then fly toward the locked rig (Seralyth Movement.FlyTowardsGun).
    // -----------------------------------------------------------------------
    let flyGunTarget: any = null;
    let flyGunHeld = false;
    function flyTowardsGunTick() {
        try {
            const inp = inputs();
            if (!inp.rightGrab) {
                if (flyGunHeld) {
                    flyGunHeld = false;
                    flyGunTarget = null;
                    api.cleanupGun();
                }
                return;
            }
            flyGunHeld = true;
            const gun = api.renderGun();
            if (gun.ray != null && inp.rightTrigger) {
                const col = gun.ray.method("get_collider").invoke();
                const rig = api.getComponentInParent(col, api.VRRig);
                if (rig != null && !rig.handle.isNull() && !api.playerIsLocal(rig)) flyGunTarget = rig;
            }
            if (flyGunTarget != null) {
                let alive = true;
                try {
                    if (flyGunTarget.handle.isNull()) alive = false;
                } catch (e) {
                    alive = false;
                }
                if (alive) {
                    const toTarget = api.vSub(api.getPos(api.getTransform(flyGunTarget)), bodyPos());
                    movePlayer(api.vMul(toTarget, api.getDeltaTime() * api.getFlySpeed()));
                    api.setVel(api.zeroVector);
                } else flyGunTarget = null;
            }
        } catch (e) {
            err("fly towards gun", e);
        }
    }
    function disableFlyTowardsGun() {
        flyGunTarget = null;
        flyGunHeld = false;
        try {
            api.cleanupGun();
        } catch (e) {
            /* cosmetic */
        }
    }

    // -----------------------------------------------------------------------
    // Bird Fly: spread both arms and flap them down fast while in the air to gain lift.
    // -----------------------------------------------------------------------
    let birdLastLeft: any = null;
    let birdLastRight: any = null;
    let birdLastFlap = -10;
    function birdFlyTick() {
        try {
            const t = api.getTime();
            const dt = api.getDeltaTime();
            const headPos = api.getPos(api.getTransform(api.headCollider));
            const lh = api.getPos(api.leftHandTransform);
            const rh = api.getPos(api.rightHandTransform);
            if (birdLastLeft != null && birdLastRight != null && dt > 0.001) {
                const lvy = (vy(lh) - vy(birdLastLeft)) / dt;
                const rvy = (vy(rh) - vy(birdLastRight)) / dt;
                const closeToHead = api.vDist(lh, headPos) < 0.63 || api.vDist(rh, headPos) < 0.63;
                const closeHands = api.vDist(lh, rh) < 1;
                if (!closeToHead && !closeHands && t - birdLastFlap >= 0.4 && lvy < -1.2 && rvy < -1.2) {
                    const force = Math.min(6 * ((Math.abs(lvy) + Math.abs(rvy)) / 2) / 1.2, 9);
                    api.rigidbody.method("AddForce", 2).invoke(api.vMul(api.upVector, force), 2); // ForceMode.VelocityChange
                    birdLastFlap = t;
                }
            }
            birdLastLeft = lh;
            birdLastRight = rh;
        } catch (e) {
            err("bird fly", e);
        }
    }

    // -----------------------------------------------------------------------
    // Spider Man / Grappling Hooks: hold left grip to fire a grapple point 16 m ahead of the left
    // hand and get pulled toward it (GrapplingHooks pull, Seralyth Movement.SpiderMan/GrapplingHooks).
    // -----------------------------------------------------------------------
    let grapplePoint: any = null;
    let grappleLine: any = null;
    function stopGrapple() {
        grapplePoint = null;
        if (grappleLine != null) {
            try {
                api.Destroy(grappleLine.method("get_gameObject").invoke());
            } catch (e) {
                /* cosmetic */
            }
            grappleLine = null;
        }
    }
    function drawGrappleLine(from: any, to: any) {
        try {
            if (grappleLine == null) {
                const lineObj = api.createObject(api.zeroVector, api.identityQuaternion, api.oneVector, 3, [0, 0, 0, 0]);
                const col = api.getComponent(lineObj, api.Collider);
                if (col != null) {
                    col.method("set_enabled").invoke(false);
                    api.Destroy(col);
                }
                lineObj.method("set_layer").invoke(2);
                grappleLine = api.addComponent(lineObj, api.LineRenderer);
                const mat = grappleLine.method("get_material").invoke();
                mat.method("set_shader").invoke(api.TextShader);
                api.cm(grappleLine, "set_startColor").invoke([1, 0, 0, 1]);
                api.cm(grappleLine, "set_endColor").invoke([1, 0, 0, 1]);
                api.cm(grappleLine, "set_startWidth").invoke(0.025);
                api.cm(grappleLine, "set_endWidth").invoke(0.025);
                api.cm(grappleLine, "set_positionCount").invoke(2);
                api.cm(grappleLine, "set_useWorldSpace").invoke(true);
            }
            api.cm(grappleLine, "SetPosition", 2).invoke(0, from);
            api.cm(grappleLine, "SetPosition", 2).invoke(1, to);
        } catch (e) {
            /* the line is only visual */
        }
    }
    function grappleTick() {
        try {
            const inp = inputs();
            const hand = api.getPos(api.leftHandTransform);
            if (inp.leftGrab) {
                if (grapplePoint == null) {
                    const dir = api.getFwd(api.leftHandTransform);
                    api.setVel(api.vAdd(api.getVel(), api.vMul(dir, 5)));
                    grapplePoint = api.vAdd(hand, api.vMul(dir, 16));
                }
                const pull = api.vNorm(api.vSub(grapplePoint, hand));
                api.setVel(api.vAdd(api.getVel(), api.vMul(pull, 30 * api.getDeltaTime())));
                drawGrappleLine(hand, grapplePoint);
            } else if (grapplePoint != null) {
                stopGrapple();
            }
        } catch (e) {
            err("grapple", e);
        }
    }

    // -----------------------------------------------------------------------
    // Drive / Hard Drive: joystick-less adaptation. Hold the pointer trigger to drive forward
    // along the body's facing at the drive speed; Hard Drive snaps you onto the ground ahead.
    // -----------------------------------------------------------------------
    function driveTick() {
        try {
            if (!inputs().rightTrigger) return;
            const origin = api.vSub(bodyPos(), api.vMul(api.upVector, 0.2));
            const g = groundCast(origin, 5);
            if (g.d >= 0.2) return;
            const fwd = bodyFwd();
            const dir = api.vNorm(V(vx(fwd), 0, vz(fwd)));
            const target = api.vMul(dir, DRIVE_SPEEDS[driveIdx]);
            const cur = api.getVel();
            api.setVel(V(vx(target), vy(cur), vz(target)));
        } catch (e) {
            err("drive", e);
        }
    }
    function hardDriveTick() {
        try {
            if (!inputs().rightTrigger) return;
            const fwd = bodyFwd();
            const dir = api.vNorm(V(vx(fwd), 0, vz(fwd)));
            const speed = DRIVE_SPEEDS[driveIdx];
            const origin = api.vAdd(api.vAdd(bodyPos(), api.vMul(api.upVector, 5)), api.vMul(dir, api.getDeltaTime() * speed));
            const g = groundCast(origin, 50);
            const target = g.point == null ? origin : api.vAdd(g.point, api.vMul(api.upVector, elevatedStickyDrive ? 0.7 : 0.2));
            api.teleportPlayer(target);
            api.setVel(api.zeroVector);
        } catch (e) {
            err("hard drive", e);
        }
    }

    // -----------------------------------------------------------------------
    // Reverse Gravity: adds twice the normal gravity upward, so the net pull is 9.81 m/s2 up.
    // -----------------------------------------------------------------------
    function reverseGravityTick() {
        try {
            api.rigidbody.method("AddForce", 2).invoke(api.vMul(api.upVector, 19.62), 5); // ForceMode.Acceleration
        } catch (e) {
            err("reverse gravity", e);
        }
    }

    // -----------------------------------------------------------------------
    // Long Jump (Seralyth Movement.PlayspaceAbuse): hold right primary; the launch velocity is
    // held for 0.5 s and the playspace steps forward each frame by velocity * speed setting.
    // -----------------------------------------------------------------------
    let longJumpPower: any = null;
    let longJumpVel: any = null;
    let longJumpUntil = 0;
    function playspaceAbuseTick() {
        try {
            if (!inputs().rightPrimary) {
                longJumpPower = null;
                longJumpVel = null;
                return;
            }
            const t = api.getTime();
            if (longJumpVel == null) {
                longJumpVel = api.getVel();
                longJumpUntil = t + 0.5;
            }
            if (t < longJumpUntil) api.setVel(longJumpVel);
            if (longJumpPower == null) {
                const p = PLAYSPACE_POWERS[playspaceIdx];
                longJumpPower = V(vx(longJumpVel) * p, 0, vz(longJumpVel) * p);
            }
            movePlayer(longJumpPower);
        } catch (e) {
            err("long jump", e);
        }
    }

    // -----------------------------------------------------------------------
    // Pull Mod: when a grabbing hand lets go of a surface, add a push along your movement.
    // -----------------------------------------------------------------------
    let pullWasLeft = false;
    let pullWasRight = false;
    function processPullHand(left: boolean) {
        const inp = inputs();
        if (left ? !inp.leftGrab : !inp.rightGrab) return;
        const touching = isHandTouching(left);
        const was = left ? pullWasLeft : pullWasRight;
        if (!touching && was) {
            const hit = api.GTPlayer.field("lastHitInfoHand").value;
            const normal = hit.method("get_normal").invoke();
            const vel = api.getVel();
            const dx = vx(vel);
            const dz = vz(vel);
            const mag = Math.sqrt(dx * dx + dz * dz);
            if (mag > 0.001) {
                const nx = vx(normal);
                const nz = vz(normal);
                const dot = dx * nx + dz * nz;
                const flat = api.vNorm(V(dx - nx * dot, 0, dz - nz * dot));
                const scale = api.getPlayerScale();
                const power = (mag / Math.max(0.1, maxJumpSpeed())) * (PULL_POWERS[pullIdx] * 5) * scale;
                movePlayer(api.vMul(flat, power));
            }
        }
        if (left) pullWasLeft = touching;
        else pullWasRight = touching;
    }
    function pullModTick() {
        try {
            processPullHand(false);
            processPullHand(true);
        } catch (e) {
            err("pull mod", e);
        }
    }

    // -----------------------------------------------------------------------
    // Timer: scales Time.timeScale with the "Change Timer Speed" setting (restored on disable).
    // -----------------------------------------------------------------------
    let timerSavedScale = 1;
    function applyTimerScale() {
        api.Time.method("set_timeScale").invoke(timerIdx / 10);
    }
    function enableTimer() {
        try {
            timerSavedScale = api.Time.method("get_timeScale").invoke();
            applyTimerScale();
        } catch (e) {
            err("timer", e);
        }
    }
    function disableTimer() {
        try {
            api.Time.method("set_timeScale").invoke(timerSavedScale || 1);
        } catch (e) {
            err("timer", e);
        }
    }

    // -----------------------------------------------------------------------
    // Dynamic Speed Boost: near another player, lerp jump speed / multiplier toward Speed Boost
    // values (7.5 / 1.1) by distance (1..15 m), honoring Factored Speed Boost and
    // Disable Max Speed Modification like Seralyth Movement.DynamicSpeedBoost.
    // -----------------------------------------------------------------------
    function closestOtherRigDistance(): number {
        const bp = bodyPos();
        let best = Infinity;
        const n = api.rigCount();
        for (let i = 0; i < n; i++) {
            try {
                const rig = api.rigAt(i);
                if (rig == null || api.playerIsLocal(rig)) continue;
                const d = api.vDist(api.getPos(api.getTransform(rig)), bp);
                if (d < best) best = d;
            } catch (e) {
                /* skip rig */
            }
        }
        return best;
    }
    function dynamicSpeedBoostTick() {
        try {
            const d = closestOtherRigDistance();
            if (d >= 15) return;
            const curMax = maxJumpSpeed();
            const curMul = getJumpMultiplier();
            let jspt = 7.5;
            let jmpt = 1.1;
            if (factoredSpeedBoost) {
                jspt = (jspt / 6.5) * curMax;
                jmpt = (jmpt / 1.1) * curMul;
            }
            const k = clamp(d, 1, 15) / 15;
            jspt = lerp(curMax, jspt, k);
            jmpt = lerp(curMul, jmpt, k);
            if (!disableMaxSpeedMod) {
                try {
                    api.GTPlayer.field("maxJumpSpeed").value = jspt;
                } catch (e) {
                    /* field missing on this build */
                }
            }
            setJumpMultiplier(jmpt);
        } catch (e) {
            err("dynamic speed boost", e);
        }
    }

    // -----------------------------------------------------------------------
    // Always Max Velocity / Disable Velocity Cap / Funny Movement
    // -----------------------------------------------------------------------
    let savedJumpMul = 1.1;
    function alwaysMaxVelocityTick() {
        try {
            setJumpMultiplier(99999);
        } catch (e) {
            err("always max velocity", e);
        }
    }
    function findPlayspaces(): any[] {
        const out: any[] = [];
        let cls: any = null;
        for (const name of ["Playspace", "GorillaLocomotion.Playspace"]) {
            cls = api.classOrNull(name);
            if (cls) break;
        }
        if (!cls) return out;
        try {
            const arr = api.generic(api.Object, "FindObjectsOfType", cls).invoke();
            const n = arr.length !== undefined ? arr.length : arr.method("get_Length").invoke();
            for (let i = 0; i < n; i++) out.push(arr.get ? arr.get(i) : arr.method("get_Item").invoke(i));
        } catch (e) {
            err("playspace", e);
        }
        return out;
    }
    function setPlayspaceEnabled(on: boolean) {
        for (const p of findPlayspaces()) {
            try {
                p.method("set_enabled").invoke(on);
            } catch (e) {
                /* skip */
            }
        }
    }
    function funnyMovementTick() {
        try {
            const v = api.getVel();
            api.setVel(api.vAdd(v, api.vMul(v, api.getDeltaTime())));
        } catch (e) {
            err("funny movement", e);
        }
    }

    // -----------------------------------------------------------------------
    // Strafe / Dynamic Strafe (+ Hand Oriented Strafe setting)
    // -----------------------------------------------------------------------
    function strafeDir(): any {
        if (handOrientedStrafe) {
            try {
                const up = api.cm(api.rightHandTransform, "get_up").invoke();
                const d = api.vNorm(V(-vx(up), 0, -vz(up)));
                return d;
            } catch (e) {
                /* fall back to body forward */
            }
        }
        const fwd = bodyFwd();
        return api.vNorm(V(vx(fwd), 0, vz(fwd)));
    }
    function strafeTick() {
        try {
            const dir = strafeDir();
            const cur = api.getVel();
            const p = maxJumpSpeed();
            api.setVel(V(vx(dir) * p, vy(cur), vz(dir) * p));
        } catch (e) {
            err("strafe", e);
        }
    }
    function dynamicStrafeTick() {
        try {
            const dir = strafeDir();
            const cur = api.getVel();
            const p = Math.sqrt(vx(cur) * vx(cur) + vz(cur) * vz(cur));
            api.setVel(V(vx(dir) * p, vy(cur), vz(dir) * p));
        } catch (e) {
            err("dynamic strafe", e);
        }
    }

    // -----------------------------------------------------------------------
    // Bunny Hop, Flick Jump, Sticky Hands, Weak Slide Control, Bouncy, water toggles
    // -----------------------------------------------------------------------
    function bunnyHopTick() {
        try {
            const origin = api.vSub(bodyPos(), api.vMul(api.upVector, 0.2));
            if (groundCast(origin, 512).d >= 0.15) return;
            const cur = api.getVel();
            api.setVel(V(vx(cur), getJumpMultiplier() * 2.727272727, vz(cur)));
        } catch (e) {
            err("bunny hop", e);
        }
    }
    function flickJumpTick() {
        try {
            if (!inputs().rightPrimary) return;
            const ct = api.GTPlayer.method("GetControllerTransform").invoke(false);
            ct.method("get_transform").invoke().method("set_position").invoke(api.vAdd(api.getPos(api.rightHandTransform), V(0, -1.5, 0)));
        } catch (e) {
            err("flick jump", e);
        }
    }
    let stickyPart: any = null;
    function stickyHandsTick() {
        try {
            if (stickyPart == null) {
                stickyPart = api.createObject(api.zeroVector, api.identityQuaternion, V(0.15, 0.15, 0.15), 0, [0, 0, 0, 0]);
            }
            const lt = isHandTouching(true);
            const rt = isHandTouching(false);
            const t = api.getTransform(stickyPart);
            if (lt && rt) t.method("set_position").invoke(api.zeroVector);
            else if (lt) t.method("set_position").invoke(api.getPos(api.leftHandTransform));
            else if (rt) t.method("set_position").invoke(api.getPos(api.rightHandTransform));
        } catch (e) {
            err("sticky hands", e);
        }
    }
    function disableStickyHands() {
        if (stickyPart == null) return;
        try {
            api.Destroy(stickyPart);
        } catch (e) {
            /* already gone */
        }
        stickyPart = null;
    }
    let savedSlide: any = null;
    function enableWeakSlide() {
        try {
            savedSlide = api.GTPlayer.field("slideControl").value;
            api.GTPlayer.field("slideControl").value = savedSlide * 2;
        } catch (e) {
            err("weak slide control", e);
        }
    }
    function disableWeakSlide() {
        try {
            if (savedSlide != null) api.GTPlayer.field("slideControl").value = savedSlide;
        } catch (e) {
            err("weak slide control", e);
        }
        savedSlide = null;
    }
    let savedBounce: { b: any; c: any; f: any } | null = null;
    function bodyPhysMat(): any {
        try {
            return api.bodyCollider.method("get_material").invoke();
        } catch (e) {
            return api.bodyCollider.method("get_sharedMaterial").invoke();
        }
    }
    function applyBouncy() {
        try {
            const mat = bodyPhysMat();
            if (savedBounce == null) {
                savedBounce = {
                    b: api.cm(mat, "get_bounciness").invoke(),
                    c: api.cm(mat, "get_bounceCombine").invoke(),
                    f: api.cm(mat, "get_dynamicFriction").invoke()
                };
            }
            api.cm(mat, "set_bounciness", 1).invoke(1);
            api.cm(mat, "set_bounceCombine", 1).invoke(3); // PhysicsMaterialCombine.Maximum
            api.cm(mat, "set_dynamicFriction", 1).invoke(0);
        } catch (e) {
            err("bouncy", e);
        }
    }
    function restoreBouncy() {
        if (savedBounce == null) return;
        try {
            const mat = bodyPhysMat();
            api.cm(mat, "set_bounciness", 1).invoke(savedBounce.b);
            api.cm(mat, "set_bounceCombine", 1).invoke(savedBounce.c);
            api.cm(mat, "set_dynamicFriction", 1).invoke(savedBounce.f);
        } catch (e) {
            err("bouncy", e);
        }
        savedBounce = null;
    }
    let waterObjs: any[] = [];
    let waterLayers: number[] = [];
    function findWaters(): any[] {
        const out: any[] = [];
        let cls: any = null;
        for (const name of ["WaterVolume", "GorillaLocomotion.WaterVolume"]) {
            cls = api.classOrNull(name);
            if (cls) break;
        }
        if (!cls) return out;
        try {
            const arr = api.generic(api.Object, "FindObjectsOfType", cls).invoke();
            const n = arr.length !== undefined ? arr.length : arr.method("get_Length").invoke();
            for (let i = 0; i < n; i++) out.push(arr.get ? arr.get(i) : arr.method("get_Item").invoke(i));
        } catch (e) {
            err("water", e);
        }
        return out;
    }
    function setWaterLayer(layer: number) {
        try {
            if (waterObjs.length > 0) fixWater();
            waterObjs = [];
            waterLayers = [];
            for (const w of findWaters()) {
                try {
                    const go = w.method("get_gameObject").invoke();
                    waterLayers.push(go.method("get_layer").invoke());
                    go.method("set_layer").invoke(layer);
                    waterObjs.push(w);
                } catch (e) {
                    /* skip this volume */
                }
            }
        } catch (e) {
            err("water layer", e);
        }
    }
    function fixWater() {
        for (let i = 0; i < waterObjs.length; i++) {
            try {
                waterObjs[i].method("get_gameObject").invoke().method("set_layer").invoke(waterLayers[i]);
            } catch (e) {
                /* ignore */
            }
        }
        waterObjs = [];
        waterLayers = [];
    }

    // -----------------------------------------------------------------------
    // Rig side mods: Smooth Rig, Laggy Rig, Update Rig, head spaz family
    // -----------------------------------------------------------------------
    function setSerializationRate(rate: number) {
        try {
            api.PhotonNetwork.method("set_SerializationRate").invoke(rate);
        } catch (e) {
            err("smooth rig", e);
        }
    }
    let laggyRigNext = 0;
    function laggyRigTick() {
        try {
            localRigEnabled(false);
            if (api.getTime() > laggyRigNext) {
                localRigEnabled(true);
                postTickRig();
                localRigEnabled(false);
                laggyRigNext = api.getTime() + 0.5;
            }
        } catch (e) {
            err("laggy rig", e);
        }
    }
    let updateRigWasPrimary = false;
    function updateRigTick() {
        try {
            const rp = inputs().rightPrimary;
            localRigEnabled(false);
            if (rp && !updateRigWasPrimary) {
                localRigEnabled(true);
                postTickRig();
                localRigEnabled(false);
            }
            updateRigWasPrimary = rp;
        } catch (e) {
            err("update rig", e);
        }
    }
    function enableLocalRig() {
        try {
            localRigEnabled(true);
        } catch (e) {
            /* ignore */
        }
    }
    const headPart = (): any => api.LocalRig.field("head").value;
    const rand = (lo: number, hi: number): number => lo + Math.random() * (hi - lo);
    let savedHeadRot = [0, 0, 0];
    let savedHeadPos = [0, 0, 0];
    let headSaved = false;
    function saveHeadRot() {
        try {
            const r = headPart().field("trackingRotationOffset").value;
            savedHeadRot = [vx(r), vy(r), vz(r)];
        } catch (e) {
            err("head rot", e);
        }
    }
    function writeHeadRot(x: number, y: number, z: number) {
        const r = headPart().field("trackingRotationOffset").value;
        r.field("x").value = x;
        r.field("y").value = y;
        r.field("z").value = z;
    }
    function restoreHeadRot() {
        try {
            writeHeadRot(savedHeadRot[0], savedHeadRot[1], savedHeadRot[2]);
        } catch (e) {
            err("head rot", e);
        }
    }
    function saveHeadPos() {
        try {
            const p = headPart().field("trackingPositionOffset").value;
            savedHeadPos = [vx(p), vy(p), vz(p)];
            headSaved = true;
        } catch (e) {
            err("head pos", e);
        }
    }
    function writeHeadPos(x: number, y: number, z: number) {
        const p = headPart().field("trackingPositionOffset").value;
        p.field("x").value = x;
        p.field("y").value = y;
        p.field("z").value = z;
    }
    function restoreHeadPos() {
        if (!headSaved) return;
        try {
            writeHeadPos(savedHeadPos[0], savedHeadPos[1], savedHeadPos[2]);
        } catch (e) {
            err("head pos", e);
        }
        headSaved = false;
    }
    function spazHeadTick() {
        try {
            if (api.LocalRig.method("get_enabled").invoke()) writeHeadRot(rand(0, 360), rand(0, 360), rand(0, 360));
        } catch (e) {
            err("spaz head", e);
        }
    }
    function spazHeadPosTick() {
        try {
            writeHeadPos(savedHeadPos[0] + rand(-0.1, 0.1), savedHeadPos[1] + rand(-0.1, 0.1), savedHeadPos[2] + rand(-0.1, 0.1));
        } catch (e) {
            err("spaz head pos", e);
        }
    }
    // Random Spaz Head / Random Spaz Head Position: alternate spazzing and rest on random timers
    // (0.2-1.0 s on, 1.0-4.0 s off) like Seralyth RandomSpazHead / RandomSpazHeadPosition.
    let randHeadOn = false;
    let randHeadNext = 0;
    function randomSpazHeadTick() {
        try {
            const t = api.getTime();
            if (randHeadOn) {
                spazHeadTick();
                if (t > randHeadNext) {
                    randHeadOn = false;
                    randHeadNext = t + rand(1, 4);
                }
            } else {
                restoreHeadRot();
                if (t > randHeadNext) {
                    randHeadOn = true;
                    randHeadNext = t + rand(0.2, 1);
                }
            }
        } catch (e) {
            err("random spaz head", e);
        }
    }
    let randHeadPosOn = false;
    let randHeadPosNext = 0;
    function randomSpazHeadPosTick() {
        try {
            const t = api.getTime();
            if (randHeadPosOn) {
                spazHeadPosTick();
                if (t > randHeadPosNext) {
                    randHeadPosOn = false;
                    randHeadPosNext = t + rand(1, 4);
                }
            } else {
                restoreHeadPos();
                if (t > randHeadPosNext) {
                    randHeadPosOn = true;
                    randHeadPosNext = t + rand(0.2, 1);
                }
            }
        } catch (e) {
            err("random spaz head pos", e);
        }
    }

    // -----------------------------------------------------------------------
    // Registration
    // -----------------------------------------------------------------------

    // Movement Settings: numeric / cycle settings (catalog inc buttons resolve by button text).
    api.reg("Change Playspace Abuse Speed", {
        cycle: (dir: number) => {
            playspaceIdx = clamp(playspaceIdx + dir, 0, PLAYSPACE_POWERS.length - 1);
        },
        text: () => PLAYSPACE_NAMES[playspaceIdx]
    });
    api.reg("Change Pull Mod Power", {
        cycle: (dir: number) => {
            pullIdx = clamp(pullIdx + dir, 0, PULL_POWERS.length - 1);
        },
        text: () => PULL_NAMES[pullIdx]
    });
    api.reg("Change Timer Speed", {
        cycle: (dir: number) => {
            timerIdx = clamp(timerIdx + dir, 1, 50);
        },
        text: () => (timerIdx / 10).toFixed(1)
    });
    api.reg("cdSpeed", {
        cycle: (dir: number) => {
            driveIdx = clamp(driveIdx + dir, 0, DRIVE_SPEEDS.length - 1);
        },
        text: () => DRIVE_NAMES[driveIdx]
    });

    // Movement Settings: toggles that modify the mods in this module.
    api.reg("Hand Oriented Strafe", {
        enable: () => (handOrientedStrafe = true),
        disable: () => (handOrientedStrafe = false)
    });
    api.reg("Factored Speed Boost", {
        enable: () => (factoredSpeedBoost = true),
        disable: () => (factoredSpeedBoost = false)
    });
    api.reg("Disable Max Speed Modification", {
        enable: () => (disableMaxSpeedMod = true),
        disable: () => (disableMaxSpeedMod = false)
    });
    api.reg("Elevated Sticky Drive", {
        enable: () => (elevatedStickyDrive = true),
        disable: () => (elevatedStickyDrive = false)
    });

    // Slingshot / bark fly family.
    api.reg("Movement.SlingshotFly", { tick: slingshotFlyTick });
    api.reg("Movement.ZeroGravitySlingshotFly", { tick: zeroGravitySlingshotFlyTick });
    api.reg("Movement.BarkFly", { tick: barkFlyTick });
    api.reg("Movement.VelocityBarkFly", { tick: barkFlyTick });
    api.reg("Movement.FlyTowardsGun", { tick: flyTowardsGunTick, disable: disableFlyTowardsGun });
    api.reg("Movement.BirdFly", { tick: birdFlyTick });

    // Spider Man / Grappling Hooks.
    api.reg("Movement.SpiderMan", {
        enable: () => stopGrapple(),
        tick: grappleTick,
        disable: stopGrapple
    });
    api.reg("Movement.GrapplingHooks", {
        enable: () => stopGrapple(),
        tick: grappleTick,
        disable: stopGrapple
    });

    // Drive / Hard Drive.
    api.reg("Movement.Drive", { tick: driveTick });
    api.reg("Movement.HardDrive", { tick: hardDriveTick });

    // Reverse Gravity.
    api.reg("Movement.ReverseGravity", { tick: reverseGravityTick });

    // Long Jump (Playspace Abuse) + its speed setting.
    api.reg("Movement.PlayspaceAbuse", { tick: playspaceAbuseTick });

    // Pull Mod.
    api.reg("Movement.PullMod", {
        enable: () => {
            pullWasLeft = false;
            pullWasRight = false;
        },
        tick: pullModTick
    });

    // Timer.
    api.reg("Movement.Timer", {
        enable: enableTimer,
        tick: applyTimerScale,
        disable: disableTimer
    });

    // Speed boost helpers.
    api.reg("Movement.DynamicSpeedBoost", { tick: dynamicSpeedBoostTick });
    api.reg("Movement.AlwaysMaxVelocity", {
        enable: () => {
            try {
                savedJumpMul = getJumpMultiplier();
            } catch (e) {
                savedJumpMul = 1.1;
            }
        },
        tick: alwaysMaxVelocityTick,
        disable: () => {
            try {
                setJumpMultiplier(savedJumpMul || 1.1);
            } catch (e) {
                /* ignore */
            }
        }
    });
    api.reg("Disable Velocity Cap", {
        enable: () => setPlayspaceEnabled(false),
        disable: () => setPlayspaceEnabled(true)
    });
    api.reg("Movement.FunMove", { tick: funnyMovementTick });

    // Strafe / Dynamic Strafe.
    api.reg("Movement.Strafe", { tick: strafeTick });
    api.reg("Movement.DynamicStrafe", { tick: dynamicStrafeTick });

    // Bunny Hop, Flick Jump.
    api.reg("Movement.BunnyHop", { tick: bunnyHopTick });
    api.reg("Movement.FlickJump", { tick: flickJumpTick });

    // Sticky Hands.
    api.reg("Movement.StickyHands", { tick: stickyHandsTick, disable: disableStickyHands });
    api.reg("Movement.DisableStickyHands", { disable: disableStickyHands });

    // Weak Slide Control.
    api.reg("Weak Slide Control", { enable: enableWeakSlide, disable: disableWeakSlide });

    // Bouncy.
    api.reg("Movement.Bouncy", { enable: applyBouncy, tick: applyBouncy, disable: restoreBouncy });
    api.reg("Movement.PostBouncy", { disable: restoreBouncy });

    // Water toggles.
    api.reg("Solid Water", {
        enable: () => setWaterLayer(0), // Default layer: water becomes solid
        disable: fixWater
    });
    api.reg("Disable Water", {
        enable: () => setWaterLayer(1), // TransparentFX layer: water no longer triggers
        disable: fixWater
    });

    // Rig side mods.
    api.reg("λ:() => PhotonNetwork.SerializationRate = 30", {
        enable: () => setSerializationRate(30),
        disable: () => setSerializationRate(10)
    });
    api.reg("Movement.LaggyRig", { enable: () => {}, tick: laggyRigTick, disable: enableLocalRig });
    api.reg("Movement.UpdateRig", { tick: updateRigTick, disable: enableLocalRig });
    // Movement.EnableRig stays owned by seralyth.ts (enableRig also clears the ghost/invisible flags).

    // Head spaz family.
    api.reg("Movement.SpazHead", { enable: saveHeadRot, tick: spazHeadTick, disable: restoreHeadRot });
    api.reg("Movement.RandomSpazHead", {
        enable: () => {
            saveHeadRot();
            randHeadOn = false;
            randHeadNext = 0;
        },
        tick: randomSpazHeadTick,
        disable: restoreHeadRot
    });
    api.reg("Movement.EnableSpazHead", { enable: saveHeadPos });
    api.reg("Movement.FixHeadPosition", { disable: restoreHeadPos });
    api.reg("Movement.SpazHeadPosition", { tick: spazHeadPosTick, disable: restoreHeadPos });
    api.reg("Movement.RandomSpazHeadPosition", {
        enable: saveHeadPos,
        tick: randomSpazHeadPosTick,
        disable: restoreHeadPos
    });
}
