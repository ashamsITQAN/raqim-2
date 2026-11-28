#!/bin/sh
# Builds Raqim's four WebAssembly codecs from their sources:
#
#   mp3-encoder.wasm   LAME 3.100                (LGPL 2.0 or later)
#   aac-encoder.wasm   Fraunhofer FDK AAC 2.0.3  (FDK AAC license)
#   mp3-decoder.wasm   minimp3                   (CC0)
#   flac-decoder.wasm  dr_flac                   (public domain or MIT-0)
#
# Each one is the library with a small interface of Raqim's own (encoders/src).
# The sources are downloaded once into encoders/vendor and checked against the
# checksums below. The compiler is Zig's C compiler, pinned; the script installs
# it into encoders/.venv when `zig` is not at that version already.
#
# Usage: sh encoders/build.sh            build what is missing or changed
#        sh encoders/build.sh --check    also compare the result with wasm.sha256
set -eu

ZIG_VERSION=0.14.1
LAME_URL=https://downloads.sourceforge.net/project/lame/lame/3.100/lame-3.100.tar.gz
LAME_SHA256=ddfe36cab873794038ae2c1210557ad34857a4b6bdc515785d1da9e175b1da1e
FDK_URL=https://github.com/mstorsjo/fdk-aac/archive/refs/tags/v2.0.3.tar.gz
FDK_SHA256=e25671cd96b10bad896aa42ab91a695a9e573395262baed4e4a2ff178d6a3a78
MINIMP3_URL=https://raw.githubusercontent.com/lieff/minimp3/48e3a085f0e1a99446b34614e1e7f17f09dc2e82/minimp3.h
MINIMP3_SHA256=eb4b44812cfe77a358aa1820462cc877473a8d97206009ebecd18b60a123875a
DR_FLAC_URL=https://raw.githubusercontent.com/mackron/dr_libs/dfbebc36e7a17a0f9511798c1bd77d96f0e74413/dr_flac.h
DR_FLAC_SHA256=bd569c910a7c465e481fd50af84e2871e81e2154e30ac510d98f953cc0d5a546

here=$(cd "$(dirname "$0")" && pwd)
vendor=$here/vendor
objects=$here/.build
out=$here/../src/codecs/wasm
mkdir -p "$vendor" "$objects" "$out"

# --- the compiler -----------------------------------------------------------
if command -v zig >/dev/null 2>&1 && [ "$(zig version)" = "$ZIG_VERSION" ]; then
    zig=zig
else
    if [ ! -x "$here/.venv/bin/python" ]; then python3 -m venv "$here/.venv"; fi
    if [ "$("$here/.venv/bin/python" -m ziglang version 2>/dev/null || true)" != "$ZIG_VERSION" ]; then
        "$here/.venv/bin/pip" install --quiet "ziglang==$ZIG_VERSION"
    fi
    zig="$here/.venv/bin/python -m ziglang"
fi

target="-target wasm32-wasi -mexec-model=reactor"
cc="$zig cc $target -O3"
cxx="$zig c++ $target -O3 -fno-exceptions -fno-rtti"
link="-Wl,--strip-all"

# --- the sources ------------------------------------------------------------
fetch() { # url sha256 file
    if [ ! -f "$3" ]; then curl --fail --location --silent --show-error --output "$3" "$1"; fi
    echo "$2  $3" | sha256sum --check --quiet - || { echo "checksum mismatch: $3" >&2; exit 1; }
}
unpack() { # archive directory
    if [ ! -d "$2" ]; then mkdir -p "$2" && tar -xzf "$1" -C "$2" --strip-components=1; fi
}
fetch "$LAME_URL" "$LAME_SHA256" "$vendor/lame-3.100.tar.gz"
fetch "$FDK_URL" "$FDK_SHA256" "$vendor/fdk-aac-2.0.3.tar.gz"
fetch "$MINIMP3_URL" "$MINIMP3_SHA256" "$vendor/minimp3.h"
fetch "$DR_FLAC_URL" "$DR_FLAC_SHA256" "$vendor/dr_flac.h"
unpack "$vendor/lame-3.100.tar.gz" "$vendor/lame"
unpack "$vendor/fdk-aac-2.0.3.tar.gz" "$vendor/fdk-aac"

# --- LAME -------------------------------------------------------------------
# Every file of the library except its decoder (mpglib), which Raqim does not use.
lame=$vendor/lame
lame_sources=$(ls "$lame"/libmp3lame/*.c | grep -v mpglib_interface)
echo "mp3-encoder.wasm"
$cc -w -DHAVE_CONFIG_H -I"$here/src/lame-config" -I"$lame/include" -I"$lame/libmp3lame" \
    $lame_sources "$here/src/mp3_encoder.c" $link -o "$out/mp3-encoder.wasm"

# --- FDK AAC ----------------------------------------------------------------
# The encoder and the libraries it is linked with. One object per source file,
# several at a time, because the library is large.
fdk=$vendor/fdk-aac
fdk_include=$(for dir in "$fdk"/lib*/include; do printf ' -I%s' "$dir"; done)
mkdir -p "$objects/aac"
echo "aac-encoder.wasm"
for lib in libAACenc libFDK libSYS libMpegTPEnc libSBRenc libPCMutils libSACenc; do
    ls "$fdk/$lib"/src/*.cpp
done | xargs -P "$(getconf _NPROCESSORS_ONLN 2>/dev/null || echo 2)" -I{} sh -c '
    object="$1/aac/$(basename "$(dirname "$(dirname "$2")")")_$(basename "$2" .cpp).o"
    [ -f "$object" ] && [ "$object" -nt "$2" ] || $3 -w $4 -c "$2" -o "$object"
' build "$objects" {} "$cxx" "$fdk_include"
$cc -w $fdk_include -c "$here/src/aac_encoder.c" -o "$objects/aac/raqim_aac_encoder.o"
$cxx "$objects"/aac/*.o $link -o "$out/aac-encoder.wasm"

# --- the decoders -----------------------------------------------------------
echo "mp3-decoder.wasm"
$cc -w -I"$vendor" "$here/src/mp3_decoder.c" $link -o "$out/mp3-decoder.wasm"
echo "flac-decoder.wasm"
$cc -w -I"$vendor" "$here/src/flac_decoder.c" $link -o "$out/flac-decoder.wasm"

# --- the result -------------------------------------------------------------
( cd "$out" && sha256sum mp3-encoder.wasm aac-encoder.wasm mp3-decoder.wasm flac-decoder.wasm ) > "$objects/wasm.sha256"
if [ "${1:-}" = "--check" ]; then
    diff "$here/wasm.sha256" "$objects/wasm.sha256" && echo "The four files match encoders/wasm.sha256."
else
    cp "$objects/wasm.sha256" "$here/wasm.sha256"
    ( cd "$out" && ls -l *.wasm )
fi
