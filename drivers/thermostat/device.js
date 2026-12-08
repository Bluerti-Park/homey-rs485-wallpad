'use strict';

const BaseDevice = require('../../lib/BaseDevice');

module.exports = class ThermostatDevice extends BaseDevice {
  async onInit() {
    const id = this.getData().id;
    this.registerCapabilityListener('onoff', (v) => this.cmd(id, v ? 'heat' : 'off'));
    // 월패드는 온도 설정 명령을 받으면 난방을 자동으로 켠다
    this.registerCapabilityListener('target_temperature', (v) => this.cmd(id, 'temperature', v));
    this.registerCapabilityListener('rs485_away', (v) => this.cmd(id, v ? 'away' : 'home'));
    await super.onInit();
  }

  onEntityState(id, s) {
    if (s.mode) this.set('onoff', s.mode === 'heat');
    if (typeof s.target === 'number' && s.target >= 5) this.set('target_temperature', s.target);
    if (typeof s.current === 'number') this.set('measure_temperature', s.current);
    if (typeof s.away === 'boolean') this.set('rs485_away', s.away);
  }
};
