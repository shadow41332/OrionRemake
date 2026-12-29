# OD DevTalk Intel (from Discord #dev-talk)
## Extracted for Comp Build reference

---

## AA TEAM MEMBERS
- **AA_MIKE** - Cosmetic designer (Tempest, Dark Matter/Parallax, Fathom/Stingwake, Predarex)
- **Zzenith** - Systems/gameplay (momentum shift, performance, ranked matchmaking)
- **AA_sakura** - Level design (Club District Revamp / "Orion Revamp")
- **Storm [ODVR]** - Z-Drift lead (Z-Drift Lab, new arenas)
- **Yasaifex [VRLN]** - Environment art (Zero Gravity Update, Z-Drift Plaza)
- **Thrawn [GTMM]** - Level design (DRAFT areas, Fieldhouse, Micro-Driftblitz)
- **AA_Kazznaz** - Arena design, challenges
- **AA_Hunter** - Z-Drift arena iterations

---

## RANKED MATCHMAKING (from Zzenith)
- Queue from shuttle or Orion station
- Matchmaker searches across ALL players in game, transfers to arena (can be different server)
- 8 placement matches before getting a rank
- Team closed-comms in ranked
- MMR decay over time (catches up if you keep playing at same level)
- Show/hide rank AND level individually in Settings and Safety Panel
- Cross-region matching when not enough players at your skill level
- No queueing with friends (evaluated but not shipped)
- 4v4 Driftball only, in OG arena (ranked)
- Ranked terminals on ARES servers, shuttle, Driftball district
- No goalie tackling rule in ranked

### Ranked Tiers (confirmed order):
Bronze, Silver, Gold, Diamond, Celestial, Vela (Stellar mentioned in early test)

---

## MOMENTUM SHIFT (from Zzenith)
- Community name for a BUG: moving fast toward surface, hit off keeping speed while turning 90 degrees
- Was left in because it feels fun and was well-liked
- Removed from main game because: makes solo play too strong in Driftball, hard to defend against
- SOLUTION: Special material with momentum shift properties for Level Editor
- Course creators/tag map makers can choose WHERE to use it
- Players can still maintain speed by carving or landing on ramps
- "Bouncy" material also being explored

---

## PERFORMANCE MODE (from Zzenith)
- Experimental setting for competitive
- When enabled in rollback gamemode: disables cosmetics, player shadows, spectators, background features
- Players outside arena: lower quality, less frequent updates
- Goal: best possible framerate for competitive (90fps target for VR)

---

## COMPETITIVE ARENAS
- OG arena used for ranked 4v4
- "New competitive 4v4 arena" tested in second ranked test
- ODC (Orion Drift Competitive) iterated on rules: faster speed gain, lower top speed
- ARES fleet = competitive servers

---

## Z-DRIFT (Zero-G Mode)
- Z-Drift Lab: empty arena loaded with LE (Level Editor) geo
- Community collaboration for new arena designs
- 3 arenas grouped above Driftball District
- Changes being worked on:
  - Regrabbing: core system, current version too slow, tweaking speeds
  - Tackling: not great, tuning grab/tackle speeds
  - Paddling/Carving: speed and effectiveness being adjusted
  - Special materials to change movement system effectiveness
- Z-Drift Plaza: district-sized zone with 3 arenas, viewing areas, 0G minigames, training zones
- New gamemodes: 0G Tag, 0G Laser Tag

---

## CLUB DISTRICT REVAMP / "ORION REVAMP" (from AA_sakura)
- Started as club update, became station-wide overhaul
- Top 9 golf holes spread beyond Club District bounds, crossing gravity zones
- Final hole in half-g zone
- Half-g Driftblitz field + 2 DRAFT areas in half-g zone
- New Fieldhouse building (by Yasaifex) holds 6 Strike courts
- Golf terrain goes OVER the Fieldhouse
- Bottom 9 expanded to west mini district
- Baseball field added (freeplay only)
- Weekly challenges moved to new DRAFT District (full surface + underground)
- Scraprun moved between Parkour District and DRAFT District
- Driftblitz moved next to Club District
- Driftplexes removed from underneath
- 2 new 4v4 arenas on surface of mini districts beside Driftball
- Micro-Driftblitz field (by Thrawn) + Basketball courts
- Half-g Driftball arena added
- Z-Drift arenas grouped and docked above Driftball District

---

## COSMETIC BUNDLES (from AA_MIKE)
### Tempest (Storm team)
- Oberon Environmental Control Systems brand
- Graphite + electric yellow palette
- Lightning crown, lightning accents
- Lightning hammer wieldable
- "Controlled power" theme

### Dark Matter (Apex Excelsior)
- Top-tier bundle
- Cyberpunk/retro-futurist Tron-style design
- Blue data lines tracing through body
- Small orange accents for contrast
- Parallax hoverboard with embedded Apex logo, blue edge glow

### Fathom (Cuttlefish team)
- Deep-sea creature inspiration
- Cuttlefish/nautilus headpiece
- Coral growths on bracers/chest
- Stingwake hoverboard (manta ray shape)
- Calmer, mysterious aesthetic

### Predarex (Ironclad)
- T-Rex inspired helmet (visor inside jaws)
- Oversized T-Rex footprint shoulders
- Deep red + bright green palette (Jurassic Park nod)
- Military/arcade hybrid feel

---

## DRAFT SYSTEM
- DRAFT areas: modular zones for swappable game modes
- Much bigger than old Volleyfall courts
- Used for weekly challenges (Parkour, Racing)
- Full DRAFT District created with surface + underground area
- Level Editor creators can load content into DRAFT areas

---

## RANKED TIERS (CONFIRMED with icons)
Order: Scrap, Bronze, Silver, Gold, Crystal, Stellar (each with 3 sub-tiers: I, II, III)
- Scrap: dark/gray gem shape
- Bronze: copper/bronze gem
- Silver: silver/white gem
- Gold: gold/yellow gem
- Crystal: teal/cyan gem with glow
- Stellar: purple/magenta star burst with sparkle effects
November 2026 distribution: Scrap 19.0%, Bronze 19.3%, Silver 19.5%, Gold 15.9%, Crystal ~8-9%, Stellar ~5%

---

## ARES ARENA (OG Competitive - by Thrawn)
- Purple/green/white neon color scheme
- Multiple elevated goals with green domes
- Purple support beams/framework structure
- "ALPHA 03" signage
- OG nebula skybox visible (pink/magenta)
- This is the STANDARD competitive arena used for ranked 4v4

---

## NEW ARENA DESIGNS (Community/Dev Revamps)
### Yasaifex Arena (1/29/26)
- Red vs Blue split design
- Enclosed dome/capsule shape
- Clear team color separation (red side, blue side)
- Complex internal geometry with ramps and elevated platforms
- Center divider between team sides

### Ender Arena (2/4/26, AAC)
- Green/purple asymmetric design
- Sleek spaceship-like hull exterior
- More organic/aggressive aesthetic
- Compact enclosed design

---

## USEFUL FOR OUR COMP BUILD
1. Ranked matchmaking system (we already have this in server.py)
2. Performance mode toggle (disable cosmetics/shadows for comp)
3. Momentum shift material (could add as advanced movement option)
4. Arena callout names from Makotoo map
5. The OG arena is THE arena for ranked 4v4
6. ARES fleet concept for competitive servers
7. Z-Drift Lab concept for community arena testing
8. Show/hide rank + level individually
9. No goalie tackling in ranked
10. Team closed-comms in ranked matches
