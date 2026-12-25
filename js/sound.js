// 音。音声ファイルは使わず、その場で合成する（Web Audio）。
// 水の音（直射は高く鋭い、拡散は低く広い）、合図の笛、了解の合図、間違いの音、エンジン音、結果の音。

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// ガンの段階（1＝直射 … 5＝拡散）ごとの、水の音の作り
export function sprayTone(level) {
  const t = (clamp(level, 1, 5) - 1) / 4;
  return { frequency: 3200 - 1900 * t, q: 1.6 - 1.1 * t, gain: 0.3 - 0.1 * t };
}

// 結果の音。良いランクは上がる旋律、悪いランクは下がる旋律
export function jingle(rank) {
  const up = [523.25, 659.25, 783.99, 1046.5, 1318.5];
  const tunes = {
    S: up, A: up.slice(0, 4), B: up.slice(0, 3),
    C: [440, 493.88, 523.25], D: [392, 349.23], E: [329.63, 261.63, 196],
  };
  const notes = tunes[rank] || tunes.C;
  return notes.map((frequency, i) => ({ frequency, seconds: i === notes.length - 1 ? 0.45 : 0.13 }));
}

// AudioCtor：window.AudioContext（無い環境では null を渡す。そのときは何もしない）
export function createSound(AudioCtor) {
  let ctx = null;
  let master = null; let fx = null;       // fx：水・エンジンなど、声の後ろで小さくする音
  let sprayFilter = null; let sprayGain = null;
  let engineOsc = null; let engineGain = null;
  let muted = false;
  let spraying = false;

  function unlock() {
    if (!AudioCtor) return;
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    ctx = new AudioCtor();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.9;
    master.connect(ctx.destination);
    fx = ctx.createGain(); fx.connect(master);

    // 水：白い雑音を、帯域を絞って鳴らす
    const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource();
    noise.buffer = buffer; noise.loop = true;
    sprayFilter = ctx.createBiquadFilter();
    sprayFilter.type = 'bandpass';
    sprayGain = ctx.createGain();
    sprayGain.gain.value = 0;
    noise.connect(sprayFilter); sprayFilter.connect(sprayGain); sprayGain.connect(fx);
    noise.start();

    // エンジン：低いのこぎり波を、こもらせて鳴らす
    engineOsc = ctx.createOscillator();
    engineOsc.type = 'sawtooth';
    engineOsc.frequency.value = 46;
    const low = ctx.createBiquadFilter();
    low.type = 'lowpass'; low.frequency.value = 210;
    engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    engineOsc.connect(low); low.connect(engineGain); engineGain.connect(fx);
    engineOsc.start();
  }

  // 短い音を1つ鳴らす
  function tone({ frequency, seconds, type = 'sine', gain = 0.2, at = 0, slideTo = null }) {
    const t0 = ctx.currentTime + at;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(frequency, t0);
    if (slideTo) osc.frequency.linearRampToValueAtTime(slideTo, t0 + seconds);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(gain, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + seconds);
    osc.connect(g); g.connect(master);
    osc.start(t0); osc.stop(t0 + seconds + 0.03);
  }

  function play(name, arg) {
    if (!ctx || muted) return;
    if (name === 'click') tone({ frequency: 880, seconds: 0.05, type: 'square', gain: 0.07 });
    else if (name === 'whistle') {            // 合図の笛：ピッ、ピー
      tone({ frequency: 2350, seconds: 0.09, gain: 0.16 });
      tone({ frequency: 2350, seconds: 0.26, gain: 0.16, at: 0.13, slideTo: 2450 });
    } else if (name === 'ack') {              // 了解：短いホーン
      tone({ frequency: 392, seconds: 0.2, type: 'square', gain: 0.08 });
      tone({ frequency: 494, seconds: 0.2, type: 'square', gain: 0.06 });
    } else if (name === 'brake') {            // サイドブレーキ：空気の抜ける音
      const n = Math.floor(ctx.sampleRate * 0.7); const b = ctx.createBuffer(1, n, ctx.sampleRate); const d = b.getChannelData(0);
      for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.min(1, i / 400) * Math.exp(-4.5 * i / n);
      const src = ctx.createBufferSource(); const hp = ctx.createBiquadFilter(); const g = ctx.createGain();
      src.buffer = b; hp.type = 'highpass'; hp.frequency.value = 1800; g.gain.value = 0.28;
      src.connect(hp); hp.connect(g); g.connect(master); src.start();
    } else if (name === 'mistake') {
      tone({ frequency: 170, seconds: 0.38, type: 'sawtooth', gain: 0.16, slideTo: 120 });
    } else if (name === 'result') {
      let at = 0;
      for (const n of jingle(arg)) { tone({ frequency: n.frequency, seconds: n.seconds + 0.12, type: 'triangle', gain: 0.2, at }); at += n.seconds; }
    }
  }

  return {
    unlock,
    play,
    get context() { return ctx; },
    // 先輩が話している間、水とエンジンの音を小さくする
    duck(on) { if (fx) fx.gain.setTargetAtTime(on ? 0.3 : 1, ctx.currentTime, 0.12); },
    get muted() { return muted; },
    setMuted(on) {
      muted = on;
      if (master) master.gain.setTargetAtTime(on ? 0 : 0.9, ctx.currentTime, 0.02);
    },
    // 水の音。on：水を出しているか、level：ガンの段階
    spray(on, level) {
      spraying = !!(on && ctx);
      if (!ctx) return;
      const t = sprayTone(level);
      sprayFilter.frequency.setTargetAtTime(t.frequency, ctx.currentTime, 0.05);
      sprayFilter.Q.setTargetAtTime(t.q, ctx.currentTime, 0.05);
      sprayGain.gain.setTargetAtTime(on ? t.gain : 0, ctx.currentTime, on ? 0.03 : 0.08);
    },
    // エンジン音。speed：ダンプの速さ、present：ダンプが場内にいるか
    engine(speed, present) {
      if (!ctx) return;
      engineOsc.frequency.setTargetAtTime(46 + clamp(speed, 0, 4) * 14, ctx.currentTime, 0.15);
      engineGain.gain.setTargetAtTime(present ? 0.05 + clamp(speed, 0, 4) * 0.02 : 0, ctx.currentTime, 0.2);
    },
    state: () => ({ unlocked: !!ctx, muted, spraying }),
  };
}
