// The question for whichever AI someone uses, and reading its answer. No page, no network.
import * as core from './core.js';

const MOST = 200;

export function question(trip, wishes = '') {
  const days = core.tripDays(trip);
  const planned = days.flatMap((date, i) => trip.stops.filter((s) => s.date === date).map((s) => `第${i + 1}天 ${[s.time, s.name].filter(Boolean).join(' ')}`));
  const ideas = (trip.ideas ?? []).map((idea) => idea.name);
  return [
    `請幫我排「${trip.name}」的行程。`,
    trip.place ? `目的地：${trip.place.name}` : '',
    `日期：${trip.startDate} 到 ${trip.endDate}，共 ${days.length} 天`,
    trip.budget ? `總預算：${core.formatAmount(trip.budget, trip.currency)}` : '',
    planned.length ? `已經決定的（請保留）：\n${planned.join('\n')}` : '',
    ideas.length ? `想去但還沒排的：${ideas.join('、')}` : '',
    wishes.trim() ? `我的需求：${wishes.trim()}` : '',
    '請考慮營業時間和路程，順路排，不要排太滿。',
    '回答只要行程，每個景點一行，照這個格式，不要加其他說明：',
    '第1天\n09:00 景點名稱（景點，待90分）一句提醒\n12:00 餐廳名稱（餐飲，待60分）一句提醒',
    `括號裡的類型只能是：${core.KINDS.join('、')}`,
  ].filter(Boolean).join('\n');
}

const NUMBERS = '一二三四五六七八九十';
function dayNumber(text) {
  if (/^\d+$/.test(text)) return Number(text);
  const [, tens, ten, ones] = text.match(/^([二三四五六七八九])?(十)?([一二三四五六七八九])?$/) ?? [];
  const value = (char) => NUMBERS.indexOf(char) + 1;
  return ten ? (tens ? value(tens) : 1) * 10 + (ones ? value(ones) : 0) : value(text);
}

// 下午 2:00 and 2:00 PM are 14:00; 下午 14:00 is that already. Of 2:00 - 4:00 PM only the end says so.
const EARLY = /^(?:上午|早上|清晨|凌晨|a)/i;
function hourOf(hours, half, end) {
  const hour = Number(hours);
  if (!half) return end && /^p/i.test(end.half) && hour < 12 && hour <= end.hour % 12 ? hour + 12 : hour;
  if (EARLY.test(half)) return hour === 12 ? 0 : hour;
  if (/^中午/.test(half)) return hour < 10 ? hour + 12 : hour;
  if (/^晚上/.test(half) && hour === 12) return 0;
  return hour < 12 ? hour + 12 : hour;
}
const HALF = '上午|早上|清晨|凌晨|中午|下午|傍晚|晚上';
const LATIN = '[ap]\\.?m\\b\\.?';
const TIMED = new RegExp(`(?:^|\\s)(?:(${HALF})\\s*)?([01]?\\d|2[0-3])[:：]([0-5]\\d)\\s*(${LATIN})?(?:\\s*[-–—~～至到]\\s*(?:${HALF})?\\s*(\\d{1,2})[:：]\\d{2}\\s*(${LATIN})?)?\\s*[:：,，、-]?\\s*(.+)$`, 'i');

// 金閣寺（鹿苑寺）（景點，待90分）順路: of several brackets the one that says what kind of place it is, or how long one stays.
const KIND = new RegExp(`^\\s*(?:${core.KINDS.join('|')})\\s*(?:[，,、/]|$)`);
function readPlace(rest) {
  const all = [...rest.matchAll(/[（(]([^（()）]*)[）)]/g)];
  const about = all.find(([, inside]) => KIND.test(inside)) ?? all.find(([, inside]) => /待\s*\d/.test(inside));
  if (about) return [rest.slice(0, about.index), about[1], rest.slice(about.index + about[0].length)];
  return rest.match(/^([^（(]+)(?:[（(]([^）)]*)[）)])?(.*)$/s)?.slice(1) ?? [];
}
function stayOf(inside) {
  const [, hours = 0, half, more] = inside.match(/(\d+(?:\.\d+)?)\s*個?(半)?\s*小時(半)?/) ?? [];
  const [, minutes = 0] = inside.match(/(\d+)\s*分/) ?? [];
  return Math.round(Number(hours) * 60 + (half || more ? 30 : 0) + Number(minutes));
}

// Forgiving about how the answer looks: bullets, bold marks, tables and extra words are all common.
export function readAnswer(text, trip) {
  const days = core.tripDays(trip);
  const stops = [];
  let date = days[0];
  for (const raw of text.slice(0, 40000).split('\n')) {
    const line = raw.replace(/[*_`#|]/g, ' ').replace(/^[\s\-•·‧>.]+/, '').trim();
    const day = line.match(/^(?:第\s*([\d一二三四五六七八九十]{1,3})\s*[天日]|day\s*(\d{1,2}))/i);
    if (day) { date = days[dayNumber(day[1] ?? day[2]) - 1] ?? null; if (!/\d{1,2}[:：]\d{2}/.test(line)) continue; }
    const found = line.match(TIMED);
    if (!found || !date) continue;
    const [, half, hours, minutes, latin, endHour, endHalf, rest] = found;
    const [before, inside = '', after = ''] = readPlace(rest);
    const hour = hourOf(hours, half ?? latin, endHalf && { hour: Number(endHour), half: endHalf });
    const name = before?.trim().replace(/[：:，,。]+$/, '');
    if (!name) continue;
    const stay = stayOf(inside);
    const kind = core.KINDS.find((k) => inside.includes(k));
    const known = trip.stops.some((s) => s.date === date && (s.name === name || s.name === `${name}（${inside}）` || s.name === `${name}(${inside})`));
    if (!known) stops.push({ date, time: `${String(hour).padStart(2, '0')}:${minutes}`, name: name.slice(0, 100), lat: null, lng: null, note: after.replace(/^[\s：:，,。、-]+/, '').trim().slice(0, 1000), ...(kind && kind !== '景點' && { kind }), ...(stay >= 1 && stay <= 1440 && { stay }) });
    if (stops.length >= MOST) break;
  }
  return stops;
}
