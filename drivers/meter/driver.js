'use strict';

const Homey = require('homey');

const IDS = ['current_power_usage', 'total_power_usage', 'total_water_usage', 'total_gas_usage'];

module.exports = class MeterDriver extends Homey.Driver {
  async onPairListDevices() {
    const have = this.homey.app.getEntities('sensor').some((e) => IDS.includes(e.id));
    return have ? [{ name: '월패드 검침 (전기/수도/가스)', data: { id: 'meter' } }] : [];
  }
};
