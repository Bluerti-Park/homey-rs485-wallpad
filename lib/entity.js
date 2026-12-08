'use strict';

function startsWith(body, prefix) {
  return prefix.every((b, i) => body[i] === b);
}

// yaml 의 offset/data[i] 는 헤더(F7)를 0으로 센다 → body(헤더 제외) 인덱스는 i - 1
function ruleMatches(r, body) {
  let eq = true;
  r.data.forEach((d, i) => {
    const m = r.mask ? r.mask[i] : 0xff;
    if (((body[r.offset - 1 + i] ?? -1) & m) !== (d & m)) eq = false;
  });
  return r.inverted ? !eq : eq;
}

function decodeNumber(spec, body) {
  const raw = [];
  for (let i = 0; i < spec.length; i++) {
    const b = body[spec.offset - 1 + i];
    if (b === undefined) return undefined;
    raw.push(b);
  }
  let v;
  if (spec.decode === 'bcd') {
    v = 0;
    for (const b of raw) v = v * 100 + (b >> 4) * 10 + (b & 0x0f);
  } else {
    v = raw.reduce((a, b) => a * 256 + b, 0);
    if (spec.signed && raw[0] & 0x80) v -= 256 ** raw.length;
  }
  return v / 10 ** spec.precision;
}

/**
 * body 가 이 entity 의 상태 프레임이면 값을, 아니면 undefined.
 *  light/switch → boolean, sensor → number,
 *  climate → {mode:'off'|'heat', target, current, away}, valve → 'open'|'closed'
 */
function evalState(e, body) {
  if (!e.state.length || !startsWith(body, e.state)) return undefined;
  switch (e.type) {
    case 'light':
    case 'switch':
      if (e.stateOn && ruleMatches(e.stateOn, body)) return true;
      if (e.stateOff && ruleMatches(e.stateOff, body)) return false;
      return undefined;
    case 'sensor':
      return e.number ? decodeNumber(e.number, body) : undefined;
    case 'climate': {
      const data = [0xf7, ...body]; // 표현식의 data[i] 는 헤더 포함 인덱스
      const out = {};
      if (e.stateOff && ruleMatches(e.stateOff, body)) out.mode = 'off';
      else if (e.stateHeat && ruleMatches(e.stateHeat, body)) out.mode = 'heat';
      if (e.target) out.target = e.target(data);
      if (e.current) out.current = e.current(data);
      // away/none 규칙이 모두 맞는 yaml 도 있어(mask 가 헤더비트를 못 거름) away 를 우선하지 않고 none 이 명시적으로 안 맞을 때만 away
      if (e.stateAway && e.stateNone) {
        const a = ruleMatches(e.stateAway, body);
        const n = ruleMatches(e.stateNone, body);
        out.away = a && !n;
      }
      return out;
    }
    case 'valve':
      if (e.stateClosed && ruleMatches(e.stateClosed, body)) return 'closed';
      if (e.stateOpen && ruleMatches(e.stateOpen, body)) return 'open';
      return undefined;
    default:
      return undefined;
  }
}

module.exports = { evalState, startsWith, ruleMatches };
