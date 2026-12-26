// 先輩の動きの決まり。画面を持たない（形と描き方は senpai.js）。
// 体の座標：+Z が正面、+X が本人の左、+Y が上
import { AXLE_X, WHEEL_RADIUS } from '../truck.js';
import { sectorCenterDeg } from '../mud.js';

export const WALK = { speed: 1.9, gap: 1.0, stride: 1.55, turn: 7 };   // 歩く速さ・洗う係から離れる距離・2歩の長さ・向きを変える速さ
const DEG = Math.PI / 180;
const HIP = 0.48;          // ももの振り（ラジアン）。2歩の長さ stride と合わせる（合わないと、足がすべって見える）

// 先輩の関節の位置（m。腕を少し開いて立った形）。blender/senpai.py で作った形と同じ数字（tests/vr_senpai.test.js が見る）
export const REST = {
  Body: [0.0000, 0.9205, -0.0049],
  Spine: [0.0000, 1.0778, -0.0321],
  Chest: [0.0000, 1.1327, -0.0574],
  Neck: [0.0000, 1.4706, 0.0001],
  Head: [0.0000, 1.5608, 0.0352],
  ClavL: [0.0227, 1.3931, 0.0131],
  ClavR: [-0.0227, 1.3931, 0.0131],
  UpperL: [0.1818, 1.3642, 0.0005],
  UpperR: [-0.1818, 1.3642, 0.0005],
  ForeL: [0.3716, 1.1601, 0.0111],
  ForeR: [-0.3716, 1.1601, 0.0111],
  HandL: [0.4985, 1.0361, 0.1973],
  HandR: [-0.4985, 1.0361, 0.1973],
  ThighL: [0.1157, 0.8967, -0.0162],
  ThighR: [-0.1157, 0.8967, -0.0162],
  ShinL: [0.1534, 0.5072, 0.0167],
  ShinR: [-0.1534, 0.5072, 0.0167],
  FootL: [0.1761, 0.0684, -0.0077],
  FootR: [-0.1761, 0.0684, -0.0077],
  PalmL: [0.4213, 0.9725, 0.1953],
  FingersL: [0.5425, 0.9881, 0.2757],
};

// 行き先へ1コマ歩く。me：洗う係の位置（重ならないよう、よける）
export function walkStep(p, to, me, dt) {
  const dx = to.x - p.x; const dz = to.z - p.z; const d = Math.hypot(dx, dz);
  const go = Math.min(d, WALK.speed * dt);
  let x = p.x + (d > 1e-6 ? (dx / d) * go : 0); let z = p.z + (d > 1e-6 ? (dz / d) * go : 0);
  if (me) {
    const ax = x - me.x; const az = z - me.z; const near = Math.hypot(ax, az);
    if (near < WALK.gap) {
      // まわりこむ：離れながら、行き先に近いほうの横へ。どちらも同じなら、車から遠いほう（+z）へ
      const ux = near > 1e-6 ? ax / near : 0; const uz = near > 1e-6 ? az / near : 1;
      let tx = -uz; let tz = ux; const toward = d > 1e-6 ? (tx * dx + tz * dz) / d : 0;
      if (Math.abs(toward) > 0.25 ? toward < 0 : tz < 0) { tx = -tx; tz = -tz; }
      const push = Math.min(WALK.gap - near, WALK.speed * dt); const slide = d > 0.3 ? WALK.speed * dt : 0;
      x = p.x + ux * push + tx * slide; z = p.z + uz * push + tz * slide;
    }
  }
  const step = Math.hypot(x - p.x, z - p.z); const max = WALK.speed * dt;
  if (step > max && step > 0) { x = p.x + ((x - p.x) * max) / step; z = p.z + ((z - p.z) * max) / step; }
  const went = Math.hypot(x - p.x, z - p.z);
  return { x, z, walked: p.walked + went, moving: went > WALK.speed * dt * 0.2 && dt > 0, left: Math.hypot(to.x - x, to.z - z) };
}

// 体の向き（ラジアン）を、近いほうへ回す
export function turnTo(yaw, want, dt) {
  let d = (want - yaw) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2;
  return yaw + d * (1 - Math.exp(-WALK.turn * dt));
}

// 腕：肩 s から手首 t へ。ひじの位置 e と、届く所の手首 w。pole：ひじを張り出す向き
export function elbow(s, t, a, b, pole) {
  let x = t.x - s.x; let y = t.y - s.y; let z = t.z - s.z;
  const len = Math.hypot(x, y, z) || 1e-6; x /= len; y /= len; z /= len;
  const d = Math.min(a + b - 1e-4, Math.max(Math.abs(a - b) + 0.05, len));
  const k = pole.x * x + pole.y * y + pole.z * z;
  let px = pole.x - x * k; let py = pole.y - y * k; let pz = pole.z - z * k;
  const pl = Math.hypot(px, py, pz) || 1; px /= pl; py /= pl; pz /= pl;
  const c = (a * a + d * d - b * b) / (2 * a * d); const h = Math.sqrt(Math.max(0, 1 - c * c));
  return {
    e: { x: s.x + (x * c + px * h) * a, y: s.y + (y * c + py * h) * a, z: s.z + (z * c + pz * h) * a },
    w: { x: s.x + x * d, y: s.y + y * d, z: s.z + z * d },
  };
}

// 足の曲げ（ラジアン）。walked：歩いた長さ、amount：歩いている度合い（0〜1）。hip：前へ出すとプラス、knee：後ろへ曲げるとプラス
export function legPose(walked, amount) {
  const f = (walked / WALK.stride) * Math.PI * 2; const s = Math.sin(f); const c = Math.cos(f);
  const knee = (sn, cs) => (0.10 + 0.75 * Math.max(0, cs) ** 1.5 * (sn < 0.75 ? 1 : 0.6)) * amount;
  return { hipL: HIP * s * amount, hipR: -HIP * s * amount, kneeL: knee(s, c), kneeR: knee(-s, -c), bob: -0.018 * Math.abs(s) * amount };
}

// 足を前後に開いて腰を落とす：足首を、真下から前へ dz・上へ drop の所に置く。a：ももの長さ、b：すねの長さ
export function legReach(dz, drop, a, b) {
  const down = a + b - drop; const d = Math.min(a + b, Math.hypot(dz, down));
  const cosK = (a * a + b * b - d * d) / (2 * a * b); const knee = Math.PI - Math.acos(Math.max(-1, Math.min(1, cosK)));
  const lean = Math.atan2(b * Math.sin(knee), a + b * Math.cos(knee));
  return { hip: Math.atan2(dz, down) + lean, knee };
}

// 見本で洗う所：そのタイヤの、いちばん上の泥。tx：車の位置。無ければ null
export function nextZone(mud, wheel, tx) {
  let best = null;
  for (const z of mud.zones) {
    if (z.wheel !== wheel || z.amount <= 0 || !mud.isReachable(z.id)) continue;
    const h = mud.heightOf(z.id);
    if (!best || h > best.h + 1e-6) best = { z, h };
  }
  if (!best) return null;
  const { z } = best; const ax = tx + AXLE_X[wheel]; const pos = { x: ax, y: WHEEL_RADIUS + 0.07, z: 1.2 };
  if (z.kind === 'house') pos.y = 1.2;
  if (z.kind === 'tread') {
    const a = (sectorCenterDeg(z.sector) - (tx / WHEEL_RADIUS) / DEG) * DEG;
    pos.x += Math.cos(a) * 0.44; pos.y += Math.sin(a) * 0.44;
  }
  return { id: z.id, pos };
}

// 床を流す見本：t 秒たったときに水を当てる所。左右に振りながら、手前から排水溝（+z）へ押していく。x：先輩の立つ所
const SWEEP = { sec: 9, side: 0.9, swing: 2.4, from: 0.1, to: 2.1 };
export function floorAim(t, x) {
  return { x: x + SWEEP.side * Math.sin(t * SWEEP.swing), y: 0.09, z: SWEEP.from + (SWEEP.to - SWEEP.from) * ((t % SWEEP.sec) / SWEEP.sec) };
}
