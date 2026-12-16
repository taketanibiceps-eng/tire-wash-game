// 現場まわり（地面・敷鉄板・排水溝・洗浄機・仮囲い・門・道路・遠景）を並べる。
// site：Blender で作った部品（models/site）。無ければ null で、箱の仮の形を並べる。

import * as THREE from '../vendor/three.module.min.js';
import { mergeGeometries } from '../vendor/BufferGeometryUtils.js';
import { soilTexture, asphaltTexture, concreteTexture, labelPlane } from './textures.js';
import { MOUND, PIT, WASHER, TANK } from './sitelayout.js';
import { addWideSite } from './sitewide.js';
import { soilSet, asphaltSet, concreteSet, plateSet, cleanPlateSet } from './realtex.js';

const DRAIN_Z = 2.3;             // 排水溝のふたの中心
const BAY_X0 = -8.9;             // 敷鉄板の左端
const PLATE_LONG = 3.048;        // 敷鉄板の長いほう（5×10フィート）
const PLATE_SHORT = 1.524;
const PLATE_TOP = 0.082;         // 敷鉄板の上面の高さ（泥の層・停止線はこのすぐ上）

const lambert = (color, extra = {}) => new THREE.MeshLambertMaterial({ color, ...extra });

function box(w, h, d, material, x, y, z) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  m.position.set(x, y, z);
  return m;
}

function flat(w, d, material, x, y, z) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), material);
  m.rotation.x = -Math.PI / 2;
  m.position.set(x, y, z);
  return m;
}

// 部品を1つ取り出して置く（同じ部品を何度も置けるよう、複製する）
function place(site, name, x, y, z, rotY = 0, scale = 1) {
  const src = site.getObjectByName(name);
  if (!src) return null;
  const o = src.clone(true);
  o.position.set(x, y, z);
  o.rotation.set(0, rotY, 0);
  o.scale.setScalar(scale);
  return o;
}

// ダンプの近くにあって影を落とす部品。まとめずに、そのまま残す
function near(object) {
  if (object) object.userData.keep = true;
  return object;
}

// 動かない部品を、同じ材質どうしで1つにまとめる。
// 何百個もの部品を1個ずつ描くと携帯では重いので、描く回数を材質の数まで減らす
function mergeStatic(group) {
  group.updateMatrixWorld(true);
  const out = new THREE.Group();
  const buckets = new Map();
  for (const child of [...group.children]) {
    if (child.userData.keep) {
      child.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
      out.add(child);
      continue;
    }
    child.traverse((o) => {
      if (!o.isMesh) return;
      const geo = o.geometry.clone().applyMatrix4(o.matrixWorld);
      const shape = Object.keys(geo.attributes).sort()
        .map((k) => k + geo.attributes[k].itemSize + geo.attributes[k].array.constructor.name + (geo.attributes[k].normalized ? 'n' : ''))
        .join(',') + (geo.index ? '|i' : '|n');
      const key = o.material.uuid + '|' + shape;
      if (!buckets.has(key)) buckets.set(key, { material: o.material, list: [] });
      buckets.get(key).list.push(geo);
    });
  }
  for (const { material, list } of buckets.values()) {
    const geo = list.length === 1 ? list[0] : mergeGeometries(list, false);
    if (!geo) continue;
    const mesh = new THREE.Mesh(geo, material);
    mesh.receiveShadow = true;
    out.add(mesh);
  }
  return out;
}

function addAll(group, items) {
  for (const item of items) if (item) group.add(item);
}

// 質感の絵を、repeat 回くり返して貼る材質。都合のよい大きさの絵を、材質ごとに写しを取って使う
function realMat(setOf, rx, ry, { standard = false, bump = 1, ...extra } = {}) {
  const src = setOf(); const maps = {};
  for (const [k, t] of Object.entries(src)) { const c = t.clone(); c.repeat.set(rx, ry); c.needsUpdate = true; maps[k] = c; }
  if (!standard) delete maps.roughnessMap;
  const m = standard ? new THREE.MeshStandardMaterial({ ...maps, ...extra }) : new THREE.MeshLambertMaterial({ ...maps, ...extra });
  m.normalScale.set(bump, bump);
  return m;
}

// 敷鉄板の上に重ねる、質感つきの面。1枚ごとに模様をずらす（同じ絵が並んで見えないように）
function plateSkin(material) {
  let n = 0;
  return (x, z, w, d) => {
    const m = flat(w - 0.016, d - 0.016, material, x, PLATE_TOP + 0.0015, z);
    const uv = m.geometry.attributes.uv; n += 1;
    const ox = (n * 0.37) % 1; const oy = (n * 0.61) % 1; const turn = n % 2;
    for (let i = 0; i < uv.count; i++) {
      const u = (uv.getX(i) * w) / 2.2; const v = (uv.getY(i) * d) / 2.2;
      uv.setXY(i, ox + (turn ? v : u), oy + (turn ? u : v));
    }
    return m;
  };
}

// 地面・道路（部品の有無によらず共通）。hole：地面をあけておく四角（掘削の穴）。real：写真に近い質感（VR版）
function buildTerrain(g, hole = null, real = false) {
  const soil = real ? realMat(soilSet, 150, 150, { bump: 1.1 }) : lambert(0xffffff, { map: soilTexture(110) });
  if (!hole) {
    g.add(flat(460, 460, soil, 0, 0, -70)); // 遠くの建物の足もとまで地面を広げる
  } else {
    // 穴のまわりを4枚で囲む。土の模様は、1枚のときと同じ並びにする
    const piece = (x0, x1, z0, z1) => {
      const cx = (x0 + x1) / 2; const cz = (z0 + z1) / 2;
      const m = flat(x1 - x0, z1 - z0, soil, cx, 0, cz);
      const pos = m.geometry.attributes.position; const uv = m.geometry.attributes.uv;
      for (let i = 0; i < pos.count; i++) uv.setXY(i, (pos.getX(i) + cx + 230) / 460, (160 - (cz - pos.getY(i))) / 460);
      return m;
    };
    g.add(piece(-230, hole.x0, -300, 160), piece(hole.x1, 230, -300, 160), piece(hole.x0, hole.x1, hole.z1, 160), piece(hole.x0, hole.x1, -300, hole.z0));
  }
  // 道路：出入口の先。両わきに歩道
  g.add(flat(60, 14, real ? realMat(asphaltSet, 30, 7, { bump: 0.7 }) : lambert(0xffffff, { map: asphaltTexture(20, 5) }), 39.6, 0.012, 0));
  const sidewalk = real ? realMat(concreteSet, 40, 2) : lambert(0xffffff, { map: concreteTexture(24, 1) });
  g.add(flat(60, 3, sidewalk, 39.6, 0.014, 8.5), flat(60, 3, sidewalk, 39.6, 0.014, -8.5));
  const white = new THREE.MeshBasicMaterial({ color: 0xe9e9e4 });
  for (let x = 11.5; x < 68; x += 5) g.add(flat(2.6, 0.15, white, x, 0.016, -3.4));
  g.add(flat(60, 0.14, white, 39.6, 0.016, 6.6), flat(60, 0.14, white, 39.6, 0.016, -6.6));
}

// VR版の洗浄機：ホースリールの無い形（ホースは地面に丸めて置く。vr/rope.js）。タンクの蛇口から、水を吸う管をつなぐ
function addWasher(g, washer, tank) {
  const m = washer.clone(true);
  m.position.set(WASHER.x, 0, WASHER.z); m.rotation.y = WASHER.rotY;
  const c = Math.cos(WASHER.rotY); const s = Math.sin(WASHER.rotY);
  const at = (x, y, z) => new THREE.Vector3(WASHER.x + x * c + z * s, y, WASHER.z - x * s + z * c);   // 機械の中の位置 → 現場の位置
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(TANK.x, 0.15, TANK.z - 0.352), new THREE.Vector3(TANK.x, 0.07, TANK.z - 0.37), new THREE.Vector3(TANK.x + 0.1, 0.022, TANK.z - 0.5),
    new THREE.Vector3(TANK.x + 0.55, 0.02, TANK.z - 0.62), new THREE.Vector3(TANK.x + 1.0, 0.02, TANK.z - 0.55), at(0.05, 0.05, -0.52), at(0.2, 0.2, -0.42), at(0.22, 0.27, -0.3), at(0.22, 0.27, -0.18)]);
  const pipe = new THREE.Mesh(new THREE.TubeGeometry(curve, 48, 0.017, 8), new THREE.MeshPhongMaterial({ color: 0x3f8f5a, specular: 0x2a2f2c, shininess: 20 }));
  if (tank) tank.rotation.y = Math.PI;
  addAll(g, [near(m), near(tank), near(pipe)]);
}

function buildFromModels(g, site, wide, real, washer) {
  buildTerrain(g, wide ? PIT : null, real);
  const plates = (set) => (real ? plateSkin(realMat(set, 1, 1, { standard: true, bump: 0.8, metalness: 1, roughness: 1 })) : null);
  const skin = plates(plateSet); const baySkin = plates(cleanPlateSet);   // 通路の鉄板／洗浄場の鉄板（はじめは汚れていない）

  // 敷鉄板：長いほうを横にして、横6枚×奥行き3枚
  g.add(box(18.6, 0.06, 4.7, lambert(0x4a4640), BAY_X0 + 9.15, 0.03, -0.23)); // 下の砕石
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 6; col++) {
      const x = BAY_X0 + PLATE_LONG / 2 + col * PLATE_LONG;
      const z = -2.52 + PLATE_SHORT / 2 + row * PLATE_SHORT;
      // 1枚ごとに向きを変えて、同じ模様が並んで見えないようにする
      g.add(place(site, 'SteelPlate', x, PLATE_TOP - 0.022, z, (row + col) % 2 ? Math.PI / 2 : -Math.PI / 2));
      if (baySkin) g.add(baySkin(x, z, PLATE_LONG, PLATE_SHORT));
    }
  }
  // 排水溝：ふたを並べ、その下は暗く。手前にコンクリートのふち
  g.add(flat(18.6, 0.56, new THREE.MeshBasicMaterial({ color: 0x15181b }), BAY_X0 + 9.15, 0.02, DRAIN_Z));
  for (let i = 0; i < 18; i++) g.add(place(site, 'Grate', BAY_X0 + 0.5 + i * 1.0 + 0.15, PLATE_TOP - 0.03, DRAIN_Z));
  g.add(box(18.6, 0.09, 0.7, real ? realMat(concreteSet, 18.6, 0.7) : lambert(0xffffff, { map: concreteTexture(10, 1) }), BAY_X0 + 9.15, 0.045, DRAIN_Z + 0.63));

  // 高圧洗浄機と水タンク
  if (washer) addWasher(g, washer, place(site, 'WaterTank', TANK.x, 0, TANK.z));
  else addAll(g, [near(place(site, 'Washer', WASHER.x, 0, WASHER.z, WASHER.rotY)), near(place(site, 'WaterTank', TANK.x, 0, TANK.z))]);

  // 仮囲い：奥と、道路との境（wide では、四方を囲む。sitewide.js）
  if (!wide) for (let x = -27; x <= 7; x += 2) g.add(place(site, 'FencePanel', x, 0, -6.6));
  for (let z = -7.6; z >= -25.6; z -= 2) g.add(place(site, 'FencePanel', 9.7, 0, z, -Math.PI / 2));

  // 車両出入口：門柱2本と看板
  // 門柱：手前の柱は誘導員を隠さない位置に。蝶番が向かい合うよう、手前は180度回す
  addAll(g, [near(place(site, 'GatePost', 9.7, 0, -6.3)), near(place(site, 'GatePost', 9.7, 0, 7.3, Math.PI))]);
  const gateBoard = place(site, 'SignBoard', 7.6, 2.75, -6.48);
  if (gateBoard) {
    g.add(gateBoard);
    const text = labelPlane('車両出入口', { width: 1.3, height: 0.36 });
    text.position.set(7.6, 2.75, -6.45);
    g.add(text);
  }
  // 「タイヤ洗浄場」の看板
  addAll(g, [place(site, 'SignPost', -8.2, 0, -4.4), place(site, 'SignBoard', -8.2, 3.3, -4.32)]);
  const bayText = labelPlane('タイヤ洗浄場', { width: 1.3, height: 0.36, bg: '#14254a', fg: '#ffffff' });
  bayText.position.set(-8.2, 3.3, -4.29);
  g.add(bayText);

  // カラーコーンとバー（道路ぎわ）
  addAll(g, [
    place(site, 'Cone', 11.6, 0, 6.0), place(site, 'Cone', 13.6, 0, 6.0), place(site, 'ConeBar', 12.6, 0, 6.0),
    place(site, 'Cone', 15.6, 0, 6.0), place(site, 'ConeBar', 14.6, 0, 6.0),
    near(place(site, 'Cone', 8.6, 0, 4.6)), near(place(site, 'Cone', -10.4, 0, 3.2)),
  ]);
  // 歩道のふち石
  for (let x = 10.6; x < 68; x += 2) addAll(g, [place(site, 'Curb', x, 0, 7.0), place(site, 'Curb', x, 0, -7.0)]);

  // VR版：現場事務所・掘削・四方の仮囲い・まわりの建物
  if (wide) addWideSite(g, site, place, skin);

  // 盛土と遠景
  addAll(g, [
    place(site, 'SoilMound', MOUND.x, 0, MOUND.z, MOUND.rotY, MOUND.scale),
    place(site, 'TowerCrane', -14, 0, -135, 0.6),
  ]);
  if (!wide) addAll(g, [                // VR版の建物は sitetown.js
    place(site, 'BuildingA', -40, 0, -105, 0.1), place(site, 'BuildingB', 6, 0, -92, -0.06), place(site, 'BuildingC', 46, 0, -70, 0.12),
    place(site, 'BuildingB', -84, 0, -112, 0.25), place(site, 'BuildingA', 80, 0, -125, -0.15),
  ]);
}

// 部品が読めなかったときの、箱だけの仮の形
function buildFallback(g, makeLabel) {
  buildTerrain(g);
  const mound = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), lambert(0x80603a));
  mound.scale.set((MOUND.long / 2) * MOUND.scale, 2.4 * MOUND.scale, (MOUND.short / 2) * MOUND.scale);
  mound.position.set(MOUND.x, 0, MOUND.z); mound.rotation.y = MOUND.rotY; g.add(mound);
  g.add(box(18.5, 0.08, 4.6, lambert(0x8d949c), 0.25, 0.04, -0.23));
  for (let x = -8.6; x <= 9.2; x += 1.52) g.add(box(0.03, 0.085, 4.6, lambert(0x767c84), x, 0.04, -0.23));
  g.add(box(18.5, 0.09, 0.5, lambert(0x3c4046), 0.25, 0.04, DRAIN_Z));
  for (let x = -8.8; x <= 9.3; x += 0.3) g.add(box(0.05, 0.095, 0.5, lambert(0x9aa1a9), x, 0.04, DRAIN_Z));
  const bayLabel = makeLabel('タイヤ洗浄場'); bayLabel.position.set(-3.5, 3.9, -3.4); g.add(bayLabel);
  g.add(box(0.08, 3.6, 0.08, lambert(0x555b63), -3.5, 1.8, -3.4));
  g.add(box(1.0, 0.7, 0.7, lambert(0x1f4f8f), -7.6, 0.55, 3.4), box(0.5, 0.25, 0.5, lambert(0xdfe5ec), -7.6, 1.02, 3.4));
  for (let i = 0; i < 6; i++) g.add(box(0.22, 0.6, 0.22, lambert(i % 2 ? 0x222222 : 0xf6c21c), 9.5, 0.3 + i * 0.6, -3.6));
  const gateLabel = makeLabel('車両出入口', { bg: '#ffffff', fg: '#14254a', height: 0.45 });
  gateLabel.position.set(9.5, 4.1, -3.6); g.add(gateLabel);
  const far = [[-16, 5, 3], [-9, 8, 4], [-2, 4, 5], [6, 7, 3.5], [14, 5, 4], [21, 9, 4], [28, 6, 5]];
  for (const [x, h, w] of far) g.add(box(w, h, 3, lambert(0xb9cbdb), x, h / 2, -26));
}

// wide：VR版の広い現場（現場事務所・掘削・四方の仮囲い）。スマホ版は今までどおり
export function buildGround(site, makeLabel, { wide = false, real = false, washer = null } = {}) {
  const g = new THREE.Group();
  if (!site) { buildFallback(g, makeLabel); return g; }
  buildFromModels(g, site, wide, real, washer);
  return mergeStatic(g);
}
