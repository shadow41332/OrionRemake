// Extension module: Safety Mods, Important Mods, Room Mods leftovers (safe, local subset).
//
// Implemented (self / local effects only, same calls as Seralyth where the runtime has them):
//   - Fake Oculus Menu [X], Fake Report Menu [Y]: freeze the hands / show the overlay flag while the
//     button is held
//   - Fake Broken Controller [X]: left controller dropped and fingers frozen
//   - Fake Power Off [J]: rig hidden and body frozen while the button is held (left primary here,
//     because the Quest runtime has no joystick-click input)
//   - Fake Valve Tracking [J]: head snapped to the identity rotation while right primary is held
//   - Support Page Spoof: rewrites the GorillaComputer support screen text
//   - Auto Clear Cache: System.GC.Collect every 60 s
//   - Cosmetic Notifications: notice when another player's equipped cosmetics change
//
// Still unregistered on purpose: anti-report / anti-cheat / anti-crash / anti-kick / spoof family
// (Anti Crash, Anti Ban Crash, Anti Kick, Anti Name Ban, Anti Stump Kick, Anti Content Creator,
// Bypass Automod, Bypass Mod Checkers, Bypass Cosmetic Check, Spoof Platform, Anti Predictions,
// Anti Report [*], Show Anti Cheat Reports [*], FPS / Ping / Name / Color Spoof, Change Identity,
// Hide Anti Cheat Report Reasons, Smart Anti Report, Anti Mute) needs Harmony / Photon serialization
// patches or moderation bypasses that this port does not do; PC-only items (Open Gorilla Tag
// Folder, Discord RPC, Media Integration, PC Button Click, PC Controller Emulation, Steam Refund
// Timer, Copy Player Position, Unload Menu, Oculus Report Menu, First Person Camera, Accept TOS,
// Bypass K-ID Restrictions, Disable April Fools FX, Disable Anti Telemetry, Anti Hand Tap) need PC
// APIs or patch hooks; room creation / join type / Auto Join Room need RoomConfig and keyboard
// prompt plumbing; Block on Mute and Steam Detector need friend / platform systems not exposed here.
import { ExtApi } from "./api";

export function install(api: ExtApi): void {
    // -----------------------------------------------------------------------
    // Small helpers
    // -----------------------------------------------------------------------
    function log(where: string, e: any): void {
        try {
            api.logError("safety2:" + where, e);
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
    const S = (s: string): any => api.Il2Cpp.string(s);
    const inputs = (): any => api.inputs();
    const now = (): number => {
        try {
            return api.getTime();
        } catch (e) {
            return 0;
        }
    };

    let poller: any = null;
    let pollerTried = false;
    function inputPoller(): any {
        if (!pollerTried) {
            pollerTried = true;
            try {
                const cls = api.classOrNull("ControllerInputPoller");
                if (cls != null) {
                    try {
                        poller = api.fieldOf(cls, "instance").value;
                    } catch (e) {
                        poller = null;
                    }
                }
            } catch (e2) {
                poller = null;
            }
        }
        return poller;
    }
    const FINGER_FIELDS = [
        "leftControllerGripFloat",
        "rightControllerGripFloat",
        "leftControllerIndexFloat",
        "rightControllerIndexFloat",
        "leftControllerPrimaryButton",
        "leftControllerSecondaryButton",
        "rightControllerPrimaryButton",
        "rightControllerSecondaryButton",
        "leftControllerPrimaryButtonTouch",
        "leftControllerSecondaryButtonTouch",
        "rightControllerPrimaryButtonTouch",
        "rightControllerSecondaryButtonTouch"
    ];
    const LEFT_FINGER_FIELDS = [
        "leftControllerGripFloat",
        "leftControllerIndexFloat",
        "leftControllerPrimaryButton",
        "leftControllerSecondaryButton",
        "leftControllerPrimaryButtonTouch",
        "leftControllerSecondaryButtonTouch"
    ];
    function zeroFingers(fields: string[]): void {
        try {
            const p = inputPoller();
            if (p == null) return;
            for (const name of fields) {
                try {
                    api.fieldOf(p, name).value = name.indexOf("Float") >= 0 ? 0 : false;
                } catch (e) {
                    /* field missing on this build */
                }
            }
        } catch (e2) {
            log("zeroFingers", e2);
        }
    }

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
    function ctlTf(left: boolean): any {
        try {
            const c = api.cm(api.GTPlayer, "GetControllerTransform", 1).invoke(left);
            if (isNull(c)) return null;
            try {
                const t = api.cm(c, "get_transform", 0).invoke();
                if (!isNull(t)) return t;
            } catch (e) {}
            return c;
        } catch (e2) {
            return null;
        }
    }
    function setRigEnabled(on: boolean): void {
        try {
            api.cm(api.LocalRig, "set_enabled", 1).invoke(on);
        } catch (e) {}
    }
    function headTarget(): any {
        try {
            const p = api.LocalRig.field("head").value;
            if (isNull(p)) return null;
            const t = p.field("rigTarget").value;
            return isNull(t) ? null : t;
        } catch (e) {
            return null;
        }
    }
    function setOverlayFlag(v: boolean): void {
        try {
            api.fieldOf(api.GTPlayer, "inOverlay").value = v;
            return;
        } catch (e) {}
        try {
            api.cm(api.GTPlayer, "set_inOverlay", 1).invoke(v);
        } catch (e2) {}
    }
    function updateFollowers(): void {
        try {
            const cls = api.classOrNull("ConnectedControllerHandler");
            if (cls == null) return;
            let inst: any = null;
            try {
                inst = api.fieldOf(cls, "Instance").value;
            } catch (e) {
                inst = cls.method("get_Instance", 0).invoke();
            }
            if (isNull(inst)) return;
            for (const name of ["leftHandFollower", "rightHandFollower"]) {
                try {
                    const f = api.fieldOf(inst, name).value;
                    if (!isNull(f)) api.cm(f, "UpdatePositionRotation", 0).invoke();
                } catch (e2) {}
            }
        } catch (e3) {}
    }

    // -----------------------------------------------------------------------
    // Fake Oculus Menu [X]
    // -----------------------------------------------------------------------
    function fakeOculusTick(): void {
        try {
            const held = !!inputs().leftPrimary;
            if (held) {
                zeroFingers(FINGER_FIELDS);
                updateFollowers();
            }
            api.setHandEnabled(!held);
        } catch (e) {
            log("fakeOculusMenu", e);
        }
    }
    function fakeOculusReset(): void {
        try {
            api.setHandEnabled(true);
        } catch (e) {}
    }

    // -----------------------------------------------------------------------
    // Fake Report Menu [Y]
    // -----------------------------------------------------------------------
    function fakeReportTick(): void {
        try {
            const inp = inputs();
            if (inp.leftSecondary) zeroFingers(FINGER_FIELDS);
            setOverlayFlag(!!inp.leftPrimary);
        } catch (e) {
            log("fakeReportMenu", e);
        }
    }
    function fakeReportReset(): void {
        setOverlayFlag(false);
    }

    // -----------------------------------------------------------------------
    // Fake Broken Controller [X] (the collider on/off actions stay in ext/safety_important.ts)
    // -----------------------------------------------------------------------
    function fakeBrokenTick(): void {
        try {
            const left = ctlTf(true);
            const right = ctlTf(false);
            const cam = camTransform();
            if (left != null && cam != null) {
                const cp = api.getPos(cam);
                const cu = api.cm(cam, "get_up").invoke();
                const ps = Number(api.getPlayerScale()) || 1;
                api.cm(left, "set_position", 1).invoke(api.vAdd(cp, api.vMul(cu, -0.5 * ps)));
                api.cm(left, "set_rotation", 1).invoke(api.qMul(api.getRot(cam), api.qEuler(-55, 90, 0)));
            }
            if (right != null) {
                api.cm(right, "set_position", 1).invoke(api.getPos(api.rightHandTransform));
                api.cm(right, "set_rotation", 1).invoke(api.getRot(api.rightHandTransform));
            }
            zeroFingers(LEFT_FINGER_FIELDS);
        } catch (e) {
            log("fakeBrokenController", e);
        }
    }

    // -----------------------------------------------------------------------
    // Fake Power Off [J] (Quest: hold left primary; no joystick-click input in this runtime)
    // -----------------------------------------------------------------------
    let deadPos: any = null;
    let deadVel: any = null;
    function fakePowerOffTick(): void {
        try {
            if (inputs().leftPrimary) {
                const rbT = api.getTransform(api.rigidbody);
                if (deadPos == null) {
                    deadPos = api.getPos(rbT);
                    deadVel = api.getVel();
                }
                setRigEnabled(false);
                api.cm(rbT, "set_position", 1).invoke(deadPos);
                api.setVel(deadVel);
            } else {
                if (deadPos != null) {
                    deadPos = null;
                    deadVel = null;
                    setRigEnabled(true);
                }
            }
        } catch (e) {
            log("fakePowerOff", e);
        }
    }
    function fakePowerOffReset(): void {
        deadPos = null;
        deadVel = null;
        setRigEnabled(true);
    }

    // -----------------------------------------------------------------------
    // Fake Valve Tracking [J] (Quest: hold right primary)
    // -----------------------------------------------------------------------
    let valveOn = false;
    function valveTick(): void {
        try {
            if (!valveOn) return;
            if (!inputs().rightPrimary) return;
            const ht = headTarget();
            if (ht != null) api.cm(ht, "set_rotation", 1).invoke(api.identityQuaternion);
        } catch (e) {
            log("fakeValveTracking", e);
        }
    }

    // -----------------------------------------------------------------------
    // Support Page Spoof
    // -----------------------------------------------------------------------
    function spoofSupportPage(): void {
        try {
            const comp = api.GorillaComputer.field("screenText").value;
            if (isNull(comp)) return;
            let txt = "";
            try {
                const sb = api.fieldOf(comp, "stringBuilder").value;
                txt = api.ilStr(api.cm(sb, "ToString", 0).invoke()) || "";
            } catch (e) {
                txt = api.ilStr(api.cm(comp, "get_text", 0).invoke()) || "";
            }
            if (!txt) return;
            let out = txt.replace("STEAM", "QUEST");
            try {
                const bd = String(api.ilStr(api.fieldOf(api.GorillaComputer, "buildDate").value) || "");
                if (bd && out.indexOf(bd) >= 0) out = out.replace(bd, bd + "\nBUILD CODE 4893\nMANAGED ACCOUNT: NO");
            } catch (e2) {}
            api.cm(comp, "Set", 1).invoke(S(out));
            api.sendNotification("<color=grey>[</color><color=green>SAFETY</color><color=grey>]</color> Support page spoofed.", true, 4);
        } catch (e) {
            log("spoofSupportPage", e);
        }
    }

    // -----------------------------------------------------------------------
    // Auto Clear Cache (System.GC.Collect every 60 s)
    // -----------------------------------------------------------------------
    let gcClass: any = null;
    let gcTried = false;
    let nextClear = 0;
    function autoClearCacheTick(): void {
        try {
            const t = now();
            if (t < nextClear) return;
            nextClear = t + 60;
            if (!gcTried) {
                gcTried = true;
                try {
                    gcClass = api.Il2Cpp.corlib.class("System.GC");
                } catch (e) {
                    gcClass = null;
                }
            }
            if (gcClass == null) return;
            api.cm(gcClass, "Collect", 0).invoke();
        } catch (e2) {
            log("autoClearCache", e2);
        }
    }

    // -----------------------------------------------------------------------
    // Cosmetic Notifications: notice when another player's equipped cosmetics change
    // -----------------------------------------------------------------------
    const cosmeticState: Map<string, string> = new Map<string, string>();
    let lastCosmeticCheck = 0;
    function cosmeticStateOf(rig: any): string {
        try {
            const arr = rig.field("cosmetics").value;
            if (arr == null) return "";
            const n = arr.method("get_Length") !== undefined && typeof arr.length !== "number" ? arr.method("get_Length").invoke() : arr.length;
            const names: string[] = [];
            for (let i = 0; i < n; i++) {
                const c = typeof arr.get === "function" ? arr.get(i) : arr.method("get_Item").invoke(i);
                if (c == null) continue;
                try {
                    if (!c.method("get_activeSelf").invoke()) continue;
                } catch (e) {
                    continue;
                }
                let nm = "";
                try {
                    nm = api.ilStr(c.method("get_name").invoke()) || "";
                } catch (e2) {
                    nm = String(i);
                }
                names.push(nm);
            }
            names.sort();
            return names.join("|");
        } catch (e) {
            return "";
        }
    }
    function playerNameOf(rig: any): string {
        try {
            const c = api.cm(rig, "get_Creator", 1).invoke();
            if (!isNull(c)) {
                const n = api.ilStr(api.cm(c, "get_NickName", 1).invoke());
                if (n) return n;
            }
        } catch (e) {}
        return "A player";
    }
    function cosmeticNotificationsTick(): void {
        try {
            const t = now();
            if (t < lastCosmeticCheck) return;
            lastCosmeticCheck = t + 1.0;
            const seen: { [k: string]: boolean } = {};
            const count = api.rigCount();
            for (let i = 0; i < count; i++) {
                const rig = api.rigAt(i);
                if (isNull(rig) || api.playerIsLocal(rig)) continue;
                let key = "";
                try {
                    key = String(rig.handle);
                } catch (e) {}
                if (!key) continue;
                seen[key] = true;
                const state = cosmeticStateOf(rig);
                const prev = cosmeticState.get(key);
                if (prev !== undefined && prev !== state) {
                    try {
                        const nm = playerNameOf(rig).replace(/<[^>]*>/g, "");
                        api.sendNotification(`<color=grey>[</color><color=green>COSMETICS</color><color=grey>]</color> ${nm} changed cosmetics.`, false, 4);
                    } catch (e2) {}
                }
                cosmeticState.set(key, state);
            }
            cosmeticState.forEach((v: string, k: string) => {
                if (!seen[k]) cosmeticState.delete(k);
            });
        } catch (e) {
            log("cosmeticNotifications", e);
        }
    }

    // -----------------------------------------------------------------------
    // Registration
    // -----------------------------------------------------------------------
    api.reg("Safety.FakeOculusMenu", { tick: fakeOculusTick, disable: fakeOculusReset });
    api.reg("Safety.FakeReportMenu", { tick: fakeReportTick, disable: fakeReportReset });
    api.reg("Safety.FakeBrokenController", { tick: fakeBrokenTick });
    api.reg("Safety.FakePowerOff", { tick: fakePowerOffTick, disable: fakePowerOffReset });
    api.reg("Fake Valve Tracking [J]", { tick: valveTick });
    api.reg("Fake Valve Tracking <color=grey>[</color><color=green>J</color><color=grey>]</color>", { tick: valveTick });
    api.reg("λ:() => TorsoPatch.VRRigLateUpdate += Safety.FakeValveTracking", { enable: () => (valveOn = true) });
    api.reg("λ:() => TorsoPatch.VRRigLateUpdate -= Safety.FakeValveTracking", { disable: () => (valveOn = false) });
    api.reg("Safety.SpoofSupportPage", { click: spoofSupportPage });
    api.reg("Safety.AutoClearCache", { enable: () => (nextClear = 0), tick: autoClearCacheTick });
    api.reg("Safety.CosmeticNotifications", { enable: () => cosmeticState.clear(), tick: cosmeticNotificationsTick });
}
