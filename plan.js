// The day-by-day plan: route map, next stop, timetable, and the sheets for a stop.
import * as core from './core.js';
import { readPlace } from './formats.js';
import { center, drawMap, locate, lookAt, mapNode, mapNote, showMe, whereNow } from './map.js';
import { editExpense } from './money.js';
import { freshWeather, knownWeather, searchPlaces } from './online.js';
import { commitTrip, commitUndoable, go, newId, redraw, route, withTrip } from './state.js';
import { $dialog, chips, clock, dayColor, dayLabel, dayOptions, field, h, icon, linked, menu, openForm, openSheet, outside, refocus, select, toast, today } from './ui.js';

const point = ({ lat, lng }) => `${lat},${lng}`;
const googleMaps = (path, query) => `https://www.google.com/maps/${path}/?${new URLSearchParams({ api: '1', ...query })}`;
// Without a starting point Google Maps starts from where the phone is.
const directions = (to) => googleMaps('dir', { destination: to.lat === null ? to.name : point(to) });

// One day of the route map: its plate, its stretch of line, and a station per stop.
function daySegment(trip, date, index) {
  const stops = trip.stops.filter((s) => s.date === date);
  return [
    h('span', { className: 'plate' }, h('b', {}, String(index + 1)), `${core.shortDate(date)} ${date === today() ? '今天' : core.weekday(date)}`),
    h('span', { className: 'stations' }, ...(stops.length
      ? stops.map((s) => h('span', { className: s.done ? 'station passed' : 'station' }, h('i'), h('span', {}, s.name)))
      : [h('span', { className: 'station none' }, h('span', {}, '未安排'))])),
  ];
}
export const routeMap = (trip) => h('span', { className: 'route', 'aria-hidden': 'true' },
  ...core.tripDays(trip).map((d, i) => h('span', { className: 'day', style: `--line:${dayColor(trip, d)}` }, ...daySegment(trip, d, i))));

// The plate travels along the line from the day you were on to the day you picked.
let plate = {};
function slidePlate(days, trip) {
  const node = days.querySelector('[aria-current] .plate');
  const left = node.parentElement.offsetLeft;
  if (plate.trip === trip && plate.left !== left && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    node.animate([{ transform: `translateX(${plate.left - left}px)` }, { transform: 'none' }], { duration: 320, easing: 'cubic-bezier(.3, .7, .2, 1)' });
  }
  plate = { trip, left };
}

// Straight-line distance is all we know offline, so both forms say "about".
function howFar(from, to) {
  const km = core.distanceKm(from, to);
  return km <= 2.5 ? `走路約 ${Math.max(1, Math.round(km * 1.3 / 4.5 * 60))} 分` : `相距約 ${km < 10 ? km.toFixed(1) : Math.round(km)} 公里`;
}
function leg(from, to) {
  if (!to || from.lat === null || to.lat === null) return null;
  return h('p', { className: 'leg' }, howFar(from, to),
    outside(googleMaps('dir', { origin: point(from), destination: point(to) }), { 'aria-label': `在 Google 地圖看 ${from.name} 到 ${to.name} 的路線` }, '看路線'));
}

function setDone(trip, stop, done) {
  const { done: _, ...rest } = stop;
  const next = withTrip({ ...trip, stops: trip.stops.map((s) => (s === stop ? { ...rest, ...(done && { done }) } : s)) });
  const error = commitUndoable(next, done ? `到了 ${stop.name}` : `${stop.name} 改回還沒到`);
  if (error) toast(error);
}

function countdown(time) {
  if (!time) return '';
  const minutes = (text) => Number(text.slice(0, 2)) * 60 + Number(text.slice(3));
  const left = minutes(time) - minutes(clock());
  if (left <= 0) return '時間到了';
  return left < 60 ? `還有 ${left} 分` : `還有 ${Math.floor(left / 60)} 小時${left % 60 ? ` ${left % 60} 分` : ''}`;
}

// The sign above the carriage door: only on the day itself.
function nextSign(trip, date) {
  const sign = (...children) => h('section', { className: 'next' }, ...children);
  const stops = trip.stops.filter((s) => s.date === date);
  if (date !== today() || !stops.length) return sign();
  const stop = core.nextStop(stops, clock());
  if (!stop) {
    const tomorrow = core.addDays(date, 1);
    const morning = core.sortByTime(trip.stops, tomorrow).find((s) => s.date === tomorrow);
    return sign(h('strong', {}, '今天的站都走完了'), morning ? h('p', {}, `明天第一站：${`${morning.time} ${morning.name}`.trim()}`) : null);
  }
  const here = whereNow();
  return sign(
    h('p', {}, h('b', {}, '下一站'), stop.time ? h('time', {}, stop.time) : null, h('span', {}, countdown(stop.time))),
    h('strong', {}, stop.name),
    here && stop.lat !== null ? h('p', {}, `從你的位置，${howFar(here, stop)}`) : null,
    h('div', { id: `next-${stop.id}` }, outside(directions(stop), { id: 'navigate', className: 'cream' }, '導航'), h('button', { id: 'arrived', className: 'outline', 'aria-label': `到了 ${stop.name}`, onclick: () => setDone(trip, stop, true) }, '到了')));
}
// The countdown moves on, but only what has changed is swapped: a button must not vanish from under a finger.
export function refreshSign() {
  const current = route();
  const sign = document.querySelector('.next');
  if (current?.tab !== 'plan' || !sign) return;
  const focused = sign.contains(document.activeElement) ? document.activeElement.id : '';
  const next = [...nextSign(current.trip, current.date).children];
  if (sign.children.length === next.length) [...sign.children].forEach((part, i) => { if (!part.isEqualNode(next[i])) part.replaceWith(next[i]); });
  else sign.replaceChildren(...next);
  if (focused && !sign.contains(document.activeElement)) refocus(focused);
}

function weatherLine(trip, date) {
  const line = h('p', { className: 'weather' });
  const spot = trip.stops.find((s) => s.date === date && s.lat !== null) ?? trip.stops.find((s) => s.lat !== null);
  if (!spot || date < today()) return line;
  const show = (weather) => {
    if (!weather) return;
    const old = Date.now() - weather.at > 12 * 3600000 ? '，較早查的' : '';
    line.replaceChildren(icon(weather.icon), h('span', {}, `${weather.sky} ${Math.round(weather.min)}–${Math.round(weather.max)}°${Number.isFinite(weather.rain) ? ` 降雨 ${weather.rain}%` : ''}${old}`),
      outside('https://open-meteo.com/', {}, 'Open-Meteo'));
  };
  show(knownWeather(spot, date));
  freshWeather(spot, date, today()).then(show, () => { /* the last known forecast stays */ });
  return line;
}

let reordering = null; // the trip being put in order
let wideMap = false;

export function planView(trip, date) {
  const stops = trip.stops.filter((s) => s.date === date);
  const days = core.tripDays(trip);
  const arrange = (next) => {
    const error = commitTrip({ ...trip, stops: next });
    if (error) toast(error);
  };
  const byTime = core.sortByTime(trip.stops, date);
  const outOfOrder = byTime.some((s, i) => s !== trip.stops[i]);
  const moving = reordering === trip.id && stops.length > 1;
  const open = (stop) => () => showStop(trip, stop);
  const list = h('div', { className: 'list' },
    nextSign(trip, date),
    h('div', { className: 'tools' }, weatherLine(trip, date),
      outOfOrder ? h('button', { id: 'sort', className: 'quiet', onclick: () => arrange(byTime) }, '依時間排好') : null,
      stops.length > 1 ? h('button', { id: 'arrange', className: 'quiet', 'aria-pressed': String(moving), onclick: () => { reordering = moving ? null : trip.id; redraw(); } }, moving ? '完成' : '調整順序') : null),
    h('ol', { className: 'stops' }, ...stops.map((stop, i) => h('li', { className: stop.done ? 'stop done' : 'stop' },
      moving ? h('span', { className: 'grip', onpointerdown: (event) => dragStop(event, (to) => arrange(core.placeStop(trip.stops, stop.id, to))) }, icon('grip'))
        : h('time', {}, stop.time),
      h('button', { id: `number-${stop.id}`, className: 'pin', disabled: stop.lat === null, 'aria-label': `在地圖上看第 ${i + 1} 站 ${stop.name}`, onclick: () => lookAt(stop) }, stop.done ? icon('check') : String(i + 1)),
      h('button', { id: `stop-${stop.id}`, className: 'body', onclick: open(stop) },
        h('strong', {}, stop.name), stop.done ? h('span', { className: 'sr' }, '，到過了') : null,
        moving ? h('span', {}, stop.time) : stop.lat === null ? h('span', {}, '尚未標在地圖上') : null),
      moving ? h('div', { className: 'order' },
        h('button', { id: `up-${stop.id}`, disabled: i === 0, 'aria-label': `${stop.name} 往前移，目前第 ${i + 1} 站`, onclick: () => arrange(core.moveStop(trip.stops, stop.id, -1)) }, '↑'),
        h('button', { id: `down-${stop.id}`, disabled: i === stops.length - 1, 'aria-label': `${stop.name} 往後移，目前第 ${i + 1} 站`, onclick: () => arrange(core.moveStop(trip.stops, stop.id, 1)) }, '↓'))
        : stop.kind ? h('span', { className: 'kind', role: 'img', 'aria-label': stop.kind }, icon(stop.kind)) : null,
      moving || !stop.note ? null : h('p', { className: 'note', onclick: (event) => { if (!event.target.closest('a')) showStop(trip, stop); } }, ...linked(stop.note)),
      moving ? null : leg(stop, stops[i + 1])))),
    h('div', { className: 'add' },
      stops.length ? null : h('p', { className: 'empty' }, '這天還沒有景點。點地圖上的位置，或直接輸入名稱。'),
      h('button', { id: 'add-stop', className: 'primary', onclick: () => editStop(trip, { date }) }, '新增景點')));
  if (!moving) turnDays(list, (step) => { const next = days[days.indexOf(date) + step]; if (next) go(trip, next, 'plan'); });
  return h('main', { className: moving ? 'plan moving' : 'plan', style: `--line:${dayColor(trip, date)}` },
    h('nav', { className: 'days route', 'aria-label': '選擇日期' }, ...days.map((d, i) => h('button', {
      id: `day-${d}`, className: 'day', style: `--line:${dayColor(trip, d)}`, 'aria-current': d === date ? 'date' : null,
      'aria-label': `第 ${i + 1} 天，${core.shortDate(d)} 星期${core.weekday(d)}，${trip.stops.filter((s) => s.date === d).length} 個景點`, onclick: () => go(trip, d, 'plan'),
    }, ...daySegment(trip, d, i)))),
    h('div', { className: wideMap ? 'map-wrap wide' : 'map-wrap' }, mapNode, mapNote, h('div', { className: 'map-tools' },
      h('button', { id: 'enlarge', className: 'enlarge', 'aria-label': wideMap ? '縮小地圖' : '放大地圖', onclick: () => { wideMap = !wideMap; redraw(); } }, icon(wideMap ? 'shrink' : 'expand')),
      h('button', { id: 'locate', 'aria-label': '我的位置', onclick: () => showMe().then(refreshSign) }, icon('locate')))),
    list);
}

// Needs the page in place: scrolling, measuring and the map.
export function settlePlan(current, scrolled) {
  const days = document.querySelector('.days');
  // Sideways only: scrollIntoView would also pull the page back up to the route map.
  const day = days.querySelector('[aria-current]');
  const left = day.offsetLeft - days.offsetLeft - 12;
  days.scrollLeft = Math.min(Math.max(scrolled, left + day.offsetWidth + 24 - days.clientWidth), left);
  slidePlate(days, current.trip.id);
  drawMap(current, { onSpot: (spot) => editStop(route().trip, { date: route().date, ...spot }), onStop: (stop) => showStop(route().trip, stop) });
}

// The row follows the finger and the others make room; the order is saved once the finger lifts.
function dragStop(event, drop) {
  if (event.button) return;
  const grip = event.currentTarget;
  const row = grip.closest('.stop');
  const rows = [...row.parentElement.children];
  const from = rows.indexOf(row);
  const list = row.closest('.list');
  const scroller = list.scrollHeight > list.clientHeight ? list : document.scrollingElement;
  const middles = rows.map((r) => r.offsetTop + r.offsetHeight / 2);
  const start = event.clientY + scroller.scrollTop;
  let y = event.clientY;
  let to = from;
  let frame;
  event.preventDefault();
  grip.setPointerCapture(event.pointerId);
  row.classList.add('dragged');
  const place = () => {
    const moved = y + scroller.scrollTop - start;
    to = middles.filter((middle, i) => i !== from && middle < middles[from] + moved).length;
    rows.forEach((r, i) => {
      const room = i > from && i <= to ? -row.offsetHeight : i < from && i >= to ? row.offsetHeight : 0;
      r.style.transform = `translateY(${r === row ? moved : room}px)`;
    });
  };
  const follow = () => {
    // Near an edge the page moves along, so a stop can travel further than one screen.
    if (y < 90) scroller.scrollTop -= 7;
    else if (y > innerHeight - 110) scroller.scrollTop += 7;
    place();
    frame = requestAnimationFrame(follow);
  };
  follow();
  const track = (move) => { y = move.clientY; };
  const finish = (end) => {
    cancelAnimationFrame(frame);
    // A quick finger lifts before the next frame, so its last position still has to count.
    if (end.type === 'pointerup') { y = end.clientY; place(); }
    grip.removeEventListener('pointermove', track);
    row.classList.remove('dragged');
    for (const r of rows) r.style.transform = '';
    if (end.type === 'pointerup' && to !== from) drop(to);
  };
  grip.addEventListener('pointermove', track);
  grip.addEventListener('pointerup', finish, { once: true });
  grip.addEventListener('pointercancel', finish, { once: true });
}

// Swiping the timetable sideways turns to the next or the previous day.
function turnDays(list, turn) {
  let start = null;
  list.addEventListener('touchstart', ({ touches }) => { start = touches.length === 1 ? touches[0] : null; }, { passive: true });
  list.addEventListener('touchend', ({ changedTouches: [end] }) => {
    if (!start) return;
    const [dx, dy] = [end.clientX - start.clientX, end.clientY - start.clientY];
    // The outer edge belongs to the phone's own back gesture.
    const edge = start.clientX < 24 || start.clientX > innerWidth - 24;
    if (!edge && Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 2) turn(dx < 0 ? 1 : -1);
  }, { passive: true });
}

const SPENT_ON = { 景點: '門票' };
export function showStop(trip, stop) {
  const kind = stop.kind ?? '景點';
  // Google's documented search link ignores where to look and searches around the user; this form stays at the stop.
  const near = (what) => outside(`https://www.google.com/maps/search/${encodeURIComponent(what)}/@${point(stop)},16z`, {}, what);
  openSheet(stop.name, [
    h('p', { className: 'when' }, `第 ${core.tripDays(trip).indexOf(stop.date) + 1} 天，${dayLabel(stop.date)}${stop.time ? ` ${stop.time}` : ''}`),
    stop.note ? h('p', { className: 'note' }, ...linked(stop.note)) : null,
    h('div', { className: 'actions' },
      outside(directions(stop), { className: 'primary' }, '導航'),
      h('button', { type: 'button', className: 'outline', onclick: () => { $dialog.close(); setDone(trip, stop, !stop.done); } }, stop.done ? '改回還沒到' : '到了')),
    menu(
      ['編輯景點', '名稱、位置、日期、時間、備註，或刪除', () => editStop(trip, stop)],
      ['記一筆花費', `${SPENT_ON[kind] ?? kind}，${stop.name}`, () => editExpense(trip, { date: stop.date, category: SPENT_ON[kind] ?? kind, note: stop.name })]),
    stop.lat === null ? null : h('p', { className: 'near' }, '找附近：', ...['餐廳', '便利商店', '廁所', '停車場'].map(near)),
  ]);
}

export function editStop(trip, stop) {
  let spot = { lat: stop.lat ?? null, lng: stop.lng ?? null };
  const isNew = !stop.id;
  const name = field('景點名稱', 'name', stop.name ?? '', { maxLength: 500, placeholder: '名稱，或貼上座標、Google 地圖網址', ...(isNew && { autofocus: true }) });
  const input = name.querySelector('input');
  const status = h('p', { role: 'status' });
  const results = h('ul');
  const action = (label, onclick) => h('button', { type: 'button', className: 'quiet', onclick }, label);
  const clear = action('移除位置', () => setSpot({ lat: null, lng: null }, ''));
  const setSpot = ({ lat, lng }, message) => { spot = { lat, lng }; status.textContent = message; clear.hidden = lat === null; results.replaceChildren(); };
  // Pasted coordinates or a map link name the place exactly, so no search is needed.
  const readPasted = () => {
    const place = readPlace(input.value);
    if (place?.hidden) return '這個網址讀不出位置。可以在 Google 地圖長按那個點，複製座標再貼過來。';
    if (!place) return null;
    input.value = place.name;
    setSpot(place, place.name ? '已讀到位置。' : '已讀到位置，再幫它取個名字。');
    return place.name ? '' : '已讀到位置，請再填景點名稱。';
  };
  const find = action('用名稱找位置', async () => {
    const query = input.value.trim();
    if (!query) { status.textContent = '先輸入景點名稱再找。'; return; }
    const pasted = readPasted();
    if (pasted !== null) { if (pasted) status.textContent = pasted; return; }
    find.disabled = true;
    status.textContent = '正在找位置。';
    const asked = spot;
    const places = await searchPlaces(query).catch(() => null);
    find.disabled = false;
    if (spot !== asked && spot.lat !== null) return; // A place was picked while waiting.
    if (places) {
      status.textContent = places.length ? '點一下，選這個位置：' : '找不到這個名稱。可以換個寫法，或直接儲存。';
      results.replaceChildren(...places.map((p) => h('li', {}, h('button', { type: 'button', onclick: () => { input.value = p.name; setSpot(p, `已選：${p.detail}`); } }, p.detail))));
    } else {
      status.textContent = '現在查不到位置，請檢查網路。景點還是可以先儲存。';
    }
  });
  const mine = action('用我現在的位置', async () => {
    const asked = spot;
    status.textContent = '正在定位。';
    const message = await locate().then((me) => { if (spot === asked) setSpot(me, '已選你現在的位置。'); }, (error) => error.message);
    if (message && spot === asked) status.textContent = message;
  });
  setSpot(spot, spot.lat === null ? '還沒有地圖位置。' : '已有地圖位置。');
  openForm({
    title: isNew ? '新增景點' : '編輯景點',
    submit: isNew ? '新增景點' : '儲存',
    typing: isNew,
    body: [
      name, h('div', { className: 'place' }, status, results, find, action('用地圖中間的位置', () => setSpot(center(), '已選地圖中間的位置。')), mine, clear),
      chips('類型', 'kind', core.KINDS.map((k) => [k, k, k]), [stop.kind ?? '景點']),
      h('div', { className: 'pair' }, select('日期', 'date', stop.date, dayOptions(trip)), field('時間（可不填）', 'time', stop.time ?? '', { type: 'time' })),
      h('label', {}, '備註', h('textarea', { name: 'note', value: stop.note ?? '', rows: 2, maxLength: 1000, placeholder: '訂位、門票、電話、網址' })),
    ],
    save(data) {
      if (!data.name.trim()) return '請填景點名稱。';
      const problem = readPasted();
      if (problem) return problem;
      if (input.value.trim().length > 100) return '名稱最多 100 個字，其他的請寫在備註。';
      const { kind: _, ...kept } = isNew ? {} : stop;
      const next = { ...kept, id: stop.id ?? newId(), date: data.date, time: data.time.slice(0, 5), name: input.value.trim(), ...spot, note: data.note.trim(), ...(data.kind !== '景點' && { kind: data.kind }) };
      return commitTrip({ ...trip, stops: core.saveStop(trip.stops, next) });
    },
    remove: stop.id && { confirm: '確定刪除這個景點', run: () => commitUndoable(withTrip({ ...trip, stops: trip.stops.filter((s) => s.id !== stop.id) }), `已刪除「${stop.name}」`) },
  });
}
