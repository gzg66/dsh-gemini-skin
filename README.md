# Gemini Aurora — a dark Gemini skin for DeepSeek Harness

[![check](https://github.com/gzg66/dsh-gemini-skin/actions/workflows/check.yml/badge.svg)](https://github.com/gzg66/dsh-gemini-skin/actions/workflows/check.yml)

![Gemini Aurora preview](docs/preview.svg)

A skin bundle for the DSH Web GUI. It keeps every DSH feature and layout
column, and repaints the dark theme in the language Google calls *Neural
Expressive*: a gradient four-point sparkle, a wide aurora behind the home
column, a 28 px capsule composer, tonal activity cards, and Google-stack
typography.

**Scope**

- Dark only. The skin's selectors are scoped to `body[data-ds-dark-theme]`;
  switching DSH to light mode shows the untouched native UI.
- Adds one small loopback service for the local wallpaper library
  (same-origin, Range requests). No DOM root replacement, no third-party
  requests, no telemetry. Wallpaper files stay on disk in `wallpapers/`.
- Motion is CSS-only, follows `prefers-reduced-motion: reduce`, and pauses
  while the window is unfocused or the tab is hidden.
- Tested with DSH `0.2.2-rc.5`.

**Install**

1. Clone the repository:

   ```sh
   git clone https://github.com/gzg66/dsh-gemini-skin.git
   ```

2. In the DSH Web GUI open **Plugins → Add plugin** (or the plugin manager in
   Settings) and select the cloned `dsh-gemini-skin` directory.
3. Enable **Gemini Aurora skin**, then reload the page once.

The bundle adds a **Gemini 皮肤** section under Settings. A newly inserted
plugin row may need a DSH restart; after that, a page reload applies the client
bundle.

**Performance**

The skin is a long-lived stylesheet over a long-lived page, so the performance
budget is “does it add per-frame work?” It now does not:

- The working state is a **static** gradient ring. The earlier version spun a
  conic-gradient border and pulsed a 48 px box-shadow on the 820 px composer
  capsule, which repainted the whole capsule every frame while the agent was
  streaming.
- The hero title is a static gradient instead of an infinite
  `background-position` paint; the streaming text keeps its gradient but no
  longer shimmers frame by frame.
- Remaining loops are transform/opacity only (sparkle breathe, aurora drift,
  2 px running bars). They pause on window blur and tab hide.
- Video wallpapers pause with the window. The settings grid renders a poster
  image, never a `<video>` thumbnail, and the settings page is only mounted
  while it is open.
- The temporary selector-diagnostic probe (MutationObserver + repeated
  `getComputedStyle` scans) is gone.

**Video wallpapers**

Many integrated GPUs — including Intel UHD 630 — have no AV1 hardware
decoder. A 4K AV1 wallpaper is therefore decoded in software and can occupy
several cores by itself. Measured in headless Edge (software decode, i5-10400)
for 10 s of playback:

| Source | CPU |
| --- | --- |
| 3378×1900 AV1, 60 fps | ≈ 6.6 cores |
| 3840×2160 H.264, 60 fps | ≈ 4.0 cores |
| 1920×1080 H.264, 30 fps | ≈ 0.6 cores |

So the library plays a light variant whenever one exists: `file` is the 1080p
H.264 copy, `originalFile` is the source, and URLs carry `?v=<bytes>` so the
browser never reuses a cached copy of the old file.

On import, the host probes the video with ffmpeg and, for a file up to 20 s
that is larger than 1080p or not H.264, transcodes it to 1920×1080 / 30 fps
H.264 (CRF 22) and writes a 640 px poster before answering the upload. The
original is kept until the entry is deleted.

Automatic optimization needs a local **ffmpeg** (GPL; not bundled). Point
`GEMINI_SKIN_FFMPEG` at a binary, place it at
`~/.local/share/dsh-gemini-skin/ffmpeg` or `vendor/ffmpeg`, or put `ffmpeg`
on `PATH`. Without it the original plays unchanged; videos longer than 20 s
are left unchanged too.

To make a variant by hand:

```sh
ffmpeg -i original.mp4 -vf "scale=1920:1080:force_original_aspect_ratio=increase,crop=1920:1080,fps=30" \
  -c:v libx264 -profile:v high -crf 22 -pix_fmt yuv420p \
  -movflags +faststart -an 1080p.mp4
```

then set `file` to `1080p.mp4`, keep `originalFile` as `original.mp4`, add
`"optimized": true`, and add a `poster` JPEG in `wallpapers/index.json`.

**Wallpaper library**

- Files live in the plugin's `wallpapers/` folder, metadata in
  `wallpapers/index.json`; imports go through the host service, not
  IndexedDB (legacy IndexedDB/data-URL wallpapers migrate once). The folder is
  git-ignored and created on the first import; the repository ships no media.
- MP4/WebM and JPG/PNG/WebP/GIF/AVIF, up to 320 MB, with same-origin checks,
  Range streaming, name+size dedupe, and delete that removes every file of an
  entry.
- The settings section (**Settings → Gemini 皮肤**) manages motion strength,
  aurora strength, wallpaper opacity, the current wallpaper, and a history
  grid of every imported file. Both side columns are fully transparent under
  a wallpaper, so the media reads through them exactly as it does through the
  transcript.

**Development**

- `npm run build` inlines `src/` into `lib/client.js`; the built client is
  committed so the plugin can be installed without a build step.
- `npm run check` syntax-checks the host and client entrypoints.
- The GitHub workflow rebuilds and fails when the committed bundle is stale.

**Known limits**

- Host CSS Modules rename classes between DSH releases. Selectors match on the
  readable part of the local class name; a missed match falls back to the
  native style for that control rather than breaking the page.
- The sparkle replaces the host fish mark visually (masked pseudo-element);
  the original SVG remains in the accessibility tree.
- No light palette yet.
- A video longer than 20 s, or imported on a machine without ffmpeg, plays at
  its original resolution; it can still be optimized manually with the command
  above.
- DSH's long-session chat tree is the host's own cost; this bundle does not
  add markup or per-frame work to it.

**License**

Code: MIT. Bundled Roboto (Latin, Apache-2.0) with its license in
`src/fonts/LICENSE-Roboto.txt`. Not affiliated with Google; no Google or
Gemini logo, wordmark, or proprietary Google Sans font is included.
