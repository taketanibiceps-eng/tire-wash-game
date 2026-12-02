// 水の飛び方。画面を持たない。
// ガンの口から円すい状に広がる。近いほど狭く強く、離れるほど広く弱い。
// 直射〜拡散の5段階（nozzle.js）の値は、「1.2m 離れた所」での広がりとして使う。

import { nozzleAt } from '../nozzle.js';

export const JET = {
  ref: 1.2,     // nozzle.js の広がりになる距離（m）
  min: 0.8,     // これより近くても、広がりはここまでしか狭くならない
  full: 1.5,    // ここまでは強さそのまま
  max: 4.0,     // ここで届かなくなる
};

// level：ガンの段階（1〜5）、distance：口から当たる所までの距離（m）
export function jetAt(level, distance) {
  const n = nozzleAt(level);
  const d = Math.min(JET.max, Math.max(JET.min, distance));
  const wide = d / JET.ref;
  const strength = distance >= JET.max ? 0 : distance <= JET.full ? 1 : 1 - (distance - JET.full) / (JET.max - JET.full);
  return {
    reach: distance < JET.max,
    radius: n.tireRadius * wide,
    pressure: n.pressure * strength,
    floorReach: Math.min(1.6, Math.max(0.1, n.floorReach * wide)),
    floorPush: n.floorPush * strength,
  };
}

// 水の当たる範囲（半径1の円）の中で、当たりを調べる点。真ん中、内まわり6点、外まわり10点
export function ringOffsets() {
  const pts = [[0, 0]];
  for (const [r, n] of [[0.5, 6], [1, 10]]) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      pts.push([Math.cos(a) * r, Math.sin(a) * r]);
    }
  }
  return pts;
}

// 床の泥を排水溝（+z）へ押す強さ（0〜1）。水の向き（水平の成分）が排水溝を向いているほど強い
export function drainPush(dirX, dirZ) {
  const len = Math.hypot(dirX, dirZ);
  if (len < 1e-6) return 0;
  return Math.max(0, dirZ / len);
}
