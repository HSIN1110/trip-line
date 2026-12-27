// The question for whichever AI someone uses, and reading its answer. No page, no network.
import * as core from './core.js';
import { publicName, publicTitle } from './wording.js';

const MOST = 200;

export function question(trip, wishes = '') {
  const days = core.tripDays(trip);
  const planned = days.flatMap((date, i) => trip.stops.filter((s) => s.date === date).map((s) => `第${i + 1}天 ${[s.time, publicName(s.name, s.kind)].filter(Boolean).join(' ')}`));
  const ideas = (trip.ideas ?? []).map((idea) => publicName(idea.name, idea.kind));
  return [
    `請幫我排「${publicTitle(trip.name)}」的行程。`,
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
// 下午2點半 and 上午9點到11點 at the start of a line, but not "3 點提醒".
const SPOKEN = new RegExp(`^((?:${HALF})?\\s*)([01]?\\d|2[0-3])\\s*[點点](?!\\s*(?:提醒|注意|建議|重點|說明|原因|原則))(?:(半)|\\s*([0-5]?\\d)\\s*分|[整鐘])?(\\s*[-–—~～至到]\\s*(?:${HALF})?\\s*)?`);
function inFigures(line) {
  const clock = (_, lead, hour, half, minutes, to = '') => `${lead}${hour}:${half ? '30' : (minutes ?? '0').padStart(2, '0')}${to}`;
  const [spoken] = line.match(SPOKEN) ?? [''];
  if (!spoken) return line;
  const rest = line.slice(spoken.length);
  const range = /[-–—~～至到]/.test(spoken);
  return spoken.replace(SPOKEN, clock) + (range ? rest.replace(SPOKEN, clock).replace(/^(\d{1,2}:\d{2})(?=\S)/, '$1 ') : ` ${rest}`);
}
const TIMED = new RegExp(`(?:^|\\s)(?:(${HALF})\\s*)?([01]?\\d|2[0-3])[:：]([0-5]\\d)\\s*(${LATIN})?(?:\\s*[-–—~～至到]\\s*(${HALF})?\\s*(\\d{1,2})[:：](\\d{2})\\s*(${LATIN})?)?[\\s:：,，、|｜>→➜➔)）\\]】–—-]*(.+)$`, 'i');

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
// 09:00–11:00 is a stay of two hours. An end before the start is after noon or midnight, unless that makes it very long: then it is a slip.
function spanOf(start, half, hours, minutes) {
  if (!hours || hours > 24 || minutes > 59) return 0;
  const end = hourOf(hours, half) * 60 + Number(minutes);
  if (end > start) return end - start;
  const later = [...(half || hours > 12 ? [] : [720]), 1440].map((more) => end + more - start).find((span) => span > 0);
  return later <= 600 ? later : 0;
}

// What a line says about the day that follows: its date, null for a day outside the trip, undefined for nothing.
function dayOf(line, days) {
  const [, number, latin, short] = line.match(/^(?:第\s*([\d一二三四五六七八九十]{1,3})\s*[天日]|day\s*(\d{1,2})|d(\d{1,2})(?=\s*(?:$|[\p{P}\p{S}]|星期|週)))/iu) ?? [];
  if (number ?? latin ?? short) return days[dayNumber(number ?? latin ?? short) - 1] ?? null;
  const [, year, month, date, rest] = line.match(/^(?:(\d{4})\s*[-/.年]\s*)?(\d{1,2})\s*[-/.月]\s*(\d{1,2})(?!\d|\s*[:：點点])\s*日?(.*)$/) ?? [];
  // 9.30 can be a time and 10-12 a span; with a year in front, or as 9/30 or 9月30日, it is a date.
  if (!month || !(year || /^\d{1,2}\s*[/月]/.test(line))) return undefined;
  const two = (text) => text.padStart(2, '0');
  const found = days.find((day) => day.slice(5) === `${two(month)}-${two(date)}` && (!year || day.startsWith(year)));
  if (/^\s*[的個份人]/.test(rest)) return undefined;
  return found ?? (year || /^\d{1,2}\s*月/.test(line) || /^\s*(?:$|[（(]|星期|週)/.test(rest) ? null : undefined);
}

// Forgiving about how the answer looks: bullets, bold marks, tables and extra words are all common.
export function readAnswer(text, trip) {
  const days = core.tripDays(trip);
  const stops = [];
  let date = days[0];
  for (const raw of text.slice(0, 40000).split('\n')) {
    // Bullets, brackets and little pictures in front say nothing.
    const line = inFigures(raw.replace(/[*_`#|]/g, ' ').replace(/^[\s\p{P}\p{S}\p{M}\u200d]+/u, '').trim());
    const day = dayOf(line, days);
    if (day !== undefined) { date = day; if (!/\d{1,2}[:：]\d{2}/.test(line)) continue; }
    const found = line.match(TIMED);
    if (!found || !date) continue;
    const [, half, hours, minutes, latin, endWord, endHour, endMinutes, endHalf, rest] = found;
    const [before, inside = '', after = ''] = readPlace(rest);
    const hour = hourOf(hours, half ?? latin, endHalf && { hour: Number(endHour), half: endHalf });
    const name = before?.trim().replace(/[：:，,。]+$/, '');
    if (!name) continue;
    const kind = core.KINDS.find((k) => inside.includes(k));
    const stay = stayOf(inside) || (kind === '住宿' ? 0 : spanOf(hour * 60 + Number(minutes), endWord ?? endHalf, endHour, endMinutes));
    // The question gave the names without their codes, so that is how they come back.
    const known = trip.stops.some((s) => s.date === date && [s.name, publicName(s.name, s.kind)].some((own) => own === name || own === `${name}（${inside}）` || own === `${name}(${inside})`));
    if (!known) stops.push({ date, time: `${String(hour).padStart(2, '0')}:${minutes}`, name: name.slice(0, 100), lat: null, lng: null, note: after.replace(/^[\s：:，,。、-]+/, '').trim().slice(0, 1000), ...(kind && kind !== '景點' && { kind }), ...(stay >= 1 && stay <= 1440 && { stay }) });
    if (stops.length >= MOST) break;
  }
  return stops;
}
