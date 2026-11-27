// 部品をつなぐ所。進行（flow）の結果を、画面の動きに直す。

import { STEP_LABEL, BUTTON, MISTAKE, INFO, hintFor } from './text.js';
import { createFlow } from './flow.js';
import { createTruck, AXLE_X } from './truck.js';
import { createMud } from './mud.js';
import { loadAssets } from './assets.js';
import { createScene, webglAvailable } from './scene.js';
import { createUI } from './ui.js';
import { createSpray } from './spray.js';
import { createFloor } from './floor.js';
import { tireLeftover, floorLeftover, score, formatTime } from './score.js';

const canvas = document.getElementById('stage');
const uiRoot = document.getElementById('ui');

const HINT_AFTER_SEC = 15;
const BUMPER_AHEAD = 3.6;      // 車の位置から先端（バンパー）までの長さ
const STOP_LINE_ADVANCE = 0.92; // 止める目安（タイヤ約105度ぶん）

const SIGNAL_STATES = ['s1_incoming', 's1_stopping', 's1_stopped', 's3_away', 's3_moving', 's3_short', 's3_stopped', 's5_away', 's5_ack', 's5_exit', 's5_exit_dirty'];
const APPROACH_STATES = ['s1_incoming', 's1_stopping', 's1_stopped', 's3_stopped', 's5_away'];
const WASH_STATES = ['s2_wash', 's3_wash', 's6_floor'];
const FLOOR_SHIFT = 0.4;      // 床の泥の範囲を、止めた位置と前へ出した位置の間に合わせる
const DROP_Z = 1.3;           // タイヤ（手前側）の真下の位置
const DROP_SCALE = 0.35;      // タイヤの泥1区画ぶんが、床の1マスに対してどれだけの量か
const SIGNAL_BUTTONS = [
  { event: 'signal:stop', label: BUTTON.stop, kind: 'signal' },
  { event: 'signal:forward', label: BUTTON.forward, kind: 'signal' },
  { event: 'signal:done', label: BUTTON.done, kind: 'signal' },
];
const SIGNAL_POSE = { 'signal:stop': 'stop', 'signal:forward': 'forward', 'signal:done': 'done' };

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function boot() {
  if (!webglAvailable()) {
    canvas.remove();
    const msg = document.createElement('div');
    msg.className = 'fatal';
    msg.textContent = INFO.noWebgl;
    uiRoot.append(msg);
    return;
  }

  const truck = createTruck();
  const mud = createMud();
  const flow = createFlow({
    reachableRemaining: () => mud.reachableRemaining(),
    totalRemaining: () => mud.totalRemaining(),
    advanceDeg: () => truck.advanceDeg,
  });
  const assets = await loadAssets();
  const scene = createScene(canvas, assets);
  const ui = createUI(uiRoot, (event) => act(event), { screenPos: (who) => scene.screenPos(who) });
  const floor = createFloor();
  const spray = createSpray(canvas, { scene });
  let elapsed = 0;             // かかった時間（秒）。はじめてから床を洗い終えるまで
  let tireLeft = 0;            // 出場したときの、タイヤの洗い残し（0〜1）
  let lastResult = null;       // 最後の採点（確認用）
  let stainSec = 0;            // 拡散で薄く残った所に水をかけ続けている秒数
  let stainTold = 0;           // 「拡散では薄く残ります」を最後に出してからの秒数
  const wheelTarget = {
    aim: [0.4, -0.11],         // ガンは横向き：握りが左、水は右のタイヤへ（少し上向き）。指から離して出す
    radius: (nozzle) => nozzle.tireRadius,
    apply(aimX, aimY, dt, nozzle) {
      let stuck = false;
      for (const id of scene.pickMudAround(aimX, aimY, nozzle.tireRadius)) {
        const before = mud.zones.find((z) => z.id === id).amount;
        // 水が弱くて、これ以上落ちない（薄く残っている）所に当たっているか
        if (!mud.spray(id, dt, nozzle.pressure) && before > 0 && mud.isReachable(id)) stuck = true;
      }
      stainSec = stuck ? stainSec + dt : 0;
    },
  };
  const floorTarget = {
    aim: [0, -0.4],            // ガンは前向き：排水溝（画面の奥）へまっすぐ構える（横へ振ると手前の角に届かない）
    radius: (nozzle) => nozzle.floorReach + 0.19,
    apply(aimX, aimY, dt, nozzle) {
      const p = scene.floorPoint(aimX, aimY);
      if (p) floor.sprayAt(p.x, p.z, dt, { reach: nozzle.floorReach, push: nozzle.floorPush });
    },
  };
  let floorDone = false;       // ⑥で床の泥を流し終えたか

  let busy = false;            // 歩き・カメラ・止めて出す文の間は操作を受けない
  let panDone = false;         // ④でカメラが回り終えたか
  let contactShown = false;    // ②の「接地面に残っています」を出したか
  let bayStopX = 0;            // ①で止まった位置
  let idleSec = 0;             // 何も起きていない秒数
  let exitWaiter = null;       // 出ていくのを待っている処理
  let queue = Promise.resolve();

  function syncMud() {
    for (const z of mud.zones) scene.setMud(z.id, z.amount);
  }

  function refresh() {
    const s = flow.state;
    ui.setStep(STEP_LABEL[s] || '');
    const list = [];
    if (!busy) {
      if (SIGNAL_STATES.includes(s)) list.push(...SIGNAL_BUTTONS);
      if (APPROACH_STATES.includes(s)) list.push({ event: 'approach', label: BUTTON.approach, kind: 'move' });
      if (s === 's2_wash') list.push({ event: 'leave', label: BUTTON.leave, kind: 'move' });
      if (s === 's3_wash') {
        list.push({ event: 'check', label: BUTTON.check, kind: 'act' }, { event: 'leave', label: BUTTON.leave, kind: 'move' });
      }
      if (s === 's6_floor') list.push({ event: 'finish', label: BUTTON.finish, kind: 'act' });
      if (s === 's4_check' && panDone) {
        list.push({ event: 'rewash', label: BUTTON.rewash, kind: 'act' }, { event: 'checkOk', label: BUTTON.checkOk, kind: 'act' });
      }
    }
    ui.setButtons(list);
    spray.use(s === 's6_floor' ? floorTarget : wheelTarget);
    spray.enable(!busy && WASH_STATES.includes(s));
    ui.setNozzle({ visible: WASH_STATES.includes(s), level: spray.level });
    ui.setBarTop(WASH_STATES.includes(s));
    const showLine = ['s3_away', 's3_moving', 's3_short'].includes(s);
    scene.setStopLine(showLine ? bayStopX + BUMPER_AHEAD + STOP_LINE_ADVANCE : null);
  }

  // flow が返した effects を、順に画面の動きへ直す
  async function runEffect(effect) {
    if (effect.startsWith('truck:')) {
      const name = effect.slice(6);
      truck.command(name);
      if (name === 'resetIncoming') { mud.reset(); syncMud(); floor.reset(); floorDone = false; contactShown = false; scene.setCamera('wide'); scene.movePlayer('signal'); }
      // はじめる／もう一度やる：時計を0に戻す（止めそこねてのやり直しでは戻さない）
      if (name === 'resetIncoming' && flow.mistakes === 0) { elapsed = 0; tireLeft = 0; scene.setRoadMud(false); }
      // 出場：タイヤに残した泥は、道路に落ちる
      if (name === 'exit' && flow.state === 's5_exit') {
        tireLeft = tireLeftover(mud);
        if (tireLeft > 0.03) { scene.setRoadMud(true); ui.info(INFO.roadMudLeft, 5000); }
      }
      return;
    }
    if (effect.startsWith('mistake:')) {
      await ui.stop(MISTAKE[effect.slice(8)]);
      scene.setRoadMud(false);
      return;
    }
    switch (effect) {
      case 'driver:ack':
        scene.pose('driver', 'ack');
        ui.bubble('driver', INFO.driverAck, 1300);
        setTimeout(() => scene.pose('driver', 'idle'), 1300);
        break;
      case 'guard:ok':
        scene.pose('guard', 'ok');
        ui.bubble('guard', INFO.guardOk, 2600);
        setTimeout(() => scene.pose('guard', 'idle'), 4000);
        break;
      case 'player:toWheel':
        await scene.movePlayer('wheel');
        scene.setCamera('wash');
        if (flow.state === 's2_wash') {
          ui.info(INFO.washTopDown, 7000);
          setTimeout(() => { if (flow.state === 's2_wash') ui.info(INFO.nozzleTire, 8000); }, 7500);
        }
        break;
      case 'player:toSignal':
        scene.setCamera('wide');
        await scene.movePlayer('signal');
        break;
      case 'camera:pan':
        panDone = false;
        await scene.setCamera('pan');
        panDone = true;
        break;
      case 'road:mud':
        scene.setRoadMud(true);
        // ①で止めなかったとき：道路へ出ていく所まで見せてから、文を出す
        if (flow.state === 's1_incoming') {
          truck.command('exit');
          await new Promise((resolve) => { exitWaiter = resolve; });
        }
        break;
      case 'show:leaveAndSignal':
        ui.info(INFO.leaveAndSignal, 4500);
        break;
      case 'floor:start':
        scene.setCamera('floor');
        ui.info(INFO.floorStart, 7000);
        break;
      case 'result': {
        scene.setCamera('wide');
        const floorLeft = floorLeftover(floor);
        const r = score({ seconds: elapsed, mistakes: flow.mistakes, tireLeft, floorLeft });
        lastResult = { ...r, seconds: elapsed, tireLeft, floorLeft };
        ui.showResult({
          rank: r.rank, timeText: formatTime(elapsed), mistakes: flow.mistakes, penaltySeconds: r.penaltySeconds,
          tirePercent: Math.round(tireLeft * 100), floorPercent: Math.round(floorLeft * 100), when: new Date(),
        });
        break;
      }
    }
  }

  function dispatch(event) {
    const before = flow.state;
    const result = flow.dispatch(event);
    // 道路の泥は、間違いの文より先に見せる
    const effects = [...result.effects].sort((a, b) => (b === 'road:mud') - (a === 'road:mud'));
    if (effects.length === 0 && flow.state === before) return queue;
    idleSec = 0;
    queue = queue.then(async () => {
      busy = true;
      refresh();
      for (const effect of effects) await runEffect(effect);
      if (flow.state === 's5_ack') setTimeout(() => dispatch('anim:done'), 1500);
      busy = false;
      refresh();
    });
    return queue;
  }

  // ボタンからの操作
  function act(event) {
    // ガンの切り替えは、進行とは別。いつでも受ける
    if (event.startsWith('nozzle:')) {
      spray.setLevel(Number(event.slice(7)));
      ui.setNozzle({ visible: WASH_STATES.includes(flow.state), level: spray.level });
      idleSec = 0;
      return;
    }
    if (busy || ui.modalOpen) return;
    idleSec = 0;
    if (event === 'start') ui.hideIntro();
    if (event === 'retry') ui.hideResult();
    if (SIGNAL_POSE[event]) {
      const label = { 'signal:stop': BUTTON.stop, 'signal:forward': BUTTON.forward, 'signal:done': BUTTON.done }[event];
      scene.pose('player', SIGNAL_POSE[event]);
      ui.bubble('player', `合図：${label}`, 1500);
      setTimeout(() => scene.pose('player', 'idle'), 1500);
    }
    if (event === 'checkOk') ui.info(INFO.checked, 4500);
    dispatch(event);
  }

  const resize = () => scene.resize(window.innerWidth, window.innerHeight);
  window.addEventListener('resize', resize);
  resize();

  if (new URLSearchParams(location.search).has('debug')) {
    window.__game = { flow, truck, mud, floor, scene, ui, spray, act, get probe() { return probe; }, get elapsed() { return elapsed; }, get result() { return lastResult; }, get draws() { return scene.drawCalls(); }, modelLoaded: assets.truck.modelLoaded, loaded: assets.loaded, get busy() { return busy; } };
  }

  // パソコンでは、数字キー 1〜5 でもガンを切り替えられる
  window.addEventListener('keydown', (e) => { if (e.key >= '1' && e.key <= '5') act('nozzle:' + e.key); });

  ui.showIntro();
  refresh();
  scene.setTruck({ x: truck.x, wheelDeg: truck.wheelDeg, sideBrake: false });

  // 遊んでいる間ずっとコマ数を見張り、足りない携帯では影をやめて軽くする。
  // 2秒ごとに測り、2回続けて24コマ/秒を下回ったら切り替える（一度だけ）
  const probe = { frames: 0, sec: 0, slow: 0, fps: 0, done: false };
  function measure(rawDt) {
    if (probe.done || flow.state === 'intro') return;
    probe.frames += 1; probe.sec += rawDt;
    if (probe.sec < 2) return;
    probe.fps = probe.frames / probe.sec;
    probe.slow = probe.fps < 24 ? probe.slow + 1 : 0;
    probe.frames = 0; probe.sec = 0;
    if (probe.slow >= 2) { probe.done = true; scene.setQuality('low'); }
  }

  let last = performance.now();
  function frame(now) {
    const rawDt = (now - last) / 1000;
    const dt = Math.min(rawDt, 0.1);
    last = now;
    // 画面が隠れている・縦持ち・文を出して止めている間は、時間を進めない
    const paused = document.hidden || ui.portrait() || ui.modalOpen;
    if (!paused) {
      measure(rawDt);
      // 時計：はじめてから結果が出るまで。文を出して止めている間は進まない
      const timed = flow.state !== 'intro' && flow.state !== 'result';
      if (timed) elapsed += dt;
      ui.setTimer(flow.state === 'intro' ? null : formatTime(elapsed));
      for (const ev of truck.update(dt)) {
        if (ev === 'stopped') {
          if (flow.state === 's1_stopping') bayStopX = truck.x;
          dispatch('truck:stopped');
        } else if (ev === 'overrun') {
          dispatch('truck:overrun');
        } else if (ev === 'exited') {
          if (exitWaiter) { const r = exitWaiter; exitWaiter = null; r(); }
          else dispatch('anim:done');
        }
      }
      mud.setRotation(truck.wheelDeg);
      // 床の泥：はじめは全面に均一。タイヤから落ちた泥がその場所にたまり、⑥で排水溝へ押し流す
      if (mud.consumeChanged()) syncMud();
      // タイヤから落ちた泥は、そのタイヤの真下の床にたまる
      const fell = mud.takeDropped();
      for (const [wheel, amount] of Object.entries(fell)) {
        if (amount > 0) floor.deposit(truck.x + AXLE_X[wheel] - (bayStopX + FLOOR_SHIFT), DROP_Z, amount * DROP_SCALE);
      }
      scene.setFloorLayer({ offsetX: bayStopX + FLOOR_SHIFT, cells: floor.cells, deposit: 1 });
      if (flow.state === 's6_floor' && !floorDone && floor.remaining() === 0) {
        floorDone = true;
        ui.info(INFO.floorDone, 2500);
        setTimeout(() => dispatch('floor:clean'), 1300);
      }
      spray.update(dt);
      // 拡散で薄く残った所に1秒かけ続けたら、直射に近づけるよう案内する（8秒に1回まで）
      stainTold += dt;
      if (stainSec > 1 && stainTold > 8) { stainTold = 0; ui.info(INFO.nozzleStain, 5000); }
      scene.setTruck({ x: truck.x, wheelDeg: truck.wheelDeg, sideBrake: truck.sideBrake });
      ui.setSideBrake(truck.sideBrake && flow.state !== 'intro' && flow.state !== 'result');

      if (flow.state === 's2_wash' && !contactShown && mud.reachableRemaining() === 0) {
        contactShown = true;
        ui.info(INFO.contactRemains, 8000);
      }

      idleSec += dt;
      // 落とせる泥に水をかけている間は「操作中」。落とせない所にかけ続けているだけなら手がかりを出す
      const reachable = mud.reachableRemaining();
      const working = flow.state === 's6_floor' ? floor.remaining() > 0 : reachable > 0;
      if (spray.active && working) idleSec = 0;
      const hint = hintFor(flow.state, { reachable, checked: flow.checked });
      if (idleSec > HINT_AFTER_SEC && !busy && hint) {
        ui.info(hint, 6000);
        idleSec = 0;
      }
      scene.update(dt);
    }
    ui.update();
    scene.render();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

boot();
