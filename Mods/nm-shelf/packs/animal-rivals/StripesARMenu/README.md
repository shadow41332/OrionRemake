# Stripes AR Menu - Animal Rivals (root, run.sh)

Root-loaded mod menu for Animal Rivals (`com.dogelabs.deadeye`), built on the
**StripesIMGUI** menu template (glass cards, themes, sounds, search, Settings).
The APK is not changed; the payload is loaded into the running game from a root
shell.

Native ARM64 port of AnimalRivalsMenu.js: same mods, no Frida needed in game.

## Files
- `run.sh` - root launcher (stages injector, plants payload, starts game, injects)
- `libs/ar_injector` - ARM64 ptrace injector
- `libs/libstripesarmenu.so` - ARM64 payload (StripesIMGUI menu + native mod engine)
- `build.sh` - rebuilds both binaries with the Android NDK
- `src/armenu.cpp` - the menu: tabs, cards and rows, in StripesIMGUI style
- `src/mr_mods.h` - mod list and state shared by the rows and the mod engine
- `src/menu.cpp` - host side: IL2CPP API, VR panel, tick hook, OVR input
- `src/ui/` - StripesIMGUI template engine (Dear ImGui, Roboto, sounds, themes)
- `src/ar_*.h`, `src/ar_api_order.h` - native mod engine
- `src/injector.c` - injector source

## Install on the headset
1. Copy the whole `StripesARMenu` folder to `/sdcard/Download/StripesARMenu`.
2. In Termux (or any root shell):
   `su -c "sh /sdcard/Download/StripesARMenu/run.sh"`
3. Wait for `INJECTION OK - MENU IS LIVE`.
4. In game press **Y** on the left controller to open/close the menu. The left grip
   does not open the menu: the grips are game buttons (the Platforms mod uses them
   too), so squeezing a grip never pops the menu onto your wrist. The panel stays
   on your left hand. Point at it with the right controller: a white dot with a
   dark ring marks where you point. Right trigger = click, thumbstick = scroll.
   The X in the title bar also closes it. While the menu is open, the right trigger
   clicks the row under the dot, so press Y again to close the menu before you play.

Use `--manual` to start the game yourself after ARMED. Logs:
`/data/local/tmp/StripesARMenu.log` and `logcat -s StripesARMenu`.

## The menu (StripesIMGUI template)
- 7 tabs plus the built-in Settings tab: Movement, Weapons, Overpowered,
  Visuals, Spawning, Rig, Titles.
- Settings: 6 themes and a custom colour wheel, see-through, click sounds and
  volume, moving dots, menu size, reset, About. Changed values are saved in
  `/data/data/com.dogelabs.deadeye/files/stripesarmenu.txt` (the game's own
  files folder).
- The magnifier searches rows by name; the on-screen keyboard types with the
  pointer. The X in the title bar closes the menu.
- The panel picture is 1080 x 720 and drawn by the template in software, the
  same way the desktop template draws it. The title bar shows the `Stripes AR Menu`
  name and both controllers work through OVRInput.
- The template runs on its own thread (`StripesUI`). The game thread only hands
  it the pointer each tick and copies a finished picture into the Unity texture
  (about 0.5 ms per tick, 1.5 ms at most). Hover animations, scrolling and
  clicks therefore do not slow the game down.
- The cursor is a small Unity image on the panel, moved by the game thread, so
  it follows the right controller smoothly without redrawing the menu.
- To change rows edit `src/armenu.cpp` only. The row functions are described in
  `AGENTS.md` of the StripesIMGUI folder.

## Mods (7 tabs)
- **Movement**: Trigger Fly, Joystick Fly, Speed Boost, Long Arms, Platforms,
  Launch, Moon Gravity, Slow Motion
- **Weapons**: Infinite Ammo, No Cooldown, Rapid Fire, No Recoil, Aimbot,
  Grenade Launcher, grenade variant button, Dump Throwables, Kill in Lobby,
  Use Guns in Lobby
- **Overpowered**: Invincibility, Invisibility, Extend Hitboxes, Unlock All,
  Giant Players, Remove Streak Gun, TP All, Kill All, Nuke, Knock All, Max Level XP
- **Visuals**: Chams, Show HP, Show Hitboxes, Tracers
- **Spawning**: Spawn Gun, Selected prefab button, Redump Prefabs, Dump Prefab List
- **Rig**: Spin Bot, Spin Speed slider, Rig Spam (B)
- **Titles**: Spam Random Titles + 87 rank titles

## Notes
- The StripesIMGUI menu was checked with the template's own PC checker
  (`--check`: 8 tabs, 20 cards, 132 rows, no problems; the picture of every tab
  was looked at) and its `--check` row tool worked on the real rows. The ARM64
  payload builds clean.
- Run on a Quest 3S with Animal Rivals `1530-2026.12.22` (2026-12-25): root
  injection, payload load, `StripesIMGUI ready: menu 1080x720, 123 mods`, the
  startup scene change and `INJECTION OK` worked in the shipped build. Checked
  in the headset and in the logs: Y opens and closes the menu, the left grip
  does not open it, the pointer dot shows on the panel (seen in a screenshot),
  clicks work (first click log line, mods switch on and off, Long Arms on and
  restored), the X in the title bar closes the menu. The panel picture, the
  pointer cursor and the menu timings were also looked at in a test build that
  held the panel in front of the camera and swept the pointer over the rows
  without a pause: the game thread spent on average 0.5 ms per tick on the
  menu, the template used about 6 ms per frame on its own thread. Scrolling
  and click sounds were not checked by hand in the headset.
- The mod engine finds the local player with the Unity call `FindObjectsByType`
  (it looks through every object in the loaded scene). That call costs about
  25 ms in a loaded scene and 100 ms to 1 s while a match scene is loading.
  Early builds ran it every frame while no local player existed, so the game
  stood still on loading screens (about 1 frame per second) and was slow in the
  lobby. Now the engine searches only while the player object is missing or
  dead: at most 2 times a second for the player controller, once a second for
  the network player, and when a search is slow (a loading scene) it waits 2 s,
  4 s and then 8 s between searches. While a player object exists no search
  runs.
- The log has one line every 5 s: `[perf] game ticks 148/s, mod tick avg 0.02
  ms, max 0.2 ms`. `game ticks` is how many times the menu tick ran per second
  (the game asks for the frame time more than once per frame, so the tick rate
  is about 1.5 times the frame rate); `mod tick avg` and `max` are the time the
  whole mod engine took inside one tick. A slow search writes `[perf]
  PlayerController search ...` or `[perf] NetworkPlayer search ...`. Seen on a
  Quest 3S in the lobby with the fixed build: 135 to 165 ticks per second, mod
  tick average 0.02 to 0.07 ms, at most 0.9 ms (6 ms once) with Long Arms on
  or off. One-time buttons cost more once (Dump Throwables 224 ms, TP All
  443 ms, Unlock All about 370 ms). While the game loads its first scene it
  runs at 22 to 72 ticks per second by itself, with a mod tick average below
  0.4 ms. A match loading screen was not tested after the slow-search backoff
  was added; in the build before it, the loading screen ran the network player
  search once a second (100 ms to 1 s each) and the game was slow there.
- Unlock All updates the panels that were already open when it was switched on:
  it runs two passes of 8 object searches, 30 frames apart, only after each
  switch-on. Earlier builds repeated this every 120 frames for as long as the
  switch was on (about 300 ms every 1.2 s, mod tick average 2.5 ms). In the
  fixed build the toggle costs one short hitch (about 190 ms) and nothing
  after that. The guard methods it patches are looked up once and kept in a
  cache, so later switch-ons do not resolve 37 methods again (that lookup was
  most of the 370 ms cost of the first switch-on).
- **Spawn Gun**: hold the right grip to see a laser cylinder from your right
  hand with a dot at the end (the dot sits on an enemy head if one is under
  the laser). Pull the right trigger while the grip is held to spawn the
  selected prefab at the dot, up to 5 times a second; the prefab gets a small
  push along the laser. The prefab list no longer includes player clones, scene
  objects or impact effects; the default pick is a real prefab (a `PRFB_*`,
  `Sports*`, `Trampoline`, grenade or cannon entry). `Selected: ...` cycles the
  list.
- The laser (barrel and dot) and the platforms (both grips) use the menu theme
  color. Change the theme in Settings and the next laser or platform uses the
  new color; platforms that are already out change color at once. The template
  gives the color through `stripes::ThemeColor` (`src/ui/show.h`), and
  `menu_tick` copies it to the mod engine every tick. `ThemeColor` now applies
  the same brightness lift the menu draws with (value at least 0.30), so a
  dark custom color gives what the menu shows instead of black. New in build
  19: `GameObject.CreatePrimitive` is now found by name and parameter count
  (`class_get_method_from_name`); before this the lookup failed and the laser
  and platforms were never made. The laser cube now has the full hand-to-dot
  length (it was half length and floated 7.5 m away from the hand).
- **Aimbot**: keeps the enemy nearest to where your right hand points (within
  4 m of the hand ray, up to 70 m). It turns your right hand and your held
  weapons toward that enemy's head, draws a red line from your hand to the
  enemy and a red ring around the enemy head. The enemy list is looked up at
  most every 360 frames instead of every 2 frames.
- New in this build: Launch (button, pushes you straight up at 22 m/s), Moon
  Gravity (Physics.gravity -1.8, put back when off), Slow Motion (game time
  0.35x, put back when off), Knock All (button, pushes every other player up
  11 m/s and 14 m/s away through their Rigidbody), Giant Players (scales other
  players 1.8x, put back when off), Max Level XP (button, applies the top rank
  title and its XP).
- Lag work in this build: Infinite Ammo now searches for ammo storage every
  240 frames instead of every 6 frames; Extend Hitboxes rescans every 1500
  frames instead of 180; Tracers/Chams/Show HP rescan the player list every
  360 frames instead of 30; Invisibility re-hides renderers every 30 frames
  instead of 15; Aimbot no longer runs a scene search every 2 frames.
- The Grenade Launcher / Nuke look up the real prefab names from the game
  (`FragGrenadeProjectile`, `FlashbangProjectile`, `SmokeGrenadeProjectile`,
  `StickyFragProjectile`, `StickyFragProjectile_SpaceRanger*`,
  `InstantExplodeProjectile*`) and find them through the throwable classes, not
  a 40 000-object scene scan. Before this the lookup found nothing and Nuke
  logged `grenade prefab unavailable`.
- Platforms: a cube is made with `GameObject.CreatePrimitive` and hidden when
  the grip is released. After a respawn or scene change the cube is gone; the
  engine now forgets it without touching it and makes a new one on the next
  grip press, and the alive check treats "no answer" as dead. Before this fix
  a dead cube left over from a respawn crashed the game on the next grip press
  (SIGSEGV in `ar_platform_update`, seen once on a Quest 3S). Not retested on
  the headset after the fix.
- Closing the menu does not turn mods off. Each switch works at once: Long Arms
  (Movement tab) makes your own body 1.6 times bigger and your reach longer while
  it is on. Click the switch again to turn it off, or restart the game (a new
  launch starts with every mod off).
- The template engine in `src/ui/` is a copy of StripesIMGUI (`src/ui/LICENSE-StripesIMGUI.txt`,
  `src/ui/imgui/LICENSE.txt`, `src/ui/licenses/Roboto.txt`).
- Some Animal Rivals builds rename the `il2cpp_*` exports and put a small guard
  stub in front of each one. The payload handles both cases: it reads the loaded
  library list, finds the stub block in `libil2cpp.so`'s dynamic symbol table
  (exported functions in `il2cpp-api.cpp` order) and maps each stub to its API
  name (`src/ar_api_order.h`). Builds that still export plain `il2cpp_*` names
  are resolved with `dlsym` as before. Classes, methods and fields are resolved
  by name at runtime, so small game updates keep most mods working. If a class
  is missing, that mod logs and skips.
- The injector puts its BRK trap on `JNI_OnUnload` (never called while the game
  runs); builds without it fall back to the `il2cpp_*` exports.
- The menu panel is marked `DontDestroyOnLoad` and the camera rig is acquired
  again after a scene load, so the menu keeps working after the loading screen
  switches to the lobby.
- `logcat -s StripesARMenu` prints `[*] menu opened`, `[*] menu closed` and
  `[*] first click ...` lines, so a hand check of the controls can be read
  straight from the log.
- Test channel (root only): a file
  `/data/data/com.dogelabs.deadeye/files/stripes_cmd` is read every 15 ticks
  and deleted. One command per line: `t <row>` toggles a switch row, `b <row>`
  presses a button row, `v <row> <number>` sets a slider row, `off` turns every
  switch off and lets go of all test buttons, `in rg 1` / `lg` / `rt` / `lt` /
  `y` / `b` holds that controller button (`0` lets go; a held button stays held
  until `0` or `off`), `demo` puts a small cube in the theme color in front of
  the camera and `demo x` removes it. The game's owner cannot use it (the path
  is in the app's private files folder).
  It is how the mods were checked without hands on the controllers.
- Anti-cheat bypass, lobby guards, Unlock All booleans, No Recoil and invincibility
  guards use replace-only code patches (8 saved bytes per method, restored when
  the mod is turned off). No inline trampolines.
- The menu is ticked from a swapped `UnityEngine.Time.get_deltaTime` icall slot.
- `libc++` is linked statically into the payload (the template uses `std::string`,
  `std::vector` and `std::thread`); its click sounds go out through AAudio.
- Some mods are client-side (local grenade spawn, rig spam clone, spawn gun
  prefab instantiate, invincibility field lock): in online rooms the host or
  server can override them and remote clients may not see local-only spawns.
