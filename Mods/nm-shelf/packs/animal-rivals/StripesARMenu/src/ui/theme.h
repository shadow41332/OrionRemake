/*
 * theme.h - the menu's colors.
 *
 * A theme is one color. Everything on the menu is made from it: the glass, the
 * cards, the words, the sliders and the dots. No other colors are used.
 *
 * To add a theme, add a line here. It shows up in Settings by itself.
 */
#pragma once
#include <ctype.h>
#include <math.h>
#include <stdlib.h>
#include "imgui/imgui.h"

struct MrTheme { const char *name, *color; };
static const MrTheme MR_THEMES[] = {
    {"Blue",    "#2C78F2"},
    {"Purple",  "#8B5CF6"},
    {"Emerald", "#12B27A"},
    {"Crimson", "#E5304F"},
    {"Amber",   "#F5A623"},
    {"Mono",    "#C9D0DC"},
};
static constexpr int MR_THEME_COUNT = (int)(sizeof(MR_THEMES) / sizeof(MR_THEMES[0]));

/* What everything is drawn in. mr_theme_set works them out. */
static struct MrPalette {
    ImU32 accent, bright, deep; /* the theme's color, and a lighter and a darker one */
    ImU32 on_accent;            /* words on it */
    ImU32 words, dim, gray;     /* words, quieter words, and what cannot be clicked */
    ImU32 head;                 /* the names of the cards */
    ImU32 glass_top, glass_end; /* the window, from top to bottom */
    ImU32 card_top, card_end;   /* a card on it */
    ImU32 dot;                  /* the moving dots */
} g_pal;

/* ------------------------------ mixing colors ----------------------------- */
static inline float mr_c01(float v) { return v > 0.0f ? (v < 1.0f ? v : 1.0f) : 0.0f; }

static inline ImU32 mr_white(float a) { return IM_COL32(255, 255, 255, (int)(mr_c01(a) * 255.0f + 0.5f)); }
static inline ImU32 mr_black(float a) { return IM_COL32(0, 0, 0, (int)(mr_c01(a) * 255.0f + 0.5f)); }
static inline ImU32 mr_rgb(const float *c) {
    return IM_COL32((int)(mr_c01(c[0]) * 255.0f + 0.5f), (int)(mr_c01(c[1]) * 255.0f + 0.5f), (int)(mr_c01(c[2]) * 255.0f + 0.5f), 255);
}
/* Hue from 0 to 360, the rest from 0 to 1. */
static inline ImU32 mr_hsv(float h, float s, float v) {
    float c[3];
    ImGui::ColorConvertHSVtoRGB(h / 360.0f, mr_c01(s), mr_c01(v), c[0], c[1], c[2]);
    return mr_rgb(c);
}
static inline ImU32 mr_mix(ImU32 a, ImU32 b, float t) {
    if (!(t > 0.0f)) return a;
    if (t >= 1.0f) return b;
    ImU32 out = 0;
    for (int shift = 0; shift < 32; shift += 8) {
        const float x = (float)((a >> shift) & 0xFFu), y = (float)((b >> shift) & 0xFFu);
        out |= (ImU32)(x + (y - x) * t + 0.5f) << shift;
    }
    return out;
}
/* The same color, more see-through. */
static inline ImU32 mr_fade(ImU32 c, float a) {
    const ImU32 alpha = (ImU32)((float)((c >> IM_COL32_A_SHIFT) & 0xFFu) * mr_c01(a) + 0.5f);
    return (c & ~IM_COL32_A_MASK) | (alpha << IM_COL32_A_SHIFT);
}

/* --------------------------------- themes --------------------------------- */
static inline bool mr_same_word(const char *a, const char *b) { /* big and small letters count as the same */
    while (*a && tolower((unsigned char)*a) == tolower((unsigned char)*b)) a++, b++;
    return *a == *b;
}
static inline int mr_theme_find(const char *name) {
    for (int i = 0; i < MR_THEME_COUNT; i++)
        if (mr_same_word(name, MR_THEMES[i].name)) return i;
    return -1;
}
/* Reads a color like "#2C78F2". Returns false if it is something else. */
static inline bool mr_read_color(const char *text, float *rgb) {
    if (*text == '#') text++;
    char *end;
    const unsigned long v = strtoul(text, &end, 16);
    if (end - text != 6 || *end || !isxdigit((unsigned char)*text)) return false;
    for (int i = 0; i < 3; i++) rgb[i] = (float)(v >> (16 - 8 * i) & 0xFFu) / 255.0f;
    return true;
}

static inline void mr_theme_set(const float *rgb) {
    float h, s, v;
    ImGui::ColorConvertRGBtoHSV(mr_c01(rgb[0]), mr_c01(rgb[1]), mr_c01(rgb[2]), h, s, v);
    h *= 360.0f;
    v = v > 0.30f ? v : 0.30f; /* never so dark that you cannot see what is on */
    g_pal.accent = mr_hsv(h, s, v);
    g_pal.bright = mr_hsv(h, s * 0.72f, v * 1.18f);
    g_pal.deep = mr_hsv(h, s, v * 0.68f);
    g_pal.words = mr_hsv(h, s * 0.05f, 1.0f);
    g_pal.dim = mr_hsv(h, s * 0.20f, 0.84f);
    g_pal.gray = mr_hsv(h, s * 0.20f, 0.60f);
    g_pal.head = mr_hsv(h, s * 0.45f, 1.0f);
    g_pal.glass_top = mr_hsv(h, s * 0.74f, 0.185f);
    g_pal.glass_end = mr_hsv(h, s * 0.82f, 0.085f);
    g_pal.card_top = mr_fade(mr_mix(g_pal.accent, IM_COL32_WHITE, 0.35f), 0.105f);
    g_pal.card_end = mr_fade(mr_mix(g_pal.accent, IM_COL32_WHITE, 0.20f), 0.060f);
    g_pal.dot = mr_mix(IM_COL32_WHITE, g_pal.head, 0.60f);
    /* Words on a bright color turn dark, so they stay readable. */
    const ImVec4 c = ImGui::ColorConvertU32ToFloat4(g_pal.accent);
    g_pal.on_accent = c.x * 0.30f + c.y * 0.59f + c.z * 0.11f > 0.55f ? g_pal.glass_end : IM_COL32_WHITE;
}
