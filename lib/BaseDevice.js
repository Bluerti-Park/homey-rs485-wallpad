'use strict';

const Homey = require('homey');

/** 공통: 브릿지 연결 상태/상태 변경을 구독하고 entity 값이 오면 onEntityState 호출 */
module.exports = class BaseDevice extends Homey.Device {
  entityIds() {
    return [this.getData().id];
  }

  async onInit() {
    this._attach();
    this._onBridge = () => this._attach();
    this.homey.app.on('bridge', this._onBridge);
  }

  _detach() {
    if (!this._bridge) return;
    this._bridge.removeListener('state', this._onState);
    this._bridge.removeListener('connection', this._onConn);
    for (const [ev, fn] of Object.entries(this._busHandlers || {})) this._bridge.removeListener(ev, fn);
    this._busHandlers = null;
    this._bridge = null;
  }

  _attach() {
    this._detach();
    const bridge = this.homey.app.getBridge();
    if (!bridge) {
      this.setUnavailable('EW11 주소를 앱 설정에서 입력하세요').catch(this.error);
      return;
    }
    this._bridge = bridge;
    this._onState = (id, v) => {
      if (this.entityIds().includes(id)) this.onEntityState(id, v);
    };
    this._onConn = (up) => this._syncAvailability(up);
    bridge.on('state', this._onState);
    bridge.on('connection', this._onConn);
    this._syncAvailability(bridge.connected);
    this._busHandlers = {};
    for (const [ev, name] of Object.entries(this.busEvents())) {
      this._busHandlers[ev] = (...a) => this[name](...a);
      bridge.on(ev, this._busHandlers[ev]);
    }
    for (const id of this.entityIds()) {
      const v = bridge.getState(id);
      if (v !== undefined) this.onEntityState(id, v);
    }
  }

  _syncAvailability(up) {
    if (up) this.setAvailable().catch(this.error);
    else this.setUnavailable('EW11 연결 끊김 — 재접속 중').catch(this.error);
  }

  /** { 이벤트명: 메서드명 } — 브릿지의 bell / clock 같은 비-entity 이벤트 구독 */
  busEvents() {
    return {};
  }

  onEntityState() {}

  async cmd(id, action, arg) {
    if (!this._bridge) throw new Error('EW11 not configured');
    await this._bridge.command(id, action, arg);
  }

  set(cap, value) {
    if (this.hasCapability(cap) && this.getCapabilityValue(cap) !== value) {
      this.setCapabilityValue(cap, value).catch(this.error);
    }
  }

  async onDeleted() {
    this.homey.app.removeListener('bridge', this._onBridge);
    this._detach();
  }
};
