// ダンプの位置・速さ・タイヤの回転。画面を持たない。
// x は進む向き（右）を正とし、洗浄場の中央を 0 とする。

export const WHEEL_RADIUS = 0.5;
export const AXLE_X = { front: 2.5, rear1: -1.0, rear2: -2.2 }; // 車の位置から見た車軸の位置
const RAD2DEG = 180 / Math.PI;

const START_X = -28;        // 入場を始める位置（通り過ぎるまで約10秒）
const BAY_X = 0;            // 洗浄場で止める位置
const INCOMING_SPEED = 3;   // 入場の速さ（m/秒）
const BRAKE = 4;            // 減速（m/秒²）
const PASS_X = 2.5;         // 止まれが無いままここを越えたら通り過ぎ
const ADVANCE_SPEED = 0.25; // 少し前への速さ（タイヤ約29度/秒。止めてよい幅は約1.7秒）
const ADVANCE_MAX_DEG = 140; // これを越えたら回りすぎ
const EXIT_SPEED = 2.5;
const EXIT_ACCEL = 1.5;
const EXIT_X = 16;          // ここを越えたら出場し終えた
const MAX_DT = 0.1;         // 1コマの時間の頭打ち（画面を離れて戻ったとき用）

export function createTruck() {
  let phase = 'idle';       // idle / incoming / braking / advance / exit
  let stopAtBay = false;    // 入場中のブレーキは洗浄場で止まるように掛ける
  let bayX = null;          // ①で止まった位置
  let lastStop = null;      // ③で最後に止まった位置
  let reported = false;     // overrun / exited を1回だけ知らせる

  const truck = {
    x: START_X,
    speed: 0,
    sideBrake: false,
    get wheelDeg() { return (truck.x / WHEEL_RADIUS) * RAD2DEG; },
    get advanceDeg() { return bayX === null ? 0 : (Math.max(0, truck.x - bayX) / WHEEL_RADIUS) * RAD2DEG; },
    command,
    update,
  };

  function park(x) {
    truck.x = x;
    truck.speed = 0;
    truck.sideBrake = true;
    phase = 'idle';
    reported = false;
  }

  function command(name) {
    switch (name) {
      case 'resetIncoming':
        truck.x = START_X;
        truck.speed = INCOMING_SPEED;
        truck.sideBrake = false;
        phase = 'incoming';
        bayX = null;
        lastStop = null;
        reported = false;
        break;
      case 'brake':
        if (phase === 'incoming') { stopAtBay = true; phase = 'braking'; }
        else if (phase === 'advance') { stopAtBay = false; phase = 'braking'; }
        break;
      case 'advance':
        truck.sideBrake = false;
        truck.speed = ADVANCE_SPEED;
        phase = 'advance';
        reported = false;
        break;
      case 'exit':
        truck.sideBrake = false;
        phase = 'exit';
        reported = false;
        break;
      case 'resetBeforeAdvance':
        if (bayX !== null) park(bayX);
        lastStop = null;
        break;
      case 'resetAfterAdvance':
        if (lastStop !== null) park(lastStop);
        break;
    }
  }

  function update(rawDt) {
    const dt = Math.min(Math.max(rawDt, 0), MAX_DT);
    const events = [];

    if (phase === 'incoming') {
      truck.x += truck.speed * dt;
      if (!reported && truck.x > PASS_X) { reported = true; events.push('overrun'); }
    } else if (phase === 'braking') {
      const brakingDistance = (truck.speed * truck.speed) / (2 * BRAKE);
      // 入場中は洗浄場の中央で止まれるところまで進んでから減速する
      const slowDown = !stopAtBay || truck.x + brakingDistance >= BAY_X;
      if (slowDown) truck.speed = Math.max(0, truck.speed - BRAKE * dt);
      truck.x += truck.speed * dt;
      if (truck.speed === 0) {
        truck.sideBrake = true;
        phase = 'idle';
        if (bayX === null) bayX = truck.x;
        else lastStop = truck.x;
        events.push('stopped');
      }
    } else if (phase === 'advance') {
      truck.x += truck.speed * dt;
      if (!reported && truck.advanceDeg > ADVANCE_MAX_DEG) {
        reported = true;
        truck.speed = 0;
        phase = 'idle';
        events.push('overrun');
      }
    } else if (phase === 'exit') {
      truck.speed = Math.min(EXIT_SPEED, truck.speed + EXIT_ACCEL * dt);
      truck.x += truck.speed * dt;
      if (!reported && truck.x > EXIT_X) { reported = true; events.push('exited'); }
    }
    return events;
  }

  return truck;
}
