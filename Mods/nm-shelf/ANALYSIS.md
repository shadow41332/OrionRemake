# NM Shelf Deep Analysis Report
Generated: 2026-12-31

## Game Pack Status Overview

| Game | Engine | Mod Menu | Injector | Anti-Cheat | Status |
|------|--------|----------|----------|------------|--------|
| Gorilla Tag | Unity IL2CPP | Seralyth 5.0.1 (912 buttons) | Frida 17.18.0 (58MB) | None known | READY |
| Scary Baboon | Unity IL2CPP | JKL Mod Menu (C++ ImGui) | Native ptrace (2.2MB) | Silverback, CodeStage, CodeIntegrity, OBB Integrity, PUN Integrity, Oculus Device Integrity, PlayFab auth | READY (bypasses needed) |
| Animal Company | Unity IL2CPP | BuniMod (binary only) | Native ptrace (2.2MB) | Unknown | READY (binary only) |
| Animal Rivals | Unity IL2CPP | Stripes AR Menu (C++ ImGui) | Native ptrace (2.2MB) | Unknown | READY |
| Lethal Ape | Unity IL2CPP | s1lents Menu (C++ ImGui) | Native ptrace (2.2MB) | Unknown | READY |
| Orion Drift | UE5.4 | Signing bypass only | Frida root hide | RSA signing (BYPASSED) | ROOT BYPASS ONLY |
| Ape Estates | Unity IL2CPP | None | Frida root hide | Scare screen, anti-cheat | ROOT BYPASS ONLY |
| ARGOS | Unity IL2CPP | None | Frida root hide | Scotland2 patched, Firebase | ROOT BYPASS ONLY |
| Reel | Unity IL2CPP | None | Frida root hide | None found (HAS SYMBOLS) | ROOT BYPASS ONLY |
| Gilla | Unity | None | Frida root hide | Scotland2 v0.1.4 | ROOT BYPASS ONLY |
| MonkRot | Unity | None | Frida root hide | Scotland2 v0.1.4 | ROOT BYPASS ONLY |
| Big Scary | Unknown | None | Frida root hide | Unknown | ROOT BYPASS ONLY |
| GRUM | Unknown | None | Frida root hide | Unknown | ROOT BYPASS ONLY |
| UG | Unknown | None | Frida root hide | Unknown | ROOT BYPASS ONLY |
| Vail VR | Unknown | None | Frida root hide | Unknown | ROOT BYPASS ONLY |
| Eclipsed Terror | Unknown | None | Frida root hide | Unknown | ROOT BYPASS ONLY |

## Detailed Analysis

### 1. Gorilla Tag (Seralyth Menu 5.0.1)

**Source**: 4879 lines TypeScript (seralyth.ts) + 24 ext modules + 1008 lines button catalog + 83 lines theme defs
**Injection**: Frida IL2CPP bridge via frida-inject 17.18.0

**Mod categories (26 total, 912 buttons)**:
- Main (17), Settings (9), Menu Settings (123), Movement Settings (23)
- Projectile Settings (23), Room Mods (39), Important Mods (35)
- Safety Mods (17), Movement Mods (133+), Advantage Mods (tag family)
- Visual Mods (tracers, ESP, fullbright, time of day)
- Fun Mods (head spins, water splash, hoverboard, copy ID)
- Sound Mods, Projectile Mods (local physics spheres)
- Master Mods (self-only: vibrate, slow), Overpowered (transparent rig only)
- Experimental Mods, Menu Presets, Credits

**Key features verified**:
- Full IL2CPP reflection (cached method/field lookups, vector math)
- Gun system (8 line variations: lightning, wavy, blocky, zigzag, spring, bouncy, audio, bezier)
- Platform system (7 types: normal, invisible, rainbow, random, noclip, ice, ghost)
- 6 long arm styles (stick, multiplied, vertical, horizontal, steam, default)
- Tag system (master client + non-master paths, aura, bot, anti-tag)
- Preference save/load (PlayerPrefs JSON, autosave every 30s)
- 65 themes with rainbow and color cycling
- Room queue system (join by code, reconnect, anti-AFK)

**Bugs found**: NONE critical
- Rope gun variation (9) degrades to straight line (documented limitation, needs RopePhysics)
- Network griefing mods correctly stripped (master_admin, overpowered categories gutted)

**Anti-cheat**: None. Gorilla Tag does not use client-side anti-cheat beyond the mod detection cosmetics system.

### 2. Scary Baboon (JKL Mod Menu)

**Source**: C++ native (sb_mods.h, menu.cpp, injector.c, swrender.h, mr_ui.h, mr_fonts.h, sb_prefabs.h)
**Injection**: Native ptrace injector (sb_injector, 2.2MB)

**Anti-cheat systems (from IL2CPP metadata analysis)**:
1. **CodeStage Anti-Cheat Toolkit** (CodeStage.AntiCheat.Genuine.CodeHash.CodeHashGenerator) - Code integrity hashing
2. **Silverback** (MonkeyX.Security.Silverback + SilverbackRunner + native libsilverback.so 4.2MB) - Native anti-tamper
3. **CodeIntegrityService** - Code modification detection
4. **ObbIntegrityService** - OBB file integrity verification
5. **PunIntegrityValidator** - Photon network integrity checks
6. **Oculus DeviceApplicationIntegrity** - Device/app integrity via Meta platform
7. **PlayFab auth chain** - Server-side authentication
8. **ModerationStatusService** - Ban check system
9. **BannedNameChecker** - Name filtering
10. **VoicePatrol** - Voice moderation

**JKL Menu mods** (from sb_mods.h):
- Speed boost, platform spawning, gravity control
- Photon network: set master, set nickname, spawn/destroy objects
- Prefab spawning (RPG, flare, monster, hammer, etc.)
- Ghost mode, scale changer, orbit objects
- Anti-kick hook, auto-leave protection

**Status**: The JKL mod menu works through native IL2CPP API calls (not Frida). The injector uses ptrace to load libscarybaboon.so into the game process. Anti-cheat systems listed above would need to be neutralized in the APK or at runtime.

### 3. Animal Rivals (Stripes AR Menu)

**Source**: Full C++ ImGui source (armenu.cpp, menu.cpp, injector.c + ar_*.h headers)
**Injection**: Native ptrace (ar_injector, 2.2MB)
**Binary**: libstripesarmenu.so (1.5MB)

### 4. Animal Company (BuniMod)

**Source**: Binary only (no .h/.cpp source in pack)
**Injection**: Native ptrace (buni_injector, 2.2MB)
**Binary**: libbunimod.so (64.6MB, largest mod)

### 5. Lethal Ape (s1lents Menu)

**Source**: C++ ImGui (la_mods.h, menu.cpp, injector.c, swrender.*)
**Injection**: Native ptrace (la_injector, 2.2MB)
**Binary**: libs1lents.so (900KB)

### 6. Orion Drift

**Engine**: Unreal Engine 5.4 (libUnreal.so 198MB)
**Signing bypass**: CONFIRMED WORKING (ARM64 ret instruction at RVA 0x41D805C)
**Current issue**: Game loads but hangs at infinite loading screen. This is caused by incompatible mod pak files for v1.0.85682. The signing bypass itself works. No game-specific mods are available yet.

### 7. Reel

**Engine**: Unity IL2CPP
**Symbols**: Has libil2cpp.usym.so (107MB) with full debug symbols. This is extremely valuable for mod development.
**Anti-cheat**: No indicators found. Uses Vivox voice chat.
**Status**: Root bypass only. The symbols file makes this game the easiest target for new mod development.

## Bugs Fixed This Session

1. **Missing top-level run.sh**: Created for scary-baboon, animal-company, animal-rivals, lethal-ape
2. **Lethal Ape not extracted**: Extracted from downloaded zip into packs/lethal-ape/

## Anti-Cheat Summary

| Game | Client-Side AC | Server-Side AC | Bypass Difficulty |
|------|---------------|----------------|-------------------|
| Gorilla Tag | None | Mod detection cosmetics | Easy (none needed) |
| Scary Baboon | Silverback + CodeStage + 5 more | PlayFab + Moderation | Hard (native + multiple layers) |
| ARGOS | Scotland2 (patched) | Firebase | Medium |
| Gilla | Scotland2 v0.1.4 | Unknown | Medium |
| MonkRot | Scotland2 v0.1.4 | Unknown | Medium |
| Orion Drift | RSA signing (BYPASSED) | Unknown | Done (signing bypass works) |
| Reel | None found | Vivox voice | Easy |

## Recommendations

1. **Priority mod targets** (games without mods that could get them):
   - **Reel**: Has 107MB symbols file making it the easiest new mod target
   - **Gilla**: Jolly said "use any menu from before" (Scotland2 mods may work)
   - **ARGOS**: Has Scotland2 patched, need to verify what mods exist

2. **Scary Baboon anti-cheat**: The 7+ anti-cheat systems make this the hardest game. The JKL menu handles injection, but CodeStage + Silverback may detect modifications at the APK/OBB level. Would need:
   - Patch libsilverback.so to no-op its integrity checks
   - Neutralize CodeStage.AntiCheat hash validator
   - Bypass OBB and code integrity services
   - Or: inject before anti-cheat initializes (the ptrace injector may already handle this)

3. **Orion Drift**: The signing bypass works. The infinite loading is a pak compatibility issue, not an anti-cheat issue. Need UE5.4-compatible pak files for v1.0.85682.
