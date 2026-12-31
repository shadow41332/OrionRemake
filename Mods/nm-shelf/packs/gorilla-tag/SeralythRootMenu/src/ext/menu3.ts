// Extension module: Menu Settings + gun options (third pass, part of the "port 100" batch).
// Owner: agent "menu3". See ./api.ts for the ExtApi contract.
//
// Wired here (real Quest-side behavior; seralyth.ts reads api.menuCtl every frame):
//   Checkbox Buttons ............ [ ] / [x] prefix on togglable rows.
//   Disable Favorite Keybind .... grip-click no longer favorites a button.
//   Menu Toggle Button .......... the menu button opens the menu, the next press closes it.
//   Hide Settings ............... hides the Settings shortcuts and their mods in Enabled Mods.
//   Alphabetize Menu ............ sorts the buttons shown in the current category.
//   Disorganize Menu ............ moves every button into Main (Seralyth: cannot be undone).
//   Panic ....................... disables every enabled mod.
//   Unload Menu ................. confirmation click, then disables every mod and closes the menu for good.
//   Vibrant Text Colors ......... off maps <color=green>/<color=purple> to #008000/#800080.
//   Change Button Volume ........ PlayHandTapLocal volume 0..10 (default 3 -> 0.3).
//   Notification Sound on Error . plays the notification sound on <color=red>ERROR</color> notices.
//   Change Notification Sound ... notification tap sound (Default/Wood/Keyboard/Bubble/Jar/Slap).
//   Change Pointer Position ..... pointer sphere offset (4 Seralyth presets).
//   Change Character Distance ... widens the row text in X (UI Text has no character spacing).
//   Change Page Type ............ page arrow glyph style (6 styles, incl. swapped pairs).
//   Annoying Mode ............... orange board + random FUN FACT with a double hand tap.
//   Change Gun Line Quality ..... 10/25/50/100/250 line points.
//   Change Gun Variation ........ Default/Lightning/Wavy/Blocky/Zigzag/Spring/Bouncy/Audio/Bezier/Rope
//                                 (Rope falls back to a straight line: RopePhysics has no Quest equivalent).
//   Change Gun Direction ........ Default/Legacy/Laser/Finger/Face.
//   Gun Sounds / Gun Vibrations / Gun Particles / Swap Gun Hand / Small Gun Pointer /
//   Smooth Gun Pointer / Disable Gun Pointer / Disable Gun Line ... read by renderGun().
//   Disable Size Changer Buttons . the Size Changer ignores grip/trigger while on.
//   Change Menu Soundpack ....... built-in tap presets (Quest has no external sound pack files).
import { ExtApi } from "./api";

export function install(api: ExtApi) {
    const ctl = api.menuCtl;
    const wrap = (v: number, n: number) => ((v % n) + n) % n;
    const num = (v: number, n: number) => Math.max(0, Math.min(n, v | 0));

    function flagOn(name: string): () => void {
        return () => {
            try {
                ctl[name] = true;
                api.reloadMenu();
            } catch (e) {
                api.logError("menu3 " + name, e);
            }
        };
    }
    function flagOff(name: string): () => void {
        return () => {
            try {
                ctl[name] = false;
                api.reloadMenu();
            } catch (e) {
                api.logError("menu3 " + name, e);
            }
        };
    }
    // Catalog on/off key pair -> boolean field on menuCtl.
    function onOff(onKey: string, offKey: string, field: string): void {
        api.reg(onKey, { enable: flagOn(field) });
        api.reg(offKey, { disable: flagOff(field) });
    }

    // ---- Menu behavior ----
    onOff("λ:() => checkMode = true", "λ:() => checkMode = false", "checkboxButtons");
    api.reg("λ:() => Main.disableFavoritingKeybind = true", {
        enable: () => {
            ctl.allowFavoriting = false;
        }
    });
    api.reg("λ:() => Main.disableFavoritingKeybind = false", {
        disable: () => {
            ctl.allowFavoriting = true;
        }
    });
    onOff("λ:() => toggleButton = true", "λ:() => toggleButton = false", "toggleMenuButton");
    onOff("λ:() => hideSettings = true", "λ:() => hideSettings = false", "hideSettings");
    api.reg("λ:() => vibrantColors = true", { enable: flagOn("vibrantColors") });
    api.reg("λ:() => vibrantColors = false", { disable: flagOff("vibrantColors") });
    api.reg("λ:() => NotificationManager.soundOnError = true", { enable: flagOn("soundOnError") });
    api.reg("λ:() => NotificationManager.soundOnError = false", { disable: flagOff("soundOnError") });

    // Text-keyed toggles (the catalog has no action key for these).
    api.reg("Alphabetize Menu", { enable: flagOn("alphabetize"), disable: flagOff("alphabetize") });
    api.reg("Disable Size Changer Buttons", {
        enable: flagOn("sizeChangerButtonsDisabled"),
        disable: flagOff("sizeChangerButtonsDisabled")
    });

    // Annoying Mode: on key sets the flag; the shared off key clears it and restores the board color.
    api.reg("λ:() => annoyingMode = true", { enable: flagOn("annoyingMode") });
    api.reg("Settings.AnnoyingModeOff", {
        disable: () => {
            ctl.annoyingMode = false;
            api.setAnnoyingOff();
        }
    });

    // ---- One-shot buttons ----
    api.reg("Settings.DisorganizeMenu", {
        click: () => {
            try {
                ctl.disorganize();
            } catch (e) {
                api.logError("disorganize", e);
            }
        }
    });
    api.reg("Settings.Panic", {
        click: () => {
            try {
                ctl.panic();
            } catch (e) {
                api.logError("panic", e);
            }
        }
    });
    // Unload Menu: Seralyth asks for confirmation; here the first click warns and a second click within 8 s unloads.
    let unloadArmedUntil = 0;
    api.reg('λ:() => Prompt("Are you sure you want unload the menu?", UnloadMenu)', {
        click: () => {
            try {
                const now = api.getTime();
                if (now < unloadArmedUntil) {
                    unloadArmedUntil = 0;
                    ctl.unload();
                    return;
                }
                unloadArmedUntil = now + 8;
                api.sendNotification("<color=grey>[</color><color=yellow>CONFIRM</color><color=grey>]</color> Click Unload Menu again within 8 seconds to unload the menu.", true, 8);
            } catch (e) {
                api.logError("unload", e);
            }
        }
    });

    // ---- Cycles (incremental buttons) ----
    api.reg("Change Button Volume", {
        cycle: (dir: number) => {
            ctl.buttonClickVolume = num(ctl.buttonClickVolume + dir, 10);
        },
        text: () => String(num(ctl.buttonClickVolume, 10))
    });
    api.reg("Change Notification Sound", {
        cycle: (dir: number) => {
            ctl.notifSoundIndex = wrap(ctl.notifSoundIndex + dir, ctl.names.notifSound.length);
        },
        text: () => ctl.names.notifSound[wrap(ctl.notifSoundIndex, ctl.names.notifSound.length)]
    });
    api.reg("Change Pointer Position", {
        cycle: (dir: number) => {
            ctl.pointerIndex = wrap(ctl.pointerIndex + dir, ctl.names.pointer.length);
            ctl.applyPointerPosition();
        },
        text: () => ctl.names.pointer[wrap(ctl.pointerIndex, ctl.names.pointer.length)]
    });
    api.reg("Change Character Distance", {
        cycle: (dir: number) => {
            ctl.characterDistance = num(ctl.characterDistance + dir, 10);
            ctl.applyCharacterDistance();
        },
        text: () => String(num(ctl.characterDistance, 10) + 1)
    });
    api.reg("Change Page Type", {
        cycle: (dir: number) => {
            ctl.pageType = wrap(ctl.pageType + dir, ctl.names.pageType.length);
            ctl.applyPageType();
        },
        text: () => ctl.names.pageType[wrap(ctl.pageType, ctl.names.pageType.length)]
    });
    api.reg("Change Gun Line Quality", {
        cycle: (dir: number) => {
            ctl.gunLineQualityIndex = wrap(ctl.gunLineQualityIndex + dir, ctl.names.quality.length);
        },
        text: () => ctl.names.quality[wrap(ctl.gunLineQualityIndex, ctl.names.quality.length)]
    });
    api.reg("Change Gun Variation", {
        cycle: (dir: number) => {
            ctl.gunVariation = wrap(ctl.gunVariation + dir, ctl.names.variation.length);
        },
        text: () => ctl.names.variation[wrap(ctl.gunVariation, ctl.names.variation.length)]
    });
    api.reg("Change Gun Direction", {
        cycle: (dir: number) => {
            ctl.gunDirection = wrap(ctl.gunDirection + dir, ctl.names.direction.length);
        },
        text: () => ctl.names.direction[wrap(ctl.gunDirection, ctl.names.direction.length)]
    });
    api.reg("Change Menu Soundpack", {
        cycle: (dir: number) => {
            ctl.soundPackIndex = wrap(num(ctl.soundPackIndex, ctl.names.soundPack.length) + dir, ctl.names.soundPack.length);
            ctl.applySoundPack();
        },
        text: () => ctl.names.soundPack[wrap(ctl.soundPackIndex, ctl.names.soundPack.length)]
    });

    // ---- Gun rendering toggles (read by renderGun() and gunFeedbackTick() in seralyth.ts) ----
    onOff("λ:() => GunSounds = true", "λ:() => GunSounds = false", "gunSounds");
    onOff("λ:() => GunVibrations = true", "λ:() => GunVibrations = false", "gunVibrations");
    onOff("λ:() => GunParticles = true", "λ:() => GunParticles = false", "gunParticles");
    onOff("λ:() => SwapGunHand = true", "λ:() => SwapGunHand = false", "swapGunHand");
    onOff("λ:() => smallGunPointer = true", "λ:() => smallGunPointer = false", "smallGunPointer");
    onOff("λ:() => SmoothGunPointer = true", "λ:() => SmoothGunPointer = false", "smoothGunPointer");
    onOff("λ:() => disableGunPointer = true", "λ:() => disableGunPointer = false", "disableGunPointer");
    onOff("λ:() => disableGunLine = true", "λ:() => disableGunLine = false", "disableGunLine");
}
