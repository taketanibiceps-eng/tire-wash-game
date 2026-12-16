// 部品の材質の名前を見て、布・軍手・肌などの質感を付ける（VR版の手と人）。
// 部品の貼り方は 1 = 1m（blender/handshape.py の cube_uv）
import * as THREE from '../vendor/three.module.min.js';
import { clothSet, knitSet } from './realtex.js';

const KNIT = { set: knitSet, size: 0.045, bump: 0.9 };
const CLOTH = { set: clothSet, size: 0.05, bump: 0.5 };
const LOOK = {
  Glove: KNIT, GloveCuff: KNIT, GloveWhite: { ...KNIT, size: 0.03, bump: 0.5 },
  SleeveNavy: CLOTH, UniformNavy: CLOTH, JacketGrey: CLOTH, DriverTrousers: CLOTH, Trousers: CLOTH, ShirtBlue: CLOTH,
  VestHiVis: { ...CLOTH, size: 0.07, bump: 0.6, lift: 1.5 },
};

export function dress(root) {
  const made = new Map();
  root.traverse((o) => {
    if (!o.isMesh) return;
    const src = o.material;
    const look = LOOK[src.name];
    // 布は、つやのない軽い材質にする（つやの計算をしないぶん、Quest でも軽い）
    if (!look || !o.geometry.attributes.uv) return;
    const key = src.name + (src.vertexColors ? '+c' : '');
    if (!made.has(key)) {
      const maps = {};
      for (const [k, t] of Object.entries(look.set())) {
        if (k === 'roughnessMap') continue;
        const c = t.clone(); c.repeat.set(1 / look.size, 1 / look.size); c.needsUpdate = true; maps[k] = c;
      }
      const m = new THREE.MeshLambertMaterial({ color: src.color.clone().multiplyScalar(look.lift || 1.3), ...maps, vertexColors: src.vertexColors });
      m.normalScale.set(look.bump, look.bump); m.name = src.name;
      made.set(key, m);
    }
    o.material = made.get(key);
  });
  return root;
}
