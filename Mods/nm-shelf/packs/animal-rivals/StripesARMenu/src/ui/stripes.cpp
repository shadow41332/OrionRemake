/*
 * stripes.cpp - the menu itself. Your own menu is in menu.cpp, not here.
 *
 * Every frame it asks menu.cpp for the rows, gives each one a place, draws them and
 * looks at what the pointer does. A row that was clicked hears about it the next time
 * menu.cpp names it, 1/60 of a second later.
 *
 *   here       1. what the menu is made of    2. remembering values    3. the functions of stripes.h
 *   look.h     4. giving everything a place   5. drawing the rows      6. keyboard and color window
 *              7. the window around it
 *   show.h     8. showing it
 */
#include "stripes.h"

#include <stdarg.h>
#include <stdint.h>
#include <stdio.h>
#include <atomic>
#include <deque>
#include <map>
#include <thread>
#include <unordered_map>

#include "audio.h"
#include "dots.h"
#include "draw.h"
#include "font_data.h"
#include "imgui/imgui_internal.h"
#include "swrender.h"

using namespace stripes;

namespace {

/* ========================== 1. what the menu is made of ========================== */

enum Kind { TOGGLE, SLIDER, CHOICE, BUTTON, COLOR, TEXTBOX, INFO, TEXT };

struct Row {
    Kind kind;
    unsigned int id;
    int copy;                             /* 2 for the second row with the same name on the same card */
    const char *name, *tip, *lock;        /* lock says why it cannot be used, or is nullptr */
    const char *value;                    /* the words on the right, or what is typed */
    std::vector<const char *> options;
    int pick;
    float place;                          /* of a slider's handle, 0 to 1 */
    double min, max;
    bool on, beside;                      /* beside: on the same line as the row before */
    ImU32 color;
    float x, y, w, h;                     /* on the page */
};
struct Box { /* a card */
    const char *name;
    int page;
    bool wide;
    unsigned int id;
    std::vector<int> rows;
    float x, y, w, h;
};
struct Page { const char *name; unsigned int id; };

std::vector<Page> g_pages;
std::vector<Box> g_boxes;
std::vector<Row> g_rows;
std::deque<std::string> g_words; /* words are copied, so what you pass does not have to stay around */

int g_page = -1;                 /* where the next card goes */
bool g_beside;                   /* SameLine was called */
const char *g_lock;              /* LockIf was called */
bool g_by_hand;                  /* the last change was made by the person, not by loading or a reset */

unsigned int g_open_tab;         /* the id of the page that is shown */
bool g_searching;
std::string g_query;             /* what is typed in the search box */
Setup g_setup;

/* What the pointer did, for the next time the row is asked for. */
unsigned int g_clicked, g_sliding;
int g_part;                      /* which option of a choice */
float g_slid_to;
unsigned int g_typing;           /* the text box that is being typed in, or 0 */
std::string g_typed;             /* new letters for it. 8 deletes one, 12 deletes all, and 13 is Enter */

/* Ids of the parts that are not rows. Rows have the highest bit set. */
enum : unsigned int { ID_CLOSE = 1, ID_FIND, ID_FIND_BOX, ID_SCROLL, ID_BAR, ID_WHEEL, ID_BRIGHT, ID_START, ID_DONE, ID_TAB = 100, ID_KEY = 1000 };

unsigned int hash(unsigned int h, const char *text) {
    for (; *text; text++) h = (h ^ (unsigned char)*text) * 16777619u;
    return (h ^ 0xFFu) * 16777619u;
}
const char *keep_words(const char *text) {
    g_words.emplace_back(text);
    return g_words.back().c_str();
}
/* As in Dear ImGui, everything from ## on is part of the name but is not shown. */
const char *shown_name(const char *name) {
    g_words.emplace_back(name);
    std::string &s = g_words.back();
    const size_t end = s.find("##");
    if (end != std::string::npos) s.resize(end);
    return s.c_str();
}

std::unordered_map<unsigned int, MrAnim> g_looks;
MrAnim &look(unsigned int id) { return g_looks[id]; }

/* ============================= 2. remembering values ============================= */

struct Memory {
    unsigned int pass = 0;  /* the last pass it was named in */
    bool known = false, loaded = false;
    Kind kind = TEXT;       /* a row with the same name but of another kind is a new row */
    std::string start;      /* its value at the start, for ResetAll */
};
std::unordered_map<unsigned int, Memory> g_memory;
unsigned int g_pass;
bool g_loading, g_collecting, g_resetting, g_reset_next;

/* What the person changed: "Tab/Card/Row", its value, and what menu.cpp started it with.
 * When you change that start in menu.cpp, yours counts again and the old change is forgotten. */
struct Change { std::string value, start; };
std::map<std::string, Change> g_saved;
std::string g_written;                      /* what is in the file */
std::atomic<bool> g_save_busy;              /* the file is being written right now */

std::string row_path(const char *name, int copy) {
    std::string s = std::string(g_pages[(size_t)g_boxes.back().page].name) + "/" + g_boxes.back().name + "/";
    for (const char *c = name; *c; c++)
        if (!(c[0] == '#' && (c[1] == '#' || (c != name && c[-1] == '#')))) s += *c;
    if (copy > 1) s += " " + std::to_string(copy);
    for (char &c : s)
        if (c == '=') c = ' ';
    return s;
}

/* Loads, resets and saves the value of the row that was just added. write puts it in
 * words, and read gets it back from them. Returns true if the value changed. */
template <class Write, class Read> bool remember(const char *name, bool saved, Write write, Read read) {
    const Row &r = g_rows.back();
    Memory &m = g_memory[r.id];
    if (!m.known || m.kind != r.kind) {
        m.known = true;
        m.loaded = false;
        m.kind = r.kind;
        m.start = write();
    }
    std::string wanted;
    bool given = false;
    if (g_loading && !m.loaded) {
        m.loaded = true;
        const auto found = saved ? g_saved.find(row_path(name, r.copy)) : g_saved.end();
        if ((given = found != g_saved.end() && found->second.start == m.start)) wanted = found->second.value;
    }
    if (g_resetting) given = true, wanted = m.start;
    bool changed = false;
    if (given) {
        const std::string before = write();
        if (wanted != before) read(wanted.c_str());
        changed = write() != before;
        if (changed) g_by_hand = false;
    }
    if (g_collecting && saved) {
        const std::string now = write();
        if (now != m.start) g_saved[row_path(name, r.copy)] = {now, m.start};
        else g_saved.erase(row_path(name, r.copy));
    }
    return changed;
}

void save_put(std::string path, std::string text) {
    if (FILE *f = fopen(path.c_str(), "wb")) {
        fwrite(text.data(), 1, text.size(), f);
        fclose(f);
    }
    g_save_busy.store(false);
}
std::string save_text() {
    std::string s = "# What was changed in the menu. Delete this file to start over.\n";
    for (const auto &c : g_saved) {
        std::string line = c.first + " = " + c.second.value + " (was " + c.second.start + ")";
        for (char &letter : line)
            if (letter == '\n' || letter == '\r') letter = ' ';
        s += line + "\n";
    }
    return s;
}
/* Writing a file can take a while, so it happens on the side and the menu never stutters. */
void save_start(const std::string &text) {
    if (g_setup.save_file.empty() || text == g_written || g_save_busy.exchange(true)) return;
    g_written = text;
    std::thread(save_put, g_setup.save_file, text).detach();
}
void save_wait() {
    while (g_save_busy.load()) std::this_thread::yield();
}
/* Lines that make no sense are skipped, so an old or damaged file does no harm. */
void save_load() {
    FILE *f = g_setup.save_file.empty() ? nullptr : fopen(g_setup.save_file.c_str(), "rb");
    if (!f) return;
    std::string text;
    char part[4096];
    for (size_t n; text.size() < (1u << 20) && (n = fread(part, 1, sizeof(part), f)) > 0;) text.append(part, n);
    fclose(f);
    g_written = text;
    for (size_t at = 0; at < text.size();) {
        size_t end = text.find_first_of("\r\n", at);
        if (end == std::string::npos) end = text.size();
        const std::string line = text.substr(at, end - at);
        const size_t middle = line.find(" = "), was = line.rfind(" (was ");
        if (middle != std::string::npos && was != std::string::npos && was >= middle + 2 && line.back() == ')')
            g_saved[line.substr(0, middle)] = {line.substr(middle + 3, was > middle + 3 ? was - middle - 3 : 0), line.substr(was + 6, line.size() - was - 7)};
        at = end + 1;
    }
}

/* ============================ 3. the functions of stripes.h ============================ */

Row &add(Kind kind, const char *name, const char *tip) {
    if (g_page < 0) Tab("Main");
    if (g_boxes.empty() || g_boxes.back().page != g_page) Card("");
    Box &box = g_boxes.back();
    unsigned int id = hash(box.id, name) | 0x80000000u;
    int copy = 1;
    for (; g_memory[id].pass == g_pass; copy++) id = (id * 16777619u + 1u) | 0x80000000u; /* the same name again */
    g_memory[id].pass = g_pass;

    Row r = {};
    r.kind = kind;
    r.id = id;
    r.copy = copy;
    r.name = shown_name(name);
    r.tip = keep_words(tip);
    r.lock = g_lock;
    r.value = "";
    r.pick = -1;
    r.beside = g_beside && !box.rows.empty();
    g_beside = false;
    if (r.lock && g_clicked == id) g_clicked = 0;
    if (r.lock && g_sliding == id) g_sliding = 0;
    box.rows.push_back((int)g_rows.size());
    g_rows.push_back(std::move(r));
    return g_rows.back();
}

std::string number(double v, int decimals) {
    char out[400];
    snprintf(out, sizeof(out), "%.*f", decimals, v);
    return strcmp(out, "-0") == 0 ? "0" : out;
}
/* unit is "%" or "m/s", and "%.1f m/s" works too. */
std::string with_unit(double v, int decimals, const char *unit) {
    std::string out;
    bool placed = false;
    for (const char *c = unit; *c; c++) {
        if (c[0] == '%' && c[1] == '%') {
            out += *c++;
            continue;
        }
        const char *end = c + 1 + (*c == '%' ? strspn(c + 1, "-+0123456789.l") : 0);
        if (*c == '%' && !placed && *end && strchr("difgF", *end)) {
            const std::string how(c, end);
            const size_t dot = how.find('.');
            if (dot != std::string::npos) decimals = how[dot + 1] >= '0' && how[dot + 1] <= '6' ? how[dot + 1] - '0' : 0;
            out += number(v, decimals);
            placed = true;
            c = end;
            continue;
        }
        out += *c;
    }
    if (placed) return out;
    return number(v, decimals) + (isalpha((unsigned char)unit[0]) && unit[1] ? " " : "") + out; /* 20 m/s, but 50% and 2x */
}

/* About 100 steps, in round numbers. */
double fitting_step(double min, double max) {
    const double raw = (max - min) / 100.0, ten = pow(10.0, floor(log10(raw > 0.0 ? raw : 1.0))), m = raw / ten;
    const double step = ten * (m < 1.5 ? 1.0 : m < 3.2 ? 2.0 : m < 7.0 ? 5.0 : 10.0);
    return step < 1.0 && max - min >= 20.0 && min == floor(min) && max == floor(max) ? 1.0 : step;
}
int decimals_of(double step) {
    int n = 0;
    for (; n < 6 && fabs(step - floor(step + 0.5)) > 1e-4 * step; n++) step *= 10.0;
    return n;
}

template <class T> bool slider(const char *name, T *value, double min, double max, const char *unit, const char *tip, double step) {
    if (!*tip && strlen(unit) > 8 && !strchr(unit, '%')) tip = unit, unit = ""; /* that was the tip */
    Row &r = add(SLIDER, name, tip);
    const bool whole = (T)0.5 == (T)0;
    if (!(step > 0.0)) step = fitting_step(min, max);
    const int decimals = whole ? 0 : decimals_of(step);
    bool changed = remember(name, true, [&] { char s[64]; snprintf(s, sizeof(s), "%.7g", (double)*value); return std::string(s); },
                            [&](const char *s) {
                                char *end;
                                const double v = strtod(s, &end);
                                if (end != s && v >= min && v <= max) *value = (T)v;
                            });
    if (g_sliding == r.id && max > min) {
        double v = min + (double)g_slid_to * (max - min);
        v = floor(v / step + 0.5) * step;
        const T now = (T)(v > min ? (v < max ? v : max) : min);
        if (now != *value) {
            *value = now;
            changed = g_by_hand = true;
            mr_slide_sound(g_slid_to);
        }
    }
    r.place = max > min ? mr_c01((float)(((double)*value - min) / (max - min))) : 0.0f;
    r.min = min;
    r.max = max;
    r.value = keep_words(with_unit((double)*value, decimals, unit).c_str());
    return changed;
}

bool choice(const char *name, int *pick, const char *const *options, int count, const char *tip) {
    Row &r = add(CHOICE, name, tip);
    for (int i = 0; i < count; i++) r.options.push_back(keep_words(options[i]));
    bool changed = remember(name, true, [&] { return std::string(*pick >= 0 && *pick < count ? options[*pick] : ""); },
                            [&](const char *s) {
                                if (!*s) *pick = -1;
                                for (int i = 0; i < count; i++)
                                    if (strcmp(options[i], s) == 0) *pick = i;
                            });
    if (g_clicked == r.id && g_part < count && g_part != *pick) {
        *pick = g_part;
        changed = g_by_hand = true;
    }
    r.pick = *pick;
    return changed;
}

/* Puts the new letters in the text that is being typed. */
void type_into(std::string *text, size_t most) {
    for (char c : g_typed) {
        if (c == 13) {
            g_typing = 0;
            break;
        } else if (c == 8) {
            while (!text->empty() && ((unsigned char)text->back() & 0xC0u) == 0x80u) text->pop_back(); /* letters like é are two bytes */
            if (!text->empty()) text->pop_back();
        } else if (c == 12) {
            text->clear();
        } else if (text->size() < most) {
            *text += c;
        }
    }
    g_typed.clear();
}

bool text_box(const char *name, std::string *text, size_t most, const char *tip) {
    Row &r = add(TEXTBOX, name, tip);
    bool changed = remember(name, true, [&] { return *text; }, [&](const char *s) { *text = std::string(s).substr(0, most); });
    if (g_clicked == r.id) g_typing = r.id;
    if (g_typing == r.id && !g_typed.empty()) {
        const std::string before = *text;
        type_into(text, most);
        if (*text != before) changed = g_by_hand = true;
    }
    r.value = keep_words(text->c_str());
    return changed;
}

/* The color window. It keeps hue, saturation and brightness, so the hue is not lost in the middle of the wheel. */
struct Wheel {
    unsigned int id;                /* the row it belongs to, or 0 */
    std::string name;
    float h, s, v, start[3];
    bool moved;
} g_wheel;

bool color(const char *name, float *rgb, const char *tip) {
    Row &r = add(COLOR, name, tip);
    bool changed = remember(name, true,
                            [&] { char s[16]; const ImU32 c = mr_rgb(rgb); snprintf(s, sizeof(s), "#%02X%02X%02X", c & 0xFFu, c >> 8 & 0xFFu, c >> 16 & 0xFFu); return std::string(s); },
                            [&](const char *s) { mr_read_color(s, rgb); });
    if (g_clicked == r.id) {
        g_wheel = Wheel();
        g_wheel.id = r.id;
        g_wheel.name = r.name;
        ImGui::ColorConvertRGBtoHSV(mr_c01(rgb[0]), mr_c01(rgb[1]), mr_c01(rgb[2]), g_wheel.h, g_wheel.s, g_wheel.v);
        for (int i = 0; i < 3; i++) g_wheel.start[i] = rgb[i];
    }
    if (g_wheel.id == r.id && g_wheel.moved) {
        g_wheel.moved = false;
        ImGui::ColorConvertHSVtoRGB(g_wheel.h, g_wheel.s, g_wheel.v, rgb[0], rgb[1], rgb[2]);
        changed = g_by_hand = true;
    }
    r.color = mr_rgb(rgb);
    return changed;
}

struct Note { std::string text; float left; } g_note;

/* --------------------------------- Settings --------------------------------- */
int g_theme;             /* one of MR_THEMES, or -1 for a color of your own */
float g_own_color[3];
int g_see_through, g_dot_want, g_size = 100, g_sound_pick, g_volume;
const char *const SOUNDS[] = {"Creamy", "Thock", "Bubble", "Off"};
unsigned int g_sound_row; /* choosing a sound plays that sound, not the old one */

void settings_start() {
    g_theme = mr_theme_find(g_setup.theme.c_str());
    if (!mr_read_color(g_theme >= 0 ? MR_THEMES[g_theme].color : g_setup.theme.c_str(), g_own_color)) {
        g_theme = 0; /* a name it does not know */
        mr_read_color(MR_THEMES[0].color, g_own_color);
    }
    g_see_through = g_setup.see_through;
    g_dot_want = g_setup.dots;
    g_volume = g_setup.volume;
    for (int i = 0; i < 4; i++)
        if (mr_same_word(g_setup.sound.c_str(), SOUNDS[i])) g_sound_pick = i;
}

void settings_rows() {
    Tab("Settings");
    Card("Theme");
    const char *names[MR_THEME_COUNT];
    for (int i = 0; i < MR_THEME_COUNT; i++) names[i] = MR_THEMES[i].name;
    choice("##Theme", &g_theme, names, MR_THEME_COUNT, "The color of the whole menu.");
    float now[3] = {g_own_color[0], g_own_color[1], g_own_color[2]};
    if (g_theme >= 0) mr_read_color(MR_THEMES[g_theme].color, now);
    if (Color("Custom color", now, "Make your own theme. The whole menu takes this color.")) {
        if (g_by_hand) g_theme = -1;
        if (g_theme < 0) memcpy(g_own_color, now, sizeof(now));
    }
    mr_theme_set(now);
    Slider("See-through", &g_see_through, 0, 80, "%", "How much you see of what is behind the menu.", 5);

    Card("Sound");
    const bool picked = choice("##Sound", &g_sound_pick, SOUNDS, 4, "The sound of buttons, switches and sliders.") && g_by_hand;
    g_sound_row = g_rows.back().id;
    Slider("Volume", &g_volume, 0, 100, "%", "How loud the menu's sounds are.", 5);
    g_sound.kit = g_sound_pick < MR_KITS ? g_sound_pick : -1;
    g_sound.volume = (float)(g_volume * g_volume) * 0.0001f; /* so every step sounds about as large */
    if (picked) mr_sound(MS_PRESS, 1.0f, 1.0f, mr_side());

    Card("Window");
    Slider("Moving dots", &g_dot_want, 0, MR_DOTS_MOST, "", "How many dots drift behind the menu. 0 turns them off.", 4);
    Slider("Menu size", &g_size, 60, 160, "%", "How large the menu is.", 10);
    if (Button("Reset everything", "Put every row back to how it started.")) {
        ResetAll();
        Notify("Everything is back to how it started.");
    }

    Card("About");
    Text(g_setup.name);
    g_rows.back().on = true; /* in bold */
    if (!g_setup.about.empty()) Text(g_setup.about);
}

/* Asks menu.cpp for all its rows. */
void pass() {
    g_pass++;
    g_pages.clear();
    g_boxes.clear();
    g_rows.clear();
    g_words.clear();
    g_page = -1;
    g_beside = false;
    g_lock = nullptr;
    g_resetting = g_reset_next;
    g_reset_next = false;
    MenuDraw();
    settings_rows();
    for (size_t i = 0; i + 1 < g_pages.size(); i++) { /* Settings is always the last tab */
        if (strcmp(g_pages[i].name, "Settings") != 0) continue;
        const int last = (int)g_pages.size() - 1;
        const Page page = g_pages[i];
        g_pages.erase(g_pages.begin() + (int)i);
        g_pages.push_back(page);
        for (Box &b : g_boxes) b.page = b.page == (int)i ? last : b.page > (int)i ? b.page - 1 : b.page;
        break;
    }
    g_clicked = g_sliding = 0;
    g_resetting = false;
}

} // namespace

namespace stripes {

bool Tab(Words name) {
    const char *words = keep_words(name.text);
    g_lock = nullptr;
    g_beside = false;
    for (g_page = 0; g_page < (int)g_pages.size(); g_page++)
        if (strcmp(g_pages[(size_t)g_page].name, words) == 0) return true; /* it goes on where it was */
    g_pages.push_back({words, hash(2166136261u, words)});
    return true;
}

bool Card(Words name, Width width) {
    if (g_page < 0) Tab("Main");
    Box b = {};
    b.name = shown_name(name.text);
    b.page = g_page;
    b.wide = width == WIDE;
    b.id = hash(g_pages[(size_t)g_page].id, name.text);
    g_boxes.push_back(std::move(b));
    g_lock = nullptr;
    g_beside = false;
    return true;
}

bool Toggle(Words name, bool *on, Words tip) {
    Row &r = add(TOGGLE, name.text, tip.text);
    const bool saved = g_setup.save_toggles || strcmp(g_pages[(size_t)g_page].name, "Settings") == 0;
    bool changed = remember(name.text, saved, [&] { return std::string(*on ? "on" : "off"); }, [&](const char *s) { *on = strcmp(s, "on") == 0; });
    if (g_clicked == r.id) {
        *on = !*on;
        changed = g_by_hand = true;
    }
    r.on = *on;
    return changed;
}

bool Slider(Words name, float *value, float min, float max, Words unit, Words tip, float step) {
    return slider(name.text, value, (double)min, (double)max, unit.text, tip.text, (double)step);
}
bool Slider(Words name, double *value, double min, double max, Words unit, Words tip, double step) {
    return slider(name.text, value, min, max, unit.text, tip.text, step);
}
bool Slider(Words name, int *value, int min, int max, Words unit, Words tip, int step) {
    return slider(name.text, value, (double)min, (double)max, unit.text, tip.text, step > 0 ? (double)step : 1.0);
}

bool Choice(Words name, int *pick, std::initializer_list<const char *> options, Words tip) {
    return choice(name.text, pick, options.begin(), (int)options.size(), tip.text);
}
bool Choice(Words name, int *pick, const std::vector<std::string> &options, Words tip) {
    std::vector<const char *> list;
    for (const std::string &s : options) list.push_back(s.c_str());
    return choice(name.text, pick, list.data(), (int)list.size(), tip.text);
}

bool Button(Words name, Words tip) {
    const Row &r = add(BUTTON, name.text, tip.text);
    if (g_clicked != r.id) return false;
    g_by_hand = true;
    return true;
}

bool Color(Words name, float rgb[3], Words tip) { return color(name.text, rgb, tip.text); }

bool TextBox(Words name, std::string *text, Words tip) { return text_box(name.text, text, 200, tip.text); }
bool TextBox(Words name, char *text, size_t size, Words tip) {
    if (size == 0) return false;
    std::string s(text, strnlen(text, size - 1));
    if (!text_box(name.text, &s, size - 1, tip.text)) return false;
    memcpy(text, s.c_str(), s.size() + 1);
    return true;
}

void Text(Words words) { add(TEXT, "", "").value = keep_words(words.text); }
void Info(Words name, Words value) { add(INFO, name.text, "").value = keep_words(value.text); }

void SameLine() { g_beside = true; }
void LockIf(bool locked, Words why) { g_lock = locked ? keep_words(why.text) : nullptr; }
void Notify(Words words) { g_note = {words.text, 2.6f}; }
void ResetAll() { g_reset_next = true; }
void OpenTab(Words name) {
    g_open_tab = hash(2166136261u, name.text);
    g_searching = false;
    g_typing = 0;
}

std::string Format(const char *format, ...) {
    va_list values, again;
    va_start(values, format);
    va_copy(again, values);
    const int length = vsnprintf(nullptr, 0, format, values);
    std::string out(length > 0 ? (size_t)length : 0u, ' ');
    vsnprintf(&out[0], out.size() + 1, format, again);
    va_end(again);
    va_end(values);
    return out;
}

} // namespace stripes

#include "look.h"
#include "show.h"
