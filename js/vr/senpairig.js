// 先輩の骨組み。blender/senpai.py の形（布ごと曲がる）に、動かしやすい向きの骨を付け直す。
// どの骨も、作ったときの姿（REST）で向きが0。腕だけは体（根）に直接つながっていて、肩の位置を毎コマ決める。
import * as THREE from '../../vendor/three.module.min.js';
import { REST } from './senpaiwalk.js';

const CHAIN = { Body: null, Spine: 'Body', Chest: 'Spine', Neck: 'Chest', Head: 'Neck', ClavL: 'Chest', ClavR: 'Chest', UpperL: null, UpperR: null, ForeL: 'UpperL', ForeR: 'UpperR', HandL: 'ForeL', HandR: 'ForeR',
  ThighL: 'Body', ThighR: 'Body', ShinL: 'ThighL', ShinR: 'ThighR', FootL: 'ShinL', FootR: 'ShinR' };
export const rest = (n) => new THREE.Vector3(...REST[n]);

export function rigSenpai(model, root) {
  const bones = {}; for (const n of Object.keys(CHAIN)) { bones[n] = new THREE.Bone(); bones[n].name = 'Senpai_' + n; }
  for (const [n, up] of Object.entries(CHAIN)) { bones[n].position.copy(rest(n)); if (up) { bones[n].position.sub(rest(up)); bones[up].add(bones[n]); } else root.add(bones[n]); }
  const meshes = []; if (model) model.traverse((o) => { if (o.isSkinnedMesh) meshes.push(o); });
  for (const m of meshes) {
    const list = m.skeleton.bones.map((b) => bones[b.name] || bones.HandL);     // 重みの無い印（PalmL など）は、どれでもよい
    const inv = m.skeleton.bones.map((b) => new THREE.Matrix4().makeTranslation(...(REST[b.name] || REST.HandL).map((v) => -v)));
    root.add(m); m.position.set(0, 0, 0); m.quaternion.identity(); m.scale.set(1, 1, 1);
    m.bind(new THREE.Skeleton(list, inv), new THREE.Matrix4()); m.frustumCulled = false;
  }
  const morph = (name) => meshes.filter((m) => m.morphTargetDictionary && name in m.morphTargetDictionary).map((m) => [m.morphTargetInfluences, m.morphTargetDictionary[name]]);
  const shapes = Object.fromEntries(['MouthOpen', 'MouthRound', 'Blink', 'Relax'].map((n) => [n, morph(n)]));
  return { bones, meshes, set: (name, v) => shapes[name].forEach(([a, i]) => { a[i] = v; }), glove: meshes.filter((m) => m.name === 'Senpai_Glove') };
}

// 2本の向き（まっすぐの向き d と、曲がる面の向き n）から、姿勢を作る
const X = new THREE.Vector3(); const Y = new THREE.Vector3(); const Z = new THREE.Vector3(); const M = new THREE.Matrix4();
export function frame(d, n, out) {
  Y.copy(d).normalize(); X.copy(n).addScaledVector(Y, -n.dot(Y)).normalize(); Z.crossVectors(X, Y);
  return out.setFromRotationMatrix(M.makeBasis(X, Y, Z));
}
