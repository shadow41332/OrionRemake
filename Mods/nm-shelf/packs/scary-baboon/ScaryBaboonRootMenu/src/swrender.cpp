// Clean-room software rasterizer for Dear ImGui draw lists.
// No STL, no exceptions, no RTTI: builds with the payload's NDK flags.
#include "swrender.h"

#include <math.h>
#include <string.h>

namespace {

inline int clampi(int v, int lo, int hi) { return v < lo ? lo : (v > hi ? hi : v); }

// Straight-alpha source-over blend of one pixel.
inline void blend_px(uint8_t* dst, uint32_t sr, uint32_t sg, uint32_t sb, uint32_t sa) {
    if (sa == 0) return;
    if (sa == 255) {
        dst[0] = (uint8_t)sr;
        dst[1] = (uint8_t)sg;
        dst[2] = (uint8_t)sb;
        dst[3] = 255;
        return;
    }
    uint32_t da = dst[3];
    if (da == 0) {
        dst[0] = (uint8_t)sr;
        dst[1] = (uint8_t)sg;
        dst[2] = (uint8_t)sb;
        dst[3] = (uint8_t)sa;
        return;
    }
    uint32_t isa = 255u - sa;
    uint32_t wd = da * isa;                 // dst weight * 255
    uint32_t den = sa * 255u + wd;          // out_a * 255 * 255
    // out_rgb = (src * sa * 255 + dst * wd) / den
    uint32_t nr = sr * sa * 255u + dst[0] * wd;
    uint32_t ng = sg * sa * 255u + dst[1] * wd;
    uint32_t nb = sb * sa * 255u + dst[2] * wd;
    dst[0] = (uint8_t)((nr + den / 2) / den);
    dst[1] = (uint8_t)((ng + den / 2) / den);
    dst[2] = (uint8_t)((nb + den / 2) / den);
    dst[3] = (uint8_t)((den + 127u) / 255u);
}

struct Edge {
    float ax, ay, bx, by;
    float dx, dy;
    bool top_left;
};

inline void setup_edge(Edge& e, float ax, float ay, float bx, float by) {
    e.ax = ax; e.ay = ay; e.bx = bx; e.by = by;
    e.dx = bx - ax; e.dy = by - ay;
    // Clockwise winding in y-down screen space: top edge goes right, left edge goes up.
    e.top_left = (e.dy == 0.0f && e.dx > 0.0f) || (e.dx == 0.0f && e.dy < 0.0f);
}

inline float edge_eval(const Edge& e, float px, float py) {
    return e.dx * (py - e.ay) - e.dy * (px - e.ax);
}

inline bool edge_inside(float w, const Edge& e) {
    return w > 0.0f || (w == 0.0f && e.top_left);
}

// ImGui's RGBA32 atlas keeps RGB white and stores glyph coverage in alpha, so
// bilinear filtering only needs to interpolate alpha. This keeps text smooth
// at fractional positions and at non-default font scales.
inline uint32_t atlas_alpha_bilinear(const uint8_t* atlas, int aw, int ah, float u, float v) {
    const float fx = u * (float)aw - 0.5f;
    const float fy = v * (float)ah - 0.5f;
    int x0 = (int)floorf(fx);
    int y0 = (int)floorf(fy);
    const float tx = fx - (float)x0;
    const float ty = fy - (float)y0;
    int x1 = x0 + 1;
    int y1 = y0 + 1;
    x0 = clampi(x0, 0, aw - 1);
    x1 = clampi(x1, 0, aw - 1);
    y0 = clampi(y0, 0, ah - 1);
    y1 = clampi(y1, 0, ah - 1);
    const uint8_t* p00 = atlas + ((size_t)y0 * (size_t)aw + (size_t)x0) * 4u;
    const uint8_t* p10 = atlas + ((size_t)y0 * (size_t)aw + (size_t)x1) * 4u;
    const uint8_t* p01 = atlas + ((size_t)y1 * (size_t)aw + (size_t)x0) * 4u;
    const uint8_t* p11 = atlas + ((size_t)y1 * (size_t)aw + (size_t)x1) * 4u;
    const float a0 = (float)p00[3] * (1.0f - tx) + (float)p10[3] * tx;
    const float a1 = (float)p01[3] * (1.0f - tx) + (float)p11[3] * tx;
    return (uint32_t)(a0 * (1.0f - ty) + a1 * ty + 0.5f);
}

} // namespace

void swr_rasterize(ImDrawData* dd, uint8_t* fb, int fbw, int fbh,
                   const uint8_t* atlas, int aw, int ah) {
    if (!fb || fbw <= 0 || fbh <= 0) return;
    memset(fb, 0, (size_t)fbw * (size_t)fbh * 4u);
    if (!dd || !dd->Valid || dd->CmdListsCount <= 0) return;
    if (!atlas || aw <= 0 || ah <= 0) return;
    if (dd->DisplaySize.x <= 0.0f || dd->DisplaySize.y <= 0.0f) return;

    const float sx = (float)fbw / dd->DisplaySize.x;
    const float sy = (float)fbh / dd->DisplaySize.y;
    const float ox = dd->DisplayPos.x;
    const float oy = dd->DisplayPos.y;
    const int aw_m1 = aw - 1, ah_m1 = ah - 1;

    for (int li = 0; li < dd->CmdListsCount; li++) {
        const ImDrawList* list = dd->CmdLists[li];
        if (!list) continue;
        const ImDrawVert* vtx = list->VtxBuffer.Data;
        const ImDrawIdx* idx = list->IdxBuffer.Data;
        const ImDrawCmd* cmds = list->CmdBuffer.Data;
        const int ncmd = list->CmdBuffer.Size;

        for (int ci = 0; ci < ncmd; ci++) {
            const ImDrawCmd& cmd = cmds[ci];
            if (cmd.UserCallback) continue;
            if (cmd.ElemCount < 3) continue;

            // Clip rect in framebuffer pixels.
            float cx0 = (cmd.ClipRect.x - ox) * sx;
            float cy0 = (cmd.ClipRect.y - oy) * sy;
            float cx1 = (cmd.ClipRect.z - ox) * sx;
            float cy1 = (cmd.ClipRect.w - oy) * sy;
            int clipx0 = (int)floorf(cx0 + 0.5f);
            int clipy0 = (int)floorf(cy0 + 0.5f);
            int clipx1 = (int)floorf(cx1 + 0.5f);
            int clipy1 = (int)floorf(cy1 + 0.5f);
            if (clipx0 < 0) clipx0 = 0;
            if (clipy0 < 0) clipy0 = 0;
            if (clipx1 > fbw) clipx1 = fbw;
            if (clipy1 > fbh) clipy1 = fbh;
            if (clipx0 >= clipx1 || clipy0 >= clipy1) continue;

            const unsigned int vtx_off = cmd.VtxOffset;
            const unsigned int idx_off = cmd.IdxOffset;
            const unsigned int count = cmd.ElemCount;

            for (unsigned int i = 0; i + 2 < count; i += 3) {
                const ImDrawVert& a = vtx[vtx_off + (unsigned int)idx[idx_off + i]];
                const ImDrawVert& b = vtx[vtx_off + (unsigned int)idx[idx_off + i + 1]];
                const ImDrawVert& c = vtx[vtx_off + (unsigned int)idx[idx_off + i + 2]];

                float x0 = (a.pos.x - ox) * sx, y0 = (a.pos.y - oy) * sy;
                float x1 = (b.pos.x - ox) * sx, y1 = (b.pos.y - oy) * sy;
                float x2 = (c.pos.x - ox) * sx, y2 = (c.pos.y - oy) * sy;

                float area = (x1 - x0) * (y2 - y0) - (y1 - y0) * (x2 - x0);
                if (fabsf(area) < 1e-6f) continue;

                // Normalize winding to clockwise (positive area in y-down space).
                const ImDrawVert* p0 = &a;
                const ImDrawVert* p1 = &b;
                const ImDrawVert* p2 = &c;
                if (area < 0.0f) {
                    float tx = x1; x1 = x2; x2 = tx;
                    float ty = y1; y1 = y2; y2 = ty;
                    const ImDrawVert* tp = p1; p1 = p2; p2 = tp;
                    area = -area;
                }
                const float inv_area = 1.0f / area;

                float minxf = x0 < x1 ? (x0 < x2 ? x0 : x2) : (x1 < x2 ? x1 : x2);
                float maxxf = x0 > x1 ? (x0 > x2 ? x0 : x2) : (x1 > x2 ? x1 : x2);
                float minyf = y0 < y1 ? (y0 < y2 ? y0 : y2) : (y1 < y2 ? y1 : y2);
                float maxyf = y0 > y1 ? (y0 > y2 ? y0 : y2) : (y1 > y2 ? y1 : y2);

                int minx = (int)floorf(minxf);
                int maxx = (int)ceilf(maxxf);
                int miny = (int)floorf(minyf);
                int maxy = (int)ceilf(maxyf);
                if (minx < clipx0) minx = clipx0;
                if (miny < clipy0) miny = clipy0;
                if (maxx > clipx1) maxx = clipx1;
                if (maxy > clipy1) maxy = clipy1;
                if (minx >= maxx || miny >= maxy) continue;

                Edge e0, e1, e2;
                setup_edge(e0, x1, y1, x2, y2); // opposite p0
                setup_edge(e1, x2, y2, x0, y0); // opposite p1
                setup_edge(e2, x0, y0, x1, y1); // opposite p2

                const float px0 = (float)minx + 0.5f;
                const float py0 = (float)miny + 0.5f;
                float r0 = edge_eval(e0, px0, py0);
                float r1 = edge_eval(e1, px0, py0);
                float r2 = edge_eval(e2, px0, py0);
                // e(px,py) = dx*(py-ay) - dy*(px-ax): d/dpx = -dy, d/dpy = dx
                const float d0x = -e0.dy, d0y = e0.dx;
                const float d1x = -e1.dy, d1y = e1.dx;
                const float d2x = -e2.dy, d2y = e2.dx;

                const uint32_t c0 = p0->col, c1 = p1->col, c2 = p2->col;
                const bool const_col = (c0 == c1) && (c1 == c2);
                const bool const_uv = (p0->uv.x == p1->uv.x) && (p1->uv.x == p2->uv.x) &&
                                      (p0->uv.y == p1->uv.y) && (p1->uv.y == p2->uv.y);
                uint32_t const_alpha = 255;
                if (const_uv) {
                    int sxi = clampi((int)(p0->uv.x * (float)aw), 0, aw_m1);
                    int syi = clampi((int)(p0->uv.y * (float)ah), 0, ah_m1);
                    const_alpha = atlas[((size_t)syi * (size_t)aw + (size_t)sxi) * 4u + 3u];
                }

                if (const_col && const_uv) {
                    // Solid fill fast path: sample the atlas once.
                    int sxi = clampi((int)(p0->uv.x * (float)aw), 0, aw_m1);
                    int syi = clampi((int)(p0->uv.y * (float)ah), 0, ah_m1);
                    const uint8_t* tp = atlas + ((size_t)syi * (size_t)aw + (size_t)sxi) * 4u;
                    uint32_t vr = (c0 >> IM_COL32_R_SHIFT) & 0xFFu;
                    uint32_t vg = (c0 >> IM_COL32_G_SHIFT) & 0xFFu;
                    uint32_t vb = (c0 >> IM_COL32_B_SHIFT) & 0xFFu;
                    uint32_t va = (c0 >> IM_COL32_A_SHIFT) & 0xFFu;
                    uint32_t sr = (vr * tp[0] + 127u) / 255u;
                    uint32_t sg = (vg * tp[1] + 127u) / 255u;
                    uint32_t sb = (vb * tp[2] + 127u) / 255u;
                    uint32_t sa = (va * tp[3] + 127u) / 255u;
                    if (sa == 0) continue;

                    for (int py = miny; py < maxy; py++) {
                        float w0 = r0, w1 = r1, w2 = r2;
                        uint8_t* dst = fb + ((size_t)(fbh - 1 - py) * (size_t)fbw + (size_t)minx) * 4u;
                        for (int px = minx; px < maxx; px++, dst += 4) {
                            if (edge_inside(w0, e0) && edge_inside(w1, e1) && edge_inside(w2, e2))
                                blend_px(dst, sr, sg, sb, sa);
                            w0 += d0x; w1 += d1x; w2 += d2x;
                        }
                        r0 += d0y; r1 += d1y; r2 += d2y;
                    }
                    continue;
                }

                // General path: interpolate uv and vertex colour.
                const float u0 = p0->uv.x, v0 = p0->uv.y;
                const float u1 = p1->uv.x, v1 = p1->uv.y;
                const float u2 = p2->uv.x, v2 = p2->uv.y;
                const float cr0 = (float)((c0 >> IM_COL32_R_SHIFT) & 0xFFu);
                const float cg0 = (float)((c0 >> IM_COL32_G_SHIFT) & 0xFFu);
                const float cb0 = (float)((c0 >> IM_COL32_B_SHIFT) & 0xFFu);
                const float ca0 = (float)((c0 >> IM_COL32_A_SHIFT) & 0xFFu);
                const float cr1 = (float)((c1 >> IM_COL32_R_SHIFT) & 0xFFu);
                const float cg1 = (float)((c1 >> IM_COL32_G_SHIFT) & 0xFFu);
                const float cb1 = (float)((c1 >> IM_COL32_B_SHIFT) & 0xFFu);
                const float ca1 = (float)((c1 >> IM_COL32_A_SHIFT) & 0xFFu);
                const float cr2 = (float)((c2 >> IM_COL32_R_SHIFT) & 0xFFu);
                const float cg2 = (float)((c2 >> IM_COL32_G_SHIFT) & 0xFFu);
                const float cb2 = (float)((c2 >> IM_COL32_B_SHIFT) & 0xFFu);
                const float ca2 = (float)((c2 >> IM_COL32_A_SHIFT) & 0xFFu);

                // Per-pixel increments (barycentric weights change by edge derivative / area).
                const float dux = (d0x * u0 + d1x * u1 + d2x * u2) * inv_area;
                const float dvy = (d0y * v0 + d1y * v1 + d2y * v2) * inv_area;
                const float dvx = (d0x * v0 + d1x * v1 + d2x * v2) * inv_area;
                const float duy = (d0y * u0 + d1y * u1 + d2y * u2) * inv_area;
                const float drx = (d0x * cr0 + d1x * cr1 + d2x * cr2) * inv_area;
                const float dgx = (d0x * cg0 + d1x * cg1 + d2x * cg2) * inv_area;
                const float dbx = (d0x * cb0 + d1x * cb1 + d2x * cb2) * inv_area;
                const float dax = (d0x * ca0 + d1x * ca1 + d2x * ca2) * inv_area;
                const float dry = (d0y * cr0 + d1y * cr1 + d2y * cr2) * inv_area;
                const float dgy = (d0y * cg0 + d1y * cg1 + d2y * cg2) * inv_area;
                const float dby = (d0y * cb0 + d1y * cb1 + d2y * cb2) * inv_area;
                const float day = (d0y * ca0 + d1y * ca1 + d2y * ca2) * inv_area;

                float w0r = r0 * inv_area, w1r = r1 * inv_area, w2r = r2 * inv_area;
                float ur = w0r * u0 + w1r * u1 + w2r * u2;
                float vr = w0r * v0 + w1r * v1 + w2r * v2;
                float rr = w0r * cr0 + w1r * cr1 + w2r * cr2;
                float gr = w0r * cg0 + w1r * cg1 + w2r * cg2;
                float br = w0r * cb0 + w1r * cb1 + w2r * cb2;
                float ar = w0r * ca0 + w1r * ca1 + w2r * ca2;

                for (int py = miny; py < maxy; py++) {
                    float w0 = r0, w1 = r1, w2 = r2;
                    float u = ur, v = vr, r = rr, g = gr, b = br, al = ar;
                    uint8_t* dst = fb + ((size_t)(fbh - 1 - py) * (size_t)fbw + (size_t)minx) * 4u;
                    for (int px = minx; px < maxx; px++, dst += 4) {
                        if (edge_inside(w0, e0) && edge_inside(w1, e1) && edge_inside(w2, e2)) {
                            uint32_t alpha = const_uv ? const_alpha : atlas_alpha_bilinear(atlas, aw, ah, u, v);
                            uint32_t sr = (uint32_t)(r + 0.5f);
                            uint32_t sg = (uint32_t)(g + 0.5f);
                            uint32_t sb = (uint32_t)(b + 0.5f);
                            uint32_t sa = (uint32_t)(al * (float)alpha * (1.0f / 255.0f) + 0.5f);
                            if (sr > 255u) sr = 255u;
                            if (sg > 255u) sg = 255u;
                            if (sb > 255u) sb = 255u;
                            if (sa > 255u) sa = 255u;
                            blend_px(dst, sr, sg, sb, sa);
                        }
                        w0 += d0x; w1 += d1x; w2 += d2x;
                        u += dux; v += dvx; r += drx; g += dgx; b += dbx; al += dax;
                    }
                    r0 += d0y; r1 += d1y; r2 += d2y;
                    ur += duy; vr += dvy; rr += dry; gr += dgy; br += dby; ar += day;
                }
            }
        }
    }
}
