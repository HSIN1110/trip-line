export const CATEGORIES = ['交通', '住宿', '餐飲', '門票', '購物', '其他'];
export const KINDS = ['景點', '餐飲', '住宿', '交通', '購物'];
export const DECIMALS = { TWD: 0, JPY: 0, KRW: 0, USD: 2, EUR: 2, GBP: 2, HKD: 2, CNY: 2, THB: 2, SGD: 2, VND: 0, AUD: 2, CHF: 2 };
export const METHODS = ['現金', '信用卡', '電子支付', '交通卡', '其他'];
export const MOVES = ['walk', 'bike', 'car', 'transit'];
export const BOOKINGS = ['航班', '火車', '住宿', '租車', '餐廳', '票券', '其他'];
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
// From the first day to the last, or the one day a short trip has.
export const daySpan = ({ startDate, endDate }, first = shortDate(startDate)) => (startDate === endDate ? first : `${first} 到 ${shortDate(endDate)}`);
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
  // Only a stop can wait without a date.
  if (left) return `新日期排不進 ${left}。要縮短旅程，請先把它們移到別天${expenses ? '' : '、先收藏'}或刪除；要整趟改期，請先讓天數不變。`;
  return null;
}

// The return date that keeps the trip's length after the departure changes.
export function movedEnd({ startDate, endDate }, newStart) {
  if (![startDate, endDate, newStart].every(isDate) || endDate < startDate) return endDate;
  const utc = (date) => Date.parse(date + 'T00:00:00Z');
  return new Date(utc(endDate) + utc(newStart) - utc(startDate)).toISOString().slice(0, 10);
}

// Bookings stay on the date they were made for, whatever happens to the plan.
export function withDates(trip, startDate, endDate) {
  const next = { ...trip, startDate, endDate };
  if (tripDays(trip).length !== tripDays(next).length) return next;
  const later = daysBetween(trip.startDate, startDate);
  // Counted in days, as a page of the diary can lie outside the trip since it was made shorter.
  const shift = (item) => ({ ...item, date: addDays(item.date, later) });
  return {
    ...next, stops: trip.stops.map(shift), expenses: trip.expenses.map(shift), ...(trip.diary && { diary: trip.diary.map(shift) }),
    ...(trip.checklist && { checklist: trip.checklist.map((item) => (item.due ? { ...item, due: addDays(item.due, later) } : item)) }),
  };
}

// The days with a diary that new dates would leave out of the trip, where nobody finds them any more.
export function diaryLeftOut(trip, { startDate, endDate }) {
  const within = (date, from, to) => date >= from && date <= to;
  return (trip.diary ?? []).map((page) => page.date).filter((date) => within(date, trip.startDate, trip.endDate) && !within(date, startDate, endDate));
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

// Who carries how much of an expense, in the smallest unit: as agreed, or evenly. It always adds up to the amount.
export function sharesOf({ id, amount, shares, sharedBy }, people) {
  if (shares) return new Map(shares.map((share) => [share.id, share.amount]));
  const among = sharedBy ?? people;
  // What does not divide evenly falls to someone else each time, whatever happens to the other expenses.
  const turn = [...id].reduce((sum, char) => sum + char.charCodeAt(0), 0);
  return new Map(among.map((person, i) => [person, Math.floor(amount / among.length) + ((i + turn) % among.length < amount % among.length ? 1 : 0)]));
}

// A total split the way `parts` are to each other, in whole units that add up to it exactly.
export function splitLike(total, parts) {
  const sum = parts.reduce((a, b) => a + b, 0);
  const exact = parts.map((part) => total * part / sum);
  const whole = exact.map(Math.floor);
  const missing = total - whole.reduce((a, b) => a + b, 0);
  // What is missing goes to those who lost most by rounding down.
  const order = parts.map((_, i) => i).sort((a, b) => (exact[b] - whole[b]) - (exact[a] - whole[a]) || parts[b] - parts[a] || a - b);
  for (const i of order.slice(0, missing)) whole[i] += 1;
  return whole;
}

// What each person paid for, what they used themselves, and on what.
export function personStats(trip) {
  const people = (trip.people ?? []).map((p) => p.id);
  const net = balances(trip);
  return (trip.people ?? []).map(({ id, name }) => {
    const own = trip.expenses.filter((e) => e.paidBy).map((e) => ({ category: e.category, amount: sharesOf(e, people).get(id) ?? 0 }));
    const sum = (list) => list.reduce((total, e) => total + e.amount, 0);
    return {
      id, name, paid: sum(trip.expenses.filter((e) => e.paidBy === id)), share: sum(own), net: net.get(id),
      byCategory: CATEGORIES.map((category) => ({ category, amount: sum(own.filter((e) => e.category === category)) })).filter((row) => row.amount),
    };
  });
}

// How much each person is owed (above zero) or owes (below), in the smallest unit. It always adds up to zero.
export function balances(trip) {
  const people = (trip.people ?? []).map((p) => p.id);
  const net = new Map(people.map((id) => [id, 0]));
  const add = (id, amount) => net.set(id, net.get(id) + amount);
  for (const expense of trip.expenses) {
    if (!expense.paidBy) continue;
    add(expense.paidBy, expense.amount);
    for (const [id, amount] of sharesOf(expense, people)) add(id, -amount);
  }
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

// The same thing again, not yet visited, ticked or due.
const fresh = (newId) => ({ done, photos, due, ...item }) => ({ ...item, id: newId() });

// The same plan for another time: no money, ticks, bookings or memories.
export function copyTrip({ payments, bookings, diary, photo, ...trip }, newId) {
  const again = fresh(newId);
  const lists = ['people', 'checklist', 'ideas', 'contacts'].filter((key) => trip[key]);
  return {
    ...trip, id: newId(), name: `${trip.name}（複本）`, expenses: [], stops: trip.stops.map(again),
    ...Object.fromEntries(lists.map((key) => [key, trip[key].map(again)])),
  };
}

// By stop, the one before it on the same day.
function before(stops) {
  const last = new Map();
  return new Map(stops.map((stop) => { const from = last.get(stop.date); last.set(stop.date, stop); return [stop.id, from]; }));
}
// Somewhere else, and not just a pin put right.
const movedAway = (was, now) => was.lat !== null && now.lat !== null && distanceKm(was, now) > .5;
const withoutRide = ({ ride, ...stop }) => stop;

// Minutes set by hand are those from the stop before. Once another one comes before, or either of the two is somewhere
// else, they say nothing any more.
export function keepRides(old, trip) {
  const [was, now] = [before(old.stops), before(trip.stops)];
  const known = new Map(old.stops.map((stop) => [stop.id, stop]));
  const stale = (stop) => {
    if (stop.ride === undefined || !known.has(stop.id)) return false;
    const [from, start] = [was.get(stop.id), now.get(stop.id)];
    return from?.id !== start?.id || movedAway(known.get(stop.id), stop) || Boolean(from && movedAway(from, start));
  };
  return trip.stops.some(stale) ? { ...trip, stops: trip.stops.map((stop) => (stale(stop) ? withoutRide(stop) : stop)) } : trip;
}

// Copies of some stops on another day, among what is there already.
export function copyStops(trip, stops, date, newId) {
  const copies = stops.map((stop) => ({ ...fresh(newId)(stop), date }));
  const all = copies.reduce(saveStop, trip.stops);
  // The way to a copy is the same only when it was copied together with the stop before it.
  const [was, now] = [before(trip.stops), before(all)];
  const same = (copy) => { const from = stops.findIndex((stop) => stop.id === was.get(stops[copies.indexOf(copy)].id)?.id); return from >= 0 && copies[from].id === now.get(copy.id)?.id; };
  return { ...trip, stops: all.map((stop) => (copies.includes(stop) && stop.ride !== undefined && !same(stop) ? withoutRide(stop) : stop)) };
}

// A place kept for later has no day or time yet.
export function planIdea({ ideas, ...trip }, id, date) {
  const idea = ideas.find((i) => i.id === id);
  const rest = ideas.filter((i) => i !== idea);
  return { ...trip, ...(rest.length && { ideas: rest }), stops: saveStop(trip.stops, { ...idea, date, time: '' }) };
}
export function keepForLater(trip, id) {
  const { date, time, done, by, ride, ...idea } = trip.stops.find((s) => s.id === id);
  return { ...trip, stops: trip.stops.filter((s) => s.id !== id), ideas: [...(trip.ideas ?? []), idea] };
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
const isClock = (value) => isText(value) && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
const isWord = (value) => isText(value) && /^[a-z]{1,20}$/.test(value);
const isCountry = (value) => isText(value) && /^[A-Z]{2}$/.test(value);
const isLink = (value) => isText(value) && /^https?:\/\/\S+$/i.test(value) && value.length <= 500;
const isSpot = (raw) => Number.isFinite(raw.lat) && Number.isFinite(raw.lng) && Math.abs(raw.lat) <= 90 && Math.abs(raw.lng) <= 180;
const within = (low, high) => (value) => Number.isInteger(value) && value >= low && value <= high;
const isMinutes = within(1, 1440);
const isSet = (value, test) => Array.isArray(value) && value.length > 0 && new Set(value).size === value.length && value.every(test);
const isMoney = (value) => Number.isInteger(value) && value >= 0 && value <= MAX_AMOUNT;

// Fields added later are optional, so older backups and files from the original app stay valid.
function extras(raw, readers) {
  const present = Object.entries(readers).filter(([key]) => raw[key] !== undefined);
  return Object.fromEntries(present.map(([key, read]) => [key, read(raw[key])]));
}
const must = (value, ok, message) => (ok ? value : fail(message));
const each = (read, message) => (list) => must(list, Array.isArray(list), message).map(read);

const optional = (test, message) => (value) => must(value, test(value), message);

const parsePhotos = (ids) => must(ids, isSet(ids, isId), '照片資料不對。');

// What a place is like, whether or not it has a day yet.
function parsePlace(raw) {
  if (!raw || !isId(raw.id) || !isText(raw.name) || !raw.name.trim() || !isText(raw.note)) fail('景點資料不完整。');
  if ((raw.lat !== null || raw.lng !== null) && !isSpot(raw)) fail('景點座標不對。');
  return {
    id: raw.id, name: raw.name, lat: raw.lat, lng: raw.lng, note: raw.note,
    ...extras(raw, {
      kind: (kind) => must(kind, KINDS.includes(kind), '景點類型不對。'),
      stay: (stay) => must(stay, isMinutes(stay), '停留時間不對。'),
      open: (open) => must(open, isClock(open), '營業時間不對。'),
      close: (close) => must(close, isClock(close), '營業時間不對。'),
      shut: (days) => must(days, isSet(days, within(0, 6)), '公休日不對。'),
      url: (url) => must(url, isLink(url), '景點網址不對。'),
      country: (code) => must(code, isCountry(code), '景點的國家不對。'),
      photos: parsePhotos,
      // What Google Maps said about it, and on which day somebody looked.
      rating: (rating) => {
        must(rating, rating && Number.isFinite(rating.stars) && rating.stars >= 1 && rating.stars <= 5, '星數不對。');
        return { stars: rating.stars, ...extras(rating, { count: optional((count) => Number.isInteger(count) && count >= 0, '評論數不對。'), on: optional(isDate, '查星數的日期不對。') }) };
      },
    }),
  };
}

function parseStop(raw) {
  const { id, ...place } = parsePlace(raw);
  if (!isDate(raw.date)) fail('景點資料不完整。');
  if (raw.time !== '' && !isClock(raw.time)) fail('景點時間格式不對。');
  return {
    id, date: raw.date, time: raw.time, ...place,
    ...extras(raw, {
      done: (done) => must(done, done === true, '景點狀態不對。'),
      by: (by) => must(by, MOVES.includes(by), '交通方式不對。'),
      ride: (ride) => must(ride, isMinutes(ride), '交通時間不對。'),
    }),
  };
}

function parseBooking(raw) {
  if (!raw || !isId(raw.id) || !BOOKINGS.includes(raw.kind) || !isText(raw.title) || !raw.title.trim()) fail('訂位資料不完整。');
  const date = optional(isDate, '訂位日期不對。');
  const time = optional(isClock, '訂位時間不對。');
  const text = optional(isText, '訂位資料不完整。');
  return { id: raw.id, kind: raw.kind, title: raw.title, ...extras(raw, { code: text, date, time, endDate: date, endTime: time, from: text, to: text, phone: text, url: optional(isLink, '訂位網址不對。'), note: text }) };
}

function parseContact(raw) {
  if (!raw || !isId(raw.id) || !isText(raw.name) || !raw.name.trim() || !isText(raw.phone) || !raw.phone.trim()) fail('聯絡人資料不完整。');
  return { id: raw.id, name: raw.name, phone: raw.phone };
}

function parseDestination(raw) {
  if (!raw || !isText(raw.name) || !raw.name.trim() || !isSpot(raw)) fail('目的地資料不對。');
  return {
    name: raw.name, lat: raw.lat, lng: raw.lng,
    ...extras(raw, {
      country: optional(isCountry, '目的地資料不對。'),
      box: optional((box) => Array.isArray(box) && box.length === 4 && box.every(Number.isFinite), '目的地資料不對。'),
    }),
  };
}

function parseDiary(list) {
  must(list, Array.isArray(list) && list.every((day) => day && isDate(day.date) && isText(day.text)) && new Set(list.map((day) => day.date)).size === list.length, '日記資料不對。');
  return list.map((day) => ({ date: day.date, text: day.text, ...extras(day, { photos: parsePhotos }) }));
}

function parsePerson(raw) {
  if (!raw || !isId(raw.id) || !isText(raw.name) || !raw.name.trim()) fail('同行的人資料不完整。');
  return { id: raw.id, name: raw.name };
}

function parseItem(raw) {
  if (!raw || !isId(raw.id) || !isText(raw.text) || !raw.text.trim()) fail('清單資料不完整。');
  return {
    id: raw.id, text: raw.text,
    ...extras(raw, {
      done: optional((done) => done === true, '清單狀態不對。'),
      group: optional((group) => isText(group) && group.trim() !== '', '清單分類不對。'),
      count: optional(within(2, 999), '清單數量不對。'),
      due: optional(isDate, '清單期限不對。'),
    }),
  };
}

function parsePayment(raw, people) {
  if (!raw || !isId(raw.id) || !people.includes(raw.from) || !people.includes(raw.to) || raw.from === raw.to || !isMoney(raw.amount) || !raw.amount) fail('還款資料不完整。');
  return { id: raw.id, from: raw.from, to: raw.to, amount: raw.amount };
}

function parseShares(list, total, people) {
  const fits = Array.isArray(list) && isSet(list.map((share) => share?.id), (id) => people.includes(id)) && list.every((share) => isMoney(share.amount) && share.amount > 0)
    && list.reduce((sum, share) => sum + share.amount, 0) === total;
  return must(list, fits, '分帳的金額加起來不對。').map(({ id, amount }) => ({ id, amount }));
}

function parseExpense(raw, people) {
  if (!raw || !isId(raw.id) || !isDate(raw.date) || !CATEGORIES.includes(raw.category) || !isMoney(raw.amount) || !raw.amount || !isText(raw.note)) fail('花費資料不完整。');
  return {
    id: raw.id, date: raw.date, category: raw.category, amount: raw.amount, note: raw.note,
    ...extras(raw, {
      paidBy: (id) => must(id, people.includes(id), '付錢的人不在同行名單裡。'),
      sharedBy: (ids) => must(ids, isSet(ids, (id) => people.includes(id)), '分帳的人不在同行名單裡。'),
      shares: (list) => parseShares(list, raw.amount, people),
      method: optional((method) => METHODS.includes(method), '付款方式不對。'),
      // The amounts above stay in the trip's money; this is what was really handed over, at the rate of that moment.
      foreign: (foreign) => {
        const fits = foreign && Object.hasOwn(DECIMALS, String(foreign.currency)) && isMoney(foreign.amount) && foreign.amount > 0 && Number.isFinite(foreign.rate) && foreign.rate > 0;
        must(foreign, fits, '外幣資料不對。');
        return { currency: foreign.currency, amount: foreign.amount, rate: foreign.rate, ...(foreign.shares !== undefined && { shares: parseShares(foreign.shares, foreign.amount, people) }) };
      },
      photos: parsePhotos,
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
      place: parseDestination,
      cover: optional(isWord, '封面不對。'),
      photo: optional(isId, '封面照片不對。'),
      theme: optional(isWord, '旅程顏色不對。'),
      by: optional((by) => MOVES.includes(by), '交通方式不對。'),
      ideas: each(parsePlace, '收藏的景點不完整。'),
      bookings: each(parseBooking, '訂位資料不完整。'),
      contacts: each(parseContact, '聯絡人資料不完整。'),
      diary: parseDiary,
      rates: (rates) => {
        const list = rates && typeof rates === 'object' && !Array.isArray(rates) ? Object.entries(rates) : null;
        return Object.fromEntries(must(list, list?.every(([code, rate]) => Object.hasOwn(DECIMALS, code) && Number.isFinite(rate) && rate > 0), '自訂匯率不對。'));
      },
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
  const ids = trips.flatMap((t) => [t, ...t.stops, ...t.expenses, ...(t.people ?? []), ...(t.payments ?? []), ...(t.checklist ?? []), ...(t.ideas ?? []), ...(t.bookings ?? []), ...(t.contacts ?? [])]).map((item) => item.id);
  if (new Set(ids).size !== ids.length) fail('備份檔裡有重複的資料。');
  return { schemaVersion: 1, trips };
}
