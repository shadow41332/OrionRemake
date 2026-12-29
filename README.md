# OrionRemake

Competitive VR Driftball game by **Null Meridian Interactive** for Meta Quest.

Built with Unreal Engine 5.9, OpenXR, MetaXR.

## Features
- **Ranked System**: Bronze, Silver, Gold, Diamond, Celestial, Vela tiers with ELO-based rating
- **1,201 Cosmetics**: Full catalog (1,179 OD originals + 22 NM custom badges)
- **Multi-Region**: NA and EU dedicated servers
- **Admin Dashboard**: Web-based with mute/kick/ban/reward controls
- **Driftball Arena**: 3v3 competitive VR sport
- **Station Hub**: Lobby with customization, leaderboard, matchmaking, store
- **Backend Server**: Python HTTP server with auth, matchmaking, stats, cosmetics store

## Running the Server

```bash
# NA Server (default)
cd server
python3 server.py

# EU Server (second terminal)
ORION_REGION=EU ORION_PORT=8081 python3 server.py
```

Dashboard: `http://localhost:8080/`
Admin login password: `orion-admin-2026`

## Project Structure
- `Source/` - UE5 C++ game code
- `Config/` - Engine, game, input configs
- `Content/Cosmetics/` - Cosmetic ID catalog data
- `server/` - Backend server + admin dashboard
- `SETUP.md` - Full UE5 setup walkthrough
