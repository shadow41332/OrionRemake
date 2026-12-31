// Extension module: Fun Mods, second half (rows 230..end of the "Fun Mods" rows in unwired-list.txt).
//
// Implemented here (all local / self effects, transform-level where the runtime has no game patch):
//   - Name changes: Set Name to "X", Become "X" (name + color), name cycles, Animated Name
//   - Name tag: Golden Name Tag, Flash Name Tag
//   - Color cycles: Flash Color, Strobe Color, Rainbow Color, Hard Rainbow Color
//   - Get ID All / Aura / On Touch (shows the player's account ID in the menu)
//   - Copy Identity Gun (copies the targeted player's name and color)
//   - Change Accessories (presses the TreeRoom wardrobe buttons, same sequence as Seralyth)
//   - Unlimited Shiny Rocks (sets CosmeticsController.currencyBalance, restores it on disable)
//   - Bug / Bat / Firefly object mods: Holster, Freeze, Gun, Grab [G], Spaz, Orbit, Aura, Vibrate
//
// Left unregistered on purpose: blaster / gadget mods, throwable projectile guns, cosmetic patch
// mods (TryOn / Unlock All Cosmetics / Auto Purchase / Spaz cosmetics), object respawn / ownership
// patches, "Spaz/Become/Destroy Camera/Tablet/Balloon/Glider" (those objects have no stable name),
// every "Narrate *" mod (needs speech synthesis) and every mod that crashe, kicks, lags, reports or
// fakes IPs of other players.
import { ExtApi } from "./api";

export function install(api: ExtApi): void {
    const S = (s: string) => api.Il2Cpp.string(s);
    const now = (): number => api.getTime();
    const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

    function hsvToRgb(h: number, s: number, v: number): number[] {
        const i = Math.floor(h * 6);
        const f = h * 6 - i;
        const p = v * (1 - s);
        const q = v * (1 - f * s);
        const t = v * (1 - (1 - f) * s);
        switch (((i % 6) + 6) % 6) {
            case 0: return [v, t, p];
            case 1: return [q, v, p];
            case 2: return [p, v, t];
            case 3: return [p, q, v];
            case 4: return [t, p, v];
            default: return [v, p, q];
        }
    }

    // -----------------------------------------------------------------------
    // Name and color (Seralyth Main.ChangeName / Main.ChangeColor)
    // -----------------------------------------------------------------------
    function changeName(name: string): void {
        try { api.GorillaComputer.field("currentName").value = S(name); } catch (e) { api.logError("fun_b currentName", e); }
        try { api.cm(api.GorillaComputer, "SetLocalNameTagText", 1).invoke(S(name)); } catch (e) { /* name tag text */ }
        try { api.GorillaComputer.field("savedName").value = S(name); } catch (e) { /* saved name */ }
        try {
            const lp = api.PhotonNetwork.method("get_LocalPlayer").invoke();
            try { api.cm(lp, "set_NickName", 1).invoke(S(name)); }
            catch (e1) { lp.field("NickName").value = S(name); }
        } catch (e) { /* photon nickname */ }
        try {
            api.PlayerPrefs.method("SetString", 2).invoke(S("playerName"), S(name));
            api.PlayerPrefs.method("Save").invoke();
        } catch (e) { /* player prefs */ }
    }

    let updateColorBroken = false;
    function changeColor(r: number, g: number, b: number): void {
        const cr = clamp01(r), cg = clamp01(g), cb = clamp01(b);
        if (!updateColorBroken) {
            try {
                api.cm(api.GorillaTagger, "UpdateColor", 3).invoke(cr, cg, cb);
                return;
            } catch (e) {
                updateColorBroken = true;
                api.logError("fun_b UpdateColor", e);
            }
        }
        try {
            const c = api.LocalRig.field("playerColor").value;
            c.field("r").value = cr;
            c.field("g").value = cg;
            c.field("b").value = cb;
        } catch (e) { /* color fallback */ }
    }

    // -----------------------------------------------------------------------
    // Name tag (Fun.GoldenNameTag / Fun.FlashNameTag)
    // -----------------------------------------------------------------------
    const GOLD = [1, 0.84, 0.0, 1];
    const WHITE = [1, 1, 1, 1];
    function setNameTagGold(on: boolean): void {
        try { api.LocalRig.field("ShowGoldNameTag").value = on; } catch (e) { /* gold flag */ }
        try {
            const t = api.LocalRig.field("playerText1").value;
            if (t != null) api.cm(t, "set_color", 1).invoke(on ? GOLD : WHITE);
        } catch (e) { /* name tag color */ }
    }

    api.reg("Golden Name Tag", {
        enable: () => setNameTagGold(true),
        disable: () => setNameTagGold(false)
    });
    let flashTagNext = 0;
    let flashTagOn = false;
    api.reg("Flash Name Tag", {
        tick: () => {
            const t = now();
            if (t < flashTagNext) return;
            flashTagNext = t + 0.1;
            flashTagOn = !flashTagOn;
            setNameTagGold(flashTagOn);
        }
    });

    // -----------------------------------------------------------------------
    // Set Name to "X" and Become "X" (one-shot clicks)
    // -----------------------------------------------------------------------
    for (const nm of ["STATUE", "HIDE", "RUN", "BEHINDYOU", "iiOnTop"]) {
        api.reg(`Set Name to "${nm}"`, { click: () => changeName(nm) });
    }

    function become(name: string, r: number, g: number, b: number): void {
        changeName(name);
        changeColor(r, g, b);
    }
    api.reg(`Become "NOESCAPE"`, { click: () => become("NOESCAPE", 0, 0, 0) });
    api.reg(`Become "H1D3"`, { click: () => become("H1D3", 0, 0, 0) });
    api.reg(`Become "PBBV"`, { click: () => become("PBBV", 230 / 255, 127 / 255, 102 / 255) });
    api.reg(`Become "J3VU"`, { click: () => become("J3VU", 0, 128 / 255, 0) });
    api.reg(`Become "ECHO"`, { click: () => become("ECHO", 0, 150 / 255, 1) });
    api.reg(`Become "DAISY09"`, { click: () => become("DAISY09", 1, 81 / 255, 231 / 255) });
    api.reg(`Become "STATUE"`, { click: () => become("STATUE", 0, 0, 0) });
    api.reg("Become Hidden on Leaderboard", { click: () => become("I", 0, 53 / 255, 2 / 255) });
    const KID_NAMES = ["MINIGAMES", "MINIGAMESKID", "LITTLETIMMY", "TIMMY", "SILLYBILLY"];
    const KID_COLORS = [[0, 1, 1], [0, 1, 0], [1, 0, 0], [1, 0, 1]];
    api.reg("Become Child", {
        click: () => {
            const nm = KID_NAMES[Math.floor(Math.random() * KID_NAMES.length)];
            const c = KID_COLORS[Math.floor(Math.random() * KID_COLORS.length)];
            become(nm, c[0], c[1], c[2]);
        }
    });

    // -----------------------------------------------------------------------
    // Name cycles (Fun.NameCycle)
    // -----------------------------------------------------------------------
    // Fun Settings -> Change Cycle Delay (ext/settings3.ts) picks the delay; 1.0 s is the default.
    function cycleDelay(): number {
        try {
            const v = Number(api.menuCtl != null ? api.menuCtl.nameCycleDelay : NaN);
            return v > 0 ? v : 1.0;
        } catch (e) {
            return 1.0;
        }
    }
    function regNameCycle(text: string, names: string[], interval = 1.0): void {
        let idx = -1;
        let next = 0;
        api.reg(text, {
            tick: () => {
                const t = now();
                if (t < next) return;
                next = t + (interval === 1.0 ? cycleDelay() : interval);
                idx = (idx + 1) % names.length;
                changeName(names[idx]);
            }
        });
    }
    regNameCycle("PBBV Name Cycle", ["PBBV", "IS", "HERE"]);
    regNameCycle("J3VU Name Cycle", ["J3VU", "HAS", "BECOME", "HOSTILE"]);
    regNameCycle("H1D3 Name Cycle", ["H1D3", "HE", "HAS", "AWOKEN"]);
    regNameCycle("No Escape Name Cycle", ["THERE", "IS", "NO", "ESCAPE"]);
    regNameCycle("Run Rabbit Name Cycle", ["RUN", "RABBIT"]);

    function randomString(len: number): string {
        const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
        let out = "";
        for (let i = 0; i < len; i++) out += chars.charAt(Math.floor(Math.random() * chars.length));
        return out;
    }
    let randomNameNext = 0;
    api.reg("Random Name Cycle", {
        tick: () => {
            const t = now();
            if (t < randomNameNext) return;
            randomNameNext = t + cycleDelay();
            changeName(randomString(8));
        }
    });

    let animBaseName = "Seralyth";
    api.reg("Animated Name", {
        enable: () => {
            try {
                animBaseName = api.ilStr(api.GorillaComputer.field("currentName").value) || "Seralyth";
            } catch (e) {
                animBaseName = "Seralyth";
            }
        },
        tick: () => {
            const n = animBaseName.length;
            if (n < 1) return;
            const p = Math.floor((now() / 0.25) % (2 * n));
            const len = Math.max(1, Math.min(n, (p < n ? p : 2 * n - p) + 1));
            changeName(animBaseName.substring(0, len));
        },
        disable: () => changeName(animBaseName)
    });

    // -----------------------------------------------------------------------
    // Color cycles (Fun.FlashColor / StrobeColor / RainbowColor / HardRainbowColor)
    // -----------------------------------------------------------------------
    let flashColorNext = 0;
    let flashColorWhite = false;
    api.reg("Flash Color", {
        tick: () => {
            const t = now();
            if (t <= flashColorNext) return;
            flashColorNext = t + 0.05;
            flashColorWhite = !flashColorWhite;
            if (flashColorWhite) changeColor(1, 1, 1);
            else changeColor(0, 0, 0);
        }
    });
    let strobeNext = 0;
    api.reg("Strobe Color", {
        tick: () => {
            const t = now();
            if (t <= strobeNext) return;
            strobeNext = t + 0.05;
            changeColor(Math.random(), Math.random(), Math.random());
        }
    });
    let rainbowNext = 0;
    api.reg("Rainbow Color", {
        tick: () => {
            const t = now();
            if (t <= rainbowNext) return;
            rainbowNext = t + 0.05;
            const c = hsvToRgb(((api.getFrame() / 180) % 1 + 1) % 1, 1, 1);
            changeColor(c[0], c[1], c[2]);
        }
    });
    let hardNext = 0;
    let hardIdx = -1;
    const HARD_COLORS = [[1, 0, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1]];
    api.reg("Hard Rainbow Color", {
        tick: () => {
            const t = now();
            if (t <= hardNext) return;
            hardNext = t + 0.5;
            hardIdx = (hardIdx + 1) % HARD_COLORS.length;
            const c = HARD_COLORS[hardIdx];
            changeColor(c[0], c[1], c[2]);
        }
    });

    // -----------------------------------------------------------------------
    // Player IDs (Fun.CopyIDAll / CopyIDAura / CopyIDOnTouch). Quest has no clipboard, so the
    // IDs are shown in the menu notification instead of being copied.
    // -----------------------------------------------------------------------
    function rigUserId(rig: any): string {
        try {
            const creator = rig.method("get_Creator").invoke();
            if (creator != null && creator.handle != null && !creator.handle.isNull()) {
                const id = api.ilStr(creator.method("get_UserId").invoke());
                if (id) return id;
            }
        } catch (e) { /* no creator */ }
        return "";
    }
    function showIds(ids: string[]): void {
        if (ids.length === 0) return;
        api.sendNotification(`<color=grey>[</color><color=green>SUCCESS</color><color=grey>]</color> ${ids.join(", ")}`, true, 8);
    }
    api.reg("Get ID All", {
        click: () => {
            const ids: string[] = [];
            try {
                const n = api.rigCount();
                for (let i = 0; i < n; i++) {
                    const id = rigUserId(api.rigAt(i));
                    if (id) ids.push(id);
                }
            } catch (e) { api.logError("fun_b Get ID All", e); }
            if (ids.length === 0) api.sendNotification("<color=grey>[</color><color=red>ERROR</color><color=grey>]</color> No player IDs found.", true, 5);
            else showIds(ids);
        }
    });
    function localPos(): number[] {
        try {
            const p = api.getPos(api.getTransform(api.LocalRig));
            return [p.field("x").value, p.field("y").value, p.field("z").value];
        } catch (e) {
            return [0, 0, 0];
        }
    }
    function posOf(tf: any): number[] {
        const p = api.getPos(tf);
        return [p.field("x").value, p.field("y").value, p.field("z").value];
    }
    function dist3(a: number[], b: number[]): number {
        const dx = a[0] - b[0], dy = a[1] - b[1], dz = a[2] - b[2];
        return Math.sqrt(dx * dx + dy * dy + dz * dz);
    }
    let idAuraNext = 0;
    api.reg("Get ID Aura", {
        tick: () => {
            const t = now();
            if (t < idAuraNext) return;
            idAuraNext = t + 1.0;
            try {
                const me = localPos();
                const ids: string[] = [];
                const n = api.rigCount();
                for (let i = 0; i < n; i++) {
                    const rig = api.rigAt(i);
                    if (api.playerIsLocal(rig)) continue;
                    if (dist3(posOf(api.getTransform(rig)), me) < 4.0) {
                        const id = rigUserId(rig);
                        if (id) ids.push(id);
                    }
                }
                showIds(ids);
            } catch (e) { /* rig list unavailable */ }
        }
    });
    let idTouchNext = 0;
    api.reg("Get ID On Touch", {
        tick: () => {
            const t = now();
            if (t < idTouchNext) return;
            idTouchNext = t + 0.5;
            try {
                const me = localPos();
                const ids: string[] = [];
                const n = api.rigCount();
                for (let i = 0; i < n; i++) {
                    const rig = api.rigAt(i);
                    if (api.playerIsLocal(rig)) continue;
                    let touched = false;
                    try { touched = !!rig.method("IsBeingTouched").invoke(); }
                    catch (e1) { touched = dist3(posOf(api.getTransform(rig)), me) < 1.2; }
                    if (touched) {
                        const id = rigUserId(rig);
                        if (id) ids.push(id);
                    }
                }
                showIds(ids);
            } catch (e) { /* rig list unavailable */ }
        }
    });

    // -----------------------------------------------------------------------
    // Copy Identity Gun (Fun.CopyIdentityGun): copies the name and color of the player under the gun.
    // -----------------------------------------------------------------------
    let stealIdentityNext = 0;
    api.reg("Copy Identity Gun", {
        tick: () => {
            const inp = api.inputs();
            if (!inp.rightGrab) return;
            const gun = api.renderGun();
            if (!inp.rightTrigger || gun.ray == null || now() <= stealIdentityNext) return;
            let target: any = null;
            try { target = api.getComponentInParent(gun.ray.method("get_collider").invoke(), api.VRRig); } catch (e) { return; }
            if (target == null || target.handle == null || target.handle.isNull() || api.playerIsLocal(target)) return;
            stealIdentityNext = now() + 0.5;
            let nick = "";
            try { nick = api.ilStr(target.method("get_Creator").invoke().method("get_NickName").invoke()); } catch (e) { nick = ""; }
            if (!nick) { try { nick = api.ilStr(target.field("playerName").value); } catch (e) { nick = ""; } }
            if (nick) changeName(nick);
            try {
                const c = target.field("playerColor").value;
                changeColor(c.field("r").value, c.field("g").value, c.field("b").value);
            } catch (e) { /* no player color */ }
            api.sendNotification(`<color=grey>[</color><color=green>SUCCESS</color><color=grey>]</color> Copied identity${nick ? " of " + nick : ""}.`, true, 4);
        }
    });

    // -----------------------------------------------------------------------
    // Change Accessories (Fun.ChangeAccessories): presses the TreeRoom wardrobe buttons.
    // -----------------------------------------------------------------------
    const WARDROBE_PATH = "Environment Objects/LocalObjects_Prefab/TreeRoom/TreeRoomInteractables/UI/Wardrobe/";
    let accessoryHat = 0;
    let lastHitL = false, lastHitR = false, lastHitLP = false, lastHitRP = false;
    function wardrobeItem(idx: number): void {
        const suffix = idx <= 0 ? "" : idx === 1 ? " (1)" : " (2)";
        try {
            const go = api.getObject(WARDROBE_PATH + "WardrobeItemButton" + suffix);
            if (go == null || go.handle == null || go.handle.isNull()) return;
            const cls = api.classOrNull("GorillaPressableButton");
            if (cls == null) return;
            const comp = api.getComponent(go, cls);
            if (comp != null) api.cm(comp, "ButtonActivationWithHand", 1).invoke(false);
        } catch (e) { api.logError("fun_b wardrobe item", e); }
    }
    function wardrobeFunc(left: boolean): void {
        try {
            const go = api.getObject(WARDROBE_PATH + (left ? "WardrobeLeftButton" : "WardrobeRightItem"));
            if (go == null || go.handle == null || go.handle.isNull()) return;
            const cls = api.classOrNull("WardrobeFunctionButton");
            if (cls == null) return;
            const comp = api.getComponent(go, cls);
            if (comp != null) api.cm(comp, "ButtonActivation", 0).invoke();
        } catch (e) { api.logError("fun_b wardrobe function", e); }
    }
    api.reg("Change Accessories", {
        tick: () => {
            const inp = api.inputs();
            if (inp.leftGrab && !lastHitL) {
                accessoryHat--;
                if (accessoryHat < 1) accessoryHat = 3;
                wardrobeItem(accessoryHat - 1);
            }
            lastHitL = inp.leftGrab;
            if (inp.rightGrab && !lastHitR) {
                accessoryHat++;
                if (accessoryHat > 3) accessoryHat = 1;
                wardrobeItem(accessoryHat - 1);
            }
            lastHitR = inp.rightGrab;
            if (inp.leftPrimary && !lastHitLP) {
                wardrobeFunc(true);
                wardrobeItem(accessoryHat >= 1 ? accessoryHat - 1 : 0);
            }
            lastHitLP = inp.leftPrimary;
            if (inp.rightPrimary && !lastHitRP) {
                wardrobeFunc(false);
                wardrobeItem(accessoryHat >= 1 ? accessoryHat - 1 : 0);
            }
            lastHitRP = inp.rightPrimary;
        }
    });

    // -----------------------------------------------------------------------
    // Unlimited Shiny Rocks: sets the local cosmetic currency and puts the old value back.
    // -----------------------------------------------------------------------
    let savedCurrency: number | null = null;
    function cosmeticsInstance(): any {
        try {
            const cc = api.classOrNull("CosmeticsController");
            if (cc == null) return null;
            const inst = cc.field("instance").value;
            if (inst == null || inst.handle == null || inst.handle.isNull()) return null;
            return inst;
        } catch (e) {
            return null;
        }
    }
    api.reg("Unlimited Shiny Rocks", {
        enable: () => {
            try {
                const inst = cosmeticsInstance();
                if (inst == null) return;
                const bal = inst.field("currencyBalance");
                savedCurrency = bal.value;
                bal.value = 2147483647;
            } catch (e) { api.logError("fun_b shiny rocks", e); }
        },
        disable: () => {
            if (savedCurrency == null) return;
            try {
                const inst = cosmeticsInstance();
                if (inst != null) inst.field("currencyBalance").value = savedCurrency;
            } catch (e) { /* restore failed */ }
            savedCurrency = null;
        }
    });

    // -----------------------------------------------------------------------
    // Bug / Bat / Firefly holdable objects (Seralyth Fun.cs Object* mods).
    // The objects are found by their scene names and moved on the local transform level: the game
    // may snap network-owned objects back, but the move itself is real.
    // -----------------------------------------------------------------------
    const HOLDABLES = ["Floating Bug Holdable", "Cave Bat Holdable", "Firefly"];
    const found: Record<string, any[]> = {};
    for (const nm of HOLDABLES) found[nm] = [];
    let scanAt = -10;

    function refreshScan(): void {
        const t = now();
        if (t - scanAt < 1) return;
        scanAt = t;
        for (const nm of HOLDABLES) found[nm] = [];
        // GameObject.Find by name is much cheaper than scanning every GameObject in the scene
        // (the full scan every 0.5 s could hitch the game). Duplicate objects get a " (n)" suffix.
        for (const want of HOLDABLES) {
            for (const suffix of ["", " (1)", " (2)"]) {
                try {
                    const go = api.getObject(want + suffix);
                    if (go != null && go.handle != null && !go.handle.isNull()) found[want].push(api.getTransform(go));
                } catch (e) {
                    /* name lookup can fail while a scene loads */
                }
            }
        }
    }
    function objects(name: string): any[] {
        refreshScan();
        return found[name] || [];
    }
    function moveObj(tf: any, x: number, y: number, z: number): void {
        try { api.cm(tf, "set_position", 1).invoke([x, y, z]); } catch (e) { /* transform */ }
    }
    function snapshot(tfs: any[]): number[][] {
        const out: number[][] = [];
        for (const tf of tfs) {
            try { out.push(posOf(tf)); } catch (e) { out.push([0, 0, 0]); }
        }
        return out;
    }

    // Holster Bug / Bat / Firefly: pins the object to the left arm, chest or right arm.
    function regHolster(text: string, name: string, where: string): void {
        api.reg(text, {
            tick: () => {
                const tfs = objects(name);
                if (tfs.length === 0) return;
                let p: number[];
                try {
                    const anchor = where === "left" ? api.leftHandTransform : where === "right" ? api.rightHandTransform : api.getTransform(api.bodyCollider);
                    p = posOf(anchor);
                } catch (e) { return; }
                for (const tf of tfs) moveObj(tf, p[0], p[1] + 0.05, p[2]);
            }
        });
    }
    regHolster("Holster Bug", "Floating Bug Holdable", "left");
    regHolster("Holster Bat", "Cave Bat Holdable", "chest");
    regHolster("Holster Firefly", "Firefly", "right");

    // Freeze Bug / Bat / Firefly: holds the object at the position it had when enabled.
    function regFreeze(text: string, name: string): void {
        let base: number[][] | null = null;
        api.reg(text, {
            tick: () => {
                const tfs = objects(name);
                if (tfs.length === 0) return;
                if (base == null || base.length !== tfs.length) base = snapshot(tfs);
                for (let i = 0; i < tfs.length; i++) moveObj(tfs[i], base[i][0], base[i][1], base[i][2]);
            },
            disable: () => { base = null; }
        });
    }
    regFreeze("Freeze Bug", "Floating Bug Holdable");
    regFreeze("Freeze Bat", "Cave Bat Holdable");
    regFreeze("Freeze Firefly", "Firefly");

    // X Gun: moves the object to where the gun points (while holding grip and trigger) or to the gun point.
    function regObjGun(text: string, name: string): void {
        api.reg(text, {
            tick: () => {
                const tfs = objects(name);
                if (tfs.length === 0) return;
                const inp = api.inputs();
                if (!inp.rightGrab) return;
                const gun = api.renderGun();
                if (gun.ray == null) return;
                if (!inp.rightTrigger) return;
                let pt: any;
                try { pt = api.cm(gun.ray, "get_point", 0).invoke(); } catch (e) { return; }
                const x = pt.field("x").value, y = pt.field("y").value + 0.5, z = pt.field("z").value;
                for (const tf of tfs) moveObj(tf, x, y, z);
            }
        });
    }
    regObjGun("Bug Gun", "Floating Bug Holdable");
    regObjGun("Bat Gun", "Cave Bat Holdable");
    regObjGun("Firefly Gun", "Firefly");

    // Grab Bug / Bat / Firefly [G]: holds the object at the right hand while grip is held.
    function regGrab(key: string, name: string): void {
        api.reg(key, {
            tick: () => {
                const inp = api.inputs();
                if (!inp.rightGrab) return;
                const tfs = objects(name);
                if (tfs.length === 0) return;
                let p: number[];
                try { p = posOf(api.rightHandTransform); } catch (e) { return; }
                for (const tf of tfs) moveObj(tf, p[0], p[1] + 0.05, p[2]);
            }
        });
    }
    regGrab('λ:() => Fun.ObjectToHand("Floating Bug Holdable")', "Floating Bug Holdable");
    regGrab('λ:() => Fun.ObjectToHand("Cave Bat Holdable")', "Cave Bat Holdable");
    regGrab('λ:() => Fun.ObjectToHand("Firefly")', "Firefly");

    // Spaz Bug / Bat / Firefly: shakes the object around the position it had when enabled.
    function regSpaz(text: string, name: string): void {
        let base: number[][] | null = null;
        api.reg(text, {
            tick: () => {
                const tfs = objects(name);
                if (tfs.length === 0) return;
                if (base == null || base.length !== tfs.length) base = snapshot(tfs);
                for (let i = 0; i < tfs.length; i++) {
                    moveObj(
                        tfs[i],
                        base[i][0] + (Math.random() - 0.5) * 0.5,
                        base[i][1] + (Math.random() - 0.5) * 0.5,
                        base[i][2] + (Math.random() - 0.5) * 0.5
                    );
                }
            },
            disable: () => { base = null; }
        });
    }
    regSpaz("Spaz Bug", "Floating Bug Holdable");
    regSpaz("Spaz Bat", "Cave Bat Holdable");
    regSpaz("Spaz Firefly", "Firefly");

    // Orbit Bug / Bat / Firefly: circles the object around the local player.
    function regOrbit(text: string, name: string, speed: number): void {
        api.reg(text, {
            tick: () => {
                const tfs = objects(name);
                if (tfs.length === 0) return;
                const me = localPos();
                const t = now();
                for (let i = 0; i < tfs.length; i++) {
                    const angle = t * speed + i * 2.1;
                    moveObj(tfs[i], me[0] + Math.cos(angle) * 1.6, me[1] + 0.5 + Math.sin(t * 1.5 + i) * 0.3, me[2] + Math.sin(angle) * 1.6);
                }
            }
        });
    }
    regOrbit("Orbit Bug", "Floating Bug Holdable", 2.0);
    regOrbit("Orbit Bat", "Cave Bat Holdable", 2.4);
    regOrbit("Orbit Firefly", "Firefly", 1.2);

    // X Aura: keeps the object floating in a ring around the local player.
    function regAura(text: string, name: string): void {
        api.reg(text, {
            tick: () => {
                const tfs = objects(name);
                if (tfs.length === 0) return;
                const me = localPos();
                const t = now();
                const n = tfs.length;
                for (let i = 0; i < n; i++) {
                    const angle = t * 2.0 + (i * Math.PI * 2) / n;
                    moveObj(tfs[i], me[0] + Math.cos(angle) * 1.0, me[1] + 0.4 + Math.sin(t * 3 + i) * 0.15, me[2] + Math.sin(angle) * 1.0);
                }
            }
        });
    }
    regAura("Bug Aura", "Floating Bug Holdable");
    regAura("Bat Aura", "Cave Bat Holdable");
    regAura("Firefly Aura", "Firefly");

    // Bug Vibrate Gun: shakes the object around the gun hit point while holding grip and trigger.
    api.reg("Bug Vibrate Gun", {
        tick: () => {
            const tfs = objects("Floating Bug Holdable");
            if (tfs.length === 0) return;
            const inp = api.inputs();
            if (!inp.rightGrab) return;
            const gun = api.renderGun();
            if (gun.ray == null || !inp.rightTrigger) return;
            let pt: any;
            try { pt = api.cm(gun.ray, "get_point", 0).invoke(); } catch (e) { return; }
            const x = pt.field("x").value, y = pt.field("y").value + 0.5, z = pt.field("z").value;
            for (const tf of tfs) {
                moveObj(tf, x + (Math.random() - 0.5) * 0.2, y + (Math.random() - 0.5) * 0.2, z + (Math.random() - 0.5) * 0.2);
            }
        }
    });

    // Bug Vibrate All: keeps the object vibrating around the position it had when enabled.
    let vibrateBase: number[][] | null = null;
    api.reg("Bug Vibrate All", {
        tick: () => {
            const tfs = objects("Floating Bug Holdable");
            if (tfs.length === 0) return;
            if (vibrateBase == null || vibrateBase.length !== tfs.length) vibrateBase = snapshot(tfs);
            for (let i = 0; i < tfs.length; i++) {
                moveObj(
                    tfs[i],
                    vibrateBase[i][0] + (Math.random() - 0.5) * 0.16,
                    vibrateBase[i][1] + (Math.random() - 0.5) * 0.16,
                    vibrateBase[i][2] + (Math.random() - 0.5) * 0.16
                );
            }
        },
        disable: () => { vibrateBase = null; }
    });
}
