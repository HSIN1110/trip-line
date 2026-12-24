export const CATEGORIES = ['交通', '住宿', '餐飲', '門票', '購物', '其他'];
export const KINDS = ['景點', '餐飲', '住宿', '交通', '購物'];
export const DECIMALS = { TWD: 0, JPY: 0, KRW: 0, USD: 2, EUR: 2, GBP: 2, HKD: 2, CNY: 2, THB: 2, SGD: 2 };
export const MAX_DAYS = 60;
const MAX_AMOUNT = 1e12;
const DAY_MS = 86400000;

export const emptyState = () => ({ schemaVersion: 1, trips: [] });

export function isDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const ms = Date.parse(value + 'T00:00:00Z');
  return !Number.isNaN(ms) && new Date(ms).toISOString().slice(0, 10) === value;
}

export function tripDays({ startDate, endDate }) {
  const start = Date.parse(startDate + 'T00:00:00Z');
  const count = Math.round((Date.parse(endDate + 'T00:00:00Z') - start) / DAY_MS) + 1;
  return Array.from({ length: Math.max(0, count) }, (_, i) => new Date(start + i * DAY_MS).toISOString().slice(0, 10));
}

export const shortDate = (date) => `${Number(date.slice(5, 7))}/${Number(date.slice(8))}`;
export const weekday = (date) => '日一二三四五六'[new Date(date + 'T00:00:00Z').getUTCDay()];
const daysBetween = (from, to) => Math.round((Date.parse(to + 'T00:00:00Z') - Date.parse(from + 'T00:00:00Z')) / DAY_MS);
export const addDays = (date, days) => new Date(Date.parse(date + 'T00:00:00Z') + days * DAY_MS).toISOString().slice(0, 10);

export function tripPhase({ startDate, endDate }, today) {
  if (today < startDate) return { phase: 'before', days: daysBetween(today, startDate) };
  if (today > endDate) return { phase: 'after', days: daysBetween(endDate, today) };
  return { phase: 'during', days: daysBetween(startDate, today) + 1 };
}

// Under way first, then the next departures, then the most recently finished.
export function orderTrips(trips, today) {
  const rank = { during: 0, before: 1, after: 2 };
  return [...trips].sort((a, b) => {
    const [x, y] = [tripPhase(a, today), tripPhase(b, today)];
    return rank[x.phase] - rank[y.phase] || (x.phase === 'during' ? a.startDate.localeCompare(b.startDate) : x.days - y.days);
  });
}

export function tripProblem(trip) {
  if (!trip.name.trim()) return '請填旅程名稱。';
  if (!isDate(trip.startDate) || !isDate(trip.endDate)) return '請填出發和回程日期。';
  if (trip.endDate < trip.startDate) return '回程日期不能早於出發日期。';
  if (tripDays(trip).length > MAX_DAYS) return `一趟旅程最多 ${MAX_DAYS} 天。`;
  const outside = (item) => item.date < trip.startDate || item.date > trip.endDate;
  const stops = trip.stops.filter(outside).length;
  const expenses = trip.expenses.filter(outside).length;
  const left = [stops && `${stops} 個景點`, expenses && `${expenses} 筆花費`].filter(Boolean).join('、');
  if (left) return `新日期排不進 ${left}。要縮短旅程，請先把它們移到別天或刪除；要整趟改期，請先讓天數不變。`;
  return null;
}

// The return date that keeps the trip's length after the departure changes.
export function movedEnd({ startDate, endDate }, newStart) {
  if (![startDate, endDate, newStart].every(isDate) || endDate < startDate) return endDate;
  const utc = (date) => Date.parse(date + 'T00:00:00Z');
  return new Date(utc(endDate) + utc(newStart) - utc(startDate)).toISOString().slice(0, 10);
}

export function withDates(trip, startDate, endDate) {
  const from = tripDays(trip);
  const to = tripDays({ startDate, endDate });
  const next = { ...trip, startDate, endDate };
  if (from.length !== to.length) return next;
  const shift = (item) => ({ ...item, date: to[from.indexOf(item.date)] });
  return { ...next, stops: trip.stops.map(shift), expenses: trip.expenses.map(shift) };
}

export function parseAmount(text, currency) {
  const digits = DECIMALS[currency];
  const clean = String(text).normalize('NFKC').trim(); // １２００ is 1200
  const fractionPart = digits ? `(\\.\\d{1,${digits}})?` : '';
  if (!new RegExp(`^(\\d+|\\d{1,3}(,\\d{3})+)${fractionPart}$`).test(clean)) return null;
  const [whole, fraction = ''] = clean.replaceAll(',', '').split('.');
  const amount = Number(whole + fraction.padEnd(digits, '0'));
  return amount <= MAX_AMOUNT ? amount : null;
}

export function amountInput(amount, currency) {
  return (amount / 10 ** DECIMALS[currency]).toFixed(DECIMALS[currency]);
}

export function formatAmount(amount, currency) {
  const digits = DECIMALS[currency];
  const value = Math.abs(amount) / 10 ** digits;
  const number = value.toLocaleString('zh-TW', { minimumFractionDigits: digits, maximumFractionDigits: digits });
  return `${amount < 0 ? '−' : ''}${currency} ${number}`;
}

// What is left, spread over the days that are left. Null once the money or the trip has run out.
export function dailyAllowance(trip, today) {
  const { phase } = tripPhase(trip, today);
  const { remaining } = budgetSummary(trip);
  if (phase === 'after' || remaining <= 0) return null;
  const days = daysBetween(phase === 'during' ? today : trip.startDate, trip.endDate) + 1;
  return { days, amount: Math.floor(remaining / days) };
}

export function budgetSummary(trip) {
  const byCategory = CATEGORIES
    .map((category) => ({ category, amount: trip.expenses.filter((e) => e.category === category).reduce((sum, e) => sum + e.amount, 0) }))
    .filter((row) => row.amount > 0);
  const spent = byCategory.reduce((sum, row) => sum + row.amount, 0);
  return { spent, remaining: trip.budget - spent, byCategory };
}

// How much each person is owed (above zero) or owes (below), in the smallest unit. It always adds up to zero.
export function balances(trip) {
  const people = (trip.people ?? []).map((p) => p.id);
  const net = new Map(people.map((id) => [id, 0]));
  const add = (id, amount) => net.set(id, net.get(id) + amount);
  trip.expenses.forEach(({ id: expense, amount, paidBy, sharedBy = people }) => {
    if (!paidBy) return;
    add(paidBy, amount);
    // What does not divide evenly falls to someone else each time, whatever happens to the other expenses.
    const turn = [...expense].reduce((sum, char) => sum + char.charCodeAt(0), 0);
    sharedBy.forEach((id, i) => add(id, -Math.floor(amount / sharedBy.length) - ((i + turn) % sharedBy.length < amount % sharedBy.length ? 1 : 0)));
  });
  for (const { from, to, amount } of trip.payments ?? []) { add(from, amount); add(to, -amount); }
  return net;
}

// Whoever owes most pays whoever is owed most, until everyone is even.
export function settleUp(trip) {
  const net = balances(trip);
  const transfers = [];
  while (transfers.length < net.size) {
    const order = [...net].sort((a, b) => a[1] - b[1]);
    const [from, owes] = order[0] ?? [null, 0];
    if (!owes) return transfers;
    const [to, owed] = order.at(-1);
    const amount = Math.min(-owes, owed);
    transfers.push({ from, to, amount });
    net.set(from, owes + amount).set(to, owed - amount);
  }
  return transfers;
}

// The stop to head for: after the last one ticked off, skipping what the clock left behind over an hour ago.
// The times count even when the list is not in their order, and the day is not over while a stop's time is still to come.
export function nextStop(day, time) {
  const minutes = (text) => Number(text.slice(0, 2)) * 60 + Number(text.slice(3));
  const late = (stop) => (stop.time ? minutes(time) - minutes(stop.time) : null);
  const stops = sortByTime(day, day[0]?.date);
  let next = stops.findLastIndex((s) => s.done) + 1;
  stops.forEach((stop, i) => { if (stop.time && late(stop) >= 0) next = Math.max(next, late(stop) <= 60 ? i : i + 1); });
  return stops[next] ?? stops.find((stop) => !stop.done && stop.time && late(stop) < 0) ?? null;
}

// Puts a stop at a position among that day's stops; other days keep their places.
export function placeStop(stops, id, index) {
  const stop = stops.find((s) => s.id === id);
  const day = stops.filter((s) => s.date === stop.date && s !== stop);
  day.splice(index, 0, stop);
  return stops.map((s) => (s.date === stop.date ? day.shift() : s));
}

// The same plan for another time: no money, no ticks.
export function copyTrip({ payments, ...trip }, newId) {
  const fresh = ({ done, ...item }) => ({ ...item, id: newId() });
  return {
    ...trip, id: newId(), name: `${trip.name}（複本）`, expenses: [], stops: trip.stops.map(fresh),
    ...(trip.people && { people: trip.people.map(fresh) }), ...(trip.checklist && { checklist: trip.checklist.map(fresh) }),
  };
}

export function moveStop(stops, id, step) {
  const from = stops.findIndex((s) => s.id === id);
  const sameDay = stops.flatMap((s, i) => (s.date === stops[from].date ? [i] : []));
  const to = sameDay[sameDay.indexOf(from) + step];
  if (to === undefined) return stops;
  const next = [...stops];
  [next[from], next[to]] = [next[to], next[from]];
  return next;
}

// A stop without a time stays right behind the stop it follows.
export function sortByTime(stops, date) {
  const groups = [];
  for (const stop of stops.filter((s) => s.date === date)) {
    if (stop.time || !groups.length) groups.push([stop]);
    else groups.at(-1).push(stop);
  }
  const sorted = groups.sort((a, b) => a[0].time.localeCompare(b[0].time)).flat();
  return stops.map((s) => (s.date === date ? sorted.shift() : s));
}

export function distanceKm(a, b) {
  const rad = (degrees) => degrees * Math.PI / 180;
  const half = (from, to) => Math.sin(rad(to - from) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(half(a.lat, b.lat) + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * half(a.lng, b.lng)));
}

// A stop new to its day goes in before the first later one; without a time it goes last.
export function saveStop(stops, stop) {
  if (stops.find((s) => s.id === stop.id)?.date === stop.date) return stops.map((s) => (s.id === stop.id ? stop : s));
  const rest = stops.filter((s) => s.id !== stop.id);
  const later = stop.time ? rest.findIndex((s) => s.date === stop.date && s.time > stop.time) : -1;
  return later < 0 ? [...rest, stop] : [...rest.slice(0, later), stop, ...rest.slice(later)];
}

const fail = (message) => { throw new Error(message); };
const isText = (value) => typeof value === 'string';
const isId = (value) => isText(value) && /^[\w-]+$/.test(value);
const isMoney = (value) => Number.isInteger(value) && value >= 0 && value <= MAX_AMOUNT;

// Fields added later are optional, so older backups and files from the original app stay valid.
function extras(raw, readers) {
  const present = Object.entries(readers).filter(([key]) => raw[key] !== undefined);
  return Object.fromEntries(present.map(([key, read]) => [key, read(raw[key])]));
}
const must = (value, ok, message) => (ok ? value : fail(message));
const each = (read, message) => (list) => must(list, Array.isArray(list), message).map(read);

function parseStop(raw) {
  if (!raw || !isId(raw.id) || !isDate(raw.date) || !isText(raw.name) || !raw.name.trim() || !isText(raw.note)) fail('景點資料不完整。');
  if (!isText(raw.time) || !/^(([01]\d|2[0-3]):[0-5]\d)?$/.test(raw.time)) fail('景點時間格式不對。');
  const located = raw.lat !== null || raw.lng !== null;
  if (located && !(Number.isFinite(raw.lat) && Number.isFinite(raw.lng) && Math.abs(raw.lat) <= 90 && Math.abs(raw.lng) <= 180)) fail('景點座標不對。');
  return {
    id: raw.id, date: raw.date, time: raw.time, name: raw.name, lat: raw.lat, lng: raw.lng, note: raw.note,
    ...extras(raw, {
      kind: (kind) => must(kind, KINDS.includes(kind), '景點類型不對。'),
      done: (done) => must(done, done === true, '景點狀態不對。'),
    }),
  };
}

function parsePerson(raw) {
  if (!raw || !isId(raw.id) || !isText(raw.name) || !raw.name.trim()) fail('同行的人資料不完整。');
  return { id: raw.id, name: raw.name };
}

function parseItem(raw) {
  if (!raw || !isId(raw.id) || !isText(raw.text) || !raw.text.trim()) fail('清單資料不完整。');
  return { id: raw.id, text: raw.text, ...extras(raw, { done: (done) => must(done, done === true, '清單狀態不對。') }) };
}

function parsePayment(raw, people) {
  if (!raw || !isId(raw.id) || !people.includes(raw.from) || !people.includes(raw.to) || raw.from === raw.to || !isMoney(raw.amount) || !raw.amount) fail('還款資料不完整。');
  return { id: raw.id, from: raw.from, to: raw.to, amount: raw.amount };
}

function parseExpense(raw, people) {
  if (!raw || !isId(raw.id) || !isDate(raw.date) || !CATEGORIES.includes(raw.category) || !isMoney(raw.amount) || !raw.amount || !isText(raw.note)) fail('花費資料不完整。');
  return {
    id: raw.id, date: raw.date, category: raw.category, amount: raw.amount, note: raw.note,
    ...extras(raw, {
      paidBy: (id) => must(id, people.includes(id), '付錢的人不在同行名單裡。'),
      sharedBy: (ids) => must(ids, Array.isArray(ids) && ids.length > 0 && new Set(ids).size === ids.length && ids.every((id) => people.includes(id)), '分帳的人不在同行名單裡。'),
    }),
  };
}

function parseTrip(raw) {
  if (!raw || !isId(raw.id) || !isText(raw.name) || !isText(raw.currency) || !Object.hasOwn(DECIMALS, raw.currency) || !isMoney(raw.budget)) fail('旅程資料不完整。');
  if (!Array.isArray(raw.stops) || !Array.isArray(raw.expenses)) fail('旅程缺少景點或花費清單。');
  const people = raw.people === undefined ? [] : each(parsePerson, '同行的人資料不完整。')(raw.people);
  const ids = people.map((p) => p.id);
  const trip = {
    id: raw.id, name: raw.name, startDate: raw.startDate, endDate: raw.endDate, currency: raw.currency, budget: raw.budget,
    stops: raw.stops.map(parseStop), expenses: raw.expenses.map((e) => parseExpense(e, ids)),
    ...extras(raw, {
      people: () => people,
      payments: each((p) => parsePayment(p, ids), '還款資料不完整。'),
      checklist: each(parseItem, '清單資料不完整。'),
      memo: (memo) => must(memo, isText(memo), '重要資訊的格式不對。'),
    }),
  };
  const problem = tripProblem(trip);
  if (problem) fail(problem);
  return trip;
}

export function parseState(json) {
  let raw;
  try { raw = JSON.parse(json); } catch { fail('這不是有效的備份檔。'); }
  if (raw?.schemaVersion !== 1 || !Array.isArray(raw.trips)) fail('這不是本 app 的備份檔，或版本不支援。');
  const trips = raw.trips.map(parseTrip);
  const ids = trips.flatMap((t) => [t, ...t.stops, ...t.expenses, ...(t.people ?? []), ...(t.payments ?? []), ...(t.checklist ?? [])]).map((item) => item.id);
  if (new Set(ids).size !== ids.length) fail('備份檔裡有重複的資料。');
  return { schemaVersion: 1, trips };
}
