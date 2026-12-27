// How a day runs: when one gets somewhere and leaves again, what does not fit, and a shorter way round.
import { addDays, distanceKm, weekday } from './core.js';

export const toMinutes = (text) => Number(text.slice(0, 2)) * 60 + Number(text.slice(3));
const two = (n) => String(n).padStart(2, '0');
export const toClock = (total) => `${two(Math.floor(total / 60) % 24)}:${two(Math.round(total) % 60)}`;
// The same, but saying so when midnight has passed since the day began.
export const clockText = (total) => `${total < 1440 ? '' : total < 2880 ? '隔天 ' : `${Math.floor(total / 1440)} 天後 `}${toClock(total)}`;
export function spanText(minutes) {
  const [hours, rest] = [Math.floor(minutes / 60), Math.round(minutes % 60)];
  return [hours ? `${hours} 小時` : '', rest || !hours ? `${rest} 分` : ''].filter(Boolean).join(' ');
}

// For every stop of a day: how long the way there takes, when one arrives and leaves, and how much time is to spare.
// `ride` gives minutes from one stop to the next, or null when nobody knows. An arrival is only guessed when the stop
// before says how long one stays there. Behind a stop without a time `left` still holds the soonest one can have left it:
// what comes after cannot be earlier than that, provided any minutes are known at all since the last time on the clock.
export function dayPlan(stops, ride) {
  let left = null;
  let sure = false;
  let vague = false;
  let since = false;
  return stops.map((stop, i) => {
    const way = i ? stop.ride ?? ride(stops[i - 1], stop) : null;
    const soonest = left === null ? null : left + (way ?? 0);
    const planned = stop.time ? toMinutes(stop.time) : null;
    const arrive = planned ?? (sure && way !== null ? Math.round(soonest) : null);
    const staying = i > 0 && stops[i - 1].stay !== undefined;
    const counted = since || staying || way !== null;
    const spare = planned === null || soonest === null || (vague && !counted) ? null : Math.floor(planned - soonest);
    if (arrive !== null) left = Math.max(arrive, spare < 0 ? soonest : 0) + (stop.stay ?? 0);
    else if (soonest !== null) left = soonest + (stop.stay ?? 0);
    sure = arrive !== null && stop.stay !== undefined;
    vague = arrive === null;
    since = planned === null && counted;
    return { stop, way, arrive, guessed: planned === null, leave: sure ? Math.round(left) : null, spare, staying, counted };
  });
}

// When a place opens and closes, in minutes. Closing before opening means after midnight. The same time twice is round the
// clock, which is how a phone has it typed. Without a closing time nobody knows when they close; without an opening time,
// closing in the small hours still means after midnight.
const SMALL_HOURS = 360;
function hours({ open, close }) {
  const to = close ? toMinutes(close) : 1440;
  const from = open ? toMinutes(open) : to < SMALL_HOURS ? SMALL_HOURS : 0;
  return { from, to, always: from === to || (open === '00:00' && to >= 1439) };
}

// The day whose opening hours count on arriving. After midnight that is the next one. Where they are still open from the
// evening before, it is that evening's, also when 00:30 was typed in by hand.
function openingDate(stop, arrive) {
  const nights = arrive === null ? 0 : Math.floor(arrive / 1440);
  const { from, to } = hours(stop);
  const stillOpen = arrive !== null && from > to && arrive % 1440 < to;
  return addDays(stop.date, stillOpen ? nights - 1 : nights);
}

// What to know before setting out, in the words shown beside the stop.
export function stopAlerts({ stop, way, arrive, spare, staying, counted }) {
  const alerts = [];
  if (spare !== null && spare < 0) alerts.push(!counted ? '排在上一站之前的時間' : `趕不上，最快 ${clockText(arrive - spare)} 才會到`);
  else if (spare === 0 && !counted) alerts.push('和上一站同一個時間');
  else if (spare !== null && spare < 10 && way !== null && (staying || spare < 5)) alerts.push(spare ? `有點趕，路上只多 ${spare} 分` : '時間剛剛好，路上不能耽擱');
  const day = weekday(openingDate(stop, arrive));
  if (stop.shut?.includes('日一二三四五六'.indexOf(day))) alerts.push(`星期${day}公休`);
  const { from, to, always } = hours(stop);
  if (arrive !== null && !always) {
    const now = arrive % 1440;
    // Bars and night markets close after midnight.
    const inside = from <= to ? now >= from && now < to : now >= from || now < to;
    if (!inside) alerts.push(stop.open && now < from ? `${stop.open} 才開門` : `${stop.close} 就關門了`);
    else if (stop.stay && stop.close && (to - now + 1440) % 1440 < stop.stay) alerts.push(`${stop.close} 關門，待不滿 ${spanText(stop.stay)}`);
  }
  return alerts;
}

const lengthOf = (list) => list.reduce((sum, stop, i) => sum + (i ? distanceKm(list[i - 1], stop) : 0), 0);

// The shortest way through a day that starts where it starts and keeps every fixed time in its order. Stops without a
// place stay behind the stop they follow. Null when there is nothing worth changing.
export function shorterOrder(stops) {
  const groups = [];
  for (const stop of stops) {
    if (stop.lat !== null || !groups.length) groups.push([stop]);
    else groups.at(-1).push(stop);
  }
  const heads = groups.map(([head]) => head);
  if (heads.length < 4 || heads.length > 11 || heads.some((s) => s.lat === null)) return null;
  const count = heads.length;
  const time = groups.map((group) => group.find((s) => s.time)?.time ?? '');
  // Every timed stop has to wait for the earlier ones.
  const before = heads.map((_, i) => heads.reduce((mask, _head, j) => (time[i] && time[j] && (time[j] < time[i] || (time[j] === time[i] && j < i)) ? mask | (1 << j) : mask), 0));
  if (before[0]) return null;
  const best = new Map([[`1,0`, { km: 0, path: [0] }]]);
  for (let mask = 1; mask < 1 << count; mask += 1) {
    if (!(mask & 1)) continue;
    for (let last = 0; last < count; last += 1) {
      const here = best.get(`${mask},${last}`);
      if (!here) continue;
      for (let next = 1; next < count; next += 1) {
        if (mask & (1 << next) || (before[next] & mask) !== before[next]) continue;
        const key = `${mask | (1 << next)},${next}`;
        const km = here.km + distanceKm(heads[last], heads[next]);
        if (!(best.get(key)?.km <= km)) best.set(key, { km, path: [...here.path, next] });
      }
    }
  }
  const all = (1 << count) - 1;
  const [found] = heads.map((_, last) => best.get(`${all},${last}`)).filter(Boolean).sort((a, b) => a.km - b.km);
  const now = lengthOf(heads);
  if (!found || now - found.km < Math.max(0.3, now * 0.08)) return null;
  return { stops: found.path.flatMap((i) => groups[i]), from: now, to: found.km };
}
