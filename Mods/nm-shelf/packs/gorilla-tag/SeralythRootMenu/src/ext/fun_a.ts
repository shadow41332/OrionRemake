// Extension module: Fun Mods, first half (rows 0..229 of the "Fun Mods" rows in unwired-list.txt).
// Ported from work/Seralyth-Menu-5.0.1/Mods/Fun.cs. Only self/local effects and harmless
// visual/sound effects are wired here. Left out on purpose (see the report): griefing/destructive
// mods (confuse/tinnitus/overstimulate/shutdown headset/schizophrenic/jumpscare/nausea/LSD,
// mute/report/anti-report), voice + microphone mods, camera mods, spoof/anti-cheat mods,
// patch-hook mods (knockback/throw/rope/glider patches), critter + ghost reactor + builder block
// map content, and text-prompt mods.
import { ExtApi } from "./api";

function isNull(api: ExtApi, obj: any): boolean {
    if (obj == null) return true;
    try {
        return obj.handle != null && obj.handle.isNull && obj.handle.isNull();
    } catch (e) {
        return false;
    }
}

// Same HSV -> RGB conversion as UnityEngine.Color.HSVToRGB (returns [r, g, b, a] in 0..1).
function hsvToRgb(h: number, s: number, v: number): number[] {
    h = ((h % 1) + 1) % 1;
    const i = Math.floor(h * 6);
    const f = h * 6 - i;
    const p = v * (1 - s);
    const q = v * (1 - f * s);
    const t = v * (1 - (1 - f) * s);
    let r = 0;
    let g = 0;
    let b = 0;
    switch (i % 6) {
        case 0:
            r = v;
            g = t;
            b = p;
            break;
        case 1:
            r = q;
            g = v;
            b = p;
            break;
        case 2:
            r = p;
            g = v;
            b = t;
            break;
        case 3:
            r = p;
            g = q;
            b = v;
            break;
        case 4:
            r = t;
            g = p;
            b = v;
            break;
        default:
            r = v;
            g = p;
            b = q;
            break;
    }
    return [r, g, b, 1];
}

function randomColor(): number[] {
    return [Math.random(), Math.random(), Math.random(), 1];
}

export function install(api: ExtApi): void {
    // Send a Photon RPC from the local rig, same call shape seralyth.ts uses for hand taps.
    function sendRigRpc(name: string, args: any[]): void {
        const myRig = api.GorillaTagger.method("get_myVRRig").invoke();
        const arr = api.Il2Cpp.array(api.SystemObject, args);
        myRig
            .method("SendRPC", 3)
            .overload("System.String", "Photon.Pun.RpcTarget", "System.Object[]")
            .invoke(api.Il2Cpp.string(name), 0, arr);
        api.sendAllOutgoing();
    }

    // -----------------------------------------------------------------------
    // 0. Flip Hands: puts the physical controllers on the visual hand positions
    //    (Fun.cs FlipHands). Visible with long arms; harmless without them.
    // -----------------------------------------------------------------------
    api.reg("Fun.FlipHands", {
        tick() {
            try {
                const getCtrl = api.cm(api.GTPlayer, "GetControllerTransform", 1);
                const lc = getCtrl.invoke(false).method("get_transform").invoke();
                const rc = getCtrl.invoke(true).method("get_transform").invoke();
                lc.method("set_position").invoke(api.getPos(api.leftHandTransform));
                rc.method("set_position").invoke(api.getPos(api.rightHandTransform));
                lc.method("set_rotation").invoke(api.getRot(api.leftHandTransform));
                rc.method("set_rotation").invoke(api.getRot(api.rightHandTransform));
            } catch (e) {
                api.logError("ext.fun_a.flipHands", e);
            }
        }
    });

    // -----------------------------------------------------------------------
    // 1/2. Loud Hand Taps / Silent Hand Taps (+ Fun.FixHandTaps off key).
    //      Fun.cs sets GorillaTagger.Instance.handTapVolume (99999 / 0 / 0.1).
    // -----------------------------------------------------------------------
    function setHandTapVolume(v: number): void {
        try {
            api.fieldOf(api.GorillaTagger, "handTapVolume").value = v;
        } catch (e1) {
            try {
                api.cm(api.GorillaTagger, "set_handTapVolume", 1).invoke(v);
            } catch (e2) {
                api.logError("ext.fun_a.handTapVolume", e2);
            }
        }
    }
    api.reg("Fun.LoudHandTaps", {
        enable() {
            setHandTapVolume(99999);
        }
    });
    api.reg("Fun.SilentHandTaps", {
        enable() {
            setHandTapVolume(0);
        }
    });
    api.reg("Fun.FixHandTaps", {
        disable() {
            setHandTapVolume(0.1);
        }
    });

    // -----------------------------------------------------------------------
    // 4. Water Splash On Touch: a splash on a player when one of your hands
    //    touches their rig (Fun.cs IsBeingTouched: 0.35 m from a hand to the rig).
    // -----------------------------------------------------------------------
    function handTargetPos(rig: any, handField: string, fallback: any): any {
        try {
            const hand = api.fieldOf(rig, handField).value;
            const target = api.fieldOf(hand, "rigTarget").value;
            return api.getPos(api.getTransform(target));
        } catch (e) {
            return api.getPos(fallback);
        }
    }
    let touchSplashDelay = 0;
    api.reg("Fun.WaterSplashOnTouch", {
        tick() {
            try {
                const t = api.getTime();
                if (t <= touchSplashDelay) return;
                const lh = handTargetPos(api.LocalRig, "leftHand", api.leftHandTransform);
                const rh = handTargetPos(api.LocalRig, "rightHand", api.rightHandTransform);
                const count = api.rigCount();
                for (let i = 0; i < count; i++) {
                    const rig = api.rigAt(i);
                    if (isNull(api, rig) || api.playerIsLocal(rig)) continue;
                    let rigPos: any;
                    try {
                        rigPos = api.getPos(api.getTransform(rig));
                    } catch (e) {
                        continue;
                    }
                    if (api.vDist(rigPos, lh) > 0.35 && api.vDist(rigPos, rh) > 0.35) continue;
                    let splashPos = rigPos;
                    try {
                        splashPos = api.getPos(api.getTransform(api.fieldOf(rig, "headMesh").value));
                    } catch (e) {
                        /* rig transform is a fine splash point */
                    }
                    api.betaWaterSplash(splashPos, api.qEuler(Math.random() * 360, Math.random() * 360, Math.random() * 360));
                    touchSplashDelay = t + 0.15;
                    break;
                }
            } catch (e) {
                api.logError("ext.fun_a.waterSplashTouch", e);
            }
        }
    });

    // -----------------------------------------------------------------------
    // 15. Auto Clicker [T]: while a trigger is held the fingers flip between
    //     pressed and released every frame (Fun.cs AutoClicker).
    // -----------------------------------------------------------------------
    let autoClickState = false;
    function setFingerPressed(handField: string, pressed: number): void {
        const hand = api.fieldOf(api.LocalRig, handField).value;
        api.fieldOf(hand, "calcT").value = pressed;
        api.cm(hand, "MapMyFinger", 1).invoke(1.0);
    }
    api.reg("Fun.AutoClicker", {
        tick() {
            try {
                const inp = api.inputs();
                if (!inp.leftTrigger && !inp.rightTrigger) {
                    autoClickState = false;
                    return;
                }
                autoClickState = !autoClickState;
                const v = autoClickState ? 1 : 0;
                const pollerCls = api.classOrNull("ControllerInputPoller");
                if (pollerCls == null) return;
                const poller = pollerCls.field("instance").value;
                if (inp.leftTrigger) {
                    try {
                        api.fieldOf(poller, "leftControllerIndexFloat").value = v;
                        setFingerPressed("leftHand", v);
                    } catch (e) {
                        api.logError("ext.fun_a.autoClickerLeft", e);
                    }
                }
                if (inp.rightTrigger) {
                    try {
                        api.fieldOf(poller, "rightControllerIndexFloat").value = v;
                        setFingerPressed("rightHand", v);
                    } catch (e) {
                        api.logError("ext.fun_a.autoClickerRight", e);
                    }
                }
            } catch (e) {
                api.logError("ext.fun_a.autoClicker", e);
            }
        },
        disable() {
            autoClickState = false;
        }
    });

    // -----------------------------------------------------------------------
    // 60/62. Get Bracelet [G] / Remove Bracelet: the game's party bracelet RPC
    //        (Fun.cs SetBraceletState -> EnableNonCosmeticHandItemRPC).
    // -----------------------------------------------------------------------
    function setBraceletState(enable: boolean, isLeftHand: boolean): void {
        try {
            sendRigRpc("EnableNonCosmeticHandItemRPC", [enable, isLeftHand]);
        } catch (e) {
            api.logError("ext.fun_a.bracelet", e);
        }
    }
    api.reg("λ:() => Fun.GetBracelet(true)", {
        tick() {
            try {
                const inp = api.inputs();
                if (inp.leftGrab) {
                    setBraceletState(false, false);
                    setBraceletState(true, true);
                } else if (inp.rightGrab) {
                    setBraceletState(true, false);
                    setBraceletState(false, true);
                }
            } catch (e) {
                api.logError("ext.fun_a.getBracelet", e);
            }
        }
    });
    api.reg("Fun.RemoveBracelet", {
        click() {
            setBraceletState(false, true);
            setBraceletState(false, false);
        }
    });

    // -----------------------------------------------------------------------
    // 92/93. Fast Gliders / Slow Gliders (Fun.cs ModifyGliderSpeed):
    //        sets pullUpLiftBonus and dragVsSpeedDragFactor on every GliderHoldable.
    // -----------------------------------------------------------------------
    function setGliders(pullUpLiftBonus: number, dragVsSpeedDragFactor: number): void {
        try {
            const cls = api.classOrNull("GliderHoldable");
            if (cls == null) return;
            const list = api.Object.method("FindObjectsOfType").inflate(cls).invoke();
            const count = list.length !== undefined ? list.length : list.method("get_Length").invoke();
            for (let i = 0; i < count; i++) {
                const glider = list.get ? list.get(i) : list.method("get_Item").invoke(i);
                if (isNull(api, glider)) continue;
                try {
                    api.fieldOf(glider, "pullUpLiftBonus").value = pullUpLiftBonus;
                    api.fieldOf(glider, "dragVsSpeedDragFactor").value = dragVsSpeedDragFactor;
                } catch (e) {
                    /* one glider without the field does not stop the rest */
                }
            }
        } catch (e) {
            api.logError("ext.fun_a.gliders", e);
        }
    }
    let gliderApplyFrame = -999;
    function gliderTick(pullUpLiftBonus: number, dragVsSpeedDragFactor: number): void {
        const frame = api.getFrame();
        if (frame - gliderApplyFrame < 20) return;
        gliderApplyFrame = frame;
        setGliders(pullUpLiftBonus, dragVsSpeedDragFactor);
    }
    api.reg("λ:() => Fun.ModifyGliderSpeed(0.5f, 0.5f)", {
        enable: () => ((gliderApplyFrame = -999), setGliders(0.5, 0.5)),
        tick: () => gliderTick(0.5, 0.5)
    });
    api.reg("λ:() => Fun.ModifyGliderSpeed(0.05f, 0.05f)", {
        enable: () => ((gliderApplyFrame = -999), setGliders(0.05, 0.05)),
        tick: () => gliderTick(0.05, 0.05)
    });
    api.reg("λ:() => Fun.ModifyGliderSpeed(0.1f, 0.2f)", {
        disable: () => setGliders(0.1, 0.2)
    });

    // -----------------------------------------------------------------------
    // 108/109. Fast Snowballs / Slow Snowballs (+ Fun.FixSnowballs off key):
    //          SnowballMaker.leftHandInstance/rightHandInstance snowballs
    //          linSpeedMultiplier + maxLinSpeed (Fun.cs).
    // -----------------------------------------------------------------------
    function setSnowballs(linSpeedMultiplier: number, maxLinSpeed: number): void {
        try {
            const cls = api.classOrNull("SnowballMaker");
            if (cls == null) return;
            for (const instanceField of ["leftHandInstance", "rightHandInstance"]) {
                let maker: any;
                try {
                    maker = cls.field(instanceField).value;
                } catch (e) {
                    continue;
                }
                if (isNull(api, maker)) continue;
                let snowballs: any;
                try {
                    snowballs = api.fieldOf(maker, "snowballs").value;
                } catch (e) {
                    continue;
                }
                const count = api.cm(snowballs, "get_Count").invoke();
                for (let i = 0; i < count; i++) {
                    try {
                        const throwable = api.cm(snowballs, "get_Item").invoke(i);
                        if (isNull(api, throwable)) continue;
                        api.fieldOf(throwable, "linSpeedMultiplier").value = linSpeedMultiplier;
                        api.fieldOf(throwable, "maxLinSpeed").value = maxLinSpeed;
                    } catch (e) {
                        /* skip one throwable */
                    }
                }
            }
        } catch (e) {
            api.logError("ext.fun_a.snowballs", e);
        }
    }
    let snowballApplyFrame = -999;
    function snowballTick(linSpeedMultiplier: number, maxLinSpeed: number): void {
        const frame = api.getFrame();
        if (frame - snowballApplyFrame < 30) return;
        snowballApplyFrame = frame;
        setSnowballs(linSpeedMultiplier, maxLinSpeed);
    }
    api.reg("Fun.FastSnowballs", {
        enable: () => ((snowballApplyFrame = -999), setSnowballs(10, 99999)),
        tick: () => snowballTick(10, 99999)
    });
    api.reg("Fun.SlowSnowballs", {
        enable: () => ((snowballApplyFrame = -999), setSnowballs(0.2, 6)),
        tick: () => snowballTick(0.2, 6)
    });
    api.reg("Fun.FixSnowballs", {
        disable: () => setSnowballs(1, 12)
    });

    // -----------------------------------------------------------------------
    // 115/116. Fast Hoverboard / Slow Hoverboard (+ Fun.FixHoverboard off key):
    //          GTPlayer hoverboard physics fields (Fun.cs).
    // -----------------------------------------------------------------------
    function setHoverboardPhysics(max: number, multiplier: number, grace: number, tilt: number): void {
        try {
            const gt = api.GTPlayer;
            api.fieldOf(gt, "hoverboardPaddleBoostMax").value = max;
            api.fieldOf(gt, "hoverboardPaddleBoostMultiplier").value = multiplier;
            api.fieldOf(gt, "hoverboardBoostGracePeriod").value = grace;
            api.fieldOf(gt, "hoverTiltAdjustsForwardFactor").value = tilt;
        } catch (e) {
            api.logError("ext.fun_a.hoverboardPhysics", e);
        }
    }
    api.reg("Fun.FastHoverboard", {
        enable: () => setHoverboardPhysics(3.4028234663852886e38, 5, 0, 1)
    });
    api.reg("Fun.SlowHoverboard", {
        enable: () => setHoverboardPhysics(3.5, 0.025, 3, 0.1)
    });
    api.reg("Fun.FixHoverboard", {
        disable: () => setHoverboardPhysics(10, 0.1, 1, 0.2)
    });

    // -----------------------------------------------------------------------
    // 117/118/119. Rainbow / Strobe / Random Hoverboard: recolors the held board
    //              through VRRig.LocalRig.hoverboardVisual.SetIsHeld, like Fun.cs.
    // -----------------------------------------------------------------------
    function colorHoverboard(color: number[]): void {
        try {
            const vis = api.fieldOf(api.LocalRig, "hoverboardVisual").value;
            if (isNull(api, vis)) return;
            let held: boolean;
            try {
                held = api.cm(vis, "get_IsHeld").invoke();
            } catch (e) {
                return;
            }
            if (!held) return;
            let leftHanded = false;
            let pos: any = null;
            let rot: any = null;
            try {
                leftHanded = api.cm(vis, "get_IsLeftHanded").invoke();
                pos = api.cm(vis, "get_NominalLocalPosition").invoke();
                rot = api.cm(vis, "get_NominalLocalRotation").invoke();
            } catch (e) {
                return;
            }
            api.cm(vis, "SetIsHeld", 4).invoke(leftHanded, pos, rot, color);
        } catch (e) {
            api.logError("ext.fun_a.hoverboardVisual", e);
        }
    }
    api.reg("Fun.RainbowHoverboard", {
        tick() {
            colorHoverboard(hsvToRgb((api.getFrame() / 180) % 1, 1, 1));
        }
    });
    let strobeColor = false;
    let strobeDelay = 0;
    api.reg("Fun.StrobeHoverboard", {
        tick() {
            const t = api.getTime();
            if (t > strobeDelay) {
                strobeDelay = t + 0.1;
                strobeColor = !strobeColor;
            }
            colorHoverboard(strobeColor ? [1, 1, 1, 1] : [0, 0, 0, 1]);
        }
    });
    api.reg("Fun.RandomHoverboard", {
        tick() {
            colorHoverboard(randomColor());
        }
    });

    // -----------------------------------------------------------------------
    // 130. Hoverboard Spam [G]: drops a board while the pointer hand grips
    //      (Fun.cs HoverboardSpam, here through the existing spawnHoverboard drop).
    // -----------------------------------------------------------------------
    let boardSpamDelay = 0;
    api.reg("Fun.HoverboardSpam", {
        tick() {
            try {
                if (!api.inputs().rightGrab) return;
                const t = api.getTime();
                if (t <= boardSpamDelay) return;
                boardSpamDelay = t + 1.0;
                api.spawnHoverboard();
            } catch (e) {
                api.logError("ext.fun_a.hoverboardSpam", e);
            }
        }
    });

    // -----------------------------------------------------------------------
    // 133. Disable Hand Link: breaks the local left and right hand links so
    //      other players and you cannot grab each other (the catalog lambda).
    // -----------------------------------------------------------------------
    api.reg("λ:() => { VRRig.LocalRig.leftHandLink.BreakLink(); VRRig.LocalRig.rightHandLink.BreakLink(); }", {
        enable() {
            for (const linkField of ["leftHandLink", "rightHandLink"]) {
                try {
                    const link = api.fieldOf(api.LocalRig, linkField).value;
                    if (!isNull(api, link)) api.cm(link, "BreakLink").invoke();
                } catch (e) {
                    api.logError("ext.fun_a.handLink", e);
                }
            }
        }
    });

    // -----------------------------------------------------------------------
    // 160/161. Disable Critters Dome / Enable Forest Dome: the exact catalog
    //          lambdas (GetObject(path).SetActive(state)).
    // -----------------------------------------------------------------------
    function setObjectActive(path: string, active: boolean): void {
        try {
            const obj = api.getObject(path);
            if (!isNull(api, obj)) obj.method("SetActive").invoke(active);
        } catch (e) {
            api.logError("ext.fun_a.setObjectActive", e);
        }
    }
    const CRITTERS_DOME = "Critters/Critters_Environment/Landscape/Critters_Landscape_Dome";
    const FOREST_DOME = "Environment Objects/LocalObjects_Prefab/Forest/Super Infection Zone - Forest Variant/ForestDome_Prefab";
    api.reg('λ:() => GetObject("Critters/Critters_Environment/Landscape/Critters_Landscape_Dome").SetActive(false)', {
        enable: () => setObjectActive(CRITTERS_DOME, false)
    });
    api.reg('λ:() => GetObject("Critters/Critters_Environment/Landscape/Critters_Landscape_Dome").SetActive(true)', {
        disable: () => setObjectActive(CRITTERS_DOME, true)
    });
    api.reg('λ:() => GetObject("Environment Objects/LocalObjects_Prefab/Forest/Super Infection Zone - Forest Variant/ForestDome_Prefab").SetActive(true)', {
        enable: () => setObjectActive(FOREST_DOME, true)
    });
    api.reg('λ:() => GetObject("Environment Objects/LocalObjects_Prefab/Forest/Super Infection Zone - Forest Variant/ForestDome_Prefab").SetActive(false)', {
        disable: () => setObjectActive(FOREST_DOME, false)
    });
}
