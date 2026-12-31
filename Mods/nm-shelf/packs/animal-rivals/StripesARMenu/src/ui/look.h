/*
 * look.h - the second half of stripes.cpp: gives every card and row a place, draws
 * them, and looks at what the pointer does.
 */
namespace {

/* =========================== 4. giving everything a place =========================== */

constexpr float PAD = 28, GAP = 18;                              /* around the page, and between cards */
constexpr float PAGE_TOP = 140, PAGE_END = 668;                  /* where the page starts and ends */
constexpr float CARD_HEAD = 52, CARD_SIDE = 20, CARD_END = 14;   /* inside a card */
constexpr float KEYS_H = 240, KEYS_GAP = 30;                     /* the keyboard */

/* The options of a choice stand next to each other, on as few lines as they need. */
int option_columns(const Row &r, float w) {
    if (r.options.empty()) return 1;
    float widest = 0.0f;
    for (const char *o : r.options) widest = fmaxf(widest, mr_text_w(MF_SMALL, o));
    const int n = (int)r.options.size(), fit = (int)((w - 8.0f) / (widest + 20.0f)), most = fit < 1 ? 1 : fit < n ? fit : n;
    const int lines = (n + most - 1) / most;
    return (n + lines - 1) / lines; /* six on two lines are three and three */
}

float row_height(const Row &r, float w) {
    switch (r.kind) {
    case TOGGLE:
    case COLOR: return 46;
    case SLIDER: return 74;
    case CHOICE: {
        const int across = option_columns(r, w), lines = ((int)r.options.size() + across - 1) / across;
        return (r.name[0] ? 42.0f : 0.0f) + (float)lines * 38.0f + 8.0f + 12.0f;
    }
    case BUTTON:
    case TEXTBOX: return 54;
    case INFO: return 42;
    case TEXT: return mr_text_h(r.on ? MF_HEAD : MF_TEXT, r.value, w) + 10.0f;
    }
    return 0;
}

/* Puts the rows of a card below each other, or in a wide card two by two. Returns the height of the card. */
float place_rows(Box &b) {
    const float room = b.w - 2.0f * CARD_SIDE, between = 40.0f, half = (room - between) * 0.5f;
    float y = b.name[0] ? CARD_HEAD : CARD_SIDE - 6.0f, line = 0.0f;
    int column = 0;
    for (size_t i = 0; i < b.rows.size();) {
        size_t n = 1; /* rows on this spot, next to each other */
        while (i + n < b.rows.size() && g_rows[(size_t)b.rows[i + n]].beside) n++;
        const bool whole = !b.wide || g_rows[(size_t)b.rows[i]].kind == TEXT;
        if (whole && column) y += line, line = 0.0f, column = 0;
        const float w = whole ? room : half, each = (w - 10.0f * (float)(n - 1)) / (float)n;
        for (size_t k = 0; k < n; k++) {
            Row &r = g_rows[(size_t)b.rows[i + k]];
            r.x = b.x + CARD_SIDE + (float)column * (half + between) + (float)k * (each + 10.0f);
            r.y = b.y + y;
            r.w = each;
            r.h = row_height(r, each);
            line = fmaxf(line, r.h);
        }
        i += n;
        if (whole || column == 1) y += line, line = 0.0f, column = 0;
        else column = 1;
    }
    return y + line + CARD_END;
}

/* Puts the cards in two columns. The next card goes where there is the most room. Returns the height of the page. */
float place_boxes(const std::vector<Box *> &boxes) {
    float end[2] = {0.0f, 0.0f};
    Box *last[2] = {};
    const auto level = [&] { /* the lowest cards end on the same line */
        const int low = end[0] < end[1] ? 0 : 1;
        if (last[low]) last[low]->h += end[1 - low] - end[low];
        end[low] = end[1 - low];
        last[0] = last[1] = nullptr;
    };
    for (Box *b : boxes) {
        b->wide = b->wide || boxes.size() == 1;
        if (b->wide) level();
        const int column = !b->wide && end[1] < end[0] ? 1 : 0;
        b->w = b->wide ? MR_W - 2.0f * PAD : (MR_W - 2.0f * PAD - GAP) * 0.5f;
        b->x = PAD + (float)column * (b->w + GAP);
        b->y = end[column];
        b->h = place_rows(*b);
        last[column] = b;
        end[column] += b->h + GAP;
        if (b->wide) end[1] = end[0];
        if (end[0] > 0.0f && end[1] > 0.0f && fabsf(end[0] - end[1]) < 50.0f) level(); /* nearly the same height: make it the same */
    }
    level();
    return end[0] > 0.0f ? end[0] - GAP : 0.0f;
}

/* ================================ 5. drawing the rows ================================ */

float g_view_top, g_view_end; /* the part of the sheet where the page shows */

/* Is the pointer on this row, and did it click? A locked row says why, and does nothing. */
MrHit touch(const Row &r, unsigned int id, float x, float y, float w, float h) {
    if (g_pen.y < g_view_top || g_pen.y >= g_view_end) return MrHit();
    const MrHit hit = mr_touch(id, MR_ON_PAGE, x, y, w, h, r.tip);
    if (!hit.hover || !r.lock) return hit;
    g_pen.tip = r.lock;
    g_pen.hot = 0;
    if (hit.press) mr_sound(MS_LOCKED, 1.0f, 1.0f, mr_side());
    return MrHit();
}
void clicked(const Row &r, int part, float pitch) {
    g_clicked = r.id;
    g_part = part;
    g_pen.press = r.id == g_sound_row ? 0.0f : pitch;
}

void draw_toggle(const Row &r, float x, float y, float w, float h) {
    const MrHit hit = touch(r, r.id, x - 10, y, w + 20, h);
    MrAnim &a = look(r.id);
    mr_ease(a, hit.hover, r.on, hit.press);
    if (a.hover > 0.0f) mr_rect(x - 10, y, w + 20, h, mr_white(0.065f * a.hover), 11.0f);
    const float mid = y + h * 0.5f, sw = 50, sh = 28, sx = x + w - sw, sy = mid - sh * 0.5f;
    mr_text(MF_TEXT, x, mid, g_pal.words, r.name, 0.0f, w - sw - 16.0f);
    mr_well(sx, sy, sw, sh, a.hover * 0.6f, sh * 0.5f);
    mr_lit(sx, sy, sw, sh, a.on, sh * 0.5f);
    g_pen.dl->AddCircleFilled(mr_pt(sx + 14.0f + (sw - 28.0f) * a.on, mid), (9.5f + a.down) * g_pen.s, mr_mix(g_pal.dim, g_pal.on_accent, a.on));
    if (hit.press) clicked(r, 0, r.on ? 0.94f : 1.07f); /* off sounds a little lower than on */
}

/* The track of a slider. place runs from 0 on the left to 1 on the right. */
void draw_track(MrAnim &a, float x, float y, float w, float place) {
    const float h = 20, edge = 9;
    a.place = mr_approach(a.place, place, 32.0f);
    const float at = x + edge + a.place * (w - 2.0f * edge);
    mr_well(x, y, w, h, a.hover, h * 0.5f);
    g_pen.dl->PushClipRect(mr_px(x, y), mr_px(at, y + h), true); /* the colored part ends under the handle */
    mr_fade_rect(x, y, at - x + h, h, g_pal.deep, mr_mix(g_pal.accent, g_pal.bright, a.hover), h * 0.5f, true);
    mr_edge(x, y, at - x + h, h, mr_white(0.30f), mr_white(0.06f), h * 0.5f);
    g_pen.dl->PopClipRect();
    const float hw = 7.0f + 1.5f * a.on, hh = 28.0f + 3.0f * a.on, hx = at - hw * 0.5f, hy = y + (h - hh) * 0.5f;
    mr_glow(hx, hy, hw, hh, hw * 0.5f, 7.0f, mr_black(0.45f));
    mr_rect(hx, hy, hw, hh, IM_COL32_WHITE, hw * 0.5f);
}
float track_place(float x, float w) { return mr_c01((g_pen.x - x - 9.0f) / (w - 18.0f)); }

void draw_slider(const Row &r, float x, float y, float w) {
    const MrHit hit = touch(r, r.id, x - 8, y + 34, w + 16, 38);
    if (hit.press) {
        g_pen.held = r.id;
        g_pen.press = 1.0f;
    }
    const bool held = g_pen.held == r.id && !r.lock;
    if (held) {
        g_sliding = r.id;
        g_slid_to = track_place(x, w);
        g_pen.hot = r.id;
        g_pen.tip = r.tip;
    }
    MrAnim &a = look(r.id);
    mr_ease(a, held || hit.hover, held, false);
    const float value = mr_text(MF_TEXT, x + w, y + 23, g_pal.head, r.value, 1.0f, w * 0.5f);
    mr_text(MF_TEXT, x, y + 23, g_pal.words, r.name, 0.0f, w - value - 14.0f);
    draw_track(a, x, y + 43, w, r.place);
}

void draw_choice(const Row &r, float x, float y, float w) {
    if (r.name[0]) mr_text(MF_TEXT, x, y + 23, g_pal.words, r.name, 0.0f, w);
    y += r.name[0] ? 42.0f : 0.0f;
    const int n = (int)r.options.size(), across = option_columns(r, w), lines = (n + across - 1) / across;
    const float cell = (w - 8.0f) / (float)across, h = 38;
    if (!n) return;
    mr_well(x, y, w, (float)lines * h + 8.0f, 0.0f, 13.0f);

    /* The lit box slides from one option to the other. */
    MrAnim &a = look(r.id);
    const bool any = r.pick >= 0 && r.pick < n;
    if (any) {
        const float column = (float)(r.pick % across), line = (float)(r.pick / across);
        if (a.on <= 0.0f) a.place = column, a.slide = line;
        a.place = mr_approach(a.place, column, 22.0f);
        a.slide = mr_approach(a.slide, line, 22.0f);
    }
    a.on = mr_approach(a.on, any ? 1.0f : 0.0f, 22.0f);
    mr_lit(x + 4.0f + a.place * cell, y + 4.0f + a.slide * h, cell, h, a.on, 10.0f);

    for (int i = 0; i < n; i++) {
        const unsigned int id = r.id + 1u + (unsigned int)i;
        const float ox = x + 4.0f + (float)(i % across) * cell, oy = y + 4.0f + (float)(i / across) * h;
        const MrHit hit = touch(r, id, ox, oy, cell, h);
        MrAnim &o = look(id);
        mr_ease(o, hit.hover, false, hit.press);
        const float lit = a.on * mr_c01(1.0f - fabsf(a.place - (float)(i % across)) - fabsf(a.slide - (float)(i / across)));
        if (o.hover > 0.0f) mr_rect(ox + 1, oy + 1, cell - 2, h - 2, mr_white(0.09f * o.hover * (1.0f - lit)), 9.0f);
        mr_text(MF_SMALL, ox + cell * 0.5f, oy + h * 0.5f, mr_mix(mr_mix(g_pal.dim, g_pal.words, o.hover), g_pal.on_accent, lit), r.options[(size_t)i], 0.5f, cell - 12.0f);
        if (hit.press) clicked(r, i, 1.0f);
    }
}

void draw_push(const MrHit &hit, unsigned int id, float x, float y, float w, float h, const char *label, bool on, int font) {
    MrAnim &a = look(id);
    mr_ease(a, hit.hover, on, hit.press);
    const float in = 1.5f * a.down;
    x += in, y += in, w -= 2.0f * in, h -= 2.0f * in;
    mr_key(x, y, w, h, a.hover);
    mr_lit(x, y, w, h, a.on);
    if (a.flash > 0.0f) mr_rect(x, y, w, h, mr_fade(g_pal.bright, 0.55f * a.flash), 11.0f);
    mr_text(font, x + w * 0.5f, y + h * 0.5f, mr_mix(g_pal.words, g_pal.on_accent, a.on), label, 0.5f, w - 14.0f);
}
/* A button that is not a row. Returns true when it was clicked. */
bool push(unsigned int id, int layer, float x, float y, float w, float h, const char *label, const char *tip, bool on = false, int font = MF_TEXT) {
    const MrHit hit = mr_touch(id, layer, x, y, w, h, tip);
    draw_push(hit, id, x, y, w, h, label, on, font);
    if (hit.press) g_pen.press = 1.0f;
    return hit.press;
}

void draw_color(const Row &r, float x, float y, float w, float h) {
    const MrHit hit = touch(r, r.id, x - 10, y, w + 20, h);
    MrAnim &a = look(r.id);
    mr_ease(a, hit.hover, false, hit.press);
    if (a.hover > 0.0f) mr_rect(x - 10, y, w + 20, h, mr_white(0.065f * a.hover), 11.0f);
    const float mid = y + h * 0.5f, cw = 74, ch = 28;
    mr_text(MF_TEXT, x, mid, g_pal.words, r.name, 0.0f, w - cw - 16.0f);
    mr_rect(x + w - cw, mid - ch * 0.5f, cw, ch, r.color, 9.0f);
    mr_edge(x + w - cw, mid - ch * 0.5f, cw, ch, mr_white(0.45f + 0.35f * a.hover), mr_white(0.25f + 0.35f * a.hover), 9.0f, 1.5f);
    if (hit.press) clicked(r, 0, 1.0f);
}

/* What is typed, with a blinking line behind it. When it gets too long, its end stays in sight. */
void draw_typed(unsigned int id, const MrHit &hit, float x, float y, float w, float h, const char *text, const char *hint) {
    const bool typing = g_typing == id;
    MrAnim &a = look(id);
    mr_ease(a, hit.hover, typing, false);
    mr_glow(x, y, w, h, 11.0f, 10.0f, mr_fade(g_pal.accent, 0.40f * a.on));
    mr_well(x, y, w, h, fmaxf(a.hover * 0.6f, a.on));
    const float mid = y + h * 0.5f, room = w - 30.0f, text_w = mr_text_w(MF_TEXT, text), left = x + 14.0f - fmaxf(0.0f, text_w - room);
    g_pen.dl->PushClipRect(mr_px(x + 6.0f, y), mr_px(x + w - 6.0f, y + h), true);
    if (text[0]) mr_text(MF_TEXT, left, mid, g_pal.words, text, 0.0f, FLT_MAX);
    else mr_text(MF_TEXT, x + (typing ? 22.0f : 14.0f), mid, g_pal.gray, hint, 0.0f, w - 36.0f);
    if (typing && fmod(ImGui::GetTime(), 1.0) < 0.55) mr_rect(left + text_w + 2.0f, mid - 12.0f, 2.0f, 24.0f, g_pal.bright, 1.0f);
    g_pen.dl->PopClipRect();
}

void draw_row(const Row &r, float x, float y) {
    const float w = r.w, h = r.h;
    switch (r.kind) {
    case TOGGLE: draw_toggle(r, x, y, w, h); break;
    case SLIDER: draw_slider(r, x, y, w); break;
    case CHOICE: draw_choice(r, x, y, w); break;
    case COLOR: draw_color(r, x, y, w, h); break;
    case BUTTON: {
        const MrHit hit = touch(r, r.id, x, y + 1, w, 44);
        draw_push(hit, r.id, x, y + 1, w, 44, r.name, false, MF_TEXT);
        if (hit.press) clicked(r, 0, 1.0f);
        break;
    }
    case TEXTBOX: {
        const float name_w = r.name[0] ? fminf(mr_text_w(MF_TEXT, r.name) + 18.0f, w * 0.45f) : 0.0f;
        const MrHit hit = touch(r, r.id, x + name_w, y + 2, w - name_w, 42);
        if (name_w > 0.0f) mr_text(MF_TEXT, x, y + 23, g_pal.words, r.name, 0.0f, name_w - 18.0f);
        draw_typed(r.id, hit, x + name_w, y + 2, w - name_w, 42, r.value, "Type here");
        if (hit.press) clicked(r, 0, 1.0f);
        break;
    }
    case INFO: {
        const float value = mr_text(MF_TEXT, x + w, y + h * 0.5f, g_pal.words, r.value, 1.0f, w * 0.6f);
        mr_text(MF_TEXT, x, y + h * 0.5f, g_pal.dim, r.name, 0.0f, w - value - 14.0f);
        break;
    }
    case TEXT: mr_text_lines(r.on ? MF_HEAD : MF_TEXT, x, y + 8, r.on ? g_pal.words : g_pal.dim, r.value, w); break;
    }
}

void draw_box(const Box &b, float down) {
    const float y = b.y + down;
    if (y > g_view_end || y + b.h < g_view_top) return;
    mr_sheet(b.x, y, b.w, b.h, g_pal.card_top, g_pal.card_end, 16.0f);
    mr_edge(b.x, y, b.w, b.h, mr_white(0.17f), mr_white(0.06f), 16.0f);
    if (b.name[0]) mr_text(MF_HEAD, b.x + CARD_SIDE, y + 27, g_pal.head, b.name, 0.0f, b.w - 2.0f * CARD_SIDE);
    for (int i : b.rows) {
        const Row &r = g_rows[(size_t)i];
        if (r.y + down > g_view_end || r.y + r.h + down < g_view_top) continue;
        const MrGroup g = mr_group();
        draw_row(r, r.x, r.y + down);
        if (r.lock) mr_group_end(g, 0.42f);
    }
}

/* =========================== 6. keyboard and color window =========================== */

void draw_panel(float x, float y, float w, float h, float round, bool shadow = true) {
    if (shadow) mr_glow(x, y, w, h, round, 40.0f, mr_black(0.50f));
    mr_sheet(x, y, w, h, mr_fade(g_pal.glass_top, 0.96f), mr_fade(g_pal.glass_end, 0.96f), round);
    mr_edge(x, y, w, h, mr_white(0.30f), mr_white(0.10f), round);
}

void draw_keyboard(float top) {
    static const char *const lines[4] = {"1234567890-", "qwertyuiop'", "asdfghjkl:.", "zxcvbnm_"};
    static const char *const words[6][2] = {{"Caps", "Type capitals."}, {"Space", "Type a space."}, {"Delete", "Delete the last letter."},
                                            {"Clear", "Clear what you typed."}, {"Enter", "Finish typing."}, {"Hide", "Put the keyboard away."}};
    static bool caps;
    const float key_h = 41, step = key_h + 5;
    if (top < MR_H) mr_fade_rect(0, top - 26.0f, MR_W, 40.0f, mr_black(0.0f), mr_black(0.45f), 0.0f); /* a shadow on the page it covers */
    draw_panel(0, top, MR_W, KEYS_H, 22.0f, false);
    for (int row = 0; row < 4; row++)
        for (int k = 0; lines[row][k]; k++) {
            const char c = lines[row][k], shown[2] = {caps ? (char)toupper((unsigned char)c) : c, 0};
            if (push(ID_KEY + (unsigned int)(row * 11 + k), MR_ON_KEYS, 14.0f + (float)k * 96.0f, top + 8.0f + (float)row * step, 90, key_h, shown, "")) g_typed += shown[0];
        }
    for (int i = 0; i < 6; i++) {
        if (!push(ID_KEY + 50 + (unsigned int)i, MR_ON_KEYS, 14.0f + (float)i * 176.2f, top + 8.0f + 4.0f * step, 170, key_h, words[i][0], words[i][1], i == 0 && caps)) continue;
        if (i == 0) caps = !caps;
        if (i == 1) g_typed += ' ';
        if (i == 2) g_typed += (char)8;
        if (i == 3) g_typed += (char)12;
        if (i > 3) g_typing = 0;
    }
}

void draw_wheel_colors(float cx, float cy, float radius, float v) {
    /* White in the middle, full colors around the edge, and one more ring that
     * fades out so the edge is smooth. */
    enum { N = 96 };
    ImDrawList *dl = g_pen.dl;
    const ImVec2 uv = ImGui::GetFontTexUvWhitePixel(), mid = mr_pt(cx, cy);
    const float r = radius * g_pen.s;
    dl->PrimReserve(N * 9, N * 2 + 1);
    const unsigned int first = dl->_VtxCurrentIdx;
    dl->PrimWriteVtx(mid, uv, mr_hsv(0.0f, 0.0f, v));
    for (int i = 0; i < N; i++) {
        const float turn = (float)i / (float)N, dx = cosf(turn * 6.2831853f), dy = sinf(turn * 6.2831853f);
        const ImU32 col = mr_hsv(turn * 360.0f, 1.0f, v);
        dl->PrimWriteVtx(ImVec2(mid.x + dx * (r - 0.5f), mid.y + dy * (r - 0.5f)), uv, col);
        dl->PrimWriteVtx(ImVec2(mid.x + dx * (r + 0.5f), mid.y + dy * (r + 0.5f)), uv, mr_fade(col, 0.0f));
        const unsigned int in0 = first + 1 + (unsigned int)i * 2, in1 = first + 1 + (unsigned int)((i + 1) % N) * 2;
        const unsigned int corners[9] = {first, in0, in1, in0, in0 + 1, in1 + 1, in0, in1 + 1, in1};
        for (unsigned int n : corners) dl->PrimWriteIdx((ImDrawIdx)n);
    }
}

void draw_color_window() {
    static float tick_x, tick_y;
    Wheel &c = g_wheel;
    const float x = 260, y = 98, w = 560, h = 524, radius = 164, cx = 540, cy = 326;
    draw_panel(x, y, w, h, 20.0f);
    mr_text(MF_HEAD, x + w * 0.5f, y + 28, g_pal.words, c.name.c_str(), 0.5f, w - 40);

    const float dx = g_pen.x - cx, dy = g_pen.y - cy;
    const char *tip = "Click or drag to pick a color.";
    if (mr_touch(ID_WHEEL, MR_ON_POPUP, cx - radius, cy - radius, radius * 2, radius * 2, tip).press) {
        g_pen.held = ID_WHEEL;
        g_pen.press = 1.0f;
        tick_x = dx;
        tick_y = dy;
    }
    if (g_pen.held == ID_WHEEL) {
        g_pen.hot = ID_WHEEL;
        g_pen.tip = tip;
        const float turn = atan2f(dy, dx) * (0.5f / 3.14159265f);
        c.h = turn < 0.0f ? turn + 1.0f : turn;
        c.s = mr_c01(sqrtf(dx * dx + dy * dy) / radius);
        c.moved = true;
        if ((dx - tick_x) * (dx - tick_x) + (dy - tick_y) * (dy - tick_y) > 12.0f * 12.0f) {
            tick_x = dx;
            tick_y = dy;
            mr_slide_sound(c.s);
        }
    }
    const ImU32 picked = mr_hsv(c.h * 360.0f, c.s, c.v);
    draw_wheel_colors(cx, cy, radius, c.v);
    const float angle = c.h * 6.2831853f, reach = (radius - 3.0f) * c.s, big = g_pen.held == ID_WHEEL ? 1.15f : 1.0f;
    const ImVec2 at = mr_pt(cx + cosf(angle) * reach, cy + sinf(angle) * reach);
    g_pen.dl->AddCircleFilled(at, 14.5f * big * g_pen.s, mr_black(0.45f));
    g_pen.dl->AddCircleFilled(at, 12.5f * big * g_pen.s, IM_COL32_WHITE);
    g_pen.dl->AddCircleFilled(at, 9.0f * big * g_pen.s, picked);

    const float bx = x + 160, bw = w - 160 - 100, by = 518;
    const MrHit hit = mr_touch(ID_BRIGHT, MR_ON_POPUP, bx - 8, by - 12, bw + 16, 44, "Make the color lighter or darker.");
    MrAnim &a = look(ID_BRIGHT);
    if (hit.press) {
        g_pen.held = ID_BRIGHT;
        g_pen.press = 1.0f;
    }
    const bool held = g_pen.held == ID_BRIGHT;
    if (held) {
        g_pen.hot = ID_BRIGHT;
        const float v = floorf(track_place(bx, bw) * 20.0f + 0.5f) * 0.05f;
        if (fabsf(v - c.v) > 0.001f) mr_slide_sound(v);
        c.moved = c.moved || fabsf(v - c.v) > 0.001f;
        c.v = v;
    }
    mr_ease(a, held || hit.hover, held, false);
    mr_text(MF_TEXT, x + 28, by + 10, g_pal.words, "Brightness", 0.0f, 122);
    draw_track(a, bx, by, bw, c.v);
    mr_text(MF_TEXT, x + w - 28, by + 10, g_pal.head, Format("%.0f%%", (double)(c.v * 100.0f)).c_str(), 1.0f, 64);

    if (push(ID_START, MR_ON_POPUP, x + 24, 562, 250, 44, "Undo", "Go back to the color it was.")) {
        ImGui::ColorConvertRGBtoHSV(mr_c01(c.start[0]), mr_c01(c.start[1]), mr_c01(c.start[2]), c.h, c.s, c.v);
        c.moved = true;
    }
    if (push(ID_DONE, MR_ON_POPUP, x + 286, 562, 250, 44, "Done", "Close this window.")) c.id = 0;
}

/* ============================= 7. the window around it ============================== */

bool g_open, g_closed_by_x;
float g_shown;             /* how far it is open, 0 to 1 */
int g_fps;

void draw_stripes(float x, float mid) { /* the three stripes next to the name */
    const ImU32 cols[3] = {g_pal.bright, g_pal.accent, g_pal.deep};
    for (int i = 0; i < 3; i++) {
        const float left = x + (float)i * 9.0f;
        const ImVec2 p[4] = {mr_pt(left + 6.0f, mid - 10.0f), mr_pt(left + 11.5f, mid - 10.0f), mr_pt(left + 5.5f, mid + 10.0f), mr_pt(left, mid + 10.0f)};
        g_pen.dl->AddConvexPolyFilled(p, 4, cols[i]);
    }
}
void draw_gear(float x, float y, ImU32 col) {
    for (int i = 0; i < 8; i++) {
        const float turn = (float)i * 0.78539816f, dx = cosf(turn), dy = sinf(turn);
        mr_line(x + dx * 5.0f, y + dy * 5.0f, x + dx * 8.0f, y + dy * 8.0f, col, 2.8f);
    }
    g_pen.dl->AddCircle(mr_pt(x, y), 4.7f * g_pen.s, col, 24, 2.6f * g_pen.s);
}

constexpr float CLOSE_X = MR_W - PAD - 44, FIND_X = CLOSE_X - 54, TITLE_H = 62;

void draw_title() {
    const float mid = 37;
    draw_stripes(PAD + 2, mid);
    mr_text(MF_TITLE, PAD + 46, mid, g_pal.words, g_setup.name.c_str(), 0.0f, 640);
    if (push(ID_FIND, MR_ON_PAGE, FIND_X, mid - 18, 44, 36, "", "Find a row by its name.", g_searching)) {
        g_searching = !g_searching;
        g_typing = g_searching ? (unsigned int)ID_FIND_BOX : 0u;
        g_query.clear();
    }
    const ImU32 col = mr_mix(g_pal.words, g_pal.on_accent, look(ID_FIND).on);
    g_pen.dl->AddCircle(mr_pt(FIND_X + 20.5f, mid - 1.5f), 6.2f * g_pen.s, col, 24, 2.2f * g_pen.s);
    mr_line(FIND_X + 25.0f, mid + 3.0f, FIND_X + 30.0f, mid + 8.0f, col, 2.6f);
    if (push(ID_CLOSE, MR_ON_PAGE, CLOSE_X, mid - 18, 44, 36, "", "Close the menu.")) {
        SetOpen(false);
        g_closed_by_x = true;
    }
    mr_line(CLOSE_X + 16.5f, mid - 5.5f, CLOSE_X + 27.5f, mid + 5.5f, g_pal.words, 2.2f);
    mr_line(CLOSE_X + 16.5f, mid + 5.5f, CLOSE_X + 27.5f, mid - 5.5f, g_pal.words, 2.2f);
}

/* The tabs start at the left, and Settings is always at the right. Many tabs move closer together. */
struct Place { float x, w; };
Place tab_place(int t) {
    const int last = (int)g_pages.size() - 1;
    const float settings_w = mr_text_w(MF_TAB, "Settings") + 60.0f, room = MR_W - 2.0f * PAD - settings_w - 16.0f;
    if (t == last) return {MR_W - PAD - settings_w, settings_w};
    float all = -6.0f, x = PAD, w = 0.0f;
    for (int i = 0; i < last; i++) all += mr_text_w(MF_TAB, g_pages[(size_t)i].name) + 42.0f;
    const float k = all > room ? room / all : 1.0f;
    for (int i = 0; i <= t; i++) {
        x += w > 0.0f ? w + 6.0f * k : 0.0f;
        w = (mr_text_w(MF_TAB, g_pages[(size_t)i].name) + 36.0f) * k;
    }
    return {x, w};
}

void draw_tabs(int open) {
    static float ink_x, ink_w, ink;
    const float y = 72, h = 40, mid = y + h * 0.5f, line_y = 124;
    mr_fade_rect(PAD, line_y, (MR_W - 2.0f * PAD) * 0.5f, 1.0f, mr_white(0.05f), mr_white(0.13f), 0.0f, true);
    mr_fade_rect(MR_W * 0.5f, line_y, (MR_W - 2.0f * PAD) * 0.5f, 1.0f, mr_white(0.13f), mr_white(0.05f), 0.0f, true);

    /* The box behind the open tab slides over when you change tabs. */
    const Place to = tab_place(open < 0 ? 0 : open);
    if (ink <= 0.0f) ink_x = to.x, ink_w = to.w;
    if (open >= 0) {
        ink_x = mr_approach(ink_x, to.x, 20.0f);
        ink_w = mr_approach(ink_w, to.w, 20.0f);
    }
    ink = mr_approach(ink, open >= 0 ? 1.0f : 0.0f, 20.0f);
    mr_lit(ink_x, y, ink_w, h, ink, 12.0f);

    const int last = (int)g_pages.size() - 1;
    for (int t = 0; t <= last; t++) {
        const Place p = tab_place(t);
        const unsigned int id = ID_TAB + (unsigned int)(t < 800 ? t : 800);
        const MrHit hit = mr_touch(id, MR_ON_PAGE, p.x, y, p.w, h, "");
        MrAnim &a = look(id);
        mr_ease(a, hit.hover, t == open, hit.press);
        if (a.hover > 0.0f) mr_rect(p.x, y, p.w, h, mr_white(0.08f * a.hover * (1.0f - a.on)), 12.0f);
        const ImU32 col = mr_mix(mr_mix(g_pal.dim, g_pal.words, a.hover), g_pal.on_accent, a.on);
        if (t == last) draw_gear(p.x + 23.0f, mid, col);
        mr_text(MF_TAB, t == last ? p.x + 40.0f : p.x + p.w * 0.5f, mid, col, g_pages[(size_t)t].name, t == last ? 0.0f : 0.5f, p.w - (t == last ? 52.0f : 12.0f));
        if (hit.press) {
            g_pen.press = 1.04f;
            OpenTab(g_pages[(size_t)t].name);
        }
    }
}

/* The line at the bottom explains what the pointer is on. */
void draw_footer() {
    const float mid = 695;
    const char *tip = g_pen.tip && g_pen.tip[0] ? g_pen.tip : nullptr;
    if (tip || !g_pen.hot) mr_text(MF_SMALL, PAD + 4, mid, tip ? g_pal.words : g_pal.gray, tip ? tip : "Point at something to see what it does.", 0.0f, 880);
    mr_text(MF_SMALL, MR_W - PAD - 4, mid, g_pal.gray, Format("%d fps", g_fps).c_str(), 1.0f, 100);
}

void draw_note() {
    static float shown;
    g_note.left -= g_pen.dt;
    shown = mr_approach(shown, g_note.left > 0.0f ? 1.0f : 0.0f, 14.0f);
    if (shown <= 0.0f) return;
    const float w = fminf(mr_text_w(MF_TEXT, g_note.text.c_str()) + 56.0f, 900.0f), h = 48, x = (MR_W - w) * 0.5f, y = 606;
    const MrGroup g = mr_group();
    draw_panel(x, y, w, h, h * 0.5f);
    mr_edge(x, y, w, h, mr_fade(g_pal.bright, 0.90f), mr_fade(g_pal.accent, 0.60f), h * 0.5f, 1.5f);
    mr_text(MF_TEXT, x + w * 0.5f, y + h * 0.5f, g_pal.words, g_note.text.c_str(), 0.5f, w - 40.0f);
    mr_group_end(g, shown, 1.0f, ImVec2(0, 0), (1.0f - shown) * 16.0f * g_pen.s);
}

/* Which rows have the typed words in their name? Every tab gets its own card. */
bool has_words(const char *text, const std::string &what) {
    for (; *text; text++) {
        size_t n = 0;
        while (n < what.size() && text[n] && tolower((unsigned char)text[n]) == tolower((unsigned char)what[n])) n++;
        if (n == what.size()) return true;
    }
    return false;
}
void find_rows(std::vector<Box> &found) {
    found.clear();
    if (g_query.empty()) return;
    for (int page = 0; page < (int)g_pages.size(); page++) {
        Box b = {};
        b.name = g_pages[(size_t)page].name;
        for (const Box &from : g_boxes) {
            if (from.page != page) continue;
            for (int i : from.rows) {
                Row &r = g_rows[(size_t)i];
                if (r.kind == TEXT) continue;
                bool hit = has_words(r.name[0] ? r.name : from.name, g_query);
                for (const char *o : r.options) hit = hit || has_words(o, g_query);
                r.beside = false;
                if (hit) b.rows.push_back(i);
            }
        }
        if (!b.rows.empty()) found.push_back(std::move(b));
    }
}

/* The open page, or what was found. It scrolls when it is too long. */
struct Scroll { float now, to; };
std::unordered_map<unsigned int, Scroll> g_scrolls;

void draw_page(int page, float end, float wheel) {
    static std::vector<Box> found;
    static float grip;
    std::vector<Box *> boxes;
    float top = PAGE_TOP;
    if (g_searching) {
        const MrHit hit = mr_touch(ID_FIND_BOX, MR_ON_PAGE, PAD, top, MR_W - 2.0f * PAD, 46, "Type a part of the name.");
        if (hit.press) {
            g_typing = ID_FIND_BOX;
            g_pen.press = 1.0f;
        }
        draw_typed(ID_FIND_BOX, hit, PAD, top, MR_W - 2.0f * PAD, 46, g_query.c_str(), "Find a row");
        top += 46.0f + GAP;
        find_rows(found);
        for (Box &b : found) boxes.push_back(&b);
        if (!g_query.empty() && found.empty()) mr_text(MF_TEXT, MR_W * 0.5f, top + 40, g_pal.dim, "Nothing found.", 0.5f, 400);
    } else {
        for (Box &b : g_boxes)
            if (b.page == page) boxes.push_back(&b);
    }
    g_view_top = top;
    g_view_end = end;
    const float height = place_boxes(boxes), room = end - top, most = fmaxf(0.0f, height - room);

    Scroll &s = g_scrolls[g_searching ? (unsigned int)ID_FIND : g_pages[(size_t)page].id];
    const float bar_h = height > 0.0f ? fmaxf(40.0f, room * room / fmaxf(height, room)) : room;
    if (g_pen.held == ID_BAR && room > bar_h) s.now = s.to = (g_pen.y - grip - top) / (room - bar_h) * most;
    if (g_pen.held == ID_SCROLL) s.now = s.to = grip - g_pen.y;
    s.to -= wheel * 70.0f;
    for (const Box *b : boxes) /* the text box that is being typed in stays in sight */
        for (int i : b->rows) {
            const Row &r = g_rows[(size_t)i];
            if (g_typing == r.id) s.to = fminf(fmaxf(s.to, r.y + r.h - room), r.y);
        }
    s.to = s.to > 0.0f ? fminf(s.to, most) : 0.0f;
    s.now = fmaxf(0.0f, fminf(mr_approach(s.now, s.to, 20.0f), most));

    g_pen.dl->PushClipRect(mr_px(0, most > 0.0f ? top - 2.0f : 0.0f), mr_px(MR_W, most > 0.0f ? end + 2.0f : MR_H), true);
    for (const Box *b : boxes) draw_box(*b, top - floorf(s.now * g_pen.s + 0.5f) / g_pen.s);
    g_pen.dl->PopClipRect();
    if (most <= 0.0f) return;

    const float bar_x = MR_W - 15, bar_y = top + s.now / most * (room - bar_h);
    const MrHit hit = mr_touch(ID_BAR, MR_ON_PAGE, bar_x - 8, top, 22, room, "Drag to scroll.");
    MrAnim &a = look(ID_BAR);
    if (hit.press) {
        g_pen.held = ID_BAR;
        grip = g_pen.y >= bar_y && g_pen.y < bar_y + bar_h ? g_pen.y - bar_y : bar_h * 0.5f;
    } else if (g_pen.click && !g_pen.hot && !g_pen.held && g_pen.layer == MR_ON_PAGE && g_pen.y >= top && g_pen.y < end && g_pen.x >= 0.0f && g_pen.x < MR_W) {
        g_pen.held = ID_SCROLL; /* the empty parts of the page can be dragged */
        grip = g_pen.y + s.now;
    }
    mr_ease(a, hit.hover || g_pen.held == ID_BAR, false, false);
    mr_rect(bar_x, top, 6, room, mr_black(0.25f), 3.0f);
    mr_rect(bar_x, bar_y, 6, bar_h, mr_mix(mr_fade(g_pal.dim, 0.55f), g_pal.bright, a.hover), 3.0f);
}

/* What is under the pointer makes a soft sound when it changes, and so does letting go. */
void menu_sounds(bool let_go) {
    static unsigned int last;
    static bool pressed;
    static float wait;
    const float pan = mr_side(), pitch = 0.985f + mr_random() * 0.03f; /* no two are quite the same, like real keys */
    wait -= g_pen.dt;
    if (g_pen.press > 0.0f) {
        mr_sound(MS_PRESS, g_pen.press * pitch, 1.0f, pan);
        pressed = true;
        wait = 0.15f;
    } else if (let_go && pressed) {
        mr_sound(MS_RELEASE, pitch, 1.0f, pan);
        wait = 0.06f;
    } else if (g_pen.hot != last && g_pen.hot && !g_pen.held && wait <= 0.0f) {
        mr_sound(MS_HOVER, (1.05f - 0.10f * g_pen.y / MR_H) * pitch, wait > -0.10f ? 0.8f : 1.0f, pan); /* softer when many follow each other */
        wait = 0.035f;
    }
    if (let_go) pressed = false;
    last = g_pen.hot;
}

/* Is this row on the open page, and not locked? If not, its keyboard or color window goes away. */
bool can_use(unsigned int id, int page) {
    for (const Box &b : g_boxes)
        for (int i : b.rows)
            if (id && g_rows[(size_t)i].id == id) return !g_rows[(size_t)i].lock && (b.page == page || g_searching);
    return false;
}

/* Draws the whole menu. */
void draw_menu(float keys_y, float wheel, bool let_go) {
    static unsigned int open_before;
    static float page_t = 1.0f, wheel_t, dots_wait, grab;
    g_pen.press = 0.0f;
    g_pen.hot = 0;
    g_pen.tip = nullptr;
    if (!g_typing) g_typed.clear();
    if (g_searching && g_typing == ID_FIND_BOX) type_into(&g_query, 60);

    int page = 0;
    for (int i = 0; i < (int)g_pages.size(); i++)
        if (g_pages[(size_t)i].id == g_open_tab) page = i;
    if (g_typing != ID_FIND_BOX && !can_use(g_typing, page)) g_typing = 0;
    if (!can_use(g_wheel.id, page)) g_wheel.id = 0;

    /* The window, and the dots behind everything. They move in small steps while
     * nobody points at the menu, so it costs less to draw. */
    const MrGroup all = mr_group();
    const float solid = 1.0f - (float)g_see_through * 0.01f;
    mr_sheet(0, 0, MR_W, MR_H, mr_fade(g_pal.glass_top, solid), mr_fade(g_pal.glass_end, solid), 22.0f);
    const bool aimed = g_pen.x >= 0 && g_pen.x < MR_W && g_pen.y >= 0 && g_pen.y < MR_H;
    grab = mr_approach(grab, aimed ? 1.0f : 0.0f, 10.0f);
    dots_wait += g_pen.dt;
    if (aimed || g_shown < 1.0f || dots_wait >= 1.0f / 31.0f) {
        mr_dots_move(g_dot_want, MR_W, MR_H, dots_wait);
        dots_wait = 0.0f;
    }
    mr_dots_draw(g_pen.dl, g_pen.ox, g_pen.oy, g_pen.s, g_pen.x, g_pen.y, aimed ? grab : 0.0f);

    const MrGroup front = mr_group();
    draw_title();
    draw_tabs(g_searching ? -1 : page);

    /* A page fades in and settles down when it opens. */
    const unsigned int open_now = g_searching ? (unsigned int)ID_FIND : g_pages[(size_t)page].id;
    if (open_now != open_before) page_t = 0.0f;
    open_before = open_now;
    page_t = fminf(1.0f, page_t + g_pen.dt / 0.20f);
    const float in = mr_ease_out(page_t);
    const MrGroup rows = mr_group();
    draw_page(page, g_typing && keys_y < MR_H ? keys_y - 10.0f : PAGE_END, wheel);
    mr_group_end(rows, in, 1.0f, ImVec2(0, 0), floorf((1.0f - in) * 14.0f * g_pen.s));
    if (g_typing) draw_keyboard(keys_y);

    /* The color window grows out of the page, which steps back behind it. */
    wheel_t = mr_c01(wheel_t + (g_wheel.id ? g_pen.dt / 0.18f : -g_pen.dt / 0.12f));
    if (wheel_t > 0.0f) {
        const float k = mr_ease_out(wheel_t);
        mr_group_end(front, 1.0f - 0.62f * k);
        const MrGroup window = mr_group();
        draw_color_window();
        mr_group_end(window, k, 0.94f + 0.06f * k, mr_pt(MR_W * 0.5f, MR_H * 0.5f));
    }
    if (!g_typing || keys_y > MR_H) draw_footer();
    draw_note();
    mr_edge(0, 0, MR_W, MR_H, mr_white(0.32f), mr_white(0.11f), 22.0f);

    const float k = g_open ? mr_ease_out(g_shown) : g_shown * g_shown * (3.0f - 2.0f * g_shown);
    mr_group_end(all, k, 0.95f + 0.05f * k, mr_pt(MR_W * 0.5f, MR_H * 0.5f));
    if (g_open) menu_sounds(let_go);
}

} // namespace
