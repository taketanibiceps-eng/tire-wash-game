// VR版の床の泥。画面を持たない。
// はじめはきれい。タイヤから落ちた泥が、そのタイヤの下から広がってたまる。水で排水溝へ押し流せる（floor.js）。
// 泥のマス目は現場に固定する。ダンプの止まった位置に合わせて動かさない（2026-12-17。止まったとたんに、汚れが動いて見えたため）。

import { createFloor } from '../floor.js';
import { AXLE_X } from '../truck.js';
import { createSides } from './sides.js';

// 止まる所・前へ出す所の、どのタイヤの下も入る広さ（現場の位置。1マス 約0.38m×0.28m）
export const BAY = { cols: 42, rows: 16, x0: -6.75, x1: 9, z0: -2.5, z1: 2.05, drainZ: 2.3 };
export const DIRTY = 0.1;        // これより薄い泥は、見えないので残りに数えない

const DROP_Z = { near: 1.3, far: -1.3 };   // タイヤの真下
const DROP_SCALE = 1.1;          // タイヤの泥1区画ぶんが、床の1マスに対してどれだけの量か
const SPREAD = [0.5, 1.15];      // 落ちた泥が広がる半径（m）。はじめは狭く、落ちるほど広くなる。真ん中ほど厚い
const SPREAD_FULL = 10;          // 1本のタイヤから、泥がこれだけ（区画の数）落ちたら、いちばん広い
const ALL = createSides().ids().length * DROP_SCALE;   // タイヤの泥を全部落としたときの量

export function createBayFloor() {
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
    // dropped：{ near: { front: 量, … }, far: { … } }（sides.takeDropped）、truckX：ダンプの位置
    drop(dropped, truckX) {
      for (const side of ['near', 'far']) {
        for (const [wheel, amount] of Object.entries(dropped[side])) {
          if (!(amount > 0)) continue;
          const key = side + wheel; fallen[key] = (fallen[key] || 0) + amount;
          const radius = SPREAD[0] + (SPREAD[1] - SPREAD[0]) * Math.min(1, fallen[key] / SPREAD_FULL);
          spill(truckX + AXLE_X[wheel], DROP_Z[side], amount * DROP_SCALE, radius);
        }
      }
    },
    reset() { floor.reset(); for (const key of Object.keys(fallen)) delete fallen[key]; },
    remaining: () => cells.reduce((n, a) => n + (a >= DIRTY ? 1 : 0), 0),
    // 床の洗い残し（0〜1）。タイヤの泥を全部落として、床を流さないときが 1
    leftover: () => Math.min(1, cells.reduce((s, a) => s + (a >= DIRTY ? a : 0), 0) / ALL),
  };
}
