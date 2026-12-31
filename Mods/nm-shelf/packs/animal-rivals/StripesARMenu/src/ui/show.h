/*
 * show.h - the last part of stripes.cpp: turns the menu into a picture, and checks it.
 */
namespace {

/* ==================================== 8. showing it =================================== */

struct Host {
    ImGuiContext *context;
    int w, h;                      /* the size the letters were made for */
    unsigned char *atlas;          /* the letters */
    int atlas_w, atlas_h;
    uint64_t picture;              /* a fingerprint of what is in the picture now */
    bool started, shown, down;
    float click_wait, fps_wait, save_look, save_wait;
} g_host;
std::string g_save_before;
bool g_test_run;

/* Once, before anything else. */
void start() {
    if (g_host.started) return;
    g_host.started = true;
    MenuSetup(g_setup);
    if (g_test_run) g_setup.save_file.clear();
    settings_start();
    save_load();
    pass(); /* every row shows how it starts */
    g_loading = true;
    pass(); /* and then gets what was saved */
    if (g_test_run) mr_sound_init();
    else mr_audio_start();
}

/* Letters are made at the size they are drawn at, so they stay sharp. */
void set_size(int w, int h) {
    if (!g_host.context) g_host.context = ImGui::CreateContext();
    ImGui::SetCurrentContext(g_host.context);
    if (w == g_host.w && h == g_host.h) return;
    g_host.w = w;
    g_host.h = h;
    ImGuiIO &io = ImGui::GetIO();
    io.IniFilename = io.LogFilename = nullptr;
    io.DisplaySize = ImVec2((float)w, (float)h);
    ImGui::GetStyle().CircleTessellationMaxError = 0.10f; /* rounder corners */
    ImGui::GetStyle().AntiAliasedLinesUseTex = false;

    static const ImWchar letters[] = {0x20, 0xFF, 0x2013, 0x2026, 0x20AC, 0x20AC, 0x2122, 0x2122, 0};
    static const bool bold[MF_COUNT] = {false, true, false, true, true};
    const float scale = fminf((float)w / MR_W, (float)h / MR_H);
    ImFontConfig c;
    c.FontDataOwnedByAtlas = false;
    c.RasterizerMultiply = 1.25f; /* a little bolder, so thin letters stay readable on glass */
    io.Fonts->Clear();
    for (int i = 0; i < MF_COUNT; i++) {
        const unsigned int *data = bold[i] ? mr_font_bold : mr_font_regular;
        g_fonts[i] = io.Fonts->AddFontFromMemoryTTF((void *)(uintptr_t)data, (int)(bold[i] ? mr_font_bold_size : mr_font_regular_size), MR_FONT_PX[i] * scale, &c, letters);
    }
    io.Fonts->GetTexDataAsRGBA32(&g_host.atlas, &g_host.atlas_w, &g_host.atlas_h);
    io.Fonts->SetTexID((ImTextureID)1);
}

/* Saves a moment after the last change, and never while something is being dragged. */
void save_when_quiet(void) {
    const std::string now = save_text();
    g_host.save_wait = g_pen.held || now != g_save_before ? 0.0f : g_host.save_wait + 0.25f;
    g_save_before = now;
    if (g_host.save_wait >= 0.5f) save_start(now);
}
void save_now(void) {
    g_collecting = true;
    pass();
    g_collecting = false;
    save_wait();
    save_start(save_text());
}

void close_windows(void) {
    g_wheel.id = 0;
    g_typing = 0;
    g_searching = false;
}

/* Nothing is still lit or open when the menu comes back. */
void put_away(void) {
    for (auto &a : g_looks) a.second.hover = a.second.flash = a.second.down = 0.0f;
    if (g_looks.size() > 4000) g_looks.clear();
    g_pen.held = g_pen.hot = 0;
    g_note.left = 0.0f;
    save_now();
}

bool frame(void *pixels, const Pointer &p, float seconds, int picture) {
    const int w = g_host.w, h = g_host.h;
    const float dt = seconds > 0.0001f ? seconds : 0.0001f;
    g_pen.dt = dt < 0.1f ? dt : 0.1f; /* after a hiccup, things go on instead of jumping */
    MenuUpdate(dt);
    g_shown = mr_c01(g_shown + (g_open ? g_pen.dt / 0.20f : -g_pen.dt / 0.15f));
    if (g_shown <= 0.0f) {
        if (!g_host.shown) return false;
        g_host.shown = false;
        put_away();
        memset(pixels, 0, (size_t)w * (size_t)h * 4);
        return true;
    }

    /* The sheet is centered at the top. The keyboard goes under it if the picture is
     * tall enough (1080 x 990), and otherwise covers the bottom of the page. */
    g_pen.s = fminf((float)w / MR_W, (float)h / MR_H);
    g_pen.ox = floorf(((float)w - MR_W * g_pen.s) * 0.5f);
    g_pen.oy = 0.0f;
    const float below = MR_H + KEYS_GAP, keys_y = (float)h + 0.5f >= (below + KEYS_H) * g_pen.s ? below : MR_H - KEYS_H;

    if (!p.down) g_pen.held = 0;
    if (p.on && p.x > -1e6f && p.x < 1e6f && p.y > -1e6f && p.y < 1e6f) {
        g_pen.x = (p.x - g_pen.ox) / g_pen.s;
        g_pen.y = (p.y - g_pen.oy) / g_pen.s;
    } else if (!g_pen.held) { /* a slider that is held stays where it is */
        g_pen.x = g_pen.y = -10000.0f;
    }
    /* A trigger can bounce when it is pulled or let go, so two clicks have to be a little apart. */
    const bool let_go = !p.down && g_host.down;
    g_host.click_wait -= dt;
    g_pen.click = p.down && !g_host.down && g_host.click_wait <= 0.0f;
    if (g_pen.click) g_host.click_wait = 0.10f;
    if (let_go) g_host.click_wait = fmaxf(g_host.click_wait, 0.05f);
    g_pen.down = g_host.down = p.down;

    g_host.save_look -= dt;
    g_collecting = g_host.save_look <= 0.0f;
    pass();
    if (g_collecting) {
        g_host.save_look = 0.25f;
        save_when_quiet();
    }
    g_collecting = false;
    g_pen.layer = !g_open ? -1 : g_wheel.id ? MR_ON_POPUP : g_typing && g_pen.y >= keys_y && g_pen.y < keys_y + KEYS_H ? MR_ON_KEYS : MR_ON_PAGE;

    ImGui::GetIO().DeltaTime = dt;
    ImGui::NewFrame();
    if ((g_host.fps_wait -= dt) <= 0.0f) {
        g_host.fps_wait = 0.5f;
        g_fps = (int)(ImGui::GetIO().Framerate + 0.5f);
    }
    g_pen.dl = ImGui::GetBackgroundDrawList();
    draw_menu(keys_y, p.scroll, let_go);
    ImGui::Render();

    const uint64_t now = swr_hash(ImGui::GetDrawData());
    if (g_host.shown && now == g_host.picture) return false;
    g_host.shown = true;
    g_host.picture = now;
    swr_rasterize(ImGui::GetDrawData(), (uint8_t *)pixels, w, h, g_host.atlas, g_host.atlas_w, g_host.atlas_h, picture);
    return true;
}

/* A row in words, for Check and Use. */
std::string row_line(const Row &r) {
    std::string options;
    for (size_t o = 0; o < r.options.size(); o++) options += std::string(o ? ", " : "") + ((int)o == r.pick ? "[" : "") + r.options[o] + ((int)o == r.pick ? "]" : "");
    switch (r.kind) {
    case TOGGLE: return std::string(r.on ? "[x] " : "[ ] ") + r.name;
    case SLIDER: return Format("%s: %s  (%g to %g)", r.name, r.value, r.min, r.max);
    case CHOICE: return std::string(r.name) + (r.name[0] ? ": " : "") + options;
    case BUTTON: return std::string("< ") + r.name + " >";
    case COLOR: return Format("%s: #%02X%02X%02X", r.name, r.color & 0xFFu, r.color >> 8 & 0xFFu, r.color >> 16 & 0xFFu);
    case TEXTBOX: return std::string(r.name) + ": \"" + r.value + "\"";
    case INFO: return std::string(r.name) + ": " + r.value;
    case TEXT: return std::string("\"") + r.value + "\"";
    }
    return "";
}

/* Does the pointer's part for Use. Returns what is wrong, or "". */
std::string use_row(const Row &r, const std::string &value) {
    float rgb[3];
    char *end;
    const double v = strtod(value.c_str(), &end);
    switch (r.kind) {
    case BUTTON: g_clicked = r.id; break;
    case TOGGLE:
        if (value.empty() || mr_same_word(value.c_str(), "on") != r.on) g_clicked = r.id;
        break;
    case CHOICE:
        g_part = -1;
        for (int i = 0; i < (int)r.options.size(); i++)
            if (mr_same_word(value.c_str(), r.options[(size_t)i])) g_part = i;
        if (g_part < 0) return "needs one of its options, like \"Size = Large\".";
        g_clicked = r.id;
        break;
    case SLIDER:
        if (end == value.c_str()) return "needs a number, like \"Speed = 12\".";
        if (!(v >= r.min && v <= r.max)) return Format("goes from %g to %g.", r.min, r.max);
        g_sliding = r.id;
        g_slid_to = (float)((v - r.min) / (r.max - r.min));
        break;
    case TEXTBOX:
        g_typing = r.id;
        g_typed = "\f" + value + "\r"; /* clear it, type, Enter */
        break;
    case COLOR:
        if (!mr_read_color(value.c_str(), rgb)) return "needs a color, like \"Color = #2C78F2\".";
        g_wheel = Wheel();
        g_wheel.id = r.id;
        g_wheel.moved = true;
        ImGui::ColorConvertRGBtoHSV(rgb[0], rgb[1], rgb[2], g_wheel.h, g_wheel.s, g_wheel.v);
        break;
    default: return "is only there to read.";
    }
    return "";
}

} // namespace

namespace stripes {

bool Frame(void *pixels, int width, int height, const Pointer &pointer, float seconds, int picture) {
    if (!pixels || width <= 0 || height <= 0) return false;
    ImGuiContext *const theirs = ImGui::GetCurrentContext(); /* your program can use Dear ImGui for something else */
    start();
    set_size(width, height);
    const bool fresh = frame(pixels, pointer, seconds, picture);
    ImGui::SetCurrentContext(theirs);
    return fresh;
}

void SetOpen(bool open) {
    start();
    if (open == g_open) return;
    g_open = open;
    mr_sound(open ? MS_OPEN : MS_CLOSE);
    g_closed_by_x = false;
    if (!open) close_windows();
}
bool IsOpen() { return g_open; }
bool IsVisible() { return g_open || g_shown > 0.0f; }
bool ClosedByX() {
    if (!g_closed_by_x || IsVisible()) return false;
    g_closed_by_x = false;
    return true;
}
bool OnTitleBar(float x, float y) {
    const float s = g_pen.s > 0.0f ? g_pen.s : 1.0f;
    x = (x - g_pen.ox) / s;
    y /= s;
    return x >= 0 && x < FIND_X - 10 && y >= 0 && y < TITLE_H && !g_wheel.id;
}
float MenuSize() { return (float)g_size * 0.01f; }

/* The color of the current theme, or of the custom color: red, green, blue from 0 to 1.
 * The menu never draws a theme darker than value 0.30 (see mr_theme_set), so the
 * color given here gets the same lift and matches what the menu shows. */
void ThemeColor(float *rgb) {
    float now[3] = {0.1725f, 0.4706f, 0.9490f}; /* Blue, if the theme text cannot be read */
    if (g_theme >= 0) mr_read_color(MR_THEMES[g_theme].color, now);
    else memcpy(now, g_own_color, sizeof(now));
    float h, s, v;
    ImGui::ColorConvertRGBtoHSV(mr_c01(now[0]), mr_c01(now[1]), mr_c01(now[2]), h, s, v);
    v = v > 0.30f ? v : 0.30f;
    ImGui::ColorConvertHSVtoRGB(h, s, v, rgb[0], rgb[1], rgb[2]);
}

void TypeLetter(unsigned int c) {
    if (!g_typing) return;
    if (c == 8 || c == 13) g_typed += (char)c;
    else if (c == 27) g_typed += (char)13;
    else if (c >= 32 && c < 127) g_typed += (char)c;
    else if (c >= 160 && c < 0x800) g_typed += (char)(0xC0 | c >> 6), g_typed += (char)(0x80 | (c & 63));
    else if (c >= 0x2000 && c < 0xD800) g_typed += (char)(0xE0 | c >> 12), g_typed += (char)(0x80 | (c >> 6 & 63)), g_typed += (char)(0x80 | (c & 63));
}

void MixSound(float *out, int frames) { mr_sound_mix(out, frames); }

void Shutdown() {
    if (!g_host.started) return;
    save_now();
    save_wait();
    mr_audio_stop();
    ImGuiContext *const theirs = ImGui::GetCurrentContext();
    if (g_host.context) ImGui::DestroyContext(g_host.context);
    if (theirs != g_host.context) ImGui::SetCurrentContext(theirs);
    g_host = Host();
    g_open = false;
    g_shown = 0.0f;
    close_windows();
    g_loading = false;
    for (auto &m : g_memory) m.second.loaded = false; /* if it starts again, it gets everything from the file again */
}

void TestRun() { g_test_run = true; }

std::vector<std::string> TabNames() {
    start();
    std::vector<std::string> names;
    for (const Page &p : g_pages) names.push_back(p.name);
    return names;
}

std::string Use(Words row) {
    ImGuiContext *const theirs = ImGui::GetCurrentContext();
    start();
    set_size((int)MR_W, (int)MR_H);
    const auto trim = [](const std::string &s) {
        const size_t first = s.find_first_not_of(' ');
        return first == std::string::npos ? "" : s.substr(first, s.find_last_not_of(' ') - first + 1);
    };
    const std::string what = trim(row.text);
    const size_t equals = what.find('=');
    const std::string name = trim(what.substr(0, equals)), value = equals == std::string::npos ? "" : trim(what.substr(equals + 1));

    /* "Fly speed", or with its card or tab in front if there are two: "Movement/Fly speed" */
    const Row *found = nullptr;
    unsigned int tab = 0;
    for (const Box &b : g_boxes)
        for (int i : b.rows) {
            const Row &r = g_rows[(size_t)i];
            const std::string own = r.name[0] ? r.name : b.name, page = g_pages[(size_t)b.page].name;
            for (const std::string &path : {own, b.name + ("/" + own), page + "/" + own, page + "/" + b.name + "/" + own})
                if (!found && r.kind != TEXT && mr_same_word(name.c_str(), path.c_str())) found = &r, tab = g_pages[(size_t)b.page].id;
        }
    std::string out = !found ? "is not on the menu." : found->lock ? std::string("is locked: ") + found->lock : use_row(*found, value);
    if (!out.empty()) out = "PROBLEM  " + name + " " + out;
    else {
        const unsigned int id = found->id;
        g_open_tab = tab;
        g_searching = false;
        g_note.left = 0.0f;
        for (int i = 0; i < 30; i++) { /* half a second, so your code can do its part */
            MenuUpdate(1.0f / 60.0f);
            pass();
            g_wheel.id = 0;
        }
        out = what + "  ->  ";
        for (const Row &r : g_rows)
            if (r.id == id) out += r.kind == BUTTON ? "clicked" : row_line(r);
        if (g_note.left > 0.0f) out += "  It says \"" + g_note.text + "\"";
        g_note.left = 0.0f;
    }
    ImGui::SetCurrentContext(theirs);
    return out;
}

/* Writes the menu down as text, with everything that looks wrong at the end. */
int Check(bool all) {
    ImGuiContext *const theirs = ImGui::GetCurrentContext();
    start();
    set_size((int)MR_W, (int)MR_H);
    std::vector<std::string> wrong;
    const auto problem = [&](const Box *b, const Row *r, const std::string &what) {
        std::string at = b ? std::string(g_pages[(size_t)b->page].name) + " > " + (b->name[0] ? b->name : "(card without a name)") : "";
        if (r) at += std::string(" > ") + (r->name[0] ? r->name : "(row without a name)");
        wrong.push_back(at.empty() ? what : at + ": " + what);
    };
    const auto unknown_letters = [](const char *text) {
        while (*text) {
            unsigned int c;
            text += ImTextCharFromUtf8(&c, text, nullptr);
            if (c >= 32 && !g_fonts[MF_TEXT]->FindGlyphNoFallback((ImWchar)c)) return true;
        }
        return false;
    };
    const int tabs = (int)g_pages.size(), rows = (int)g_rows.size();
    if (all) printf("%s: %d tabs, %d cards, %d rows\n", g_setup.name.c_str(), tabs, (int)g_boxes.size(), rows);
    if (tabs > 9) problem(nullptr, nullptr, std::to_string(tabs) + " tabs is a lot, so their names get small. Up to 8 and Settings looks best.");
    if (mr_theme_find(g_setup.theme.c_str()) < 0 && !mr_read_color(g_setup.theme.c_str(), g_wheel.start))
        problem(nullptr, nullptr, "menu.theme \"" + g_setup.theme + "\" is not a theme and not a color like \"#2C78F2\".");

    for (int page = 0; page < tabs; page++) {
        std::vector<Box *> boxes;
        for (Box &b : g_boxes)
            if (b.page == page) boxes.push_back(&b);
        const float height = place_boxes(boxes);
        if (all) printf("\n%s%s%s\n", g_pages[(size_t)page].name, page == tabs - 1 ? " (built in)" : "", height > PAGE_END - PAGE_TOP ? " (scrolls)" : "");
        if (boxes.empty()) problem(nullptr, nullptr, std::string("the tab ") + g_pages[(size_t)page].name + " is empty.");
        if (unknown_letters(g_pages[(size_t)page].name)) problem(nullptr, nullptr, std::string("the tab ") + g_pages[(size_t)page].name + " has letters the font does not have.");
        for (const Box *b : boxes) {
            if (all) printf("  %s\n", b->name[0] ? b->name : "(card without a name)");
            if (b->rows.empty()) problem(b, nullptr, "the card is empty.");
            for (int i : b->rows) {
                const Row &r = g_rows[(size_t)i];
                const std::string line = row_line(r);
                float room = r.w;
                if (r.kind == TOGGLE) room -= 66;
                if (r.kind == SLIDER) room -= mr_text_w(MF_TEXT, r.value) + 14;
                if (r.kind == BUTTON) room -= 14;
                if (r.kind == COLOR) room -= 90;
                if (r.kind == TEXTBOX) room *= 0.45f;
                if (r.kind == INFO) room -= fminf(mr_text_w(MF_TEXT, r.value), r.w * 0.6f) + 14;
                if (all) printf("    %-46s  %s%s%s\n", line.c_str(), r.tip, r.lock ? "  Locked: " : "", r.lock ? r.lock : "");

                if (mr_text_w(MF_TEXT, r.name) > room * 1.15f) problem(b, &r, "the name is too long, so it gets small.");
                if (mr_text_w(MF_SMALL, r.tip) > 880 * 1.1f) problem(b, &r, "the tip is too long for one line.");
                if (r.kind == SLIDER && !(r.max > r.min)) problem(b, &r, "max has to be more than min.");
                if (r.kind == SLIDER && r.max > r.min && r.place <= 0.0f && strtod(r.value, nullptr) < r.min - 0.01) problem(b, &r, "the value is less than min.");
                if (r.kind == SLIDER && r.max > r.min && r.place >= 1.0f && strtod(r.value, nullptr) > r.max + 0.01) problem(b, &r, "the value is more than max.");
                if (r.kind == CHOICE && r.options.empty()) problem(b, &r, "there is nothing to choose from.");
                if (r.kind == CHOICE && !r.options.empty() && page < tabs - 1 && (r.pick < 0 || r.pick >= (int)r.options.size())) problem(b, &r, "nothing is chosen. The first option is 0.");
                if (r.copy > 1 && r.kind != BUTTON && r.kind != INFO && r.kind != TEXT) problem(b, &r, "the card has another row with this name. Put ##2 behind one of them, or rename it.");
                if (unknown_letters((line + r.tip).c_str())) problem(b, &r, "it has letters the font does not have. They show as a question mark.");
            }
        }
    }
    if (all) printf("\n");
    for (const std::string &s : wrong) printf("PROBLEM  %s\n", s.c_str());
    if (all) printf(wrong.empty() ? "Everything looks good.\n" : "%d to look at.\n", (int)wrong.size());
    fflush(stdout);
    ImGui::SetCurrentContext(theirs);
    return (int)wrong.size();
}

} // namespace stripes
