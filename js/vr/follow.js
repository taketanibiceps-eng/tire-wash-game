// 画面を持たない。need：頭の位置が、これだけ続けて届いたら「分かった」
// 頭の位置が分かったか。VRに入った直後は、数コマのあいだ頭の位置が届かない機器がある
export function createPoseGate(need = 5) {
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
