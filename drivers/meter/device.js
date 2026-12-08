'use strict';

const BaseDevice = require('../../lib/BaseDevice');
const { format, driftSeconds } = require('../../lib/clock');

const MAP = {
  current_power_usage: 'measure_power',
  total_power_usage: 'meter_power',
  total_water_usage: 'meter_water',
  total_gas_usage: 'meter_gas',
};

module.exports = class MeterDevice extends BaseDevice {
  entityIds() {
    return Object.keys(MAP);
  }

  async onInit() {
    // 이전 버전(0.2.0)에서 만든 기기에 시계 capability 추가
    for (const c of ['rs485_wallpad_time', 'rs485_clock_drift']) {
      if (!this.hasCapability(c)) await this.addCapability(c).catch(this.error);
    }
    await super.onInit();
    if (this._bridge && this._bridge.clock) this.onClock(this._bridge.clock);
  }

  busEvents() {
    return { clock: 'onClock' };
  }

  onEntityState(id, v) {
    this.set(MAP[id], v);
  }

  /** 월패드 시각 방송(0x39 0xff 0x51) → 시각 문자열 + 실제 시각과의 오차(초) */
  onClock(f) {
    this.set('rs485_wallpad_time', format(f));
    this.set('rs485_clock_drift', driftSeconds(f, new Date(), this.homey.clock.getTimezone()));
  }
};
