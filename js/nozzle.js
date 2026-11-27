// ガンの水の出方。直射（1）から拡散（5）まで5段階。画面を持たない。
// 直射：狭い範囲に強く当たる。こびりついた泥に強いが、当たるのは点。
// 拡散：広い範囲に弱く当たる（円すい状）。床を流すのに向くが、こびりつきは薄く残る。
//
//   tireRadius ：タイヤの面で水が当たる半径（m）
//   pressure   ：当たる強さ（1 が標準。0.6 未満だと、こびりついた泥を落とし切れない）
//   floorReach ：床で水が当たる半径（m。当たった点からマスのふちまでの距離）
//   floorPush  ：床の泥を押し流す強さ

export const NOZZLE = [
  { name: '直射', tireRadius: 0.07, pressure: 1.3, floorReach: 0.1, floorPush: 16 },
  { name: 'やや直射', tireRadius: 0.13, pressure: 1.0, floorReach: 0.3, floorPush: 13 },
  { name: '中間', tireRadius: 0.20, pressure: 0.75, floorReach: 0.55, floorPush: 10 },
  { name: 'やや拡散', tireRadius: 0.30, pressure: 0.5, floorReach: 0.9, floorPush: 9 },
  { name: '拡散', tireRadius: 0.42, pressure: 0.3, floorReach: 1.3, floorPush: 8 },
];

// 段階（1〜5）から設定を取り出す。範囲の外は端に丸める
export function nozzleAt(level) {
  return NOZZLE[Math.min(NOZZLE.length, Math.max(1, Math.round(level))) - 1];
}
