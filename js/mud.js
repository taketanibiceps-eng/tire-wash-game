// タイヤの泥。画面を持たない。
// タイヤ1本ごとに、外まわり12等分・ホイール・タイヤハウス、後輪にはダブルタイヤのすき間。
// 水をかけた所の泥は下へ流れ、すぐ下の区画を汚す。いちばん下まで来た泥は床へ落ちる。
// だから上から順に洗うと早く、下を先に洗うと上の泥でまた汚れて時間がかかる。

const WHEELS = ['front', 'rear1', 'rear2'];
const SECTORS = 12;            // 外まわりの等分（1区画30度）
const WASH = 8;                // 落ちる速さ（1秒あたり）。泥1つぶんが約0.45秒で落ちる
const TRACE = 0.03;            // これより薄く残った泥は、落ち切ったことにする
const RUNOFF_BELOW = 0.25;     // 薄くなった泥水は下の区画に付かず、そのまま床へ落ちる
const STUBBORN_PRESSURE = 0.6; // これより弱い水（拡散寄り）では、こびりついた泥を落とし切れない
const STAIN = 0.4;             // 弱い水で洗ったときに薄く残る、こびりつきの量
const DOWN_DEG = 270;          // 真下の向き（右を0度、反時計まわり）
const BLOCK_HALF_DEG = 35;     // 真下からこの角度以内は地面に隠れて水が届かない
const DEG = Math.PI / 180;

export const SECTOR_DEG = 360 / SECTORS;

// 区画の中心の向き（タイヤに固定した角度）
export function sectorCenterDeg(sector) {
  return sector * SECTOR_DEG + SECTOR_DEG / 2;
}

function angleDistance(a, b) {
  const d = Math.abs(((a - b) % 360 + 360) % 360);
  return d > 180 ? 360 - d : d;
}

function buildZones() {
  const zones = [];
  for (const wheel of WHEELS) {
    for (let s = 0; s < SECTORS; s++) zones.push({ id: `${wheel}_t${s}`, wheel, kind: 'tread', sector: s, amount: 1 });
    zones.push({ id: `${wheel}_hub`, wheel, kind: 'hub', amount: 1 });
    zones.push({ id: `${wheel}_house`, wheel, kind: 'house', amount: 1 });
    if (wheel !== 'front') zones.push({ id: `${wheel}_gap`, wheel, kind: 'gap', amount: 1 });
  }
  return zones;
}

export const DRIP = 0.35;      // ゲームで使う drip の値。洗いはじめから、床が少しずつ汚れていくように

// drip：洗った泥のうち、下の区画へ流れずに、すぐ床へ落ちる割合（0なら全部が下へ流れる）
export function createMud({ drip = 0 } = {}) {
  let rotation = 0; // 前へ進む向きのタイヤの回転（度）。画面のタイヤと同じ値を入れる
  let changed = false;
  const zones = buildZones();
  const byId = new Map(zones.map((z) => [z.id, z]));
  const dropped = { front: 0, rear1: 0, rear2: 0 }; // 床へ落ちた泥（タイヤごと）

  // 右へ進むとタイヤは時計まわりに回るので、区画の向きは回転のぶん減る
  const worldDeg = (sector) => sectorCenterDeg(sector) - rotation;
  const treadHeight = (sector) => Math.sin(worldDeg(sector) * DEG);
  const treadBlocked = (sector) => angleDistance(worldDeg(sector), DOWN_DEG) <= BLOCK_HALF_DEG;
  const tread = (wheel, sector) => byId.get(`${wheel}_t${(sector + SECTORS) % SECTORS}`);

  function isReachable(id) {
    const z = byId.get(id);
    if (!z) return false;
    return z.kind !== 'tread' || !treadBlocked(z.sector);
  }

  // 区画の高さ（上ほど大きい）。洗う順番の目安
  function heightOf(id) {
    const z = byId.get(id);
    if (z.kind === 'house') return 1.5;
    if (z.kind === 'tread') return treadHeight(z.sector);
    return z.kind === 'hub' ? 0 : -0.05;
  }

  // その区画の泥が流れていく先。[[区画, 割合], …]。空なら床へ落ちる
  function flowTargets(z) {
    const all = [...Array(SECTORS).keys()];
    if (z.kind === 'house') {
      // タイヤのいちばん上の2区画へ
      const top = all.sort((a, b) => treadHeight(b) - treadHeight(a)).slice(0, 2);
      return top.map((s) => [tread(z.wheel, s), 0.5]);
    }
    if (z.kind === 'tread') {
      const a = (z.sector + 1) % SECTORS; const b = (z.sector + SECTORS - 1) % SECTORS;
      const lower = treadHeight(a) < treadHeight(b) ? a : b;
      if (treadHeight(lower) >= treadHeight(z.sector) || treadBlocked(lower)) return [];
      return [[tread(z.wheel, lower), 1]];
    }
    // ホイール・すき間：前側と後ろ側それぞれの、いちばん下の届く区画へ
    const open = all.filter((s) => !treadBlocked(s));
    const lowest = (side) => open.filter(side).sort((p, q) => treadHeight(p) - treadHeight(q))[0];
    const targets = [lowest((s) => Math.cos(worldDeg(s) * DEG) >= 0), lowest((s) => Math.cos(worldDeg(s) * DEG) < 0)]
      .filter((s) => s !== undefined);
    return targets.map((s) => [tread(z.wheel, s), 1 / targets.length]);
  }

  // pressure：水の当たる強さ（1 が標準。ガンを直射にするほど強い）
  function spray(id, dt, pressure = 1) {
    const z = byId.get(id);
    if (!z || z.amount <= 0 || !isReachable(id)) return false;
    const weak = pressure < STUBBORN_PRESSURE;
    if (weak && z.amount <= STAIN) return false; // 弱い水では、こびりつきはこれ以上落ちない
    const thin = z.amount < RUNOFF_BELOW;
    let moved = z.amount * (1 - Math.exp(-WASH * pressure * dt));
    if (weak) moved = Math.min(moved, z.amount - STAIN);
    else if (z.amount - moved < TRACE) moved = z.amount;
    z.amount -= moved;
    const targets = thin ? [] : flowTargets(z);
    const direct = targets.length === 0 ? moved : moved * drip;
    dropped[z.wheel] += direct;
    for (const [target, share] of targets) target.amount += (moved - direct) * share;
    changed = true;
    return true;
  }

  return {
    zones,
    setRotation(deg) { rotation = deg; },
    isReachable,
    heightOf,
    spray,
    reachableRemaining: () => zones.filter((z) => z.amount > 0 && isReachable(z.id)).length,
    totalRemaining: () => zones.filter((z) => z.amount > 0).length,
    // 床へ落ちた泥を取り出す（取り出したぶんは0に戻る）
    takeDropped() {
      const out = { ...dropped };
      dropped.front = dropped.rear1 = dropped.rear2 = 0;
      return out;
    },
    // 前に聞かれてから泥が動いたか（表示の更新用）
    consumeChanged() {
      const was = changed;
      changed = false;
      return was;
    },
    // そのタイヤの洗い残し（0〜1）
    wheelLeft(wheel) { const list = zones.filter((z) => z.wheel === wheel); return list.reduce((s, z) => s + Math.min(1, z.amount), 0) / list.length; },
    // 挙げたタイヤのほかは、きれいにしておく（練習の車）
    keepOnly(wheels) { for (const z of zones) if (!wheels.includes(z.wheel)) z.amount = 0; changed = true; },
    reset() {
      rotation = 0;
      for (const z of zones) z.amount = 1;
      dropped.front = dropped.rear1 = dropped.rear2 = 0;
      changed = true;
    },
  };
}
