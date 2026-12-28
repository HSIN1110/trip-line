// Building blocks every screen shares: elements, icons, messages, dialogs, and dates in words.
import * as core from './core.js';
import { linkify } from './formats.js';

export const $dialog = document.getElementById('dialog');
const $toast = document.getElementById('toast');

export function h(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key === 'style') node.style.cssText = value;
    else if (key in node) node[key] = value;
    else if (value !== null) node.setAttribute(key, value);
  }
  node.append(...children.filter((c) => c !== null));
  return node;
}

const CLOUD = '<path d="M7 18a4 4 0 0 1-.6-7.95 5.6 5.6 0 0 1 10.7-.5A4.25 4.25 0 0 1 17 18z"/>';
const HIGH_CLOUD = '<path d="M7 14.5a4 4 0 0 1-.6-7.95 5.6 5.6 0 0 1 10.7-.5A4.25 4.25 0 0 1 17 14.5z"/>';
const ICONS = {
  plan: '<circle cx="6" cy="5.5" r="2.5"/><circle cx="6" cy="18.5" r="2.5"/><path d="M6 8v8M12 5.5h8M12 18.5h8"/>',
  budget: '<rect x="3.5" y="5.5" width="17" height="13" rx="2.5"/><path d="M3.5 10h17M14 14.5h3"/>',
  ready: '<path d="M4 6.5l1.8 1.8L9 5M4 16.5l1.8 1.8L9 15M13 7h7M13 17h7"/>',
  景點: '<path d="M3 19l6.5-11 4.2 6.8L15.5 12 21 19z"/><circle cx="17" cy="6.5" r="1.8"/>',
  餐飲: '<path d="M4 12h16a8 8 0 0 1-4.5 7.2h-7A8 8 0 0 1 4 12zM12 9l7.5-4.5M8.5 9L12 3.5"/>',
  住宿: '<path d="M3 19V6M3 16h18M21 19v-5a3 3 0 0 0-3-3h-7v5"/><circle cx="7" cy="12" r="1.8"/>',
  交通: '<rect x="5.5" y="3.5" width="13" height="13.5" rx="3"/><path d="M5.5 10.5h13M9 13.8h.01M15 13.8h.01M8.5 17l-2 3.5M15.5 17l2 3.5"/>',
  購物: '<path d="M5.5 8h13l1 12h-15zM9 8V7a3 3 0 0 1 6 0v1"/>',
  locate: '<circle cx="12" cy="12" r="6.5"/><circle cx="12" cy="12" r="1.5"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3"/>',
  expand: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
  shrink: '<path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/>',
  grip: '<path d="M5 8h14M5 12h14M5 16h14"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  walk: '<circle cx="13" cy="4.3" r="1.8"/><path d="M8.5 21l3-6.2-2.3-2.6 1.6-4.7 3.4.6 1.9 3 3.1 1M11.5 14.8l3 1.7.9 4.5M10.8 7.5L7.5 9l-.9 3.4"/>',
  bike: '<circle cx="6" cy="16.5" r="3.6"/><circle cx="18" cy="16.5" r="3.6"/><path d="M6 16.5l3.8-6.8h5l3.2 6.8M9.8 9.7l3.6 6.8M8.3 6.8h2.6M14.8 9.7l-1.1-3h2.6"/>',
  car: '<path d="M3.5 16.5v-4l2.3-5.7h12.4l2.3 5.7v4zM3.5 12.5h17M6.5 16.5V19M17.5 16.5V19M7.3 14.5h.01M16.7 14.5h.01"/>',
  star: '<path d="M12 3.6l2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z"/>',
  list: '<path d="M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01"/>',
  map: '<path d="M3.5 6.7l5.5-2.2 6 2.2 5.5-2.2v12.8L15 19.5l-6-2.2-5.5 2.2zM9 4.5v12.8M15 6.7v12.8"/>',
  now: '<path d="M12 21.2s6.8-6.3 6.8-11.6a6.8 6.8 0 0 0-13.6 0c0 5.3 6.8 11.6 6.8 11.6z"/><circle cx="12" cy="9.6" r="2.4"/>',
  back: '<path d="M14.5 5l-7 7 7 7"/>',
  next: '<path d="M9.5 5l7 7-7 7"/>',
  down: '<path d="M5 9l7 7 7-7"/>',
  up: '<path d="M5 15l7-7 7 7"/>',
  dots: '<path d="M5.5 12h.01M12 12h.01M18.5 12h.01" stroke-width="3.4"/>',
  alert: '<path d="M12 4l9 16H3zM12 10v4.6M12 17.4h.01"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5.2l3.4 2"/>',
  mic: '<path d="M9 5.2a3 3 0 0 1 6 0v6.6a3 3 0 0 1-6 0zM5.2 11v.8a6.8 6.8 0 0 0 13.6 0V11M12 18.6V22M8.8 22h6.4"/>',
  find: '<circle cx="10.4" cy="10.4" r="6.4"/><path d="M15.2 15.2l5.6 5.6"/>',
  camera: '<path d="M3.5 8h4L9 5.5h6L16.5 8h4v11h-17z"/><circle cx="12" cy="13.2" r="3.3"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  share: '<path d="M12 15.5V4M7.8 8L12 3.8 16.2 8M5 12.5v8h14v-8"/>',
  shorter: '<path d="M4 7h9a4 4 0 0 1 0 8H8M11 12l-3.2 3L11 18M17 7h3"/>',
  sun: '<circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.5 1.5M17.2 17.2l1.5 1.5M5.3 18.7l1.5-1.5M17.2 6.8l1.5-1.5"/>',
  partly: `<g transform="translate(0 2.5)">${CLOUD}</g><path d="M13 3.5V2M18.3 5.7l1-1M20.5 11H22M10.2 6.8a4 4 0 0 1 7.6 2.5"/>`,
  cloud: CLOUD,
  fog: `${HIGH_CLOUD}<path d="M5 18h14M8 21h8"/>`,
  rain: `${HIGH_CLOUD}<path d="M8.5 17.5l-1 3M12.5 17.5l-1 3M16.5 17.5l-1 3"/>`,
  snow: `${HIGH_CLOUD}<path d="M8 18h.01M12 20.5h.01M16 18h.01"/>`,
  thunder: `${HIGH_CLOUD}<path d="M13 15.5l-3 3.5h3.5l-2 3"/>`,
};
ICONS.transit = ICONS.交通;
export function icon(name) {
  const box = document.createElement('template');
  box.innerHTML = `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>`;
  return box.content.firstChild;
}

let toastTimer;
export function hideToast() {
  clearTimeout(toastTimer);
  $toast.replaceChildren();
}
// An open dialog covers the whole page, so what is said meanwhile has to stand inside it to be seen and tapped.
function toFront() {
  const place = $dialog.open ? $dialog : document.body;
  if ($toast.parentNode !== place) place.append($toast);
}
// Without a time it stays until something replaces it.
export function toast(message, action = null, ms = action ? 7000 : 4000) {
  hideToast();
  toFront();
  $toast.append(h('span', {}, message), ...(action ? [h('button', { type: 'button', onclick: () => { hideToast(); action.run(); } }, action.label)] : []));
  if (ms) toastTimer = setTimeout(hideToast, ms);
}
export const toastShown = () => $toast.hasChildNodes();
// Said once nothing else is being said, so that an offer to undo is not cut short.
export function toastNext(message) {
  setTimeout(() => { if (toastShown()) setTimeout(toastNext, 1000, message); else toast(message, null, 12000); });
}

export const LINES = ['#b3273e', '#2563a8', '#23745a', '#95590d', '#67489c', '#1b7280', '#8c4f3a'];
export const colorAt = (index) => LINES[index % LINES.length];
export const dayColor = (trip, date) => colorAt(core.tripDays(trip).indexOf(date));
export const dateRange = (trip) => `${core.daySpan(trip, trip.startDate.replaceAll('-', '/'))}，共\u00a0${core.tripDays(trip).length}\u00a0天`;
export const dayLabel = (date) => `${core.shortDate(date)}（${core.weekday(date)}）`;

const two = (n) => String(n).padStart(2, '0');
export function today() {
  const now = new Date();
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
}
export function clock() {
  const now = new Date();
  return `${two(now.getHours())}:${two(now.getMinutes())}`;
}
export const openingDay = (trip) => (core.tripPhase(trip, today()).phase === 'during' ? today() : trip.startDate);
export function phaseText(trip) {
  const { phase, days } = core.tripPhase(trip, today());
  if (phase === 'during') return `旅途中，第 ${days} 天`;
  if (phase === 'after') return '已結束';
  return days === 1 ? '明天出發' : `還有 ${days} 天出發`;
}

export const onPhone = () => matchMedia('(pointer: coarse)').matches;
export const installed = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
export const onIPhone = () => onPhone() && /iPhone|iPad|Macintosh/.test(navigator.userAgent);
export const AMOUNT_HELP = '請只填數字，例如 15000。台幣、日圓、韓元不能有小數。';
export const outside = (href, props, ...children) => h('a', { href, target: '_blank', rel: 'noopener noreferrer', ...props }, ...children);

export const linked = (text) => linkify(text).map((part) => {
  if (!part.href) return part;
  return part.href.startsWith('tel:') ? h('a', { href: part.href }, part.text) : outside(part.href, {}, part.text);
});

export const field = (label, name, value, props = {}) => h('label', {}, label, h('input', { name, value, ...props }));
// Short enough to stay readable in half the width of a phone.
export const dayOptions = (trip) => core.tripDays(trip).map((d, i) => [d, `第 ${i + 1} 天 ${core.shortDate(d)} ${core.weekday(d)}`]);
export const select = (label, name, value, options) => h('label', {}, label, h('select', { name }, ...options.map(([v, text]) => h('option', { value: v, selected: v === value }, text))));
// Few choices are quicker to tap than to pick from a menu.
export const chips = (label, name, options, chosen, type = 'radio') => h('fieldset', { className: options[0][2] ? 'chips marked' : 'chips' }, h('legend', {}, label),
  ...options.map(([value, text, mark]) => h('label', {}, h('input', { type, name, value, checked: chosen.includes(value) }), h('span', {}, mark ? icon(mark) : null, text))));

// Redrawing replaces the control that was just used, which would send keyboards and screen readers back to the top.
export function refocus(id) {
  const same = document.getElementById(id);
  const top = scrollY;
  // The first and the last stop have one arrow switched off; the other one is beside it.
  (same?.disabled ? same.parentElement.querySelector(':enabled') : same ?? document.querySelector('h1'))?.focus({ preventScroll: true });
  if (scrollY !== top) scrollTo(0, top); // Android ignores preventScroll.
}

let opener = '';
// What to do when the open form is left without a word: saving and cancelling take it back first.
let onLeaving = null;
$dialog.addEventListener('close', () => {
  toFront();
  if ($dialog.open) return; // The news of an earlier one, while the next is already open.
  const leave = onLeaving;
  onLeaving = null;
  if (!document.getElementById('app').contains(document.activeElement)) refocus(opener);
  leave?.();
});

// When the open sheet or form got what it shows now, on the clock of events.
export let shownAt = 0;
function show(title, kind, ...content) {
  shownAt = performance.now();
  if (!$dialog.open) opener = document.activeElement.id;
  $dialog.setAttribute('aria-label', title);
  $dialog.className = kind;
  // Only on sheets: VoiceOver cannot open the date fields inside an element that answers taps itself.
  $dialog.onclick = kind === 'sheet' ? closeBeside : null;
  covered = null;
  $dialog.replaceChildren(...content, ...($toast.parentNode === $dialog ? [$toast] : []));
  // Moving from one sheet to the next keeps the dialog open, so nothing slips in between.
  if (!$dialog.open) $dialog.showModal();
  else $dialog.querySelector('[autofocus]')?.focus();
  $dialog.scrollTop = 0;
}

// Without this the first field takes the focus, and the phone's keyboard covers a form nobody has read yet.
const heading = (title, focus = true) => h('h2', focus ? { tabIndex: -1, autofocus: true } : {}, title);

export function openSheet(title, body, close = '關閉') {
  show(title, 'sheet', heading(title), ...body.filter(Boolean), h('div', { className: 'actions' }, h('button', { type: 'button', className: 'quiet', onclick: () => $dialog.close() }, close)));
}

export const menu = (...items) => h('ul', { className: 'menu' }, ...items.filter(Boolean).map(([label, detail, run]) => h('li', {}, h('button', { type: 'button', onclick: run }, h('strong', {}, label), detail ? h('span', {}, detail) : null))));

// `shown` runs every time the form appears, also when someone comes back to a half filled one.
const WAIT = '照片還在放進來，好了再按一次。';
export function openForm({ title, body, submit, save, remove, typing = false, shown }) {
  const error = h('p', { className: 'error', role: 'alert' });
  const finish = () => { onLeaving = null; $dialog.close(); };
  const done = (problem) => {
    error.textContent = problem ?? '';
    if (problem) error.scrollIntoView({ block: 'nearest' });
    else finish();
  };
  // The confirming tap must come after the button has visibly changed, so a double tap cannot delete.
  let armedAt = 0;
  const removeButton = remove && h('button', { type: 'button', className: 'quiet danger', 'aria-live': 'assertive', onclick: () => {
    if (armedAt) { if (Date.now() - armedAt > 600) done(remove.run()); return; }
    armedAt = Date.now();
    removeButton.textContent = remove.confirm;
  } }, '刪除');
  const form = h('form', { noValidate: true, onsubmit: (event) => {
    event.preventDefault();
    // Saved now, the photos that are still being made smaller would be lost.
    if (form.querySelector('[data-busy]')) { done(WAIT); return; }
    const data = new FormData(event.target);
    done(save(Object.fromEntries(data), data));
  } }, heading(title, !typing), ...body.filter(Boolean), error, h('div', { className: 'actions' },
    h('button', { className: 'primary' }, submit),
    h('button', { type: 'button', className: 'quiet', onclick: finish }, '取消'),
    removeButton ?? null));
  form.addEventListener('photos', () => { if (error.textContent === WAIT) error.textContent = ''; });
  // The phone's back button closes a form without asking, so what was typed can be picked up again.
  const from = location.hash;
  const typed = () => JSON.stringify([...new FormData(form)]);
  const open = () => {
    show(title, 'form', form);
    shown?.();
    onLeaving = () => { if ($dialog.contains(form) && typed() !== blank) toast('剛才填的還沒儲存。', { label: '繼續填', run: back }, 20000); };
  };
  const back = () => {
    if (location.hash === from) { open(); return; }
    addEventListener('hashchange', open, { once: true });
    location.hash = from;
  };
  const blank = typed();
  open();
}

// A tap beside a sheet closes it. Forms stay, so a stray tap cannot lose what was typed. Something folded up makes the
// sheet shorter: a tap on what it covered until then was meant for the sheet, once. And right after opening it is the
// second half of a slow double click, on the button that is now beside the sheet.
let covered = null;
function closeBeside(event) {
  const now = $dialog.getBoundingClientRect();
  const on = ({ top, bottom, left, right }) => event.clientY >= top && event.clientY <= bottom && event.clientX >= left && event.clientX <= right;
  if (event.target !== $dialog || on(now)) { covered = now; return; }
  if (event.timeStamp - shownAt < 700) return;
  if (covered && on(covered)) covered = null;
  else $dialog.close();
}
