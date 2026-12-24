// The list of trips, how to put the app on the phone, and backups.
import * as core from './core.js';
import { exampleTrip } from './example.js';
import { routeMap } from './plan.js';
import { saveFile } from './send.js';
import { editTrip, pasteLink } from './share.js';
import { commit, commitUndoable, damagedData, go, newId, redraw, route, state } from './state.js';
import { clock, dateRange, dayColor, h, installed, onIPhone, onPhone, openForm, openingDay, outside, phaseText, toast, today } from './ui.js';

const SAVED = 'trip-line-exported';
// Starting today, so the next stop, the weather and the way there are all to be seen.
const example = () => exampleTrip(newId, today());

export function homeView() {
  const [next, ...others] = core.orderTrips(state.trips, today());
  const open = (trip) => () => go(trip, openingDay(trip), 'plan');
  const damaged = damagedData();
  const ahead = next && core.nextStop(next.stops.filter((s) => s.date === today()), clock());
  return [
    h('header', { className: 'bar' }, h('div', { className: 'title' }, h('h1', { tabIndex: -1 }, '行程線')),
      next ? h('button', { id: 'add-trip', className: 'cream', onclick: () => editTrip() }, '新增旅程') : null),
    h('main', { className: 'home' },
      next ? h('button', { id: `trip-${next.id}`, className: 'trip hero', onclick: open(next) },
        h('span', { className: 'phase' }, phaseText(next)),
        h('strong', {}, next.name),
        h('span', { className: 'range' }, ahead ? `下一站 ${`${ahead.time} ${ahead.name}`.trim()}` : dateRange(next)),
        routeMap(next))
        : h('div', { className: 'hero' },
          h('strong', {}, '還沒有旅程'),
          h('p', {}, '填好名稱和日期，就能把每天的景點排成一條線。'),
          h('div', { className: 'actions' },
            h('button', { id: 'add-trip', className: 'cream', onclick: () => editTrip() }, '新增旅程'),
            h('button', { className: 'quiet', onclick: addExample }, '先看範例旅程')),
          routeMap(example())),
      installSection(),
      others.length ? h('section', {}, h('h2', {}, '其他旅程'), h('ul', {}, ...others.map((trip) => h('li', {}, h('button', { id: `trip-${trip.id}`, className: 'trip row', onclick: open(trip) },
        h('strong', {}, trip.name),
        h('span', { className: 'phase' }, phaseText(trip)),
        h('span', { className: 'range' }, dateRange(trip)),
        h('span', { className: 'mini', 'aria-hidden': 'true' }, ...core.tripDays(trip).map((d) => h('i', { style: `--line:${dayColor(trip, d)}` }))))))))
        : null,
      installed() ? h('section', { className: 'backup' },
        h('h2', {}, '朋友傳來的旅程'),
        h('p', {}, '點連結沒有打開這個 app 的話，把連結複製起來，貼到這裡。'),
        h('div', {}, h('button', { id: 'paste', className: 'quiet', onclick: pasteLink }, '貼上朋友的連結'))) : null,
      h('section', { className: 'backup' },
        h('h2', {}, '備份'),
        h('p', {}, `資料只存在這台裝置。清除瀏覽資料會一起刪掉，換手機前請先匯出。${lastExport()}`),
        h('div', {},
          h('button', { id: 'export', className: 'quiet', onclick: exportBackup }, '匯出備份'),
          h('button', { id: 'import', className: 'quiet', onclick: importBackup }, '匯入備份')),
        damaged.length ? h('p', {}, '有讀不到的資料，原檔還在這台裝置裡，可以先存下來。') : null,
        damaged.length ? h('div', {}, ...damaged.map(({ savedAt, text }) => h('button', { className: 'quiet', onclick: () => saveFile(`行程線原檔${savedAt ? `-${savedAt}` : ''}.json`, 'application/json', text) },
          savedAt ? `下載 ${new Date(savedAt).toLocaleString('zh-TW', { dateStyle: 'short', timeStyle: 'short' })} 另存的原檔` : '下載原檔'))) : null),
      h('section', { className: 'about' },
        h('h2', {}, '這個 app 會連到哪裡'),
        h('p', {}, '沒有帳號，也不收集資料。只有下面這些功能會連網，而且只送出查詢需要的內容：'),
        h('ul', {},
          h('li', {}, '地圖和找位置：', outside('https://www.openstreetmap.org/copyright', {}, 'OpenStreetMap')),
          h('li', {}, '天氣：', outside('https://open-meteo.com/', {}, 'Open-Meteo')),
          h('li', {}, '匯率：', outside('https://www.exchangerate-api.com', {}, 'ExchangeRate-API')),
          h('li', {}, '導航和找附近：點了才會打開 Google 地圖')))),
  ];
}

function addExample() {
  const trip = example();
  const error = commit({ ...state, trips: [...state.trips, trip] });
  if (error) toast(error);
  else go(trip, trip.startDate, 'plan');
}

let installer = null;
// This news can come at any moment, and only the list of trips shows it.
const setInstaller = (event) => { installer = event; if (!route()) redraw(); };
addEventListener('beforeinstallprompt', (event) => { event.preventDefault(); setInstaller(event); });
addEventListener('appinstalled', () => setInstaller(null));

function installSection() {
  const agent = navigator.userAgent;
  if (installed() || !onPhone()) return null;
  const section = (title, ...body) => h('section', { className: 'install' }, h('h2', {}, title), ...body);
  if (/\bLine\/|FBA[NV]|Instagram/.test(agent)) {
    const url = new URL(location.href);
    url.searchParams.set('openExternalBrowser', '1');
    return section('請改用瀏覽器打開', h('p', {}, '你現在是在聊天或社群 app 裡面看，這裡存的旅程，之後用瀏覽器打開會看不到。'),
      /\bLine\//.test(agent) ? h('a', { className: 'primary', href: url.href }, '用瀏覽器打開') : h('p', {}, '按右上角的選單，選「用瀏覽器開啟」。'));
  }
  if (installer) {
    return section('放到手機主畫面', h('p', {}, '以後點圖示就能開，沒有網路也能用。'),
      h('button', { className: 'primary', onclick: async () => { const prompt = installer; installer = null; await prompt.prompt(); redraw(); } }, '安裝'));
  }
  if (onIPhone()) {
    return section('先加到主畫面，再開始排', h('ol', {}, h('li', {}, '按 Safari 的「分享」按鈕'), h('li', {}, '選「加入主畫面」'), h('li', {}, '之後都從主畫面的圖示打開')),
      h('p', {}, `iPhone 會把主畫面和 Safari 的資料分開存，而且 Safari 裡超過 7 天沒打開的資料可能被清掉。${state.trips.length ? '已經排好的旅程，請先在下面匯出備份，再到主畫面的版本匯入。' : ''}`));
  }
  return section('放到手機主畫面', h('p', {}, '打開瀏覽器選單，選「安裝應用程式」或「加到主畫面」。以後點圖示就能開，沒有網路也能用。'));
}

function lastExport() {
  if (!state.trips.length) return '';
  let at = 0;
  try { at = Number(localStorage.getItem(SAVED)); } catch { /* storage is blocked */ }
  return at ? `上次匯出是 ${new Date(at).toLocaleDateString('zh-TW')}。` : '這台裝置還沒有匯出過。';
}

async function exportBackup() {
  if (!await saveFile(`行程線備份-${today()}.json`, 'application/json', JSON.stringify(state, null, 2))) return;
  try { localStorage.setItem(SAVED, String(Date.now())); } catch { /* only a reminder */ }
  redraw();
}

let picker; // Kept, or a phone may tidy it away before a file is chosen.
function importBackup() {
  picker = h('input', { type: 'file', accept: '.json,application/json', onchange: async () => {
    let next;
    try {
      next = core.parseState(await picker.files[0].text());
    } catch (error) {
      toast(`沒有匯入。${error.message}原本的資料沒有變動。`);
      return;
    }
    const restore = () => commitUndoable(next, `已匯入 ${next.trips.length} 趟旅程。`);
    if (!state.trips.length) { const error = restore(); if (error) toast(error); return; }
    openForm({
      title: '用備份取代目前資料？', submit: '取代並匯入', save: restore,
      body: [h('p', {}, `這台裝置上的 ${state.trips.length} 趟旅程會被備份裡的 ${next.trips.length} 趟取代。`)],
    });
  } });
  picker.click();
}
