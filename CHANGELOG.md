# Changelog

## 2.0.0

Raqim is rebuilt from the start on the [Marqoom audio standard, v0.1](https://marqoom-specs.com/docs/audio). It does what Raqim 1 did, by the new standard, and it is now a web app in place of a single HTML file.

### What follows the new standard

- **The reciter** is written by the code in the reciter registry (`ibrahim-dosari`), chosen by searching any of the reciter's names. Raqim 1 wrote a typed English name (`Ibrahim-Addosari`).
- **The bitrate** is written as it is measured, then `kbps` (`128kbps`). Raqim 1 wrote `BR128`. A file is always named by its own measured bitrate, so naming has no bitrate to choose.
- **The riwayah** may be written by its short code (`As-Hf`) or its full code (`hafs-an-asim`). Al-Bazzi is `Ik-Ba`.
- **The album tag** names the style, the riwayah and the wajh: «المصحف المرتل برواية حفص عن عاصم بالتوسط». The style (murattal, mujawwad, muallim) is new.
- **The reciters, riwayahs, wajhs and surahs** are read from the standard's own registries at a recorded commit, not kept as lists inside the tool.
- **Names Raqim 1 wrote are read**: give Raqim a folder named in the older form and it fills in the recitation from the names and writes them in the new form. The checker shows each older name with its new form.

### New

- **The data file**: every finished file with its fingerprint (sha256), measured bitrate, length, size, sample rate and origin, with the reciter and the recitation, in the shape of the standard's examples.
- **Firefox and Safari**: where the browser cannot write into a folder, Raqim gives the named and tagged files, or the copies, as a ZIP. A rename script is offered for macOS and Linux as well as Windows.
- **FLAC sources** are read a piece at a time, like WAV, and MP3 sources are decoded by Raqim itself in every browser.
- **An MP3 copy records the silence its encoder added** (the LAME header), so a player that reads it starts on the same sample as the source. An M4A copy does this through its edit list, as before.
- **The checker measures files**: given files and not only names, it reports a name that its file contradicts, like `128kbps` on a file that measures 64.
- **English and Arabic**, light and dark, in the look of the Marqoom docs. It installs as an app and works with no connection.
- A phone-sized screen is supported for checking names and reading results.

### Changed

- The steps start with the files: Raqim reads them first, then asks about the recitation.
- M4A is the copy offered first, as the standard recommends it for publishing. MP3 is still there.
- A lossy source is not made into a copy at a higher bitrate than its own.
- The producer's code and name are typed, and remembered on the device. Raqim keeps no list of producers, because the standard has none.
- The MP3 and AAC encoders are the same libraries (LAME 3.100 and FDK AAC), rebuilt from their sources as separate files with a script that checks the result.

### Not carried over

- The Windows program (`Raqim.exe`). The web app installs from the browser and works offline.
- The single-file download. Raqim is opened at its address.
