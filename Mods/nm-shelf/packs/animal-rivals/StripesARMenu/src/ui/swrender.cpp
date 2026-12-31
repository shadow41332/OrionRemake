// Software renderer for Dear ImGui draw data. See swrender.h.
// No STL, no exceptions, no RTTI, no memory of its own.
//
// Corners are snapped to 1/256 pixel and edges are followed in whole numbers, so
// it is exact: two triangles that share an edge always agree on who owns a pixel.
// No gaps, nothing drawn twice.
//
// Inside, the colors are multiplied by their alpha. That makes laying one color
// over another a single multiplication, however see-through the picture is. The
// last step turns them back. The picture is made in strips that fit in the
// processor's own memory, which is much faster than going over all of it again
// for every shape. SSE2 does four pixels at a time. Without it, the plain loops
// give the same bytes, and compilers for ARM turn them into NEON.
#include "swrender.h"

#include <math.h>
#include <string.h>

#if !defined(SWR_PLAIN) && (defined(__SSE2__) || defined(_M_X64))
#define SWR_SSE2
#include <emmintrin.h>
#endif

#ifndef SWR_STRIP
#define SWR_STRIP (200 * 1024) // the size of a strip in bytes
#endif

namespace {

inline int least(int a, int b) { return a < b ? a : b; }
inline int most(int a, int b) { return a > b ? a : b; }
inline int clampi(int v, int lo, int hi) { return v < lo ? lo : (v > hi ? hi : v); }
inline int floori(float v) { const int i = (int)v; return i - (v < (float)i ? 1 : 0); }

/* ----------------------------------- pixels ---------------------------------- */
// A pixel is red, green, blue and alpha, one byte each, red first in memory.

// v * k / 255 for all four bytes, rounded.
inline uint32_t scale(uint32_t v, uint32_t k) {
    uint32_t rb = (v & 0x00FF00FFu) * k + 0x00800080u;
    uint32_t ga = ((v >> 8) & 0x00FF00FFu) * k + 0x00800080u;
    rb = ((rb + ((rb >> 8) & 0x00FF00FFu)) >> 8) & 0x00FF00FFu;
    ga = (ga + ((ga >> 8) & 0x00FF00FFu)) & 0xFF00FF00u;
    return rb | ga;
}

inline uint32_t over(uint32_t under, uint32_t color) { return color + scale(under, 255u - (color >> 24)); }

// ImGui's color as a pixel, multiplied by its alpha and by how much of it is covered.
inline uint32_t pixel(ImU32 col, uint32_t cover) {
    const uint32_t alpha = ((col >> 24) * cover + 127u) / 255u;
    return scale(col | 0xFF000000u, alpha);
}

/* ----------------------------- colors as fractions ---------------------------- */
#ifdef SWR_SSE2
typedef __m128 Vec4;
inline Vec4 vec4(float r, float g, float b, float a) { return _mm_setr_ps(r, g, b, a); }
inline Vec4 add(Vec4 a, Vec4 b) { return _mm_add_ps(a, b); }
inline Vec4 sub(Vec4 a, Vec4 b) { return _mm_sub_ps(a, b); }
inline Vec4 mul(Vec4 a, float k) { return _mm_mul_ps(a, _mm_set1_ps(k)); }
inline bool is_zero(Vec4 v) { return _mm_movemask_ps(_mm_cmpneq_ps(v, _mm_setzero_ps())) == 0; }

// Red, green and blue are never more than alpha, or laying it over a pixel could overflow.
inline __m128i tidy(__m128i p) {
    __m128i a = _mm_srli_epi32(p, 24);
    a = _mm_or_si128(a, _mm_slli_epi32(a, 8));
    return _mm_min_epu8(p, _mm_or_si128(a, _mm_slli_epi32(a, 16)));
}
inline uint32_t pack(Vec4 v) {
    const __m128i p = _mm_packs_epi32(_mm_cvttps_epi32(v), _mm_setzero_si128());
    return (uint32_t)_mm_cvtsi128_si32(tidy(_mm_packus_epi16(p, p)));
}
#else
struct Vec4 { float v[4]; };
inline Vec4 vec4(float r, float g, float b, float a) { const Vec4 o = {{r, g, b, a}}; return o; }
inline Vec4 add(Vec4 a, Vec4 b) { for (int i = 0; i < 4; i++) a.v[i] += b.v[i]; return a; }
inline Vec4 sub(Vec4 a, Vec4 b) { for (int i = 0; i < 4; i++) a.v[i] -= b.v[i]; return a; }
inline Vec4 mul(Vec4 a, float k) { for (int i = 0; i < 4; i++) a.v[i] *= k; return a; }
inline bool is_zero(Vec4 v) { return v.v[0] == 0.0f && v.v[1] == 0.0f && v.v[2] == 0.0f && v.v[3] == 0.0f; }

// Red, green and blue are never more than alpha, or laying it over a pixel could overflow.
inline uint32_t pack(Vec4 v) {
    const int a = clampi((int)v.v[3], 0, 255);
    return (uint32_t)clampi((int)v.v[0], 0, a) | (uint32_t)clampi((int)v.v[1], 0, a) << 8 |
           (uint32_t)clampi((int)v.v[2], 0, a) << 16 | (uint32_t)a << 24;
}
#endif

inline Vec4 fractions(ImU32 col, uint32_t cover) {
    const float a = (float)((col >> 24) * cover) * (1.0f / 255.0f), k = a * (1.0f / 255.0f);
    return vec4((float)(col & 0xFFu) * k, (float)(col >> 8 & 0xFFu) * k, (float)(col >> 16 & 0xFFu) * k, a);
}

/* ------------------------------- runs of pixels ------------------------------- */
#ifdef SWR_SSE2
// Four pixels, each lane multiplied by k / 255 and rounded, like scale().
inline __m128i scale4(__m128i v, __m128i k_lo, __m128i k_hi) {
    const __m128i zero = _mm_setzero_si128(), half = _mm_set1_epi16(128);
    __m128i lo = _mm_add_epi16(_mm_mullo_epi16(_mm_unpacklo_epi8(v, zero), k_lo), half);
    __m128i hi = _mm_add_epi16(_mm_mullo_epi16(_mm_unpackhi_epi8(v, zero), k_hi), half);
    lo = _mm_srli_epi16(_mm_add_epi16(lo, _mm_srli_epi16(lo, 8)), 8);
    hi = _mm_srli_epi16(_mm_add_epi16(hi, _mm_srli_epi16(hi, 8)), 8);
    return _mm_packus_epi16(lo, hi);
}
inline __m128i load4(const uint32_t* d) { return _mm_loadu_si128((const __m128i*)d); }
inline void store4(uint32_t* d, __m128i v) { _mm_storeu_si128((__m128i*)d, v); }
#endif

void run_flat(uint32_t* d, int n, uint32_t color) {
    int i = 0;
    if ((color >> 24) == 255u) {
        for (; i < n; i++) d[i] = color;
        return;
    }
#ifdef SWR_SSE2
    const __m128i c = _mm_set1_epi32((int)color), keep = _mm_set1_epi16((short)(255u - (color >> 24)));
    for (; i + 4 <= n; i += 4) store4(d + i, _mm_add_epi8(c, scale4(load4(d + i), keep, keep)));
#endif
    for (; i < n; i++) d[i] = over(d[i], color);
}

// The color changes evenly: at + dx * i. at includes the 0.5 that rounds it.
void run_ramp(uint32_t* d, int n, Vec4 at, Vec4 dx, bool solid) {
    int i = 0;
#ifdef SWR_SSE2
    for (; i + 4 <= n; i += 4) {
        __m128i p[4];
        for (int k = 0; k < 4; k++) p[k] = _mm_cvttps_epi32(_mm_add_ps(at, _mm_mul_ps(dx, _mm_set1_ps((float)(i + k)))));
        __m128i c = _mm_packus_epi16(_mm_packs_epi32(p[0], p[1]), _mm_packs_epi32(p[2], p[3]));
        if (!solid) {
            c = tidy(c);
            __m128i keep = _mm_srli_epi32(c, 24);
            keep = _mm_xor_si128(_mm_or_si128(keep, _mm_slli_epi32(keep, 16)), _mm_set1_epi16(255));
            c = _mm_add_epi8(c, scale4(load4(d + i), _mm_unpacklo_epi32(keep, keep), _mm_unpackhi_epi32(keep, keep)));
        }
        store4(d + i, c);
    }
#else
    (void)solid;
#endif
    for (; i < n; i++) d[i] = over(d[i], pack(add(at, mul(dx, (float)i))));
}

// One color, with its own share of 0 to 255 for every pixel.
void run_letter(uint32_t* d, int n, uint32_t color, const uint16_t* shown) {
    int i = 0;
#ifdef SWR_SSE2
    const __m128i c = _mm_unpacklo_epi8(_mm_set1_epi32((int)color), _mm_setzero_si128()), half = _mm_set1_epi16(128), full = _mm_set1_epi16(255);
    for (; i + 4 <= n; i += 4) {
        __m128i k = _mm_loadl_epi64((const __m128i*)(shown + i));
        if (_mm_cvtsi128_si32(_mm_packs_epi32(k, k)) == 0) continue;
        k = _mm_unpacklo_epi16(k, k);
        __m128i lo = _mm_add_epi16(_mm_mullo_epi16(c, _mm_unpacklo_epi32(k, k)), half), hi = _mm_add_epi16(_mm_mullo_epi16(c, _mm_unpackhi_epi32(k, k)), half);
        lo = _mm_srli_epi16(_mm_add_epi16(lo, _mm_srli_epi16(lo, 8)), 8);
        hi = _mm_srli_epi16(_mm_add_epi16(hi, _mm_srli_epi16(hi, 8)), 8);
        const __m128i keep_lo = _mm_xor_si128(_mm_shufflehi_epi16(_mm_shufflelo_epi16(lo, 0xFF), 0xFF), full);
        const __m128i keep_hi = _mm_xor_si128(_mm_shufflehi_epi16(_mm_shufflelo_epi16(hi, 0xFF), 0xFF), full);
        store4(d + i, _mm_add_epi8(_mm_packus_epi16(lo, hi), scale4(load4(d + i), keep_lo, keep_hi)));
    }
#endif
    for (; i < n; i++) d[i] = over(d[i], scale(color, shown[i]));
}

// From colors multiplied by their alpha back to plain ones.
void straighten(uint32_t* d, int n) {
    int i = 0;
#ifdef SWR_SSE2
    const __m128i byte = _mm_set1_epi32(255);
    const __m128 full = _mm_set1_ps(255.0f), half = _mm_set1_ps(0.5f), one = _mm_set1_ps(1.0f);
    __m128i last = _mm_setzero_si128(), made = last;
    for (; i + 4 <= n; i += 4) {
        const __m128i p = load4(d + i);
        if (_mm_movemask_epi8(_mm_cmpeq_epi32(p, last)) != 0xFFFF) { // neighbors are often the same
            const __m128i a = _mm_srli_epi32(p, 24);
            const __m128 k = _mm_div_ps(full, _mm_max_ps(_mm_cvtepi32_ps(a), one));
            const __m128i r = _mm_cvttps_epi32(_mm_add_ps(_mm_mul_ps(_mm_cvtepi32_ps(_mm_and_si128(p, byte)), k), half));
            const __m128i g = _mm_cvttps_epi32(_mm_add_ps(_mm_mul_ps(_mm_cvtepi32_ps(_mm_and_si128(_mm_srli_epi32(p, 8), byte)), k), half));
            const __m128i b = _mm_cvttps_epi32(_mm_add_ps(_mm_mul_ps(_mm_cvtepi32_ps(_mm_and_si128(_mm_srli_epi32(p, 16), byte)), k), half));
            made = _mm_or_si128(_mm_or_si128(r, _mm_slli_epi32(g, 8)), _mm_or_si128(_mm_slli_epi32(b, 16), _mm_slli_epi32(a, 24)));
            last = p;
        }
        store4(d + i, made);
    }
#endif
    for (; i < n; i++) {
        const uint32_t p = d[i], a = p >> 24;
        const float k = 255.0f / (float)(a ? a : 1u);
        d[i] = (uint32_t)((float)(p & 255u) * k + 0.5f) | (uint32_t)((float)(p >> 8 & 255u) * k + 0.5f) << 8 |
               (uint32_t)((float)(p >> 16 & 255u) * k + 0.5f) << 16 | a << 24;
    }
}

/* ----------------------------------- shapes ----------------------------------- */
struct Picture {
    uint32_t* px;
    int w, h;
    bool swap;          // red and blue trade places
    bool top_first;     // row 0 is the top row
    int x0, y0, x1, y1; // the clip rectangle
    uint32_t* row(int y) const { return px + (size_t)(top_first ? y : h - 1 - y) * (size_t)w; }
    uint32_t color(const ImDrawVert* v) const {
        const uint32_t c = v->col;
        return swap ? (c & 0xFF00FF00u) | (c >> 16 & 0xFFu) | (c & 0xFFu) << 16 : c;
    }
};

struct Atlas {
    const uint8_t* px;
    int w, h;
    // The atlas is white with the glyphs in its alpha, so only alpha matters.
    uint32_t alpha(int x, int y) const { return px[((size_t)clampi(y, 0, h - 1) * (size_t)w + (size_t)clampi(x, 0, w - 1)) * 4u + 3u]; }
    // x and y in 1/256 of a texel, from the center of the first one.
    uint32_t blend(int x, int y) const {
        const int ix = x >> 8, iy = y >> 8;
        const uint32_t tx = (uint32_t)(x & 255), ty = (uint32_t)(y & 255);
        const uint32_t a = alpha(ix, iy) * (256u - tx) + alpha(ix + 1, iy) * tx, b = alpha(ix, iy + 1) * (256u - tx) + alpha(ix + 1, iy + 1) * tx;
        return (a * (256u - ty) + b * ty + 32768u) >> 16;
    }
};

// A corner, in 1/256 pixel. Anything further away than a million pixels, or not a
// number at all, ends up at the edge of that range.
struct Corner { int x, y; };
inline int snap(float v) {
    v = v * 256.0f + 0.5f;
    return floori(v > -268435456.0f ? (v < 268435456.0f ? v : 268435456.0f) : -268435456.0f);
}
inline int first_center(int v) { return (v + 127) >> 8; } // the first pixel with its center at v or after it

// Follows one edge of a triangle from row to row. x is the first pixel with its
// center on the edge or right of it. rest is what the division left over, so the
// position never drifts.
struct Side {
    int x, step;
    int64_t rest, rest_step, whole;

    static int divide(int64_t n, int64_t d, int64_t* left) { // rounds down, d > 0
        int64_t q = (int64_t)((double)n / (double)d), r = n - q * d;
        if (r < 0) { q--; r += d; }
        else if (r >= d) { q++; r -= d; }
        *left = r;
        return (int)q;
    }
    void start(const Corner& top, const Corner& bottom, int row) {
        const int64_t dx = (int64_t)bottom.x - top.x, dy = (int64_t)bottom.y - top.y;
        whole = dy * 256;
        x = divide((int64_t)(top.x - 128) * dy + ((int64_t)row * 256 + 128 - top.y) * dx + whole - 1, whole, &rest);
        step = divide(dx * 256, whole, &rest_step);
    }
    void next(void) {
        x += step;
        rest += rest_step;
        const bool more = rest >= whole;
        x += more ? 1 : 0;
        rest -= more ? whole : 0;
    }
};

// Calls run(y, x0, x1) for every row of a triangle. A pixel belongs to it if its
// center is inside. Exactly on the line counts for top and left edges only.
template <class Run> inline void fill(const Picture& pic, const Corner* p, Run&& run) {
    const Corner *a = &p[0], *b = &p[1], *c = &p[2], *t; // from the top down
    if (b->y < a->y) { t = a; a = b; b = t; }
    if (c->y < b->y) { t = b; b = c; c = t; }
    if (b->y < a->y) { t = a; a = b; b = t; }
    const int from = most(first_center(a->y), pic.y0), to = least(first_center(c->y), pic.y1);
    if (from >= to) return;
    const int turn = clampi(first_center(b->y), from, to);
    const bool b_right = ((int64_t)b->x - a->x) * ((int64_t)c->y - a->y) > ((int64_t)b->y - a->y) * ((int64_t)c->x - a->x);
    Side whole, half;
    whole.start(*a, *c, from);
    const Side &left = b_right ? whole : half, &right = b_right ? half : whole;
    for (int part = 0, y = from; part < 2; part++) {
        const int end = part ? to : turn;
        if (y >= end) continue;
        if (part) half.start(*b, *c, y);
        else half.start(*a, *b, y);
        for (; y < end; y++, whole.next(), half.next()) {
            const int x0 = most(left.x, pic.x0), x1 = least(right.x, pic.x1);
            if (x0 < x1) run(y, x0, x1);
        }
    }
}

// How much of corners 1 and 2 there is at a pixel. Corner 0 has the rest.
struct Share {
    double k;
    int64_t x0, y0, x1, y1, x2, y2;
    Share(const Corner* p, int64_t area) : k(1.0 / (double)area), x0(p[0].x), y0(p[0].y), x1(p[1].x - x0), y1(p[1].y - y0), x2(p[2].x - x0), y2(p[2].y - y0) {}
    void at(int x, int y, float* s1, float* s2) const {
        const int64_t dx = (int64_t)x * 256 + 128 - x0, dy = (int64_t)y * 256 + 128 - y0;
        *s1 = (float)((double)(dx * y2 - dy * x2) * k);
        *s2 = (float)((double)(dy * x1 - dx * y1) * k);
    }
    void per_pixel(float* s1, float* s2) const {
        *s1 = (float)((double)(y2 * 256) * k);
        *s2 = (float)((double)(y1 * -256) * k);
    }
};

void triangle(const Picture& pic, const Atlas& atlas, const Corner* p, const ImDrawVert* const* v) {
    const int64_t area = ((int64_t)p[1].x - p[0].x) * ((int64_t)p[2].y - p[0].y) - ((int64_t)p[1].y - p[0].y) * ((int64_t)p[2].x - p[0].x);
    if (area == 0) return;
    const uint32_t col[3] = {pic.color(v[0]), pic.color(v[1]), pic.color(v[2])};
    const bool one_color = col[0] == col[1] && col[0] == col[2];
    const bool one_texel = v[0]->uv.x == v[1]->uv.x && v[0]->uv.x == v[2]->uv.x && v[0]->uv.y == v[1]->uv.y && v[0]->uv.y == v[2]->uv.y;
    const uint32_t cover = one_texel ? atlas.alpha((int)(v[0]->uv.x * (float)atlas.w), (int)(v[0]->uv.y * (float)atlas.h)) : 255u;
    if (one_color && one_texel) {
        const uint32_t color = pixel(col[0], cover);
        if (color) fill(pic, p, [&](int y, int x0, int x1) { run_flat(pic.row(y) + x0, x1 - x0, color); });
        return;
    }

    const Share share(p, area);
    float d1, d2;
    share.per_pixel(&d1, &d2);
    const Vec4 c0 = fractions(col[0], cover), c1 = sub(fractions(col[1], cover), c0), c2 = sub(fractions(col[2], cover), c0);
    const Vec4 dx = add(mul(c1, d1), mul(c2, d2)), from = add(c0, vec4(0.5f, 0.5f, 0.5f, 0.5f));
    if (one_texel) {
        const bool level = is_zero(dx), solid = cover == 255u && (col[0] & col[1] & col[2]) >> 24 == 255u;
        fill(pic, p, [&](int y, int x0, int x1) {
            float s1, s2;
            share.at(x0, y, &s1, &s2);
            const Vec4 at = add(from, add(mul(c1, s1), mul(c2, s2)));
            if (level) run_flat(pic.row(y) + x0, x1 - x0, pack(at));
            else run_ramp(pic.row(y) + x0, x1 - x0, at, dx, solid);
        });
        return;
    }

    // A slanted letter, or one with several colors.
    const float tw = (float)atlas.w * 256.0f, th = (float)atlas.h * 256.0f;
    const float u0 = v[0]->uv.x * tw - 128.0f, u1 = (v[1]->uv.x - v[0]->uv.x) * tw, u2 = (v[2]->uv.x - v[0]->uv.x) * tw;
    const float v0 = v[0]->uv.y * th - 128.0f, v1 = (v[1]->uv.y - v[0]->uv.y) * th, v2 = (v[2]->uv.y - v[0]->uv.y) * th;
    fill(pic, p, [&](int y, int x0, int x1) {
        float s1, s2;
        share.at(x0, y, &s1, &s2);
        const Vec4 at = add(from, add(mul(c1, s1), mul(c2, s2)));
        uint32_t* d = pic.row(y) + x0;
        for (int i = 0; i < x1 - x0; i++) {
            const float a = s1 + d1 * (float)i, b = s2 + d2 * (float)i;
            const uint32_t shown = atlas.blend(floori(u0 + u1 * a + u2 * b + 0.5f), floori(v0 + v1 * a + v2 * b + 0.5f));
            if (shown) d[i] = over(d[i], scale(pack(add(at, mul(dx, (float)i))), shown));
        }
    });
}

// An upright rectangle: a letter, a plain box, or one that fades from top to
// bottom or from left to right. Returns false if it is something else.
bool rectangle(const Picture& pic, const Atlas& atlas, const Corner& a, const Corner& c, const ImDrawVert* const* v) {
    if (a.x >= c.x || a.y >= c.y || v[0]->uv.x != v[3]->uv.x || v[1]->uv.x != v[2]->uv.x || v[0]->uv.y != v[1]->uv.y || v[2]->uv.y != v[3]->uv.y) return false;
    const bool one_texel = v[0]->uv.x == v[2]->uv.x && v[0]->uv.y == v[2]->uv.y;
    const uint32_t first = pic.color(v[0]), last = pic.color(v[2]);
    const bool rows = v[0]->col == v[1]->col && v[2]->col == v[3]->col, columns = v[0]->col == v[3]->col && v[1]->col == v[2]->col;
    if (!(rows && columns) && !(one_texel && (rows || columns))) return false;
    const int x0 = most(first_center(a.x), pic.x0), x1 = least(first_center(c.x), pic.x1);
    const int y0 = most(first_center(a.y), pic.y0), y1 = least(first_center(c.y), pic.y1);
    if (x0 >= x1 || y0 >= y1) return true;

    if (one_texel) {
        const uint32_t cover = atlas.alpha((int)(v[0]->uv.x * (float)atlas.w), (int)(v[0]->uv.y * (float)atlas.h));
        if (rows && columns) {
            const uint32_t color = pixel(first, cover);
            for (int y = y0; color && y < y1; y++) run_flat(pic.row(y) + x0, x1 - x0, color);
            return true;
        }
        const Vec4 from = fractions(first, cover), change = sub(fractions(last, cover), from), start = add(from, vec4(0.5f, 0.5f, 0.5f, 0.5f));
        const float per_y = 1.0f / (float)(c.y - a.y), per_x = 1.0f / (float)(c.x - a.x);
        const bool solid = cover == 255u && (first & last) >> 24 == 255u;
        for (int y = y0; y < y1; y++) {
            if (rows) run_flat(pic.row(y) + x0, x1 - x0, pack(add(start, mul(change, (float)(y * 256 + 128 - a.y) * per_y))));
            else run_ramp(pic.row(y) + x0, x1 - x0, add(start, mul(change, (float)(x0 * 256 + 128 - a.x) * per_x)), mul(change, 256.0f * per_x), solid);
        }
        return true;
    }

    // A letter. Its columns are the same in every row, so they are worked out once.
    const uint32_t color = pixel(first, 255u);
    if (!color) return true;
    const float tw = (float)atlas.w * 256.0f, th = (float)atlas.h * 256.0f;
    const float du = (v[2]->uv.x - v[0]->uv.x) * tw / (float)(c.x - a.x), dv = (v[2]->uv.y - v[0]->uv.y) * th / (float)(c.y - a.y);
    const float u = v[0]->uv.x * tw - 128.0f + 0.5f, w = v[0]->uv.y * th - 128.0f + 0.5f;
    enum { SOME = 64 };
    for (int left = x0; left < x1; left += SOME) {
        const int n = least(SOME, x1 - left);
        int at0[SOME], at1[SOME];
        uint32_t part[SOME];
        uint16_t shown[SOME];
        for (int i = 0; i < n; i++) {
            const int x = floori(u + (float)((left + i) * 256 + 128 - a.x) * du);
            at0[i] = clampi(x >> 8, 0, atlas.w - 1) * 4 + 3;
            at1[i] = clampi((x >> 8) + 1, 0, atlas.w - 1) * 4 + 3;
            part[i] = (uint32_t)(x & 255);
        }
        for (int y = y0; y < y1; y++) {
            const int ty = floori(w + (float)(y * 256 + 128 - a.y) * dv);
            const uint32_t low = (uint32_t)(ty & 255);
            const uint8_t* r0 = atlas.px + (size_t)clampi(ty >> 8, 0, atlas.h - 1) * (size_t)atlas.w * 4u;
            const uint8_t* r1 = atlas.px + (size_t)clampi((ty >> 8) + 1, 0, atlas.h - 1) * (size_t)atlas.w * 4u;
            if (low == 0) { // nearly always, because the menu puts its letters on whole rows
                for (int i = 0; i < n; i++) shown[i] = (uint16_t)((r0[at0[i]] * (256u - part[i]) + r0[at1[i]] * part[i] + 128u) >> 8);
            } else {
                for (int i = 0; i < n; i++)
                    shown[i] = (uint16_t)(((r0[at0[i]] * (256u - part[i]) + r0[at1[i]] * part[i]) * (256u - low) +
                                           (r1[at0[i]] * (256u - part[i]) + r1[at1[i]] * part[i]) * low + 32768u) >> 16);
            }
            run_letter(pic.row(y) + left, n, color, shown);
        }
    }
    return true;
}

} // namespace

void swr_rasterize(const ImDrawData* dd, uint8_t* fb, int fbw, int fbh, const uint8_t* atlas_px, int aw, int ah, int flags) {
    if (!fb || fbw <= 0 || fbh <= 0) return;
    if (!dd || !dd->Valid || !atlas_px || aw <= 0 || ah <= 0 || !(dd->DisplaySize.x > 0.0f && dd->DisplaySize.y > 0.0f)) {
        memset(fb, 0, (size_t)fbw * (size_t)fbh * 4u);
        return;
    }
    const Atlas atlas = {atlas_px, aw, ah};
    const float sx = (float)fbw / dd->DisplaySize.x, sy = (float)fbh / dd->DisplaySize.y;
    const float ox = dd->DisplayPos.x, oy = dd->DisplayPos.y;
    Picture pic = {(uint32_t*)(void*)fb, fbw, fbh, ((flags & SWR_BGRA) != 0) != (IM_COL32_B_SHIFT == 0), (flags & SWR_TOP_FIRST) != 0, 0, 0, 0, 0};

    // Where groups of triangles start and end, so a strip can skip those it does not touch.
    enum { MOST = 1024 };
    float group_top[MOST], group_bottom[MOST];
    const int group = 3 * most(32, dd->TotalIdxCount / (3 * MOST / 2));
    int groups = 0;
    for (int li = 0; li < dd->CmdListsCount; li++) {
        const ImDrawList* list = dd->CmdLists[li];
        for (int ci = 0; ci < list->CmdBuffer.Size; ci++) {
            const ImDrawCmd& cmd = list->CmdBuffer.Data[ci];
            const ImDrawVert* vtx = list->VtxBuffer.Data + cmd.VtxOffset;
            const ImDrawIdx* idx = list->IdxBuffer.Data + cmd.IdxOffset;
            for (int i = 0, end = 0; i < (int)cmd.ElemCount && !cmd.UserCallback; groups++) {
                float lo = 1e30f, hi = -1e30f;
                for (end = least(i + group, (int)cmd.ElemCount); i < end; i++) {
                    const float y = vtx[idx[i]].pos.y;
                    lo = y < lo ? y : lo;
                    hi = y > hi ? y : hi;
                }
                if (groups < MOST) { group_top[groups] = lo; group_bottom[groups] = hi; }
            }
        }
    }

    const int strip = clampi(SWR_STRIP / (fbw * 4), 8, fbh);
    for (int top = 0; top < fbh; top += strip) {
        const int bottom = least(top + strip, fbh);
        const float above = (float)(top - 1) / sy + oy, below = (float)(bottom + 1) / sy + oy;
        uint32_t* px = pic.row(pic.top_first ? top : bottom - 1);
        const size_t pixels = (size_t)(bottom - top) * (size_t)fbw;
        memset(px, 0, pixels * 4u);

        int g = 0;
        for (int li = 0; li < dd->CmdListsCount; li++) {
            const ImDrawList* list = dd->CmdLists[li];
            for (int ci = 0; ci < list->CmdBuffer.Size; ci++) {
                const ImDrawCmd& cmd = list->CmdBuffer.Data[ci];
                if (cmd.UserCallback) continue;
                pic.x0 = clampi((snap((cmd.ClipRect.x - ox) * sx) + 128) >> 8, 0, fbw);
                pic.y0 = clampi((snap((cmd.ClipRect.y - oy) * sy) + 128) >> 8, top, bottom);
                pic.x1 = clampi((snap((cmd.ClipRect.z - ox) * sx) + 128) >> 8, 0, fbw);
                pic.y1 = clampi((snap((cmd.ClipRect.w - oy) * sy) + 128) >> 8, top, bottom);

                const ImDrawVert* vtx = list->VtxBuffer.Data + cmd.VtxOffset;
                const ImDrawIdx* idx = list->IdxBuffer.Data + cmd.IdxOffset;
                const int count = (int)cmd.ElemCount;
                for (int i = 0, end = 0; end < count; g++) {
                    end = least(end + group, count);
                    if (pic.x0 >= pic.x1 || pic.y0 >= pic.y1 || (g < MOST && (group_top[g] > below || group_bottom[g] < above))) {
                        i = end;
                        continue;
                    }
                    for (; i < end && i + 2 < count; i += 3) {
                        const ImDrawVert* v[4] = {vtx + idx[i], vtx + idx[i + 1], vtx + idx[i + 2], nullptr};
                        const float y0 = v[0]->pos.y, y1 = v[1]->pos.y, y2 = v[2]->pos.y;
                        if (((y0 < above) & (y1 < above) & (y2 < above)) | ((y0 > below) & (y1 > below) & (y2 > below))) continue;
                        Corner p[3];
                        for (int n = 0; n < 3; n++) {
                            p[n].x = snap((v[n]->pos.x - ox) * sx);
                            p[n].y = snap((v[n]->pos.y - oy) * sy);
                        }
                        // ImGui writes a rectangle as the corners 0 1 2, 0 2 3.
                        if (i + 5 < count && idx[i + 3] == idx[i] && idx[i + 4] == idx[i + 2] && y0 == y1 && v[1]->pos.x == v[2]->pos.x) {
                            v[3] = vtx + idx[i + 5];
                            if (v[3]->pos.x == v[0]->pos.x && v[3]->pos.y == y2 && rectangle(pic, atlas, p[0], p[2], v)) {
                                i += 3;
                                continue;
                            }
                        }
                        triangle(pic, atlas, p, v);
                    }
                }
            }
        }
        if (!(flags & SWR_PREMULTIPLIED)) straighten(px, (int)pixels);
    }
}

uint64_t swr_hash(const ImDrawData* dd) {
    uint64_t h = 14695981039346656037ull;
    auto mix = [&h](const void* data, size_t size) {
        const uint8_t* p = (const uint8_t*)data;
        for (; size >= 8; p += 8, size -= 8) {
            uint64_t v;
            memcpy(&v, p, 8);
            h = (h ^ v) * 1099511628211ull;
            h ^= h >> 32;
        }
        for (; size; p++, size--) h = (h ^ *p) * 1099511628211ull;
    };
    if (!dd || !dd->Valid) return h;
    mix(&dd->DisplaySize, sizeof(dd->DisplaySize));
    for (int li = 0; li < dd->CmdListsCount; li++) {
        const ImDrawList* list = dd->CmdLists[li];
        mix(list->VtxBuffer.Data, (size_t)list->VtxBuffer.Size * sizeof(ImDrawVert));
        mix(list->IdxBuffer.Data, (size_t)list->IdxBuffer.Size * sizeof(ImDrawIdx));
        for (int ci = 0; ci < list->CmdBuffer.Size; ci++) {
            const ImDrawCmd& cmd = list->CmdBuffer.Data[ci];
            mix(&cmd.ClipRect, sizeof(cmd.ClipRect));
            mix(&cmd.VtxOffset, sizeof(cmd.VtxOffset));
            mix(&cmd.IdxOffset, sizeof(cmd.IdxOffset));
            mix(&cmd.ElemCount, sizeof(cmd.ElemCount));
        }
    }
    return h;
}
