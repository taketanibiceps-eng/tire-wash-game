// 練習で横につく先輩の、形と動き（歩く・話す・合図の見本・ガンで洗う見本）。どう動くかの決まりは senpaiwalk.js、何をするかは lesson.js。
// 形は blender/senpai.py、骨組みは senpairig.js。体の座標：+Z が正面、+X が本人の左、+Y が上
import * as THREE from '../../vendor/three.module.min.js';
import { WALK, walkStep, turnTo, elbow, legPose, legReach } from './senpaiwalk.js';
import { rigSenpai, rest, frame } from './senpairig.js';
import { headStep, sway } from './idle.js';
import { leverDeg } from './lever.js';
import { groundAt, WASHER } from './hoserule.js';

const V3 = (x, y, z) => new THREE.Vector3(x, y, z); const GUN_LENGTH = 0.62;
const SHOULDER = rest('UpperL').y; const UPPER = rest('ForeL').distanceTo(rest('UpperL')); const FORE = rest('HandL').distanceTo(rest('ForeL'));
const THIGH = rest('ThighL').y - rest('ShinL').y; const SHIN = rest('ShinL').y - rest('FootL').y; const SPLAY = 0.045;   // SPLAY：開いて作った足を、内へ寄せる角度
// ガンの中での手首の位置（blender/hands.py の手の形から）。+Y が先、+Z が上
const TRIGGER_WRIST = V3(0.0253, -0.1141, -0.0377); const LEVER_WRIST = V3(-0.0684, -0.0717, -0.089);
const REST_L = V3(0.285, 0.85, 0.05);

export function createSenpai({ model, gunParts, water }) {
  const root = new THREE.Group(); root.visible = false;
  const hose = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshLambertMaterial({ color: 0x1b1c1f })); hose.visible = false; hose.frustumCulled = false;
  const src = model && model.getObjectByName('Senpai');
  const { bones: P, set, glove } = rigSenpai(src, root);
  P.Head.rotation.order = 'YXZ'; P.Neck.rotation.order = 'YXZ'; const headY = rest('Head').y;

  // ガン：自分の持つ物と同じ形。anchor の −Z が水の飛ぶ向き
  const anchor = new THREE.Group(); const gun = new THREE.Group(); gun.rotation.x = -Math.PI / 2; anchor.add(gun); root.add(anchor);
  const lever = new THREE.Group(); lever.position.set(0, 0.385, -0.02); let leverHand = new THREE.Group();
  if (gunParts && src) {
    gun.add(gunParts.gun.clone(), gunParts.hand.clone());
    const l = gunParts.lever.clone(true); lever.add(...l.children.slice()); gun.add(lever);
    lever.traverse((o) => { if (o.name === 'LeverHand') leverHand = o; });
    leverHand.visible = true; if (leverHand.parent) leverHand.parent.visible = true;
    // 自分の手の部品に付いている、そでの切れ端は使わない（先輩は、自分の腕がある）
    gun.traverse((o) => { if (o.isMesh) { o.castShadow = true; if (o.material.name === 'RainNavy') o.visible = false; } });
  }

  let p = { x: 0, z: 0, walked: 0, moving: false }; let yaw = 0; let walk = 0; let clock = 0; let look = { yaw: 0, pitch: 0 };
  let lift = 0; let grip = 0; let aimed = 0; let mouth = 0; let blink = 2; let crouch = 0; let open = 0; let nod = 0; let level = 3;
  const gunDir = V3(0, -0.75, 0.66).normalize(); const leftAt = REST_L.clone(); const aimAt = V3(); let aiming = false;
  const m4 = new THREE.Matrix4(); const X = V3(); const Y = V3(); const Z = V3(); const q = new THREE.Quaternion(); const q2 = new THREE.Quaternion();
  const a = V3(); const b = V3(); const tip = V3(); const O = V3(0, 0, 0); const UPV = V3(0, 1, 0);
  let hoseKey = ''; const miss = { left: 0, right: 0 };     // miss：手首が、握る所に届いていない長さ

  // 腕の、作ったときの向き（まっすぐの向きと、ひじの曲がる面）の逆。いまの向きに掛けて、骨の姿勢にする
  const base = {}; const n1 = V3(); const n2 = V3();
  for (const s of ['L', 'R']) {
    const u = rest('Fore' + s).sub(rest('Upper' + s)); const f = rest('Hand' + s).sub(rest('Fore' + s)); const n = u.clone().cross(f).normalize();
    base[s] = { n, u: frame(u, n, new THREE.Quaternion()).invert(), f: frame(f, n, new THREE.Quaternion()).invert() };
  }
  const palm0 = rest('PalmL').sub(rest('HandL')).normalize(); const palmBase = frame(rest('FingersL').sub(rest('HandL')), palm0, new THREE.Quaternion()).invert();
  function arm(side, wrist, pole) {
    const S = side > 0 ? 'L' : 'R'; const up = P['Upper' + S]; const fo = P['Fore' + S]; const cl = P['Clav' + S];
    const s = root.worldToLocal(cl.localToWorld(rest('Upper' + S).sub(rest('Clav' + S))));      // 胴の傾きと肩の上がりから、肩の位置
    // 少し届かない所へは、肩を前へ出す（6cmまで）
    const far = Math.hypot(wrist.x - s.x, wrist.y - s.y, wrist.z - s.z); const push = Math.min(0.06, Math.max(0, far - (UPPER + FORE - 0.004))) / far;
    s.x += (wrist.x - s.x) * push; s.y += (wrist.y - s.y) * push; s.z += (wrist.z - s.z) * push;
    const { e, w } = elbow(s, wrist, UPPER, FORE, pole); up.position.copy(s);
    // ひじの曲がる面：ひじを張り出す向き × 肩から手首への向き
    a.set(w.x - s.x, w.y - s.y, w.z - s.z).normalize(); n1.set(pole.x, pole.y, pole.z); n1.addScaledVector(a, -n1.dot(a)).cross(a).normalize();
    frame(a.set(e.x - s.x, e.y - s.y, e.z - s.z), n1, up.quaternion).multiply(base[S].u);
    frame(a.set(w.x - e.x, w.y - e.y, w.z - e.z), n1, q2).multiply(base[S].f);
    fo.quaternion.copy(q.copy(up.quaternion).invert().multiply(q2));
    miss[side > 0 ? 'left' : 'right'] = Math.hypot(w.x - wrist.x, w.y - wrist.y, w.z - wrist.z);
    return { dir: a.clone().normalize(), q: q2 };
  }

  // ホース：握りの下から地面へ垂れ、洗浄機の口まで。動いたときだけ作り直す
  function layHose() {
    gun.updateWorldMatrix(true, false);
    const h = a.set(0, -0.078, -0.132).applyMatrix4(gun.matrixWorld).clone();
    const key = `${h.x.toFixed(2)},${h.y.toFixed(2)},${h.z.toFixed(2)}`; if (key === hoseKey) return; hoseKey = key;
    const end = V3(WASHER.x + 0.62, 0.2, WASHER.z - 0.36);
    const g = (x, z) => V3(x, groundAt(x, z) + 0.016, z);
    const back = V3(-Math.sin(yaw), 0, -Math.cos(yaw)); const d = end.clone().sub(h); d.y = 0; const len = d.length(); d.normalize();
    const pts = [h, h.clone().addScaledVector(back, 0.12).setY(h.y * 0.45), g(h.x + back.x * 0.3 + d.x * 0.3, h.z + back.z * 0.3 + d.z * 0.3)];
    const n = Math.max(2, Math.round(len / 1.6));
    for (let i = 1; i < n; i++) { const t = i / n; const w = 0.16 * Math.sin(i * 2.4) * Math.sin(Math.PI * t); pts.push(g(h.x + d.x * len * t - d.z * w, h.z + d.z * len * t + d.x * w)); }
    pts.push(end);
    // 地面にもぐらないように、細かく取り直して持ち上げる
    const fine = new THREE.CatmullRomCurve3(pts, false, 'centripetal').getPoints(12 + n * 5);
    for (const f of fine) f.y = Math.max(f.y, groundAt(f.x, f.z) + 0.016);
    hose.geometry.dispose(); hose.geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(fine), fine.length + 4, 0.0125, 6);
  }

  const api = {
    root, hose, miss,
    get pos() { return p; }, get yaw() { return yaw; }, get arrived() { return !p.moving && p.left < 0.1; },
    get lift() { return lift; },               // 左手の挙がり具合（0〜1）
    get spraying() { return aiming && aimed > 0.9; }, get level() { return level; },
    mouthAt: () => V3(p.x, groundAt(p.x, p.z) + 1.5, p.z),
    tip: () => { anchor.updateWorldMatrix(true, false); return tip.set(0, 0, -GUN_LENGTH).applyMatrix4(anchor.matrixWorld).clone(); },
    gunOrigin: () => { anchor.updateWorldMatrix(true, false); return V3().setFromMatrixPosition(anchor.matrixWorld); },
    show(on) { root.visible = !!on && !!src; hose.visible = root.visible && !!gunParts; },
    place(x, z, toward) { p = { x, z, walked: 0, moving: false, left: 0 }; yaw = Math.atan2(toward.x - x, toward.z - z); hoseKey = ''; },
    nod() { nod = 1.1; },
    // to：行き先、me：洗う係の目の位置、face：体を向ける所（null なら洗う係）、pose：'raise'｜'wave'｜'point'（point の床を指さす）｜null、
    // spray：{ at 水を当てる所, level }｜null、talk：口の開き（0〜1）
    step(dt, { to, me, face, pose, point, spray, talk = 0 }) {
      if (!root.visible) return;
      clock += dt;
      const before = { x: p.x, z: p.z };
      p = walkStep(p, to, me, dt);
      walk += ((p.moving ? 1 : 0) - walk) * (1 - Math.exp(-9 * dt));
      aiming = !!spray && !p.moving;
      const f = p.moving ? { x: p.x + (p.x - before.x) * 100, z: p.z + (p.z - before.z) * 100 } : spray ? spray.at : face || me;
      yaw = turnTo(yaw, Math.atan2(f.x - p.x, f.z - p.z) + (spray && !p.moving ? -0.95 : 0), dt);
      const legs = legPose(p.walked, walk); const s = sway(clock, 2.7); const still = 1 - walk;
      crouch += ((aiming ? 1 : 0) - crouch) * (1 - Math.exp(-4 * dt));
      // 立ち方：ふだんは少しひざをゆるめ、洗うときは足を前後に開いて腰を落とす
      const drop = (0.006 + 0.05 * crouch) * still;
      root.position.set(p.x, groundAt(p.x, p.z) + legs.bob - drop, p.z); root.rotation.set(0, yaw, s.roll * still);
      for (const [S, dz, hip, knee] of [['L', 0.03 + 0.15 * crouch, legs.hipL, legs.kneeL], ['R', -0.02 - 0.15 * crouch, legs.hipR, legs.kneeR]]) {
        const l = legReach(dz * still, drop, THIGH, SHIN); const h = l.hip + hip; const n = l.knee + knee;
        P['Thigh' + S].rotation.set(-h, 0, (S === 'L' ? -1 : 1) * SPLAY); P['Shin' + S].rotation.x = n; P['Foot' + S].rotation.x = (h - n) * (1 - 0.45 * walk);
      }
      const bend = 0.17 * crouch + 0.045 * walk + s.lean * still;          // 前かがみ
      P.Spine.rotation.x = bend * 0.55; P.Chest.rotation.x = bend * 0.45 + 0.008 * Math.sin(clock * 1.55);
      P.Spine.rotation.y = 0.06 * Math.sin((p.walked / WALK.stride) * Math.PI * 2) * walk; P.ClavL.rotation.z = 0.30 * Math.max(0, lift);
      root.updateMatrixWorld(true);

      // 顔：話すときは相手、洗うときは洗う所、合図のときは運転手を見る
      const eye = spray && !p.moving ? spray.at : pose && face ? { x: face.x, y: 1.9, z: face.z } : me;
      root.worldToLocal(a.set(eye.x, eye.y ?? 1.6, eye.z)); a.y -= headY + 0.08;
      look = headStep(look, a, dt); nod = Math.max(0, nod - dt);
      const pitch = look.pitch - bend + 0.14 * Math.sin(nod * 11) * Math.min(1, nod * 3) + 0.03 * talk;
      P.Neck.rotation.set(pitch * 0.35, look.yaw * 0.35, 0); P.Head.rotation.set(pitch * 0.65, look.yaw * 0.65, 0.03 * Math.sin(clock * 0.9) * (talk > 0 ? 1 : 0.3));
      mouth += (talk - mouth) * (1 - Math.exp(-28 * dt)); const round = 0.5 + 0.5 * Math.sin(clock * 9.1 + 1.7 * Math.sin(clock * 3.3)); set('MouthOpen', mouth * (1 - 0.45 * round)); set('MouthRound', mouth * round * 0.8);
      blink -= dt; if (blink < -0.16) blink = 1.8 + 2.6 * (0.5 + 0.5 * Math.sin(clock * 7.7)); set('Blink', blink < 0 ? 1 - Math.abs(blink + 0.08) / 0.08 : 0);

      // ガン：洗うときは構え、ほかは先を下げて持つ
      const k = 1 - Math.exp(-7 * dt);
      aimed += ((aiming ? 1 : 0) - aimed) * k;
      if (spray) { level = spray.level; aimAt.lerp(a.set(spray.at.x, spray.at.y, spray.at.z), aimed < 0.5 ? 1 : 1 - Math.exp(-6 * dt)); }
      lever.rotation.x += (leverDeg(level) * Math.PI / 180 - lever.rotation.x) * k;
      anchor.position.set(-0.27 + 0.05 * aimed, 0.87 + 0.27 * aimed, 0.16 + 0.03 * Math.sin(p.walked * 5) * walk);
      root.worldToLocal(b.copy(aimAt)).sub(anchor.position).normalize();
      gunDir.set(0.04, -0.75, 0.66).normalize().lerp(b, aimed).normalize();
      anchor.quaternion.setFromRotationMatrix(m4.lookAt(O, gunDir, UPV));
      anchor.updateMatrixWorld(true);
      gun.localToWorld(a.copy(TRIGGER_WRIST)); root.worldToLocal(a); 
      // 右ひじ：構えたときは、ガンの後ろの延長へ引く（手袋の口と腕がそろう）
      arm(-1, a.clone(), { x: -0.22 * (1 - aimed) - gunDir.x * aimed, y: -0.6 * (1 - aimed) - (gunDir.y - 0.1) * aimed, z: -0.8 * (1 - aimed) - gunDir.z * aimed });

      // 左手：下げる・レバーを握る・挙げる・手招き
      const want = pose === 'raise' || pose === 'wave' ? 1 : 0;
      lift += (want - lift) * k;
      b.copy(REST_L); b.z += 0.13 * Math.sin((p.walked / WALK.stride) * Math.PI * 2 + Math.PI) * walk;
      if (talk > 0 && !want && pose !== 'point' && !spray && !p.moving) { b.y += 0.10 + 0.03 * Math.sin(clock * 2.3); b.z += 0.12 + 0.03 * Math.sin(clock * 1.7); }
      if (pose === 'raise') b.set(0.27, SHOULDER + 0.50, 0.09);
      if (pose === 'wave') { const w = Math.sin(clock * 6.5); b.set(0.27, SHOULDER + 0.40 - 0.07 * w, 0.24 + 0.13 * w); }
      if (pose === 'point') {                              // 立つ所を、手のひらで示す
        root.worldToLocal(b.set(point.x, groundAt(point.x, point.z) + 0.3, point.z)); n2.set(rest('UpperL').x, SHOULDER, 0.05);
        b.sub(n2); if (b.z < 0.25) b.z = 0.25; b.normalize().multiplyScalar(0.47 + 0.02 * Math.sin(clock * 5)).add(n2);
      }
      if (aiming) { lever.localToWorld(b.copy(LEVER_WRIST)); root.worldToLocal(b); }
      leftAt.lerp(b, pose === 'wave' && lift > 0.8 ? 1 - Math.exp(-20 * dt) : aiming && aimed > 0.9 ? 1 : k);
      grip = aiming && aimed > 0.9 ? 1 : 0;
      leverHand.visible = grip === 1; for (const g of glove) g.visible = grip === 0; open += ((want || pose === 'point' ? 1 : 0) - open) * k; set('Relax', 1 - open);
      const l = arm(1, leftAt, lift > 0.4 ? { x: 0.6, y: 0.1, z: 0.6 } : { x: 0.35, y: -0.4, z: -0.9 });
      // 手のひら：ふだんは体のほう、合図のときは運転手（正面）へ向ける。指は腕の先へ
      n2.set(-0.95, 0, -0.3).lerp(a.set(0, 0, 1), lift).normalize();
      frame(l.dir, n2, P.HandL.quaternion).multiply(palmBase).premultiply(q.copy(l.q).invert());
      if (hose.visible) layHose();
      if (!aiming || aimed < 0.9) water.hide();
    },
  };
  return api;
}
