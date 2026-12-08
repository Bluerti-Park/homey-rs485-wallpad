'use strict';

const Homey = require('homey');
const fs = require('fs');
const path = require('path');
const Bridge = require('./lib/Bridge');
const { parseConfig } = require('./lib/config');

const DEFAULT_PRESET = 'ezville.yaml';

module.exports = class RS485WallpadApp extends Homey.App {
  async onInit() {
    this.bridge = null;
    this.config = null;

    this._cards = {
      lost: this.homey.flow.getTriggerCard('ew11_connection_lost'),
      restored: this.homey.flow.getTriggerCard('ew11_connection_restored'),
      bell: this.homey.flow.getTriggerCard('doorbell_rang'),
    };
    this.homey.flow.getConditionCard('ew11_connected').registerRunListener(() => !!(this.bridge && this.bridge.connected));
    this.homey.flow.getConditionCard('clock_drift_exceeds').registerRunListener((args) => {
      const drift = args.device.getCapabilityValue('rs485_clock_drift');
      return typeof drift === 'number' && Math.abs(drift) >= args.seconds;
    });
    this.homey.flow.getActionCard('set_away').registerRunListener((args) => args.device.triggerCapabilityListener('rs485_away', args.mode === 'on'));

    this._startBridge();
    this.homey.settings.on('set', (key) => {
      if (['host', 'port', 'config'].includes(key)) this._startBridge();
    });
    this.log('RS485 Wallpad app started');
  }

  _loadConfigText() {
    const custom = this.homey.settings.get('config');
    if (custom && custom.trim()) return custom;
    return fs.readFileSync(path.join(__dirname, 'presets', DEFAULT_PRESET), 'utf8');
  }

  _startBridge() {
    if (this.bridge) {
      this.bridge.stop();
      this.bridge.removeAllListeners();
      this.bridge = null;
    }
    try {
      this.config = parseConfig(this._loadConfigText());
    } catch (err) {
      this.error('config error:', err.message);
      this.config = { header: 0xf7, timing: { txDelay: 10, txTimeout: 800, txRetry: 3 }, entities: [] };
      this.emit('bridge', null);
      return;
    }
    const host = this.homey.settings.get('host');
    const port = Number(this.homey.settings.get('port')) || 8899;
    if (!host) {
      this.log('EW11 host not set — waiting for settings');
      this.emit('bridge', null);
      return;
    }
    this.bridge = new Bridge({ host, port, config: this.config, log: (m) => this.log(m) });
    // 최초 연결은 '복구'로 알리지 않는다(앱 시작/재설정 때마다 알림이 가지 않도록)
    let wasConnected = false;
    this.bridge.on('connection', (up) => {
      if (up) {
        if (wasConnected) this._cards.restored.trigger().catch(this.error);
        wasConnected = true;
      } else if (wasConnected) {
        this._cards.lost.trigger().catch(this.error);
      }
    });
    this.bridge.on('bell', () => this._cards.bell.trigger().catch(this.error));
    this.bridge.start();
    this.emit('bridge', this.bridge);
  }

  /** 드라이버/디바이스가 브릿지 교체를 감지할 수 있도록 */
  getBridge() {
    return this.bridge;
  }

  getEntities(type) {
    return (this.config ? this.config.entities : []).filter((e) => e.type === type);
  }

  async onUninit() {
    if (this.bridge) this.bridge.stop();
  }
};
