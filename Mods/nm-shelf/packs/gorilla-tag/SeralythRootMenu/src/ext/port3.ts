// Extension module: camera/tablet, balloon, glider, hoverboard, monster tools and local fun
// (part of the "port 100" batch). Owner: agent "port3". See ./api.ts for the ExtApi contract.
//
// Wired here (Seralyth Fun.cs / Overpowered.cs behavior, using only ExtApi):
//   Camera / Tablet (14) ......... CameraGun, TabletGun, GrabCamera, GrabTablet, SpazCamera,
//                                  SpazTablet, OrbitCamera, OrbitTablet, CameraAura, TabletAura,
//                                  BecomeCamera, BecomeTablet, DestroyCamera, DestroyTablet.
//   Balloons (8) ................. BalloonGun, GrabBalloons, SpazBalloons, OrbitBalloons,
//                                  BalloonAura, BecomeBalloon, DestroyBalloons, PopAllBalloons.
//   Gliders (7) .................. GliderGun, GrabGliders, SpazGliders, OrbitGliders, GliderAura,
//                                  DestroyGliders, RespawnGliders.
//   Hoverboards (5) .............. HoverboardGun, SpazHoverboard, OrbitHoverboards,
//                                  HoverboardAura, BecomeHoverboard.
//   Monsters (7, master only) .... SlowMonsters, FastMonsters (+ FixMonsters off key),
//                                  GrabMonsters, MonsterGun, SpazMonsters, OrbitMonsters,
//                                  DestroyMonsters.
//   Local fun (29) ............... LSD (ground fog hue shift), Mute DJ Sets, Spaz All Moles,
//                                  Auto Start Moles, Get/Remove Builder Watch, Sticky Holdables,
//                                  Spaz Holdables, Unlimited Building, Max/Add/Remove Currency Self,
//                                  Invincibility, Spaz Accessories, Spaz Cosmetics [Others],
//                                  Spaz Balloon Cosmetics [T], Disable Cosmetics on Tag,
//                                  Spaz Tool Stations, Purchase All Tool Stations, Infinite Jet Fuel,
//                                  Infinite Platforms, Infinite Resources, Complete All Quests,
//                                  Claim All Terminals, Unlock All Gadgets, No Blaster Cooldown,
//                                  Noclip Building, Multi Grab, Block Size Toggle.
//
// Quest adaptations (same result, no Harmony patches on this runtime):
//   - Harmony prefix/postfix patches (FuelPatch, PlatformPatch, CooldownPatch, UnlimitPatches,
//     noclip layers) are re-applied from the mod tick.
//   - LSD uses ZoneShaderSettings.SetGroundFogValue like Fun.HueShift.
//   - Unlimited Building only raises the held-piece stack limit; the piece-limit patch has no Quest
//     equivalent.
//   - Invincibility restores hp to maxHp; the Ghost -> Alive state change needs the Ghost Reactor
//     manager RPC and is skipped.
//   - Auto Start Moles presses the mole machine button once per second (the Quest build has no
//     readable WhackAMole.GameState enum to tell Off / TimesUp apart).
import { ExtApi } from "./api";

export function install(api: ExtApi): void {
    const S = (s: string) => api.Il2Cpp.string(s);
    const inputs = () => api.inputs();
    const zero = api.zeroVector;

    // -----------------------------------------------------------------------
    // Generic IL2CPP helpers
    // -----------------------------------------------------------------------
    function isNull(o: any): boolean {
        if (o == null) return true;
        try {
            if (o.handle != null && o.handle.isNull()) return true;
        } catch (e) {
            /* plain JS value */
        }
        return false;
    }
    function numOf(v: any): number {
        if (typeof v === "number") return v;
        const n = parseInt(String(v), 10);
        return isNaN(n) ? 0 : n;
    }
    function toArray(arr: any): any[] {
        const out: any[] = [];
        if (arr == null) return out;
        try {
            const len = arr.length !== undefined ? arr.length : arr.method("get_Length").invoke();
            const n = numOf(len);
            for (let i = 0; i < n; i++) out.push(arr.get ? arr.get(i) : arr.method("get_Item").invoke(i));
        } catch (e) {
            /* not a sequence */
        }
        return out;
    }
    function field(o: any, name: string): any {
        try {
            return o.field(name).value;
        } catch (e) {
            return null;
        }
    }
    function call(o: any, name: string, ...args: any[]): any {
        return api.cm(o, name, args.length).invoke(...args);
    }
    function findClass(name: string): any {
        try {
            return api.classOrNull(name);
        } catch (e) {
            return null;
        }
    }
    function findAll(name: string): any[] {
        const cls = findClass(name);
        if (cls == null) return [];
        try {
            const arr = api.Object.method("FindObjectsOfType").inflate(cls).invoke();
            const out: any[] = [];
            for (const o of toArray(arr)) if (!isNull(o)) out.push(o);
            return out;
        } catch (e) {
            return [];
        }
    }
    function each(list: any[], where: string, fn: (o: any) => void): void {
        for (const o of list) {
            try {
                fn(o);
            } catch (e) {
                api.logError(where, e);
            }
        }
    }
    function tf(o: any): any {
        return api.getTransform(o);
    }
    function setPos(o: any, p: any): void {
        tf(o).method("set_position").invoke(p);
    }
    function setRot(o: any, r: any): void {
        tf(o).method("set_rotation").invoke(r);
    }
    const headT = () => api.getTransform(api.headCollider);
    const headPos = () => api.getPos(headT());
    const rndVec = (s: number) => [(Math.random() * 2 - 1) * s, (Math.random() * 2 - 1) * s, (Math.random() * 2 - 1) * s];
    const rndQuat = () => api.qEuler(Math.random() * 360, Math.random() * 360, Math.random() * 360);
    const rndColor = () => [Math.random(), Math.random(), Math.random(), 1];
    const upBy = (p: any, h: number) => api.vAdd(p, [0, h, 0]);
    const frame = () => api.getFrame();
    const time = () => api.getTime();
    function setCompEnabled(o: any, on: boolean): void {
        try {
            api.cm(o, "set_enabled", 1).invoke(on);
        } catch (e) {
            try {
                o.field("enabled").value = on;
            } catch (e2) {
                /* optional */
            }
        }
    }
    function hideRig(): void {
        try {
            api.cm(api.LocalRig, "set_enabled", 1).invoke(false);
            const bodyP = api.getPos(api.getTransform(api.bodyCollider));
            api.getTransform(api.LocalRig).method("set_position").invoke(api.vAdd(bodyP, [0, -99999, 0]));
        } catch (e) {
            api.logError("hideRig", e);
        }
    }
    function localActor(): any {
        const lp = api.PhotonNetwork.method("get_LocalPlayer").invoke();
        return call(lp, "get_ActorNumber");
    }
    function isMaster(): boolean {
        try {
            const v = api.cm(api.NetworkSystem, "get_IsMasterClient", 0).invoke();
            if (v !== null && v !== undefined) return !!v;
        } catch (e) {
            /* next */
        }
        try {
            const f = field(api.NetworkSystem, "IsMasterClient");
            if (f !== null && f !== undefined) return !!f;
        } catch (e) {
            /* next */
        }
        return false;
    }
    let lastMasterWarn = 0;
    function requireMaster(): boolean {
        if (isMaster()) return true;
        const now = time();
        if (now - lastMasterWarn > 3) {
            lastMasterWarn = now;
            api.sendNotification("<color=grey>[</color><color=red>ERROR</color><color=grey>]</color> You are not master client.", false, 3);
        }
        return false;
    }
    // Gun hold / shoot state that follows Swap Gun Hand.
    function gunHold(): any {
        const g = api.gunInputs();
        if (!g.hold) return null;
        const res = api.renderGun();
        return {
            ray: res.ray,
            pointer: api.getPos(api.getTransform(res.gunPointer)),
            shoot: !!g.shoot
        };
    }
    function sendRigRpc(name: string, args: any[], target: number): void {
        try {
            const myRig = api.GorillaTagger.method("get_myVRRig").invoke();
            const arr = api.Il2Cpp.array(api.SystemObject, args);
            myRig.method("SendRPC", 3).overload("System.String", "Photon.Pun.RpcTarget", "System.Object[]").invoke(S(name), target, arr);
            api.sendAllOutgoing();
        } catch (e) {
            api.logError("rpc " + name, e);
        }
    }

    // -----------------------------------------------------------------------
    // Camera / tablet (LckSocialCameraManager._networkedCococam / _networkedTablet)
    // -----------------------------------------------------------------------
    function cameraObj(kind: "camera" | "tablet"): any {
        const mgrCls = findClass("LckSocialCameraManager");
        if (mgrCls == null) return null;
        let mgr: any = field(mgrCls, "Instance");
        if (isNull(mgr)) {
            try {
                mgr = mgrCls.method("get_Instance").invoke();
            } catch (e) {
                mgr = null;
            }
        }
        if (isNull(mgr)) return null;
        const name = kind === "camera" ? "_networkedCococam" : "_networkedTablet";
        let cam: any = field(mgr, name);
        if (isNull(cam)) {
            try {
                cam = mgr.method("get" + name, 0).invoke();
            } catch (e) {
                cam = null;
            }
        }
        return isNull(cam) ? null : cam;
    }
    function cameraVisuals(cam: any, on: boolean): void {
        try {
            const visual = field(cam, "m_CameraVisuals");
            if (!isNull(visual)) {
                call(visual, "SetNetworkedVisualsActive", on);
                call(visual, "SetRecordingState", on);
            }
        } catch (e) {
            /* visuals optional */
        }
    }
    function cameraShow(cam: any): void {
        try {
            cam.field("visible").value = true;
        } catch (e) {
            /* optional */
        }
        try {
            cam.field("recording").value = true;
        } catch (e) {
            /* optional */
        }
        cameraVisuals(cam, true);
    }
    function cameraHide(cam: any): void {
        try {
            cam.field("visible").value = false;
        } catch (e) {
            /* optional */
        }
        try {
            cam.field("recording").value = false;
        } catch (e) {
            /* optional */
        }
        cameraVisuals(cam, false);
    }
    function cameraMove(cam: any, p: any, r?: any): void {
        try {
            tf(cam).method("set_position").invoke(p);
            if (r !== undefined) tf(cam).method("set_rotation").invoke(r);
        } catch (e) {
            /* optional */
        }
    }
    function cameraTick(kind: "camera" | "tablet", fn: (cam: any) => void): () => void {
        return () => {
            try {
                const cam = cameraObj(kind);
                if (cam != null) fn(cam);
            } catch (e) {
                api.logError("camera " + kind, e);
            }
        };
    }
    function orbitPos(deg: number, radius: number, height: number): any {
        const a = (deg + frame() / 30) * (Math.PI / 180);
        return api.vAdd(headPos(), [Math.cos(a) * radius, height, Math.sin(a) * radius]);
    }
    function gunAimTick(kind: "camera" | "tablet"): () => void {
        return () => {
            const g = gunHold();
            if (g == null || !g.shoot) return;
            const cam = cameraObj(kind);
            if (cam == null) return;
            cameraShow(cam);
            cameraMove(cam, upBy(g.pointer, 1));
        };
    }
    function grabTick(kind: "camera" | "tablet"): () => void {
        return () => {
            if (!inputs().rightGrab) return;
            const cam = cameraObj(kind);
            if (cam == null) return;
            cameraShow(cam);
            cameraMove(cam, api.getPos(api.rightHandTransform), api.getRot(api.rightHandTransform));
        };
    }
    function spazTick(kind: "camera" | "tablet"): () => void {
        return cameraTick(kind, (cam) => {
            cameraShow(cam);
            setRot(cam, rndQuat());
        });
    }
    function auraTick(kind: "camera" | "tablet"): () => void {
        return cameraTick(kind, (cam) => {
            cameraShow(cam);
            cameraMove(cam, api.vAdd(headPos(), rndVec(1)), rndQuat());
        });
    }
    function becomeTick(kind: "camera" | "tablet"): () => void {
        return cameraTick(kind, (cam) => {
            hideRig();
            cameraShow(cam);
            cameraMove(cam, api.getPos(api.getTransform(api.bodyCollider)), api.getRot(headT()));
        });
    }
    function destroyClick(kind: "camera" | "tablet"): () => void {
        return () => {
            try {
                const cam = cameraObj(kind);
                if (cam != null) cameraHide(cam);
            } catch (e) {
                api.logError("destroy " + kind, e);
            }
        };
    }

    api.reg("Fun.CameraGun", { tick: gunAimTick("camera") });
    api.reg("Fun.TabletGun", { tick: gunAimTick("tablet") });
    api.reg("Fun.GrabCamera", { tick: grabTick("camera") });
    api.reg("Fun.GrabTablet", { tick: grabTick("tablet") });
    api.reg("Fun.SpazCamera", { tick: spazTick("camera") });
    api.reg("Fun.SpazTablet", { tick: spazTick("tablet") });
    api.reg("Fun.OrbitCamera", {
        tick: cameraTick("camera", (cam) => {
            cameraShow(cam);
            cameraMove(cam, orbitPos(240, 1, 1));
        })
    });
    api.reg("Fun.OrbitTablet", {
        tick: cameraTick("tablet", (cam) => {
            cameraShow(cam);
            cameraMove(cam, orbitPos(60, 1, 1));
        })
    });
    api.reg("Fun.CameraAura", { tick: auraTick("camera") });
    api.reg("Fun.TabletAura", { tick: auraTick("tablet") });
    api.reg("Fun.BecomeCamera", { tick: becomeTick("camera") });
    api.reg("Fun.BecomeTablet", { tick: becomeTick("tablet") });
    api.reg("Fun.DestroyCamera", { click: destroyClick("camera") });
    api.reg("Fun.DestroyTablet", { click: destroyClick("tablet") });

    // -----------------------------------------------------------------------
    // Balloons (BalloonHoldable)
    // -----------------------------------------------------------------------
    function balloonIsLocal(b: any): boolean {
        const owner = field(b, "ownerRig");
        if (isNull(owner)) return false;
        // VRRig.isLocal is a getter on this build; keep the field read as a fallback.
        try {
            return !!api.cm(owner, "get_isLocal", 0).invoke();
        } catch (e) {
            return !!field(owner, "isLocal");
        }
    }
    function balloonOwn(b: any): void {
        try {
            b.method("WorldShareableRequestOwnership").invoke();
        } catch (e) {
            /* optional */
        }
    }
    function eachBalloon(fn: (b: any, i: number) => void): void {
        const list = findAll("BalloonHoldable");
        for (let i = 0; i < list.length; i++) {
            try {
                fn(list[i], i);
            } catch (e) {
                api.logError("balloon", e);
            }
        }
    }
    api.reg("Fun.BalloonGun", {
        tick: () => {
            const g = gunHold();
            if (g == null || !g.shoot) return;
            eachBalloon((b) => {
                if (balloonIsLocal(b)) setPos(b, upBy(g.pointer, 1));
                else balloonOwn(b);
            });
        }
    });
    api.reg("Fun.GrabBalloons", {
        tick: () => {
            if (!inputs().rightGrab) return;
            eachBalloon((b) => {
                if (balloonIsLocal(b)) setPos(b, api.getPos(api.rightHandTransform));
                else balloonOwn(b);
            });
        }
    });
    api.reg("Fun.SpazBalloons", {
        tick: () => {
            eachBalloon((b) => {
                if (balloonIsLocal(b)) setRot(b, rndQuat());
                else balloonOwn(b);
            });
        }
    });
    api.reg("Fun.OrbitBalloons", {
        tick: () => {
            const list = findAll("BalloonHoldable");
            if (list.length === 0) return;
            eachBalloon((b, i) => {
                if (balloonIsLocal(b)) setPos(b, orbitPos((360 / list.length) * i, 5, 2));
                else balloonOwn(b);
            });
        }
    });
    api.reg("Fun.BalloonAura", {
        tick: () => {
            eachBalloon((b) => {
                if (balloonIsLocal(b)) {
                    setPos(b, api.vAdd(headPos(), rndVec(1)));
                    setRot(b, rndQuat());
                } else balloonOwn(b);
            });
        }
    });
    api.reg("Fun.BecomeBalloon", {
        tick: () => {
            hideRig();
            const bodyP = api.getPos(api.getTransform(api.bodyCollider));
            const headR = api.getRot(headT());
            eachBalloon((b) => {
                if (balloonIsLocal(b)) {
                    setPos(b, bodyP);
                    setRot(b, headR);
                } else balloonOwn(b);
            });
        }
    });
    api.reg("Fun.DestroyBalloons", {
        click: () => {
            eachBalloon((b) => {
                if (balloonIsLocal(b)) setPos(b, [99999, 99999, 99999]);
                else balloonOwn(b);
            });
        }
    });
    api.reg("Fun.PopAllBalloons", {
        click: () => {
            eachBalloon((b) => {
                try {
                    b.method("OwnerPopBalloon").invoke();
                } catch (e) {
                    /* optional */
                }
            });
        }
    });

    // -----------------------------------------------------------------------
    // Gliders (GliderHoldable)
    // -----------------------------------------------------------------------
    function gliderIsLocal(g: any): boolean {
        try {
            const view = api.cm(g, "get_GetView", 0).invoke();
            if (isNull(view)) return false;
            const owner = view.method("get_Owner").invoke();
            if (isNull(owner)) return false;
            const lp = api.PhotonNetwork.method("get_LocalPlayer").invoke();
            if (isNull(lp)) return false;
            try {
                const oh = owner.field("handle").value;
                const lh = lp.field("handle").value;
                if (oh != null && lh != null && typeof oh.equals === "function") return !!oh.equals(lh);
            } catch (e) {
                /* fall through */
            }
            return numOf(call(owner, "get_ActorNumber")) === numOf(call(lp, "get_ActorNumber"));
        } catch (e) {
            return false;
        }
    }
    function gliderHover(g: any): void {
        try {
            api.cm(g, "OnHover", 2).invoke(null, null);
        } catch (e) {
            /* optional */
        }
    }
    function eachGlider(fn: (g: any, i: number) => void): void {
        const list = findAll("GliderHoldable");
        for (let i = 0; i < list.length; i++) {
            try {
                fn(list[i], i);
            } catch (e) {
                api.logError("glider", e);
            }
        }
    }
    api.reg("Fun.GliderGun", {
        tick: () => {
            const g = gunHold();
            if (g == null || !g.shoot) return;
            eachGlider((gl) => {
                if (gliderIsLocal(gl)) setPos(gl, upBy(g.pointer, 1));
                else gliderHover(gl);
            });
        }
    });
    api.reg("Fun.GrabGliders", {
        tick: () => {
            if (!inputs().rightGrab) return;
            eachGlider((gl) => {
                if (gliderIsLocal(gl)) {
                    setPos(gl, api.getPos(api.rightHandTransform));
                    setRot(gl, api.getRot(api.rightHandTransform));
                } else gliderHover(gl);
            });
        }
    });
    api.reg("Fun.SpazGliders", {
        tick: () => {
            eachGlider((gl) => {
                if (gliderIsLocal(gl)) setRot(gl, rndQuat());
                else gliderHover(gl);
            });
        }
    });
    api.reg("Fun.OrbitGliders", {
        tick: () => {
            const list = findAll("GliderHoldable");
            if (list.length === 0) return;
            eachGlider((gl, i) => {
                if (gliderIsLocal(gl)) setPos(gl, orbitPos((360 / list.length) * i, 2, 1));
                else gliderHover(gl);
            });
        }
    });
    api.reg("Fun.GliderAura", {
        tick: () => {
            eachGlider((gl) => {
                if (gliderIsLocal(gl)) {
                    setPos(gl, api.vAdd(headPos(), rndVec(1)));
                    setRot(gl, rndQuat());
                } else gliderHover(gl);
            });
        }
    });
    api.reg("Fun.DestroyGliders", {
        click: () => {
            eachGlider((gl) => {
                if (gliderIsLocal(gl)) setPos(gl, [99999, 99999, 99999]);
                else gliderHover(gl);
            });
        }
    });
    api.reg("Fun.RespawnGliders", {
        click: () => {
            eachGlider((gl) => {
                if (gliderIsLocal(gl)) {
                    try {
                        api.cm(gl, "Respawn", 0).invoke();
                    } catch (e) {
                        /* optional */
                    }
                } else gliderHover(gl);
            });
        }
    });

    // -----------------------------------------------------------------------
    // Hoverboards (FreeHoverboardManager.SendDropBoardRPC / hoverboardVisual)
    // -----------------------------------------------------------------------
    let hoverNext = 0;
    function dropBoard(p: any, r: any, v: any, av: any, c: any): void {
        api.betaDropBoard(p, r, v, av, c);
    }
    // HoverboardVisual exposes its properties through getters on this build; field() is the fallback.
    function visGet(vis: any, prop: string): any {
        try {
            return api.cm(vis, "get_" + prop, 0).invoke();
        } catch (e) {
            return field(vis, prop);
        }
    }
    api.reg("Fun.HoverboardGun", {
        tick: () => {
            const g = gunHold();
            if (g == null || !g.shoot || time() < hoverNext) return;
            hoverNext = time() + 0.25;
            dropBoard(upBy(g.pointer, 1), rndQuat(), zero, zero, rndColor());
        }
    });
    api.reg("Fun.SpazHoverboard", {
        tick: () => {
            try {
                const vis = field(api.LocalRig, "hoverboardVisual");
                if (isNull(vis) || !visGet(vis, "IsHeld")) return;
                api.cm(vis, "SetIsHeld", 4).invoke(visGet(vis, "IsLeftHanded"), visGet(vis, "NominalLocalPosition"), rndQuat(), rndColor());
            } catch (e) {
                api.logError("SpazHoverboard", e);
            }
        }
    });
    api.reg("Fun.OrbitHoverboards", {
        tick: () => {
            if (time() < hoverNext) return;
            hoverNext = time() + 0.25;
            try {
                const frameDeg = frame() / 30;
                const amber = (deg: number) => [Math.cos((deg + frameDeg) * (Math.PI / 180)) * 2, 1, Math.sin((deg + frameDeg) * (Math.PI / 180)) * 2];
                const hp = headPos();
                let v3 = amber(0);
                let p2 = amber(-25);
                let dir = api.vNorm(api.vSub(p2, v3));
                dropBoard(api.vAdd(hp, v3), api.qEuler(0, 0, 0), api.vMul(dir, 6.5), [0, 360, 0], rndColor());
                v3 = amber(180);
                p2 = amber(155);
                dir = api.vNorm(api.vSub(p2, v3));
                dropBoard(api.vAdd(hp, v3), api.qEuler(0, 0, 0), api.vMul(dir, 6.5), [0, 360, 0], rndColor());
            } catch (e) {
                api.logError("OrbitHoverboards", e);
            }
        }
    });
    api.reg("Fun.HoverboardAura", {
        tick: () => {
            if (time() < hoverNext) return;
            hoverNext = time() + 0.25;
            try {
                dropBoard(api.vAdd(headPos(), rndVec(1)), rndQuat(), zero, zero, rndColor());
            } catch (e) {
                api.logError("HoverboardAura", e);
            }
        }
    });
    api.reg("Fun.BecomeHoverboard", {
        tick: () => {
            try {
                const bodyP = api.getPos(api.getTransform(api.bodyCollider));
                const headR = api.getRot(headT());
                api.cm(api.LocalRig, "set_enabled", 1).invoke(false);
                api.getTransform(api.LocalRig).method("set_position").invoke(api.vAdd(bodyP, [0, -1, 0]));
                api.GTPlayer.method("SetHoverAllowed").invoke(true, true);
                try {
                    api.cm(api.GTPlayer, "SetHoverActive", 1).invoke(true);
                } catch (e) {
                    /* optional */
                }
                const vis = field(api.LocalRig, "hoverboardVisual");
                if (!isNull(vis)) {
                    const parentT = visGet(vis, "NominalParentTransform");
                    if (!isNull(parentT)) {
                        const invPos = api.cm(parentT, "InverseTransformPoint", 1).invoke(bodyP);
                        const invRot = api.cm(parentT, "InverseTransformRotation", 1).invoke(headR);
                        api.cm(vis, "SetIsHeld", 4).invoke(true, invPos, invRot, field(api.LocalRig, "playerColor"));
                        try {
                            vis.field("interpolatedLocalPosition").value = visGet(vis, "NominalLocalPosition");
                            vis.field("interpolatedLocalRotation").value = visGet(vis, "NominalLocalRotation");
                        } catch (e) {
                            /* optional */
                        }
                    }
                }
                api.cm(api.GTPlayer, "SetHoverboardPosRot", 2).invoke(bodyP, headR);
            } catch (e) {
                api.logError("BecomeHoverboard", e);
            }
        }
    });

    // -----------------------------------------------------------------------
    // Monsters (MonkeyeAI, master client only)
    // -----------------------------------------------------------------------
    function eachMonster(fn: (m: any, i: number, all: any[]) => void): void {
        const list = findAll("MonkeyeAI");
        for (let i = 0; i < list.length; i++) {
            try {
                fn(list[i], i, list);
            } catch (e) {
                api.logError("monster", e);
            }
        }
    }
    function setMonsterSpeed(speed: number): void {
        if (!requireMaster()) return;
        eachMonster((m) => {
            m.field("speed").value = speed;
        });
    }
    function fixMonsters(): void {
        if (!requireMaster()) return;
        eachMonster((m) => {
            m.field("speed").value = 0.1;
        });
    }
    // These three catalog buttons have no action key: their text is the key, and the on/off keys are
    // resolved separately (FixMonsters / DisableUnlimitedBuilding below).
    api.reg("Slow Monsters", { tick: () => setMonsterSpeed(0.02) });
    api.reg("Fast Monsters", { tick: () => setMonsterSpeed(0.5) });
    api.reg("Fun.FixMonsters", { disable: () => { try { fixMonsters(); } catch (e) { api.logError("FixMonsters", e); } } });
    api.reg("Fun.GrabMonsters", {
        tick: () => {
            if (!inputs().rightGrab || !requireMaster()) return;
            const p = api.getPos(api.rightHandTransform);
            eachMonster((m) => setPos(m, p));
        }
    });
    api.reg("Fun.MonsterGun", {
        tick: () => {
            const g = gunHold();
            if (g == null || !g.shoot || !requireMaster()) return;
            const p = upBy(g.pointer, 1);
            eachMonster((m) => setPos(m, p));
        }
    });
    api.reg("Fun.SpazMonsters", {
        tick: () => {
            if (!requireMaster()) return;
            eachMonster((m) => setRot(m, rndQuat()));
        }
    });
    api.reg("Fun.OrbitMonsters", {
        tick: () => {
            if (!requireMaster()) return;
            eachMonster((m, i, all) => {
                if (all.length > 0) setPos(m, orbitPos((360 / all.length) * i, 2, 1));
            });
        }
    });
    api.reg("Fun.DestroyMonsters", {
        click: () => {
            if (!requireMaster()) return;
            eachMonster((m) => setPos(m, [99999, 99999, 99999]));
        }
    });

    // -----------------------------------------------------------------------
    // Local fun (ZoneShaderSettings, DJ sets, mole machines, builder watch,
    // holdables, building, Ghost Reactor, Super Infection, gadgets, cosmetics)
    // -----------------------------------------------------------------------
    function zoneSettings(): any {
        const cls = findClass("ZoneShaderSettings");
        if (cls == null) return null;
        let inst = field(cls, "activeInstance");
        if (isNull(inst)) {
            try {
                inst = cls.method("get_activeInstance").invoke();
            } catch (e) {
                inst = null;
            }
        }
        return isNull(inst) ? null : inst;
    }
    function hsvToRgb(h: number, s: number, v: number): number[] {
        const i = Math.floor(h * 6);
        const f = h * 6 - i;
        const p = v * (1 - s);
        const q = v * (1 - f * s);
        const t = v * (1 - (1 - f) * s);
        switch (i % 6) {
            case 0:
                return [v, t, p];
            case 1:
                return [q, v, p];
            case 2:
                return [p, v, t];
            case 3:
                return [p, q, v];
            case 4:
                return [t, p, v];
            default:
                return [v, p, q];
        }
    }
    function setGroundFog(rgba: number[], maxValue: number): void {
        const inst = zoneSettings();
        if (inst == null) return;
        inst.method("SetGroundFogValue", 4).invoke(rgba, 0, maxValue, 0);
    }
    api.reg("λ:() => { Color rgb = Color.HSVToRGB(Time.frameCount / 180f % 1f, 1f, 1f); Fun.HueShift(new Color(rgb.r, rgb.g, rgb.b, 0.1f)); }", {
        tick: () => {
            try {
                const rgb = hsvToRgb((frame() / 180) % 1, 1, 1);
                setGroundFog([rgb[0], rgb[1], rgb[2], 0.1], 3.4028235e38);
            } catch (e) {
                api.logError("LSD", e);
            }
        }
    });
    api.reg("λ:() => Fun.HueShift(Color.clear)", {
        disable: () => {
            try {
                setGroundFog([0, 0, 0, 0], 0);
            } catch (e) {
                api.logError("LSD off", e);
            }
        }
    });

    api.reg("Fun.MuteDJSets", {
        tick: () => {
            each(findAll("RadioButtonGroupWearable"), "MuteDJSets", (dj) => setCompEnabled(dj, false));
        }
    });
    api.reg("Fun.UnmuteDJSets", {
        disable: () => {
            each(findAll("RadioButtonGroupWearable"), "UnmuteDJSets", (dj) => setCompEnabled(dj, true));
        }
    });

    function moleRpc(m: any): void {
        let view: any = null;
        try {
            view = api.cm(m, "get_GetView", 0).invoke();
        } catch (e) {
            view = null;
        }
        if (isNull(view)) {
            let pvCls: any = null;
            try {
                pvCls = api.classIn("PhotonUnityNetworking", "Photon.Pun.PhotonView");
            } catch (e) {
                pvCls = null;
            }
            if (pvCls == null) return;
            try {
                view = api.getComponent(m, pvCls);
            } catch (e) {
                view = null;
            }
        }
        if (isNull(view)) return;
        const args = api.Il2Cpp.array(api.SystemObject, []);
        view.method("RPC", 3).overload("System.String", "Photon.Pun.RpcTarget", "System.Object[]").invoke(S("WhackAMoleButtonPressed"), 0, args);
        api.sendAllOutgoing();
    }
    let moleNext = 0;
    api.reg("Fun.SpazMoleMachines", {
        tick: () => {
            if (time() < moleNext) return;
            moleNext = time() + 0.25;
            each(findAll("WhackAMole"), "SpazMoleMachines", moleRpc);
        }
    });
    api.reg("Fun.AutoStartMoles", {
        tick: () => {
            if (time() < moleNext) return;
            moleNext = time() + 1.0;
            each(findAll("WhackAMole"), "AutoStartMoles", moleRpc);
        }
    });

    api.reg("Fun.GiveBuilderWatch", {
        click: () => {
            try {
                api.cm(api.LocalRig, "EnableBuilderResizeWatch", 1).invoke(true);
                api.sendAllOutgoing();
            } catch (e) {
                api.logError("GiveBuilderWatch", e);
            }
        }
    });
    api.reg("Fun.RemoveBuilderWatch", {
        click: () => {
            try {
                api.cm(api.LocalRig, "EnableBuilderResizeWatch", 1).invoke(false);
                api.sendAllOutgoing();
            } catch (e) {
                api.logError("RemoveBuilderWatch", e);
            }
        }
    });

    // TransferrableObject.PositionState: None=0, InLeftHand=1, InRightHand=2, OnLeftArm=3,
    // OnRightArm=4, OnLeftShoulder=5, OnRightShoulder=6, OnChest=7.
    let stickyNext = 0;
    api.reg("Fun.StickyHoldables", {
        tick: () => {
            if (time() < stickyNext) return;
            stickyNext = time() + 0.1;
            each(findAll("TransferrableObject"), "StickyHoldables", (item) => {
                let mine = false;
                try {
                    mine = !!api.cm(item, "IsMyItem", 0).invoke();
                } catch (e) {
                    mine = false;
                }
                if (!mine) return;
                const state = numOf(field(item, "currentState"));
                if (state === 3 || state === 5) item.field("currentState").value = 1;
                else if (state === 4 || state === 6 || state === 7) item.field("currentState").value = 2;
            });
        }
    });
    api.reg("Fun.SpazHoldables", {
        tick: () => {
            each(findAll("TransferrableObject"), "SpazHoldables", (item) => {
                let mine = false;
                try {
                    mine = !!api.cm(item, "IsMyItem", 0).invoke();
                } catch (e) {
                    mine = false;
                }
                if (!mine) return;
                item.field("currentState").value = 1 + Math.floor(Math.random() * 7);
            });
        }
    });

    function builderInteractor(): any {
        const cls = findClass("BuilderPieceInteractor");
        if (cls == null) return null;
        let inst = field(cls, "instance");
        if (isNull(inst)) {
            try {
                inst = cls.method("get_instance").invoke();
            } catch (e) {
                inst = null;
            }
        }
        return isNull(inst) ? null : inst;
    }
    api.reg("Unlimited Building", {
        tick: () => {
            try {
                const bi = builderInteractor();
                if (bi != null) bi.field("maxHoldablePieceStackCount").value = 2147483647;
            } catch (e) {
                api.logError("UnlimitedBuilding", e);
            }
        }
    });
    api.reg("Fun.DisableUnlimitedBuilding", {
        disable: () => {
            try {
                const bi = builderInteractor();
                if (bi != null) bi.field("maxHoldablePieceStackCount").value = 50;
            } catch (e) {
                api.logError("DisableUnlimitedBuilding", e);
            }
        }
    });

    function grPlayer(): any {
        const cls = findClass("GRPlayer");
        if (cls == null) return null;
        try {
            const plr = api.cm(cls, "Get", 1).invoke(localActor());
            return isNull(plr) ? null : plr;
        } catch (e) {
            return null;
        }
    }
    function setCurrency(mode: string): void {
        if (!isMaster()) return;
        const p = grPlayer();
        if (p == null) return;
        try {
            if (mode === "max") p.field("shiftCreditCache").value = 2147483647;
            else if (mode === "add") p.field("shiftCreditCache").value = numOf(field(p, "shiftCreditCache")) + 100;
            else p.field("shiftCreditCache").value = 0;
        } catch (e) {
            api.logError("currency", e);
        }
    }
    api.reg("λ:() => Fun.SetCurrencySelf(int.MaxValue)", { click: () => setCurrency("max") });
    api.reg("λ:() => Fun.AddCurrencySelf(100)", { click: () => setCurrency("add") });
    api.reg("λ:() => Fun.SetCurrencySelf()", { click: () => setCurrency("zero") });

    let invincNext = 0;
    api.reg("Fun.Invincibility", {
        tick: () => {
            if (time() < invincNext) return;
            invincNext = time() + 0.25;
            try {
                if (!requireMaster()) return;
                const p = grPlayer();
                if (p != null) p.field("hp").value = numOf(field(p, "maxHp"));
            } catch (e) {
                api.logError("Invincibility", e);
            }
        }
    });

    // ManagerRegistry lookups (Ghost Reactor, Super Infection).
    function managerRegistry(name: string): any {
        const cls = findClass("ManagerRegistry");
        if (cls == null) return null;
        try {
            const v = api.cm(cls, "get_" + name, 0).invoke();
            if (!isNull(v)) return v;
        } catch (e) {
            /* next */
        }
        const f = field(cls, name);
        return isNull(f) ? null : f;
    }
    function ghostReactorManager(): any {
        const gr = managerRegistry("GhostReactor");
        if (isNull(gr)) return null;
        let mgr = field(gr, "GhostReactorManager");
        if (isNull(mgr)) {
            try {
                mgr = api.cm(gr, "get_GhostReactorManager", 0).invoke();
            } catch (e) {
                mgr = null;
            }
        }
        return isNull(mgr) ? null : mgr;
    }
    function requestToolStation(): void {
        const mgr = ghostReactorManager();
        if (mgr == null) return;
        let count = 0;
        try {
            const reactor = field(mgr, "reactor");
            const stations = field(reactor, "toolPurchasingStations");
            count = numOf(stations.length !== undefined ? stations.length : stations.method("get_Count").invoke());
        } catch (e) {
            count = 0;
        }
        const idx = count > 1 ? Math.floor(Math.random() * (count - 1)) : 0;
        const action = Math.random() < 0.5 ? 0 : 1;
        api.cm(mgr, "ToolPurchaseStationRequest", 2).invoke(idx, action);
    }
    let stationNext = 0;
    api.reg("Fun.SpazToolStations", {
        tick: () => {
            if (time() < stationNext) return;
            stationNext = time() + 0.1;
            try {
                requestToolStation();
            } catch (e) {
                api.logError("SpazToolStations", e);
            }
        }
    });
    api.reg("Fun.PurchaseAllToolStations", {
        tick: () => {
            if (time() < stationNext) return;
            stationNext = time() + 0.1;
            try {
                requestToolStation();
            } catch (e) {
                api.logError("PurchaseAllToolStations", e);
            }
        }
    });

    // Harmony patches re-applied from the tick.
    api.reg("λ:() => FuelPatch.enabled = true", {
        tick: () => {
            each(findAll("SIGadgetWristJet"), "InfiniteJetFuel", (jet) => {
                jet.field("currentFuel").value = field(jet, "fuelSize");
            });
        }
    });
    api.reg("λ:() => PlatformPatch.enabled = true", {
        tick: () => {
            each(findAll("SIGadgetPlatformDeployer"), "InfinitePlatforms", (p) => {
                p.field("remainingRechargeTime").value = 0;
            });
        }
    });
    api.reg("λ:() => CooldownPatch.enabled = true", {
        tick: () => {
            each(findAll("SIGadgetChargeBlaster"), "NoBlasterCooldown", (b) => {
                b.field("fireCooldown").value = 0;
            });
        }
    });

    // Super Infection (Overpowered.cs).
    function siProgression(): any {
        const cls = findClass("SIProgression");
        if (cls == null) return null;
        let inst = field(cls, "Instance");
        if (isNull(inst)) {
            try {
                inst = api.cm(cls, "get_Instance", 0).invoke();
            } catch (e) {
                inst = null;
            }
        }
        return isNull(inst) ? null : inst;
    }
    let resNext = 0;
    api.reg("Overpowered.InfiniteResources", {
        tick: () => {
            if (time() < resNext) return;
            resNext = time() + 1.0;
            try {
                const cls = findClass("SIPlayer");
                if (cls == null) return;
                const plr = api.cm(cls, "Get", 1).invoke(localActor());
                if (isNull(plr)) return;
                const arr = field(field(plr, "CurrentProgression"), "resourceArray");
                if (arr == null) return;
                const n = numOf(arr.length !== undefined ? arr.length : arr.method("get_Length").invoke());
                for (let i = 0; i < n; i++) {
                    try {
                        arr.method("Set", 2).invoke(i, 2147483647);
                    } catch (e) {
                        try {
                            arr.set(i, 2147483647);
                        } catch (e2) {
                            /* skip slot */
                        }
                    }
                }
            } catch (e) {
                api.logError("InfiniteResources", e);
            }
        }
    });
    api.reg("Overpowered.CompleteAllQuests", {
        click: () => {
            try {
                const prog = siProgression();
                if (prog == null) return;
                const ids = toArray(field(prog, "activeQuestIds"));
                const src = field(prog, "questSourceList");
                if (src == null) return;
                for (const id of ids) {
                    try {
                        const quest = api.cm(src, "GetQuestById", 1).invoke(id);
                        if (isNull(quest)) continue;
                        quest.method("SetProgress", 1).invoke(field(quest, "requiredOccurenceCount"));
                    } catch (e) {
                        /* skip quest */
                    }
                }
            } catch (e) {
                api.logError("CompleteAllQuests", e);
            }
        }
    });
    api.reg("Overpowered.ClaimAllTerminals", {
        click: () => {
            try {
                const sup = managerRegistry("SuperInfection");
                if (isNull(sup)) return;
                let zone = field(sup, "ZoneSuperInfection");
                if (isNull(zone)) {
                    try {
                        zone = api.cm(sup, "get_ZoneSuperInfection", 0).invoke();
                    } catch (e) {
                        zone = null;
                    }
                }
                if (isNull(zone)) return;
                const actor = localActor();
                for (const t of toArray(field(zone, "siTerminals"))) {
                    if (isNull(t)) continue;
                    try {
                        t.method("PlayerHandScanned", 1).invoke(actor);
                    } catch (e) {
                        /* skip terminal */
                    }
                }
            } catch (e) {
                api.logError("ClaimAllTerminals", e);
            }
        }
    });
    let unlockNext = 0;
    api.reg("Overpowered.UnlockAllGadgets", {
        tick: () => {
            if (time() < unlockNext) return;
            unlockNext = time() + 0.5;
            try {
                const prog = siProgression();
                if (prog == null) return;
                for (const page of toArray(field(prog, "unlockedTechTreeData"))) {
                    if (page == null) continue;
                    const n = numOf(page.length !== undefined ? page.length : page.method("get_Length").invoke());
                    for (let i = 0; i < n; i++) {
                        try {
                            page.method("Set", 2).invoke(i, true);
                        } catch (e) {
                            try {
                                page.set(i, true);
                            } catch (e2) {
                                /* skip slot */
                            }
                        }
                    }
                }
            } catch (e) {
                api.logError("UnlockAllGadgets", e);
            }
        }
    });

    // Building (NoclipBuilding, MultiGrab, Block Size Toggle).
    function builderLayer(name: string): number {
        const cls = findClass("BuilderTable");
        if (cls == null) return -1;
        const v = field(cls, name);
        if (v === null || v === undefined) return -1;
        return numOf(v);
    }
    function setPieceLayers(layer: number): void {
        if (layer < 0) return;
        each(findAll("BuilderPiece"), "setPieceLayers", (piece) => {
            const go = piece.method("get_gameObject").invoke();
            if (!go.method("get_activeInHierarchy").invoke()) return;
            if (field(piece, "isBuiltIntoTable")) return;
            const colliders = field(piece, "colliders");
            if (colliders == null) return;
            api.cm(piece, "SetColliderLayers", 2).invoke(colliders, layer);
        });
    }
    let noclipNext = 0;
    api.reg("Fun.NoclipBuilding", {
        tick: () => {
            if (time() < noclipNext) return;
            noclipNext = time() + 5.0;
            try {
                setPieceLayers(builderLayer("heldLayerLocal"));
            } catch (e) {
                api.logError("NoclipBuilding", e);
            }
        }
    });
    api.reg("Fun.DisableNoclipBuilding", {
        disable: () => {
            try {
                setPieceLayers(builderLayer("placedLayer"));
            } catch (e) {
                api.logError("DisableNoclipBuilding", e);
            }
        }
    });
    api.reg("Fun.MultiGrab", {
        tick: () => {
            try {
                const bi = builderInteractor();
                if (bi == null) return;
                const handState = field(bi, "handState");
                const heldPiece = field(bi, "heldPiece");
                if (handState != null) handState.method("Set", 2).invoke(1, 0);
                if (heldPiece != null) heldPiece.method("Set", 2).invoke(1, null);
            } catch (e) {
                api.logError("MultiGrab", e);
            }
        }
    });
    api.reg("Fun.AtticSizeToggle", {
        tick: () => {
            try {
                const k = inputs();
                if (!k.rightTrigger && !k.rightGrab) return;
                const sm = field(api.LocalRig, "sizeManager");
                if (sm == null) return;
                sm.field("currentSizeLayerMaskValue").value = k.rightTrigger ? 13 : 2;
            } catch (e) {
                api.logError("AtticSizeToggle", e);
            }
        }
    });

    // Cosmetics (CosmeticsController + VRRig.SendRPC "RPC_UpdateCosmeticsWithTryonPacked").
    function ccInstance(): any {
        for (const name of ["CosmeticsController", "GorillaNetworking.CosmeticsController"]) {
            const cls = findClass(name);
            if (cls == null) continue;
            const inst = field(cls, "instance");
            if (!isNull(inst)) return inst;
        }
        return null;
    }
    let cosmeticItemsCache: any[] | null = null;
    function cosmeticItems(cc: any): any[] {
        if (cosmeticItemsCache != null) return cosmeticItemsCache;
        cosmeticItemsCache = toArray(field(cc, "allCosmetics"));
        return cosmeticItemsCache;
    }
    function itemName(it: any): string {
        try {
            return api.ilStr(it.field("itemName").value);
        } catch (e) {
            return "";
        }
    }
    function itemDisplay(it: any): string {
        try {
            return String(api.ilStr(it.field("overrideDisplayName").value)).toLowerCase();
        } catch (e) {
            return "";
        }
    }
    function cosmeticNames(mode: string): string[] {
        const cc = ccInstance();
        if (cc == null) return [];
        const items = cosmeticItems(cc);
        const balloons = mode.indexOf("Balloons") >= 0;
        let tryOn = false;
        try {
            tryOn = !!field(api.LocalRig, "inTryOnRoom");
        } catch (e) {
            tryOn = false;
        }
        const out: string[] = [];
        if (tryOn) {
            for (const it of items) {
                try {
                    if (!field(it, "canTryOn")) continue;
                    if (balloons && itemDisplay(it).indexOf("balloon") < 0) continue;
                    const nm = itemName(it);
                    if (nm.length > 0) out.push(nm);
                } catch (e) {
                    /* skip item */
                }
            }
            return out;
        }
        let owned: any = field(api.LocalRig, "_playerOwnedCosmetics");
        if (isNull(owned)) owned = null;
        for (const it of items) {
            try {
                if (balloons && itemDisplay(it).indexOf("balloon") < 0) continue;
                const nm = itemName(it);
                if (nm.length === 0) continue;
                if (owned != null) {
                    let has = false;
                    try {
                        has = !!api.cm(owned, "Contains", 1).invoke(S(nm));
                    } catch (e) {
                        has = false;
                    }
                    if (!has) continue;
                } else if (!field(it, "canTryOn")) continue;
                out.push(nm);
            } catch (e) {
                /* skip item */
            }
        }
        return out;
    }
    function cosmeticSetClass(): any {
        // CosmeticsController.CosmeticSet is a nested class: resolve it with Class.nested().
        for (const outer of ["CosmeticsController", "GorillaNetworking.CosmeticsController"]) {
            const cls = findClass(outer);
            if (cls == null) continue;
            try {
                const nested = cls.nested("CosmeticSet");
                if (nested != null) return nested;
            } catch (e) {
                /* try next */
            }
        }
        return null;
    }
    function packCosmetics(names: string[], cc: any): any {
        const setCls = cosmeticSetClass();
        if (setCls == null) throw new Error("CosmeticSet class not found");
        const strArr = api.Il2Cpp.array(api.Il2Cpp.corlib.class("System.String"), names.map((n) => S(n)));
        // Class.new() only runs the default constructor; allocate and call .ctor(string[], CosmeticsController).
        const set = setCls.alloc();
        set.method(".ctor", 2).invoke(strArr, cc);
        return { set, packed: set.method("ToPackedIDArray").invoke() };
    }
    function spazCosmetics(mode: string): void {
        const cc = ccInstance();
        if (cc == null) return;
        const names = cosmeticNames(mode);
        if (names.length === 0) return;
        const count = Math.min(15, names.length);
        const pick: string[] = [];
        for (let i = 0; i < count; i++) pick.push(names[Math.floor(Math.random() * names.length)]);
        const packed = packCosmetics(pick, cc);
        let inTryOn = false;
        try {
            inTryOn = !!field(api.LocalRig, "inTryOnRoom");
        } catch (e) {
            inTryOn = false;
        }
        try {
            if (inTryOn) {
                try {
                    cc.field("tryOnSet").value = packed.set;
                } catch (e) {
                    /* optional */
                }
                try {
                    api.LocalRig.field("tryOnSet").value = packed.set;
                } catch (e) {
                    /* optional */
                }
            } else {
                try {
                    cc.field("currentWornSet").value = packed.set;
                } catch (e) {
                    /* optional */
                }
                try {
                    api.LocalRig.field("cosmeticSet").value = packed.set;
                } catch (e) {
                    /* optional */
                }
            }
        } catch (e) {
            /* the RPC below still sends the packed set */
        }
        sendRigRpc("RPC_UpdateCosmeticsWithTryonPacked", [packed.packed, packed.packed, false], 0);
    }
    let cosmeticNext = 0;
    function spazCosmeticTick(mode: string): () => void {
        return () => {
            if (!inputs().rightTrigger || time() < cosmeticNext) return;
            cosmeticNext = time() + 0.05;
            try {
                spazCosmetics(mode);
            } catch (e) {
                api.logError("spaz cosmetics " + mode, e);
            }
        };
    }
    api.reg("Fun.SpazAccessories", { tick: spazCosmeticTick("auto") });
    api.reg("Fun.SpazAccessoriesOthers", { tick: spazCosmeticTick("auto") });
    api.reg("Fun.SpazAccessoriesBalloon", { tick: spazCosmeticTick("autoBalloons") });
    let lastTagged = false;
    api.reg("Fun.DisableCosmeticsOnTag", {
        tick: () => {
            try {
                const tagged = !!api.cm(api.LocalRig, "IsTagged", 0).invoke();
                if (!lastTagged && tagged) {
                    const cc = ccInstance();
                    if (cc != null) {
                        const none = packCosmetics(new Array(16).fill("null"), cc);
                        sendRigRpc("RPC_UpdateCosmeticsWithTryonPacked", [none.packed, none.packed, false], 1);
                    }
                } else if (lastTagged && !tagged) {
                    const cc = ccInstance();
                    if (cc != null) {
                        const worn = field(cc, "currentWornSet");
                        const tryOn = field(cc, "tryOnSet");
                        if (!isNull(worn) && !isNull(tryOn)) {
                            sendRigRpc(
                                "RPC_UpdateCosmeticsWithTryonPacked",
                                [worn.method("ToPackedIDArray").invoke(), tryOn.method("ToPackedIDArray").invoke(), false],
                                1
                            );
                        }
                    }
                }
                lastTagged = tagged;
            } catch (e) {
                api.logError("DisableCosmeticsOnTag", e);
            }
        }
    });
}
