'use strict';

const BaseDevice = require('../../lib/BaseDevice');

const RESET_MS = 10000;

/** 현관 도어폰 벨 울림(0x40 0x02 0x93) → alarm_generic ON, 10초 후 OFF. 문 열기는 일부러 구현하지 않음. */
module.exports = class DoorbellDevice extends BaseDevice {
  entityIds() {
    return [];
  }

  async onInit() {
    if (this.getCapabilityValue('alarm_generic') === null) await this.setCapabilityValue('alarm_generic', false).catch(this.error);
    await super.onInit();
  }

  busEvents() {
    return { bell: 'onBell' };
  }

  onBell() {
    this.log('도어폰 벨 울림');
    this.set('alarm_generic', true);
    clearTimeout(this._resetTimer);
    this._resetTimer = setTimeout(() => this.set('alarm_generic', false), RESET_MS);
  }

  async onDeleted() {
    clearTimeout(this._resetTimer);
    await super.onDeleted();
  }
};
