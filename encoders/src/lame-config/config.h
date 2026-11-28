/*
 * The configuration LAME 3.100 is built with for Raqim.
 *
 * LAME's configure script writes this file on a normal build. WebAssembly has
 * no configure run, so the answers are given here: a C99 library, 32-bit IEEE
 * floats in little-endian order, no decoder (mpglib) and no assembly.
 *
 * TAKEHIRO_IEEE754_HACK and USE_FAST_LOG are the two options configure turns on
 * for x86-64. They are kept on so the encoder takes the same code paths as the
 * LAME most people run.
 */
#ifndef RAQIM_LAME_CONFIG_H
#define RAQIM_LAME_CONFIG_H

#define PACKAGE "lame"
#define VERSION "3.100"
#define LAME_LIBRARY_BUILD 1

#define STDC_HEADERS 1
#define HAVE_ERRNO_H 1
#define HAVE_FCNTL_H 1
#define HAVE_INTTYPES_H 1
#define HAVE_LIMITS_H 1
#define HAVE_STDINT_H 1
#define HAVE_STDLIB_H 1
#define HAVE_STRING_H 1
#define HAVE_UNISTD_H 1
#define HAVE_MEMCPY 1
#define HAVE_STRCHR 1

typedef float ieee754_float32_t;
typedef double ieee754_float64_t;

#define TAKEHIRO_IEEE754_HACK 1
#define USE_FAST_LOG 1

#endif
