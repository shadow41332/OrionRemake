# NM Shelf v1.1 - Game Analysis & Mod Status

## Anti-Cheat Summary (16 Games)

| Game | Engine | Anti-Cheat Level | Systems Found | Status |
|------|--------|-----------------|---------------|--------|
| Gorilla Tag | Unity IL2CPP | HIGH | Multiple (Seralyth targets) | Seralyth Menu + root hide |
| Scary Baboon | Unity IL2CPP | VERY HIGH | 10 systems (Silverback, CodeStage, 8 more) | JKL Menu + AC bypass script |
| Animal Company | Unity IL2CPP | MEDIUM | Unknown (BuniMod handles) | BuniMod + root hide |
| Animal Rivals | Unity IL2CPP | MEDIUM | Unknown (Stripes handles) | Stripes AR Menu + root hide |
| Lethal Ape | Unity IL2CPP | MEDIUM | Unknown (kernel-launcher) | kernel-launcher + root hide |
| Reel | Unity IL2CPP | LOW | Entitlement only, no native AC | Root hide + entitlement bypass |
| ARGOS | Unity IL2CPP | MEDIUM-HIGH | TomahawkCore (hook detection), encrypted metadata | Root hide + THCore awareness |
| Gilla | Unity IL2CPP | LOW-MEDIUM | Scotland2 modloader | Root hide + entitlement |
| MonkRot | Unity IL2CPP | LOW-MEDIUM | Scotland2 modloader | Root hide + entitlement |
| Orion Drift | UE 5.5.3 | HIGH | 6-step auth chain (signing+SSL+attestation+Mothership) | v3.0 full auth bypass |
| Ape Estates | Unity IL2CPP | MEDIUM | Custom AC suite | v2.5 mod (needs testing) |
| Big Scary | Unity IL2CPP | UNKNOWN | Needs APK analysis | Universal root hide + scanner |
| Eclipsed Terror | Unity IL2CPP | UNKNOWN | Needs APK analysis | Universal root hide + scanner |
| GRUM | Unity IL2CPP | UNKNOWN | Needs APK analysis | Universal root hide + scanner |
| UG | Unity IL2CPP | UNKNOWN | Needs APK analysis | Universal root hide + scanner |
| Vail VR | Unity IL2CPP | UNKNOWN | Needs APK analysis | Universal root hide + scanner |

## Detailed Findings

### REEL (com.mostsanestudios.reel) v0.1.52
- MINIMAL client-side anti-cheat
- NO Silverback, NO Scotland2, NO CodeStage
- "BuildCodeStage" is FALSE POSITIVE (VRFish.Game.SkySignatures.BuildCodeStage)
- Photon Fusion networking (server validates state)
- VRFish internal namespace
- M2.Locomotion for movement (PlayerLocomotion, LocomotionTuning, LocomotionSolver)
- Economy: Acorns, Crowns, Coins, Medals, Candy Canes (server-validated)
- 185,161 IL2CPP strings extracted (metadata NOT encrypted)

### ARGOS (com.villanstudios.ARGOS) v1.3 "Evo"
- TomahawkCore (5.3MB): hook detection, caller validation, integrity tokens
- LCK Core (4.4MB): Rust-based cosmetics/economy backend (NOT anti-cheat)
- IL2CPP metadata ENCRYPTED (magic 0x9BB63227)
- Needs il2cpp-metadata-decryptor for full class discovery
- Do NOT hook TomahawkCore directly (hook detection active)

### SCARY BABOON (com.BabTeam.Baboon)
- 10 anti-cheat systems identified:
  1. CodeStage Anti-Cheat Toolkit (InjectionDetector, SpeedHack, WallHack, TimeCheating, ObscuredCheating, CodeHash)
  2. Silverback (libsilverback.so, 4.2MB native, root/debug/memory checks)
  3. SilverbackRunner (managed wrapper)
  4. CodeIntegrityService (runtime code mod detection)
  5. ObbIntegrityService (OBB hash verification)
  6. PunIntegrityValidator (network message validation)
  7. DeviceApplicationIntegrity (Meta platform-level)
  8. RequestKickActor (antikick, BYPASSED by JKL)
  9. ModerationStatusService (server-side, cannot bypass)
  10. BannedNameChecker (server-side)
- JKL Mod Menu: 125+ mods across 14 categories
- Our AC bypass script targets: Silverback exports, CodeStage IL2CPP exports, root/debug

### ORION DRIFT (com.AnotherAxiom.A2) v1.0.85682
- UE5.4, NOT Unity
- RSA signing bypass CONFIRMED WORKING (ARM64 ret instruction patch)
- Infinite loading caused by incompatible mod pak files
- Need UE5.4-compatible paks built for this version

## Mod Architecture

Each game pack in `packs/<game>/` contains:
- `run.sh` - Launcher script (kill, start, wait for PID, inject Frida)
- `game_mods.js` - Frida mod script (root hide + entitlement + game-specific)
- `root_hide.js` - Legacy root hide (some packs)

Games with kernel-launcher packs also have native injectors and .so payloads
(downloaded by `download_mods.sh`, not tracked in git).

## Package: com.gut.loader (NM Shelf / GUT Loader)

All mods deploy under the GUT Loader app data directory.
Install flow: `download_mods.sh` -> `install_nm_shelf.sh` -> select game -> `run.sh`
