// 泥の立体を、画面の部品にする（VR版）。形は mudshape.js、模様は realtex.js。
// タイヤ1本ぶんの泥を1つの部品にまとめ、区画ごとの量だけを渡して伸び縮みさせる（描く回数を減らす）。

import * as THREE from '../vendor/three.module.min.js';
import { wheelMud, houseMud, mudNormals, MUD_MAX } from './mudshape.js';
import { mudSet } from './realtex.js';

const MAX_ZONES = 14;

// 量（0〜。1が標準、ほかから流れてくると1を超える）に合わせて、厚みを変え、うすい所からはがれて見せる
export function mudMaterial() {
  const { map, normalMap } = mudSet();
  const uAmt = { value: new Float32Array(MAX_ZONES) };
  const m = new THREE.MeshStandardMaterial({ map, normalMap, roughness: 0.9, metalness: 0, side: THREE.FrontSide, alphaToCoverage: true });
  m.normalScale.set(0.9, 0.9);
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uAmt = uAmt;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
attribute vec3 mudOffset; attribute vec3 mudZone; uniform float uAmt[${MAX_ZONES}]; varying vec2 vMud;`)
      .replace('#include <begin_vertex>', `
float own = uAmt[int(mudZone.x + 0.5)];
float amt = mix(own, min(own, uAmt[int(mudZone.y + 0.5)]), mudZone.z);
float lump = length(mudOffset) / ${MUD_MAX.toFixed(3)};
vMud = vec2(own > 0.0 ? amt : 0.0, lump);
vec3 transformed = own > 0.0 ? position + mudOffset * (0.2 + 0.8 * min(amt, 1.0) + 0.22 * clamp(amt - 1.0, 0.0, 2.0)) : vec3(0.0);`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vMud; float mudWet;')
      .replace('#include <map_fragment>', `
vec4 mud = texture2D(map, vMapUv);
float a = min(vMud.x, 1.0);
float th = mix(1.02, 0.30, pow(a, 0.45)) - 0.5 * clamp(vMud.x - 1.0, 0.0, 1.0);
float keep = smoothstep(th - 0.06, th + 0.06, mud.a * 0.72 + min(vMud.y * 1.3, 0.62));
mudWet = smoothstep(0.02, 0.2, abs(vMud.x - 1.0));
vec3 c = mud.rgb * (0.78 + 0.5 * smoothstep(0.1, 0.5, vMud.y));
c *= mix(1.0, 0.52, mudWet);
// はがれた所にも、泥水のうすい膜を残す（少しでも残っていれば、残っていると分かるように）
c = mix(mud.rgb * 0.62, c, smoothstep(0.2, 0.6, keep));
keep = max(keep, 0.30 * smoothstep(0.0, 0.04, a));
if (keep < 0.12) discard;
diffuseColor = vec4(c, keep);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(0.94, 0.34 + 0.25 * mud.a, mudWet);');
  };
  m.customProgramCacheKey = () => 'mud3d';
  m.userData.amounts = uAmt.value;
  return m;
}

function geometryOf(m) {
  const g = new THREE.BufferGeometry();
  const zone = new Float32Array(m.zone.length * 3);
  for (let i = 0; i < m.zone.length; i++) { zone[i * 3] = m.zone[i]; zone[i * 3 + 1] = m.near[i]; zone[i * 3 + 2] = m.nearW[i]; }
  g.setAttribute('position', new THREE.Float32BufferAttribute(m.base, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(mudNormals(m), 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(m.uv, 2));
  g.setAttribute('mudOffset', new THREE.Float32BufferAttribute(m.offset, 3));
  g.setAttribute('mudZone', new THREE.BufferAttribute(zone, 3));
  g.setIndex(m.index);
  return g;
}

const shapes = new Map();
function shape(key, make) { if (!shapes.has(key)) shapes.set(key, make()); return shapes.get(key); }

function skin(geometry) {
  const mesh = new THREE.Mesh(geometry, mudMaterial());
  mesh.receiveShadow = true;
  mesh.userData.mudSkin = true;
  mesh.userData.amounts = mesh.material.userData.amounts;
  return mesh;
}
export const wheelSkin = (kind, far, seed) => skin(shape(`w${kind}${far}${seed}`, () => geometryOf(wheelMud(kind, { far, seed }))));
export const houseSkin = (far, seed) => skin(shape(`h${far}${seed}`, () => geometryOf(houseMud({ far, seed }))));

// 水の当たりを調べる、粗い形（描かない）。区画ごとに1つ
const unseen = new THREE.MeshBasicMaterial({ visible: false, side: THREE.DoubleSide });
function probeOf(m, zone, id) {
  const pos = []; const map = new Map(); const index = [];
  for (let i = 0; i < m.index.length; i += 3) {
    if (m.zone[m.index[i]] !== zone) continue;
    for (let k = 0; k < 3; k++) {
      const v = m.index[i + k];
      if (!map.has(v)) { map.set(v, pos.length / 3); for (let c = 0; c < 3; c++) pos.push(m.base[v * 3 + c] + m.offset[v * 3 + c]); }
      index.push(map.get(v));
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(index);
  const mesh = new THREE.Mesh(g, unseen);
  mesh.userData.zoneId = id;
  return mesh;
}
export function wheelProbe(kind, far, zone, id) {
  return probeOf(shape(`p${kind}${far}`, () => wheelMud(kind, { far, segs: 2, rows: 0.4, plain: true })), zone, id);
}
export function houseProbe(far, id) { return probeOf(shape(`ph${far}`, () => houseMud({ far, plain: true })), 0, id); }

// 床の泥の層。cells：マスごとの濃さの絵。泥の模様の、高い所から見えてくる。濡れているので、つやを出す
export function floorMudMaterial(cells, width, depth) {
  const { map, normalMap } = mudSet();
  const normal = normalMap.clone(); normal.repeat.set(width / 0.9, depth / 0.9); normal.needsUpdate = true;
  const m = new THREE.MeshStandardMaterial({ map: cells, normalMap: normal, roughness: 0.4, transparent: true, depthWrite: false });
  m.normalScale.set(0.8, 0.8);
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uMud = { value: map };
    sh.uniforms.uTile = { value: new THREE.Vector2(width / 0.9, depth / 0.9) };
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D uMud; uniform vec2 uTile; float mudThick;')
      .replace('#include <map_fragment>', `
vec4 cell = texture2D(map, vMapUv);
vec2 rim = min(vMapUv, 1.0 - vMapUv) / vec2(0.022, 0.05);   // 泥の範囲のふちを、まっすぐに切らない
cell.a *= smoothstep(0.0, 1.0, min(rim.x, rim.y) + texture2D(uMud, vMapUv * uTile * 0.7).a - 0.35);
vec4 mud = texture2D(uMud, vMapUv * uTile);
vec4 mud2 = texture2D(uMud, vMapUv * uTile * 0.31 + 0.37);
float hgt = mud.a * 0.6 + mud2.a * 0.4;
mudThick = cell.a;
float cover = smoothstep(0.62 - cell.a * 1.05, 0.95 - cell.a * 1.05, hgt) * smoothstep(0.02, 0.2, cell.a);
vec3 c = mud.rgb * mix(0.80, 0.46, smoothstep(0.45, 0.95, cell.a)) * (0.75 + 0.5 * mud2.a);
diffuseColor = vec4(c, max(cover * 0.96, cell.a * 0.35));`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(0.22, 0.6, hgt);');
  };
  m.customProgramCacheKey = () => 'floormud';
  return m;
}
