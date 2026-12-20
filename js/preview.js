/**
 * preview.js
 * Full-featured Canvas 2D Scratch 3.0 Stage Simulator (480x360)
 * Supports Multi-Sprites, SVG Costumes/Backdrops, Pen + Stamp, Glide, Clones,
 * Custom Procedures (def), Broadcasts, Mouse/Key Sensing, Ask/Answer inline prompt,
 * Variables/Lists telemetry, and Web Audio sound playback.
 */

(function (global) {
  'use strict';

  function toScratchNumber(val) {
    if (typeof val === 'number') return Number.isNaN(val) ? 0 : val;
    if (typeof val === 'boolean') return val ? 1 : 0;
    if (val === null || val === undefined || val === '') return 0;
    const n = Number(val);
    return Number.isNaN(n) ? 0 : n;
  }

  function isScratchInt(rawVal, nodeMeta = null) {
    if (nodeMeta && nodeMeta.isFloat) return false;
    if (typeof rawVal === 'string') {
      if (rawVal.includes('.')) return false;
      const n = Number(rawVal);
      return Number.isNaN(n) ? true : Number.isInteger(n);
    }
    if (typeof rawVal === 'number') {
      return Number.isNaN(rawVal) ? true : Number.isInteger(rawVal);
    }
    return true;
  }

  function scratchRandom(rawA, rawB, metaA = null, metaB = null) {
    const nFrom = toScratchNumber(rawA);
    const nTo = toScratchNumber(rawB);
    const low = nFrom <= nTo ? nFrom : nTo;
    const high = nFrom <= nTo ? nTo : nFrom;
    if (low === high) return low;
    if (isScratchInt(rawA, metaA) && isScratchInt(rawB, metaB)) {
      return low + Math.floor(Math.random() * ((high + 1) - low));
    }
    return Math.random() * (high - low) + low;
  }

  function sanitizeVarKey(name) {
    return (
      String(name || '')
        .trim()
        .replace(/[^a-zA-Z0-9_\u0400-\u04FF]/g, '_')
        .replace(/^(\d)/, '_$1') || 'v'
    );
  }

  function scratchMod(a, b) {
    const na = toScratchNumber(a);
    const nb = toScratchNumber(b);
    if (nb === 0) return NaN;
    let r = na % nb;
    if (r / nb < 0) r += nb;
    return r;
  }

  function scratchTrig(op, deg) {
    const n = toScratchNumber(deg);
    if (op === 'sin') return parseFloat(Math.sin((Math.PI * n) / 180).toFixed(10));
    if (op === 'cos') return parseFloat(Math.cos((Math.PI * n) / 180).toFixed(10));
    if (op === 'tan') {
      const mod = ((n % 360) + 360) % 360;
      if (mod === 90) return Infinity;
      if (mod === 270) return -Infinity;
      return parseFloat(Math.tan((Math.PI * n) / 180).toFixed(10));
    }
    return 0;
  }

  function scratchListToString(arr) {
    if (!Array.isArray(arr) || arr.length === 0) return '';
    const allSingleChar = arr.every((el) => typeof el === 'string' && el.length === 1);
    return arr.join(allSingleChar ? '' : ' ');
  }

  function hsbToCssRgba(h, s, v, a) {
    const hh = ((h % 360) + 360) % 360;
    const ss = Math.max(0, Math.min(100, s)) / 100;
    const vv = Math.max(0, Math.min(100, v)) / 100;
    const aa = Number(Math.max(0, Math.min(1, a)).toFixed(3));
    const c = vv * ss;
    const x = c * (1 - Math.abs(((hh / 60) % 2) - 1));
    const m = vv - c;
    let r = 0;
    let g = 0;
    let b = 0;
    if (hh < 60) { r = c; g = x; }
    else if (hh < 120) { r = x; g = c; }
    else if (hh < 180) { g = c; b = x; }
    else if (hh < 240) { g = x; b = c; }
    else if (hh < 300) { r = x; b = c; }
    else { r = c; b = x; }
    const R = Math.round((r + m) * 255);
    const G = Math.round((g + m) * 255);
    const B = Math.round((b + m) * 255);
    return `rgba(${R}, ${G}, ${B}, ${aa})`;
  }

  function rgbToHsb(r, g, b, a = 1) {
    const rn = r / 255;
    const gn = g / 255;
    const bn = b / 255;
    const max = Math.max(rn, gn, bn);
    const min = Math.min(rn, gn, bn);
    const d = max - min;
    let h = 0;
    if (d !== 0) {
      if (max === rn) h = ((gn - bn) / d) % 6;
      else if (max === gn) h = (bn - rn) / d + 2;
      else h = (rn - gn) / d + 4;
      h *= 60;
      if (h < 0) h += 360;
    }
    const s = max === 0 ? 0 : (d / max) * 100;
    const v = max * 100;
    return { h, s, v, a };
  }

  const ASYNC_CALL_NAMES = new Set([
    'wait',
    'wait_until',
    'glide',
    'glide_to',
    'broadcast_and_wait',
    'switch_backdrop_and_wait',
    'play_sound_until_done',
    'ask',
    'play_drum',
    'rest',
    'play_note',
    'speak',
    'wedo_motor_on_for',
    'ev3_motor_clockwise',
    'ev3_motor_counter_clockwise',
    'ev3_beep',
    'boost_motor_on_for',
    'boost_motor_on_for_rotation'
  ]);

  const HARDWARE_BLE_PROFILES = Object.freeze({
    wedo2: Object.freeze({
      serviceUuid: '00001523-1212-efde-1523-785feabcd123',
      ioServiceUuid: '00004f0e-1212-efde-1523-785feabcd123',
      namePrefix: 'LPF2'
    }),
    microbit: Object.freeze({
      serviceUuid: 0xf005,
      txCharUuid: '5261da02-fa7e-42ab-850b-7c80220097cc',
      rxCharUuid: '5261da01-fa7e-42ab-850b-7c80220097cc',
      namePrefix: 'BBC micro:bit'
    }),
    ev3: Object.freeze({
      serviceUuid: null,
      namePrefix: 'EV3'
    }),
    boost: Object.freeze({
      serviceUuid: '00001623-1212-efde-1623-785feabcd123',
      charUuid: '00001624-1212-efde-1623-785feabcd123',
      namePrefix: 'LEGO Move Hub'
    }),
    gdxfor: Object.freeze({
      serviceUuid: 'd91714ef-28b9-4f91-ba16-f0d9a604f112',
      commandCharUuid: 'f4bf14a6-c7d5-4b6d-8aa8-df1a7c83adcb',
      responseCharUuid: 'b41e6675-a329-40e0-aa01-44d2f444babe',
      namePrefix: 'GDX-FOR'
    })
  });

  const HARDWARE_HAT_DECORATORS = new Set([
    'when_wedo_distance',
    'when_wedo_tilted',
    'when_microbit_button_pressed',
    'when_microbit_gesture',
    'when_microbit_tilted',
    'when_microbit_pin_connected',
    'when_ev3_button_pressed',
    'when_ev3_distance_less_than',
    'when_ev3_brightness_less_than',
    'when_boost_color',
    'when_boost_tilted',
    'when_gdx_gesture',
    'when_gdx_force',
    'when_gdx_tilted'
  ]);

  function createDefaultHardwareState() {
    const st = Object.create(null);
    st.wedo2 = {
      distance: 0,
      tiltX: 0,
      tiltY: 0,
      lightHue: 50,
      motors: Object.assign(Object.create(null), { motor: { power: 100, dir: 'this way', on: false }, 'motor A': { power: 100, dir: 'this way', on: false }, 'motor B': { power: 100, dir: 'this way', on: false } })
    };
    st.microbit = {
      buttons: Object.assign(Object.create(null), { A: false, B: false }),
      pins: Object.assign(Object.create(null), { '0': false, '1': false, '2': false }),
      gesture: '',
      tiltX: 0,
      tiltY: 0,
      matrix: '0000000000000000000000000',
      text: ''
    };
    st.ev3 = {
      distance: 0,
      brightness: 0,
      buttons: Object.assign(Object.create(null), { '1': false, '2': false, '3': false, '4': false }),
      motors: Object.assign(Object.create(null), { A: { power: 100, position: 0 }, B: { power: 100, position: 0 }, C: { power: 100, position: 0 }, D: { power: 100, position: 0 } })
    };
    st.boost = {
      color: '',
      tiltX: 0,
      tiltY: 0,
      lightHue: 50,
      motors: Object.assign(Object.create(null), { A: { speed: 100, dir: 'this way', on: false, position: 0 }, B: { speed: 100, dir: 'this way', on: false, position: 0 }, C: { speed: 100, dir: 'this way', on: false, position: 0 }, D: { speed: 100, dir: 'this way', on: false, position: 0 } })
    };
    st.gdxfor = {
      force: 0,
      gesture: '',
      falling: false,
      tiltX: 0,
      tiltY: 0,
      spin: Object.assign(Object.create(null), { x: 0, y: 0, z: 0 }),
      accel: Object.assign(Object.create(null), { x: 0, y: 0, z: 0 })
    };
    return st;
  }

  function normalizeDirection(deg) {
    const n = toScratchNumber(deg);
    if (!Number.isFinite(n)) return 90;
    let d = ((((n + 180) % 360) + 360) % 360) - 180;
    if (d === -180) d = 180;
    const rounded = Math.round(d * 100) / 100;
    return Object.is(rounded, -0) ? 0 : rounded;
  }

  function parseSvgViewBoxDims(svgText) {
    if (typeof svgText !== 'string' || !svgText) return null;
    const tagMatch = svgText.match(/<svg\b[^>]*>/i);
    if (!tagMatch) return null;
    const tag = tagMatch[0];
    const vbMatch = tag.match(/\bviewBox\s*=\s*["']\s*([-+\d.eE]+)[\s,]+([-+\d.eE]+)[\s,]+([\d.eE]+)[\s,]+([\d.eE]+)\s*["']/i);
    const wMatch = tag.match(/\bwidth\s*=\s*["']\s*([\d.]+)(?:px)?\s*["']/i);
    const hMatch = tag.match(/\bheight\s*=\s*["']\s*([\d.]+)(?:px)?\s*["']/i);
    const hasExplicitWH = Boolean(wMatch && hMatch);
    if (wMatch && hMatch) {
      const w = parseFloat(wMatch[1]);
      const h = parseFloat(hMatch[1]);
      if (Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0) {
        return { w, h, hasExplicitWH: true };
      }
    }
    if (vbMatch) {
      const w = parseFloat(vbMatch[3]);
      const h = parseFloat(vbMatch[4]);
      if (Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0) {
        return { w, h, hasExplicitWH };
      }
    }
    return null;
  }

  function getCostumeMetrics(costumeObj, img) {
    const isSvg = costumeObj && String(costumeObj.dataFormat || '').toLowerCase() === 'svg';
    const svgDims = isSvg && img && img._svgDims ? img._svgDims : null;
    let rawW = (img && (img.naturalWidth || img.width)) || 48;
    let rawH = (img && (img.naturalHeight || img.height)) || 48;
    if (svgDims && (!svgDims.hasExplicitWH || rawW <= 0 || rawH <= 0 || (rawW === 300 && rawH === 150 && (svgDims.w !== 300 || svgDims.h !== 150)))) {
      rawW = svgDims.w;
      rawH = svgDims.h;
    }
    const rawRes = costumeObj ? Number(costumeObj.bitmapResolution) : 1;
    const res = !isSvg && Number.isFinite(rawRes) && rawRes > 0 ? rawRes : 1;
    const rcx = costumeObj && Number.isFinite(Number(costumeObj.rotationCenterX)) ? Number(costumeObj.rotationCenterX) : rawW / 2;
    const rcy = costumeObj && Number.isFinite(Number(costumeObj.rotationCenterY)) ? Number(costumeObj.rotationCenterY) : rawH / 2;
    return {
      res,
      drawW: rawW / res,
      drawH: rawH / res,
      drawRx: rcx / res,
      drawRy: rcy / res
    };
  }

  function computeFencedPos(nx, ny, halfW, halfH) {
    const FENCE_PX = 15;
    const safeHalfW = Number.isFinite(Number(halfW)) && Number(halfW) > 0 ? Number(halfW) : 0;
    const safeHalfH = Number.isFinite(Number(halfH)) && Number(halfH) > 0 ? Number(halfH) : 0;
    const marginX = Math.max(0, safeHalfW - FENCE_PX);
    const marginY = Math.max(0, safeHalfH - FENCE_PX);
    const safeX = Number.isFinite(Number(nx)) ? Number(nx) : 0;
    const safeY = Number.isFinite(Number(ny)) ? Number(ny) : 0;
    return {
      x: Math.max(-240 - marginX, Math.min(240 + marginX, safeX)),
      y: Math.max(-180 - marginY, Math.min(180 + marginY, safeY))
    };
  }

  function computeActorBounds(x, y, direction, size, rotationStyle, metrics) {
    const safeX = Number.isFinite(Number(x)) ? Number(x) : 0;
    const safeY = Number.isFinite(Number(y)) ? Number(y) : 0;
    const safeDir = Number.isFinite(Number(direction)) ? Number(direction) : 90;
    const scale = Math.max(0.05, (Number.isFinite(Number(size)) ? Number(size) : 100) / 100);
    let rad = ((safeDir - 90) * Math.PI) / 180;
    let flipX = 1;
    if (rotationStyle === "don't rotate") {
      rad = 0;
    } else if (rotationStyle === 'left-right') {
      rad = 0;
      if (((safeDir % 360) + 360) % 360 > 180) {
        flipX = -1;
      }
    }
    const drawW = metrics && Number.isFinite(Number(metrics.drawW)) ? Number(metrics.drawW) : 48;
    const drawH = metrics && Number.isFinite(Number(metrics.drawH)) ? Number(metrics.drawH) : 48;
    const drawRx = metrics && Number.isFinite(Number(metrics.drawRx)) ? Number(metrics.drawRx) : drawW / 2;
    const drawRy = metrics && Number.isFinite(Number(metrics.drawRy)) ? Number(metrics.drawRy) : drawH / 2;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);

    if (drawW <= 0 || drawH <= 0) {
      return {
        left: safeX, right: safeX, bottom: safeY, top: safeY,
        width: 0, height: 0,
        rad, cos, sin, flipX, scale,
        drawW: 0, drawH: 0, drawRx: 0, drawRy: 0
      };
    }

    const x0 = -drawRx;
    const x1 = drawW - drawRx;
    const y0 = -drawRy;
    const y1 = drawH - drawRy;
    const corners = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
    let left = Infinity;
    let right = -Infinity;
    let bottom = Infinity;
    let top = -Infinity;
    for (let i = 0; i < 4; i++) {
      const sx = corners[i][0] * scale * flipX;
      const sy = corners[i][1] * scale;
      const wx = safeX + (sx * cos - sy * sin);
      const wy = safeY - (sx * sin + sy * cos);
      if (wx < left) left = wx;
      if (wx > right) right = wx;
      if (wy < bottom) bottom = wy;
      if (wy > top) top = wy;
    }
    return {
      left, right, bottom, top,
      width: right - left, height: top - bottom,
      rad, cos, sin, flipX, scale,
      drawW, drawH, drawRx, drawRy
    };
  }

  function applyPixelWarp(srcData, dstData, width, height, fisheye = 0, whirl = 0) {
    const w = Math.floor(Number(width) || 0);
    const h = Math.floor(Number(height) || 0);
    if (w <= 0 || h <= 0 || !srcData || !dstData) return dstData;
    const fishVal = Number.isFinite(Number(fisheye)) ? Number(fisheye) : 0;
    const whirlVal = Number.isFinite(Number(whirl)) ? Number(whirl) : 0;
    const hasWhirl = Math.abs(whirlVal) > 1e-6;
    const hasFish = Math.abs(fishVal) > 1e-6;
    if (!hasWhirl && !hasFish) {
      dstData.set(srcData);
      return dstData;
    }
    const whirlRad = (-whirlVal * Math.PI) / 180;
    const fishPow = Math.max(0, (fishVal + 100) / 100);

    for (let y = 0; y < h; y++) {
      const v0 = (y + 0.5) / h;
      for (let x = 0; x < w; x++) {
        let u = (x + 0.5) / w;
        let v = v0;

        if (hasWhirl) {
          const ox = u - 0.5;
          const oy = v - 0.5;
          const dist = Math.hypot(ox, oy);
          if (dist < 0.5) {
            const factor = 1 - dist / 0.5;
            const angle = whirlRad * factor * factor;
            const s = Math.sin(angle);
            const c = Math.cos(angle);
            u = c * ox - s * oy + 0.5;
            v = s * ox + c * oy + 0.5;
          }
        }

        if (hasFish) {
          const vx = (u - 0.5) * 2;
          const vy = (v - 0.5) * 2;
          const len = Math.hypot(vx, vy);
          if (len > 1e-9) {
            const r = Math.pow(Math.min(len, 1), fishPow) * Math.max(1, len);
            const sc = r / len;
            u = 0.5 + vx * sc * 0.5;
            v = 0.5 + vy * sc * 0.5;
          }
        }

        const di = (y * w + x) * 4;
        const sx = Math.floor(u * w);
        const sy = Math.floor(v * h);
        if (sx >= 0 && sx < w && sy >= 0 && sy < h) {
          const si = (sy * w + sx) * 4;
          dstData[di] = srcData[si];
          dstData[di + 1] = srcData[si + 1];
          dstData[di + 2] = srcData[si + 2];
          dstData[di + 3] = srcData[si + 3];
        } else {
          dstData[di] = 0;
          dstData[di + 1] = 0;
          dstData[di + 2] = 0;
          dstData[di + 3] = 0;
        }
      }
    }
    return dstData;
  }

  function computeRmsLoudness(samples) {
    if (!samples || !samples.length) return 0;
    const isByte = samples instanceof Uint8Array;
    let sumSq = 0;
    for (let i = 0; i < samples.length; i++) {
      const s = isByte ? (samples[i] - 128) / 128 : samples[i];
      if (Number.isFinite(s)) sumSq += s * s;
    }
    const rms = Math.sqrt(sumSq / samples.length);
    if (!(rms > 0)) return 0;
    const scaled = Math.sqrt(rms * 1.63) * 100;
    return Math.min(100, Math.max(0, Math.round(scaled)));
  }

  function computeVideoMotion(prevRgba, currRgba, width, height, region = null) {
    const w = Math.floor(Number(width) || 0);
    const h = Math.floor(Number(height) || 0);
    if (w < 3 || h < 3 || !prevRgba || !currRgba || prevRgba.length < w * h * 4 || currRgba.length < w * h * 4) {
      return { motion: 0, direction: 0 };
    }
    if (region) {
      if (
        (Number.isFinite(region.x1) && Math.ceil(region.x1) < 1) ||
        (Number.isFinite(region.x0) && Math.floor(region.x0) > w - 2) ||
        (Number.isFinite(region.y1) && Math.ceil(region.y1) < 1) ||
        (Number.isFinite(region.y0) && Math.floor(region.y0) > h - 2)
      ) {
        return { motion: 0, direction: 0 };
      }
    }
    const x0 = region && Number.isFinite(region.x0) ? Math.max(1, Math.min(w - 2, Math.floor(region.x0))) : 1;
    const x1 = region && Number.isFinite(region.x1) ? Math.max(1, Math.min(w - 2, Math.ceil(region.x1))) : w - 2;
    const y0 = region && Number.isFinite(region.y0) ? Math.max(1, Math.min(h - 2, Math.floor(region.y0))) : 1;
    const y1 = region && Number.isFinite(region.y1) ? Math.max(1, Math.min(h - 2, Math.ceil(region.y1))) : h - 2;
    if (x0 > x1 || y0 > y1) return { motion: 0, direction: 0 };

    const lumAt = (buf, x, y) => {
      const idx = (y * w + x) * 4;
      return (buf[idx] * 77 + buf[idx + 1] * 150 + buf[idx + 2] * 29) >> 8;
    };

    let axx = 0;
    let ayy = 0;
    let axy = 0;
    let bx = 0;
    let by = 0;
    let absDiffSum = 0;
    let changedCount = 0;
    const totalPixels = (x1 - x0 + 1) * (y1 - y0 + 1);

    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const dt = lumAt(currRgba, x, y) - lumAt(prevRgba, x, y);
        const adt = Math.abs(dt);
        if (adt < 10) continue;
        absDiffSum += adt;
        changedCount++;
        const dx = (lumAt(currRgba, x + 1, y) - lumAt(currRgba, x - 1, y)) * 0.5;
        const dy = (lumAt(currRgba, x, y + 1) - lumAt(currRgba, x, y - 1)) * 0.5;
        axx += dx * dx;
        ayy += dy * dy;
        axy += dx * dy;
        bx += dx * dt;
        by += dy * dt;
      }
    }

    if (changedCount === 0 || totalPixels <= 0) return { motion: 0, direction: 0 };
    const avgDiff = absDiffSum / totalPixels;
    const motion = Math.min(100, Math.max(0, Math.round(avgDiff * 2.5)));
    if (motion === 0) return { motion: 0, direction: 0 };

    let vx = 0;
    let vy = 0;
    const det = axx * ayy - axy * axy;
    if (Math.abs(det) > 1e-3) {
      vx = (-ayy * bx + axy * by) / det;
      vy = (axy * bx - axx * by) / det;
    } else if (axx + ayy > 1e-3) {
      vx = -bx / (axx + ayy);
      vy = -by / (axx + ayy);
    }
    const mag = Math.hypot(vx, vy);
    if (!(mag > 1e-4)) return { motion, direction: 0 };
    let dir = Math.round((Math.atan2(vx, -vy) * 180) / Math.PI);
    if (dir <= -180) dir += 360;
    if (dir > 180) dir -= 360;
    return { motion, direction: dir };
  }

  function normalizeMakeyRuntimeKey(key) {
    const raw = String(key === undefined || key === null ? '' : key).trim();
    if (!raw) return key === ' ' ? 'SPACE' : null;
    const low = raw.toLowerCase();
    if (low === 'space' || low === ' ') return 'SPACE';
    if (low === 'up arrow' || low === 'arrowup' || low === 'up') return 'UP';
    if (low === 'down arrow' || low === 'arrowdown' || low === 'down') return 'DOWN';
    if (low === 'right arrow' || low === 'arrowright' || low === 'right') return 'RIGHT';
    if (low === 'left arrow' || low === 'arrowleft' || low === 'left') return 'LEFT';
    if (['w', 'a', 's', 'd', 'f', 'g'].includes(low)) return low;
    return null;
  }

  function matchMakeySequence(history, sequenceStr) {
    if (!Array.isArray(history) || !sequenceStr) return false;
    const tokens = String(sequenceStr).trim().split(/\s+/).filter(Boolean);
    if (!tokens.length || history.length < tokens.length) return false;
    const start = history.length - tokens.length;
    for (let i = 0; i < tokens.length; i++) {
      const expected = normalizeMakeyRuntimeKey(tokens[i]) || tokens[i].toUpperCase();
      const actual = normalizeMakeyRuntimeKey(history[start + i]) || String(history[start + i]).toUpperCase();
      if (actual !== expected) return false;
    }
    return true;
  }

  function layoutMonitors(monitors) {
    const placed = [];
    const rectsOverlap = (a, b) => !(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y);
    const estSize = (m) => {
      if (m.mode === 'list') {
        return { w: Math.max(100, Number(m.width) || 120), h: Math.max(80, Number(m.height) || 132) };
      }
      if (m.mode === 'slider') return { w: 124, h: 44 };
      if (m.mode === 'large') return { w: 72, h: 30 };
      return { w: 124, h: 26 };
    };
    const out = [];
    const pending = [];
    for (const m of monitors || []) {
      if (!m || m.visible === false) continue;
      const { w, h } = estSize(m);
      const hasExplicit = Number.isFinite(m.x) && Number.isFinite(m.y) && !(m.x === 0 && m.y === 0);
      if (hasExplicit) {
        const rect = { x: Math.max(0, Math.min(480 - w, m.x)), y: Math.max(0, Math.min(360 - h, m.y)), w, h };
        if (!placed.some((p) => rectsOverlap(p, rect))) {
          placed.push(rect);
          out.push({ ...m, resolvedX: rect.x, resolvedY: rect.y, resolvedW: w, resolvedH: h });
          continue;
        }
      }
      pending.push({ m, w, h });
    }
    for (const { m, w, h } of pending) {
      let curX = 8;
      let curY = 8;
      let safety = 0;
      while (safety++ < 60) {
        const cand = { x: curX, y: curY, w, h };
        const blocker = placed.find((p) => rectsOverlap(p, cand));
        if (!blocker) break;
        curY = blocker.y + blocker.h + 6;
        if (curY + h > 352) {
          curY = 8;
          curX += Math.max(w, 124) + 8;
          if (curX + w > 476) { curX = 8; break; }
        }
      }
      const rect = { x: curX, y: curY, w, h };
      placed.push(rect);
      out.push({ ...m, resolvedX: rect.x, resolvedY: rect.y, resolvedW: w, resolvedH: h });
    }
    return out;
  }

  class StagePreview {
    constructor(canvas, callbacks = {}) {
      if (typeof callbacks === 'function') {
        this.onBackdropChange = callbacks;
        this.onTelemetry = null;
        this.onAsk = null;
      } else {
        this.onBackdropChange = callbacks.onBackdropChange || null;
        this.onTelemetry = callbacks.onTelemetry || null;
        this.onAsk = callbacks.onAsk || null;
      }

      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');

      this.penCanvas = document.createElement('canvas');
      this.penCanvas.width = 480;
      this.penCanvas.height = 360;
      this.penCtx = this.penCanvas.getContext('2d');

      this.runId = 0;
      this.isRunning = false;
      this.pressedKeys = new Set();
      this.mouseX = 0;
      this.mouseY = 0;
      this.mouseDown = false;
      this.muted = false;
      this.musicTempo = 60;
      this.ttsVoice = 'ALTO';
      this.ttsLang = 'en';
      this.startTime = Date.now();
      this.answerValue = '';
      this.pendingAskResolver = null;

      this._activeAudioNodes = new Set();
      this._audioBufferCache = new Map();
      this._soundEpoch = 0;
      this._activeBroadcasts = new WeakMap();
      this._activeKeyHandlers = new WeakMap();
      this._activeClickHandlers = new WeakMap();
      this._gtInterval = null;
      this._draggingActor = null;
      this._dragOffsetX = 0;
      this._dragOffsetY = 0;
      this.hiddenMonitors = new Set();
      this.visibleMonitors = new Set();

      this.imageCache = new Map();
      this._alphaMaskCache = new Map();
      this._micState = 'idle';
      this._micStream = null;
      this._micSource = null;
      this._micAnalyser = null;
      this._micBuffer = null;
      this._micByteBuffer = null;
      this._micEpoch = 0;
      this._videoState = 'off';
      this._videoExplicitlyOff = false;
      this._videoTransparency = 50;
      this._videoStreamState = 'idle';
      this._videoStream = null;
      this._videoEl = null;
      this._videoCanvas = null;
      this._videoCtx = null;
      this._videoPrevFrame = null;
      this._videoCurrFrame = null;
      this._videoLastSampleMs = 0;
      this._videoEpoch = 0;
      this._videoStageMotion = -1;
      this._videoStageDirection = 0;
      this._makeyKeyHistory = [];
      this._makeyLastKeyMs = 0;
      this._activeMakeyHandlers = new WeakMap();
      this.hardwareState = createDefaultHardwareState();
      this._bleConnections = new Map();
      this._bleEpoch = 0;
      this.backdrops = ['space_bg', 'level_2', 'grid_bg'];
      this.backdropColors = {
        space_bg: '#0c1016',
        level_2: '#131b2e',
        grid_bg: '#f8fafc'
      };

      this._bindCanvasMouse();
      this.reset();
    }

    _bindCanvasMouse() {
      if (!this.canvas || !this.canvas.addEventListener) return;
      const toScratchCoords = (e) => {
        const rect = this.canvas.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        const scaleX = 480 / rect.width;
        const scaleY = 360 / rect.height;
        const cx = (e.clientX - rect.left) * scaleX;
        const cy = (e.clientY - rect.top) * scaleY;
        this.mouseX = Math.max(-240, Math.min(240, Math.round(cx - 240)));
        this.mouseY = Math.max(-180, Math.min(180, Math.round(180 - cy)));
      };

      this.canvas.addEventListener('mousemove', (e) => {
        toScratchCoords(e);
        if (this.isRunning && this.mouseDown && this._draggingActor && !this._draggingActor._deleted) {
          this._draggingActor.x = Math.max(-240, Math.min(240, this.mouseX + this._dragOffsetX));
          this._draggingActor.y = Math.max(-180, Math.min(180, this.mouseY + this._dragOffsetY));
          this.render();
        }
        this._emitTelemetry();
      });
      this.canvas.addEventListener('mousedown', (e) => {
        toScratchCoords(e);
        this.mouseDown = true;
        this._handleCanvasClick();
        this._emitTelemetry();
      });
      if (typeof window !== 'undefined' && window.addEventListener) {
        window.addEventListener('mouseup', () => {
          this.mouseDown = false;
          this._draggingActor = null;
        });
      }
    }

    _getActorCostumeMetrics(actor) {
      const costumeObj = actor && actor.costumes && actor.costumes[actor.currentCostume];
      const cachedImg = costumeObj && costumeObj.md5ext ? this.imageCache.get(costumeObj.md5ext) : null;
      if (cachedImg && cachedImg.complete) {
        const nw = cachedImg.naturalWidth || cachedImg.width || 0;
        const nh = cachedImg.naturalHeight || cachedImg.height || 0;
        if (nw === 0 || nh === 0) {
          return { res: 1, drawW: 0, drawH: 0, drawRx: 0, drawRy: 0, costumeObj, cachedImg };
        }
        const m = getCostumeMetrics(costumeObj, cachedImg);
        return { ...m, costumeObj, cachedImg };
      }
      return { res: 1, drawW: 48, drawH: 48, drawRx: 24, drawRy: 24, costumeObj, cachedImg: null };
    }

    _getActorWorldBounds(actor) {
      const metrics = this._getActorCostumeMetrics(actor);
      const bounds = computeActorBounds(
        actor ? actor.x : 0,
        actor ? actor.y : 0,
        actor ? actor.direction : 90,
        actor ? actor.size : 100,
        actor ? actor.rotationStyle : 'all around',
        metrics
      );
      bounds._costumeObj = metrics.costumeObj;
      bounds._cachedImg = metrics.cachedImg;
      return bounds;
    }

    _getCostumeAlphaMask(costumeObj, img) {
      if (!costumeObj || !costumeObj.md5ext || !img || !img.complete) return null;
      const key = costumeObj.md5ext;
      if (this._alphaMaskCache.has(key)) return this._alphaMaskCache.get(key);
      if (img._alphaMask && img._alphaMask.alpha && img._alphaMask.width > 0 && img._alphaMask.height > 0) {
        const { drawW, drawH } = getCostumeMetrics(costumeObj, img);
        const normalized = {
          width: img._alphaMask.width,
          height: img._alphaMask.height,
          scaleX: img._alphaMask.scaleX || (drawW > 0 ? img._alphaMask.width / drawW : 1),
          scaleY: img._alphaMask.scaleY || (drawH > 0 ? img._alphaMask.height / drawH : 1),
          alpha: img._alphaMask.alpha
        };
        this._alphaMaskCache.set(key, normalized);
        return normalized;
      }
      const nw = img.naturalWidth || img.width || 0;
      const nh = img.naturalHeight || img.height || 0;
      if (nw <= 0 || nh <= 0) return null;
      if (typeof document === 'undefined' || typeof document.createElement !== 'function') return null;
      try {
        const MAX_DIM = 512;
        const ratio = Math.min(1, MAX_DIM / Math.max(nw, nh));
        const mw = Math.max(1, Math.round(nw * ratio));
        const mh = Math.max(1, Math.round(nh * ratio));
        const c = document.createElement('canvas');
        if (!c || typeof c.getContext !== 'function') return null;
        c.width = mw;
        c.height = mh;
        const mCtx = c.getContext('2d');
        if (!mCtx || typeof mCtx.drawImage !== 'function' || typeof mCtx.getImageData !== 'function') return null;
        mCtx.clearRect(0, 0, mw, mh);
        mCtx.drawImage(img, 0, 0, mw, mh);
        const imgData = mCtx.getImageData(0, 0, mw, mh);
        if (!imgData || !imgData.data || imgData.data.length !== mw * mh * 4) return null;
        const alpha = new Uint8Array(mw * mh);
        const src = imgData.data;
        for (let i = 0, p = 3; i < alpha.length; i++, p += 4) {
          alpha[i] = src[p];
        }
        const { drawW, drawH } = getCostumeMetrics(costumeObj, img);
        const mask = {
          width: mw,
          height: mh,
          scaleX: drawW > 0 ? mw / drawW : 1,
          scaleY: drawH > 0 ? mh / drawH : 1,
          alpha
        };
        this._alphaMaskCache.set(key, mask);
        return mask;
      } catch (_) {
        return null;
      }
    }

    _sampleActorAlphaAtWorld(actor, wx, wy, bounds = null) {
      const b = bounds || this._getActorWorldBounds(actor);
      if (b.drawW <= 0 || b.drawH <= 0) return false;
      const dx = wx - actor.x;
      const dy = -(wy - actor.y);
      const ux = dx * b.cos + dy * b.sin;
      const uy = -dx * b.sin + dy * b.cos;
      const lx = ux / (b.scale * b.flipX);
      const ly = uy / b.scale;
      const px = lx + b.drawRx;
      const py = ly + b.drawRy;
      if (px < 0 || px >= b.drawW || py < 0 || py >= b.drawH) return false;
      const mask = this._getCostumeAlphaMask(b._costumeObj, b._cachedImg);
      if (!mask) return true;
      const mx = Math.floor(px * mask.scaleX);
      const my = Math.floor(py * mask.scaleY);
      if (mx < 0 || mx >= mask.width || my < 0 || my >= mask.height) return false;
      return mask.alpha[my * mask.width + mx] > 0;
    }

    _isPointTouchingActor(actor, wx, wy) {
      if (!actor || actor.isStage || !actor.visible) return false;
      const b = this._getActorWorldBounds(actor);
      if (b.width <= 0 || b.height <= 0) return false;
      if (wx < b.left || wx > b.right || wy < b.bottom || wy > b.top) return false;
      return this._sampleActorAlphaAtWorld(actor, wx, wy, b);
    }

    _areActorsTouching(actorA, actorB) {
      if (!actorA || !actorB || actorA === actorB || !actorA.visible || !actorB.visible) return false;
      const bA = this._getActorWorldBounds(actorA);
      const bB = this._getActorWorldBounds(actorB);
      if (bA.width <= 0 || bA.height <= 0 || bB.width <= 0 || bB.height <= 0) return false;
      const x0 = Math.max(bA.left, bB.left);
      const x1 = Math.min(bA.right, bB.right);
      const y0 = Math.max(bA.bottom, bB.bottom);
      const y1 = Math.min(bA.top, bB.top);
      if (x0 > x1 || y0 > y1) return false;
      const ix0 = Math.floor(x0);
      const ix1 = Math.ceil(x1);
      const iy0 = Math.floor(y0);
      const iy1 = Math.ceil(y1);
      const area = Math.max(1, (ix1 - ix0 + 1) * (iy1 - iy0 + 1));
      const step = Math.max(1, Math.floor(Math.sqrt(area / 40000)));
      for (let wy = iy0; wy <= iy1; wy += step) {
        for (let wx = ix0; wx <= ix1; wx += step) {
          if (this._sampleActorAlphaAtWorld(actorA, wx, wy, bA) && this._sampleActorAlphaAtWorld(actorB, wx, wy, bB)) {
            return true;
          }
        }
      }
      return false;
    }

    _initMic() {
      if (this._micState !== 'idle') return;
      const nav = typeof navigator !== 'undefined' ? navigator : null;
      if (!nav || !nav.mediaDevices || typeof nav.mediaDevices.getUserMedia !== 'function') {
        this._micState = 'unavailable';
        return;
      }
      this._micState = 'requesting';
      const epoch = ++this._micEpoch;
      try {
        const p = nav.mediaDevices.getUserMedia({ audio: true });
        if (!p || typeof p.then !== 'function') {
          this._micState = 'unavailable';
          return;
        }
        p.then((stream) => {
          if (epoch !== this._micEpoch || this._micState !== 'requesting') {
            try {
              if (stream && typeof stream.getTracks === 'function') {
                stream.getTracks().forEach((t) => { try { t.stop(); } catch (_) {} });
              }
            } catch (_) {}
            return;
          }
          const ctx = this._getAudioContext();
          if (!ctx || typeof ctx.createAnalyser !== 'function' || typeof ctx.createMediaStreamSource !== 'function') {
            try {
              if (stream && typeof stream.getTracks === 'function') {
                stream.getTracks().forEach((t) => { try { t.stop(); } catch (_) {} });
              }
            } catch (_) {}
            this._micState = 'unavailable';
            return;
          }
          try {
            const analyser = ctx.createAnalyser();
            analyser.fftSize = 1024;
            const source = ctx.createMediaStreamSource(stream);
            source.connect(analyser);
            this._micStream = stream;
            this._micSource = source;
            this._micAnalyser = analyser;
            this._micBuffer = new Float32Array(analyser.fftSize || 1024);
            this._micState = 'active';
          } catch (_) {
            try {
              if (stream && typeof stream.getTracks === 'function') {
                stream.getTracks().forEach((t) => { try { t.stop(); } catch (_) {} });
              }
            } catch (_) {}
            this._micState = 'unavailable';
          }
        }).catch(() => {
          if (epoch === this._micEpoch) this._micState = 'denied';
        });
      } catch (_) {
        this._micState = 'unavailable';
      }
    }

    _getMicLoudness() {
      if (this._micState === 'idle') this._initMic();
      if (this._micState !== 'active' || !this._micAnalyser) return -1;
      try {
        if (typeof this._micAnalyser.getFloatTimeDomainData === 'function') {
          const size = this._micAnalyser.fftSize || 1024;
          if (!this._micBuffer || !(this._micBuffer instanceof Float32Array) || this._micBuffer.length !== size) {
            this._micBuffer = new Float32Array(size);
          }
          this._micAnalyser.getFloatTimeDomainData(this._micBuffer);
          return computeRmsLoudness(this._micBuffer);
        }
        if (typeof this._micAnalyser.getByteTimeDomainData === 'function') {
          const size = this._micAnalyser.fftSize || 1024;
          if (!this._micByteBuffer || this._micByteBuffer.length !== size) {
            this._micByteBuffer = new Uint8Array(size);
          }
          this._micAnalyser.getByteTimeDomainData(this._micByteBuffer);
          return computeRmsLoudness(this._micByteBuffer);
        }
      } catch (_) {}
      return -1;
    }

    _stopMic() {
      this._micEpoch = (this._micEpoch || 0) + 1;
      try {
        if (this._micSource && typeof this._micSource.disconnect === 'function') this._micSource.disconnect();
      } catch (_) {}
      try {
        if (this._micAnalyser && typeof this._micAnalyser.disconnect === 'function') this._micAnalyser.disconnect();
      } catch (_) {}
      try {
        if (this._micStream && typeof this._micStream.getTracks === 'function') {
          this._micStream.getTracks().forEach((t) => { try { t.stop(); } catch (_) {} });
        }
      } catch (_) {}
      this._micStream = null;
      this._micSource = null;
      this._micAnalyser = null;
      this._micBuffer = null;
      this._micByteBuffer = null;
      this._micState = 'idle';
    }

    _initVideo() {
      if (this._videoStreamState !== 'idle') return;
      const nav = typeof navigator !== 'undefined' ? navigator : null;
      if (!nav || !nav.mediaDevices || typeof nav.mediaDevices.getUserMedia !== 'function') {
        this._videoStreamState = 'unavailable';
        return;
      }
      this._videoStreamState = 'requesting';
      const epoch = ++this._videoEpoch;
      try {
        const p = nav.mediaDevices.getUserMedia({ video: true });
        if (!p || typeof p.then !== 'function') {
          this._videoStreamState = 'unavailable';
          return;
        }
        p.then((stream) => {
          if (epoch !== this._videoEpoch || this._videoStreamState !== 'requesting' || this._videoState === 'off') {
            try {
              if (stream && typeof stream.getTracks === 'function') {
                stream.getTracks().forEach((t) => { try { t.stop(); } catch (_) {} });
              }
            } catch (_) {}
            return;
          }
          let videoEl = null;
          if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
            try {
              videoEl = document.createElement('video');
              videoEl.muted = true;
              videoEl.playsInline = true;
              videoEl.autoplay = true;
              videoEl.srcObject = stream;
              if (typeof videoEl.play === 'function') {
                const pr = videoEl.play();
                if (pr && typeof pr.catch === 'function') pr.catch(() => {});
              }
            } catch (_) {}
          }
          this._videoStream = stream;
          this._videoEl = videoEl;
          this._videoStreamState = 'active';
        }).catch(() => {
          if (epoch === this._videoEpoch) this._videoStreamState = 'denied';
        });
      } catch (_) {
        this._videoStreamState = 'unavailable';
      }
    }

    _stopVideo() {
      this._videoEpoch = (this._videoEpoch || 0) + 1;
      try {
        if (this._videoEl) {
          if (typeof this._videoEl.pause === 'function') this._videoEl.pause();
          this._videoEl.srcObject = null;
        }
      } catch (_) {}
      try {
        if (this._videoStream && typeof this._videoStream.getTracks === 'function') {
          this._videoStream.getTracks().forEach((t) => { try { t.stop(); } catch (_) {} });
        }
      } catch (_) {}
      this._videoStream = null;
      this._videoEl = null;
      this._videoPrevFrame = null;
      this._videoCurrFrame = null;
      this._videoLastSampleMs = 0;
      this._videoStageMotion = -1;
      this._videoStageDirection = 0;
      this._videoStreamState = 'idle';
    }

    _setVideoState(state) {
      const norm = String(state || 'on').toLowerCase();
      if (norm === 'off') {
        this._videoState = 'off';
        this._videoExplicitlyOff = true;
        this._stopVideo();
        return;
      }
      this._videoExplicitlyOff = false;
      this._videoState = norm === 'on-flipped' ? 'on-flipped' : 'on';
      if (this._videoStreamState === 'idle') this._initVideo();
    }

    _setVideoTransparency(val) {
      this._videoTransparency = Math.max(0, Math.min(100, toScratchNumber(val)));
    }

    _sampleVideoFrame(force = false) {
      if (this._videoState === 'off') return;
      const now = Date.now();
      if (!force && now - this._videoLastSampleMs < 66) return;
      const el = this._videoEl;
      if (!el || this._videoStreamState !== 'active') return;
      if (typeof el.readyState === 'number' && el.readyState < 2 && !el._mockFrame) return;
      const W = 48;
      const H = 36;
      let frameData = null;
      if (el._mockFrame && el._mockFrame.length >= W * H * 4) {
        frameData = new Uint8ClampedArray(el._mockFrame);
      } else if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
        try {
          if (!this._videoCanvas) {
            this._videoCanvas = document.createElement('canvas');
            this._videoCanvas.width = W;
            this._videoCanvas.height = H;
            this._videoCtx = this._videoCanvas.getContext('2d', { willReadFrequently: true });
          }
          const vCtx = this._videoCtx;
          if (vCtx && typeof vCtx.drawImage === 'function' && typeof vCtx.getImageData === 'function') {
            vCtx.save();
            vCtx.clearRect(0, 0, W, H);
            if (this._videoState === 'on-flipped') {
              vCtx.translate(W, 0);
              vCtx.scale(-1, 1);
            }
            vCtx.drawImage(el, 0, 0, W, H);
            vCtx.restore();
            const imgData = vCtx.getImageData(0, 0, W, H);
            if (imgData && imgData.data && imgData.data.length === W * H * 4) {
              frameData = new Uint8ClampedArray(imgData.data);
            }
          }
        } catch (_) {}
      }
      if (!frameData) return;
      this._videoLastSampleMs = now;
      this._videoPrevFrame = this._videoCurrFrame;
      this._videoCurrFrame = frameData;
      if (this._videoPrevFrame && this._videoCurrFrame) {
        const res = computeVideoMotion(this._videoPrevFrame, this._videoCurrFrame, W, H, null);
        this._videoStageMotion = res.motion;
        this._videoStageDirection = res.direction;
      }
    }

    _getVideoMotionForActor(attribute, subject, actor) {
      const attr = String(attribute || 'motion').toLowerCase();
      const subj = String(subject || 'this sprite');
      if (this._videoState === 'off' && !this._videoExplicitlyOff && this._videoStreamState === 'idle') {
        this._setVideoState('on');
      }
      this._sampleVideoFrame();
      if (!this._videoPrevFrame || !this._videoCurrFrame) {
        return attr === 'direction' ? 0 : -1;
      }
      if (subj === 'Stage' || subj.toLowerCase() === 'stage' || !actor || actor.isStage) {
        return attr === 'direction' ? this._videoStageDirection : this._videoStageMotion;
      }
      const b = this._getActorWorldBounds(actor);
      const region = {
        x0: Math.floor(((b.left + 240) / 480) * 48),
        x1: Math.ceil(((b.right + 240) / 480) * 48),
        y0: Math.floor(((180 - b.top) / 360) * 36),
        y1: Math.ceil(((180 - b.bottom) / 360) * 36)
      };
      const res = computeVideoMotion(this._videoPrevFrame, this._videoCurrFrame, 48, 36, region);
      return attr === 'direction' ? res.direction : res.motion;
    }

    _getActorHalfSize(actor) {
      const scale = Math.max(0.05, (actor && actor.size !== undefined ? actor.size : 100) / 100);
      let halfW = 24 * scale;
      let halfH = 24 * scale;
      const costumeObj = actor && actor.costumes && actor.costumes[actor.currentCostume];
      const cachedImg = costumeObj && costumeObj.md5ext ? this.imageCache.get(costumeObj.md5ext) : null;
      if (cachedImg && cachedImg.complete) {
        if ((cachedImg.naturalWidth || 0) === 0 || (cachedImg.naturalHeight || 0) === 0) {
          return { halfW: 0, halfH: 0 };
        }
        const { drawW, drawH } = getCostumeMetrics(costumeObj, cachedImg);
        halfW = (drawW / 2) * scale;
        halfH = (drawH / 2) * scale;
      }
      return {
        halfW: Math.min(halfW, 1000),
        halfH: Math.min(halfH, 1000)
      };
    }

    _getSortedSprites() {
      return this.actors
        .filter((a) => !a.isStage)
        .sort((a, b) => (Number(a.layerOrder) || 1) - (Number(b.layerOrder) || 1));
    }

    _normalizeLayerOrders() {
      const sprites = this._getSortedSprites();
      sprites.forEach((a, idx) => {
        a.layerOrder = idx + 1;
      });
      const stage = this.actors.find((a) => a.isStage);
      if (stage) stage.layerOrder = 0;
    }

    _handleCanvasClick() {
      if (!this.isRunning) return;
      const myRunId = this.runId;
      let clickedSprite = false;

      const sortedSprites = this._getSortedSprites();
      for (let i = sortedSprites.length - 1; i >= 0; i--) {
        const actor = sortedSprites[i];
        if (!actor.visible) continue;
        if (this._isPointTouchingActor(actor, this.mouseX, this.mouseY)) {
          clickedSprite = true;
          if (actor.draggable) {
            this._draggingActor = actor;
            this._dragOffsetX = actor.x - this.mouseX;
            this._dragOffsetY = actor.y - this.mouseY;
          }
          this._triggerHandlersOnActor(actor, 'when_this_sprite_clicked', null, myRunId);
          break;
        }
      }

      if (!clickedSprite) {
        const stageActor = this.actors.find((a) => a.isStage);
        if (stageActor) {
          this._triggerHandlersOnActor(stageActor, 'when_stage_clicked', null, myRunId);
          this._triggerHandlersOnActor(stageActor, 'when_this_sprite_clicked', null, myRunId);
        }
      }
    }

    _getAudioContext() {
      if (typeof window === 'undefined') return null;
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      if (!this._audioCtx) this._audioCtx = new AudioCtx();
      if (this._audioCtx.state === 'suspended' && typeof this._audioCtx.resume === 'function') {
        try {
          const r = this._audioCtx.resume();
          if (r && typeof r.catch === 'function') r.catch(() => {});
        } catch (_) {}
      }
      return this._audioCtx;
    }

    _stopAllSounds() {
      this._soundEpoch = (this._soundEpoch || 0) + 1;
      if (!this._activeAudioNodes) return;
      for (const node of Array.from(this._activeAudioNodes)) {
        try {
          if (typeof node.stop === 'function') node.stop();
        } catch (_) {}
        try {
          if (typeof node.disconnect === 'function') node.disconnect();
        } catch (_) {}
        if (typeof node._resolveEnded === 'function') {
          node._resolveEnded();
        }
      }
      this._activeAudioNodes.clear();
    }

    _cancelSpeech() {
      try {
        if (typeof window !== 'undefined' && window.speechSynthesis && typeof window.speechSynthesis.cancel === 'function') {
          window.speechSynthesis.cancel();
        }
      } catch (_) {}
    }

    // --- Music extension: a tiny oscillator / noise synth (beats are timed by the project tempo) ---
    _beatsToMs(beats) {
      const b = Math.max(0, Number(beats) || 0);
      return (b * 60000) / (this.musicTempo || 60);
    }

    _setTempo(bpm) {
      const v = Number(bpm);
      this.musicTempo = Math.max(20, Math.min(500, Number.isFinite(v) ? v : 60));
    }

    _playNoteSynth(midi, secs, actor) {
      if (this.muted) return;
      try {
        const ctx = this._getAudioContext();
        if (!ctx) return;
        const waves = [
          'sine', 'triangle', 'square', 'triangle', 'sawtooth', 'sine', 'triangle', 'sawtooth', 'sawtooth', 'square',
          'sawtooth', 'sine', 'sine', 'square', 'sine', 'sine', 'sine', 'triangle', 'triangle', 'square', 'sine'
        ];
        const inst = Math.max(1, Math.min(21, Math.round(Number(actor && actor.instrument) || 1)));
        const note = Math.max(0, Math.min(130, Number(midi) || 0));
        const vol = actor && actor.volume !== undefined ? Math.max(0, Math.min(1, actor.volume / 100)) : 1;
        const now = ctx.currentTime || 0;
        const dur = Math.max(0.06, secs);
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = waves[inst - 1];
        osc.frequency.setValueAtTime(440 * Math.pow(2, (note - 69) / 12), now);
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.linearRampToValueAtTime(0.16 * vol + 0.0001, now + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
        osc.connect(gain);
        gain.connect(ctx.destination);
        this._activeAudioNodes.add(osc);
        osc.onended = () => {
          this._activeAudioNodes.delete(osc);
          try { osc.disconnect(); } catch (_) {}
          try { gain.disconnect(); } catch (_) {}
        };
        osc.start(now);
        osc.stop(now + dur + 0.02);
      } catch (_) {}
    }

    _playDrumSynth(drum, actor) {
      if (this.muted) return;
      try {
        const ctx = this._getAudioContext();
        if (!ctx) return;
        const id = Math.max(1, Math.min(18, Math.round(Number(drum) || 1)));
        // [tone start Hz, tone end Hz, noise high-pass Hz (0 = none), length in seconds]
        const kit = {
          1: [180, 120, 1200, 0.18], 2: [120, 45, 0, 0.25], 3: [900, 700, 0, 0.05], 4: [0, 0, 5000, 0.9],
          5: [0, 0, 7000, 0.4], 6: [0, 0, 8000, 0.08], 7: [0, 0, 6000, 0.2], 8: [0, 0, 1500, 0.15],
          9: [2500, 2500, 0, 0.06], 10: [1000, 800, 0, 0.08], 11: [560, 540, 0, 0.3], 12: [3000, 3000, 0, 0.6],
          13: [330, 280, 0, 0.18], 14: [200, 160, 0, 0.25], 15: [0, 0, 9000, 0.1], 16: [0, 0, 4000, 0.25],
          17: [0, 0, 3000, 0.5], 18: [400, 250, 0, 0.3]
        };
        const [f0, f1, hp, len] = kit[id];
        const vol = actor && actor.volume !== undefined ? Math.max(0, Math.min(1, actor.volume / 100)) : 1;
        const now = ctx.currentTime || 0;
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.2 * vol + 0.0001, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + len);
        gain.connect(ctx.destination);
        const nodes = [];
        if (f0 > 0) {
          const osc = ctx.createOscillator();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(f0, now);
          osc.frequency.exponentialRampToValueAtTime(Math.max(1, f1), now + len);
          osc.connect(gain);
          osc.start(now);
          osc.stop(now + len + 0.02);
          nodes.push(osc);
        }
        if (hp > 0 && typeof ctx.createBuffer === 'function' && typeof ctx.createBufferSource === 'function') {
          const frames = Math.max(1, Math.floor((ctx.sampleRate || 44100) * len));
          const buf = ctx.createBuffer(1, frames, ctx.sampleRate || 44100);
          const data = buf.getChannelData(0);
          for (let i = 0; i < frames; i++) data[i] = Math.random() * 2 - 1;
          const src = ctx.createBufferSource();
          src.buffer = buf;
          const filter = ctx.createBiquadFilter();
          filter.type = 'highpass';
          filter.frequency.setValueAtTime(hp, now);
          src.connect(filter);
          filter.connect(gain);
          src.start(now);
          nodes.push(src);
        }
        for (const n of nodes) this._activeAudioNodes.add(n);
        const last = nodes[nodes.length - 1];
        if (last) {
          last.onended = () => {
            for (const n of nodes) {
              this._activeAudioNodes.delete(n);
              try { n.disconnect(); } catch (_) {}
            }
            try { gain.disconnect(); } catch (_) {}
          };
        }
      } catch (_) {}
    }

    // --- Text to Speech extension: browser speechSynthesis when available (otherwise a silent no-op) ---
    async _speak(text, scriptCtx) {
      const str = String(text === undefined || text === null ? '' : text);
      if (this.muted || !str) return;
      if (typeof window === 'undefined') return;
      const synth = window.speechSynthesis;
      const Utter = window.SpeechSynthesisUtterance || (typeof SpeechSynthesisUtterance !== 'undefined' ? SpeechSynthesisUtterance : null);
      if (!synth || !Utter || typeof synth.speak !== 'function') return;
      const voices = {
        ALTO: [1, 1],
        TENOR: [0.7, 0.95],
        SQUEAK: [1.9, 1.15],
        GIANT: [0.2, 0.75],
        KITTEN: [1.6, 1.1]
      };
      const [pitch, rate] = voices[String(this.ttsVoice).toUpperCase()] || voices.ALTO;
      await new Promise((resolve) => {
        let done = false;
        let poll = null;
        let timer = null;
        const finish = () => {
          if (done) return;
          done = true;
          if (poll) clearInterval(poll);
          if (timer) clearTimeout(timer);
          resolve();
        };
        try {
          const u = new Utter(str);
          u.lang = String(this.ttsLang || 'en');
          u.pitch = pitch;
          u.rate = rate;
          u.onend = finish;
          u.onerror = finish;
          synth.speak(u);
        } catch (_) {
          finish();
          return;
        }
        timer = setTimeout(finish, Math.max(3000, str.length * 150));
        poll = setInterval(() => {
          if (scriptCtx && scriptCtx.isStopped()) {
            this._cancelSpeech();
            finish();
          }
        }, 100);
      });
    }

    _resolveSoundSynthProfile(soundName) {
      const ss =
        (typeof ScratchSounds !== 'undefined' && ScratchSounds) ||
        (typeof globalThis !== 'undefined' && globalThis.ScratchSounds) ||
        (typeof module !== 'undefined' && module.exports && typeof require === 'function'
          ? (() => { try { return require('./scratchSounds.js'); } catch (_) { return null; } })()
          : null);
      if (ss && typeof ss.getSoundSynthProfile === 'function') {
        return ss.getSoundSynthProfile(soundName);
      }
      const low = String(soundName || '').toLowerCase();
      if (/(laser|space|alien|robot|teleport|computer)/.test(low)) return 'space';
      if (/(car|horn|engine|motor|train|siren)/.test(low)) return 'vehicle';
      if (/(meow|bark|dog|cat|bird|duck|owl|cow|frog|roar|chirp)/.test(low)) return 'animal';
      if (/(drum|snare|cymbal|clap|bongo|beat)/.test(low)) return 'percussion';
      if (/(alarm|alert|bell|buzzer|beep|ring|chime)/.test(low)) return 'alarm';
      if (/(whistle|cheer|referee|goal|sport|bounce)/.test(low)) return 'sport';
      if (/(piano|guitar|bass|sax|trumpet|note|chord)/.test(low)) return 'note';
      return 'effect';
    }

    playSynthSound(soundName, actor = this.sprite) {
      if (this.muted) return Promise.resolve();
      try {
        const ctx = this._getAudioContext();
        if (!ctx || typeof ctx.createOscillator !== 'function' || typeof ctx.createGain !== 'function') {
          return Promise.resolve();
        }

        const profile = this._resolveSoundSynthProfile(soundName);
        const now = ctx.currentTime || 0;
        const pitch = actor && actor.soundEffects ? Number(actor.soundEffects.pitch) || 0 : 0;
        const pitchMult = Math.max(0.05, Math.pow(2, pitch / 120));
        const vol = actor && actor.volume !== undefined ? Math.max(0, Math.min(1, actor.volume / 100)) : 1;
        const pan = actor && actor.soundEffects ? Number(actor.soundEffects.pan) || 0 : 0;

        const gain = ctx.createGain();
        let panner = null;
        if (pan !== 0 && typeof ctx.createStereoPanner === 'function') {
          panner = ctx.createStereoPanner();
          if (panner.pan) panner.pan.value = Math.max(-1, Math.min(1, pan / 100));
          gain.connect(panner);
          panner.connect(ctx.destination);
        } else {
          gain.connect(ctx.destination);
        }

        const osc = ctx.createOscillator();
        let osc2 = null;
        let dur = 0.22;

        if (profile === 'animal') {
          dur = 0.26;
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(420 * pitchMult, now);
          osc.frequency.exponentialRampToValueAtTime(680 * pitchMult, now + 0.11);
          osc.frequency.exponentialRampToValueAtTime(340 * pitchMult, now + dur);
          gain.gain.setValueAtTime(0.001, now);
          gain.gain.linearRampToValueAtTime(0.18 * vol, now + 0.02);
          gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
        } else if (profile === 'vehicle') {
          dur = 0.30;
          osc.type = 'sawtooth';
          osc.frequency.setValueAtTime(340 * pitchMult, now);
          osc2 = ctx.createOscillator();
          osc2.type = 'triangle';
          osc2.frequency.setValueAtTime(428 * pitchMult, now);
          gain.gain.setValueAtTime(0.001, now);
          gain.gain.linearRampToValueAtTime(0.14 * vol, now + 0.015);
          gain.gain.setValueAtTime(0.14 * vol, now + dur - 0.04);
          gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
        } else if (profile === 'space') {
          dur = 0.28;
          osc.type = 'sawtooth';
          osc.frequency.setValueAtTime(1040 * pitchMult, now);
          osc.frequency.exponentialRampToValueAtTime(220 * pitchMult, now + dur);
          gain.gain.setValueAtTime(0.16 * vol, now);
          gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
        } else if (profile === 'percussion') {
          dur = 0.18;
          osc.type = 'sine';
          osc.frequency.setValueAtTime(190 * pitchMult, now);
          osc.frequency.exponentialRampToValueAtTime(52 * pitchMult, now + 0.12);
          gain.gain.setValueAtTime(0.24 * vol, now);
          gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
        } else if (profile === 'alarm') {
          dur = 0.28;
          osc.type = 'square';
          osc.frequency.setValueAtTime(880 * pitchMult, now);
          osc.frequency.setValueAtTime(1174.66 * pitchMult, now + 0.14);
          gain.gain.setValueAtTime(0.12 * vol, now);
          gain.gain.setValueAtTime(0.001, now + 0.12);
          gain.gain.setValueAtTime(0.12 * vol, now + 0.14);
          gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
        } else if (profile === 'note') {
          dur = 0.26;
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(523.25 * pitchMult, now);
          gain.gain.setValueAtTime(0.001, now);
          gain.gain.linearRampToValueAtTime(0.18 * vol, now + 0.012);
          gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
        } else if (profile === 'sport') {
          dur = 0.24;
          osc.type = 'sine';
          osc.frequency.setValueAtTime(2250 * pitchMult, now);
          osc.frequency.linearRampToValueAtTime(2550 * pitchMult, now + 0.11);
          osc.frequency.linearRampToValueAtTime(2300 * pitchMult, now + dur);
          gain.gain.setValueAtTime(0.13 * vol, now);
          gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
        } else {
          dur = 0.20;
          osc.type = 'sine';
          osc.frequency.setValueAtTime(480 * pitchMult, now);
          osc.frequency.exponentialRampToValueAtTime(760 * pitchMult, now + 0.09);
          osc.frequency.exponentialRampToValueAtTime(520 * pitchMult, now + dur);
          gain.gain.setValueAtTime(0.16 * vol, now);
          gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
        }

        osc.connect(gain);
        if (osc2) osc2.connect(gain);

        this._activeAudioNodes.add(osc);
        if (osc2) this._activeAudioNodes.add(osc2);
        return new Promise((resolve) => {
          let settled = false;
          const done = () => {
            if (settled) return;
            settled = true;
            this._activeAudioNodes.delete(osc);
            if (osc2) this._activeAudioNodes.delete(osc2);
            try { osc.disconnect(); } catch (_) {}
            if (osc2) { try { osc2.disconnect(); } catch (_) {} }
            try { gain.disconnect(); } catch (_) {}
            if (panner) { try { panner.disconnect(); } catch (_) {} }
            resolve();
          };
          osc._resolveEnded = done;
          osc.onended = done;
          const fallbackTimer = setTimeout(done, (dur + 0.05) * 1000);
          if (fallbackTimer && typeof fallbackTimer.unref === 'function') fallbackTimer.unref();
          osc.start(now);
          osc.stop(now + dur + 0.01);
          if (osc2) {
            osc2.start(now);
            osc2.stop(now + dur + 0.01);
          }
        });
      } catch (_) {
        return Promise.resolve();
      }
    }

    async playProjectSound(soundName, actor = this.sprite) {
      if (this.muted) return;
      const ctx = this._getAudioContext();
      if (!ctx) return;
      const myEpoch = this._soundEpoch;

      const sName = String(soundName || '');
      let soundObj = null;
      const findInList = (sounds) => {
        if (!Array.isArray(sounds) || sounds.length === 0) return null;
        const byName = sounds.find((s) => s.name === sName);
        if (byName) return byName;
        const num = Number(sName);
        if (Number.isInteger(num) && num >= 1 && num <= sounds.length) return sounds[num - 1];
        return null;
      };

      if (actor && Array.isArray(actor.sounds)) {
        soundObj = findInList(actor.sounds);
      }
      if (!soundObj && this.projectJson && Array.isArray(this.projectJson.targets)) {
        const target = actor ? this.projectJson.targets.find((t) => t.name === actor.name) : null;
        if (target) soundObj = findInList(target.sounds);
        if (!soundObj) {
          for (const t of this.projectJson.targets) {
            soundObj = findInList(t.sounds);
            if (soundObj) break;
          }
        }
      }

      const md5ext = soundObj
        ? soundObj.md5ext || (soundObj.assetId && soundObj.dataFormat ? `${soundObj.assetId}.${soundObj.dataFormat}` : null)
        : null;
      const rawBytes = md5ext && this.assetsMap ? this.assetsMap.get(md5ext) : null;

      if (!rawBytes || typeof ctx.createBufferSource !== 'function' || typeof ctx.decodeAudioData !== 'function') {
        await this.playSynthSound(soundName, actor);
        return;
      }

      try {
        let audioBuffer = this._audioBufferCache.get(md5ext);
        if (!audioBuffer) {
          const arrayBuf =
            rawBytes instanceof ArrayBuffer
              ? rawBytes.slice(0)
              : rawBytes.buffer.slice(rawBytes.byteOffset, rawBytes.byteOffset + rawBytes.byteLength);
          audioBuffer = await ctx.decodeAudioData(arrayBuf);
          if (audioBuffer) {
            this._audioBufferCache.set(md5ext, audioBuffer);
          }
        }
        if (myEpoch !== this._soundEpoch || this.muted) return;
        if (!audioBuffer) {
          await this.playSynthSound(soundName, actor);
          return;
        }

        const source = ctx.createBufferSource();
        source.buffer = audioBuffer;
        const pitch = actor && actor.soundEffects ? Number(actor.soundEffects.pitch) || 0 : 0;
        if (source.playbackRate) {
          source.playbackRate.value = Math.max(0.05, Math.pow(2, pitch / 120));
        }

        const gain = ctx.createGain();
        const vol = actor && actor.volume !== undefined ? Math.max(0, Math.min(1, actor.volume / 100)) : 1;
        if (gain.gain) gain.gain.value = vol;

        const pan = actor && actor.soundEffects ? Number(actor.soundEffects.pan) || 0 : 0;
        let panner = null;
        if (pan !== 0 && typeof ctx.createStereoPanner === 'function') {
          panner = ctx.createStereoPanner();
          if (panner.pan) panner.pan.value = Math.max(-1, Math.min(1, pan / 100));
          source.connect(gain);
          gain.connect(panner);
          panner.connect(ctx.destination);
        } else {
          source.connect(gain);
          gain.connect(ctx.destination);
        }

        this._activeAudioNodes.add(source);
        await new Promise((resolve) => {
          let settled = false;
          const rate = source.playbackRate ? source.playbackRate.value : 1;
          const fallbackMs = Math.max(40, ((audioBuffer.duration || 0.2) / Math.max(0.05, rate)) * 1000 + 250);
          let fallbackTimer = null;
          const done = () => {
            if (settled) return;
            settled = true;
            if (fallbackTimer) clearTimeout(fallbackTimer);
            this._activeAudioNodes.delete(source);
            try { source.disconnect(); } catch (_) {}
            try { gain.disconnect(); } catch (_) {}
            if (panner) {
              try { panner.disconnect(); } catch (_) {}
            }
            resolve();
          };
          source._resolveEnded = done;
          source.onended = done;
          fallbackTimer = setTimeout(done, fallbackMs);
          if (fallbackTimer && typeof fallbackTimer.unref === 'function') fallbackTimer.unref();
          source.start(0);
        });
      } catch (_) {
        await this.playSynthSound(soundName, actor);
      }
    }

    syncProjectAssets(projectJson, assetsMap) {
      if (!projectJson || !Array.isArray(projectJson.targets)) return;
      this.projectJson = projectJson;
      this.assetsMap = assetsMap;

      const stage = projectJson.targets.find((t) => t.isStage);
      if (stage && Array.isArray(stage.costumes) && stage.costumes.length > 0) {
        this.backdrops = stage.costumes.map((c) => c.name);
        const stageCur = Number.isInteger(stage.currentCostume)
          ? Math.max(0, Math.min(stage.costumes.length - 1, stage.currentCostume))
          : 0;
        if (!this.backdrops.includes(this.currentBackdrop)) {
          this.currentBackdrop = this.backdrops[stageCur] || this.backdrops[0];
        }
      }

      if (Array.isArray(this.actors)) {
        for (const actor of this.actors) {
          if (!actor || actor.isClone) continue;
          const t = actor.isStage
            ? stage
            : projectJson.targets.find((x) => !x.isStage && x.name === actor.name);
          if (!t) continue;
          actor.costumes = Array.isArray(t.costumes) ? t.costumes : [];
          actor.sounds = Array.isArray(t.sounds) ? t.sounds : [];
          if (actor.costumes.length > 0) {
            const cIdx = Number.isInteger(t.currentCostume) ? t.currentCostume : actor.currentCostume || 0;
            actor.currentCostume = Math.max(0, Math.min(actor.costumes.length - 1, cIdx));
          } else {
            actor.currentCostume = 0;
          }
        }
      }

      // Prune stale cached images and audio buffers no longer present in assetsMap
      if (assetsMap instanceof Map) {
        for (const key of Array.from(this.imageCache.keys())) {
          if (!assetsMap.has(key)) this.imageCache.delete(key);
        }
        for (const key of Array.from(this._alphaMaskCache.keys())) {
          if (!assetsMap.has(key)) this._alphaMaskCache.delete(key);
        }
        for (const key of Array.from(this._audioBufferCache.keys())) {
          if (!assetsMap.has(key)) this._audioBufferCache.delete(key);
        }
      }

      if (assetsMap && typeof Image !== 'undefined') {
        for (const [md5ext, content] of assetsMap.entries()) {
          if (this.imageCache.has(md5ext)) continue;
          const lowerName = String(md5ext).toLowerCase();
          if (lowerName.endsWith('.svg') && (typeof content === 'string' || content instanceof Uint8Array)) {
            const svgText = typeof content === 'string'
              ? content
              : (typeof Sb3Bridge !== 'undefined' && Sb3Bridge.utf8BytesToString
                ? Sb3Bridge.utf8BytesToString(content)
                : new TextDecoder('utf-8').decode(content));
            const img = new Image();
            const svgDims = parseSvgViewBoxDims(svgText);
            if (svgDims) img._svgDims = svgDims;
            img.onload = () => this.render();
            img.src = 'data:image/svg+xml;utf8,' + encodeURIComponent(svgText);
            this.imageCache.set(md5ext, img);
          } else if (
            (lowerName.endsWith('.png') || lowerName.endsWith('.jpg') || lowerName.endsWith('.jpeg')) &&
            content instanceof Uint8Array &&
            typeof Blob !== 'undefined' &&
            typeof URL !== 'undefined'
          ) {
            const blob = new Blob([content]);
            const objectUrl = URL.createObjectURL(blob);
            const img = new Image();
            img.onload = () => {
              URL.revokeObjectURL(objectUrl);
              this.render();
            };
            img.onerror = () => {
              URL.revokeObjectURL(objectUrl);
            };
            img.src = objectUrl;
            this.imageCache.set(md5ext, img);
          }
        }
      }
    }

    reset() {
      this.runId++;
      this.isRunning = false;
      this.startTime = Date.now();
      this._clearGreaterThanWatcher();
      this._stopAllSounds();
      this._stopMic();
      this._stopVideo();
      this._videoState = 'off';
      this._videoExplicitlyOff = false;
      this._videoTransparency = 50;
      this._makeyKeyHistory = [];
      this._makeyLastKeyMs = 0;
      this._activeMakeyHandlers = new WeakMap();
      this._disconnectAllHardware();
      this.hardwareState = createDefaultHardwareState();
      this._cancelSpeech();
      this.musicTempo = 60;
      this.ttsVoice = 'ALTO';
      this.ttsLang = 'en';
      this._draggingActor = null;
      this._activeBroadcasts = new WeakMap();
      this._activeKeyHandlers = new WeakMap();
      this._activeClickHandlers = new WeakMap();
      this.hiddenMonitors = new Set();
      this.visibleMonitors = new Set();

      if (this.pendingAskResolver) {
        this.pendingAskResolver('');
        this.pendingAskResolver = null;
      }
      if (this.onAsk) this.onAsk(null);

      this.vars = Object.create(null);
      this.lists = Object.create(null);
      this._sanitizedGlobalVars = new Map();
      const stageTarget = this.projectJson && Array.isArray(this.projectJson.targets)
        ? this.projectJson.targets.find((t) => t.isStage)
        : null;
      if (stageTarget && Array.isArray(stageTarget.costumes) && stageTarget.costumes.length > 0) {
        const cIdx = Number.isInteger(stageTarget.currentCostume)
          ? Math.max(0, Math.min(stageTarget.costumes.length - 1, stageTarget.currentCostume))
          : 0;
        this.currentBackdrop = stageTarget.costumes[cIdx].name;
      } else {
        this.currentBackdrop = this.backdrops[0] || 'space_bg';
      }
      this.actors = [];

      if (this.projectJson && Array.isArray(this.projectJson.targets)) {
        const hasStage = this.projectJson.targets.some((t) => t.isStage);
        for (const t of this.projectJson.targets) {
          if (t.isStage || !hasStage) {
            for (const [, v] of Object.entries(t.variables || {})) {
              this.vars[v[0]] = v[1];
              this._sanitizedGlobalVars.set(sanitizeVarKey(v[0]), v[0]);
            }
            for (const [, l] of Object.entries(t.lists || {})) {
              this.lists[l[0]] = Array.isArray(l[1]) ? [...l[1]] : [];
            }
          }
          this.actors.push(this._createActorFromTarget(t));
        }
        if (Array.isArray(this.projectJson.monitors)) {
          for (const m of this.projectJson.monitors) {
            const name = m.params && (m.params.VARIABLE || m.params.LIST);
            if (!name) continue;
            if (m.visible === false) this.hiddenMonitors.add(name);
            else this.visibleMonitors.add(name);
          }
        }
      } else {
        this.actors.push(this._createDefaultSpriteActor('Sprite1'));
      }

      const firstSprite = this.actors.find((a) => !a.isStage) || this._createDefaultSpriteActor('Sprite1');
      this.sprite = firstSprite;

      this.penCtx.clearRect(0, 0, 480, 360);
      if (this.onBackdropChange) this.onBackdropChange(this.currentBackdrop);
      this.render();
      this._emitTelemetry();
    }

    stop() {
      this.runId++;
      this.isRunning = false;
      this._clearGreaterThanWatcher();
      this._stopAllSounds();
      this._stopMic();
      this._stopVideo();
      this._videoState = 'off';
      this._videoExplicitlyOff = false;
      this._disconnectAllHardware();
      this._cancelSpeech();
      this._draggingActor = null;
      this._activeBroadcasts = new WeakMap();
      this._activeKeyHandlers = new WeakMap();
      this._activeClickHandlers = new WeakMap();
      this._activeMakeyHandlers = new WeakMap();

      if (this.pendingAskResolver) {
        this.pendingAskResolver('');
        this.pendingAskResolver = null;
      }
      this._pendingAskScriptCtx = null;
      if (this.onAsk) this.onAsk(null);

      // Scratch 3.0 Stop semantics: delete clones, reset graphic effects & speech bubbles,
      // but preserve currentBackdrop, sprite positions/directions/costumes, and pen drawings.
      if (Array.isArray(this.actors)) {
        this.actors = this.actors.filter((a) => !a.isClone);
        for (const a of this.actors) {
          a.effects = { color: 0, ghost: 0, brightness: 0, fisheye: 0, whirl: 0, pixelate: 0, mosaic: 0 };
          a.colorEffect = 0;
          a.sayText = '';
          a.sayUntil = 0;
        }
      }
      this.render();
      this._emitTelemetry();
    }

    _createDefaultSpriteActor(name) {
      return {
        name,
        isStage: false,
        isClone: false,
        x: 0,
        y: 0,
        direction: 90,
        size: 100,
        visible: true,
        rotationStyle: 'all around',
        costumes: [{ name: 'costume1', md5ext: null }],
        sounds: [],
        currentCostume: 0,
        effects: { color: 0, ghost: 0, brightness: 0, fisheye: 0, whirl: 0, pixelate: 0, mosaic: 0 },
        colorEffect: 0,
        layerOrder: 1,
        draggable: false,
        soundEffects: { pitch: 0, pan: 0 },
        penDown: false,
        penColor: '#00ffcc',
        penHsb: { h: 168, s: 100, v: 100, a: 1 },
        penSize: 3,
        sayText: '',
        sayType: 'say',
        sayUntil: 0,
        volume: 100,
        localVars: Object.create(null),
        localLists: Object.create(null),
        _sanitizedLocalVars: new Map(),
        _scriptGen: 0,
        _deleted: false,
        ast: [],
        procedures: Object.create(null)
      };
    }

    _createActorFromTarget(t) {
      const localVars = Object.create(null);
      const localLists = Object.create(null);
      const sanitizedLocalVars = new Map();
      if (!t.isStage) {
        for (const [, v] of Object.entries(t.variables || {})) {
          localVars[v[0]] = v[1];
          sanitizedLocalVars.set(sanitizeVarKey(v[0]), v[0]);
        }
        for (const [, l] of Object.entries(t.lists || {})) {
          localLists[l[0]] = Array.isArray(l[1]) ? [...l[1]] : [];
        }
      }
      return {
        name: t.name,
        isStage: !!t.isStage,
        isClone: false,
        x: Number(t.x) || 0,
        y: Number(t.y) || 0,
        direction: t.direction !== undefined ? normalizeDirection(t.direction) : 90,
        size: t.size !== undefined ? Number(t.size) : 100,
        visible: t.visible !== undefined ? !!t.visible : true,
        rotationStyle: t.rotationStyle || 'all around',
        costumes: Array.isArray(t.costumes) ? t.costumes : [],
        sounds: Array.isArray(t.sounds) ? t.sounds : [],
        currentCostume: Number(t.currentCostume) || 0,
        effects: { color: 0, ghost: 0, brightness: 0, fisheye: 0, whirl: 0, pixelate: 0, mosaic: 0 },
        colorEffect: 0,
        layerOrder: t.layerOrder !== undefined ? Number(t.layerOrder) : (t.isStage ? 0 : 1),
        draggable: !!t.draggable,
        soundEffects: { pitch: 0, pan: 0 },
        penDown: false,
        penColor: '#00ffcc',
        penHsb: { h: 168, s: 100, v: 100, a: 1 },
        penSize: 3,
        sayText: '',
        sayType: 'say',
        sayUntil: 0,
        volume: t.volume !== undefined ? Number(t.volume) : 100,
        localVars,
        localLists,
        _sanitizedLocalVars: sanitizedLocalVars,
        _scriptGen: 0,
        _deleted: false,
        ast: [],
        procedures: Object.create(null)
      };
    }

    setBackdrops(names) {
      if (names && names.length > 0) {
        this.backdrops = names.map((n) => (typeof n === 'string' ? n : n.name));
        this.currentBackdrop = this.backdrops[0];
      }
    }

    toCanvasX(x) { return 240 + x; }
    toCanvasY(y) { return 180 - y; }

    _emitTelemetry(activeActor) {
      if (!this.onTelemetry) return;
      const actor = activeActor || this.sprite || this.actors.find((a) => !a.isStage);
      this.onTelemetry({
        x: actor ? Math.round(actor.x) : 0,
        y: actor ? Math.round(actor.y) : 0,
        direction: actor ? Math.round(actor.direction) : 90,
        size: actor ? Math.round(actor.size) : 100,
        visible: actor ? actor.visible : true,
        backdrop: this.currentBackdrop,
        timer: ((Date.now() - this.startTime) / 1000).toFixed(1),
        mouseX: this.mouseX,
        mouseY: this.mouseY,
        vars: { ...this.vars },
        lists: { ...this.lists },
        localVars: actor && actor.localVars ? { ...actor.localVars } : {},
        localLists: actor && actor.localLists ? { ...actor.localLists } : {},
        // Per-sprite locals (originals only, like Scratch monitors) so on-stage monitors of other sprites show their own values.
        localsByActor: this.actors.reduce((acc, a) => {
          if (a && !a.isStage && !a.isClone && !Object.prototype.hasOwnProperty.call(acc, a.name)) {
            acc[a.name] = { vars: a.localVars ? { ...a.localVars } : {}, lists: a.localLists ? { ...a.localLists } : {} };
          }
          return acc;
        }, {}),
        hiddenMonitors: Array.from(this.hiddenMonitors),
        visibleMonitors: Array.from(this.visibleMonitors),
        isRunning: this.isRunning
      });
    }

    setMonitorValue(varName, spriteName, value) {
      if (spriteName) {
        const actor = this.actors.find((a) => !a.isClone && !a.isStage && a.name === spriteName);
        if (actor) {
          if (!actor.localVars) actor.localVars = {};
          actor.localVars[varName] = value;
        }
      } else {
        this.vars[varName] = value;
      }
      this._emitTelemetry();
    }

    _applyGraphicEffects(ctx, actor) {
      const effects = (actor && actor.effects) || {};
      const colorVal = effects.color !== undefined ? Number(effects.color) || 0 : Number(actor && actor.colorEffect) || 0;
      const ghostVal = Number(effects.ghost) || 0;
      const brightnessVal = Number(effects.brightness) || 0;

      if (ghostVal !== 0) {
        ctx.globalAlpha = Math.max(0, Math.min(1, 1 - ghostVal / 100));
      }
      const filters = [];
      if (colorVal !== 0) {
        filters.push(`hue-rotate(${(colorVal * 3.6) % 360}deg)`);
      }
      if (brightnessVal !== 0) {
        filters.push(`brightness(${Math.max(0, 100 + brightnessVal)}%)`);
      }
      if (filters.length > 0) {
        ctx.filter = filters.join(' ');
      }
    }

    _drawActor(ctx, actor) {
      if (actor.isStage || !actor.visible) return;
      const cx = this.toCanvasX(actor.x);
      const cy = this.toCanvasY(actor.y);
      const scale = Math.max(0.05, actor.size / 100);

      let rad = ((actor.direction - 90) * Math.PI) / 180;
      let flipX = 1;
      if (actor.rotationStyle === "don't rotate") {
        rad = 0;
      } else if (actor.rotationStyle === 'left-right') {
        rad = 0;
        if (((actor.direction % 360) + 360) % 360 > 180) {
          flipX = -1;
        }
      }

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(rad);
      ctx.scale(scale * flipX, scale);

      this._applyGraphicEffects(ctx, actor);

      const effects = actor.effects || {};
      const pixelateVal = Number(effects.pixelate) || 0;
      const mosaicVal = Number(effects.mosaic) || 0;
      const fisheyeVal = Number(effects.fisheye) || 0;
      const whirlVal = Number(effects.whirl) || 0;

      const costumeObj = actor.costumes && actor.costumes[actor.currentCostume];
      const cachedImg = costumeObj && costumeObj.md5ext ? this.imageCache.get(costumeObj.md5ext) : null;

      if (cachedImg && cachedImg.complete && cachedImg.naturalWidth > 0) {
        const { drawW: w, drawH: h, drawRx: rx, drawRy: ry } = getCostumeMetrics(costumeObj, cachedImg);

        let drawable = cachedImg;
        if (Math.abs(fisheyeVal) > 1e-6 || Math.abs(whirlVal) > 1e-6) {
          drawable = this._warpDrawable(drawable, w, h, fisheyeVal, whirlVal);
        }
        if (Math.abs(pixelateVal) > 0 && typeof document !== 'undefined' && typeof document.createElement === 'function') {
          const pFactor = Math.max(1, Math.min(32, Math.floor(Math.abs(pixelateVal) / 5) + 1));
          if (pFactor > 1) {
            const pw = Math.max(1, Math.floor(w / pFactor));
            const ph = Math.max(1, Math.floor(h / pFactor));
            const pCanvas = this._pixelCanvas || (this._pixelCanvas = document.createElement('canvas'));
            if (pCanvas && typeof pCanvas.getContext === 'function') {
              pCanvas.width = pw;
              pCanvas.height = ph;
              const pCtx = pCanvas.getContext('2d');
              if (pCtx && typeof pCtx.drawImage === 'function') {
                pCtx.clearRect(0, 0, pw, ph);
                pCtx.drawImage(drawable, 0, 0, pw, ph);
                drawable = pCanvas;
                ctx.imageSmoothingEnabled = false;
              }
            }
          }
        }

        const tiles = Math.abs(mosaicVal) >= 5 ? Math.max(1, Math.min(8, Math.floor(Math.abs(mosaicVal) / 10) + 1)) : 1;
        if (tiles > 1) {
          const tileW = w / tiles;
          const tileH = h / tiles;
          for (let tx = 0; tx < tiles; tx++) {
            for (let ty = 0; ty < tiles; ty++) {
              ctx.drawImage(drawable, -rx + tx * tileW, -ry + ty * tileH, tileW, tileH);
            }
          }
        } else {
          ctx.drawImage(drawable, -rx, -ry, w, h);
        }
      } else {
        ctx.fillStyle = '#38bdf8';
        ctx.strokeStyle = '#0284c7';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(18, 0);
        ctx.lineTo(-12, -12);
        ctx.lineTo(-6, 0);
        ctx.lineTo(-12, 12);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();

      if (actor.sayText && (actor.sayUntil === 0 || Date.now() < actor.sayUntil)) {
        const bx = Math.min(Math.max(cx + 18, 12), 290);
        const by = Math.max(cy - 36, 28);
        ctx.font = '600 12px "Outfit", -apple-system, sans-serif';
        const textWidth = ctx.measureText(actor.sayText).width;
        const w = Math.min(Math.max(textWidth + 20, 48), 220);

        ctx.fillStyle = '#f8fafc';
        ctx.strokeStyle = actor.sayType === 'think' ? '#38bdf8' : '#64748b';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        if (ctx.roundRect) {
          ctx.roundRect(bx, by - 18, w, 26, actor.sayType === 'think' ? 13 : 6);
        } else {
          ctx.rect(bx, by - 18, w, 26);
        }
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#0c1016';
        ctx.fillText(actor.sayText, bx + 10, by - 1, 200);
      }
    }

    _warpDrawable(drawable, drawW, drawH, fisheyeVal, whirlVal) {
      if (Math.abs(fisheyeVal) <= 1e-6 && Math.abs(whirlVal) <= 1e-6) return drawable;
      if (typeof document === 'undefined' || typeof document.createElement !== 'function') return drawable;
      try {
        const ww = Math.max(1, Math.min(480, Math.round(drawW)));
        const wh = Math.max(1, Math.min(360, Math.round(drawH)));
        const srcCanvas = this._warpSrcCanvas || (this._warpSrcCanvas = document.createElement('canvas'));
        const dstCanvas = this._warpDstCanvas || (this._warpDstCanvas = document.createElement('canvas'));
        if (!srcCanvas || !dstCanvas || typeof srcCanvas.getContext !== 'function' || typeof dstCanvas.getContext !== 'function') {
          return drawable;
        }
        srcCanvas.width = ww;
        srcCanvas.height = wh;
        dstCanvas.width = ww;
        dstCanvas.height = wh;
        const sCtx = srcCanvas.getContext('2d');
        const dCtx = dstCanvas.getContext('2d');
        if (!sCtx || !dCtx || typeof sCtx.getImageData !== 'function' || typeof dCtx.createImageData !== 'function' || typeof dCtx.putImageData !== 'function') {
          return drawable;
        }
        sCtx.clearRect(0, 0, ww, wh);
        sCtx.drawImage(drawable, 0, 0, ww, wh);
        const srcImg = sCtx.getImageData(0, 0, ww, wh);
        if (!srcImg || !srcImg.data) return drawable;
        const dstImg = dCtx.createImageData(ww, wh);
        applyPixelWarp(srcImg.data, dstImg.data, ww, wh, fisheyeVal, whirlVal);
        dCtx.putImageData(dstImg, 0, 0);
        return dstCanvas;
      } catch (_) {
        return drawable;
      }
    }

    render() {
      const ctx = this.ctx;
      if (!ctx) return;
      ctx.clearRect(0, 0, 480, 360);

      // 1. Render Stage Backdrop
      const stageTarget =
        this.projectJson && this.projectJson.targets
          ? this.projectJson.targets.find((t) => t.isStage)
          : null;
      const stageActor = this.actors.find((a) => a.isStage);
      const bgCostume =
        stageTarget && stageTarget.costumes
          ? stageTarget.costumes.find((c) => c.name === this.currentBackdrop)
          : null;
      const bgImg = bgCostume && bgCostume.md5ext ? this.imageCache.get(bgCostume.md5ext) : null;

      ctx.save();
      if (stageActor) {
        this._applyGraphicEffects(ctx, stageActor);
      }
      if (bgImg && bgImg.complete && bgImg.naturalWidth > 0) {
        const stEff = (stageActor && stageActor.effects) || {};
        const bgFish = Number(stEff.fisheye) || 0;
        const bgWhirl = Number(stEff.whirl) || 0;
        const bgDrawable =
          Math.abs(bgFish) > 1e-6 || Math.abs(bgWhirl) > 1e-6
            ? this._warpDrawable(bgImg, 480, 360, bgFish, bgWhirl)
            : bgImg;
        ctx.drawImage(bgDrawable, 0, 0, 480, 360);
      } else {
        const bg = this.backdropColors[this.currentBackdrop] || '#121820';
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, 480, 360);

        if (this.currentBackdrop === 'grid_bg') {
          ctx.strokeStyle = '#cbd5e1';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(240, 0);
          ctx.lineTo(240, 360);
          ctx.moveTo(0, 180);
          ctx.lineTo(480, 180);
          ctx.stroke();
        }
      }
      ctx.restore();

      // 1b. Render Video Sensing layer (zero overhead when video is off)
      if (this._videoState !== 'off' && this._videoStreamState === 'active' && this._videoEl) {
        const alpha = Math.max(0, Math.min(1, 1 - this._videoTransparency / 100));
        if (alpha > 0) {
          try {
            ctx.save();
            ctx.globalAlpha = alpha;
            if (this._videoState === 'on-flipped') {
              ctx.translate(480, 0);
              ctx.scale(-1, 1);
            }
            ctx.drawImage(this._videoEl, 0, 0, 480, 360);
            ctx.restore();
          } catch (_) {}
        }
      }

      // 2. Render Pen layer
      ctx.drawImage(this.penCanvas, 0, 0);

      // 3. Render all visible Sprites & Clones sorted by layerOrder
      for (const actor of this._getSortedSprites()) {
        this._drawActor(ctx, actor);
      }
    }

    _prepareActorAst(actor, ast) {
      actor.ast = ast || [];
      actor.procedures = Object.create(null);
      actor._knownGlobalLists = new Set();
      actor._knownLocalLists = new Set();
      const scanLists = (node) => {
        if (!node) return;
        if (Array.isArray(node)) { node.forEach(scanLists); return; }
        if (typeof node !== 'object') return;
        if (node.type === 'ListIndex' || node.type === 'ListAssign') {
          if (node.isLocal) actor._knownLocalLists.add(String(node.name));
          else actor._knownGlobalLists.add(String(node.name));
        } else if (node.type === 'Call' && node.args && node.args[0] && node.args[0].value) {
          if (node.name === 'local_list' || node.name.startsWith('local_list_')) {
            actor._knownLocalLists.add(String(node.args[0].value));
          } else if (node.name.startsWith('list_') || node.name === 'show_list' || node.name === 'hide_list') {
            actor._knownGlobalLists.add(String(node.args[0].value));
          }
        }
        for (const v of Object.values(node)) {
          if (v && typeof v === 'object') scanLists(v);
        }
      };
      for (const node of actor.ast) {
        if (node.type === 'ProcDef') {
          actor.procedures[node.fnName] = node;
        }
      }
      scanLists(actor.ast);
    }

    _createScriptCtx(actor, myRunId) {
      const ctx = {
        actor,
        runId: myRunId,
        gen: actor ? actor._scriptGen || 0 : 0,
        cancelled: false,
        isStopped: () => {
          if (ctx.cancelled) return true;
          if (this.runId !== myRunId) return true;
          if (!actor || actor._deleted) return true;
          if (ctx.gen !== (actor._scriptGen || 0)) return true;
          return false;
        }
      };
      return ctx;
    }

    _clearGreaterThanWatcher() {
      if (this._gtInterval) {
        clearInterval(this._gtInterval);
        this._gtInterval = null;
      }
    }

    _evalGreaterThanSensor(sensorName) {
      const s = String(sensorName || '').toLowerCase();
      if (s === 'timer') {
        return (Date.now() - this.startTime) / 1000;
      }
      if (s === 'loudness') {
        return this._getMicLoudness();
      }
      return 0;
    }

    _startGreaterThanWatcher(myRunId) {
      this._clearGreaterThanWatcher();
      const hasGt = this.actors.some(
        (a) =>
          Array.isArray(a.ast) &&
          a.ast.some(
            (h) =>
              h.type === 'Handler' &&
              (h.decorator === 'when_greater_than' ||
                h.decorator === 'when_touching' ||
                h.decorator === 'when_video_motion_greater_than' ||
                HARDWARE_HAT_DECORATORS.has(h.decorator))
          )
      );
      if (!hasGt) return;

      const prevAbove = new WeakMap();
      const checkAll = () => {
        if (!this.isRunning || this.runId !== myRunId) {
          this._clearGreaterThanWatcher();
          return;
        }
        for (const actor of [...this.actors]) {
          if (actor._deleted) continue;
          let actorMap = prevAbove.get(actor);
          if (!actorMap) {
            actorMap = new Map();
            prevAbove.set(actor, actorMap);
          }
          for (const h of actor.ast || []) {
            if (h.type !== 'Handler') continue;
            if (h.decorator === 'when_touching') {
              // Edge-triggered hat: the script starts when the sprite begins to touch the object
              if (actor.isStage) continue;
              const dest = h.decArgs && h.decArgs[0] ? String(this.evalExpr(h.decArgs[0], actor, {})) : 'mouse';
              const touchingNow =
                !!actor.visible &&
                Boolean(this.evalExpr({ type: 'Call', name: 'touching', args: [{ type: 'String', value: dest }] }, actor, {}));
              const wasTouching = actorMap.get(h) || false;
              actorMap.set(h, touchingNow);
              if (touchingNow && !wasTouching) {
                const scriptCtx = this._createScriptCtx(actor, myRunId);
                this.execBlock(h.body, myRunId, actor, {}, false, scriptCtx);
              }
              continue;
            }
            if (h.decorator === 'when_video_motion_greater_than') {
              const threshold = h.decArgs && h.decArgs[0] ? toScratchNumber(this.evalExpr(h.decArgs[0], actor, {})) : 10;
              const curMotion = this._getVideoMotionForActor('motion', actor.isStage ? 'Stage' : 'this sprite', actor);
              const isAbove = curMotion >= 0 && curMotion > threshold;
              const wasAbove = actorMap.get(h) || false;
              actorMap.set(h, isAbove);
              if (isAbove && !wasAbove) {
                const scriptCtx = this._createScriptCtx(actor, myRunId);
                this.execBlock(h.body, myRunId, actor, {}, false, scriptCtx);
              }
              continue;
            }
            if (HARDWARE_HAT_DECORATORS.has(h.decorator)) {
              const condNow = this._evalHardwareHat(h, actor);
              const wasCond = actorMap.get(h) || false;
              actorMap.set(h, condNow);
              if (condNow && !wasCond) {
                const scriptCtx = this._createScriptCtx(actor, myRunId);
                this.execBlock(h.body, myRunId, actor, {}, false, scriptCtx);
              }
              continue;
            }
            if (h.decorator !== 'when_greater_than') continue;
            const arg0 = h.decArgs && h.decArgs[0];
            const sensor = arg0
              ? arg0.type === 'Var' && (arg0.name === 'timer' || arg0.name === 'loudness')
                ? arg0.name
                : this.evalExpr(arg0, actor, {})
              : 'timer';
            const threshold = h.decArgs && h.decArgs[1] ? Number(this.evalExpr(h.decArgs[1], actor, {})) : 0;
            const curVal = this._evalGreaterThanSensor(sensor);
            const isAbove = curVal > threshold;
            const wasAbove = actorMap.get(h) || false;
            actorMap.set(h, isAbove);
            if (isAbove && !wasAbove) {
              const scriptCtx = this._createScriptCtx(actor, myRunId);
              this.execBlock(h.body, myRunId, actor, {}, false, scriptCtx);
            }
          }
        }
      };

      checkAll();
      this._gtInterval = setInterval(checkAll, 50);
      if (this._gtInterval && typeof this._gtInterval.unref === 'function') {
        this._gtInterval.unref();
      }
    }

    async runAst(ast) {
      this.reset();
      this.isRunning = true;
      const myRunId = this.runId;
      this.activeAst = ast;

      const mainSprite = this.actors.find((a) => !a.isStage) || this.sprite;
      this._prepareActorAst(mainSprite, ast);

      this._emitTelemetry(mainSprite);
      const tasks = [];
      for (const h of ast) {
        if (h.type === 'Handler' && h.decorator === 'when_flag_clicked') {
          const scriptCtx = this._createScriptCtx(mainSprite, myRunId);
          tasks.push(this.execBlock(h.body, myRunId, mainSprite, {}, false, scriptCtx));
        }
      }
      this._startGreaterThanWatcher(myRunId);
      await Promise.all(tasks);
      if (this.runId === myRunId) {
        this.render();
        this._emitTelemetry(mainSprite);
      }
    }

    async runProject(astByTargetIdx, projectJson, assetsMap) {
      this.syncProjectAssets(projectJson, assetsMap);
      this.reset();
      this.isRunning = true;
      const myRunId = this.runId;

      this.actors.forEach((actor, idx) => {
        const ast = astByTargetIdx.get(idx) || [];
        this._prepareActorAst(actor, ast);
      });

      const tasks = [];
      for (const actor of this.actors) {
        for (const h of actor.ast) {
          if (h.type === 'Handler' && h.decorator === 'when_flag_clicked') {
            const scriptCtx = this._createScriptCtx(actor, myRunId);
            tasks.push(this.execBlock(h.body, myRunId, actor, {}, false, scriptCtx));
          }
        }
      }
      this._startGreaterThanWatcher(myRunId);
      this._emitTelemetry();
      await Promise.all(tasks);
      if (this.runId === myRunId) {
        this.render();
        this._emitTelemetry();
      }
    }

    _triggerBroadcastOnActor(actor, msg, myRunId) {
      if (!this._activeBroadcasts) this._activeBroadcasts = new WeakMap();
      let msgMap = this._activeBroadcasts.get(actor);
      if (!msgMap) {
        msgMap = new Map();
        this._activeBroadcasts.set(actor, msgMap);
      }
      let activeSet = msgMap.get(msg);
      if (activeSet && activeSet.size > 0) {
        for (const prevCtx of activeSet) {
          prevCtx.cancelled = true;
        }
        activeSet.clear();
      } else {
        activeSet = new Set();
        msgMap.set(msg, activeSet);
      }

      const tasks = [];
      for (const h of actor.ast || []) {
        if (h.type === 'Handler' && h.decorator === 'when_message_received') {
          const targetArg = h.decArgs && h.decArgs[0] ? String(h.decArgs[0].value) : '';
          if (targetArg !== msg) continue;
          const scriptCtx = this._createScriptCtx(actor, myRunId);
          activeSet.add(scriptCtx);
          const p = this.execBlock(h.body, myRunId, actor, {}, false, scriptCtx).finally(() => {
            activeSet.delete(scriptCtx);
          });
          tasks.push(p);
        }
      }
      return tasks;
    }

    _triggerHandlersOnActor(actor, decorator, argMatch, myRunId) {
      if (decorator === 'when_message_received' && argMatch !== null) {
        return this._triggerBroadcastOnActor(actor, argMatch, myRunId);
      }
      const tasks = [];
      for (const h of actor.ast || []) {
        if (h.type === 'Handler' && h.decorator === decorator) {
          if (argMatch !== null) {
            const targetArg = h.decArgs && h.decArgs[0] ? String(h.decArgs[0].value) : '';
            if (targetArg !== argMatch && !(decorator === 'when_key_pressed' && targetArg === 'any')) {
              continue;
            }
          }
          if (decorator === 'when_key_pressed') {
            let keyMap = this._activeKeyHandlers.get(actor);
            if (!keyMap) {
              keyMap = new Map();
              this._activeKeyHandlers.set(actor, keyMap);
            }
            const prevCtx = keyMap.get(h);
            if (prevCtx && !prevCtx.isStopped()) {
              continue;
            }
            const scriptCtx = this._createScriptCtx(actor, myRunId);
            keyMap.set(h, scriptCtx);
            const p = this.execBlock(h.body, myRunId, actor, {}, false, scriptCtx).finally(() => {
              if (keyMap.get(h) === scriptCtx) keyMap.delete(h);
            });
            tasks.push(p);
            continue;
          }
          if (decorator === 'when_this_sprite_clicked' || decorator === 'when_stage_clicked') {
            let clickMap = this._activeClickHandlers.get(actor);
            if (!clickMap) {
              clickMap = new Map();
              this._activeClickHandlers.set(actor, clickMap);
            }
            const prevCtx = clickMap.get(h);
            if (prevCtx) prevCtx.cancelled = true;
            const scriptCtx = this._createScriptCtx(actor, myRunId);
            clickMap.set(h, scriptCtx);
            const p = this.execBlock(h.body, myRunId, actor, {}, false, scriptCtx).finally(() => {
              if (clickMap.get(h) === scriptCtx) clickMap.delete(h);
            });
            tasks.push(p);
            continue;
          }
          const scriptCtx = this._createScriptCtx(actor, myRunId);
          tasks.push(this.execBlock(h.body, myRunId, actor, {}, false, scriptCtx));
        }
      }
      return tasks;
    }

    triggerKey(key) {
      if (!this.isRunning && (this.activeAst || this.actors.some((a) => a.ast && a.ast.length > 0))) {
        this.isRunning = true;
      }
      const myRunId = this.runId;
      const makeyToken = normalizeMakeyRuntimeKey(key);
      const now = Date.now();
      if (now - (this._makeyLastKeyMs || 0) > 3000) {
        this._makeyKeyHistory = [];
      }
      this._makeyLastKeyMs = now;
      this._makeyKeyHistory.push(makeyToken || String(key === undefined || key === null ? '' : key).toLowerCase());
      if (this._makeyKeyHistory.length > 16) {
        this._makeyKeyHistory.shift();
      }
      for (const actor of [...this.actors]) {
        if (actor._deleted) continue;
        this._triggerHandlersOnActor(actor, 'when_key_pressed', key, myRunId);
        if (makeyToken) {
          for (const h of actor.ast || []) {
            if (h.type !== 'Handler') continue;
            if (h.decorator === 'when_makey_key_pressed') {
              const rawTarget = h.decArgs && h.decArgs[0] ? this.evalExpr(h.decArgs[0], actor, {}) : 'SPACE';
              const targetKey = normalizeMakeyRuntimeKey(rawTarget);
              if (targetKey && targetKey === makeyToken) {
                let makeyMap = this._activeMakeyHandlers.get(actor);
                if (!makeyMap) {
                  makeyMap = new Map();
                  this._activeMakeyHandlers.set(actor, makeyMap);
                }
                const prevCtx = makeyMap.get(h);
                if (prevCtx && !prevCtx.isStopped()) continue;
                const scriptCtx = this._createScriptCtx(actor, myRunId);
                makeyMap.set(h, scriptCtx);
                this.execBlock(h.body, myRunId, actor, {}, false, scriptCtx).finally(() => {
                  if (makeyMap.get(h) === scriptCtx) makeyMap.delete(h);
                });
              }
            } else if (h.decorator === 'when_makey_sequence_pressed') {
              const seq = h.decArgs && h.decArgs[0] ? String(this.evalExpr(h.decArgs[0], actor, {}) || '') : '';
              if (seq && matchMakeySequence(this._makeyKeyHistory, seq)) {
                let makeyMap = this._activeMakeyHandlers.get(actor);
                if (!makeyMap) {
                  makeyMap = new Map();
                  this._activeMakeyHandlers.set(actor, makeyMap);
                }
                const prevCtx = makeyMap.get(h);
                if (prevCtx && !prevCtx.isStopped()) continue;
                const scriptCtx = this._createScriptCtx(actor, myRunId);
                makeyMap.set(h, scriptCtx);
                this.execBlock(h.body, myRunId, actor, {}, false, scriptCtx).finally(() => {
                  if (makeyMap.get(h) === scriptCtx) makeyMap.delete(h);
                });
              }
            }
          }
        }
      }
    }

    // --- Robotics & Hardware Extensions (Wave E): Lazy Web Bluetooth Bridge + Safe Offline Defaults ---
    async connectHardware(extId) {
      const profile = HARDWARE_BLE_PROFILES[extId];
      if (!profile || !profile.serviceUuid) return null;
      if (this._bleConnections && this._bleConnections.has(extId)) {
        const existing = this._bleConnections.get(extId);
        if (existing && existing.device && existing.device.gatt && existing.device.gatt.connected) {
          return existing;
        }
      }
      const nav = typeof navigator !== 'undefined' ? navigator : null;
      if (!nav || !nav.bluetooth || typeof nav.bluetooth.requestDevice !== 'function') return null;
      const epoch = this._bleEpoch || 0;
      try {
        const device = await nav.bluetooth.requestDevice({
          filters: [{ services: [profile.serviceUuid] }],
          optionalServices: profile.ioServiceUuid ? [profile.ioServiceUuid] : []
        });
        if (epoch !== (this._bleEpoch || 0)) return null;
        if (!device || !device.gatt || typeof device.gatt.connect !== 'function') return null;
        const server = await device.gatt.connect();
        if (epoch !== (this._bleEpoch || 0)) {
          try { if (device.gatt.connected && typeof device.gatt.disconnect === 'function') device.gatt.disconnect(); } catch (_) {}
          return null;
        }
        const conn = { extId, device, server, connected: true };
        if (!this._bleConnections) this._bleConnections = new Map();
        this._bleConnections.set(extId, conn);
        return conn;
      } catch (_) {
        return null;
      }
    }

    _disconnectAllHardware() {
      this._bleEpoch = (this._bleEpoch || 0) + 1;
      if (!this._bleConnections) return;
      for (const conn of Array.from(this._bleConnections.values())) {
        try {
          if (conn && conn.device && conn.device.gatt && typeof conn.device.gatt.disconnect === 'function') {
            conn.device.gatt.disconnect();
          }
        } catch (_) {}
        if (conn) conn.connected = false;
      }
      this._bleConnections.clear();
    }

    _hwTiltAngle(tiltX, tiltY, dir, upLabel = 'up', downLabel = 'down') {
      const d = String(dir || upLabel).toLowerCase();
      const x = toScratchNumber(tiltX);
      const y = toScratchNumber(tiltY);
      if (d === upLabel) return y;
      if (d === downLabel) return -y;
      if (d === 'right') return x;
      if (d === 'left') return -x;
      return 0;
    }

    _hwIsTilted(tiltX, tiltY, dir, upLabel = 'up', downLabel = 'down', threshold = 15) {
      const d = String(dir || 'any').toLowerCase();
      const x = toScratchNumber(tiltX);
      const y = toScratchNumber(tiltY);
      if (d === 'any') return Math.abs(x) >= threshold || Math.abs(y) >= threshold;
      return this._hwTiltAngle(x, y, d, upLabel, downLabel) >= threshold;
    }

    _evalHardwareHat(h, actor) {
      const hw = this.hardwareState || (this.hardwareState = createDefaultHardwareState());
      const arg0 = h.decArgs && h.decArgs[0] ? this.evalExpr(h.decArgs[0], actor, {}) : undefined;
      const arg1 = h.decArgs && h.decArgs[1] ? this.evalExpr(h.decArgs[1], actor, {}) : undefined;
      switch (h.decorator) {
        case 'when_wedo_distance': {
          const op = String(arg0 || '<').trim();
          const ref = toScratchNumber(arg1 !== undefined ? arg1 : 50);
          const dist = toScratchNumber(hw.wedo2.distance);
          return op === '>' ? dist > ref : dist < ref;
        }
        case 'when_wedo_tilted':
          return this._hwIsTilted(hw.wedo2.tiltX, hw.wedo2.tiltY, arg0 || 'any', 'up', 'down');
        case 'when_microbit_button_pressed': {
          const btn = String(arg0 || 'A').trim();
          if (btn.toLowerCase() === 'any') return Boolean(hw.microbit.buttons.A || hw.microbit.buttons.B);
          return Boolean(hw.microbit.buttons[btn.toUpperCase()]);
        }
        case 'when_microbit_gesture':
          return String(hw.microbit.gesture || '').toLowerCase() === String(arg0 || 'moved').trim().toLowerCase();
        case 'when_microbit_tilted':
          return this._hwIsTilted(hw.microbit.tiltX, hw.microbit.tiltY, arg0 || 'any', 'front', 'back');
        case 'when_microbit_pin_connected':
          return Boolean(hw.microbit.pins[String(arg0 !== undefined ? arg0 : '0').trim()]);
        case 'when_ev3_button_pressed':
          return Boolean(hw.ev3.buttons[this._normEv3SensorPort(arg0)]);
        case 'when_ev3_distance_less_than':
          return toScratchNumber(hw.ev3.distance) < toScratchNumber(arg0 !== undefined ? arg0 : 5);
        case 'when_ev3_brightness_less_than':
          return toScratchNumber(hw.ev3.brightness) < toScratchNumber(arg0 !== undefined ? arg0 : 50);
        case 'when_boost_color': {
          const target = String(arg0 || 'any').trim().toLowerCase();
          const seen = String(hw.boost.color || '').trim().toLowerCase();
          if (!seen) return false;
          return target === 'any' ? true : seen === target;
        }
        case 'when_boost_tilted':
          return this._hwIsTilted(hw.boost.tiltX, hw.boost.tiltY, arg0 || 'any', 'up', 'down');
        case 'when_gdx_gesture':
          return String(hw.gdxfor.gesture || '').toLowerCase() === String(arg0 || 'shaken').trim().toLowerCase();
        case 'when_gdx_force': {
          const mode = String(arg0 || 'pushed').trim().toLowerCase();
          const f = toScratchNumber(hw.gdxfor.force);
          return mode === 'pulled' ? f < -2 : f > 2;
        }
        case 'when_gdx_tilted':
          return this._hwIsTilted(hw.gdxfor.tiltX, hw.gdxfor.tiltY, arg0 || 'any', 'front', 'back');
      }
      return false;
    }

    _hwApplyWedoMotors(motorId, fn) {
      const hw = this.hardwareState || (this.hardwareState = createDefaultHardwareState());
      const id = String(motorId || 'motor').trim();
      const targets = /^all motors$/i.test(id) ? ['motor', 'motor A', 'motor B'] : [hw.wedo2.motors[id] ? id : 'motor'];
      for (const k of targets) fn(hw.wedo2.motors[k]);
    }

    _hwApplyBoostMotors(motorId, fn) {
      const hw = this.hardwareState || (this.hardwareState = createDefaultHardwareState());
      const id = String(motorId || 'A').trim();
      const up = id.toUpperCase();
      const targets = up === 'ALL' ? ['A', 'B', 'C', 'D'] : up === 'AB' ? ['A', 'B'] : [hw.boost.motors[up] ? up : 'A'];
      for (const k of targets) fn(hw.boost.motors[k]);
    }

    _normEv3MotorPort(raw) {
      const s = String(raw === undefined || raw === null || raw === '' ? 'A' : raw).trim().toUpperCase();
      const idMap = { '0': 'A', '1': 'B', '2': 'C', '3': 'D' };
      return Object.prototype.hasOwnProperty.call(idMap, s) ? idMap[s] : s;
    }

    _normEv3SensorPort(raw) {
      const s = String(raw === undefined || raw === null || raw === '' ? '1' : raw).trim();
      if (s === '0') return '1';
      return s;
    }

    triggerBackdrop(bgName) {
      const myRunId = this.runId;
      const tasks = [];
      for (const actor of [...this.actors]) {
        if (actor._deleted) continue;
        tasks.push(...this._triggerHandlersOnActor(actor, 'when_backdrop_switches', bgName, myRunId));
      }
      return Promise.all(tasks);
    }

    triggerBroadcast(msg) {
      const myRunId = this.runId;
      const tasks = [];
      for (const actor of [...this.actors]) {
        if (actor._deleted) continue;
        tasks.push(...this._triggerBroadcastOnActor(actor, msg, myRunId));
      }
      return Promise.all(tasks);
    }

    _resolveVarAccess(name, isLocalFlag, actor, localScope, forWrite = false) {
      const strName = String(name || '');
      const rawName = strName.startsWith('self.') ? strName.slice(5) : strName;
      const isExplicitLocal = Boolean(isLocalFlag || strName.startsWith('self.'));
      if (!forWrite && !isExplicitLocal && localScope && Object.prototype.hasOwnProperty.call(localScope, rawName)) {
        return { target: 'scope', name: rawName };
      }
      if (actor && !actor.isStage && actor.localVars) {
        if (Object.prototype.hasOwnProperty.call(actor.localVars, rawName)) {
          return { target: 'local', name: rawName };
        }
        const mappedLocal = actor._sanitizedLocalVars && actor._sanitizedLocalVars.get(rawName);
        if (mappedLocal && Object.prototype.hasOwnProperty.call(actor.localVars, mappedLocal)) {
          return { target: 'local', name: mappedLocal };
        }
        if (isExplicitLocal) {
          return { target: 'local', name: rawName };
        }
      }
      if (Object.prototype.hasOwnProperty.call(this.vars, rawName)) {
        return { target: 'global', name: rawName };
      }
      const mappedGlobal = this._sanitizedGlobalVars && this._sanitizedGlobalVars.get(rawName);
      if (mappedGlobal && Object.prototype.hasOwnProperty.call(this.vars, mappedGlobal)) {
        return { target: 'global', name: mappedGlobal };
      }
      return { target: 'global', name: rawName };
    }

    _getListContainer(actor, listName, forceLocal = false, createIfMissing = false) {
      if (forceLocal) {
        if (actor && !actor.isStage) {
          if (!actor.localLists) actor.localLists = Object.create(null);
          if (createIfMissing && !Array.isArray(actor.localLists[listName])) {
            actor.localLists[listName] = [];
          }
          return actor.localLists;
        }
        if (createIfMissing && !Array.isArray(this.lists[listName])) {
          this.lists[listName] = [];
        }
        return this.lists;
      }
      if (
        actor &&
        !actor.isStage &&
        actor.localLists &&
        Object.prototype.hasOwnProperty.call(actor.localLists, listName)
      ) {
        return actor.localLists;
      }
      if (createIfMissing && !Array.isArray(this.lists[listName])) {
        this.lists[listName] = [];
      }
      return this.lists;
    }

    _listItem(arr, rawIdx) {
      if (!Array.isArray(arr) || arr.length === 0) return '';
      const key = String(rawIdx);
      if (key === 'last') return arr[arr.length - 1];
      if (key === 'random' || key === 'any') return arr[Math.floor(Math.random() * arr.length)];
      if (key === 'all') return arr.join(' ');
      const idx = Math.floor(Number(rawIdx)) - 1;
      return Number.isFinite(idx) && idx >= 0 && idx < arr.length ? arr[idx] : '';
    }

    _listIndexOf(arr, item) {
      if (!Array.isArray(arr) || arr.length === 0) return 0;
      const target = String(item);
      let idx = arr.findIndex((el) => String(el) === target);
      if (idx < 0) idx = arr.findIndex((el) => String(el).toLowerCase() === target.toLowerCase());
      return idx >= 0 ? idx + 1 : 0;
    }

    _listDelete(container, listName, rawIdx) {
      const arr = container[listName];
      if (!Array.isArray(arr)) return;
      const key = String(rawIdx);
      if (key === 'all') {
        container[listName] = [];
        return;
      }
      if (key === 'last') {
        if (arr.length > 0) arr.pop();
        return;
      }
      if (key === 'random' || key === 'any') {
        if (arr.length > 0) arr.splice(Math.floor(Math.random() * arr.length), 1);
        return;
      }
      const idx = Math.floor(Number(rawIdx)) - 1;
      if (Number.isFinite(idx) && idx >= 0 && idx < arr.length) arr.splice(idx, 1);
    }

    _listInsert(arr, rawIdx, val) {
      if (!Array.isArray(arr)) return;
      const key = String(rawIdx);
      if (key === 'last') {
        arr.push(val);
        return;
      }
      if (key === 'random' || key === 'any') {
        arr.splice(Math.floor(Math.random() * (arr.length + 1)), 0, val);
        return;
      }
      const num = Math.floor(Number(rawIdx));
      if (!Number.isFinite(num)) return;
      const idx = Math.max(0, Math.min(arr.length, num - 1));
      arr.splice(idx, 0, val);
    }

    _listReplace(arr, rawIdx, val) {
      if (!Array.isArray(arr) || arr.length === 0) return;
      const key = String(rawIdx);
      if (key === 'last') {
        arr[arr.length - 1] = val;
        return;
      }
      if (key === 'random' || key === 'any') {
        arr[Math.floor(Math.random() * arr.length)] = val;
        return;
      }
      if (key === 'all') {
        for (let i = 0; i < arr.length; i++) arr[i] = val;
        return;
      }
      const idx = Math.floor(Number(rawIdx)) - 1;
      if (Number.isFinite(idx) && idx >= 0 && idx < arr.length) arr[idx] = val;
    }

    _parseColorToRgba(color) {
      if (typeof color === 'number' && Number.isFinite(color)) {
        const n = Math.floor(color) >>> 0;
        const aByte = (n >>> 24) & 255;
        return [(n >>> 16) & 255, (n >>> 8) & 255, n & 255, aByte === 0 ? 1 : aByte / 255];
      }
      const s = String(color === undefined || color === null ? '' : color).trim();
      let m = /^#([0-9a-f]{8})$/i.exec(s);
      if (m) {
        const n = parseInt(m[1], 16) >>> 0;
        return [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, (n & 255) / 255];
      }
      m = /^#([0-9a-f]{6})$/i.exec(s);
      if (m) {
        const n = parseInt(m[1], 16);
        return [(n >> 16) & 255, (n >> 8) & 255, n & 255, 1];
      }
      m = /^#([0-9a-f]{3})$/i.exec(s);
      if (m) {
        return [
          parseInt(m[1][0] + m[1][0], 16),
          parseInt(m[1][1] + m[1][1], 16),
          parseInt(m[1][2] + m[1][2], 16),
          1
        ];
      }
      m = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)$/i.exec(s);
      if (m) {
        return [Number(m[1]), Number(m[2]), Number(m[3]), m[4] !== undefined ? Number(m[4]) : 1];
      }
      if (s !== '' && /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(s)) {
        const num = Number(s);
        if (Number.isFinite(num)) {
          const n = Math.floor(num) >>> 0;
          const aByte = (n >>> 24) & 255;
          return [(n >>> 16) & 255, (n >>> 8) & 255, n & 255, aByte === 0 ? 1 : aByte / 255];
        }
      }
      return null;
    }

    _parseColorToRgb(color) {
      const rgba = this._parseColorToRgba(color);
      return rgba ? [rgba[0], rgba[1], rgba[2]] : null;
    }

    _syncPenColorFromHsb(actor) {
      const hsb = actor.penHsb || (actor.penHsb = { h: 168, s: 100, v: 100, a: 1 });
      actor.penColor = hsbToCssRgba(hsb.h, hsb.s, hsb.v, hsb.a);
    }

    _clampActorSize(actor, rawTarget) {
      const target = toScratchNumber(rawTarget);
      const costumeObj = actor && actor.costumes && actor.costumes[actor.currentCostume];
      const cachedImg = costumeObj && costumeObj.md5ext ? this.imageCache.get(costumeObj.md5ext) : null;
      let drawW = 48;
      let drawH = 48;
      if (cachedImg && cachedImg.complete) {
        const nw = cachedImg.naturalWidth || cachedImg.width || 0;
        const nh = cachedImg.naturalHeight || cachedImg.height || 0;
        if (nw === 0 || nh === 0) {
          return Math.max(5, Math.min(54000, target));
        }
        const metrics = getCostumeMetrics(costumeObj, cachedImg);
        drawW = metrics.drawW;
        drawH = metrics.drawH;
      }
      if (drawW <= 0 || drawH <= 0) {
        return Math.max(5, Math.min(54000, target));
      }
      const minSize = Math.min(100, Math.max(5, Math.min((5 / drawW) * 100, (5 / drawH) * 100)));
      const maxSize = Math.max(100, Math.min((1.5 * 480 / drawW) * 100, (1.5 * 360 / drawH) * 100));
      return Math.max(minSize, Math.min(maxSize, target));
    }

    _colorsMatch(r1, g1, b1, r2, g2, b2) {
      return Math.abs(r1 - r2) <= 16 && Math.abs(g1 - g2) <= 16 && Math.abs(b1 - b2) <= 16;
    }

    _getActorPixelBox(actor) {
      const b = this._getActorWorldBounds(actor);
      const pad = 4;
      const x0 = Math.max(0, Math.floor(this.toCanvasX(b.left) - pad));
      const y0 = Math.max(0, Math.floor(this.toCanvasY(b.top) - pad));
      const x1 = Math.min(480, Math.ceil(this.toCanvasX(b.right) + pad));
      const y1 = Math.min(360, Math.ceil(this.toCanvasY(b.bottom) + pad));
      return {
        x0,
        y0,
        sw: Math.max(0, x1 - x0),
        sh: Math.max(0, y1 - y0)
      };
    }

    _resolveTargetPoint(dest) {
      if (dest === 'random' || dest === '_random_') {
        return {
          x: Math.floor(Math.random() * 440) - 220,
          y: Math.floor(Math.random() * 320) - 160
        };
      }
      if (dest === 'mouse' || dest === '_mouse_') {
        return { x: this.mouseX, y: this.mouseY };
      }
      const other =
        this.actors.find((a) => !a.isClone && a.name === dest) ||
        this.actors.find((a) => a.name === dest);
      if (other) {
        return { x: other.x, y: other.y };
      }
      return null;
    }

    _applySwitchBackdrop(bgArg) {
      const bg = String(bgArg);
      const len = this.backdrops.length;
      if (bg === 'next backdrop' && len > 0) {
        const idx = (this.backdrops.indexOf(this.currentBackdrop) + 1) % len;
        this.currentBackdrop = this.backdrops[idx];
      } else if (bg === 'previous backdrop' && len > 0) {
        const idx = (this.backdrops.indexOf(this.currentBackdrop) - 1 + len) % len;
        this.currentBackdrop = this.backdrops[idx];
      } else if (bg === 'random backdrop' && len > 0) {
        this.currentBackdrop = this.backdrops[Math.floor(Math.random() * len)];
      } else if (!this.backdrops.includes(bg) && typeof bgArg === 'number' && Number.isFinite(bgArg) && len > 0) {
        const idx = (((Math.round(bgArg) - 1) % len) + len) % len;
        this.currentBackdrop = this.backdrops[idx];
      } else {
        this.currentBackdrop = bg;
      }
      if (this.onBackdropChange) this.onBackdropChange(this.currentBackdrop);
    }

    _toNumericIfValid(val) {
      if (typeof val === 'number') return Number.isNaN(val) ? NaN : val;
      if (typeof val === 'boolean' || val === null || val === undefined) return NaN;
      const s = String(val).trim();
      if (s === '') return NaN;
      const n = Number(s);
      return Number.isNaN(n) ? NaN : n;
    }

    _equalsValues(a, b) {
      if (typeof a === 'boolean' && typeof b === 'number') return (a ? 1 : 0) === b;
      if (typeof a === 'number' && typeof b === 'boolean') return a === (b ? 1 : 0);
      const na = this._toNumericIfValid(a);
      const nb = this._toNumericIfValid(b);
      if (!Number.isNaN(na) && !Number.isNaN(nb)) return na === nb;
      if (typeof a === 'boolean' || typeof b === 'boolean') {
        return String(a).toLowerCase() === String(b).toLowerCase();
      }
      return String(a).toLowerCase() === String(b).toLowerCase();
    }

    _compareValues(a, b) {
      const na = this._toNumericIfValid(a);
      const nb = this._toNumericIfValid(b);
      if (!Number.isNaN(na) && !Number.isNaN(nb)) {
        return na < nb ? -1 : na > nb ? 1 : 0;
      }
      const sa = String(a).toLowerCase();
      const sb = String(b).toLowerCase();
      return sa < sb ? -1 : sa > sb ? 1 : 0;
    }

    _resolveKnownListForExpr(exprNode, actor, localScope) {
      if (!exprNode || exprNode.type !== 'Var') return null;
      if (!exprNode.isLocal && localScope && Object.prototype.hasOwnProperty.call(localScope, exprNode.name)) {
        return null;
      }
      if (exprNode.isLocal) {
        if (actor && actor.isStage) {
          if (this.lists && Object.prototype.hasOwnProperty.call(this.lists, exprNode.name)) return this.lists[exprNode.name];
          if (actor._knownLocalLists && actor._knownLocalLists.has(exprNode.name)) return [];
          return null;
        }
        if (actor && actor.localLists && Object.prototype.hasOwnProperty.call(actor.localLists, exprNode.name)) {
          return actor.localLists[exprNode.name];
        }
        if (actor && actor._knownLocalLists && actor._knownLocalLists.has(exprNode.name)) return [];
        return null;
      }
      if (actor && !actor.isStage && actor.localLists && Object.prototype.hasOwnProperty.call(actor.localLists, exprNode.name)) {
        return actor.localLists[exprNode.name];
      }
      if (this.lists && Object.prototype.hasOwnProperty.call(this.lists, exprNode.name)) {
        return this.lists[exprNode.name];
      }
      if (actor && ((actor._knownLocalLists && actor._knownLocalLists.has(exprNode.name)) || (actor._knownGlobalLists && actor._knownGlobalLists.has(exprNode.name)))) {
        return [];
      }
      return null;
    }

    evalExpr(expr, actor = this.sprite, localScope = {}) {
      if (!expr) return 0;
      switch (expr.type) {
        case 'Number':
          return expr.value;
        case 'String':
          return expr.value;
        case 'Bool':
          return expr.value;
        case 'Var': {
          const acc = this._resolveVarAccess(expr.name, expr.isLocal, actor, localScope, false);
          if (acc.target === 'scope') return localScope[acc.name];
          if (acc.target === 'local') {
            return actor.localVars && Object.prototype.hasOwnProperty.call(actor.localVars, acc.name)
              ? actor.localVars[acc.name]
              : 0;
          }
          return this.vars && Object.prototype.hasOwnProperty.call(this.vars, acc.name)
            ? this.vars[acc.name]
            : 0;
        }
        case 'ListIndex': {
          const container = this._getListContainer(actor, expr.name, !!expr.isLocal, false);
          return this._listItem(container[expr.name] || [], this.evalExpr(expr.index, actor, localScope));
        }
        case 'UnaryOp':
          if (expr.op === '-') return -toScratchNumber(this.evalExpr(expr.expr, actor, localScope));
          if (expr.op === 'not') return !this._toBoolean(this.evalExpr(expr.expr, actor, localScope));
          return 0;
        case 'BinOp': {
          if (expr.op === 'in' || expr.op === 'not in') {
            const l = this.evalExpr(expr.left, actor, localScope);
            const listArr = this._resolveKnownListForExpr(expr.right, actor, localScope);
            let found;
            if (listArr !== null) {
              const item = String(l);
              found = listArr.some((el) => String(el) === item || String(el).toLowerCase() === item.toLowerCase());
            } else {
              const r = this.evalExpr(expr.right, actor, localScope);
              found = String(r).toLowerCase().includes(String(l).toLowerCase());
            }
            return expr.op === 'not in' ? !found : found;
          }
          const l = this.evalExpr(expr.left, actor, localScope);
          const r = this.evalExpr(expr.right, actor, localScope);
          switch (expr.op) {
            case '+': return toScratchNumber(l) + toScratchNumber(r);
            case '-': return toScratchNumber(l) - toScratchNumber(r);
            case '*': return toScratchNumber(l) * toScratchNumber(r);
            case '/': return toScratchNumber(l) / toScratchNumber(r);
            case '%': return scratchMod(l, r);
            case '==': return this._equalsValues(l, r);
            case '!=': return !this._equalsValues(l, r);
            case '<': return this._compareValues(l, r) < 0;
            case '>': return this._compareValues(l, r) > 0;
            case '<=': return this._compareValues(l, r) <= 0;
            case '>=': return this._compareValues(l, r) >= 0;
            case 'and': return this._toBoolean(l) && this._toBoolean(r);
            case 'or': return this._toBoolean(l) || this._toBoolean(r);
          }
          return 0;
        }
        case 'Call': {
          const evalArg = (i) => this.evalExpr(expr.args[i], actor, localScope);
          switch (expr.name) {
            case 'x_position': return actor.x;
            case 'y_position': return actor.y;
            case 'direction': return actor.direction;
            case 'size': return actor.size;
            case 'costume_number': return (actor.currentCostume || 0) + 1;
            case 'costume_name': {
              const c = actor.costumes && actor.costumes[actor.currentCostume];
              return c ? c.name : 'costume1';
            }
            case 'backdrop_name': return this.currentBackdrop;
            case 'backdrop_number': return Math.max(1, this.backdrops.indexOf(this.currentBackdrop) + 1);
            case 'volume': return actor.volume;
            case 'answer': return this.answerValue;
            case 'mouse_x': return this.mouseX;
            case 'mouse_y': return this.mouseY;
            case 'mouse_down': return this.mouseDown;
            case 'timer': return Number(((Date.now() - this.startTime) / 1000).toFixed(2));
            case 'loudness': return this._getMicLoudness();
            case 'video_on': return this._getVideoMotionForActor(evalArg(0), evalArg(1), actor);
            case 'wedo_distance': return toScratchNumber(this.hardwareState.wedo2.distance);
            case 'wedo_tilted': return this._hwIsTilted(this.hardwareState.wedo2.tiltX, this.hardwareState.wedo2.tiltY, evalArg(0), 'up', 'down');
            case 'wedo_tilt_angle': return this._hwTiltAngle(this.hardwareState.wedo2.tiltX, this.hardwareState.wedo2.tiltY, evalArg(0), 'up', 'down');
            case 'microbit_button_pressed': {
              const btn = String(evalArg(0) || 'A').trim();
              if (btn.toLowerCase() === 'any') return Boolean(this.hardwareState.microbit.buttons.A || this.hardwareState.microbit.buttons.B);
              return Boolean(this.hardwareState.microbit.buttons[btn.toUpperCase()]);
            }
            case 'microbit_tilted': return this._hwIsTilted(this.hardwareState.microbit.tiltX, this.hardwareState.microbit.tiltY, evalArg(0), 'front', 'back');
            case 'microbit_tilt_angle': return this._hwTiltAngle(this.hardwareState.microbit.tiltX, this.hardwareState.microbit.tiltY, evalArg(0), 'front', 'back');
            case 'ev3_motor_position': {
              const p = this._normEv3MotorPort(evalArg(0));
              return this.hardwareState.ev3.motors[p] ? toScratchNumber(this.hardwareState.ev3.motors[p].position) : 0;
            }
            case 'ev3_button_pressed': {
              const p = this._normEv3SensorPort(evalArg(0));
              return Boolean(this.hardwareState.ev3.buttons[p]);
            }
            case 'ev3_distance': return toScratchNumber(this.hardwareState.ev3.distance);
            case 'ev3_brightness': return toScratchNumber(this.hardwareState.ev3.brightness);
            case 'boost_motor_position': {
              const m = String(evalArg(0) || 'A').trim().toUpperCase();
              return this.hardwareState.boost.motors[m] ? toScratchNumber(this.hardwareState.boost.motors[m].position) : 0;
            }
            case 'boost_seeing_color': {
              const target = String(evalArg(0) || 'any').trim().toLowerCase();
              const seen = String(this.hardwareState.boost.color || '').trim().toLowerCase();
              if (!seen) return false;
              return target === 'any' ? true : seen === target;
            }
            case 'boost_tilt_angle': return this._hwTiltAngle(this.hardwareState.boost.tiltX, this.hardwareState.boost.tiltY, evalArg(0), 'up', 'down');
            case 'gdx_force': return toScratchNumber(this.hardwareState.gdxfor.force);
            case 'gdx_tilted': return this._hwIsTilted(this.hardwareState.gdxfor.tiltX, this.hardwareState.gdxfor.tiltY, evalArg(0), 'front', 'back');
            case 'gdx_tilt_angle': return this._hwTiltAngle(this.hardwareState.gdxfor.tiltX, this.hardwareState.gdxfor.tiltY, evalArg(0), 'front', 'back');
            case 'gdx_falling': return Boolean(this.hardwareState.gdxfor.falling);
            case 'gdx_spin_speed': {
              const axis = String(evalArg(0) || 'x').trim().toLowerCase();
              return Object.prototype.hasOwnProperty.call(this.hardwareState.gdxfor.spin, axis) ? toScratchNumber(this.hardwareState.gdxfor.spin[axis]) : 0;
            }
            case 'gdx_acceleration': {
              const axis = String(evalArg(0) || 'x').trim().toLowerCase();
              return Object.prototype.hasOwnProperty.call(this.hardwareState.gdxfor.accel, axis) ? toScratchNumber(this.hardwareState.gdxfor.accel[axis]) : 0;
            }
            case 'tempo': return this.musicTempo;
            case 'language': return 'en';
            case 'translate': return String(evalArg(0));
            case 'username': return 'player';
            case 'days_since_2000':
              return (Date.now() - Date.UTC(2000, 0, 1, 0, 0, 0)) / 86400000;
            case 'current_time':
            case 'current': {
              const d = new Date();
              const unit = String(evalArg(0)).toLowerCase();
              if (unit === 'year') return d.getFullYear();
              if (unit === 'month') return d.getMonth() + 1;
              if (unit === 'date') return d.getDate();
              if (unit === 'dayofweek') return d.getDay() + 1;
              if (unit === 'hour') return d.getHours();
              if (unit === 'minute') return d.getMinutes();
              if (unit === 'second') return d.getSeconds();
              return 0;
            }
            case 'attribute_of': {
              const attr = String(evalArg(0));
              const targetName = String(evalArg(1));
              const target =
                targetName === '_stage_' || targetName.toLowerCase() === 'stage'
                  ? this.actors.find((a) => a.isStage)
                  : this.actors.find((a) => !a.isClone && a.name === targetName) ||
                    this.actors.find((a) => a.name === targetName);
              if (!target) return 0;
              if (target.isStage) {
                if (attr === 'backdrop #' || attr === 'backdrop number') {
                  return Math.max(1, this.backdrops.indexOf(this.currentBackdrop) + 1);
                }
                if (attr === 'backdrop name') return this.currentBackdrop;
                if (attr === 'volume') return target.volume;
                return Object.prototype.hasOwnProperty.call(this.vars, attr) ? this.vars[attr] : 0;
              }
              if (attr === 'x position') return target.x;
              if (attr === 'y position') return target.y;
              if (attr === 'direction') return target.direction;
              if (attr === 'costume #' || attr === 'costume number') return (target.currentCostume || 0) + 1;
              if (attr === 'costume name') {
                const c = target.costumes && target.costumes[target.currentCostume];
                return c ? c.name : '';
              }
              if (attr === 'size') return target.size;
              if (attr === 'volume') return target.volume;
              if (target.localVars && Object.prototype.hasOwnProperty.call(target.localVars, attr)) {
                return target.localVars[attr];
              }
              return Object.prototype.hasOwnProperty.call(this.vars, attr) ? this.vars[attr] : 0;
            }
            case 'random': {
              return scratchRandom(evalArg(0), evalArg(1), expr.args && expr.args[0], expr.args && expr.args[1]);
            }
            case 'join': return String(evalArg(0)) + String(evalArg(1));
            case 'letter_of': {
              const idx = Math.floor(toScratchNumber(evalArg(0))) - 1;
              const s = String(evalArg(1));
              return idx >= 0 && idx < s.length ? s[idx] : '';
            }
            case 'length_of': return String(evalArg(0)).length;
            case 'len': {
              const listArr = this._resolveKnownListForExpr(expr.args[0], actor, localScope);
              if (listArr !== null) return listArr.length;
              const v = evalArg(0);
              return Array.isArray(v) ? v.length : String(v).length;
            }
            case 'contains':
              return String(evalArg(0)).toLowerCase().includes(String(evalArg(1)).toLowerCase());
            case 'round_num':
            case 'round':
              return Math.round(toScratchNumber(evalArg(0)));
            case 'abs': return Math.abs(toScratchNumber(evalArg(0)));
            case 'floor': return Math.floor(toScratchNumber(evalArg(0)));
            case 'ceil':
            case 'ceiling': return Math.ceil(toScratchNumber(evalArg(0)));
            case 'sqrt': return Math.sqrt(toScratchNumber(evalArg(0)));
            case 'sin': return scratchTrig('sin', evalArg(0));
            case 'cos': return scratchTrig('cos', evalArg(0));
            case 'tan': return scratchTrig('tan', evalArg(0));
            case 'asin': return (Math.asin(toScratchNumber(evalArg(0))) * 180) / Math.PI;
            case 'acos': return (Math.acos(toScratchNumber(evalArg(0))) * 180) / Math.PI;
            case 'atan': return (Math.atan(toScratchNumber(evalArg(0))) * 180) / Math.PI;
            case 'ln': return Math.log(toScratchNumber(evalArg(0)));
            case 'log': return Math.log10(toScratchNumber(evalArg(0)));
            case 'exp': return Math.exp(toScratchNumber(evalArg(0)));
            case 'pow10': return Math.pow(10, toScratchNumber(evalArg(0)));
            case 'math_op': {
              const op = String(evalArg(0));
              const v = toScratchNumber(evalArg(1));
              if (op === 'abs') return Math.abs(v);
              if (op === 'floor') return Math.floor(v);
              if (op === 'ceiling' || op === 'ceil') return Math.ceil(v);
              if (op === 'sqrt') return Math.sqrt(v);
              if (op === 'sin') return scratchTrig('sin', v);
              if (op === 'cos') return scratchTrig('cos', v);
              if (op === 'tan') return scratchTrig('tan', v);
              if (op === 'asin') return (Math.asin(v) * 180) / Math.PI;
              if (op === 'acos') return (Math.acos(v) * 180) / Math.PI;
              if (op === 'atan') return (Math.atan(v) * 180) / Math.PI;
              if (op === 'ln') return Math.log(v);
              if (op === 'log') return Math.log10(v);
              if (op === 'e ^') return Math.exp(v);
              if (op === '10 ^') return Math.pow(10, v);
              return v;
            }
            case 'key_pressed': {
              const k = String(evalArg(0));
              if (k === 'any') return this.pressedKeys.size > 0;
              return this.pressedKeys.has(k);
            }
            case 'touching': {
              const target = String(evalArg(0));
              if (target === 'edge' || target === '_edge_') {
                if (!actor || actor.isStage) return false;
                const b = this._getActorWorldBounds(actor);
                return b.left <= -240 || b.right >= 240 || b.bottom <= -180 || b.top >= 180;
              }
              if (target === 'mouse' || target === '_mouse_') {
                return this._isPointTouchingActor(actor, this.mouseX, this.mouseY);
              }
              const matches = this.actors.filter((a) => a !== actor && !a.isStage && a.name === target && a.visible);
              return matches.some((other) => this._areActorsTouching(actor, other));
            }
            case 'touching_color': {
              if (!this.ctx || typeof this.ctx.getImageData !== 'function' || !actor || !actor.visible) return false;
              const targetRgb = this._parseColorToRgb(evalArg(0));
              if (!targetRgb) return false;
              const { x0, y0, sw, sh } = this._getActorPixelBox(actor);
              if (sw <= 0 || sh <= 0) return false;
              try {
                const img = this.ctx.getImageData(x0, y0, sw, sh);
                const data = img && img.data;
                if (!data) return false;
                for (let i = 0; i < data.length; i += 4) {
                  if (
                    data[i + 3] > 0 &&
                    this._colorsMatch(data[i], data[i + 1], data[i + 2], targetRgb[0], targetRgb[1], targetRgb[2])
                  ) {
                    return true;
                  }
                }
              } catch (_) {
                return false;
              }
              return false;
            }
            case 'color_is_touching_color': {
              if (!this.ctx || typeof this.ctx.getImageData !== 'function' || !actor || !actor.visible) return false;
              const rgb1 = this._parseColorToRgb(evalArg(0));
              const rgb2 = this._parseColorToRgb(evalArg(1));
              if (!rgb1 || !rgb2) return false;
              const { x0, y0, sw, sh } = this._getActorPixelBox(actor);
              if (sw <= 0 || sh <= 0) return false;
              try {
                const img = this.ctx.getImageData(x0, y0, sw, sh);
                const data = img && img.data;
                if (!data) return false;
                const sameColor = this._colorsMatch(rgb1[0], rgb1[1], rgb1[2], rgb2[0], rgb2[1], rgb2[2]);
                for (let py = 0; py < sh; py++) {
                  for (let px = 0; px < sw; px++) {
                    const idx = (py * sw + px) * 4;
                    if (data[idx + 3] === 0) continue;
                    if (!this._colorsMatch(data[idx], data[idx + 1], data[idx + 2], rgb1[0], rgb1[1], rgb1[2])) continue;
                    for (let dy = -2; dy <= 2; dy++) {
                      const ny = py + dy;
                      if (ny < 0 || ny >= sh) continue;
                      for (let dx = -2; dx <= 2; dx++) {
                        if (!sameColor && dx === 0 && dy === 0) continue;
                        const nx = px + dx;
                        if (nx < 0 || nx >= sw) continue;
                        const nIdx = (ny * sw + nx) * 4;
                        if (
                          data[nIdx + 3] > 0 &&
                          this._colorsMatch(data[nIdx], data[nIdx + 1], data[nIdx + 2], rgb2[0], rgb2[1], rgb2[2])
                        ) {
                          return true;
                        }
                      }
                    }
                  }
                }
              } catch (_) {
                return false;
              }
              return false;
            }
            case 'distance_to': {
              const target = String(evalArg(0));
              if (target === 'mouse' || target === '_mouse_') {
                return Math.hypot(actor.x - this.mouseX, actor.y - this.mouseY);
              }
              const other =
                this.actors.find((a) => !a.isClone && a.name === target) ||
                this.actors.find((a) => a.name === target);
              if (other) {
                return Math.hypot(actor.x - other.x, actor.y - other.y);
              }
              return 10000;
            }
            case 'list_contents':
            case 'local_list_contents': {
              const forceLocal = expr.name.startsWith('local_');
              const listName = String(evalArg(0));
              const container = this._getListContainer(actor, listName, forceLocal, false);
              return scratchListToString(container[listName] || []);
            }
            case 'list_item':
            case 'local_list_item': {
              const forceLocal = expr.name.startsWith('local_');
              const listName = String(evalArg(0));
              const container = this._getListContainer(actor, listName, forceLocal, false);
              return this._listItem(container[listName] || [], evalArg(1));
            }
            case 'list_length':
            case 'local_list_length': {
              const forceLocal = expr.name.startsWith('local_');
              const listName = String(evalArg(0));
              const container = this._getListContainer(actor, listName, forceLocal, false);
              const arr = container[listName] || [];
              return arr.length;
            }
            case 'list_contains':
            case 'local_list_contains': {
              const forceLocal = expr.name.startsWith('local_');
              const listName = String(evalArg(0));
              const container = this._getListContainer(actor, listName, forceLocal, false);
              const arr = container[listName] || [];
              const item = String(evalArg(1));
              return arr.some((el) => String(el) === item || String(el).toLowerCase() === item.toLowerCase());
            }
            case 'list_index_of':
            case 'local_list_index_of': {
              const forceLocal = expr.name.startsWith('local_');
              const listName = String(evalArg(0));
              const container = this._getListContainer(actor, listName, forceLocal, false);
              return this._listIndexOf(container[listName] || [], evalArg(1));
            }
          }
          return 0;
        }
      }
      return 0;
    }

    moveActorTo(actor, nx, ny) {
      const { halfW, halfH } = this._getActorHalfSize(actor);
      const fenced = computeFencedPos(nx, ny, halfW, halfH);
      const clampedX = fenced.x;
      const clampedY = fenced.y;
      if (actor.penDown && (clampedX !== actor.x || clampedY !== actor.y)) {
        this.penCtx.strokeStyle = actor.penColor;
        this.penCtx.lineWidth = actor.penSize;
        this.penCtx.lineCap = 'round';
        this.penCtx.lineJoin = 'round';
        this.penCtx.beginPath();
        this.penCtx.moveTo(this.toCanvasX(actor.x), this.toCanvasY(actor.y));
        this.penCtx.lineTo(this.toCanvasX(clampedX), this.toCanvasY(clampedY));
        this.penCtx.stroke();
      }
      actor.x = clampedX;
      actor.y = clampedY;
    }

    _toBoolean(v) {
      if (typeof v === 'string') return !(v === '' || v === '0' || v.toLowerCase() === 'false');
      if (typeof v === 'number') return v !== 0 && !Number.isNaN(v);
      return Boolean(v);
    }

    sleep(ms) {
      return new Promise((resolve) => setTimeout(resolve, ms));
    }

    async _sleepCancellable(ms, scriptCtx) {
      if (ms <= 0) return !(scriptCtx && scriptCtx.isStopped());
      const end = Date.now() + ms;
      while (true) {
        if (scriptCtx && scriptCtx.isStopped()) return false;
        const remaining = end - Date.now();
        if (remaining <= 0) return true;
        await this.sleep(Math.min(50, remaining));
      }
    }

    async _glideToCoords(actor, secs, targetX, targetY, warpMode, scriptCtx) {
      const safeSecs = Number(secs);
      const safeTargetX = Number.isFinite(Number(targetX)) ? Number(targetX) : actor.x;
      const safeTargetY = Number.isFinite(Number(targetY)) ? Number(targetY) : actor.y;
      if (!(safeSecs > 0)) {
        this.moveActorTo(actor, safeTargetX, safeTargetY);
        return true;
      }
      const startX = actor.x;
      const startY = actor.y;
      const steps = Math.max(1, Math.floor((safeSecs * 1000) / 16));
      for (let i = 1; i <= steps; i++) {
        if (scriptCtx && scriptCtx.isStopped()) return false;
        const t = i / steps;
        this.moveActorTo(actor, startX + (safeTargetX - startX) * t, startY + (safeTargetY - startY) * t);
        if (!warpMode) this.render();
        const ok = await this._sleepCancellable(16, scriptCtx);
        if (!ok) return false;
      }
      return true;
    }

    _canRunSync(stmts, actor, visited = new Set()) {
      if (!Array.isArray(stmts)) return true;
      for (const stmt of stmts) {
        if (!stmt) continue;
        if (stmt.type === 'Forever') return false;
        if (stmt.type === 'Repeat' || stmt.type === 'RepeatUntil') {
          if (!this._canRunSync(stmt.body, actor, visited)) return false;
        } else if (stmt.type === 'If') {
          if (!this._canRunSync(stmt.thenBody, actor, visited)) return false;
          if (stmt.elseBody && !this._canRunSync(stmt.elseBody, actor, visited)) return false;
        } else if (stmt.type === 'Call') {
          if (ASYNC_CALL_NAMES.has(stmt.name)) return false;
          if ((stmt.name === 'say' || stmt.name === 'think') && stmt.args && stmt.args.length >= 2) return false;
          if (actor && actor.procedures && actor.procedures[stmt.name]) {
            if (!visited.has(stmt.name)) {
              visited.add(stmt.name);
              if (!this._canRunSync(actor.procedures[stmt.name].body, actor, visited)) return false;
            }
          }
        }
      }
      return true;
    }

    _execBlockSync(stmts, myRunId, actor, localScope, scriptCtx, deadline) {
      let ops = 0;
      for (const stmt of stmts) {
        if (scriptCtx.isStopped()) return 'RETURN_SCRIPT';
        if (stmt.type === 'Pass') {
          continue;
        } else if (stmt.type === 'ListAssign') {
          const idxVal = this.evalExpr(stmt.index, actor, localScope);
          const val = this.evalExpr(stmt.value, actor, localScope);
          const container = this._getListContainer(actor, stmt.name, !!stmt.isLocal, false);
          this._listReplace(container[stmt.name], idxVal, val);
        } else if (stmt.type === 'Assign') {
          const val = this.evalExpr(stmt.value, actor, localScope);
          const acc = this._resolveVarAccess(stmt.name, stmt.isLocal, actor, localScope, true);
          if (acc.target === 'local') {
            if (!actor.localVars) actor.localVars = {};
            actor.localVars[acc.name] = val;
          } else {
            this.vars[acc.name] = val;
          }
        } else if (stmt.type === 'ChangeVar') {
          const delta = toScratchNumber(this.evalExpr(stmt.value, actor, localScope));
          const acc = this._resolveVarAccess(stmt.name, stmt.isLocal, actor, localScope, true);
          if (acc.target === 'local') {
            if (!actor.localVars) actor.localVars = {};
            actor.localVars[acc.name] = toScratchNumber(actor.localVars[acc.name]) + delta;
          } else {
            this.vars[acc.name] = toScratchNumber(this.vars[acc.name]) + delta;
          }
        } else if (stmt.type === 'Repeat') {
          const count = Math.max(0, Math.floor(toScratchNumber(this.evalExpr(stmt.count, actor, localScope))));
          const bindVar = stmt.loopVar && stmt.loopVar !== '_' ? stmt.loopVar : null;
          const hasPrevLoopVar = bindVar && Object.prototype.hasOwnProperty.call(localScope, bindVar);
          const prevLoopVal = hasPrevLoopVar ? localScope[bindVar] : undefined;
          for (let i = 0; i < count; i++) {
            if ((++ops & 2047) === 0 && Date.now() > deadline) {
              if (bindVar) {
                if (hasPrevLoopVar) localScope[bindVar] = prevLoopVal;
                else delete localScope[bindVar];
              }
              return 'WARP_TIMEOUT';
            }
            if (bindVar) localScope[bindVar] = i;
            const res = this._execBlockSync(stmt.body, myRunId, actor, localScope, scriptCtx, deadline);
            if (res === 'RETURN_SCRIPT' || res === 'WARP_TIMEOUT' || scriptCtx.isStopped()) {
              if (bindVar) {
                if (hasPrevLoopVar) localScope[bindVar] = prevLoopVal;
                else delete localScope[bindVar];
              }
              return res === 'WARP_TIMEOUT' ? 'WARP_TIMEOUT' : 'RETURN_SCRIPT';
            }
          }
          if (bindVar) {
            if (hasPrevLoopVar) localScope[bindVar] = prevLoopVal;
            else delete localScope[bindVar];
          }
        } else if (stmt.type === 'RepeatUntil') {
          while (!scriptCtx.isStopped() && !this._toBoolean(this.evalExpr(stmt.cond, actor, localScope))) {
            if ((++ops & 2047) === 0 && Date.now() > deadline) return 'WARP_TIMEOUT';
            const res = this._execBlockSync(stmt.body, myRunId, actor, localScope, scriptCtx, deadline);
            if (res === 'RETURN_SCRIPT' || res === 'WARP_TIMEOUT' || scriptCtx.isStopped()) {
              return res === 'WARP_TIMEOUT' ? 'WARP_TIMEOUT' : 'RETURN_SCRIPT';
            }
          }
          if (scriptCtx.isStopped()) return 'RETURN_SCRIPT';
        } else if (stmt.type === 'If') {
          if (this._toBoolean(this.evalExpr(stmt.cond, actor, localScope))) {
            const res = this._execBlockSync(stmt.thenBody, myRunId, actor, localScope, scriptCtx, deadline);
            if (res === 'RETURN_SCRIPT' || res === 'WARP_TIMEOUT') return res;
          } else if (stmt.elseBody) {
            const res = this._execBlockSync(stmt.elseBody, myRunId, actor, localScope, scriptCtx, deadline);
            if (res === 'RETURN_SCRIPT' || res === 'WARP_TIMEOUT') return res;
          }
        } else if (stmt.type === 'Call') {
          const res = this._execCallSync(stmt, myRunId, actor, localScope, scriptCtx, deadline);
          if (res === 'RETURN_SCRIPT' || res === 'WARP_TIMEOUT' || scriptCtx.isStopped()) {
            return res === 'WARP_TIMEOUT' ? 'WARP_TIMEOUT' : 'RETURN_SCRIPT';
          }
        }
      }
      return undefined;
    }

    _execCallSync(stmt, myRunId, actor, localScope, scriptCtx, deadline) {
      const arg = (i) => this.evalExpr(stmt.args[i], actor, localScope);
      if (actor.procedures && actor.procedures[stmt.name]) {
        const proc = actor.procedures[stmt.name];
        const childScope = { ...localScope };
        proc.params.forEach((pName, idx) => {
          const v = arg(idx);
          childScope[pName] = proc.paramTypes && proc.paramTypes[idx] === 'bool' ? this._toBoolean(v) : v;
        });
        return this._execBlockSync(proc.body, myRunId, actor, childScope, scriptCtx, deadline);
      }
      return this._execSyncPrimitive(stmt, myRunId, actor, localScope, scriptCtx, arg);
    }

    async execBlock(stmts, myRunId, actor = this.sprite, localScope = {}, warpMode = false, scriptCtx = null) {
      if (!scriptCtx) scriptCtx = this._createScriptCtx(actor, myRunId);
      let warpYieldAt = Date.now() + 500;

      for (const stmt of stmts) {
        if (scriptCtx.isStopped()) return 'RETURN_SCRIPT';

        if (stmt.type === 'Pass') {
          continue;
        } else if (stmt.type === 'ListAssign') {
          const idxVal = this.evalExpr(stmt.index, actor, localScope);
          const val = this.evalExpr(stmt.value, actor, localScope);
          const container = this._getListContainer(actor, stmt.name, !!stmt.isLocal, false);
          this._listReplace(container[stmt.name], idxVal, val);
        } else if (stmt.type === 'Assign') {
          const val = this.evalExpr(stmt.value, actor, localScope);
          const acc = this._resolveVarAccess(stmt.name, stmt.isLocal, actor, localScope, true);
          if (acc.target === 'local') {
            if (!actor.localVars) actor.localVars = {};
            actor.localVars[acc.name] = val;
          } else {
            this.vars[acc.name] = val;
          }
        } else if (stmt.type === 'ChangeVar') {
          const delta = toScratchNumber(this.evalExpr(stmt.value, actor, localScope));
          const acc = this._resolveVarAccess(stmt.name, stmt.isLocal, actor, localScope, true);
          if (acc.target === 'local') {
            if (!actor.localVars) actor.localVars = {};
            actor.localVars[acc.name] = toScratchNumber(actor.localVars[acc.name]) + delta;
          } else {
            this.vars[acc.name] = toScratchNumber(this.vars[acc.name]) + delta;
          }
        } else if (stmt.type === 'Repeat') {
          const count = Math.max(0, Math.floor(toScratchNumber(this.evalExpr(stmt.count, actor, localScope))));
          const bindVar = stmt.loopVar && stmt.loopVar !== '_' ? stmt.loopVar : null;
          const hasPrevLoopVar = bindVar && Object.prototype.hasOwnProperty.call(localScope, bindVar);
          const prevLoopVal = hasPrevLoopVar ? localScope[bindVar] : undefined;
          for (let i = 0; i < count; i++) {
            if (scriptCtx.isStopped()) {
              if (bindVar) {
                if (hasPrevLoopVar) localScope[bindVar] = prevLoopVal;
                else delete localScope[bindVar];
              }
              return 'RETURN_SCRIPT';
            }
            if (bindVar) {
              localScope[bindVar] = i;
            }
            const res = await this.execBlock(stmt.body, myRunId, actor, localScope, warpMode, scriptCtx);
            if (res === 'RETURN_SCRIPT' || scriptCtx.isStopped()) {
              if (bindVar) {
                if (hasPrevLoopVar) localScope[bindVar] = prevLoopVal;
                else delete localScope[bindVar];
              }
              return 'RETURN_SCRIPT';
            }
            if (!warpMode) {
              this.render();
              this._emitTelemetry(actor);
              await this.sleep(16);
            } else if (Date.now() > warpYieldAt) {
              await this.sleep(0);
              warpYieldAt = Date.now() + 500;
            }
          }
          if (bindVar) {
            if (hasPrevLoopVar) localScope[bindVar] = prevLoopVal;
            else delete localScope[bindVar];
          }
        } else if (stmt.type === 'Forever') {
          while (!scriptCtx.isStopped()) {
            const res = await this.execBlock(stmt.body, myRunId, actor, localScope, warpMode, scriptCtx);
            if (res === 'RETURN_SCRIPT' || scriptCtx.isStopped()) return 'RETURN_SCRIPT';
            if (!warpMode) {
              this.render();
              this._emitTelemetry(actor);
            }
            await this.sleep(16);
          }
          return 'RETURN_SCRIPT';
        } else if (stmt.type === 'RepeatUntil') {
          while (!scriptCtx.isStopped() && !this._toBoolean(this.evalExpr(stmt.cond, actor, localScope))) {
            const res = await this.execBlock(stmt.body, myRunId, actor, localScope, warpMode, scriptCtx);
            if (res === 'RETURN_SCRIPT' || scriptCtx.isStopped()) return 'RETURN_SCRIPT';
            if (!warpMode) {
              this.render();
              this._emitTelemetry(actor);
              await this.sleep(16);
            } else if (Date.now() > warpYieldAt) {
              await this.sleep(0);
              warpYieldAt = Date.now() + 500;
            }
          }
          if (scriptCtx.isStopped()) return 'RETURN_SCRIPT';
        } else if (stmt.type === 'If') {
          if (this._toBoolean(this.evalExpr(stmt.cond, actor, localScope))) {
            const res = await this.execBlock(stmt.thenBody, myRunId, actor, localScope, warpMode, scriptCtx);
            if (res === 'RETURN_SCRIPT') return 'RETURN_SCRIPT';
          } else if (stmt.elseBody) {
            const res = await this.execBlock(stmt.elseBody, myRunId, actor, localScope, warpMode, scriptCtx);
            if (res === 'RETURN_SCRIPT') return 'RETURN_SCRIPT';
          }
        } else if (stmt.type === 'Call') {
          const stopSignal = await this.execCall(stmt, myRunId, actor, localScope, warpMode, scriptCtx);
          if (stopSignal === 'RETURN_SCRIPT' || scriptCtx.isStopped()) return 'RETURN_SCRIPT';
        }
      }
    }

    _execSyncPrimitive(stmt, myRunId, actor, localScope, scriptCtx, arg) {
      switch (stmt.name) {
        case 'move': {
          const steps = toScratchNumber(arg(0));
          const rad = ((actor.direction - 90) * Math.PI) / 180;
          this.moveActorTo(
            actor,
            actor.x + Math.cos(rad) * steps,
            actor.y - Math.sin(rad) * steps
          );
          return undefined;
        }
        case 'turn_right':
          actor.direction = normalizeDirection(actor.direction + toScratchNumber(arg(0)));
          return undefined;
        case 'turn_left':
          actor.direction = normalizeDirection(actor.direction - toScratchNumber(arg(0)));
          return undefined;
        case 'point_in_direction':
          actor.direction = normalizeDirection(arg(0));
          return undefined;
        case 'point_towards': {
          const dest = String(arg(0));
          let tx = this.mouseX;
          let ty = this.mouseY;
          if (dest !== 'mouse' && dest !== '_mouse_') {
            const pt = this._resolveTargetPoint(dest);
            if (pt) {
              tx = pt.x;
              ty = pt.y;
            }
          }
          const dx = tx - actor.x;
          const dy = ty - actor.y;
          actor.direction = normalizeDirection((Math.atan2(dx, dy) * 180) / Math.PI);
          return undefined;
        }
        case 'goto':
          if (stmt.args.length === 1) {
            const pt = this._resolveTargetPoint(String(arg(0)));
            if (pt) this.moveActorTo(actor, pt.x, pt.y);
          } else {
            this.moveActorTo(actor, toScratchNumber(arg(0)), toScratchNumber(arg(1)));
          }
          return undefined;
        case 'goto_random':
          this.moveActorTo(actor, Math.floor(Math.random() * 440) - 220, Math.floor(Math.random() * 320) - 160);
          return undefined;
        case 'goto_mouse':
          this.moveActorTo(actor, this.mouseX, this.mouseY);
          return undefined;
        case 'set_x':
          this.moveActorTo(actor, toScratchNumber(arg(0)), actor.y);
          return undefined;
        case 'set_y':
          this.moveActorTo(actor, actor.x, toScratchNumber(arg(0)));
          return undefined;
        case 'change_x':
          this.moveActorTo(actor, actor.x + toScratchNumber(arg(0)), actor.y);
          return undefined;
        case 'change_y':
          this.moveActorTo(actor, actor.x, actor.y + toScratchNumber(arg(0)));
          return undefined;
        case 'if_on_edge_bounce': {
          const b = this._getActorWorldBounds(actor);
          const overLeft = -240 - b.left;
          const overRight = b.right - 240;
          const overBottom = -180 - b.bottom;
          const overTop = b.top - 180;
          const dirRad = (actor.direction * Math.PI) / 180;
          let dx = Math.sin(dirRad);
          let dy = Math.cos(dirRad);
          let bounced = false;
          if (overLeft >= 0 && overRight < 0) {
            if (dx < -1e-9) { dx = -dx; bounced = true; }
          } else if (overRight >= 0 && overLeft < 0) {
            if (dx > 1e-9) { dx = -dx; bounced = true; }
          }
          if (overBottom >= 0 && overTop < 0) {
            if (dy < -1e-9) { dy = -dy; bounced = true; }
          } else if (overTop >= 0 && overBottom < 0) {
            if (dy > 1e-9) { dy = -dy; bounced = true; }
          }
          if (bounced) {
            actor.direction = normalizeDirection((Math.atan2(dx, dy) * 180) / Math.PI);
          }
          const b2 = this._getActorWorldBounds(actor);
          if (b2.width <= 480) {
            if (b2.left < -240) actor.x += -240 - b2.left;
            else if (b2.right > 240) actor.x -= b2.right - 240;
          }
          if (b2.height <= 360) {
            if (b2.bottom < -180) actor.y += -180 - b2.bottom;
            else if (b2.top > 180) actor.y -= b2.top - 180;
          }
          return undefined;
        }
        case 'set_rotation_style':
          actor.rotationStyle = String(arg(0));
          return undefined;

        case 'pen_clear':
          this.penCtx.clearRect(0, 0, 480, 360);
          return undefined;
        case 'pen_stamp':
          this._drawActor(this.penCtx, { ...actor, visible: true, sayText: '' });
          return undefined;
        case 'pen_down':
          actor.penDown = true;
          if (this.penCtx) {
            const px = this.toCanvasX(actor.x);
            const py = this.toCanvasY(actor.y);
            if (typeof this.penCtx.arc === 'function') {
              this.penCtx.fillStyle = actor.penColor;
              this.penCtx.beginPath();
              this.penCtx.arc(px, py, Math.max(0.5, actor.penSize / 2), 0, Math.PI * 2);
              this.penCtx.fill();
            } else {
              this.penCtx.strokeStyle = actor.penColor;
              this.penCtx.lineWidth = actor.penSize;
              this.penCtx.lineCap = 'round';
              this.penCtx.beginPath();
              this.penCtx.moveTo(px, py);
              this.penCtx.lineTo(px, py);
              this.penCtx.stroke();
            }
          }
          return undefined;
        case 'pen_up':
          actor.penDown = false;
          return undefined;
        case 'set_pen_color': {
          const raw = arg(0);
          const rgba = this._parseColorToRgba(raw);
          if (rgba) {
            actor.penHsb = rgbToHsb(rgba[0], rgba[1], rgba[2], rgba[3]);
            this._syncPenColorFromHsb(actor);
          } else {
            actor.penColor = String(raw);
          }
          return undefined;
        }
        case 'set_pen_param': {
          const param = String(arg(0)).toLowerCase();
          const val = toScratchNumber(arg(1));
          if (!actor.penHsb) actor.penHsb = { h: 168, s: 100, v: 100, a: 1 };
          if (param === 'color') actor.penHsb.h = (((val % 100) + 100) % 100) * 3.6;
          else if (param === 'saturation') actor.penHsb.s = Math.max(0, Math.min(100, val));
          else if (param === 'brightness') actor.penHsb.v = Math.max(0, Math.min(100, val));
          else if (param === 'transparency') actor.penHsb.a = Math.max(0, Math.min(1, 1 - val / 100));
          this._syncPenColorFromHsb(actor);
          return undefined;
        }
        case 'change_pen_param': {
          const param = String(arg(0)).toLowerCase();
          const delta = toScratchNumber(arg(1));
          if (!actor.penHsb) actor.penHsb = { h: 168, s: 100, v: 100, a: 1 };
          if (param === 'color') actor.penHsb.h = (((actor.penHsb.h + delta * 3.6) % 360) + 360) % 360;
          else if (param === 'saturation') actor.penHsb.s = Math.max(0, Math.min(100, actor.penHsb.s + delta));
          else if (param === 'brightness') actor.penHsb.v = Math.max(0, Math.min(100, actor.penHsb.v + delta));
          else if (param === 'transparency') actor.penHsb.a = Math.max(0, Math.min(1, actor.penHsb.a - delta / 100));
          this._syncPenColorFromHsb(actor);
          return undefined;
        }
        case 'set_pen_size':
          actor.penSize = Math.max(1, Math.min(1200, toScratchNumber(arg(0))));
          return undefined;
        case 'change_pen_size':
          actor.penSize = Math.max(1, Math.min(1200, actor.penSize + toScratchNumber(arg(0))));
          return undefined;

        case 'show':
          actor.visible = true;
          return undefined;
        case 'hide':
          actor.visible = false;
          return undefined;
        case 'set_size':
          actor.size = this._clampActorSize(actor, arg(0));
          return undefined;
        case 'change_size':
          actor.size = this._clampActorSize(actor, actor.size + toScratchNumber(arg(0)));
          return undefined;
        case 'set_effect': {
          const eff = String(arg(0)).toLowerCase();
          const val = toScratchNumber(arg(1));
          if (!actor.effects) {
            actor.effects = { color: 0, ghost: 0, brightness: 0, fisheye: 0, whirl: 0, pixelate: 0, mosaic: 0 };
          }
          actor.effects[eff] = val;
          if (eff === 'color') actor.colorEffect = actor.effects.color;
          return undefined;
        }
        case 'change_effect': {
          const eff = String(arg(0)).toLowerCase();
          const delta = toScratchNumber(arg(1));
          if (!actor.effects) {
            actor.effects = { color: 0, ghost: 0, brightness: 0, fisheye: 0, whirl: 0, pixelate: 0, mosaic: 0 };
          }
          actor.effects[eff] = (Number(actor.effects[eff]) || 0) + delta;
          if (eff === 'color') actor.colorEffect = actor.effects.color;
          return undefined;
        }
        case 'clear_effects':
          actor.effects = { color: 0, ghost: 0, brightness: 0, fisheye: 0, whirl: 0, pixelate: 0, mosaic: 0 };
          actor.colorEffect = 0;
          return undefined;
        case 'go_to_layer': {
          if (actor.isStage) return undefined;
          const layer = String(arg(0)).toLowerCase();
          this._normalizeLayerOrders();
          const sprites = this._getSortedSprites().filter((a) => a !== actor);
          if (layer === 'back') sprites.unshift(actor);
          else sprites.push(actor);
          sprites.forEach((a, idx) => { a.layerOrder = idx + 1; });
          return undefined;
        }
        case 'change_layer': {
          if (actor.isStage) return undefined;
          const dir = String(arg(0)).toLowerCase();
          const delta = Math.round(toScratchNumber(arg(1))) || 0;
          this._normalizeLayerOrders();
          const sprites = this._getSortedSprites();
          const curIdx = sprites.indexOf(actor);
          if (curIdx >= 0) {
            sprites.splice(curIdx, 1);
            const targetIdx = Math.max(
              0,
              Math.min(sprites.length, dir === 'backward' ? curIdx - delta : curIdx + delta)
            );
            sprites.splice(targetIdx, 0, actor);
            sprites.forEach((a, idx) => { a.layerOrder = idx + 1; });
          }
          return undefined;
        }
        case 'switch_costume': {
          const cArg = arg(0);
          const cName = String(cArg);
          const costumes = actor.costumes || [];
          const idx = costumes.findIndex((c) => c.name === cName);
          if (idx >= 0) {
            actor.currentCostume = idx;
          } else if (costumes.length > 0) {
            const len = costumes.length;
            if (cName === 'next costume') {
              actor.currentCostume = (actor.currentCostume + 1) % len;
            } else if (cName === 'previous costume') {
              actor.currentCostume = (actor.currentCostume - 1 + len) % len;
            } else if (cName === 'random costume') {
              actor.currentCostume = Math.floor(Math.random() * len);
            } else if ((typeof cArg === 'number' && Number.isFinite(cArg)) || /^[+-]?\d+(?:\.\d+)?$/.test(cName.trim())) {
              const num = Math.round(Number(cArg));
              actor.currentCostume = (((num - 1) % len) + len) % len;
            }
          }
          return undefined;
        }
        case 'next_costume':
          if (actor.costumes && actor.costumes.length > 0) {
            actor.currentCostume = (actor.currentCostume + 1) % actor.costumes.length;
          }
          return undefined;
        case 'switch_backdrop':
          this._applySwitchBackdrop(arg(0));
          this.triggerBackdrop(this.currentBackdrop);
          return undefined;
        case 'next_backdrop': {
          const idx = (this.backdrops.indexOf(this.currentBackdrop) + 1) % this.backdrops.length;
          this.currentBackdrop = this.backdrops[idx];
          if (this.onBackdropChange) this.onBackdropChange(this.currentBackdrop);
          this.triggerBackdrop(this.currentBackdrop);
          return undefined;
        }
        case 'say':
        case 'think': {
          if (stmt.args.length >= 2) return '__ASYNC__';
          actor._sayToken = (actor._sayToken || 0) + 1;
          actor.sayType = stmt.name;
          actor.sayText = String(arg(0));
          actor.sayUntil = 0;
          return undefined;
        }

        case 'play_sound':
          this.playProjectSound(arg(0), actor).catch(() => {});
          return undefined;
        case 'stop_all_sounds':
          this._stopAllSounds();
          return undefined;
        case 'set_sound_effect': {
          const eff = String(arg(0)).toLowerCase();
          const val = toScratchNumber(arg(1));
          if (!actor.soundEffects) actor.soundEffects = { pitch: 0, pan: 0 };
          if (eff === 'pitch') actor.soundEffects.pitch = Math.max(-360, Math.min(360, val));
          else if (eff === 'pan') actor.soundEffects.pan = Math.max(-100, Math.min(100, val));
          else actor.soundEffects[eff] = val;
          return undefined;
        }
        case 'change_sound_effect': {
          const eff = String(arg(0)).toLowerCase();
          const delta = toScratchNumber(arg(1));
          if (!actor.soundEffects) actor.soundEffects = { pitch: 0, pan: 0 };
          const cur = Number(actor.soundEffects[eff]) || 0;
          if (eff === 'pitch') actor.soundEffects.pitch = Math.max(-360, Math.min(360, cur + delta));
          else if (eff === 'pan') actor.soundEffects.pan = Math.max(-100, Math.min(100, cur + delta));
          else actor.soundEffects[eff] = cur + delta;
          return undefined;
        }
        case 'clear_sound_effects':
          actor.soundEffects = { pitch: 0, pan: 0 };
          return undefined;
        case 'set_instrument':
          actor.instrument = Math.max(1, Math.min(21, Math.round(toScratchNumber(arg(0))) || 1));
          return undefined;
        case 'set_tempo':
          this._setTempo(arg(0));
          return undefined;
        case 'change_tempo':
          this._setTempo(this.musicTempo + toScratchNumber(arg(0)));
          return undefined;
        case 'set_voice': {
          const v = String(arg(0)).toUpperCase();
          if (['ALTO', 'TENOR', 'SQUEAK', 'GIANT', 'KITTEN'].includes(v)) this.ttsVoice = v;
          return undefined;
        }
        case 'set_language':
          this.ttsLang = String(arg(0)) || 'en';
          return undefined;
        case 'video_toggle':
          this._setVideoState(arg(0));
          return undefined;
        case 'set_video_transparency':
          this._setVideoTransparency(arg(0));
          return undefined;
        case 'wedo_motor_on':
          this._hwApplyWedoMotors(arg(0), (m) => { m.on = true; });
          return undefined;
        case 'wedo_motor_off':
          this._hwApplyWedoMotors(arg(0), (m) => { m.on = false; });
          return undefined;
        case 'wedo_set_motor_power': {
          const p = Math.max(0, Math.min(100, toScratchNumber(arg(1))));
          this._hwApplyWedoMotors(arg(0), (m) => { m.power = p; });
          return undefined;
        }
        case 'wedo_set_motor_direction': {
          const d = String(arg(1) || 'this way').trim().toLowerCase();
          this._hwApplyWedoMotors(arg(0), (m) => {
            m.dir = d === 'reverse' ? (m.dir === 'this way' ? 'that way' : 'this way') : d;
          });
          return undefined;
        }
        case 'wedo_set_light_color':
          this.hardwareState.wedo2.lightHue = ((toScratchNumber(arg(0)) % 100) + 100) % 100;
          return undefined;
        case 'microbit_display':
          this.hardwareState.microbit.matrix = String(arg(0) || '0000000000000000000000000');
          return undefined;
        case 'microbit_display_text':
          this.hardwareState.microbit.text = String(arg(0) === undefined ? '' : arg(0));
          return undefined;
        case 'microbit_clear_display':
          this.hardwareState.microbit.matrix = '0000000000000000000000000';
          this.hardwareState.microbit.text = '';
          return undefined;
        case 'ev3_set_motor_power': {
          const port = this._normEv3MotorPort(arg(0));
          if (this.hardwareState.ev3.motors[port]) {
            this.hardwareState.ev3.motors[port].power = Math.max(-100, Math.min(100, toScratchNumber(arg(1))));
          }
          return undefined;
        }
        case 'boost_motor_on':
          this._hwApplyBoostMotors(arg(0), (m) => { m.on = true; });
          return undefined;
        case 'boost_motor_off':
          this._hwApplyBoostMotors(arg(0), (m) => { m.on = false; });
          return undefined;
        case 'boost_set_motor_speed': {
          const s = Math.max(-100, Math.min(100, toScratchNumber(arg(1))));
          this._hwApplyBoostMotors(arg(0), (m) => { m.speed = s; });
          return undefined;
        }
        case 'boost_set_motor_direction': {
          const d = String(arg(1) || 'this way').trim().toLowerCase();
          this._hwApplyBoostMotors(arg(0), (m) => {
            m.dir = d === 'reverse' ? (m.dir === 'this way' ? 'that way' : 'this way') : d;
          });
          return undefined;
        }
        case 'boost_set_light_color':
          this.hardwareState.boost.lightHue = ((toScratchNumber(arg(0)) % 100) + 100) % 100;
          return undefined;
        case 'set_volume':
          actor.volume = Math.max(0, Math.min(100, toScratchNumber(arg(0))));
          return undefined;
        case 'change_volume':
          actor.volume = Math.max(0, Math.min(100, actor.volume + toScratchNumber(arg(0))));
          return undefined;

        case 'broadcast':
          this.triggerBroadcast(String(arg(0)));
          return undefined;
        case 'create_clone': {
          const cloneCount = this.actors.filter((a) => a.isClone).length;
          if (cloneCount >= 300) return undefined;
          const targetName = stmt.args.length > 0 ? String(arg(0)) : 'myself';
          const src =
            targetName === 'myself' || targetName === '_myself_'
              ? actor
              : this.actors.find((a) => !a.isClone && a.name === targetName) ||
                this.actors.find((a) => a.name === targetName) ||
                null;
          if (!src || src.isStage) return undefined;
          const cloneLocalVars = Object.assign(Object.create(null), src.localVars || {});
          const cloneLocalLists = Object.create(null);
          for (const [k, v] of Object.entries(src.localLists || {})) {
            cloneLocalLists[k] = Array.isArray(v) ? [...v] : [];
          }
          const clone = {
            ...src,
            localVars: cloneLocalVars,
            localLists: cloneLocalLists,
            effects: {
              color: 0,
              ghost: 0,
              brightness: 0,
              fisheye: 0,
              whirl: 0,
              pixelate: 0,
              mosaic: 0,
              ...(src.effects || {})
            },
            soundEffects: { pitch: 0, pan: 0, ...(src.soundEffects || {}) },
            penHsb: { h: 168, s: 100, v: 100, a: 1, ...(src.penHsb || {}) },
            _sanitizedLocalVars: new Map(src._sanitizedLocalVars || []),
            layerOrder: src.layerOrder,
            draggable: !!src.draggable,
            _scriptGen: 0,
            isClone: true,
            sayText: '',
            sayUntil: 0,
            _deleted: false
          };
          const srcIdx = this.actors.indexOf(src);
          if (srcIdx >= 0) {
            this.actors.splice(srcIdx, 0, clone);
          } else {
            this.actors.push(clone);
          }
          this._normalizeLayerOrders();
          this._triggerHandlersOnActor(clone, 'when_cloned', null, myRunId);
          return undefined;
        }
        case 'delete_this_clone':
          if (actor.isClone) {
            actor._deleted = true;
            if (this._draggingActor === actor) this._draggingActor = null;
            const idx = this.actors.indexOf(actor);
            if (idx >= 0) this.actors.splice(idx, 1);
            return 'RETURN_SCRIPT';
          }
          return undefined;
        case 'reset_timer':
          this.startTime = Date.now();
          return undefined;
        case 'set_drag_mode':
          actor.draggable = String(arg(0)) === 'draggable';
          return undefined;
        case 'local_list': {
          const listName = String(arg(0));
          this._getListContainer(actor, listName, true, true);
          return undefined;
        }
        case 'list_add':
        case 'local_list_add': {
          const forceLocal = stmt.name.startsWith('local_');
          const listName = String(arg(0));
          const container = this._getListContainer(actor, listName, forceLocal, true);
          container[listName].push(arg(1));
          return undefined;
        }
        case 'list_delete':
        case 'local_list_delete': {
          const forceLocal = stmt.name.startsWith('local_');
          const listName = String(arg(0));
          const container = this._getListContainer(actor, listName, forceLocal, false);
          this._listDelete(container, listName, arg(1));
          return undefined;
        }
        case 'list_clear':
        case 'local_list_clear': {
          const forceLocal = stmt.name.startsWith('local_');
          const listName = String(arg(0));
          const container = this._getListContainer(actor, listName, forceLocal, true);
          container[listName] = [];
          return undefined;
        }
        case 'list_insert':
        case 'local_list_insert': {
          const forceLocal = stmt.name.startsWith('local_');
          const listName = String(arg(0));
          const container = this._getListContainer(actor, listName, forceLocal, true);
          this._listInsert(container[listName], arg(1), arg(2));
          return undefined;
        }
        case 'list_replace':
        case 'local_list_replace': {
          const forceLocal = stmt.name.startsWith('local_');
          const listName = String(arg(0));
          const container = this._getListContainer(actor, listName, forceLocal, false);
          this._listReplace(container[listName], arg(1), arg(2));
          return undefined;
        }
        case 'show_variable':
        case 'show_list': {
          const arg0 = stmt.args && stmt.args[0];
          const rawName = arg0 && arg0.type === 'Var' ? String(arg0.name) : String(arg(0));
          const mName =
            stmt.name === 'show_variable'
              ? this._resolveVarAccess(rawName, false, actor, localScope, true).name
              : rawName;
          this.hiddenMonitors.delete(mName);
          this.visibleMonitors.add(mName);
          return undefined;
        }
        case 'hide_variable':
        case 'hide_list': {
          const arg0 = stmt.args && stmt.args[0];
          const rawName = arg0 && arg0.type === 'Var' ? String(arg0.name) : String(arg(0));
          const mName =
            stmt.name === 'hide_variable'
              ? this._resolveVarAccess(rawName, false, actor, localScope, true).name
              : rawName;
          this.hiddenMonitors.add(mName);
          this.visibleMonitors.delete(mName);
          return undefined;
        }
        case 'stop': {
          const opt = stmt.args.length > 0 ? String(arg(0)) : 'all';
          if (opt === 'this script') {
            return 'RETURN_SCRIPT';
          }
          if (opt === 'other scripts in sprite' || opt === 'other scripts in stage') {
            actor._scriptGen = (actor._scriptGen || 0) + 1;
            if (scriptCtx) scriptCtx.gen = actor._scriptGen;
            if (this.pendingAskResolver && this._pendingAskScriptCtx && this._pendingAskScriptCtx.isStopped()) {
              this.pendingAskResolver('');
              this.pendingAskResolver = null;
              this._pendingAskScriptCtx = null;
              if (this.onAsk) this.onAsk(null);
            }
            return undefined;
          }
          this.isRunning = false;
          this.runId++;
          this._stopAllSounds();
          this._stopMic();
          this._stopVideo();
          this._videoState = 'off';
          this._videoExplicitlyOff = false;
          this._disconnectAllHardware();
          this._cancelSpeech();
          this._clearGreaterThanWatcher();
          if (this.pendingAskResolver) {
            this.pendingAskResolver('');
            this.pendingAskResolver = null;
          }
          this._pendingAskScriptCtx = null;
          if (this.onAsk) this.onAsk(null);
          for (const a of this.actors) a.sayText = '';
          return 'RETURN_SCRIPT';
        }
        default:
          return '__ASYNC__';
      }
    }

    async execCall(stmt, myRunId, actor = this.sprite, localScope = {}, warpMode = false, scriptCtx = null) {
      if (!scriptCtx) scriptCtx = this._createScriptCtx(actor, myRunId);
      const arg = (i) => this.evalExpr(stmt.args[i], actor, localScope);

      if (actor.procedures && actor.procedures[stmt.name]) {
        const proc = actor.procedures[stmt.name];
        const childScope = { ...localScope };
        proc.params.forEach((pName, idx) => {
          const v = arg(idx);
          childScope[pName] = proc.paramTypes && proc.paramTypes[idx] === 'bool' ? this._toBoolean(v) : v;
        });
        const isWarp = Boolean(warpMode || proc.warp);
        if (isWarp && this._canRunSync(proc.body, actor)) {
          const res = this._execBlockSync(proc.body, myRunId, actor, childScope, scriptCtx, Date.now() + 1500);
          if (!warpMode && proc.warp) {
            this.render();
            this._emitTelemetry(actor);
          }
          if (res === 'RETURN_SCRIPT') return 'RETURN_SCRIPT';
          return;
        }
        const res = await this.execBlock(proc.body, myRunId, actor, childScope, isWarp, scriptCtx);
        if (!warpMode && proc.warp) {
          this.render();
          this._emitTelemetry(actor);
        }
        if (res === 'RETURN_SCRIPT') return 'RETURN_SCRIPT';
        return;
      }

      const syncHandled = this._execSyncPrimitive(stmt, myRunId, actor, localScope, scriptCtx, arg);
      if (syncHandled !== '__ASYNC__') {
        return syncHandled;
      }

      switch (stmt.name) {
        case 'glide': {
          const secs = Math.max(0, toScratchNumber(arg(0)));
          if (stmt.args.length === 2) {
            const pt = this._resolveTargetPoint(String(arg(1)));
            const targetX = pt ? pt.x : actor.x;
            const targetY = pt ? pt.y : actor.y;
            const ok = await this._glideToCoords(actor, secs, targetX, targetY, warpMode, scriptCtx);
            if (!ok) return 'RETURN_SCRIPT';
          } else {
            const ok = await this._glideToCoords(actor, secs, toScratchNumber(arg(1)), toScratchNumber(arg(2)), warpMode, scriptCtx);
            if (!ok) return 'RETURN_SCRIPT';
          }
          break;
        }
        case 'glide_to': {
          const secs = Math.max(0, toScratchNumber(arg(0)));
          const pt = this._resolveTargetPoint(String(arg(1)));
          const targetX = pt ? pt.x : actor.x;
          const targetY = pt ? pt.y : actor.y;
          const ok = await this._glideToCoords(actor, secs, targetX, targetY, warpMode, scriptCtx);
          if (!ok) return 'RETURN_SCRIPT';
          break;
        }
        case 'switch_backdrop_and_wait': {
          this._applySwitchBackdrop(arg(0));
          await this.triggerBackdrop(this.currentBackdrop);
          if (scriptCtx.isStopped()) return 'RETURN_SCRIPT';
          break;
        }
        case 'say':
        case 'think': {
          const token = (actor._sayToken = (actor._sayToken || 0) + 1);
          actor.sayType = stmt.name;
          actor.sayText = String(arg(0));
          const sec = Math.max(0, toScratchNumber(arg(1)));
          actor.sayUntil = Date.now() + sec * 1000;
          if (!warpMode) this.render();
          const ok = await this._sleepCancellable(sec * 1000, scriptCtx);
          if (actor._sayToken === token && this.runId === myRunId && !actor._deleted) {
            actor.sayText = '';
          }
          if (!ok) return 'RETURN_SCRIPT';
          break;
        }
        case 'play_sound_until_done':
          await this.playProjectSound(arg(0), actor);
          if (scriptCtx.isStopped()) return 'RETURN_SCRIPT';
          break;
        case 'play_drum': {
          this._playDrumSynth(arg(0), actor);
          const ok = await this._sleepCancellable(this._beatsToMs(arg(1)), scriptCtx);
          if (!ok) return 'RETURN_SCRIPT';
          break;
        }
        case 'rest': {
          const ok = await this._sleepCancellable(this._beatsToMs(arg(0)), scriptCtx);
          if (!ok) return 'RETURN_SCRIPT';
          break;
        }
        case 'play_note': {
          const ms = this._beatsToMs(arg(1));
          this._playNoteSynth(arg(0), ms / 1000, actor);
          const ok = await this._sleepCancellable(ms, scriptCtx);
          if (!ok) return 'RETURN_SCRIPT';
          break;
        }
        case 'speak':
          await this._speak(arg(0), scriptCtx);
          if (scriptCtx.isStopped()) return 'RETURN_SCRIPT';
          break;
        case 'wedo_motor_on_for': {
          const motorId = arg(0);
          const ms = Math.max(0, toScratchNumber(arg(1)) * 1000);
          this._hwApplyWedoMotors(motorId, (m) => { m.on = true; });
          const ok = await this._sleepCancellable(ms, scriptCtx);
          this._hwApplyWedoMotors(motorId, (m) => { m.on = false; });
          if (!ok) return 'RETURN_SCRIPT';
          break;
        }
        case 'ev3_motor_clockwise':
        case 'ev3_motor_counter_clockwise': {
          const port = this._normEv3MotorPort(arg(0));
          const secs = Math.max(0, toScratchNumber(arg(1)));
          const ok = await this._sleepCancellable(secs * 1000, scriptCtx);
          if (!ok) return 'RETURN_SCRIPT';
          if (this.hardwareState.ev3.motors[port]) {
            const sign = stmt.name === 'ev3_motor_clockwise' ? 1 : -1;
            this.hardwareState.ev3.motors[port].position += Math.round(sign * secs * 360 * (this.hardwareState.ev3.motors[port].power / 100));
          }
          break;
        }
        case 'ev3_beep': {
          const note = arg(0);
          const secs = Math.max(0, toScratchNumber(arg(1)));
          this._playNoteSynth(note, secs, actor);
          const ok = await this._sleepCancellable(secs * 1000, scriptCtx);
          if (!ok) return 'RETURN_SCRIPT';
          break;
        }
        case 'boost_motor_on_for': {
          const motorId = arg(0);
          const ms = Math.max(0, toScratchNumber(arg(1)) * 1000);
          this._hwApplyBoostMotors(motorId, (m) => { m.on = true; });
          const ok = await this._sleepCancellable(ms, scriptCtx);
          this._hwApplyBoostMotors(motorId, (m) => { m.on = false; });
          if (!ok) return 'RETURN_SCRIPT';
          break;
        }
        case 'boost_motor_on_for_rotation': {
          const motorId = arg(0);
          const rot = toScratchNumber(arg(1));
          const ms = Math.max(0, Math.abs(rot) * 500);
          this._hwApplyBoostMotors(motorId, (m) => { m.on = true; });
          const ok = await this._sleepCancellable(ms, scriptCtx);
          this._hwApplyBoostMotors(motorId, (m) => {
            m.on = false;
            const sign = m.dir === 'that way' ? -1 : 1;
            m.position += Math.round(sign * rot * 360);
          });
          if (!ok) return 'RETURN_SCRIPT';
          break;
        }
        case 'wait': {
          const ok = await this._sleepCancellable(Math.max(0, toScratchNumber(arg(0)) * 1000), scriptCtx);
          if (!ok) return 'RETURN_SCRIPT';
          break;
        }
        case 'wait_until':
          while (!scriptCtx.isStopped() && !this._toBoolean(this.evalExpr(stmt.args[0], actor, localScope))) {
            await this.sleep(16);
          }
          if (scriptCtx.isStopped()) return 'RETURN_SCRIPT';
          break;
        case 'broadcast_and_wait':
          await this.triggerBroadcast(String(arg(0)));
          if (scriptCtx.isStopped()) return 'RETURN_SCRIPT';
          break;
        case 'ask': {
          const question = String(arg(0));
          actor.sayType = 'say';
          actor.sayText = question;
          actor.sayUntil = 0;
          this.render();
          if (this.onAsk) {
            const ans = await new Promise((resolve) => {
              this.pendingAskResolver = resolve;
              this._pendingAskScriptCtx = scriptCtx;
              this.onAsk(question, (submittedVal) => {
                this.pendingAskResolver = null;
                this._pendingAskScriptCtx = null;
                resolve(submittedVal);
              });
            });
            this.answerValue = String(ans || '');
          }
          if (this.runId === myRunId && !actor._deleted) actor.sayText = '';
          if (scriptCtx.isStopped()) return 'RETURN_SCRIPT';
          break;
        }
      }
    }
  }

  StagePreview.toScratchNumber = toScratchNumber;
  StagePreview.isScratchInt = isScratchInt;
  StagePreview.scratchRandom = scratchRandom;
  StagePreview.scratchMod = scratchMod;
  StagePreview.scratchTrig = scratchTrig;
  StagePreview.hsbToCssRgba = hsbToCssRgba;
  StagePreview.rgbToHsb = rgbToHsb;
  StagePreview.normalizeDirection = normalizeDirection;
  StagePreview.parseSvgViewBoxDims = parseSvgViewBoxDims;
  StagePreview.getCostumeMetrics = getCostumeMetrics;
  StagePreview.computeFencedPos = computeFencedPos;
  StagePreview.computeActorBounds = computeActorBounds;
  StagePreview.applyPixelWarp = applyPixelWarp;
  StagePreview.computeRmsLoudness = computeRmsLoudness;
  StagePreview.computeVideoMotion = computeVideoMotion;
  StagePreview.normalizeMakeyRuntimeKey = normalizeMakeyRuntimeKey;
  StagePreview.matchMakeySequence = matchMakeySequence;
  StagePreview.HARDWARE_BLE_PROFILES = HARDWARE_BLE_PROFILES;
  StagePreview.createDefaultHardwareState = createDefaultHardwareState;
  StagePreview.layoutMonitors = layoutMonitors;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
      StagePreview,
      toScratchNumber,
      isScratchInt,
      scratchRandom,
      scratchMod,
      scratchTrig,
      hsbToCssRgba,
      rgbToHsb,
      normalizeDirection,
      parseSvgViewBoxDims,
      getCostumeMetrics,
      computeFencedPos,
      computeActorBounds,
      applyPixelWarp,
      computeRmsLoudness,
      computeVideoMotion,
      normalizeMakeyRuntimeKey,
      matchMakeySequence,
      HARDWARE_BLE_PROFILES,
      createDefaultHardwareState,
      layoutMonitors
    };
  } else {
    global.StagePreview = StagePreview;
  }
})(typeof window !== 'undefined' ? window : globalThis);
