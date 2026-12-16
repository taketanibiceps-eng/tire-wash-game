// VR版の文。言い方はスマホ版（text.js）に合わせ、操作の説明だけ VR／パソコンで言い分ける。

import { BUTTON as BASE_BUTTON, MISTAKE as BASE_MISTAKE, INFO as BASE_INFO, RESULT as BASE_RESULT } from '../text.js';

const L1 = '① 合図して止める';
const L2 = '② ガンでタイヤを洗う（両面）';
const L3 = '③ 合図して前進・接地面も洗う';
const L34 = '③ 出てきた泥を洗う';
const L5 = '④ 合図して出場';
const L6 = '⑤ 床の泥を排水溝へ流す';

export const STEP = {
  intro: '', incoming: L1, stopping: L1, wash1: L2, moving: L3, short: L3, wash2: L34, ack: L5, exit: L5, floor: L6, result: '',
};

export const BUTTON = {
  stop: BASE_BUTTON.stop, forward: BASE_BUTTON.forward, done: BASE_BUTTON.done,
  help: BASE_BUTTON.help, finish: BASE_BUTTON.finish, start: BASE_BUTTON.start, retry: BASE_BUTTON.retry,
  ok: BASE_BUTTON.ok, close: BASE_BUTTON.close,
};

const SEEN = '車から離れ、運転席より前の、運転手から見える位置で合図します。';

export const MISTAKE = {
  noStop: BASE_MISTAKE.noStop,
  approachEarly: BASE_MISTAKE.approachEarly + '車の前の進路にも入りません。合図の位置へ戻ります。',
  nearMoving: '動いている車には近づきません。車の前の進路にも入りません。合図の位置へ戻ります。',
  unseen: 'そこでは、合図が運転手に伝わりません。' + SEEN,
  stopLate: '行きすぎました。地面に接していた泥が出てきた所で、止めます。',
  wrongSignal_incoming: BASE_MISTAKE.wrongSignal_s1,
  alreadyStopped: '車は止まっています。タイヤのそばへ行って洗います。',
  wrongSignal_moving: BASE_MISTAKE.wrongSignal_s3_moving,
};

export const INFO = {
  title: 'タイヤ洗浄（VR版）',
  lead: 'あなたはタイヤ洗浄の係です。ダンプの両面のタイヤを洗ってから、道路に出してください。',
  driverAck: BASE_INFO.driverAck,
  guardOk: BASE_INFO.guardOk,
  sideBrake: 'サイドブレーキ',
  moving: '車が動いています',
  nozzle: (name) => `ガン：${name}`,
  seenOk: '合図できる位置',
  seenNg: '合図は届かない位置',
  signalHow: '合図：左手を上げる（止める／手招き）',
  triggerNext: '右手の引き金を引くと、進みます。',
};

// 止めない知らせ（洗い残しがあっても出せる。2026-12-09）
export const NOTE = {
  leftover: (percent) => `タイヤに泥が ${percent}% 残ったまま出します。その分、結果の点が下がります。`,
};

// ダンプの前を横切ろうとしたとき（2026-12-16）。間違いには数えない
export const HOSE_WARN = {
  title: '警告：ダンプの前は横切れません',
  lines: [
    { text: 'ホースが足りず、前には進めません。', color: '#ffb4a8', bold: true },
    { text: '必ず、ダンプの後ろを回ってください。', color: '#ffe07a', bold: true },
  ],
};

// VR：目の前に出す一言。左手を上げている間の、合図の案内
export const CUE = {
  moving: '左手を上げたまま、止めます →「止まれ」',
  stopped: '手招き → 振っている間だけ前へ　上げて止める →「洗浄完了」',
  waving: '振っている間、前へ出ます。泥が出てきたら、手を止めます。',
  again: '手招き → 振っている間だけ前へ　「洗浄完了」は、いちど手を下げてから',
  unseen: 'ここでは、合図が運転手に伝わりません。車から離れ、運転席より前へ出ます。',
  lower: '左手をいちど下げてから、上げ直します。',
  start: 'ダンプが来ます。左手を肩より上に上げて、そのまま止めると「止まれ」の合図です。',
  floor: '上げたまま止めます →「洗い終わり」',
  floorStart: 'ダンプが出ました。床の泥を、排水溝へ向かって洗い流します。終えるときは、左手を上げて止めます。',
  floorNone: 'ダンプが出ました。床に、流す泥は残っていません。',
  error: (text) => `エラー：${text}`,
};
// 入口：VRの操作（VRの中では、はじめの説明の板を出さない）
export const ENTRY_HOW = [
  '水を出す：右手の引き金',
  '歩く：左のスティック　　向きを変える：右のスティックを左右',
  '合図：左手を上げて止める＝「止まれ」「洗浄完了」　左手で手招き＝振っている間だけ前へ出る',
  '直射〜拡散：左手を前に倒す＝直射　後ろに倒す＝拡散',
];
// VR：ガンの上の表示（直射〜拡散の今の段と、切り替え方）
export const GUN_LABEL = { left: '直射', right: '拡散', how: '左手を　前に倒す ◀　▶ 後ろに倒す' };

// 操作の説明（はじめの板）
export function howTo(vr) {
  if (vr) {
    return [
      '歩く：左のスティック　　向きを変える：右のスティックを左右',
      '水を出す：右手のガンを向けて、引き金を引く',
      '直射〜拡散：左手を、前に倒すと直射、後ろに倒すと拡散、まっすぐで中間（ガンの上の表示で確かめます）',
      '合図：左手を肩より上に上げます。上げたまま止めると「止まれ」「洗浄完了」。手招きすると、振っている間だけ前へ出て、やめると止まります',
    ];
  }
  return [
    '見まわす：マウスを動かす　　歩く：W A S D キー',
    '水を出す：洗う所を画面の真ん中の丸に合わせ、左クリックを押したまま',
    '直射〜拡散：数字キー 1〜5',
    '合図：Z＝止まれ　X＝少し前へ　C＝洗浄完了',
    '操作は、画面の左下にいつも出ています。',
  ];
}

// パソコンで試すとき、画面にいつも出しておく操作の一覧
export const PC = {
  guide: [
    ['マウス', '見まわす（Q・E キーでも回せます）'],
    ['W A S D', '歩く'],
    ['左クリック', '押している間、水が出る'],
    ['1〜5', 'ガンの切り替え（1 直射 〜 5 拡散）'],
  ],
  signal: (label) => `合図「${label}」`,
  esc: ['Esc', 'マウスを外す'],
  hintModal: 'クリック または Enter キーで進みます',
  hintLock: '画面をクリックすると、マウスで見まわせます',
};

export const RESULT = {
  title: BASE_RESULT.title,
  time: BASE_RESULT.time,
  penalty: BASE_RESULT.penalty,
  tireLeft: (percent) => `タイヤの洗い残し（両面） ${percent}%`,
  floorLeft: BASE_RESULT.floorLeft,
  rankWord: BASE_RESULT.rankWord,
};

// 「説明」を押したときに出す中身。1行目は今やること、あとはその場面のコツ
export function helpFor(state, { vr = true } = {}) {
  const fire = vr ? 'ガンを向けて引き金を引く' : '画面の真ん中を向けて左クリックを押す';
  const lines = [];
  if (state === 'incoming') lines.push('ダンプが入ってきます。「止まれ」の合図を出して、洗浄場で止めます。', SEEN);
  if (state === 'stopping') lines.push('運転手が止まるのを待ちます。サイドブレーキを引いてから近づきます。');
  if (state === 'wash1') {
    lines.push(`タイヤのそばへ歩いて行き、${fire}と水が出ます。`);
    lines.push('手前の面を洗ったら、車の後ろを回って、反対の面も同じように洗います。戻るときも後ろを回ります。前はホースが足りず、横切れません。');
    lines.push('泥は上から下へ流れます。タイヤハウス、タイヤの上のほうから順に洗います。');
    lines.push('こびりついた泥は直射に近いほどよく落ち、拡散では薄く残ります。近づくほど水は強く当たります。');
    lines.push('地面に接している部分は洗えません。両面を洗ったら、' + SEEN.replace('合図します。', '「少し前へ」の合図を出します。'));
  }
  if (state === 'moving') lines.push(vr ? '手招きしている間、前へ出ます。泥の部分が出てきたら、手を止めます。車の先が黄色の線に来た所が目安です。' : '泥の部分が出てきたら、合図で止めます。車の先が黄色の線に来た所が目安です。', '車が動いている間は、近づきません。');
  if (state === 'short') lines.push('まだ泥が出てきていません。もう一度「少し前へ」の合図を出します。');
  if (state === 'wash2') {
    lines.push('出てきた泥を、両面とも洗います。');
    lines.push('洗い終わったら、' + SEEN.replace('合図します。', '「洗浄完了」の合図を出します。'));
    lines.push('洗い終わりは自分で決めます。泥が残っていても出せますが、その分、結果の点が下がります。');
  }
  if (state === 'ack' || state === 'exit') lines.push('誘導員が道路の安全を確かめて、ダンプを出します。車の前の進路には入りません。');
  if (state === 'floor') {
    lines.push('ダンプが出ました。床の泥を、排水溝へ向かって洗い流します。');
    lines.push('排水溝の反対側に立ち、手前から排水溝のほうへ押し流します。排水溝を背にして水をかけても、泥は流れません。');
    lines.push('ガンを拡散にすると広く流せます。終えるときは、' + (vr ? '左手を上げて止めます。' : 'F キー（洗い終わり）を押します。'));
  }
  return { title: STEP[state] || '', lines };
}
