// Getting ready: what to pack or arrange, bookings to show at a counter, and whom to call.
import * as core from './core.js';
import { ASKS, bookingProblem, dialable, endDay, inOrder, likelyDates, nights, outsideTrip } from './bookings.js';
import { COUNTRIES, HELP_ABROAD } from './countries.js';
import { HOME } from './online.js';
import { GROUPS, REST, TEMPLATES, arrange, copiedItems, exactly, grouped, missing, pressing, templateItems, typedItem } from './packing.js';
import { commitTrip, commitUndoable, newId, redraw, state, withTrip } from './state.js';
import { chips, dayColor, dayLabel, field, h, icon, linked, openForm, openSheet, outside, phaseText, toast, today } from './ui.js';

// One visit to this page: which part is open, and what was ticked off before it. Things keep their places until the next one.
let visit = {};
function startVisit(trip) {
  const { phase, days } = core.tripPhase(trip, today());
  const travelling = phase === 'during' && days > 1 && inOrder(trip.bookings ?? [], today()).ahead.length > 0;
  visit = { part: travelling ? 'bookings' : 'list', settled: new Set((trip.checklist ?? []).filter((item) => item.done).map((item) => item.id)) };
}
const folds = new Map();

export function readyView(trip) {
  // Every change draws the page again. While that happens the old page is still there, so without one this is a new visit.
  if (document.querySelector('.ready')?.dataset.trip !== trip.id) startVisit(trip);
  return h('main', { className: 'ready', 'data-trip': trip.id, 'data-part': visit.part },
    sign(trip), parts(), listPart(trip),
    h('div', { className: 'ready-side' }, bookingsPart(trip), contactsPart(trip), memoPart(trip)));
}

function save(trip, change, message) {
  const next = { ...trip, ...change };
  const error = message ? commitUndoable(withTrip(next), message) : commitTrip(next);
  if (error) { redraw(); toast(error); }
  return !error;
}

// The countdown looks like the leaves of an old station board, the line below it leads to the departure.
function sign(trip) {
  const items = trip.checklist ?? [];
  const open = items.filter((item) => !item.done);
  const [late, soon] = ['late', 'soon'].map((how) => open.filter((item) => pressing(item, trip, today()) === how).length);
  const due = late ? `${late} 項已過期${soon ? `，7 天內還有 ${soon} 項` : ''}` : soon ? `7 天內有 ${soon} 項要完成` : '';
  const words = phaseText(trip);
  const part = items.length ? 1 - open.length / items.length : 0;
  const track = h('i', { style: `width:${part * 100}%` });
  if (visit.shown !== undefined && visit.shown !== part && !matchMedia('(prefers-reduced-motion: reduce)').matches) track.animate([{ width: `${visit.shown * 100}%` }, { width: `${part * 100}%` }], { duration: 420, easing: 'cubic-bezier(.3, .7, .2, 1)' });
  visit.shown = part;
  return h('div', { className: 'ready-sign' },
    h('p', { className: 'ready-when' }, h('span', { className: 'sr' }, words),
      h('span', { 'aria-hidden': 'true' }, ...words.split(/(\d+)/).map((piece) => (/\d/.test(piece) ? h('span', { className: 'ready-leaves' }, ...[...piece].map((digit) => h('b', {}, digit))) : piece)))),
    items.length ? h('p', { className: 'ready-count' }, open.length ? `完成 ${items.length - open.length}／${items.length}` : '全部完成') : null,
    items.length ? h('div', { className: open.length ? 'ready-line' : 'ready-line ready-arrived', 'aria-hidden': 'true' }, track) : null,
    due ? h('p', { className: 'ready-due' }, icon(late ? 'alert' : 'clock'), due) : null);
}

const PARTS = { list: '清單', bookings: '訂位', help: '聯絡資訊' };
const parts = () => h('div', { className: 'looks ready-parts', role: 'group', 'aria-label': '準備的內容' }, ...Object.entries(PARTS).map(([part, label]) => h('button', {
  id: `ready-${part}`, 'aria-pressed': String(visit.part === part), onclick: () => { visit.part = part; redraw(); },
}, label)));

function fold(name, open, summary, ...content) {
  const node = h('details', { className: 'ready-fold', open: folds.get(name) ?? open }, h('summary', { id: `fold-${name}` }, ...summary), ...content);
  node.addEventListener('toggle', () => folds.set(name, node.open));
  return node;
}

// ---- What to pack and arrange
const named = ({ text, count }) => (count ? `${text} ×${count}` : text);
const byDate = (date) => (date === today() ? '今天到期' : `${core.shortDate(date)} 前`);

function listPart(trip) {
  const { groups, finished } = arrange(trip, today(), visit.settled);
  const list = (items) => h('ul', { className: 'ready-items' }, ...items.map((item) => row(trip, item)));
  const left = (items) => items.filter((item) => !item.done).length;
  // Lists from before there were groups need no heading over the only one.
  const plain = groups.length === 1 && groups[0].name === REST;
  return h('section', { className: 'ready-list' },
    h('h2', {}, '行李和待辦'), addForm(trip),
    ...groups.map(({ name, items }) => (plain ? list(items) : fold(`${trip.id}-${name}`, true, [name, h('small', {}, left(items) ? `${left(items)} 項` : '完成')], list(items)))),
    finished.length ? fold(`${trip.id}-finished`, false, [`已完成 ${finished.length} 項`], list(finished)) : null,
    waysToFill(trip));
}

function row(trip, item) {
  const { done, ...rest } = item;
  const late = !done && pressing(item, trip, today()) === 'late';
  const tick = () => save(trip, { checklist: trip.checklist.map((other) => (other === item ? { ...rest, ...(!done && { done: true }) } : other)) });
  return h('li', { className: done ? 'ready-done' : '' },
    h('label', {}, h('input', { id: `item-${item.id}`, type: 'checkbox', checked: done === true, onchange: tick }), h('span', { className: 'sr' }, named(item))),
    h('button', { id: `edit-${item.id}`, 'aria-haspopup': 'dialog', onclick: () => editItem(trip, item) },
      h('span', {}, item.text, item.count ? h('b', {}, ` ×${item.count}`) : null),
      item.due ? h('small', { className: late ? 'ready-late' : '' }, late ? `${byDate(item.due)}，已過期` : byDate(item.due)) : null));
}

function addForm(trip) {
  const add = (event) => {
    event.preventDefault();
    const input = event.target.elements.namedItem('item');
    const line = input.value;
    if (!line.trim()) return;
    input.value = '';
    input.focus(); // Also after a tap on the button, so the next thing can be typed right away.
    const item = { id: newId(), ...typedItem(line) };
    if (!save(trip, { checklist: [...(trip.checklist ?? []), item] })) { document.getElementById('add-item').value = line; return; }
    // Said a moment later: screen readers miss what is already there when a part of the page appears.
    const said = document.querySelector('.ready-said');
    setTimeout(() => { said.textContent = `已加到「${item.group ?? REST}」：${named(item)}`; }, 60);
  };
  return h('form', { className: 'ready-add', noValidate: true, onsubmit: add },
    h('input', { id: 'add-item', name: 'item', 'aria-label': '新增一項', placeholder: '例如：襪子 3雙', maxLength: 100, enterKeyHint: 'done', autocomplete: 'off' }),
    h('button', { className: 'primary' }, '加入'), h('p', { className: 'ready-said', role: 'status' }));
}

const otherLists = (trip) => core.orderTrips(state.trips, today()).filter((other) => other.id !== trip.id && other.checklist?.length);

function waysToFill(trip) {
  const copy = otherLists(trip).length ? h('button', { id: 'copy-list', className: 'soft', onclick: () => copyList(trip) }, '從別趟旅程複製') : null;
  if (trip.checklist?.length) return h('div', { className: 'softs' }, h('button', { id: 'template', className: 'soft', onclick: () => useTemplate(trip) }, '套用範本'), copy);
  return h('div', { className: 'ready-start' }, h('p', {}, '從範本開始比較快，加進來之後都能改：'),
    h('div', { className: 'softs' }, ...TEMPLATES.map(({ name }) => h('button', { id: `template-${name}`, className: 'soft', onclick: () => useTemplate(trip, name) }, name))),
    copy && h('div', { className: 'softs' }, copy));
}

function useTemplate(trip, name = trip.currency !== HOME || (trip.place?.country ?? 'TW') !== 'TW' ? '國外' : '國內') {
  pickItems(trip, { title: '套用範本', label: '可以選好幾個', options: TEMPLATES.map((template) => [template.name, template.name]), chosen: [name], type: 'checkbox', from: (names) => templateItems(names, trip, today()) });
}
function copyList(trip) {
  const others = otherLists(trip);
  pickItems(trip, { title: '從別趟旅程複製', label: '哪一趟旅程', options: others.map((other) => [other.id, other.name]), chosen: [others[0].id], type: 'radio', key: exactly, from: ([id]) => copiedItems(others.find((other) => other.id === id)) });
}

// Shows what would be added, so that anything not needed can be left out before it is on the list.
function pickItems(trip, { title, label, options, chosen, type, key, from }) {
  let items = [];
  const without = new Set();
  const choice = chips(label, 'from', options, chosen, type);
  const preview = h('div', { className: 'ready-preview' });
  const wanted = () => [...preview.querySelectorAll(':checked')].map((input) => items[input.value]);
  const submit = () => (wanted().length ? `加入 ${wanted().length} 項` : '加入');
  const relabel = () => { const button = preview.closest('form')?.querySelector('.primary'); if (button) button.textContent = submit(); };
  const draw = () => {
    items = missing(from([...choice.querySelectorAll(':checked')].map((input) => input.value)), trip.checklist ?? [], key);
    const option = (item) => [String(items.indexOf(item)), item.due ? `${named(item)}，${byDate(item.due)}` : named(item)];
    preview.replaceChildren(h('p', {}, items.length ? '會加入這些，不需要的點一下拿掉：' : '沒有新的項目，選的都已經在清單上了。'),
      ...grouped(items).map((group) => chips(group.name, 'add', group.items.map(option), group.items.filter((item) => !without.has(exactly(item))).map((item) => option(item)[0]), 'checkbox')));
    relabel();
  };
  choice.addEventListener('change', draw);
  preview.addEventListener('change', ({ target }) => { without[target.checked ? 'delete' : 'add'](exactly(items[target.value])); relabel(); });
  draw();
  openForm({
    title, submit: submit(), body: [choice, preview],
    save() {
      const added = wanted().map((item) => ({ id: newId(), ...item }));
      if (!added.length) return items.length ? '先選要加入的項目。' : '選的都已經在清單上了。';
      return commitUndoable(withTrip({ ...trip, checklist: [...(trip.checklist ?? []), ...added] }), `已加入 ${added.length} 項`);
    },
  });
}

function editItem(trip, item) {
  const names = [...new Set([...GROUPS.slice(0, -1), ...grouped(trip.checklist).map((group) => group.name), REST])];
  openForm({
    title: '編輯項目', submit: '儲存',
    body: [
      field('項目', 'text', item.text, { maxLength: 100, autocomplete: 'off' }),
      h('div', { className: 'pair' }, field('數量', 'count', String(item.count ?? 1), { inputMode: 'numeric', maxLength: 3, autocomplete: 'off' }), field('最晚哪天（可不填）', 'due', item.due ?? '', { type: 'date', max: '9999-12-31' })),
      chips('分類', 'group', names.map((name) => [name, name]), [item.group ?? REST]),
      field('或自己取一個分類', 'own', '', { maxLength: 12, placeholder: '例如：攝影器材', autocomplete: 'off' }),
    ],
    save(data) {
      const text = data.text.trim();
      const count = Number(data.count.normalize('NFKC').trim() || 1);
      const group = data.own.trim() || data.group;
      if (!text) return '請填項目名稱。';
      if (!Number.isInteger(count) || count < 1 || count > 999) return '數量請填 1 到 999。';
      const next = { id: item.id, text, ...(item.done && { done: true }), ...(group !== REST && { group }), ...(count > 1 && { count }), ...(data.due && { due: data.due }) };
      return commitTrip({ ...trip, checklist: trip.checklist.map((other) => (other === item ? next : other)) });
    },
    remove: { confirm: '確定刪除這一項', run: () => commitUndoable(withTrip({ ...trip, checklist: trip.checklist.filter((other) => other !== item) }), `已刪除「${item.text}」`) },
  });
}

// ---- Bookings, drawn as tickets
const MARKS = {
  航班: '<path d="M12 2.8c1 0 1.7 1.3 1.7 2.8v4l7 4.2v2.1l-7-2.1v4.1l2.3 1.7v1.6l-4-1-4 1v-1.6l2.3-1.7v-4.1l-7 2.1v-2.1l7-4.2v-4c0-1.5.7-2.8 1.7-2.8z"/>',
  票券: '<path d="M3.5 7h17v3.2a1.9 1.9 0 0 0 0 3.6V17h-17v-3.2a1.9 1.9 0 0 0 0-3.6zM14.5 7.5v1M14.5 11.5v1M14.5 15.5v1"/>',
  其他: '<path d="M6 3.5h12v17l-3-1.8-3 1.8-3-1.8-3 1.8zM9.3 8.5h5.4M9.3 12.5h5.4"/>',
};
const LIKE = { 火車: '交通', 住宿: '住宿', 租車: 'car', 餐廳: '餐飲' };
function mark(kind) {
  const drawing = icon(LIKE[kind] ?? 'check');
  if (MARKS[kind]) drawing.innerHTML = MARKS[kind];
  return drawing;
}

function bookingsPart(trip) {
  const { ahead, past } = inOrder(trip.bookings ?? [], today());
  const tickets = (list) => h('ul', { className: 'ready-tickets' }, ...list.map((booking) => ticket(trip, booking)));
  return h('section', { className: 'ready-bookings' }, h('h2', {}, '訂位資訊'),
    ahead.length + past.length ? null : h('p', { className: 'ready-hint' }, '把航班、住宿、票券的代號放這裡，到櫃檯打開就能出示，沒有網路也看得到。'),
    ahead.length ? tickets(ahead) : null,
    past.length ? fold(`${trip.id}-past`, !ahead.length, [`過去的 ${past.length} 筆`], tickets(past)) : null,
    h('p', { className: 'ready-hint' }, trip.bookings?.length ? '再加一筆：' : '要加哪一種？'),
    h('div', { className: 'softs' }, ...core.BOOKINGS.map((kind) => h('button', { id: `add-${kind}`, className: 'soft', onclick: () => editBooking(trip, { kind }) }, mark(kind), kind))));
}

const mapOf = (place) => `https://www.google.com/maps/search/?${new URLSearchParams({ api: '1', query: place })}`;

function ticket(trip, booking) {
  const { id, kind, title, code, date, time, endDate, endTime, from, to, phone, url, note } = booking;
  const asks = ASKS[kind];
  const day = core.tripDays(trip).indexOf(date) + 1;
  const call = phone && dialable(phone);
  const over = asks.form === 'way' ? nights({ date, endDate: endDay(booking) }) : 0;
  const later = over ? h('small', {}, ` ${over > 0 ? '+' : '−'}${Math.abs(over)} 天`) : null;
  const end = (name, clock, extra, ...lines) => h('div', {}, name ? h('small', {}, name) : null, clock ? h('time', {}, clock) : null, extra, ...lines.filter(Boolean).map((line) => h('span', {}, line)));
  const [start, finish] = {
    way: [end(null, time, null, from), endTime || to || later ? end(null, endTime ?? '', later, to) : null],
    stay: [end(asks.start, time, null, date && dayLabel(date), from), endDate || endTime ? end(asks.end, endTime, null, endDate && dayLabel(endDate), asks.from && to) : null],
    once: [time ? end(null, time, null) : null, null],
  }[asks.form];
  const address = asks.from ? null : to;
  const off = outsideTrip(booking, trip);
  const maps = asks.form === 'way' ? [] : asks.from ? [['取車地點', from], ['還車地點', to !== from && to]] : [['看地圖', to || (['住宿', '餐廳'].includes(kind) && title)]];
  const links = [
    call && h('a', { className: 'soft', href: `tel:${call}` }, '打電話'),
    ...maps.filter(([, place]) => place).map(([label, place]) => outside(mapOf(place), { className: 'soft' }, label)),
    url && outside(url, { className: 'soft' }, '開網頁'),
  ].filter(Boolean);
  return h('li', { className: 'ready-ticket', style: `--line:${day ? dayColor(trip, date) : 'var(--coach)'}` },
    h('p', { className: 'ready-kind' }, mark(kind), h('b', {}, kind), h('span', {}, [day ? `第 ${day} 天` : '', date ? dayLabel(date) : '沒填日期'].join(' '))),
    h('div', { className: 'ready-trip' },
      h('h3', {}, title),
      start || finish ? h('div', { className: finish ? 'ready-way' : 'ready-way ready-once' }, start, finish && h('i', {}, kind === '住宿' && nights(booking) > 0 ? h('b', {}, `${nights(booking)} 晚`) : null), finish) : null,
      address ? h('p', {}, address) : null,
      off ? h('p', { className: 'warning' }, icon('alert'), `${off === 'endDate' ? `${asks.end ?? '結束'}的` : ''}日期不在這趟旅程裡（${core.daySpan(trip)}）。`) : null),
    h('div', { className: 'ready-stub' },
      code ? h('p', { className: 'ready-code' }, h('small', {}, asks.code), h('strong', {}, code)) : null,
      code ? h('button', { id: `copy-${id}`, className: 'soft', 'aria-label': `複製${asks.code} ${code}`, onclick: () => copy(code) }, '複製') : null,
      phone && !call ? h('p', { className: 'note' }, `電話：${phone}`) : null,
      note ? h('p', { className: 'note' }, ...linked(note)) : null,
      h('div', { className: 'softs' }, ...links, h('button', { id: `booking-${id}`, className: 'quiet', 'aria-label': `編輯 ${title}`, onclick: () => editBooking(trip, booking) }, '編輯'))));
}

async function copy(text) {
  try {
    await navigator.clipboard.writeText(text);
    toast(`已複製 ${text}`);
  } catch {
    const box = h('input', { value: text, readOnly: true, 'aria-label': '要複製的代號', onfocus: () => box.select() });
    openSheet('複製這個代號', [h('p', {}, '這個瀏覽器不能自動複製，請長按選取後複製。'), box]);
  }
}

function editBooking(trip, booking) {
  const { kind, id } = booking;
  const asks = ASKS[kind];
  const start = id ? booking : { ...booking, ...likelyDates(kind, trip, today()) };
  const text = (label, name, props) => field(label, name, start[name] ?? '', { maxLength: 100, autocomplete: 'off', ...props });
  const day = (label, name) => text(label, name, { type: 'date', max: '9999-12-31' });
  const pair = (...fields) => h('div', { className: 'pair' }, ...fields);
  const stay = asks.form === 'stay';
  openForm({
    title: `${id ? '編輯' : '新增'}${kind === '其他' ? '訂位' : kind}`, submit: id ? '儲存' : `新增${kind === '其他' ? '訂位' : kind}`, typing: !id,
    body: [
      text(asks.title, 'title', { placeholder: asks.example ? `例如：${asks.example}` : '', ...(!id && { autofocus: true }) }),
      text(asks.code, 'code', { spellcheck: false, autocapitalize: 'characters', placeholder: '可不填' }),
      pair(day(stay ? `${asks.start}日期` : '日期', 'date'), text(asks.start ? `${asks.start}時間` : '時間', 'time', { type: 'time' })),
      asks.end ? pair(stay || asks.nextDay ? day(asks.nextDay ? '抵達日期（可不填）' : `${asks.end}日期`, 'endDate') : null, text(`${asks.end}時間`, 'endTime', { type: 'time' })) : null,
      asks.from ? pair(text(asks.from, 'from'), text(asks.to, 'to')) : text(asks.to, 'to', { maxLength: 200 }),
      asks.phone ? text('電話', 'phone', { type: 'tel', maxLength: 40 }) : null,
      h('label', {}, '備註', h('textarea', { name: 'note', value: start.note ?? '', rows: 2, maxLength: 1000, placeholder: { way: '座位、航廈或月台、行李重量', stay: '早餐、停車、要帶的證件', once: '人數、座位、入場時間' }[asks.form] })),
      text('網址', 'url', { type: 'url', inputMode: 'url', maxLength: 500, placeholder: '訂單或報到的網頁' }),
    ],
    save(data) {
      const filled = Object.fromEntries(Object.entries(data).map(([key, value]) => [key, value.trim()]).filter(([, value]) => value));
      if (filled.url && !/^https?:/i.test(filled.url)) filled.url = `https://${filled.url}`;
      for (const key of ['time', 'endTime']) if (filled[key]) filled[key] = filled[key].slice(0, 5);
      const problem = bookingProblem({ kind, ...filled });
      if (problem) return problem;
      // Whatever this form does not ask about stays as it was.
      const kept = Object.fromEntries(Object.entries(booking).filter(([key]) => !(key in data)));
      const next = { ...kept, id: id ?? newId(), ...filled };
      const bookings = trip.bookings ?? [];
      return commitTrip({ ...trip, bookings: id ? bookings.map((other) => (other === booking ? next : other)) : [...bookings, next] });
    },
    remove: id && { confirm: `確定刪除這筆${kind === '其他' ? '訂位' : kind}`, run: () => commitUndoable(withTrip({ ...trip, bookings: trip.bookings.filter((other) => other !== booking) }), `已刪除「${booking.title}」`) },
  });
}

// ---- Whom to call, and what else to look up on the way
// Without a destination the stops may tell the country.
const countryOf = (trip) => trip.place?.country ?? trip.stops.find((stop) => COUNTRIES[stop.country])?.country;
export function emergencyNumbers(trip) {
  const country = COUNTRIES[countryOf(trip)];
  const numbers = new Map();
  for (const [what, number] of [['警察', country?.police], ['救護車', country?.ambulance], ['火警', country?.fire]]) if (dialable(number ?? '')) numbers.set(number, [...(numbers.get(number) ?? []), what]);
  return numbers.size ? [h('div', { className: 'ready-numbers' }, h('p', {}, `${country.name}當地的電話，點了就能撥：`), ...[...numbers].map(([number, whats]) => h('a', { href: `tel:${dialable(number)}` }, h('b', {}, number), whats.join('、')))),
    country.note ? h('p', { className: 'ready-hint' }, country.note) : null] : [];
}
function contactsPart(trip) {
  const contacts = trip.contacts ?? [];
  const code = countryOf(trip);
  const line = ({ name, phone }, ...more) => {
    const number = dialable(phone);
    const words = [h('strong', {}, name), h('span', {}, phone)];
    return h('li', {}, number ? h('a', { href: `tel:${number}` }, ...words) : h('span', {}, ...words), ...more);
  };
  const help = code && code !== 'TW' ? HELP_ABROAD : [];
  return h('section', { className: 'ready-help' }, h('h2', {}, '緊急聯絡'),
    ...emergencyNumbers(trip),
    contacts.length + help.length ? h('ul', { className: 'ready-people' }, ...help.map((person) => line(person)),
      ...contacts.map((person) => line(person, h('button', { id: `contact-${person.id}`, className: 'quiet', 'aria-label': `編輯 ${person.name}`, onclick: () => editContact(trip, person) }, '編輯')))) : null,
    contacts.length ? null : h('p', { className: 'ready-hint' }, '家人、旅館、保險公司、信用卡掛失專線，先存起來，要用時點一下就能撥。'),
    h('div', { className: 'softs' }, h('button', { id: 'add-contact', className: 'soft', onclick: () => editContact(trip) }, icon('plus'), '新增聯絡人')));
}

function editContact(trip, person) {
  const contacts = trip.contacts ?? [];
  openForm({
    title: person ? '編輯聯絡人' : '新增聯絡人', submit: person ? '儲存' : '新增聯絡人', typing: !person,
    body: [
      field('名稱', 'name', person?.name ?? '', { maxLength: 40, placeholder: '例如：保險公司海外急難救助', autocomplete: 'off', ...(!person && { autofocus: true }) }),
      field('電話', 'phone', person?.phone ?? '', { type: 'tel', maxLength: 40, placeholder: '人在國外要撥的話，加上國碼 +886', autocomplete: 'off' }),
    ],
    save(data) {
      const [name, phone] = [data.name.trim(), data.phone.trim()];
      if (!name) return '請填名稱。';
      if (!dialable(phone)) return '請填電話號碼。';
      const next = { id: person?.id ?? newId(), name, phone };
      return commitTrip({ ...trip, contacts: person ? contacts.map((other) => (other === person ? next : other)) : [...contacts, next] });
    },
    remove: person && { confirm: '確定刪除這個聯絡人', run: () => commitUndoable(withTrip({ ...trip, contacts: contacts.filter((other) => other !== person) }), `已刪除「${person.name}」`) },
  });
}

const memoPart = (trip) => h('section', { className: 'memo ready-memo' }, h('h2', {}, '重要資訊'),
  trip.memo ? h('p', { className: 'note' }, ...linked(trip.memo)) : h('p', { className: 'ready-hint' }, '集合地點、門鎖密碼、停車位置都可以放這裡。沒有網路也看得到，電話點了就能撥。'),
  h('div', { className: 'softs' }, h('button', { id: 'memo', className: 'soft', onclick: () => editMemo(trip) }, trip.memo ? '編輯' : '填寫')));

function editMemo(trip) {
  openForm({
    title: '重要資訊', submit: '儲存', typing: true,
    body: [h('label', {}, '只存在這台裝置，分享時不會帶出去', h('textarea', { name: 'memo', value: trip.memo ?? '', rows: 9, maxLength: 5000, autofocus: true, placeholder: '集合：桃園二航 6 號櫃檯 06:30\n民宿大門密碼 1234，保險箱在玄關' }))],
    save({ memo }) {
      const { memo: _, ...rest } = trip;
      return commitTrip(memo.trim() ? { ...rest, memo: memo.trim() } : rest);
    },
  });
}
