# Changelog

All notable changes to **pyScratch** are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and [Semantic Versioning](https://semver.org/).
Every update to the repository must bump the version in `package.json` and `js/sb3Bridge.js` (`meta.agent`) and record an entry here so builds are easy to track across lessons and releases.

## [1.14.1] - 2026-12-20

### Added
- **Localized Sound Category Tags in Autocomplete (`js/i18n.js`, `js/autocomplete.js`, `scripts/check-i18n.mjs`, `test/test_roundtrip.js`, 5 HTML files)**:
  - Added `SOUND_TAG_LABELS` (66 entries × 5 locales: `uk`, `en`, `ru`, `pl`, `ko`) and `getSoundTagLabel(tag, lang)` in `js/i18n.js`, covering 100% of tags and fallback synth profiles in `js/scratchSounds.js`.
  - Localized sound tag descriptions in `js/autocomplete.js` with duplicate-label suppression.
  - Extended `scripts/check-i18n.mjs` and Suite 25 in `test/test_roundtrip.js` to enforce 100% 5-locale coverage of all Scratch 3.0 sound tags/profiles, and bumped 4-way cache-busting version to `v1.14.1`.

## [1.14.0] - 2026-12-20

### Added
- **Official 353 Scratch 3.0 Sound Registry & Procedural WAV Packaging (`js/scratchSounds.js`, `js/compiler.js`, `js/sb3Bridge.js`, `js/preview.js`, `js/autocomplete.js`, `js/app.js`, `js/i18n.js`, `style.css`, 5 HTML files)**:
  - Added zero-dependency `js/scratchSounds.js` (~20 KB) bundling all 353 verified official Scratch 3.0 sound names, category tags, 8 thematic synth profiles (`animal`, `vehicle`, `space`, `percussion`, `alarm`, `note`, `effect`, `sport`), `isOfficialScratchSound(name)`, `getSoundSynthProfile(name)`, and deterministic RIFF/WAVE PCM mono 16-bit 22050 Hz `generateProceduralWav(profile)` (<20 KB per profile).
  - Updated `js/compiler.js` (`compileToScratch` collects `referencedSounds`) and `js/sb3Bridge.js` (`ensureReferencedSoundAssets` called automatically in `saveSb3`) so any sound referenced by `play_sound(...)` / `play_sound_until_done(...)` that is missing from `target.sounds` is auto-registered with a valid deterministic `.wav` asset and MD5 `assetId`/`md5ext` (deduplicated per archive; existing custom/uploaded sounds preserved untouched).
  - Upgraded `StagePreview.playSynthSound()` in `js/preview.js` with thematic 8-profile Web Audio synthesis (respecting volume, pitch, and pan effects, and guarded cleanly for headless Node tests).
  - Extended `js/autocomplete.js` (+ `ac_kind_sound` across all 5 locales in `js/i18n.js` and `.ac-kind-sound` styling in `style.css`) to suggest all 353 official Scratch 3.0 sounds and current sprite sounds inside `play_sound("...")` and `play_sound_until_done("...")` string literals by prefix or substring.
  - Added **Suite 25** in `test/test_roundtrip.js`, updated `docs/DSL_REFERENCE.md`, and completed 4-way version sync (`v1.14.0`) across `package.json`, `js/sb3Bridge.js`, `js/app.js`, and all 5 HTML entry points.

## [1.12.0] - 2026-11-29

### Added
- **«New Project» Button & Blank Starter (`js/sb3Bridge.js`, `js/app.js`, `js/i18n.js`, `style.css`, 5 HTML files)**:
  - Added `Sb3Bridge.createBlankProject()` creating a clean white `backdrop1` stage with the centered vector mascot (`Sprite1`, 2 costumes) and `pop` sound.
  - Added **File → New project** (`#btn-new-project-menu`) and a quick `#btn-new-project` button in `.tab-bar-end` across all 5 locales with localized unsaved-changes confirmation and `blank_starter_code`.
- **Redesigned Vector Graphics & Full Mini-Project Templates (`js/sb3Bridge.js`, `js/app.js`)**:
  - Replaced the legacy blue triangle and sparse backdrops with an original 2-pose vector mascot (`PyBot`) and rich vector backdrops (`space_bg`, `level_2`, `grid_bg`, `pong_bg`, `maze_bg`, `clicker_bg`, `quiz_bg`).
  - Added `Sb3Bridge.createTemplateProject(key)` and `applyTemplate(key)` so all 9 lesson templates load full coherent mini-projects (including a mouse-tracking `Paddle` sprite for `pong` and a crisp vector `maze_bg` replacing pen-drawn sticks in `maze`).
- **Tests & 4-Way Version Sync (`test/test_roundtrip.js`, `package.json`, `js/sb3Bridge.js`, `js/app.js`, 5 HTML files)**:
  - Added **Suite 24** covering direction normalization, `preview.stop()` vs `reset()`, `stage.currentCostume`, Scratch 3.0 Cat SVG `viewBox` & 0px idle/Play/Stop shift regression, `createBlankProject()`, all 9 templates, and 5-locale HTML/CSS contracts; synced all 4 version points + `?v=1.12.0` and `#roadmap`.

### Fixed
- **1:1 Scratch 3.0 Stop vs. Green Flag Semantics (`js/preview.js`, `js/app.js`)**:
  - Added `StagePreview.prototype.stop()` and wired `#btn-stop` to it: halts scripts, sounds, TTS, mic, video, BLE, and `ask` prompts, deletes clones, and clears graphic effects & speech bubbles while preserving the active backdrop, sprite positions/directions/costumes, and pen drawings.
  - Fixed `StagePreview.prototype.reset()` to initialize `currentBackdrop` from `stage.costumes[stage.currentCostume]` instead of always forcing `backdrops[0]`.
- **Direction Normalization to `(-180, 180]` (`js/preview.js`, `js/sb3Bridge.js`, `js/app.js`)**:
  - Added `normalizeDirection()` across `turn_right`, `turn_left`, `point_in_direction`, `point_towards`, `if_on_edge_bounce`, `_createActorFromTarget`, `updateSpriteProps`, and `normalizeTeleProp`, eliminating overflow values such as `1170`.
- **Live Stage Selector Thumbnail Sync (`js/layout.js`, `js/app.js`)**:
  - Added `PyScratchLayout.updateStageCard()` and wired `onBackdropChange` to update `stage.currentCostume` and refresh `.stage-selector` immediately whenever the backdrop changes.
- **SVG `viewBox` Costume Metrics Hardening (`js/preview.js`)**:
  - Added `parseSvgViewBoxDims()` in `syncProjectAssets()` and `getCostumeMetrics()` fallback so imported `.sb3` SVG costumes without explicit `width`/`height` attributes (or with fractional `viewBox` dimensions) use their true `viewBox` size instead of Chrome's `300×150` fallback.
- **Palette & Category Rail UI Polish (`style.css`)**:
  - Prevented mid-token line breaks in `.palette-chip` (`white-space: nowrap; text-overflow: ellipsis;` with `218px` `.flyout`) and compacted `.category-item` (`min-height: 44px`, `20px` bubbles, `40px` `+` button) so all 9 core categories + active extensions fit cleanly on `1440×900`.

## [1.11.0] - 2026-11-29

### Added
- **1:1 Scratch 3.0 Extension Library (`+`) (`js/layout.js`, `js/app.js`, `style.css`, 5 HTML files)**:
  - Trimmed the default left category rail (`.category-menu`) to the 9 core Scratch 3.0 categories (`Motion`, `Looks`, `Sound`, `Events`, `Control`, `Sensing`, `Operators`, `Variables`, `My Blocks`), hiding all 11 extensions behind `.ext-hidden` (`data-extension="true"`) while keeping their DOM nodes and `#quick-palette` groups intact.
  - Added a sticky purple `+` button (`#btn-add-extension`) at the bottom of the category rail that opens the `#ext-modal` Extension Library dialog with 11 localized cards (`pen`, `music`, `text2speech`, `translate`, `videoSensing`, `makeymakey`, `wedo2`, `microbit`, `ev3`, `boost`, `gdxfor`), `Added` / `In project` badges, and `×` removal for manually added extensions.
  - Wired `PyScratchLayout.syncExtensions(projectJson.extensions)` into `compileCurrent`, `compileAllTargets`, and `loadProject` so extensions used in code or imported `.sb3` files appear automatically on the rail.
- **1:1 Scratch 3.0 Costumes & Sounds Visual Viewer (`js/sb3Bridge.js`, `js/app.js`, `js/i18n.js`, `style.css`)**:
  - Added `renameCostumeAsset()` and `renameSoundAsset()` in `js/sb3Bridge.js` with uniqueness validation and automatic updates to `looks_costume`, `looks_backdrops`, `event_whenbackdropswitchesto`, and `sound_sounds_menu` block fields.
  - Rebuilt `#view-assets` into a 2-column Scratch 3.0 layout: a `124px` numbered card rail with live SVG/PNG/JPG thumbnails (`URL.revokeObjectURL` cleanup), `↑`/`↓`/`×` actions, and purple `+` upload button; a checkerboard stage preview with `Fit / 50% / 100% / 200%` zoom, toggleable rotation-center crosshair, inline rename, insert-code shortcut, metadata footer, and an honest note that the paint editor is planned separately.
  - Upgraded the Sounds tab with a decoded Web Audio `AudioBuffer` Canvas 2D waveform player (cached per asset, cleared on project load), inline rename, duration/sample-rate metadata, and Play/Stop toggle.
- **1:1 Scratch 3.0 Blocks Inspector (`js/app.js`, `js/i18n.js`, `style.css`)**:
  - Redesigned `#view-blocks` onto a Scratch-style dot-grid workspace with side-by-side compact (`width: fit-content`) script stacks, arched hat blocks, puzzle notches, true C-blocks (`.scratch-cblock` with left spine, `else` bar, bottom closing jaw, and loop icon), inline white value pills (`.sc-pill`) + color swatches, and a `#toggle-block-meta` toolbar switch (OFF by default; line + opcode remain in `title` tooltip and click jumps to code line).
- **Tests & 4-Way Version Sync (`test/test_roundtrip.js`, `package.json`, `js/sb3Bridge.js`, `js/app.js`, 5 HTML files)**:
  - Added **Suite 23** covering `renameCostumeAsset`, `renameSoundAsset`, block menu sync, `.sb3` round-trip, 5-locale Extension Library & Sprite Pane HTML contracts, and v1.11.0 structural contracts; synced all 4 version points + `?v=1.11.0` and `#roadmap` across all 5 locales.

### Fixed
- **Stage Controls & Sprite Pane Layout (`style.css`, `js/layout.js`, 5 HTML files)**:
  - Enlarged `.size-btn` stage toggles (`40×34px` desktop, `20×20px` SVG icons; `44×44px` on mobile) and constrained `.canvas-frame` height so `.sprite-pane` retains at least `220px` on `1440×900` screens with both `.sprite-info` rows visible unclipped.
  - Wrapped `#target-tabs` and `#btn-add-sprite` inside `.sprite-list-wrap` so the purple `+` sprite button never overlaps `.sprite-info` or `.stage-selector`, and gave `.stage-selector` a fixed `88px` column with a localized backdrop counter.

## [1.10.0] - 2026-11-29

### Added
- **Wave C — Asset Manager (`js/sb3Bridge.js`, `js/app.js`, `js/preview.js`, `js/messages.js`, `js/i18n.js`, `style.css`)**:
  - Added pure, unit-tested asset helpers in `js/sb3Bridge.js`: `deleteCostumeAsset`, `reorderCostumeAsset`, `deleteSoundAsset`, and `reorderSoundAsset` with last-costume/last-backdrop protection, `currentCostume` tracking/clamping, and shared-`md5ext` reference-counted garbage collection so assets shared across sprites/Stage are never broken.
  - Added per-asset Up (`↑`), Down (`↓`), Delete (`×`), and Sound Preview (`▶`/`■` via Web Audio `StagePreview.playProjectSound` respecting mute) controls in `#view-assets` for sprites and Stage, syncing `StagePreview.syncProjectAssets()` and IndexedDB autosave immediately.
- **Wave C — Offline Code Autocomplete / IntelliSense (`js/autocomplete.js`, `js/app.js`, `style.css`, 5 HTML files)**:
  - Added zero-dependency `js/autocomplete.js` indexing all built-in DSL commands, reporters, booleans, `@when_*` / `@warp` decorators (with 5-locale descriptions from `PALETTE_TIPS`), Python DSL keywords, and current-sprite symbols (global variables, `self.*` local variables, lists, and `def` procedures).
  - Integrated `#code-autocomplete` (`translate="no" class="notranslate"`) into `#code-editor` with auto-trigger (`>= 2` chars, `@`, `self.`), `Ctrl+Space` manual trigger, caret-relative positioning clamped inside `.code-stage`, keyboard (`ArrowUp`/`ArrowDown`/`Enter`/`Tab`/`Escape`) & mouse (`mousedown` without blur) selection, and Undo-safe insertion via `replaceEditorRange` with smart caret placement inside `()`.
- **Tests & 4-Way Version Sync (`test/test_roundtrip.js`, `package.json`, `js/sb3Bridge.js`, `js/app.js`, 5 HTML files)**:
  - Added **Suite 22** covering Wave E audit regressions (V1–V3), `Sb3Bridge` asset delete/reorder/shared-`md5ext` GC/round-trip, `StagePreview.syncProjectAssets`, and 5-locale `PyScratchAutocomplete` unit tests; synced all 4 version points + `?v=1.10.0` across all 5 HTML files and updated `#roadmap`.

### Fixed
- **Wave E (`v1.9.0`) Audit Fixes (`js/preview.js`, `js/compiler.js`)**:
  - Fixed BLE GATT `connectHardware()` shared `_bleEpoch` race so concurrent hardware connections do not cancel each other and `_disconnectAllHardware()` during a pending `requestDevice()` aborts before calling `gatt.connect()` (V1).
  - Tightened `microbit_display` 25-bit matrix validation in `js/compiler.js` to reject invalid non-`0`/`1`/whitespace characters instead of stripping them silently (V2).
  - Added EV3 dynamic numeric port ID (`'0'..'3'`) normalization in `StagePreview` (V3).

## [1.9.0] - 2026-11-29

### Added
- **Wave E — Robotics & Hardware Extensions (5 official Scratch 3.0 extensions, 53 blocks across `compiler.js`, `decompiler.js`, `messages.js`, `preview.js`, IDE & 5 locales)**:
  - **LEGO WeDo 2.0 (`wedo2_*`, 11 blocks)**: `wedo_motor_on_for`, `wedo_motor_on`, `wedo_motor_off`, `wedo_set_motor_power`, `wedo_set_motor_direction`, `wedo_set_light_color`, `@when_wedo_distance`, `@when_wedo_tilted`, `wedo_distance`, `wedo_tilted`, `wedo_tilt_angle`.
  - **micro:bit (`microbit_*`, 10 blocks)**: `@when_microbit_button_pressed`, `microbit_button_pressed`, `@when_microbit_gesture`, `microbit_display` (with 25-bit 5×5 matrix validation), `microbit_display_text`, `microbit_clear_display`, `@when_microbit_tilted`, `microbit_tilted`, `microbit_tilt_angle`, `@when_microbit_pin_connected`.
  - **LEGO MINDSTORMS EV3 (`ev3_*`, 11 blocks)**: `ev3_motor_clockwise`, `ev3_motor_counter_clockwise`, `ev3_set_motor_power`, `ev3_motor_position`, `@when_ev3_button_pressed`, `@when_ev3_distance_less_than`, `@when_ev3_brightness_less_than`, `ev3_button_pressed`, `ev3_distance`, `ev3_brightness`, `ev3_beep` (with Scratch 3.0 port mappings `A..D` ↔ `0..3` and `1..4` ↔ `0..3`).
  - **LEGO BOOST (`boost_*`, 12 blocks)**: `boost_motor_on_for`, `boost_motor_on_for_rotation`, `boost_motor_on`, `boost_motor_off`, `boost_set_motor_speed`, `boost_set_motor_direction`, `boost_motor_position`, `@when_boost_color`, `boost_seeing_color`, `@when_boost_tilted`, `boost_tilt_angle`, `boost_set_light_color`.
  - **Go Direct Force & Acceleration (`gdxfor_*`, 9 blocks)**: `@when_gdx_gesture`, `@when_gdx_force`, `gdx_force`, `@when_gdx_tilted`, `gdx_tilted`, `gdx_tilt_angle`, `gdx_falling`, `gdx_spin_speed`, `gdx_acceleration`.
- **Lazy Web Bluetooth Bridge & Offline Simulation (`js/preview.js`)**:
  - Added `HARDWARE_BLE_PROFILES`, `createDefaultHardwareState()`, `connectHardware(extId)`, and `_disconnectAllHardware()` (wired into `reset()` and `stop("all")`). Zero overhead when hardware blocks are unused; safe offline/headless defaults (`0` / `false`) without throwing when `navigator.bluetooth` is absent.
- **IDE Palette, API Reference, 5-Locale i18n & 4-Way Version Sync (`style.css`, `js/i18n.js`, `js/layout.js`, `js/app.js`, `js/sb3Bridge.js`, `package.json`, 5 HTML files)**:
  - Added 5 hardware categories, 53 palette chips with 5-locale tooltips (`PALETTE_TIPS: 194×5`), 76 localized core messages (`MESSAGES: 330×5`), API Reference rows (`doc_59`–`doc_63`), updated Honest Limits & `#roadmap` across all 5 HTML pages, and synced all 4 version points + `?v=1.9.0`.
- **Tests (`test/test_roundtrip.js`)**:
  - Updated Suite 13 raw-script preservation examples to `unknownExt_*`, added Suite 20.6 regressions for `v1.8.0` audit fixes, and added Suite 21 covering all 53 Wave E blocks across all 4 layers, 5-locale `formatBlock`, offline defaults, simulated `hardwareState` edge-triggered hats, and mocked Web Bluetooth GATT disconnect on `reset()` / `stop("all")`.

### Fixed
- **Wave D (`v1.8.0`) Audit Fixes (`js/preview.js`)**:
  - Guarded `@when_video_motion_greater_than` with `curMotion >= 0` so negative thresholds never fire when the webcam is off (`-1`).
  - Hardened Makey Makey runtime (`triggerKey`): non-Makey keys now break in-progress sequences, `@when_makey_key_pressed` evaluates dynamic expressions via `evalExpr`, and `@when_makey_sequence_pressed` now uses `_activeMakeyHandlers` re-entry protection.
  - Fixed `computeVideoMotion` to return `{ motion: 0, direction: 0 }` when a sprite's bounding region is completely outside the stage instead of clamping onto edge columns.

## [1.8.0] - 2026-11-29

### Added
- **Video Sensing Extension (`videoSensing_*` across `compiler.js`, `decompiler.js`, `messages.js`, `preview.js`, IDE & 5 locales)**:
  - Added `@when_video_motion_greater_than(threshold)` (`videoSensing_whenMotionGreaterThan`), `video_on(attribute, subject)` (`videoSensing_videoOn` + `videoSensing_menu_ATTRIBUTE` / `videoSensing_menu_SUBJECT`), `video_toggle(state)` (`videoSensing_videoToggle` + `videoSensing_menu_VIDEO_STATE`), and `set_video_transparency(val)` (`videoSensing_setVideoTransparency`) with strict whitelist validation and automatic `"videoSensing"` extension bookkeeping.
  - Added lazy webcam capture (`getUserMedia({ video: true })`), Lucas-Kanade optical motion & direction detection (`computeVideoMotion`), transparent/flipped video layer rendering in `StagePreview.render()` (zero overhead when camera is off), and clean track release on `video_toggle("off")`, `reset()`, `stop("all")`, and late-resolving promises (`_videoEpoch`).
- **Makey Makey Extension (`makeymakey_*` across `compiler.js`, `decompiler.js`, `messages.js`, `preview.js`, IDE & 5 locales)**:
  - Added `@when_makey_key_pressed(key)` (`makeymakey_whenMakeyKeyPressed` + `makeymakey_menu_KEY`) and `@when_makey_sequence_pressed(sequence)` (`makeymakey_whenCodePressed` + `makeymakey_menu_SEQUENCE`) with Scratch 3.0 whitelist validation, automatic `"makeymakey"` extension bookkeeping, key-repeat guard, and 3-second key-sequence history matching (`normalizeMakeyRuntimeKey`, `matchMakeySequence`).
- **IDE Palette, API Reference, 5-Locale i18n & Roadmap (`index.html`, `en/`, `pl/`, `ru/`, `ko/`, `js/i18n.js`, `js/layout.js`, `js/app.js`, `style.css`)**:
  - Added `videoSensing` and `makeymakey` categories, 6 palette chips with 5-locale tooltips, API Reference rows (`doc_56`–`doc_58`), updated `#roadmap` & Honest Limits across all 5 HTML pages, and synced all 4 version points + `?v=1.8.0`.
- **Tests (`test/test_roundtrip.js`)**:
  - Updated Suite 13 unsupported raw-script examples to `wedo2_*` / `ev3_*` and added Suite 20 covering Video Sensing & Makey Makey compilation, idempotent decompilation, whitelists, 5-locale `formatBlock`, optical motion & direction, lazy webcam cleanup/late-resolve guard, and Makey key/sequence runtime.

## [1.7.0] - 2026-11-29

### Added
- **Rotated & Pivot-Offset Bounding Box (`js/preview.js`)**:
  - Added `computeActorBounds()` and `_getActorWorldBounds()` accounting for sprite rotation, `rotationStyle` (`all around`, `left-right`, `don't rotate`), `bitmapResolution`, `size`, and `rotationCenterX`/`rotationCenterY`.
  - Upgraded `if_on_edge_bounce()`, `touching("edge")`, and `_getActorPixelBox()` (`touching_color`, `color_is_touching_color`) to use accurate world bounds with post-bounce recomputation and oversized-sprite jitter protection.
- **Pixel-Accurate Costume Hit-Testing (`js/preview.js`)**:
  - Added cached offscreen alpha masks (`_alphaMaskCache`, pruned in `syncProjectAssets`, capped at 512 px) and world-to-local inverse transforms (`_sampleActorAlphaAtWorld`, `_isPointTouchingActor`, `_areActorsTouching`) for `touching("mouse")`, `touching(sprite)`, and `_handleCanvasClick()`, with graceful AABB fallback in headless mode.
- **Canvas 2D `fisheye` & `whirl` Pixel Warping (`js/preview.js`)**:
  - Added Scratch 3.0–compatible `applyPixelWarp()` and `_warpDrawable()` applied to sprites and Stage backdrops only when `fisheye !== 0 || whirl !== 0` (zero overhead on scenes without warp effects).
- **Live Web Audio Microphone for `loudness()` (`js/preview.js`)**:
  - Added lazy `navigator.mediaDevices.getUserMedia({ audio: true })` + Web Audio `AnalyserNode` RMS sampling (`computeRmsLoudness`, `_initMic`, `_getMicLoudness`, `_stopMic`) for `loudness()` and `@when_greater_than("loudness", val)`, returning `0..100` when active, `-1` when denied/unavailable (Scratch 3.0 standard), and releasing microphone tracks cleanly on `reset()` and `stop("all")`.
- **On-Page Update History & Roadmap (`index.html`, `en/`, `pl/`, `ru/`, `ko/`)**:
  - Added a localized Update History & Roadmap section (`#roadmap`) across all 5 locale pages showing shipped releases (`v1.5.0–1.7.0`) and planned milestones (`v1.8` Video Sensing + Makey Makey, `v1.9` LEGO WeDo 2.0 + robotics/hardware, `v1.10` Asset Manager & Autocomplete), and updated the Honest Limits notes.
- **Tests & 4-Way Version Sync (`test/test_roundtrip.js`, `package.json`, `js/sb3Bridge.js`, `js/app.js`, 5 HTML files)**:
  - Added Suite 19 covering rotated/pivot-offset bounds, alpha-mask donut/hole hit-testing, `fisheye`/`whirl` pixel warping, and mocked microphone `loudness()` lifecycle & cleanup; synced all 4 version points + `?v=1.7.0`.

## [1.6.0] - 2026-11-29

### Added
- **Pythonic 1-Based List & String DSL (`js/compiler.js`, `js/decompiler.js`, `js/preview.js`)**:
  - Added 1-based list indexing (`bag[i]`, `self.bag[i]` -> `data_itemoflist`) and indexed assignment (`bag[i] = val`, `self.bag[i] = val`, plus compound `+=`, `-=`, `*=`, `/=` -> `data_replaceitemoflist`), executing cleanly in `StagePreview` including the synchronous `@warp` fast-path.
  - Added `in` and `not in` membership operators for both lists (`data_listcontainsitem`) and strings (`operator_contains`), with automatic compile-time and runtime disambiguation between known lists and string expressions.
  - Upgraded `len(x)` to dispatch to `data_lengthoflist` for known global/local lists while keeping `operator_length` for strings and `length_of(s)`.
  - Updated `decompileTarget` to emit idiomatic Pythonic syntax (`bag[i]`, `bag[i] = val`, `len(bag)`, `x in bag`, `x not in bag`, `sub in s`, `sub not in s`) when list names are valid collision-free identifiers, automatically falling back to `list_*` / `local_list_*` / `contains(...)` for names with spaces, reserved/builtin collisions, variable collisions, or unreferenced solo lists.
- **Bidirectional Block Comment Round-Trip (`js/compiler.js`, `js/decompiler.js`)**:
  - Preserves Scratch block comments (`target.comments`) on recompiled DSL blocks as leading Python `#` comments (including multi-line comments and comments on hats, `def` / `@warp`, loops, `if`/`elif`, and statements), and compiles both leading and inline trailing `#` comments back into `target.comments` with `block.comment` back-references while skipping line-1 decompiler headers.
- **Hardening & Tests (`js/compiler.js`, `js/preview.js`, `test/test_roundtrip.js`)**:
  - Switched compiler symbol tables (`variables`, `localVariables`, `lists`, `localLists`, `procedures`, `generatedComments`) to `Object.create(null)` to eliminate prototype collisions (`toString`, `constructor`, `valueOf`).
  - Added pre-execution AST list scanning in `StagePreview._prepareActorAst` so empty-list checks (`"0" in empty_bag`, `len(empty_bag)`) evaluate accurately before the first `list_add`.
  - Added Suite 18 in `test/test_roundtrip.js` and updated 4-way version sync + `?v=1.6.0` across all 5 locale pages.

## [1.5.2] - 2026-11-29

### Fixed
- **Empty Boolean Condition Slots (`js/decompiler.js`)**: Empty `control_if`, `control_if_else`, `control_repeat_until`, `control_wait_until`, and `operator_not` condition inputs now decompile as `False` instead of `0`, preventing `CompileError` when recompiling Scratch `.sb3` projects with disabled/empty condition blocks.
- **Prototype-Safe Variable & Procedure Storage (`js/preview.js`)**: Initialized `vars`, `lists`, `localVars`, `localLists`, and `procedures` with `Object.create(null)` and guarded `Var` reads with `hasOwnProperty`, eliminating `Object.prototype` leaks (`toString`, `constructor`, `valueOf`).
- **Signed Infinity Comparisons (`js/preview.js`)**: `_toNumericIfValid()` now accepts `Infinity` and `-Infinity` instead of falling back to string comparison (`-Infinity < -100` now evaluates to `true`, matching Scratch 3.0).
- **Custom Procedure & Sanitized Variable Collision Protection (`js/decompiler.js`)**: Reserved all built-in DSL command/reporter names in `usedFnNames` so a custom block named `move` decompiles as `def move_2(...)` without hijacking `motion_movesteps`, and added per-scope `varId` deduplication so colliding sanitized names (`"a b"` vs `"a-b"`) emit distinct identifiers (`a_b`, `a_b_2`).
- **4-Way Version Sync & Cache-Busting (`index.html`, `en/`, `ru/`, `pl/`, `ko/`, `test/test_roundtrip.js`)**: Updated `?v=1.5.2` across all 5 locale pages and added a Suite 17 gate enforcing `package.json` === `sb3Bridge.js` === `app.js` === 5 HTML `?v=`.

## [1.5.1] - 2026-11-29

### Fixed
- **Cache-Busting for Static Assets (`index.html`, `en/`, `ru/`, `pl/`, `ko/`)**: Appended `?v=1.5.1` to `style.css` and all local `js/*.js` script tags across all 5 locale pages so Cloudflare/browser edge caches cannot serve stale JS alongside updated HTML.
- **Stale Autosave Upgrade (`js/app.js`)**: Tagged autosave snapshots with `decompilerVersion` and `userEdited`; when reloading an unedited `.sb3` snapshot saved by an older pyScratch version, the IDE now keeps the freshly re-decompiled code from `project.json` instead of replaying stale decompiler output.
- **Scratch 3.0 Runtime Edge Cases (`js/preview.js`)**:
  - Fixed boolean-number equality (`true == 1`, `false == 0`) in `_equalsValues`.
  - Switched `not`, `and`, `or`, `If`, `RepeatUntil`, and `wait_until` to `_toBoolean()` so `"false"` and `"0"` behave as falsy like Scratch 3.0.
  - Fixed `_getActorHalfSize` to return `{ halfW: 0, halfH: 0 }` for `0×0` SVG costumes instead of falling back to `24×24`.
  - Fixed `switch_costume` and `_applySwitchBackdrop` numeric indexing to use `Math.round()` with cyclic modulo wrapping.
  - Increased synchronous `@warp` frame safety budget to `1500 ms` so heavy 3D frames do not prematurely abort on slower devices.

## [1.5.0] - 2026-11-29

### Fixed
- **3D & Pen Rendering Parity (`js/preview.js`)**:
  - Switched Pen color model from CSS HSL to exact Scratch 3.0 HSB/HSV (`hsbToCssRgba` / `rgbToHsb`), fixing white-washed flares (`brightness=100` in HSL became `#FFFFFF` instead of vivid hue).
  - Fixed `pen_down()` single-point dot rendering using `arc() + fill()` (with fallback for minimal mocks), so Pen-based 3D spheres and point clouds render instead of disappearing as zero-length strokes.
  - Added numeric 24-bit RGB and 32-bit ARGB color parsing (`_parseColorToRgba`) for `set_pen_color()`, `touching_color()`, and `color_is_touching_color()`.
  - Fixed `pen_stamp()` to stamp hidden sprites (`visible: true` override) like Scratch 3.0, and clamped `penSize` to Scratch's `1..1200` range.
- **Scratch 3.0 Math, Reporters & Dynamic Size Clamping (`js/preview.js`)**:
  - Replaced JS `%` with Euclidean `scratchMod`, updated `/` by `0` to return `Infinity`/`-Infinity`/`NaN`, increased `sin`/`cos`/`tan` precision to 10 decimals with `tan(90) = Infinity` / `tan(270) = -Infinity`, and preserved full floating-point precision in `x_position()`, `y_position()`, `direction()`, `size()`, `distance_to()`, and `attribute_of()`.
  - Implemented dynamic costume-based `set_size` / `change_size` clamping (supporting the 0×0 / big-costume 3D trick).
- **Zero-Promise Synchronous `@warp` Fast-Path (`js/preview.js`)**:
  - Added `_canRunSync`, `_execBlockSync`, and `_execSyncPrimitive` so `@warp` procedures without async waits execute synchronously without per-statement Promise microtasks (with a 500 ms safety deadline), and removed per-statement `render()`/`_emitTelemetry()` spam outside loops.
- **Complex `.sb3` Decompiler & Compiler Parity (`js/decompiler.js`, `js/compiler.js`)**:
  - Decompiler now emits `for _ in range(n):` for plain `control_repeat` blocks (preserving `for i in range(n):` only when strictly matching the compiler's counter fold), preventing shadowing of user variables named `i` (e.g., `i = -1; i += 2` in 3D vertex loops).
  - Preserved original Scratch variable names containing spaces or punctuation (`"Cam Z"`, `"Cam Dir"`) across decompile → recompile and in `StagePreview` (`_resolveVarAccess`, monitors), preventing duplicate variables and desynced monitors.
  - Added `list_contents(name)` / `local_list_contents(name)` (`[13, listName, listId]` & `data_listcontents`), `data_variable` reporter support, legacy Scratch 2.0 Pen opcodes (`pen_setPenHueToNumber`, `pen_changePenHueBy`, `pen_setPenShadeToNumber`, `pen_changePenShadeBy`), double-minus guard `-(-x)` in `operator_subtract`, and a `procNameByCode` pre-pass resolving colliding procedure name prefixes.
  - Added scientific notation literals (`1e-7`, `2.5E+3`), `"other scripts in stage"` in `stop()`, and printable punctuation keys in `KEY_OPTIONS` (`js/compiler.js`).
- **Browser Auto-Translate Protection (`index.html`, `en/`, `ru/`, `pl/`, `ko/`)**:
  - Added `translate="no" class="notranslate"` to the code editor (`#code-editor`, `#code-highlight`, `.editor-wrap`) and command palette (`#quick-palette`) across all 5 locale pages so browser auto-translate cannot mangle Python keywords or commands.

### Added
- **Tests (`test/test_roundtrip.js`)**: Added Suite 17 covering all 3D/Pen, HSB, numeric RGB/ARGB, `pen_down` dot, hidden `pen_stamp`, `for _ in range` non-shadowing, `"Cam Z"` sanitized variable preservation, scientific notation, `list_contents`, `proccode` collisions, Euclidean `mod`, trig precision, `1/0 = Infinity`, dynamic `set_size`, synchronous `@warp` 2100-iteration performance, and 5-locale `notranslate` HTML checks. The test suite now has 17 sections.

## [1.4.1] - 2026-11-26

### Added
- **Stage-only embed (`?embed=stage`)**: shows just the stage with the green flag, stop and sound buttons, without the menu, code editor, sprite pane or stage footer. The page reports the height of the stage block to its parent with `postMessage({ type: 'pyscratch:height', height })`, so a blog card can size the iframe. Like `?embed=1`, it never reads or writes the saved draft. Used by the Python ↔ Scratch cards in sivochka.com blog posts together with `?code=` and `?autorun=1`.

## [1.4.0] - 2026-11-20

### Added
- **Three-language core messages (`js/messages.js`)**: a new catalog with the same keys and placeholders in `uk`, `en` and `ru` for everything the core modules show to a learner. `js/compiler.js`, `js/decompiler.js` and `js/sb3Bridge.js` now look their text up through `tr('key', { params })` and no longer contain hard-coded Ukrainian strings. The pages load `js/messages.js` before the core modules; in Node the modules `require` it.
- **Tests (`test/test_roundtrip.js`)**: Suite 16 checks key and placeholder parity across the three languages, that every `tr()` key exists, that the core modules contain no Cyrillic text, single-pass placeholder formatting, per-language compiler errors and hints, decompiled headers and block labels, and that every template and the starter code compiles in all three languages. The test suite now has 16 sections.

### Changed
- **Compiler diagnostics in the page language (`js/compiler.js`)**: syntax errors, "did you mean" hints, unsupported-statement hints (`break`, `while`, `import`, …), whitelist errors (`set_effect`, `key_pressed`, …) and Stage-only/sprite-only errors now appear in English on `/en/` and in Russian on `/ru/`; Ukrainian stays the default.
- **Block tree and generated code comments (`js/decompiler.js`)**: block labels in the Blocks tab, the header of decompiled scripts and the comments for unknown or raw blocks follow the page language. `formatBlock` is the new neutral name; `formatBlockUk` stays as an alias.
- **`.sb3` errors (`js/sb3Bridge.js`)**: messages for broken archives, missing `project.json`, unsupported assets and sprite rename/delete problems are localized.
- **Templates, starter code and docs examples (`js/app.js`, `js/i18n.js`)**: the 9 lesson templates, the code of a new sprite and the API reference examples use English or Russian comments and phrases on the matching page (`SNIPPET_L10N`, `starter_sprite_code`).
- **Language switch keeps your work (`js/app.js`)**: switching between `uk`, `en` and `ru` with unsaved changes saves the draft first and restores it on the new page; the confirmation only appears when the draft cannot be saved. The switch waits (up to 1.5 s) for the IndexedDB snapshot, so uploaded costumes, sounds and an opened `.sb3` come along too.
- **Interface placeholders (`js/i18n.js`)**: `t()` fills `{…}` placeholders in a single pass, like `js/messages.js`, so a sprite name containing `{x}` is not expanded twice.
- **Docs**: `README.md`, `CONTRIBUTING.md`, `TODO.md`, `docs/DSL_REFERENCE.md` and `AGENTS.md` describe the message catalog and the three-language rule for new blocks and errors.

## [1.3.0] - 2026-11-20

### Added
- **LocalStorage Autosave & Unsaved Guard (`js/app.js`, `js/i18n.js`)**: Automatically saves active project scripts to `localStorage` (`pyscratch_autosave_v1`, 500 ms debounce + `pagehide`/`beforeunload` flush), restores drafts on reload (unless `?embed=1`, `?code=`, or `?snippet=` is specified), and prompts before leaving with unsaved edits or resetting a dirty template.
- **Full-Project Autosave in IndexedDB (`js/app.js`)**: Alongside the `localStorage` code draft, a snapshot of `project.json` plus all costumes and sounds is kept in IndexedDB (`pyscratch_autosave`), so a reload also restores sprite positions/sizes, added sprites, uploaded costumes/sounds/backdrops and an opened `.sb3` file. Uploading assets now marks the project as changed, and an opened `.sb3` is snapshotted immediately. The full restore never overwrites work typed before IndexedDB answers.
- **Smart Palette Insertion (`js/app.js`)**: A palette chip lands on its own line with the indentation of the surrounding script (one level deeper after a `:` line) instead of being glued to the code at the caret; `@hat`/`def` chips go to column 0 after the end of the current script so they never split it; reporters clicked inside an argument (`goto(|0, 0)`) replace the literal under the caret.
- **Delete Sprite Confirmation (`js/app.js`, `js/i18n.js`)**: Deleting a sprite now requires explicit confirmation via localized `confirm()` in `uk`, `en`, and `ru`.
- **Editable Stage Telemetry (`index.html`, `en/`, `ru/`, `style.css`, `js/app.js`, `js/layout.js`)**: `X`, `Y`, `Size`, and `Direction` under the stage are now directly editable `<input type="number">` fields with focus-guard during 60 FPS playback, `Enter`/`Escape` handling, and automatic disabling when the Stage is selected.
- **Localized Palette Tooltips (`js/i18n.js`)**: Every command chip across all 13 palette categories now displays a localized `title` tooltip explaining what the command does in `uk`, `en`, and `ru`.
- **Stage Fullscreen Mode (`index.html`, `en/`, `ru/`, `style.css`, `js/layout.js`)**: Added a fullscreen stage toggle button (`#btn-stage-fullscreen`) with `Esc` exit and responsive stage scaling.
- **Live On-Stage Monitors & Sliders (`index.html`, `en/`, `ru/`, `style.css`, `js/preview.js`, `js/app.js`)**: Renders visible `projectJson.monitors` and runtime `show_variable` / `show_list` overlays directly over the 480×360 stage (`default`, `large`, interactive `slider`, and scrollable `list` modes) with collision-free auto-placement (`layoutMonitors`) and diffed DOM updates.
- **Tests (`test/test_roundtrip.js`)**: Added Suite 15 covering float/int `random()`, `bitmapResolution` scaling, 15 px Scratch stage fencing, on-stage monitor layout & slider updates, and 3-locale HTML + palette tooltip coverage. The test suite now has 15 sections.

### Fixed
- **Native Undo (`Ctrl+Z`) After Palette Clicks (`js/app.js`, `js/layout.js`)**: Palette chip insertions, `Tab`, and auto-indented `Enter` now go through `replaceEditorRange` (`execCommand('insertText')` with `setRangeText` fallback) while preserving cursor selection on `mousedown`, keeping the browser's native Undo stack intact.
- **Floating-Point `random(a, b)` (`js/compiler.js`, `js/preview.js`)**: Preserves decimal literals (`0.0`, `1.0`) in AST and `.sb3` output and matches `scratch-vm` float vs. integer random semantics.
- **HiDPI `bitmapResolution` Scaling (`js/preview.js`)**: Costumes with `bitmapResolution > 1` are now scaled by `1 / bitmapResolution` in both rendering and bounding-box sizing.
- **Scratch 3.0 Stage Fencing (`js/preview.js`)**: `moveActorTo()` now keeps at least a 15 px visible margin of the sprite costume inside the 480×360 stage instead of hard-clamping sprite centers to ±240/±180.

- **Review fixes before release (`js/compiler.js`, `js/preview.js`, `js/app.js`)**: double negation of a float literal (`- -2.0`) no longer writes `"--2.0"` (read by Scratch as 0) into the `.sb3`; `if_on_edge_bounce` clamps the sprite half-size to the stage so sprites bigger than the stage no longer jitter; `pen_down()` stamps a dot like Scratch; focusing and leaving the X/Y/Size/Direction fields without an edit no longer freezes the live runtime position into the project; the IndexedDB snapshot is written even when `localStorage` is blocked and is skipped on restore when a newer draft exists; on-stage monitors of sprite-local variables show that sprite's value instead of the selected sprite's; Tab and Enter auto-indent keep plain insertion (smart placement applies only to palette/doc clicks), and command chips never land inside an argument.

## [1.2.3] - 2026-11-18

### Fixed
- **Guide & FAQ (`index.html`, `ru/`)**: Scratch 3.0 shows "Load from your computer" untranslated in every locale (scratch-gui shared message without l10n), so the uk/ru guide and FAQ now quote it as-is instead of an invented translation.

## [1.2.2] - 2026-11-18

### Fixed
- **Guide (`index.html`)**: the Scratch 3.0 menu item is quoted with its real Ukrainian label «Файл → Вивантажити на ваш комп’ютер».

## [1.2.1] - 2026-11-18

### Added
- **Page heading (`index.html`, `en/`, `ru/`)**: the menu-bar tagline is now a localized, keyword-bearing `<h1>` that keeps the `pyScratch` brand (uk: "Scratch на Python онлайн", en: "Scratch to Python converter online", ru: "Scratch в Python онлайн"). It no longer uses `data-i18n`, so the page language always wins.
- **Static guide & FAQ below the IDE (`index.html`, `en/`, `ru/`, `style.css`)**: a crawlable, localized section explaining what pyScratch does, how to open an `.sb3` online and convert it to Python step by step, what the DSL supports, its honest limits, privacy (everything runs in the browser) and a 7-question FAQ. The same questions and answers are mirrored as a `FAQPage` node in each page's JSON-LD `@graph`. Hidden in `?embed=1` mode.

### Changed
- **Layout (`style.css`)**: the page can now scroll vertically; the menu bar and IDE still fill exactly the first screen (`.gui` height is `100dvh` minus `--menu-bar-h`). Between 821 px and 1100 px the H1 moves to its own row instead of being hidden.

## [1.2.0] - 2026-11-17

### Added
- **Touching hat (`js/compiler.js`, `js/decompiler.js`, `js/preview.js`)**: `@when_touching("Sprite2" | "edge" | "mouse")` compiles to `event_whentouchingobject` with an `event_touchingobjectmenu` shadow, decompiles back to the same DSL and fires in `StagePreview` on the rising edge of touching.
- **Music extension**: `play_drum`, `rest`, `play_note`, `set_instrument`, `set_tempo`, `change_tempo` and the `tempo()` reporter (`music_*` with `music_menu_DRUM`, `music_menu_INSTRUMENT` and `note` shadows); `"music"` is added to / removed from `projectJson.extensions` automatically. The preview has a small Web Audio synth (oscillator + noise drums) that respects the mute toggle and waits `beats × 60 / tempo` seconds.
- **Text to Speech & Translate extensions**: `speak`, `set_voice`, `set_language`, `translate(text, lang)` and `language()` (`text2speech_*`, `translate_*`). The preview speaks through `speechSynthesis` when available (respecting mute); `translate()` returns the text unchanged because the preview never uses the network.
- **Boolean custom-block arguments**: `def jump(height, flag: bool):` compiles to a `%b` argument with `argument_reporter_boolean`, decompiles back to `flag: bool`, and the preview coerces such arguments to booleans.
- **Monitors**: `show_variable` / `hide_variable` / `show_list` / `hide_list` now keep a hidden monitor entry (id, `data_variable` / `data_listcontents`, sprite binding, default position) in `projectJson.monitors`; the existing orphan cleanup removes them with their variable. The IDE variable watch hides names hidden this way.
- **IDE (`index.html`, `en/`, `ru/`, `js/app.js`, `js/i18n.js`, `style.css`)**: new Music, Text to Speech and Translate palette categories, `@when_touching` and `: bool` palette entries, API reference rows and uk/en/ru labels.
- **Docs (`docs/DSL_REFERENCE.md`)**: new sections 12 (Music) and 13 (Text to Speech & Translate); URL parameters moved to section 14.
- **Tests (`test/test_roundtrip.js`)**: Suite 14 covers compile / decompile / second-round idempotency, extension bookkeeping, monitors and the preview runtime of all Stage 5 blocks; the file now has 14 test sections.

### Changed
- Suite 13 now uses `makeymakey_*` / `videoSensing_*` opcodes as the "DSL cannot express this" examples, because `event_whentouchingobject` and `music_*` are supported blocks now.
- Extension bookkeeping in the compiler is generic (`pen`, `music`, `text2speech`, `translate`) and based on the opcodes present in any target.

## [1.1.0] - 2026-11-17

### Fixed
- **IDE & Snippet Routing (`js/app.js`)**: Switching to a snippet while the Stage tab is active now targets the first sprite instead of overwriting Stage scripts; `.sb3` download `URL.revokeObjectURL` is deferred so Safari/WebKit downloads complete reliably; PNG compression preserves alpha transparency instead of converting transparent costumes to JPEG.
- **Decompiler (`js/decompiler.js`, `js/app.js`)**: Sanitized custom procedure argument reporters to match `def` parameters (`step size` -> `step_size`); added cycle protection in `decompileChain`, `decompileReporter`, and `renderBlocksTree`; quoted non-numeric values in type `4..8` shadows.
- **StagePreview Runtime (`js/preview.js`)**: Fixed `show_variable(self.var)` / `hide_variable(self.var)` monitor name resolution; added `NaN`/non-numeric guards in `moveActorTo`, `_glideToCoords`, turns, and direction updates; closed active `ask()` prompts when `stop("other scripts in sprite")` cancels the asking script.
- **Bridge & i18n (`js/sb3Bridge.js`, `js/i18n.js`)**: Validated non-empty `targets` in `loadSb3`, prevented `assetsMap` from overwriting `project.json` in `saveSb3`, and avoided `$` replacement-pattern corruption in `i18n.t()`.
- **Previous Audit Batch (`d8c4f44`)**: Compiler orphan cleanup (`_pyCompiledOwned`), `while !=` simplification, `when_key_pressed` repeat guard, `stop("all")` `ask()` cleanup, `clearRect`, Scratch-compatible comparisons, WAV chunk `0` handling, and CI Node 22 alignment.

### Added
- **Versioning Policy**: Added mandatory SemVer versioning workflow (`package.json`, `js/sb3Bridge.js`, `CHANGELOG.md`, `CONTRIBUTING.md`, `README.md`).
- **Regression Tests (`test/test_roundtrip.js`)**: Added Suite 11 and Suite 12 covering all reliability audit fixes. The file now has 13 test sections in total.

## [1.0.0] - 2026-11-16

### Added
- Initial public release of pyScratch: bidirectional Python DSL ↔ Scratch 3.0 (`.sb3`) compiler and decompiler, 480×360 Canvas 2D `StagePreview`, `.sb3` ZIP bridge, `.sb3` Inspector & Asset Optimizer, UK/EN/RU localization (`js/i18n.js`), and 9 learning templates (including `pong`, `maze`, and `clicker`).
