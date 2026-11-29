# Third-party notices

Raqim is built with the software below. Each keeps its own license; the full texts are in [`licenses/`](licenses/).

| Component                             | Where it is                                                       | License                                                                                                                                                           | Source                                                                         |
| ------------------------------------- | ----------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| LAME 3.100, MP3 encoder               | `src/codecs/wasm/mp3-encoder.wasm`, `mp3-encoder-simd.wasm`       | LGPL 2.0 or later: [`licenses/LAME-LGPL-2.0.txt`](licenses/LAME-LGPL-2.0.txt)                                                                                     | https://lame.sourceforge.io, release 3.100                                     |
| Fraunhofer FDK AAC 2.0.3, AAC encoder | `src/codecs/wasm/aac-encoder.wasm`                                | Software License for The Fraunhofer FDK AAC Codec Library for Android: [`licenses/FDK-AAC-NOTICE.txt`](licenses/FDK-AAC-NOTICE.txt). It grants no patent license. | https://github.com/mstorsjo/fdk-aac, tag `v2.0.3`                              |
| minimp3, MP3 decoder                  | `src/codecs/wasm/mp3-decoder.wasm`                                | CC0 1.0: [`licenses/minimp3-CC0-1.0.txt`](licenses/minimp3-CC0-1.0.txt)                                                                                           | https://github.com/lieff/minimp3, commit `48e3a08`                             |
| dr_flac, FLAC decoder                 | `src/codecs/wasm/flac-decoder.wasm`                               | Public domain or MIT No Attribution: [`licenses/dr_flac-LICENSE.txt`](licenses/dr_flac-LICENSE.txt)                                                               | https://github.com/mackron/dr_libs, commit `dfbebc3`                           |
| Raqim 1.0.5, by Ahmed Shams           | `src/standard/surah-titles.json`, and the behaviour Raqim 2 keeps | MIT: [`licenses/Raqim-1-MIT.txt`](licenses/Raqim-1-MIT.txt)                                                                                                       | https://github.com/ashamsITQAN/raqim                                           |
| React, Lucide icons, Workbox          | compiled into the app                                             | MIT, ISC and MIT                                                                                                                                                  | https://react.dev, https://lucide.dev, https://github.com/GoogleChrome/workbox |

## The codecs and their sources

Each `.wasm` file is one library and a small interface of Raqim's own ([`encoders/src`](encoders/src)), compiled by [`encoders/build.sh`](encoders/build.sh). The script downloads each library's source at the version above, checks it against a recorded checksum, and builds it with a pinned compiler. `sh encoders/build.sh --check` rebuilds the files and compares them with [`encoders/wasm.sha256`](encoders/wasm.sha256).

LAME is under the LGPL. Its encoder is a file of its own in Raqim, not mixed into Raqim's code, so anyone can replace it: change the LAME source or its interface, run the build script, and Raqim uses the new `mp3-encoder.wasm` and `mp3-encoder-simd.wasm`, the same encoder built with vector instructions for the browsers that have them.

The FDK AAC encoder is used for AAC-LC only: Raqim's interface opens the AAC module alone, with no SBR, parametric stereo or surround.

## The typeface

The Marqoom docs are set in Thmanyah Sans, and Raqim is drawn in it too. The typeface belongs to Thmanyah and is under [Thmanyah's own license](https://font.thmanyah.com/licenses-en), which does not allow its files to be uploaded or offered for download. So **the font files are not in this repository**. `scripts/fetch-fonts.mjs` brings them in for a build and compiles them into the app's stylesheet. Without them Raqim is drawn in the system's own typeface and works the same.

## The standard's data

The reciters, riwayahs, wajhs and surahs in [`src/standard/data`](src/standard/data) are copied from the [Marqoom standards](https://github.com/marqoom-specs/specs) by `scripts/sync-standard.mjs`. The standards' text and data are under CC BY 4.0.

The Monolith mark in `public/` is Marqoom's.
