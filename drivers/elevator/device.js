'use strict';

const BaseDevice = require('../../lib/BaseDevice');

module.exports = class ElevatorDevice extends BaseDevice {
  async onInit() {
    this.registerCapabilityListener('button', () => this.cmd(this.getData().id, 'press'));
    await super.onInit();
  }
};
