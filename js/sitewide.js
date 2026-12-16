// VR版の現場の景色：仮囲い（四方）・現場事務所・掘削（山留め）・バックホウ・資材置き場・まわりの建物。
// 置き場所は sitelayout.js。ここは形だけ。箱と筒の組み合わせで作り、名前やマークは入れない。
// site：Blender で作った部品（仮囲い・建物・敷鉄板など）。place：部品を1つ取り出して置く関数（ground.js）

import * as THREE from '../vendor/three.module.min.js';
import { labelPlane } from './textures.js';
import { OFFICE, PIT, HAUL, sitePanels } from './sitelayout.js';
import { addTown, wall, mat as paint, cbox, tint, bounce } from './sitetown.js';
import { prefabWall, prefabGlass, fanGrille, boardPapers, corrugated } from './facade.js';

const PLATE_SHORT = 1.524;       // 敷鉄板の短いほう
const PLATE_Y = 0.06;            // 敷鉄板を置く高さ（洗浄場の敷鉄板と同じ）

// 同じ色は、同じ材質を使い回す（あとで材質ごとに1つにまとめるので、描く回数が増えない）
const mats = new Map();
function mat(color) {
  if (!mats.has(color)) mats.set(color, new THREE.MeshLambertMaterial({ color }));
  return mats.get(color);
}

const C = {
  wall: 0xe9e7dd, frame: 0x7d848c, roof: 0x9aa0a6, sash: 0xd6dade, glass: 0x46627a, steel: 0x8a9098, galv: 0xb4bbc2,
  yellow: 0xf0b21c, dark: 0x26272a, weight: 0x35363a, rust: 0x6a4b3c, wood: 0xa98a5c, woodDark: 0x8c7048,
  pitSoil: 0x6f5a40, rail: 0xf2c21a, toe: 0xd8d2c0, white: 0xf4f4f0, green: 0x1e8e4e, sheet: 0xe6eef7, toilet: 0xcfd8dc, door: 0xaab7bf, stone: 0x4a4640,
};

function box(w, h, d, color, x, y, z) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(color));
  m.position.set(x, y, z);
  return m;
}

// 筒。axis：軸の向き（'x' 'y' 'z'）
function cyl(r, len, color, x, y, z, axis = 'y', seg = 10) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, seg), mat(color));
  if (axis === 'x') m.rotation.z = Math.PI / 2;
  if (axis === 'z') m.rotation.x = Math.PI / 2;
  m.position.set(x, y, z);
  return m;
}

// 2点をつなぐ角材（x–y の面の中）。戻り：先の点
function beam(group, from, deg, len, th, wd, color, z = 0) {
  const a = (deg * Math.PI) / 180;
  const to = { x: from.x + Math.cos(a) * len, y: from.y + Math.sin(a) * len };
  const m = box(len, th, wd, color, (from.x + to.x) / 2, (from.y + to.y) / 2, z);
  m.rotation.z = a;
  group.add(m);
  return to;
}

function link(group, p, q, th, color, z = 0) {
  const deg = (Math.atan2(q.y - p.y, q.x - p.x) * 180) / Math.PI;
  beam(group, p, deg, Math.hypot(q.x - p.x, q.y - p.y), th, th, color, z);
}

// ---- 仮囲い ----
function addFence(g, site, place) {
  for (const p of sitePanels()) g.add(place(site, 'FencePanel', p.x, 0, p.z, p.rotY));
}

// ---- ダンプの道（敷鉄板）----
function addHaulRoad(g, site, place, skin) {
  const len = HAUL.x1 - HAUL.x0;
  g.add(box(len, 0.06, HAUL.half * 2 + 0.3, C.stone, (HAUL.x0 + HAUL.x1) / 2, 0.03, 0));   // 下の砕石
  let i = 0;
  for (let x = HAUL.x1 - PLATE_SHORT / 2; x > HAUL.x0; x -= PLATE_SHORT) {
    g.add(place(site, 'SteelPlate', x, PLATE_Y, 0, i % 2 ? Math.PI : 0));   // 長いほうを、道の幅に渡す
    if (skin) g.add(skin(x, 0, PLATE_SHORT, HAUL.half * 2));
    i += 1;
  }
}

// 窓ガラス：空の映り込みが、見る向きで変わる
let glassMat = null;
function glassPane(g, w, h, x, y, z, rotY, n) {
  if (!glassMat) glassMat = new THREE.MeshStandardMaterial({ map: prefabGlass(), vertexColors: true, roughness: 0.08, metalness: 0, envMapIntensity: 1.5 });
  const o = wall(g, glassMat, w, h, w * 2, h * 2, 0xffffff, x, y, z, rotY, (n % 2) * 0.5, (Math.floor(n / 2) % 2) * 0.5);
  return o;
}
// 室外機。正面（羽根のあみ）は、rotY の向き（0 で +z）
function outdoorUnit(g, x, y, z, rotY) {
  const u = new THREE.Group();
  cbox(u, 0.8, 0.58, 0.3, 0xe6e4dc, 0, 0.35, 0); wall(u, paint('fan', fanGrille), 0.78, 0.56, 0.78, 0.56, 0xffffff, 0, 0.35, 0.153);
  for (const s of [-0.28, 0.28]) cbox(u, 0.09, 0.06, 0.36, 0x5a5d60, s, 0.03, 0);
  u.position.set(x, y, z); u.rotation.y = rotY; g.add(u);
}

// ---- 現場事務所（2階建てのプレハブ）----
function addOffice(g) {
  const { x0, x1, z0, z1, floors, floorH } = OFFICE;
  const W = x1 - x0; const D = z1 - z0; const H = floors * floorH;
  const cx = (x0 + x1) / 2; const cz = (z0 + z1) / 2;
  const t = new THREE.Group(); g.add(t);       // 絵を貼る壁・ガラス・室外機（日かげの明るさを、あとでまとめて付ける）
  const wm = paint('prefab', prefabWall);
  wall(t, wm, W, H, 1.8, floorH, 0xf4f1e6, cx, H / 2, z0, Math.PI); wall(t, wm, W, H, 1.8, floorH, 0xf4f1e6, cx, H / 2, z1, 0);
  wall(t, wm, D, H, 1.8, floorH, 0xf4f1e6, x0, H / 2, cz, -Math.PI / 2); wall(t, wm, D, H, 1.8, floorH, 0xf4f1e6, x1, H / 2, cz, Math.PI / 2);
  // 柱（1.8mごと）と、床・軒の帯
  for (let x = x0; x <= x1 + 0.01; x += 1.8) g.add(box(0.09, H, 0.09, C.frame, x, H / 2, z0 - 0.02), box(0.09, H, 0.09, C.frame, x, H / 2, z1 + 0.02));
  for (let z = z0 + 1.8; z < z1 - 0.1; z += 1.8) g.add(box(0.09, H, 0.09, C.frame, x0 - 0.02, H / 2, z), box(0.09, H, 0.09, C.frame, x1 + 0.02, H / 2, z));
  for (const [y, h] of [[0.1, 0.2], [floorH, 0.16], [H - 0.1, 0.22]]) g.add(box(W + 0.12, h, D + 0.12, C.frame, cx, y, cz));
  g.add(box(W + 0.36, 0.08, D + 0.36, C.roof, cx, H + 0.04, cz));
  // 屋根の折板（波形の鼻先）と、雨どい・たてどい
  for (let x = x0 - 0.1; x < x1 + 0.1; x += 0.3) cbox(t, 0.16, 0.09, D + 0.5, 0xb9bec2, x, H + 0.12, cz);
  cbox(t, W + 0.4, 0.1, 0.12, 0xe9e8e2, cx, H - 0.02, z0 - 0.24);
  for (const x of [x0 + 0.02, x1 - 0.02]) { cbox(t, 0.07, H - 0.1, 0.07, 0xe9e8e2, x, H / 2, z0 - 0.12); for (const y of [0.7, 2.2, 3.9, 5.1]) cbox(t, 0.1, 0.03, 0.12, 0x8f969c, x, y, z0 - 0.1); }

  // 窓：枠・ガラス・中の桟。face：付ける面の z、out：外向き（−1 か +1）
  // 引き違い：片方のガラス戸が、もう片方の手前に重なる。下に水切り、上に小さなひさし
  let nth = 0;
  const windowAt = (x, y, zFace, out, rot = null) => {
    const w = new THREE.Group(); nth += 1;
    for (const [bw, bh, bx, by] of [[1.56, 0.06, 0, 0.5], [1.56, 0.06, 0, -0.5], [0.06, 1.0, -0.75, 0], [0.06, 1.0, 0.75, 0]]) cbox(w, bw, bh, 0.1, 0xdfe3e6, bx, by, 0.04);
    for (const [s, dz] of [[-1, 0.02], [1, 0.05]]) {
      glassPane(w, 0.7, 0.88, s * 0.36, 0, dz, 0, nth * 2 + (s > 0 ? 1 : 0));
      cbox(w, 0.045, 0.94, 0.03, 0xc4c9cd, s * 0.02, 0, dz + 0.012); cbox(w, 0.04, 0.94, 0.03, 0xc4c9cd, s * 0.71, 0, dz + 0.012);
      for (const yy of [-0.45, 0.45]) cbox(w, 0.72, 0.035, 0.03, 0xc4c9cd, s * 0.36, yy, dz + 0.012);
    }
    cbox(w, 1.66, 0.03, 0.16, 0xaeb4b9, 0, -0.55, 0.07, 0.25); cbox(w, 1.7, 0.03, 0.2, 0xaeb4b9, 0, 0.58, 0.09, 0.2);
    w.position.set(x, y, zFace); w.rotation.y = rot === null ? (out < 0 ? Math.PI : 0) : rot; t.add(w);
  };
  const bays = Math.round(W / 1.8);
  const doorBay = Math.floor(bays / 2);
  for (let k = 0; k < bays; k++) {
    const x = x0 + 0.9 + k * 1.8;
    for (let f = 0; f < floors; f++) {
      const y = f * floorH + 1.6;
      if (f === 0 && k === doorBay) continue;
      windowAt(x, y, z0, -1);
      if (k % 2 === 0) windowAt(x, y, z1, 1);
    }
  }
  // 出入口（引き戸）と、ひさし、名前の札
  const dx = x0 + 0.9 + doorBay * 1.8;
  for (const s of [-1, 1]) {
    const dz = z0 - 0.045 - (s > 0 ? 0.035 : 0); cbox(t, 0.82, 2.03, 0.03, 0xcdd2d5, dx + s * 0.39, 1.03, dz + 0.012);
    glassPane(t, 0.64, 1.05, dx + s * 0.39, 1.35, dz - 0.006, Math.PI, s > 0 ? 1 : 2); cbox(t, 0.64, 0.6, 0.01, 0xb4babe, dx + s * 0.39, 0.42, dz - 0.006); cbox(t, 0.03, 0.2, 0.03, 0x4a4e52, dx + s * 0.08, 1.02, dz - 0.02);
  }
  for (const [bw, bh, bx, by] of [[1.72, 0.08, 0, 2.08], [0.07, 2.08, -0.83, 1.04], [0.07, 2.08, 0.83, 1.04]]) cbox(t, bw, bh, 0.12, 0x9aa1a6, dx + bx, by, z0 - 0.05);
  cbox(t, 0.34, 0.12, 0.12, 0xf6f4ea, dx - 1.25, 2.45, z0 - 0.08);                                           // 入口の明かり
  cbox(t, 0.36, 0.5, 0.2, 0xd9dcdb, dx + 1.9, 0.62, z0 - 0.12); cbox(t, 0.04, 2.2, 0.04, 0xc9ccca, dx + 1.9, 1.9, z0 - 0.06);      // 電気の箱と、線の管
  for (const s of [0, 1]) { const f = new THREE.Mesh(tint(new THREE.CylinderGeometry(0.075, 0.075, 0.42, 12), 0xc5241c), paint('flat')); f.position.set(dx - 1.3 - s * 0.2, 0.3, z0 - 0.25); t.add(f); cbox(t, 0.05, 0.08, 0.05, 0x26272a, dx - 1.3 - s * 0.2, 0.55, z0 - 0.25); }   // 消火器
  for (const k of [0, 3]) outdoorUnit(t, x0 + 0.9 + k * 1.8 + (k ? 0.9 : 0), 0, z0 - 0.45, Math.PI);
  g.add(box(1.9, 0.05, 0.7, C.roof, dx, 2.2, z0 - 0.35), box(1.7, 0.08, 0.5, C.toe, dx, 0.04, z0 - 0.3));
  const name = labelPlane('現場事務所', { width: 1.5, height: 0.32 });
  name.position.set(dx, 2.46, z0 - 0.07); name.rotation.y = Math.PI;
  g.add(name);
  // 妻側（洗浄場の入口のほう）の窓
  for (let f = 0; f < floors; f++) {
    windowAt(x0, f * floorH + 1.6, cz, -1, -Math.PI / 2);
  }
  // 室外機
  for (const z of [cz - 1.9, cz + 1.9]) outdoorUnit(t, x0 - 0.3, 0, z, -Math.PI / 2);

  // 外階段（道路側の妻面）：2階の踊り場から、奥（+z）へ下りる
  const sx = x1 + 0.56; const landZ = z0 + 1.0; const rise = 0.2; const run = 0.24; const steps = Math.round(floorH / rise);
  g.add(box(0.05, 2.0, 0.85, C.sash, x1 + 0.03, floorH + 1.0, landZ));                      // 2階の戸
  g.add(box(1.04, 0.05, 1.2, C.steel, sx, floorH, landZ));                                    // 踊り場
  for (const [px, pz] of [[sx + 0.48, landZ - 0.56], [sx + 0.48, landZ + 0.56], [sx - 0.48, landZ - 0.56]]) g.add(box(0.06, floorH, 0.06, C.steel, px, floorH / 2, pz));
  for (let i = 0; i < steps; i++) g.add(box(0.96, 0.04, run, C.steel, sx, floorH - (i + 1) * rise + 0.02, landZ + 0.6 + (i + 0.5) * run));
  const runLen = steps * run; const slope = Math.atan2(floorH, runLen); const diag = Math.hypot(floorH, runLen);
  for (const s of [-0.5, 0.5]) {                                                              // ささら桁
    const m = box(0.05, 0.2, diag, C.steel, sx + s, floorH / 2 - 0.08, landZ + 0.6 + runLen / 2);
    m.rotation.x = slope; g.add(m);
  }
  for (const h of [0.95, 0.5]) {                                                              // 手すり（階段と踊り場）
    const m = box(0.04, 0.04, diag, C.rail, sx + 0.5, floorH / 2 + h, landZ + 0.6 + runLen / 2);
    m.rotation.x = slope; g.add(m);
    g.add(box(0.04, 0.04, 1.2, C.rail, sx + 0.5, floorH + h, landZ), box(1.04, 0.04, 0.04, C.rail, sx, floorH + h, landZ - 0.58));
  }
  for (let i = 0; i <= steps; i += 4) {
    const y = floorH - i * rise;
    g.add(box(0.04, 0.95, 0.04, C.rail, sx + 0.5, y + 0.47, landZ + 0.6 + i * run));
  }

  // 安全掲示板（事務所の横。洗浄場のほうを向く）
  const bx = -7.8; const bz = 10.7;
  g.add(box(3.4, 1.5, 0.06, C.white, bx, 1.55, bz), box(3.4, 0.34, 0.07, C.green, bx, 2.47, bz));
  for (const s of [-1.55, 1.55]) g.add(box(0.08, 2.7, 0.08, C.galv, bx + s, 1.35, bz + 0.06));
  const safety = labelPlane('安全第一', { width: 1.5, height: 0.26, bg: '#1e8e4e', fg: '#ffffff' });
  safety.position.set(bx, 2.47, bz - 0.04); safety.rotation.y = Math.PI;
  g.add(safety);
  for (let k = 0; k < 4; k++) wall(t, paint('papers', boardPapers), 0.68, 0.95, 2.72, 0.95, 0xffffff, bx + 1.2 - k * 0.8, 1.6, bz - 0.036, Math.PI, k * 0.25);
  cbox(t, 3.5, 0.06, 0.3, 0x8f969c, bx, 2.68, bz - 0.06, -0.15);                                             // 掲示板の小さな屋根

  // 仮設トイレ（2基。波形の壁・戸の取っ手・空き札・換気の筒）
  for (const tx of [-5.1, -4.1]) {
    const cm = paint('corr', corrugated);
    for (const [w, rot, ox, oz] of [[0.9, Math.PI, 0, -0.55], [0.9, 0, 0, 0.55], [1.1, -Math.PI / 2, -0.45, 0], [1.1, Math.PI / 2, 0.45, 0]]) wall(t, cm, w, 2.1, 1.6, 6, 0xbfd6dc, tx + ox, 1.15, 14.2 + oz, rot);
    cbox(t, 0.96, 0.12, 1.16, 0x6f8a94, tx, 0.06, 14.2); cbox(t, 1.0, 0.1, 1.22, 0xf1f3f1, tx, 2.24, 14.2); cbox(t, 0.8, 0.1, 0.9, 0xf1f3f1, tx, 2.33, 14.2);
    cbox(t, 0.64, 1.86, 0.03, 0xdfeaec, tx, 1.08, 13.63); cbox(t, 0.05, 0.14, 0.05, 0x4a4e52, tx - 0.25, 1.05, 13.6); cbox(t, 0.1, 0.04, 0.02, 0x2a8f57, tx - 0.25, 1.2, 13.61); cbox(t, 0.4, 0.12, 0.02, 0x7d979f, tx, 1.85, 13.61);
    cbox(t, 0.09, 0.5, 0.09, 0xe7e9e7, tx + 0.32, 2.5, 14.6);
  }
  bounce(t, 1.75);
}

// ---- バックホウ。前は +x。boom／arm／bucket は、水平から上向きの角度（度）----
function excavator({ x, y = 0, z, yaw = 0, boom = 30, arm = -60, bucket = -120 }) {
  const e = new THREE.Group();
  for (const s of [-0.95, 0.95]) {                                             // クローラ
    e.add(box(3.5, 0.55, 0.5, C.dark, 0, 0.3, s));
    e.add(cyl(0.28, 0.5, C.dark, 1.75, 0.3, s, 'z', 12), cyl(0.28, 0.5, C.dark, -1.75, 0.3, s, 'z', 12));
  }
  e.add(box(1.7, 0.34, 1.5, C.weight, 0, 0.45, 0), cyl(0.55, 0.2, C.weight, 0, 0.72, 0, 'y', 14));
  e.add(box(2.5, 0.9, 2.3, C.yellow, -0.55, 1.28, 0));                          // 旋回体
  e.add(box(0.55, 1.0, 2.3, C.weight, -2.07, 1.33, 0));                         // カウンターウエイト
  e.add(box(1.3, 0.34, 1.15, C.yellow, -1.05, 1.9, 0.52));                      // エンジンの覆い
  // 運転席（進む向きの左）
  const cz = -0.67;
  e.add(box(1.3, 1.6, 0.95, C.yellow, 0.15, 1.65, cz));
  e.add(box(0.04, 1.0, 0.8, C.glass, 0.82, 1.9, cz), box(1.0, 0.72, 0.04, C.glass, 0.2, 2.02, cz - 0.49), box(1.0, 0.72, 0.04, C.glass, 0.2, 2.02, cz + 0.49));
  e.add(box(1.36, 0.06, 1.0, C.weight, 0.15, 2.47, cz));
  // ブーム（くの字）→ アーム → バケット。シリンダーは細い棒で
  const pivot = { x: 0.75, y: 1.55 }; const bz = 0.25;
  const elbow = beam(e, pivot, boom + 14, 2.6, 0.42, 0.34, C.yellow, bz);
  const tip = beam(e, elbow, boom - 16, 2.5, 0.36, 0.32, C.yellow, bz);
  const hand = beam(e, tip, arm, 2.6, 0.3, 0.28, C.yellow, bz);
  const b = (bucket * Math.PI) / 180;
  const bk = box(0.9, 0.62, 0.95, C.weight, hand.x + Math.cos(b) * 0.4, hand.y + Math.sin(b) * 0.4, bz);
  bk.rotation.z = b; e.add(bk);
  const on = (p, q, t) => ({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t });
  for (const s of [-0.24, 0.24]) link(e, { x: 1.25, y: 1.15 }, on(pivot, elbow, 0.75), 0.11, C.galv, bz + s);
  link(e, { x: elbow.x, y: elbow.y + 0.34 }, { x: tip.x + 0.1, y: tip.y + 0.42 }, 0.11, C.galv, bz);
  link(e, on(tip, hand, 0.1), on(tip, hand, 0.8), 0.09, C.galv, bz + 0.2);
  e.position.set(x, y, z);
  e.rotation.y = yaw;
  return e;
}

// 横矢板の絵（横に張った板）
function laggingTexture(repeatX, repeatY) {
  const canvas = document.createElement('canvas');
  canvas.width = 128; canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const tones = ['#a98a5c', '#9c7f54', '#b09264', '#a1855a', '#94784e', '#ab8d60', '#9f8257', '#a68859'];
  for (let i = 0; i < 8; i++) {
    ctx.fillStyle = tones[i]; ctx.fillRect(0, i * 16, 128, 16);
    ctx.fillStyle = 'rgba(50,36,22,0.55)'; ctx.fillRect(0, i * 16, 128, 1.5);
  }
  ctx.fillStyle = 'rgba(70,52,34,0.18)';
  for (let k = 0; k < 40; k++) ctx.fillRect((k * 37) % 128, (k * 53) % 128, 18 + (k % 5) * 6, 1);
  const t = new THREE.CanvasTexture(canvas);
  t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeatX, repeatY);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// ---- 掘削（親杭横矢板の山留め・腹起し・手すり・昇降階段）と、重機 ----
function addPit(g, site, place) {
  const { x0, x1, z0, z1, depth } = PIT;
  const W = x1 - x0; const D = z1 - z0; const cx = (x0 + x1) / 2; const cz = (z0 + z1) / 2;
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D), mat(C.pitSoil));
  floor.rotation.x = -Math.PI / 2; floor.position.set(cx, -depth, cz);
  g.add(floor);
  // 壁（横矢板）。穴の内側を向く
  const wall = (len, x, z, rotY) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(len, depth), new THREE.MeshLambertMaterial({ map: laggingTexture(len / 2, depth / 1.6) }));
    m.position.set(x, -depth / 2, z); m.rotation.y = rotY;
    g.add(m);
  };
  wall(W, cx, z0, 0); wall(W, cx, z1, Math.PI); wall(D, x0, cz, Math.PI / 2); wall(D, x1, cz, -Math.PI / 2);
  // 親杭（H形鋼。1.5mごと。頭は地面より少し上）と、腹起し
  const pileH = depth + 0.25;
  for (let x = x0; x <= x1 + 0.01; x += 1.5) g.add(box(0.2, pileH, 0.2, C.rust, x, -depth / 2 + 0.12, z0 + 0.08), box(0.2, pileH, 0.2, C.rust, x, -depth / 2 + 0.12, z1 - 0.08));
  for (let z = z0 + 1.5; z < z1 - 0.1; z += 1.5) g.add(box(0.2, pileH, 0.2, C.rust, x0 + 0.08, -depth / 2 + 0.12, z), box(0.2, pileH, 0.2, C.rust, x1 - 0.08, -depth / 2 + 0.12, z));
  const wy = -1.1;
  g.add(box(W - 0.4, 0.25, 0.25, C.rust, cx, wy, z0 + 0.31), box(W - 0.4, 0.25, 0.25, C.rust, cx, wy, z1 - 0.31));
  g.add(box(0.25, 0.25, D - 0.9, C.rust, x0 + 0.31, wy, cz), box(0.25, 0.25, D - 0.9, C.rust, x1 - 0.31, wy, cz));
  for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {               // 火打ち（すみの斜め材）
    const m = box(3.4, 0.22, 0.22, C.rust, (sx > 0 ? x0 : x1) + sx * 1.6, wy, (sz > 0 ? z0 : z1) + sz * 1.6);
    m.rotation.y = (sx * sz > 0 ? 1 : -1) * Math.PI / 4;
    g.add(m);
  }
  // 手すり（穴のふちから0.6m外。上さん・中さん・幅木）。バックホウが腕を入れる所だけ開ける
  const off = 0.6; const gap = { x0: -51.2, x1: -46.8 };
  const railX = (xa, xb, z) => {
    const len = xb - xa; if (len <= 0) return;
    for (const h of [0.95, 0.5]) g.add(box(len, 0.045, 0.045, C.rail, (xa + xb) / 2, h, z));
    g.add(box(len, 0.12, 0.025, C.toe, (xa + xb) / 2, 0.06, z));
    for (let x = xa; x <= xb + 0.01; x += len / Math.max(1, Math.round(len / 1.8))) g.add(box(0.05, 1.0, 0.05, C.rail, x, 0.5, z));
  };
  const railZ = (za, zb, x) => {
    const len = zb - za;
    for (const h of [0.95, 0.5]) g.add(box(0.045, 0.045, len, C.rail, x, h, (za + zb) / 2));
    g.add(box(0.025, 0.12, len, C.toe, x, 0.06, (za + zb) / 2));
    for (let z = za; z <= zb + 0.01; z += len / Math.round(len / 1.8)) g.add(box(0.05, 1.0, 0.05, C.rail, x, 0.5, z));
  };
  railX(x0 - off, gap.x0, z0 - off); railX(gap.x1, x1 - 3.2, z0 - off);          // 手前（道の側）。右すみは昇降階段の降り口
  railX(x0 - off, x1 + off, z1 + off);
  railZ(z0 - off, z1 + off, x0 - off); railZ(z0 + 1.6, z1 + off, x1 + off);
  // 昇降階段（道の側の右すみから、壁に沿って下りる）
  const run = 5.2; const slope = Math.atan2(depth, run); const diag = Math.hypot(depth, run);
  const stairX = x1 - 0.85; const top = z0 + 0.5;
  const tread = box(0.8, 0.06, diag, C.steel, stairX, -depth / 2, top + run / 2);
  tread.rotation.x = slope; g.add(tread);
  for (const h of [0.95, 0.5]) {
    const m = box(0.04, 0.04, diag, C.rail, stairX - 0.4, -depth / 2 + h, top + run / 2);
    m.rotation.x = slope; g.add(m);
  }
  for (let i = 0; i <= 4; i++) g.add(box(0.04, 0.95, 0.04, C.rail, stairX - 0.4, -(depth * i) / 4 + 0.47, top + (run * i) / 4));
  g.add(box(1.7, 0.05, 1.1, C.steel, x1 - 1.3, 0.03, z0 - 0.05));                // 降り口の踏み板

  // 重機：ふちから腕を入れて掘るバックホウと、掘った中で土を寄せるバックホウ
  g.add(excavator({ x: -49, z: 5.25, yaw: -Math.PI / 2, boom: -5, arm: -95, bucket: -150 }));
  g.add(excavator({ x: -53, y: -depth, z: 16, yaw: 0.5, boom: 32, arm: -58, bucket: -115 }));
  // 掘った土（中に小さな山、地上に仮置き）
  g.add(place(site, 'SoilMound', -47.5, -depth, 14.2, 0.9, 0.32), place(site, 'SoilMound', -30, 0, 16, 0, 0.6));
  g.add(place(site, 'Cone', gap.x0 - 0.4, 0, z0 - off - 0.3), place(site, 'Cone', gap.x1 + 0.4, 0, z0 - off - 0.3));
}

// ---- 資材置き場 ----
function addYard(g) {
  // H形鋼（まくら木の上に、2段）
  const hx = -27.8;
  for (const x of [hx - 2.2, hx + 2.2]) g.add(box(0.12, 0.1, 2.0, C.wood, x, 0.05, 22.5), box(0.12, 0.1, 1.3, C.wood, x, 0.45, 22.5));
  const hBeam = (z, y) => {
    g.add(box(6, 0.025, 0.3, C.rust, hx, y + 0.0125, z), box(6, 0.025, 0.3, C.rust, hx, y + 0.2875, z), box(6, 0.25, 0.022, C.rust, hx, y + 0.15, z));
  };
  for (const z of [21.7, 22.1, 22.5, 22.9, 23.3]) hBeam(z, 0.1);
  for (const z of [22.1, 22.5, 22.9]) hBeam(z, 0.5);
  // 単管（まくら木の上に束ねて）
  const px = -17.8;
  for (const x of [px - 1.4, px + 1.4]) g.add(box(0.1, 0.1, 1.5, C.wood, x, 0.05, 25.4));
  for (let row = 0; row < 3; row++) for (let k = 0; k < 8 - row; k++) g.add(cyl(0.0243, 4, C.galv, px, 0.125 + row * 0.045, 25.05 + row * 0.025 + k * 0.05, 'x', 6));
}

export function addWideSite(g, site, place, skin = null) {
  const add = { add(...items) { for (const it of items) if (it) g.add(it); } };
  addFence(add, site, place);
  addHaulRoad(add, site, place, skin);
  addOffice(add);
  addPit(add, site, place);
  addYard(add);
  addTown(add);
}
