// VR版：右スティックで向きを変える決まり。倒している間、倒した量に応じた速さで滑らかに回る。
// （30度ずつ飛ぶ作りは、カクカクするのでやめた。2026-12-10）

export const TURN = {
  dead: 0.15,          // スティックの遊び
  maxDegPerSec: 90,    // いっぱいに倒したときの速さ（度/秒）
};

// 回る速さ（度/秒）。左がプラス、右がマイナス
export function turnRate(stickX) {
  const a = Math.min(1, Math.abs(stickX));
  if (a <= TURN.dead) return 0;
  const rate = ((a - TURN.dead) / (1 - TURN.dead)) * TURN.maxDegPerSec;
  return stickX > 0 ? -rate : rate;
}

// 1コマで回る量（度）
export function turnStep(stickX, dt) {
  const r = turnRate(stickX);
  return r === 0 ? 0 : r * dt;
}
