// 現場まわりの物の置き場所のうち、車の通り道とぶつかってはいけない物。画面を持たない。
// x は車の進む向き、z は車の横（車は z=0 の線の上を走る）。

export const FENCE_BACK_Z = -6.6;   // 奥の仮囲い
export const LANE_HALF = 1.65;      // 車の通り道の幅（片側。車体1.3＋ミラー）

// 残土の山（もとの大きさは 長さ9 × 奥行き6 × 高さ2.4）
// 通り道と奥の仮囲いの間に収まるよう、7割の大きさにして奥へ寄せる（前は通り道の上にあり、ダンプが突き抜けていた）
export const MOUND = { x: -16.5, z: -4.35, rotY: 0.08, scale: 0.7, long: 9, short: 6 };

// 山のすそが届く範囲（z の小さい側・大きい側）。山はだ円として見る
export function moundSpanZ(m = MOUND) {
  const a = (m.long / 2) * m.scale; const b = (m.short / 2) * m.scale;
  const half = Math.hypot(a * Math.sin(m.rotY), b * Math.cos(m.rotY));
  return { min: m.z - half, max: m.z + half };
}

// ---- VR版の現場の広がり（2026-12-09）----
// 洗浄場の手前（+z。排水溝の側）に現場事務所、奥（−x。ダンプが来るほう）に掘削。四方を仮囲いで囲み、開いているのは車両出入口だけ。
// スマホ版は、今までどおり（奥の仮囲いと遠くの建物だけ）

export const SITE = { x0: -70, x1: 9.7, z0: FENCE_BACK_Z, z1: 28 };   // 仮囲いの内側（x1 は道路との境）
export const GATE = { z0: -6.3, z1: 7.3 };                             // 車両出入口の間口（門柱の間）
export const PANEL_W = 2;                                              // 仮囲いのパネル1枚の幅

// 現場事務所（2階建てのプレハブ。正面＝窓と出入口は、洗浄場のほう＝−z を向く）
export const OFFICE = { x0: -2.5, x1: 6.5, z0: 10.2, z1: 15.6, floors: 2, floorH: 2.8 };
// 掘削（山留めで囲った四角い穴）
export const PIT = { x0: -62, x1: -36, z0: 8, z1: 24, depth: 4 };
// ダンプの道（敷鉄板）。洗浄場の敷鉄板から、掘削のわきまで
export const HAUL = { x0: -66, x1: -8.9, half: 1.524 };

// 置く物の場所（上から見た四角）。inPit：掘った中に置く物
export const SOLIDS = [
  { name: '現場事務所', ...rect(OFFICE) },
  { name: '事務所の外階段', x0: OFFICE.x1, x1: OFFICE.x1 + 1.1, z0: OFFICE.z0 + 0.4, z1: OFFICE.z1 - 0.4 },
  { name: '安全掲示板', x0: -9.6, x1: -6.0, z0: 10.5, z1: 10.9 },
  { name: '仮設トイレ', x0: -5.6, x1: -3.6, z0: 13.6, z1: 14.8 },
  { name: '掘削', ...rect(PIT) },
  { name: 'バックホウ（掘削のふち）', x0: -50.4, x1: -47.6, z0: 3.3, z1: 7.2 },
  { name: 'バックホウ（掘った中）', x0: -55, x1: -51, z0: 14, z1: 18, inPit: true },
  { name: '残土の仮置き', x0: -32.8, x1: -27.2, z0: 14.2, z1: 17.8 },
  { name: 'H鋼の置き場', x0: -31, x1: -24.6, z0: 21.4, z1: 23.6 },
  { name: '単管の置き場', x0: -20, x1: -15.6, z0: 24.6, z1: 26.2 },
];

function rect(r) { return { x0: r.x0, x1: r.x1, z0: r.z0, z1: r.z1 }; }

// 囲いの中か（margin：囲いからの余裕）
export function insideSite(x, z, margin = 0) {
  return x >= SITE.x0 + margin && x <= SITE.x1 - margin && z >= SITE.z0 + margin && z <= SITE.z1 - margin;
}

// a から b まで、パネルの中心を並べる。終わりは、はみ出さないよう手前へ寄せる（少し重ねる）
function along(a, b) {
  const out = [];
  for (let c = a + PANEL_W / 2; c < b - PANEL_W / 2; c += PANEL_W) out.push(c);
  out.push(b - PANEL_W / 2);
  return out;
}

// 仮囲いのパネルの位置と向き（白い面を現場の内側へ向ける。洗浄場の奥の仮囲いと同じ向き）
export function sitePanels() {
  const out = [];
  for (const x of along(SITE.x0, SITE.x1)) out.push({ x, z: SITE.z0, rotY: 0 });                 // 奥（洗浄場の向こう）
  for (const x of along(SITE.x0, SITE.x1)) out.push({ x, z: SITE.z1, rotY: Math.PI });           // 手前（事務所の裏）
  for (const z of along(SITE.z0, SITE.z1)) out.push({ x: SITE.x0, z, rotY: Math.PI / 2 });       // いちばん奥（掘削の先）
  for (const z of along(GATE.z1 + 0.1, SITE.z1)) out.push({ x: SITE.x1, z, rotY: -Math.PI / 2 }); // 道路との境（門の手前側）
  return out;
}
