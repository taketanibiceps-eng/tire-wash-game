// 合図のときの左手。合図（止まれ・少し前へ・洗浄完了）は、必ず左手を上げて、運転手に分かるように出す。画面を持たない。
// パソコンでは自分の手が見えないので、左手がレバーを離れて上がる所を描く。
// VRでは描かない。自分の左手（左のコントローラー）を上げている間だけ、合図が通る。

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

// ---- VR：自分の左手を上げているか ----
// 目の高さからの差（m）。これより上なら「上げている」。目から肩までがおよそ 0.25m なので、肩のあたりより上。
// 【実機では未確認】高すぎて合図が出しにくいときは、この数字を下げる（−0.35 で胸の上）
export const RAISE_MIN = -0.25;
const RAISE_SLACK = 0.05;          // 上げたあとは、これだけ下がっても「上げている」のまま（境目でちらつかない）

// handY：左手の高さ、headY：目の高さ（どちらも同じ基準。見つからなければ null）、was：直前に上げていたか
export function handRaised(handY, headY, was = false) {
  if (handY == null || headY == null) return false;
  return handY - headY >= RAISE_MIN - (was ? RAISE_SLACK : 0);
}

// 合図を出せるか。VRでは左手を上げている間だけ。パソコンでは、いつでも（キーを押すと、手が上がる）
export function signalAllowed(mode, raised) { return mode !== 'xr' || !!raised; }
