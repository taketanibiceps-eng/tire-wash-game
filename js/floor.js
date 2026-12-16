// 床（敷鉄板）の泥。画面を持たない。
// はじめは全面に均一に付いている。水をかけた所の泥は、排水溝のほうへ押し流される。
// 手前はきれいになり、奥には泥がたまる。排水溝の手前まで押し切ると、溝へ落ちて無くなる。

// 泥の範囲（洗浄場の中央を x=0）。z は自分の立つ側が z0、排水溝の手前が z1
export const FLOOR = { cols: 32, rows: 16, x0: -5.5, x1: 6.5, z0: -2.5, z1: 2.05, drainZ: 2.3 }; // 1マス 約0.38m×0.28m

const REACH = 0.55;   // 水が当たる範囲の半径（m）。水の当たった点から、マスのふちまでの距離で測る
const PUSH = 10;      // 押し流す強さ（1秒あたり。真ん中ほど強い）
const TRACE = 0.03;   // これより薄く残った泥は、流れ切ったことにする
const RIM_SHARE = 0.65; // 押された泥のうち、水の当たる範囲のいちばん奥まで運ばれる割合（残りはすぐ先のマスへ）

// grid：マス目の範囲、start：はじめの泥の量（スマホ版は全面に1、VR版は0。vr/bayfloor.js）
export function createFloor(grid = FLOOR, start = 1) {
  const { cols, rows, x0, x1, z0, z1 } = grid;
  const cellW = (x1 - x0) / cols;
  const cellD = (z1 - z0) / rows;
  const cells = new Float64Array(cols * rows).fill(start); // 並びは r * cols + c。r=0 が自分の側

  // 水を (x, z) に dt 秒かける。何か動いたら true。
  // reach：当たる範囲の半径、push：押し流す強さ（ガンの直射〜拡散で変わる）
  function sprayAt(x, z, dt, { reach = REACH, push = PUSH } = {}) {
    if (x < x0 - reach || x > x1 + reach || z < z0 - reach || z > z1 + reach) return false;
    let changed = false;
    // 奥の列から順に動かす（同じ1コマの中で、同じ泥を二度押さないため）
    for (let r = rows - 1; r >= 0; r--) {
      const cz = z0 + (r + 0.5) * cellD;
      for (let c = 0; c < cols; c++) {
        const i = r * cols + c;
        if (cells[i] <= 0) continue;
        const cx = x0 + (c + 0.5) * cellW;
        // 水の当たった点がマスの中なら距離0（いちばん強く効く）。細い直射でも、当たったマスには必ず効く
        const gapX = Math.max(0, Math.abs(cx - x) - cellW / 2);
        const gapZ = Math.max(0, Math.abs(cz - z) - cellD / 2);
        const weight = 1 - Math.hypot(gapX, gapZ) / reach;
        if (weight <= 0) continue;
        let moved = cells[i] * (1 - Math.exp(-push * weight * dt));
        if (cells[i] - moved < TRACE) moved = cells[i];
        cells[i] -= moved;
        // 泥は水に押されて、当たっている範囲の奥のふちへ運ばれる（そこにたまる）。一部はすぐ先のマスに残る。
        // 行き先が床の外（排水溝）なら、そのぶんは溝へ落ちて無くなる
        const rim = Math.max(r + 1, Math.floor((z + reach - z0) / cellD) + 1);
        if (rim < rows) cells[rim * cols + c] += moved * RIM_SHARE;
        if (r + 1 < rows) cells[i + cols] += moved * (1 - RIM_SHARE);
        changed = true;
      }
    }
    return changed;
  }

  // タイヤから落ちた泥を、その場所の床にためる（真下に6割、左右に2割ずつ）
  function deposit(x, z, amount) {
    const c = Math.min(cols - 1, Math.max(0, Math.floor((x - x0) / cellW)));
    const r = Math.min(rows - 1, Math.max(0, Math.floor((z - z0) / cellD)));
    const i = r * cols + c;
    cells[i] += amount * 0.6;
    cells[c > 0 ? i - 1 : i] += amount * 0.2;
    cells[c < cols - 1 ? i + 1 : i] += amount * 0.2;
  }

  return {
    grid,
    cells,
    sprayAt,
    deposit,
    amountAt: (c, r) => cells[r * cols + c],
    remaining: () => cells.reduce((n, a) => n + (a > 0 ? 1 : 0), 0),
    total: () => cells.reduce((s, a) => s + a, 0),
    reset() { cells.fill(start); },
  };
}
