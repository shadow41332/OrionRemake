/*
 * mr_ui.h - ImGui UI for the Scary Baboon root menu ("JKL Mod Menu").
 *
 * Same S1lents Menu UI as LethalApeRootMenu on Dear ImGui 1.91.5, with a
 * two-row tab strip (the Scary Baboon mod set has 14 feature tabs + Settings,
 * 15 pills, 8 per row):
 *  - near-black window, themed top bar (title, tab name + mod count,
 *    minimise button), card, raised row tiles with bright borders so
 *    every layer stands apart; the default theme is Crimson (red)
 *  - tabs as pills, 8 per row (two rows for 14 tabs + Settings); the active
 *    pill uses the theme accent
 *  - rows keep an 8 px gap so tiles stand apart; long tabs scroll with soft
 *    20 px edge fades
 *  - custom-drawn rows: toggle rows with a pill switch on the right, plain
 *    tile rows with a chevron for one-shot mods (no RUN label), slider rows
 *    with a value chip, thick inset track, gradient fill and raised knob
 *  - sliders replace old tier mods; value away from the default = active
 *  - Settings tab with two panels: THEMES (6 preset themes, no custom colour
 *    pickers) and CREDITS (Stripes, Rouge)
 *  - no fps line and no search button
 *
 * Included by the payload (menu.cpp); the mod table at the top mirrors the
 * dispatch in src/sb_mods.h.
 */
#pragma once
#include <ctype.h>
#include <float.h>
#include <math.h>
#include <stdio.h>
#include <string.h>
#include "imgui/imgui.h"
#include "imgui/imgui_internal.h"

/* ---------------------------------- mods ------------------------------------ */
/* Scary Baboon mod set, ported from scarybaboonmods.ts. Tabs follow the source
 * menu: Movement, Misc, OP, Weapons, VFX, Monsters, Spawner, Player, Physics,
 * Cosmetics, Room, Audio, All Players, User, plus the Settings tab. */
enum {
    M_MOVE_FLY, M_MOVE_FLYSPD, M_MOVE_PLATFORMS, M_MOVE_NOCLIP, M_MOVE_JUMP, M_MOVE_LOWGRAV,
    M_MOVE_TPGUN, M_MOVE_SCALER, M_MOVE_SPEED, M_MOVE_GHOST, M_MISC_OPENSTAFF, M_MISC_ANTIKICK,
    M_MISC_J0KERNAME, M_MISC_RGB, M_MISC_PINK, M_MISC_FREEZEITEMS, M_MISC_CUSTOMNAME, M_OP_LIGHTNING,
    M_OP_RIGSPAM, M_OP_GOREGUN, M_OP_RAGDOLLGUN, M_OP_BURNTRAGDOLLGUN, M_OP_RAGDOLLEXPLODE, M_OP_FIGHTERRIGGUN,
    M_OP_MINERRIGGUN, M_OP_HAMMERRIGGUN, M_OP_FAKELAG, M_OP_SPAMNAME, M_OP_BIGHEAD, M_OP_AUTOLEAVE,
    M_OP_DESTROYALL, M_WPN_SMG, M_WPN_SHOTGUN, M_WPN_SCAR, M_WPN_GRENADE, M_WPN_PISTOL,
    M_WPN_SNIPER, M_VFX_RPGPROJ, M_VFX_RPGSPAM, M_VFX_RPG1000, M_VFX_FLARE, M_VFX_EXPLOSIONGUN,
    M_VFX_PUSHALLSS, M_VFX_SMITEGUN, M_VFX_NUKEALARM, M_VFX_SMITEALL, M_VFX_BLOODGUN, M_MON_SPAWNALL,
    M_SPAWN_SELECTED, M_SPAWN_PREV, M_SPAWN_NEXT, M_SPAWN_GUN, M_SPAWN_HAND, M_SPAWN_DESPAWN,
    M_SPAWN_PARKU, M_SPAWN_TECT, M_SPAWN_JMAN, M_SPAWN_DADDYJONAH, M_SPAWN_JETSKI, M_SPAWN_DOGE,
    M_SPAWN_POTATOJMAN, M_SPAWN_POTATOKITTY, M_SPAWN_PAN, M_SPAWN_REDBLOCK, M_SPAWN_BIGMUSH, M_SPAWN_SMALLMUSH,
    M_SPAWN_GEORGE, M_SPAWN_PIBBLE, M_SPAWN_GENESIS, M_SPAWN_RANSOM, M_SPAWN_OWNER, M_SPAWN_SSPLATFORM,
    M_SPAWN_BIGLARRY, M_SPAWN_MEATMAN, M_SPAWN_WHITE, M_SPAWN_BLACKGOO, M_SPAWN_FRED, M_SPAWN_BABOO,
    M_PLR_KICKGUN, M_PLR_FLINGGUN, M_PLR_TELEKINESIS, M_PHYS_ORBIT, M_PHYS_RADIUS, M_PHYS_PULL,
    M_COSM_BASE,
    M_ROOM_SETMASTER = M_COSM_BASE + 44, M_ROOM_AUTOMASTER, M_ROOM_BRINGALL, M_ROOM_LEAVE, M_AUD_CONFETTI,
    M_AUD_MACARENA, M_AUD_FEIN, M_AUD_LADYHEAR, M_AUD_TYLER, M_AUD_TECT, M_AUD_YEAT1,
    M_AUD_YEAT2, M_AUD_SPLASH, M_AUD_PLANE, M_AUD_NCSGUN, M_AUD_PINKGUN, M_AUD_SKIBIDIGUN,
    M_AUD_LOUDFEIN, M_ALL_SMITE, M_ALL_KICK, M_ALL_DESTROY, M_ALL_FLING, M_ALL_BRING,
    M_ALL_MONSTER, M_ALL_UNMONSTER, M_USER_SMITE, M_USER_KILL, M_USER_VOICE, M_USER_MONSTER,
    M_USER_UNMONSTER, M_USER_RGB, M_USER_TPGUN,
    M_COUNT
};

/* MR_TOGGLE  : active while enabled, restored when disabled
 * MR_ONESHOT : runs once (plain button row)
 * MR_SLIDER  : value-driven mod; value != default means enabled
 * MR_SETTING : stored value only, used by another mod (never enables anything)
 * MR_LABEL   : read-only info row, desc is painted live (used for the spawner selection) */
enum { MR_TOGGLE = 0, MR_ONESHOT, MR_SLIDER, MR_SETTING, MR_LABEL };

struct MrMod {
    const char *cat;
    const char *name;
    const char *desc;
    unsigned char kind;
    unsigned char edge;   /* 1 = apply once on enable, restore once on disable */
    unsigned char logscale; /* 0 linear, 1 log (min > 0), 2 quadratic (allows 0) */
    bool enabled;
    bool was;
    float value, vmin, vmax, vdef, vstep;
    const char *fmt;
    const char *arg;      /* prefab name or cosmetic id for table-driven mods */
};

#define MR_TOG(c, n, d) {c, n, d, MR_TOGGLE, 0, 0, false, false, 0.f, 0.f, 0.f, 0.f, 0.f, nullptr, nullptr}
#define MR_TOGE(c, n, d) {c, n, d, MR_TOGGLE, 0, 0, true, false, 0.f, 0.f, 0.f, 0.f, 0.f, nullptr, nullptr}
#define MR_RUN(c, n, d) {c, n, d, MR_ONESHOT, 0, 0, false, false, 0.f, 0.f, 0.f, 0.f, 0.f, nullptr, nullptr}
#define MR_GUN(c, n, d, p) {c, n, d, MR_TOGGLE, 0, 0, false, false, 0.f, 0.f, 0.f, 0.f, 0.f, nullptr, p}
#define MR_RUNP(c, n, d, p) {c, n, d, MR_ONESHOT, 0, 0, false, false, 0.f, 0.f, 0.f, 0.f, 0.f, nullptr, p}
#define MR_SET(c, n, d, lo, hi, def, step, lg, f) \
    {c, n, d, MR_SETTING, 0, lg, false, false, def, lo, hi, def, step, f, nullptr}
#define MR_LBL(c, n, d) {c, n, d, MR_LABEL, 0, 0, false, false, 0.f, 0.f, 0.f, 0.f, 0.f, nullptr, nullptr}

/* Live text for the Spawner "Selected Prefab" row; sb_mods.h rewrites it. */
static char g_sb_sel_label[160] = "AIVision  (1)";

static MrMod g_mods[M_COUNT] = {
    MR_TOG("Movement", "Fly [B]", "Hold B to fly where your right hand points."),
    MR_SET("Movement", "Fly Speed", "Speed used by Fly [B].", 1.f, 20.f, 5.f, 1.f, 0, "%.0f m/s"),
    MR_TOG("Movement", "Platforms [G]", "Hold left or right grip to hold a solid platform under that hand."),
    MR_TOG("Movement", "No Clip", "Hold right trigger to turn off world colliders; release to restore."),
    MR_TOG("Movement", "Super Jump", "Press right trigger to launch straight up."),
    MR_TOG("Movement", "Low Gravity", "Float down slowly with gravity off while on."),
    MR_TOG("Movement", "TP to Gun", "Hold right grip and press right trigger to teleport to your aim point."),
    MR_TOG("Movement", "Monke Scaler", "Right trigger grows you, left trigger shrinks you."),
    MR_TOG("Movement", "Speed Boost", "Sets max jump speed to 29.5."),
    MR_TOG("Movement", "Ghost Monkey", "Press B to turn your network player off and on."),
    MR_RUN("Misc", "Open Staff", "Destroys the Mod object used by staff checks."),
    MR_TOGE("Misc", "Antikick", "Blocks RequestKickActor calls that target you."),
    MR_RUN("Misc", "J0kerModZ Name", "Sets your name to the J0kerModZ tag."),
    MR_TOG("Misc", "RGB", "Cycles your player colour through the rainbow."),
    MR_RUN("Misc", "J0ker Pink", "Sets your player colour to the J0ker pink colour key."),
    MR_TOG("Misc", "Freeze Item Gun", "Right grip + trigger freezes the nearest owned item at the aim point."),
    MR_RUN("Misc", "Custom Name", "Sets a random styled display name."),
    MR_TOG("OP", "Lightning Hands", "Hold right trigger to spawn lightning at your right hand."),
    MR_TOG("OP", "Rig Spam", "Hold B to spawn clone rigs at your head."),
    MR_GUN("OP", "Gore Gun", "Right grip + trigger spawns RagdollV2 at your aim point.", "RagdollV2"),
    MR_GUN("OP", "Ragdoll Gun", "Right grip + trigger spawns RagdollV2 at your aim point.", "RagdollV2"),
    MR_GUN("OP", "Burned Ragdoll Gun", "Right grip + trigger spawns BurnedBaboonRagdoll at your aim point.", "BurnedBaboonRagdoll"),
    MR_TOG("OP", "Ragdoll Explode Gun", "Right grip + trigger spawns 15 RagdollV2 at once."),
    MR_GUN("OP", "Fighter Rig Gun", "Right grip + trigger spawns BaboonFighterNetwork at your aim point.", "BaboonFighterNetwork"),
    MR_GUN("OP", "Miner Rig Gun", "Right grip + trigger spawns BaboonMiner at your aim point.", "BaboonMiner"),
    MR_GUN("OP", "Hammer Rig Gun", "Right grip + trigger spawns BaboonFling at your aim point.", "BaboonFling"),
    MR_TOG("OP", "Fake Lag All", "Spawns and deletes 20 shotguns every 50 ms to lag the room."),
    MR_TOG("OP", "Spam Name", "Changes your name to a random glitch name twice a second."),
    MR_TOG("OP", "Big Head", "Scales your head collider to 1.5x."),
    MR_TOG("OP", "Auto Leave", "Leaves the room every 10 seconds."),
    MR_RUN("OP", "Destroy All", "Destroys the networked objects of every other player."),
    MR_GUN("Weapons", "SMG", "Right grip + trigger spawns SMGCommon at your aim point.", "SMGCommon"),
    MR_GUN("Weapons", "Shotgun", "Right grip + trigger spawns ShotgunCommon at your aim point.", "ShotgunCommon"),
    MR_GUN("Weapons", "Scar", "Right grip + trigger spawns ScarCommon at your aim point.", "ScarCommon"),
    MR_GUN("Weapons", "Grenade Launcher", "Right grip + trigger spawns GrenadeLauncherCommon at your aim point.", "GrenadeLauncherCommon"),
    MR_GUN("Weapons", "Pistol", "Right grip + trigger spawns FootballParent at your aim point.", "FootballParent"),
    MR_GUN("Weapons", "Sniper", "Right grip + trigger spawns SniperCommon at your aim point.", "SniperCommon"),
    MR_TOG("VFX", "RPG Projectile (RT)", "Press right trigger to fire a Bullet 3 from your hand."),
    MR_TOG("VFX", "RPG Shoot Spam (RT)", "Hold right trigger to fire a Bullet 3 every 50 ms."),
    MR_TOG("VFX", "1000 RPG Shoot Spam (RT)", "Hold right trigger to fire a Bullet 3 every 10 ms."),
    MR_TOG("VFX", "Flare Projectile (RT)", "Hold right trigger to fire a Flare from your hand."),
    MR_GUN("VFX", "Explosion Gun", "Right grip + trigger spawns BigExplosion at your aim point.", "BigExplosion"),
    MR_RUN("VFX", "Push All SS", "Spawns RestartGuns at your hand."),
    MR_TOG("VFX", "Smite Gun", "Right grip + trigger calls lightning down on your aim point."),
    MR_RUN("VFX", "NUKE ALARM", "Spawns Storm4 at your hand."),
    MR_RUN("VFX", "Smite All", "Calls lightning down on every other player."),
    MR_GUN("VFX", "Blood Gun", "Right grip + trigger spawns Hit at your aim point.", "Hit"),
    MR_TOG("Monsters", "Spawn All Monsters (RT)", "Hold right trigger to spawn every monster at your hand."),
    MR_LBL("Spawner", "Selected Prefab", g_sb_sel_label),
    MR_RUN("Spawner", "< Prev Prefab", "Selects the previous prefab in the catalog."),
    MR_RUN("Spawner", "Next Prefab >", "Selects the next prefab in the catalog."),
    MR_TOG("Spawner", "Spawn Gun", "Right grip + trigger spawns the selected prefab at your aim point."),
    MR_TOG("Spawner", "Spawn At Hand", "Right trigger spawns the selected prefab in your right hand."),
    MR_RUN("Spawner", "Despawn All", "Claims master and destroys every spawned catalog object."),
    MR_GUN("Spawner", "Parku Cube Gun", "Right grip + trigger spawns ParkuCube at your aim point.", "ParkuCube"),
    MR_GUN("Spawner", "Tect Cube Gun", "Right grip + trigger spawns TectCube at your aim point.", "TectCube"),
    MR_GUN("Spawner", "Jman Cube Gun", "Right grip + trigger spawns JmanCurly at your aim point.", "JmanCurly"),
    MR_GUN("Spawner", "Daddy Jonah Gun", "Right grip + trigger spawns DaddyJonah at your aim point.", "DaddyJonah"),
    MR_GUN("Spawner", "Jetski Gun", "Right grip + trigger spawns Jetski at your aim point.", "Jetski"),
    MR_GUN("Spawner", "Doge Gun", "Right grip + trigger spawns DogeHatGrabbable at your aim point.", "DogeHatGrabbable"),
    MR_GUN("Spawner", "Potato Jman Gun (RT)", "Right grip + trigger spawns PotatoJman at your aim point.", "PotatoJman"),
    MR_GUN("Spawner", "Potato Kitty Gun (RT)", "Right grip + trigger spawns PotatoKitty at your aim point.", "PotatoKitty"),
    MR_GUN("Spawner", "Pan Gun", "Right grip + trigger spawns Pan at your aim point.", "Pan"),
    MR_GUN("Spawner", "Red Block Gun", "Right grip + trigger spawns redbevthrowable at your aim point.", "redbevthrowable"),
    MR_GUN("Spawner", "Big Mushroom Gun", "Right grip + trigger spawns BigMushroom at your aim point.", "BigMushroom"),
    MR_GUN("Spawner", "Small Mushroom Gun", "Right grip + trigger spawns SmallMushroom at your aim point.", "SmallMushroom"),
    MR_GUN("Spawner", "George Gun", "Right grip + trigger spawns GeorgeGoldenEggItem at your aim point.", "GeorgeGoldenEggItem"),
    MR_GUN("Spawner", "Pibble Gun", "Right grip + trigger spawns CrashDogGrabbableItem at your aim point.", "CrashDogGrabbableItem"),
    MR_GUN("Spawner", "Genesis Boombox Gun", "Right grip + trigger spawns GenesisBoombox - Tect at your aim point.", "GenesisBoombox - Tect"),
    MR_GUN("Spawner", "Ransom Boombox Gun", "Right grip + trigger spawns RansomBoombox - Tect at your aim point.", "RansomBoombox - Tect"),
    MR_GUN("Spawner", "Owner Boombox Gun", "Right grip + trigger spawns OwnerBoombox 1 at your aim point.", "OwnerBoombox 1"),
    MR_GUN("Spawner", "SS Platforms Gun", "Right grip + trigger spawns Platform at your aim point.", "Platform"),
    MR_GUN("Spawner", "Big Larry Gun", "Right grip + trigger spawns monsters/BigLarry at your aim point.", "monsters/BigLarry"),
    MR_GUN("Spawner", "Meat Man Gun", "Right grip + trigger spawns monsters/MeatMan at your aim point.", "monsters/MeatMan"),
    MR_GUN("Spawner", "White Gun", "Right grip + trigger spawns monsters/White at your aim point.", "monsters/White"),
    MR_GUN("Spawner", "BlackGooGoo Gun", "Right grip + trigger spawns monsters/BlackGooGoo at your aim point.", "monsters/BlackGooGoo"),
    MR_GUN("Spawner", "Fred Gun", "Right grip + trigger spawns monsters/Fred at your aim point.", "monsters/Fred"),
    MR_GUN("Spawner", "Baboo Gun", "Right grip + trigger spawns BabooBlue at your aim point.", "BabooBlue"),
    MR_TOG("Player", "Kick Gun", "Right grip + trigger kicks the player you aim at."),
    MR_TOG("Player", "Fling Gun", "Right grip + trigger flings the player you aim at."),
    MR_TOG("Player", "Telekinesis", "Right grip + trigger holds the nearest owned item at your aim point."),
    MR_TOG("Physics", "Orbit Items", "Orbits your owned catalog items around your head."),
    MR_SET("Physics", "Orbit Radius", "Radius of the Orbit Items ring.", 0.5f, 15.f, 0.5f, 0.5f, 0, "%.1f m"),
    MR_TOG("Physics", "Pull Items Here", "Right grip + trigger moves every catalog object to your aim point."),
    MR_RUNP("Cosmetics", "ENABLE TT BADGE", "Equips cosmetic: TiktokBadge.", "TiktokBadge"),
    MR_RUNP("Cosmetics", "DISABLE TT BADGE", "Unequips cosmetic: TiktokBadge.", "TiktokBadge"),
    MR_RUNP("Cosmetics", "ENABLE VIDEO STAR BADGE", "Equips cosmetic: VideoStarBadge5.", "VideoStarBadge5"),
    MR_RUNP("Cosmetics", "DISABLE VIDEO STAR BADGE", "Unequips cosmetic: VideoStarBadge5.", "VideoStarBadge5"),
    MR_RUNP("Cosmetics", "ENABLE YT BADGE", "Equips cosmetic: YoutubeBadge.", "YoutubeBadge"),
    MR_RUNP("Cosmetics", "DISABLE YT BADGE", "Unequips cosmetic: YoutubeBadge.", "YoutubeBadge"),
    MR_RUNP("Cosmetics", "ENABLE Pee", "Equips cosmetic: pee.", "pee"),
    MR_RUNP("Cosmetics", "DISABLE Pee", "Unequips cosmetic: pee.", "pee"),
    MR_RUNP("Cosmetics", "ENABLE KickHammer", "Equips cosmetic: Kick2.", "Kick2"),
    MR_RUNP("Cosmetics", "DISABLE KickHammer", "Unequips cosmetic: Kick2.", "Kick2"),
    MR_RUNP("Cosmetics", "ENABLE LowPolyHammer", "Equips cosmetic: LowPolyHammer.", "LowPolyHammer"),
    MR_RUNP("Cosmetics", "DISABLE LowPolyHammer", "Unequips cosmetic: LowPolyHammer.", "LowPolyHammer"),
    MR_RUNP("Cosmetics", "ENABLE MeowGlock", "Equips cosmetic: KittyLauncher3.", "KittyLauncher3"),
    MR_RUNP("Cosmetics", "DISABLE MeowGlock", "Unequips cosmetic: KittyLauncher3.", "KittyLauncher3"),
    MR_RUNP("Cosmetics", "ENABLE RPG", "Equips cosmetic: StaffRpg.", "StaffRpg"),
    MR_RUNP("Cosmetics", "DISABLE RPG", "Unequips cosmetic: StaffRpg.", "StaffRpg"),
    MR_RUNP("Cosmetics", "ENABLE FlingHammer", "Equips cosmetic: Fling2.", "Fling2"),
    MR_RUNP("Cosmetics", "DISABLE FlingHammer", "Unequips cosmetic: Fling2.", "Fling2"),
    MR_RUNP("Cosmetics", "ENABLE LightningHammer", "Equips cosmetic: ThunderHammer.", "ThunderHammer"),
    MR_RUNP("Cosmetics", "DISABLE LightningHammer", "Unequips cosmetic: ThunderHammer.", "ThunderHammer"),
    MR_RUNP("Cosmetics", "ENABLE BanHammer", "Equips cosmetic: BanHammer.", "BanHammer"),
    MR_RUNP("Cosmetics", "DISABLE BanHammer", "Unequips cosmetic: BanHammer.", "BanHammer"),
    MR_RUNP("Cosmetics", "ENABLE VMTHammer", "Equips cosmetic: VMTHammer.", "VMTHammer"),
    MR_RUNP("Cosmetics", "DISABLE VMTHammer", "Unequips cosmetic: VMTHammer.", "VMTHammer"),
    MR_RUNP("Cosmetics", "ENABLE ThorKickHammer", "Equips cosmetic: ThorKickHammer.", "ThorKickHammer"),
    MR_RUNP("Cosmetics", "DISABLE ThorKickHammer", "Unequips cosmetic: ThorKickHammer.", "ThorKickHammer"),
    MR_RUNP("Cosmetics", "ENABLE OwnerMenu", "Equips cosmetic: OwnerMenu.", "OwnerMenu"),
    MR_RUNP("Cosmetics", "DISABLE OwnerMenu", "Unequips cosmetic: OwnerMenu.", "OwnerMenu"),
    MR_RUNP("Cosmetics", "ENABLE Jman Launcher", "Equips cosmetic: JmanLauncher2.", "JmanLauncher2"),
    MR_RUNP("Cosmetics", "DISABLE Jman Launcher", "Unequips cosmetic: JmanLauncher2.", "JmanLauncher2"),
    MR_RUNP("Cosmetics", "ENABLE Tank", "Equips cosmetic: Tank.", "Tank"),
    MR_RUNP("Cosmetics", "DISABLE Tank", "Unequips cosmetic: Tank.", "Tank"),
    MR_RUNP("Cosmetics", "ENABLE staff tag", "Equips cosmetic: Mod.", "Mod"),
    MR_RUNP("Cosmetics", "DISABLE staff tag", "Unequips cosmetic: Mod.", "Mod"),
    MR_RUNP("Cosmetics", "ENABLE admin tag", "Equips cosmetic: Admin.", "Admin"),
    MR_RUNP("Cosmetics", "DISABLE admin tag", "Unequips cosmetic: Admin.", "Admin"),
    MR_RUNP("Cosmetics", "ENABLE management tag", "Equips cosmetic: Management.", "Management"),
    MR_RUNP("Cosmetics", "DISABLE management tag", "Unequips cosmetic: Management.", "Management"),
    MR_RUNP("Cosmetics", "ENABLE developer tag", "Equips cosmetic: Developer.", "Developer"),
    MR_RUNP("Cosmetics", "DISABLE developer tag", "Unequips cosmetic: Developer.", "Developer"),
    MR_RUNP("Cosmetics", "ENABLE Co-Owner tag", "Equips cosmetic: Tect.", "Tect"),
    MR_RUNP("Cosmetics", "DISABLE Co-Owner tag", "Unequips cosmetic: Tect.", "Tect"),
    MR_RUNP("Cosmetics", "ENABLE owner tag", "Equips cosmetic: Owner.", "Owner"),
    MR_RUNP("Cosmetics", "DISABLE owner tag", "Unequips cosmetic: Owner.", "Owner"),
    MR_RUN("Room", "Set Master", "Claims master client for the room."),
    MR_TOG("Room", "Auto Masterclient", "Claims master client again every second while you are not master."),
    MR_RUN("Room", "Bring All", "Teleports every other player to your position."),
    MR_RUN("Room", "Leave Room", "Calls PhotonNetwork.LeaveRoom(true)."),
    MR_RUNP("Audio", "Confetti Sound", "Spawns Confetti at your right hand.", "Confetti"),
    MR_RUNP("Audio", "Macarena Sound", "Spawns AMacrena at your right hand.", "AMacrena"),
    MR_RUNP("Audio", "Fein Sound", "Spawns Fein at your right hand.", "Fein"),
    MR_RUNP("Audio", "LadyHear Sound", "Spawns ladyhear at your right hand.", "ladyhear"),
    MR_RUNP("Audio", "TylerTheCreator Sound", "Spawns TylerTheCreator at your right hand.", "TylerTheCreator"),
    MR_RUNP("Audio", "Tect Talking Sound", "Spawns TectAudio at your right hand.", "TectAudio"),
    MR_RUNP("Audio", "Yeat Sound", "Spawns YeatOutTheWay at your right hand.", "YeatOutTheWay"),
    MR_RUNP("Audio", "Yeat Sound2", "Spawns YeatGetBusy at your right hand.", "YeatGetBusy"),
    MR_RUNP("Audio", "Splash Sound", "Spawns Splash at your right hand.", "Splash"),
    MR_RUNP("Audio", "Plane Sound", "Spawns ImBoutaBombThisPlane at your right hand.", "ImBoutaBombThisPlane"),
    MR_GUN("Audio", "NCS Gun", "Right grip + trigger spawns NCSTrack at your aim point.", "NCSTrack"),
    MR_GUN("Audio", "PinkPanthers Gun", "Right grip + trigger spawns PinkPanther at your aim point.", "PinkPanther"),
    MR_GUN("Audio", "Catnap VS Skibidi Gun", "Right grip + trigger spawns Skibidi at your aim point.", "Skibidi"),
    MR_GUN("Audio", "Extremely Loud Fein", "Right grip + trigger spawns Fein at your aim point.", "Fein"),
    MR_RUN("All Players", "Smite All", "Calls lightning down on every other player."),
    MR_RUN("All Players", "Kick All", "Sends RequestKickActor for every other player."),
    MR_RUN("All Players", "Destroy All Others", "Destroys the networked objects of every other player."),
    MR_RUN("All Players", "Fling All", "Flings every other player away from you."),
    MR_RUN("All Players", "Bring All", "Teleports every other player to your position."),
    MR_RUN("All Players", "Monster All", "Activates monster mode on every other player's controller."),
    MR_RUN("All Players", "Un-monster All", "Deactivates monster mode on every other player's controller."),
    MR_RUN("User", "Smite Self", "Calls lightning down on your own position."),
    MR_RUN("User", "Kill Self", "Hits yourself with a thunder hammer."),
    MR_RUN("User", "Change Voice", "Cycles your own voice type."),
    MR_RUN("User", "Make Monster", "Activates monster mode on yourself."),
    MR_RUN("User", "Un-monster Self", "Deactivates monster mode on yourself."),
    MR_TOG("User", "RGB", "Cycles your player colour through the rainbow."),
    MR_TOG("User", "TP to Gun", "Hold right grip and press right trigger to teleport to your aim point."),
};

#undef MR_TOG
#undef MR_TOGE
#undef MR_RUN
#undef MR_GUN
#undef MR_RUNP
#undef MR_SET
#undef MR_LBL

static int g_mod_count = 0;

#define MR_CAT_MAX 20
#define MR_CAT_MODS 64

struct MrCat {
    const char *name;
    int mods[MR_CAT_MODS];
    int n;
};
static MrCat g_cats[MR_CAT_MAX];
static int g_cat_count = 0;

static void mr_ui_register_mods(void) {
    g_mod_count = M_COUNT;
    g_cat_count = 0;
    for (int i = 0; i < g_mod_count; i++) {
        int c = -1;
        for (int k = 0; k < g_cat_count; k++)
            if (strcmp(g_cats[k].name, g_mods[i].cat) == 0) { c = k; break; }
        if (c < 0 && g_cat_count < MR_CAT_MAX) {
            c = g_cat_count++;
            g_cats[c].name = g_mods[i].cat;
            g_cats[c].n = 0;
        }
        if (c >= 0 && g_cats[c].n < MR_CAT_MODS) g_cats[c].mods[g_cats[c].n++] = i;
    }
}

/* --------------------------------- style ------------------------------------ */
static ImVec4 mr_v4(float r, float g, float b, float a = 1.0f) { return ImVec4(r, g, b, a); }
static float mr_c01(float v) { return v < 0.0f ? 0.0f : (v > 1.0f ? 1.0f : v); }

/* --------------------------------- themes ----------------------------------- */
/* Preset menu themes. Each theme sets every layer colour, so picking a theme
 * restyles the whole menu at once. There are no custom colour pickers. */
#define MR_RGB(r, g, b) IM_COL32(r, g, b, 255)
struct MrTheme {
    const char *name;
    ImU32 win, bar, card, panel, tile, tile_hov, tile_act, border;
    ImU32 text, muted, accent, accent_hi, accent_fill, accent_lo, groove, popup, ink;
};
static const MrTheme g_themes[] = {
    /* name       window          bar             card            panel           tile            tile hover      tile active     border */
    {"Blue",    MR_RGB(6, 8, 14),  MR_RGB(31, 42, 75),  MR_RGB(46, 60, 107),  MR_RGB(28, 37, 63),  MR_RGB(66, 83, 143),  MR_RGB(78, 97, 162),  MR_RGB(90, 111, 180), MR_RGB(116, 134, 190),
                MR_RGB(247, 249, 253), MR_RGB(222, 230, 248), MR_RGB(78, 131, 255), MR_RGB(124, 177, 255), MR_RGB(70, 123, 247), MR_RGB(42, 95, 219), MR_RGB(12, 14, 20), MR_RGB(42, 54, 97), MR_RGB(255, 255, 255)},
    {"Purple",  MR_RGB(10, 7, 20),  MR_RGB(50, 37, 92),  MR_RGB(72, 54, 126),  MR_RGB(44, 34, 82),  MR_RGB(96, 76, 160),  MR_RGB(110, 89, 180), MR_RGB(124, 102, 198), MR_RGB(154, 135, 214),
                MR_RGB(248, 245, 255), MR_RGB(232, 224, 250), MR_RGB(166, 107, 255), MR_RGB(201, 163, 255), MR_RGB(158, 99, 247), MR_RGB(130, 71, 219), MR_RGB(16, 12, 28), MR_RGB(60, 46, 106), MR_RGB(255, 255, 255)},
    {"Emerald", MR_RGB(4, 16, 12),  MR_RGB(18, 58, 46),  MR_RGB(28, 82, 66),   MR_RGB(18, 52, 42),  MR_RGB(38, 104, 84),  MR_RGB(48, 120, 98),  MR_RGB(58, 136, 112), MR_RGB(111, 191, 164),
                MR_RGB(242, 251, 247), MR_RGB(214, 238, 228), MR_RGB(46, 204, 143), MR_RGB(123, 240, 192), MR_RGB(38, 196, 135), MR_RGB(10, 168, 107), MR_RGB(8, 20, 16), MR_RGB(24, 68, 54), MR_RGB(6, 26, 18)},
    {"Crimson", MR_RGB(18, 6, 10),  MR_RGB(80, 27, 42),  MR_RGB(108, 40, 60),  MR_RGB(66, 25, 38),  MR_RGB(138, 58, 82),  MR_RGB(156, 68, 94),  MR_RGB(172, 78, 106), MR_RGB(214, 136, 156),
                MR_RGB(255, 245, 247), MR_RGB(246, 222, 228), MR_RGB(255, 77, 109), MR_RGB(255, 143, 163), MR_RGB(247, 69, 101), MR_RGB(219, 41, 73), MR_RGB(24, 10, 14), MR_RGB(88, 32, 48), MR_RGB(255, 255, 255)},
    {"Amber",   MR_RGB(18, 13, 4),  MR_RGB(61, 44, 16),  MR_RGB(85, 62, 26),   MR_RGB(52, 38, 16),  MR_RGB(115, 86, 40),  MR_RGB(132, 100, 48), MR_RGB(148, 114, 58), MR_RGB(208, 169, 104),
                MR_RGB(255, 249, 238), MR_RGB(246, 232, 206), MR_RGB(255, 176, 32), MR_RGB(255, 211, 122), MR_RGB(247, 168, 24), MR_RGB(219, 140, 0), MR_RGB(24, 18, 8), MR_RGB(72, 52, 20), MR_RGB(26, 18, 4)},
    {"Mono",    MR_RGB(11, 13, 16), MR_RGB(42, 47, 56),  MR_RGB(58, 65, 76),   MR_RGB(38, 43, 52),  MR_RGB(82, 91, 105),  MR_RGB(96, 106, 121), MR_RGB(110, 121, 137), MR_RGB(160, 172, 190),
                MR_RGB(245, 247, 250), MR_RGB(224, 230, 240), MR_RGB(232, 237, 245), MR_RGB(255, 255, 255), MR_RGB(224, 229, 237), MR_RGB(196, 201, 209), MR_RGB(16, 18, 22), MR_RGB(48, 54, 64), MR_RGB(16, 20, 26)},
};
#undef MR_RGB
/* Default theme: Crimson (red). Index into g_themes above. */
static const int MR_THEME_DEFAULT = 3;
static int g_theme_idx = MR_THEME_DEFAULT;
static int mr_theme_count(void) { return (int)(sizeof(g_themes) / sizeof(g_themes[0])); }

static ImVec4 mr_tv(ImU32 c, float a = 1.0f) {
    ImVec4 v = ImGui::ColorConvertU32ToFloat4(c);
    v.w = a;
    return v;
}

/* Colours blend smoothly when a theme tile is clicked. g_theme_idx is the
 * target theme; g_theme_cur is the live (possibly blended) palette used by
 * every draw call. */
static ImU32 mr_lerp_col(ImU32 a, ImU32 b, float t) {
    t = mr_c01(t);
    if (t <= 0.0f) return a;
    if (t >= 1.0f) return b;
    int ar = (int)((a >> IM_COL32_R_SHIFT) & 0xFFu), ag = (int)((a >> IM_COL32_G_SHIFT) & 0xFFu);
    int ab = (int)((a >> IM_COL32_B_SHIFT) & 0xFFu), aa = (int)((a >> IM_COL32_A_SHIFT) & 0xFFu);
    int br = (int)((b >> IM_COL32_R_SHIFT) & 0xFFu), bg = (int)((b >> IM_COL32_G_SHIFT) & 0xFFu);
    int bb = (int)((b >> IM_COL32_B_SHIFT) & 0xFFu), ba = (int)((b >> IM_COL32_A_SHIFT) & 0xFFu);
    return IM_COL32((int)((float)ar + (float)(br - ar) * t + 0.5f),
                    (int)((float)ag + (float)(bg - ag) * t + 0.5f),
                    (int)((float)ab + (float)(bb - ab) * t + 0.5f),
                    (int)((float)aa + (float)(ba - aa) * t + 0.5f));
}
/* Straight-alpha "src over dst", dst opaque. Returns an opaque colour. */
static ImU32 mr_over(ImU32 dst, ImU32 src) {
    uint32_t a = (src >> IM_COL32_A_SHIFT) & 0xFFu;
    if (a >= 255u) return src | IM_COL32_A_MASK;
    if (a == 0u) return dst | IM_COL32_A_MASK;
    uint32_t ia = 255u - a;
    uint32_t r = (((src >> IM_COL32_R_SHIFT) & 0xFFu) * a + ((dst >> IM_COL32_R_SHIFT) & 0xFFu) * ia + 127u) / 255u;
    uint32_t g = (((src >> IM_COL32_G_SHIFT) & 0xFFu) * a + ((dst >> IM_COL32_G_SHIFT) & 0xFFu) * ia + 127u) / 255u;
    uint32_t b = (((src >> IM_COL32_B_SHIFT) & 0xFFu) * a + ((dst >> IM_COL32_B_SHIFT) & 0xFFu) * ia + 127u) / 255u;
    return IM_COL32((int)r, (int)g, (int)b, 255);
}
static MrTheme mr_lerp_theme(const MrTheme &a, const MrTheme &b, float t) {
    MrTheme o;
    o.name = b.name;
    o.win = mr_lerp_col(a.win, b.win, t);
    o.bar = mr_lerp_col(a.bar, b.bar, t);
    o.card = mr_lerp_col(a.card, b.card, t);
    o.panel = mr_lerp_col(a.panel, b.panel, t);
    o.tile = mr_lerp_col(a.tile, b.tile, t);
    o.tile_hov = mr_lerp_col(a.tile_hov, b.tile_hov, t);
    o.tile_act = mr_lerp_col(a.tile_act, b.tile_act, t);
    o.border = mr_lerp_col(a.border, b.border, t);
    o.text = mr_lerp_col(a.text, b.text, t);
    o.muted = mr_lerp_col(a.muted, b.muted, t);
    o.accent = mr_lerp_col(a.accent, b.accent, t);
    o.accent_hi = mr_lerp_col(a.accent_hi, b.accent_hi, t);
    o.accent_fill = mr_lerp_col(a.accent_fill, b.accent_fill, t);
    o.accent_lo = mr_lerp_col(a.accent_lo, b.accent_lo, t);
    o.groove = mr_lerp_col(a.groove, b.groove, t);
    o.popup = mr_lerp_col(a.popup, b.popup, t);
    o.ink = mr_lerp_col(a.ink, b.ink, t);
    return o;
}
static MrTheme g_theme_cur, g_theme_from;
static float g_theme_t = 1.0f;
static float g_dt = 1.0f / 72.0f;
static bool g_anim_inited = false;
static bool g_mr_anim = false; /* true while any UI animation still needs redraw frames */
static float mr_approach(float cur, float target, float rate, float dt) {
    float nv = cur + (target - cur) * (1.0f - expf(-rate * dt));
    if (fabsf(nv - target) > 0.004f) g_mr_anim = true;
    return nv;
}
static float mr_ease_out(float t) { t = mr_c01(t); float u = 1.0f - t; return 1.0f - u * u * u; }
static float mr_ease_out_back(float t) {
    t = mr_c01(t);
    const float c1 = 1.70158f, c3 = c1 + 1.0f;
    float u = t - 1.0f;
    return 1.0f + c3 * u * u * u + c1 * u * u;
}

/* Apply a palette to the ImGui style colours. */
static void mr_theme_apply_colors(const MrTheme &t) {
    ImVec4 *c = ImGui::GetStyle().Colors;
    c[ImGuiCol_Text] = mr_tv(t.text);
    c[ImGuiCol_TextDisabled] = mr_tv(t.muted);
    c[ImGuiCol_WindowBg] = mr_tv(t.win, 0.0f); /* we paint our own opaque rounded background */
    c[ImGuiCol_ChildBg] = mr_tv(t.card, 0.99f);
    c[ImGuiCol_PopupBg] = mr_tv(t.popup, 0.99f);
    c[ImGuiCol_Border] = mr_tv(t.border, 0.85f);
    c[ImGuiCol_BorderShadow] = mr_v4(0.0f, 0.0f, 0.0f, 0.0f);
    c[ImGuiCol_TitleBg] = c[ImGuiCol_TitleBgActive] = c[ImGuiCol_TitleBgCollapsed] = mr_tv(t.bar);
    c[ImGuiCol_FrameBg] = c[ImGuiCol_Button] = mr_tv(t.tile);
    c[ImGuiCol_FrameBgHovered] = mr_tv(t.tile_hov);
    c[ImGuiCol_FrameBgActive] = mr_tv(t.tile_act);
    c[ImGuiCol_ButtonHovered] = mr_tv(t.accent);
    c[ImGuiCol_ButtonActive] = mr_tv(t.accent_hi);
    c[ImGuiCol_Header] = mr_tv(t.accent, 0.20f);
    c[ImGuiCol_HeaderHovered] = mr_tv(t.accent, 0.30f);
    c[ImGuiCol_HeaderActive] = mr_tv(t.accent, 0.40f);
    c[ImGuiCol_CheckMark] = mr_tv(t.accent_hi);
    c[ImGuiCol_SliderGrab] = mr_tv(t.accent);
    c[ImGuiCol_SliderGrabActive] = mr_tv(t.accent_hi);
    c[ImGuiCol_ScrollbarBg] = mr_v4(0.0f, 0.0f, 0.0f, 0.0f);
    c[ImGuiCol_ScrollbarGrab] = mr_tv(t.border, 0.90f);
    c[ImGuiCol_ScrollbarGrabHovered] = mr_tv(t.accent_hi, 0.95f);
    c[ImGuiCol_ScrollbarGrabActive] = mr_tv(t.accent_hi);
    c[ImGuiCol_Separator] = mr_tv(t.border, 0.55f);
    c[ImGuiCol_ResizeGrip] = c[ImGuiCol_ResizeGripHovered] = c[ImGuiCol_ResizeGripActive] = mr_v4(0.0f, 0.0f, 0.0f, 0.0f);
    c[ImGuiCol_TextSelectedBg] = mr_tv(t.accent, 0.35f);
}

/* Switch to a preset theme; the colours blend over about 0.3 s. */
static void mr_theme_apply(int idx) {
    if (idx < 0 || idx >= mr_theme_count()) idx = MR_THEME_DEFAULT;
    if (idx == g_theme_idx) return;
    g_theme_from = g_theme_cur;
    g_theme_idx = idx;
    g_theme_t = 0.0f;
}
static void mr_theme_tick(float dt) {
    if (g_theme_t >= 1.0f) return;
    g_mr_anim = true;
    g_theme_t = fminf(1.0f, g_theme_t + dt * (1.0f / 0.30f));
    float e = mr_c01(g_theme_t);
    e = e * e * (3.0f - 2.0f * e);
    g_theme_cur = mr_lerp_theme(g_theme_from, g_themes[g_theme_idx], e);
    mr_theme_apply_colors(g_theme_cur);
}

/* Style geometry plus the default preset theme. */
static void mr_ui_style(ImGuiStyle &s, ImGuiIO &io) {
    s.WindowRounding = 14.0f;
    s.ChildRounding = 5.0f;
    s.FrameRounding = 4.0f;
    s.GrabRounding = 4.0f;
    s.PopupRounding = 5.0f;
    s.ScrollbarRounding = 3.0f;
    s.TabRounding = 4.0f;
    s.WindowBorderSize = 0.0f;
    s.ChildBorderSize = 0.0f;
    s.FrameBorderSize = 0.0f;
    s.PopupBorderSize = 1.0f;
    s.WindowPadding = ImVec2(10.0f, 10.0f);
    s.FramePadding = ImVec2(9.0f, 5.0f);
    s.ItemSpacing = ImVec2(8.0f, 6.0f);
    s.ItemInnerSpacing = ImVec2(8.0f, 5.0f);
    s.ScrollbarSize = 6.0f;
    s.GrabMinSize = 10.0f;
    io.FontGlobalScale = 1.0f;
    g_theme_cur = g_themes[g_theme_idx];
    g_theme_from = g_theme_cur;
    g_theme_t = 1.0f;
    mr_theme_apply_colors(g_theme_cur);
}

/* Keyboard style (kept for the hidden keyboard context used by menu.cpp). */
static void mr_kb_style(ImGuiStyle &s, ImGuiIO &io) {
    s.WindowRounding = 6.0f;
    s.ChildRounding = 5.0f;
    s.FrameRounding = 4.0f;
    s.GrabRounding = 4.0f;
    s.PopupRounding = 5.0f;
    s.ScrollbarRounding = 3.0f;
    s.TabRounding = 4.0f;
    s.WindowBorderSize = 1.0f;
    s.WindowPadding = ImVec2(14.0f, 12.0f);
    s.FramePadding = ImVec2(12.0f, 7.0f);
    s.ItemSpacing = ImVec2(8.0f, 10.0f);
    io.FontGlobalScale = 1.2f;
    ImVec4 *c = s.Colors;
    c[ImGuiCol_WindowBg] = mr_v4(0.047f, 0.059f, 0.090f, 0.90f);
    c[ImGuiCol_Border] = mr_v4(0.240f, 0.280f, 0.380f, 0.55f);
    c[ImGuiCol_Button] = mr_v4(0.102f, 0.122f, 0.173f, 0.95f);
    c[ImGuiCol_ButtonHovered] = mr_v4(0.306f, 0.514f, 1.000f, 0.98f);
    c[ImGuiCol_FrameBgHovered] = mr_v4(0.306f, 0.514f, 1.000f, 0.98f);
    c[ImGuiCol_SliderGrab] = mr_v4(0.306f, 0.514f, 1.000f, 0.98f);
    c[ImGuiCol_Text] = mr_v4(0.902f, 0.910f, 0.937f, 1.00f);
}

/* ------------------------------ hidden keyboard ------------------------------ */
/* Kept so menu.cpp keeps compiling; the search button is gone so g_kb_open
 * stays false and the keyboard panel is never opened. */
static char g_searchbuf[64] = {0};
static bool g_kb_open = false;
static bool g_kb_shift = false;
static bool g_minimized = false;

static void kb_close(void) { g_kb_open = false; }
static void kb_append(char c) {
    size_t len = strlen(g_searchbuf);
    if (len + 1 >= sizeof(g_searchbuf)) return;
    g_searchbuf[len] = c;
    g_searchbuf[len + 1] = 0;
}
static void kb_backspace(void) {
    size_t len = strlen(g_searchbuf);
    if (len > 0) g_searchbuf[len - 1] = 0;
}
static void kb_drawrow(const char *row, float keysize) {
    int n = (int)strlen(row);
    if (n == 0) return;
    float spacing = ImGui::GetStyle().ItemSpacing.x;
    float avail = ImGui::GetContentRegionAvail().x;
    float row_w = n * keysize + (n - 1) * spacing;
    float pad = (avail - row_w) * 0.5f;
    if (pad > 0) ImGui::SetCursorPosX(ImGui::GetCursorPosX() + pad);
    for (int i = 0; i < n; ++i) {
        char ch = row[i];
        char label[2] = {g_kb_shift ? (char)toupper((unsigned char)ch) : ch, 0};
        if (ImGui::Button(label, ImVec2(keysize, keysize)))
            kb_append(g_kb_shift ? (char)toupper((unsigned char)ch) : ch);
        if (i + 1 < n) ImGui::SameLine();
    }
}
static void kb_drawkeys(float keysize) {
    kb_drawrow("1234567890", keysize);
    kb_drawrow("qwertyuiop", keysize);
    kb_drawrow("asdfghjkl", keysize);
    float spacing = ImGui::GetStyle().ItemSpacing.x;
    float avail = ImGui::GetContentRegionAvail().x;
    float specw = keysize * 2.0f;
    float row3_w = specw + spacing + 7 * keysize + 6 * spacing;
    float pad3 = (avail - row3_w) * 0.5f;
    if (pad3 > 0) ImGui::SetCursorPosX(ImGui::GetCursorPosX() + pad3);
    ImGui::PushStyleColor(ImGuiCol_Button, g_kb_shift ? ImGui::GetStyle().Colors[ImGuiCol_ButtonActive]
                                                      : ImGui::GetStyle().Colors[ImGuiCol_Button]);
    if (ImGui::Button("shift", ImVec2(specw, keysize))) g_kb_shift = !g_kb_shift;
    ImGui::PopStyleColor();
    ImGui::SameLine();
    const char *row3 = "zxcvbnm";
    int n3 = (int)strlen(row3);
    for (int i = 0; i < n3; ++i) {
        char ch = row3[i];
        char label[2] = {g_kb_shift ? (char)toupper((unsigned char)ch) : ch, 0};
        if (ImGui::Button(label, ImVec2(keysize, keysize)))
            kb_append(g_kb_shift ? (char)toupper((unsigned char)ch) : ch);
        if (i + 1 < n3) ImGui::SameLine();
    }
    float spacew = keysize * 5.0f;
    float backw = keysize * 1.5f;
    float donew = keysize * 1.5f;
    float row4_w = backw + spacing + spacew + spacing + donew;
    float pad4 = (avail - row4_w) * 0.5f;
    if (pad4 > 0) ImGui::SetCursorPosX(ImGui::GetCursorPosX() + pad4);
    if (ImGui::Button("back", ImVec2(backw, keysize))) kb_backspace();
    ImGui::SameLine();
    if (ImGui::Button(" ", ImVec2(spacew, keysize))) kb_append(' ');
    ImGui::SameLine();
    if (ImGui::Button("done", ImVec2(donew, keysize))) kb_close();
}
static void mr_kb_draw(void) {
    if (!g_kb_open) return;
    ImGuiIO &io = ImGui::GetIO();
    ImGui::SetNextWindowPos(ImVec2(0, 0));
    ImGui::SetNextWindowSize(io.DisplaySize);
    ImGui::Begin("##kbwin", nullptr,
                 ImGuiWindowFlags_NoTitleBar | ImGuiWindowFlags_NoResize | ImGuiWindowFlags_NoMove |
                     ImGuiWindowFlags_NoCollapse | ImGuiWindowFlags_NoSavedSettings |
                     ImGuiWindowFlags_NoBringToFrontOnFocus | ImGuiWindowFlags_NoScrollbar |
                     ImGuiWindowFlags_NoScrollWithMouse);
    kb_drawkeys(32.0f);
    ImGui::End();
}

/* ------------------------------ premium widgets ------------------------------ */
static ImU32 mr_alpha(ImU32 c, float a) {
    a = mr_c01(a);
    return (c & ~IM_COL32_A_MASK) | ((ImU32)(a * 255.0f + 0.5f) << IM_COL32_A_SHIFT);
}
static ImU32 mr_bright(ImU32 c, int add, float alpha) {
    int r = (int)((c >> IM_COL32_R_SHIFT) & 0xFF) + add;
    int g = (int)((c >> IM_COL32_G_SHIFT) & 0xFF) + add;
    int b = (int)((c >> IM_COL32_B_SHIFT) & 0xFF) + add;
    if (r > 255) r = 255;
    if (g > 255) g = 255;
    if (b > 255) b = 255;
    return IM_COL32(r, g, b, (int)(mr_c01(alpha) * 255.0f + 0.5f));
}

static ImFont *mr_small_font(void) {
    ImGuiIO &io = ImGui::GetIO();
    if (io.Fonts->Fonts.Size > 1) return io.Fonts->Fonts[1];
    return ImGui::GetFont();
}
static float mr_small_size(void) {
    ImGuiIO &io = ImGui::GetIO();
    ImFont *f = mr_small_font();
    return f->FontSize * f->Scale * io.FontGlobalScale * (io.Fonts->Fonts.Size > 1 ? 1.0f : 0.82f);
}
static void mr_text_centered(ImDrawList *dl, ImFont *font, float size, ImVec2 center, ImU32 col, const char *txt) {
    ImVec2 ts = font->CalcTextSizeA(size, FLT_MAX, 0.0f, txt);
    dl->AddText(font, size, ImVec2(center.x - ts.x * 0.5f, center.y - ts.y * 0.5f), col, txt);
}
static void mr_text_right(ImDrawList *dl, ImFont *font, float size, ImVec2 topright, ImU32 col, const char *txt) {
    ImVec2 ts = font->CalcTextSizeA(size, FLT_MAX, 0.0f, txt);
    dl->AddText(font, size, ImVec2(topright.x - ts.x, topright.y), col, txt);
}
static void mr_uppercase(const char *src, char *dst, size_t cap) {
    size_t i = 0;
    for (; src && src[i] && i + 1 < cap; i++) dst[i] = (char)toupper((unsigned char)src[i]);
    dst[i] = 0;
}
static void mr_mod_value_str(const MrMod &m, char *out, size_t cap) {
    snprintf(out, cap, m.fmt ? m.fmt : "%.2f", m.value);
}

/* ---- smooth rounded rectangles ---- */
/* ImGui's own rounded rects use only 3 arc segments per corner, which shows
 * facets at small radii. These helpers build a finer clockwise outline and
 * reuse ImDrawList's anti-aliased convex fill. */
static int mr_rrect_points(ImVec2 *pts, ImVec2 p, ImVec2 q, float r) {
    float hw = q.x - p.x, hh = q.y - p.y;
    float maxr = (hw < hh ? hw : hh) * 0.5f;
    if (r > maxr) r = maxr;
    if (r < 0.5f) {
        pts[0] = p; pts[1] = ImVec2(q.x, p.y); pts[2] = q; pts[3] = ImVec2(p.x, q.y);
        return 4;
    }
    int seg = (int)ceilf(r * 1.5f);
    if (seg < 4) seg = 4;
    if (seg > 8) seg = 8;
    const float cx[4] = {p.x + r, q.x - r, q.x - r, p.x + r};
    const float cy[4] = {p.y + r, p.y + r, q.y - r, q.y - r};
    const float a0[4] = {3.14159265f, -1.5707963f, 0.0f, 1.5707963f};
    const float step = 1.5707963f / (float)seg;
    int n = 0;
    for (int c = 0; c < 4; c++) {
        for (int i = 0; i <= seg; i++) {
            float a = a0[c] + step * (float)i;
            pts[n].x = cx[c] + cosf(a) * r;
            pts[n].y = cy[c] + sinf(a) * r;
            n++;
        }
    }
    return n;
}
static void mr_fill_rrect(ImDrawList *dl, ImVec2 p, ImVec2 q, ImU32 col, float r) {
    if (((col >> IM_COL32_A_SHIFT) & 0xFFu) == 0u) return;
    if (q.x <= p.x || q.y <= p.y) return;
    if (r < 0.5f) { dl->AddRectFilled(p, q, col); return; }
    ImVec2 pts[40];
    int n = mr_rrect_points(pts, p, q, r);
    dl->AddConvexPolyFilled(pts, n, col);
}
/* Filled rounded rect with a border of thickness t on the inside. The inner
 * fill must be opaque so it covers the border fill. */
static void mr_frame_rrect(ImDrawList *dl, ImVec2 p, ImVec2 q, float r, float t, ImU32 fill, ImU32 border) {
    if (t < 0.25f) { mr_fill_rrect(dl, p, q, fill, r); return; }
    mr_fill_rrect(dl, p, q, border, r);
    float ri = r - t;
    if (ri < 0.0f) ri = 0.0f;
    mr_fill_rrect(dl, ImVec2(p.x + t, p.y + t), ImVec2(q.x - t, q.y - t), fill, ri);
}

/* ---- animation state ---- */
static float g_mod_hov[M_COUNT];
static float g_mod_act[M_COUNT];
static float g_mod_on[M_COUNT];
static float g_mod_vis[M_COUNT];
static float g_mod_flash[M_COUNT];
static bool g_mod_init[M_COUNT];
static float g_mod_prev_val[M_COUNT];
static float g_tab_sel[MR_CAT_MAX + 1];
static float g_tab_hov[MR_CAT_MAX + 1];
static float g_tab_act[MR_CAT_MAX + 1];
static float g_theme_hov[8];
static float g_theme_sel[8];
static float g_theme_pop[8];
static float g_min_hov = 0.0f, g_min_act = 0.0f;

/* ---- custom tooltip ---- */
static int mr_wrap_text(ImFont *font, float fs, const char *src, float wrap_w, char lines[][96], int max_lines) {
    int nl = 0;
    const char *s = src ? src : "";
    while (*s && nl < max_lines) {
        while (*s == ' ' || *s == '\n' || *s == '\t') s++;
        if (!*s) break;
        char line[96];
        int len = 0;
        line[0] = 0;
        while (*s && *s != '\n') {
            const char *we = s;
            while (*we && *we != ' ' && *we != '\n' && *we != '\t') we++;
            int wl = (int)(we - s);
            char cand[96];
            memcpy(cand, line, (size_t)len);
            int clen = len;
            if (clen > 0 && clen < 95) cand[clen++] = ' ';
            if (clen + wl > 95) break;
            memcpy(cand + clen, s, (size_t)wl);
            clen += wl;
            cand[clen] = 0;
            if (len > 0 && font->CalcTextSizeA(fs, FLT_MAX, 0.0f, cand).x > wrap_w) break;
            memcpy(line, cand, (size_t)clen + 1);
            len = clen;
            s = we;
            while (*s == ' ' || *s == '\t') s++;
        }
        if (len == 0) {
            while (*s && *s != ' ' && *s != '\n' && *s != '\t' && len < 95) line[len++] = *s++;
            line[len] = 0;
        }
        memcpy(lines[nl], line, (size_t)len + 1);
        nl++;
    }
    return nl;
}
static void mr_tooltip(const char *desc, const char *hint) {
    ImDrawList *fdl = ImGui::GetForegroundDrawList();
    ImGuiIO &io = ImGui::GetIO();
    ImFont *font = ImGui::GetFont();
    float fs = ImGui::GetFontSize();
    ImFont *sf = mr_small_font();
    float ss = mr_small_size();
    const float wrap_w = 250.0f, pad_x = 11.0f, pad_y = 9.0f, line_h = fs + 4.0f;
    char lines[10][96];
    int nl = mr_wrap_text(font, fs, desc, wrap_w, lines, 10);
    float tw = 0.0f;
    for (int i = 0; i < nl; i++) {
        float lw = font->CalcTextSizeA(fs, FLT_MAX, 0.0f, lines[i]).x;
        if (lw > tw) tw = lw;
    }
    bool has_hint = hint && hint[0];
    if (has_hint) {
        float hw = sf->CalcTextSizeA(ss, FLT_MAX, 0.0f, hint).x;
        if (hw > tw) tw = hw;
    }
    float w = tw + pad_x * 2.0f;
    float h = pad_y * 2.0f + (float)nl * line_h + (has_hint ? 5.0f + ss : 0.0f);
    ImVec2 pos(io.MousePos.x + 14.0f, io.MousePos.y + 18.0f);
    if (pos.x + w > io.DisplaySize.x - 4.0f) pos.x = io.DisplaySize.x - 4.0f - w;
    if (pos.y + h > io.DisplaySize.y - 4.0f) pos.y = io.DisplaySize.y - 4.0f - h;
    if (pos.x < 4.0f) pos.x = 4.0f;
    if (pos.y < 4.0f) pos.y = 4.0f;
    ImVec2 q(pos.x + w, pos.y + h);
    ImU32 popup = g_theme_cur.popup;
    ImU32 border = ImGui::GetColorU32(ImGuiCol_Border);
    mr_fill_rrect(fdl, ImVec2(pos.x + 1.5f, pos.y + 2.5f), ImVec2(q.x + 1.5f, q.y + 2.5f), IM_COL32(0, 0, 0, 90), 6.0f);
    mr_frame_rrect(fdl, pos, q, 5.0f, 1.0f, popup, mr_over(popup, mr_alpha(border, 0.90f)));
    float ty = pos.y + pad_y;
    for (int i = 0; i < nl; i++) {
        fdl->AddText(font, fs, ImVec2(pos.x + pad_x, ty), g_theme_cur.text, lines[i]);
        ty += line_h;
    }
    if (has_hint) fdl->AddText(sf, ss, ImVec2(pos.x + pad_x, ty + 3.0f), g_theme_cur.muted, hint);
}

static int g_cur_tab = 0;

static bool mr_is_slider(const MrMod &m) { return m.kind == MR_SLIDER || m.kind == MR_SETTING; }
static float mr_mod_height(const MrMod &m) { return mr_is_slider(m) ? 52.0f : 30.0f; }

/* Slider mapping between track position t (0..1) and value. logscale 1 is a
 * log curve for ranges > 0, logscale 2 is quadratic so 0..10000 keeps useful
 * resolution at the low end. */
static float mr_slider_to_t(const MrMod &m, float v) {
    v = v < m.vmin ? m.vmin : (v > m.vmax ? m.vmax : v);
    if (m.logscale == 1 && m.vmin > 0.f) return logf(v / m.vmin) / logf(m.vmax / m.vmin);
    if (m.logscale == 2) return sqrtf((v - m.vmin) / (m.vmax - m.vmin));
    return (v - m.vmin) / (m.vmax - m.vmin);
}
/* The value snaps to its step, and snaps to the default (= off) when the knob
 * is within 2% of the track around the default tick, so turning a slider off
 * does not need pixel accuracy. */
static float mr_slider_from_t(const MrMod &m, float t) {
    t = mr_c01(t);
    float v;
    if (m.logscale == 1 && m.vmin > 0.f) v = m.vmin * powf(m.vmax / m.vmin, t);
    else if (m.logscale == 2) v = m.vmin + (m.vmax - m.vmin) * t * t;
    else v = m.vmin + (m.vmax - m.vmin) * t;
    if (m.vstep > 0.f) v = m.vmin + floorf((v - m.vmin) / m.vstep + 0.5f) * m.vstep;
    if (v > m.vmax) v = m.vmax;
    if (v < m.vmin) v = m.vmin;
    if (fabsf(mr_slider_to_t(m, v) - mr_slider_to_t(m, m.vdef)) <= 0.02f) v = m.vdef;
    return v;
}

/* Row layout for one tab. Rows always keep an 8 px gap, so every tile reads
 * as its own piece even in a long list (the card scrolls). A list that only
 * just misses the card may tighten the gap down to 5 px to stay on one
 * screen. When the list is short, rows stretch by up to 14 px and any
 * leftover space is split above and below so the card is filled evenly. */
struct MrRowLayout {
    float y[MR_CAT_MODS];
    float h[MR_CAT_MODS];
    float gap;
    float top_off;
    float total;
};
static void mr_layout_cat(const MrCat &cat, float avail, MrRowLayout *L) {
    int n = cat.n;
    if (n > MR_CAT_MODS) n = MR_CAT_MODS;
    float sum = 0.0f;
    for (int i = 0; i < n; i++) {
        L->h[i] = mr_mod_height(g_mods[cat.mods[i]]);
        sum += L->h[i];
    }
    float gap = 8.0f;
    if (n > 1 && sum + gap * (float)(n - 1) > avail) {
        float fit = (avail - sum) / (float)(n - 1);
        if (fit >= 5.0f) gap = fit;
    }
    float nat = sum + (n > 1 ? gap * (float)(n - 1) : 0.0f);
    float top_off = 0.0f;
    if (n > 0 && nat < avail) {
        float extra = avail - nat;
        float per = fminf(14.0f, extra / (float)n);
        for (int i = 0; i < n; i++) L->h[i] += per;
        extra -= per * (float)n;
        top_off = extra * 0.5f;
    }
    L->gap = gap;
    L->top_off = top_off;
    float y = top_off;
    for (int i = 0; i < n; i++) {
        L->y[i] = y;
        y += L->h[i] + gap;
    }
    L->total = n > 0 ? y - gap : 0.0f;
}

/* Row tile: opaque surface with a crisp 1.5 px border. hov, act, on and flash
 * are 0..1 animation weights. bg is the opaque surface behind the tile (used
 * to blend the translucent border). Returns the final fill colour. */
static ImU32 mr_row_paint(ImDrawList *dl, ImVec2 p, ImVec2 q, float rounding, ImU32 bg,
                          float hov, float act, float on, float flash) {
    ImU32 accent = ImGui::GetColorU32(ImGuiCol_ButtonHovered);
    ImU32 accent_hi = mr_bright(accent, 46, 1.0f);
    ImU32 border = ImGui::GetColorU32(ImGuiCol_Border);
    ImU32 tile = ImGui::GetColorU32(ImGuiCol_FrameBg);
    ImU32 tile_hov = ImGui::GetColorU32(ImGuiCol_FrameBgHovered);
    ImU32 tile_act = ImGui::GetColorU32(ImGuiCol_FrameBgActive);
    /* Press: the tile shrinks by up to 1 px. */
    float in = act * 1.0f;
    ImVec2 a(p.x + in, p.y + in), b(q.x - in, q.y - in);
    float rr = rounding - in;
    if (rr < 0.5f) rr = 0.5f;
    ImU32 fill = mr_lerp_col(tile, tile_hov, hov);
    fill = mr_lerp_col(fill, tile_act, act);
    float ov = 0.24f * on + 0.02f * on * hov + 0.10f * act + 0.20f * flash;
    fill = mr_over(fill, mr_alpha(accent, ov));
    ImU32 b0 = mr_over(bg, mr_alpha(border, 0.80f));
    ImU32 b1 = mr_over(bg, mr_alpha(mr_bright(border, 22, 1.0f), 0.95f));
    ImU32 bon = mr_over(bg, mr_alpha(accent, 0.95f));
    ImU32 bc = mr_lerp_col(b0, b1, hov);
    bc = mr_lerp_col(bc, bon, on);
    float hi = act;
    if (on * hov > hi) hi = on * hov;
    if (flash > hi) hi = flash;
    bc = mr_lerp_col(bc, accent_hi, mr_c01(hi));
    mr_frame_rrect(dl, a, b, rr, 1.5f, fill, bc);
    return fill;
}

/* One-shot button surface: hover and click use the accent border and fill. */
static ImU32 mr_button_paint(ImDrawList *dl, ImVec2 p, ImVec2 q, float rounding, ImU32 bg,
                             float hov, float act, float flash) {
    ImU32 accent = ImGui::GetColorU32(ImGuiCol_ButtonHovered);
    ImU32 accent_hi = mr_bright(accent, 46, 1.0f);
    ImU32 border = ImGui::GetColorU32(ImGuiCol_Border);
    ImU32 tile = ImGui::GetColorU32(ImGuiCol_FrameBg);
    ImU32 tile_hov = ImGui::GetColorU32(ImGuiCol_FrameBgHovered);
    ImU32 tile_act = ImGui::GetColorU32(ImGuiCol_FrameBgActive);
    float in = act * 1.0f;
    ImVec2 a(p.x + in, p.y + in), b(q.x - in, q.y - in);
    float rr = rounding - in;
    if (rr < 0.5f) rr = 0.5f;
    ImU32 fill = mr_lerp_col(tile, tile_hov, hov);
    fill = mr_lerp_col(fill, tile_act, act);
    float ov = 0.18f * hov + 0.32f * act + 0.30f * flash * (1.0f - act);
    fill = mr_over(fill, mr_alpha(accent, ov));
    ImU32 b0 = mr_over(bg, mr_alpha(border, 0.80f));
    ImU32 bon = mr_over(bg, mr_alpha(accent, 0.95f));
    ImU32 bc = mr_lerp_col(b0, bon, hov);
    bc = mr_lerp_col(bc, accent_hi, mr_c01(act + flash));
    mr_frame_rrect(dl, a, b, rr, 1.5f, fill, bc);
    return fill;
}

/* Toggle mods: elevated tile with a toggle switch on the right. */
static void mr_toggle_row(MrMod &m, float h) {
    ImDrawList *dl = ImGui::GetWindowDrawList();
    int id = (int)(&m - g_mods);
    float w = ImGui::GetContentRegionAvail().x;
    ImVec2 p = ImGui::GetCursorScreenPos();

    ImGui::PushID(id);
    bool clicked = ImGui::InvisibleButton("##row", ImVec2(w, h));
    bool hov = ImGui::IsItemHovered();
    bool held = ImGui::IsItemActive();
    ImGui::PopID();
    if (clicked) { m.enabled = !m.enabled; g_mod_flash[id] = 1.0f; }

    g_mod_hov[id] = mr_approach(g_mod_hov[id], hov ? 1.0f : 0.0f, 18.0f, g_dt);
    g_mod_act[id] = mr_approach(g_mod_act[id], held ? 1.0f : 0.0f, 30.0f, g_dt);
    g_mod_on[id] = mr_approach(g_mod_on[id], m.enabled ? 1.0f : 0.0f, 18.0f, g_dt);
    if (g_mod_flash[id] > 0.0f) {
        g_mr_anim = true;
        g_mod_flash[id] -= g_dt / 0.32f;
        if (g_mod_flash[id] < 0.0f) g_mod_flash[id] = 0.0f;
    }
    float hw = g_mod_hov[id], aw = g_mod_act[id], onw = g_mod_on[id], fl = g_mod_flash[id];

    ImVec2 q(p.x + w, p.y + h);
    ImU32 accent = ImGui::GetColorU32(ImGuiCol_ButtonHovered);
    ImU32 accent_hi = mr_bright(accent, 46, 1.0f);
    ImU32 accent_fill = mr_bright(accent, -8, 1.0f);
    ImU32 text = ImGui::GetColorU32(ImGuiCol_Text);
    ImU32 border = ImGui::GetColorU32(ImGuiCol_Border);
    ImU32 groove = g_theme_cur.groove;

    ImU32 fill = mr_row_paint(dl, p, q, 5.0f, g_theme_cur.card, hw, aw, onw, 0.0f);

    ImFont *font = ImGui::GetFont();
    float fs = ImGui::GetFontSize();
    ImU32 lcol = mr_lerp_col(text, g_theme_cur.text, onw);
    dl->AddText(font, fs, ImVec2(p.x + 14.0f, p.y + (h - fs) * 0.5f + 0.5f), lcol, m.name);

    /* Toggle switch on the right: dark groove when off, accent with white knob on. */
    const float sw_w = 42.0f, sw_h = 22.0f;
    ImVec2 s0(q.x - 12.0f - sw_w, p.y + (h - sw_h) * 0.5f);
    ImVec2 s1(s0.x + sw_w, s0.y + sw_h);
    if (fl > 0.02f)
        mr_fill_rrect(dl, ImVec2(s0.x - 3.0f, s0.y - 3.0f), ImVec2(s1.x + 3.0f, s1.y + 3.0f), mr_alpha(accent, 0.30f * fl), 9.0f);
    float sin_ = aw * 1.0f;
    ImVec2 t0(s0.x + sin_, s0.y + sin_), t1(s1.x - sin_, s1.y - sin_);
    ImU32 trk = mr_lerp_col(groove, accent_fill, onw);
    ImU32 tb_off = mr_over(fill, mr_alpha(border, 0.80f + 0.20f * mr_c01(hw + aw)));
    ImU32 trb = mr_lerp_col(tb_off, accent_hi, onw);
    mr_frame_rrect(dl, t0, t1, 6.0f, 1.0f + 0.5f * onw, trk, trb);
    float kr = 8.0f + 1.3f * fl;
    float kx = s0.x + 11.0f + (sw_w - 22.0f) * onw;
    ImVec2 kc(kx, (s0.y + s1.y) * 0.5f);
    dl->AddCircleFilled(ImVec2(kc.x, kc.y + 1.0f), kr, IM_COL32(0, 0, 0, 90), 28);
    dl->AddCircleFilled(kc, kr, IM_COL32(255, 255, 255, 255), 28);
    dl->AddCircle(kc, kr, mr_alpha(border, 0.55f * (1.0f - onw)), 28, 1.0f);

    if (m.desc && hov) mr_tooltip(m.desc, nullptr);
}

/* One-shot mods: plain elevated tile with a chevron on the right. A click
 * flashes the row and nudges the chevron. */
static void mr_button_row(MrMod &m, float h) {
    ImDrawList *dl = ImGui::GetWindowDrawList();
    int id = (int)(&m - g_mods);
    float w = ImGui::GetContentRegionAvail().x;
    ImVec2 p = ImGui::GetCursorScreenPos();

    ImGui::PushID(id);
    bool clicked = ImGui::InvisibleButton("##btn", ImVec2(w, h));
    bool hov = ImGui::IsItemHovered();
    bool held = ImGui::IsItemActive();
    ImGui::PopID();
    if (clicked) { m.enabled = true; g_mod_flash[id] = 1.0f; }

    g_mod_hov[id] = mr_approach(g_mod_hov[id], hov ? 1.0f : 0.0f, 18.0f, g_dt);
    g_mod_act[id] = mr_approach(g_mod_act[id], held ? 1.0f : 0.0f, 30.0f, g_dt);
    if (g_mod_flash[id] > 0.0f) {
        g_mr_anim = true;
        g_mod_flash[id] -= g_dt / 0.38f;
        if (g_mod_flash[id] < 0.0f) g_mod_flash[id] = 0.0f;
    }
    float hw = g_mod_hov[id], aw = g_mod_act[id], fl = g_mod_flash[id];

    ImVec2 q(p.x + w, p.y + h);
    ImU32 accent_hi = mr_bright(ImGui::GetColorU32(ImGuiCol_ButtonHovered), 46, 1.0f);
    ImU32 text = ImGui::GetColorU32(ImGuiCol_Text);
    mr_button_paint(dl, p, q, 5.0f, g_theme_cur.card, hw, aw, fl);

    ImFont *font = ImGui::GetFont();
    float fs = ImGui::GetFontSize();
    dl->AddText(font, fs, ImVec2(p.x + 14.0f, p.y + (h - fs) * 0.5f + 0.5f), text, m.name);

    /* Chevron on the right; slides a few px and returns on click. */
    float ccx = q.x - 20.0f + 3.5f * fl, ccy = p.y + h * 0.5f;
    ImU32 ccol = mr_lerp_col(text, accent_hi, mr_c01(hw + aw + fl));
    ImVec2 ch[3] = {ImVec2(ccx - 3.0f, ccy - 5.0f), ImVec2(ccx + 2.0f, ccy), ImVec2(ccx - 3.0f, ccy + 5.0f)};
    dl->AddPolyline(ch, 3, ccol, 0, 2.2f);

    if (m.desc && hov) mr_tooltip(m.desc, "Click to use once");
}

/* Slider mods: label left, value chip right, thick track with a gradient fill
 * and a raised knob. The knob, fill, chip and glow are eased, and the chip
 * pulses briefly when the value changes. */
static void mr_slider_row(MrMod &m, float h) {
    ImDrawList *dl = ImGui::GetWindowDrawList();
    int id = (int)(&m - g_mods);
    float w = ImGui::GetContentRegionAvail().x;
    ImVec2 p = ImGui::GetCursorScreenPos();
    const float x0 = p.x + 18.0f, x1 = p.x + w - 18.0f;

    ImGui::PushID(id);
    ImGui::InvisibleButton("##sld", ImVec2(w, h));
    bool hov = ImGui::IsItemHovered();
    bool act = ImGui::IsItemActive();
    ImGui::PopID();

    if (act && x1 > x0) {
        float t = (ImGui::GetIO().MousePos.x - x0) / (x1 - x0);
        float nv = mr_slider_from_t(m, t);
        if (nv != m.value) m.value = nv;
    }
    if (m.kind == MR_SLIDER) m.enabled = fabsf(m.value - m.vdef) > 1e-4f;
    bool setting = m.kind == MR_SETTING;
    float tv = mr_slider_to_t(m, m.value);
    if (!g_mod_init[id]) {
        g_mod_init[id] = true;
        g_mod_vis[id] = tv;
        g_mod_prev_val[id] = m.value;
    }
    if (fabsf(m.value - g_mod_prev_val[id]) > 1e-4f) {
        g_mod_prev_val[id] = m.value;
        if (!setting) g_mod_flash[id] = 1.0f;
    }
    g_mod_vis[id] = mr_approach(g_mod_vis[id], tv, 30.0f, g_dt);
    g_mod_hov[id] = mr_approach(g_mod_hov[id], hov ? 1.0f : 0.0f, 18.0f, g_dt);
    g_mod_act[id] = mr_approach(g_mod_act[id], act ? 1.0f : 0.0f, 30.0f, g_dt);
    g_mod_on[id] = mr_approach(g_mod_on[id], (m.kind == MR_SLIDER && m.enabled) ? 1.0f : 0.0f, 18.0f, g_dt);
    if (g_mod_flash[id] > 0.0f) {
        g_mr_anim = true;
        g_mod_flash[id] -= g_dt / 0.28f;
        if (g_mod_flash[id] < 0.0f) g_mod_flash[id] = 0.0f;
    }
    float hw = g_mod_hov[id], aw = g_mod_act[id], onw = g_mod_on[id], fl = g_mod_flash[id];
    float tvis = g_mod_vis[id];

    ImVec2 q(p.x + w, p.y + h);
    ImU32 accent = ImGui::GetColorU32(ImGuiCol_ButtonHovered);
    ImU32 accent_hi = mr_bright(accent, 46, 1.0f);
    ImU32 accent_lo = mr_bright(accent, -36, 1.0f);
    ImU32 accent_fill = mr_bright(accent, -8, 1.0f);
    ImU32 text = ImGui::GetColorU32(ImGuiCol_Text);
    ImU32 border = ImGui::GetColorU32(ImGuiCol_Border);
    ImU32 tile = ImGui::GetColorU32(ImGuiCol_FrameBg);
    ImU32 chip = mr_bright(tile, 18, 1.0f);
    ImU32 chip_brd = mr_bright(border, 18, 1.0f);
    ImU32 groove = g_theme_cur.groove;

    mr_row_paint(dl, p, q, 5.0f, g_theme_cur.card, hw, aw, onw, 0.0f);

    ImFont *font = ImGui::GetFont();
    float fs = ImGui::GetFontSize();
    ImFont *sf = mr_small_font();
    float ss = mr_small_size();
    const float th = 12.0f;
    const float cap = 4.0f;
    const float block_h = fs + 9.0f + th;
    float label_y = p.y + (h - block_h) * 0.5f;

    /* Label. */
    ImU32 lcol = mr_lerp_col(text, g_theme_cur.text, onw);
    dl->AddText(font, fs, ImVec2(x0, label_y), lcol, m.name);

    /* Value chip: solid accent with theme ink when on, raised tile chip with
     * white text when off. It pulses a little when the value changes. */
    char vb[40];
    mr_mod_value_str(m, vb, sizeof(vb));
    ImVec2 vs = sf->CalcTextSizeA(ss, FLT_MAX, 0.0f, vb);
    float cw = vs.x + 18.0f;
    if (cw < 38.0f) cw = 38.0f;
    const float ch = 20.0f;
    ImVec2 cc(x1 - cw * 0.5f, label_y + (fs - ch) * 0.5f + 0.5f + ch * 0.5f);
    float pw = cw * 0.5f + 1.5f * fl, ph = ch * 0.5f + 1.5f * fl;
    ImU32 cb = mr_lerp_col(chip, accent_fill, onw);
    ImU32 cbd_plain = mr_over(chip, mr_alpha(border, 0.90f));
    ImU32 cbd_hi = mr_lerp_col(cbd_plain, chip_brd, setting ? 1.0f : hw);
    ImU32 cbd = mr_lerp_col(cbd_hi, accent_hi, onw);
    ImU32 ct = mr_lerp_col(IM_COL32(255, 255, 255, 255), g_theme_cur.ink, onw);
    mr_frame_rrect(dl, ImVec2(cc.x - pw, cc.y - ph), ImVec2(cc.x + pw, cc.y + ph), 4.0f, 1.2f, cb, cbd);
    mr_text_centered(dl, sf, ss, cc, ct, vb);

    /* Inset groove. */
    float ty = label_y + fs + 9.0f;
    float kx = x0 + (x1 - x0) * tvis;
    ImU32 groove_brd = mr_over(groove, mr_alpha(border, 0.75f));
    mr_frame_rrect(dl, ImVec2(x0, ty), ImVec2(x1, ty + th), cap, 1.0f, groove, groove_brd);

    /* Filled part: same rounded outline as the groove, cut off at the knob,
     * with a gradient from accent_lo at the left cap to accent_hi at the
     * knob. The caps reuse the groove outline so no groove shows at the ends. */
    if (kx > x0 + 0.5f) {
        float mid = x0 + cap;
        dl->PushClipRect(ImVec2(x0, ty), ImVec2(kx, ty + th), true);
        mr_fill_rrect(dl, ImVec2(x0, ty), ImVec2(x1, ty + th), accent_hi, cap);
        mr_fill_rrect(dl, ImVec2(x0, ty), ImVec2(x0 + cap * 2.0f, ty + th), accent_lo, cap);
        float gx1 = kx < x1 - cap ? kx : x1 - cap;
        if (gx1 > mid) {
            ImU32 grad_end = mr_alpha(accent_hi, 0.0f);
            dl->AddRectFilledMultiColor(ImVec2(mid, ty), ImVec2(gx1, ty + th), accent_lo, grad_end, grad_end, accent_lo);
        }
        dl->PopClipRect();
    }

    /* Default (off) tick, drawn over the fill. */
    float td = mr_slider_to_t(m, m.vdef);
    if (td > 0.01f && td < 0.99f) {
        float dx = x0 + (x1 - x0) * td;
        int tick_a = (int)(190.0f - 75.0f * onw + 0.5f);
        dl->AddLine(ImVec2(dx, ty - 3.0f), ImVec2(dx, ty + th + 3.0f), IM_COL32(255, 255, 255, tick_a), 2.0f);
    }

    /* Knob with shadow and eased glow. */
    ImVec2 kc(kx, ty + th * 0.5f);
    float kr = 8.5f + 0.5f * hw + 0.5f * aw + 0.8f * fl;
    float glow_a = 0.22f * hw + 0.12f * aw + 0.10f * fl;
    dl->PushClipRect(p, q, true);
    if (glow_a > 0.01f) dl->AddCircleFilled(kc, kr + 2.0f * hw + 3.0f * aw + 2.0f * fl, mr_alpha(accent, glow_a), 36);
    dl->AddCircleFilled(ImVec2(kc.x, kc.y + 1.5f), kr + 0.5f, IM_COL32(0, 0, 0, 120), 28);
    dl->PopClipRect();
    dl->AddCircleFilled(kc, kr, IM_COL32(255, 255, 255, 255), 36);
    dl->AddCircle(kc, kr, mr_lerp_col(accent, accent_hi, mr_c01(onw + aw)), 36, 2.5f);
    dl->AddCircleFilled(kc, 3.6f, mr_lerp_col(accent_lo, accent, mr_c01(onw + aw)), 20);

    if (m.desc && hov) {
        char hint[96];
        if (setting) {
            snprintf(hint, sizeof(hint), "Drag to set. This is a setting, not a mod on/off.");
        } else {
            char db[40];
            MrMod dm = m;
            dm.value = m.vdef;
            mr_mod_value_str(dm, db, sizeof(db));
            snprintf(hint, sizeof(hint), "Drag to set. Default = off (%s).", db);
        }
        mr_tooltip(m.desc, hint);
    }
}

/* Label mods: read-only info row, the value text comes from m.desc live. */
static void mr_label_row(MrMod &m, float h) {
    ImDrawList *dl = ImGui::GetWindowDrawList();
    float w = ImGui::GetContentRegionAvail().x;
    ImVec2 p = ImGui::GetCursorScreenPos();
    ImVec2 q(p.x + w, p.y + h);
    ImU32 border = ImGui::GetColorU32(ImGuiCol_Border);
    mr_frame_rrect(dl, p, q, 5.0f, 1.0f, mr_alpha(g_theme_cur.panel, 0.90f),
                   mr_over(g_theme_cur.panel, mr_alpha(border, 0.55f)));
    ImFont *sf = mr_small_font();
    float ss = mr_small_size();
    dl->AddText(sf, ss, ImVec2(p.x + 14.0f, p.y + (h - ss) * 0.5f), g_theme_cur.muted, m.name);
    if (m.desc) mr_text_right(dl, sf, ss, ImVec2(q.x - 12.0f, p.y + (h - ss) * 0.5f), g_theme_cur.text, m.desc);
}

static void mr_mod_row(MrMod &m, float h) {
    if (m.kind == MR_LABEL) mr_label_row(m, h);
    else if (mr_is_slider(m)) mr_slider_row(m, h);
    else if (m.kind == MR_ONESHOT) mr_button_row(m, h);
    else mr_toggle_row(m, h);
}

/* Settings tab panel: surface with an accent header and a thin rule.
 * content_h is the height of the content placed below the header. */
static float mr_settings_panel(const char *title, float content_h) {
    ImDrawList *dl = ImGui::GetWindowDrawList();
    ImVec2 p = ImGui::GetCursorScreenPos();
    float w = ImGui::GetContentRegionAvail().x;
    const float pad = 8.0f, head = 14.0f, hgap = 8.0f;
    float h = pad + head + hgap + content_h + pad;
    ImU32 panel = g_theme_cur.panel;
    ImU32 border = ImGui::GetColorU32(ImGuiCol_Border);
    ImU32 accent = ImGui::GetColorU32(ImGuiCol_ButtonHovered);
    ImU32 accent_hi = mr_bright(accent, 46, 1.0f);
    mr_frame_rrect(dl, p, ImVec2(p.x + w, p.y + h), 5.0f, 1.0f, panel, mr_over(panel, mr_alpha(border, 0.60f)));
    ImFont *sf = mr_small_font();
    float ss = mr_small_size();
    ImVec2 hp(p.x + 12.0f, p.y + pad);
    mr_fill_rrect(dl, ImVec2(hp.x, hp.y + 2.0f), ImVec2(hp.x + 3.0f, hp.y + ss + 1.0f), accent, 1.5f);
    dl->AddText(sf, ss, ImVec2(hp.x + 9.0f, hp.y), accent_hi, title);
    float tx = hp.x + 9.0f + sf->CalcTextSizeA(ss, FLT_MAX, 0.0f, title).x + 8.0f;
    dl->AddLine(ImVec2(tx, hp.y + ss * 0.5f + 1.0f), ImVec2(p.x + w - 12.0f, hp.y + ss * 0.5f + 1.0f),
                mr_alpha(border, 0.45f), 1.0f);
    return h;
}

/* Settings tab: theme tile with a mini preview swatch, the theme name and a
 * check mark when it is the active theme. Hover and selection are eased and
 * the check badge pops in when the tile becomes active. */
static void mr_theme_tile(int idx, float w, float h) {
    ImDrawList *dl = ImGui::GetWindowDrawList();
    ImVec2 p = ImGui::GetCursorScreenPos();
    const MrTheme &t = g_themes[idx];
    ImGui::PushID(3000 + idx);
    bool clicked = ImGui::InvisibleButton("##theme", ImVec2(w, h));
    bool hov = ImGui::IsItemHovered();
    bool held = ImGui::IsItemActive();
    ImGui::PopID();
    if (clicked) { mr_theme_apply(idx); g_theme_pop[idx] = 1.0f; }
    g_theme_hov[idx] = mr_approach(g_theme_hov[idx], (hov || held) ? 1.0f : 0.0f, 18.0f, g_dt);
    g_theme_sel[idx] = mr_approach(g_theme_sel[idx], (g_theme_idx == idx) ? 1.0f : 0.0f, 20.0f, g_dt);
    if (g_theme_pop[idx] > 0.0f) {
        g_theme_pop[idx] -= g_dt / 0.32f;
        if (g_theme_pop[idx] < 0.0f) g_theme_pop[idx] = 0.0f;
    }
    float hw = g_theme_hov[idx], selw = g_theme_sel[idx], pop = g_theme_pop[idx];
    ImVec2 q(p.x + w, p.y + h);
    ImU32 accent = g_theme_cur.accent;
    ImU32 accent_hi = g_theme_cur.accent_hi;
    ImU32 ink = g_theme_cur.ink;
    if (pop > 0.02f)
        mr_fill_rrect(dl, ImVec2(p.x - 2.0f, p.y - 2.0f), ImVec2(q.x + 2.0f, q.y + 2.0f), mr_alpha(accent, 0.26f * pop), 7.0f);
    /* Tile drawn in the previewed theme's own colours. */
    ImU32 tfill = mr_lerp_col(t.tile, t.tile_hov, hw);
    if (selw > 0.01f) tfill = mr_over(tfill, mr_alpha(accent, 0.20f * selw));
    ImU32 tbrd = mr_over(tfill, mr_alpha(t.border, 0.85f));
    ImU32 bcol = mr_lerp_col(tbrd, accent_hi, selw);
    mr_frame_rrect(dl, p, q, 5.0f, 1.2f + 0.8f * selw, tfill, bcol);
    /* Mini preview swatch: window, accent bar, tile bar. */
    ImVec2 s0(p.x + 9.0f, p.y + (h - 26.0f) * 0.5f);
    ImVec2 s1(s0.x + 26.0f, s0.y + 26.0f);
    mr_frame_rrect(dl, s0, s1, 3.0f, 1.0f, t.win, mr_over(t.win, mr_alpha(t.border, 0.90f)));
    mr_fill_rrect(dl, ImVec2(s0.x + 5.0f, s0.y + 6.0f), ImVec2(s1.x - 5.0f, s0.y + 11.0f), t.accent, 1.5f);
    mr_fill_rrect(dl, ImVec2(s0.x + 5.0f, s0.y + 15.0f), ImVec2(s1.x - 5.0f, s0.y + 20.0f), t.tile, 1.5f);
    /* Name. */
    ImFont *font = ImGui::GetFont();
    float fs = ImGui::GetFontSize();
    dl->AddText(font, fs, ImVec2(s1.x + 9.0f, p.y + (h - fs) * 0.5f + 0.5f), t.text, t.name);
    /* Check badge: scales in with a small overshoot when selected. */
    if (selw > 0.02f) {
        float sc = 0.55f + 0.45f * mr_ease_out_back(selw) + 0.18f * pop;
        float cx = q.x - 17.0f, cy = p.y + h * 0.5f;
        float ca = mr_c01(selw * 1.6f);
        dl->AddCircleFilled(ImVec2(cx, cy), 8.0f * sc, mr_alpha(accent_hi, ca), 28);
        ImVec2 ck[3] = {ImVec2(cx - 3.6f * sc, cy + 0.2f * sc), ImVec2(cx - 1.0f * sc, cy + 2.8f * sc), ImVec2(cx + 3.8f * sc, cy - 2.6f * sc)};
        dl->AddPolyline(ck, 3, mr_alpha(ink, ca), 0, 2.0f);
    }
}

/* Settings tab: credit card with an initials badge, a name and a role. */
static void mr_credit_card(const char *initials, const char *name, const char *role, float w, float h) {
    ImDrawList *dl = ImGui::GetWindowDrawList();
    ImVec2 p = ImGui::GetCursorScreenPos();
    ImVec2 q(p.x + w, p.y + h);
    const MrTheme &t = g_theme_cur;
    ImU32 bdr = ImGui::GetColorU32(ImGuiCol_Border);
    mr_frame_rrect(dl, p, q, 5.0f, 1.5f, ImGui::GetColorU32(ImGuiCol_FrameBg), mr_over(t.panel, mr_alpha(bdr, 0.80f)));
    ImVec2 ac(p.x + 10.0f + 17.0f, p.y + h * 0.5f);
    dl->AddCircleFilled(ac, 17.0f, t.accent_fill, 32);
    dl->AddCircle(ac, 17.0f, t.accent_hi, 32, 1.5f);
    ImFont *sf = mr_small_font();
    float ss = mr_small_size();
    mr_text_centered(dl, sf, ss, ac, t.ink, initials);
    ImFont *font = ImGui::GetFont();
    float fs = ImGui::GetFontSize();
    float tx = ac.x + 17.0f + 10.0f;
    dl->AddText(font, fs, ImVec2(tx, p.y + h * 0.5f - fs - 1.0f), t.text, name);
    dl->AddText(sf, ss, ImVec2(tx, p.y + h * 0.5f + 3.0f), t.muted, role);
}

/* Button label for tab t. The tab row holds eight tabs, so Movement uses the
 * short label "Move" on its button; the top bar still shows the full name. */
static const char *mr_tab_label(int t) {
    if (t < g_cat_count) return g_cats[t].name;
    return "Settings";
}

/* --------------------------------- window ----------------------------------- */
static void mr_buildui(void) {
    ImGuiIO &io = ImGui::GetIO();
    ImGuiStyle &st = ImGui::GetStyle();
    g_dt = io.DeltaTime;
    if (!(g_dt > 0.0f)) g_dt = 1.0f / 72.0f;
    if (g_dt > 0.1f) g_dt = 0.1f;
    g_mr_anim = false;
    if (!g_anim_inited) {
        g_anim_inited = true;
        g_theme_cur = g_themes[g_theme_idx];
        g_theme_from = g_theme_cur;
        g_theme_t = 1.0f;
        for (int i = 0; i < MR_CAT_MAX + 1; i++) g_tab_sel[i] = (i == g_cur_tab) ? 1.0f : 0.0f;
    }
    mr_theme_tick(g_dt);

    ImGui::SetNextWindowPos(ImVec2(0, 0));
    ImGui::SetNextWindowSize(io.DisplaySize);
    ImGuiWindowFlags flags = ImGuiWindowFlags_NoTitleBar | ImGuiWindowFlags_NoResize | ImGuiWindowFlags_NoMove |
                             ImGuiWindowFlags_NoCollapse | ImGuiWindowFlags_NoSavedSettings |
                             ImGuiWindowFlags_NoBringToFrontOnFocus | ImGuiWindowFlags_NoScrollbar |
                             ImGuiWindowFlags_NoScrollWithMouse;
    ImGui::Begin("JKL Mod Menu", nullptr, flags);

    ImGuiWindow *win = ImGui::GetCurrentWindow();
    ImDrawList *dl = ImGui::GetWindowDrawList();
    const float W = io.DisplaySize.x, H = io.DisplaySize.y;
    const float pad = 10.0f;
    const float bar_h = 36.0f;
    const float card_w = W - pad * 2.0f;
    ImVec2 origin(win->Pos.x + pad, win->Pos.y + pad);

    ImU32 accent = ImGui::GetColorU32(ImGuiCol_ButtonHovered);
    ImU32 accent_hi = mr_bright(accent, 46, 1.0f);
    ImU32 muted = ImGui::GetColorU32(ImGuiCol_TextDisabled);
    ImU32 border = ImGui::GetColorU32(ImGuiCol_Border);
    ImU32 header_bg = ImGui::GetColorU32(ImGuiCol_TitleBgActive);
    ImU32 pill = ImGui::GetColorU32(ImGuiCol_FrameBg);
    ImU32 pill_hov = ImGui::GetColorU32(ImGuiCol_FrameBgHovered);
    ImFont *font = ImGui::GetFont();
    float fs = ImGui::GetFontSize();
    ImFont *sf = mr_small_font();
    float ss = mr_small_size();

    /* ---- window background: one opaque rounded panel. Pixels outside the
     * rounded shape stay fully transparent, so the corners are round in game. ---- */
    ImVec4 bg = st.Colors[ImGuiCol_WindowBg];
    ImU32 gtop = ImGui::GetColorU32(ImVec4(mr_c01(bg.x + 0.014f), mr_c01(bg.y + 0.018f), mr_c01(bg.z + 0.030f), 1.0f));
    const float win_r = 14.0f;
    dl->AddRectFilled(ImVec2(0.0f, 0.0f), ImVec2(W, H), gtop, win_r);

    /* ---- top bar: rounded top corners to match the window ---- */
    dl->AddRectFilled(ImVec2(0.0f, 0.0f), ImVec2(W, bar_h), header_bg, win_r, ImDrawFlags_RoundCornersTop);
    dl->AddRectFilled(ImVec2(6.0f, bar_h - 1.0f), ImVec2(W - 6.0f, bar_h), mr_alpha(border, 0.55f));
    dl->AddRectFilledMultiColor(ImVec2(6.0f, bar_h - 3.0f), ImVec2(W - 6.0f, bar_h - 1.0f),
                                accent, accent_hi, mr_alpha(accent_hi, 0.35f), mr_alpha(accent, 0.35f));
    /* outline around the whole rounded panel */
    dl->AddRect(ImVec2(0.75f, 0.75f), ImVec2(W - 0.75f, H - 0.75f), mr_alpha(border, 0.95f), win_r - 0.75f, 0, 1.5f);

    /* Title. */
    ImVec2 ts = font->CalcTextSizeA(fs, FLT_MAX, 0.0f, "JKL Mod Menu");
    dl->AddText(font, fs, ImVec2(14.0f, (bar_h - ts.y) * 0.5f), g_theme_cur.text,
                "JKL Mod Menu");

    int total_tabs = g_cat_count + 1; /* last tab = settings */
    if (g_cur_tab < 0 || g_cur_tab >= total_tabs) g_cur_tab = 0;

    /* Top bar right: current tab name and mod count (uses the empty bar space). */
    {
        char info[64];
        if (g_cur_tab < g_cat_count) {
            char upper[32];
            mr_uppercase(g_cats[g_cur_tab].name, upper, sizeof(upper));
            snprintf(info, sizeof(info), "%s  |  %d MODS", upper, g_cats[g_cur_tab].n);
        } else {
            snprintf(info, sizeof(info), "SETTINGS");
        }
        mr_text_right(dl, sf, ss, ImVec2(W - 12.0f, (bar_h - ss) * 0.5f), muted, info);
    }

    /* ---- category tabs: one row of 8, two rows when there are more ---- */
    const float pill_h = 26.0f, pill_gap = 4.0f;
    float pills_y = bar_h + 8.0f;
    const int tab_cols = total_tabs > 8 ? 8 : total_tabs;
    const int tab_rows = (total_tabs + tab_cols - 1) / tab_cols;
    {
        float bw = (card_w - pill_gap * (float)(tab_cols - 1)) / (float)tab_cols;
        ImU32 accent_fill = mr_bright(accent, -8, 1.0f);
        ImU32 nb0 = mr_over(g_theme_cur.win, mr_alpha(border, 0.85f));
        for (int t = 0; t < total_tabs; t++) {
            int col = t % tab_cols, row = t / tab_cols;
            float px = origin.x + (float)col * (bw + pill_gap);
            float py = pills_y + (float)row * (pill_h + pill_gap);
            ImVec2 p(px, py), q(px + bw, py + pill_h);
            ImGui::SetCursorScreenPos(p);
            ImGui::PushID(2000 + t);
            bool clicked = ImGui::InvisibleButton("##tab", ImVec2(bw, pill_h));
            bool hov = ImGui::IsItemHovered();
            bool held = ImGui::IsItemActive();
            ImGui::PopID();
            if (clicked) g_cur_tab = t;
            g_tab_sel[t] = mr_approach(g_tab_sel[t], (g_cur_tab == t) ? 1.0f : 0.0f, 22.0f, g_dt);
            g_tab_hov[t] = mr_approach(g_tab_hov[t], hov ? 1.0f : 0.0f, 20.0f, g_dt);
            g_tab_act[t] = mr_approach(g_tab_act[t], held ? 1.0f : 0.0f, 30.0f, g_dt);
            float sw = g_tab_sel[t], hw = g_tab_hov[t], aw = g_tab_act[t];
            float in = aw * 1.0f;
            ImVec2 a(p.x + in, p.y + in), b(q.x - in, q.y - in);
            if (sw > 0.01f)
                mr_fill_rrect(dl, ImVec2(p.x - 2.0f, p.y - 2.0f), ImVec2(q.x + 2.0f, q.y + 2.0f), mr_alpha(accent, 0.28f * sw), 6.0f);
            ImU32 nfill = mr_lerp_col(pill, pill_hov, hw);
            nfill = mr_over(nfill, mr_alpha(accent, 0.30f * aw * (1.0f - sw)));
            ImU32 fillc = mr_lerp_col(nfill, accent_fill, sw);
            ImU32 bc = mr_lerp_col(mr_lerp_col(nb0, accent_hi, hw), accent_hi, sw);
            mr_frame_rrect(dl, a, b, 4.0f - in * 0.5f, 1.2f + 0.3f * sw, fillc, bc);
            const char *label = mr_tab_label(t);
            float ls = ss;
            float lw = sf->CalcTextSizeA(ls, FLT_MAX, 0.0f, label).x;
            if (lw > bw - 6.0f && lw > 0.0f) ls *= (bw - 6.0f) / lw;
            mr_text_centered(dl, sf, ls, ImVec2((p.x + q.x) * 0.5f, (p.y + q.y) * 0.5f),
                             mr_lerp_col(g_theme_cur.text, g_theme_cur.ink, sw), label);
        }
    }

    /* ---- content card ---- */
    float card_y = pills_y + (float)tab_rows * pill_h + (float)(tab_rows - 1) * pill_gap + 8.0f;
    float card_h = H - 18.0f - card_y; /* leaves room for the footer hint line */
    if (card_h < 40.0f) card_h = 40.0f;
    ImU32 card_col = g_theme_cur.card;
    ImVec2 c0(origin.x, card_y), c1(origin.x + card_w, card_y + card_h);
    mr_frame_rrect(dl, c0, c1, 5.0f, 1.0f, mr_alpha(card_col, 0.99f), mr_over(card_col, mr_alpha(border, 0.85f)));

    ImGui::SetCursorScreenPos(c0);
    ImGui::PushStyleVar(ImGuiStyleVar_WindowPadding, ImVec2(10.0f, 8.0f));
    ImGui::BeginChild("##body", ImVec2(card_w, card_h), ImGuiChildFlags_AlwaysUseWindowPadding, ImGuiWindowFlags_NoBackground);
    /* Start each tab at the top of its list and slide its rows in. */
    static int last_drawn_tab = -1;
    static float rows_time = 1.0f;
    if (last_drawn_tab != g_cur_tab) {
        ImGui::SetScrollY(0.0f);
        last_drawn_tab = g_cur_tab;
        rows_time = 0.0f;
    }
    rows_time += g_dt;
    if (rows_time < 0.6f) g_mr_anim = true;

    if (g_cur_tab < g_cat_count) {
        MrCat &cat = g_cats[g_cur_tab];
        ImVec2 p = ImGui::GetCursorScreenPos();
        float avail_h = ImGui::GetContentRegionAvail().y;
        MrRowLayout L;
        mr_layout_cat(cat, avail_h, &L);
        float start_y = p.y;
        for (int k = 0; k < cat.n; k++) {
            float rp = mr_ease_out(mr_c01((rows_time - 0.02f * (float)k) / 0.16f));
            float oy = (1.0f - rp) * 10.0f;
            ImGui::SetCursorScreenPos(ImVec2(p.x, start_y + L.y[k] + oy));
            mr_mod_row(g_mods[cat.mods[k]], L.h[k]);
        }
        ImGui::SetCursorScreenPos(ImVec2(p.x, start_y + L.total));
        ImGui::Dummy(ImVec2(1.0f, 1.0f));
    } else {
        ImVec2 sp = ImGui::GetCursorScreenPos();
        float sw = ImGui::GetContentRegionAvail().x;
        float avail_h = ImGui::GetContentRegionAvail().y;
        const float pad = 8.0f, head = 14.0f, hgap = 8.0f;
        const float tile_h = 42.0f, tile_gap = 8.0f, credit_h = 56.0f, panel_gap = 10.0f;
        float themes_h = pad + head + hgap + tile_h * 2.0f + tile_gap + pad;
        float credits_h = pad + head + hgap + credit_h + pad;
        float total = themes_h + panel_gap + credits_h;
        float y = sp.y + (avail_h > total ? (avail_h - total) * 0.5f : 0.0f);
        float p1 = mr_ease_out(mr_c01(rows_time / 0.18f));
        float p2 = mr_ease_out(mr_c01((rows_time - 0.06f) / 0.18f));
        float inner_x = sp.x + 10.0f, inner_w = sw - 20.0f;
        /* THEMES panel: 3 x 2 preset theme tiles. */
        ImGui::SetCursorScreenPos(ImVec2(sp.x, y + (1.0f - p1) * 10.0f));
        mr_settings_panel("THEMES", tile_h * 2.0f + tile_gap);
        float col_w = (inner_w - tile_gap * 2.0f) / 3.0f;
        float ty = y + (1.0f - p1) * 10.0f + pad + head + hgap;
        for (int i = 0; i < mr_theme_count(); i++) {
            int col = i % 3, row = i / 3;
            ImGui::SetCursorScreenPos(ImVec2(inner_x + (float)col * (col_w + tile_gap), ty + (float)row * (tile_h + tile_gap)));
            mr_theme_tile(i, col_w, tile_h);
        }
        y += themes_h + panel_gap;
        /* CREDITS panel: two credit cards. */
        ImGui::SetCursorScreenPos(ImVec2(sp.x, y + (1.0f - p2) * 10.0f));
        mr_settings_panel("CREDITS", credit_h);
        float cw = (inner_w - tile_gap) * 0.5f;
        float cy = y + (1.0f - p2) * 10.0f + pad + head + hgap;
        ImGui::SetCursorScreenPos(ImVec2(inner_x, cy));
        mr_credit_card("S", "Stripes", "Creator of the menu", cw, credit_h);
        ImGui::SetCursorScreenPos(ImVec2(inner_x + cw + tile_gap, cy));
        mr_credit_card("R", "Rouge", "Original Scary Baboon menu", cw, credit_h);
        ImGui::SetCursorScreenPos(ImVec2(sp.x, y + credits_h));
        ImGui::Dummy(ImVec2(1.0f, 1.0f));
    }
    float sc = ImGui::GetScrollY(), scmax = ImGui::GetScrollMaxY();

    ImGui::EndChild();
    ImGui::PopStyleVar();

    /* Soft fades at the card edges when the list scrolls. They stay inside the
     * card padding so the border and rounded corners stay clean, and fade in
     * and out smoothly. */
    static float fade_top = 0.0f, fade_bot = 0.0f;
    fade_top = mr_approach(fade_top, (scmax > 0.5f && sc > 0.5f) ? 1.0f : 0.0f, 16.0f, g_dt);
    fade_bot = mr_approach(fade_bot, (scmax > 0.5f && sc < scmax - 0.5f) ? 1.0f : 0.0f, 16.0f, g_dt);
    if (fade_top > 0.01f || fade_bot > 0.01f) {
        float fx0 = origin.x + 6.0f, fx1 = origin.x + card_w - 6.0f;
        ImU32 c0f = mr_alpha(card_col, 0.0f);
        if (fade_top > 0.01f) {
            ImU32 c1f = mr_alpha(card_col, 0.98f * fade_top);
            dl->AddRectFilledMultiColor(ImVec2(fx0, card_y + 5.0f), ImVec2(fx1, card_y + 25.0f), c1f, c1f, c0f, c0f);
        }
        if (fade_bot > 0.01f) {
            ImU32 c1f = mr_alpha(card_col, 0.98f * fade_bot);
            dl->AddRectFilledMultiColor(ImVec2(fx0, card_y + card_h - 25.0f), ImVec2(fx1, card_y + card_h - 5.0f), c0f, c0f, c1f, c1f);
        }
    }

    /* Footer hint line. */
    mr_text_centered(dl, sf, ss, ImVec2(W * 0.5f, H - 9.0f), muted,
                     "Y / L-Grip: open / close   |   R-Trigger: click   |   Stick: scroll");

    ImGui::End();
}
