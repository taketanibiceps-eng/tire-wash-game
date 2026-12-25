// 車体の両面の泥。画面を持たない。
// 泥の決まり（mud.js）を、手前の面（near）と反対の面（far）に1つずつ持つ。
// 反対の面の区画は、名前の頭に「far:」を付けて区別する。

import { createMud, DRIP } from '../mud.js';

export const FAR = 'far:';

export function createSides() {
  const near = createMud({ drip: DRIP });
  const far = createMud({ drip: DRIP });
  const pick = (id) => (id.startsWith(FAR) ? [far, id.slice(FAR.length)] : [near, id]);
  const ids = [...near.zones.map((z) => z.id), ...far.zones.map((z) => FAR + z.id)];
  const amountOf = (mud, id) => mud.zones.find((z) => z.id === id)?.amount ?? 0;

  return {
    near,
    far,
    ids: () => ids,
    sideOf: (id) => (id.startsWith(FAR) ? 'far' : 'near'),
    amount(id) { const [mud, local] = pick(id); return amountOf(mud, local); },
    spray(id, dt, pressure) { const [mud, local] = pick(id); return mud.spray(local, dt, pressure); },
    isReachable(id) { const [mud, local] = pick(id); return mud.isReachable(local); },
    setRotation(deg) { near.setRotation(deg); far.setRotation(deg); },
    reachableRemaining: () => near.reachableRemaining() + far.reachableRemaining(),
    totalRemaining: () => near.totalRemaining() + far.totalRemaining(),
    // 洗い残し（0〜1）。両面の平均。厚くたまった所も、1か所ぶんとして数える
    leftover() {
      let sum = 0;
      for (const mud of [near, far]) for (const z of mud.zones) sum += Math.min(1, z.amount);
      return sum / ids.length;
    },
    wheelLeft: (side, wheel) => (side === 'far' ? far : near).wheelLeft(wheel),
    keepOnly(side, wheels) { near.keepOnly(side === 'near' ? wheels : []); far.keepOnly(side === 'far' ? wheels : []); },
    takeDropped: () => ({ near: near.takeDropped(), far: far.takeDropped() }),
    consumeChanged() {
      const a = near.consumeChanged(); const b = far.consumeChanged();
      return a || b;
    },
    reset() { near.reset(); far.reset(); },
  };
}
