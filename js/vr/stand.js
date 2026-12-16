// 立ち位置の決まり。画面を持たない。
// x は車の進む向き、z は車の横（+z が運転席の側・排水溝の側）。tx は車の位置。



export const TRUCK_BOX = { front: 3.7, rear: 3.7, half: 1.3 }; // 車の外形（車の位置から前・後ろ・横）
export const NEAR_M = 1.2;      // 動いている車に、これより近づいたら間違い
export const SIGNAL_M = 2.0;    // 合図は、車からこれだけ離れて出す（スマホ版の合図の位置は2.4m、洗う位置は1.7m）
export const PATH_M = 6;        // 車の前、これ以内の進路に入ったら間違い
export const PATH_HALF = 1.6;   // 進路の幅（片側）
export const SEEN_AHEAD = 1.5;  // 車の位置からこれより前にいれば、運転手から見える（運転席は +2.5）
export const BODY = 0.35;       // 自分の体の幅（半分）
export const AREA = { x0: -11.5, x1: 9.0, z0: -5.9, z1: 6.3 };  // 歩ける範囲（仮囲い・門の内側）
export const SPAWN = { x: 7.6, z: 3.7, yawDeg: 90 };             // 合図の位置（車の前方、進路の外）。入ってくる車のほうを向く
export const BLOCKS = [{ x0: -9.9, x1: -6.8, z0: 3.1, z1: 4.7 }]; // 高圧洗浄機と水タンク

// 車の外形までの距離（車の中は0）
export function distToTruck(px, pz, tx) {
  const dx = Math.max(0, px - tx - TRUCK_BOX.front, tx - TRUCK_BOX.rear - px);
  const dz = Math.max(0, Math.abs(pz) - TRUCK_BOX.half);
  return Math.hypot(dx, dz);
}

// 車の前の進路の中か
export function inPath(px, pz, tx) {
  const ahead = px - (tx + TRUCK_BOX.front);
  return px > tx && ahead < PATH_M && Math.abs(pz) < PATH_HALF;
}

// 動いている車に対して、いてはいけない所か
export function inDanger(px, pz, tx) {
  return distToTruck(px, pz, tx) < NEAR_M || inPath(px, pz, tx);
}

// 合図が運転手に見えるか：車から離れていて、運転席より前にいる
export function seenByDriver(px, pz, tx) {
  return px - tx >= SEEN_AHEAD && distToTruck(px, pz, tx) >= SIGNAL_M && !inPath(px, pz, tx);
}

// 「少し前へ」のあとの「止まれ」が、運転手に見えるか。startTx：前へ出はじめたときの車の位置。
// 合図を出した所から動かなければ、車が前へ出たぶん、自分は運転席の横より後ろになる。
// 運転手は止める合図を待って見ているので、出したときに見える所にいて、車に近づきすぎていなければ通す
export function seenForStop(px, pz, tx, startTx) {
  return seenByDriver(px, pz, tx) || (seenByDriver(px, pz, startTx) && !inDanger(px, pz, tx));
}

function blocked(x, z, tx) {
  if (tx !== null && x > tx - TRUCK_BOX.rear - BODY && x < tx + TRUCK_BOX.front + BODY && Math.abs(z) < TRUCK_BOX.half + BODY) return true;
  for (const b of BLOCKS) if (x > b.x0 - BODY && x < b.x1 + BODY && z > b.z0 - BODY && z < b.z1 + BODY) return true;
  return false;
}

// from から to へ歩く。通れない所へは入らない（横と前後を別々に試すので、壁に沿って進める）。
// tx：車の位置。車がいないときは null
export function step(from, to, tx) {
  const clampX = (x) => Math.min(AREA.x1, Math.max(AREA.x0, x));
  const clampZ = (z) => Math.min(AREA.z1, Math.max(AREA.z0, z));
  let x = clampX(to.x);
  if (blocked(x, from.z, tx)) x = from.x;
  let z = clampZ(to.z);
  if (blocked(x, z, tx)) z = from.z;
  return { x, z };
}

// 目から板の角（points）まで見通せるか。車体か奥の仮囲いに当たるときは、その手前までの割合（0.3〜1）。
// 板を、この割合だけ目に近づけて同じ割合で小さくすると、見た目の大きさは変わらず、めり込まない
const FENCE_Z = -6.5; const CAB_TOP = 3.2;
export function clearRatio(eye, points, truckX) {
  const box = [[truckX - TRUCK_BOX.rear, truckX + TRUCK_BOX.front, 'x'], [0.2, CAB_TOP, 'y'], [-TRUCK_BOX.half, TRUCK_BOX.half, 'z']];
  let best = 1;
  for (const p of points) {
    let t0 = 0; let t1 = 1; let ok = true;
    for (const [lo, hi, k] of box) {
      const d = p[k] - eye[k];
      if (Math.abs(d) < 1e-9) { if (eye[k] < lo || eye[k] > hi) ok = false; continue; }
      const a = (lo - eye[k]) / d; const b = (hi - eye[k]) / d;
      t0 = Math.max(t0, Math.min(a, b)); t1 = Math.min(t1, Math.max(a, b));
    }
    if (ok && t0 <= t1 && t0 > 0) best = Math.min(best, t0 * 0.9);
    if (p.z < FENCE_Z) best = Math.min(best, ((FENCE_Z - eye.z) / (p.z - eye.z)) * 0.9);
  }
  return Math.max(0.3, best);
}
