// Extension module: Master Mods + Admin Mods (safe, self-only subset).
//
// In Seralyth these two categories are host-only powers: they go through Seralyth's own network
// console (kick/crash/freeze/mute/notify other players, "isusing" menu-user detection, admin
// lockdowns) or through master-client RPCs / game-mode managers (GorillaGuardianManager,
// Ghost Reactor GRPlayer state, InfectionLavaController, building blocks, Paintbrawl, monsters).
// None of those systems exist in this runtime, and the player-targeting ones are griefing tools,
// so they are left unregistered on purpose.
//
// Only the two self-only buttons are wired, both one-click buttons in the catalog:
//   - Vibrate Self: vibrates both controllers (Seralyth sends itself the RoomSystem
//     "JoinedTaggedTime" status effect, which makes the player's controllers vibrate).
//   - Slow Self: stops your horizontal movement at once (Seralyth sends itself the RoomSystem
//     "TaggedTime" status effect, which tag-freezes the player for a moment; a timed freeze needs
//     the master-client RoomSystem network event, so this is the local one-shot part).
import { ExtApi } from "./api";

const VIBRATE_AMPLITUDE = 1.0;
const VIBRATE_DURATION = 1.5; // seconds > 0

function vibrate(api: ExtApi, left: boolean, amplitude: number, duration: number): void {
    try {
        api.cm(api.GorillaTagger, "StartVibration").invoke(left, amplitude, duration);
    } catch (e) {
        /* the device may not expose controller vibration */
    }
}

export function install(api: ExtApi): void {
    api.reg("Overpowered.VibrateSelf", {
        click: () => {
            try {
                vibrate(api, false, VIBRATE_AMPLITUDE, VIBRATE_DURATION);
                vibrate(api, true, VIBRATE_AMPLITUDE, VIBRATE_DURATION);
            } catch (e) {
                api.logError("VibrateSelf", e);
            }
        }
    });

    api.reg("Overpowered.SlowSelf", {
        click: () => {
            try {
                const v = api.getVel();
                api.setVel([0, v.field("y").value, 0]);
            } catch (e) {
                api.logError("SlowSelf", e);
            }
        }
    });
}
