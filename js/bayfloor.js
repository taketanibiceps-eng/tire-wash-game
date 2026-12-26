// 床（洗浄場の敷鉄板）の泥。スマホ版・VR版で共通。画面を持たない。
// はじめはきれい。タイヤから落ちた泥が、そのタイヤの下から広がってたまる。水で排水溝へ押し流せる（floor.js）。
// 泥のマス目は現場に固定する。ダンプの止まった位置に合わせて動かさない（2026-12-17。止まったとたんに、汚れが動いて見えたため）。

import { createFloor } from './floor.js';
import { AXLE_X } from './truck.js';
import { createMud } from './mud.js';

// 止まる所・前へ出す所の、どのタイヤの下も入る広さ（現場の位置。1マス 約0.38m×0.28m）
export const BAY = { cols: 43, rows: 16, x0: -6.75, x1: 9.375, z0: -2.5, z1: 2.05, drainZ: 2.3 };
export const DIRTY = 0.1;        // これより薄い泥は、見えないので残りに数えない

const DROP_Z = { near: 1.3, far: -1.3 };   // タイヤの真下
const DROP_SCALE = 1.1;          // タイヤの泥1区画ぶんが、床の1マスに対してどれだけの量か
const SPREAD = [0.5, 1.15];      // 落ちた泥が広がる半径（m）。はじめは狭く、落ちるほど広くなる。真ん中ほど厚い
const SPREAD_FULL = 10;          // 1本のタイヤから、泥がこれだけ（区画の数）落ちたら、いちばん広い
const PER_SIDE = createMud().zones.length * DROP_SCALE;   // 片面のタイヤの泥を全部落としたときの量

// スマホ版：手前の1面だけ洗う。画面が小さく遠くから見るので、濃く広く汚す
export const PHONE = { sides: 1, amount: 2, spread: 1.3 };

// sides：洗う面の数、amount：落ちる泥の量の倍率、spread：広がる半径の倍率
export function createBayFloor({ sides = 1, amount: rich = 1, spread = 1 } = {}) {
  const all = sides * PER_SIDE * rich;
  const g = BAY;
  const floor = createFloor(g, 0);
  const { cells } = floor;
  const cellW = (g.x1 - g.x0) / g.cols; const cellD = (g.z1 - g.z0) / g.rows;

  const fallen = {};                       // タイヤごとの、これまでに落ちた量

  function spill(x, z, amount, radius) {
    if (x < g.x0 || x > g.x1) return;      // 洗浄場の外の地面に落ちた分
    const hit = []; let sum = 0;
    for (let r = 0; r < g.rows; r++) {
      const dz = (g.z0 + (r + 0.5) * cellD - z) / radius;
      for (let c = 0; c < g.cols; c++) {
        const dx = (g.x0 + (c + 0.5) * cellW - x) / radius;
        const w = 1 - dx * dx - dz * dz;
        if (w > 0) { hit.push([r * g.cols + c, w * w]); sum += w * w; }
      }
    }
    for (const [i, w] of hit) cells[i] += (amount * w) / sum;
  }

  return {
    ...floor,
    // dropped：{ near: { front: 量, … }, far: { … } }（落ちていない面は無くてよい）、truckX：ダンプの位置
    drop(dropped, truckX) {
      for (const side of ['near', 'far']) {
        for (const [wheel, amount] of Object.entries(dropped[side] || {})) {
          if (!(amount > 0)) continue;
          const key = side + wheel; fallen[key] = (fallen[key] || 0) + amount;
          const radius = spread * (SPREAD[0] + (SPREAD[1] - SPREAD[0]) * Math.min(1, fallen[key] / SPREAD_FULL));
          spill(truckX + AXLE_X[wheel], DROP_Z[side], amount * DROP_SCALE * rich, radius);
        }
      }
    },
    // 練習のあと：床の泥を、少しずつ流して無くす
    drain(dt) { const k = Math.exp(-0.7 * dt); for (let i = 0; i < cells.length; i++) cells[i] = cells[i] * k < 0.02 ? 0 : cells[i] * k; },
    reset() { floor.reset(); for (const key of Object.keys(fallen)) delete fallen[key]; },
    remaining: () => cells.reduce((n, a) => n + (a >= DIRTY ? 1 : 0), 0),
    // 横の範囲 x0〜x1（現場の位置）に残っている泥の量
    dirtIn: (x0, x1) => cells.reduce((s, a, i) => { const x = g.x0 + ((i % g.cols) + 0.5) * cellW; return a >= DIRTY && x >= x0 && x < x1 ? s + a : s; }, 0),
    // 床の洗い残し（0〜1）。タイヤの泥を全部落として、床を流さないときが 1
    leftover: () => Math.min(1, cells.reduce((s, a) => s + (a >= DIRTY ? a : 0), 0) / all),
  };
}

// 床の泥の絵を描く。px：BAY のマス目と同じ大きさの絵（RGBA）。0から少しずつ濃くなる（急に現れない）
export function paintFloor(px, cells) {
  for (let r = 0; r < BAY.rows; r++) {
    const row = BAY.rows - 1 - r;                              // 板を寝かせると、絵の下の行が排水溝の側になる
    for (let c = 0; c < BAY.cols; c++) {
      const a = cells[r * BAY.cols + c]; const o = (row * BAY.cols + c) * 4;
      const thick = Math.min(1, Math.max(0, a - 1) / 3);       // たまるほど濃い色に
      px[o] = 128 - 66 * thick; px[o + 1] = 86 - 46 * thick; px[o + 2] = 50 - 28 * thick;
      px[o + 3] = 255 * Math.min(0.97, 0.62 * Math.sqrt(a));
    }
  }
}
