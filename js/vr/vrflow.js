// VR版の進行の判断。画面を持たない。
// スマホ版（flow.js）と同じ手順①〜⑥。ちがいは、ボタンで動くかわりに自分で歩くこと。
// だから「近づく・離れる」のボタンは無く、合図が通るかどうかを立ち位置で決める。
//
//   ctx.seen()       ：いまの立ち位置が、車から離れた、運転手から見える所か
//   ctx.advanceDeg() ：少し前へ出した量（タイヤの回った角度）
//   ctx.practice()   ：本番の前の練習中か（練習の進め方は lesson.js）

const ADVANCE_OK_MIN_DEG = 90; // これより手前で止めたら「早すぎ」（やり直しにはしない）

export const VR_STATES = ['intro', 'lesson', 'incoming', 'stopping', 'wash1', 'moving', 'short', 'wash2', 'ack', 'exit', 'floor', 'result'];

export function createVrFlow(ctx) {
  const flow = { state: 'intro', mistakes: 0, dispatch };

  const stay = (...effects) => ({ effects });
  const to = (state, ...effects) => ({ state, effects });
  const mistake = (code, ...effects) => ({ effects: [`mistake:${code}`, ...effects], mistake: true });
  // 前へ出している車を止める。泥が出てきた所（90度以上）なら、洗う場面へ。手前なら「まだ」
  const halt = () => to(ctx.advanceDeg() < ADVANCE_OK_MIN_DEG ? 'short' : 'wash2', 'driver:ack', 'truck:brake');
  // 合図は、見える所で出したときだけ通る
  const signal = (ok) => () => (ctx.seen() ? ok() : mistake('unseen'));
  // 「洗浄完了」は、洗い残しがあっても出せる（2026-12-09）。止めない・間違いにも数えない。残した泥の分だけ、結果の点が下がる
  const leave = signal(() => to('ack', 'driver:ack'));
  // 入ってくる車に近づいた・走行線上に立った
  const early = (code) => (ctx.practice?.() ? mistake(code, 'player:reset') : mistake(code, 'truck:resetIncoming', 'player:reset'));
  const begin = () => to('incoming', 'truck:resetIncoming', 'player:reset');

  const TABLE = {
    intro: { start: begin, lesson: () => to('lesson', 'player:reset') },
    // 本番の前の練習：車がいない間の場面。車が来てからは、本番と同じ場面を通る
    lesson: { 'lesson:come': () => to('incoming', 'truck:resetIncoming', 'truck:practice') },
    incoming: {
      'senpai:stop': () => to('stopping', 'driver:ack', 'truck:brake'),   // 練習：先輩が代わりに止める
      'signal:stop': signal(() => to('stopping', 'driver:ack', 'truck:brake')),
      'signal:forward': () => mistake('wrongSignal_incoming'),
      'signal:done': () => mistake('wrongSignal_incoming'),
      'truck:overrun': () => mistake('noStop', 'road:mud', 'truck:resetIncoming'),
      // 注意されている間に車が通り過ぎて「止めなかった」にもならないよう、車も入り口へ戻す（練習の間は、先輩の進め方に任せる）
      danger: () => early('approachEarly'),
      'danger:line': () => early('onLine'),
    },
    stopping: {
      'truck:stopped': () => to('wash1'),
      danger: () => mistake('approachEarly', 'player:reset'),
      'danger:line': () => mistake('onLine', 'player:reset'),
    },
    // ② 止まった車を洗う。手前の面も、後ろを回って反対の面も
    wash1: {
      'senpai:forward': () => to('moving', 'driver:ack', 'truck:advance'),   // 練習：先輩の見本
      'signal:forward': signal(() => to('moving', 'driver:ack', 'truck:advance')),
      'signal:stop': () => mistake('alreadyStopped'),
      'signal:done': leave,
    },
    moving: {
      'signal:stop': signal(halt),
      'senpai:halt': halt,
      'wave:end': halt,     // VR：手招きをやめたら止まる。立ち位置は問わない
      'signal:done': () => mistake('wrongSignal_moving'),
      'truck:overrun': () => ({ ...mistake('stopLate', 'truck:resetBeforeAdvance'), state: 'wash1' }),
      danger: () => ({ ...mistake('nearMoving', 'truck:resetBeforeAdvance', 'player:reset'), state: 'wash1' }),
      'danger:line': () => ({ ...mistake('onLine', 'truck:resetBeforeAdvance', 'player:reset'), state: 'wash1' }),
    },
    short: {
      'senpai:forward': () => to('moving', 'driver:ack', 'truck:advance'),   // 練習：先輩の見本
      'signal:forward': signal(() => to('moving', 'driver:ack', 'truck:advance')),
      'signal:done': leave,
    },
    // ③ 出てきた所を洗う
    wash2: {
      'signal:done': leave,
      'signal:stop': () => mistake('alreadyStopped'),
      'signal:forward': signal(() => to('moving', 'driver:ack', 'truck:advance')),   // 止めるのが少し早かったとき、さらに前へ出せる
    },
    ack: {
      'anim:done': () => to('exit', 'guard:ok', 'truck:exit'),
    },
    exit: {
      'anim:done': () => (ctx.practice?.() ? to('lesson') : to('floor', 'floor:start')),
      danger: () => mistake('nearMoving', 'player:reset'),
      'danger:line': () => mistake('onLine', 'player:reset'),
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

  // 練習が終わった（飛ばした）：どの場面からでも、本番をはじめから
  const beginReal = () => { flow.mistakes = 0; return begin(); };

  function dispatch(event) {
    const handler = event === 'lesson:begin' ? beginReal : TABLE[flow.state]?.[event];
    const outcome = handler ? handler() : stay();
    if (outcome.mistake) flow.mistakes += 1;
    if (outcome.state) flow.state = outcome.state;
    return { state: flow.state, effects: outcome.effects };
  }

  return flow;
}
