// 絵（テクスチャ）をその場で描いて作る。画像ファイルは使わない。

import * as THREE from '../vendor/three.module.min.js';

const FONT = '"Yu Gothic UI","Hiragino Sans","Noto Sans JP",sans-serif';

// いつも同じ模様になるよう、決まった並びの乱数を使う
function seeded(seed) {
  let s = seed;
  return () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
}

function canvasOf(w, h) {
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  return [canvas, canvas.getContext('2d')];
}

function finish(canvas, repeatX = 1, repeatY = 1) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  if (repeatX !== 1 || repeatY !== 1) {
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
  }
  return tex;
}

// 点々のむらを重ねる
function speckle(ctx, size, rnd, count, colors, rMin, rMax) {
  for (let i = 0; i < count; i++) {
    ctx.fillStyle = colors[Math.floor(rnd() * colors.length)];
    const r = rMin + rnd() * (rMax - rMin);
    ctx.beginPath();
    ctx.ellipse(rnd() * size, rnd() * size, r, r * (0.5 + rnd() * 0.6), rnd() * 3.14, 0, 6.283);
    ctx.fill();
  }
}

// 土の地面
export function soilTexture(repeat = 14) {
  const [canvas, ctx] = canvasOf(256, 256);
  const rnd = seeded(11);
  ctx.fillStyle = '#8f6f48'; ctx.fillRect(0, 0, 256, 256);
  speckle(ctx, 256, rnd, 420, ['rgba(120,92,58,0.22)', 'rgba(160,128,86,0.2)', 'rgba(100,76,48,0.18)'], 5, 22);
  speckle(ctx, 256, rnd, 500, ['rgba(70,54,36,0.3)', 'rgba(185,160,120,0.3)'], 0.6, 1.8); // 小石
  return finish(canvas, repeat, repeat);
}

// アスファルト
export function asphaltTexture(repeatX = 10, repeatY = 5) {
  const [canvas, ctx] = canvasOf(256, 256);
  const rnd = seeded(23);
  ctx.fillStyle = '#4b4e53'; ctx.fillRect(0, 0, 256, 256);
  speckle(ctx, 256, rnd, 260, ['rgba(60,62,66,0.5)', 'rgba(88,90,95,0.4)'], 4, 18);
  speckle(ctx, 256, rnd, 1600, ['rgba(120,122,126,0.55)', 'rgba(40,41,44,0.6)', 'rgba(150,150,150,0.35)'], 0.5, 1.6);
  return finish(canvas, repeatX, repeatY);
}

// コンクリート（排水溝のふち・歩道）
export function concreteTexture(repeatX = 8, repeatY = 1) {
  const [canvas, ctx] = canvasOf(128, 128);
  const rnd = seeded(31);
  ctx.fillStyle = '#a9abac'; ctx.fillRect(0, 0, 128, 128);
  speckle(ctx, 128, rnd, 200, ['rgba(150,152,153,0.5)', 'rgba(190,191,190,0.45)', 'rgba(120,118,112,0.35)'], 2, 10);
  speckle(ctx, 128, rnd, 400, ['rgba(90,90,90,0.4)', 'rgba(220,220,220,0.4)'], 0.4, 1.2);
  return finish(canvas, repeatX, repeatY);
}

// 泥のむら（タイヤ・タイヤハウスに貼る）。濃い所・乾いて白っぽい所・薄い所
export function mudTexture() {
  const [canvas, ctx] = canvasOf(128, 128);
  const rnd = seeded(7);
  ctx.fillStyle = 'rgba(235,235,235,0.9)'; ctx.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 260; i++) {
    const x = rnd() * 128; const y = rnd() * 128; const r = 2 + rnd() * 9;
    const kind = rnd(); const alpha = 0.35 + rnd() * 0.4;
    if (kind < 0.45) ctx.fillStyle = 'rgba(150,150,150,' + alpha + ')';
    else if (kind < 0.8) ctx.fillStyle = 'rgba(255,255,255,' + alpha + ')';
    else { ctx.globalCompositeOperation = 'destination-out'; ctx.fillStyle = 'rgba(0,0,0,' + alpha + ')'; }
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * (0.5 + rnd() * 0.7), rnd() * 3.14, 0, 6.283);
    ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
  }
  return finish(canvas, 1.0001, 1.0001); // 繰り返しを有効にする
}

// 空（上が青、地平線が白っぽい）と薄い雲
export function skyTexture() {
  const [canvas, ctx] = canvasOf(512, 512);
  const g = ctx.createLinearGradient(0, 0, 0, 512);
  g.addColorStop(0, '#6fa8de'); g.addColorStop(0.45, '#a9cdec'); g.addColorStop(0.62, '#dbe9f3'); g.addColorStop(1, '#e9eff3');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 512, 512);
  const rnd = seeded(5);
  for (let i = 0; i < 9; i++) {
    const cx = rnd() * 512; const cy = 40 + rnd() * 190; const w = 60 + rnd() * 110;
    for (let k = 0; k < 9; k++) {
      ctx.fillStyle = 'rgba(255,255,255,' + (0.05 + rnd() * 0.07) + ')';
      ctx.beginPath();
      ctx.ellipse(cx + (rnd() - 0.5) * w, cy + (rnd() - 0.5) * 16, w * (0.25 + rnd() * 0.3), 9 + rnd() * 9, 0, 0, 6.283);
      ctx.fill();
    }
  }
  return finish(canvas);
}

// 看板の文字（板に貼る。片面）
export function labelPlane(text, { width, height, bg = '#ffffff', fg = '#14254a' }) {
  const px = 256;
  const [canvas, ctx] = canvasOf(Math.round(px * (width / height)), px);
  ctx.fillStyle = bg; ctx.fillRect(0, 0, canvas.width, canvas.height);
  let font = Math.round(px * 0.56);
  ctx.font = 'bold ' + font + 'px ' + FONT;
  const max = canvas.width * 0.9;
  const w = ctx.measureText(text).width;
  if (w > max) { font = Math.floor(font * (max / w)); ctx.font = 'bold ' + font + 'px ' + FONT; }
  ctx.fillStyle = fg; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(text, canvas.width / 2, canvas.height / 2 + font * 0.04);
  return new THREE.Mesh(new THREE.PlaneGeometry(width, height), new THREE.MeshBasicMaterial({ map: finish(canvas) }));
}
