// 操作画面（3Dの上に重ねる DOM）。帯、ボタン、吹き出し、止めて出す文、結果、縦持ちの案内。

import { BUTTON, INFO, RESULT } from './text.js';

function el(tag, className, text) {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text !== undefined) e.textContent = text;
  return e;
}

function formatWhen(d) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日 ${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function createUI(root, onAction, { screenPos } = {}) {
  root.textContent = '';

  const band = el('div', 'band');
  const timer = el('div', 'timer');
  timer.hidden = true;
  // 「説明」と「音」のボタン（左上、手順の帯の下）
  const tools = el('div', 'tools');
  const helpBtn = el('button', 'tool-btn', BUTTON.help);
  const soundBtn = el('button', 'tool-btn', BUTTON.soundOn);
  for (const [b, ev] of [[helpBtn, 'help'], [soundBtn, 'sound']]) {
    b.type = 'button';
    b.addEventListener('click', (e) => { e.preventDefault(); if (!modalOpen) onAction(ev); });
  }
  tools.append(helpBtn, soundBtn);
  const brake = el('div', 'brake', INFO.sideBrake);
  const bubbles = el('div', 'bubbles');
  const bar = el('div', 'bar');
  const signals = el('div', 'bar-signals');
  const moves = el('div', 'bar-moves');
  bar.append(signals, moves);
  // ガンの切り替え：上が直射、下が拡散。5段階
  const nozzle = el('div', 'nozzle');
  nozzle.append(el('div', 'nozzle-label', INFO.nozzleLabels[0]));
  const nozzleButtons = [];
  for (let n = 1; n <= 5; n++) {
    const b = el('button', 'nozzle-btn');
    b.type = 'button';
    b.setAttribute('aria-label', 'ガンの段階 ' + n);
    b.dataset.level = String(n);
    const shape = el('span', 'nozzle-shape');
    shape.style.width = (6 + (n - 1) * 7) + 'px'; // 下へ行くほど広がる水の形
    b.append(shape);
    nozzleButtons.push(b);
    nozzle.append(b);
  }
  nozzle.append(el('div', 'nozzle-label', INFO.nozzleLabels[1]));
  nozzle.hidden = true;
  // 洗いながら変えられるよう、ガンを持つ指とは別の指で押す・なぞる操作を直接受ける
  // （2本目の指のタップは click にならないので、pointer の出来事で受ける）
  let nozzlePointer = null;
  const pickNozzle = (e) => {
    let best = null; let bestGap = Infinity;
    for (const b of nozzleButtons) {
      const r = b.getBoundingClientRect();
      const gap = Math.abs((r.top + r.bottom) / 2 - e.clientY);
      if (gap < bestGap) { bestGap = gap; best = b; }
    }
    if (best && !modalOpen) onAction('nozzle:' + best.dataset.level);
  };
  nozzle.addEventListener('pointerdown', (e) => { e.preventDefault(); nozzlePointer = e.pointerId; pickNozzle(e); });
  nozzle.addEventListener('pointermove', (e) => { if (e.pointerId === nozzlePointer) pickNozzle(e); });
  const endNozzle = (e) => { if (e.pointerId === nozzlePointer) nozzlePointer = null; };
  nozzle.addEventListener('pointerup', endNozzle);
  nozzle.addEventListener('pointercancel', endNozzle);
  const overlay = el('div', 'overlay');
  const rotate = el('div', 'rotate', INFO.rotate);
  root.append(band, tools, timer, brake, bubbles, bar, nozzle, overlay, rotate);
  band.hidden = brake.hidden = overlay.hidden = tools.hidden = true;

  const ARM_DELAY_MS = 400;    // ボタンが出てから受け付けるまでの間
  let armedAt = 0;
  let lastLabels = '';
  let modalOpen = false;
  const liveBubbles = new Set();

  function button(label, kind, handler) {
    const b = el('button', `btn btn-${kind}`, label);
    b.type = 'button';
    b.addEventListener('click', (e) => { e.preventDefault(); handler(); });
    return b;
  }

  function card(...children) {
    overlay.textContent = '';
    const c = el('div', 'card');
    c.append(...children);
    overlay.append(c);
    overlay.hidden = false;
    return c;
  }

  const ui = {
    get modalOpen() { return modalOpen; },
    get armed() { return performance.now() >= armedAt; },
    portrait: () => window.innerHeight > window.innerWidth,

    showIntro() {
      const how = el('ul', 'how');
      for (const line of INFO.introHow) how.append(el('li', '', line));
      card(el('h1', 'title', INFO.introTitle), el('p', 'lead', INFO.introLead), how,
        button(BUTTON.start, 'primary', () => onAction('start')));
    },
    hideIntro() { overlay.hidden = true; overlay.textContent = ''; },

    setStep(label) { band.textContent = label; band.hidden = !label; },
    setSideBrake(on) { brake.hidden = !on; },
    // 「説明」「音」のボタンを出す・隠す
    setTools(visible) { tools.hidden = !visible; },
    setSound(on) { soundBtn.textContent = on ? BUTTON.soundOn : BUTTON.soundOff; },
    // 「説明」を押したときの案内。読んでいる間は止まる。「とじる」で戻る
    showHelp({ title, lines }) {
      modalOpen = true;
      const list = el('ul', 'help-lines');
      for (const line of lines) list.append(el('li', '', line));
      const c = card(el('div', 'help-title', title), list, button(BUTTON.close, 'primary', () => {
        modalOpen = false;
        overlay.hidden = true;
        overlay.textContent = '';
      }));
      c.classList.add('card-help');
    },
    // 上の真ん中に出す、かかった時間。null で隠す
    setTimer(text) { timer.hidden = text === null; if (text !== null && timer.textContent !== text) timer.textContent = text; },

    // ガンの切り替えを出す・隠す。level は今の段階（1＝直射 … 5＝拡散）
    setNozzle({ visible, level }) {
      nozzle.hidden = !visible;
      for (const b of nozzleButtons) b.classList.toggle('is-on', Number(b.dataset.level) === level);
    },

    // 洗う場面では、ボタンを右上へ移す（画面の下のほうに指を置いてガンを使うため）
    setBarTop(on) { bar.classList.toggle('is-top', on); },

    setButtons(list) {
      const labels = list.map((b) => b.label).join('|');
      if (labels === lastLabels) return; // 同じ並びなら作り直さない
      lastLabels = labels;
      armedAt = performance.now() + ARM_DELAY_MS;
      signals.textContent = '';
      moves.textContent = '';
      for (const { event, label, kind } of list) {
        (kind === 'signal' ? signals : moves).append(button(label, kind, () => { if (!modalOpen && performance.now() >= armedAt) onAction(event); }));
      }
    },

    bubble(who, text, ms = 1500) {
      const b = el('div', `bubble bubble-${who}`, text);
      const item = { who, node: b };
      bubbles.append(b);
      liveBubbles.add(item);
      ui.update();
      setTimeout(() => { b.remove(); liveBubbles.delete(item); }, ms);
    },

    // 画面を止めて文を出す。「わかった」で閉じる
    stop(text) {
      modalOpen = true;
      return new Promise((resolve) => {
        const c = card(el('p', 'stop-text', text), button(BUTTON.ok, 'primary', () => {
          modalOpen = false;
          overlay.hidden = true;
          overlay.textContent = '';
          resolve();
        }));
        c.classList.add('card-stop');
      });
    },

    // 結果：ランク（S〜E）、かかった時間、洗い残し
    showResult({ rank, timeText, mistakes, penaltySeconds, tirePercent, floorPercent, when }) {
      const lines = el('ul', 'result-lines');
      lines.append(el('li', '', RESULT.time(timeText)));
      if (mistakes > 0) lines.append(el('li', '', RESULT.penalty(mistakes, penaltySeconds)));
      lines.append(el('li', '', RESULT.tireLeft(tirePercent)), el('li', '', RESULT.floorLeft(floorPercent)));
      const head = el('div', 'rank-row');
      head.append(el('div', 'rank rank-' + rank, rank), el('div', 'rank-word', RESULT.rankWord[rank]));
      const c = card(el('div', 'result-title', RESULT.title), head, lines, el('div', 'when', formatWhen(when)),
        button(BUTTON.retry, 'primary', () => onAction('retry')));
      c.classList.add('card-result');
    },
    hideResult() { overlay.hidden = true; overlay.textContent = ''; },

    // 吹き出しを、話している人の頭の上に置き直す（毎コマ呼ぶ）
    update() {
      if (!screenPos) return;
      const base = root.getBoundingClientRect();
      for (const { who, node } of liveBubbles) {
        const p = screenPos(who);
        const x = Math.min(Math.max(p.x - base.left, 70), base.width - 70);
        const y = Math.min(Math.max(p.y - base.top, 64), base.height - 90);
        node.style.left = `${x}px`;
        node.style.top = `${y}px`;
      }
    },
  };

  return ui;
}
