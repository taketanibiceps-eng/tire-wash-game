// 本編の間の先輩：何を・いつ言うか。画面も音も持たない。せりふの文は lessontext.js。
// 本編でも、文字や板は出さない。間違い・助言・終わったあとの講評は、先輩が声で言う（2026-12-25）。
// 言わなくても進める：声が止まるのを待たないと動けない所は作らない。

export const COACH = {
  idle: 30,        // 水を出さず、手も挙げず、場面も変わらないまま、これだけたったら、次にすることを言う（秒）
  again: 45,       // そのあと、同じ助言をくり返すまで
  unseen: 0.8,     // 見えない所で手を挙げて、これだけたったら言う
  unseenAgain: 8,
  stale: 5,        // 合図のあと上げたままの手（いちど下げるまで合図に数えない）を、これだけ続けたら言う
  gap: 0.3,        // せりふとせりふの間
};

export const MISTAKE_LINE = {
  noStop: 'noStop', approachEarly: 'approach', nearMoving: 'danger', unseen: 'unseenHere', stopLate: 'waveOver',
  wrongSignal_incoming: 'wrongFirst', alreadyStopped: 'already', wrongSignal_moving: 'stopFirst',
};

const STALE_STATES = ['wash1', 'short', 'wash2', 'floor', 'result'];

// 手が止まっているとき、次にすることを教えるせりふ。教えない場面は null。dirty()：いま水の届く所に、まだ泥があるか
function hintFor(state, dirty) {
  if (state === 'wash1') return dirty() ? 'hintWash' : 'hintWave';
  if (state === 'wash2') return dirty() ? 'hintWash' : 'hintDone';
  return { short: 'waveShort', floor: 'hintFloor', result: 'ask' }[state] || null;
}

export function createCoach() {
  let queue = []; let cut = false; let quiet = COACH.gap;
  let state = null; let still = 0; let hidden = 0; let stale = 0; let told = false;
  return {
    get idle() { return queue.length === 0; },
    // 間違い・危険：話の途中でも、すぐ言う
    urgent(id) { queue = [id]; cut = true; },
    // ふつうの話：いまの話が終わってから、順に言う。まだ言っていない前の話は、もう古いので捨てる
    tell(...ids) { queue = ids; cut = false; },
    clear() { queue = []; cut = false; },
    // c：{ speaking 先輩が話し中, state 場面, working 水を出している, raised 左手を挙げている, armed その手を合図に数えるか, unseen 運転手から見えない所で挙げている, dirty() }
    // 戻り：いま言うせりふの名前。なければ null
    step(dt, c) {
      quiet = c.speaking ? 0 : quiet + dt;
      if (c.state !== state) { state = c.state; still = 0; stale = 0; told = false; }
      still = c.working || c.raised || c.speaking ? Math.min(still, 0) : still + dt;
      hidden = c.unseen ? hidden + dt : Math.min(hidden, 0);
      if (!c.raised || c.armed) { stale = 0; told = false; } else if (STALE_STATES.includes(c.state)) stale += dt;
      if (queue.length) {
        if (!cut && quiet < COACH.gap) return null;
        cut = false; quiet = 0; return queue.shift();
      }
      if (quiet < COACH.gap) return null;
      let id = null;
      if (hidden >= COACH.unseen) { hidden = -COACH.unseenAgain; id = 'unseenHere'; }
      else if (stale >= COACH.stale && !told) { told = true; id = 'lower'; }
      else if (still >= COACH.idle) { still = COACH.idle - COACH.again; id = hintFor(c.state, c.dirty); }
      if (id) quiet = 0;
      return id;
    },
  };
}

const TIRE_CLEAN = 0.03;   // これを超えて残すと、道路に泥が落ちる（vrmain.js の出場のときと同じ）
const SHORT = 3; const LONG = 12;   // かかった時間を分で言う範囲

// 終わったあとの講評。r：{ rank, tireLeft, floorLeft（0〜1）, mistakes, seconds }。戻り：言う順に並べたせりふの名前
export function review({ rank, tireLeft, floorLeft, mistakes, seconds }) {
  const min = Math.round(seconds / 60);
  return [
    'over',
    tireLeft <= TIRE_CLEAN ? 'tireClean' : tireLeft < 0.2 ? 'tireSome' : 'tireMuch',
    floorLeft <= 0.05 ? 'floorClean' : 'floorSome',
    mistakes <= 5 ? `miss${mistakes}` : 'missMany',
    min < SHORT ? 'timeShort' : min > LONG ? 'timeLong' : `time${min}`,
    `rank${rank}`,
    'ask',
  ];
}
