// 本番の前の練習：先輩（senpai.js）・声（speech.js）・進め方（lesson.js）を、場面とつなぐ所。本編に先輩はいない。vrmain.js から毎コマ呼ばれる。
import { createLesson, stands, standAt, spots, floorSides } from './lesson.js';
import { createVoice } from './speech.js';
import { LINES } from './lessontext.js';
import { nextZone, floorAim } from './senpaiwalk.js';
import { drainPush } from './jet.js';
import { AXLE_X } from '../truck.js';
import { SPAWN } from './stand.js';

const EVENT = { come: 'lesson:come', stop: 'senpai:stop', forward: 'senpai:forward', halt: 'senpai:halt', begin: 'lesson:begin' };
const SKIP_HOLD = 1.5;                       // 練習を飛ばす：A ボタンを押し続ける時間（秒）
const WALKING = ['walk', 'back', 'done', 'floor']; // 立つ所まで歩かせる段
const BEFORE = { x: SPAWN.x, z: SPAWN.z };   // 車が来る前の、本人の立つ所

// そのタイヤの、いま水が届く所の洗い残し（0〜1）
export function reachLeft(mud, wheel) {
  const list = mud.zones.filter((z) => z.wheel === wheel && mud.isReachable(z.id));
  return list.length ? list.reduce((s, z) => s + Math.min(1, z.amount), 0) / list.length : 0;
}

export function createPractice({ view, truck, sides, floor, flow, sound, dispatch, unsafe }) {
  const lesson = createLesson(); const voice = createVoice(); const { senpai } = view;
  let bayX = null;          // 車の止まっている位置（先輩と本人の立つ所のもと）
  let draining = false; let hold = 0; let odd = false; let opening = false;
  let front = 0;
  let floor0 = null;        // 流す前の、床の泥の量 [先輩の側, 本人の側]
  let sweep = 0;            // 床を流す見本を始めてからの時間
  let here = null;          // 先輩が指さしている、立つ所

  const signalAt = () => (bayX === null ? BEFORE : stands(bayX).signal);
  const spotNow = () => (lesson.active || opening ? spots(bayX ?? 0, signalAt())[lesson.spot || 'signal'] : { x: senpai.pos.x, z: senpai.pos.z });

  function run(acts) {
    for (const a of acts) {
      if (a.type === 'say') { voice.say(a.id, LINES[a.id]); if (a.id === 'unseen') unsafe('unseen'); if (/Good$/.test(a.id)) senpai.nod(); }
      else if (a.id === 'drain') draining = true;
      else {
        if (a.id === 'stop' || a.id === 'halt') sound.play('whistle');
        if (a.id === 'begin') finish();
        dispatch(EVENT[a.id]);
      }
    }
  }
  const gone = () => flow.state === 'lesson' && bayX !== null;      // ダンプが出たあと
  const floorDirt = () => floorSides(bayX).map((r) => floor.dirtIn(...r));
  function finish() { draining = false; bayX = null; floor0 = null; view.water2.hide(); }

  return {
    lesson, voice,
    get active() { return lesson.active || opening; },
    // 先輩が車を動かしている間は、本人の手の動きで車を止めない
    get showing() { return lesson.showing; },
    get reachLeft() { return front; },
    allows: (id) => !opening && lesson.allows(id),
    load() { voice.fetchAll(Object.keys(LINES)); },
    async start() {
      opening = true; bayX = null; floor0 = null; sweep = 0;
      const s = spotNow(); senpai.show(true); senpai.place(s.x, s.z, BEFORE);
      try { await voice.open(sound.context, 4000); } catch { /* 声が出なくても、身ぶりで進める */ }
      opening = false; lesson.start();
    },
    // 練習が終わった：先輩はいなくなる（目の前が暗い間に呼ばれる）
    leave() { voice.stop(); sound.duck(false); senpai.show(false); },
    danger(id) { run(lesson.danger(id)); },
    // 車の前を横切ろうとした
    front() { voice.say('front', LINES.front); },
    skip() { if (lesson.active) { voice.stop(); run(lesson.skip()); } },
    // 練習を飛ばすボタン（VR：右手の A を長押し）
    holdSkip(on, dt) { hold = on && lesson.active ? hold + dt : 0; if (hold > SKIP_HOLD) { hold = 0; this.skip(); } },
    // c：{ head { pos, dir }, spraying, level, seen 運転手から見えるか, raised 左手を挙げているか }
    step(dt, c) {
      const p = c.head.pos;
      if (lesson.active) {
        if (['wash1', 'short', 'wash2'].includes(flow.state) && truck.speed === 0) bayX = truck.x;
        front = reachLeft(sides.near, 'front');
        const at = bayX === null ? null : standAt(bayX, p, c.seen, gone());
        if (gone() && !floor0) floor0 = floorDirt();
        const [floorRear, floorFront] = gone() ? floorDirt().map((v, i) => (floor0[i] > 0 ? v / floor0[i] : 0)) : [1, 1];
        run(lesson.step(dt, {
          speaking: voice.speaking, state: flow.state, x: truck.x, deg: truck.advanceDeg, speed: truck.speed, at, hidden: !!c.raised && !c.seen,
          wide: c.spraying && c.level >= 4, jet: c.spraying && c.level <= 2, front, rear: reachLeft(sides.near, 'rear1'), floorRear, floorFront,
        }));
        if (lesson.active) {
          // 来てほしい所にまだ来ていないあいだ、先に着いた先輩が、立つ所を指さす
          const want = bayX !== null && lesson.stand && WALKING.includes(lesson.id) && at !== lesson.stand ? stands(bayX)[lesson.stand] : null;
          here = want && senpai.arrived ? want : lesson.id === 'stop' && voice.id === 'stop3' && voice.speaking ? signalAt() : null;
          if (draining) floor.drain(dt);
        }
      }
      if (!senpai.root.visible) return;

      // 先輩の動き
      const act = lesson.active ? lesson.act : null; const tx = truck.x;
      let spray = null; let target = null;
      if (act === 'wide' || act === 'jet') spray = { at: { x: tx + AXLE_X.rear1, y: 0.72, z: 1.2 }, level: act === 'wide' ? 5 : 1 };
      if (act === 'wash') { target = nextZone(sides.near, 'rear1', tx); if (target) spray = { at: target.pos, level: 2 }; }
      if (act === 'floor') { if (senpai.spraying) sweep += dt; spray = { at: floorAim(sweep, spots(bayX).floor.x), level: 5 }; }
      senpai.step(dt, {
        to: spotNow(), me: { x: p.x, y: p.y, z: p.z }, pose: act === 'raise' || act === 'wave' ? act : here && lesson.active && !act ? 'point' : null, point: here,
        face: (act === 'raise' || act === 'wave') && !gone() ? { x: tx + 2.9, z: 0.4 } : null, spray, talk: voice.speaking ? voice.level : 0,
      });
      if (senpai.spraying && spray) {
        const tip = senpai.tip(); const dir = tip.clone().set(spray.at.x, spray.at.y, spray.at.z).sub(tip).normalize();
        const jet = view.castJet(tip, dir, spray.level);
        if (act === 'floor') {
          if (jet.floor) floor.sprayAt(jet.floor.x, jet.floor.z, dt, { reach: jet.jet.floorReach, push: jet.jet.floorPush * drainPush(dir.x, dir.z) });
        } else if ((odd = !odd)) {                     // 洗う計算は1コマおき（重くしないため）。先輩は、自分のタイヤだけ洗う
          const ids = new Set([...jet.ids].filter((id) => id.startsWith('rear1'))); if (target) ids.add(target.id);
          // ねらった泥には、必ず落ちる強さで当てる（タイヤのふちをねらうと水が後ろへ抜け、遠いと見なされて弱くなり、泥が残った）
          for (const id of ids) sides.spray(id, dt * 2, id === target?.id ? Math.max(1, jet.jet.pressure) : jet.jet.pressure);
        }
        view.water2.show(tip, jet.target, jet.jet.radius);
      }
      sound.duck(voice.speaking); voice.place(senpai.mouthAt(), c.head);
    },
  };
}
