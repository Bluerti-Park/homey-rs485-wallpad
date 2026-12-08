'use strict';

// 현대통신(HT) 계열 F7 프로토콜: frame = F7 | body... | xor | add
// xor = F7..body 전체 XOR, add = (F7..body + xor) 합의 하위 1바이트.
function xorAdd(bytes) {
  let xor = 0;
  let sum = 0;
  for (const b of bytes) {
    xor ^= b;
    sum += b;
  }
  return [xor & 0xff, (sum + xor) & 0xff];
}

module.exports = { xorAdd };
