// VR版の3Dの場面。配置・描画・当たりの調べだけを受け持ち、進行の判断はしない。
// 空・光・影の作りはスマホ版（scene.js）と同じ。ちがいは、カメラが自分の目（rig の中）であること、
// ガンと水が手の位置から出ること。VRの中には、文字も板も出さない（案内は先輩の声だけ。2026-12-25）。

import * as THREE from '../../vendor/three.module.min.js';
import { BAY, paintFloor } from '../bayfloor.js';
import { jetAt, ringOffsets, JET } from './jet.js';
import { TRUCK_BOX } from './stand.js';
import { leverDeg } from './lever.js';
import { raiseStep, RAISE_HOLD } from './signalhand.js';
import { headStep, sway } from './idle.js';
import { AXLE_X } from '../truck.js';
import { createRope } from './rope.js';
import { createHoseMesh } from './hosemesh.js';
import { createWater } from './water.js';
import { createSenpai } from './senpai.js';
import { HOSE, groundAt } from './hoserule.js';
import { mergeGeometries } from '../../vendor/BufferGeometryUtils.js';

const DEG = Math.PI / 180;
// 車の下の、やわらかい影。x・z：中心、w・d：大きさ、k：濃さ
function contactShadow() {
  const S = 64; const px = new Uint8Array(S * S * 4);
  for (let i = 0; i < S * S; i++) {
    const r = Math.hypot((i % S) / (S - 1) * 2 - 1, Math.floor(i / S) / (S - 1) * 2 - 1);
    const a = Math.max(0, 1 - r); px[i * 4 + 3] = 255 * a * a * (3 - 2 * a);
  }
  const tex = new THREE.DataTexture(px, S, S, THREE.RGBAFormat);
  tex.magFilter = tex.minFilter = THREE.LinearFilter; tex.needsUpdate = true;
  const list = [[0, 0, 9.5, 3.6, 0.55]];
  for (const [name, ax] of Object.entries(AXLE_X)) for (const s of [1, -1]) list.push([ax, s * (name === 'front' ? 1.0 : 0.95), 1.05, name === 'front' ? 0.75 : 1.05, 0.95]);
  const geos = list.map(([x, z, w, d, k]) => {
    const g = new THREE.PlaneGeometry(w, d); g.rotateX(-Math.PI / 2); g.translate(x, k > 0.9 ? 0.001 : 0, z);
    const c = new Float32Array(16).fill(0); for (let i = 0; i < 4; i++) c[i * 4 + 3] = k;
    g.setAttribute('color', new THREE.BufferAttribute(c, 4));
    return g;
  });
  const m = new THREE.Mesh(mergeGeometries(geos), new THREE.MeshBasicMaterial({ map: tex, vertexColors: true, transparent: true, depthWrite: false }));
  m.renderOrder = 2;
  return m;
}
// 車の乗る高さ：敷鉄板の上（タイヤは自分の重さで少しつぶれる）から、門を出ると道路へ下りる
function rideHeight(x) {
  const t = Math.min(1, Math.max(0, (x - 7) / 5));
  return 0.066 - 0.05 * t * t * (3 - 2 * t);
}
const GUARD_POS = new THREE.Vector3(10.6, 0, 3.6);
const FLOOR_Y = 0.09;            // 敷鉄板の上面（泥の層の高さ）
const EYE = 1.6;                 // パソコンで試すときの目の高さ
const GUN_LENGTH = 0.62;
const ARM = { idle: 8, ok: 100 };

export function createVrScene(canvas, assets) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.xr.enabled = true;
  renderer.xr.setReferenceSpaceType('local-floor');

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xe6eef4);
  {
    const geo = new THREE.SphereGeometry(300, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2);
    const colors = [];
    const top = new THREE.Color(0x5f9ddb); const mid = new THREE.Color(0xa9cdec); const low = new THREE.Color(0xe6eef4);
    const c = new THREE.Color();
    for (let i = 0; i < geo.attributes.position.count; i++) {
      const hgt = Math.max(0, geo.attributes.position.getY(i) / 300);
      if (hgt > 0.35) c.copy(mid).lerp(top, Math.min(1, (hgt - 0.35) / 0.65)); else c.copy(low).lerp(mid, hgt / 0.35);
      colors.push(c.r, c.g, c.b);
    }
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    const dome = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ side: THREE.BackSide, vertexColors: true, fog: false, depthWrite: false }));
    dome.renderOrder = -1;
    scene.add(dome);
  }
  scene.fog = new THREE.Fog(0xdfeaf2, 60, 260);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x9a8a70, 1.3));
  const sun = new THREE.DirectionalLight(0xfff4e0, 2.0);
  sun.position.set(6, 12, 9);
  scene.add(sun, sun.target);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 7, bottom: -7, near: 1, far: 40 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.03;
  {
    const envScene = new THREE.Scene();
    const geo = new THREE.SphereGeometry(10, 24, 12);
    const colors = [];
    const top = new THREE.Color(0x8fbfe8); const horizon = new THREE.Color(0xf2f5f7); const soil = new THREE.Color(0x8a6f4d);
    const c = new THREE.Color();
    for (let i = 0; i < geo.attributes.position.count; i++) {
      const y = geo.attributes.position.getY(i) / 10;
      if (y >= 0) c.copy(horizon).lerp(top, Math.min(1, y * 1.6)); else c.copy(horizon).lerp(soil, Math.min(1, -y * 4));
      colors.push(c.r, c.g, c.b);
    }
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    envScene.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ side: THREE.BackSide, vertexColors: true })));
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(envScene, 0.04).texture;
    scene.environmentIntensity = 0.75;
    pmrem.dispose();
  }

  // 自分：rig が足もと（歩くと動く）、camera が目
  const rig = new THREE.Group();
  const camera = new THREE.PerspectiveCamera(70, 2, 0.05, 400);
  camera.position.set(0, EYE, 0);
  camera.rotation.order = 'YXZ';
  rig.add(camera);
  scene.add(rig);

  const { truck, mudMeshes, guard, ground, roadMud, floorLayer, hands } = assets;
  scene.add(ground, truck.root, guard.root, roadMud, floorLayer);
  ground.traverse((o) => { if (o.isMesh) o.receiveShadow = true; });
  guard.root.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  truck.root.traverse((o) => { if (o.isMesh && !o.userData.zoneId && !o.userData.mudSkin) o.castShadow = true; });
  guard.root.position.copy(GUARD_POS);

  // タイヤと車体の下の、やわらかい影（床に着いて見えるように）。1枚の絵を、タイヤの数だけ置いて1つにまとめる
  const contact = contactShadow();
  scene.add(contact);

  // 車体の「さえぎり」（見えない箱）。水は車体の向こう側へ抜けない
  const occluder = new THREE.Mesh(
    new THREE.BoxGeometry(TRUCK_BOX.front + TRUCK_BOX.rear - 0.2, 3.0, 1.5),
    new THREE.MeshBasicMaterial({ visible: false }));
  occluder.position.set(0, 1.75, 0);
  truck.root.add(occluder);

  // ガン：握り→黒い管→つなぎ目（下にグリップレバー）→銀の管（黄色の帯）→赤いノズル。gunAnchor の −Z が水の飛ぶ向き
  const gunAnchor = new THREE.Group();
  const api0 = {};                   // 先輩のガンにも使う部品
  const lever = new THREE.Group();   // グリップレバー。根もとを軸に、前後へ振れる
  const leverHand = new THREE.Group(); // レバーを握る左手（合図で手を上げている間は消す）
  const LEVER_AT = 0.385;            // 握りからレバーの根もとまで（黒い管と先の管のつなぎ目）
  const LEVER_TIP = -0.15;           // レバーの根もとから下の端まで（下向き）
  {
    const gun = new THREE.Group();
    lever.position.set(0, LEVER_AT, -0.02);
    if (hands) {                     // 作り込んだ部品（models/hands）
      api0.gun = hands.getObjectByName('Gun'); api0.hand = hands.getObjectByName('TriggerHand');
      gun.add(api0.gun, api0.hand);
      lever.add(hands.getObjectByName('Lever'));
      leverHand.add(hands.getObjectByName('LeverHand'));
    } else {                         // 部品が読めないときの、仮の形
      const part = (geo, color, x, y, z, rx = 0) => {
        const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color }));
        m.position.set(x, y, z); m.rotation.set(rx, 0, 0);
        gun.add(m);
      };
      const black = 0x1b1c1f;
      part(new THREE.BoxGeometry(0.045, 0.14, 0.05), black, 0, 0.05, 0);
      part(new THREE.BoxGeometry(0.04, 0.12, 0.045), black, 0, -0.03, -0.045, 0.45);
      part(new THREE.BoxGeometry(0.012, 0.1, 0.012), black, 0, 0.02, -0.075, 0.2);
      part(new THREE.CylinderGeometry(0.013, 0.013, 0.26, 8), black, 0, 0.25, 0);
      part(new THREE.CylinderGeometry(0.021, 0.021, 0.05, 10), 0xb8923a, 0, 0.385, 0);
      part(new THREE.CylinderGeometry(0.012, 0.012, 0.13, 8), 0xc9ccd1, 0, 0.475, 0);
      part(new THREE.CylinderGeometry(0.0128, 0.0128, 0.075, 8), 0xf2c21a, 0, 0.478, 0);
      part(new THREE.CylinderGeometry(0.03, 0.036, 0.085, 12), 0xd4232a, 0, 0.578, 0);
      // グリップレバー（直噴〜拡散の切り替え）と、それを握る左手。gun の中では +Y が先、+Z が上。
      // 実物と同じく、黒い管と先の管のつなぎ目から下へ下がる。下の端を手前（引き金のほう）へ振ると直噴、先のほうへ振ると拡散
      const on = (geo, color, x, y, z, rx = 0, rz = 0) => {
        const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color }));
        m.position.set(x, y, z); m.rotation.set(rx, 0, rz);
        lever.add(m);
      };
      on(new THREE.CylinderGeometry(0.023, 0.023, 0.032, 14), black, 0, 0, 0, 0, Math.PI / 2);          // 根もとの丸い軸
      on(new THREE.CylinderGeometry(0.011, 0.011, 0.034, 8), black, 0, 0, -0.03, Math.PI / 2);          // 首
      on(new THREE.CylinderGeometry(0.0185, 0.021, 0.096, 12), black, 0, 0, -0.092, Math.PI / 2);       // 握り
      on(new THREE.CylinderGeometry(0.0235, 0.0235, 0.012, 12), black, 0, 0, LEVER_TIP + 0.006, Math.PI / 2); // 端のつば
      const leverParts = lever.children.length;   // ここから先は、手と腕
      // 左手（青いゴム手袋）：レバーを横から握る。手のひらは左、4本の指が向こう側を回り、親指が上（管に近い側）の手前を回る
      const glove = 0x2456b4; const gloveDark = 0x1d4796;
      const palm = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 10), new THREE.MeshLambertMaterial({ color: glove }));
      palm.scale.set(0.022, 0.042, 0.047); palm.position.set(-0.034, 0, -0.092);
      lever.add(palm);
      const finger = new THREE.CapsuleGeometry(0.0098, 0.042, 4, 8);
      for (let k = 0; k < 4; k++) on(finger, k % 2 ? gloveDark : glove, -0.004, 0.03, -0.062 - k * 0.0205, 0, Math.PI / 2);
      for (let k = 0; k < 4; k++) on(new THREE.SphereGeometry(0.0105, 8, 6), glove, 0.024, 0.014, -0.062 - k * 0.0205); // 指先（手前へ回りこむ）
      on(new THREE.CapsuleGeometry(0.0115, 0.036, 4, 8), glove, -0.002, -0.03, -0.062, -0.25, Math.PI / 2);          // 親指
      // 手首と腕：自分の左・手前のほうへ伸びる
      const arm = (radius, length, color, from) => {
        const dir = new THREE.Vector3(-0.42, -0.9, 0.06).normalize();
        const m = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius * 1.08, length, 12), new THREE.MeshLambertMaterial({ color }));
        m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().negate());
        m.position.set(-0.036, -0.012, -0.092).addScaledVector(dir, from + length / 2);
        lever.add(m);
      };
      arm(0.027, 0.055, gloveDark, 0.014);   // 手袋の口
      arm(0.031, 0.13, 0x252f42, 0.062);     // カッパのそで
      for (const m of lever.children.slice(leverParts)) leverHand.add(m);
    }
    lever.add(leverHand);
    gun.add(lever);
    gun.rotation.x = -Math.PI / 2; // 部品は +Y が先。−Z へ倒す
    gunAnchor.add(gun);
  }
  scene.add(gunAnchor);

  // ホース：洗浄機の吐出口 → 隣に丸めた輪 → 地面 → ガンの握りの下
  const rope = createRope();
  const hoseMesh = createHoseMesh(rope);
  hoseMesh.mesh.visible = false;
  scene.add(hoseMesh.mesh);
  const HOSE_AT = new THREE.Vector3(0, -0.132, 0.078);      // ガンの握りの下の口（gunAnchor の中での位置）と、出る向き
  const HOSE_DIR = new THREE.Vector3(0, -0.8, 0.6);
  const hoseHand = new THREE.Vector3(); const hoseDir = new THREE.Vector3();
  const hoseBox = { x0: 0, x1: 0, half: HOSE.half };
  let hoseLaid = false;

  // 途中でこわれたときだけ、目の前に出すエラーの文（実機では、ほかに知る方法が無い）
  let errorSign = null;
  function showError(text) {
    if (errorSign) return;
    const c = document.createElement('canvas'); c.width = 1024; c.height = 160;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#14254a'; ctx.fillRect(0, 0, 1024, 160);
    ctx.fillStyle = '#ffffff'; ctx.textBaseline = 'middle'; ctx.textAlign = 'center'; ctx.font = 'bold 44px sans-serif';
    ctx.fillText(text, 512, 80, 980);
    errorSign = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.125), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), fog: false, toneMapped: false, depthTest: false }));
    errorSign.position.set(0, -0.3, -1.15); errorSign.renderOrder = 100;
    camera.add(errorSign);
  }

  // 不安全行動をしたときの表示。目の前の少し下に出て、しばらくすると自分で消える（押す所は作らない）。暗くしている間も読める
  const UNSAFE_SEC = 7;          // 理由まで読み切れる長さ
  const [UW, UH] = [1024, 560];
  const unsafeCanvas = document.createElement('canvas'); unsafeCanvas.width = UW; unsafeCanvas.height = UH;
  const unsafeTex = new THREE.CanvasTexture(unsafeCanvas); unsafeTex.colorSpace = THREE.SRGBColorSpace;
  const unsafeSign = new THREE.Mesh(new THREE.PlaneGeometry(1.0, UH / UW), new THREE.MeshBasicMaterial({ map: unsafeTex, transparent: true, fog: false, toneMapped: false, depthTest: false }));
  unsafeSign.name = 'unsafeSign'; unsafeSign.position.set(0, -0.17, -1.3); unsafeSign.renderOrder = 100; unsafeSign.visible = false;
  camera.add(unsafeSign);
  let unsafeId = null; let unsafeSec = 0;
  function showUnsafe(id, { act, why, fix }) {
    const c = unsafeCanvas.getContext('2d');
    const write = (text, y, px, color, x = UW / 2) => { c.fillStyle = color; c.font = `bold ${px}px sans-serif`; c.fillText(text, x, y, 970); };
    c.fillStyle = '#ffffff'; c.fillRect(0, 0, UW, UH);
    c.fillStyle = '#c8161d'; c.fillRect(0, 0, UW, 108); c.fillRect(0, UH - 12, UW, 12); c.fillRect(0, 0, 12, UH); c.fillRect(UW - 12, 0, 12, UH);
    c.textAlign = 'center'; c.textBaseline = 'middle';
    write('不安全行動', 58, 72, '#ffffff');
    write(act, 172, 62, '#111111');
    // 理由：薄い赤の帯に、1つ1行
    c.fillStyle = '#fdeaea'; c.fillRect(32, 232, UW - 64, 206);
    c.fillStyle = '#c8161d'; c.fillRect(32, 232, 130, 206); write('理由', 335, 48, '#ffffff', 97);
    c.textAlign = 'left';
    why.forEach((line, i) => { c.fillStyle = '#a80f16'; c.font = 'bold 44px sans-serif'; c.fillText(line, 184, 335 + (i - (why.length - 1) / 2) * 74, 796); });
    c.textAlign = 'center';
    write(`→ ${fix}`, 494, 46, '#14458c');
    unsafeTex.needsUpdate = true; unsafeId = id; unsafeSec = UNSAFE_SEC; unsafeSign.visible = true;
  }
  function stepUnsafe(dt) {
    if (!unsafeId) return;
    unsafeSec -= dt; unsafeSign.material.opacity = Math.min(1, Math.max(0, unsafeSec / 0.4));
    if (unsafeSec <= 0) { unsafeId = null; unsafeSign.visible = false; }
  }

  // 立ち位置や車を戻すとき、目の前を一瞬暗くする（急に景色が飛ばないように）。0＝見える、1＝真っ暗
  const dark = new THREE.Mesh(new THREE.SphereGeometry(0.3, 12, 8), new THREE.MeshBasicMaterial({ color: 0x000000, side: THREE.BackSide, transparent: true, opacity: 0, depthTest: false, depthWrite: false, fog: false }));
  dark.renderOrder = 99; dark.visible = false;
  camera.add(dark);

  // 合図の左手（パソコン）：レバーを離して、目の左上へ上げる。手のひらは前（運転手のほう）、自分からは手の甲が見える。
  // sigArm の原点は手首。+Y が指先、−Y へ腕が伸びる。目（camera）に付ける
  const sigArm = new THREE.Group();
  const sigHand = new THREE.Group();
  if (hands) {
    sigHand.add(hands.getObjectByName('SignalHand'));
    sigArm.add(hands.getObjectByName('SignalArm'), sigHand);
  } else {
    const glove = 0x2456b4; const gloveDark = 0x1d4796;
    const put = (to, geo, color, x, y, z, rz = 0) => {
      const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color }));
      m.position.set(x, y, z); m.rotation.z = rz;
      to.add(m);
      return m;
    };
    put(sigHand, new THREE.SphereGeometry(1, 14, 10), glove, 0, 0.052, 0).scale.set(0.046, 0.054, 0.019);          // 手のひら
    const FINGER = [0.058, 0.068, 0.064, 0.05];                                                                    // 人さし指〜小指の長さ
    for (let k = 0; k < 4; k++) {
      put(sigHand, new THREE.CapsuleGeometry(0.0105, FINGER[k], 4, 8), k % 2 ? gloveDark : glove, 0.031 - k * 0.0207, 0.1 + FINGER[k] / 2, 0, (k - 1.5) * 0.05);
    }
    put(sigHand, new THREE.CapsuleGeometry(0.012, 0.046, 4, 8), glove, 0.056, 0.058, 0, -0.75);                    // 親指（体の内側＝右）
    put(sigArm, new THREE.CylinderGeometry(0.031, 0.034, 0.06, 12), gloveDark, 0, -0.022, 0);                      // 手袋の口
    put(sigArm, new THREE.CylinderGeometry(0.038, 0.05, 0.62, 12), 0x252f42, 0, -0.36, 0);                         // カッパのそで
    sigArm.add(sigHand);
  }
  sigArm.visible = false;
  camera.add(sigArm);
  const ARM_DOWN = new THREE.Vector3(-0.36, -0.85, -0.5);    // 下げているとき（画面の下の外）
  const ARM_UP = new THREE.Vector3(-0.27, 0.08, -0.62);     // 上げきったときの手首（目から見た位置）
  let hand = { pose: null, left: 0, amount: 0 }; let handClock = 0;
  let handOff = false;      // VR：自分の左手を上げている間は、レバーを握る手の絵を消す

  // 水：自分のガンと、先輩のガン
  const water = createWater(); const water2 = createWater();
  scene.add(water.group, water2.group);

  // 画面の真ん中の印（パソコンで試すとき）
  const cross = new THREE.Mesh(new THREE.RingGeometry(0.004, 0.006, 16), new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false, depthTest: false }));
  cross.position.set(0, 0, -0.6); cross.renderOrder = 11; cross.visible = false;
  camera.add(cross);

  // 先輩（練習では横につき、本編では端で見ている）
  const senpai = createSenpai({ model: assets.senpai, gunParts: hands ? { gun: api0.gun, hand: api0.hand, lever } : null, water: water2 });
  scene.add(senpai.root, senpai.hose);

  let truckX = -28;
  let clock = 0;
  floorLayer.position.set((BAY.x0 + BAY.x1) / 2, FLOOR_Y, (BAY.z0 + BAY.z1) / 2);   // 現場に固定。ダンプに合わせて動かさない
  const poses = { driver: 'idle', guard: 'idle' };
  const armNow = { guard: ARM.idle, driver: 0 };
  const looks = { guard: { yaw: 0, pitch: 0 }, driver: { yaw: 0, pitch: 0 } };
  const driverHead = truck.driver.getObjectByName('Driver_Head');
  let idleClock = 0;
  const UP = new THREE.Vector3(0, 1, 0);
  const raycaster = new THREE.Raycaster();
  const mudList = [...mudMeshes.values()];
  const jetTargets = [occluder, ...mudList];
  const RING = ringOffsets();
  const v1 = new THREE.Vector3(); const v2 = new THREE.Vector3(); const v3 = new THREE.Vector3();
  const axisU = new THREE.Vector3(); const axisV = new THREE.Vector3();

  // 向き dir に垂直な2本の軸（水の広がる面）
  function basis(dir) {
    axisU.crossVectors(dir, Math.abs(dir.y) > 0.95 ? v3.set(1, 0, 0) : UP).normalize();
    axisV.crossVectors(dir, axisU).normalize();
  }

  // いま raycaster に入っている線の上で、いちばん手前の「見えている泥」。車体にさえぎられたら null
  function firstMud(maxDist) {
    for (const h of raycaster.intersectObjects(jetTargets, false)) {
      if (h.distance > maxDist) return null;
      if (h.object === occluder) return { id: null, distance: h.distance };
      if (h.object.visible && h.object.userData.zoneId) return { id: h.object.userData.zoneId, distance: h.distance };
    }
    return null;
  }

  const api = {
    renderer, scene, camera, rig, gunAnchor,
    three: { truck, guard, ground, sun, occluder }, // 調べもの用
    drawCalls: () => renderer.info.render.calls,

    render() { renderer.render(scene, camera); },

    setQuality(level) {
      sun.castShadow = level !== 'low';
      renderer.shadowMap.needsUpdate = true;
    },

    resize(w, h) {
      if (renderer.xr.isPresenting) return;
      renderer.setSize(Math.max(1, w), Math.max(1, h), false);
      camera.aspect = Math.max(1, w) / Math.max(1, h);
      camera.updateProjectionMatrix();
    },

    setDesktop(on) { cross.visible = on; },

    // バーの絵を、今の段（1＝直射 … 5＝拡散）の傾きにする
    setLever(level) { lever.rotation.x = leverDeg(level) * Math.PI / 180; },
    showError,
    showUnsafe, stepUnsafe,
    get unsafeShown() { return unsafeId; },
    get errorShown() { return !!errorSign; },
    // 目の前を暗くする（0〜1）
    setDark(k) { dark.visible = k > 0; dark.material.opacity = k; },
    get dark() { return dark.visible ? dark.material.opacity : 0; },
    // VR：自分の左手を上げている間は、レバーを握る手の絵を消す
    setHandOff(off) { handOff = !!off; },
    // ホースを、はじめの形（機械の隣に丸めた形）に置き直す
    layHose() { hoseLaid = false; },
    // ホースを進める。ガンの位置が決まってから呼ぶ。遠くへ飛んだとき（立ち位置の置き直し）も、置き直す
    stepHose(dt) {
      gunAnchor.updateWorldMatrix(true, false);
      hoseHand.copy(HOSE_AT).applyMatrix4(gunAnchor.matrixWorld);
      hoseDir.copy(HOSE_DIR).transformDirection(gunAnchor.matrixWorld);
      if (!hoseLaid || Math.hypot(hoseHand.x - rope.hand.x, hoseHand.z - rope.hand.z) > 1.5) {
        rope.lay([{ x: hoseHand.x, z: hoseHand.z }], hoseHand, groundAt, hoseDir);
        hoseLaid = true; hoseMesh.mesh.visible = true;
      }
      hoseBox.x0 = truckX + HOSE.rear; hoseBox.x1 = truckX + HOSE.front;
      rope.step(dt, hoseHand, hoseDir, { box: hoseBox, ground: groundAt });
      hoseMesh.update();
    },
    rope, hoseMesh: hoseMesh.mesh,
    // 合図の左手を上げる（パソコン）。pose：'stop'｜'forward'｜'done'
    raiseHand(pose) { hand = { pose, left: RAISE_HOLD, amount: hand.pose ? hand.amount : 0 }; },
    get hand() { return { pose: hand.pose, amount: hand.amount, onLever: leverHand.visible }; },
    // 合図の左手を進める。上げている間は、レバーの手を消す。「少し前へ」は手招き
    stepHand(dt) {
      handClock += dt;
      hand = raiseStep(hand, dt);
      sigArm.visible = !!hand.pose;
      leverHand.visible = !hand.pose && !handOff;
      if (!hand.pose) return;
      const a = hand.amount * hand.amount * (3 - 2 * hand.amount);
      sigArm.position.lerpVectors(ARM_DOWN, ARM_UP, a);
      sigArm.rotation.set(0.12, 0, -0.2);
      sigHand.rotation.x = hand.pose === 'forward' ? 0.55 + 0.5 * Math.sin(handClock * 9) : 0;
    },
    leverRad: () => lever.rotation.x,
    lever,
    // 確認用：ハンドルの下の端と根もとの位置（ガンの中での座標。−Z が先、−Y が下）
    leverTip() {
      gunAnchor.updateWorldMatrix(true, true);
      const tip = gunAnchor.worldToLocal(lever.localToWorld(new THREE.Vector3(0, 0, LEVER_TIP)));
      const pivot = gunAnchor.worldToLocal(lever.localToWorld(new THREE.Vector3(0, 0, 0)));
      return { x: tip.x, y: tip.y, z: tip.z, pivotZ: pivot.z };
    },

    setTruck({ x, wheelDeg }) {
      truckX = x;
      truck.root.position.set(x, rideHeight(x), 0);
      contact.position.set(x, rideHeight(x) + 0.026, 0);
      sun.position.set(x + 6, 12, 9);
      sun.target.position.set(x, 0, 0);
      for (const w of Object.values(truck.wheels)) w.rotation.z = -wheelDeg * DEG;
    },

    setMud(id, amount) {
      const m = mudMeshes.get(id);
      if (!m) return;
      m.visible = amount > 0;
      const skin = m.userData.skin;
      if (skin) {                       // 立体の泥：区画ごとの量を渡す。厚み・はがれ方・濡れ色は、絵のほうで決まる
        skin.userData.amounts[m.userData.slot] = amount;
        skin.visible = skin.userData.amounts.some((a) => a > 0);
        return;
      }
      const thick = Math.min(1, Math.max(0, amount - 1) / 3);
      if (!m.userData.baseColor) m.userData.baseColor = m.material.color.clone();
      m.material.opacity = Math.min(0.96, 0.4 + 0.5 * amount);
      m.material.color.copy(m.userData.baseColor).multiplyScalar(1 - 0.5 * thick);
    },

    senpai,
    setRoadMud(on) { roadMud.visible = on; },

    setFloorLayer(cells) {
      paintFloor(floorLayer.userData.pixels, cells);
      floorLayer.material.map.needsUpdate = true;
    },


    pose(who, name) { poses[who] = name; },

    // 水の当たりを調べる。origin から dir へ、ガンの段階 level で水を出したとき。
    // 戻り：{ target, dist, jet, ids（当たった泥の区画）, floor（床に当たった位置。現場の x と z）}
    castJet(origin, dir, level) {
      raycaster.set(origin, dir);
      raycaster.far = JET.max + 1;
      let dist = JET.max; let id = null; let onFloor = false;
      const first = firstMud(JET.max);
      if (first) { dist = first.distance; id = first.id; }
      if (dir.y < -1e-4) {
        const t = (FLOOR_Y - origin.y) / dir.y;
        if (t > 0 && t < dist) { dist = t; id = null; onFloor = true; }
      }
      const jet = jetAt(level, dist);
      const target = v1.copy(origin).addScaledVector(dir, dist).clone();
      const ids = new Set();
      let floor = null;
      if (jet.reach) {
        if (id) ids.add(id);
        if (onFloor) floor = { x: target.x, z: target.z };
        // まわりの点：水の広がりの中にある、ほかの区画
        basis(dir);
        for (let i = 1; i < RING.length; i++) {
          v2.copy(target).addScaledVector(axisU, RING[i][0] * jet.radius).addScaledVector(axisV, RING[i][1] * jet.radius).sub(origin);
          const far = v2.length() + 0.6;
          raycaster.set(origin, v2.normalize());
          const h = firstMud(far);
          if (h && h.id) ids.add(h.id);
        }
      }
      return { target, dist, jet, ids, floor };
    },

    // 水を描く。tip：ガンの口、target：当たる所、radius：当たる範囲の半径
    showJet(tip, target, radius) {
      water.show(tip, target, radius);
    },
    hideJet() { water.hide(); },
    water2,

    update(dt) {
      clock += dt;
      // 誘導員の腕、運転手の腕
      let target = ARM[poses.guard] ?? ARM.idle;
      if (poses.guard === 'ok') target += Math.sin(clock * 6) * 30;
      armNow.guard += (target - armNow.guard) * Math.min(1, dt * 10);
      guard.armSignal.rotation.z = armNow.guard * DEG;
      // 誘導員は、こちらへ顔を向ける。体はわずかに揺れる。運転手は、近くにいるときだけこちらを見る
      idleClock += dt;
      const eye = camera.getWorldPosition(new THREE.Vector3());
      if (guard.head) {
        const s = sway(idleClock, 1.3);
        guard.root.rotation.z = s.roll; guard.head.rotation.order = 'YXZ';
        looks.guard = headStep(looks.guard, guard.head.parent.worldToLocal(eye.clone()).sub(guard.head.position), dt);
        guard.head.rotation.set(looks.guard.pitch + s.lean, looks.guard.yaw, 0);
      }
      if (driverHead) {
        const p = driverHead.parent.worldToLocal(eye.clone()).sub(driverHead.position);   // 運転手の正面は +X
        looks.driver = headStep(looks.driver, p.length() < 5 ? { x: -p.z, y: p.y, z: p.x } : { x: 0, y: 0, z: 1 }, dt);
        driverHead.rotation.order = 'YZX';
        driverHead.rotation.set(0, looks.driver.yaw, -looks.driver.pitch);
      }
      const driverTarget = poses.driver === 'ack' ? 1 : 0;
      armNow.driver += (driverTarget - armNow.driver) * Math.min(1, dt * 10);
      const drv = truck.driver.userData;
      drv.arm.rotation.z = (drv.armRest + (drv.armRaise - drv.armRest) * armNow.driver) * DEG;

      water.update(dt); water2.update(dt);
    },
  };

  api.GUN_LENGTH = GUN_LENGTH;
  api.EYE = EYE;
  return api;
}
