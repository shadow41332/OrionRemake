// Settings category leftovers wired on Quest (Menu Settings, Settings -> Category Settings,
// Fun Settings -> Change Custom Quest Score). The behavior lives in seralyth.ts (menuCtl fields,
// applyThemeColors / rowColor / recenterMenu / renderGun / playButtonSound / menuExtraTick).
//
// Wired here:
//   Menu placement: Joystick / Bark / Wrist / Watch Menu, Change Joystick Menu Position
//   Menu FX: Shiny / Crystallize / Explode / Round / Zero Gravity Menu, Menu Collisions, Dynamic /
//     Slow Dynamic Animations, Horizontal / Scrolling Gradients, Dynamic Sounds, Particle Spawn Effect
//   Menu text: Custom Menu Name, Custom Watermark, Disable Watermark, Change Font Type, Rapid Font
//     Changer, Custom Font Type, Disable Custom Text Colors, Hide Text on Camera,
//     Hide Notifications on Camera
//   Menu colors: Custom Menu Theme, Change Custom Menu Theme, Custom Menu Background, Swap GUI Colors,
//     Disable Board Colors
//   Menu behavior: Incremental Boost, Disable Incremental Buttons, Exclusive Page Sounds,
//     Stack Notifications, Serversided Button Sounds, Gripless Guns, Triggerless Guns, Hard Gun Lock
//   Preferences: Backup / Save / Load Preferences, Disable Autosave
//   Settings: Category Settings (opens Menu Settings)
//   Fun Settings: Change Custom Quest Score (read by ext/fun_c.ts Fun.CustomQuestScore)
//
// Left unregistered here (need PC-only or game systems the Quest port does not have):
//   voice commands / AI assistant / narration / dictation / TTS, Change Menu Language,
//   arraylist / FPS counter / ghostview / search buttons, PC keyboard + clipboard options,
//   Change Input Text Color, Change PC Menu Background, Change Arraylist/Overlay Scale,
//   Change Narration Voice, Swap Ghostview Colors, Custom Board Fonts, Disable Keyboard Delay,
//   Disable PC Keyboard Sounds, Info Button, Disable Adaptive Buttons, Page Scrolling,
//   Disable Master Client / Room / Player Notifications, Disable Enabled GUI, Disable RPC Protection,
//   Disable Search Button, Disable FPS Counter, Disable Drop Menu, Player Select,
//   Reset Voice Commands Keywords, Reset System Prompt, Global Dynamic Sounds.
import { ExtApi } from "./api";

export function install(api: ExtApi): void {
    function C(): any {
        return api.menuCtl;
    }
    function wrap(i: number, n: number): number {
        return ((i % n) + n) % n;
    }
    function notify(msg: string): void {
        try {
            api.sendNotification(msg, true, 4);
        } catch (e) {
            /* notice is cosmetic */
        }
    }
    function onOff(label: string, on: boolean): void {
        notify(`<color=grey>[</color><color=${on ? "green" : "red"}>${label}</color><color=grey>]</color> ${on ? "enabled" : "disabled"}.`);
    }

    // ---- Menu placement modes (only one at a time) ---------------------------
    function setPlacement(mode: string): void {
        const c = C();
        c.joystickMenu = mode === "joystick";
        c.barkMenu = mode === "bark";
        c.wristMenu = mode === "wrist";
        c.watchMenu = mode === "watch";
        c.applyBoardFx();
    }

    // ---- Simple menuCtl on/off flag pairs -------------------------------------
    function flagReg(onKey: string, offKey: string, field: string, after?: () => void): void {
        api.reg([onKey, offKey], {
            enable: () => {
                try {
                    C()[field] = true;
                    if (after) after();
                } catch (e) {
                    api.logError("settings3 " + field, e);
                }
            },
            disable: () => {
                try {
                    C()[field] = false;
                    if (after) after();
                } catch (e) {
                    api.logError("settings3 " + field, e);
                }
            }
        });
    }
    // Text-keyed toggles (catalog buttons with no key at all are toggle buttons: enable / disable).
    function textToggle(textKey: string, field: string, after?: () => void): void {
        api.reg(textKey, {
            enable: () => {
                try {
                    C()[field] = true;
                    if (after) after();
                    onOff(textKey, true);
                } catch (e) {
                    api.logError("settings3 " + field, e);
                }
            },
            disable: () => {
                try {
                    C()[field] = false;
                    if (after) after();
                    onOff(textKey, false);
                } catch (e) {
                    api.logError("settings3 " + field, e);
                }
            }
        });
    }
    const boardFx = () => C().applyBoardFx();

    // ---- Placement ------------------------------------------------------------
    api.reg(["λ:() => joystickMenu = true", "Settings.JoystickMenuOff"], {
        enable: () => setPlacement("joystick"),
        disable: () => setPlacement("")
    });
    api.reg(["λ:() => barkMenu = true", "λ:() => barkMenu = false"], {
        enable: () => setPlacement("bark"),
        disable: () => setPlacement("")
    });
    api.reg(["λ:() => wristMenu = true", "λ:() => wristMenu = false"], {
        enable: () => setPlacement("wrist"),
        disable: () => setPlacement("")
    });
    api.reg(["Settings.CheckWatchMenu", "Settings.WatchMenuOn", "Settings.WatchMenuOff"], {
        enable: () => setPlacement("watch"),
        disable: () => setPlacement("")
    });
    api.reg("Change Joystick Menu Position", {
        cycle: (dir: number) => {
            const c = C();
            c.joystickPosIndex = wrap(c.joystickPosIndex + dir, c.names.joystickPos.length);
        },
        text: () => String(C().names.joystickPos[wrap(C().joystickPosIndex, C().names.joystickPos.length)])
    });

    // ---- Menu FX --------------------------------------------------------------
    flagReg("λ:() => shinyMenu = true", "λ:() => shinyMenu = false", "shinyMenu", boardFx);
    flagReg(
        "λ:() => { crystallizeMenu = true; CustomBoardManager.BoardMaterial = CrystalMaterial; }",
        "λ:() => { crystallizeMenu = false ; CustomBoardManager.BoardMaterial = null; }",
        "crystallizeMenu",
        boardFx
    );
    api.reg(["λ:() => explodeMenu = true", "λ:() => explodeMenu = false"], {
        enable: () => {
            try {
                C().explodeMenu = true;
            } catch (e) {
                api.logError("settings3 explodeMenu", e);
            }
        },
        disable: () => {
            try {
                C().explodeMenu = false;
            } catch (e) {
                api.logError("settings3 explodeMenu", e);
            }
        }
    });
    api.reg(["λ:() => shouldRound = true", "λ:() => shouldRound = false"], {
        enable: () => {
            try {
                C().roundMenu = true;
                C().applyBoardFx();
            } catch (e) {
                api.logError("settings3 roundMenu", e);
            }
        },
        disable: () => {
            try {
                C().roundMenu = false;
                C().applyBoardFx();
            } catch (e) {
                api.logError("settings3 roundMenu", e);
            }
        }
    });
    flagReg("λ:() => zeroGravityMenu = true", "λ:() => zeroGravityMenu = false", "zeroGravityMenu");
    flagReg("λ:() => menuCollisions = true", "λ:() => menuCollisions = false", "menuCollisions");
    flagReg("λ:() => dynamicAnimations = true", "λ:() => dynamicAnimations = false", "dynamicAnimations", boardFx);
    flagReg("λ:() => slowDynamicAnimations = true", "λ:() => slowDynamicAnimations = false", "slowDynamicAnimations", boardFx);
    flagReg(
        "λ:() => { horizontalGradients = true; cacheGradients.Clear(); }",
        "λ:() => { horizontalGradients = false; cacheGradients.Clear(); }",
        "horizontalGradients",
        boardFx
    );
    flagReg("λ:() => scrollingGradients = true", "λ:() => scrollingGradients = false", "scrollingGradients", boardFx);
    flagReg("λ:() => dynamicSounds = true", "λ:() => dynamicSounds = false", "dynamicSounds");

    // ---- Menu text / fonts ------------------------------------------------------
    api.reg(["Settings.CustomMenuName", "λ:() => doCustomName = false"], {
        enable: () => {
            try {
                const c = C();
                const n = c.names.customNames.length;
                c.customNameIndex = 1 + wrap((Math.max(1, c.customNameIndex) - 1) + 1, n - 1);
                c.applyBoardFx();
                notify(`<color=grey>[</color><color=green>MENU NAME</color><color=grey>]</color> ${c.names.customNames[c.customNameIndex]}`);
            } catch (e) {
                api.logError("settings3 customName", e);
            }
        },
        disable: () => {
            try {
                C().customNameIndex = 0;
                C().applyBoardFx();
            } catch (e) {
                api.logError("settings3 customName", e);
            }
        }
    });
    api.reg(["Settings.CustomWatermark", "λ:() => customWatermark = null"], {
        enable: () => {
            try {
                const c = C();
                const n = c.names.watermarks.length;
                c.watermarkIndex = 1 + wrap((Math.max(1, c.watermarkIndex) - 1) + 1, n - 1);
                c.applyBoardFx();
                notify(`<color=grey>[</color><color=green>WATERMARK</color><color=grey>]</color> ${c.names.watermarks[c.watermarkIndex]}`);
            } catch (e) {
                api.logError("settings3 watermark", e);
            }
        },
        disable: () => {
            try {
                C().watermarkIndex = 0;
                C().applyBoardFx();
            } catch (e) {
                api.logError("settings3 watermark", e);
            }
        }
    });
    flagReg("λ:() => disableWatermark = true", "λ:() => disableWatermark = false", "disableWatermark", boardFx);
    api.reg("Change Font Type", {
        cycle: (dir: number) => {
            try {
                const c = C();
                c.fontCycleIndex = wrap(c.fontCycleIndex + dir, c.names.fonts.length);
                c.customFontOn = true;
                c.applyFont();
            } catch (e) {
                api.logError("settings3 font", e);
            }
        },
        text: () => String(C().names.fonts[wrap(C().fontCycleIndex, C().names.fonts.length)])
    });
    api.reg("Settings.ChangeFontRapid", {
        enable: () => {
            try {
                C().rapidFontChanger = true;
                C().applyFont();
                onOff("Rapid Font Changer", true);
            } catch (e) {
                api.logError("settings3 rapidFont", e);
            }
        },
        disable: () => {
            try {
                C().rapidFontChanger = false;
                C().applyFont();
                onOff("Rapid Font Changer", false);
            } catch (e) {
                api.logError("settings3 rapidFont", e);
            }
        }
    });
    api.reg(["Settings.PersistCustomFont", "Settings.CustomFontType", "Settings.DisableCustomFont"], {
        enable: () => {
            try {
                C().customFontOn = true;
                C().applyFont();
            } catch (e) {
                api.logError("settings3 customFont", e);
            }
        },
        disable: () => {
            try {
                C().customFontOn = false;
                C().applyFont();
            } catch (e) {
                api.logError("settings3 customFont", e);
            }
        }
    });
    flagReg("λ:() => hideTextOnCamera = true", "λ:() => hideTextOnCamera = false", "hideTextOnCam");
    textToggle("Hide Notifications on Camera", "hideNotifsOnCam");

    // ---- Menu colors ------------------------------------------------------------
    function reTheme(): void {
        const c = C();
        try {
            api.applyTheme(api.getThemeIndex());
        } catch (e) {
            api.logError("settings3 reTheme", e);
        }
        c.applyBoardFx();
    }
    api.reg(["Settings.CustomMenuTheme", "Settings.FixTheme"], {
        enable: () => {
            try {
                C().customTheme = true;
                reTheme();
            } catch (e) {
                api.logError("settings3 customTheme", e);
            }
        },
        disable: () => {
            try {
                C().customTheme = false;
                reTheme();
            } catch (e) {
                api.logError("settings3 customTheme", e);
            }
        }
    });
    api.reg("Settings.ChangeCustomMenuTheme", {
        click: () => {
            try {
                const c = C();
                c.customThemeIndex = wrap(c.customThemeIndex + 1, c.names.customAccents.length);
                reTheme();
                notify(`<color=grey>[</color><color=green>CUSTOM THEME</color><color=grey>]</color> ${c.names.customAccents[c.customThemeIndex]}`);
            } catch (e) {
                api.logError("settings3 changeCustomTheme", e);
            }
        }
    });
    api.reg(["Settings.CustomMenuBackground", "Settings.FixMenuBackground"], {
        enable: () => {
            try {
                C().customBg = true;
                C().applyBoardFx();
            } catch (e) {
                api.logError("settings3 customBg", e);
            }
        },
        disable: () => {
            try {
                C().customBg = false;
                C().applyBoardFx();
            } catch (e) {
                api.logError("settings3 customBg", e);
            }
        }
    });
    textToggle("Swap GUI Colors", "swapGuiColors", boardFx);
    flagReg(
        "λ:() => CustomBoardManager.CustomBoardsEnabled = false",
        "λ:() => CustomBoardManager.CustomBoardsEnabled = true",
        "disableBoardColors",
        boardFx
    );
    flagReg(
        "λ:() => CustomBoardManager.CustomBoardTextEnabled = false",
        "λ:() => CustomBoardManager.CustomBoardTextEnabled = true",
        "disableCustomTextColors",
        boardFx
    );

    // ---- Menu behavior ----------------------------------------------------------
    flagReg("λ:() => incrementalBoost = true", "λ:() => incrementalBoost = false", "incrementalBoost");
    api.reg(["λ:() => incrementalButtons = false", "λ:() => incrementalButtons = true"], {
        enable: () => {
            try {
                C().incrementalButtonsDisabled = true;
            } catch (e) {
                api.logError("settings3 incrementalButtons", e);
            }
        },
        disable: () => {
            try {
                C().incrementalButtonsDisabled = false;
            } catch (e) {
                api.logError("settings3 incrementalButtons", e);
            }
        }
    });
    flagReg("λ:() => exclusivePageSounds = true", "λ:() => exclusivePageSounds = false", "exclusivePageSounds");
    flagReg("λ:() => particleSpawnEffect = true", "λ:() => particleSpawnEffect = false", "particleSpawnEffect");
    flagReg("λ:() => stackNotifications = true", "λ:() => stackNotifications = false", "stackNotifications");
    flagReg("λ:() => serversidedButtonSounds = true", "λ:() => serversidedButtonSounds = false", "serversidedButtonSounds");
    flagReg("λ:() => GriplessGuns = true", "λ:() => GriplessGuns = false", "griplessGuns");
    flagReg("λ:() => TriggerlessGuns = true", "λ:() => TriggerlessGuns = false", "triggerlessGuns");
    flagReg("λ:() => HardGunLocks = true", "λ:() => HardGunLocks = false", "hardGunLock");

    // ---- Preferences ------------------------------------------------------------
    api.reg(["λ:() => backupPreferences = true", "λ:() => backupPreferences = false"], {
        enable: () => {
            try {
                C().backupPreferences();
            } catch (e) {
                api.logError("settings3 backup", e);
            }
        }
    });
    api.reg("Preferences.Save", {
        click: () => {
            try {
                C().savePreferences(false);
            } catch (e) {
                api.logError("settings3 save", e);
            }
        }
    });
    api.reg("Preferences.Load", {
        click: () => {
            try {
                C().loadPreferences();
            } catch (e) {
                api.logError("settings3 load", e);
            }
        }
    });
    api.reg("λ:() => autoSaveDelay = Time.time + 1f", {
        enable: () => {
            try {
                C().autosaveDisabled = true;
            } catch (e) {
                api.logError("settings3 autosave", e);
            }
        },
        disable: () => {
            try {
                C().autosaveDisabled = false;
            } catch (e) {
                api.logError("settings3 autosave", e);
            }
        }
    });

    // ---- Settings -> Category Settings -------------------------------------------
    api.reg("Settings.CategorySettings", {
        click: () => {
            try {
                api.openCategory("Menu Settings");
            } catch (e) {
                api.logError("settings3 categorySettings", e);
            }
        }
    });

    // ---- Fun Settings -> Change Cycle Delay (read by ext/fun_b.ts name cycles) -------
    api.reg("Change Cycle Delay", {
        cycle: (dir: number) => {
            try {
                const c = C();
                const cur = typeof c.cycleSpeedIndex === "number" ? c.cycleSpeedIndex : 2;
                c.cycleSpeedIndex = 1 + wrap(cur - 1 + dir, 4);
                c.nameCycleDelay = c.cycleSpeedIndex / 2;
            } catch (e) {
                api.logError("settings3 cycleDelay", e);
            }
        },
        text: () => {
            const c = C();
            const idx = typeof c.cycleSpeedIndex === "number" ? c.cycleSpeedIndex : 2;
            return (idx / 2).toFixed(1);
        }
    });

    // ---- Fun Settings -> Change Custom Quest Score (read by ext/fun_c.ts) ---------
    api.reg("Change Custom Quest Score", {
        cycle: (dir: number) => {
            try {
                const c = C();
                const cur = typeof c.customQuestScore === "number" ? c.customQuestScore : 69;
                c.customQuestScore = wrap(cur + dir, 100);
            } catch (e) {
                api.logError("settings3 questScore", e);
            }
        },
        text: () => {
            const c = C();
            return String(typeof c.customQuestScore === "number" ? c.customQuestScore : 69);
        }
    });
}
