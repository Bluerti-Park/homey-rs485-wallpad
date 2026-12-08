'use strict';

const BaseDevice = require('../../lib/BaseDevice');

module.exports = class GasValveDevice extends BaseDevice {
  async onInit() {
    this.registerCapabilityListener('button', () => this.cmd(this.getData().id, 'close'));
    await super.onInit();
  }

  onEntityState(id, v) {
    this.set('rs485_gas_closed', v === 'closed');
  }
};
