'use strict';

const Homey = require('homey');

module.exports = class ElevatorDriver extends Homey.Driver {
  async onPairListDevices() {
    return this.homey.app.getEntities('button').map((e) => ({ name: e.name, data: { id: e.id } }));
  }
};
