# Contributing to pyScratch

Welcome to **pyScratch**! Thank you for helping build an open-source, zero-dependency bridge between visual Scratch 3.0 programming and text-based Python.

We welcome pull requests and issues of all sizes — from implementing additional Scratch 3.0 blocks and runtime behaviors to improving diagnostics, tests, localizations, and documentation.

## Architecture Overview

`pyScratch` is intentionally **zero-dependency** and runs directly in modern browsers and Node.js without a bundler, transpiler, or build step:

| Component | Purpose |
| --- | --- |
| [`js/compiler.js`](js/compiler.js) | Tokenizes Python DSL source (`tokenize`), parses into an AST (`parse`), emits localized `CompileError` diagnostics, and compiles ASTs into Scratch 3.0 `project.json` blocks, variables, lists, comments, broadcasts, custom procedures, and extensions (`compileToScratch`). |
| [`js/decompiler.js`](js/decompiler.js) | Decompiles Scratch 3.0 `target.blocks` back into 4-space-indented Python DSL (`decompileTarget`) and generates localized block labels for the visual block tree inspector (`formatBlock`, alias `formatBlockUk`). |
| [`js/preview.js`](js/preview.js) | `StagePreview` 480×360 Canvas 2D execution engine supporting multi-sprite ASTs, clones, `@warp` procedures, Pen HSV drawing/stamping, graphic effects, Web Audio playback/synthesis, input/color sensing, and live telemetry. |
| [`js/sb3Bridge.js`](js/sb3Bridge.js) | Packs and unpacks `.sb3` ZIP archives (`loadSb3`, `saveSb3`), computes RFC 1321 MD5 hashes (`md5`), generates default SVG costumes/backdrops, and auto-packages deterministic procedural `.wav` sounds. |
| [`js/scratchSounds.js`](js/scratchSounds.js) | Official 353 Scratch 3.0 sound registry and 8-profile thematic procedural WAV synthesizer. |
| [`js/autocomplete.js`](js/autocomplete.js) | Offline Python DSL and sound-name autocomplete engine shared by the browser IDE and Node.js tests. |
| [`js/layout.js`](js/layout.js) | Scratch 3.0 workbench layout controller (menus, tabs, category rail, Extension Library modal, palette flyout, stage size toggle, sprite list). |
| [`js/inspector.js`](js/inspector.js) | Analyzes `.sb3` limits (5 MB `project.json`, 10 MB per asset), detects orphan scripts, and removes unused assets. |
| [`js/i18n.js`](js/i18n.js) | 5-locale (`uk`, `en`, `pl`, `ru`, `ko`) UI strings, palette tooltips, and compact language switcher across `/`, `/en/`, `/pl/`, `/ru/`, and `/ko/`. |
| [`js/messages.js`](js/messages.js) | 5-locale (`uk`, `en`, `pl`, `ru`, `ko`) message catalog for core modules: compiler diagnostics, block tree labels, generated code comments, and `.sb3` bridge errors (`tr('key', { params })`). |
| [`js/app.js`](js/app.js) | Browser IDE controller wiring target tabs, syntax highlighting, 13 templates (`SNIPPETS` + `SNIPPET_L10N`), autosave, on-stage monitors, API reference (`API_DOCS`), URL parameters, and `.sb3` file I/O (with [`index.html`](index.html) and [`style.css`](style.css)). |
| [`vendor/jszip.min.js`](vendor/jszip.min.js) | Bundled JSZip (`v3.10.1`) providing offline `.sb3` compression/decompression in both the browser and Node.js. |
| [`test/test_roundtrip.js`](test/test_roundtrip.js) | Automated **25-suite** Node.js test suite verifying MD5 hashing, assets, DSL compilation, idempotent round-trip decompilation, block labels, `.sb3` ZIP I/O, headless `StagePreview` execution, hardware extensions, 4-way version sync (Suite 17), and 353 official Scratch 3.0 sounds / `.sb3` WAV packaging (Suite 25). |
| [`scripts/check-i18n.mjs`](scripts/check-i18n.mjs) | 5-locale parity gate verifying 100% key coverage across `js/i18n.js`, `js/messages.js`, `js/layout.js`, all 5 HTML entry points, and `sitemap.xml`. |

## 4-Step Workflow for Adding a Scratch 3.0 Block or Feature

Every Scratch 3.0 block or runtime change must update all 4 layers together:

1. **Add Compilation Support (`js/compiler.js`)**
   - Implement statement, reporter, or hat-decorator parsing and compilation (`compileStmt`, `compileCallStmt`, `compileReporter`, or `compileToScratch`).
   - Emit exact Scratch 3.0 `opcode`, `inputs`, `fields`, shadow blocks/menus, and `mutation` metadata (plus any required `extensions` entries).

2. **Add Decompilation & Block Label (`js/decompiler.js`, `js/messages.js`)**
   - Reconstruct the Python DSL construct in `decompileTarget` (`decompileChain` / `decompileReporter`) so that compiling and decompiling any supported script is **100% round-trip idempotent**.
   - Add an inspector label for the opcode via `tr('blk_…', { … })` and add translations for **all 5 languages** (`uk`, `en`, `pl`, `ru`, `ko`) in [`js/messages.js`](js/messages.js). Never hard-code user-facing text in core modules.

3. **Add Runtime Simulation Behavior (`js/preview.js`)**
   - Implement the matching runtime behavior inside `StagePreview` so the 480×360 Canvas 2D stage simulator matches Scratch 3.0 semantics (including sprite/clone state, layering, rendering, audio, or sensing as needed).

4. **Add Tests & Update Docs (`test/test_roundtrip.js`, `docs/DSL_REFERENCE.md`, `CHANGELOG.md`)**
   - Add both round-trip (`Python -> .sb3 -> Python -> .sb3`) and `StagePreview` execution assertions to `test/test_roundtrip.js`.
   - Run all verification gates and confirm they exit with code `0`:
     ```bash
     node --check js/*.js
     npm test                     # npm.cmd test on Windows PowerShell
     node scripts/check-i18n.mjs
     ```
   - Document the new syntax, arguments, and opcode mapping in [`docs/DSL_REFERENCE.md`](docs/DSL_REFERENCE.md).

## Code Style & Invariants

- **Vanilla ES6+ only**: Write browser- and Node-compatible ES6+ JavaScript using the existing IIFE/UMD pattern — do not introduce build tools, TypeScript compilation steps, or external npm runtime dependencies.
- **2-space JavaScript indentation**: All `.js` files (`js/*.js`, `test/*.js`) use 2 spaces per indentation level.
- **4-space Python DSL indentation**: Generated DSL output (`js/decompiler.js`), templates (`js/app.js`), tests, and documentation examples must use 4 spaces per indentation level.
- **Five languages, always (`uk`, `en`, `pl`, `ru`, `ko`)**: Every user-facing string must exist in all 5 locales — UI text and tooltips in [`js/i18n.js`](js/i18n.js), layout labels in [`js/layout.js`](js/layout.js), core-module messages in [`js/messages.js`](js/messages.js), and template strings in `SNIPPET_L10N` ([`js/app.js`](js/app.js)). Keep placeholders (`{line}`, `{name}`) identical across locales and verify with `node scripts/check-i18n.mjs`.
- **Browser auto-translate protection**: Preserve `translate="no" class="notranslate"` on `#quick-palette`, `.editor-wrap`, `#code-highlight`, and `#code-editor` across all 5 HTML files.
- **Lossless round-trip invariant**: Every supported Python DSL program compiled with `compileToScratch`, saved/loaded via `.sb3`, and decompiled with `decompileTarget` must produce valid Python DSL that re-compiles cleanly with identical Scratch semantics.
- **UI & Scratch 3.0 Style Guide**: All visual changes to HTML or [`style.css`](style.css) must follow [`docs/STYLE_GUIDE.md`](docs/STYLE_GUIDE.md) (1:1 Scratch 3.0 color tokens, light `#E5F0FF`/`#F9F9F9` workspace, `#855CD6` topbar, and legacy `--wp-*` alias invariants).

## Versioning Policy (4-Way Sync Enforced by Suite 17)

To make builds easy to track across lessons, student links, and exported `.sb3` files, **every functional release must bump all 4 version points synchronously**:

- **Format**: Semantic Versioning (`MAJOR.MINOR.PATCH`), e.g. `1.14.1`:
  - `PATCH` (`1.14.X`): bug fixes, reliability improvements, documentation or test updates.
  - `MINOR` (`1.X.0`): new Scratch 3.0 blocks, runtime features, templates, or UI capabilities.
  - `MAJOR` (`X.0.0`): breaking changes to Python DSL syntax or `.sb3` project structure.
- **Where to update synchronously**:
  1. `"version"` in [`package.json`](package.json)
  2. `meta.agent` (`'pyScratch-X.Y.Z'`) in [`js/sb3Bridge.js`](js/sb3Bridge.js)
  3. `DECOMPILER_VERSION` (`'X.Y.Z'`) in [`js/app.js`](js/app.js)
  4. `?v=X.Y.Z` on `style.css` and all local `js/*.js` across all 5 HTML entry points (`index.html`, `en/index.html`, `pl/index.html`, `ru/index.html`, `ko/index.html`) + a dated entry in [`CHANGELOG.md`](CHANGELOG.md)

## Pull Request Process

1. Fork the repository and create a branch from `main` (for example, `feat/glide-to-block`).
2. Keep changes focused and follow the 4-step workflow above.
3. Bump all 4 version points + `CHANGELOG.md` when making a functional release.
4. Verify `node --check js/*.js`, `npm test`, and `node scripts/check-i18n.mjs` all exit with code `0`.
5. Open a Pull Request and complete the checklist in [`.github/PULL_REQUEST_TEMPLATE.md`](.github/PULL_REQUEST_TEMPLATE.md).
