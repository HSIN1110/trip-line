// One stop: its sheet, its form, the way there, and moving or copying it.
import * as core from './core.js';
import { spanText, toClock, toMinutes } from './day.js';
import { findFood } from './finder.js';
import { readPlace } from './formats.js';
import { locate, spotMap } from './map.js';
import { editExpense } from './money.js';
import { photoField, photoStrip } from './pictures.js';
import { setDone } from './now.js';
import { searchPlaces } from './places.js';
import { MOVES, estimate } from './routes.js';
import { commitTrip, commitUndoable, go, newId, route, withTrip } from './state.js';
import { $dialog, chips, dayLabel, dayOptions, field, h, icon, linked, menu, openForm, openSheet, outside, select, toast } from './ui.js';
import { directions, searchNear, wayTo } from './ways.js';
import { distanceText } from './wording.js';

const WEEK = [1, 2, 3, 4, 5, 6, 0].map((day) => [String(day), '日一二三四五六'[day]]);
const STAYS = [15, 30, 45, 60, 90, 120, 150, 180, 240, 300, 360, 480];
const SPENT_ON = { 景點: '門票' };

export function hoursText({ open, close, shut }) {
  const hours = open && open === close ? '24 小時' : open && close ? `${open}–${close}` : open ? `${open} 開門` : close ? `${close} 關門` : '';
  const days = shut ? `星期${WEEK.filter(([day]) => shut.includes(Number(day))).map(([, name]) => name).join('、')}公休` : '';
  return [hours, days].filter(Boolean).join('，');
}

// Times carry no zone, so the calendar shows them as they are wherever the phone is.
function googleCalendar(stop) {
  const start = `${stop.date.replaceAll('-', '')}T${stop.time.replace(':', '')}00`;
  const until = toMinutes(stop.time) + (stop.stay ?? 60);
  const end = `${(until >= 1440 ? core.addDays(stop.date, 1) : stop.date).replaceAll('-', '')}T${toClock(until).replace(':', '')}00`;
  return `https://calendar.google.com/calendar/render?${new URLSearchParams({ action: 'TEMPLATE', text: stop.name, dates: `${start}/${end}`, details: stop.note, location: stop.lat === null ? stop.name : `${stop.lat},${stop.lng}` })}`;
}

// 4.3 星，1,200 則評論（2026/12/28 查的）
const ratingText = ({ stars, count, on }) => `Google ${stars.toFixed(1)} 星${count === undefined ? '' : `，${count.toLocaleString('en-US')} 則評論`}${on ? `（${on.replaceAll('-', '/')} 查的）` : ''}`;

export function showStop(trip, stop) {
  const kind = stop.kind ?? '景點';
  const when = stop.date ? `第 ${core.tripDays(trip).indexOf(stop.date) + 1} 天，${dayLabel(stop.date)}${stop.time ? ` ${stop.time}` : ''}` : '收藏的景點，還沒排日期';
  openSheet(stop.name, [
    h('p', { className: 'when' }, [when, stop.stay ? `待 ${spanText(stop.stay)}` : ''].filter(Boolean).join('，')),
    hoursText(stop) ? h('p', { className: 'when' }, `營業時間 ${hoursText(stop)}`) : null,
    stop.rating ? h('p', { className: 'when' }, ratingText(stop.rating)) : null,
    stop.note ? h('p', { className: 'note' }, ...linked(stop.note)) : null,
    stop.url ? h('p', { className: 'note' }, outside(stop.url, {}, stop.url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, ''))) : null,
    stop.photos ? photoStrip(stop.photos) : null,
    h('div', { className: 'actions' },
      outside(directions(stop, { by: stop.by }), { className: 'primary' }, '導航'),
      stop.date ? h('button', { type: 'button', className: 'outline', onclick: () => { $dialog.close(); setDone(trip, stop, !stop.done); } }, stop.done ? '改回還沒到' : '到了')
        : h('button', { type: 'button', className: 'outline', onclick: () => pickDay('排到哪一天？', trip, (date) => commitUndoable(withTrip(core.planIdea(trip, stop.id, date)), `已排到 ${dayLabel(date)}`)) }, '排進行程')),
    menu(
      ['編輯景點', '名稱、位置、日期、時間、備註，或刪除', () => editStop(trip, stop)],
      stop.date ? ['移動或複製', '換到別天、複製一份，或先收藏起來', () => moveStop(trip, stop)] : null,
      stop.date && stop.lat !== null ? ['附近好吃的', '走路幾分鐘、到的時候有沒有開，也能查星數', () => findFood(trip, stop.date, { near: stop.id })] : null,
      ['記一筆花費', `${SPENT_ON[kind] ?? kind}，${stop.name}`, () => editExpense(trip, { date: stop.date || trip.startDate, category: SPENT_ON[kind] ?? kind, note: stop.name })]),
    stop.time ? h('p', { className: 'near' }, outside(googleCalendar(stop), {}, '加到 Google 日曆')) : null,
    stop.lat === null ? null : h('p', { className: 'near' }, '找附近：', ...['餐廳', '便利商店', '廁所', '停車場', '住宿'].map((what) => outside(searchNear(what, stop), {}, what))),
  ]);
}

// From where to say how far away a place is: the stop before it that day, or the one behind it, or else the middle of the
// town the trip goes to. The middle of an island or a country says nothing.
function reference(trip, stop, date, time) {
  const id = stop.id ?? '';
  const day = core.saveStop(trip.stops, { ...stop, id, date, time }).filter((s) => s.date === date && (s.id === id || s.lat !== null));
  const at = day.findIndex((s) => s.id === id);
  const beside = day[at - 1] ?? day[at + 1];
  if (beside || !trip.place) return beside ?? null;
  const [south, west, north, east] = trip.place.box ?? [];
  const wide = trip.place.box ? core.distanceKm({ lat: south, lng: west }, { lat: north, lng: east }) : 0;
  return wide < 200 ? { ...trip.place, name: `${trip.place.name}中心` } : null;
}

export function pickDay(title, trip, run, except = null) {
  openSheet(title, [menu(...core.tripDays(trip).map((date, i) => (date === except ? null : [`第 ${i + 1} 天 ${dayLabel(date)}`, `${trip.stops.filter((s) => s.date === date).length} 個景點`, () => {
    $dialog.close();
    const error = run(date);
    if (error) toast(error);
  }])))]);
}

function moveStop(trip, stop) {
  const several = core.tripDays(trip).length > 1;
  openSheet(stop.name, [menu(
    several ? ['換到別天', '時間和其他內容不變', () => pickDay('換到哪一天？', trip, (date) => commitUndoable(withTrip({ ...trip, stops: core.saveStop(trip.stops, { ...stop, date }) }), `「${stop.name}」換到 ${dayLabel(date)}`), stop.date)] : null,
    ['複製一份', '原本的留著', () => pickDay('複製到哪一天？', trip, (date) => commitUndoable(withTrip(core.copyStops(trip, [stop], date, newId)), `已複製到 ${dayLabel(date)}`))],
    ['先收藏起來', '從這天拿掉，之後再排', () => {
      $dialog.close();
      const error = commitUndoable(withTrip(core.keepForLater(trip, stop.id)), `「${stop.name}」放到收藏了`);
      if (error) toast(error);
    }],
  )]);
}

// How one gets from the stop before to this one.
export function changeWay(trip, from, to) {
  const way = wayTo(trip, from, to);
  const both = from.lat !== null && to.lat !== null;
  const label = (by) => {
    const guess = both ? estimate(from, to, by) : null;
    return `${MOVES[by].label}${guess?.minutes ? ` ${spanText(guess.minutes)}` : ''}`;
  };
  openForm({
    title: `到 ${to.name} 怎麼去`, submit: '儲存',
    body: [
      h('p', {}, `從 ${from.name} 出發。`),
      chips('交通方式', 'by', core.MOVES.map((by) => [by, label(by), by]), [way?.by ?? '']),
      field('自己填幾分鐘（可不填）', 'ride', to.ride ?? '', { type: 'number', inputMode: 'numeric', min: 1, max: 1440, placeholder: way?.minutes && !way.given ? `現在估 ${Math.round(way.minutes)} 分` : '' }),
      both && estimate(from, to, 'transit')?.loose !== false ? h('p', { className: 'hint' }, '大眾運輸是照一般火車和客運估的。搭高鐵、快車或飛機會快很多，請自己填幾分鐘。') : null,
      both ? h('p', { className: 'near' }, outside(directions(to, { from, by: way?.by }), {}, '在 Google 地圖看路線和班次')) : null,
    ],
    save(data) {
      const ride = data.ride === '' ? undefined : Number(data.ride);
      if (ride !== undefined && !(Number.isInteger(ride) && ride >= 1 && ride <= 1440)) return '分鐘請填 1 到 1440 的整數。';
      const { by: _, ride: __, ...rest } = to;
      const next = { ...rest, ...(data.by && { by: data.by }), ...(ride && { ride }) };
      return commitTrip({ ...trip, stops: trip.stops.map((s) => (s.id === to.id ? next : s)) });
    },
  });
}

// `stop` is a saved one, a kept idea, or only what is known about a new one. An empty date means: for later. With `seek`
// it looks for the place by its name at once.
export function editStop(trip, stop, { seek = false } = {}) {
  const isNew = !stop.id;
  let spot = Number.isFinite(stop.lat) ? { lat: stop.lat, lng: stop.lng } : null;
  let country = stop.country;
  let found = [];
  // Which name the place was chosen for: a new name may well be another place.
  let namedFor = spot ? stop.name ?? '' : '';

  const name = field('景點名稱', 'name', stop.name ?? '', { maxLength: 500, placeholder: '名稱，或貼上座標、Google 地圖網址', autocomplete: 'off', ...(isNew && { autofocus: true }) });
  const input = name.querySelector('input');
  const status = h('p', { role: 'status' });
  const results = h('ul');
  const area = h('input', { maxLength: 80, placeholder: trip.place ? `例如：${trip.place.name}` : '例如：日本 東京', 'aria-label': '國家或城市', autocomplete: 'off' });
  const url = field('網址', 'url', stop.url ?? '', { type: 'url', inputMode: 'url', maxLength: 500, placeholder: 'https://' });
  const action = (label, onclick) => h('button', { type: 'button', className: 'soft', onclick }, label);

  const around = trip.place ?? trip.stops.find((s) => s.lat !== null) ?? null;
  const small = spotMap({
    onMove: (moved) => setSpot(moved, '已改成地圖上的位置。'),
    onChoose: (place) => choose(place),
  });
  const keep = action('位置沒錯，不用改', () => { namedFor = input.value.trim(); check(); status.textContent = '沿用原本的位置。'; });
  const doubt = h('div', { className: 'warning', role: 'alert', hidden: true }, h('p', {}, '名稱改了，但地圖上還是原本的位置。請重新找一次，或確認位置沒錯。'), keep);
  const doubtful = () => Boolean(spot && namedFor && input.value.trim() && input.value.trim() !== namedFor);
  const check = () => { doubt.hidden = !doubtful(); };
  const clear = action('移除位置', () => setSpot(null, '還沒有地圖位置。'));

  function setSpot(next, message) {
    // Far from where it was it may be another country.
    if (!next || (spot && core.distanceKm(spot, next) > 50)) country = undefined;
    spot = next;
    found = [];
    namedFor = next ? input.value.trim() : '';
    status.textContent = message;
    clear.hidden = !next;
    results.replaceChildren();
    check();
    if (next) small.draw({ spot: next });
    else small.hide();
  }
  function choose(place) {
    input.value = place.name;
    if (place.url && !url.querySelector('input').value) url.querySelector('input').value = place.url;
    setSpot({ lat: place.lat, lng: place.lng }, `已選：${place.detail}${place.hours ? `。營業時間（OpenStreetMap）：${place.hours}` : ''}`);
    country = place.country;
  }
  function listFound() {
    const { date, time } = Object.fromEntries(new FormData(input.form));
    const from = reference(trip, stop, date, time.slice(0, 5));
    const far = (place) => (from ? h('small', {}, `離${from.name}約 ${distanceText(core.distanceKm(from, place))}`) : null);
    results.replaceChildren(...found.map((place, i) => h('li', {}, h('button', { type: 'button', onclick: () => choose(place) }, h('b', {}, String(i + 1)), h('span', {}, h('strong', {}, place.name), place.detail, far(place))))));
  }
  // Pasted coordinates or a map link name the place exactly, so no search is needed.
  function readPasted() {
    const place = readPlace(input.value);
    if (place?.hidden) {
      // A short link hides the place, but what is shared with it usually names it.
      const [link] = input.value.match(/https?:\/\/\S+/i);
      const title = input.value.replace(link, ' ').trim();
      if (!title) return '這種短網址讀不出位置。直接打景點名稱再找，或在 Google 地圖長按那個點，複製座標貼過來。';
      input.value = title;
      const address = url.querySelector('input');
      address.value ||= link;
      return null;
    }
    if (!place) return null;
    input.value = place.name;
    setSpot({ lat: place.lat, lng: place.lng }, place.name ? '已讀到位置。' : '已讀到位置，再幫它取個名字。');
    return place.name ? '' : '已讀到位置，請再填景點名稱。';
  }
  const find = action('用名稱找位置', async () => {
    if (!input.value.trim()) { status.textContent = '先輸入景點名稱再找。'; return; }
    const pasted = readPasted();
    if (pasted !== null) { if (pasted) status.textContent = pasted; return; }
    const query = input.value.trim();
    find.disabled = true;
    status.textContent = '正在找位置。';
    const [asked, where] = [spot, area.value.trim()];
    let problem = '';
    const places = await searchPlaces(query, { area: where, near: around, country: where ? '' : trip.place?.country ?? '' }).catch((error) => { problem = error.message; return null; });
    find.disabled = false;
    // Something else was picked or typed while waiting.
    if (spot !== asked || query !== input.value.trim() || where !== area.value.trim()) { if (spot === asked) status.textContent = '名稱或城市改了，請再找一次。'; return; }
    if (!places) { status.textContent = `${/[一-鿿]/.test(problem) ? problem : '現在查不到位置。'}景點還是可以先儲存。`; return; }
    found = places;
    status.textContent = places.length ? '點一下，選這個位置：' : '找不到這個名稱。可以換個寫法、加上城市，或直接儲存。';
    listFound();
    if (places.length) small.draw({ found: places });
  });
  const tap = action('在地圖上點', () => { small.draw({ spot, around }); if (!spot) status.textContent = '點地圖上的位置。'; });
  const mine = action('用我現在的位置', async () => {
    const asked = spot;
    status.textContent = '正在定位。';
    const message = await locate().then((me) => { if (spot === asked) setSpot({ lat: me.lat, lng: me.lng }, '已選你現在的位置。'); }, (error) => error.message);
    if (message && spot === asked) status.textContent = message;
  });
  input.addEventListener('input', check);
  area.addEventListener('input', () => {
    if (!found.length) return;
    found = [];
    results.replaceChildren();
    if (spot) small.draw({ spot }); else small.hide();
    status.textContent = '城市改了，請再找一次。';
  });
  status.textContent = spot ? '已有地圖位置。可以拖曳圖釘微調。' : '還沒有地圖位置。';
  clear.hidden = !spot;

  const stays = [...new Set([...STAYS, ...(stop.stay ? [stop.stay] : [])])].sort((a, b) => a - b);
  const more = [stop.open, stop.close, stop.shut, stop.url, stop.rating].some(Boolean);
  const photos = photoField(stop.photos ?? [], '加照片');
  const time = field('時間（可不填）', 'time', stop.time ?? '', { type: 'time' });
  openForm({
    title: isNew ? (stop.date === '' ? '收藏景點' : '新增景點') : '編輯景點',
    submit: isNew ? (stop.date === '' ? '收藏' : '新增景點') : '儲存',
    typing: isNew,
    shown: () => { photos.redraw(); if (found.length) small.draw({ found }); else if (spot) small.draw({ spot }); },
    body: [
      name,
      h('div', { className: 'place' }, status, doubt, results, small.node, h('div', { className: 'softs' }, find, tap, mine, clear),
        h('details', {}, h('summary', {}, '找不到？加上國家或城市'), area)),
      chips('類型', 'kind', core.KINDS.map((k) => [k, k, k]), [stop.kind ?? '景點']),
      select('日期', 'date', stop.date ?? '', [...dayOptions(trip), ['', '先收藏，之後再排']]),
      h('div', { className: 'pair even' }, time,
        select('待多久', 'stay', String(stop.stay ?? ''), [['', '不設定'], ...stays.map((minutes) => [String(minutes), spanText(minutes)])])),
      h('label', {}, '備註', h('textarea', { name: 'note', value: stop.note ?? '', rows: 2, maxLength: 1000, placeholder: '例如：幾號出口、必點的菜' })),
      h('p', { className: 'hint' }, '訂位代號和密碼請寫在「準備」，那裡的內容不會分享出去。'),
      h('details', { className: 'extra', open: more }, h('summary', {}, '營業時間、星數和網址'),
        h('div', { className: 'pair even' }, field('開門', 'open', stop.open ?? '', { type: 'time' }), field('關門', 'close', stop.close ?? '', { type: 'time' })),
        chips('公休日', 'shut', WEEK, (stop.shut ?? []).map(String), 'checkbox'),
        h('div', { className: 'pair even' }, field('Google 星數', 'stars', stop.rating?.stars ?? '', { inputMode: 'decimal', maxLength: 4, placeholder: '例如：4.3', autocomplete: 'off' }), url)),
      photos.node,
    ],
    save(data, form) {
      if (!data.name.trim()) return '請填景點名稱。';
      const problem = readPasted();
      if (problem) return problem;
      const title = input.value.trim();
      if (title.length > 100) return '名稱最多 100 個字，其他的請寫在備註。';
      if (doubtful()) { check(); keep.focus(); return '先確認位置：重新找一次，或按「位置沒錯，不用改」。'; }
      const link = data.url.trim();
      const address = !link || /^https?:\/\//i.test(link) ? link : `https://${link}`;
      if (address && !/^https?:\/\/[^\s.]+\.\S+$/i.test(address)) return '網址看起來不完整，請檢查一下。';
      const shut = form.getAll('shut').map(Number);
      const stars = data.stars.trim() ? Number(data.stars.normalize('NFKC').trim()) : null;
      if (stars !== null && !(stars >= 1 && stars <= 5)) return '星數請填 1 到 5，例如 4.3。';
      // How many had said so, and when, belongs to the figure that was looked up.
      const rating = stars === null ? null : stars === stop.rating?.stars && title === stop.name ? stop.rating : { stars };
      const place = {
        id: stop.id ?? newId(), name: title, lat: spot?.lat ?? null, lng: spot?.lng ?? null, note: data.note.trim(),
        ...(data.kind !== '景點' && { kind: data.kind }), ...(data.stay && { stay: Number(data.stay) }),
        ...(data.open && { open: data.open.slice(0, 5) }), ...(data.close && { close: data.close.slice(0, 5) }), ...(shut.length && { shut }),
        ...(address && { url: address }), ...(spot && country && { country }), ...(rating && { rating }),
      };
      return saveAndShow(put(trip, stop, place, data.date, data.time.slice(0, 5), photos.ids()), stop, title, data.date);
    },
    remove: stop.id && { confirm: '確定刪除這個景點', run: () => commitUndoable(withTrip(without(trip, stop.id)), `已刪除「${stop.name}」`) },
  });
  // A place kept for later has no time; what was typed waits here in case it gets a day after all.
  const { date } = input.form.elements;
  const askTime = () => { time.hidden = !date.value; };
  date.addEventListener('change', askTime);
  askTime();
  // How far away things are depends on what comes before.
  input.form.addEventListener('change', ({ target }) => { if (found.length && ['date', 'time'].includes(target.name)) listFound(); });
  if (seek && navigator.onLine) find.click();
}

// Saves the trip with a stop from the form. What lands on another day than the one that is open would seem to be lost: a new
// stop is shown where it is now, and one that was moved away says where it went, as people put several in order that way.
function saveAndShow(next, old, name, date) {
  const { date: open, ideas } = route();
  if (date === (old.id ? old.date ?? '' : ideas ? '' : open)) return commitTrip(next);
  const words = old.id ? (date ? (old.date ? `「${name}」換到 ${dayLabel(date)}` : `已排到 ${dayLabel(date)}`) : `「${name}」放到收藏了`)
    : date ? `已加到 ${dayLabel(date)}` : '已放到收藏';
  const error = commitUndoable(withTrip(next), words);
  if (!error && !old.id) go(next, date || 'ideas', 'plan');
  return error;
}

function without({ ideas, ...trip }, id) {
  const rest = (ideas ?? []).filter((idea) => idea.id !== id);
  return { ...trip, stops: trip.stops.filter((s) => s.id !== id), ...(rest.length && { ideas: rest }) };
}

// Among the stops of a day, or among the places kept for later.
function put(trip, old, plain, date, time, photos) {
  const place = { ...plain, ...(photos.length && { photos }) };
  if (!date) {
    const known = trip.ideas ?? [];
    const ideas = known.some((idea) => idea.id === place.id) ? known.map((idea) => (idea.id === place.id ? place : idea)) : [...known, place];
    return { ...without(trip, place.id), ideas };
  }
  const { by, ride, done } = old;
  const stop = { ...place, date, time, ...(by && { by }), ...(ride && { ride }), ...(done && { done }) };
  const { stops: _, ...rest } = without(trip, place.id);
  return { ...rest, stops: core.saveStop(trip.stops, stop) };
}
