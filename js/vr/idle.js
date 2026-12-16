// 立っている人の、じっとしている間の動き。顔を相手へ向ける・体がわずかに揺れる。
// 顔の座標：+Z が正面、+Y が上。yaw は上から見て左まわりがプラス
const DEG = Math.PI / 180;
export const HEAD = { maxYaw: 60 * DEG, giveUp: 115 * DEG, maxPitch: 16 * DEG, perSec: 3 };

// target：首から見た相手の位置
export function headStep(now, target, dt) {
  let yaw = Math.atan2(target.x, target.z);
  let pitch = -Math.atan2(target.y, Math.hypot(target.x, target.z));
  if (Math.abs(yaw) > HEAD.giveUp) { yaw = 0; pitch = 0; }
  yaw = Math.max(-HEAD.maxYaw, Math.min(HEAD.maxYaw, yaw));
  pitch = Math.max(-HEAD.maxPitch, Math.min(HEAD.maxPitch, pitch));
  const k = 1 - Math.exp(-HEAD.perSec * dt);
  return { yaw: now.yaw + (yaw - now.yaw) * k, pitch: now.pitch + (pitch - now.pitch) * k };
}

// 体重を移す揺れと、息。t：秒、seed：人ごとのずれ
export function sway(t, seed) {
  return {
    roll: (0.55 * Math.sin(t * 0.63 + seed) + 0.25 * Math.sin(t * 1.37 + seed * 2)) * DEG,
    lean: (0.35 * Math.sin(t * 0.47 + seed * 3) + 0.25 * Math.sin(t * 1.55)) * DEG,
  };
}
