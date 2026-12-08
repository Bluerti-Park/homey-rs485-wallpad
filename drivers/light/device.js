'use strict';

const BaseDevice = require('../../lib/BaseDevice');

module.exports = class LightDevice extends BaseDevice {
  async onInit() {
    this.registerCapabilityListener('onoff', (v) => this.cmd(this.getData().id, v ? 'on' : 'off'));
    await super.onInit();
  }

  onEntityState(id, v) {
    this.set('onoff', v);
  }
};
