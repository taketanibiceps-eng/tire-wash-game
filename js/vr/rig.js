// 自分の体と手。VRゴーグル（頭と両手のコントローラー）か、パソコン（マウスとキー）の入力を、
// 同じ形（歩く向き・向きを変える・引き金・ガンの切り替え）にそろえて返す。進行の判断はしない。

import * as THREE from '../../vendor/three.module.min.js';
import { levelFromTilt } from './lever.js';
import { createPoseGate } from './follow.js';

const DEAD = 0.15;        // スティックの遊び
const MOUSE = 0.0022;     // マウスの速さ（ラジアン/点）
const SPIN = 1.6;         // Q・E キーで回る速さ（ラジアン/秒）
const DEG = Math.PI / 180;

export function createRig(view, canvas) {
  const { renderer, camera, rig, gunAnchor } = view;
  let mode = 'none';                 // none / xr / desktop
  let session = null;
  let yaw = 0; let pitch = 0;        // パソコン：体の向きと、見上げ・見下ろし
  const keys = new Set();
  let mouseDown = false;
  let nozzleSet = null; let wheelStep = 0;
  let tiltLevel = null;              // VR：左手の傾きで決めた、ガンの段
  const poseGate = createPoseGate(); // VR：頭の位置が届いているか
  let lastT = performance.now();
  let onExit = () => {};
  const v = new THREE.Vector3(); const q = new THREE.Quaternion(); const e = new THREE.Euler(0, 0, 0, 'YXZ');

  // 確認用：入力を外から入れる（パソコンの操作のかわり）
  const auto = { move: null, lookAt: null, trigger: false };

  // 両手のコントローラー。ray＝指す向き、grip＝握っている所
  const hands = [0, 1].map((i) => {
    const h = { ray: renderer.xr.getController(i), grip: renderer.xr.getControllerGrip(i), side: null };
    rig.add(h.ray, h.grip);
    h.ray.addEventListener('connected', (ev) => { h.side = ev.data.handedness; attach(); });
    h.ray.addEventListener('disconnected', () => { h.side = null; attach(); });
    return h;
  });
  const hand = (side) => hands.find((h) => h.side === side) || null;

  // ガンを、手（VR）か目の前（パソコン）に付ける
  function attach() {
    if (mode === 'xr') {
      const r = hand('right');
      if (r) { r.ray.add(gunAnchor); gunAnchor.position.set(0, 0, 0); gunAnchor.rotation.set(0, 0, 0); }
      gunAnchor.visible = !!r;
    } else {
      camera.add(gunAnchor);
      gunAnchor.position.set(0.22, -0.2, -0.3); gunAnchor.rotation.set(0.05, 0.1, 0);
      gunAnchor.visible = mode === 'desktop';
    }
  }

  // 頭の位置（足もとの面）と、頭の向き（水平）
  function headPos() { return camera.getWorldPosition(v).clone(); }
  function headDir() { return camera.getWorldDirection(new THREE.Vector3()); }
  // rig の中での、頭の向き（ラジアン）
  function localYaw() { return e.setFromQuaternion(camera.quaternion, 'YXZ').y; }
  // rig の向きを θ にしたとき、頭の位置が (x, z) に来るよう rig を置く
  function putHead(x, z, theta) {
    const lx = camera.position.x; const lz = camera.position.z;
    rig.rotation.y = theta;
    rig.position.x = x - (lx * Math.cos(theta) + lz * Math.sin(theta));
    rig.position.z = z - (-lx * Math.sin(theta) + lz * Math.cos(theta));
    rig.updateMatrixWorld(true);
  }

  const api = {
    get mode() { return mode; },
    get vr() { return mode === 'xr'; },
    auto,
    hands,
    onExit(fn) { onExit = fn; },

    async startXR() {
      session = await navigator.xr.requestSession('immersive-vr', { optionalFeatures: ['local-floor', 'bounded-floor'] });
      mode = 'xr';
      poseGate.reset();
      camera.rotation.set(0, 0, 0);
      rig.rotation.y = yaw;
      session.addEventListener('end', () => {
        session = null; mode = 'none';
        camera.position.set(0, view.EYE, 0); camera.rotation.set(0, 0, 0);
        yaw = rig.rotation.y; pitch = 0;
        attach();
        onExit();
      });
      await renderer.xr.setSession(session);
      attach();
    },

    startDesktop() {
      mode = 'desktop';
      camera.position.set(0, view.EYE, 0);
      attach();
      view.setDesktop(true);
    },

    // 終わり：VRを閉じて（パソコンでは操作をやめて）、入口のページへ戻る
    async leave() {
      if (session) { await session.end(); return; }
      if (mode !== 'desktop') return;
      mode = 'none'; attach(); view.setDesktop(false);
      if (document.pointerLockElement) document.exitPointerLock();
      onExit();
    },

    lockPointer() {
      if (mode !== 'desktop' || document.pointerLockElement === canvas) return;
      try { const p = canvas.requestPointerLock(); if (p && p.catch) p.catch(() => {}); } catch { /* 画面なしのブラウザでは使えない */ }
    },

    head: () => ({ pos: headPos(), dir: headDir() }),

    // VR：頭の位置が届くまで待つ（届かない機器でも、ms たったら進む）
    get posed() { return poseGate.ready; },
    whenPosed(ms) {
      return new Promise((resolve) => {
        const t0 = performance.now();
        const tick = () => { if (poseGate.ready || mode !== 'xr' || performance.now() - t0 > ms) resolve(poseGate.ready); else setTimeout(tick, 50); };
        tick();
      });
    },

    // 指す線・水の出る線。VR：右手。パソコン：画面の真ん中
    aim() {
      const r = mode === 'xr' ? hand('right') : null;
      if (r) {
        r.ray.updateWorldMatrix(true, false);
        const origin = new THREE.Vector3().setFromMatrixPosition(r.ray.matrixWorld);
        const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(r.ray.getWorldQuaternion(q)).normalize();
        return { origin, dir, hand: true };
      }
      return { origin: headPos(), dir: headDir(), hand: false };
    },

    // 左手のようす。VRで左手が見つかっているときだけ。無ければ null
    //   dy：手の高さ − 目の高さ（m）、horiz：頭からの水平の距離（m）、
    //   pos：手の位置（歩いても向きを変えても変わらない、体のまわりの座標）、pitchDeg：手の傾き（度）
    leftHand() {
      const l = mode === 'xr' ? hand('left') : null;
      if (!l || !l.grip.visible) return null;
      const g = l.grip.position; const c = camera.position;
      return { dy: g.y - c.y, horiz: Math.hypot(g.x - c.x, g.z - c.z), pos: { x: g.x, y: g.y, z: g.z }, pitchDeg: api.leftTiltDeg() ?? 0 };
    },

    // 左手の傾き（度）。0＝まっすぐ（手の向きが水平）、マイナス＝前へ倒す、プラス＝後ろへ倒す。左手が見つからなければ null
    leftTiltDeg() {
      const l = mode === 'xr' ? hand('left') : null;
      if (!l || !l.ray.visible) return null;
      l.ray.updateWorldMatrix(true, false);
      const d = new THREE.Vector3(0, 0, -1).applyQuaternion(l.ray.getWorldQuaternion(q));
      return Math.asin(Math.max(-1, Math.min(1, d.y))) / DEG;
    },

    // ガンの口の位置
    tip(length) {
      gunAnchor.updateWorldMatrix(true, false);
      return new THREE.Vector3(0, 0, -length).applyMatrix4(gunAnchor.matrixWorld);
    },

    // 頭を (x, z) に置き、yawDeg の向き（0＝−z、90＝−x）を向かせる
    place(x, z, yawDeg) {
      const want = yawDeg * DEG;
      if (mode === 'xr') putHead(x, z, want - localYaw());
      else { yaw = want; pitch = 0; camera.rotation.set(0, 0, 0); putHead(x, z, yaw); }
    },

    // 頭を (dx, dz) だけ動かす
    shift(dx, dz) { rig.position.x += dx; rig.position.z += dz; },

    // その場で向きを変える（頭の位置は動かさない）
    turnBy(deg) {
      const p = headPos();
      if (mode !== 'xr') yaw += deg * DEG;
      putHead(p.x, p.z, rig.rotation.y + deg * DEG);
    },

    // 1コマぶんの入力。戻り：{ moveX, moveZ（歩く向き。長さ0〜1）, turnStick（右スティックの左右。−1〜1）, trigger, nozzleStep, nozzleSet }
    update() {
      const out = { moveX: 0, moveZ: 0, turnStick: 0, trigger: false, nozzleStep: 0, nozzleSet: null, buttonA: false };
      let fwd = 0; let strafe = 0;

      if (mode === 'xr' && session) {
        let hasPose = false;
        try { const f = renderer.xr.getFrame(); const ref = renderer.xr.getReferenceSpace(); hasPose = !!(f && ref && f.getViewerPose(ref)); } catch { hasPose = false; }
        poseGate.step(hasPose);
        for (const src of session.inputSources) {
          const pad = src.gamepad;
          if (!pad) continue;
          const stick = pad.axes.length >= 4 ? [pad.axes[2], pad.axes[3]] : [pad.axes[0] || 0, pad.axes[1] || 0];
          const pressed = (i) => !!(pad.buttons[i] && (pad.buttons[i].pressed || pad.buttons[i].value > 0.5));
          if (src.handedness === 'left') {
            if (Math.abs(stick[0]) > DEAD) strafe = stick[0];
            if (Math.abs(stick[1]) > DEAD) fwd = -stick[1];
          } else if (src.handedness === 'right') {
            out.trigger = pressed(0);
            out.buttonA = pressed(4);           // 練習を飛ばす（長押し）
            // 向きを変える：左右へ倒している間、滑らかに回る（速さは turn.js）
            out.turnStick = stick[0];
          }
        }
        // ガンの切り替え：左手（バーを握る手）を前に倒すと直射、後ろに倒すと拡散、まっすぐで中間
        const tilt = api.leftTiltDeg();
        if (tilt !== null) { tiltLevel = levelFromTilt(tilt, tiltLevel); out.nozzleSet = tiltLevel; }
      } else if (mode === 'desktop') {
        if (auto.lookAt) {
          const p = headPos();
          const dx = auto.lookAt.x - p.x; const dy = auto.lookAt.y - p.y; const dz = auto.lookAt.z - p.z;
          yaw = Math.atan2(-dx, -dz);
          pitch = Math.atan2(dy, Math.hypot(dx, dz));
        }
        // Q・E キーでも向きを変えられる（マウスが使いにくいとき）
        const now = performance.now(); const dtKey = Math.min(0.1, (now - lastT) / 1000); lastT = now;
        const spin = (keys.has('KeyQ') ? 1 : 0) - (keys.has('KeyE') ? 1 : 0);
        if (spin && !auto.lookAt) yaw += spin * SPIN * dtKey;
        rig.rotation.y = yaw;
        camera.rotation.set(pitch, 0, 0);
        fwd = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
        strafe = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
        out.trigger = mouseDown || auto.trigger;
        out.nozzleSet = nozzleSet; nozzleSet = null;
        out.nozzleStep = wheelStep; wheelStep = 0;
      }

      // 歩く向きは、頭の向いているほうを前とする
      if (fwd || strafe) {
        const d = headDir(); d.y = 0;
        if (d.lengthSq() > 1e-6) {
          d.normalize();
          let mx = d.x * fwd - d.z * strafe;
          let mz = d.z * fwd + d.x * strafe;
          const len = Math.hypot(mx, mz);
          if (len > 1) { mx /= len; mz /= len; }
          out.moveX = mx; out.moveZ = mz;
        }
      }
      if (mode === 'desktop' && auto.move) { out.moveX = auto.move.x; out.moveZ = auto.move.z; }

      return out;
    },
  };

  // パソコンの入力
  window.addEventListener('keydown', (ev) => {
    keys.add(ev.code);
    if (ev.key >= '1' && ev.key <= '5') nozzleSet = Number(ev.key);
  });
  window.addEventListener('keyup', (ev) => keys.delete(ev.code));
  window.addEventListener('blur', () => { keys.clear(); mouseDown = false; });
  canvas.addEventListener('mousedown', (ev) => {
    if (mode !== 'desktop' || ev.button !== 0) return;
    // マウスを取り込む最初のクリックは、操作に数えない
    if (document.pointerLockElement !== canvas && !auto.lookAt) { api.lockPointer(); return; }
    mouseDown = true;
  });
  window.addEventListener('mouseup', () => { mouseDown = false; });
  window.addEventListener('mousemove', (ev) => {
    if (mode !== 'desktop' || document.pointerLockElement !== canvas) return;
    yaw -= ev.movementX * MOUSE;
    pitch = Math.max(-1.45, Math.min(1.45, pitch - ev.movementY * MOUSE));
  });
  canvas.addEventListener('wheel', (ev) => { if (mode === 'desktop') wheelStep = ev.deltaY > 0 ? 1 : -1; }, { passive: true });

  attach();
  return api;
}
