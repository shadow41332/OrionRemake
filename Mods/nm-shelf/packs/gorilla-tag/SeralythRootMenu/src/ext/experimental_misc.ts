// Extension module: Experimental Mods, Internal Mods, Mod Givers, Patreon Mods, Settings, Plugin Settings.
// Owner: agent "experimental-misc".
//
// Wired here (all local, no network admin commands):
//   - Better FPS Boost            (Experimental.BetterFPSBoost) - swaps every non-menu UberShader material
//                                 for a fresh single-color material, puts the old ones back on disable.
//   - Info Screen                 (Settings.Debug)             - live FPS / ping / room / players / name in the
//                                 notification line (the Quest port has no temporary category UI).
//   - Donate Button               (button text)               - Patreon notice; click again within 8 s to open it.
//   - Safe Restart Game           (Experimental.SafeRestartGame) - saves room + position in PlayerPrefs and quits the
//                                 game after 6 s; turn it on again after the restart to rejoin the room and teleport back.
//   - Get Sound Data              (Experimental.DumpSoundData) - writes SoundData.txt from GTPlayer.materialData.
//   - Get Cosmetic Data           (Experimental.DumpCosmeticData) - writes CosmeticData.txt from allCosmetics.
//   - Get Decryptable Cosmetic Data (Experimental.DecryptableCosmeticData) - writes DecryptableCosmeticData.txt.
//   - Get RPC Data                (Experimental.DumpRPCData)   - writes RPCData.txt from the Photon RpcList.
//   - Copy Custom Gamemode Script (Experimental.CopyCustomGamemodeScript) - Quest has no clipboard, so the Lua
//                                 script is saved to CustomGamemodeScript.lua (or the C# warning is shown).
//   - Copy Custom Map ID          (Experimental.CopyCustomMapID) - shows the current custom map ID in the notice.
//
// Not wired (left unregistered on purpose): Search / Update / Accept / Decline prompt (no search keyboard or
// updater on Quest; Category Settings is wired in ext/settings3.ts), Fix Broken Buttons (the generated Quest catalog has
// no runtime-added duplicate buttons and modules cannot see the catalog), Disorganize Menu (needs core menu
// order access), Reload Plugins (no plugin loader), the 5 Mod Givers (they send admin console commands to
// other players), No Patreon Indicator (sends an admin console command to other players).
import { ExtApi } from "./api";

export function install(api: ExtApi): void {
    const err = (where: string, e: any) => {
        try {
            api.logError("ext:" + where, e);
        } catch (e2) {
            /* ignore */
        }
    };

    function isNullObj(o: any): boolean {
        if (o == null) return true;
        try {
            if (o.handle == null) return false; // plain JS value (string / number / boolean)
            return !!o.handle.isNull();
        } catch (e) {
            return true;
        }
    }

    // IL2CPP arrays and lists: real JS arrays have a numeric length; wrapped ones use get_Length / get_Item.
    function toArray(arr: any): any[] {
        const out: any[] = [];
        if (isNullObj(arr)) return out;
        try {
            let n = 0;
            if (typeof arr.length === "number") n = arr.length;
            else n = api.cm(arr, "get_Length").invoke();
            for (let i = 0; i < n; i++) {
                const v = typeof arr.get === "function" ? arr.get(i) : api.cm(arr, "get_Item", 1).invoke(i);
                out.push(v);
            }
        } catch (e) {
            /* not iterable */
        }
        return out;
    }

    // Reads a struct/object field by name, with a property getter fallback.
    function readField(obj: any, name: string): any {
        try {
            return obj.field(name).value;
        } catch (e) {
            /* try getter */
        }
        try {
            return api.cm(obj, "get_" + name).invoke();
        } catch (e) {
            return null;
        }
    }

    function gameDataDir(): string {
        try {
            return api.ilStr(api.Application.method("get_persistentDataPath").invoke());
        } catch (e) {
            /* try field */
        }
        try {
            return api.ilStr(api.Application.field("persistentDataPath").value);
        } catch (e) {
            return "";
        }
    }

    // Writes a text file into the game's private data folder (Quest has no clipboard) and returns its
    // full path. Throws when the file cannot be written.
    function writeDataFile(name: string, text: string): string {
        const dir = gameDataDir();
        const full = (dir ? dir + "/" : "") + name;
        const fileCls = api.Il2Cpp.corlib.class("System.IO.File");
        fileCls.method("WriteAllText", 2).invoke(api.Il2Cpp.string(full), api.Il2Cpp.string(text));
        return full;
    }

    function dumpData(label: string, name: string, build: () => string): void {
        let text = "";
        try {
            text = build();
        } catch (e) {
            err("read " + name, e);
            api.sendNotification(
                `<color=grey>[</color><color=red>ERROR</color><color=grey>]</color> Could not read the game data for ${name}.`,
                true,
                6
            );
            return;
        }
        try {
            const path = writeDataFile(name, text);
            api.sendNotification(
                `<color=grey>[</color><color=green>${label}</color><color=grey>]</color> Saved ${name} (${text.length} chars) to ${path}`,
                true,
                8
            );
        } catch (e) {
            err("write " + name, e);
            api.sendNotification(
                `<color=grey>[</color><color=red>ERROR</color><color=grey>]</color> Could not write ${name}: ${e}`,
                true,
                8
            );
        }
    }

    // -----------------------------------------------------------------------
    // Better FPS Boost: replace every UberShader material (except the menu's own) with a fresh
    // single-color material. The old materials are kept and restored when the toggle goes off.
    // -----------------------------------------------------------------------
    const fpsOld: any[][] = [];

    function restoreFpsMaterials(): void {
        const list = fpsOld.splice(0, fpsOld.length);
        for (const pair of list) {
            try {
                api.cm(pair[0], "set_material", 1).invoke(pair[1]);
            } catch (e) {
                /* renderer was destroyed */
            }
        }
    }

    function findRenderers(): any[] {
        try {
            const arr = api.generic(api.Resources, "FindObjectsOfTypeAll", api.Renderer).invoke();
            const list = toArray(arr);
            if (list.length > 0) return list;
        } catch (e) {
            /* fall back to Object.FindObjectsOfType */
        }
        try {
            return toArray(api.Object.method("FindObjectsOfType").inflate(api.Renderer).invoke());
        } catch (e) {
            return [];
        }
    }

    function isMenuRenderer(renderer: any): boolean {
        try {
            const mt = api.getMenuTransform();
            if (isNullObj(mt)) return false;
            const t = api.getTransform(renderer);
            if (isNullObj(t)) return false;
            return !!api.cm(t, "IsChildOf", 1).invoke(mt);
        } catch (e) {
            return false;
        }
    }

    function enableBetterFps(): void {
        try {
            restoreFpsMaterials();
            const renderers = findRenderers();
            let swapped = 0;
            for (const r of renderers) {
                try {
                    if (isNullObj(r)) continue;
                    try {
                        if (api.cm(r, "get_enabled").invoke() === false) continue;
                    } catch (e) {
                        /* enabled getter unavailable: still process */
                    }
                    if (isMenuRenderer(r)) continue;
                    const mat = api.cm(r, "get_material").invoke();
                    if (isNullObj(mat)) continue;
                    const shader = api.cm(mat, "get_shader").invoke();
                    if (isNullObj(shader)) continue;
                    const shaderName = api.ilStr(api.cm(shader, "get_name").invoke());
                    if (shaderName !== "GorillaTag/UberShader") continue;
                    const replacement = api.Material.new();
                    api.Material.method("CreateWithShader").invoke(replacement, api.UberShader);
                    try {
                        api.cm(replacement, "set_color", 1).invoke(api.cm(mat, "get_color").invoke());
                    } catch (e) {
                        /* keep the default white color */
                    }
                    api.cm(r, "set_material", 1).invoke(replacement);
                    fpsOld.push([r, mat]);
                    swapped++;
                } catch (e) {
                    /* skip this renderer */
                }
            }
            api.sendNotification(
                `<color=grey>[</color><color=green>FPS BOOST</color><color=grey>]</color> Simplified ${swapped} materials.`,
                false,
                4
            );
        } catch (e) {
            err("better fps boost", e);
        }
    }

    api.reg("Experimental.BetterFPSBoost", { enable: enableBetterFps, disable: restoreFpsMaterials });

    // -----------------------------------------------------------------------
    // Info Screen: live game information in the notification line (refreshed 3x a second).
    // -----------------------------------------------------------------------
    let infoOn = false;

    function photonInRoom(): boolean {
        try {
            return !!api.cm(api.NetworkSystem, "get_InRoom").invoke();
        } catch (e) {
            /* try PhotonNetwork */
        }
        try {
            return !!api.cm(api.PhotonNetwork, "get_InRoom").invoke();
        } catch (e) {
            return false;
        }
    }

    function currentRoomName(): string {
        try {
            const room = api.PhotonNetwork.method("get_CurrentRoom").invoke();
            if (!isNullObj(room)) return api.ilStr(api.cm(room, "get_Name").invoke());
        } catch (e) {
            /* not in a room */
        }
        return "";
    }

    function infoText(): string {
        const parts: string[] = [];
        try {
            const dt = api.getDeltaTime();
            if (dt > 0.0001) parts.push("<b>" + Math.round(1 / dt) + "</b> FPS");
        } catch (e) {
            /* skip */
        }
        try {
            parts.push("<b>" + api.cm(api.PhotonNetwork, "GetPing").invoke() + "</b> Ping");
        } catch (e) {
            /* skip */
        }
        if (photonInRoom()) {
            const room = currentRoomName();
            if (room !== "") parts.push("Room: " + room);
            try {
                parts.push("<b>" + toArray(api.PhotonNetwork.method("get_PlayerList").invoke()).length + "</b> Players");
            } catch (e) {
                /* skip */
            }
            try {
                if (api.cm(api.PhotonNetwork, "get_IsMasterClient").invoke()) parts.push("<color=red>Master</color>");
            } catch (e) {
                /* skip */
            }
        } else {
            parts.push("Not in a room");
        }
        try {
            const lp = api.PhotonNetwork.method("get_LocalPlayer").invoke();
            if (!isNullObj(lp)) {
                const nick = api.ilStr(api.cm(lp, "get_NickName").invoke());
                if (nick !== "") parts.push("Name: " + nick);
            }
        } catch (e) {
            /* skip */
        }
        return "<color=grey>[</color><color=blue>INFO</color><color=grey>]</color> Seralyth 5.0.1 | " + parts.join(" | ");
    }

    api.reg("Settings.Debug", {
        enable: () => {
            try {
                infoOn = true;
                api.sendNotification(infoText(), false, 2);
            } catch (e) {
                err("info screen enable", e);
            }
        },
        tick: () => {
            if (!infoOn) return;
            if (api.getFrame() % 20 !== 0) return;
            try {
                api.sendNotification(infoText(), false, 2);
            } catch (e) {
                err("info screen tick", e);
            }
        },
        disable: () => {
            infoOn = false;
            try {
                api.sendNotification("", false, 0.01);
            } catch (e) {
                /* ignore */
            }
        }
    });

    // -----------------------------------------------------------------------
    // Donate Button: Patreon notice. A second click within 8 seconds opens the page
    // (the C# version asks through Prompt(); the Quest port uses two clicks like other prompts).
    // -----------------------------------------------------------------------
    let donateUntil = 0;
    api.reg("Donate Button", {
        click: () => {
            try {
                const now = api.getTime();
                if (now < donateUntil) {
                    donateUntil = 0;
                    api.openURL("https://patreon.com/Seralyth");
                    api.sendNotification(
                        "<color=grey>[</color><color=purple>PATREON</color><color=grey>]</color> Opening patreon.com/Seralyth in your browser.",
                        true,
                        6
                    );
                    return;
                }
                donateUntil = now + 8;
                api.sendNotification(
                    "<color=grey>[</color><color=purple>PATREON</color><color=grey>]</color> If you like this menu and want to support it, join our Patreon: <b>patreon.com/Seralyth</b>. Click Donate Button again to open it.",
                    true,
                    8
                );
            } catch (e) {
                err("donate", e);
            }
        }
    });

    // -----------------------------------------------------------------------
    // Safe Restart Game: Seralyth.Experimental.SafeRestartGame
    //   1st run: save the current room code and position in PlayerPrefs, then quit the game after 6 s.
    //   After the restart: enable the button again -> rejoin that room, then teleport to the saved position.
    // -----------------------------------------------------------------------
    const SAFE_KEY = "seralyth_safe_restart";
    let srPhase = 0; // 0 off, 1 quit countdown, 2 restoring, 3 done
    let srQuitAt = 0;
    let srData: any = null;
    let srStart = 0;
    let srJoined = false;

    function readSafeData(): any {
        try {
            const raw = api.ilStr(
                api.PlayerPrefs.method("GetString", 2).invoke(api.Il2Cpp.string(SAFE_KEY), api.Il2Cpp.string(""))
            );
            if (raw && raw.length > 0) return JSON.parse(raw);
        } catch (e) {
            /* no saved data */
        }
        return null;
    }

    function writeSafeData(data: any): void {
        api.PlayerPrefs.method("SetString", 2).invoke(api.Il2Cpp.string(SAFE_KEY), api.Il2Cpp.string(JSON.stringify(data)));
        api.PlayerPrefs.method("Save").invoke();
    }

    function clearSafeData(): void {
        try {
            writeSafeData(null);
        } catch (e) {
            /* ignore */
        }
    }

    api.reg("Experimental.SafeRestartGame", {
        enable: () => {
            try {
                const saved = readSafeData();
                if (saved != null && typeof saved.x === "number" && typeof saved.y === "number" && typeof saved.z === "number") {
                    srData = saved;
                    srPhase = 2;
                    srStart = api.getTime();
                    srJoined = false;
                    api.sendNotification(
                        "<color=grey>[</color><color=yellow>RESTART</color><color=grey>]</color> Returning to your saved room and position...",
                        false,
                        6
                    );
                    return;
                }
                const pos = api.getPos(api.getTransform(api.GTPlayer));
                const room = currentRoomName() || api.getLastRoomCode() || "";
                writeSafeData({
                    room: room,
                    x: pos.field("x").value,
                    y: pos.field("y").value,
                    z: pos.field("z").value
                });
                srPhase = 1;
                srQuitAt = api.getTime() + 6;
                api.sendNotification(
                    "<color=grey>[</color><color=green>RESTART</color><color=grey>]</color> Saved your room and position. Gorilla Tag closes in 6 seconds. Open the game and the menu again, then turn on Safe Restart Game to return.",
                    false,
                    8
                );
            } catch (e) {
                err("safe restart enable", e);
            }
        },
        tick: () => {
            try {
                if (srPhase === 1) {
                    if (api.getTime() >= srQuitAt) {
                        srPhase = 3;
                        api.Application.method("Quit").invoke();
                    }
                } else if (srPhase === 2) {
                    if (api.getFrame() % 10 !== 0) return;
                    const now = api.getTime();
                    const elapsed = now - srStart;
                    const room = srData && srData.room ? String(srData.room) : "";
                    if (!srJoined && elapsed > 1.5) {
                        srJoined = true;
                        if (room !== "" && !photonInRoom()) api.queueRoomJoin(room);
                    }
                    if (elapsed <= 3) return;
                    if (room === "" || photonInRoom()) {
                        api.teleportPlayer(api.vAdd(api.zeroVector, [srData.x, srData.y, srData.z]));
                        clearSafeData();
                        srPhase = 3;
                        api.sendNotification(
                            "<color=grey>[</color><color=green>SUCCESS</color><color=grey>]</color> Restarted game with information.",
                            true,
                            6
                        );
                    } else if (elapsed > 30) {
                        srPhase = 3;
                        api.sendNotification(
                            `<color=grey>[</color><color=red>ERROR</color><color=grey>]</color> Could not rejoin room <b>${room}</b>. The saved room and position are kept; turn Safe Restart Game off and on to try again.`,
                            true,
                            8
                        );
                    }
                }
            } catch (e) {
                err("safe restart tick", e);
            }
        },
        disable: () => {
            srPhase = 0;
        }
    });

    // -----------------------------------------------------------------------
    // Data dumps (Seralyth.Experimental.Dump* / DecryptableCosmeticData)
    // -----------------------------------------------------------------------
    const DUMP_FOOTER = ["====================================", "Text file generated with Seralyth Menu"];

    function buildSoundData(): string {
        const lines: string[] = ["Handtap Sound Data", "(from GorillaLocomotion.GTPlayer.Instance.materialData)"];
        const data = toArray(readField(api.GTPlayer, "materialData"));
        if (data.length === 0) throw new Error("materialData is empty or missing");
        for (let i = 0; i < data.length; i++) {
            try {
                const md = data[i];
                const matName = api.ilStr(readField(md, "matName"));
                const slide = readField(md, "slidePercent");
                let audioName = "none";
                try {
                    const audio = readField(md, "audio");
                    if (!isNullObj(audio)) audioName = api.ilStr(api.cm(audio, "get_name").invoke());
                } catch (e) {
                    audioName = "none";
                }
                lines.push("====================================");
                lines.push(i + " ; " + matName + " ; " + slide + "% ; " + audioName);
            } catch (e) {
                lines.push("Failed to log sound");
            }
        }
        lines.push(...DUMP_FOOTER);
        return lines.join("\n");
    }

    function cosmeticsInstance(): any {
        for (const clsName of ["CosmeticsController", "GorillaNetworking.CosmeticsController"]) {
            const cc = api.classOrNull(clsName);
            if (cc == null) continue;
            try {
                const inst = cc.field("instance").value;
                if (!isNullObj(inst)) return inst;
            } catch (e) {
                /* try next name */
            }
        }
        return null;
    }

    function allCosmetics(): any[] {
        const inst = cosmeticsInstance();
        if (inst == null) throw new Error("CosmeticsController instance not found");
        const items = toArray(readField(inst, "allCosmetics"));
        if (items.length === 0) throw new Error("allCosmetics is empty or missing");
        return items;
    }

    function buildCosmeticData(): string {
        const items = allCosmetics();
        const lines: string[] = ["Cosmetic Data", "(from CosmeticsController.instance.allCosmetics)"];
        for (const hat of items) {
            try {
                const itemName = api.ilStr(readField(hat, "itemName"));
                const displayName = api.ilStr(readField(hat, "displayName"));
                const overrideName = api.ilStr(readField(hat, "overrideDisplayName"));
                const cost = readField(hat, "cost");
                const canTryOn = readField(hat, "canTryOn");
                lines.push("====================================");
                lines.push(
                    itemName + " ; " + displayName + " (override " + overrideName + ") ; " + cost + "SR ; canTryOn = " + canTryOn
                );
            } catch (e) {
                lines.push("Failed to log hat");
            }
        }
        lines.push(...DUMP_FOOTER);
        return lines.join("\n");
    }

    function buildDecryptableCosmeticData(): string {
        const items = allCosmetics();
        const lines: string[] = [];
        for (const hat of items) {
            try {
                const itemName = api.ilStr(readField(hat, "itemName"));
                const overrideName = api.ilStr(readField(hat, "overrideDisplayName"));
                const cost = readField(hat, "cost");
                lines.push(itemName + ";;" + overrideName + ";;" + cost);
            } catch (e) {
                /* skip hat */
            }
        }
        if (lines.length === 0) throw new Error("no cosmetic items could be read");
        return lines.join("\n") + "\n";
    }

    function buildRpcData(): string {
        let settings: any = null;
        try {
            settings = api.cm(api.PhotonNetwork, "get_PhotonServerSettings").invoke();
        } catch (e) {
            /* try field */
        }
        if (isNullObj(settings)) {
            try {
                settings = api.PhotonNetwork.field("PhotonServerSettings").value;
            } catch (e) {
                settings = null;
            }
        }
        if (isNullObj(settings)) throw new Error("PhotonServerSettings not found");
        const names = toArray(readField(settings, "RpcList"))
            .map((v) => api.ilStr(v))
            .filter((s) => s !== "");
        if (names.length === 0) throw new Error("RpcList is empty or missing");
        const lines: string[] = ["RPC Data", "(from PhotonNetwork.PhotonServerSettings.RpcList)"];
        for (let i = 0; i < names.length; i++) {
            lines.push("====================================");
            lines.push(i + " ; " + names[i]);
        }
        lines.push(...DUMP_FOOTER);
        return lines.join("\n");
    }

    api.reg("Experimental.DumpSoundData", {
        click: () => dumpData("SOUND DATA", "SoundData.txt", buildSoundData)
    });
    api.reg("Experimental.DumpCosmeticData", {
        click: () => dumpData("COSMETIC DATA", "CosmeticData.txt", buildCosmeticData)
    });
    api.reg("Experimental.DecryptableCosmeticData", {
        click: () => dumpData("COSMETIC DATA", "DecryptableCosmeticData.txt", buildDecryptableCosmeticData)
    });
    api.reg("Experimental.DumpRPCData", {
        click: () => dumpData("RPC DATA", "RPCData.txt", buildRpcData)
    });

    // -----------------------------------------------------------------------
    // Custom map helpers: Copy Custom Gamemode Script / Copy Custom Map ID.
    // Quest has no system clipboard, so the script is saved to a file and the map ID is shown
    // in the notification (the C# version also prints the ID there before copying it).
    // -----------------------------------------------------------------------
    function customGamemodeScript(): string {
        for (const name of ["CustomGameMode", "GorillaTagScripts.VirtualStumpCustomMaps.CustomGameMode"]) {
            const cls = api.classOrNull(name);
            if (cls == null) continue;
            try {
                const s = cls.field("LuaScript").value;
                if (s != null) return api.ilStr(s);
            } catch (e) {
                /* try getter */
            }
            try {
                const s = api.cm(cls, "get_LuaScript").invoke();
                if (s != null) return api.ilStr(s);
            } catch (e) {
                /* try next name */
            }
        }
        return "";
    }

    api.reg("Experimental.CopyCustomGamemodeScript", {
        click: () => {
            try {
                const script = customGamemodeScript();
                if (script === "") {
                    api.sendNotification(
                        "<color=grey>[</color><color=yellow>WARNING</color><color=grey>]</color> This map does not have a Lua script.",
                        true,
                        5
                    );
                    return;
                }
                try {
                    const path = writeDataFile("CustomGamemodeScript.lua", script);
                    api.sendNotification(
                        `<color=grey>[</color><color=green>SUCCESS</color><color=grey>]</color> Saved map script (${script.length} chars) to ${path} (Quest has no clipboard).`,
                        true,
                        8
                    );
                } catch (e) {
                    err("write gamemode script", e);
                    api.sendNotification(
                        `<color=grey>[</color><color=yellow>WARNING</color><color=grey>]</color> Map script found (${script.length} chars), but the file could not be written.`,
                        true,
                        6
                    );
                }
            } catch (e) {
                err("gamemode script", e);
            }
        }
    });

    function customMapId(): string {
        for (const name of ["CustomMapManager", "GorillaTagScripts.VirtualStumpCustomMaps.CustomMapManager"]) {
            const cls = api.classOrNull(name);
            if (cls == null) continue;
            let modId: any = null;
            try {
                modId = cls.field("currentRoomMapModId").value;
            } catch (e) {
                continue;
            }
            if (isNullObj(modId)) continue;
            let idObj: any = null;
            try {
                idObj = modId.field("_id").value;
            } catch (e) {
                continue;
            }
            if (isNullObj(idObj)) continue;
            try {
                return api.ilStr(api.cm(idObj, "ToString").invoke());
            } catch (e) {
                /* maybe a plain string */
            }
            try {
                return api.ilStr(idObj);
            } catch (e) {
                /* try next name */
            }
        }
        return "";
    }

    api.reg("Experimental.CopyCustomMapID", {
        click: () => {
            try {
                const id = customMapId();
                if (id === "" || id === "0") {
                    api.sendNotification(
                        "<color=grey>[</color><color=yellow>WARNING</color><color=grey>]</color> No custom map ID found. Join a custom map first.",
                        true,
                        5
                    );
                } else {
                    api.sendNotification(
                        `<color=grey>[</color><color=green>SUCCESS</color><color=grey>]</color> Map ID: <b>${id}</b>`,
                        true,
                        10
                    );
                }
            } catch (e) {
                err("map id", e);
            }
        }
    });
}
