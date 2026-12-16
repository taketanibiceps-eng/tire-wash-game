// 表示の速さ（1秒あたりのコマ数）を測る。2秒ごとに区切り、平均と、いちばん遅かった2秒を覚える
const WINDOW = 2;       // 区切り（秒）
const GAP = 0.5;        // これより長く空いたコマは、止まっていた（ゴーグルを外したなど）とみなして数えない

export function createFpsMeter() {
  let frames = 0; let sec = 0; let allFrames = 0; let allSec = 0;
  const m = {
    average: 0, worst: 0, last: 0,
    // 1コマぶん進める。2秒たったら、その間のコマ数を返す（それまでは null）
    add(dt) {
      if (dt > GAP) { frames = 0; sec = 0; return null; }
      frames += 1; sec += dt;
      if (sec < WINDOW - 1e-9) return null;
      const fps = frames / sec;
      allFrames += frames; allSec += sec; frames = 0; sec = 0;
      m.last = fps; m.average = allFrames / allSec; m.worst = m.worst ? Math.min(m.worst, fps) : fps;
      return fps;
    },
  };
  return m;
}

export function fpsLine(meter, shadowsOff) {
  if (!meter.worst) return '';
  return `表示の速さ：平均 ${Math.round(meter.average)}・最低 ${Math.round(meter.worst)} コマ/秒${shadowsOff ? '（重いので影を消しました）' : ''}`;
}
