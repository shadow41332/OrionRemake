// Safety Mods category: the defensive Quest-side buttons only.
//
// Wired here:
//   Anti Crash        local position / velocity sanity check: restores the last safe position when the
//                     game reports NaN, out-of-bounds or extreme-speed values (first half of the PC patch)
//   Anti Kick         auto-rejoin the last room when the game drops out of the room unexpectedly
//                     (Quest adaptation: the PC override-serialization patch does not exist here)
//   Steam Detector    scans the other rigs' owned cosmetics for the Steam "S. FIRST LOGIN" badge and
//                     announces Steam players once per player
//
// Left unregistered (harmful, spoofing, report evasion or patch-only on PC):
//   Anti Ban Crash, Anti Name Ban, Anti Stump Kick, Anti Content Creator, Bypass Automod,
//   Bypass Mod Checkers, Bypass Cosmetic Check, Spoof Platform, Anti Predictions,
//   Anti Report [Disconnect/Reconnect/Join Random/Oculus/Anti Cheat/Notify/Overlay],
//   Show Anti Cheat Reports [Self/All], Change Identity (+ Normal/Custom/on Disconnect variants),
//   FPS Spoof, Ping Spoof, Name Spoof, Color Spoof, Disable Anti Telemetry.
import { ExtApi } from "./api";

export function install(api: ExtApi): void {
    function log(where: string, e: any): void {
        api.logError("safety3 " + where, e);
    }
    function isNull(o: any): boolean {
        try {
            return o == null || o.handle == null || o.handle.isNull();
        } catch (e) {
            return o == null;
        }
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
    function notify(msg: string): void {
        try {
            api.sendNotification(msg, true, 4);
        } catch (e) {
            /* notice is cosmetic */
        }
    }
    function vec3(x: number, y: number, z: number): any {
        try {
            return api.Vector3.new(x, y, z);
        } catch (e) {
            return [x, y, z];
        }
    }
    function numOf(v: any, field: string): number {
        try {
            return Number(v.field(field).value);
        } catch (e) {
            try {
                return Number(v[field]);
            } catch (e2) {
                return NaN;
            }
        }
    }

    // -----------------------------------------------------------------------
    // Anti Crash: recover from NaN / out-of-bounds position or extreme velocity
    // -----------------------------------------------------------------------
    let crashNext = 0;
    let lastSafe: number[] | null = null;
    // The catalog toggle has on/off keys only; the def is also registered under the button text so
    // resolveAll() attaches tick (it reads tick from the button key or the button text only).
    api.reg(["Anti Crash", "λ:() => AntiCrashPatches.enabled = true", "λ:() => AntiCrashPatches.enabled = false"], {
        enable: () => {
            lastSafe = null;
            crashNext = 0;
        },
        tick: () => {
            try {
                const t = now();
                if (t < crashNext) return;
                crashNext = t + 0.1;
                const gt = api.getTransform(api.GTPlayer);
                if (isNull(gt)) return;
                const p = api.getPos(gt);
                const x = numOf(p, "x");
                const y = numOf(p, "y");
                const z = numOf(p, "z");
                let speed = 0;
                try {
                    const v = api.getVel();
                    const vx = numOf(v, "x");
                    const vy = numOf(v, "y");
                    const vz = numOf(v, "z");
                    speed = Math.sqrt(vx * vx + vy * vy + vz * vz);
                } catch (e) {
                    speed = 0;
                }
                const bad =
                    !isFinite(x) || !isFinite(y) || !isFinite(z) || !isFinite(speed) || Math.abs(x) > 5000 || Math.abs(y) > 5000 || Math.abs(z) > 5000 || speed > 150;
                if (!bad) {
                    if (Math.abs(x) < 1000 && Math.abs(y) < 1000 && Math.abs(z) < 1000 && speed < 50) lastSafe = [x, y, z];
                    return;
                }
                // No safe sample yet: wait for one instead of guessing a teleport target.
                if (lastSafe == null) return;
                api.teleportPlayer(vec3(lastSafe[0], lastSafe[1], lastSafe[2]));
                try {
                    api.setVel(api.zeroVector);
                } catch (e2) {}
                notify("<color=grey>[</color><color=yellow>ANTI CRASH</color><color=grey>]</color> Restored your last safe position.");
            } catch (e3) {
                log("antiCrash", e3);
            }
        },
        disable: () => {
            lastSafe = null;
        }
    });

    // -----------------------------------------------------------------------
    // Anti Kick: auto-rejoin the last room after an unexpected drop
    // -----------------------------------------------------------------------
    let wasInRoom = false;
    let leaveAt = 0;
    let lastRejoin = 0;
    function inRoom(): boolean {
        try {
            return !!api.cm(api.NetworkSystem, "get_InRoom").invoke();
        } catch (e) {
            return false;
        }
    }
    api.reg(["Anti Kick", "Experimental.OnlySerializeNecessary", "λ:() => SerializePatch.OverrideSerialization = null"], {
        enable: () => {
            wasInRoom = inRoom();
            leaveAt = 0;
            lastRejoin = 0;
        },
        tick: () => {
            try {
                const t = now();
                const inside = inRoom();
                // The port's own Disconnect / join queue marks deliberate room changes; do not undo them.
                let deliberate = false;
                try {
                    deliberate = !!api.isDeliberateLeave();
                } catch (e) {
                    deliberate = false;
                }
                if (deliberate) {
                    leaveAt = 0;
                    wasInRoom = inside;
                    return;
                }
                if (wasInRoom && !inside && leaveAt === 0) leaveAt = t;
                if (inside) leaveAt = 0;
                // Wait 2 s so a normal room change can settle, then try once per 8 s.
                if (leaveAt > 0 && t - leaveAt > 2 && t - leaveAt < 8 && t - lastRejoin > 8) {
                    const code = api.getLastRoomCode();
                    leaveAt = 0;
                    if (code) {
                        lastRejoin = t;
                        api.queueRoomJoin(code);
                        notify(`<color=grey>[</color><color=yellow>ANTI KICK</color><color=grey>]</color> Rejoining ${code}...`);
                    }
                }
                wasInRoom = inside;
            } catch (e) {
                log("antiKick", e);
            }
        },
        disable: () => {
            wasInRoom = false;
            leaveAt = 0;
            lastRejoin = 0;
        }
    });

    // -----------------------------------------------------------------------
    // Steam Detector: announce other players that wear the Steam first-login badge
    // -----------------------------------------------------------------------
    let platNext = 0;
    let seenSteam: { [k: string]: boolean } = {};
    function nickOf(rig: any): string {
        try {
            const c = api.cm(rig, "get_Creator").invoke();
            if (!isNull(c)) {
                const n = api.ilStr(api.cm(c, "get_NickName").invoke());
                if (n) return n;
            }
        } catch (e) {}
        return "Player";
    }
    function isSteam(rig: any): boolean {
        try {
            const owned = rig.field("_playerOwnedCosmetics").value;
            const n = arrLen(owned);
            for (let i = 0; i < n; i++) {
                const s = api.ilStr(arrGet(owned, i)) || "";
                if (s.indexOf("S. FIRST LOGIN") >= 0) return true;
            }
        } catch (e) {}
        return false;
    }
    api.reg("Important.SteamDetector", {
        tick: () => {
            try {
                const t = now();
                if (t < platNext) return;
                platNext = t + 1.5;
                const count = api.rigCount();
                for (let i = 0; i < count; i++) {
                    const rig = api.rigAt(i);
                    if (isNull(rig) || api.playerIsLocal(rig)) continue;
                    let key = "";
                    try {
                        key = String(rig.handle);
                    } catch (e) {
                        continue;
                    }
                    if (!isSteam(rig)) {
                        delete seenSteam[key];
                        continue;
                    }
                    if (seenSteam[key]) continue;
                    seenSteam[key] = true;
                    notify(`<color=grey>[</color><color=orange>STEAM</color><color=grey>]</color> ${nickOf(rig)} is on Steam.`);
                }
            } catch (e2) {
                log("steamDetector", e2);
            }
        },
        disable: () => {
            seenSteam = {};
        }
    });
}
