// VR版の、部品をつなぐ所。進行（vrflow）の結果を、場面の動きに直す。

import { createTruck, AXLE_X } from '../truck.js';
import { createFloor } from '../floor.js';
import { loadAssets } from '../assets.js';
import { floorLeftover, score, formatTime } from '../score.js';
import { createSound } from '../sound.js';
import { nozzleAt, NOZZLE } from '../nozzle.js';
import { webglAvailable } from '../scene.js';
import { createSides } from './sides.js';
import { createInspect } from './inspect.js';
import { createVrFlow } from './vrflow.js';
import { createVrScene } from './vrscene.js';
import { createRig } from './rig.js';
import { drainPush } from './jet.js';
import { inDanger, seenByDriver, seenForStop, step, wheelSpots, SPAWN } from './stand.js';
import { STEP, BUTTON, MISTAKE, INFO, RESULT, PC, CUE, MIC, ENTRY_HOW, howTo, helpFor } from './vrtext.js';
import { keyTarget, keyOf } from './keys.js';
import { signalHand, signalAllowed } from './signalhand.js';
import { inRaiseZone, createGesture, gestureSignal, gestureActive } from './gesture.js';
import { createListener, createVoiceGate, createHeard, wordIn, speechAvailable } from './voice.js';
import { triggerCloses, shouldReplace } from './follow.js';
import { debugAllowed } from '../debugflag.js';

const canvas = document.getElementById('stage');
const startBox = document.getElementById('start');
const startMsg = document.getElementById('startMsg');
const btnVr = document.getElementById('enterVr');
const btnPc = document.getElementById('enterPc');
const btnMic = document.getElementById('enterMic');
const micMsg = document.getElementById('micMsg');
const howMsg = document.getElementById('howMsg');
const hudBox = document.getElementById('pcHud');
const hudState = document.getElementById('hudState');
const hudKeys = document.getElementById('hudKeys');
const hudHint = document.getElementById('hudHint');

const WALK_SPEED = 1.6;         // 歩く速さ（m/秒）
const BUMPER_AHEAD = 3.6;       // 車の位置から先端（バンパー）までの長さ
const STOP_LINE_ADVANCE = 0.92; // 止める目安（タイヤ約105度ぶん）
const FLOOR_SHIFT = 0.4;        // 床の泥の範囲を、止めた位置と前へ出した位置の間に合わせる
const DROP_Z = 1.3;             // タイヤの真下の位置（手前の面。反対の面は −1.3）
const DROP_SCALE = 0.35;        // タイヤの泥1区画ぶんが、床の1マスに対してどれだけの量か
const TIME_FULL = 300;          // 時間の点：ここまで満点（仮。人が遊んだ実測で直す）
const TIME_ZERO = 720;          // 時間の点：ここで0点（仮）
const SIGNAL_STATES = ['incoming', 'stopping', 'wash1', 'moving', 'short', 'wash2', 'ack', 'exit'];
const LIVE_STATES = ['incoming', 'stopping', 'moving', 'exit']; // 車が動く場面
const FLOOR_STATES = ['wash1', 'short', 'wash2', 'ack', 'exit', 'floor'];
const SIGNAL_LABEL = { 'signal:stop': BUTTON.stop, 'signal:forward': BUTTON.forward, 'signal:done': BUTTON.done };
const RAISE_GRACE = 0.8;        // 声の合図：手を下げてから、これだけの間は「上げていた」扱い（言い終わりに手が下がっても通す）
const nowSec = () => performance.now() / 1000;

async function boot() {
  if (!webglAvailable()) { startMsg.textContent = 'この機種では表示できません。'; return; }
  startMsg.textContent = '読み込んでいます…';

  const truck = createTruck();
  const sides = createSides();
  const floor = createFloor();
  const spots = wheelSpots();
  const inspect = createInspect(spots);
  const assets = await loadAssets({ farMud: true });
  const view = createVrScene(canvas, assets);
  const rig = createRig(view, canvas);
  const sound = createSound(window.AudioContext || window.webkitAudioContext || null);
  const debug = debugAllowed(location.search, location.hostname);

  let level = 3;               // ガンの段階（1＝直射 … 5＝拡散）
  let elapsed = 0;             // かかった時間（秒）
  let tireLeft = 0;            // 出場したときの、タイヤの洗い残し（0〜1）
  let lastResult = null;
  let bayStopX = 0;            // ①で止まった位置
  let busy = false;            // 合図のあとの動きの間は、次の合図を受けない
  let floorDone = false;
  let exitWaiter = null;
  let modal = null;            // 目の前に出している板（開いている間は時間を止める）
  let notice = null;           // 板に出す一言 { text, left }
  let raised = false;          // VR：左手を上げている
  let armed = true;            // VR：左手の合図を数えるか（文の板などの間に上げていた手は、いちど下げるまで数えない）
  const gesture = createGesture();

  // 声の合図：「ストップ」「やや前へ」「オーケー」。聞き取りが使えて、入口でマイクを許可したときだけ
  const gate = createVoiceGate();
  let xrReady = false;         // この機器でVRが使えるか（入口の表示に使う）
  let raisedAt = -Infinity;    // 最後に左手を上げていた時刻
  let lastHeard = null;        // 最後に聞こえた文 { text, at, word }
  const heardWords = [];       // 聞こえた合図の言葉（次のコマで、左手と合わせる）
  const heard = createHeard(); // ひと続きの発話で、同じ言葉を2回数えない
  const listener = createListener(window, {
    onText({ key, texts }) {
      const word = wordIn(texts);
      lastHeard = { text: String(texts[0] || '').trim(), at: nowSec(), word };
      drawMic();
      for (const w of heard.take(key, texts)) heardWords.push(w);
    },
    onState(state) {
      drawMic();
      if (state === 'blocked' && rig.vr) say(INFO.voiceOff, 8);
    },
  });
  const voiceMode = () => rig.vr && listener.active;
  // 入口の、声の合図の案内
  function drawMic() {
    // 声の聞き取りが無いブラウザ（Meta Quest など）では、何も出さない。合図は左手の動きで出す
    if (!speechAvailable(window)) { btnMic.hidden = true; micMsg.hidden = true; return; }
    micMsg.hidden = !xrReady;
    const st = listener.state;
    btnMic.hidden = !xrReady || st === 'on' || st === 'starting';
    micMsg.textContent = st === 'blocked' ? MIC.blocked : st === 'starting' ? MIC.starting
      : st === 'on' ? (lastHeard ? MIC.heard(lastHeard.text, !!lastHeard.word) : MIC.on) : MIC.idle;
  }
  btnMic.addEventListener('click', () => { sound.unlock(); listener.start(); });
  let spraying = false;
  let queue = Promise.resolve();
  let fault = null;            // 途中で起きたエラーの文（はじめの1つ）
  function report(err) {
    const text = String(err && err.message ? err.message : err).slice(0, 120);
    if (fault) return;
    fault = text;
    startMsg.textContent = CUE.error(text);
    console.error('VR版のエラー:', err);
  }
  window.addEventListener('error', (ev) => report(ev.error || ev.message));
  window.addEventListener('unhandledrejection', (ev) => report(ev.reason));

  const head = () => rig.head();
  let advanceFromX = 0;        // 「少し前へ」で車が動きはじめた位置
  // 合図が運転手に見えるか。前へ出している間（止める合図）は、動きはじめたときの車の位置からも見る
  const seenNow = () => {
    const p = head().pos;
    return flow.state === 'moving' ? seenForStop(p.x, p.z, truck.x, advanceFromX) : seenByDriver(p.x, p.z, truck.x);
  };

  const flow = createVrFlow({
    seen: seenNow,
    inspected: () => inspect.done(),
    advanceDeg: () => truck.advanceDeg,
  });

  function syncMud() { for (const id of sides.ids()) view.setMud(id, sides.amount(id)); }
  function say(text, seconds = 6) { notice = { text, left: seconds }; }

  // 目の前に板を出して、ボタンが押されるのを待つ
  // VR：板のボタンを指さなくても、右手の引き金で進める（その案内を、板の下に足す）
  function openModal(spec) {
    const shown = rig.vr ? { ...spec, lines: [...spec.lines, { text: INFO.triggerNext, color: '#9fb0cf' }] } : spec;
    return new Promise((resolve) => {
      modal = { resolve, spec: shown, at: performance.now() };
      view.openModal(shown);
    });
  }
  function closeModal(id) {
    const m = modal; modal = null;
    view.closeModal();
    if (m) m.resolve(id);
  }

  // 左手の板：今の手順・時間・状態と、合図のボタン
  function boardSpec() {
    const s = flow.state;
    const lines = [];
    if (notice) lines.push({ text: notice.text, color: '#ffe07a', bold: true });
    lines.push(`時間 ${formatTime(elapsed).replace(/\.\d$/, '')}　${INFO.nozzle(nozzleAt(level).name)}（${level}/${NOZZLE.length}）`);
    if (SIGNAL_STATES.includes(s)) {
      if (truck.sideBrake) lines.push({ text: `● ${INFO.sideBrake}`, color: '#ff8a80' });
      else if (LIVE_STATES.includes(s)) lines.push({ text: INFO.moving, color: '#ffe07a' });
      const ok = seenNow();
      lines.push({ text: ok ? `○ ${INFO.seenOk}` : `× ${INFO.seenNg}`, color: ok ? '#9be7b0' : '#c9d2e3' });
      if (rig.vr) lines.push({ text: voiceMode() ? INFO.voiceHow : INFO.signalHow, color: '#ffe07a' });
    }
    if (s === 'wash2') lines.push(INFO.inspect(inspect.count(), inspect.total));
    const signals = SIGNAL_STATES.includes(s) && !busy && signalAllowed(rig.mode, raised);
    // VRでは、合図は左手の動きで出す（板に合図のボタンは無い）。パソコンは、キー（Z・X・C）
    const rows = [rig.vr ? [] : [
      { id: 'signal:stop', label: BUTTON.stop, kind: 'signal', disabled: !signals },
      { id: 'signal:forward', label: BUTTON.forward, kind: 'signal', disabled: !signals },
      { id: 'signal:done', label: BUTTON.done, kind: 'signal', disabled: !signals },
    ], [{ id: 'help', label: BUTTON.help, kind: 'plain' }]];
    if (s === 'floor') rows[1].push({ id: 'finish', label: BUTTON.finish, kind: 'act' });
    return { title: STEP[s] || INFO.title, lines, buttonRows: rows };
  }

  // flow が返した effects を、順に場面の動きへ直す
  async function runEffect(effect) {
    if (effect.startsWith('truck:')) {
      const name = effect.slice(6);
      truck.command(name);
      if (name === 'resetIncoming') {
        sides.reset(); syncMud(); floor.reset(); inspect.reset(); view.clearWheelMarks(); floorDone = false;
        // はじめる／もう一度やる：時計を0に戻す（止めそこねてのやり直しでは戻さない）
        if (flow.mistakes === 0) { elapsed = 0; tireLeft = 0; view.setRoadMud(false); }
      }
      // 出場：タイヤに残した泥は、道路に落ちる
      if (name === 'exit' && flow.state === 'exit') {
        tireLeft = sides.leftover();
        if (tireLeft > 0.03) view.setRoadMud(true);
      }
      return;
    }
    if (effect.startsWith('mistake:')) {
      const code = effect.slice(8);
      sound.play('mistake');
      await openModal({ title: '間違い', lines: [MISTAKE[code]], buttonRows: [[{ id: 'ok', label: BUTTON.ok }]] });
      if (code === 'noStop') view.setRoadMud(false);
      return;
    }
    switch (effect) {
      case 'driver:ack':
        view.pose('driver', 'ack');
        sound.play('ack');
        view.bubble('driver', INFO.driverAck, 1500);
        setTimeout(() => view.pose('driver', 'idle'), 1300);
        break;
      case 'guard:ok':
        view.pose('guard', 'ok');
        sound.play('ack');
        view.bubble('guard', INFO.guardOk, 2600);
        setTimeout(() => view.pose('guard', 'idle'), 4000);
        break;
      case 'player:reset':
        rig.place(SPAWN.x, SPAWN.z, SPAWN.yawDeg);
        break;
      case 'road:mud':
        view.setRoadMud(true);
        // ①で止めなかったとき：道路へ出ていく所まで見せてから、文を出す
        if (flow.state === 'incoming') {
          truck.command('exit');
          await new Promise((resolve) => { exitWaiter = resolve; });
        }
        break;
      case 'floor:start':
        say(rig.vr ? CUE.floorStart : 'ダンプが出ました。床の泥を、排水溝へ向かって洗い流します。', rig.vr ? 14 : 10);
        break;
      case 'result': {
        const floorLeft = floorLeftover(floor);
        const r = score({ seconds: elapsed, mistakes: flow.mistakes, tireLeft, floorLeft, timeFull: TIME_FULL, timeZero: TIME_ZERO });
        lastResult = { ...r, seconds: elapsed, tireLeft, floorLeft };
        sound.play('result', r.rank);
        const lines = [
          { text: `ランク ${r.rank}`, big: true, color: '#f6c21c' },
          { text: RESULT.rankWord[r.rank], bold: true },
          RESULT.time(formatTime(elapsed)),
          RESULT.penalty(flow.mistakes, r.penaltySeconds),
          RESULT.tireLeft(Math.round(tireLeft * 100)),
          RESULT.floorLeft(Math.round(floorLeft * 100)),
        ];
        openModal({ title: RESULT.title, lines, buttonRows: [[{ id: 'retry', label: BUTTON.retry }]] }).then(() => dispatch('retry'));
        break;
      }
    }
  }

  function dispatch(event) {
    const before = flow.state;
    const beforeX = truck.x;
    const result = flow.dispatch(event);
    if (flow.state === 'moving' && before !== 'moving') advanceFromX = beforeX;
    // 道路の泥は、間違いの文より先に見せる
    const effects = [...result.effects].sort((a, b) => (b === 'road:mud') - (a === 'road:mud'));
    if (effects.length === 0 && flow.state === before) return queue;
    if (flow.state !== before) {
      // VR：はじめの説明の板は出さない。入ってくる所で、やることを目の前に出す
      if (rig.vr && flow.state === 'incoming') say(voiceMode() ? CUE.vStart : CUE.start, 14);
      if (flow.state === 'wash1' && before === 'stopping') say('サイドブレーキが引かれました。タイヤのそばへ行って洗います。');
      if (flow.state === 'wash2') say('止まりました。出てきた泥を洗い、6本を目で確認します。');
      if (flow.state === 'short') say('まだ泥が出てきていません。もう一度「少し前へ」。');
    }
    queue = queue.then(async () => {
      busy = true;
      for (const effect of effects) await runEffect(effect);
      if (flow.state === 'ack') setTimeout(() => dispatch('anim:done'), 1500);
      busy = false;
    });
    return queue;
  }

  // 板のボタンを押した
  function click(panel, id) {
    sound.unlock();
    if (panel === 'modal') { sound.play('click'); closeModal(id); return; }
    if (modal) return;
    if (id === 'help') {
      sound.play('click');
      const h = helpFor(flow.state, { vr: rig.vr, inspected: inspect.count(), total: inspect.total });
      const lines = h.lines.length ? h.lines : [INFO.lead];
      openModal({ title: h.title || BUTTON.help, lines, buttonRows: [[{ id: 'close', label: BUTTON.close, kind: 'plain' }]] });
      return;
    }
    if (busy) return;
    if (SIGNAL_LABEL[id] && !signalAllowed(rig.mode, raised || nowSec() - raisedAt < RAISE_GRACE)) return;   // VR：左手を上げていない合図は、通さない
    if (SIGNAL_LABEL[id]) {
      sound.play('whistle');
      say(`合図：${SIGNAL_LABEL[id]}`, 2);
      const pose = signalHand(rig.mode, id);   // 合図は、左手を上げて運転手に見せる
      if (pose) view.raiseHand(pose);
    }
    dispatch(id);
  }

  // パソコン：キーで、板のボタンと同じことをする
  function pressKey(code) {
    if (rig.mode !== 'desktop') return false;
    const t = keyTarget(code, { board: boardSpec(), modal: modal ? modal.spec : null, modalAgeMs: modal ? performance.now() - modal.at : Infinity });
    if (!t) return false;
    click(t.panel, t.id);
    return true;
  }
  window.addEventListener('keydown', (ev) => { if (!ev.repeat && pressKey(ev.code)) ev.preventDefault(); });

  // パソコン：今の手順と操作の一覧を、画面にいつも出す（パソコンでは、合図の板は出さない）
  let hudKey = '';
  const div = (cls, text) => { const d = document.createElement('div'); if (cls) d.className = cls; d.textContent = text; return d; };
  function drawHud() {
    const on = rig.mode === 'desktop';
    hudBox.hidden = !on;
    if (!on) return;
    const spec = boardSpec();
    const rows = spec.buttonRows.flat().filter((b) => keyOf(b.id));
    const hint = modal ? PC.hintModal : (document.pointerLockElement === canvas ? '' : PC.hintLock);
    const key = JSON.stringify([spec.title, spec.lines, rows.map((b) => [b.id, !!b.disabled]), hint]);
    if (key === hudKey) return;
    hudKey = key;
    hudState.replaceChildren(div('t', spec.title), ...spec.lines.map((l) => {
      const d = div('', typeof l === 'string' ? l : l.text);
      if (l.color) d.style.color = l.color;
      if (l.bold) d.style.fontWeight = 'bold';
      return d;
    }));
    const list = [...PC.guide.map(([k, v]) => [k, v, false])];
    for (const b of rows) list.push([keyOf(b.id), b.kind === 'signal' ? PC.signal(b.label) : b.label, !!b.disabled]);
    list.push([...PC.esc, false]);
    hudKeys.replaceChildren(...list.flatMap(([k, v, off]) => [div(off ? 'k off' : 'k', k), div(off ? 'off' : '', v)]));
    hudHint.textContent = hint;
  }

  // はじめの板
  async function intro() {
    await openModal({ title: INFO.title, lines: [INFO.lead, ...howTo(rig.vr, { voice: voiceMode() })], buttonRows: [[{ id: 'start', label: BUTTON.start }]] });
    dispatch('start');
  }

  async function enter() {
    startBox.hidden = true;
    sound.unlock();
    if (flow.state !== 'intro' || modal) return; // 途中でVRを抜けて戻ったときは、そのまま続ける
    // VRは、頭の位置が届いてから立ち位置を決める（届く前に決めると、向きと位置がずれる）
    if (rig.vr) await rig.whenPosed(4000);
    if (flow.state !== 'intro' || modal) return;
    rig.place(SPAWN.x, SPAWN.z, SPAWN.yawDeg);
    // VR：はじめの説明の板は出さず、すぐ始める（2026-12-10 実機：板を押さないと始まらず、進まなかった）
    if (rig.vr) dispatch('start'); else intro();
  }

  btnPc.addEventListener('click', () => { rig.startDesktop(); enter(); rig.lockPointer(); });
  btnVr.addEventListener('click', async () => {
    try {
      await rig.startXR();
      enter();
    } catch (err) {
      startMsg.textContent = 'VRを始められませんでした。ゴーグルのブラウザで開いているか、確かめてください。';
      console.warn('VRを始められない:', err && err.message ? err.message : err);
    }
  });
  rig.onExit(() => { startBox.hidden = false; startMsg.textContent = 'VRを終えました。続けるときは、もう一度押します。'; });

  // 入口：この機器でVRが使えるか
  const xrOk = !!(navigator.xr && await navigator.xr.isSessionSupported('immersive-vr').catch(() => false));
  btnVr.hidden = !xrOk;
  xrReady = xrOk;
  howMsg.textContent = ENTRY_HOW.join('\n');
  howMsg.hidden = !xrOk;
  drawMic();
  const touchOnly = matchMedia('(pointer: coarse)').matches && !matchMedia('(pointer: fine)').matches;
  btnPc.hidden = touchOnly && !debug;
  startMsg.textContent = xrOk
    ? 'コントローラーを両手に持って、「VRで遊ぶ」を押します。まわりに物がない所で、立って遊びます。'
    : touchOnly
      ? 'この機器のブラウザは、VRに対応していません。Meta Quest などのVRゴーグルのブラウザで開いてください。'
      : 'このブラウザは、VRに対応していません。パソコンのマウスとキーで試せます。VRで遊ぶときは、Meta Quest などのゴーグルのブラウザで開いてください。';

  const resize = () => view.resize(window.innerWidth, window.innerHeight);
  window.addEventListener('resize', resize);
  resize();

  view.setTruck({ x: truck.x, wheelDeg: truck.wheelDeg, sideBrake: false });
  view.setFloorLayer({ offsetX: bayStopX + FLOOR_SHIFT, cells: floor.cells });
  view.panels.board.set(boardSpec());

  // コマ数を見張り、足りないときは影をやめて軽くする（一度だけ）
  const probe = { frames: 0, sec: 0, slow: 0, fps: 0, done: false };
  function measure(rawDt) {
    if (probe.done || flow.state === 'intro') return;
    probe.frames += 1; probe.sec += rawDt;
    if (probe.sec < 2) return;
    probe.fps = probe.frames / probe.sec;
    probe.slow = probe.fps < (rig.vr ? 50 : 24) ? probe.slow + 1 : 0;
    probe.frames = 0; probe.sec = 0;
    if (probe.slow >= 2) { probe.done = true; view.setQuality('low'); }
  }

  if (debug) {
    window.__vr = {
      flow, truck, sides, floor, inspect, rig, view, sound, click, spots,
      get level() { return level; }, set level(n) { level = n; },
      get busy() { return busy; }, get modal() { return modal ? view.panels.modal.spec : null; },
      get elapsed() { return elapsed; }, get result() { return lastResult; }, get probe() { return probe; },
      get spraying() { return spraying; }, get bayStopX() { return bayStopX; }, pressKey,
      get hand() { return view.hand; }, get raised() { return raised; }, get armed() { return armed; }, get cue() { return view.cue; }, board: boardSpec,
      get voice() { return { mode: voiceMode(), state: listener.state, heard: lastHeard }; },
      head: () => { const h = head(); return { x: h.pos.x, y: h.pos.y, z: h.pos.z, dx: h.dir.x, dy: h.dir.y, dz: h.dir.z }; },
      seen: seenNow,
      loaded: assets.loaded, mud: assets.mudMeshes,
    };
  }

  let last = performance.now();
  function frame(now) {
    const rawDt = Math.max(0, (now - last) / 1000);
    const dt = Math.min(rawDt, 0.1);
    last = now;
    const inp = rig.update();
    const aim = rig.aim();
    const lh = rig.leftHand();
    raised = lh ? inRaiseZone(lh, raised) : false;

    // 板を指しているか。指している間は、引き金は「押す」
    const ui = rig.mode === 'none' ? null : view.pointAt(aim.origin, aim.dir);
    view.panels.board.hover(ui && ui.panel === 'board' ? ui.id : null);
    view.panels.modal.hover(ui && ui.panel === 'modal' ? ui.id : null);
    view.setPointer(ui ? ui.point : null, ui && aim.hand ? aim.origin : null);
    if (inp.triggerDown && ui && ui.id) click(ui.panel, ui.id);
    else if (inp.triggerDown && modal && rig.vr) {
      // VR：文の板は、どこへ向けて引き金を引いても進む（出てすぐは受けない）
      const first = modal.spec.buttonRows.flat()[0];
      if (first && triggerCloses(performance.now() - modal.at)) click('modal', first.id);
    } else if (inp.triggerDown && modal) pressKey('Enter'); // パソコン：文の板は、どこをクリックしても進む
    // VR：文の板は、どちらを向いていても頭の前に来る
    if (rig.vr && modal && shouldReplace(view.modalOff())) view.placeModal();

    // ガンの切り替え（進行とは別。いつでも受ける）
    // 左手を上げている間（合図の間）は、傾きで切り替えない
    if (inp.nozzleSet && !(rig.vr && raised)) level = inp.nozzleSet;
    if (inp.nozzleStep) level = Math.min(NOZZLE.length, Math.max(1, level + inp.nozzleStep));
    view.setLever(level);

    const hidden = document.hidden && !rig.vr;
    const paused = hidden || !!modal || rig.mode === 'none';

    // VR：合図。声が使えるときは、左手を上げて声で（「ストップ」「やや前へ」「オーケー」）。
    // 使えないときは、左手の動きだけで（上げたまま止める＝「止まれ」「洗浄完了」、手招き＝「少し前へ」）
    if (rig.vr) {
      let cue = null;
      let weak = false;      // 弱い案内（場面の一言があれば、そちらを出す）
      const active = !paused && !busy && gestureActive(flow.state);
      const atFloor = flow.state === 'floor';   // 床を洗う場面：車はいない。上げて止めると「洗い終わり」
      const now = nowSec();
      if (raised) raisedAt = now;
      if (voiceMode() && !atFloor) {
        armed = true;
        // 手招きしているかを見る（止めただけでは、合図にしない）
        if (raised && active) gesture.step({ dt, pos: lh.pos, pitchDeg: lh.pitchDeg }); else gesture.reset();
        const hand = { raised: raised || now - raisedAt < RAISE_GRACE, waveAgo: gesture.waveAge() };
        // 運転手から見えない所で左手を上げても、合図にならない（左手の動きの合図と同じ。間違いにも数えない）
        const unseen = active && raised && !seenNow();
        let id = null;
        if (active && !unseen) {
          for (const w of heardWords) id = gate.hear(w, now, hand) || id;
          id = id || gate.step(now, hand);
        } else gate.reset();
        heardWords.length = 0;
        if (id) click('board', id);
        const hint = active ? gate.hint(now) : null;
        if (unseen) cue = CUE.unseen;
        else if (hint === 'raise') cue = CUE.vRaise;
        else if (hint === 'wave') cue = CUE.vWave;
        else if (raised && active) {
          cue = lastHeard && !lastHeard.word && now - lastHeard.at < 2.5 ? CUE.heard(lastHeard.text)
            : gestureSignal('hold', flow.state) === 'signal:stop' ? CUE.vMoving : CUE.vStopped;
        }
      } else {
        heardWords.length = 0;
        if (!raised) { armed = true; gesture.reset(); }
        else if (!active) { armed = false; gesture.reset(); }
        else if (!armed) { cue = CUE.lower; weak = true; }
        else if (!atFloor && !seenNow()) { gesture.reset(); cue = CUE.unseen; }   // 見えない所では、合図にならない（間違いにも数えない）
        else {
          cue = atFloor ? CUE.floor : gestureSignal('hold', flow.state) === 'signal:stop' ? CUE.moving : CUE.stopped;
          const id = gestureSignal(gesture.step({ dt, pos: lh.pos, pitchDeg: lh.pitchDeg }), flow.state);
          if (id) click('board', id);
        }
      }
      // 左手を上げている間の合図の案内は、場面の一言より先に出す
      const line = cue && !weak ? cue : notice ? notice.text : cue;
      view.setCue(modal ? null : fault ? CUE.error(fault) : line);
      rig.setBoardOn(!raised);
      view.setHandOff(raised);
    } else {
      view.setCue(null);
      view.setHandOff(false);
    }
    spraying = false;
    if (!paused) {
      measure(rawDt);
      const s = flow.state;
      if (s !== 'intro' && s !== 'result') elapsed += dt;
      if (notice) { notice.left -= dt; if (notice.left <= 0) notice = null; }

      // 歩く・向きを変える
      if (inp.turn) rig.turnBy(inp.turn);
      if (inp.moveX || inp.moveZ) {
        const p = head().pos;
        const next = step({ x: p.x, z: p.z }, { x: p.x + inp.moveX * WALK_SPEED * dt, z: p.z + inp.moveZ * WALK_SPEED * dt }, truck.x);
        rig.shift(next.x - p.x, next.z - p.z);
      }

      for (const ev of truck.update(dt)) {
        if (ev === 'stopped') {
          if (flow.state === 'stopping') bayStopX = truck.x;
          dispatch('truck:stopped');
        } else if (ev === 'overrun') {
          dispatch('truck:overrun');
        } else if (ev === 'exited') {
          if (exitWaiter) { const r = exitWaiter; exitWaiter = null; r(); }
          else dispatch('anim:done');
        }
      }
      sides.setRotation(truck.wheelDeg);

      // 動いている車に近づいたら間違い
      const h = head();
      if (!busy && !truck.sideBrake && LIVE_STATES.includes(flow.state) && inDanger(h.pos.x, h.pos.z, truck.x)) dispatch('danger');

      // 水：板を指していないときに引き金を引くと出る
      if (inp.trigger && !ui && flow.state !== 'intro' && flow.state !== 'result') {
        spraying = true;
        const jet = view.castJet(aim.origin, aim.dir, level);
        for (const id of jet.ids) sides.spray(id, dt, jet.jet.pressure);
        // 床：車が洗浄場に止まってから（泥の範囲の位置が決まってから）流せる
        if (jet.floor && FLOOR_STATES.includes(flow.state)) {
          const push = jet.jet.floorPush * drainPush(aim.dir.x, aim.dir.z);
          if (push > 0) floor.sprayAt(jet.floor.x, jet.floor.z, dt, { reach: jet.jet.floorReach, push });
        }
        view.showJet(rig.tip(view.GUN_LENGTH), jet.target, jet.jet.radius);
      } else {
        view.hideJet();
      }

      // ④ 目で確認：出てきた所を洗う場面で、タイヤを近くで見る
      if (flow.state === 'wash2') {
        for (const id of inspect.look(h.pos, h.dir, truck.x, dt)) {
          view.setWheelMark(id, true); sound.play('click');
          if (rig.vr) say(INFO.inspect(inspect.count(), inspect.total), 3);
        }
      }

      if (sides.consumeChanged()) syncMud();
      // タイヤから落ちた泥は、そのタイヤの真下の床にたまる
      const fell = sides.takeDropped();
      for (const [side, z] of [['near', DROP_Z], ['far', -DROP_Z]]) {
        for (const [wheel, amount] of Object.entries(fell[side])) {
          if (amount > 0) floor.deposit(truck.x + AXLE_X[wheel] - (bayStopX + FLOOR_SHIFT), z, amount * DROP_SCALE);
        }
      }
      view.setFloorLayer({ offsetX: bayStopX + FLOOR_SHIFT, cells: floor.cells });
      if (flow.state === 'floor' && !floorDone && floor.remaining() === 0) {
        floorDone = true;
        setTimeout(() => dispatch('floor:clean'), 1300);
      }

      const showLine = ['wash1', 'moving', 'short'].includes(flow.state);
      view.setStopLine(showLine ? bayStopX + BUMPER_AHEAD + STOP_LINE_ADVANCE : null);
      view.setTruck({ x: truck.x, wheelDeg: truck.wheelDeg, sideBrake: truck.sideBrake });
      sound.engine(truck.speed, truck.x < 17 && !['intro', 'floor', 'result'].includes(flow.state));
      view.update(dt);
    } else {
      view.hideJet();
      view.update(0);
    }
    view.stepHand(hidden ? 0 : dt);
    sound.spray(spraying, level);
    view.panels.board.set(boardSpec());
    drawHud();
    view.stepCue(rawDt);
    view.render();
  }
  // 途中でこわれても、画面は出しつづけ、何が起きたかを目の前に出す（実機では、ほかに知る方法が無い）
  function safeFrame(now) {
    try { frame(now); } catch (err) {
      report(err);
      try { view.setCue(CUE.error(fault)); view.stepCue(0); view.render(); } catch { /* 絵も出せない */ }
    }
  }
  view.renderer.setAnimationLoop(safeFrame);
}

boot();
