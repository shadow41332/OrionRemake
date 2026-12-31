/*
 * armenu.cpp - the Animal Rivals menu rows, written for the StripesIMGUI template.
 *
 * This is the only file to change for row edits (see StripesIMGUI's AGENTS.md):
 *   Tab, Card, Toggle, Slider, Choice, Button, Text, Info, Notify ...
 *
 * Every row binds straight to the mod table in mr_mods.h:
 *   switches and buttons  -> g_mods[M_...].enabled
 *   sliders               -> g_mods[M_...].value
 * The native mod engine (ar_engine.h, ticked from menu.cpp) reads those fields.
 * The Settings tab (theme, see-through, sound, window size, about) is built in.
 */
#include "ui/stripes.h"
#include "mr_mods.h"
#if defined(__ANDROID__)
#include <sys/stat.h>
#endif
using namespace stripes;

/* The 87 rank titles from mr_mods.h as plain names. */
static const char *const AR_TITLES[AR_TITLE_COUNT] = {
#define AR_TITLE_STR(n) n,
    AR_TITLE_LIST(AR_TITLE_STR)
#undef AR_TITLE_STR
};

/* ============================== 1. name and theme ============================== */

void MenuSetup(Setup &menu) {
    menu.name = MR_MENU_TITLE;
    menu.about = "Animal Rivals mod menu. Built on the StripesIMGUI template. Credits: stripes.";
    menu.theme = "Blue"; /* Blue, Purple, Emerald, Crimson, Amber, Mono, or a color like "#2C78F2" */
    menu.see_through = 25; /* the panel floats over the game world, so keep it mostly solid */
    menu.dots = 24;
    menu.sound = "Creamy";
    menu.volume = 70;
    /* The payload runs inside the game process, so the game's own files folder can be used.
     * Make sure the folder exists; if it cannot be written the menu just remembers nothing. */
#if defined(__ANDROID__)
    mkdir("/data/data/com.dogelabs.deadeye/files", 0700);
#endif
    menu.save_file = "/data/data/com.dogelabs.deadeye/files/stripesarmenu.txt";
    menu.save_toggles = false;
}

/* ================================= 2. the menu ================================ */

void MenuDraw() {
    /* --------------------------------- Movement -------------------------------- */
    Tab("Movement");

    Card("Fly");
    Toggle("Trigger Fly", &g_mods[M_MOVE_TRIGGER_FLY].enabled, "Hold the left trigger to fly where your left hand points.");
    Toggle("Joystick Fly", &g_mods[M_MOVE_JOYSTICK_FLY].enabled, "Fly with the sticks. Right stick up and down.");

    Card("Body");
    Toggle("Speed Boost", &g_mods[M_MOVE_SPEED_BOOST].enabled, "Raises your jump power, jump speed and top speed.");
    Toggle("Long Arms", &g_mods[M_MOVE_LONG_ARMS].enabled, "Extends your reach and scales your body.");
    Toggle("Platforms", &g_mods[M_MOVE_PLATFORMS].enabled, "Squeeze a grip to freeze a platform under that hand.");
    if (Button("Launch", "Pushes you straight up.")) g_mods[M_MOVE_LAUNCH].enabled = true;
    Toggle("Moon Gravity", &g_mods[M_MOVE_MOON_GRAVITY].enabled, "Lowers gravity for everything. Turn it off to put it back.");
    Toggle("Slow Motion", &g_mods[M_MOVE_SLOW_MOTION].enabled, "Sets the game to 35% speed. Turn it off to put it back.");

    /* --------------------------------- Weapons --------------------------------- */
    Tab("Weapons");

    Card("Guns");
    Toggle("Infinite Ammo", &g_mods[M_WPN_INFINITE_AMMO].enabled, "Keeps your held weapons and their reserve full.");
    Toggle("No Cooldown", &g_mods[M_WPN_NO_COOLDOWN].enabled, "Removes the delay between your shots.");
    Toggle("Rapid Fire", &g_mods[M_WPN_RAPID_FIRE].enabled, "Caps the shot delay at 30 ms and holds automatic fire.");
    Toggle("No Recoil", &g_mods[M_WPN_NO_RECOIL].enabled, "Stops the hand kick when you shoot.");
    Toggle("Aimbot", &g_mods[M_WPN_AIMBOT].enabled, "Turns your held weapons toward the nearest enemy.");

    Card("Grenade");
    Toggle("Grenade Launcher", &g_mods[M_WPN_GRENADE_LAUNCHER].enabled, "Hold the right trigger to launch the selected grenade.");
    if (Button(g_mods[M_WPN_GRENADE_VARIANT].name, "Switch to the next grenade or launcher.")) g_mods[M_WPN_GRENADE_VARIANT].enabled = true;
    if (Button("Dump Throwables", "Log every grenade and launcher prefab in memory.")) g_mods[M_WPN_DUMP_THROWABLES].enabled = true;

    Card("Lobby");
    Toggle("Kill in Lobby", &g_mods[M_WPN_KILL_IN_LOBBY].enabled, "Lets you use weapons and do damage in the lobby.");
    Toggle("Use Guns in Lobby", &g_mods[M_WPN_USE_GUNS_IN_LOBBY].enabled, "Lets your guns fire in the lobby.");

    /* ------------------------------- Overpowered ------------------------------ */
    Tab("Overpowered");

    Card("Defense");
    Toggle("Invincibility", &g_mods[M_OP_INVINCIBILITY].enabled, "Locks your health at the god value.");
    Toggle("Invisibility", &g_mods[M_OP_INVISIBILITY].enabled, "Hides your avatar renderers from other players.");
    Toggle("Extend Hitboxes", &g_mods[M_OP_EXTEND_HITBOXES].enabled, "Makes enemy damage hitboxes 2.8 times larger.");

    Card("Cheats");
    Toggle("Unlock All", &g_mods[M_OP_UNLOCK_ALL].enabled, "Passes ownership checks and sets loadout cost to zero.");
    Toggle("Remove Streak Gun", &g_mods[M_OP_REMOVE_STREAK].enabled, "Your next shots clear the aimed player's streak.");
    Toggle("Giant Players", &g_mods[M_OP_GIANT_PLAYERS].enabled, "Scales other players up by 1.8 times while on.");

    Card("Actions");
    if (Button("TP All", "Moves every other player to you.")) g_mods[M_OP_TP_ALL].enabled = true;
    if (Button("Kill All", "Kills every other player at once.")) g_mods[M_OP_KILL_ALL].enabled = true;
    if (Button("Nuke", "Launches 50 of the selected grenade at once.")) g_mods[M_OP_NUKE].enabled = true;
    if (Button("Knock All", "Pushes every other player up and away from you.")) g_mods[M_OP_KNOCK_ALL].enabled = true;
    if (Button("Max Level XP", "Sets your XP to the top rank.")) g_mods[M_OP_MAX_LEVEL].enabled = true;

    /* --------------------------------- Visuals -------------------------------- */
    Tab("Visuals");

    Card("Enemy view");
    Toggle("Chams", &g_mods[M_VIS_CHAMS].enabled, "Paints enemy renderers in their team colour.");
    Toggle("Show HP", &g_mods[M_VIS_SHOW_HP].enabled, "Shows a health label above each enemy.");
    Toggle("Show Hitboxes", &g_mods[M_VIS_SHOW_HITBOXES].enabled, "Draws wireframes around enemy damage hitboxes.");

    Card("Your view");
    Toggle("Tracers", &g_mods[M_VIS_TRACERS].enabled, "Draws a line from your right hand to each enemy.");

    /* --------------------------------- Spawning ------------------------------- */
    Tab("Spawning");

    Card("Gun");
    Toggle("Spawn Gun", &g_mods[M_SPAWN_GUN].enabled, "Hold right grip and pull the right trigger to spawn the selected prefab.");
    if (Button(g_mods[M_SPAWN_SELECTED].name, "Pick the next prefab in the list.")) g_mods[M_SPAWN_SELECTED].enabled = true;

    Card("Catalog");
    if (Button("Redump Prefabs", "Rescan the loaded prefabs and log the list.")) g_mods[M_SPAWN_REDUMP].enabled = true;
    if (Button("Dump Prefab List", "Log the name of every prefab in the list.")) g_mods[M_SPAWN_DUMP_LIST].enabled = true;

    /* ----------------------------------- Rig ---------------------------------- */
    Tab("Rig");

    Card("Spin Bot");
    Toggle("Spin Bot", &g_mods[M_RIG_SPIN_BOT].enabled, "Spins your avatar rig at the spin speed.");
    Slider("Spin Speed", &g_mods[M_RIG_SPIN_SPEED].value, 1, 10, "x", "How fast the rig turns. 1 is slow, 10 is fast.", 1.0f);

    Card("Clones");
    Toggle("Rig Spam (B)", &g_mods[M_RIG_SPAM].enabled, "Press B on the right controller to drop a copy of your rig.");

    /* ---------------------------------- Titles -------------------------------- */
    Tab("Titles");

    Card("Random");
    Toggle("Spam Random Titles", &g_mods[M_TITLE_SPAM].enabled, "Cycles your rank title every 120 ms.");

    Card("Rank titles", WIDE); /* two buttons per row, so the scroll list is half as long */
    for (int i = 0; i < AR_TITLE_COUNT; i++) {
        if (Button(AR_TITLES[i], "Equip this rank title for this session.")) {
            g_mods[AR_TITLE_BASE + i].enabled = true;
            Notify("Title: %s", AR_TITLES[i]);
        }
    }
}

/* ================================= 3. your code ================================ */

/* The mod engine is ticked from menu.cpp (ar_mods_tick), so there is nothing to do here. */
void MenuUpdate(float seconds) {
    (void)seconds;
}
