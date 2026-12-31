// Visual Mods leftovers wired on Quest (Ghost Reactor / Super Infection ESP, overlays, predictions,
// audio visualizer, trigger visualizers, ping/platform/voice/grab indicators, better rig lerping).
//
// Wired here:
//   Core ESP, Enemy ESP, Resource ESP (world-name scans: GhostReactorCollectibleCore / *enemy* / *Resource*)
//   Extra Room Info Overlay, Leaderboard Info (HUD overlay next to the open menu)
//   Hitbox Predictions (predicted rig positions from position velocity)
//   Audio Visualizer (microphone loudness bars in front of the local player)
//   Visualize Network Triggers, Visualize Wind Barriers, Visualize Map Triggers
//   Ping Name Tags, Better Rig Lerping, Voice ESP, Grabbable Indicators,
//   Platform Indicators, Platform ESP
//
// Left unregistered here:
//   Gamesense Ring (needs the PC hand-tap patch), Clipboard Overlay (PC clipboard),
//   Paintbrawl Trajectories (projectile objects are not spawned by the Quest port),
//   Show Server Position / Show Scheduled Objects (PC patch / map scheduler internals),
//   Special Cosmetic Indicators (needs PC cosmetic icons), k-ID / Subscriber / Creation Date /
//   Mod / Verified / Minecraft / Casting Name Tags (account or Seralyth-server data).
import { ExtApi } from "./api";

export function install(api: ExtApi): void {
    const WHITE = [1, 1, 1, 1];
    function log(where: string, e: any): void {
        api.logError("visuals3 " + where, e);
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
    function now(): number {
        try {
            return api.getTime();
        } catch (e) {
            return 0;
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

    // -----------------------------------------------------------------------
    // Camera / label helpers (same conventions as ext/visuals2.ts)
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
            go.method("set_layer").invoke(0);
        } catch (e3) {}
        const tmp = api.addComponent(go, api.TextMeshPro);
        try {
            api.cm(tmp, "set_fontSize").invoke(size);
        } catch (e4) {}
        try {
            api.cm(tmp, "set_alignment").invoke(align);
        } catch (e5) {}
        try {
            api.cm(tmp, "set_richText").invoke(true);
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
    function rigKey(rig: any): string {
        try {
            return rig != null && rig.handle != null ? String(rig.handle) : "";
        } catch (e) {
            return "";
        }
    }
    function headPos(rig: any): any {
        try {
            const head = rig.field("head").value;
            const rt = head.field("rigTarget").value;
            if (!isNull(rt)) return api.getPos(rt);
        } catch (e) {}
        try {
            return api.vAdd(api.getPos(api.getTransform(rig)), [0, 0.55, 0]);
        } catch (e2) {
            return api.zeroVector;
        }
    }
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
            const c = rig.field("playerColor").value;
            return [Number(c.field("r").value), Number(c.field("g").value), Number(c.field("b").value), 1];
        } catch (e) {
            return [1, 1, 1, 1];
        }
    }
    function nickOf(rig: any): string {
        try {
            const c = api.cm(rig, "get_Creator").invoke();
            if (!isNull(c)) {
                const n = api.ilStr(api.cm(c, "get_NickName").invoke());
                if (n) return n;
            }
        } catch (e) {}
        try {
            const n2 = api.ilStr(rig.field("playerName").value);
            if (n2) return n2;
        } catch (e2) {}
        return "Player";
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
            if (questTier > 0) return "Quest";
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
        return "Quest";
    }
    function pingOf(rig: any): number {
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
    let loudCls: any = null;
    let loudTried = false;
    function loudnessOf(rig: any): number {
        try {
            if (!loudTried) {
                loudTried = true;
                loudCls = api.classOrNull("GorillaSpeakerLoudness");
            }
            if (loudCls == null) return 0;
            const comp = api.getComponent(rig, loudCls);
            if (isNull(comp)) return 0;
            try {
                return Number(api.cm(comp, "get_Loudness").invoke()) || 0;
            } catch (e) {
                return Number(comp.field("Loudness").value) || 0;
            }
        } catch (e2) {
            return 0;
        }
    }
    function grabbableOf(rig: any): boolean {
        try {
            const l = rig.field("leftHandLink").value;
            if (!isNull(l) && api.cm(l, "CanBeGrabbed").invoke()) return true;
        } catch (e) {}
        try {
            const r = rig.field("rightHandLink").value;
            if (!isNull(r) && api.cm(r, "CanBeGrabbed").invoke()) return true;
        } catch (e2) {}
        return false;
    }
    function roomName(): string {
        try {
            const room = api.PhotonNetwork.method("get_CurrentRoom", 0).invoke();
            if (isNull(room)) return "";
            return api.ilStr(api.cm(room, "get_Name").invoke()) || "";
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
    function playerCount(): number {
        try {
            return arrLen(api.PhotonNetwork.method("get_PlayerList", 0).invoke());
        } catch (e) {
            return 0;
        }
    }
    function roomProp(key: string): string {
        try {
            const room = api.PhotonNetwork.method("get_CurrentRoom", 0).invoke();
            if (isNull(room)) return "";
            const props = api.cm(room, "get_CustomProperties").invoke();
            if (isNull(props)) return "";
            const k = S(key);
            let v: any = null;
            try {
                if (!api.cm(props, "ContainsKey").invoke(k)) return "";
                v = api.cm(props, "get_Item").invoke(k);
            } catch (e) {
                return "";
            }
            if (v == null) return "";
            try {
                return api.ilStr(v);
            } catch (e2) {}
            try {
                return String(v);
            } catch (e3) {
                return "";
            }
        } catch (e4) {
            return "";
        }
    }

    // -----------------------------------------------------------------------
    // Pooled ESP shapes (spheres / cubes) at world positions
    // -----------------------------------------------------------------------
    const pools: { [k: string]: any[] } = {};
    interface ShapeItem {
        pos: any;
        rot?: any;
        scale: number[];
    }
    function showShapes(name: string, color: number[], shape: number, items: ShapeItem[]): void {
        let pool = pools[name];
        if (pool == null) {
            pool = [];
            pools[name] = pool;
        }
        let used = 0;
        try {
            for (const it of items) {
                let go = pool[used];
                if (go == null) {
                    go = api.createObject(api.zeroVector, api.identityQuaternion, [0.1, 0.1, 0.1], shape, color);
                    killCollider(go);
                    pool.push(go);
                }
                try {
                    if (!go.method("get_activeSelf").invoke()) go.method("SetActive").invoke(true);
                    const t = api.getTransform(go);
                    t.method("set_position").invoke(it.pos);
                    if (it.rot != null) t.method("set_rotation").invoke(it.rot);
                    t.method("set_localScale").invoke(it.scale);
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
    function clearPool(name: string): void {
        const pool = pools[name];
        if (pool == null) return;
        for (const go of pool) {
            try {
                if (go.method("get_activeSelf").invoke()) go.method("SetActive").invoke(false);
            } catch (e) {}
        }
    }
    function lossySize(t: any, fallback: number): number {
        try {
            const s = api.cm(t, "get_lossyScale").invoke();
            const x = Math.abs(Number(s.field("x").value));
            const y = Math.abs(Number(s.field("y").value));
            const z = Math.abs(Number(s.field("z").value));
            const m = Math.max(x, y, z);
            return isFinite(m) && m > 0.01 ? Math.min(m, 4) : fallback;
        } catch (e) {
            return fallback;
        }
    }
    // GameObject.FindObjectsOfType(GameObject) name scan (skips the port's own @Seralyth helpers).
    let goFind: any = null;
    function findNamed(filter: (lowerName: string) => boolean, limit: number): any[] {
        const out: any[] = [];
        try {
            if (goFind == null) goFind = api.Object.method("FindObjectsOfType").inflate(api.GameObject);
            const arr = goFind.invoke();
            const n = arrLen(arr);
            for (let i = 0; i < n && out.length < limit; i++) {
                const go = arrGet(arr, i);
                if (isNull(go)) continue;
                let name = "";
                try {
                    name = api.ilStr(go.method("get_name").invoke()) || "";
                } catch (e) {
                    continue;
                }
                if (name.indexOf("@Seralyth") === 0) continue;
                if (!filter(name.toLowerCase())) continue;
                try {
                    out.push(api.getTransform(go));
                } catch (e2) {}
            }
        } catch (e3) {
            log("findNamed", e3);
        }
        return out;
    }
    function classTransforms(className: string, limit: number): any[] {
        const out: any[] = [];
        try {
            const cls = api.classOrNull(className);
            if (cls == null) return out;
            const arr = api.Object.method("FindObjectsOfType").inflate(cls).invoke();
            const n = arrLen(arr);
            for (let i = 0; i < n && out.length < limit; i++) {
                const o = arrGet(arr, i);
                if (isNull(o)) continue;
                try {
                    const t = api.cm(o, "get_transform").invoke();
                    if (!isNull(t)) out.push(t);
                } catch (e) {}
            }
        } catch (e2) {
            log("classTransforms " + className, e2);
        }
        return out;
    }
    function pathChildren(path: string, limit: number): any[] {
        const out: any[] = [];
        try {
            const go = api.getObject(path);
            if (isNull(go)) return out;
            const t = api.getTransform(go);
            const count = Number(t.method("get_childCount").invoke()) || 0;
            for (let i = 0; i < count && out.length < limit; i++) {
                try {
                    const child = t.method("GetChild").invoke(i);
                    if (isNull(child)) continue;
                    const cgo = child.method("get_gameObject").invoke();
                    if (cgo.method("get_activeSelf").invoke()) out.push(child);
                } catch (e) {}
            }
        } catch (e2) {
            log("pathChildren " + path, e2);
        }
        return out;
    }

    // ---- Core ESP / Enemy ESP / Resource ESP -----------------------------------
    api.reg("Visuals.CoreESP", {
        tick: () => {
            if (!due("coreesp", 0.1)) return;
            const items: ShapeItem[] = [];
            for (const t of findNamed((n) => n.indexOf("ghostreactorcollectiblecore") >= 0, 40)) {
                items.push({ pos: api.getPos(t), scale: [lossySize(t, 0.3), lossySize(t, 0.3), lossySize(t, 0.3)] });
            }
            showShapes("coreesp", [0.41, 0.05, 0.7, 1], 0, items);
        },
        disable: () => clearPool("coreesp")
    });
    api.reg("Visuals.EnemyESP", {
        tick: () => {
            if (!due("enemyesp", 0.1)) return;
            const items: ShapeItem[] = [];
            for (const t of findNamed((n) => n.indexOf("enemy") >= 0, 40)) {
                items.push({ pos: api.getPos(t), scale: [lossySize(t, 0.4), lossySize(t, 0.4), lossySize(t, 0.4)] });
            }
            showShapes("enemyesp", [0.41, 0.05, 0.7, 1], 0, items);
        },
        disable: () => clearPool("enemyesp")
    });
    api.reg("Visuals.ResourceESP", {
        tick: () => {
            if (!due("resourcesp", 0.1)) return;
            const items: ShapeItem[] = [];
            for (const t of findNamed((n) => n.indexOf("resource") >= 0, 48)) {
                items.push({ pos: api.getPos(t), scale: [lossySize(t, 0.25), lossySize(t, 0.25), lossySize(t, 0.25)] });
            }
            showShapes("resourcesp", [0, 1, 0, 1], 0, items);
        },
        disable: () => clearPool("resourcesp")
    });

    // ---- Trigger visualizers -----------------------------------------------------
    function showTriggerCubes(name: string, color: number[], transforms: any[]): void {
        const items: ShapeItem[] = [];
        for (const t of transforms) {
            try {
                const s = api.cm(t, "get_lossyScale").invoke();
                items.push({
                    pos: api.getPos(t),
                    rot: api.getRot(t),
                    scale: [Number(s.field("x").value) || 0.2, Number(s.field("y").value) || 0.2, Number(s.field("z").value) || 0.2]
                });
            } catch (e) {}
        }
        showShapes(name, color, 3, items);
    }
    api.reg("Visuals.VisualizeNetworkTriggers", {
        tick: () => {
            if (!due("nettrig", 0.25)) return;
            showTriggerCubes("nettrig", [1, 0.1, 0.1, 0.7], pathChildren("Environment Objects/TriggerZones_Prefab/JoinRoomTriggers_Prefab", 60));
        },
        disable: () => clearPool("nettrig")
    });
    api.reg("Visuals.VisualizeWindBarriers", {
        tick: () => {
            if (!due("windbar", 0.25)) return;
            showTriggerCubes("windbar", [0.1, 0.2, 1, 0.7], classTransforms("ForceVolume", 40));
        },
        disable: () => clearPool("windbar")
    });
    api.reg("Visuals.VisualizeMapTriggers", {
        tick: () => {
            if (!due("maptrig", 0.25)) return;
            showTriggerCubes("maptrig", [1, 0.6, 0.1, 0.7], pathChildren("Environment Objects/TriggerZones_Prefab/ZoneTransitions_Prefab", 60));
        },
        disable: () => clearPool("maptrig")
    });

    // ---- Hitbox Predictions ---------------------------------------------------------
    let hitLast = 0;
    const hitPrev: { [k: string]: { pos: any; t: number } } = {};
    api.reg(["Visuals.HitboxPredictions", "Visuals.DisableHitboxPredictions"], {
        tick: () => {
            const t = now();
            const dt = hitLast > 0 ? t - hitLast : 0.016;
            hitLast = t;
            if (!due("hitbox", 0.02)) return;
            const items: ShapeItem[] = [];
            try {
                const count = api.rigCount();
                for (let i = 0; i < count; i++) {
                    const rig = api.rigAt(i);
                    if (isNull(rig) || api.playerIsLocal(rig)) continue;
                    const key = rigKey(rig);
                    const p = api.getPos(api.getTransform(rig));
                    const prev = hitPrev[key];
                    let vx = 0, vy = 0, vz = 0;
                    if (prev != null && dt > 0.001 && dt < 0.5) {
                        vx = (Number(p.field("x").value) - Number(prev.pos.field("x").value)) / dt;
                        vy = (Number(p.field("y").value) - Number(prev.pos.field("y").value)) / dt;
                        vz = (Number(p.field("z").value) - Number(prev.pos.field("z").value)) / dt;
                    }
                    hitPrev[key] = { pos: p, t: t };
                    let px = Number(p.field("x").value) + vx * 0.35;
                    let py = Number(p.field("y").value) + vy * 0.35;
                    let pz = Number(p.field("z").value) + vz * 0.35;
                    if (!isFinite(px) || !isFinite(py) || !isFinite(pz)) continue;
                    const pred = api.Vector3.new(px, py, pz);
                    items.push({ pos: pred, scale: [0.5, 0.5, 0.5] });
                    // predicted head marker
                    try {
                        const hp = headPos(rig);
                        const hy = Number(hp.field("y").value) + vy * 0.35;
                        items.push({ pos: api.Vector3.new(Number(hp.field("x").value) + vx * 0.35, hy, Number(hp.field("z").value) + vz * 0.35), scale: [0.22, 0.22, 0.22] });
                    } catch (e) {}
                }
            } catch (e2) {
                log("hitbox", e2);
            }
            showShapes("hitbox", [0, 0.9, 1, 0.45], 0, items);
        },
        disable: () => {
            clearPool("hitbox");
            for (const k of Object.keys(hitPrev)) delete hitPrev[k];
        }
    });

    // ---- Audio Visualizer ---------------------------------------------------------------
    api.reg(["Visuals.AudioVisualizer", "Visuals.CreateAudioVisualizer", "Visuals.DestroyAudioVisualizer"], {
        tick: () => {
            if (!due("audioviz", 0.03)) return;
            const items: ShapeItem[] = [];
            try {
                const loud = Math.max(0, Math.min(1, loudnessOf(api.LocalRig) * 3));
                const bt = api.getTransform(api.bodyCollider);
                const base = api.vSub(api.vAdd(api.getPos(bt), api.vMul(api.getFwd(bt), 0.45)), api.vMul(api.upVector, 0.18));
                const right = api.cm(bt, "get_right").invoke();
                const bars = 8;
                for (let i = 0; i < bars; i++) {
                    // center bars are taller, like a spectrum meter
                    const shape = 1 - Math.abs(i - (bars - 1) / 2) / (bars / 2);
                    const h = 0.02 + loud * 0.4 * (0.35 + 0.65 * shape) * (0.6 + 0.4 * Math.abs(Math.sin(now() * 9 + i)));
                    const off = (i - (bars - 1) / 2) * 0.035;
                    const pos = api.vAdd(base, api.vAdd(api.vMul(right, off), api.vMul(api.upVector, h / 2)));
                    items.push({ pos: pos, scale: [0.022, h, 0.022] });
                }
            } catch (e) {
                log("audioviz", e);
            }
            showShapes("audioviz", [0.2, 0.9, 1, 0.9], 0, items);
        },
        disable: () => clearPool("audioviz")
    });

    // ---- Per-rig label families (name tags above other players) --------------------------
    const fams: { [id: string]: Map<string, any> } = {};
    function famTick(id: string, build: (rig: any, key: string) => any): void {
        try {
            if (!due(id, 0.08)) return;
            let f = fams[id];
            if (f == null) {
                f = new Map<string, any>();
                fams[id] = f;
            }
            const seen: { [k: string]: boolean } = {};
            const count = api.rigCount();
            for (let i = 0; i < count; i++) {
                let rig: any = null;
                try {
                    rig = api.rigAt(i);
                } catch (e) {
                    continue;
                }
                if (isNull(rig) || api.playerIsLocal(rig)) continue;
                const key = rigKey(rig);
                if (!key) continue;
                let res: any = null;
                try {
                    res = build(rig, key);
                } catch (e2) {
                    res = null;
                }
                if (res == null || !res.text) continue;
                seen[key] = true;
                let l = f.get(key);
                if (l == null) {
                    l = newText(4.8, 514);
                    if (l == null) continue;
                    f.set(key, l);
                }
                placeLabel(l, res.pos, res.scale, res.color, res.text);
            }
            f.forEach((l: any, k: string) => {
                if (!seen[k]) {
                    destroyLabel(l);
                    f.delete(k);
                }
            });
        } catch (e3) {
            log("famTick " + id, e3);
        }
    }
    function famClear(id: string): void {
        const f = fams[id];
        if (f == null) return;
        f.forEach((l: any) => destroyLabel(l));
        f.clear();
    }
    function tagPos(rig: any, lift: number): any {
        return api.vAdd(headPos(rig), api.vMul(api.upVector, 0.42 * rigScale(rig) + lift));
    }

    // Ping Name Tags
    api.reg(["Visuals.PingTags", "Visuals.DisablePingTags"], {
        tick: () =>
            famTick("ping", (rig) => {
                const ms = pingOf(rig);
                if (ms <= 0) return null;
                const col = ms < 80 ? [0.3, 1, 0.3, 1] : ms < 150 ? [1, 1, 0.3, 1] : [1, 0.3, 0.3, 1];
                return { text: `${ms}ms`, color: col, pos: tagPos(rig, 0), scale: 0.2 * rigScale(rig) };
            }),
        disable: () => famClear("ping")
    });
    // Voice ESP
    api.reg(["Visuals.VoiceESP", "Visuals.DisableVoiceIndicators"], {
        tick: () =>
            famTick("voice", (rig) => {
                const loud = loudnessOf(rig);
                if (!(loud > 0.02)) return null;
                const s = Math.min(1, loud * 3);
                return {
                    text: "SPEAKING",
                    color: [0.2, 1, 0.6, 0.35 + 0.65 * s],
                    pos: tagPos(rig, 0.1),
                    scale: (0.14 + 0.12 * s) * rigScale(rig)
                };
            }),
        disable: () => famClear("voice")
    });
    // Grabbable Indicators (players whose hand link can be grabbed)
    api.reg(["Visuals.GripESP", "Visuals.DisableGripESP"], {
        tick: () =>
            famTick("grip", (rig) => {
                if (!grabbableOf(rig)) return null;
                return { text: "GRABBABLE", color: [1, 0.9, 0.2, 1], pos: tagPos(rig, 0.1), scale: 0.17 * rigScale(rig) };
            }),
        disable: () => famClear("grip")
    });
    // Platform Indicators (small platform tag) and Platform ESP (name + platform in player color)
    api.reg("Visuals.PlatformIndicators", {
        tick: () =>
            famTick("platind", (rig) => {
                const p = platformOf(rig);
                const col = p === "PC" ? [0.4, 0.7, 1, 1] : p === "Steam" ? [0.5, 0.8, 1, 1] : [0.4, 1, 0.4, 1];
                return { text: `[${p}]`, color: col, pos: tagPos(rig, 0), scale: 0.17 * rigScale(rig) };
            }),
        disable: () => famClear("platind")
    });
    api.reg("Visuals.PlatformESP", {
        tick: () =>
            famTick("platesp", (rig) => {
                const p = platformOf(rig);
                const col = rigColor(rig);
                return { text: `<b>${nickOf(rig)}</b>\n[${p}]`, color: col, pos: tagPos(rig, 0.06), scale: 0.22 * rigScale(rig) };
            }),
        disable: () => famClear("platesp")
    });
    api.reg("Visuals.DisablePlatformIndicators", {
        disable: () => {
            famClear("platind");
            famClear("platesp");
        }
    });

    // ---- Better Rig Lerping ------------------------------------------------------------
    interface LerpState {
        syncPos: any;
        startPos: any;
        startRot: any;
        start: number;
        len: number;
    }
    const lerpStates: { [k: string]: LerpState } = {};
    let serRate = 0;
    function serializationLen(): number {
        if (!(serRate > 0)) {
            serRate = 30;
            try {
                const r = Number(api.PhotonNetwork.method("get_SerializationRate", 0).invoke());
                if (r > 0) serRate = r;
            } catch (e) {
                serRate = 30;
            }
        }
        return 1 / serRate;
    }
    function betterLerpTick(): void {
        let count = 0;
        try {
            count = api.rigCount();
        } catch (e) {
            return;
        }
        const tNow = now();
        const len = serializationLen();
        for (let i = 0; i < count; i++) {
            try {
                const rig = api.rigAt(i);
                if (isNull(rig) || api.playerIsLocal(rig)) continue;
                const key = rigKey(rig);
                if (!key) continue;
                const syncPos = rig.field("syncPos").value;
                if (isNull(syncPos)) continue;
                const tr = api.getTransform(rig);
                let st = lerpStates[key];
                if (st == null) {
                    st = { syncPos: syncPos, startPos: api.getPos(tr), startRot: api.getRot(tr), start: tNow, len: len };
                    lerpStates[key] = st;
                } else if (api.vDist(syncPos, st.syncPos) > 0.0005) {
                    st.syncPos = syncPos;
                    st.startPos = api.getPos(tr);
                    st.startRot = api.getRot(tr);
                    st.start = tNow;
                    st.len = len;
                }
                const t = Math.min(1, Math.max(0, (tNow - st.start) / Math.max(0.001, st.len)));
                if (t < 1) {
                    tr.method("set_position").invoke(api.vLerp(st.startPos, st.syncPos, t));
                    let syncRot: any = null;
                    try {
                        syncRot = rig.field("syncRotation").value;
                    } catch (e2) {
                        syncRot = null;
                    }
                    if (!isNull(syncRot)) {
                        const rot = api.Quaternion.method("Slerp", 3).invoke(st.startRot, syncRot, t);
                        tr.method("set_rotation").invoke(rot);
                    }
                }
            } catch (e3) {
                /* one rig failed: keep going */
            }
        }
    }
    // The catalog toggle has only on/off keys, so the def is also registered under the button text
    // (resolveAll() takes tick only from the button key or the button text).
    api.reg(["Better Rig Lerping", "λ:() => PlayerSerializePatch.OnPlayerSerialize += Visuals.BetterRigLerping", "λ:() => PlayerSerializePatch.OnPlayerSerialize -= Visuals.BetterRigLerping"], {
        enable: () => {
            for (const k of Object.keys(lerpStates)) delete lerpStates[k];
        },
        tick: betterLerpTick,
        disable: () => {
            for (const k of Object.keys(lerpStates)) delete lerpStates[k];
        }
    });

    // ---- HUD overlays next to the open menu (same layout as ext/visuals2.ts hudTick) --------
    const overlayFns: { [id: string]: () => string[] } = {};
    const overlayOrder: string[] = [];
    let hudObj: any = null;
    let hudNext = 0;
    function rotVec(q: any, v: number[]): number[] {
        try {
            const x = Number(q.field("x").value);
            const y = Number(q.field("y").value);
            const z = Number(q.field("z").value);
            const w = Number(q.field("w").value);
            const vx = v[0], vy = v[1], vz = v[2];
            const tx = 2 * (y * vz - z * vy);
            const ty = 2 * (z * vx - x * vz);
            const tz = 2 * (x * vy - y * vx);
            return [vx + w * tx + (y * tz - z * ty), vy + w * ty + (z * tx - x * tz), vz + w * tz + (x * ty - y * tx)];
        } catch (e) {
            return [v[0], v[1], v[2]];
        }
    }
    function hudHide(): void {
        if (hudObj != null) {
            try {
                hudObj.go.method("SetActive").invoke(false);
            } catch (e) {}
        }
    }
    function hudTick(): void {
        try {
            if (overlayOrder.length === 0 || !api.isMenuOpen()) {
                hudHide();
                return;
            }
            const t = now();
            if (t < hudNext) return;
            hudNext = t + 0.3;
            if (hudObj == null) {
                hudObj = newText(3.2, 257);
                if (hudObj == null) return;
            }
            const lines: string[] = [];
            for (const id of overlayOrder) {
                const fn = overlayFns[id];
                if (fn == null) continue;
                try {
                    for (const s of fn()) if (s) lines.push(s);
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
            const pos = api.vAdd(api.getPos(mt), api.Vector3.new(off[0], off[1], off[2]));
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
    function extraRoomInfoLines(): string[] {
        const out: string[] = [];
        const name = roomName();
        if (!name) return ["<color=grey>Room:</color> Not in a room"];
        out.push(`<color=grey>Room:</color> ${name}`);
        const reg = regionName();
        if (reg) out.push(`<color=grey>Region:</color> ${reg}`);
        out.push(`<color=grey>Players:</color> ${playerCount()}`);
        const plat = roomProp("platform");
        if (plat) out.push(`<color=grey>Platform:</color> ${plat}`);
        const lang = roomProp("language");
        if (lang) out.push(`<color=grey>Language:</color> ${lang}`);
        const mmr = roomProp("mmrTier");
        if (mmr) out.push(`<color=grey>MMR Tier:</color> ${mmr}`);
        return out;
    }
    api.reg(["λ:() => Visuals.ExtraRoomInfo()", "λ:() => Visuals.ExtraRoomInfo(false)"], {
        enable: () => overlayOn("roominfo", extraRoomInfoLines),
        tick: hudTick,
        disable: () => overlayOff("roominfo")
    });
    function leaderboardLines(): string[] {
        const out: string[] = ["<b>Players</b>"];
        try {
            const count = api.rigCount();
            let added = 0;
            for (let i = 0; i < count && added < 10; i++) {
                const rig = api.rigAt(i);
                if (isNull(rig) || api.playerIsLocal(rig)) continue;
                const c = rigColor(rig);
                const hex = ((1 << 24) + (Math.round(c[0] * 255) << 16) + (Math.round(c[1] * 255) << 8) + Math.round(c[2] * 255)).toString(16).slice(1);
                let fps = "";
                try {
                    fps = ` ${Math.round(Number(rig.field("fps").value))}fps`;
                } catch (e) {}
                out.push(`<color=#${hex}>${nickOf(rig)}</color> [${platformOf(rig)}] ${pingOf(rig)}ms${fps}`);
                added++;
            }
            if (added === 0) out.push("<color=grey>No other players</color>");
        } catch (e2) {
            log("leaderboard", e2);
        }
        return out;
    }
    api.reg(["Visuals.LeaderboardInfo", "λ:() => UpdatePatch.enabled = true", "λ:() => UpdatePatch.enabled = false"], {
        enable: () => overlayOn("leaderboard", leaderboardLines),
        tick: hudTick,
        disable: () => overlayOff("leaderboard")
    });
}
