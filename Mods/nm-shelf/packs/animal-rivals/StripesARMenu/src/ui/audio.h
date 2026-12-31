/*
 * audio.h - sends the menu's sounds to the speakers, on Windows and Android.
 *
 *   mr_audio_start()   once, at the start. Without speakers the menu is just silent
 *   mr_audio_stop()    before your code is unloaded
 *
 * Android needs version 8 or newer, and -laaudio when linking. With STRIPES_NO_AUDIO
 * defined, or on anything else, get the sounds from stripes::MixSound.
 */
#pragma once
#include "sound.h"

#if defined(STRIPES_NO_AUDIO)
static inline void mr_audio_start(void) { mr_sound_init(); }
static inline void mr_audio_stop(void) {}

#elif defined(_WIN32)
#ifndef NOMINMAX
#define NOMINMAX
#endif
#include <windows.h>
#include <mmdeviceapi.h>
#include <audioclient.h>
#pragma comment(lib, "ole32.lib")

static HANDLE g_audio_thread, g_audio_quit;

template <class T> static inline void mr_let_go(T *&p) {
    if (p) p->Release();
    p = nullptr;
}

/* Plays until the speakers go away, or until it is told to stop. */
static inline void mr_audio_play(HANDLE more) {
    IMMDeviceEnumerator *all = nullptr;
    IMMDevice *speakers = nullptr;
    IAudioClient *client = nullptr;
    IAudioRenderClient *render = nullptr;
    UINT32 size = 0, waiting = 0;
    WAVEFORMATEX f = {};
    f.wFormatTag = 3; /* floats */
    f.nChannels = 2;
    f.nSamplesPerSec = MR_RATE;
    f.wBitsPerSample = 32;
    f.nBlockAlign = 8;
    f.nAvgBytesPerSec = MR_RATE * 8;
    const DWORD flags = AUDCLNT_STREAMFLAGS_EVENTCALLBACK | AUDCLNT_STREAMFLAGS_AUTOCONVERTPCM | AUDCLNT_STREAMFLAGS_SRC_DEFAULT_QUALITY;
    if (SUCCEEDED(CoCreateInstance(__uuidof(MMDeviceEnumerator), nullptr, CLSCTX_ALL, __uuidof(IMMDeviceEnumerator), (void **)&all)) &&
        SUCCEEDED(all->GetDefaultAudioEndpoint(eRender, eConsole, &speakers)) &&
        SUCCEEDED(speakers->Activate(__uuidof(IAudioClient), CLSCTX_ALL, nullptr, (void **)&client)) &&
        SUCCEEDED(client->Initialize(AUDCLNT_SHAREMODE_SHARED, flags, 0, 0, &f, nullptr)) && SUCCEEDED(client->SetEventHandle(more)) &&
        SUCCEEDED(client->GetBufferSize(&size)) && SUCCEEDED(client->GetService(__uuidof(IAudioRenderClient), (void **)&render)) &&
        SUCCEEDED(client->Start())) {
        const HANDLE either[2] = {g_audio_quit, more};
        ULONGLONG heard = GetTickCount64(), checked = heard;
        while (WaitForMultipleObjects(2, either, FALSE, 1000) == WAIT_OBJECT_0 + 1) {
            BYTE *out;
            if (FAILED(client->GetCurrentPadding(&waiting))) break;
            if (waiting < size) {
                if (FAILED(render->GetBuffer(size - waiting, &out))) break;
                mr_sound_mix((float *)out, (int)(size - waiting));
                render->ReleaseBuffer(size - waiting, 0);
            }
            const ULONGLONG now = GetTickCount64();
            if (mr_sound_busy()) heard = now;
            if (now - heard > 10000) { /* quiet for a while: let the speakers rest */
                client->Stop();
                while (!mr_sound_busy() && WaitForSingleObject(g_audio_quit, 10) == WAIT_TIMEOUT) {}
                heard = GetTickCount64();
                if (FAILED(client->Start())) break;
            }
            if (now - checked > 1500) { /* follow the person to other speakers */
                checked = now;
                IMMDevice *best = nullptr;
                LPWSTR a = nullptr, b = nullptr;
                const bool same = FAILED(all->GetDefaultAudioEndpoint(eRender, eConsole, &best)) || FAILED(best->GetId(&a)) ||
                                  FAILED(speakers->GetId(&b)) || wcscmp(a, b) == 0;
                CoTaskMemFree(a);
                CoTaskMemFree(b);
                mr_let_go(best);
                if (!same) break;
            }
        }
        client->Stop();
    }
    mr_let_go(render);
    mr_let_go(client);
    mr_let_go(speakers);
    mr_let_go(all);
}

static DWORD WINAPI mr_audio_loop(void *) {
    const HANDLE more = CreateEventA(nullptr, FALSE, FALSE, nullptr);
    if (SUCCEEDED(CoInitializeEx(nullptr, COINIT_MULTITHREADED))) {
        do mr_audio_play(more);
        while (WaitForSingleObject(g_audio_quit, 300) == WAIT_TIMEOUT); /* no speakers, or new ones: try again */
        CoUninitialize();
    }
    CloseHandle(more);
    return 0;
}

static inline void mr_audio_start(void) {
    if (g_audio_thread) return;
    mr_sound_init();
    g_audio_quit = CreateEventA(nullptr, TRUE, FALSE, nullptr);
    g_audio_thread = CreateThread(nullptr, 0, mr_audio_loop, nullptr, 0, nullptr);
    if (g_audio_thread) SetThreadPriority(g_audio_thread, THREAD_PRIORITY_HIGHEST); /* so a busy computer does not make it stutter */
}

static inline void mr_audio_stop(void) {
    if (!g_audio_thread) return;
    SetEvent(g_audio_quit);
    WaitForSingleObject(g_audio_thread, 2000);
    CloseHandle(g_audio_thread);
    CloseHandle(g_audio_quit);
    g_audio_thread = g_audio_quit = nullptr;
}

#elif defined(__ANDROID__)
#include <aaudio/AAudio.h>
#include <pthread.h>
#include <unistd.h>

static std::atomic<AAudioStream *> g_audio_stream;
static std::atomic<bool> g_audio_wanted;

static inline aaudio_data_callback_result_t mr_audio_more(AAudioStream *, void *, void *out, int32_t frames) {
    mr_sound_mix((float *)out, (int)frames);
    return AAUDIO_CALLBACK_RESULT_CONTINUE;
}
static inline void mr_audio_open(void);
static inline void *mr_audio_again(void *old) { /* Android does not let a stream be closed from its own callback */
    AAudioStream *stream = (AAudioStream *)old;
    if (g_audio_stream.compare_exchange_strong(stream, nullptr)) AAudioStream_close((AAudioStream *)old);
    usleep(300000);
    if (g_audio_wanted.load()) mr_audio_open();
    return nullptr;
}
static inline void mr_audio_lost(AAudioStream *stream, void *, aaudio_result_t) { /* headphones went in or out */
    pthread_t t;
    if (g_audio_wanted.load() && pthread_create(&t, nullptr, mr_audio_again, stream) == 0) pthread_detach(t);
}
static inline void mr_audio_open(void) {
    AAudioStreamBuilder *b = nullptr;
    AAudioStream *stream = nullptr;
    if (AAudio_createStreamBuilder(&b) != AAUDIO_OK) return;
    AAudioStreamBuilder_setFormat(b, AAUDIO_FORMAT_PCM_FLOAT);
    AAudioStreamBuilder_setChannelCount(b, 2);
    AAudioStreamBuilder_setSampleRate(b, MR_RATE);
    AAudioStreamBuilder_setPerformanceMode(b, AAUDIO_PERFORMANCE_MODE_LOW_LATENCY);
    AAudioStreamBuilder_setDataCallback(b, mr_audio_more, nullptr);
    AAudioStreamBuilder_setErrorCallback(b, mr_audio_lost, nullptr);
    if (AAudioStreamBuilder_openStream(b, &stream) == AAUDIO_OK) {
        AAudioStream_setBufferSizeInFrames(stream, AAudioStream_getFramesPerBurst(stream) * 2);
        g_audio_stream.store(stream);
        AAudioStream_requestStart(stream);
    }
    AAudioStreamBuilder_delete(b);
}
static inline void mr_audio_start(void) {
    if (g_audio_wanted.exchange(true)) return;
    mr_sound_init();
    mr_audio_open();
}
static inline void mr_audio_stop(void) {
    g_audio_wanted.store(false);
    if (AAudioStream *stream = g_audio_stream.exchange(nullptr)) {
        AAudioStream_requestStop(stream);
        AAudioStream_close(stream);
    }
}

#else
static inline void mr_audio_start(void) { mr_sound_init(); }
static inline void mr_audio_stop(void) {}
#endif
