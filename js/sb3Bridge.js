/**
 * sb3Bridge.js
 * Handles .sb3 (ZIP) unpacking, packing, binary/SVG asset preservation, sprite/backdrop management,
 * and built-in default project templates compliant with Scratch 3.0 VM specification.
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

  // RFC 1321 compliant MD5 implementation for Scratch assetId calculation (supports strings and Uint8Array)
  function md5Bytes(bytes) {
    function add32(a, b) {
      return (a + b) & 0xffffffff;
    }
    function cmn(q, a, b, x, s, t) {
      a = add32(add32(a, q), add32(x, t));
      return add32((a << s) | (a >>> (32 - s)), b);
    }
    function ff(a, b, c, d, x, s, t) { return cmn((b & c) | (~b & d), a, b, x, s, t); }
    function gg(a, b, c, d, x, s, t) { return cmn((b & d) | (c & ~d), a, b, x, s, t); }
    function hh(a, b, c, d, x, s, t) { return cmn(b ^ c ^ d, a, b, x, s, t); }
    function ii(a, b, c, d, x, s, t) { return cmn(c ^ (b | ~d), a, b, x, s, t); }

    function md5cycle(x, k) {
      let a = x[0], b = x[1], c = x[2], d = x[3];
      a = ff(a, b, c, d, k[0], 7, -680876936); d = ff(d, a, b, c, k[1], 12, -389564586);
      c = ff(c, d, a, b, k[2], 17, 606105819); b = ff(b, c, d, a, k[3], 22, -1044525330);
      a = ff(a, b, c, d, k[4], 7, -176418897); d = ff(d, a, b, c, k[5], 12, 1200080426);
      c = ff(c, d, a, b, k[6], 17, -1473231341); b = ff(b, c, d, a, k[7], 22, -45705983);
      a = ff(a, b, c, d, k[8], 7, 1770035416); d = ff(d, a, b, c, k[9], 12, -1958414417);
      c = ff(c, d, a, b, k[10], 17, -42063); b = ff(b, c, d, a, k[11], 22, -1990404162);
      a = ff(a, b, c, d, k[12], 7, 1804603682); d = ff(d, a, b, c, k[13], 12, -40341101);
      c = ff(c, d, a, b, k[14], 17, -1502002290); b = ff(b, c, d, a, k[15], 22, 1236535329);
      a = gg(a, b, c, d, k[1], 5, -165796510); d = gg(d, a, b, c, k[6], 9, -1069501632);
      c = gg(c, d, a, b, k[11], 14, 643717713); b = gg(b, c, d, a, k[0], 20, -373897302);
      a = gg(a, b, c, d, k[5], 5, -701558691); d = gg(d, a, b, c, k[10], 9, 38016083);
      c = gg(c, d, a, b, k[15], 14, -660478335); b = gg(b, c, d, a, k[4], 20, -405537848);
      a = gg(a, b, c, d, k[9], 5, 568446438); d = gg(d, a, b, c, k[14], 9, -1019803690);
      c = gg(c, d, a, b, k[3], 14, -187363961); b = gg(b, c, d, a, k[8], 20, 1163531501);
      a = gg(a, b, c, d, k[13], 5, -1444681467); d = gg(d, a, b, c, k[2], 9, -51403784);
      c = gg(c, d, a, b, k[7], 14, 1735328473); b = gg(b, c, d, a, k[12], 20, -1926607734);
      a = hh(a, b, c, d, k[5], 4, -378558); d = hh(d, a, b, c, k[8], 11, -2022574463);
      c = hh(c, d, a, b, k[11], 16, 1839030562); b = hh(b, c, d, a, k[14], 23, -35309556);
      a = hh(a, b, c, d, k[1], 4, -1530992060); d = hh(d, a, b, c, k[4], 11, 1272893353);
      c = hh(c, d, a, b, k[7], 16, -155497632); b = hh(b, c, d, a, k[10], 23, -1094730640);
      a = hh(a, b, c, d, k[13], 4, 681279174); d = hh(d, a, b, c, k[0], 11, -358537222);
      c = hh(c, d, a, b, k[3], 16, -722521979); b = hh(b, c, d, a, k[6], 23, 76029189);
      a = hh(a, b, c, d, k[9], 4, -640364487); d = hh(d, a, b, c, k[12], 11, -421815835);
      c = hh(c, d, a, b, k[15], 16, 530742520); b = hh(b, c, d, a, k[2], 23, -995338651);
      a = ii(a, b, c, d, k[0], 6, -198630844); d = ii(d, a, b, c, k[7], 10, 1126891415);
      c = ii(c, d, a, b, k[14], 15, -1416354905); b = ii(b, c, d, a, k[5], 21, -57434055);
      a = ii(a, b, c, d, k[12], 6, 1700485571); d = ii(d, a, b, c, k[3], 10, -1894986606);
      c = ii(c, d, a, b, k[10], 15, -1051523); b = ii(b, c, d, a, k[1], 21, -2054922799);
      a = ii(a, b, c, d, k[8], 6, 1873313359); d = ii(d, a, b, c, k[15], 10, -30611744);
      c = ii(c, d, a, b, k[6], 15, -1560198380); b = ii(b, c, d, a, k[13], 21, 1309151649);
      a = ii(a, b, c, d, k[4], 6, -145523070); d = ii(d, a, b, c, k[11], 10, -1120210379);
      c = ii(c, d, a, b, k[2], 15, 718787259); b = ii(b, c, d, a, k[9], 21, -343485551);
      x[0] = add32(a, x[0]); x[1] = add32(b, x[1]); x[2] = add32(c, x[2]); x[3] = add32(d, x[3]);
    }

    const n = bytes.length;
    const state = [1732584193, -271733879, -1732584194, 271733878];
    let i;
    for (i = 64; i <= n; i += 64) {
      const blk = new Array(16);
      for (let j = 0; j < 64; j += 4) {
        const idx = i - 64 + j;
        blk[j >> 2] = bytes[idx] | (bytes[idx + 1] << 8) | (bytes[idx + 2] << 16) | (bytes[idx + 3] << 24);
      }
      md5cycle(state, blk);
    }
    const tail = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
    const rem = n - (i - 64);
    for (let j = 0; j < rem; j++) {
      tail[j >> 2] |= bytes[i - 64 + j] << ((j % 4) << 3);
    }
    tail[rem >> 2] |= 0x80 << ((rem % 4) << 3);
    if (rem > 55) {
      md5cycle(state, tail);
      for (let j = 0; j < 16; j++) tail[j] = 0;
    }
    tail[14] = (n * 8) >>> 0;
    tail[15] = Math.floor((n * 8) / 0x100000000);
    md5cycle(state, tail);

    const hexChr = '0123456789abcdef';
    let out = '';
    for (let j = 0; j < 4; j++) {
      const v = state[j];
      for (let k = 0; k < 4; k++) {
        out += hexChr[(v >> (k * 8 + 4)) & 0x0f] + hexChr[(v >> (k * 8)) & 0x0f];
      }
    }
    return out;
  }

  function stringToUtf8Bytes(str) {
    if (typeof TextEncoder !== 'undefined') {
      return new TextEncoder().encode(str);
    }
    const utf8 = unescape(encodeURIComponent(str));
    const arr = new Uint8Array(utf8.length);
    for (let i = 0; i < utf8.length; i++) arr[i] = utf8.charCodeAt(i);
    return arr;
  }

  function utf8BytesToString(bytes) {
    if (typeof bytes === 'string') return bytes;
    if (typeof TextDecoder !== 'undefined') {
      return new TextDecoder().decode(bytes);
    }
    let s = '';
    for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
    return decodeURIComponent(escape(s));
  }

  function md5(input) {
    if (typeof input === 'string') {
      return md5Bytes(stringToUtf8Bytes(input));
    }
    if (input instanceof Uint8Array) {
      return md5Bytes(input);
    }
    return md5Bytes(stringToUtf8Bytes(String(input)));
  }

  // Generate a minimal valid WAV file (sine beep) so sound blocks work out of the box in Scratch 3.0
  function createBeepWavBytes(freqHz = 523.25, durationSec = 0.12) {
    const sampleRate = 22050;
    const numSamples = Math.floor(sampleRate * durationSec);
    const buf = new Uint8Array(44 + numSamples * 2);
    const view = new DataView(buf.buffer);

    function writeStr(offset, str) {
      for (let i = 0; i < str.length; i++) buf[offset + i] = str.charCodeAt(i);
    }

    writeStr(0, 'RIFF');
    view.setUint32(4, 36 + numSamples * 2, true);
    writeStr(8, 'WAVE');
    writeStr(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true); // PCM
    view.setUint16(22, 1, true); // Mono
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    writeStr(36, 'data');
    view.setUint32(40, numSamples * 2, true);

    for (let i = 0; i < numSamples; i++) {
      const t = i / sampleRate;
      const env = Math.min(1, (numSamples - i) / (sampleRate * 0.03));
      const sample = Math.sin(2 * Math.PI * freqHz * t) * 0.35 * env;
      view.setInt16(44 + i * 2, Math.max(-32768, Math.min(32767, Math.floor(sample * 32767))), true);
    }
    return { bytes: buf, sampleCount: numSamples, rate: sampleRate };
  }

  function normalizeDirection(deg) {
    const n = Number(deg);
    if (!Number.isFinite(n)) return 90;
    let d = ((((n + 180) % 360) + 360) % 360) - 180;
    if (d === -180) d = 180;
    const rounded = Math.round(d * 100) / 100;
    return Object.is(rounded, -0) ? 0 : rounded;
  }

  const BLANK_BACKDROP = {
    name: 'backdrop1',
    svg: '<svg xmlns="http://www.w3.org/2000/svg" width="480" height="360" viewBox="0 0 480 360"><rect width="480" height="360" fill="#ffffff"/></svg>'
  };

  const DEFAULT_BACKDROPS = [
    {
      name: 'space_bg',
      svg: '<svg xmlns="http://www.w3.org/2000/svg" width="480" height="360" viewBox="0 0 480 360"><defs><linearGradient id="sp" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#0b1026"/><stop offset="65%" stop-color="#171e42"/><stop offset="100%" stop-color="#231b47"/></linearGradient><radialGradient id="neb" cx="75%" cy="28%" r="42%"><stop offset="0%" stop-color="#7c3aed" stop-opacity="0.35"/><stop offset="100%" stop-color="#7c3aed" stop-opacity="0"/></radialGradient></defs><rect width="480" height="360" fill="url(#sp)"/><rect width="480" height="360" fill="url(#neb)"/><circle cx="378" cy="88" r="34" fill="#f59e0b" opacity="0.9"/><ellipse cx="378" cy="88" rx="58" ry="12" fill="none" stroke="#fde68a" stroke-width="3" opacity="0.75" transform="rotate(-14 378 88)"/><circle cx="86" cy="286" r="56" fill="#1e293b" opacity="0.85"/><circle cx="68" cy="270" r="10" fill="#334155"/><circle cx="106" cy="292" r="7" fill="#334155"/><g fill="#f8fafc"><circle cx="52" cy="46" r="2"/><circle cx="138" cy="68" r="1.6"/><circle cx="215" cy="36" r="2.2"/><circle cx="288" cy="74" r="1.5"/><circle cx="436" cy="44" r="2"/><circle cx="66" cy="154" r="1.8"/><circle cx="182" cy="142" r="1.4"/><circle cx="310" cy="178" r="2"/><circle cx="428" cy="212" r="1.8"/><circle cx="244" cy="256" r="1.5"/><circle cx="362" cy="296" r="2.2"/><circle cx="176" cy="318" r="1.6"/></g></svg>'
    },
    {
      name: 'level_2',
      svg: '<svg xmlns="http://www.w3.org/2000/svg" width="480" height="360" viewBox="0 0 480 360"><defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#38bdf8"/><stop offset="65%" stop-color="#bae6fd"/><stop offset="100%" stop-color="#e0f2fe"/></linearGradient></defs><rect width="480" height="360" fill="url(#sky)"/><circle cx="402" cy="66" r="30" fill="#fde047"/><g fill="#ffffff" opacity="0.9"><ellipse cx="104" cy="72" rx="34" ry="14"/><ellipse cx="124" cy="66" rx="22" ry="14"/><ellipse cx="282" cy="94" rx="40" ry="15"/><ellipse cx="304" cy="88" rx="24" ry="13"/></g><path d="M0 268 Q120 218 240 256 T480 242 L480 360 L0 360 Z" fill="#4ade80"/><path d="M0 296 Q160 268 320 298 T480 286 L480 360 L0 360 Z" fill="#22c55e"/><rect y="322" width="480" height="38" fill="#16a34a"/></svg>'
    },
    {
      name: 'grid_bg',
      svg: '<svg xmlns="http://www.w3.org/2000/svg" width="480" height="360" viewBox="0 0 480 360"><rect width="480" height="360" fill="#f8fafc"/><g stroke="#e2e8f0" stroke-width="1"><path d="M30 0V360M60 0V360M90 0V360M120 0V360M150 0V360M180 0V360M210 0V360M270 0V360M300 0V360M330 0V360M360 0V360M390 0V360M420 0V360M450 0V360M0 30H480M0 60H480M0 90H480M0 120H480M0 150H480M0 210H480M0 240H480M0 270H480M0 300H480M0 330H480"/></g><path d="M240 0V360M0 180H480" stroke="#94a3b8" stroke-width="2"/><circle cx="240" cy="180" r="4" fill="#4c97ff"/></svg>'
    }
  ];

  const TEMPLATE_BACKDROPS = {
    pong_bg: {
      name: 'pong_bg',
      svg: '<svg xmlns="http://www.w3.org/2000/svg" width="480" height="360" viewBox="0 0 480 360"><rect width="480" height="360" fill="#0f172a"/><rect x="10" y="10" width="460" height="334" rx="10" fill="none" stroke="#334155" stroke-width="3"/><line x1="14" y1="180" x2="466" y2="180" stroke="#1e293b" stroke-width="2" stroke-dasharray="10 8"/><circle cx="240" cy="180" r="36" fill="none" stroke="#1e293b" stroke-width="2"/><rect x="0" y="344" width="480" height="16" fill="#ef4444"/></svg>'
    },
    maze_bg: {
      name: 'maze_bg',
      svg: '<svg xmlns="http://www.w3.org/2000/svg" width="480" height="360" viewBox="0 0 480 360"><rect width="480" height="360" fill="#f1f5f9"/><rect x="12" y="12" width="456" height="336" rx="12" fill="#ffffff" stroke="#1e293b" stroke-width="12"/><g fill="#1e293b"><rect x="118" y="118" width="18" height="224" rx="6"/><rect x="232" y="18" width="18" height="224" rx="6"/><rect x="346" y="118" width="18" height="224" rx="6"/></g><rect x="388" y="34" width="58" height="58" rx="12" fill="#22c55e" stroke="#15803d" stroke-width="3"/><circle cx="66" cy="302" r="16" fill="#dbeafe" stroke="#3b82f6" stroke-width="2"/></svg>'
    },
    clicker_bg: {
      name: 'clicker_bg',
      svg: '<svg xmlns="http://www.w3.org/2000/svg" width="480" height="360" viewBox="0 0 480 360"><defs><radialGradient id="ck" cx="50%" cy="45%" r="65%"><stop offset="0%" stop-color="#312e81"/><stop offset="100%" stop-color="#0f172a"/></radialGradient></defs><rect width="480" height="360" fill="url(#ck)"/><circle cx="240" cy="180" r="130" fill="none" stroke="#4338ca" stroke-width="2" opacity="0.45"/><circle cx="240" cy="180" r="78" fill="none" stroke="#6366f1" stroke-width="2" opacity="0.35"/><g fill="#c7d2fe" opacity="0.6"><circle cx="72" cy="64" r="3"/><circle cx="412" cy="82" r="2.5"/><circle cx="92" cy="298" r="2.5"/><circle cx="396" cy="286" r="3"/></g></svg>'
    },
    quiz_bg: {
      name: 'quiz_bg',
      svg: '<svg xmlns="http://www.w3.org/2000/svg" width="480" height="360" viewBox="0 0 480 360"><rect width="480" height="360" fill="#fef3c7"/><rect x="34" y="28" width="412" height="216" rx="14" fill="#14532d" stroke="#92400e" stroke-width="10"/><rect x="0" y="278" width="480" height="82" fill="#fde68a"/><line x1="0" y1="278" x2="480" y2="278" stroke="#d97706" stroke-width="3"/><g stroke="#bbf7d0" stroke-width="2" opacity="0.35" fill="none"><path d="M74 86 h86 M74 114 h62 M310 92 l22 22 M332 92 l-22 22"/><circle cx="386" cy="103" r="16"/></g></svg>'
    }
  };

  // Friendly original vector mascot (PyBot) with 2 walk/bounce poses, centered at (36, 36)
  const DEFAULT_SPRITE_COSTUMES = [
    {
      name: 'costume1',
      svg: '<svg xmlns="http://www.w3.org/2000/svg" width="72" height="72" viewBox="0 0 72 72"><line x1="36" y1="6" x2="36" y2="16" stroke="#475569" stroke-width="3" stroke-linecap="round"/><circle cx="36" cy="6" r="4" fill="#f59e0b"/><rect x="14" y="15" width="44" height="36" rx="14" fill="#38bdf8" stroke="#0369a1" stroke-width="2.5"/><rect x="21" y="22" width="30" height="18" rx="7" fill="#0f172a"/><circle cx="30" cy="31" r="3.5" fill="#38bdf8"/><circle cx="42" cy="31" r="3.5" fill="#38bdf8"/><circle cx="31.2" cy="29.8" r="1.2" fill="#ffffff"/><circle cx="43.2" cy="29.8" r="1.2" fill="#ffffff"/><path d="M30 44 Q36 48 42 44" fill="none" stroke="#0f172a" stroke-width="2.5" stroke-linecap="round"/><rect x="8" y="27" width="6" height="12" rx="3" fill="#0284c7"/><rect x="58" y="27" width="6" height="12" rx="3" fill="#0284c7"/><rect x="22" y="51" width="10" height="12" rx="5" fill="#0284c7"/><rect x="40" y="51" width="10" height="12" rx="5" fill="#0284c7"/></svg>'
    },
    {
      name: 'costume2',
      svg: '<svg xmlns="http://www.w3.org/2000/svg" width="72" height="72" viewBox="0 0 72 72"><line x1="36" y1="4" x2="36" y2="14" stroke="#475569" stroke-width="3" stroke-linecap="round"/><circle cx="36" cy="4" r="4.5" fill="#22c55e"/><rect x="14" y="13" width="44" height="36" rx="14" fill="#38bdf8" stroke="#0369a1" stroke-width="2.5"/><rect x="21" y="20" width="30" height="18" rx="7" fill="#0f172a"/><path d="M26 29 Q30 25 34 29" fill="none" stroke="#4ade80" stroke-width="2.6" stroke-linecap="round"/><path d="M38 29 Q42 25 46 29" fill="none" stroke="#4ade80" stroke-width="2.6" stroke-linecap="round"/><path d="M29 41 Q36 47 43 41" fill="none" stroke="#0f172a" stroke-width="2.5" stroke-linecap="round"/><rect x="7" y="22" width="7" height="12" rx="3.5" fill="#0284c7" transform="rotate(-18 10 28)"/><rect x="58" y="22" width="7" height="12" rx="3.5" fill="#0284c7" transform="rotate(18 61 28)"/><rect x="20" y="49" width="10" height="13" rx="5" fill="#0284c7" transform="rotate(12 25 55)"/><rect x="42" y="49" width="10" height="13" rx="5" fill="#0284c7" transform="rotate(-12 47 55)"/></svg>'
    }
  ];

  const STAR_SPRITE_COSTUME = {
    name: 'star',
    svg: '<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 48 48"><polygon points="24,4 30,17 44,18 33,28 36,42 24,34 12,42 15,28 4,18 18,17" fill="#facc15" stroke="#ca8a04" stroke-width="2.5" stroke-linejoin="round"/><circle cx="20" cy="22" r="2" fill="#854d0e"/><circle cx="28" cy="22" r="2" fill="#854d0e"/></svg>'
  };

  const TEMPLATE_SPRITE_COSTUMES = {
    ball: {
      name: 'ball',
      w: 36, h: 36,
      svg: '<svg xmlns="http://www.w3.org/2000/svg" width="36" height="36" viewBox="0 0 36 36"><circle cx="18" cy="18" r="15" fill="#38bdf8" stroke="#e0f2fe" stroke-width="2.5"/><circle cx="13" cy="12" r="4" fill="#bae6fd" opacity="0.8"/></svg>'
    },
    paddle: {
      name: 'paddle',
      w: 96, h: 20,
      svg: '<svg xmlns="http://www.w3.org/2000/svg" width="96" height="20" viewBox="0 0 96 20"><rect x="2" y="2" width="92" height="16" rx="8" fill="#22c55e" stroke="#bbf7d0" stroke-width="2"/></svg>'
    },
    target_orb: {
      name: 'target',
      w: 64, h: 64,
      svg: '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64"><circle cx="32" cy="32" r="28" fill="#f59e0b" stroke="#fef3c7" stroke-width="3"/><circle cx="32" cy="32" r="18" fill="#fef3c7"/><circle cx="32" cy="32" r="9" fill="#ef4444"/></svg>'
    }
  };

  function registerSvgAsset(assetsMap, name, svgStr, centerX, centerY) {
    const id = md5(svgStr);
    const md5ext = id + '.svg';
    assetsMap.set(md5ext, svgStr);
    return {
      name,
      bitmapResolution: 1,
      dataFormat: 'svg',
      assetId: id,
      md5ext,
      rotationCenterX: centerX,
      rotationCenterY: centerY
    };
  }

  function registerSoundAsset(assetsMap, name, wavInfo) {
    const id = md5(wavInfo.bytes);
    const md5ext = id + '.wav';
    assetsMap.set(md5ext, wavInfo.bytes);
    return {
      name,
      assetId: id,
      dataFormat: 'wav',
      format: '',
      rate: wavInfo.rate,
      sampleCount: wavInfo.sampleCount,
      md5ext
    };
  }

  function createBaseProject(backdropsList, initialBackdropIdx, spriteDefs) {
    const assetsMap = new Map();
    const backdrops = backdropsList.map((bg) =>
      registerSvgAsset(assetsMap, bg.name, bg.svg, 240, 180)
    );
    const popSound = registerSoundAsset(assetsMap, 'pop', createBeepWavBytes(523.25, 0.1));
    const laserSound = registerSoundAsset(assetsMap, 'laser', createBeepWavBytes(783.99, 0.14));

    const stage = {
      isStage: true,
      name: 'Stage',
      variables: {},
      lists: {},
      broadcasts: {},
      blocks: {},
      comments: {},
      currentCostume: Math.max(0, Math.min(backdrops.length - 1, initialBackdropIdx || 0)),
      costumes: backdrops,
      sounds: [popSound],
      volume: 100,
      layerOrder: 0,
      tempo: 60,
      videoTransparency: 50,
      videoState: 'on',
      textToSpeechLanguage: null
    };

    const sprites = spriteDefs.map((def, i) => {
      const costumes = def.costumes.map((c) =>
        registerSvgAsset(assetsMap, c.name, c.svg, c.cx !== undefined ? c.cx : (c.w ? c.w / 2 : 36), c.cy !== undefined ? c.cy : (c.h ? c.h / 2 : 36))
      );
      return {
        isStage: false,
        name: def.name || `Sprite${i + 1}`,
        variables: {},
        lists: {},
        broadcasts: {},
        blocks: {},
        comments: {},
        currentCostume: 0,
        costumes,
        sounds: def.sounds === 'pop_only' ? [popSound] : [popSound, laserSound],
        volume: 100,
        layerOrder: i + 1,
        visible: def.visible !== undefined ? !!def.visible : true,
        x: def.x || 0,
        y: def.y || 0,
        size: def.size !== undefined ? def.size : 100,
        direction: def.direction !== undefined ? normalizeDirection(def.direction) : 90,
        draggable: false,
        rotationStyle: def.rotationStyle || 'all around'
      };
    });

    return {
      projectJson: {
        targets: [stage, ...sprites],
        monitors: [],
        extensions: [],
        meta: {
          semver: '3.0.0',
          vm: '2.3.0',
          agent: 'pyScratch-1.14.1'
        }
      },
      assetsMap
    };
  }

  function createDefaultProject() {
    return createBaseProject(DEFAULT_BACKDROPS, 0, [
      { name: 'Sprite1', costumes: DEFAULT_SPRITE_COSTUMES, x: 0, y: 0, size: 100, direction: 90 }
    ]);
  }

  function createBlankProject() {
    return createBaseProject([BLANK_BACKDROP], 0, [
      { name: 'Sprite1', costumes: DEFAULT_SPRITE_COSTUMES, x: 0, y: 0, size: 100, direction: 90, sounds: 'pop_only' }
    ]);
  }

  function createTemplateProject(key) {
    switch (key) {
      case 'hexagon':
        return createBaseProject(DEFAULT_BACKDROPS, 0, [
          { name: 'Sprite1', costumes: DEFAULT_SPRITE_COSTUMES, x: 0, y: 0, size: 85, direction: 90 }
        ]);
      case 'functions':
        return createBaseProject([DEFAULT_BACKDROPS[0], DEFAULT_BACKDROPS[2]], 0, [
          { name: 'Sprite1', costumes: DEFAULT_SPRITE_COSTUMES, x: 0, y: 0, size: 80, direction: 90 }
        ]);
      case 'arrows':
        return createBaseProject([DEFAULT_BACKDROPS[2], DEFAULT_BACKDROPS[1]], 0, [
          { name: 'Sprite1', costumes: DEFAULT_SPRITE_COSTUMES, x: 0, y: 0, size: 85, direction: 90 }
        ]);
      case 'clones':
        return createBaseProject([DEFAULT_BACKDROPS[0], TEMPLATE_BACKDROPS.clicker_bg], 0, [
          { name: 'Sprite1', costumes: [{ ...STAR_SPRITE_COSTUME, w: 48, h: 48 }, ...DEFAULT_SPRITE_COSTUMES], x: 0, y: 0, size: 85, direction: 90 }
        ]);
      case 'quiz':
        return createBaseProject([TEMPLATE_BACKDROPS.quiz_bg, BLANK_BACKDROP], 0, [
          { name: 'Sprite1', costumes: DEFAULT_SPRITE_COSTUMES, x: -80, y: -60, size: 105, direction: 90, rotationStyle: 'left-right' }
        ]);
      case 'levels':
        return createBaseProject(DEFAULT_BACKDROPS, 0, [
          { name: 'Sprite1', costumes: DEFAULT_SPRITE_COSTUMES, x: -130, y: -45, size: 95, direction: 90, rotationStyle: 'left-right' }
        ]);
      case 'pong':
        return createBaseProject([TEMPLATE_BACKDROPS.pong_bg, DEFAULT_BACKDROPS[0]], 0, [
          { name: 'Sprite1', costumes: [TEMPLATE_SPRITE_COSTUMES.ball], x: 0, y: 80, size: 100, direction: 45 },
          { name: 'Paddle', costumes: [TEMPLATE_SPRITE_COSTUMES.paddle], x: 0, y: -135, size: 100, direction: 90, rotationStyle: "don't rotate", sounds: 'pop_only' }
        ]);
      case 'maze':
        return createBaseProject([TEMPLATE_BACKDROPS.maze_bg, DEFAULT_BACKDROPS[2]], 0, [
          { name: 'Sprite1', costumes: DEFAULT_SPRITE_COSTUMES, x: -174, y: -122, size: 55, direction: 90, rotationStyle: 'left-right' }
        ]);
      case 'clicker':
        return createBaseProject([TEMPLATE_BACKDROPS.clicker_bg, DEFAULT_BACKDROPS[0]], 0, [
          { name: 'Sprite1', costumes: [TEMPLATE_SPRITE_COSTUMES.target_orb, { ...STAR_SPRITE_COSTUME, w: 48, h: 48 }], x: 0, y: 0, size: 100, direction: 90 }
        ]);
      default:
        return createDefaultProject();
    }
  }

  function addSpriteToProject(projectJson, assetsMap, customName) {
    const existingNames = new Set(projectJson.targets.map((t) => t.name));
    let idx = projectJson.targets.filter((t) => !t.isStage).length + 1;
    let name = customName || `Sprite${idx}`;
    while (existingNames.has(name)) {
      idx++;
      name = `Sprite${idx}`;
    }

    const costume = registerSvgAsset(assetsMap, STAR_SPRITE_COSTUME.name, STAR_SPRITE_COSTUME.svg, 24, 24);
    const popSound = registerSoundAsset(assetsMap, 'pop', createBeepWavBytes(659.25, 0.1));
    const maxLayer = projectJson.targets.reduce((m, t) => Math.max(m, t.layerOrder || 0), 0);

    const newSprite = {
      isStage: false,
      name,
      variables: {},
      lists: {},
      broadcasts: {},
      blocks: {},
      comments: {},
      currentCostume: 0,
      costumes: [costume],
      sounds: [popSound],
      volume: 100,
      layerOrder: maxLayer + 1,
      visible: true,
      x: Math.min(180, (idx - 1) * 60),
      y: 0,
      size: 100,
      direction: 90,
      draggable: false,
      rotationStyle: 'all around'
    };

    projectJson.targets.push(newSprite);
    return newSprite;
  }

  function toUint8Array(data) {
    if (data instanceof Uint8Array) return data;
    if (data instanceof ArrayBuffer) return new Uint8Array(data);
    if (ArrayBuffer.isView(data)) {
      return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
    }
    throw new Error(tr('sb3_binary_expected'));
  }

  function makeUniqueName(existingNames, rawName, fallback) {
    const base = String(rawName || '').trim() || fallback;
    let candidate = base;
    let n = 2;
    while (existingNames.has(candidate)) {
      candidate = `${base}_${n++}`;
    }
    return candidate;
  }

  function parseSvgDimensions(svgText) {
    const vbMatch = svgText.match(/viewBox\s*=\s*["']\s*[-\d.]+\s+[-\d.]+\s+([\d.]+)\s+([\d.]+)\s*["']/i);
    if (vbMatch) {
      const w = parseFloat(vbMatch[1]);
      const h = parseFloat(vbMatch[2]);
      if (Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0) {
        return { width: w, height: h };
      }
    }
    const wMatch = svgText.match(/\bwidth\s*=\s*["']\s*([\d.]+)/i);
    const hMatch = svgText.match(/\bheight\s*=\s*["']\s*([\d.]+)/i);
    if (wMatch && hMatch) {
      const w = parseFloat(wMatch[1]);
      const h = parseFloat(hMatch[1]);
      if (Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0) {
        return { width: w, height: h };
      }
    }
    return null;
  }

  function parseRasterDimensions(bytes, format) {
    if (!bytes || bytes.length < 24) return null;
    if (format === 'png') {
      if (
        bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 &&
        bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a
      ) {
        const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
        const width = view.getUint32(16, false);
        const height = view.getUint32(20, false);
        if (width > 0 && height > 0) return { width, height };
      }
      return null;
    }
    if (format === 'jpg') {
      if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
      let offset = 2;
      while (offset + 4 < bytes.length) {
        if (bytes[offset] !== 0xff) {
          offset++;
          continue;
        }
        while (offset < bytes.length && bytes[offset] === 0xff) offset++;
        if (offset >= bytes.length) break;
        const marker = bytes[offset++];
        if (marker === 0xd9 || marker === 0xda) break;
        if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
        if (offset + 2 > bytes.length) break;
        const segLen = (bytes[offset] << 8) | bytes[offset + 1];
        if (segLen < 2 || offset + segLen > bytes.length) break;
        if (
          (marker >= 0xc0 && marker <= 0xc3) ||
          (marker >= 0xc5 && marker <= 0xc7) ||
          (marker >= 0xc9 && marker <= 0xcb) ||
          (marker >= 0xcd && marker <= 0xcf)
        ) {
          if (offset + 7 <= bytes.length) {
            const height = (bytes[offset + 3] << 8) | bytes[offset + 4];
            const width = (bytes[offset + 5] << 8) | bytes[offset + 6];
            if (width > 0 && height > 0) return { width, height };
          }
          break;
        }
        offset += segLen;
      }
    }
    return null;
  }

  function parseWavMetadata(bytes) {
    const fallback = { rate: 22050, sampleCount: 0 };
    if (!bytes || bytes.length < 44) return fallback;
    const ascii = (start, len) => {
      let s = '';
      for (let i = 0; i < len && start + i < bytes.length; i++) {
        s += String.fromCharCode(bytes[start + i]);
      }
      return s;
    };
    if (ascii(0, 4) !== 'RIFF' || ascii(8, 4) !== 'WAVE') {
      return fallback;
    }

    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let rate = 0;
    let channels = 0;
    let bitsPerSample = 0;
    let dataSize = 0;

    let offset = 12;
    while (offset + 8 <= bytes.length) {
      const chunkId = ascii(offset, 4);
      const chunkSize = view.getUint32(offset + 4, true);
      const dataStart = offset + 8;
      const available = Math.max(0, bytes.length - dataStart);
      const clampedSize = Math.min(chunkSize, available);

      if (chunkId === 'fmt ' && clampedSize >= 16) {
        channels = view.getUint16(dataStart + 2, true);
        rate = view.getUint32(dataStart + 4, true);
        bitsPerSample = view.getUint16(dataStart + 14, true);
      } else if (chunkId === 'data') {
        dataSize = clampedSize;
      }

      const step = 8 + chunkSize + (chunkSize % 2);
      if (!Number.isFinite(step) || step < 8) break;
      offset += step;
    }

    const sampleRate = rate > 0 ? rate : 22050;
    let sampleCount = 0;
    if (dataSize > 0 && channels > 0 && bitsPerSample > 0) {
      const frameBytes = channels * (bitsPerSample / 8);
      if (frameBytes > 0) {
        sampleCount = Math.floor(dataSize / frameBytes);
      }
    }
    return { rate: sampleRate, sampleCount };
  }

  function validateTargetIndex(projectJson, targetIdx) {
    if (!projectJson || !Array.isArray(projectJson.targets)) {
      throw new Error(tr('sb3_bad_project'));
    }
    if (!Number.isInteger(targetIdx) || targetIdx < 0 || targetIdx >= projectJson.targets.length) {
      throw new Error(tr('sb3_bad_index'));
    }
    return projectJson.targets[targetIdx];
  }

  const SPRITE_MENU_OPCODES = new Set([
    'sensing_touchingobjectmenu', 'motion_goto_menu', 'motion_glideto_menu',
    'motion_pointtowards_menu', 'sensing_distancetomenu', 'sensing_of_object_menu',
    'control_create_clone_of_menu'
  ]);

  function forEachSpriteMenuField(projectJson, fn) {
    for (const t of projectJson.targets || []) {
      for (const b of Object.values(t.blocks || {})) {
        if (!b || Array.isArray(b) || !SPRITE_MENU_OPCODES.has(b.opcode) || !b.fields) continue;
        for (const field of Object.values(b.fields)) {
          if (Array.isArray(field)) fn(field);
        }
      }
    }
  }

  function renameSprite(projectJson, targetIdx, newName) {
    const target = validateTargetIndex(projectJson, targetIdx);
    if (target.isStage) {
      throw new Error(tr('sb3_rename_stage'));
    }
    const trimmed = String(newName ?? '').trim();
    if (!trimmed) {
      throw new Error(tr('sb3_empty_name'));
    }
    if (trimmed === 'Stage') {
      throw new Error(tr('sb3_reserved_stage'));
    }
    const duplicate = projectJson.targets.some((t, i) => i !== targetIdx && t.name === trimmed);
    if (duplicate) {
      throw new Error(tr('sb3_name_exists', { name: trimmed }));
    }
    const oldName = target.name;
    target.name = trimmed;
    forEachSpriteMenuField(projectJson, (field) => {
      if (field[0] === oldName) field[0] = trimmed;
    });
    if (Array.isArray(projectJson.monitors)) {
      for (const m of projectJson.monitors) {
        if (m && m.spriteName === oldName) {
          m.spriteName = trimmed;
        }
      }
    }
    return target;
  }

  function deleteSprite(projectJson, targetIdx) {
    const target = validateTargetIndex(projectJson, targetIdx);
    if (target.isStage) {
      throw new Error(tr('sb3_delete_stage'));
    }
    const spriteCount = projectJson.targets.filter((t) => !t.isStage).length;
    if (spriteCount <= 1) {
      throw new Error(tr('sb3_delete_last'));
    }
    const [removed] = projectJson.targets.splice(targetIdx, 1);
    if (removed && removed.name) {
      forEachSpriteMenuField(projectJson, (field) => {
        if (field[0] === removed.name) field[0] = '_mouse_';
      });
    }
    if (Array.isArray(projectJson.monitors) && removed && removed.name) {
      projectJson.monitors = projectJson.monitors.filter((m) => !m || m.spriteName !== removed.name);
    }
    return removed;
  }

  const VALID_ROTATION_STYLES = new Set(['all around', 'left-right', "don't rotate"]);

  function updateSpriteProps(projectJson, targetIdx, props) {
    const target = validateTargetIndex(projectJson, targetIdx);
    if (target.isStage) {
      throw new Error(tr('sb3_sprite_only_props'));
    }
    if (!props || typeof props !== 'object') {
      return target;
    }
    if (props.x !== undefined) {
      const x = Number(props.x);
      if (Number.isFinite(x)) target.x = Math.round(x * 100) / 100;
    }
    if (props.y !== undefined) {
      const y = Number(props.y);
      if (Number.isFinite(y)) target.y = Math.round(y * 100) / 100;
    }
    if (props.size !== undefined) {
      const size = Number(props.size);
      if (Number.isFinite(size)) target.size = Math.max(5, Math.min(500, Math.round(size * 100) / 100));
    }
    if (props.direction !== undefined) {
      const direction = Number(props.direction);
      if (Number.isFinite(direction)) target.direction = normalizeDirection(direction);
    }
    if (props.visible !== undefined) {
      target.visible = Boolean(props.visible);
    }
    if (props.draggable !== undefined) {
      target.draggable = Boolean(props.draggable);
    }
    if (props.rotationStyle !== undefined && VALID_ROTATION_STYLES.has(props.rotationStyle)) {
      target.rotationStyle = props.rotationStyle;
    }
    return target;
  }

  function addCostumeAsset(projectJson, assetsMap, targetIdx, name, dataFormat, content, centerX, centerY) {
    const target = validateTargetIndex(projectJson, targetIdx);
    if (!Array.isArray(target.costumes)) target.costumes = [];

    let fmt = String(dataFormat || '').trim().toLowerCase().replace(/^\./, '');
    if (fmt === 'jpeg') fmt = 'jpg';
    if (!['svg', 'png', 'jpg'].includes(fmt)) {
      throw new Error(tr('sb3_bad_costume_format', { format: dataFormat }));
    }

    let storedContent;
    let dims = null;
    if (fmt === 'svg') {
      const svgText = typeof content === 'string' ? content : utf8BytesToString(toUint8Array(content));
      if (!svgText.trim()) {
        throw new Error(tr('sb3_empty_svg'));
      }
      dims = parseSvgDimensions(svgText);
      // Keep raw bytes so the md5 always matches the stored file.
      storedContent = typeof content === 'string' ? stringToUtf8Bytes(content) : toUint8Array(content);
    } else {
      storedContent = toUint8Array(content);
      if (storedContent.length === 0) {
        throw new Error(tr('sb3_empty_image'));
      }
      dims = parseRasterDimensions(storedContent, fmt);
    }

    const existingNames = new Set(target.costumes.map((c) => c.name));
    const uniqueName = makeUniqueName(existingNames, name, target.isStage ? 'backdrop' : 'costume');

    const assetId = md5(storedContent);
    const md5ext = `${assetId}.${fmt}`;
    if (assetsMap) {
      assetsMap.set(md5ext, storedContent);
    }

    const defaultX = dims ? Math.round(dims.width / 2) : target.isStage ? 240 : 32;
    const defaultY = dims ? Math.round(dims.height / 2) : target.isStage ? 180 : 32;
    const rx = centerX !== undefined && centerX !== null && Number.isFinite(Number(centerX)) ? Number(centerX) : defaultX;
    const ry = centerY !== undefined && centerY !== null && Number.isFinite(Number(centerY)) ? Number(centerY) : defaultY;

    const costumeObj = {
      name: uniqueName,
      bitmapResolution: 1,
      dataFormat: fmt,
      assetId,
      md5ext,
      rotationCenterX: rx,
      rotationCenterY: ry
    };

    target.costumes.push(costumeObj);
    return costumeObj;
  }

  async function decodeAudioMetadata(bytes) {
    const fallback = { rate: 44100, sampleCount: 0 };
    try {
      const Ctx = typeof AudioContext !== 'undefined' ? AudioContext
        : (typeof webkitAudioContext !== 'undefined' ? webkitAudioContext : null);
      if (!Ctx) return fallback;
      const ctx = new Ctx();
      try {
        const copy = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
        const buf = await ctx.decodeAudioData(copy);
        return { rate: Math.round(buf.sampleRate) || 44100, sampleCount: buf.length || 0 };
      } finally {
        if (ctx.close) ctx.close().catch(() => {});
      }
    } catch (_) {
      return fallback;
    }
  }

  function addSoundAsset(projectJson, assetsMap, targetIdx, name, dataFormat, uint8Bytes) {
    const target = validateTargetIndex(projectJson, targetIdx);
    if (!Array.isArray(target.sounds)) target.sounds = [];

    const fmt = String(dataFormat || '').trim().toLowerCase().replace(/^\./, '');
    if (!['wav', 'mp3'].includes(fmt)) {
      throw new Error(tr('sb3_bad_sound_format', { format: dataFormat }));
    }

    const bytes = toUint8Array(uint8Bytes);
    if (bytes.length === 0) {
      throw new Error(tr('sb3_empty_audio'));
    }

    const existingNames = new Set(target.sounds.map((s) => s.name));
    const uniqueName = makeUniqueName(existingNames, name, 'sound');

    const assetId = md5(bytes);
    const md5ext = `${assetId}.${fmt}`;
    if (assetsMap) {
      assetsMap.set(md5ext, bytes);
    }

    const meta = fmt === 'wav' ? parseWavMetadata(bytes) : { rate: 44100, sampleCount: 0 };

    const soundObj = {
      name: uniqueName,
      assetId,
      dataFormat: fmt,
      format: '',
      rate: meta.rate,
      sampleCount: meta.sampleCount,
      md5ext
    };

    target.sounds.push(soundObj);
    if (fmt === 'mp3') {
      // Real rate/sampleCount are filled in asynchronously (the object is mutated in place).
      soundObj.metadataReady = decodeAudioMetadata(bytes).then((m) => {
        if (m.sampleCount > 0) {
          soundObj.rate = m.rate;
          soundObj.sampleCount = m.sampleCount;
        }
      });
      Object.defineProperty(soundObj, 'metadataReady', { enumerable: false });
    }
    return soundObj;
  }

  function isAssetReferenced(projectJson, md5ext) {
    if (!projectJson || !Array.isArray(projectJson.targets) || !md5ext) return false;
    for (const t of projectJson.targets) {
      if (!t) continue;
      if (Array.isArray(t.costumes) && t.costumes.some((c) => c && c.md5ext === md5ext)) return true;
      if (Array.isArray(t.sounds) && t.sounds.some((s) => s && s.md5ext === md5ext)) return true;
    }
    return false;
  }

  function deleteCostumeAsset(projectJson, assetsMap, targetIdx, costumeIdx) {
    const target = validateTargetIndex(projectJson, targetIdx);
    const list = Array.isArray(target.costumes) ? target.costumes : [];
    if (!Number.isInteger(costumeIdx) || costumeIdx < 0 || costumeIdx >= list.length) {
      throw new Error(tr('sb3_bad_asset_index'));
    }
    if (list.length <= 1) {
      throw new Error(tr(target.isStage ? 'sb3_delete_last_backdrop' : 'sb3_delete_last_costume'));
    }
    const [removed] = list.splice(costumeIdx, 1);
    let cur = Number.isInteger(target.currentCostume) ? target.currentCostume : 0;
    if (costumeIdx < cur) cur -= 1;
    target.currentCostume = Math.max(0, Math.min(list.length - 1, cur));
    if (assetsMap && removed && removed.md5ext && !isAssetReferenced(projectJson, removed.md5ext)) {
      assetsMap.delete(removed.md5ext);
    }
    return removed;
  }

  function reorderCostumeAsset(projectJson, targetIdx, fromIdx, toIdx) {
    const target = validateTargetIndex(projectJson, targetIdx);
    const list = Array.isArray(target.costumes) ? target.costumes : [];
    if (
      !Number.isInteger(fromIdx) || fromIdx < 0 || fromIdx >= list.length ||
      !Number.isInteger(toIdx) || toIdx < 0 || toIdx >= list.length
    ) {
      throw new Error(tr('sb3_bad_asset_index'));
    }
    if (fromIdx === toIdx) return list;
    const [moved] = list.splice(fromIdx, 1);
    list.splice(toIdx, 0, moved);
    const cur = Number.isInteger(target.currentCostume) ? target.currentCostume : 0;
    if (cur === fromIdx) {
      target.currentCostume = toIdx;
    } else if (fromIdx < cur && cur <= toIdx) {
      target.currentCostume = cur - 1;
    } else if (toIdx <= cur && cur < fromIdx) {
      target.currentCostume = cur + 1;
    }
    return list;
  }

  function deleteSoundAsset(projectJson, assetsMap, targetIdx, soundIdx) {
    const target = validateTargetIndex(projectJson, targetIdx);
    const list = Array.isArray(target.sounds) ? target.sounds : [];
    if (!Number.isInteger(soundIdx) || soundIdx < 0 || soundIdx >= list.length) {
      throw new Error(tr('sb3_bad_asset_index'));
    }
    const [removed] = list.splice(soundIdx, 1);
    if (assetsMap && removed && removed.md5ext && !isAssetReferenced(projectJson, removed.md5ext)) {
      assetsMap.delete(removed.md5ext);
    }
    return removed;
  }

  function reorderSoundAsset(projectJson, targetIdx, fromIdx, toIdx) {
    const target = validateTargetIndex(projectJson, targetIdx);
    const list = Array.isArray(target.sounds) ? target.sounds : [];
    if (
      !Number.isInteger(fromIdx) || fromIdx < 0 || fromIdx >= list.length ||
      !Number.isInteger(toIdx) || toIdx < 0 || toIdx >= list.length
    ) {
      throw new Error(tr('sb3_bad_asset_index'));
    }
    if (fromIdx === toIdx) return list;
    const [moved] = list.splice(fromIdx, 1);
    list.splice(toIdx, 0, moved);
    return list;
  }

  function renameCostumeAsset(projectJson, targetIdx, costumeIdx, newName) {
    const target = validateTargetIndex(projectJson, targetIdx);
    const list = Array.isArray(target.costumes) ? target.costumes : [];
    if (!Number.isInteger(costumeIdx) || costumeIdx < 0 || costumeIdx >= list.length) {
      throw new Error(tr('sb3_bad_asset_index'));
    }
    const trimmed = String(newName ?? '').trim();
    if (!trimmed) {
      throw new Error(tr('sb3_empty_name'));
    }
    const oldName = list[costumeIdx].name;
    if (trimmed === oldName) return list[costumeIdx];
    if (list.some((c, i) => i !== costumeIdx && c && c.name === trimmed)) {
      throw new Error(tr('sb3_name_exists', { name: trimmed }));
    }
    list[costumeIdx].name = trimmed;
    if (target.isStage) {
      for (const t of projectJson.targets || []) {
        for (const b of Object.values((t && t.blocks) || {})) {
          if (!b || Array.isArray(b) || !b.fields) continue;
          if ((b.opcode === 'looks_backdrops' || b.opcode === 'event_whenbackdropswitchesto') && Array.isArray(b.fields.BACKDROP) && b.fields.BACKDROP[0] === oldName) {
            b.fields.BACKDROP[0] = trimmed;
          }
        }
      }
    } else {
      for (const b of Object.values(target.blocks || {})) {
        if (!b || Array.isArray(b) || !b.fields) continue;
        if (b.opcode === 'looks_costume' && Array.isArray(b.fields.COSTUME) && b.fields.COSTUME[0] === oldName) {
          b.fields.COSTUME[0] = trimmed;
        }
      }
    }
    return list[costumeIdx];
  }

  function renameSoundAsset(projectJson, targetIdx, soundIdx, newName) {
    const target = validateTargetIndex(projectJson, targetIdx);
    const list = Array.isArray(target.sounds) ? target.sounds : [];
    if (!Number.isInteger(soundIdx) || soundIdx < 0 || soundIdx >= list.length) {
      throw new Error(tr('sb3_bad_asset_index'));
    }
    const trimmed = String(newName ?? '').trim();
    if (!trimmed) {
      throw new Error(tr('sb3_empty_name'));
    }
    const oldName = list[soundIdx].name;
    if (trimmed === oldName) return list[soundIdx];
    if (list.some((s, i) => i !== soundIdx && s && s.name === trimmed)) {
      throw new Error(tr('sb3_name_exists', { name: trimmed }));
    }
    list[soundIdx].name = trimmed;
    for (const b of Object.values(target.blocks || {})) {
      if (!b || Array.isArray(b) || !b.fields) continue;
      if (b.opcode === 'sound_sounds_menu' && Array.isArray(b.fields.SOUND_MENU) && b.fields.SOUND_MENU[0] === oldName) {
        b.fields.SOUND_MENU[0] = trimmed;
      }
    }
    return list[soundIdx];
  }

  async function loadSb3(arrayBuffer) {
    if (typeof JSZip === 'undefined') {
      throw new Error(tr('sb3_no_jszip'));
    }
    const zip = await JSZip.loadAsync(arrayBuffer);
    const projectFile = zip.file('project.json');
    if (!projectFile) {
      throw new Error(tr('sb3_no_project_json'));
    }
    const projectText = await projectFile.async('string');
    const projectJson = JSON.parse(projectText);
    if (!projectJson || !Array.isArray(projectJson.targets) || projectJson.targets.length === 0) {
      throw new Error(tr('sb3_bad_project_json'));
    }

    const assetsMap = new Map();
    const entries = Object.keys(zip.files);
    for (const filename of entries) {
      if (filename === 'project.json' || zip.files[filename].dir) continue;
      const data = await zip.files[filename].async('uint8array');
      assetsMap.set(filename, data);
    }

    return { projectJson, assetsMap };
  }

  function getScratchSounds() {
    if (global.ScratchSounds) return global.ScratchSounds;
    if (typeof module !== 'undefined' && module.exports && typeof require === 'function') {
      try { return require('./scratchSounds.js'); } catch (_) { return null; }
    }
    return null;
  }

  /**
   * Ensures every sound name referenced by sound_sounds_menu blocks exists in target.sounds
   * and has a valid deterministic PCM WAV entry in assetsMap (deduplicated per archive).
   * Existing/custom sounds on a target are preserved untouched.
   */
  function ensureReferencedSoundAssets(projectJson, assetsMap) {
    if (!projectJson || !Array.isArray(projectJson.targets)) return 0;
    const ss = getScratchSounds();
    let added = 0;

    for (const target of projectJson.targets) {
      if (!target || !target.blocks) continue;
      const referenced = new Set();
      for (const b of Object.values(target.blocks)) {
        if (!b || Array.isArray(b) || b.opcode !== 'sound_sounds_menu' || !b.fields) continue;
        const field = b.fields.SOUND_MENU;
        if (Array.isArray(field) && typeof field[0] === 'string' && field[0].trim() !== '') {
          referenced.add(field[0]);
        }
      }
      if (referenced.size === 0) continue;

      if (!Array.isArray(target.sounds)) target.sounds = [];
      const existing = new Set(target.sounds.filter(Boolean).map((s) => s.name));

      for (const soundName of referenced) {
        if (existing.has(soundName)) continue;
        let wavBytes;
        let rate = 22050;
        let sampleCount = 0;
        if (ss && typeof ss.getSoundSynthProfile === 'function' && typeof ss.generateProceduralWav === 'function') {
          const profile = ss.getSoundSynthProfile(soundName);
          wavBytes = ss.generateProceduralWav(profile);
          const meta = parseWavMetadata(wavBytes);
          rate = meta.rate;
          sampleCount = meta.sampleCount;
        } else {
          const fallback = createBeepWavBytes(523.25, 0.25);
          wavBytes = fallback.bytes;
          rate = fallback.rate;
          sampleCount = fallback.sampleCount;
        }
        const assetId = md5(wavBytes);
        const md5ext = `${assetId}.wav`;
        if (assetsMap && !assetsMap.has(md5ext)) {
          assetsMap.set(md5ext, wavBytes);
        }
        target.sounds.push({
          name: soundName,
          assetId,
          dataFormat: 'wav',
          format: '',
          rate,
          sampleCount,
          md5ext
        });
        existing.add(soundName);
        added++;
      }
    }
    return added;
  }

  async function saveSb3(projectJson, assetsMap, outputType = 'blob') {
    if (typeof JSZip === 'undefined') {
      throw new Error(tr('sb3_no_jszip'));
    }
    ensureReferencedSoundAssets(projectJson, assetsMap);
    const zip = new JSZip();
    zip.file('project.json', JSON.stringify(projectJson));

    if (assetsMap) {
      for (const [filename, data] of assetsMap.entries()) {
        if (filename === 'project.json') continue;
        zip.file(filename, data);
      }
    }

    return await zip.generateAsync({ type: outputType, compression: 'DEFLATE' });
  }

  function svgPreviewText(assetsMap, md5ext) {
    const v = assetsMap ? assetsMap.get(md5ext) : null;
    if (typeof v === 'string') return v;
    if (v && typeof v.byteLength === 'number' && String(md5ext).toLowerCase().endsWith('.svg')) {
      return utf8BytesToString(toUint8Array(v));
    }
    return null;
  }

  function getTargetAssets(projectJson, assetsMap) {
    const stageIdx = projectJson.targets.findIndex((t) => t.isStage);
    const stage = stageIdx >= 0 ? projectJson.targets[stageIdx] : null;
    const sprites = projectJson.targets
      .map((t, idx) => ({ t, idx }))
      .filter(({ t }) => !t.isStage);
    return {
      backdrops: stage
        ? (stage.costumes || []).map((c) => ({
            name: c.name,
            md5ext: c.md5ext,
            dataFormat: c.dataFormat,
            svg: svgPreviewText(assetsMap, c.md5ext)
          }))
        : [],
      stageSounds: stage ? (stage.sounds || []).map((snd) => snd.name) : [],
      sprites: sprites.map(({ t: s, idx }) => ({
        targetIdx: idx,
        name: s.name,
        x: s.x,
        y: s.y,
        size: s.size,
        direction: s.direction,
        visible: s.visible,
        rotationStyle: s.rotationStyle || 'all around',
        draggable: !!s.draggable,
        costumes: (s.costumes || []).map((c) => ({
          name: c.name,
          md5ext: c.md5ext,
          dataFormat: c.dataFormat,
          svg: svgPreviewText(assetsMap, c.md5ext)
        })),
        sounds: (s.sounds || []).map((snd) => snd.name)
      }))
    };
  }

  const api = {
    md5,
    utf8BytesToString,
    normalizeDirection,
    createDefaultProject,
    createBlankProject,
    createTemplateProject,
    addSpriteToProject,
    renameSprite,
    deleteSprite,
    updateSpriteProps,
    addCostumeAsset,
    addSoundAsset,
    deleteCostumeAsset,
    reorderCostumeAsset,
    renameCostumeAsset,
    deleteSoundAsset,
    reorderSoundAsset,
    renameSoundAsset,
    ensureReferencedSoundAssets,
    loadSb3,
    saveSb3,
    getTargetAssets
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    global.Sb3Bridge = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
