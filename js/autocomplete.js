/**
 * autocomplete.js
 * Lightweight offline Code Autocomplete / IntelliSense engine for the pyScratch Python DSL.
 * Zero external dependencies; works identically in the browser and in Node.js tests.
 */
(function (global) {
  'use strict';

  const KEYWORDS = new Set([
    'def', 'for', 'in', 'while', 'if', 'elif', 'else', 'pass',
    'and', 'or', 'not', 'True', 'False', 'self', 'range'
  ]);

  const KEYWORD_SNIPPETS = [
    { label: 'for _ in range(10):', insertText: 'for _ in range(10):', kind: 'kw' },
    { label: 'while True:', insertText: 'while True:', kind: 'kw' },
    { label: 'while not ...:', insertText: 'while not :', kind: 'kw' },
    { label: 'if ...:', insertText: 'if :', kind: 'kw' },
    { label: 'elif ...:', insertText: 'elif :', kind: 'kw' },
    { label: 'else:', insertText: 'else:', kind: 'kw' },
    { label: 'def my_block():', insertText: 'def my_block():', kind: 'kw' },
    { label: '@warp', insertText: '@warp', kind: 'hat' },
    { label: 'pass', insertText: 'pass', kind: 'kw' },
    { label: 'True', insertText: 'True', kind: 'kw' },
    { label: 'False', insertText: 'False', kind: 'kw' }
  ];

  const ZERO_ARG_BUILTINS = new Set([
    'if_on_edge_bounce', 'goto_random', 'goto_mouse', 'next_costume', 'next_backdrop',
    'clear_effects', 'show', 'hide', 'stop_all_sounds', 'clear_sound_effects',
    'pen_clear', 'pen_stamp', 'pen_down', 'pen_up', 'delete_this_clone', 'reset_timer',
    'x_position', 'y_position', 'direction', 'size', 'costume_number', 'costume_name',
    'backdrop_number', 'backdrop_name', 'volume', 'answer', 'mouse_x', 'mouse_y',
    'mouse_down', 'timer', 'days_since_2000', 'username', 'loudness', 'tempo',
    'language', 'wedo_distance', 'microbit_clear_display', 'ev3_distance',
    'ev3_brightness', 'gdx_force', 'gdx_falling'
  ]);

  const REPORTER_PREFIXES = new Set([
    'x_position', 'y_position', 'direction', 'size', 'costume_number', 'costume_name',
    'backdrop_number', 'backdrop_name', 'volume', 'answer', 'mouse_x', 'mouse_y',
    'mouse_down', 'timer', 'random', 'join', 'letter_of', 'len', 'length_of',
    'contains', 'round', 'round_num', 'math_op', 'abs', 'floor', 'ceil', 'sqrt',
    'sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'ln', 'log', 'exp', 'pow10',
    'key_pressed', 'touching', 'distance_to', 'attribute_of', 'touching_color',
    'color_is_touching_color', 'current_time', 'days_since_2000', 'username',
    'loudness', 'tempo', 'language', 'translate', 'video_on',
    'wedo_distance', 'wedo_tilted', 'wedo_tilt_angle',
    'microbit_button_pressed', 'microbit_tilted', 'microbit_tilt_angle',
    'ev3_motor_position', 'ev3_button_pressed', 'ev3_distance', 'ev3_brightness',
    'boost_motor_position', 'boost_seeing_color', 'boost_tilt_angle',
    'gdx_force', 'gdx_tilted', 'gdx_tilt_angle', 'gdx_falling',
    'gdx_spin_speed', 'gdx_acceleration',
    'list_item', 'local_list_item', 'list_length', 'local_list_length',
    'list_contains', 'local_list_contains', 'list_index_of', 'local_list_index_of',
    'list_contents', 'local_list_contents'
  ]);

  function getI18n() {
    if (global.PyScratchI18n) return global.PyScratchI18n;
    if (typeof module !== 'undefined' && module.exports && typeof require === 'function') {
      try { return require('./i18n.js'); } catch (_) { return null; }
    }
    return null;
  }

  function getScratchSounds() {
    if (global.ScratchSounds && Array.isArray(global.ScratchSounds.SCRATCH_SOUNDS)) {
      return global.ScratchSounds.SCRATCH_SOUNDS;
    }
    if (Array.isArray(global.SCRATCH_SOUNDS)) return global.SCRATCH_SOUNDS;
    if (typeof module !== 'undefined' && module.exports && typeof require === 'function') {
      try {
        const mod = require('./scratchSounds.js');
        return mod && Array.isArray(mod.SCRATCH_SOUNDS) ? mod.SCRATCH_SOUNDS : [];
      } catch (_) { return []; }
    }
    return [];
  }

  function stripCommentAndStrings(line) {
    let out = '';
    let quote = null;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (quote) {
        if (ch === '\\') { i++; out += '  '; continue; }
        if (ch === quote) quote = null;
        out += ' ';
      } else {
        if (ch === '"' || ch === "'") { quote = ch; out += ' '; continue; }
        if (ch === '#') break;
        out += ch;
      }
    }
    return out;
  }

  /**
   * Safely extracts user-defined symbols (global vars, self.* local vars, lists, def procedures)
   * from the current sprite's Python DSL source. Never throws on incomplete or invalid syntax.
   */
  function extractUserSymbols(source) {
    const globalVars = new Set();
    const localVars = new Set();
    const lists = new Set();
    const procs = new Map();
    const lines = String(source || '').replace(/\r\n/g, '\n').split('\n');

    let prevLineWasDecorator = false;
    for (let i = 0; i < lines.length; i++) {
      const raw = lines[i];
      const trimmed = raw.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      if (trimmed.startsWith('@')) {
        prevLineWasDecorator = !/^@warp\b/.test(trimmed);
        continue;
      }

      // Extract list names from list_* / local_list*("name", ...) calls before stripping strings
      const listCallRe = /\b(?:local_)?list(?:_add|_delete|_clear|_insert|_replace|_item|_length|_contains|_index_of|_contents)?\s*\(\s*["']([^"']+)["']/g;
      let lm;
      while ((lm = listCallRe.exec(raw)) !== null) {
        if (lm[1]) lists.add(lm[1]);
      }

      const clean = stripCommentAndStrings(raw);
      const cleanTrim = clean.trim();

      // Custom procedure definition: def name(a, b):
      const defMatch = /^def\s+([A-Za-z_\u0400-\u04FF][A-Za-z0-9_\u0400-\u04FF]*)\s*\(([^)]*)\)/.exec(cleanTrim);
      if (defMatch) {
        if (!prevLineWasDecorator) {
          const name = defMatch[1];
          const paramsRaw = defMatch[2].trim();
          const params = paramsRaw
            ? paramsRaw.split(',').map((p) => p.split(':')[0].trim()).filter(Boolean)
            : [];
          if (!KEYWORDS.has(name)) {
            procs.set(name, {
              name,
              params,
              label: `${name}(${params.join(', ')})`,
              insertText: `${name}(${params.join(', ')})`
            });
          }
        }
        prevLineWasDecorator = false;
        continue;
      }
      prevLineWasDecorator = false;

      // Indexed list assignment: bag[1] = ... or self.bag[1] = ...
      const idxAssign = /^(self\.)?([A-Za-z_\u0400-\u04FF][A-Za-z0-9_\u0400-\u04FF]*)\s*\[/.exec(cleanTrim);
      if (idxAssign) {
        const listName = idxAssign[2];
        if (!KEYWORDS.has(listName)) {
          lists.add(idxAssign[1] ? `self.${listName}` : listName);
        }
        continue;
      }

      // Variable assignment: x = ... or self.hp += ...
      const assignMatch = /^(self\.)?([A-Za-z_\u0400-\u04FF][A-Za-z0-9_\u0400-\u04FF]*)\s*(?:\+|-|\*|\/)?=(?!=)/.exec(cleanTrim);
      if (assignMatch) {
        const isSelf = Boolean(assignMatch[1]);
        const name = assignMatch[2];
        if (!KEYWORDS.has(name)) {
          if (isSelf) localVars.add(`self.${name}`);
          else globalVars.add(name);
        }
      }

      // Also collect self.attr reads anywhere on the line
      const selfRe = /\bself\.([A-Za-z_\u0400-\u04FF][A-Za-z0-9_\u0400-\u04FF]*)/g;
      let sm;
      while ((sm = selfRe.exec(clean)) !== null) {
        if (!KEYWORDS.has(sm[1])) localVars.add(`self.${sm[1]}`);
      }
    }

    return {
      globalVars: Array.from(globalVars),
      localVars: Array.from(localVars),
      lists: Array.from(lists),
      procs: Array.from(procs.values())
    };
  }

  /**
   * Builds the full completion catalog from built-in PALETTE_TIPS (and optional DOM chips) + user symbols.
   */
  function buildCatalog(options = {}) {
    const i18n = getI18n();
    const lang = options.lang || (i18n && i18n.getLang ? i18n.getLang() : 'uk');
    const getTip = typeof options.getTip === 'function'
      ? options.getTip
      : (key) => (i18n && i18n.getPaletteTip ? i18n.getPaletteTip(key, lang) : '');

    const byKey = new Map();
    const addItem = (item) => {
      if (!item || !item.label) return;
      const k = item.key || item.label;
      if (!byKey.has(k)) byKey.set(k, item);
    };

    // 1. Optional DOM palette chips (gives rich default arguments like move(10), @when_flag_clicked)
    if (Array.isArray(options.paletteItems)) {
      for (const p of options.paletteItems) {
        if (!p || !p.insert) continue;
        const rawInsert = String(p.insert).replace(/\\n/g, '\n');
        const firstLine = rawInsert.split('\n')[0].trim();
        const isHat = firstLine.startsWith('@');
        const nameMatch = /^@?([A-Za-z_][A-Za-z0-9_]*)/.exec(firstLine);
        const baseName = nameMatch ? nameMatch[1] : firstLine;
        if (KEYWORDS.has(baseName) && !isHat) continue;
        const kind = isHat ? 'hat' : (p.kind === 'reporter' || REPORTER_PREFIXES.has(baseName) ? 'rep' : 'cmd');
        const key = isHat ? `@${baseName}` : baseName;
        addItem({
          key,
          label: firstLine,
          searchName: key,
          insertText: isHat ? firstLine : firstLine,
          kind,
          doc: p.doc || getTip(rawInsert) || getTip(key) || ''
        });
      }
    }

    // 2. All PALETTE_TIPS entries so autocomplete works identically in Node.js and covers every built-in
    const tipsMap = (i18n && i18n.PALETTE_TIPS) || {};
    for (const tipKey of Object.keys(tipsMap)) {
      if (tipKey.includes(' ') || tipKey.startsWith('for') || tipKey.startsWith('while') || tipKey.startsWith('if') || tipKey.startsWith('elif') || tipKey.startsWith('else') || tipKey.startsWith('def') || tipKey.startsWith('self.')) {
        continue;
      }
      const isHat = tipKey.startsWith('@');
      const baseName = isHat ? tipKey.slice(1) : tipKey;
      const kind = isHat ? 'hat' : (REPORTER_PREFIXES.has(baseName) ? 'rep' : 'cmd');
      let insertText;
      if (isHat) {
        const noArgHats = new Set(['@when_flag_clicked', '@when_this_sprite_clicked', '@when_stage_clicked', '@when_cloned', '@warp']);
        insertText = noArgHats.has(tipKey) ? tipKey : `${tipKey}()`;
      } else {
        insertText = `${tipKey}()`;
      }
      addItem({
        key: tipKey,
        label: insertText,
        searchName: tipKey,
        insertText,
        kind,
        doc: getTip(insertText) || getTip(tipKey) || ''
      });
    }

    // 3. Keywords
    for (const kw of KEYWORD_SNIPPETS) {
      addItem({
        key: `kw:${kw.label}`,
        label: kw.label,
        searchName: kw.label.split(/[\s(]/)[0],
        insertText: kw.insertText,
        kind: kw.kind,
        doc: getTip(kw.insertText) || ''
      });
    }

    // 4. User symbols from current sprite source
    const symbols = options.symbols || (options.source !== undefined ? extractUserSymbols(options.source) : null);
    if (symbols) {
      for (const proc of symbols.procs || []) {
        addItem({
          key: `proc:${proc.name}`,
          label: proc.label,
          searchName: proc.name,
          insertText: proc.insertText,
          kind: 'proc',
          doc: '',
          isUser: true
        });
      }
      for (const v of symbols.globalVars || []) {
        addItem({
          key: `var:${v}`,
          label: v,
          searchName: v,
          insertText: v,
          kind: 'var',
          doc: '',
          isUser: true
        });
      }
      for (const lv of symbols.localVars || []) {
        addItem({
          key: `local:${lv}`,
          label: lv,
          searchName: lv,
          insertText: lv,
          kind: 'local',
          doc: '',
          isUser: true
        });
      }
      for (const lst of symbols.lists || []) {
        addItem({
          key: `list:${lst}`,
          label: lst,
          searchName: lst,
          insertText: lst,
          kind: 'list',
          doc: '',
          isUser: true
        });
      }
    }

    // 5. Project sounds + official Scratch 3.0 sounds (used only inside play_sound / play_sound_until_done string literals)
    if (Array.isArray(options.projectSounds)) {
      for (const sName of options.projectSounds) {
        if (typeof sName !== 'string' || !sName) continue;
        addItem({
          key: `sound:${sName}`,
          label: sName,
          searchName: sName,
          insertText: sName,
          kind: 'sound',
          doc: '',
          isUser: true
        });
      }
    }
    const officialSounds = getScratchSounds();
    const translateTag = (tag) => (i18n && i18n.getSoundTagLabel ? i18n.getSoundTagLabel(tag, lang) : String(tag || ''));
    for (let i = 0; i < officialSounds.length; i++) {
      const s = officialSounds[i];
      if (!s || !s.name) continue;
      let doc = '';
      if (s.tags && s.tags.length) {
        const seen = new Set();
        const labels = [];
        for (let tIdx = 0; tIdx < s.tags.length; tIdx++) {
          const lbl = translateTag(s.tags[tIdx]);
          if (lbl && !seen.has(lbl)) {
            seen.add(lbl);
            labels.push(lbl);
          }
        }
        doc = labels.join(', ');
      } else if (s.profile) {
        doc = translateTag(s.profile);
      }
      addItem({
        key: `sound:${s.name}`,
        label: s.name,
        searchName: s.name,
        insertText: s.name,
        kind: 'sound',
        doc
      });
    }

    return Array.from(byKey.values());
  }

  /**
   * Determines whether the caret is in a valid completion position and extracts the active prefix.
   * Returns null inside strings or comments.
   */
  function getCompletionContext(source, caretPos, force = false) {
    const src = String(source || '');
    const pos = Math.max(0, Math.min(src.length, Number(caretPos) || 0));
    const lineStart = src.lastIndexOf('\n', pos - 1) + 1;
    const beforeOnLine = src.slice(lineStart, pos);

    // Check if caret is inside a string literal or # comment on this line
    let quote = null;
    let quoteStartIdx = -1;
    for (let i = 0; i < beforeOnLine.length; i++) {
      const ch = beforeOnLine[i];
      if (quote) {
        if (ch === '\\') { i++; continue; }
        if (ch === quote) { quote = null; quoteStartIdx = -1; }
      } else {
        if (ch === '"' || ch === "'") { quote = ch; quoteStartIdx = i; continue; }
        if (ch === '#') return null; // inside comment
      }
    }
    if (quote) {
      // Allow official Scratch 3.0 sound name autocomplete inside play_sound("...") / play_sound_until_done("...")
      const beforeQuote = beforeOnLine.slice(0, quoteStartIdx);
      if (/\b(?:play_sound|play_sound_until_done)\s*\(\s*$/.test(beforeQuote)) {
        const prefix = beforeOnLine.slice(quoteStartIdx + 1);
        const start = lineStart + quoteStartIdx + 1;
        return { prefix, start, end: pos, isDecorator: false, isSelf: false, isSoundString: true, quote };
      }
      return null; // inside any other string
    }

    // Extract token ending at caret: supports @when_..., self.foo, and Unicode identifiers
    const tokenMatch = /(@[A-Za-z0-9_]*|self\.[A-Za-z0-9_\u0400-\u04FF]*|[A-Za-z_\u0400-\u04FF][A-Za-z0-9_\u0400-\u04FF]*)$/.exec(beforeOnLine);
    if (!tokenMatch) {
      if (!force) return null;
      return { prefix: '', start: pos, end: pos, isDecorator: false, isSelf: false };
    }

    const prefix = tokenMatch[1];
    const start = pos - prefix.length;
    const isDecorator = prefix.startsWith('@');
    const isSelf = prefix.startsWith('self.');

    if (!force) {
      if (isDecorator && prefix.length < 1) return null;
      if (isSelf && prefix.length < 5) return null;
      if (!isDecorator && !isSelf && prefix.length < 2) return null;
    }

    return { prefix, start, end: pos, isDecorator, isSelf };
  }

  /**
   * Ranks and filters catalog candidates for the active completion context.
   */
  function filterSuggestions(catalog, ctx, limit = 12) {
    if (!ctx || !Array.isArray(catalog)) return [];
    const prefix = String(ctx.prefix || '');
    const low = prefix.toLowerCase();
    const scored = [];

    for (const item of catalog) {
      if (ctx.isSoundString) {
        if (item.kind !== 'sound') continue;
      } else if (item.kind === 'sound') {
        continue;
      }

      const name = String(item.searchName || item.label || '');
      const nameLow = name.toLowerCase();
      const labelLow = String(item.label || '').toLowerCase();

      if (ctx.isDecorator && !nameLow.startsWith('@')) continue;
      if (ctx.isSelf && !nameLow.startsWith('self.')) continue;

      let score = -1;
      if (low === '') {
        score = item.isUser ? 30 : 10;
      } else if (nameLow === low) {
        // Exact match: still show if insertText adds parens/template, else slightly lower
        score = item.insertText !== prefix ? 100 : 85;
      } else if (nameLow.startsWith(low)) {
        score = 95 + (item.isUser ? 3 : 0);
      } else if (labelLow.startsWith(low)) {
        score = 90;
      } else {
        // Underscore or space word-segment prefix match (e.g. "costume" -> "switch_costume", "horn" -> "Car Horn")
        const parts = nameLow.replace(/^@/, '').split(/[_\s-]+/);
        if (parts.some((seg) => seg.startsWith(low))) {
          score = 70;
        } else if (nameLow.includes(low)) {
          score = 50;
        }
      }

      if (score >= 0) {
        scored.push({ item, score });
      }
    }

    scored.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      if (a.item.label.length !== b.item.label.length) return a.item.label.length - b.item.label.length;
      return a.item.label.localeCompare(b.item.label);
    });

    return scored.slice(0, Math.max(1, limit)).map((s) => s.item);
  }

  /**
   * Computes exact replacement range and smart caret offset (placing cursor inside () when helpful).
   */
  function computeInsertPlan(item, ctx) {
    const text = String(item.insertText || item.label || '');
    const replaceStart = ctx ? ctx.start : 0;
    const replaceEnd = ctx ? ctx.end : 0;
    let caretOffset = text.length;

    if (ctx && ctx.isSoundString) {
      return { text, replaceStart, replaceEnd, caretPos: replaceStart + text.length };
    }

    const openIdx = text.indexOf('(');
    const closeIdx = text.lastIndexOf(')');
    if (openIdx >= 0 && closeIdx > openIdx) {
      const inner = text.slice(openIdx + 1, closeIdx);
      const baseName = text.slice(0, openIdx).replace(/^@/, '');
      if (inner.length === 0) {
        caretOffset = ZERO_ARG_BUILTINS.has(baseName) ? closeIdx + 1 : openIdx + 1;
      } else {
        // Keep cursor inside the first argument or at the end
        caretOffset = closeIdx;
      }
    } else if (text.endsWith(':')) {
      const spaceBeforeColon = text.lastIndexOf(' :');
      if (spaceBeforeColon >= 0) caretOffset = spaceBeforeColon + 1;
    }

    return {
      text,
      replaceStart,
      replaceEnd,
      caretPos: replaceStart + caretOffset
    };
  }

  const api = {
    extractUserSymbols,
    buildCatalog,
    getCompletionContext,
    filterSuggestions,
    computeInsertPlan
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    global.PyScratchAutocomplete = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
