// 部品の材質の名前を見て、布・手袋・カッパなどの質感を付ける（VR版の手と人）。
// 部品の貼り方は 1 = 1m（blender/handshape.py の cube_uv）
import * as THREE from '../vendor/three.module.min.js';
import { clothSet, knitSet, rainSet, rubberSet } from './realtex.js';

const KNIT = { set: knitSet, size: 0.045, bump: 0.9 };
const CLOTH = { set: clothSet, size: 0.05, bump: 0.5 };
export const LOOK = {
  GloveBlue: { set: rubberSet, size: 0.045, bump: 0.22, lift: 1, shine: 0.13, gloss: 18 },   // 洗う人：厚手の青いゴム手袋
  RainNavy: { set: rainSet, size: 0.26, bump: 0.5, lift: 1, shine: 0.07, gloss: 10 },        // 洗う人：紺のカッパ
  GloveWhite: { ...KNIT, size: 0.03, bump: 0.5 },
  UniformNavy: CLOTH, JacketGrey: CLOTH, DriverTrousers: CLOTH, Trousers: CLOTH, ShirtBlue: CLOTH,
  VestHiVis: { ...CLOTH, size: 0.07, bump: 0.6, lift: 1.5 },
};

export function dress(root) {
  const made = new Map();
  root.traverse((o) => {
    if (!o.isMesh) return;
    const src = o.material;
    const look = LOOK[src.name];
    // 布は、つやのない軽い材質にする（つやの計算をしないぶん、Quest でも軽い）。ゴムとカッパだけ、軽いつやを付ける
    if (!look || !o.geometry.attributes.uv) return;
    const key = src.name + (src.vertexColors ? '+c' : '');
    if (!made.has(key)) {
      const maps = {};
      for (const [k, t] of Object.entries(look.set())) {
        if (k === 'roughnessMap') continue;
        const c = t.clone(); c.repeat.set(1 / look.size, 1 / look.size); c.needsUpdate = true; maps[k] = c;
      }
      const base = { color: src.color.clone().multiplyScalar(look.lift || 1.3), ...maps, vertexColors: src.vertexColors };
      const m = look.shine
        ? new THREE.MeshPhongMaterial({ ...base, specular: new THREE.Color().setScalar(look.shine), shininess: look.gloss })
        : new THREE.MeshLambertMaterial(base);
      m.normalScale.set(look.bump, look.bump); m.name = src.name;
      made.set(key, m);
    }
    o.material = made.get(key);
  });
  return root;
}
