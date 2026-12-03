// 合図のときの左手。合図（止まれ・少し前へ・洗浄完了）は、必ず左手を上げて、運転手に分かるように出す。画面を持たない。
// パソコンでは自分の手が見えないので、左手がレバーを離れて上がる所を描く。VRでは描かない（自分の左手を上げる）。

const POSE = { 'signal:stop': 'stop', 'signal:forward': 'forward', 'signal:done': 'done' };
export const RAISE_HOLD = 2.0;     // 上げている時間（秒）
const UP_RATE = 9;                 // 上げる速さ
const DOWN_RATE = 6;               // 下げる速さ

// そのボタンで左手を上げて見せるなら、手の形（'stop'｜'forward'｜'done'）。見せないなら null
export function signalHand(mode, id) {
  return mode === 'desktop' ? POSE[id] || null : null;
}

// 手の上げ具合を、dt 秒ぶん進める。h：{ pose, left（上げておく残り秒）, amount（0＝下げた〜1＝上げきった） }
export function raiseStep(h, dt) {
  if (!h.pose) return { pose: null, left: 0, amount: 0 };
  const left = Math.max(0, h.left - dt);
  const target = left > 0 ? 1 : 0;
  const amount = h.amount + (target - h.amount) * Math.min(1, dt * (target ? UP_RATE : DOWN_RATE));
  if (!target && amount < 0.01) return { pose: null, left: 0, amount: 0 };
  return { pose: h.pose, left, amount };
}
