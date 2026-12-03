// ガンの先のバー（直射〜拡散を調節する）の決まり。画面を持たない。
// 左手の傾き（度）：0＝まっすぐ、マイナス＝前（ガンの先のほう）へ倒す、プラス＝後ろ（手前）へ倒す。
// 段：1＝直射 … 3＝中間 … 5＝拡散

export const LEVER = {
  fullDeg: 30,   // これだけ倒すと、いっぱい（前で直射、後ろで拡散）
  slackDeg: 3,   // 段の境目の遊び（手のゆれで切り替わらないように）
  levels: 5,
};

const MID = (LEVER.levels + 1) / 2;
const STEP = LEVER.fullDeg / (MID - 1); // 1段ぶんの角度

// 傾きから段を決める。prev：今の段（境目の遊びに使う。無ければ遊びなし）
export function levelFromTilt(deg, prev = null) {
  const raw = MID + deg / STEP;
  if (prev !== null && Math.abs(raw - prev) < 0.5 + LEVER.slackDeg / STEP) return prev;
  return Math.min(LEVER.levels, Math.max(1, Math.round(raw)));
}

// その段のときの、バーの絵の傾き（度）
export function leverDeg(level) {
  return (level - MID) * STEP;
}
