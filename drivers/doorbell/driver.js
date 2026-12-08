'use strict';

const Homey = require('homey');

module.exports = class DoorbellDriver extends Homey.Driver {
  async onPairListDevices() {
    return [{ name: '현관 도어폰 벨', data: { id: 'doorbell' } }];
  }
};
