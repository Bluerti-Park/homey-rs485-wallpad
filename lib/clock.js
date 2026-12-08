'use strict';

// 월패드 시각 방송: body = [0x39, 0xff, 0x51, 0x08, yy_hi, yy_lo, mm, dd, weekday, hh, mi, ss] (모두 BCD)
const bcd = (b) => (b >> 4) * 10 + (b & 0x0f);

function parseClock(body) {
  if (body.length < 12 || body[0] !== 0x39 || body[1] !== 0xff || body[2] !== 0x51 || body[3] !== 0x08) return null;
  const f = {
    year: bcd(body[4]) * 100 + bcd(body[5]),
    month: bcd(body[6]),
    day: bcd(body[7]),
    weekday: bcd(body[8]), // 0=일 … 6=토 (2026-12-08 화 = 2)
    hour: bcd(body[9]),
    minute: bcd(body[10]),
    second: bcd(body[11]),
  };
  if (f.month < 1 || f.month > 12 || f.day < 1 || f.day > 31 || f.hour > 23 || f.minute > 59 || f.second > 59) return null;
  return f;
}

function format(f) {
  const p = (n) => String(n).padStart(2, '0');
  return `${f.year}-${p(f.month)}-${p(f.day)} ${p(f.hour)}:${p(f.minute)}:${p(f.second)}`;
}

function localFields(date, timeZone) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
  }).formatToParts(date);
  const g = (t) => Number(parts.find((x) => x.type === t).value);
  return { year: g('year'), month: g('month'), day: g('day'), hour: g('hour'), minute: g('minute'), second: g('second') };
}

const asMs = (f) => Date.UTC(f.year, f.month - 1, f.day, f.hour, f.minute, f.second);

/** 월패드 시각 - 실제 시각 (초). 양수 = 월패드가 빠름 */
function driftSeconds(f, now, timeZone) {
  return Math.round((asMs(f) - asMs(localFields(now, timeZone))) / 1000);
}

module.exports = { parseClock, format, driftSeconds, localFields };
