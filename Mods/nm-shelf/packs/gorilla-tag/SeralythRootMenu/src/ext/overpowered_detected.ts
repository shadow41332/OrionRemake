// Extension module: Overpowered Mods + Detected Mods (safe, non-griefing subset only).
//
// Almost every button in these two categories is a network attack on other players (lag, crash,
// kick, ban, mute, destroy/ghost rigs, force gamemodes, anti-cheat bypass) or a Guardian-mode
// exploit. Those are intentionally NOT implemented here. The one safe, local mod in these
// categories is Transparent Rig, which Seralyth implements as:
//   VRRig.LocalRig.bodyRenderer.SetGameModeBodyType(GorillaBodyType.Invisible / .Default)
//   VRRig.LocalRig.SetInvisibleToLocalPlayer(true / false)
// This module ports exactly that on the local rig.
import { ExtApi } from "./api";

export function install(api: ExtApi): void {
    let transparentWarned = false;
    let transparentEnumClass: any = null;
    let transparentEnumChecked = false;

    // GorillaBodyType lives in Assembly-CSharp; try the plain name first, then namespaced ones.
    function bodyTypeClass(): any {
        if (!transparentEnumChecked) {
            transparentEnumChecked = true;
            for (const name of ["GorillaBodyType", "GorillaTag.GorillaBodyType", "GorillaGameModes.GorillaBodyType"]) {
                try {
                    const cls = api.classOrNull(name);
                    if (cls != null) {
                        // Must be an enum with the two members we need.
                        cls.field("Invisible");
                        cls.field("Default");
                        transparentEnumClass = cls;
                        break;
                    }
                } catch (e) {
                    /* try the next candidate name */
                }
            }
        }
        return transparentEnumClass;
    }

    function applyTransparent(on: boolean): void {
        try {
            const rig = api.LocalRig;
            if (rig == null) return;
            // Local side: hide/show your own rig in your own view.
            try {
                api.cm(rig, "SetInvisibleToLocalPlayer", 1).invoke(on);
            } catch (e) {
                api.logError("transparent rig local", e);
            }
            // Game mode body type: makes the body renderer invisible (same call as Seralyth).
            try {
                const enumCls = bodyTypeClass();
                if (enumCls != null) {
                    const bodyRenderer = api.fieldOf(rig, "bodyRenderer").value;
                    if (bodyRenderer != null) {
                        const value = enumCls.field(on ? "Invisible" : "Default").value;
                        if (typeof value === "number") api.cm(bodyRenderer, "SetGameModeBodyType", 1).invoke(value);
                    }
                }
            } catch (e) {
                api.logError("transparent rig body", e);
            }
        } catch (e) {
            api.logError("transparent rig", e);
        }
    }

    api.reg(["Overpowered.TransparentRig", "λ:() => Overpowered.SetTransparent(false)"], {
        enable: () => {
            if (!transparentWarned) {
                transparentWarned = true;
                api.sendNotification(
                    "<color=grey>[</color><color=red>WARNING</color><color=grey>]</color> This mod can not make yourself visible again for other players, even when turned off. You must rejoin the room with the mod off.",
                    true,
                    15
                );
            }
            applyTransparent(true);
        },
        disable: () => applyTransparent(false)
    });
}
