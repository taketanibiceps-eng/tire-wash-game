// 3Dの場面。配置・カメラ・描画だけを受け持ち、進行の判断はしない。

import * as THREE from '../vendor/three.module.min.js';
import { FLOOR } from './floor.js';
import { walkSeconds } from './score.js';

const DEG = Math.PI / 180;
const SIGNAL_POS = new THREE.Vector3(7.6, 0, 3.7);  // 合図の位置（車の前方、進路の外）
const GUARD_POS = new THREE.Vector3(10.6, 0, 3.6);
const WHEEL_FACE_Z = 1.25;                           // タイヤの手前の面のあたり
const FLOOR_Y = 0.09;                                // 敷鉄板の上面（泥の層の高さ）

// 腕の角度（度）。0 が下、180 が真上
const ARM = { idle: 8, stop: 172, forward: 95, done: 140, ack: 150, ok: 100 };

export function webglAvailable() {
  if (new URLSearchParams(location.search).has('nowebgl')) return false;
  try {
    return !!document.createElement('canvas').getContext('webgl2');
  } catch {
    return false;
  }
}

export function createScene(canvas, assets) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

  const scene = new THREE.Scene();
  // 空：大きな丸天井に色のぼかしを付ける（絵を背景に貼るより軽い）
  scene.background = new THREE.Color(0xe6eef4);
  {
    const geo = new THREE.SphereGeometry(300, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2);
    const colors = [];
    const top = new THREE.Color(0x5f9ddb); const mid = new THREE.Color(0xa9cdec); const low = new THREE.Color(0xe6eef4);
    const c = new THREE.Color();
    for (let i = 0; i < geo.attributes.position.count; i++) {
      const h = Math.max(0, geo.attributes.position.getY(i) / 300);
      if (h > 0.35) c.copy(mid).lerp(top, Math.min(1, (h - 0.35) / 0.65)); else c.copy(low).lerp(mid, h / 0.35);
      colors.push(c.r, c.g, c.b);
    }
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    const dome = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ side: THREE.BackSide, vertexColors: true, fog: false, depthWrite: false }));
    dome.renderOrder = -1;
    scene.add(dome);
  }
  scene.fog = new THREE.Fog(0xdfeaf2, 60, 260); // 遠くの建物をかすませる
  scene.add(new THREE.HemisphereLight(0xffffff, 0x9a8a70, 1.3));
  const sun = new THREE.DirectionalLight(0xfff4e0, 2.0);
  sun.position.set(6, 12, 9);
  scene.add(sun, sun.target);

  // 影：太陽の影を1枚だけ。ダンプのまわりだけを写して、粗くならないようにする
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 7, bottom: -7, near: 1, far: 40 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.03;

  // 空の映り込み：作り込んだ部品（金属・塗装・ガラス）が真っ黒にならないよう、簡単な空を写す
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

  const camera = new THREE.PerspectiveCamera(40, 2, 0.1, 400);

  const { truck, mudMeshes, player, guard, ground, roadMud, stopLine, floorLayer } = assets;
  scene.add(ground, truck.root, player.root, guard.root, roadMud, stopLine, floorLayer);
  ground.traverse((o) => { if (o.isMesh) o.receiveShadow = true; }); // 影を落とすかどうかは ground.js が決める
  for (const person of [player.root, guard.root]) person.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  truck.root.traverse((o) => { if (o.isMesh && !o.userData.zoneId && !(o.parent && o.parent.userData.zoneId)) o.castShadow = true; });
  player.root.position.copy(SIGNAL_POS);
  guard.root.position.copy(GUARD_POS);

  // ガン（指を置いた所に出す）。握り→黒い管→切り替えの握り→黄色い管→赤いノズル。長さ 0.62m、先は +Y
  const gun = new THREE.Group();
  {
    const part = (geo, color, x, y, z, rx = 0, rz = 0) => {
      const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color }));
      m.position.set(x, y, z); m.rotation.set(rx, 0, rz);
      gun.add(m);
      return m;
    };
    const black = 0x1b1c1f;
    part(new THREE.BoxGeometry(0.045, 0.14, 0.05), black, 0, 0.05, 0);                 // 本体
    part(new THREE.BoxGeometry(0.04, 0.12, 0.045), black, 0, -0.03, -0.045, 0.45);     // 握り
    part(new THREE.BoxGeometry(0.012, 0.1, 0.012), black, 0, 0.02, -0.075, 0.2);       // 引き金のガード
    part(new THREE.CylinderGeometry(0.013, 0.013, 0.26, 8), black, 0, 0.25, 0);        // 黒い管
    part(new THREE.CylinderGeometry(0.021, 0.021, 0.05, 10), 0xb8923a, 0, 0.385, 0);   // 継ぎ手（真ちゅう色）
    part(new THREE.CylinderGeometry(0.017, 0.017, 0.12, 8), black, 0, 0.385, -0.075, Math.PI / 2); // 切り替えの握り
    part(new THREE.CylinderGeometry(0.013, 0.013, 0.13, 8), 0xf2c21a, 0, 0.475, 0);    // 黄色い管
    part(new THREE.CylinderGeometry(0.03, 0.036, 0.085, 12), 0xd4232a, 0, 0.578, 0);   // 赤いノズル
  }
  const GUN_LENGTH = 0.62;
  gun.visible = false;

  // 水：ノズルの口から、当たる範囲へ向けて放射状に広がる水の筋と、その上を飛ぶ水滴。
  // 直射では筋が1本にまとまり、拡散では口から円すい状に広がる
  const water = new THREE.Group();
  water.visible = false;
  const STREAKS = 18;
  const streakGeo = new THREE.CylinderGeometry(0.022, 0.004, 1, 5);   // 口の側が細く、当たる側が太い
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
  const streakEnd = new THREE.Vector3(); const streakDir = new THREE.Vector3();
  scene.add(gun, water);

  let truckX = -14;
  let clock = 0;
  let width = 1; let height = 1;

  // カメラ：位置と見る先を、目標へなめらかに寄せる
  const cam = { pos: new THREE.Vector3(), look: new THREE.Vector3(), toPos: new THREE.Vector3(), toLook: new THREE.Vector3(), mode: 'wide', pan: null };
  const WIDE = { pos: new THREE.Vector3(1.5, 4.4, 18.5), look: new THREE.Vector3(1.5, 1.9, 0) };
  // ⑥の立ち位置：排水溝の反対側に立ち、排水溝（画面の奥）へ向かって水をかける
  let floorOffsetX = 0;
  function floorView() {
    const cx = floorOffsetX + (FLOOR.x0 + FLOOR.x1) / 2;
    return { pos: new THREE.Vector3(cx, 5.0, FLOOR.z0 - 5.6), look: new THREE.Vector3(cx, 0, -1.9) };
  }
  function washView() {
    return { pos: new THREE.Vector3(truckX - 0.6, 1.05, 6.4), look: new THREE.Vector3(truckX - 0.6, 0.6, WHEEL_FACE_Z) };
  }
  function wheelView(axleX) {
    return { pos: new THREE.Vector3(truckX + axleX, 0.9, 3.7), look: new THREE.Vector3(truckX + axleX, 0.55, WHEEL_FACE_Z) };
  }
  cam.pos.copy(WIDE.pos); cam.look.copy(WIDE.look); cam.toPos.copy(WIDE.pos); cam.toLook.copy(WIDE.look);

  // 縦に細い画面でも全体が入るよう、横幅に合わせて引く
  function fitDistance() {
    const aspect = width / height;
    return aspect >= 1.9 ? 1 : 1.9 / aspect;
  }

  const moving = { active: false, from: new THREE.Vector3(), to: new THREE.Vector3(), t: 0, duration: 1, resolve: null };
  const poses = { player: 'idle', driver: 'idle', guard: 'idle' };
  const armNow = { player: ARM.idle, guard: ARM.idle, driver: 0 };
  const sprayState = { on: false, target: new THREE.Vector3(), grip: new THREE.Vector3(), tip: new THREE.Vector3(), radius: 0.1 };
  const gunBasis = new THREE.Matrix4();
  const UP = new THREE.Vector3(0, 1, 0);
  const tmpDir = new THREE.Vector3(); const tmpTip = new THREE.Vector3(); const tmpPoint = new THREE.Vector3();
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const mudList = [...mudMeshes.values()];
  const facePlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -WHEEL_FACE_Z);
  const floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -FLOOR_Y);
  const floorHit = new THREE.Vector3();

  function setPointer(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
  }

  // いま raycaster に入っている線の上で、いちばん手前の「見えている泥」の区画
  function zoneOnRay() {
    for (const h of raycaster.intersectObjects(mudList, true)) {
      let o = h.object;
      while (o && !o.userData.zoneId) o = o.parent;
      if (o && o.visible) return o.userData.zoneId;
    }
    return null;
  }

  const api = {
    camera,
    render() { renderer.render(scene, camera); },
    drawCalls: () => renderer.info.render.calls,
    three: { scene, renderer, ground, sun, truck, player, guard }, // 調べもの用

    // 重い携帯では影をやめ、粗さを落として軽くする
    setQuality(level) {
      const low = level === 'low';
      sun.castShadow = !low;
      renderer.shadowMap.needsUpdate = true;
      renderer.setPixelRatio(low ? 1 : Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(width, height, false);
    },

    resize(w, h) {
      width = Math.max(1, w); height = Math.max(1, h);
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
    },

    setTruck({ x, wheelDeg, sideBrake }) {
      truckX = x;
      truck.root.position.x = x;
      // 影を写す範囲を、ダンプに付いて動かす
      sun.position.set(x + 6, 12, 9);
      sun.target.position.set(x, 0, 0);
      for (const w of Object.values(truck.wheels)) w.rotation.z = -wheelDeg * DEG;
      truck.sideBrakeLamp.visible = !!sideBrake;
    },

    setMud(id, amount) {
      const m = mudMeshes.get(id);
      if (!m) return;
      m.visible = amount > 0;
      const thick = Math.min(1, Math.max(0, amount - 1) / 3); // 上から流れてきてたまった分
      m.traverse((o) => {
        if (!o.material) return;
        if (!o.userData.baseColor) o.userData.baseColor = o.material.color.clone();
        o.material.opacity = Math.min(0.96, 0.4 + 0.5 * amount);
        o.material.color.copy(o.userData.baseColor).multiplyScalar(1 - 0.5 * thick);
      });
    },

    setRoadMud(on) { roadMud.visible = on; },

    // 床の泥の層。cells：マスごとの泥の量（floor.js）、deposit：全体の濃さ（0〜1）、offsetX：置く位置
    setFloorLayer({ offsetX, cells, deposit }) {
      floorOffsetX = offsetX;
      floorLayer.position.set(offsetX + (FLOOR.x0 + FLOOR.x1) / 2, FLOOR_Y, (FLOOR.z0 + FLOOR.z1) / 2);
      const px = floorLayer.userData.pixels;
      for (let r = 0; r < FLOOR.rows; r++) {
        // 板を寝かせると、絵の下の行が排水溝の側になる
        const row = FLOOR.rows - 1 - r;
        for (let c = 0; c < FLOOR.cols; c++) {
          const a = cells[r * FLOOR.cols + c];
          const o = (row * FLOOR.cols + c) * 4;
          const thick = Math.min(1, Math.max(0, a - 1) / 3); // たまるほど濃い色に
          px[o] = 128 - 66 * thick; px[o + 1] = 86 - 46 * thick; px[o + 2] = 50 - 28 * thick;
          const alpha = a <= 0 ? 0 : Math.max(0.22, Math.min(0.97, 0.62 * Math.pow(a, 0.5)));
          px[o + 3] = 255 * alpha * deposit;
        }
      }
      floorLayer.material.map.needsUpdate = true;
    },

    // 画面の位置 → 床の上の位置（洗浄場の中央を x=0 とした値）
    floorPoint(clientX, clientY) {
      setPointer(clientX, clientY);
      if (!raycaster.ray.intersectPlane(floorPlane, floorHit)) return null;
      return { x: floorHit.x - floorOffsetX, z: floorHit.z };
    },

    // 床の上の位置 → 画面の位置（確認用）
    floorToScreen(x, z) {
      const v = new THREE.Vector3(x + floorOffsetX, FLOOR_Y, z).project(camera);
      const rect = canvas.getBoundingClientRect();
      return { x: rect.left + ((v.x + 1) / 2) * rect.width, y: rect.top + ((1 - v.y) / 2) * rect.height };
    },

    setStopLine(x) {
      stopLine.visible = x !== null;
      if (x !== null) stopLine.position.x = x;
    },

    movePlayer(where) {
      const to = where === 'signal' ? SIGNAL_POS.clone() : new THREE.Vector3(truckX + 4.2, 0, 3.0);
      moving.from.copy(player.root.position); moving.to.copy(to); moving.t = 0; moving.active = true;
      moving.duration = walkSeconds(moving.from.distanceTo(to)); // 離れているほど、歩くのに時間がかかる
      player.root.visible = true;
      return new Promise((resolve) => { moving.resolve = resolve; });
    },

    setCamera(mode) {
      cam.mode = mode;
      cam.pan = null;
      if (mode === 'wide') { cam.toPos.copy(WIDE.pos); cam.toLook.copy(WIDE.look); return Promise.resolve(); }
      if (mode === 'wash') { const v = washView(); cam.toPos.copy(v.pos); cam.toLook.copy(v.look); return Promise.resolve(); }
      // floor：洗浄場の床を斜め上から見る（⑥）
      if (mode === 'floor') { const v = floorView(); cam.toPos.copy(v.pos); cam.toLook.copy(v.look); return Promise.resolve(); }
      // pan：後ろのタイヤから順に3本を映す（6秒）
      return new Promise((resolve) => { cam.pan = { t: 0, resolve }; });
    },

    pose(who, name) { poses[who] = name; },

    // 吹き出しを出す位置（画面の座標）
    screenPos(who) {
      const v = new THREE.Vector3();
      if (who === 'driver') v.set(truckX + 2.75, 3.3, 1.1);
      else if (who === 'guard') v.copy(guard.root.position).setY(2.3);
      else v.copy(player.root.position).setY(2.3);
      v.project(camera);
      const rect = canvas.getBoundingClientRect();
      return { x: rect.left + ((v.x + 1) / 2) * rect.width, y: rect.top + ((1 - v.y) / 2) * rect.height };
    },

    pickMud(clientX, clientY) {
      setPointer(clientX, clientY);
      return zoneOnRay();
    },

    // 水の当たる所（画面の位置）を中心に、半径 radius（m）の中にある泥の区画を集める
    pickMudAround(clientX, clientY, radius) {
      setPointer(clientX, clientY);
      const ids = new Set();
      const centre = new THREE.Vector3();
      if (!raycaster.ray.intersectPlane(facePlane, centre)) return ids;
      const first = zoneOnRay();
      if (first) ids.add(first);
      const origin = camera.position;
      const rings = radius < 0.1 ? [[radius, 4]] : [[radius * 0.5, 6], [radius, 10]];
      for (const [r, n] of rings) {
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2;
          tmpPoint.set(centre.x + Math.cos(a) * r, centre.y + Math.sin(a) * r, centre.z);
          raycaster.set(origin, tmpDir.copy(tmpPoint).sub(origin).normalize());
          const id = zoneOnRay();
          if (id) ids.add(id);
        }
      }
      return ids;
    },

    // ガンを指の位置（finger）に出し、水の当たる所（aim）へ向ける。radius は当たる範囲の半径（m）。
    // ガンは目の前（1.2〜1.4m）に置く。指で隠れないよう、握りは指から当たる所へ3分の1進んだ所、ノズルは8割進んだ所
    aimGun(fingerX, fingerY, aimX, aimY, radius) {
      const floorMode = cam.mode === 'floor';
      setPointer(aimX, aimY);
      const hit = raycaster.ray.intersectPlane(floorMode ? floorPlane : facePlane, sprayState.target);
      setPointer(fingerX + (aimX - fingerX) * 0.34, fingerY + (aimY - fingerY) * 0.34);
      sprayState.grip.copy(raycaster.ray.origin).addScaledVector(raycaster.ray.direction, 1.2);
      setPointer(fingerX + (aimX - fingerX) * 0.8, fingerY + (aimY - fingerY) * 0.8);
      sprayState.tip.copy(raycaster.ray.origin).addScaledVector(raycaster.ray.direction, 1.42);
      sprayState.on = !!hit;
      sprayState.radius = radius;
    },
    stopGun() { sprayState.on = false; },

    update(dt) {
      clock += dt;

      // 歩く
      if (moving.active) {
        moving.t = Math.min(1, moving.t + dt / moving.duration);
        player.root.position.lerpVectors(moving.from, moving.to, moving.t);
        if (moving.t >= 1) { moving.active = false; const r = moving.resolve; moving.resolve = null; if (r) r(); }
      }
      // 洗う場面では、自分の体が手前に来てタイヤを隠すので消す（水はガンの位置から出す）
      player.root.visible = !(cam.mode === 'wash' || cam.mode === 'pan' || cam.mode === 'floor') || moving.active;

      // 腕
      for (const who of ['player', 'guard']) {
        let target = ARM[poses[who]] ?? ARM.idle;
        if (poses[who] === 'forward') target += Math.sin(clock * 7) * 28;   // 手招き
        if (poses[who] === 'ok') target += Math.sin(clock * 6) * 30;        // 誘導棒を振る
        armNow[who] += (target - armNow[who]) * Math.min(1, dt * 10);
        (who === 'player' ? player : guard).armSignal.rotation.z = armNow[who] * DEG;
      }
      const driverTarget = poses.driver === 'ack' ? 1 : 0;
      armNow.driver += (driverTarget - armNow.driver) * Math.min(1, dt * 10);
      const drv = truck.driver.userData;
      drv.arm.rotation.z = (drv.armRest + (drv.armRaise - drv.armRest) * armNow.driver) * DEG;

      // カメラ
      if (cam.pan) {
        cam.pan.t += dt;
        const order = [-2.2, -1.0, 2.5];
        const i = Math.min(2, Math.floor(cam.pan.t / 2));
        const v = wheelView(order[i]);
        cam.toPos.copy(v.pos); cam.toLook.copy(v.look);
        if (cam.pan.t >= 6) { const r = cam.pan.resolve; cam.pan = null; cam.mode = 'wash'; const w = washView(); cam.toPos.copy(w.pos); cam.toLook.copy(w.look); r(); }
      }
      const k = Math.min(1, dt * 4);
      cam.pos.lerp(cam.toPos, k);
      cam.look.lerp(cam.toLook, k);
      const f = fitDistance();
      camera.position.copy(cam.look).add(cam.pos.clone().sub(cam.look).multiplyScalar(f));
      camera.lookAt(cam.look);

      // ガンと水
      gun.visible = water.visible = sprayState.on;
      if (sprayState.on) {
        const to = sprayState.target;
        // ガン：握り（指の位置）からノズルへ。握りや切り替えの取っ手が横に見える向きにそろえる
        tmpDir.copy(sprayState.tip).sub(sprayState.grip);
        const gunLen = tmpDir.length();
        tmpDir.normalize();
        tmpPoint.copy(camera.position).sub(sprayState.grip).normalize();        // 見る人のほう
        const side = tmpTip.crossVectors(tmpPoint, tmpDir).normalize();         // 画面の中での横
        const front = tmpPoint.crossVectors(tmpDir, side).normalize();
        gun.quaternion.setFromRotationMatrix(gunBasis.makeBasis(front, tmpDir, side));
        gun.position.copy(sprayState.grip);
        const s = gunLen / GUN_LENGTH;
        gun.scale.set(s * 1.6, s, s * 1.6);                                     // 細いと見えないので、太さだけ少し強調する
        // 水：ノズルの口から、当たる範囲の中の点へ向けて、筋を放射状に飛ばす
        const tip = sprayState.tip;
        const r = sprayState.radius;
        const floorMode = cam.mode === 'floor';
        tmpDir.copy(to).sub(tip);
        const len = Math.max(0.05, tmpDir.length());
        tmpDir.normalize();
        mist.position.copy(tip).add(to).multiplyScalar(0.5);
        mist.scale.set(r, len, r);
        mist.quaternion.setFromUnitVectors(UP, tmpDir);
        streakMat.opacity = 0.55 + 0.35 * Math.max(0, 1 - r / 0.5);
        for (let i = 0; i < STREAKS; i++) {
          // 1本目は真ん中。あとは角度を等分し、外まわり・中ほど・内側を交互に
          const angle = (i / STREAKS) * Math.PI * 2 + 0.25 * Math.sin(clock * 5 + i * 1.7);
          const reachOut = i === 0 ? 0 : [1, 0.55, 0.8, 0.3][i % 4];
          const du = Math.cos(angle) * r * reachOut; const dv = Math.sin(angle) * r * reachOut;
          streakEnd.copy(to);
          if (floorMode) { streakEnd.x += du; streakEnd.z += dv; } else { streakEnd.x += du; streakEnd.y += dv; }
          streakDir.copy(streakEnd).sub(tip);
          const l = streakDir.length();
          streakDir.normalize();
          streaks[i].position.copy(tip).addScaledVector(streakDir, l / 2);
          streaks[i].scale.set(1, l, 1);
          streaks[i].quaternion.setFromUnitVectors(UP, streakDir);
          // 水滴は、口から当たる所へ飛んでいく（筋ごとに時間をずらす）
          const t = (clock * 2.8 + i * 0.37) % 1;
          drops[i].position.copy(tip).addScaledVector(streakDir, l * t);
          drops[i].scale.setScalar(0.5 + t);
        }
      }
    },
  };

  camera.updateMatrixWorld();
  return api;
}
