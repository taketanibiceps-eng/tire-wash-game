// VR版：建物の外壁の絵。その場で描く（画像ファイルは使わない。名前・マークは入れない）。
// 1枚の絵に、窓4つ×4階ぶんを描き、壁の大きさに合わせてくり返して貼る。窓ごとにカーテンや映り込みを変える。
import * as THREE from '../vendor/three.module.min.js';

const cache = new Map();
const once = (name, make) => () => { if (!cache.has(name)) cache.set(name, make()); return cache.get(name); };

function rng(seed) { let s = seed * 7919 + 13; return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; }

// px：1辺の点の数、draw(ctx, S, rnd)。上下左右にくり返す
function canvasTexture(px, seed, draw) {
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = px;
  const ctx = canvas.getContext('2d'); draw(ctx, px, rng(seed));
  const t = new THREE.CanvasTexture(canvas);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

const gray = (v, a = 1) => `rgba(${v},${v},${v},${a})`;

// 壁のむらと、上からたれた汚れ
function grime(ctx, S, rnd, k = 1) {
  for (let i = 0; i < 90; i++) {
    const x = rnd() * S; const y = rnd() * S; const r = 30 + rnd() * 130;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r); const v = rnd() < 0.6 ? 60 : 255;
    g.addColorStop(0, gray(v, 0.05 * k)); g.addColorStop(1, gray(v, 0));
    ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
}
function drip(ctx, x, y, w, h, rnd, a = 0.2) {
  for (let i = 0; i < 5; i++) {
    const dx = x + rnd() * w; const len = h * (0.35 + rnd() * 0.65); const g = ctx.createLinearGradient(0, y, 0, y + len);
    g.addColorStop(0, `rgba(52,46,38,${a})`); g.addColorStop(1, 'rgba(52,46,38,0)');
    ctx.fillStyle = g; ctx.fillRect(dx, y, 2 + rnd() * 5, len);
  }
}

// ガラス：空と向かいの建物の映り込み、カーテン。枠は別に描く
export function glass(ctx, x, y, w, h, rnd, { curtain = 0.6, sky = 1 } = {}) {
  const g = ctx.createLinearGradient(x, y, x + w * 0.25, y + h);
  const hi = 150 + rnd() * 50 * sky;
  g.addColorStop(0, `rgb(${hi - 34},${hi - 8},${hi + 12})`); g.addColorStop(0.45, `rgb(${hi - 84},${hi - 62},${hi - 44})`); g.addColorStop(1, 'rgb(40,50,58)');
  ctx.fillStyle = g; ctx.fillRect(x, y, w, h);
  ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
  if (rnd() < curtain) {                                  // カーテン（ひだ）。片側だけ開けた窓もある
    const full = rnd() < 0.5; const cw = full ? w : w * (0.25 + rnd() * 0.35); const left = rnd() < 0.5;
    const tone = [[222, 216, 203], [205, 211, 214], [214, 196, 170], [190, 200, 186]][Math.floor(rnd() * 4)];
    const cx = left ? x : x + w - cw; const top = y + h * 0.05;
    for (let i = 0; i < cw; i += 3) {
      const s = 0.7 + 0.18 * Math.sin(i * 0.55 + rnd()); ctx.fillStyle = `rgba(${tone[0] * s},${tone[1] * s},${tone[2] * s},0.82)`; ctx.fillRect(cx + i, top, 3, h);
    }
  }
  ctx.fillStyle = 'rgba(28,38,48,0.32)'; ctx.fillRect(x, y + h * (0.55 + rnd() * 0.2), w, h);      // 向かいの建物の影
  ctx.fillStyle = 'rgba(255,255,255,0.13)'; ctx.beginPath();                                       // 斜めの光
  const a = x + w * (rnd() * 0.5); ctx.moveTo(a, y); ctx.lineTo(a + w * 0.28, y); ctx.lineTo(a - w * 0.12, y + h); ctx.lineTo(a - w * 0.4, y + h); ctx.fill();
  ctx.restore();
  const s = ctx.createLinearGradient(0, y, 0, y + h * 0.22); s.addColorStop(0, 'rgba(0,0,0,0.5)'); s.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = s; ctx.fillRect(x, y, w, h * 0.22);      // 上の枠の影
}
function frame(ctx, x, y, w, h, t, color, bars = []) {
  ctx.strokeStyle = color; ctx.lineWidth = t; ctx.strokeRect(x, y, w, h);
  ctx.fillStyle = color; for (const b of bars) ctx.fillRect(x + w * b - t / 2, y, t, h);
  ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fillRect(x - t / 2, y + h + t / 2, w + t, 3);
}
// タイル：目地と、1枚ごとの色のむら
function tiles(ctx, S, rnd, tw, th, base, vary) {
  for (let y = 0, r = 0; y < S; y += th, r++) {
    for (let x = -(r % 2) * tw / 2; x < S; x += tw) {
      const k = 1 + (rnd() - 0.5) * vary; ctx.fillStyle = `rgb(${base[0] * k},${base[1] * k},${base[2] * k})`; ctx.fillRect(x + 1, y + 1, tw - 1, th - 1);
    }
  }
}

// 集合住宅の正面（ベランダの奥の壁）。1枚＝12m×12m（間口3m×4、階高3m×4）
export const mansionFront = once('mansion', () => canvasTexture(1024, 3, (ctx, S, rnd) => {
  const u = S / 4;
  ctx.fillStyle = '#d9d4c9'; ctx.fillRect(0, 0, S, S); grime(ctx, S, rnd);
  for (let f = 0; f < 4; f++) for (let k = 0; k < 4; k++) {
    const x = k * u; const y = f * u;
    const sh = ctx.createLinearGradient(0, y, 0, y + u * 0.5); sh.addColorStop(0, 'rgba(20,18,16,0.62)'); sh.addColorStop(1, 'rgba(20,18,16,0)');
    glass(ctx, x + u * 0.12, y + u * 0.2, u * 0.62, u * 0.74, rnd, { curtain: 0.75, sky: 0.4 });
    frame(ctx, x + u * 0.12, y + u * 0.2, u * 0.62, u * 0.74, 6, '#b9bcbe', [0.5]);
    ctx.fillStyle = '#e4e2db'; ctx.fillRect(x + u * 0.79, y + u * 0.72, u * 0.17, u * 0.2);         // 室外機
    ctx.fillStyle = '#55585a'; ctx.beginPath(); ctx.arc(x + u * 0.865, y + u * 0.82, u * 0.065, 0, 7); ctx.fill();
    ctx.fillStyle = '#c9c5ba'; ctx.fillRect(x + u * 0.87, y + u * 0.22, 5, u * 0.5);
    if (rnd() < 0.35) for (let i = 0; i < 4; i++) {                                                   // 洗濯物
      ctx.fillStyle = ['#f4f3ee', '#8fa9c4', '#c98f86', '#e9e2c8'][Math.floor(rnd() * 4)]; ctx.fillRect(x + u * (0.16 + i * 0.13), y + u * 0.32, u * 0.1, u * (0.18 + rnd() * 0.14));
    }
    ctx.fillStyle = sh; ctx.fillRect(x, y, u, u * 0.5);                                                // 上の階のベランダの影
  }
}));

// タイル張りの壁（集合住宅の側面・ベランダの腰壁）。1枚＝3m×3m
export const tileWall = once('tile', () => canvasTexture(512, 5, (ctx, S, rnd) => {
  ctx.fillStyle = '#b9b4aa'; ctx.fillRect(0, 0, S, S); tiles(ctx, S, rnd, 32, 16, [216, 210, 200], 0.16); grime(ctx, S, rnd, 0.7);
}));

// 事務所ビル：横に続く窓と、石張りの帯。1枚＝14.4m×14.4m（間口3.6m×4、階高3.6m×4）
export const officeFront = once('office', () => canvasTexture(1024, 7, (ctx, S, rnd) => {
  const u = S / 4;
  ctx.fillStyle = '#d8d6d0'; ctx.fillRect(0, 0, S, S); grime(ctx, S, rnd, 0.8);
  for (let f = 0; f < 4; f++) {
    const y = f * u;
    for (let k = 0; k < 8; k++) { ctx.fillStyle = gray(60, 0.22); ctx.fillRect(k * u / 2, y, 2, u * 0.3); }
    for (let k = 0; k < 8; k++) {
      const x = k * u / 2; glass(ctx, x, y + u * 0.3, u / 2, u * 0.62, rnd, { curtain: 0.14 });
      if (rnd() < 0.4) { const b = u * (0.1 + rnd() * 0.34); for (let i = 0; i < b; i += 5) { ctx.fillStyle = gray(205, 0.75); ctx.fillRect(x + 4, y + u * 0.31 + i, u / 2 - 8, 3); } }   // ブラインド
      if (rnd() < 0.3) { ctx.fillStyle = 'rgba(255,244,214,0.55)'; ctx.fillRect(x + u * 0.08, y + u * 0.4, u * 0.3, 4); }                                                              // 天井の明かり
    }
    for (let k = 0; k < 8; k++) { ctx.fillStyle = k % 2 ? '#8c9195' : '#b9b7b1'; ctx.fillRect(k * u / 2 - (k % 2 ? 3 : 9), y + u * 0.29, k % 2 ? 6 : 18, u * 0.64); }
    ctx.fillStyle = '#7b8084'; ctx.fillRect(0, y + u * 0.29, S, 5); ctx.fillRect(0, y + u * 0.915, S, 6);
    ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(0, y + u * 0.94, S, 5);
    for (let k = 0; k < 4; k++) drip(ctx, k * u - 8, y, 16, u * 0.28, rnd, 0.14);
  }
}));

// 小さなビル：タイルの壁に、1つずつの窓。1枚＝12m×12m（窓の間 3m、階高3m…住宅の2階建てにも使う）
export const shopFront = once('shop', () => canvasTexture(1024, 11, (ctx, S, rnd) => {
  const u = S / 4;
  ctx.fillStyle = '#a9a398'; ctx.fillRect(0, 0, S, S); tiles(ctx, S, rnd, 20, 9, [205, 196, 184], 0.2); grime(ctx, S, rnd);
  for (let f = 0; f < 4; f++) for (let k = 0; k < 4; k++) {
    const x = k * u + u * 0.17; const y = f * u + u * 0.26; const w = u * 0.66; const h = u * 0.46;
    glass(ctx, x, y, w, h, rnd, { curtain: 0.5 }); frame(ctx, x, y, w, h, 6, '#8e9397', [0.5]);
    ctx.fillStyle = '#c4c1b9'; ctx.fillRect(x - 8, y + h + 3, w + 16, 7); drip(ctx, x, y + h + 10, w, u * 0.24, rnd, 0.22);
  }
}));

// 戸建ての壁（横張りの板）と窓。1枚＝12m×6m（1階と2階。間口3m×4）
export const houseWall = once('house', () => canvasTexture(1024, 13, (ctx, S, rnd) => {
  const u = S / 4; const fh = S / 2;
  ctx.fillStyle = '#e2ded4'; ctx.fillRect(0, 0, S, S);
  for (let y = 0; y < S; y += 26) { ctx.fillStyle = gray(30, 0.22); ctx.fillRect(0, y, S, 3); ctx.fillStyle = gray(255, 0.2); ctx.fillRect(0, y + 3, S, 3); }
  grime(ctx, S, rnd, 0.8);
  for (let f = 0; f < 2; f++) for (let k = 0; k < 4; k++) {
    const big = (k + f) % 2 === 0; const w = u * (big ? 0.58 : 0.36); const h = fh * (big ? 0.38 : 0.26); const x = k * u + (u - w) / 2; const y = f * fh + fh * 0.24;
    glass(ctx, x, y, w, h, rnd, { curtain: 0.85 }); frame(ctx, x, y, w, h, 8, '#5d5a55', big ? [0.5] : []); drip(ctx, x, y + h + 8, w, fh * 0.18, rnd, 0.14);
  }
  ctx.fillStyle = '#b4aea2'; ctx.fillRect(0, fh - 8, S, 16);
}));

// 屋根（ふき材の横の段）。1枚＝3m×3m
export const roofTile = once('roof', () => canvasTexture(256, 17, (ctx, S, rnd) => {
  ctx.fillStyle = '#c9c9c9'; ctx.fillRect(0, 0, S, S);
  for (let y = 0, r = 0; y < S; y += 32, r++) for (let x = (r % 2) * -32; x < S; x += 64) { ctx.fillStyle = gray(Math.round(178 + rnd() * 50)); ctx.fillRect(x + 1, y, 62, 32); ctx.fillStyle = gray(20, 0.5); ctx.fillRect(x, y + 28, 64, 4); }
}));

// 波板（倉庫の壁・シャッター）。1枚＝3m×3m
export const corrugated = once('corr', () => canvasTexture(512, 19, (ctx, S, rnd) => {
  const n = 24; const p = S / n;
  for (let i = 0; i < n; i++) {
    const g = ctx.createLinearGradient(i * p, 0, (i + 1) * p, 0); g.addColorStop(0, '#9fa3a5'); g.addColorStop(0.35, '#eceded'); g.addColorStop(0.65, '#dcdedf'); g.addColorStop(1, '#85898b');
    ctx.fillStyle = g; ctx.fillRect(i * p, 0, p + 1, S);
  }
  grime(ctx, S, rnd, 1.2); drip(ctx, 0, 0, S, S * 0.8, rnd, 0.2); drip(ctx, 0, 0, S, S * 0.5, rnd, 0.2);
}));

// プレハブの壁（縦の継ぎ目と、細いすじ）。1枚＝1.8m×2.8m（1階ぶん）
export const prefabWall = once('prefab', () => canvasTexture(512, 23, (ctx, S, rnd) => {
  ctx.fillStyle = '#f1efe7'; ctx.fillRect(0, 0, S, S);
  for (let i = 0; i < 16; i++) { const x = (i * S) / 16; ctx.fillStyle = gray(40, 0.10); ctx.fillRect(x, 0, 3, S); ctx.fillStyle = gray(255, 0.35); ctx.fillRect(x + 3, 0, 3, S); }
  ctx.fillStyle = gray(30, 0.4); ctx.fillRect(S / 2 - 1, 0, 3, S);
  grime(ctx, S, rnd, 0.7);
  const g = ctx.createLinearGradient(0, S, 0, S * 0.72); g.addColorStop(0, 'rgba(120,92,60,0.42)'); g.addColorStop(1, 'rgba(120,92,60,0)'); ctx.fillStyle = g; ctx.fillRect(0, 0, S, S);   // 下のほうの泥はね
  drip(ctx, 0, 0, S, S * 0.5, rnd, 0.1);
}));

// プレハブの窓4枚ぶん（引き違い。中に机の上のもの・ブラインド）。横にくり返す
export const prefabGlass = once('prefabglass', () => canvasTexture(1024, 29, (ctx, S, rnd) => {
  const u = S / 2;
  for (let r = 0; r < 2; r++) for (let c = 0; c < 2; c++) {
    const x = c * u; const y = r * u; glass(ctx, x, y, u, u, rnd, { curtain: 0.2 });
    if (r === c) for (let i = 8; i < u * 0.45; i += 13) { ctx.fillStyle = 'rgba(226,228,226,0.85)'; ctx.fillRect(x + 6, y + i, u - 12, 8); ctx.fillStyle = gray(20, 0.3); ctx.fillRect(x + 6, y + i + 8, u - 12, 2); }
    ctx.fillStyle = 'rgba(255,246,222,0.75)'; ctx.fillRect(x + u * 0.2, y + u * 0.12, u * 0.5, 7);                 // 蛍光灯
    ctx.fillStyle = 'rgba(24,28,32,0.75)'; ctx.fillRect(x + u * (0.1 + rnd() * 0.4), y + u * 0.72, u * 0.26, u * 0.28); ctx.fillStyle = 'rgba(206,210,206,0.5)'; ctx.fillRect(x + u * 0.62, y + u * 0.84, u * 0.2, u * 0.16);
  }
}));

// 室外機の正面（羽根のあみ）
export const fanGrille = once('fan', () => canvasTexture(256, 31, (ctx, S) => {
  ctx.fillStyle = '#dedcd4'; ctx.fillRect(0, 0, S, S); ctx.fillStyle = '#2f3234'; ctx.beginPath(); ctx.arc(S * 0.42, S * 0.5, S * 0.36, 0, 7); ctx.fill();
  ctx.strokeStyle = '#b9b8b1'; ctx.lineWidth = 3; for (let r = 0.06; r < 0.37; r += 0.05) { ctx.beginPath(); ctx.arc(S * 0.42, S * 0.5, S * r, 0, 7); ctx.stroke(); }
  for (let a = 0; a < 6.2; a += 0.785) { ctx.beginPath(); ctx.moveTo(S * 0.42, S * 0.5); ctx.lineTo(S * (0.42 + 0.36 * Math.cos(a)), S * (0.5 + 0.36 * Math.sin(a))); ctx.stroke(); }
  for (let y = 0.2; y < 0.8; y += 0.05) { ctx.fillStyle = gray(60, 0.5); ctx.fillRect(S * 0.82, S * y, S * 0.12, 4); }
}));

// 掲示板に貼った紙（4枚。横に並ぶ）。見出しだけ読める
export const boardPapers = once('papers', () => canvasTexture(1024, 37, (ctx, S, rnd) => {
  const font = '"Yu Gothic UI","Hiragino Sans","Noto Sans JP","Noto Sans CJK JP",sans-serif'; const u = S / 4;
  const T = [['安全目標', '#1e8e4e'], ['本日の作業', '#14254a'], ['緊急連絡先', '#b3261e'], ['作業場の図', '#14254a']];
  T.forEach(([title, c], k) => {
    const x = k * u; ctx.fillStyle = '#f7f6f0'; ctx.fillRect(x, 0, u, S); ctx.fillStyle = c; ctx.fillRect(x, 0, u, S * 0.13);
    ctx.fillStyle = '#ffffff'; ctx.font = `bold 46px ${font}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.save(); ctx.translate(x + u / 2, S * 0.065); ctx.scale(1, 1.4); ctx.fillText(title, 0, 0, u - 16); ctx.restore();
    if (k === 3) { ctx.strokeStyle = '#3a4a6a'; ctx.lineWidth = 5; ctx.strokeRect(x + 28, S * 0.2, u - 56, S * 0.5); ctx.strokeRect(x + 60, S * 0.28, u * 0.35, S * 0.2); ctx.beginPath(); ctx.moveTo(x + 28, S * 0.58); ctx.lineTo(x + u - 28, S * 0.58); ctx.stroke(); }
    else if (k === 1) for (let r = 0; r < 9; r++) { ctx.strokeStyle = '#8a93a5'; ctx.lineWidth = 3; ctx.strokeRect(x + 22, S * (0.19 + r * 0.08), u - 44, S * 0.08); ctx.beginPath(); ctx.moveTo(x + 92, S * 0.19); ctx.lineTo(x + 92, S * 0.91); ctx.stroke(); }
    for (let r = 0; r < 14; r++) { if (k === 3 && r < 10) continue; ctx.fillStyle = gray(70, 0.75); ctx.fillRect(x + (k === 1 ? 104 : 30), S * (0.2 + r * 0.052), (u - (k === 1 ? 140 : 60)) * (0.45 + rnd() * 0.5), 8); }
  });
}));
