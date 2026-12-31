// Extension module: remaining settings rows + threshold visualizers for tag / anti-report ranges.
// Owner: agent "settings2". See ./api.ts for the API.
//
// What is real in this module (all local, client-side visuals, same calls as Seralyth's
// Visuals.Visualize):
//   - "Visualize Tag Aura": translucent flat cylinder around your body, sized by the tag aura
//     distance. With "Prettier Visualize" on it is red, and green while the aura would tag
//     someone (you are tagged and an untagged player is inside the range) - the same rule as
//     Mods/Advantages.cs TagAura().
//   - "Visualize Tag Reach": two flat discs on your hands, sized by the tag reach distance.
//   - "Visualize Anti Report" (key Safety.VisualizeAntiReport): translucent red sphere at your own
//     scoreboard report button, sized by the anti-report distance (Safety.VisualizeAntiReport).
//   - "ctaRange" (shown as "Change Tag Aura Range"): Short / Normal / Far / Maximum =
//     0.777 / 1.666 / 3 / 5.5 m (default Normal, same as Seralyth).
//   - "ctrRange" (shown as "Change Tag Reach Distance"): Unnoticable / Normal / Far / Maximum =
//     0.3 / 0.5 / 1 / 3 m (default Unnoticable, same as Seralyth).
//   - "Change Anti Report Distance": Default / Large / Massive = 0.35 / 0.7 / 1.5 m.
//   - "Prettier Visualize": red / green coloring for the tag aura visualizer.
// The range settings are stored in the shared tagRange object (seralyth.ts) and drive both the
// visualizers here and the tag mods: Tag Aura / Grip Tag Aura / Tag Aura Gun / Tag Aura All read
// tagRange.auraIndex (ext/safety_important.ts) and Tag Reach reads tagRange.reachIndex, the same
// way Seralyth's ApplyTagAuraRange / ApplyTagReachDistance set Advantages.tagAuraDistance /
// tagReachDistance.
//
// Left unregistered on purpose (the system each button configures does not exist in this port):
//   Fun Settings: bugs / blocks / entities / name-cycle delay settings (no critter, block or
//     name-cycle system in this module), quest score / ranked tier / ELO / badge spoofs (not
//     real), tinnitus (loud audio, no audio clip playback), Target FOV (PC camera only),
//     Knockback Multiplication Amount (needs the unported Multiply Knockback Harmony patches).
//   Keybind / Rebind Settings, Macros: no keybind, rebind or macro system in this port.
//   Friend / Soundboard / Patreon / Plugin / Settings / Sound Library: no friend, soundboard
//   (.ogg playback), Patreon indicator, plugin, category-settings or sound-library system.
//   Voice Changers: needs Seralyth's own Photon Voice processors (MicPitchShifter / VoiceManager),
//     which cannot be created through the IL2CPP bridge.
//   Internal Mods / Experimental leftovers: search, prompt and updater have no UI; "Fix Broken
//     Buttons" / "Disorganize Menu" would need to reorder the catalog inside seralyth.ts.
//   Safety Settings: FPS / ping spoofs, anti-cheat report patches, smart anti report (Photon
//     event hook) and anti mute are patch / network level; only the two visualizer settings are real.
//   Room / Detected / Overpowered Settings: room creation, reconnect delay (fixed in
//     seralyth.ts), modded gamemode switching, isolating players and kick / lag options are not
//     available here (and kick / lag options are griefing).
//   Mod Givers: admin console network commands, not available here.
//   Projectile leftovers: Blind / Lag / Nuke and player bring / push rows are griefing; the NSFW
//     rows and Anti Report [Snowball Fling] are skipped; the 4 Projectile Settings leftovers
//     belong to the local shooter in ext/settings_misc.ts (not networked), which this module
//     cannot reach.
import { ExtApi } from "./api";

const TAG_AURA_NAMES = ["Short", "Normal", "Far", "Maximum"];
const TAG_AURA_DISTANCES = [0.777, 1.666, 3, 5.5];
const TAG_REACH_NAMES = ["Unnoticable", "Normal", "Far", "Maximum"];
const TAG_REACH_DISTANCES = [0.3, 0.5, 1, 3];
const ANTI_REPORT_NAMES = ["Default", "Large", "Massive"];
const ANTI_REPORT_DISTANCES = [0.35, 0.7, 1.5];

// Visuals.Visualize colors (alpha 0.1). Seralyth uses the live menu background color when
// "Prettier Visualize" is off; the live theme color is not exposed to ext modules, so this uses
// Seralyth's default background color (118, 6, 252) like ext/visuals.ts does.
const VIS_BG = [118 / 255, 6 / 255, 252 / 255, 0.1];
const VIS_RED = [1, 0, 0, 0.1];
const VIS_GREEN = [0, 1, 0, 0.1];

// UnityEngine.PrimitiveType
const PRIM_SPHERE = 0;
const PRIM_CYLINDER = 2;

const SCOREBOARD_CLASS_NAMES = [
    "GorillaTagScripts.GorillaScoreboardTotalUpdater",
    "GorillaScoreboardTotalUpdater",
    "GorillaGameModes.GorillaScoreboardTotalUpdater",
    "GorillaNetworking.GorillaScoreboardTotalUpdater"
];

export function install(api: ExtApi): void {
    // -----------------------------------------------------------------------
    // Small helpers
    // -----------------------------------------------------------------------
    function log(where: string, e: any): void {
        try {
            api.logError("settings2:" + where, e);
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
    function handleStr(p: any): string {
        try {
            return p != null && p.handle != null ? String(p.handle) : "";
        } catch (e) {
            return "";
        }
    }
    function readVec(v: any): number[] {
        return [v.field("x").value, v.field("y").value, v.field("z").value];
    }
    function wrapIndex(value: number, length: number): number {
        return ((value % length) + length) % length;
    }

    // -----------------------------------------------------------------------
    // State (defaults are Seralyth's: Normal aura, Unnoticable reach, Default anti-report)
    // -----------------------------------------------------------------------
    // Shared with the tag mods (seralyth.ts tagRange); fallback keeps the standalone defaults.
    const sharedRange: any = api.tagRange ?? { auraIndex: 1, reachIndex: 0 };
    function rangeIndex(key: string, length: number, fallback: number): number {
        const v = sharedRange[key];
        if (typeof v !== "number") return fallback;
        return ((v % length) + length) % length;
    }
    let antiReportIndex = 0;
    let visTagAura = false;
    let visTagReach = false;
    let visAntiReport = false;
    let prettierVis = false;

    // -----------------------------------------------------------------------
    // Pooled visualizer objects (one per shown shape; hidden when the toggle is off)
    // -----------------------------------------------------------------------
    interface Vis {
        go: any;
        t: any;
        mat: any;
        shown: boolean;
        colorKey: string;
    }
    const visMap: { [key: string]: Vis } = {};

    function makeVis(key: string, primitiveType: number): Vis | null {
        try {
            const go = api.createObject(api.zeroVector, api.identityQuaternion, [0.1, 0.1, 0.1], primitiveType, [1, 1, 1, 1]);
            // CreatePrimitive adds a collider; disable and destroy it at once so the visualizer
            // never pushes the player or anything else.
            try {
                const col = api.getComponent(go, api.Collider);
                if (!isNull(col)) {
                    try {
                        api.cm(col, "set_enabled", 1).invoke(false);
                    } catch (e) {
                        /* ignore */
                    }
                    api.Destroy(col);
                }
            } catch (e) {
                /* collider cleanup is best effort */
            }
            const renderer = api.getComponent(go, api.Renderer);
            const mat = api.cm(renderer, "get_material").invoke();
            go.method("SetActive").invoke(false);
            const v: Vis = { go, t: api.getTransform(go), mat, shown: false, colorKey: "" };
            visMap[key] = v;
            return v;
        } catch (e) {
            log("create:" + key, e);
            return null;
        }
    }

    function showVis(key: string, primitiveType: number, pos: number[], scale: number[], color: number[]): void {
        let v = visMap[key];
        if (v == null) {
            v = makeVis(key, primitiveType);
            if (v == null) return;
        }
        try {
            if (!v.shown) {
                v.go.method("SetActive").invoke(true);
                v.shown = true;
            }
            api.cm(v.t, "set_position", 1).invoke([pos[0], pos[1], pos[2]]);
            api.cm(v.t, "set_localScale", 1).invoke([scale[0], scale[1], scale[2]]);
            const ck = color[0] + "," + color[1] + "," + color[2] + "," + color[3];
            if (v.colorKey !== ck) {
                v.colorKey = ck;
                api.cm(v.mat, "set_color", 1).invoke(color);
            }
        } catch (e) {
            log("show:" + key, e);
            // The object was destroyed (for example by a scene change): build a new one next frame.
            delete visMap[key];
        }
    }

    function hideVis(key: string): void {
        const v = visMap[key];
        if (v == null || !v.shown) return;
        try {
            v.go.method("SetActive").invoke(false);
            v.shown = false;
        } catch (e) {
            delete visMap[key];
        }
    }

    // -----------------------------------------------------------------------
    // Game-mode helpers (same fields / rules as GameModeUtilities.cs and safety_important.ts)
    // -----------------------------------------------------------------------
    function localPlayer(): any {
        try {
            return api.cm(api.NetworkSystem, "get_LocalPlayer", 1).invoke();
        } catch (e) {
            /* fall through */
        }
        try {
            return api.fieldOf(api.NetworkSystem, "LocalPlayer").value;
        } catch (e2) {
            return null;
        }
    }

    let gmClass: any = null;
    let gmTried = false;
    function gameManager(): any {
        try {
            if (!gmTried) {
                gmTried = true;
                for (const n of ["GorillaGameModes.GorillaGameManager", "GorillaGameManager"]) {
                    const c = tryAssemblyClass(n);
                    if (c != null) {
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

    function tryAssemblyClass(name: string): any {
        try {
            const c = api.classIn("Assembly-CSharp", name);
            if (c != null) return c;
        } catch (e) {
            /* not in this build */
        }
        return null;
    }

    // InfectedList(): currentIt in "currently tag" modes, else the currentInfected list.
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
        } catch (e) {
            /* not in an infection / ghost / freeze mode */
        }
        return out;
    }

    function rigTagged(rig: any, infected: any[]): boolean {
        if (rig == null || infected.length === 0) return false;
        let creator: any = null;
        try {
            creator = api.cm(rig, "get_Creator", 1).invoke();
        } catch (e) {
            return false;
        }
        const h = handleStr(creator);
        if (h === "") return false;
        for (const p of infected) if (handleStr(p) === h) return true;
        return false;
    }

    function localIsTagged(): boolean {
        const h = handleStr(localPlayer());
        if (h === "") return false;
        const infected = infectedPlayers();
        for (const p of infected) if (handleStr(p) === h) return true;
        return false;
    }

    // Advantages.TagAura color rule: green while the aura would tag someone (local player tagged,
    // an untagged player inside the aura distance), red otherwise.
    function auraWouldTag(dist: number, localRigPos: any): boolean {
        if (!localIsTagged()) return false;
        let count = 0;
        try {
            count = api.rigCount();
        } catch (e) {
            return false;
        }
        const infected = infectedPlayers();
        for (let i = 0; i < count; i++) {
            let rig: any = null;
            try {
                rig = api.rigAt(i);
            } catch (e) {
                continue;
            }
            if (rig == null || api.playerIsLocal(rig)) continue;
            if (rigTagged(rig, infected)) continue;
            try {
                // VRRigExtensions.Distance(rig, otherRig) = distance between the two rig transforms.
                if (api.vDist(api.getPos(api.getTransform(rig)), localRigPos) < dist) return true;
            } catch (e) {
                /* rig not ready */
            }
        }
        return false;
    }

    // -----------------------------------------------------------------------
    // Anti-report visualizer: red sphere at the local player's scoreboard report button
    // (GorillaScoreboardTotalUpdater.allScoreboardLines -> line.reportButton.gameObject.transform)
    // -----------------------------------------------------------------------
    let sbClass: any = null;
    let sbTried = false;
    function scoreboardClass(): any {
        if (sbTried) return sbClass;
        sbTried = true;
        for (const n of SCOREBOARD_CLASS_NAMES) {
            const c = tryAssemblyClass(n);
            if (c != null) {
                sbClass = c;
                break;
            }
        }
        return sbClass;
    }

    function ownReportButtonPos(): number[] | null {
        const cls = scoreboardClass();
        if (cls == null) return null;
        let lines: any = null;
        try {
            lines = api.fieldOf(cls, "allScoreboardLines").value;
        } catch (e) {
            try {
                lines = api.cm(cls, "get_allScoreboardLines").invoke();
            } catch (e2) {
                return null;
            }
        }
        if (lines == null) return null;
        const lh = handleStr(localPlayer());
        if (lh === "") return null;
        const n = lines.method("get_Count").invoke();
        for (let i = 0; i < n; i++) {
            try {
                const line = lines.method("get_Item").invoke(i);
                if (line == null) continue;
                let lp: any = null;
                try {
                    lp = api.fieldOf(line, "linePlayer").value;
                } catch (e) {
                    lp = api.cm(line, "get_linePlayer").invoke();
                }
                if (handleStr(lp) !== lh) continue;
                let report: any = null;
                try {
                    report = api.fieldOf(line, "reportButton").value;
                } catch (e) {
                    report = api.cm(line, "get_reportButton").invoke();
                }
                if (isNull(report)) return null;
                const tr = api.getTransform(report);
                if (tr == null) return null;
                return readVec(api.getPos(tr));
            } catch (e) {
                /* try the next scoreboard line */
            }
        }
        return null;
    }

    // -----------------------------------------------------------------------
    // Shared per-frame tick: runs once a frame no matter how many visualizers are on.
    // -----------------------------------------------------------------------
    let lastTickFrame = -1;
    function visTick(): void {
        const frame = api.getFrame();
        if (frame === lastTickFrame) return;
        lastTickFrame = frame;
        try {
            if (visTagAura) {
                const localPos = api.getPos(api.getTransform(api.bodyCollider));
                const d = TAG_AURA_DISTANCES[rangeIndex("auraIndex", TAG_AURA_DISTANCES.length, 1)];
                let color = VIS_BG;
                if (prettierVis) color = auraWouldTag(d, localPos) ? VIS_GREEN : VIS_RED;
                // PrimitiveType.Cylinder, flat disc: scale (d, 0.01, d) like Advantages.TagAura.
                showVis("aura", PRIM_CYLINDER, readVec(localPos), [d, 0.01, d], color);
            } else hideVis("aura");

            if (visTagReach) {
                const d = TAG_REACH_DISTANCES[rangeIndex("reachIndex", TAG_REACH_DISTANCES.length, 0)];
                const lp = readVec(api.getPos(api.leftHandTransform));
                const rp = readVec(api.getPos(api.rightHandTransform));
                // PrimitiveType.Sphere, flat discs: scale (d, 0.01, d) on both hands.
                showVis("reachL", PRIM_SPHERE, lp, [d, 0.01, d], VIS_BG);
                showVis("reachR", PRIM_SPHERE, rp, [d, 0.01, d], VIS_BG);
            } else {
                hideVis("reachL");
                hideVis("reachR");
            }

            if (visAntiReport) {
                const p = ownReportButtonPos();
                if (p != null) {
                    const t = ANTI_REPORT_DISTANCES[antiReportIndex];
                    showVis("report", PRIM_SPHERE, p, [t, t, t], VIS_RED);
                } else hideVis("report");
            } else hideVis("report");
        } catch (e) {
            log("tick", e);
        }
    }

    // -----------------------------------------------------------------------
    // Registrations (keys copied from seralyth_buttons.ts)
    // -----------------------------------------------------------------------
    api.reg("Visualize Tag Aura", {
        enable: () => (visTagAura = true),
        disable: () => {
            visTagAura = false;
            hideVis("aura");
        },
        tick: visTick
    });
    api.reg("Visualize Tag Reach", {
        enable: () => (visTagReach = true),
        disable: () => {
            visTagReach = false;
            hideVis("reachL");
            hideVis("reachR");
        },
        tick: visTick
    });
    api.reg("Safety.VisualizeAntiReport", {
        enable: () => (visAntiReport = true),
        disable: () => {
            visAntiReport = false;
            hideVis("report");
        },
        tick: visTick
    });
    api.reg("Prettier Visualize", {
        enable: () => (prettierVis = true),
        disable: () => (prettierVis = false)
    });

    api.reg("ctaRange", {
        cycle: (dir: number) => {
            sharedRange.auraIndex = wrapIndex(rangeIndex("auraIndex", TAG_AURA_NAMES.length, 1) + dir, TAG_AURA_NAMES.length);
        },
        text: () => TAG_AURA_NAMES[rangeIndex("auraIndex", TAG_AURA_NAMES.length, 1)]
    });
    api.reg("ctrRange", {
        cycle: (dir: number) => {
            sharedRange.reachIndex = wrapIndex(rangeIndex("reachIndex", TAG_REACH_NAMES.length, 0) + dir, TAG_REACH_NAMES.length);
        },
        text: () => TAG_REACH_NAMES[rangeIndex("reachIndex", TAG_REACH_NAMES.length, 0)]
    });
    api.reg("Change Anti Report Distance", {
        cycle: (dir: number) => {
            antiReportIndex = wrapIndex(antiReportIndex + dir, ANTI_REPORT_NAMES.length);
        },
        text: () => ANTI_REPORT_NAMES[antiReportIndex]
    });
}
