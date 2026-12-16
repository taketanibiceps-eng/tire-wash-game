// VR版の、写真に近い質感の絵。その場で計算して作る（画像ファイルは使わない）。
// 高さのむらを1つ作り、そこから色と、でこぼこの向き（法線の絵）の両方を作るので、陰影と模様が合う。
// どれも上下左右がつながる絵。

import * as THREE from '../vendor/three.module.min.js';

function lattice(n, seed) {
  let s = (seed * 7919 + 13) % 2147483647;
  const g = new Float32Array(n * n);
  for (let i = 0; i < g.length; i++) { s = (s * 16807) % 2147483647; g[i] = s / 2147483647; }
  return g;
}

// つながるむら。cells：1枚の中の、むらの数（はじめの大きさ）、oct：重ねる数
export function tileNoise(size, cells, oct, seed, gain = 0.5) {
  const out = new Float32Array(size * size);
  let amp = 1; let sum = 0;
  for (let o = 0; o < oct; o++) {
    const n = cells << o;
    if (n > size) break;
    const g = lattice(n, seed + o * 31);
    const ix = new Int32Array(size); const fx = new Float32Array(size);
    for (let i = 0; i < size; i++) { const p = (i * n) / size; ix[i] = Math.floor(p); const t = p - ix[i]; fx[i] = t * t * (3 - 2 * t); }
    for (let y = 0; y < size; y++) {
      const y0 = ix[y] * n; const y1 = ((ix[y] + 1) % n) * n; const v = fx[y];
      for (let x = 0; x < size; x++) {
        const x0 = ix[x]; const x1 = (x0 + 1) % n; const u = fx[x];
        const a = g[y0 + x0] + (g[y0 + x1] - g[y0 + x0]) * u;
        const b = g[y1 + x0] + (g[y1 + x1] - g[y1 + x0]) * u;
        out[y * size + x] += (a + (b - a) * v) * amp;
      }
    }
    sum += amp; amp *= gain;
  }
  for (let i = 0; i < out.length; i++) out[i] /= sum;
  return out;
}

// 小石・粒：高さの絵に、丸い粒を足す。戻りは、粒のある所（0〜1）
function stones(h, size, count, rMin, rMax, lift, seed) {
  const mask = new Float32Array(size * size);
  let s = seed * 4001 + 7;
  const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  for (let k = 0; k < count; k++) {
    const cx = rnd() * size; const cy = rnd() * size; const r = rMin + (rMax - rMin) * rnd() ** 2; const q = 0.65 + rnd() * 0.35; const tone = 0.4 + rnd() * 0.6;
    for (let y = Math.floor(cy - r); y <= cy + r; y++) {
      for (let x = Math.floor(cx - r); x <= cx + r; x++) {
        const d = Math.hypot(x - cx, (y - cy) / q) / r;
        if (d >= 1) continue;
        const i = ((y + size) % size) * size + ((x + size) % size);
        h[i] += lift * Math.sqrt(1 - d * d); mask[i] = Math.max(mask[i], tone);
      }
    }
  }
  return mask;
}

function texture(data, size, srgb) {
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = 4;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

// 高さ → でこぼこの向き。strength が大きいほど、はっきりする。粗さを青の代わりには入れない（別の絵にする）
function normalFrom(h, size, strength) {
  const d = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      const dx = (h[y * size + ((x + 1) % size)] - h[y * size + ((x + size - 1) % size)]) * strength;
      const dy = (h[((y + 1) % size) * size + x] - h[((y + size - 1) % size) * size + x]) * strength;
      const l = Math.hypot(dx, dy, 1);
      d[i * 4] = 127.5 - (127.5 * dx) / l; d[i * 4 + 1] = 127.5 - (127.5 * dy) / l; d[i * 4 + 2] = 127.5 + 127.5 / l; d[i * 4 + 3] = 255;
    }
  }
  return texture(d, size, false);
}

const clamp = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const mix = (a, b, t) => a + (b - a) * t;
const ramp = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };

function colorMap(size, fn) {
  const d = new Uint8Array(size * size * 4);
  const c = [0, 0, 0, 1];
  for (let i = 0; i < size * size; i++) {
    c[3] = 1; fn(i, c);
    d[i * 4] = clamp(c[0]) * 255; d[i * 4 + 1] = clamp(c[1]) * 255; d[i * 4 + 2] = clamp(c[2]) * 255; d[i * 4 + 3] = clamp(c[3]) * 255;
  }
  return d;
}
const set = (c, r, g, b) => { c[0] = r / 255; c[1] = g / 255; c[2] = b / 255; };
const shade = (c, k) => { c[0] *= k; c[1] *= k; c[2] *= k; };
const blend = (c, r, g, b, t) => { c[0] = mix(c[0], r / 255, t); c[1] = mix(c[1], g / 255, t); c[2] = mix(c[2], b / 255, t); };

const cache = new Map();
const once = (name, make) => () => { if (!cache.has(name)) cache.set(name, make()); return cache.get(name); };

// 泥。アルファに高さを入れる（洗うと、低い所から先にはがれる）
export const mudSet = once('mud', () => {
  const S = 512;
  const big = tileNoise(S, 4, 6, 3, 0.55); const fine = tileNoise(S, 32, 4, 9, 0.6); const tone = tileNoise(S, 3, 3, 21);
  const h = new Float32Array(S * S);
  for (let i = 0; i < h.length; i++) h[i] = big[i] * 0.75 + fine[i] * 0.25;
  const st = stones(h, S, 260, 2, 8, 0.10, 5);
  let lo = 1e9; let hi = -1e9;
  for (const v of h) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
  const data = colorMap(S, (i, c) => {
    const k = (h[i] - lo) / (hi - lo);
    set(c, 119, 97, 71);               // 実際の洗い場の泥（灰色がかったベージュ）に寄せた色
    blend(c, 160, 139, 109, ramp(0.45, 0.8, k) * 0.8);          // 出っ張りは乾いて白っぽい
    blend(c, 79, 62, 44, ramp(0.5, 0.15, k) * 0.85);            // くぼみは湿って暗い
    blend(c, 132, 100, 68, ramp(0.5, 0.7, tone[i]) * 0.4);
    if (st[i]) blend(c, 120 * (0.6 + st[i] * 0.5), 112 * (0.6 + st[i] * 0.5), 100 * (0.6 + st[i] * 0.5), 0.5);
    shade(c, 0.86 + fine[i] * 0.28);
    c[3] = ramp(0.12, 0.88, k);
  });
  return { map: texture(data, S, true), normalMap: normalFrom(h, S, 9) };
});

// 土の地面（わだち・小石・踏み固めたむら）
export const soilSet = once('soil', () => {
  const S = 512;
  const big = tileNoise(S, 3, 7, 41, 0.55); const fine = tileNoise(S, 48, 3, 43, 0.6); const tone = tileNoise(S, 2, 4, 47);
  const h = new Float32Array(S * S);
  for (let i = 0; i < h.length; i++) h[i] = big[i] * 0.7 + fine[i] * 0.3;
  const st = stones(h, S, 520, 1.2, 6, 0.12, 11);
  const data = colorMap(S, (i, c) => {
    set(c, 139, 112, 80);
    blend(c, 101, 78, 54, ramp(0.56, 0.36, big[i]) * 0.8);
    blend(c, 163, 138, 103, ramp(0.54, 0.68, big[i]) * 0.6);
    blend(c, 118, 88, 58, ramp(0.45, 0.65, tone[i]) * 0.45);
    if (st[i]) blend(c, 150 * (0.5 + st[i] * 0.5), 142 * (0.5 + st[i] * 0.5), 130 * (0.5 + st[i] * 0.5), 0.7);
    shade(c, 0.82 + fine[i] * 0.34);
  });
  return { map: texture(data, S, true), normalMap: normalFrom(h, S, 6) };
});

// 敷鉄板の上面：さび・すり傷・こびりついた泥・ぬれた所。粗さの絵つき（緑＝粗さ、青＝金属らしさ）
// clean：洗浄場の鉄板。泥の膜が無く、さびも薄い（洗う前の床は、きれいに見えるように）
const makePlate = (clean) => () => {
  const S = 512;
  const rust = tileNoise(S, 4, 6, 61, 0.6); const fine = tileNoise(S, 64, 3, 63, 0.6); const film = tileNoise(S, 3, 5, 67, 0.55); const wet = tileNoise(S, 2, 4, 71, 0.5);
  const scratch = new Float32Array(S * S);
  let s = 991; const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  for (let k = 0; k < 90; k++) {                                // 重機・車のすり傷（だいたい同じ向き）
    let x = rnd() * S; let y = rnd() * S; const a = (rnd() - 0.5) * 0.5; const n = 30 + rnd() * 160; const v = 0.3 + rnd() * 0.6;
    for (let j = 0; j < n; j++) { x += Math.cos(a); y += Math.sin(a); const i = ((Math.floor(y) % S + S) % S) * S + ((Math.floor(x) % S + S) % S); scratch[i] = Math.max(scratch[i], v * (1 - Math.abs(j / n - 0.5))); }
  }
  const h = new Float32Array(S * S);
  for (let i = 0; i < h.length; i++) h[i] = rust[i] * 0.35 + fine[i] * 0.12 + ramp(0.5, 0.62, film[i]) * 0.10 - scratch[i] * 0.05;
  const rough = new Uint8Array(S * S * 4);
  const data = colorMap(S, (i, c) => {
    set(c, 122, 114, 104);                                          // 黒皮のすれた鋼
    const r = ramp(0.46, 0.62, rust[i]) * (clean ? 0.22 : 1);
    blend(c, 116, 88, 66, r * 0.6); blend(c, 88, 66, 52, ramp(0.6, 0.74, rust[i]) * (clean ? 0.08 : 0.5));
    blend(c, 158, 154, 148, scratch[i] * (1 - r) * 0.55);
    const m = clean ? 0 : ramp(0.5, 0.64, film[i]);
    blend(c, 118, 94, 68, m * 0.65);                             // 乾いた泥の膜
    shade(c, 0.84 + fine[i] * 0.32);
    const w = ramp(0.54, 0.68, wet[i]) * (clean ? 0.5 : 1);
    shade(c, 1 - w * 0.22);
    rough[i * 4] = 255; rough[i * 4 + 1] = 255 * mix(mix(0.62, 0.92, Math.max(r, m)), 0.3, w); rough[i * 4 + 2] = 255 * mix(0.16 * (1 - Math.max(r, m)), 0.0, w); rough[i * 4 + 3] = 255;
  });
  return { map: texture(data, S, true), normalMap: normalFrom(h, S, 5), roughnessMap: texture(rough, S, false) };
};
export const plateSet = once('plate', makePlate(false));
export const cleanPlateSet = once('cleanPlate', makePlate(true));

// コンクリート（排水溝のふち・歩道）
export const concreteSet = once('concrete', () => {
  const S = 256;
  const big = tileNoise(S, 3, 6, 81, 0.5); const fine = tileNoise(S, 64, 2, 83, 0.6); const stain = tileNoise(S, 2, 5, 87, 0.6);
  const h = new Float32Array(S * S);
  for (let i = 0; i < h.length; i++) h[i] = big[i] * 0.3 + fine[i] * 0.25;
  const pit = stones(h, S, 130, 0.8, 2.6, -0.16, 17);
  const data = colorMap(S, (i, c) => {
    set(c, 152, 149, 142);
    blend(c, 120, 116, 108, ramp(0.5, 0.7, stain[i]) * 0.6); blend(c, 112, 92, 70, ramp(0.58, 0.75, big[i]) * 0.45);
    if (pit[i]) shade(c, 0.72);
    shade(c, 0.86 + fine[i] * 0.28);
  });
  return { map: texture(data, S, true), normalMap: normalFrom(h, S, 5) };
});

// アスファルト
export const asphaltSet = once('asphalt', () => {
  const S = 512;
  const big = tileNoise(S, 2, 5, 91, 0.5); const fine = tileNoise(S, 128, 2, 93, 0.6);
  const h = new Float32Array(S * S);
  for (let i = 0; i < h.length; i++) h[i] = fine[i] * 0.35;
  const st = stones(h, S, 5200, 1.2, 3.4, 0.16, 23);
  const data = colorMap(S, (i, c) => {
    set(c, 62, 63, 65);
    if (st[i]) blend(c, 112 * (0.5 + st[i] * 0.6), 111 * (0.5 + st[i] * 0.6), 108 * (0.5 + st[i] * 0.6), 0.55);
    blend(c, 92, 84, 74, ramp(0.5, 0.75, big[i]) * 0.35);
    shade(c, 0.8 + fine[i] * 0.4);
  });
  return { map: texture(data, S, true), normalMap: normalFrom(h, S, 4) };
});

// 布の織り目（誘導員・運転手の服）。色は付けず、でこぼこと明るさのむらだけ
export const clothSet = once('cloth', () => {
  const S = 128;
  const h = new Float32Array(S * S); const n = tileNoise(S, 8, 3, 101, 0.5);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) h[y * S + x] = 0.5 + 0.22 * Math.sin(((x + y) / S) * Math.PI * 2 * 16) + 0.10 * Math.sin(((x - y) / S) * Math.PI * 2 * 32) + n[y * S + x] * 0.25;
  const data = colorMap(S, (i, c) => { const v = 208 + h[i] * 46; set(c, v, v, v); });
  return { map: texture(data, S, true), normalMap: normalFrom(h, S, 2.2) };
});
// 手袋の編み目（誘導員）
export const knitSet = once('knit', () => {
  const S = 128;
  const h = new Float32Array(S * S); const n = tileNoise(S, 8, 3, 103, 0.5);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = (x / S) * 12; const row = (y / S) * 16; const cu = Math.abs((u % 1) - 0.5) * 2;
    const v = Math.sin((row + cu * 0.55) * Math.PI * 2);
    h[y * S + x] = 0.45 * (1 - cu * cu) + 0.2 * v + n[y * S + x] * 0.25;
  }
  const dirt = tileNoise(S, 2, 4, 107, 0.5);
  const data = colorMap(S, (i, c) => { const v = 196 + h[i] * 60; set(c, v, v, v * 0.97); blend(c, 150, 122, 90, ramp(0.5, 0.75, dirt[i]) * 0.5); });
  return { map: texture(data, S, true), normalMap: normalFrom(h, S, 3) };
});
// 厚手のゴム手袋：すべり止めの細かいざらつき。色は点ごとの塗りで付ける
export const rubberSet = once('rubber', () => {
  const S = 128;
  const h = tileNoise(S, 24, 3, 109, 0.6); const n = tileNoise(S, 4, 4, 113, 0.55);
  const data = colorMap(S, (i, c) => { const v = 190 + h[i] * 40 + n[i] * 40; set(c, v, v, v); });
  return { map: texture(data, S, true), normalMap: normalFrom(h, S, 2.4) };
});
// カッパ：つるっとした生地の、ごく細かい目と、くたびれた細い折れじわ
export const rainSet = once('rain', () => {
  const S = 256;
  const a = tileNoise(S, 4, 4, 127, 0.5); const b = tileNoise(S, 5, 4, 131, 0.5); const h = new Float32Array(S * S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const i = y * S + x; const line = 1 - Math.min(1, Math.abs(a[i] - 0.5) * 14); const line2 = 1 - Math.min(1, Math.abs(b[i] - 0.5) * 18);
    h[i] = line * 0.5 + line2 * 0.35 + 0.05 * Math.sin((x / S) * Math.PI * 2 * 64) * Math.sin((y / S) * Math.PI * 2 * 64);
  }
  const data = colorMap(S, (i, c) => { const v = 205 + h[i] * 40; set(c, v, v, v); });
  return { map: texture(data, S, true), normalMap: normalFrom(h, S, 1.6) };
});
