// Shared API for the Quest port extension modules (ext/*.ts).
//
// seralyth.ts builds ONE ExtApi object inside its Il2Cpp.perform closure (after all helpers and
// game objects exist) and calls every module's install(api) right before the button catalog is
// resolved. A module is a plain TypeScript file with NO imports except this type:
//
//     import { ExtApi } from "./api";
//     export function install(api: ExtApi) { api.reg("Fun.FlipHands", { tick() { ... } }); }
//
// RULES
// - install(api) must only register handlers (api.reg / api.flagKey). Do not call game objects,
//   helpers or api getters at install time; do it inside tick/enable/disable/click/cycle/text.
// - Wrap every risky call in try/catch. Never let an error escape a handler.
// - Keys passed to api.reg must exactly match the catalog action key, or the button text when the
//   catalog has no key (see work/tools/unwired-list.txt and seralyth_buttons.ts).
// - Modules keep their own state in module-level `let` variables.
// - Do not touch other files. One agent owns one ext/*.ts file.
//
// MEMBERS OF api (all exist at runtime; api is typed loosely on purpose):
//
// Registry / feedback
//   reg(keys: string | string[], def)   def = { tick?, enable?, disable?, click?, cycle?, text? }
//                                       (a button counts as wired when any of tick/enable/click/cycle/text is set)
//   flagKey(run: () => void)            helper for pure on/off flags (returns { enable, disable })
//   sendNotification(richText, requiresReload?, clearTime?)   coloured notice in the menu
//   reloadMenu()                        refresh the open menu next frame
//   setText(textComp, s)                set a Unity Text component string
//   openCategory(name)                  switch the menu category
//   ilStr(ilString)                     IL2CPP string -> JS string
//   logError(where, error)              logged once per unique message
//   classOrNull(name)                   Assembly-CSharp class or null
//   rgba255([r,g,b,a], fallback255)     -> [r,g,b,a] in 0..1
//   applyTheme(index)
//
// Low-level IL2CPP helpers
//   Il2Cpp, cm(obj, methodName, count?) (cached bound method), generic(cls, name, type),
//   getComponent(obj, type), getComponentInParent(obj, type), addComponent(obj, type),
//   getObject(path) (GameObject.Find), getTransform(obj), fieldOf(obj, name) (-> wrapper with .value)
//   Destroy(obj), DestroyDelayed(obj, delay), createObject(pos?, rot?, scale?, primitiveType=3, color?, parent?)
//
// Game objects / classes
//   GorillaTagger, LocalRig (local VRRig), GTPlayer, GorillaParent, NetworkSystem, GorillaComputer, rigidbody,
//   leftHandTransform, rightHandTransform, headCollider, bodyCollider,
//   VRRig, GorillaTaggerClass, GTPlayerClass, NetworkSystemClass, PhotonNetwork, (il2cpp classes)
//   GameObject, Object, SystemObject, Vector3, Quaternion, Time, Resources, Material, Shader, Renderer,
//   LineRenderer, PlayerPrefs, Application, QualitySettings, MeshCollider, BoxCollider, SphereCollider,
//   Collider, Rigidbody, Physics, Canvas, Text, TextMeshPro, UberShader, TextShader,
//   zeroVector, oneVector, upVector, downVector, identityQuaternion
//
// Vector / player helpers
//   vAdd vSub vMul vDiv vDist vNorm vLerp vEq qMul qEuler, getPos(t), getRot(t), getFwd(t),
//   getVel(), setVel(v), world2Player(pos), teleportPlayer(pos), getPlayerScale(),
//   sendAllOutgoing(), serialize() (Photon RunViewUpdate), updateClipColliders(enabled)
//   getVrRigs(), rigCount(), rigAt(i), randomRig(), playerIsLocal(rig)
//
// Reusable effects that already exist in seralyth.ts
//   renderGun() (draws gun line + pointer sphere; returns { ray, gunPointer }; ray = Physics.RaycastAll hit
//                under the right hand, getComponentInParent(ray.collider, VRRig) = rig under the gun)
//   cleanupGun(), playHandTap(soundId, left), betaWaterSplash(pos, rot), spawnHoverboard(),
//   tag helpers: tagRig(rig) (master client: infected list; other clients: rig move + ReportTag),
//   startSelfTag(), addInfected(player), removeInfected(player), isMasterClient(), inRoomNow(),
//   localIsTagged(), infectedNetPlayers(), tagRange { auraIndex, reachIndex },
//   getTagAuraDistance(), getTagReachDistance()
//   setTimeOfDay(index), setFullbrightStatus(on), setHandEnabled(on), setSwimSpeed(speed),
//   removeBlindfoldTick(), setArmMaxLength(v), setTargetFrameRate(v), setVSyncCount(v),
//   setTextureMipmapLimit(v), openURL(url), connectRegion(region), queueRoomJoin(code), cancelQueue(),
//   setComputerString(fieldName, value), setTargetGameMode(mode), freezePlayerTick(),
//   disablePlatforms(), disableFrozone(), disableTracers(), disableEsp(), clearRewind(),
//   disableCheckpoint(), disableSizeChanger(), disableSteamLongArms(), disableSpazRig()
//
// State getters
//   getTime(), getDeltaTime(), getFrame(), isMenuOpen(), inputs() -> { leftPrimary, leftSecondary,
//   rightPrimary, rightSecondary, leftGrab, rightGrab, leftTrigger, rightTrigger },
//   getFlySpeed(), getArmLength(), getMenuScale(), getPageSize(), getNotificationTime(),
//   isRightHand(), isBothHands(), isLeftHand(), getMenuButtonName(), getCurrentCategoryName(),
//   getCurrentPage(), getLastRoomCode(), notificationsOn(), getPlayerScale()
//
// Menu objects (null until the menu has been built the first time)
//   getMenu(), getMenuTransform(), getMenuBgMat(), getMenuBgTransform(), getTitleText(), getNotifText(),
//   getLabelTexts(), getSlotTexts(), getSlotButtons(), getHelperButtons(), getCanvasGo(),
//   BASE_MENU_SCALE, TEXT_SCALE_BASE, MAX_PAGE_SIZE
//   menuStyle = { scaleX: 1, scaleY: 1, scaleZ: 1, bgAlpha: 1, bgColor: null | [r,g,b,a] }
//     (extra board tweaks; call refreshMenuScale() / refreshMenuColors() / refreshMenu() after changes)
//
// Menu Settings / gun options (ext/menu3.ts; fields are read every frame by seralyth.ts)
//   menuCtl = { checkboxButtons, allowFavoriting, toggleMenuButton, hideSettings, alphabetize,
//     unloaded, disorganized, vibrantColors, buttonClickVolume (0..10), soundOnError, notifSoundIndex,
//     pointerIndex, characterDistance (0..10), pageType, annoyingMode, gunSounds, gunVibrations, gunParticles,
//     swapGunHand, smallGunPointer, smoothGunPointer, disableGunPointer, disableGunLine, gunVariation (0..9),
//     gunDirection (0..4), gunLineQualityIndex (0..4), soundPackIndex, sizeChangerButtonsDisabled,
//     grip emulation: griplessGuns, triggerlessGuns, hardGunLock, serversidedButtonSounds,
//     incrementalBoost, incrementalButtonsDisabled, exclusivePageSounds, particleSpawnEffect,
//     stackNotifications, hideNotifsOnCam, hideTextOnCam, swapGuiColors, customFontOn, fontCycleIndex,
//     rapidFontChanger, customQuestScore, autosaveDisabled,
//     placement: joystickMenu, barkMenu, wristMenu, watchMenu, joystickPosIndex;
//     board FX: shinyMenu, crystallizeMenu, explodeMenu, roundMenu, zeroGravityMenu, menuCollisions,
//     disableBoardColors, disableCustomTextColors, customTheme, customThemeIndex, customBg, customBgIndex,
//     dynamicAnimations, slowDynamicAnimations, horizontalGradients, scrollingGradients, dynamicSounds,
//     customNameIndex, watermarkIndex, disableWatermark (ext/settings3.ts),
//     names: { variation, direction, quality, pointer, notifSound, soundPack, pageType, customAccents, customBgs, fonts, joystickPos, customNames, watermarks },
//     applySoundPack(), applyPageType(), applyPointerPosition(), applyCharacterDistance(), applyBoardFx(),
//     applyFont(), savePreferences(quiet?), loadPreferences(), backupPreferences(),
//     disorganize(), panic(), unload() }
//   gunInputs() -> { hold, shoot } for the gun hand (follows Swap Gun Hand, Gripless/Triggerless Guns)
//   getThemeIndex() -> current theme index (applyTheme(index) re-applies it)
//   gunDirectionFrom(transform) -> aim vector for the current Gun Direction setting
//   betaDropBoard(pos, rot, vel, avel, color) -> FreeHoverboardManager.SendDropBoardRPC + flush
//   setAnnoyingOff() -> restores the board color after Annoying Mode
export interface ExtApi {
    [name: string]: any;
}
