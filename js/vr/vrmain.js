// VR版の、部品をつなぐ所。進行（vrflow）の結果を、場面の動きに直す。

import { createTruck } from '../truck.js';
import { createBayFloor } from '../bayfloor.js';
import { loadAssets } from '../assets.js';
import { score } from '../score.js';
import { createSound } from '../sound.js';
import { NOZZLE } from '../nozzle.js';
import { webglAvailable } from '../scene.js';
import { createSides } from './sides.js';
import { createVrFlow } from './vrflow.js';
import { createVrScene } from './vrscene.js';
import { createRig } from './rig.js';
import { drainPush } from './jet.js';
import { createWalkGate, inDanger, onLine, seenByDriver, seenForStop, step, SPAWN } from './stand.js';
import { hoseGuard, hoseRule, inFront, createWarner } from './hoserule.js';
import { ENTRY_HOW, UNSAFE, errorText, resultText } from './vrtext.js';
import { keyTarget } from './keys.js';
import { signalHand, signalAllowed } from './signalhand.js';
import { inRaiseZone, createGesture, gestureSignal, gestureActive } from './gesture.js';
import { createFpsMeter, fpsLine } from './fps.js';
import { turnStep } from './turn.js';
import { debugAllowed } from '../debugflag.js';
import { createPractice } from './practice.js';
import { mayStay } from './lesson.js';

const canvas = document.getElementById('stage');
const startBox = document.getElementById('start');
const startMsg = document.getElementById('startMsg');
const btnVr = document.getElementById('enterVr');
const btnPc = document.getElementById('enterPc');
const howMsg = document.getElementById('howMsg');
const btnAgain = document.getElementById('again');

const WALK_SPEED = 1.6;         // 歩く速さ（m/秒）
const TIME_FULL = 300;          // 時間の点：ここまで満点（仮。人が遊んだ実測で直す）
const TIME_ZERO = 720;          // 時間の点：ここで0点（仮）
const ROAD_MUD = 0.03;          // これを超えて残すと、道路に泥が落ちる
const LIVE_STATES = ['incoming', 'stopping', 'moving', 'exit']; // 車が動く場面
const JUMP = ['player:reset', 'truck:resetIncoming', 'truck:resetBeforeAdvance'];   // 景色が急に変わる動き。目の前を一瞬暗くして、その間に行う
const MUD_LOOK_MS = 2500;       // 止めなかったとき、道路の泥を見せておく時間
const RESULT_WAIT_MS = 2500;    // 終わってから、VRを閉じるまで（結果の音を聞く間）
const HIDDEN_SEC = 0.8;         // 見えない所で手を挙げて、これだけたったら、不安全行動の表示を出して、結果にも書く
const DARK_SEC = 0.25;          // 暗くする・明るくするのにかける時間（秒）

async function boot() {
  if (!webglAvailable()) { startMsg.textContent = 'この機種では表示できません。'; return; }
  startMsg.textContent = '読み込んでいます…';

  const truck = createTruck();
  const sides = createSides();
  const floor = createBayFloor({ sides: 2 });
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
  const walk = createWalkGate();
  let busy = false;            // 合図のあとの動きの間は、次の合図を受けない
  let looking = false;         // 止めなかったあと、道路の泥を見せている間（時間に数えない）
  let notes = {};              // 間違えた内容と、その回数（終わったあと、入口のページに出す）
  let hiddenSec = 0;           // VR：見えない所で手を挙げている時間
  let floorDone = false;
  let exitWaiter = null;
  let fromLesson = false;      // 練習から、そのまま本番に入った
  let dark = { now: 0, to: 0, done: null };   // 目の前の暗さ（0＝見える、1＝真っ暗）。暗い間は時間を止める
  let raised = false;          // VR：左手を上げている
  let armed = true;            // VR：左手の合図を数えるか（合図のあと上げたままの手は、いちど下げるまで数えない）
  const gesture = createGesture();
  const warner = createWarner(); // ダンプの前を横切ろうとしたことに、1回ずつ気づく
  let spraying = false;
  let queue = Promise.resolve();
  let fault = null;            // 途中で起きたエラーの文（はじめの1つ）
  function report(err) {
    const text = String(err && err.message ? err.message : err).slice(0, 120);
    if (fault) return;
    fault = text;
    startMsg.textContent = errorText(text);
    view.showError(errorText(text));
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
    practice: () => practice.active,
  });
  // 先輩：本番の前の練習だけ、横について教える
  const unsafe = (id) => { if (UNSAFE[id]) view.showUnsafe(id, UNSAFE[id]); };      // 不安全行動なら、目の前に表示を出す
  const practice = createPractice({ view, truck, sides, floor, flow, sound, dispatch: (e) => dispatch(e), unsafe });
  practice.load();

  const note = (id) => { notes[id] = (notes[id] || 0) + 1; };

  function syncMud() { for (const id of sides.ids()) view.setMud(id, sides.amount(id)); }
  // 目の前を暗くする（1）・明るくする（0）。終わるまで待つ
  function shade(to) { return new Promise((resolve) => { dark.done?.(); dark = { now: dark.now, to, done: resolve }; }); }
  function stepShade(dt) {
    if (dark.now === dark.to && !dark.done) return;
    dark.now = dark.to > dark.now ? Math.min(dark.to, dark.now + dt / DARK_SEC) : Math.max(dark.to, dark.now - dt / DARK_SEC);
    view.setDark(dark.now);
    if (dark.now === dark.to && dark.done) { const r = dark.done; dark.done = null; r(); }
  }

  // flow が返した effects を、順に場面の動きへ直す
  async function runEffect(effect) {
    if (effect === 'truck:practice') { sides.keepOnly('near', ['front', 'rear1']); syncMud(); return; }   // 練習の車：手前の2本だけ泥が付いている
    if (effect.startsWith('truck:')) {
      const name = effect.slice(6);
      truck.command(name);
      if (name === 'resetIncoming') {
        sides.reset(); syncMud(); floor.reset(); floorDone = false;
        // はじめる／もう一度やる：時計を0に戻す（止めそこねてのやり直しでは戻さない）
        if (flow.mistakes === 0) { elapsed = 0; tireLeft = 0; notes = {}; }
        view.setRoadMud(false);
        if (!practice.active) practice.leave();      // 本編に、先輩はいない
      }
      // 出場：タイヤに残した泥は、道路に落ちる
      if (name === 'exit' && flow.state === 'exit') {
        tireLeft = sides.leftover();
        if (tireLeft > ROAD_MUD && !practice.active) view.setRoadMud(true);
      }
      return;
    }
    if (effect.startsWith('mistake:')) {
      const code = effect.slice(8);
      unsafe(code);
      if (practice.active) { if (['nearMoving', 'approachEarly', 'onLine'].includes(code)) practice.danger(code === 'onLine' ? 'line' : 'danger'); return; }
      sound.play('mistake'); note(code);
      if (code === 'noStop') { looking = true; await new Promise((resolve) => { setTimeout(resolve, MUD_LOOK_MS); }); looking = false; }
      return;
    }
    switch (effect) {
      case 'driver:ack':
        view.pose('driver', 'ack');
        sound.play('ack');
        setTimeout(() => view.pose('driver', 'idle'), 1300);
        break;
      case 'guard:ok':
        view.pose('guard', 'ok');
        sound.play('ack');
        setTimeout(() => view.pose('guard', 'idle'), 4000);
        break;
      case 'player:reset': {
        // 練習から本番へ：もう合図の位置にいるときは、そのまま（急に景色を動かさない）
        const p = head().pos;
        if (fromLesson && mayStay(p)) break;
        rig.place(SPAWN.x, SPAWN.z, SPAWN.yawDeg); walk.shut();
        view.layHose(); warner.reset();
        break;
      }
      case 'road:mud':
        view.setRoadMud(true);
        // ①で止めなかったとき：道路へ出ていく所まで見せる
        if (flow.state === 'incoming') {
          truck.command('exit');
          await new Promise((resolve) => { exitWaiter = resolve; });
        }
        break;
      case 'result': {
        const floorLeft = floor.leftover();
        const r = score({ seconds: elapsed, mistakes: flow.mistakes, tireLeft, floorLeft, timeFull: TIME_FULL, timeZero: TIME_ZERO });
        lastResult = { ...r, seconds: elapsed, mistakes: flow.mistakes, tireLeft, floorLeft };
        sound.play('result', r.rank);
        setTimeout(closeVr, RESULT_WAIT_MS);
        break;
      }
    }
  }

  // 終わったあと：目の前を暗くしてVRを閉じ、入口のページに結果を出す
  async function closeVr() {
    if (flow.state !== 'result' || rig.mode === 'none') return;      // もうゴーグルを外している
    await shade(1); await rig.leave();
  }

  function dispatch(event) {
    const before = flow.state;
    const beforeX = truck.x;
    if (event === 'lesson:begin') fromLesson = true; else if (event === 'retry' || event === 'start') fromLesson = false;
    const result = flow.dispatch(event);
    if (flow.state === 'moving' && before !== 'moving') advanceFromX = beforeX;
    // 道路の泥は、間違いの音より先に見せる
    const effects = [...result.effects].sort((a, b) => (b === 'road:mud') - (a === 'road:mud'));
    if (effects.length === 0 && flow.state === before) return queue;
    queue = queue.then(async () => {
      busy = true;
      const natural = before === 'intro' || (before === 'lesson' && event !== 'lesson:begin');   // 車がまだいない・立ち位置も変えない。練習の終わりは、先輩がいなくなるので暗くする
      for (const effect of effects) {
        if (JUMP.includes(effect) && !natural && dark.to === 0) await shade(1);
        await runEffect(effect);
      }
      if (dark.to === 1) await shade(0);
      if (flow.state === 'ack') setTimeout(() => dispatch('anim:done'), 1500);
      busy = false;
    });
    return queue;
  }

  // 合図など（VRは左手の動き、パソコンはキー）
  function act(id) {
    sound.unlock();
    if (busy) return;
    const signal = id.startsWith('signal:');
    if (signal && !practice.allows(id)) return;               // 練習：その場面で教えている合図だけ受ける
    if (signal && !signalAllowed(rig.mode, raised)) return;   // VR：左手を上げていない合図は、通さない
    if (signal) {
      sound.play('whistle');
      const pose = signalHand(rig.mode, id);   // 合図は、左手を上げて運転手に見せる
      if (pose) view.raiseHand(pose);
    }
    dispatch(id);
  }

  // パソコン（作る人が試す用）：キーで合図を出す
  function pressKey(code) {
    if (rig.mode !== 'desktop') return false;
    if (code === 'KeyP' && practice.active) { practice.skip(); return true; }
    const id = keyTarget(code, flow.state);
    if (!id) return false;
    act(id);
    return true;
  }
  window.addEventListener('keydown', (ev) => { if (!ev.repeat && pressKey(ev.code)) ev.preventDefault(); });

  // はじめに、先輩が横について教える練習。終わると、そのまま本番が始まる（自動の確認では ?lesson=0 で飛ばせる）
  const noLesson = debug && new URLSearchParams(location.search).get('lesson') === '0';
  function begin() {
    if (noLesson) { dispatch('start'); return; }
    dispatch('lesson'); practice.start().catch((err) => { console.warn('練習を始められない:', err); dispatch('lesson:begin'); });
  }

  async function enter() {
    startBox.hidden = true;
    sound.unlock();
    if (flow.state === 'result') { if (rig.vr) await rig.whenPosed(4000); dispatch('retry'); return; }   // 終わったあと：本番だけ、もう一度
    if (flow.state !== 'intro') return; // 途中でVRを抜けて戻ったときは、そのまま続ける
    // VRは、頭の位置が届いてから立ち位置を決める（届く前に決めると、向きと位置がずれる）
    if (rig.vr) await rig.whenPosed(4000);
    if (flow.state !== 'intro') return;
    rig.place(SPAWN.x, SPAWN.z, SPAWN.yawDeg);
    // 押さないと進まない板は出さず、すぐ始める（2026-12-09 実機の指摘）
    begin();
  }

  let inVr = false;            // 直前に使っていたほう
  btnPc.addEventListener('click', () => { inVr = false; rig.startDesktop(); enter(); rig.lockPointer(); });
  btnVr.addEventListener('click', async () => {
    try {
      await rig.startXR(); inVr = true;
      enter();
    } catch (err) {
      startMsg.textContent = 'VRを始められませんでした。ゴーグルのブラウザで開いているか、確かめてください。';
      console.warn('VRを始められない:', err && err.message ? err.message : err);
    }
  });
  btnAgain.addEventListener('click', () => location.reload());
  // VRを終えた：終わったあとなら結果を、途中なら続け方を出す
  rig.onExit(() => {
    const over = flow.state === 'result' && lastResult;
    const text = over ? resultText(lastResult, notes, fpsLine(meter, probe.done)) : { title: 'VRを終えました。続けるときは、もう一度押します。', body: ENTRY_HOW.join('\n') };
    startBox.hidden = false; startBox.classList.toggle('done', !!over);
    startMsg.textContent = text.title; howMsg.textContent = text.body; howMsg.hidden = false;
    btnVr.textContent = over ? 'もう一度（本番だけ）' : 'VRで続ける'; btnPc.textContent = over ? 'もう一度（本番だけ）' : 'パソコンで続ける';
    btnVr.hidden = !inVr; btnPc.hidden = inVr; btnAgain.hidden = !over;      // 同じボタンを2つ並べない
  });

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

  view.setTruck({ x: truck.x, wheelDeg: truck.wheelDeg });
  view.setFloorLayer(floor.cells);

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
      flow, truck, sides, floor, rig, view, sound, act, practice,
      get level() { return level; }, set level(n) { level = n; },
      get busy() { return busy; }, get dark() { return dark.now; },
      get elapsed() { return elapsed; }, get result() { return lastResult; }, get notes() { return notes; }, get probe() { return probe; },
      get spraying() { return spraying; }, get bayStopX() { return bayStopX; }, pressKey,
      get hand() { return view.hand; }, get raised() { return raised; }, get armed() { return armed; },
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

    // ガンの切り替え（進行とは別。いつでも受ける）
    // 左手を上げている間（合図の間）は、傾きで切り替えない
    if (inp.nozzleSet && !(rig.vr && raised)) level = inp.nozzleSet;
    if (inp.nozzleStep) level = Math.min(NOZZLE.length, Math.max(1, level + inp.nozzleStep));
    view.setLever(level);

    const hidden = document.hidden && !rig.vr;
    stepShade(rawDt); view.stepUnsafe(rawDt);
    const paused = hidden || dark.to === 1 || rig.mode === 'none';
    let unseen = false;      // 運転手から見えない所で、手を挙げている

    // VR：合図は、左手の動きだけで出す。上げたまま止める＝「止まれ」「洗浄完了」。
    // 手招き＝振っている間だけ前へ出て、やめる（手を止める・下げる）と止まる（2026-12-09）
    if (rig.vr) {
      const teach = practice.active;            // 練習の間
      const active = !paused && !busy && gestureActive(flow.state) && (!teach || practice.lesson.phase === 'try');
      const noTruck = flow.state === 'floor';   // 車はもういない。上げて止めると「洗い終わり」
      if (teach && practice.showing) { gesture.reset(); }              // 先輩が車を動かして見せている間は、手を見ない
      else if (flow.state === 'moving') {
        // 前へ出している間：振っている間だけ進む。やめたら止まる。止めた手は、いちど下げるまで「洗浄完了」に数えない
        if (!paused && !busy) {
          if (raised) gesture.step({ dt, pos: lh.pos, pitchDeg: lh.pitchDeg });
          if (!raised || !gesture.waving()) { armed = !raised; gesture.reset(); sound.play('whistle'); dispatch('wave:end'); }
        }
      } else if (!raised) { armed = true; gesture.reset(); }
      else if (!active) { armed = teach; gesture.reset(); }              // 練習では、まねて挙げていた手も、そのまま合図に数える
      else if (!noTruck && !seenNow()) { gesture.reset(); unseen = true; }   // 見えない所では、合図にならない（間違いにも数えない）
      else {
        // 上げたままだった手（車を止めたあとなど）は、いちど下げるまで「止める」に数えない。手招きは、いつでも受ける
        const g = gesture.step({ dt, pos: lh.pos, pitchDeg: lh.pitchDeg });
        const id = g === 'hold' && !armed ? null : gestureSignal(g, flow.state);
        if (id) act(id);
      }
      // 見えない所で挙げた手は、伝わらない（車も運転手も動かない）。終わったあとに知らせる
      const was = hiddenSec; hiddenSec = unseen && !teach ? hiddenSec + dt : 0;
      if (was < HIDDEN_SEC && hiddenSec >= HIDDEN_SEC) { note('hidden'); unsafe('hidden'); }
      view.setHandOff(raised);
    } else view.setHandOff(false);
    spraying = false;
    if (!paused) {
      measure(rawDt);
      const s = flow.state;
      if (s !== 'intro' && s !== 'result' && !practice.active && !looking) elapsed += dt;     // 練習の間は、時間に数えない

      // 歩く・向きを変える
      let blocked = null;
      const turn = turnStep(inp.turnStick, dt);
      if (turn) rig.turnBy(turn);
      if (walk.open(!!(inp.moveX || inp.moveZ))) {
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

      // 横切ろうとしたら、練習では先輩が声をかけ、本編では音で知らせる（間違いには数えない）。VRで、部屋の中を実際に歩いて入ったときも出す
      {
        const p = head().pos; const rule = hoseRule(flow.state, truck.sideBrake);
        if (rule && inFront(p, truck.x, rule)) blocked = 'front';
        if (warner.step({ why: rule ? blocked : null, x: p.x, z: p.z })) { unsafe('front'); if (practice.active) practice.front(); else { sound.play('mistake'); note('front'); } }
      }

      for (const ev of truck.update(dt)) {
        if (ev === 'stopped') {
          if (flow.state === 'stopping') bayStopX = truck.x;
          sound.play('brake');
          dispatch('truck:stopped');
        } else if (ev === 'overrun') {
          dispatch('truck:overrun');
        } else if (ev === 'exited') {
          if (exitWaiter) { const r = exitWaiter; exitWaiter = null; r(); }
          else dispatch('anim:done');
        }
      }
      sides.setRotation(truck.wheelDeg);

      // 走行線上に立ったら・動いている車に近づいたら、間違い
      const h = head();
      if (!busy && !truck.sideBrake && LIVE_STATES.includes(flow.state)) {
        if (onLine(h.pos.x, h.pos.z, truck.x, flow.state)) dispatch('danger:line');
        else if (inDanger(h.pos.x, h.pos.z, truck.x)) dispatch('danger');
      }

      // 水
      if (inp.trigger && flow.state !== 'intro' && flow.state !== 'result') {
        spraying = true;
        const jet = view.castJet(aim.origin, aim.dir, level);
        for (const id of jet.ids) sides.spray(id, dt, jet.jet.pressure);
        if (jet.floor) {
          const push = jet.jet.floorPush * drainPush(aim.dir.x, aim.dir.z);
          if (push > 0) floor.sprayAt(jet.floor.x, jet.floor.z, dt, { reach: jet.jet.floorReach, push });
        }
        view.showJet(rig.tip(view.GUN_LENGTH), jet.target, jet.jet.radius);
      } else {
        view.hideJet();
      }

      practice.holdSkip(inp.buttonA, dt);
      practice.step(dt, { head: head(), spraying, level, seen: seenNow(), raised });

      if (sides.consumeChanged()) syncMud();
      // タイヤから落ちた泥は、そのタイヤの下から床に広がる（はじめの床は、きれい）
      floor.drop(sides.takeDropped(), truck.x);
      view.setFloorLayer(floor.cells);
      if (flow.state === 'floor' && !floorDone && floor.remaining() === 0) {
        floorDone = true;
        floor.reset();                          // 見えないほど薄い残りを消す（続けてかけた水で寄り集まり、また汚れに数えられるため）
        setTimeout(() => dispatch('floor:clean'), 1300);
      }

      view.setTruck({ x: truck.x, wheelDeg: truck.wheelDeg });
      sound.engine(truck.speed, truck.x < 17 && !['intro', 'lesson', 'floor', 'result'].includes(flow.state));
      view.update(dt);
    } else {
      view.hideJet();
      view.update(0);
    }
    view.stepHand(hidden ? 0 : dt);
    if (rig.mode !== 'none' && !hidden) view.stepHose(rawDt);
    sound.spray(spraying, level);
    view.render();
  }
  // 途中でこわれても、画面は出しつづけ、何が起きたかを目の前に出す（実機では、ほかに知る方法が無い）
  function safeFrame(now) {
    try { frame(now); } catch (err) {
      report(err);
      try { view.render(); } catch { /* 絵も出せない */ }
    }
  }
  view.renderer.setAnimationLoop(safeFrame);
}

boot();
