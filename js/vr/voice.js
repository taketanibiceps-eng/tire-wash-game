// VR：声の合図（2026-12-09）。
//   左手を上げて「ストップ」          → 止まれ
//   左手を上げて手招きし「やや前へ」   → 少し前へ
//   左手を上げて「オーケー」          → 洗浄完了
// 言葉の見分けと、左手との合わせ方は、画面を持たない。聞き取りは、ブラウザの道具（Web Speech API）を使う。
// 【実機では未確認】ゴーグルのブラウザに、この道具があるか・VRの間も聞き取りが続くかは、機器で試さないと分からない。
// 無い機器・マイクを許可しなかったときは、左手の動きだけの合図（gesture.js）に切り替わる。

export const VOICE = {
  waveKeepSec: 2.5,   // 手招きをやめてから、これだけの間は「手招きした」扱い
  wordKeepSec: 3,     // 言ってから、これだけの間は、左手が上がる・手招きするのを待つ
  hintSec: 3,         // 「左手を上げて」「手招きを」の知らせを出しておく時間
  restartMs: 250,     // 聞き取りが切れたとき、つなぎ直すまで
  failLimit: 3,       // 何も聞き取れないまま、失敗がこれだけ続いたら「使えない」にする
};

export const SAY = { stop: 'ストップ', forward: 'やや前へ', done: 'オーケー' };
const SIGNAL = { stop: 'signal:stop', forward: 'signal:forward', done: 'signal:done' };

// 合図の言葉（ひらがなに直してから比べる）。聞きまちがいの形も入れてある
const PATTERNS = {
  stop: [/すとっぷ/g, /(?<![a-z])stop(?![a-z])/g, /止まれ/g, /とまれ/g],
  forward: [/やや前/g, /ややまえ/g, /少し前/g, /すこし前/g, /すこしまえ/g],
  done: [/おーけー/g, /おっけー/g, /おーけい/g, /おっけい/g, /(?<![a-z])ok(?![a-z])/g, /洗浄完了/g],
};

// 比べやすい形に直す：全角英字 → 半角小文字、カタカナ → ひらがな、空白と句読点を取る
function plain(text) {
  return String(text || '').normalize('NFKC').toLowerCase()
    .replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60))
    .replace(/[\s、。，．,.!！?？「」『』・]/g, '');
}

// 1つの文に入っている合図の言葉を、言った順に
function wordsOf(text) {
  const s = plain(text);
  const found = [];
  for (const [word, list] of Object.entries(PATTERNS)) {
    for (const re of list) {
      re.lastIndex = 0;
      for (let m = re.exec(s); m; m = re.exec(s)) found.push({ at: m.index, word });
    }
  }
  found.sort((a, b) => a.at - b.at);
  return found.filter((f, i) => i === 0 || f.at !== found[i - 1].at).map((f) => f.word);
}

// 聞き取りの候補（いくつかの文）のうち、合図の言葉が入っている文から、言った順に取り出す。無ければ []
export function wordsIn(texts) {
  for (const t of texts || []) { const list = wordsOf(t); if (list.length) return list; }
  return [];
}

// いちばんあとに言った合図の言葉。'stop'｜'forward'｜'done'｜null
export function wordIn(texts) {
  const list = wordsIn(texts);
  return list.length ? list[list.length - 1] : null;
}

// 聞き取りは、同じ発話の途中の形を何度も送ってくる。新しく足された言葉だけを取り出す。
// 水の音などで発話が区切れず長くつづいても、言い直した「ストップ」を数えられるようにする
export function createHeard() {
  const counted = new Map();   // 発話の名前 → 数えた言葉の数
  return {
    take(key, texts) {
      const list = wordsIn(texts);
      const n = counted.get(key) || 0;
      if (list.length <= n) return [];
      counted.set(key, list.length);
      return list.slice(n);
    },
  };
}

// 言葉と左手を合わせて、合図にする。
//   hand：{ raised（左手を上げているか）, waveAgo（最後に手招きしてからの秒。していなければ Infinity）}
//   t：今の時刻（秒）
export function createVoiceGate() {
  let pending = null;   // 左手を待っている言葉 { word, at }
  let note = null;      // 知らせ { kind: 'raise'｜'wave', at }

  const lacking = (word, hand) => (!hand.raised ? 'raise' : word === 'forward' && !(hand.waveAgo <= VOICE.waveKeepSec) ? 'wave' : null);

  return {
    // 言葉が聞こえた。合図になれば 'signal:…'、左手が足りなければ null（しばらく待つ）
    hear(word, t, hand) {
      const need = lacking(word, hand);
      if (!need) { pending = null; note = null; return SIGNAL[word]; }
      pending = { word, at: t }; note = { kind: need, at: t };
      return null;
    },
    // 毎コマ：待っている言葉に、左手が間に合ったか
    step(t, hand) {
      if (!pending) return null;
      if (t - pending.at > VOICE.wordKeepSec) { pending = null; return null; }
      if (lacking(pending.word, hand)) return null;
      const id = SIGNAL[pending.word];
      pending = null; note = null;
      return id;
    },
    // 出しておく知らせ。'raise'（左手を上げて）｜'wave'（手招きを）｜null
    hint(t) { return note && t - note.at <= VOICE.hintSec ? note.kind : null; },
    reset() { pending = null; note = null; },
  };
}

// この機器のブラウザに、声の聞き取りの道具があるか
export function speechAvailable(win) {
  return !!(win && (win.SpeechRecognition || win.webkitSpeechRecognition));
}

// 声の聞き取り。start() は、ボタンを押したときに呼ぶ（マイクの許可を聞かれる）。
//   onText({ key, texts, final })：聞こえた文（途中の形も来る。key は、ひと続きの発話ごとの名前）
//   onState(state, reason)：'off'（止めている）｜'starting'｜'on'（聞いている）｜'blocked'（許可されなかった・使えない）
// 聞き取りは、しばらく静かだと切れる。使う間は、切れるたびにつなぎ直す。
export function createListener(win, { lang = 'ja-JP', onText = () => {}, onState = () => {} } = {}) {
  const Ctor = win && (win.SpeechRecognition || win.webkitSpeechRecognition);
  let rec = null; let want = false; let state = 'off'; let serial = 0; let timer = null;
  let everOn = false;   // いちどでも聞き取りが始まったか
  let fails = 0;        // 何も聞き取れないまま失敗で切れた、続けての回数
  const set = (s, reason) => { if (s !== state) { state = s; onState(s, reason); } };

  function begin() {
    timer = null;
    if (!want || rec) return;
    const r = new Ctor();
    const mine = ++serial;
    let failed = false; let got = false;
    r.lang = lang; r.continuous = true; r.interimResults = true; r.maxAlternatives = 3;
    r.onstart = () => { everOn = true; set('on'); };
    r.onresult = (ev) => {
      got = true; fails = 0;
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        const res = ev.results[i];
        const texts = [];
        for (let k = 0; k < res.length; k++) texts.push(res[k].transcript);
        onText({ key: `${mine}:${i}`, texts, final: !!res.isFinal });
      }
    };
    r.onerror = (ev) => {
      // 許可されなかった・マイクが無い・この言葉が使えない：あきらめる。静かで切れただけなら、つなぎ直す。
      // ほかの失敗（通信など）は数えておき、続いたらあきらめる（道具の名前だけあって動かないブラウザがある）
      if (['not-allowed', 'service-not-allowed', 'audio-capture', 'language-not-supported'].includes(ev.error)) { want = false; set('blocked', ev.error); }
      else if (!['no-speech', 'aborted'].includes(ev.error)) failed = ev.error || 'error';
    };
    r.onend = () => {
      if (rec === r) rec = null;
      if (failed && !got && ++fails >= VOICE.failLimit) { want = false; set('blocked', failed); }
      if (want) timer = win.setTimeout(begin, VOICE.restartMs);
      else if (state !== 'blocked') set('off');
    };
    rec = r;
    try { r.start(); } catch (err) { rec = null; want = false; set('blocked', String(err && err.name ? err.name : err)); }
  }

  return {
    available: !!Ctor,
    get state() { return state; },
    // 声で合図できる見込みか（使うと決めていて、聞き取りが始まり、ことわられていない）
    get active() { return !!Ctor && want && everOn && state !== 'blocked'; },
    start() {
      if (!Ctor || want) return;
      want = true; set('starting');
      begin();
    },
    stop() {
      want = false;
      if (timer) { win.clearTimeout(timer); timer = null; }
      if (rec) { try { rec.stop(); } catch { /* もう止まっている */ } }
      else if (state !== 'blocked') set('off');
    },
  };
}
