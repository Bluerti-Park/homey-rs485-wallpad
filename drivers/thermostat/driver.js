'use strict';

const Homey = require('homey');

module.exports = class ThermostatDriver extends Homey.Driver {
  async onPairListDevices() {
    return this.homey.app.getEntities('climate').map((e) => ({ name: e.name, data: { id: e.id } }));
  }
};
