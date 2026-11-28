/*
 * Raqim's interface to the Fraunhofer FDK AAC encoder.
 *
 * One encoder writes AAC-LC at a constant bitrate, always in stereo, as raw
 * access units: one call gives at most one unit, and Raqim puts the units into
 * an M4A file itself. The encoder also reports its delay, the samples of
 * silence it adds before the sound, so the file can tell a player to skip them.
 */
#include <stdlib.h>
#include "aacenc_lib.h"

#define EXPORT(name) __attribute__((export_name(#name)))

enum { CHANNELS = 2, AAC_LC = 2, WAV_CHANNEL_ORDER = 1, CONSTANT_BITRATE = 0 };

typedef struct {
    HANDLE_AACENCODER fdk;
    AACENC_InfoStruct info;
    INT_PCM *input; /* interleaved, 16-bit */
    int capacity;   /* PCM frames that input holds */
    int consumed;   /* PCM frames the last call took */
    unsigned char *output;
    int output_size;
} AacEncoder;

EXPORT(rq_aac_close) void rq_aac_close(AacEncoder *encoder)
{
    if (!encoder) return;
    if (encoder->fdk) aacEncClose(&encoder->fdk);
    free(encoder->input);
    free(encoder->output);
    free(encoder);
}

static int set(AacEncoder *encoder, AACENC_PARAM param, UINT value)
{
    return aacEncoder_SetParam(encoder->fdk, param, value) == AACENC_OK;
}

EXPORT(rq_aac_open) AacEncoder *rq_aac_open(int sample_rate, int kbps)
{
    AacEncoder *encoder = calloc(1, sizeof(AacEncoder));
    if (!encoder) return NULL;

    /* 0x01 loads the AAC module alone: no SBR, no parametric stereo, no surround. */
    if (aacEncOpen(&encoder->fdk, 0x01, CHANNELS) != AACENC_OK) {
        free(encoder);
        return NULL;
    }

    int ready = set(encoder, AACENC_AOT, AAC_LC)
             && set(encoder, AACENC_SAMPLERATE, (UINT)sample_rate)
             && set(encoder, AACENC_CHANNELMODE, MODE_2)
             && set(encoder, AACENC_CHANNELORDER, WAV_CHANNEL_ORDER)
             && set(encoder, AACENC_BITRATEMODE, CONSTANT_BITRATE)
             && set(encoder, AACENC_BITRATE, (UINT)kbps * 1000)
             && set(encoder, AACENC_TRANSMUX, TT_MP4_RAW)
             && set(encoder, AACENC_AFTERBURNER, 1)
             && aacEncEncode(encoder->fdk, NULL, NULL, NULL, NULL) == AACENC_OK
             && aacEncInfo(encoder->fdk, &encoder->info) == AACENC_OK;

    encoder->output_size = 6144 / 8 * CHANNELS * 4; /* the largest access unit, with room to spare */
    encoder->output = ready ? malloc((size_t)encoder->output_size) : NULL;
    if (!encoder->output) {
        rq_aac_close(encoder);
        return NULL;
    }
    return encoder;
}

/* Where to write the next interleaved 16-bit samples. */
EXPORT(rq_aac_input) INT_PCM *rq_aac_input(AacEncoder *encoder, int frames)
{
    if (frames > encoder->capacity) {
        INT_PCM *input = realloc(encoder->input, (size_t)frames * CHANNELS * sizeof(INT_PCM));
        if (!input) return NULL;
        encoder->input = input;
        encoder->capacity = frames;
    }
    return encoder->input;
}

EXPORT(rq_aac_output) unsigned char *rq_aac_output(AacEncoder *encoder) { return encoder->output; }

/* frames < 0 asks the encoder for what it still holds. */
static int encode(AacEncoder *encoder, int offset, int frames)
{
    void *input = encoder->input + (size_t)offset * CHANNELS;
    INT input_id = IN_AUDIO_DATA;
    INT input_bytes = frames > 0 ? frames * CHANNELS * (INT)sizeof(INT_PCM) : 0;
    INT input_element = sizeof(INT_PCM);
    void *output = encoder->output;
    INT output_id = OUT_BITSTREAM_DATA;
    INT output_bytes = encoder->output_size;
    INT output_element = 1;

    AACENC_BufDesc in = { 0 }, out = { 0 };
    in.numBufs = 1;
    in.bufs = &input;
    in.bufferIdentifiers = &input_id;
    in.bufSizes = &input_bytes;
    in.bufElSizes = &input_element;
    out.numBufs = 1;
    out.bufs = &output;
    out.bufferIdentifiers = &output_id;
    out.bufSizes = &output_bytes;
    out.bufElSizes = &output_element;

    AACENC_InArgs in_args = { 0 };
    AACENC_OutArgs out_args = { 0 };
    in_args.numInSamples = frames < 0 ? -1 : frames * CHANNELS;

    encoder->consumed = 0;
    AACENC_ERROR result = aacEncEncode(encoder->fdk, &in, &out, &in_args, &out_args);
    if (result == AACENC_ENCODE_EOF) return -2;
    if (result != AACENC_OK) return -1;
    encoder->consumed = out_args.numInSamples / CHANNELS;
    return out_args.numOutBytes;
}

/*
 * Encodes from `frames` PCM frames that start at `offset` in the input. Returns
 * the size of the access unit now in the output (0 when the encoder needs more
 * input first), or -1 on an error. rq_aac_consumed() says how many frames it took.
 */
EXPORT(rq_aac_encode) int rq_aac_encode(AacEncoder *encoder, int offset, int frames)
{
    return encode(encoder, offset, frames);
}

EXPORT(rq_aac_consumed) int rq_aac_consumed(AacEncoder *encoder) { return encoder->consumed; }

/* After the last sample: call until it returns -2, the end of the stream. */
EXPORT(rq_aac_flush) int rq_aac_flush(AacEncoder *encoder) { return encode(encoder, 0, -1); }

EXPORT(rq_aac_frame_length) int rq_aac_frame_length(AacEncoder *encoder) { return (int)encoder->info.frameLength; }
EXPORT(rq_aac_delay) int rq_aac_delay(AacEncoder *encoder) { return (int)encoder->info.nDelay; }

/* The AudioSpecificConfig an M4A file carries for its decoder. */
EXPORT(rq_aac_config) unsigned char *rq_aac_config(AacEncoder *encoder) { return encoder->info.confBuf; }
EXPORT(rq_aac_config_size) int rq_aac_config_size(AacEncoder *encoder) { return (int)encoder->info.confSize; }
