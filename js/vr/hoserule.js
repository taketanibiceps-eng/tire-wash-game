// 高圧洗浄機とガンをつなぐホースの決まり。画面を持たない（動きの計算は rope.js、絵は hosemesh.js）。
// 2026-12-16 の決まり：反対側を洗ってダンプの前を通ろうとすると、ホースが足らず進めない。必ずダンプの後ろに回る。
//
// ひもの計算だけで止めると、ダンプが手前で止まったときに長さが余って、前へ出られてしまう。
// そこで、通れるかどうかはここで決める：
//   ・ダンプの前の帯（車の幅＋体の幅）には、どちらの面からも入れない
//   ・反対の面では、後ろを回したホースの長さの限り（hoseLimit）より先へ行けない
import { TRUCK_BOX, BODY, AREA, PATH_M } from './stand.js';
import { WASHER } from '../sitelayout.js';

export { WASHER };

export const HOSE = {
  length: 22,                                   // ホースの長さ（m）
  seg: 0.16,                                    // ひもの粒の間
  r: 0.0125,                                    // ホースの太さ（半径）
  // 機械の吐出口の先と、その向き（機械の形は blender/washer_vr.py。口の先は、機械の前へ 0.49m・高さ 0.27m）
  anchor: { x: WASHER.x + 0.49 * Math.cos(WASHER.rotY), y: 0.27, z: WASHER.z - 0.49 * Math.sin(WASHER.rotY) },
  anchorDir: { x: Math.cos(WASHER.rotY), y: 0, z: -Math.sin(WASHER.rotY) },
  coil: { x: -5.75, z: 4.45, r: 0.42 },         // 丸めて置く所（機械の隣）
  rear: -2.8, front: 3.1, half: 1.2,            // ホースが引っかかるタイヤの外形（車の位置から）
  machine: { x0: -9.35, x1: -7.2, z0: 3.45, z1: 4.3 },   // 洗浄機とタンク。ホースはこの中を通らない
};
const FAR_REACH = { dx: 4.5, z: -3.7 };         // 反対の面で、いちばん前まで行ける所（合図の位置の少し先）
const BAND = TRUCK_BOX.half + BODY;             // 前の帯の幅（片側）
const PUSH = 0.35;                              // 歩く向きのうち、これ以上が「横切る」向きなら、横切ろうとしたとみなす

// 機械から p まで、ぴんと張ったときの通り道。前は通れないので、反対の面へは必ず後ろの角を回る
export function hosePath(p, tx) {
  const a = HOSE.anchor;
  const line = (...pts) => {
    let length = 0;
    for (let i = 1; i < pts.length; i++) length += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
    return { points: pts, length };
  };
  const from = { x: a.x, z: a.z };
  if (tx === null || p.z >= 0) return line(from, p);
  const xr = tx + HOSE.rear;
  if (p.x <= xr) return line(from, p);
  const zAt = a.z + ((p.z - a.z) * (xr - a.x)) / (p.x - a.x);     // 後ろの端の線を横切る所
  if (zAt <= -HOSE.half) return line(from, p);
  return line(from, { x: xr, z: -HOSE.half }, p);
}

export function hoseLimit(tx) {
  return hosePath({ x: tx + FAR_REACH.dx, z: FAR_REACH.z }, tx).length + 0.2;
}

// from から to へ歩くとき、ホースで止められるか。戻り：{ x, z, why }。why：null｜'front'（前を横切る）｜'short'（長さが足りない）
// ahead：車の位置から、どれだけ前から先を「前」とみなすか
export function hoseGuard(from, to, tx, { ahead = 2 } = {}) {
  if (tx === null) return { x: to.x, z: to.z, why: null };
  let { x, z } = to; let why = null;
  const move = Math.hypot(to.x - from.x, to.z - from.z) || 1;
  if (x > tx + ahead && Math.abs(z) < BAND && Math.abs(z) < Math.abs(from.z)) {
    if (Math.abs(from.z) - Math.abs(z) > move * PUSH) why = 'front';
    z = from.z;
  }
  const path = hosePath({ x, z }, tx);
  const inBand = x > tx + 2 && Math.abs(z) < BAND;      // 部屋の中を歩いて、前へ入ってしまったとき：出るのは止めない
  if (path.points.length > 2 && !inBand) {
    const over = path.length - hoseLimit(tx);
    if (over > 0 && path.length > hosePath(from, tx).length) {
      const c = path.points[1]; const d = Math.hypot(x - c.x, z - c.z);
      if (over > move * PUSH && !why) why = 'short';
      const k = Math.max(0, (d - over) / d);
      x = c.x + (x - c.x) * k; z = c.z + (z - c.z) * k;
    }
  }
  return { x: Math.min(AREA.x1, x), z, why };
}

// いつ止めるか。止めない場面は null
//   止まっている間：車のすぐ前から先
//   前へ出している間：車の6m先まで入ると「動いている車に近づいた」の間違いになる（今までどおり）。その先だけ止める
//   入ってくる間・出ていったあと：止めない
export function hoseRule(state, sideBrake) {
  if (sideBrake && ['wash1', 'short', 'wash2', 'ack'].includes(state)) return { ahead: 2 };
  if (state === 'moving') return { ahead: TRUCK_BOX.front + PATH_M };
  return null;
}

// 前の帯の中に入っているか（VRで、部屋の中を実際に歩いて入ったとき）
export function inFront(p, tx, { ahead }) {
  return p.x > tx + ahead && Math.abs(p.z) < TRUCK_BOX.half;
}

// 床の高さ。敷鉄板・溝のふたの上は、少し高い
export function groundAt(x, z) {
  if (x > -8.9 && x < 9.4 && z > -2.52 && z < 3.28) return 0.088;
  return x <= -8.9 && Math.abs(z) < 1.524 ? 0.088 : 0;
}

// 警告を出すか。1回出したら、そこから1m離れるまでは出さない
export function createWarner(leaveM = 1.0) {
  let at = null;
  return {
    step({ why, x, z }) {
      if (at && Math.hypot(x - at.x, z - at.z) > leaveM) at = null;
      if (!why || at) return false;
      at = { x, z };
      return true;
    },
    reset() { at = null; },
  };
}
