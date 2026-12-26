// The screens that keep trips safe: backups, deleted trips, old versions.
import { hideToast, $dialog, dateRange, dayLabel, h, icon, menu, openForm, openSheet, openingDay, toast } from './ui.js';
import { keepPhotos, photosHere, photosIn } from './photos.js';
import { saveFile } from './send.js';
import { commit, commitUndoable, damagedData, go, latest, redraw, state } from './state.js';
import { BIN_DAYS, backupDue, binTrip, binned, comparePlans, dayOf, emptyBin, findNewer, lastExport, makeBackup, mergeTrips, noteExport, openBackup, postponeBackup, readBackup, unbin, versionText, versions } from './vault.js';

const when = (at) => `${dayLabel(dayOf(at))}${new Date(at).toTimeString().slice(0, 5)}`;
// A trip can be back by an undo and still be in the bin.
const inBin = () => binned().filter(({ trip }) => !state.trips.some((own) => own.id === trip.id));

// The card on the home page.
export function dataSection() {
  const damaged = damagedData();
  const due = backupDue(state);
  const gone = inBin().length;
  const row = (id, label, detail, run) => h('li', {}, h('button', { id, className: 'vault-row', onclick: run }, h('strong', {}, label), h('span', {}, detail), icon('next')));
  return h('section', { className: 'backup' },
    h('h2', {}, '備份'),
    h('p', {}, `資料只存在這台裝置，清除瀏覽資料會一起刪掉。${exportedText()}`),
    due ? h('div', { className: 'vault-due' }, icon('alert'), h('p', {}, due, ' ', h('button', { id: 'later', className: 'quiet', onclick: () => { postponeBackup(); redraw(); } }, '過一週再說'))) : null,
    h('div', { className: 'softs' },
      h('button', { id: 'export', className: 'soft', onclick: exportBackup }, '匯出備份'),
      h('button', { id: 'import', className: 'soft', onclick: importBackup }, '匯入備份')),
    h('ul', { className: 'vault-rows' }, row('bin', '回收筒', gone ? `${gone} 趟` : '', openBin), row('versions', '舊版本', '', openVersions)),
    damaged.length ? h('p', {}, '有讀不到的資料，原檔還在這台裝置裡，可以先存下來。') : null,
    damaged.length ? h('div', { className: 'softs' }, ...damaged.map(({ savedAt, text }) => h('button', { className: 'soft', onclick: () => saveFile(`行程線原檔${savedAt ? `-${savedAt}` : ''}.json`, 'application/json', text) },
      savedAt ? `下載 ${when(savedAt)} 另存的原檔` : '下載原檔'))) : null);
}
function exportedText() {
  if (!state.trips.length) return '';
  const { at, changes } = lastExport();
  return at ? `上次匯出是 ${new Date(at).toLocaleDateString('zh-TW')}${changes ? `，之後改過 ${changes} 次` : ''}。` : '這台裝置還沒有匯出過。';
}

// How the reading back went. `made` is what makeBackup resolves to.
const checked = ({ missing, good, bad }, trips) => [`檢查過了，可以還原：${trips} 趟旅程${good ? `、${good} 張照片` : ''}。`,
  missing ? `有 ${missing} 張照片不在這台裝置上，沒有放進去。` : '', bad ? `有 ${bad} 張照片檢查沒過，還原不了。` : ''].join('');

async function hand(made, trips) {
  if (made.fault) { warn(made); return; }
  if (!await saveFile(made.name, 'application/json', made.text, checked(made, trips))) return;
  noteExport(made.saves);
  if ($dialog.open) $dialog.close();
  redraw();
}
// Such a file does not count as a backup, but it may still be better than none.
const warn = ({ name, text, fault }) => openSheet('這份備份可能還原不了', [
  h('p', {}, `檔案做好後會讀回來檢查，這次沒有通過：${fault}`),
  h('p', { className: 'hint' }, '旅程都還在這台裝置，沒有變動。請先清出一些手機空間，再做一次。'),
  h('div', { className: 'actions' }, h('button', { type: 'button', className: 'primary', onclick: exportBackup }, '再做一次'),
    h('button', { type: 'button', className: 'outline', onclick: () => saveFile(name, 'application/json', text) }, '還是存下來')),
], '取消');
async function exportBackup() {
  const now = latest();
  if (!now.trips.length) { toast('還沒有旅程，沒有東西要備份。'); return; }
  const count = photosIn(now.trips).length;
  if (!count) { hand(await makeBackup(now), now.trips.length); return; }
  // Phones only open the share menu straight from a tap, so the file is made first and a second tap hands it over.
  let ready;
  const status = h('p', { className: 'hint', role: 'status' });
  const all = h('button', { type: 'button', className: 'primary', disabled: true, onclick: () => hand(ready, now.trips.length) }, `正在放進照片 0／${count}`);
  openSheet('匯出備份', [
    h('p', {}, '照片會讓檔案變大。只匯出行程的話，檔案很小，但換手機後看不到照片。'), status,
    h('div', { className: 'actions' }, all, h('button', { type: 'button', className: 'outline', onclick: async () => { const own = latest(); hand(await makeBackup(own, { photos: false }), own.trips.length); } }, '只匯出行程')),
  ], '取消');
  ready = await makeBackup(now, { progress: (done, checking) => { all.textContent = `${checking ? '正在檢查' : '正在放進照片'} ${done}／${count}`; } });
  if (!$dialog.open || !all.isConnected) return;
  if (ready.fault) { warn(ready); return; }
  status.textContent = checked(ready, now.trips.length);
  all.textContent = `連照片一起匯出（${size(ready.text.size ?? 0)}）`;
  all.disabled = !ready.good;
}
const size = (bytes) => (bytes < 1e6 ? '不到 1 MB' : `約 ${Math.round(bytes / 1e6)} MB`);

let picker; // Kept, or a phone may tidy it away before a file is chosen.
function importBackup() {
  picker = h('input', { type: 'file', accept: '.json,application/json', onchange: () => readFile(picker.files[0]) });
  picker.click();
}
async function readFile(file) {
  let found;
  toast('正在讀取備份。', null, 0);
  try {
    found = await openBackup(file);
    if (!found.trips.length) throw new Error('這份備份裡沒有旅程。');
  } catch (error) {
    toast(`沒有匯入。${error.message}原本的資料沒有變動。`);
    return;
  }
  // Photos that trips here refer to but this device does not have, as after a backup without them. The file can bring them.
  const known = photosIn(state.trips).filter((id) => found.photos.has(id));
  const here = await photosHere(known).catch(() => new Set(known));
  const absent = known.filter((id) => !here.has(id));
  hideToast();
  const missing = photosIn(found.trips).length - found.photos.size;
  const absentText = missing ? `有 ${missing} 張照片不在檔案裡。` : '';
  const open = () => chooseTrips({
    ...found, absent, title: '匯入備份', verb: '匯入', why: '匯入備份', ticked: ['new'],
    intro: `檔案裡有 ${found.trips.length} 趟旅程，沒勾的不會動。${absentText}`,
    idle: `檔案讀得出來，裡面的旅程都和現在的一樣，不用匯入。${absentText}`,
    words: { new: '這台裝置上沒有', changed: '會取代現在的。差別：', same: '和現在的一樣' },
  });
  // Something else may have been opened during a long read, and its words must not get lost.
  if ($dialog.open) toast('備份讀好了。', { label: '看內容', run: open }, 0);
  else open();
}

// Trips from a backup or an old version, each with what it is to the ones here. Nothing without a tick is touched.
// `absent` are photos that only have to come back to the trips that are here. `idle` is said when there is nothing to do.
function chooseTrips({ title, intro, idle = intro, trips, photos, absent = [], verb, why, words, ticked }) {
  const order = ['new', 'changed', 'twin', 'same'];
  const rows = comparePlans(state.trips, trips).sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status));
  const first = rows.some((row) => ticked[0] === row.status) ? ticked[0] : ticked[1];
  const text = ({ status, detail }) => ({ ...words, changed: `${words.changed}${detail}`, twin: '已經有一趟同名、同一天出發的，會變成兩趟' })[status];
  const mend = h('input', { type: 'checkbox', name: 'photos', checked: true });
  const mending = absent.length ? h('label', { className: 'check vault-trip' }, mend, h('span', {}, h('strong', {}, `補回缺少的 ${absent.length} 張照片`), h('small', {}, '現在的旅程少了這些照片，檔案裡有。旅程內容不會變'))) : null;
  const list = h('fieldset', { className: 'vault-list' }, h('legend', { className: 'sr' }, '旅程'), mending, ...rows.map((row) => h(row.status === 'same' ? 'div' : 'label', { className: 'check vault-trip' },
    row.status === 'same' ? icon('check') : h('input', { type: 'checkbox', value: row.trip.id, checked: row.status === first }),
    h('span', {}, h('strong', {}, row.trip.name), h('small', {}, `${dateRange(row.trip)}，${row.trip.stops.length} 個景點`), h('small', { className: row.less ? 'danger' : '' }, text(row))))));
  const chosen = () => [...list.querySelectorAll(':checked')].filter((box) => box !== mend).map((box) => box.value);
  const back = () => (mending && mend.checked ? absent : []);
  const status = h('p', { className: 'error', role: 'alert' });
  const button = h('button', { type: 'button', className: 'primary', onclick: () => finish() });
  const count = () => {
    const [{ length }, { length: photosBack }] = [chosen(), back()];
    button.disabled = !length && !photosBack;
    button.textContent = [length ? `${verb}勾選的 ${length} 趟` : '', photosBack ? `補回 ${photosBack} 張照片` : ''].filter(Boolean).join('，') || '先勾選旅程';
  };
  const finish = async () => {
    const ids = chosen();
    const returned = back();
    const pictures = [...new Set([...returned, ...photosIn(trips.filter((trip) => ids.includes(trip.id))).filter((id) => photos.has(id))])].map((id) => [id, photos.get(id)]);
    // Closing this sheet, in whatever way, means no: from then on nothing may be saved.
    const wanted = () => $dialog.open && list.isConnected;
    button.disabled = true;
    list.disabled = true;
    // Photos first: cut short, there are some photos too many, which get tidied up, but no trip without its photos.
    const { kept, takeBack } = await keepPhotos(pictures, (done) => { button.textContent = `正在放進照片 ${done}／${pictures.length}`; return wanted(); });
    const lost = pictures.length - kept;
    if (!wanted()) { await takeBack(); redraw(); toast(`已取消${verb}，旅程沒有變動。`); return; }
    const done = [ids.length ? `已${verb} ${ids.length} 趟旅程` : '', returned.length && !lost ? `${ids.length ? '' : '已'}補回 ${returned.length} 張照片` : '', lost ? `${ids.length ? '但' : ''}有 ${lost} 張照片放不進來` : ''].filter(Boolean).join('，');
    if (!ids.length) { $dialog.close(); redraw(); toast(`${done}。`); return; }
    const error = commitUndoable({ ...state, trips: mergeTrips(state.trips, trips, ids) }, `${done}。`, why);
    if (!error) { $dialog.close(); return; }
    status.textContent = error;
    await takeBack();
    list.disabled = false;
    count();
  };
  list.addEventListener('change', count);
  count();
  const nothing = rows.every((row) => row.status === 'same') && !mending;
  openSheet(title, [h('p', {}, nothing ? idle : intro), list, status, nothing ? null : h('div', { className: 'actions' }, button)], nothing ? '關閉' : '取消');
}

function openBin() {
  const list = inBin();
  const seen = binned().map(({ at }) => at); // by now: another tab may put more in
  const status = h('p', { className: 'error', role: 'alert' });
  const back = ({ at, trip }) => {
    const error = commit({ ...state, trips: mergeTrips(state.trips, [trip], [trip.id]) });
    if (error) { status.textContent = error; return; }
    unbin(at); // Only now, so that it is never in neither place.
    $dialog.close();
    toast(`「${trip.name}」回到清單了。`, { label: '打開', run: () => go(trip, openingDay(trip), 'plan') });
  };
  openSheet('回收筒', [
    h('p', {}, `${list.length ? '' : '現在是空的。'}刪掉的旅程會在這裡留 ${BIN_DAYS} 天。`),
    list.length ? h('ul', { className: 'vault-list' }, ...list.map((entry) => h('li', { className: 'vault-trip' },
      h('span', {}, h('strong', {}, entry.trip.name), h('small', {}, `${dateRange(entry.trip)}，${entry.trip.stops.length} 個景點`), h('small', {}, `${when(entry.at)} 刪除`)),
      h('button', { type: 'button', className: 'soft', 'aria-label': `復原「${entry.trip.name}」`, onclick: () => back(entry) }, '復原')))) : null,
    status,
    list.length ? h('button', { type: 'button', className: 'quiet danger vault-empty', onclick: () => askToEmpty(list.length, seen) }, '清空回收筒') : null,
  ]);
}
const askToEmpty = (count, seen) => openForm({
  title: '清空回收筒？', submit: '清空', body: [h('p', {}, `裡面的 ${count} 趟旅程會刪掉，不能再復原。`)],
  save() { emptyBin(seen); redraw(); return null; },
});

function openVersions() {
  const list = h('div', {}, h('p', { className: 'hint', role: 'status' }, '正在找。'));
  openSheet('舊版本', [h('p', {}, '刪除東西之前，還有每隔一段時間，會自動留一份在這台裝置。換手機帶不走，請另外匯出備份。'), list]);
  versions().then((all) => list.replaceChildren(all.length
    ? menu(...all.map((one) => [when(one.at), `${one.reason ? `${one.reason}之前。` : ''}${one.trips} 趟旅程，${one.stops} 個景點`, () => openVersion(one.at, list)]))
    : h('p', { className: 'empty' }, '還沒有舊版本。')), () => list.replaceChildren(h('p', { className: 'empty' }, '這個瀏覽器不能留舊版本。')));
}
async function openVersion(at, list) {
  let found;
  try { found = readBackup(await versionText(at)); } catch { list.prepend(h('p', { className: 'error', role: 'alert' }, '這一份讀不出來，請選別的。')); return; }
  if (!list.isConnected) return;
  chooseTrips({
    ...found, title: `${when(at)} 的版本`, verb: '還原', why: '還原舊版本', ticked: ['new', 'changed'],
    intro: '勾選要還原的旅程，沒勾的和後來新增的都不會動。',
    words: { new: '現在沒有這趟', changed: '會變回當時的樣子。差別：', same: '和現在一樣' },
  });
}

// For the delete button of a trip: into the bin first, then off the list. Returns an error text or null.
export function throwAway(trip) {
  const kept = binTrip(trip);
  const error = commitUndoable({ ...state, trips: state.trips.filter((own) => own.id !== trip.id) }, `已刪除「${trip.name}」`);
  if (!error && !kept) binTrip(trip); // Now there is room for it.
  return error;
}

// Once at the start: after a crash the last change can be missing here and still be in the other storage.
export async function offerNewer() {
  const found = await findNewer().catch(() => null);
  if (!found) return;
  toast(found.lost ? `這裡的旅程讀不到了，還好有一份 ${when(found.at)} 的。` : '瀏覽器沒有存好上次最後的修改，還好有留一份。', { label: '找回', run: () => {
    for (const trip of state.trips) if (!found.state.trips.some((other) => other.id === trip.id)) binTrip(trip);
    const error = commitUndoable(found.state, '已找回。', '找回資料');
    if (error) toast(error);
  } }, 0);
}
