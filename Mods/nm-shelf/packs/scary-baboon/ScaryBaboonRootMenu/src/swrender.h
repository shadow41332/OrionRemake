// Software rasterizer for Dear ImGui draw data (ScaryBaboonRootMenu payload).
// Renders ImDrawData into a straight-alpha RGBA32 framebuffer that can be
// uploaded to a Unity Texture2D (rows stored bottom-up, Unity convention).
#pragma once

#include <stdint.h>
#include "imgui.h"

// fb: fbw * fbh * 4 bytes, RGBA32, row 0 = bottom row (Unity texture layout).
// atlas: aw * ah * 4 bytes RGBA32 font atlas (row 0 = top row, ImGui layout).
// All draw commands are sampled from the font atlas (ImGui's white pixel is
// used for solid fills, so every primitive works with a single texture).
void swr_rasterize(ImDrawData* dd, uint8_t* fb, int fbw, int fbh,
                   const uint8_t* atlas, int aw, int ah);
