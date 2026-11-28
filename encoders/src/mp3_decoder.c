/*
 * Raqim's interface to minimp3, for reading an MP3 source.
 *
 * The caller copies a piece of the file into the input buffer and asks for the
 * frames in it. A frame is decoded only when the header of the next frame is in
 * the buffer too, because minimp3 uses it to confirm the frame; so every piece
 * but the last is decoded up to a margin, and the caller brings the rest back
 * with the next piece.
 */
#include <stdlib.h>
#include <string.h>

#define MINIMP3_IMPLEMENTATION
#define MINIMP3_ONLY_MP3
#define MINIMP3_FLOAT_OUTPUT
#define MINIMP3_NO_SIMD
#include "minimp3.h"

#define EXPORT(name) __attribute__((export_name(#name)))

enum {
    INPUT_SIZE = 1 << 20,
    MARGIN = 16 * 1024,  /* more than the largest frame and the header after it */
    PCM_FRAMES = 1152 * 64
};

typedef struct {
    mp3dec_t minimp3;
    unsigned char *input;
    float *pcm; /* interleaved */
    int consumed;
    int channels;
    int sample_rate;
} Mp3Decoder;

EXPORT(rq_mp3dec_close) void rq_mp3dec_close(Mp3Decoder *decoder)
{
    if (!decoder) return;
    free(decoder->input);
    free(decoder->pcm);
    free(decoder);
}

EXPORT(rq_mp3dec_open) Mp3Decoder *rq_mp3dec_open(void)
{
    Mp3Decoder *decoder = calloc(1, sizeof(Mp3Decoder));
    if (!decoder) return NULL;
    decoder->input = malloc(INPUT_SIZE);
    decoder->pcm = malloc((size_t)PCM_FRAMES * 2 * sizeof(float));
    if (!decoder->input || !decoder->pcm) {
        rq_mp3dec_close(decoder);
        return NULL;
    }
    mp3dec_init(&decoder->minimp3);
    return decoder;
}

EXPORT(rq_mp3dec_input) unsigned char *rq_mp3dec_input(Mp3Decoder *decoder) { return decoder->input; }
EXPORT(rq_mp3dec_input_size) int rq_mp3dec_input_size(void) { return INPUT_SIZE; }
EXPORT(rq_mp3dec_pcm) float *rq_mp3dec_pcm(Mp3Decoder *decoder) { return decoder->pcm; }

/*
 * Decodes frames from the first `size` bytes of the input. `last` is 1 when
 * those bytes reach the end of the sound. Returns the PCM frames now in the pcm
 * buffer; rq_mp3dec_consumed() says how many input bytes were used. It returns
 * 0 with nothing consumed when it needs more input, and also at the end.
 */
EXPORT(rq_mp3dec_decode) int rq_mp3dec_decode(Mp3Decoder *decoder, int size, int last)
{
    int offset = 0, frames = 0;

    while (frames + 1152 <= PCM_FRAMES) {
        int left = size - offset;
        if (left <= 0 || (!last && left < MARGIN)) break;

        mp3dec_frame_info_t info;
        float *out = decoder->pcm + (size_t)frames * (size_t)(decoder->channels ? decoder->channels : 2);
        int samples = mp3dec_decode_frame(&decoder->minimp3, decoder->input + offset, left, out, &info);
        if (info.frame_bytes == 0) break;
        offset += info.frame_bytes;
        if (samples == 0) continue; /* bytes that are not sound were skipped */

        if (!decoder->channels) {
            decoder->channels = info.channels;
            decoder->sample_rate = info.hz;
            /* The first frame was written as if for two channels; that is where a mono frame goes too. */
        } else if (info.channels != decoder->channels || info.hz != decoder->sample_rate) {
            return -1; /* the stream changes its shape partway: not one recording */
        }
        frames += samples;
    }

    decoder->consumed = offset;
    return frames;
}

EXPORT(rq_mp3dec_consumed) int rq_mp3dec_consumed(Mp3Decoder *decoder) { return decoder->consumed; }
EXPORT(rq_mp3dec_channels) int rq_mp3dec_channels(Mp3Decoder *decoder) { return decoder->channels; }
EXPORT(rq_mp3dec_sample_rate) int rq_mp3dec_sample_rate(Mp3Decoder *decoder) { return decoder->sample_rate; }
