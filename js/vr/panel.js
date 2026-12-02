// 空間に浮かべる板（文とボタン）の並びを決める。画面を持たない。
// 単位は板の絵の点（px）。左上が (0, 0)。

const PAD = 22;        // ふちの余白
const GAP = 14;        // ボタンどうしのすき間
const TITLE_H = 58;    // 題の高さ
const BUTTON_H = 84;   // ボタンの高さ

// spec：{ w, h, title, lines, buttonRows: [[{ id, label, kind, disabled }, …], …] }
// 戻り：{ title: {x,y,w,h}|null, text: {x,y,w,h}, rects: [{ id, label, kind, disabled, x, y, w, h }] }
export function layout(spec) {
  const { w, h, title = '', buttonRows = [] } = spec;
  const rows = buttonRows.filter((r) => r.length > 0);
  const buttonsH = rows.length * BUTTON_H + Math.max(0, rows.length - 1) * GAP;
  const top = h - PAD - buttonsH;
  const rects = [];
  rows.forEach((row, i) => {
    const bw = (w - PAD * 2 - GAP * (row.length - 1)) / row.length;
    row.forEach((b, j) => {
      rects.push({ id: b.id, label: b.label, kind: b.kind || 'act', disabled: !!b.disabled, x: PAD + j * (bw + GAP), y: top + i * (BUTTON_H + GAP), w: bw, h: BUTTON_H });
    });
  });
  const titleBox = title ? { x: PAD, y: PAD, w: w - PAD * 2, h: TITLE_H } : null;
  const textY = PAD + (title ? TITLE_H + 6 : 0);
  const text = { x: PAD, y: textY, w: w - PAD * 2, h: Math.max(0, top - GAP - textY) };
  return { title: titleBox, text, rects };
}

// 押した点（px）にあるボタンの名前。無ければ null。押せないボタンは当たらない
export function hit(rects, px, py) {
  for (const r of rects) {
    if (!r.disabled && px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h) return r.id;
  }
  return null;
}

const NO_HEAD = '、。）」！？';
const unit = (ch) => (ch.charCodeAt(0) < 0x100 ? 0.5 : 1);

// 文を折り返す。maxUnits：1行に入る全角の字数（半角は0.5字）。行の頭に句読点は置かない
export function wrap(text, maxUnits) {
  const lines = [];
  let line = ''; let used = 0;
  for (const ch of text) {
    const u = unit(ch);
    if (used + u > maxUnits + 1e-9 && !NO_HEAD.includes(ch)) {
      lines.push(line);
      line = ''; used = 0;
    }
    line += ch; used += u;
  }
  if (line) lines.push(line);
  return lines;
}
