// Extension module: Fun Mods leftovers (safe, feasible subset).
//
// Ported from work/Seralyth-Menu-5.0.1/Mods/Fun.cs and Mods/Important.cs. Each handler mirrors the
// C# function where this runtime allows it:
//   - Silent Hand Taps on Tag (handTapVolume 0 when tagged, 0.1 when not)
//   - Tap All Crystals [G] / Tap All Bells [G] (Tappable.OnTap(1f) on every GorillaCaveCrystal / TappableBell)
//   - Activate All Doors [G] (GhostLabButton.ButtonActivation on every button in the map)
//   - Trigger Leaf Pile Gun (moves the local rig above/below the gun point, like Fun.cs)
//   - Quest Noises [T] (RoomSystem.SendMonkePointsRedeemed(50)) and Custom Quest Score (LocalRig.SetQuestScore(69))
//   - Disable Mouth Movement (LocalRig.shouldSendSpeakingLoudness = false)
//   - Slingshot Self (activates the local slingshot object index, Fun.cs SlingshotSelf)
//   - Bug / Bat / Firefly holdables: Fast, Slow, No Respawn (ThrowableBug speeds + respawn distances),
//     Ride (teleport to the object), Become (hide the rig and drive the object), Destroy (send it far away)
//   - Auto Hit Moles / Auto Hit Hazards (Mole.OnTap on matching mole types)
//   - Open / Close Basement Door and Basement Door Spam (GTDoor "ChangeDoorState" RPC, DoorState.Opening = 5,
//     DoorState.Closing = 2; falls back to the local GTDoor.ChangeDoorState call)
//
// Left unregistered on purpose: everything that crashes, lags, kicks, blinds, mutes, reports or doxxes
// other players (confuse/tinnitus/overstimulate/shutdown headset/schizophrenic/jumpscare/nausea/LSD,
// black-white-flash screen guns, report/mute/voice mods); microphone/voice/TTS/narration; camera mods;
// spoofs; patch-hook mods (rope/glider/throw/knockback/held-projectile color/building patches);
// critter, Ghost Reactor, blaster, gadget, building-block and mole-machine content that needs game
// systems this runtime does not expose; elevator door RPCs (GRElevator.ButtonType values unknown).
import { ExtApi } from "./api";

export function install(api: ExtApi): void {
    const S = (s: string) => api.Il2Cpp.string(s);
    const now = (): number => api.getTime() as number;
    const MAX_FLOAT = 3.4028234663852886e38;

    function isNull(obj: any): boolean {
        if (obj == null) return true;
        try {
            return obj.handle != null && obj.handle.isNull && obj.handle.isNull();
        } catch (e) {
            return false;
        }
    }

    // Every active instance of a C# class (Seralyth Fun.cs GetAllType<T>).
    function findAll(className: string): any[] {
        const out: any[] = [];
        try {
            const cls = api.classOrNull(className);
            if (cls == null) return out;
            const arr = api.generic(api.Object, "FindObjectsOfType", cls).invoke();
            const n = arr.length !== undefined ? arr.length : arr.method("get_Length").invoke();
            for (let i = 0; i < n; i++) {
                const o = arr.get ? arr.get(i) : arr.method("get_Item").invoke(i);
                if (!isNull(o)) out.push(o);
            }
        } catch (e) {
            api.logError("fun_c findAll " + className, e);
        }
        return out;
    }

    // -----------------------------------------------------------------------
    // Silent Hand Taps on Tag (Fun.cs SilentHandTapsOnTag)
    // -----------------------------------------------------------------------
    let lastTapVolume = -1;
    function setHandTapVolume(v: number): void {
        try {
            api.fieldOf(api.GorillaTagger, "handTapVolume").value = v;
        } catch (e1) {
            try {
                api.cm(api.GorillaTagger, "set_handTapVolume", 1).invoke(v);
            } catch (e2) {
                api.logError("fun_c handTapVolume", e2);
            }
        }
    }
    api.reg("Fun.SilentHandTapsOnTag", {
        tick() {
            try {
                const tagged = !!api.cm(api.LocalRig, "IsTagged", 0).invoke();
                const want = tagged ? 0 : 0.1;
                if (want !== lastTapVolume) {
                    lastTapVolume = want;
                    setHandTapVolume(want);
                }
            } catch (e) {
                api.logError("fun_c silentHandTapsOnTag", e);
            }
        },
        disable() {
            lastTapVolume = -1;
        }
    });

    // -----------------------------------------------------------------------
    // Tap All Crystals [G] / Tap All Bells [G] / Activate All Doors [G]
    // (Fun.cs TapAllClass<T>: Tappable.OnTap(1f), GhostLabButton.ButtonActivation)
    // -----------------------------------------------------------------------
    let tapAllNext = 0;
    function tapAll(className: string, method: string): void {
        if (!api.inputs().rightGrab) return;
        const t = now();
        if (t < tapAllNext) return;
        tapAllNext = t + 0.25;
        for (const obj of findAll(className)) {
            try {
                api.cm(obj, method, 1).invoke(1.0);
            } catch (e1) {
                try {
                    api.cm(obj, method, 0).invoke();
                } catch (e2) {
                    /* skip one object */
                }
            }
        }
        try {
            api.sendAllOutgoing();
        } catch (e) {
            /* flush is best effort */
        }
    }
    api.reg("λ:Fun.TapAllClass<GorillaCaveCrystal>", {
        tick: () => {
            try {
                tapAll("GorillaCaveCrystal", "OnTap");
            } catch (e) {
                api.logError("fun_c tapAllCrystals", e);
            }
        }
    });
    api.reg("λ:Fun.TapAllClass<TappableBell>", {
        tick: () => {
            try {
                tapAll("TappableBell", "OnTap");
            } catch (e) {
                api.logError("fun_c tapAllBells", e);
            }
        }
    });
    let doorsNext = 0;
    api.reg("Fun.ActivateAllDoors", {
        tick: () => {
            try {
                if (!api.inputs().rightGrab) return;
                const t = now();
                if (t < doorsNext) return;
                doorsNext = t + 0.25;
                for (const button of findAll("GhostLabButton")) {
                    try {
                        api.cm(button, "ButtonActivation", 0).invoke();
                    } catch (e) {
                        /* skip one button */
                    }
                }
                try {
                    api.sendAllOutgoing();
                } catch (e) {
                    /* flush is best effort */
                }
            } catch (e) {
                api.logError("fun_c activateAllDoors", e);
            }
        }
    });

    // -----------------------------------------------------------------------
    // Trigger Leaf Pile Gun (Fun.cs TriggerLeafPileGun): hold right grip for the gun; while the
    // trigger is held the local rig jumps 10 m above and 10 m below the gun point each frame.
    // -----------------------------------------------------------------------
    api.reg("Fun.TriggerLeafPileGun", {
        tick() {
            try {
                const inp = api.inputs();
                if (!inp.rightGrab) return;
                const gun = api.renderGun();
                let pt: any = null;
                if (gun.gunPointer != null && !isNull(gun.gunPointer)) pt = api.getPos(api.getTransform(gun.gunPointer));
                else if (gun.ray != null) pt = api.cm(gun.ray, "get_point", 0).invoke();
                if (pt == null) return;
                const rigT = api.getTransform(api.LocalRig);
                if (inp.rightTrigger) {
                    const odd = api.getFrame() % 2 === 1;
                    api.cm(api.LocalRig, "set_enabled", 1).invoke(false);
                    api.cm(rigT, "set_position", 1).invoke(api.vAdd(pt, api.vMul(api.upVector, odd ? 10 : -10)));
                    api.serialize();
                    api.cm(rigT, "set_position", 1).invoke(api.vAdd(pt, api.vMul(api.upVector, odd ? 10 : 0)));
                } else {
                    api.cm(api.LocalRig, "set_enabled", 1).invoke(true);
                }
            } catch (e) {
                api.logError("fun_c leafPileGun", e);
            }
        },
        disable() {
            try {
                api.cm(api.LocalRig, "set_enabled", 1).invoke(true);
            } catch (e) {
                /* rig already gone */
            }
        }
    });

    // -----------------------------------------------------------------------
    // Quest Noises [T] (RoomSystem.SendMonkePointsRedeemed(50) while the right trigger is held)
    // and Custom Quest Score (LocalRig.SetQuestScore(69) once a second; 69 is Seralyth's default).
    // -----------------------------------------------------------------------
    let questNoiseNext = 0;
    api.reg("Fun.QuestNoises", {
        tick() {
            try {
                if (!api.inputs().rightTrigger) return;
                const t = now();
                if (t < questNoiseNext) return;
                questNoiseNext = t + 0.5;
                let roomSystem: any = null;
                try {
                    roomSystem = api.classOrNull("RoomSystem");
                } catch (e) {
                    roomSystem = null;
                }
                if (roomSystem == null) {
                    try {
                        roomSystem = api.classIn("Assembly-CSharp", "GorillaNetworking.RoomSystem");
                    } catch (e) {
                        roomSystem = null;
                    }
                }
                if (roomSystem == null) return;
                roomSystem.method("SendMonkePointsRedeemed", 1).invoke(50);
            } catch (e) {
                api.logError("fun_c questNoises", e);
            }
        }
    });
    let questScoreNext = 0;
    api.reg("Fun.CustomQuestScore", {
        tick() {
            try {
                const t = now();
                if (t < questScoreNext) return;
                questScoreNext = t + 1.0;
                // Fun Settings -> Change Custom Quest Score (ext/settings3.ts) picks the value; 69 is the default.
                const score = api.menuCtl != null && typeof api.menuCtl.customQuestScore === "number" ? api.menuCtl.customQuestScore : 69;
                api.cm(api.LocalRig, "SetQuestScore", 1).invoke(score);
            } catch (e) {
                api.logError("fun_c customQuestScore", e);
            }
        }
    });

    // -----------------------------------------------------------------------
    // Disable Mouth Movement (Important.cs DisableMouthMovement / EnableMouthMovement)
    // -----------------------------------------------------------------------
    api.reg("Important.DisableMouthMovement", {
        enable() {
            try {
                api.fieldOf(api.LocalRig, "shouldSendSpeakingLoudness").value = false;
            } catch (e) {
                api.logError("fun_c disableMouthMovement", e);
            }
        }
    });
    api.reg("Important.EnableMouthMovement", {
        disable() {
            try {
                api.fieldOf(api.LocalRig, "shouldSendSpeakingLoudness").value = true;
            } catch (e) {
                /* field missing */
            }
        }
    });

    // -----------------------------------------------------------------------
    // Slingshot Self (Fun.cs SlingshotSelf): equips the slingshot on the local rig only, or
    // removes it again (-1).
    // -----------------------------------------------------------------------
    function slingshotSelf(active: boolean): void {
        try {
            const rig = api.LocalRig;
            const sling = api.cm(rig, "GetSlingshot", 0).invoke();
            if (isNull(sling)) return;
            const index = api.fieldOf(sling, "objectIndex").value;
            api.cm(rig, "SetActiveTransferrableObjectIndex", 2).invoke(0, active ? index : -1);
            const dock = api.fieldOf(rig, "myBodyDockPositions").value;
            api.cm(dock, "RefreshTransferrableItems", 0).invoke();
        } catch (e) {
            api.logError("fun_c slingshotSelf", e);
        }
    }
    api.reg("λ:() => Fun.SlingshotSelf()", { enable: () => slingshotSelf(true) });
    api.reg("λ:() => Fun.SlingshotSelf(false)", { disable: () => slingshotSelf(false) });

    // -----------------------------------------------------------------------
    // Bug / Bat / Firefly holdables (Fun.cs GetBugObject / SetObjectSpeed / SetRespawnDistance /
    // RideObject / BecomeObject / DestroyObject).
    // -----------------------------------------------------------------------
    const OBJ_NAMES = ["Floating Bug Holdable", "Cave Bat Holdable", "Firefly"];
    const objCache: Record<string, any[]> = {};
    for (const nm of OBJ_NAMES) objCache[nm] = [];
    let objScanAt = -10;

    function refreshObjects(): void {
        const t = now();
        if (t - objScanAt < 0.5) return;
        objScanAt = t;
        for (const nm of OBJ_NAMES) objCache[nm] = [];
        for (const nm of OBJ_NAMES) {
            try {
                const go = api.getObject(nm);
                if (!isNull(go)) objCache[nm].push(go);
            } catch (e) {
                /* not found by path */
            }
        }
        try {
            const arr = api.generic(api.Object, "FindObjectsOfType", api.GameObject).invoke();
            const n = arr.length !== undefined ? arr.length : arr.method("get_Length").invoke();
            for (let i = 0; i < n; i++) {
                const go = arr.get ? arr.get(i) : arr.method("get_Item").invoke(i);
                if (go == null) continue;
                let nm = "";
                try {
                    nm = api.ilStr(go.method("get_name").invoke());
                } catch (e) {
                    continue;
                }
                for (const want of OBJ_NAMES) {
                    if ((nm === want || nm.indexOf(want + " (") === 0 || nm.indexOf(want + "(") === 0) && objCache[want].indexOf(go) < 0) objCache[want].push(go);
                }
            }
        } catch (e) {
            api.logError("fun_c object scan", e);
        }
    }
    function objectsNamed(name: string): any[] {
        refreshObjects();
        return objCache[name] || [];
    }
    let bugClass: any = null;
    let bugClassChecked = false;
    function bugOf(go: any): any {
        try {
            if (!bugClassChecked) {
                bugClassChecked = true;
                bugClass = api.classOrNull("ThrowableBug");
            }
            if (bugClass == null) return null;
            const bug = api.getComponent(go, bugClass);
            return isNull(bug) ? null : bug;
        } catch (e) {
            return null;
        }
    }
    function setObjectSpeed(name: string, speed: number): void {
        for (const go of objectsNamed(name)) {
            const bug = bugOf(go);
            if (bug == null) continue;
            try {
                api.fieldOf(bug, "maxNaturalSpeed").value = speed;
            } catch (e) {
                api.logError("fun_c maxNaturalSpeed", e);
            }
        }
    }
    function setRespawnDistance(name: string, distance: number): void {
        for (const go of objectsNamed(name)) {
            const bug = bugOf(go);
            if (bug == null) continue;
            try {
                api.fieldOf(bug, "maxDistanceFromOriginBeforeRespawn").value = distance;
            } catch (e) {
                api.logError("fun_c respawnDistanceOrigin", e);
            }
            try {
                api.fieldOf(bug, "maxDistanceFromTargetPlayerBeforeRespawn").value = distance;
            } catch (e) {
                api.logError("fun_c respawnDistancePlayer", e);
            }
        }
    }

    for (const name of OBJ_NAMES) {
        const q = `"${name}"`;

        // Fast / Slow X (Fun.SetObjectSpeed): ThrowableBug.maxNaturalSpeed, re-applied once a
        // second because a respawned object is a new instance. The shared off key restores 1.
        let fastNext = 0;
        api.reg(`λ:() => Fun.SetObjectSpeed(${q}, 5f)`, {
            enable: () => setObjectSpeed(name, 5),
            tick: () => {
                const t = now();
                if (t < fastNext) return;
                fastNext = t + 1.0;
                setObjectSpeed(name, 5);
            }
        });
        let slowNext = 0;
        api.reg(`λ:() => Fun.SetObjectSpeed(${q}, 0.1f)`, {
            enable: () => setObjectSpeed(name, 0.1),
            tick: () => {
                const t = now();
                if (t < slowNext) return;
                slowNext = t + 1.0;
                setObjectSpeed(name, 0.1);
            }
        });
        api.reg(`λ:() => Fun.SetObjectSpeed(${q})`, { disable: () => setObjectSpeed(name, 1) });

        // No Respawn X (Fun.SetRespawnDistance): float.MaxValue while on, 50 m again when off.
        let respawnNext = 0;
        api.reg(`λ:() => Fun.SetRespawnDistance(${q})`, {
            enable: () => setRespawnDistance(name, MAX_FLOAT),
            tick: () => {
                const t = now();
                if (t < respawnNext) return;
                respawnNext = t + 1.0;
                setRespawnDistance(name, MAX_FLOAT);
            }
        });
        api.reg(`λ:() => Fun.SetRespawnDistance(${q}, 50f)`, { disable: () => setRespawnDistance(name, 50) });

        // Ride X (Fun.RideObject): teleports you to the object and stops your velocity.
        api.reg(`λ:() => Fun.RideObject(${q})`, {
            click() {
                try {
                    const gos = objectsNamed(name);
                    if (gos.length === 0) return;
                    api.teleportPlayer(api.getPos(api.getTransform(gos[0])));
                    api.setVel(api.zeroVector);
                } catch (e) {
                    api.logError("fun_c rideObject", e);
                }
            }
        });

        // Destroy X (Fun.DestroyObject): sends the object to (99999, 99999, 99999).
        api.reg(`λ:() => Fun.DestroyObject(${q})`, {
            click() {
                for (const go of objectsNamed(name)) {
                    try {
                        api.cm(api.getTransform(go), "set_position", 1).invoke([99999, 99999, 99999]);
                    } catch (e) {
                        api.logError("fun_c destroyObject", e);
                    }
                }
            }
        });

        // Become X (Fun.BecomeObject): hides the local rig 99999 m below the body and drives the
        // object with your body position and head rotation. The rig is re-enabled when the object
        // is gone, when the mod is turned off, or through the catalog off key Movement.EnableRig.
        let hadTarget = false;
        api.reg(`λ:() => Fun.BecomeObject(${q})`, {
            tick() {
                try {
                    const gos = objectsNamed(name);
                    const go = gos.length > 0 ? gos[0] : null;
                    if (go != null) {
                        hadTarget = true;
                        const rig = api.LocalRig;
                        const bodyPos = api.getPos(api.getTransform(api.bodyCollider));
                        api.cm(rig, "set_enabled", 1).invoke(false);
                        api.cm(api.getTransform(rig), "set_position", 1).invoke(api.vAdd(bodyPos, api.vMul(api.downVector, 99999)));
                        const bt = api.getTransform(go);
                        api.cm(bt, "set_position", 1).invoke(bodyPos);
                        api.cm(bt, "set_rotation", 1).invoke(api.getRot(api.getTransform(api.headCollider)));
                    } else if (hadTarget) {
                        hadTarget = false;
                        api.cm(api.LocalRig, "set_enabled", 1).invoke(true);
                    }
                } catch (e) {
                    api.logError("fun_c becomeObject", e);
                }
            },
            disable() {
                hadTarget = false;
                try {
                    api.cm(api.LocalRig, "set_enabled", 1).invoke(true);
                } catch (e) {
                    /* rig already enabled */
                }
            }
        });
    }

    // -----------------------------------------------------------------------
    // Auto Hit Moles / Auto Hit Hazards (Fun.cs AutoHitMoleType): taps every Mole whose current
    // type matches (hazard or normal) while it can be tapped.
    // -----------------------------------------------------------------------
    let moleNext = 0;
    function autoHitMoleType(hazard: boolean): void {
        const t = now();
        if (t < moleNext) return;
        moleNext = t + 0.25;
        for (const mole of findAll("Mole")) {
            try {
                if (!api.cm(mole, "CanTap", 0).invoke()) continue;
                const state = api.fieldOf(mole, "randomMolePickedIndex").value;
                const types = api.fieldOf(mole, "moleTypes").value;
                const info = types.get ? types.get(state) : types.method("get_Item").invoke(state);
                const isHazard = !!api.fieldOf(info, "isHazard").value;
                if (isHazard === hazard) {
                    api.cm(mole, "OnTap", 1).invoke(1.0);
                    try {
                        api.sendAllOutgoing();
                    } catch (e) {
                        /* flush is best effort */
                    }
                }
            } catch (e) {
                /* skip this mole */
            }
        }
    }
    api.reg("λ:() => Fun.AutoHitMoleType(false)", {
        tick: () => {
            try {
                autoHitMoleType(false);
            } catch (e) {
                api.logError("fun_c autoHitMoles", e);
            }
        }
    });
    api.reg("λ:() => Fun.AutoHitMoleType(true)", {
        tick: () => {
            try {
                autoHitMoleType(true);
            } catch (e) {
                api.logError("fun_c autoHitHazards", e);
            }
        }
    });

    // -----------------------------------------------------------------------
    // Basement door (Fun.cs SetBasementDoorState / BasementDoorSpam): GTDoor Photon RPC
    // "ChangeDoorState" with DoorState.Opening (5) or DoorState.Closing (2). Falls back to the
    // local GTDoor.ChangeDoorState call when the object has no PhotonView.
    // -----------------------------------------------------------------------
    const BASEMENT_DOOR = "Environment Objects/LocalObjects_Prefab/CityToBasement/DungeonEntrance/DungeonDoor_Prefab";
    const DOOR_OPENING = 5; // GTDoor.DoorState.Opening
    const DOOR_CLOSING = 2; // GTDoor.DoorState.Closing
    let doorNext = 0;

    function setBasementDoor(open: boolean): void {
        const t = now();
        if (t < doorNext) return;
        doorNext = t + 0.1;
        const go = api.getObject(BASEMENT_DOOR);
        if (isNull(go)) return;
        const state = open ? DOOR_OPENING : DOOR_CLOSING;
        let sent = false;
        try {
            const pvCls = api.classIn("PhotonUnityNetworking", "Photon.Pun.PhotonView");
            const pv = api.getComponent(go, pvCls);
            if (!isNull(pv)) {
                const args = api.Il2Cpp.array(api.SystemObject, [state]);
                pv.method("RPC", 3)
                    .overload("System.String", "Photon.Pun.RpcTarget", "System.Object[]")
                    .invoke(S("ChangeDoorState"), 5 /* RpcTarget.AllViaServer */, args);
                sent = true;
            }
        } catch (e) {
            sent = false;
        }
        if (!sent) {
            try {
                const doorCls = api.classIn("Assembly-CSharp", "GTDoor");
                let door = api.getComponent(go, doorCls);
                if (isNull(door)) door = api.getComponentInParent(go, doorCls);
                if (!isNull(door)) api.cm(door, "ChangeDoorState", 1).invoke(state);
            } catch (e2) {
                api.logError("fun_c basementDoor", e2);
            }
        }
        try {
            api.sendAllOutgoing();
        } catch (e) {
            /* flush is best effort */
        }
    }

    // The same catalog key is a click button (Open/Close) and a toggle button (Spam Open/Close),
    // so the handler has both click and tick.
    api.reg("λ:() => Fun.SetBasementDoorState(true)", {
        click: () => {
            try {
                setBasementDoor(true);
            } catch (e) {
                api.logError("fun_c openBasementDoor", e);
            }
        },
        tick: () => {
            try {
                setBasementDoor(true);
            } catch (e) {
                api.logError("fun_c spamOpenBasementDoor", e);
            }
        }
    });
    api.reg("λ:() => Fun.SetBasementDoorState(false)", {
        click: () => {
            try {
                setBasementDoor(false);
            } catch (e) {
                api.logError("fun_c closeBasementDoor", e);
            }
        },
        tick: () => {
            try {
                setBasementDoor(false);
            } catch (e) {
                api.logError("fun_c spamCloseBasementDoor", e);
            }
        }
    });
    let doorSpamOpen = false;
    api.reg("Fun.BasementDoorSpam", {
        tick: () => {
            try {
                const t = now();
                if (t < doorNext) return;
                doorSpamOpen = !doorSpamOpen;
                doorNext = 0;
                setBasementDoor(doorSpamOpen);
            } catch (e) {
                api.logError("fun_c basementDoorSpam", e);
            }
        }
    });
}
