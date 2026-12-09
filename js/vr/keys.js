// パソコンで試すときの、キーの決まり。画面を持たない。
// 板のボタンと同じことを、キーでもできるようにする（板で押せないときは、キーでも押せない）。

export const MODAL_GUARD_MS = 500; // 文の板は、出てからこれだけの間は閉じない

const KEY = { KeyZ: 'signal:stop', KeyX: 'signal:forward', KeyC: 'signal:done', KeyH: 'help', KeyF: 'finish' };
const LABEL = { 'signal:stop': 'Z', 'signal:forward': 'X', 'signal:done': 'C', help: 'H', finish: 'F' };
const CONFIRM = ['Enter', 'NumpadEnter', 'Space'];

const buttons = (spec) => (spec && spec.buttonRows ? spec.buttonRows.flat() : []);

// 合図の板を出すか。パソコンでは出さない（画面をふさぐ。手順と合図は、画面の左の一覧とキーで足りる）。
// VRでも出さない（2026-12-09 実機で「不要・見えにくい」。合図は左手の動き、案内は目の前の一言で足りる）
export function boardShown(mode, hasLeftHand) { return false; } // eslint-disable-line no-unused-vars

// そのボタンのキーの字。キーが無いボタンは null
export function keyOf(id) { return LABEL[id] || null; }

// 押したキーが、どの板のどのボタンにあたるか。あたらなければ null
// board：左手の板の中身、modal：目の前の文の板の中身（出ていなければ無し）、modalAgeMs：文の板が出てからの時間
export function keyTarget(code, { board = null, modal = null, modalAgeMs = Infinity } = {}) {
  if (modal) {
    if (!CONFIRM.includes(code) || modalAgeMs < MODAL_GUARD_MS) return null;
    const b = buttons(modal)[0];
    return b ? { panel: 'modal', id: b.id } : null;
  }
  const id = KEY[code];
  if (!id) return null;
  const b = buttons(board).find((x) => x.id === id);
  return b && !b.disabled ? { panel: 'board', id } : null;
}
