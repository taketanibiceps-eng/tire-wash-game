// 泥の立体の形（VR版）。画面を持たない。
// ホイールとタイヤの断面（blender/truck.py と同じ寸法）に沿って面を作り、場所ごとに泥の厚みを決める。
// くぼみの隅・ボルトのあいだには厚く、出っ張りには薄く付く。厚みは、泥の量に合わせて画面側で伸び縮みさせる。

const SECTORS = 12;
export const MUD_MAX = 0.06;      // いちばん厚い所（m）

// 断面：[半径, 奥行き（外がプラス。タイヤの中心から）, 泥の厚みの目安]
const LINE = {
  front: {
    hub: [[0.004, 0.170, 0.006], [0.060, 0.168, 0.007], [0.084, 0.156, 0.010], [0.098, 0.118, 0.022], [0.130, 0.107, 0.024], [0.185, 0.106, 0.022],
      [0.205, 0.087, 0.026], [0.245, 0.074, 0.036], [0.266, 0.092, 0.034], [0.280, 0.135, 0.016], [0.296, 0.151, 0.007], [0.315, 0.152, 0.010]],
    side: [[0.315, 0.152, 0.010], [0.345, 0.167, 0.006], [0.372, 0.161, 0.010], [0.410, 0.170, 0.006], [0.452, 0.158, 0.012], [0.485, 0.146, 0.016], [0.500, 0.126, 0.016]],
    band: [[0.500, 0.126, 0.016], [0.496, 0.080, 0.018], [0.493, 0.030, 0.015], [0.493, -0.030, 0.015], [0.496, -0.080, 0.018], [0.500, -0.130, 0.014], [0.482, -0.152, 0.010]],
  },
  rear: {
    hub: [[0.004, 0.333, 0.006], [0.050, 0.325, 0.008], [0.072, 0.306, 0.012], [0.100, 0.301, 0.009], [0.114, 0.286, 0.008], [0.118, 0.220, 0.011], [0.122, 0.155, 0.024], [0.145, 0.127, 0.028]],
    gap: [[0.145, 0.127, 0.028], [0.175, 0.123, 0.022], [0.215, 0.118, 0.024], [0.243, 0.121, 0.040], [0.262, 0.145, 0.040], [0.268, 0.210, 0.018], [0.273, 0.285, 0.012], [0.286, 0.336, 0.008], [0.300, 0.342, 0.007], [0.315, 0.336, 0.010]],
    side: [[0.315, 0.336, 0.010], [0.345, 0.357, 0.006], [0.372, 0.351, 0.010], [0.410, 0.360, 0.006], [0.452, 0.348, 0.012], [0.485, 0.336, 0.016], [0.500, 0.316, 0.016]],
    band: [[0.500, 0.316, 0.016], [0.494, 0.260, 0.017], [0.494, 0.160, 0.017], [0.488, 0.105, 0.020], [0.440, 0.060, 0.030], [0.425, 0.000, 0.034], [0.440, -0.060, 0.030], [0.488, -0.105, 0.020], [0.494, -0.160, 0.017], [0.494, -0.260, 0.017], [0.500, -0.316, 0.014], [0.482, -0.340, 0.010]],
  },
};
const ROWS = { front: { hub: 18, side: 8, band: 8 }, rear: { hub: 10, gap: 13, side: 8, band: 13 } };
// ホイールのナット：[円の半径, 数, ナットの頭の奥行き, ナットの太さ]。頭は泥から少し出る
const NUTS = { front: [0.152, 8, 0.142, 0.021], rear: [0.195, 8, 0.160, 0.022] };

export function zoneNames(kind) {
  return [...Array.from({ length: SECTORS }, (_, s) => `t${s}`), 'hub', ...(kind === 'rear' ? ['gap'] : [])];
}

// ---- いつも同じ形になる、なめらかな乱数 ----
function hash(x, y, z) {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647 ^ 0x5bd1e995);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}
const fade = (t) => t * t * (3 - 2 * t);
export function noise3(x, y, z) {
  const xi = Math.floor(x); const yi = Math.floor(y); const zi = Math.floor(z);
  const u = fade(x - xi); const v = fade(y - yi); const w = fade(z - zi);
  const mix = (a, b, t) => a + (b - a) * t;
  const at = (i, j, k) => hash(xi + i, yi + j, zi + k);
  return mix(
    mix(mix(at(0, 0, 0), at(1, 0, 0), u), mix(at(0, 1, 0), at(1, 1, 0), u), v),
    mix(mix(at(0, 0, 1), at(1, 0, 1), u), mix(at(0, 1, 1), at(1, 1, 1), u), v), w);
}

// 折れ線を、長さで等分し直す
function resample(line, n) {
  const len = [0];
  for (let i = 1; i < line.length; i++) len.push(len[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]));
  const out = [];
  for (let k = 0; k <= n; k++) {
    const s = (k / n) * len[len.length - 1];
    let i = 1;
    while (i < line.length - 1 && len[i] < s) i += 1;
    const t = (s - len[i - 1]) / Math.max(1e-9, len[i] - len[i - 1]);
    const p = [0, 1, 2].map((c) => line[i - 1][c] + (line[i][c] - line[i - 1][c]) * t);
    out.push({ r: p[0], z: p[1], t: p[2], s });
  }
  return out;
}

// ある半径での、ホイールの面の奥行き（たて壁の所は幅がある）
export function rimDepth(kind, r) {
  const line = [...LINE[kind].hub, ...(LINE[kind].gap || [])];
  let min = Infinity; let max = -Infinity;
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1], line[i]];
    if (r < Math.min(a[0], b[0]) - 1e-6 || r > Math.max(a[0], b[0]) + 1e-6) continue;
    const t = Math.min(1, Math.max(0, (r - a[0]) / ((b[0] - a[0]) || 1e-9)));
    const z = a[1] + (b[1] - a[1]) * t;
    min = Math.min(min, z); max = Math.max(max, z);
  }
  return { min, max };
}

function builder() {
  const m = { base: [], offset: [], uv: [], zone: [], near: [], nearW: [], index: [] };
  return {
    m,
    vert(p, o, uv, zone, near, w) {
      m.base.push(...p); m.offset.push(...o); m.uv.push(...uv); m.zone.push(zone); m.near.push(near); m.nearW.push(w);
      return m.zone.length - 1;
    },
    grid(rows, cols, at, flip) {
      const start = m.zone.length;
      for (let i = 0; i <= rows; i++) for (let j = 0; j <= cols; j++) at(i, j);
      const k = (i, j) => start + i * (cols + 1) + j;
      for (let i = 0; i < rows; i++) {
        for (let j = 0; j < cols; j++) {
          const q = [k(i, j), k(i + 1, j), k(i + 1, j + 1), k(i, j + 1)];
          if (flip) m.index.push(q[0], q[2], q[1], q[0], q[3], q[2]); else m.index.push(q[0], q[1], q[2], q[0], q[2], q[3]);
        }
      }
    },
  };
}

// 泥の厚み。目安 t に、大きなむら・小さなこぶを重ねる
function thickness(t, x, y, z, seed) {
  const big = noise3(x * 9 + seed, y * 9, z * 9);
  const lump = noise3(x * 26 + seed, y * 26, z * 26);
  const fine = noise3(x * 60, y * 60 + seed, z * 60);
  const clod = Math.max(0, lump - 0.62) * 0.07 * big;             // ところどころ、かたまり
  return Math.min(MUD_MAX, Math.max(0.003, t * (0.25 + 0.9 * big + 0.55 * lump + 0.25 * fine) + clod));
}

// タイヤ1本ぶん。kind：front / rear、far：反対の面、segs：区画1つ（30度）の分け方、rows：段の数の倍率、plain：むら無し（当たりを調べる用）
export function wheelMud(kind, { far = false, segs = 8, rows = 1, plain = false, seed = 0 } = {}) {
  const b = builder();
  const sign = far ? -1 : 1;
  const [nutR, nutN, nutTop, nutRad] = NUTS[kind];
  const HUB = SECTORS; const GAP = SECTORS + 1;

  function strip(line, n, deg0, degN, cols, info) {
    const pts = resample(line, Math.max(2, Math.round(n * rows)));
    const nrm = pts.map((_, i) => {
      const a = pts[Math.max(0, i - 1)]; const c = pts[Math.min(pts.length - 1, i + 1)];
      const l = Math.hypot(c.r - a.r, c.z - a.z) || 1;
      return [-(c.z - a.z) / l, (c.r - a.r) / l];         // 断面の外向き [半径, 奥行き]
    });
    b.grid(pts.length - 1, cols, (i, j) => {
      const p = pts[i];
      const a = ((deg0 + (degN * j) / cols) * Math.PI) / 180;
      const x = Math.cos(a) * p.r; const y = Math.sin(a) * p.r;
      let t = plain ? p.t : thickness(p.t, x, y, p.z + (far ? 3 : 0), seed);
      if (!plain) {
        // ナットのまわりは盛り上がり、頭は泥から少し出る
        for (let k = 0; k < nutN; k++) {
          const na = (2 * Math.PI * k) / nutN;
          const d = Math.hypot(x - Math.cos(na) * nutR, y - Math.sin(na) * nutR);
          if (d < nutRad && p.z < nutTop) t = Math.min(t, Math.max(0.004, nutTop - p.z - 0.010));
          else if (d < nutRad * 2 && p.z < nutTop) t = Math.min(MUD_MAX, t * 1.25);
        }
      }
      // 接地面：ゴムの山（15度ごと）にはうすく、溝には詰まる
      let base = p.r;
      if (!plain && p.r > 0.447 && p.r * Math.abs(p.z) > 0) {
        const outer = kind === 'rear' ? Math.abs(p.z) - 0.21 : p.z;
        const ph = Math.abs(outer) < 0.035 ? 0.25 : outer > 0 ? 0 : 0.5;
        const g = Math.abs((((a * 180 / Math.PI) / 15 - ph + 0.5) % 1 + 1) % 1 - 0.5) * 15;   // 山の中心からの角度
        const groove = Math.min(1, Math.max(0, (g - 4.2) / 1.8));
        t = Math.max(0.003, t * (0.32 + 0.75 * groove)); base -= 0.009 * groove * Math.min(1, (p.r - 0.447) / 0.03);
      }
      const [nr, nz] = nrm[i];
      const o = [Math.cos(a) * nr * t, Math.sin(a) * nr * t, nz * t * sign];
      const { zone, near, w } = info(i / (pts.length - 1), j / cols);
      b.vert([Math.cos(a) * base, Math.sin(a) * base, p.z * sign], o, [info.tiles * (a / (2 * Math.PI)), (p.s + info.s0) / 0.42], zone, near, w);
    }, far);
  }

  const L = LINE[kind]; const R = ROWS[kind];
  const full = SECTORS * segs;
  const edge = (u, width) => Math.max(0, 1 - u / width);
  const info = (tiles, s0, f) => Object.assign(f, { tiles, s0 });
  if (kind === 'rear') {
    strip(L.hub, R.hub, 0, 360, full, info(2, 0, (u) => ({ zone: HUB, near: GAP, w: edge(1 - u, 0.2) })));
    strip(L.gap, R.gap, 0, 360, full, info(4, 0.3, (u, v) => (u < 0.5
      ? { zone: GAP, near: HUB, w: edge(u, 0.15) }
      : { zone: GAP, near: Math.min(SECTORS - 1, Math.floor(v * SECTORS)), w: edge(1 - u, 0.12) })));
  } else {
    strip(L.hub, R.hub, 0, 360, full, info(3, 0, (u, v) => ({ zone: HUB, near: Math.min(SECTORS - 1, Math.floor(v * SECTORS)), w: edge(1 - u, 0.1) })));
  }
  const inner = kind === 'rear' ? GAP : HUB;
  for (let s = 0; s < SECTORS; s++) {
    const next = (s + 1) % SECTORS; const prev = (s + SECTORS - 1) % SECTORS;
    const side = (v) => (v < 0.5 ? { near: prev, w: edge(v, 0.3) } : { near: next, w: edge(1 - v, 0.3) });
    // 側面から接地面まで、ひと続きの面にする（角にすき間を作らない）
    strip([...L.side, ...L.band.slice(1)], R.side + R.band, s * 30, 30, segs, info(6, 0.8, (u, v) => {
      const k = side(v); const wi = edge(u, 0.08);
      return wi > k.w ? { zone: s, near: inner, w: wi } : { zone: s, ...k };
    }));
  }
  return b.m;
}

// タイヤハウス（泥よけの外の面と、下のふち）。半径0.56〜0.74、15〜165度。原点は車軸、外がプラス
export function houseMud({ far = false, segs = 40, plain = false, seed = 5 } = {}) {
  const b = builder();
  const sign = far ? -1 : 1;
  const line = resample([[0.563, -0.16, 0.012], [0.561, -0.04, 0.016], [0.562, -0.004, 0.010], [0.575, 0.0, 0.013], [0.64, 0.0, 0.009], [0.70, 0.0, 0.005], [0.738, 0.0, 0.003]], plain ? 4 : 12);
  b.grid(line.length - 1, plain ? 10 : segs, (i, j) => {
    const p = line[i]; const v = j / (plain ? 10 : segs);
    const a = ((16 + 148 * v) * Math.PI) / 180;
    const x = Math.cos(a) * p.r; const y = Math.sin(a) * p.r;
    const under = p.z < -0.002;
    let t = plain ? p.t : thickness(p.t, x, y, p.z + (far ? 3 : 0), seed);
    if (!plain && !under) t *= 0.5 + 0.9 * noise3(a * 7, 2, seed); // すじ状のむら
    t = Math.max(0.003, Math.min(MUD_MAX, t));
    const n = under ? [-1, 0] : [0, 1];
    b.vert([x, y, p.z * sign], [Math.cos(a) * n[0] * t, Math.sin(a) * n[0] * t, n[1] * t * sign], [a * 0.64 / 0.42, p.s / 0.42], 0, 0, 0);
  }, far);
  return b.m;
}

// 泥を付けた面の向き（陰影用）。同じ位置の点は、向きをそろえて、つぎ目を見えなくする
export function mudNormals(m) {
  const n = m.zone.length;
  const p = m.base.map((v, i) => v + m.offset[i]);
  const acc = new Float32Array(n * 3);
  for (let i = 0; i < m.index.length; i += 3) {
    const [a, b, c] = [m.index[i] * 3, m.index[i + 1] * 3, m.index[i + 2] * 3];
    const ux = p[b] - p[a]; const uy = p[b + 1] - p[a + 1]; const uz = p[b + 2] - p[a + 2];
    const vx = p[c] - p[a]; const vy = p[c + 1] - p[a + 1]; const vz = p[c + 2] - p[a + 2];
    const nx = uy * vz - uz * vy; const ny = uz * vx - ux * vz; const nz = ux * vy - uy * vx;
    for (const q of [a, b, c]) { acc[q] += nx; acc[q + 1] += ny; acc[q + 2] += nz; }
  }
  const same = new Map(); const key = new Array(n);
  for (let i = 0; i < n; i++) {
    const k = [0, 1, 2].map((c) => Math.round(m.base[i * 3 + c] * 2000)).join(',');
    key[i] = k;
    const s = same.get(k) || [0, 0, 0];
    for (let c = 0; c < 3; c++) s[c] += acc[i * 3 + c];
    same.set(k, s);
  }
  const out = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const s = same.get(key[i]); const l = Math.hypot(...s) || 1;
    for (let c = 0; c < 3; c++) out[i * 3 + c] = s[c] / l;
  }
  return out;
}
