// ガンの口から出る水の絵。口から当たる範囲へ向けて、放射状に広がる筋と水滴。
import * as THREE from '../../vendor/three.module.min.js';

const STREAKS = 18;
const UP = new THREE.Vector3(0, 1, 0);

export function createWater() {
  const group = new THREE.Group(); group.visible = false;
  const streakMat = new THREE.MeshBasicMaterial({ color: 0xf2fbff, transparent: true, opacity: 0.8, depthWrite: false });
  const streakGeo = new THREE.CylinderGeometry(0.022, 0.004, 1, 5);
  const dropGeo = new THREE.SphereGeometry(0.035, 6, 4);
  const dropMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95 });
  const mist = new THREE.Mesh(
    new THREE.CylinderGeometry(1, 0.02, 1, 18, 1, true),
    new THREE.MeshBasicMaterial({ color: 0xe8f6ff, transparent: true, opacity: 0.1, side: THREE.DoubleSide, depthWrite: false }));
  group.add(mist);
  const streaks = []; const drops = [];
  for (let i = 0; i < STREAKS; i++) {
    const line = new THREE.Mesh(streakGeo, streakMat); const drop = new THREE.Mesh(dropGeo, dropMat);
    streaks.push(line); drops.push(drop); group.add(line, drop);
  }
  const tip = new THREE.Vector3(); const to = new THREE.Vector3(); let r = 0.1; let on = false; let clock = 0;
  const v = new THREE.Vector3(); const side = new THREE.Vector3(); const u = new THREE.Vector3(); const w = new THREE.Vector3();
  const end = new THREE.Vector3(); const dir = new THREE.Vector3();

  return {
    group,
    get on() { return on; },
    show(from, target, radius) { on = true; tip.copy(from); to.copy(target); r = radius; },
    hide() { on = false; },
    update(dt) {
      clock += dt; group.visible = on;
      if (!on) return;
      v.copy(to).sub(tip); const len = Math.max(0.05, v.length()); v.normalize();
      u.crossVectors(v, Math.abs(v.y) > 0.95 ? side.set(1, 0, 0) : UP).normalize(); w.crossVectors(v, u).normalize();
      mist.position.copy(tip).add(to).multiplyScalar(0.5); mist.scale.set(r, len, r); mist.quaternion.setFromUnitVectors(UP, v);
      streakMat.opacity = 0.55 + 0.35 * Math.max(0, 1 - r / 0.5);
      for (let i = 0; i < STREAKS; i++) {
        const angle = (i / STREAKS) * Math.PI * 2 + 0.25 * Math.sin(clock * 5 + i * 1.7);
        const out = i === 0 ? 0 : [1, 0.55, 0.8, 0.3][i % 4];
        end.copy(to).addScaledVector(u, Math.cos(angle) * r * out).addScaledVector(w, Math.sin(angle) * r * out);
        dir.copy(end).sub(tip); const l = dir.length(); dir.normalize();
        streaks[i].position.copy(tip).addScaledVector(dir, l / 2); streaks[i].scale.set(1, l, 1); streaks[i].quaternion.setFromUnitVectors(UP, dir);
        const t = (clock * 2.8 + i * 0.37) % 1;
        drops[i].position.copy(tip).addScaledVector(dir, l * t); drops[i].scale.setScalar(0.5 + t);
      }
    },
  };
}
