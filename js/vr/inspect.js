// ④ 目で確認。画面を持たない。
// タイヤと同じ側から、近くで、タイヤのほうを見ている時間をためる。たまったら「見た」。

export const LOOK = {
  dist: 3.0,      // これより近くで見る（m）
  deg: 22,        // 視線の真ん中から、この角度の中にタイヤがある
  seconds: 0.8,   // 見ている時間
  side: 1.3,      // 車の横に出ている（車体の向こうのタイヤは見えない）
};

// spots：タイヤの位置（stand.js の wheelSpots）
export function createInspect(spots) {
  const seen = new Map(spots.map((s) => [s.id, 0]));
  const cosLimit = Math.cos((LOOK.deg * Math.PI) / 180);

  return {
    total: spots.length,
    // head：目の位置、dir：見ている向き、tx：車の位置、dt：秒。今回「見た」になったタイヤの名前を返す
    look(head, dir, tx, dt) {
      const done = [];
      const dl = Math.hypot(dir.x, dir.y, dir.z) || 1;
      for (const s of spots) {
        if (seen.get(s.id) >= LOOK.seconds) continue;
        if (Math.sign(head.z) !== Math.sign(s.z) || Math.abs(head.z) < LOOK.side) continue;
        const vx = s.x + tx - head.x; const vy = s.y - head.y; const vz = s.z - head.z;
        const dist = Math.hypot(vx, vy, vz);
        if (dist > LOOK.dist || dist < 1e-6) continue;
        const cos = (vx * dir.x + vy * dir.y + vz * dir.z) / (dist * dl);
        if (cos < cosLimit) continue;
        const t = seen.get(s.id) + dt;
        seen.set(s.id, t);
        if (t >= LOOK.seconds) done.push(s.id);
      }
      return done;
    },
    has: (id) => seen.get(id) >= LOOK.seconds,
    count: () => [...seen.values()].filter((t) => t >= LOOK.seconds).length,
    done() { return this.count() === spots.length; },
    reset() { for (const id of seen.keys()) seen.set(id, 0); },
  };
}
