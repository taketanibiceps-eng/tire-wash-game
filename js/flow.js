// 進行の判断。画面を持たない。
// どの場面でどの操作が正しいか、間違いを何回したかを決める。

const ADVANCE_OK_MIN_DEG = 90; // これより手前で止めたら「早すぎ」（やり直しにはしない）

// 表に無い合図を押したときの、場面ごとの間違いの文
const WRONG_SIGNAL = {
  s1_incoming: 'wrongSignal_s1',
  s1_stopped: 'wrongSignal_s1_stopped',
  s3_away: 'wrongSignal_s3_away',
  s3_moving: 'wrongSignal_s3_moving',
  s3_short: 'wrongSignal_s3_short',
  s3_stopped: 'wrongSignal_s3_stopped',
  s5_away: 'wrongSignal_s5',
};

// 二度押しとして何もしない合図（間違いにも数えない）
const IGNORED_SIGNALS = {
  s1_stopping: ['signal:stop', 'signal:forward', 'signal:done'],
  s5_ack: ['signal:stop', 'signal:forward', 'signal:done'],
  s5_exit: ['signal:stop', 'signal:forward', 'signal:done'],
  s5_exit_dirty: ['signal:stop', 'signal:forward', 'signal:done'],
  s3_moving: ['signal:forward'],
  s3_short: ['signal:stop'],
  s3_stopped: ['signal:stop'],
};

export function createFlow(ctx) {
  const flow = { state: 'intro', mistakes: 0, checked: false, dispatch };

  const stay = (...effects) => ({ effects });
  const to = (state, ...effects) => ({ state, effects });
  const mistake = (code, ...effects) => ({ effects: [`mistake:${code}`, ...effects], mistake: true });

  const TABLE = {
    intro: {
      start: () => to('s1_incoming', 'truck:resetIncoming'),
    },
    s1_incoming: {
      'signal:stop': () => to('s1_stopping', 'driver:ack', 'truck:brake'),
      'truck:overrun': () => mistake('noStop', 'road:mud', 'truck:resetIncoming'),
      approach: () => mistake('approachEarly'),
    },
    s1_stopping: {
      'truck:stopped': () => to('s1_stopped'),
      approach: () => mistake('approachEarly'),
    },
    s1_stopped: {
      approach: () => to('s2_wash', 'player:toWheel'),
    },
    s2_wash: {
      leave: () => (ctx.reachableRemaining() > 0
        ? mistake('mudRemainsStep2')
        : to('s3_away', 'player:toSignal', 'show:leaveAndSignal')),
    },
    s3_away: {
      'signal:forward': () => to('s3_moving', 'driver:ack', 'truck:advance'),
    },
    s3_short: {
      'signal:forward': () => to('s3_moving', 'driver:ack', 'truck:advance'),
    },
    s3_moving: {
      'signal:stop': () => to(ctx.advanceDeg() < ADVANCE_OK_MIN_DEG ? 's3_short' : 's3_stopped', 'driver:ack', 'truck:brake'),
      'truck:overrun': () => ({ ...mistake('stopLate', 'truck:resetBeforeAdvance'), state: 's3_away' }),
    },
    s3_stopped: {
      approach: () => to('s3_wash', 'player:toWheel'),
    },
    s3_wash: {
      check: () => to('s4_check', 'camera:pan'),
      leave: () => to('s5_away', 'player:toSignal'),
    },
    s4_check: {
      rewash: () => to('s3_wash'),
      checkOk: () => { flow.checked = true; return to('s3_wash'); },
    },
    s5_away: {
      approach: () => to('s3_wash', 'player:toWheel'),
      'signal:done': () => {
        if (!flow.checked) return { ...mistake('skipCheck', 'player:toWheel'), state: 's3_wash' };
        if (ctx.totalRemaining() > 0) return to('s5_exit_dirty', 'driver:ack', 'truck:exit', 'road:mud');
        return to('s5_ack', 'driver:ack');
      },
    },
    s5_ack: {
      'anim:done': () => to('s5_exit', 'guard:ok', 'truck:exit'),
    },
    s5_exit: {
      'anim:done': () => to('s6_floor', 'floor:start'),
    },
    // ⑥ ダンプが出たあと、床に落ちた泥を排水溝へ流す。流し終えたら合格
    s6_floor: {
      'floor:clean': () => to('result', 'result'),
    },
    s5_exit_dirty: {
      'anim:done': () => {
        flow.checked = false;
        return { ...mistake('dirtyExit', 'truck:resetAfterAdvance', 'player:toWheel'), state: 's3_wash' };
      },
    },
    result: {
      retry: () => {
        flow.mistakes = 0;
        flow.checked = false;
        return to('s1_incoming', 'truck:resetIncoming');
      },
    },
  };

  function dispatch(event) {
    const handler = TABLE[flow.state]?.[event];
    let outcome;
    if (handler) {
      outcome = handler();
    } else if (event.startsWith('signal:')) {
      if (IGNORED_SIGNALS[flow.state]?.includes(event)) outcome = stay();
      else if (WRONG_SIGNAL[flow.state]) outcome = mistake(WRONG_SIGNAL[flow.state]);
      else outcome = stay();
    } else {
      outcome = stay();
    }
    if (outcome.mistake) flow.mistakes += 1;
    if (outcome.state) flow.state = outcome.state;
    return { state: flow.state, effects: outcome.effects };
  }

  return flow;
}
