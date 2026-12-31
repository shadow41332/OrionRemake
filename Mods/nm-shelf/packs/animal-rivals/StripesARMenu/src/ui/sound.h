/*
 * sound.h - the menu's sounds: soft, low and round, like a creamy keyboard.
 *
 * There are no sound files. Every sound is a few tones that die away and a puff
 * of soft noise, played in a small dark room. The numbers are in the table
 * below. They are worked out once, when the program starts.
 *
 *   mr_sound_init()                    once, before anything is played
 *   mr_sound(id, pitch, volume, pan)   play one. Call it from the thread that draws the menu
 *   mr_sound_mix(out, frames)          the next bit of sound: left and right floats, 48000 a second
 *
 * The menu calls mr_sound by itself. audio.h sends the result to the speakers
 * on Windows and Android. Anywhere else, call mr_sound_mix from your own audio code.
 */
#pragma once
#include <math.h>
#include <stdlib.h>
#include <string.h>
#include <atomic>

enum { MS_OPEN, MS_CLOSE, MS_HOVER, MS_PRESS, MS_RELEASE, MS_SLIDE, MS_LOCKED, MS_COUNT };
static constexpr int MR_KITS = 3, MR_RATE = 48000, MR_TONES = 8;

/* Times are in seconds. */
struct MrTone {
    float at;    /* when it starts */
    float hz;    /* its pitch */
    float bend;  /* how much higher it begins: 0.5 is half again, -0.2 starts lower */
    float in;    /* how long it takes to appear */
    float out;   /* how fast it dies away */
    float gain;
};
struct MrPuff { float at, low, high, in, out, gain; }; /* noise between low and high Hz */
struct MrRecipe {
    MrTone tone[MR_TONES];
    MrPuff puff[2];
    float warm;    /* pushes the sound into a soft limit, which makes it fuller */
    float soft;    /* everything above this many Hz is rolled off */
    float room;    /* how much of the room is heard */
    float tail;    /* how long the room rings */
    float level;   /* how loud it is, 0 to 1 */
    float seconds; /* the length */
};

/* ------------------------------ the sounds ------------------------------- */
static const MrRecipe MR_RECIPES[MR_KITS][MS_COUNT] = {
    { /* Creamy: a smooth, muted key */
        /* open */
        {{{0.0f, 306.8f, -0.05f, 0.0125f, 0.104f, 0.7f}, {0.046f, 460.2f, -0.045f, 0.0145f, 0.114f, 0.62f}, {0.1f, 690.3f, -0.04f, 0.0165f, 0.112f, 0.48f},
          {0.0f, 613.6f, -0.03f, 0.011f, 0.052f, 0.15f}, {0.1f, 1380.6f, -0.02f, 0.014f, 0.038f, 0.075f}, {0.0f, 767.0f, 0.03f, 0.0032f, 0.0066f, 0.2f},
          {0.0f, 1250.0f, 0.02f, 0.0028f, 0.0026f, 0.22f}, {0.1f, 1019.0f, 0.02f, 0.004f, 0.007f, 0.1f}},
         {{0.0f, 450.0f, 1400.0f, 0.0025f, 0.0035f, 0.07f}, {0.004f, 250.0f, 1000.0f, 0.08f, 0.07f, 0.13f}},
         1.2f, 2500.0f, 0.22f, 0.34f, 0.385f, 0.78f},
        /* close */
        {{{0.0f, 690.3f, 0.05f, 0.0075f, 0.056f, 0.56f}, {0.042f, 460.2f, 0.06f, 0.0085f, 0.07f, 0.82f}, {0.09f, 306.8f, 0.07f, 0.0095f, 0.08f, 0.97f},
          {0.09f, 613.6f, 0.055f, 0.0075f, 0.032f, 0.12f}, {0.0f, 1250.0f, 0.02f, 0.0027f, 0.0034f, 0.22f}, {0.092f, 466.5f, 0.05f, 0.0026f, 0.0125f, 0.38f},
          {0.092f, 767.0f, 0.035f, 0.0023f, 0.0066f, 0.74f}, {0.0925f, 1250.0f, 0.02f, 0.002f, 0.0032f, 0.55f}},
         {{0.0f, 450.0f, 1400.0f, 0.0025f, 0.0035f, 0.045f}, {0.092f, 450.0f, 1600.0f, 0.002f, 0.004f, 0.08f}},
         1.0f, 2400.0f, 0.17f, 0.26f, 0.32f, 0.58f},
        /* hover */
        {{{0.0002f, 621.7f, 0.067f, 0.0064f, 0.0074f, 0.31f}, {0.0f, 586.0f, 0.065f, 0.0051f, 0.0087f, 0.185f}, {0.0f, 670.3f, 0.064f, 0.0047f, 0.0053f, 0.3f},
          {0.0003f, 947.0f, 0.06f, 0.0035f, 0.0024f, 0.237f}, {0.0f, 466.1f, 0.078f, 0.0044f, 0.0035f, 0.156f}, {0.0f, 1154.9f, 0.049f, 0.0036f, 0.0029f, 0.116f}},
         {{0.0f, 450.0f, 1500.0f, 0.0042f, 0.004f, 0.201f}},
         0.8f, 2500.0f, 0.11f, 0.15f, 0.19f, 0.1f},
        /* press */
        {{{0.0f, 466.5f, 0.079f, 0.0027f, 0.0075f, 0.272f}, {0.0f, 619.0f, 0.082f, 0.0017f, 0.0053f, 0.089f}, {0.0162f, 767.0f, 0.087f, 0.0028f, 0.014f, 0.386f},
          {0.016f, 736.0f, 0.076f, 0.0028f, 0.0058f, 0.266f}, {0.0161f, 838.8f, 0.091f, 0.003f, 0.0048f, 0.192f}, {0.0162f, 1249.6f, 0.05f, 0.003f, 0.0045f, 0.645f},
          {0.0163f, 1018.8f, 0.045f, 0.0028f, 0.0045f, 0.116f}, {0.0162f, 1551.2f, 0.027f, 0.0024f, 0.004f, 0.4f}},
         {{0.0162f, 500.0f, 1700.0f, 0.0015f, 0.0056f, 0.272f}, {0.0f, 400.0f, 1400.0f, 0.0014f, 0.0061f, 0.052f}},
         1.2f, 3000.0f, 0.05f, 0.14f, 0.63f, 0.18f},
        /* release */
        {{{0.0011f, 937.8f, 0.09f, 0.0039f, 0.0086f, 0.28f}, {0.0f, 866.9f, 0.046f, 0.0027f, 0.0054f, 0.333f}, {0.0012f, 1005.8f, 0.066f, 0.0042f, 0.0042f, 0.375f},
          {0.0f, 1400.0f, 0.049f, 0.0043f, 0.0025f, 0.32f}, {0.0f, 617.4f, 0.065f, 0.0022f, 0.004f, 0.31f}, {0.0001f, 1753.7f, 0.036f, 0.0023f, 0.0042f, 0.136f}},
         {{0.0f, 600.0f, 1900.0f, 0.0023f, 0.0039f, 0.266f}},
         1.1f, 3000.0f, 0.06f, 0.12f, 0.239f, 0.12f},
        /* slide */
        {{{0.0f, 617.4f, 0.061f, 0.0084f, 0.0088f, 0.319f}, {0.0f, 577.1f, 0.071f, 0.009f, 0.0072f, -0.091f}, {0.0f, 674.2f, 0.072f, 0.0054f, 0.0043f, -0.149f},
          {0.0002f, 896.4f, 0.058f, 0.0051f, 0.0025f, 0.255f}, {0.0f, 441.2f, 0.078f, 0.0065f, 0.0043f, 0.241f}},
         {{0.0f, 400.0f, 1300.0f, 0.0053f, 0.0061f, 0.158f}},
         0.8f, 2300.0f, 0.12f, 0.17f, 0.144f, 0.1f},
        /* locked */
        {{{0.0f, 413.0f, 0.07f, 0.003f, 0.012f, 0.9f}, {0.0f, 574.0f, 0.05f, 0.003f, 0.0085f, 0.46f}, {0.0f, 672.0f, 0.04f, 0.003f, 0.006f, 0.28f},
          {0.094f, 347.0f, 0.07f, 0.003f, 0.0145f, 0.78f}, {0.094f, 482.0f, 0.05f, 0.003f, 0.01f, 0.36f}, {0.094f, 565.0f, 0.04f, 0.003f, 0.0075f, 0.2f}},
         {{0.0f, 300.0f, 900.0f, 0.002f, 0.008f, 0.22f}, {0.094f, 300.0f, 800.0f, 0.002f, 0.008f, 0.17f}},
         1.15f, 1500.0f, 0.08f, 0.12f, 0.328f, 0.24f},
    },
    { /* Thock: deeper and woodier */
        /* open */
        {{{0.0f, 233.1f, -0.045f, 0.0085f, 0.1f, 0.68f}, {0.05f, 349.2f, -0.04f, 0.0095f, 0.092f, 0.52f}, {0.105f, 466.2f, -0.035f, 0.011f, 0.104f, 0.45f},
          {0.0f, 385.0f, 0.06f, 0.0022f, 0.0085f, 0.36f}, {0.0f, 645.0f, 0.04f, 0.0019f, 0.005f, 0.4f}, {0.05f, 985.0f, 0.04f, 0.0024f, 0.007f, 0.14f},
          {0.105f, 1220.0f, 0.03f, 0.0026f, 0.007f, 0.13f}, {0.105f, 699.0f, -0.02f, 0.0085f, 0.042f, 0.11f}},
         {{0.0f, 260.0f, 1300.0f, 0.002f, 0.0075f, 0.28f}, {0.105f, 260.0f, 1200.0f, 0.003f, 0.01f, 0.12f}},
         1.45f, 2300.0f, 0.17f, 0.32f, 0.406f, 0.64f},
        /* close */
        {{{0.0f, 466.2f, 0.05f, 0.005f, 0.054f, 0.42f}, {0.044f, 349.2f, 0.06f, 0.0055f, 0.054f, 0.58f}, {0.094f, 233.1f, 0.085f, 0.0065f, 0.084f, 0.76f},
          {0.0f, 990.0f, 0.03f, 0.0022f, 0.0045f, 0.28f}, {0.095f, 371.0f, 0.1f, 0.0026f, 0.0125f, 0.4f}, {0.095f, 480.0f, 0.08f, 0.0024f, 0.0082f, 0.24f},
          {0.0952f, 650.0f, 0.06f, 0.0022f, 0.0066f, 0.29f}, {0.0954f, 992.0f, 0.04f, 0.0019f, 0.0036f, 0.26f}},
         {{0.0f, 260.0f, 1300.0f, 0.002f, 0.006f, 0.13f}, {0.095f, 230.0f, 1200.0f, 0.0022f, 0.0085f, 0.26f}},
         1.35f, 2100.0f, 0.14f, 0.25f, 0.457f, 0.48f},
        /* hover */
        {{{0.0005f, 436.9f, 0.098f, 0.0038f, 0.0099f, 0.521f}, {0.0f, 404.3f, 0.106f, 0.0034f, 0.007f, 0.154f}, {0.0006f, 482.9f, 0.097f, 0.0027f, 0.005f, 0.185f},
          {0.0f, 664.7f, 0.086f, 0.0023f, 0.0034f, 0.292f}, {0.0005f, 910.6f, 0.056f, 0.0019f, 0.0031f, 0.188f}},
         {{0.0f, 300.0f, 1300.0f, 0.0023f, 0.0055f, 0.205f}},
         1.0f, 2200.0f, 0.1f, 0.14f, 0.187f, 0.1f},
        /* press */
        {{{0.0f, 243.8f, 0.165f, 0.0045f, 0.0147f, 0.425f}, {0.0f, 288.8f, 0.149f, 0.0042f, 0.0129f, 0.3f}, {0.0f, 385.0f, 0.125f, 0.0038f, 0.0104f, 0.501f},
          {0.001f, 435.8f, 0.116f, 0.0036f, 0.0095f, 0.507f}, {0.0005f, 674.2f, 0.089f, 0.0031f, 0.0068f, 0.863f}, {0.0f, 1007.0f, 0.07f, 0.0027f, 0.0051f, 0.556f},
          {0.024f, 289.6f, 0.074f, 0.0029f, 0.0211f, 0.1f}, {0.0249f, 451.8f, 0.057f, 0.0025f, 0.0151f, 0.027f}},
         {{0.0f, 300.0f, 1946.0f, 0.0022f, 0.0055f, 0.45f}},
         0.98f, 2900.0f, 0.08f, 0.14f, 0.654f, 0.2f},
        /* release */
        {{{0.0006f, 326.1f, 0.06f, 0.0025f, 0.007f, 0.093f}, {0.0f, 531.5f, 0.06f, 0.0025f, 0.0058f, 0.621f}, {0.0f, 569.1f, 0.06f, 0.0025f, 0.0082f, 0.75f},
          {0.0f, 641.7f, 0.06f, 0.0025f, 0.0059f, 0.32f}, {0.0f, 873.6f, 0.06f, 0.0025f, 0.0036f, 0.777f}, {0.0f, 1048.0f, 0.06f, 0.0025f, 0.0033f, 0.42f},
          {0.0004f, 1406.4f, 0.06f, 0.0025f, 0.0029f, 0.356f}},
         {{0.0f, 450.0f, 1800.0f, 0.0016f, 0.0045f, 0.3f}},
         1.1f, 2300.0f, 0.07f, 0.12f, 0.282f, 0.13f},
        /* slide */
        {{{0.0f, 345.7f, 0.181f, 0.0054f, 0.0083f, 0.635f}, {0.0014f, 462.5f, 0.152f, 0.0049f, 0.0057f, 0.15f}, {0.0023f, 511.2f, 0.143f, 0.0047f, 0.005f, 0.3f},
          {0.0004f, 600.6f, 0.13f, 0.0045f, 0.0041f, 1.153f}, {0.0005f, 985.1f, 0.097f, 0.0038f, 0.0022f, 0.451f}},
         {{0.0f, 300.0f, 1212.0f, 0.0026f, 0.0035f, 0.5f}},
         0.95f, 2200.0f, 0.096f, 0.16f, 0.171f, 0.1f},
        /* locked */
        {{{0.0f, 364.9f, 0.125f, 0.0034f, 0.0112f, 0.371f}, {0.0008f, 336.1f, 0.118f, 0.0028f, 0.0048f, 0.262f}, {0.0002f, 401.8f, 0.12f, 0.0034f, 0.0051f, 0.29f},
          {0.0f, 559.5f, 0.093f, 0.0027f, 0.004f, 0.185f}, {0.1f, 291.9f, 0.125f, 0.0039f, 0.0129f, 0.371f}, {0.1009f, 268.9f, 0.118f, 0.0032f, 0.0055f, 0.262f},
          {0.1002f, 321.4f, 0.12f, 0.0039f, 0.0059f, 0.29f}, {0.1f, 447.6f, 0.093f, 0.0031f, 0.0046f, 0.185f}},
         {{0.0f, 250.0f, 900.0f, 0.0022f, 0.0074f, 0.195f}, {0.1f, 200.0f, 720.0f, 0.0025f, 0.0085f, 0.195f}},
         1.4f, 1300.0f, 0.12f, 0.16f, 0.406f, 0.25f},
    },
    { /* Bubble: round little pops */
        /* open */
        {{{0.0f, 523.8f, -0.42f, 0.006f, 0.06f, 0.55f}, {0.01f, 796.2f, -0.36f, 0.006f, 0.026f, 0.13f}, {0.062f, 698.4f, -0.42f, 0.006f, 0.06f, 0.48f},
          {0.072f, 1061.6f, -0.36f, 0.006f, 0.024f, 0.1f}, {0.124f, 873.0f, -0.42f, 0.006f, 0.1073f, 0.4f}, {0.134f, 1327.0f, -0.36f, 0.006f, 0.026f, 0.08f},
          {0.0f, 349.2f, -0.1f, 0.008f, 0.11f, 0.18f}, {0.124f, 523.8f, -0.1f, 0.01f, 0.1356f, 0.14f}},
         {{0.0f, 500.0f, 1800.0f, 0.0025f, 0.005f, 0.06f}, {0.124f, 600.0f, 2000.0f, 0.003f, 0.006f, 0.04f}},
         1.0f, 2800.0f, 0.22f, 0.36f, 0.343f, 0.72f},
        /* close */
        {{{0.0f, 873.0f, -0.42f, 0.005f, 0.036f, 0.4f}, {0.01f, 1327.0f, -0.36f, 0.005f, 0.015f, 0.08f}, {0.054f, 698.4f, -0.42f, 0.005f, 0.04f, 0.48f},
          {0.064f, 1061.6f, -0.36f, 0.005f, 0.016f, 0.1f}, {0.106f, 523.8f, -0.42f, 0.0055f, 0.06f, 0.6f}, {0.118f, 796.2f, -0.36f, 0.006f, 0.022f, 0.13f},
          {0.106f, 349.2f, -0.1f, 0.006f, 0.08f, 0.26f}},
         {{0.0f, 500.0f, 1700.0f, 0.0025f, 0.005f, 0.05f}, {0.106f, 400.0f, 1400.0f, 0.003f, 0.007f, 0.05f}},
         1.0f, 2400.0f, 0.18f, 0.3f, 0.338f, 0.44f},
        /* hover */
        {{{0.0f, 883.9f, -0.52f, 0.0038f, 0.0104f, 0.324f}, {0.0016f, 1226.0f, -0.366f, 0.0043f, 0.0041f, 0.12f}, {0.0003f, 598.4f, -0.282f, 0.0037f, 0.0038f, 0.28f},
          {0.0012f, 1035.9f, -0.351f, 0.0037f, 0.0063f, 0.073f}},
         {{0.0f, 550.0f, 1700.0f, 0.0021f, 0.0035f, 0.093f}},
         0.8f, 2600.0f, 0.1f, 0.14f, 0.145f, 0.1f},
        /* press */
        {{{0.0f, 498.1f, -0.32f, 0.0022f, 0.0099f, 0.211f}, {0.0098f, 703.0f, -0.473f, 0.0024f, 0.0125f, 0.742f}, {0.0131f, 1023.6f, -0.415f, 0.0027f, 0.005f, 0.153f},
          {0.0099f, 468.4f, -0.315f, 0.0031f, 0.0069f, 0.128f}, {0.0175f, 1339.7f, -0.381f, 0.0026f, 0.0065f, 0.324f}},
         {{0.01f, 450.0f, 1700.0f, 0.0019f, 0.0055f, 0.135f}, {0.0f, 450.0f, 1700.0f, 0.0015f, 0.003f, 0.059f}},
         1.1f, 3000.0f, 0.06f, 0.15f, 0.488f, 0.18f},
        /* release */
        {{{0.0003f, 1064.1f, -0.52f, 0.0026f, 0.0097f, 0.475f}, {0.0031f, 1489.0f, -0.383f, 0.003f, 0.0064f, 0.133f}, {0.0f, 696.4f, -0.307f, 0.0028f, 0.0059f, 0.256f},
          {0.0021f, 1240.1f, -0.356f, 0.0026f, 0.0033f, 0.081f}},
         {{0.0f, 700.0f, 2100.0f, 0.0015f, 0.0038f, 0.084f}},
         1.0f, 3000.0f, 0.1f, 0.13f, 0.227f, 0.12f},
        /* slide */
        {{{0.0006f, 698.7f, -0.407f, 0.0065f, 0.0082f, 0.31f}, {0.0025f, 1026.0f, -0.356f, 0.0041f, 0.0045f, 0.087f}, {0.0f, 499.8f, -0.263f, 0.0041f, 0.004f, 0.31f},
          {0.002f, 851.1f, -0.329f, 0.004f, 0.004f, 0.092f}},
         {{0.0f, 450.0f, 1500.0f, 0.0026f, 0.0054f, 0.096f}},
         0.8f, 2600.0f, 0.11f, 0.16f, 0.15f, 0.1f},
        /* locked */
        {{{0.0002f, 431.8f, -0.372f, 0.0033f, 0.0111f, 0.697f}, {0.0027f, 640.6f, -0.315f, 0.0042f, 0.0085f, 0.136f}, {0.0f, 323.2f, -0.205f, 0.0037f, 0.0107f, 0.101f},
          {0.1002f, 345.4f, -0.372f, 0.0038f, 0.0128f, 0.697f}, {0.1031f, 512.5f, -0.315f, 0.0048f, 0.0098f, 0.136f}, {0.1f, 258.5f, -0.205f, 0.0043f, 0.0123f, 0.101f}},
         {{0.0f, 300.0f, 1000.0f, 0.0028f, 0.0062f, 0.091f}, {0.1f, 240.0f, 800.0f, 0.0032f, 0.0071f, 0.091f}},
         1.0f, 1700.0f, 0.12f, 0.16f, 0.387f, 0.25f},
    },
};

/* ----------------------------- making them -------------------------------- */
/* Fades in along half a cosine, then dies away. */
struct MrFade {
    float at, in, now, keep; /* at and in are counted in samples */
    void setup(float in_, float out) {
        at = 0.0f;
        in = in_ * (float)MR_RATE;
        now = 1.0f;
        keep = expf(-1.0f / (out * (float)MR_RATE));
    }
    float next(void) {
        const float was = at;
        at += 1.0f;
        if (was < in - 0.01f) return 0.5f - 0.5f * cosf(3.14159265f * was / in);
        now *= keep;
        return now;
    }
};

/* Two of these in a row take 24 dB off for every octave above the cut. */
struct MrLowpass {
    float b0, b1, a1, a2, z1, z2;
    void setup(float hz) {
        const float w = 6.2831853f * hz / (float)MR_RATE, c = cosf(w), alpha = sinf(w) * 0.70710678f, a0 = 1.0f + alpha;
        b1 = (1.0f - c) / a0;
        b0 = b1 * 0.5f;
        a1 = -2.0f * c / a0;
        a2 = (1.0f - alpha) / a0;
        z1 = z2 = 0.0f;
    }
    float next(float x) {
        const float y = b0 * x + z1;
        z1 = b1 * x - a1 * y + z2;
        z2 = b0 * x - a2 * y;
        return y;
    }
};

/* A few echoes that feed back into each other, darker every time around. */
struct MrRoom {
    float line[4][1700], dark[4], keep[4];
    int length[4], at[4];
    void setup(int side, float tail) {
        static const int lengths[2][4] = {{1117, 1277, 1423, 1607}, {1151, 1303, 1459, 1657}};
        memset(this, 0, sizeof(*this));
        for (int i = 0; i < 4; i++) {
            length[i] = lengths[side][i];
            keep[i] = powf(0.001f, (float)length[i] / ((float)MR_RATE * tail));
        }
    }
    float next(float x) {
        float got[4], sum = 0.0f;
        for (int i = 0; i < 4; i++) sum += got[i] = line[i][at[i]];
        for (int i = 0; i < 4; i++) {
            dark[i] += 0.35f * ((got[i] - 0.5f * sum) * keep[i] - dark[i]);
            line[i][at[i]] = x + dark[i];
            at[i] = (at[i] + 1) % length[i];
        }
        return sum * 0.5f;
    }
};

struct MrWave { float *data; int frames; };
static MrWave g_waves[MR_KITS][MS_COUNT];

static inline MrWave mr_sound_make(const MrRecipe &r) {
    MrWave w = {nullptr, (int)(r.seconds * (float)MR_RATE)};
    w.data = (float *)malloc((size_t)w.frames * 2 * sizeof(float));
    MrRoom *room = (MrRoom *)malloc(2 * sizeof(MrRoom));
    if (!w.data || !room) {
        free(w.data);
        free(room);
        return MrWave{nullptr, 0};
    }
    MrFade fade[MR_TONES], puff_fade[2];
    MrLowpass soft[2], puff_soft[2][2];
    float turn[MR_TONES] = {}, bend[MR_TONES], bend_keep[MR_TONES], puff_low[2] = {}, puff_cut[2], loudest = 0.0f;
    for (int n = 0; n < MR_TONES; n++) {
        if (r.tone[n].gain == 0.0f) continue;
        fade[n].setup(r.tone[n].in, r.tone[n].out);
        bend[n] = r.tone[n].bend;
        bend_keep[n] = expf(-4.0f / (r.tone[n].out * (float)MR_RATE)); /* the pitch settles in a quarter of the time */
    }
    for (int n = 0; n < 2; n++) {
        soft[n].setup(r.soft);
        room[n].setup(n, r.tail);
        if (r.puff[n].gain == 0.0f) continue;
        puff_fade[n].setup(r.puff[n].in, r.puff[n].out);
        puff_soft[n][0].setup(r.puff[n].high);
        puff_soft[n][1].setup(r.puff[n].high);
        puff_cut[n] = 1.0f - expf(-6.2831853f * r.puff[n].low / (float)MR_RATE);
    }
    unsigned int random = 2463534242u;

    for (int i = 0; i < w.frames; i++) {
        float x = 0.0f;
        for (int n = 0; n < MR_TONES; n++) {
            const MrTone &t = r.tone[n];
            if (t.gain == 0.0f || (float)i < t.at * (float)MR_RATE - 0.01f) continue;
            x += t.gain * fade[n].next() * sinf(6.2831853f * turn[n]);
            turn[n] += t.hz * (1.0f + bend[n]) / (float)MR_RATE;
            turn[n] -= floorf(turn[n]);
            bend[n] *= bend_keep[n];
        }
        random ^= random << 13;
        random ^= random >> 17;
        random ^= random << 5;
        const float noise = (float)random * (2.0f / 4294967296.0f) - 1.0f;
        for (int n = 0; n < 2; n++) {
            const MrPuff &p = r.puff[n];
            if (p.gain == 0.0f || (float)i < p.at * (float)MR_RATE - 0.01f) continue;
            const float y = puff_soft[n][1].next(puff_soft[n][0].next(noise));
            puff_low[n] += puff_cut[n] * (y - puff_low[n]);
            x += p.gain * 3.0f * puff_fade[n].next() * (y - puff_low[n]);
        }
        x = soft[1].next(soft[0].next(tanhf(x * r.warm) / r.warm));
        for (int side = 0; side < 2; side++) {
            const float y = x + r.room * room[side].next(x);
            w.data[i * 2 + side] = y;
            loudest = fmaxf(loudest, fabsf(y));
        }
    }
    free(room);

    /* The right loudness, and an end without a click. */
    const int fade_out = MR_RATE / 100 < w.frames ? MR_RATE / 100 : w.frames;
    for (int i = 0; i < w.frames; i++) {
        const int left = w.frames - 1 - i;
        const float g = r.level / fmaxf(loudest, 1e-6f) * (left < fade_out ? 0.5f - 0.5f * cosf(3.14159265f * (float)left / (float)fade_out) : 1.0f);
        w.data[i * 2] *= g;
        w.data[i * 2 + 1] *= g;
    }
    return w;
}

static inline void mr_sound_init(void) {
    for (int kit = 0; kit < MR_KITS; kit++)
        for (int id = 0; id < MS_COUNT; id++)
            if (!g_waves[kit][id].data) g_waves[kit][id] = mr_sound_make(MR_RECIPES[kit][id]);
}

/* ------------------------------ playing them ------------------------------ */
struct MrPlay { const MrWave *wave; float pitch, left, right; };
struct MrVoice { const MrWave *wave; double at; float pitch, left, right; };

static struct {
    MrPlay play[64];
    std::atomic<unsigned int> written, taken; /* the drawing thread writes, the audio thread takes */
    MrVoice voice[24];
    int kit = 0;
    float volume = 0.5f;
} g_sound;

/* pitch 1 is as it was made, volume 1 is full, pan runs from -1 on the left to 1 on the right. */
static inline void mr_sound(int id, float pitch = 1.0f, float volume = 1.0f, float pan = 0.0f) {
    const unsigned int n = g_sound.written.load(std::memory_order_relaxed);
    if (g_sound.kit < 0 || g_sound.kit >= MR_KITS || g_sound.volume <= 0.0f) return;
    if (n - g_sound.taken.load(std::memory_order_acquire) >= 64) return;
    const float v = volume * g_sound.volume;
    g_sound.play[n % 64] = {&g_waves[g_sound.kit][id], pitch, v * (1.0f - 0.35f * fmaxf(pan, 0.0f)), v * (1.0f + 0.35f * fminf(pan, 0.0f))};
    g_sound.written.store(n + 1, std::memory_order_release);
}

/* True while something is playing or waiting to be played. Call it from the audio thread. */
static inline bool mr_sound_busy(void) {
    if (g_sound.written.load(std::memory_order_acquire) != g_sound.taken.load(std::memory_order_relaxed)) return true;
    for (const MrVoice &v : g_sound.voice)
        if (v.wave) return true;
    return false;
}

static inline void mr_sound_mix(float *out, int frames) {
    memset(out, 0, (size_t)frames * 2 * sizeof(float));
    const unsigned int written = g_sound.written.load(std::memory_order_acquire);
    unsigned int n = g_sound.taken.load(std::memory_order_relaxed);
    if (written - n > 12) n = written - 1; /* nobody was listening for a while: only play the newest */
    for (; n != written; n++) {
        const MrPlay &p = g_sound.play[n % 64];
        for (MrVoice &v : g_sound.voice) {
            if (v.wave) continue;
            if (p.wave->data) v = {p.wave, 0.0, p.pitch, p.left, p.right};
            break;
        }
    }
    g_sound.taken.store(n, std::memory_order_release);

    for (MrVoice &v : g_sound.voice) {
        for (int i = 0; v.wave && i < frames; i++) {
            const int k = (int)v.at;
            if (k + 1 >= v.wave->frames) {
                v.wave = nullptr;
                break;
            }
            const float f = (float)(v.at - (double)k), *s = v.wave->data + k * 2;
            out[i * 2] += (s[0] + (s[2] - s[0]) * f) * v.left;
            out[i * 2 + 1] += (s[1] + (s[3] - s[1]) * f) * v.right;
            v.at += (double)v.pitch;
        }
    }
    /* Many sounds at once get squeezed instead of cut off. */
    for (int i = 0; i < frames * 2; i++) {
        const float x = out[i] < -3.0f ? -3.0f : (out[i] > 3.0f ? 3.0f : out[i]);
        out[i] = x * (27.0f + x * x) / (27.0f + 9.0f * x * x);
    }
}
