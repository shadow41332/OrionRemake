"""
OrionRemake Settings Panel Builder - OD Style
Run in UE5: Tools > Execute Python Script

Creates a Settings widget matching OD's in-game settings panel:
- Magenta/pink header bar
- Dark blue background
- Tab buttons: SAFETY, AUDIO, GAME, CREDITS, LOG
- Checkboxes and sliders for game options
"""

import unreal


def create_settings_panel():
    unreal.log("=== Creating OrionRemake Settings Panel (OD Style) ===")

    factory = unreal.WidgetBlueprintFactory()
    asset_tools = unreal.AssetToolsHelpers.get_asset_tools()

    widget_bp = asset_tools.create_asset(
        "WBP_Settings",
        "/Game/UI",
        unreal.WidgetBlueprint,
        factory
    )

    if widget_bp:
        unreal.log("Settings widget created at /Game/UI/WBP_Settings")
        unreal.log("")
        unreal.log("=== BUILD THIS IN WIDGET DESIGNER: ===")
        unreal.log("")
        unreal.log("OVERALL LAYOUT:")
        unreal.log("  Canvas Panel (root)")
        unreal.log("  > Border (panel bg)")
        unreal.log("    Brush Color: #0A1628 (dark blue, like OD)")
        unreal.log("    Size: 800x600")
        unreal.log("    Anchor: Center")
        unreal.log("")
        unreal.log("HEADER BAR:")
        unreal.log("  > Image (header)")
        unreal.log("    Color: #CC00CC (magenta/pink, matches OD exactly)")
        unreal.log("    Height: 40, dock top, full width")
        unreal.log("  > Text: 'SETTINGS'")
        unreal.log("    Font: Roboto Bold, Size 24")
        unreal.log("    Color: #FFFFFF")
        unreal.log("    Position: left-aligned inside header, padding 15")
        unreal.log("")
        unreal.log("TAB BUTTONS (left sidebar):")
        unreal.log("  Vertical Box, left side, width 160")
        unreal.log("  Each tab button:")
        unreal.log("    - Normal: #2A2A3A, Hovered: #3A3A4A, Selected: #1A6666 (teal)")
        unreal.log("    - Text: Roboto Bold, Size 16, White")
        unreal.log("    - Padding: 10 all sides")
        unreal.log("")
        unreal.log("  Tabs (from OD):")
        unreal.log("    [SAFETY]   - personal bubble, mute settings")
        unreal.log("    [AUDIO]    - master volume, voice volume, SFX")
        unreal.log("    [GAME]     - thumbstick turns, HUD brackets, acceleration")
        unreal.log("    [CREDITS]  - Null Meridian Interactive credits")
        unreal.log("    [LOG]      - debug log output (dev only)")
        unreal.log("")
        unreal.log("GAME TAB CONTENT (right panel):")
        unreal.log("  Title: 'GAME OPTIONS' (Roboto Bold 20, White)")
        unreal.log("  Vertical Box with these controls:")
        unreal.log("")
        unreal.log("  [x] Thumbstick Turns Player    [ ] SMALL")
        unreal.log("      (CheckBox + Text + secondary checkbox)")
        unreal.log("")
        unreal.log("  [ ] Personal Bubble")
        unreal.log("      (CheckBox + Text)")
        unreal.log("")
        unreal.log("  [x] Show HUD Brackets")
        unreal.log("      (CheckBox + Text)")
        unreal.log("")
        unreal.log("  Turn Acceleration  [====----] slider")
        unreal.log("      (Text + Slider, range 0-1)")
        unreal.log("")
        unreal.log("  [ ] Show Spectators")
        unreal.log("      (CheckBox + Text)")
        unreal.log("")
        unreal.log("  [ ] Hide Names")
        unreal.log("      (CheckBox + Text)")
        unreal.log("")
        unreal.log("SAFETY TAB CONTENT:")
        unreal.log("  [x] Personal Space Bubble")
        unreal.log("  Bubble Size [====----] slider")
        unreal.log("  [x] Mute All Players")
        unreal.log("  [ ] Block Friend Requests")
        unreal.log("")
        unreal.log("AUDIO TAB CONTENT:")
        unreal.log("  Master Volume [========] slider")
        unreal.log("  Voice Volume  [======--] slider")
        unreal.log("  SFX Volume    [======--] slider")
        unreal.log("  Music Volume  [====----] slider")
        unreal.log("  [ ] Push to Talk")
        unreal.log("")
        unreal.log("CREDITS TAB:")
        unreal.log("  Scroll Box with:")
        unreal.log("    'ORION REMAKE'")
        unreal.log("    'by Null Meridian Interactive'")
        unreal.log("    ''")
        unreal.log("    'Development: NM Team'")
        unreal.log("    'Server Infrastructure: NM'")
        unreal.log("    'Season 1: Ignition'")
        unreal.log("")
        unreal.log("LOG TAB (dev/admin only):")
        unreal.log("  Multi-Line Text Box (read only)")
        unreal.log("  Monospace font, Size 10")
        unreal.log("  Color: #88BBFF on #0A1628")
        unreal.log("  [x] KEEP LOGGING WHEN AWAY")
        unreal.log("  [x] STAY AT BOTTOM")
        unreal.log("  Shows: connection status, server logs, RTT")
        unreal.log("")
        unreal.log("BOTTOM STATUS BAR:")
        unreal.log("  Text: 'RTT: 0ms 0.00 m/s'")
        unreal.log("  Font: Roboto Regular, Size 12, White")
        unreal.log("  Bottom-center of panel")
    else:
        unreal.log("ERROR: Could not create widget")
        unreal.log("Make sure /Game/UI folder exists")

    unreal.log("")
    unreal.log("=== Settings Panel Setup Complete ===")


create_settings_panel()
