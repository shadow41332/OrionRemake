// Extension module: Visual Mods leftovers + Visual Settings (Quest port).
//
// Implemented with real Quest-side drawing:
//   - world-space TextMeshPro labels over every other player: Name Tags, Velocity / FPS / ID /
//     Platform / Turn / Cosmetic / Lag / Compact / Tagged Name Tags, Casual/Infection/Hunt/Automatic
//     Distance ESP
//   - Bone ESP (pooled LineRenderers between the rig bones), Chams (flat-color rig body material)
//   - Critter ESP / Creature ESP (pooled spheres on critters and ThrowableBug objects)
//   - Jump Predictions (ballistic path line from the player's velocity and gravity)
//   - hand labels: Velocity Label, Nearby Label, Last Label, Time Label
//   - the information HUD drawn beside the menu board: FPS / Ping / Time / Playtime / Room
//     Information / Networking / Velocity / Nearby Overlays, Info Overlay Gun, Debug HUD and Info Watch
//   - Visual Settings: Nametag Chams (bold label), Anchor Name Tags, Show Self Nametag, Hidden Labels
//
// Still unregistered on purpose: k-ID / Subscriber / Creation Date / Ping / Mod / Verified /
// Minecraft / Casting name tags (need Seralyth account data or patch-only trackers), Core / Enemy /
// Resource ESP (GhostReactor manager chain is not exposed), Gamesense Ring (needs the hand-tap hook),
// Hitbox Predictions & Paintbrawl Trajectories (need the paintbrawl launch patch), Audio Visualizer
// (speaker loudness component not exposed), Show Server Position / Show Scheduled Objects /
// Visualize Network Triggers / Wind Barriers / Map Triggers (need serialization / network patches),
// Extra Room Info / Clipboard Overlays (room CustomProps / clipboard are PC-only here),
// Better Rig Lerping (needs the player serialize patch), Special Cosmetic Indicators, Voice ESP,
// Grabbable / Platform Indicators, Platform ESP and Show Cosmetics (need cosmetic / platform systems).
import { ExtApi } from "./api";

export function install(api: ExtApi): void {
    // -----------------------------------------------------------------------
    // Small helpers
    // -----------------------------------------------------------------------
    function log(where: string, e: any): void {
        try {
            api.logError("visuals2:" + where, e);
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
    function S(s: string): any {
        return api.Il2Cpp.string(s);
    }
    function arrLen(a: any): number {
        if (a == null) return 0;
        try {
            if (typeof a.length === "number") return a.length;
            return a.method("get_Length").invoke();
        } catch (e) {
            return 0;
        }
    }
    function arrGet(a: any, i: number): any {
        try {
            if (typeof a.get === "function") return a.get(i);
            return a.method("get_Item").invoke(i);
        } catch (e) {
            return null;
        }
    }
    function toArr(c: any, alpha: number): number[] {
        if (Array.isArray(c)) return [c[0], c[1], c[2], alpha];
        try {
            return [c.field("r").value, c.field("g").value, c.field("b").value, alpha];
        } catch (e) {
            try {
                return [c.method("get_r").invoke(), c.method("get_g").invoke(), c.method("get_b").invoke(), alpha];
            } catch (e2) {
                return [1, 1, 1, alpha];
            }
        }
    }
    function handleOf(o: any): string {
        try {
            return o != null && o.handle != null ? String(o.handle) : "";
        } catch (e) {
            return "";
        }
    }
    function vec(x: number, y: number, z: number): any {
        try {
            return api.Vector3.new(x, y, z);
        } catch (e) {
            return [x, y, z];
        }
    }
    function now(): number {
        try {
            return api.getTime();
        } catch (e) {
            return 0;
        }
    }
    function mag(v: any): number {
        try {
            return Number(api.cm(v, "get_magnitude").invoke()) || 0;
        } catch (e) {
            try {
                const x = v.field("x").value;
                const y = v.field("y").value;
                const z = v.field("z").value;
                return Math.sqrt(x * x + y * y + z * z);
            } catch (e2) {
                return 0;
            }
        }
    }
    function killCollider(go: any): void {
        try {
            const col = api.getComponent(go, api.Collider);
            if (!isNull(col)) {
                try {
                    api.cm(col, "set_enabled").invoke(false);
                } catch (e) {}
                api.Destroy(col);
            }
        } catch (e) {
            /* collider cleanup is best effort */
        }
    }
    const lastRun: { [k: string]: number } = {};
    function due(key: string, interval: number): boolean {
        const t = now();
        const l = lastRun[key];
        if (l !== undefined && t - l < interval && t >= l) return false;
        lastRun[key] = t;
        return true;
    }

    // -----------------------------------------------------------------------
    // Camera / view position + label helpers
    // -----------------------------------------------------------------------
    let camTf: any = null;
    function camPos(): any {
        try {
            if (isNull(camTf)) {
                const go = api.getObject("Player Objects/Player VR Controller/GorillaPlayer/TurnParent/Main Camera");
                if (!isNull(go)) camTf = api.getTransform(go);
            }
            if (!isNull(camTf)) return api.getPos(camTf);
        } catch (e) {}
        try {
            return api.getPos(api.getTransform(api.headCollider));
        } catch (e2) {
            return api.zeroVector;
        }
    }
    function faceView(tr: any, pos: any): void {
        try {
            const cp = camPos();
            const dir = api.vSub(cp, pos);
            const d = api.vDist(cp, pos);
            if (!(d > 0.0001)) return;
            let rot = api.Quaternion.method("LookRotation", 1).invoke(api.vDiv(dir, d));
            rot = api.qMul(rot, api.qEuler(0, 180, 0));
            api.cm(tr, "set_rotation").invoke(rot);
        } catch (e) {
            log("faceView", e);
        }
    }
    let hiddenLabels = false;
    function layerLabel(l: any): void {
        try {
            l.go.method("set_layer").invoke(hiddenLabels ? 19 : 0);
        } catch (e) {}
    }
    function newText(size: number, align: number): any {
        let go: any = null;
        try {
            go = api.GameObject.method("CreatePrimitive").invoke(3);
        } catch (e) {
            log("newText", e);
            return null;
        }
        try {
            killCollider(go);
            const r = api.getComponent(go, api.Renderer);
            if (!isNull(r)) r.method("set_enabled").invoke(false);
        } catch (e2) {}
        try {
            go.method("set_layer").invoke(hiddenLabels ? 19 : 0);
        } catch (e3) {}
        const tmp = api.addComponent(go, api.TextMeshPro);
        try {
            api.cm(tmp, "set_fontSize", 1).invoke(size);
        } catch (e4) {}
        try {
            api.cm(tmp, "set_alignment", 1).invoke(align);
        } catch (e5) {}
        try {
            api.cm(tmp, "set_richText", 1).invoke(true);
        } catch (e6) {}
        return { go: go, tmp: tmp, text: "" };
    }
    function placeLabel(l: any, pos: any, scale: number, color: number[], text: string): void {
        try {
            if (l.text !== text) {
                api.cm(l.tmp, "set_text", 1).invoke(S(text));
                l.text = text;
            }
            api.cm(l.tmp, "set_color", 1).invoke(color);
            const tr = api.getTransform(l.go);
            tr.method("set_position").invoke(pos);
            tr.method("set_localScale").invoke([scale, scale, scale]);
            faceView(tr, pos);
        } catch (e) {
            log("placeLabel", e);
        }
    }
    function destroyLabel(l: any): void {
        try {
            api.Destroy(l.go);
        } catch (e) {}
    }

    // -----------------------------------------------------------------------
    // Rig info helpers
    // -----------------------------------------------------------------------
    let anchorNameTag = false;
    let selfNameTag = false;
    let nameTagBold = false;
    function rigScale(rig: any): number {
        try {
            const s = Number(rig.field("scaleFactor").value);
            return s > 0 ? s : 1;
        } catch (e) {
            return 1;
        }
    }
    function rigColor(rig: any): number[] {
        try {
            return toArr(rig.field("playerColor").value, 1);
        } catch (e) {
            return [1, 1, 1, 1];
        }
    }
    function creatorOf(rig: any): any {
        try {
            const c = api.cm(rig, "get_Creator", 1).invoke();
            if (!isNull(c)) return c;
        } catch (e) {}
        try {
            return rig.field("Creator").value;
        } catch (e2) {
            return null;
        }
    }
    function nickOf(rig: any): string {
        try {
            const c = creatorOf(rig);
            if (c != null) {
                const n = api.ilStr(api.cm(c, "get_NickName", 1).invoke());
                if (n) return n;
            }
        } catch (e) {}
        try {
            const n2 = api.ilStr(rig.field("playerName").value);
            if (n2) return n2;
        } catch (e2) {}
        return "";
    }
    function userIdOf(rig: any): string {
        try {
            const c = creatorOf(rig);
            if (c != null) return api.ilStr(api.cm(c, "get_UserId", 1).invoke());
        } catch (e) {}
        return "";
    }
    function headMeshOf(rig: any): any {
        try {
            const hm = rig.field("headMesh").value;
            if (!isNull(hm)) return hm;
        } catch (e) {}
        return null;
    }
    function cleanName(s: string): string {
        return String(s || "")
            .replace(/<[^>]*>/g, "")
            .replace(/\s+/g, " ")
            .trim()
            .slice(0, 28);
    }
    function anchorTf(rig: any): any {
        if (!anchorNameTag) {
            const hm = headMeshOf(rig);
            if (hm != null) return hm;
        }
        return api.getTransform(rig);
    }
    function labelPos(rig: any): any {
        try {
            const anchor = anchorTf(rig);
            const s = rigScale(rig);
            const base = api.getPos(anchor);
            const up = api.cm(anchor, "get_up").invoke();
            return api.vAdd(base, api.vMul(up, (anchorNameTag ? 2.0 : 0.35) * s));
        } catch (e) {
            return api.getPos(api.getTransform(rig));
        }
    }
    function fpsOf(rig: any): number {
        try {
            return Math.round(Number(rig.field("fps").value));
        } catch (e) {}
        try {
            return Math.round(Number(api.cm(rig, "get_fps", 1).invoke()));
        } catch (e2) {}
        return -1;
    }
    const velCache: { [k: string]: { pos: any; v: number } } = {};
    function velocityOf(rig: any, key: string): number {
        try {
            const p = api.getPos(api.getTransform(rig));
            const c = velCache[key];
            let v = 0;
            if (c != null) {
                const dt = Math.max(0.001, Number(api.getDeltaTime()) || 0.016);
                v = api.vDist(p, c.pos) / dt;
            }
            velCache[key] = { pos: p, v: v };
            return v;
        } catch (e) {
            return 0;
        }
    }
    function platformOf(rig: any): string {
        try {
            let pcTier = 0;
            let questTier = 0;
            try {
                pcTier = Number(rig.field("currentRankedSubTierPC").value) || 0;
            } catch (e1) {}
            try {
                questTier = Number(rig.field("currentRankedSubTierQuest").value) || 0;
            } catch (e2) {}
            if (pcTier > 0 && pcTier >= questTier) return "PC";
            if (questTier > 0) return "Standalone";
            try {
                const owned = rig.field("_playerOwnedCosmetics").value;
                const n = arrLen(owned);
                for (let i = 0; i < n; i++) {
                    const s = api.ilStr(arrGet(owned, i)) || "";
                    if (s.indexOf("S. FIRST LOGIN") >= 0) return "Steam";
                    if (s.indexOf("FIRST LOGIN") >= 0) return "PC";
                }
            } catch (e3) {}
        } catch (e) {}
        return "Standalone";
    }
    function truePingOf(rig: any): number {
        try {
            const list = rig.field("velocityHistoryList").value;
            const h = arrGet(list, 0);
            const t = Number(h.field("time").value) || 0;
            const pn = Number(api.PhotonNetwork.method("get_Time", 0).invoke()) || 0;
            const ms = Math.round(Math.abs((t - pn) * 1000));
            return ms > 0 ? ms : 0;
        } catch (e) {
            return 0;
        }
    }

    // Infection / tag state (same source as ext/safety_important.ts).
    let gmClass: any = null;
    let gmTried = false;
    function gameManager(): any {
        try {
            if (!gmTried) {
                gmTried = true;
                for (const n of ["GorillaGameModes.GorillaGameManager", "GorillaGameManager"]) {
                    const c = api.classOrNull(n);
                    if (c) {
                        gmClass = c;
                        break;
                    }
                }
            }
            if (gmClass == null) return null;
            try {
                return api.fieldOf(gmClass, "instance").value;
            } catch (e) {
                return gmClass.method("get_instance").invoke();
            }
        } catch (e) {
            return null;
        }
    }
    function infectedPlayers(): any[] {
        const out: any[] = [];
        const mgr = gameManager();
        if (mgr == null) return out;
        try {
            let currentlyTag = false;
            try {
                currentlyTag = !!api.fieldOf(mgr, "isCurrentlyTag").value;
            } catch (e) {
                currentlyTag = false;
            }
            if (currentlyTag) {
                const it = api.fieldOf(mgr, "currentIt").value;
                if (it != null) out.push(it);
            } else {
                const list = api.fieldOf(mgr, "currentInfected").value;
                if (list != null) {
                    const n = list.method("get_Count").invoke();
                    for (let i = 0; i < n; i++) {
                        const p = list.method("get_Item").invoke(i);
                        if (p != null) out.push(p);
                    }
                }
            }
        } catch (e) {}
        return out;
    }
    function localPlayer(): any {
        try {
            return api.cm(api.NetworkSystem, "get_LocalPlayer", 1).invoke();
        } catch (e) {
            return null;
        }
    }
    function inRoom(): boolean {
        try {
            return !!api.cm(api.NetworkSystem, "get_InRoom", 1).invoke();
        } catch (e) {
            return false;
        }
    }
    function rigTagged(rig: any): boolean {
        try {
            const h = handleOf(creatorOf(rig));
            if (!h) return false;
            const inf = infectedPlayers();
            for (const p of inf) if (handleOf(p) === h) return true;
        } catch (e) {}
        return false;
    }
    function localTagged(): boolean {
        const h = handleOf(localPlayer());
        if (!h) return false;
        const inf = infectedPlayers();
        for (const p of inf) if (handleOf(p) === h) return true;
        return false;
    }
    function playerCount(): number {
        try {
            return arrLen(api.PhotonNetwork.method("get_PlayerList", 0).invoke());
        } catch (e) {
            return 0;
        }
    }

    // -----------------------------------------------------------------------
    // Name tag / distance ESP label families
    // -----------------------------------------------------------------------
    const fams: { [id: string]: Map<string, any> } = {};
    function famOf(id: string): Map<string, any> {
        let f = fams[id];
        if (f == null) {
            f = new Map<string, any>();
            fams[id] = f;
        }
        return f;
    }
    function famClear(id: string): void {
        const f = fams[id];
        if (f == null) return;
        f.forEach((l: any) => destroyLabel(l));
        f.clear();
    }
    function famTick(id: string, build: (rig: any, key: string) => any): void {
        try {
            const f = famOf(id);
            const count = api.rigCount();
            const seen: { [k: string]: boolean } = {};
            for (let i = 0; i < count; i++) {
                const rig = api.rigAt(i);
                if (isNull(rig)) continue;
                let local = false;
                try {
                    local = !!api.playerIsLocal(rig);
                } catch (e) {
                    local = false;
                }
                if (local && !selfNameTag) continue;
                const key = handleOf(rig);
                if (!key) continue;
                let res: any = null;
                try {
                    res = build(rig, key);
                } catch (e) {
                    res = null;
                }
                if (res == null || !res.text) continue;
                seen[key] = true;
                let l = f.get(key);
                if (l == null) {
                    l = newText(4.8, 514);
                    if (l == null) continue;
                    layerLabel(l);
                    f.set(key, l);
                }
                let color = res.color || rigColor(rig);
                if (nameTagBold) color = [color[0], color[1], color[2], 1];
                placeLabel(l, labelPos(rig), 0.25 * rigScale(rig), color, res.text);
            }
            f.forEach((l: any, key: string) => {
                if (!seen[key]) {
                    destroyLabel(l);
                    f.delete(key);
                }
            });
        } catch (e) {
            log("family " + id, e);
        }
    }
    function regFamily(k: string, off: string | null, id: string, build: (rig: any, key: string) => any): void {
        api.reg(k, { tick: () => famTick(id, build), disable: () => famClear(id) });
        if (off) api.reg(off, { disable: () => famClear(id) });
    }

    const tagName = (rig: any): any => ({ text: cleanName(nickOf(rig)) || "Player" });
    const tagVel = (rig: any, key: string): any => ({ text: velocityOf(rig, key).toFixed(1) + "m/s" });
    const tagFps = (rig: any): any => {
        const f = fpsOf(rig);
        return f >= 0 ? { text: f + " FPS" } : null;
    };
    const tagId = (rig: any): any => {
        const id = userIdOf(rig);
        return id ? { text: id } : null;
    };
    const tagPlatform = (rig: any): any => ({ text: platformOf(rig) });
    const tagTurn = (rig: any): any => {
        try {
            let tt = String(api.ilStr(rig.field("turnType").value) || "");
            let tf = 0;
            try {
                tf = Number(rig.field("turnFactor").value) || 0;
            } catch (e1) {}
            if (!tt || tt.toUpperCase() === "NONE") return { text: "None" };
            const title = tt.charAt(0).toUpperCase() + tt.slice(1).toLowerCase();
            return { text: title + " " + tf };
        } catch (e) {
            return null;
        }
    };
    const tagCosmetic = (rig: any): any => {
        try {
            const arr = rig.field("cosmetics").value;
            const n = arrLen(arr);
            let c = 0;
            for (let i = 0; i < n; i++) {
                const o = arrGet(arr, i);
                if (o != null && o.method("get_activeSelf").invoke()) c++;
            }
            return c > 0 ? { text: c + " Cosmetics" } : null;
        } catch (e) {
            return null;
        }
    };
    const tagLag = (rig: any): any => (truePingOf(rig) > 500 ? { text: "Lagging", color: [1, 0.3, 0.3, 1] } : null);
    const tagCompact = (rig: any): any => {
        const n = cleanName(nickOf(rig)) || "Player";
        const id = userIdOf(rig);
        return { text: id ? n + "\n" + id : n };
    };
    const tagTagged = (rig: any): any => (rigTagged(rig) ? { text: "Tagged", color: [1, 0.5, 0, 1] } : null);
    const tagDist = (rig: any): any => {
        try {
            const hm = headMeshOf(rig) || api.getTransform(rig);
            const d = api.vDist(camPos(), api.getPos(hm));
            return { text: d.toFixed(1) + "m" };
        } catch (e) {
            return null;
        }
    };

    // -----------------------------------------------------------------------
    // Pooled LineRenderers (Bone ESP + Jump Predictions)
    // -----------------------------------------------------------------------
    const pools: { [k: string]: any[] } = {};
    function poolOf(k: string): any[] {
        let p = pools[k];
        if (p == null) {
            p = [];
            pools[k] = p;
        }
        return p;
    }
    function newLine(): any {
        const go = api.createObject(api.zeroVector, api.identityQuaternion, api.oneVector, 0, [0, 0, 0, 0]);
        killCollider(go);
        const line = api.addComponent(go, api.LineRenderer);
        try {
            line.method("get_material").invoke().method("set_shader", 1).invoke(api.TextShader);
            api.cm(line, "set_useWorldSpace").invoke(true);
            api.cm(line, "set_positionCount").invoke(2);
            api.cm(line, "set_startWidth").invoke(0.02);
            api.cm(line, "set_endWidth").invoke(0.02);
        } catch (e) {
            log("newLine", e);
        }
        return line;
    }
    function drawSeg(pool: any[], used: number, a: any, b: any, color: number[]): number {
        try {
            let line = pool[used];
            if (line == null) {
                line = newLine();
                pool.push(line);
            }
            try {
                const go = line.method("get_gameObject").invoke();
                if (!go.method("get_activeSelf").invoke()) go.method("SetActive").invoke(true);
            } catch (e0) {}
            api.cm(line, "set_startColor", 1).invoke(color);
            api.cm(line, "set_endColor", 1).invoke(color);
            api.cm(line, "set_positionCount", 1).invoke(2);
            api.cm(line, "SetPosition", 2).invoke(0, a);
            api.cm(line, "SetPosition", 2).invoke(1, b);
            return used + 1;
        } catch (e) {
            log("drawSeg", e);
            return used;
        }
    }
    function poolEnd(pool: any[], used: number): void {
        for (let i = used; i < pool.length; i++) {
            try {
                const go = pool[i].method("get_gameObject").invoke();
                if (go.method("get_activeSelf").invoke()) go.method("SetActive").invoke(false);
            } catch (e) {}
        }
    }
    function poolHide(pool: any[]): void {
        for (const line of pool) {
            try {
                const go = line.method("get_gameObject").invoke();
                if (go.method("get_activeSelf").invoke()) go.method("SetActive").invoke(false);
            } catch (e) {}
        }
    }

    const BONE_PAIRS = [
        4, 3, 5, 4, 19, 18, 20, 19, 3, 18, 21, 20, 22, 21, 25, 21, 29, 21,
        31, 29, 27, 25, 24, 22, 6, 5, 7, 6, 10, 6, 14, 6, 16, 14, 12, 10, 9, 7
    ];
    function boneTick(): void {
        if (!due("bone", 0.035)) return;
        const pool = poolOf("bone");
        let used = 0;
        try {
            const count = api.rigCount();
            for (let i = 0; i < count; i++) {
                const rig = api.rigAt(i);
                if (isNull(rig) || api.playerIsLocal(rig)) continue;
                let bones: any = null;
                try {
                    const skin = rig.field("mainSkin").value;
                    if (isNull(skin)) continue;
                    bones = skin.method("get_bones").invoke();
                } catch (e) {
                    continue;
                }
                const n = arrLen(bones);
                if (n <= 0) continue;
                const color = rigColor(rig);
                for (let k = 0; k + 1 < BONE_PAIRS.length; k += 2) {
                    const a = BONE_PAIRS[k];
                    const b = BONE_PAIRS[k + 1];
                    if (a >= n || b >= n) continue;
                    const ta = arrGet(bones, a);
                    const tb = arrGet(bones, b);
                    if (isNull(ta) || isNull(tb)) continue;
                    used = drawSeg(pool, used, api.getPos(ta), api.getPos(tb), color);
                }
            }
        } catch (e) {
            log("boneTick", e);
        }
        poolEnd(pool, used);
    }
    function boneClear(): void {
        poolHide(poolOf("bone"));
    }

    const JUMP_COLOR = [0.4627, 0.0235, 0.9882, 1];
    function jumpTick(): void {
        if (!due("jump", 0.05)) return;
        const pool = poolOf("jump");
        let used = 0;
        try {
            let p = api.getPos(api.getTransform(api.bodyCollider));
            let v = api.getVel();
            const dt = 0.05;
            const g = vec(0, -9.81 * dt, 0);
            for (let i = 0; i < 30; i++) {
                const np = api.vAdd(p, api.vMul(v, dt));
                used = drawSeg(pool, used, p, np, JUMP_COLOR);
                p = np;
                v = api.vAdd(v, g);
            }
        } catch (e) {
            log("jumpTick", e);
        }
        poolEnd(pool, used);
    }
    function jumpClear(): void {
        poolHide(poolOf("jump"));
    }

    // -----------------------------------------------------------------------
    // Chams: flat rig body material (restores the shared material on disable)
    // -----------------------------------------------------------------------
    const chams: Map<string, any> = new Map<string, any>();
    function chamsTick(): void {
        if (!due("chams", 0.25)) return;
        try {
            const count = api.rigCount();
            for (let i = 0; i < count; i++) {
                const rig = api.rigAt(i);
                if (isNull(rig) || api.playerIsLocal(rig)) continue;
                const key = handleOf(rig);
                if (!key || chams.has(key)) continue;
                let skin: any = null;
                try {
                    skin = rig.field("mainSkin").value;
                } catch (e) {
                    continue;
                }
                if (isNull(skin)) continue;
                let orig: any = null;
                try {
                    orig = api.cm(skin, "get_sharedMaterial").invoke();
                } catch (e2) {
                    orig = null;
                }
                try {
                    const mat = api.cm(skin, "get_material").invoke();
                    if (isNull(mat)) continue;
                    try {
                        api.cm(mat, "set_shader", 1).invoke(api.UberShader);
                    } catch (e4) {}
                    api.cm(mat, "set_color", 1).invoke(rigColor(rig));
                } catch (e5) {
                    continue;
                }
                chams.set(key, { skin: skin, orig: orig });
            }
        } catch (e) {
            log("chamsTick", e);
        }
    }
    function chamsClear(): void {
        chams.forEach((entry: any) => {
            try {
                if (entry.orig != null && !isNull(entry.orig)) api.cm(entry.skin, "set_sharedMaterial", 1).invoke(entry.orig);
            } catch (e) {}
        });
        chams.clear();
    }

    // -----------------------------------------------------------------------
    // Critter ESP / Creature ESP: pooled solid spheres on game objects
    // -----------------------------------------------------------------------
    const espPools: { [k: string]: any[] } = {};
    function drawSpheres(name: string, color: number[], collect: () => any[]): void {
        if (!due(name, 0.05)) return;
        let pool = espPools[name];
        if (pool == null) {
            pool = [];
            espPools[name] = pool;
        }
        let used = 0;
        try {
            const list = collect();
            for (const tr of list) {
                if (isNull(tr)) continue;
                let go = pool[used];
                if (go == null) {
                    go = api.createObject(api.zeroVector, api.identityQuaternion, [0.5, 0.5, 0.5], 0, color);
                    killCollider(go);
                    pool.push(go);
                }
                go.method("SetActive").invoke(true);
                const t = api.getTransform(go);
                t.method("set_position").invoke(api.getPos(tr));
                t.method("set_rotation").invoke(api.getRot(tr));
                t.method("set_localScale").invoke(api.cm(tr, "get_lossyScale").invoke());
                try {
                    api.getComponent(go, api.Renderer).method("get_material").invoke().method("set_color", 1).invoke(color);
                } catch (e) {}
                used++;
            }
        } catch (e) {
            log(name, e);
        }
        for (let i = used; i < pool.length; i++) {
            try {
                if (pool[i].method("get_activeSelf").invoke()) pool[i].method("SetActive").invoke(false);
            } catch (e2) {}
        }
    }
    function espClear(name: string): void {
        const pool = espPools[name];
        if (pool == null) return;
        for (const go of pool) {
            try {
                if (go.method("get_activeSelf").invoke()) go.method("SetActive").invoke(false);
            } catch (e) {}
        }
    }
    function critterTransforms(): any[] {
        const out: any[] = [];
        try {
            const cls = api.classOrNull("CrittersManager");
            if (cls == null) return out;
            let inst: any = null;
            try {
                inst = api.fieldOf(cls, "instance").value;
            } catch (e) {
                inst = cls.method("get_instance").invoke();
            }
            if (isNull(inst)) return out;
            const list = api.fieldOf(inst, "crittersPawns").value;
            const n = arrLen(list);
            for (let i = 0; i < n; i++) {
                const p = arrGet(list, i);
                if (!isNull(p)) out.push(api.getTransform(p));
            }
        } catch (e) {
            log("critters", e);
        }
        return out;
    }
    function creatureTransforms(): any[] {
        const out: any[] = [];
        try {
            let cls = api.classOrNull("ThrowableBug");
            if (cls == null) cls = api.classOrNull("Critters.ThrowableBug");
            if (cls == null) return out;
            const arr = api.generic(api.Object, "FindObjectsOfType", cls).invoke();
            const n = arrLen(arr);
            for (let i = 0; i < n; i++) {
                const o = arrGet(arr, i);
                if (!isNull(o)) out.push(api.getTransform(o));
            }
        } catch (e) {
            log("creatures", e);
        }
        return out;
    }

    // -----------------------------------------------------------------------
    // Hand labels: Velocity Label, Nearby Label, Last Label, Time Label
    // -----------------------------------------------------------------------
    const handLabels: { [k: string]: any } = {};
    function handLabelTick(key: string, left: boolean, text: string, color: number[]): void {
        try {
            let l = handLabels[key];
            if (l == null) {
                l = newText(4.0, 514);
                if (l == null) return;
                layerLabel(l);
                handLabels[key] = l;
            }
            const ht = left ? api.leftHandTransform : api.rightHandTransform;
            const hp = api.getPos(ht);
            const up = api.cm(ht, "get_up").invoke();
            const ps = Number(api.getPlayerScale()) || 1;
            const pos = api.vAdd(hp, api.vMul(up, 0.25 * ps));
            placeLabel(l, pos, 0.25, color, text);
        } catch (e) {
            log("handLabel " + key, e);
        }
    }
    function handLabelClear(key: string): void {
        const l = handLabels[key];
        if (l != null) {
            destroyLabel(l);
            delete handLabels[key];
        }
    }
    const WHITE = [1, 1, 1, 1];
    const GREEN = [0, 1, 0, 1];

    function velocityLabelTick(): void {
        try {
            const v = mag(api.getVel());
            let maxSpeed = 7.5;
            try {
                maxSpeed = Number(api.GTPlayer.field("maxJumpSpeed").value) || 7.5;
            } catch (e) {}
            handLabelTick("Velocity", false, v.toFixed(1) + "m/s", v >= maxSpeed ? GREEN : WHITE);
        } catch (e) {
            log("velocityLabel", e);
        }
    }
    function nearestOpponent(): number {
        let closest = Infinity;
        try {
            const localTag = localTagged();
            const hp = api.getPos(api.getTransform(api.headCollider));
            const n = api.rigCount();
            for (let i = 0; i < n; i++) {
                const rig = api.rigAt(i);
                if (isNull(rig) || api.playerIsLocal(rig)) continue;
                if (rigTagged(rig) === localTag) continue;
                const hm = headMeshOf(rig) || api.getTransform(rig);
                const d = api.vDist(hp, api.getPos(hm));
                if (d < closest) closest = d;
            }
        } catch (e) {}
        return closest;
    }
    function nearbyLabelTick(): void {
        try {
            if (localTagged()) return;
            const closest = nearestOpponent();
            if (!isFinite(closest)) return;
            let color = GREEN;
            if (closest < 10) color = [1, 0, 0, 1];
            else if (closest < 20) color = [1, 0.3529, 0, 1];
            else if (closest < 30) color = [1, 1, 0, 1];
            handLabelTick("NearbyTagger", true, closest.toFixed(1) + "m", color);
        } catch (e) {
            log("nearbyLabel", e);
        }
    }
    function lastLabelTick(): void {
        try {
            if (!inRoom()) return;
            const infCount = infectedPlayers().length;
            if (infCount <= 0) return;
            let total = playerCount();
            if (total <= 0) total = api.rigCount();
            const left = Math.max(0, total - infCount);
            const color = left <= 1 && !localTagged() ? GREEN : WHITE;
            handLabelTick("LastLabel", true, left + " left", color);
        } catch (e) {
            log("lastLabel", e);
        }
    }
    let timeLabelStart = 0;
    let timeLabelEnd = 0;
    let timeLabelLastTagged = false;
    function timeLabelReset(): void {
        timeLabelStart = now();
        timeLabelEnd = 0;
        timeLabelLastTagged = false;
    }
    function timeLabelTick(): void {
        try {
            if (!inRoom()) {
                timeLabelStart = now();
                return;
            }
            if (infectedPlayers().length <= 0) {
                timeLabelStart = now();
                return;
            }
            const tagged = localTagged();
            const t = now();
            if (tagged && !timeLabelLastTagged) timeLabelEnd = t - timeLabelStart;
            else if (!tagged && timeLabelLastTagged) timeLabelStart = t;
            timeLabelLastTagged = tagged;
            const secs = Math.max(0, Math.floor(tagged ? timeLabelEnd : t - timeLabelStart));
            const mm = Math.floor(secs / 60);
            const ss = secs % 60;
            handLabelTick("Time", false, (mm < 10 ? "0" : "") + mm + ":" + (ss < 10 ? "0" : "") + ss, tagged ? GREEN : WHITE);
        } catch (e) {
            log("timeLabel", e);
        }
    }

    // -----------------------------------------------------------------------
    // Info HUD: world-space text drawn beside the menu board
    // -----------------------------------------------------------------------
    const overlayFns: { [id: string]: () => string[] } = {};
    const overlayOrder: string[] = [];
    let hudObj: any = null;
    let hudNext = 0;
    function hudHide(): void {
        if (hudObj != null) {
            try {
                hudObj.go.method("SetActive").invoke(false);
            } catch (e) {}
        }
    }
    function rotVec(q: any, v: number[]): number[] {
        try {
            const x = Number(q.field("x").value);
            const y = Number(q.field("y").value);
            const z = Number(q.field("z").value);
            const w = Number(q.field("w").value);
            const vx = v[0];
            const vy = v[1];
            const vz = v[2];
            const tx = 2 * (y * vz - z * vy);
            const ty = 2 * (z * vx - x * vz);
            const tz = 2 * (x * vy - y * vx);
            return [vx + w * tx + (y * tz - z * ty), vy + w * ty + (z * tx - x * tz), vz + w * tz + (x * ty - y * tx)];
        } catch (e) {
            return [v[0], v[1], v[2]];
        }
    }
    function hudTick(): void {
        try {
            const ids = overlayOrder;
            if (ids.length === 0) {
                hudHide();
                return;
            }
            if (!api.isMenuOpen()) {
                hudHide();
                return;
            }
            const t = now();
            if (t < hudNext) return;
            hudNext = t + 0.25;
            if (hudObj == null) {
                hudObj = newText(3.2, 257);
                if (hudObj == null) return;
                layerLabel(hudObj);
            }
            const lines: string[] = [];
            for (const id of ids) {
                const fn = overlayFns[id];
                if (fn == null) continue;
                try {
                    const ls = fn();
                    for (const s of ls) if (s) lines.push(s);
                } catch (e) {
                    log("overlay " + id, e);
                }
            }
            if (lines.length === 0) {
                hudHide();
                return;
            }
            const mt = api.getMenuTransform();
            if (isNull(mt)) {
                hudHide();
                return;
            }
            const off = rotVec(api.getRot(mt), [0.11, -0.34, 0.26]);
            const pos = api.vAdd(api.getPos(mt), vec(off[0], off[1], off[2]));
            const tr = api.getTransform(hudObj.go);
            tr.method("set_position").invoke(pos);
            tr.method("set_localScale").invoke([0.25, 0.25, 0.25]);
            faceView(tr, pos);
            hudObj.go.method("SetActive").invoke(true);
            const text = lines.join("\n");
            if (hudObj.text !== text) {
                api.cm(hudObj.tmp, "set_text", 1).invoke(S(text));
                hudObj.text = text;
            }
            api.cm(hudObj.tmp, "set_color", 1).invoke(WHITE);
        } catch (e) {
            log("hud", e);
        }
    }
    function overlayOn(id: string, fn: () => string[]): void {
        overlayFns[id] = fn;
        if (overlayOrder.indexOf(id) < 0) overlayOrder.push(id);
    }
    function overlayOff(id: string): void {
        delete overlayFns[id];
        const i = overlayOrder.indexOf(id);
        if (i >= 0) overlayOrder.splice(i, 1);
        hudTick();
    }
    function regOverlay(k: string, off: string | null, id: string, fn: () => string[]): void {
        api.reg(k, {
            enable: () => overlayOn(id, fn),
            tick: hudTick,
            disable: () => overlayOff(id)
        });
        if (off) api.reg(off, { disable: () => overlayOff(id) });
    }

    function fmtTime12(): string {
        const d = new Date();
        let h = d.getHours();
        const m = d.getMinutes();
        const ap = h >= 12 ? "PM" : "AM";
        h = h % 12;
        if (h === 0) h = 12;
        return (h < 10 ? "0" : "") + h + ":" + (m < 10 ? "0" : "") + m + " " + ap;
    }
    function currentFps(): number {
        const dt = Number(api.getDeltaTime()) || 0;
        return dt > 0.0001 ? Math.round(1 / dt) : 0;
    }
    function pingMs(): number {
        try {
            return Math.round(Number(api.PhotonNetwork.method("GetPing", 0).invoke()) || 0);
        } catch (e) {
            return 0;
        }
    }
    function speedVal(): number {
        return mag(api.getVel());
    }
    function roomName(): string {
        try {
            const room = api.PhotonNetwork.method("get_CurrentRoom", 0).invoke();
            if (isNull(room)) return "";
            return api.ilStr(api.cm(room, "get_Name", 1).invoke()) || "";
        } catch (e) {
            return "";
        }
    }
    function regionName(): string {
        try {
            const names = api.fieldOf(api.NetworkSystem, "regionNames").value;
            const idx = Number(api.fieldOf(api.NetworkSystem, "currentRegionIndex").value) || 0;
            const s = api.ilStr(arrGet(names, idx));
            return s ? s.toUpperCase() : "";
        } catch (e) {
            return "";
        }
    }
    let playStart = now();
    function playtimeText(): string {
        const secs = Math.max(0, Math.floor(now() - playStart));
        const h = Math.floor(secs / 3600);
        const m = Math.floor((secs % 3600) / 60);
        const s = secs % 60;
        const p2 = (n: number) => (n < 10 ? "0" + n : "" + n);
        return p2(h) + ":" + p2(m) + ":" + p2(s);
    }
    function nearestAny(): number {
        let closest = Infinity;
        try {
            const hp = api.getPos(api.getTransform(api.headCollider));
            const n = api.rigCount();
            for (let i = 0; i < n; i++) {
                const rig = api.rigAt(i);
                if (isNull(rig) || api.playerIsLocal(rig)) continue;
                const hm = headMeshOf(rig) || api.getTransform(rig);
                const d = api.vDist(hp, api.getPos(hm));
                if (d < closest) closest = d;
            }
        } catch (e) {}
        return closest;
    }

    // Info Overlay Gun state
    let infoGunLocked: any = null;
    let infoGunHeld = false;
    function infoGunTick(): void {
        try {
            const inp = api.inputs();
            if (!inp.rightGrab) {
                if (infoGunHeld) {
                    infoGunHeld = false;
                    infoGunLocked = null;
                    api.cleanupGun();
                }
                return;
            }
            infoGunHeld = true;
            const gun = api.renderGun();
            if (inp.rightTrigger && gun != null && gun.ray != null) {
                const target = api.getComponentInParent(gun.ray.method("get_collider").invoke(), api.VRRig);
                if (target != null && !isNull(target) && !api.playerIsLocal(target)) infoGunLocked = target;
            }
        } catch (e) {
            log("infoGunTick", e);
        }
    }
    function infoGunLines(): string[] {
        const out: string[] = [];
        const rig = infoGunLocked;
        if (rig == null) return out;
        try {
            if (rig.handle != null && rig.handle.isNull()) {
                infoGunLocked = null;
                return out;
            }
        } catch (e) {
            infoGunLocked = null;
            return out;
        }
        out.push("Name: " + (cleanName(nickOf(rig)) || "?"));
        const col = rigColor(rig);
        out.push("Color: " + Math.round(col[0] * 255) + ", " + Math.round(col[1] * 255) + ", " + Math.round(col[2] * 255));
        const id = userIdOf(rig);
        if (id) out.push("ID: " + id);
        out.push("Platform: " + platformOf(rig));
        const f = fpsOf(rig);
        if (f >= 0) out.push("FPS: " + f);
        try {
            const tt = String(api.ilStr(rig.field("turnType").value) || "");
            if (tt && tt.toUpperCase() !== "NONE") out.push("Turn: " + tt + " " + (Number(rig.field("turnFactor").value) || 0));
        } catch (e2) {}
        return out;
    }

    // Info Watch flags
    let watchMenuName = false;
    let watchFps = false;
    let watchTime = false;
    let watchClip = false;
    let watchCode = false;
    function watchLines(): string[] {
        const out: string[] = [];
        const dflt = !watchMenuName && !watchFps && !watchTime && !watchClip && !watchCode;
        if (watchMenuName || dflt) out.push("Seralyth Menu");
        if (watchFps || dflt) out.push(currentFps() + " FPS");
        if (watchTime || dflt) out.push(fmtTime12());
        if (watchCode) out.push(inRoom() ? roomName() || "Not in room" : "Not in room");
        return out;
    }
    function debugLines(): string[] {
        const out: string[] = [];
        try {
            const p = api.getPos(api.getTransform(api.bodyCollider));
            out.push("FPS: " + currentFps());
            out.push("Pos: " + p.field("x").value.toFixed(2) + ", " + p.field("y").value.toFixed(2) + ", " + p.field("z").value.toFixed(2));
            out.push("Speed: " + speedVal().toFixed(2) + " m/s");
            out.push("Rigs: " + api.rigCount());
        } catch (e) {}
        return out;
    }

    // -----------------------------------------------------------------------
    // Registration: Visual Settings flags
    // -----------------------------------------------------------------------
    api.reg(["λ:() => Visuals.nameTagChams = true", "λ:() => Visuals.nameTagChams = false"], {
        enable: () => {
            nameTagBold = true;
        },
        disable: () => {
            nameTagBold = false;
        }
    });
    api.reg(["λ:() => Visuals.anchorNameTag = true", "λ:() => Visuals.anchorNameTag = false"], {
        enable: () => {
            anchorNameTag = true;
        },
        disable: () => {
            anchorNameTag = false;
        }
    });
    api.reg(["λ:() => Visuals.selfNameTag = true", "λ:() => Visuals.selfNameTag = false"], {
        enable: () => {
            selfNameTag = true;
        },
        disable: () => {
            selfNameTag = false;
        }
    });
    api.reg("Hidden Labels", {
        enable: () => {
            hiddenLabels = true;
            reLayerLabels();
        },
        disable: () => {
            hiddenLabels = false;
            reLayerLabels();
        }
    });
    function reLayerLabels(): void {
        layerLabel(hudObj);
        for (const id of Object.keys(fams)) fams[id].forEach((l: any) => layerLabel(l));
        for (const k of Object.keys(handLabels)) layerLabel(handLabels[k]);
    }

    // -----------------------------------------------------------------------
    // Registration: name tags + distance ESP
    // -----------------------------------------------------------------------
    regFamily("Visuals.NameTags", "Visuals.DisableNameTags", "name", tagName);
    regFamily("Visuals.VelocityTags", "Visuals.DisableVelocityTags", "vel", tagVel);
    regFamily("Visuals.FPSTags", "Visuals.DisableFPSTags", "fps", tagFps);
    regFamily("Visuals.IDTags", "Visuals.DisableIDTags", "id", tagId);
    regFamily("Visuals.PlatformTags", "Visuals.DisablePlatformTags", "platform", tagPlatform);
    regFamily("Visuals.TurnTags", "Visuals.DisableTurnTags", "turn", tagTurn);
    regFamily("Visuals.TaggedTags", "Visuals.DisableTaggedTags", "tagged", tagTagged);
    regFamily("Visuals.CosmeticTags", "Visuals.DisableCosmeticTags", "cosmetic", tagCosmetic);
    regFamily("Visuals.CrashedTags", "Visuals.DisableCrashedTags", "lag", tagLag);
    regFamily("Visuals.CompactTags", "Visuals.DisableCompactTags", "compact", tagCompact);

    const DIST_OFF = "λ:() => Visuals.isNameTagQueued = true";
    for (const k of ["Visuals.CasualDistanceESP", "Visuals.InfectionDistanceESP", "Visuals.HuntDistanceESP", "λ:() => Visuals.AutomaticESP(Visuals.InfectionDistanceESP, Visuals.HuntDistanceESP, Visuals.CasualDistanceESP)"]) {
        api.reg(k, { tick: () => famTick("dist", tagDist), disable: () => famClear("dist") });
    }
    api.reg(DIST_OFF, { disable: () => famClear("dist") });

    // -----------------------------------------------------------------------
    // Registration: hand labels
    // -----------------------------------------------------------------------
    api.reg("Visuals.VelocityLabel", { tick: velocityLabelTick, disable: () => handLabelClear("Velocity") });
    api.reg("Visuals.NearbyTaggerLabel", { tick: nearbyLabelTick, disable: () => handLabelClear("NearbyTagger") });
    api.reg("Visuals.LastLabel", { tick: lastLabelTick, disable: () => handLabelClear("LastLabel") });
    api.reg("Visuals.TimeLabel", {
        enable: timeLabelReset,
        tick: timeLabelTick,
        disable: () => handLabelClear("Time")
    });

    // -----------------------------------------------------------------------
    // Registration: Bone ESP
    // -----------------------------------------------------------------------
    const boneKeys = ["Visuals.CasualBoneESP", "Visuals.InfectionBoneESP", "Visuals.HuntBoneESP", "λ:() => Visuals.AutomaticESP(Visuals.InfectionBoneESP, Visuals.HuntBoneESP, Visuals.CasualBoneESP)"];
    for (const k of boneKeys) api.reg(k, { tick: boneTick, disable: boneClear });
    api.reg("Visuals.DisableBoneESP", { disable: boneClear });

    // -----------------------------------------------------------------------
    // Registration: Chams
    // -----------------------------------------------------------------------
    api.reg("Visuals.Chams", { tick: chamsTick, disable: chamsClear });
    api.reg("Visuals.DisableShaderChams", { disable: chamsClear });
    const chamsKeys = ["Visuals.CasualChams", "Visuals.InfectionChams", "Visuals.HuntChams", "λ:() => Visuals.AutomaticESP(Visuals.InfectionChams, Visuals.HuntChams, Visuals.CasualChams)"];
    for (const k of chamsKeys) api.reg(k, { tick: chamsTick, disable: chamsClear });
    // Visuals.DisableChams is the shared off key for Casual/Infection/Hunt/Automatic Chams AND for
    // Infection/Hunt Skeleton ESP (ext/visuals.ts exposes its skeleton clear on the api for this).
    api.reg("Visuals.DisableChams", {
        disable: () => {
            chamsClear();
            try {
                if (typeof api.clearSkeletonEsp === "function") api.clearSkeletonEsp();
            } catch (e) {}
        }
    });

    // -----------------------------------------------------------------------
    // Registration: Critter ESP / Creature ESP
    // -----------------------------------------------------------------------
    const ESP_GREEN = [0, 1, 0, 0.6];
    api.reg("Visuals.CritterESP", { tick: () => drawSpheres("critter", ESP_GREEN, critterTransforms), disable: () => espClear("critter") });
    api.reg("Visuals.CreatureESP", { tick: () => drawSpheres("creature", ESP_GREEN, creatureTransforms), disable: () => espClear("creature") });

    // -----------------------------------------------------------------------
    // Registration: Jump Predictions
    // -----------------------------------------------------------------------
    api.reg("Visuals.JumpPredictions", { tick: jumpTick, disable: jumpClear });
    api.reg("Visuals.DisableJumpPredictions", { disable: jumpClear });

    // -----------------------------------------------------------------------
    // Registration: information HUD overlays
    // -----------------------------------------------------------------------
    regOverlay('λ:() => NotificationManager.information["FPS"] = lastDeltaTime.ToString()', 'λ:() => NotificationManager.information.Remove("FPS")', "fps", () => ["FPS: " + currentFps()]);
    regOverlay("Visuals.PingOverlay", 'λ:() => NotificationManager.information.Remove("Ping")', "ping", () => ["Ping: " + pingMs() + "ms"]);
    regOverlay('λ:() => NotificationManager.information["Time"] = DateTime.Now.ToString("hh:mm tt")', 'λ:() => NotificationManager.information.Remove("Time")', "time", () => ["Time: " + fmtTime12()]);
    regOverlay(
        'λ:() => { NotificationManager.information["Playtime"] = Visuals.OverallPlaytime; Visuals.UpdatePlaytime(); }',
        'λ:() => NotificationManager.information.Remove("Playtime")',
        "playtime",
        () => ["Playtime: " + playtimeText()]
    );
    regOverlay(
        'λ:() => { if (NetworkSystem.Instance.InRoom) { NotificationManager.information["Room Code"] = PhotonNetwork.CurrentRoom.Name; NotificationManager.information["Players"] = PhotonNetwork.PlayerList.Length.ToString(); } else { NotificationManager.information.Remove("Room Code"); NotificationManager.information.Remove("Players"); } }',
        'λ:() => { NotificationManager.information.Remove("Room Code"); NotificationManager.information.Remove("Players"); }',
        "room",
        () => {
            if (!inRoom()) return [];
            const name = roomName();
            return [name ? "Room: " + name : "", "Players: " + playerCount()];
        }
    );
    regOverlay(
        'λ:() => { NotificationManager.information["Ping"] = PhotonNetwork.GetPing().ToString(); NotificationManager.information["Region"] = NetworkSystem.Instance.regionNames[NetworkSystem.Instance.currentRegionIndex].ToUpper(); }',
        'λ:() => { NotificationManager.information.Remove("Ping"); NotificationManager.information.Remove("Region"); }',
        "net",
        () => {
            const out = ["Ping: " + pingMs() + "ms"];
            const reg = regionName();
            if (reg) out.push("Region: " + reg);
            return out;
        }
    );
    regOverlay(
        'λ:() => NotificationManager.information["Velocity"] = $"{GorillaTagger.Instance.rigidbody.linearVelocity.magnitude:F1}m/s"',
        'λ:() => NotificationManager.information.Remove("Velocity")',
        "velocity",
        () => ["Velocity: " + speedVal().toFixed(1) + "m/s"]
    );
    regOverlay("Visuals.NearbyTaggerOverlay", 'λ:() => NotificationManager.information.Remove("Nearby")', "nearby", () => {
        const d = nearestAny();
        return isFinite(d) ? ["Nearby: " + d.toFixed(1) + "m"] : [];
    });
    api.reg("Visuals.InfoOverlayGun", {
        enable: () => overlayOn("infogun", infoGunLines),
        tick: () => {
            infoGunTick();
            hudTick();
        },
        disable: () => {
            infoGunLocked = null;
            infoGunHeld = false;
            api.cleanupGun();
            overlayOff("infogun");
        }
    });

    // Debug HUD (no action key in the catalog: text + on/off actions)
    api.reg("Debug HUD", { tick: hudTick });
    api.reg("Visuals.EnableDebugHUD", {
        enable: () => {
            overlayOn("debug", debugLines);
            hudTick();
        }
    });
    api.reg("Visuals.DisableDebugHUD", { disable: () => overlayOff("debug") });

    // Info Watch: action key = WatchStep, on = WatchOn, off = WatchOff
    api.reg("Visuals.WatchStep", {
        enable: () => overlayOn("watch", watchLines),
        tick: hudTick
    });
    api.reg("Visuals.WatchOn", {
        enable: () => {
            overlayOn("watch", watchLines);
            hudTick();
        }
    });
    api.reg("Visuals.WatchOff", { disable: () => overlayOff("watch") });
    const watchToggle = (onKey: string, offKey: string, set: (v: boolean) => void): void => {
        api.reg(onKey, {
            enable: () => {
                set(true);
                hudTick();
            }
        });
        api.reg(offKey, {
            disable: () => {
                set(false);
                hudTick();
            }
        });
    };
    watchToggle("λ:() => Visuals.infoWatchMenuName = true", "λ:() => Visuals.infoWatchMenuName = false", (v) => (watchMenuName = v));
    watchToggle("λ:() => Visuals.infoWatchFPS = true", "λ:() => Visuals.infoWatchFPS = false", (v) => (watchFps = v));
    watchToggle("λ:() => Visuals.infoWatchTime = true", "λ:() => Visuals.infoWatchTime = false", (v) => (watchTime = v));
    watchToggle("λ:() => Visuals.infoWatchClip = true", "λ:() => Visuals.infoWatchClip = false", (v) => (watchClip = v));
    watchToggle("λ:() => Visuals.infoWatchCode = true", "λ:() => Visuals.infoWatchCode = false", (v) => (watchCode = v));
}
