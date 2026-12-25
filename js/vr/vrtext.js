// VR版の、文字で出す文。VRの中では文字を出さないので、入口のページに書く分だけ（VRの中で伝えることは、先輩の声＝lessontext.js）。

import { formatTime } from '../score.js';

// 入口：VRの操作
export const ENTRY_HOW = [
  '案内は、先輩の声だけです。音を出して遊びます。',
  '水を出す：右手の引き金',
  '歩く：左のスティック　　向きを変える：右のスティックを左右',
  '合図：左手を上げて止める＝「止まれ」「洗浄完了」　左手で手招き＝振っている間だけ前へ出る',
  '直射〜拡散：左手を前に倒す＝直射　後ろに倒す＝拡散',
  'はじめに、先輩が横について教えます。練習を飛ばす：右手の A ボタンを長押し',
];

// 途中でこわれたとき。これだけは、VRの中でも目の前に出す（実機では、ほかに知る方法が無い）
export const errorText = (text) => `エラー：${text}`;

// VRを終えて入口に戻ったとき：前の回の結果の数字（教える人が、あとで見るため）
export function lastText({ rank, seconds, mistakes, tireLeft, floorLeft }, speed = '') {
  const line = `前の回の結果：ランク ${rank}　時間 ${formatTime(seconds)}　間違い ${mistakes}回　洗い残し タイヤ ${Math.round(tireLeft * 100)}%・床 ${Math.round(floorLeft * 100)}%`;
  return speed ? `${line}\n${speed}` : line;
}
