'use strict';

const net = require('net');
const { EventEmitter } = require('events');
const Framer = require('./Framer');
const { evalState, startsWith } = require('./entity');
const { parseClock } = require('./clock');

// 현관 도어폰(0x40) 벨 울림 — 업스트림 door_auto 가 감지하는 [F7 40 02 93]
const BELL = [0x40, 0x02, 0x93];

const noop = () => {};

function resolveCommand(e, action, arg) {
  switch (e.type) {
    case 'light':
    case 'switch':
      return action === 'on' ? e.commandOn : action === 'off' ? e.commandOff : null;
    case 'climate':
      if (action === 'off') return e.commandOff;
      if (action === 'heat') return e.commandHeat;
      if (action === 'away') return e.commandAway;
      if (action === 'home') return e.commandNone;
      if (action === 'temperature') {
        if (!e.commandTemperature) return null;
        const t = Math.min(e.max, Math.max(e.min, Number(arg)));
        // 실측(2026-12-08): 0.5 비트(0x80)는 ack 후 무시됨 → 정수만 유효. 설정 명령은 난방을 자동으로 켠다.
        return e.commandTemperature(Math.round(t));
      }
      return null;
    case 'valve':
      return action === 'close' ? e.commandClose : action === 'open' ? e.commandOpen : null;
    case 'button':
      return action === 'press' ? e.commandPress : null;
    case 'sensor':
      // 갱신 요청은 그 센서의 상태 프레임이 도착하면 성공(ack)으로 본다 → 응답 올 때까지 반복 전송
      return action === 'update' && e.commandUpdate ? { data: e.commandUpdate.data, ack: e.state } : null;
    default:
      return null;
  }
}
const BURST_MS = [300, 400, 500, 600, 700];
const ONESHOT_MS = 450;
const UPDATE_POLL_MS = 60000;

/**
 * EW11 TCP(RS485 투명 브릿지) 연결 + 상태 해석 + 명령 전송(ack/재시도).
 * 연결이 끊기거나 거부돼도 포기하지 않고 계속 재접속한다.
 */
class Bridge extends EventEmitter {
  constructor({ host, port, config, log = noop }) {
    super();
    this.host = host;
    this.port = port;
    this.config = config;
    this.log = log;
    this.framer = new Framer({ header: config.header });
    this.states = new Map();
    this.clock = null;
    this.connected = false;
    this._socket = null;
    this._stopped = true;
    this._retryMs = 2000;
    this._reconnectTimer = null;
    this._slotJob = null;
    this._slotTimer = null;
    this._queue = [];
    this._busy = false;
    this._pendingAck = null;
  }

  start() {
    this._stopped = false;
    this._connect();
    // 수도/가스 검침은 command_update 를 보내야 값이 온다(yaml automation: 1분마다)
    this._pollTimer = setInterval(() => {
      if (!this.connected) return;
      for (const e of this.config.entities) {
        if (e.type === 'sensor' && e.commandUpdate) this.command(e.id, 'update').catch((err) => this.log(`update ${e.id}: ${err.message}`));
      }
    }, UPDATE_POLL_MS);
  }

  stop() {
    this._stopped = true;
    clearTimeout(this._reconnectTimer);
    clearTimeout(this._slotTimer);
    clearInterval(this._pollTimer);
    if (this._socket) this._socket.destroy();
    this._socket = null;
    this._setConnected(false);
  }

  getState(id) {
    return this.states.get(id);
  }

  /**
   * entity 에 명령. action: on|off|heat|temperature|away|home|close|open|press|update
   * (boolean 이면 on/off). ack 받으면 resolve, 재시도 초과 시 reject.
   */
  command(id, action, arg) {
    const entity = this.config.entities.find((e) => e.id === id);
    if (!entity) return Promise.reject(new Error(`unknown entity ${id}`));
    if (typeof action === 'boolean') action = action ? 'on' : 'off';
    let cmd;
    try {
      cmd = resolveCommand(entity, action, arg);
    } catch (err) {
      return Promise.reject(err);
    }
    if (!cmd) return Promise.reject(new Error(`no '${action}' command for ${id}`));
    return new Promise((resolve, reject) => {
      this._queue.push({ cmd, resolve, reject });
      this._pump();
    });
  }

  _setConnected(v) {
    if (this.connected === v) return;
    this.connected = v;
    this.emit('connection', v);
  }

  _connect() {
    if (this._stopped) return;
    const sock = net.connect({ host: this.host, port: this.port });
    this._socket = sock;
    sock.setKeepAlive(true, 10000);
    sock.on('connect', () => {
      this.log(`connected ${this.host}:${this.port}`);
      this._retryMs = 2000;
      this.framer = new Framer({ header: this.config.header });
      this._setConnected(true);
    });
    sock.on('data', (chunk) => this._onData(chunk));
    sock.on('error', (err) => this.log(`socket error: ${err.code || err.message}`));
    sock.on('close', () => {
      this._setConnected(false);
      if (this._socket === sock) this._socket = null;
      if (this._pendingAck) this._failPending(new Error('connection closed'));
      if (this._stopped) return;
      this._reconnectTimer = setTimeout(() => this._connect(), this._retryMs);
      this._retryMs = Math.min(this._retryMs * 2, 60000);
    });
  }

  _onData(chunk) {
    for (const body of this.framer.push(chunk)) {
      this.emit('frame', body);
      if (startsWith(body, BELL)) this.emit('bell');
      const clock = parseClock(body);
      if (clock) {
        this.clock = clock;
        this.emit('clock', clock);
      }
      this._handleAck(body);
      if (this._slotJob && this._isSlot(body, this._slotJob.job.cmd)) this._onSlot();
      for (const e of this.config.entities) {
        const v = evalState(e, body);
        if (v === undefined) continue;
        if (JSON.stringify(this.states.get(e.id)) !== JSON.stringify(v)) {
          this.states.set(e.id, v);
          this.emit('state', e.id, v);
        }
      }
    }
  }

  _handleAck(body) {
    const p = this._pendingAck;
    if (p && p.cmd.ack && startsWith(body, p.cmd.ack)) {
      clearTimeout(p.timer);
      this._pendingAck = null;
      this._busy = false;
      p.resolve();
    }
  }

  _failPending(err) {
    const p = this._pendingAck;
    if (!p) return;
    clearTimeout(p.timer);
    this._pendingAck = null;
    this._busy = false;
    p.reject(err);
  }

  // 월패드 마스터가 장치를 순차 폴링([dev, sub, 0x01])하는 버스라, 대상 장치의 폴링 직후에만 명령이 먹는다(실측).
  _isSlot(body, cmd) {
    return body[0] === cmd.data[0] && body[2] === 0x01;
  }

  _pump() {
    if (this._busy || !this._queue.length || !this.connected) return;
    this._busy = true;
    this._slotJob = { job: this._queue.shift(), n: 0 };
    this._armSlotTimeout();
  }

  _armSlotTimeout() {
    clearTimeout(this._slotTimer);
    this._slotTimer = setTimeout(() => {
      const sj = this._slotJob;
      if (!sj) return;
      this._slotJob = null;
      this._busy = false;
      sj.job.reject(new Error('no bus slot (장치 폴링 프레임을 못 봄)'));
      this._pump();
    }, 5000);
  }

  // 실측: 장치 폴링 프레임 도착 후 ~300~700ms 구간에서만 명령이 먹는다(ack 는 전송 후 ~200-300ms).
  // 이 구간에서 100ms 간격으로 반복 전송하고 ack 가 오면 즉시 멈춘다(on/off 는 멱등이라 중복 무해).
  _onSlot() {
    const sj = this._slotJob;
    this._slotJob = null;
    clearTimeout(this._slotTimer);
    const { job, n } = sj;
    if (!this._socket || !this.connected) {
      this._busy = false;
      job.reject(new Error('not connected'));
      return;
    }
    const frame = Framer.build(job.cmd.data, this.config.header);
    const write = () => {
      if (this._socket && this.connected) this._socket.write(frame);
    };
    if (!job.cmd.ack) {
      // ack 없는 명령(엘리베이터 호출·가스 차단·검침 갱신)은 중복 전송을 피해 한 번만 보낸다
      setTimeout(() => {
        write();
        this._busy = false;
        job.resolve();
        this._pump();
      }, ONESHOT_MS);
      return;
    }
    const timers = BURST_MS.map((d) => setTimeout(write, d));
    const done = () => timers.forEach(clearTimeout);
    const timer = setTimeout(() => {
      done();
      this._pendingAck = null;
      if (n < this.config.timing.txRetry) {
        this._slotJob = { job, n: n + 1 }; // 다음 폴링 사이클에서 재시도
        this._armSlotTimeout();
      } else {
        this._busy = false;
        job.reject(new Error('ack timeout'));
        this._pump();
      }
    }, BURST_MS[BURST_MS.length - 1] + 500);
    this._pendingAck = {
      cmd: job.cmd,
      timer,
      resolve: () => { done(); job.resolve(); this._pump(); },
      reject: (e) => { done(); job.reject(e); },
    };
  }
}

module.exports = Bridge;
