# JKL MOD MENU - Scary Baboon (root, run.sh)

Root-loaded mod menu for Scary Baboon (`com.BabTeam.Baboon`). The panel title in
game is **JKL Mod Menu**. Built on the LethalApeRootMenu template layout
(Dear ImGui, world-space VR panel) and the root/ptrace injector pattern. The
APK is not changed; the payload is loaded into the running game from a root
shell.

Native port of the Frida menu in `m/scarybaboonmods.ts` (same tabs, rows,
prefab list and cosmetics), compiled as an ARM64 `.so`.

## Files
- `run.sh` - root launcher (stages injector, plants payload, starts game, injects)
- `libs/sb_injector` - ARM64 ptrace injector
- `libs/libscarybaboon.so` - ARM64 payload (ImGui menu + mod engine)
- `src/` - source (`menu.cpp`, `sb_mods.h`, `sb_prefabs.h`, `mr_ui.h`, `injector.c`, imgui)
- `build.sh` - rebuilds both binaries with the Android NDK
- `previews/` - PNG renders of every menu tab (540x360) plus two active-state
  shots (`15_movement_active.png`, `16_op_active.png`), made with the real
  `mr_ui.h` + ImGui + `swrender.cpp` on a PC; `00_all_tabs.png` is the overview sheet

## Install on the headset
1. Copy the whole `ScaryBaboonRootMenu` folder to `/sdcard/Download/ScaryBaboonRootMenu`.
2. In Termux (or any root shell):
   `su -c "sh /sdcard/Download/ScaryBaboonRootMenu/run.sh"`
3. Wait for `INJECTION OK - MENU IS LIVE`.
4. In game press **Y** or **left grip** to open/close the menu.
   Right trigger = click, thumbstick = scroll.

Use `--manual` to start the game yourself after ARMED. Logs:
`/data/local/tmp/ScaryBaboonRootMenu.log` and `logcat -s JKLModMenu`.

The folder, zip and `.so` names stay `ScaryBaboonRootMenu` / `libscarybaboon.so`
so the launcher paths above keep working.

## Mods (14 tabs + Settings = 15 tabs, 160 rows)
- **Movement** (10): Fly [B], Fly Speed, Platforms [G], No Clip, Super Jump, Low Gravity, TP to Gun, Monke Scaler, Speed Boost, Ghost Monkey
- **Misc** (7): Open Staff, Antikick, J0kerModZ Name, RGB, J0ker Pink, Freeze Item Gun, Custom Name
- **OP** (14): Lightning Hands, Rig Spam, Gore Gun, Ragdoll Gun, Burned Ragdoll Gun, Ragdoll Explode Gun, Fighter Rig Gun, Miner Rig Gun, Hammer Rig Gun, Fake Lag All, Spam Name, Big Head, Auto Leave, Destroy All
- **Weapons** (6): SMG, Shotgun, Scar, Grenade Launcher, Pistol, Sniper
- **VFX** (10): RPG Projectile (RT), RPG Shoot Spam (RT), 1000 RPG Shoot Spam (RT), Flare Projectile (RT), Explosion Gun, Push All SS, Smite Gun, NUKE ALARM, Smite All, Blood Gun
- **Monsters** (1): Spawn All Monsters (RT)
- **Spawner** (30): Selected Prefab (live label), < Prev Prefab, Next Prefab >, Spawn Gun, Spawn At Hand, Despawn All, and 24 prefab guns (Parku Cube .. Baboo)
- **Player** (3): Kick Gun, Fling Gun, Telekinesis
- **Physics** (3): Orbit Items, Orbit Radius, Pull Items Here
- **Cosmetics** (44): 22 cosmetic pairs (ENABLE / DISABLE TT BADGE, VIDEO STAR BADGE, YT BADGE, Pee, KickHammer, LowPolyHammer, MeowGlock, RPG, FlingHammer, LightningHammer, BanHammer, VMTHammer, ThorKickHammer, OwnerMenu, Jman Launcher, Tank, staff tag, admin tag, management tag, developer tag, Co-Owner tag, owner tag)
- **Room** (4): Set Master, Auto Masterclient, Bring All, Leave Room
- **Audio** (14): Confetti, Macarena, Fein, LadyHear, TylerTheCreator, Tect Talking, Yeat, Yeat Sound2, Splash, Plane sounds; NCS Gun, PinkPanthers Gun, Catnap VS Skibidi Gun, Extremely Loud Fein
- **All Players** (7): Smite All, Kick All, Destroy All Others, Fling All, Bring All, Monster All, Un-monster All
- **User** (7): Smite Self, Kill Self, Change Voice, Make Monster, Un-monster Self, RGB, TP to Gun
- **Settings**: themes + credits

## Notes
- `libil2cpp.so` exports the standard `il2cpp_*` API; the payload resolves it
  with `dlsym` (no RVA table). The injector fires early, so the payload waits
  until Unity has created the IL2CPP domain before it calls any il2cpp API.
  The menu tick replaces the cached icall pointer inside the
  `UnityEngine.Time.get_deltaTime` wrapper (found at runtime from the method
  code; `methodPointer` is the fallback). Only the thread named `UnityMain`
  runs the menu tick.
- All mods resolve game classes/methods/fields by name at runtime, so small game
  updates keep most mods working. If a class is missing, that mod logs and skips.
- The original Frida menu cast a physics ray for the "aim point". The native
  version uses the right hand forward ray + 4 m instead (no Physics.Raycast).
- Anti Kick hooks `PunCosmeticSync.RequestKickActor(int)`; the other anti-kick
  RPC blocks (`ClearRPC`, room max, etc.) are not ported.
- Not ported from the Frida script: the per-player "Players" tab (16 actions),
  the wardrobe / unlock-all cosmetic hooks (`GetOwnedCosmetics`, `maketrue`),
  the extra anti-kick hooks (`HandleStaffKickEvent`, `TakingDamage`, `TryHit`)
  and a few OP/Room rows (Lockdown Lab With Glass, No More Join Random Button SS,
  Crash All, Build An Obby). Spawner letter-search / Clear is also not ported.
- Native spawn rates are throttled (Spawn Gun 20/s, Rig Spam clones destroyed
  after 150 ms, Lightning Hands object destroyed on release) because the
  Frida `ClearRPC` helper is not ported.
- Telekinesis / orbit / pull are simplified versions of the Frida originals.
- Some mods are client-side; in online rooms the host/server may override them.
