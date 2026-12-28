// The day-by-day plan: choosing a day and how to look at it, the list along the line, the map, and changing the order.
import * as core from './core.js';
import { clockText, shorterOrder, spanText, stopAlerts } from './day.js';
import { drawMap, lookAt, mapNode, mapNote, showMe } from './map.js';
import { findFood, findSights } from './finder.js';
import { diaryCard } from './memories.js';
import { nowView, refreshSign, weatherLine } from './now.js';
import { photoStrip } from './pictures.js';
import { MOVES, faster } from './routes.js';
import { shareDay } from './share.js';
import { commitTrip, commitUndoable, go, newId, redraw, route, withTrip } from './state.js';
import { changeWay, editStop, pickDay, showStop } from './stops.js';
import { $dialog, dayColor, dayLabel, h, icon, linked, menu, openSheet, outside, refocus, toast, today } from './ui.js';
import { directions, planOf, wayTo } from './ways.js';

export { refreshSign } from './now.js';
export { editStop } from './stops.js';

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
  ...core.tripDays(trip).map((d, i) => h('span', { className: 'segment', style: `--line:${dayColor(trip, d)}` }, ...daySegment(trip, d, i))));

// How to look at a day. Until someone chooses, the day itself shows the way ahead and every other day its list; that is
// settled on arriving at a day, so that adding its first stop does not turn the page.
const LOOKS = { list: '清單', map: '地圖', now: '旅途中' };
let chosen = null;
let arrived = {};
let wholeLine = false;
let reordering = null; // the trip being put in order
function lookOf(trip, date, ideas, stops) {
  const underWay = !ideas && date === today();
  const key = `${trip.id}/${ideas ? 'ideas' : date}`;
  if (arrived.key !== key) arrived = { key, look: underWay && stops.length ? 'now' : 'list' };
  if (chosen === 'now') return underWay ? 'now' : 'list';
  return chosen ?? arrived.look;
}
const setLook = (next) => { chosen = next; reordering = null; redraw(); };

export function planView(trip, date, ideas) {
  const days = core.tripDays(trip);
  const stops = ideas ? trip.ideas ?? [] : trip.stops.filter((s) => s.date === date);
  const look = lookOf(trip, date, ideas, stops);
  const moving = !ideas && look === 'list' && reordering === trip.id && stops.length > 1;
  const list = look === 'now' ? nowView(trip, date) : ideas ? ideaList(trip, stops) : dayList(trip, date, stops, moving);
  if (!moving && !ideas) turnDays(list, (step) => { const next = days[days.indexOf(date) + step]; if (next) go(trip, next, 'plan'); });
  return h('main', { className: `plan look-${look}${moving ? ' moving' : ''}`, style: `--line:${ideas ? 'var(--muted)' : dayColor(trip, date)}` },
    dayStrip(trip, date, ideas),
    lookTabs(date, ideas, look),
    wholeLine ? h('button', { className: 'whole', 'aria-label': '整趟路線', onclick: () => { wholeLine = false; redraw(); refocus('whole'); } }, routeMap(trip)) : null,
    list,
    h('div', { className: 'map-wrap' }, mapNode, mapNote, h('div', { className: 'map-tools' },
      h('button', { id: 'locate', 'aria-label': '我的位置', onclick: () => showMe().then(refreshSign) }, icon('locate')))),
    look === 'map' ? stopCards(trip, stops, ideas) : null);
}

function dayStrip(trip, date, ideas) {
  const kept = trip.ideas?.length ?? 0;
  return h('nav', { className: 'days', 'aria-label': '選擇日期' }, ...core.tripDays(trip).map((d, i) => {
    const stops = trip.stops.filter((s) => s.date === d);
    return h('button', {
      id: `day-${d}`, className: 'day', style: `--line:${dayColor(trip, d)};--part:${stops.length ? stops.filter((s) => s.done).length / stops.length : 0}`, 'aria-current': !ideas && d === date ? 'date' : null,
      'aria-label': `第 ${i + 1} 天，${core.shortDate(d)} 星期${core.weekday(d)}${d === today() ? '，今天' : ''}，${stops.length} 個景點`, onclick: () => go(trip, d, 'plan'),
    }, h('b', {}, String(i + 1)), h('span', {}, `${core.shortDate(d)} ${d === today() ? '今天' : core.weekday(d)}`));
  }), h('button', { id: 'day-ideas', className: 'day ideas', 'aria-current': ideas ? 'date' : null, 'aria-label': `收藏，${kept} 個還沒排日期的景點`, onclick: () => go(trip, 'ideas', 'plan') }, icon('star'), h('span', {}, kept ? `收藏 ${kept}` : '收藏')));
}

function lookTabs(date, ideas, look) {
  const looks = !ideas && date === today() ? ['now', 'list', 'map'] : ['list', 'map'];
  return h('div', { className: 'looks', role: 'group', 'aria-label': '顯示方式' }, ...looks.map((name) => h('button', { id: `look-${name}`, 'aria-pressed': String(look === name), onclick: () => setLook(name) }, LOOKS[name])));
}

function dayList(trip, date, stops, moving) {
  const arrange = (next) => { const error = commitTrip({ ...trip, stops: next }); if (error) toast(error); };
  const byTime = core.sortByTime(trip.stops, date);
  const outOfOrder = byTime.some((s, i) => s !== trip.stops[i]);
  const plan = planOf(trip, stops);
  // No use saying what cannot be changed any more.
  const alerts = plan.map((entry) => (date < today() || entry.stop.done ? [] : stopAlerts(entry)));
  const troubled = alerts.filter((list) => list.length).length;
  const shorter = moving || outOfOrder ? null : shorterOrder(stops);
  return h('div', { className: 'list' },
    h('div', { className: 'tools' }, moving ? h('p', {}, '拖曳換順序，拖到上面的日期就換到那天。') : daySummary(trip, date, stops, plan),
      outOfOrder && !moving ? h('button', { id: 'sort', className: 'soft', onclick: () => arrange(byTime) }, '依時間排好') : null,
      stops.length > 1 ? h('button', { id: 'arrange', className: moving ? 'soft' : 'plain', 'aria-pressed': String(moving), onclick: () => { reordering = moving ? null : trip.id; redraw(); } }, moving ? '完成' : '調整順序') : null,
      moving ? null : h('button', { id: 'day-menu', className: 'plain dots', 'aria-label': '這一天的更多選項', 'aria-haspopup': 'dialog', onclick: () => dayMenu(trip, date, stops) }, icon('dots'))),
    moving ? null : weatherLine(trip, date),
    troubled && !moving ? h('p', { className: 'troubled' }, icon('alert'), `${troubled} 站的時間要注意`) : null,
    shorter ? h('button', { id: 'shorter', className: 'tip', onclick: () => offerShorter(trip, stops, shorter) }, icon('shorter'), h('span', {}, `換個順序可以少走約 ${distanceText(shorter.from - shorter.to)}`), h('b', {}, '看看')) : null,
    h('ol', { className: 'stops' }, ...stops.map((stop, i) => stopRow({ trip, stops, i, entry: plan[i], next: plan[i + 1], alerts: alerts[i], moving, arrange }))),
    h('div', { className: 'add' },
      stops.length ? null : h('p', { className: 'empty' }, '這天還沒有景點。直接輸入名稱，或在地圖上點位置。'),
      h('button', { id: 'add-stop', className: 'primary', onclick: () => editStop(trip, { date }) }, icon('plus'), '新增景點'),
      moving || date < today() ? null : seek(trip, date)),
    moving ? null : diaryCard(trip, date));
}

// Not knowing what to add: ideas for the day.
const seek = (trip, date) => h('div', { className: 'seek' },
  h('button', { id: 'find-sights', className: 'quiet', 'aria-haspopup': 'dialog', onclick: () => findSights(trip, date) }, icon('find'), h('span', {}, '找景點')),
  h('button', { id: 'find-food', className: 'quiet', 'aria-haspopup': 'dialog', onclick: () => findFood(trip, date) }, icon('餐飲'), h('span', {}, '附近好吃的')));

const distanceText = (km) => (km < 1 ? `${Math.max(50, Math.round(km * 20) * 50)} 公尺` : `${km < 10 ? km.toFixed(1) : Math.round(km)} 公里`);

// The guess is one for ordinary trains, and the ticket knows better. On a shorter way that hardly matters, as long as it fits.
const doubtful = (way, { fits }) => way.loose && (way.km > 100 || !fits);

// The day at a glance: from when to when, how far, and what it cost so far.
function daySummary(trip, date, stops, plan) {
  if (!stops.length) return h('p', { className: 'glance' }, `第 ${core.tripDays(trip).indexOf(date) + 1} 天，${dayLabel(date)}`);
  const times = plan.flatMap(({ arrive, leave }) => [arrive, leave]).filter((time) => time !== null);
  const legs = plan.slice(1).map((next, i) => ({ way: wayTo(trip, stops[i], next.stop), next })).filter(({ way }) => way);
  const [walks, rides] = [true, false].map((onFoot) => legs.filter(({ way }) => (way.by === 'walk') === onFoot));
  const walked = walks.reduce((sum, { way }) => sum + (way.km ?? 0), 0);
  // No sum when nobody knows a part of it.
  const riding = rides.some(({ way, next }) => !way.minutes || doubtful(way, next)) ? 0 : rides.reduce((sum, { way }) => sum + way.minutes, 0);
  const spent = trip.expenses.filter((e) => e.date === date).reduce((sum, e) => sum + e.amount, 0);
  const done = stops.filter((s) => s.done).length;
  const part = (...text) => h('span', {}, ...text);
  return h('p', { className: 'glance' },
    part(done ? `到了 ${done}／${stops.length} 站` : `${stops.length} 站`),
    times.length ? part(times.length > 1 ? `${clockText(Math.min(...times))}–${clockText(Math.max(...times))}` : clockText(times[0])) : null,
    walked ? part(`走路約 ${distanceText(walked)}`) : null,
    riding ? part(`搭車${rides.every(({ way }) => way.given) ? ' ' : '約 '}${spanText(riding)}`) : null, // minutes set by hand are no guess
    spent ? part(`花了 ${core.formatAmount(spent, trip.currency)}`) : null);
}

function stopRow({ trip, stops, i, entry, next, alerts, moving, arrange }) {
  const stop = stops[i];
  const { arrive, leave, guessed } = entry;
  const meta = [
    !moving && stop.rating ? `${stop.rating.stars.toFixed(1)} 星` : '',
    moving ? stop.time : guessed && arrive !== null ? `預計 ${clockText(arrive)} 到` : '',
    !moving && stop.stay ? `待 ${spanText(stop.stay)}` : '', !moving && leave !== null ? `${clockText(leave)} 離開` : '',
    !moving && stop.lat === null ? '尚未標在地圖上' : '',
  ].filter(Boolean).join('，');
  return h('li', { className: stop.done ? 'stop done' : 'stop' },
    moving ? h('span', { className: 'grip', onpointerdown: (event) => dragStop(event, {
      place: (to) => arrange(core.placeStop(trip.stops, stop.id, to)),
      toDay: (day) => { const error = commitUndoable(withTrip({ ...trip, stops: core.saveStop(trip.stops, { ...stop, date: day }) }), `「${stop.name}」換到 ${dayLabel(day)}`); if (error) toast(error); },
    }) }, icon('grip')) : h('time', {}, stop.time),
    h('button', { id: `number-${stop.id}`, className: 'pin', disabled: stop.lat === null, 'aria-label': `在地圖上看第 ${i + 1} 站 ${stop.name}`, onclick: () => showOnMap(stop) }, stop.done ? icon('check') : String(i + 1)),
    h('button', { id: `stop-${stop.id}`, className: 'body', onclick: () => showStop(trip, stop) },
      h('strong', {}, stop.name), stop.done ? h('span', { className: 'sr' }, '，到過了') : null, meta ? h('span', {}, meta) : null),
    moving ? h('div', { className: 'order' },
      h('button', { id: `up-${stop.id}`, disabled: i === 0, 'aria-label': `${stop.name} 往前移，目前第 ${i + 1} 站`, onclick: () => arrange(core.moveStop(trip.stops, stop.id, -1)) }, icon('up')),
      h('button', { id: `down-${stop.id}`, disabled: i === stops.length - 1, 'aria-label': `${stop.name} 往後移，目前第 ${i + 1} 站`, onclick: () => arrange(core.moveStop(trip.stops, stop.id, 1)) }, icon('down')))
      : stop.kind ? h('span', { className: 'kind', role: 'img', 'aria-label': stop.kind }, icon(stop.kind)) : null,
    ...(moving ? [] : alerts.map((text) => h('p', { className: 'alert' }, icon('alert'), text))),
    moving || !stop.note ? null : h('p', { className: 'note', onclick: (event) => { if (!event.target.closest('a')) showStop(trip, stop); } }, ...linked(stop.note)),
    moving || !stop.photos ? null : photoStrip(stop.photos),
    moving || !next ? null : leg(trip, stop, next));
}

function leg(trip, from, next) {
  const to = next.stop;
  const way = wayTo(trip, from, to);
  if (!way) return null;
  const name = way.by ? MOVES[way.by].label : '交通';
  const time = way.minutes ? `${way.given ? '' : '約 '}${spanText(way.minutes)}` : '填交通時間';
  const change = () => changeWay(trip, from, to);
  return h('div', { className: 'leg' },
    h('button', { id: `way-${to.id}`, 'aria-label': `到 ${to.name}：${name}${way.given ? ' ' : way.minutes ? '' : '，'}${time}${way.km ? `，${distanceText(way.km)}` : ''}，點一下可以換交通方式`, onclick: change },
      way.by ? icon(way.by) : icon('clock'), h('span', {}, way.minutes ? time : h('b', {}, time)), way.km ? h('small', {}, distanceText(way.km)) : null),
    from.lat === null || to.lat === null ? null : outside(directions(to, { from, by: way.by }), { 'aria-label': `看路線：${from.name} 到 ${to.name}，用 Google 地圖` }, '看路線'),
    way.minutes && doubtful(way, next) && to.date >= today()
      ? h('button', { id: `ticket-${to.id}`, className: 'ticket', onclick: change }, h('span', {}, `${faster(way.km)}？`, h('b', {}, '填實際時間'))) : null);
}

function ideaList(trip, ideas) {
  const plan = (idea) => pickDay(`「${idea.name}」排到哪一天？`, trip, (date) => commitUndoable(withTrip(core.planIdea(trip, idea.id, date)), `已排到 ${dayLabel(date)}`));
  return h('div', { className: 'list' },
    h('div', { className: 'tools' }, h('p', { className: 'glance' }, ideas.length ? `${ideas.length} 個想去、還沒排日期的地方` : '想去但還沒排日期的地方，先放在這裡。')),
    h('ul', { className: 'kept' }, ...ideas.map((idea) => h('li', {},
      h('button', { id: `stop-${idea.id}`, className: 'body', onclick: () => showStop(trip, idea) }, h('strong', {}, idea.name), idea.note ? h('span', {}, idea.note) : null),
      idea.kind ? icon(idea.kind) : null,
      h('button', { id: `plan-${idea.id}`, className: 'soft', 'aria-label': `把 ${idea.name} 排進行程`, onclick: () => plan(idea) }, '排進去')))),
    h('div', { className: 'add' }, h('button', { id: 'add-stop', className: 'primary', onclick: () => editStop(trip, { date: '' }) }, icon('plus'), '收藏景點'), seek(trip, '')));
}

// Under the big map: the stops as cards. The one in the middle is the one the map shows.
function stopCards(trip, stops, ideas) {
  if (!stops.length) return h('p', { className: 'cards empty' }, ideas ? '還沒有收藏。點地圖上的位置就能收藏。' : '點地圖上的位置，就能新增景點。');
  const cards = stops.map((stop, i) => h('button', { id: `card-${stop.id}`, className: 'card', onclick: () => showStop(trip, stop) },
    h('b', { className: 'pin' }, ideas ? '★' : String(i + 1)), h('span', {}, h('strong', {}, stop.name), h('small', {}, [stop.time, stop.lat === null ? '尚未標在地圖上' : ''].filter(Boolean).join('　') || (stop.kind ?? '景點')))));
  let waiting;
  let seen = cards[0];
  const strip = h('div', { className: 'cards', onscroll: () => {
    clearTimeout(waiting);
    waiting = setTimeout(() => {
      const middle = strip.getBoundingClientRect().left + strip.clientWidth / 2;
      const nearest = cards.reduce((best, card) => (gap(card, middle) < gap(best, middle) ? card : best));
      const stop = stops[cards.indexOf(nearest)];
      if (nearest !== seen && stop.lat !== null) lookAt(stop);
      seen = nearest;
    }, 140);
  } }, ...cards);
  return strip;
}
const gap = (card, middle) => { const box = card.getBoundingClientRect(); return Math.abs(box.left + box.width / 2 - middle); };

function showOnMap(stop) {
  if (!mapNode.clientWidth) setLook('map');
  lookAt(stop);
}

function dayMenu(trip, date, stops) {
  const several = core.tripDays(trip).length > 1;
  openSheet(`第 ${core.tripDays(trip).indexOf(date) + 1} 天，${dayLabel(date)}`, [menu(
    ['整趟路線', wholeLine ? '收起上面的路線圖' : '在上面打開每天每站的路線圖', () => { $dialog.close(); wholeLine = !wholeLine; redraw(); }],
    stops.length && several ? ['複製這一天', `${stops.length} 個景點照抄到別天`, () => pickDay('複製到哪一天？', trip, (to) => commitUndoable(withTrip(core.copyStops(trip, stops, to, newId)), `已複製 ${stops.length} 個景點到 ${dayLabel(to)}`), date)] : null,
    stops.length ? ['分享這一天', '連結、文字或圖片，不含花費', () => shareDay(trip, date)] : null,
  )]);
}

function offerShorter(trip, stops, { stops: order, from, to }) {
  openSheet('少走一點的順序', [
    h('p', {}, `直線距離從 ${distanceText(from)} 變成 ${distanceText(to)}。有填時間的景點，先後不變。`),
    h('ol', { className: 'proposal' }, ...order.map((stop) => h('li', {}, stop.name, stop.time ? h('small', {}, stop.time) : null))),
    h('div', { className: 'actions' }, h('button', { type: 'button', className: 'primary', onclick: () => {
      $dialog.close();
      const queue = [...order];
      const next = trip.stops.map((s) => (stops.includes(s) ? queue.shift() : s));
      const error = commitUndoable(withTrip({ ...trip, stops: next }), '已經換成新的順序');
      if (error) toast(error);
    } }, '就這樣排')),
  ], '不用了');
}

// Needs the page in place: scrolling, measuring and the map.
export function settlePlan(current, scrolled) {
  const strip = document.querySelector('.days');
  // Sideways only: scrollIntoView would also pull the page back up.
  const day = strip.querySelector('[aria-current]');
  const left = day.offsetLeft - strip.offsetLeft - 12;
  strip.scrollLeft = Math.min(Math.max(scrolled, left + day.offsetWidth + 24 - strip.clientWidth), left);
  drawMap(current, {
    onSpot: (spot) => { const now = route(); editStop(now.trip, { date: now.ideas ? '' : now.date, ...spot }); },
    onStop: (stop) => showStop(route().trip, stop),
  });
}

// The row follows the finger and the others make room; what it is dropped on is saved once the finger lifts.
function dragStop(event, drop) {
  if (event.button) return;
  const grip = event.currentTarget;
  const row = grip.closest('.stop');
  const rows = [...row.parentElement.children];
  const from = rows.indexOf(row);
  const list = row.closest('.list');
  const scroller = list.scrollHeight > list.clientHeight + 1 && getComputedStyle(list).overflowY === 'auto' ? list : document.scrollingElement;
  const middles = rows.map((r) => r.offsetTop + r.offsetHeight / 2);
  const start = event.clientY + scroller.scrollTop;
  let [x, y] = [event.clientX, event.clientY];
  let to = from;
  let day = null;
  let frame;
  event.preventDefault();
  grip.setPointerCapture(event.pointerId);
  row.classList.add('dragged');
  const strip = document.querySelector('.days');
  const place = () => {
    const over = document.elementFromPoint(x, y)?.closest('.day:not(.ideas)') ?? null;
    if (over !== day) { day?.classList.remove('over'); over?.classList.add('over'); day = over; }
    const moved = y + scroller.scrollTop - start;
    to = day ? from : middles.filter((middle, i) => i !== from && middle < middles[from] + moved).length;
    rows.forEach((r, i) => {
      const room = i > from && i <= to ? -row.offsetHeight : i < from && i >= to ? row.offsetHeight : 0;
      r.style.transform = `translateY(${r === row ? moved : room}px)`;
    });
  };
  const follow = () => {
    const { top, bottom } = strip.getBoundingClientRect();
    // Over the days the strip moves sideways; near an edge the page moves along, so a stop can travel further.
    if (y < bottom && y > top) strip.scrollLeft += x > innerWidth - 50 ? 6 : x < 50 ? -6 : 0;
    else if (y < bottom + 40) scroller.scrollTop -= 7;
    else if (y > innerHeight - 110) scroller.scrollTop += 7;
    place();
    frame = requestAnimationFrame(follow);
  };
  follow();
  const track = (move) => { [x, y] = [move.clientX, move.clientY]; };
  const finish = (end) => {
    cancelAnimationFrame(frame);
    // A quick finger lifts before the next frame, so its last position still has to count.
    if (end.type === 'pointerup') { [x, y] = [end.clientX, end.clientY]; place(); }
    grip.removeEventListener('pointermove', track);
    row.classList.remove('dragged');
    day?.classList.remove('over');
    for (const r of rows) r.style.transform = '';
    if (end.type !== 'pointerup') return;
    const target = day?.id.replace('day-', '');
    if (target && !day.hasAttribute('aria-current')) drop.toDay(target);
    else if (!day && to !== from) drop.place(to);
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
