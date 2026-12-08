'use strict';
const test = require('node:test');
const assert = require('node:assert');
const net = require('net');
const fs = require('fs');
const path = require('path');
const Framer = require('../lib/Framer');
const Bridge = require('../lib/Bridge');
const { parseConfig } = require('../lib/config');

// 실제 버스에서 수집한 프레임을 (기기 종류별 1개, 검침 누적값 익명화) 체크섬 포함 바이트열로 복원
const capture = () => Buffer.concat(JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures/frames.json'), 'utf8')).map((h) => Framer.build([...Buffer.from(h, 'hex')])));

const config = parseConfig(fs.readFileSync(path.join(__dirname, '../presets/ezville.yaml'), 'utf8'));

test('framer: build → push 왕복, 쓰레기 바이트 재동기화', () => {
  const body = [0x0e, 0x11, 0x81, 0x03, 0x00, 0x01, 0x00];
  const f = new Framer();
  const frame = Framer.build(body);
  const out = f.push(Buffer.concat([Buffer.from([0x00, 0xf7, 0xff, 0xff, 0xff]), frame, frame]));
  assert.deepStrictEqual(out, [body, body]);
});

test('framer: 조각난 입력', () => {
  const body = [0x0e, 0x11, 0x81, 0x03, 0x00, 0x01, 0x00];
  const frame = Framer.build(body);
  const f = new Framer();
  assert.deepStrictEqual(f.push(frame.subarray(0, 4)), []);
  assert.deepStrictEqual(f.push(frame.subarray(4)), [body]);
});

test('config: 조명 엔티티 파싱', () => {
  assert.ok(config.entities.length > 5);
  assert.strictEqual(config.header, 0xf7);
});

test('bridge: 상태 해석 + 명령 ack (가짜 EW11)', async () => {
  const light = config.entities.find((e) => e.id === 'light_1_1');
  const stateFrame = (on) => Framer.build([0x0e, 0x11, 0x81, 0x04, 0x00, on ? 1 : 0, 0x00, 0x00]);
  let cmds = 0;
  const server = net.createServer((s) => {
    s.on('data', (d) => {
      cmds += 1;
      if (cmds === 1) return; // 첫 명령은 ack 무시 → 재시도 확인
      s.write(Framer.build([0x0e, 0x11, 0xc1, 0x04, 0x00, 0x01, 0x00, 0x00]));
      s.write(stateFrame(d[6] === 0x01));
    });
  });
  server.on('connection', (s) => {
    const t = setInterval(() => s.write(Framer.build([0x0e, 0x11, 0x01, 0x00])), 20);
    s.on('close', () => clearInterval(t));
    s.on('error', () => {});
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const b = new Bridge({ host: '127.0.0.1', port: server.address().port, config });
  const fast = { ...config, timing: { ...config.timing, txRetry: 3 } };
  b.config = fast;
  b.start();
  await new Promise((r) => b.once('connection', r));
  await b.command(light.id, true);
  assert.ok(cmds >= 2, '재시도 발생');
  await new Promise((r) => setTimeout(r, 50));
  assert.strictEqual(b.getState('light_1_1'), true);
  b.stop();
  server.close();
});

test('실버스 프레임(기기 종류별 33종): 체크섬 전부 유효, 조명 상태 해석', () => {
  const buf = capture();
  const f = new Framer();
  const frames = f.push(buf);
  assert.strictEqual(frames.length, 33);
  assert.strictEqual(f.buf.length, 0);
  const st = {};
  for (const b of frames) for (const e of config.entities) {
    const v = require('../lib/entity').evalState(e, b);
    if (v !== undefined) st[e.id] = v;
  }
  assert.ok('light_1_1' in st);
});

test('실버스 프레임: 난방/콘센트/전력/검침 해석이 HA 값과 일치', () => {
  const { evalState } = require('../lib/entity');
  const f = new Framer();
  const st = {};
  for (const b of f.push(capture())) {
    for (const e of config.entities) {
      const v = evalState(e, b);
      if (v !== undefined) st[e.id] = v;
    }
  }
  assert.deepStrictEqual(st.thermostat_2, { mode: 'off', target: 23, current: 23, away: false });
  // 방 i: 목표 data[8+2i], 현재 data[9+2i] (실측: 2번 방 설정온도를 바꾸면 data[12] 가 변함)
  assert.deepStrictEqual(st.thermostat_3, { mode: 'off', target: 5, current: 22, away: true });
  assert.deepStrictEqual(st.thermostat_1, { mode: 'off', target: 22, current: 23, away: false });
  assert.strictEqual(st.outlet_1_1, true);
  assert.strictEqual(st.power_1_2, 90001.6); // 첫 자리는 상태 플래그, 실제 1.6W
  assert.strictEqual(st.total_power_usage, 123.4); // 누적값은 fixture 에서 익명화
});

test('명령 해석: 난방 온도(정수 반올림·범위), 검침 갱신, 엘리베이터(ack 없음)', () => {
  const t = config.entities.find((e) => e.id === 'thermostat_1');
  assert.deepStrictEqual(t.commandTemperature(23).data, [0x36, 0x11, 0x44, 0x01, 23]);
  assert.deepStrictEqual(t.commandTemperature(23).ack, [0x36, 0x11, 0xc4]);
  const el = config.entities.find((e) => e.id === 'elevator_call');
  assert.strictEqual(el.commandPress.ack, null);
  const w = config.entities.find((e) => e.id === 'total_water_usage');
  assert.deepStrictEqual(w.commandUpdate.data, [0x30, 0x01, 0x01, 0x00]);
  assert.strictEqual(config.entities.length, 9 + 14 + 10 + 4 + 1 + 1);
});

test('표현식 평가기는 허용되지 않은 식별자를 거부', () => {
  const { compile } = require('../lib/expr');
  assert.throws(() => compile('process.exit(1)', ['data']));
  assert.throws(() => compile('constructor', ['data']));
  assert.strictEqual(compile('bitAnd(data[0], 0x7F) + 1', ['data'])([0x81]), 2);
});

test('시각방송 디코딩(BCD) + 오차 계산', () => {
  const { parseClock, format, driftSeconds } = require('../lib/clock');
  const body = [0x39, 0xff, 0x51, 0x08, 0x20, 0x26, 0x12, 0x08, 0x02, 0x09, 0x09, 0x34];
  const f = parseClock(body);
  assert.strictEqual(format(f), '2026-12-08 09:09:34');
  assert.strictEqual(f.weekday, 2);
  const now = new Date('2026-12-08T00:09:30Z'); // KST 09:09:30
  assert.strictEqual(driftSeconds(f, now, 'Asia/Seoul'), 4);
  assert.strictEqual(parseClock([0x39, 0xff, 0x51, 0x08, 0x20, 0x26, 0x13, 0x08, 0x02, 0x09, 0x09, 0x34]), null);
});

test('실버스 프레임에서 시각방송 프레임 인식', () => {
  const { parseClock } = require('../lib/clock');
  const f = new Framer();
  const clocks = f.push(capture()).map(parseClock).filter(Boolean);
  assert.ok(clocks.length >= 1);
  assert.strictEqual(clocks[0].year, 2026);
});

test('bridge: 벨 프레임(40 02 93) → bell 이벤트, 시각 프레임 → clock 이벤트', async () => {
  const server = net.createServer((s) => {
    s.write(Framer.build([0x40, 0x02, 0x93, 0x00]));
    s.write(Framer.build([0x39, 0xff, 0x51, 0x08, 0x20, 0x26, 0x12, 0x08, 0x02, 0x09, 0x09, 0x34]));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const b = new Bridge({ host: '127.0.0.1', port: server.address().port, config });
  const got = { bell: 0, clock: null };
  b.on('bell', () => got.bell++);
  b.on('clock', (c) => (got.clock = c));
  b.start();
  await new Promise((r) => setTimeout(r, 300));
  b.stop();
  server.close();
  assert.strictEqual(got.bell, 1);
  assert.strictEqual(got.clock.hour, 9);
});
