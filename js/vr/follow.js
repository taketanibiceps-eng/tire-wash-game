// VR：目の前に出すもの（文の板・一言）を、頭に付いてこさせる決まり。画面を持たない。
// 実機（2026-12-09）：はじめの板を押さないと始まらない作りで、ゲームが進まなかった。
//   文の板は、どちらを向いていても頭の前に来る。引き金を引けば、指していなくても閉じる。
//   一言は、目のまん中の少し下。頭にはり付けない（はり付けると、視野のはしで読めない）。

export const FOLLOW = {
  guardMs: 1200,     // 文の板は、出てからこれだけの間は、引き金で閉じない（洗っている最中の引き金で、読まずに閉じない）
  offDeg: 40,        // 文の板：頭の向きからこれ以上外れたら、置き直す
  minM: 0.7,         // 文の板：これより近い・遠いなら、置き直す
  maxM: 2.6,
  deadDeg: 28,       // 一言：頭の向きがこれ以上外れたら、付いてきはじめる
  settleDeg: 3,      // 一言：ここまで寄ったら、止まる
  rate: 6,           // 一言：付いてくる速さ（1秒あたりの割合）
  poseFrames: 5,     // 頭の位置：これだけ続けて分かったら「分かった」
};

// 文の板が出てから ageMs たった。引き金で閉じてよいか
export function triggerCloses(ageMs) { return ageMs >= FOLLOW.guardMs; }

// 文の板を、頭の前に置き直すか。offDeg：頭の向きと、板のある向きの差（度）。dist：頭から板まで（m）
export function shouldReplace({ offDeg, dist }) {
  return Math.abs(offDeg) > FOLLOW.offDeg || dist < FOLLOW.minM || dist > FOLLOW.maxM;
}

// 頭の位置が分かったか。VRに入った直後は、数コマのあいだ頭の位置が届かない機器がある
export function createPoseGate(need = FOLLOW.poseFrames) {
  let run = 0; let ready = false;
  return {
    step(hasPose) {
      run = hasPose ? run + 1 : 0;
      if (run >= need) ready = true;
      return ready;
    },
    get ready() { return ready; },
    reset() { run = 0; ready = false; },
  };
}

const wrapDeg = (d) => ((d + 540) % 360) - 180;

// 一言の向き。頭を少し振っただけでは動かず、大きく向きを変えたら、前へ付いてくる
export function createFollower(startDeg = 0) {
  let yaw = startDeg; let chasing = false;
  return {
    step(headDeg, dt) {
      const diff = wrapDeg(headDeg - yaw);
      if (!chasing && Math.abs(diff) > FOLLOW.deadDeg) chasing = true;
      if (chasing) {
        if (Math.abs(diff) <= FOLLOW.settleDeg) chasing = false;
        else yaw = wrapDeg(yaw + diff * Math.min(1, FOLLOW.rate * dt));
      }
      return yaw;
    },
    set(deg) { yaw = wrapDeg(deg); chasing = false; },
    get yaw() { return yaw; },
  };
}
