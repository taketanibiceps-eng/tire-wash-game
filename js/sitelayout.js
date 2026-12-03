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
