// Seralyth Menu 5.0.1 — on-device Quest root menu port (Frida IL2CPP / TypeScript).
//
// The button catalog is a ported-only subset of Seralyth-Menu-5.0.1/Menu/Buttons.cs: only the
// buttons that are wired live on Quest are kept (scripts/prune-buttons.mjs removes everything
// that is not ported). Tooltips, defaults, favorites, themes, colors and the menu name still
// match Seralyth 5.0.1.
// The on-device menu shell follows the same Frida IL2CPP technique as the Quest port
// this package is modelled on (ii-menu-quest-tag-android): hook GTPlayer.LateUpdate to draw
// and tick the menu, hook GorillaReportButton.OnTriggerEnter to turn pointer touches into
// button clicks.

import { BUTTONS, CATEGORY_NAMES, SERALYTH_VERSION, SERALYTH_BUTTON_COUNT, SerBtnTuple } from "./seralyth_buttons";
import { THEMES } from "./seralyth_themes";
import { install as installMenuSettings } from "./ext/menu_settings";
import { install as installVisuals } from "./ext/visuals";
import { install as installMovement } from "./ext/movement";
import { install as installSettingsMisc } from "./ext/settings_misc";
import { install as installFunA } from "./ext/fun_a";
import { install as installFunB } from "./ext/fun_b";
import { install as installProjectiles } from "./ext/projectiles";
import { install as installSafetyImportant } from "./ext/safety_important";
import { install as installSoundVoice } from "./ext/sound_voice";
import { install as installMasterAdmin } from "./ext/master_admin";
import { install as installOverpoweredDetected } from "./ext/overpowered_detected";
import { install as installExperimentalMisc } from "./ext/experimental_misc";
import { install as installVisuals2 } from "./ext/visuals2";
import { install as installMovement2 } from "./ext/movement2";
import { install as installFunC } from "./ext/fun_c";
import { install as installSafety2 } from "./ext/safety2";
import { install as installSettings2 } from "./ext/settings2";
import { install as installMenu2 } from "./ext/menu2";
import { install as installMenu3 } from "./ext/menu3";
import { install as installPort3 } from "./ext/port3";
import { install as installVisuals3 } from "./ext/visuals3";
import { install as installSettings3 } from "./ext/settings3";
import { install as installSafety3 } from "./ext/safety3";

declare const Il2Cpp: any;
declare const console: any;
declare function setTimeout(callback: () => void, ms: number): any;

const MENU_BUILD = "quest-1.1.0";

// ---------------------------------------------------------------------------
// Menu-wide state (defaults match Seralyth Menu 5.0.1)
// ---------------------------------------------------------------------------
let boardMaterial: any = null;
let buttonClickDelay = 0.0;
let menu: any = null;
let reference: any = null;
let referenceCollider: any = null;

let leftPrimary = false;
let leftSecondary = false;
let rightPrimary = false;
let rightSecondary = false;
let leftGrab = false;
let rightGrab = false;
let leftTrigger = false;
let rightTrigger = false;

let deltaTime = 0.0;
let time = 0.0;
let frameCount = 0;

// Seralyth Settings.cs defaults
let buttonSoundName = "Default";
let buttonSoundId = 67;
let buttonNotifications = true;
let rightHand = false;
let bothHands = false;
let menuButtonIndex = 1; // MenuButtonNames[1] = "Secondary"
let smoothMenuPosition = false;
let smoothMenuRotation = false;
let menuScaleIndex = 10; // 10 -> 1.0
let menuscale = 1.0;
let pageSize = 8;
let themeIndex = 0;

let bgColor: number[] = [118 / 255, 6 / 255, 252 / 255, 128 / 255];
let menuBackgroundColor: number[] = [22 / 255, 22 / 255, 22 / 255, 128 / 255];
let buttonColor: number[] = [118 / 255, 6 / 255, 252 / 255, 1];
let buttonPressedColor: number[] = [88 / 255, 6 / 255, 186 / 255, 1];
let textColor: number[] = [1, 1, 1, 1];

let currentNotification = "";
let notificationResetTime = 0;

let currentCategory = 0;
let currentPage = 0;
const favorites: string[] = [];

// ---------------------------------------------------------------------------
// Seralyth setting value tables (Mods/Movement.cs, Mods/Settings.cs, SoundManager.cs)
// ---------------------------------------------------------------------------
const MENU_BUTTON_NAMES = ["Primary", "Secondary", "Grip", "Trigger", "Joystick"];
const FLY_SPEED_NAMES = ["Slow", "Normal", "Fast", "Extra Fast", "Extra Slow"];
const FLY_SPEED_VALUES = [5, 10, 30, 60, 0.5];
let flySpeedIndex = 1;
let flySpeed = 10.0;

const ARM_LENGTH_NAMES = ["Shorter", "Unnoticable", "Normal", "Long", "Extreme"];
const ARM_LENGTH_VALUES = [0.75, 1.1, 1.25, 1.5, 2.0];
let armLengthIndex = 2;
let armlength = 1.25;

const PLATFORM_TYPE_NAMES = ["Normal", "Invisible", "Rainbow", "Random Color", "Noclip", "Glass", "Projectile"];
const PLATFORM_SHAPE_NAMES = ["Sphere", "Cube", "Cylinder", "Legacy", "Small", "Long", "1x1", "Massive"];
let platformMode = 0;
let platformShape = 0;
let platformShapeIndex = 0;
const PLATFORM_SCALES = [
    [0.333, 0.333, 0.333], // Sphere
    [0.333, 0.333, 0.333], // Cube
    [0.333, 0.333, 0.333], // Cylinder
    [0.025, 0.3, 0.4], // Legacy
    [0.025, 0.15, 0.2], // Small
    [0.025, 0.3, 0.8], // Long
    [0.1, 0.1, 0.1], // 1x1
    [0.025, 1, 1] // Massive
];
const PLATFORM_PRIMITIVES = [0, 3, 2, 3, 3, 3, 3, 3]; // UnityEngine.PrimitiveType

// SoundManager.Sounds["Buttons"] keys, in Seralyth's order. Only integer tap ids can be played
// on Quest through PlayHandTapLocal; the .ogg entries fall back to the default tap (67).
const BUTTON_SOUND_NAMES = [
    "Wood", "Keyboard", "Default", "Bubble", "Steal", "Anthrax", "Lever", "Minecraft", "Rec Room", "Watch",
    "Membrane", "Jar", "Slider", "Can", "Cut", "Creamy", "Roblox Button", "Roblox Tick", "Mouse", "Valve",
    "Nintendo", "Windows", "Destiny", "Untitled", "Slap", "Dog", "GMod Spawn", "GMod Undo", "Half Life",
    "Mine", "Sensation"
];
const BUTTON_SOUND_IDS: Record<string, number> = { Wood: 9, Keyboard: 66, Default: 67, Bubble: 84, Jar: 106, Slap: 338 };

// Seralyth color defaults for mods (Mods/Movement.cs)
let jspeed = 7.5;
let jmulti = 1.1;
let sizeScale = 1.0;
let wallWalkStrength = 9.81;

// Seralyth setting cycles / flags used by the ported mods
const SPEED_BOOST_NAMES = ["Slow", "Normal", "Middle", "Fast", "Ultra Fast"];
const SPEED_BOOST_AMOUNTS = [2, 7.5, 8, 9, 200];
const SPEED_BOOST_MULTIPLIERS = [0.5, 1.1, 1.5, 2, 10];
let speedBoostIndex = 1;
const WALL_WALK_NAMES = ["Very Weak", "Weak", "Normal", "Strong", "Very Strong"];
const WALL_WALK_AMOUNTS = [2, 5, 9.81, 15, 50];
let wallWalkIndex = 2;
const HEAD_SPIN_SPEED_NAMES = ["Very Slow", "Slow", "Normal", "Fast", "Very Fast"];
const HEAD_SPIN_SPEED_AMOUNTS = [2, 7.5, 8, 9, 200];
let headSpinIndex = 0;
let headSpinSpeed = 10.0;
let leftWallWalk = false;
let bothWallWalk = false;
let closePosition: any = null;
let lastTime = 0.0;
let lastBangTime = 0.0;
let splashDelay = 0.0;
let tagGunDelay = 0.0;
let idGunDelay = 0.0;
let platformGunDelay = 0.0;

let ghostMonke = false;
let invisMonke = false;
let lastGhostHit = false;
let lastInvisHit = false;
let previousDash = false;
let previousTeleportKey = false;
let noclipActive = false;
let oldSlide: any = null;

let walkPos: any = null;
let walkNormal: any = null;
let leftPlatform: any = null;
let rightPlatform: any = null;
let checkpoint: any = null;
const rewindPositions: any[][] = [];

let lineRenderHolder: any = null;
const linePool: any[] = [];
const espPool: any[] = [];

let maxScoreDelay = 0.0;
let lastTickError = "";

// ---------------------------------------------------------------------------
// Button runtime model
// ---------------------------------------------------------------------------
interface SBtn {
    t: string;
    o?: string;
    p?: string;
    k?: string;
    on?: string;
    off?: string;
    tg?: number;
    det?: number;
    lab?: number;
    inc?: number;
    h?: string;
    // runtime state
    enabled: boolean;
    srcCat: number;
    srcIdx: number;
}

interface ModDef {
    tick?: () => void;
    enable?: () => void;
    disable?: () => void;
    click?: () => void;
    cycle?: (dir: number) => void;
    text?: () => string;
}

interface ResolvedMod {
    tick?: () => void;
    onEnable?: () => void;
    onDisable?: () => void;
    click?: () => void;
    cycle?: (dir: number) => void;
    text?: () => string;
}

const cats: SBtn[][] = (BUTTONS as SerBtnTuple[][]).map((cat, ci) =>
    cat.map((b, bi) => Object.assign({ enabled: false, srcCat: ci, srcIdx: bi }, b) as SBtn)
);
const byText = new Map<string, SBtn>();
for (const cat of cats) for (const b of cat) byText.set(b.t, b);

const EMPTY_LABEL: SBtn = { t: "This category seems to be empty.", tg: 0, lab: 1, enabled: false, srcCat: -1, srcIdx: -1 };

function wrapIndex(value: number, length: number): number {
    return ((value % length) + length) % length;
}
function clampNumber(value: number, min: number, max: number): number {
    return value < min ? min : value > max ? max : value;
}
function stripTags(s: string): string {
    return s.replace(/<[^>]*>/g, "");
}
function logError(where: string, error: any) {
    if (lastTickError === where) return;
    lastTickError = where;
    console.error(`[Seralyth] ${where}:`, error && error.stack ? error.stack : error);
}

Il2Cpp.perform(() => {
    // The launcher injects as soon as libil2cpp.so is mapped, which can be while the game is still
    // on the loading screen. The menu needs the player objects, so wait for them before resolving
    // anything; without this the script throws on load and the menu never opens.
    function gameReady(): boolean {
        const ac = Il2Cpp.domain.assembly("Assembly-CSharp").image;
        const taggerCls = ac.class("GorillaTagger");
        const tagger = taggerCls.field("_instance").value;
        if (tagger == null || tagger.handle.isNull()) return false;
        const poller = ac.class("ControllerInputPoller").field("instance").value;
        if (poller == null || poller.handle.isNull()) return false;
        const gtPlayer = ac.class("GorillaLocomotion.GTPlayer").field("_instance").value;
        if (gtPlayer == null || gtPlayer.handle.isNull()) return false;
        for (const name of ["<rigidbody>k__BackingField", "offlineVRRig", "leftHandTransform", "rightHandTransform", "headCollider", "bodyCollider"]) {
            const v = tagger.field(name).value;
            if (v == null || v.handle.isNull()) return false;
        }
        return true;
    }
    let readyChecks = 0;
    function boot(): void {
        let ok = false;
        try {
            ok = gameReady();
        } catch (e) {
            ok = false;
        }
        if (!ok) {
            readyChecks++;
            if (readyChecks === 1 || readyChecks % 40 === 0) console.log(`[Seralyth] waiting for the game to finish loading (${readyChecks})`);
            setTimeout(boot, 250);
            return;
        }
        if (readyChecks > 0) console.log(`[Seralyth] game is ready (${readyChecks} checks)`);
        startMenu();
    }

    function startMenu(): void {
    const images = {
        "Assembly-CSharp": Il2Cpp.domain.assembly("Assembly-CSharp").image,
        "UnityEngine.CoreModule": Il2Cpp.domain.assembly("UnityEngine.CoreModule").image,
        "UnityEngine.PhysicsModule": Il2Cpp.domain.assembly("UnityEngine.PhysicsModule").image,
        "UnityEngine.UIModule": Il2Cpp.domain.assembly("UnityEngine.UIModule").image,
        "UnityEngine.UI": Il2Cpp.domain.assembly("UnityEngine.UI").image,
        "UnityEngine.TextRenderingModule": Il2Cpp.domain.assembly("UnityEngine.TextRenderingModule").image,
        "PhotonUnityNetworking": Il2Cpp.domain.assembly("PhotonUnityNetworking").image,
        "Unity.TextMeshPro": Il2Cpp.domain.assembly("Unity.TextMeshPro").image
    };

    const AssemblyCSharp = images["Assembly-CSharp"];
    const UnityEngineCore = images["UnityEngine.CoreModule"];
    const UnityEnginePhysics = images["UnityEngine.PhysicsModule"];
    const UnityEngineUI = images["UnityEngine.UI"];
    const UnityEngineUIModule = images["UnityEngine.UIModule"];
    const UnityEngineTextRendering = images["UnityEngine.TextRenderingModule"];
    const PhotonUnityNetworking = images["PhotonUnityNetworking"];
    const UnityTextMeshPro = images["Unity.TextMeshPro"];

    const ControllerInputPoller = AssemblyCSharp.class("ControllerInputPoller").field("instance").value;
    const GorillaTaggerClass = AssemblyCSharp.class("GorillaTagger");
    const GTPlayerClass = AssemblyCSharp.class("GorillaLocomotion.GTPlayer");
    const VRRig = AssemblyCSharp.class("VRRig");
    const MonkeAgent = AssemblyCSharp.class("MonkeAgent");
    const GorillaParentClass = AssemblyCSharp.class("GorillaParent");
    const NetworkSystemClass = AssemblyCSharp.class("NetworkSystem");
    const GorillaReportButton = AssemblyCSharp.class("GorillaReportButton");
    const FreeHoverboardManager = AssemblyCSharp.class("FreeHoverboardManager").method("get_instance").invoke();
    const GameMode = AssemblyCSharp.class("GorillaGameModes.GameMode");
    const PhotonNetwork = PhotonUnityNetworking.class("Photon.Pun.PhotonNetwork");

    const GameObject = UnityEngineCore.class("UnityEngine.GameObject");
    const Object = UnityEngineCore.class("UnityEngine.Object");
    const SystemObject = Il2Cpp.corlib.class("System.Object");
    const Thread = Il2Cpp.corlib.class("System.Threading.Thread");
    const Vector3 = UnityEngineCore.class("UnityEngine.Vector3");
    const Quaternion = UnityEngineCore.class("UnityEngine.Quaternion");
    const Time = UnityEngineCore.class("UnityEngine.Time");
    const Resources = UnityEngineCore.class("UnityEngine.Resources");
    const Material = UnityEngineCore.class("UnityEngine.Material");
    const Renderer = UnityEngineCore.class("UnityEngine.Renderer");
    const Shader = UnityEngineCore.class("UnityEngine.Shader");
    const RectTransform = UnityEngineCore.class("UnityEngine.RectTransform");
    const LineRenderer = UnityEngineCore.class("UnityEngine.LineRenderer");
    const PlayerPrefs = UnityEngineCore.class("UnityEngine.PlayerPrefs");
    const Application = UnityEngineCore.class("UnityEngine.Application");
    const QualitySettings = UnityEngineCore.class("UnityEngine.QualitySettings");

    const MeshCollider = UnityEnginePhysics.class("UnityEngine.MeshCollider");
    const BoxCollider = UnityEnginePhysics.class("UnityEngine.BoxCollider");
    const SphereCollider = UnityEnginePhysics.class("UnityEngine.SphereCollider");
    const Collider = UnityEnginePhysics.class("UnityEngine.Collider");
    const Rigidbody = UnityEnginePhysics.class("UnityEngine.Rigidbody");
    const Physics = UnityEnginePhysics.class("UnityEngine.Physics");

    const Canvas = UnityEngineUIModule.class("UnityEngine.Canvas");
    const CanvasScaler = UnityEngineUI.class("UnityEngine.UI.CanvasScaler");
    const GraphicRaycaster = UnityEngineUI.class("UnityEngine.UI.GraphicRaycaster");
    const Text = UnityEngineUI.class("UnityEngine.UI.Text");
    const Font = UnityEngineTextRendering.class("UnityEngine.Font");
    const TextMeshPro = UnityTextMeshPro.class("TMPro.TextMeshPro");

    const GorillaTagger = GorillaTaggerClass.field("_instance").value;
    const GorillaParent = GorillaParentClass.field("instance").value;
    const MonkeAgentInst = MonkeAgent.field("instance").value;
    const NetworkSystem = NetworkSystemClass.field("Instance").value;
    const rigidbody = GorillaTagger.field("<rigidbody>k__BackingField").value;

    const LocalRig = GorillaTagger.field("offlineVRRig").value;
    const GTPlayer = GTPlayerClass.field("_instance").value;
    const GorillaComputer = AssemblyCSharp.class("GorillaNetworking.GorillaComputer").field("instance").value;

    const UberShader = Shader.method("Find").invoke(Il2Cpp.string("GorillaTag/UberShader"));
    const TextShader = Shader.method("Find").invoke(Il2Cpp.string("GUI/Text Shader"));
    const GorillaSurfaceOverride = AssemblyCSharp.class("GorillaSurfaceOverride");

    const zeroVector = Vector3.field("zeroVector").value;
    const oneVector = Vector3.field("oneVector").value;
    const upVector = Vector3.field("upVector").value;
    const downVector = Vector3.field("downVector").value;
    const identityQuaternion = Quaternion.field("identityQuaternion").value;

    const leftHandTransform = GorillaTagger.field("leftHandTransform").value;
    const rightHandTransform = GorillaTagger.field("rightHandTransform").value;
    const headCollider = GorillaTagger.field("headCollider").value;
    const bodyCollider = GorillaTagger.field("bodyCollider").value;

    const arial = Resources.method("GetBuiltinResource", 1).inflate(Font).invoke(Il2Cpp.string("Arial.ttf"));

    // -----------------------------------------------------------------------
    // Low-level IL2CPP helpers (same calls as the proven ii Quest baseline)
    // -----------------------------------------------------------------------
    function Destroy(object: any) {
        Object.method("Destroy", 1).invoke(object);
    }
    function DestroyDelayed(object: any, delay: number) {
        Object.method("Destroy", 2).invoke(object, delay);
    }
    // Every .method()/.field() lookup on the bridge does a native name lookup and allocates a
    // string; .inflate() runs MakeGenericMethod. The menu and the tick loop call these helpers
    // many times per frame, so bound wrappers are cached by object handle + member name.
    const memberCache = new Map<string, any>();
    function cm(obj: any, name: string, count = -1) {
        const key = obj.handle.toString() + "|" + name + "|" + count;
        let m = memberCache.get(key);
        if (m === undefined) {
            if (memberCache.size > 6000) memberCache.clear();
            m = obj.method(name, count);
            memberCache.set(key, m);
        }
        return m;
    }
    const genericCache = new Map<string, any>();
    function generic(objClass: any, name: string, type: any) {
        const key = objClass.type.name + "|" + name + "|" + type.type.name;
        let m = genericCache.get(key);
        if (m === undefined) {
            m = objClass.method(name).inflate(type);
            genericCache.set(key, m);
        }
        return m;
    }
    function getComponent(obj: any, type: any) {
        return generic(obj.class, "GetComponent", type).bind(obj).invoke();
    }
    function getComponentInParent(obj: any, type: any) {
        return generic(obj.class, "GetComponentInParent", type).bind(obj).invoke();
    }
    function addComponent(obj: any, type: any) {
        return generic(obj.class, "AddComponent", type).bind(obj).invoke();
    }
    function getObject(path: string) {
        return GameObject.method("Find", 1).invoke(Il2Cpp.string(path));
    }
    function getTransform(obj: any) {
        return cm(obj, "get_transform").invoke();
    }
    function playerIsLocal(player: any) {
        return cm(player, "get_isLocal").invoke();
    }
    function getPos(t: any) {
        return cm(t, "get_position").invoke();
    }
    function getRot(t: any) {
        return cm(t, "get_rotation").invoke();
    }
    function getFwd(t: any) {
        return cm(t, "get_forward").invoke();
    }

    const vAdd = (a: any, b: any) => Vector3.method("op_Addition", 2).invoke(a, b);
    const vSub = (a: any, b: any) => Vector3.method("op_Subtraction", 2).invoke(a, b);
    const vMul = (a: any, b: any) => Vector3.method("op_Multiply", 2).invoke(a, b);
    const vDiv = (a: any, b: any) => Vector3.method("op_Division", 2).invoke(a, b);
    const vDist = (a: any, b: any) => Vector3.method("Distance").invoke(a, b);
    const vNorm = (a: any) => Vector3.method("Normalize").invoke(a);
    const vLerp = (a: any, b: any, t: number) => Vector3.method("Lerp").invoke(a, b, t);
    const vEq = (a: any, b: any) => Vector3.method("op_Equality").invoke(a, b);
    const qMul = (a: any, b: any) => Quaternion.method("op_Multiply", 2).invoke(a, b);
    const qEuler = (x: number, y: number, z: number) => Quaternion.method("Euler").invoke(x, y, z);

    // Rigidbody velocity: Unity 6 exposes linearVelocity, older builds expose velocity.
    let rbLinear: boolean | null = null;
    function getVel() {
        if (rbLinear !== false) {
            try {
                const v = rigidbody.method("get_linearVelocity").invoke();
                rbLinear = true;
                return v;
            } catch (e) {
                rbLinear = false;
            }
        }
        return rigidbody.method("get_velocity").invoke();
    }
    function setVel(v: any) {
        if (rbLinear !== false) {
            try {
                rigidbody.method("set_linearVelocity").invoke(v);
                rbLinear = true;
                return;
            } catch (e) {
                rbLinear = false;
            }
        }
        rigidbody.method("set_velocity").invoke(v);
    }

    function world2Player(position: any) {
        position = vSub(position, getPos(getTransform(bodyCollider)));
        position = vAdd(position, getPos(getTransform(GorillaTagger)));
        return position;
    }

    function teleportPlayer(position: any) {
        GTPlayer.method("TeleportTo", 3).invoke(world2Player(position), getRot(getTransform(GTPlayer)), false);
    }

    function sendAllOutgoing() {
        MonkeAgentInst.field("rpcErrorMax").value = Number.MAX_SAFE_INTEGER;
        MonkeAgentInst.field("rpcCallLimit").value = Number.MAX_SAFE_INTEGER;
        MonkeAgentInst.field("logErrorMax").value = Number.MAX_SAFE_INTEGER;
        PhotonNetwork.method("set_MaxResendsBeforeDisconnect").invoke(Number.MAX_SAFE_INTEGER);
        PhotonNetwork.method("set_QuickResends").invoke(Number.MAX_SAFE_INTEGER);
        PhotonNetwork.method("SendAllOutgoingCommands").invoke();
    }
    function serialize() {
        PhotonNetwork.method("RunViewUpdate").invoke();
    }

    function getVrRigs() {
        return GorillaParent.field("vrrigs").value;
    }
    function rigCount(): number {
        return getVrRigs().method("get_Count").invoke();
    }
    function rigAt(i: number) {
        return getVrRigs().method("get_Item").invoke(i);
    }
    function randomRig() {
        const count = rigCount();
        if (count <= 0) return null;
        return rigAt(Math.floor(Math.random() * count));
    }

    function updateClipColliders(enabled: boolean) {
        const colliders = Object.method("FindObjectsOfType").inflate(MeshCollider).invoke();
        const count = colliders.length !== undefined ? colliders.length : colliders.method("get_Length").invoke();
        for (let i = 0; i < count; i++) {
            const c = colliders.get ? colliders.get(i) : colliders.method("get_Item").invoke(i);
            if (c != null) c.method("set_enabled").invoke(enabled);
        }
    }

    // -----------------------------------------------------------------------
    // Menu drawing helpers
    // -----------------------------------------------------------------------
    // Menu text lives on a primitive object so it gets a RectTransform + Text component.
    // The primitive's collider is disabled and destroyed right away and the object is put
    // on layer 2 (Ignore Raycast), so no piece of the menu can collide with the player.
    function renderMenuText(canvasObject: any, text: string, color: number[], pos: any, size: any) {
        const obj = GameObject.method("CreatePrimitive").invoke(3);
        const col = getComponent(obj, BoxCollider);
        if (col != null) {
            col.method("set_enabled").invoke(false);
            Destroy(col);
        }
        getComponent(obj, Renderer).method("set_enabled").invoke(false);
        obj.method("set_layer").invoke(2);
        getTransform(obj).method("SetParent", 2).invoke(getTransform(canvasObject), false);
        const title = addComponent(obj, Text);
        cm(title, "set_text", 1).invoke(Il2Cpp.string(text));
        cm(title, "set_font", 1).invoke(arial);
        // Best Fit is off: a text change only rebuilds the small text mesh (Unity Best Fit re-fit
        // the text at many font sizes and stalled every category change 70-750 ms and the first
        // clicks 70-120 ms). The visual size comes from the text transform scale (0.45 matches
        // the size Best Fit produced).
        cm(title, "set_fontSize", 1).invoke(8);
        cm(title, "set_color", 1).invoke(color);
        cm(title, "set_fontStyle", 1).invoke(2);
        cm(title, "set_alignment", 1).invoke(4);
        cm(title, "set_resizeTextForBestFit", 1).invoke(false);
        cm(title, "set_horizontalOverflow", 1).invoke(1);
        cm(title, "set_verticalOverflow", 1).invoke(1);

        const rectTransform = getComponent(title, RectTransform);
        cm(rectTransform, "set_sizeDelta").invoke(size);
        cm(rectTransform, "set_localScale").invoke([0.45, 0.45, 0.45]);
        cm(rectTransform, "set_position").invoke(pos);
        cm(rectTransform, "set_rotation").invoke(Quaternion.method("Euler").invoke(180.0, 90.0, 90.0));
        return title;
    }

    function createObject(pos: any = zeroVector, rot: any = identityQuaternion, scale: any = oneVector, primitiveType = 3, colorArr: number[] = [1, 1, 1, 1], parent: any = null) {
        const obj = GameObject.method("CreatePrimitive").invoke(primitiveType);
        const renderer = getComponent(obj, Renderer);
        if (colorArr[3] == 0) {
            renderer.method("set_enabled").invoke(false);
        } else {
            const material = renderer.method("get_material").invoke();
            material.method("set_shader").invoke(UberShader);
            material.method("set_color").invoke(colorArr);
        }
        const transform = getTransform(obj);
        if (parent != null) transform.method("SetParent", 2).invoke(parent, false);
        transform.method("set_position").invoke(pos);
        transform.method("set_rotation").invoke(rot);
        transform.method("set_localScale").invoke(scale);
        return obj;
    }

    // -----------------------------------------------------------------------
    // Pooled menu state. The menu is built once and kept alive; opening, closing,
    // page changes, clicks and notifications only toggle or update the pooled objects
    // in place. Rebuilding the whole menu on every click was the cause of the lag.
    // -----------------------------------------------------------------------
    const MAX_PAGE_SIZE = 16;
    const BASE_MENU_SCALE = [0.1, 0.3, 0.3825];
    let menuOpen = false;
    let menuBuilt = false;
    let menuDirty = true;

    // Menu Settings category flags (Menu Settings -> text styles, hiding parts, menu shape).
    let oneHandMenu = false;
    let physicalMenu = false;
    let thinMenu = false;
    let longMenu = false;
    let flipMenu = false;
    let hideTitle = false;
    let noPageNumber = false;
    let hidePointer = false;
    let disableNotificationsFlag = false;
    let disableDisconnectButton = false;
    let disableReturnButton = false;
    let disablePageButtons = false;
    let doButtonsVibrate = true;
    let underlineText = false;
    let strikethroughText = false;
    let smallCapsText = false;
    let redactText = false;
    let lowercaseMode = false;
    let uppercaseMode = false;
    let notificationTime = 5;

    // Menu Settings + gun options (wired by ext/menu3.ts). The fields are read every frame here.
    const GUN_VARIATION_NAMES = ["Default", "Lightning", "Wavy", "Blocky", "Zigzag", "Spring", "Bouncy", "Audio", "Bezier", "Rope"];
    const GUN_DIRECTION_NAMES = ["Default", "Legacy", "Laser", "Finger", "Face"];
    const GUN_QUALITY_NAMES = ["Potato", "Low", "Normal", "High", "Extreme"];
    const GUN_QUALITY_VALUES = [10, 25, 50, 100, 250];
    const POINTER_POSITIONS = [[0, -0.1, 0], [0, -0.1, -0.15], [0, 0.1, -0.05], [0, 0.0666, 0.1]];
    const POINTER_POSITION_NAMES = ["Default", "Back", "Up", "Forward"];
    const NOTIF_SOUND_NAMES = ["Default", "Wood", "Keyboard", "Bubble", "Jar", "Slap"];
    const NOTIF_SOUND_IDS = [67, 9, 66, 84, 106, 338];
    const SOUNDPACK_NAMES = ["Default", "Wood", "Keyboard", "Bubble", "Jar", "Slap"];
    const SOUNDPACK_IDS = [67, 9, 66, 84, 106, 338];
    const PAGE_TYPE_NAMES = ["Arrows", "Double", "Guillemets", "Swap", "Swap Double", "Swap Guillemets"];
    const PAGE_TYPE_GLYPHS = [["<", ">"], ["<<", ">>"], ["\u00ab", "\u00bb"], [">", "<"], [">>", "<<"], ["\u00bb", "\u00ab"]];
    const FUN_FACTS = [
        "Gorilla Tag was released in 2021.",
        "Gorillas can climb with their hands only.",
        "A group of gorillas is called a troop.",
        "Gorillas build nests to sleep in every night.",
        "Gorillas can learn sign language.",
        "Gorillas are mostly herbivores.",
        "Gorillas share about 98 percent of human DNA.",
        "The oldest gorilla in captivity lived past 60.",
        "Gorillas have unique nose prints, like fingerprints.",
        "A gorilla's arms are longer than its legs."
    ];
    // Menu appearance / behavior options wired by ext/settings3.ts (Menu Settings + Visual Settings leftovers).
    const CUSTOM_ACCENTS = [[1, 0.45, 0], [0, 0.8, 0.8], [0.2, 0.9, 0.3], [0.9, 0.2, 0.6], [0.95, 0.85, 0.2], [0.3, 0.5, 1], [1, 1, 1], [0.55, 0.2, 0.9]];
    const CUSTOM_ACCENT_NAMES = ["Orange", "Cyan", "Green", "Pink", "Gold", "Blue", "White", "Purple"];
    const CUSTOM_BGS = [[0.05, 0.05, 0.08, 0.6], [0.1, 0.02, 0.02, 0.6], [0.02, 0.08, 0.04, 0.6], [0.12, 0.1, 0.02, 0.6]];
    const CUSTOM_BG_NAMES = ["Slate", "Red", "Green", "Gold"];
    const CUSTOM_NAMES = ["Seralyth", "Seralyth+", "Quest Menu", "Seralyth 5.0.1"];
    const WATERMARKS = ["", "gg/seralyth", "Quest port", "build 1.1.0"];
    const JOYSTICK_OFFSETS = [[0, 0.1, 0.5], [0.15, 0.2, 0.45], [-0.15, 0.1, 0.5], [0, -0.15, 0.55]];
    const JOYSTICK_POS_NAMES = ["Center", "Right", "Left", "Low"];
    const FONT_STYLES = [0, 1, 2, 3];
    const FONT_STYLE_NAMES = ["Normal", "Bold", "Italic", "Bold Italic"];
    const PREFS_KEY = "seralyth_quest_prefs";
    const PREFS_BACKUP_KEY = "seralyth_quest_prefs_backup";
    // Scalar options saved by Save Preferences / restored by Load Preferences.
    const MENU_CTL_PREF_KEYS = [
        "checkboxButtons", "allowFavoriting", "toggleMenuButton", "hideSettings", "alphabetize", "vibrantColors",
        "buttonClickVolume", "soundOnError", "notifSoundIndex", "pointerIndex", "characterDistance", "pageType",
        "gunSounds", "gunVibrations", "gunParticles", "swapGunHand", "smallGunPointer", "smoothGunPointer", "disableGunPointer",
        "disableGunLine", "gunVariation", "gunDirection", "gunLineQualityIndex", "soundPackIndex", "sizeChangerButtonsDisabled",
        "cycleSpeedIndex", "nameCycleDelay",
        "joystickMenu", "barkMenu", "wristMenu", "watchMenu", "joystickPosIndex",
        "shinyMenu", "crystallizeMenu", "explodeMenu", "roundMenu", "zeroGravityMenu", "menuCollisions",
        "customNameIndex", "watermarkIndex", "disableWatermark", "disableBoardColors", "disableCustomTextColors",
        "customTheme", "customThemeIndex", "customBg", "customBgIndex",
        "dynamicAnimations", "slowDynamicAnimations", "horizontalGradients", "scrollingGradients", "dynamicSounds",
        "incrementalBoost", "exclusivePageSounds", "particleSpawnEffect", "griplessGuns", "triggerlessGuns", "hardGunLock",
        "serversidedButtonSounds", "stackNotifications", "hideNotifsOnCam", "hideTextOnCam", "swapGuiColors",
        "customFontOn", "fontCycleIndex", "rapidFontChanger", "incrementalButtonsDisabled", "autosaveDisabled"
    ];
    let stackList: { text: string; until: number }[] = [];
    let particleDots: { obj: any; until: number }[] = [];
    let roundPlate: any = null;
    let roundPlateMat: any = null;
    let roundShown = false;
    let explodeOn = false;
    let menuColliderObj: any = null;
    let menuColliderOn = false;
    let animWasOn = false;
    let autoSaveNext = 30;
    let rapidFontNext = 0;
    let rapidFontIndex = 0;
    let notifLayerOn = false;
    let textLayerOn = false;
    let slotColorKey: string[] = [];
    let slotBaseZ: number[] = [];
    let gunLockRig: any = null;
    let gunLockUntil = 0;
    let charScaleCache = -1;
    let prevMenuHeld = false;
    let menuToggleLatched = false;
    const menuCtl: any = {
        checkboxButtons: false, allowFavoriting: true, toggleMenuButton: true, hideSettings: false,
        alphabetize: false, unloaded: false, disorganized: false, vibrantColors: false,
        buttonClickVolume: 3, soundOnError: false, notifSoundIndex: 0,
        pointerIndex: 0, characterDistance: 0, pageType: 0, annoyingMode: false,
        gunSounds: false, gunVibrations: false, gunParticles: false, swapGunHand: false, smallGunPointer: false,
        smoothGunPointer: false, disableGunPointer: false, disableGunLine: false,
        gunVariation: 0, gunDirection: 0, gunLineQualityIndex: 2, soundPackIndex: 0, sizeChangerButtonsDisabled: false,
        joystickMenu: false, barkMenu: false, wristMenu: false, watchMenu: false, joystickPosIndex: 0,
        shinyMenu: false, crystallizeMenu: false, explodeMenu: false, roundMenu: false, zeroGravityMenu: false, menuCollisions: false,
        customNameIndex: 0, watermarkIndex: 0, disableWatermark: false,
        disableBoardColors: false, disableCustomTextColors: false,
        customTheme: false, customThemeIndex: 0, customBg: false, customBgIndex: 0,
        dynamicAnimations: false, slowDynamicAnimations: false, horizontalGradients: false, scrollingGradients: false, dynamicSounds: false,
        incrementalBoost: false, exclusivePageSounds: false, particleSpawnEffect: false,
        griplessGuns: false, triggerlessGuns: false, hardGunLock: false, serversidedButtonSounds: false,
        stackNotifications: false, hideNotifsOnCam: false, hideTextOnCam: false,
        swapGuiColors: false, customFontOn: false, fontCycleIndex: 2, rapidFontChanger: false,
        incrementalButtonsDisabled: false, autosaveDisabled: false, customQuestScore: 69,
        cycleSpeedIndex: 2, nameCycleDelay: 1.0,
        gunSpawned: false, lastGunSpawned: false, lastGunTrigger: false, lastGunSpawnedVibration: false,
        names: {
            variation: GUN_VARIATION_NAMES, direction: GUN_DIRECTION_NAMES, quality: GUN_QUALITY_NAMES,
            pointer: POINTER_POSITION_NAMES, notifSound: NOTIF_SOUND_NAMES, soundPack: SOUNDPACK_NAMES, pageType: PAGE_TYPE_NAMES,
            customAccents: CUSTOM_ACCENT_NAMES, customBgs: CUSTOM_BG_NAMES, fonts: FONT_STYLE_NAMES,
            joystickPos: JOYSTICK_POS_NAMES, customNames: CUSTOM_NAMES, watermarks: WATERMARKS
        },
        applySoundPack: () => {
            const i = clampNumber(menuCtl.soundPackIndex, 0, SOUNDPACK_NAMES.length - 1);
            buttonSoundName = SOUNDPACK_NAMES[i];
            buttonSoundId = SOUNDPACK_IDS[i];
        },
        applyPageType: () => applyPageType(),
        applyPointerPosition: () => {
            if (reference != null) {
                try {
                    getTransform(reference).method("set_localPosition").invoke(POINTER_POSITIONS[clampNumber(menuCtl.pointerIndex, 0, POINTER_POSITIONS.length - 1)]);
                } catch (e) {
                    logError("pointer position", e);
                }
            }
        },
        applyCharacterDistance: () => { charScaleCache = -1; menuDirty = true; },
        applyBoardFx: () => { themeDirty = true; menuDirty = true; slotEnabledCache.length = 0; slotColorKey.length = 0; titleCache = ""; scaleCacheX = -1; },
        applyFont: () => { styleDirty = true; menuDirty = true; },
        savePreferences: (quiet?: boolean) => savePreferences(!!quiet),
        loadPreferences: () => loadPreferences(),
        backupPreferences: () => backupPreferences(),
        disorganize: () => disorganizeMenu(),
        panic: () => panicMenu(),
        unload: () => unloadMenuNow()
    };

    // Cached UI state: a click only sends the text, color or scale values that really changed.
    let themeDirty = true;
    let styleDirty = true;

    // Text scale state (see fittedTextScale). Text size in this runtime does not follow
    // Text.fontSize (8, 18 and 40 render the same), so the size is set on the text transform.
    const TEXT_SCALE_BASE = 0.45;
    const TEXT_EM = 0.185;
    const TEXT_MAX_W = 0.97;
    let layoutTextH = 0.1;
    let titleScaleCur = TEXT_SCALE_BASE;
    let notifScaleCur = TEXT_SCALE_BASE;
    const slotScaleCur: number[] = [];
    let titleRect: any = null;
    let notifRect: any = null;
    let titleCache = "";
    let notifCache = "";
    const slotTextCache: string[] = [];
    const slotEnabledCache: boolean[] = [];
    let scaleCacheX = -1;
    let scaleCacheY = -1;
    let scaleCacheZ = -1;
    let mainCamTransform: any = null;
    let menuBaseScale: any = null;
    let menuTransform: any = null;
    let menuBgMat: any = null;
    let menuBgTransform: any = null;
    let canvasGo: any = null;
    let titleText: any = null;
    let notifText: any = null;
    const labelTexts: any[] = [];
    const helperButtons: any[] = [];
    const slotButtons: any[] = [];
    const slotTexts: any[] = [];
    const slotTextRect: any[] = [];
    const slotNames: string[] = [];
    const slotActive: boolean[] = [];
    let layoutPageSize = -1;
    let enabledButtons: SBtn[] = [];
    let qSlerp: any = null;

    // Stack Notifications: the live notifications (up to 4) joined by new lines; otherwise the latest one only.
    function notificationSource(): string {
        if (!menuCtl.stackNotifications) return currentNotification;
        const parts: string[] = [];
        for (const s of stackList) if (time <= s.until) parts.push(s.text);
        return parts.join("\n");
    }

    function sendNotification(notificationText: string, requiresReload = true, clearTime = 5) {
        const isOld = currentNotification == notificationText;
        const duration = clearTime === 5 ? notificationTime : clearTime;
        notificationResetTime = time + duration;
        currentNotification = notificationText;
        if (menuCtl.stackNotifications) {
            stackList.push({ text: notificationText, until: time + duration });
            if (stackList.length > 4) stackList.shift();
        } else {
            stackList.length = 0;
        }
        const shown = disableNotificationsFlag ? "" : styleText(notificationSource());
        if (menuOpen && notifText != null && notifCache !== shown) {
            notifCache = shown;
            setText(notifText, shown);
        }
        if (requiresReload && !isOld) {
            if (menuCtl.soundOnError && notificationText.indexOf("<color=red>ERROR</color>") >= 0) playNotificationSound();
            reloadMenu();
        }
    }

    let lastNotifSoundTime = 0;
    function playNotificationSound(): void {
        if (time - lastNotifSoundTime < 0.25) return;
        lastNotifSoundTime = time;
        try {
            LocalRig.method("PlayHandTapLocal").invoke(NOTIF_SOUND_IDS[clampNumber(menuCtl.notifSoundIndex, 0, NOTIF_SOUND_IDS.length - 1)], false, 0.3);
        } catch (e) {
            /* notification sound is cosmetic */
        }
    }

    // Page button glyphs (see PAGE_TYPE_NAMES): the Quest menu keeps both page buttons on the right
    // side and changes the arrow style, including swapped pairs for the "Swap..." types.
    function applyPageType(): void {
        const g = PAGE_TYPE_GLYPHS[clampNumber(menuCtl.pageType, 0, PAGE_TYPE_GLYPHS.length - 1)];
        if (labelTexts.length >= 4) {
            try {
                setText(labelTexts[2], g[0]);
                setText(labelTexts[3], g[1]);
            } catch (e) {
                logError("page type", e);
            }
        }
        menuDirty = true;
    }

    // Marks the open menu for an in-place refresh on the next frame (no objects are rebuilt).
    function reloadMenu() {
        menuDirty = true;
    }

    function rgba255(c: number[] | null, fallback: number[]): number[] {
        const v = c ?? fallback;
        return [v[0] / 255, v[1] / 255, v[2] / 255, v[3] / 255];
    }

    function setText(textComp: any, s: string) {
        cm(textComp, "set_text", 1).invoke(Il2Cpp.string(s));
    }

    function applyTheme(index: number) {
        const theme = THEMES[index];
        const defBg = [118, 6, 252, 128];
        themeIndex = index;
        bgColor = rgba255(theme.bg, defBg);
        menuBackgroundColor = rgba255(theme.menuBg, [22, 22, 22, 128]);
        buttonColor = rgba255(theme.btn, [118, 6, 252, 255]);
        buttonPressedColor = rgba255(theme.pressed, [88, 6, 186, 255]);
        textColor = rgba255(theme.text, [255, 255, 255, 255]);
        // Custom Menu Theme: the chosen custom accent replaces the theme button/background colors.
        if (menuCtl.customTheme) {
            const acc = CUSTOM_ACCENTS[clampNumber(menuCtl.customThemeIndex, 0, CUSTOM_ACCENTS.length - 1)];
            buttonColor = [acc[0], acc[1], acc[2], 1];
            buttonPressedColor = [acc[0] * 0.6, acc[1] * 0.6, acc[2] * 0.6, 1];
            bgColor = [acc[0], acc[1], acc[2], bgColor[3]];
        }
        if (boardMaterial != null && !menuCtl.disableBoardColors) {
            try {
                let boardCol = menuBackgroundColor;
                if (menuCtl.customTheme) {
                    const acc2 = CUSTOM_ACCENTS[clampNumber(menuCtl.customThemeIndex, 0, CUSTOM_ACCENTS.length - 1)];
                    boardCol = [acc2[0] * 0.25, acc2[1] * 0.25, acc2[2] * 0.25, boardCol[3]];
                }
                cm(boardMaterial, "set_color", 1).invoke(boardCol);
            } catch (e) {
                /* board material is cosmetic */
            }
        }
        themeDirty = true;
        slotEnabledCache.length = 0;
        menuDirty = true;
    }

    // -----------------------------------------------------------------------
    // Favorites / category helpers
    // -----------------------------------------------------------------------
    function toggleFavorite(b: SBtn) {
        if (b.t === "Exit Favorite Mods" || b.t === "Exit Enabled Mods") return;
        const i = favorites.indexOf(b.t);
        if (i >= 0) {
            favorites.splice(i, 1);
            if (buttonNotifications) sendNotification("<color=grey>[</color><color=yellow>FAVORITES</color><color=grey>]</color> Removed from favorites.", false);
        } else {
            favorites.push(b.t);
            if (buttonNotifications) sendNotification("<color=grey>[</color><color=yellow>FAVORITES</color><color=grey>]</color> Added to favorites.", false);
        }
    }

    function openCategory(name: string) {
        const idx = CATEGORY_NAMES.indexOf(name);
        if (idx < 0) return;
        currentCategory = idx;
        currentPage = 0;
    }

    function getRenderButtons(): SBtn[] {
        const name = CATEGORY_NAMES[currentCategory];
        let list: SBtn[];
        if (name === "Favorite Mods") {
            list = [];
            const exitBtn = byText.get("Exit Favorite Mods");
            if (exitBtn) list.push(exitBtn);
            for (const t of favorites) {
                const b = byText.get(t);
                if (b) list.push(b);
            }
        } else if (name === "Enabled Mods") {
            list = [];
            const exitBtn = byText.get("Exit Enabled Mods");
            if (exitBtn) list.push(exitBtn);
            const enabled: SBtn[] = [];
            for (const cat of cats) for (const b of cat) if (b.enabled && b !== exitBtn) enabled.push(b);
            enabled.sort((a, b) => (a.t < b.t ? -1 : a.t > b.t ? 1 : 0));
            list = list.concat(enabled);
        } else {
            list = cats[currentCategory];
        }
        // Hide Settings (Seralyth: "Hides all settings from the Enabled Mods tab"): only the Enabled
        // Mods list is filtered, the Settings shortcut always stays reachable.
        if (name === "Enabled Mods") {
            if (menuCtl.hideSettings) list = list.filter((b) => !(CATEGORY_NAMES[b.srcCat] ?? "").includes("Settings"));
        }
        // Seralyth Alphabetize Menu: sorts the buttons of the category that is shown.
        if (menuCtl.alphabetize && name !== "Enabled Mods" && name !== "Favorite Mods") {
            list = list.slice().sort((a, b) => {
                const x = stripTags(a.o ?? a.t).toLowerCase();
                const y = stripTags(b.o ?? b.t).toLowerCase();
                return x < y ? -1 : x > y ? 1 : 0;
            });
        }
        // Seralyth shows this label when a category has no entries or only its "Returns you back..." exit button.
        if (list.length === 0 || (list.length === 1 && (list[0].p ?? "").includes("Returns you back to the"))) {
            list = list.concat([EMPTY_LABEL]);
        }
        return list;
    }

    function lastPageIndex(): number {
        return Math.max(0, Math.ceil(getRenderButtons().length / pageSize) - 1);
    }

    // -----------------------------------------------------------------------
    // Menu shell (layout mirrors the ii Quest baseline; colors/name/defaults are Seralyth's)
    // -----------------------------------------------------------------------
    function makeMenuButton(name: string, pos: any, scale: any) {
        const go = GameObject.method("CreatePrimitive").invoke(3);
        const col = getComponent(go, BoxCollider);
        col.method("set_isTrigger").invoke(true);
        go.method("set_name").invoke(Il2Cpp.string(name));
        addComponent(go, GorillaReportButton);
        const renderer = getComponent(go, Renderer);
        const mat = cm(renderer, "get_material").invoke();
        cm(mat, "set_shader", 1).invoke(UberShader);
        cm(mat, "set_color", 1).invoke(buttonColor);
        const t = getTransform(go);
        cm(t, "SetParent", 2).invoke(menuTransform, false);
        cm(t, "set_position").invoke(pos);
        cm(t, "set_rotation").invoke(identityQuaternion);
        cm(t, "set_localScale").invoke(scale);
        return { go, mat, col };
    }

    function setupMenuMesh(go: any) {
        // Primitives are created with a solid BoxCollider. Disable it immediately (an Object.Destroy
        // only happens at the end of the frame) and destroy it, so nothing is ever solid.
        const col = getComponent(go, BoxCollider);
        if (col != null) {
            col.method("set_enabled").invoke(false);
            Destroy(col);
        }
        getComponent(go, Renderer).method("set_enabled").invoke(false);
        go.method("set_layer").invoke(2);
    }

    function buildMenu() {
        menuBuilt = true;
        const root = GameObject.method("CreatePrimitive").invoke(3);
        setupMenuMesh(root);
        const rootT = getTransform(root);
        cm(rootT, "set_position").invoke(zeroVector);
        cm(rootT, "set_rotation").invoke(identityQuaternion);
        cm(rootT, "set_localScale").invoke(BASE_MENU_SCALE);
        Object.method("DontDestroyOnLoad", 1).invoke(root);
        menu = root;
        menuTransform = rootT;
        menuBaseScale = cm(rootT, "get_localScale").invoke();

        const bg = GameObject.method("CreatePrimitive").invoke(3);
        setupMenuMesh(bg);
        const bgRenderer = getComponent(bg, Renderer);
        bgRenderer.method("set_enabled").invoke(true);
        menuBgMat = cm(bgRenderer, "get_material").invoke();
        cm(menuBgMat, "set_shader", 1).invoke(UberShader);
        cm(menuBgMat, "set_color", 1).invoke(menuBackgroundColor);
        menuBgTransform = getTransform(bg);
        cm(menuBgTransform, "SetParent", 2).invoke(rootT, false);
        cm(menuBgTransform, "set_position").invoke([0.1, 0, 0]);
        cm(menuBgTransform, "set_rotation").invoke(identityQuaternion);
        cm(menuBgTransform, "set_localScale").invoke([0.1, 1, 1]);

        const canvasObj = GameObject.method("CreatePrimitive").invoke(3);
        setupMenuMesh(canvasObj);
        const canvasT = getTransform(canvasObj);
        cm(canvasT, "SetParent", 2).invoke(rootT, false);
        cm(canvasT, "set_position").invoke(zeroVector);
        cm(canvasT, "set_rotation").invoke(identityQuaternion);
        cm(canvasT, "set_localScale").invoke(oneVector);
        const canvas = addComponent(canvasObj, Canvas);
        cm(canvas, "set_renderMode", 1).invoke(2);
        const canvasScaler = addComponent(canvasObj, CanvasScaler);
        cm(canvasScaler, "set_dynamicPixelsPerUnit", 1).invoke(2500.0);
        addComponent(canvasObj, GraphicRaycaster);
        canvasGo = canvasObj;

        titleText = renderMenuText(canvasGo, "", textColor, [0.11, 0, 0.175], [1, 0.1]);
        notifText = renderMenuText(canvasGo, "", textColor, [0.11, 0, 0.275], [1, 0.1]);
        titleRect = getComponent(titleText, RectTransform);
        notifRect = getComponent(notifText, RectTransform);
        labelTexts.push(renderMenuText(canvasGo, "Disconnect", textColor, [0.11, 0, 0.225], [1, 0.1]));
        labelTexts.push(renderMenuText(canvasGo, "<", textColor, [0.11, -0.175, -0.225], [1, 0.1]));
        labelTexts.push(renderMenuText(canvasGo, "<", textColor, [0.11, 0.2, 0], [1, 0.1]));
        labelTexts.push(renderMenuText(canvasGo, ">", textColor, [0.11, -0.2, 0], [1, 0.1]));

        // Helper buttons use names that cannot collide with Seralyth catalog button texts.
        helperButtons.push(makeMenuButton("@SeralythHiddenDisconnect", [0.1, 0.0, 0.225], [0.09, 0.9, 0.08]));
        helperButtons.push(makeMenuButton("@GlobalReturn", [0.1, -0.175, -0.225], [0.09, 0.09, 0.09]));
        helperButtons.push(makeMenuButton("@PreviousPage", [0.1, 0.2, 0], [0.09, 0.2, 0.9]));
        helperButtons.push(makeMenuButton("@NextPage", [0.1, -0.2, 0], [0.09, 0.2, 0.9]));

        // Row pool (the largest selectable page size); rows are reused for every page.
        for (let i = 0; i < MAX_PAGE_SIZE; i++) {
            const b = makeMenuButton("@SeralythSlot" + i, [0.105, 0, 0], [0.09, 0.9, 0.08]);
            slotButtons.push(b);
            const t = renderMenuText(canvasGo, "", textColor, [0.11, 0, 0], [1, 0.1]);
            slotTexts.push(t);
            slotTextRect.push(getComponent(t, RectTransform));
            slotNames.push("");
            slotActive.push(false);
            cm(b.go, "SetActive").invoke(false);
        }
        layoutPageSize = -1;
        titleCache = "";
        notifCache = "";
        slotTextCache.length = 0;
        slotEnabledCache.length = 0;
        styleDirty = true;
        themeDirty = true;
        applyHelperVisibility();
        menuDirty = true;
        titleScaleCur = TEXT_SCALE_BASE;
        notifScaleCur = TEXT_SCALE_BASE;
        slotScaleCur.length = 0;
        layoutTextH = 0.1;
    }

    function applySlotLayout() {
        // Slot buttons are children of the menu root and slot labels are children of the canvas; both
        // inherit the root scale BASE_MENU_SCALE. Local positions must divide by that scale, so the
        // rows land at the same place as when they were created with world positions at the origin.
        const invX = 1 / BASE_MENU_SCALE[0];
        const invZ = 1 / BASE_MENU_SCALE[2];
        const rows = pageSize;
        let spacing: number, startZ: number, textH: number, buttonZ: number;
        if (rows <= 8) {
            spacing = 0.04;
            startZ = 0.13;
            textH = 0.1;
            buttonZ = 0.08;
        } else {
            spacing = 0.28 / rows;
            startZ = 0.14 - spacing / 2;
            // textH and buttonZ are local sizes under the root scale; divide by its z scale so the
            // rows keep their proportion to the row pitch (same as the <= 8 branch).
            textH = spacing * 0.9 * invZ;
            buttonZ = spacing * 0.72 * invZ;
        }
        layoutPageSize = rows;
        layoutTextH = textH;
        const slotScale = TEXT_SCALE_BASE * textH / 0.1;
        for (let i = 0; i < MAX_PAGE_SIZE; i++) {
            const z = startZ - i * spacing;
            slotBaseZ[i] = z;
            cm(slotTextRect[i], "set_localScale").invoke([slotScale, slotScale, slotScale]);
            slotScaleCur[i] = slotScale;
            cm(slotTextRect[i], "set_localPosition").invoke([0.11 * invX, 0, z * invZ]);
            const bt = getTransform(slotButtons[i].go);
            cm(bt, "set_localPosition").invoke([0.105 * invX, 0, z * invZ]);
            cm(bt, "set_localScale").invoke([0.09, 0.9, buttonZ]);
        }
    }

    function hsvRowRgb(h: number, s: number, v: number): number[] {
        const hh = ((h % 1) + 1) % 1;
        const i = Math.floor(hh * 6) % 6;
        const f = hh * 6 - Math.floor(hh * 6);
        const p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
        switch (i) {
            case 0: return [v, t, p];
            case 1: return [q, v, p];
            case 2: return [p, v, t];
            case 3: return [p, q, v];
            case 4: return [t, p, v];
            default: return [v, p, q];
        }
    }
    // Row color for the current GUI options (enabled / pressed, Swap GUI Colors, gradients, Shiny Menu).
    function rowColor(i: number, enabled: boolean): number[] {
        const swap = !!menuCtl.swapGuiColors;
        let c = enabled ? (swap ? buttonColor : buttonPressedColor) : (swap ? buttonPressedColor : buttonColor);
        if (menuCtl.horizontalGradients || menuCtl.scrollingGradients) {
            const base = i / Math.max(1, pageSize - 1);
            const h = (menuCtl.scrollingGradients ? time * 0.15 : 0) + base * 0.35 + (enabled ? 0.08 : 0);
            const hc = hsvRowRgb(h, 0.85, 0.95);
            return [hc[0], hc[1], hc[2], 1];
        }
        if (menuCtl.shinyMenu) {
            const pulse = 0.8 + 0.2 * Math.sin(time * 5 + i * 0.5);
            c = [c[0] * pulse, c[1] * pulse, c[2] * pulse, c[3]];
        }
        return c;
    }

    function applyThemeColors() {
        // menuStyle lets ext modules tint or fade the board (Transparent Menu and similar).
        let bgBase = menuStyle.bgColor != null ? menuStyle.bgColor : menuBackgroundColor;
        if (menuCtl.customBg) {
            const cb = CUSTOM_BGS[clampNumber(menuCtl.customBgIndex, 0, CUSTOM_BGS.length - 1)];
            bgBase = [cb[0], cb[1], cb[2], cb[3]];
        }
        if (menuCtl.crystallizeMenu) bgBase = [0.55, 0.9, 1, 0.45];
        const bgOut = menuStyle.bgAlpha === 1 ? bgBase : [bgBase[0], bgBase[1], bgBase[2], bgBase[3] * menuStyle.bgAlpha];
        // Disable Board Colors: the physical board keeps its old color when themes change.
        if (!menuCtl.disableBoardColors) {
            cm(menuBgMat, "set_color", 1).invoke(bgOut);
            if (roundPlateMat != null) cm(roundPlateMat, "set_color", 1).invoke(bgOut);
        }
        // Disable Custom Text Colors keeps the menu text white regardless of the theme.
        const textOut = menuCtl.disableCustomTextColors ? [1, 1, 1, 1] : textColor;
        cm(titleText, "set_color", 1).invoke(textOut);
        cm(notifText, "set_color", 1).invoke(textOut);
        for (const t of labelTexts) cm(t, "set_color", 1).invoke(textOut);
        for (const t of slotTexts) cm(t, "set_color", 1).invoke(textOut);
        const helperCol = menuCtl.swapGuiColors ? buttonPressedColor : buttonColor;
        for (const b of helperButtons) cm(b.mat, "set_color", 1).invoke(helperCol);
        slotColorKey.length = 0;
    }

    function applyMenuScale() {
        const native = GTPlayer.field("nativeScale").value;
        const placeScale = menuCtl.watchMenu ? 0.55 : 1;
        const sx = menuBaseScale.field("x").value * native * menuscale * (thinMenu ? 0.45 : 1) * menuStyle.scaleX * placeScale;
        const sy = menuBaseScale.field("y").value * native * menuscale * menuStyle.scaleY * placeScale;
        const sz = menuBaseScale.field("z").value * native * menuscale * (longMenu ? 1.35 : 1) * menuStyle.scaleZ * placeScale;
        if (sx === scaleCacheX && sy === scaleCacheY && sz === scaleCacheZ) return;
        scaleCacheX = sx;
        scaleCacheY = sy;
        scaleCacheZ = sz;
        cm(menuTransform, "set_localScale").invoke([sx, sy, sz]);
    }

    function applyHelperVisibility() {
        const flags = [!disableDisconnectButton, !disableReturnButton, !disablePageButtons, !disablePageButtons];
        for (let i = 0; i < helperButtons.length && i < 4; i++) helperButtons[i].go.method("SetActive").invoke(flags[i]);
    }

    function currentFontStyle(): number {
        // Rapid Font Changer cycles the styles on a timer; Custom Font Type uses the Change Font Type pick.
        if (menuCtl.rapidFontChanger) return FONT_STYLES[rapidFontIndex % FONT_STYLES.length];
        if (menuCtl.customFontOn) return FONT_STYLES[clampNumber(menuCtl.fontCycleIndex, 0, FONT_STYLES.length - 1)];
        return 2;
    }
    function applyTextStyles() {
        const style = currentFontStyle() | (underlineText ? 4 : 0) | (strikethroughText ? 8 : 0);
        for (const t of slotTexts) cm(t, "set_fontStyle", 1).invoke(style);
        if (titleText != null) cm(titleText, "set_fontStyle", 1).invoke(style);
        if (notifText != null) cm(notifText, "set_fontStyle", 1).invoke(style);
        for (const t of labelTexts) cm(t, "set_fontStyle", 1).invoke(style);
    }

    // A label that is too wide for the board at the base scale is scaled down just enough to fit
    // (Arial Bold average glyph widths, in em; measured em height at scale 1 is 0.185). With both
    // overflow modes set to Overflow, text never wraps or gets clipped.
    function estimateEmWidth(plain: string): number {
        let w = 0;
        for (let i = 0; i < plain.length; i++) {
            const ch = plain.charAt(i);
            if (ch === "<") {
                const end = plain.indexOf(">", i);
                if (end > i) {
                    i = end;
                    continue;
                }
            }
            const c = plain.charCodeAt(i);
            if (ch === " ") w += 0.28;
            else if ("iljtIfr.,:;'!|()[]-".indexOf(ch) >= 0) w += 0.34;
            else if (ch === "m" || ch === "w") w += 0.85;
            else if (ch === "M" || ch === "W") w += 0.95;
            else if (c >= 65 && c <= 90) w += 0.70;
            else w += 0.56;
        }
        return w;
    }

    function fittedTextScale(plain: string, baseScale: number, stretch = 1): number {
        const width = estimateEmWidth(plain) * TEXT_EM * baseScale * stretch;
        if (width > TEXT_MAX_W) return Math.max(0.05, baseScale * TEXT_MAX_W / width);
        return baseScale;
    }

    // Applies fn to the plain text parts of s and keeps rich-text tags (<b>, <color=...>) intact.
    function mapStyled(s: string, fn: (seg: string) => string): string {
        let out = "";
        let i = 0;
        while (i < s.length) {
            if (s.charAt(i) === "<") {
                const end = s.indexOf(">", i);
                if (end > i) {
                    out += s.slice(i, end + 1);
                    i = end + 1;
                    continue;
                }
            }
            let j = i;
            while (j < s.length && s.charAt(j) !== "<") j++;
            out += fn(s.slice(i, j));
            i = j;
        }
        return out;
    }

    function styleText(s: string): string {
        // Seralyth Vibrant Text Colors: off (default) maps the named colors green/purple to darker hex shades.
        if (!menuCtl.vibrantColors) {
            s = s.replace(/<color=green>/gi, "<color=#008000>").replace(/<color=purple>/gi, "<color=#800080>");
        }
        if (smallCapsText) s = mapStyled(s, (seg) => seg.toUpperCase());
        if (redactText) s = mapStyled(s, (seg) => seg.replace(/[^\s]/g, "\u2588"));
        if (lowercaseMode) s = mapStyled(s, (seg) => seg.toLowerCase());
        if (uppercaseMode) s = mapStyled(s, (seg) => seg.toUpperCase());
        return s;
    }

    function setSlotShown(i: number, shown: boolean) {
        if (slotActive[i] === shown) return;
        slotActive[i] = shown;
        cm(slotButtons[i].go, "SetActive").invoke(shown);
    }

    // Updates the pooled menu in place: title, notification, row texts, row names and colors.
    // Every value is compared with its cache first, so a click only touches the changed UI objects
    // instead of rewriting all 20 texts and 30 colors (that rewrite was the click lag).
    function updateMenu() {
        if (!menuBuilt) buildMenu();
        menuDirty = false;
        const all = getRenderButtons();
        const lastPage = Math.max(0, Math.ceil(all.length / pageSize) - 1);
        if (currentPage > lastPage) currentPage = lastPage;
        if (currentPage < 0) currentPage = 0;
        const layoutChanged = layoutPageSize !== pageSize;
        if (layoutChanged) applySlotLayout();
        // Change Character Distance: UI Text has no character spacing, so the rows are widened in X
        // (with the fit scale reduced to match) to push the glyphs further apart.
        const charStretch = 1 + clampNumber(menuCtl.characterDistance, 0, 10) * 0.025;
        const stretchChanged = charStretch !== charScaleCache;
        if (stretchChanged) charScaleCache = charStretch;
        if (time > notificationResetTime) currentNotification = "";
        const menuTitle = CUSTOM_NAMES[clampNumber(menuCtl.customNameIndex, 0, CUSTOM_NAMES.length - 1)];
        let title = noPageNumber ? `<b>${menuTitle}</b>` : `<b>${menuTitle}</b> <color=grey>[</color><color=white>${currentPage + 1}</color><color=grey>]</color>`;
        if (menuCtl.watermarkIndex > 0 && !menuCtl.disableWatermark) {
            title += ` <color=grey>| ${WATERMARKS[clampNumber(menuCtl.watermarkIndex, 0, WATERMARKS.length - 1)]}</color>`;
        }
        if (hideTitle) title = "";
        title = styleText(title);
        if (title !== titleCache) {
            titleCache = title;
            setText(titleText, title);
            const tf = fittedTextScale(title, TEXT_SCALE_BASE);
            if (tf !== titleScaleCur && titleRect != null) {
                titleScaleCur = tf;
                cm(titleRect, "set_localScale", 1).invoke([tf, tf, tf]);
            }
        }
        const notif = disableNotificationsFlag ? "" : styleText(notificationSource());
        if (notif !== notifCache) {
            notifCache = notif;
            setText(notifText, notif);
            const nf = fittedTextScale(notif, TEXT_SCALE_BASE);
            if (nf !== notifScaleCur && notifRect != null) {
                notifScaleCur = nf;
                cm(notifRect, "set_localScale", 1).invoke([nf, nf, nf]);
            }
        }
        const start = currentPage * pageSize;
        for (let i = 0; i < MAX_PAGE_SIZE; i++) {
            const b: SBtn | undefined = i < pageSize ? all[start + i] : undefined;
            if (b == null) {
                if (slotTextCache[i] !== "") {
                    slotTextCache[i] = "";
                    setText(slotTexts[i], "");
                }
                setSlotShown(i, false);
                continue;
            }
            const s = styleText(displayText(b));
            let textChanged = false;
            if (slotTextCache[i] !== s) {
                slotTextCache[i] = s;
                setText(slotTexts[i], s);
                textChanged = true;
            }
            // applySlotLayout resets every row scale to the new base, so rows must be re-fitted
            // after a page-size change even when their text did not change.
            if (textChanged || layoutChanged || stretchChanged) {
                const base = TEXT_SCALE_BASE * layoutTextH / 0.1;
                const f = fittedTextScale(s, base, charStretch);
                const cur = slotScaleCur[i] || base;
                if (Math.abs(f - cur) > 0.0001 || stretchChanged) {
                    slotScaleCur[i] = f;
                    cm(slotTextRect[i], "set_localScale", 1).invoke([f * charStretch, f, f]);
                }
            }
            if (b.lab) {
                setSlotShown(i, false);
            } else {
                const wantName = "@" + b.t;
                if (slotNames[i] !== wantName) {
                    slotNames[i] = wantName;
                    slotButtons[i].go.method("set_name").invoke(Il2Cpp.string(wantName));
                }
                setSlotShown(i, true);
                // Row color: enabled / pressed state, Swap GUI Colors, Horizontal / Scrolling Gradients, Shiny Menu.
                const rowCol = rowColor(i, b.enabled);
                const rowKey = (b.enabled ? "1|" : "0|") + rowCol[0].toFixed(2) + "," + rowCol[1].toFixed(2) + "," + rowCol[2].toFixed(2);
                if (slotColorKey[i] !== rowKey) {
                    slotColorKey[i] = rowKey;
                    slotEnabledCache[i] = b.enabled;
                    cm(slotButtons[i].mat, "set_color", 1).invoke(rowCol);
                }
            }
        }
        if (themeDirty) {
            applyThemeColors();
            themeDirty = false;
        }
        if (styleDirty) {
            applyTextStyles();
            styleDirty = false;
        }
        applyMenuScale();
    }

    function recenterMenu() {
        if (physicalMenu) return;
        let targetPos: any;
        let targetRot: any;
        const headT = getTransform(headCollider);
        if (menuCtl.joystickMenu) {
            // Joystick Menu: a panel fixed ahead of the camera; Change Joystick Menu Position picks the preset.
            const off = JOYSTICK_OFFSETS[clampNumber(menuCtl.joystickPosIndex, 0, JOYSTICK_OFFSETS.length - 1)];
            targetPos = vAdd(
                vAdd(vAdd(getPos(headT), vMul(cm(headT, "get_right", 0).invoke(), off[0])), vMul(cm(headT, "get_up", 0).invoke(), off[1])),
                vMul(getFwd(headT), off[2])
            );
            // The board is modelled camera-facing with a +90 yaw relative to the view (same as One Hand Menu).
            if (mainCamTransform == null) {
                const camGoJ = getObject("Player Objects/Player VR Controller/GorillaPlayer/TurnParent/Main Camera");
                if (camGoJ != null && !camGoJ.handle.isNull()) mainCamTransform = getTransform(camGoJ);
            }
            targetRot = qMul(getRot(mainCamTransform != null ? mainCamTransform : headT), qEuler(0, 90, 0));
        } else if (menuCtl.barkMenu) {
            // Bark Menu: a flat panel in front of the chest, tilted up toward the head.
            const bodyT = getTransform(bodyCollider);
            targetPos = vAdd(getPos(bodyT), vAdd(vMul(getFwd(bodyT), 0.4), vMul(upVector, -0.15)));
            targetRot = qMul(getRot(bodyT), qEuler(25, 0, 0));
        } else if (menuCtl.wristMenu) {
            // Wrist Menu: the board lies flat on the left wrist.
            targetPos = getPos(leftHandTransform);
            targetRot = qMul(getRot(leftHandTransform), qEuler(90, 0, 0));
        } else if (menuCtl.watchMenu) {
            // Watch Menu: a smaller board on top of the left wrist (see applyMenuScale).
            targetPos = vAdd(getPos(leftHandTransform), vMul(upVector, 0.06));
            targetRot = qMul(getRot(leftHandTransform), qEuler(-90, 0, 0));
        } else if (oneHandMenu) {
            if (mainCamTransform == null) {
                const camGo = getObject("Player Objects/Player VR Controller/GorillaPlayer/TurnParent/Main Camera");
                if (camGo != null && !camGo.handle.isNull()) mainCamTransform = getTransform(camGo);
            }
            if (mainCamTransform != null) {
                targetPos = vAdd(getPos(mainCamTransform), vMul(getFwd(mainCamTransform), 0.55));
                targetRot = qMul(getRot(mainCamTransform), qEuler(0, 90, 0));
            } else {
                targetPos = getPos(leftHandTransform);
                targetRot = getRot(leftHandTransform);
            }
        } else if (menuOnRightHand()) {
            targetPos = getPos(rightHandTransform);
            targetRot = qMul(getRot(rightHandTransform), qEuler(0, 0, 180));
        } else {
            targetPos = getPos(leftHandTransform);
            targetRot = getRot(leftHandTransform);
        }
        if (flipMenu) targetRot = qMul(targetRot, qEuler(0, 0, 180));

        const zeroG = !!menuCtl.zeroGravityMenu;
        if (smoothMenuPosition || smoothMenuRotation || zeroG) {
            const menuPos = getPos(menuTransform);
            const distance = vDist(menuPos, zeroVector);
            const k = zeroG ? Math.min(1, deltaTime * 1.5) : Math.min(1, deltaTime * 15);
            if (distance < 1) {
                cm(menuTransform, "set_position").invoke(targetPos);
                cm(menuTransform, "set_rotation").invoke(targetRot);
            } else {
                if (smoothMenuPosition || zeroG) cm(menuTransform, "set_position").invoke(vLerp(menuPos, targetPos, k));
                else cm(menuTransform, "set_position").invoke(targetPos);
                if (smoothMenuRotation || zeroG) {
                    if (qSlerp == null) qSlerp = Quaternion.method("Slerp");
                    cm(menuTransform, "set_rotation").invoke(qSlerp.invoke(getRot(menuTransform), targetRot, k));
                } else cm(menuTransform, "set_rotation").invoke(targetRot);
            }
        } else {
            cm(menuTransform, "set_position").invoke(targetPos);
            cm(menuTransform, "set_rotation").invoke(targetRot);
        }
    }

    function renderReference() {
        const parent = menuOnRightHand() ? leftHandTransform : rightHandTransform;
        reference = createObject(zeroVector, identityQuaternion, [0.01, 0.01, 0.01], 0, hidePointer ? [0, 0, 0, 0] : bgColor, parent);
        referenceCollider = getComponent(reference, Collider);
        // Seralyth pointerOffset (default (0, -0.1, 0), Change Pointer Position cycles the 4 presets)
        getTransform(reference).method("set_localPosition").invoke(POINTER_POSITIONS[clampNumber(menuCtl.pointerIndex, 0, POINTER_POSITIONS.length - 1)]);
        reference.method("set_layer").invoke(2);
        addComponent(reference, Rigidbody).method("set_isKinematic").invoke(true);
    }

    function playButtonSound() {
        // Change Button Volume: 0..10 -> hand tap volume (Seralyth default is 3 -> 0.3).
        const clickVolume = clampNumber(menuCtl.buttonClickVolume, 0, 10) / 10;
        // Dynamic Sounds: every click picks one of the built-in tap sounds.
        const soundId = menuCtl.dynamicSounds ? SOUNDPACK_IDS[Math.floor(Math.random() * SOUNDPACK_IDS.length)] : buttonSoundId;
        if (clickVolume > 0) {
            // Serversided Button Sounds: the tap is sent as a rig RPC so other players hear it.
            if (menuCtl.serversidedButtonSounds) playHandTap(soundId, false, Math.max(0.1, clickVolume));
            else LocalRig.method("PlayHandTapLocal").invoke(soundId, false, clickVolume);
        }
        if (!doButtonsVibrate) return;
        if (rightHand) GorillaTagger.method("StartVibration").invoke(true, 0.5, 0.075);
        else GorillaTagger.method("StartVibration").invoke(false, 0.5, 0.075);
    }

    // -----------------------------------------------------------------------
    // Seralyth pointer / input mapping
    // -----------------------------------------------------------------------
    function getInput(side: "l" | "r", index: number): boolean {
        switch (index) {
            case 0:
                return side === "l" ? leftPrimary : rightPrimary;
            case 1:
                return side === "l" ? leftSecondary : rightSecondary;
            case 2:
                return side === "l" ? leftGrab : rightGrab;
            case 3:
                return side === "l" ? leftTrigger : rightTrigger;
            default:
                return false;
        }
    }

    function menuOpenHeld(): boolean {
        const index = menuButtonIndex;
        if (rightHand) return getInput("r", index);
        if (bothHands) return getInput("l", index) || getInput("r", index);
        return getInput("l", index);
    }

    // Seralyth: rightHand || (bothHands && rightControllerSecondaryButton) puts the menu on the right hand
    // (and the pointer sphere on the left hand).
    function menuOnRightHand(): boolean {
        return rightHand || (bothHands && rightSecondary);
    }

    function pointerGrip(): boolean {
        return rightHand ? leftGrab : rightGrab;
    }
    function pointerTrigger(): boolean {
        return rightHand ? leftTrigger : rightTrigger;
    }

    // -----------------------------------------------------------------------
    // Gun helper (modeled on Seralyth RenderGun, same raycast as the ii baseline)
    // -----------------------------------------------------------------------
    let GunPointer: any = null;
    let GunLine: any = null;
    let gunSmoothPos: any = null;
    let gunMidPos: any = zeroVector;
    let gunMidVel: any = zeroVector;
    const gunParticleList: { obj: any; until: number }[] = [];
    const gunVolumeArchive: number[] = [];

    function gunAim() {
        // Seralyth RenderGun: aim from the gun hand; Swap Gun Hand uses the left hand.
        const handT = menuCtl.swapGunHand ? leftHandTransform : rightHandTransform;
        let start = getPos(handT);
        let direction = getFwd(handT);
        const handUp = cm(handT, "get_up", 0).invoke();
        let up = vMul(handUp, -1);
        let right = cm(handT, "get_right", 0).invoke();
        const mode = clampNumber(menuCtl.gunDirection, 0, 4);
        if (mode === 1) {
            // Legacy: aim along the top of the hand.
            up = getFwd(handT);
            direction = vMul(handUp, -1);
        } else if (mode === 2) {
            // Laser: aim out of the inner side of the hand.
            up = getFwd(handT);
            right = vMul(handUp, -1);
            direction = vMul(right, menuCtl.swapGunHand ? 1 : -1);
        } else if (mode === 3) {
            // Finger: the true controller pose (the hand transform follows the controller on Quest).
            up = handUp;
        } else if (mode === 4) {
            // Face: aim where the head looks.
            const headT = getTransform(headCollider);
            up = cm(headT, "get_up", 0).invoke();
            right = cm(headT, "get_right", 0).invoke();
            direction = getFwd(headT);
            start = vAdd(getPos(headT), vMul(up, 0.1));
        }
        return { start, direction, up, right };
    }

    function renderGun(overrideLayerMask: number | null = null) {
        menuCtl.gunSpawned = true;
        const aim = gunAim();
        const startPosition = aim.start;
        const direction = aim.direction;
        const up = aim.up;
        const right = aim.right;
        const rayStartPosition = vAdd(startPosition, vDiv(direction, 4));
        const layerMask = overrideLayerMask ?? -3180559;

        const hits = Physics.method("RaycastAll", 4).invoke(rayStartPosition, direction, 512.0, layerMask);
        let finalDistance = Infinity;
        let finalRay: any = null;
        const hitCount = hits.length !== undefined ? hits.length : hits.method("get_Length").invoke();
        for (let i = 0; i < hitCount; i++) {
            const hit = hits.get ? hits.get(i) : hits.method("get_Item").invoke(i);
            const distance = vDist(hit.method("get_point").invoke(), startPosition);
            if (distance < finalDistance) {
                finalRay = hit;
                finalDistance = distance;
            }
        }

        let endPosition: any;
        if (finalRay != null) endPosition = finalRay.method("get_point").invoke();
        else endPosition = vAdd(startPosition, vMul(direction, 512));

        if (vEq(endPosition, zeroVector)) endPosition = vAdd(startPosition, vMul(direction, 512));

        // Hard Gun Lock: while the gun hand holds its grip, the pointer stays on the last hit player rig.
        if (menuCtl.hardGunLock) {
            const gunHeld = (menuCtl.swapGunHand ? leftGrab : rightGrab) || !!menuCtl.griplessGuns;
            if (gunHeld) {
                if (finalRay != null) {
                    try {
                        const hitRig = getComponentInParent(finalRay.method("get_collider").invoke(), VRRig);
                        if (hitRig != null && !hitRig.handle.isNull() && !playerIsLocal(hitRig)) {
                            gunLockRig = hitRig;
                            gunLockUntil = time + 0.25;
                        }
                    } catch (e) {
                        /* lock target is optional */
                    }
                }
                if (gunLockRig != null && time < gunLockUntil && !gunLockRig.handle.isNull()) {
                    endPosition = vAdd(getPos(getTransform(gunLockRig)), [0, 0.35, 0]);
                }
            } else {
                gunLockRig = null;
            }
        }

        // Smooth Gun Pointer: the sphere eases toward the ray hit.
        if (menuCtl.smoothGunPointer) {
            if (gunSmoothPos == null || vDist(gunSmoothPos, endPosition) > 50) gunSmoothPos = endPosition;
            else gunSmoothPos = vLerp(gunSmoothPos, endPosition, Math.min(1, deltaTime * 6));
            endPosition = gunSmoothPos;
        }

        const playerScale = getPlayerScale() || 1;
        // Gun trigger follows the gun hand (Swap Gun Hand moves the gun to the left hand); Triggerless Guns shoots without the trigger.
        const shooting = (menuCtl.swapGunHand ? leftTrigger : rightTrigger) || !!menuCtl.triggerlessGuns;

        if (GunPointer == null) {
            GunPointer = createObject(endPosition, identityQuaternion, [0.1, 0.1, 0.1], 0, [1, 1, 1, 1]);
        }
        GunPointer.method("SetActive").invoke(true);
        // Small Gun Pointer: 0.1 instead of Seralyth's default 0.2 (both scale with the player).
        const pointerSize = (menuCtl.smallGunPointer ? 0.1 : 0.2) * playerScale;
        getTransform(GunPointer).method("set_localScale").invoke([pointerSize, pointerSize, pointerSize]);
        getTransform(GunPointer).method("set_position").invoke(endPosition);
        const pointerRenderer = getComponent(GunPointer, Renderer);
        const pointerMaterial = pointerRenderer.method("get_material").invoke();
        pointerMaterial.method("set_shader").invoke(TextShader);
        pointerMaterial.method("set_color").invoke(shooting ? buttonPressedColor : buttonColor);
        // Disable Gun Pointer: the sphere is hidden while the ray and line keep working.
        pointerRenderer.method("set_enabled").invoke(!menuCtl.disableGunPointer);
        const pointerCollider = getComponent(GunPointer, Collider);
        if (pointerCollider != null) Destroy(pointerCollider);

        // Gun Particles: a small dot is left at the ray hit every frame while shooting.
        if (menuCtl.gunParticles && shooting) {
            try {
                const pSize = 0.025 * playerScale;
                const dot = createObject(endPosition, identityQuaternion, [pSize, pSize, pSize], 0, buttonPressedColor);
                const dotCol = getComponent(dot, Collider);
                if (dotCol != null) Destroy(dotCol);
                gunParticleList.push({ obj: dot, until: time + 0.5 });
                while (gunParticleList.length > 64) {
                    const old = gunParticleList.shift();
                    if (old != null) Destroy(old.obj);
                }
            } catch (e) {
                /* gun particles are cosmetic */
            }
        }

        if (menuCtl.disableGunLine) {
            if (GunLine != null) {
                const offLine = GunLine.method("get_gameObject").invoke();
                if (offLine != null) offLine.method("SetActive").invoke(false);
            }
            return { ray: finalRay, gunPointer: GunPointer };
        }

        if (GunLine == null) {
            const lineObj = createObject(zeroVector, identityQuaternion, oneVector, 0, [0, 0, 0, 0]);
            GunLine = addComponent(lineObj, LineRenderer);
        } else {
            GunLine.method("get_gameObject").invoke().method("SetActive").invoke(true);
        }
        const lineMaterial = GunLine.method("get_material").invoke();
        lineMaterial.method("set_shader").invoke(TextShader);
        GunLine.method("set_startColor").invoke(bgColor);
        GunLine.method("set_endColor").invoke(bgColor);
        GunLine.method("set_startWidth").invoke(0.025 * playerScale);
        GunLine.method("set_endWidth").invoke(0.025 * playerScale);
        GunLine.method("set_useWorldSpace").invoke(true);
        GunLine.method("set_numCapVertices").invoke(10);
        const variation = clampNumber(menuCtl.gunVariation, 0, 9);
        const quality = GUN_QUALITY_VALUES[clampNumber(menuCtl.gunLineQualityIndex, 0, GUN_QUALITY_VALUES.length - 1)];
        let step = quality;

        GunLine.method("set_positionCount").invoke(2);
        GunLine.method("SetPosition").invoke(0, startPosition);
        GunLine.method("SetPosition").invoke(1, endPosition);

        if (shooting && variation >= 1 && variation <= 6) {
            // Variations 1-6 read Seralyth RenderGun: Lightning, Wavy, Blocky, Zigzag (sine), Spring, Bouncy.
            if (variation === 4) step = Math.max(4, Math.floor(quality / 2));
            GunLine.method("set_positionCount").invoke(step);
            GunLine.method("SetPosition").invoke(0, startPosition);
            for (let i = 1; i < step - 1; i++) {
                const t = i / (step - 1);
                const base = vLerp(startPosition, endPosition, t);
                let pos: any = base;
                if (variation === 1) {
                    if (Math.random() > 0.75) {
                        pos = vAdd(base, [Math.random() * 0.2 - 0.1, Math.random() * 0.2 - 0.1, Math.random() * 0.2 - 0.1]);
                    }
                } else if (variation === 2) {
                    pos = vAdd(base, vMul(up, Math.sin(time * -10 + (i / step) * 50) * 0.1));
                } else if (variation === 3) {
                    pos = [Math.round(base[0] * 25) / 25, Math.round(base[1] * 25) / 25, Math.round(base[2] * 25) / 25];
                } else if (variation === 4) {
                    pos = vAdd(base, vMul(up, Math.sin(time * 10) * (i % 2 === 0 ? 0.1 : -0.1)));
                } else if (variation === 5) {
                    const value = (i / step) * 50;
                    pos = vAdd(vAdd(base, vMul(right, Math.cos(time * -10 + value) * 0.1)), vMul(up, Math.sin(time * -10 + value) * 0.1));
                } else if (variation === 6) {
                    const value = (i / step) * 15;
                    pos = vAdd(base, vMul(up, Math.abs(Math.sin(time * -10 + value)) * 0.3));
                }
                GunLine.method("SetPosition").invoke(i, pos);
            }
            GunLine.method("SetPosition").invoke(step - 1, endPosition);
        } else if (variation === 7 && shooting) {
            // Audio: the wave heights follow a short archive of the local voice loudness.
            let loud = 0;
            try {
                const speakerCls = classOrNull("GorillaSpeakerLoudness");
                const speaker = speakerCls != null ? getComponent(LocalRig, speakerCls) : null;
                if (speaker != null) loud = speaker.method("get_Loudness").invoke() * 3;
            } catch (e) {
                /* voice loudness is optional */
            }
            if (gunVolumeArchive.length > step) gunVolumeArchive.shift();
            gunVolumeArchive.push(loud);
            GunLine.method("set_positionCount").invoke(step);
            GunLine.method("SetPosition").invoke(0, startPosition);
            for (let i = 1; i < step - 1; i++) {
                const base = vLerp(startPosition, endPosition, i / (step - 1));
                const v = i >= gunVolumeArchive.length ? 0 : gunVolumeArchive[i];
                GunLine.method("SetPosition").invoke(i, vAdd(base, vMul(up, v * (i % 2 === 0 ? 1 : -1))));
            }
            GunLine.method("SetPosition").invoke(step - 1, endPosition);
        } else if (variation === 8) {
            // Bezier: spring-damped midpoint wobble (Seralyth RenderGun case 8).
            const baseMid = vLerp(startPosition, endPosition, 0.5);
            const angle = time * 3;
            const targetMid = vAdd(baseMid, vAdd(vMul(up, Math.sin(angle) * 0.15), vMul(right, Math.cos(angle * 1.3) * 0.15)));
            if (vEq(gunMidPos, zeroVector)) gunMidPos = targetMid;
            const force = vMul(vSub(targetMid, gunMidPos), 40);
            gunMidVel = vAdd(gunMidVel, vMul(force, deltaTime));
            gunMidVel = vMul(gunMidVel, Math.exp(-6 * deltaTime));
            gunMidPos = vAdd(gunMidPos, vMul(gunMidVel, deltaTime));
            GunLine.method("set_positionCount").invoke(step);
            GunLine.method("SetPosition").invoke(0, startPosition);
            for (let i = 1; i < step - 1; i++) {
                const t = i / (step - 1);
                const a = (1 - t) * (1 - t);
                const b = 2 * (1 - t) * t;
                const c = t * t;
                GunLine.method("SetPosition").invoke(i, vAdd(vAdd(vMul(startPosition, a), vMul(gunMidPos, b)), vMul(endPosition, c)));
            }
            GunLine.method("SetPosition").invoke(step - 1, endPosition);
        }
        // Variation 9 (Rope) needs Seralyth's RopePhysics component, which has no Quest equivalent:
        // it stays a straight line here.

        return { ray: finalRay, gunPointer: GunPointer };
    }

    // Seralyth Main.cs gun sounds / vibrations: only while a gun mod calls renderGun().
    function gunFeedbackTick(): void {
        try {
            const spawned = !!menuCtl.gunSpawned;
            const g = menuCtl.swapGunHand
                ? { t: leftTrigger || !!menuCtl.triggerlessGuns, g: leftGrab || !!menuCtl.griplessGuns }
                : { t: rightTrigger || !!menuCtl.triggerlessGuns, g: rightGrab || !!menuCtl.griplessGuns };
            const vol = clampNumber(menuCtl.buttonClickVolume, 0, 10) / 10;
            if (menuCtl.gunSounds) {
                if (spawned) {
                    if (!menuCtl.lastGunSpawned) LocalRig.method("PlayHandTapLocal").invoke(67, !!menuCtl.swapGunHand, vol);
                    if (g.t && !menuCtl.lastGunTrigger) LocalRig.method("PlayHandTapLocal").invoke(66, !!menuCtl.swapGunHand, vol);
                    else if (!g.t && menuCtl.lastGunTrigger) LocalRig.method("PlayHandTapLocal").invoke(66, !!menuCtl.swapGunHand, vol);
                } else if (menuCtl.lastGunSpawned) {
                    LocalRig.method("PlayHandTapLocal").invoke(9, !!menuCtl.swapGunHand, vol);
                }
                menuCtl.lastGunSpawned = spawned;
                menuCtl.lastGunTrigger = g.t;
            } else {
                menuCtl.lastGunSpawned = false;
                menuCtl.lastGunTrigger = false;
            }
            if (menuCtl.gunVibrations) {
                const isLeft = !!menuCtl.swapGunHand;
                if (spawned) {
                    if (!menuCtl.lastGunSpawnedVibration) GorillaTagger.method("StartVibration").invoke(isLeft, 0.25, 0.05);
                    if (g.t) GorillaTagger.method("StartVibration").invoke(isLeft, 0.25, 0.05);
                } else if (menuCtl.lastGunSpawnedVibration) {
                    GorillaTagger.method("StartVibration").invoke(isLeft, 0.25, 0.015);
                }
                menuCtl.lastGunSpawnedVibration = spawned;
            } else {
                menuCtl.lastGunSpawnedVibration = false;
            }
        } catch (e) {
            /* gun feedback is cosmetic */
        }
        menuCtl.gunSpawned = false;
    }

    // Seralyth Annoying Mode: orange board, random FUN FACT with a double hand tap.
    function annoyingTick(): void {
        if (!menuCtl.annoyingMode) return;
        try {
            if (boardMaterial != null) cm(boardMaterial, "set_color", 1).invoke([226 / 255, 74 / 255, 44 / 255, 1]);
            if (Math.floor(Math.random() * 400) === 0) {
                LocalRig.method("PlayHandTapLocal").invoke(84, true, 0.4);
                LocalRig.method("PlayHandTapLocal").invoke(84, false, 0.4);
                sendNotification("<color=grey>[</color><color=#FF00FF>FUN FACT</color><color=grey>]</color> " + FUN_FACTS[Math.floor(Math.random() * FUN_FACTS.length)], true, 5);
            }
        } catch (e) {
            logError("annoying mode", e);
        }
    }

    function cleanupGun() {
        try {
            if (gunParticleList.length > 0) {
                for (let i = gunParticleList.length - 1; i >= 0; i--) {
                    if (time > gunParticleList[i].until) {
                        Destroy(gunParticleList[i].obj);
                        gunParticleList.splice(i, 1);
                    }
                }
            }
            if (GunPointer != null) {
                if (!GunPointer.method("get_activeSelf").invoke()) {
                    Destroy(GunPointer);
                    GunPointer = null;
                } else GunPointer.method("SetActive").invoke(false);
            }
            if (GunLine != null) {
                const lineObj = GunLine.method("get_gameObject").invoke();
                if (lineObj != null) {
                    if (!lineObj.method("get_activeSelf").invoke()) {
                        Destroy(lineObj);
                        GunLine = null;
                    } else lineObj.method("SetActive").invoke(false);
                }
            }
        } catch (e) {
            /* gun helpers are cosmetic */
        }
    }

    // -----------------------------------------------------------------------
    // Head transforms (Seralyth Fun.cs / Movement.cs head mods)
    // -----------------------------------------------------------------------
    function headOffset() {
        return LocalRig.field("head").value.field("trackingRotationOffset").value;
    }
    function setHeadOffset(x: number, y: number, z: number) {
        const off = headOffset();
        off.field("x").value = x;
        off.field("y").value = y;
        off.field("z").value = z;
    }
    function getHeadOffset(): number[] {
        const off = headOffset();
        return [off.field("x").value, off.field("y").value, off.field("z").value];
    }
    function fixHead() {
        setHeadOffset(0, 0, 0);
    }

    // -----------------------------------------------------------------------
    // Movement mods (ported from Seralyth Mods/Movement.cs)
    // -----------------------------------------------------------------------
    function platformColor(): number[] {
        if (platformMode === 2) return hsvToRgb((time * 0.35) % 1, 1, 1);
        if (platformMode === 3) return [Math.random(), Math.random(), Math.random(), 1];
        return bgColor;
    }

    function hsvToRgb(h: number, s: number, v: number): number[] {
        const i = Math.floor(h * 6);
        const f = h * 6 - i;
        const p = v * (1 - s);
        const q = v * (1 - f * s);
        const t = v * (1 - (1 - f) * s);
        switch (i % 6) {
            case 0:
                return [v, t, p, 1];
            case 1:
                return [q, v, p, 1];
            case 2:
                return [p, v, t, 1];
            case 3:
                return [p, q, v, 1];
            case 4:
                return [t, p, v, 1];
            default:
                return [v, p, q, 1];
        }
    }

    function isEnabledText(name: string): boolean {
        const b = byText.get(name);
        return !!(b && b.enabled);
    }

    // Seralyth Main.cs FixStickyColliders: six invisible solid strips around the platform so
    // players and hands stick to it. The platform's own collider is kept (never destroyed).
    const STICKY_POS = [[0, 1, 0], [0, -1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]];
    const STICKY_ROT = [[90, 0, 0], [-90, 0, 0], [0, -90, 0], [0, 90, 0], [0, 0, 0], [0, 180, 0]];
    function fixStickyColliders(platform: any) {
        const scale = getPlayerScale();
        const size = 0.025 * scale;
        const platformScale = cm(getTransform(platform), "get_lossyScale").invoke();
        const px = platformScale.field("x").value;
        const py = platformScale.field("y").value;
        const pz = platformScale.field("z").value;
        const parentT = getTransform(platform);
        for (let i = 0; i < STICKY_POS.length; i++) {
            const side = GameObject.method("CreatePrimitive").invoke(3);
            const st = getTransform(side);
            cm(st, "SetParent", 2).invoke(parentT, false);
            const lp = STICKY_POS[i];
            const half = size / 2;
            cm(st, "set_localPosition").invoke([lp[0] * half, lp[1] * half, lp[2] * half]);
            const lr = STICKY_ROT[i];
            cm(st, "set_localRotation").invoke(qEuler(lr[0], lr[1], lr[2]));
            cm(st, "set_localScale").invoke([size / px, size / py, (0.01 * scale) / pz]);
            getComponent(side, Renderer).method("set_enabled").invoke(false);
        }
    }

    function createPlatform() {
        const plat = GameObject.method("CreatePrimitive").invoke(PLATFORM_PRIMITIVES[platformShape]);
        const scale = getPlayerScale();
        const base = PLATFORM_SCALES[platformShape];
        const pt = getTransform(plat);
        cm(pt, "set_localScale").invoke([base[0] * scale, base[1] * scale, base[2] * scale]);
        const renderer = getComponent(plat, Renderer);
        let mat: any = null;
        if (platformMode === 1 || platformMode === 4 || platformMode === 6) {
            renderer.method("set_enabled").invoke(false);
        } else {
            mat = cm(renderer, "get_material").invoke();
            cm(mat, "set_shader", 1).invoke(UberShader);
            const color = platformColor();
            cm(mat, "set_color", 1).invoke(platformMode === 5 ? [color[0], color[1], color[2], 0.35] : color);
        }
        if (platformMode === 4) {
            updateClipColliders(false);
            plat.method("set_name").invoke(Il2Cpp.string("@Seralyth_NoClipPlatform"));
        }
        if (platformMode === 5) addComponent(plat, GorillaSurfaceOverride).field("overrideIndex").value = 29;
        if (!isEnabledText("Non-Sticky Platforms")) fixStickyColliders(plat);
        if (isEnabledText("Platform Outlines")) {
            const outline = GameObject.method("CreatePrimitive").invoke(PLATFORM_PRIMITIVES[platformShape]);
            const oc = getComponent(outline, Collider);
            if (oc != null) Destroy(oc);
            const ot = getTransform(outline);
            cm(ot, "SetParent", 2).invoke(pt, false);
            cm(ot, "set_localPosition").invoke(zeroVector);
            cm(ot, "set_localRotation").invoke(identityQuaternion);
            cm(ot, "set_localScale").invoke([0.95, 1.05, 1.05]);
            const om = cm(getComponent(outline, Renderer), "get_material").invoke();
            cm(om, "set_shader", 1).invoke(UberShader);
            cm(om, "set_color", 1).invoke(buttonColor);
        }
        return { go: plat, mat: mat } as any;
    }

    function setPlatformPosition(go: any, left: boolean) {
        const ht = left ? leftHandTransform : rightHandTransform;
        let pos = getPos(ht);
        if (isEnabledText("Non-Sticky Platforms")) {
            const scale = getPlayerScale();
            const sx = cm(getTransform(go), "get_localScale").invoke().field("x").value;
            const right = cm(ht, "get_right").invoke();
            const offset = (left ? 1 : -1) * ((0.025 + sx / 2) * scale);
            pos = vAdd(pos, vMul(right, offset));
        }
        cm(getTransform(go), "set_position").invoke(pos);
        cm(getTransform(go), "set_rotation").invoke(getRot(ht));
    }

    function processPlatform(left: boolean, value: boolean) {
        const cur: any = left ? leftPlatform : rightPlatform;
        if (value && cur == null) {
            const p = createPlatform();
            setPlatformPosition(p.go, left);
            if (left) leftPlatform = p;
            else rightPlatform = p;
        } else if (!value && cur != null) {
            const go = cur.go;
            if (isEnabledText("Platform Gravity")) {
                addComponent(go, Rigidbody);
                const col = getComponent(go, Collider);
                if (col != null) Destroy(col);
                DestroyDelayed(go, 2.0);
            } else {
                Destroy(go);
            }
            if (left) leftPlatform = null;
            else rightPlatform = null;
            if (platformMode === 4 && rightPlatform == null) updateClipColliders(true);
        }
    }

    function platformTick(useTrigger: boolean) {
        const leftOn = useTrigger ? leftTrigger : leftGrab;
        const rightOn = useTrigger ? rightTrigger : rightGrab;
        processPlatform(true, leftOn);
        processPlatform(false, rightOn);
        if (platformMode === 2 || platformMode === 3) {
            for (const p of [leftPlatform, rightPlatform]) {
                if (p != null && p.mat != null) cm(p.mat, "set_color", 1).invoke(platformColor());
            }
        }
    }

    function disablePlatforms() {
        for (const key of [0, 1]) {
            const cur: any = key === 0 ? leftPlatform : rightPlatform;
            if (cur != null) Destroy(cur.go);
            if (key === 0) leftPlatform = null;
            else rightPlatform = null;
        }
        if (platformMode === 4) updateClipColliders(true);
        if (noclipActive) noclipActive = false;
    }

    // Frozone (Seralyth Movement.cs HandleFrozone): up to 72 ice cubes per hand, reused as a pool;
    // the cubes keep their BoxCollider, use the ice surface (61) and the body collider is off while gripping.
    const frozoneLeft: { list: any[]; index: number } = { list: [], index: 0 };
    const frozoneRight: { list: any[]; index: number } = { list: [], index: 0 };
    function handleFrozone(left: boolean) {
        const grip = left ? leftGrab : rightGrab;
        const pool = left ? frozoneLeft : frozoneRight;
        if (grip) {
            let platform: any;
            if (pool.list.length >= 72) {
                platform = pool.list[pool.index];
            } else {
                platform = GameObject.method("CreatePrimitive").invoke(3);
                const renderer = getComponent(platform, Renderer);
                const mat = cm(renderer, "get_material").invoke();
                cm(mat, "set_shader", 1).invoke(UberShader);
                cm(mat, "set_color", 1).invoke(bgColor);
                const scale = getPlayerScale();
                cm(getTransform(platform), "set_localScale").invoke([0.025 * scale, 0.3 * scale, 0.4 * scale]);
                addComponent(platform, GorillaSurfaceOverride).field("overrideIndex").value = 61;
                pool.list.push(platform);
            }
            const ht = left ? leftHandTransform : rightHandTransform;
            const scale = getPlayerScale();
            const sx = cm(getTransform(platform), "get_localScale").invoke().field("x").value;
            const right = cm(ht, "get_right").invoke();
            const offset = (left ? 1 : -1) * ((0.025 + sx / 2) * scale);
            const pos = vAdd(getPos(ht), vMul(right, offset));
            cm(getTransform(platform), "set_position").invoke(pos);
            cm(getTransform(platform), "set_rotation").invoke(getRot(ht));
            pool.index = (pool.index + 1) % 72;
        } else if (pool.list.length > 0) {
            const platform = pool.list[pool.list.length - 1];
            Destroy(platform);
            pool.list.pop();
        }
    }
    function frozoneTick() {
        handleFrozone(true);
        handleFrozone(false);
        bodyCollider.method("set_enabled").invoke(!(leftGrab || rightGrab));
    }
    function disableFrozone() {
        for (const pool of [frozoneLeft, frozoneRight]) {
            for (const p of pool.list) Destroy(p);
            pool.list.length = 0;
            pool.index = 0;
        }
        bodyCollider.method("set_enabled").invoke(true);
    }

    function platformGunTick() {
        if (!rightGrab) return;
        const gun = renderGun();
        if (rightTrigger && time > platformGunDelay) {
            platformGunDelay = time + 0.1;
            const pointerPos = getPos(getTransform(gun.gunPointer));
            const plat = GameObject.method("CreatePrimitive").invoke(3); // PrimitiveType.Cube
            const col = getComponent(plat, BoxCollider);
            if (col != null) Destroy(col);
            const renderer = getComponent(plat, Renderer);
            const material = cm(renderer, "get_material").invoke();
            cm(material, "set_color", 1).invoke(platformColor());
            cm(material, "set_shader", 1).invoke(UberShader);
            cm(getTransform(plat), "set_localScale").invoke([0.025, 0.3, 0.4]);
            cm(getTransform(plat), "set_position").invoke(pointerPos);
            cm(getTransform(plat), "set_rotation").invoke(qEuler(Math.random() * 360, Math.random() * 360, Math.random() * 360));
            DestroyDelayed(plat, 1.0);
        }
    }

    function platformSpamTick() {
        if (!rightGrab) return;
        const plat = GameObject.method("CreatePrimitive").invoke(3);
        const col = getComponent(plat, BoxCollider);
        if (col != null) Destroy(col);
        const renderer = getComponent(plat, Renderer);
        const material = cm(renderer, "get_material").invoke();
        cm(material, "set_color", 1).invoke(platformColor());
        cm(material, "set_shader", 1).invoke(UberShader);
        cm(getTransform(plat), "set_localScale").invoke([0.025, 0.3, 0.4]);
        cm(getTransform(plat), "set_position").invoke(getPos(rightHandTransform));
        cm(getTransform(plat), "set_rotation").invoke(getRot(rightHandTransform));
        DestroyDelayed(plat, 1.0);
    }

    function flyTick(active: boolean, forward: any) {
        if (!active) return;
        setVel(zeroVector);
        const t = getTransform(GTPlayer);
        const pos = vAdd(getPos(t), vMul(forward, deltaTime * flySpeed));
        t.method("set_position").invoke(pos);
    }

    function zeroGravityForce() {
        rigidbody.method("AddForce", 2).invoke(vMul(upVector, 9.81), 5);
    }

    function gravityTick(multiplier: number) {
        const dir = multiplier >= 0 ? upVector : downVector;
        rigidbody.method("AddForce", 2).invoke(vMul(dir, Math.abs(multiplier)), 5);
    }

    function wallWalkTick(strength: number) {
        if (GTPlayer.method("IsHandTouching").invoke(true) || GTPlayer.method("IsHandTouching").invoke(false)) {
            const ray = GTPlayer.field("lastHitInfoHand").value;
            walkPos = ray.method("get_point").invoke();
            walkNormal = ray.method("get_normal").invoke();
        }
        // Seralyth Movement.cs WallWalk: both hands, left hand only, or right hand only (default).
        const wallWalkKey = bothWallWalk ? leftGrab || rightGrab : leftWallWalk ? leftGrab : rightGrab;
        if (walkPos != null && walkPos != zeroVector && wallWalkKey) {
            rigidbody.method("AddForce", 2).invoke(vMul(walkNormal, -strength), 5);
            zeroGravityForce();
        }
    }

    function sizeChangerApply() {
        getTransform(LocalRig).method("set_localScale").invoke(vMul(oneVector, sizeScale));
        LocalRig.field("NativeScale").value = sizeScale;
        GTPlayer.field("nativeScale").value = sizeScale;
    }
    function disableSizeChanger() {
        sizeScale = 1.0;
        sizeChangerApply();
    }

    function checkpointTick() {
        if (rightGrab) {
            if (checkpoint == null) {
                checkpoint = GameObject.method("CreatePrimitive").invoke(0); // Sphere
                const col = getComponent(checkpoint, SphereCollider);
                if (col != null) Destroy(col);
                getTransform(checkpoint).method("set_localScale").invoke([0.2, 0.2, 0.2]);
            }
            getTransform(checkpoint).method("set_position").invoke(getPos(rightHandTransform));
        }
        if (checkpoint != null) {
            const mat = getComponent(checkpoint, Renderer).method("get_material").invoke();
            if (rightPrimary) {
                mat.method("set_color").invoke(bgColor);
                teleportPlayer(getPos(getTransform(checkpoint)));
                setVel(zeroVector);
            } else {
                mat.method("set_color").invoke(buttonColor);
            }
        }
    }
    function disableCheckpoint() {
        if (checkpoint != null) {
            Destroy(checkpoint);
            checkpoint = null;
        }
    }

    function rewindTick() {
        if (rightTrigger) {
            const target = rewindPositions.length > 0 ? rewindPositions[rewindPositions.length - 1] : null;
            if (target != null) {
                teleportPlayer(target[0]);
                leftHandTransform.method("set_position").invoke(target[1]);
                leftHandTransform.method("set_rotation").invoke(target[2]);
                rightHandTransform.method("set_position").invoke(target[3]);
                rightHandTransform.method("set_rotation").invoke(target[4]);
                setVel(vMul(target[5], -1));
                rewindPositions.pop();
            }
        } else {
            rewindPositions.push([
                getPos(getTransform(bodyCollider)),
                getPos(leftHandTransform),
                getRot(leftHandTransform),
                getPos(rightHandTransform),
                getRot(rightHandTransform),
                getVel()
            ]);
            if (rewindPositions.length > 8640) rewindPositions.shift();
        }
    }
    function clearRewind() {
        rewindPositions.length = 0;
    }

    function noClipTick() {
        const held = rightTrigger;
        if (held) {
            if (!noclipActive) {
                noclipActive = true;
                updateClipColliders(false);
            }
        } else if (noclipActive) {
            noclipActive = false;
            updateClipColliders(true);
        }
    }

    function teleportGunTick() {
        if (!rightGrab) return;
        const gun = renderGun();
        if (rightTrigger && !previousTeleportKey) {
            closePosition = zeroVector;
            teleportPlayer(vAdd(getPos(getTransform(gun.gunPointer)), upVector));
            setVel(zeroVector);
        }
        previousTeleportKey = rightTrigger;
    }

    function airstrikeTick() {
        if (!rightGrab) return;
        const gun = renderGun();
        if (rightTrigger && !previousTeleportKey) {
            setVel([0, -20, 0]);
            teleportPlayer(vAdd(getPos(getTransform(gun.gunPointer)), [0, 30, 0]));
            setVel([0, -20, 0]);
        }
        previousTeleportKey = rightTrigger;
    }

    const punchLastLeft: any[] = [];
    const punchLastRight: any[] = [];
    function punchModTick() {
        const localBodyPos = getPos(getTransform(bodyCollider));
        let index = -1;
        const count = rigCount();
        for (let i = 0; i < count; i++) {
            const rig = rigAt(i);
            if (playerIsLocal(rig)) continue;
            index++;
            const targets = [
                [rig.field("rightHandTransform").value, punchLastRight],
                [rig.field("leftHandTransform").value, punchLastLeft]
            ];
            for (const pair of targets) {
                const handTransform = pair[0];
                const lastArr = pair[1] as any[];
                if (handTransform == null) continue;
                const handPos = getPos(handTransform);
                const distance = vDist(handPos, localBodyPos);
                if (distance < 0.25 && lastArr[index] != null) {
                    const dir = vSub(handPos, lastArr[index]);
                    if (vDist(handPos, lastArr[index]) > 0.0001) {
                        setVel(vAdd(getVel(), vMul(vNorm(dir), 10)));
                    }
                }
                lastArr[index] = handPos;
            }
        }
    }

    function speedBoostTick() {
        GTPlayer.field("maxJumpSpeed").value = jspeed;
        GTPlayer.method("set_jumpMultiplier").invoke(jmulti);
    }

    function enableSlideControl() {
        oldSlide = GTPlayer.field("slideControl").value;
        GTPlayer.field("slideControl").value = 1;
    }
    function disableSlideControl() {
        if (oldSlide != null) GTPlayer.field("slideControl").value = oldSlide;
    }

    function controllerTransform(isRight: boolean) {
        return GTPlayer.method("GetControllerTransform").invoke(isRight);
    }
    function setControllerPos(isRight: boolean, pos: any) {
        const ct = controllerTransform(isRight);
        ct.method("get_transform").invoke().method("set_position").invoke(pos);
    }
    function getPlayerScale(): number {
        try {
            return GTPlayer.field("scale").value;
        } catch (e) {
            try {
                return GTPlayer.method("get_scale").invoke();
            } catch (e2) {
                return GTPlayer.field("nativeScale").value;
            }
        }
    }
    function stickLongArmsTick() {
        const scale = getPlayerScale();
        const offset = (armlength - 0.917) * scale;
        // Seralyth's StickLongArms pairs controller(true) with leftHandTransform and controller(false) with rightHandTransform.
        setControllerPos(true, vAdd(getPos(leftHandTransform), vMul(getFwd(leftHandTransform), offset)));
        setControllerPos(false, vAdd(getPos(rightHandTransform), vMul(getFwd(rightHandTransform), offset)));
    }
    function multipliedLongArmsTick() {
        const headPos = getPos(getTransform(headCollider));
        setControllerPos(true, vSub(headPos, vMul(vSub(headPos, getPos(leftHandTransform)), armlength)));
        setControllerPos(false, vSub(headPos, vMul(vSub(headPos, getPos(rightHandTransform)), armlength)));
    }
    function verticalLongArmsTick() {
        const headPos = getPos(getTransform(headCollider));
        const left = vSub(headPos, getPos(leftHandTransform));
        left.field("y").value = left.field("y").value * armlength;
        const right = vSub(headPos, getPos(rightHandTransform));
        right.field("y").value = right.field("y").value * armlength;
        setControllerPos(true, vSub(headPos, left));
        setControllerPos(false, vSub(headPos, right));
    }
    function horizontalLongArmsTick() {
        const headPos = getPos(getTransform(headCollider));
        const left = vSub(headPos, getPos(leftHandTransform));
        left.field("x").value = left.field("x").value * armlength;
        left.field("z").value = left.field("z").value * armlength;
        const right = vSub(headPos, getPos(rightHandTransform));
        right.field("x").value = right.field("x").value * armlength;
        right.field("z").value = right.field("z").value * armlength;
        setControllerPos(true, vSub(headPos, left));
        setControllerPos(false, vSub(headPos, right));
    }
    function steamLongArmsTick() {
        getTransform(GTPlayer).method("set_localScale").invoke(vMul(oneVector, LocalRig.field("NativeScale").value * armlength));
    }
    function disableSteamLongArms() {
        getTransform(GTPlayer).method("set_localScale").invoke(vMul(oneVector, LocalRig.field("NativeScale").value));
    }

    function ghostTick() {
        const hit = rightPrimary;
        LocalRig.method("set_enabled").invoke(!ghostMonke);
        if (hit && !lastGhostHit) ghostMonke = !ghostMonke;
        lastGhostHit = hit;
    }

    function invisTick() {
        const hit = rightSecondary;
        if (invisMonke) {
            LocalRig.method("set_enabled").invoke(false);
            getTransform(LocalRig).method("set_position").invoke(vSub(getPos(getTransform(bodyCollider)), vMul(upVector, 99999)));
        }
        if (hit && !lastInvisHit) {
            invisMonke = !invisMonke;
            if (invisMonke) {
                LocalRig.method("set_enabled").invoke(false);
                getTransform(LocalRig).method("set_position").invoke(vSub(getPos(getTransform(bodyCollider)), vMul(upVector, 99999)));
            } else {
                LocalRig.method("set_enabled").invoke(true);
            }
        }
        lastInvisHit = hit;
    }

    function enableRig() {
        ghostMonke = false;
        invisMonke = false;
        LocalRig.method("set_enabled").invoke(true);
    }

    function rigGunTick() {
        if (!rightGrab) return;
        const gun = renderGun();
        if (rightTrigger) {
            LocalRig.method("set_enabled").invoke(false);
            getTransform(LocalRig).method("set_position").invoke(vAdd(getPos(getTransform(gun.gunPointer)), [0, 1, 0]));
        } else {
            LocalRig.method("set_enabled").invoke(true);
        }
    }

    function grabRigTick() {
        if (rightGrab) {
            LocalRig.method("set_enabled").invoke(false);
            getTransform(LocalRig).method("set_position").invoke(getPos(rightHandTransform));
            getTransform(LocalRig).method("set_rotation").invoke(getRot(rightHandTransform));
        } else {
            LocalRig.method("set_enabled").invoke(true);
        }
    }

    const spazOffsetLH = [0, 0, 0];
    const spazOffsetRH = [0, 0, 0];
    const spazOffsetH = [0, 0, 0];
    function readTrackingOffset(limb: string): number[] {
        const v = LocalRig.field(limb).value.field("trackingPositionOffset").value;
        return [v.field("x").value, v.field("y").value, v.field("z").value];
    }
    function writeTrackingOffset(limb: string, x: number, y: number, z: number) {
        const v = LocalRig.field(limb).value.field("trackingPositionOffset").value;
        v.field("x").value = x;
        v.field("y").value = y;
        v.field("z").value = z;
    }
    function randomSpaz(): number {
        return (Math.random() * 2 - 1) * 0.1;
    }
    function enableSpazRig() {
        const lh = readTrackingOffset("leftHand");
        const rh = readTrackingOffset("rightHand");
        const h = readTrackingOffset("head");
        spazOffsetLH.splice(0, 3, lh[0], lh[1], lh[2]);
        spazOffsetRH.splice(0, 3, rh[0], rh[1], rh[2]);
        spazOffsetH.splice(0, 3, h[0], h[1], h[2]);
    }
    function disableSpazRig() {
        writeTrackingOffset("leftHand", spazOffsetLH[0], spazOffsetLH[1], spazOffsetLH[2]);
        writeTrackingOffset("rightHand", spazOffsetRH[0], spazOffsetRH[1], spazOffsetRH[2]);
        writeTrackingOffset("head", spazOffsetH[0], spazOffsetH[1], spazOffsetH[2]);
    }
    function spazRigTick() {
        if (rightPrimary) {
            writeTrackingOffset("leftHand", spazOffsetLH[0] + randomSpaz(), spazOffsetLH[1] + randomSpaz(), spazOffsetLH[2] + randomSpaz());
            writeTrackingOffset("rightHand", spazOffsetRH[0] + randomSpaz(), spazOffsetRH[1] + randomSpaz(), spazOffsetRH[2] + randomSpaz());
            writeTrackingOffset("head", spazOffsetH[0] + randomSpaz(), spazOffsetH[1] + randomSpaz(), spazOffsetH[2] + randomSpaz());
        } else {
            disableSpazRig();
        }
    }

    // -----------------------------------------------------------------------
    // Fun mods (ported from Seralyth Mods/Fun.cs)
    // -----------------------------------------------------------------------
    function spinHead(axis: string) {
        if (!LocalRig.method("get_enabled").invoke()) return;
        const off = headOffset();
        const key = axis.toLowerCase();
        if (key === "x" || key === "y" || key === "z") {
            const f = off.field(key);
            f.value = f.value + headSpinSpeed;
        }
    }

    function headBangTick() {
        if (time > lastBangTime) {
            setHeadOffset(50, getHeadOffset()[1], getHeadOffset()[2]);
            lastBangTime = time + 60 / 159;
        } else {
            const cur = getHeadOffset();
            setHeadOffset(cur[0] + (0 - cur[0]) * 0.1, cur[1], cur[2]);
        }
    }

    function rndRot(): any {
        return qEuler(Math.random() * 360, Math.random() * 360, Math.random() * 360);
    }

    // Seralyth Fun.cs BetaWaterSplash: sends the game's own water splash RPC (0.1 s cooldown).
    function betaWaterSplash(pos: any, rot: any) {
        if (time <= splashDelay) return;
        splashDelay = time + 0.1;
        try {
            const objectArray = Il2Cpp.array(SystemObject, [pos, rot, 1.0, 0.5, true, false]);
            const method = GorillaTagger.method("get_myVRRig").invoke().method("SendRPC", 3).overload("System.String", "Photon.Pun.RpcTarget", "System.Object[]");
            method.invoke(Il2Cpp.string("RPC_PlaySplashEffect"), 0, objectArray);
        } catch (e) {
            logError("splash", e);
        }
    }

    function waterSplashTick() {
        if (time > splashDelay && (rightGrab || leftGrab)) {
            const hand = rightGrab ? rightHandTransform : leftHandTransform;
            betaWaterSplash(getPos(hand), getRot(hand));
        }
    }
    function waterSplashWalkTick() {
        if (time <= splashDelay) return;
        if (GTPlayer.method("IsHandTouching").invoke(true)) betaWaterSplash(getPos(leftHandTransform), rndRot());
        else if (GTPlayer.method("IsHandTouching").invoke(false)) betaWaterSplash(getPos(rightHandTransform), rndRot());
    }
    function waterSplashAuraTick() {
        if (time <= splashDelay) return;
        const base = getPos(getTransform(LocalRig));
        betaWaterSplash(vAdd(base, [Math.random() * 4 - 2, Math.random() * 4 - 2, Math.random() * 4 - 2]), rndRot());
    }
    function orbitWaterSplashTick() {
        if (time <= splashDelay) return;
        const base = getPos(getTransform(headCollider));
        betaWaterSplash(vAdd(base, [Math.cos(frameCount / 30), 1, Math.sin(frameCount / 30)]), rndRot());
    }
    function waterSplashGunTick() {
        if (!rightGrab) return;
        const gun = renderGun();
        if (rightTrigger) betaWaterSplash(getPos(getTransform(gun.gunPointer)), rndRot());
    }
    function waterSplashHandsGunTick() {
        if (!rightGrab || time <= splashDelay) return;
        const gun = renderGun();
        if (!rightTrigger || gun.ray == null) return;
        const target = getComponentInParent(gun.ray.method("get_collider").invoke(), VRRig);
        if (target && !target.handle.isNull() && !playerIsLocal(target)) {
            const hand = target.field("rightHandTransform").value;
            if (hand != null) betaWaterSplash(getPos(hand), rndRot());
        }
    }

    function spawnHoverboard() {
        GTPlayer.method("SetHoverAllowed").invoke(true, true);
        try {
            FreeHoverboardManager.method("SendDropBoardRPC").invoke(getPos(getTransform(LocalRig)), getRot(getTransform(LocalRig)), zeroVector, zeroVector, bgColor);
        } catch (e) {
            FreeHoverboardManager.method("SendDropBoardRPC").invoke(getPos(rightHandTransform), identityQuaternion, zeroVector, zeroVector, bgColor);
        }
    }

    function maxQuestScoreTick() {
        if (time > maxScoreDelay) {
            maxScoreDelay = time + 1.0;
            LocalRig.method("SetQuestScore").invoke(2147483647);
        }
    }

    function copyIdGunTick() {
        if (!rightGrab) return;
        const gun = renderGun();
        if (rightTrigger && gun.ray != null && time > idGunDelay) {
            const gunTarget = getComponentInParent(gun.ray.method("get_collider").invoke(), VRRig);
            if (gunTarget && !gunTarget.handle.isNull() && !playerIsLocal(gunTarget)) {
                idGunDelay = time + 0.5;
                const id = gunTarget.method("get_Creator").invoke().method("get_UserId").invoke();
                sendNotification(`<color=grey>[</color><color=green>SUCCESS</color><color=grey>]</color> ${String(id)}`);
            }
        }
    }

    function copySelfId() {
        const id = PhotonNetwork.method("get_LocalPlayer").invoke().method("get_UserId").invoke();
        sendNotification(`<color=grey>[</color><color=green>SUCCESS</color><color=grey>]</color> ${String(id)}`);
    }

    // -----------------------------------------------------------------------
    // Advantage mods: tag family. Rules follow Seralyth 5.0.1 Mods/Advantages.cs and
    // Utilities/GameModeUtilities.cs; the network calls are the ones the ii Quest baseline uses.
    // PC Seralyth tags a player in one of two ways:
    //   * master client: adds the player to the game's infected list (AddInfectedPlayer /
    //     ChangeCurrentIt);
    //   * other clients: moves your rig onto the target, sends the rig update and calls
    //     GameMode.ReportTag(target). The game only accepts this while you are tagged.
    // -----------------------------------------------------------------------
    // Advantage Settings ranges (Mods/Advantages.cs TagAuraRangeDistances / TagReachDistances).
    // ext/settings2.ts (ctaRange / ctrRange) cycles these; the tag mods and visualizers read them.
    const TAG_AURA_DISTANCES = [0.777, 1.666, 3, 5.5];
    const TAG_REACH_DISTANCES = [0.3, 0.5, 1, 3];
    const tagRange = { auraIndex: 1, reachIndex: 0 };

    let gmClass: any = null;
    let gmClassTried = false;
    function gameManager(): any {
        if (!gmClassTried) {
            gmClassTried = true;
            for (const n of ["GorillaGameModes.GorillaGameManager", "GorillaGameManager"]) {
                const c = classOrNull(n);
                if (c != null) {
                    gmClass = c;
                    break;
                }
            }
        }
        if (gmClass == null) return null;
        try {
            return gmClass.field("instance").value;
        } catch (e) {
            return null;
        }
    }
    function isObjNull(obj: any): boolean {
        try {
            return obj == null || obj.handle == null || obj.handle.isNull();
        } catch (e) {
            return true;
        }
    }
    function samePlayer(a: any, b: any): boolean {
        if (isObjNull(a) || isObjNull(b)) return false;
        try {
            return a.handle.equals(b.handle);
        } catch (e) {
            return false;
        }
    }
    function localNetPlayer(): any {
        try {
            return cm(NetworkSystem, "get_LocalPlayer", 1).invoke();
        } catch (e) {
            return null;
        }
    }
    function inRoomNow(): boolean {
        try {
            return !!cm(NetworkSystem, "get_InRoom").invoke();
        } catch (e) {
            return false;
        }
    }
    function isHost(): boolean {
        try {
            return !!cm(NetworkSystem, "get_IsMasterClient", 0).invoke();
        } catch (e) {
            /* try Photon */
        }
        try {
            return !!PhotonNetwork.method("get_IsMasterClient").invoke();
        } catch (e2) {
            return false;
        }
    }
    // GameModeUtilities.InfectedList(): currentIt in "currently tag" modes, else the
    // currentInfected list. Returns [] outside infection-style modes.
    function infectedNetPlayers(): any[] {
        const out: any[] = [];
        const mgr = gameManager();
        if (mgr == null) return out;
        try {
            let currentlyTag = false;
            try {
                currentlyTag = !!mgr.field("isCurrentlyTag").value;
            } catch (e0) {
                currentlyTag = false;
            }
            if (currentlyTag) {
                const it = mgr.field("currentIt").value;
                if (!isObjNull(it)) out.push(it);
            } else {
                const list = mgr.field("currentInfected").value;
                if (!isObjNull(list)) {
                    const n = list.method("get_Count").invoke();
                    for (let i = 0; i < n; i++) {
                        const p = list.method("get_Item").invoke(i);
                        if (!isObjNull(p)) out.push(p);
                    }
                }
            }
        } catch (e) {
            /* not an infection / ghost / freeze mode */
        }
        return out;
    }
    function netPlayerTagged(player: any, infected: any[]): boolean {
        for (const p of infected) if (samePlayer(p, player)) return true;
        return false;
    }
    function netPlayerOfRig(rig: any): any {
        try {
            return cm(rig, "get_Creator", 1).invoke();
        } catch (e) {
            return null;
        }
    }
    function rigIsTagged(rig: any, infected: any[]): boolean {
        return netPlayerTagged(netPlayerOfRig(rig), infected);
    }
    function localIsTagged(): boolean {
        const infected = infectedNetPlayers();
        return infected.length > 0 && netPlayerTagged(localNetPlayer(), infected);
    }
    // Master client: GameModeUtilities.AddInfected / RemoveInfected.
    function addInfected(player: any): boolean {
        const mgr = gameManager();
        if (mgr == null || isObjNull(player)) return false;
        try {
            let currentlyTag = false;
            try {
                currentlyTag = !!mgr.field("isCurrentlyTag").value;
            } catch (e0) {
                currentlyTag = false;
            }
            if (currentlyTag) {
                cm(mgr, "ChangeCurrentIt", 1).invoke(player);
                return true;
            }
            const list = mgr.field("currentInfected").value;
            if (isObjNull(list)) return false;
            cm(mgr, "AddInfectedPlayer", 1).invoke(player);
            return true;
        } catch (e) {
            return false;
        }
    }
    function removeInfected(player: any): boolean {
        const mgr = gameManager();
        if (mgr == null || isObjNull(player)) return false;
        try {
            let currentlyTag = false;
            try {
                currentlyTag = !!mgr.field("isCurrentlyTag").value;
            } catch (e0) {
                currentlyTag = false;
            }
            if (currentlyTag) {
                const it = mgr.field("currentIt").value;
                if (isObjNull(it) || !samePlayer(it, player)) return false;
                cm(mgr, "ChangeCurrentIt", 1).invoke(null);
                return true;
            }
            const list = mgr.field("currentInfected").value;
            if (isObjNull(list)) return false;
            if (!list.method("Contains").invoke(player)) return false;
            list.method("Remove").invoke(player);
            return true;
        } catch (e) {
            return false;
        }
    }
    let reportTagFn: any = null;
    function reportTag(player: any): void {
        if (reportTagFn == null) {
            try {
                reportTagFn = GameMode.method("ReportTag", 1);
            } catch (e1) {
                try {
                    reportTagFn = GameMode.method("ReportTag");
                } catch (e2) {
                    logError("ReportTag", e2);
                    reportTagFn = false;
                }
            }
        }
        if (reportTagFn === false) return;
        reportTagFn.invoke(player);
    }
    let lastTagWarn = -10;
    // A tag only counts in a room, and only while you are tagged or the master client.
    function tagAllowed(): boolean {
        if (!inRoomNow()) return false;
        if (isHost() || localIsTagged()) return true;
        if (time > lastTagWarn + 3) {
            lastTagWarn = time;
            sendNotification("<color=grey>[</color><color=red>ERROR</color><color=grey>]</color> You must be tagged.", false, 3);
        }
        return false;
    }
    // Tag one rig. Returns true when a tag request was sent.
    function tagRig(targetRig: any): boolean {
        if (isObjNull(targetRig) || playerIsLocal(targetRig)) return false;
        if (!inRoomNow()) return false;
        const target = netPlayerOfRig(targetRig);
        if (isObjNull(target)) return false;
        const infected = infectedNetPlayers();
        if (netPlayerTagged(target, infected)) return false;
        if (isHost() && addInfected(target)) {
            sendAllOutgoing();
            return true;
        }
        if (!localIsTagged()) return false;
        LocalRig.method("set_enabled").invoke(false);
        try {
            getTransform(LocalRig).method("set_position").invoke(getPos(getTransform(targetRig)));
            serialize();
            reportTag(target);
        } finally {
            LocalRig.method("set_enabled").invoke(true);
            sendAllOutgoing();
        }
        return true;
    }
    function gunInputsNow() {
        return {
            hold: (menuCtl.swapGunHand ? leftGrab : rightGrab) || !!menuCtl.griplessGuns,
            shoot: (menuCtl.swapGunHand ? leftTrigger : rightTrigger) || !!menuCtl.triggerlessGuns
        };
    }
    function tagGunTick() {
        const inp = gunInputsNow();
        if (!inp.hold) return;
        const gun = renderGun();
        if (!inp.shoot || gun == null || gun.ray == null || time <= tagGunDelay) return;
        const gunTarget = getComponentInParent(gun.ray.method("get_collider").invoke(), VRRig);
        if (gunTarget == null || gunTarget.handle.isNull() || playerIsLocal(gunTarget)) return;
        if (!tagAllowed()) return;
        tagGunDelay = time + 0.3;
        tagRig(gunTarget);
    }
    // Tag All: like PC Seralyth, tag one untagged player at a time (0.15 s between tag reports) and
    // switch the button off when everyone is tagged.
    let tagAllDelay = 0.0;
    function tagAllTick() {
        if (!inRoomNow()) return;
        if (time < tagAllDelay) return;
        tagAllDelay = time + 0.15;
        if (!tagAllowed()) return;
        const infected = infectedNetPlayers();
        const count = rigCount();
        for (let i = 0; i < count; i++) {
            const rig = rigAt(i);
            if (isObjNull(rig) || playerIsLocal(rig) || rigIsTagged(rig, infected)) continue;
            tagRig(rig);
            return;
        }
        const btn = byText.get("Tag All");
        if (btn != null && btn.enabled) {
            btn.enabled = false;
            refreshEnabledButtons();
            reloadMenu();
            sendNotification("<color=grey>[</color><color=green>SUCCESS</color><color=grey>]</color> Everyone is tagged.", true, 4);
        }
    }
    // Tag Self (Mods/Advantages.cs TagSelf): the master client adds the local player to the infected
    // list. Other clients hold their rig on a tagged player's rig for a moment (rig disabled, rig
    // position sent) so the game's own tag check on that player's client reports the tag.
    let selfTagActive = false;
    let selfTagTarget: any = null;
    let selfTagUntil = 0.0;
    let selfTagNext = 0.0;
    function finishSelfTag() {
        if (!selfTagActive) return;
        selfTagActive = false;
        selfTagTarget = null;
        try {
            LocalRig.method("set_enabled").invoke(true);
            sendAllOutgoing();
        } catch (e) {
            /* ignore */
        }
    }
    function startSelfTag(): void {
        if (!inRoomNow()) {
            sendNotification("<color=grey>[</color><color=red>ERROR</color><color=grey>]</color> You are not in a room.", false, 3);
            return;
        }
        if (localIsTagged()) {
            sendNotification("<color=grey>[</color><color=green>SUCCESS</color><color=grey>]</color> You have been tagged.", true, 5);
            return;
        }
        if (isHost() && addInfected(localNetPlayer())) {
            sendAllOutgoing();
            sendNotification("<color=grey>[</color><color=green>SUCCESS</color><color=grey>]</color> You have been tagged.", true, 5);
            return;
        }
        const infected = infectedNetPlayers();
        let taggedRig: any = null;
        const count = rigCount();
        for (let i = 0; i < count && taggedRig == null; i++) {
            const rig = rigAt(i);
            if (isObjNull(rig) || playerIsLocal(rig)) continue;
            if (rigIsTagged(rig, infected)) taggedRig = rig;
        }
        if (taggedRig == null) {
            sendNotification("<color=grey>[</color><color=red>ERROR</color><color=grey>]</color> No tagged player to tag you.", false, 3);
            return;
        }
        selfTagActive = true;
        selfTagTarget = taggedRig;
        selfTagUntil = time + 2.0;
        selfTagNext = 0.0;
    }
    function selfTagTick(): void {
        if (!selfTagActive) return;
        try {
            if (localIsTagged()) {
                finishSelfTag();
                sendNotification("<color=grey>[</color><color=green>SUCCESS</color><color=grey>]</color> You have been tagged.", true, 5);
                return;
            }
            if (time > selfTagUntil || isObjNull(selfTagTarget)) {
                finishSelfTag();
                return;
            }
            if (time < selfTagNext) return;
            selfTagNext = time + 0.1;
            LocalRig.method("set_enabled").invoke(false);
            getTransform(LocalRig).method("set_position").invoke(getPos(getTransform(selfTagTarget)));
            serialize();
            sendAllOutgoing();
        } catch (e) {
            logError("selfTag", e);
            finishSelfTag();
        }
    }

    // -----------------------------------------------------------------------
    // Safety mods
    // -----------------------------------------------------------------------
    function antiModeratorTick() {
        if (frameCount % 5 != 0) return;
        let shouldLeave = false;
        const count = rigCount();
        for (let i = 0; i < count; i++) {
            const rig = rigAt(i);
            if (playerIsLocal(rig)) continue;
            const concat = ilStr(rig.field("concatStringOfCosmeticsAllowed").value);
            if (concat.includes("LBAAD.") || concat.includes("LBAAK.") || concat.includes("LMAPY.")) {
                shouldLeave = true;
                break;
            }
        }
        if (shouldLeave) {
            let room = "";
            try {
                room = ilStr(PhotonNetwork.method("get_CurrentRoom").invoke().method("get_Name").invoke());
            } catch (e) {
                room = "unknown";
            }
            NetworkSystem.method("ReturnToSinglePlayer").invoke();
            sendNotification(`<color=grey>[</color><color=red>ANTI MODERATOR</color><color=grey>]</color> Moderator in room ${room}. Left the room.`, true, 20);
        }
    }

    // -----------------------------------------------------------------------
    // Visual mods (tracers + box ESP, modeled on the ii Quest baseline)
    // -----------------------------------------------------------------------
    function setPoolActive(pool: any[], active: boolean) {
        for (const obj of pool) {
            const go = pool === espPool ? obj : obj.method("get_gameObject").invoke();
            go.method("SetActive").invoke(active);
        }
    }

    function ensureLineHolder() {
        if (lineRenderHolder == null) lineRenderHolder = GameObject.new("Seralyth_LineRender_Holder");
        return lineRenderHolder;
    }

    function getLineFromPool() {
        for (const line of linePool) {
            const go = line.method("get_gameObject").invoke();
            if (!go.method("get_activeInHierarchy").invoke()) {
                go.method("SetActive").invoke(true);
                return line;
            }
        }
        const holder = ensureLineHolder();
        const lineObj = GameObject.new("Seralyth_Tracer");
        getTransform(lineObj).method("set_parent").invoke(getTransform(holder));
        const newLine = addComponent(lineObj, LineRenderer);
        newLine.method("get_material").invoke().method("set_shader").invoke(TextShader);
        newLine.method("set_startWidth").invoke(0.025);
        newLine.method("set_endWidth").invoke(0.025);
        newLine.method("get_gameObject").invoke().method("SetActive").invoke(true);
        newLine.method("set_useWorldSpace").invoke(true);
        newLine.method("get_gameObject").invoke().method("set_layer").invoke(holder.method("get_layer").invoke());
        linePool.push(newLine);
        return newLine;
    }

    function tracerTick(mode: number) {
        // mode 0 = casual (everyone), 1 = nearest
        const holder = menuOnRightHand() ? leftHandTransform : rightHandTransform;
        const origin = getPos(holder);
        if (frameCount % 3 != 0) return;
        setPoolActive(linePool, false);
        const count = rigCount();
        let chosen = -1;
        if (mode === 1) {
            let lowest = Number.MAX_SAFE_INTEGER;
            const headPos = getPos(getTransform(headCollider));
            for (let i = 0; i < count; i++) {
                const rig = rigAt(i);
                if (playerIsLocal(rig)) continue;
                const d = vDist(headPos, getPos(getTransform(rig)));
                if (d < lowest) {
                    lowest = d;
                    chosen = i;
                }
            }
        }
        for (let i = 0; i < count; i++) {
            if (chosen >= 0 && i !== chosen) continue;
            const rig = rigAt(i);
            if (playerIsLocal(rig)) continue;
            const color = rig.field("playerColor").value;
            const line = getLineFromPool();
            line.method("set_startColor").invoke(color);
            line.method("set_endColor").invoke(color);
            line.method("SetPosition").invoke(0, origin);
            line.method("SetPosition").invoke(1, getPos(getTransform(rig)));
        }
    }

    function disableTracers() {
        setPoolActive(linePool, false);
    }

    function espTick() {
        if (frameCount % 3 != 0) return;
        setPoolActive(espPool, false);
        const count = rigCount();
        for (let i = 0; i < count; i++) {
            const rig = rigAt(i);
            if (playerIsLocal(rig)) continue;
            const color = rig.field("playerColor").value;
            let cube: any = null;
            for (const c of espPool) {
                if (!c.method("get_activeInHierarchy").invoke()) {
                    c.method("SetActive").invoke(true);
                    cube = c;
                    break;
                }
            }
            if (cube == null) {
                const holder = ensureLineHolder();
                cube = GameObject.method("CreatePrimitive").invoke(3);
                getTransform(cube).method("set_parent").invoke(getTransform(holder));
                const col = getComponent(cube, BoxCollider);
                if (col != null) Destroy(col);
                getTransform(cube).method("set_localScale").invoke([0.2, 0.2, 0.2]);
                getComponent(cube, Renderer).method("get_material").invoke().method("set_shader").invoke(TextShader);
                espPool.push(cube);
            }
            getComponent(cube, Renderer).method("get_material").invoke().method("set_color").invoke(color);
            getTransform(cube).method("set_position").invoke(getPos(getTransform(rig)));
        }
    }

    function disableEsp() {
        for (const cube of espPool) Destroy(cube);
        espPool.length = 0;
    }

    // -----------------------------------------------------------------------
    // Settings / important mods
    // -----------------------------------------------------------------------
    function capFpsTick(fps: number) {
        const targetDelta = 1 / fps;
        const elapsed = Time.method("get_realtimeSinceStartup").invoke() - lastTime;
        if (elapsed < targetDelta) {
            const sleepMs = Math.floor((targetDelta - elapsed) * 1000);
            if (sleepMs > 0) Thread.method("Sleep").invoke(sleepMs);
        }
        lastTime = Time.method("get_realtimeSinceStartup").invoke();
    }

    // Unity exposes these as native properties (set_*), not IL2CPP fields; keep the field write as a fallback.
    function setTargetFrameRate(value: number) {
        try {
            Application.method("set_targetFrameRate").invoke(value);
        } catch (e) {
            Application.field("targetFrameRate").value = value;
        }
    }
    function setVSyncCount(value: number) {
        try {
            QualitySettings.method("set_vSyncCount").invoke(value);
        } catch (e) {
            QualitySettings.field("vSyncCount").value = value;
        }
    }
    function setTextureMipmapLimit(value: number) {
        try {
            QualitySettings.method("set_globalTextureMipmapLimit").invoke(value);
        } catch (e) {
            QualitySettings.field("globalTextureMipmapLimit").value = value;
        }
    }

    function uncapFpsTick() {
        setVSyncCount(0);
        setTargetFrameRate(2147483647);
    }

    function freezePlayerTick() {
        if (menuOpen) {
            if (closePosition == null || closePosition == zeroVector) {
                closePosition = getPos(getTransform(rigidbody));
            } else {
                getTransform(rigidbody).method("set_position").invoke(closePosition);
                setVel(zeroVector);
            }
        } else {
            closePosition = null;
        }
    }

    function connectRegion(region: string) {
        try {
            PhotonNetwork.method("ConnectToRegion").invoke(Il2Cpp.string(region));
        } catch (e) {
            sendNotification(`<color=grey>[</color><color=red>ERROR</color><color=grey>]</color> Could not connect to ${region.toUpperCase()}.`, true, 5);
        }
    }

    // -----------------------------------------------------------------------
    // Extra helpers for ported Seralyth mods/settings (room queue, lighting, sounds, swim)
    // -----------------------------------------------------------------------
    function ilStr(v: any): string {
        // Il2Cpp.String.toString() wraps the content in quotes; .content gives the raw text.
        if (v == null) return "";
        try {
            if (typeof v.content === "string") return v.content;
        } catch (e) {
            /* fall through */
        }
        return String(v);
    }

    function classOrNull(name: string): any {
        try {
            return AssemblyCSharp.class(name);
        } catch (e) {
            return null;
        }
    }

    let fullbrightPrev = false;
    function setFullbrightStatus(on: boolean) {
        const glmClass = classOrNull("GameLightingManager");
        if (glmClass == null) return;
        let glm: any;
        try {
            glm = glmClass.field("instance").value;
        } catch (e) {
            glm = glmClass.method("get_instance").invoke();
        }
        if (glm == null || glm.handle.isNull()) return;
        if (on) {
            fullbrightPrev = glm.field("customVertexLightingEnabled").value;
            glm.method("SetCustomDynamicLightingEnabled").invoke(false);
        } else if (fullbrightPrev) {
            glm.method("SetCustomDynamicLightingEnabled").invoke(true);
        }
    }

    function setTimeOfDay(index: number) {
        const cls = classOrNull("BetterDayNightManager");
        if (cls == null) return;
        let inst: any;
        try {
            inst = cls.field("instance").value;
        } catch (e) {
            inst = cls.method("get_instance").invoke();
        }
        if (inst == null || inst.handle.isNull()) return;
        // Current Gorilla Tag takes (int timeIndex, bool); older builds take (int timeIndex).
        try {
            inst.method("SetTimeOfDay", 2).invoke(index, true);
        } catch (e) {
            inst.method("SetTimeOfDay", 1).invoke(index);
        }
    }

    function spazHead(axis: string) {
        const off = headOffset();
        off.field(axis).value = Math.floor(Math.random() * 360);
    }

    function setHandEnabled(value: boolean) {
        try {
            GTPlayer.field("leftHand").value.field("isHolding").value = !value;
            GTPlayer.field("rightHand").value.field("isHolding").value = !value;
        } catch (e) {
            logError("hands", e);
        }
    }

    function setSwimSpeed(speed: number) {
        try {
            const list = GTPlayer.field("swimmingParamsList").value;
            const count = list.method("get_Count").invoke();
            for (let i = 0; i < count; i++) list.method("get_Item").invoke(i).field("swimmingVelocityOutOfWaterDrainRate").value = speed;
        } catch (e) {
            logError("swim", e);
        }
    }

    let removeBlindfoldDelay = 0.0;
    function removeBlindfoldTick() {
        if (time <= removeBlindfoldDelay) return;
        if (!cm(NetworkSystem, "get_InRoom").invoke()) return;
        removeBlindfoldDelay = time + 0.5;
        const cam = getObject("Player Objects/Player VR Controller/GorillaPlayer/TurnParent/Main Camera");
        if (cam == null) return;
        const camT = getTransform(cam);
        const childCount = cm(camT, "get_childCount").invoke();
        for (let i = 0; i < childCount; i++) {
            const childGo = cm(cm(camT, "GetChild").invoke(i), "get_gameObject").invoke();
            if (ilStr(cm(childGo, "get_name").invoke()) === "PropHunt_Blindfold_ForCameras_Prefab(Clone)") Destroy(childGo);
        }
    }

    let lastlhboop = false;
    let lastrhboop = false;
    function boopTick(sound: number) {
        const threshold = 0.275;
        let leftNear = false;
        let rightNear = false;
        const lh = getPos(leftHandTransform);
        const rh = getPos(rightHandTransform);
        const count = rigCount();
        for (let i = 0; i < count; i++) {
            const rig = rigAt(i);
            if (playerIsLocal(rig)) continue;
            let headPos: any;
            try {
                headPos = getPos(getTransform(rig.field("headMesh").value));
            } catch (e) {
                headPos = getPos(getTransform(rig));
            }
            if (vDist(lh, headPos) < threshold) leftNear = true;
            if (vDist(rh, headPos) < threshold) rightNear = true;
        }
        if (leftNear && !lastlhboop) playHandTap(sound, true);
        if (rightNear && !lastrhboop) playHandTap(sound, false);
        lastlhboop = leftNear;
        lastrhboop = rightNear;
    }
    function playHandTap(sound: number, left: boolean, volume: number = 999999.0) {
        if (cm(NetworkSystem, "get_InRoom").invoke()) {
            const args = Il2Cpp.array(SystemObject, [sound, left, volume]);
            const myRig = GorillaTagger.method("get_myVRRig").invoke();
            myRig.method("SendRPC", 3).overload("System.String", "Photon.Pun.RpcTarget", "System.Object[]").invoke(Il2Cpp.string("RPC_PlayHandTap"), 0, args);
            sendAllOutgoing();
        } else {
            LocalRig.method("PlayHandTapLocal").invoke(sound, left, volume);
        }
    }

    // Seralyth Important.QueueRoomCoroutine as a small tick state machine.
    let queueRoom = "";
    let queueStage = 0;
    let queueTimer = 0;
    let currentRoomCode = "";
    let lastRoomCode = "";
    let confirmKey = "";
    let confirmUntil = 0;

    function trackRoom() {
        if (frameCount % 15 !== 0) return;
        try {
            const room = PhotonNetwork.method("get_CurrentRoom").invoke();
            let name = "";
            if (room != null && !room.handle.isNull()) name = ilStr(cm(room, "get_Name").invoke());
            if (name !== currentRoomCode) {
                if (currentRoomCode !== "") lastRoomCode = currentRoomCode;
                currentRoomCode = name;
            }
        } catch (e) {
            /* not in a room */
        }
    }

    // Set by the port's own room changes (Disconnect / join queue) so Anti Kick does not undo them.
    let deliberateLeaveUntil = 0;
    function queueRoomJoin(name: string) {
        deliberateLeaveUntil = time + 20;
        queueRoom = name;
        queueStage = 1;
        queueTimer = time + 0.6;
        confirmKey = "";
        NetworkSystem.method("ReturnToSinglePlayer").invoke();
        sendNotification(`<color=grey>[</color><color=blue>JOIN ROOM</color><color=grey>]</color> Joining ${name}...`, false, 4);
    }

    function cancelQueue() {
        deliberateLeaveUntil = time + 20;
        queueStage = 0;
        queueRoom = "";
    }

    function queueTick() {
        if (queueStage === 0) return;
        let inRoom = false;
        try {
            inRoom = cm(NetworkSystem, "get_InRoom").invoke();
        } catch (e) {
            /* network system not ready */
        }
        if (inRoom) {
            // Entered the room: the join loop is done (Seralyth leaves `while (!InRoom)` here).
            if (queueStage === 3) {
                queueStage = 0;
                queueRoom = "";
                queueTimer = 0;
            }
            return;
        }
        if (queueStage === 1) {
            if (time < queueTimer) return;
            queueStage = 2;
            queueTimer = time + 0.5;
        } else if (queueStage === 2) {
            if (time < queueTimer) return;
            queueStage = 3;
            queueTimer = time;
        } else {
            if (time < queueTimer) return;
            const cls = classOrNull("PhotonNetworkController");
            if (cls == null) {
                queueStage = 0;
                return;
            }
            try {
                if (!cm(NetworkSystem, "get_InRoom").invoke()) {
                    let pnc: any;
                    try {
                        pnc = cls.field("Instance").value;
                    } catch (e) {
                        pnc = cls.method("get_Instance").invoke();
                    }
                    pnc.method("AttemptToJoinSpecificRoom").invoke(Il2Cpp.string(queueRoom), 0);
                }
                queueTimer = time + 1.0;
            } catch (e) {
                logError("queue", e);
                queueStage = 0;
            }
        }
    }

    function confirmTwice(key: string, seconds: number): boolean {
        if (confirmKey === key && time < confirmUntil) {
            confirmKey = "";
            return true;
        }
        confirmKey = key;
        confirmUntil = time + seconds;
        return false;
    }

    function setComputerString(fieldName: string, value: string) {
        try {
            GorillaComputer.field(fieldName).value = Il2Cpp.string(value);
        } catch (e) {
            GorillaComputer.method("set_" + fieldName).invoke(Il2Cpp.string(value));
        }
    }

    function setTargetGameMode(mode: string) {
        GorillaComputer.method("SetGameModeWithoutButton").invoke(Il2Cpp.string(mode));
    }

    // -----------------------------------------------------------------------
    // Extra movement mods (Mods/Movement.cs)
    // -----------------------------------------------------------------------
    function leftAndRightTick() {
        if (rightTrigger || rightGrab) zeroGravityForce();
        const right = cm(getTransform(bodyCollider), "get_right").invoke();
        if (rightTrigger) setVel(vAdd(getVel(), vMul(right, deltaTime * flySpeed * -3)));
        if (rightGrab) setVel(vAdd(getVel(), vMul(right, deltaTime * flySpeed * 3)));
    }
    function forwardsAndBackwardsTick() {
        if (rightTrigger || rightGrab) zeroGravityForce();
        const fwd = getFwd(getTransform(bodyCollider));
        if (rightTrigger) setVel(vAdd(getVel(), vMul(fwd, deltaTime * flySpeed * 3)));
        if (rightGrab) setVel(vAdd(getVel(), vMul(fwd, deltaTime * flySpeed * -3)));
    }
    function featherFallingTick() {
        const v = getVel();
        const k = Math.min(1, 4 * deltaTime);
        if (vDist(v, zeroVector) > 0.1) {
            setVel([v.field("x").value - v.field("x").value * k, v.field("y").value - v.field("y").value * k, v.field("z").value - v.field("z").value * k]);
        }
    }
    let nextRevTime = 0;
    function reverseVelocityTick() {
        if (time < nextRevTime) return;
        if (rightPrimary) {
            const v = getVel();
            setVel([-v.field("x").value, -v.field("y").value, -v.field("z").value]);
            nextRevTime = time + 0.5;
        }
    }
    let gripNoclipEnabled = false;
    let constantNoclipEnabled = false;
    function noclipToggleTick() {
        const held = constantNoclipEnabled || (gripNoclipEnabled ? rightGrab : rightTrigger);
        if (held) {
            if (!noclipActive) {
                noclipActive = true;
                updateClipColliders(false);
            }
        } else if (noclipActive) {
            noclipActive = false;
            updateClipColliders(true);
        }
    }
    function restoreClipColliders() {
        if (noclipActive) {
            noclipActive = false;
            updateClipColliders(true);
        }
    }
    function setArmMaxLength(value: number) {
        for (const side of ["leftHand", "rightHand"]) {
            try {
                const hand = GTPlayer.field(side).value;
                try {
                    hand.field("maxArmLength").value = value;
                } catch (e1) {
                    hand.method("set_maxArmLength").invoke(value);
                }
            } catch (e) {
                logError("armlength", e);
            }
        }
    }

    // -----------------------------------------------------------------------
    // Presets (Mods/Presets.cs): custom presets 1-10 + the built-in presets
    // -----------------------------------------------------------------------
    const customPresets: Record<number, string[]> = {};
    function normalizedName(s: string): string {
        return stripTags(s).trim().toLowerCase();
    }
    function findButtonByText(name: string): SBtn | undefined {
        const exact = byText.get(name);
        if (exact) return exact;
        const want = normalizedName(name);
        for (const cat of cats) for (const b of cat) if (normalizedName(b.t) === want) return b;
        return undefined;
    }
    function forceToggle(b: SBtn, on: boolean) {
        if (b.enabled === on) return;
        if (b.lab || b.tg === 0 || b.inc || (b.k && b.k.startsWith("cat:"))) return;
        const r = RESOLVED.get(b.t);
        if (!r || !(r.tick || r.onEnable || r.click || r.cycle || r.text)) return;
        b.enabled = on;
        try {
            if (on) {
                if (r.onEnable) r.onEnable();
                if (r.click && !r.tick) r.click();
            } else if (r.onDisable) r.onDisable();
        } catch (e) {
            logError(b.t, e);
        }
    }
    function applyPreset(names: string[], label: string) {
        const want = new Set<string>();
        for (const n of names) {
            const b = findButtonByText(n);
            if (b) want.add(b.t);
        }
        for (const cat of cats) for (const b of cat) if (b.enabled && !want.has(b.t)) forceToggle(b, false);
        for (const t of want) {
            const b = byText.get(t);
            if (b) forceToggle(b, true);
        }
        // The PC catalog has a separate "Thin Menu" button; the Quest catalog only has "Thick Menu",
        // so the preset list sets the thin board directly and thick presets restore the thick board.
        const wantThin = names.some((n) => normalizedName(n) === "thin menu");
        if (thinMenu !== wantThin) {
            thinMenu = wantThin;
            scaleCacheX = -1;
        }
        refreshEnabledButtons();
        reloadMenu();
        sendNotification(`<color=grey>[</color><color=purple>PRESET</color><color=grey>]</color> ${label} preset enabled successfully.`, true, 5);
    }
    function saveCustomPreset(id: number) {
        const names: string[] = [];
        for (const cat of cats) for (const b of cat) if (b.enabled) names.push(b.t);
        customPresets[id] = names;
        try {
            PlayerPrefs.method("SetString", 2).invoke(Il2Cpp.string("seralyth_preset_" + id), Il2Cpp.string(JSON.stringify(names)));
            PlayerPrefs.method("Save").invoke();
        } catch (e) {
            /* presets stay in memory when PlayerPrefs is not reachable */
        }
        sendNotification("<color=grey>[</color><color=purple>PRESET</color><color=grey>]</color> Custom preset saved successfully.", true, 5);
    }
    function loadCustomPreset(id: number) {
        let names: string[] | null = customPresets[id] != null ? customPresets[id] : null;
        if (names == null) {
            try {
                const raw = ilStr(PlayerPrefs.method("GetString", 2).invoke(Il2Cpp.string("seralyth_preset_" + id), Il2Cpp.string("")));
                if (raw) names = JSON.parse(raw) as string[];
            } catch (e) {
                names = null;
            }
        }
        if (names == null) {
            sendNotification("<color=grey>[</color><color=red>ERROR</color><color=grey>]</color> Custom preset not found.", true, 5);
            return;
        }
        applyPreset(names, "Custom");
    }
    const PRESET_LISTS: Record<string, string[]> = {
        legitimate: ["Joystick Menu", "Thin Menu", "Disable Enabled GUI", "Disable Board Colors", "Disable Disconnect Button", "Disable Page Buttons", "Disable Search Button", "Disable Return Button", "Hidden on Camera", "Hide Notifications on Camera", "Hide Text on Camera", "Disable FPS Counter", "Fix Rig Colors"],
        ghost: ["Ghost [A]", "Invisible [B]", "Noclip [T]", "Steam Long Arms", "Break Audio Gun", "No Finger Movement", "Platforms", "Change Arm Length"],
        performance: ["Disable Enabled GUI", "Disable Board Colors", "Disable FPS Counter", "FPS Boost", "Disable Ghostview"],
        safety: ["No Finger Movement", "Fake Oculus Menu [X]", "Disable Gamemode Buttons", "Anti Crash", "Anti Moderator", "Anti Report [Disconnect]", "Show Anti Cheat Reports [Self]"],
        simple: ["Disable Enabled GUI", "Accept TOS", "Player Scale Menu", "PC Button Click"]
    };

    function openURL(url: string) {
        try {
            Application.method("OpenURL").invoke(Il2Cpp.string(url));
        } catch (e) {
            sendNotification(`<color=grey>[</color><color=red>ERROR</color><color=grey>]</color> ${url}`, true, 8);
        }
    }

    // -----------------------------------------------------------------------
    // Mod registry. Keys are the generated action keys (Class.Method or the raw lambda)
    // or the button text when the C# side uses a lambda/animation flag.
    // -----------------------------------------------------------------------
    const MODS = new Map<string, ModDef>();
    function reg(keys: string | string[], def: ModDef) {
        for (const k of Array.isArray(keys) ? keys : [keys]) MODS.set(k, def);
    }
    // Every lambda / method key of the Menu Settings toggles runs the same code when it is called,
    // whichever side (enable or disable) the catalog uses it on.
    function flagKey(run: () => void): ModDef {
        const apply = () => {
            try {
                run();
            } catch (e) {
                logError("menu setting", e);
            }
            menuDirty = true;
        };
        return { enable: apply, disable: apply };
    }
    function applyPointerFlag() {
        if (reference != null) getComponent(reference, Renderer).method("set_enabled").invoke(!hidePointer);
    }

    // --- Movement ---
    reg("λ:() => Movement.Platforms()", { tick: () => platformTick(false), disable: disablePlatforms });
    reg("λ:() => Movement.Platforms(leftTrigger > 0.5f, rightTrigger > 0.5f)", { tick: () => platformTick(true), disable: disablePlatforms });
    reg("Movement.Frozone", { tick: frozoneTick, disable: disableFrozone });
    reg("Movement.PlatformGun", { tick: platformGunTick });
    reg("Movement.PlatformSpam", { tick: platformSpamTick });
    reg("Platform Gravity", { enable: () => {}, disable: () => {} });
    reg("Platform Outlines", { enable: () => {}, disable: () => {} });
    reg("Non-Sticky Platforms", { enable: () => {}, disable: () => {} });
    reg("λ:() => Movement.leftWallWalk = true", { enable: () => (leftWallWalk = true), disable: () => (leftWallWalk = false) });
    reg("λ:() => Movement.leftWallWalk = false", { disable: () => (leftWallWalk = false) });
    reg("λ:() => Movement.bothWallWalk = true", { enable: () => (bothWallWalk = true), disable: () => (bothWallWalk = false) });
    reg("λ:() => Movement.bothWallWalk = false", { disable: () => (bothWallWalk = false) });
    reg("λ:() => Movement.SetHandEnabled(false)", { tick: () => setHandEnabled(false), disable: () => setHandEnabled(true) });
    reg("λ:() => Movement.SetHandEnabled(true)", { disable: () => setHandEnabled(true) });
    reg("λ:() => GorillaTagger.Instance.bodyCollider.enabled = false", {
        tick: () => bodyCollider.method("set_enabled").invoke(false),
        disable: () => bodyCollider.method("set_enabled").invoke(true)
    });
    reg("λ:() => GorillaTagger.Instance.bodyCollider.enabled = true", { disable: () => bodyCollider.method("set_enabled").invoke(true) });
    reg("λ:() => GorillaTagger.Instance.headCollider.enabled = false", {
        tick: () => headCollider.method("set_enabled").invoke(false),
        disable: () => headCollider.method("set_enabled").invoke(true)
    });
    reg("λ:() => GorillaTagger.Instance.headCollider.enabled = true", { disable: () => headCollider.method("set_enabled").invoke(true) });
    reg("λ:() => Movement.SetSwimSpeed(10f)", { tick: () => setSwimSpeed(10), disable: () => setSwimSpeed(3) });
    reg("λ:() => Movement.SetSwimSpeed()", { disable: () => setSwimSpeed(3) });
    reg('λ:() => Fun.SpazHead("x")', { tick: () => spazHead("x"), disable: fixHead });
    reg('λ:() => Fun.SpazHead("y")', { tick: () => spazHead("y"), disable: fixHead });
    reg('λ:() => Fun.SpazHead("z")', { tick: () => spazHead("z"), disable: fixHead });

    reg("Movement.Fly", { tick: () => flyTick(rightPrimary, getFwd(getTransform(headCollider))) });
    reg("Movement.TriggerFly", { tick: () => flyTick(rightTrigger, getFwd(getTransform(headCollider))) });
    reg("Movement.HandFly", { tick: () => flyTick(rightPrimary, getFwd(rightHandTransform)) });
    reg("Movement.NoclipFly", {
        tick: () => {
            flyTick(rightPrimary, getFwd(getTransform(headCollider)));
            if (rightPrimary) {
                if (!noclipActive) {
                    noclipActive = true;
                    updateClipColliders(false);
                }
            } else if (noclipActive) {
                noclipActive = false;
                updateClipColliders(true);
            }
        },
        disable: () => {
            if (noclipActive) {
                noclipActive = false;
                updateClipColliders(true);
            }
        }
    });
    reg("Movement.Dash", {
        tick: () => {
            if (rightPrimary && !previousDash) setVel(vAdd(getVel(), vMul(getFwd(getTransform(headCollider)), flySpeed)));
            previousDash = rightPrimary;
        }
    });
    reg("Movement.IronMan", {
        tick: () => {
            if (leftPrimary) rigidbody.method("AddForce", 2).invoke(vMul(leftHandTransform.method("get_right").invoke(), flySpeed * -1 * deltaTime), 2);
            if (rightPrimary) rigidbody.method("AddForce", 2).invoke(vMul(rightHandTransform.method("get_right").invoke(), flySpeed * deltaTime), 2);
        }
    });
    reg("Movement.Noclip", {
        tick: noClipTick,
        disable: () => {
            if (noclipActive) {
                noclipActive = false;
                updateClipColliders(true);
            }
        }
    });
    reg("Movement.UpAndDown", {
        tick: () => {
            if (rightTrigger || rightGrab) zeroGravityForce();
            if (rightTrigger) setVel(vAdd(getVel(), vMul(upVector, deltaTime * flySpeed * 3)));
            if (rightGrab) setVel(vAdd(getVel(), vMul(upVector, deltaTime * flySpeed * -3)));
        }
    });

    reg("Movement.SizeChanger", {
        tick: () => {
            // Disable Size Changer Buttons: the tick does nothing while that setting is on.
            if (menuCtl.sizeChangerButtonsDisabled) return;
            let increment = 0.05;
            if (leftTrigger) increment = 0.2;
            if (leftGrab) increment = 0.01;
            if (rightTrigger) sizeScale += increment;
            if (rightGrab) sizeScale -= increment;
            if (rightPrimary) sizeScale = 1.0;
            if (sizeScale < 0.05) sizeScale = 0.05;
            sizeChangerApply();
        },
        disable: disableSizeChanger
    });
    reg("Movement.DisableSizeChanger", { disable: disableSizeChanger, click: disableSizeChanger });

    reg("Movement.Checkpoint", { tick: checkpointTick, disable: disableCheckpoint });
    reg("Movement.DisableCheckpoint", { disable: disableCheckpoint, click: disableCheckpoint });

    reg("Movement.Rewind", { tick: rewindTick, disable: clearRewind });
    reg("Movement.ClearRewind", { disable: clearRewind, click: clearRewind });

    reg("Movement.NoTagFreeze", { tick: () => (GTPlayer.field("disableMovement").value = false), disable: () => (GTPlayer.field("disableMovement").value = false) });
    reg("Movement.ForceTagFreeze", { tick: () => (GTPlayer.field("disableMovement").value = true), disable: () => (GTPlayer.field("disableMovement").value = false) });

    reg("Movement.LowGravity", { tick: () => gravityTick(6.66) });
    reg("Movement.ZeroGravity", { tick: () => rigidbody.method("AddForce", 2).invoke(vMul(Physics.method("get_gravity").invoke(), -1), 5) });
    reg("Movement.HighGravity", { tick: () => gravityTick(-7.77) });

    reg("Movement.WallWalk", { tick: () => wallWalkTick(wallWalkStrength) });
    reg("Movement.LegitimateWallWalk", {
        tick: () => {
            // Seralyth's legitimate wall walk zeroes gravity on a touched wall and pushes you along it.
            if (GTPlayer.method("IsHandTouching").invoke(true) || GTPlayer.method("IsHandTouching").invoke(false)) {
                const ray = GTPlayer.field("lastHitInfoHand").value;
                walkPos = ray.method("get_point").invoke();
                walkNormal = ray.method("get_normal").invoke();
            }
            if (walkPos != null && walkPos != zeroVector) {
                zeroGravityForce();
                if (rightGrab) rigidbody.method("AddForce", 2).invoke(vMul(walkNormal, -0.5), 5);
            }
        }
    });

    reg("Movement.TeleportToRandom", {
        click: () => {
            const rig = randomRig();
            if (rig == null) return;
            closePosition = zeroVector;
            teleportPlayer(getPos(getTransform(rig)));
            setVel(zeroVector);
        }
    });
    reg("Movement.TeleportGun", { tick: teleportGunTick });
    reg("Movement.Airstrike", { tick: airstrikeTick });
    reg("Movement.PunchMod", { tick: punchModTick });
    reg("Movement.SpeedBoost", { tick: speedBoostTick });
    reg("λ:() => { if (rightGrab) { Movement.SpeedBoost(); } }", { tick: () => { if (rightGrab) speedBoostTick(); } });

    reg("Movement.EnableSlideControl", { enable: enableSlideControl });
    reg("Movement.DisableSlideControl", { disable: disableSlideControl });

    reg("Movement.EnableSteamLongArms", { tick: steamLongArmsTick, disable: disableSteamLongArms });
    reg("Movement.DisableSteamLongArms", { disable: disableSteamLongArms, click: disableSteamLongArms });
    reg("Movement.StickLongArms", { tick: stickLongArmsTick });
    reg("Movement.MultipliedLongArms", { tick: multipliedLongArmsTick });
    reg("Movement.VerticalLongArms", { tick: verticalLongArmsTick });
    reg("Movement.HorizontalLongArms", { tick: horizontalLongArmsTick });

    reg("Movement.Ghost", { tick: ghostTick, disable: enableRig });
    reg("Movement.Invisible", { tick: invisTick, disable: enableRig });
    reg("Movement.EnableRig", { disable: enableRig });
    reg("Movement.RigGun", { tick: rigGunTick, disable: enableRig });
    reg("Movement.GrabRig", { tick: grabRigTick, disable: enableRig });
    reg("Movement.SpazRig", { tick: spazRigTick, enable: enableSpazRig, disable: disableSpazRig });
    reg("Movement.EnableSpazRig", { enable: enableSpazRig });
    reg("Movement.DisableSpazRig", { disable: disableSpazRig });

    reg("λ:() => GTPlayer.Instance.maxJumpSpeed = float.MaxValue", { tick: () => (GTPlayer.field("maxJumpSpeed").value = 3.4028234663852886e38) });

    // --- Fun ---
    reg("Fun.FixHead", { disable: fixHead });
    reg("Fun.UpsideDownHead", { tick: () => setHeadOffset(getHeadOffset()[0], getHeadOffset()[1], 180) });
    reg("Fun.BrokenNeck", { tick: () => setHeadOffset(getHeadOffset()[0], getHeadOffset()[1], 90) });
    reg("Fun.BackwardsHead", { tick: () => setHeadOffset(getHeadOffset()[0], 180, getHeadOffset()[2]) });
    reg("Fun.SidewaysHead", { tick: () => setHeadOffset(getHeadOffset()[0], getHeadOffset()[1], 90) });
    reg('λ:() => Fun.SpinHead("x")', { tick: () => spinHead("x") });
    reg('λ:() => Fun.SpinHead("y")', { tick: () => spinHead("y") });
    reg('λ:() => Fun.SpinHead("z")', { tick: () => spinHead("z") });
    reg("Fun.HeadBang", { tick: headBangTick });
    reg("Fun.WaterSplashHands", { tick: waterSplashTick });
    reg("Fun.SpawnHoverboard", { click: spawnHoverboard });
    reg("Fun.MaxQuestScore", { tick: maxQuestScoreTick });
    reg("Fun.CopyIDGun", { tick: copyIdGunTick });
    reg("Fun.CopySelfID", { click: copySelfId });
    reg("λ:() => Fun.Boop()", { tick: () => boopTick(84) });
    reg("λ:() => Fun.Boop(248)", { tick: () => boopTick(248) });
    reg("λ:() => Fun.Boop(338)", { tick: () => boopTick(338) });
    reg("λ:() => GorillaTagger.Instance.tapCoolDown = 0f", {
        tick: () => (GorillaTagger.field("tapCoolDown").value = 0),
        disable: () => (GorillaTagger.field("tapCoolDown").value = 0.33)
    });
    reg("λ:() => GorillaTagger.Instance.tapCoolDown = 0.33f", { disable: () => (GorillaTagger.field("tapCoolDown").value = 0.33) });

    // --- Advantages ---
    // Tag Reach and No Tag Limit raise maxTagDistance; remember the old value to restore it.
    let savedMaxTagDistance: number | null = null;
    function rememberMaxTagDistance() {
        if (savedMaxTagDistance == null) {
            try {
                savedMaxTagDistance = GorillaTagger.field("maxTagDistance").value;
            } catch (e) {
                savedMaxTagDistance = 1.2;
            }
        }
    }
    function restoreMaxTagDistance() {
        const v = savedMaxTagDistance == null ? 1.2 : savedMaxTagDistance;
        savedMaxTagDistance = null;
        GorillaTagger.field("maxTagDistance").value = v;
    }
    reg("Advantages.TagGun", { tick: tagGunTick });
    reg("Advantages.TagAll", { tick: tagAllTick, disable: enableRig });
    reg("Advantages.TagReach", {
        tick: () => {
            rememberMaxTagDistance();
            GorillaTagger.field("maxTagDistance").value = 3.4028234663852886e38;
            GorillaTagger.field("tagRadiusOverride").value = TAG_REACH_DISTANCES[clampNumber(tagRange.reachIndex, 0, TAG_REACH_DISTANCES.length - 1)];
            // Time.frameCount (not the port's own frame counter): the game compares it with its own.
            GorillaTagger.field("tagRadiusOverrideFrame").value = Time.method("get_frameCount").invoke() + 16;
        },
        disable: restoreMaxTagDistance
    });
    reg("λ:() => GorillaTagger.Instance.maxTagDistance = 1.2f", { disable: restoreMaxTagDistance });

    // --- Safety ---
    reg("Safety.AntiModerator", { tick: antiModeratorTick });

    // --- Visuals ---
    reg("Visuals.CasualTracers", { tick: () => tracerTick(0), disable: disableTracers });
    reg("Visuals.NearestTracer", { tick: () => tracerTick(1), disable: disableTracers });
    reg("Visuals.CasualBoxESP", { tick: espTick, disable: disableEsp });
    reg("Visuals.DisableBoxESP", { disable: disableEsp });
    reg("Visuals.RemoveBlindfold", { tick: removeBlindfoldTick });
    reg("λ:() => BetterDayNightManager.instance.SetTimeOfDay(1)", { click: () => setTimeOfDay(1) });
    reg("λ:() => BetterDayNightManager.instance.SetTimeOfDay(3)", { click: () => setTimeOfDay(3) });
    reg("λ:() => BetterDayNightManager.instance.SetTimeOfDay(7)", { click: () => setTimeOfDay(7) });
    reg("λ:() => BetterDayNightManager.instance.SetTimeOfDay(0)", { click: () => setTimeOfDay(0) });
    reg("λ:() => Visuals.SetFullbrightStatus(true)", { enable: () => setFullbrightStatus(true), disable: () => setFullbrightStatus(false) });
    reg("λ:() => Visuals.SetFullbrightStatus(false)", { disable: () => setFullbrightStatus(false) });

    // --- Settings ---
    reg("Settings.RightHand", { enable: () => (rightHand = true) });
    reg("Settings.LeftHand", { disable: () => (rightHand = false) });
    reg("λ:() => bothHands = true", { enable: () => (bothHands = true) });
    reg("λ:() => bothHands = false", { disable: () => (bothHands = false) });
    reg("λ:() => smoothMenuPosition = true", { enable: () => (smoothMenuPosition = true) });
    reg("λ:() => smoothMenuPosition = false", { disable: () => (smoothMenuPosition = false) });
    reg("λ:() => smoothMenuRotation = true", { enable: () => (smoothMenuRotation = true) });
    reg("λ:() => smoothMenuRotation = false", { disable: () => (smoothMenuRotation = false) });
    reg("Settings.GlobalReturn", { click: () => { currentCategory = 0; currentPage = 0; } });

    reg("Settings.FreezePlayerInMenu", { tick: freezePlayerTick, enable: () => (closePosition = null) });

    // Text-keyed handlers (C# lambdas/inline code with no plain method name).
    reg("Disable Air", {
        enable: () => {
            getObject("Environment Objects/LocalObjects_Prefab/Forest/Environment/Forest_ForceVolumes/").method("SetActive").invoke(false);
            getObject("Environment Objects/LocalObjects_Prefab/ForestToHoverboard/TurnOnInForestAndHoverboard/ForestDome_CollisionOnly").method("SetActive").invoke(false);
        },
        disable: () => {
            getObject("Environment Objects/LocalObjects_Prefab/Forest/Environment/Forest_ForceVolumes/").method("SetActive").invoke(true);
            getObject("Environment Objects/LocalObjects_Prefab/ForestToHoverboard/TurnOnInForestAndHoverboard/ForestDome_CollisionOnly").method("SetActive").invoke(true);
        }
    });
    reg("FPS Boost", {
        enable: () => setTextureMipmapLimit(2147483647),
        disable: () => setTextureMipmapLimit(1)
    });
    reg("Unlock FPS", {
        tick: uncapFpsTick,
        disable: () => setTargetFrameRate(144)
    });
    for (const fps of [120, 90, 72, 60, 45, 30, 15]) {
        reg(`${fps} FPS`, { tick: () => capFpsTick(fps) });
    }

    // --- Credits (Credits category: opens the author links) ---
    reg(`λ:() => Process.Start("https://github.com/kingofnetflix")`, { click: () => openURL("https://github.com/kingofnetflix") });
    reg(`λ:() => Process.Start("https://github.com/iiDk-the-actual")`, { click: () => openURL("https://github.com/iiDk-the-actual") });
    reg(`λ:() => Process.Start("https://github.com/Twigcore")`, { click: () => openURL("https://github.com/Twigcore") });
    reg(`λ:() => Process.Start("https://github.com/Cha554")`, { click: () => openURL("https://github.com/Cha554") });
    reg(`λ:() => Process.Start("https://github.com/josephabyt")`, { click: () => openURL("https://github.com/josephabyt") });
    reg(`λ:() => Process.Start("https://github.com/DrPerkyLegit")`, { click: () => openURL("https://github.com/DrPerkyLegit") });
    reg(`λ:() => Process.Start("https://github.com/ShibaGT")`, { click: () => openURL("https://github.com/ShibaGT") });
    reg(`λ:() => Process.Start("https://github.com/TestofficialXD")`, { click: () => openURL("https://github.com/TestofficialXD") });
    reg(`λ:() => Process.Start("https://github.com/leetus")`, { click: () => openURL("https://github.com/leetus") });
    reg(`λ:() => Process.Start("https://github.com/The-Graze")`, { click: () => openURL("https://github.com/The-Graze") });
    reg(`λ:() => Process.Start("https://guns.lol/zvbexisking")`, { click: () => openURL("https://guns.lol/zvbexisking") });
    reg(`λ:() => Process.Start("https://github.com/Shiny003")`, { click: () => openURL("https://github.com/Shiny003") });
    reg(`λ:() => Process.Start("https://github.com/64will64")`, { click: () => openURL("https://github.com/64will64") });
    reg(`λ:() => Process.Start("https://github.com/KyleTheScientist")`, { click: () => openURL("https://github.com/KyleTheScientist") });
    reg(`λ:() => Process.Start("https://github.com/GorillerDev")`, { click: () => openURL("https://github.com/GorillerDev") });
    reg(`λ:() => Process.Start("https://github.com/charlottebutson-pixel")`, { click: () => openURL("https://github.com/charlottebutson-pixel") });
    reg(`λ:() => Process.Start("https://www.gnu.org/licenses/gpl-3.0.html")`, { click: () => openURL("https://www.gnu.org/licenses/gpl-3.0.html") });

    // --- Presets (Menu Presets category) ---
    reg("Presets.LegitimatePreset", { click: () => applyPreset(PRESET_LISTS.legitimate, "Legitimate") });
    reg("Presets.GhostPreset", { click: () => applyPreset(PRESET_LISTS.ghost, "Ghost") });
    reg("Presets.PerformancePreset", { click: () => applyPreset(PRESET_LISTS.performance, "Performance") });
    reg("Presets.SafetyPreset", { click: () => applyPreset(PRESET_LISTS.safety, "Safety") });
    reg("Presets.SimplePreset", { click: () => applyPreset(PRESET_LISTS.simple, "Simple") });
    for (let i = 1; i <= 10; i++) {
        reg(`λ:() => Presets.SaveCustomPreset(${i})`, { click: () => saveCustomPreset(i) });
        reg(`λ:() => Presets.LoadCustomPreset(${i})`, { click: () => loadCustomPreset(i) });
    }

    // --- Menu Settings category: text styles, hidden menu parts, menu shape ---
    reg("λ:() => strikethroughText = true", flagKey(() => { strikethroughText = true; styleDirty = true; }));
    reg("λ:() => strikethroughText = false", flagKey(() => { strikethroughText = false; styleDirty = true; }));
    reg("λ:() => underlineText = true", flagKey(() => { underlineText = true; styleDirty = true; }));
    reg("λ:() => underlineText = false", flagKey(() => { underlineText = false; styleDirty = true; }));
    reg("λ:() => smallCapsText = true", flagKey(() => (smallCapsText = true)));
    reg("λ:() => smallCapsText = false", flagKey(() => (smallCapsText = false)));
    reg("λ:() => redactText = true", flagKey(() => (redactText = true)));
    reg("λ:() => redactText = false", flagKey(() => (redactText = false)));
    reg("λ:() => lowercaseMode = true", flagKey(() => (lowercaseMode = true)));
    reg("λ:() => lowercaseMode = false", flagKey(() => (lowercaseMode = false)));
    reg("λ:() => uppercaseMode = true", flagKey(() => (uppercaseMode = true)));
    reg("λ:() => uppercaseMode = false", flagKey(() => (uppercaseMode = false)));
    reg("λ:() => doButtonsVibrate = false", flagKey(() => (doButtonsVibrate = false)));
    reg("λ:() => doButtonsVibrate = true", flagKey(() => (doButtonsVibrate = true)));
    reg("λ:() => disableNotifications = true", flagKey(() => (disableNotificationsFlag = true)));
    reg("λ:() => disableNotifications = false", flagKey(() => (disableNotificationsFlag = false)));
    reg("λ:() => disableDisconnectButton = true", flagKey(() => { disableDisconnectButton = true; applyHelperVisibility(); }));
    reg("λ:() => disableDisconnectButton = false", flagKey(() => { disableDisconnectButton = false; applyHelperVisibility(); }));
    reg("λ:() => disableReturnButton = true", flagKey(() => { disableReturnButton = true; applyHelperVisibility(); }));
    reg("λ:() => disableReturnButton = false", flagKey(() => { disableReturnButton = false; applyHelperVisibility(); }));
    reg("Settings.DisablePageButtons", flagKey(() => { disablePageButtons = true; applyHelperVisibility(); }));
    reg("λ:() => disablePageButtons = false", flagKey(() => { disablePageButtons = false; applyHelperVisibility(); }));
    reg("λ:() => noPageNumber = true", flagKey(() => (noPageNumber = true)));
    reg("λ:() => noPageNumber = false", flagKey(() => (noPageNumber = false)));
    reg("λ:() => hidePointer = true", flagKey(() => { hidePointer = true; applyPointerFlag(); }));
    reg("λ:() => hidePointer = false", flagKey(() => { hidePointer = false; applyPointerFlag(); }));
    reg("λ:() => { buttonOffset = pageButtonType == 2 ? 1 : -1; hidetitle = true; }", flagKey(() => (hideTitle = true)));
    reg("λ:() => { buttonOffset = pageButtonType == 2 ? 2 : 0; hidetitle = false; }", flagKey(() => (hideTitle = false)));
    reg("λ:() => oneHand = true", flagKey(() => (oneHandMenu = true)));
    reg("λ:() => oneHand = false", flagKey(() => (oneHandMenu = false)));
    reg("Settings.PhysicalMenuOn", flagKey(() => (physicalMenu = true)));
    reg("Settings.PhysicalMenuOff", flagKey(() => (physicalMenu = false)));
    reg("λ:() => thinMenu = true", flagKey(() => { thinMenu = true; scaleCacheX = -1; }));
    reg("λ:() => thinMenu = false", flagKey(() => { thinMenu = false; scaleCacheX = -1; }));
    reg("λ:() => longmenu = true", flagKey(() => { longMenu = true; scaleCacheZ = -1; }));
    reg("λ:() => longmenu = false", flagKey(() => { longMenu = false; scaleCacheZ = -1; }));
    reg("λ:() => flipMenu = true", flagKey(() => (flipMenu = true)));
    reg("λ:() => flipMenu = false", flagKey(() => (flipMenu = false)));

    // --- Extra movement mods ---
    reg("Movement.LeftAndRight", { tick: leftAndRightTick });
    reg("Movement.ForwardsAndBackwards", { tick: forwardsAndBackwardsTick });
    reg("Movement.FeatherFalling", { tick: featherFallingTick });
    reg("Movement.ReverseVelocity", { tick: reverseVelocityTick });
    reg("λ:() => { GTPlayer.Instance.leftHand.maxArmLength = float.MaxValue; GTPlayer.Instance.rightHand.maxArmLength = float.MaxValue; }", {
        enable: () => setArmMaxLength(3.4028234663852886e38)
    });
    reg("λ:() => { GTPlayer.Instance.leftHand.maxArmLength = 1; GTPlayer.Instance.rightHand.maxArmLength = 1; }", {
        disable: () => setArmMaxLength(1)
    });
    reg("λ:() => GorillaTagger.Instance.maxTagDistance = float.MaxValue", {
        tick: () => {
            rememberMaxTagDistance();
            GorillaTagger.field("maxTagDistance").value = 3.4028234663852886e38;
        },
        disable: restoreMaxTagDistance
    });
    reg("Grip Noclip", {
        tick: noclipToggleTick,
        enable: () => (gripNoclipEnabled = true),
        disable: () => {
            gripNoclipEnabled = false;
            if (!constantNoclipEnabled) restoreClipColliders();
        }
    });
    reg("Constant Noclip", {
        tick: noclipToggleTick,
        enable: () => (constantNoclipEnabled = true),
        disable: () => {
            constantNoclipEnabled = false;
            if (!gripNoclipEnabled) restoreClipColliders();
        }
    });

    // --- Room mods (reconnect to the last room) ---
    reg("Important.Reconnect", {
        click: () => {
            if (lastRoomCode !== "") queueRoomJoin(lastRoomCode);
            else sendNotification("<color=grey>[</color><color=red>ERROR</color><color=grey>]</color> No last room yet.", false, 4);
        }
    });
    reg("Important.CancelReconnect", {
        click: () => {
            cancelQueue();
            sendNotification("<color=grey>[</color><color=red>CANCEL</color><color=grey>]</color> Reconnect cancelled.", false, 4);
        }
    });

    // --- Fun Mods: water splash family ---
    reg("Fun.WaterSplashWalk", { tick: waterSplashWalkTick });
    reg("Fun.WaterSplashAura", { tick: waterSplashAuraTick });
    reg("Fun.OrbitWaterSplash", { tick: orbitWaterSplashTick });
    reg("Fun.WaterSplashGun", { tick: waterSplashGunTick });
    reg("Fun.GiveWaterSplashHandsGun", { tick: waterSplashHandsGunTick });

    reg("Change Notification Time", {
        cycle: (dir) => {
            notificationTime = clampNumber(notificationTime + dir, 1, 10);
        },
        text: () => `${notificationTime}s`
    });

    // Connectivity / important one-shots
    reg("Important.JoinDiscord", {
        click: () => {
            try {
                Application.method("OpenURL").invoke(Il2Cpp.string("https://discord.gg/seralyth"));
            } catch (e) {
                sendNotification("Discord: discord.gg/seralyth", true, 8);
            }
        }
    });
    reg("λ:() => Important.ConnectToRegion(\"us\")", { click: () => connectRegion("us") });
    reg("λ:() => Important.ConnectToRegion(\"usw\")", { click: () => connectRegion("usw") });
    reg("λ:() => Important.ConnectToRegion(\"eu\")", { click: () => connectRegion("eu") });
    reg("NotificationManager.ClearAllNotifications", { click: () => sendNotification("", true, 0.01) });
    reg("λ:() => NetworkSystem.Instance.ReturnToSinglePlayer()", {
        click: () => {
            NetworkSystem.method("ReturnToSinglePlayer").invoke();
            if (buttonNotifications) sendNotification("<color=grey>[</color><color=green>DISCONNECT</color><color=grey>]</color> Left the room.", false);
        }
    });

    // Room queue, queue switching and target game modes (Important.cs / Buttons.cs lambdas)
    reg("λ:() => GorillaComputer.instance.CompQueueUnlockButtonPress()", { click: () => GorillaComputer.method("CompQueueUnlockButtonPress").invoke() });
    reg('λ:() => GorillaComputer.instance.currentQueue = "DEFAULT"', { click: () => setComputerString("currentQueue", "DEFAULT") });
    reg('λ:() => GorillaComputer.instance.currentQueue = "MINIGAMES"', { click: () => setComputerString("currentQueue", "MINIGAMES") });
    reg('λ:() => GorillaComputer.instance.currentQueue = "COMPETITIVE"', { click: () => setComputerString("currentQueue", "COMPETITIVE") });
    for (const mode of ["Casual", "Infection", "HuntDown", "Paintbrawl", "Ambush", "FreezeTag", "Ghost", "Custom", "Guardian", "PropHunt", "SuperInfect", "None"]) {
        reg(`λ:() => GorillaComputer.instance.SetGameModeWithoutButton("${mode}")`, { click: () => setTargetGameMode(mode) });
    }
    reg('λ:() => Prompt("Are you sure you want to exit Gorilla Tag?", () => { Preferences.Save(); Application.Quit(); })', {
        click: () => {
            if (confirmTwice("exit", 6)) {
                Application.method("Quit").invoke();
                return;
            }
            sendNotification("<color=grey>[</color><color=red>WARNING</color><color=grey>]</color> Click Exit Gorilla Tag again to quit.", false, 6);
        }
    });
    reg('λ:() => Prompt("Are you sure you want to restart Gorilla Tag?", Important.RestartGame)', {
        click: () => {
            if (confirmTwice("restart", 6)) {
                sendNotification("<color=grey>[</color><color=green>RESTART</color><color=grey>]</color> Reopen Gorilla Tag with the launcher to start it again.", false, 8);
                Application.method("Quit").invoke();
                return;
            }
            sendNotification("<color=grey>[</color><color=red>WARNING</color><color=grey>]</color> Click Restart Gorilla Tag again to restart.", false, 6);
        }
    });
    reg("λ:() => PhotonNetworkController.Instance.AttemptToJoinSpecificRoom(lastRoom, JoinType.Solo)", {
        click: () => {
            if (lastRoomCode !== "") queueRoomJoin(lastRoomCode);
            else sendNotification("<color=grey>[</color><color=red>ERROR</color><color=grey>]</color> No last room yet.", false, 4);
        }
    });
    reg('λ:() => PhotonNetworkController.Instance.AttemptToJoinSpecificRoom($"<$SERALYTH_{PluginInfo.Version}>", JoinType.Solo)', {
        click: () => queueRoomJoin("<SERALYTH_5.0.1>")
    });
    for (const room of ["RUN", "HIDE", "DAISY", "DAISY01", "DAISY09", "JV3U", "J3VU", "PBBV", "BOT", "LUCIO", "VEN1", "SREN16", "SREN17", "SREN18", "HELP", "STATUE", "ECHO", "MOD", "MODS", "HACK", "HACKER", "LEMUR", "JMANCURLY", "JMAN", "ELLIOT", "TYLERVR", "JUANGTAG", "GHOST", "GULLIBLE", "GAY", "FURRY", "FORSAKEN"]) {
        reg(`λ:() => Important.QueueRoom("${room}")`, { click: () => queueRoomJoin(room) });
    }

    // --- Incremental settings (Seralyth ButtonHelper CycleSetting / ValueSetting equivalents) ---
    reg("Change Menu Theme", {
        cycle: (dir) => {
            applyTheme(wrapIndex(themeIndex + dir, THEMES.length));
            reloadMenu();
        },
        text: () => THEMES[themeIndex].name
    });
    reg("Change Menu Scale", {
        cycle: (dir) => {
            // Seralyth: CreateNumeric("Change Menu Scale", 2, 30, 10, ApplyMenuScale, v => (v / 10f).ToString())
            menuScaleIndex = clampNumber(menuScaleIndex + dir, 2, 30);
            menuscale = menuScaleIndex / 10;
            reloadMenu();
        },
        text: () => String(menuScaleIndex / 10)
    });
    reg("Change Page Size", {
        cycle: (dir) => {
            pageSize = clampNumber(pageSize + dir, 4, 16);
            currentPage = clampNumber(currentPage, 0, lastPageIndex());
            reloadMenu();
        },
        text: () => String(pageSize)
    });
    reg("Change Menu Button", {
        cycle: (dir) => {
            // Joystick click (index 4) has no binding in this runtime, so cycle over the four working buttons.
            menuButtonIndex = clampNumber(menuButtonIndex, 0, 3);
            menuButtonIndex = wrapIndex(menuButtonIndex + dir, 4);
        },
        text: () => MENU_BUTTON_NAMES[clampNumber(menuButtonIndex, 0, 3)]
    });
    reg("Change Button Sound", {
        cycle: (dir) => {
            const idx = wrapIndex(BUTTON_SOUND_NAMES.indexOf(buttonSoundName) + dir, BUTTON_SOUND_NAMES.length);
            buttonSoundName = BUTTON_SOUND_NAMES[idx];
            buttonSoundId = BUTTON_SOUND_IDS[buttonSoundName] ?? 67;
        },
        text: () => buttonSoundName
    });
    reg("Change Fly Speed", {
        cycle: (dir) => {
            flySpeedIndex = wrapIndex(flySpeedIndex + dir, FLY_SPEED_NAMES.length);
            flySpeed = FLY_SPEED_VALUES[flySpeedIndex];
        },
        text: () => FLY_SPEED_NAMES[flySpeedIndex]
    });
    reg("Change Arm Length", {
        cycle: (dir) => {
            armLengthIndex = wrapIndex(armLengthIndex + dir, ARM_LENGTH_NAMES.length);
            armlength = ARM_LENGTH_VALUES[armLengthIndex];
        },
        text: () => ARM_LENGTH_NAMES[armLengthIndex]
    });
    reg("Change Platform Type", {
        cycle: (dir) => {
            platformMode = wrapIndex(platformMode + dir, PLATFORM_TYPE_NAMES.length);
        },
        text: () => PLATFORM_TYPE_NAMES[platformMode]
    });
    reg("Change Platform Shape", {
        cycle: (dir) => {
            platformShapeIndex = wrapIndex(platformShapeIndex + dir, PLATFORM_SHAPE_NAMES.length);
            platformShape = clampNumber(platformShapeIndex, 0, PLATFORM_SCALES.length - 1);
        },
        text: () => PLATFORM_SHAPE_NAMES[platformShapeIndex]
    });
    reg("Change Speed Boost Amount", {
        cycle: (dir) => {
            speedBoostIndex = wrapIndex(speedBoostIndex + dir, SPEED_BOOST_NAMES.length);
            jspeed = SPEED_BOOST_AMOUNTS[speedBoostIndex];
            jmulti = SPEED_BOOST_MULTIPLIERS[speedBoostIndex];
        },
        text: () => SPEED_BOOST_NAMES[speedBoostIndex]
    });
    reg("Change Wall Walk Strength", {
        cycle: (dir) => {
            wallWalkIndex = wrapIndex(wallWalkIndex + dir, WALL_WALK_NAMES.length);
            wallWalkStrength = WALL_WALK_AMOUNTS[wallWalkIndex];
        },
        text: () => WALL_WALK_NAMES[wallWalkIndex]
    });
    reg("Change Head Spin Speed", {
        cycle: (dir) => {
            headSpinIndex = wrapIndex(headSpinIndex + dir, HEAD_SPIN_SPEED_NAMES.length);
            headSpinSpeed = HEAD_SPIN_SPEED_AMOUNTS[headSpinIndex];
        },
        text: () => HEAD_SPIN_SPEED_NAMES[headSpinIndex]
    });

    // -----------------------------------------------------------------------
        // -----------------------------------------------------------------------
    // Extension modules (ext/*.ts)
    // Each ext module owns one area of the catalog and registers its handlers through extApi.
    // -----------------------------------------------------------------------
    const menuStyle = { scaleX: 1, scaleY: 1, scaleZ: 1, bgAlpha: 1, bgColor: null as number[] | null };
    const extApi: any = {
        reg, flagKey, sendNotification, reloadMenu, setText, openCategory, ilStr, logError, classOrNull,
        rgba255, applyTheme,
        images,
        classIn: (assembly: string, name: string) => images[assembly].class(name),
        Il2Cpp, cm, generic, getComponent, getComponentInParent, addComponent, getObject, getTransform,
        fieldOf: (obj: any, name: string) => obj.field(name),
        GorillaTagger, LocalRig, GTPlayer, GorillaParent, NetworkSystem, GorillaComputer, rigidbody,
        leftHandTransform, rightHandTransform, headCollider, bodyCollider,
        VRRig, GorillaTaggerClass, GTPlayerClass, NetworkSystemClass, PhotonNetwork,
        GameObject, Object, SystemObject, Vector3, Quaternion, Time, Resources, Material, Shader, Renderer,
        LineRenderer, PlayerPrefs, Application, QualitySettings, MeshCollider, BoxCollider, SphereCollider,
        Collider, Rigidbody, Physics, Canvas, Text, TextMeshPro, UberShader, TextShader,
        zeroVector, oneVector, upVector, downVector, identityQuaternion,
        BASE_MENU_SCALE, TEXT_SCALE_BASE, MAX_PAGE_SIZE,
        Destroy, DestroyDelayed, createObject,
        vAdd, vSub, vMul, vDiv, vDist, vNorm, vLerp, vEq, qMul, qEuler,
        getPos, getRot, getFwd, getVel, setVel, world2Player, teleportPlayer, sendAllOutgoing, serialize,
        getVrRigs, rigCount, rigAt, randomRig, playerIsLocal, updateClipColliders,
        renderGun, cleanupGun, playHandTap, betaWaterSplash, spawnHoverboard,
        tagRig, startSelfTag, addInfected, removeInfected, isMasterClient: isHost, inRoomNow, localIsTagged,
        infectedNetPlayers, tagRange,
        getTagAuraDistance: () => TAG_AURA_DISTANCES[clampNumber(tagRange.auraIndex, 0, TAG_AURA_DISTANCES.length - 1)],
        getTagReachDistance: () => TAG_REACH_DISTANCES[clampNumber(tagRange.reachIndex, 0, TAG_REACH_DISTANCES.length - 1)],
        setTimeOfDay, setFullbrightStatus, setHandEnabled, setSwimSpeed, removeBlindfoldTick,
        setArmMaxLength, setTargetFrameRate, setVSyncCount, setTextureMipmapLimit, openURL, connectRegion,
        queueRoomJoin, cancelQueue, setComputerString, setTargetGameMode,
        freezePlayerTick, disablePlatforms, disableFrozone, disableTracers, disableEsp, clearRewind,
        disableCheckpoint, disableSizeChanger, disableSteamLongArms, disableSpazRig,
        getTime: () => time,
        getDeltaTime: () => deltaTime,
        getFrame: () => frameCount,
        isMenuOpen: () => menuOpen,
        inputs: () => ({ leftPrimary, leftSecondary, rightPrimary, rightSecondary, leftGrab, rightGrab, leftTrigger, rightTrigger }),
        getFlySpeed: () => flySpeed,
        getArmLength: () => armlength,
        getMenuScale: () => menuscale,
        getPageSize: () => pageSize,
        getNotificationTime: () => notificationTime,
        isRightHand: () => rightHand,
        isBothHands: () => bothHands,
        isLeftHand: () => leftHand,
        getMenuButtonName: () => MENU_BUTTON_NAMES[menuButtonIndex],
        getCurrentCategoryName: () => CATEGORY_NAMES[currentCategory],
        getCurrentPage: () => currentPage,
        getLastRoomCode: () => lastRoomCode,
        notificationsOn: () => buttonNotifications,
        getPlayerScale,
        menuStyle,
        menuCtl,
        gunInputs: () => ({
            hold: (menuCtl.swapGunHand ? leftGrab : rightGrab) || !!menuCtl.griplessGuns,
            shoot: (menuCtl.swapGunHand ? leftTrigger : rightTrigger) || !!menuCtl.triggerlessGuns
        }),
        gunDirectionFrom: (t: any) => {
            const mode = clampNumber(menuCtl.gunDirection, 0, 4);
            if (mode === 2) return vMul(cm(t, "get_up", 0).invoke(), -1);
            if (mode === 4) return getFwd(getTransform(headCollider));
            return getFwd(t);
        },
        betaDropBoard: (p: any, r: any, v: any, av: any, c: any) => {
            try {
                FreeHoverboardManager.method("SendDropBoardRPC").invoke(p, r, v, av, c);
                sendAllOutgoing();
            } catch (e) {
                logError("betaDropBoard", e);
            }
        },
        setAnnoyingOff: () => {
            if (boardMaterial != null) {
                try {
                    cm(boardMaterial, "set_color", 1).invoke(menuBackgroundColor);
                } catch (e) {
                    /* board material is cosmetic */
                }
            }
        },
        refreshMenuColors: () => {
            themeDirty = true;
            menuDirty = true;
        },
        refreshMenuScale: () => {
            scaleCacheX = -1;
            scaleCacheY = -1;
            scaleCacheZ = -1;
            menuDirty = true;
        },
        refreshMenu: () => {
            menuDirty = true;
            themeDirty = true;
            styleDirty = true;
        },
        getMenu: () => menu,
        getThemeIndex: () => themeIndex,
        isDeliberateLeave: () => time < deliberateLeaveUntil,
        getMenuTransform: () => menuTransform,
        getMenuBgMat: () => menuBgMat,
        getMenuBgTransform: () => menuBgTransform,
        getTitleText: () => titleText,
        getNotifText: () => notifText,
        getLabelTexts: () => labelTexts,
        getSlotTexts: () => slotTexts,
        getSlotButtons: () => slotButtons,
        getHelperButtons: () => helperButtons,
        getCanvasGo: () => canvasGo
    };
    installMenuSettings(extApi);
    installVisuals(extApi);
    installMovement(extApi);
    installSettingsMisc(extApi);
    installFunA(extApi);
    installFunB(extApi);
    installProjectiles(extApi);
    installSafetyImportant(extApi);
    installSoundVoice(extApi);
    installMasterAdmin(extApi);
    installOverpoweredDetected(extApi);
    installExperimentalMisc(extApi);
    installVisuals2(extApi);
    installMovement2(extApi);
    installFunC(extApi);
    installSafety2(extApi);
    installSettings2(extApi);
    installMenu2(extApi);
    installMenu3(extApi);
    installPort3(extApi);
    installVisuals3(extApi);
    installSettings3(extApi);
    installSafety3(extApi);

// Resolve the registry onto every generated button
    // -----------------------------------------------------------------------
    const RESOLVED = new Map<string, ResolvedMod>();
    let portedCount = 0;

    function resolveAll() {
        for (const cat of cats) {
            for (const b of cat) {
                const r: ResolvedMod = {};
                let direct: ModDef | undefined;
                if (b.k && !b.k.startsWith("cat:") && !b.k.startsWith("λ:")) direct = MODS.get(b.k);
                if (direct == null && b.k) direct = MODS.get(b.k);
                if (direct == null) direct = MODS.get(b.t);
                if (direct) {
                    r.tick = direct.tick;
                    r.onEnable = direct.enable;
                    r.onDisable = direct.disable;
                    r.click = direct.click;
                    r.cycle = direct.cycle;
                    r.text = direct.text;
                }
                if (b.on) {
                    const d = MODS.get(b.on);
                    if (d && d.enable) r.onEnable = d.enable;
                }
                if (b.off) {
                    const d = MODS.get(b.off);
                    if (d && d.disable) r.onDisable = d.disable;
                }
                RESOLVED.set(b.t, r);
                if (isPorted(b)) portedCount++;
            }
        }
        // Quest default: one tap of the menu button opens the menu and the next tap closes it.
        // Menu Toggle Button starts on so the catalog row shows the real state; turn it off to hold.
        const menuToggleBtn = byText.get("Menu Toggle Button");
        if (menuToggleBtn) menuToggleBtn.enabled = true;
        refreshEnabledButtons();
        // The catalog is ported-only (scripts/prune-buttons.mjs): every button must have a handler.
        if (portedCount !== SERALYTH_BUTTON_COUNT) {
            console.error(`[Seralyth] catalog check: ${SERALYTH_BUTTON_COUNT - portedCount} of ${SERALYTH_BUTTON_COUNT} buttons have no handler`);
        }
    }

    // The tick loop walks only the buttons that are on, not all catalog entries.
    function refreshEnabledButtons() {
        enabledButtons = [];
        for (const cat of cats) for (const b of cat) if (b.enabled) enabledButtons.push(b);
    }

    // Disorganize Menu: moves every button of every category into Main (Seralyth: cannot be undone).
    function disorganizeMenu(): void {
        if (menuCtl.disorganized) return;
        menuCtl.disorganized = true;
        const main = cats[0];
        for (let c = 1; c < cats.length; c++) {
            const list = cats[c];
            for (const b of list) main.push(b);
            cats[c] = [];
        }
        currentCategory = 0;
        currentPage = 0;
        sendNotification("<color=grey>[</color><color=green>SUCCESS</color><color=grey>]</color> The menu has been disorganized. This cannot be undone.", true, 5);
        reloadMenu();
    }

    // Panic: disables every enabled mod at once.
    function panicMenu(): void {
        const list: SBtn[] = [];
        for (const cat of cats) for (const b of cat) if (b.enabled) list.push(b);
        for (const b of list) {
            const r = RESOLVED.get(b.t);
            b.enabled = false;
            try {
                if (r && r.onDisable) r.onDisable();
            } catch (e) {
                logError("panic " + b.t, e);
            }
        }
        refreshEnabledButtons();
        sendNotification(`<color=grey>[</color><color=red>PANIC</color><color=grey>]</color> Disabled ${list.length} mods.`, true, 5);
        reloadMenu();
    }

    // Unload Menu: disables every mod, closes the menu, and keeps it closed until the agent is loaded again.
    function unloadMenuNow(): void {
        const list: SBtn[] = [];
        for (const cat of cats) for (const b of cat) if (b.enabled) list.push(b);
        for (const b of list) {
            const r = RESOLVED.get(b.t);
            b.enabled = false;
            try {
                if (r && r.onDisable) r.onDisable();
            } catch (e) {
                logError("unload " + b.t, e);
            }
        }
        refreshEnabledButtons();
        menuCtl.unloaded = true;
        menuCtl.annoyingMode = false;
        menuOpen = false;
        if (menu != null) menu.method("SetActive").invoke(false);
        if (boardMaterial != null) {
            try {
                cm(boardMaterial, "set_color", 1).invoke(menuBackgroundColor);
            } catch (e) {
                /* board material is cosmetic */
            }
        }
    }

    function isCategoryButton(b: SBtn): boolean {
        return !!b.k && b.k.startsWith("cat:");
    }
    // The catalog only holds ported buttons: a category link or a registered handler counts as ported.
    function isPorted(b: SBtn): boolean {
        if (isCategoryButton(b)) return true;
        const r = RESOLVED.get(b.t);
        return !!(r && (r.tick || r.onEnable || r.click || r.cycle || r.text));
    }

    function displayText(b: SBtn): string {
        let s = b.o ?? b.t;
        const r = RESOLVED.get(b.t);
        if (r && r.text) {
            const value = r.text();
            if (value) s = `${s} <color=grey>[</color><color=green>${value}</color><color=grey>]</color>`;
        }
        if (favorites.indexOf(b.t) >= 0) s = `<color=#ffd700>*</color> ${s}`;
        // Seralyth Checkbox Buttons: togglable buttons get a [ ] / [x] prefix.
        if (menuCtl.checkboxButtons && !b.lab && !isCategoryButton(b) && b.tg !== 0) s = (b.enabled ? "[x] " : "[ ] ") + s;
        return s;
    }

    // -----------------------------------------------------------------------
    // Button activation
    // -----------------------------------------------------------------------
    function handleButton(b: SBtn, favoriteModifier: boolean) {
        if (b.lab) return;
        if (isCategoryButton(b)) {
            openCategory(b.k!.substring(4));
            reloadMenu();
            return;
        }
        if (favoriteModifier && menuCtl.allowFavoriting) {
            toggleFavorite(b);
            reloadMenu();
            return;
        }

        const r = RESOLVED.get(b.t) ?? {};
        const tooltip = b.p ?? "This button doesn't have a tooltip/tutorial.";
        const name = stripTags(b.o ?? b.t);

        // ButtonHelper settings (cycle / numeric) live in Settings categories.
        if (b.inc && menuCtl.incrementalButtonsDisabled) {
            sendNotification(`<color=grey>[</color><color=yellow>DISABLED</color><color=grey>]</color> Incremental buttons are disabled (${name}).`, true, 4);
            return;
        }
        if (b.inc) {
            if (r.cycle) {
                try {
                    // Incremental Boost: each click changes the setting by 5 steps instead of 1 (both directions).
                    const boostStep = menuCtl.incrementalBoost ? 5 : 1;
                    r.cycle(pointerTrigger() ? -boostStep : boostStep);
                } catch (e) {
                    logError(b.t, e);
                }
                if (buttonNotifications) sendNotification(`<color=grey>[</color><color=green>SETTING</color><color=grey>]</color> ${displayText(b)}`, false);
                reloadMenu();
            }
            return;
        }

        if (b.tg === 0) {
            if (r.click) {
                const prevReset = notificationResetTime;
                try {
                    r.click();
                } catch (e) {
                    logError(b.t, e);
                }
                // Keep a warning / progress message that the click handler set itself.
                if (buttonNotifications && notificationResetTime === prevReset)
                    sendNotification(`<color=grey>[</color><color=green>ENABLE</color><color=grey>]</color> ${tooltip}`, false);
            }
            reloadMenu();
            return;
        }

        // Togglable button.
        b.enabled = !b.enabled;
        refreshEnabledButtons();
        if (b.enabled) {
            try {
                if (r.onEnable) r.onEnable();
                if (r.click && !r.tick) r.click();
            } catch (e) {
                logError(b.t, e);
            }
            if (buttonNotifications) sendNotification(`<color=grey>[</color><color=green>ENABLE</color><color=grey>]</color> ${tooltip}`, false);
        } else {
            try {
                if (r.onDisable) r.onDisable();
            } catch (e) {
                logError(b.t, e);
            }
            if (buttonNotifications) sendNotification(`<color=grey>[</color><color=red>DISABLE</color><color=grey>]</color> ${tooltip}`, false);
        }
        reloadMenu();
    }

    function runEnabledMods() {
        const list = enabledButtons;
        for (let i = 0; i < list.length; i++) {
            const b = list[i];
            const r = RESOLVED.get(b.t);
            if (r && r.tick) {
                try {
                    r.tick();
                } catch (e) {
                    logError(b.t, e);
                }
            }
        }
    }

    const ButtonActivation = GorillaReportButton.method("OnTriggerEnter");
    ButtonActivation.implementation = function (collider: any) {
        const rawName = this.method("get_name").invoke().toString();
        if (rawName.length > 1 && rawName[1] == "@") {
            if (referenceCollider != null && collider.handle.equals(referenceCollider.handle)) {
                const goName = rawName.substring(2, rawName.length - 1);
                const clickTime = Time.method("get_time").invoke();
                if (clickTime > buttonClickDelay) {
                    buttonClickDelay = clickTime + 0.2;
                    const isPageBtn = goName === "PreviousPage" || goName === "NextPage";
                    if (isPageBtn && menuCtl.exclusivePageSounds) {
                        // Exclusive Page Sounds: page turns use their own tap sound instead of the button sound.
                        const pv = clampNumber(menuCtl.buttonClickVolume, 0, 10) / 10;
                        if (pv > 0) LocalRig.method("PlayHandTapLocal").invoke(66, false, pv);
                        if (doButtonsVibrate) GorillaTagger.method("StartVibration").invoke(rightHand, 0.5, 0.075);
                    } else {
                        playButtonSound();
                    }
                    // Particle Spawn Effect: a small burst of dots at the pointer on every button press.
                    if (menuCtl.particleSpawnEffect) spawnClickParticle();
                    if (goName === "SeralythHiddenDisconnect") {
                        deliberateLeaveUntil = time + 20;
                        NetworkSystem.method("ReturnToSinglePlayer").invoke();
                        if (buttonNotifications) sendNotification("<color=grey>[</color><color=green>DISCONNECT</color><color=grey>]</color> Left the room.", false);
                    } else if (goName === "PreviousPage") {
                        const last = lastPageIndex();
                        currentPage--;
                        if (currentPage < 0) currentPage = last;
                        reloadMenu();
                    } else if (goName === "NextPage") {
                        currentPage++;
                        currentPage %= lastPageIndex() + 1;
                        reloadMenu();
                    } else if (goName === "GlobalReturn") {
                        currentCategory = 0;
                        currentPage = 0;
                        currentNotification = "";
                        reloadMenu();
                    } else {
                        const button = byText.get(goName);
                        if (button) handleButton(button, pointerGrip());
                    }
                }
            }
            return;
        }
        return this.method("OnTriggerEnter").invoke(collider);
    };

    // -----------------------------------------------------------------------
    // Tree room board (Seralyth name + catalog info on the MOTD board)
    // -----------------------------------------------------------------------
    // The agent can load before the tree room scene is ready. In that case GameObject.Find returns
    // a null object, so the setup runs from the main loop until the TreeRoom object exists.
    let boardDone = false;
    let boardRetryAt = 0;
    function setupBoard() {
        if (boardDone || time < boardRetryAt) return;
        try {
            const treeRoomGo = getObject("Environment Objects/LocalObjects_Prefab/TreeRoom");
            if (treeRoomGo == null || treeRoomGo.handle == null || treeRoomGo.handle.isNull()) {
                boardRetryAt = time + 0.25;
                return;
            }
            let boardIndex = 0;
            const treeRoom = getTransform(treeRoomGo);
            const childCount = treeRoom.method("get_childCount").invoke();
            for (let i = 0; i < childCount; i++) {
                const child = treeRoom.method("GetChild").invoke(i);
                const gameObject = child.method("get_gameObject").invoke();
                if (gameObject.method("get_name").invoke().toString().includes("UnityTempFile")) {
                    boardIndex++;
                    if (boardIndex == 6) {
                        boardMaterial = Material.new();
                        Material.method("CreateWithShader").invoke(boardMaterial, UberShader);
                        getComponent(gameObject, Renderer).method("set_material").invoke(boardMaterial);
                        boardMaterial.method("set_color").invoke(bgColor);
                        break;
                    }
                }
            }

            const motdTitle = getComponent(getObject("Environment Objects/LocalObjects_Prefab/TreeRoom/motdHeadingText"), TextMeshPro);
            motdTitle.method("set_text").invoke(Il2Cpp.string(`Thanks for using Seralyth Menu ${SERALYTH_VERSION}!`));
            const motdText = getComponent(getObject("Environment Objects/LocalObjects_Prefab/TreeRoom/motdBodyText"), TextMeshPro);
            motdText.method("set_fontSize").invoke(100);
            motdText.method("set_text").invoke(
                Il2Cpp.string(
                    `You are currently using Seralyth Menu ${SERALYTH_VERSION} on Quest (on-device root port, build ${MENU_BUILD}). ` +
                        `This menu builds the full Seralyth button catalog on device: <b>${SERALYTH_BUTTON_COUNT}</b> buttons in ${CATEGORY_NAMES.length} categories. ` +
                        `Press <b>${MENU_BUTTON_NAMES[menuButtonIndex]}</b> on your non-pointer hand to open the menu. ` +
                        `Favorite mods with right grip (pointer hand) while touching a button.`
                )
            );
            boardDone = true;
        } catch (e) {
            logError("board", e);
            boardDone = true;
        }
    }

    // -----------------------------------------------------------------------
    // Menu Settings extras (ext/settings3.ts): menu FX, preference save/load, particles
    // -----------------------------------------------------------------------
    function spawnClickParticle(): void {
        try {
            if (reference == null) return;
            const p = getPos(getTransform(reference));
            for (let i = 0; i < 6; i++) {
                const off = [(Math.random() - 0.5) * 0.12, (Math.random() - 0.5) * 0.12, (Math.random() - 0.5) * 0.12];
                const dot = createObject(vAdd(p, off), identityQuaternion, [0.012, 0.012, 0.012], 0, [buttonColor[0], buttonColor[1], buttonColor[2], 1]);
                const c = getComponent(dot, Collider);
                if (c != null) Destroy(c);
                particleDots.push({ obj: dot, until: time + 0.3 });
                if (particleDots.length > 40) {
                    const old = particleDots.shift();
                    if (old != null) Destroy(old.obj);
                }
            }
        } catch (e) {
            /* particle is cosmetic */
        }
    }

    // Explode Menu: rows jitter around their layout positions while the option is on.
    function applyExplodePositions(active: boolean): void {
        const invX = 1 / BASE_MENU_SCALE[0];
        const invZ = 1 / BASE_MENU_SCALE[2];
        for (let i = 0; i < MAX_PAGE_SIZE; i++) {
            const z = slotBaseZ[i];
            if (z === undefined) continue;
            const jx = active ? (Math.random() - 0.5) * 0.05 : 0;
            const jy = active ? (Math.random() - 0.5) * 0.4 : 0;
            const jz = active ? (Math.random() - 0.5) * 0.03 : 0;
            // Buttons and labels are children of the menu root, so both use the same root-local y.
            cm(getTransform(slotButtons[i].go), "set_localPosition").invoke([(0.105 + jx) * invX, jy, (z + jz) * invZ]);
            cm(slotTextRect[i], "set_localPosition").invoke([(0.11 + jx) * invX, jy, (z + jz) * invZ]);
        }
    }

    // Round Menu: a thin cylinder plate replaces the rectangular board plate while the option is on.
    function updateRoundPlate(on: boolean): void {
        if (on) {
            if (roundPlate == null) {
                try {
                    const cyl = GameObject.method("CreatePrimitive").invoke(2);
                    setupMenuMesh(cyl);
                    const r = getComponent(cyl, Renderer);
                    r.method("set_enabled").invoke(true);
                    roundPlateMat = cm(r, "get_material").invoke();
                    cm(roundPlateMat, "set_shader", 1).invoke(UberShader);
                    cm(roundPlateMat, "set_color", 1).invoke(menuBackgroundColor);
                    const t = getTransform(cyl);
                    cm(t, "SetParent", 2).invoke(menuTransform, false);
                    cm(t, "set_localPosition").invoke([0.1, 0, 0]);
                    cm(t, "set_localRotation").invoke(Quaternion.method("Euler").invoke(0, 0, 90));
                    cm(t, "set_localScale").invoke([1, 0.05, 1]);
                    roundPlate = cyl;
                    roundShown = false;
                } catch (e) {
                    logError("round plate", e);
                    roundPlate = null;
                }
            }
            if (roundPlate != null && !roundShown) {
                roundShown = true;
                roundPlate.method("SetActive").invoke(true);
                if (menuBgTransform != null) menuBgTransform.method("get_gameObject").invoke().method("SetActive").invoke(false);
                themeDirty = true;
            }
        } else if (roundShown) {
            roundShown = false;
            if (roundPlate != null) roundPlate.method("SetActive").invoke(false);
            if (menuBgTransform != null) menuBgTransform.method("get_gameObject").invoke().method("SetActive").invoke(true);
            themeDirty = true;
        }
    }

    // Menu Collisions: the board root gets a solid collider so objects and hands hit it.
    function updateMenuCollider(on: boolean): void {
        if (on === menuColliderOn) return;
        menuColliderOn = on;
        try {
            if (menuTransform == null) return;
            const go = menuTransform.method("get_gameObject").invoke();
            if (menuColliderObj == null) menuColliderObj = addComponent(go, BoxCollider);
            menuColliderObj.method("set_isTrigger").invoke(false);
            menuColliderObj.method("set_enabled").invoke(on);
        } catch (e) {
            logError("menu collision", e);
        }
    }

    // Hide Notifications on Camera / Hide Text on Camera: move the text objects to layer 19 (Hidden on Camera).
    function updateTextLayers(): void {
        if (!menuBuilt) return;
        if (!!menuCtl.hideNotifsOnCam !== notifLayerOn) {
            notifLayerOn = !!menuCtl.hideNotifsOnCam;
            try {
                if (notifText != null) notifText.method("get_gameObject").invoke().method("set_layer").invoke(notifLayerOn ? 19 : 2);
            } catch (e) {
                /* optional */
            }
        }
        if (!!menuCtl.hideTextOnCam !== textLayerOn) {
            textLayerOn = !!menuCtl.hideTextOnCam;
            const layer = textLayerOn ? 19 : 2;
            try {
                for (const t of slotTexts) t.method("get_gameObject").invoke().method("set_layer").invoke(layer);
                if (titleText != null) titleText.method("get_gameObject").invoke().method("set_layer").invoke(layer);
                for (const t of labelTexts) t.method("get_gameObject").invoke().method("set_layer").invoke(layer);
            } catch (e) {
                /* optional */
            }
        }
    }

    // Dynamic Animations / Slow Dynamic Animations: the title color breathes.
    function menuAnimTick(): void {
        const animOn = !!menuCtl.dynamicAnimations || !!menuCtl.slowDynamicAnimations;
        if (animOn) {
            if (titleText != null) {
                const sp = menuCtl.slowDynamicAnimations ? 1.5 : 4;
                const k = 0.7 + 0.3 * (0.5 + 0.5 * Math.sin(time * sp));
                const tc = menuCtl.disableCustomTextColors ? [1, 1, 1, 1] : textColor;
                try {
                    cm(titleText, "set_color", 1).invoke([tc[0] * k, tc[1] * k, tc[2] * k, tc[3]]);
                } catch (e) {
                    /* cosmetic */
                }
            }
            animWasOn = true;
        } else if (animWasOn) {
            animWasOn = false;
            applyThemeColors();
        }
    }

    function menuExtraTick(): void {
        if (particleDots.length > 0) {
            for (let i = particleDots.length - 1; i >= 0; i--) {
                if (time > particleDots[i].until) {
                    Destroy(particleDots[i].obj);
                    particleDots.splice(i, 1);
                }
            }
        }
        if (menuOpen) {
            if (menuCtl.explodeMenu) {
                applyExplodePositions(true);
                explodeOn = true;
            } else if (explodeOn) {
                explodeOn = false;
                applyExplodePositions(false);
            }
            if (menuCtl.rapidFontChanger) customFontStyleTimer();
            if (menuCtl.shinyMenu || menuCtl.horizontalGradients || menuCtl.scrollingGradients) menuDirty = true;
            if (menuCtl.stackNotifications && stackList.length > 0) menuDirty = true;
            updateTextLayers();
            updateRoundPlate(!!menuCtl.roundMenu);
            updateMenuCollider(!!menuCtl.menuCollisions);
            menuAnimTick();
        } else {
            updateMenuCollider(false);
        }
        if (menuCtl.stackNotifications) {
            for (let i = stackList.length - 1; i >= 0; i--) if (time > stackList[i].until) stackList.splice(i, 1);
        }
        if (!menuCtl.autosaveDisabled && time > autoSaveNext) {
            autoSaveNext = time + 30;
            savePreferences(true);
        }
    }

    // Rapid Font Changer: advances the font style every 0.3 s (and keeps the menu refreshing).
    function customFontStyleTimer(): boolean {
        if (time > rapidFontNext) {
            rapidFontNext = time + 0.3;
            rapidFontIndex = (rapidFontIndex + 1) % FONT_STYLES.length;
            applyTextStyles();
            menuDirty = true;
        }
        return true;
    }

    // ---- Save / Load / Backup Preferences (PlayerPrefs JSON) ----
    function collectPrefs(): any {
        const mc: any = {};
        for (const k of MENU_CTL_PREF_KEYS) mc[k] = menuCtl[k];
        return { v: 1, pageSize, themeIndex, menuScaleIndex, buttonSoundName, notificationTime, menuButtonIndex, menuCtl: mc };
    }
    function applyPrefs(obj: any): void {
        if (obj == null || typeof obj !== "object") return;
        if (typeof obj.pageSize === "number") pageSize = clampNumber(Math.round(obj.pageSize), 4, 16);
        if (typeof obj.menuScaleIndex === "number") menuScaleIndex = clampNumber(Math.round(obj.menuScaleIndex), 2, 30);
        if (typeof obj.notificationTime === "number") notificationTime = clampNumber(Math.round(obj.notificationTime), 1, 10);
        if (typeof obj.menuButtonIndex === "number") menuButtonIndex = clampNumber(Math.round(obj.menuButtonIndex), 0, 3);
        let soundFromName = false;
        if (typeof obj.buttonSoundName === "string" && BUTTON_SOUND_NAMES.indexOf(obj.buttonSoundName) >= 0) {
            buttonSoundName = obj.buttonSoundName;
            buttonSoundId = BUTTON_SOUND_IDS[buttonSoundName] ?? 67;
            soundFromName = true;
        }
        const mc = obj.menuCtl;
        if (mc != null && typeof mc === "object") {
            for (const k of MENU_CTL_PREF_KEYS) {
                if (typeof mc[k] === typeof menuCtl[k] && (typeof mc[k] !== "number" || isFinite(mc[k]))) menuCtl[k] = mc[k];
            }
        }
        if (!soundFromName) menuCtl.applySoundPack();
        menuscale = menuScaleIndex / 10;
        applyTheme(typeof obj.themeIndex === "number" ? clampNumber(Math.round(obj.themeIndex), 0, THEMES.length - 1) : themeIndex);
        scaleCacheX = -1;
        scaleCacheY = -1;
        scaleCacheZ = -1;
        titleCache = "";
        notifCache = "";
        slotTextCache.length = 0;
        slotEnabledCache.length = 0;
        slotColorKey.length = 0;
        styleDirty = true;
        themeDirty = true;
        menuDirty = true;
        if (currentPage > lastPageIndex()) currentPage = lastPageIndex();
    }
    function savePreferences(quiet: boolean): void {
        try {
            PlayerPrefs.method("SetString", 2).invoke(Il2Cpp.string(PREFS_KEY), Il2Cpp.string(JSON.stringify(collectPrefs())));
            try {
                PlayerPrefs.method("Save", 0).invoke();
            } catch (e) {
                /* optional */
            }
            if (!quiet) sendNotification("<color=grey>[</color><color=green>SAVED</color><color=grey>]</color> Menu preferences saved.", true, 4);
        } catch (e) {
            logError("savePreferences", e);
        }
    }
    function loadPreferences(): void {
        try {
            const raw = ilStr(PlayerPrefs.method("GetString", 2).invoke(Il2Cpp.string(PREFS_KEY), Il2Cpp.string("")));
            if (!raw) {
                sendNotification("<color=grey>[</color><color=red>ERROR</color><color=grey>]</color> No saved preferences found.", true, 4);
                return;
            }
            applyPrefs(JSON.parse(raw));
            sendNotification("<color=grey>[</color><color=green>LOADED</color><color=grey>]</color> Menu preferences loaded.", true, 4);
        } catch (e) {
            logError("loadPreferences", e);
        }
    }
    function backupPreferences(): void {
        try {
            const raw = JSON.stringify(collectPrefs());
            PlayerPrefs.method("SetString", 2).invoke(Il2Cpp.string(PREFS_BACKUP_KEY), Il2Cpp.string(raw));
            try {
                PlayerPrefs.method("Save", 0).invoke();
            } catch (e) {
                /* optional */
            }
            sendNotification("<color=grey>[</color><color=green>BACKUP</color><color=grey>]</color> Preferences backed up.", true, 4);
        } catch (e) {
            logError("backupPreferences", e);
        }
    }

    resolveAll();
    applyTheme(0);

    // -----------------------------------------------------------------------
    // Main loop hook
    // -----------------------------------------------------------------------
    const LateUpdate = GTPlayer.method("LateUpdate");
    LateUpdate.implementation = function () {
        try {
            deltaTime = Time.method("get_deltaTime").invoke();
            time = Time.method("get_time").invoke();
            frameCount++;

            leftPrimary = ControllerInputPoller.field("leftControllerPrimaryButton").value;
            leftSecondary = ControllerInputPoller.field("leftControllerSecondaryButton").value;
            rightPrimary = ControllerInputPoller.field("rightControllerPrimaryButton").value;
            rightSecondary = ControllerInputPoller.field("rightControllerSecondaryButton").value;
            leftGrab = ControllerInputPoller.field("leftGrab").value;
            rightGrab = ControllerInputPoller.field("rightGrab").value;
            leftTrigger = ControllerInputPoller.field("leftControllerIndexFloat").value > 0.5;
            rightTrigger = ControllerInputPoller.field("rightControllerIndexFloat").value > 0.5;

            // Menu Toggle Button: one press opens the menu, the next press closes it.
            const heldNow = menuOpenHeld();
            if (menuCtl.toggleMenuButton) {
                if (heldNow && !prevMenuHeld) menuToggleLatched = !menuToggleLatched;
            } else {
                menuToggleLatched = false;
            }
            prevMenuHeld = heldNow;
            if (menuCtl.unloaded) {
                if (menuOpen) {
                    menuOpen = false;
                    if (menu != null) menu.method("SetActive").invoke(false);
                }
            } else if (menuCtl.toggleMenuButton ? menuToggleLatched : heldNow) {
                if (!menuBuilt) buildMenu();
                if (!menuOpen) {
                    menuOpen = true;
                    menu.method("SetActive").invoke(true);
                    menuDirty = true;
                }
                if (menuDirty) updateMenu();
                else if (currentNotification != "" && time > notificationResetTime) {
                    currentNotification = "";
                    setText(notifText, "");
                }
                recenterMenu();
            } else if (menuOpen) {
                menuOpen = false;
                if (menu != null) menu.method("SetActive").invoke(false);
            }

            if (!menuOpen) {
                if (reference != null) {
                    Destroy(reference);
                    reference = null;
                    referenceCollider = null;
                }
            } else if (reference == null) {
                renderReference();
            }

            cleanupGun();
            setupBoard();
            if (!menuCtl.unloaded) runEnabledMods();
            selfTagTick();
            gunFeedbackTick();
            annoyingTick();
            menuExtraTick();
            trackRoom();
            queueTick();
        } catch (e) {
            logError("LateUpdate", e);
        }

        return LateUpdate.invoke();
    };

    console.log(`
    Seralyth Menu ${SERALYTH_VERSION} — Quest root port (${MENU_BUILD})
    Catalog: ${SERALYTH_BUTTON_COUNT} ported buttons / ${CATEGORY_NAMES.length} categories, ${portedCount} wired live on Quest (no not-ported buttons)
    Compiled ${new Date().toISOString()}
`);
    }

    boot();
});
