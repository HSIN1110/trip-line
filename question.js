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
const dayNumber = (text) => (/^\d+$/.test(text) ? Number(text) : text.length === 1 ? NUMBERS.indexOf(text) + 1 : text.startsWith('十') ? 10 + NUMBERS.indexOf(text[1]) + 1 : 0);

// Forgiving about how the answer looks: bullets, bold marks, tables and extra words are all common.
export function readAnswer(text, trip) {
  const days = core.tripDays(trip);
  const stops = [];
  let date = days[0];
  for (const raw of text.slice(0, 40000).split('\n')) {
    const line = raw.replace(/[*_`#|]/g, ' ').replace(/^[\s\-•·‧>.]+/, '').trim();
    const day = line.match(/^(?:第\s*([\d一二三四五六七八九十]{1,3})\s*[天日]|day\s*(\d{1,2}))/i);
    if (day) { date = days[dayNumber(day[1] ?? day[2]) - 1] ?? null; if (!/\d{1,2}[:：]\d{2}/.test(line)) continue; }
    const found = line.match(/(?:^|\s)([01]?\d|2[0-3])[:：]([0-5]\d)(?:\s*[-–—~～至到]\s*\d{1,2}[:：]\d{2})?\s*[:：,，、-]?\s*(.+)$/);
    if (!found || !date) continue;
    const [, hours, minutes, rest] = found;
    const [, before, inside = '', after = ''] = rest.match(/^([^（(]+)(?:[（(]([^）)]*)[）)])?(.*)$/s) ?? [];
    const name = before?.trim().replace(/[：:，,。]+$/, '');
    if (!name) continue;
    const span = inside.match(/(\d+(?:\.\d+)?)\s*(小時|分)/);
    const stay = span ? Math.round(Number(span[1]) * (span[2] === '小時' ? 60 : 1)) : 0;
    const kind = core.KINDS.find((k) => inside.includes(k));
    const known = trip.stops.some((s) => s.date === date && s.name === name);
    if (!known) stops.push({ date, time: `${hours.padStart(2, '0')}:${minutes}`, name: name.slice(0, 100), lat: null, lng: null, note: after.replace(/^[\s：:，,。、-]+/, '').trim().slice(0, 1000), ...(kind && kind !== '景點' && { kind }), ...(stay >= 1 && stay <= 1440 && { stay }) });
    if (stops.length >= MOST) break;
  }
  return stops;
}
