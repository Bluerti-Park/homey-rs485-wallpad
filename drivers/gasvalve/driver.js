'use strict';

const Homey = require('homey');

module.exports = class GasValveDriver extends Homey.Driver {
  async onPairListDevices() {
    return this.homey.app.getEntities('valve').map((e) => ({ name: e.name, data: { id: e.id } }));
  }
};
