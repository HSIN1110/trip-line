// Finding somewhere to go and something to eat. A suggestion is a stop on a branch of the day's line, until it is added.
import * as core from './core.js';
import { clockText, toMinutes } from './day.js';
import { SORTS, choose, eatsNear } from './eats.js';
import { locate } from './map.js';
import { doubts, foodQuestion, readPicks, sightQuestion, trust } from './picks.js';
import { hoursInWords, searchPlaces } from './places.js';
import { send } from './send.js';
import { closest, crowded, described, hidden, popular, sightsIn } from './sights.js';
import { commit, commitUndoable, newId, state, withTrip } from './state.js';
import { $dialog, chips, clock, dayColor, dayLabel, h, icon, openSheet, outside, toast, today } from './ui.js';
import { lookUp, planOf, searchNear } from './ways.js';
import { distanceText, publicName } from './wording.js';

const FEW = 10; // how many to show at once
const FAR = 8; // km from the day's stops: said to be far
const latest = (trip) => state.trips.find((t) => t.id === trip.id) ?? trip;
const located = (stop) => stop.lat !== null;
const dayName = (trip, date) => (date ? `第 ${core.tripDays(trip).indexOf(date) + 1} 天` : '收藏');
// Google's own search page for questions. It knows the stars of Google Maps, needs no account and costs nothing.
export const askGoogle = (question) => `https://www.google.com/search?${new URLSearchParams({ udm: '50', hl: 'zh-TW', q: question })}`;

// 金閣寺（鹿苑寺） is there already when 鹿苑寺 is suggested.
const parts = (name) => name.toLowerCase().split(/[（()）]+/).map((part) => part.replace(/\s/g, '')).filter((part) => part.length > 1);
const sameName = (a, b) => { const own = parts(a); return parts(b).some((part) => own.includes(part)); };
// Two shops of a chain are not the same one.
const apart = (a, b) => [a.lat, b.lat].every(Number.isFinite) && core.distanceKm(a, b) > .6;
const inTrip = (trip, place) => [...trip.stops, ...(trip.ideas ?? [])].find((stop) => sameName(stop.name, place.name) && !apart(stop, place)) ?? null;

// Puts a place into the day, right behind the stop it is close to, or among those kept for later. Returns its new id.
function add(trip, date, place, after = null) {
  const now = latest(trip);
  const { name, lat = null, lng = null, note = '', kind, stay, url, rating } = place;
  const id = newId();
  const item = { id, name: name.slice(0, 100), lat, lng, note, ...(kind && kind !== '景點' && { kind }), ...(stay && { stay }), ...(url && { url }), ...(rating && { rating }) };
  let next = { ...now, ideas: [...(now.ideas ?? []), item] };
  if (date) {
    let stops = core.saveStop(now.stops, { ...item, date, time: '' });
    const at = after ? stops.filter((s) => s.date === date).findIndex((s) => s.id === after.id) : -1;
    if (at >= 0) stops = core.placeStop(stops, id, at + 1);
    next = { ...now, stops };
  }
  const error = commit(withTrip(next));
  toast(error ?? (date ? `已加到 ${dayLabel(date)}${after ? `，排在${after.name}後面` : ''}` : '已放到收藏'));
  if (!error && lat === null) locateLater(trip, id, name, after);
  return error ? null : id;
}
// An AI gives names only. Where the free map knows that very name close by, the pin comes by itself.
const CLOSE = 3;
async function locateLater(trip, id, name, after) {
  const near = after && located(after) ? after : trip.place;
  if (!near || navigator.onLine === false) return;
  const found = (await searchPlaces(publicName(name, ''), { near, country: trip.place?.country ?? '' }).catch(() => [])).find((place) => sameName(place.name, name) && core.distanceKm(place, near) < (near === after ? CLOSE : 30));
  const now = latest(trip);
  // Under another name by now it may be another place.
  const same = (stop) => stop.id === id && stop.name === name.slice(0, 100) && !located(stop);
  const put = (stop) => (same(stop) ? { ...stop, lat: found.lat, lng: found.lng } : stop);
  if (found && [...now.stops, ...(now.ideas ?? [])].some(same)) commit(withTrip({ ...now, stops: now.stops.map(put), ...(now.ideas && { ideas: now.ideas.map(put) }) }));
}
// It may have got photos and notes by now, so there is a way back.
function takeOut(trip, { id, name }, undone) {
  const { ideas, ...now } = latest(trip);
  const rest = (ideas ?? []).filter((idea) => idea.id !== id);
  const error = commitUndoable(withTrip({ ...now, stops: now.stops.filter((s) => s.id !== id), ...(rest.length && { ideas: rest }) }), `已拿掉「${name}」`, '', undone);
  if (error) toast(error);
  return error;
}

// One suggestion. `far` is what stands left of the line, `lines` what is said about it.
const added = new Map(); // what was put in from here, by the place it was: that can be taken out again
function row({ trip, date, place, far, lines, open, after }) {
  const mark = h('span', { className: 'pin' });
  const button = h('button', { type: 'button', onclick: () => {
    const key = `${trip.id}/${place.name}`;
    const there = inTrip(latest(trip), place);
    if (there && added.get(key) === there.id) {
      if (!takeOut(trip, there, () => { added.set(key, there.id); show(); })) added.delete(key);
    } else if (there) toast(there.date ? `已經排在 ${dayLabel(there.date)}` : '已經在收藏裡');
    else added.set(key, add(trip, date, place, after));
    show();
  } }, mark);
  const show = () => {
    const there = Boolean(inTrip(latest(trip), place));
    button.setAttribute('aria-pressed', String(there));
    button.setAttribute('aria-label', there ? `${place.name}，已加入` : `加入 ${place.name}`);
    mark.replaceChildren(icon(there ? 'check' : 'plus'));
  };
  show();
  button.addEventListener('again', show);
  return h('li', { className: 'find' }, h('div', { className: 'far' }, ...far), button,
    h('button', { type: 'button', className: 'body', 'aria-haspopup': 'dialog', onclick: open }, place.photo ? picture(place, '') : null, h('strong', {}, place.name), ...lines.filter(Boolean)));
}
const picture = ({ photo }, alt) => {
  const box = h('span', { className: 'shot' });
  box.append(h('img', { src: photo, alt, loading: 'lazy', decoding: 'async', referrerPolicy: 'no-referrer', onerror: () => box.remove() }));
  return box;
};

// Asks once, however often the answer is needed, unless there was none: then the next one asks again.
function remembered(run) {
  let asked = null;
  return () => { asked ??= run().catch((error) => { asked = null; throw error; }); return asked; };
}

// A list that is filled ten at a time. `more(from)` promises the next rows, and how many there are after them.
function growing(more, nothing) {
  const list = h('ol');
  const node = h('div', { className: 'branch' }, list);
  let from = 0;
  const waiting = () => Array.from({ length: 3 }, () => h('li', { className: 'find waiting', 'aria-hidden': 'true' }, h('i', {}, h('span', { className: 'pin' })), h('span')));
  const grow = async () => {
    node.querySelector('.further')?.remove();
    const holders = waiting();
    list.append(...holders);
    node.setAttribute('aria-busy', 'true');
    let result;
    try {
      result = await more(from);
      // All ten can be left out, for being planned already.
      while (!result.rows.length && result.rest > 0) { from += FEW; result = await more(from); }
    } catch (error) {
      holders.forEach((holder) => holder.remove());
      node.append(h('div', { className: 'further empty', role: 'alert' }, h('p', {}, /[一-鿿]/.test(error.message) ? error.message : '現在查不到，請檢查網路。'), h('button', { type: 'button', className: 'soft', onclick: grow }, '再試一次')));
      return;
    } finally { node.removeAttribute('aria-busy'); }
    holders.forEach((holder) => holder.remove());
    list.append(...result.rows);
    from += FEW;
    if (!list.children.length) node.append(h('p', { className: 'further empty', role: 'status' }, nothing));
    else if (result.rest > 0) node.append(h('button', { type: 'button', className: 'soft further', onclick: grow }, '再看更多'));
  };
  grow();
  return node;
}

// Words side by side with a line under the one in use, as above the list of a day.
function tabs(label, options, chosen, run) {
  const bar = h('div', { className: 'looks', role: 'group', 'aria-label': label }, ...options.map(([key, text]) => h('button', { type: 'button', 'aria-pressed': String(key === chosen), onclick: ({ currentTarget }) => {
    for (const button of bar.children) button.setAttribute('aria-pressed', String(button === currentTarget));
    run(key);
  } }, text)));
  return bar;
}

const line = (trip, date) => `--line:${date ? dayColor(trip, date) : '#7a5200'}`;
// What is open can be left for one of its places and come back to, as far down as it was.
function comeBack(title, node) {
  const top = $dialog.scrollTop;
  return () => {
    openSheet(title, [node]);
    // One of them may have been added meanwhile: without its check a tap would take it out again.
    for (const button of node.querySelectorAll('.find > button:not(.body)')) button.dispatchEvent(new Event('again'));
    $dialog.scrollTop = top;
  };
}

function openPlace({ trip, date, place, after, words, links, back }) {
  const put = (to) => { const id = inTrip(latest(trip), place) ? null : add(trip, to, place, to ? after : null); if (id) added.set(`${trip.id}/${place.name}`, id); back(); };
  const there = inTrip(latest(trip), place);
  openSheet(place.name, [h('div', { className: 'finds', style: line(trip, date) },
    place.photo ? picture(place, place.name) : null,
    ...words.filter(Boolean).map((text) => (typeof text === 'string' ? h('p', {}, text) : text)),
    there ? h('p', { className: 'hint' }, there.date ? `已經排在 ${dayLabel(there.date)}。` : '已經在收藏裡。') : null,
    h('div', { className: 'actions' }, there ? null : h('button', { type: 'button', className: 'primary', onclick: () => put(date) }, date ? `加進${dayName(trip, date)}` : '收藏'),
      there || !date ? null : h('button', { type: 'button', className: 'soft', onclick: () => put('') }, '先收藏'), h('button', { type: 'button', className: 'quiet', onclick: back }, '回清單')),
    h('div', { className: 'near' }, ...links.filter(Boolean)))]);
}

// ---- Sights

// Where to look: the town the trip goes to, or around the stops there are when that is a whole island or a country.
function region(trip, date) {
  const near = trip.stops.filter((s) => s.date === date && located(s));
  const all = near.length ? near : trip.stops.filter(located);
  const middle = (spots, more) => {
    const at = { lat: spots.reduce((sum, s) => sum + s.lat, 0) / spots.length, lng: spots.reduce((sum, s) => sum + s.lng, 0) / spots.length };
    return { ...at, km: Math.min(40, Math.max(...spots.map((s) => core.distanceKm(at, s))) + more) };
  };
  if (!trip.place) return all.length ? { ...middle(all, 8), name: '這附近' } : null;
  // Its corners reach far into the neighbours: 高雄 is no part of 台南.
  const [south, west, north, east] = trip.place.box ?? [];
  const km = trip.place.box ? Math.min(core.distanceKm({ lat: south, lng: west }, { lat: north, lng: west }), core.distanceKm({ lat: south, lng: west }, { lat: south, lng: east })) / 2 : 15;
  if (km > 90 && near.length) return { ...middle(near, 12), name: `${dayName(trip, date)}附近` };
  return { lat: trip.place.lat, lng: trip.place.lng, km: Math.min(300, Math.max(5, km)), name: trip.place.name, wide: km > 90 };
}

const LOOKS = { popular: '熱門', hidden: '冷門' };
export function findSights(trip, date, { look = 'popular', want = '', near = null } = {}) {
  const where = region(trip, date);
  if (!where) { openSheet('找景點', [h('p', { className: 'when' }, '還不知道要去哪裡。先到「更多」的「編輯旅程」選目的地，或先排一個有地圖位置的景點。')]); return; }
  const day = trip.stops.filter((s) => s.date === date && located(s));
  const beside = near ? day.filter((s) => s.id === near) : day;
  const title = where.name === '這附近' ? '這附近的景點' : `${where.name}的景點`;
  const node = h('div', { className: 'finds', style: line(trip, date) });
  const middle = beside.length ? { lat: beside.reduce((sum, s) => sum + s.lat, 0) / beside.length, lng: beside.reduce((sum, s) => sum + s.lng, 0) / beside.length } : null;
  const wayOff = (place) => {
    const [next] = day.map((stop) => ({ stop, km: core.distanceKm(stop, place) })).sort((a, b) => a.km - b.km);
    if (!next) return where.wide ? { far: [] } : { far: [distanceText(core.distanceKm(where, place)), h('small', {}, '離中心')] };
    const text = distanceText(next.km);
    return next.km > FAR ? { far: [h('em', {}, '離這天很遠'), h('small', {}, text)] } : { far: [text, h('small', {}, `離${next.stop.name}`)], after: next.stop };
  };
  let sights = [];
  const lists = {
    popular: async () => popular(sights = await sightsIn(where)),
    hidden: async () => hidden(sights = await sightsIn(where), day),
    // Close to the day there may be some that count for nothing in the whole town.
    near: async () => closest(sights = await sightsIn({ ...middle, km: Math.min(12, Math.max(...beside.map((s) => core.distanceKm(middle, s))) + 1.5) }), beside),
  };
  const planned = latest(trip); // as it is now: what is added from here stays in the list
  // How well known it is in the whole town, also in the list of what is close.
  const known = async (key) => {
    const all = key === 'near' ? new Map((await sightsIn(where).catch(() => [])).map((sight) => [sight.id, sight.rank])) : null;
    return ({ id, rank }) => { const place = all ? all.get(id) : rank; return place ? `人氣第 ${place}` : all?.size === 0 ? '' : '很少人查'; };
  };
  const showList = (key) => {
    node.querySelector('.branch')?.remove();
    const ranked = remembered(lists[key]);
    node.append(growing(async (from) => {
      const list = await ranked();
      const [some, fame] = await Promise.all([described(list.slice(from, from + FEW)), known(key)]);
      return { rest: Math.min(list.length, 80) - from - FEW, rows: some.filter((sight) => !inTrip(planned, sight) && (key !== 'hidden' || !crowded(sight))).map((sight) => {
        const { far, after } = wayOff(sight);
        const rank = fame(sight);
        const place = { name: sight.name, lat: sight.lat, lng: sight.lng, photo: sight.photo };
        const about = sight.about || sight.text;
        return row({ trip, date, place, far, after, lines: [about ? h('span', {}, about) : null, rank ? h('small', {}, rank) : null], open: () => openPlace({
          trip, date, place, after, back: comeBack(title, node), words: [sight.text || sight.about, h('p', { className: 'hint' }, [rank, after ? `離${after.name}約 ${distanceText(core.distanceKm(after, sight))}` : ''].filter(Boolean).join('，'))],
          links: [outside(searchNear(sight.name, sight), {}, '看 Google 星數和評論'), sight.page ? outside(sight.page, {}, '看介紹') : null, sight.credit ? outside(sight.credit, {}, '照片來源') : null],
        }) });
      }) };
    }, '這附近查不到景點。換個地方，或直接新增。'));
  };
  const first = look === 'near' && !beside.length ? 'popular' : look;
  node.append(tabs('怎麼挑', [...Object.entries(LOOKS), ...(beside.length ? [['near', `離${near ? beside[0].name : dayName(trip, date)}最近`]] : [])], first, showList),
    h('p', { className: 'hint' }, '照維基百科有多少人查來排，不是星數。'),
    h('div', { className: 'ask' }, h('p', {}, '想看星數？請 Google AI 一次查好'), h('button', { type: 'button', className: 'soft', onclick: () => askStars(trip, date, { want, known: () => sights, back: comeBack(title, node) }) }, '查星數')));
  openSheet(title, [node]);
  showList(first);
}

// ---- Something to eat

export function findFood(trip, date, { near = null, want = '', sort = '', time = '' } = {}) {
  const stops = trip.stops.filter((s) => s.date === date);
  const plan = planOf(trip, stops);
  const spots = stops.filter(located).map((stop) => ({ key: stop.id, name: stop.name, stop, lat: stop.lat, lng: stop.lng, minute: time ? toMinutes(time) : plan.find((entry) => entry.stop === stop).arrive }));
  if (!spots.length && trip.place && core.distanceKm({ lat: trip.place.box?.[0] ?? trip.place.lat, lng: trip.place.lng }, trip.place) < 40) spots.push({ key: 'middle', name: `${trip.place.name}中心`, lat: trip.place.lat, lng: trip.place.lng, minute: time ? toMinutes(time) : null });
  const title = date ? `${dayName(trip, date)}附近好吃的` : '附近好吃的';
  const node = h('div', { className: 'finds', style: line(trip, date) });
  const here = { key: 'here', name: '我的位置' };
  // On the day itself it is about where one is going next.
  const next = near ?? (date === today() ? core.nextStop(stops, clock())?.id : null);
  let [spot, kind, only] = [spots.find((s) => s.key === next) ?? spots[0] ?? here, sort, want];
  let places = [];
  const status = h('p', { className: 'hint', role: 'status' });
  const load = async () => {
    // Another stop may be chosen before the answer for this one is there.
    const asked = spot;
    if (asked.key === 'here' && asked.lat === undefined) Object.assign(asked, await locate(), { minute: time ? toMinutes(time) : date === today() || !date ? toMinutes(clock()) : null });
    const found = await eatsNear(asked);
    if (asked === spot) places = found;
    return choose(found, { sort: kind, want: only, date: date || today(), minute: asked.minute });
  };
  // Which days are holidays nobody here knows, so it says so.
  const openText = ({ open, hours }) => (open === null ? (hours ? '' : '沒寫營業時間') : `${clockText(spot.minute)} ${open ? `有開${/\bPH\b[^;]*\b(?:off|closed)\b/.test(hours) ? '，國定假日休' : ''}` : '沒開'}`);
  const showList = () => {
    node.querySelector('.branch')?.remove();
    const asked = spot;
    status.replaceChildren(...[only ? `只看「${only}」。` : '', spot.minute === null || spot.minute === undefined ? '' : `照你 ${clockText(spot.minute)} 到${spot.key === 'here' ? '' : spot.name}來看有沒有開。`].filter(Boolean),
      ...(only ? [h('button', { type: 'button', className: 'quiet', onclick: () => { only = ''; showList(); } }, '看全部')] : []));
    const ranked = remembered(load);
    node.append(growing(async (from) => {
      const list = await ranked();
      return { rest: Math.min(list.length, 60) - from - FEW, rows: list.slice(from, from + FEW).map((shop) => {
        const hours = hoursInWords(shop.hours);
        const place = { name: shop.name, lat: shop.lat, lng: shop.lng, kind: '餐飲', url: shop.url, note: [shop.kind, hours].filter(Boolean).join('，') };
        const say = openText(shop);
        return row({ trip, date, place, after: asked.stop, far: [shop.walk === null ? distanceText(shop.km) : `走 ${shop.walk} 分`],
          lines: [shop.kind ? h('span', {}, shop.kind) : null, h('small', { className: shop.open === false ? 'danger' : '' }, [shop.chain ? '連鎖店' : '', say].filter(Boolean).join('，') || hours || '營業時間點進來看')],
          open: () => openPlace({ trip, date, place, after: asked.stop, back: comeBack(title, node), words: [[shop.kind, `離${asked.key === 'here' ? '你' : asked.name}走路約 ${shop.walk ?? '?'} 分`].filter(Boolean).join('，'),
            hours ? `營業時間 ${hours}` : shop.hours ? '營業時間寫得比較複雜，請看 Google 地圖。' : '這裡沒有營業時間，去之前先看一下。', Number(shop.edited) < new Date().getFullYear() - 5 ? h('p', { className: 'hint' }, `這筆資料 ${shop.edited} 年後沒有人更新，可能已經搬走或關門。`) : null],
          links: [outside(searchNear(shop.name, shop), {}, '看 Google 星數和評論'), shop.url ? outside(shop.url, {}, '官方網站') : null] }) });
      }) };
    }, only || kind ? '這附近沒有這一類的。換一類，或到別的站看看。' : '這附近查不到吃的。換一站，或請 Google AI 查。'));
  };
  const choice = chips('想吃什麼', 'eat', [['', '都可以'], ...SORTS.map((name) => [name, name])], [kind]);
  choice.addEventListener('change', ({ target }) => { kind = target.value; showList(); });
  node.append(tabs('在哪一站附近', [...spots, ...(date === today() || !date || !spots.length ? [here] : [])].map((s) => [s.key, s.name]), spot.key, (key) => { spot = spots.find((s) => s.key === key) ?? here; showList(); }), choice,
    h('div', { className: 'ask' }, h('p', {}, '不想踩雷？請 Google AI 查星數和評論'), h('button', { type: 'button', className: 'soft', onclick: () => askStars(trip, date, { food: true, spot, only: Boolean(near), want: only || kind, known: () => places, back: comeBack(title, node) }) }, '查星數')),
    status);
  openSheet(title, [node]);
  showList();
}

// ---- Stars

const STATIONS = 5; // of a day: three shops at each are enough to choose from
// About food it asks for every stop of the day, or for the one that is open. `only` starts with that one. A day that has
// more of them gets those from the open one on, and some before it when it is near the end.
export function askStars(trip, date, { food = false, spot = null, only = false, want = '', known = () => [], back = null } = {}) {
  const all = food ? trip.stops.filter((s) => s.date === date && s.kind !== '餐飲') : [];
  const from = Math.max(0, Math.min(all.findIndex((s) => s.id === spot?.stop?.id), all.length - STATIONS));
  const day = all.slice(from, from + STATIONS);
  const several = Boolean(spot?.stop) && day.length > 1;
  let near = several && !only ? day : spot?.stop ? [spot.stop] : day;
  const question = () => (food ? foodQuestion(trip, date || trip.startDate, { near, want }) : sightQuestion(trip, { want }));
  const status = h('p', { className: 'hint', role: 'status' });
  const read = (text) => {
    const picks = readPicks(text);
    if (picks.length) showPicks(trip, date, picks, { food, near, known: known(), back });
    else status.textContent = text.trim() ? '看不出星數。把整段答案都複製過來，每一行要有像「4.3星」這樣的字。' : '還沒貼上答案。';
  };
  const answer = h('textarea', { rows: 4, 'aria-labelledby': 'paste-answer', placeholder: '店名（拉麵，4.3星，1200則）…', oninput: () => { if (readPicks(answer.value).length) read(answer.value); } });
  const paste = h('button', { type: 'button', className: 'outline', onclick: async () => {
    if (answer.value.trim()) { read(answer.value); return; }
    try { read(await navigator.clipboard.readText()); } catch {
      status.textContent = '這個瀏覽器不讓我直接貼。長按下面的框，選「貼上」。';
      answer.focus();
    }
  } }, '貼上答案');
  const link = outside(askGoogle(question()), { className: 'primary' }, '到 Google AI 查');
  const where = several ? chips('查哪裡', 'where', [['day', all.length > STATIONS ? `前後 ${STATIONS} 站` : '這天每一站'], ['one', `只查${spot.name}`]], [only ? 'one' : 'day']) : null;
  where?.addEventListener('change', ({ target }) => { near = target.value === 'day' ? day : [spot.stop]; link.href = askGoogle(question()); });
  openSheet(food ? '查星數和評價' : '查景點的星數', [h('div', { className: 'ask' }, where, h('ol', {},
    h('li', {}, h('h3', {}, h('b', {}, '1'), '請 Google AI 查'), link,
      h('button', { type: 'button', className: 'quiet', onclick: () => send({ text: question(), copied: '問題已複製，到 AI 那邊貼上送出。', keep: true }) }, '改用別的 AI，複製問題')),
    h('li', {}, h('h3', { id: 'paste-answer' }, h('b', {}, '2'), '複製答案，貼回來'), paste, answer, status)),
    h('p', { className: 'hint' }, `會帶過去的只有${food ? '這天的景點、時間和目的地' : '目的地和已經排的景點名稱'}，像代號、電話的內容會先拿掉。`),
    back ? h('button', { type: 'button', className: 'quiet', onclick: back }, '回清單') : null)]);
  // Coming back from there, the next thing to do is waiting.
  const returned = () => { if (!paste.isConnected || !$dialog.open) document.removeEventListener('visibilitychange', returned); else if (!document.hidden) paste.focus(); };
  document.addEventListener('visibilitychange', returned);
}

const spoken = (count) => (count >= 10000 ? `${(count / 10000).toFixed(count < 100000 ? 1 : 0).replace(/\.0$/, '')} 萬` : count.toLocaleString('en-US'));
function showPicks(trip, date, picks, { food, near, known, back }) {
  const title = `查到 ${picks.length} ${food ? '家' : '個景點'}`;
  const node = h('div', { className: 'finds stars', style: line(trip, date) });
  const ranked = [...picks].sort((a, b) => trust(b) - trust(a));
  const rows = ranked.map((pick) => {
    const after = trip.stops.find((s) => s.date === date && pick.near && sameName(s.name, pick.near)) ?? near[0] ?? null;
    // The free map may know where it stands.
    const spot = known.find((place) => place.name && sameName(place.name, pick.name));
    const rating = { stars: pick.stars, ...(pick.count !== null && { count: pick.count }), on: today() };
    const place = { name: pick.name, note: [food ? pick.kind : '', pick.note].filter(Boolean).join('。').slice(0, 1000), kind: food ? '餐飲' : undefined, stay: pick.stay || undefined, rating, ...(spot && { lat: spot.lat, lng: spot.lng }) };
    const doubt = doubts(pick);
    const about = [pick.kind, pick.hidden ? '冷門' : '', pick.near ? `${pick.near}附近` : ''].filter(Boolean).join('，');
    const search = spot ? searchNear(pick.name, spot) : lookUp([pick.name, pick.near || trip.place?.name].filter(Boolean).join(' '));
    return row({ trip, date, place, after, far: [h('b', {}, pick.stars.toFixed(1), icon('star')), pick.count === null ? null : h('small', {}, `${spoken(pick.count)} 則`)].filter(Boolean),
      lines: [about ? h('span', {}, about) : null, doubt ? h('small', { className: pick.stars < 4 ? 'danger' : '' }, doubt) : null, pick.note ? h('small', { className: 'reason' }, pick.note) : null],
      open: () => openPlace({ trip, date, place, after, back: comeBack(title, node), words: [h('p', { className: 'rated' }, h('b', {}, pick.stars.toFixed(1)), icon('star'), pick.count === null ? '' : `${pick.count.toLocaleString('en-US')} 則評論`), about, pick.note, doubt ? h('p', { className: 'hint' }, `${doubt}，去之前多看幾則。`) : null],
        links: [outside(search, {}, '看 Google 最新評論')] }) });
  });
  const both = !food && picks.some(({ hidden: few }) => few) && picks.some(({ hidden: few }) => !few);
  const list = h('ol', {}, ...rows);
  const only = (key) => list.replaceChildren(...rows.filter((_, i) => key === 'all' || ranked[i].hidden === (key === 'hidden')));
  node.append(...(both ? [tabs('看哪一種', [['all', '全部'], ...Object.entries(LOOKS)], 'all', only)] : []), h('p', { className: 'hint' }, '星數來自 Google 地圖，由 AI 整理，偶爾會寫錯。點進去可以看最新評論。'), list, back ? h('button', { type: 'button', className: 'quiet', onclick: back }, '回清單') : null);
  openSheet(title, [node]);
}

// A place somebody named, with where it is as far as the map knows: `{ lat, lng, detail }` or null.
export async function whereabouts(trip, name) {
  const around = trip.place ?? trip.stops.find(located) ?? null;
  // Without a booking code that may be part of it.
  const [found] = await searchPlaces(publicName(name, ''), { near: around, country: trip.place?.country ?? '' }).catch(() => []);
  return found ?? null;
}
