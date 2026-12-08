'use strict';

const { xorAdd } = require('./checksum');

const MAX_LEN = 64;

/**
 * 바이트 스트림에서 프레임을 잘라낸다.
 * frame = header | dev | sub | cmd | len | data[len] | xor | add
 * emit 되는 body = [dev, sub, cmd, len, ...data]  (header/checksum 제외, yaml offset 기준과 동일)
 */
class Framer {
  constructor({ header = 0xf7 } = {}) {
    this.header = header;
    this.buf = [];
  }

  push(chunk) {
    for (const b of chunk) this.buf.push(b);
    const frames = [];
    for (;;) {
      const i = this.buf.indexOf(this.header);
      if (i < 0) {
        this.buf = [];
        break;
      }
      if (i > 0) this.buf.splice(0, i);
      if (this.buf.length < 5) break;
      if (this.buf[4] > MAX_LEN) {
        this.buf.splice(0, 1); // 비정상 길이 → 가짜 헤더로 보고 재동기화
        continue;
      }
      const total = 7 + this.buf[4];
      if (this.buf.length < total) break;
      const raw = this.buf.slice(0, total);
      const [x, a] = xorAdd(raw.slice(0, total - 2));
      if (x === raw[total - 2] && a === raw[total - 1]) {
        frames.push(raw.slice(1, total - 2));
        this.buf.splice(0, total);
      } else {
        this.buf.splice(0, 1); // 체크섬 불일치 → 1바이트 버리고 재동기화
      }
    }
    return frames;
  }

  static build(body, header = 0xf7) {
    const head = [header, ...body];
    return Buffer.from([...head, ...xorAdd(head)]);
  }
}

module.exports = Framer;
