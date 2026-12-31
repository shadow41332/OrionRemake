// Software renderer for Dear ImGui draw data. Needs no graphics API: it fills a
// plain 32 bit picture that you can upload to a texture or copy to a window.
#pragma once

#include <stdint.h>
#include "imgui/imgui.h"

// What the picture looks like. 0 is RGBA with straight alpha, for a material that
// blends SrcAlpha, OneMinusSrcAlpha.
enum {
    SWR_PREMULTIPLIED = 1, // for blending with One, OneMinusSrcAlpha. A little faster and more exact
    SWR_BGRA = 2,          // blue first, for Windows bitmaps and B8G8R8A8 textures
    SWR_TOP_FIRST = 4,     // row 0 is the top row
};

// fb: fbw * fbh * 4 bytes, row 0 = bottom row (Unity texture layout), unless you
// ask for SWR_TOP_FIRST.
// atlas: aw * ah * 4 bytes RGBA32 font atlas (row 0 = top row, ImGui layout).
// Everything ImGui draws samples the font atlas, so one texture is enough.
void swr_rasterize(const ImDrawData* dd, uint8_t* fb, int fbw, int fbh,
                   const uint8_t* atlas, int aw, int ah, int flags = 0);

// A fingerprint of the draw data. If it is the same as last frame, the picture
// is too, and you can skip swr_rasterize and the upload.
uint64_t swr_hash(const ImDrawData* dd);
