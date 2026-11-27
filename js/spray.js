// 水をかける操作。指の位置 → 当たり判定。
// かける相手（タイヤの泥／床の泥）は use() で切り替える。
//   区画でかける相手： target = { pick(x, y) -> id|null, spray(id, dt) -> boolean, changed(id) }
//   点でかける相手：   target = { point(x, y, dt) }

const SPREAD_PX = 28; // 指の周りにも水がかかる範囲
const OFFSETS = [[0, 0], [SPREAD_PX, 0], [-SPREAD_PX, 0], [0, SPREAD_PX], [0, -SPREAD_PX]];

export function createSpray(canvas, { scene }) {
  let enabled = false;
  let target = null;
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

  return {
    get active() { return enabled && activeId !== null; },
    use(next) { target = next; },
    enable(on) {
      enabled = on;
      if (!on) { activeId = null; scene.sprayAt(0, 0, false); }
    },
    update(dt) {
      if (!enabled || activeId === null || !target) { scene.sprayAt(0, 0, false); return; }
      scene.sprayAt(x, y, true);
      if (target.point) { target.point(x, y, dt); return; }
      const hit = new Set();
      for (const [dx, dy] of OFFSETS) {
        const id = target.pick(x + dx, y + dy);
        if (id) hit.add(id);
      }
      for (const id of hit) {
        if (target.spray(id, dt)) target.changed(id);
      }
    },
  };
}
