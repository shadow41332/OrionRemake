// Extension module: Visual Mods + Visual Settings (Quest port).
// Owner: agent "visuals". See ./api.ts for the ExtApi contract.
//
// Implemented with real Quest-side drawing/game logic:
//   - rig visuals drawn with pooled LineRenderers / cubes: tracers, beacons, box ESP, hollow box ESP,
//     wireframe ESP, skeleton ESP (rig bone transforms), breadcrumbs (dropped trail cubes)
//   - environment: snow, rain/clear weather, fog on/off/reset, ambience mute, custom animated skybox
//     color, remove leaves / streamer remove leaves, remove cosmetics, no limb mode, show pointers
//   - player visuals: X-Ray while holding trigger, disable rig lerping, fix rig colors, draw gun,
//     freeze in background, fake unban self (refresh ban/offline screens)
//   - Visual Settings honored by the renderers above: Performance Visuals + step, Short Breadcrumbs,
//     Follow Player Colors, Follow Menu Theme, Transparent Theme, Thin Tracers, Smooth Lines,
//     Hidden on Camera (layer 19)
//
// Left unregistered on purpose (no data/system exposed in this runtime, or game-mode specific):
//   ESP of game objects (cores/critters/creatures/enemies/resources), name tag family (19 buttons) and
//   distance ESP (needs a world-space text label system), chams (skinned material swap), bone ESP
//   (paired bone list), jump/hitbox/paintbrawl predictions, audio visualizer, network/wind/map trigger
//   visualizers, overlays (no persistent info HUD), info watch, leaderboard info, fake unban related
//   watch items, hidden labels / nametag chams / anchor nametags / self nametag / show cosmetics
//   (nametag/cham features), gamesense ring (no hand-tap hook exposed), show server position (needs the
//   server position patch), show scheduled objects, debug HUD, info overlay gun.
import { ExtApi } from "./api";

export function install(api: ExtApi): void {
    // -----------------------------------------------------------------------
    // Small helpers
    // -----------------------------------------------------------------------
    function log(where: string, e: any): void {
        try {
            api.logError("visuals:" + where, e);
        } catch (err) {
            /* logging must never throw */
        }
    }
    function isNull(obj: any): boolean {
        try {
            return obj == null || obj.handle == null || obj.handle.isNull();
        } catch (e) {
            return obj == null;
        }
    }
    function str(s: string): any {
        return api.Il2Cpp.string(s);
    }
    function arrLen(arr: any): number {
        if (arr == null) return 0;
        try {
            if (typeof arr.length === "number") return arr.length;
            return arr.method("get_Length").invoke();
        } catch (e) {
            return 0;
        }
    }
    function arrGet(arr: any, i: number): any {
        try {
            if (typeof arr.get === "function") return arr.get(i);
            return arr.method("get_Item").invoke(i);
        } catch (e) {
            return null;
        }
    }
    // Color -> plain [r,g,b,a] array (the material/line setters accept these arrays).
    function toArray(c: any, alpha: number): number[] {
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
    function hsv(h: number, s: number, v: number): number[] {
        const i = Math.floor(h);
        const f = h - i;
        const p = v * (1 - s);
        const q = v * (1 - f * s);
        const t = v * (1 - (1 - f) * s);
        const m = ((i % 6) + 6) % 6;
        const r = m === 0 ? v : m === 1 ? q : m === 2 ? p : m === 3 ? p : m === 4 ? t : v;
        const g = m === 0 ? t : m === 1 ? v : m === 2 ? v : m === 3 ? q : m === 4 ? p : p;
        const b = m === 0 ? p : m === 1 ? p : m === 2 ? t : m === 3 ? v : m === 4 ? v : q;
        return [r, g, b, 1];
    }
    function killCollider(go: any): void {
        try {
            const col = api.getComponent(go, api.Collider);
            if (!isNull(col)) {
                try {
                    col.method("set_enabled").invoke(false);
                } catch (e) {}
                api.Destroy(col);
            }
        } catch (e) {
            /* collider cleanup is best effort */
        }
    }

    // -----------------------------------------------------------------------
    // Settings flags (Visual Settings category) + render cadence
    // -----------------------------------------------------------------------
    let followPlayerColors = true;
    let followMenuTheme = false;
    let transparentTheme = false;
    let thinTracers = false;
    let smoothLines = false;
    let shortBreadcrumbs = false;
    let hiddenOnCamera = false;
    let performanceVisuals = false;
    let perfStepIndex = 2; // 0.2 s default (Visuals.PerformanceModeStepIndex = 2)

    const MENU_THEME_COLOR = [0.4627, 0.0235, 0.9882, 1]; // Seralyth default background color (118, 6, 252)
    const ORANGE = [1, 0.5, 0, 1];

    function rigPos(rig: any): any {
        return api.getPos(api.getTransform(rig));
    }
    function rigColor(rig: any): number[] {
        try {
            return toArray(rig.field("playerColor").value, 1);
        } catch (e) {
            return [1, 1, 1, 1];
        }
    }
    function visualColor(rig: any): number[] {
        let c: number[];
        if (followMenuTheme) c = [MENU_THEME_COLOR[0], MENU_THEME_COLOR[1], MENU_THEME_COLOR[2], 1];
        else if (!followPlayerColors) c = [ORANGE[0], ORANGE[1], ORANGE[2], 1];
        else c = rigColor(rig);
        if (transparentTheme) c[3] = 0.5;
        return c;
    }
    function lineWidth(): number {
        return thinTracers ? 0.0075 : 0.025;
    }
    // Normal: visuals update every 3 frames (about 24 Hz at 72 Hz). Performance Visuals: update every
    // perfStepIndex/10 seconds (0.1 - 1.0 s) like Seralyth's PerformanceModeStep delay.
    const lastRun: { [name: string]: number } = {};
    function due(name: string): boolean {
        const frame = api.getFrame();
        const wait = performanceVisuals ? Math.max(3, Math.round((perfStepIndex / 10) * 72)) : 3;
        const last = lastRun[name];
        if (last !== undefined && frame - last < wait) return false;
        lastRun[name] = frame;
        return true;
    }

    // -----------------------------------------------------------------------
    // Layer helper (Hidden on Camera = layer 19, the layer the First Person camera skips)
    // -----------------------------------------------------------------------
    function applyLayer(go: any): void {
        try {
            go.method("set_layer").invoke(hiddenOnCamera ? 19 : 0);
        } catch (e) {
            /* layer is cosmetic */
        }
    }

    // -----------------------------------------------------------------------
    // Pooled LineRenderers. Every visual family owns its pool so two enabled visuals never fight
    // over the same line objects.
    // -----------------------------------------------------------------------
    function newLine(): any {
        const lineObj = api.createObject(api.zeroVector, api.identityQuaternion, api.oneVector, 0, [0, 0, 0, 0]);
        killCollider(lineObj);
        const line = api.addComponent(lineObj, api.LineRenderer);
        try {
            line.method("get_material").invoke().method("set_shader").invoke(api.TextShader);
            line.method("set_useWorldSpace").invoke(true);
            line.method("set_positionCount").invoke(2);
            line.method("set_startWidth").invoke(0.025);
            line.method("set_endWidth").invoke(0.025);
            if (smoothLines) {
                line.method("set_numCapVertices").invoke(10);
                line.method("set_numCornerVertices").invoke(5);
            }
            applyLayer(line.method("get_gameObject").invoke());
        } catch (e) {
            log("newLine", e);
        }
        return line;
    }
    function poolGet(pool: any[], index: number): any {
        let line = pool[index];
        if (line == null) {
            line = newLine();
            pool.push(line);
        }
        try {
            const go = line.method("get_gameObject").invoke();
            if (!go.method("get_activeSelf").invoke()) go.method("SetActive").invoke(true);
        } catch (e) {}
        return line;
    }
    function drawSeg(pool: any[], used: number, a: any, b: any, color: number[]): number {
        try {
            const line = poolGet(pool, used);
            line.method("set_startColor").invoke(color);
            line.method("set_endColor").invoke(color);
            const w = lineWidth();
            line.method("set_startWidth").invoke(w);
            line.method("set_endWidth").invoke(w);
            line.method("set_positionCount").invoke(2);
            line.method("SetPosition").invoke(0, a);
            line.method("SetPosition").invoke(1, b);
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
    function poolLayer(pool: any[]): void {
        for (const line of pool) {
            try {
                applyLayer(line.method("get_gameObject").invoke());
            } catch (e) {}
        }
    }

    // -----------------------------------------------------------------------
    // Tracers (Infection / Hunt / Automatic; Casual + Nearest are wired in seralyth.ts)
    // -----------------------------------------------------------------------
    const tracerPool: any[] = [];
    function drawTracers(): void {
        if (!due("tracers")) return;
        let used = 0;
        try {
            const origin = api.getPos(api.rightHandTransform);
            const count = api.rigCount();
            for (let i = 0; i < count; i++) {
                const rig = api.rigAt(i);
                if (isNull(rig) || api.playerIsLocal(rig)) continue;
                used = drawSeg(tracerPool, used, origin, rigPos(rig), visualColor(rig));
            }
        } catch (e) {
            log("tracers", e);
        }
        poolEnd(tracerPool, used);
    }
    function clearTracers(): void {
        poolHide(tracerPool);
    }

    // -----------------------------------------------------------------------
    // Beacons: a tall vertical line through every other player (Seralyth: +-9999 on Y)
    // -----------------------------------------------------------------------
    const beaconPool: any[] = [];
    function drawBeacons(): void {
        if (!due("beacons")) return;
        let used = 0;
        try {
            const up = api.vMul(api.upVector, 500);
            const down = api.vMul(api.upVector, -500);
            const count = api.rigCount();
            for (let i = 0; i < count; i++) {
                const rig = api.rigAt(i);
                if (isNull(rig) || api.playerIsLocal(rig)) continue;
                const p = rigPos(rig);
                used = drawSeg(beaconPool, used, api.vAdd(p, up), api.vAdd(p, down), visualColor(rig));
            }
        } catch (e) {
            log("beacons", e);
        }
        poolEnd(beaconPool, used);
    }
    function clearBeacons(): void {
        poolHide(beaconPool);
    }

    // -----------------------------------------------------------------------
    // Box ESP (solid cubes; Casual Box ESP is wired in seralyth.ts)
    // -----------------------------------------------------------------------
    const boxPool: any[] = [];
    function newCube(): any {
        const cube = api.GameObject.method("CreatePrimitive").invoke(3);
        killCollider(cube);
        try {
            const mat = api.getComponent(cube, api.Renderer).method("get_material").invoke();
            mat.method("set_shader", 1).invoke(api.TextShader);
        } catch (e) {
            log("newCube", e);
        }
        applyLayer(cube);
        return cube;
    }
    function drawBoxes(): void {
        if (!due("boxes")) return;
        let used = 0;
        try {
            const count = api.rigCount();
            for (let i = 0; i < count; i++) {
                const rig = api.rigAt(i);
                if (isNull(rig) || api.playerIsLocal(rig)) continue;
                let cube = boxPool[used];
                if (cube == null) {
                    cube = newCube();
                    boxPool.push(cube);
                }
                cube.method("SetActive").invoke(true);
                const tr = api.getTransform(cube);
                tr.method("set_localScale").invoke([0.25, 0.25, 0.25]);
                tr.method("set_position").invoke(rigPos(rig));
                api.getComponent(cube, api.Renderer).method("get_material").invoke().method("set_color", 1).invoke(visualColor(rig));
                used++;
            }
        } catch (e) {
            log("boxes", e);
        }
        for (let i = used; i < boxPool.length; i++) {
            try {
                if (boxPool[i].method("get_activeSelf").invoke()) boxPool[i].method("SetActive").invoke(false);
            } catch (e) {}
        }
    }
    function clearBoxes(): void {
        for (const cube of boxPool) {
            try {
                if (cube.method("get_activeSelf").invoke()) cube.method("SetActive").invoke(false);
            } catch (e) {}
        }
    }

    // -----------------------------------------------------------------------
    // Hollow Box ESP + Wireframe ESP: 12-edge box around every other player's rig
    // -----------------------------------------------------------------------
    const CUBE_EDGES = [
        [0, 1], [2, 3], [4, 5], [6, 7],
        [0, 2], [1, 3], [4, 6], [5, 7],
        [0, 4], [1, 5], [2, 6], [3, 7]
    ];
    function boxCorners(rig: any, h: number): any[] {
        const tf = api.getTransform(rig);
        const center = api.getPos(tf);
        let right = api.cm(tf, "get_right").invoke();
        let up = api.cm(tf, "get_up").invoke();
        let fwd = api.cm(tf, "get_forward").invoke();
        right = api.vMul(right, h);
        up = api.vMul(up, h);
        fwd = api.vMul(fwd, h);
        const negRight = api.vMul(right, -1);
        const negUp = api.vMul(up, -1);
        const negFwd = api.vMul(fwd, -1);
        const xs = [negRight, right];
        const ys = [negUp, up];
        const zs = [negFwd, fwd];
        const corners: any[] = [];
        for (let i = 0; i < 8; i++) {
            let p = api.vAdd(center, xs[i & 1]);
            p = api.vAdd(p, ys[(i >> 1) & 1]);
            p = api.vAdd(p, zs[(i >> 2) & 1]);
            corners.push(p);
        }
        return corners;
    }
    function drawEdgeBoxes(pool: any[], name: string): void {
        if (!due(name)) return;
        let used = 0;
        try {
            const count = api.rigCount();
            for (let i = 0; i < count; i++) {
                const rig = api.rigAt(i);
                if (isNull(rig) || api.playerIsLocal(rig)) continue;
                const corners = boxCorners(rig, 0.4);
                const color = visualColor(rig);
                for (const edge of CUBE_EDGES) used = drawSeg(pool, used, corners[edge[0]], corners[edge[1]], color);
            }
        } catch (e) {
            log(name, e);
        }
        poolEnd(pool, used);
    }
    const hollowPool: any[] = [];
    const wirePool: any[] = [];
    function drawHollow(): void {
        drawEdgeBoxes(hollowPool, "hollow");
    }
    function clearHollow(): void {
        poolHide(hollowPool);
    }
    function drawWire(): void {
        drawEdgeBoxes(wirePool, "wire");
    }
    function clearWire(): void {
        poolHide(wirePool);
    }

    // -----------------------------------------------------------------------
    // Skeleton ESP: lines between the skinned mesh bones used by Seralyth's ESP
    // -----------------------------------------------------------------------
    const BONE_PAIRS = [
        4, 3, 5, 4, 19, 18, 20, 19, 3, 18, 21, 20, 22, 21, 25, 21, 29, 21,
        31, 29, 27, 25, 24, 22, 6, 5, 7, 6, 10, 6, 14, 6, 16, 14, 12, 10, 9, 7
    ];
    const bonePool: any[] = [];
    function drawSkeletons(): void {
        if (!due("bones")) return;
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
                const color = visualColor(rig);
                for (let k = 0; k + 1 < BONE_PAIRS.length; k += 2) {
                    const a = BONE_PAIRS[k];
                    const b = BONE_PAIRS[k + 1];
                    if (a >= n || b >= n) continue;
                    const ta = arrGet(bones, a);
                    const tb = arrGet(bones, b);
                    if (isNull(ta) || isNull(tb)) continue;
                    used = drawSeg(bonePool, used, api.getPos(ta), api.getPos(tb), color);
                }
            }
        } catch (e) {
            log("bones", e);
        }
        poolEnd(bonePool, used);
    }
    function clearSkeletons(): void {
        poolHide(bonePool);
    }

    // -----------------------------------------------------------------------
    // Breadcrumbs: small cubes dropped along every other player's path, expire after 4 s
    // (Short Breadcrumbs: 1.5 s and smaller)
    // -----------------------------------------------------------------------
    const breadPool: { obj: any; active: boolean; until: number }[] = [];
    let nextCrumbDrop = 0;
    function drawCrumbs(): void {
        if (!due("crumbs")) return;
        try {
            const now = api.getTime();
            for (const c of breadPool) {
                if (c.active && now > c.until) {
                    c.active = false;
                    try {
                        c.obj.method("SetActive").invoke(false);
                    } catch (e) {}
                }
            }
            if (now < nextCrumbDrop) return;
            nextCrumbDrop = now + 0.2;
            const life = shortBreadcrumbs ? 1.5 : 4.0;
            const size = shortBreadcrumbs ? 0.05 : 0.085;
            const count = api.rigCount();
            for (let i = 0; i < count; i++) {
                const rig = api.rigAt(i);
                if (isNull(rig) || api.playerIsLocal(rig)) continue;
                const color = visualColor(rig);
                let slot: { obj: any; active: boolean; until: number } | null = null;
                for (const c of breadPool) {
                    if (!c.active) {
                        slot = c;
                        break;
                    }
                }
                if (slot == null) {
                    if (breadPool.length >= 240) continue;
                    let obj: any = null;
                    try {
                        obj = api.createObject(api.zeroVector, api.identityQuaternion, [size, size, size], 3, color);
                        killCollider(obj);
                        applyLayer(obj);
                    } catch (e) {
                        continue;
                    }
                    if (obj == null) continue;
                    slot = { obj, active: true, until: now + life };
                    breadPool.push(slot);
                } else {
                    slot.active = true;
                    slot.until = now + life;
                    try {
                        slot.obj.method("SetActive").invoke(true);
                        api.getTransform(slot.obj).method("set_localScale").invoke([size, size, size]);
                        api.getComponent(slot.obj, api.Renderer).method("get_material").invoke().method("set_color", 1).invoke(color);
                    } catch (e) {}
                }
                try {
                    api.getTransform(slot.obj).method("set_position").invoke(rigPos(rig));
                } catch (e) {}
            }
        } catch (e) {
            log("crumbs", e);
        }
    }
    function clearCrumbs(): void {
        for (const c of breadPool) {
            c.active = false;
            try {
                c.obj.method("SetActive").invoke(false);
            } catch (e) {}
        }
    }

    // -----------------------------------------------------------------------
    // Environment: snow, weather, fog, ambience
    // -----------------------------------------------------------------------
    function toggleSnow(on: boolean): void {
        try {
            const root = api.getObject("Environment Objects/LocalObjects_Prefab/Forest/Environment/WeatherDayNight");
            if (isNull(root)) return;
            const tr = api.getTransform(root);
            for (const name of ["snow", "snow partic"]) {
                try {
                    const child = tr.method("Find").invoke(str(name));
                    if (!isNull(child)) {
                        const go = child.method("get_gameObject").invoke();
                        go.method("SetActive").invoke(on);
                    }
                } catch (e) {}
            }
        } catch (e) {
            log("snow", e);
        }
    }
    // BetterDayNightManager.WeatherType: None = 0, Raining = 1
    function setWeather(rain: boolean): void {
        try {
            const cls = api.classOrNull("BetterDayNightManager");
            if (cls == null) return;
            let inst: any = null;
            try {
                inst = cls.field("instance").value;
            } catch (e) {
                inst = cls.method("get_instance").invoke();
            }
            if (isNull(inst)) return;
            const cycle = inst.field("weatherCycle").value;
            const n = arrLen(cycle);
            for (let i = 0; i < n; i++) {
                try {
                    cycle.set(i, rain ? 1 : 0);
                } catch (e) {}
            }
        } catch (e) {
            log("weather", e);
        }
    }
    function zoneSettings(): any {
        try {
            const cls = api.classOrNull("ZoneShaderSettings");
            if (cls == null) return null;
            let inst: any = null;
            try {
                inst = cls.field("activeInstance").value;
            } catch (e) {
                inst = cls.method("get_activeInstance").invoke();
            }
            return isNull(inst) ? null : inst;
        } catch (e) {
            return null;
        }
    }
    function setFog(mode: number): void {
        // mode 0 = disable fog, 1 = enable Seralyth's orange fog, 2 = reset to the zone defaults
        try {
            const inst = zoneSettings();
            if (inst == null) return;
            if (mode === 2) {
                const cls = api.classOrNull("ZoneShaderSettings");
                const def = cls.field("defaultsInstance").value;
                if (!isNull(def)) inst.method("CopySettings", 1).invoke(def);
            } else if (mode === 0) {
                inst.method("SetGroundFogValue", 4).invoke([0, 0, 0, 0], 0, 0, 0);
            } else {
                inst.method("SetGroundFogValue", 4).invoke([0.9569, 0.6941, 0.502, 0.1216], 40, 10, 40);
            }
        } catch (e) {
            log("fog", e);
        }
    }
    const savedAmbience: { obj: any; vol: any }[] = [];
    function toggleAmbience(mute: boolean): void {
        try {
            if (mute) {
                const cls = api.classOrNull("TimeOfDayDependentAudio");
                if (cls == null) return;
                const arr = api.generic(api.Object, "FindObjectsOfType", cls).invoke();
                const n = arrLen(arr);
                for (let i = 0; i < n; i++) {
                    const o = arrGet(arr, i);
                    if (isNull(o)) continue;
                    try {
                        const vol = o.field("currentVolume").value;
                        if (vol !== 0) {
                            savedAmbience.push({ obj: o, vol });
                            o.field("currentVolume").value = 0;
                        }
                    } catch (e) {}
                }
            } else {
                for (const s of savedAmbience) {
                    try {
                        s.obj.field("currentVolume").value = s.vol;
                    } catch (e) {}
                }
                savedAmbience.length = 0;
            }
        } catch (e) {
            log("ambience", e);
        }
    }

    // -----------------------------------------------------------------------
    // Custom Skybox Color: animated HSV color on the Standard Sky material (Seralyth uses its
    // board material; on Quest the sky material color is cycled at the same pace, frame / 180)
    // -----------------------------------------------------------------------
    let skyOldMat: any = null;
    function skyRenderer(): any {
        try {
            const sky = api.getObject("Environment Objects/LocalObjects_Prefab/Standard Sky");
            if (isNull(sky)) return null;
            const r = api.getComponent(sky, api.Renderer);
            return isNull(r) ? null : r;
        } catch (e) {
            return null;
        }
    }
    function skyboxTick(): void {
        try {
            const r = skyRenderer();
            if (r == null) return;
            if (skyOldMat == null) {
                try {
                    skyOldMat = r.method("get_sharedMaterial").invoke();
                } catch (e) {
                    skyOldMat = null;
                }
            }
            const m = r.method("get_material").invoke();
            if (isNull(m)) return;
            m.method("set_color", 1).invoke(hsv(api.getFrame() / 180, 0.85, 1));
        } catch (e) {
            log("skybox", e);
        }
    }
    function skyboxReset(): void {
        try {
            const r = skyRenderer();
            if (r != null && skyOldMat != null) r.method("set_material", 1).invoke(skyOldMat);
        } catch (e) {
            log("skyboxReset", e);
        }
        skyOldMat = null;
    }

    // -----------------------------------------------------------------------
    // Leaves, cosmetics
    // -----------------------------------------------------------------------
    const hiddenLeaves: any[] = [];
    const streamerLeaves: { go: any; layer: number }[] = [];
    function leavesName(): string {
        try {
            const forest = api.getObject("Environment Objects/LocalObjects_Prefab/Forest");
            if (isNull(forest)) return "UnityTempFile";
            const tr = api.getTransform(forest);
            const n = tr.method("get_childCount").invoke();
            const groups: { [name: string]: { count: number; first: number } } = {};
            for (let i = 0; i < n; i++) {
                try {
                    const child = tr.method("GetChild").invoke(i);
                    const name = api.ilStr(child.method("get_name").invoke());
                    if (!name.startsWith("UnityTempFile")) continue;
                    const idx = child.method("GetSiblingIndex").invoke();
                    if (groups[name] == null) groups[name] = { count: 0, first: idx };
                    groups[name].count++;
                    if (idx < groups[name].first) groups[name].first = idx;
                } catch (e) {}
            }
            // Seralyth: group by name, keep groups of 3, pick the one whose first child has the highest sibling index.
            let best = "";
            let bestIdx = -1;
            for (const name of Object.keys(groups)) {
                if (groups[name].count === 3 && groups[name].first > bestIdx) {
                    best = name;
                    bestIdx = groups[name].first;
                }
            }
            return best || "UnityTempFile";
        } catch (e) {
            return "UnityTempFile";
        }
    }
    function toggleLeaves(streamer: boolean, on: boolean): void {
        try {
            if (on) {
                const target = leavesName();
                const roots = ["Environment Objects/LocalObjects_Prefab/Forest", "RankedMain/Ranked_Layout/Ranked_Forest_prefab"];
                for (const path of roots) {
                    const root = api.getObject(path);
                    if (isNull(root)) continue;
                    const tr = api.getTransform(root);
                    const n = tr.method("get_childCount").invoke();
                    for (let i = 0; i < n; i++) {
                        try {
                            const child = tr.method("GetChild").invoke(i);
                            const name = api.ilStr(child.method("get_name").invoke());
                            if (!name.includes(target)) continue;
                            const go = child.method("get_gameObject").invoke();
                            if (streamer) {
                                streamerLeaves.push({ go, layer: go.method("get_layer").invoke() });
                                go.method("set_layer").invoke(21);
                            } else {
                                hiddenLeaves.push(go);
                                go.method("SetActive").invoke(false);
                            }
                        } catch (e) {}
                    }
                }
            } else if (streamer) {
                for (const entry of streamerLeaves) {
                    try {
                        entry.go.method("set_layer").invoke(entry.layer);
                    } catch (e) {}
                }
                streamerLeaves.length = 0;
            } else {
                for (const go of hiddenLeaves) {
                    try {
                        go.method("SetActive").invoke(true);
                    } catch (e) {}
                }
                hiddenLeaves.length = 0;
            }
        } catch (e) {
            log("leaves", e);
        }
    }
    const hiddenCosmetics: any[] = [];
    function toggleCosmetics(remove: boolean): void {
        try {
            if (remove) {
                const rig = api.LocalRig;
                let headCos: any = null;
                let head: any = null;
                try {
                    const cam = rig.field("mainCamera").value;
                    headCos = cam.method("get_transform").invoke().method("Find").invoke(str("HeadCosmetics"));
                } catch (e) {}
                try {
                    head = api.getTransform(rig).method("Find").invoke(str("rig/head"));
                } catch (e) {}
                const arr = rig.field("cosmetics").value;
                const n = arrLen(arr);
                for (let i = 0; i < n; i++) {
                    const c = arrGet(arr, i);
                    if (isNull(c)) continue;
                    try {
                        if (!c.method("get_activeSelf").invoke()) continue;
                        const parent = c.method("get_transform").invoke().method("get_parent").invoke();
                        if (isNull(parent)) continue;
                        let match = false;
                        if (!isNull(headCos)) {
                            try {
                                match = parent.handle.equals(headCos.handle);
                            } catch (e) {}
                        }
                        if (!match && !isNull(head)) {
                            try {
                                match = parent.handle.equals(head.handle);
                            } catch (e) {}
                        }
                        if (!match) continue;
                        c.method("SetActive").invoke(false);
                        hiddenCosmetics.push(c);
                    } catch (e) {}
                }
            } else {
                for (const c of hiddenCosmetics) {
                    try {
                        if (!isNull(c)) c.method("SetActive").invoke(true);
                    } catch (e) {}
                }
                hiddenCosmetics.length = 0;
            }
        } catch (e) {
            log("cosmetics", e);
        }
    }

    // -----------------------------------------------------------------------
    // X-Ray while holding right trigger (hides solid renderers, restores them on release)
    // -----------------------------------------------------------------------
    let xrayHeld = false;
    let xrayList: any[] = [];
    function rendererTypeName(r: any): string {
        try {
            return String(r.class.type.name);
        } catch (e) {
            try {
                return String(r.class.name);
            } catch (e2) {
                return "";
            }
        }
    }
    function xraySetHidden(hide: boolean): void {
        if (hide === xrayHeld) return;
        xrayHeld = hide;
        try {
            if (hide) {
                const arr = api.generic(api.Object, "FindObjectsOfType", api.Renderer).invoke();
                const n = arrLen(arr);
                for (let i = 0; i < n; i++) {
                    const r = arrGet(arr, i);
                    if (isNull(r)) continue;
                    try {
                        const tn = rendererTypeName(r);
                        if (tn.indexOf("SkinnedMeshRenderer") >= 0) continue;
                        if (tn.indexOf("LineRenderer") >= 0 || tn.indexOf("TrailRenderer") >= 0) continue;
                        if (!r.method("get_enabled").invoke()) continue;
                        r.method("set_enabled").invoke(false);
                        xrayList.push(r);
                    } catch (e) {}
                }
            } else {
                for (const r of xrayList) {
                    try {
                        if (!isNull(r)) r.method("set_enabled").invoke(true);
                    } catch (e) {}
                }
                xrayList = [];
            }
        } catch (e) {
            log("xray", e);
        }
    }
    function xrayTick(): void {
        try {
            xraySetHidden(!!api.inputs().rightTrigger);
        } catch (e) {
            log("xrayTick", e);
        }
    }

    // -----------------------------------------------------------------------
    // Rig helpers: disable rig lerping, fix rig colors
    // -----------------------------------------------------------------------
    const savedLerp = new Map<string, { body: number; fingers: number }>();
    function rigGetFloat(rig: any, name: string, fallback: number): number {
        try {
            return rig.field(name).value;
        } catch (e) {}
        try {
            return rig.method("get_" + name).invoke();
        } catch (e2) {}
        return fallback;
    }
    function rigSetFloat(rig: any, name: string, value: number): boolean {
        try {
            rig.field(name).value = value;
            return true;
        } catch (e) {}
        try {
            rig.method("set_" + name, 1).invoke(value);
            return true;
        } catch (e2) {}
        return false;
    }
    function noSmoothRigs(): void {
        try {
            const count = api.rigCount();
            for (let i = 0; i < count; i++) {
                const rig = api.rigAt(i);
                if (isNull(rig) || api.playerIsLocal(rig)) continue;
                try {
                    const key = rig.handle.toString();
                    if (!savedLerp.has(key)) {
                        savedLerp.set(key, {
                            body: rigGetFloat(rig, "lerpValueBody", 2),
                            fingers: rigGetFloat(rig, "lerpValueFingers", 1)
                        });
                    }
                    rigSetFloat(rig, "lerpValueBody", 2.0);
                    rigSetFloat(rig, "lerpValueFingers", 1.0);
                } catch (e) {}
            }
        } catch (e) {
            log("noSmoothRigs", e);
        }
    }
    function reSmoothRigs(): void {
        try {
            const count = api.rigCount();
            for (let i = 0; i < count; i++) {
                const rig = api.rigAt(i);
                if (isNull(rig)) continue;
                try {
                    const s = savedLerp.get(rig.handle.toString());
                    if (s == null) continue;
                    rigSetFloat(rig, "lerpValueBody", s.body);
                    rigSetFloat(rig, "lerpValueFingers", s.fingers);
                    savedLerp.delete(rig.handle.toString());
                } catch (e) {}
            }
        } catch (e) {
            log("reSmoothRigs", e);
        }
        savedLerp.clear();
    }
    function fixRigColors(): void {
        try {
            const count = api.rigCount();
            for (let i = 0; i < count; i++) {
                const rig = api.rigAt(i);
                if (isNull(rig)) continue;
                try {
                    const skin = rig.field("mainSkin").value;
                    if (isNull(skin)) continue;
                    const shared = skin.method("get_sharedMaterial").invoke();
                    if (isNull(shared)) continue;
                    const name = api.ilStr(shared.method("get_name").invoke());
                    if (!name.includes("gorilla_body")) continue;
                    skin.method("get_material").invoke().method("set_color", 1).invoke(rigColor(rig));
                } catch (e) {}
            }
        } catch (e) {
            log("fixRigColors", e);
        }
    }

    // -----------------------------------------------------------------------
    // Draw Gun, Freeze In Background, Fake Unban Self
    // -----------------------------------------------------------------------
    function drawGunTick(): void {
        try {
            api.renderGun();
        } catch (e) {
            log("drawGun", e);
        }
    }
    function cleanupDrawGun(): void {
        try {
            api.cleanupGun();
        } catch (e) {}
    }
    function setRunInBackground(value: boolean): void {
        try {
            api.cm(api.Application, "set_runInBackground", 1).invoke(value);
        } catch (e) {
            try {
                api.fieldOf(api.Application, "runInBackground").value = value;
            } catch (e2) {
                log("runInBackground", e2);
            }
        }
    }
    function fakeUnbanSelf(): void {
        try {
            const cls = api.classOrNull("PhotonNetworkController");
            if (cls != null) {
                let inst: any = null;
                try {
                    inst = cls.field("Instance").value;
                } catch (e) {
                    inst = cls.method("get_Instance").invoke();
                }
                if (!isNull(inst)) inst.method("UpdateTriggerScreens").invoke();
            }
        } catch (e) {}
        try {
            const cls = api.classOrNull("GorillaScoreboardTotalUpdater");
            if (cls != null) {
                let inst: any = null;
                try {
                    inst = cls.field("instance").value;
                } catch (e) {
                    inst = cls.method("get_instance").invoke();
                }
                if (!isNull(inst)) inst.method("ClearOfflineFailureText").invoke();
            }
        } catch (e) {}
        try {
            for (const fieldName of ["screenText", "functionSelectText"]) {
                const comp = api.GorillaComputer.field(fieldName).value;
                if (!isNull(comp)) comp.method("DisableFailedState").invoke();
            }
        } catch (e) {}
        try {
            api.sendNotification("<color=grey>[</color><color=green>VISUALS</color><color=grey>]</color> Refreshed the online/ban screens.", true, 3);
        } catch (e) {}
    }

    // -----------------------------------------------------------------------
    // No Limb Mode + Show Pointers: spheres on the hands
    // -----------------------------------------------------------------------
    function handBall(handTransform: any, offset: number[] | null, scale: number[], color: number[]): any {
        try {
            const ball = api.createObject(api.zeroVector, api.identityQuaternion, scale, 0, color);
            killCollider(ball);
            const tr = api.getTransform(ball);
            tr.method("SetParent", 2).invoke(handTransform, false);
            tr.method("set_localPosition").invoke(offset ?? [0, 0, 0]);
            tr.method("set_localScale").invoke(scale);
            try {
                api.getComponent(ball, api.Renderer).method("get_material").invoke().method("set_shader", 1).invoke(api.UberShader);
            } catch (e) {}
            applyLayer(ball);
            return ball;
        } catch (e) {
            log("handBall", e);
            return null;
        }
    }
    let noLimbL: any = null;
    let noLimbR: any = null;
    function setMainSkinEnabled(on: boolean): void {
        try {
            const skin = api.LocalRig.field("mainSkin").value;
            if (!isNull(skin)) skin.method("set_enabled").invoke(on);
        } catch (e) {
            log("mainSkin", e);
        }
    }
    function startNoLimb(): void {
        if (noLimbL != null || noLimbR != null) return;
        noLimbL = handBall(api.getTransform(api.leftHandTransform), [0, 0, 0], [0.1, 0.1, 0.1], [1, 1, 1, 1]);
        noLimbR = handBall(api.getTransform(api.rightHandTransform), [0, 0, 0], [0.1, 0.1, 0.1], [1, 1, 1, 1]);
        setMainSkinEnabled(false);
    }
    function endNoLimb(): void {
        for (const b of [noLimbL, noLimbR]) {
            if (b != null) {
                try {
                    api.Destroy(b);
                } catch (e) {}
            }
        }
        noLimbL = null;
        noLimbR = null;
        setMainSkinEnabled(true);
    }
    let pointerL: any = null;
    let pointerR: any = null;
    function showPointers(): void {
        if (pointerL != null || pointerR != null) return;
        pointerL = handBall(api.getTransform(api.leftHandTransform), [0, 0, 0.12], [0.02, 0.02, 0.02], [0.4627, 0.0235, 0.9882, 1]);
        pointerR = handBall(api.getTransform(api.rightHandTransform), [0, 0, 0.12], [0.02, 0.02, 0.02], [0.4627, 0.0235, 0.9882, 1]);
    }
    function hidePointers(): void {
        for (const p of [pointerL, pointerR]) {
            if (p != null) {
                try {
                    api.Destroy(p);
                } catch (e) {}
            }
        }
        pointerL = null;
        pointerR = null;
    }

    // -----------------------------------------------------------------------
    // Layer refresh when Hidden on Camera changes
    // -----------------------------------------------------------------------
    function applyLayerAll(): void {
        poolLayer(tracerPool);
        poolLayer(beaconPool);
        poolLayer(hollowPool);
        poolLayer(wirePool);
        poolLayer(bonePool);
        for (const cube of boxPool) applyLayer(cube);
        for (const c of breadPool) applyLayer(c.obj);
        for (const p of [pointerL, pointerR, noLimbL, noLimbR]) {
            if (p != null) applyLayer(p);
        }
    }

    // -----------------------------------------------------------------------
    // Registration
    // -----------------------------------------------------------------------
    // ext/visuals2.ts shares the Chams off key (Visuals.DisableChams) with Infection/Hunt Skeleton
    // ESP; it calls this hook so both clear together.
    api.clearSkeletonEsp = clearSkeletons;
    function variants(keys: string[], tick: () => void, clear: () => void): void {
        for (const k of keys) api.reg(k, { tick, disable: clear });
    }

    // Tracers (the shared off lambda also clears the lines from the wired Casual/Nearest tracers).
    variants(["Visuals.InfectionTracers", "Visuals.HuntTracers", "λ:() => Visuals.AutomaticESP(Visuals.InfectionTracers, Visuals.HuntTracers, Visuals.CasualTracers)"], drawTracers, clearTracers);
    api.reg("λ:() => {Visuals.isLineRenderQueued = true;}", {
        disable: () => {
            try {
                api.disableTracers();
            } catch (e) {}
            clearTracers();
        }
    });

    // Beacons
    variants(["Visuals.CasualBeacons", "Visuals.InfectionBeacons", "Visuals.HuntBeacons", "λ:() => Visuals.AutomaticESP(Visuals.InfectionBeacons, Visuals.HuntBeacons, Visuals.CasualBeacons)"], drawBeacons, clearBeacons);
    api.reg("λ:() => Visuals.isLineRenderQueued = true", { disable: clearBeacons });

    // Box ESP (Visuals.DisableBoxESP is the shared off key; keep the wired Casual Box ESP working).
    variants(["Visuals.InfectionBoxESP", "Visuals.HuntBoxESP", "λ:() => Visuals.AutomaticESP(Visuals.InfectionBoxESP, Visuals.HuntBoxESP, Visuals.CasualBoxESP)"], drawBoxes, clearBoxes);
    api.reg("Visuals.DisableBoxESP", {
        disable: () => {
            try {
                api.disableEsp();
            } catch (e) {}
            clearBoxes();
        }
    });

    // Hollow Box ESP
    variants(["Visuals.CasualHollowBoxESP", "Visuals.HollowInfectionBoxESP", "Visuals.HollowHuntBoxESP", "λ:() => Visuals.AutomaticESP(Visuals.HollowInfectionBoxESP, Visuals.HollowHuntBoxESP, Visuals.CasualHollowBoxESP)"], drawHollow, clearHollow);
    api.reg("Visuals.DisableHollowBoxESP", { disable: clearHollow });

    // Wireframe ESP
    variants(["Visuals.CasualWireframeESP", "Visuals.InfectionWireframeESP", "Visuals.HuntWireframeESP", "λ:() => Visuals.AutomaticESP(Visuals.InfectionWireframeESP, Visuals.HuntWireframeESP, Visuals.CasualWireframeESP)"], drawWire, clearWire);
    api.reg("Visuals.DisableWireframeESP", { disable: clearWire });

    // Skeleton ESP (two of the buttons share the Chams off key in the catalog)
    variants(["Visuals.CasualSkeletonESP", "Visuals.InfectionSkeletonESP", "Visuals.HuntSkeletonESP", "λ:() => Visuals.AutomaticESP(Visuals.InfectionSkeletonESP, Visuals.HuntSkeletonESP, Visuals.CasualSkeletonESP)"], drawSkeletons, clearSkeletons);
    api.reg("Visuals.DisableSkeletonESP", { disable: clearSkeletons });
    api.reg("Visuals.DisableChams", { disable: clearSkeletons });

    // Breadcrumbs
    variants(["Visuals.CasualBreadcrumbs", "Visuals.InfectionBreadcrumbs", "Visuals.HuntBreadcrumbs", "λ:() => Visuals.AutomaticESP(Visuals.InfectionBreadcrumbs, Visuals.HuntBreadcrumbs, Visuals.CasualBreadcrumbs)"], drawCrumbs, clearCrumbs);
    api.reg("Visuals.DisableBreadcrumbs", { disable: clearCrumbs });

    // Weather / environment
    api.reg(["λ:() => Visuals.ToggleSnow(true)", "λ:() => Visuals.ToggleSnow(false)"], {
        enable: () => toggleSnow(true),
        disable: () => toggleSnow(false)
    });
    api.reg("λ:() => Visuals.WeatherChange(true)", { enable: () => setWeather(true) });
    api.reg("λ:() => Visuals.WeatherChange(false)", { enable: () => setWeather(false) });
    api.reg("Visuals.DisableFog", { enable: () => setFog(0) });
    api.reg("Visuals.EnableFog", { enable: () => setFog(1) });
    api.reg("Visuals.ResetFog", { disable: () => setFog(2) });
    api.reg("Visuals.DisableAmbience", { enable: () => toggleAmbience(true) });
    api.reg("Visuals.EnableAmbience", { disable: () => toggleAmbience(false) });
    api.reg("Visuals.CustomSkyboxColor", { tick: skyboxTick, disable: skyboxReset });
    api.reg("Visuals.UnCustomSkyboxColor", { disable: skyboxReset });

    // Leaves / cosmetics
    api.reg("Visuals.EnableRemoveLeaves", { enable: () => toggleLeaves(false, true) });
    api.reg("Visuals.DisableRemoveLeaves", { disable: () => toggleLeaves(false, false) });
    api.reg("Visuals.EnableStreamerRemoveLeaves", { enable: () => toggleLeaves(true, true) });
    api.reg("Visuals.DisableStreamerRemoveLeaves", { disable: () => toggleLeaves(true, false) });
    api.reg("Visuals.DisableCosmetics", { enable: () => toggleCosmetics(true) });
    api.reg("Visuals.EnableCosmetics", { disable: () => toggleCosmetics(false) });

    // Player visuals
    api.reg("Visuals.Xray", { tick: xrayTick, disable: () => xraySetHidden(false) });
    api.reg("Visuals.NoSmoothRigs", { enable: noSmoothRigs, tick: noSmoothRigs, disable: reSmoothRigs });
    api.reg("Visuals.ReSmoothRigs", { disable: reSmoothRigs });
    api.reg("Visuals.FixRigColors", { enable: fixRigColors });
    api.reg("Visuals.DrawGun", { tick: drawGunTick, disable: cleanupDrawGun });
    api.reg("Visuals.DisableDrawGun", { disable: cleanupDrawGun });
    api.reg("Visuals.NoLimbMode", { enable: startNoLimb, disable: endNoLimb });
    api.reg("Visuals.StartNoLimb", { enable: startNoLimb });
    api.reg("Visuals.EndNoLimb", { disable: endNoLimb });
    api.reg("Visuals.ShowButtonColliders", { enable: showPointers });
    api.reg("Visuals.HideButtonColliders", { disable: hidePointers });
    api.reg("Visuals.FakeUnbanSelf", { click: fakeUnbanSelf });
    api.reg(["λ:() => Application.runInBackground = false", "λ:() => Application.runInBackground = true"], {
        enable: () => setRunInBackground(false),
        disable: () => setRunInBackground(true)
    });

    // Visual Settings
    api.reg(["λ:() => Visuals.PerformanceVisuals = true", "λ:() => Visuals.PerformanceVisuals = false"], {
        enable: () => {
            performanceVisuals = true;
        },
        disable: () => {
            performanceVisuals = false;
        }
    });
    api.reg("Change Performance Visuals Step", {
        cycle: (dir: number) => {
            perfStepIndex = Math.max(1, Math.min(10, perfStepIndex + (dir < 0 ? -1 : 1)));
        },
        text: () => `${(perfStepIndex / 10).toFixed(1)}s`
    });
    api.reg("Short Breadcrumbs", {
        enable: () => {
            shortBreadcrumbs = true;
        },
        disable: () => {
            shortBreadcrumbs = false;
        }
    });
    api.reg("Follow Player Colors", {
        enable: () => {
            followPlayerColors = true;
        },
        disable: () => {
            followPlayerColors = false;
        }
    });
    api.reg("Follow Menu Theme", {
        enable: () => {
            followMenuTheme = true;
        },
        disable: () => {
            followMenuTheme = false;
        }
    });
    api.reg("Transparent Theme", {
        enable: () => {
            transparentTheme = true;
        },
        disable: () => {
            transparentTheme = false;
        }
    });
    api.reg("Thin Tracers", {
        enable: () => {
            thinTracers = true;
        },
        disable: () => {
            thinTracers = false;
        }
    });
    api.reg("Hidden on Camera", {
        enable: () => {
            hiddenOnCamera = true;
            applyLayerAll();
        },
        disable: () => {
            hiddenOnCamera = false;
            applyLayerAll();
        }
    });
    api.reg(["λ:() => smoothLines = true", "λ:() => smoothLines = false"], {
        enable: () => {
            smoothLines = true;
        },
        disable: () => {
            smoothLines = false;
        }
    });
}
