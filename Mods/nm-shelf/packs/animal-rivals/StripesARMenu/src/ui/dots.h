/*
 * dots.h - the dots that drift behind the menu, with thin lines between the ones
 * that are close. The dots near the pointer reach out to it.
 */
#pragma once
#include <float.h>
#include "theme.h"

static constexpr int MR_DOTS_MOST = 60;
static constexpr float MR_DOT_LINK = 150, MR_DOT_GRAB = 180; /* how far a line reaches, in sheet units */
static constexpr float MR_DOT_ROOM = 90;                     /* how close two dots like to be */

struct MrDot { float x, y, vx, vy, size, shown; };
static MrDot g_dots[MR_DOTS_MOST];
static int g_dot_count;

static inline float mr_random(void) { /* 0 to 1 */
    static unsigned int r = 2463534242u;
    r ^= r << 13;
    r ^= r >> 17;
    r ^= r << 5;
    return (float)(r >> 8) * (1.0f / 16777216.0f);
}

/* A new dot goes where there is room, so they start out evenly spread. */
static inline void mr_dot_add(float w, float h) {
    MrDot &d = g_dots[g_dot_count];
    float most = -1.0f;
    for (int attempt = 0; attempt < 14; attempt++) {
        const float x = 10.0f + mr_random() * (w - 20.0f), y = 10.0f + mr_random() * (h - 20.0f);
        float room = FLT_MAX;
        for (int i = 0; i < g_dot_count; i++)
            room = fminf(room, (g_dots[i].x - x) * (g_dots[i].x - x) + (g_dots[i].y - y) * (g_dots[i].y - y));
        if (room > most) {
            most = room;
            d.x = x;
            d.y = y;
        }
    }
    const float turn = mr_random() * 6.2831853f, speed = 8.0f + mr_random() * 12.0f;
    d.vx = cosf(turn) * speed;
    d.vy = sinf(turn) * speed;
    d.size = 1.2f + mr_random() * mr_random() * 1.5f;
    d.shown = 0.0f;
    g_dot_count++;
}

static inline void mr_dots_move(int want, float w, float h, float dt) {
    want = want < MR_DOTS_MOST ? want : MR_DOTS_MOST;
    while (g_dot_count < want) mr_dot_add(w, h);
    while (g_dot_count > want && g_dots[g_dot_count - 1].shown <= 0.0f) g_dot_count--;
    for (int i = 0; i < g_dot_count; i++) {
        MrDot &d = g_dots[i];
        d.shown = mr_c01(d.shown + (i < want ? dt : -dt) / 0.6f);
        /* Dots that come close drift apart again, so they never bunch up. */
        for (int j = 0; j < g_dot_count; j++) {
            const float dx = d.x - g_dots[j].x, dy = d.y - g_dots[j].y, far2 = dx * dx + dy * dy;
            if (far2 < MR_DOT_ROOM * MR_DOT_ROOM && far2 > 0.01f) {
                const float away = sqrtf(far2), push = (1.0f - away / MR_DOT_ROOM) * 16.0f * dt / away;
                d.vx += dx * push;
                d.vy += dy * push;
            }
        }
        const float speed = sqrtf(d.vx * d.vx + d.vy * d.vy), keep = speed > 20.0f ? 20.0f / speed : speed < 6.0f && speed > 0.01f ? 6.0f / speed : 1.0f;
        d.vx *= keep;
        d.vy *= keep;
        d.x += d.vx * dt;
        d.y += d.vy * dt;
        if (d.x < 8.0f) d.vx = fabsf(d.vx);
        if (d.x > w - 8.0f) d.vx = -fabsf(d.vx);
        if (d.y < 8.0f) d.vy = fabsf(d.vy);
        if (d.y > h - 8.0f) d.vy = -fabsf(d.vy);
    }
}

/* ox, oy and s say where the sheet is, px and py where the pointer is on it. */
static inline void mr_dots_draw(ImDrawList *dl, float ox, float oy, float s, float px, float py, float grab) {
    const float line = s > 1.0f ? s : 1.0f;
    for (int i = 0; i < g_dot_count; i++) {
        const MrDot &d = g_dots[i];
        const ImVec2 p(ox + d.x * s, oy + d.y * s);
        for (int j = i + 1; j < g_dot_count; j++) {
            const MrDot &e = g_dots[j];
            const float far2 = (d.x - e.x) * (d.x - e.x) + (d.y - e.y) * (d.y - e.y);
            if (far2 >= MR_DOT_LINK * MR_DOT_LINK) continue;
            const float near_ = 1.0f - sqrtf(far2) / MR_DOT_LINK;
            dl->AddLine(p, ImVec2(ox + e.x * s, oy + e.y * s), mr_fade(g_pal.dot, near_ * 0.55f * d.shown * e.shown), line);
        }
        const float to2 = (d.x - px) * (d.x - px) + (d.y - py) * (d.y - py);
        if (grab > 0.0f && to2 < MR_DOT_GRAB * MR_DOT_GRAB)
            dl->AddLine(p, ImVec2(ox + px * s, oy + py * s), mr_fade(g_pal.dot, (1.0f - sqrtf(to2) / MR_DOT_GRAB) * 0.75f * grab * d.shown), line);
        dl->AddCircleFilled(p, d.size * s, mr_fade(g_pal.dot, 0.72f * d.shown), 12);
    }
}
