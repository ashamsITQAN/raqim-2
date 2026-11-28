# Raqim | رقيم

Raqim prepares the audio files of a Quran recitation to the [Marqoom audio standard](https://marqoom-specs.com/docs/audio). It names the files, writes their tags, makes the copies you publish, and checks names you already have. Everything happens in your browser: the files stay on your device.

رقيم يجهّز الملفات الصوتية لتسجيل التلاوة وفق [معيار مرقوم للبيانات الصوتية](https://marqoom-specs.com/ar/docs/audio): يسمّي الملفات، ويكتب وسومها، ويُنتج النسخ التي تُنشر، ويفحص الأسماء الموجودة. وكل ذلك يجري في متصفحك، فالملفات تبقى على جهازك.

**Open Raqim:** [marqoom-specs.github.io/raqim](https://marqoom-specs.github.io/raqim/) · **Guide:** [English](https://marqoom-specs.com/docs/tools/raqim) · [بالعربية](https://marqoom-specs.com/ar/docs/tools/raqim)

## What it does

A file arrives named `001.mp3`. Raqim gives it the name the standard describes:

```text
QR_SC1447_ibrahim-dosari_As-Hf_mdd_128kbps_FX_001.mp3
```

| You have                                                     | Raqim does                                                                                                                                                |
| ------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Files that are ready to publish                              | Names each one from its own measured bitrate and writes its tags. The sound is not changed.                                                               |
| The original recordings: WAV, FLAC, or MP3 at a high bitrate | Makes M4A or MP3 copies at the bitrate you choose, named and tagged. The originals are not touched.                                                       |
| Names to check                                               | Reads each name against the standard, field by field, and shows the name written correctly. Given the files, it also reports a name its file contradicts. |

You describe the recitation once: the reciter, chosen from the standard's registry, the riwayah, the wajh, the style, the producer and whether effects were added. Every name and tag is written from that.

### What it writes

- **The name**, as the standard's [file name page](https://marqoom-specs.com/docs/audio/file-names#name) describes it. The bitrate in a name is always the one measured from the file.
- **The tags**, as the same page lists them: the surah's title, the reciter's two names from the registry, the album named by style, riwayah and wajh, the producer as publisher, composer and copyright, and a cover made square at 800 × 800. In MP3 they are ID3v2.3 with UTF-16 text, which old and new players read Arabic from. In M4A they are the usual iTunes tags. Markers an audio editor left in an MP3 are kept.
- **The copies**. MP3 by LAME 3.100 and M4A by Fraunhofer FDK AAC (AAC-LC), both at a constant bitrate and in stereo. A copy starts on the same sample as its source and is exactly as long, so one timing made on the source serves every copy: an M4A copy says so in its edit list, and an MP3 copy records the silence its encoder added, for the players that read it. A player that does not read where an M4A's sound ends, like ffmpeg before version 9, plays a little silence after it: less than one AAC frame, 23 ms at 44,100. A lossy source is never made into a copy at a higher bitrate, and an M4A copy is made only from a lossless source or a lossy one at 256 kbps or more.
- **The data file**: the reciter, the recitation and every finished file with its fingerprint (sha256), measured bitrate, length, size and origin, in the shape of the [standard's examples](https://marqoom-specs.com/docs/audio/models). A piece Raqim does not know is `null`. [`examples/`](examples/) has one as Raqim wrote it.

### Browsers

| Browser                                                 | What Raqim does there                                                                                                   |
| ------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| Chrome, Edge and other Chromium browsers, on a computer | Renames files and saves copies inside the folder you choose.                                                            |
| Firefox, Safari                                         | Reads the files you choose and gives the result as a ZIP file. It also offers a script that renames the files in place. |
| A phone                                                 | Checks names. The other tasks work, but a recitation is better prepared on a computer.                                  |

Raqim installs as an app from the browser and works with no connection once it has opened.

## What changed from Raqim 1

Raqim was first written by Ahmed Shams as one HTML file ([ashamsITQAN/raqim](https://github.com/ashamsITQAN/raqim)). This is a new program that keeps what that one does and follows the standard as it is published now:

|                                        | Raqim 1                               | Raqim 2                                 |
| -------------------------------------- | ------------------------------------- | --------------------------------------- |
| Reciter in the name                    | A typed name, `Ibrahim-Addosari`      | The registry's code, `ibrahim-dosari`   |
| Bitrate in the name                    | `BR128`, chosen                       | `128kbps`, measured                     |
| Riwayah                                | Short code only; al-Bazzi was `Ik-Bz` | Short or full code; al-Bazzi is `Ik-Ba` |
| Album tag                              | Riwayah and wajh                      | Style, riwayah and wajh                 |
| Lists of reciters, riwayahs and surahs | Inside the tool                       | Read from the standard's registries     |

Files that Raqim 1 named are read: give Raqim their folder and it fills in the recitation from their names and writes them in the new form. [CHANGELOG.md](CHANGELOG.md) has the whole list, with what was not carried over.

## What it does not do yet

- It writes tags into MP3 files that exist, and into every copy it makes. An M4A file that already exists is renamed only.
- It names surah files. The standard's name has no form yet for an ayah, a page or a juz file.
- It keeps no list of producers: the standard has none. You type the producer's code and name once, and the browser remembers them.
- The titles of the surahs are the 114 that Raqim 1 wrote, kept letter for letter so a surah has one title in every recitation.

## Working on Raqim

Raqim is a static web app: TypeScript, React and Vite, with four WebAssembly codecs. It needs Node.js 22 or later.

```sh
npm ci
npm run dev        # the app, at http://localhost:5173
npm run check      # lint, types, the standard's data, unit tests
npm run build
npm run test:e2e   # the built app in a real browser, start to finish
```

The unit tests encode and decode real sound and ask `ffmpeg` to judge the result, so they need `ffmpeg` installed; without it those tests are skipped. The end-to-end test needs `ffmpeg` and Chrome or Chromium (`CHROME_PATH` says where).

| Folder         | What is in it                                                                                                                                             |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/standard` | The standard as code: the registries, the file name (writing, reading, checking), the tags, the data file, finding a surah from a name. No browser in it. |
| `src/audio`    | Measuring a file, ID3 and MP4 writing, WAV reading, sha256.                                                                                               |
| `src/codecs`   | The four codecs and the classes that drive them.                                                                                                          |
| `src/convert`  | Making one copy, the worker that does it, and the pool of workers.                                                                                        |
| `src/files`    | Folders and files in the browser, ZIP, rename scripts.                                                                                                    |
| `src/app`      | The interface, in English and Arabic.                                                                                                                     |
| `encoders`     | The codecs' sources: Raqim's C interfaces and the build script.                                                                                           |

### The standard's data

`src/standard/data` is not edited by hand. It is copied from [marqoom-specs/specs](https://github.com/marqoom-specs/specs) at the commit in `standard.lock.json`:

```sh
npm run sync:standard                    # write the data files again
npm run sync:standard -- --commit <sha>  # move to a newer commit of the standard
npm run check:standard                   # fail if they are out of date
```

### The codecs

The `.wasm` files in `src/codecs/wasm` are built from source by one script. It downloads LAME, FDK AAC, minimp3 and dr_flac at fixed versions, checks them against recorded checksums, and compiles them with a pinned Zig compiler, which it installs into `encoders/.venv` if needed:

```sh
npm run build:codecs              # build the four files
sh encoders/build.sh --check      # build them and compare with encoders/wasm.sha256
```

### The typeface

Raqim is drawn in Thmanyah Sans, like the Marqoom docs. The typeface is Thmanyah's, and [its license](https://font.thmanyah.com/licenses-en) does not allow the font files to be uploaded, so they are not in this repository. `npm run fonts` brings them in for a build; `npm run dev` and `npm run build` do it when they are missing. Without them Raqim uses the system's typeface.

### Terms

The names in the code and in the data file follow the [Marqoom terminology standard](https://marqoom-specs.com/docs/terms): `surah`, `ayah`, `riwayah`, `qiraah`, `wajh`. The repository runs Marqoom's own check for them:

```sh
pre-commit install
pre-commit run --all-files
```

## License

Raqim's code is under the [MIT License](LICENSE). The codecs keep their own licenses, and the typeface is not part of this repository: see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

Problems and suggestions go to [issues](https://github.com/marqoom-specs/raqim/issues). A change to a name, a code or a tag is a change to the standard, and belongs in [marqoom-specs/specs](https://github.com/marqoom-specs/specs).
