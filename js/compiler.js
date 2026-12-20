/**
 * compiler.js
 * Compiles the Scratch-Python DSL into Scratch 3.0 project.json blocks, variables, lists,
 * broadcasts, custom procedures (My Blocks), and extensions.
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

  // Negate a numeric literal's source text without producing "--2.0" (which Scratch would read as NaN -> 0).
  function negateRaw(raw) {
    const t = String(raw);
    return t.startsWith('-') ? t.slice(1) : '-' + t;
  }

  class CompileError extends Error {
    constructor(message, line, col) {
      super(message);
      this.name = 'CompileError';
      this.line = line;
      this.col = col === undefined ? null : col;
    }
  }

  const KEYWORDS = new Set([
    'def', 'for', 'in', 'while', 'if', 'elif', 'else', 'pass',
    'and', 'or', 'not', 'True', 'False'
  ]);

  const MATH_OP_ALIASES = {
    abs: 'abs',
    floor: 'floor',
    ceil: 'ceiling',
    ceiling: 'ceiling',
    sqrt: 'sqrt',
    sin: 'sin',
    cos: 'cos',
    tan: 'tan',
    asin: 'asin',
    acos: 'acos',
    atan: 'atan',
    ln: 'ln',
    log: 'log',
    exp: 'e ^',
    pow10: '10 ^'
  };

  // --- Whitelists of Scratch field values (checked at compile time) ---
  const KEY_OPTIONS = new Set([
    'space', 'up arrow', 'down arrow', 'left arrow', 'right arrow', 'enter', 'any',
    ...'abcdefghijklmnopqrstuvwxyz0123456789-=,./;\'[]\\`'.split('')
  ]);
  const FIELD_WHITELISTS = {
    looksEffect: { label: 'wl_looksEffect', values: ['COLOR', 'FISHEYE', 'WHIRL', 'PIXELATE', 'MOSAIC', 'BRIGHTNESS', 'GHOST'] },
    soundEffect: { label: 'wl_soundEffect', values: ['PITCH', 'PAN'] },
    rotationStyle: { label: 'wl_rotationStyle', values: ['left-right', "don't rotate", 'all around'] },
    dragMode: { label: 'wl_dragMode', values: ['draggable', 'not draggable'] },
    stopOption: { label: 'wl_stopOption', values: ['all', 'this script', 'other scripts in sprite', 'other scripts in stage'] },
    mathOp: {
      label: 'wl_mathOp',
      values: ['abs', 'floor', 'ceiling', 'sqrt', 'sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'ln', 'log', 'e ^', '10 ^']
    },
    currentMenu: { label: 'wl_currentMenu', values: ['YEAR', 'MONTH', 'DATE', 'DAYOFWEEK', 'HOUR', 'MINUTE', 'SECOND'] },
    greaterThan: { label: 'wl_greaterThan', values: ['LOUDNESS', 'TIMER'] },
    ttsVoice: { label: 'wl_ttsVoice', values: ['ALTO', 'TENOR', 'SQUEAK', 'GIANT', 'KITTEN'] },
    videoAttribute: { label: 'wl_videoAttribute', values: ['motion', 'direction'] },
    videoSubject: { label: 'wl_videoSubject', values: ['this sprite', 'Stage'] },
    videoState: { label: 'wl_videoState', values: ['on', 'off', 'on-flipped'] },
    makeyKey: { label: 'wl_makeyKey', values: ['SPACE', 'UP', 'DOWN', 'RIGHT', 'LEFT', 'w', 'a', 's', 'd', 'f', 'g'] },
    makeySequence: {
      label: 'wl_makeySequence',
      values: [
        'LEFT UP RIGHT', 'RIGHT UP LEFT', 'LEFT RIGHT', 'RIGHT LEFT', 'UP DOWN', 'DOWN UP',
        'UP RIGHT DOWN LEFT', 'UP LEFT DOWN RIGHT', 'UP UP DOWN DOWN LEFT RIGHT LEFT RIGHT'
      ]
    },
    wedoMotor: { label: 'wl_wedoMotor', values: ['motor', 'motor A', 'motor B', 'all motors'] },
    wedoDirection: { label: 'wl_wedoDirection', values: ['this way', 'that way', 'reverse'] },
    wedoOp: { label: 'wl_wedoOp', values: ['<', '>'] },
    wedoTiltAny: { label: 'wl_wedoTiltAny', values: ['up', 'down', 'left', 'right', 'any'] },
    wedoTilt: { label: 'wl_wedoTilt', values: ['up', 'down', 'left', 'right'] },
    microbitButton: { label: 'wl_microbitButton', values: ['A', 'B', 'any'] },
    microbitGesture: { label: 'wl_microbitGesture', values: ['moved', 'shaken', 'jumped'] },
    microbitTiltAny: { label: 'wl_microbitTiltAny', values: ['front', 'back', 'left', 'right', 'any'] },
    microbitTilt: { label: 'wl_microbitTilt', values: ['front', 'back', 'left', 'right'] },
    microbitPin: { label: 'wl_microbitPin', values: ['0', '1', '2'] },
    ev3MotorPort: { label: 'wl_ev3MotorPort', values: ['A', 'B', 'C', 'D'] },
    ev3SensorPort: { label: 'wl_ev3SensorPort', values: ['1', '2', '3', '4'] },
    boostMotor: { label: 'wl_boostMotor', values: ['A', 'B', 'C', 'D', 'AB', 'all'] },
    boostMotorReporter: { label: 'wl_boostMotorReporter', values: ['A', 'B', 'C', 'D'] },
    boostDirection: { label: 'wl_boostDirection', values: ['this way', 'that way', 'reverse'] },
    boostColor: { label: 'wl_boostColor', values: ['any', 'red', 'blue', 'green', 'yellow', 'white', 'black'] },
    boostTiltAny: { label: 'wl_boostTiltAny', values: ['up', 'down', 'left', 'right', 'any'] },
    boostTilt: { label: 'wl_boostTilt', values: ['up', 'down', 'left', 'right'] },
    gdxGesture: { label: 'wl_gdxGesture', values: ['shaken', 'started falling'] },
    gdxPushPull: { label: 'wl_gdxPushPull', values: ['pushed', 'pulled'] },
    gdxTiltAny: { label: 'wl_gdxTiltAny', values: ['any', 'front', 'back', 'left', 'right'] },
    gdxTilt: { label: 'wl_gdxTilt', values: ['front', 'back', 'left', 'right'] },
    gdxAxis: { label: 'wl_gdxAxis', values: ['x', 'y', 'z'] }
  };
  const EV3_MOTOR_PORT_TO_ID = { A: '0', B: '1', C: '2', D: '3' };
  const EV3_SENSOR_PORT_TO_ID = { '1': '0', '2': '1', '3': '2', '4': '3' };
  const SENSING_OF_PROPERTIES = [
    'x position', 'y position', 'direction', 'costume #', 'costume name', 'size', 'volume',
    'backdrop #', 'backdrop name'
  ];

  // Blocks that exist only for sprites / only for the Stage
  const SPRITE_ONLY_CALLS = new Set([
    'move', 'turn_right', 'turn_left', 'set_x', 'set_y', 'change_x', 'change_y', 'point_in_direction',
    'goto', 'goto_random', 'goto_mouse', 'glide', 'glide_to', 'point_towards', 'if_on_edge_bounce',
    'set_rotation_style', 'say', 'think', 'show', 'hide', 'set_size', 'change_size', 'switch_costume',
    'next_costume', 'go_to_layer', 'change_layer', 'delete_this_clone', 'set_drag_mode',
    'x_position', 'y_position', 'direction', 'size', 'costume_number', 'costume_name',
    'touching', 'touching_color', 'color_is_touching_color', 'distance_to'
  ]);
  // Note: switch_backdrop_and_wait is hidden from the sprite palette in Scratch but the VM runs it on sprites,
  // and the editor snippets use it, so it is intentionally not listed here.
  const STAGE_ONLY_CALLS = new Set([]);

  // Scratch extensions that the compiler adds to / removes from project.json "extensions" by opcode prefix
  const EXTENSION_PREFIXES = {
    pen: 'pen_',
    music: 'music_',
    text2speech: 'text2speech_',
    translate: 'translate_',
    videoSensing: 'videoSensing_',
    makeymakey: 'makeymakey_',
    wedo2: 'wedo2_',
    microbit: 'microbit_',
    ev3: 'ev3_',
    boost: 'boost_',
    gdxfor: 'gdxfor_'
  };

  // --- 1. TOKENIZER ---
  const IDENT_START_RE = /[\p{L}_]/u;
  const IDENT_RE = /[\p{L}_][\p{L}\p{N}\p{M}_]*/uy;
  const OPEN_BRACKETS = { '(': ')', '[': ']' };
  const CLOSE_BRACKETS = { ')': '(', ']': '[' };

  function tokenize(source) {
    const lines = String(source || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
    const tokens = [];
    const indentStack = [0];
    const bracketStack = []; // open brackets: { ch, line, col }
    let backslashContinued = false;

    for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
      const rawLine = lines[lineIdx];
      const lineNum = lineIdx + 1;
      const continuing = bracketStack.length > 0 || backslashContinued;
      backslashContinued = false;

      const trimmed = rawLine.trim();
      if (!continuing && (trimmed === '' || trimmed.startsWith('#'))) {
        continue;
      }

      let indent = 0;
      let pos = 0;
      while (pos < rawLine.length) {
        if (rawLine[pos] === ' ') {
          indent++;
          pos++;
        } else if (rawLine[pos] === '\t') {
          indent += 4;
          pos++;
        } else {
          break;
        }
      }

      // Indentation is only meaningful at the start of a logical line (not inside () / [] or after a trailing "\").
      if (!continuing) {
        const currentIndent = indentStack[indentStack.length - 1];
        if (indent > currentIndent) {
          indentStack.push(indent);
          tokens.push({ type: 'INDENT', value: indent, line: lineNum, col: 1 });
        } else if (indent < currentIndent) {
          while (indentStack.length > 1 && indentStack[indentStack.length - 1] > indent) {
            indentStack.pop();
            tokens.push({ type: 'DEDENT', value: indent, line: lineNum, col: 1 });
          }
          if (indentStack[indentStack.length - 1] !== indent) {
            throw new CompileError(
              tr('err_indent_mismatch', { line: lineNum }),
              lineNum,
              1
            );
          }
        }
      }

      while (pos < rawLine.length) {
        const ch = rawLine[pos];
        const col = pos + 1;
        if (ch === ' ' || ch === '\t') {
          pos++;
          continue;
        }
        if (ch === '#') {
          break;
        }

        // Explicit line continuation: a backslash as the last character of the line
        if (ch === '\\') {
          if (rawLine.slice(pos + 1).trim() === '') {
            backslashContinued = true;
            pos = rawLine.length;
            break;
          }
          throw new CompileError(
            tr('err_backslash', { line: lineNum }),
            lineNum,
            col
          );
        }

        // Strings
        if (ch === '"' || ch === "'") {
          const quote = ch;
          pos++;
          let str = '';
          let closed = false;
          while (pos < rawLine.length) {
            if (rawLine[pos] === '\\') {
              if (pos + 1 >= rawLine.length) {
                throw new CompileError(tr('err_unclosed_string', { quote: quote, line: lineNum }), lineNum, col);
              }
              const esc = rawLine[pos + 1];
              const simple = { n: '\n', t: '\t', r: '\r', b: '\b', f: '\f', v: '\v', '0': '\0', '\\': '\\', "'": "'", '"': '"' };
              if (Object.prototype.hasOwnProperty.call(simple, esc)) {
                str += simple[esc];
                pos += 2;
              } else if (esc === 'x' || esc === 'u') {
                const len = esc === 'x' ? 2 : 4;
                const hex = rawLine.slice(pos + 2, pos + 2 + len);
                if (hex.length !== len || !/^[0-9a-fA-F]+$/.test(hex)) {
                  throw new CompileError(
                    tr('err_escape_hex', { esc: esc, line: lineNum, len: len }),
                    lineNum,
                    pos + 1
                  );
                }
                str += String.fromCharCode(parseInt(hex, 16));
                pos += 2 + len;
              } else {
                throw new CompileError(
                  tr('err_escape_unknown', { esc: esc, line: lineNum }),
                  lineNum,
                  pos + 1
                );
              }
            } else if (rawLine[pos] === quote) {
              closed = true;
              pos++;
              break;
            } else {
              str += rawLine[pos++];
            }
          }
          if (!closed) {
            throw new CompileError(tr('err_unclosed_string', { quote: quote, line: lineNum }), lineNum, col);
          }
          tokens.push({ type: 'STRING', value: str, line: lineNum, col });
          continue;
        }

        // Numbers (including scientific notation like 1e-7 or 2.5E+3)
        if (/[0-9]/.test(ch)) {
          let numStr = '';
          let dotCount = 0;
          while (pos < rawLine.length && /[0-9.]/.test(rawLine[pos])) {
            if (rawLine[pos] === '.') dotCount++;
            if (dotCount > 1) {
              throw new CompileError(tr('err_number_dots', { line: lineNum }), lineNum, col);
            }
            numStr += rawLine[pos++];
          }
          if (pos < rawLine.length && (rawLine[pos] === 'e' || rawLine[pos] === 'E')) {
            let expPos = pos + 1;
            if (expPos < rawLine.length && (rawLine[expPos] === '+' || rawLine[expPos] === '-')) expPos++;
            if (expPos < rawLine.length && /[0-9]/.test(rawLine[expPos])) {
              numStr += rawLine.slice(pos, expPos);
              pos = expPos;
              while (pos < rawLine.length && /[0-9]/.test(rawLine[pos])) {
                numStr += rawLine[pos++];
              }
            }
          }
          tokens.push({ type: 'NUMBER', value: parseFloat(numStr), raw: numStr, line: lineNum, col });
          continue;
        }

        // Identifiers & Keywords (any Unicode letters, so kids can name variables in their own language)
        const cp = String.fromCodePoint(rawLine.codePointAt(pos));
        if (IDENT_START_RE.test(cp)) {
          IDENT_RE.lastIndex = pos;
          const m = IDENT_RE.exec(rawLine);
          const id = m[0];
          pos += id.length;
          if (/^(f|r|b|u|fr|rf|br|rb)$/i.test(id) && (rawLine[pos] === '"' || rawLine[pos] === "'")) {
            throw new CompileError(
              /^f/i.test(id) || /f$/i.test(id)
                ? tr('err_fstring', { line: lineNum })
                : tr('err_string_prefix', { prefix: id, line: lineNum }),
              lineNum,
              col
            );
          }
          if (KEYWORDS.has(id)) {
            tokens.push({ type: 'KW', value: id, line: lineNum, col });
          } else {
            tokens.push({ type: 'IDENT', value: id, line: lineNum, col });
          }
          continue;
        }

        // Two-character operators
        const two = rawLine.slice(pos, pos + 2);
        if (two === '**') {
          throw new CompileError(
            tr('err_power', { line: lineNum }),
            lineNum,
            col
          );
        }
        if (['+=', '-=', '*=', '/=', '==', '!=', '<=', '>=', '//'].includes(two)) {
          tokens.push({ type: 'OP', value: two, line: lineNum, col });
          pos += 2;
          continue;
        }

        // Single-character operators
        if ('+-*/%<>='.includes(ch)) {
          tokens.push({ type: 'OP', value: ch, line: lineNum, col });
          pos++;
          continue;
        }

        if ('():,@[].'.includes(ch)) {
          if (OPEN_BRACKETS[ch]) {
            bracketStack.push({ ch, line: lineNum, col });
          } else if (CLOSE_BRACKETS[ch]) {
            const top = bracketStack[bracketStack.length - 1];
            if (!top) {
              throw new CompileError(tr('err_extra_bracket', { ch: ch, line: lineNum }), lineNum, col);
            }
            if (top.ch !== CLOSE_BRACKETS[ch]) {
              throw new CompileError(
                tr('err_bracket_mismatch', { ch: ch, line: lineNum, open: top.ch, openLine: top.line }),
                lineNum,
                col
              );
            }
            bracketStack.pop();
          }
          tokens.push({ type: 'PUNCT', value: ch, line: lineNum, col });
          pos++;
          continue;
        }

        throw new CompileError(tr('err_unknown_char', { ch: ch, line: lineNum }), lineNum, col);
      }

      if (bracketStack.length === 0 && !backslashContinued) {
        tokens.push({ type: 'NEWLINE', value: '\n', line: lineNum, col: rawLine.length + 1 });
      }
    }

    if (bracketStack.length > 0) {
      const open = bracketStack[bracketStack.length - 1];
      throw new CompileError(
        tr('err_unclosed_bracket', { ch: open.ch, line: open.line }),
        open.line,
        open.col
      );
    }
    if (backslashContinued) {
      tokens.push({ type: 'NEWLINE', value: '\n', line: lines.length, col: 1 });
    }

    while (indentStack.length > 1) {
      indentStack.pop();
      tokens.push({ type: 'DEDENT', value: 0, line: lines.length, col: 1 });
    }
    tokens.push({ type: 'EOF', value: '', line: lines.length, col: 1 });
    return tokens;
  }

  // --- 2. PARSER (AST) ---
  function parse(tokens) {
    let idx = 0;
    const peek = () => tokens[idx];
    const next = () => tokens[idx++];

    function expect(type, value, friendlyMsg) {
      const tok = peek();
      if (tok.type !== type || (value !== undefined && tok.value !== value)) {
        throw new CompileError(friendlyMsg || tr('err_expected', { what: value || type, line: tok.line }), tok.line, tok.col);
      }
      return next();
    }

    // Python constructs that have no Scratch equivalent: explain what to do instead of a generic error
    const UNSUPPORTED_STMT_HINTS = {
      return: 'hint_return',
      break: 'hint_break',
      continue: 'hint_continue',
      class: 'hint_class',
      import: 'hint_import',
      from: 'hint_from',
      lambda: 'hint_lambda',
      try: 'hint_try',
      except: 'hint_try',
      finally: 'hint_finally',
      raise: 'hint_raise',
      with: 'hint_with',
      global: 'hint_global',
      nonlocal: 'hint_nonlocal',
      del: 'hint_del',
      yield: 'hint_yield',
      async: 'hint_async',
      await: 'hint_async',
      assert: 'hint_assert'
    };

    function unsupportedConstructError(tok) {
      if (tok.type !== 'IDENT' || !Object.prototype.hasOwnProperty.call(UNSUPPORTED_STMT_HINTS, tok.value)) return null;
      const nxt = tokens[idx + 1];
      // "return = 5" style identifiers still work as plain variable names
      if (nxt && nxt.type === 'OP' && ['=', '+=', '-=', '*=', '/='].includes(nxt.value)) return null;
      return new CompileError(tr('msg_with_line', { msg: tr(UNSUPPORTED_STMT_HINTS[tok.value]), line: tok.line }), tok.line, tok.col);
    }

    function skipNewlines() {
      while (peek().type === 'NEWLINE') next();
    }

    function parseProgram() {
      const topNodes = [];
      skipNewlines();
      while (peek().type !== 'EOF') {
        const tok = peek();
        if (tok.type === 'PUNCT' && tok.value === '@') {
          topNodes.push(parseHandler());
        } else if (tok.type === 'KW' && tok.value === 'def') {
          topNodes.push(parseCustomProcedure());
        } else {
          const hint = unsupportedConstructError(tok);
          if (hint) throw hint;
          throw new CompileError(
            tr('err_top_level', { line: tok.line }),
            tok.line,
            tok.col
          );
        }
        skipNewlines();
      }
      return topNodes;
    }

    function parseHandler() {
      const atTok = expect('PUNCT', '@');
      const decName = expect('IDENT', undefined, tr('err_event_name', { line: atTok.line })).value;
      if (decName === 'warp') {
        if (peek().type === 'PUNCT' && peek().value === '(') {
          next();
          expect('PUNCT', ')', tr('err_warp_args', { line: atTok.line }));
        }
        expect('NEWLINE', undefined, tr('err_warp_newline', { line: atTok.line }));
        skipNewlines();
        return parseCustomProcedure(true, atTok.line);
      }
      const decArgs = [];
      if (peek().type === 'PUNCT' && peek().value === '(') {
        next();
        if (!(peek().type === 'PUNCT' && peek().value === ')')) {
          decArgs.push(parseExpr());
          while (peek().type === 'PUNCT' && peek().value === ',') {
            next();
            decArgs.push(parseExpr());
          }
        }
        expect('PUNCT', ')', tr('err_decorator_paren', { line: atTok.line }));
      }
      expect('NEWLINE', undefined, tr('err_decorator_newline', { decorator: decName, line: atTok.line }));
      skipNewlines();

      const defTok = expect('KW', 'def', tr('err_decorator_def', { decorator: decName, line: peek().line }));
      const fnName = expect('IDENT', undefined, tr('err_def_name', { line: defTok.line })).value;
      expect('PUNCT', '(', tr('err_def_parens', { name: fnName, line: defTok.line }));
      expect('PUNCT', ')', tr('err_def_close_paren', { name: fnName, line: defTok.line }));
      expect('PUNCT', ':', tr('err_def_colon_call', { name: fnName, line: defTok.line }));
      expect('NEWLINE', undefined, tr('err_colon_newline', { line: defTok.line }));

      const body = parseBlock(defTok.line);
      return { type: 'Handler', decorator: decName, decArgs, fnName, body, line: atTok.line };
    }

    function parseCustomProcedure(warp = false, startLine = null) {
      const defTok = expect('KW', 'def', tr('err_warp_def', { line: peek().line }));
      const fnName = expect('IDENT', undefined, tr('err_def_name', { line: defTok.line })).value;
      expect('PUNCT', '(', tr('err_def_open_paren', { name: fnName, line: defTok.line }));
      const params = [];
      const paramTypes = []; // 'any' (text/number, %s) or 'bool' (boolean, %b)
      const readParam = (msg) => {
        params.push(expect('IDENT', undefined, msg).value);
        if (peek().type === 'PUNCT' && peek().value === ':') {
          next();
          const typeTok = expect('IDENT', undefined, tr('err_param_type_expected', { line: defTok.line }));
          if (typeTok.value !== 'bool') {
            throw new CompileError(
              tr('err_param_type', { type: typeTok.value, line: defTok.line }),
              typeTok.line,
              typeTok.col
            );
          }
          paramTypes.push('bool');
        } else {
          paramTypes.push('any');
        }
      };
      if (!(peek().type === 'PUNCT' && peek().value === ')')) {
        readParam(tr('err_param_name', { line: defTok.line }));
        while (peek().type === 'PUNCT' && peek().value === ',') {
          next();
          readParam(tr('err_param_name_comma', { line: defTok.line }));
        }
      }
      expect('PUNCT', ')', tr('err_def_paren', { name: fnName, line: defTok.line }));
      expect('PUNCT', ':', tr('err_def_colon', { name: fnName, line: defTok.line }));
      expect('NEWLINE', undefined, tr('err_colon_newline', { line: defTok.line }));

      const body = parseBlock(defTok.line);
      return { type: 'ProcDef', fnName, params, paramTypes, warp: !!warp, body, line: startLine || defTok.line };
    }

    function parseBlock(parentLine) {
      expect('INDENT', undefined, tr('err_indent_expected', { line: parentLine }));
      const stmts = [];
      while (peek().type !== 'DEDENT' && peek().type !== 'EOF') {
        skipNewlines();
        if (peek().type === 'DEDENT' || peek().type === 'EOF') break;
        const stmt = parseStmt();
        if (stmt) stmts.push(stmt);
      }
      if (peek().type === 'DEDENT') next();
      return stmts;
    }

    function parseIfChain(ifLine) {
      const cond = parseExpr();
      expect('PUNCT', ':', tr('err_if_colon', { line: ifLine }));
      expect('NEWLINE', undefined);
      const thenBody = parseBlock(ifLine);
      let elseBody = null;
      skipNewlines();

      if (peek().type === 'KW' && peek().value === 'elif') {
        const elifTok = next();
        elseBody = [parseIfChain(elifTok.line)];
      } else if (peek().type === 'KW' && peek().value === 'else') {
        const elseTok = next();
        expect('PUNCT', ':', tr('err_else_colon', { line: elseTok.line }));
        expect('NEWLINE', undefined);
        elseBody = parseBlock(elseTok.line);
      }

      return { type: 'If', cond, thenBody, elseBody, line: ifLine };
    }

    function parseStmt() {
      const tok = peek();
      const unsupported = unsupportedConstructError(tok);
      if (unsupported) throw unsupported;

      if (tok.type === 'KW' && tok.value === 'pass') {
        next();
        expect('NEWLINE', undefined);
        return { type: 'Pass', line: tok.line };
      }

      // for i in range(n):
      if (tok.type === 'KW' && tok.value === 'for') {
        next();
        const varTok = expect('IDENT', undefined, tr('err_for_var', { line: tok.line }));
        expect('KW', 'in', tr('err_for_in', { line: tok.line }));
        const rangeTok = expect('IDENT', 'range', tr('err_for_range', { var: varTok.value, line: tok.line }));
        expect('PUNCT', '(', tr('err_range_paren', { line: rangeTok.line }));
        const countExpr = parseExpr();
        expect('PUNCT', ')', tr('err_range_close', { line: tok.line }));
        expect('PUNCT', ':', tr('err_for_colon', { line: tok.line }));
        expect('NEWLINE', undefined);
        const body = parseBlock(tok.line);
        return { type: 'Repeat', loopVar: varTok.value, count: countExpr, body, line: tok.line };
      }

      // while True: | while not cond: | while cond:
      if (tok.type === 'KW' && tok.value === 'while') {
        next();
        if (peek().type === 'KW' && peek().value === 'True') {
          next();
          expect('PUNCT', ':', tr('err_while_true_colon', { line: tok.line }));
          expect('NEWLINE', undefined);
          const body = parseBlock(tok.line);
          return { type: 'Forever', body, line: tok.line };
        }
        if (peek().type === 'KW' && peek().value === 'not') {
          next();
          const cond = parseExpr();
          expect('PUNCT', ':', tr('err_while_not_colon', { line: tok.line }));
          expect('NEWLINE', undefined);
          const body = parseBlock(tok.line);
          return { type: 'RepeatUntil', cond, body, line: tok.line };
        }
        const cond = parseExpr();
        expect('PUNCT', ':', tr('err_while_colon', { line: tok.line }));
        expect('NEWLINE', undefined);
        const body = parseBlock(tok.line);
        const invertedCond =
          cond.type === 'BinOp' && (cond.op === '!=' || cond.op === '<=' || cond.op === '>=')
            ? {
                ...cond,
                op: cond.op === '!=' ? '==' : cond.op === '<=' ? '>' : '<'
              }
            : { type: 'UnaryOp', op: 'not', expr: cond, line: tok.line };
        return {
          type: 'RepeatUntil',
          cond: invertedCond,
          body,
          line: tok.line
        };
      }

      // if / elif / else
      if (tok.type === 'KW' && tok.value === 'if') {
        next();
        return parseIfChain(tok.line);
      }

      // Assignment, Indexed List Assignment, or Function Call (including self.var / self.list[i])
      if (tok.type === 'IDENT') {
        const idTok = next();
        let targetName = idTok.value;
        let isLocal = false;
        if (peek().type === 'PUNCT' && peek().value === '.') {
          if (idTok.value !== 'self') {
            throw new CompileError(tr('err_self_local', { line: tok.line }), tok.line);
          }
          next();
          const attrTok = expect('IDENT', undefined, tr('err_self_name', { line: tok.line }));
          targetName = attrTok.value;
          isLocal = true;
        }
        if (peek().type === 'PUNCT' && peek().value === '[') {
          next();
          const index = parseExpr();
          expect('PUNCT', ']', tr('err_expected', { what: ']', line: tok.line }));
          if (peek().type === 'OP' && ['=', '+=', '-=', '*=', '/='].includes(peek().value)) {
            const op = next().value;
            const rhs = parseExpr();
            expect('NEWLINE', undefined);
            const localProp = isLocal ? { isLocal: true } : {};
            const value =
              op === '='
                ? rhs
                : {
                    type: 'BinOp',
                    op: op[0],
                    left: { type: 'ListIndex', name: targetName, ...localProp, index, line: tok.line },
                    right: rhs,
                    line: tok.line
                  };
            return { type: 'ListAssign', name: targetName, ...localProp, index, value, line: tok.line };
          }
          throw new CompileError(tr('err_expected', { what: '=', line: tok.line }), peek().line, peek().col);
        }
        if (peek().type === 'OP' && ['=', '+=', '-=', '*=', '/='].includes(peek().value)) {
          const op = next().value;
          const value = parseExpr();
          expect('NEWLINE', undefined);
          const localProp = isLocal ? { isLocal: true } : {};
          if (op === '=') {
            return { type: 'Assign', name: targetName, ...localProp, value, line: tok.line };
          }
          if (op === '+=') {
            return { type: 'ChangeVar', name: targetName, ...localProp, value, line: tok.line };
          }
          if (op === '-=') {
            const negVal =
              value.type === 'Number'
                ? { type: 'Number', value: -value.value, raw: value.raw ? negateRaw(value.raw) : undefined, isFloat: !!value.isFloat, line: tok.line }
                : { type: 'UnaryOp', op: '-', expr: value, line: tok.line };
            return { type: 'ChangeVar', name: targetName, ...localProp, value: negVal, line: tok.line };
          }
          const binOp = op === '*=' ? '*' : '/';
          return {
            type: 'Assign',
            name: targetName,
            ...localProp,
            value: {
              type: 'BinOp',
              op: binOp,
              left: { type: 'Var', name: targetName, ...localProp, line: tok.line },
              right: value,
              line: tok.line
            },
            line: tok.line
          };
        }
        if (!isLocal && peek().type === 'PUNCT' && peek().value === '(') {
          const args = parseArgList(tok.line);
          expect('NEWLINE', undefined);
          return { type: 'Call', name: idTok.value, args, line: tok.line };
        }
      }

      throw new CompileError(tr('err_unknown_command_token', { token: tok.value, line: tok.line }), tok.line, tok.col);
    }

    function parseArgList(line) {
      expect('PUNCT', '(');
      const args = [];
      if (!(peek().type === 'PUNCT' && peek().value === ')')) {
        args.push(parseExpr());
        while (peek().type === 'PUNCT' && peek().value === ',') {
          next();
          args.push(parseExpr());
        }
      }
      expect('PUNCT', ')', tr('err_close_paren', { line: line }));
      return args;
    }

    function parseExpr() {
      const expr = parseOr();
      if (peek().type === 'KW' && peek().value === 'if') {
        const t = peek();
        throw new CompileError(
          tr('err_ternary', { line: t.line }),
          t.line,
          t.col
        );
      }
      return expr;
    }

    function parseOr() {
      let left = parseAnd();
      while (peek().type === 'KW' && peek().value === 'or') {
        const op = next().value;
        left = { type: 'BinOp', op, left, right: parseAnd(), line: left.line };
      }
      return left;
    }

    function parseAnd() {
      let left = parseNot();
      while (peek().type === 'KW' && peek().value === 'and') {
        const op = next().value;
        left = { type: 'BinOp', op, left, right: parseNot(), line: left.line };
      }
      return left;
    }

    function parseNot() {
      if (peek().type === 'KW' && peek().value === 'not') {
        const tok = next();
        return { type: 'UnaryOp', op: 'not', expr: parseNot(), line: tok.line };
      }
      return parseCmp();
    }

    function parseCmp() {
      let left = parseAdd();
      while (true) {
        if (peek().type === 'OP' && ['==', '!=', '<', '>', '<=', '>='].includes(peek().value)) {
          const op = next().value;
          left = { type: 'BinOp', op, left, right: parseAdd(), line: left.line };
        } else if (peek().type === 'KW' && peek().value === 'in') {
          next();
          left = { type: 'BinOp', op: 'in', left, right: parseAdd(), line: left.line };
        } else if (
          peek().type === 'KW' &&
          peek().value === 'not' &&
          tokens[idx + 1] &&
          tokens[idx + 1].type === 'KW' &&
          tokens[idx + 1].value === 'in'
        ) {
          next();
          next();
          left = { type: 'BinOp', op: 'not in', left, right: parseAdd(), line: left.line };
        } else {
          break;
        }
      }
      return left;
    }

    function parseAdd() {
      let left = parseMul();
      while (peek().type === 'OP' && ['+', '-'].includes(peek().value)) {
        const op = next().value;
        left = { type: 'BinOp', op, left, right: parseMul(), line: left.line };
      }
      return left;
    }

    function parseMul() {
      let left = parseUnary();
      while (peek().type === 'OP' && ['*', '/', '%', '//'].includes(peek().value)) {
        const op = next().value;
        const right = parseUnary();
        if (op === '//') {
          left = {
            type: 'Call',
            name: 'floor',
            args: [{ type: 'BinOp', op: '/', left, right, line: left.line }],
            line: left.line
          };
        } else {
          left = { type: 'BinOp', op, left, right, line: left.line };
        }
      }
      return left;
    }

    function parseUnary() {
      if (peek().type === 'OP' && peek().value === '-') {
        const tok = next();
        const operand = parseUnary();
        // Constant-fold negative number literals (-150 -> Number(-150)) for clean Scratch inputs
        if (operand.type === 'Number') {
          return { type: 'Number', value: -operand.value, raw: operand.raw ? negateRaw(operand.raw) : undefined, isFloat: !!operand.isFloat, line: tok.line };
        }
        return { type: 'UnaryOp', op: '-', expr: operand, line: tok.line };
      }
      if (peek().type === 'OP' && peek().value === '+') {
        next();
        return parseUnary();
      }
      return parsePrimary();
    }

    function parsePrimary() {
      const tok = peek();
      if (tok.type === 'NUMBER') {
        next();
        return { type: 'Number', value: tok.value, raw: tok.raw, isFloat: /[eE.]/.test(String(tok.raw || '')), line: tok.line };
      }
      if (tok.type === 'STRING') {
        next();
        return { type: 'String', value: tok.value, line: tok.line };
      }
      if (tok.type === 'KW' && (tok.value === 'True' || tok.value === 'False')) {
        next();
        return { type: 'Bool', value: tok.value === 'True', line: tok.line };
      }
      if (tok.type === 'PUNCT' && tok.value === '(') {
        next();
        const expr = parseExpr();
        expect('PUNCT', ')', tr('err_close_paren', { line: tok.line }));
        return expr;
      }
      if (tok.type === 'IDENT') {
        if (tok.value === 'lambda') {
          throw new CompileError(tr('msg_with_line', { msg: tr(UNSUPPORTED_STMT_HINTS.lambda), line: tok.line }), tok.line, tok.col);
        }
        next();
        if (peek().type === 'PUNCT' && peek().value === '.') {
          if (tok.value !== 'self') {
            throw new CompileError(tr('err_self_local', { line: tok.line }), tok.line, tok.col);
          }
          next();
          const attrTok = expect('IDENT', undefined, tr('err_self_name', { line: tok.line }));
          if (peek().type === 'PUNCT' && peek().value === '[') {
            next();
            const index = parseExpr();
            expect('PUNCT', ']', tr('err_expected', { what: ']', line: tok.line }));
            return { type: 'ListIndex', name: attrTok.value, isLocal: true, index, line: tok.line };
          }
          return { type: 'Var', name: attrTok.value, isLocal: true, line: tok.line };
        }
        if (peek().type === 'PUNCT' && peek().value === '(') {
          const args = parseArgList(tok.line);
          return { type: 'Call', name: tok.value, args, line: tok.line };
        }
        if (peek().type === 'PUNCT' && peek().value === '[') {
          next();
          const index = parseExpr();
          expect('PUNCT', ']', tr('err_expected', { what: ']', line: tok.line }));
          return { type: 'ListIndex', name: tok.value, index, line: tok.line };
        }
        return { type: 'Var', name: tok.value, line: tok.line };
      }
      throw new CompileError(tr('err_unexpected_expr', { token: tok.value, line: tok.line }), tok.line, tok.col);
    }

    return parseProgram();
  }

  // --- 2b. RAW SCRIPT PRESERVATION (blocks the DSL cannot express) ---
  function getDecompiler() {
    if (typeof module !== 'undefined' && module.exports && typeof require === 'function') {
      try {
        return require('./decompiler.js');
      } catch (_) {
        /* fall through to the browser global */
      }
    }
    return global.PyScratchDecompiler || null;
  }

  // Block ids referenced from a block's inputs (strings at index >= 1 of an input array are block ids;
  // nested arrays are primitive literals / variable / list / broadcast references).
  function inputBlockRefs(block) {
    const refs = [];
    for (const inp of Object.values(block.inputs || {})) {
      if (!Array.isArray(inp)) continue;
      for (let i = 1; i < inp.length; i++) {
        if (typeof inp[i] === 'string') refs.push(inp[i]);
      }
    }
    return refs;
  }

  /**
   * Finds top-level scripts of `target` that the decompiler cannot express as DSL code (it prints a
   * "# [kept unchanged]" comment (localized) for them) and returns them as a self-contained raw block map.
   */
  function collectRawScripts(target, stageTarget) {
    const empty = { blocks: {}, roots: [], procedures: [] };
    const old = target.blocks;
    const dec = getDecompiler();
    if (!dec || !old || typeof old !== 'object') return empty;
    const report = {};
    try {
      dec.decompileTarget(target, stageTarget || null, report);
    } catch (_) {
      return empty;
    }
    const rootIds = report.unsupported ? Array.from(report.unsupported.keys()) : [];
    if (rootIds.length === 0) return empty;

    const rawBlocks = {};
    const stack = rootIds.slice();
    while (stack.length) {
      const id = stack.pop();
      const b = old[id];
      if (!b || rawBlocks[id]) continue;
      rawBlocks[id] = b;
      if (typeof b.next === 'string') stack.push(b.next);
      stack.push(...inputBlockRefs(b));
    }

    const procedures = [];
    for (const rootId of rootIds) {
      const def = old[rootId];
      if (!def || def.opcode !== 'procedures_definition') continue;
      const protoRef = def.inputs && def.inputs.custom_block ? def.inputs.custom_block[1] : null;
      const proto = typeof protoRef === 'string' ? old[protoRef] : null;
      const mut = (proto && proto.mutation) || {};
      let paramIds = [];
      let paramNames = [];
      try {
        paramIds = JSON.parse(mut.argumentids || '[]');
        paramNames = JSON.parse(mut.argumentnames || '[]');
      } catch (_) {
        continue;
      }
      procedures.push({
        fnName: dec.extractProcName ? dec.extractProcName(mut.proccode) : String(mut.proccode || '').split('%')[0].trim(),
        proccode: mut.proccode,
        paramIds,
        paramNames,
        warp: mut.warp === 'true' || mut.warp === true,
        raw: true
      });
    }
    return { blocks: rawBlocks, roots: rootIds, procedures };
  }

  // Extracts full-line and inline # comments per 1-based line number for Scratch target.comments round-trip.
  function extractLineComments(source) {
    const lines = String(source || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
    const meta = new Array(lines.length + 1);
    for (let i = 0; i < lines.length; i++) {
      const rawLine = lines[i];
      const lineNum = i + 1;
      let indent = 0;
      let pos = 0;
      while (pos < rawLine.length) {
        if (rawLine[pos] === ' ') { indent++; pos++; }
        else if (rawLine[pos] === '\t') { indent += 4; pos++; }
        else break;
      }
      const trimmed = rawLine.slice(pos).trim();
      if (trimmed === '') {
        meta[lineNum] = { kind: 'blank', indent: 0, text: '', inlineText: null };
        continue;
      }
      if (trimmed.startsWith('#')) {
        const rawText = trimmed.slice(1);
        const text = rawText.startsWith(' ') ? rawText.slice(1) : rawText;
        const t = text.trim();
        const isBoilerplate =
          (lineNum === 1 && /^===\s.+\s===$/.test(t)) ||
          (indent === 0 && /^\[[^\]]+\]/.test(t)) ||
          /^\([^)]+:\s*[a-zA-Z0-9_]+\)$/.test(t);
        meta[lineNum] = { kind: isBoilerplate ? 'boilerplate' : 'full', indent, text, inlineText: null };
        continue;
      }
      let quote = null;
      let inlineText = null;
      for (let p = pos; p < rawLine.length; p++) {
        const ch = rawLine[p];
        if (quote) {
          if (ch === '\\') { p++; continue; }
          if (ch === quote) quote = null;
        } else {
          if (ch === '"' || ch === "'") { quote = ch; continue; }
          if (ch === '#') {
            const rawInline = rawLine.slice(p + 1);
            inlineText = (rawInline.startsWith(' ') ? rawInline.slice(1) : rawInline).trimEnd();
            break;
          }
        }
      }
      meta[lineNum] = { kind: 'code', indent, text: '', inlineText };
    }
    return meta;
  }

  // --- 3. SCRATCH 3.0 CODE GENERATOR ---
  function compileToScratch(source, target, stageTarget, projectJson) {
    const tokens = tokenize(source);
    const ast = parse(tokens);
    const lineComments = extractLineComments(source);
    const consumedCommentLines = new Set();
    const generatedComments = Object.create(null);
    let commentCounter = 1;

    // Scripts of an imported .sb3 that the DSL cannot express are kept verbatim (see mergeRawScripts)
    const raw = collectRawScripts(target, stageTarget);

    let idCounter = 1;
    const genId = () => 'b_' + idCounter++;
    const blocks = {};
    const variables = Object.create(null);
    const localVariables = Object.create(null);
    const lists = Object.create(null);
    const localLists = Object.create(null);
    const declaredLocalLists = new Set();
    const knownGlobalLists = new Set();
    const procedures = Object.create(null); // fnName -> { proccode, paramNames, paramIds, warp }
    let activeProcedureParams = null; // Set of param names when compiling inside a ProcDef
    let activeProcedureBoolParams = null; // subset of activeProcedureParams declared as `name: bool`
    let usesPen = false;
    const referencedSounds = new Set();

    const globalHost = stageTarget || target;
    const prevOwned = target._pyCompiledOwned || {
      globalVars: new Set(),
      localVars: new Set(),
      globalLists: new Set(),
      localLists: new Set(),
      broadcasts: new Set()
    };
    const nextOwned = {
      globalVars: new Set(),
      localVars: new Set(),
      globalLists: new Set(),
      localLists: new Set(),
      broadcasts: new Set()
    };
    const usedGlobalVarIds = new Set();
    const usedLocalVarIds = new Set();
    const usedGlobalListIds = new Set();
    const usedLocalListIds = new Set();
    const usedBroadcastIds = new Set();
    let currentLine = null; // line of the statement being compiled (for diagnostics raised deep inside helpers)
    let stmtTailId = null; // last block id of a statement that expands to several top-level blocks
    const varCanonicalName = {}; // varId -> original Scratch variable name (preserves spaces/symbols like "Cam Z")

    const PY_RESERVED_MATCH = new Set([
      'def', 'for', 'in', 'while', 'if', 'elif', 'else', 'pass',
      'and', 'or', 'not', 'True', 'False', 'self', 'range'
    ]);
    function sanitizeVarForMatch(raw) {
      const cleaned = String(raw || '').trim().replace(/[^a-zA-Z0-9_\u0400-\u04FF]/g, '_');
      if (!cleaned) return 'var';
      const safe = /^[0-9]/.test(cleaned) ? '_' + cleaned : cleaned;
      return PY_RESERVED_MATCH.has(safe) ? `${safe}_var` : safe;
    }
    function findVarEntry(varsObj, name) {
      const entries = Object.entries(varsObj || {});
      return entries.find(([, v]) => v && v[0] === name) || entries.find(([, v]) => v && sanitizeVarForMatch(v[0]) === name) || null;
    }
    function getVarDisplayName(varId, fallback) {
      return varCanonicalName[varId] !== undefined ? varCanonicalName[varId] : fallback;
    }

    function ensureLocalVar(name) {
      const host = target.isStage ? globalHost : target;
      if (localVariables[name]) {
        usedLocalVarIds.add(localVariables[name]);
        return localVariables[name];
      }
      const localMatch = findVarEntry(host.variables, name);
      if (localMatch) {
        localVariables[name] = localMatch[0];
        varCanonicalName[localMatch[0]] = localMatch[1][0];
        if (prevOwned.localVars.has(localMatch[0])) nextOwned.localVars.add(localMatch[0]);
        usedLocalVarIds.add(localMatch[0]);
        return localMatch[0];
      }
      if (!target.isStage) {
        // A newly declared sprite-local variable must not share its name with a global (Stage) variable
        const clash = Object.entries(globalHost.variables || {}).find(
          ([gid, v]) => v && (v[0] === name || sanitizeVarForMatch(v[0]) === name) && !prevOwned.globalVars.has(gid)
        );
        if (clash) {
          throw new CompileError(
            tr('err_local_global_conflict', { name: name }),
            currentLine
          );
        }
      }
      const varId = (target.isStage ? 'v_' : 'lv_') + name + '_' + idCounter++;
      localVariables[name] = varId;
      varCanonicalName[varId] = name;
      if (!host.variables) host.variables = {};
      host.variables[varId] = [name, 0];
      nextOwned.localVars.add(varId);
      usedLocalVarIds.add(varId);
      return varId;
    }

    function ensureVar(name, isLocal = false) {
      if (isLocal) return ensureLocalVar(name);
      if (variables[name]) {
        usedGlobalVarIds.add(variables[name]);
        return variables[name];
      }
      // Check target local variables first, then stage global variables (exact match before sanitized match)
      const localExact = Object.entries(target.variables || {}).find(([, v]) => v && v[0] === name);
      const globalExact = Object.entries(globalHost.variables || {}).find(([, v]) => v && v[0] === name);
      const localMatch = localExact || (!globalExact ? findVarEntry(target.variables, name) : null);
      if (localMatch) {
        variables[name] = localMatch[0];
        varCanonicalName[localMatch[0]] = localMatch[1][0];
        if (prevOwned.localVars.has(localMatch[0])) nextOwned.localVars.add(localMatch[0]);
        usedLocalVarIds.add(localMatch[0]);
        return localMatch[0];
      }
      const globalMatch = globalExact || findVarEntry(globalHost.variables, name);
      if (globalMatch) {
        variables[name] = globalMatch[0];
        varCanonicalName[globalMatch[0]] = globalMatch[1][0];
        if (prevOwned.globalVars.has(globalMatch[0])) nextOwned.globalVars.add(globalMatch[0]);
        usedGlobalVarIds.add(globalMatch[0]);
        return globalMatch[0];
      }
      // Create new variables on Stage (global) by default, matching Scratch's "For all sprites" default
      const varId = 'v_' + name + '_' + idCounter++;
      variables[name] = varId;
      varCanonicalName[varId] = name;
      if (!globalHost.variables) globalHost.variables = {};
      globalHost.variables[varId] = [name, 0];
      nextOwned.globalVars.add(varId);
      usedGlobalVarIds.add(varId);
      return varId;
    }

    function ensureLocalList(name) {
      const host = target.isStage ? globalHost : target;
      if (localLists[name]) {
        usedLocalListIds.add(localLists[name]);
        return localLists[name];
      }
      const localMatch = Object.entries(host.lists || {}).find(([, v]) => v[0] === name);
      if (localMatch) {
        localLists[name] = localMatch[0];
        if (prevOwned.localLists.has(localMatch[0])) nextOwned.localLists.add(localMatch[0]);
        usedLocalListIds.add(localMatch[0]);
        return localMatch[0];
      }
      const listId = (target.isStage ? 'l_' : 'll_') + name + '_' + idCounter++;
      localLists[name] = listId;
      if (!host.lists) host.lists = {};
      host.lists[listId] = [name, []];
      nextOwned.localLists.add(listId);
      usedLocalListIds.add(listId);
      return listId;
    }

    function ensureList(name, isLocal = false) {
      if (isLocal || declaredLocalLists.has(name)) return ensureLocalList(name);
      if (lists[name]) {
        usedGlobalListIds.add(lists[name]);
        return lists[name];
      }
      const localMatch = Object.entries(target.lists || {}).find(([, v]) => v[0] === name);
      if (localMatch) {
        lists[name] = localMatch[0];
        if (prevOwned.localLists.has(localMatch[0])) nextOwned.localLists.add(localMatch[0]);
        usedLocalListIds.add(localMatch[0]);
        return localMatch[0];
      }
      const globalMatch = Object.entries(globalHost.lists || {}).find(([, v]) => v[0] === name);
      if (globalMatch) {
        lists[name] = globalMatch[0];
        if (prevOwned.globalLists.has(globalMatch[0])) nextOwned.globalLists.add(globalMatch[0]);
        usedGlobalListIds.add(globalMatch[0]);
        return globalMatch[0];
      }
      const listId = 'l_' + name + '_' + idCounter++;
      lists[name] = listId;
      if (!globalHost.lists) globalHost.lists = {};
      globalHost.lists[listId] = [name, []];
      nextOwned.globalLists.add(listId);
      usedGlobalListIds.add(listId);
      return listId;
    }

    function ensureBroadcast(msg) {
      if (!globalHost.broadcasts) globalHost.broadcasts = {};
      const existing = Object.entries(globalHost.broadcasts).find(([, v]) => v === msg);
      if (existing) {
        if (prevOwned.broadcasts.has(existing[0])) nextOwned.broadcasts.add(existing[0]);
        usedBroadcastIds.add(existing[0]);
        return existing[0];
      }
      const bId = 'bc_' + idCounter++;
      globalHost.broadcasts[bId] = msg;
      nextOwned.broadcasts.add(bId);
      usedBroadcastIds.add(bId);
      return bId;
    }

    function checkChoice(raw, whitelistKey, line, normalize = (v) => v) {
      const wl = FIELD_WHITELISTS[whitelistKey];
      const val = normalize(String(raw));
      if (!wl.values.includes(val)) {
        throw new CompileError(
          tr('err_bad_choice', { value: raw, what: tr(wl.label), line: line, allowed: wl.values.map((v) => '"' + v + '"').join(', ') }),
          line
        );
      }
      return val;
    }

    // Literal string argument for a field; non-string expressions are rejected for field values.
    function literalArg(expr, defaultVal, what, line) {
      if (!expr) return defaultVal;
      if (expr.type !== 'String') {
        throw new CompileError(tr('err_must_be_string', { what: what, line: line }), line);
      }
      return expr.value === '' ? defaultVal : String(expr.value);
    }

    function checkKeyOption(raw, line) {
      const key = String(raw);
      if (!KEY_OPTIONS.has(key.toLowerCase())) {
        throw new CompileError(
          tr('err_bad_key', { key: key, line: line }),
          line
        );
      }
      return key;
    }

    function checkTargetKind(name, line) {
      if (target.isStage && SPRITE_ONLY_CALLS.has(name)) {
        throw new CompileError(
          tr('err_sprite_only_block', { name: name, line: line }),
          line
        );
      }
      if (!target.isStage && STAGE_ONLY_CALLS.has(name)) {
        throw new CompileError(
          tr('err_stage_only_block', { name: name, line: line }),
          line
        );
      }
    }

    function createBlock(opcode, parentId, inputs = {}, fields = {}, extra = {}) {
      const id = genId();
      blocks[id] = {
        opcode,
        next: null,
        parent: parentId || null,
        inputs,
        fields,
        shadow: !!extra.shadow,
        topLevel: !!extra.topLevel
      };
      if (extra.mutation) {
        blocks[id].mutation = extra.mutation;
      }
      if (extra.comment) {
        blocks[id].comment = extra.comment;
      }
      if (extra.line) {
        // Non-breaking metadata for UI block->line highlighting (ignored by Scratch VM)
        Object.defineProperty(blocks[id], '_line', {
          value: extra.line,
          enumerable: false,
          configurable: true
        });
      }
      if (extra.topLevel) {
        blocks[id].x = extra.x || 40;
        blocks[id].y = extra.y || 40;
      }
      return id;
    }

    // Reads of a custom block parameter: boolean parameters use argument_reporter_boolean
    function createArgReporter(expr, parentId) {
      const opcode =
        activeProcedureBoolParams && activeProcedureBoolParams.has(expr.name)
          ? 'argument_reporter_boolean'
          : 'argument_reporter_string_number';
      return createBlock(opcode, parentId, {}, { VALUE: [expr.name, null] }, { line: expr.line });
    }

    function compileInput(expr, parentId, defaultShadowType = 4) {
      if (!expr) return [1, [defaultShadowType, '']];

      if (expr.type === 'Number') {
        const numText = expr.isFloat && expr.raw ? String(expr.raw) : String(expr.value);
        return [1, [defaultShadowType === 10 ? 10 : 4, numText]];
      }
      if (expr.type === 'String') {
        if (defaultShadowType === 9 && /^#[0-9a-fA-F]{6}$/.test(expr.value)) {
          return [1, [9, expr.value]];
        }
        return [1, [10, expr.value]];
      }
      if (expr.type === 'Bool') {
        return [1, [10, expr.value ? 'true' : 'false']];
      }
      if (expr.type === 'Var') {
        if (!expr.isLocal && activeProcedureParams && activeProcedureParams.has(expr.name)) {
          const argBlockId = createArgReporter(expr, parentId);
          return [3, argBlockId, [defaultShadowType, '']];
        }
        const varId = ensureVar(expr.name, !!expr.isLocal);
        return [3, [12, getVarDisplayName(varId, expr.name), varId], [defaultShadowType, '0']];
      }
      if (expr.type === 'Call' && (expr.name === 'list_contents' || expr.name === 'local_list_contents')) {
        const listName = expr.args && expr.args[0] && expr.args[0].value ? String(expr.args[0].value) : 'list';
        const listId = ensureList(listName, expr.name === 'local_list_contents');
        return [3, [13, listName, listId], [defaultShadowType, '']];
      }

      const blockId = compileReporter(expr, parentId);
      return [3, blockId, [defaultShadowType, '']];
    }

    function compileBoolInput(expr, parentId) {
      if (!expr) return undefined;
      if (expr.type === 'Bool') {
        if (expr.value) {
          const id = createBlock('operator_equals', parentId, {
            OPERAND1: [1, [10, '1']],
            OPERAND2: [1, [10, '1']]
          });
          return [2, id];
        } else {
          const id = createBlock('operator_equals', parentId, {
            OPERAND1: [1, [10, '1']],
            OPERAND2: [1, [10, '0']]
          });
          return [2, id];
        }
      }
      if (
        expr.type === 'Var' &&
        !expr.isLocal &&
        activeProcedureBoolParams &&
        activeProcedureBoolParams.has(expr.name)
      ) {
        return [2, createArgReporter(expr, parentId)];
      }
      if (expr.type === 'Var') {
        const id = createBlock('operator_equals', parentId);
        blocks[id].inputs = {
          OPERAND1: compileInput(expr, id, 10),
          OPERAND2: [1, [10, 'true']]
        };
        return [2, id];
      }
      const blockId = compileReporter(expr, parentId);
      return [2, blockId];
    }

    function compileShadowMenu(opcode, fieldName, fieldVal, parentId) {
      const id = createBlock(opcode, parentId, {}, { [fieldName]: [fieldVal, null] }, { shadow: true });
      return [1, id];
    }

    function compileShadowedExpr(expr, parentId, shadowPayload) {
      if (expr.type === 'Var') {
        if (!expr.isLocal && activeProcedureParams && activeProcedureParams.has(expr.name)) {
          const argBlockId = createArgReporter(expr, parentId);
          return [3, argBlockId, shadowPayload];
        }
        const varId = ensureVar(expr.name, !!expr.isLocal);
        return [3, [12, getVarDisplayName(varId, expr.name), varId], shadowPayload];
      }
      if (expr.type === 'Call' && (expr.name === 'list_contents' || expr.name === 'local_list_contents')) {
        const listName = expr.args && expr.args[0] && expr.args[0].value ? String(expr.args[0].value) : 'list';
        const listId = ensureList(listName, expr.name === 'local_list_contents');
        return [3, [13, listName, listId], shadowPayload];
      }
      const repId = compileReporter(expr, parentId);
      return [3, repId, shadowPayload];
    }

    function compileMenuOrExpr(expr, menuOpcode, fieldName, defaultVal, parentId, normalizeLiteral = null) {
      if (!expr || expr.type === 'String') {
        let val = expr && expr.value !== undefined ? String(expr.value) : defaultVal;
        if (normalizeLiteral) val = normalizeLiteral(val);
        return compileShadowMenu(menuOpcode, fieldName, val, parentId);
      }
      const shadowId = createBlock(menuOpcode, parentId, {}, { [fieldName]: [defaultVal, null] }, { shadow: true });
      return compileShadowedExpr(expr, parentId, shadowId);
    }

    // Menu slot that holds a number (drum, note, instrument): a numeric literal fills the menu shadow,
    // any other expression is plugged on top of a default menu shadow.
    function compileNumMenuOrExpr(expr, menuOpcode, fieldName, defaultVal, parentId, what, line) {
      let literal = null;
      if (!expr) {
        literal = defaultVal;
      } else if (expr.type === 'Number') {
        literal = String(expr.value);
      } else if (expr.type === 'String') {
        if (expr.value !== '' && Number.isFinite(Number(expr.value))) literal = String(Number(expr.value));
        else {
          throw new CompileError(tr('err_must_be_number', { what: what, line: line, value: expr.value }), line);
        }
      }
      if (literal !== null) return compileShadowMenu(menuOpcode, fieldName, literal, parentId);
      const shadowId = createBlock(menuOpcode, parentId, {}, { [fieldName]: [defaultVal, null] }, { shadow: true });
      return compileShadowedExpr(expr, parentId, shadowId);
    }

    // show_variable / hide_variable / show_list / hide_list keep a (hidden by default) monitor entry in project.json
    function ensureMonitor(kind, name, id) {
      if (!projectJson || !id) return;
      if (!Array.isArray(projectJson.monitors)) projectJson.monitors = [];
      if (projectJson.monitors.some((m) => m && m.id === id)) return;
      const isList = kind === 'list';
      const store = (isList ? target.lists : target.variables) || {};
      const isLocal = !target.isStage && store[id] !== undefined;
      const host = isLocal ? target : globalHost;
      const entry = (isList ? host.lists : host.variables) || {};
      const slot = projectJson.monitors.length % 12;
      const monitor = {
        id,
        mode: isList ? 'list' : 'default',
        opcode: isList ? 'data_listcontents' : 'data_variable',
        params: isList ? { LIST: name } : { VARIABLE: name },
        spriteName: isLocal ? target.name : null,
        value: entry[id] ? (isList ? [...(entry[id][1] || [])] : entry[id][1]) : isList ? [] : 0,
        width: 0,
        height: 0,
        x: 5,
        y: 5 + slot * 26,
        visible: false
      };
      if (!isList) {
        monitor.sliderMin = 0;
        monitor.sliderMax = 100;
        monitor.isDiscrete = true;
      }
      projectJson.monitors.push(monitor);
    }

    function compileBroadcastInput(expr, parentId) {
      if (!expr || expr.type === 'String') {
        const msg = expr && expr.value ? String(expr.value) : 'message1';
        const bId = ensureBroadcast(msg);
        return [1, [11, msg, bId]];
      }
      const defaultBId = ensureBroadcast('message1');
      return compileShadowedExpr(expr, parentId, [11, 'message1', defaultBId]);
    }

    function isKnownListRef(expr) {
      if (!expr || expr.type !== 'Var') return false;
      if (!expr.isLocal && activeProcedureParams && activeProcedureParams.has(expr.name)) return false;
      if (expr.isLocal) {
        return (
          declaredLocalLists.has(expr.name) ||
          Object.values(target.lists || {}).some((l) => l && l[0] === expr.name)
        );
      }
      return (
        knownGlobalLists.has(expr.name) ||
        declaredLocalLists.has(expr.name) ||
        Object.values(target.lists || {}).some((l) => l && l[0] === expr.name) ||
        Object.values(globalHost.lists || {}).some((l) => l && l[0] === expr.name)
      );
    }

    function attachBlockComment(blockId, line) {
      if (!blockId || !line || !blocks[blockId]) return;
      const info = lineComments[line];
      if (!info) return;
      const indent = info.indent;
      const commentLines = [];
      const usedLines = [];
      for (let l = line - 1; l >= 1; l--) {
        const m = lineComments[l];
        if (!m || m.kind !== 'full' || m.indent !== indent || consumedCommentLines.has(l)) break;
        commentLines.unshift(m.text);
        usedLines.push(l);
      }
      if (info.inlineText !== null && info.inlineText !== '' && !consumedCommentLines.has(line)) {
        commentLines.push(info.inlineText);
        usedLines.push(line);
      }
      if (commentLines.length === 0) return;
      for (const l of usedLines) consumedCommentLines.add(l);
      const cid = 'cm_' + commentCounter++;
      blocks[blockId].comment = cid;
      generatedComments[cid] = {
        blockId,
        x: (blocks[blockId].x || 40) + 240,
        y: blocks[blockId].y || 40,
        width: 200,
        height: 200,
        minimized: false,
        text: commentLines.join('\n')
      };
    }

    function compileReporter(expr, parentId) {
      if (expr.type === 'ListIndex') {
        const listId = ensureList(expr.name, !!expr.isLocal);
        const id = createBlock('data_itemoflist', parentId, {}, { LIST: [expr.name, listId] }, { line: expr.line });
        blocks[id].inputs = { INDEX: compileInput(expr.index, id, 7) };
        return id;
      }
      if (expr.type === 'UnaryOp' && expr.op === '-') {
        const id = createBlock('operator_subtract', parentId, {}, {}, { line: expr.line });
        blocks[id].inputs = {
          NUM1: [1, [4, '0']],
          NUM2: compileInput(expr.expr, id, 4)
        };
        return id;
      }
      if (expr.type === 'UnaryOp' && expr.op === 'not') {
        const id = createBlock('operator_not', parentId, {}, {}, { line: expr.line });
        blocks[id].inputs = { OPERAND: compileBoolInput(expr.expr, id) };
        return id;
      }
      if (expr.type === 'BinOp') {
        if (expr.op === 'in' || expr.op === 'not in') {
          const isNeg = expr.op === 'not in';
          const outerId = isNeg ? createBlock('operator_not', parentId, {}, {}, { line: expr.line }) : null;
          const innerParent = outerId || parentId;
          let innerId;
          if (isKnownListRef(expr.right)) {
            const listName = expr.right.name;
            const listId = ensureList(listName, !!expr.right.isLocal);
            innerId = createBlock('data_listcontainsitem', innerParent, {}, { LIST: [listName, listId] }, { line: expr.line });
            blocks[innerId].inputs = { ITEM: compileInput(expr.left, innerId, 10) };
          } else {
            innerId = createBlock('operator_contains', innerParent, {}, {}, { line: expr.line });
            blocks[innerId].inputs = {
              STRING1: compileInput(expr.right, innerId, 10),
              STRING2: compileInput(expr.left, innerId, 10)
            };
          }
          if (outerId) {
            blocks[outerId].inputs = { OPERAND: [2, innerId] };
            return outerId;
          }
          return innerId;
        }
        if (expr.op === '!=' || expr.op === '<=' || expr.op === '>=') {
          const innerOp =
            expr.op === '!=' ? 'operator_equals' : expr.op === '<=' ? 'operator_gt' : 'operator_lt';
          const notId = createBlock('operator_not', parentId, {}, {}, { line: expr.line });
          const innerId = createBlock(innerOp, notId, {}, {}, { line: expr.line });
          blocks[innerId].inputs = {
            OPERAND1: compileInput(expr.left, innerId, 10),
            OPERAND2: compileInput(expr.right, innerId, 10)
          };
          blocks[notId].inputs = { OPERAND: [2, innerId] };
          return notId;
        }

        const opMap = {
          '+': ['operator_add', 'NUM1', 'NUM2', 4],
          '-': ['operator_subtract', 'NUM1', 'NUM2', 4],
          '*': ['operator_multiply', 'NUM1', 'NUM2', 4],
          '/': ['operator_divide', 'NUM1', 'NUM2', 4],
          '%': ['operator_mod', 'NUM1', 'NUM2', 4],
          '==': ['operator_equals', 'OPERAND1', 'OPERAND2', 10],
          '<': ['operator_lt', 'OPERAND1', 'OPERAND2', 10],
          '>': ['operator_gt', 'OPERAND1', 'OPERAND2', 10],
          and: ['operator_and', 'OPERAND1', 'OPERAND2', 'bool'],
          or: ['operator_or', 'OPERAND1', 'OPERAND2', 'bool']
        };
        const spec = opMap[expr.op];
        if (!spec) throw new CompileError(tr('err_bad_operator', { op: expr.op, line: expr.line }), expr.line);
        const id = createBlock(spec[0], parentId, {}, {}, { line: expr.line });
        if (spec[3] === 'bool') {
          blocks[id].inputs = {
            [spec[1]]: compileBoolInput(expr.left, id),
            [spec[2]]: compileBoolInput(expr.right, id)
          };
        } else {
          blocks[id].inputs = {
            [spec[1]]: compileInput(expr.left, id, spec[3]),
            [spec[2]]: compileInput(expr.right, id, spec[3])
          };
        }
        return id;
      }

      if (expr.type === 'Call') {
        const a = expr.args;
        checkTargetKind(expr.name, expr.line);
        switch (expr.name) {
          case 'x_position':
            return createBlock('motion_xposition', parentId, {}, {}, { line: expr.line });
          case 'y_position':
            return createBlock('motion_yposition', parentId, {}, {}, { line: expr.line });
          case 'direction':
            return createBlock('motion_direction', parentId, {}, {}, { line: expr.line });
          case 'size':
            return createBlock('looks_size', parentId, {}, {}, { line: expr.line });
          case 'costume_number':
            return createBlock('looks_costumenumbername', parentId, {}, { NUMBER_NAME: ['number', null] }, { line: expr.line });
          case 'costume_name':
            return createBlock('looks_costumenumbername', parentId, {}, { NUMBER_NAME: ['name', null] }, { line: expr.line });
          case 'backdrop_number':
            return createBlock('looks_backdropnumbername', parentId, {}, { NUMBER_NAME: ['number', null] }, { line: expr.line });
          case 'backdrop_name':
            return createBlock('looks_backdropnumbername', parentId, {}, { NUMBER_NAME: ['name', null] }, { line: expr.line });
          case 'volume':
            return createBlock('sound_volume', parentId, {}, {}, { line: expr.line });
          case 'answer':
            return createBlock('sensing_answer', parentId, {}, {}, { line: expr.line });
          case 'mouse_x':
            return createBlock('sensing_mousex', parentId, {}, {}, { line: expr.line });
          case 'mouse_y':
            return createBlock('sensing_mousey', parentId, {}, {}, { line: expr.line });
          case 'mouse_down':
            return createBlock('sensing_mousedown', parentId, {}, {}, { line: expr.line });
          case 'timer':
            return createBlock('sensing_timer', parentId, {}, {}, { line: expr.line });
          case 'random': {
            const id = createBlock('operator_random', parentId, {}, {}, { line: expr.line });
            blocks[id].inputs = {
              FROM: compileInput(a[0], id, 4),
              TO: compileInput(a[1], id, 4)
            };
            return id;
          }
          case 'join': {
            const id = createBlock('operator_join', parentId, {}, {}, { line: expr.line });
            blocks[id].inputs = {
              STRING1: compileInput(a[0], id, 10),
              STRING2: compileInput(a[1], id, 10)
            };
            return id;
          }
          case 'letter_of': {
            const id = createBlock('operator_letter_of', parentId, {}, {}, { line: expr.line });
            blocks[id].inputs = {
              LETTER: compileInput(a[0], id, 4),
              STRING: compileInput(a[1], id, 10)
            };
            return id;
          }
          case 'len': {
            if (isKnownListRef(a[0])) {
              const listName = a[0].name;
              const listId = ensureList(listName, !!a[0].isLocal);
              return createBlock('data_lengthoflist', parentId, {}, { LIST: [listName, listId] }, { line: expr.line });
            }
            const id = createBlock('operator_length', parentId, {}, {}, { line: expr.line });
            blocks[id].inputs = { STRING: compileInput(a[0], id, 10) };
            return id;
          }
          case 'length_of': {
            const id = createBlock('operator_length', parentId, {}, {}, { line: expr.line });
            blocks[id].inputs = { STRING: compileInput(a[0], id, 10) };
            return id;
          }
          case 'contains': {
            const id = createBlock('operator_contains', parentId, {}, {}, { line: expr.line });
            blocks[id].inputs = {
              STRING1: compileInput(a[0], id, 10),
              STRING2: compileInput(a[1], id, 10)
            };
            return id;
          }
          case 'round_num':
          case 'round': {
            const id = createBlock('operator_round', parentId, {}, {}, { line: expr.line });
            blocks[id].inputs = { NUM: compileInput(a[0], id, 4) };
            return id;
          }
          case 'math_op': {
            const opName = checkChoice(literalArg(a[0], 'abs', tr('what_math_op'), expr.line), 'mathOp', expr.line);
            const id = createBlock('operator_mathop', parentId, {}, { OPERATOR: [opName, null] }, { line: expr.line });
            blocks[id].inputs = { NUM: compileInput(a[1], id, 4) };
            return id;
          }
          case 'key_pressed': {
            const id = createBlock('sensing_keypressed', parentId, {}, {}, { line: expr.line });
            blocks[id].inputs = {
              KEY_OPTION: compileMenuOrExpr(a[0], 'sensing_keyoptions', 'KEY_OPTION', 'space', id, (v) =>
                checkKeyOption(v, expr.line)
              )
            };
            return id;
          }
          case 'touching': {
            const id = createBlock('sensing_touchingobject', parentId, {}, {}, { line: expr.line });
            blocks[id].inputs = {
              TOUCHINGOBJECTMENU: compileMenuOrExpr(
                a[0],
                'sensing_touchingobjectmenu',
                'TOUCHINGOBJECTMENU',
                '_edge_',
                id,
                (v) => (v === '' || v === 'edge' ? '_edge_' : v === 'mouse' ? '_mouse_' : v)
              )
            };
            return id;
          }
          case 'distance_to': {
            const id = createBlock('sensing_distanceto', parentId, {}, {}, { line: expr.line });
            blocks[id].inputs = {
              DISTANCETOMENU: compileMenuOrExpr(
                a[0],
                'sensing_distancetomenu',
                'DISTANCETOMENU',
                '_mouse_',
                id,
                (v) => (v === '' || v === 'mouse' ? '_mouse_' : v)
              )
            };
            return id;
          }
          case 'attribute_of': {
            const prop = literalArg(a[0], 'x position', tr('what_attribute'), expr.line);
            const knownProp = SENSING_OF_PROPERTIES.find((p) => p.toLowerCase() === prop.toLowerCase());
            if (knownProp && knownProp !== prop) {
              throw new CompileError(
                tr('err_bad_property', { prop: prop, line: expr.line, known: knownProp, allowed: SENSING_OF_PROPERTIES.map((v) => '"' + v + '"').join(', ') }),
                expr.line
              );
            }
            const id = createBlock('sensing_of', parentId, {}, { PROPERTY: [prop, null] }, { line: expr.line });
            blocks[id].inputs = {
              OBJECT: compileMenuOrExpr(
                a[1],
                'sensing_of_object_menu',
                'OBJECT',
                '_stage_',
                id,
                (v) => (v === '' || v === 'Stage' || v === 'stage' ? '_stage_' : v)
              )
            };
            return id;
          }
          case 'touching_color': {
            const id = createBlock('sensing_touchingcolor', parentId, {}, {}, { line: expr.line });
            blocks[id].inputs = { COLOR: compileInput(a[0], id, 9) };
            return id;
          }
          case 'color_is_touching_color': {
            const id = createBlock('sensing_coloristouchingcolor', parentId, {}, {}, { line: expr.line });
            blocks[id].inputs = {
              COLOR: compileInput(a[0], id, 9),
              COLOR2: compileInput(a[1], id, 9)
            };
            return id;
          }
          case 'current_time': {
            const unit = checkChoice(
              literalArg(a[0], 'YEAR', tr('what_current_time'), expr.line),
              'currentMenu',
              expr.line,
              (v) => v.toUpperCase()
            );
            return createBlock('sensing_current', parentId, {}, { CURRENTMENU: [unit, null] }, { line: expr.line });
          }
          case 'days_since_2000':
            return createBlock('sensing_dayssince2000', parentId, {}, {}, { line: expr.line });
          case 'username':
            return createBlock('sensing_username', parentId, {}, {}, { line: expr.line });
          case 'loudness':
            return createBlock('sensing_loudness', parentId, {}, {}, { line: expr.line });
          case 'tempo':
            return createBlock('music_getTempo', parentId, {}, {}, { line: expr.line });
          case 'language':
            return createBlock('translate_getViewerLanguage', parentId, {}, {}, { line: expr.line });
          case 'translate': {
            const id = createBlock('translate_getTranslate', parentId, {}, {}, { line: expr.line });
            blocks[id].inputs = {
              WORDS: compileInput(a[0], id, 10),
              LANGUAGE: compileMenuOrExpr(a[1], 'translate_menu_languages', 'languages', 'en', id)
            };
            return id;
          }
          case 'video_on': {
            const id = createBlock('videoSensing_videoOn', parentId, {}, {}, { line: expr.line });
            blocks[id].inputs = {
              ATTRIBUTE: compileMenuOrExpr(a[0], 'videoSensing_menu_ATTRIBUTE', 'ATTRIBUTE', 'motion', id, (v) =>
                checkChoice(v, 'videoAttribute', expr.line, (x) => x.trim().toLowerCase())
              ),
              SUBJECT: compileMenuOrExpr(a[1], 'videoSensing_menu_SUBJECT', 'SUBJECT', target.isStage ? 'Stage' : 'this sprite', id, (v) =>
                checkChoice(v, 'videoSubject', expr.line, (x) => {
                  const low = x.trim().toLowerCase();
                  if (low === 'stage' || low === '_stage_') return 'Stage';
                  if (low === 'this sprite') return 'this sprite';
                  return x;
                })
              )
            };
            return id;
          }
          case 'wedo_distance':
            return createBlock('wedo2_getDistance', parentId, {}, {}, { line: expr.line });
          case 'wedo_tilted': {
            const id = createBlock('wedo2_isTilted', parentId, {}, {}, { line: expr.line });
            blocks[id].inputs = {
              TILT_DIRECTION_ANY: compileMenuOrExpr(a[0], 'wedo2_menu_TILT_DIRECTION_ANY', 'TILT_DIRECTION_ANY', 'any', id, (v) =>
                checkChoice(v, 'wedoTiltAny', expr.line, (x) => x.trim().toLowerCase())
              )
            };
            return id;
          }
          case 'wedo_tilt_angle': {
            const id = createBlock('wedo2_getTiltAngle', parentId, {}, {}, { line: expr.line });
            blocks[id].inputs = {
              TILT_DIRECTION: compileMenuOrExpr(a[0], 'wedo2_menu_TILT_DIRECTION', 'TILT_DIRECTION', 'up', id, (v) =>
                checkChoice(v, 'wedoTilt', expr.line, (x) => x.trim().toLowerCase())
              )
            };
            return id;
          }
          case 'microbit_button_pressed': {
            const id = createBlock('microbit_isButtonPressed', parentId, {}, {}, { line: expr.line });
            blocks[id].inputs = {
              BTN: compileMenuOrExpr(a[0], 'microbit_menu_buttons', 'buttons', 'A', id, (v) =>
                checkChoice(v, 'microbitButton', expr.line, (x) => {
                  const s = x.trim();
                  return s.toLowerCase() === 'any' ? 'any' : s.toUpperCase();
                })
              )
            };
            return id;
          }
          case 'microbit_tilted': {
            const id = createBlock('microbit_isTilted', parentId, {}, {}, { line: expr.line });
            blocks[id].inputs = {
              DIRECTION: compileMenuOrExpr(a[0], 'microbit_menu_tiltDirectionAny', 'tiltDirectionAny', 'any', id, (v) =>
                checkChoice(v, 'microbitTiltAny', expr.line, (x) => x.trim().toLowerCase())
              )
            };
            return id;
          }
          case 'microbit_tilt_angle': {
            const id = createBlock('microbit_getTiltAngle', parentId, {}, {}, { line: expr.line });
            blocks[id].inputs = {
              DIRECTION: compileMenuOrExpr(a[0], 'microbit_menu_tiltDirection', 'tiltDirection', 'front', id, (v) =>
                checkChoice(v, 'microbitTilt', expr.line, (x) => x.trim().toLowerCase())
              )
            };
            return id;
          }
          case 'ev3_motor_position': {
            const id = createBlock('ev3_getMotorPosition', parentId, {}, {}, { line: expr.line });
            blocks[id].inputs = {
              PORT: compileMenuOrExpr(a[0], 'ev3_menu_motorPorts', 'motorPorts', '0', id, (v) => {
                const port = checkChoice(v, 'ev3MotorPort', expr.line, (x) => x.trim().toUpperCase());
                return EV3_MOTOR_PORT_TO_ID[port];
              })
            };
            return id;
          }
          case 'ev3_button_pressed': {
            const id = createBlock('ev3_buttonPressed', parentId, {}, {}, { line: expr.line });
            blocks[id].inputs = {
              PORT: compileMenuOrExpr(a[0], 'ev3_menu_sensorPorts', 'sensorPorts', '0', id, (v) => {
                const port = checkChoice(v, 'ev3SensorPort', expr.line, (x) => String(x).trim());
                return EV3_SENSOR_PORT_TO_ID[port];
              })
            };
            return id;
          }
          case 'ev3_distance':
            return createBlock('ev3_getDistance', parentId, {}, {}, { line: expr.line });
          case 'ev3_brightness':
            return createBlock('ev3_getBrightness', parentId, {}, {}, { line: expr.line });
          case 'boost_motor_position': {
            const id = createBlock('boost_getMotorPosition', parentId, {}, {}, { line: expr.line });
            blocks[id].inputs = {
              MOTOR_REPORTER_ID: compileMenuOrExpr(a[0], 'boost_menu_MOTOR_REPORTER_ID', 'MOTOR_REPORTER_ID', 'A', id, (v) =>
                checkChoice(v, 'boostMotorReporter', expr.line, (x) => x.trim().toUpperCase())
              )
            };
            return id;
          }
          case 'boost_seeing_color': {
            const id = createBlock('boost_seeingColor', parentId, {}, {}, { line: expr.line });
            blocks[id].inputs = {
              COLOR: compileMenuOrExpr(a[0], 'boost_menu_COLOR', 'COLOR', 'any', id, (v) =>
                checkChoice(v, 'boostColor', expr.line, (x) => x.trim().toLowerCase())
              )
            };
            return id;
          }
          case 'boost_tilt_angle': {
            const id = createBlock('boost_getTiltAngle', parentId, {}, {}, { line: expr.line });
            blocks[id].inputs = {
              TILT_DIRECTION: compileMenuOrExpr(a[0], 'boost_menu_TILT_DIRECTION', 'TILT_DIRECTION', 'up', id, (v) =>
                checkChoice(v, 'boostTilt', expr.line, (x) => x.trim().toLowerCase())
              )
            };
            return id;
          }
          case 'gdx_force':
            return createBlock('gdxfor_getForce', parentId, {}, {}, { line: expr.line });
          case 'gdx_tilted': {
            const id = createBlock('gdxfor_isTilted', parentId, {}, {}, { line: expr.line });
            blocks[id].inputs = {
              TILT: compileMenuOrExpr(a[0], 'gdxfor_menu_tiltAnyOptions', 'tiltAnyOptions', 'any', id, (v) =>
                checkChoice(v, 'gdxTiltAny', expr.line, (x) => x.trim().toLowerCase())
              )
            };
            return id;
          }
          case 'gdx_tilt_angle': {
            const id = createBlock('gdxfor_getTilt', parentId, {}, {}, { line: expr.line });
            blocks[id].inputs = {
              TILT: compileMenuOrExpr(a[0], 'gdxfor_menu_tiltOptions', 'tiltOptions', 'front', id, (v) =>
                checkChoice(v, 'gdxTilt', expr.line, (x) => x.trim().toLowerCase())
              )
            };
            return id;
          }
          case 'gdx_falling':
            return createBlock('gdxfor_isFreeFalling', parentId, {}, {}, { line: expr.line });
          case 'gdx_spin_speed': {
            const id = createBlock('gdxfor_getSpinSpeed', parentId, {}, {}, { line: expr.line });
            blocks[id].inputs = {
              DIRECTION: compileMenuOrExpr(a[0], 'gdxfor_menu_axisOptions', 'axisOptions', 'x', id, (v) =>
                checkChoice(v, 'gdxAxis', expr.line, (x) => x.trim().toLowerCase())
              )
            };
            return id;
          }
          case 'gdx_acceleration': {
            const id = createBlock('gdxfor_getAcceleration', parentId, {}, {}, { line: expr.line });
            blocks[id].inputs = {
              DIRECTION: compileMenuOrExpr(a[0], 'gdxfor_menu_axisOptions', 'axisOptions', 'x', id, (v) =>
                checkChoice(v, 'gdxAxis', expr.line, (x) => x.trim().toLowerCase())
              )
            };
            return id;
          }
          case 'list_item':
          case 'local_list_item': {
            const listName = a[0] && a[0].value ? String(a[0].value) : 'list';
            const listId = ensureList(listName, expr.name === 'local_list_item');
            const id = createBlock('data_itemoflist', parentId, {}, { LIST: [listName, listId] }, { line: expr.line });
            blocks[id].inputs = { INDEX: compileInput(a[1], id, 7) };
            return id;
          }
          case 'list_length':
          case 'local_list_length': {
            const listName = a[0] && a[0].value ? String(a[0].value) : 'list';
            const listId = ensureList(listName, expr.name === 'local_list_length');
            return createBlock('data_lengthoflist', parentId, {}, { LIST: [listName, listId] }, { line: expr.line });
          }
          case 'list_contains':
          case 'local_list_contains': {
            const listName = a[0] && a[0].value ? String(a[0].value) : 'list';
            const listId = ensureList(listName, expr.name === 'local_list_contains');
            const id = createBlock('data_listcontainsitem', parentId, {}, { LIST: [listName, listId] }, { line: expr.line });
            blocks[id].inputs = { ITEM: compileInput(a[1], id, 10) };
            return id;
          }
          case 'list_index_of':
          case 'local_list_index_of': {
            const listName = a[0] && a[0].value ? String(a[0].value) : 'list';
            const listId = ensureList(listName, expr.name === 'local_list_index_of');
            const id = createBlock('data_itemnumoflist', parentId, {}, { LIST: [listName, listId] }, { line: expr.line });
            blocks[id].inputs = { ITEM: compileInput(a[1], id, 10) };
            return id;
          }
        }

        if (MATH_OP_ALIASES[expr.name]) {
          const opName = MATH_OP_ALIASES[expr.name];
          const id = createBlock('operator_mathop', parentId, {}, { OPERATOR: [opName, null] }, { line: expr.line });
          blocks[id].inputs = { NUM: compileInput(a[0], id, 4) };
          return id;
        }

        throw new CompileError(tr('err_unknown_reporter', { name: expr.name, line: expr.line }), expr.line);
      }
      throw new CompileError(tr('err_cannot_eval', { line: expr.line }), expr.line);
    }

    function astUsesVar(node, varName) {
      if (!node) return false;
      if (Array.isArray(node)) return node.some((n) => astUsesVar(n, varName));
      if (typeof node !== 'object') return false;
      if (
        (node.type === 'Var' || node.type === 'Assign' || node.type === 'ChangeVar') &&
        !node.isLocal &&
        node.name === varName
      ) {
        return true;
      }
      return Object.values(node).some((val) => val && typeof val === 'object' && astUsesVar(val, varName));
    }

    function compileStmtList(stmts, parentId) {
      let firstId = null;
      let prevId = parentId;

      for (const stmt of stmts) {
        if (stmt.type === 'Pass') continue;
        stmtTailId = null;
        currentLine = stmt.line;
        const id = compileStmt(stmt, prevId);
        const tailId = stmtTailId || id;
        stmtTailId = null;
        if (!id) continue;
        if (!firstId) firstId = id;
        if (prevId && prevId !== parentId) {
          blocks[prevId].next = id;
        }
        prevId = tailId;
      }
      return firstId;
    }

    function compileStmt(stmt, parentId) {
      if (stmt.type === 'Pass') return null;

      if (stmt.type === 'ListAssign') {
        const listId = ensureList(stmt.name, !!stmt.isLocal);
        const id = createBlock('data_replaceitemoflist', parentId, {}, { LIST: [stmt.name, listId] }, { line: stmt.line });
        blocks[id].inputs = {
          INDEX: compileInput(stmt.index, id, 7),
          ITEM: compileInput(stmt.value, id, 10)
        };
        attachBlockComment(id, stmt.line);
        return id;
      }
      if (stmt.type === 'Assign') {
        const varId = ensureVar(stmt.name, !!stmt.isLocal);
        const id = createBlock('data_setvariableto', parentId, {}, { VARIABLE: [getVarDisplayName(varId, stmt.name), varId] }, { line: stmt.line });
        blocks[id].inputs = { VALUE: compileInput(stmt.value, id, 10) };
        attachBlockComment(id, stmt.line);
        return id;
      }
      if (stmt.type === 'ChangeVar') {
        const varId = ensureVar(stmt.name, !!stmt.isLocal);
        const id = createBlock('data_changevariableby', parentId, {}, { VARIABLE: [getVarDisplayName(varId, stmt.name), varId] }, { line: stmt.line });
        blocks[id].inputs = { VALUE: compileInput(stmt.value, id, 4) };
        attachBlockComment(id, stmt.line);
        return id;
      }
      if (stmt.type === 'Repeat') {
        // "for i in range(n)" with a body that reads i: emit "set i to 0" before the loop and
        // "change i by 1" at the end of the body, so .sb3 matches the preview (i = 0..n-1).
        // Plain "for _ in range(n):" never creates a counter variable.
        const realBody = stmt.body.filter((st) => st.type !== 'Pass');
        const lastStmt = realBody[realBody.length - 1];
        const alreadyIncrements =
          lastStmt &&
          lastStmt.type === 'ChangeVar' &&
          !lastStmt.isLocal &&
          lastStmt.name === stmt.loopVar &&
          lastStmt.value &&
          lastStmt.value.type === 'Number' &&
          lastStmt.value.value === 1;
        const needsCounter =
          !!stmt.loopVar &&
          stmt.loopVar !== '_' &&
          !(activeProcedureParams && activeProcedureParams.has(stmt.loopVar)) &&
          astUsesVar(stmt.body, stmt.loopVar);
        let initId = null;
        let loopVarId = null;
        if (needsCounter) {
          loopVarId = ensureVar(stmt.loopVar, false);
          if (!alreadyIncrements) {
            initId = createBlock(
              'data_setvariableto',
              parentId,
              {},
              { VARIABLE: [stmt.loopVar, loopVarId] },
              { line: stmt.line }
            );
            blocks[initId].inputs = { VALUE: [1, [10, '0']] };
          }
        }
        const id = createBlock('control_repeat', initId || parentId, {}, {}, { line: stmt.line });
        blocks[id].inputs = { TIMES: compileInput(stmt.count, id, 4) };
        attachBlockComment(id, stmt.line);
        const subFirst = compileStmtList(stmt.body, id);
        if (subFirst) blocks[id].inputs.SUBSTACK = [2, subFirst];
        if (needsCounter && !alreadyIncrements && subFirst) {
          let lastId = subFirst;
          while (blocks[lastId].next) lastId = blocks[lastId].next;
          const incId = createBlock(
            'data_changevariableby',
            lastId,
            {},
            { VARIABLE: [stmt.loopVar, loopVarId] },
            { line: stmt.line }
          );
          blocks[incId].inputs = { VALUE: [1, [4, '1']] };
          blocks[lastId].next = incId;
        }
        if (initId) {
          blocks[initId].next = id;
          stmtTailId = id;
          return initId;
        }
        return id;
      }
      if (stmt.type === 'Forever') {
        const id = createBlock('control_forever', parentId, {}, {}, { line: stmt.line });
        attachBlockComment(id, stmt.line);
        const subFirst = compileStmtList(stmt.body, id);
        if (subFirst) blocks[id].inputs = { SUBSTACK: [2, subFirst] };
        return id;
      }
      if (stmt.type === 'RepeatUntil') {
        const id = createBlock('control_repeat_until', parentId, {}, {}, { line: stmt.line });
        blocks[id].inputs = { CONDITION: compileBoolInput(stmt.cond, id) };
        attachBlockComment(id, stmt.line);
        const subFirst = compileStmtList(stmt.body, id);
        if (subFirst) blocks[id].inputs.SUBSTACK = [2, subFirst];
        return id;
      }
      if (stmt.type === 'If') {
        const hasElse = stmt.elseBody && stmt.elseBody.some((s) => s.type !== 'Pass');
        const opcode = hasElse ? 'control_if_else' : 'control_if';
        const id = createBlock(opcode, parentId, {}, {}, { line: stmt.line });
        blocks[id].inputs = { CONDITION: compileBoolInput(stmt.cond, id) };
        attachBlockComment(id, stmt.line);
        const thenFirst = compileStmtList(stmt.thenBody, id);
        if (thenFirst) blocks[id].inputs.SUBSTACK = [2, thenFirst];
        if (hasElse) {
          const elseFirst = compileStmtList(stmt.elseBody, id);
          if (elseFirst) blocks[id].inputs.SUBSTACK2 = [2, elseFirst];
        }
        return id;
      }
      if (stmt.type === 'Call') {
        const id = compileCallStmt(stmt, parentId);
        if (id) attachBlockComment(id, stmt.line);
        return id;
      }
      throw new CompileError(tr('err_unsupported_stmt', { line: stmt.line }), stmt.line);
    }

    function compileCallStmt(stmt, parentId) {
      const a = stmt.args;
      checkTargetKind(stmt.name, stmt.line);

      // Check if calling a user-defined procedure (My Block)
      if (procedures[stmt.name]) {
        const proc = procedures[stmt.name];
        if (a.length !== proc.paramNames.length) {
          throw new CompileError(
            tr('err_arg_count', { name: stmt.name, expected: proc.paramNames.length, given: a.length, line: stmt.line }),
            stmt.line
          );
        }
        const id = createBlock(
          'procedures_call',
          parentId,
          {},
          {},
          {
            line: stmt.line,
            mutation: {
              tagName: 'mutation',
              children: [],
              proccode: proc.proccode,
              argumentids: JSON.stringify(proc.paramIds),
              warp: proc.warp ? 'true' : 'false'
            }
          }
        );
        const inputs = {};
        const argKinds = String(proc.proccode || '').match(/%[sb]/g) || [];
        proc.paramIds.forEach((pId, idx) => {
          if (argKinds[idx] === '%b') {
            // a number / text literal in a boolean slot counts as true unless it is 0, "" or "false"
            let argExpr = a[idx];
            if (argExpr && (argExpr.type === 'Number' || argExpr.type === 'String')) {
              const v = argExpr.value;
              argExpr = { type: 'Bool', value: !(v === 0 || v === '' || v === '0' || String(v).toLowerCase() === 'false'), line: argExpr.line };
            }
            inputs[pId] = compileBoolInput(argExpr, id) || [1, [10, '']];
          } else {
            inputs[pId] = compileInput(a[idx], id, 10);
          }
        });
        blocks[id].inputs = inputs;
        return id;
      }

      if (stmt.name === 'local_list') {
        const listName = a[0] && a[0].value ? String(a[0].value) : 'list';
        ensureLocalList(listName);
        return null;
      }

      const id = createBlock('placeholder', parentId, {}, {}, { line: stmt.line });

      const mapSimple = {
        move: ['motion_movesteps', 'STEPS', 4],
        turn_right: ['motion_turnright', 'DEGREES', 4],
        turn_left: ['motion_turnleft', 'DEGREES', 4],
        set_x: ['motion_setx', 'X', 4],
        set_y: ['motion_sety', 'Y', 4],
        change_x: ['motion_changexby', 'DX', 4],
        change_y: ['motion_changeyby', 'DY', 4],
        point_in_direction: ['motion_pointindirection', 'DIRECTION', 4],
        set_size: ['looks_setsizeto', 'SIZE', 4],
        change_size: ['looks_changesizeby', 'CHANGE', 4],
        set_volume: ['sound_setvolumeto', 'VOLUME', 4],
        change_volume: ['sound_changevolumeby', 'VOLUME', 4],
        wait: ['control_wait', 'DURATION', 4],
        ask: ['sensing_askandwait', 'QUESTION', 10],
        rest: ['music_restForBeats', 'BEATS', 4],
        set_tempo: ['music_setTempo', 'TEMPO', 4],
        change_tempo: ['music_changeTempo', 'TEMPO', 4],
        speak: ['text2speech_speakAndWait', 'WORDS', 10],
        set_video_transparency: ['videoSensing_setVideoTransparency', 'TRANSPARENCY', 4],
        wedo_set_light_color: ['wedo2_setLightHue', 'HUE', 4],
        microbit_display_text: ['microbit_displayText', 'TEXT', 10],
        boost_set_light_color: ['boost_setLightHue', 'HUE', 4]
      };

      if (mapSimple[stmt.name]) {
        const [op, inpName, shadowType] = mapSimple[stmt.name];
        blocks[id].opcode = op;
        blocks[id].inputs = { [inpName]: compileInput(a[0], id, shadowType) };
        return id;
      }

      switch (stmt.name) {
        case 'goto':
          if (a.length === 1) {
            blocks[id].opcode = 'motion_goto';
            blocks[id].inputs = {
              TO: compileMenuOrExpr(
                a[0],
                'motion_goto_menu',
                'TO',
                '_random_',
                id,
                (v) => (v === '' || v === 'random' ? '_random_' : v === 'mouse' ? '_mouse_' : v)
              )
            };
            return id;
          }
          blocks[id].opcode = 'motion_gotoxy';
          blocks[id].inputs = { X: compileInput(a[0], id, 4), Y: compileInput(a[1], id, 4) };
          return id;
        case 'goto_random':
          blocks[id].opcode = 'motion_goto';
          blocks[id].inputs = { TO: compileShadowMenu('motion_goto_menu', 'TO', '_random_', id) };
          return id;
        case 'goto_mouse':
          blocks[id].opcode = 'motion_goto';
          blocks[id].inputs = { TO: compileShadowMenu('motion_goto_menu', 'TO', '_mouse_', id) };
          return id;
        case 'glide':
          blocks[id].opcode = 'motion_glidesecstoxy';
          blocks[id].inputs = {
            SECS: compileInput(a[0], id, 4),
            X: compileInput(a[1], id, 4),
            Y: compileInput(a[2], id, 4)
          };
          return id;
        case 'glide_to':
          blocks[id].opcode = 'motion_glideto';
          blocks[id].inputs = {
            SECS: compileInput(a[0], id, 4),
            TO: compileMenuOrExpr(
              a[1],
              'motion_glideto_menu',
              'TO',
              '_random_',
              id,
              (v) => (v === '' || v === 'random' ? '_random_' : v === 'mouse' ? '_mouse_' : v)
            )
          };
          return id;
        case 'point_towards':
          blocks[id].opcode = 'motion_pointtowards';
          blocks[id].inputs = {
            TOWARDS: compileMenuOrExpr(
              a[0],
              'motion_pointtowards_menu',
              'TOWARDS',
              '_mouse_',
              id,
              (v) => (v === '' || v === 'mouse' ? '_mouse_' : v)
            )
          };
          return id;
        case 'if_on_edge_bounce':
          blocks[id].opcode = 'motion_ifonedgebounce';
          return id;
        case 'set_rotation_style': {
          const style = checkChoice(literalArg(a[0], 'all around', tr('what_rotation_style'), stmt.line), 'rotationStyle', stmt.line);
          blocks[id].opcode = 'motion_setrotationstyle';
          blocks[id].fields = { STYLE: [style, null] };
          return id;
        }
        case 'switch_backdrop':
          blocks[id].opcode = 'looks_switchbackdropto';
          blocks[id].inputs = {
            BACKDROP: compileMenuOrExpr(a[0], 'looks_backdrops', 'BACKDROP', 'backdrop1', id)
          };
          return id;
        case 'switch_backdrop_and_wait':
          blocks[id].opcode = 'looks_switchbackdroptoandwait';
          blocks[id].inputs = {
            BACKDROP: compileMenuOrExpr(a[0], 'looks_backdrops', 'BACKDROP', 'backdrop1', id)
          };
          return id;
        case 'next_backdrop':
          blocks[id].opcode = 'looks_nextbackdrop';
          return id;
        case 'go_to_layer': {
          const layer = a[0] && a[0].value ? String(a[0].value).toLowerCase() : 'front';
          blocks[id].opcode = 'looks_gotofrontback';
          blocks[id].fields = { FRONT_BACK: [layer === 'back' ? 'back' : 'front', null] };
          return id;
        }
        case 'change_layer': {
          const dir = a[0] && a[0].value ? String(a[0].value).toLowerCase() : 'forward';
          blocks[id].opcode = 'looks_goforwardbackwardlayers';
          blocks[id].fields = { FORWARD_BACKWARD: [dir === 'backward' ? 'backward' : 'forward', null] };
          blocks[id].inputs = { NUM: compileInput(a[1], id, 7) };
          return id;
        }
        case 'switch_costume':
          blocks[id].opcode = 'looks_switchcostumeto';
          blocks[id].inputs = {
            COSTUME: compileMenuOrExpr(a[0], 'looks_costume', 'COSTUME', 'costume1', id)
          };
          return id;
        case 'next_costume':
          blocks[id].opcode = 'looks_nextcostume';
          return id;
        case 'say':
          if (a.length >= 2) {
            blocks[id].opcode = 'looks_sayforsecs';
            blocks[id].inputs = { MESSAGE: compileInput(a[0], id, 10), SECS: compileInput(a[1], id, 4) };
          } else {
            blocks[id].opcode = 'looks_say';
            blocks[id].inputs = { MESSAGE: compileInput(a[0], id, 10) };
          }
          return id;
        case 'think':
          if (a.length >= 2) {
            blocks[id].opcode = 'looks_thinkforsecs';
            blocks[id].inputs = { MESSAGE: compileInput(a[0], id, 10), SECS: compileInput(a[1], id, 4) };
          } else {
            blocks[id].opcode = 'looks_think';
            blocks[id].inputs = { MESSAGE: compileInput(a[0], id, 10) };
          }
          return id;
        case 'set_effect': {
          const eff = checkChoice(literalArg(a[0], 'COLOR', tr('what_effect'), stmt.line), 'looksEffect', stmt.line, (v) => v.toUpperCase());
          blocks[id].opcode = 'looks_seteffectto';
          blocks[id].fields = { EFFECT: [eff, null] };
          blocks[id].inputs = { VALUE: compileInput(a[1], id, 4) };
          return id;
        }
        case 'change_effect': {
          const eff = checkChoice(literalArg(a[0], 'COLOR', tr('what_effect'), stmt.line), 'looksEffect', stmt.line, (v) => v.toUpperCase());
          blocks[id].opcode = 'looks_changeeffectby';
          blocks[id].fields = { EFFECT: [eff, null] };
          blocks[id].inputs = { CHANGE: compileInput(a[1], id, 4) };
          return id;
        }
        case 'clear_effects':
          blocks[id].opcode = 'looks_cleargraphiceffects';
          return id;
        case 'show':
          blocks[id].opcode = 'looks_show';
          return id;
        case 'hide':
          blocks[id].opcode = 'looks_hide';
          return id;
        case 'play_sound':
          if (!a[0]) referencedSounds.add('pop');
          else if (a[0].type === 'String' && a[0].value) referencedSounds.add(String(a[0].value));
          blocks[id].opcode = 'sound_play';
          blocks[id].inputs = {
            SOUND_MENU: compileMenuOrExpr(a[0], 'sound_sounds_menu', 'SOUND_MENU', 'pop', id)
          };
          return id;
        case 'play_sound_until_done':
          if (!a[0]) referencedSounds.add('pop');
          else if (a[0].type === 'String' && a[0].value) referencedSounds.add(String(a[0].value));
          blocks[id].opcode = 'sound_playuntildone';
          blocks[id].inputs = {
            SOUND_MENU: compileMenuOrExpr(a[0], 'sound_sounds_menu', 'SOUND_MENU', 'pop', id)
          };
          return id;
        case 'stop_all_sounds':
          blocks[id].opcode = 'sound_stopallsounds';
          return id;
        case 'set_sound_effect': {
          const eff = checkChoice(literalArg(a[0], 'PITCH', tr('what_sound_effect'), stmt.line), 'soundEffect', stmt.line, (v) => v.toUpperCase());
          blocks[id].opcode = 'sound_seteffectto';
          blocks[id].fields = { EFFECT: [eff, null] };
          blocks[id].inputs = { VALUE: compileInput(a[1], id, 4) };
          return id;
        }
        case 'change_sound_effect': {
          const eff = checkChoice(literalArg(a[0], 'PITCH', tr('what_sound_effect'), stmt.line), 'soundEffect', stmt.line, (v) => v.toUpperCase());
          blocks[id].opcode = 'sound_changeeffectby';
          blocks[id].fields = { EFFECT: [eff, null] };
          blocks[id].inputs = { VALUE: compileInput(a[1], id, 4) };
          return id;
        }
        case 'clear_sound_effects':
          blocks[id].opcode = 'sound_cleareffects';
          return id;
        case 'pen_clear':
          usesPen = true;
          blocks[id].opcode = 'pen_clear';
          return id;
        case 'pen_stamp':
          usesPen = true;
          blocks[id].opcode = 'pen_stamp';
          return id;
        case 'pen_down':
          usesPen = true;
          blocks[id].opcode = 'pen_penDown';
          return id;
        case 'pen_up':
          usesPen = true;
          blocks[id].opcode = 'pen_penUp';
          return id;
        case 'set_pen_color':
          usesPen = true;
          blocks[id].opcode = 'pen_setPenColorToColor';
          blocks[id].inputs = { COLOR: compileInput(a[0], id, 9) };
          return id;
        case 'set_pen_param': {
          usesPen = true;
          blocks[id].opcode = 'pen_setPenColorParamTo';
          blocks[id].inputs = {
            COLOR_PARAM: compileMenuOrExpr(a[0], 'pen_menu_colorParam', 'colorParam', 'color', id),
            VALUE: compileInput(a[1], id, 4)
          };
          return id;
        }
        case 'change_pen_param': {
          usesPen = true;
          blocks[id].opcode = 'pen_changePenColorParamBy';
          blocks[id].inputs = {
            COLOR_PARAM: compileMenuOrExpr(a[0], 'pen_menu_colorParam', 'colorParam', 'color', id),
            VALUE: compileInput(a[1], id, 4)
          };
          return id;
        }
        case 'set_pen_size':
          usesPen = true;
          blocks[id].opcode = 'pen_setPenSizeTo';
          blocks[id].inputs = { SIZE: compileInput(a[0], id, 4) };
          return id;
        case 'change_pen_size':
          usesPen = true;
          blocks[id].opcode = 'pen_changePenSizeBy';
          blocks[id].inputs = { SIZE: compileInput(a[0], id, 4) };
          return id;
        case 'wait_until':
          blocks[id].opcode = 'control_wait_until';
          blocks[id].inputs = { CONDITION: compileBoolInput(a[0], id) };
          return id;
        case 'stop': {
          const opt = checkChoice(literalArg(a[0], 'all', tr('what_stop'), stmt.line), 'stopOption', stmt.line);
          blocks[id].opcode = 'control_stop';
          blocks[id].fields = { STOP_OPTION: [opt, null] };
          blocks[id].mutation = {
            tagName: 'mutation',
            children: [],
            hasnext: String(opt === 'other scripts in sprite' || opt === 'other scripts in stage')
          };
          return id;
        }
        case 'create_clone':
          blocks[id].opcode = 'control_create_clone_of';
          blocks[id].inputs = {
            CLONE_OPTION: compileMenuOrExpr(
              a[0],
              'control_create_clone_of_menu',
              'CLONE_OPTION',
              '_myself_',
              id,
              (v) => (v === '' || v === 'myself' ? '_myself_' : v)
            )
          };
          return id;
        case 'delete_this_clone':
          blocks[id].opcode = 'control_delete_this_clone';
          return id;
        case 'set_drag_mode': {
          const mode = checkChoice(literalArg(a[0], 'draggable', tr('what_drag_mode'), stmt.line), 'dragMode', stmt.line);
          blocks[id].opcode = 'sensing_setdragmode';
          blocks[id].fields = { DRAG_MODE: [mode, null] };
          return id;
        }
        case 'reset_timer':
          blocks[id].opcode = 'sensing_resettimer';
          return id;
        case 'broadcast':
          blocks[id].opcode = 'event_broadcast';
          blocks[id].inputs = { BROADCAST_INPUT: compileBroadcastInput(a[0], id) };
          return id;
        case 'broadcast_and_wait':
          blocks[id].opcode = 'event_broadcastandwait';
          blocks[id].inputs = { BROADCAST_INPUT: compileBroadcastInput(a[0], id) };
          return id;
        case 'show_variable':
        case 'hide_variable': {
          const arg = a[0];
          const varName = arg && arg.type === 'Var' ? arg.name : arg && arg.value !== undefined ? String(arg.value) : 'var';
          const isLocal = !!(arg && arg.type === 'Var' && arg.isLocal);
          const varId = ensureVar(varName, isLocal);
          const canonName = getVarDisplayName(varId, varName);
          blocks[id].opcode = stmt.name === 'show_variable' ? 'data_showvariable' : 'data_hidevariable';
          blocks[id].fields = { VARIABLE: [canonName, varId] };
          ensureMonitor('variable', canonName, varId);
          return id;
        }
        case 'show_list':
        case 'hide_list': {
          const listName = a[0] && a[0].value ? String(a[0].value) : 'list';
          const listId = ensureList(listName);
          blocks[id].opcode = stmt.name === 'show_list' ? 'data_showlist' : 'data_hidelist';
          blocks[id].fields = { LIST: [listName, listId] };
          ensureMonitor('list', listName, listId);
          return id;
        }
        case 'play_drum':
          blocks[id].opcode = 'music_playDrumForBeats';
          blocks[id].inputs = {
            DRUM: compileNumMenuOrExpr(a[0], 'music_menu_DRUM', 'DRUM', '1', id, tr('what_drum'), stmt.line),
            BEATS: compileInput(a[1], id, 4)
          };
          return id;
        case 'play_note':
          blocks[id].opcode = 'music_playNoteForBeats';
          blocks[id].inputs = {
            NOTE: compileNumMenuOrExpr(a[0], 'note', 'NOTE', '60', id, tr('what_note'), stmt.line),
            BEATS: compileInput(a[1], id, 4)
          };
          return id;
        case 'set_instrument':
          blocks[id].opcode = 'music_setInstrument';
          blocks[id].inputs = {
            INSTRUMENT: compileNumMenuOrExpr(a[0], 'music_menu_INSTRUMENT', 'INSTRUMENT', '1', id, tr('what_instrument'), stmt.line)
          };
          return id;
        case 'set_voice':
          blocks[id].opcode = 'text2speech_setVoice';
          blocks[id].inputs = {
            VOICES: compileMenuOrExpr(a[0], 'text2speech_menu_voices', 'voices', 'ALTO', id, (v) =>
              checkChoice(v, 'ttsVoice', stmt.line, (x) => x.toUpperCase())
            )
          };
          return id;
        case 'set_language':
          blocks[id].opcode = 'text2speech_setLanguage';
          blocks[id].inputs = {
            LANGUAGE: compileMenuOrExpr(a[0], 'text2speech_menu_languages', 'languages', 'en', id)
          };
          return id;
        case 'video_toggle':
          blocks[id].opcode = 'videoSensing_videoToggle';
          blocks[id].inputs = {
            VIDEO_STATE: compileMenuOrExpr(a[0], 'videoSensing_menu_VIDEO_STATE', 'VIDEO_STATE', 'on', id, (v) =>
              checkChoice(v, 'videoState', stmt.line, (x) => x.trim().toLowerCase())
            )
          };
          return id;
        case 'wedo_motor_on_for':
          blocks[id].opcode = 'wedo2_motorOnFor';
          blocks[id].inputs = {
            MOTOR_ID: compileMenuOrExpr(a[0], 'wedo2_menu_MOTOR_ID', 'MOTOR_ID', 'motor', id, (v) =>
              checkChoice(v, 'wedoMotor', stmt.line, (x) => {
                const s = x.trim();
                if (/^motor a$/i.test(s)) return 'motor A';
                if (/^motor b$/i.test(s)) return 'motor B';
                if (/^all motors$/i.test(s)) return 'all motors';
                if (/^motor$/i.test(s)) return 'motor';
                return s;
              })
            ),
            DURATION: compileInput(a[1], id, 4)
          };
          return id;
        case 'wedo_motor_on':
          blocks[id].opcode = 'wedo2_motorOn';
          blocks[id].inputs = {
            MOTOR_ID: compileMenuOrExpr(a[0], 'wedo2_menu_MOTOR_ID', 'MOTOR_ID', 'motor', id, (v) =>
              checkChoice(v, 'wedoMotor', stmt.line, (x) => {
                const s = x.trim();
                if (/^motor a$/i.test(s)) return 'motor A';
                if (/^motor b$/i.test(s)) return 'motor B';
                if (/^all motors$/i.test(s)) return 'all motors';
                if (/^motor$/i.test(s)) return 'motor';
                return s;
              })
            )
          };
          return id;
        case 'wedo_motor_off':
          blocks[id].opcode = 'wedo2_motorOff';
          blocks[id].inputs = {
            MOTOR_ID: compileMenuOrExpr(a[0], 'wedo2_menu_MOTOR_ID', 'MOTOR_ID', 'motor', id, (v) =>
              checkChoice(v, 'wedoMotor', stmt.line, (x) => {
                const s = x.trim();
                if (/^motor a$/i.test(s)) return 'motor A';
                if (/^motor b$/i.test(s)) return 'motor B';
                if (/^all motors$/i.test(s)) return 'all motors';
                if (/^motor$/i.test(s)) return 'motor';
                return s;
              })
            )
          };
          return id;
        case 'wedo_set_motor_power':
          blocks[id].opcode = 'wedo2_startMotorPower';
          blocks[id].inputs = {
            MOTOR_ID: compileMenuOrExpr(a[0], 'wedo2_menu_MOTOR_ID', 'MOTOR_ID', 'motor', id, (v) =>
              checkChoice(v, 'wedoMotor', stmt.line, (x) => {
                const s = x.trim();
                if (/^motor a$/i.test(s)) return 'motor A';
                if (/^motor b$/i.test(s)) return 'motor B';
                if (/^all motors$/i.test(s)) return 'all motors';
                if (/^motor$/i.test(s)) return 'motor';
                return s;
              })
            ),
            POWER: compileInput(a[1], id, 4)
          };
          return id;
        case 'wedo_set_motor_direction':
          blocks[id].opcode = 'wedo2_setMotorDirection';
          blocks[id].inputs = {
            MOTOR_ID: compileMenuOrExpr(a[0], 'wedo2_menu_MOTOR_ID', 'MOTOR_ID', 'motor', id, (v) =>
              checkChoice(v, 'wedoMotor', stmt.line, (x) => {
                const s = x.trim();
                if (/^motor a$/i.test(s)) return 'motor A';
                if (/^motor b$/i.test(s)) return 'motor B';
                if (/^all motors$/i.test(s)) return 'all motors';
                if (/^motor$/i.test(s)) return 'motor';
                return s;
              })
            ),
            MOTOR_DIRECTION: compileMenuOrExpr(a[1], 'wedo2_menu_MOTOR_DIRECTION', 'MOTOR_DIRECTION', 'this way', id, (v) =>
              checkChoice(v, 'wedoDirection', stmt.line, (x) => x.trim().toLowerCase())
            )
          };
          return id;
        case 'microbit_display':
          blocks[id].opcode = 'microbit_displaySymbol';
          blocks[id].inputs = {
            MATRIX: compileMenuOrExpr(a[0], 'matrix', 'MATRIX', '0101011111111110111000100', id, (v) => {
              const clean = String(v).replace(/\s+/g, '');
              if (!/^[01]{25}$/.test(clean)) {
                throw new CompileError(
                  tr('err_bad_choice', { value: v, what: '5x5 matrix', line: stmt.line, allowed: '"0101011111111110111000100" (25x 0/1)' }),
                  stmt.line
                );
              }
              return clean;
            })
          };
          return id;
        case 'microbit_clear_display':
          blocks[id].opcode = 'microbit_displayClear';
          return id;
        case 'ev3_motor_clockwise':
          blocks[id].opcode = 'ev3_motorTurnClockwise';
          blocks[id].inputs = {
            PORT: compileMenuOrExpr(a[0], 'ev3_menu_motorPorts', 'motorPorts', '0', id, (v) => {
              const port = checkChoice(v, 'ev3MotorPort', stmt.line, (x) => x.trim().toUpperCase());
              return EV3_MOTOR_PORT_TO_ID[port];
            }),
            TIME: compileInput(a[1], id, 4)
          };
          return id;
        case 'ev3_motor_counter_clockwise':
          blocks[id].opcode = 'ev3_motorTurnCounterClockwise';
          blocks[id].inputs = {
            PORT: compileMenuOrExpr(a[0], 'ev3_menu_motorPorts', 'motorPorts', '0', id, (v) => {
              const port = checkChoice(v, 'ev3MotorPort', stmt.line, (x) => x.trim().toUpperCase());
              return EV3_MOTOR_PORT_TO_ID[port];
            }),
            TIME: compileInput(a[1], id, 4)
          };
          return id;
        case 'ev3_set_motor_power':
          blocks[id].opcode = 'ev3_motorSetPower';
          blocks[id].inputs = {
            PORT: compileMenuOrExpr(a[0], 'ev3_menu_motorPorts', 'motorPorts', '0', id, (v) => {
              const port = checkChoice(v, 'ev3MotorPort', stmt.line, (x) => x.trim().toUpperCase());
              return EV3_MOTOR_PORT_TO_ID[port];
            }),
            POWER: compileInput(a[1], id, 4)
          };
          return id;
        case 'ev3_beep':
          blocks[id].opcode = 'ev3_beep';
          blocks[id].inputs = {
            NOTE: compileNumMenuOrExpr(a[0], 'note', 'NOTE', '60', id, tr('what_note'), stmt.line),
            TIME: compileInput(a[1], id, 4)
          };
          return id;
        case 'boost_motor_on_for':
          blocks[id].opcode = 'boost_motorOnFor';
          blocks[id].inputs = {
            MOTOR_ID: compileMenuOrExpr(a[0], 'boost_menu_MOTOR_ID', 'MOTOR_ID', 'A', id, (v) =>
              checkChoice(v, 'boostMotor', stmt.line, (x) => (x.trim().toLowerCase() === 'all' ? 'all' : x.trim().toUpperCase()))
            ),
            DURATION: compileInput(a[1], id, 4)
          };
          return id;
        case 'boost_motor_on_for_rotation':
          blocks[id].opcode = 'boost_motorOnForRotation';
          blocks[id].inputs = {
            MOTOR_ID: compileMenuOrExpr(a[0], 'boost_menu_MOTOR_ID', 'MOTOR_ID', 'A', id, (v) =>
              checkChoice(v, 'boostMotor', stmt.line, (x) => (x.trim().toLowerCase() === 'all' ? 'all' : x.trim().toUpperCase()))
            ),
            ROTATION: compileInput(a[1], id, 4)
          };
          return id;
        case 'boost_motor_on':
          blocks[id].opcode = 'boost_motorOn';
          blocks[id].inputs = {
            MOTOR_ID: compileMenuOrExpr(a[0], 'boost_menu_MOTOR_ID', 'MOTOR_ID', 'A', id, (v) =>
              checkChoice(v, 'boostMotor', stmt.line, (x) => (x.trim().toLowerCase() === 'all' ? 'all' : x.trim().toUpperCase()))
            )
          };
          return id;
        case 'boost_motor_off':
          blocks[id].opcode = 'boost_motorOff';
          blocks[id].inputs = {
            MOTOR_ID: compileMenuOrExpr(a[0], 'boost_menu_MOTOR_ID', 'MOTOR_ID', 'A', id, (v) =>
              checkChoice(v, 'boostMotor', stmt.line, (x) => (x.trim().toLowerCase() === 'all' ? 'all' : x.trim().toUpperCase()))
            )
          };
          return id;
        case 'boost_set_motor_speed':
          blocks[id].opcode = 'boost_setMotorPower';
          blocks[id].inputs = {
            MOTOR_ID: compileMenuOrExpr(a[0], 'boost_menu_MOTOR_ID', 'MOTOR_ID', 'A', id, (v) =>
              checkChoice(v, 'boostMotor', stmt.line, (x) => (x.trim().toLowerCase() === 'all' ? 'all' : x.trim().toUpperCase()))
            ),
            POWER: compileInput(a[1], id, 4)
          };
          return id;
        case 'boost_set_motor_direction':
          blocks[id].opcode = 'boost_setMotorDirection';
          blocks[id].inputs = {
            MOTOR_ID: compileMenuOrExpr(a[0], 'boost_menu_MOTOR_ID', 'MOTOR_ID', 'A', id, (v) =>
              checkChoice(v, 'boostMotor', stmt.line, (x) => (x.trim().toLowerCase() === 'all' ? 'all' : x.trim().toUpperCase()))
            ),
            MOTOR_DIRECTION: compileMenuOrExpr(a[1], 'boost_menu_MOTOR_DIRECTION', 'MOTOR_DIRECTION', 'this way', id, (v) =>
              checkChoice(v, 'boostDirection', stmt.line, (x) => x.trim().toLowerCase())
            )
          };
          return id;
        case 'list_add':
        case 'local_list_add': {
          const listName = a[0] && a[0].value ? String(a[0].value) : 'list';
          const listId = ensureList(listName, stmt.name === 'local_list_add');
          blocks[id].opcode = 'data_addtolist';
          blocks[id].fields = { LIST: [listName, listId] };
          blocks[id].inputs = { ITEM: compileInput(a[1], id, 10) };
          return id;
        }
        case 'list_delete':
        case 'local_list_delete': {
          const listName = a[0] && a[0].value ? String(a[0].value) : 'list';
          const listId = ensureList(listName, stmt.name === 'local_list_delete');
          blocks[id].opcode = 'data_deleteoflist';
          blocks[id].fields = { LIST: [listName, listId] };
          blocks[id].inputs = { INDEX: compileInput(a[1], id, 7) };
          return id;
        }
        case 'list_clear':
        case 'local_list_clear': {
          const listName = a[0] && a[0].value ? String(a[0].value) : 'list';
          const listId = ensureList(listName, stmt.name === 'local_list_clear');
          blocks[id].opcode = 'data_deletealloflist';
          blocks[id].fields = { LIST: [listName, listId] };
          return id;
        }
        case 'list_insert':
        case 'local_list_insert': {
          const listName = a[0] && a[0].value ? String(a[0].value) : 'list';
          const listId = ensureList(listName, stmt.name === 'local_list_insert');
          blocks[id].opcode = 'data_insertatlist';
          blocks[id].fields = { LIST: [listName, listId] };
          blocks[id].inputs = {
            INDEX: compileInput(a[1], id, 7),
            ITEM: compileInput(a[2], id, 10)
          };
          return id;
        }
        case 'list_replace':
        case 'local_list_replace': {
          const listName = a[0] && a[0].value ? String(a[0].value) : 'list';
          const listId = ensureList(listName, stmt.name === 'local_list_replace');
          blocks[id].opcode = 'data_replaceitemoflist';
          blocks[id].fields = { LIST: [listName, listId] };
          blocks[id].inputs = {
            INDEX: compileInput(a[1], id, 7),
            ITEM: compileInput(a[2], id, 10)
          };
          return id;
        }
        default:
          throw new CompileError(tr('err_unknown_command', { name: stmt.name, line: stmt.line }), stmt.line);
      }
    }

    // Pass 1: Register all ProcDef nodes and local list declarations
    function scanLocalLists(node) {
      if (!node) return;
      if (Array.isArray(node)) {
        node.forEach(scanLocalLists);
        return;
      }
      if (typeof node !== 'object') return;
      if (node.type === 'ListIndex' || node.type === 'ListAssign') {
        if (node.isLocal) declaredLocalLists.add(String(node.name));
        else knownGlobalLists.add(String(node.name));
      } else if (node.type === 'Call' && node.args && node.args[0] && node.args[0].value) {
        if (node.name === 'local_list' || node.name.startsWith('local_list_')) {
          declaredLocalLists.add(String(node.args[0].value));
        } else if (node.name.startsWith('list_') || node.name === 'show_list' || node.name === 'hide_list') {
          knownGlobalLists.add(String(node.args[0].value));
        }
      }
      Object.values(node).forEach((v) => {
        if (v && typeof v === 'object') scanLocalLists(v);
      });
    }
    scanLocalLists(ast);

    for (const rawProc of raw.procedures) {
      procedures[rawProc.fnName] = rawProc;
    }

    for (const node of ast) {
      if (node.type === 'ProcDef') {
        if (procedures[node.fnName] && procedures[node.fnName].raw) {
          throw new CompileError(
            tr('err_proc_conflict', { name: node.fnName, line: node.line }),
            node.line
          );
        }
        const paramIds = node.params.map((p) => `arg_${node.fnName}_${p}`);
        const paramTypes = node.params.map((_, i) => (node.paramTypes && node.paramTypes[i]) || 'any');
        const proccode =
          node.params.length > 0
            ? `${node.fnName} ${paramTypes.map((t) => (t === 'bool' ? '%b' : '%s')).join(' ')}`
            : node.fnName;
        procedures[node.fnName] = {
          fnName: node.fnName,
          paramNames: node.params,
          paramTypes,
          paramIds,
          proccode,
          warp: !!node.warp
        };
      }
    }

    // Pass 2: Compile top-level ProcDef and Handler nodes
    let yOffset = 40;
    for (const node of ast) {
      if (node.type === 'ProcDef') {
        const proc = procedures[node.fnName];
        const defId = createBlock(
          'procedures_definition',
          null,
          {},
          {},
          { topLevel: true, x: 40, y: yOffset, line: node.line }
        );
        attachBlockComment(defId, node.line);
        const protoInputs = {};
        const protoId = createBlock(
          'procedures_prototype',
          defId,
          protoInputs,
          {},
          {
            shadow: true,
            mutation: {
              tagName: 'mutation',
              children: [],
              proccode: proc.proccode,
              argumentids: JSON.stringify(proc.paramIds),
              argumentnames: JSON.stringify(proc.paramNames),
              argumentdefaults: JSON.stringify(proc.paramNames.map((_, i) => (proc.paramTypes[i] === 'bool' ? 'false' : ''))),
              warp: proc.warp ? 'true' : 'false'
            }
          }
        );
        proc.paramNames.forEach((pName, i) => {
          const argShadowId = createBlock(
            proc.paramTypes[i] === 'bool' ? 'argument_reporter_boolean' : 'argument_reporter_string_number',
            protoId,
            {},
            { VALUE: [pName, null] },
            { shadow: true }
          );
          protoInputs[proc.paramIds[i]] = [1, argShadowId];
        });
        blocks[defId].inputs = { custom_block: [1, protoId] };

        activeProcedureParams = new Set(proc.paramNames);
        activeProcedureBoolParams = new Set(proc.paramNames.filter((_, i) => proc.paramTypes[i] === 'bool'));
        const firstBodyId = compileStmtList(node.body, defId);
        activeProcedureParams = null;
        activeProcedureBoolParams = null;

        if (firstBodyId) {
          blocks[defId].next = firstBodyId;
        }
        yOffset += 220;
        continue;
      }

      const h = node;
      let hatId;
      if (h.decorator === 'when_flag_clicked') {
        hatId = createBlock('event_whenflagclicked', null, {}, {}, { topLevel: true, x: 40, y: yOffset, line: h.line });
      } else if (h.decorator === 'when_key_pressed') {
        const key = h.decArgs[0]
          ? checkKeyOption(literalArg(h.decArgs[0], 'space', tr('what_key'), h.line), h.line)
          : 'space';
        hatId = createBlock(
          'event_whenkeypressed',
          null,
          {},
          { KEY_OPTION: [key, null] },
          { topLevel: true, x: 40, y: yOffset, line: h.line }
        );
      } else if (h.decorator === 'when_this_sprite_clicked' || h.decorator === 'when_stage_clicked') {
        const op = target.isStage ? 'event_whenstageclicked' : 'event_whenthisspriteclicked';
        hatId = createBlock(op, null, {}, {}, { topLevel: true, x: 40, y: yOffset, line: h.line });
      } else if (h.decorator === 'when_backdrop_switches') {
        const bg = h.decArgs[0] ? String(h.decArgs[0].value) : 'backdrop1';
        hatId = createBlock(
          'event_whenbackdropswitchesto',
          null,
          {},
          { BACKDROP: [bg, null] },
          { topLevel: true, x: 40, y: yOffset, line: h.line }
        );
      } else if (h.decorator === 'when_message_received') {
        const msg = h.decArgs[0] ? String(h.decArgs[0].value) : 'message1';
        const bId = ensureBroadcast(msg);
        hatId = createBlock(
          'event_whenbroadcastreceived',
          null,
          {},
          { BROADCAST_OPTION: [msg, bId] },
          { topLevel: true, x: 40, y: yOffset, line: h.line }
        );
      } else if (h.decorator === 'when_greater_than') {
        const sensor = checkChoice(
          literalArg(h.decArgs[0], 'LOUDNESS', tr('what_sensor'), h.line),
          'greaterThan',
          h.line,
          (v) => v.toUpperCase()
        );
        hatId = createBlock(
          'event_whengreaterthan',
          null,
          {},
          { WHENGREATERTHANMENU: [sensor, null] },
          { topLevel: true, x: 40, y: yOffset, line: h.line }
        );
        blocks[hatId].inputs = {
          VALUE: compileInput(h.decArgs[1], hatId, 4)
        };
      } else if (h.decorator === 'when_touching') {
        if (target.isStage) {
          throw new CompileError(tr('err_touching_stage', { line: h.line }), h.line);
        }
        const touchRaw = literalArg(h.decArgs[0], '_mouse_', tr('what_touch_object'), h.line);
        const touchVal = touchRaw === 'edge' ? '_edge_' : touchRaw === 'mouse' ? '_mouse_' : touchRaw;
        hatId = createBlock('event_whentouchingobject', null, {}, {}, { topLevel: true, x: 40, y: yOffset, line: h.line });
        blocks[hatId].inputs = {
          TOUCHINGOBJECTMENU: compileShadowMenu('event_touchingobjectmenu', 'TOUCHINGOBJECTMENU', touchVal, hatId)
        };
      } else if (h.decorator === 'when_cloned') {
        if (target.isStage) {
          throw new CompileError(tr('err_cloned_stage', { line: h.line }), h.line);
        }
        hatId = createBlock('control_start_as_clone', null, {}, {}, { topLevel: true, x: 40, y: yOffset, line: h.line });
      } else if (h.decorator === 'when_video_motion_greater_than') {
        hatId = createBlock('videoSensing_whenMotionGreaterThan', null, {}, {}, { topLevel: true, x: 40, y: yOffset, line: h.line });
        blocks[hatId].inputs = {
          REFERENCE: compileInput(h.decArgs[0] || { type: 'Number', value: 10, line: h.line }, hatId, 4)
        };
      } else if (h.decorator === 'when_makey_key_pressed') {
        const normMakeyKey = (x) => {
          const s = String(x).trim().toLowerCase();
          if (s === 'space') return 'SPACE';
          if (s === 'up' || s === 'up arrow') return 'UP';
          if (s === 'down' || s === 'down arrow') return 'DOWN';
          if (s === 'left' || s === 'left arrow') return 'LEFT';
          if (s === 'right' || s === 'right arrow') return 'RIGHT';
          if (/^[wasdfg]$/.test(s)) return s;
          return x;
        };
        hatId = createBlock('makeymakey_whenMakeyKeyPressed', null, {}, {}, { topLevel: true, x: 40, y: yOffset, line: h.line });
        blocks[hatId].inputs = {
          KEY: compileMenuOrExpr(h.decArgs[0], 'makeymakey_menu_KEY', 'KEY', 'SPACE', hatId, (v) =>
            checkChoice(v, 'makeyKey', h.line, normMakeyKey)
          )
        };
      } else if (h.decorator === 'when_makey_sequence_pressed') {
        hatId = createBlock('makeymakey_whenCodePressed', null, {}, {}, { topLevel: true, x: 40, y: yOffset, line: h.line });
        blocks[hatId].inputs = {
          SEQUENCE: compileMenuOrExpr(h.decArgs[0], 'makeymakey_menu_SEQUENCE', 'SEQUENCE', 'LEFT UP RIGHT', hatId, (v) =>
            checkChoice(v, 'makeySequence', h.line, (x) => String(x).trim().replace(/\s+/g, ' ').toUpperCase())
          )
        };
      } else if (h.decorator === 'when_wedo_distance') {
        hatId = createBlock('wedo2_whenDistance', null, {}, {}, { topLevel: true, x: 40, y: yOffset, line: h.line });
        blocks[hatId].inputs = {
          OP: compileMenuOrExpr(h.decArgs[0], 'wedo2_menu_OP', 'OP', '<', hatId, (v) =>
            checkChoice(v, 'wedoOp', h.line, (x) => x.trim())
          ),
          REFERENCE: compileInput(h.decArgs[1] || { type: 'Number', value: 50, line: h.line }, hatId, 4)
        };
      } else if (h.decorator === 'when_wedo_tilted') {
        hatId = createBlock('wedo2_whenTilted', null, {}, {}, { topLevel: true, x: 40, y: yOffset, line: h.line });
        blocks[hatId].inputs = {
          TILT_DIRECTION_ANY: compileMenuOrExpr(h.decArgs[0], 'wedo2_menu_TILT_DIRECTION_ANY', 'TILT_DIRECTION_ANY', 'any', hatId, (v) =>
            checkChoice(v, 'wedoTiltAny', h.line, (x) => x.trim().toLowerCase())
          )
        };
      } else if (h.decorator === 'when_microbit_button_pressed') {
        hatId = createBlock('microbit_whenButtonPressed', null, {}, {}, { topLevel: true, x: 40, y: yOffset, line: h.line });
        blocks[hatId].inputs = {
          BTN: compileMenuOrExpr(h.decArgs[0], 'microbit_menu_buttons', 'buttons', 'A', hatId, (v) =>
            checkChoice(v, 'microbitButton', h.line, (x) => {
              const s = x.trim();
              return s.toLowerCase() === 'any' ? 'any' : s.toUpperCase();
            })
          )
        };
      } else if (h.decorator === 'when_microbit_gesture') {
        hatId = createBlock('microbit_whenGesture', null, {}, {}, { topLevel: true, x: 40, y: yOffset, line: h.line });
        blocks[hatId].inputs = {
          GESTURE: compileMenuOrExpr(h.decArgs[0], 'microbit_menu_gestures', 'gestures', 'moved', hatId, (v) =>
            checkChoice(v, 'microbitGesture', h.line, (x) => x.trim().toLowerCase())
          )
        };
      } else if (h.decorator === 'when_microbit_tilted') {
        hatId = createBlock('microbit_whenTilted', null, {}, {}, { topLevel: true, x: 40, y: yOffset, line: h.line });
        blocks[hatId].inputs = {
          DIRECTION: compileMenuOrExpr(h.decArgs[0], 'microbit_menu_tiltDirectionAny', 'tiltDirectionAny', 'any', hatId, (v) =>
            checkChoice(v, 'microbitTiltAny', h.line, (x) => x.trim().toLowerCase())
          )
        };
      } else if (h.decorator === 'when_microbit_pin_connected') {
        hatId = createBlock('microbit_whenPinConnected', null, {}, {}, { topLevel: true, x: 40, y: yOffset, line: h.line });
        blocks[hatId].inputs = {
          PIN: compileMenuOrExpr(h.decArgs[0], 'microbit_menu_touchPins', 'touchPins', '0', hatId, (v) =>
            checkChoice(v, 'microbitPin', h.line, (x) => String(x).trim())
          )
        };
      } else if (h.decorator === 'when_ev3_button_pressed') {
        hatId = createBlock('ev3_whenButtonPressed', null, {}, {}, { topLevel: true, x: 40, y: yOffset, line: h.line });
        blocks[hatId].inputs = {
          PORT: compileMenuOrExpr(h.decArgs[0], 'ev3_menu_sensorPorts', 'sensorPorts', '0', hatId, (v) => {
            const port = checkChoice(v, 'ev3SensorPort', h.line, (x) => String(x).trim());
            return EV3_SENSOR_PORT_TO_ID[port];
          })
        };
      } else if (h.decorator === 'when_ev3_distance_less_than') {
        hatId = createBlock('ev3_whenDistanceLessThan', null, {}, {}, { topLevel: true, x: 40, y: yOffset, line: h.line });
        blocks[hatId].inputs = {
          DISTANCE: compileInput(h.decArgs[0] || { type: 'Number', value: 5, line: h.line }, hatId, 4)
        };
      } else if (h.decorator === 'when_ev3_brightness_less_than') {
        hatId = createBlock('ev3_whenBrightnessLessThan', null, {}, {}, { topLevel: true, x: 40, y: yOffset, line: h.line });
        blocks[hatId].inputs = {
          DISTANCE: compileInput(h.decArgs[0] || { type: 'Number', value: 50, line: h.line }, hatId, 4)
        };
      } else if (h.decorator === 'when_boost_color') {
        hatId = createBlock('boost_whenColor', null, {}, {}, { topLevel: true, x: 40, y: yOffset, line: h.line });
        blocks[hatId].inputs = {
          COLOR: compileMenuOrExpr(h.decArgs[0], 'boost_menu_COLOR', 'COLOR', 'any', hatId, (v) =>
            checkChoice(v, 'boostColor', h.line, (x) => x.trim().toLowerCase())
          )
        };
      } else if (h.decorator === 'when_boost_tilted') {
        hatId = createBlock('boost_whenTilted', null, {}, {}, { topLevel: true, x: 40, y: yOffset, line: h.line });
        blocks[hatId].inputs = {
          TILT_DIRECTION_ANY: compileMenuOrExpr(h.decArgs[0], 'boost_menu_TILT_DIRECTION_ANY', 'TILT_DIRECTION_ANY', 'any', hatId, (v) =>
            checkChoice(v, 'boostTiltAny', h.line, (x) => x.trim().toLowerCase())
          )
        };
      } else if (h.decorator === 'when_gdx_gesture') {
        hatId = createBlock('gdxfor_whenGesture', null, {}, {}, { topLevel: true, x: 40, y: yOffset, line: h.line });
        blocks[hatId].inputs = {
          GESTURE: compileMenuOrExpr(h.decArgs[0], 'gdxfor_menu_gestureOptions', 'gestureOptions', 'shaken', hatId, (v) =>
            checkChoice(v, 'gdxGesture', h.line, (x) => x.trim().toLowerCase())
          )
        };
      } else if (h.decorator === 'when_gdx_force') {
        hatId = createBlock('gdxfor_whenForcePushedOrPulled', null, {}, {}, { topLevel: true, x: 40, y: yOffset, line: h.line });
        blocks[hatId].inputs = {
          PUSH_PULL: compileMenuOrExpr(h.decArgs[0], 'gdxfor_menu_pushPullOptions', 'pushPullOptions', 'pushed', hatId, (v) =>
            checkChoice(v, 'gdxPushPull', h.line, (x) => x.trim().toLowerCase())
          )
        };
      } else if (h.decorator === 'when_gdx_tilted') {
        hatId = createBlock('gdxfor_whenTilted', null, {}, {}, { topLevel: true, x: 40, y: yOffset, line: h.line });
        blocks[hatId].inputs = {
          TILT: compileMenuOrExpr(h.decArgs[0], 'gdxfor_menu_tiltAnyOptions', 'tiltAnyOptions', 'any', hatId, (v) =>
            checkChoice(v, 'gdxTiltAny', h.line, (x) => x.trim().toLowerCase())
          )
        };
      } else {
        throw new CompileError(tr('err_unknown_decorator', { decorator: h.decorator, line: h.line }), h.line);
      }

      attachBlockComment(hatId, h.line);
      const firstBodyId = compileStmtList(h.body, hatId);
      if (firstBodyId) {
        blocks[hatId].next = firstBodyId;
      }
      yOffset += 220;
    }

    // Re-attach preserved raw scripts (collision-free ids) and fix up comments
    const rawIdMap = mergeRawScripts();
    function mergeRawScripts() {
      const idMap = {};
      const rawIds = Object.keys(raw.blocks);
      const taken = new Set(Object.keys(blocks));
      for (const id of rawIds) {
        let newId = id;
        if (taken.has(newId)) {
          let n = 1;
          newId = `raw_${id}`;
          while (taken.has(newId) || raw.blocks[newId] !== undefined) newId = `raw_${id}_${n++}`;
        }
        taken.add(newId);
        idMap[id] = newId;
      }
      const remap = (ref) => (typeof ref === 'string' && idMap[ref] !== undefined ? idMap[ref] : ref);
      for (const id of rawIds) {
        const src = raw.blocks[id];
        const copy = { ...src };
        if (src.parent !== undefined) copy.parent = remap(src.parent);
        if (src.next !== undefined) copy.next = remap(src.next);
        if (src.inputs) {
          copy.inputs = {};
          for (const [k, inp] of Object.entries(src.inputs)) {
            copy.inputs[k] = Array.isArray(inp) ? inp.map((v, i) => (i >= 1 ? remap(v) : v)) : inp;
          }
        }
        blocks[idMap[id]] = copy;
        // Variables / lists / broadcasts referenced by preserved blocks must survive the orphan cleanup
        const refIds = [];
        for (const f of Object.values(src.fields || {})) {
          if (Array.isArray(f) && typeof f[1] === 'string') refIds.push(f[1]);
        }
        for (const inp of Object.values(src.inputs || {})) {
          if (!Array.isArray(inp)) continue;
          for (let i = 1; i < inp.length; i++) {
            if (Array.isArray(inp[i]) && typeof inp[i][2] === 'string') refIds.push(inp[i][2]);
          }
        }
        for (const ref of refIds) {
          if (prevOwned.globalVars.has(ref)) { usedGlobalVarIds.add(ref); nextOwned.globalVars.add(ref); }
          if (prevOwned.localVars.has(ref)) { usedLocalVarIds.add(ref); nextOwned.localVars.add(ref); }
          if (prevOwned.globalLists.has(ref)) { usedGlobalListIds.add(ref); nextOwned.globalLists.add(ref); }
          if (prevOwned.localLists.has(ref)) { usedLocalListIds.add(ref); nextOwned.localLists.add(ref); }
          if (prevOwned.broadcasts.has(ref)) { usedBroadcastIds.add(ref); nextOwned.broadcasts.add(ref); }
        }
      }
      return idMap;
    }

    // Keep workspace comments and comments of preserved raw scripts, then attach Python # block comments.
    const keptComments = {};
    if (target.comments && typeof target.comments === 'object') {
      for (const [cid, c] of Object.entries(target.comments)) {
        if (!c || c.blockId === null || c.blockId === undefined) {
          keptComments[cid] = c;
        } else if (rawIdMap[c.blockId] !== undefined) {
          keptComments[cid] = { ...c, blockId: rawIdMap[c.blockId] };
        }
      }
    }
    for (const [cid, cm] of Object.entries(generatedComments)) {
      let finalId = cid;
      let n = 1;
      while (Object.prototype.hasOwnProperty.call(keptComments, finalId)) {
        finalId = `${cid}_${n++}`;
      }
      if (finalId !== cid && blocks[cm.blockId]) {
        blocks[cm.blockId].comment = finalId;
      }
      keptComments[finalId] = cm;
    }
    if (Object.keys(keptComments).length > 0 || (target.comments && typeof target.comments === 'object')) {
      target.comments = keptComments;
    }

    target.blocks = blocks;
    const deletedMonitorIds = new Set();

    // Clean up orphaned compiler-owned variables, lists, and broadcasts no longer referenced by any target
    const otherTargets = projectJson && Array.isArray(projectJson.targets)
      ? projectJson.targets.filter((t) => t !== target)
      : [];
    const isIdUsedElsewhere = (id) =>
      otherTargets.some((t) => {
        const owned = t._pyCompiledOwned;
        if (
          owned &&
          (owned.globalVars.has(id) || owned.globalLists.has(id) || owned.broadcasts.has(id))
        ) {
          return true;
        }
        return Object.values(t.blocks || {}).some((b) => {
          if (!b) return false;
          if (b.fields && Object.values(b.fields).some((f) => Array.isArray(f) && f[1] === id)) return true;
          if (b.inputs && Object.values(b.inputs).some((inp) => Array.isArray(inp) && Array.isArray(inp[1]) && inp[1][2] === id)) return true;
          return false;
        });
      });

    for (const oldId of prevOwned.globalVars) {
      if (!usedGlobalVarIds.has(oldId) && globalHost.variables && !isIdUsedElsewhere(oldId)) {
        delete globalHost.variables[oldId];
        deletedMonitorIds.add(oldId);
      }
    }
    for (const oldId of prevOwned.localVars) {
      const host = target.isStage ? globalHost : target;
      if (!usedLocalVarIds.has(oldId) && host.variables) {
        delete host.variables[oldId];
        deletedMonitorIds.add(oldId);
      }
    }
    for (const oldId of prevOwned.globalLists) {
      if (!usedGlobalListIds.has(oldId) && globalHost.lists && !isIdUsedElsewhere(oldId)) {
        delete globalHost.lists[oldId];
        deletedMonitorIds.add(oldId);
      }
    }
    for (const oldId of prevOwned.localLists) {
      const host = target.isStage ? globalHost : target;
      if (!usedLocalListIds.has(oldId) && host.lists) {
        delete host.lists[oldId];
        deletedMonitorIds.add(oldId);
      }
    }
    for (const oldId of prevOwned.broadcasts) {
      if (!usedBroadcastIds.has(oldId) && globalHost.broadcasts && !isIdUsedElsewhere(oldId)) {
        delete globalHost.broadcasts[oldId];
      }
    }

    // Monitors of removed variables / lists would otherwise stay in project.json pointing at nothing
    if (projectJson && Array.isArray(projectJson.monitors) && deletedMonitorIds.size > 0) {
      projectJson.monitors = projectJson.monitors.filter((m) => !(m && deletedMonitorIds.has(m.id)));
    }

    Object.defineProperty(target, '_pyCompiledOwned', {
      value: nextOwned,
      enumerable: false,
      configurable: true,
      writable: true
    });

    if (projectJson) {
      if (!projectJson.extensions) projectJson.extensions = [];
      for (const [extName, prefix] of Object.entries(EXTENSION_PREFIXES)) {
        const usedHere = extName === 'pen' && usesPen;
        const usedAnywhere =
          usedHere ||
          (Array.isArray(projectJson.targets)
            ? projectJson.targets.some((t) =>
                Object.values((t && t.blocks) || {}).some((b) => b && typeof b.opcode === 'string' && b.opcode.startsWith(prefix))
              )
            : false) ||
          Object.values(blocks).some((b) => b && typeof b.opcode === 'string' && b.opcode.startsWith(prefix));
        if (usedAnywhere) {
          if (!projectJson.extensions.includes(extName)) projectJson.extensions.push(extName);
        } else if (projectJson.extensions.includes(extName)) {
          projectJson.extensions = projectJson.extensions.filter((ext) => ext !== extName);
        }
      }
    }

    return { blocks, usesPen, ast, referencedSounds: Array.from(referencedSounds) };
  }

  const api = { compileToScratch, CompileError, tokenize, parse };
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    global.PyScratchCompiler = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
