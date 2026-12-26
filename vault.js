// Keeping people's trips safe: the bin, old versions, backups, and a word when it is time for the next one.
import * as core from './core.js';
import { newId, step } from './db.js';
import { isPicture, photoData, photosIn, photosOf, tidyPhotos } from './photos.js';

const DAY = 86400000;
const two = (n) => String(n).padStart(2, '0');
export const dayOf = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`; };

// When something last happened, or how often. Losing one only costs a reminder.
const recall = (key) => { try { return Number(localStorage.getItem(key)) || 0; } catch { return 0; } };
const note = (key, value) => { try { localStorage.setItem(key, String(value)); } catch { /* no room */ } };

// ---- Deleted trips: in the same storage as the trips, so that both are written in one go.
const BIN = 'trip-line-bin';
const IN_BIN = 20;
const BIN_SIZE = 500000; // characters; phones allow 2.5 to 5 million in all
export const BIN_DAYS = 30;

let read = { text: null, list: [] }; // The home page asks at every redraw.
let unsaved = []; // What found no room is here for as long as the app stays open,
let pushedOut = []; // and so is what had to make way for a save.
const checkedTrips = (trips) => core.parseState(JSON.stringify({ schemaVersion: 1, trips })).trips;
// One damaged entry must not hide the others.
const parseEntry = (entry) => { try { return [{ at: Number(entry.at) || 0, trip: checkedTrips([entry.trip])[0] }]; } catch { return []; } };
const parseBin = (text) => { try { return JSON.parse(text).flatMap(parseEntry); } catch { return []; } };
function stored() {
  let text = null;
  try { text = localStorage.getItem(BIN); } catch { /* storage is blocked */ }
  if (text !== read.text) read = { text, list: text ? parseBin(text) : [] };
  return read.list;
}
// Leaves what is stored alone when there is no room for the new list.
function writeBin(list) {
  try {
    if (list.length) localStorage.setItem(BIN, JSON.stringify(list)); else localStorage.removeItem(BIN);
    return true;
  } catch { return false; }
}

// Puts a deleted trip in the bin; the oldest ones make way. False when it could only be kept until the app is closed.
export function binTrip(trip, now = Date.now()) {
  const others = (list) => list.filter((entry) => entry.trip.id !== trip.id);
  const rest = others(stored());
  unsaved = others(unsaved);
  pushedOut = others(pushedOut);
  const taken = new Set([...unsaved, ...rest, ...pushedOut].map((entry) => entry.at));
  let at = now;
  while (taken.has(at)) at += 1;
  let list = [{ at, trip }, ...rest].slice(0, IN_BIN);
  while (list.length > 1 && JSON.stringify(list).length > BIN_SIZE) list = list.slice(0, -1);
  for (; list.length; list = list.slice(0, -1)) if (writeBin(list)) return true;
  unsaved = [{ at, trip }, ...unsaved].slice(0, IN_BIN);
  return false;
}
// Newest first. What is too old is only hidden here and removed by tidyUp, so a wrong clock costs nothing.
export const binned = (now = Date.now()) => [...unsaved, ...stored(), ...pushedOut].filter(({ at }) => now - at < BIN_DAYS * DAY);
// Takes a trip out and returns it.
export function unbin(at) {
  const entry = [...unsaved, ...stored(), ...pushedOut].find((other) => other.at === at);
  const others = (list) => list.filter((other) => other !== entry);
  writeBin(others(stored()));
  unsaved = others(unsaved);
  pushedOut = others(pushedOut);
  return entry?.trip ?? null;
}
// Takes out what `seen` lists by its time, or everything: another tab may have put something in meanwhile.
export function emptyBin(seen = null) {
  const others = (list) => (seen ? list.filter((entry) => !seen.includes(entry.at)) : []);
  unsaved = others(unsaved);
  pushedOut = others(pushedOut);
  return writeBin(others(stored()));
}

// ---- Old versions, in the roomier storage. The newest state goes there with every save too: a browser that is killed can
// lose the last minute of localStorage (Chrome writes it to disk late), but not this. The next save takes its place,
// unless something is about to go or ten minutes are over; then it stays as an old version.
const TRIPS = 'trip-line';
const SAVES = 'trip-line-saves'; // How often this device has saved. Tells which of two states is newer, whatever the clock does.
const PAUSE = 600000;
const VERSIONS = 40;
const VERSIONS_SIZE = 12e6; // characters, all together
let newest = null; // { at, text } as this page last wrote it
let setAside = -Infinity; // when a version was last left to stay
let stamped = 0;
// A time of its own for every version. A clock set back by more than a moment is believed.
const stamp = () => { const now = Date.now(); stamped = now > stamped || stamped - now > 1000 ? now : stamped + 1; return stamped; };

// Called with the stored text before each change. With a reason (刪除「清水寺」) that state is always kept, without one the
// first in ten minutes. A save neither waits for this nor fails with it.
export function remember(text, reason = '') {
  const now = Date.now();
  if (!text || (!reason && now >= setAside && now - setAside < PAUSE)) return;
  setAside = now;
  const known = newest?.text === text ? newest.at : null;
  newest = null;
  if (reason || known === null) writeVersion({ at: stamp(), n: recall(SAVES), reason, text }, known);
}

// Saves the trips. Throws when there is no room or no permission; then what was stored before is still there, the bin
// included. Trips come first: when the storage is full, deleted ones make way, the oldest first. Returns how many did.
export function store(text) {
  const bin = stored();
  const { text: before } = read;
  let kept = bin;
  for (;;) {
    try { localStorage.setItem(TRIPS, text); break; } catch (error) {
      const fewer = kept.slice(0, -1);
      if (kept.length && writeBin(fewer)) { kept = fewer; continue; }
      if (kept.length && writeBin([])) { kept = []; continue; }
      // It was all for nothing, so the bin goes back. The room it had is still free.
      if (kept !== bin) try { localStorage.setItem(BIN, before); } catch { pushedOut = [...bin.slice(kept.length), ...pushedOut]; }
      throw error;
    }
  }
  const out = bin.slice(kept.length);
  pushedOut = [...out, ...pushedOut].slice(0, IN_BIN);
  note(SAVES, recall(SAVES) + 1);
  const last = newest;
  newest = { at: stamp(), text };
  writeVersion({ ...newest, n: recall(SAVES), reason: '' }, last?.at);
  return out.length;
}

async function writeVersion({ at, n, reason, text }, replaced = null) {
  const put = () => step('readwrite', ['versions', 'texts'], (versions, texts) => {
    if (replaced !== null) { versions.delete(replaced); texts.delete(replaced); }
    versions.put({ at, n, reason, size: text.length });
    texts.put(text, at);
    versions.transaction.commit(); // Sent off at once, so it is kept even when the app is closed now.
  });
  try {
    await put().catch(async (error) => {
      if (error.name !== 'QuotaExceededError') throw error;
      await thinOut(at, 5);
      await put();
    });
    if (replaced === null) await thinOut(at);
  } catch { /* This browser keeps no versions. The trips are saved all the same. */ }
}

async function thinOut(now, most = VERSIONS) {
  const gone = surplus((await step('readonly', ['versions'], (versions) => versions.getAll())).reverse(), now, most);
  if (gone.length) await step('readwrite', ['versions', 'texts'], (versions, texts) => { for (const at of gone) { versions.delete(at); texts.delete(at); } });
}

// Which versions to let go of, from a list with the newest first: those with neighbours close by for their age. So the
// last hour stays in detail and the last months in steps. The newest always stays.
export function surplus(list, now, most = VERSIONS, size = VERSIONS_SIZE) {
  const kept = [...list];
  const gone = [];
  const total = () => kept.reduce((sum, version) => sum + version.size, 0);
  while (kept.length > most || (kept.length > 3 && total() > size)) {
    const lonely = kept.map(({ at, reason }, i) => {
      const age = Math.max(PAUSE, now - at);
      return i ? (kept[i - 1].at - (kept[i + 1]?.at ?? at - age / 2)) / age * (reason ? 3 : 1) : Infinity;
    });
    gone.push(...kept.splice(lonely.indexOf(Math.min(...lonely)), 1));
  }
  return gone.map((version) => version.at);
}

const tripsIn = (text) => { try { return core.parseState(text).trips; } catch { return null; } };

// Newest first, without empty ones and those that are just what is there now. Fails when this browser keeps none.
export async function versions() {
  const [list, texts] = await step('readonly', ['versions', 'texts'], (known, all) => [known.getAll(), all.getAll()]);
  const now = localStorage.getItem(TRIPS);
  return list.flatMap(({ at, reason }, i) => {
    const trips = texts[i] === now ? null : tripsIn(texts[i]);
    return trips?.length ? [{ at, reason, trips: trips.length, stops: trips.reduce((sum, trip) => sum + trip.stops.length, 0) }] : [];
  }).reverse();
}
export const versionText = async (at) => await step('readonly', ['texts'], (texts) => texts.get(at)) ?? null;

// Once at the start: whether the last state written to the roomier storage never reached the main one, as happens when
// the browser is killed, or whether it is the only one that can still be read (`lost`). Resolves to { at, state, lost } or
// null. A newer state is offered once; after that it is one of the old versions.
export async function findNewer() {
  const list = await step('readonly', ['versions'], (known) => known.getAll());
  const [latest] = list.sort((a, b) => b.n - a.n || b.at - a.at);
  if (!latest) return null;
  const text = await versionText(latest.at);
  const here = localStorage.getItem(TRIPS);
  if (text === here) { newest ??= { at: latest.at, text }; return null; }
  const saves = recall(SAVES);
  if (latest.n > saves) note(SAVES, latest.n);
  const lost = !tripsIn(here);
  const trips = tripsIn(text);
  return trips?.length && (lost || (saves && latest.n > saves)) ? { at: latest.at, state: { schemaVersion: 1, trips }, lost } : null;
}

// What a change takes away, in a few words; empty when nothing goes. Compares only the trips that changed.
export function loses(before, next) {
  try {
    const after = new Map(next.trips.map((trip) => [trip.id, trip]));
    const gone = before.trips.filter((trip) => !after.has(trip.id));
    if (gone.length) return gone.length === 1 ? `刪除「${gone[0].name}」` : `刪除 ${gone.length} 趟旅程`;
    for (const trip of before.trips.filter((old) => after.get(old.id) !== old)) {
      const now = after.get(trip.id);
      const items = (from) => Object.values(from).filter(Array.isArray).flat().filter((item) => item?.id);
      const there = new Set(items(now).map((item) => item.id));
      const lost = items(trip).filter((item) => !there.has(item.id));
      if (lost.length > 1) return `刪除「${trip.name}」的 ${lost.length} 項`;
      if (lost.length) return `刪除「${lost[0].name || lost[0].title || lost[0].text || lost[0].note || lost[0].category || '還款'}」`;
      const photos = photosIn(now);
      if (photosIn(trip).some((id) => !photos.includes(id))) return `拿掉「${trip.name}」的照片`;
      // Notes, the diary: words that go without anything else going.
      if (JSON.stringify(trip).length - JSON.stringify(now).length > 100) return `刪掉「${trip.name}」的一段文字`;
    }
  } catch { /* A save must not fail over this. */ }
  return '';
}

// ---- Backups
const EXPORTED = 'trip-line-exported';
const EXPORTED_SAVES = 'trip-line-exported-saves';
const POSTPONED = 'trip-line-postponed';

// The text is a string, or a Blob once there are photos in it: together they can be larger than the memory a phone allows.
// `missing` counts photos that could not be read, `saves` tells which state it is: photos take a while, and another tab may
// save meanwhile. Every backup is read again at once, the way an import would: `fault` says in words why its trips would not
// come back, `good` counts the photos that would, `bad` those that would not. `progress` hears of each photo twice.
export async function makeBackup(state, { photos = true, progress = () => {} } = {}) {
  const name = `行程線備份-${dayOf(Date.now())}.json`;
  const saves = recall(SAVES);
  const plan = JSON.stringify({ schemaVersion: 1, trips: state.trips }, null, 2);
  const ids = photos ? photosIn(state.trips) : [];
  const parts = [];
  const marks = new Map();
  for (const [i, id] of ids.entries()) {
    const data = await photoData(id).catch(() => undefined);
    if (data === undefined) break; // This storage gives no answer; the trips do not wait for it.
    if (data) {
      parts.push(new Blob([`${parts.length ? ',' : ''}\n    ${JSON.stringify(id)}: ${JSON.stringify(data)}`]));
      marks.set(id, markOf(data));
    }
    progress(i + 1, false);
  }
  const text = parts.length ? new Blob([plan.slice(0, -2), ',\n  "photos": {', ...parts, '\n  }\n}\n']) : plan;
  const { good, fault } = await checkBackup(state, text, marks, (done) => progress(done, true));
  return { name, text, saves, missing: ids.length - parts.length, good, bad: parts.length - good, fault };
}

// A number that tells one text from another, to compare photos without holding on to them.
export function markOf(text) {
  let mark = text.length;
  for (let i = 0; i < text.length; i += 1) mark = (Math.imul(mark, 31) + text.charCodeAt(i)) | 0;
  return mark;
}

// `marks` holds for each photo in the backup, by id, what markOf makes of it.
export async function checkBackup(state, text, marks = new Map(), progress = () => {}) {
  const whole = new Set();
  try {
    const { trips, photos } = typeof text === 'string' ? readBackup(text) : await openBackup(text, (id, photo) => {
      if (marks.get(id) === markOf(photo)) whole.add(id); else whole.delete(id);
      progress(whole.size);
    });
    const fault = JSON.stringify(trips) === JSON.stringify(checkedTrips(state.trips)) ? '' : '讀回來的旅程和這裡的不一樣。';
    return { good: [...whole].filter((id) => photos.has(id)).length, fault };
  } catch (error) { return { good: 0, fault: error.message }; }
}

// The same as readBackup for a file. With many photos it is larger than the memory a phone allows, so they stay in the file
// (each a Blob that is a part of it) and only one at a time is looked at, by `look` as well. That takes the lines that
// makeBackup writes; a file that looks different is read as a whole.
export async function openBackup(file, look = () => {}) {
  const unreadable = () => { throw new Error('這個檔案讀不出來。'); };
  const lines = await photosByLine(file, look).catch(unreadable);
  if (!lines) {
    const found = readBackup(await file.text().catch(unreadable));
    for (const [id, photo] of found.photos) look(id, photo);
    return found;
  }
  const { trips } = readBackup(`${await file.slice(0, lines.start).text().catch(unreadable)}\n}`);
  return { trips, photos: new Map(photosIn(trips).filter((id) => lines.photos.has(id)).map((id) => [id, lines.photos.get(id)])) };
}

const PHOTO_LINE = /^ {4}"([\w-]+)": "(data:[a-z/+.-]+;base64,[A-Za-z0-9+/]*={0,2})"(,?)$/;
// Where the trips end, and which part of the file each photo is; null unless every line is as it should be to the very end.
async function photosByLine(file, look) {
  const photos = new Map();
  let start = 0; // of the photos
  let before = '';
  let end = '';
  let more = true;
  for await (const { line, at } of linesOf(file)) {
    if (!start) {
      if (!at && line !== '{') return null;
      if (line === '  "photos": {' && before === '  ],') start = at - 2; // without the comma
      before = line;
    } else if (!more) {
      end += `${line}\n`;
    } else {
      const [, id, text, comma] = line.match(PHOTO_LINE) ?? [];
      if (!id) return null;
      more = comma === ',';
      const from = at + line.indexOf(text);
      photos.delete(id); // Should one be there twice, the last one counts, as it does when the file is read whole.
      if (isPicture(text)) { photos.set(id, file.slice(from, from + text.length)); look(id, text); }
    }
  }
  return end === '  }\n}\n' ? { start, photos } : null;
}

const PIECE = 2 ** 21;
const LONGEST = 2 * PIECE; // more than a photo that isPicture takes
// The lines of a file and where each begins. Read so that every byte is one character, or the places would not be right.
async function* linesOf(file) {
  const bytes = new TextDecoder('latin1');
  let rest = '';
  let at = 0;
  for (let from = 0; from < file.size && rest.length < LONGEST; from += PIECE) {
    const lines = (rest + bytes.decode(await file.slice(from, from + PIECE).arrayBuffer())).split('\n');
    rest = lines.pop();
    for (const line of lines) {
      yield { line, at };
      at += line.length + 1;
    }
  }
  if (rest) yield { line: rest, at }; // the last one, or what there is of one that is too long
}

// The trips in a backup and its photos by id, everything checked; throws in words for the user. Photos that are none, or
// belong to no trip, are left out.
export function readBackup(text) {
  let raw = null;
  let plan = text;
  try {
    raw = JSON.parse(text);
    plan = JSON.stringify({ ...raw, photos: undefined });
  } catch { /* core says what is wrong with it */ }
  const { trips } = core.parseState(plan);
  if (!sane(trips)) throw new Error('備份檔的內容大得不合理。');
  const pictures = Object(raw.photos);
  return { trips, photos: new Map(photosIn(trips).filter((id) => Object.hasOwn(pictures, id) && isPicture(pictures[id])).map((id) => [id, pictures[id]])) };
}
// Far more than the forms allow, but not enough to freeze a phone every time the trip is opened.
const sane = (value) => (typeof value === 'string' ? value.length <= 50000
  : !value || typeof value !== 'object' || (Object.keys(value).length <= 3000 && Object.values(value).every(sane)));

// What a trip is made of, the way people count it, and what else can differ.
export const LISTS = { stops: '個景點', ideas: '個收藏', expenses: '筆花費', payments: '筆還款', bookings: '筆訂位', checklist: '項清單', people: '位旅伴', contacts: '位聯絡人', diary: '天日記' };
const OTHERS = { name: '名稱', startDate: '日期', endDate: '日期', budget: '預算', currency: '幣別', memo: '重要資訊', place: '目的地', cover: '封面', photo: '封面', theme: '顏色', by: '交通方式', rates: '匯率' };

// How `to` differs from `from`, most important first. Both have to come from core, which puts the parts in order.
function differences(from, to) {
  const [more, less, changed] = [[], [], []];
  let moved = false;
  for (const [key, words] of Object.entries(LISTS)) {
    const [old, now] = [from, to].map((trip) => new Map((trip[key] ?? []).map((item) => [item.id ?? item.date, JSON.stringify(item)])));
    const added = [...now.keys()].filter((id) => !old.has(id)).length;
    const gone = [...old.keys()].filter((id) => !now.has(id)).length;
    const edited = [...now].filter(([id, text]) => old.has(id) && old.get(id) !== text).length;
    if (added) more.push(`多 ${added} ${words}`);
    if (gone) less.push(`少 ${gone} ${words}`);
    if (edited) changed.push(`改了 ${edited} ${words}`);
    moved ||= String([...now.keys()]) !== String([...old.keys()]);
  }
  const plain = (value) => JSON.stringify(value && !(typeof value === 'object' && !Object.keys(value).length) ? value : null);
  const others = new Set(Object.keys(OTHERS).filter((key) => plain(from[key]) !== plain(to[key])).map((key) => OTHERS[key]));
  const all = [...more, ...less, ...changed, ...(others.size ? [`${[...others].join('、')}不同`] : [])];
  return { all: all.length || !moved ? all : ['順序不同'], less: less.length > 0 };
}

// For each trip that comes in, what it is to the trips here: `new`, `same`, `changed` (the same trip with other contents;
// `detail` says what replacing it would do, `less` whether something would go) or `twin` (another trip with the same name
// and departure).
export function comparePlans(own, incoming) {
  const mine = checkedTrips(own);
  return checkedTrips(incoming).map((trip) => {
    const old = mine.find((other) => other.id === trip.id);
    if (!old) return { trip, status: mine.some((other) => other.name === trip.name && other.startDate === trip.startDate) ? 'twin' : 'new', detail: '', less: false };
    const { all, less } = differences(old, trip);
    return { trip, status: all.length ? 'changed' : 'same', detail: `${all.slice(0, 3).join('，')}${all.length > 3 ? '等' : ''}`, less };
  });
}

// The own trips with the chosen ones (by id) among the incoming: changed ones in the place of the old, the others behind.
export function mergeTrips(own, incoming, chosen) {
  const wanted = new Set(chosen);
  const picked = new Map(incoming.filter((trip) => wanted.has(trip.id)).map((trip) => [trip.id, trip]));
  const taken = new Set(own.filter((trip) => !picked.has(trip.id)).flatMap(idsOf));
  const ready = (trip) => renumber(trip, taken);
  const here = new Set(own.map((trip) => trip.id));
  return [...own.map((trip) => (picked.has(trip.id) ? ready(picked.get(trip.id)) : trip)), ...[...picked.values()].filter((trip) => !here.has(trip.id)).map(ready)];
}
const idsOf = (trip) => [trip.id, ...Object.values(trip).filter(Array.isArray).flat().flatMap((item) => (item?.id ? [item.id] : []))];

// No two things may share an id, so what is taken gets a new one, everywhere in the trip it is meant.
function renumber(trip, taken) {
  const fresh = new Map(idsOf(trip).filter((id) => taken.has(id)).map((id) => [id, newId()]));
  if (!fresh.size) return trip;
  const now = (id) => fresh.get(id) ?? id;
  return JSON.parse(JSON.stringify(trip), (key, value) => {
    if (key === 'id' || key === 'paidBy') return now(value);
    if (key === 'sharedBy') return value.map(now);
    if (key === 'payments') return value.map((payment) => ({ ...payment, from: now(payment.from), to: now(payment.to) }));
    return value;
  });
}

// ---- When to make a backup
export const lastExport = () => ({ at: recall(EXPORTED), changes: Math.max(0, recall(SAVES) - recall(EXPORTED_SAVES)) });
export function noteExport(saves = recall(SAVES), now = Date.now()) {
  note(EXPORTED, now);
  note(EXPORTED_SAVES, saves);
}
export const postponeBackup = (now = Date.now()) => note(POSTPONED, now);

// A sentence when there is something to lose and it is not in a backup; null most of the time. Quiet for a week once
// postponed, and never about the example or the first few stops.
export function backupDue({ trips }, now = Date.now()) {
  // Counted both ways, since a clock can be set back.
  const daysSince = (key) => (recall(key) ? Math.abs(now - recall(key)) / DAY : Infinity);
  const { changes } = lastExport();
  const exported = daysSince(EXPORTED);
  const own = trips.filter((trip) => !trip.name.startsWith('範例：') && trip.stops.length + trip.expenses.length >= 5);
  if (!own.length || daysSince(POSTPONED) < 7 || (exported < Infinity && !changes)) return null;
  const leaving = own.map((trip) => ({ name: trip.name, ...core.tripPhase(trip, dayOf(now)) })).filter(({ phase, days }) => phase === 'before' && days <= 3).sort((a, b) => a.days - b.days)[0];
  if (leaving && exported >= 1) return `「${leaving.name}」${['', '明天', '後天', '3 天後'][leaving.days]}出發。先匯出一份備份，手機掉了也找得回來。`;
  if (exported === Infinity) return `「${own[0].name}」還沒有備份過。匯出一份，換手機或手機掉了都找得回來。`;
  if ((changes >= 30 && exported >= 3) || (changes >= 10 && exported >= 30)) return `上次備份之後改過 ${changes} 次了，可以再匯出一份。`;
  return null;
}

// ---- Once a day: throws out what has been in the bin for too long, and photos that nothing refers to any more.
const TIDIED = 'trip-line-tidied';
export async function tidyUp(state, now = Date.now()) {
  const before = recall(TIDIED);
  if (now >= before && now - before < DAY) return;
  note(TIDIED, now);
  // A clock that has just jumped is no reason to throw anything away. It has to agree with itself first.
  if (now < before || now - before > 40 * DAY) return;
  const list = stored();
  const fresh = list.filter(({ at }) => now - at < BIN_DAYS * DAY);
  if (fresh.length < list.length) writeBin(fresh);
  await photosOf(state).then((ids) => tidyPhotos(ids, now)).catch(() => { /* tomorrow */ });
}
