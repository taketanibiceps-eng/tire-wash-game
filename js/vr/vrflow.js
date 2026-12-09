// VR版の進行の判断。画面を持たない。
// スマホ版（flow.js）と同じ手順①〜⑥。ちがいは、ボタンで動くかわりに自分で歩くこと。
// だから「近づく・離れる」のボタンは無く、合図が通るかどうかを立ち位置で決める。
//
//   ctx.seen()       ：いまの立ち位置が、車から離れた、運転手から見える所か
//   ctx.inspected()  ：6本のタイヤを目で確認し終えたか
//   ctx.advanceDeg() ：少し前へ出した量（タイヤの回った角度）

const ADVANCE_OK_MIN_DEG = 90; // これより手前で止めたら「早すぎ」（やり直しにはしない）

export const VR_STATES = ['intro', 'incoming', 'stopping', 'wash1', 'moving', 'short', 'wash2', 'ack', 'exit', 'floor', 'result'];

export function createVrFlow(ctx) {
  const flow = { state: 'intro', mistakes: 0, dispatch };

  const stay = (...effects) => ({ effects });
  const to = (state, ...effects) => ({ state, effects });
  const mistake = (code, ...effects) => ({ effects: [`mistake:${code}`, ...effects], mistake: true });
  // 前へ出している車を止める。泥が出てきた所（90度以上）なら、洗って確認へ。手前なら「まだ」
  const halt = () => to(ctx.advanceDeg() < ADVANCE_OK_MIN_DEG ? 'short' : 'wash2', 'driver:ack', 'truck:brake');
  // 合図は、見える所で出したときだけ通る
  const signal = (ok) => () => (ctx.seen() ? ok() : mistake('unseen'));
  // 「洗浄完了」は、洗い残しがあっても出せる（2026-12-09）。止めない・間違いにも数えない。残した泥の分だけ、結果の点が下がる
  const leave = signal(() => to('ack', 'driver:ack'));
  const begin = () => to('incoming', 'truck:resetIncoming', 'player:reset');

  const TABLE = {
    intro: { start: begin },
    incoming: {
      'signal:stop': signal(() => to('stopping', 'driver:ack', 'truck:brake')),
      'signal:forward': () => mistake('wrongSignal_incoming'),
      'signal:done': () => mistake('wrongSignal_incoming'),
      'truck:overrun': () => mistake('noStop', 'road:mud', 'truck:resetIncoming'),
      danger: () => mistake('approachEarly', 'player:reset'),
    },
    stopping: {
      'truck:stopped': () => to('wash1'),
      danger: () => mistake('approachEarly', 'player:reset'),
    },
    // ② 止まった車を洗う。手前の面も、後ろを回って反対の面も
    wash1: {
      'signal:forward': signal(() => to('moving', 'driver:ack', 'truck:advance')),
      'signal:stop': () => mistake('alreadyStopped'),
      'signal:done': leave,
    },
    moving: {
      'signal:stop': signal(halt),
      'wave:end': halt,     // VR：手招きをやめたら止まる。立ち位置は問わない
      'signal:done': () => mistake('wrongSignal_moving'),
      'truck:overrun': () => ({ ...mistake('stopLate', 'truck:resetBeforeAdvance'), state: 'wash1' }),
      danger: () => ({ ...mistake('nearMoving', 'truck:resetBeforeAdvance', 'player:reset'), state: 'wash1' }),
    },
    short: {
      'signal:forward': signal(() => to('moving', 'driver:ack', 'truck:advance')),
      'signal:done': leave,
    },
    // ③④ 出てきた所を洗い、6本を目で確認する
    wash2: {
      'signal:done': leave,
      'signal:stop': () => mistake('alreadyStopped'),
      'signal:forward': signal(() => to('moving', 'driver:ack', 'truck:advance')),   // 止めるのが少し早かったとき、さらに前へ出せる
    },
    ack: {
      'anim:done': () => to('exit', 'guard:ok', 'truck:exit'),
    },
    exit: {
      'anim:done': () => to('floor', 'floor:start'),
      danger: () => mistake('nearMoving', 'player:reset'),
    },
    // ⑥ 床の泥を排水溝へ流す
    floor: {
      'floor:clean': () => to('result', 'result'),
      finish: () => to('result', 'result'),
    },
    result: {
      retry: () => { flow.mistakes = 0; return begin(); },
    },
  };

  function dispatch(event) {
    const handler = TABLE[flow.state]?.[event];
    const outcome = handler ? handler() : stay();
    if (outcome.mistake) flow.mistakes += 1;
    if (outcome.state) flow.state = outcome.state;
    return { state: flow.state, effects: outcome.effects };
  }

  return flow;
}
