// 先輩の声を鳴らす。voice/<名前>.mp3 を読み、先輩の口の所から聞こえるように置く。
// 声が読めない・鳴らせない機器でも、読む長さのぶんだけ「話し中」として進む。

const SEC_PER_CHAR = 0.13;

// 声の出る所。遠くにいるときも聞こえるように（大声で言っているつもり）、同じ向きの max m の所に寄せる
export function near(from, head, max = 4) {
  const dx = from.x - head.x; const dy = from.y - head.y; const dz = from.z - head.z;
  const k = Math.min(1, max / Math.max(1e-6, Math.hypot(dx, dy, dz)));
  return k === 1 ? { x: from.x, y: from.y, z: from.z } : { x: head.x + dx * k, y: head.y + dy * k, z: head.z + dz * k };
}

// 声の大きさ（0〜1）を、1秒に hz 回ぶん
export function envelope(samples, rate, hz = 30) {
  const n = Math.floor(rate / hz); const out = [];
  for (let i = 0; i + n <= samples.length; i += n) {
    let sum = 0; for (let k = i; k < i + n; k++) sum += samples[k] * samples[k];
    out.push(Math.sqrt(sum / n));
  }
  const top = Math.max(1e-6, ...out);
  return out.map((v) => Math.min(1, (v / top) * 1.3));
}

export function createVoice({ clock = () => performance.now() / 1000, base = './voice/' } = {}) {
  const raw = new Map(); const clips = new Map();
  let ctx = null; let panner = null; let source = null;
  let rate = 1;            // 話す速さ（自動の確認で、待ち時間を短くするとき）
  let id = null; let t0 = 0; let until = -1; let env = null;

  function halt() { if (source) { try { source.stop(); } catch { /* もう終わっている */ } source.disconnect(); source = null; } }

  return {
    // 先に取り寄せておく（音の入口が開く前でもできる）
    fetchAll(ids) {
      for (const k of ids) raw.set(k, fetch(`${base}${k}.mp3`).then((r) => (r.ok ? r.arrayBuffer() : null)).catch(() => null));
    },
    // 音の入口（AudioContext）が開いてから、鳴らせる形に直す。ms たったら、残りを待たずに始める
    async open(context, ms = 5000) {
      if (!context || ctx) return;
      ctx = context;
      panner = ctx.createPanner();
      Object.assign(panner, { panningModel: 'HRTF', distanceModel: 'inverse', refDistance: 1.6, rolloffFactor: 0.35 });
      const gain = ctx.createGain(); gain.gain.value = 1.0;
      panner.connect(gain); gain.connect(ctx.destination);
      const all = Promise.all([...raw].map(async ([k, p]) => {
        const buf = await p; if (!buf) return;
        try { const b = await ctx.decodeAudioData(buf); clips.set(k, { buffer: b, env: envelope(b.getChannelData(0), b.sampleRate) }); } catch { /* 文だけで進める */ }
      }));
      await Promise.race([all, new Promise((r) => setTimeout(r, ms))]);
    },
    say(k, text = '') {
      halt();
      const clip = clips.get(k);
      id = k; t0 = clock(); env = clip ? clip.env : null;
      until = t0 + (clip ? clip.buffer.duration : 0.8 + text.length * SEC_PER_CHAR) / rate;
      if (!clip) return;
      source = ctx.createBufferSource(); source.buffer = clip.buffer; source.playbackRate.value = rate; source.connect(panner); source.start();
    },
    stop() { halt(); until = -1; },
    get rate() { return rate; }, set rate(v) { rate = v; },
    get speaking() { return clock() < until; },
    get id() { return id; },
    get ready() { return clips.size; },
    // 口の開き（0〜1）
    get level() {
      if (clock() >= until) return 0;
      const t = (clock() - t0) * rate;
      return env ? env[Math.floor(t * 30)] ?? 0 : 0.35 + 0.35 * Math.sin(t * 17);
    },
    // 声の出る所（先輩の口）と、聞く人（自分の頭）
    place(from, head) {
      if (!ctx) return;
      const set = (o, names, v) => { if (o[names[0]]) names.forEach((n, i) => { o[n].value = v[i]; }); };
      const p = near(from, head.pos); set(panner, ['positionX', 'positionY', 'positionZ'], [p.x, p.y, p.z]);
      const l = ctx.listener;
      if (l.positionX) {
        set(l, ['positionX', 'positionY', 'positionZ'], [head.pos.x, head.pos.y, head.pos.z]);
        set(l, ['forwardX', 'forwardY', 'forwardZ'], [head.dir.x, head.dir.y, head.dir.z]);
        set(l, ['upX', 'upY', 'upZ'], [0, 1, 0]);
      } else { l.setPosition(head.pos.x, head.pos.y, head.pos.z); l.setOrientation(head.dir.x, head.dir.y, head.dir.z, 0, 1, 0); }
    },
  };
}
