// Extension module: Safety Mods, Important Mods, Advantage Mods, Main leftovers, Macros.
// Owner: agent "safety-important". See ./api.ts for the API.
//
// Implemented as real Quest-side logic where the runtime allows it (self/local effects, tag
// helpers, scene objects, game field switches). Patch-only mods (Harmony patches, Photon
// serialization overrides, spoofs, PC-only features, macros and anything that would grief other
// players) stay unregistered.
import { ExtApi } from "./api";

// ---------------------------------------------------------------------------
// Shared helpers
// ---------------------------------------------------------------------------
function handleStr(p: any): string {
    try {
        return p != null && p.handle != null ? String(p.handle) : "";
    } catch (e) {
        return "";
    }
}

function localPlayer(api: ExtApi): any {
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

function inRoom(api: ExtApi): boolean {
    try {
        return !!api.cm(api.NetworkSystem, "get_InRoom", 1).invoke();
    } catch (e) {
        return false;
    }
}

// GorillaGameManager.instance (GorillaGameModes.GorillaGameManager); needed for the infected list.
let gmClass: any = null;
let gmClassTried = false;
function gameManager(api: ExtApi): any {
    try {
        if (!gmClassTried) {
            gmClassTried = true;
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

// InfectedList() from Seralyth's GameModeUtilities.cs: currentIt in "currently tag" modes, else
// the currentInfected list. Returns [] outside infection-style modes.
function infectedPlayers(api: ExtApi): any[] {
    const out: any[] = [];
    const mgr = gameManager(api);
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
        /* not an infection / ghost / freeze mode */
    }
    return out;
}

function rigTagged(api: ExtApi, rig: any, infected: any[]): boolean {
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

function localIsTagged(api: ExtApi): boolean {
    const local = localPlayer(api);
    const h = handleStr(local);
    if (h === "") return false;
    const infected = infectedPlayers(api);
    for (const p of infected) if (handleStr(p) === h) return true;
    return false;
}

function tagSelf(api: ExtApi): void {
    try {
        // seralyth.ts startSelfTag: the master client adds the local player to the infected list;
        // other clients hold their rig on a tagged player's rig until the game reports the tag.
        api.startSelfTag();
    } catch (e) {
        api.logError("ext.safety_important.tagSelf", e);
    }
}

// UntagSelf: Seralyth removes the local player from the infected list when master client, else
// reconnects with "No Tag on Join". The game list is server-owned here, so the Quest port uses the
// reconnect path: clear the tag freeze and rejoin the last room.
function untagSelf(api: ExtApi): void {
    try {
        api.fieldOf(api.GTPlayer, "disableMovement").value = false;
    } catch (e) {
        /* ignore */
    }
    // Master client: RemoveInfected from GameModeUtilities.cs (drop the local player from the
    // infected list). Other clients cannot edit the server-owned list, so they rejoin the room.
    try {
        if (inRoom(api) && api.isMasterClient() && api.removeInfected(localPlayer(api))) {
            api.sendAllOutgoing();
            api.sendNotification("<color=grey>[</color><color=green>UNTAG</color><color=grey>]</color> You are no longer tagged.", true, 5);
            return;
        }
    } catch (e) {
        /* fall back to the reconnect path */
    }
    try {
        if (inRoom(api)) {
            const code = api.getLastRoomCode();
            let roomName = "";
            try {
                roomName = api.ilStr(api.PhotonNetwork.method("get_CurrentRoom").invoke().method("get_Name").invoke());
            } catch (e0) {
                roomName = "";
            }
            api.NetworkSystem.method("ReturnToSinglePlayer").invoke();
            const target = code || roomName;
            if (target) api.queueRoomJoin(target);
            api.sendNotification("<color=grey>[</color><color=green>UNTAG</color><color=grey>]</color> You are no longer tagged. Rejoining the room.", true, 5);
            return;
        }
    } catch (e) {
        api.logError("ext.safety_important.untagSelf", e);
    }
    api.sendNotification("<color=grey>[</color><color=green>UNTAG</color><color=grey>]</color> You are no longer tagged.", true, 5);
}

// ---------------------------------------------------------------------------
// Advantage Mods: tag family (uses the port's tagRig -> GameMode.ReportTag)
// ---------------------------------------------------------------------------
const TAG_AURA_DISTANCE = 1.666; // Seralyth Advantages.tagAuraDistance (Normal)
let nextAuraTime = 0;

// Seralyth TagAura / TagAuraPlayer stop while GTPlayer.Instance.disableMovement is set (tag freeze).
function movementDisabled(api: ExtApi): boolean {
    try {
        return !!api.fieldOf(api.GTPlayer, "disableMovement").value;
    } catch (e) {
        return false;
    }
}
// Aura radius from Advantage Settings "Change Tag Aura Range" (ctaRange), default Normal 1.666 m.
function auraDistance(api: ExtApi): number {
    try {
        const d = api.getTagAuraDistance();
        if (typeof d === "number" && d > 0) return d;
    } catch (e) {
        /* default */
    }
    return TAG_AURA_DISTANCE;
}

function tagAuraTick(api: ExtApi, gripOnly: boolean): void {
    try {
        if (gripOnly && !api.inputs().rightGrab) return;
        const now = api.getTime();
        if (now < nextAuraTime) return;
        if (!inRoom(api) || movementDisabled(api)) return;
        const infected = infectedPlayers(api);
        if (infected.length === 0 || !localIsTagged(api)) return;
        nextAuraTime = now + 0.35;
        const range = auraDistance(api);
        const localPos = api.getPos(api.getTransform(api.LocalRig));
        const n = api.rigCount();
        let tagged = 0;
        for (let i = 0; i < n && tagged < 2; i++) {
            const rig = api.rigAt(i);
            if (rig == null || api.playerIsLocal(rig) || rigTagged(api, rig, infected)) continue;
            if (api.vDist(api.getPos(api.getTransform(rig)), localPos) < range) {
                api.tagRig(rig);
                tagged++;
            }
        }
    } catch (e) {
        api.logError("ext.safety_important.tagAura", e);
    }
}

// Tag Aura Gun: lock the rig under the pointer, then tag untagged players near the locked rig.
let gunLockTarget: any = null;
function tagAuraGunTick(api: ExtApi): void {
    try {
        const inp = api.gunInputs();
        if (!inp.hold) {
            gunLockTarget = null;
            return;
        }
        const gun = api.renderGun();
        if (inp.shoot && gun != null && gun.ray != null) {
            const target = api.getComponentInParent(gun.ray.method("get_collider").invoke(), api.VRRig);
            if (target != null && target.handle != null && !target.handle.isNull() && !api.playerIsLocal(target)) gunLockTarget = target;
        }
        if (gunLockTarget == null) return;
        const now = api.getTime();
        if (now < nextAuraTime) return;
        if (!inRoom(api) || movementDisabled(api)) return;
        nextAuraTime = now + 0.35;
        const infected = infectedPlayers(api);
        if (!localIsTagged(api) || !rigTagged(api, gunLockTarget, infected)) return;
        const range = auraDistance(api);
        const targetPos = api.getPos(api.getTransform(gunLockTarget));
        const n = api.rigCount();
        for (let i = 0; i < n; i++) {
            const rig = api.rigAt(i);
            if (rig == null || api.playerIsLocal(rig) || rigTagged(api, rig, infected)) continue;
            if (api.vDist(api.getPos(api.getTransform(rig)), targetPos) < range) api.tagRig(rig);
        }
    } catch (e) {
        api.logError("ext.safety_important.tagAuraGun", e);
    }
}

// Tag Aura All: every tagged player gives an aura that tags untagged players near them.
function tagAuraAllTick(api: ExtApi): void {
    try {
        const now = api.getTime();
        if (now < nextAuraTime) return;
        if (!inRoom(api) || movementDisabled(api)) return;
        const infected = infectedPlayers(api);
        if (infected.length === 0 || !localIsTagged(api)) return;
        nextAuraTime = now + 0.5;
        const range = auraDistance(api);
        const n = api.rigCount();
        for (let g = 0; g < n; g++) {
            const giving = api.rigAt(g);
            if (giving == null || !rigTagged(api, giving, infected)) continue;
            const gp = api.getPos(api.getTransform(giving));
            for (let i = 0; i < n; i++) {
                const rig = api.rigAt(i);
                if (rig == null || api.playerIsLocal(rig) || rigTagged(api, rig, infected)) continue;
                if (api.vDist(api.getPos(api.getTransform(rig)), gp) < range) api.tagRig(rig);
            }
        }
    } catch (e) {
        api.logError("ext.safety_important.tagAuraAll", e);
    }
}

// Flick Tag Gun: while the pointer trigger is held, the left controller follows the pointer
// (clamped to 4 m from the body, same as Seralyth Advantages.FlickTagGun).
function flickTagGunTick(api: ExtApi): void {
    try {
        const inp = api.gunInputs();
        if (!inp.hold) return;
        const gun = api.renderGun();
        if (!inp.shoot || gun == null || gun.ray == null) return;
        const point = gun.ray.method("get_point").invoke();
        const bodyPos = api.getPos(api.getTransform(api.bodyCollider));
        let target = point;
        const d = api.vDist(point, bodyPos);
        if (d > 4) target = api.vAdd(bodyPos, api.vMul(api.vSub(point, bodyPos), 4 / d));
        const ct = api.cm(api.GTPlayer, "GetControllerTransform", 1).invoke(false);
        ct.method("get_transform").invoke().method("set_position").invoke(target);
    } catch (e) {
        api.logError("ext.safety_important.flickTagGun", e);
    }
}

// Tag Bot: tag yourself when the mode has an infected player and you are not tagged yet, then tag
// the remaining players one at a time.
let nextBotTime = 0;
function tagBotTick(api: ExtApi): void {
    try {
        const now = api.getTime();
        if (now < nextBotTime) return;
        if (!inRoom(api)) return;
        const infected = infectedPlayers(api);
        if (infected.length === 0) return;
        nextBotTime = now + 1.0;
        if (!localIsTagged(api)) {
            api.startSelfTag();
            return;
        }
        const n = api.rigCount();
        for (let i = 0; i < n; i++) {
            const rig = api.rigAt(i);
            if (rig == null || api.playerIsLocal(rig) || rigTagged(api, rig, infected)) continue;
            api.tagRig(rig);
            break;
        }
    } catch (e) {
        api.logError("ext.safety_important.tagBot", e);
    }
}

// Anti Tag: when the game tags you, untag with the reconnect path.
let nextAntiTagTime = 0;
function antiTagTick(api: ExtApi): void {
    try {
        const now = api.getTime();
        if (now < nextAntiTagTime) return;
        if (!inRoom(api)) return;
        if (!localIsTagged(api)) return;
        nextAntiTagTime = now + 2.5;
        untagSelf(api);
    } catch (e) {
        api.logError("ext.safety_important.antiTag", e);
    }
}

// Blink: local rig flickers on and off.
let blinkOn = true;
let nextBlinkTime = 0;
function blinkTick(api: ExtApi): void {
    try {
        const now = api.getTime();
        if (now < nextBlinkTime) return;
        nextBlinkTime = now + 0.15;
        blinkOn = !blinkOn;
        api.cm(api.LocalRig, "set_enabled", 1).invoke(blinkOn);
    } catch (e) {
        api.logError("ext.safety_important.blink", e);
    }
}
function blinkDisable(api: ExtApi): void {
    blinkOn = true;
    nextBlinkTime = 0;
    try {
        api.cm(api.LocalRig, "set_enabled", 1).invoke(true);
    } catch (e) {
        /* ignore */
    }
}

// ---------------------------------------------------------------------------
// Important Mods
// ---------------------------------------------------------------------------
function setActivePath(api: ExtApi, path: string, active: boolean): void {
    try {
        const go = api.getObject(path);
        if (go != null) go.method("SetActive").invoke(active);
    } catch (e) {
        api.logError("ext.safety_important.setActive", e);
    }
}

// Anti AFK: PhotonNetworkController.Instance.disableAFKKick.
function setDisableAfkKick(api: ExtApi, value: boolean): void {
    try {
        const cls = api.classOrNull("PhotonNetworkController");
        if (cls == null) return;
        let inst: any = null;
        try {
            inst = api.fieldOf(cls, "Instance").value;
        } catch (e) {
            inst = cls.method("get_Instance").invoke();
        }
        if (inst == null) return;
        try {
            api.fieldOf(inst, "disableAFKKick").value = value;
        } catch (e2) {
            api.cm(inst, "set_disableAFKKick", 1).invoke(value);
        }
    } catch (e) {
        api.logError("ext.safety_important.antiAfk", e);
    }
}

// Force Enable Hands: ConnectedControllerHandler.Instance.overrideLeft/RightEnable.
function setForceHands(api: ExtApi, enabled: boolean): void {
    try {
        let inst: any = null;
        for (const name of ["ConnectedControllerHandler", "GorillaNetworking.ConnectedControllerHandler"]) {
            const cls = api.classOrNull(name);
            if (cls == null) continue;
            try {
                inst = api.fieldOf(cls, "Instance").value;
            } catch (e) {
                inst = cls.method("get_Instance").invoke();
            }
            if (inst != null) break;
        }
        if (inst == null) return;
        try {
            api.fieldOf(inst, "overrideLeftEnable").value = enabled;
        } catch (e1) {
            /* ignore */
        }
        try {
            api.fieldOf(inst, "overrideRightEnable").value = enabled;
        } catch (e2) {
            /* ignore */
        }
        try {
            api.cm(inst, "UpdateControllerStates", 0).invoke();
        } catch (e3) {
            /* ignore */
        }
    } catch (e) {
        api.logError("ext.safety_important.forceHands", e);
    }
}

// Reauthenticate: MothershipAuthenticator.Instance.BeginLoginFlow().
function reauthenticate(api: ExtApi): void {
    try {
        const cls = api.classOrNull("MothershipAuthenticator");
        if (cls == null) return;
        let inst: any = null;
        try {
            inst = api.fieldOf(cls, "Instance").value;
        } catch (e) {
            inst = cls.method("get_Instance").invoke();
        }
        if (inst == null) return;
        api.cm(inst, "BeginLoginFlow", 0).invoke();
        api.sendNotification("<color=grey>[</color><color=green>REAUTH</color><color=grey>]</color> Login flow started.", true, 4);
    } catch (e) {
        api.logError("ext.safety_important.reauth", e);
    }
}

// ---------------------------------------------------------------------------
// Safety Mods
// ---------------------------------------------------------------------------
// No Finger Movement: zero the controller inputs on the input poller (Safety.NoFinger).
const NO_FINGER_FIELDS = [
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
let noFingerPoller: any = null;
function noFingerTick(api: ExtApi): void {
    try {
        if (noFingerPoller == null) {
            const cls = api.classOrNull("ControllerInputPoller");
            if (cls == null) return;
            noFingerPoller = api.fieldOf(cls, "instance").value;
        }
        for (let i = 0; i < NO_FINGER_FIELDS.length; i++) {
            const name = NO_FINGER_FIELDS[i];
            try {
                api.fieldOf(noFingerPoller, name).value = name.indexOf("Float") >= 0 ? 0 : false;
            } catch (e) {
                /* field missing on this build */
            }
        }
    } catch (e) {
        api.logError("ext.safety_important.noFinger", e);
    }
}

// Fake Broken Controller: disables the left hand trigger collider (catalog on/off keys).
const LEFT_HAND_TRIGGER_PATH = "Player Objects/Player VR Controller/GorillaPlayer/TurnParent/LeftHandTriggerCollider";
function setLeftHandCollider(api: ExtApi, enabled: boolean): void {
    try {
        const go = api.getObject(LEFT_HAND_TRIGGER_PATH);
        if (go == null) return;
        const col = api.getComponent(go, api.Collider);
        if (col != null) col.method("set_enabled").invoke(enabled);
    } catch (e) {
        api.logError("ext.safety_important.brokenController", e);
    }
}

// Flush RPCs: send all queued outgoing Photon commands right now (Seralyth RPCProtection()).
function flushRpcs(api: ExtApi): void {
    try {
        api.sendAllOutgoing();
        api.sendNotification("<color=grey>[</color><color=green>RPC</color><color=grey>]</color> Flushed RPCs.", true, 4);
    } catch (e) {
        api.logError("ext.safety_important.flushRpcs", e);
    }
}

// ---------------------------------------------------------------------------
// Registration
// ---------------------------------------------------------------------------
export function install(api: ExtApi): void {
    // --- Advantage Mods ---
    api.reg("Advantages.TagSelf", { click: () => tagSelf(api) });
    api.reg("Advantages.UntagSelf", { click: () => untagSelf(api) });
    api.reg("Advantages.AntiTag", { tick: () => antiTagTick(api) });
    api.reg("Advantages.DisableAntiTag", { disable: () => (nextAntiTagTime = 0) });
    api.reg("Advantages.TagAura", { tick: () => tagAuraTick(api, false) });
    api.reg("Advantages.GripTagAura", { tick: () => tagAuraTick(api, true) });
    api.reg("Advantages.TagAuraGun", {
        tick: () => tagAuraGunTick(api),
        disable: () => {
            gunLockTarget = null;
            api.cleanupGun();
        }
    });
    api.reg("Advantages.TagAuraAll", { tick: () => tagAuraAllTick(api) });
    api.reg("Advantages.FlickTagGun", {
        tick: () => flickTagGunTick(api),
        disable: () => api.cleanupGun()
    });
    api.reg("Advantages.TagBot", { tick: () => tagBotTick(api) });
    api.reg("Movement.Blink", { tick: () => blinkTick(api), disable: () => blinkDisable(api) });
    api.reg("Movement.DisableBlink", { disable: () => blinkDisable(api) });

    // --- Important Mods ---
    api.reg("λ:() => PhotonNetworkController.Instance.disableAFKKick = true", { enable: () => setDisableAfkKick(api, true) });
    api.reg("λ:() => PhotonNetworkController.Instance.disableAFKKick = false", { disable: () => setDisableAfkKick(api, false) });
    api.reg(`λ:() => GetObject("Environment Objects/TriggerZones_Prefab/ZoneTransitions_Prefab").SetActive(false)`, {
        enable: () => setActivePath(api, "Environment Objects/TriggerZones_Prefab/ZoneTransitions_Prefab", false)
    });
    api.reg(`λ:() => GetObject("Environment Objects/TriggerZones_Prefab/ZoneTransitions_Prefab").SetActive(true)`, {
        disable: () => setActivePath(api, "Environment Objects/TriggerZones_Prefab/ZoneTransitions_Prefab", true)
    });
    api.reg("λ:() => Important.ForceEnableHands()", { enable: () => setForceHands(api, true) });
    api.reg("λ:() => Important.ForceEnableHands(false)", { disable: () => setForceHands(api, false) });
    api.reg("MothershipAuthenticator.Instance.BeginLoginFlow", { click: () => reauthenticate(api) });

    // --- Safety Mods ---
    api.reg("Safety.NoFinger", { tick: () => noFingerTick(api) });
    api.reg(`λ:() => GetObject("${LEFT_HAND_TRIGGER_PATH}").GetComponent<Collider>().enabled = false`, {
        enable: () => setLeftHandCollider(api, false)
    });
    api.reg(`λ:() => GetObject("${LEFT_HAND_TRIGGER_PATH}").GetComponent<Collider>().enabled = true`, {
        disable: () => setLeftHandCollider(api, true)
    });
    api.reg("λ:RPCProtection", { click: () => flushRpcs(api) });
    api.reg("λ:() => Safety.SetGamemodeButtonActive(false)", {
        enable: () => setActivePath(api, "Environment Objects/LocalObjects_Prefab/TreeRoom/TreeRoomInteractables/UI/ModeSelector_Group", false)
    });
    api.reg("λ:() => Safety.SetGamemodeButtonActive()", {
        disable: () => setActivePath(api, "Environment Objects/LocalObjects_Prefab/TreeRoom/TreeRoomInteractables/UI/ModeSelector_Group", true)
    });
}
