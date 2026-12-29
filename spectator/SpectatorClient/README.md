# Spectator Client for Unity

A free-fly spectator that joins your game's room as a silent observer. The spectator body is an astronaut-style camera robot built from primitives at runtime, so there are no models or prefabs to import.

## Install (about 2 minutes)

1. Unzip and drag the **SpectatorClient** folder into your project's `Assets` folder.
2. Open a **copy** of your map scene (for example `SpectatorScene`). Delete the player rig, the player spawner and your game's camera from that copy. The spectator should only see what the server sends it.
3. Menu: **Tools > Spectator Client > Add To Current Scene**. This creates one GameObject; every other component is added and wired automatically.
4. Press Play.

Works with the built-in pipeline, URP and HDRP, and with the old Input Manager, the new Input System, or both. No asmdef files, so it just compiles with your project.

## Controls

| Key | Action |
|---|---|
| W / S | Forward / back |
| A / D | Left / right |
| Q / E | Down / up |
| Shift / Ctrl | Fast / slow |
| Mouse wheel | Change base speed |
| Hold right mouse (or Tab to lock) | Look around |
| V | Toggle robot view (shows the astronaut camera) |
| H | Hide / show HUD |
| F2 | Open the room-code panel |

## Connecting to your game servers

The client uses **Photon PUN 2** (the usual stack for PlayFab + Photon VR games). The networking code compiles automatically as soon as PUN 2 is in the project (it keys off the `PHOTON_UNITY_NETWORKING` define). Without PUN 2 the scene still runs as a free-fly camera and the HUD tells you what is missing.

On the **SpectatorNetwork** component set:

- **Game Version**: must match whatever your game sets for `PhotonNetwork.GameVersion`. A mismatch puts the spectator on a different server pool, so it never sees your players.
- **Room Name**: the room code to watch, or leave it empty and type it in the in-game panel (opens automatically; F2 reopens it).
- **Fixed Region / Photon App Id Override**: only if they differ from your PhotonServerSettings asset.

### If your game signs in with PlayFab

1. Make sure the PlayFab SDK is in the project and your Title Id is set (same as the game).
2. Project Settings > Player > Scripting Define Symbols: add `SPECTATOR_PLAYFAB`.

The spectator then logs in with a per-device custom id, requests a Photon token and connects with the same custom-auth flow as the game. If your PlayFab title blocks client account creation, either allow it or set `Play Fab Custom Id` to an account you created for spectating and untick `Play Fab Create Account`.

### What the spectator does and does not do

- It joins as a normal Photon client, so it **occupies a player slot**. Leave one spare slot in `RoomOptions.MaxPlayers` or the room reports "full".
- It sends no gameplay data and tags itself with the custom player property `spectator = true`. The HUD player count ignores spectators. In your own game code, skip those players in scoreboards, kick or ban lists, etc.: `player.CustomProperties.ContainsKey("spectator")`.
- It auto-reconnects and keeps retrying a room that does not exist yet.
- Anything your game creates with `PhotonNetwork.Instantiate` appears for the spectator automatically if the prefab is in a `Resources` folder in the spectator project. Avatars will not show unless the same prefabs exist in the spectator project.

## Building a downloadable app

File > Build Settings > Windows (or Mac / Linux) > Build. Use a scene list that contains only the spectator scene. Recommended Player Settings: Fullscreen Window or Windowed, Run In Background on (the client also forces this).

## Performance

The default settings are tuned for laptops and mid-range PCs:

- 60 FPS cap with vSync off (less heat and fan noise), 10 FPS while the window is not focused.
- Physics simulation off, no shadows on the robot, no colliders, shared meshes and materials.
- The robot is only rendered in robot view (V), about 17 tiny meshes.
- Adaptive quality steps render scale, LOD bias, shadow distance and pixel lights down when frame time misses the target, and back up when there is headroom. It never exceeds your project's own Quality settings. Resolution scaling needs a platform and pipeline that support dynamic resolution (DX12, Vulkan, Metal; URP with Dynamic Resolution enabled); elsewhere that one lever does nothing and the other three still apply.
- The HUD only draws on repaint events and rebuilds its text four times a second.

For the biggest wins on your own map: bake lighting, use occlusion culling, lower `Far Clip` on the SpectatorClient component, and strip the scripts you do not need from the spectator copy of the scene.

## Customising

- Robot colours and shapes: `AstronautCameraBot.BuildVisual()`.
- Speeds, sensitivity, smoothing: `SpectatorCameraController` fields.
- Netcode: everything network-related is in `SpectatorNetwork.cs`; replace it if you do not use Photon.
