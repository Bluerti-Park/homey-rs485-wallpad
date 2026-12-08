'use strict';

const Homey = require('homey');

module.exports = class OutletDriver extends Homey.Driver {
  async onPairListDevices() {
    const sensors = new Set(this.homey.app.getEntities('sensor').map((e) => e.id));
    return this.homey.app.getEntities('switch').map((e) => {
      const powerId = e.id.replace(/^outlet_/, 'power_');
      return { name: e.name, data: { id: e.id, powerId: sensors.has(powerId) ? powerId : null } };
    });
  }
};
