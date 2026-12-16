// ホースの動き。粒をつないだひもとして計算する。画面を持たない。
//   重さで垂れ、床ではこすれて止まり、引かれた所だけが動く。タイヤの角に引っかかる。
//   丸めて置いた所は、引かれた外側の輪から順にほどける（輪の専用の動きは作らず、ひもの計算だけで起きる）
import { HOSE } from './hoserule.js';

const G = 9.8;
const AIR = 0.85;           // 宙にある所の、勢いの残り方（1コマ）
const ITER = 7;             // つなぎ目の合わせ直しの回数
const BEND = 1.72;          // 1つおきの粒の間を、これ（×粒の間）より縮めない（急な折れを防ぐ）
const GRIP = 0.005;         // 床のこすれ：1コマにこれより小さい動きは、動かない
const UNDER = HOSE.r;       // 床から、ホースの中心まで

export function createRope({ length = HOSE.length, seg = HOSE.seg } = {}) {
  const n = Math.round(length / seg) + 1;
  const x = new Float32Array(n); const y = new Float32Array(n); const z = new Float32Array(n);
  const px = new Float32Array(n); const py = new Float32Array(n); const pz = new Float32Array(n);
  const lift = new Float32Array(n); const hx = new Float32Array(n); const hz = new Float32Array(n);   // 重ねた輪の高さと、置いた所
  const floorNow = new Uint8Array(n);                                                                  // このコマのはじめに、床に着いていたか
  const hand = { x: 0, y: 1, z: 0 };
  const A = HOSE.anchor; const D = HOSE.anchorDir; const M = HOSE.machine;

  function pin(h, dir) {
    x[0] = A.x; y[0] = A.y; z[0] = A.z;
    x[1] = A.x + D.x * seg; y[1] = A.y - 0.04; z[1] = A.z + D.z * seg;
    hand.x = h.x; hand.y = h.y; hand.z = h.z;
    x[n - 1] = h.x; y[n - 1] = h.y; z[n - 1] = h.z;
    const l = Math.hypot(dir.x, dir.y, dir.z) || 1;          // ガンの握りの下から、決まった向きに出る
    x[n - 2] = h.x + (dir.x / l) * seg; y[n - 2] = h.y + (dir.y / l) * seg; z[n - 2] = h.z + (dir.z / l) * seg;
  }

  // 置き直す：機械 → 丸めた輪 → via の点を通って → 手。余った長さは、ぜんぶ輪にする
  function lay(via, h, ground, dir = { x: 0, y: -1, z: 0 }) {
    const C = HOSE.coil; const pts = [];
    const last = via.length ? via[via.length - 1] : h;
    const first = via[0] || h;
    const line = [];                                          // 輪を出てから手の真下まで
    const outA = Math.atan2(first.z - C.z, first.x - C.x) + Math.PI / 2;      // 輪から、行き先へまっすぐ抜ける所
    const exit = { x: C.x + Math.cos(outA) * C.r, z: C.z + Math.sin(outA) * C.r };
    const route = [exit, ...via.slice(0, -1), { x: last.x, z: last.z }];
    let lead = 0;
    for (let i = 1; i < route.length; i++) {
      const p = route[i - 1]; const q = route[i]; const d = Math.hypot(q.x - p.x, q.z - p.z);
      const m = Math.max(1, Math.round(d / 0.05));
      const wave = Math.min(0.22, d * 0.03);                  // まっすぐすぎないように、ゆるく曲げる
      for (let k = i === 1 ? 0 : 1; k <= m; k++) {
        const t = k / m; const s = Math.sin(t * Math.PI * 2) * wave * Math.sin(t * Math.PI);
        line.push({ x: p.x + (q.x - p.x) * t - ((q.z - p.z) / (d || 1)) * s, z: p.z + (q.z - p.z) * t + ((q.x - p.x) / (d || 1)) * s });
      }
    }
    for (let i = 1; i < line.length; i++) lead += Math.hypot(line[i].x - line[i - 1].x, line[i].z - line[i - 1].z);
    const drop = Math.max(0, h.y);                            // 手から床まで、垂れる分
    const inA = Math.atan2(A.z - C.z, A.x - C.x) - Math.PI / 2;
    const entry = { x: C.x + Math.cos(inA) * C.r, z: C.z + Math.sin(inA) * C.r };
    const toCoil = Math.hypot(entry.x - A.x, entry.z - A.z);
    const spare = Math.max(0, length - toCoil - lead - drop);
    // 輪：入る所から出る所まで、余りの長さぶん回す（向きは、抜ける線につながるほう）
    let sweep = outA - inA; while (sweep > 0) sweep -= Math.PI * 2;
    const turns = Math.max(0, Math.round((spare / C.r + sweep) / (Math.PI * 2)));
    const total = sweep - turns * Math.PI * 2; const rr = Math.max(0.2, Math.min(0.7, spare / Math.abs(total || 1)));
    const m = Math.max(8, Math.round(spare / 0.04));
    const coil = [];
    for (let k = 0; k <= m; k++) {
      const t = k / m; const a = inA + total * t;
      const wob = rr * (1 + 0.09 * Math.sin(a * 0.37 + 1.1) * Math.sin(Math.PI * t));
      coil.push({ x: C.x + Math.cos(a) * wob, z: C.z + Math.sin(a) * wob, up: t * turns * HOSE.r * 1.3 });
    }
    pts.push({ x: A.x, y: A.y, z: A.z });
    for (const c of coil) pts.push({ x: c.x, y: ground(c.x, c.z) + UNDER + c.up, z: c.z, up: c.up });
    for (const q of line) pts.push({ x: q.x, y: ground(q.x, q.z) + UNDER, z: q.z });
    pts.push({ x: h.x, y: h.y, z: h.z });
    // 同じ間で粒を並べる
    let i = 0; let j = 1; let acc = 0; let cum = 0;
    const len = pts.reduce((s, q, k) => (k ? s + Math.hypot(q.x - pts[k - 1].x, q.y - pts[k - 1].y, q.z - pts[k - 1].z) : 0), 0);
    const gap = Math.min(seg, len / (n - 1));
    for (i = 0; i < n; i++) {
      const want = i * gap;
      while (j < pts.length - 1) {
        acc = Math.hypot(pts[j].x - pts[j - 1].x, pts[j].y - pts[j - 1].y, pts[j].z - pts[j - 1].z);
        if (cum + acc >= want) break;
        cum += acc; j += 1;
      }
      acc = Math.hypot(pts[j].x - pts[j - 1].x, pts[j].y - pts[j - 1].y, pts[j].z - pts[j - 1].z) || 1;
      const t = Math.min(1, Math.max(0, (want - cum) / acc)); const p = pts[j - 1]; const q = pts[j];
      x[i] = p.x + (q.x - p.x) * t; y[i] = p.y + (q.y - p.y) * t; z[i] = p.z + (q.z - p.z) * t;
      lift[i] = (p.up || 0) + ((q.up || 0) - (p.up || 0)) * t; hx[i] = x[i]; hz[i] = z[i];
    }
    pin(h, dir);
    px.set(x); py.set(y); pz.set(z);
  }

  // 2つの粒の間を直す。wa・wb：動かす割合
  function pull(a, b, want, wa, wb, onlyLong) {
    const dx = x[b] - x[a]; const dy = y[b] - y[a]; const dz = z[b] - z[a];
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6;
    if (onlyLong ? d <= want : d >= want) return;
    const k = (d - want) / d;
    x[a] += dx * k * wa; y[a] += dy * k * wa; z[a] += dz * k * wa;
    x[b] -= dx * k * wb; y[b] -= dy * k * wb; z[b] -= dz * k * wb;
  }

  function collide(box, ground) {
    for (let i = 2; i < n - 2; i++) {
      if (box && y[i] < 1 && x[i] > box.x0 && x[i] < box.x1 && z[i] > -box.half && z[i] < box.half) {
        const back = x[i] - box.x0; const a = z[i] + box.half; const b = box.half - z[i];   // 後ろ・反対の面・手前の面の、近いほうへ出す
        if (back <= a && back <= b) x[i] = box.x0; else if (a < b) z[i] = -box.half; else z[i] = box.half;
      }
      if (y[i] < 0.9 && x[i] > M.x0 && x[i] < M.x1 && z[i] > M.z0 && z[i] < M.z1) {                   // 洗浄機とタンク
        const a = z[i] - M.z0; const b = M.z1 - z[i]; const c = M.x1 - x[i];
        if (a <= b && a <= c) z[i] = M.z0; else if (c < b) x[i] = M.x1; else z[i] = M.z1;
      }
      let up = 0;
      if (lift[i] > 0) {                          // 重ねた輪：動いた分だけ、床へ下りる
        const s = Math.hypot(x[i] - hx[i], z[i] - hz[i]);
        up = lift[i] * Math.max(0, 1 - s / 0.25);
        if (up === 0) lift[i] = 0;
      }
      const floor = ground(x[i], z[i]) + UNDER + up;
      if (y[i] < floor) y[i] = floor;
    }
  }

  // 粒 i を元の所へ戻しても、となりとの間が伸びないか
  function near(i, j) {
    const dx = px[i] - x[j]; const dy = y[i] - y[j]; const dz = pz[i] - z[j]; const m = seg * 1.06;
    return dx * dx + dy * dy + dz * dz < m * m;
  }

  // 1コマ進める。h：手もとの付け根、dir：そこから出る向き、box：タイヤの外形 { x0, x1, half }（いなければ null）
  function step(rawDt, h, dir, { box = null, ground }) {
    const dt = Math.min(1 / 30, Math.max(0, rawDt));
    const fall = G * dt * dt;
    for (let i = 2; i < n - 2; i++) {
      const onFloor = y[i] <= ground(x[i], z[i]) + UNDER + lift[i] + 0.004;
      const vx = onFloor ? 0 : (x[i] - px[i]) * AIR; const vy = onFloor ? 0 : Math.min(0, y[i] - py[i]) * 0.98;   // 上向きの勢いは持たせない（引き寄せの直しが、はね上がりに化けるのを防ぐ）
      const vz = onFloor ? 0 : (z[i] - pz[i]) * AIR;
      px[i] = x[i]; py[i] = y[i]; pz[i] = z[i]; floorNow[i] = onFloor ? 1 : 0;
      x[i] += vx; y[i] += vy - (onFloor ? 0 : fall); z[i] += vz;
    }
    pin(h, dir);
    for (let k = 0; k < ITER; k++) {
      // 手のほうから順に引き寄せる（引かれた所だけが動く）→ 機械のほうからも合わせる
      for (let i = n - 3; i > 1; i--) pull(i, i + 1, seg, 1, 0, true);
      for (let i = 2; i < n - 2; i++) pull(i, i - 1, seg, 1, 0, true);
      for (let i = 2; i < n - 4; i++) pull(i, i + 2, seg * BEND, 0.25, 0.25, false);
      collide(box, ground);
    }
    // 床のこすれ：少し押された・引かれただけの所は、元の所にとどまる（これが無いと、垂れた重みで少しずつ送り出されてしまう）
    for (let i = 2; i < n - 2; i++) {
      if (!floorNow[i]) continue;
      const mx = x[i] - px[i]; const mz = z[i] - pz[i];
      if (mx * mx + mz * mz < GRIP * GRIP && near(i, i - 1) && near(i, i + 1)) { x[i] = px[i]; z[i] = pz[i]; if (y[i] < py[i] + GRIP) y[i] = py[i]; }
    }
  }

  return { n, seg, x, y, z, hand, lay, step };
}
