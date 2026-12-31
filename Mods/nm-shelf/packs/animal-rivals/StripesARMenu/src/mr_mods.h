/*
 * mr_mods.h - mod list and state for Stripes AR Menu (Animal Rivals, com.dogelabs.deadeye).
 *
 * One entry per mod. The menu rows in armenu.cpp (StripesIMGUI template) bind to
 * g_mods[].enabled (switches, buttons) and g_mods[].value (sliders); the native
 * mod engine in ar_engine.h reads the same fields every tick.
 */
#pragma once
#include <string.h>

#define MR_MENU_TITLE "Stripes AR Menu"

/* Titles from AnimalRivalsMenu.js: the game's real progression ranks (1..87). */
#define AR_TITLE_LIST(X) \
    X("Chimp Recruit") X("Chimp Recruit L2") X("Chimp Rascal") X("Chimp Brawler") X("Chimpion") \
    X("Monke") X("Monke Chunkey") X("Monke Corporal") X("Monke Staff Sergeant") X("Monke #1") \
    X("Baboon Chimp") X("Baboon Specialist") X("Baboon Staff Sergeant") X("Baboon Staff Sergeant II") X("Baboon Staff Sergeant III") \
    X("Big Monke") X("Bigger Monke") X("Biggest Monke") X("Bigly Monke") X("Most Bigly Monke") \
    X("Gorilla Grunt") X("Glorilla") X("Brorilla") X("Florilla") X("Gorilla Chilla") \
    X("Battle Hardened") X("Battle Scarred") X("Battle Predator") X("Battle Commando") X("Battle Warlord") \
    X("Rampage Randy") X("Rampager") X("Rampager Danger") X("Rampager Rager") X("Rampager Major") \
    X("Silverback I") X("Silverback II") X("Silverback III") X("Silverback Stunna") X("Silverestback") \
    X("Titan") X("Titan Toon") X("Titanzee") X("Titanosaur") X("Titanolodon") \
    X("Ape-X") X("Ape-X Major") X("Ape-X Prince") X("Ape-X King") X("Ape Primal Emperor") \
    X("King Pong") X("King Pong II") X("King Pong III") X("King Pong IV") X("King Pong Gone") \
    X("Everblasting") X("Everblasting II") X("Everblasting III") X("Everblasting IV") X("Everglocking V") \
    X("Invinci-bull I") X("Invinci-bull II") X("Invinci-bull III") X("Invinci-bull IV") X("Invicipocalypse") \
    X("Sabertooth I") X("Sabertooth II") X("Sabertooth III") X("Sabertooth IV") X("Sabertooth Savage") \
    X("Lion Apprentice") X("Lion EXPERT") X("Lion PRO") X("Lion El Messy") X("The Goat Lion") \
    X("Supreme Shark") X("Supreme Shark II") X("Supreme Shark III") X("Supreme Shark IV") X("Supremest Shark") \
    X("Apex Falcon") X("Apex Panda") X("Apex Panther") X("Apex Predator") X("Apex Terminator") \
    X("Beastly Major") X("Beastly Commando")

enum {
    /* Movement */
    M_MOVE_TRIGGER_FLY = 0, M_MOVE_JOYSTICK_FLY, M_MOVE_SPEED_BOOST, M_MOVE_LONG_ARMS, M_MOVE_PLATFORMS,
    M_MOVE_LAUNCH, M_MOVE_MOON_GRAVITY, M_MOVE_SLOW_MOTION,
    /* Weapons */
    M_WPN_INFINITE_AMMO, M_WPN_NO_COOLDOWN, M_WPN_RAPID_FIRE, M_WPN_NO_RECOIL, M_WPN_AIMBOT,
    M_WPN_GRENADE_LAUNCHER, M_WPN_GRENADE_VARIANT, M_WPN_DUMP_THROWABLES, M_WPN_KILL_IN_LOBBY, M_WPN_USE_GUNS_IN_LOBBY,
    /* Overpowered */
    M_OP_INVINCIBILITY, M_OP_INVISIBILITY, M_OP_EXTEND_HITBOXES, M_OP_UNLOCK_ALL, M_OP_TP_ALL, M_OP_KILL_ALL,
    M_OP_NUKE, M_OP_REMOVE_STREAK, M_OP_KNOCK_ALL, M_OP_GIANT_PLAYERS, M_OP_MAX_LEVEL,
    /* Visuals */
    M_VIS_TRACERS, M_VIS_CHAMS, M_VIS_SHOW_HP, M_VIS_SHOW_HITBOXES,
    /* Spawning */
    M_SPAWN_GUN, M_SPAWN_SELECTED, M_SPAWN_REDUMP, M_SPAWN_DUMP_LIST,
    /* Rig */
    M_RIG_SPIN_BOT, M_RIG_SPAM, M_RIG_SPIN_SPEED,
    /* Titles */
    M_TITLE_SPAM,
    AR_TITLE_BASE,
    AR_TITLE_COUNT = 87,
    /* Soundboard */
    M_SND_EMPTY = AR_TITLE_BASE + AR_TITLE_COUNT,
    M_COUNT
};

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
};

#define MR_TOG(c, n, d) {c, n, d, MR_TOGGLE, 0, 0, false, false, 0.f, 0.f, 0.f, 0.f, 0.f, nullptr}
#define MR_RUN(c, n, d) {c, n, d, MR_ONESHOT, 0, 0, false, false, 0.f, 0.f, 0.f, 0.f, 0.f, nullptr}
#define MR_SET(c, n, d, lo, hi, def, step, lg, f) \
    {c, n, d, MR_SETTING, 0, lg, false, false, def, lo, hi, def, step, f}
#define MR_LBL(c, n, d) {c, n, d, MR_LABEL, 0, 0, false, false, 0.f, 0.f, 0.f, 0.f, 0.f, nullptr}
#define AR_TITLE_ROW(n) {"Titles", n, "equip this rank for this session", MR_ONESHOT, 0, 0, false, false, 0.f, 0.f, 0.f, 0.f, 0.f, nullptr},

/* inline: one shared table for both translation units (menu.cpp's engine and armenu.cpp's rows). */
inline MrMod g_mods[M_COUNT] = {
    /* -------------------------------- Movement -------------------------------- */
    MR_TOG("Movement", "Trigger Fly", "hold the left trigger to fly where your left hand points"),
    MR_TOG("Movement", "Joystick Fly", "fly with the sticks; right stick Y is up and down"),
    MR_TOG("Movement", "Speed Boost", "raises jump power, jump speed and the velocity cap"),
    MR_TOG("Movement", "Long Arms", "extends reach and scales the locomotion body"),
    MR_TOG("Movement", "Platforms", "squeeze a grip to freeze a platform under that hand"),
    MR_RUN("Movement", "Launch", "pushes you straight up"),
    MR_TOG("Movement", "Moon Gravity", "lowers gravity for everything; off puts it back"),
    MR_TOG("Movement", "Slow Motion", "sets the game to 35% speed; off puts it back"),
    /* --------------------------------- Weapons -------------------------------- */
    MR_TOG("Weapons", "Infinite Ammo", "refills the magazine and reserve of your held weapons"),
    MR_TOG("Weapons", "No Cooldown", "sets the fire rate delay of your guns to zero"),
    MR_TOG("Weapons", "Rapid Fire", "caps the fire rate delay at 30 ms and holds automatic fire"),
    MR_TOG("Weapons", "No Recoil", "skips the hand recoil controller kick"),
    MR_TOG("Weapons", "Aimbot", "turns your held weapons toward the nearest enemy"),
    MR_TOG("Weapons", "Grenade Launcher", "hold the right trigger to launch the selected grenade"),
    MR_RUN("Weapons", "Grenade: Frag", "click to cycle the grenade variant"),
    MR_RUN("Weapons", "Dump Throwables", "log every grenade or launcher prefab loaded in memory"),
    MR_TOG("Weapons", "Kill in Lobby", "allows weapons and damage while in the lobby"),
    MR_TOG("Weapons", "Use Guns in Lobby", "allows your weapons to fire while in the lobby"),
    /* ------------------------------- Overpowered ------------------------------ */
    MR_TOG("Overpowered", "Invincibility", "locks your health at the god value while on"),
    MR_TOG("Overpowered", "Invisibility", "turns off your avatar renderers for other players' view of you"),
    MR_TOG("Overpowered", "Extend Hitboxes", "scales remote damage hitboxes by 2.8x"),
    MR_TOG("Overpowered", "Unlock All", "makes ownership checks pass and loadout cost zero"),
    MR_RUN("Overpowered", "TP All", "moves every other player to your position"),
    MR_RUN("Overpowered", "Kill All", "kills every valid player through the clipboard service"),
    MR_RUN("Overpowered", "Nuke", "launches 50 of the selected grenade at once"),
    MR_TOG("Overpowered", "Remove Streak Gun", "your next shots clear the aimed player's streak"),
    MR_RUN("Overpowered", "Knock All", "pushes every other player up and away from you"),
    MR_TOG("Overpowered", "Giant Players", "scales other players up by 1.8x while on"),
    MR_RUN("Overpowered", "Max Level XP", "sets your XP to the top rank"),
    /* --------------------------------- Visuals -------------------------------- */
    MR_TOG("Visuals", "Tracers", "draws a line from your right hand to each enemy"),
    MR_TOG("Visuals", "Chams", "paints enemy renderers in their team colour"),
    MR_TOG("Visuals", "Show HP", "shows a health label above each enemy"),
    MR_TOG("Visuals", "Show Hitboxes", "draws wireframes around enemy damage hitboxes"),
    /* --------------------------------- Spawning ------------------------------- */
    MR_TOG("Spawning", "Spawn Gun", "hold right grip and pull the right trigger to spawn the selected prefab"),
    MR_RUN("Spawning", "Selected: Scanning...", "click to select the next prefab in the catalog"),
    MR_RUN("Spawning", "Redump Prefabs", "rescan loaded prefabs and log the catalog"),
    MR_RUN("Spawning", "Dump Prefab List", "log the name and kind of every prefab in the catalog"),
    /* ----------------------------------- Rig ---------------------------------- */
    MR_TOG("Rig", "Spin Bot", "spins your replicated avatar rig at the spin speed"),
    MR_TOG("Rig", "Rig Spam (B)", "press B on the right controller to drop a copy of your rig"),
    MR_SET("Rig", "Spin Speed", "degrees step for Spin Bot (1..10)", 1.f, 10.f, 1.f, 1.f, 0, "%.0f"),
    /* ---------------------------------- Titles -------------------------------- */
    MR_TOG("Titles", "Spam Random Titles", "cycles the temporary rank label every 120 ms"),
    AR_TITLE_LIST(AR_TITLE_ROW)
    /* -------------------------------- Soundboard ------------------------------ */
    MR_LBL("Soundboard", "No Sounds Found", "the source menu read its sound manifest from the Frida loader; no manifest ships in the port"),
};

#undef MR_TOG
#undef MR_RUN
#undef MR_SET
#undef MR_LBL
#undef AR_TITLE_ROW
