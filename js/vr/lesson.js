// 本番の前の練習の進め方。先輩が横につき、どの作業も「やってみせる → 言って聞かせる → やらせてみる → ほめる」で教える。
// 画面も音も持たない。1コマごとに step() を呼ぶと、することが { type: 'say'｜'do', id } で返る。
// 文字や印は出さない。立つ所も、間違いも、先輩の声と身ぶりだけで伝える（2026-12-25 の指示）。
// できないままでも止まらない：先輩が代わりにやるか、「それぐらいでいい」と言って先へ進む（VRは、正しくないと進めない作りにしない）。

const CLEAN = 0.08;        // 洗い残しがこれ以下なら「きれいになった」
const GAP = 0.2;           // せりふとせりふの間（秒）
const moved = (c, p) => p && p.state === 'moving' && c.state === 'short';

// script：先輩の話と実演。say せりふ／act 先輩の動き（言い終わるまで続ける）／spot 先輩の行き先／stand 本人に来てほしい所／do 車など／
//         until それになるまで次へ行かない（limit 秒まで）／nag [秒, せりふ] 待っている間の声かけ／watch 途中で起きること／open 話の途中でも、もうやってよい
// try：やらせてみる。signals 受ける合図／done できたか／praise ほめる／hint・enough [秒, せりふ]
export const STEPS = [
  { id: 'hello', spot: 'signal', script: [{ say: 'hello1' }, { say: 'hello2' }] },
  {
    id: 'stop', spot: 'signal',
    script: [{ say: 'stop1' }, { say: 'stopShow', act: 'raise', limit: 0 }, { say: 'stop2', act: 'raise' }, { say: 'stop3' }, { say: 'stopTry', do: 'come' }],
    try: {
      signals: ['signal:stop'], done: (c) => c.state === 'wash1', praise: 'stopGood',
      watch: [
        { when: (c) => c.state === 'incoming' && c.x > -10, say: 'stopNow' },
        { when: (c) => c.state === 'incoming' && c.x > 0.8, do: 'stop', say: 'stopLate', act: 'raise', cut: true, spoil: true },
      ],
    },
  },
  {
    id: 'walk', spot: 'signal',
    script: [{ say: 'walk1' }, { say: 'walk2', spot: 'wash', stand: 'wash' }, { say: 'walk3', open: true }],
    try: { done: (c) => c.at === 'wash', hint: [14, 'walkHint'] },
  },
  {
    id: 'wide', spot: 'wash', stand: 'wash',
    script: [{ say: 'wide1' }, { say: 'wideShow', act: 'wide' }, { say: 'wide2', act: 'wide' }, { say: 'wideTry' }],
    try: { done: (c, n) => n.wide >= 1.2, praise: 'wideGood', hint: [14, 'wideHint'] },
  },
  {
    id: 'jet', spot: 'wash', stand: 'wash',
    script: [{ say: 'jetShow', act: 'jet' }, { say: 'jet2', act: 'jet' }, { say: 'jetTry' }],
    try: { done: (c, n) => n.jet >= 1.2, praise: 'jetGood', hint: [14, 'jetHint'] },
  },
  {
    id: 'wash', spot: 'wash', stand: 'wash',
    script: [{ say: 'wash1' }, { say: 'wash2', act: 'wash' }, { say: 'wash3', act: 'wash', until: (c) => c.rear < 1e-6, limit: 25 }, { say: 'washTry' }],
    try: { done: (c) => c.front <= CLEAN, praise: 'washGood', hint: [25, 'washHint'], enough: [90, 'washEnough'] },
  },
  {
    id: 'back', spot: 'wash', stand: 'wash',
    script: [{ say: 'back1' }, { say: 'back2', spot: 'signal', stand: 'signal' }, { say: 'back3', open: true }],
    try: { done: (c) => c.at === 'signal', hint: [14, 'backHint'] },
  },
  {
    id: 'wave', spot: 'signal', stand: 'signal',
    script: [
      // 見本：先輩が手招きすると、車が本当に少し出る。泥が出きる前に手を止めて、続きを本人にやらせる
      { say: 'waveShow', spot: 'show', act: 'wave', do: 'forward', until: (c) => c.state === 'short' && c.speed === 0, limit: 10, watch: [{ when: (c) => c.state === 'moving' && c.deg >= 30, do: 'halt', act: 'raise' }] },
      { say: 'wave2' }, { say: 'waveTry' },
    ],
    try: {
      signals: ['signal:forward', 'signal:stop'], done: (c) => c.state === 'wash2' && c.speed === 0, praise: 'waveGood', hint: [16, 'waveTry'],
      watch: [
        { when: moved, say: 'waveShort', again: true },
        { when: (c) => c.state === 'moving' && c.deg > 132, do: 'halt', say: 'waveOver', act: 'raise', cut: true, spoil: true },
      ],
    },
  },
  {
    id: 'rest', spot: 'wash', stand: 'wash',
    script: [{ say: 'rest1', act: 'wash' }],
    try: { act: 'wash', done: (c) => c.front <= CLEAN && c.rear < 1e-6, hint: [25, 'washHint'], enough: [70, 'washEnough'] },
  },
  {
    id: 'done', spot: 'wash', stand: 'wash',
    script: [
      { say: 'done1' }, { say: 'done2', spot: 'signal', stand: 'signal', until: (c) => c.at === 'signal', limit: 90, nag: [14, 'backHint'] },
      { say: 'doneShow', spot: 'show', act: 'raise' }, { say: 'done3', act: 'raise' }, { say: 'doneTry' },
    ],
    try: { signals: ['signal:done'], done: (c) => ['ack', 'exit', 'lesson'].includes(c.state), praise: 'doneGood', hint: [14, 'done3'] },
  },
  { id: 'leave', spot: 'signal', script: [{ say: 'leave1', until: (c) => c.state === 'lesson', limit: 40 }] },
  // 床：ダンプが出てから洗い場に入り、先輩が真ん中のタイヤの下を流して見せ、本人が前のタイヤの下を流す
  {
    id: 'floor', spot: 'floor', stand: 'floor',
    script: [
      { say: 'floorCome', until: (c) => c.at === 'floor', limit: 60, nag: [10, 'floorHint'] },
      { say: 'floorShow', act: 'floor' }, { say: 'floor2', act: 'floor', until: (c) => c.floorRear <= 0.05, limit: 20 }, { say: 'floorTry' },
    ],
    try: { done: (c) => c.floorFront <= 0.1, praise: 'floorGood', hint: [14, 'floorPush'], enough: [60, 'washEnough'] },
  },
  { id: 'end', spot: 'floor', script: [{ say: 'floorEnd', act: 'raise', do: 'drain' }] },
  { id: 'go', spot: 'floor', script: [{ say: 'go1' }, { say: 'go2' }, { say: 'go3' }] },
];

// 本人に来てほしい所。tx：車の位置
export function stands(tx) {
  return { wash: { x: tx + 2.5, z: 2.7 }, signal: { x: Math.min(tx + 5.5, 8), z: 3.7 }, floor: { x: tx + 2.1, z: -1.0 } };
}
// 床を流す分担（横の範囲）：先輩は真ん中のタイヤの下、本人は前のタイヤの下
export const floorSides = (tx) => [[-99, tx + 0.3], [tx + 0.3, 99]];
const ROADSIDE = 2.6;      // これより車の通り道に近い所は、合図の所とみなさない（m）
// p に立っている本人は、どちらの所に来ているか。印を出さないので、「先輩の隣」とみなす範囲を広めにとる。seen：運転手から見えるか、gone：車が出たあとか
export function standAt(tx, p, seen, gone = false) {
  const m = stands(tx); const d = (q) => Math.hypot(p.x - q.x, p.z - q.z);
  if (gone) return d(m.floor) < 2.2 && p.z < 0.3 ? 'floor' : null;
  if (d(m.wash) < 1.7 && p.x < tx + 3.6) return 'wash';
  return seen && p.z >= ROADSIDE && d(m.signal) < 2.2 ? 'signal' : null;
}
// 練習から本番に入るとき、そのままそこに立っていてよいか（だめなら、はじめの位置に置き直す）
export const mayStay = (p) => p.x > -0.5 && p.z >= ROADSIDE;
// 先輩の立つ所。合図の所では、本人の左ななめ前（車をかくさない）。洗う所では、真ん中のタイヤの横。show：車を見たままでも手が目に入る、車寄りの前。floor：車が出たあとの洗い場の中、排水溝の反対側
export function spots(tx, signalAt = stands(tx).signal) {
  return { signal: { x: signalAt.x - 1.5, z: signalAt.z + 0.5 }, show: { x: signalAt.x - 1.9, z: signalAt.z - 0.3 }, wash: { x: tx - 0.4, z: 2.8 }, floor: { x: tx - 1.4, z: -0.9 } };
}
export function createLesson() {
  let at = -1;             // STEPS の番号
  let index = -1;          // script の番号。−1：まだ始めていない
  let phase = 'off';       // off / talk / try / praise
  let clock = 0;           // いまの項目になってからの時間
  let quiet = 0;           // 先輩がだまってからの時間
  let act = null; let spot = null; let stand = null;
  let count = { wide: 0, jet: 0 };
  let fired = new Set(); let hinted = false; let nagged = false; let spoiled = false;
  let prev = null; let hiddenFor = 0;
  let out = [];

  const step = () => STEPS[at] || null;
  const item = () => step()?.script[index] || null;
  const say = (id) => { out.push({ type: 'say', id }); quiet = 0; };
  const act2 = (a) => { act = a || null; };

  function enter(n) {
    at = n; index = -1; clock = 0; quiet = GAP; fired = new Set(); hinted = nagged = spoiled = false; count = { wide: 0, jet: 0 }; prev = null;
    const s = step();
    if (!s) { phase = 'off'; act = spot = stand = null; out.push({ type: 'do', id: 'begin' }); return; }
    phase = 'talk'; act = null; spot = s.spot; stand = s.stand || null;
  }
  function next() {          // script の次の項目へ。終わったら、やらせてみる
    index += 1; clock = 0; nagged = false; fired = new Set();
    const i = item();
    if (i) {
      if (i.spot) spot = i.spot;
      if (i.stand) stand = i.stand;
      act2(i.act); if (i.do) out.push({ type: 'do', id: i.do });
      say(i.say);
    } else if (step().try) { phase = 'try'; act2(step().try.act); } else enter(at + 1);
  }
  function watch(list, c) {
    (list || []).forEach((w, k) => {
      if ((fired.has(k) && !w.again) || !w.when(c, prev) || (w.say && !w.cut && c.speaking)) return;
      fired.add(k);
      if (w.do) out.push({ type: 'do', id: w.do });
      if (w.act) act2(w.act);
      if (w.spoil) spoiled = true;
      if (w.say) say(w.say);
    });
  }
  const finish = () => {
    const t = step().try;
    if (t.praise && !spoiled) { phase = 'praise'; act2(null); say(t.praise); } else { phase = 'praise'; }
    clock = 0;
  };

  return {
    get active() { return phase !== 'off'; },
    get id() { return step()?.id || null; },
    get index() { return index; },
    get phase() { return phase; },
    get act() { return act; },
    get spot() { return spot; },
    get stand() { return stand; },
    // 先輩が車を動かしている間（本人の手の動きは見ない）
    get showing() { return phase === 'talk' && at >= 0 && step().id === 'wave'; },
    start() { out = []; enter(0); },
    jump(id) { out = []; enter(STEPS.findIndex((s) => s.id === id)); },
    allows(signal) { return phase === 'off' || (phase === 'try' && !!step().try.signals?.includes(signal)); },
    // id：danger 動いている車に近づいた／line 走行線上に立った
    danger(id = 'danger') {
      if (phase === 'off') return [];
      if (step().id === 'wave') enter(at);
      quiet = 0;
      return [{ type: 'say', id }];
    },
    skip() {
      if (phase === 'off') return [];
      out = []; enter(STEPS.length);
      const r = out; out = [];
      return r;
    },
    // c：{ speaking 先輩が話し中, state 進行の場面, x 車の位置, deg 前へ出した量, speed 車の速さ, at いる所, hidden 挙げた手が運転手から見えない, wide・jet その段で水を出している, front・rear タイヤの洗い残し, floorFront・floorRear 床の洗い残し（本人の側・先輩の側。流す前が 1） }
    step(dt, c) {
      if (phase === 'off') return [];
      out = [];
      clock += dt; quiet = c.speaking ? 0 : quiet + dt;
      const s = step(); const free = quiet >= GAP;
      if (phase === 'talk') {
        const i = item();
        if (!i) { if (free) next(); } else {
          watch(i.watch, c);
          if (i.open && s.try.done(c, count)) { if (free) finish(); }
          else if (free && (!i.until || i.until(c) || clock > i.limit)) next();
          else if (free && i.nag && !nagged && clock > i.nag[0]) { nagged = true; say(i.nag[1]); }
        }
      } else if (phase === 'try') {
        const t = s.try;
        if (c.wide) count.wide += dt;
        if (c.jet) count.jet += dt;
        if (t.done(c, count)) finish();
        else {
          watch(t.watch, c);
          hiddenFor = c.hidden && t.signals ? hiddenFor + dt : Math.min(hiddenFor, 0);
          if (!out.length && free && hiddenFor > 0.8) { hiddenFor = -5; say('unseen'); }
          else if (!out.length && free && t.hint && !hinted && clock > t.hint[0]) { hinted = true; say(t.hint[1]); }
          else if (free && t.enough && clock > t.enough[0]) { spoiled = true; finish(); say(t.enough[1]); }
        }
      } else if (phase === 'praise' && free) enter(at + 1);
      prev = { ...c };
      const r = out; out = [];
      return r;
    },
  };
}
