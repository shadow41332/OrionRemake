// Extension module: Movement Mods leftovers + Movement Settings (Quest port).
//
// Ports the rig pose / animation and helper mods from Seralyth Mods/Movement.cs that map onto the
// Quest runtime: the original hooks VRRig.PostTick through TorsoPatch, this port applies the same
// changes from the button tick (LocalRig transform, head/leftHand/rightHand rigTarget transforms and
// tracking offsets), so the pose is what the game serializes to other players.
//
// Implemented:
//   - rig poses: Freeze Rig Limbs / Body / Rig, Paralyze Rig, Chicken Rig, Amputate Rig, Decapitate
//     Rig, Fake Full Body Tracking, Spider Crawl, Upwards Body, Spin / Spaz / Reverse Rig Body,
//     Rec Room Body, Freeze Body Rotation, Dinnerbone, Spin Bot, Spaz Full Body
//   - animations: Auto Dance / Griddy / T Pose, Helicopter, Beyblade, Still Beyblade, Fan,
//     Ghost Animations, Minecraft Animations, Spaz Rig Hands, Spaz Hands, Floating Rig, Bees
//   - looks / helpers: Stare at Nearby, Stare at Player Gun, Eye Contact, Flip, Auto Funny Run,
//     Auto Pinch Climb, Auto Elevator Climb, Safety Bubble, Remove Forest Colliders, Low FPS Movement
//
// Still unregistered on purpose: joystick-driven originals (WASD Fly, Joystick Fly, Drive, Control
// Rig Rotation, Control Body Rotation, Auto Walk, Joystick Rotation Speed), patch-only items
// (Extenders / arm scaling, Solid Players colliders, Climby / Sticky / Slippery hands, Slip Slap,
// Throw Controllers, Controller Flick, Velocity Long Arms, Networked Grapple Mods), multiplayer
// griefing mods (Piggyback / Follow / Orbit / Jumpscare / Annoy / Copy Movement guns and "All"
// variants, Stare at All Players), world/tool mods that need prefab or raycast chains not exposed on
// Quest (Portal Gun, Ender Pearl, C4, Advanced Checkpoints, Telekinesis, Teleport to Map, Ground
// Helper, Auto Branch, Air Swim, Liquid Run Helper, Non-Togglable Ghost / Invisible, Splash / Reverse
// Intercourse, High Quality Portals, Silent Flip, Macro settings).
import { ExtApi } from "./api";

export function install(api: ExtApi): void {
    // -----------------------------------------------------------------------
    // Small helpers
    // -----------------------------------------------------------------------
    function log(where: string, e: any): void {
        try {
            api.logError("movement2:" + where, e);
        } catch (err) {
            /* logging must never throw */
        }
    }
    function isNull(o: any): boolean {
        try {
            return o == null || o.handle == null || o.handle.isNull();
        } catch (e) {
            return o == null;
        }
    }
    const inputs = (): any => api.inputs();
    const now = (): number => {
        try {
            return api.getTime();
        } catch (e) {
            return 0;
        }
    };
    const frame = (): number => {
        try {
            return api.getFrame();
        } catch (e) {
            return 0;
        }
    };
    const dt = (): number => {
        try {
            return Number(api.getDeltaTime()) || 0.016;
        } catch (e) {
            return 0.016;
        }
    };
    const rand = (lo: number, hi: number): number => lo + Math.random() * (hi - lo);

    const bodyT = (): any => api.getTransform(api.bodyCollider);
    const headT = (): any => api.getTransform(api.headCollider);
    const rigT = (): any => api.getTransform(api.LocalRig);
    const bodyPos = (): any => api.getPos(bodyT());
    const bodyRot = (): any => api.getRot(bodyT());
    const rigPos = (): any => api.getPos(rigT());
    const rigRot = (): any => api.getRot(rigT());
    const right = (tf: any): any => api.cm(tf, "get_right").invoke();
    const up = (tf: any): any => api.cm(tf, "get_up").invoke();
    const fwd = (tf: any): any => api.cm(tf, "get_forward").invoke();
    const neg = (v: any): any => api.vMul(v, -1);

    let camTf: any = null;
    function camTransform(): any {
        try {
            if (isNull(camTf)) {
                const go = api.getObject("Player Objects/Player VR Controller/GorillaPlayer/TurnParent/Main Camera");
                if (!isNull(go)) camTf = api.getTransform(go);
            }
            if (!isNull(camTf)) return camTf;
        } catch (e) {}
        return null;
    }

    function setRigEnabled(on: boolean): void {
        try {
            api.cm(api.LocalRig, "set_enabled", 1).invoke(on);
        } catch (e) {}
    }
    function enableRig(): void {
        setRigEnabled(true);
    }
    function postTickRig(): void {
        try {
            api.cm(api.LocalRig, "PostTick", 0).invoke();
        } catch (e) {}
    }
    function part(name: string): any {
        try {
            const p = api.LocalRig.field(name).value;
            if (!isNull(p)) return p;
        } catch (e) {}
        return null;
    }
    function targetOf(p: any): any {
        if (p == null) return null;
        try {
            const t = p.field("rigTarget").value;
            if (!isNull(t)) return t;
        } catch (e) {}
        return null;
    }
    const headTarget = (): any => targetOf(part("head"));
    const leftTarget = (): any => targetOf(part("leftHand"));
    const rightTarget = (): any => targetOf(part("rightHand"));
    function setPos(t: any, p: any): void {
        try {
            api.cm(t, "set_position", 1).invoke(p);
        } catch (e) {}
    }
    function setRot(t: any, q: any): void {
        try {
            api.cm(t, "set_rotation", 1).invoke(q);
        } catch (e) {}
    }
    function qE(x: number, y: number, z: number): any {
        return api.qEuler(x, y, z);
    }
    function qM(a: any, b: any): any {
        return api.qMul(a, b);
    }
    function qAngle(axis: any, deg: number): any {
        try {
            return api.Quaternion.method("AngleAxis", 2).invoke(deg, axis);
        } catch (e) {
            return api.identityQuaternion;
        }
    }
    function qRotVec(q: any, v: any): any {
        try {
            const x = Number(q.field("x").value);
            const y = Number(q.field("y").value);
            const z = Number(q.field("z").value);
            const w = Number(q.field("w").value);
            const vx = Number(v.field("x").value);
            const vy = Number(v.field("y").value);
            const vz = Number(v.field("z").value);
            const tx = 2 * (y * vz - z * vy);
            const ty = 2 * (z * vx - x * vz);
            const tz = 2 * (x * vy - y * vx);
            return api.Vector3.new(vx + w * tx + (y * tz - z * ty), vy + w * ty + (z * tx - x * tz), vz + w * tz + (x * ty - y * tx));
        } catch (e) {
            return v;
        }
    }
    function eulerY(q: any): number {
        try {
            return Number(api.cm(q, "get_eulerAngles").invoke().field("y").value) || 0;
        } catch (e) {
            return 0;
        }
    }
    function eulerOf(q: any): any {
        try {
            return api.cm(q, "get_eulerAngles").invoke();
        } catch (e) {
            return api.Vector3.new(0, 0, 0);
        }
    }
    function lookRot(from: any, to: any): any {
        try {
            const d = api.vSub(to, from);
            const len = api.vDist(to, from);
            if (!(len > 0.0001)) return null;
            return api.Quaternion.method("LookRotation", 1).invoke(api.vDiv(d, len));
        } catch (e) {
            return null;
        }
    }
    function randQuat(): any {
        return qE(rand(0, 360), rand(0, 360), rand(0, 360));
    }
    function ctlTf(left: boolean): any {
        try {
            const c = api.cm(api.GTPlayer, "GetControllerTransform", 1).invoke(left);
            if (isNull(c)) return null;
            try {
                const t = api.cm(c, "get_transform", 0).invoke();
                if (!isNull(t)) return t;
            } catch (e) {}
            return c;
        } catch (e) {
            return null;
        }
    }
    function handRotOffset(p: any): number[] {
        try {
            const o = p.field("trackingRotationOffset").value;
            return [Number(o.field("x").value) || 0, Number(o.field("y").value) || 0, Number(o.field("z").value) || 0];
        } catch (e) {
            return [0, 0, 0];
        }
    }
    // FixRigHandRotation from Movement.cs: multiply the hand rigTarget rotation by the tracking offset.
    function fixHandRotation(): void {
        try {
            const l = part("leftHand");
            const r = part("rightHand");
            const lt = leftTarget();
            const rt = rightTarget();
            if (l != null && lt != null) {
                const o = handRotOffset(l);
                setRot(lt, qM(api.getRot(lt), qE(o[0], o[1], o[2])));
            }
            if (r != null && rt != null) {
                const o = handRotOffset(r);
                setRot(rt, qM(api.getRot(rt), qE(o[0], o[1], o[2])));
            }
        } catch (e) {}
    }
    // Rig root at the body collider + 0.15 m up, rotated with the body (shared by most poses).
    function rigToBody(): void {
        setRigEnabled(false);
        const p = bodyPos();
        setPos(rigT(), api.vAdd(p, api.vMul(api.upVector, 0.15)));
        setRot(rigT(), bodyRot());
    }
    function closestOtherRig(): any {
        let best: any = null;
        let bestD = Infinity;
        try {
            const p = bodyPos();
            const n = api.rigCount();
            for (let i = 0; i < n; i++) {
                const rig = api.rigAt(i);
                if (isNull(rig) || api.playerIsLocal(rig)) continue;
                const d = api.vDist(p, api.getPos(api.getTransform(rig)));
                if (d < bestD) {
                    bestD = d;
                    best = rig;
                }
            }
        } catch (e) {}
        return best;
    }
    function rigHeadPos(rig: any): any {
        try {
            const hm = rig.field("headMesh").value;
            if (!isNull(hm)) return api.getPos(hm);
        } catch (e) {}
        return api.getPos(api.getTransform(rig));
    }

    // -----------------------------------------------------------------------
    // Freeze / pose family (continuous while enabled)
    // -----------------------------------------------------------------------
    function freezeRigLimbsTick(): void {
        try {
            rigToBody();
        } catch (e) {
            log("freezeRigLimbs", e);
        }
    }
    function freezeRigBodyTick(): void {
        try {
            setRigEnabled(false);
            const lt = leftTarget();
            const rt = rightTarget();
            const lc = ctlTf(true);
            const rc = ctlTf(false);
            if (lt != null && lc != null) {
                setPos(lt, api.getPos(lc));
                setRot(lt, api.getRot(lc));
            }
            if (rt != null && rc != null) {
                setPos(rt, api.getPos(rc));
                setRot(rt, api.getRot(rc));
            }
            fixHandRotation();
            const ht = headTarget();
            if (ht != null) setRot(ht, api.getRot(headT()));
        } catch (e) {
            log("freezeRigBody", e);
        }
    }
    let freezeStart: any = null;
    function freezeRigTick(): void {
        try {
            if (freezeStart == null) freezeStart = api.getPos(rigT());
            setRigEnabled(true);
            postTickRig();
            setPos(rigT(), freezeStart);
            setRigEnabled(false);
        } catch (e) {
            log("freezeRig", e);
        }
    }
    function freezeRigReset(): void {
        freezeStart = null;
        enableRig();
    }
    function handTargetsAt(base: any, rightVec: any, upVec: any, lSign: number, rSign: number, y: number): void {
        const lt = leftTarget();
        const rt = rightTarget();
        const offL = api.vAdd(api.vMul(rightVec, lSign), api.vMul(upVec, y));
        const offR = api.vAdd(api.vMul(rightVec, rSign), api.vMul(upVec, y));
        if (lt != null) setPos(lt, api.vAdd(base, offL));
        if (rt != null) setPos(rt, api.vAdd(base, offR));
    }
    function paralyzeTick(): void {
        try {
            rigToBody();
            const bt = bodyT();
            const ht = headTarget();
            if (ht != null) setRot(ht, api.getRot(headT()));
            handTargetsAt(bodyPos(), right(bt), up(bt), -0.08, 0.08, 0.12);
            const hr = qM(bodyRot(), qE(0, 180, 180));
            const lt = leftTarget();
            const rt = rightTarget();
            if (lt != null) setRot(lt, hr);
            if (rt != null) setRot(rt, hr);
        } catch (e) {
            log("paralyze", e);
        }
    }
    function chickenTick(): void {
        try {
            rigToBody();
            const bt = bodyT();
            const ht = headTarget();
            if (ht != null) setRot(ht, api.getRot(headT()));
            handTargetsAt(bodyPos(), right(bt), up(bt), 0.2, -0.2, -0.2);
            const lt = leftTarget();
            const rt = rightTarget();
            const br = bodyRot();
            if (lt != null) setRot(lt, br);
            if (rt != null) setRot(rt, br);
        } catch (e) {
            log("chicken", e);
        }
    }
    function amputateTick(): void {
        try {
            rigToBody();
            const bt = bodyT();
            const ht = headTarget();
            if (ht != null) setRot(ht, qM(bodyRot(), qE(160, 90, 0)));
            handTargetsAt(bodyPos(), right(bt), up(bt), -0.08, 0.08, 0.12);
            const hr = qM(bodyRot(), qE(0, 180, 180));
            const lt = leftTarget();
            const rt = rightTarget();
            if (lt != null) setRot(lt, hr);
            if (rt != null) setRot(rt, hr);
        } catch (e) {
            log("amputate", e);
        }
    }
    function decapitateTick(): void {
        try {
            const ht = headTarget();
            if (ht != null) setRot(ht, qM(bodyRot(), qE(160, 90, 0)));
        } catch (e) {
            log("decapitate", e);
        }
    }
    function fakeFbtTick(): void {
        try {
            const cam = camTransform();
            if (cam != null) setRot(rigT(), api.getRot(cam));
        } catch (e) {
            log("fakeFbt", e);
        }
    }
    function spiderCrawlTick(): void {
        try {
            const ht = headT();
            const e = eulerOf(api.getRot(ht));
            setRot(ht, qE(-270, Number(e.field("y").value) || 0, 0));
        } catch (e) {
            log("spiderCrawl", e);
        }
    }
    function upwardsBodyTick(): void {
        try {
            const ht = headT();
            const e = eulerOf(api.getRot(ht));
            setRot(ht, qE(-180, Number(e.field("y").value) || 0, Number(e.field("z").value) || 0));
        } catch (e) {
            log("upwardsBody", e);
        }
    }

    // -----------------------------------------------------------------------
    // Body rotation patch modes (TorsoPatch equivalent):
    //   0 = spin, 1 = random yaw, 2 = reverse head yaw, 3 = follow recYaw / head yaw
    // -----------------------------------------------------------------------
    let bodyMode = -1;
    let recYaw = 0;
    let recYawInit = false;
    function mapMineAll(): void {
        let sf = 1;
        let po: any = null;
        try {
            sf = Number(api.LocalRig.field("scaleFactor").value) || 1;
        } catch (e) {}
        try {
            po = api.LocalRig.field("playerOffsetTransform").value;
        } catch (e2) {}
        for (const n of ["head", "leftHand", "rightHand"]) {
            try {
                const p = part(n);
                if (p != null) api.cm(p, "MapMine", 2).invoke(sf, po);
            } catch (e3) {}
        }
    }
    function applyBodyYaw(yaw: number): void {
        setRot(rigT(), qE(0, yaw, 0));
        mapMineAll();
    }
    function headYaw(): number {
        try {
            return eulerY(api.getRot(headT()));
        } catch (e) {
            return 0;
        }
    }
    function bodyPatchTick(): void {
        try {
            if (bodyMode < 0) return;
            if (bodyMode === 0) applyBodyYaw((now() * 180) % 360);
            else if (bodyMode === 1) applyBodyYaw(rand(0, 360));
            else if (bodyMode === 2) applyBodyYaw(headYaw() + 180);
            else applyBodyYaw(recYaw);
        } catch (e) {
            log("bodyPatch", e);
        }
    }
    function setBodyMode(mode: number): void {
        bodyMode = mode;
        if (mode === 3 && !recYawInit) {
            recYaw = headYaw();
            recYawInit = true;
        }
    }
    function clearBodyMode(): void {
        bodyMode = -1;
    }
    function recRoomTick(): void {
        try {
            // Quaternion.Lerp(recBodyRotary.rotation, Euler(0, headYaw, 0), dt * 6.5) -> smooth the yaw.
            const target = headYaw();
            let diff = target - recYaw;
            while (diff > 180) diff -= 360;
            while (diff < -180) diff += 360;
            recYaw += diff * Math.min(1, dt() * 6.5);
            bodyMode = 3;
            bodyPatchTick();
        } catch (e) {
            log("recRoomBody", e);
        }
    }
    function freezeBodyRotationTick(): void {
        try {
            const inp = inputs();
            if (!inp.rightGrab) recYaw = headYaw();
            bodyMode = 3;
            bodyPatchTick();
        } catch (e) {
            log("freezeBodyRotation", e);
        }
    }
    function dinnerboneTick(): void {
        try {
            const bt = api.LocalRig.field("bodyTransform").value;
            if (isNull(bt)) return;
            const pivot = api.getPos(bt);
            const axis = api.getFwd(bt);
            const q = qAngle(axis, 180);
            const t = rigT();
            const p = api.getPos(t);
            setPos(t, api.vAdd(pivot, qRotVec(q, api.vSub(p, pivot))));
            setRot(t, qM(q, api.getRot(t)));
        } catch (e) {
            log("dinnerbone", e);
        }
    }
    function spinBotTick(): void {
        try {
            setRot(rigT(), qM(api.getRot(rigT()), qE(0, (now() * 180) % 360, 0)));
        } catch (e) {
            log("spinBot", e);
        }
    }
    function spazBodyTick(): void {
        try {
            setRot(rigT(), randQuat());
        } catch (e) {
            log("spazBody", e);
        }
    }

    // -----------------------------------------------------------------------
    // Animations driven by the right primary button (A / X)
    // -----------------------------------------------------------------------
    function autoDanceTick(): void {
        try {
            if (!inputs().rightPrimary) {
                enableRig();
                return;
            }
            setRigEnabled(false);
            const bt = bodyT();
            const bp = bodyPos();
            const br = bodyRot();
            const f = frame();
            const offset = api.vAdd(api.vMul(right(bt), Math.cos(f / 20) * 0.3), api.Vector3.new(0, Math.abs(Math.sin(f / 20) * 0.2), 0));
            const base = api.vAdd(api.vAdd(bp, api.vMul(api.upVector, 0.15)), offset);
            const t = rigT();
            setPos(t, base);
            setRot(t, br);
            const ht = headTarget();
            if (ht != null) setRot(ht, br);
            const rv = right(t);
            const fv = fwd(t);
            const uv = up(t);
            const lt = leftTarget();
            const rt = rightTarget();
            const common = api.vAdd(base, api.vMul(fv, 0.2));
            const lpos = api.vAdd(api.vAdd(common, api.vMul(rv, -0.4)), api.vMul(uv, 0.3 + Math.sin(f / 20) * 0.2));
            const rpos = api.vAdd(api.vAdd(common, api.vMul(rv, 0.4)), api.vMul(uv, 0.3 - Math.sin(f / 20) * 0.2));
            if (lt != null) {
                setPos(lt, lpos);
                setRot(lt, br);
            }
            if (rt != null) {
                setPos(rt, rpos);
                setRot(rt, br);
            }
            fixHandRotation();
        } catch (e) {
            log("autoDance", e);
        }
    }
    function autoGriddyTick(): void {
        try {
            if (!inputs().rightPrimary) {
                enableRig();
                return;
            }
            setRigEnabled(false);
            const t = rigT();
            setPos(t, api.vAdd(api.getPos(t), api.vMul(fwd(t), 5 * dt())));
            const rr = api.getRot(t);
            const ht = headTarget();
            if (ht != null) setRot(ht, rr);
            const f = frame();
            const base = api.getPos(t);
            const rv = right(t);
            const fv = fwd(t);
            const uv = up(t);
            const along = api.vAdd(api.vMul(fv, 0.5 * Math.cos(f / 10)), api.vMul(uv, -0.5 * Math.abs(Math.sin(f / 10))));
            const lt = leftTarget();
            const rt = rightTarget();
            if (lt != null) {
                setPos(lt, api.vAdd(api.vAdd(base, api.vMul(rv, -0.33)), along));
                setRot(lt, rr);
            }
            if (rt != null) {
                setPos(rt, api.vAdd(api.vAdd(base, api.vMul(rv, 0.33)), along));
                setRot(rt, rr);
            }
            fixHandRotation();
        } catch (e) {
            log("autoGriddy", e);
        }
    }
    function autoTPoseTick(): void {
        try {
            if (!inputs().rightPrimary) {
                enableRig();
                return;
            }
            rigToBody();
            const t = rigT();
            const rr = api.getRot(t);
            const base = api.getPos(t);
            const rv = right(t);
            const ht = headTarget();
            if (ht != null) setRot(ht, rr);
            const lt = leftTarget();
            const rt = rightTarget();
            if (lt != null) {
                setPos(lt, api.vAdd(base, api.vMul(rv, -1)));
                setRot(lt, rr);
            }
            if (rt != null) {
                setPos(rt, api.vAdd(base, api.vMul(rv, 1)));
                setRot(rt, rr);
            }
            fixHandRotation();
        } catch (e) {
            log("autoTPose", e);
        }
    }
    function spinArmsPose(): void {
        const t = rigT();
        const rr = api.getRot(t);
        const base = api.getPos(t);
        const rv = right(t);
        const ht = headTarget();
        if (ht != null) setRot(ht, rr);
        const lt = leftTarget();
        const rt = rightTarget();
        if (lt != null) {
            setPos(lt, api.vAdd(base, api.vMul(rv, -1)));
            setRot(lt, rr);
        }
        if (rt != null) {
            setPos(rt, api.vAdd(base, api.vMul(rv, 1)));
            setRot(rt, rr);
        }
        fixHandRotation();
    }
    function helicopterTick(): void {
        try {
            if (!inputs().rightPrimary) {
                enableRig();
                return;
            }
            setRigEnabled(false);
            const t = rigT();
            setPos(t, api.vAdd(api.getPos(t), api.Vector3.new(0, 0.05, 0)));
            const e = eulerOf(api.getRot(t));
            setRot(t, qE(Number(e.field("x").value) || 0, (Number(e.field("y").value) || 0) + 10, Number(e.field("z").value) || 0));
            spinArmsPose();
        } catch (e) {
            log("helicopter", e);
        }
    }
    function beybladeTick(): void {
        try {
            if (!inputs().rightPrimary) {
                enableRig();
                return;
            }
            setRigEnabled(false);
            const t = rigT();
            setPos(t, api.vAdd(bodyPos(), api.vMul(api.upVector, 0.15)));
            const e = eulerOf(api.getRot(t));
            setRot(t, qE(Number(e.field("x").value) || 0, (Number(e.field("y").value) || 0) + 10, Number(e.field("z").value) || 0));
            spinArmsPose();
        } catch (e) {
            log("beyblade", e);
        }
    }
    let stillBeybladeStart: any = null;
    function stillBeybladeTick(): void {
        try {
            if (!inputs().rightPrimary) {
                stillBeybladeStart = null;
                enableRig();
                return;
            }
            if (stillBeybladeStart == null) stillBeybladeStart = api.vAdd(bodyPos(), api.vMul(api.upVector, 0.15));
            setRigEnabled(false);
            const t = rigT();
            setPos(t, stillBeybladeStart);
            const e = eulerOf(api.getRot(t));
            setRot(t, qE(Number(e.field("x").value) || 0, (Number(e.field("y").value) || 0) + 10, Number(e.field("z").value) || 0));
            spinArmsPose();
        } catch (e) {
            log("stillBeyblade", e);
        }
    }
    function stillBeybladeReset(): void {
        stillBeybladeStart = null;
        enableRig();
    }
    function fanTick(): void {
        try {
            if (!inputs().rightPrimary) {
                enableRig();
                return;
            }
            rigToBody();
            const t = rigT();
            const base = api.getPos(t);
            const rr = api.getRot(t);
            const ht = headTarget();
            if (ht != null) setRot(ht, rr);
            const tt = now() * 15;
            const v = api.vAdd(api.vMul(up(t), Math.cos(tt) * 2), api.vMul(right(t), Math.sin(tt) * 2));
            const lt = leftTarget();
            const rt = rightTarget();
            if (lt != null) {
                setPos(lt, api.vAdd(base, v));
                setRot(lt, rr);
            }
            if (rt != null) {
                setPos(rt, api.vSub(base, v));
                setRot(rt, rr);
            }
            fixHandRotation();
        } catch (e) {
            log("fan", e);
        }
    }
    function spazRigHandsTick(): void {
        try {
            if (!inputs().rightPrimary) {
                enableRig();
                return;
            }
            rigToBody();
            const ht = headTarget();
            if (ht != null) setRot(ht, api.getRot(headT()));
            const lt = leftTarget();
            const rt = rightTarget();
            if (lt != null) {
                setPos(lt, api.vAdd(api.getPos(api.leftHandTransform), api.vMul(api.getFwd(lt), 3)));
                setRot(lt, randQuat());
            }
            if (rt != null) {
                setPos(rt, api.vAdd(api.getPos(api.rightHandTransform), api.vMul(api.getFwd(rt), 3)));
                setRot(rt, randQuat());
            }
        } catch (e) {
            log("spazRigHands", e);
        }
    }
    function spazRealHandsTick(): void {
        try {
            if (!inputs().rightPrimary) {
                enableRig();
                return;
            }
            const lc = ctlTf(true);
            const rc = ctlTf(false);
            if (lc != null) {
                setRot(lc, randQuat());
                setPos(lc, api.vAdd(api.getPos(api.leftHandTransform), api.vMul(api.getFwd(lc), 3)));
            }
            if (rc != null) {
                setRot(rc, randQuat());
                setPos(rc, api.vAdd(api.getPos(api.rightHandTransform), api.vMul(api.getFwd(rc), 3)));
            }
        } catch (e) {
            log("spazRealHands", e);
        }
    }

    // -----------------------------------------------------------------------
    // Ghost Animations (smoothed rig pose), Minecraft Animations
    // -----------------------------------------------------------------------
    let gaInit = false;
    let gaHeadPos: any = null;
    let gaHeadRot: any = null;
    let gaLPos: any = null;
    let gaLRot: any = null;
    let gaRPos: any = null;
    let gaRRot: any = null;
    function ghostAnimationsTick(): void {
        try {
            const hPos = api.getPos(headT());
            const hRot = api.getRot(headT());
            const lPos = api.getPos(api.leftHandTransform);
            const lRot = api.getRot(api.leftHandTransform);
            const rPos = api.getPos(api.rightHandTransform);
            const rRot = api.getRot(api.rightHandTransform);
            if (!gaInit) {
                gaInit = true;
                gaHeadPos = hPos;
                gaHeadRot = hRot;
                gaLPos = lPos;
                gaLRot = lRot;
                gaRPos = rPos;
                gaRRot = rRot;
            }
            const step = (cur: any, live: any): any => {
                if (api.vDist(cur, live) <= 0.05) return cur;
                const d = api.vDist(cur, live);
                return api.vAdd(cur, api.vMul(api.vDiv(api.vSub(live, cur), d), 0.01));
            };
            const stepRot = (cur: any, live: any): any => {
                try {
                    const ang = Number(api.Quaternion.method("Angle", 2).invoke(cur, live)) || 0;
                    if (ang <= 11.5) return cur;
                    return api.Quaternion.method("RotateTowards", 2).invoke(cur, live, 2.0);
                } catch (e) {
                    return live;
                }
            };
            gaHeadPos = step(gaHeadPos, hPos);
            gaLPos = step(gaLPos, lPos);
            gaRPos = step(gaRPos, rPos);
            gaHeadRot = stepRot(gaHeadRot, hRot);
            gaLRot = stepRot(gaLRot, lRot);
            gaRRot = stepRot(gaRRot, rRot);
            setRigEnabled(false);
            const t = rigT();
            setPos(t, api.vSub(gaHeadPos, api.Vector3.new(0, 0.15, 0)));
            setRot(t, qE(0, eulerY(gaHeadRot), 0));
            const ht = headTarget();
            if (ht != null) setRot(ht, gaHeadRot);
            const lt = leftTarget();
            const rt = rightTarget();
            if (lt != null) {
                setPos(lt, gaLPos);
                setRot(lt, gaLRot);
            }
            if (rt != null) {
                setPos(rt, gaRPos);
                setRot(rt, gaRRot);
            }
            fixHandRotation();
        } catch (e) {
            log("ghostAnimations", e);
        }
    }
    function ghostAnimationsReset(): void {
        gaInit = false;
        gaHeadPos = gaHeadRot = gaLPos = gaLRot = gaRPos = gaRRot = null;
        enableRig();
    }
    function minecraftTick(): void {
        try {
            setRigEnabled(false);
            rigToBody();
            const bt = bodyT();
            const bp = bodyPos();
            const br = bodyRot();
            const ht = headTarget();
            if (ht != null) setRot(ht, br);
            const lt = leftTarget();
            const rt = rightTarget();
            if (lt != null) setRot(lt, br);
            if (rt != null) setRot(rt, br);
            const inp = inputs();
            const rv = right(bt);
            const uv = up(bt);
            const fv = fwd(bt);
            const down = api.vMul(uv, -1);
            const swing = Math.sin(frame() / 10);
            const lBase = api.vAdd(api.vAdd(api.vMul(rv, -0.25), down), inp.rightPrimary ? api.vMul(fv, swing) : api.zeroVector);
            const rBase = api.vAdd(api.vAdd(api.vMul(rv, 0.25), down), inp.rightPrimary ? api.vMul(fv, -swing) : api.zeroVector);
            if (lt != null) setPos(lt, api.vAdd(bp, lBase));
            if (rt != null) setPos(rt, api.vAdd(bp, rBase));
            if (inp.rightSecondary && rt != null) {
                const rh = api.rightHandTransform;
                const dir = api.vLerp(api.getFwd(rh), neg(up(rh)), 0.5);
                setPos(rt, api.vAdd(api.vAdd(bp, api.vMul(rv, 0.25)), api.vMul(dir, 2)));
                setRot(rt, api.getRot(rh));
            }
            fixHandRotation();
        } catch (e) {
            log("minecraft", e);
        }
    }

    // -----------------------------------------------------------------------
    // Stare / eye contact / floating / bees
    // -----------------------------------------------------------------------
    function stareNearbyTick(): void {
        try {
            const rig = closestOtherRig();
            const ht = headTarget();
            if (rig == null || ht == null) return;
            const q = lookRot(api.getPos(ht), rigHeadPos(rig));
            if (q != null) setRot(ht, q);
        } catch (e) {
            log("stareNearby", e);
        }
    }
    let stareGunLocked: any = null;
    let stareGunHeld = false;
    function stareGunTick(): void {
        try {
            const inp = inputs();
            if (!inp.rightGrab) {
                if (stareGunHeld) {
                    stareGunHeld = false;
                    stareGunLocked = null;
                    api.cleanupGun();
                }
                return;
            }
            stareGunHeld = true;
            const gun = api.renderGun();
            if (inp.rightTrigger && gun != null && gun.ray != null) {
                const target = api.getComponentInParent(gun.ray.method("get_collider").invoke(), api.VRRig);
                if (target != null && !isNull(target) && !api.playerIsLocal(target)) stareGunLocked = target;
            }
            const ht = headTarget();
            const rig = stareGunLocked;
            if (ht != null && rig != null) {
                try {
                    if (rig.handle != null && rig.handle.isNull()) {
                        stareGunLocked = null;
                        return;
                    }
                } catch (e0) {
                    stareGunLocked = null;
                    return;
                }
                const q = lookRot(api.getPos(ht), rigHeadPos(rig));
                if (q != null) setRot(ht, q);
            }
        } catch (e) {
            log("stareGun", e);
        }
    }
    function stareGunReset(): void {
        stareGunLocked = null;
        stareGunHeld = false;
        try {
            api.cleanupGun();
        } catch (e) {}
    }
    function eyeContactTick(): void {
        try {
            const ht = headTarget();
            if (ht == null) return;
            const myHead = api.getPos(headT());
            const n = api.rigCount();
            for (let i = 0; i < n; i++) {
                const rig = api.rigAt(i);
                if (isNull(rig) || api.playerIsLocal(rig)) continue;
                const hp = rigHeadPos(rig);
                const tf = api.getTransform(rig);
                let rf = api.getFwd(tf);
                try {
                    const hm = rig.field("headMesh").value;
                    if (!isNull(hm)) rf = api.getFwd(hm);
                } catch (e0) {}
                const dir = api.vSub(myHead, hp);
                const d = api.vDist(myHead, hp);
                if (!(d > 0.0001)) continue;
                const dot = Number(api.cm(api.Vector3, "Dot", 2).invoke(rf, api.vDiv(dir, d))) || 0;
                if (dot > 0.85) {
                    const q = lookRot(api.getPos(ht), hp);
                    if (q != null) setRot(ht, q);
                    break;
                }
            }
        } catch (e) {
            log("eyeContact", e);
        }
    }
    let floatBase: any = null;
    function saveFloatOffset(): void {
        try {
            const p = part("head");
            if (p == null) return;
            const o = p.field("trackingPositionOffset").value;
            floatBase = [Number(o.field("x").value) || 0, Number(o.field("y").value) || 0, Number(o.field("z").value) || 0];
        } catch (e) {
            floatBase = null;
        }
    }
    function writeHeadTrackPos(x: number, y: number, z: number): void {
        const p = part("head");
        if (p == null) return;
        const o = p.field("trackingPositionOffset").value;
        o.field("x").value = x;
        o.field("y").value = y;
        o.field("z").value = z;
    }
    function floatingRigTick(): void {
        try {
            if (floatBase == null) saveFloatOffset();
            const b = floatBase || [0, 0, 0];
            writeHeadTrackPos(b[0], b[1] + 0.65 + Math.sin(frame() / 40) * 0.2, b[2]);
        } catch (e) {
            log("floatingRig", e);
        }
    }
    function floatingRigReset(): void {
        try {
            const b = floatBase || [0, 0, 0];
            writeHeadTrackPos(b[0], b[1], b[2]);
        } catch (e) {}
        floatBase = null;
    }
    let beesNext = 0;
    function beesTick(): void {
        try {
            setRigEnabled(false);
            const t = now();
            if (t < beesNext) return;
            beesNext = t + 0.777;
            const target = closestOtherRig();
            if (target == null) return;
            const tp = api.getPos(api.getTransform(target));
            setPos(rigT(), api.vAdd(tp, api.upVector));
            const lt = leftTarget();
            const rt = rightTarget();
            if (lt != null) setPos(lt, tp);
            if (rt != null) setPos(rt, tp);
            mapMineAll();
        } catch (e) {
            log("bees", e);
        }
    }

    // -----------------------------------------------------------------------
    // Hand-driven helpers + traversal
    // -----------------------------------------------------------------------
    function autoFunnyRunTick(): void {
        try {
            const inp = inputs();
            if (!inp.rightGrab) return;
            const ht = headT();
            const hp = api.getPos(ht);
            const hf = fwd(ht);
            const hr = right(ht);
            const f = frame();
            const rPos = api.vAdd(api.vAdd(api.vAdd(hp, api.vMul(hf, Math.cos(f) / 10)), api.Vector3.new(0, -0.5 - Math.sin(f) / 7, 0)), api.vMul(hr, inp.leftGrab ? -0.05 : 0));
            setPos(api.rightHandTransform, rPos);
            if (inp.leftGrab) {
                const lPos = api.vAdd(api.vAdd(api.vAdd(hp, api.vMul(hf, Math.cos(f + 180) / 10)), api.Vector3.new(0, -0.5 - Math.sin(f + 180) / 7, 0)), api.vMul(hr, 0.05));
                setPos(api.leftHandTransform, lPos);
            }
        } catch (e) {
            log("autoFunnyRun", e);
        }
    }
    function autoPinchClimbTick(): void {
        try {
            if (!inputs().rightGrab) return;
            const ht = headT();
            const hp = api.getPos(ht);
            const hr = right(ht);
            const hu = up(ht);
            const hf = fwd(ht);
            const tt = frame() / 3;
            const side = 0.4 + Math.cos(tt) * 0.4;
            const rise = Math.sin(tt) * 0.6;
            setPos(api.rightHandTransform, api.vAdd(api.vAdd(api.vAdd(hp, api.vMul(hr, side)), api.vMul(hu, rise)), api.vMul(hf, 0.75)));
            setPos(api.leftHandTransform, api.vAdd(api.vAdd(api.vAdd(hp, api.vMul(hr, -side)), api.vMul(hu, rise)), api.vMul(hf, 0.75)));
        } catch (e) {
            log("autoPinchClimb", e);
        }
    }
    function autoElevatorClimbTick(): void {
        try {
            if (!inputs().rightGrab) return;
            const ht = headT();
            const hp = api.getPos(ht);
            const tt = frame() / 3;
            const side = 0.4 + Math.cos(tt) * 0.4;
            const rise = Math.sin(tt) * 0.6;
            setPos(api.rightHandTransform, api.vAdd(api.vAdd(api.vAdd(hp, api.vMul(right(ht), side)), api.vMul(up(ht), rise)), api.vMul(fwd(ht), 0.75)));
        } catch (e) {
            log("autoElevatorClimb", e);
        }
    }
    function safetyBubbleTick(): void {
        try {
            const bp = bodyPos();
            const n = api.rigCount();
            for (let i = 0; i < n; i++) {
                const rig = api.rigAt(i);
                if (isNull(rig) || api.playerIsLocal(rig)) continue;
                const rp = api.getPos(api.getTransform(rig));
                if (api.vDist(rp, bp) >= 2) continue;
                const diff = api.vSub(bp, rp);
                const flat = api.Vector3.new(Number(diff.field("x").value) || 0, 0, Number(diff.field("z").value) || 0);
                const len = api.vDist(flat, api.zeroVector);
                const dir = len > 0.0001 ? api.vDiv(flat, len) : api.getFwd(api.getTransform(api.headCollider));
                api.teleportPlayer(api.vAdd(bp, api.vMul(dir, 2)));
            }
        } catch (e) {
            log("safetyBubble", e);
        }
    }
    let flipping = false;
    let flipStart = 0;
    let flipFrom: any = null;
    let flipAxis: any = null;
    let flipWasPrimary = false;
    let flipWasSecondary = false;
    function flipTick(): void {
        try {
            const inp = inputs();
            const pressed = (inp.rightPrimary && !flipWasPrimary) || (inp.rightSecondary && !flipWasSecondary);
            flipWasPrimary = inp.rightPrimary;
            flipWasSecondary = inp.rightSecondary;
            if (!flipping && pressed) {
                try {
                    if (!api.cm(api.LocalRig, "get_enabled", 0).invoke()) return;
                } catch (e0) {}
                flipping = true;
                flipStart = now();
                flipFrom = rigRot();
                flipAxis = inp.rightPrimary ? right(rigT()) : neg(right(rigT()));
            }
            if (!flipping) return;
            const t = (now() - flipStart) / 1.0;
            const rig = rigT();
            if (t >= 1) {
                flipping = false;
                setRot(rig, flipFrom);
                return;
            }
            const rot = qM(qAngle(flipAxis, -360 * t), flipFrom);
            setRot(rig, qM(qE(0, eulerY(bodyRot()), 0), rot));
        } catch (e) {
            log("flip", e);
        }
    }
    function flipReset(): void {
        flipping = false;
    }

    const FOREST_PATH = "Environment Objects/LocalObjects_Prefab/ForestToHoverboard/TurnOnInForestAndHoverboard/ForestDome_CollisionOnly";
    const forestHidden: any[] = [];
    function removeForestColliders(): void {
        try {
            const go = api.getObject(FOREST_PATH);
            if (isNull(go)) return;
            const tr = api.getTransform(go);
            for (let i = 2; i < 4; i++) {
                try {
                    const child = api.cm(tr, "GetChild", 1).invoke(i);
                    const cgo = api.cm(child, "get_gameObject", 0).invoke();
                    if (isNull(cgo)) continue;
                    cgo.method("SetActive").invoke(false);
                    forestHidden.push(cgo);
                } catch (e) {}
            }
        } catch (e) {
            log("removeForestColliders", e);
        }
    }
    function restoreForestColliders(): void {
        for (const g of forestHidden) {
            try {
                g.method("SetActive").invoke(true);
            } catch (e) {}
        }
        forestHidden.length = 0;
    }

    let savedHistorySize: number | null = null;
    function lowFpsEnable(): void {
        try {
            savedHistorySize = Number(api.GTPlayer.field("velocityHistorySize").value) || 12;
        } catch (e) {
            savedHistorySize = null;
        }
    }
    function lowFpsTick(): void {
        try {
            api.fieldOf(api.GTPlayer, "velocityHistorySize").value = 12;
            api.cm(api.GTPlayer, "InitializeValues", 0).invoke();
        } catch (e) {
            log("lowFpsMovement", e);
        }
    }
    function lowFpsDisable(): void {
        try {
            if (savedHistorySize != null) api.fieldOf(api.GTPlayer, "velocityHistorySize").value = savedHistorySize;
            api.cm(api.GTPlayer, "InitializeValues", 0).invoke();
        } catch (e) {}
        savedHistorySize = null;
    }

    // -----------------------------------------------------------------------
    // Registration
    // -----------------------------------------------------------------------
    const RIG_ON_OFF = "λ:() => VRRig.LocalRig.enabled = true";
    api.reg(RIG_ON_OFF, { disable: enableRig });

    // Freeze / pose family
    api.reg("Movement.FreezeRigLimbs", { tick: freezeRigLimbsTick, disable: enableRig });
    api.reg("Movement.FreezeRigBody", { tick: freezeRigBodyTick, disable: enableRig });
    api.reg("Movement.FreezeRig", { tick: freezeRigTick, disable: freezeRigReset });
    api.reg("λ:() => { VRRig.LocalRig.enabled = true; Movement.startPosition = null; }", { disable: freezeRigReset });
    api.reg("Movement.ParalyzeRig", { tick: paralyzeTick, disable: enableRig });
    api.reg("Movement.ChickenRig", { tick: chickenTick, disable: enableRig });
    api.reg("Movement.AmputateRig", { tick: amputateTick, disable: enableRig });
    api.reg("Decapitate Rig", { tick: decapitateTick, disable: enableRig });
    api.reg("Fake Full Body Tracking", { tick: fakeFbtTick });
    api.reg("Movement.SpiderCrawl", { tick: spiderCrawlTick });
    api.reg("Movement.UpwardsBody", { tick: upwardsBodyTick });

    // Body rotation patch modes
    api.reg("λ:() => Movement.SetBodyPatch(true)", {
        enable: () => setBodyMode(0),
        tick: bodyPatchTick,
        disable: clearBodyMode
    });
    api.reg("λ:() => Movement.SetBodyPatch(true, 1)", {
        enable: () => setBodyMode(1),
        tick: bodyPatchTick,
        disable: clearBodyMode
    });
    api.reg("λ:() => Movement.SetBodyPatch(true, 2)", {
        enable: () => setBodyMode(2),
        tick: bodyPatchTick,
        disable: clearBodyMode
    });
    api.reg("λ:() => Movement.SetBodyPatch(false)", { disable: clearBodyMode });
    api.reg("Movement.RecRoomBody", {
        enable: () => setBodyMode(3),
        tick: recRoomTick,
        disable: clearBodyMode
    });
    api.reg("Movement.FreezeBodyRotation", {
        enable: () => setBodyMode(3),
        tick: freezeBodyRotationTick,
        disable: clearBodyMode
    });

    // Shared "ghostException" action key: Spaz Full Body, Dinnerbone and Spin Bot each have their own
    // on/off actions, so the shared action tick runs whichever of the three are enabled.
    let spazBodyOn = false;
    let dinnerboneOn = false;
    let spinBotOn = false;
    api.reg("λ:() => ghostException = true", {
        tick: () => {
            if (spazBodyOn) spazBodyTick();
            if (dinnerboneOn) dinnerboneTick();
            if (spinBotOn) spinBotTick();
        }
    });
    api.reg("λ:() => TorsoPatch.VRRigLateUpdate += Movement.VRRigLateUpdate_SpazBody", { enable: () => (spazBodyOn = true) });
    api.reg("λ:() => { TorsoPatch.VRRigLateUpdate -= Movement.VRRigLateUpdate_SpazBody; ghostException = false; }", { disable: () => (spazBodyOn = false) });
    api.reg("λ:() => TorsoPatch.VRRigLateUpdate += Movement.VRRigLateUpdate_Dinnerbone", { enable: () => (dinnerboneOn = true) });
    api.reg("λ:() => { TorsoPatch.VRRigLateUpdate -= Movement.VRRigLateUpdate_Dinnerbone; ghostException = false; }", { disable: () => (dinnerboneOn = false) });
    api.reg("λ:() => TorsoPatch.VRRigLateUpdate += Movement.TorsoPatch_VRRigLateUpdate", { enable: () => (spinBotOn = true) });
    api.reg("λ:() => { TorsoPatch.VRRigLateUpdate -= Movement.TorsoPatch_VRRigLateUpdate; ghostException = false; }", { disable: () => (spinBotOn = false) });

    // Primary-button animations
    api.reg("Movement.AutoDance", { tick: autoDanceTick, disable: enableRig });
    api.reg("Movement.AutoGriddy", { tick: autoGriddyTick, disable: enableRig });
    api.reg("Movement.AutoTPose", { tick: autoTPoseTick, disable: enableRig });
    api.reg("Movement.Helicopter", { tick: helicopterTick, disable: enableRig });
    api.reg("Movement.Beyblade", { tick: beybladeTick, disable: enableRig });
    api.reg("Movement.StillBeyblade", { tick: stillBeybladeTick, disable: stillBeybladeReset });
    api.reg("λ:() => Movement.stillBeybladeStartPos = Vector3.zero", { disable: stillBeybladeReset });
    api.reg("Movement.Fan", { tick: fanTick, disable: enableRig });
    api.reg("Movement.SpazHands", { tick: spazRigHandsTick, disable: enableRig });
    api.reg("Movement.SpazRealHands", { tick: spazRealHandsTick, disable: enableRig });
    api.reg("Movement.GhostAnimations", { tick: ghostAnimationsTick, disable: ghostAnimationsReset });
    api.reg("Movement.DisableGhostAnimations", { disable: ghostAnimationsReset });
    api.reg("Movement.MinecraftAnimations", { tick: minecraftTick, disable: enableRig });

    // Stare / eye contact / floating / bees
    api.reg("Stare at Nearby", { tick: stareNearbyTick });
    api.reg("Movement.StareAtGun", { tick: stareGunTick, disable: stareGunReset });
    api.reg("λ:() => TorsoPatch.VRRigLateUpdate -= Movement.StareAtTarget", { disable: stareGunReset });
    api.reg("Eye Contact", { tick: eyeContactTick });
    api.reg("Movement.FloatingRig", { enable: saveFloatOffset, tick: floatingRigTick, disable: floatingRigReset });
    api.reg("Movement.EnableFloatingRig", { enable: saveFloatOffset });
    api.reg("Movement.DisableFloatingRig", { disable: floatingRigReset });
    api.reg("Movement.Bees", { tick: beesTick, disable: enableRig });

    // Hand helpers + traversal
    api.reg("Movement.AutoFunnyRun", { tick: autoFunnyRunTick });
    api.reg("Movement.AutoPinchClimb", { tick: autoPinchClimbTick });
    api.reg("Movement.AutoElevatorClimb", { tick: autoElevatorClimbTick });
    api.reg("Movement.SafetyBubble", { tick: safetyBubbleTick });
    api.reg("Flip [A] [B]", { tick: flipTick, disable: flipReset });
    api.reg("Flip <color=grey>[</color><color=green>A</color><color=grey>]</color> <color=grey>[</color><color=green>B</color><color=grey>]</color>", { tick: flipTick, disable: flipReset });
    api.reg("λ:() => { TorsoPatch.VRRigLateUpdate -= Movement.Flip; Movement.UnflipCharacter(); }", { disable: flipReset });
    api.reg("Movement.RemoveForestColliders", { enable: removeForestColliders });
    api.reg("Movement.RestoreForestColliders", { disable: restoreForestColliders });
    api.reg("Low FPS Movement", { tick: lowFpsTick });
    api.reg("Movement.LowFPSMovement", { enable: lowFpsEnable });
    api.reg("λ:() => GorillaTagger.Instance._forceFramerateCheck = true", { disable: lowFpsDisable });
}
