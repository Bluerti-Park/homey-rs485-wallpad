'use strict';

const yaml = require('js-yaml');
const { compile } = require('./expr');

const ONOFF_TYPES = ['light', 'switch'];

const bytes = (arr) => (arr || []).map(Number);

function rule(r) {
  if (!r) return null;
  return {
    offset: r.offset || 0,
    data: bytes(r.data),
    mask: r.mask ? bytes(r.mask) : null,
    inverted: !!r.inverted,
  };
}

function command(c) {
  if (!c) return null;
  return { data: bytes(c.data), ack: c.ack ? bytes(c.ack) : null };
}

function numberSpec(n) {
  if (!n) return null;
  return {
    offset: n.offset || 0,
    length: n.length || 1,
    precision: n.precision || 0,
    signed: !!n.signed,
    decode: n.decode || 'unsigned',
  };
}

/** command_temperature: '[[0x36, 0x11, 0x44, 0x01, x], [0x36, 0x11, 0xc4]]' → (x) => {data, ack} */
function tempCommand(src) {
  if (!src) return null;
  const fn = compile(String(src), ['x']);
  return (x) => {
    const [data, ack] = fn(x);
    return { data: data.map(Number), ack: ack ? ack.map(Number) : null };
  };
}

function base(type, e) {
  return { type, id: e.id, name: e.name || e.id, state: bytes(e.state && e.state.data) };
}

function parseConfig(text) {
  const root = yaml.load(text);
  const hb = root && root.homenet_bridge;
  if (!hb) throw new Error('homenet_bridge 섹션이 없습니다');

  const pd = hb.packet_defaults || {};
  const header = pd.rx_header ? Number(pd.rx_header[0]) : 0xf7;
  const checksum = pd.rx_checksum2 || pd.rx_checksum;
  if (checksum && checksum !== 'xor_add') {
    throw new Error(`지원하지 않는 checksum: ${checksum} (현재 xor_add 만 지원)`);
  }
  if (pd.rx_footer) throw new Error('footer 가 있는 프로토콜은 아직 지원하지 않습니다');

  const timing = {
    txDelay: parseInt(pd.tx_delay, 10) || 10,
    txTimeout: Math.max(parseInt(pd.tx_timeout, 10) || 200, 800),
    txRetry: pd.tx_retry_cnt != null ? Math.min(Number(pd.tx_retry_cnt), 3) : 3,
  };

  const entities = [];
  for (const type of ONOFF_TYPES) {
    for (const e of hb[type] || []) {
      entities.push({
        ...base(type, e),
        stateOn: rule(e.state_on),
        stateOff: rule(e.state_off),
        commandOn: command(e.command_on),
        commandOff: command(e.command_off),
      });
    }
  }
  for (const e of hb.sensor || []) {
    entities.push({
      ...base('sensor', e),
      unit: e.unit_of_measurement || '',
      decimals: e.accuracy_decimals,
      number: numberSpec(e.state_number),
      commandUpdate: command(e.command_update),
    });
  }
  for (const e of hb.climate || []) {
    const v = e.visual || {};
    entities.push({
      ...base('climate', e),
      min: parseFloat(v.min_temperature) || 5,
      max: parseFloat(v.max_temperature) || 40,
      step: parseFloat(v.temperature_step) || 0.5,
      target: e.state_temperature_target ? compile(String(e.state_temperature_target), ['data']) : null,
      current: e.state_temperature_current ? compile(String(e.state_temperature_current), ['data']) : null,
      stateOff: rule(e.state_off),
      stateHeat: rule(e.state_heat),
      stateAway: rule(e.state_preset_away),
      stateNone: rule(e.state_preset_none),
      commandOff: command(e.command_off),
      commandHeat: command(e.command_heat),
      commandAway: command(e.command_preset_away),
      commandNone: command(e.command_preset_none),
      commandTemperature: tempCommand(e.command_temperature),
    });
  }
  for (const e of hb.valve || []) {
    entities.push({
      ...base('valve', e),
      stateOpen: rule(e.state_open),
      stateClosed: rule(e.state_closed),
      commandClose: command(e.command_close),
      commandOpen: command(e.command_open),
    });
  }
  for (const e of hb.button || []) {
    entities.push({ ...base('button', e), commandPress: command(e.command_press) });
  }
  return { header, timing, entities };
}

module.exports = { parseConfig };
