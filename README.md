# Jollys Loader

Combined mod injector for Meta Quest by **Null Meridian Interactive**.

Supports **Orion Drift** and **Gilla** with auto-inject, persistent watcher daemon, and boot service.

## Features

### Gilla Mods
- Staff/Dev role spoof (owner permissions)
- All cosmetics unlocked (staff exclusives included)
- Free shop (0 cost everything)
- Unkillable / God mode
- Become monster
- Anti-ban / anti-report
- Root hide + app safety bypass
- **Owner Menu**: mod room access, bypass all restrictions, infinite currency, kick/ban/give commands

### Orion Drift Mods
- Entitlement bypass
- All 1,201 cosmetics unlocked
- Free shop / infinite Driftium
- Admin role (panel + God Mic + Dev Cam)
- God mode, fly, noclip, infinite boost, invisible, slow motion
- Admin commands: spawn/remove ball, reset arena, force goals, end match

### How It Works
- Open Jollys Loader, grant SU (root required)
- Select game (OD or Gilla)
- Tap inject
- For Gilla: starts a persistent watcher daemon that auto-injects every time Gilla launches
- Boot service at `/data/adb/service.d/jl-loader.sh` auto-starts watcher on reboot
- Toggle mods live via the app UI (config file IPC, 500ms poll)

### Requirements
- Rooted Meta Quest (Magisk or KernelSU)
- `frida-inject` on device (from TruffleLoader install or manual push)

## Comp Build (OrionRemake)

Competitive VR Driftball game built with Unreal Engine 5.9, OpenXR, MetaXR.

- **Ranked System**: Bronze, Silver, Gold, Diamond, Celestial, Vela tiers
- **1,201 Cosmetics**: Full catalog (1,179 OD originals + 22 NM custom badges)
- **Multi-Region**: NA and EU dedicated servers
- **Admin Dashboard**: Web-based with mute/kick/ban/reward controls
- **Backend Server**: Python HTTP server with auth, matchmaking, stats, cosmetics store

### Running the Server

```bash
cd server
python3 server.py
```

Dashboard: `http://localhost:8080/`

### Project Structure
- `Mods/jollys-loader/` - Jollys Loader APK source + build script
- `server/` - Backend server + admin dashboard
- `Scripts/` - UE5 Python editor scripts
- `Config/` - Engine, game, input configs
- `Content/` - UE5 content
- `Replays/` - OD replay files
- `Audio/` - Extracted game audio
- `spectator/` - Spectator overlay

## Credits
**Jolly** / Null Meridian Interactive

Discord: https://discord.gg/F9hGKcV5e
