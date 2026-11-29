# Raqim — project guide

Raqim (رقيم) prepares the audio files of a Quran recitation to the [Marqoom audio standard](https://marqoom-specs.com/docs/audio): it names them, writes their tags, makes M4A and MP3 copies, checks names, and writes the data file. It is a static web app (TypeScript, React, Vite) with four WebAssembly codecs; everything runs in the browser and no file leaves the device. It is published from `main` to GitHub Pages by `.github/workflows/ci.yml`.

Raqim 2 is a rewrite of Ahmed Shams's Raqim 1 ([ashamsITQAN/raqim](https://github.com/ashamsITQAN/raqim)), which followed an older form of the standard. `CHANGELOG.md` lists what changed.

## The standard decides, not Raqim

- Every name, code and tag Raqim writes repeats the standard: `content/docs/audio/file-names.mdx` and `registries.mdx` in [marqoom-specs/specs](https://github.com/marqoom-specs/specs). When the standard changes, change Raqim to follow it; do not add a field, a code or a tag of Raqim's own.
- `src/standard/data/*.json` is written by `scripts/sync-standard.mjs` from the specs repository at the commit in `standard.lock.json`. Never edit it by hand. `npm run check:standard` fails when it is out of date.
- Raqim keeps no list of producers: the standard has none, by decision. The producer's code and name are typed and remembered on the device.
- `src/standard/surah-titles.json` holds the 114 titles Raqim 1 wrote, letter for letter, so a surah has one title in every recitation. Do not correct their spelling without being asked.
- A name carries the bitrate measured from the file (`src/audio/probe.ts`), never one chosen for it.
- What Raqim does not know is `null` in the data file. It never fills a piece in by guessing.
- Names in code and in the data file follow the Marqoom terminology standard (`surah`, `ayah`, `riwayah`, `qiraah`, `wajh`); `.pre-commit-config.yaml` runs Marqoom's check.

## Layout

- `src/standard`: the standard as pure code. `file-name.ts` writes, reads and checks names, and reads the older names Raqim 1 wrote. `surah-detect.ts` finds a surah from any name, reading a folder's names together so a word they share is not taken for a surah. `reciter-detect.ts` proposes reciters from the same names, and only proposes.
- `src/audio`: measuring files, ID3v2.3 and MP4 writing, WAV reading, sha256.
- `src/codecs`: the `.wasm` files and the classes that drive them. `src/convert`: one copy (`convert.ts`, which never waits, so it runs whole inside a worker), the worker, and the pool.
- `src/files`: folders and files in the browser (`access.ts`), ZIP, rename scripts.
- `src/app`: the interface. `plan.ts` works out what will happen to each file before anything is touched; `work.ts` does it. Every sentence is in `i18n/en.ts` and `i18n/ar.ts`, which must have the same keys.
- `encoders`: the C interfaces to LAME, FDK AAC, minimp3 and dr_flac, and `build.sh`, which builds the `.wasm` files from pinned, checksummed sources and records their checksums in `wasm.sha256`.

## Rules that are easy to break

- A copy must start on the same sample as its source and be exactly as long. `tests/convert.test.ts` proves it with ffmpeg; keep those tests passing when anything in `src/codecs`, `src/convert` or `src/audio/mp4.ts` changes.
- Chromium writes into the folder the person chooses. Firefox and Safari cannot, and get a ZIP. Every flow must work both ways; `tests/e2e/flows.mjs` drives both.
- The typeface, Thmanyah Sans, is not in this repository: its licence forbids uploading the files. `scripts/fetch-fonts.mjs` fetches it for a build. Never commit a font file.
- The look is the Marqoom docs': ink, paper and one gold, every shape rounded. Solid means known or done, dashed means not known yet, gold marks what is being pointed at. Arabic text in the interface uses the standard's Arabic words (الوسوم، معدل البت، تسجيل التلاوة، نمط الأداء).
- A file name reads left to right in Arabic too; what labels a name starts where the name starts.

## Checking a change

```sh
npm run check      # lint, types, the standard's data, unit tests (ffmpeg needed for most)
npm run build
npm run test:e2e   # the built app in headless Chromium, with files checked by ffprobe
```

Look at the result in both languages, both themes and at phone width when the interface changes.
