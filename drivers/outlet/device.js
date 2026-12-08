'use strict';

const BaseDevice = require('../../lib/BaseDevice');

module.exports = class OutletDevice extends BaseDevice {
  entityIds() {
    const { id, powerId } = this.getData();
    return powerId ? [id, powerId] : [id];
  }

  async onInit() {
    this.registerCapabilityListener('onoff', (v) => this.cmd(this.getData().id, v ? 'on' : 'off'));
    await super.onInit();
  }

  onEntityState(id, v) {
    if (id === this.getData().id) this.set('onoff', v);
    // 전력 값의 첫 자리는 상태 플래그(1/9) → 하위 4자리(0.1W 단위 포함)만 실제 전력
    else this.set('measure_power', Math.round((v % 10000) * 10) / 10);
  }
};
