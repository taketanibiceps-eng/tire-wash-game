// 3D部品を作る所。今は箱と円柱の仮の形。
// 第2段階で、ここの中身だけを Blender の部品（.glb）に差し替える。戻すものの形は変えない。

import * as THREE from '../vendor/three.module.min.js';
import { GLTFLoader } from '../vendor/GLTFLoader.js';
import { mergeGeometries } from '../vendor/BufferGeometryUtils.js';
import { SECTOR_DEG } from './mud.js';
import { BAY } from './bayfloor.js';
import { mudTexture } from './textures.js';
import { buildGround } from './ground.js';
import { WHEEL_RADIUS, AXLE_X } from './truck.js';
import { dress } from './dress.js';
import { zoneNames } from './mudshape.js';
import { wheelSkin, houseSkin, wheelProbe, houseProbe, floorMudMaterial } from './mudmesh.js';

const DEG = Math.PI / 180;

const COLOR = {
  navy: 0x14254a, green: 0x1e8e4e, yellow: 0xf6c21c, red: 0xc0392b,
  bed: 0xe0a92a, cab: 0xf2f2f2, tire: 0x2a2a2a, hub: 0x9aa3ad, chassis: 0x3a3f47,
  mud: 0x7a5230, mudDark: 0x5e3d22, soil: 0x9a7448, soilDark: 0x80603a,
  plate: 0x8d949c, grate: 0x3c4046, road: 0x4a4e55, white: 0xffffff,
  worker: 0x2f5fa8, skin: 0xe8b98f, vest: 0xd9e021, washer: 0x1f4f8f, glass: 0x27405f,
};

const mat = (color, extra = {}) => new THREE.MeshLambertMaterial({ color, ...extra });

function box(w, h, d, color, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(color));
  m.position.set(x, y, z);
  return m;
}

// 軸が奥行き（z）方向の円柱
function drum(radius, width, color, segments = 24) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, width, segments), mat(color));
  m.rotation.x = Math.PI / 2;
  return m;
}

// 文字の看板（いつもカメラを向く）
export function makeLabel(text, { bg = '#14254a', fg = '#ffffff', height = 0.55 } = {}) {
  const pad = 18; const font = 44;
  const canvas = document.createElement('canvas');
  let ctx = canvas.getContext('2d');
  ctx.font = `bold ${font}px "Yu Gothic UI","Hiragino Sans","Noto Sans JP",sans-serif`;
  const w = Math.ceil(ctx.measureText(text).width) + pad * 2;
  const h = font + pad * 2;
  canvas.width = w; canvas.height = h;
  ctx = canvas.getContext('2d');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
  ctx.font = `bold ${font}px "Yu Gothic UI","Hiragino Sans","Noto Sans JP",sans-serif`;
  ctx.fillStyle = fg; ctx.textBaseline = 'middle'; ctx.textAlign = 'center';
  ctx.fillText(text, w / 2, h / 2 + 2);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex }));
  sprite.scale.set(height * (w / h), height, 1);
  return sprite;
}

function mudMaterial(color = COLOR.mud) {
  return new THREE.MeshLambertMaterial({ color, map: mudTexture(), transparent: true, side: THREE.DoubleSide });
}

// タイヤ1本ぶん。muddy：泥の区画を付ける（true＝手前の面、'far'＝反対の面。VR版だけが使い、名前の頭に far: が付く）
// model：Blender で作ったタイヤがあればそれを使う。無ければ円柱の仮の形
function buildWheel(name, { dual, muddy, model }, mudMeshes) {
  const group = new THREE.Group();
  const R = WHEEL_RADIUS;
  const face = dual ? 0.36 : 0.17; // 手前の側面の位置（タイヤの中心から）

  if (model) {
    model.position.set(0, 0, 0);
    group.add(model);
  } else {
    if (dual) {
      const outer = drum(R, 0.3, COLOR.tire); outer.position.z = 0.21; group.add(outer);
      const inner = drum(R, 0.3, COLOR.tire); inner.position.z = -0.21; group.add(inner);
      const gapCore = drum(R * 0.8, 0.12, 0x151515); group.add(gapCore);
    } else {
      group.add(drum(R, 0.34, COLOR.tire));
    }
    const hub = drum(0.21, 0.04, COLOR.hub, 16); hub.position.z = face; group.add(hub);
    // 回っているのが分かるよう、ホイールにボルトを付ける
    for (let i = 0; i < 6; i++) {
      const nut = box(0.045, 0.045, 0.03, 0x555b63, Math.cos(i * 60 * DEG) * 0.13, Math.sin(i * 60 * DEG) * 0.13, face + 0.025);
      group.add(nut);
    }
  }

  if (muddy) {
    const prefix = muddy === 'far' ? 'far:' : '';
    // 反対の面の泥は、手前の面と同じ形を奥行きだけ裏返して付ける
    const holder = new THREE.Group();
    if (muddy === 'far') holder.scale.z = -1;
    group.add(holder);
    const z = face + 0.03;
    for (let s = 0; s < 12; s++) {
      const start = s * SECTOR_DEG * DEG;
      const len = SECTOR_DEG * DEG;
      // 側面の輪と、外まわりの帯を1つの部品にまとめる（描く回数を半分にする）
      const side = new THREE.RingGeometry(0.36, R + 0.02, 4, 1, start, len).translate(0, 0, z);
      // 円柱の角度は y 軸まわり（0度が奥行き側）。軸を奥行き方向へ倒すと90度ずれるので足しておく
      const band = new THREE.CylinderGeometry(R + 0.02, R + 0.02, face * 2 + 0.04, 4, 1, true, start + Math.PI / 2, len).rotateX(Math.PI / 2);
      const part = new THREE.Mesh(mergeGeometries([side, band], false), mudMaterial());
      part.userData.zoneId = `${prefix}${name}_t${s}`;
      holder.add(part);
      mudMeshes.set(`${prefix}${name}_t${s}`, part);
    }
    // 前輪はホイール全体（半径0.3）。後輪は外側をすき間の泥が受け持つので中心だけ
    const hubMud = new THREE.Mesh(new THREE.CircleGeometry(dual ? 0.2 : 0.3, 20), mudMaterial());
    hubMud.position.z = z + 0.03;
    hubMud.userData.zoneId = `${prefix}${name}_hub`;
    holder.add(hubMud);
    mudMeshes.set(`${prefix}${name}_hub`, hubMud);
    if (dual) {
      const gap = new THREE.Mesh(new THREE.RingGeometry(0.22, 0.34, 20, 1), mudMaterial(COLOR.mudDark));
      gap.position.z = z + 0.005;
      gap.userData.zoneId = `${prefix}${name}_gap`;
      holder.add(gap);
      mudMeshes.set(`${prefix}${name}_gap`, gap);
    }
  }
  return group;
}

// 立体の泥を付ける（VR版）。見える泥（skin）は1本ぶんで1つ。水の当たりは、区画ごとの粗い形（probe）で調べる
function addRealMud(group, name, kind, far, mudMeshes) {
  const prefix = far ? 'far:' : '';
  const skin = wheelSkin(kind, far, name === 'rear2' ? 4 : 0);
  group.add(skin);
  zoneNames(kind).forEach((zone, i) => {
    const id = `${prefix}${name}_${zone}`;
    const probe = wheelProbe(kind, far, i, id);
    probe.userData.skin = skin; probe.userData.slot = i;
    group.add(probe);
    mudMeshes.set(id, probe);
  });
}
function addRealHouse(root, name, far, x, z, mudMeshes) {
  const id = `${far ? 'far:' : ''}${name}_house`;
  const skin = houseSkin(far, 5 + Object.keys(AXLE_X).indexOf(name));
  const probe = houseProbe(far, id);
  probe.userData.skin = skin; probe.userData.slot = 0;
  for (const m of [skin, probe]) { m.position.set(x, WHEEL_RADIUS, z); root.add(m); }
  mudMeshes.set(id, probe);
}

// Blender で作った部品を読み込む（models/<名前>.glb を base64 の文字にした <名前>.b64.txt）。
// 公開先が .glb を置けないので、文字のファイルを読んで元に戻す
async function loadGlb(name) {
  const res = await fetch('./models/' + name + '.b64.txt');
  if (!res.ok) throw new Error(name + '.b64.txt が無い（' + res.status + '）');
  const bytes = Uint8Array.from(atob((await res.text()).trim()), (ch) => ch.charCodeAt(0));
  const gltf = await new GLTFLoader().parseAsync(bytes.buffer, '');
  return gltf.scene;
}

// 読めなかったら null（仮の形で続ける）
async function tryLoadGlb(name) {
  try {
    return await loadGlb(name);
  } catch (e) {
    console.warn(name + ' の部品を読めなかったので、仮の形で表示します:', e.message || e);
    return null;
  }
}

// Blender で作ったダンプ（models/truck）を読み込む。無い・読めないときは null（仮の形で続ける）
async function loadTruckModel() {
  try {
    const scene = await loadGlb('truck');
    const gltf = { scene };
    const body = gltf.scene.getObjectByName('Body');
    const wheels = {};
    for (const axle of Object.keys(AXLE_X)) {
      for (const side of ['near', 'far']) {
        const node = gltf.scene.getObjectByName(`Wheel_${axle}_${side}`);
        if (!node) throw new Error(`Wheel_${axle}_${side} が無い`);
        wheels[`${axle}_${side}`] = node;
      }
    }
    if (!body) throw new Error('Body が無い');
    gltf.scene.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    return { body, wheels };
  } catch (e) {
    console.warn('ダンプの部品を読めなかったので、仮の形で表示します:', e.message || e);
    return null;
  }
}

// real：泥を立体にし、反対の面のタイヤも手前と同じ細かさにする（VR版。両面を歩いて洗うため）
function buildTruck(mudMeshes, model, people, farMud = false, real = false) {
  const root = new THREE.Group();
  if (model) {
    model.body.position.set(0, 0, 0);
    root.add(model.body);
  } else {
    root.add(box(7.0, 0.3, 2.0, COLOR.chassis, 0, 0.85, 0));
    root.add(box(4.7, 1.5, 2.3, COLOR.bed, -1.1, 1.85, 0));       // 荷台
    root.add(box(4.9, 0.12, 2.4, 0xc8931f, -1.1, 2.62, 0));        // 荷台のふち
    root.add(box(1.9, 1.9, 2.2, COLOR.cab, 2.5, 1.9, 0));          // 運転席
    root.add(box(1.1, 0.75, 0.04, COLOR.glass, 2.6, 2.3, 1.11));   // 手前の窓
    root.add(box(0.04, 0.8, 1.9, COLOR.glass, 3.46, 2.3, 0));      // 前の窓
    root.add(box(0.2, 0.25, 2.2, COLOR.chassis, 3.5, 0.9, 0));     // バンパー
  }

  // 運転手（窓の中）。腕を上げて「了解」。armRest／armRaise は腕の角度（度）
  let driver = people && people.getObjectByName('Driver');
  const driverArmModel = driver && driver.getObjectByName('Driver_Arm');
  if (driver && driverArmModel && model) {
    driver.position.set(2.52, 2.12, 0.78); // 座面に尻が付く高さ
    driver.userData.arm = driverArmModel;
    driver.userData.armRest = 12;
    driver.userData.armRaise = 150;
  } else {
    driver = new THREE.Group();
    driver.position.set(2.75, 2.2, 0.75);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.17, 12, 8), mat(COLOR.skin));
    head.position.y = 0.2;
    driver.add(head, box(0.42, 0.4, 0.3, COLOR.worker, 0, -0.15, 0));
    const driverArm = new THREE.Group();
    driverArm.position.set(0.1, 0, 0.3);
    driverArm.add(box(0.1, 0.42, 0.1, COLOR.skin, 0, 0.21, 0));
    driver.add(driverArm);
    driver.userData.arm = driverArm;
    driver.userData.armRest = -100;
    driver.userData.armRaise = 10;
  }
  driver.userData.arm.rotation.z = driver.userData.armRest * DEG;
  root.add(driver);

  const sideBrakeLamp = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), new THREE.MeshBasicMaterial({ color: COLOR.red }));
  sideBrakeLamp.position.set(3.2, 1.75, 1.12);
  sideBrakeLamp.visible = false;
  root.add(sideBrakeLamp);

  const wheels = {};
  for (const [name, x] of Object.entries(AXLE_X)) {
    const dual = name !== 'front';
    const deep = real && !!model;
    if (deep) {
      const twin = new THREE.Group();
      const copy = model.wheels[`${name}_near`].clone(true);
      copy.position.set(0, 0, 0); copy.rotation.set(0, Math.PI, 0);
      twin.add(copy);
      model.wheels[`${name}_far`] = twin;
    }
    const near = buildWheel(name, { dual, muddy: !deep, model: model && model.wheels[`${name}_near`] }, mudMeshes);
    near.position.set(x, WHEEL_RADIUS, dual ? 0.82 : 1.0);
    root.add(near);
    const far = buildWheel(name, { dual, muddy: farMud && !deep ? 'far' : false, model: model && model.wheels[`${name}_far`] }, mudMeshes);
    far.position.set(x, WHEEL_RADIUS, dual ? -0.82 : -1.0);
    root.add(far);
    wheels[name] = near;
    wheels[`${name}Far`] = far;

    // タイヤハウス（車体側。回らない）。作り込んだ車体には泥よけが付いているので、仮の板は出さない
    const faceZ = (dual ? 0.82 + 0.36 : 1.0 + 0.17) + 0.05;
    if (!model) {
      const arch = new THREE.Mesh(new THREE.RingGeometry(0.56, 0.74, 14, 1, 15 * DEG, 150 * DEG), mat(COLOR.chassis, { side: THREE.DoubleSide }));
      arch.position.set(x, WHEEL_RADIUS, faceZ - 0.01);
      root.add(arch);
    }
    if (deep) {
      const kind = dual ? 'rear' : 'front';
      addRealMud(near, name, kind, false, mudMeshes);
      addRealMud(far, name, kind, true, mudMeshes);
      const fender = dual ? 1.216 : 1.201;       // 泥よけの外の面
      addRealHouse(root, name, false, x, fender, mudMeshes);
      addRealHouse(root, name, true, x, -fender, mudMeshes);
      continue;
    }
    const house = new THREE.Mesh(new THREE.RingGeometry(0.56, 0.74, 14, 1, 15 * DEG, 150 * DEG), mudMaterial());
    house.position.set(x, WHEEL_RADIUS, faceZ + 0.01);
    house.userData.zoneId = `${name}_house`;
    root.add(house);
    mudMeshes.set(`${name}_house`, house);
    if (farMud) {
      const houseFar = new THREE.Mesh(new THREE.RingGeometry(0.56, 0.74, 14, 1, 15 * DEG, 150 * DEG), mudMaterial());
      houseFar.position.set(x, WHEEL_RADIUS, -(faceZ + 0.01));
      houseFar.userData.zoneId = `far:${name}_house`;
      root.add(houseFar);
      mudMeshes.set(`far:${name}_house`, houseFar);
    }
  }
  return { root, wheels, driver, sideBrakeLamp, modelLoaded: !!model };
}

// 作り込んだ人（Worker／Guard）。合図をする腕（<名前>_ArmSignal）を armSignal として返す
function personFromModel(people, name) {
  const root = people && people.getObjectByName(name);
  const arm = root && root.getObjectByName(name + '_ArmSignal');
  if (!root || !arm) return null;
  root.position.set(0, 0, 0);
  return { root, arm };
}

// 人（洗浄係・誘導員）の仮の形。右腕の付け根を armSignal として返す
function buildPerson({ body, vest, helmet }) {
  const root = new THREE.Group();
  root.add(box(0.2, 0.85, 0.24, 0x2b3550, -0.12, 0.43, 0), box(0.2, 0.85, 0.24, 0x2b3550, 0.12, 0.43, 0));
  root.add(box(0.52, 0.65, 0.3, body, 0, 1.18, 0));
  if (vest) root.add(box(0.54, 0.45, 0.32, vest, 0, 1.2, 0));
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.15, 12, 8), mat(COLOR.skin));
  head.position.y = 1.66;
  const hat = new THREE.Mesh(new THREE.SphereGeometry(0.17, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), mat(helmet));
  hat.position.y = 1.7;
  root.add(head, hat);
  root.add(box(0.12, 0.6, 0.12, body, -0.33, 1.2, 0)); // 左腕（下げたまま）
  const arm = new THREE.Group();
  arm.position.set(0.33, 1.45, 0);
  arm.add(box(0.12, 0.6, 0.12, body, 0, -0.3, 0));
  const hand = new THREE.Group();
  hand.position.set(0, -0.62, 0);
  arm.add(hand);
  root.add(arm);
  return { root, arm, hand };
}

// farMud：反対の面のタイヤにも泥を付ける（VR版）
// real：泥・地面・鉄板を、写真に近い質感と立体にする（VR版）
export async function loadAssets({ farMud = false, wideSite = false, real = false } = {}) {
  const mudMeshes = new Map();
  const [truckModel, people, site, hands, washer, senpai] = await Promise.all([
    loadTruckModel(), real ? tryLoadGlb('people_vr').then((p) => p || tryLoadGlb('people')) : tryLoadGlb('people'), tryLoadGlb('site'), real ? tryLoadGlb('hands') : null, real ? tryLoadGlb('washer_vr') : null, real ? tryLoadGlb('senpai') : null]);
  if (real && people) dress(people);
  if (hands) dress(hands);
  if (senpai) { dress(senpai); senpai.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } }); }
  if (people) people.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  const truck = buildTruck(mudMeshes, truckModel, people, farMud, real);

  let player = null;
  const worker = personFromModel(people, 'Worker');
  if (worker) {
    // 洗浄ガンは合図をしないほうの手に持たせる（合図の腕の手から、体の反対側へ移す）
    const gun = worker.root.getObjectByName('Worker_Gun');
    if (gun) {
      worker.root.updateMatrixWorld(true);
      worker.root.attach(gun);          // 今の見た目の位置のまま、体のほうへ付け替える
      gun.position.x = -gun.position.x; // 左右を入れ替える
    }
    player = { root: worker.root, armSignal: worker.arm };
  } else {
    const p = buildPerson({ body: COLOR.worker, vest: null, helmet: COLOR.white });
    const gun = new THREE.Group();
    gun.add(box(0.08, 0.08, 0.7, 0x333333, 0, 0, 0.3));
    p.hand.add(gun);
    player = { root: p.root, armSignal: p.arm };
  }

  let guard = null;
  const guide = personFromModel(people, 'Guard');
  if (guide) {
    guard = { root: guide.root, armSignal: guide.arm, head: guide.root.getObjectByName('Guard_Head') };
  } else {
    const gd = buildPerson({ body: 0x34495e, vest: COLOR.vest, helmet: COLOR.white });
    const baton = new THREE.Group();
    baton.add(box(0.06, 0.55, 0.06, COLOR.red, 0, -0.28, 0));
    gd.hand.add(baton);
    guard = { root: gd.root, armSignal: gd.arm };
  }

  // 道路の泥の跡（最初は見えない）
  const roadMud = new THREE.Group();
  for (let x = 10.5; x < 24; x += 0.9) {
    for (const z of [-0.95, 0.95]) roadMud.add(box(0.6, 0.02, 0.32, COLOR.mud, x + Math.random() * 0.2, 0.035, z));
  }
  roadMud.visible = false;

  // ③で止める所の目印（黄色の線。位置は scene から動かす）
  const stopLine = box(0.18, 0.02, 3.4, COLOR.yellow, 0, 0.095, 0);
  stopLine.visible = false;

  // 床の泥の層。マスごとの濃さを小さな絵（cols×rows）にして、板1枚に貼る
  const floorW = BAY.x1 - BAY.x0; const floorD = BAY.z1 - BAY.z0;
  const pixels = new Uint8Array(BAY.cols * BAY.rows * 4);
  const floorTexture = new THREE.DataTexture(pixels, BAY.cols, BAY.rows, THREE.RGBAFormat);
  floorTexture.magFilter = THREE.LinearFilter;
  floorTexture.minFilter = THREE.LinearFilter;
  floorTexture.colorSpace = THREE.SRGBColorSpace;
  const floorLayer = new THREE.Mesh(
    new THREE.PlaneGeometry(floorW, floorD),
    real ? floorMudMaterial(floorTexture, floorW, floorD)
      : new THREE.MeshBasicMaterial({ map: floorTexture, transparent: true, depthWrite: false }));
  floorLayer.rotation.x = -Math.PI / 2;
  floorLayer.userData.pixels = pixels;
  floorLayer.name = 'floorMud';

  const loaded = { truck: truck.modelLoaded, people: !!((worker || real) && guide), site: !!site, hands: !!hands, senpai: !!senpai };
  return { truck, mudMeshes, player, guard, ground: buildGround(site, makeLabel, { wide: wideSite, real, washer }), roadMud, stopLine, floorLayer, hands, senpai, loaded };
}
