<p align="center"><img src="docs/preview.svg" alt="Gemini Aurora preview" width="640"></p>

# Gemini Aurora

A dark-only Gemini Neural Expressive-inspired skin plugin for the DeepSeek Harness Web GUI: gradient sparkle, aurora hero, capsule composer, tonal activity cards and a local wallpaper library.

[简体中文](README.md) · [English](README.en.md)

[![check](https://github.com/gzg66/dsh-gemini-skin/actions/workflows/check.yml/badge.svg)](https://github.com/gzg66/dsh-gemini-skin/actions/workflows/check.yml)
[![license: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

## Features

- **Gemini-style surface**: gradient four-point sparkle, aurora hero, 28 px capsule composer, tonal activity cards, Google-stack font fallback.
- **Glass material**: off / clear / frosted / liquid. Default frosted; large panels automatically fall back to clear over a video wallpaper, while the composer, menus and overlays keep their blur. Full blur over video can be forced.
- **Dark only**: every rule is scoped to `body[data-ds-dark-theme]`; light mode stays native DSH.
- **Local wallpaper library**: images (JPG/PNG/WebP/GIF/AVIF) and MP4/WebM; history, opacity, delete, dedupe; files stay in the plugin's `wallpapers/` folder.
- **Automatic video lightening**: importing a 4K/AV1 video uses an optional local ffmpeg to create a 1080p H.264 copy and poster, which is played instead of the source.
- **Settings panel**: **Settings → Gemini 皮肤** for motion tier, aurora strength, wallpaper opacity, current wallpaper and history.
- **Performance first**: static working ring, no per-frame gradient/shadow repaint, decorative loops pause off-focus, poster-only history thumbnails.

## Compatibility

- Targets the **DeepSeek Harness Web GUI**; requires DSH `>=0.2.2-rc.5 <0.3.0` (tested with `0.2.2-rc.5`).
- Dark mode only; light mode shows the untouched native UI.
- Client bundle plus one same-origin loopback wallpaper service; no telemetry, no third-party requests.
- Registers no single-occupant slot and does not patch DSH source; enable/disable to switch skins.

## Install

### From GitHub or a local directory (current)

```sh
git clone https://github.com/gzg66/dsh-gemini-skin.git
```

In the DSH Web GUI open **Plugins → Add plugin**, select the cloned `dsh-gemini-skin` directory, enable **Gemini Aurora skin**, then reload the page once.

A newly inserted plugin row may need a DSH restart; after that a page reload loads the client bundle.

### Plugin Market

> **Why is it not in the DSH plugin market yet?** The market reads npm packages and index sources (`dshopen.org`, the official catalog); a GitHub repository alone is not indexed. This package has no npm release and is prepared for a pinned Git commit submission to Open Plugin Market; it stays out of market search until that review passes.

## Usage

1. Open **Settings → Gemini 皮肤**.
2. **Motion**: `完整` / `轻柔` / `关闭`; `关闭` stops decorative motion and the video wallpaper.
3. **Glass**: `关闭` / `通透` / `磨砂` / `液态`. Default frosted; large panels degrade automatically over video, with a “video also blurs” switch.
4. **Aurora**: adjusts the blue/violet/pink glow on the empty home page.
5. **Current wallpaper**: pick an image or MP4, set opacity, remove it.
6. **History**: click a poster to apply it again; deleting an entry removes its files from disk.
7. Decorative motion and the video pause when the window loses focus or the tab is hidden, and resume when you return.

Wallpapers live in the plugin's `wallpapers/` folder with metadata in `wallpapers/index.json`; settings are stored in the current browser's `localStorage`. The folder is git-ignored and not part of the repository.

## Performance

The skin is a long-lived stylesheet over a long-lived page, so the budget is “does it add per-frame work?” It does not:

| Source | CPU (headless Edge, software decode, i5-10400, 10 s) |
| --- | --- |
| 3378×1900 AV1 60 fps | ≈ 6.6 cores |
| 3840×2160 H.264 60 fps | ≈ 4.0 cores |
| 1920×1080 H.264 30 fps | ≈ 0.6 cores |

- The working state uses a static gradient ring instead of repainting an 820 px capsule and its 48 px shadow every frame.
- The hero title is a static gradient; streaming text keeps its gradient without a frame-by-frame shimmer.
- Remaining loops are transform/opacity only and pause on window blur/tab hide.
- Settings history renders poster images, never a `<video>` thumbnail.
- A 1080p H.264 wallpaper variant brings the video cost from several cores to well under one.
- Glass defaults to frosted with large panels auto-degraded over video; wide `backdrop-filter` only runs on still backgrounds or when blur is forced, avoiding a per-frame video resample.

### ffmpeg for video optimization

Automatic light copies need a local **ffmpeg** (GPL, not bundled). It is looked up at:

1. `GEMINI_SKIN_FFMPEG`
2. `~/.local/share/dsh-gemini-skin/ffmpeg`
3. the plugin's `vendor/ffmpeg`
4. `ffmpeg` on `PATH`

Without ffmpeg the original plays unchanged; videos longer than 20 s are not transcoded automatically. To do it by hand:

```sh
ffmpeg -i original.mp4 -vf "scale=1920:1080:force_original_aspect_ratio=increase,crop=1920:1080,fps=30" \
  -c:v libx264 -profile:v high -crf 22 -pix_fmt yuv420p \
  -movflags +faststart -an 1080p.mp4
```

Then update `file`, `originalFile`, `poster` and `optimized` in `wallpapers/index.json`.

## Development

```sh
npm run build   # inline src/ into lib/client.js
npm run check   # syntax-check host and client
```

`lib/client.js` is committed so installation needs no build step. GitHub Actions rebuilds and fails if the committed bundle is stale.

## Layout

```text
index.js                 host half: /gemini-skin/wallpapers loopback service
lib/client.js            built client bundle
src/client.template.js   client source (stylesheet, settings page, wallpaper)
src/styles/              stylesheet sources
cordis.patch.yml         bundle patch
locale/                  zh / en metadata (market title, description, detail image)
docs/                    preview.svg and the plugin detail page image
wallpapers/              runtime wallpaper folder (git-ignored)
```

## Known limits

- DSH CSS Modules rename classes between releases; selectors match the readable local name. A missed match falls back to native styling rather than breaking the page.
- The sparkle visually replaces the host fish mark with a masked pseudo-element; the original SVG stays in the accessibility tree.
- No light palette yet.
- Videos longer than 20 s, or imported on a machine without ffmpeg, keep their original resolution; use the command above to optimize manually.
- DSH's long-session chat tree is the host's own cost; this bundle adds no DOM or per-frame work to it.
- Forcing full-surface blur over a video wallpaper (“video also blurs”) adds significant GPU cost; the default degrades automatically.

## Uninstall

Disable or remove **Gemini Aurora skin** in **Plugins** and reload to return to the native UI; files in `wallpapers/` can be deleted manually.

## License

Code MIT. Bundled Roboto (Latin, Apache-2.0) with its license in `src/fonts/LICENSE-Roboto.txt`. Not affiliated with Google; no Google/Gemini logo, wordmark or proprietary Google Sans font is included.
