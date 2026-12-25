// パソコンで試すとき（作る人用）の、キーの決まり。画面を持たない。遊び方の案内は出さない。

const SIGNAL_STATES = ['incoming', 'stopping', 'wash1', 'moving', 'short', 'wash2', 'ack', 'exit'];
const SIGNAL = { KeyZ: 'signal:stop', KeyX: 'signal:forward', KeyC: 'signal:done' };

// その場面で、押したキーがどの合図にあたるか。あたらなければ null
export function keyTarget(code, state) {
  if (SIGNAL[code]) return SIGNAL_STATES.includes(state) ? SIGNAL[code] : null;
  if (code === 'KeyF') return state === 'floor' ? 'finish' : null;
  return ['Enter', 'NumpadEnter'].includes(code) && state === 'result' ? 'retry' : null;
}
