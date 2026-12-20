const assert = require('assert');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

// Load local JSZip for full binary .sb3 archive round-trip testing
global.JSZip = require('../vendor/jszip.min.js');

const {
  md5,
  createDefaultProject,
  addSpriteToProject,
  renameSprite,
  deleteSprite,
  updateSpriteProps,
  addCostumeAsset,
  addSoundAsset,
  loadSb3,
  saveSb3,
  getTargetAssets
} = require('../js/sb3Bridge.js');
const { compileToScratch, CompileError, tokenize, parse } = require('../js/compiler.js');
const { decompileTarget, formatBlockUk } = require('../js/decompiler.js');
const { StagePreview } = require('../js/preview.js');
const Inspector = require('../js/inspector.js');
const I18n = require('../js/i18n.js');

async function runAllTests() {
  console.log('--- 1. Testing RFC 1321 MD5 (ASCII, UTF-8 & Binary WAV) ---');
  for (const sample of ['', 'abc', 'Scratch 3.0 УКРАЇНА 🚀', '<svg width="480"></svg>']) {
    const expected = crypto.createHash('md5').update(Buffer.from(sample, 'utf8')).digest('hex');
    const actual = md5(sample);
    assert.strictEqual(actual, expected, `MD5 mismatch for "${sample}"`);
  }

  console.log('--- 2. Testing Default Project, WAV Sound Assets & Add Sprite ---');
  const { projectJson, assetsMap } = createDefaultProject();
  assert.strictEqual(projectJson.targets.length, 2);
  const stage = projectJson.targets[0];
  const sprite1 = projectJson.targets[1];

  // Verify every costume and sound md5ext exists in assetsMap and matches actual content MD5
  for (const t of projectJson.targets) {
    for (const c of t.costumes) {
      assert(assetsMap.has(c.md5ext), `Missing costume asset ${c.md5ext}`);
      assert.strictEqual(md5(assetsMap.get(c.md5ext)), c.assetId, 'Costume assetId must match MD5');
    }
    for (const s of t.sounds) {
      assert(assetsMap.has(s.md5ext), `Missing sound asset ${s.md5ext}`);
      assert.strictEqual(md5(assetsMap.get(s.md5ext)), s.assetId, 'Sound assetId must match MD5');
    }
  }

  const sprite2 = addSpriteToProject(projectJson, assetsMap);
  assert.strictEqual(sprite2.name, 'Sprite2');
  assert.strictEqual(projectJson.targets.length, 3);

  console.log('--- 3. Testing Full DSL Compilation, Custom Procedures, Elif, Lists, Clones & Negative Literals ---');
  const ADVANCED_PYTHON = `# === СКРИПТ ГРАВЦЯ (Sprite1) ===

def draw_poly(sides, length):
    for i in range(sides):
        move(length)
        turn_right((360 / sides))

@when_flag_clicked
def main():
    switch_backdrop("space_bg")
    goto(-150, -40)
    pen_clear()
    set_pen_color("#00ffcc")
    set_pen_size(3)
    pen_down()
    draw_poly(6, 75)
    pen_up()
    pen_stamp()

    score = 0
    score += 5
    score -= 2
    list_clear("bag")
    list_add("bag", "ключ")

    if (score >= 10):
        say("Перемога!", 2)
    elif (score <= 3):
        think("Треба ще балів", 1)
    else:
        say("Нормально")

    while not (key_pressed("space") or touching("edge")):
        change_x(4)
        if (x_position() != 0):
            if_on_edge_bounce()
        wait(0.1)

    play_sound("pop")
    create_clone("myself")
    broadcast("level_up")
    stop("all")

@when_cloned
def on_clone_2():
    change_effect("color", 25)
    glide(0.5, 100, 80)
    delete_this_clone()

@when_key_pressed("space")
def on_key_space():
    change_y(50)
    wait(0.3)
    change_y(-50)

@when_backdrop_switches("level_2")
def on_level_2():
    goto(-120, 0)
    say("Рівень 2 почався!", 2)

@when_message_received("level_up")
def on_level_up():
    next_costume()
`;

  const res = compileToScratch(ADVANCED_PYTHON, sprite1, stage, projectJson);
  assert.strictEqual(res.usesPen, true);
  assert(projectJson.extensions.includes('pen'), 'Pen extension must be enabled');

  // Verify negative literal folding (-150 is stored directly as "-150", NOT operator_subtract(0, 150))
  const gotoBlock = Object.values(sprite1.blocks).find((b) => b.opcode === 'motion_gotoxy');
  assert(gotoBlock, 'motion_gotoxy block should exist');
  assert.deepStrictEqual(gotoBlock.inputs.X, [1, [4, '-150']], 'Negative numbers must be folded into literal -150');

  // Verify control_stop has required Scratch 3.0 mutation
  const stopBlock = Object.values(sprite1.blocks).find((b) => b.opcode === 'control_stop');
  assert(stopBlock && stopBlock.mutation && stopBlock.mutation.hasnext === 'false', 'control_stop must have mutation');

  // Verify global variables and lists are created on Stage so all sprites share them
  const stageVarNames = Object.values(stage.variables).map((v) => v[0]);
  assert(stageVarNames.includes('score'), 'Variable "score" should be registered on Stage');
  const stageListNames = Object.values(stage.lists).map((l) => l[0]);
  assert(stageListNames.includes('bag'), 'List "bag" should be registered on Stage');

  // Verify custom procedure (My Block) generation
  const procDef = Object.values(sprite1.blocks).find((b) => b.opcode === 'procedures_definition');
  const procCall = Object.values(sprite1.blocks).find((b) => b.opcode === 'procedures_call');
  assert(procDef && procCall, 'Custom procedure definition and call blocks must exist');
  assert.strictEqual(procCall.mutation.proccode, 'draw_poly %s %s');

  console.log('--- 4. Testing Lossless Decompilation & Round-Trip Stability ---');
  const decompiled1 = decompileTarget(sprite1);
  assert(decompiled1.includes('def draw_poly(sides, length):'), 'Should decompile custom def');
  assert(decompiled1.includes('draw_poly(6, 75)'), 'Should decompile custom call');
  assert(decompiled1.includes('goto(-150, -40)'), 'Should preserve negative numbers without (0 - 150)');
  assert(decompiled1.includes('if (score >= 10):'), 'Should decompile >= cleanly');
  assert(decompiled1.includes('elif (score <= 3):'), 'Should reconstruct elif and <= cleanly');
  assert(decompiled1.includes('if (x_position() != 0):'), 'Should decompile != cleanly');
  assert(decompiled1.includes('@when_cloned'), 'Should decompile @when_cloned');

  // Re-compile the decompiled Python and decompile again — must be 100% identical!
  compileToScratch(decompiled1, sprite1, stage, projectJson);
  const decompiled2 = decompileTarget(sprite1);
  assert.strictEqual(decompiled2, decompiled1, 'Decompiled code must be 100% idempotent on second round-trip');

  console.log('--- 5. Testing Ukrainian Block Formatter (formatBlockUk) ---');
  for (const bId of Object.keys(sprite1.blocks)) {
    const b = sprite1.blocks[bId];
    if (b.shadow) continue;
    const info = formatBlockUk(bId, sprite1.blocks);
    assert(info.label && info.label.length > 0);
  }

  console.log('--- 6. Testing Binary .sb3 ZIP Save & Load Round-Trip ---');
  const zipUint8 = await saveSb3(projectJson, assetsMap, 'uint8array');
  assert(zipUint8.byteLength > 1000, 'Generated .sb3 archive should be non-empty');

  const unpacked = await loadSb3(zipUint8);
  assert.strictEqual(unpacked.projectJson.targets.length, 3);
  const unpackedDecompiled = decompileTarget(unpacked.projectJson.targets[1]);
  assert.strictEqual(unpackedDecompiled, decompiled1, 'Unpacked .sb3 must decompile to identical Python code');

  console.log('--- 7. Testing StagePreview Execution Engine (Headless Canvas Mock) ---');
  const mockCtx = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    font: '',
    fillRect() {},
    clearRect() {},
    beginPath() {},
    moveTo() {},
    lineTo() {},
    closePath() {},
    stroke() {},
    fill() {},
    save() {},
    restore() {},
    translate() {},
    rotate() {},
    scale() {},
    drawImage() {},
    roundRect() {},
    fillText() {},
    measureText: (t) => ({ width: String(t).length * 7 })
  };
  global.document = {
    createElement: () => ({ width: 480, height: 360, getContext: () => mockCtx })
  };
  global.window = { addEventListener() {} };

  const sim = new StagePreview({ width: 480, height: 360, getContext: () => mockCtx });
  const simCode = `
def step_forward(dist):
    move(dist)

@when_flag_clicked
def run():
    goto(10, 20)
    points = 5
    points += 7
    list_add("items", "sword")
    step_forward(30)
`;
  const simAst = parse(tokenize(simCode));
  await sim.runAst(simAst);
  assert.strictEqual(Math.round(sim.sprite.x), 40, 'Sprite should move from x=10 by 30 steps to x=40');
  assert.strictEqual(Math.round(sim.sprite.y), 20, 'Sprite y should be 20');
  assert.strictEqual(sim.vars.points, 12, 'Variable points should equal 12');
  assert.deepStrictEqual(sim.lists.items, ['sword'], 'List items should contain "sword"');

  console.log('--- 8. Testing Friendly Ukrainian Compiler Error Diagnostics ---');
  assert.throws(
    () => compileToScratch('@when_flag_clicked\ndef main()\n    move(10)\n', sprite1, stage, projectJson),
    (err) => err instanceof CompileError && err.line === 2 && err.message.includes('двокрапку')
  );
  assert.throws(
    () => compileToScratch('@when_flag_clicked\ndef main():\n  move(10)\n    move(20)\n   move(30)\n', sprite1, stage, projectJson),
    (err) => err instanceof CompileError && err.line === 5 && err.message.includes('відступ')
  );
  assert.throws(
    () => compileToScratch('@when_flag_clicked\ndef main():\n    say("Привіт)\n', sprite1, stage, projectJson),
    (err) => err instanceof CompileError && err.line === 3 && err.message.includes('Незакритий')
  );

  console.log('--- 9. Testing Full 1:1 Scratch 3.0 Parity & End-to-End Integration ---');
  const pProj = createDefaultProject();
  const pJson = pProj.projectJson;
  const pAssets = pProj.assetsMap;
  const pStage = pJson.targets[0];
  const pSprite = pJson.targets[1];
  const pSprite2 = addSpriteToProject(pJson, pAssets, 'Target2');

  const PARITY_PYTHON = `# === СПРОБА ПОВНОГО ПАРИТЕТУ (Sprite1) ===

@warp
def fast_accumulate(limit):
    for i in range(limit):
        warp_sum += i

@when_flag_clicked
def main():
    self.hp = 100
    self.hp -= 25
    local_list("local_bag")
    local_list_add("local_bag", "map")
    local_list_add("local_bag", "gem")
    local_list_insert("local_bag", 1, "compass")
    local_list_replace("local_bag", 2, "golden_map")
    idx_loc = local_list_index_of("local_bag", "golden_map")
    item_loc = local_list_item("local_bag", 1)
    len_loc = local_list_length("local_bag")
    has_loc = local_list_contains("local_bag", "gem")
    local_list_delete("local_bag", 3)
    local_list_clear("local_bag_tmp")

    local_list("ui_local")
    show_list("ui_local")
    hide_list("ui_local")
    show_variable(self.hp)
    hide_variable(self.hp)

    list_clear("shared_bag")
    list_add("shared_bag", "alpha")
    list_add("shared_bag", "beta")
    idx_shared = list_index_of("shared_bag", "beta")
    show_variable("idx_shared")
    hide_variable("idx_shared")
    show_list("shared_bag")
    hide_list("shared_bag")

    glide_to(0, "random")
    switch_backdrop_and_wait("level_2")
    go_to_layer("front")
    change_layer("backward", 1)

    set_sound_effect("pitch", 20)
    change_sound_effect("pan", -10)
    clear_sound_effects()

    set_drag_mode("draggable")
    attr_x = attribute_of("x position", "Sprite1")
    hit_red = touching_color("#ff0000")
    hit_pair = color_is_touching_color("#ff0000", "#00ff00")
    yr = current_time("year")
    d2k = days_since_2000()
    uname = username()
    loud = loudness()

    s_len = len("hello")
    m_exp = exp(0)
    m_pow10 = pow10(2)
    m_tan = tan(45)
    m_asin = asin(1)
    m_acos = acos(1)
    m_atan = atan(1)
    m_ln = ln(1)
    m_log = log(100)

    warp_sum = 0
    fast_accumulate(20)

@when_greater_than("timer", 0.01)
def on_timer_gt():
    gt_count += 1
`;

  // 9a. Compile & verify local vars, local lists, @warp mutation, and opcodes
  const pCompiled = compileToScratch(PARITY_PYTHON, pSprite, pStage, pJson);
  const pStageVarNames = Object.values(pStage.variables).map((v) => v[0]);
  const pSpriteVarNames = Object.values(pSprite.variables).map((v) => v[0]);
  assert(pSpriteVarNames.includes('hp'), 'self.hp must be stored on sprite.variables');
  assert(!pStageVarNames.includes('hp'), 'self.hp must NOT be stored on stage.variables');

  const pStageListNames = Object.values(pStage.lists).map((l) => l[0]);
  const pSpriteListNames = Object.values(pSprite.lists).map((l) => l[0]);
  assert(pSpriteListNames.includes('local_bag'), 'local_bag must be stored on sprite.lists');
  assert(pSpriteListNames.includes('ui_local'), 'ui_local must be stored on sprite.lists');
  assert(!pStageListNames.includes('local_bag'), 'local_bag must NOT be on stage.lists');
  assert(pStageListNames.includes('shared_bag'), 'shared_bag must be stored on stage.lists');

  const warpProto = Object.values(pCompiled.blocks).find((b) => b.opcode === 'procedures_prototype');
  const warpCall = Object.values(pCompiled.blocks).find((b) => b.opcode === 'procedures_call');
  assert(warpProto && warpProto.mutation && warpProto.mutation.warp === 'true', '@warp prototype must have warp="true"');
  assert(warpCall && warpCall.mutation && warpCall.mutation.warp === 'true', '@warp call must have warp="true"');

  const expectedOpcodes = [
    'motion_glideto',
    'looks_switchbackdroptoandwait',
    'looks_gotofrontback',
    'looks_goforwardbackwardlayers',
    'sound_seteffectto',
    'sound_changeeffectby',
    'sound_cleareffects',
    'event_whengreaterthan',
    'sensing_of',
    'sensing_touchingcolor',
    'sensing_coloristouchingcolor',
    'sensing_setdragmode',
    'sensing_current',
    'sensing_dayssince2000',
    'sensing_username',
    'sensing_loudness',
    'data_itemnumoflist',
    'data_showvariable',
    'data_hidevariable',
    'data_showlist',
    'data_hidelist',
    'operator_length',
    'operator_mathop'
  ];
  const blockOpcodes = new Set(Object.values(pCompiled.blocks).map((b) => b.opcode));
  for (const op of expectedOpcodes) {
    assert(blockOpcodes.has(op), `Expected compiled opcode "${op}"`);
  }

  // 9b. formatBlockUk must return non-empty labels for all blocks and Ukrainian labels for all hat/statement blocks
  const statementAndHatOpcodes = new Set([
    'procedures_definition',
    'procedures_call',
    'event_whenflagclicked',
    'event_whengreaterthan',
    'control_repeat',
    'data_setvariableto',
    'data_changevariableby',
    'data_addtolist',
    'data_deleteoflist',
    'data_deletealloflist',
    'data_insertatlist',
    'data_replaceitemoflist',
    'data_showvariable',
    'data_hidevariable',
    'data_showlist',
    'data_hidelist',
    'motion_glideto',
    'looks_switchbackdroptoandwait',
    'looks_gotofrontback',
    'looks_goforwardbackwardlayers',
    'sound_seteffectto',
    'sound_changeeffectby',
    'sound_cleareffects',
    'sensing_setdragmode'
  ]);
  for (const bId of Object.keys(pCompiled.blocks)) {
    const b = pCompiled.blocks[bId];
    if (b.shadow) continue;
    const info = formatBlockUk(bId, pCompiled.blocks);
    assert(info.label && info.label.length > 0, `formatBlockUk label missing for ${b.opcode}`);
    if (statementAndHatOpcodes.has(b.opcode)) {
      assert.notStrictEqual(info.label, b.opcode, `formatBlockUk should provide Ukrainian label for ${b.opcode}`);
    }
  }

  // 9c. Decompilation & 2nd round-trip idempotency
  const pDec1 = decompileTarget(pSprite, pStage);
  assert(pDec1.includes('@warp\ndef fast_accumulate(limit):'), 'Should decompile @warp procedure');
  assert(pDec1.includes('self.hp = 100'), 'Should decompile sprite-local assignment self.hp');
  assert(pDec1.includes('self.hp += -25'), 'Should decompile sprite-local mutation self.hp');
  assert(pDec1.includes('local_list_add("local_bag", "map")'), 'Should decompile local_list_add');
  assert(pDec1.includes('self.local_bag[1]'), 'Should decompile local_list_item as Pythonic self.local_bag[1]');
  assert(pDec1.includes('self.local_bag[2] = "golden_map"'), 'Should decompile local_list_replace as Pythonic self.local_bag[2] = ...');
  assert(pDec1.includes('len(self.local_bag)'), 'Should decompile local_list_length as len(self.local_bag)');
  assert(pDec1.includes('("gem" in self.local_bag)'), 'Should decompile local_list_contains as ("gem" in self.local_bag)');
  assert(pDec1.includes('local_list_index_of("local_bag", "golden_map")'), 'Should decompile local_list_index_of');
  assert(pDec1.includes('local_list_clear("local_bag_tmp")'), 'Should decompile local_list_clear');
  assert(pDec1.includes('local_list("ui_local")'), 'Should emit local_list declaration for UI-only local list');
  assert(pDec1.includes('show_variable(self.hp)'), 'Should decompile show_variable(self.hp)');
  assert(pDec1.includes('hide_variable(self.hp)'), 'Should decompile hide_variable(self.hp)');
  assert(pDec1.includes('list_index_of("shared_bag", "beta")'), 'Should decompile list_index_of');
  assert(pDec1.includes('glide_to(0, "random")'), 'Should decompile glide_to');
  assert(pDec1.includes('switch_backdrop_and_wait("level_2")'), 'Should decompile switch_backdrop_and_wait');
  assert(pDec1.includes('go_to_layer("front")'), 'Should decompile go_to_layer');
  assert(pDec1.includes('change_layer("backward", 1)'), 'Should decompile change_layer');
  assert(pDec1.includes('set_sound_effect("pitch", 20)'), 'Should decompile set_sound_effect');
  assert(pDec1.includes('change_sound_effect("pan", -10)'), 'Should decompile change_sound_effect');
  assert(pDec1.includes('clear_sound_effects()'), 'Should decompile clear_sound_effects');
  assert(pDec1.includes('@when_greater_than("timer", 0.01)'), 'Should decompile @when_greater_than');
  assert(pDec1.includes('attribute_of("x position", "Sprite1")'), 'Should decompile attribute_of');
  assert(pDec1.includes('touching_color("#ff0000")'), 'Should decompile touching_color');
  assert(pDec1.includes('color_is_touching_color("#ff0000", "#00ff00")'), 'Should decompile color_is_touching_color');
  assert(pDec1.includes('set_drag_mode("draggable")'), 'Should decompile set_drag_mode');
  assert(pDec1.includes('current_time("year")'), 'Should decompile current_time');
  assert(pDec1.includes('days_since_2000()'), 'Should decompile days_since_2000');
  assert(pDec1.includes('username()'), 'Should decompile username');
  assert(pDec1.includes('loudness()'), 'Should decompile loudness');
  assert(pDec1.includes('length_of("hello")'), 'len() compiles to operator_length and decompiles as length_of()');
  assert(pDec1.includes('exp(0)'), 'Should decompile exp');
  assert(pDec1.includes('pow10(2)'), 'Should decompile pow10');
  assert(pDec1.includes('tan(45)'), 'Should decompile tan');
  assert(pDec1.includes('asin(1)'), 'Should decompile asin');
  assert(pDec1.includes('acos(1)'), 'Should decompile acos');
  assert(pDec1.includes('atan(1)'), 'Should decompile atan');
  assert(pDec1.includes('ln(1)'), 'Should decompile ln');
  assert(pDec1.includes('log(100)'), 'Should decompile log');

  compileToScratch(pDec1, pSprite, pStage, pJson);
  const pDec2 = decompileTarget(pSprite, pStage);
  assert.strictEqual(pDec2, pDec1, 'Full Suite 9 parity code must be 100% idempotent on second round-trip');

  // 9d. Sb3Bridge sprite & asset management helpers + .sb3 archive round-trip
  const customSvg = '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="20" viewBox="0 0 40 20"><rect width="40" height="20" fill="#ff0000"/></svg>';
  const addedSvgCostume = addCostumeAsset(pJson, pAssets, 1, 'hero_badge', 'svg', customSvg);
  assert.strictEqual(addedSvgCostume.name, 'hero_badge');
  assert.strictEqual(addedSvgCostume.rotationCenterX, 20);
  assert.strictEqual(addedSvgCostume.rotationCenterY, 10);
  assert(pAssets.has(addedSvgCostume.md5ext), 'Added SVG costume must be stored in assetsMap');

  // Minimal 24-byte PNG header (16x12) to verify raster dimension & center parsing
  const pngHeader = new Uint8Array(24);
  pngHeader.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  pngHeader.set([0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52], 8);
  new DataView(pngHeader.buffer).setUint32(16, 16, false);
  new DataView(pngHeader.buffer).setUint32(20, 12, false);
  const addedPngCostume = addCostumeAsset(pJson, pAssets, 1, 'pixel_skin', 'png', pngHeader);
  assert.strictEqual(addedPngCostume.dataFormat, 'png');
  assert.strictEqual(addedPngCostume.rotationCenterX, 8);
  assert.strictEqual(addedPngCostume.rotationCenterY, 6);
  assert(pAssets.has(addedPngCostume.md5ext), 'Added PNG costume must be stored in assetsMap');

  // Copy an existing WAV buffer to test addSoundAsset metadata parsing
  const existingPopWav = pAssets.get(pStage.sounds[0].md5ext);
  const addedSound = addSoundAsset(pJson, pAssets, 1, 'hero_beep', 'wav', existingPopWav);
  assert.strictEqual(addedSound.dataFormat, 'wav');
  assert.strictEqual(addedSound.rate, 22050);
  assert(addedSound.sampleCount > 0, 'WAV sampleCount should be parsed');
  assert(pAssets.has(addedSound.md5ext), 'Added WAV sound must be stored in assetsMap');

  updateSpriteProps(pJson, 1, {
    x: 35,
    y: -20,
    size: 125,
    direction: 45,
    visible: false,
    draggable: true,
    rotationStyle: 'left-right'
  });
  assert.strictEqual(pSprite.x, 35);
  assert.strictEqual(pSprite.y, -20);
  assert.strictEqual(pSprite.size, 125);
  assert.strictEqual(pSprite.direction, 45);
  assert.strictEqual(pSprite.visible, false);
  assert.strictEqual(pSprite.draggable, true);
  assert.strictEqual(pSprite.rotationStyle, 'left-right');

  renameSprite(pJson, 1, 'Hero');
  assert.strictEqual(pSprite.name, 'Hero');
  assert.strictEqual(pJson.targets.length, 3);
  const removedSprite = deleteSprite(pJson, 2);
  assert.strictEqual(removedSprite.name, 'Target2');
  assert.strictEqual(pJson.targets.length, 2);
  assert.throws(() => deleteSprite(pJson, 0), /Stage/);
  assert.throws(() => deleteSprite(pJson, 1), /останній/);

  const pArchiveBytes = await saveSb3(pJson, pAssets, 'uint8array');
  const pUnpacked = await loadSb3(pArchiveBytes);
  const uStage = pUnpacked.projectJson.targets[0];
  const uHero = pUnpacked.projectJson.targets[1];
  assert.strictEqual(uHero.name, 'Hero');
  assert.strictEqual(uHero.x, 35);
  assert.strictEqual(uHero.draggable, true);
  assert(pUnpacked.assetsMap.has(addedSvgCostume.md5ext), 'Custom SVG costume must survive .sb3 round-trip');
  assert(pUnpacked.assetsMap.has(addedPngCostume.md5ext), 'Custom PNG costume must survive .sb3 round-trip');
  assert(pUnpacked.assetsMap.has(addedSound.md5ext), 'Custom WAV sound must survive .sb3 round-trip');
  assert.strictEqual(
    decompileTarget(uHero, uStage),
    pDec1.replace('# === СКРИПТ ГРАВЦЯ (Sprite1) ===', '# === СКРИПТ ГРАВЦЯ (Hero) ===').replace('attribute_of("x position", "Sprite1")', 'attribute_of("x position", "Hero")'),
    'Unpacked Hero sprite must decompile identically with updated sprite name header'
  );

  // 9e. StagePreview end-to-end execution: clone isolation, @warp speed, loop counter i, layers, sensing, sound, monitors & math
  const pixelMockCtx = {
    ...mockCtx,
    imageSmoothingEnabled: true,
    filter: 'none',
    globalAlpha: 1,
    getImageData(x, y, w, h) {
      const data = new Uint8ClampedArray(w * h * 4);
      if (w >= 2 && h >= 1) {
        // Pixel (0,0) = #ff0000, Pixel (1,0) = #00ff00
        data[0] = 255; data[1] = 0; data[2] = 0; data[3] = 255;
        data[4] = 0; data[5] = 255; data[6] = 0; data[7] = 255;
      }
      return { data, width: w, height: h };
    }
  };

  const sim2 = new StagePreview({ width: 480, height: 360, getContext: () => pixelMockCtx });
  const execProj = createDefaultProject();
  const execJson = execProj.projectJson;
  const execAssets = execProj.assetsMap;
  const execStage = execJson.targets[0];
  const execS1 = execJson.targets[1];
  const execS2 = addSpriteToProject(execJson, execAssets, 'Sprite2');

  const execCodeS1 = `
@warp
def fast_sum(n):
    for i in range(n):
        warp_total += i

@when_flag_clicked
def main():
    self.hp = 100
    local_list("inv")
    local_list_add("inv", "shield")
    create_clone("myself")
    goto(42, -17)
    broadcast_and_wait("inspect_s1")

    glide_to(0, "random")
    glide_x = x_position()
    glide_y = y_position()

    switch_backdrop_and_wait("level_2")
    after_bg_wait = bg_done

    go_to_layer("front")
    front_layer = 1
    change_layer("backward", 1)

    set_sound_effect("pitch", 20)
    change_sound_effect("pan", -10)
    broadcast_and_wait("capture_sound_fx")
    clear_sound_effects()

    set_drag_mode("draggable")
    hit_red = touching_color("#ff0000")
    hit_blue = touching_color("#0000ff")
    hit_pair = color_is_touching_color("#ff0000", "#00ff00")
    yr = current_time("year")
    d2k = days_since_2000()
    uname = username()
    loud = loudness()

    list_clear("bag")
    list_add("bag", "one")
    list_add("bag", "two")
    idx_two = list_index_of("bag", "two")
    show_variable("idx_two")
    show_list("bag")
    hide_variable("hidden_v")
    hide_list("hidden_l")

    s_len = len("hello")
    m_exp = exp(0)
    m_pow10 = pow10(2)
    m_tan = tan(45)
    m_asin = asin(1)
    m_acos = acos(1)
    m_atan = atan(1)
    m_ln = ln(1)
    m_log = log(100)

    warp_total = 0
    fast_sum(40)

    loop_sum = 0
    for i in range(5):
        loop_sum += i

    wait(0.12)

@when_cloned
def on_clone():
    self.hp -= 25
    local_list_add("inv", "potion")
    clone_inv_idx = local_list_index_of("inv", "potion")
    clone_inv_item = local_list_item("inv", 2)

@when_backdrop_switches("level_2")
def on_bg():
    wait(0.04)
    bg_done = 1

@when_greater_than("timer", 0.01)
def on_gt():
    gt_triggered += 1
`;

  const execCodeS2 = `
@when_message_received("inspect_s1")
def inspect():
    s1_attr_x = attribute_of("x position", "Sprite1")
    s1_attr_hp = attribute_of("hp", "Sprite1")
`;

  const astStage = compileToScratch('', execStage, execStage, execJson).ast;
  const astS1 = compileToScratch(execCodeS1, execS1, execStage, execJson).ast;
  const astS2 = compileToScratch(execCodeS2, execS2, execStage, execJson).ast;

  const astByIdx = new Map([
    [0, astStage],
    [1, astS1],
    [2, astS2]
  ]);

  // Attach a small listener via broadcast to capture soundEffects before clear_sound_effects()
  let capturedPitch = null;
  let capturedPan = null;
  const origTriggerBroadcast = sim2.triggerBroadcast.bind(sim2);
  sim2.triggerBroadcast = function (msg) {
    if (msg === 'capture_sound_fx') {
      const s1Actor = sim2.actors.find((a) => !a.isStage && !a.isClone && a.name === 'Sprite1');
      if (s1Actor && s1Actor.soundEffects) {
        capturedPitch = s1Actor.soundEffects.pitch;
        capturedPan = s1Actor.soundEffects.pan;
      }
      return Promise.resolve([]);
    }
    return origTriggerBroadcast(msg);
  };

  const tStart = Date.now();
  await sim2.runProject(astByIdx, execJson, execAssets);
  const elapsedMs = Date.now() - tStart;

  const parentS1 = sim2.actors.find((a) => !a.isStage && !a.isClone && a.name === 'Sprite1');
  const cloneS1 = sim2.actors.find((a) => a.isClone && a.name === 'Sprite1');
  const actorS2 = sim2.actors.find((a) => !a.isStage && !a.isClone && a.name === 'Sprite2');

  assert(parentS1 && cloneS1 && actorS2, 'Parent Sprite1, its clone, and Sprite2 must exist in StagePreview');
  assert.strictEqual(parentS1.localVars.hp, 100, 'Parent self.hp must stay 100');
  assert.strictEqual(cloneS1.localVars.hp, 75, 'Clone self.hp must be isolated and equal 75');
  assert.deepStrictEqual(parentS1.localLists.inv, ['shield'], 'Parent local_list inv must stay ["shield"]');
  assert.deepStrictEqual(cloneS1.localLists.inv, ['shield', 'potion'], 'Clone local_list inv must include "potion"');
  assert.strictEqual(sim2.vars.clone_inv_idx, 2, 'local_list_index_of inside clone should return 2');
  assert.strictEqual(sim2.vars.clone_inv_item, 'potion', 'local_list_item inside clone should return "potion"');

  assert.strictEqual(sim2.vars.s1_attr_x, 42, 'attribute_of("x position", "Sprite1") should return 42');
  assert.strictEqual(sim2.vars.s1_attr_hp, 100, 'attribute_of("hp", "Sprite1") should read parent self.hp=100');
  assert(typeof sim2.vars.glide_x === 'number' && Math.abs(sim2.vars.glide_x) <= 220, 'glide_to(0, "random") must update X within random bounds');
  assert(typeof sim2.vars.glide_y === 'number' && Math.abs(sim2.vars.glide_y) <= 160, 'glide_to(0, "random") must update Y within random bounds');
  assert.strictEqual(sim2.vars.after_bg_wait, 1, 'switch_backdrop_and_wait must await backdrop handler completion');
  assert(parentS1.layerOrder < actorS2.layerOrder, 'After go_to_layer("front") then change_layer("backward", 1), Sprite1 must sit behind Sprite2');
  assert.strictEqual(capturedPitch, 20, 'set_sound_effect("pitch", 20) must set pitch=20');
  assert.strictEqual(capturedPan, -10, 'change_sound_effect("pan", -10) must set pan=-10');
  assert.deepStrictEqual(parentS1.soundEffects, { pitch: 0, pan: 0 }, 'clear_sound_effects() must reset soundEffects');
  assert.strictEqual(parentS1.draggable, true, 'set_drag_mode("draggable") must set actor.draggable=true');
  assert.strictEqual(sim2.vars.hit_red, true, 'touching_color("#ff0000") must match mocked red pixel');
  assert.strictEqual(sim2.vars.hit_blue, false, 'touching_color("#0000ff") must not match missing blue pixel');
  assert.strictEqual(sim2.vars.hit_pair, true, 'color_is_touching_color("#ff0000", "#00ff00") must match adjacent pixels');
  assert.strictEqual(sim2.vars.yr, new Date().getFullYear(), 'current_time("year") must match current year');
  assert(sim2.vars.d2k > 9000, 'days_since_2000() must be > 9000');
  assert.strictEqual(sim2.vars.uname, 'player', 'username() must return "player"');
  assert.strictEqual(sim2.vars.loud, -1, 'loudness() must return -1 when microphone is unavailable (Scratch 3.0 standard)');
  assert.strictEqual(sim2.vars.idx_two, 2, 'list_index_of("bag", "two") must return 2');
  assert(sim2.visibleMonitors.has('idx_two') && sim2.visibleMonitors.has('bag'), 'show_variable/show_list must register visible monitors');
  assert(sim2.hiddenMonitors.has('hidden_v') && sim2.hiddenMonitors.has('hidden_l'), 'hide_variable/hide_list must register hidden monitors');

  assert.strictEqual(sim2.vars.s_len, 5, 'len("hello") must return 5');
  assert.strictEqual(sim2.vars.m_exp, 1, 'exp(0) must return 1');
  assert.strictEqual(sim2.vars.m_pow10, 100, 'pow10(2) must return 100');
  assert(Math.abs(sim2.vars.m_tan - 1) < 1e-3, 'tan(45) must be ~1');
  assert(Math.abs(sim2.vars.m_asin - 90) < 1e-6, 'asin(1) must be 90 degrees');
  assert(Math.abs(sim2.vars.m_acos) < 1e-6, 'acos(1) must be 0 degrees');
  assert(Math.abs(sim2.vars.m_atan - 45) < 1e-6, 'atan(1) must be 45 degrees');
  assert(Math.abs(sim2.vars.m_ln) < 1e-6, 'ln(1) must be 0');
  assert(Math.abs(sim2.vars.m_log - 2) < 1e-6, 'log(100) must be 2');

  assert.strictEqual(sim2.vars.warp_total, 780, '@warp fast_sum(40) must compute 0+1+...+39 = 780');
  assert.strictEqual(sim2.vars.loop_sum, 10, 'Loop counter i inside for i in range(5) must yield 0+1+2+3+4 = 10');
  assert(elapsedMs < 550, `@warp loop of 40 iterations must skip 16ms sleeps (actual ${elapsedMs}ms)`);
  assert(sim2.vars.gt_triggered >= 1, '@when_greater_than("timer", 0.01) must trigger');

  sim2.reset();

  console.log('--- 10. Testing .sb3 Inspector, Asset Optimizer, i18n & Game Snippets (pong, maze, clicker) ---');
  const inspProj = createDefaultProject();
  const inspStage = inspProj.projectJson.targets.find((t) => t.isStage);
  const inspSprite = inspProj.projectJson.targets.find((t) => !t.isStage);
  compileToScratch('@when_flag_clicked\ndef go():\n    move(10)\n', inspSprite, inspStage, inspProj.projectJson);

  const report1 = Inspector.analyzeProject(inspProj.projectJson, inspProj.assetsMap);
  assert.strictEqual(report1.spritesCount, 1, 'Inspector must count 1 sprite');
  assert(report1.backdropsCount >= 1, 'Inspector must count stage backdrops');
  assert(report1.costumesCount >= 1, 'Inspector must count sprite costumes');
  assert(report1.totalBlocks >= 2, 'Inspector must count compiled blocks');
  assert.strictEqual(report1.orphanScripts, 0, 'Compiled hat script must have 0 orphan scripts');
  assert.strictEqual(report1.isProjectJsonOversized, false, 'Default project.json must be under 5 MB limit');

  // Orphan script detection
  inspSprite.blocks.orphan_1 = {
    opcode: 'motion_movesteps',
    next: null,
    parent: null,
    inputs: {},
    fields: {},
    shadow: false,
    topLevel: true,
    x: 0,
    y: 0
  };
  const reportOrphan = Inspector.analyzeProject(inspProj.projectJson, inspProj.assetsMap);
  assert.strictEqual(reportOrphan.orphanScripts, 1, 'Inspector must detect orphan top-level non-hat script');
  delete inspSprite.blocks.orphan_1;

  // Unused asset cleanup
  const unusedKey = 'deadbeefdeadbeefdeadbeefdeadbeef.png';
  inspProj.assetsMap.set(unusedKey, new Uint8Array([1, 2, 3, 4]));
  const reportUnused = Inspector.analyzeProject(inspProj.projectJson, inspProj.assetsMap);
  assert.strictEqual(reportUnused.unusedAssets.length, 1, 'Inspector must detect 1 unused asset');
  const cleaned = Inspector.removeUnusedAssets(inspProj.projectJson, inspProj.assetsMap);
  assert.strictEqual(cleaned.removedCount, 1, 'removeUnusedAssets must remove 1 unused asset');
  assert.strictEqual(cleaned.freedBytes, 4, 'removeUnusedAssets must report 4 freed bytes');
  assert(!inspProj.assetsMap.has(unusedKey), 'Unused key must be deleted from assetsMap');

  // Asset replacement & MD5 hash update
  const oldCostume = inspSprite.costumes[0];
  const oldMd5ext = oldCostume.md5ext;
  const newPngBytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3]);
  const replaced = Inspector.replaceAssetData(inspProj.projectJson, inspProj.assetsMap, oldMd5ext, newPngBytes, 'png', md5);
  assert.strictEqual(replaced.newAssetId, md5(newPngBytes), 'replaceAssetData must compute exact MD5');
  assert.strictEqual(replaced.newMd5ext, `${md5(newPngBytes)}.png`, 'replaceAssetData must build new md5ext');
  assert.strictEqual(oldCostume.assetId, replaced.newAssetId, 'Target costume assetId must update');
  assert.strictEqual(oldCostume.md5ext, replaced.newMd5ext, 'Target costume md5ext must update');
  assert(inspProj.assetsMap.has(replaced.newMd5ext), 'assetsMap must contain new asset key');
  assert(!inspProj.assetsMap.has(oldMd5ext), 'assetsMap must remove old asset key');

  // i18n completeness across uk / en / ru
  const ukKeys = Object.keys(I18n.DICT.uk).sort();
  for (const lang of ['en', 'ru']) {
    assert.deepStrictEqual(Object.keys(I18n.DICT[lang]).sort(), ukKeys, `i18n dictionary for ${lang} must match uk keys`);
    I18n.setLang(lang, false);
    assert.strictEqual(I18n.getLang(), lang);
    assert(I18n.t('tab_inspector').length > 0);
  }
  I18n.setLang('uk', false);

  // Extract SNIPPETS from js/app.js and test pong, maze, clicker (compile + decompile + run)
  const appSource = fs.readFileSync(path.join(__dirname, '..', 'js', 'app.js'), 'utf8');
  const snippetsMatch = appSource.match(/const SNIPPETS = (\{[\s\S]*?\n  \});/);
  assert(snippetsMatch, 'SNIPPETS object must exist in js/app.js');
  const SNIPPETS = new Function(`return ${snippetsMatch[1]};`)();

  for (const gameKey of ['pong', 'maze', 'clicker']) {
    assert(typeof SNIPPETS[gameKey] === 'string' && SNIPPETS[gameKey].length > 20, `Snippet ${gameKey} must exist`);
    const gProj = createDefaultProject();
    const gStage = gProj.projectJson.targets.find((t) => t.isStage);
    const gSprite = gProj.projectJson.targets.find((t) => !t.isStage);

    const compiledGame = compileToScratch(SNIPPETS[gameKey], gSprite, gStage, gProj.projectJson);
    assert(Object.keys(compiledGame.blocks).length > 5, `${gameKey} must compile to >5 Scratch blocks`);

    const decompiledGame = decompileTarget(gSprite, gStage);
    const recompiledGame = compileToScratch(decompiledGame, gSprite, gStage, gProj.projectJson);
    assert(Object.keys(recompiledGame.blocks).length > 5, `${gameKey} must re-compile cleanly after decompilation`);

    const gSim = new StagePreview({ width: 480, height: 360, getContext: () => mockCtx });
    const astMap = new Map([[1, parse(tokenize(SNIPPETS[gameKey]))]]);
    gSim.runProject(astMap, gProj.projectJson, gProj.assetsMap);
    await new Promise((r) => setTimeout(r, 60));
    gSim.reset();
  }

  console.log('--- 11. Testing Reliability Audit Regression Fixes (F-01..F-11) ---');
  // F-01: Orphan variable/list/broadcast cleanup & pen extension removal on recompile
  const f01Proj = createDefaultProject();
  const f01Stage = f01Proj.projectJson.targets[0];
  const f01Sprite = f01Proj.projectJson.targets[1];
  compileToScratch('@when_flag_clicked\ndef main():\n    temp_x = 1\n    pen_down()\n    broadcast("temp_bc")\n', f01Sprite, f01Stage, f01Proj.projectJson);
  assert(Object.values(f01Stage.variables).some((v) => v[0] === 'temp_x'));
  assert(f01Proj.projectJson.extensions.includes('pen'));
  compileToScratch('@when_flag_clicked\ndef main():\n    final_x = 2\n', f01Sprite, f01Stage, f01Proj.projectJson);
  assert(!Object.values(f01Stage.variables).some((v) => v[0] === 'temp_x'), 'Orphan variable temp_x must be cleaned up');
  assert(Object.values(f01Stage.variables).some((v) => v[0] === 'final_x'), 'Active variable final_x must remain');
  assert(!Object.values(f01Stage.broadcasts).includes('temp_bc'), 'Orphan broadcast temp_bc must be cleaned up');
  assert(!f01Proj.projectJson.extensions.includes('pen'), 'Unused pen extension must be removed');

  // F-04: while inequality without double negation + leading-zero string literal preservation
  compileToScratch('@when_flag_clicked\ndef main():\n    say("007", 1)\n    while x != 10:\n        x += 1\n', f01Sprite, f01Stage, f01Proj.projectJson);
  const f04Dec = decompileTarget(f01Sprite, f01Stage);
  assert(f04Dec.includes('say("007", 1)'), 'Leading-zero string "007" must stay quoted');
  assert(!f04Dec.includes('not (not'), 'while x != 10 must not produce double negation');

  // F-07: Reserved Python keywords in variable names & duplicate event handler deduplication
  f01Sprite.blocks = {
    h1: { opcode: 'event_whenthisspriteclicked', next: 's1', parent: null, inputs: {}, fields: {}, shadow: false, topLevel: true, x: 0, y: 0 },
    s1: { opcode: 'data_setvariableto', next: null, parent: 'h1', inputs: { VALUE: [1, [10, '1']] }, fields: { VARIABLE: ['pass', 'v_pass'] }, shadow: false, topLevel: false },
    h2: { opcode: 'event_whenthisspriteclicked', next: null, parent: null, inputs: {}, fields: {}, shadow: false, topLevel: true, x: 0, y: 100 }
  };
  f01Stage.variables.v_pass = ['pass', 0];
  const f07Dec = decompileTarget(f01Sprite, f01Stage);
  assert(f07Dec.includes('pass_var = 1'), 'Reserved keyword variable "pass" must be sanitized');
  assert(f07Dec.includes('def on_sprite_clicked():') && f07Dec.includes('def on_sprite_clicked_2():'), 'Duplicate handlers must get unique names');
  compileToScratch(f07Dec, f01Sprite, f01Stage, f01Proj.projectJson);

  // F-03, F-05, F-06, F-08: StagePreview key-repeat guard, stop("all") ask cleanup, clearRect, cache pruning, Scratch comparisons
  let clearRectCalled = 0;
  const auditMockCtx = {
    ...mockCtx,
    clearRect() { clearRectCalled++; }
  };
  let lastAskPrompt = 'init';
  const simAudit = new StagePreview(
    { width: 480, height: 360, getContext: () => auditMockCtx },
    { onAsk: (q) => { lastAskPrompt = q; } }
  );
  clearRectCalled = 0;
  simAudit.render();
  assert(clearRectCalled >= 1, 'StagePreview.render() must call ctx.clearRect before drawing');

  simAudit.imageCache.set('stale.png', {});
  simAudit._audioBufferCache.set('stale.wav', {});
  simAudit.syncProjectAssets(f01Proj.projectJson, f01Proj.assetsMap);
  assert(!simAudit.imageCache.has('stale.png'), 'Stale imageCache entries must be pruned');
  assert(!simAudit._audioBufferCache.has('stale.wav'), 'Stale _audioBufferCache entries must be pruned');

  const cmpAst = parse(tokenize(`
@when_flag_clicked
def main():
    flag = True
    bool_ok = (flag == "true")
    str_lt = ("apple" < "banana")
    if flag:
        branch_ok = 1

@when_key_pressed("space")
def on_space():
    key_runs += 1
    wait(0.08)
`));
  await simAudit.runAst(cmpAst);
  assert.strictEqual(simAudit.vars.bool_ok, true, 'Boolean true == "true" must evaluate to true');
  assert.strictEqual(simAudit.vars.str_lt, true, 'String comparison "apple" < "banana" must evaluate to true');
  simAudit.triggerKey('space');
  simAudit.triggerKey('space'); // rapid key repeat while running
  await new Promise((r) => setTimeout(r, 120));
  assert.strictEqual(simAudit.vars.key_runs, 1, 'Key repeat must not spawn duplicate concurrent handlers');

  const askStopAst = parse(tokenize(`
@when_flag_clicked
def main():
    ask("Name?")

@when_flag_clicked
def stopper():
    wait(0.02)
    stop("all")
`));
  await simAudit.runAst(askStopAst);
  assert.strictEqual(lastAskPrompt, null, 'stop("all") must close active ask() overlay');
  simAudit.reset();

  // F-09: Empty WAV chunk (chunkSize === 0) & uppercase .SVG loading
  const baseWav = f01Proj.assetsMap.get(f01Stage.sounds[0].md5ext);
  const junkChunk = new Uint8Array(8);
  junkChunk.set([0x4a, 0x55, 0x4e, 0x4b, 0, 0, 0, 0]); // "JUNK" + size 0
  const wavWithEmptyChunk = new Uint8Array(baseWav.length + 8);
  wavWithEmptyChunk.set(baseWav.slice(0, 12), 0);
  wavWithEmptyChunk.set(junkChunk, 12);
  wavWithEmptyChunk.set(baseWav.slice(12), 20);
  new DataView(wavWithEmptyChunk.buffer).setUint32(4, wavWithEmptyChunk.length - 8, true);
  const wavAdded = addSoundAsset(f01Proj.projectJson, f01Proj.assetsMap, 1, 'junk_wav', 'wav', wavWithEmptyChunk);
  assert(wavAdded.sampleCount > 0, 'WAV with empty JUNK chunk must still parse sampleCount');

  const upperZip = new global.JSZip();
  upperZip.file('project.json', JSON.stringify(f01Proj.projectJson));
  upperZip.file('TESTASSET.SVG', '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"></svg>');
  const upperBuf = await upperZip.generateAsync({ type: 'uint8array' });
  const upperLoaded = await loadSb3(upperBuf);
  assert(upperLoaded.assetsMap.get('TESTASSET.SVG') instanceof Uint8Array, 'Uppercase .SVG must load as bytes');

  console.log('--- 12. Testing Reliability Audit Round 2 Fixes (N-01..N-11) ---');
  // N-02 & N-10: Custom procedure parameter sanitization in body & non-numeric shadow type 4..8
  const n02Target = {
    isStage: false,
    name: 'N02Sprite',
    variables: {},
    lists: {},
    blocks: {
      def1: {
        opcode: 'procedures_definition',
        next: 'call1',
        parent: null,
        inputs: { custom_block: [1, 'proto1'] },
        fields: {},
        shadow: false,
        topLevel: true,
        x: 0,
        y: 0
      },
      proto1: {
        opcode: 'procedures_prototype',
        next: null,
        parent: 'def1',
        inputs: {},
        fields: {},
        shadow: true,
        mutation: {
          tagName: 'mutation',
          children: [],
          proccode: 'step_proc %s',
          argumentids: '["arg1"]',
          argumentnames: '["step size"]',
          argumentdefaults: '[""]',
          warp: 'false'
        }
      },
      call1: {
        opcode: 'motion_movesteps',
        next: 'call2',
        parent: 'def1',
        inputs: { STEPS: [3, 'arg_rep1', [4, '10']] },
        fields: {},
        shadow: false,
        topLevel: false
      },
      arg_rep1: {
        opcode: 'argument_reporter_string_number',
        next: null,
        parent: 'call1',
        inputs: {},
        fields: { VALUE: ['step size', null] },
        shadow: false,
        topLevel: false
      },
      call2: {
        opcode: 'motion_movesteps',
        next: null,
        parent: 'call1',
        inputs: { STEPS: [1, [4, 'abc']] },
        fields: {},
        shadow: false,
        topLevel: false
      }
    }
  };
  const n02Dec = decompileTarget(n02Target, f01Stage);
  assert(n02Dec.includes('def step_proc(step_size):'), 'Procedure param must be sanitized');
  assert(n02Dec.includes('move(step_size)'), 'Argument reporter must use sanitized ident');
  assert(n02Dec.includes('move("abc")'), 'Non-numeric type 4 literal must be quoted as string');
  compileToScratch(n02Dec, n02Target, f01Stage, f01Proj.projectJson);

  // N-03: Cycle protection in decompileChain and decompileReporter
  const cyclicTarget = {
    isStage: false,
    name: 'Cyclic',
    variables: {},
    lists: {},
    blocks: {
      hat: { opcode: 'event_whenflagclicked', next: 'b1', parent: null, inputs: {}, fields: {}, shadow: false, topLevel: true, x: 0, y: 0 },
      b1: { opcode: 'motion_movesteps', next: 'b2', parent: 'hat', inputs: { STEPS: [3, 'rep1', [4, '1']] }, fields: {}, shadow: false, topLevel: false },
      b2: { opcode: 'motion_turnright', next: 'b1', parent: 'b1', inputs: { DEGREES: [1, [4, '15']] }, fields: {}, shadow: false, topLevel: false },
      rep1: { opcode: 'operator_add', next: null, parent: 'b1', inputs: { NUM1: [3, 'rep1', [4, '0']], NUM2: [1, [4, '1']] }, fields: {}, shadow: false, topLevel: false }
    }
  };
  const cyclicDec = decompileTarget(cyclicTarget, f01Stage);
  assert(cyclicDec.includes('move('), 'Cyclic block graph must decompile without hanging or stack overflow');

  // N-04, N-05, N-08: show_variable(self.hp), NaN coercion, stop("other scripts in sprite") ask cleanup
  let n08Ask = 'init';
  const simN = new StagePreview(
    { width: 480, height: 360, getContext: () => mockCtx },
    { onAsk: (q) => { n08Ask = q; } }
  );
  const nAst = parse(tokenize(`
@when_flag_clicked
def main():
    self.hp = 100
    show_variable(self.hp)
    goto("bad_x", 25)
    glide("bad_secs", 50, -30)
    turn_right("bad_deg")
    ask("Still there?")

@when_flag_clicked
def cancel_other():
    wait(0.02)
    stop("other scripts in sprite")
`));
  await simN.runAst(nAst);
  assert(simN.visibleMonitors.has('hp') && !simN.visibleMonitors.has('100'), 'show_variable(self.hp) must register monitor "hp", not its value');
  assert(Number.isFinite(simN.sprite.x) && simN.sprite.x === 50, 'glide with NaN secs must snap to finite X=50');
  assert(Number.isFinite(simN.sprite.y) && simN.sprite.y === -30, 'glide with NaN secs must snap to finite Y=-30');
  assert(Number.isFinite(simN.sprite.direction), 'turn_right with NaN must keep finite direction');
  assert.strictEqual(n08Ask, null, 'stop("other scripts in sprite") must close active ask() from stopped sibling');
  simN.reset();

  // N-07: Empty targets validation in loadSb3 & project.json guard in saveSb3
  const emptyZip = new global.JSZip();
  emptyZip.file('project.json', JSON.stringify({ targets: [] }));
  const emptyBuf = await emptyZip.generateAsync({ type: 'uint8array' });
  await assert.rejects(() => loadSb3(emptyBuf), /Некоректна структура project\.json/);

  const guardMap = new Map(f01Proj.assetsMap);
  guardMap.set('project.json', '{"targets":[]}');
  const guardBuf = await saveSb3(f01Proj.projectJson, guardMap, 'uint8array');
  const guardLoaded = await loadSb3(guardBuf);
  assert(guardLoaded.projectJson.targets.length >= 2, 'saveSb3 must not let assetsMap overwrite project.json');

  // N-11: i18n parameter substitution with $& / $$
  const i18nMsg = I18n.t('insp_clean_done', { count: 2, size: '$& $$ 10 KB' });
  assert(i18nMsg.includes('$& $$ 10 KB'), 'i18n.t must preserve literal $ sequences in params');

  console.log('--- 13. Testing Audit 2026-11 Fixes (raw scripts, for-counter, monitors, whitelists, DSL syntax) ---');
  {
    const mk = () => {
      const proj = createDefaultProject();
      return { json: proj.projectJson, stage: proj.projectJson.targets[0], sprite: proj.projectJson.targets[1] };
    };
    const compileErr = (src, onStage = false) => {
      const c = mk();
      try {
        compileToScratch(src, onStage ? c.stage : c.sprite, c.stage, c.json);
      } catch (e) {
        return e;
      }
      return null;
    };
    const ops = (t) => Object.values(t.blocks).map((b) => b.opcode);

    // 0.1 Unsupported scripts survive recompilation of an imported project
    {
      const c = mk();
      c.sprite.blocks = {
        b_1: { opcode: 'event_whenflagclicked', next: 'b_2', parent: null, inputs: {}, fields: {}, shadow: false, topLevel: true, x: 10, y: 10 },
        b_2: { opcode: 'motion_movesteps', next: null, parent: 'b_1', inputs: { STEPS: [1, [4, '10']] }, fields: {}, shadow: false, topLevel: false },
        b_3: { opcode: 'unknownExt_whenCustom', next: 'b_4', parent: null, inputs: { OP: [1, 'b_5'], REFERENCE: [1, [4, '50']] }, fields: {}, shadow: false, topLevel: true, x: 300, y: 300 },
        b_4: { opcode: 'unknownExt_doAction', next: null, parent: 'b_3', inputs: { DURATION: [1, [4, '1']] }, fields: {}, shadow: false, topLevel: false },
        b_5: { opcode: 'unknownExt_menu_OP', next: null, parent: 'b_3', inputs: {}, fields: { OP: ['<', null] }, shadow: true, topLevel: false }
      };
      c.sprite.comments = {
        cm_dead: { blockId: 'b_2', x: 0, y: 0, width: 100, height: 100, minimized: false, text: 'gone' },
        cm_raw: { blockId: 'b_4', x: 0, y: 0, width: 100, height: 100, minimized: false, text: 'kept' },
        cm_ws: { blockId: null, x: 0, y: 0, width: 100, height: 100, minimized: false, text: 'workspace' }
      };
      const code = decompileTarget(c.sprite, c.stage);
      assert(code.includes('@when_flag_clicked') && code.includes('move(10)'), 'supported script still decompiles');
      assert(code.includes('unknownExt_whenCustom'), 'unsupported script must be mentioned in a comment');
      assert(!code.includes('невідомий блок'), 'unsupported script must not be half-rendered');
      for (let round = 0; round < 3; round++) {
        compileToScratch(code, c.sprite, c.stage, c.json);
        const o = ops(c.sprite);
        assert.strictEqual(o.filter((x) => x === 'unknownExt_doAction').length, 1, 'raw script kept exactly once (round ' + round + ')');
        assert.strictEqual(o.filter((x) => x === 'unknownExt_whenCustom').length, 1, 'raw hat kept exactly once');
        assert.strictEqual(o.filter((x) => x === 'motion_movesteps').length, 1, 'compiled script not duplicated');
      }
      const rawHatId = Object.keys(c.sprite.blocks).find((k) => c.sprite.blocks[k].opcode === 'unknownExt_whenCustom');
      const rawHat = c.sprite.blocks[rawHatId];
      assert.notStrictEqual(c.sprite.blocks[rawHat.next].opcode, undefined, 'raw next link resolves');
      assert.strictEqual(c.sprite.blocks[rawHat.next].parent, rawHatId, 'raw parent link follows the id remap');
      assert.strictEqual(c.sprite.blocks[rawHat.inputs.OP[1]].opcode, 'unknownExt_menu_OP', 'raw shadow input follows id remap');
      const flagHat = Object.values(c.sprite.blocks).find((b) => b.opcode === 'event_whenflagclicked');
      assert(flagHat && flagHat.next && c.sprite.blocks[flagHat.next].opcode === 'motion_movesteps', 'compiled script intact next to raw');
      const commentTexts = Object.values(c.sprite.comments).map((cm) => cm.text).sort();
      assert.deepStrictEqual(commentTexts, ['gone', 'kept', 'workspace'], 'block comments round-trip via #, raw/workspace comments kept');
      const keptCm = Object.values(c.sprite.comments).find((cm) => cm.text === 'kept');
      assert(c.sprite.blocks[keptCm.blockId], 'kept comment points at an existing block');
      const rtCm = Object.values(c.sprite.comments).find((cm) => cm.text === 'gone');
      assert(rtCm && c.sprite.blocks[rtCm.blockId] && c.sprite.blocks[rtCm.blockId].opcode === 'motion_movesteps', 'round-tripped block comment points at regenerated move(10)');
    }

    // 0.1b Raw custom block definitions stay callable from DSL code
    {
      const c = mk();
      c.sprite.blocks = {
        d1: { opcode: 'procedures_definition', next: 'd2', parent: null, inputs: { custom_block: [1, 'p1'] }, fields: {}, shadow: false, topLevel: true, x: 0, y: 0 },
        p1: { opcode: 'procedures_prototype', next: null, parent: 'd1', inputs: {}, fields: {}, shadow: true, topLevel: false,
          mutation: { tagName: 'mutation', children: [], proccode: 'jingle %s', argumentids: '["a1"]', argumentnames: '["n"]', argumentdefaults: '[""]', warp: 'false' } },
        d2: { opcode: 'unknownExt_motorAction', next: null, parent: 'd1', inputs: { TIME: [1, [4, '1']] }, fields: {}, shadow: false, topLevel: false }
      };
      compileToScratch('@when_flag_clicked\ndef main():\n    jingle(3)\n', c.sprite, c.stage, c.json);
      assert(ops(c.sprite).includes('unknownExt_motorAction'), 'raw procedure body preserved');
      const call = Object.values(c.sprite.blocks).find((b) => b.opcode === 'procedures_call');
      assert(call && call.mutation.proccode === 'jingle %s', 'call to a raw custom block compiles');
      assert(compileErr('def jingle(n):\n    move(n)\n') === null, 'sanity: plain def compiles on a fresh sprite');
    }

    // 0.3 for-loop counter
    {
      const c = mk();
      compileToScratch('@when_flag_clicked\ndef main():\n    t = 0\n    for i in range(3):\n        t += i\n    say(t)\n', c.sprite, c.stage, c.json);
      const bl = c.sprite.blocks;
      const rep = Object.values(bl).find((b) => b.opcode === 'control_repeat');
      const init = bl[rep.parent];
      assert.strictEqual(init.opcode, 'data_setvariableto', 'set i to 0 precedes repeat');
      assert.strictEqual(init.fields.VARIABLE[0], 'i');
      assert.strictEqual(init.next, Object.keys(bl).find((k) => bl[k] === rep), 'init links to repeat');
      let last = bl[rep.inputs.SUBSTACK[1]];
      while (last.next) last = bl[last.next];
      assert.strictEqual(last.opcode, 'data_changevariableby', 'change i by 1 ends the body');
      assert.strictEqual(last.inputs.VALUE[1][1], '1');
      const afterId = rep.next;
      assert(afterId && bl[afterId].opcode === 'looks_say', 'statement after the loop chains to the repeat block');
      const dec = decompileTarget(c.sprite, c.stage);
      assert(/for i in range\(3\):/.test(dec) && !/\bi = 0\b/.test(dec) && !/i \+= 1/.test(dec), 'decompiler folds the counter back into for i in range');
      const before = ops(c.sprite).sort().join();
      compileToScratch(dec, c.sprite, c.stage, c.json);
      assert.strictEqual(ops(c.sprite).sort().join(), before, 'for-loop round trip is stable');
      // unused loop variable adds no blocks
      const c2 = mk();
      compileToScratch('@when_flag_clicked\ndef main():\n    for i in range(3):\n        move(1)\n', c2.sprite, c2.stage, c2.json);
      assert(!ops(c2.sprite).includes('data_setvariableto') && !ops(c2.sprite).includes('data_changevariableby'), 'unused loop var: no counter blocks');
    }

    // 0.5 monitors of removed variables / lists are dropped
    {
      const c = mk();
      compileToScratch('@when_flag_clicked\ndef main():\n    score = 1\n    list_add("items", 1)\n', c.sprite, c.stage, c.json);
      const sid = Object.keys(c.stage.variables).find((k) => c.stage.variables[k][0] === 'score');
      const lid = Object.keys(c.stage.lists).find((k) => c.stage.lists[k][0] === 'items');
      c.json.monitors = [{ id: sid, mode: 'default' }, { id: lid, mode: 'list' }, { id: 'keep_me', mode: 'default' }];
      compileToScratch('@when_flag_clicked\ndef main():\n    move(1)\n', c.sprite, c.stage, c.json);
      assert.deepStrictEqual(c.json.monitors.map((m) => m.id), ['keep_me'], 'monitors of deleted var/list removed, others kept');
    }

    // Stage 1: whitelists
    for (const [src, needle] of [
      ['@when_flag_clicked\ndef m():\n    set_effect("sparkle", 5)\n', 'sparkle'],
      ['@when_flag_clicked\ndef m():\n    set_sound_effect("bass", 5)\n', 'bass'],
      ['@when_flag_clicked\ndef m():\n    set_rotation_style("spin")\n', 'spin'],
      ['@when_flag_clicked\ndef m():\n    set_drag_mode("yes")\n', 'yes'],
      ['@when_flag_clicked\ndef m():\n    stop("everything")\n', 'everything'],
      ['@when_flag_clicked\ndef m():\n    x = key_pressed("spacebar")\n', 'spacebar'],
      ['@when_key_pressed("F13")\ndef m():\n    move(1)\n', 'F13'],
      ['@when_flag_clicked\ndef m():\n    x = math_op("cube", 3)\n', 'cube'],
      ['@when_flag_clicked\ndef m():\n    x = current_time("week")\n', 'WEEK'],
      ['@when_flag_clicked\ndef m():\n    x = attribute_of("X position", "Stage")\n', 'x position']
    ]) {
      const e = compileErr(src);
      assert(e instanceof CompileError && /Недопустим/.test(e.message) && e.line >= 1, 'whitelist error for ' + needle + ': ' + (e && e.message));
    }
    assert.strictEqual(compileErr('@when_flag_clicked\ndef m():\n    set_effect("ghost", 5)\n    set_sound_effect("pan", 5)\n    set_rotation_style("left-right")\n    stop("this script")\n    x = math_op("e ^", 1)\n    y = current_time("hour")\n    z = attribute_of("my var", "Stage")\n'), null, 'valid values still compile');

    // Stage 1: sprite-only blocks on Stage
    for (const src of ['@when_flag_clicked\ndef m():\n    move(10)\n', '@when_flag_clicked\ndef m():\n    show()\n', '@when_flag_clicked\ndef m():\n    x = x_position()\n', '@when_cloned\ndef m():\n    wait(1)\n']) {
      const e = compileErr(src, true);
      assert(e instanceof CompileError && /лише спрайтам/.test(e.message), 'stage rejects sprite-only: ' + src.split('\n')[2] + ' -> ' + (e && e.message));
    }
    assert.strictEqual(compileErr('@when_flag_clicked\ndef m():\n    switch_backdrop("a")\n    next_backdrop()\n    wait(1)\n', true), null, 'stage-compatible blocks compile on Stage');

    // Stage 1: global / local name conflict
    {
      const c = mk();
      compileToScratch('@when_flag_clicked\ndef m():\n    hp = 1\n', c.stage, c.stage, c.json);
      assert.throws(
        () => compileToScratch('@when_flag_clicked\ndef m():\n    self.hp = 5\n', c.sprite, c.stage, c.json),
        (e) => e instanceof CompileError && /конфліктує з глобальною/.test(e.message) && e.line === 3
      );
    }

    // Stage 1: custom block argument count
    {
      const e = compileErr('def f(a, b):\n    move(a)\n\n@when_flag_clicked\ndef m():\n    f(1)\n');
      assert(e instanceof CompileError && e.line === 6 && /очікує/.test(e.message), 'wrong custom block arg count: ' + (e && e.message));
      assert.strictEqual(compileErr('def f(a, b):\n    move(a)\n\n@when_flag_clicked\ndef m():\n    f(1, 2)\n'), null);
    }

    // Stage 1: colour shadow 9 only for COLOR inputs
    {
      const c = mk();
      compileToScratch('@when_flag_clicked\ndef m():\n    say("#ff0000")\n    set_pen_color("#ff0000")\n    x = touching_color("#00ff00")\n', c.sprite, c.stage, c.json);
      const bl = Object.values(c.sprite.blocks);
      assert.strictEqual(bl.find((b) => b.opcode === 'looks_say').inputs.MESSAGE[1][0], 10, 'say("#ff0000") stays a string');
      assert.strictEqual(bl.find((b) => b.opcode === 'pen_setPenColorToColor').inputs.COLOR[1][0], 9, 'pen colour input is a colour');
      assert.strictEqual(bl.find((b) => b.opcode === 'sensing_touchingcolor').inputs.COLOR[1][0], 9);
    }

    // Stage 2: line continuation
    {
      const c = mk();
      compileToScratch('@when_flag_clicked\ndef m():\n    goto(\n        10,  # x\n        20\n    )\n    say(join("a",\n        "b"))\n    move(1 + \\\n        2)\n', c.sprite, c.stage, c.json);
      const o = ops(c.sprite);
      assert(o.includes('motion_gotoxy') && o.includes('operator_join') && o.includes('operator_add'), 'continuation inside () and after backslash');
      let e = compileErr('@when_flag_clicked\ndef m():\n    move(10\n    turn_right(5)\n');
      assert(e instanceof CompileError && e.line === 3 && /дужку/.test(e.message), 'unclosed bracket reports the opening line: ' + (e && e.message));
      e = compileErr('@when_flag_clicked\ndef m():\n    move(10))\n');
      assert(e instanceof CompileError && e.line === 3 && /Зайва/.test(e.message));
      e = compileErr('@when_flag_clicked\ndef m():\n    move(1) \\ x\n');
      assert(e instanceof CompileError && /\\/.test(e.message));
    }

    // Stage 2: friendly errors for Python constructs
    for (const [body, needle] of [
      ['    return 5', 'return'],
      ['    break', 'break'],
      ['    continue', 'continue'],
      ['    import math', 'import'],
      ['    x = lambda: 1', 'lambda'],
      ['    x = 2 ** 3', '**'],
      ['    say(f"hi {x}")', 'f-рядки'],
      ['    x = 1 if y else 2', 'Тернарний']
    ]) {
      const e = compileErr('@when_flag_clicked\ndef m():\n' + body + '\n');
      assert(e instanceof CompileError && e.message.includes(needle) && e.line === 3, 'friendly error for ' + needle + ': ' + (e && e.message));
    }
    {
      const e = compileErr('class A:\n    pass\n');
      assert(e instanceof CompileError && /class/.test(e.message) && e.line === 1, 'class at top level: ' + (e && e.message));
    }

    // Stage 2: columns on tokens and errors
    {
      const toks = tokenize('@when_flag_clicked\ndef m():\n    move(10)\n');
      const mv = toks.find((t) => t.value === 'move');
      assert.strictEqual(mv.line, 3);
      assert.strictEqual(mv.col, 5, 'token col is 1-based');
      const e = compileErr('@when_flag_clicked\ndef m():\n    say("a" $)\n');
      assert(e instanceof CompileError && e.line === 3 && e.col === 13, 'CompileError carries col: ' + (e && e.col));
    }

    // Stage 2: string escapes
    {
      const str = (lit) => tokenize('x = ' + lit + '\n').find((t) => t.type === 'STRING').value;
      assert.strictEqual(str('"a\\rb\\\\c\\\'d\\"e"'), 'a\rb\\c\'d"e');
      assert.strictEqual(str('"\\x41\\u0416\\n\\t"'), 'A\u0416\n\t');
      for (const bad of ['"\\q"', '"\\x4"', '"\\u12"']) {
        assert.throws(() => tokenize('x = ' + bad + '\n'), (e) => e instanceof CompileError && /escape/.test(e.message), 'bad escape ' + bad);
      }
      // JSON.stringify output from the decompiler must always be readable again
      const nasty = 'a"b\\c\nd\te\u0001f\u2028';
      assert.strictEqual(str(JSON.stringify(nasty)), nasty);
    }

    // Stage 2: Unicode identifiers and indentation message
    {
      const c = mk();
      compileToScratch('@when_flag_clicked\ndef m():\n    zähler = 1\n    变量 = 2\n    état += 1\n', c.sprite, c.stage, c.json);
      const names = Object.values(c.stage.variables).map((v) => v[0]);
      assert(names.includes('zähler') && names.includes('变量') && names.includes('état'), 'Unicode letters allowed in identifiers');
      const e = compileErr('@when_flag_clicked\ndef main():\n        move(1)\n    move(2)\n');
      assert(e instanceof CompileError && e.line === 4 && !/кратні 4/.test(e.message) && /відступ/.test(e.message), 'indent message matches the real rule: ' + (e && e.message));
    }
  }


  console.log('--- 14. Testing Stage 5 Blocks (when_touching, Music, boolean args, monitors, Text to Speech, Translate) ---');
  {
    const mk = () => {
      const proj = createDefaultProject();
      return { json: proj.projectJson, stage: proj.projectJson.targets[0], sprite: proj.projectJson.targets[1] };
    };
    const compileErr = (src, onStage = false) => {
      const c = mk();
      try {
        compileToScratch(src, onStage ? c.stage : c.sprite, c.stage, c.json);
      } catch (e) {
        return e;
      }
      return null;
    };
    const byOp = (t, op) => Object.values(t.blocks).filter((b) => b.opcode === op);
    // compile -> decompile -> compile -> decompile must be a fixed point
    const roundTrip = (src, c = mk()) => {
      compileToScratch(src, c.sprite, c.stage, c.json);
      const dec1 = decompileTarget(c.sprite, c.stage);
      const c2 = mk();
      compileToScratch(dec1, c2.sprite, c2.stage, c2.json);
      const dec2 = decompileTarget(c2.sprite, c2.stage);
      assert.strictEqual(dec2, dec1, 'second round-trip must be identical');
      return { c, dec1 };
    };

    // 14.1 @when_touching hat with the event_touchingobjectmenu shadow
    {
      const { c, dec1 } = roundTrip('@when_touching("Sprite2")\ndef on_touch():\n    move(10)\n\n@when_touching("edge")\ndef on_edge():\n    turn_right(15)\n\n@when_touching("mouse")\ndef on_mouse():\n    hide()\n');
      const hats = byOp(c.sprite, 'event_whentouchingobject');
      assert.strictEqual(hats.length, 3, 'three touching hats');
      const menu = c.sprite.blocks[hats[0].inputs.TOUCHINGOBJECTMENU[1]];
      assert.strictEqual(menu.opcode, 'event_touchingobjectmenu');
      assert(menu.shadow === true && menu.fields.TOUCHINGOBJECTMENU[0] === 'Sprite2', 'menu shadow carries the sprite name');
      assert.deepStrictEqual(hats.map((h) => c.sprite.blocks[h.inputs.TOUCHINGOBJECTMENU[1]].fields.TOUCHINGOBJECTMENU[0]), ['Sprite2', '_edge_', '_mouse_']);
      assert(dec1.includes('@when_touching("Sprite2")') && dec1.includes('@when_touching("edge")') && dec1.includes('@when_touching("mouse")'), dec1);
      assert(!dec1.includes('збережено без змін'), 'touching hats are no longer preserved raw');
      assert(compileErr('@when_touching("edge")\ndef h():\n    pass\n', true) instanceof CompileError, 'sprite-only hat');
      assert(formatBlockUk(Object.keys(c.sprite.blocks).find((k) => c.sprite.blocks[k] === hats[0]), c.sprite.blocks).label.startsWith('Коли торкається'));
    }

    // 14.2 Music extension: menu shadows, note shadow block, extension bookkeeping
    {
      const src = '@when_flag_clicked\ndef main():\n    set_instrument(3)\n    set_tempo(120)\n    change_tempo(-20)\n    play_drum(2, 0.25)\n    rest(0.5)\n    play_note(64, 1)\n    play_note(tempo(), 0.5)\n';
      const { c, dec1 } = roundTrip(src);
      assert(c.json.extensions.includes('music'), 'music extension registered');
      const drum = byOp(c.sprite, 'music_playDrumForBeats')[0];
      const drumMenu = c.sprite.blocks[drum.inputs.DRUM[1]];
      assert(drumMenu.opcode === 'music_menu_DRUM' && drumMenu.shadow && drumMenu.fields.DRUM[0] === '2', 'drum menu shadow');
      assert.strictEqual(drum.inputs.BEATS[1][1], '0.25');
      const inst = byOp(c.sprite, 'music_setInstrument')[0];
      assert.strictEqual(c.sprite.blocks[inst.inputs.INSTRUMENT[1]].opcode, 'music_menu_INSTRUMENT');
      const notes = byOp(c.sprite, 'music_playNoteForBeats');
      const noteShadow = c.sprite.blocks[notes[0].inputs.NOTE[1]];
      assert(noteShadow.opcode === 'note' && noteShadow.shadow && noteShadow.fields.NOTE[0] === '64', 'note shadow block');
      assert.strictEqual(notes[1].inputs.NOTE[0], 3, 'reporter plugged over the note shadow');
      assert.strictEqual(c.sprite.blocks[notes[1].inputs.NOTE[1]].opcode, 'music_getTempo');
      assert.strictEqual(byOp(c.sprite, 'music_setTempo')[0].inputs.TEMPO[1][1], '120');
      assert.strictEqual(byOp(c.sprite, 'music_changeTempo')[0].inputs.TEMPO[1][1], '-20');
      assert(byOp(c.sprite, 'music_restForBeats').length === 1);
      for (const line of ['set_instrument(3)', 'set_tempo(120)', 'change_tempo(-20)', 'play_drum(2, 0.25)', 'rest(0.5)', 'play_note(64, 1)', 'tempo()']) {
        assert(dec1.includes(line), 'decompiled DSL contains ' + line + '\n' + dec1);
      }
      assert(compileErr('@when_flag_clicked\ndef m():\n    play_note("do", 1)\n') instanceof CompileError, 'non-numeric note literal rejected');
      for (const bl of Object.keys(c.sprite.blocks).filter((k) => !c.sprite.blocks[k].shadow)) {
        const fb = formatBlockUk(bl, c.sprite.blocks);
        assert(fb.label && fb.label !== c.sprite.blocks[bl].opcode, 'Ukrainian label for ' + c.sprite.blocks[bl].opcode);
      }
      // removing the blocks drops the extension again (pen stays untouched)
      compileToScratch('@when_flag_clicked\ndef main():\n    pen_down()\n', c.sprite, c.stage, c.json);
      assert(!c.json.extensions.includes('music') && c.json.extensions.includes('pen'), 'music extension removed when unused');
    }

    // 14.3 Boolean arguments of custom blocks
    {
      const src = 'def jump(height, flag: bool):\n    if flag:\n        change_y(height)\n    else:\n        say(height)\n\n@warp\ndef flip(ok: bool):\n    say(ok)\n\n@when_flag_clicked\ndef main():\n    jump(10, True)\n    jump(5, touching("edge"))\n    flip(False)\n';
      const { c, dec1 } = roundTrip(src);
      const protos = byOp(c.sprite, 'procedures_prototype');
      const jumpProto = protos.find((b) => b.mutation.proccode.startsWith('jump'));
      assert.strictEqual(jumpProto.mutation.proccode, 'jump %s %b');
      assert.strictEqual(jumpProto.mutation.argumentdefaults, JSON.stringify(['', 'false']));
      const protoArgs = Object.values(jumpProto.inputs).map((inp) => c.sprite.blocks[inp[1]].opcode);
      assert.deepStrictEqual(protoArgs, ['argument_reporter_string_number', 'argument_reporter_boolean']);
      const ifBlock = byOp(c.sprite, 'control_if_else')[0];
      const cond = c.sprite.blocks[ifBlock.inputs.CONDITION[1]];
      assert(cond.opcode === 'argument_reporter_boolean' && cond.fields.VALUE[0] === 'flag', 'bool param read as argument_reporter_boolean');
      const sayArg = byOp(c.sprite, 'looks_say').map((b) => c.sprite.blocks[b.inputs.MESSAGE[1]]).find((b) => b && b.opcode === 'argument_reporter_boolean');
      assert(sayArg, 'bool param in a value slot is still a boolean reporter');
      const calls = byOp(c.sprite, 'procedures_call').filter((b) => b.mutation.proccode.startsWith('jump'));
      assert.strictEqual(calls.length, 2);
      assert.strictEqual(calls[0].inputs.arg_jump_flag[0], 2, 'boolean slot holds a boolean block');
      assert.strictEqual(c.sprite.blocks[calls[1].inputs.arg_jump_flag[1]].opcode, 'sensing_touchingobject');
      assert(dec1.includes('def jump(height, flag: bool):') && dec1.includes('def flip(ok: bool):'), dec1);
      assert(dec1.includes('@warp\ndef flip'), 'warp preserved with bool arg');
      assert(compileErr('def f(a: int):\n    pass\n') instanceof CompileError, 'only bool annotation is supported');
      // empty boolean slot of an imported project decompiles as False and compiles again
      const imp = mk();
      compileToScratch('def f(a: bool):\n    pass\n\n@when_flag_clicked\ndef m():\n    f(True)\n', imp.sprite, imp.stage, imp.json);
      const call = byOp(imp.sprite, 'procedures_call')[0];
      delete call.inputs.arg_f_a;
      const impCode = decompileTarget(imp.sprite, imp.stage);
      assert(impCode.includes('f(False)'), impCode);
      compileToScratch(impCode, imp.sprite, imp.stage, imp.json);
      // preview: boolean parameters are coerced to booleans
      const simB = new StagePreview({ width: 480, height: 360, getContext: () => mockCtx });
      await simB.runAst(parse(tokenize('def mark(flag: bool):\n    if flag:\n        yes = 1\n    else:\n        no = 1\n\n@when_flag_clicked\ndef main():\n    mark("false")\n    mark(1)\n')));
      assert.strictEqual(simB.vars.yes, 1);
      assert.strictEqual(simB.vars.no, 1);
    }

    // 14.4 Variable / list monitors
    {
      const c = mk();
      compileToScratch('@when_flag_clicked\ndef main():\n    score = 0\n    self.hp = 5\n    show_variable("score")\n    show_variable(self.hp)\n    hide_variable("score")\n    list_add("bag", 1)\n    show_list("bag")\n    hide_list("bag")\n', c.sprite, c.stage, c.json);
      assert.strictEqual(c.json.monitors.length, 3, 'one monitor per variable / list, no duplicates');
      const scoreId = Object.keys(c.stage.variables).find((k) => c.stage.variables[k][0] === 'score');
      const hpId = Object.keys(c.sprite.variables).find((k) => c.sprite.variables[k][0] === 'hp');
      const bagId = Object.keys(c.stage.lists).find((k) => c.stage.lists[k][0] === 'bag');
      const mScore = c.json.monitors.find((m) => m.id === scoreId);
      const mHp = c.json.monitors.find((m) => m.id === hpId);
      const mBag = c.json.monitors.find((m) => m.id === bagId);
      assert(mScore && mScore.opcode === 'data_variable' && mScore.params.VARIABLE === 'score' && mScore.spriteName === null && mScore.visible === false, 'global variable monitor');
      assert(mHp && mHp.spriteName === 'Sprite1' && mHp.value === 0, 'sprite-local variable monitor is bound to its sprite');
      assert(mBag && mBag.opcode === 'data_listcontents' && mBag.mode === 'list' && mBag.params.LIST === 'bag' && Array.isArray(mBag.value), 'list monitor');
      assert(c.json.monitors.every((m) => Number.isFinite(m.x) && Number.isFinite(m.y)), 'default positions');
      // an existing monitor is kept as is
      mScore.visible = true;
      mScore.x = 99;
      compileToScratch('@when_flag_clicked\ndef main():\n    score = 0\n    self.hp = 5\n    show_variable("score")\n    show_variable(self.hp)\n    list_add("bag", 1)\n    show_list("bag")\n', c.sprite, c.stage, c.json);
      assert.strictEqual(c.json.monitors.length, 3);
      assert(c.json.monitors.find((m) => m.id === scoreId).visible === true && c.json.monitors.find((m) => m.id === scoreId).x === 99, 'existing monitor untouched');
      // dropping a variable removes its monitor, the others stay
      compileToScratch('@when_flag_clicked\ndef main():\n    show_variable("score")\n    self.hp = 5\n    show_variable(self.hp)\n', c.sprite, c.stage, c.json);
      assert(!c.json.monitors.some((m) => m.id === bagId), 'monitor of the removed list is cleaned up');
      assert(c.json.monitors.some((m) => m.id === scoreId) && c.json.monitors.some((m) => m.id === hpId));
      const { dec1 } = roundTrip('@when_flag_clicked\ndef main():\n    score = 1\n    show_variable("score")\n    hide_variable("score")\n    list_add("bag", 1)\n    show_list("bag")\n    hide_list("bag")\n');
      for (const line of ['show_variable("score")', 'hide_variable("score")', 'show_list("bag")', 'hide_list("bag")']) assert(dec1.includes(line), line);
      // preview: hidden monitors recorded in project.json start hidden, show_variable reveals them
      const pj = mk();
      compileToScratch('@when_flag_clicked\ndef main():\n    score = 1\n    show_variable("score")\n', pj.sprite, pj.stage, pj.json);
      const simM = new StagePreview({ width: 480, height: 360, getContext: () => mockCtx });
      simM.projectJson = pj.json;
      simM.reset();
      assert(simM.hiddenMonitors.has('score'), 'generated monitor is initially hidden');
      await simM.runAst(parse(tokenize('@when_flag_clicked\ndef main():\n    score = 1\n    show_variable("score")\n')));
      assert(simM.visibleMonitors.has('score') && !simM.hiddenMonitors.has('score'));
    }

    // 14.5 Text to Speech + Translate
    {
      const src = '@when_flag_clicked\ndef main():\n    set_voice("giant")\n    set_language("es")\n    speak("Hola")\n    say(translate("hello", "fr"))\n    say(language())\n';
      const { c, dec1 } = roundTrip(src);
      assert(c.json.extensions.includes('text2speech') && c.json.extensions.includes('translate'), 'both extensions registered');
      const voice = byOp(c.sprite, 'text2speech_setVoice')[0];
      const vMenu = c.sprite.blocks[voice.inputs.VOICES[1]];
      assert(vMenu.opcode === 'text2speech_menu_voices' && vMenu.fields.voices[0] === 'GIANT' && vMenu.shadow, 'voice menu shadow (upper-cased)');
      const lang = byOp(c.sprite, 'text2speech_setLanguage')[0];
      const lMenu = c.sprite.blocks[lang.inputs.LANGUAGE[1]];
      assert(lMenu.opcode === 'text2speech_menu_languages' && lMenu.fields.languages[0] === 'es');
      assert.strictEqual(byOp(c.sprite, 'text2speech_speakAndWait')[0].inputs.WORDS[1][1], 'Hola');
      const tr = byOp(c.sprite, 'translate_getTranslate')[0];
      assert.strictEqual(c.sprite.blocks[tr.inputs.LANGUAGE[1]].opcode, 'translate_menu_languages');
      assert.strictEqual(c.sprite.blocks[tr.inputs.LANGUAGE[1]].fields.languages[0], 'fr');
      assert(byOp(c.sprite, 'translate_getViewerLanguage').length === 1);
      for (const line of ['set_voice("giant")', 'set_language("es")', 'speak("Hola")', 'translate("hello", "fr")', 'language()']) assert(dec1.includes(line), line + '\n' + dec1);
      assert(compileErr('@when_flag_clicked\ndef m():\n    set_voice("robot")\n') instanceof CompileError, 'unknown voice rejected');
      compileToScratch('@when_flag_clicked\ndef main():\n    pass\n', c.sprite, c.stage, c.json);
      assert(!c.json.extensions.includes('text2speech') && !c.json.extensions.includes('translate'), 'extensions dropped when unused');
      // Stage scripts may use music / speech blocks as well
      assert(compileErr('@when_flag_clicked\ndef m():\n    play_note(60, 1)\n    speak("x")\n', true) === null);
    }

    // 14.6 Preview runtime
    {
      const sim14 = new StagePreview({ width: 480, height: 360, getContext: () => mockCtx });
      await sim14.runAst(parse(tokenize(`
@when_flag_clicked
def main():
    goto(0, 0)
    wait(0.12)
    goto(239, 0)
    wait(0.12)
    goto(0, 0)
    wait(0.12)
    goto(239, 0)
    wait(0.12)

@when_touching("edge")
def hit():
    hits += 1
`)));
      assert.strictEqual(sim14.vars.hits, 2, 'when_touching fires once per rising edge, got ' + sim14.vars.hits);

      const simMusic = new StagePreview({ width: 480, height: 360, getContext: () => mockCtx });
      const t0 = Date.now();
      await simMusic.runAst(parse(tokenize(`
@when_flag_clicked
def main():
    set_tempo(500)
    set_instrument(4)
    play_note(60, 1)
    play_drum(1, 0.5)
    rest(0.5)
    a = tempo()
    change_tempo(1000)
    b = tempo()
    set_tempo(1)
    c = tempo()
    set_tempo(500)
    heard = translate("hola", "en")
    lang = language()
    set_voice("kitten")
    set_language("de")
    speak("ignored without speech synthesis")
`)));
      const elapsed = Date.now() - t0;
      assert(elapsed >= 150 && elapsed < 1500, 'music waits (1 + 0.5 + 0.5 beats at 500 bpm = 240ms), took ' + elapsed);
      assert.strictEqual(simMusic.vars.a, 500);
      assert.strictEqual(simMusic.vars.b, 500, 'tempo clamps to 500');
      assert.strictEqual(simMusic.vars.c, 20, 'tempo clamps to 20');
      assert.strictEqual(simMusic.vars.heard, 'hola', 'translate returns the text unchanged');
      assert.strictEqual(simMusic.vars.lang, 'en');
      assert.strictEqual(simMusic.sprite.instrument, 4);
      assert.strictEqual(simMusic.ttsVoice, 'KITTEN');
      assert.strictEqual(simMusic.ttsLang, 'de');

      // speechSynthesis is used when present and skipped while muted
      const spoken = [];
      const prevWin = global.window;
      global.window = {
        addEventListener() {},
        speechSynthesis: { speak: (u) => { spoken.push(u.text); setTimeout(() => u.onend && u.onend(), 5); }, cancel() {} },
        SpeechSynthesisUtterance: function (text) { this.text = text; }
      };
      const simTts = new StagePreview({ width: 480, height: 360, getContext: () => mockCtx });
      await simTts.runAst(parse(tokenize('@when_flag_clicked\ndef main():\n    speak("one")\n')));
      simTts.muted = true;
      await simTts.runAst(parse(tokenize('@when_flag_clicked\ndef main():\n    speak("two")\n')));
      global.window = prevWin;
      assert.deepStrictEqual(spoken, ['one'], 'speak uses speechSynthesis and respects mute');
    }
  }

  console.log('--- 15. Testing v1.3.0 UX Safety, Palette Tooltips & Scratch 3.0 Runtime Parity ---');
  {
    // 15.1 Scratch-compatible random(a, b): integer, inverted, equal, float, and 0.0/1.0 literal preservation
    for (let i = 0; i < 40; i++) {
      const iv = StagePreview.scratchRandom(1, 10);
      assert(Number.isInteger(iv) && iv >= 1 && iv <= 10, `integer random out of bounds: ${iv}`);
      const rev = StagePreview.scratchRandom(10, 1);
      assert(Number.isInteger(rev) && rev >= 1 && rev <= 10, `inverted random out of bounds: ${rev}`);
      assert.strictEqual(StagePreview.scratchRandom(5, 5), 5, 'equal integer bounds must return 5');
    }
    let sawFractional = false;
    for (let i = 0; i < 40; i++) {
      const fv = StagePreview.scratchRandom(0.1, 0.9);
      assert(fv >= 0.1 && fv <= 0.9, `float random out of bounds: ${fv}`);
      if (!Number.isInteger(fv)) sawFractional = true;
    }
    assert(sawFractional, 'random(0.1, 0.9) must produce non-integer floats');

    // Compiler preserves raw float literal "0.0" / "1.0" so random(0.0, 1.0) stays float in .sb3 & preview
    const rProj = createDefaultProject();
    const rStage = rProj.projectJson.targets[0];
    const rSprite = rProj.projectJson.targets[1];
    const rCompiled = compileToScratch('@when_flag_clicked\ndef main():\n    r = random(0.0, 1.0)\n', rSprite, rStage, rProj.projectJson);
    const rndBlock = Object.values(rCompiled.blocks).find((b) => b.opcode === 'operator_random');
    assert(rndBlock, 'operator_random block must exist');
    assert.strictEqual(rndBlock.inputs.FROM[1][1], '0.0', 'float literal 0.0 must keep decimal point in .sb3');
    assert.strictEqual(rndBlock.inputs.TO[1][1], '1.0', 'float literal 1.0 must keep decimal point in .sb3');

    let sawZeroOneFloat = false;
    for (let i = 0; i < 40; i++) {
      const v = StagePreview.scratchRandom('0.0', '1.0');
      assert(v >= 0 && v <= 1, `scratchRandom("0.0", "1.0") out of bounds: ${v}`);
      if (v > 0 && v < 1) sawZeroOneFloat = true;
    }
    assert(sawZeroOneFloat, 'scratchRandom("0.0", "1.0") must return fractional values');

    // Negating a float literal twice must not write "--2.0" (Scratch reads it as NaN -> 0)
    const nProj = createDefaultProject();
    const nCompiled = compileToScratch(
      '@when_flag_clicked\ndef main():\n    move(- -2.0)\n    turn_right(-(-2.5))\n    change_x(-3.0)\n',
      nProj.projectJson.targets[1], nProj.projectJson.targets[0], nProj.projectJson
    );
    const numTexts = Object.values(nCompiled.blocks)
      .filter((b) => b.opcode === 'motion_movesteps' || b.opcode === 'motion_turnright' || b.opcode === 'motion_changexby')
      .map((b) => Object.values(b.inputs)[0][1][1]);
    assert.deepStrictEqual(numTexts.sort(), ['-3.0', '2.0', '2.5'].sort(), `double negation must fold cleanly, got ${numTexts}`);
    for (const t of numTexts) assert(!Number.isNaN(Number(t)), `literal "${t}" must stay numeric in .sb3`);

    // 15.2 bitmapResolution scaling in getCostumeMetrics & _getActorHalfSize
    const m2 = StagePreview.getCostumeMetrics({ bitmapResolution: 2 }, { naturalWidth: 96, naturalHeight: 64 });
    assert.strictEqual(m2.drawW, 48, 'bitmapResolution=2 must halve rendered width');
    assert.strictEqual(m2.drawH, 32, 'bitmapResolution=2 must halve rendered height');
    const m1 = StagePreview.getCostumeMetrics({ bitmapResolution: 1 }, { naturalWidth: 96, naturalHeight: 64 });
    assert.strictEqual(m1.drawW, 96);
    assert.strictEqual(m1.drawH, 64);

    const simRes = new StagePreview({ width: 480, height: 360, getContext: () => mockCtx });
    simRes.imageCache.set('hi_res.png', { complete: true, naturalWidth: 96, naturalHeight: 64 });
    const half = simRes._getActorHalfSize({
      size: 100,
      currentCostume: 0,
      costumes: [{ md5ext: 'hi_res.png', bitmapResolution: 2 }]
    });
    assert.strictEqual(half.halfW, 24, '_getActorHalfSize must account for bitmapResolution=2');
    assert.strictEqual(half.halfH, 16, '_getActorHalfSize height must account for bitmapResolution=2');

    // 15.3 Scratch 3.0 stage fencing (15px visible margin)
    const fenced = StagePreview.computeFencedPos(1000, -1000, 24, 24);
    assert.strictEqual(fenced.x, 249, 'fencing x for halfW=24 must clamp to 240 + 24 - 15 = 249');
    assert.strictEqual(fenced.y, -189, 'fencing y for halfH=24 must clamp to -(180 + 24 - 15) = -189');
    const tinyFenced = StagePreview.computeFencedPos(1000, 1000, 4, 4);
    assert.strictEqual(tinyFenced.x, 240, 'tiny sprite fencing must not exceed stage edge 240');
    assert.strictEqual(tinyFenced.y, 180, 'tiny sprite fencing must not exceed stage edge 180');

    const simFence = new StagePreview({ width: 480, height: 360, getContext: () => mockCtx });
    await simFence.runAst(parse(tokenize('@when_flag_clicked\ndef main():\n    pen_down()\n    goto(999, 999)\n')));
    assert.strictEqual(simFence.sprite.x, 249, 'runtime goto(999, 999) must fence to x=249');
    assert.strictEqual(simFence.sprite.y, 189, 'runtime goto(999, 999) must fence to y=189');
    simFence.reset();

    // 15.4 On-stage monitor layout & setMonitorValue
    const laid = StagePreview.layoutMonitors([
      { id: 'm1', mode: 'default', x: null, y: null },
      { id: 'm2', mode: 'default', x: null, y: null },
      { id: 'm3', mode: 'list', x: null, y: null }
    ]);
    assert.strictEqual(laid.length, 3);
    const overlaps = (a, b) =>
      a.resolvedX < b.resolvedX + b.resolvedW &&
      a.resolvedX + a.resolvedW > b.resolvedX &&
      a.resolvedY < b.resolvedY + b.resolvedH &&
      a.resolvedY + a.resolvedH > b.resolvedY;
    assert(!overlaps(laid[0], laid[1]), 'auto-placed monitors m1 and m2 must not overlap');
    assert(!overlaps(laid[0], laid[2]) && !overlaps(laid[1], laid[2]), 'auto-placed list monitor m3 must not overlap');
    for (const m of laid) {
      assert(m.resolvedX >= 0 && m.resolvedX + m.resolvedW <= 480, 'monitor must fit horizontally in 480px stage');
      assert(m.resolvedY >= 0 && m.resolvedY + m.resolvedH <= 360, 'monitor must fit vertically in 360px stage');
    }

    const simMon = new StagePreview({ width: 480, height: 360, getContext: () => mockCtx });
    simMon.vars.score = 0;
    simMon.sprite.name = 'Sprite1';
    simMon.sprite.localVars.hp = 10;
    simMon.setMonitorValue('score', null, 42);
    simMon.setMonitorValue('hp', 'Sprite1', 77);
    assert.strictEqual(simMon.vars.score, 42, 'setMonitorValue must update global variable');
    assert.strictEqual(simMon.sprite.localVars.hp, 77, 'setMonitorValue must update sprite-local variable');

    // 15.5 3-locale HTML contract & 100% palette chip tooltip coverage
    const htmlFiles = [
      path.join(__dirname, '..', 'index.html'),
      path.join(__dirname, '..', 'en', 'index.html'),
      path.join(__dirname, '..', 'ru', 'index.html')
    ];
    for (const filePath of htmlFiles) {
      const html = fs.readFileSync(filePath, 'utf8');
      assert(html.includes('id="btn-stage-fullscreen"'), `${filePath} must have #btn-stage-fullscreen`);
      assert(html.includes('id="stage-monitors-layer"'), `${filePath} must have #stage-monitors-layer`);
      for (const teleId of ['tele-x', 'tele-y', 'tele-size', 'tele-dir']) {
        assert(
          new RegExp(`<input[^>]*id="${teleId}"`).test(html),
          `${filePath} must render #${teleId} as an editable <input>`
        );
      }
      const chipMatches = [...html.matchAll(/class="palette-chip"[^>]*data-insert="([^"]+)"/g)];
      assert(chipMatches.length >= 80, `${filePath} must have at least 80 palette chips (found ${chipMatches.length})`);
      for (const match of chipMatches) {
        const ins = match[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
        for (const lang of ['uk', 'en', 'ru']) {
          const tip = I18n.getPaletteTip(ins, lang);
          assert(tip && tip.length > 3, `Missing ${lang} palette tooltip for data-insert="${ins}"`);
        }
      }
    }
  }

  console.log('--- 16. Testing Localized Core Messages (compiler, block tree, .sb3 bridge, lesson templates) ---');
  {
    const Messages = require('../js/messages.js');
    const langs = ['uk', 'en', 'ru'];
    const CYRILLIC = /[А-Яа-яІіЇїЄєҐґЁё]/;
    const UK_ONLY = /[ІіЇїЄєҐґ]/;

    // 16.1 Same keys and the same placeholders in every language
    const ukKeys = Object.keys(Messages.MESSAGES.uk);
    const placeholders = (t) => (String(t).match(/\{\w+\}/g) || []).sort().join(',');
    for (const lang of ['en', 'ru']) {
      assert.deepStrictEqual(Object.keys(Messages.MESSAGES[lang]).sort(), ukKeys.slice().sort(), `${lang} message keys must match uk`);
      for (const key of ukKeys) {
        assert.strictEqual(placeholders(Messages.MESSAGES[lang][key]), placeholders(Messages.MESSAGES.uk[key]), `${lang}.${key} placeholders must match uk`);
      }
      for (const key of ukKeys) {
        const text = Messages.MESSAGES[lang][key];
        if (lang === 'en') assert(!CYRILLIC.test(text), `en.${key} must not contain Cyrillic: ${text}`);
        if (lang === 'ru') assert(!UK_ONLY.test(text), `ru.${key} must not contain Ukrainian-only letters: ${text}`);
      }
    }

    // 16.2 Every key used by the core modules exists, and the modules hold no hard-coded Cyrillic text
    for (const file of ['compiler.js', 'decompiler.js', 'sb3Bridge.js']) {
      const src = fs.readFileSync(path.join(__dirname, '..', 'js', file), 'utf8');
      for (const m of src.matchAll(/\btr\('([a-zA-Z0-9_]+)'/g)) {
        assert(Object.prototype.hasOwnProperty.call(Messages.MESSAGES.uk, m[1]), `${file} uses unknown message key ${m[1]}`);
      }
      const codeLines = src.split('\n').filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l));
      const leaking = codeLines.filter((l) => CYRILLIC.test(l.replace(/\/\/.*$/, '')));
      assert.deepStrictEqual(leaking, [], `${file} must not contain hard-coded Cyrillic strings`);
    }
    // Single-pass formatting: a value that contains "{line}" is not expanded again
    assert.strictEqual(Messages.format('err_unknown_char', { ch: '{line}', line: 7 }, 'en'), 'Unknown character "{line}" on line 7.');

    // 16.3 Diagnostics, block labels and generated comments follow the page language
    global.PyScratchI18n = I18n;
    try {
      const cases = {
        uk: { colon: 'двокрапку', header: 'СКРИПТ ГРАВЦЯ', flag: 'Коли натиснуто зелений прапорець', stage: 'Неможливо видалити Сцену' },
        en: { colon: 'colon', header: 'PLAYER SCRIPT', flag: 'When green flag clicked', stage: 'The Stage cannot be deleted' },
        ru: { colon: 'двоеточие', header: 'СКРИПТ ИГРОКА', flag: 'Когда щёлкнут по зелёному флагу', stage: 'Невозможно удалить Сцену' }
      };
      for (const lang of langs) {
        I18n.setLang(lang, false);
        const c = cases[lang];
        const lp = createDefaultProject();
        const lStage = lp.projectJson.targets[0];
        const lSprite = lp.projectJson.targets[1];
        assert.throws(
          () => compileToScratch('@when_flag_clicked\ndef main()\n    move(10)\n', lSprite, lStage, lp.projectJson),
          (err) => err instanceof CompileError && err.line === 2 && err.message.includes(c.colon),
          `${lang}: missing-colon diagnostic`
        );
        assert.throws(
          () => compileToScratch('@when_flag_clicked\ndef main():\n    break\n', lSprite, lStage, lp.projectJson),
          (err) => err instanceof CompileError && err.message.startsWith('break') && (lang !== 'en' || !CYRILLIC.test(err.message)),
          `${lang}: unsupported-statement hint`
        );
        assert.throws(
          () => compileToScratch('@when_flag_clicked\ndef main():\n    set_effect("rainbow", 5)\n', lSprite, lStage, lp.projectJson),
          (err) => err instanceof CompileError && err.message.includes('"rainbow"') && err.message.includes('"GHOST"') && (lang !== 'en' || !CYRILLIC.test(err.message)),
          `${lang}: whitelist diagnostic`
        );
        assert.throws(() => deleteSprite(lp.projectJson, 0), (err) => err.message.includes(c.stage), `${lang}: .sb3 bridge error`);

        compileToScratch('@when_flag_clicked\ndef main():\n    move(10)\n', lSprite, lStage, lp.projectJson);
        const dec = decompileTarget(lSprite, lStage);
        assert(dec.startsWith(`# === ${c.header} (Sprite1) ===`), `${lang}: decompiled header, got ${dec.split('\n')[0]}`);
        const hatId = Object.keys(lSprite.blocks).find((id) => lSprite.blocks[id].opcode === 'event_whenflagclicked');
        assert.strictEqual(formatBlockUk(hatId, lSprite.blocks).label, c.flag, `${lang}: block tree label`);
        const moveId = Object.keys(lSprite.blocks).find((id) => lSprite.blocks[id].opcode === 'motion_movesteps');
        const moveLabel = formatBlockUk(moveId, lSprite.blocks).label;
        assert(moveLabel.includes('10') && (lang !== 'en' || !CYRILLIC.test(moveLabel)), `${lang}: move label ${moveLabel}`);
        // The decompiled code recompiles to the same blocks in every language
        const again = compileToScratch(dec, lSprite, lStage, lp.projectJson);
        assert(Object.values(again.blocks).some((b) => b.opcode === 'motion_movesteps'), `${lang}: recompiles`);
      }
    } finally {
      I18n.setLang('uk', false);
      delete global.PyScratchI18n;
    }

    // 16.4 Lesson templates and the new-sprite starter code compile in every language
    const appSrc = fs.readFileSync(path.join(__dirname, '..', 'js', 'app.js'), 'utf8');
    const l10nMatch = appSrc.match(/const SNIPPET_L10N = (\{[\s\S]*?\n  \});/);
    assert(l10nMatch, 'SNIPPET_L10N must exist in js/app.js');
    const SNIPPET_L10N = new Function(`return ${l10nMatch[1]};`)();
    const localize = (code, lang) => (SNIPPET_L10N[lang] || []).reduce((acc, [from, to]) => acc.split(from).join(to), code);
    for (const lang of langs) {
      for (const [key, code] of Object.entries(SNIPPETS)) {
        const text = localize(code, lang);
        if (lang === 'en') assert(!CYRILLIC.test(text), `en snippet ${key} must be fully English`);
        if (lang === 'ru') assert(!UK_ONLY.test(text), `ru snippet ${key} must not keep Ukrainian text`);
        const sp = createDefaultProject();
        const res = compileToScratch(text, sp.projectJson.targets[1], sp.projectJson.targets[0], sp.projectJson);
        assert(Object.keys(res.blocks).length > 3, `${lang} snippet ${key} must compile`);
      }
      const starter = I18n.DICT[lang].starter_sprite_code.split('{name}').join('Sprite2').split('{x}').join('60');
      const sp = createDefaultProject();
      compileToScratch(starter, sp.projectJson.targets[1], sp.projectJson.targets[0], sp.projectJson);
      if (lang === 'en') assert(!CYRILLIC.test(starter), 'en starter code must be English');
    }
    for (const [from] of SNIPPET_L10N.en) {
      assert(Object.values(SNIPPETS).some((c) => c.includes(from)) || /Текст|Думка|Питання|ключ/.test(from), `SNIPPET_L10N fragment ${from} is not used`);
    }

    // 16.5 Every page loads the message catalog before the core modules
    for (const page of ['index.html', 'en/index.html', 'ru/index.html']) {
      const html = fs.readFileSync(path.join(__dirname, '..', page), 'utf8');
      const iMsg = html.indexOf('js/messages.js');
      assert(iMsg > 0 && iMsg < html.indexOf('js/sb3Bridge.js') && iMsg < html.indexOf('js/compiler.js'), `${page} must load js/messages.js before the core modules`);
    }
  }

  console.log('--- 17. Testing v1.5.0 3D/Pen Parity, Scratch Math, Fast @warp & Supernova 3D Regressions ---');
  {
    // 17.1 Exact Scratch 3.0 HSB/HSV Pen color model (brightness=100 must NOT wash out to white!)
    const orange = StagePreview.hsbToCssRgba(14 * 3.6, 95, 100, 1);
    assert.strictEqual(orange, 'rgba(255, 216, 13, 1)', `HSB(50.4, 95, 100) must be golden-orange, got ${orange}`);
    const flare = StagePreview.hsbToCssRgba(8 * 3.6, 95, 100, 1);
    assert.strictEqual(flare, 'rgba(255, 129, 13, 1)', `HSB(28.8, 95, 100) must be vivid orange, got ${flare}`);
    const halfBright = StagePreview.hsbToCssRgba(0, 100, 50, 1);
    assert.strictEqual(halfBright, 'rgba(128, 0, 0, 1)', `HSB(0, 100, 50) must be dark red, got ${halfBright}`);

    // 17.2 pen_down() circular dot via arc()+fill(), hidden pen_stamp(), penSize clamp 1..1200, numeric RGB/ARGB
    let arcCalls = 0;
    let lastArcRadius = 0;
    let lastFillStyle = '';
    let stampDraws = 0;
    const penMockCtx = {
      ...mockCtx,
      arc(x, y, r) {
        arcCalls++;
        lastArcRadius = r;
        lastFillStyle = this.fillStyle;
      },
      fill() {
        stampDraws++;
      }
    };
    const prevDoc = global.document;
    global.document = {
      createElement: () => ({ width: 480, height: 360, getContext: () => penMockCtx })
    };
    try {
      const simPen = new StagePreview({ width: 480, height: 360, getContext: () => penMockCtx });
      await simPen.runAst(parse(tokenize(`
@when_flag_clicked
def main():
    hide()
    set_pen_param("color", 14)
    set_pen_param("saturation", 95)
    set_pen_param("brightness", 100)
    set_pen_param("transparency", 0)
    set_pen_size(200)
    goto(10, 20)
    pen_down()
    pen_up()
    pen_stamp()
    set_pen_size(5000)
    set_pen_color(16744448)
`)));
      assert.strictEqual(arcCalls, 1, 'pen_down() must draw circular dot via arc()');
      assert.strictEqual(lastArcRadius, 100, 'pen_down() arc radius must be penSize / 2');
      assert.strictEqual(lastFillStyle, 'rgba(255, 216, 13, 1)', 'pen_down() dot must use HSB golden-orange');
      assert(stampDraws >= 2, 'pen_stamp() must draw even while sprite is hidden');
      assert.strictEqual(simPen.sprite.penSize, 1200, 'set_pen_size must clamp to 1200');
      assert.strictEqual(simPen.sprite.penColor, 'rgba(255, 128, 0, 1)', 'numeric 24-bit RGB 0xFF8000 must parse to orange');

      // 32-bit ARGB color
      await simPen.runAst(parse(tokenize('@when_flag_clicked\ndef main():\n    set_pen_color(2164195328)\n')));
      assert(simPen.sprite.penColor.startsWith('rgba(255, 0, 0, 0.50'), `numeric 32-bit ARGB must preserve alpha, got ${simPen.sprite.penColor}`);

      // 17.3 Supernova 3D synthetic stress test: repeat 2100 with user var i += 2 under @warp
      arcCalls = 0;
      const snProj = createDefaultProject();
      const snStage = snProj.projectJson.targets[0];
      const snSprite = snProj.projectJson.targets[1];
      snStage.variables.v_camz = ['Cam Z', 30];
      snStage.variables.v_i = ['i', 0];
      snProj.projectJson.monitors = [{ id: 'v_camz', mode: 'default', opcode: 'data_variable', params: { VARIABLE: 'Cam Z' }, spriteName: null, visible: true, x: 5, y: 5 }];
      snSprite.blocks = {
        def1: { opcode: 'procedures_definition', next: 'set_i', parent: null, inputs: { custom_block: [1, 'proto1'] }, fields: {}, shadow: false, topLevel: true, x: 0, y: 0 },
        proto1: {
          opcode: 'procedures_prototype', next: null, parent: 'def1', inputs: {}, fields: {}, shadow: true, topLevel: false,
          mutation: { tagName: 'mutation', children: [], proccode: 'render_sphere', argumentids: '[]', argumentnames: '[]', argumentdefaults: '[]', warp: 'true' }
        },
        set_i: { opcode: 'data_setvariableto', next: 'rep1', parent: 'def1', inputs: { VALUE: [1, [4, '-1']] }, fields: { VARIABLE: ['i', 'v_i'] }, shadow: false, topLevel: false },
        rep1: { opcode: 'control_repeat', next: 'set_cz', parent: 'set_i', inputs: { TIMES: [1, [6, '2100']], SUBSTACK: [2, 'chg_i'] }, fields: {}, shadow: false, topLevel: false },
        chg_i: { opcode: 'data_changevariableby', next: 'pd1', parent: 'rep1', inputs: { VALUE: [1, [4, '2']] }, fields: { VARIABLE: ['i', 'v_i'] }, shadow: false, topLevel: false },
        pd1: { opcode: 'pen_penDown', next: 'pu1', parent: 'chg_i', inputs: {}, fields: {}, shadow: false, topLevel: false },
        pu1: { opcode: 'pen_penUp', next: null, parent: 'pd1', inputs: {}, fields: {}, shadow: false, topLevel: false },
        set_cz: { opcode: 'data_changevariableby', next: null, parent: 'rep1', inputs: { VALUE: [1, [4, '5']] }, fields: { VARIABLE: ['Cam Z', 'v_camz'] }, shadow: false, topLevel: false },
        hat1: { opcode: 'event_whenflagclicked', next: 'call1', parent: null, inputs: {}, fields: {}, shadow: false, topLevel: true, x: 0, y: 200 },
        call1: {
          opcode: 'procedures_call', next: null, parent: 'hat1', inputs: {}, fields: {}, shadow: false, topLevel: false,
          mutation: { tagName: 'mutation', children: [], proccode: 'render_sphere', argumentids: '[]', warp: 'true' }
        }
      };

      const snDec = decompileTarget(snSprite, snStage);
      assert(snDec.includes('for _ in range(2100):'), `Plain control_repeat must decompile to for _ in range(2100), got:\n${snDec}`);
      assert(snDec.includes('Cam_Z += 5'), 'Spaced variable "Cam Z" must decompile to Cam_Z');

      // Recompile must NOT create a duplicate "Cam_Z" variable and must preserve "Cam Z" monitor
      const snRecompiled = compileToScratch(snDec, snSprite, snStage, snProj.projectJson);
      const snVarNames = Object.values(snStage.variables).map((v) => v[0]);
      assert(snVarNames.includes('Cam Z') && !snVarNames.includes('Cam_Z'), `Must reuse "Cam Z" without creating duplicate "Cam_Z", got ${snVarNames}`);
      assert(snProj.projectJson.monitors.some((m) => m.params && m.params.VARIABLE === 'Cam Z'), 'Monitor for "Cam Z" must survive recompile');

      // Execute the 2100-iteration @warp loop in StagePreview and verify speed + state
      const simSn = new StagePreview({ width: 480, height: 360, getContext: () => penMockCtx });
      const t0 = Date.now();
      await simSn.runProject(new Map([[1, snRecompiled.ast]]), snProj.projectJson, snProj.assetsMap);
      const dt = Date.now() - t0;
      assert.strictEqual(simSn.vars.i, 4199, `User variable i must reach -1 + 2100*2 = 4199 without shadowing, got ${simSn.vars.i}`);
      assert.strictEqual(simSn.vars['Cam Z'], 35, `Sanitized Cam_Z must update original "Cam Z" from 30 to 35, got ${simSn.vars['Cam Z']}`);
      assert.strictEqual(arcCalls, 2100, `All 2100 pen_down dots must render via arc(), got ${arcCalls}`);
      assert(dt < 400, `Synchronous @warp 2100-iter loop must run fast (<400ms, actual ${dt}ms)`);
      simSn.reset();
    } finally {
      global.document = prevDoc;
    }

    // 17.4 list_contents, double-minus, legacy Pen opcodes, proccode collisions
    {
      const p17 = createDefaultProject();
      const sStage = p17.projectJson.targets[0];
      const sSprite = p17.projectJson.targets[1];
      sStage.lists.l_chars = ['chars', ['a', 'b', 'c']];
      sStage.lists.l_words = ['words', ['hi', 'there']];
      sSprite.blocks = {
        hat: { opcode: 'event_whenflagclicked', next: 's1', parent: null, inputs: {}, fields: {}, shadow: false, topLevel: true, x: 0, y: 0 },
        s1: { opcode: 'looks_say', next: 's2', parent: 'hat', inputs: { MESSAGE: [3, [13, 'chars', 'l_chars'], [10, '']] }, fields: {}, shadow: false, topLevel: false },
        s2: { opcode: 'looks_say', next: 's3', parent: 's1', inputs: { MESSAGE: [3, 'sub_dbl', [10, '']] }, fields: {}, shadow: false, topLevel: false },
        sub_dbl: { opcode: 'operator_subtract', next: null, parent: 's2', inputs: { NUM1: [1, [4, '0']], NUM2: [1, [4, '-5']] }, fields: {}, shadow: false, topLevel: false },
        s3: { opcode: 'pen_setPenHueToNumber', next: 's4', parent: 's2', inputs: { HUE: [1, [4, '20']] }, fields: {}, shadow: false, topLevel: false },
        s4: { opcode: 'pen_changePenShadeBy', next: 'c1', parent: 's3', inputs: { SHADE: [1, [4, '10']] }, fields: {}, shadow: false, topLevel: false },
        c1: { opcode: 'procedures_call', next: 'c2', parent: 's4', inputs: { a1: [1, [4, '1']] }, fields: {}, shadow: false, topLevel: false, mutation: { proccode: 'draw %s line', argumentids: '["a1"]', warp: 'false' } },
        c2: { opcode: 'procedures_call', next: null, parent: 'c1', inputs: { a2: [1, [4, '2']] }, fields: {}, shadow: false, topLevel: false, mutation: { proccode: 'draw %s tri', argumentids: '["a2"]', warp: 'false' } },
        d1: { opcode: 'procedures_definition', next: null, parent: null, inputs: { custom_block: [1, 'p1'] }, fields: {}, shadow: false, topLevel: true, x: 0, y: 200 },
        p1: { opcode: 'procedures_prototype', next: null, parent: 'd1', inputs: {}, fields: {}, shadow: true, topLevel: false, mutation: { proccode: 'draw %s line', argumentids: '["a1"]', argumentnames: '["x"]', argumentdefaults: '[""]', warp: 'false' } },
        d2: { opcode: 'procedures_definition', next: null, parent: null, inputs: { custom_block: [1, 'p2'] }, fields: {}, shadow: false, topLevel: true, x: 0, y: 300 },
        p2: { opcode: 'procedures_prototype', next: null, parent: 'd2', inputs: {}, fields: {}, shadow: true, topLevel: false, mutation: { proccode: 'draw %s tri', argumentids: '["a2"]', argumentnames: '["y"]', argumentdefaults: '[""]', warp: 'false' } }
      };
      const dec17 = decompileTarget(sSprite, sStage);
      assert(dec17.includes('say(list_contents("chars"))'), 'Type 13 list reporter must decompile to list_contents(...)');
      assert(dec17.includes('say(-(-5))') && !dec17.includes('--5'), '0 - (-5) must decompile as -(-5), not --5');
      assert(dec17.includes('set_pen_param("color", (20 / 2))'), 'Legacy pen_setPenHueToNumber must map to set_pen_param with /2 hue conversion');
      assert(dec17.includes('change_pen_param("brightness", 10)'), 'Legacy pen_changePenShadeBy must map to change_pen_param');
      assert(dec17.includes('def draw(x):') && dec17.includes('def draw_2(y):'), 'Colliding procedures must get unique names');
      assert(dec17.includes('draw(1)') && dec17.includes('draw_2(2)'), 'Calls to colliding proccodes must resolve to distinct defs');
      compileToScratch(dec17, sSprite, sStage, p17.projectJson);

      const simL = new StagePreview({ width: 480, height: 360, getContext: () => mockCtx });
      await simL.runAst(parse(tokenize(`
@when_flag_clicked
def main():
    list_add("c", "x")
    list_add("c", "y")
    list_add("w", "hello")
    list_add("w", "world")
    s_chars = list_contents("c")
    s_words = list_contents("w")
`)));
      assert.strictEqual(simL.vars.s_chars, 'xy', 'list_contents of single-char strings joins without spaces');
      assert.strictEqual(simL.vars.s_words, 'hello world', 'list_contents of multi-char strings joins with spaces');
    }

    // 17.5 Scientific notation, stop("other scripts in stage"), punctuation keys, Scratch math & dynamic set_size
    {
      const pMath = createDefaultProject();
      const mStage = pMath.projectJson.targets[0];
      compileToScratch(`
@when_flag_clicked
def main():
    eps = 1e-7
    big = 2.5E+3
    k = key_pressed("-")
    stop("other scripts in stage")
`, mStage, mStage, pMath.projectJson);
      const stopB = Object.values(mStage.blocks).find((b) => b.opcode === 'control_stop');
      assert(stopB && stopB.fields.STOP_OPTION[0] === 'other scripts in stage' && stopB.mutation.hasnext === 'true');

      const simM = new StagePreview({ width: 480, height: 360, getContext: () => mockCtx });
      await simM.runAst(parse(tokenize(`
@when_flag_clicked
def main():
    m1 = -1 % 360
    m2 = 1 % -360
    d_inf = 1 / 0
    d_ninf = -1 / 0
    d_nan = 0 / 0
    s1 = sin(1)
    t90 = tan(90)
    t270 = tan(270)
    eps = 1e-7
    goto(12.34, -56.78)
    rx = x_position()
    ry = y_position()
`)));
      assert.strictEqual(simM.vars.m1, 359, 'Euclidean mod: -1 % 360 == 359');
      assert.strictEqual(simM.vars.m2, -359, 'Euclidean mod: 1 % -360 == -359');
      assert.strictEqual(simM.vars.d_inf, Infinity, '1 / 0 == Infinity');
      assert.strictEqual(simM.vars.d_ninf, -Infinity, '-1 / 0 == -Infinity');
      assert(Number.isNaN(simM.vars.d_nan), '0 / 0 == NaN');
      assert(Math.abs(simM.vars.s1 - 0.0174524064) < 1e-9, `sin(1) must have 10-decimal precision, got ${simM.vars.s1}`);
      assert.strictEqual(simM.vars.t90, Infinity, 'tan(90) == Infinity');
      assert.strictEqual(simM.vars.t270, -Infinity, 'tan(270) == -Infinity');
      assert.strictEqual(simM.vars.eps, 1e-7, 'scientific notation 1e-7 must evaluate accurately');
      assert.strictEqual(simM.vars.rx, 12.34, 'x_position() must preserve floating-point precision');
      assert.strictEqual(simM.vars.ry, -56.78, 'y_position() must preserve floating-point precision');

      // Dynamic set_size with 0x0 costume trick (used in 3D/scrolling Scratch projects)
      simM.imageCache.set('empty.svg', { complete: true, naturalWidth: 0, naturalHeight: 0 });
      simM.sprite.costumes = [{ name: 'blank', md5ext: 'empty.svg', dataFormat: 'svg' }];
      simM.sprite.currentCostume = 0;
      const clamped = simM._clampActorSize(simM.sprite, 2000);
      assert.strictEqual(clamped, 2000, '0x0 costume must allow set_size(2000) without 500% cap');
      assert.deepStrictEqual(simM._getActorHalfSize(simM.sprite), { halfW: 0, halfH: 0 }, '0x0 SVG must have 0x0 half-size');

      // H3 & H4: Scratch boolean-number equality & _toBoolean truthiness
      assert.strictEqual(simM._equalsValues(true, 1), true, 'true == 1 must be true in Scratch');
      assert.strictEqual(simM._equalsValues(false, 0), true, 'false == 0 must be true in Scratch');
      assert.strictEqual(simM._equalsValues('', 0), false, '"" == 0 must remain false');
      assert.strictEqual(simM.evalExpr({ type: 'UnaryOp', op: 'not', expr: { type: 'String', value: 'false' } }), true, 'not "false" must be true');
      assert.strictEqual(simM.evalExpr({ type: 'UnaryOp', op: 'not', expr: { type: 'String', value: '0' } }), true, 'not "0" must be true');
      assert.strictEqual(simM.evalExpr({ type: 'BinOp', op: 'and', left: { type: 'String', value: 'false' }, right: { type: 'Bool', value: true } }), false, '"false" and True must be false');

      // H7: numeric switch_costume rounding & cyclic wrap
      simM.sprite.costumes = [{ name: 'c1' }, { name: 'c2' }, { name: 'c3' }];
      simM._execSyncPrimitive({ name: 'switch_costume', args: [{ type: 'Number', value: 1.6 }] }, simM.runId, simM.sprite, {}, simM._createScriptCtx(simM.sprite, simM.runId), () => 1.6);
      assert.strictEqual(simM.sprite.currentCostume, 1, 'switch_costume(1.6) must round to costume #2 (idx 1)');
      simM._execSyncPrimitive({ name: 'switch_costume', args: [{ type: 'Number', value: 0 }] }, simM.runId, simM.sprite, {}, simM._createScriptCtx(simM.sprite, simM.runId), () => 0);
      assert.strictEqual(simM.sprite.currentCostume, 2, 'switch_costume(0) must wrap cyclically to last costume (idx 2)');
    }

    // 17.6 All 5 locale HTML pages protect editor and command palette with translate="no" / notranslate + 4-way version sync
    const pkgVer = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8')).version;
    const sb3Src = fs.readFileSync(path.join(__dirname, '..', 'js', 'sb3Bridge.js'), 'utf8');
    const appSrc17 = fs.readFileSync(path.join(__dirname, '..', 'js', 'app.js'), 'utf8');
    assert(sb3Src.includes(`agent: 'pyScratch-${pkgVer}'`), `sb3Bridge.js meta.agent must match package.json ${pkgVer}`);
    assert(appSrc17.includes(`DECOMPILER_VERSION = '${pkgVer}'`), `app.js DECOMPILER_VERSION must match package.json ${pkgVer}`);
    for (const rel of ['index.html', 'en/index.html', 'ru/index.html', 'pl/index.html', 'ko/index.html']) {
      const html = fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');
      assert(/<div[^>]*id="quick-palette"[^>]*translate="no"/.test(html), `${rel} #quick-palette must have translate="no"`);
      assert(/<div[^>]*class="editor-wrap notranslate"[^>]*translate="no"/.test(html), `${rel} .editor-wrap must have notranslate + translate="no"`);
      assert(/<textarea[^>]*id="code-editor"[^>]*translate="no"/.test(html), `${rel} #code-editor must have translate="no"`);
      assert(html.includes(`preview.js?v=${pkgVer}`), `${rel} must cache-bust preview.js with ?v=${pkgVer}`);
      assert(html.includes(`style.css?v=${pkgVer}`), `${rel} must cache-bust style.css with ?v=${pkgVer}`);
    }

    // 17.7 Swarm Audit v1.5.2 regressions (S1..S5): empty conditions, prototype safety, -Infinity, builtin proc collision, colliding sanitized vars
    {
      const pS = createDefaultProject();
      const sSt = pS.projectJson.targets[0];
      const sSp = pS.projectJson.targets[1];
      sSt.variables.v_ab1 = ['a b', 10];
      sSt.variables.v_ab2 = ['a-b', 20];
      sSp.blocks = {
        d_mv: { opcode: 'procedures_definition', next: 'd_body', parent: null, inputs: { custom_block: [1, 'p_mv'] }, fields: {}, shadow: false, topLevel: true, x: 0, y: 0 },
        p_mv: { opcode: 'procedures_prototype', next: null, parent: 'd_mv', inputs: {}, fields: {}, shadow: true, topLevel: false,
          mutation: { proccode: 'move %s', argumentids: '["a1"]', argumentnames: '["d"]', argumentdefaults: '[""]', warp: 'false' } },
        d_body: { opcode: 'motion_changexby', next: null, parent: 'd_mv', inputs: { DX: [1, [4, '1']] }, fields: {}, shadow: false, topLevel: false },
        h1: { opcode: 'event_whenflagclicked', next: 'if_e', parent: null, inputs: {}, fields: {}, shadow: false, topLevel: true, x: 0, y: 120 },
        if_e: { opcode: 'control_if', next: 'ru_e', parent: 'h1', inputs: { SUBSTACK: [2, 'mv_real'] }, fields: {}, shadow: false, topLevel: false },
        mv_real: { opcode: 'motion_movesteps', next: null, parent: 'if_e', inputs: { STEPS: [1, [4, '10']] }, fields: {}, shadow: false, topLevel: false },
        ru_e: { opcode: 'control_repeat_until', next: 'c_mv', parent: 'if_e', inputs: { SUBSTACK: [2, 'sv1'] }, fields: {}, shadow: false, topLevel: false },
        sv1: { opcode: 'data_setvariableto', next: 'sv2', parent: 'ru_e', inputs: { VALUE: [1, [4, '1']] }, fields: { VARIABLE: ['a b', 'v_ab1'] }, shadow: false, topLevel: false },
        sv2: { opcode: 'data_setvariableto', next: null, parent: 'sv1', inputs: { VALUE: [1, [4, '2']] }, fields: { VARIABLE: ['a-b', 'v_ab2'] }, shadow: false, topLevel: false },
        c_mv: { opcode: 'procedures_call', next: null, parent: 'ru_e', inputs: { a1: [1, [4, '5']] }, fields: {}, shadow: false, topLevel: false,
          mutation: { proccode: 'move %s', argumentids: '["a1"]', warp: 'false' } }
      };
      const decS = decompileTarget(sSp, sSt);
      assert(decS.includes('if False:'), 'S1: empty control_if condition must decompile to if False:');
      assert(decS.includes('while not (False):'), 'S1: empty control_repeat_until must decompile to while not (False):');
      assert(decS.includes('def move_2(d):') && decS.includes('move_2(5)') && decS.includes('move(10)'), 'S4: custom proc named "move" must rename to move_2 without hijacking motion_movesteps');
      assert(decS.includes('a_b = 1') && decS.includes('a_b_2 = 2'), 'S5: colliding sanitized vars ("a b" vs "a-b") must emit distinct idents a_b and a_b_2');
      const recS = compileToScratch(decS, sSp, sSt, pS.projectJson);
      assert(Object.values(recS.blocks).some((b) => b.opcode === 'motion_movesteps'), 'S4: motion_movesteps must survive recompile');
      assert(Object.values(recS.blocks).some((b) => b.opcode === 'procedures_call'), 'S4: procedures_call must survive recompile');

      const simS = new StagePreview({ width: 480, height: 360, getContext: () => mockCtx });
      assert.strictEqual(simS.evalExpr({ type: 'Var', name: 'toString' }, simS.sprite, {}), 0, 'S2: Var "toString" must return 0, not Object.prototype.toString');
      assert.strictEqual(simS.evalExpr({ type: 'Var', name: 'constructor' }, simS.sprite, {}), 0, 'S2: Var "constructor" must return 0');
      assert.strictEqual(simS.sprite.procedures.toString, undefined, 'S2: actor.procedures must have null prototype');
      assert.strictEqual(simS._compareValues(-Infinity, -100) < 0, true, 'S3: -Infinity < -100 must be true');
      assert.strictEqual(simS._compareValues(Infinity, 100) > 0, true, 'S3: Infinity > 100 must be true');
    }
  }

  console.log('--- 18. Testing v1.6.0 Wave A: Pythonic Lists/Strings (1-based) & Block Comment Round-Trip ---');
  {
    const mk = () => {
      const proj = createDefaultProject();
      return { json: proj.projectJson, stage: proj.projectJson.targets[0], sprite: proj.projectJson.targets[1] };
    };
    const byOp = (t, op) => Object.values(t.blocks).filter((b) => b.opcode === op);

    // 18.1 Pythonic 1-based list[i], list[i] = val, compound +=, len(list), in / not in (global + self. local)
    {
      const c = mk();
      const src = `
@warp
def bump_list():
    bag[1] += 10

@when_flag_clicked
def main():
    list_add("bag", 5)
    list_add("bag", "silver")
    bag[2] = "gold"
    bump_list()
    first = bag[1]
    second = bag[2]
    n = len(bag)
    has_gold = "gold" in bag
    no_iron = "iron" not in bag
    local_list("inv")
    local_list_add("inv", "key")
    self.inv[1] = "master_key"
    loc_first = self.inv[1]
    loc_n = len(self.inv)
    loc_has = "master_key" in self.inv
    loc_miss = "torch" not in self.inv
`;
      const compiled = compileToScratch(src, c.sprite, c.stage, c.json);
      assert(byOp(c.sprite, 'data_itemoflist').length >= 3, 'bag[i] and self.inv[1] must compile to data_itemoflist');
      assert(byOp(c.sprite, 'data_replaceitemoflist').length === 3, 'bag[2]=..., bag[1]+=10, self.inv[1]=... must compile to data_replaceitemoflist');
      assert(byOp(c.sprite, 'data_lengthoflist').length === 2, 'len(bag) and len(self.inv) must compile to data_lengthoflist');
      assert(byOp(c.sprite, 'data_listcontainsitem').length === 4, 'in / not in on lists must compile to data_listcontainsitem');
      assert(Object.values(c.sprite.lists).some((l) => l[0] === 'inv'), 'self.inv must be registered on sprite.lists');

      const dec1 = decompileTarget(c.sprite, c.stage);
      assert(dec1.includes('bag[2] = "gold"'), `Expected bag[2] = "gold", got:\n${dec1}`);
      assert(dec1.includes('first = bag[1]'), 'Expected first = bag[1]');
      assert(dec1.includes('n = len(bag)'), 'Expected n = len(bag)');
      assert(dec1.includes('has_gold = ("gold" in bag)'), 'Expected ("gold" in bag)');
      assert(dec1.includes('no_iron = ("iron" not in bag)'), 'Expected ("iron" not in bag)');
      assert(dec1.includes('self.inv[1] = "master_key"'), 'Expected self.inv[1] = "master_key"');
      assert(dec1.includes('loc_n = len(self.inv)'), 'Expected len(self.inv)');
      assert(dec1.includes('loc_miss = ("torch" not in self.inv)'), 'Expected ("torch" not in self.inv)');

      // Idempotent round-trip into a brand-new empty project
      const c2 = mk();
      compileToScratch(dec1, c2.sprite, c2.stage, c2.json);
      const dec2 = decompileTarget(c2.sprite, c2.stage);
      assert.strictEqual(dec2, dec1, 'Wave A Pythonic list DSL must be 100% idempotent on fresh project round-trip');

      // Runtime execution (including @warp sync fast-path)
      const simW = new StagePreview({ width: 480, height: 360, getContext: () => mockCtx });
      await simW.runProject(new Map([[1, compiled.ast]]), c.json, createDefaultProject().assetsMap);
      assert.strictEqual(simW.vars.first, 15, 'bag[1] += 10 inside @warp must update 5 -> 15');
      assert.strictEqual(simW.vars.second, 'gold', 'bag[2] must be "gold"');
      assert.strictEqual(simW.vars.n, 2, 'len(bag) must be 2');
      assert.strictEqual(simW.vars.has_gold, true, '"gold" in bag must be true');
      assert.strictEqual(simW.vars.no_iron, true, '"iron" not in bag must be true');
      assert.strictEqual(simW.vars.loc_first, 'master_key', 'self.inv[1] must be "master_key"');
      assert.strictEqual(simW.vars.loc_n, 1, 'len(self.inv) must be 1');
      assert.strictEqual(simW.vars.loc_has, true, '"master_key" in self.inv must be true');
      assert.strictEqual(simW.vars.loc_miss, true, '"torch" not in self.inv must be true');
      simW.reset();
    }

    // 18.2 String in / not in, empty-list H3 regression, and safe fallback for spaced/colliding/solo lists
    {
      const c = mk();
      const src = `
@when_flag_clicked
def main():
    word = "Hello Scratch"
    s1 = "scratch" in word
    s2 = "python" not in word
    s3 = "cat" in "catch"
    l_str = len(word)
    z_in = "0" in empty_bag
    z_len = len(empty_bag)
    list_add("empty_bag", "later")
`;
      const compiled = compileToScratch(src, c.sprite, c.stage, c.json);
      assert.strictEqual(byOp(c.sprite, 'operator_contains').length, 3, 'string in / not in must compile to operator_contains');
      assert.strictEqual(byOp(c.sprite, 'operator_length').length, 1, 'len(word) must compile to operator_length');
      assert.strictEqual(byOp(c.sprite, 'data_lengthoflist').length, 1, 'len(empty_bag) must compile to data_lengthoflist');
      const dec1 = decompileTarget(c.sprite, c.stage);
      assert(dec1.includes('("scratch" in word)') && dec1.includes('("python" not in word)'), `String in/not in decompile:\n${dec1}`);
      const c2 = mk();
      compileToScratch(dec1, c2.sprite, c2.stage, c2.json);
      assert.strictEqual(decompileTarget(c2.sprite, c2.stage), dec1, 'String in/not in round-trip must be idempotent');

      const simS = new StagePreview({ width: 480, height: 360, getContext: () => mockCtx });
      await simS.runAst(compiled.ast);
      assert.strictEqual(simS.vars.s1, true, 'case-insensitive "scratch" in "Hello Scratch"');
      assert.strictEqual(simS.vars.s2, true, '"python" not in "Hello Scratch"');
      assert.strictEqual(simS.vars.s3, true, '"cat" in "catch"');
      assert.strictEqual(simS.vars.l_str, 13, 'len("Hello Scratch") == 13');
      assert.strictEqual(simS.vars.z_in, false, 'H3: "0" in empty_bag before first add must be false (not String(0).includes("0"))');
      assert.strictEqual(simS.vars.z_len, 0, 'H3: len(empty_bag) before first add must be 0');
      simS.reset();

      // Fallback: list with spaces, list colliding with variable, and solo list_length-only list
      const fb = mk();
      const fbSrc = `
@when_flag_clicked
def main():
    items = "abc"
    list_add("my bag", 1)
    list_replace("my bag", 1, 9)
    a = list_item("my bag", 1)
    list_add("items", "x")
    b = list_length("items")
    d = contains(items, "b")
    e = list_length("solo")
`;
      compileToScratch(fbSrc, fb.sprite, fb.stage, fb.json);
      const fbDec1 = decompileTarget(fb.sprite, fb.stage);
      assert(fbDec1.includes('list_replace("my bag", 1, 9)'), 'Spaced list name must fall back to list_replace');
      assert(fbDec1.includes('list_item("my bag", 1)'), 'Spaced list name must fall back to list_item');
      assert(fbDec1.includes('list_length("items")'), 'Var-colliding list name must fall back to list_length');
      assert(fbDec1.includes('contains(items, "b")'), 'Var-colliding string contains must fall back to contains()');
      assert(fbDec1.includes('list_length("solo")'), 'Solo list_length list must fall back to list_length()');
      const fb2 = mk();
      compileToScratch(fbDec1, fb2.sprite, fb2.stage, fb2.json);
      assert.strictEqual(decompileTarget(fb2.sprite, fb2.stage), fbDec1, 'Fallback list forms must be idempotent on fresh project');
    }

    // 18.3 Block comment round-trip (target.comments <-> Python #) + H1/H2 hardening
    {
      const c = mk();
      c.sprite.comments = {
        ws1: { blockId: null, x: 10, y: 10, width: 150, height: 100, minimized: false, text: 'floating note' }
      };
      const cmSrc = `# === СКРИПТ ГРАВЦЯ (Sprite1) ===
# Entry point note
@when_flag_clicked
def main():
    # === Phase 1 ===
    # Step forward
    move(10)  # inline note
    # Loop comment
    for i in range(3):
        say(i)
    # Check branch
    if i == 3:
        hide()
    # Second branch
    elif i == 2:
        show()
`;
      compileToScratch(cmSrc, c.sprite, c.stage, c.json);
      const allTexts = Object.values(c.sprite.comments).map((cm) => cm.text);
      assert(!allTexts.some((t) => t.includes('СКРИПТ ГРАВЦЯ')), 'Line-1 decompiler header must NOT become a target.comment');
      assert(allTexts.includes('floating note'), 'Workspace floating comment must survive');
      assert(allTexts.includes('Entry point note'), 'Hat block comment must be stored');
      assert(allTexts.includes('=== Phase 1 ===\nStep forward\ninline note'), 'H2: multi-line + inline + inner === comment must attach to move(10)');
      assert(allTexts.includes('Loop comment'), 'for-loop comment must attach to control_repeat');
      assert(allTexts.includes('Check branch') && allTexts.includes('Second branch'), 'if and elif comments must attach');
      for (const [cid, cm] of Object.entries(c.sprite.comments)) {
        if (cm.blockId !== null) {
          assert(c.sprite.blocks[cm.blockId] && c.sprite.blocks[cm.blockId].comment === cid, `Block ${cm.blockId} must back-reference comment ${cid}`);
        }
      }

      const cmDec1 = decompileTarget(c.sprite, c.stage);
      assert(cmDec1.includes('# Entry point note\n@when_flag_clicked'), `Hat comment must decompile above @when_flag_clicked:\n${cmDec1}`);
      assert(cmDec1.includes('# === Phase 1 ===\n    # Step forward\n    # inline note\n    move(10)'), 'Multi-line comment must decompile above move(10)');
      assert(cmDec1.includes('# Loop comment\n    for i in range(3):'), 'Loop comment must decompile above for i in range(3):');
      assert(cmDec1.includes('# Second branch\n    elif (i == 2):'), 'elif comment must decompile above elif');

      // Second round-trip must be 100% identical
      compileToScratch(cmDec1, c.sprite, c.stage, c.json);
      const cmDec2 = decompileTarget(c.sprite, c.stage);
      assert.strictEqual(cmDec2, cmDec1, 'Block comments must be 100% idempotent on second round-trip');

      // Removing comments in Python removes them from target.comments while keeping workspace comments
      compileToScratch('@when_flag_clicked\ndef main():\n    move(10)\n', c.sprite, c.stage, c.json);
      assert.deepStrictEqual(Object.values(c.sprite.comments).map((cm) => cm.text), ['floating note'], 'Removed # comments must be dropped while workspace comment survives');

      // H1: Prototype-safe var/list/proc names (toString, constructor) in compiler.js
      const proto = mk();
      compileToScratch('def constructor(x):\n    toString = x\n    list_add("valueOf", toString)\n\n@when_flag_clicked\ndef main():\n    constructor(42)\n', proto.sprite, proto.stage, proto.json);
      assert(Object.values(proto.stage.variables).some((v) => v[0] === 'toString'), 'H1: variable named toString must compile cleanly');
      assert(Object.values(proto.stage.lists).some((l) => l[0] === 'valueOf'), 'H1: list named valueOf must compile cleanly');
    }
  }

  console.log('--- 19. Testing v1.7.0 Wave B: Rotated Bounds, Alpha-Mask Hit-Test, Pixel Warp & Live Mic Loudness ---');
  {
    // 19.1 Rotated & pivot-offset bounding box (computeActorBounds, touching("edge"), if_on_edge_bounce)
    const wideMetrics = { drawW: 80, drawH: 20, drawRx: 40, drawRy: 10 };
    const bHoriz = StagePreview.computeActorBounds(0, 0, 90, 100, 'all around', wideMetrics);
    assert(Math.abs(bHoriz.width - 80) < 1e-6 && Math.abs(bHoriz.height - 20) < 1e-6, 'Horizontal 80x20 sprite bounds');
    const bVert = StagePreview.computeActorBounds(0, 0, 0, 100, 'all around', wideMetrics);
    assert(Math.abs(bVert.width - 20) < 1e-6 && Math.abs(bVert.height - 80) < 1e-6, '90-deg rotated sprite must swap width/height to 20x80');
    const bNoRot = StagePreview.computeActorBounds(0, 0, 0, 100, "don't rotate", wideMetrics);
    assert(Math.abs(bNoRot.width - 80) < 1e-6 && Math.abs(bNoRot.height - 20) < 1e-6, "don't rotate ignores direction");

    const pivotMetrics = { drawW: 40, drawH: 20, drawRx: 0, drawRy: 10 };
    const bFlipR = StagePreview.computeActorBounds(100, 0, 90, 100, 'left-right', pivotMetrics);
    assert(Math.abs(bFlipR.left - 100) < 1e-6 && Math.abs(bFlipR.right - 140) < 1e-6, 'left-right facing right extends to +40');
    const bFlipL = StagePreview.computeActorBounds(100, 0, -90, 100, 'left-right', pivotMetrics);
    assert(Math.abs(bFlipL.left - 60) < 1e-6 && Math.abs(bFlipL.right - 100) < 1e-6, 'left-right facing left flips pivot to -40');

    const bZero = StagePreview.computeActorBounds(10, 20, 45, 100, 'all around', { drawW: 0, drawH: 0, drawRx: 0, drawRy: 0 });
    assert.strictEqual(bZero.width, 0);
    assert.strictEqual(bZero.height, 0);

    // Runtime touching("edge") & if_on_edge_bounce with pivot-offset costume
    const simB = new StagePreview({ width: 480, height: 360, getContext: () => mockCtx });
    simB.imageCache.set('pivot.png', { complete: true, naturalWidth: 40, naturalHeight: 20 });
    simB.sprite.costumes = [{ name: 'p', md5ext: 'pivot.png', bitmapResolution: 1, rotationCenterX: 0, rotationCenterY: 10 }];
    simB.sprite.currentCostume = 0;
    simB.sprite.x = 210;
    simB.sprite.y = 0;
    simB.sprite.direction = 90;
    assert.strictEqual(simB.evalExpr({ type: 'Call', name: 'touching', args: [{ type: 'String', value: 'edge' }] }, simB.sprite, {}), true, 'Pivot-offset sprite at x=210 (right=250) must touch right edge');
    simB._execSyncPrimitive({ name: 'if_on_edge_bounce', args: [] }, simB.runId, simB.sprite, {}, simB._createScriptCtx(simB.sprite, simB.runId), () => 0);
    assert(Math.abs(simB.sprite.direction - (-90)) < 1e-6, `Expected bounce direction -90, got ${simB.sprite.direction}`);
    assert.strictEqual(simB.sprite.x, 210, 'After 180-deg flip, pivot-offset sprite [170..210] is already inside stage');

    // 19.2 Pixel-accurate alpha-mask hit-test: donut with transparent center hole
    const donutAlpha = new Uint8Array(40 * 40);
    for (let y = 0; y < 40; y++) {
      for (let x = 0; x < 40; x++) {
        const inHole = x >= 10 && x < 30 && y >= 10 && y < 30;
        donutAlpha[y * 40 + x] = inHole ? 0 : 255;
      }
    }
    const dotAlpha = new Uint8Array(6 * 6).fill(255);
    const simHit = new StagePreview({ width: 480, height: 360, getContext: () => mockCtx });
    simHit.imageCache.set('donut.png', { complete: true, naturalWidth: 40, naturalHeight: 40, _alphaMask: { width: 40, height: 40, scaleX: 1, scaleY: 1, alpha: donutAlpha } });
    simHit.imageCache.set('dot.png', { complete: true, naturalWidth: 12, naturalHeight: 12, _alphaMask: { width: 6, height: 6, scaleX: 1, scaleY: 1, alpha: dotAlpha } });
    const donut = simHit.sprite;
    donut.name = 'Donut';
    donut.costumes = [{ name: 'd', md5ext: 'donut.png', bitmapResolution: 1, rotationCenterX: 20, rotationCenterY: 20 }];
    donut.currentCostume = 0;
    donut.x = 0;
    donut.y = 0;
    const dot = simHit._createDefaultSpriteActor('Dot');
    dot.costumes = [{ name: 'pt', md5ext: 'dot.png', bitmapResolution: 2, rotationCenterX: 6, rotationCenterY: 6 }];
    dot.currentCostume = 0;
    dot.x = 0;
    dot.y = 0;
    simHit.actors.push(dot);

    // Mouse in transparent hole vs on opaque ring
    simHit.mouseX = 0;
    simHit.mouseY = 0;
    assert.strictEqual(simHit.evalExpr({ type: 'Call', name: 'touching', args: [{ type: 'String', value: 'mouse' }] }, donut, {}), false, 'Mouse inside transparent center hole must NOT touch Donut');
    simHit.mouseX = 15;
    simHit.mouseY = 0;
    assert.strictEqual(simHit.evalExpr({ type: 'Call', name: 'touching', args: [{ type: 'String', value: 'mouse' }] }, donut, {}), true, 'Mouse on opaque outer ring MUST touch Donut');

    // Sprite-to-sprite: Dot inside Donut hole vs on Donut ring
    assert.strictEqual(simHit.evalExpr({ type: 'Call', name: 'touching', args: [{ type: 'String', value: 'Dot' }] }, donut, {}), false, 'Dot inside Donut transparent hole must NOT trigger touching("Dot")');
    dot.x = 15;
    assert.strictEqual(simHit.evalExpr({ type: 'Call', name: 'touching', args: [{ type: 'String', value: 'Dot' }] }, donut, {}), true, 'Dot on Donut opaque ring MUST trigger touching("Dot")');

    // _handleCanvasClick falls through transparent hole to Stage, hits on opaque ring
    const stageAct = simHit._createActorFromTarget({ name: 'Stage', isStage: true, costumes: [] });
    simHit.actors.unshift(stageAct);
    simHit._prepareActorAst(donut, parse(tokenize('@when_this_sprite_clicked\ndef on_c():\n    donut_clicks += 1\n')));
    simHit._prepareActorAst(stageAct, parse(tokenize('@when_stage_clicked\ndef on_s():\n    stage_clicks += 1\n')));
    simHit.isRunning = true;
    dot.visible = false;
    simHit.mouseX = 0;
    simHit.mouseY = 0;
    simHit._handleCanvasClick();
    assert.strictEqual(simHit.vars.stage_clicks, 1, 'Click in transparent hole must fall through to Stage');
    assert.strictEqual(simHit.vars.donut_clicks, undefined, 'Click in transparent hole must NOT fire Donut click');
    simHit.mouseX = 15;
    simHit._handleCanvasClick();
    assert.strictEqual(simHit.vars.donut_clicks, 1, 'Click on opaque ring must fire Donut click');

    // Stale _alphaMaskCache pruning on syncProjectAssets
    simHit._alphaMaskCache.set('stale_mask.png', { width: 1, height: 1, alpha: new Uint8Array([255]) });
    const pPrune = createDefaultProject();
    simHit.syncProjectAssets(pPrune.projectJson, pPrune.assetsMap);
    assert(!simHit._alphaMaskCache.has('stale_mask.png'), 'Stale _alphaMaskCache entry must be pruned');

    // 19.3 Canvas 2D pixel-warping (applyPixelWarp for fisheye & whirl)
    const W = 20;
    const H = 20;
    const srcPx = new Uint8ClampedArray(W * H * 4);
    // Mark a red pixel at (14, 10) inside radius 0.5, and a blue pixel at corner (0, 0) outside radius 0.5
    const markIdx = (10 * W + 14) * 4;
    srcPx[markIdx] = 255; srcPx[markIdx + 3] = 255;
    srcPx[2] = 255; srcPx[3] = 255;
    const dstId = new Uint8ClampedArray(W * H * 4);
    StagePreview.applyPixelWarp(srcPx, dstId, W, H, 0, 0);
    assert.deepStrictEqual(dstId, srcPx, 'Zero fisheye & whirl must copy pixels verbatim');

    const dstWhirl = new Uint8ClampedArray(W * H * 4);
    StagePreview.applyPixelWarp(srcPx, dstWhirl, W, H, 0, 180);
    assert.strictEqual(dstWhirl[2], 255, 'Whirl must leave corner outside radius 0.5 untouched');
    assert.strictEqual(dstWhirl[markIdx], 0, 'Whirl must displace inner marker pixel away from (14, 10)');

    const dstFish = new Uint8ClampedArray(W * H * 4);
    StagePreview.applyPixelWarp(srcPx, dstFish, W, H, 150, 0);
    assert.strictEqual(dstFish[markIdx], 0, 'Fisheye=150 must displace inner marker pixel');
    const dstExtreme = new Uint8ClampedArray(W * H * 4);
    StagePreview.applyPixelWarp(srcPx, dstExtreme, W, H, -250, 0);
    assert.strictEqual(dstExtreme.length, W * H * 4, 'Fisheye < -100 must clamp safely without NaN/throw');

    // 19.4 Lazy Web Audio AnalyserNode microphone (computeRmsLoudness, loudness(), cleanup)
    assert.strictEqual(StagePreview.computeRmsLoudness(new Float32Array(64)), 0, 'Silence must yield loudness 0');
    const midWave = new Float32Array(64).fill(0.25);
    const midLoud = StagePreview.computeRmsLoudness(midWave);
    assert(midLoud > 50 && midLoud < 80, `Expected mid-range loudness ~64, got ${midLoud}`);
    assert.strictEqual(StagePreview.computeRmsLoudness(new Float32Array(64).fill(1.0)), 100, 'Full-scale wave must clamp to 100');
    assert.strictEqual(StagePreview.computeRmsLoudness(new Uint8Array(64).fill(128)), 0, 'Uint8 silence (128) must yield 0');

    const prevNav = global.navigator;
    const prevWinMic = global.window;
    try {
      // Unavailable navigator -> -1
      Object.defineProperty(global, 'navigator', { value: {}, configurable: true, writable: true });
      const simNoMic = new StagePreview({ width: 480, height: 360, getContext: () => mockCtx });
      assert.strictEqual(simNoMic._getMicLoudness(), -1, 'Unavailable mic must return -1');
      assert.strictEqual(simNoMic._micState, 'unavailable');

      // Active mocked mic + track cleanup on reset()
      let stoppedTracks = 0;
      const mockStream = { getTracks: () => [{ stop() { stoppedTracks++; } }] };
      Object.defineProperty(global, 'navigator', {
        value: { mediaDevices: { getUserMedia: () => Promise.resolve(mockStream) } },
        configurable: true,
        writable: true
      });
      global.window = {
        addEventListener() {},
        AudioContext: function () {
          this.createAnalyser = () => ({
            fftSize: 64,
            getFloatTimeDomainData(buf) { buf.fill(0.25); },
            disconnect() {}
          });
          this.createMediaStreamSource = () => ({ connect() {}, disconnect() {} });
        }
      };
      const simMic = new StagePreview({ width: 480, height: 360, getContext: () => mockCtx });
      assert.strictEqual(simMic._getMicLoudness(), -1, 'First call triggers lazy request and returns -1 while pending');
      await new Promise((r) => setTimeout(r, 10));
      assert.strictEqual(simMic._micState, 'active', 'Mic must transition to active after getUserMedia resolves');
      const liveVal = simMic._getMicLoudness();
      assert(liveVal > 50 && liveVal < 80, `Live mocked mic loudness must be ~64, got ${liveVal}`);
      simMic.reset();
      assert.strictEqual(stoppedTracks, 1, 'reset() must stop active microphone tracks');
      assert.strictEqual(simMic._micState, 'idle', 'reset() must reset mic state to idle');

      // Denied mic -> stays denied, returns -1 without re-prompting
      let getUserMediaCalls = 0;
      Object.defineProperty(global, 'navigator', {
        value: {
          mediaDevices: {
            getUserMedia: () => { getUserMediaCalls++; return Promise.reject(new Error('Permission denied')); }
          }
        },
        configurable: true,
        writable: true
      });
      const simDeny = new StagePreview({ width: 480, height: 360, getContext: () => mockCtx });
      assert.strictEqual(simDeny._getMicLoudness(), -1);
      await new Promise((r) => setTimeout(r, 10));
      assert.strictEqual(simDeny._micState, 'denied');
      assert.strictEqual(simDeny._getMicLoudness(), -1);
      assert.strictEqual(getUserMediaCalls, 1, 'Denied mic must not re-prompt on subsequent loudness() reads');
    } finally {
      Object.defineProperty(global, 'navigator', { value: prevNav, configurable: true, writable: true });
      global.window = prevWinMic;
    }
  }

  console.log('--- 20. Testing v1.8.0 Wave D: Video Sensing & Makey Makey (4-layer parity) ---');
  {
    const mk = () => {
      const proj = createDefaultProject();
      return { json: proj.projectJson, stage: proj.projectJson.targets[0], sprite: proj.projectJson.targets[1] };
    };
    const byOp = (t, op) => Object.values(t.blocks).filter((b) => b.opcode === op);
    const compileErr = (src, onStage = false) => {
      const c = mk();
      try {
        compileToScratch(src, onStage ? c.stage : c.sprite, c.stage, c.json);
      } catch (e) {
        return e;
      }
      return null;
    };

    // 20.1 Video Sensing compile/decompile round-trip, shadow menus, whitelists & extension bookkeeping
    {
      const c = mk();
      const src = `@when_video_motion_greater_than(15)
def on_motion():
    video_toggle("on-flipped")
    set_video_transparency(35)
    m = video_on("motion", "this sprite")
    d = video_on("direction", "Stage")
    video_toggle("off")
`;
      compileToScratch(src, c.sprite, c.stage, c.json);
      assert(c.json.extensions.includes('videoSensing'), 'videoSensing extension must be registered');
      const hat = byOp(c.sprite, 'videoSensing_whenMotionGreaterThan')[0];
      assert(hat && hat.inputs.REFERENCE[1][1] === '15', 'whenMotionGreaterThan REFERENCE must be 15');
      const toggles = byOp(c.sprite, 'videoSensing_videoToggle');
      assert.strictEqual(toggles.length, 2);
      assert.strictEqual(c.sprite.blocks[toggles[0].inputs.VIDEO_STATE[1]].opcode, 'videoSensing_menu_VIDEO_STATE');
      assert.strictEqual(c.sprite.blocks[toggles[0].inputs.VIDEO_STATE[1]].fields.VIDEO_STATE[0], 'on-flipped');
      assert.strictEqual(c.sprite.blocks[toggles[1].inputs.VIDEO_STATE[1]].fields.VIDEO_STATE[0], 'off');
      const transp = byOp(c.sprite, 'videoSensing_setVideoTransparency')[0];
      assert(transp && transp.inputs.TRANSPARENCY[1][1] === '35', 'setVideoTransparency TRANSPARENCY must be 35');
      const vons = byOp(c.sprite, 'videoSensing_videoOn');
      assert.strictEqual(vons.length, 2);
      assert.strictEqual(c.sprite.blocks[vons[0].inputs.ATTRIBUTE[1]].fields.ATTRIBUTE[0], 'motion');
      assert.strictEqual(c.sprite.blocks[vons[0].inputs.SUBJECT[1]].fields.SUBJECT[0], 'this sprite');
      assert.strictEqual(c.sprite.blocks[vons[1].inputs.ATTRIBUTE[1]].fields.ATTRIBUTE[0], 'direction');
      assert.strictEqual(c.sprite.blocks[vons[1].inputs.SUBJECT[1]].fields.SUBJECT[0], 'Stage');

      const dec1 = decompileTarget(c.sprite, c.stage);
      for (const expected of [
        '@when_video_motion_greater_than(15)',
        'video_toggle("on-flipped")',
        'set_video_transparency(35)',
        'video_on("motion", "this sprite")',
        'video_on("direction", "Stage")',
        'video_toggle("off")'
      ]) {
        assert(dec1.includes(expected), `Decompiled Video Sensing missing: ${expected}\n${dec1}`);
      }
      const c2 = mk();
      compileToScratch(dec1, c2.sprite, c2.stage, c2.json);
      assert.strictEqual(decompileTarget(c2.sprite, c2.stage), dec1, 'Video Sensing round-trip must be 100% idempotent');

      // Whitelist validation
      assert(compileErr('@when_flag_clicked\ndef m():\n    video_toggle("mirror")\n') instanceof CompileError);
      assert(compileErr('@when_flag_clicked\ndef m():\n    x = video_on("speed", "Stage")\n') instanceof CompileError);
      assert(compileErr('@when_flag_clicked\ndef m():\n    x = video_on("motion", "Sprite2")\n') instanceof CompileError);

      // Extension cleanup when removed
      compileToScratch('@when_flag_clicked\ndef m():\n    move(1)\n', c.sprite, c.stage, c.json);
      assert(!c.json.extensions.includes('videoSensing'), 'videoSensing extension must be dropped when unused');
    }

    // 20.2 Makey Makey compile/decompile round-trip, shadow menus, whitelists & 5-locale formatBlockUk
    {
      const c = mk();
      const src = `@when_makey_key_pressed("SPACE")
def on_space():
    move(10)

@when_makey_key_pressed("w")
def on_w():
    turn_right(15)

@when_makey_sequence_pressed("LEFT UP RIGHT")
def on_combo():
    say("Combo!", 1)

@when_makey_sequence_pressed("UP UP DOWN DOWN LEFT RIGHT LEFT RIGHT")
def on_konami():
    say("Konami!", 1)
`;
      compileToScratch(src, c.sprite, c.stage, c.json);
      assert(c.json.extensions.includes('makeymakey'), 'makeymakey extension must be registered');
      const kHats = byOp(c.sprite, 'makeymakey_whenMakeyKeyPressed');
      assert.strictEqual(kHats.length, 2);
      assert.strictEqual(c.sprite.blocks[kHats[0].inputs.KEY[1]].opcode, 'makeymakey_menu_KEY');
      assert.strictEqual(c.sprite.blocks[kHats[0].inputs.KEY[1]].fields.KEY[0], 'SPACE');
      assert.strictEqual(c.sprite.blocks[kHats[1].inputs.KEY[1]].fields.KEY[0], 'w');
      const sHats = byOp(c.sprite, 'makeymakey_whenCodePressed');
      assert.strictEqual(sHats.length, 2);
      assert.strictEqual(c.sprite.blocks[sHats[0].inputs.SEQUENCE[1]].opcode, 'makeymakey_menu_SEQUENCE');
      assert.strictEqual(c.sprite.blocks[sHats[0].inputs.SEQUENCE[1]].fields.SEQUENCE[0], 'LEFT UP RIGHT');
      assert.strictEqual(c.sprite.blocks[sHats[1].inputs.SEQUENCE[1]].fields.SEQUENCE[0], 'UP UP DOWN DOWN LEFT RIGHT LEFT RIGHT');

      const dec1 = decompileTarget(c.sprite, c.stage);
      assert(dec1.includes('@when_makey_key_pressed("SPACE")'));
      assert(dec1.includes('@when_makey_key_pressed("w")'));
      assert(dec1.includes('@when_makey_sequence_pressed("LEFT UP RIGHT")'));
      assert(dec1.includes('@when_makey_sequence_pressed("UP UP DOWN DOWN LEFT RIGHT LEFT RIGHT")'));
      const c2 = mk();
      compileToScratch(dec1, c2.sprite, c2.stage, c2.json);
      assert.strictEqual(decompileTarget(c2.sprite, c2.stage), dec1, 'Makey Makey round-trip must be 100% idempotent');

      // Whitelist validation
      assert(compileErr('@when_makey_key_pressed("z")\ndef m():\n    move(1)\n') instanceof CompileError);
      assert(compileErr('@when_makey_sequence_pressed("A B C")\ndef m():\n    move(1)\n') instanceof CompileError);

      // 5-locale formatBlockUk check for both extensions
      global.PyScratchI18n = I18n;
      try {
        const cv = mk();
        compileToScratch('@when_video_motion_greater_than(10)\ndef v():\n    video_toggle("on")\n    set_video_transparency(50)\n    say(video_on("motion", "Stage"))\n\n@when_makey_key_pressed("SPACE")\ndef mk1():\n    pass\n\n@when_makey_sequence_pressed("LEFT UP RIGHT")\ndef mk2():\n    pass\n', cv.sprite, cv.stage, cv.json);
        for (const lang of ['uk', 'en', 'pl', 'ru', 'ko']) {
          I18n.setLang(lang, false);
          for (const [id, b] of Object.entries(cv.sprite.blocks)) {
            if (b.shadow) continue;
            const fb = formatBlockUk(id, cv.sprite.blocks);
            assert(fb.label && fb.label !== b.opcode, `Missing ${lang} formatBlock label for ${b.opcode}`);
          }
        }
      } finally {
        I18n.setLang('uk', false);
        delete global.PyScratchI18n;
      }

      // Extension cleanup
      compileToScratch('@when_flag_clicked\ndef m():\n    move(1)\n', c.sprite, c.stage, c.json);
      assert(!c.json.extensions.includes('makeymakey'), 'makeymakey extension must be dropped when unused');
    }

    // 20.3 Optical motion detection (computeVideoMotion) & Makey Makey helpers
    {
      const W = 48;
      const H = 36;
      const makeBarFrame = (cx) => {
        const buf = new Uint8ClampedArray(W * H * 4);
        for (let y = 0; y < H; y++) {
          for (let x = 0; x < W; x++) {
            const dist = Math.abs(x - cx);
            const val = dist <= 6 ? Math.max(0, Math.round(255 * (1 - dist / 7))) : 0;
            const i = (y * W + x) * 4;
            buf[i] = val; buf[i + 1] = val; buf[i + 2] = val; buf[i + 3] = 255;
          }
        }
        return buf;
      };
      const f1 = makeBarFrame(20);
      const f2Right = makeBarFrame(22);
      const f2Left = makeBarFrame(18);
      const still = StagePreview.computeVideoMotion(f1, f1, W, H);
      assert.strictEqual(still.motion, 0, 'Identical frames must produce motion=0');
      const right = StagePreview.computeVideoMotion(f1, f2Right, W, H);
      assert(right.motion > 0, `Rightward bar shift must produce motion > 0, got ${right.motion}`);
      assert(right.direction > 45 && right.direction < 135, `Rightward shift must point ~+90 deg, got ${right.direction}`);
      const left = StagePreview.computeVideoMotion(f1, f2Left, W, H);
      assert(left.motion > 0, `Leftward bar shift must produce motion > 0, got ${left.motion}`);
      assert(left.direction < -45 && left.direction > -135, `Leftward shift must point ~-90 deg, got ${left.direction}`);

      assert.strictEqual(StagePreview.normalizeMakeyRuntimeKey('space'), 'SPACE');
      assert.strictEqual(StagePreview.normalizeMakeyRuntimeKey('up arrow'), 'UP');
      assert.strictEqual(StagePreview.normalizeMakeyRuntimeKey('W'), 'w');
      assert.strictEqual(StagePreview.normalizeMakeyRuntimeKey('z'), null);
      assert.strictEqual(StagePreview.matchMakeySequence(['UP', 'LEFT', 'UP', 'RIGHT'], 'LEFT UP RIGHT'), true);
      assert.strictEqual(StagePreview.matchMakeySequence(['LEFT', 'UP'], 'LEFT UP RIGHT'), false);
    }

    // 20.4 Headless StagePreview: lazy webcam lifecycle, track cleanup, late-resolve guard & Makey runtime
    {
      const prevNav = global.navigator;
      try {
        let videoCalls = 0;
        let stoppedTracks = 0;
        let pendingResolve = null;
        const makeStream = () => ({ getTracks: () => [{ stop() { stoppedTracks++; } }] });
        Object.defineProperty(global, 'navigator', {
          value: {
            mediaDevices: {
              getUserMedia: () => {
                videoCalls++;
                return new Promise((res) => { pendingResolve = res; });
              }
            }
          },
          configurable: true,
          writable: true
        });

        const simV = new StagePreview({ width: 480, height: 360, getContext: () => mockCtx });
        // Zero overhead: running non-video script never calls getUserMedia
        await simV.runAst(parse(tokenize('@when_flag_clicked\ndef m():\n    move(5)\n')));
        assert.strictEqual(videoCalls, 0, 'Non-video project must not call getUserMedia');

        // Late-resolve guard: reset() while getUserMedia is pending must stop stream on resolve
        simV._setVideoState('on');
        assert.strictEqual(videoCalls, 1);
        const staleResolve = pendingResolve;
        simV.reset();
        staleResolve(makeStream());
        await new Promise((r) => setTimeout(r, 10));
        assert.strictEqual(stoppedTracks, 1, 'Late-resolving webcam stream after reset() must immediately stop tracks');
        assert.strictEqual(simV._videoStreamState, 'idle');

        // Active webcam + transparency + video_toggle("off") cleanup + stop("all") cleanup
        Object.defineProperty(global, 'navigator', {
          value: { mediaDevices: { getUserMedia: () => Promise.resolve(makeStream()) } },
          configurable: true,
          writable: true
        });
        await simV.runAst(parse(tokenize('@when_flag_clicked\ndef m():\n    video_toggle("on")\n    set_video_transparency(25)\n')));
        await new Promise((r) => setTimeout(r, 10));
        assert.strictEqual(simV._videoStreamState, 'active');
        assert.strictEqual(simV._videoTransparency, 25);
        simV._setVideoState('off');
        assert.strictEqual(stoppedTracks, 2, 'video_toggle("off") must stop webcam tracks');
        assert.strictEqual(simV._videoStreamState, 'idle');

        // Makey Makey runtime key & sequence handlers
        const simMk = new StagePreview({ width: 480, height: 360, getContext: () => mockCtx });
        await simMk.runAst(parse(tokenize(`@when_makey_key_pressed("SPACE")
def on_sp():
    sp_hits += 1

@when_makey_sequence_pressed("LEFT UP RIGHT")
def on_seq():
    seq_hits += 1
`)));
        simMk.triggerKey('space');
        simMk.triggerKey('left arrow');
        simMk.triggerKey('up arrow');
        simMk.triggerKey('right arrow');
        await new Promise((r) => setTimeout(r, 20));
        assert.strictEqual(simMk.vars.sp_hits, 1, 'Makey key handler must trigger on space');
        assert.strictEqual(simMk.vars.seq_hits, 1, 'Makey sequence handler must trigger on LEFT UP RIGHT');
        simMk.reset();
      } finally {
        Object.defineProperty(global, 'navigator', { value: prevNav, configurable: true, writable: true });
      }
    }

    // 20.5 5-locale HTML categories & palette tooltips for Wave D
    for (const rel of ['index.html', 'en/index.html', 'pl/index.html', 'ru/index.html', 'ko/index.html']) {
      const html = fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');
      assert(html.includes('data-category="videoSensing"'), `${rel} must include videoSensing category`);
      assert(html.includes('data-category="makeymakey"'), `${rel} must include makeymakey category`);
    }
    for (const chip of [
      '@when_video_motion_greater_than(10)',
      'video_on("motion", "this sprite")',
      'video_toggle("on")',
      'set_video_transparency(50)',
      '@when_makey_key_pressed("SPACE")',
      '@when_makey_sequence_pressed("LEFT UP RIGHT")'
    ]) {
      for (const lang of ['uk', 'en', 'pl', 'ru', 'ko']) {
        const tip = I18n.getPaletteTip(chip, lang);
        assert(tip && tip.length > 5, `Missing ${lang} tooltip for ${chip}`);
      }
    }
  }

    // 20.6 v1.8.0 Audit Regression Checks (H1: negative threshold when video off, H2: non-Makey key breaks sequence & dynamic expr, H3: off-stage region)
    {
      // H1: negative threshold must NOT fire when camera is off (curMotion === -1)
      const simH1 = new StagePreview({ width: 480, height: 360, getContext: () => mockCtx });
      await simH1.runAst(parse(tokenize('@when_video_motion_greater_than(-5)\ndef on_neg():\n    neg_hits += 1\n')));
      await new Promise((r) => setTimeout(r, 80));
      assert.strictEqual(simH1.vars.neg_hits, undefined, 'H1: negative threshold must not fire when camera is off (-1)');
      simH1.reset();

      // H2: non-Makey key interrupts sequence, dynamic key expression works, and re-entry guard blocks overlap
      const simH2 = new StagePreview({ width: 480, height: 360, getContext: () => mockCtx });
      await simH2.runAst(parse(tokenize(`@when_flag_clicked
def setup():
    target_k = "SPACE"

@when_makey_key_pressed(target_k)
def on_dyn():
    dyn_hits += 1

@when_makey_sequence_pressed("LEFT UP RIGHT")
def on_seq():
    seq_hits += 1
    wait(0.08)
`)));
      simH2.triggerKey('space');
      // Broken sequence: LEFT -> x -> UP -> RIGHT must NOT trigger
      simH2.triggerKey('left arrow');
      simH2.triggerKey('x');
      simH2.triggerKey('up arrow');
      simH2.triggerKey('right arrow');
      await new Promise((r) => setTimeout(r, 20));
      assert.strictEqual(simH2.vars.dyn_hits, 1, 'H2: dynamic expression in @when_makey_key_pressed must evaluate via evalExpr');
      assert.strictEqual(simH2.vars.seq_hits, undefined, 'H2: non-Makey key x must break LEFT UP RIGHT sequence');
      // Valid sequence twice rapidly while first is still awaiting wait(0.08) -> active guard keeps count at 1
      simH2.triggerKey('left arrow');
      simH2.triggerKey('up arrow');
      simH2.triggerKey('right arrow');
      simH2.triggerKey('left arrow');
      simH2.triggerKey('up arrow');
      simH2.triggerKey('right arrow');
      await new Promise((r) => setTimeout(r, 120));
      assert.strictEqual(simH2.vars.seq_hits, 1, 'H2: active Makey sequence guard must prevent overlapping re-entry');
      simH2.reset();

      // H3: off-stage region must return { motion: 0, direction: 0 }
      const fA = new Uint8ClampedArray(48 * 36 * 4);
      const fB = new Uint8ClampedArray(48 * 36 * 4).fill(255);
      const offRes = StagePreview.computeVideoMotion(fA, fB, 48, 36, { x0: 100, y0: 0, x1: 120, y1: 10 });
      assert.deepStrictEqual(offRes, { motion: 0, direction: 0 }, 'H3: out-of-bounds sprite region must return zero motion');
    }

  console.log('--- 21. Testing v1.9.0 Wave E: Robotics & Hardware Extensions (WeDo 2.0, micro:bit, EV3, BOOST, Go Direct) ---');
  {
    const mk = () => {
      const proj = createDefaultProject();
      return { json: proj.projectJson, stage: proj.projectJson.targets[0], sprite: proj.projectJson.targets[1] };
    };
    const byOp = (t, op) => Object.values(t.blocks).filter((b) => b.opcode === op);
    const compileErr = (src, onStage = false) => {
      const c = mk();
      try {
        compileToScratch(src, onStage ? c.stage : c.sprite, c.stage, c.json);
      } catch (e) {
        return e;
      }
      return null;
    };
    const roundTrip = (src) => {
      const c = mk();
      compileToScratch(src, c.sprite, c.stage, c.json);
      const dec1 = decompileTarget(c.sprite, c.stage);
      const c2 = mk();
      compileToScratch(dec1, c2.sprite, c2.stage, c2.json);
      const dec2 = decompileTarget(c2.sprite, c2.stage);
      assert.strictEqual(dec2, dec1, 'Wave E second round-trip must be 100% idempotent');
      return { c, dec1 };
    };

    // 21.1 LEGO WeDo 2.0 (11 blocks)
    {
      const src = `@when_wedo_distance("<", 50)
def on_dist():
    wedo_motor_on_for("motor", 1)
    wedo_motor_on("motor A")
    wedo_motor_off("all motors")
    wedo_set_motor_power("motor B", 80)
    wedo_set_motor_direction("motor", "reverse")
    wedo_set_light_color(45)
    d = wedo_distance()
    t = wedo_tilted("up")
    a = wedo_tilt_angle("left")

@when_wedo_tilted("any")
def on_tilt():
    pass
`;
      const { c, dec1 } = roundTrip(src);
      assert(c.json.extensions.includes('wedo2'), 'wedo2 extension must be registered');
      assert.strictEqual(byOp(c.sprite, 'wedo2_motorOnFor').length, 1);
      assert.strictEqual(byOp(c.sprite, 'wedo2_whenDistance').length, 1);
      assert.strictEqual(byOp(c.sprite, 'wedo2_getTiltAngle').length, 1);
      for (const expected of ['wedo_motor_on_for("motor", 1)', 'wedo_set_motor_direction("motor", "reverse")', '@when_wedo_distance("<", 50)', 'wedo_tilt_angle("left")']) {
        assert(dec1.includes(expected), `WeDo 2.0 decompile missing ${expected}`);
      }
      assert(compileErr('@when_flag_clicked\ndef m():\n    wedo_motor_on("motor Z")\n') instanceof CompileError);
      assert(compileErr('@when_flag_clicked\ndef m():\n    x = wedo_tilt_angle("diagonal")\n') instanceof CompileError);
      compileToScratch('@when_flag_clicked\ndef m():\n    move(1)\n', c.sprite, c.stage, c.json);
      assert(!c.json.extensions.includes('wedo2'), 'wedo2 extension must drop when unused');
    }

    // 21.2 micro:bit (10 blocks)
    {
      const src = `@when_microbit_button_pressed("A")
def on_btn():
    microbit_display("0101011111111110111000100")
    microbit_display_text("hi!")
    microbit_clear_display()
    b = microbit_button_pressed("any")
    t = microbit_tilted("front")
    a = microbit_tilt_angle("back")

@when_microbit_gesture("shaken")
def on_gest():
    pass

@when_microbit_tilted("any")
def on_tilt():
    pass

@when_microbit_pin_connected("0")
def on_pin():
    pass
`;
      const { c, dec1 } = roundTrip(src);
      assert(c.json.extensions.includes('microbit'), 'microbit extension must be registered');
      const disp = byOp(c.sprite, 'microbit_displaySymbol')[0];
      assert(disp && c.sprite.blocks[disp.inputs.MATRIX[1]].opcode === 'matrix', 'microbit_display must create matrix shadow');
      assert.strictEqual(c.sprite.blocks[disp.inputs.MATRIX[1]].fields.MATRIX[0], '0101011111111110111000100');
      assert(dec1.includes('microbit_display("0101011111111110111000100")'));
      assert(dec1.includes('@when_microbit_pin_connected("0")'));
      assert(compileErr('@when_flag_clicked\ndef m():\n    x = microbit_button_pressed("C")\n') instanceof CompileError);
      assert(compileErr('@when_flag_clicked\ndef m():\n    microbit_display("101")\n') instanceof CompileError);
      compileToScratch('@when_flag_clicked\ndef m():\n    move(1)\n', c.sprite, c.stage, c.json);
      assert(!c.json.extensions.includes('microbit'), 'microbit extension must drop when unused');
    }

    // 21.3 LEGO MINDSTORMS EV3 (11 blocks, A..D -> 0..3, 1..4 -> 0..3, brightness DISTANCE input)
    {
      const src = `@when_ev3_button_pressed("1")
def on_btn():
    ev3_motor_clockwise("A", 1)
    ev3_motor_counter_clockwise("D", 2)
    ev3_set_motor_power("B", 75)
    ev3_beep(60, 0.5)
    p = ev3_motor_position("C")
    bp = ev3_button_pressed("4")
    d = ev3_distance()
    br = ev3_brightness()

@when_ev3_distance_less_than(5)
def on_dist():
    pass

@when_ev3_brightness_less_than(40)
def on_bright():
    pass
`;
      const { c, dec1 } = roundTrip(src);
      assert(c.json.extensions.includes('ev3'), 'ev3 extension must be registered');
      const cw = byOp(c.sprite, 'ev3_motorTurnClockwise')[0];
      assert.strictEqual(c.sprite.blocks[cw.inputs.PORT[1]].fields.motorPorts[0], '0', 'EV3 motor A must map to port 0');
      const ccw = byOp(c.sprite, 'ev3_motorTurnCounterClockwise')[0];
      assert.strictEqual(c.sprite.blocks[ccw.inputs.PORT[1]].fields.motorPorts[0], '3', 'EV3 motor D must map to port 3');
      const brightHat = byOp(c.sprite, 'ev3_whenBrightnessLessThan')[0];
      assert.strictEqual(brightHat.inputs.DISTANCE[1][1], '40', 'EV3 whenBrightnessLessThan must store threshold in DISTANCE input');
      assert(dec1.includes('ev3_motor_clockwise("A", 1)') && dec1.includes('ev3_motor_counter_clockwise("D", 2)'));
      assert(dec1.includes('ev3_button_pressed("4")') && dec1.includes('@when_ev3_brightness_less_than(40)'));
      assert(compileErr('@when_flag_clicked\ndef m():\n    x = ev3_motor_position("E")\n') instanceof CompileError);
      assert(compileErr('@when_flag_clicked\ndef m():\n    x = ev3_button_pressed("5")\n') instanceof CompileError);
      compileToScratch('@when_flag_clicked\ndef m():\n    move(1)\n', c.sprite, c.stage, c.json);
      assert(!c.json.extensions.includes('ev3'), 'ev3 extension must drop when unused');
    }

    // 21.4 LEGO BOOST (12 blocks)
    {
      const src = `@when_boost_color("red")
def on_col():
    boost_motor_on_for("A", 1)
    boost_motor_on_for_rotation("B", 2)
    boost_motor_on("AB")
    boost_motor_off("all")
    boost_set_motor_speed("C", 60)
    boost_set_motor_direction("D", "that way")
    boost_set_light_color(30)
    p = boost_motor_position("A")
    sc = boost_seeing_color("blue")
    ta = boost_tilt_angle("down")

@when_boost_tilted("any")
def on_tilt():
    pass
`;
      const { c, dec1 } = roundTrip(src);
      assert(c.json.extensions.includes('boost'), 'boost extension must be registered');
      assert.strictEqual(byOp(c.sprite, 'boost_motorOnForRotation').length, 1);
      assert.strictEqual(byOp(c.sprite, 'boost_seeingColor').length, 1);
      assert(dec1.includes('boost_motor_on_for_rotation("B", 2)') && dec1.includes('@when_boost_color("red")'));
      assert(compileErr('@when_flag_clicked\ndef m():\n    x = boost_seeing_color("orange")\n') instanceof CompileError);
      assert(compileErr('@when_flag_clicked\ndef m():\n    boost_motor_on("Z")\n') instanceof CompileError);
      compileToScratch('@when_flag_clicked\ndef m():\n    move(1)\n', c.sprite, c.stage, c.json);
      assert(!c.json.extensions.includes('boost'), 'boost extension must drop when unused');
    }

    // 21.5 Go Direct Force & Acceleration (9 blocks)
    {
      const src = `@when_gdx_gesture("shaken")
def on_gest():
    f = gdx_force()
    t = gdx_tilted("left")
    a = gdx_tilt_angle("right")
    fl = gdx_falling()
    sp = gdx_spin_speed("y")
    ac = gdx_acceleration("z")

@when_gdx_force("pushed")
def on_force():
    pass

@when_gdx_tilted("any")
def on_tilt():
    pass
`;
      const { c, dec1 } = roundTrip(src);
      assert(c.json.extensions.includes('gdxfor'), 'gdxfor extension must be registered');
      assert.strictEqual(byOp(c.sprite, 'gdxfor_getForce').length, 1);
      assert.strictEqual(byOp(c.sprite, 'gdxfor_isFreeFalling').length, 1);
      assert(dec1.includes('gdx_spin_speed("y")') && dec1.includes('gdx_acceleration("z")'));
      assert(compileErr('@when_flag_clicked\ndef m():\n    x = gdx_spin_speed("w")\n') instanceof CompileError);
      assert(compileErr('@when_gdx_force("twisted")\ndef m():\n    pass\n') instanceof CompileError);
      compileToScratch('@when_flag_clicked\ndef m():\n    move(1)\n', c.sprite, c.stage, c.json);
      assert(!c.json.extensions.includes('gdxfor'), 'gdxfor extension must drop when unused');
    }

    // 21.6 5-locale formatBlockUk check across all 53 Wave E blocks
    global.PyScratchI18n = I18n;
    try {
      const cAll = mk();
      compileToScratch(`@when_wedo_distance("<", 50)
def w1():
    wedo_motor_on_for("motor", 1)
    wedo_motor_on("motor")
    wedo_motor_off("motor")
    wedo_set_motor_power("motor", 100)
    wedo_set_motor_direction("motor", "this way")
    wedo_set_light_color(50)
    x = wedo_distance()
    y = wedo_tilted("any")
    z = wedo_tilt_angle("up")

@when_wedo_tilted("any")
def w2():
    pass

@when_microbit_button_pressed("A")
def m1():
    microbit_display("0101011111111110111000100")
    microbit_display_text("hi")
    microbit_clear_display()
    a = microbit_button_pressed("A")
    b = microbit_tilted("any")
    c = microbit_tilt_angle("front")

@when_microbit_gesture("shaken")
def m2():
    pass

@when_microbit_tilted("any")
def m3():
    pass

@when_microbit_pin_connected("0")
def m4():
    pass

@when_ev3_button_pressed("1")
def e1():
    ev3_motor_clockwise("A", 1)
    ev3_motor_counter_clockwise("A", 1)
    ev3_set_motor_power("A", 100)
    ev3_beep(60, 0.5)
    a = ev3_motor_position("A")
    b = ev3_button_pressed("1")
    c = ev3_distance()
    d = ev3_brightness()

@when_ev3_distance_less_than(5)
def e2():
    pass

@when_ev3_brightness_less_than(50)
def e3():
    pass

@when_boost_color("red")
def b1():
    boost_motor_on_for("A", 1)
    boost_motor_on_for_rotation("A", 1)
    boost_motor_on("A")
    boost_motor_off("A")
    boost_set_motor_speed("A", 100)
    boost_set_motor_direction("A", "this way")
    boost_set_light_color(50)
    a = boost_motor_position("A")
    b = boost_seeing_color("red")
    c = boost_tilt_angle("up")

@when_boost_tilted("any")
def b2():
    pass

@when_gdx_gesture("shaken")
def g1():
    a = gdx_force()
    b = gdx_tilted("any")
    c = gdx_tilt_angle("front")
    d = gdx_falling()
    e = gdx_spin_speed("x")
    f = gdx_acceleration("x")

@when_gdx_force("pushed")
def g2():
    pass

@when_gdx_tilted("any")
def g3():
    pass
`, cAll.sprite, cAll.stage, cAll.json);
      for (const lang of ['uk', 'en', 'pl', 'ru', 'ko']) {
        I18n.setLang(lang, false);
        for (const [id, b] of Object.entries(cAll.sprite.blocks)) {
          if (b.shadow) continue;
          const fb = formatBlockUk(id, cAll.sprite.blocks);
          assert(fb.label && fb.label !== b.opcode, `Missing ${lang} formatBlock label for ${b.opcode}`);
        }
      }
    } finally {
      I18n.setLang('uk', false);
      delete global.PyScratchI18n;
    }

    // 21.7 StagePreview offline defaults, simulated hardwareState, timed commands & mocked Web Bluetooth cleanup
    {
      const prevNav = global.navigator;
      try {
        // Offline fallback (no navigator.bluetooth): sensors return 0/false, commands never throw
        Object.defineProperty(global, 'navigator', { value: {}, configurable: true, writable: true });
        const simOff = new StagePreview({ width: 480, height: 360, getContext: () => mockCtx });
        await simOff.runAst(parse(tokenize(`@when_flag_clicked
def main():
    wd = wedo_distance()
    wt = wedo_tilted("any")
    mb = microbit_button_pressed("A")
    ed = ev3_distance()
    eb = ev3_brightness()
    bc = boost_seeing_color("red")
    gf = gdx_force()
    gfl = gdx_falling()
    wedo_motor_on_for("motor", 0.01)
    ev3_motor_clockwise("A", 0.01)
    ev3_beep(60, 0.01)
    boost_motor_on_for("A", 0.01)
    boost_motor_on_for_rotation("A", 0.05)
    microbit_display_text("ok")
    wedo_set_light_color(25)
    boost_set_light_color(75)
`)));
        assert.strictEqual(simOff.vars.wd, 0);
        assert.strictEqual(simOff.vars.wt, false);
        assert.strictEqual(simOff.vars.mb, false);
        assert.strictEqual(simOff.vars.ed, 0);
        assert.strictEqual(simOff.vars.eb, 0);
        assert.strictEqual(simOff.vars.bc, false);
        assert.strictEqual(simOff.vars.gf, 0);
        assert.strictEqual(simOff.vars.gfl, false);
        assert.strictEqual(simOff.hardwareState.microbit.text, 'ok');
        assert.strictEqual(simOff.hardwareState.wedo2.lightHue, 25);
        assert.strictEqual(simOff.hardwareState.boost.lightHue, 75);
        assert.strictEqual(await simOff.connectHardware('microbit'), null, 'connectHardware without BLE must return null safely');
        simOff.reset();

        // Simulated hardwareState & edge-triggered hardware hats
        const simSim = new StagePreview({ width: 480, height: 360, getContext: () => mockCtx });
        await simSim.runAst(parse(tokenize(`@when_wedo_distance("<", 30)
def h_wedo():
    h_wedo_cnt += 1

@when_microbit_button_pressed("A")
def h_mb():
    h_mb_cnt += 1

@when_ev3_brightness_less_than(20)
def h_ev3():
    h_ev3_cnt += 1

@when_boost_color("red")
def h_boost():
    h_boost_cnt += 1

@when_gdx_force("pushed")
def h_gdx():
    h_gdx_cnt += 1
`)));
        simSim.hardwareState.wedo2.distance = 10;
        simSim.hardwareState.microbit.buttons.A = true;
        simSim.hardwareState.ev3.brightness = 5;
        simSim.hardwareState.boost.color = 'red';
        simSim.hardwareState.gdxfor.force = 4;
        await new Promise((r) => setTimeout(r, 90));
        assert.strictEqual(simSim.vars.h_wedo_cnt, 1, 'WeDo distance hat must fire once on rising edge');
        assert.strictEqual(simSim.vars.h_mb_cnt, 1, 'micro:bit button hat must fire once on rising edge');
        assert.strictEqual(simSim.vars.h_ev3_cnt, 1, 'EV3 brightness hat must fire once on rising edge');
        assert.strictEqual(simSim.vars.h_boost_cnt, 1, 'BOOST color hat must fire once on rising edge');
        assert.strictEqual(simSim.vars.h_gdx_cnt, 1, 'Go Direct force hat must fire once on rising edge');
        simSim.reset();

        // Mocked Web Bluetooth: connectHardware() connects GATT, reset() & stop("all") cleanly disconnect
        let btRequests = 0;
        let gattDisconnects = 0;
        const makeMockDevice = () => {
          const gatt = {
            connected: false,
            connect: async () => { gatt.connected = true; return gatt; },
            disconnect: () => { if (gatt.connected) { gatt.connected = false; gattDisconnects++; } }
          };
          return { name: 'BBC micro:bit', gatt, addEventListener() {} };
        };
        Object.defineProperty(global, 'navigator', {
          value: { bluetooth: { requestDevice: async () => { btRequests++; return makeMockDevice(); } } },
          configurable: true,
          writable: true
        });
        const simBle = new StagePreview({ width: 480, height: 360, getContext: () => mockCtx });
        // Zero overhead: normal script never touches BLE
        await simBle.runAst(parse(tokenize('@when_flag_clicked\ndef m():\n    move(10)\n')));
        assert.strictEqual(btRequests, 0, 'Non-hardware script must not invoke Web Bluetooth');
        // Connect and disconnect via reset()
        assert(await simBle.connectHardware('microbit'), 'connectHardware must resolve truthy when BLE connects');
        assert.strictEqual(btRequests, 1);
        simBle.reset();
        assert.strictEqual(gattDisconnects, 1, 'reset() must disconnect active BLE GATT device');
        // Connect and disconnect via stop("all")
        assert(await simBle.connectHardware('wedo2'), 'connectHardware(wedo2) must resolve truthy');
        await simBle.runAst(parse(tokenize('@when_flag_clicked\ndef m():\n    stop("all")\n')));
        assert.strictEqual(gattDisconnects, 2, 'stop("all") must disconnect active BLE GATT device');
      } finally {
        Object.defineProperty(global, 'navigator', { value: prevNav, configurable: true, writable: true });
      }
    }

    // 21.8 5-locale HTML categories & palette chips for Wave E
    for (const rel of ['index.html', 'en/index.html', 'pl/index.html', 'ru/index.html', 'ko/index.html']) {
      const html = fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');
      for (const cat of ['wedo2', 'microbit', 'ev3', 'boost', 'gdxfor']) {
        assert(html.includes(`data-category="${cat}"`), `${rel} must include ${cat} category`);
        assert(html.includes(`data-group="${cat}"`), `${rel} must include ${cat} flyout group`);
      }
    }
  }

  console.log('--- 22. Testing v1.10.0 Wave C: Asset Manager, Autocomplete & Wave E Audit Regressions ---');
  {
    const Sb3Bridge = require('../js/sb3Bridge.js');
    const Autocomplete = require('../js/autocomplete.js');
    const I18n = require('../js/i18n.js');

    // 22.1 Wave E audit regressions (V1-V3)
    // V1: Concurrent BLE connects must not cancel each other; disconnect during pending requestDevice skips gatt.connect
    {
      const prevNav = global.navigator;
      let gattConnects = 0;
      let gattDisconnects = 0;
      let resolvePendingDevice;
      try {
        Object.defineProperty(global, 'navigator', {
          value: {
            bluetooth: {
              requestDevice: async (opts) => {
                const svc = opts && opts.filters && opts.filters[0] && opts.filters[0].services && opts.filters[0].services[0];
                if (svc === StagePreview.HARDWARE_BLE_PROFILES.boost.serviceUuid) {
                  return new Promise((res) => {
                    resolvePendingDevice = () =>
                      res({
                        gatt: {
                          connected: true,
                          connect: async () => { gattConnects++; return {}; },
                          disconnect: () => { gattDisconnects++; }
                        }
                      });
                  });
                }
                return {
                  gatt: {
                    connected: true,
                    connect: async () => { gattConnects++; return {}; },
                    disconnect: () => { gattDisconnects++; }
                  }
                };
              }
            }
          },
          configurable: true,
          writable: true
        });
        const simBle = new StagePreview({ width: 480, height: 360, getContext: () => mockCtx });
        const [c1, c2] = await Promise.all([simBle.connectHardware('wedo2'), simBle.connectHardware('microbit')]);
        assert(c1 && c1.connected && c2 && c2.connected, 'Concurrent connectHardware calls must both succeed');
        assert.strictEqual(gattDisconnects, 0, 'Concurrent connectHardware must not disconnect sibling device');
        const pendingBoost = simBle.connectHardware('boost');
        simBle.reset();
        const beforeResolveConnects = gattConnects;
        resolvePendingDevice();
        const c3 = await pendingBoost;
        assert.strictEqual(c3, null, 'Pending requestDevice aborted by reset() must return null');
        assert.strictEqual(gattConnects, beforeResolveConnects, 'Aborted requestDevice must not call gatt.connect()');
      } finally {
        Object.defineProperty(global, 'navigator', { value: prevNav, configurable: true, writable: true });
      }
    }

    // V2: microbit_display rejects non-0/1 non-whitespace characters, allows 5x5 whitespace formatting
    {
      const { projectJson } = createDefaultProject();
      assert.throws(
        () => compileToScratch('@when_flag_clicked\ndef m():\n    microbit_display("abc0101011111111110111000100")\n', projectJson.targets[1], projectJson.targets[0], projectJson),
        CompileError,
        'microbit_display must reject non-0/1 letters'
      );
      const okRes = compileToScratch('@when_flag_clicked\ndef m():\n    microbit_display("01010 11111 11111 01110 00100")\n', projectJson.targets[1], projectJson.targets[0], projectJson);
      const matrixShadow = Object.values(okRes.blocks).find((b) => b.opcode === 'matrix');
      assert.strictEqual(matrixShadow.fields.MATRIX[0], '0101011111111110111000100', 'Whitespace-formatted 5x5 matrix must compile cleanly');
    }

    // V3: EV3 dynamic numeric port ID ('0'..'3') normalization in StagePreview
    {
      const simEv3 = new StagePreview({ width: 480, height: 360, getContext: () => mockCtx });
      await simEv3.runAst(parse(tokenize('@when_flag_clicked\ndef m():\n    p = "0"\n    ev3_set_motor_power(p, 75)\n')));
      assert.strictEqual(simEv3.hardwareState.ev3.motors.A.power, 75, 'EV3 numeric port "0" must normalize to motor A');
    }

    // 22.2 Asset Manager helpers (delete/reorder/shared-md5ext GC/round-trip)
    {
      const { projectJson, assetsMap } = createDefaultProject();
      const stage = projectJson.targets[0];
      const sprite = projectJson.targets[1];

      // Reorder costumes with currentCostume tracking
      sprite.currentCostume = 0; // costume1
      const c1Name = sprite.costumes[0].name;
      const c2Name = sprite.costumes[1].name;
      Sb3Bridge.reorderCostumeAsset(projectJson, 1, 0, 1);
      assert.strictEqual(sprite.costumes[0].name, c2Name);
      assert.strictEqual(sprite.costumes[1].name, c1Name);
      assert.strictEqual(sprite.currentCostume, 1, 'currentCostume must follow moved active costume');

      // Delete costume 0 -> currentCostume shifts down to 0 and unreferenced md5ext is removed
      const removedMd5 = sprite.costumes[0].md5ext;
      const removedCostume = Sb3Bridge.deleteCostumeAsset(projectJson, assetsMap, 1, 0);
      assert.strictEqual(removedCostume.name, c2Name);
      assert.strictEqual(sprite.costumes.length, 1);
      assert.strictEqual(sprite.currentCostume, 0, 'currentCostume must shift down when deleting earlier costume');
      assert.strictEqual(assetsMap.has(removedMd5), false, 'Unreferenced costume md5ext must be removed from assetsMap');

      // Cannot delete last costume of sprite
      assert.throws(
        () => Sb3Bridge.deleteCostumeAsset(projectJson, assetsMap, 1, 0),
        /останній образ|last costume/i,
        'Deleting last sprite costume must throw'
      );

      // Cannot delete last backdrop of Stage
      Sb3Bridge.deleteCostumeAsset(projectJson, assetsMap, 0, 2);
      Sb3Bridge.deleteCostumeAsset(projectJson, assetsMap, 0, 1);
      assert.strictEqual(stage.costumes.length, 1);
      assert.throws(
        () => Sb3Bridge.deleteCostumeAsset(projectJson, assetsMap, 0, 0),
        /останнє тло|last backdrop/i,
        'Deleting last Stage backdrop must throw'
      );

      // Shared md5ext GC safety: Stage and Sprite1 both reference 'pop'
      const sharedPopMd5 = stage.sounds[0].md5ext;
      assert.strictEqual(sprite.sounds[0].md5ext, sharedPopMd5, 'Default Stage and Sprite1 share pop sound md5ext');
      // Reorder Sprite1 sounds first
      Sb3Bridge.reorderSoundAsset(projectJson, 1, 0, 1);
      assert.strictEqual(sprite.sounds[0].name, 'laser');
      assert.strictEqual(sprite.sounds[1].name, 'pop');
      // Delete 'pop' from Sprite1 -> Stage still uses it, so assetsMap MUST keep it
      Sb3Bridge.deleteSoundAsset(projectJson, assetsMap, 1, 1);
      assert.strictEqual(assetsMap.has(sharedPopMd5), true, 'Shared md5ext must stay in assetsMap while another target references it');
      // Delete 'pop' from Stage -> now unreferenced, so assetsMap MUST remove it
      Sb3Bridge.deleteSoundAsset(projectJson, assetsMap, 0, 0);
      assert.strictEqual(assetsMap.has(sharedPopMd5), false, 'Unreferenced sound md5ext must be garbage-collected');

      // StagePreview.syncProjectAssets syncs actor costumes/currentCostume/sounds
      const simAssets = new StagePreview({ width: 480, height: 360, getContext: () => mockCtx });
      simAssets.syncProjectAssets(projectJson, assetsMap);
      assert.strictEqual(simAssets.sprite.costumes.length, 1);
      assert.strictEqual(simAssets.sprite.currentCostume, 0);
      assert.strictEqual(simAssets.sprite.sounds.length, 1);

      // Binary .sb3 round-trip after asset mutations
      const buf = await Sb3Bridge.saveSb3(projectJson, assetsMap, 'uint8array');
      const loaded = await Sb3Bridge.loadSb3(buf);
      assert.strictEqual(loaded.projectJson.targets[1].costumes.length, 1);
      assert.strictEqual(loaded.projectJson.targets[1].sounds[0].name, 'laser');
      assert.strictEqual(loaded.assetsMap.has(sharedPopMd5), false);
    }

    // 22.3 Offline Code Autocomplete engine
    {
      const sampleCode = [
        'def jump(height, boost):',
        '    self.vy = height',
        '    score = 0',
        '    list_add("items", "coin")',
        '    bag[1] = "gem"',
        '',
        '@when_flag_clicked',
        'def start():',
        '    mo'
      ].join('\n');

      const syms = Autocomplete.extractUserSymbols(sampleCode);
      assert(syms.globalVars.includes('score'), 'Must extract global variable score');
      assert(syms.localVars.includes('self.vy'), 'Must extract local variable self.vy');
      assert(syms.lists.includes('items') && syms.lists.includes('bag'), 'Must extract lists');
      assert(syms.procs.some((p) => p.name === 'jump' && p.params.length === 2), 'Must extract def procedure');
      assert(!syms.procs.some((p) => p.name === 'start'), 'Must NOT treat @when_* handler def as callable procedure');

      // Must never throw on empty or malformed code
      assert.doesNotThrow(() => Autocomplete.extractUserSymbols(''));
      assert.doesNotThrow(() => Autocomplete.extractUserSymbols('def (:\n    "unclosed\n    self.'));

      // Context detection: triggers on >=2 chars, @, self., and skips strings/comments
      const ctxMove = Autocomplete.getCompletionContext(sampleCode, sampleCode.length, false);
      assert(ctxMove && ctxMove.prefix === 'mo', 'Must extract "mo" prefix');
      assert.strictEqual(Autocomplete.getCompletionContext('    "mo', 7, false), null, 'Must not trigger inside string');
      assert.strictEqual(Autocomplete.getCompletionContext('    # mo', 8, false), null, 'Must not trigger inside comment');
      const ctxDec = Autocomplete.getCompletionContext('@', 1, false);
      assert(ctxDec && ctxDec.isDecorator, 'Must trigger on @');
      const ctxSelf = Autocomplete.getCompletionContext('    self.', 9, false);
      assert(ctxSelf && ctxSelf.isSelf, 'Must trigger on self.');

      // Filtering & ranking + 5-locale docs
      for (const lang of ['uk', 'en', 'pl', 'ru', 'ko']) {
        const cat = Autocomplete.buildCatalog({ source: sampleCode, lang });
        const moveMatches = Autocomplete.filterSuggestions(cat, ctxMove, 10);
        assert(moveMatches.length > 0 && moveMatches[0].searchName === 'move', `Exact prefix "move" must rank first (${lang})`);
        assert(moveMatches[0].doc && moveMatches[0].doc.length > 0, `Built-in suggestion must carry localized doc (${lang})`);

        const decMatches = Autocomplete.filterSuggestions(cat, Autocomplete.getCompletionContext('@when_m', 7, false), 10);
        assert(decMatches.length > 0 && decMatches.every((m) => m.searchName.startsWith('@')), 'Decorator context must only return @ decorators');

        const selfMatches = Autocomplete.filterSuggestions(cat, ctxSelf, 10);
        assert(selfMatches.some((m) => m.label === 'self.vy'), 'self. context must surface local self.vy');

        const procMatches = Autocomplete.filterSuggestions(cat, Autocomplete.getCompletionContext('    ju', 6, false), 10);
        assert(procMatches.some((m) => m.label === 'jump(height, boost)'), 'Must surface user-defined def procedure');
      }

      // Insert plan caret placement
      const movePlan = Autocomplete.computeInsertPlan({ insertText: 'move()' }, { start: 4, end: 6 });
      assert.strictEqual(movePlan.caretPos, 9, 'Parameterized call must place caret inside ()');
      const nextPlan = Autocomplete.computeInsertPlan({ insertText: 'next_costume()' }, { start: 4, end: 8 });
      assert.strictEqual(nextPlan.caretPos, 18, 'Zero-arg call must place caret after ()');
    }

    // 22.4 5-locale HTML includes autocomplete.js?v=<pkgVer>
    const pkgVer22 = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8')).version;
    for (const rel of ['index.html', 'en/index.html', 'pl/index.html', 'ru/index.html', 'ko/index.html']) {
      const html = fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');
      assert(html.includes(`autocomplete.js?v=${pkgVer22}`), `${rel} must load autocomplete.js?v=${pkgVer22}`);
    }
  }

  // ---------------------------------------------------------------------------
  // Test 23: v1.11.0 UX/UI 1:1 Scratch 3.0 Redesign (Asset Rename, Extension Library DOM, Blocks & Assets Viewer)
  // ---------------------------------------------------------------------------
  console.log('--- 23. Testing v1.11.0 UX/UI 1:1 Scratch 3.0 Redesign ---');
  {
    const Sb3Bridge = require('../js/sb3Bridge.js');

    // 23.1 renameCostumeAsset (sprite costume + stage backdrop + block menu sync + round-trip)
    const proj = createDefaultProject();
    const stage = proj.projectJson.targets[0];
    const sprite = proj.projectJson.targets[1];

    // Compile script referencing costume1 and space_bg
    compileToScratch(`@when_flag_clicked\ndef main():\n    switch_costume("costume1")\n    switch_backdrop("space_bg")\n`, sprite, stage, proj.projectJson);
    compileToScratch(`@when_backdrop_switches("space_bg")\ndef on_bg():\n    next_backdrop()\n`, stage, stage, proj.projectJson);

    // Reject empty and duplicate names
    assert.throws(() => Sb3Bridge.renameCostumeAsset(proj.projectJson, 1, 0, '   '), 'Empty costume name must throw');
    if (sprite.costumes.length > 1) {
      assert.throws(
        () => Sb3Bridge.renameCostumeAsset(proj.projectJson, 1, 0, sprite.costumes[1].name),
        'Duplicate costume name must throw'
      );
    }

    // Rename costume1 -> hero_idle
    const rCost = Sb3Bridge.renameCostumeAsset(proj.projectJson, 1, 0, 'hero_idle');
    assert.strictEqual(rCost.name, 'hero_idle');
    assert.strictEqual(sprite.costumes[0].name, 'hero_idle');
    const costumeMenu = Object.values(sprite.blocks).find((b) => b && b.opcode === 'looks_costume');
    assert(costumeMenu && costumeMenu.fields.COSTUME[0] === 'hero_idle', 'looks_costume menu field must update to hero_idle');

    // Rename backdrop space_bg -> galaxy_bg
    const rBg = Sb3Bridge.renameCostumeAsset(proj.projectJson, 0, 0, 'galaxy_bg');
    assert.strictEqual(rBg.name, 'galaxy_bg');
    assert.strictEqual(stage.costumes[0].name, 'galaxy_bg');
    const bgMenu = Object.values(sprite.blocks).find((b) => b && b.opcode === 'looks_backdrops');
    assert(bgMenu && bgMenu.fields.BACKDROP[0] === 'galaxy_bg', 'looks_backdrops menu field must update to galaxy_bg');
    const bgHat = Object.values(stage.blocks).find((b) => b && b.opcode === 'event_whenbackdropswitchesto');
    assert(bgHat && bgHat.fields.BACKDROP[0] === 'galaxy_bg', 'event_whenbackdropswitchesto field must update to galaxy_bg');

    // 23.2 renameSoundAsset (validation + sound_sounds_menu sync + .sb3 round-trip)
    compileToScratch(`@when_flag_clicked\ndef main():\n    play_sound("pop")\n`, sprite, stage, proj.projectJson);
    assert.throws(() => Sb3Bridge.renameSoundAsset(proj.projectJson, 1, 0, ''), 'Empty sound name must throw');
    if (sprite.sounds.length > 1) {
      assert.throws(() => Sb3Bridge.renameSoundAsset(proj.projectJson, 1, 0, sprite.sounds[1].name), 'Duplicate sound name must throw');
    }
    const rSnd = Sb3Bridge.renameSoundAsset(proj.projectJson, 1, 0, 'laser_pop');
    assert.strictEqual(rSnd.name, 'laser_pop');
    assert.strictEqual(sprite.sounds[0].name, 'laser_pop');
    const sndMenu = Object.values(sprite.blocks).find((b) => b && b.opcode === 'sound_sounds_menu');
    assert(sndMenu && sndMenu.fields.SOUND_MENU[0] === 'laser_pop', 'sound_sounds_menu field must update to laser_pop');

    // Round-trip via .sb3 zip
    const zipBytes = await saveSb3(proj.projectJson, proj.assetsMap, 'uint8array');
    const reloaded = await loadSb3(zipBytes);
    const reloadedStage = reloaded.projectJson.targets[0];
    const reloadedSprite = reloaded.projectJson.targets[1];
    assert.strictEqual(reloadedSprite.costumes[0].name, 'hero_idle', 'Renamed costume must survive .sb3 round-trip');
    assert.strictEqual(reloadedSprite.sounds[0].name, 'laser_pop', 'Renamed sound must survive .sb3 round-trip');
    assert.strictEqual(reloadedStage.costumes[0].name, 'galaxy_bg', 'Renamed backdrop must survive .sb3 round-trip');

    // 23.3 Extension Library & Sprite Pane HTML DOM Contract across all 5 locales
    const coreCats = ['motion', 'looks', 'sound', 'events', 'control', 'sensing', 'operators', 'variables', 'myblocks'];
    const extCats = ['pen', 'music', 'text2speech', 'translate', 'videoSensing', 'makeymakey', 'wedo2', 'microbit', 'ev3', 'boost', 'gdxfor'];
    for (const rel of ['index.html', 'en/index.html', 'pl/index.html', 'ru/index.html', 'ko/index.html']) {
      const html = fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');
      assert(html.includes('id="btn-add-extension"'), `${rel} must contain #btn-add-extension`);
      assert(html.includes('class="sprite-list-wrap"'), `${rel} must contain .sprite-list-wrap`);
      for (const c of coreCats) {
        assert(html.includes(`class="category-item" data-category="${c}"`), `${rel} core category ${c} must be visible by default`);
      }
      for (const e of extCats) {
        assert(html.includes(`class="category-item ext-hidden" data-category="${e}" data-extension="true"`), `${rel} extension ${e} must be hidden by default with data-extension="true"`);
        assert(html.includes(`data-group="${e}"`), `${rel} must retain flyout data-group="${e}"`);
      }
    }

    // 23.4 Structural contracts in js/layout.js, js/app.js, style.css
    const layoutSrc = fs.readFileSync(path.join(__dirname, '..', 'js', 'layout.js'), 'utf8');
    assert(layoutSrc.includes('syncExtensions'), 'layout.js must expose syncExtensions');
    assert(layoutSrc.includes('ext-modal'), 'layout.js must implement #ext-modal');
    const appSrc = fs.readFileSync(path.join(__dirname, '..', 'js', 'app.js'), 'utf8');
    assert(appSrc.includes('URL.revokeObjectURL'), 'app.js must revoke blob URLs to avoid memory leaks');
    assert(appSrc.includes('scratch-cblock'), 'app.js must render 1:1 Scratch 3.0 C-blocks');
    assert(appSrc.includes('sc-pill'), 'app.js must render inline Scratch value pills');
    const cssSrc = fs.readFileSync(path.join(__dirname, '..', 'style.css'), 'utf8');
    assert(cssSrc.includes('.ext-modal-grid') && cssSrc.includes('.assets-workspace') && cssSrc.includes('.scratch-cblock'), 'style.css must style v1.11.0 components');
  }

  console.log('--- 24. Testing v1.12.0 New Project, 1:1 Stop/Play, Direction Normalization, SVG ViewBox & Templates ---');
  {
    const Sb3Bridge = require('../js/sb3Bridge.js');
    // 24.1 Direction normalization (-180, 180]
    assert.strictEqual(StagePreview.normalizeDirection(90), 90);
    assert.strictEqual(StagePreview.normalizeDirection(1170), 90, '1170 deg must normalize to 90');
    assert.strictEqual(StagePreview.normalizeDirection(360), 0, '360 deg must normalize to 0');
    assert.strictEqual(StagePreview.normalizeDirection(-180), 180, '-180 deg must normalize to 180');
    assert.strictEqual(StagePreview.normalizeDirection(180), 180);
    assert.strictEqual(StagePreview.normalizeDirection(-270), 90);
    assert.strictEqual(StagePreview.normalizeDirection(540), 180);

    const pNorm = createDefaultProject();
    Sb3Bridge.updateSpriteProps(pNorm.projectJson, 1, { direction: 1170 });
    assert.strictEqual(pNorm.projectJson.targets[1].direction, 90, 'updateSpriteProps must normalize direction');

    const prevDir = new StagePreview({ width: 480, height: 360, getContext: () => mockCtx });
    prevDir.syncProjectAssets(pNorm.projectJson, pNorm.assetsMap);
    const dirAst = parse(tokenize(`@when_flag_clicked\ndef main():\n    turn_right(1080)\n`));
    await prevDir.runAst(dirAst);
    assert.strictEqual(prevDir.sprite.direction, 90, 'Runtime turn_right(1080) from 90 must stay 90, not 1170');

    // 24.2 Scratch 3.0 Stop vs Reset semantics + stage.currentCostume
    const pStop = createDefaultProject();
    const prevStop = new StagePreview({ width: 480, height: 360, getContext: () => mockCtx });
    prevStop.syncProjectAssets(pStop.projectJson, pStop.assetsMap);
    prevStop.reset();
    const stopAst = parse(tokenize(`@when_flag_clicked\ndef main():\n    switch_backdrop("level_2")\n    goto(85, -40)\n    set_effect("color", 50)\n    say("Hi")\n    create_clone("myself")\n`));
    await prevStop.runAst(stopAst);
    assert.strictEqual(prevStop.currentBackdrop, 'level_2');
    assert.strictEqual(prevStop.sprite.x, 85);
    assert.strictEqual(prevStop.sprite.y, -40);
    assert(prevStop.actors.some((a) => a.isClone), 'Clone should exist before stop()');

    prevStop.stop();
    assert.strictEqual(prevStop.isRunning, false, 'stop() must set isRunning = false');
    assert.strictEqual(prevStop.actors.some((a) => a.isClone), false, 'stop() must delete all clones');
    assert.strictEqual(prevStop.sprite.effects.color, 0, 'stop() must reset graphic effects');
    assert.strictEqual(prevStop.sprite.sayText, '', 'stop() must clear speech bubbles');
    assert.strictEqual(prevStop.currentBackdrop, 'level_2', 'stop() must preserve currentBackdrop');
    assert.strictEqual(prevStop.sprite.x, 85, 'stop() must preserve sprite x');
    assert.strictEqual(prevStop.sprite.y, -40, 'stop() must preserve sprite y');

    // reset() must honor stage.currentCostume rather than forcing backdrops[0]
    pStop.projectJson.targets[0].currentCostume = 1;
    prevStop.syncProjectAssets(pStop.projectJson, pStop.assetsMap);
    prevStop.reset();
    assert.strictEqual(prevStop.currentBackdrop, 'level_2', 'reset() must respect stage.currentCostume');

    // 24.3 Scratch 3.0 Cat .sb3 SVG viewBox metrics & 0px idle-vs-Play shift
    const catSvgNoWH = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 95.18 100.04"><path d="M0 0h95v100H0z"/></svg>';
    const parsedDims = StagePreview.parseSvgViewBoxDims(catSvgNoWH);
    assert(parsedDims && Math.abs(parsedDims.w - 95.18) < 0.01 && Math.abs(parsedDims.h - 100.04) < 0.01 && !parsedDims.hasExplicitWH);
    const catCostume = { name: 'costume1', dataFormat: 'svg', bitmapResolution: 1, rotationCenterX: 48, rotationCenterY: 50, md5ext: 'cat.svg' };
    const fakeChromeImg = { complete: true, naturalWidth: 300, naturalHeight: 150, _svgDims: parsedDims };
    const catMetrics = StagePreview.getCostumeMetrics(catCostume, fakeChromeImg);
    assert(Math.abs(catMetrics.drawW - 95.18) < 0.01, 'SVG without width/height must use viewBox width instead of Chrome 300px fallback');
    assert(Math.abs(catMetrics.drawH - 100.04) < 0.01, 'SVG without width/height must use viewBox height instead of Chrome 150px fallback');
    assert.strictEqual(catMetrics.drawRx, 48);
    assert.strictEqual(catMetrics.drawRy, 50);

    const catProj = Sb3Bridge.createBlankProject();
    catProj.projectJson.targets[1].costumes[0] = { ...catCostume };
    catProj.assetsMap.set('cat.svg', catSvgNoWH);
    const prevCat = new StagePreview({ width: 480, height: 360, getContext: () => mockCtx });
    prevCat.syncProjectAssets(catProj.projectJson, catProj.assetsMap);
    prevCat.reset();
    const idleX = prevCat.sprite.x;
    const idleY = prevCat.sprite.y;
    await prevCat.runProject(new Map([[0, []], [1, []]]), catProj.projectJson, catProj.assetsMap);
    assert.strictEqual(prevCat.sprite.x, idleX, 'Scratch 3.0 Cat X must not shift on Play');
    assert.strictEqual(prevCat.sprite.y, idleY, 'Scratch 3.0 Cat Y must not shift on Play');
    prevCat.stop();
    assert.strictEqual(prevCat.sprite.x, idleX, 'Scratch 3.0 Cat X must not shift on Stop');
    assert.strictEqual(prevCat.sprite.y, idleY, 'Scratch 3.0 Cat Y must not shift on Stop');

    // 24.4 createBlankProject() & 5-HTML #btn-new-project* contract
    const blank = Sb3Bridge.createBlankProject();
    const pkgVer24 = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8')).version;
    assert.strictEqual(blank.projectJson.meta.agent, `pyScratch-${pkgVer24}`);
    assert.strictEqual(blank.projectJson.targets[0].costumes[0].name, 'backdrop1');
    assert.strictEqual(blank.projectJson.targets[1].name, 'Sprite1');
    assert.strictEqual(blank.projectJson.targets[1].costumes.length, 2);
    assert.strictEqual(blank.projectJson.targets[1].x, 0);
    assert.strictEqual(blank.projectJson.targets[1].y, 0);
    const blankZip = await saveSb3(blank.projectJson, blank.assetsMap, 'uint8array');
    const blankReloaded = await loadSb3(blankZip);
    assert.strictEqual(blankReloaded.projectJson.targets[0].costumes[0].name, 'backdrop1');

    for (const rel of ['index.html', 'en/index.html', 'pl/index.html', 'ru/index.html', 'ko/index.html']) {
      const html = fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');
      assert(html.includes('id="btn-new-project-menu"'), `${rel} must contain #btn-new-project-menu`);
      assert(html.includes('id="btn-new-project"'), `${rel} must contain #btn-new-project`);
      assert(html.includes('<strong>v1.12.0</strong>'), `${rel} must document v1.12.0 in #roadmap`);
    }

    // 24.5 All 9 templates via createTemplateProject()
    const tplKeys = ['hexagon', 'functions', 'arrows', 'clones', 'quiz', 'levels', 'pong', 'maze', 'clicker'];
    for (const key of tplKeys) {
      const tpl = Sb3Bridge.createTemplateProject(key);
      assert(tpl && tpl.projectJson && tpl.assetsMap.size > 0, `Template ${key} must produce valid project & assets`);
      assert.strictEqual(tpl.projectJson.targets[1].name, 'Sprite1', `Template ${key} target[1] must be Sprite1`);
      const z = await saveSb3(tpl.projectJson, tpl.assetsMap, 'uint8array');
      const r = await loadSb3(z);
      assert(r.projectJson.targets.length >= 2, `Template ${key} must survive .sb3 round-trip`);
    }
    const pongTpl = Sb3Bridge.createTemplateProject('pong');
    assert(pongTpl.projectJson.targets.some((t) => t.name === 'Paddle'), 'Pong template must include Paddle sprite');
    const mazeTpl = Sb3Bridge.createTemplateProject('maze');
    assert.strictEqual(mazeTpl.projectJson.targets[0].costumes[0].name, 'maze_bg', 'Maze template must start on maze_bg');

    // 24.6 Structural contracts in layout.js, app.js, style.css
    const layoutSrc2 = fs.readFileSync(path.join(__dirname, '..', 'js', 'layout.js'), 'utf8');
    assert(layoutSrc2.includes('updateStageCard'), 'layout.js must expose updateStageCard');
    const appSrc2 = fs.readFileSync(path.join(__dirname, '..', 'js', 'app.js'), 'utf8');
    assert(appSrc2.includes('preview.stop()'), 'app.js must wire btnStop to preview.stop()');
    assert(appSrc2.includes('createNewProject'), 'app.js must implement createNewProject()');
    assert(appSrc2.includes('applyTemplate'), 'app.js must implement applyTemplate()');
    const cssSrc2 = fs.readFileSync(path.join(__dirname, '..', 'style.css'), 'utf8');
    assert(cssSrc2.includes('.btn-new-proj') && cssSrc2.includes('white-space: nowrap;'), 'style.css must style .btn-new-proj and single-line .palette-chip');
  }

  console.log('--- 25. Testing v1.14.0 Official 353 Scratch 3.0 Sounds Registry, Autocomplete, Synth & .sb3 WAV Packaging ---');
  {
    const ScratchSounds = require('../js/scratchSounds.js');
    const Autocomplete = require('../js/autocomplete.js');
    const Sb3Bridge = require('../js/sb3Bridge.js');

    // 25.1 353 official sounds loaded & lookup APIs
    assert(Array.isArray(ScratchSounds.SCRATCH_SOUNDS), 'SCRATCH_SOUNDS must be an array');
    assert.strictEqual(ScratchSounds.SCRATCH_SOUNDS.length, 353, 'SCRATCH_SOUNDS must contain all 353 official Scratch 3.0 sounds');
    assert.strictEqual(ScratchSounds.isOfficialScratchSound('Car Horn'), true);
    assert.strictEqual(ScratchSounds.isOfficialScratchSound('Space Flyby'), true);
    assert.strictEqual(ScratchSounds.isOfficialScratchSound('Computer Beep2'), true);
    assert.strictEqual(ScratchSounds.isOfficialScratchSound('Alien Creak1'), true);
    assert.strictEqual(ScratchSounds.isOfficialScratchSound('Zoop'), true);
    assert.strictEqual(ScratchSounds.isOfficialScratchSound('NotARealScratchSound'), false);
    assert.strictEqual(ScratchSounds.getSoundSynthProfile('Car Horn'), 'vehicle');
    assert.strictEqual(ScratchSounds.getSoundSynthProfile('Space Flyby'), 'space');

    // All 8 synth profiles generate valid deterministic RIFF/WAVE PCM mono 16-bit 22050 Hz < 20 KB
    for (const profile of ScratchSounds.SYNTH_PROFILES) {
      const wav1 = ScratchSounds.generateProceduralWav(profile);
      const wav2 = ScratchSounds.generateProceduralWav(profile);
      assert(wav1 instanceof Uint8Array, `WAV for ${profile} must be Uint8Array`);
      assert(wav1.length > 44 && wav1.length < 20480, `WAV for ${profile} must be <20 KB (got ${wav1.length})`);
      assert.strictEqual(String.fromCharCode(wav1[0], wav1[1], wav1[2], wav1[3]), 'RIFF', `WAV for ${profile} must start with RIFF`);
      assert.strictEqual(String.fromCharCode(wav1[8], wav1[9], wav1[10], wav1[11]), 'WAVE', `WAV for ${profile} must contain WAVE`);
      const dv = new DataView(wav1.buffer, wav1.byteOffset, wav1.byteLength);
      assert.strictEqual(dv.getUint16(20, true), 1, 'PCM format = 1');
      assert.strictEqual(dv.getUint16(22, true), 1, 'Mono channels = 1');
      assert.strictEqual(dv.getUint32(24, true), 22050, 'Sample rate = 22050 Hz');
      assert.strictEqual(dv.getUint16(34, true), 16, 'Bits per sample = 16');
      assert.strictEqual(Sb3Bridge.md5(wav1), Sb3Bridge.md5(wav2), `WAV for ${profile} must be deterministic`);
    }

    // 25.2 Round-trip compile -> decompile with WeDo 2.0 + official Scratch 3.0 sound names (spaces & digits)
    const wedoSoundSrc = `@when_flag_clicked
def main():
    wedo_set_light_color(50)
    play_sound("Car Horn")
    wedo_motor_on_for("motor", 1)
    play_sound_until_done("Space Flyby")
    play_sound("Computer Beep2")
    play_sound("Alien Creak1")
    play_sound_until_done("Zoop")
`;
    const proj25 = createDefaultProject();
    const stage25 = proj25.projectJson.targets[0];
    const sprite25 = proj25.projectJson.targets[1];
    // Preserve a custom uploaded sound on Sprite1 to verify it stays untouched
    const customBytes = ScratchSounds.generateProceduralWav('note');
    const customSound = Sb3Bridge.addSoundAsset(proj25.projectJson, proj25.assetsMap, 1, 'MyCustomSound', 'wav', customBytes);
    const customMd5ext = customSound.md5ext;

    const compiled25 = compileToScratch(wedoSoundSrc, sprite25, stage25, proj25.projectJson);
    assert(Array.isArray(compiled25.referencedSounds), 'compileToScratch must return referencedSounds array');
    for (const expectedName of ['Car Horn', 'Space Flyby', 'Computer Beep2', 'Alien Creak1', 'Zoop']) {
      assert(compiled25.referencedSounds.includes(expectedName), `referencedSounds must include ${expectedName}`);
    }
    const decompiled25 = decompileTarget(sprite25, stage25);
    assert(decompiled25.includes('play_sound("Car Horn")'), 'Must round-trip Car Horn');
    assert(decompiled25.includes('play_sound_until_done("Space Flyby")'), 'Must round-trip Space Flyby');
    assert(decompiled25.includes('play_sound("Computer Beep2")'), 'Must round-trip Computer Beep2');
    assert(decompiled25.includes('play_sound("Alien Creak1")'), 'Must round-trip Alien Creak1');
    assert(decompiled25.includes('play_sound_until_done("Zoop")'), 'Must round-trip Zoop');

    // 25.3 .sb3 ZIP packaging auto-registers missing sounds with valid RIFF/WAVE matching md5ext
    const sb3Bytes25 = await saveSb3(proj25.projectJson, proj25.assetsMap, 'uint8array');
    const reloaded25 = await loadSb3(sb3Bytes25);
    const reloadedSprite25 = reloaded25.projectJson.targets[1];
    const soundMap25 = new Map(reloadedSprite25.sounds.map((s) => [s.name, s]));
    assert(soundMap25.has('MyCustomSound'), 'Existing custom sound must be preserved');
    assert.strictEqual(soundMap25.get('MyCustomSound').md5ext, customMd5ext, 'Custom sound md5ext must remain untouched');

    for (const sName of ['Car Horn', 'Space Flyby', 'Computer Beep2', 'Alien Creak1', 'Zoop']) {
      const entry = soundMap25.get(sName);
      assert(entry, `Exported .sb3 Sprite1.sounds must include ${sName}`);
      assert.strictEqual(entry.dataFormat, 'wav');
      assert.strictEqual(entry.rate, 22050);
      assert(entry.sampleCount > 0, `${sName} must have positive sampleCount`);
      const rawWav = reloaded25.assetsMap.get(entry.md5ext);
      assert(rawWav && rawWav.length > 44, `.sb3 ZIP must contain binary asset ${entry.md5ext} for ${sName}`);
      assert.strictEqual(String.fromCharCode(rawWav[0], rawWav[1], rawWav[2], rawWav[3]), 'RIFF');
      assert.strictEqual(String.fromCharCode(rawWav[8], rawWav[9], rawWav[10], rawWav[11]), 'WAVE');
      assert.strictEqual(Sb3Bridge.md5(rawWav), entry.assetId, `${sName} assetId must match MD5 of WAV bytes`);
      assert.strictEqual(entry.md5ext, `${entry.assetId}.wav`, `${sName} md5ext must match assetId.wav`);
    }

    // 25.4 Headless StagePreview executes official sounds without throwing
    const sim25 = new StagePreview({ width: 480, height: 360, getContext: () => mockCtx });
    await sim25.runAst(parse(tokenize(`@when_flag_clicked
def main():
    play_sound("Car Horn")
    play_sound_until_done("Space Flyby")
    play_sound_until_done("Zoop")
    done_flag = 1
`)));
    assert.strictEqual(sim25.vars.done_flag, 1, 'Headless StagePreview must complete script with official sounds');
    sim25.reset();

    // 25.5 Autocomplete suggests all 353 official Scratch 3.0 sounds inside play_sound / play_sound_until_done
    const acCat25 = Autocomplete.buildCatalog({ source: wedoSoundSrc, projectSounds: ['pop', 'MyCustomSound'], lang: 'uk' });
    const ctxCar = Autocomplete.getCompletionContext('    play_sound("Car', 19, false);
    assert(ctxCar && ctxCar.isSoundString === true && ctxCar.prefix === 'Car', 'Must detect sound string context for play_sound');
    const carHits = Autocomplete.filterSuggestions(acCat25, ctxCar, 12);
    const carHornUk = carHits.find((it) => it.label === 'Car Horn');
    assert(carHornUk, 'Car prefix must suggest Car Horn');
    assert.strictEqual(carHornUk.doc, 'ефекти, транспорт', 'uk sound tags must be localized');

    const acCat25En = Autocomplete.buildCatalog({ source: wedoSoundSrc, projectSounds: ['pop'], lang: 'en' });
    const carHornEn = Autocomplete.filterSuggestions(acCat25En, ctxCar, 12).find((it) => it.label === 'Car Horn');
    assert(carHornEn && carHornEn.doc === 'effects, transportation', 'en sound tags must stay English');

    const ctxUntil = Autocomplete.getCompletionContext('    play_sound_until_done("Beep', 31, false);
    assert(ctxUntil && ctxUntil.isSoundString === true && ctxUntil.prefix === 'Beep', 'Must detect sound string context for play_sound_until_done');
    const beepHits = Autocomplete.filterSuggestions(acCat25, ctxUntil, 12);
    assert(beepHits.some((it) => it.label === 'Computer Beep2'), 'Beep substring must suggest Computer Beep2');

    // Normal code completion must NOT include sound items
    const ctxNormal = Autocomplete.getCompletionContext('    Car', 7, false);
    const normalHits = Autocomplete.filterSuggestions(acCat25, ctxNormal, 12);
    assert(!normalHits.some((it) => it.kind === 'sound'), 'Normal code completion must not leak sound names');

    // 25.6 All 5 HTML entry points include scratchSounds.js before sb3Bridge.js
    const pkgVer25 = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8')).version;
    for (const rel of ['index.html', 'en/index.html', 'pl/index.html', 'ru/index.html', 'ko/index.html']) {
      const html = fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');
      const ssIdx = html.indexOf(`scratchSounds.js?v=${pkgVer25}`);
      const sbIdx = html.indexOf(`sb3Bridge.js?v=${pkgVer25}`);
      assert(ssIdx > 0 && sbIdx > ssIdx, `${rel} must load scratchSounds.js?v=${pkgVer25} before sb3Bridge.js`);
    }
  }

  console.log('ALL 25 TEST SUITES PASSED SUCCESSFULLY!');
}

runAllTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
