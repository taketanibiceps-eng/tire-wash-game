// 採点。かかった時間と洗い残しから、S〜E のランクを付ける。画面を持たない。

export const RANKS = ['S', 'A', 'B', 'C', 'D', 'E'];

const PENALTY_PER_MISTAKE = 10; // 間違い1回につき足す秒数
const TIME_FULL = 150;          // この秒数までなら、時間の点は満点
const TIME_ZERO = 420;          // この秒数を超えると、時間の点は0
const CLEAN_MAX = 60;           // きれいさの点（満点）
const TIME_MAX = 40;            // 時間の点（満点）
const TIRE_WEIGHT = 0.6;        // 洗い残しの重み：タイヤ6、床4（道路を汚すのはタイヤの泥）
const WALK_SPEED = 1.6;         // 歩く速さ（m/秒）

// タイヤの洗い残し（0〜1）。厚くたまった所も、1か所ぶんとして数える
export function tireLeftover(mud) {
  return mud.zones.reduce((sum, z) => sum + Math.min(1, z.amount), 0) / mud.zones.length;
}

// 床の洗い残し（0〜1）
export function floorLeftover(floor) {
  let sum = 0;
  for (const a of floor.cells) sum += Math.min(1, a);
  return sum / floor.cells.length;
}

// seconds：かかった秒、mistakes：間違いの回数、tireLeft・floorLeft：洗い残し（0〜1）
// timeFull・timeZero：時間の点の基準（秒）。VR版は歩く分・6本分だけ長いので、別の値を渡す
export function score({ seconds, mistakes, tireLeft, floorLeft, timeFull = TIME_FULL, timeZero = TIME_ZERO }) {
  const penaltySeconds = mistakes * PENALTY_PER_MISTAKE;
  const total = seconds + penaltySeconds;
  const left = TIRE_WEIGHT * tireLeft + (1 - TIRE_WEIGHT) * floorLeft;
  const cleanPoints = CLEAN_MAX * (1 - left) * (1 - left);
  const timePoints = TIME_MAX * Math.min(1, Math.max(0, (timeZero - total) / (timeZero - timeFull)));
  const points = Math.round(cleanPoints + timePoints);
  let rank = 'E';
  if (points >= 92 && left <= 0.02) rank = 'S';       // S は、ほぼ洗い残しなしが条件
  else if (points >= 82 && left <= 0.08) rank = 'A';  // A は、洗い残しがわずかまで
  else if (points >= 70) rank = 'B';
  else if (points >= 58) rank = 'C';
  else if (points >= 45) rank = 'D';
  return { rank, points, cleanPoints, timePoints, penaltySeconds, totalSeconds: total, left };
}

// 歩く時間（秒）。離れているほど長い。近くても 0.6 秒はかかる
export function walkSeconds(distance) {
  return Math.max(0.6, distance / WALK_SPEED);
}

// 秒 → 「分:秒.1桁」
export function formatTime(seconds) {
  const tenths = Math.floor(seconds * 10);
  const m = Math.floor(tenths / 600);
  const s = Math.floor((tenths % 600) / 10);
  return m + ':' + String(s).padStart(2, '0') + '.' + (tenths % 10);
}
