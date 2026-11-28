// 画面の文はすべてここに置く。言い方は動画のナレーションに合わせる。

export const STATES = [
  'intro',
  's1_incoming', 's1_stopping', 's1_stopped',
  's2_wash',
  's3_away', 's3_moving', 's3_short', 's3_stopped', 's3_wash',
  's4_check',
  's5_away', 's5_ack', 's5_exit',
  's6_floor',
  'result',
];

const L1 = '① 合図して止める';
const L2 = '② ガン式でタイヤを洗う';
const L3 = '③ 合図して前進・接地面も洗う';
const L4 = '④ 泥の残りを目で確認';
const L5 = '⑤ 合図して出場';
const L6 = '⑥ 床の泥を排水溝へ流す';

export const STEP_LABEL = {
  intro: '',
  s1_incoming: L1, s1_stopping: L1, s1_stopped: L1,
  s2_wash: L2,
  s3_away: L3, s3_moving: L3, s3_short: L3, s3_stopped: L3, s3_wash: L3,
  s4_check: L4,
  s5_away: L5, s5_ack: L5, s5_exit: L5,
  s6_floor: L6,
  result: '',
};

export const BUTTON = {
  stop: '止まれ',
  forward: '少し前へ',
  done: '洗浄完了',
  approach: 'タイヤのそばへ行く',
  leave: '車から離れる',
  check: '目で確認する',
  rewash: '洗い直す',
  checkOk: '確認よし',
  start: 'はじめる',
  retry: 'もう一度やる',
  finish: '洗い終わり',
  help: '説明',
  close: 'とじる',
  soundOn: '音 入',
  soundOff: '音 切',
  ok: 'わかった',
};

export const MISTAKE = {
  noStop: '洗わずに出すと、道路に泥が落ちます。ダンプが入ってきたら「止まれ」の合図を出します。',
  approachEarly: '車が止まり、サイドブレーキを引いてから近づきます。',
  stopLate: '止める所で「止まれ」の合図を出します。',
  skipCheck: '出す前に、泥が残っていないか目で確認します。',
  wrongSignal_s1: 'ダンプが入ってきたら、まず「止まれ」の合図を出します。',
  wrongSignal_s1_stopped: '車は止まっています。タイヤのそばへ行って洗います。',
  wrongSignal_s3_away: '地面に接している部分に、まだ泥が残っています。「少し前へ」の合図を出します。',
  wrongSignal_s3_moving: '車が動いています。止める所で「止まれ」の合図を出します。',
  wrongSignal_s3_short: 'まだ泥が出てきていません。もう一度「少し前へ」の合図を出します。',
  wrongSignal_s3_stopped: '地面に接していた部分が出てきました。タイヤのそばへ行って洗います。',
  wrongSignal_s5: '車は止まっています。洗い終えて目で確認したら、「洗浄完了」の合図を出します。',
};

export const HINT = {
  s1_incoming: '運転手から見える位置にいます。合図を出して、洗浄場でダンプを止めます。',
  s1_stopping: '運転手が止まるのを待ちます。サイドブレーキを引いてから近づきます。',
  s1_stopped: 'サイドブレーキが引かれました。タイヤのそばへ行きます。',
  s2_wash: '泥は上から下へ流れます。上から順に、指でなぞって水をかけます。',
  s3_away: '地面に接している部分を洗うには、車を少し動かしてもらいます。',
  s3_moving: '泥の部分が出てきたら、合図で止めます。車の先が黄色の線に来た所が目安です。',
  s3_short: 'まだ泥が出てきていません。もう少し動かしてもらいます。',
  s3_stopped: '車が止まりました。タイヤのそばへ行きます。',
  s3_wash: '出てきた泥を洗います。洗い終わったら、目で確認します。',
  s4_check: '泥が残っていないか、タイヤ全体を見ます。',
  s5_away: '洗浄が終わったことを、運転手に合図で伝えます。',
  s5_ack: '運転手が了解しました。誘導員の合図で出場します。',
  s5_exit: '誘導員が道路の安全を確かめて、ダンプを出します。',
  s6_floor: '手前から排水溝に向かって、指でなぞって泥を押し流します。ガンを拡散にすると広く流せます。終えるときは「洗い終わり」を押します。',
};

export const INFO = {
  introTitle: 'タイヤ洗浄',
  introLead: 'あなたはタイヤ洗浄の係です。ダンプを洗ってから道路に出してください。',
  introHow: ['下のボタンを押して、合図を出したり動いたりします。', 'タイヤの泥を指でなぞると、水がかかって泥が落ちます。'],
  washTopDown: '泥は上から下へ流れます。タイヤハウス、タイヤの上のほうから順に洗います。',
  contactRemains: '地面に接している部分に、まだ泥が残っています。',
  leaveAndSignal: '車から離れ、運転手から見える位置で合図します。',
  checked: '確認しました。車から離れ、運転手に合図で知らせます。',
  driverAck: '了解',
  guardOk: '発進OK',
  sideBrake: 'サイドブレーキ',
  rotate: 'スマホを横にしてください',
  noWebgl: 'この機種では表示できません',
  roadMud: '道路に泥の跡',
  roadClean: '道路に泥なし',
  roadMudLeft: 'タイヤに泥が残っていたので、道路に泥が落ちました。',
  floorStart: 'ダンプが出ました。床の泥を、手前から排水溝へ向かって洗い流します。ガンを拡散にすると広く流せます。',
  nozzleTire: 'ガンは右のボタンで直射〜拡散に切り替えられます（洗いながらでも変えられます）。こびりついた泥は、直射に近いほどよく落ちます。',
  nozzleStain: '拡散では、こびりついた泥が薄く残ります。直射に近づけて落とします。',
  nozzleLabels: ['直射', '拡散'],
  floorDone: '床の泥を流し終えました。',
};

export const RESULT = {
  title: '結果',
  time: (text) => `かかった時間　${text}`,
  penalty: (count, seconds) => `間違い ${count}回（＋${seconds}秒）`,
  tireLeft: (percent) => `タイヤの洗い残し　${percent}%`,
  floorLeft: (percent) => `床の洗い残し　${percent}%`,
  rankWord: { S: 'たいへんよい', A: 'よい', B: 'ふつう', C: 'もう少し', D: '洗い残しか時間に課題', E: 'やり直しましょう' },
  mistakes: (n) => `間違えた回数：${n}回`,
  summary: [
    '止める・動かす・出す。そのたびに合図を出し、運転手の了解を確かめてから動かします。',
    '洗った水は排水溝から沈砂槽へ。泥を沈めて、上澄みだけを排水します。',
    '車の反対側も同じように洗います。',
  ],
};

// 15秒止まったときの手がかり。場面だけでなく、届く泥の残りと確認済みかで選ぶ
export function hintFor(state, { reachable = 0, checked = false } = {}) {
  if (state === 's2_wash' && reachable === 0) return '届く所の泥は落ちました。車から離れ、合図で少し前へ出してもらいます。';
  if (state === 's3_wash') {
    if (checked) return INFO.checked;
    if (reachable === 0) return '洗い終わったら、泥が残っていないか目で確認します。';
    return '出てきた泥を指でなぞって洗います。';
  }
  if (state === 's5_away') {
    if (!checked) return '出す前に、泥が残っていないか目で確認します。タイヤのそばへ戻ります。';
    return '洗浄が終わったことを、運転手に「洗浄完了」の合図で伝えます。';
  }
  return HINT[state];
}

// 「説明」ボタンを押したときに出す中身。1行目は今やること、あとはその場面のコツ
export function helpFor(state, ctx = {}) {
  const lines = [];
  const now = hintFor(state, ctx);
  if (now) lines.push(now);
  if (state.startsWith('s1')) {
    lines.push('合図は、運転手から見える位置で出します。', '早めに止めると、タイヤまで歩く距離が長くなります。');
  }
  if (state === 's2_wash' || state === 's3_wash') {
    lines.push('タイヤハウス、タイヤの上のほうから順に洗います。上の泥を落とすと、下へ流れてまた汚れます。');
    lines.push('ガンは右のボタンで直射〜拡散に切り替えられます（洗いながらでも変えられます）。');
    lines.push('こびりついた泥は直射に近いほどよく落ち、拡散では薄く残ります。');
    if (state === 's2_wash') lines.push(INFO.contactRemains + '少し前へ出してもらってから洗います。');
    lines.push('洗い終わりは自分で決めます。洗い残しは、最後の評価に出ます。');
  }
  if (state === 's3_away' || state === 's3_moving' || state === 's3_short') lines.push(INFO.leaveAndSignal);
  if (state === 's6_floor') lines.push('床の洗い残しも、最後の評価に出ます。');
  return { title: STEP_LABEL[state] || '', lines };
}
