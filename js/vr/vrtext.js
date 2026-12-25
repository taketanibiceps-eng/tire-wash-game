// VR版の、文字で出す文。VRの中では文字を出さないので、入口のページに書く分だけ（練習で教えることは、先輩の声＝lessontext.js）。

import { formatTime } from '../score.js';

// 入口：VRの操作
export const ENTRY_HOW = [
  'はじめは練習です。先輩が横について、声で教えます。音を出して遊びます。',
  '本番に、先輩はいません。一人でやります。終わると、このページに結果が出ます。',
  '水を出す：右手の引き金',
  '歩く：左のスティック　　向きを変える：右のスティックを左右',
  '合図：左手を上げて止める＝「止まれ」「洗浄完了」　左手で手招き＝振っている間だけ前へ出る',
  '直射〜拡散：左手を前に倒す＝直射　後ろに倒す＝拡散',
  '練習を飛ばす：右手の A ボタンを長押し',
];

// 途中でこわれたとき。これだけは、VRの中でも目の前に出す（実機では、ほかに知る方法が無い）
export const errorText = (text) => `エラー：${text}`;

// 気を付ける所（結果に出す）。front と hidden は、間違いの回数には入れていない
export const NOTE_TEXT = {
  noStop: 'ダンプを止めずに通した。洗わずに出すと、道路に泥が落ちる',
  approachEarly: 'ダンプが止まり、サイドブレーキを引く前に近づいた',
  nearMoving: '動いているダンプに近づいた',
  unseen: '運転手から見えない所で合図を出した',
  stopLate: 'ダンプを前へ出しすぎた。下の泥が出てきた所で、手招きをやめる',
  wrongSignal_incoming: 'ちがう合図を出した。ダンプが入ってきたら、まず「止まれ」',
  alreadyStopped: '止まっているダンプに「止まれ」を出した',
  wrongSignal_moving: 'ダンプが動いている間に「洗浄完了」を出した。先に止める',
  front: 'ダンプの前を横切ろうとした。反対側へは、後ろを回る',
  hidden: '運転手から見えない所で左手を挙げた。車から離れて、運転席より前で挙げる',
};

// 終わったあと、入口のページに出す結果。notes：{ 名前: 回数 }
export function resultText({ rank, points, seconds, mistakes, tireLeft, floorLeft }, notes, speed = '') {
  const list = Object.entries(notes).map(([id, n]) => `・${NOTE_TEXT[id]}${n > 1 ? `（${n}回）` : ''}`);
  const body = [`時間 ${formatTime(seconds)}　　間違い ${mistakes}回`, `洗い残し：タイヤ ${Math.round(tireLeft * 100)}%　床 ${Math.round(floorLeft * 100)}%`];
  if (list.length) body.push('', '気を付ける所', ...list);
  if (speed) body.push('', speed);
  return { title: `結果：ランク ${rank}（${points}点）`, body: body.join('\n') };
}
