// Puts the right screen on the page and keeps it there: drawing, links, the clock, new versions.
import * as core from './core.js';
import { readShared } from './formats.js';
import { homeView } from './home.js';
import { budgetView, editExpense } from './money.js';
import { editStop, planView, refreshSign, settlePlan } from './plan.js';
import { onPhotos } from './photos.js';
import { readyView } from './ready.js';
import { editTrip, openShared, tripMenu } from './share.js';
import { openTalk } from './talk.js';
import { applyTheme } from './themes.js';
import { go, goHome, onChange, redraw, route, state } from './state.js';
import { $dialog, dateRange, h, icon, menu, openSheet, openingDay, refocus, shownAt, toast, toastShown, today } from './ui.js';
import { tidyUp } from './vault.js';
import { offerNewer } from './vaultviews.js';

const $app = document.getElementById('app');

let shown = {};
function render() {
  const current = route();
  const view = current ? `${current.trip.id}/${current.tab}` : 'home';
  const top = shown.view === view ? scrollY : 0;
  const day = current?.ideas ? 'ideas' : current?.date;
  const listTop = shown.view === view && shown.day === day ? document.querySelector('.list')?.scrollTop ?? 0 : 0;
  const turned = shown.day !== day;
  shown = { view, day };
  document.title = current ? `${current.trip.name}｜行程線` : '行程線';
  applyTheme(current?.trip.theme);
  const scrolled = document.querySelector('.days')?.scrollLeft ?? 0;
  const focused = $app.contains(document.activeElement) ? document.activeElement.id : '';
  const halfTyped = document.getElementById('add-item')?.value;
  $app.replaceChildren(...(current ? tripView(current) : homeView()));
  if (current?.tab === 'plan') {
    settlePlan(current, scrolled);
    document.querySelector('.list').scrollTop = listTop;
  }
  // Swapping the page out briefly shortens it, which would leave it scrolled near the top.
  if (scrollY !== top) scrollTo(0, top);
  if (halfTyped && current?.tab === 'ready') document.getElementById('add-item').value = halfTyped;
  // Going back changes the day without pressing its button.
  if (focused) refocus(focused.startsWith('day-') && current && turned ? `day-${day}` : focused);
}

function tripView({ trip, date, ideas, tab }) {
  const tabButton = (name, label) => h('button', { id: `tab-${name}`, 'aria-current': tab === name ? 'page' : null, onclick: () => go(trip, ideas ? 'ideas' : date, name) }, icon(name), h('span', {}, label));
  const views = { plan: planView, budget: budgetView, ready: readyView };
  return [
    h('header', { className: 'bar' },
      h('button', { id: 'back', className: 'quiet', onclick: goHome }, '旅程'),
      h('div', { className: 'title' }, h('h1', { tabIndex: -1 }, trip.name), h('p', {}, dateRange(trip))),
      h('button', { id: 'more', className: 'quiet', 'aria-haspopup': 'dialog', onclick: () => tripMenu(trip) }, '更多'),
      h('nav', { className: 'tabs', 'aria-label': '旅程內容' }, tabButton('plan', '行程'), tabButton('budget', '預算'), tabButton('ready', '準備'),
        h('button', { id: 'tab-talk', 'aria-haspopup': 'dialog', onclick: () => openTalk(trip, ideas ? '' : date) }, icon('mic'), h('span', {}, '用講的')))),
    views[tab](trip, date, ideas),
  ];
}

// Links that open something: a shared trip, or the shortcuts on the app's icon.
function followLink() {
  const [, name, data] = location.hash.split('/');
  if (!['join', 'view', 'new', 'spend'].includes(name)) return;
  history.replaceState(null, '', location.pathname);
  redraw();
  if (name === 'join' || name === 'view') openShared(data ?? '', { onlyLook: name === 'view' });
  else if (name === 'new') editTrip();
  else withNextTrip((trip, date) => { go(trip, date, 'budget'); editExpense(trip, { date }); });
}
function withNextTrip(run) {
  const [trip] = core.orderTrips(state.trips, today());
  if (trip) run(trip, openingDay(trip));
  else toast('請先新增一趟旅程。');
}
// A place can be meant for any trip that is not over yet, so ask when there are several.
function withChosenTrip(run) {
  const open = core.orderTrips(state.trips, today()).filter((trip) => core.tripPhase(trip, today()).phase !== 'after');
  if (open.length < 2) withNextTrip(run);
  else openSheet('加到哪一趟旅程？', [menu(...open.map((trip) => [trip.name, dateRange(trip), () => run(trip, openingDay(trip))]))]);
}

// Another app handed over a place through the phone's share menu.
function takeShared() {
  const query = new URLSearchParams(location.search);
  const { name, note, ...spot } = readShared(Object.fromEntries(['title', 'text', 'url'].map((key) => [key, query.get(key) ?? ''])));
  if (!name && !note) return;
  history.replaceState(null, '', location.pathname);
  withChosenTrip((trip, date) => { go(trip, date, 'plan'); editStop(trip, { date, name, note, ...spot }, { seek: Boolean(name) && spot.lat === undefined }); });
}

// A file can go missing on the way: with a weak signal on the first visit, or when the browser stops the offline worker
// halfway. Loading everything once more mends that, but only once.
const AGAIN = 'trip-line-loaded-again';
try {
  if (globalThis.L && [...document.querySelectorAll('link[rel="stylesheet"]')].every((link) => link.sheet)) sessionStorage.removeItem(AGAIN);
  else if (!sessionStorage.getItem(AGAIN)) { sessionStorage.setItem(AGAIN, '1'); location.reload(); }
} catch { /* without a place to remember it, once could become forever */ }

onChange(render);
onPhotos(redraw);
addEventListener('hashchange', () => { if ($dialog.open) $dialog.close(); render(); followLink(); });

// Holding Enter repeats the press, which would confirm a delete or tick off the whole day.
addEventListener('keydown', (event) => { if (event.repeat && event.key === 'Enter' && event.target.tagName !== 'TEXTAREA') event.preventDefault(); });

// The second half of a double tap lands on whatever has just taken the first button's place. It is not meant for that.
let tapped = { at: -1000 };
addEventListener('click', (event) => {
  if (!event.detail) return; // pressed with a key
  const control = event.target.closest('button, a, label');
  const name = control?.getAttribute('aria-label') ?? control?.textContent;
  // What a menu opens can lie right under the finger, and choosing there changes the trip: slow double taps count too.
  const samePlace = event.timeStamp - tapped.at < (shownAt > tapped.at ? 700 : 400) && Math.hypot(event.clientX - tapped.x, event.clientY - tapped.y) < 30;
  if (samePlace && name !== tapped.name) { event.stopPropagation(); event.preventDefault(); return; }
  tapped = { at: event.timeStamp, x: event.clientX, y: event.clientY, name };
}, true);

// A phone keeps the app open for days, a computer overnight: catch up when it comes back to the front, or a day begins.
let lastDay = today();
function catchUp() {
  if (document.hidden || $dialog.open) return;
  const current = route();
  const [was, now] = [lastDay, today()];
  lastDay = now;
  // On the same day nothing is redrawn: something may be half typed.
  if (now === was) refreshSign();
  else if (current?.date === was && core.tripDays(current.trip).includes(now)) go(current.trip, now, current.tab);
  else redraw();
}
document.addEventListener('visibilitychange', catchUp);
setInterval(() => {
  if (document.hidden) return;
  if (today() === lastDay) refreshSign();
  else if (document.activeElement?.id !== 'add-item') catchUp(); // while one types, the new day can wait
  announce();
}, 20000);

// iPhones slide the keyboard over the page without telling the layout; this lifts the sheet above it. Some of them go on
// reporting a keyboard that has gone, so the report only counts while a field that needs one is in use.
const view = window.visualViewport;
let known = { width: view?.width, height: view?.height };
function liftSheet({ type }) {
  const typing = document.activeElement?.matches('dialog textarea, dialog input:not([type=date], [type=time], [type=radio], [type=checkbox])') && view.scale === 1;
  document.documentElement.style.setProperty('--keyboard', `${typing ? Math.max(0, Math.round(innerHeight - view.height - view.offsetTop)) : 0}px`);
  if (type !== 'resize') return;
  // When the keyboard comes or the phone is turned. When it goes, a form may just have said what is missing, and that has
  // to stay in sight.
  if (typing && (view.height < known.height || view.width !== known.width)) document.activeElement.scrollIntoView({ block: 'nearest' });
  known = { width: view.width, height: view.height };
}
if (view) {
  for (const name of ['resize', 'scroll']) view.addEventListener(name, liftSheet);
  for (const name of ['focusin', 'focusout', 'close']) $dialog.addEventListener(name, liftSheet);
}

const worker = navigator.serviceWorker;
let outdated = false;
// The new version is already in place; this page runs the old one until it reloads. Said again later if something else is
// being said, or a form is open.
function announce() {
  if (outdated && !$dialog.open && !toastShown()) toast('有新版本可以用了。', { label: '更新', run: () => location.reload() }, 0);
}
if (worker) {
  let controlled = Boolean(worker.controller);
  worker.addEventListener('controllerchange', () => { outdated = controlled; controlled = true; announce(); });
  // Without it the app still works, only not offline. Registering again also mends a first try that failed.
  worker.register('sw.js').catch(() => {});
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return;
    announce();
    worker.register('sw.js').then((registration) => registration.update()).catch(() => { /* offline */ });
  });
}
// Some browsers ask the user, which only makes sense once there is something to keep.
if (state.trips.length) navigator.storage?.persist?.();

render();
takeShared();
followLink();
offerNewer();
setTimeout(() => tidyUp(state), 5000);
