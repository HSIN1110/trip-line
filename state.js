// What this device has saved, and which screen is open.
import * as core from './core.js';
import { $dialog, hideToast, openingDay, toast, toastNext } from './ui.js';
import { loses, remember, store } from './vault.js';

const KEY = 'trip-line';
const DAMAGED = `${KEY}-damaged-`;

// The stored text this page last read or wrote; if storage differs, another tab changed it.
let storedText = null;
// Unreadable stored text stays in place until the first write, which sets it aside.
let unreadable = false;
let draw = () => {};
export let state = load();

function load() {
  unreadable = false;
  try {
    storedText = localStorage.getItem(KEY);
  } catch {
    setTimeout(() => toast('這個瀏覽器禁止儲存，改了也留不住。'));
    return core.emptyState();
  }
  if (storedText === null) return core.emptyState();
  try {
    return core.parseState(storedText);
  } catch {
    unreadable = true;
    setTimeout(() => toast('讀不到原本的資料，原檔還留在這台裝置。請匯入備份檔。'));
    return core.emptyState();
  }
}

// What is stored now. Behind an open dialog this page may not have caught up with another tab yet.
export function latest() {
  try {
    const text = localStorage.getItem(KEY);
    return text === null || text === storedText ? state : core.parseState(text);
  } catch { return state; }
}

export const onChange = (run) => { draw = run; };
export const redraw = () => draw();

function refresh() {
  hideToast(); // What it offers belongs to data that has just been replaced.
  state = load();
  draw();
}

const copies = () => Object.keys(localStorage).filter((key) => key.startsWith(DAMAGED)).sort()
  .map((key) => ({ savedAt: Number(key.slice(DAMAGED.length)), text: localStorage.getItem(key) }));
const setAside = (text) => copies().some((copy) => copy.text === text);
// What this app could not read, so that it can be saved and looked at elsewhere.
export function damagedData() {
  try { return unreadable && !setAside(storedText) ? [{ text: storedText }, ...copies()] : copies(); } catch { return []; }
}

// `why` names what is about to go or be replaced; the state before it is then kept as an old version.
export function commit(next, why = '') {
  const text = JSON.stringify(next);
  let pushedOut = 0;
  try {
    core.parseState(text);
  } catch (error) {
    return `沒有儲存。${error.message}`;
  }
  try {
    if (localStorage.getItem(KEY) !== storedText) {
      if (!$dialog.open) refresh();
      return '沒有儲存：另一個分頁剛改過資料。請先記下這裡的內容，取消後再改一次。';
    }
    if (unreadable && !setAside(storedText)) localStorage.setItem(`${DAMAGED}${Date.now()}`, storedText);
    unreadable = false;
    remember(storedText, why || loses(state, next));
    pushedOut = store(text);
  } catch {
    return '存不進這支手機：空間不足，或瀏覽器禁止儲存。';
  }
  storedText = text;
  state = next;
  hideToast(); // An offer to undo an older change no longer applies.
  draw();
  if (pushedOut) toastNext(`手機空間不夠，先清掉了回收筒裡最舊的 ${pushedOut} 趟。關掉行程線之前，還能到回收筒復原。`);
  return null;
}

export const withTrip = (trip) => ({ ...state, trips: state.trips.map((t) => (t.id === trip.id ? core.keepRides(t, trip) : t)) });
export const commitTrip = (trip) => commit(withTrip(trip));

// Saves, says what happened, and offers the way back. `undone` runs once it was taken.
export function commitUndoable(next, message, why = '', undone = () => {}) {
  const before = state;
  const error = commit(next, why);
  if (!error) toast(message, { label: '復原', run: () => { const problem = commit(before); if (problem) toast(problem); else undone(); } });
  return error;
}

export const newId = () => Array.from(crypto.getRandomValues(new Uint32Array(4)), (n) => n.toString(36)).join('');

// Another tab may have changed the data while a dialog was open here.
function sync() {
  try { if (localStorage.getItem(KEY) !== storedText) refresh(); } catch { /* load() already said storage is blocked */ }
}
$dialog.addEventListener('close', () => { if (!$dialog.open) sync(); });
addEventListener('storage', () => { if (!$dialog.open) sync(); });

const TABS = ['plan', 'budget', 'ready'];
export function route() {
  const [, id, date, tab] = location.hash.split('/');
  const trip = state.trips.find((t) => t.id === id);
  if (!trip) return null;
  return { trip, ideas: date === 'ideas', date: core.tripDays(trip).includes(date) ? date : openingDay(trip), tab: TABS.includes(tab) ? tab : 'plan' };
}

// Days and tabs replace each other, so the phone's back button leads from a trip straight to the list.
export function go(trip, date, tab) {
  const url = `#/${trip.id}/${date}/${tab}`;
  if (route()) history.replaceState(history.state, '', url);
  else history.pushState({ fromList: true }, '', url);
  draw();
}
export function goHome() {
  if (history.state?.fromList) { history.back(); return; }
  history.replaceState(null, '', location.pathname);
  draw();
}
