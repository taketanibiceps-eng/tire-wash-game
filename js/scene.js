// 3Dの場面。配置・カメラ・描画だけを受け持ち、進行の判断はしない。

import * as THREE from '../vendor/three.module.min.js';
import { FLOOR } from './floor.js';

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

  // 水（ガンから指の位置へ）
  const jet = new THREE.Mesh(
    new THREE.CylinderGeometry(0.035, 0.012, 1, 6),
    new THREE.MeshBasicMaterial({ color: 0xdff3ff, transparent: true, opacity: 0.85 }));
  jet.visible = false;
  const splash = new THREE.Group();
  for (let i = 0; i < 8; i++) {
    splash.add(new THREE.Mesh(new THREE.SphereGeometry(0.035, 6, 4),
      new THREE.MeshBasicMaterial({ color: 0xeef9ff, transparent: true, opacity: 0.9 })));
  }
  splash.visible = false;
  scene.add(jet, splash);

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
    return { pos: new THREE.Vector3(cx, 4.7, FLOOR.z0 - 4.9), look: new THREE.Vector3(cx, 0, 0.1) };
  }
  function washView() {
    return { pos: new THREE.Vector3(truckX + 0.15, 1.15, 5.9), look: new THREE.Vector3(truckX + 0.15, 0.8, WHEEL_FACE_Z) };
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

  const moving = { active: false, from: new THREE.Vector3(), to: new THREE.Vector3(), t: 0, resolve: null };
  const poses = { player: 'idle', driver: 'idle', guard: 'idle' };
  const armNow = { player: ARM.idle, guard: ARM.idle, driver: 0 };
  const sprayState = { on: false, target: new THREE.Vector3() };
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
      const hit = raycaster.intersectObjects(mudList, true).find((h) => {
        let o = h.object;
        while (o && !o.userData.zoneId) o = o.parent;
        return o && o.visible;
      });
      if (!hit) return null;
      let o = hit.object;
      while (o && !o.userData.zoneId) o = o.parent;
      return o.userData.zoneId;
    },

    sprayAt(clientX, clientY, on) {
      sprayState.on = on;
      if (!on) return;
      setPointer(clientX, clientY);
      raycaster.ray.intersectPlane(cam.mode === 'floor' ? floorPlane : facePlane, sprayState.target);
    },

    update(dt) {
      clock += dt;

      // 歩く
      if (moving.active) {
        moving.t = Math.min(1, moving.t + dt / 1.0);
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

      // 水
      jet.visible = splash.visible = sprayState.on;
      if (sprayState.on) {
        const from = new THREE.Vector3(0.12, -0.42, -1.2).applyMatrix4(camera.matrixWorld); // 画面の下中央あたり
        const to = sprayState.target;
        const len = from.distanceTo(to);
        jet.position.copy(from).add(to).multiplyScalar(0.5);
        jet.scale.set(1, len, 1);
        jet.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.clone().sub(from).normalize());
        splash.position.copy(to);
        splash.children.forEach((s, i) => {
          const a = clock * 9 + i * 0.8;
          const r = 0.08 + ((clock * 2.3 + i * 0.37) % 1) * 0.22;
          s.position.set(Math.cos(a) * r, Math.sin(a) * r, 0.05);
        });
      }
    },
  };

  camera.updateMatrixWorld();
  return api;
}
