// VR版：囲いの外の町。戸建て・小さなビル・集合住宅・事務所ビル・倉庫と、電柱・電線。置き場所は sitelayout.js、外壁の絵は facade.js。
// 近くで見ないので、形は箱の組み合わせ。ベランダ・ひさし・屋上の機械・非常階段のように、影の出る所だけ実物どおりに出っ張らせる。
// 材質は種類ごとに1つ。色のちがいは頂点の色で付ける（あとで材質ごとにまとめるので、描く回数が増えない）
import * as THREE from '../vendor/three.module.min.js';
import { TOWN, POLES } from './sitelayout.js';
import { mansionFront, tileWall, officeFront, shopFront, houseWall, roofTile, corrugated } from './facade.js';

const store = new Map();
export function mat(name, map = null) {
  if (!store.has(name)) store.set(name, new THREE.MeshLambertMaterial({ map: map ? map() : null, vertexColors: true }));
  return store.get(name);
}
const M = {
  flat: () => mat('flat'), mansion: () => mat('mansion', mansionFront), tile: () => mat('tile', tileWall), office: () => mat('office', officeFront),
  shop: () => mat('shop', shopFront), house: () => mat('house', houseWall), roof: () => mat('roof', roofTile), corr: () => mat('corr', corrugated),
};
const tmp = new THREE.Color();
export function tint(geo, color) {
  tmp.set(color); const n = geo.attributes.position.count; const c = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { c[i * 3] = tmp.r; c[i * 3 + 1] = tmp.g; c[i * 3 + 2] = tmp.b; }
  geo.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return geo;
}
export function cbox(g, w, h, d, color, x, y, z, rx = 0, ry = 0, rz = 0, m = M.flat()) {
  const o = new THREE.Mesh(tint(new THREE.BoxGeometry(w, h, d), color), m);
  o.position.set(x, y, z); o.rotation.set(rx, ry, rz); g.add(o); return o;
}
// 絵を貼った壁。uw・uh：絵1枚が何mぶんか、ou・ov：絵をずらす量（同じ窓が並んで見えないように）。rotY：0 で +z を向く
export function wall(g, m, w, h, uw, uh, color, x, y, z, rotY = 0, ou = 0, ov = 0) {
  const geo = tint(new THREE.PlaneGeometry(w, h), color); const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * w) / uw + ou, (uv.getY(i) * h) / uh + ov);
  const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.rotation.y = rotY; g.add(o); return o;
}
const H = Math.PI / 2;

// 屋上：立ち上がり・塔屋・水槽・室外機の列
function rooftop(g, w, d, h, color, n, big = true) {
  for (const s of [-1, 1]) { cbox(g, w, 0.9, 0.2, color, 0, h + 0.45, s * (d / 2 - 0.1)); cbox(g, 0.2, 0.9, d - 0.4, color, s * (w / 2 - 0.1), h + 0.45, 0); }
  cbox(g, w - 0.3, 0.06, d - 0.3, 0x8a8c8a, 0, h + 0.03, 0);
  if (!big) { cbox(g, 1.6, 1.5, 1.6, 0xd9dcd8, w * 0.22, h + 1.55, 0); cbox(g, 1.8, 0.8, 1.8, 0x6f7478, w * 0.22, h + 0.4, 0); return; }
  const side = n % 2 ? 1 : -1;
  cbox(g, 4.6, 3.0, d * 0.45, color, side * w * 0.28, h + 1.5, 0); cbox(g, 4.9, 0.18, d * 0.45 + 0.3, 0x9b9c98, side * w * 0.28, h + 3.05, 0);
  cbox(g, 2.4, 2.0, 2.0, 0xdfe2dd, side * w * 0.28, h + 4.5, 0); cbox(g, 2.0, 0.5, 1.6, 0x6f7478, side * w * 0.28, h + 3.3, 0);
  for (let i = 0; i < 4; i++) { cbox(g, 1.3, 1.5, 0.9, 0xcfd2cf, -side * w * (0.08 + i * 0.09), h + 1.1, 0.6); cbox(g, 0.9, 0.08, 0.7, 0x3a3d40, -side * w * (0.08 + i * 0.09), h + 1.88, 0.6); }
  cbox(g, 0.07, 4.2, 0.07, 0xb9bcbe, side * w * 0.4, h + 5, d * 0.18);
}

const TONES = {
  mansion: [[0xd8c8b2, 0xf2eee6], [0xb98f78, 0xefe6da], [0xc3c8c9, 0xf4f4f1]],
  office: [[0xe8e6e0, 0xc9c7c1], [0xc4ccd2, 0xa9b0b5]],
  shop: [[0xe6dccb, 0xcfc4b2], [0xb58d78, 0xa47f6c], [0xd3d6d4, 0xbcbfbd]],
  house: [[0xf0e6d2, 0x55504c], [0xd9dde0, 0x3f4650], [0xe3cfb4, 0x6b4c3c], [0xc9cfc2, 0x4c5257]],
  depot: [[0xb9cbd3, 0x7f9099], [0xdcd8c9, 0x8d8f8a]],
};

function mansion(g, b, n) {
  const [c, white] = TONES.mansion[b.t]; const fh = 3; const h = b.f * fh; const { w, d } = b; const z0 = d / 2 - 1.4;   // z0：ベランダの奥の壁
  const ou = (n * 0.25) % 1; const ov = (n * 0.5) % 1;
  wall(g, M.mansion(), w, h, 12, 12, white, 0, h / 2, z0, 0, ou, ov);
  for (const s of [-1, 1]) wall(g, M.tile(), d, h, 3, 3, c, s * (w / 2), h / 2, 0, s * H);                                // 側面
  wall(g, M.shop(), w, h, 12, 12, c, 0, h / 2, -d / 2, Math.PI, 0, ov);                                                   // 裏
  for (const s of [-1, 1]) cbox(g, 0.5, 1.0, 1.0, 0xd8d6cf, s * (w / 2 + 0.1), h * 0.5, -d * 0.2);
  for (let f = 0; f < b.f; f++) {
    const y = f * fh;
    cbox(g, w, 0.2, 1.5, white, 0, y + fh - 0.1, d / 2 - 0.75);                                                            // 上のベランダの床
    if (f > 0) { wall(g, M.tile(), w, 1.0, 3, 3, c, 0, y + 0.5, d / 2); cbox(g, w, 0.98, 0.1, white, 0, y + 0.49, d / 2 - 0.06); cbox(g, w, 0.05, 0.06, 0x8d9296, 0, y + 1.18, d / 2 - 0.05); }
    for (let k = 0; k <= w / 6; k++) cbox(g, 0.12, fh - 0.2, 1.3, white, -w / 2 + 0.06 + k * ((w - 0.12) / (w / 6)), y + fh / 2 - 0.1, d / 2 - 0.75);   // となりとの仕切り
  }
  for (const x of [-w / 2 + 6.2, w / 2 - 6.2]) cbox(g, 0.1, h, 0.1, 0xc7c5be, x, h / 2, d / 2 + 0.06);                    // たてどい
  rooftop(g, w, d, h, c, n);
}

function office(g, b, n) {
  const [c, band] = TONES.office[b.t]; const fh = 3.6; const h = b.f * fh; const { w, d } = b; const ov = (n * 0.25) % 1;
  wall(g, M.office(), w, h, 14.4, 14.4, c, 0, h / 2, d / 2, 0, (n * 0.25) % 1, ov); wall(g, M.office(), w, h, 14.4, 14.4, c, 0, h / 2, -d / 2, Math.PI, 0.5, ov);
  for (const s of [-1, 1]) wall(g, M.office(), d, h, 14.4, 14.4, c, s * (w / 2), h / 2, 0, s * H, 0.25, ov);
  for (let x = -w / 2; x <= w / 2 + 0.01; x += 3.6) cbox(g, 0.35, h, 0.3, band, x, h / 2, d / 2 + 0.1);                    // 柱の出っ張り
  for (const s of [-1, 1]) for (let z = -d / 2; z <= d / 2 + 0.01; z += 3.6) cbox(g, 0.3, h, 0.35, band, s * (w / 2 + 0.1), h / 2, z);
  cbox(g, w * 0.5, 0.25, 1.6, 0x8d9296, 0, 3.3, d / 2 + 0.8);                                                              // 入口のひさし
  rooftop(g, w, d, h, band, n);
}

function shop(g, b, n) {
  const [c, trim] = TONES.shop[b.t]; const fh = 3; const h = b.f * fh + 0.6; const { w, d } = b; const ou = (n * 0.25) % 1;
  const up = h - 3.6;
  wall(g, M.shop(), w, up, 12, 12, c, 0, 3.6 + up / 2, d / 2, 0, ou); wall(g, M.shop(), w, h, 12, 12, c, 0, h / 2, -d / 2, Math.PI);
  for (const s of [-1, 1]) wall(g, M.tile(), d, h, 3, 3, c, s * (w / 2), h / 2, 0, s * H);
  wall(g, M.tile(), w, 3.6, 3, 3, trim, 0, 1.8, d / 2);
  wall(g, M.corr(), w * 0.52, 2.6, 2.6, 24, 0xc3c8ca, -w * 0.2, 1.3, d / 2 + 0.03); cbox(g, w * 0.56, 0.35, 0.3, 0x80868a, -w * 0.2, 2.78, d / 2 + 0.1);   // シャッター
  cbox(g, 1.0, 2.1, 0.08, 0x5c6468, w * 0.3, 1.05, d / 2 + 0.03); cbox(g, w, 0.12, 1.1, trim, 0, 3.4, d / 2 + 0.5);
  for (let f = 1; f < b.f; f++) cbox(g, w + 0.1, 0.12, 0.16, trim, 0, f * fh + 0.6, d / 2 + 0.04);
  for (let f = 1; f < b.f; f++) cbox(g, 0.75, 0.6, 0.3, 0xe2e0d9, w * 0.42, f * fh + 1.0, d / 2 + 0.2);                    // 室外機
  // 側面の非常階段（鉄骨）
  const sx = w / 2 + 0.75;
  for (let f = 1; f < b.f; f++) {
    const y = f * fh + 0.6; cbox(g, 1.3, 0.08, 1.2, 0x7c8287, sx, y, -d * 0.3); cbox(g, 1.3, 0.08, 1.2, 0x7c8287, sx, y, d * 0.12);
    cbox(g, 1.1, 0.12, Math.hypot(fh, d * 0.42), 0x7c8287, sx, y - fh / 2, -d * 0.09, (f % 2 ? 1 : -1) * Math.atan2(fh, d * 0.42));
    cbox(g, 0.05, 0.05, d * 0.42 + 1.2, 0x9aa0a4, sx + 0.62, y + 1.0, -d * 0.09); cbox(g, 0.05, 0.05, d * 0.42 + 1.2, 0x9aa0a4, sx + 0.62, y + 0.5, -d * 0.09);
  }
  for (const z of [-d * 0.36, d * 0.18]) cbox(g, 0.14, h, 0.14, 0x7c8287, sx + 0.6, h / 2, z);
  rooftop(g, w, d, h, trim, n, false);
}

// 切妻の屋根。棟は x の向き。rise：棟の高さ、over：軒の出
function gable(g, w, d, y, rise, over, color, m, thick = 0.16) {
  const run = d / 2 + over; const slope = Math.atan2(rise, d / 2); const len = run / Math.cos(slope);
  for (const s of [-1, 1]) {
    const geo = tint(new THREE.BoxGeometry(w + over * 2, thick, len), color); const uv = geo.attributes.uv; const p = geo.attributes.position;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i) / 3, p.getZ(i) * s / 3);
    const o = new THREE.Mesh(geo, m); o.position.set(0, y + rise - (Math.sin(slope) * len) / 2 + thick / 2, s * (Math.cos(slope) * len) / 2); o.rotation.x = s * slope; g.add(o);
  }
}
// 妻側の三角の壁
function gableEnd(g, m, d, y, rise, color, x, s, uw, uh) {
  const geo = new THREE.BufferGeometry(); const a = s > 0 ? [d / 2, -d / 2] : [-d / 2, d / 2];
  geo.setAttribute('position', new THREE.Float32BufferAttribute([x, y, a[0], x, y, a[1], x, y + rise, 0], 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute([s, 0, 0, s, 0, 0, s, 0, 0], 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0.03, d / uw, 0.03, d / uw / 2, 0.03 + Math.min(0.14, rise / uh)], 2));
  geo.setIndex([0, 1, 2]); g.add(new THREE.Mesh(tint(geo, color), m));
}

function house(g, b, n) {
  const [c, r] = TONES.house[b.t]; const h = 5.7; const { w, d } = b; const rise = d * 0.27; const ou = (n * 0.25) % 1;
  wall(g, M.house(), w, h, 12, 6, c, 0, h / 2, d / 2, 0, ou, 0.02); wall(g, M.house(), w, h, 12, 6, c, 0, h / 2, -d / 2, Math.PI, ou + 0.5, 0.02);
  for (const s of [-1, 1]) { wall(g, M.house(), d, h, 12, 6, c, s * (w / 2), h / 2, 0, s * H, ou + 0.25, 0.02); gableEnd(g, M.house(), d, h, rise, c, s * (w / 2), s, 12, 6); }
  gable(g, w, d, h, rise, 0.55, r, M.roof());
  cbox(g, w + 1.1, 0.14, 0.12, 0xe3e0d8, 0, h - 0.22, d / 2 + 0.58); cbox(g, 0.08, h, 0.08, 0xe3e0d8, w / 2 - 0.15, h / 2, d / 2 + 0.06);   // とい
  // 2階のベランダ
  const bw = w * 0.5; const bx = (n % 2 ? 1 : -1) * w * 0.2;
  cbox(g, bw, 0.14, 1.0, 0xd9d5ca, bx, 2.9, d / 2 + 0.5); cbox(g, bw, 0.95, 0.07, r, bx, 3.4, d / 2 + 0.98); cbox(g, bw + 0.04, 0.06, 0.1, 0xb9bcbe, bx, 3.92, d / 2 + 0.98);
  for (const s of [-1, 1]) cbox(g, 0.07, 0.95, 1.0, r, bx + (s * bw) / 2, 3.4, d / 2 + 0.5);
  cbox(g, 2.2, 0.1, 1.0, r, -bx, 2.5, d / 2 + 0.5);                                                                           // 玄関のひさし
}

function depot(g, b) {
  const [c, r] = TONES.depot[b.t]; const h = 7; const { w, d } = b; const rise = 1.9;
  for (const s of [-1, 1]) {
    wall(g, M.corr(), w, h, 3, 9, c, 0, h / 2, s * (d / 2), s > 0 ? 0 : Math.PI); wall(g, M.corr(), d, h, 3, 9, c, s * (w / 2), h / 2, 0, s * H);
    gableEnd(g, M.corr(), d, h, rise, c, s * (w / 2), s, 3, 9);
    cbox(g, 0.1, 1.1, 1.5, 0x5c6468, s * (w / 2 + 0.04), h - 0.1, 0);                                                          // 妻側の換気口
  }
  gable(g, w, d, h, rise, 0.4, r, M.corr(), 0.12);
  for (let x = -w / 4; x <= w / 4 + 0.1; x += w / 2) {
    wall(g, M.corr(), 4.4, 4.2, 30, 3.2, 0xd5d8d6, x, 2.1, d / 2 + 0.04); cbox(g, 4.8, 0.4, 0.35, 0x7d868b, x, 4.4, d / 2 + 0.12);       // 大きなシャッター
  }
  for (let x = -w / 2 + 1.5; x < w / 2; x += 3) cbox(g, 1.7, 0.75, 0.06, 0x5f7280, x, h - 1.1, d / 2 + 0.03);                              // 高い所の窓
  for (const s of [-1, 1]) cbox(g, 0.12, h, 0.12, 0xc9ccc9, s * (w / 2 - 0.2), h / 2, d / 2 + 0.08);
  for (let i = -1; i <= 1; i++) { const o = new THREE.Mesh(tint(new THREE.CylinderGeometry(0.42, 0.5, 0.9, 10), 0xb3b8b9), M.flat()); o.position.set((i * w) / 4, h + rise + 0.4, 0); g.add(o); }   // 棟の換気扇
  cbox(g, w + 0.8, 0.16, 0.14, 0xb9bcbe, 0, h + 0.0, d / 2 + 0.42);
}

// 電柱と電線
function poles(g) {
  for (const line of POLES) {
    line.forEach((p, i) => {
      const o = new THREE.Mesh(tint(new THREE.CylinderGeometry(0.1, 0.17, 11, 10), 0xa9a8a2), M.flat()); o.position.set(p.x, 5.5, p.z); g.add(o);
      for (const y of [10.3, 9.3]) cbox(g, 0.1, 0.1, 1.8, 0x8c9092, p.x, y, p.z);
      for (const y of [10.45, 9.45]) for (const z of [-0.75, 0, 0.75]) cbox(g, 0.09, 0.2, 0.09, 0xe7e6e0, p.x, y, p.z + z);
      if (i % 2 === 0) { const t = new THREE.Mesh(tint(new THREE.CylinderGeometry(0.3, 0.3, 0.95, 12), 0x9ba1a3), M.flat()); t.position.set(p.x + 0.45, 8.2, p.z); g.add(t); }
      for (let k = 0; k < 6; k++) cbox(g, 0.03, 0.03, 0.42, 0x6f7478, p.x, 2.4 + k * 0.9, p.z);
    });
    for (let i = 1; i < line.length; i++) {
      const a = line[i - 1]; const b = line[i];
      for (const [y, z, r] of [[10.55, -0.75, 0.018], [10.55, 0.75, 0.018], [9.55, 0, 0.018], [7.2, 0.16, 0.035]]) {
        const pts = []; for (let k = 0; k <= 8; k++) { const t = k / 8; pts.push(new THREE.Vector3(a.x + (b.x - a.x) * t, y - 0.55 * 4 * t * (1 - t), a.z + (b.z - a.z) * t + z)); }
        g.add(new THREE.Mesh(tint(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 14, r, 4), 0x2b2d2f), M.flat()));
      }
    }
  }
}

// 日かげの面を、地面や向かいの壁からの照り返しのぶん明るくする（日は +x・+z の上から当たる）。頂点の色に掛けておく
const nm = new THREE.Matrix3(); const v = new THREE.Vector3();
export function bounce(group, shade = 1.6, lit = 1.12) {
  group.updateMatrixWorld(true);
  group.traverse((o) => {
    if (!o.isMesh || !o.geometry.attributes.color || o.geometry.userData.bounced) return;
    o.geometry.userData.bounced = true; nm.getNormalMatrix(o.matrixWorld);
    const n = o.geometry.attributes.normal; const c = o.geometry.attributes.color;
    for (let i = 0; i < n.count; i++) {
      v.fromBufferAttribute(n, i).applyMatrix3(nm).normalize();
      const k = v.y > 0.5 ? 1 : Math.max(v.x, v.z) > 0.3 ? lit : shade;
      c.setXYZ(i, c.getX(i) * k, c.getY(i) * k, c.getZ(i) * k);
    }
  });
}

const BUILD = { mansion, office, shop, house, depot };
export function addTown(g) {
  TOWN.forEach((b, n) => { const o = new THREE.Group(); BUILD[b.type](o, b, n); o.position.set(b.x, 0, b.z); o.rotation.y = b.rot; bounce(o); g.add(o); });
  const p = new THREE.Group(); poles(p); bounce(p); g.add(p);
}
