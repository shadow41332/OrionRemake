"""
OrionRemake Boot Screen Builder
Run in UE5: Tools > Execute Python Script
Creates the loading/boot screen widget Blueprint
"""

import unreal

def create_boot_screen():
    unreal.log("=== Creating OrionRemake Boot Screen ===")

    # Create a Widget Blueprint for the boot/loading screen
    factory = unreal.WidgetBlueprintFactory()
    asset_tools = unreal.AssetToolsHelpers.get_asset_tools()

    # Create the widget blueprint
    widget_bp = asset_tools.create_asset(
        "WBP_BootScreen",
        "/Game/UI",
        unreal.WidgetBlueprint,
        factory
    )

    if widget_bp:
        unreal.log("Boot screen widget created at /Game/UI/WBP_BootScreen")
        unreal.log("")
        unreal.log("=== MANUAL SETUP (do this in the Widget Designer): ===")
        unreal.log("")
        unreal.log("1. BACKGROUND:")
        unreal.log("   - Add Canvas Panel (root)")
        unreal.log("   - Add Image, fill screen, color: #0A0E1A (dark navy)")
        unreal.log("")
        unreal.log("2. LOGO (center):")
        unreal.log("   - Add Vertical Box, center anchored")
        unreal.log("   - Add Text: 'ORION' size 72, color cyan #06B6D4, font bold")
        unreal.log("   - Add Text: 'REMAKE' size 72, color purple #8B5CF6, font bold")
        unreal.log("   - Add Text: 'by Null Meridian Interactive' size 14, color #94A3B8")
        unreal.log("")
        unreal.log("3. LOADING BAR (bottom):")
        unreal.log("   - Add Progress Bar, bottom-center anchored")
        unreal.log("   - Width: 400, Height: 4")
        unreal.log("   - Fill color: cyan #06B6D4")
        unreal.log("   - Background: #1A2240")
        unreal.log("")
        unreal.log("4. LOADING TEXT:")
        unreal.log("   - Add Text below progress bar")
        unreal.log("   - 'Connecting to servers...' size 12, color #94A3B8")
        unreal.log("")
        unreal.log("5. VERSION TEXT (bottom right):")
        unreal.log("   - Add Text: 'v1.0.0 | Season 1: Ignition'")
        unreal.log("   - size 10, color #64748B")
        unreal.log("")
        unreal.log("6. ANIMATION:")
        unreal.log("   - Add animation: logo fades in over 1s")
        unreal.log("   - Progress bar fills over 3s")
        unreal.log("   - Text cycles: 'Loading assets...' > 'Connecting...' > 'Ready'")
        unreal.log("   - On complete: Open Arena_Classic level")
    else:
        unreal.log("ERROR: Could not create widget blueprint")
        unreal.log("Make sure the /Game/UI folder exists (create it in Content Browser)")

    unreal.log("")
    unreal.log("=== Boot Screen Setup Complete ===")

create_boot_screen()
