"""
OrionRemake Boot Screen Builder - OD Style
Run in UE5: Tools > Execute Python Script

Replicates OD's boot sequence:
- Dark space background with stars
- NM logo center screen (like OD's disc logo)
- "Begin NM Startup Sequence..." in cyan (like OD's "Begin A2 Startup Sequence...")
- Loading dots animation
- Transition to arena
"""

import unreal


def create_boot_screen():
    unreal.log("=== Creating OrionRemake Boot Screen (OD Style) ===")

    factory = unreal.WidgetBlueprintFactory()
    asset_tools = unreal.AssetToolsHelpers.get_asset_tools()

    widget_bp = asset_tools.create_asset(
        "WBP_BootScreen",
        "/Game/UI",
        unreal.WidgetBlueprint,
        factory
    )

    if widget_bp:
        unreal.log("Boot screen widget created at /Game/UI/WBP_BootScreen")
        unreal.log("")
        unreal.log("=== BUILD THIS IN THE WIDGET DESIGNER: ===")
        unreal.log("")
        unreal.log("LAYOUT (OD boot screen style):")
        unreal.log("")
        unreal.log("1. BACKGROUND (full screen):")
        unreal.log("   - Canvas Panel (root)")
        unreal.log("   - Image: fill entire screen, Tint = #050510 (near-black space)")
        unreal.log("   - This is the deep space void background")
        unreal.log("")
        unreal.log("2. NM LOGO (center, large, like OD's disc symbol):")
        unreal.log("   - Vertical Box, center-center anchor")
        unreal.log("   - Text Block: 'NM' or your logo")
        unreal.log("     Font: Roboto Bold, Size 120")
        unreal.log("     Color: #FFFFFF (pure white, like OD's logo)")
        unreal.log("   - Below that, Text Block: 'ORION REMAKE'")
        unreal.log("     Font: Roboto Bold, Size 48")
        unreal.log("     Color: #FFFFFF")
        unreal.log("     Letter Spacing: 800 (spread out like 'PROJECT COMP')")
        unreal.log("")
        unreal.log("3. STARTUP TEXT (below logo, like OD's 'Begin A2 Startup Sequence...'):")
        unreal.log("   - Text Block: 'Begin NM Startup Sequence...'")
        unreal.log("     Font: Roboto Regular, Size 16")
        unreal.log("     Color: #00D4FF (cyan, matches OD exactly)")
        unreal.log("     Anchor: center, offset Y +80 from logo")
        unreal.log("")
        unreal.log("4. LOADING DOTS (bottom center, animated):")
        unreal.log("   - 3 small circles in a row (10x10 each)")
        unreal.log("   - Color: #FFFFFF with pulsing opacity")
        unreal.log("   - Spaced 20px apart, centered below startup text")
        unreal.log("   - Animate: dot 1 bright > dot 2 bright > dot 3 bright > repeat")
        unreal.log("")
        unreal.log("5. VERSION (bottom-right corner):")
        unreal.log("   - Text Block: 'v1.0.0 | NM-OR'")
        unreal.log("     Font: Roboto Light, Size 10")
        unreal.log("     Color: #4A5568 (dim gray)")
        unreal.log("     Anchor: bottom-right, padding 20")
        unreal.log("")
        unreal.log("=== ANIMATION SEQUENCE: ===")
        unreal.log("")
        unreal.log("Timeline (5 seconds total):")
        unreal.log("  0.0s - Screen is black")
        unreal.log("  0.5s - Logo fades in (opacity 0 > 1 over 0.5s)")
        unreal.log("  1.5s - 'Begin NM Startup Sequence...' fades in")
        unreal.log("  2.0s - Loading dots start pulsing")
        unreal.log("  4.0s - Everything fades out (0.5s)")
        unreal.log("  4.5s - Transition: Open Level 'Arena_Classic'")
        unreal.log("")
        unreal.log("=== BLUEPRINT GRAPH SETUP: ===")
        unreal.log("")
        unreal.log("Event Construct:")
        unreal.log("  > Play Animation 'FadeInLogo' (0.5s)")
        unreal.log("  > Delay 1.0s")
        unreal.log("  > Play Animation 'FadeInStartupText' (0.3s)")
        unreal.log("  > Delay 0.5s")
        unreal.log("  > Play Animation 'PulseLoadingDots' (loop)")
        unreal.log("  > Delay 2.0s")
        unreal.log("  > Play Animation 'FadeOutAll' (0.5s)")
        unreal.log("  > Delay 0.5s")
        unreal.log("  > Open Level (by Name): 'Arena_Classic'")
        unreal.log("")
        unreal.log("=== GAME INSTANCE SETUP: ===")
        unreal.log("")
        unreal.log("In your GameInstance Blueprint (or Project Settings):")
        unreal.log("  Default Map = BootScreen_Level (a level that shows this widget)")
        unreal.log("  Create a simple level 'BootScreen_Level' with:")
        unreal.log("    - A camera looking at nothing (black background)")
        unreal.log("    - A Level Blueprint that creates WBP_BootScreen and adds to viewport")
    else:
        unreal.log("ERROR: Could not create widget blueprint")
        unreal.log("Make sure /Game/UI folder exists (right click Content > New Folder > UI)")

    unreal.log("")
    unreal.log("=== Boot Screen Setup Complete ===")


create_boot_screen()
