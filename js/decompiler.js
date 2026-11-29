/**
 * decompiler.js
 * Decompiles Scratch 3.0 target.blocks into clean, idiomatic Python-DSL code (4-space indent)
 * and provides human-readable Scratch block labels (uk / en / ru, see js/messages.js) for the visual inspector.
 */

(function (global) {
  'use strict';

  // Localized message from js/messages.js (browser global or Node require); the bare key if the catalog is not loaded.
  function tr(key, params) {
    let catalog = global.PyScratchMessages;
    if (!catalog && typeof module !== 'undefined' && module.exports && typeof require === 'function') {
      try { catalog = require('./messages.js'); } catch (_) { catalog = null; }
    }
    return catalog ? catalog.format(key, params) : key;
  }

  const PYTHON_RESERVED_IDENTS = new Set([
    'def', 'for', 'in', 'while', 'if', 'elif', 'else', 'pass',
    'and', 'or', 'not', 'True', 'False', 'self', 'range'
  ]);

  function sanitizeIdent(raw, fallback = 'item') {
    const cleaned = String(raw || '')
      .trim()
      .replace(/[^a-zA-Z0-9_\u0400-\u04FF]/g, '_');
    if (!cleaned) return fallback;
    const safe = /^[0-9]/.test(cleaned) ? '_' + cleaned : cleaned;
    return PYTHON_RESERVED_IDENTS.has(safe) ? `${safe}_var` : safe;
  }

  function extractProcName(proccode) {
    if (!proccode) return 'custom_block';
    const base = String(proccode).split('%')[0].trim();
    return sanitizeIdent(base, 'custom_block');
  }

  // Argument kinds of a custom block in declaration order: '%s' (text/number) or '%b' (boolean)
  function procArgKinds(proccode) {
    return String(proccode || '').match(/%[sb]/g) || [];
  }

  const DSL_BUILTIN_NAMES = new Set([
    'move', 'turn_right', 'turn_left', 'goto', 'goto_random', 'goto_mouse', 'glide', 'glide_to',
    'set_x', 'set_y', 'change_x', 'change_y', 'point_in_direction', 'point_towards',
    'if_on_edge_bounce', 'set_rotation_style', 'switch_backdrop', 'switch_backdrop_and_wait',
    'next_backdrop', 'switch_costume', 'next_costume', 'say', 'think', 'show', 'hide',
    'set_size', 'change_size', 'go_to_layer', 'change_layer', 'set_effect', 'change_effect',
    'clear_effects', 'play_sound', 'play_sound_until_done', 'stop_all_sounds', 'set_volume',
    'change_volume', 'set_sound_effect', 'change_sound_effect', 'clear_sound_effects',
    'pen_clear', 'pen_stamp', 'pen_down', 'pen_up', 'set_pen_color', 'set_pen_param',
    'change_pen_param', 'set_pen_size', 'change_pen_size', 'wait', 'wait_until', 'stop',
    'create_clone', 'delete_this_clone', 'ask', 'reset_timer', 'set_drag_mode', 'broadcast',
    'broadcast_and_wait', 'show_variable', 'hide_variable', 'show_list', 'hide_list',
    'local_list', 'list_add', 'list_delete', 'list_clear', 'list_insert', 'list_replace',
    'list_item', 'list_length', 'list_contains', 'list_index_of', 'list_contents',
    'local_list_add', 'local_list_delete', 'local_list_clear', 'local_list_insert',
    'local_list_replace', 'local_list_item', 'local_list_length', 'local_list_contains',
    'local_list_index_of', 'local_list_contents', 'play_drum', 'rest', 'play_note',
    'set_instrument', 'set_tempo', 'change_tempo', 'speak', 'set_voice', 'set_language',
    'translate', 'language', 'tempo', 'x_position', 'y_position', 'direction', 'size',
    'costume_number', 'costume_name', 'backdrop_number', 'backdrop_name', 'volume', 'answer',
    'mouse_x', 'mouse_y', 'mouse_down', 'timer', 'loudness', 'username', 'days_since_2000',
    'current_time', 'attribute_of', 'key_pressed', 'touching', 'touching_color',
    'color_is_touching_color', 'distance_to', 'random', 'join', 'letter_of', 'length_of',
    'len', 'contains', 'round_num', 'round', 'math_op', 'abs', 'floor', 'ceil', 'ceiling',
    'sqrt', 'sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'ln', 'log', 'exp', 'pow10',
    'video_on', 'video_toggle', 'set_video_transparency',
    'wedo_motor_on_for', 'wedo_motor_on', 'wedo_motor_off', 'wedo_set_motor_power',
    'wedo_set_motor_direction', 'wedo_set_light_color', 'wedo_distance', 'wedo_tilted',
    'wedo_tilt_angle',
    'microbit_button_pressed', 'microbit_display', 'microbit_display_text',
    'microbit_clear_display', 'microbit_tilted', 'microbit_tilt_angle',
    'ev3_motor_clockwise', 'ev3_motor_counter_clockwise', 'ev3_set_motor_power',
    'ev3_motor_position', 'ev3_button_pressed', 'ev3_distance', 'ev3_brightness', 'ev3_beep',
    'boost_motor_on_for', 'boost_motor_on_for_rotation', 'boost_motor_on', 'boost_motor_off',
    'boost_set_motor_speed', 'boost_set_motor_direction', 'boost_motor_position',
    'boost_seeing_color', 'boost_tilt_angle', 'boost_set_light_color',
    'gdx_force', 'gdx_tilted', 'gdx_tilt_angle', 'gdx_falling', 'gdx_spin_speed', 'gdx_acceleration'
  ]);
  const EV3_ID_TO_MOTOR_PORT = { '0': 'A', '1': 'B', '2': 'C', '3': 'D' };
  const EV3_ID_TO_SENSOR_PORT = { '0': '1', '1': '2', '2': '3', '3': '4' };
  function mapMenuLiteral(exprStr, mapObj) {
    try {
      const parsed = JSON.parse(exprStr);
      if (typeof parsed === 'string' && Object.prototype.hasOwnProperty.call(mapObj, parsed)) {
        return JSON.stringify(mapObj[parsed]);
      }
    } catch (_) {}
    return exprStr;
  }

  function createBlockReader(blocks, target = null, stageTarget = null, onUnknown = null) {
    function isLocalVar(varName, varId) {
      if (!target || target.isStage || !target.variables) return false;
      if (varId && target.variables[varId]) return true;
      if (varId && stageTarget && stageTarget.variables && stageTarget.variables[varId]) return false;
      return Object.values(target.variables).some((v) => v && v[0] === varName);
    }

    function isLocalList(listName, listId) {
      if (!target || target.isStage || !target.lists) return false;
      if (listId && target.lists[listId]) return true;
      if (listId && stageTarget && stageTarget.lists && stageTarget.lists[listId]) return false;
      return Object.values(target.lists).some((l) => l && l[0] === listName);
    }

    function buildVarIdentMap(varTable) {
      const byId = new Map();
      const byName = new Map();
      const used = new Set();
      for (const [id, entry] of Object.entries(varTable || {})) {
        if (!entry) continue;
        const rawName = String(entry[0] || '');
        const base = sanitizeIdent(rawName, 'var');
        let candidate = base;
        let suffix = 2;
        while (used.has(candidate)) {
          candidate = `${base}_${suffix++}`;
        }
        used.add(candidate);
        byId.set(id, candidate);
        if (!byName.has(rawName)) byName.set(rawName, candidate);
      }
      return { byId, byName };
    }

    const globalVarMap = buildVarIdentMap(stageTarget && stageTarget.variables);
    const localVarMap = buildVarIdentMap(target && !target.isStage ? target.variables : null);

    const VALID_IDENT_RE = /^[\p{L}_][\p{L}\p{N}\p{M}_]*$/u;
    const varAndParamIdents = new Set([
      ...globalVarMap.byId.values(),
      ...localVarMap.byId.values()
    ]);
    for (const b of Object.values(blocks || {})) {
      if (b && b.opcode === 'procedures_prototype' && b.mutation && b.mutation.argumentnames) {
        try {
          for (const p of JSON.parse(b.mutation.argumentnames)) {
            varAndParamIdents.add(sanitizeIdent(p, 'arg'));
          }
        } catch (_) {}
      }
    }
    const allListNames = new Set();
    for (const entry of Object.values((stageTarget && stageTarget.lists) || {})) {
      if (entry && entry[0]) allListNames.add(String(entry[0]));
    }
    for (const entry of Object.values((target && !target.isStage && target.lists) || {})) {
      if (entry && entry[0]) allListNames.add(String(entry[0]));
    }
    const EXPLICIT_LIST_OPS = new Set([
      'data_addtolist', 'data_deleteoflist', 'data_deletealloflist', 'data_insertatlist',
      'data_replaceitemoflist', 'data_itemoflist', 'data_itemnumoflist',
      'data_showlist', 'data_hidelist', 'data_listcontents'
    ]);
    const explicitLists = new Set();
    for (const b of Object.values(blocks || {})) {
      if (!b) continue;
      if (b.fields && b.fields.LIST && b.fields.LIST[0]) {
        const [lName, lId] = b.fields.LIST;
        allListNames.add(String(lName));
        if (EXPLICIT_LIST_OPS.has(b.opcode)) {
          explicitLists.add((isLocalList(lName, lId) ? 'L:' : 'G:') + String(lName));
        }
      }
      for (const inp of Object.values(b.inputs || {})) {
        if (Array.isArray(inp) && Array.isArray(inp[1]) && inp[1][0] === 13 && inp[1][1]) {
          const lName = String(inp[1][1]);
          const lId = inp[1][2] ?? null;
          allListNames.add(lName);
          explicitLists.add((isLocalList(lName, lId) ? 'L:' : 'G:') + lName);
        }
      }
    }

    function canUsePythonicList(listName, listId, requireExplicit = false) {
      const name = String(listName || '');
      if (!VALID_IDENT_RE.test(name)) return false;
      if (PYTHON_RESERVED_IDENTS.has(name) || DSL_BUILTIN_NAMES.has(name)) return false;
      if (varAndParamIdents.has(name)) return false;
      const local = isLocalList(name, listId);
      if (!local && target && !target.isStage && Object.values(target.lists || {}).some((l) => l && l[0] === name)) {
        return false;
      }
      if (requireExplicit && !explicitLists.has((local ? 'L:' : 'G:') + name)) return false;
      return true;
    }

    function formatListRef(listName, listId) {
      return isLocalList(listName, listId) ? `self.${listName}` : String(listName);
    }

    function isBareListNameExpr(exprText) {
      const s = String(exprText || '').trim();
      const bare = s.startsWith('self.') ? s.slice(5) : s;
      return VALID_IDENT_RE.test(bare) && allListNames.has(bare);
    }

    function formatVarName(varName, varId) {
      const local = isLocalVar(varName, varId);
      const map = local ? localVarMap : globalVarMap;
      const ident =
        (varId && map.byId.get(varId)) ||
        map.byName.get(String(varName || '')) ||
        sanitizeIdent(varName, 'var');
      return local ? `self.${ident}` : ident;
    }

    function readFieldWithId(block, name, fallback = '') {
      if (block && block.fields && block.fields[name]) {
        return [block.fields[name][0], block.fields[name][1] ?? null];
      }
      return [fallback, null];
    }

    function readField(block, name, fallback = '') {
      return readFieldWithId(block, name, fallback)[0];
    }

    function readInput(block, name) {
      if (!block || !block.inputs || !block.inputs[name]) return '0';
      const inp = block.inputs[name];
      const val = inp[1];
      if (!val) return '0';

      if (typeof val === 'string') {
        const child = blocks[val];
        if (child && child.shadow) {
          const fKeys = Object.keys(child.fields || {});
          if (fKeys.length > 0) {
            return JSON.stringify(String(child.fields[fKeys[0]][0]));
          }
        }
        return decompileReporter(val);
      }

      if (Array.isArray(val)) {
        const type = val[0];
        // 4..8: numeric literals
        if (type >= 4 && type <= 8) {
          if (val[1] === '' || val[1] === null || val[1] === undefined) return '0';
          const strVal = String(val[1]).trim();
          if (/^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(strVal)) return strVal;
          const num = Number(strVal);
          if (strVal !== '' && Number.isFinite(num)) return String(num);
          return JSON.stringify(String(val[1]));
        }
        // 9: color (#hex), 10: string, 11: broadcast
        if (type === 9 || type === 10 || type === 11) {
          const strVal = String(val[1] ?? '');
          // If type 10 holds a canonical numeric literal (no leading zeros like "007"), keep it numeric
          if (type === 10 && /^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(strVal)) {
            return strVal;
          }
          return JSON.stringify(strVal);
        }
        // 12: variable [12, varName, varId]
        if (type === 12) {
          return formatVarName(val[1], val[2]);
        }
        // 13: list [13, listName, listId]
        if (type === 13) {
          const listName = String(val[1]);
          const fn = isLocalList(listName, val[2]) ? 'local_list_contents' : 'list_contents';
          return `${fn}(${JSON.stringify(listName)})`;
        }
      }
      return '0';
    }

    function readMenuOrExpr(block, inputName, fieldName, fallback = '') {
      if (!block || !block.inputs || !block.inputs[inputName]) {
        return JSON.stringify(fallback);
      }
      const val = block.inputs[inputName][1];
      if (typeof val === 'string' && blocks[val]) {
        const targetBlock = blocks[val];
        if (targetBlock.shadow) {
          let fVal = readField(targetBlock, fieldName, fallback);
          if (fVal === '_edge_') fVal = 'edge';
          if (fVal === '_mouse_') fVal = 'mouse';
          if (fVal === '_random_') fVal = 'random';
          if (fVal === '_myself_') fVal = 'myself';
          if (fVal === '_stage_') fVal = 'Stage';
          return JSON.stringify(fVal);
        }
        return decompileReporter(val);
      }
      if (Array.isArray(val) && val[0] === 12) {
        return formatVarName(val[1], val[2]);
      }
      return JSON.stringify(fallback);
    }

    // Menu slot holding a number (drum / note / instrument): numeric menu values are printed as numbers
    function readNumMenuOrExpr(block, inputName, fieldName, fallback) {
      const inp = block && block.inputs ? block.inputs[inputName] : null;
      const val = inp ? inp[1] : null;
      if (typeof val === 'string' && blocks[val]) {
        const child = blocks[val];
        if (child.shadow) {
          const raw = readField(child, fieldName, fallback);
          const n = Number(raw);
          return raw !== '' && Number.isFinite(n) ? String(n) : String(fallback);
        }
        return decompileReporter(val);
      }
      if (Array.isArray(val) && val[0] === 12) return formatVarName(val[1], val[2]);
      if (Array.isArray(val) && val[0] >= 4 && val[0] <= 8) return readInput(block, inputName);
      return String(fallback);
    }

    // Menu slot with a lowercase-normalised literal (the compiler upper-cases it again)
    function readLowerMenuOrExpr(block, inputName, fieldName, fallback) {
      const out = readMenuOrExpr(block, inputName, fieldName, fallback);
      if (out.startsWith('"')) {
        try {
          return JSON.stringify(String(JSON.parse(out)).toLowerCase());
        } catch (_) {
          return out;
        }
      }
      return out;
    }

    const activeReporters = new Set();

    function decompileReporter(blockId) {
      if (!blockId || activeReporters.has(blockId)) return '0';
      const b = blocks[blockId];
      if (!b) return '0';
      activeReporters.add(blockId);
      try {
        switch (b.opcode) {
          case 'argument_reporter_string_number':
          case 'argument_reporter_boolean':
            return sanitizeIdent(readField(b, 'VALUE', 'arg'), 'arg');
          case 'data_variable': {
            const [vName, vId] = readFieldWithId(b, 'VARIABLE', 'var');
            return formatVarName(vName, vId);
          }
          case 'data_listcontents': {
            const [listName, listId] = readFieldWithId(b, 'LIST', 'list');
            const fn = isLocalList(listName, listId) ? 'local_list_contents' : 'list_contents';
            return `${fn}(${JSON.stringify(listName)})`;
          }
        case 'motion_xposition':
          return 'x_position()';
        case 'motion_yposition':
          return 'y_position()';
        case 'motion_direction':
          return 'direction()';
        case 'looks_size':
          return 'size()';
        case 'looks_costumenumbername': {
          const mode = readField(b, 'NUMBER_NAME', 'number');
          return mode === 'name' ? 'costume_name()' : 'costume_number()';
        }
        case 'looks_backdropnumbername': {
          const mode = readField(b, 'NUMBER_NAME', 'name');
          return mode === 'number' ? 'backdrop_number()' : 'backdrop_name()';
        }
        case 'sound_volume':
          return 'volume()';
        case 'sensing_answer':
          return 'answer()';
        case 'sensing_mousex':
          return 'mouse_x()';
        case 'sensing_mousey':
          return 'mouse_y()';
        case 'sensing_mousedown':
          return 'mouse_down()';
        case 'sensing_timer':
          return 'timer()';
        case 'operator_random':
          return `random(${readInput(b, 'FROM')}, ${readInput(b, 'TO')})`;
        case 'operator_join':
          return `join(${readInput(b, 'STRING1')}, ${readInput(b, 'STRING2')})`;
        case 'operator_letter_of':
          return `letter_of(${readInput(b, 'LETTER')}, ${readInput(b, 'STRING')})`;
        case 'operator_length':
          return `length_of(${readInput(b, 'STRING')})`;
        case 'operator_contains': {
          const hay = readInput(b, 'STRING1');
          const needle = readInput(b, 'STRING2');
          if (!isBareListNameExpr(hay)) return `(${needle} in ${hay})`;
          return `contains(${hay}, ${needle})`;
        }
        case 'operator_round':
          return `round_num(${readInput(b, 'NUM')})`;
        case 'operator_mathop': {
          const op = readField(b, 'OPERATOR', 'abs');
          const num = readInput(b, 'NUM');
          const directFuncs = new Set(['abs', 'floor', 'sqrt', 'sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'ln', 'log']);
          if (directFuncs.has(op)) return `${op}(${num})`;
          if (op === 'ceiling') return `ceil(${num})`;
          if (op === 'e ^') return `exp(${num})`;
          if (op === '10 ^') return `pow10(${num})`;
          return `math_op(${JSON.stringify(op)}, ${num})`;
        }
        case 'operator_add':
          return `(${readInput(b, 'NUM1')} + ${readInput(b, 'NUM2')})`;
        case 'operator_subtract': {
          const n1 = readInput(b, 'NUM1');
          const n2 = readInput(b, 'NUM2');
          if (n1 === '0') return n2.startsWith('-') ? `-(${n2})` : `-${n2}`;
          return `(${n1} - ${n2})`;
        }
        case 'operator_multiply':
          return `(${readInput(b, 'NUM1')} * ${readInput(b, 'NUM2')})`;
        case 'operator_divide':
          return `(${readInput(b, 'NUM1')} / ${readInput(b, 'NUM2')})`;
        case 'operator_mod':
          return `(${readInput(b, 'NUM1')} % ${readInput(b, 'NUM2')})`;
        case 'operator_equals':
          return `(${readInput(b, 'OPERAND1')} == ${readInput(b, 'OPERAND2')})`;
        case 'operator_lt':
          return `(${readInput(b, 'OPERAND1')} < ${readInput(b, 'OPERAND2')})`;
        case 'operator_gt':
          return `(${readInput(b, 'OPERAND1')} > ${readInput(b, 'OPERAND2')})`;
        case 'operator_and':
          return `(${readInput(b, 'OPERAND1')} and ${readInput(b, 'OPERAND2')})`;
        case 'operator_or':
          return `(${readInput(b, 'OPERAND1')} or ${readInput(b, 'OPERAND2')})`;
        case 'operator_not': {
          const innerId = b.inputs && b.inputs.OPERAND ? b.inputs.OPERAND[1] : null;
          const inner = typeof innerId === 'string' ? blocks[innerId] : null;
          if (inner) {
            if (inner.opcode === 'operator_equals') {
              return `(${readInput(inner, 'OPERAND1')} != ${readInput(inner, 'OPERAND2')})`;
            }
            if (inner.opcode === 'operator_gt') {
              return `(${readInput(inner, 'OPERAND1')} <= ${readInput(inner, 'OPERAND2')})`;
            }
            if (inner.opcode === 'operator_lt') {
              return `(${readInput(inner, 'OPERAND1')} >= ${readInput(inner, 'OPERAND2')})`;
            }
            if (inner.opcode === 'data_listcontainsitem') {
              const [listName, listId] = readFieldWithId(inner, 'LIST', 'list');
              if (canUsePythonicList(listName, listId, true)) {
                return `(${readInput(inner, 'ITEM')} not in ${formatListRef(listName, listId)})`;
              }
            }
            if (inner.opcode === 'operator_contains') {
              const hay = readInput(inner, 'STRING1');
              const needle = readInput(inner, 'STRING2');
              if (!isBareListNameExpr(hay)) {
                return `(${needle} not in ${hay})`;
              }
            }
          }
          const operandExpr = b.inputs && b.inputs.OPERAND && b.inputs.OPERAND[1] ? readInput(b, 'OPERAND') : 'False';
          return `not (${operandExpr})`;
        }
        case 'sensing_keypressed':
          return `key_pressed(${readMenuOrExpr(b, 'KEY_OPTION', 'KEY_OPTION', 'space')})`;
        case 'sensing_touchingobject':
          return `touching(${readMenuOrExpr(b, 'TOUCHINGOBJECTMENU', 'TOUCHINGOBJECTMENU', 'edge')})`;
        case 'sensing_touchingcolor':
          return `touching_color(${readInput(b, 'COLOR')})`;
        case 'sensing_coloristouchingcolor':
          return `color_is_touching_color(${readInput(b, 'COLOR')}, ${readInput(b, 'COLOR2')})`;
        case 'sensing_distanceto':
          return `distance_to(${readMenuOrExpr(b, 'DISTANCETOMENU', 'DISTANCETOMENU', 'mouse')})`;
        case 'sensing_of':
          return `attribute_of(${JSON.stringify(readField(b, 'PROPERTY', 'x position'))}, ${readMenuOrExpr(b, 'OBJECT', 'OBJECT', 'Stage')})`;
        case 'sensing_current':
          return `current_time(${JSON.stringify(readField(b, 'CURRENTMENU', 'YEAR').toLowerCase())})`;
        case 'sensing_dayssince2000':
          return 'days_since_2000()';
        case 'sensing_username':
          return 'username()';
        case 'sensing_loudness':
          return 'loudness()';
        case 'music_getTempo':
          return 'tempo()';
        case 'translate_getViewerLanguage':
          return 'language()';
        case 'translate_getTranslate':
          return `translate(${readInput(b, 'WORDS')}, ${readMenuOrExpr(b, 'LANGUAGE', 'languages', 'en')})`;
        case 'videoSensing_videoOn':
          return `video_on(${readMenuOrExpr(b, 'ATTRIBUTE', 'ATTRIBUTE', 'motion')}, ${readMenuOrExpr(b, 'SUBJECT', 'SUBJECT', 'this sprite')})`;
        case 'wedo2_getDistance':
          return 'wedo_distance()';
        case 'wedo2_isTilted':
          return `wedo_tilted(${readMenuOrExpr(b, 'TILT_DIRECTION_ANY', 'TILT_DIRECTION_ANY', 'any')})`;
        case 'wedo2_getTiltAngle':
          return `wedo_tilt_angle(${readMenuOrExpr(b, 'TILT_DIRECTION', 'TILT_DIRECTION', 'up')})`;
        case 'microbit_isButtonPressed':
          return `microbit_button_pressed(${readMenuOrExpr(b, 'BTN', 'buttons', 'A')})`;
        case 'microbit_isTilted':
          return `microbit_tilted(${readMenuOrExpr(b, 'DIRECTION', 'tiltDirectionAny', 'any')})`;
        case 'microbit_getTiltAngle':
          return `microbit_tilt_angle(${readMenuOrExpr(b, 'DIRECTION', 'tiltDirection', 'front')})`;
        case 'ev3_getMotorPosition':
          return `ev3_motor_position(${mapMenuLiteral(readMenuOrExpr(b, 'PORT', 'motorPorts', '0'), EV3_ID_TO_MOTOR_PORT)})`;
        case 'ev3_buttonPressed':
          return `ev3_button_pressed(${mapMenuLiteral(readMenuOrExpr(b, 'PORT', 'sensorPorts', '0'), EV3_ID_TO_SENSOR_PORT)})`;
        case 'ev3_getDistance':
          return 'ev3_distance()';
        case 'ev3_getBrightness':
          return 'ev3_brightness()';
        case 'boost_getMotorPosition':
          return `boost_motor_position(${readMenuOrExpr(b, 'MOTOR_REPORTER_ID', 'MOTOR_REPORTER_ID', 'A')})`;
        case 'boost_seeingColor':
          return `boost_seeing_color(${readMenuOrExpr(b, 'COLOR', 'COLOR', 'any')})`;
        case 'boost_getTiltAngle':
          return `boost_tilt_angle(${readMenuOrExpr(b, 'TILT_DIRECTION', 'TILT_DIRECTION', 'up')})`;
        case 'gdxfor_getForce':
          return 'gdx_force()';
        case 'gdxfor_isTilted':
          return `gdx_tilted(${readMenuOrExpr(b, 'TILT', 'tiltAnyOptions', 'any')})`;
        case 'gdxfor_getTilt':
          return `gdx_tilt_angle(${readMenuOrExpr(b, 'TILT', 'tiltOptions', 'front')})`;
        case 'gdxfor_isFreeFalling':
          return 'gdx_falling()';
        case 'gdxfor_getSpinSpeed':
          return `gdx_spin_speed(${readMenuOrExpr(b, 'DIRECTION', 'axisOptions', 'x')})`;
        case 'gdxfor_getAcceleration':
          return `gdx_acceleration(${readMenuOrExpr(b, 'DIRECTION', 'axisOptions', 'x')})`;
        case 'data_itemoflist': {
          const [listName, listId] = readFieldWithId(b, 'LIST', 'list');
          if (canUsePythonicList(listName, listId, false)) {
            return `${formatListRef(listName, listId)}[${readInput(b, 'INDEX')}]`;
          }
          const fn = isLocalList(listName, listId) ? 'local_list_item' : 'list_item';
          return `${fn}(${JSON.stringify(listName)}, ${readInput(b, 'INDEX')})`;
        }
        case 'data_lengthoflist': {
          const [listName, listId] = readFieldWithId(b, 'LIST', 'list');
          if (canUsePythonicList(listName, listId, true)) {
            return `len(${formatListRef(listName, listId)})`;
          }
          const fn = isLocalList(listName, listId) ? 'local_list_length' : 'list_length';
          return `${fn}(${JSON.stringify(listName)})`;
        }
        case 'data_listcontainsitem': {
          const [listName, listId] = readFieldWithId(b, 'LIST', 'list');
          if (canUsePythonicList(listName, listId, true)) {
            return `(${readInput(b, 'ITEM')} in ${formatListRef(listName, listId)})`;
          }
          const fn = isLocalList(listName, listId) ? 'local_list_contains' : 'list_contains';
          return `${fn}(${JSON.stringify(listName)}, ${readInput(b, 'ITEM')})`;
        }
        case 'data_itemnumoflist': {
          const [listName, listId] = readFieldWithId(b, 'LIST', 'list');
          const fn = isLocalList(listName, listId) ? 'local_list_index_of' : 'list_index_of';
          return `${fn}(${JSON.stringify(listName)}, ${readInput(b, 'ITEM')})`;
        }
        default:
          if (onUnknown && !b.shadow) onUnknown(b.opcode);
          return `0`;
        }
      } finally {
        activeReporters.delete(blockId);
      }
    }

    return {
      readField,
      readFieldWithId,
      readInput,
      readMenuOrExpr,
      readNumMenuOrExpr,
      readLowerMenuOrExpr,
      decompileReporter,
      isLocalVar,
      isLocalList,
      formatVarName,
      canUsePythonicList,
      formatListRef
    };
  }

  /**
   * @param {object} target
   * @param {object|null} stageTarget
   * @param {{unsupported?: Map<string, string[]>}} [report] optional out-parameter: filled with
   *   top-level script id -> opcodes that the DSL cannot express. Such scripts are NOT rendered as code
   *   (the compiler keeps them verbatim when the project is recompiled).
   */
  function decompileTarget(target, stageTarget = null, report = null) {
    const blocks = target.blocks || {};
    const unsupportedByRoot = new Map();
    let currentRoot = null;
    const markUnknown = (opcode) => {
      if (currentRoot === null) return;
      if (!unsupportedByRoot.has(currentRoot)) unsupportedByRoot.set(currentRoot, []);
      const list = unsupportedByRoot.get(currentRoot);
      if (!list.includes(opcode)) list.push(opcode);
    };
    const topBlocks = Object.entries(blocks)
      .filter(([, b]) => b && b.topLevel && !b.shadow)
      .sort((a, b) => (a[1].y || 0) - (b[1].y || 0));

    if (topBlocks.length === 0) {
      return tr('dec_empty_header', { kind: target.isStage ? tr('dec_kind_stage') : tr('dec_kind_sprite'), name: target.name });
    }

    const {
      readField,
      readFieldWithId,
      readInput,
      readMenuOrExpr,
      readNumMenuOrExpr,
      readLowerMenuOrExpr,
      isLocalVar,
      isLocalList,
      formatVarName,
      canUsePythonicList,
      formatListRef
    } = createBlockReader(blocks, target, stageTarget, markUnknown);

    const blockCommentMap = new Map();
    for (const [, cm] of Object.entries(target.comments || {})) {
      if (cm && cm.blockId && blocks[cm.blockId] && typeof cm.text === 'string' && cm.text.trim() !== '') {
        const prev = blockCommentMap.get(cm.blockId);
        blockCommentMap.set(cm.blockId, prev ? `${prev}\n${cm.text}` : cm.text);
      }
    }
    function formatCommentLines(blockId, pad) {
      const text = blockCommentMap.get(blockId);
      if (!text) return [];
      return text
        .replace(/\r\n/g, '\n')
        .replace(/\r/g, '\n')
        .split('\n')
        .map((ln) => (ln === '' ? `${pad}#` : `${pad}# ${ln}`));
    }

    const listBlockOps = new Set([
      'data_addtolist',
      'data_deleteoflist',
      'data_deletealloflist',
      'data_insertatlist',
      'data_replaceitemoflist',
      'data_itemoflist',
      'data_lengthoflist',
      'data_listcontainsitem',
      'data_itemnumoflist'
    ]);
    const localListsWithOps = new Set();
    for (const b of Object.values(blocks)) {
      if (b && listBlockOps.has(b.opcode) && b.fields && b.fields.LIST) {
        const [lName, lId] = b.fields.LIST;
        if (isLocalList(lName, lId)) localListsWithOps.add(lName);
      }
    }
    const emittedLocalListDecls = new Set();

    let handlerIndex = 1;
    const parts = [];
    parts.push(tr('dec_header', { kind: target.isStage ? tr('dec_kind_stage_script') : tr('dec_kind_sprite_script'), name: target.name }));

    function readCondition(b, inputName = 'CONDITION') {
      if (!b || !b.inputs || !b.inputs[inputName] || !b.inputs[inputName][1]) return 'False';
      return readInput(b, inputName);
    }

    function decompileIf(b, bId, indent, keyword = 'if', visited = new Set()) {
      const lines = [];
      const pad = '    '.repeat(indent);
      lines.push(...formatCommentLines(bId, pad));
      lines.push(`${pad}${keyword} ${readCondition(b, 'CONDITION')}:`);
      const sub1 = b.inputs && b.inputs.SUBSTACK ? b.inputs.SUBSTACK[1] : null;
      lines.push(...(sub1 ? decompileChain(sub1, indent + 1, visited) : [`${pad}    pass`]));

      if (b.opcode === 'control_if_else') {
        const sub2 = b.inputs && b.inputs.SUBSTACK2 ? b.inputs.SUBSTACK2[1] : null;
        if (
          sub2 &&
          !visited.has(sub2) &&
          blocks[sub2] &&
          (blocks[sub2].opcode === 'control_if' || blocks[sub2].opcode === 'control_if_else') &&
          !blocks[sub2].next
        ) {
          visited.add(sub2);
          lines.push(...decompileIf(blocks[sub2], sub2, indent, 'elif', visited));
        } else {
          lines.push(`${pad}else:`);
          lines.push(...(sub2 ? decompileChain(sub2, indent + 1, visited) : [`${pad}    pass`]));
        }
      }
      return lines;
    }

    function decompileChain(startId, indent, visited = new Set()) {
      const lines = [];
      let currId = startId;
      const pad = '    '.repeat(indent);

      while (currId && blocks[currId] && !visited.has(currId)) {
        visited.add(currId);
        const b = blocks[currId];
        const stmtStart = lines.length;
        switch (b.opcode) {
          case 'motion_movesteps':
            lines.push(`${pad}move(${readInput(b, 'STEPS')})`);
            break;
          case 'motion_turnright':
            lines.push(`${pad}turn_right(${readInput(b, 'DEGREES')})`);
            break;
          case 'motion_turnleft':
            lines.push(`${pad}turn_left(${readInput(b, 'DEGREES')})`);
            break;
          case 'motion_gotoxy':
            lines.push(`${pad}goto(${readInput(b, 'X')}, ${readInput(b, 'Y')})`);
            break;
          case 'motion_goto': {
            const dest = readMenuOrExpr(b, 'TO', 'TO', 'random');
            if (dest === '"random"') lines.push(`${pad}goto_random()`);
            else if (dest === '"mouse"') lines.push(`${pad}goto_mouse()`);
            else lines.push(`${pad}goto(${dest})`);
            break;
          }
          case 'motion_glidesecstoxy':
            lines.push(`${pad}glide(${readInput(b, 'SECS')}, ${readInput(b, 'X')}, ${readInput(b, 'Y')})`);
            break;
          case 'motion_glideto':
            lines.push(`${pad}glide_to(${readInput(b, 'SECS')}, ${readMenuOrExpr(b, 'TO', 'TO', 'random')})`);
            break;
          case 'motion_setx':
            lines.push(`${pad}set_x(${readInput(b, 'X')})`);
            break;
          case 'motion_sety':
            lines.push(`${pad}set_y(${readInput(b, 'Y')})`);
            break;
          case 'motion_changexby':
            lines.push(`${pad}change_x(${readInput(b, 'DX')})`);
            break;
          case 'motion_changeyby':
            lines.push(`${pad}change_y(${readInput(b, 'DY')})`);
            break;
          case 'motion_pointindirection':
            lines.push(`${pad}point_in_direction(${readInput(b, 'DIRECTION')})`);
            break;
          case 'motion_pointtowards':
            lines.push(`${pad}point_towards(${readMenuOrExpr(b, 'TOWARDS', 'TOWARDS', 'mouse')})`);
            break;
          case 'motion_ifonedgebounce':
            lines.push(`${pad}if_on_edge_bounce()`);
            break;
          case 'motion_setrotationstyle':
            lines.push(`${pad}set_rotation_style(${JSON.stringify(readField(b, 'STYLE', 'all around'))})`);
            break;

          case 'looks_switchbackdropto':
            lines.push(`${pad}switch_backdrop(${readMenuOrExpr(b, 'BACKDROP', 'BACKDROP', 'backdrop1')})`);
            break;
          case 'looks_switchbackdroptoandwait':
            lines.push(`${pad}switch_backdrop_and_wait(${readMenuOrExpr(b, 'BACKDROP', 'BACKDROP', 'backdrop1')})`);
            break;
          case 'looks_nextbackdrop':
            lines.push(`${pad}next_backdrop()`);
            break;
          case 'looks_gotofrontback':
            lines.push(`${pad}go_to_layer(${JSON.stringify(readField(b, 'FRONT_BACK', 'front'))})`);
            break;
          case 'looks_goforwardbackwardlayers':
            lines.push(
              `${pad}change_layer(${JSON.stringify(readField(b, 'FORWARD_BACKWARD', 'forward'))}, ${readInput(b, 'NUM')})`
            );
            break;
          case 'looks_switchcostumeto':
            lines.push(`${pad}switch_costume(${readMenuOrExpr(b, 'COSTUME', 'COSTUME', 'costume1')})`);
            break;
          case 'looks_nextcostume':
            lines.push(`${pad}next_costume()`);
            break;
          case 'looks_sayforsecs':
            lines.push(`${pad}say(${readInput(b, 'MESSAGE')}, ${readInput(b, 'SECS')})`);
            break;
          case 'looks_say':
            lines.push(`${pad}say(${readInput(b, 'MESSAGE')})`);
            break;
          case 'looks_thinkforsecs':
            lines.push(`${pad}think(${readInput(b, 'MESSAGE')}, ${readInput(b, 'SECS')})`);
            break;
          case 'looks_think':
            lines.push(`${pad}think(${readInput(b, 'MESSAGE')})`);
            break;
          case 'looks_show':
            lines.push(`${pad}show()`);
            break;
          case 'looks_hide':
            lines.push(`${pad}hide()`);
            break;
          case 'looks_setsizeto':
            lines.push(`${pad}set_size(${readInput(b, 'SIZE')})`);
            break;
          case 'looks_changesizeby':
            lines.push(`${pad}change_size(${readInput(b, 'CHANGE')})`);
            break;
          case 'looks_seteffectto':
            lines.push(
              `${pad}set_effect(${JSON.stringify(readField(b, 'EFFECT', 'COLOR').toLowerCase())}, ${readInput(b, 'VALUE')})`
            );
            break;
          case 'looks_changeeffectby':
            lines.push(
              `${pad}change_effect(${JSON.stringify(readField(b, 'EFFECT', 'COLOR').toLowerCase())}, ${readInput(b, 'CHANGE')})`
            );
            break;
          case 'looks_cleargraphiceffects':
            lines.push(`${pad}clear_effects()`);
            break;

          case 'sound_play':
            lines.push(`${pad}play_sound(${readMenuOrExpr(b, 'SOUND_MENU', 'SOUND_MENU', 'pop')})`);
            break;
          case 'sound_playuntildone':
            lines.push(`${pad}play_sound_until_done(${readMenuOrExpr(b, 'SOUND_MENU', 'SOUND_MENU', 'pop')})`);
            break;
          case 'sound_stopallsounds':
            lines.push(`${pad}stop_all_sounds()`);
            break;
          case 'sound_seteffectto':
            lines.push(
              `${pad}set_sound_effect(${JSON.stringify(readField(b, 'EFFECT', 'PITCH').toLowerCase())}, ${readInput(b, 'VALUE')})`
            );
            break;
          case 'sound_changeeffectby':
            lines.push(
              `${pad}change_sound_effect(${JSON.stringify(readField(b, 'EFFECT', 'PITCH').toLowerCase())}, ${readInput(b, 'VALUE')})`
            );
            break;
          case 'sound_cleareffects':
            lines.push(`${pad}clear_sound_effects()`);
            break;
          case 'sound_setvolumeto':
            lines.push(`${pad}set_volume(${readInput(b, 'VOLUME')})`);
            break;
          case 'sound_changevolumeby':
            lines.push(`${pad}change_volume(${readInput(b, 'VOLUME')})`);
            break;

          case 'pen_clear':
            lines.push(`${pad}pen_clear()`);
            break;
          case 'pen_stamp':
            lines.push(`${pad}pen_stamp()`);
            break;
          case 'pen_penDown':
            lines.push(`${pad}pen_down()`);
            break;
          case 'pen_penUp':
            lines.push(`${pad}pen_up()`);
            break;
          case 'pen_setPenColorToColor':
            lines.push(`${pad}set_pen_color(${readInput(b, 'COLOR')})`);
            break;
          case 'pen_setPenColorParamTo':
            lines.push(
              `${pad}set_pen_param(${readMenuOrExpr(b, 'COLOR_PARAM', 'colorParam', 'color')}, ${readInput(b, 'VALUE')})`
            );
            break;
          case 'pen_changePenColorParamBy':
            lines.push(
              `${pad}change_pen_param(${readMenuOrExpr(b, 'COLOR_PARAM', 'colorParam', 'color')}, ${readInput(b, 'VALUE')})`
            );
            break;
          case 'pen_setPenSizeTo':
            lines.push(`${pad}set_pen_size(${readInput(b, 'SIZE')})`);
            break;
          case 'pen_changePenSizeBy':
            lines.push(`${pad}change_pen_size(${readInput(b, 'SIZE')})`);
            break;
          case 'pen_setPenHueToNumber':
            lines.push(`${pad}set_pen_param("color", (${readInput(b, 'HUE')} / 2))`);
            break;
          case 'pen_changePenHueBy':
            lines.push(`${pad}change_pen_param("color", (${readInput(b, 'HUE')} / 2))`);
            break;
          case 'pen_setPenShadeToNumber':
            lines.push(`${pad}set_pen_param("brightness", ${readInput(b, 'SHADE')})`);
            break;
          case 'pen_changePenShadeBy':
            lines.push(`${pad}change_pen_param("brightness", ${readInput(b, 'SHADE')})`);
            break;

          case 'control_wait':
            lines.push(`${pad}wait(${readInput(b, 'DURATION')})`);
            break;
          case 'control_wait_until':
            lines.push(`${pad}wait_until(${readCondition(b, 'CONDITION')})`);
            break;
          case 'control_stop':
            lines.push(`${pad}stop(${JSON.stringify(readField(b, 'STOP_OPTION', 'all'))})`);
            break;
          case 'control_create_clone_of':
            lines.push(`${pad}create_clone(${readMenuOrExpr(b, 'CLONE_OPTION', 'CLONE_OPTION', 'myself')})`);
            break;
          case 'control_delete_this_clone':
            lines.push(`${pad}delete_this_clone()`);
            break;

          case 'music_playDrumForBeats':
            lines.push(`${pad}play_drum(${readNumMenuOrExpr(b, 'DRUM', 'DRUM', 1)}, ${readInput(b, 'BEATS')})`);
            break;
          case 'music_restForBeats':
            lines.push(`${pad}rest(${readInput(b, 'BEATS')})`);
            break;
          case 'music_playNoteForBeats':
            lines.push(`${pad}play_note(${readNumMenuOrExpr(b, 'NOTE', 'NOTE', 60)}, ${readInput(b, 'BEATS')})`);
            break;
          case 'music_setInstrument':
            lines.push(`${pad}set_instrument(${readNumMenuOrExpr(b, 'INSTRUMENT', 'INSTRUMENT', 1)})`);
            break;
          case 'music_setTempo':
            lines.push(`${pad}set_tempo(${readInput(b, 'TEMPO')})`);
            break;
          case 'music_changeTempo':
            lines.push(`${pad}change_tempo(${readInput(b, 'TEMPO')})`);
            break;
          case 'text2speech_speakAndWait':
            lines.push(`${pad}speak(${readInput(b, 'WORDS')})`);
            break;
          case 'text2speech_setVoice':
            lines.push(`${pad}set_voice(${readLowerMenuOrExpr(b, 'VOICES', 'voices', 'ALTO')})`);
            break;
          case 'text2speech_setLanguage':
            lines.push(`${pad}set_language(${readMenuOrExpr(b, 'LANGUAGE', 'languages', 'en')})`);
            break;
          case 'videoSensing_videoToggle':
            lines.push(`${pad}video_toggle(${readMenuOrExpr(b, 'VIDEO_STATE', 'VIDEO_STATE', 'on')})`);
            break;
          case 'videoSensing_setVideoTransparency':
            lines.push(`${pad}set_video_transparency(${readInput(b, 'TRANSPARENCY')})`);
            break;
          case 'wedo2_motorOnFor':
            lines.push(`${pad}wedo_motor_on_for(${readMenuOrExpr(b, 'MOTOR_ID', 'MOTOR_ID', 'motor')}, ${readInput(b, 'DURATION')})`);
            break;
          case 'wedo2_motorOn':
            lines.push(`${pad}wedo_motor_on(${readMenuOrExpr(b, 'MOTOR_ID', 'MOTOR_ID', 'motor')})`);
            break;
          case 'wedo2_motorOff':
            lines.push(`${pad}wedo_motor_off(${readMenuOrExpr(b, 'MOTOR_ID', 'MOTOR_ID', 'motor')})`);
            break;
          case 'wedo2_startMotorPower':
            lines.push(`${pad}wedo_set_motor_power(${readMenuOrExpr(b, 'MOTOR_ID', 'MOTOR_ID', 'motor')}, ${readInput(b, 'POWER')})`);
            break;
          case 'wedo2_setMotorDirection':
            lines.push(`${pad}wedo_set_motor_direction(${readMenuOrExpr(b, 'MOTOR_ID', 'MOTOR_ID', 'motor')}, ${readMenuOrExpr(b, 'MOTOR_DIRECTION', 'MOTOR_DIRECTION', 'this way')})`);
            break;
          case 'wedo2_setLightHue':
            lines.push(`${pad}wedo_set_light_color(${readInput(b, 'HUE')})`);
            break;
          case 'microbit_displaySymbol':
            lines.push(`${pad}microbit_display(${readMenuOrExpr(b, 'MATRIX', 'MATRIX', '0101011111111110111000100')})`);
            break;
          case 'microbit_displayText':
            lines.push(`${pad}microbit_display_text(${readInput(b, 'TEXT')})`);
            break;
          case 'microbit_displayClear':
            lines.push(`${pad}microbit_clear_display()`);
            break;
          case 'ev3_motorTurnClockwise':
            lines.push(`${pad}ev3_motor_clockwise(${mapMenuLiteral(readMenuOrExpr(b, 'PORT', 'motorPorts', '0'), EV3_ID_TO_MOTOR_PORT)}, ${readInput(b, 'TIME')})`);
            break;
          case 'ev3_motorTurnCounterClockwise':
            lines.push(`${pad}ev3_motor_counter_clockwise(${mapMenuLiteral(readMenuOrExpr(b, 'PORT', 'motorPorts', '0'), EV3_ID_TO_MOTOR_PORT)}, ${readInput(b, 'TIME')})`);
            break;
          case 'ev3_motorSetPower':
            lines.push(`${pad}ev3_set_motor_power(${mapMenuLiteral(readMenuOrExpr(b, 'PORT', 'motorPorts', '0'), EV3_ID_TO_MOTOR_PORT)}, ${readInput(b, 'POWER')})`);
            break;
          case 'ev3_beep':
            lines.push(`${pad}ev3_beep(${readNumMenuOrExpr(b, 'NOTE', 'NOTE', 60)}, ${readInput(b, 'TIME')})`);
            break;
          case 'boost_motorOnFor':
            lines.push(`${pad}boost_motor_on_for(${readMenuOrExpr(b, 'MOTOR_ID', 'MOTOR_ID', 'A')}, ${readInput(b, 'DURATION')})`);
            break;
          case 'boost_motorOnForRotation':
            lines.push(`${pad}boost_motor_on_for_rotation(${readMenuOrExpr(b, 'MOTOR_ID', 'MOTOR_ID', 'A')}, ${readInput(b, 'ROTATION')})`);
            break;
          case 'boost_motorOn':
            lines.push(`${pad}boost_motor_on(${readMenuOrExpr(b, 'MOTOR_ID', 'MOTOR_ID', 'A')})`);
            break;
          case 'boost_motorOff':
            lines.push(`${pad}boost_motor_off(${readMenuOrExpr(b, 'MOTOR_ID', 'MOTOR_ID', 'A')})`);
            break;
          case 'boost_setMotorPower':
            lines.push(`${pad}boost_set_motor_speed(${readMenuOrExpr(b, 'MOTOR_ID', 'MOTOR_ID', 'A')}, ${readInput(b, 'POWER')})`);
            break;
          case 'boost_setMotorDirection':
            lines.push(`${pad}boost_set_motor_direction(${readMenuOrExpr(b, 'MOTOR_ID', 'MOTOR_ID', 'A')}, ${readMenuOrExpr(b, 'MOTOR_DIRECTION', 'MOTOR_DIRECTION', 'this way')})`);
            break;
          case 'boost_setLightHue':
            lines.push(`${pad}boost_set_light_color(${readInput(b, 'HUE')})`);
            break;

          case 'sensing_askandwait':
            lines.push(`${pad}ask(${readInput(b, 'QUESTION')})`);
            break;
          case 'sensing_setdragmode':
            lines.push(`${pad}set_drag_mode(${JSON.stringify(readField(b, 'DRAG_MODE', 'draggable'))})`);
            break;
          case 'sensing_resettimer':
            lines.push(`${pad}reset_timer()`);
            break;

          case 'event_broadcast':
            lines.push(`${pad}broadcast(${readInput(b, 'BROADCAST_INPUT')})`);
            break;
          case 'event_broadcastandwait':
            lines.push(`${pad}broadcast_and_wait(${readInput(b, 'BROADCAST_INPUT')})`);
            break;

          case 'data_setvariableto': {
            const [vName, vId] = readFieldWithId(b, 'VARIABLE', 'var');
            lines.push(`${pad}${formatVarName(vName, vId)} = ${readInput(b, 'VALUE')}`);
            break;
          }
          case 'data_changevariableby': {
            const [vName, vId] = readFieldWithId(b, 'VARIABLE', 'var');
            lines.push(`${pad}${formatVarName(vName, vId)} += ${readInput(b, 'VALUE')}`);
            break;
          }
          case 'data_showvariable':
          case 'data_hidevariable': {
            const [vName, vId] = readFieldWithId(b, 'VARIABLE', 'var');
            const fn = b.opcode === 'data_showvariable' ? 'show_variable' : 'hide_variable';
            const arg = isLocalVar(vName, vId) ? `self.${sanitizeIdent(vName, 'var')}` : JSON.stringify(vName);
            lines.push(`${pad}${fn}(${arg})`);
            break;
          }
          case 'data_showlist':
          case 'data_hidelist': {
            const [listName, listId] = readFieldWithId(b, 'LIST', 'list');
            if (isLocalList(listName, listId) && !localListsWithOps.has(listName) && !emittedLocalListDecls.has(listName)) {
              lines.push(`${pad}local_list(${JSON.stringify(listName)})`);
              emittedLocalListDecls.add(listName);
            }
            const fn = b.opcode === 'data_showlist' ? 'show_list' : 'hide_list';
            lines.push(`${pad}${fn}(${JSON.stringify(listName)})`);
            break;
          }

          case 'data_addtolist': {
            const [listName, listId] = readFieldWithId(b, 'LIST', 'list');
            const fn = isLocalList(listName, listId) ? 'local_list_add' : 'list_add';
            lines.push(`${pad}${fn}(${JSON.stringify(listName)}, ${readInput(b, 'ITEM')})`);
            break;
          }
          case 'data_deleteoflist': {
            const [listName, listId] = readFieldWithId(b, 'LIST', 'list');
            const fn = isLocalList(listName, listId) ? 'local_list_delete' : 'list_delete';
            lines.push(`${pad}${fn}(${JSON.stringify(listName)}, ${readInput(b, 'INDEX')})`);
            break;
          }
          case 'data_deletealloflist': {
            const [listName, listId] = readFieldWithId(b, 'LIST', 'list');
            const fn = isLocalList(listName, listId) ? 'local_list_clear' : 'list_clear';
            lines.push(`${pad}${fn}(${JSON.stringify(listName)})`);
            break;
          }
          case 'data_insertatlist': {
            const [listName, listId] = readFieldWithId(b, 'LIST', 'list');
            const fn = isLocalList(listName, listId) ? 'local_list_insert' : 'list_insert';
            lines.push(`${pad}${fn}(${JSON.stringify(listName)}, ${readInput(b, 'INDEX')}, ${readInput(b, 'ITEM')})`);
            break;
          }
          case 'data_replaceitemoflist': {
            const [listName, listId] = readFieldWithId(b, 'LIST', 'list');
            if (canUsePythonicList(listName, listId, false)) {
              lines.push(`${pad}${formatListRef(listName, listId)}[${readInput(b, 'INDEX')}] = ${readInput(b, 'ITEM')}`);
            } else {
              const fn = isLocalList(listName, listId) ? 'local_list_replace' : 'list_replace';
              lines.push(`${pad}${fn}(${JSON.stringify(listName)}, ${readInput(b, 'INDEX')}, ${readInput(b, 'ITEM')})`);
            }
            break;
          }

          case 'procedures_call': {
            const mut = b.mutation || {};
            const fnName = procNameByCode.get(mut.proccode) || extractProcName(mut.proccode);
            let argIds = [];
            try {
              argIds = JSON.parse(mut.argumentids || '[]');
            } catch (_) {
              argIds = [];
            }
            const kinds = procArgKinds(mut.proccode);
            const callArgs = argIds.map((id, i) =>
              kinds[i] === '%b' && !(b.inputs && b.inputs[id] && b.inputs[id][1]) ? 'False' : readInput(b, id)
            );
            lines.push(`${pad}${fnName}(${callArgs.join(', ')})`);
            break;
          }

          case 'control_repeat': {
            const times = readInput(b, 'TIMES');
            const sub = b.inputs && b.inputs.SUBSTACK ? b.inputs.SUBSTACK[1] : null;
            const bodyLines = sub ? decompileChain(sub, indent + 1, visited) : [`${pad}    pass`];
            // Recognise the counter pattern the compiler emits for "for i in range(n)":
            //   set i to 0 / repeat n { ...; change i by 1 }  ->  for i in range(n): ...
            // Plain Scratch repeat loops that do NOT match this exact pattern emit "for _ in range(n):"
            // so they never shadow or overwrite a user's own "i" variable (common in 3D/list loops).
            const initLine = `${pad}i = 0`;
            const incLine = `${pad}    i += 1`;
            let loopVar = '_';
            if (
              lines.length > 0 &&
              lines[lines.length - 1] === initLine &&
              bodyLines.length > 1 &&
              bodyLines[bodyLines.length - 1] === incLine &&
              bodyLines.slice(0, -1).some((ln) => /(^|[^\w.])i(?!\w)/.test(ln.replace(/"(?:[^"\\]|\\.)*"/g, '""'))) &&
              !bodyLines.slice(0, -1).some((ln) => /^\s*i\s*(\+=|-=|\*=|\/=|=[^=])/.test(ln))
            ) {
              lines.pop();
              bodyLines.pop();
              loopVar = 'i';
            }
            lines.push(...formatCommentLines(currId, pad));
            lines.push(`${pad}for ${loopVar} in range(${times}):`);
            lines.push(...bodyLines);
            break;
          }
          case 'control_forever': {
            lines.push(`${pad}while True:`);
            const sub = b.inputs && b.inputs.SUBSTACK ? b.inputs.SUBSTACK[1] : null;
            lines.push(...(sub ? decompileChain(sub, indent + 1, visited) : [`${pad}    pass`]));
            break;
          }
          case 'control_repeat_until': {
            lines.push(`${pad}while not (${readCondition(b, 'CONDITION')}):`);
            const sub = b.inputs && b.inputs.SUBSTACK ? b.inputs.SUBSTACK[1] : null;
            lines.push(...(sub ? decompileChain(sub, indent + 1, visited) : [`${pad}    pass`]));
            break;
          }
          case 'control_if':
          case 'control_if_else':
            lines.push(...decompileIf(b, currId, indent, 'if', visited));
            break;

          default:
            markUnknown(b.opcode);
            lines.push(tr('dec_unknown_block_line', { pad: pad, opcode: b.opcode }));
        }
        if (
          b.opcode !== 'control_repeat' &&
          b.opcode !== 'control_if' &&
          b.opcode !== 'control_if_else' &&
          lines.length > stmtStart &&
          !unsupportedByRoot.has(currentRoot)
        ) {
          const cmLines = formatCommentLines(currId, pad);
          if (cmLines.length > 0) lines.splice(stmtStart, 0, ...cmLines);
        }
        currId = b.next;
      }
      return lines;
    }

    const usedFnNames = new Set(DSL_BUILTIN_NAMES);
    const allocFnName = (baseName) => {
      let candidate = baseName;
      let suffix = 2;
      while (usedFnNames.has(candidate)) {
        candidate = `${baseName}_${suffix++}`;
      }
      usedFnNames.add(candidate);
      return candidate;
    };

    // Pre-allocate unique Python names for every custom procedure so procedures_call
    // resolves colliding proccodes (e.g. "draw %s line" vs "draw %s tri") to the right def.
    const procNameByCode = new Map();
    for (const [, hat] of topBlocks) {
      if (hat.opcode !== 'procedures_definition') continue;
      const protoId = hat.inputs && hat.inputs.custom_block ? hat.inputs.custom_block[1] : null;
      const proto = protoId ? blocks[protoId] : null;
      const mut = (proto && proto.mutation) || {};
      if (mut.proccode && !procNameByCode.has(mut.proccode)) {
        procNameByCode.set(mut.proccode, allocFnName(extractProcName(mut.proccode)));
      }
    }

    for (const [rootId, hat] of topBlocks) {
      currentRoot = rootId;
      const partsMark = parts.length;
      emitScript(hat, rootId);
      if (unsupportedByRoot.has(rootId)) {
        parts.length = partsMark;
        parts.push(
          tr('dec_raw_script', { opcodes: unsupportedByRoot.get(rootId).join(', ') })
        );
      }
      currentRoot = null;
    }
    if (report) report.unsupported = unsupportedByRoot;
    return parts.join('\n');

    function emitScript(hat, rootId) {
      if (hat.opcode === 'procedures_definition') {
        const protoId = hat.inputs && hat.inputs.custom_block ? hat.inputs.custom_block[1] : null;
        const proto = protoId ? blocks[protoId] : null;
        const mut = (proto && proto.mutation) || {};
        const fnName = (mut.proccode && procNameByCode.get(mut.proccode)) || allocFnName(extractProcName(mut.proccode));
        let argNames = [];
        try {
          argNames = JSON.parse(mut.argumentnames || '[]').map((n) => sanitizeIdent(n, 'arg'));
        } catch (_) {
          argNames = [];
        }
        const isWarp = mut.warp === 'true' || mut.warp === true;
        const argKinds = procArgKinds(mut.proccode);
        const argDecls = argNames.map((n, i) => (argKinds[i] === '%b' ? `${n}: bool` : n)).join(', ');
        const cmLines = formatCommentLines(rootId, '');
        if (cmLines.length > 0) parts.push(cmLines.join('\n'));
        parts.push(isWarp ? `@warp\ndef ${fnName}(${argDecls}):` : `def ${fnName}(${argDecls}):`);
        const bodyLines = hat.next ? decompileChain(hat.next, 1) : ['    pass'];
        parts.push(bodyLines.join('\n') + '\n');
        return;
      }

      let dec = '@when_flag_clicked';
      let fnName = handlerIndex === 1 ? 'main' : `script_${handlerIndex}`;
      if (hat.opcode === 'event_whenflagclicked') {
        dec = '@when_flag_clicked';
      } else if (hat.opcode === 'event_whenkeypressed') {
        const key = readField(hat, 'KEY_OPTION', 'space');
        dec = `@when_key_pressed(${JSON.stringify(key)})`;
        fnName = `on_key_${sanitizeIdent(key)}`;
      } else if (hat.opcode === 'event_whenthisspriteclicked') {
        dec = '@when_this_sprite_clicked';
        fnName = 'on_sprite_clicked';
      } else if (hat.opcode === 'event_whenstageclicked') {
        dec = '@when_stage_clicked';
        fnName = 'on_stage_clicked';
      } else if (hat.opcode === 'event_whenbackdropswitchesto') {
        const bg = readField(hat, 'BACKDROP', 'backdrop1');
        dec = `@when_backdrop_switches(${JSON.stringify(bg)})`;
        fnName = `on_${sanitizeIdent(bg)}`;
      } else if (hat.opcode === 'event_whenbroadcastreceived') {
        const msg = readField(hat, 'BROADCAST_OPTION', 'message1');
        dec = `@when_message_received(${JSON.stringify(msg)})`;
        fnName = `on_${sanitizeIdent(msg)}`;
      } else if (hat.opcode === 'event_whengreaterthan') {
        const sensor = readField(hat, 'WHENGREATERTHANMENU', 'LOUDNESS').toLowerCase();
        const val = readInput(hat, 'VALUE');
        dec = `@when_greater_than(${JSON.stringify(sensor)}, ${val})`;
        fnName = `on_${sanitizeIdent(sensor)}_gt_${handlerIndex}`;
      } else if (hat.opcode === 'event_whentouchingobject') {
        const dest = readMenuOrExpr(hat, 'TOUCHINGOBJECTMENU', 'TOUCHINGOBJECTMENU', 'mouse');
        let destName = 'mouse';
        try {
          destName = String(JSON.parse(dest));
        } catch (_) {
          /* expression in a hat slot: keep default name */
        }
        dec = `@when_touching(${dest})`;
        fnName = `on_touching_${sanitizeIdent(destName)}`;
      } else if (hat.opcode === 'control_start_as_clone') {
        dec = '@when_cloned';
        fnName = `on_clone_${handlerIndex}`;
      } else if (hat.opcode === 'videoSensing_whenMotionGreaterThan') {
        const val = readInput(hat, 'REFERENCE');
        dec = `@when_video_motion_greater_than(${val})`;
        fnName = `on_video_motion_${handlerIndex}`;
      } else if (hat.opcode === 'makeymakey_whenMakeyKeyPressed') {
        const keyExpr = readMenuOrExpr(hat, 'KEY', 'KEY', 'SPACE');
        let keyName = 'space';
        try {
          keyName = String(JSON.parse(keyExpr));
        } catch (_) {}
        dec = `@when_makey_key_pressed(${keyExpr})`;
        fnName = `on_makey_${sanitizeIdent(keyName)}`;
      } else if (hat.opcode === 'makeymakey_whenCodePressed') {
        const seqExpr = readMenuOrExpr(hat, 'SEQUENCE', 'SEQUENCE', 'LEFT UP RIGHT');
        dec = `@when_makey_sequence_pressed(${seqExpr})`;
        fnName = `on_makey_seq_${handlerIndex}`;
      } else if (hat.opcode === 'wedo2_whenDistance') {
        dec = `@when_wedo_distance(${readMenuOrExpr(hat, 'OP', 'OP', '<')}, ${readInput(hat, 'REFERENCE')})`;
        fnName = `on_wedo_dist_${handlerIndex}`;
      } else if (hat.opcode === 'wedo2_whenTilted') {
        dec = `@when_wedo_tilted(${readMenuOrExpr(hat, 'TILT_DIRECTION_ANY', 'TILT_DIRECTION_ANY', 'any')})`;
        fnName = `on_wedo_tilt_${handlerIndex}`;
      } else if (hat.opcode === 'microbit_whenButtonPressed') {
        dec = `@when_microbit_button_pressed(${readMenuOrExpr(hat, 'BTN', 'buttons', 'A')})`;
        fnName = `on_mb_btn_${handlerIndex}`;
      } else if (hat.opcode === 'microbit_whenGesture') {
        dec = `@when_microbit_gesture(${readMenuOrExpr(hat, 'GESTURE', 'gestures', 'moved')})`;
        fnName = `on_mb_gest_${handlerIndex}`;
      } else if (hat.opcode === 'microbit_whenTilted') {
        dec = `@when_microbit_tilted(${readMenuOrExpr(hat, 'DIRECTION', 'tiltDirectionAny', 'any')})`;
        fnName = `on_mb_tilt_${handlerIndex}`;
      } else if (hat.opcode === 'microbit_whenPinConnected') {
        dec = `@when_microbit_pin_connected(${readMenuOrExpr(hat, 'PIN', 'touchPins', '0')})`;
        fnName = `on_mb_pin_${handlerIndex}`;
      } else if (hat.opcode === 'ev3_whenButtonPressed') {
        dec = `@when_ev3_button_pressed(${mapMenuLiteral(readMenuOrExpr(hat, 'PORT', 'sensorPorts', '0'), EV3_ID_TO_SENSOR_PORT)})`;
        fnName = `on_ev3_btn_${handlerIndex}`;
      } else if (hat.opcode === 'ev3_whenDistanceLessThan') {
        dec = `@when_ev3_distance_less_than(${readInput(hat, 'DISTANCE')})`;
        fnName = `on_ev3_dist_${handlerIndex}`;
      } else if (hat.opcode === 'ev3_whenBrightnessLessThan') {
        dec = `@when_ev3_brightness_less_than(${readInput(hat, 'DISTANCE')})`;
        fnName = `on_ev3_bright_${handlerIndex}`;
      } else if (hat.opcode === 'boost_whenColor') {
        dec = `@when_boost_color(${readMenuOrExpr(hat, 'COLOR', 'COLOR', 'any')})`;
        fnName = `on_boost_color_${handlerIndex}`;
      } else if (hat.opcode === 'boost_whenTilted') {
        dec = `@when_boost_tilted(${readMenuOrExpr(hat, 'TILT_DIRECTION_ANY', 'TILT_DIRECTION_ANY', 'any')})`;
        fnName = `on_boost_tilt_${handlerIndex}`;
      } else if (hat.opcode === 'gdxfor_whenGesture') {
        dec = `@when_gdx_gesture(${readMenuOrExpr(hat, 'GESTURE', 'gestureOptions', 'shaken')})`;
        fnName = `on_gdx_gest_${handlerIndex}`;
      } else if (hat.opcode === 'gdxfor_whenForcePushedOrPulled') {
        dec = `@when_gdx_force(${readMenuOrExpr(hat, 'PUSH_PULL', 'pushPullOptions', 'pushed')})`;
        fnName = `on_gdx_force_${handlerIndex}`;
      } else if (hat.opcode === 'gdxfor_whenTilted') {
        dec = `@when_gdx_tilted(${readMenuOrExpr(hat, 'TILT', 'tiltAnyOptions', 'any')})`;
        fnName = `on_gdx_tilt_${handlerIndex}`;
      } else {
        // Not a hat the DSL knows (unknown event hat or a loose block stack): keep it verbatim on recompile
        markUnknown(hat.opcode);
        return;
      }

      handlerIndex++;
      fnName = allocFnName(fnName);
      const hatCmLines = formatCommentLines(rootId, '');
      if (hatCmLines.length > 0) parts.push(hatCmLines.join('\n'));
      parts.push(`${dec}\ndef ${fnName}():`);
      const bodyLines = hat.next ? decompileChain(hat.next, 1) : ['    pass'];
      parts.push(bodyLines.join('\n') + '\n');
    }
  }

  // Human-readable label for each Scratch block in the page language (for educational block tree inspection).
  // The historical name formatBlockUk is kept for compatibility; formatBlock is the same function.
  function formatBlockUk(blockId, blocks) {
    const b = blocks[blockId];
    if (!b) return { label: tr('blk_unknown'), category: 'motion' };
    const { readField, readInput, readMenuOrExpr, readNumMenuOrExpr } = createBlockReader(blocks);

    let category = 'motion';
    if (b.opcode.startsWith('event_')) category = 'events';
    else if (b.opcode.startsWith('looks_')) category = 'looks';
    else if (b.opcode.startsWith('sound_')) category = 'sound';
    else if (b.opcode.startsWith('pen_')) category = 'pen';
    else if (b.opcode.startsWith('music_') || b.opcode === 'note') category = 'music';
    else if (b.opcode.startsWith('text2speech_')) category = 'text2speech';
    else if (b.opcode.startsWith('translate_')) category = 'translate';
    else if (b.opcode.startsWith('videoSensing_')) category = 'videoSensing';
    else if (b.opcode.startsWith('makeymakey_')) category = 'makeymakey';
    else if (b.opcode.startsWith('wedo2_')) category = 'wedo2';
    else if (b.opcode.startsWith('microbit_') || b.opcode === 'matrix') category = 'microbit';
    else if (b.opcode.startsWith('ev3_')) category = 'ev3';
    else if (b.opcode.startsWith('boost_')) category = 'boost';
    else if (b.opcode.startsWith('gdxfor_')) category = 'gdxfor';
    else if (b.opcode.startsWith('control_')) category = 'control';
    else if (b.opcode.startsWith('sensing_')) category = 'sensing';
    else if (b.opcode.startsWith('operator_')) category = 'operators';
    else if (b.opcode.startsWith('data_')) category = 'data';
    else if (b.opcode.startsWith('procedures_')) category = 'custom';

    let label = b.opcode;
    switch (b.opcode) {
      case 'event_whenflagclicked':
        label = tr('blk_when_flag');
        break;
      case 'event_whenkeypressed':
        label = tr('blk_when_key', { key: readField(b, 'KEY_OPTION', 'space') });
        break;
      case 'event_whenthisspriteclicked':
        label = tr('blk_when_sprite_clicked');
        break;
      case 'event_whenstageclicked':
        label = tr('blk_when_stage_clicked');
        break;
      case 'event_whenbackdropswitchesto':
        label = tr('blk_when_backdrop', { backdrop: readField(b, 'BACKDROP', 'backdrop1') });
        break;
      case 'event_whenbroadcastreceived':
        label = tr('blk_when_broadcast', { message: readField(b, 'BROADCAST_OPTION', 'message1') });
        break;
      case 'event_whengreaterthan':
        label = tr('blk_when_greater', { sensor: readField(b, 'WHENGREATERTHANMENU', 'LOUDNESS').toLowerCase(), value: readInput(b, 'VALUE') });
        break;
      case 'event_broadcast':
        label = tr('blk_broadcast', { message: readInput(b, 'BROADCAST_INPUT') });
        break;
      case 'event_broadcastandwait':
        label = tr('blk_broadcast_wait', { message: readInput(b, 'BROADCAST_INPUT') });
        break;
      case 'control_start_as_clone':
        label = tr('blk_when_clone');
        break;
      case 'event_whentouchingobject':
        label = tr('blk_when_touching', { object: readMenuOrExpr(b, 'TOUCHINGOBJECTMENU', 'TOUCHINGOBJECTMENU', 'mouse') });
        break;
      case 'music_playDrumForBeats':
        label = tr('blk_drum', { drum: readNumMenuOrExpr(b, 'DRUM', 'DRUM', 1), beats: readInput(b, 'BEATS') });
        break;
      case 'music_restForBeats':
        label = tr('blk_rest', { beats: readInput(b, 'BEATS') });
        break;
      case 'music_playNoteForBeats':
        label = tr('blk_note', { note: readNumMenuOrExpr(b, 'NOTE', 'NOTE', 60), beats: readInput(b, 'BEATS') });
        break;
      case 'music_setInstrument':
        label = tr('blk_instrument', { instrument: readNumMenuOrExpr(b, 'INSTRUMENT', 'INSTRUMENT', 1) });
        break;
      case 'music_setTempo':
        label = tr('blk_set_tempo', { tempo: readInput(b, 'TEMPO') });
        break;
      case 'music_changeTempo':
        label = tr('blk_change_tempo', { tempo: readInput(b, 'TEMPO') });
        break;
      case 'music_getTempo':
        label = tr('blk_tempo');
        break;
      case 'text2speech_speakAndWait':
        label = tr('blk_speak', { words: readInput(b, 'WORDS') });
        break;
      case 'text2speech_setVoice':
        label = tr('blk_set_voice', { voice: readMenuOrExpr(b, 'VOICES', 'voices', 'ALTO') });
        break;
      case 'text2speech_setLanguage':
        label = tr('blk_set_language', { language: readMenuOrExpr(b, 'LANGUAGE', 'languages', 'en') });
        break;
      case 'translate_getTranslate':
        label = tr('blk_translate', { words: readInput(b, 'WORDS'), language: readMenuOrExpr(b, 'LANGUAGE', 'languages', 'en') });
        break;
      case 'translate_getViewerLanguage':
        label = tr('blk_viewer_language');
        break;
      case 'videoSensing_whenMotionGreaterThan':
        label = tr('blk_when_video_motion', { value: readInput(b, 'REFERENCE') });
        break;
      case 'videoSensing_videoOn':
        label = tr('blk_video_on', { attribute: readMenuOrExpr(b, 'ATTRIBUTE', 'ATTRIBUTE', 'motion'), subject: readMenuOrExpr(b, 'SUBJECT', 'SUBJECT', 'this sprite') });
        break;
      case 'videoSensing_videoToggle':
        label = tr('blk_video_toggle', { state: readMenuOrExpr(b, 'VIDEO_STATE', 'VIDEO_STATE', 'on') });
        break;
      case 'videoSensing_setVideoTransparency':
        label = tr('blk_video_transparency', { value: readInput(b, 'TRANSPARENCY') });
        break;
      case 'makeymakey_whenMakeyKeyPressed':
        label = tr('blk_when_makey_key', { key: readMenuOrExpr(b, 'KEY', 'KEY', 'SPACE') });
        break;
      case 'makeymakey_whenCodePressed':
        label = tr('blk_when_makey_sequence', { sequence: readMenuOrExpr(b, 'SEQUENCE', 'SEQUENCE', 'LEFT UP RIGHT') });
        break;
      case 'wedo2_motorOnFor':
        label = tr('blk_wedo_motor_on_for', { motor: readMenuOrExpr(b, 'MOTOR_ID', 'MOTOR_ID', 'motor'), secs: readInput(b, 'DURATION') });
        break;
      case 'wedo2_motorOn':
        label = tr('blk_wedo_motor_on', { motor: readMenuOrExpr(b, 'MOTOR_ID', 'MOTOR_ID', 'motor') });
        break;
      case 'wedo2_motorOff':
        label = tr('blk_wedo_motor_off', { motor: readMenuOrExpr(b, 'MOTOR_ID', 'MOTOR_ID', 'motor') });
        break;
      case 'wedo2_startMotorPower':
        label = tr('blk_wedo_motor_power', { motor: readMenuOrExpr(b, 'MOTOR_ID', 'MOTOR_ID', 'motor'), power: readInput(b, 'POWER') });
        break;
      case 'wedo2_setMotorDirection':
        label = tr('blk_wedo_motor_dir', { motor: readMenuOrExpr(b, 'MOTOR_ID', 'MOTOR_ID', 'motor'), dir: readMenuOrExpr(b, 'MOTOR_DIRECTION', 'MOTOR_DIRECTION', 'this way') });
        break;
      case 'wedo2_setLightHue':
        label = tr('blk_wedo_light', { hue: readInput(b, 'HUE') });
        break;
      case 'wedo2_whenDistance':
        label = tr('blk_wedo_when_dist', { op: readMenuOrExpr(b, 'OP', 'OP', '<'), value: readInput(b, 'REFERENCE') });
        break;
      case 'wedo2_whenTilted':
        label = tr('blk_wedo_when_tilted', { dir: readMenuOrExpr(b, 'TILT_DIRECTION_ANY', 'TILT_DIRECTION_ANY', 'any') });
        break;
      case 'wedo2_getDistance':
        label = tr('blk_wedo_dist');
        break;
      case 'wedo2_isTilted':
        label = tr('blk_wedo_tilted', { dir: readMenuOrExpr(b, 'TILT_DIRECTION_ANY', 'TILT_DIRECTION_ANY', 'any') });
        break;
      case 'wedo2_getTiltAngle':
        label = tr('blk_wedo_tilt_angle', { dir: readMenuOrExpr(b, 'TILT_DIRECTION', 'TILT_DIRECTION', 'up') });
        break;
      case 'microbit_whenButtonPressed':
        label = tr('blk_mb_when_btn', { btn: readMenuOrExpr(b, 'BTN', 'buttons', 'A') });
        break;
      case 'microbit_isButtonPressed':
        label = tr('blk_mb_btn', { btn: readMenuOrExpr(b, 'BTN', 'buttons', 'A') });
        break;
      case 'microbit_whenGesture':
        label = tr('blk_mb_when_gest', { gesture: readMenuOrExpr(b, 'GESTURE', 'gestures', 'moved') });
        break;
      case 'microbit_displaySymbol':
        label = tr('blk_mb_display', { matrix: readMenuOrExpr(b, 'MATRIX', 'MATRIX', '0101011111111110111000100') });
        break;
      case 'microbit_displayText':
        label = tr('blk_mb_display_text', { text: readInput(b, 'TEXT') });
        break;
      case 'microbit_displayClear':
        label = tr('blk_mb_clear');
        break;
      case 'microbit_whenTilted':
        label = tr('blk_mb_when_tilted', { dir: readMenuOrExpr(b, 'DIRECTION', 'tiltDirectionAny', 'any') });
        break;
      case 'microbit_isTilted':
        label = tr('blk_mb_tilted', { dir: readMenuOrExpr(b, 'DIRECTION', 'tiltDirectionAny', 'any') });
        break;
      case 'microbit_getTiltAngle':
        label = tr('blk_mb_tilt_angle', { dir: readMenuOrExpr(b, 'DIRECTION', 'tiltDirection', 'front') });
        break;
      case 'microbit_whenPinConnected':
        label = tr('blk_mb_when_pin', { pin: readMenuOrExpr(b, 'PIN', 'touchPins', '0') });
        break;
      case 'ev3_motorTurnClockwise':
        label = tr('blk_ev3_motor_cw', { port: mapMenuLiteral(readMenuOrExpr(b, 'PORT', 'motorPorts', '0'), EV3_ID_TO_MOTOR_PORT), secs: readInput(b, 'TIME') });
        break;
      case 'ev3_motorTurnCounterClockwise':
        label = tr('blk_ev3_motor_ccw', { port: mapMenuLiteral(readMenuOrExpr(b, 'PORT', 'motorPorts', '0'), EV3_ID_TO_MOTOR_PORT), secs: readInput(b, 'TIME') });
        break;
      case 'ev3_motorSetPower':
        label = tr('blk_ev3_motor_power', { port: mapMenuLiteral(readMenuOrExpr(b, 'PORT', 'motorPorts', '0'), EV3_ID_TO_MOTOR_PORT), power: readInput(b, 'POWER') });
        break;
      case 'ev3_getMotorPosition':
        label = tr('blk_ev3_motor_pos', { port: mapMenuLiteral(readMenuOrExpr(b, 'PORT', 'motorPorts', '0'), EV3_ID_TO_MOTOR_PORT) });
        break;
      case 'ev3_whenButtonPressed':
        label = tr('blk_ev3_when_btn', { port: mapMenuLiteral(readMenuOrExpr(b, 'PORT', 'sensorPorts', '0'), EV3_ID_TO_SENSOR_PORT) });
        break;
      case 'ev3_whenDistanceLessThan':
        label = tr('blk_ev3_when_dist', { value: readInput(b, 'DISTANCE') });
        break;
      case 'ev3_whenBrightnessLessThan':
        label = tr('blk_ev3_when_bright', { value: readInput(b, 'DISTANCE') });
        break;
      case 'ev3_buttonPressed':
        label = tr('blk_ev3_btn', { port: mapMenuLiteral(readMenuOrExpr(b, 'PORT', 'sensorPorts', '0'), EV3_ID_TO_SENSOR_PORT) });
        break;
      case 'ev3_getDistance':
        label = tr('blk_ev3_dist');
        break;
      case 'ev3_getBrightness':
        label = tr('blk_ev3_bright');
        break;
      case 'ev3_beep':
        label = tr('blk_ev3_beep', { note: readNumMenuOrExpr(b, 'NOTE', 'NOTE', 60), secs: readInput(b, 'TIME') });
        break;
      case 'boost_motorOnFor':
        label = tr('blk_boost_motor_on_for', { motor: readMenuOrExpr(b, 'MOTOR_ID', 'MOTOR_ID', 'A'), secs: readInput(b, 'DURATION') });
        break;
      case 'boost_motorOnForRotation':
        label = tr('blk_boost_motor_rot', { motor: readMenuOrExpr(b, 'MOTOR_ID', 'MOTOR_ID', 'A'), rot: readInput(b, 'ROTATION') });
        break;
      case 'boost_motorOn':
        label = tr('blk_boost_motor_on', { motor: readMenuOrExpr(b, 'MOTOR_ID', 'MOTOR_ID', 'A') });
        break;
      case 'boost_motorOff':
        label = tr('blk_boost_motor_off', { motor: readMenuOrExpr(b, 'MOTOR_ID', 'MOTOR_ID', 'A') });
        break;
      case 'boost_setMotorPower':
        label = tr('blk_boost_motor_speed', { motor: readMenuOrExpr(b, 'MOTOR_ID', 'MOTOR_ID', 'A'), power: readInput(b, 'POWER') });
        break;
      case 'boost_setMotorDirection':
        label = tr('blk_boost_motor_dir', { motor: readMenuOrExpr(b, 'MOTOR_ID', 'MOTOR_ID', 'A'), dir: readMenuOrExpr(b, 'MOTOR_DIRECTION', 'MOTOR_DIRECTION', 'this way') });
        break;
      case 'boost_getMotorPosition':
        label = tr('blk_boost_motor_pos', { motor: readMenuOrExpr(b, 'MOTOR_REPORTER_ID', 'MOTOR_REPORTER_ID', 'A') });
        break;
      case 'boost_whenColor':
        label = tr('blk_boost_when_color', { color: readMenuOrExpr(b, 'COLOR', 'COLOR', 'any') });
        break;
      case 'boost_seeingColor':
        label = tr('blk_boost_color', { color: readMenuOrExpr(b, 'COLOR', 'COLOR', 'any') });
        break;
      case 'boost_whenTilted':
        label = tr('blk_boost_when_tilted', { dir: readMenuOrExpr(b, 'TILT_DIRECTION_ANY', 'TILT_DIRECTION_ANY', 'any') });
        break;
      case 'boost_getTiltAngle':
        label = tr('blk_boost_tilt_angle', { dir: readMenuOrExpr(b, 'TILT_DIRECTION', 'TILT_DIRECTION', 'up') });
        break;
      case 'boost_setLightHue':
        label = tr('blk_boost_light', { hue: readInput(b, 'HUE') });
        break;
      case 'gdxfor_whenGesture':
        label = tr('blk_gdx_when_gest', { gesture: readMenuOrExpr(b, 'GESTURE', 'gestureOptions', 'shaken') });
        break;
      case 'gdxfor_whenForcePushedOrPulled':
        label = tr('blk_gdx_when_force', { op: readMenuOrExpr(b, 'PUSH_PULL', 'pushPullOptions', 'pushed') });
        break;
      case 'gdxfor_getForce':
        label = tr('blk_gdx_force');
        break;
      case 'gdxfor_whenTilted':
        label = tr('blk_gdx_when_tilted', { dir: readMenuOrExpr(b, 'TILT', 'tiltAnyOptions', 'any') });
        break;
      case 'gdxfor_isTilted':
        label = tr('blk_gdx_tilted', { dir: readMenuOrExpr(b, 'TILT', 'tiltAnyOptions', 'any') });
        break;
      case 'gdxfor_getTilt':
        label = tr('blk_gdx_tilt_angle', { dir: readMenuOrExpr(b, 'TILT', 'tiltOptions', 'front') });
        break;
      case 'gdxfor_isFreeFalling':
        label = tr('blk_gdx_falling');
        break;
      case 'gdxfor_getSpinSpeed':
        label = tr('blk_gdx_spin', { axis: readMenuOrExpr(b, 'DIRECTION', 'axisOptions', 'x') });
        break;
      case 'gdxfor_getAcceleration':
        label = tr('blk_gdx_accel', { axis: readMenuOrExpr(b, 'DIRECTION', 'axisOptions', 'x') });
        break;
      case 'procedures_definition': {
        const protoId = b.inputs && b.inputs.custom_block ? b.inputs.custom_block[1] : null;
        const proto = protoId ? blocks[protoId] : null;
        const mut = (proto && proto.mutation) || {};
        label = tr('blk_define', { proccode: mut.proccode || tr('blk_block') });
        break;
      }
      case 'procedures_call': {
        const mut = b.mutation || {};
        const fnName = extractProcName(mut.proccode);
        let argIds = [];
        try { argIds = JSON.parse(mut.argumentids || '[]'); } catch (_) {}
        const args = argIds.map((id) => readInput(b, id));
        label = tr('blk_call', { name: fnName, args: args.join(', ') });
        break;
      }
      case 'motion_movesteps':
        label = tr('blk_move', { steps: readInput(b, 'STEPS') });
        break;
      case 'motion_turnright':
        label = tr('blk_turn_right', { degrees: readInput(b, 'DEGREES') });
        break;
      case 'motion_turnleft':
        label = tr('blk_turn_left', { degrees: readInput(b, 'DEGREES') });
        break;
      case 'motion_gotoxy':
        label = tr('blk_goto_xy', { x: readInput(b, 'X'), y: readInput(b, 'Y') });
        break;
      case 'motion_goto':
        label = tr('blk_goto', { target: readMenuOrExpr(b, 'TO', 'TO', 'random') });
        break;
      case 'motion_glidesecstoxy':
        label = tr('blk_glide_xy', { secs: readInput(b, 'SECS'), x: readInput(b, 'X'), y: readInput(b, 'Y') });
        break;
      case 'motion_glideto':
        label = tr('blk_glide_to', { secs: readInput(b, 'SECS'), target: readMenuOrExpr(b, 'TO', 'TO', 'random') });
        break;
      case 'motion_setx':
        label = tr('blk_set_x', { x: readInput(b, 'X') });
        break;
      case 'motion_sety':
        label = tr('blk_set_y', { y: readInput(b, 'Y') });
        break;
      case 'motion_changexby':
        label = tr('blk_change_x', { dx: readInput(b, 'DX') });
        break;
      case 'motion_changeyby':
        label = tr('blk_change_y', { dy: readInput(b, 'DY') });
        break;
      case 'motion_pointindirection':
        label = tr('blk_point_direction', { direction: readInput(b, 'DIRECTION') });
        break;
      case 'motion_pointtowards':
        label = tr('blk_point_towards', { target: readMenuOrExpr(b, 'TOWARDS', 'TOWARDS', 'mouse') });
        break;
      case 'motion_ifonedgebounce':
        label = tr('blk_bounce');
        break;
      case 'motion_setrotationstyle':
        label = tr('blk_rotation_style', { style: readField(b, 'STYLE', 'all around') });
        break;
      case 'looks_switchbackdropto':
        label = tr('blk_switch_backdrop', { backdrop: readMenuOrExpr(b, 'BACKDROP', 'BACKDROP', 'backdrop1') });
        break;
      case 'looks_switchbackdroptoandwait':
        label = tr('blk_switch_backdrop_wait', { backdrop: readMenuOrExpr(b, 'BACKDROP', 'BACKDROP', 'backdrop1') });
        break;
      case 'looks_nextbackdrop':
        label = tr('blk_next_backdrop');
        break;
      case 'looks_gotofrontback':
        label = readField(b, 'FRONT_BACK', 'front') === 'back' ? tr('blk_go_back') : tr('blk_go_front');
        break;
      case 'looks_goforwardbackwardlayers': {
        const dir = readField(b, 'FORWARD_BACKWARD', 'forward') === 'backward' ? tr('blk_dir_backward') : tr('blk_dir_forward');
        label = tr('blk_layers', { dir: dir, num: readInput(b, 'NUM') });
        break;
      }
      case 'looks_switchcostumeto':
        label = tr('blk_switch_costume', { costume: readMenuOrExpr(b, 'COSTUME', 'COSTUME', 'costume1') });
        break;
      case 'looks_nextcostume':
        label = tr('blk_next_costume');
        break;
      case 'looks_sayforsecs':
        label = tr('blk_say_for', { message: readInput(b, 'MESSAGE'), secs: readInput(b, 'SECS') });
        break;
      case 'looks_say':
        label = tr('blk_say', { message: readInput(b, 'MESSAGE') });
        break;
      case 'looks_thinkforsecs':
        label = tr('blk_think_for', { message: readInput(b, 'MESSAGE'), secs: readInput(b, 'SECS') });
        break;
      case 'looks_think':
        label = tr('blk_think', { message: readInput(b, 'MESSAGE') });
        break;
      case 'looks_show':
        label = tr('blk_show');
        break;
      case 'looks_hide':
        label = tr('blk_hide');
        break;
      case 'looks_setsizeto':
        label = tr('blk_set_size', { size: readInput(b, 'SIZE') });
        break;
      case 'looks_changesizeby':
        label = tr('blk_change_size', { change: readInput(b, 'CHANGE') });
        break;
      case 'looks_seteffectto':
        label = tr('blk_set_effect', { effect: readField(b, 'EFFECT', 'COLOR').toLowerCase(), value: readInput(b, 'VALUE') });
        break;
      case 'looks_changeeffectby':
        label = tr('blk_change_effect', { effect: readField(b, 'EFFECT', 'COLOR').toLowerCase(), change: readInput(b, 'CHANGE') });
        break;
      case 'looks_cleargraphiceffects':
        label = tr('blk_clear_effects');
        break;
      case 'sound_play':
        label = tr('blk_play_sound', { sound: readMenuOrExpr(b, 'SOUND_MENU', 'SOUND_MENU', 'pop') });
        break;
      case 'sound_playuntildone':
        label = tr('blk_play_sound_wait', { sound: readMenuOrExpr(b, 'SOUND_MENU', 'SOUND_MENU', 'pop') });
        break;
      case 'sound_stopallsounds':
        label = tr('blk_stop_sounds');
        break;
      case 'sound_setvolumeto':
        label = tr('blk_set_volume', { volume: readInput(b, 'VOLUME') });
        break;
      case 'sound_changevolumeby':
        label = tr('blk_change_volume', { volume: readInput(b, 'VOLUME') });
        break;
      case 'sound_seteffectto':
        label = tr('blk_set_sound_effect', { effect: readField(b, 'EFFECT', 'PITCH').toLowerCase(), value: readInput(b, 'VALUE') });
        break;
      case 'sound_changeeffectby':
        label = tr('blk_change_sound_effect', { effect: readField(b, 'EFFECT', 'PITCH').toLowerCase(), value: readInput(b, 'VALUE') });
        break;
      case 'sound_cleareffects':
        label = tr('blk_clear_sound_effects');
        break;
      case 'pen_clear':
        label = tr('blk_pen_clear');
        break;
      case 'pen_stamp':
        label = tr('blk_pen_stamp');
        break;
      case 'pen_penDown':
        label = tr('blk_pen_down');
        break;
      case 'pen_penUp':
        label = tr('blk_pen_up');
        break;
      case 'pen_setPenColorToColor':
        label = tr('blk_pen_color', { color: readInput(b, 'COLOR') });
        break;
      case 'pen_setPenColorParamTo':
        label = tr('blk_set_pen_param', { param: readMenuOrExpr(b, 'COLOR_PARAM', 'colorParam', 'color'), value: readInput(b, 'VALUE') });
        break;
      case 'pen_changePenColorParamBy':
        label = tr('blk_change_pen_param', { param: readMenuOrExpr(b, 'COLOR_PARAM', 'colorParam', 'color'), value: readInput(b, 'VALUE') });
        break;
      case 'pen_setPenSizeTo':
        label = tr('blk_set_pen_size', { size: readInput(b, 'SIZE') });
        break;
      case 'pen_changePenSizeBy':
        label = tr('blk_change_pen_size', { size: readInput(b, 'SIZE') });
        break;
      case 'control_wait':
        label = tr('blk_wait', { secs: readInput(b, 'DURATION') });
        break;
      case 'control_wait_until':
        label = tr('blk_wait_until', { condition: readInput(b, 'CONDITION') });
        break;
      case 'control_repeat':
        label = tr('blk_repeat', { times: readInput(b, 'TIMES') });
        break;
      case 'control_forever':
        label = tr('blk_forever');
        break;
      case 'control_repeat_until':
        label = tr('blk_repeat_until', { condition: readInput(b, 'CONDITION') });
        break;
      case 'control_if':
        label = tr('blk_if', { condition: readInput(b, 'CONDITION') });
        break;
      case 'control_if_else':
        label = tr('blk_if_else', { condition: readInput(b, 'CONDITION') });
        break;
      case 'control_stop':
        label = tr('blk_stop', { option: readField(b, 'STOP_OPTION', 'all') });
        break;
      case 'control_create_clone_of':
        label = tr('blk_create_clone', { target: readMenuOrExpr(b, 'CLONE_OPTION', 'CLONE_OPTION', 'myself') });
        break;
      case 'control_delete_this_clone':
        label = tr('blk_delete_clone');
        break;
      case 'sensing_askandwait':
        label = tr('blk_ask', { question: readInput(b, 'QUESTION') });
        break;
      case 'sensing_setdragmode': {
        const mode = readField(b, 'DRAG_MODE', 'draggable');
        label = tr('blk_drag_mode', { mode: mode === 'not draggable' ? tr('blk_not_draggable') : tr('blk_draggable') });
        break;
      }
      case 'sensing_resettimer':
        label = tr('blk_reset_timer');
        break;
      case 'data_setvariableto':
        label = tr('blk_set_var', { var: readField(b, 'VARIABLE', 'var'), value: readInput(b, 'VALUE') });
        break;
      case 'data_changevariableby':
        label = tr('blk_change_var', { var: readField(b, 'VARIABLE', 'var'), value: readInput(b, 'VALUE') });
        break;
      case 'data_showvariable':
        label = tr('blk_show_var', { var: readField(b, 'VARIABLE', 'var') });
        break;
      case 'data_hidevariable':
        label = tr('blk_hide_var', { var: readField(b, 'VARIABLE', 'var') });
        break;
      case 'data_showlist':
        label = tr('blk_show_list', { list: readField(b, 'LIST', 'list') });
        break;
      case 'data_hidelist':
        label = tr('blk_hide_list', { list: readField(b, 'LIST', 'list') });
        break;
      case 'data_addtolist':
        label = tr('blk_list_add', { item: readInput(b, 'ITEM'), list: readField(b, 'LIST', 'list') });
        break;
      case 'data_deleteoflist':
        label = tr('blk_list_delete', { index: readInput(b, 'INDEX'), list: readField(b, 'LIST', 'list') });
        break;
      case 'data_deletealloflist':
        label = tr('blk_list_clear', { list: readField(b, 'LIST', 'list') });
        break;
      case 'data_insertatlist':
        label = tr('blk_list_insert', { item: readInput(b, 'ITEM'), index: readInput(b, 'INDEX'), list: readField(b, 'LIST', 'list') });
        break;
      case 'data_replaceitemoflist':
        label = tr('blk_list_replace', { index: readInput(b, 'INDEX'), list: readField(b, 'LIST', 'list'), item: readInput(b, 'ITEM') });
        break;
    }

    return { label, opcode: b.opcode, category, line: b._line || null };
  }

  const api = { decompileTarget, formatBlockUk, formatBlock: formatBlockUk, extractProcName, sanitizeIdent };
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    global.PyScratchDecompiler = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
