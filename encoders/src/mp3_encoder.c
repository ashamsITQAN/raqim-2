/*
 * Raqim's interface to LAME 3.100.
 *
 * One encoder writes one constant-bitrate MP3 stream in joint stereo. LAME
 * keeps the first frame of the stream empty. After the last sample,
 * rq_mp3_info_frame() gives the frame that belongs there: it records how many
 * samples of silence the encoder added before and after the sound, so a player
 * that reads it starts exactly where the source starts.
 */
#include <stdlib.h>
#include "lame.h"

#define EXPORT(name) __attribute__((export_name(#name)))

typedef struct {
    lame_global_flags *lame;
    float *left;
    float *right;
    int capacity; /* PCM frames that left and right hold */
    unsigned char *output;
    int output_size;
} Mp3Encoder;

/* LAME asks for 1.25 bytes per sample plus 7200 for the largest call. */
static int output_size_for(int frames) { return frames + frames / 4 + 7200; }

static int reserve(Mp3Encoder *encoder, int frames)
{
    if (frames <= encoder->capacity && encoder->output) return 1;
    if (frames < encoder->capacity) frames = encoder->capacity;

    float *left = realloc(encoder->left, (size_t)frames * sizeof(float));
    if (left) encoder->left = left;
    float *right = realloc(encoder->right, (size_t)frames * sizeof(float));
    if (right) encoder->right = right;
    unsigned char *output = realloc(encoder->output, (size_t)output_size_for(frames));
    if (output) encoder->output = output;
    if (!left || !right || !output) return 0;

    encoder->capacity = frames;
    encoder->output_size = output_size_for(frames);
    return 1;
}

EXPORT(rq_mp3_close) void rq_mp3_close(Mp3Encoder *encoder)
{
    if (!encoder) return;
    if (encoder->lame) lame_close(encoder->lame);
    free(encoder->left);
    free(encoder->right);
    free(encoder->output);
    free(encoder);
}

/*
 * quality is LAME's -q: 0 is the most careful and the slowest, 2 is what LAME
 * recommends for speed. Input is always two channels; a mono source is given
 * twice.
 */
EXPORT(rq_mp3_open) Mp3Encoder *rq_mp3_open(int input_rate, int output_rate, int kbps, int quality)
{
    Mp3Encoder *encoder = calloc(1, sizeof(Mp3Encoder));
    if (!encoder) return NULL;

    lame_global_flags *lame = lame_init();
    encoder->lame = lame;
    if (!lame || !reserve(encoder, 1152)) {
        rq_mp3_close(encoder);
        return NULL;
    }

    lame_set_num_channels(lame, 2);
    lame_set_in_samplerate(lame, input_rate);
    lame_set_out_samplerate(lame, output_rate);
    lame_set_mode(lame, JOINT_STEREO);
    lame_set_VBR(lame, vbr_off);
    lame_set_brate(lame, kbps);
    lame_set_quality(lame, quality);
    lame_set_bWriteVbrTag(lame, 1);
    lame_set_write_id3tag_automatic(lame, 0);

    if (lame_init_params(lame) < 0) {
        rq_mp3_close(encoder);
        return NULL;
    }
    return encoder;
}

/* Where to write the samples of one channel (0 left, 1 right) for the next call. */
EXPORT(rq_mp3_input) float *rq_mp3_input(Mp3Encoder *encoder, int channel, int frames)
{
    if (!reserve(encoder, frames)) return NULL;
    return channel ? encoder->right : encoder->left;
}

EXPORT(rq_mp3_output) unsigned char *rq_mp3_output(Mp3Encoder *encoder) { return encoder->output; }

/* Each of the three calls below returns the bytes it wrote to the output, or a negative LAME error. */
EXPORT(rq_mp3_encode) int rq_mp3_encode(Mp3Encoder *encoder, int frames)
{
    return lame_encode_buffer_ieee_float(encoder->lame, encoder->left, encoder->right, frames,
                                         encoder->output, encoder->output_size);
}

EXPORT(rq_mp3_flush) int rq_mp3_flush(Mp3Encoder *encoder)
{
    return lame_encode_flush(encoder->lame, encoder->output, encoder->output_size);
}

/* Call after rq_mp3_flush. The frame replaces the first frame of the stream, byte for byte. */
EXPORT(rq_mp3_info_frame) int rq_mp3_info_frame(Mp3Encoder *encoder)
{
    size_t size = lame_get_lametag_frame(encoder->lame, encoder->output, (size_t)encoder->output_size);
    return size > (size_t)encoder->output_size ? -1 : (int)size;
}

/* Samples of silence the encoder adds before the sound, and after it. */
EXPORT(rq_mp3_delay) int rq_mp3_delay(Mp3Encoder *encoder) { return lame_get_encoder_delay(encoder->lame); }
EXPORT(rq_mp3_padding) int rq_mp3_padding(Mp3Encoder *encoder) { return lame_get_encoder_padding(encoder->lame); }

/* Frames of sound written so far, without the first frame; and the samples in one frame. */
EXPORT(rq_mp3_frames) int rq_mp3_frames(Mp3Encoder *encoder) { return lame_get_frameNum(encoder->lame); }
EXPORT(rq_mp3_frame_length) int rq_mp3_frame_length(Mp3Encoder *encoder) { return lame_get_framesize(encoder->lame); }
