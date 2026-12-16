// VR版の、部品をつなぐ所。進行（vrflow）の結果を、場面の動きに直す。

import { createTruck, AXLE_X } from '../truck.js';
import { createFloor } from '../floor.js';
import { loadAssets } from '../assets.js';
import { floorLeftover, score, formatTime } from '../score.js';
import { createSound } from '../sound.js';
import { nozzleAt, NOZZLE } from '../nozzle.js';
import { webglAvailable } from '../scene.js';
import { createSides } from './sides.js';
import { createVrFlow } from './vrflow.js';
import { createVrScene } from './vrscene.js';
import { createRig } from './rig.js';
import { drainPush } from './jet.js';
import { inDanger, seenByDriver, seenForStop, step, SPAWN } from './stand.js';
import { hoseGuard, hoseRule, inFront, createWarner } from './hoserule.js';
import { STEP, BUTTON, MISTAKE, NOTE, INFO, RESULT, PC, CUE, ENTRY_HOW, HOSE_WARN, howTo, helpFor } from './vrtext.js';
import { keyTarget, keyOf } from './keys.js';
import { signalHand, signalAllowed } from './signalhand.js';
import { inRaiseZone, createGesture, gestureSignal, gestureActive } from './gesture.js';
import { triggerCloses, shouldReplace } from './follow.js';
import { createFpsMeter, fpsLine } from './fps.js';
import { turnStep } from './turn.js';
import { debugAllowed } from '../debugflag.js';

const canvas = document.getElementById('stage');
const startBox = document.getElementById('start');
const startMsg = document.getElementById('startMsg');
const btnVr = document.getElementById('enterVr');
const btnPc = document.getElementById('enterPc');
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

async function boot() {
  if (!webglAvailable()) { startMsg.textContent = 'この機種では表示できません。'; return; }
  startMsg.textContent = '読み込んでいます…';

  const truck = createTruck();
  const sides = createSides();
  const floor = createFloor();
  const assets = await loadAssets({ farMud: true, wideSite: true, real: true });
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
  const warner = createWarner(); // ダンプの前を横切ろうとしたときの警告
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
      if (rig.vr) lines.push({ text: INFO.signalHow, color: '#ffe07a' });
    }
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
        sides.reset(); syncMud(); floor.reset(); floorDone = false;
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
        // 「洗浄完了」が通った：泥を残したまま出すときは、知らせる（止めない。残した分は、結果の点が下がる）
        if (flow.state === 'ack') { const left = Math.round(sides.leftover() * 100); if (left >= 1) say(NOTE.leftover(left), 8); }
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
        view.layHose(); warner.reset();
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
        const speed = fpsLine(meter, probe.done);      // 実機で重くなっていないかを見るため
        if (speed) lines.push(speed);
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
      if (rig.vr && flow.state === 'incoming') say(CUE.start, 14);
      if (flow.state === 'wash1' && before === 'stopping') say('サイドブレーキが引かれました。タイヤのそばへ行って洗います。');
      if (flow.state === 'wash2') say('止まりました。出てきた泥を洗います。洗い終えたら「洗浄完了」の合図を出します。');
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
      const h = helpFor(flow.state, { vr: rig.vr });
      const lines = h.lines.length ? h.lines : [INFO.lead];
      openModal({ title: h.title || BUTTON.help, lines, buttonRows: [[{ id: 'close', label: BUTTON.close, kind: 'plain' }]] });
      return;
    }
    if (busy) return;
    if (SIGNAL_LABEL[id] && !signalAllowed(rig.mode, raised)) return;   // VR：左手を上げていない合図は、通さない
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
    await openModal({ title: INFO.title, lines: [INFO.lead, ...howTo(rig.vr)], buttonRows: [[{ id: 'start', label: BUTTON.start }]] });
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
    // VR：はじめの説明の板は出さず、すぐ始める（2026-12-09 実機：板を押さないと始まらず、進まなかった）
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
  howMsg.textContent = ENTRY_HOW.join('\n');
  howMsg.hidden = !xrOk;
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
  const meter = createFpsMeter();
  const probe = { slow: 0, fps: 0, done: false, meter };
  function measure(rawDt) {
    if (flow.state === 'intro' || flow.state === 'result') return;
    const fps = meter.add(rawDt);
    if (fps === null) return;
    probe.fps = fps;
    if (probe.done) return;
    probe.slow = probe.fps < (rig.vr ? 50 : 24) ? probe.slow + 1 : 0;
    if (probe.slow >= 2) { probe.done = true; view.setQuality('low'); }
  }

  if (debug) {
    window.__vr = {
      flow, truck, sides, floor, rig, view, sound, click,
      get level() { return level; }, set level(n) { level = n; },
      get busy() { return busy; }, get modal() { return modal ? view.panels.modal.spec : null; },
      get elapsed() { return elapsed; }, get result() { return lastResult; }, get probe() { return probe; },
      get spraying() { return spraying; }, get bayStopX() { return bayStopX; }, pressKey,
      get hand() { return view.hand; }, get raised() { return raised; }, get armed() { return armed; }, get cue() { return view.cue; }, board: boardSpec,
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

    // VR：合図は、左手の動きだけで出す。上げたまま止める＝「止まれ」「洗浄完了」。
    // 手招き＝振っている間だけ前へ出て、やめる（手を止める・下げる）と止まる（2026-12-09）
    if (rig.vr) {
      let cue = null;
      let weak = false;      // 弱い案内（場面の一言があれば、そちらを出す）
      const active = !paused && !busy && gestureActive(flow.state);
      const atFloor = flow.state === 'floor';   // 床を洗う場面：車はいない。上げて止めると「洗い終わり」
      if (flow.state === 'moving') {
        // 前へ出している間：振っている間だけ進む。やめたら止まる。止めた手は、いちど下げるまで「洗浄完了」に数えない
        if (!paused && !busy) {
          if (raised) gesture.step({ dt, pos: lh.pos, pitchDeg: lh.pitchDeg });
          if (!raised || !gesture.waving()) { armed = !raised; gesture.reset(); sound.play('whistle'); dispatch('wave:end'); }
          else cue = CUE.waving;
        }
      } else if (!raised) { armed = true; gesture.reset(); }
      else if (!active) { armed = false; gesture.reset(); }
      else if (!atFloor && !seenNow()) { gesture.reset(); cue = CUE.unseen; }   // 見えない所では、合図にならない（間違いにも数えない）
      else {
        // 上げたままだった手（文の板のあと・車を止めたあと）は、いちど下げるまで「止める」に数えない。手招きは、いつでも受ける
        const stoppedCar = gestureSignal('hold', flow.state) === 'signal:done';
        if (armed) cue = atFloor ? CUE.floor : stoppedCar ? CUE.stopped : CUE.moving;
        else if (stoppedCar) cue = CUE.again;
        else { cue = CUE.lower; weak = true; }
        const g = gesture.step({ dt, pos: lh.pos, pitchDeg: lh.pitchDeg });
        const id = g === 'hold' && !armed ? null : gestureSignal(g, flow.state);
        if (id) click('board', id);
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
      let blocked = null;
      const turn = turnStep(inp.turnStick, dt);
      if (turn) rig.turnBy(turn);
      if (inp.moveX || inp.moveZ) {
        const p = head().pos;
        let next = step({ x: p.x, z: p.z }, { x: p.x + inp.moveX * WALK_SPEED * dt, z: p.z + inp.moveZ * WALK_SPEED * dt }, truck.x);
        // ホース：ダンプの前は横切れない。反対の面では、ホースの長さより先へ行けない
        const rule = hoseRule(flow.state, truck.sideBrake);
        if (rule) {
          const g = hoseGuard({ x: p.x, z: p.z }, next, truck.x, rule);
          if (g.why) blocked = g.why;
          next = step({ x: p.x, z: p.z }, g, truck.x);
        }
        rig.shift(next.x - p.x, next.z - p.z);
      }

      // 横切ろうとしたら、警告と指導の文を出す（間違いには数えない）。VRで、部屋の中を実際に歩いて入ったときも出す
      {
        const p = head().pos; const rule = hoseRule(flow.state, truck.sideBrake);
        if (rule && inFront(p, truck.x, rule)) blocked = 'front';
        if (warner.step({ why: rule ? blocked : null, x: p.x, z: p.z }) && !modal) {
          sound.play('mistake');
          openModal({ ...HOSE_WARN, buttonRows: [[{ id: 'ok', label: BUTTON.ok }]] });
        }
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
    if (rig.mode !== 'none' && !hidden) view.stepHose(rawDt);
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
