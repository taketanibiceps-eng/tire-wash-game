// 水をかける操作。指を置いた所にガンが出て、水は指の少し上（画面の上のほう）へ飛ぶ。
// 当たる所が指で隠れないようにするため。
// かける相手（タイヤの泥／床の泥）は use() で切り替える。
//   target = { aim: [横, 縦]（画面の高さに対する割合。ガンを構える向き）,
//              radius(nozzle) -> 当たる範囲の半径（m）, apply(aimX, aimY, dt, nozzle) }

import { nozzleAt } from './nozzle.js';

export function createSpray(canvas, { scene }) {
  let enabled = false;
  let target = null;
  let level = 1;       // 1＝直射 … 5＝拡散
  let activeId = null; // 最初に触れた指だけを追う。2本目以降は無視
  let x = 0; let y = 0;

  canvas.addEventListener('pointerdown', (e) => {
    if (!enabled || activeId !== null) return;
    activeId = e.pointerId;
    x = e.clientX; y = e.clientY;
  });
  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerId !== activeId) return;
    x = e.clientX; y = e.clientY;
  });
  const release = (e) => { if (e.pointerId === activeId) activeId = null; };
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);

  // 指の位置（ガンの握り）から、水の当たる所までのずれ（px）。この間にガンが見える。
  // 向きは相手ごとに決める：タイヤは横向き（左手前から右のタイヤへ）、床は前向き（排水溝へ）
  const aimOffset = () => {
    const h = Math.min(520, Math.max(300, canvas.clientHeight));
    const [ax, ay] = target ? target.aim : [0, -0.28];
    return { x: ax * h, y: ay * h };
  };

  return {
    get active() { return enabled && activeId !== null; },
    get level() { return level; },
    setLevel(n) { level = Math.min(5, Math.max(1, Math.round(n))); },
    aimOffset,
    use(next) { target = next; },
    enable(on) {
      enabled = on;
      if (!on) { activeId = null; scene.stopGun(); }
    },
    update(dt) {
      if (!enabled || activeId === null || !target) { scene.stopGun(); return; }
      const nozzle = nozzleAt(level);
      const off = aimOffset();
      const aimX = x + off.x; const aimY = y + off.y;
      scene.aimGun(x, y, aimX, aimY, target.radius(nozzle));
      target.apply(aimX, aimY, dt, nozzle);
    },
  };
}
