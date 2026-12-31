// Extension module: remaining Menu Settings buttons (second pass).
// Owner: agent "menu2". See ./api.ts for the ExtApi contract.
//
// Wired here (real Quest-side behavior, using only ExtApi):
//   Freeze Rig in Menu ............ Settings.FreezeRigInMenu: disables your rig while the menu is open
//                                   (Seralyth: VRRig.LocalRig.enabled = false while menu != null).
//   Overflow Mode ................. NoAutoSizeText: labels the menu shrinks to fit are shown at full
//                                   size instead (the menu still remembers the fitted size, which is
//                                   restored when the setting is turned off).
//   Disable Notification Rich Text  strips the <...> rich text tags from the rendered notification line.
//   Conduct Notifications ......... mirrors the notification line on the TreeRoom Code of Conduct board.
//   Conduct Info .................. live debug info (FPS, ping, room, players, name, ID) on that board.
//   Info Hide ID .................. shows "Hidden" instead of your user ID in Conduct Info.
//   Player Scale Menu ............. on (default) keeps the menu scaled with your player scale; off
//                                   cancels the native-scale factor so the menu keeps a fixed world size.
//   Swap Button Colors ............ helper buttons (page arrows / return / disconnect) use the darker
//                                   "pressed" shade instead of the normal button color.
//
// Left unregistered here (later wired by ext/menu3.ts: checkbox buttons, vibrant text colors, annoying
// mode, Panic, gun line quality / variation / direction / sounds / vibrations / particles / pointer /
// hand, notification sounds, sound packs, Change Pointer Position / Character Distance / Page Type):
// menu modes and shapes (Joystick / Bark / Wrist / Watch / Shiny / Crystallize / Explode / Round),
// gripless/triggerless guns, voice commands / AI assistant / narration, prompts and file pickers
// (custom name, watermark, background, theme, font), language / font / input colors, PC keyboard
// options, dynamic animations, gradients / scrolling, dynamic sounds, adaptive / incremental buttons,
// page scrolling, exclusive page sounds, particle spawn effect, arraylist / overlays / FPS counter /
// ghostview / search, notification filters that need Seralyth's own notification categories, RPC
// protection patch, preferences save/load/backup/autosave and the "dropped menu" options (Zero Gravity
// Menu, Menu Collisions, Disable Drop Menu: the Quest port's menu is always held in the hand and cannot
// be dropped).
import { ExtApi } from "./api";

export function install(api: ExtApi): void {
    const err = (where: string, e: any) => {
        try {
            api.logError("ext:" + where, e);
        } catch (e2) {
            /* ignore */
        }
    };
    function isLive(obj: any): boolean {
        if (obj == null) return false;
        try {
            if (obj.handle != null && obj.handle.isNull) return !obj.handle.isNull();
        } catch (e) {
            return false;
        }
        return true;
    }
    function notify(prefix: string, color: string, text: string): void {
        try {
            api.sendNotification(`<color=grey>[</color><color=${color}>${prefix}</color><color=grey>]</color> ${text}`, true, 4);
        } catch (e) {
            /* cosmetic */
        }
    }

    // -----------------------------------------------------------------------
    // Freeze Rig in Menu (Settings.FreezeRigInMenu; off uses Movement.EnableRig)
    // -----------------------------------------------------------------------
    let freezeInMenuOn = false;
    let rigFrozenByMenu = false;
    api.reg("Settings.FreezeRigInMenu", {
        enable: () => {
            freezeInMenuOn = true;
        },
        tick: () => {
            if (!freezeInMenuOn) return;
            try {
                const open = !!api.isMenuOpen();
                if (open && !rigFrozenByMenu) {
                    rigFrozenByMenu = true;
                    api.LocalRig.method("set_enabled").invoke(false);
                } else if (!open && rigFrozenByMenu) {
                    rigFrozenByMenu = false;
                    api.LocalRig.method("set_enabled").invoke(true);
                }
            } catch (e) {
                err("freeze rig in menu", e);
            }
        },
        disable: () => {
            freezeInMenuOn = false;
            if (!rigFrozenByMenu) return;
            rigFrozenByMenu = false;
            try {
                api.LocalRig.method("set_enabled").invoke(true);
            } catch (e) {
                err("freeze rig restore", e);
            }
        },
    });

    // -----------------------------------------------------------------------
    // Overflow Mode (NoAutoSizeText): the menu fits long labels by scaling the text transform down
    // (fittedTextScale). While this setting is on, every frame checks the title, the notification
    // and the visible row labels: when the menu wrote a smaller fitted scale, that value is saved
    // and the label is put back to its full base scale so it overflows. Turning the setting off
    // puts the saved fitted scales back.
    // -----------------------------------------------------------------------
    let overflowOn = false;
    interface OvSaved {
        rect: any;
        text: string;
        fitted: number;
        base: number;
    }
    const ovSaved = new Map<string, OvSaved>();
    const ovRects = new Map<string, any>();

    function rectOf(textComp: any): any {
        if (!isLive(textComp)) return null;
        const key = String(textComp.handle);
        let rect = ovRects.get(key);
        if (rect == null || !isLive(rect)) {
            rect = api.getComponent(textComp, api.RectTransform);
            if (rect == null) return null;
            ovRects.set(key, rect);
        }
        return rect;
    }
    function scaleXOf(rect: any): number {
        const s = api.cm(rect, "get_localScale", 0).invoke();
        return s.field("x").value;
    }
    function textOf(textComp: any): string {
        try {
            return api.ilStr(api.cm(textComp, "get_text", 0).invoke());
        } catch (e) {
            return "";
        }
    }
    // Same base row scale applySlotLayout uses: TEXT_SCALE_BASE for up to 8 rows, and the smaller
    // row-height proportion for page sizes above 8.
    function rowBaseScale(): number {
        const rows = api.getPageSize();
        if (rows <= 8) return api.TEXT_SCALE_BASE;
        const invZ = 1 / api.BASE_MENU_SCALE[2];
        const spacing = 0.28 / rows;
        const textH = spacing * 0.9 * invZ;
        return (api.TEXT_SCALE_BASE * textH) / 0.1;
    }
    function overflowCheck(rect: any, text: string, key: string, base: number): void {
        if (rect == null) return;
        const actual = scaleXOf(rect);
        const saved = ovSaved.get(key);
        if (actual < base - 0.001) {
            // The menu just fitted this label to a smaller scale: remember it, then let it overflow.
            ovSaved.set(key, { rect, text, fitted: actual, base });
            api.cm(rect, "set_localScale", 1).invoke([base, base, base]);
            return;
        }
        if (saved == null) return;
        // A saved entry only matters while the rect still sits at the base scale we forced.
        if (Math.abs(actual - base) > 0.001) {
            ovSaved.delete(key);
            return;
        }
        // The label changed to one that fits at the full base scale, or the page size changed:
        // there is no smaller fitted scale left to restore for this rect.
        if (saved.text !== text || Math.abs(saved.base - base) > 0.0005) ovSaved.delete(key);
    }
    function overflowComp(textComp: any, key: string, base: number): void {
        if (!isLive(textComp)) return;
        const rect = rectOf(textComp);
        if (rect == null) return;
        const actual = scaleXOf(rect);
        const saved = ovSaved.get(key);
        // Read the label text only when work is possible: the label is fitted (smaller than the
        // base scale) or it is being kept at full size (a saved entry exists at the base scale).
        if (actual < base - 0.001 || (saved != null && Math.abs(actual - base) <= 0.001)) {
            overflowCheck(rect, textOf(textComp), key, base);
        }
    }
    function overflowTick(): void {
        if (!overflowOn) return;
        try {
            const title = api.getTitleText();
            const notif = api.getNotifText();
            const slots = api.getSlotTexts();
            if (title == null && notif == null && (slots == null || slots.length === 0)) return; // menu not built yet
            overflowComp(title, "title", api.TEXT_SCALE_BASE);
            overflowComp(notif, "notif", api.TEXT_SCALE_BASE);
            if (slots != null) {
                const rows = api.getPageSize();
                const base = rowBaseScale();
                for (let i = 0; i < rows && i < slots.length; i++) overflowComp(slots[i], "slot" + i, base);
            }
        } catch (e) {
            err("overflow mode", e);
        }
    }
    function overflowRestore(): void {
        ovSaved.forEach((saved) => {
            try {
                if (!isLive(saved.rect)) return;
                if (Math.abs(scaleXOf(saved.rect) - saved.base) <= 0.001) {
                    api.cm(saved.rect, "set_localScale", 1).invoke([saved.fitted, saved.fitted, saved.fitted]);
                }
            } catch (e) {
                /* rect gone */
            }
        });
        ovSaved.clear();
    }
    api.reg(["λ:() => NoAutoSizeText = true", "λ:() => NoAutoSizeText = false"], {
        enable: () => {
            overflowOn = true;
        },
        tick: overflowTick,
        disable: () => {
            overflowOn = false;
            try {
                overflowRestore();
            } catch (e) {
                err("overflow restore", e);
            }
        },
    });

    // -----------------------------------------------------------------------
    // Disable Notification Rich Text (NotificationManager.noRichText): strips rich text tags from
    // the notification line as it changes and re-enables the line when turned off.
    // -----------------------------------------------------------------------
    let noRichOn = false;
    let nrWritten: string | null = null;
    let nrOriginal: string | null = null;
    function stripRich(s: string): string {
        return s.replace(/<[^>]*>/g, "");
    }
    function noRichTick(): void {
        if (!noRichOn) return;
        try {
            const nt = api.getNotifText();
            if (nt == null) return;
            const cur = textOf(nt);
            if (cur === "" || cur === nrWritten) return;
            if (cur.indexOf("<") < 0 && cur.indexOf(">") < 0) {
                nrWritten = null;
                nrOriginal = cur;
                return;
            }
            nrOriginal = cur;
            nrWritten = stripRich(cur);
            api.setText(nt, nrWritten);
            try {
                api.cm(nt, "set_supportRichText", 1).invoke(false);
            } catch (e) {
                /* the stripped text already reads as plain text */
            }
        } catch (e) {
            err("no rich text", e);
        }
    }
    function noRichRestore(): void {
        try {
            const nt = api.getNotifText();
            if (nt != null) {
                if (nrWritten != null && nrOriginal != null && textOf(nt) === nrWritten) api.setText(nt, nrOriginal);
                try {
                    api.cm(nt, "set_supportRichText", 1).invoke(true);
                } catch (e) {
                    /* optional */
                }
            }
        } catch (e) {
            err("no rich text restore", e);
        }
        nrWritten = null;
        nrOriginal = null;
    }
    api.reg(["λ:() => NotificationManager.noRichText = true", "λ:() => NotificationManager.noRichText = false"], {
        enable: () => {
            noRichOn = true;
        },
        tick: noRichTick,
        disable: () => {
            noRichOn = false;
            noRichRestore();
        },
    });

    // -----------------------------------------------------------------------
    // Code of Conduct board helpers (TreeRoom): shared by Conduct Notifications and Conduct Info.
    // Both write the same board, so only one owns it at a time; the first owner remembers the
    // board's original heading/body and puts them back when it stops.
    // -----------------------------------------------------------------------
    let cocOwner: string | null = null;
    let cocFresh = false;
    let cocHeadingComp: any = null;
    let cocBodyComp: any = null;
    let cocLookupNext = 0;
    let cocOrigHeading: string | null = null;
    let cocOrigBody: string | null = null;
    let cocOrigRich: boolean | null = null;
    let cocLastWritten: string | null = null;
    const COC_HEADING_PATH = "Environment Objects/LocalObjects_Prefab/TreeRoom/CodeOfConductHeadingText";
    const COC_BODY_PATH = "Environment Objects/LocalObjects_Prefab/TreeRoom/COCBodyText_TitleData";

    function cocObjs(): { heading: any; body: any } | null {
        try {
            const hgo = api.getObject(COC_HEADING_PATH);
            const bgo = api.getObject(COC_BODY_PATH);
            if (!isLive(hgo) || !isLive(bgo)) return null;
            const heading = api.getComponent(hgo, api.TextMeshPro);
            const body = api.getComponent(bgo, api.TextMeshPro);
            if (!isLive(heading) || !isLive(body)) return null;
            return { heading, body };
        } catch (e) {
            return null;
        }
    }
    function tmpText(c: any): string {
        try {
            return api.ilStr(api.cm(c, "get_text", 0).invoke());
        } catch (e) {
            return "";
        }
    }
    function tmpSetText(c: any, s: string): void {
        api.cm(c, "set_text", 1).invoke(api.Il2Cpp.string(s));
    }
    function tmpSetRich(c: any, v: boolean): void {
        try {
            api.cm(c, "set_richText", 1).invoke(v);
        } catch (e) {
            /* property missing: rich text stays as it was */
        }
    }
    function cocClaim(owner: string): { heading: any; body: any; fresh: boolean } | null {
        // Already the owner: reuse the cached board components (no scene lookup per frame).
        if (cocOwner === owner && isLive(cocHeadingComp) && isLive(cocBodyComp)) {
            const fresh = cocFresh;
            cocFresh = false;
            return { heading: cocHeadingComp, body: cocBodyComp, fresh };
        }
        // The scene search is throttled to once a second while no one owns the board (it is only
        // present in the TreeRoom, so this avoids two GameObject.Find calls per frame elsewhere).
        const now = api.getTime();
        if (cocOwner == null && now < cocLookupNext) return null;
        cocLookupNext = now + 1;
        const o = cocObjs();
        if (o == null) return null;
        if (cocOwner !== owner) {
            if (cocOwner == null) {
                cocOrigHeading = tmpText(o.heading);
                cocOrigBody = tmpText(o.body);
                try {
                    cocOrigRich = !!api.cm(o.body, "get_richText", 0).invoke();
                } catch (e) {
                    cocOrigRich = null;
                }
            }
            cocOwner = owner;
            cocFresh = true;
            cocLastWritten = null;
        }
        cocHeadingComp = o.heading;
        cocBodyComp = o.body;
        const fresh = cocFresh;
        cocFresh = false;
        return { heading: o.heading, body: o.body, fresh };
    }
    function cocRelease(owner: string): void {
        if (cocOwner !== owner) return;
        cocOwner = null;
        cocFresh = false;
        cocLookupNext = 0;
        const o = cocObjs();
        cocHeadingComp = null;
        cocBodyComp = null;
        if (o != null) {
            try {
                if (cocOrigHeading != null) tmpSetText(o.heading, cocOrigHeading);
                if (cocOrigBody != null) tmpSetText(o.body, cocOrigBody);
                if (cocOrigRich != null) tmpSetRich(o.body, cocOrigRich);
            } catch (e) {
                err("conduct restore", e);
            }
        }
        cocOrigHeading = null;
        cocOrigBody = null;
        cocOrigRich = null;
        cocLastWritten = null;
    }

    // -----------------------------------------------------------------------
    // Conduct Notifications: shows the current notification text on the Code of Conduct board.
    // -----------------------------------------------------------------------
    let cocNotifOn = false;
    const COC_NOTIF_ENABLE_KEY =
        'λ:() => { GetObject("Environment Objects/LocalObjects_Prefab/TreeRoom/CodeOfConductHeadingText").GetComponent<TextMeshPro>().text = "Seralyth Menu"; GetObject("Environment Objects/LocalObjects_Prefab/TreeRoom/COCBodyText_TitleData").GetComponent<TextMeshPro>().richText = true; }';
    const COC_NOTIF_METHOD_KEY =
        'λ:() => GetObject("Environment Objects/LocalObjects_Prefab/TreeRoom/COCBodyText_TitleData").GetComponent<TextMeshPro>().text = NotificationManager.notificationText.text';
    function cocNotifTick(): void {
        if (!cocNotifOn) return;
        try {
            const o = cocClaim("notif");
            if (o == null) return;
            if (o.fresh) {
                tmpSetText(o.heading, "Seralyth Menu");
                tmpSetRich(o.body, true);
            }
            let note = "";
            const nt = api.getNotifText();
            if (isLive(nt)) note = textOf(nt);
            if (note !== cocLastWritten) {
                tmpSetText(o.body, note);
                cocLastWritten = note;
            }
        } catch (e) {
            err("conduct notifications", e);
        }
    }
    api.reg([COC_NOTIF_ENABLE_KEY, COC_NOTIF_METHOD_KEY], {
        enable: () => {
            cocNotifOn = true;
            try {
                cocNotifTick();
            } catch (e) {
                err("conduct notifications enable", e);
            }
        },
        tick: cocNotifTick,
        disable: () => {
            cocNotifOn = false;
            cocRelease("notif");
        },
    });

    // -----------------------------------------------------------------------
    // Info Hide ID (Settings.hideId): used by the Conduct Info board below.
    // -----------------------------------------------------------------------
    let hideIdOn = false;
    let cocInfoNext = 0; // next allowed board refresh time (Conduct Info updates once a second)
    api.reg(["λ:() => Settings.hideId = true", "λ:() => Settings.hideId = false"], {
        enable: () => {
            hideIdOn = true;
            cocInfoNext = 0;
        },
        disable: () => {
            hideIdOn = false;
            cocInfoNext = 0;
        },
    });

    // -----------------------------------------------------------------------
    // Conduct Info (Visuals.ConductDebug): debug information on the Code of Conduct board,
    // refreshed once a second like the C# original.
    // -----------------------------------------------------------------------
    let cocInfoOn = false;

    function photonInRoom(): boolean {
        try {
            return !!api.cm(api.NetworkSystem, "get_InRoom").invoke();
        } catch (e) {
            try {
                return !!api.cm(api.PhotonNetwork, "get_InRoom").invoke();
            } catch (e2) {
                return false;
            }
        }
    }
    function localPlayer(): any {
        try {
            const lp = api.PhotonNetwork.method("get_LocalPlayer").invoke();
            return isLive(lp) ? lp : null;
        } catch (e) {
            return null;
        }
    }
    function listLength(list: any): number {
        if (list == null) return 0;
        try {
            if (list.length !== undefined) return list.length;
            return list.method("get_Length").invoke();
        } catch (e) {
            return 0;
        }
    }
    function conductInfoText(): string {
        const lines: string[] = [];
        lines.push("<color=blue><b>Seralyth</b></color> 5.0.1  <color=grey>|</color>  Quest root port");
        lines.push("");
        const lp = localPlayer();
        let name = "";
        let id = "";
        if (lp != null) {
            try {
                name = api.ilStr(api.cm(lp, "get_NickName").invoke());
            } catch (e) {
                name = "";
            }
            try {
                id = api.ilStr(api.cm(lp, "get_UserId").invoke());
            } catch (e) {
                id = "";
            }
        }
        let master = "";
        try {
            if (photonInRoom() && api.cm(api.PhotonNetwork, "get_IsMasterClient").invoke()) {
                master = " <color=grey>[</color><color=red>Master</color><color=grey>]</color>";
            }
        } catch (e) {
            /* skip */
        }
        lines.push("<color=green>Name</color><color=grey>:</color> " + (name !== "" ? name : "Unknown") + master);
        lines.push("<color=green>ID</color><color=grey>:</color> " + (hideIdOn ? "Hidden" : id !== "" ? id : "Unknown"));
        const stats: string[] = [];
        try {
            const dt = api.getDeltaTime();
            if (dt > 0.0001) stats.push(Math.round(1 / dt) + " <color=green>FPS</color>");
        } catch (e) {
            /* skip */
        }
        try {
            stats.push(api.cm(api.PhotonNetwork, "GetPing").invoke() + " <color=green>Ping</color>");
        } catch (e) {
            /* skip */
        }
        if (stats.length > 0) lines.push(stats.join(" <color=grey>|</color> "));
        if (photonInRoom()) {
            let room = "In room";
            try {
                room = api.cm(api.NetworkSystem, "get_SessionIsPrivate").invoke() ? "Private" : "Public";
            } catch (e) {
                room = "In room";
            }
            let players = 0;
            try {
                players = listLength(api.PhotonNetwork.method("get_PlayerList").invoke());
            } catch (e) {
                players = 0;
            }
            lines.push(players + " <color=green>Players</color> <color=grey>|</color> <color=green>" + room + "</color>");
        } else {
            lines.push("<color=green>Not in room</color>");
        }
        return lines.join("\n");
    }
    function cocInfoTick(): void {
        if (!cocInfoOn) return;
        try {
            const now = api.getTime();
            if (now < cocInfoNext) return;
            cocInfoNext = now + 1;
            const o = cocClaim("info");
            if (o == null) return;
            if (o.fresh) {
                tmpSetText(o.heading, "DEBUG INFO");
                tmpSetRich(o.body, true);
            }
            const text = conductInfoText();
            if (text !== cocLastWritten) {
                tmpSetText(o.body, text);
                cocLastWritten = text;
            }
        } catch (e) {
            err("conduct info", e);
        }
    }
    api.reg("Visuals.ConductDebug", {
        enable: () => {
            cocInfoOn = true;
            cocInfoNext = 0;
            try {
                cocInfoTick();
            } catch (e) {
                err("conduct info enable", e);
            }
        },
        tick: cocInfoTick,
        disable: () => {
            cocInfoOn = false;
            cocRelease("info");
        },
    });

    // -----------------------------------------------------------------------
    // Player Scale Menu (scaleWithPlayer): the port's menu always multiplies its scale by the
    // player's nativeScale. With this setting turned off, an inverse factor in menuStyle cancels
    // that so the board keeps one world size at every player size; turning it back on restores
    // the normal player-scale following.
    // -----------------------------------------------------------------------
    let scaleWithPlayerOff = false;
    let lastNativeScale = -1;
    function nativeScale(): number {
        try {
            const n = api.fieldOf(api.GTPlayer, "nativeScale").value;
            return typeof n === "number" && n > 0.0001 ? n : 1;
        } catch (e) {
            return 1;
        }
    }
    function applyScaleCompensation(): void {
        const n = nativeScale();
        lastNativeScale = n;
        const f = scaleWithPlayerOff ? 1 / n : 1;
        const ms = api.menuStyle;
        if (ms.scaleX === f && ms.scaleY === f && ms.scaleZ === f) return;
        ms.scaleX = f;
        ms.scaleY = f;
        ms.scaleZ = f;
        api.refreshMenuScale();
    }
    function scaleMenuTick(): void {
        if (!scaleWithPlayerOff) return;
        try {
            if (nativeScale() !== lastNativeScale) applyScaleCompensation();
        } catch (e) {
            err("player scale menu", e);
        }
    }
    api.reg(["λ:() => scaleWithPlayer = true", "λ:() => scaleWithPlayer = false"], {
        enable: () => {
            scaleWithPlayerOff = false;
            try {
                applyScaleCompensation();
            } catch (e) {
                err("player scale menu enable", e);
            }
        },
        tick: scaleMenuTick,
        disable: () => {
            scaleWithPlayerOff = true;
            try {
                applyScaleCompensation();
            } catch (e) {
                err("player scale menu disable", e);
            }
        },
    });

    // -----------------------------------------------------------------------
    // Swap Button Colors (swapButtonColors): Seralyth draws the page / return / disconnect helper
    // buttons in the opposite (pressed) button color. The pressed color is about 0.74x the normal
    // button color, so the helpers are recolored with that darker shade; the menu's own theme
    // repaint is detected and the shade is applied again.
    // -----------------------------------------------------------------------
    let swapBtnOn = false;
    const helperBaseColors: number[][] = [];
    const helperAppliedColors: (number[] | null)[] = [];
    const PRESSED_SHADE = 0.74;

    function helperMats(): any[] {
        const out: any[] = [];
        try {
            const hs = api.getHelperButtons();
            if (hs != null) for (const h of hs) if (h != null && h.mat != null) out.push(h.mat);
        } catch (e) {
            /* helpers not built yet */
        }
        return out;
    }
    function colorOf(mat: any): number[] | null {
        try {
            const c = api.cm(mat, "get_color", 0).invoke();
            return [c.field("r").value, c.field("g").value, c.field("b").value, c.field("a").value];
        } catch (e) {
            return null;
        }
    }
    function sameColor(a: number[] | null, b: number[] | null): boolean {
        if (a == null || b == null) return false;
        return Math.abs(a[0] - b[0]) < 0.01 && Math.abs(a[1] - b[1]) < 0.01 && Math.abs(a[2] - b[2]) < 0.01;
    }
    function swapApply(): void {
        const mats = helperMats();
        for (let i = 0; i < mats.length; i++) {
            const cur = colorOf(mats[i]);
            if (cur == null) continue;
            const applied = helperAppliedColors[i];
            if (applied != null && sameColor(cur, applied)) continue; // still our shade
            // A fresh color from the menu (first run or a theme repaint): remember it and darken it.
            helperBaseColors[i] = cur;
            const target = [cur[0] * PRESSED_SHADE, cur[1] * PRESSED_SHADE, cur[2] * PRESSED_SHADE, cur[3]];
            api.cm(mats[i], "set_color", 1).invoke(target);
            helperAppliedColors[i] = target;
        }
    }
    function swapTick(): void {
        if (!swapBtnOn) return;
        try {
            if (api.getFrame() % 15 !== 0) return;
            swapApply();
        } catch (e) {
            err("swap button colors", e);
        }
    }
    function swapRestore(): void {
        const mats = helperMats();
        for (let i = 0; i < mats.length; i++) {
            const applied = helperAppliedColors[i];
            const base = helperBaseColors[i];
            if (applied == null || base == null) continue;
            try {
                const cur = colorOf(mats[i]);
                if (sameColor(cur, applied)) api.cm(mats[i], "set_color", 1).invoke(base);
            } catch (e) {
                /* mat gone */
            }
        }
        helperBaseColors.length = 0;
        helperAppliedColors.length = 0;
    }
    api.reg(["λ:() => swapButtonColors = true", "λ:() => swapButtonColors = false"], {
        enable: () => {
            swapBtnOn = true;
            try {
                swapApply();
            } catch (e) {
                err("swap button colors enable", e);
            }
        },
        tick: swapTick,
        disable: () => {
            swapBtnOn = false;
            try {
                swapRestore();
            } catch (e) {
                err("swap button colors restore", e);
            }
        },
    });

    // Keep the notification helper referenced so unused-function tools stay quiet.
    void notify;
}
