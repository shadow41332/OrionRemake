// Extension module: remaining Menu Settings buttons + Room Mods "Join Random".
// Owner: agent "menu-settings". See ./api.ts for the ExtApi contract.
//
// Ported here (real Quest-side behavior, using only ExtApi):
//   Transparent Menu ................. fades the menu board (menuStyle.bgAlpha -> refreshMenuColors)
//   Hide Notification Brackets ....... strips [ ] from the rendered notification line
//   Clear Notifications on Disconnect  clears the notification when the room is left
//   Menu Trail ....................... pooled shrinking copies of the board behind the open menu
//   Dynamic Gradients ................ hue-cycles the board background
//   Slow Gradient Fade ............... runs the Dynamic Gradients fade at 0.3x speed
//   Animated Title ................... hue-cycles the title color
//   Gradient Title ................... per-character rich-text gradient on the title
//   Outline Text ..................... UnityEngine.UI.Outline effect on every menu text
//   Outline Menu / Inner Outline Menu  frame bars around the board (outside / inside)
//   Change Arrow Type [inc] .......... page arrow glyph style (Classic / Guillemots / Arrows)
//   Change Font Style Type [inc] ..... FontStyle 0..3 (Normal / Bold / Italic / Bold Italic)
//   Change Notification Scale [inc] .. 1..20 (default 6) scales the notification text
//   Join Random ....................... PhotonNetworkController.AttemptToJoinPublicRoom
//
// Buttons in these categories that are left unregistered (need PC-only or internal systems
// that ExtApi does not expose): voice commands / AI assistant / narration, custom name /
// watermark / background / theme pickers (need PC prompts + PNG downloads), PC keyboard,
// arraylist / overlays / FPS counter / ghostview / search, hold-or-toggle menu button,
// menu shape meshes (round, crystallize, explode, bark/joystick/wrist/watch menus),
// checkbox buttons, gun rendering options, swap colors, preferences save/load/panic,
// "20 Player Rooms" / "Change Reconnect Time" (Create Public/Private and the auto-reconnect
// loop are not in the Quest port), Create Public/Private/Room Creator/Auto Join Room
// (need RoomConfig creation and a keyboard prompt), Fast Disconnect / Bypass Join Room Type
// (network patches).
import { ExtApi } from "./api";

export function install(api: ExtApi): void {
    // -----------------------------------------------------------------------
    // State
    // -----------------------------------------------------------------------
    let hideBracketsOn = false;
    let clearOnDisconnectOn = false;
    let menuTrailOn = false;
    let dynGradientsOn = false;
    let slowFadeOn = false;
    let animatedTitleOn = false;
    let gradientTitleOn = false;
    let outlineTextOn = false;
    let outlineMenuOn = false;
    let innerOutlineOn = false;
    let notifScaleIndex = 6;
    let arrowIndex = 0;
    let fontStyleIndex = 0;
    let lastTickFrame = -1;

    // -----------------------------------------------------------------------
    // Small helpers
    // -----------------------------------------------------------------------
    function hsv(h: number, s: number, v: number): number[] {
        h = ((h % 1) + 1) % 1;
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
    function hex2(v: number): string {
        const n = Math.max(0, Math.min(255, Math.round(v * 255)));
        return (n < 16 ? "0" : "") + n.toString(16);
    }
    function allTexts(): any[] {
        const out: any[] = [];
        const tt = api.getTitleText();
        const nt = api.getNotifText();
        if (tt != null) out.push(tt);
        if (nt != null) out.push(nt);
        const labels = api.getLabelTexts();
        if (labels != null) for (const t of labels) if (t != null) out.push(t);
        const slots = api.getSlotTexts();
        if (slots != null) for (const t of slots) if (t != null) out.push(t);
        return out;
    }
    function notify(prefix: string, color: string, text: string): void {
        api.sendNotification(`<color=grey>[</color><color=${color}>${prefix}</color><color=grey>]</color> ${text}`, true, 4);
    }

    // Registers a toggle: the catalog "on" key enables, the "off" key disables, and every
    // toggle also drives the shared per-frame maintenance tick (extTick) while it is on.
    function onOff(onKey: string, offKey: string, turnOn: () => void, turnOff: () => void): void {
        api.reg([onKey, offKey], {
            enable: () => {
                try {
                    turnOn();
                } catch (e) {
                    api.logError("menu setting", e);
                }
            },
            disable: () => {
                try {
                    turnOff();
                } catch (e) {
                    api.logError("menu setting", e);
                }
            },
            tick: extTick,
        });
    }

    // Every enabled toggle of this module calls extTick; the frame guard makes it run once per frame.
    function extTick(): void {
        try {
            const f = api.getFrame();
            if (f === lastTickFrame) return;
            lastTickFrame = f;
            if (hideBracketsOn) stripBrackets();
            if (clearOnDisconnectOn) trackRoomForClear();
            if (menuTrailOn) trailTick();
            if (dynGradientsOn) boardGradientTick();
            if (gradientTitleOn) titleGradientTick();
            else if (animatedTitleOn) titleAnimatedTick();
            if (outlineTextOn) ensureOutlineText();
            if (outlineMenuOn) ensureFrame(true);
            if (innerOutlineOn) ensureFrame(false);
            applyNotifScale();
        } catch (e) {
            api.logError("menu extension", e);
        }
    }

    // -----------------------------------------------------------------------
    // Transparent Menu: fade the board background (theme colors keep their hue).
    // -----------------------------------------------------------------------
    onOff(
        "λ:() => transparentMenu = true",
        "λ:() => transparentMenu = false",
        () => {
            api.menuStyle.bgAlpha = 0.25;
            api.refreshMenuColors();
        },
        () => {
            api.menuStyle.bgAlpha = 1;
            api.refreshMenuColors();
        }
    );

    // -----------------------------------------------------------------------
    // Hide Notification Brackets: strip the [ ] characters from the rendered notification line.
    // The menu line is rewritten only when the notification changes, so the stripped line is kept
    // until then; turning the setting off puts the original line back.
    // -----------------------------------------------------------------------
    let strippedFrom: string | null = null;
    function stripBrackets(): void {
        const nt = api.getNotifText();
        if (nt == null) return;
        const cur = api.ilStr(api.cm(nt, "get_text", 0).invoke());
        if (cur === "" || (cur.indexOf("[") < 0 && cur.indexOf("]") < 0)) return;
        strippedFrom = cur;
        api.setText(nt, cur.split("[").join("").split("]").join(""));
    }
    function restoreBrackets(): void {
        const from = strippedFrom;
        strippedFrom = null;
        if (from == null) return;
        const nt = api.getNotifText();
        if (nt == null) return;
        const stripped = from.split("[").join("").split("]").join("");
        if (api.ilStr(api.cm(nt, "get_text", 0).invoke()) === stripped) api.setText(nt, from);
    }
    onOff(
        "λ:() => hideBrackets = true",
        "λ:() => hideBrackets = false",
        () => {
            hideBracketsOn = true;
        },
        () => {
            hideBracketsOn = false;
            restoreBrackets();
        }
    );

    // -----------------------------------------------------------------------
    // Clear Notifications on Disconnect: watch the room state and clear the notification line
    // when the player leaves a room.
    // -----------------------------------------------------------------------
    let prevInRoom = false;
    let sawRoomState = false;
    function trackRoomForClear(): void {
        let inRoom = false;
        try {
            inRoom = !!api.cm(api.NetworkSystem, "get_InRoom").invoke();
        } catch (e) {
            return;
        }
        if (sawRoomState && prevInRoom && !inRoom) {
            try {
                api.sendNotification("", true, 0.01);
            } catch (e) {
                /* clearing is cosmetic */
            }
        }
        prevInRoom = inRoom;
        sawRoomState = true;
    }
    onOff(
        "λ:() => clearNotificationsOnDisconnect = true",
        "λ:() => clearNotificationsOnDisconnect = false",
        () => {
            clearOnDisconnectOn = true;
            sawRoomState = false;
        },
        () => {
            clearOnDisconnectOn = false;
        }
    );

    // -----------------------------------------------------------------------
    // Menu Trail: while the menu is open, leave small shrinking copies of the board behind it.
    // -----------------------------------------------------------------------
    const TRAIL_MAX = 14;
    const TRAIL_LIFE = 0.5;
    const TRAIL_RGB = [0.5, 0.08, 0.98];
    const trailObjs: any[] = [];
    const trailMats: any[] = [];
    const trailAge: number[] = [];
    const trailActive: boolean[] = [];
    let trailNext = 0;
    let trailSpawnAt = 0;

    function trailTick(): void {
        const now = api.getTime();
        const dt = api.getDeltaTime();
        const menuT = api.getMenuTransform();
        for (let i = 0; i < trailObjs.length; i++) {
            if (!trailActive[i]) continue;
            trailAge[i] += dt;
            const k = 1 - trailAge[i] / TRAIL_LIFE;
            if (k <= 0 || menuT == null) {
                trailActive[i] = false;
                trailObjs[i].method("SetActive").invoke(false);
                continue;
            }
            try {
                api.cm(api.getTransform(trailObjs[i]), "set_localScale").invoke([0.012 * k, 0.29 * k, 0.37 * k]);
                api.cm(trailMats[i], "set_color", 1).invoke([TRAIL_RGB[0], TRAIL_RGB[1], TRAIL_RGB[2], 0.35 * k]);
            } catch (e) {
                trailActive[i] = false;
            }
        }
        if (menuT == null || !api.isMenuOpen() || now < trailSpawnAt) return;
        trailSpawnAt = now + 0.045;
        if (trailObjs.length < TRAIL_MAX) {
            const obj = api.createObject(
                api.getPos(menuT),
                api.getRot(menuT),
                [0.012, 0.29, 0.37],
                3,
                [TRAIL_RGB[0], TRAIL_RGB[1], TRAIL_RGB[2], 0.35]
            );
            const col = api.getComponent(obj, api.Collider);
            if (col != null) api.Destroy(col);
            const mat = api.getComponent(obj, api.Renderer).method("get_material").invoke();
            obj.method("set_layer").invoke(2);
            trailObjs.push(obj);
            trailMats.push(mat);
            trailAge.push(0);
            trailActive.push(true);
        } else {
            const idx = trailNext;
            trailNext = (trailNext + 1) % TRAIL_MAX;
            const obj = trailObjs[idx];
            obj.method("SetActive").invoke(true);
            const tr = api.getTransform(obj);
            api.cm(tr, "set_position").invoke(api.getPos(menuT));
            api.cm(tr, "set_rotation").invoke(api.getRot(menuT));
            api.cm(tr, "set_localScale").invoke([0.012, 0.29, 0.37]);
            trailAge[idx] = 0;
            trailActive[idx] = true;
        }
    }
    function hideTrail(): void {
        for (let i = 0; i < trailObjs.length; i++) {
            trailActive[i] = false;
            trailAge[i] = 0;
            try {
                trailObjs[i].method("SetActive").invoke(false);
            } catch (e) {
                /* object already gone */
            }
        }
    }
    onOff(
        "λ:() => menuTrail = true",
        "λ:() => menuTrail = false",
        () => {
            menuTrailOn = true;
            trailSpawnAt = 0;
        },
        () => {
            menuTrailOn = false;
            hideTrail();
        }
    );

    // -----------------------------------------------------------------------
    // Dynamic Gradients + Slow Gradient Fade: animate the board background color.
    // -----------------------------------------------------------------------
    function boardGradientTick(): void {
        const mat = api.getMenuBgMat();
        if (mat == null) return;
        const rgb = hsv(api.getTime() * (slowFadeOn ? 0.04 : 0.14), 0.8, 0.7);
        const bgAlpha = typeof api.menuStyle.bgAlpha === "number" ? api.menuStyle.bgAlpha : 1;
        api.cm(mat, "set_color", 1).invoke([rgb[0], rgb[1], rgb[2], 0.5 * bgAlpha]);
    }
    onOff(
        "λ:() => dynamicGradients = true",
        "λ:() => dynamicGradients = false",
        () => {
            dynGradientsOn = true;
        },
        () => {
            dynGradientsOn = false;
            api.refreshMenuColors();
        }
    );
    onOff(
        "λ:() => slowFadeColors = true",
        "λ:() => slowFadeColors = false",
        () => {
            slowFadeOn = true;
        },
        () => {
            slowFadeOn = false;
        }
    );

    // -----------------------------------------------------------------------
    // Animated Title: hue-cycle the title color.
    // -----------------------------------------------------------------------
    function titleAnimatedTick(): void {
        const tt = api.getTitleText();
        if (tt == null) return;
        const rgb = hsv(api.getTime() * 0.4, 0.55, 1.0);
        api.cm(tt, "set_color", 1).invoke([rgb[0], rgb[1], rgb[2], 1]);
    }
    onOff(
        "λ:() => animatedTitle = true",
        "λ:() => animatedTitle = false",
        () => {
            animatedTitleOn = true;
        },
        () => {
            animatedTitleOn = false;
            api.refreshMenuColors();
        }
    );

    // -----------------------------------------------------------------------
    // Gradient Title: rewrite the title with a per-character purple -> white gradient.
    // The plain title from the menu is remembered so turning the setting off restores it.
    // -----------------------------------------------------------------------
    let titleGradWritten: string | null = null;
    let titleGradOrig: string | null = null;
    function titleGradientTick(): void {
        const tt = api.getTitleText();
        if (tt == null) return;
        const cur = api.ilStr(api.cm(tt, "get_text", 0).invoke());
        if (cur === titleGradWritten) return;
        titleGradWritten = null;
        titleGradOrig = cur;
        const plain = cur.replace(/<[^>]*>/g, "");
        if (plain.trim() === "") return;
        const from = [0.63, 0.16, 1.0];
        const to = [1.0, 1.0, 1.0];
        let out = "<b>";
        for (let i = 0; i < plain.length; i++) {
            const ch = plain.charAt(i);
            if (ch === " ") {
                out += " ";
                continue;
            }
            const k = plain.length > 1 ? i / (plain.length - 1) : 0;
            const hex = hex2(from[0] + (to[0] - from[0]) * k) + hex2(from[1] + (to[1] - from[1]) * k) + hex2(from[2] + (to[2] - from[2]) * k);
            out += `<color=#${hex}>${ch}</color>`;
        }
        out += "</b>";
        api.setText(tt, out);
        titleGradWritten = out;
    }
    function restoreGradientTitle(): void {
        const written = titleGradWritten;
        const orig = titleGradOrig;
        titleGradWritten = null;
        titleGradOrig = null;
        if (written == null || orig == null) return;
        const tt = api.getTitleText();
        if (tt == null) return;
        if (api.ilStr(api.cm(tt, "get_text", 0).invoke()) === written) api.setText(tt, orig);
    }
    onOff(
        "λ:() => gradientTitle = true",
        "λ:() => gradientTitle = false",
        () => {
            gradientTitleOn = true;
        },
        () => {
            gradientTitleOn = false;
            restoreGradientTitle();
            api.refreshMenuColors();
        }
    );

    // -----------------------------------------------------------------------
    // Outline Text: add a UnityEngine.UI.Outline effect to every menu text object.
    // -----------------------------------------------------------------------
    let outlineCls: any = null;
    let outlineClsChecked = false;
    let outlineComps: Record<string, any> = {};
    function getOutlineClass(): any {
        if (!outlineClsChecked) {
            outlineClsChecked = true;
            try {
                outlineCls = api.Il2Cpp.domain.assembly("UnityEngine.UI").image.class("UnityEngine.UI.Outline");
            } catch (e) {
                outlineCls = null;
                api.logError("outlineText class", e);
            }
        }
        return outlineCls;
    }
    function ensureOutlineText(): void {
        const cls = getOutlineClass();
        if (cls == null) return;
        for (const t of allTexts()) {
            try {
                const go = api.cm(t, "get_gameObject", 0).invoke();
                if (go == null) continue;
                const key = String(go.handle);
                if (outlineComps[key] != null) continue;
                const o = api.addComponent(go, cls);
                if (o == null) continue;
                outlineComps[key] = o;
                try {
                    api.cm(o, "set_effectColor", 1).invoke([0, 0, 0, 0.9]);
                    api.cm(o, "set_effectDistance", 1).invoke([1.2, -1.2]);
                } catch (e) {
                    /* default outline look is fine */
                }
            } catch (e) {
                api.logError("outlineText", e);
            }
        }
    }
    function removeOutlineText(): void {
        const comps = outlineComps;
        outlineComps = {};
        for (const k in comps) {
            try {
                api.Destroy(comps[k]);
            } catch (e) {
                /* object already gone */
            }
        }
    }
    onOff(
        "λ:() => outlineText = true",
        "λ:() => outlineText = false",
        () => {
            outlineTextOn = true;
        },
        () => {
            outlineTextOn = false;
            removeOutlineText();
        }
    );

    // -----------------------------------------------------------------------
    // Outline Menu / Inner Outline Menu: 4 thin bars parented to the menu root, forming a frame
    // just outside (Outline Menu) or just inside (Inner Outline Menu) the board face.
    // The board occupies x in [0.95, 1.05], y in [-0.5, 0.5], z in [-0.5, 0.5] in menu-root units.
    // -----------------------------------------------------------------------
    const FRAME_COLOR = [0.6, 0.22, 1.0, 1.0];
    const outerFrame: any[] = [];
    const innerFrame: any[] = [];
    function makeFrame(inner: boolean): any[] {
        const out: any[] = [];
        const menuT = api.getMenuTransform();
        if (menuT == null) return out;
        const d = inner ? 0.44 : 0.515; // distance of the bars from the board centre
        const t = inner ? 0.028 : 0.05; // bar thickness (across the border)
        const w = inner ? 0.9 : 1.09; // bar length along the border
        const x = 1.12; // just in front of the board face (board front is at 1.05)
        const defs: number[][] = [
            [x, 0, d, 0.08, w, t],
            [x, 0, -d, 0.08, w, t],
            [x, d, 0, 0.08, t, w],
            [x, -d, 0, 0.08, t, w],
        ];
        for (const s of defs) {
            try {
                const obj = api.createObject(api.zeroVector, api.identityQuaternion, [1, 1, 1], 3, FRAME_COLOR);
                const col = api.getComponent(obj, api.Collider);
                if (col != null) api.Destroy(col);
                obj.method("set_layer").invoke(2);
                const tr = api.getTransform(obj);
                api.cm(tr, "SetParent", 2).invoke(menuT, false);
                api.cm(tr, "set_localPosition", 1).invoke([s[0], s[1], s[2]]);
                api.cm(tr, "set_localRotation", 1).invoke(api.identityQuaternion);
                api.cm(tr, "set_localScale", 1).invoke([s[3], s[4], s[5]]);
                out.push(obj);
            } catch (e) {
                api.logError("menu outline", e);
            }
        }
        return out;
    }
    function ensureFrame(outer: boolean): void {
        const list = outer ? outerFrame : innerFrame;
        if (list.length > 0) return;
        for (const o of makeFrame(!outer)) list.push(o);
    }
    function destroyFrame(list: any[]): void {
        for (const o of list) {
            try {
                api.Destroy(o);
            } catch (e) {
                /* object already gone */
            }
        }
        list.length = 0;
    }
    onOff(
        "λ:() => shouldOutline = true",
        "λ:() => shouldOutline = false",
        () => {
            outlineMenuOn = true;
        },
        () => {
            outlineMenuOn = false;
            destroyFrame(outerFrame);
        }
    );
    onOff(
        "λ:() => innerOutline = true",
        "λ:() => innerOutline = false",
        () => {
            innerOutlineOn = true;
        },
        () => {
            innerOutlineOn = false;
            destroyFrame(innerFrame);
        }
    );

    // -----------------------------------------------------------------------
    // Change Arrow Type [inc]: 3 glyph styles for the return / page arrow labels.
    // -----------------------------------------------------------------------
    const ARROW_STYLES: string[][] = [
        ["<", ">"],
        ["«", "»"],
        ["←", "→"],
    ];
    const ARROW_NAMES = ["Classic", "Guillemets", "Arrows"];
    function applyArrows(): void {
        const labels = api.getLabelTexts();
        if (labels == null || labels.length < 4) return;
        const style = ARROW_STYLES[arrowIndex];
        api.setText(labels[1], style[0]);
        api.setText(labels[2], style[0]);
        api.setText(labels[3], style[1]);
    }
    api.reg("Change Arrow Type", {
        cycle: (dir: number) => {
            arrowIndex = Math.max(0, Math.min(ARROW_STYLES.length - 1, arrowIndex + dir));
            try {
                applyArrows();
            } catch (e) {
                api.logError("arrow type", e);
            }
        },
        text: () => ARROW_NAMES[arrowIndex],
    });

    // -----------------------------------------------------------------------
    // Change Font Style Type [inc]: FontStyle 0..3 on every menu text (same set_fontStyle call
    // the port's Underline / Strikethrough settings use).
    // -----------------------------------------------------------------------
    const FONT_STYLES = [
        { name: "Normal", value: 0 },
        { name: "Bold", value: 1 },
        { name: "Italic", value: 2 },
        { name: "Bold Italic", value: 3 },
    ];
    function applyFontStyle(): void {
        const v = FONT_STYLES[fontStyleIndex].value;
        for (const t of allTexts()) {
            try {
                api.cm(t, "set_fontStyle", 1).invoke(v);
            } catch (e) {
                /* keep going for the other texts */
            }
        }
    }
    api.reg("Change Font Style Type", {
        cycle: (dir: number) => {
            fontStyleIndex = Math.max(0, Math.min(FONT_STYLES.length - 1, fontStyleIndex + dir));
            try {
                applyFontStyle();
            } catch (e) {
                api.logError("font style type", e);
            }
        },
        text: () => FONT_STYLES[fontStyleIndex].name,
    });

    // -----------------------------------------------------------------------
    // Change Notification Scale [inc]: 1..20, default 6 (Seralyth: scale = index * 5, default 30).
    // The menu sets the notification rect scale to the fitted base of the current notification;
    // this keeps the multiplier on top of that base (1.0 at index 6).
    // -----------------------------------------------------------------------
    let notifBase = -1;
    let notifApplied = -1;
    function applyNotifScale(): void {
        const nt = api.getNotifText();
        if (nt == null) return;
        const rect = api.getComponent(nt, api.RectTransform);
        if (rect == null) return;
        const s = api.cm(rect, "get_localScale").invoke();
        const sx = s.field("x").value;
        if (notifApplied < 0 || Math.abs(sx - notifApplied) > 0.0008) notifBase = sx;
        const target = notifBase * (notifScaleIndex / 6);
        if (Math.abs(target - sx) > 0.0005) api.cm(rect, "set_localScale", 1).invoke([target, target, target]);
        notifApplied = target;
    }
    api.reg("Change Notification Scale", {
        cycle: (dir: number) => {
            notifScaleIndex = Math.max(1, Math.min(20, notifScaleIndex + dir));
            try {
                applyNotifScale();
            } catch (e) {
                api.logError("notification scale", e);
            }
        },
        text: () => String(notifScaleIndex),
    });

    // -----------------------------------------------------------------------
    // Join Random (Room Mods): joins a random public room through PhotonNetworkController.
    // When already in a room, leaves first and joins 1.5 s later (Seralyth JoinRandomDelay).
    // -----------------------------------------------------------------------
    let joinRandomTimerSet = false;
    function joinRandomNow(): void {
        try {
            const pncCls = api.classOrNull("PhotonNetworkController");
            if (pncCls == null) throw new Error("PhotonNetworkController not found");
            let pnc: any = null;
            try {
                pnc = pncCls.field("Instance").value;
            } catch (e) {
                pnc = null;
            }
            if (pnc == null || (pnc.handle != null && pnc.handle.isNull())) {
                try {
                    pnc = pncCls.method("get_Instance").invoke();
                } catch (e) {
                    pnc = null;
                }
            }
            if (pnc == null) throw new Error("PhotonNetworkController instance not found");
            let trigger: any = null;
            try {
                trigger = pnc.method("get_currentJoinTrigger").invoke();
            } catch (e) {
                trigger = null;
            }
            if (trigger == null || (trigger.handle != null && trigger.handle.isNull())) {
                trigger = api.GorillaComputer.method("GetJoinTriggerForZone").invoke(api.Il2Cpp.string("forest"));
            }
            pnc.method("AttemptToJoinPublicRoom").invoke(trigger);
            notify("JOIN ROOM", "blue", "Joining a random public room...");
        } catch (e) {
            api.logError("join random", e);
            notify("ERROR", "red", "Could not join a random room.");
        }
    }
    api.reg("Important.JoinRandom", {
        click: () => {
            let inRoom = false;
            try {
                inRoom = !!api.cm(api.NetworkSystem, "get_InRoom").invoke();
            } catch (e) {
                inRoom = false;
            }
            if (!inRoom) {
                joinRandomNow();
                return;
            }
            try {
                api.NetworkSystem.method("ReturnToSinglePlayer").invoke();
            } catch (e) {
                api.logError("join random leave", e);
            }
            joinRandomTimerSet = false;
            try {
                if (typeof setTimeout === "function") {
                    notify("JOIN ROOM", "blue", "Joining a random public room...");
                    joinRandomTimerSet = true;
                    setTimeout(() => {
                        joinRandomTimerSet = false;
                        joinRandomNow();
                    }, 1500);
                }
            } catch (e) {
                joinRandomTimerSet = false;
            }
            if (!joinRandomTimerSet) notify("JOIN ROOM", "blue", "Left the room. Click Join Random again.");
        },
    });
}
