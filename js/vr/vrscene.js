// VR版の3Dの場面。配置・描画・当たりの調べだけを受け持ち、進行の判断はしない。
// 空・光・影の作りはスマホ版（scene.js）と同じ。ちがいは、カメラが自分の目（rig の中）であること、
// ガンと水が手の位置から出ること、ボタンや文を空間の板に描くこと。

import * as THREE from '../../vendor/three.module.min.js';
import { FLOOR } from '../floor.js';
import { makeLabel } from '../assets.js';
import { jetAt, ringOffsets, JET } from './jet.js';
import { layout, hit, wrap } from './panel.js';
import { TRUCK_BOX, clearRatio } from './stand.js';
import { leverDeg } from './lever.js';
import { raiseStep, RAISE_HOLD } from './signalhand.js';
import { NOZZLE } from '../nozzle.js';
import { GUN_LABEL } from './vrtext.js';
import { createFollower } from './follow.js';
import { headStep, sway } from './idle.js';
import { AXLE_X } from '../truck.js';
import { createRope } from './rope.js';
import { createHoseMesh } from './hosemesh.js';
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
const FONT = '"Yu Gothic UI","Hiragino Sans","Noto Sans JP","Noto Sans CJK JP",sans-serif';

// 板（文とボタン）。絵に描いて、板に貼る
function makePanel(name, { w, h, widthM, fontPx = 30 }) {
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d');
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(widthM, (widthM * h) / w),
    new THREE.MeshBasicMaterial({ map: texture, fog: false, toneMapped: false }));
  mesh.userData.panel = name;
  let L = layout({ w, h });
  let key = ''; let spec = {}; let hoverId = null;

  function round(x, y, bw, bh, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.lineTo(x + bw - r, y); ctx.quadraticCurveTo(x + bw, y, x + bw, y + r);
    ctx.lineTo(x + bw, y + bh - r); ctx.quadraticCurveTo(x + bw, y + bh, x + bw - r, y + bh);
    ctx.lineTo(x + r, y + bh); ctx.quadraticCurveTo(x, y + bh, x, y + bh - r);
    ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  function draw() {
    ctx.fillStyle = '#14254a'; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 6; ctx.strokeRect(3, 3, w - 6, h - 6);
    ctx.textBaseline = 'middle';
    if (L.title) {
      ctx.fillStyle = '#f6c21c'; ctx.textAlign = 'left';
      ctx.font = `bold ${Math.round(Math.min(fontPx * 1.25, 46))}px ${FONT}`;
      ctx.fillText(spec.title, L.title.x, L.title.y + L.title.h / 2, L.title.w);
    }
    // 文：折り返して上から並べる。入り切らないときは字を小さくする
    let size = fontPx; let rows = [];
    for (let tries = 0; tries < 10; tries++) {
      rows = [];
      for (const line of spec.lines || []) {
        const item = typeof line === 'string' ? { text: line } : line;
        const s = item.big ? size * 2.6 : size;
        for (const piece of wrap(item.text, Math.floor(L.text.w / s))) rows.push({ text: piece, color: item.color || '#ffffff', size: s, bold: !!item.bold || !!item.big });
        rows.push({ gap: size * 0.3 });
      }
      const total = rows.reduce((sum, r) => sum + (r.gap || r.size * 1.35), 0);
      if (total <= L.text.h) break;
      size *= 0.9;
    }
    let y = L.text.y;
    ctx.textAlign = 'left';
    for (const r of rows) {
      if (r.gap) { y += r.gap; continue; }
      ctx.fillStyle = r.color;
      ctx.font = `${r.bold ? 'bold ' : ''}${Math.round(r.size)}px ${FONT}`;
      ctx.fillText(r.text, L.text.x, y + r.size * 0.675);
      y += r.size * 1.35;
    }
    for (const b of L.rects) {
      const hot = b.id === hoverId && !b.disabled;
      const fill = b.disabled ? '#3d4a6b' : b.kind === 'signal' ? (hot ? '#ffe07a' : '#f6c21c') : b.kind === 'plain' ? (hot ? '#ffffff' : '#dfe5ec') : (hot ? '#35b56b' : '#1e8e4e');
      ctx.fillStyle = fill; round(b.x, b.y, b.w, b.h, 12); ctx.fill();
      if (hot) { ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 6; round(b.x, b.y, b.w, b.h, 12); ctx.stroke(); }
      ctx.fillStyle = b.disabled ? '#8b95ad' : b.kind === 'signal' || b.kind === 'plain' ? '#14254a' : '#ffffff';
      ctx.font = `bold ${Math.round(Math.min(fontPx * 1.1, 44))}px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.fillText(b.label, b.x + b.w / 2, b.y + b.h / 2 + 2, b.w - 12);
    }
    texture.needsUpdate = true;
  }

  return {
    name, mesh,
    get rects() { return L.rects; },
    get spec() { return spec; },
    set(next) {
      const k = JSON.stringify(next);
      if (k === key) return;
      key = k; spec = next;
      L = layout({ w, h, ...next });
      draw();
    },
    hover(id) { if (id !== hoverId) { hoverId = id; draw(); } },
    hitAt(uv) { return hit(L.rects, uv.x * w, (1 - uv.y) * h); },
    // ボタンの真ん中の、空間での位置（確認用）
    buttonWorld(id) {
      const r = L.rects.find((b) => b.id === id);
      if (!r) return null;
      const hM = (widthM * h) / w;
      const v = new THREE.Vector3(((r.x + r.w / 2) / w - 0.5) * widthM, (0.5 - (r.y + r.h / 2) / h) * hM, 0);
      mesh.updateWorldMatrix(true, false);
      return v.applyMatrix4(mesh.matrixWorld);
    },
  };
}

// 絵を描いて貼る、小さな板（文字だけ。押せない）。draw(ctx, w, h) で中身を描く
function makeSign({ w, h, widthM, opacity = 1 }) {
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d');
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(widthM, (widthM * h) / w),
    new THREE.MeshBasicMaterial({ map: texture, fog: false, toneMapped: false, transparent: opacity < 1, opacity }));
  return { mesh, redraw(draw) { ctx.clearRect(0, 0, w, h); draw(ctx, w, h); texture.needsUpdate = true; } };
}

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

  // 自分：rig が足もと（歩くと動く）、camera が目。body は体の向き（パソコンで板を持つ位置）
  const rig = new THREE.Group();
  const camera = new THREE.PerspectiveCamera(70, 2, 0.05, 400);
  camera.position.set(0, EYE, 0);
  camera.rotation.order = 'YXZ';
  const body = new THREE.Group();
  rig.add(camera, body);
  scene.add(rig);

  const { truck, mudMeshes, guard, ground, roadMud, stopLine, floorLayer, hands } = assets;
  scene.add(ground, truck.root, guard.root, roadMud, stopLine, floorLayer);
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
  const lever = new THREE.Group();   // グリップレバー。根もとを軸に、前後へ振れる
  const leverHand = new THREE.Group(); // レバーを握る左手（合図で手を上げている間は消す）
  const LEVER_AT = 0.385;            // 握りからレバーの根もとまで（黒い管と先の管のつなぎ目）
  const LEVER_TIP = -0.15;           // レバーの根もとから下の端まで（下向き）
  {
    const gun = new THREE.Group();
    lever.position.set(0, LEVER_AT, -0.02);
    if (hands) {                     // 作り込んだ部品（models/hands）
      gun.add(hands.getObjectByName('Gun'), hands.getObjectByName('TriggerHand'));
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

  // ガンの上の表示（VR）：直射〜拡散の今の段と、切り替え方。ガンを見ると読める向きに立てる
  const gunSign = makeSign({ w: 640, h: 200, widthM: 0.19 });
  gunSign.mesh.position.set(0, 0.085, -0.2);
  gunSign.mesh.rotation.x = -0.87;
  gunSign.mesh.visible = false;
  gunAnchor.add(gunSign.mesh);
  let gunSignLevel = 0;
  function drawGunSign(level) {
    if (level === gunSignLevel) return;
    gunSignLevel = level;
    gunSign.redraw((ctx, w, h) => {
      ctx.fillStyle = '#14254a'; ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 5; ctx.strokeRect(3, 3, w - 6, h - 6);
      ctx.textBaseline = 'middle'; ctx.textAlign = 'center';
      ctx.font = `bold 46px ${FONT}`;
      ctx.fillStyle = level <= 2 ? '#f6c21c' : '#ffffff'; ctx.fillText(GUN_LABEL.left, 74, 64);
      ctx.fillStyle = level >= NOZZLE.length - 1 ? '#f6c21c' : '#ffffff'; ctx.fillText(GUN_LABEL.right, w - 74, 64);
      const x0 = 150; const cell = (w - 300) / NOZZLE.length;
      for (let i = 1; i <= NOZZLE.length; i++) {
        ctx.fillStyle = i === level ? '#f6c21c' : '#3d4a6b';
        ctx.fillRect(x0 + (i - 1) * cell + 5, 34, cell - 10, 60);
      }
      ctx.fillStyle = '#dfe5ec'; ctx.font = `bold 34px ${FONT}`;
      ctx.fillText(GUN_LABEL.how, w / 2, 150, w - 30);
    });
  }

  // 目の前の一言（VR）：合図の案内と、場面の一言。
  // 置き場所は、目のまん中の少し下（約15度）。頭にははり付けない：出たときに正面へ来て、
  // そのあとは、大きく向きを変えたときだけ付いてくる（2026-12-09 実機：視野の左はしにはり付いた表示は読めない）
  const CUE_AT = { dist: 1.15, down: 0.31, tilt: 0.26 };
  const cueSign = makeSign({ w: 1152, h: 208, widthM: 0.8, opacity: 0.93 });
  cueSign.mesh.material.depthTest = false; cueSign.mesh.renderOrder = 12;
  cueSign.mesh.rotation.order = 'YXZ';
  cueSign.mesh.visible = false;
  rig.add(cueSign.mesh);
  const cueFollow = createFollower(0);
  const cueEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  let cueFresh = true;
  function stepCue(dt) {
    if (!cueSign.mesh.visible) { cueFresh = true; return; }
    const headDeg = cueEuler.setFromQuaternion(camera.quaternion, 'YXZ').y * 180 / Math.PI;
    if (cueFresh) { cueFollow.set(headDeg); cueFresh = false; }
    const yaw = cueFollow.step(headDeg, dt) * Math.PI / 180;
    cueSign.mesh.position.set(camera.position.x - Math.sin(yaw) * CUE_AT.dist, camera.position.y - CUE_AT.down, camera.position.z - Math.cos(yaw) * CUE_AT.dist);
    cueSign.mesh.rotation.set(-CUE_AT.tilt, yaw, 0);
  }
  let cueText = null;
  function drawCue(text) {
    if (text === cueText) return;
    cueText = text;
    cueSign.mesh.visible = !!text;
    if (!text) return;
    cueSign.redraw((ctx, w, h) => {
      ctx.fillStyle = '#14254a'; ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#f6c21c'; ctx.lineWidth = 6; ctx.strokeRect(3, 3, w - 6, h - 6);
      let size = 84; let rows = [];     // 短い文は大きく、長い文は2行に入るまで小さく
      for (let tries = 0; tries < 8; tries++) {
        rows = wrap(text, Math.floor((w - 56) / size));
        if (rows.length <= 2) break;
        size *= 0.9;
      }
      ctx.fillStyle = '#ffffff'; ctx.textBaseline = 'middle'; ctx.textAlign = 'center';
      ctx.font = `bold ${Math.round(size)}px ${FONT}`;
      const lineH = size * 1.4; const top = h / 2 - (rows.length - 1) * lineH / 2;
      rows.forEach((r, i) => ctx.fillText(r, w / 2, top + i * lineH + 2, w - 40));
    });
  }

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

  // 水：口から当たる範囲へ向けて、放射状に広がる筋と水滴
  const water = new THREE.Group();
  water.visible = false;
  const STREAKS = 18;
  const streakGeo = new THREE.CylinderGeometry(0.022, 0.004, 1, 5);
  const streakMat = new THREE.MeshBasicMaterial({ color: 0xf2fbff, transparent: true, opacity: 0.8, depthWrite: false });
  const dropGeo = new THREE.SphereGeometry(0.035, 6, 4);
  const dropMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95 });
  const mist = new THREE.Mesh(
    new THREE.CylinderGeometry(1, 0.02, 1, 18, 1, true),
    new THREE.MeshBasicMaterial({ color: 0xe8f6ff, transparent: true, opacity: 0.1, side: THREE.DoubleSide, depthWrite: false }));
  water.add(mist);
  const streaks = []; const drops = [];
  for (let i = 0; i < STREAKS; i++) {
    const line = new THREE.Mesh(streakGeo, streakMat);
    const drop = new THREE.Mesh(dropGeo, dropMat);
    streaks.push(line); drops.push(drop);
    water.add(line, drop);
  }
  scene.add(water);

  // 板：左手に持つ板（board）と、目の前に出す板（modal）
  const board = makePanel('board', { w: 680, h: 600, widthM: 0.34, fontPx: 30 });
  const modal = makePanel('modal', { w: 1100, h: 800, widthM: 1.25, fontPx: 50 });   // 字は大きく。入り切らない文は、自動で小さくなる
  const boardAnchor = new THREE.Group();
  boardAnchor.add(board.mesh);
  scene.add(boardAnchor);
  modal.mesh.visible = false;
  scene.add(modal.mesh);
  const panels = { board, modal };

  // 板を指している所の点と、手から伸びる線
  const dot = new THREE.Mesh(new THREE.SphereGeometry(0.008, 10, 8), new THREE.MeshBasicMaterial({ color: 0xff3b30, fog: false, depthTest: false }));
  dot.renderOrder = 10; dot.visible = false;
  const laser = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 0, -1)]),
    new THREE.LineBasicMaterial({ color: 0xff3b30, fog: false }));
  laser.visible = false; laser.frustumCulled = false;
  scene.add(dot, laser);
  // 画面の真ん中の印（パソコンで試すとき）
  const cross = new THREE.Mesh(new THREE.RingGeometry(0.004, 0.006, 16), new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false, depthTest: false }));
  cross.position.set(0, 0, -0.6); cross.renderOrder = 11; cross.visible = false;
  camera.add(cross);

  // 吹き出し（運転手・誘導員）
  const bubbles = [];

  let truckX = -28;
  let clock = 0;
  let floorOffsetX = 0;
  const poses = { driver: 'idle', guard: 'idle' };
  const armNow = { guard: ARM.idle, driver: 0 };
  const looks = { guard: { yaw: 0, pitch: 0 }, driver: { yaw: 0, pitch: 0 } };
  const driverHead = truck.driver.getObjectByName('Driver_Head');
  let idleClock = 0;
  const jetState = { on: false, tip: new THREE.Vector3(), target: new THREE.Vector3(), radius: 0.1 };
  const UP = new THREE.Vector3(0, 1, 0);
  const raycaster = new THREE.Raycaster();
  const mudList = [...mudMeshes.values()];
  const jetTargets = [occluder, ...mudList];
  const RING = ringOffsets();
  const v1 = new THREE.Vector3(); const v2 = new THREE.Vector3(); const v3 = new THREE.Vector3();
  const axisU = new THREE.Vector3(); const axisV = new THREE.Vector3();
  const streakEnd = new THREE.Vector3(); const streakDir = new THREE.Vector3();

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
    renderer, scene, camera, rig, body, gunAnchor, boardAnchor, panels,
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
    setLever(level) { lever.rotation.x = leverDeg(level) * Math.PI / 180; drawGunSign(level); },
    // VR：ガンの上の表示を出すか
    setGunSign(on) { gunSign.mesh.visible = !!on; },
    gunSign: gunSign.mesh,
    // VR：目の前の一言。null で消す
    setCue(text) { drawCue(text || null); },
    stepCue,
    get cue() { return cueText; },
    cueSign: cueSign.mesh,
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
    // 合図の左手を進める（文の板が出ている間も動かす）。上げている間は、レバーの手を消す。「少し前へ」は手招き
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

    setTruck({ x, wheelDeg, sideBrake }) {
      truckX = x;
      truck.root.position.set(x, rideHeight(x), 0);
      contact.position.set(x, rideHeight(x) + 0.026, 0);
      sun.position.set(x + 6, 12, 9);
      sun.target.position.set(x, 0, 0);
      for (const w of Object.values(truck.wheels)) w.rotation.z = -wheelDeg * DEG;
      truck.sideBrakeLamp.visible = !!sideBrake;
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

    setRoadMud(on) { roadMud.visible = on; },

    setStopLine(x) {
      stopLine.visible = x !== null;
      if (x !== null) stopLine.position.x = x;
    },

    setFloorLayer({ offsetX, cells }) {
      floorOffsetX = offsetX;
      floorLayer.position.set(offsetX + (FLOOR.x0 + FLOOR.x1) / 2, FLOOR_Y, (FLOOR.z0 + FLOOR.z1) / 2);
      const px = floorLayer.userData.pixels;
      for (let r = 0; r < FLOOR.rows; r++) {
        const row = FLOOR.rows - 1 - r;
        for (let c = 0; c < FLOOR.cols; c++) {
          const a = cells[r * FLOOR.cols + c];
          const o = (row * FLOOR.cols + c) * 4;
          const thick = Math.min(1, Math.max(0, a - 1) / 3);
          px[o] = 128 - 66 * thick; px[o + 1] = 86 - 46 * thick; px[o + 2] = 50 - 28 * thick;
          const alpha = a <= 0 ? 0 : Math.max(0.22, Math.min(0.97, 0.62 * Math.pow(a, 0.5)));
          px[o + 3] = 255 * alpha;
        }
      }
      floorLayer.material.map.needsUpdate = true;
    },


    pose(who, name) { poses[who] = name; },

    // 吹き出しを ms ミリ秒だけ出す。who：driver（運転席の上）／guard（誘導員の上）
    bubble(who, text, ms) {
      const label = makeLabel(text, { bg: '#ffffff', fg: '#14254a', height: 0.42 });
      label.material.depthTest = false; label.renderOrder = 9;
      if (who === 'driver') { label.position.set(2.75, 3.5, 0); truck.root.add(label); }
      else { label.position.copy(guard.root.position).setY(2.45); scene.add(label); }
      bubbles.push({ label, left: ms / 1000 });
    },

    // 水の当たりを調べる。origin から dir へ、ガンの段階 level で水を出したとき。
    // 戻り：{ target, dist, jet, ids（当たった泥の区画）, floor（床に当たった位置。洗浄場の中央を0とした x と z）}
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
        if (onFloor) floor = { x: target.x - floorOffsetX, z: target.z };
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
      jetState.on = true;
      jetState.tip.copy(tip); jetState.target.copy(target); jetState.radius = radius;
    },
    hideJet() { jetState.on = false; },

    // 目の前に板を出す（頭の向いている先 1.5m、目の少し下）
    openModal(spec) {
      modal.set(spec);
      this.placeModal();
      modal.mesh.visible = true;
    },
    // 文の板が、頭の向きからどれだけ外れているか（度）と、頭からの距離（m）
    modalOff() {
      camera.getWorldPosition(v1);
      camera.getWorldDirection(v2);
      const dx = modal.mesh.position.x - v1.x; const dz = modal.mesh.position.z - v1.z;
      const a = Math.atan2(dx, dz) - Math.atan2(v2.x, v2.z);
      return { offDeg: ((a * 180 / Math.PI + 540) % 360) - 180, dist: Math.hypot(dx, dz) / modal.mesh.scale.x };
    },
    placeModal() {
      camera.getWorldPosition(v1);
      camera.getWorldDirection(v2);
      v2.y = 0;
      if (v2.lengthSq() < 1e-6) v2.set(0, 0, -1);
      v2.normalize();
      modal.mesh.position.copy(v1).addScaledVector(v2, 1.5);
      modal.mesh.position.y = Math.max(1.0, v1.y - 0.1);
      modal.mesh.lookAt(v1.x, modal.mesh.position.y, v1.z);
      // 車体や仮囲いが近いときは、その手前へ寄せて、同じ割合で小さくする（見た目の大きさは同じ）
      modal.mesh.scale.setScalar(1); modal.mesh.updateMatrixWorld(true);
      const pts = []; for (const x of [-0.66, 0, 0.66]) for (const y of [-0.48, 0.48]) pts.push(modal.mesh.localToWorld(new THREE.Vector3(x, y, 0)));
      const k = clearRatio(v1, pts, truckX);
      if (k < 1) { modal.mesh.position.sub(v1).multiplyScalar(k).add(v1); modal.mesh.scale.setScalar(k); }
    },
    closeModal() { modal.mesh.visible = false; modal.hover(null); },

    // origin から dir へ指したとき、板のどのボタンに当たるか。戻り：{ panel, id, point, distance } か null
    pointAt(origin, dir) {
      raycaster.set(origin, dir);
      raycaster.far = 4;
      const list = [board.mesh, modal.mesh].filter((m) => m.visible && m.parent && boardVisible(m));
      const h = raycaster.intersectObjects(list, false)[0];
      if (!h) return null;
      // 左手の板は、近く（1.5m以内）から指したときだけ。洗っている水の線が、たまたま板を横切っても止めない
      if (h.object === board.mesh && h.distance > 1.5) return null;
      const panel = panels[h.object.userData.panel];
      return { panel: panel.name, id: panel.hitAt(h.uv), point: h.point, distance: h.distance };
    },

    // 指している所の点と線。from が null なら線は出さない（パソコンで試すとき）
    setPointer(point, from) {
      dot.visible = !!point;
      laser.visible = !!(point && from);
      if (!point) return;
      dot.position.copy(point);
      if (from) {
        laser.geometry.attributes.position.setXYZ(0, from.x, from.y, from.z);
        laser.geometry.attributes.position.setXYZ(1, point.x, point.y, point.z);
        laser.geometry.attributes.position.needsUpdate = true;
      }
    },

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

      for (let i = bubbles.length - 1; i >= 0; i--) {
        bubbles[i].left -= dt;
        if (bubbles[i].left <= 0) {
          const { label } = bubbles[i];
          label.parent?.remove(label);
          label.material.map.dispose(); label.material.dispose();
          bubbles.splice(i, 1);
        }
      }

      water.visible = jetState.on;
      if (jetState.on) {
        const tip = jetState.tip; const to = jetState.target; const r = jetState.radius;
        v1.copy(to).sub(tip);
        const len = Math.max(0.05, v1.length());
        v1.normalize();
        basis(v1);
        mist.position.copy(tip).add(to).multiplyScalar(0.5);
        mist.scale.set(r, len, r);
        mist.quaternion.setFromUnitVectors(UP, v1);
        streakMat.opacity = 0.55 + 0.35 * Math.max(0, 1 - r / 0.5);
        for (let i = 0; i < STREAKS; i++) {
          const angle = (i / STREAKS) * Math.PI * 2 + 0.25 * Math.sin(clock * 5 + i * 1.7);
          const reachOut = i === 0 ? 0 : [1, 0.55, 0.8, 0.3][i % 4];
          streakEnd.copy(to).addScaledVector(axisU, Math.cos(angle) * r * reachOut).addScaledVector(axisV, Math.sin(angle) * r * reachOut);
          streakDir.copy(streakEnd).sub(tip);
          const l = streakDir.length();
          streakDir.normalize();
          streaks[i].position.copy(tip).addScaledVector(streakDir, l / 2);
          streaks[i].scale.set(1, l, 1);
          streaks[i].quaternion.setFromUnitVectors(UP, streakDir);
          const t = (clock * 2.8 + i * 0.37) % 1;
          drops[i].position.copy(tip).addScaledVector(streakDir, l * t);
          drops[i].scale.setScalar(0.5 + t);
        }
      }
    },
  };

  // 板が、置き場所ごと見えているか（左手のコントローラーが無いときは、板も出さない）
  function boardVisible(mesh) {
    for (let o = mesh; o; o = o.parent) if (!o.visible) return false;
    return true;
  }

  api.GUN_LENGTH = GUN_LENGTH;
  api.EYE = EYE;
  return api;
}
