# S1LENTS MENU - Lethal Ape 2.1.21 (root, run.sh)

Root-loaded mod menu for Lethal Ape (`com.SigmaCatStudios.LethalApe`), built on the
S1lents Client template layout (Dear ImGui, world-space VR panel) and the
root/ptrace injector pattern. The APK is not changed; the payload is loaded into
the running game from a root shell.

## Files
- `run.sh` - root launcher (stages injector, plants payload, starts game, injects)
- `libs/la_injector` - ARM64 ptrace injector
- `libs/libs1lents.so` - ARM64 payload (ImGui menu + mod engine)
- `src/` - source (`menu.cpp`, `la_mods.h`, `mr_ui.h`, `injector.c`, imgui)
- `build.sh` - rebuilds both binaries with the Android NDK

## Install on the headset
1. Copy the whole `LethalApeRootMenu` folder to `/sdcard/Download/LethalApeRootMenu`.
2. In Termux (or any root shell):
   `su -c "sh /sdcard/Download/LethalApeRootMenu/run.sh"`
3. Wait for `INJECTION OK - MENU IS LIVE`.
4. In game press **Y** or **left grip** to open/close the menu.
   Right trigger = click, thumbstick = scroll.

Use `--manual` to start the game yourself after ARMED. Logs:
`/data/local/tmp/LethalApeRootMenu.log` and `logcat -s S1lentsMenu`.

## Mods (29, 7 tabs + Settings)
- **Movement**: Speed Boost, Jump Power, Long Arms, Fly + Fly Speed, Giant, Teleport To Aim, Teleport High
- **Guns (Rivals)**: OP Guns (99999 dmg, 8 pellets, no spread, fast fire, blast), Infinite Ammo, Auto Fire, Unlock All Guns
- **Combat**: God Mode, Kill All Enemies, Invisible
- **Monster (Be The Monster)**: Become Monster, Become Human, Giant Monster, Mega Reach, Freeze Survivors, Eliminate Survivors, Respawn Monsters
- **Modes (all gamemodes)**: Eliminate Everyone, Un-eliminate Me
- **Visuals**: Player ESP (PLAYER / PREY / MONSTER + distance), ESP Tracers
- **Unlocks**: Unlock All Guns, Give 100k Keys (Rivals/Roulette), Give 100k Scrap (Scrap Run)
- **Settings**: themes + credits

## Notes
- Lethal Ape's `libil2cpp.so` hides the `il2cpp_*` exports. The payload uses the
  in-binary il2cpp API shim table offsets for 2.1.21 (Unity 6000.4.2f1), found by
  aligning the shim table against a reference exported libil2cpp 6000.6.8.
- All mods resolve game classes/methods/fields by name at runtime, so small game
  updates keep most mods working. If a class is missing, that mod logs and skips.
- Some mods are client-side (Eliminate/Freeze, OP Guns values); in online rooms the
  host/server may override them.
