/*
 * stripes.h - everything you can use in menu.cpp.
 *
 * A menu is made of tabs, a tab of cards, and a card of rows. Write them down from
 * top to bottom. Each one finds its own place, so there are no positions or sizes.
 *
 *     Tab("Movement");
 *     Card("Speed");
 *     Slider("Walk speed", &walk_speed, 1, 10, "x", "How fast you walk.");
 *     Toggle("Fly", &fly, "Fly where you look.");
 *     if (Button("Reset")) walk_speed = 1;
 *
 * - You own the values. A row changes your variable by itself, so read it anywhere.
 * - A row returns true at the moment its value changes.
 * - The tip is what you read at the bottom when you point at the row. You can leave it out.
 * - The Settings tab is always there. You do not have to write it.
 */
#pragma once
#include <stddef.h>
#include <initializer_list>
#include <string>
#include <vector>

namespace stripes {

/* Names, tips and other words: "like this", or a std::string. */
struct Words {
    const char *text;
    Words(const char *words) : text(words ? words : "") {}
    Words(const std::string &words) : text(words.c_str()) {}
};

/* ------------------------------ tabs and cards ----------------------------- */

/* A new page. What comes after it goes on that page. */
bool Tab(Words name);

/* A box on the page. The rows after it go in the box. Cards fill two columns by
 * themselves. A WIDE card takes both, and puts its rows next to each other. */
enum Width { HALF, WIDE };
bool Card(Words name, Width width = HALF);

/* ----------------------------------- rows ---------------------------------- */

/* A switch. */
bool Toggle(Words name, bool *on, Words tip = "");

/* A number from min to max. unit is written behind it, like "%" or "m/s".
 * step is how far it goes at a time. Leave it out to get one that fits. */
bool Slider(Words name, float *value, float min, float max, Words unit = "", Words tip = "", float step = 0);
bool Slider(Words name, double *value, double min, double max, Words unit = "", Words tip = "", double step = 0);
bool Slider(Words name, int *value, int min, int max, Words unit = "", Words tip = "", int step = 1);

/* Pick one: Choice("Size", &size, {"Small", "Normal", "Large"}). size is 0 for Small, 1 for Normal... */
bool Choice(Words name, int *pick, std::initializer_list<const char *> options, Words tip = "");
bool Choice(Words name, int *pick, const std::vector<std::string> &options, Words tip = "");
template <size_t N> bool Choice(Words name, int *pick, const char *const (&options)[N], Words tip = "");

/* Runs your code when it is clicked: if (Button("Save")) save(); */
bool Button(Words name, Words tip = "");

/* A color: red, green and blue from 0 to 1. It opens the color wheel. */
bool Color(Words name, float rgb[3], Words tip = "");

/* Something to type in, for char text[64] or a std::string. It opens the keyboard. */
bool TextBox(Words name, std::string *text, Words tip = "");
bool TextBox(Words name, char *text, size_t size, Words tip = "");
template <size_t N> bool TextBox(Words name, char (&text)[N], Words tip = "") { return TextBox(name, text, N, tip); }

/* Words. Long ones go on as many lines as they need. Text("Score: %d", score) works like printf. */
void Text(Words words);
template <class T, class... More> void Text(const char *format, T value, More... more);

/* A name on the left and a value on the right: Info("Players", "%d", players). */
void Info(Words name, Words value);
template <class T, class... More> void Info(Words name, const char *format, T value, More... more);

/* --------------------------------- helpers --------------------------------- */

/* The next row goes next to the last one: Button("Save"); SameLine(); Button("Load"); */
void SameLine();

/* Greys out the rows after it, up to the end of the card, as long as locked is true. */
void LockIf(bool locked, Words why = "This is locked.");

/* A message that shows for a moment: Notify("Saved!"). Works like printf. */
void Notify(Words words);
template <class T, class... More> void Notify(const char *format, T value, More... more);

/* Opens a tab, and puts every row back to how it started. */
void OpenTab(Words name);
void ResetAll();

/* -------------------------------- the start -------------------------------- */

/* How the menu starts. Everything here can be left as it is. The person can change
 * the look and the sound in Settings, and the menu remembers it. */
struct Setup {
    std::string name = "My Menu";    /* in the title bar */
    std::string about = "";          /* the line under it in Settings, About */
    std::string theme = "Blue";      /* Blue, Purple, Emerald, Crimson, Amber, Mono, or a color like "#2C78F2" */
    int see_through = 45;            /* 0 is solid, 80 is nearly clear */
    int dots = 24;                   /* moving dots in the background, 0 to 60 */
    std::string sound = "Creamy";    /* Creamy, Thock, Bubble or Off */
    int volume = 70;                 /* 0 to 100 */
    std::string save_file = "menu-settings.txt"; /* where everything is remembered. On Android it has to be a whole path. "" remembers nothing */
    bool save_toggles = false;       /* true: switches that were on are on again at the next start */
};

} // namespace stripes

/* You write these three, in menu.cpp. */
void MenuSetup(stripes::Setup &menu); /* once, at the start */
void MenuDraw();                      /* your tabs, cards and rows, again and again while the menu is open */
void MenuUpdate(float seconds);       /* all the time, also while the menu is closed. seconds is the time since the last call */

/* ------------------------------ showing the menu --------------------------- */
/* Only for the program that shows the menu. window.cpp does it on a PC. Call everything from the same thread. */

namespace stripes {

struct Pointer {
    bool on = false;     /* it points at the menu */
    float x = 0, y = 0;  /* where, in pixels from the top left of the picture */
    bool down = false;   /* the trigger or the mouse button is held */
    float scroll = 0;    /* how far the wheel or thumbstick went. Up is more than 0 */
};

/* What your picture looks like. 0 is RGBA with the bottom row first, as in Unity. Add what is different. */
enum { PREMULTIPLIED = 1, BGRA = 2, TOP_FIRST = 4 };

/* Call it every frame, also while the menu is closed. It fills your picture (width x height x 4
 * bytes) and returns true if there is something new to show. The menu is made for 1080 x 720. */
bool Frame(void *pixels, int width, int height, const Pointer &pointer, float seconds, int picture = 0);

void SetOpen(bool open);         /* opens or closes it, with a sound */
bool IsOpen();
bool IsVisible();                /* false once it has faded out: hide your picture */
bool ClosedByX();                /* true once, after someone clicked the X */
bool OnTitleBar(float x, float y); /* for dragging the menu around */
float MenuSize();                /* "Menu size" in Settings. 1 is normal */
void ThemeColor(float *rgb);     /* the color of the current theme: red, green, blue from 0 to 1 */
void TypeLetter(unsigned int c); /* from a real keyboard. 8 deletes a letter, 13 is Enter */
void MixSound(float *out, int frames); /* the sounds, if it is not Windows or Android: left and right, 48000 a second */
void Shutdown();                 /* saves, and stops the sound. Call it before your code is unloaded */
void TestRun();                  /* call it first for a test: it starts fresh, remembers nothing and makes no sound */
std::string Use(Words row);      /* uses a row like a person would: "Fly" clicks it, "Fly speed = 12" sets it. Returns what came of it */
int Check(bool all = true);      /* writes the whole menu down, or only what is wrong with it. Returns how many problems there are */
std::vector<std::string> TabNames();

/* The insides of the templates above. A std::string works for %s too. */
std::string Format(const char *format, ...);
template <class T> T Plain(T v) { return v; }
inline const char *Plain(const std::string &v) { return v.c_str(); }
template <class T, class... More> void Text(const char *format, T value, More... more) { Text(Format(format, Plain(value), Plain(more)...)); }
template <class T, class... More> void Info(Words name, const char *format, T value, More... more) { Info(name, Format(format, Plain(value), Plain(more)...)); }
template <class T, class... More> void Notify(const char *format, T value, More... more) { Notify(Format(format, Plain(value), Plain(more)...)); }
template <size_t N> bool Choice(Words name, int *pick, const char *const (&options)[N], Words tip) { return Choice(name, pick, std::vector<std::string>(options, options + N), tip); }

} // namespace stripes
