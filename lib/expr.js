'use strict';

// homenet_bridge yaml 의 간단한 표현식(bitAnd, double, 삼항, data[i], x)만 허용하는 미니 평가기.
const ALLOWED_IDENTS = new Set(['data', 'x', 'bitAnd', 'bitOr', 'double', 'int']);
const CHARSET = /^[\w\s[\],.()<>=!?:+\-*/&|^~%]*$/;

function compile(src, argNames) {
  if (!CHARSET.test(src)) throw new Error(`허용되지 않는 문자가 표현식에 있음: ${src}`);
  const stripped = src.replace(/0x[0-9a-fA-F]+/g, '0').replace(/\d+(\.\d+)?/g, '0');
  for (const id of stripped.match(/[A-Za-z_]\w*/g) || []) {
    if (!ALLOWED_IDENTS.has(id)) throw new Error(`허용되지 않는 식별자 '${id}': ${src}`);
  }
  const fn = new Function(...argNames, 'bitAnd', 'bitOr', 'double', 'int', `return (${src});`);
  return (...vals) => fn(...vals, (a, b) => a & b, (a, b) => a | b, (v) => Number(v), (v) => Math.trunc(v));
}

module.exports = { compile };
