'use strict';

const Homey = require('homey');

module.exports = class LightDriver extends Homey.Driver {
  async onPairListDevices() {
    return this.homey.app.getEntities('light').map((e) => ({
      name: e.name,
      data: { id: e.id },
    }));
  }
};
