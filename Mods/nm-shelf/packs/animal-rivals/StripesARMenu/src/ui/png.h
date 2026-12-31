/*
 * png.h - saves a picture as a PNG file, without any library.
 */
#pragma once
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <vector>

typedef std::vector<uint8_t> PngBytes;

static inline void png_number(PngBytes &out, uint32_t v) {
    for (int i = 24; i >= 0; i -= 8) out.push_back((uint8_t)(v >> i));
}

/* A part of the file: its size, its name, what is in it, and a checksum. */
static inline void png_part(PngBytes &out, const char *name, const PngBytes &data) {
    png_number(out, (uint32_t)data.size());
    const size_t start = out.size();
    out.insert(out.end(), name, name + 4);
    out.insert(out.end(), data.begin(), data.end());
    uint32_t sum = 0xFFFFFFFFu;
    for (size_t i = start; i < out.size(); i++) {
        sum ^= out[i];
        for (int k = 0; k < 8; k++) sum = sum & 1u ? sum >> 1 ^ 0xEDB88320u : sum >> 1;
    }
    png_number(out, ~sum);
}

/* Deflate with the fixed codes: bytes that were there before become "go back so far and copy so many". */
struct PngPacker {
    PngBytes out;
    uint32_t hold = 0;
    int count = 0;
    void bits(uint32_t v, int n) {
        hold |= v << count;
        for (count += n; count >= 8; count -= 8, hold >>= 8) out.push_back((uint8_t)hold);
    }
    void code(uint32_t v, int n) { /* these go in the other way around */
        uint32_t turned = 0;
        for (int i = 0; i < n; i++) turned |= (v >> i & 1u) << (n - 1 - i);
        bits(turned, n);
    }
    void symbol(uint32_t s) {
        if (s < 144) code(0x30 + s, 8);
        else if (s < 256) code(0x190 + s - 144, 9);
        else if (s < 280) code(s - 256, 7);
        else code(0xC0 + s - 280, 8);
    }
    static int log2_of(uint32_t v) {
        int n = 0;
        while (v >>= 1) n++;
        return n;
    }
    void copy(uint32_t length, uint32_t back) {
        const uint32_t n = length - 3, d = back - 1;
        const int more = length == 258 || n < 8 ? 0 : log2_of(n) - 2, far = d < 4 ? 0 : log2_of(d) - 1;
        symbol(length == 258 ? 285 : 257 + 4 * (uint32_t)more + (n >> more));
        bits(n & ((1u << more) - 1u), more);
        code(2 * (uint32_t)far + (d >> far), 5);
        bits(d & ((1u << far) - 1u), far);
    }
    void pack(const PngBytes &in) {
        std::vector<int> last(1u << 15, -1);
        out = {0x78, 0x01};
        bits(1, 1);
        bits(1, 2);
        const int size = (int)in.size();
        for (int i = 0; i < size;) {
            int length = 0, from = -1;
            if (i + 3 <= size) {
                const uint32_t key = ((uint32_t)in[(size_t)i] | (uint32_t)in[(size_t)i + 1] << 8 | (uint32_t)in[(size_t)i + 2] << 16) * 2654435761u >> 17;
                from = last[key];
                last[key] = i;
                if (from >= 0 && i - from <= 32768)
                    while (length < 258 && i + length < size && in[(size_t)(from + length)] == in[(size_t)(i + length)]) length++;
            }
            if (length >= 3) copy((uint32_t)length, (uint32_t)(i - from)), i += length;
            else symbol(in[(size_t)i++]);
        }
        symbol(256);
        bits(0, 7);
        uint32_t a = 1, b = 0;
        for (uint8_t v : in) a = (a + v) % 65521u, b = (b + a) % 65521u;
        png_number(out, b << 16 | a);
    }
};

/* rgb: width * height * 3 bytes, the top row first. */
static inline bool png_save(const char *path, const uint8_t *rgb, int width, int height) {
    const int line = width * 3;
    PngBytes rows, kept, now((size_t)line);
    for (int y = 0; y < height; y++) { /* every byte as the difference to the one on its left or above it, whichever is smaller */
        const uint8_t *row = rgb + (size_t)y * (size_t)line;
        int best = 0;
        long least = 0;
        for (int kind = 1; kind <= 2; kind++) {
            long sum = 0;
            for (int i = 0; i < line; i++) {
                const uint8_t before = kind == 1 ? (i >= 3 ? row[i - 3] : (uint8_t)0) : (y > 0 ? row[i - line] : (uint8_t)0);
                now[(size_t)i] = (uint8_t)(row[i] - before);
                sum += abs((int8_t)now[(size_t)i]);
            }
            if (best && sum >= least) continue;
            best = kind;
            least = sum;
            kept = now;
        }
        rows.push_back((uint8_t)best);
        rows.insert(rows.end(), kept.begin(), kept.end());
    }
    PngPacker packer;
    packer.pack(rows);
    PngBytes head, file = {0x89, 'P', 'N', 'G', '\r', '\n', 0x1A, '\n'};
    png_number(head, (uint32_t)width);
    png_number(head, (uint32_t)height);
    head.insert(head.end(), {8, 2, 0, 0, 0}); /* 8 bits for red, green and blue each */
    png_part(file, "IHDR", head);
    png_part(file, "IDAT", packer.out);
    png_part(file, "IEND", PngBytes());
    FILE *f = fopen(path, "wb");
    if (!f) return false;
    const bool ok = fwrite(file.data(), 1, file.size(), f) == file.size();
    return fclose(f) == 0 && ok;
}
