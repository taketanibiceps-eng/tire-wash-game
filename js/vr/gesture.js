// VR：左手の動きで出す合図の決まり。画面を持たない。
//   上げたまま止める → 動いている車には「止まれ」、止まっている車には「洗浄完了」
//   上げて手招き     → 「少し前へ」
// 【実機では未確認】止める時間・振り幅の数字は、ゴーグルで試して直す。

import { handRaised } from './signalhand.js';

export const GESTURE = {
  holdSec: 0.8,            // 上げて止めてから、合図になるまで
  waveStillSec: 0.5,       // 前へ出している間：手をこれだけ止めたら「手招きをやめた」
  waveStopSec: 0.8,        // 同じく、止めきらなくても、最後の1振りからこれだけたったら「やめた」
  holdAfterWaveSec: 0.45,  // 手招きのあとは、これだけ止めれば「止める」（前へ出している車を、早く止められるように）
  stillM: 0.035,           // これより動いたら「止めていない」
  stillDeg: 12,
  swingM: 0.05,            // 手招きの1振りに数える幅（位置）
  swingDeg: 18,            // 同じく、手首の傾き
  waveSwings: 3,           // この回数の振りで「手招き」
  waveWindowSec: 1.5,      // この時間の中で数える
  headClearM: 0.17,        // 顔からこれだけ離れている（ゴーグルを直す手は、数えない）
  aboveHeadM: 0.1,         // 目よりこれだけ上なら、顔に近くてもよい
};

// 左手が「上げている」所にあるか。dy：手の高さ − 目の高さ、horiz：頭からの水平の距離（m）。was：直前に上げていたか
export function inRaiseZone({ dy, horiz }, was = false) {
  if (!handRaised(dy, 0, was)) return false;
  return dy >= GESTURE.aboveHeadM || horiz >= GESTURE.headClearM;
}

// 1本の軸の「振り」を数える。行って戻るたびに1回
function swingCounter(threshold) {
  let ext = null; let dir = 0;
  let lo = 0; let hi = 0;   // 向きが決まるまでの、動いた幅
  return {
    reset() { ext = null; dir = 0; },
    // 戻り：この値で、振りが1回数えられたか
    push(v) {
      if (ext === null) { ext = v; lo = v; hi = v; return false; }
      if (dir === 0) {
        // はじめの向き：上げた所を真ん中に小さく振っても拾えるよう、動いた幅（行き帰り）で決める
        lo = Math.min(lo, v); hi = Math.max(hi, v);
        if (hi - lo >= threshold) { dir = v === hi ? 1 : -1; ext = v; }
        return false;
      }
      if ((v - ext) * dir > 0) { ext = v; return false; }
      if ((ext - v) * dir >= threshold) { dir = -dir; ext = v; return true; }
      return false;
    },
  };
}

// 上げている間の左手を、1コマずつ渡す。合図になったコマで 'hold'（止めた）か 'wave'（手招き）を返す。
// 手を下げたら reset() を呼ぶ。
export function createGesture() {
  const axes = { x: swingCounter(GESTURE.swingM), y: swingCounter(GESTURE.swingM), z: swingCounter(GESTURE.swingM), pitch: swingCounter(GESTURE.swingDeg) };
  let swings = { x: [], y: [], z: [], pitch: [] };
  let clock = 0;
  let anchor = null;      // 止めている所（ここから動いたら、数え直す）
  let stillSec = 0;
  let last = null;        // 直前に出した合図。同じものを続けては出さない
  let lastSwing = 0;      // 最後に1振りを数えた時刻

  function reset() {
    for (const a of Object.values(axes)) a.reset();
    swings = { x: [], y: [], z: [], pitch: [] };
    clock = 0; anchor = null; stillSec = 0; last = null; lastSwing = 0;
  }

  // pos：左手の位置（m。歩いても変わらない、体のまわりの座標）、pitchDeg：左手の傾き（度）
  function step({ dt, pos, pitchDeg = 0 }) {
    clock += dt;
    const now = { x: pos.x, y: pos.y, z: pos.z, pitch: pitchDeg };

    // 止めているか
    if (!anchor) { anchor = now; stillSec = 0; }
    const moved = Math.hypot(now.x - anchor.x, now.y - anchor.y, now.z - anchor.z);
    if (moved > GESTURE.stillM || Math.abs(now.pitch - anchor.pitch) > GESTURE.stillDeg) { anchor = now; stillSec = 0; }
    else stillSec += dt;

    // 振りを数える
    let most = 0;
    for (const k of Object.keys(axes)) {
      if (axes[k].push(now[k])) { swings[k].push(clock); lastSwing = clock; }
      swings[k] = swings[k].filter((t) => clock - t <= GESTURE.waveWindowSec);
      most = Math.max(most, swings[k].length);
    }

    if (last !== 'wave' && most >= GESTURE.waveSwings) {
      last = 'wave';
      return 'wave';
    }
    const need = last === 'wave' ? GESTURE.holdAfterWaveSec : GESTURE.holdSec;
    if (last !== 'hold' && stillSec >= need) {
      last = 'hold';
      for (const k of Object.keys(swings)) swings[k] = [];
      return 'hold';
    }
    return null;
  }

  // 前へ出している間、まだ手招きしているか。手を止めた（waveStillSec）か、振りが途切れた（waveStopSec）ら false
  const waving = () => stillSec < GESTURE.waveStillSec && clock - lastSwing <= GESTURE.waveStopSec;

  return { step, reset, waving };
}

const MOVING = ['incoming'];                    // 車が入ってくる場面（上げて止めると「止まれ」）
const STOPPED = ['wash1', 'short', 'wash2'];    // 車が止まっている場面

// 左手の動きが、その場面でどの合図になるか。合図にならなければ null
export function gestureSignal(gesture, state) {
  // 床を洗う場面（車はもういない）では、上げて止めると「洗い終わり」。講評のあとは「もう一回」
  if (gesture === 'hold') return MOVING.includes(state) ? 'signal:stop' : STOPPED.includes(state) ? 'signal:done' : { floor: 'finish', result: 'retry' }[state] || null;
  if (gesture === 'wave') return state === 'incoming' || STOPPED.includes(state) ? 'signal:forward' : null;
  return null;
}

// その場面で、左手の合図を受けるか
export function gestureActive(state) { return MOVING.includes(state) || state === 'moving' || STOPPED.includes(state) || state === 'floor' || state === 'result'; }
