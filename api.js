'use strict';

// 진단용 API: 페어링 UI 없이 브릿지 상태 확인/명령 시험
module.exports = {
  async getStatus({ homey }) {
    const b = homey.app.getBridge();
    const count = {};
    for (const e of homey.app.config ? homey.app.config.entities : []) count[e.type] = (count[e.type] || 0) + 1;
    return {
      configured: !!b,
      connected: !!(b && b.connected),
      entities: count,
      clock: b && b.clock ? require('./lib/clock').format(b.clock) : null,
      states: b ? Object.fromEntries(b.states) : {},
    };
  },
  async postCommand({ homey, body }) {
    const b = homey.app.getBridge();
    if (!b) throw new Error('bridge not configured');
    const t = Date.now();
    await b.command(body.id, body.action !== undefined ? body.action : !!body.on, body.arg);
    return { ok: true, ackMs: Date.now() - t };
  },
};
