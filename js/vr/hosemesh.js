// ホースの絵。rope.js の粒をなめらかにつないで、1本の管にする（描く回数は1回）。
import * as THREE from '../../vendor/three.module.min.js';
import { HOSE } from './hoserule.js';

const SIDES = 7;
const SUB = 2;        // 粒と粒の間を、いくつに割るか

export function createHoseMesh(rope) {
  const rings = (rope.n - 1) * SUB + 1; const count = rings * (SIDES + 1);
  const pos = new Float32Array(count * 3); const nor = new Float32Array(count * 3); const index = [];
  for (let i = 0; i < rings - 1; i++) {
    for (let k = 0; k < SIDES; k++) {
      const a = i * (SIDES + 1) + k; const b = a + SIDES + 1;
      index.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setIndex(index);
  const mesh = new THREE.Mesh(geo, new THREE.MeshPhongMaterial({ color: 0x1d1e20, specular: 0x3a3c3f, shininess: 26 }));
  mesh.frustumCulled = false; mesh.castShadow = true; mesh.receiveShadow = true;

  const cos = []; const sin = [];
  for (let k = 0; k <= SIDES; k++) { cos.push(Math.cos((k / SIDES) * Math.PI * 2)); sin.push(Math.sin((k / SIDES) * Math.PI * 2)); }
  const P = [rope.x, rope.y, rope.z]; const c = [0, 0, 0]; const d = [0, 0, 0];

  function update() {
    let nx = 0; let ny = 1; let nz = 0; let o = 0;
    for (let i = 0; i < rings; i++) {
      const a = Math.min(rope.n - 2, Math.floor(i / SUB)); const t = i / SUB - a;
      const i0 = Math.max(0, a - 1); const i3 = Math.min(rope.n - 1, a + 2);
      for (let m = 0; m < 3; m++) {                     // なめらかな曲線（となりの粒の向きに合わせる）
        const q = P[m]; const p1 = q[a]; const p2 = q[a + 1]; const m1 = (p2 - q[i0]) / 2; const m2 = (q[i3] - p1) / 2;
        const t2 = t * t; const t3 = t2 * t;
        c[m] = (2 * t3 - 3 * t2 + 1) * p1 + (t3 - 2 * t2 + t) * m1 + (3 * t2 - 2 * t3) * p2 + (t3 - t2) * m2;
        d[m] = (6 * t2 - 6 * t) * p1 + (3 * t2 - 4 * t + 1) * m1 + (6 * t - 6 * t2) * p2 + (3 * t2 - 2 * t) * m2;
      }
      const l = Math.hypot(d[0], d[1], d[2]) || 1; const tx = d[0] / l; const ty = d[1] / l; const tz = d[2] / l;
      let dot = nx * tx + ny * ty + nz * tz;            // 前の輪の向きを引き継ぐ（管がねじれないように）
      let ax = nx - tx * dot; let ay = ny - ty * dot; let az = nz - tz * dot; let al = Math.hypot(ax, ay, az);
      if (al < 1e-4) { dot = tx; ax = 1 - tx * dot; ay = -ty * dot; az = -tz * dot; al = Math.hypot(ax, ay, az) || 1; }
      nx = ax / al; ny = ay / al; nz = az / al;
      const bx = ty * nz - tz * ny; const by = tz * nx - tx * nz; const bz = tx * ny - ty * nx;
      for (let k = 0; k <= SIDES; k++) {
        const ux = nx * cos[k] + bx * sin[k]; const uy = ny * cos[k] + by * sin[k]; const uz = nz * cos[k] + bz * sin[k];
        nor[o] = ux; nor[o + 1] = uy; nor[o + 2] = uz;
        pos[o] = c[0] + ux * HOSE.r; pos[o + 1] = c[1] + uy * HOSE.r; pos[o + 2] = c[2] + uz * HOSE.r;
        o += 3;
      }
    }
    geo.attributes.position.needsUpdate = true; geo.attributes.normal.needsUpdate = true;
  }
  return { mesh, update };
}
