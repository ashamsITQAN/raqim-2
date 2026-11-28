/*
 * Raqim's interface to dr_flac, for reading a FLAC source.
 *
 * dr_flac asks for the bytes it needs. The three imports below answer from the
 * file the page was given, so a long surah is never held in memory whole.
 */
#include <stdlib.h>

#define DR_FLAC_IMPLEMENTATION
#define DR_FLAC_NO_STDIO
#define DR_FLAC_NO_OGG
#define DR_FLAC_NO_SIMD
#include "dr_flac.h"

#define EXPORT(name) __attribute__((export_name(#name)))
#define IMPORT(name) __attribute__((import_module("raqim"), import_name(#name)))

/* Copies up to `size` bytes from the file's cursor and moves the cursor. Returns the bytes copied. */
IMPORT(read) extern int host_read(void *buffer, int size);
/* Moves the cursor: origin 0 from the start, 1 from the cursor, 2 from the end. Returns 1 if it could. */
IMPORT(seek) extern int host_seek(int offset, int origin);
IMPORT(tell) extern double host_tell(void);

enum { PCM_FRAMES = 1 << 16 };

typedef struct {
    drflac *flac;
    float *pcm; /* interleaved */
} FlacDecoder;

static size_t on_read(void *user, void *buffer, size_t size)
{
    (void)user;
    size_t done = 0;
    while (done < size) {
        size_t want = size - done;
        if (want > (1u << 30)) want = 1u << 30;
        int got = host_read((char *)buffer + done, (int)want);
        if (got <= 0) break;
        done += (size_t)got;
    }
    return done;
}

static drflac_bool32 on_seek(void *user, int offset, drflac_seek_origin origin)
{
    (void)user;
    int from = origin == DRFLAC_SEEK_SET ? 0 : origin == DRFLAC_SEEK_CUR ? 1 : 2;
    return host_seek(offset, from) ? DRFLAC_TRUE : DRFLAC_FALSE;
}

static drflac_bool32 on_tell(void *user, drflac_int64 *cursor)
{
    (void)user;
    *cursor = (drflac_int64)host_tell();
    return DRFLAC_TRUE;
}

EXPORT(rq_flac_close) void rq_flac_close(FlacDecoder *decoder)
{
    if (!decoder) return;
    if (decoder->flac) drflac_close(decoder->flac);
    free(decoder->pcm);
    free(decoder);
}

/* Reads the head of the file. Returns NULL when it is not a FLAC stream this build reads. */
EXPORT(rq_flac_open) FlacDecoder *rq_flac_open(void)
{
    FlacDecoder *decoder = calloc(1, sizeof(FlacDecoder));
    if (!decoder) return NULL;
    decoder->flac = drflac_open(on_read, on_seek, on_tell, NULL, NULL);
    if (decoder->flac) decoder->pcm = malloc((size_t)PCM_FRAMES * decoder->flac->channels * sizeof(float));
    if (!decoder->pcm) {
        rq_flac_close(decoder);
        return NULL;
    }
    return decoder;
}

EXPORT(rq_flac_channels) int rq_flac_channels(FlacDecoder *decoder) { return decoder->flac->channels; }
EXPORT(rq_flac_sample_rate) int rq_flac_sample_rate(FlacDecoder *decoder) { return (int)decoder->flac->sampleRate; }
EXPORT(rq_flac_bits) int rq_flac_bits(FlacDecoder *decoder) { return decoder->flac->bitsPerSample; }
/* 0 when the stream does not say how long it is. */
EXPORT(rq_flac_total_frames) double rq_flac_total_frames(FlacDecoder *decoder) { return (double)decoder->flac->totalPCMFrameCount; }
EXPORT(rq_flac_pcm) float *rq_flac_pcm(FlacDecoder *decoder) { return decoder->pcm; }

/* Decodes the next PCM frames into the pcm buffer and returns how many; 0 at the end. */
EXPORT(rq_flac_read) int rq_flac_read(FlacDecoder *decoder)
{
    return (int)drflac_read_pcm_frames_f32(decoder->flac, PCM_FRAMES, decoder->pcm);
}
