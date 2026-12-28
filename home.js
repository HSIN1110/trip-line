// The list of trips, how to put the app on the phone, and what goes over the network.
import * as core from './core.js';
import { exampleTrip } from './example.js';
import { coverLook, drawn } from './look.js';
import { footprintCard } from './memories.js';
import { routeMap } from './plan.js';
import { editTrip, pasteLink } from './share.js';
import { commit, go, newId, redraw, route, state } from './state.js';
import { COVERS } from './themes.js';
import { clock, dateRange, h, icon, installed, onIPhone, onPhone, openingDay, outside, phaseText, toast, today } from './ui.js';
import { dataSection } from './vaultviews.js';

// Starting today, so the next stop, the weather and the way there are all to be seen.
const example = () => exampleTrip(newId, today());

export function homeView() {
  const [next, ...others] = core.orderTrips(state.trips, today());
  const open = (trip) => () => go(trip, openingDay(trip), 'plan');
  return [
    h('header', { className: 'bar brand' }, icon('交通'), h('div', { className: 'title' }, h('h1', { tabIndex: -1 }, '行程線'), h('small', { 'aria-hidden': 'true' }, 'Trip Line')),
      next ? h('button', { id: 'add-trip', className: 'signal', onclick: () => editTrip() }, icon('plus'), '新增旅程') : null),
    h('main', { className: 'home' },
      next ? tripHero(next, open(next)) : welcome(),
      others.length ? h('div', { className: 'others' }, h('h2', {}, '其他旅程'), h('ul', { className: 'trips' }, ...others.map((trip) => h('li', {}, tripRow(trip, open(trip)))))) : null,
      installSection(),
      installed() ? h('section', {},
        h('h2', {}, '朋友傳來的旅程'),
        h('p', {}, '點連結沒有打開這個 app 的話，把連結複製起來，貼到這裡。'),
        h('div', { className: 'softs' }, h('button', { id: 'paste', className: 'soft', onclick: pasteLink }, '貼上朋友的連結'))) : null,
      dataSection(),
      footprintCard(),
      h('details', { className: 'about' }, h('summary', {}, '隱私與連線服務'),
        h('p', {}, '沒有帳號，也不收集資料。只有下面這些功能會連網，而且只送出查詢需要的內容：'),
        h('ul', {},
          h('li', {}, '地圖和找位置：', outside('https://www.openstreetmap.org/copyright', {}, 'OpenStreetMap'), '、', outside('https://www.wikidata.org/wiki/Wikidata:Main_Page', {}, 'Wikidata')),
          h('li', {}, '推薦景點：Wikidata、', outside('https://zh.wikipedia.org/', {}, '維基百科'), '，照片在', outside('https://commons.wikimedia.org/', {}, '維基共享資源')),
          h('li', {}, '附近好吃的：OpenStreetMap 的 ', outside('https://overpass-api.de/', {}, 'Overpass')),
          h('li', {}, '用講的：手機或瀏覽器自己的語音服務把話轉成文字'),
          h('li', {}, '天氣：', outside('https://open-meteo.com/', {}, 'Open-Meteo')),
          h('li', {}, '匯率：', outside('https://www.exchangerate-api.com', {}, 'ExchangeRate-API')),
          h('li', {}, '導航、找附近和查星數：點了才會打開 Google')))),
  ];
}

// The trip that matters now, with its picture and its line.
function tripHero(trip, open) {
  const { phase } = core.tripPhase(trip, today());
  const ahead = core.nextStop(trip.stops.filter((s) => s.date === today()), clock());
  const { className, style } = coverLook(trip);
  return h('button', { id: `trip-${trip.id}`, className: `trip hero ${className}`, style, onclick: open },
    h('span', { className: 'phase' }, phaseText(trip)),
    h('strong', {}, trip.name),
    h('span', { className: 'range' }, ahead ? `下一站 ${`${ahead.time} ${ahead.name}`.trim()}` : dateRange(trip)),
    routeMap(trip),
    h('span', { className: 'signal enter' }, phase === 'during' ? '繼續旅程' : phase === 'after' ? '看看這趟' : '打開行程'));
}

function tripRow(trip, open) {
  const { style } = coverLook(trip);
  return h('button', { id: `trip-${trip.id}`, className: 'trip row', onclick: open },
    h('span', { className: 'thumb', style }),
    h('strong', {}, trip.name),
    h('span', { className: 'range' }, dateRange(trip)),
    h('span', { className: 'phase' }, phaseText(trip)));
}

const welcome = () => h('div', { className: 'hero drawn', style: drawn(COVERS[0]) },
  h('strong', {}, '下一站，去哪裡？'),
  h('p', {}, '把每天的景點排成一條線。沒有網路也能看，不用註冊。'),
  h('div', { className: 'actions' },
    h('button', { id: 'add-trip', className: 'signal', onclick: () => editTrip() }, icon('plus'), '新增旅程'),
    h('button', { id: 'example', className: 'soft', onclick: addExample }, '先看範例旅程')));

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
      /\bLine\//.test(agent) ? h('a', { className: 'soft', href: url.href }, '用瀏覽器打開') : h('p', {}, '按右上角的選單，選「用瀏覽器開啟」。'));
  }
  if (installer) {
    return section('放到手機主畫面', h('p', {}, '以後點圖示就能開，沒有網路也能用。'),
      h('button', { className: 'soft', onclick: async () => { const prompt = installer; installer = null; await prompt.prompt(); redraw(); } }, '安裝'));
  }
  if (onIPhone()) {
    return section('先加到主畫面，再開始排', h('ol', {}, h('li', {}, '按 Safari 的「分享」按鈕'), h('li', {}, '選「加入主畫面」'), h('li', {}, '之後都從主畫面的圖示打開')),
      h('p', {}, `iPhone 會把主畫面和 Safari 的資料分開存，而且 Safari 裡超過 7 天沒打開的資料可能被清掉。${state.trips.length ? '已經排好的旅程，請先在下面匯出備份，再到主畫面的版本匯入。' : ''}`));
  }
  return section('放到手機主畫面', h('p', {}, '打開瀏覽器選單，選「安裝應用程式」或「加到主畫面」。以後點圖示就能開，沒有網路也能用。'));
}
