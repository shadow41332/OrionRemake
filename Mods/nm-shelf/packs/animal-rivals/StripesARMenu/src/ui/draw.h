/*
 * draw.h - boxes, words, light and shadow, and what the pointer is on.
 *
 * Positions are in sheet units: the menu is 1080 x 720 whatever size it is drawn
 * at. Everything eases from one look to the next, so nothing snaps.
 */
#pragma once
#include <float.h>
#include <string.h>
#include "imgui/imgui.h"
#include "sound.h"
#include "theme.h"

static constexpr float MR_W = 1080, MR_H = 720;

/* ---------------------------------- letters ------------------------------- */
enum { MF_TEXT, MF_HEAD, MF_SMALL, MF_TAB, MF_TITLE, MF_COUNT };
/* ImGui wants the height of a whole line, which for Roboto is 1.319 times the size of the letters. */
static constexpr float MR_LINE = 2701.0f / 2048.0f;
static constexpr float MR_FONT_PX[MF_COUNT] = {23.0f * MR_LINE, 21.0f * MR_LINE, 19.0f * MR_LINE, 21.0f * MR_LINE, 26.0f * MR_LINE};
static ImFont *g_fonts[MF_COUNT];

/* ----------------------------------- the pen ------------------------------ */
/* How far something has come from its resting look, each from 0 to 1. */
struct MrAnim { float hover, on, flash, down, place, slide; };

enum { MR_ON_PAGE, MR_ON_KEYS, MR_ON_POPUP };

static struct MrPen {
    ImDrawList *dl;
    float s, ox, oy;     /* the sheet's scale and corner, in pixels */
    float x, y;          /* the pointer, on the sheet */
    float dt;
    int layer;           /* what the pointer is over. Nothing under it can be clicked */
    unsigned int hot;    /* what the pointer is on, or 0 */
    unsigned int held;   /* what is being dragged, or 0 */
    bool down, click;    /* the button is held, and it was pressed just now */
    float press;         /* something was clicked: the pitch of its sound, or 0 */
    const char *tip;     /* for the line at the bottom */
} g_pen;

static inline float mr_approach(float cur, float target, float rate) {
    const float v = target + (cur - target) * expf(-rate * g_pen.dt);
    return fabsf(v - target) < 0.002f ? target : v;
}
static inline float mr_ease_out(float t) { const float u = 1.0f - mr_c01(t); return 1.0f - u * u * u; }

static inline ImVec2 mr_pt(float x, float y) { return ImVec2(g_pen.ox + x * g_pen.s, g_pen.oy + y * g_pen.s); }
/* Boxes sit on whole pixels, so their edges stay sharp. */
static inline ImVec2 mr_px(float x, float y) {
    const ImVec2 p = mr_pt(x, y);
    return ImVec2(floorf(p.x + 0.5f), floorf(p.y + 0.5f));
}

/* ----------------------------------- boxes -------------------------------- */
static inline void mr_rect(float x, float y, float w, float h, ImU32 col, float round = 8.0f, ImDrawFlags corners = 0) {
    g_pen.dl->AddRectFilled(mr_px(x, y), mr_px(x + w, y + h), col, round * g_pen.s, corners);
}

/* Colors everything drawn since first from one color to another, from top to bottom or from left to right. */
static inline void mr_shade(int first, ImVec2 a, ImVec2 b, ImU32 from, ImU32 to, bool across = false) {
    for (int i = first; i < g_pen.dl->VtxBuffer.Size; i++) {
        ImDrawVert &v = g_pen.dl->VtxBuffer[i];
        const float t = across ? (v.pos.x - a.x) / (b.x - a.x) : (v.pos.y - a.y) / (b.y - a.y);
        v.col = mr_fade(mr_mix(from, to, t), (float)(v.col >> IM_COL32_A_SHIFT & 0xFFu) * (1.0f / 255.0f));
    }
}
static inline void mr_fade_rect(float x, float y, float w, float h, ImU32 from, ImU32 to, float round = 8.0f, bool across = false, ImDrawFlags corners = 0) {
    const int first = g_pen.dl->VtxBuffer.Size;
    mr_rect(x, y, w, h, IM_COL32_WHITE, round, corners);
    mr_shade(first, mr_px(x, y), mr_px(x + w, y + h), from, to, across);
}
/* A large box that goes from one color to another, from top to bottom. Only its ends
 * are round shapes, so the big middle part is quick to draw. */
static inline void mr_sheet(float x, float y, float w, float h, ImU32 top, ImU32 end, float round) {
    const float cap = round + 2.0f;
    const ImU32 a = mr_mix(top, end, cap / h), b = mr_mix(top, end, 1.0f - cap / h);
    mr_fade_rect(x, y, w, cap, top, a, round, false, ImDrawFlags_RoundCornersTop);
    g_pen.dl->AddRectFilledMultiColor(mr_px(x, y + cap), mr_px(x + w, y + h - cap), a, a, b, b);
    mr_fade_rect(x, y + h - cap, w, cap, b, end, round, false, ImDrawFlags_RoundCornersBottom);
}
/* A thin line around a box. It is lighter at the top, like the edge of a piece of glass. */
static inline void mr_edge(float x, float y, float w, float h, ImU32 from, ImU32 to, float round = 8.0f, float line = 1.0f) {
    const int first = g_pen.dl->VtxBuffer.Size;
    g_pen.dl->AddRect(mr_px(x, y), mr_px(x + w, y + h), IM_COL32_WHITE, round * g_pen.s, 0, fmaxf(1.0f, line * g_pen.s));
    mr_shade(first, mr_px(x, y), mr_px(x + w, y + h), from, to);
}

/* Soft light around a box, fading out over size. With black it is a shadow. */
static inline void mr_glow(float x, float y, float w, float h, float round, float size, ImU32 col) {
    enum { STEPS = 6, POINTS = 4 * (STEPS + 1) };
    if ((col & IM_COL32_A_MASK) == 0) return;
    ImDrawList *dl = g_pen.dl;
    const ImVec2 a = mr_px(x, y), b = mr_px(x + w, y + h), uv = ImGui::GetFontTexUvWhitePixel();
    const float r = round * g_pen.s, reach[3] = {0.0f, size * 0.42f * g_pen.s, size * g_pen.s};
    const ImU32 cols[3] = {col, mr_fade(col, 0.30f), mr_fade(col, 0.0f)};
    dl->PrimReserve(POINTS * 12, POINTS * 3);
    const unsigned int first = dl->_VtxCurrentIdx;
    for (int i = 0; i < POINTS; i++) {
        const int corner = i / (STEPS + 1); /* top left, top right, bottom right, bottom left */
        const float turn = (float)(corner + 2) * 1.5707963f + (float)(i % (STEPS + 1)) / (float)STEPS * 1.5707963f, dx = cosf(turn), dy = sinf(turn);
        const float cx = corner == 0 || corner == 3 ? a.x + r : b.x - r, cy = corner < 2 ? a.y + r : b.y - r;
        for (int k = 0; k < 3; k++) dl->PrimWriteVtx(ImVec2(cx + dx * (r + reach[k]), cy + dy * (r + reach[k])), uv, cols[k]);
        const unsigned int p = first + (unsigned int)i * 3, q = first + (unsigned int)((i + 1) % POINTS) * 3;
        const unsigned int corners[12] = {p, q, q + 1, p, q + 1, p + 1, p + 1, q + 1, q + 2, p + 1, q + 2, p + 2};
        for (unsigned int n : corners) dl->PrimWriteIdx((ImDrawIdx)n);
    }
}

/* A button. light goes from 0 at rest to 1 under the pointer. */
static inline void mr_key(float x, float y, float w, float h, float light, float round = 11.0f) {
    const ImU32 top = mr_mix(mr_fade(g_pal.words, 0.115f), mr_fade(g_pal.accent, 0.62f), light), end = mr_mix(mr_fade(g_pal.words, 0.055f), mr_fade(g_pal.deep, 0.62f), light);
    mr_fade_rect(x, y, w, h, top, end, round);
    mr_edge(x, y, w, h, mr_mix(mr_white(0.19f), mr_fade(g_pal.bright, 0.95f), light), mr_mix(mr_white(0.08f), mr_fade(g_pal.bright, 0.55f), light), round);
}
/* A hollow, for what slides or gets typed in. */
static inline void mr_well(float x, float y, float w, float h, float light, float round = 11.0f) {
    mr_fade_rect(x, y, w, h, mr_black(0.34f), mr_black(0.22f), round);
    mr_edge(x, y, w, h, mr_mix(mr_white(0.09f), mr_fade(g_pal.bright, 0.85f), light), mr_mix(mr_white(0.17f), mr_fade(g_pal.bright, 0.60f), light), round);
}
/* A box in the theme's color, for what is on. */
static inline void mr_lit(float x, float y, float w, float h, float a, float round = 11.0f) {
    if (a <= 0.0f) return;
    mr_glow(x, y, w, h, round, 10.0f, mr_fade(g_pal.accent, 0.38f * a));
    mr_fade_rect(x, y, w, h, mr_fade(g_pal.bright, a), mr_fade(g_pal.accent, a), round);
    mr_edge(x, y, w, h, mr_white(0.42f * a), mr_white(0.10f * a), round);
}
static inline void mr_line(float x0, float y0, float x1, float y1, ImU32 col, float thick) {
    g_pen.dl->AddLine(mr_pt(x0, y0), mr_pt(x1, y1), col, thick * g_pen.s);
}

/* ----------------------------------- words -------------------------------- */
static inline float mr_text_w(int font, const char *text) {
    return g_fonts[font]->CalcTextSizeA(MR_FONT_PX[font], FLT_MAX, 0.0f, text).x;
}
/* Light words get a shadow, so they can be read in front of anything. */
static inline void mr_letters(ImFont *f, float size, ImVec2 at, ImU32 col, const char *text, float wrap) {
    if ((col >> IM_COL32_G_SHIFT & 0xFFu) > 100)
        g_pen.dl->AddText(f, size, ImVec2(at.x, at.y + fmaxf(1.0f, floorf(g_pen.s + 0.5f))), mr_black((float)(col >> IM_COL32_A_SHIFT) * (0.45f / 255.0f)), text, nullptr, wrap);
    g_pen.dl->AddText(f, size, at, col, text, nullptr, wrap);
}
/* align 0 starts the words at x, 0.5 centers them there and 1 ends them there. Capital
 * letters are centered on mid_y. Words wider than max_w are made smaller until they fit.
 * Returns the width. */
static inline float mr_text(int font, float x, float mid_y, ImU32 col, const char *text, float align, float max_w) {
    ImFont *f = g_fonts[font];
    float size = MR_FONT_PX[font] * g_pen.s;
    float w = f->CalcTextSizeA(size, FLT_MAX, 0.0f, text).x;
    if (max_w <= 0.0f || w <= 0.0f) return 0.0f;
    if (w > max_w * g_pen.s) {
        size *= max_w * g_pen.s / w;
        w = max_w * g_pen.s;
    }
    const ImVec2 p = mr_pt(x, mid_y);
    const float feet = floorf(p.y + size * (1456.0f / 2701.0f) * 0.5f + 0.5f); /* on a whole pixel, so letters stay sharp */
    mr_letters(f, size, ImVec2(p.x - w * align, feet - f->Ascent * size / f->FontSize + 0.01f), col, text, 0.0f);
    return w / g_pen.s;
}
/* Several lines of words, as many as it takes. */
static inline float mr_text_h(int font, const char *text, float w) {
    return g_fonts[font]->CalcTextSizeA(MR_FONT_PX[font], FLT_MAX, w, text).y;
}
static inline void mr_text_lines(int font, float x, float y, ImU32 col, const char *text, float w) {
    ImFont *f = g_fonts[font];
    const ImVec2 p = mr_pt(x, y);
    mr_letters(f, MR_FONT_PX[font] * g_pen.s, ImVec2(p.x, floorf(p.y + 0.5f)), col, text, w * g_pen.s);
}

/* ----------------------------------- groups ------------------------------- */
/* Things drawn between mr_group() and mr_group_end() can be moved, shrunk around
 * a point and made more see-through, all together. */
struct MrGroup { int vtx, cmd; };

static inline MrGroup mr_group(void) {
    g_pen.dl->AddDrawCmd();
    return MrGroup{g_pen.dl->VtxBuffer.Size, g_pen.dl->CmdBuffer.Size - 1};
}
static inline void mr_group_end(const MrGroup &g, float alpha, float scale = 1.0f, ImVec2 mid = ImVec2(0, 0), float down = 0.0f) {
    ImDrawList *dl = g_pen.dl;
    if (alpha < 1.0f)
        for (int i = g.vtx; i < dl->VtxBuffer.Size; i++) dl->VtxBuffer[i].col = mr_fade(dl->VtxBuffer[i].col, alpha);
    if (scale == 1.0f && down == 0.0f) return;
    const float x = mid.x * (1.0f - scale), y = mid.y * (1.0f - scale) + down;
    for (int i = g.vtx; i < dl->VtxBuffer.Size; i++) {
        ImVec2 &p = dl->VtxBuffer[i].pos;
        p = ImVec2(p.x * scale + x, p.y * scale + y);
    }
    for (int i = g.cmd; i < dl->CmdBuffer.Size; i++) {
        ImVec4 &c = dl->CmdBuffer[i].ClipRect;
        c = ImVec4(c.x * scale + x, c.y * scale + y, c.z * scale + x, c.w * scale + y);
    }
}

/* ---------------------------------- pointer ------------------------------- */
struct MrHit { bool hover, press; };

static inline float mr_side(void) { return (g_pen.x / MR_W - 0.5f) * 0.7f; } /* sounds come from where the pointer is */

static inline MrHit mr_touch(unsigned int id, int layer, float x, float y, float w, float h, const char *tip) {
    MrHit hit = {};
    hit.hover = layer == g_pen.layer && !g_pen.held && g_pen.x >= x && g_pen.x < x + w && g_pen.y >= y && g_pen.y < y + h;
    hit.press = hit.hover && g_pen.click;
    if (hit.hover) {
        g_pen.tip = tip;
        g_pen.hot = id;
    }
    return hit;
}
static inline void mr_ease(MrAnim &a, bool hover, bool on, bool press) {
    a.hover = mr_approach(a.hover, hover ? 1.0f : 0.0f, hover ? 26.0f : 13.0f); /* quick to light up, slower to fade */
    a.on = mr_approach(a.on, on ? 1.0f : 0.0f, 22.0f);
    a.flash = press ? 1.0f : mr_approach(a.flash, 0.0f, 11.0f);
    a.down = mr_approach(a.down, press || (hover && g_pen.down) ? 1.0f : 0.0f, 38.0f);
}

/* The soft ticks while something slides: lower on the left, higher on the right, and never a rattle. */
static inline void mr_slide_sound(float place) {
    static double last;
    const double now = ImGui::GetTime(), since = now - last;
    if (since >= 0.0 && since < 0.030) return;
    last = now;
    mr_sound(MS_SLIDE, 0.80f + 0.70f * mr_c01(place), since >= 0.0 && since < 0.12 ? 0.85f : 1.0f, mr_side());
}
