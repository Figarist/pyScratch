# pyScratch

> **Live Online Browser IDE:** [**https://sivochka.com/pyScratch/**](https://sivochka.com/pyScratch/)
>
> Open `.sb3` files (via file picker or Drag-and-Drop), write or edit Python DSL / Scratch 3.0 scripts, run them live on the 480x360 Canvas 2D stage, manage sprites/costumes/sounds, and download the updated `.sb3` project directly in your browser — **zero installation or PC download required**.

**pyScratch** (`v1.14.1`) is a zero-build, browser-based bidirectional converter and educational IDE between a Python-inspired DSL and native Scratch 3.0 (`.sb3`) project archives. It combines a real-time 480x360 Canvas 2D stage simulator, a Scratch block tree inspector, offline DSL autocomplete, an official 353-sound Scratch 3.0 library with `.sb3` WAV packaging, an interactive Sprite & Asset Manager, and a lossless round-trip decompiler — all running locally in the browser with no external runtime dependencies. The entire IDE is available in 5 languages: Ukrainian ([`/`](https://sivochka.com/pyScratch/)), English ([`/en/`](https://sivochka.com/pyScratch/en/)), Polish ([`/pl/`](https://sivochka.com/pyScratch/pl/)), Russian ([`/ru/`](https://sivochka.com/pyScratch/ru/)), and Korean ([`/ko/`](https://sivochka.com/pyScratch/ko/)).

## Architecture Flow

```mermaid
flowchart LR
  DSL["Python DSL Editor + Autocomplete"] --> COMP["js/compiler.js (AST -> Scratch 3.0 JSON)"]
  COMP --> PREV["js/preview.js (480x360 StagePreview + Web Audio)"]
  COMP --> SB3["js/sb3Bridge.js (ZIP + MD5 + 353-Sound WAV Packaging)"]
  SB3 -->|"export .sb3"| FILE[".sb3 Archive"]
  FILE -->|"load / drop .sb3"| SB3
  SB3 --> DEC["js/decompiler.js (Lossless Python DSL + Block Tree)"]
  DEC --> DSL
```

## Key Features

- **Bidirectional Compilation & Lossless Round-Trip Decompilation** ([`js/compiler.js`](js/compiler.js) ↔ [`js/decompiler.js`](js/decompiler.js))
  - Tokenizes, parses into an AST, and compiles Python-like scripts directly into Scratch 3.0 `project.json` block graphs, global/sprite-local variables & lists (with 1-based Pythonic `list[i]` / `in` / `len(list)`), `#` ↔ `target.comments` round-trip, broadcasts, custom procedures (`My Blocks` including `@warp` run-without-screen-refresh), and extensions.
  - Supports Scratch 3.0 core categories plus **Pen** (exact HSB/HSV + alpha), **Music**, **Text to Speech**, **Translate**, **Video Sensing**, **Makey Makey**, and robotics/hardware extensions (**LEGO WeDo 2.0**, **micro:bit**, **LEGO EV3**, **LEGO BOOST**, **Go Direct Force & Acceleration**).
  - Decompiles existing `.sb3` `target.blocks` back into clean, 4-space-indented Python DSL (`decompileTarget(target, stageTarget)`) with idempotent round-trip stability, distinguishing Stage-global state from sprite-local `self.var` / `local_list_*`.
  - Reports friendly `CompileError` diagnostics with exact line numbers in all 5 locales (`uk`, `en`, `pl`, `ru`, `ko`; see [`js/messages.js`](js/messages.js)).
- **Official 353 Scratch 3.0 Sound Registry & `.sb3` WAV Auto-Packaging** ([`js/scratchSounds.js`](js/scratchSounds.js) + [`js/sb3Bridge.js`](js/sb3Bridge.js))
  - Ships a verified registry of all **353 official Scratch 3.0 sounds** with offline autocomplete inside `play_sound(...)` / `play_sound_until_done(...)`.
  - Plays thematic 8-profile procedural Web Audio synthesis in `StagePreview` and deterministically synthesizes & packages valid PCM `.wav` assets (with RFC 1321 MD5 hashes) into exported `.sb3` archives automatically.
- **Full `.sb3` ZIP Packaging, Asset Management & Drag-and-Drop** ([`js/sb3Bridge.js`](js/sb3Bridge.js) + [`vendor/jszip.min.js`](vendor/jszip.min.js))
  - Opens and exports Scratch 3.0 `.sb3` archives (`loadSb3`, `saveSb3`) powered by bundled JSZip (`v3.10.1`), including browser-wide **Drag-and-Drop `.sb3`** import (`#drop-overlay`).
  - Provides sprite & asset management helpers (`renameSprite`, `deleteSprite`, `updateSpriteProps`, `addCostumeAsset` for `.svg`/`.png`/`.jpg` with SVG `viewBox` hardening, and `addSoundAsset` for `.wav`/`.mp3`).
- **Live 480x360 Canvas 2D Stage Simulator** ([`js/preview.js`](js/preview.js))
  - Executes multi-sprite projects directly from compiled ASTs with Scratch coordinates (`x: -240..240`, `y: -180..180`), `layerOrder` sorting, rotated bounds, alpha-mask hit-testing, and 15 px edge fencing.
  - Supports clones (up to Scratch's 300-clone cap with isolated clone-local state), synchronous zero-Promise `@warp` procedures, broadcasts, Pen drawing/stamping, graphic effects (`color`, `ghost`, `brightness`, `pixelate`, `mosaic`, `fisheye`, `whirl`), live mic `loudness`, Web Audio `.wav`/`.mp3` playback with `volume`/`pitch`/`pan`, interactive `ask()`/`answer()` overlays, stage dragging, and live telemetry.
- **1:1 Scratch 3.0 Educational Browser IDE & 13 Templates** ([`index.html`](index.html), [`js/app.js`](js/app.js), [`js/layout.js`](js/layout.js), [`js/autocomplete.js`](js/autocomplete.js), [`style.css`](style.css))
  - Scratch 3.0 light workbench with live syntax highlighting, offline DSL autocomplete, line-number error markers, 4-space `Tab` / `:` auto-indentation, `Ctrl+Enter` / `Cmd+Enter` run shortcut, **New Project**, 1:1 Stop/Play, fullscreen stage, on-stage variable/list monitors (including sliders), and autosave (`localStorage` + IndexedDB).
  - Multi-target tab switcher (`Stage`, `Sprite1`, `+` sprite creation), interactive block tree inspector (`formatBlock`), Sprite & Asset Manager, Extension Library modal, and **13 localized learning templates**:
    - Core & games (10): `hexagon`, `functions`, `arrows`, `clones`, `quiz`, `else`, `levels`, `pong`, `maze`, `clicker`
    - LEGO WeDo 2.0 robotics (3): `wedo_milo`, `wedo_animal`, `wedo_car`

## Quick Start

### 1. Use Online or Run Locally in the Browser

- **Online (No Setup):** Open [**https://sivochka.com/pyScratch/**](https://sivochka.com/pyScratch/) in any modern browser.
- **Local static server:**

  ```bash
  python3 -m http.server 8000
  ```

  Then open `http://localhost:8000/`.

### URL Query Parameters (Embed, Sharing & External Bridges)

| Parameter | Example | Behavior |
| --- | --- | --- |
| `?embed=1` | `?embed=1` (or `true`) | Compact `embed-mode` layout for iframes. |
| `?embed=stage` | `?embed=stage&code=QGd...&autorun=1` | Stage-only iframe; posts `{ type: 'pyscratch:height', height }` to the parent page. |
| `?snippet=<name>` | `?snippet=wedo_milo` | Preloads one of the 13 built-in templates in the active page language. |
| `?code=<base64url>` | `?code=QGd...` | Decodes a UTF-8 Base64URL-encoded Python DSL script into the active editor (used by **Share** and external links such as `lego-catalog`). Overrides `?snippet`. |
| `?name=<title>` | `?code=...&name=AT-AT` | Sets a custom project/export filename when loading from a shared link. |
| `?tab=<id>` | `?code=...&tab=blocks` | Opens a specific workspace tab on load (e.g., `blocks`). |
| `?dl=1` | `?code=...&dl=1` | Automatically triggers `.sb3` download when loaded via `?code=` (also accepts `true`). |
| `?autorun=1` | `?embed=1&snippet=clones&autorun=1` | Automatically compiles and runs the project on load (also accepts `true`). |

Without `?embed`, `?snippet`, or `?code`, the IDE restores the last project saved in the browser.

### 2. Run the Automated Gates

```bash
node --check js/*.js         # syntax check all JS modules
npm test                     # node test/test_roundtrip.js (25 test suites; use npm.cmd test on Windows PowerShell)
node scripts/check-i18n.mjs  # 5-locale i18n parity gate (uk, en, pl, ru, ko) + HTML & sitemap check
```

## Project Architecture

| File | Role & Responsibilities |
| --- | --- |
| [`index.html`](index.html), [`en/`](en/index.html), [`pl/`](pl/index.html), [`ru/`](ru/index.html), [`ko/`](ko/index.html) | 5 localized HTML entry points with canonical URLs, `hreflang`, strict `'self'` CSP, and browser auto-translate protection on editor/palette elements. |
| [`style.css`](style.css) | Scratch 3.0 1:1 light theme ([`docs/STYLE_GUIDE.md`](docs/STYLE_GUIDE.md)), responsive grid, syntax highlighting tokens, sprite/asset manager forms, and `?embed=` layouts. |
| [`js/compiler.js`](js/compiler.js) | Lexer (`tokenize`), recursive-descent AST parser (`parse`), localized `CompileError` diagnostics, and Scratch 3.0 block generator (`compileToScratch`). |
| [`js/decompiler.js`](js/decompiler.js) | Lossless Scratch 3.0-to-Python DSL decompiler (`decompileTarget`) and localized block tree inspector formatter (`formatBlock`, alias `formatBlockUk`). |
| [`js/preview.js`](js/preview.js) | `StagePreview` 480x360 Canvas 2D execution engine (clones, `@warp`, Pen HSV, graphic effects, rotated hit-testing, Web Audio, telemetry). |
| [`js/sb3Bridge.js`](js/sb3Bridge.js) | `.sb3` ZIP pack/unpack bridge (`loadSb3`, `saveSb3`), RFC 1321 `md5` hasher, deterministic `.wav` asset auto-packaging, and sprite/asset management APIs. |
| [`js/scratchSounds.js`](js/scratchSounds.js) | Official 353 Scratch 3.0 sound library registry + 8-profile thematic procedural WAV synthesizer. |
| [`js/autocomplete.js`](js/autocomplete.js) | Offline Python DSL & sound-name autocomplete engine (works in browser and Node.js tests). |
| [`js/layout.js`](js/layout.js) | Scratch 3.0 editor layout controller (menu bar, tabs, category column, Extension Library modal, palette flyout, stage size toggle, sprite pane). |
| [`js/app.js`](js/app.js) | Browser IDE controller wiring editor highlighting, 13 templates (`SNIPPETS` + `SNIPPET_L10N`), autosave, monitors, `API_DOCS`, Drag-and-Drop `.sb3`, URL parameters, and Share. |
| [`js/inspector.js`](js/inspector.js) | `.sb3` project analyzer and optimizer (5 MB `project.json` / 10 MB asset limits, unused asset cleanup). |
| [`js/i18n.js`](js/i18n.js), [`js/messages.js`](js/messages.js), `js/default-lang-*.js` | 5-locale (`uk`, `en`, `pl`, `ru`, `ko`) UI strings, palette tooltips, core-module diagnostics/block labels, and per-locale bootstrap defaults. |
| [`vendor/jszip.min.js`](vendor/jszip.min.js) | Bundled JSZip `v3.10.1` for offline `.sb3` compression/decompression. |
| [`test/test_roundtrip.js`](test/test_roundtrip.js) | 25-suite Node.js verification suite covering MD5, assets, compilation, round-trip stability, `StagePreview`, hardware extensions, 4-way version sync (Suite 17), and 353 sounds / `.sb3` WAV packaging (Suite 25). |
| [`scripts/check-i18n.mjs`](scripts/check-i18n.mjs) | 5-locale i18n parity gate across `js/i18n.js`, `js/messages.js`, `js/layout.js`, all 5 HTML entry points, and `sitemap.xml`. |

## Documentation & Versioning

- **[Changelog](CHANGELOG.md)** — Full release history and version tracking. Every release enforces **4-way version sync** (checked by Suite 17): `package.json`, `js/sb3Bridge.js` (`meta.agent`), `js/app.js` (`DECOMPILER_VERSION`), and `?v=` query strings across all 5 HTML entry points + `CHANGELOG.md`.
- **[Python DSL Reference](docs/DSL_REFERENCE.md)** — Complete specification of supported Python DSL syntax, decorators, extensions, and Scratch 3.0 opcode mappings.
- **[Style Guide](docs/STYLE_GUIDE.md)** — Scratch 3.0 1:1 visual token and layout rules.
- **[Contributing Guide](CONTRIBUTING.md)** — Architecture overview, 4-step block workflow, 5-locale rules, and PR checklist.
- **[License](LICENSE)** — MIT License terms.

## Contributing & Open Source

Pull Requests and Issues are welcome! Read **[CONTRIBUTING.md](CONTRIBUTING.md)** for the zero-dependency architecture, 4-step workflow (`compiler.js` → `decompiler.js` → `preview.js` → `test_roundtrip.js`), and 5-locale / 4-way version sync gates.

## Educational Mission & Author

Created by **Ihor Sivochka / Figarist ([sivochka.com](https://sivochka.com))** as an open-source educational platform to help students transition smoothly from visual Scratch 3.0 blocks to text-based Python programming.
