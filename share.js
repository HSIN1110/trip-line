// What can be done with a whole trip: pass it on, put it in the calendar, change it, copy it.
import { askAssistant } from './assist.js';
import * as core from './core.js';
import { COUNTRIES } from './countries.js';
import { decodeTrip, encodeTrip, tripCalendar, tripText } from './formats.js';
import { showRecap } from './memories.js';
import { photosIn } from './photos.js';
import { photoField, photoReady } from './pictures.js';
import { coverFor, drawn, printLook } from './look.js';
import { findDestination } from './places.js';
import { routeMap } from './plan.js';
import { MOVES } from './routes.js';
import { saveFile, send } from './send.js';
import { commit, commitTrip, go, goHome, newId, state } from './state.js';
import { COVERS, THEMES } from './themes.js';
import { LISTS } from './vault.js';
import { throwAway } from './vaultviews.js';
import { fileName, publicName, publicTitle, publicTrip } from './wording.js';
import { $dialog, AMOUNT_HELP, chips, dateRange, field, h, icon, installed, menu, onIPhone, onPhone, openForm, openingDay, openSheet, select, toast, dayLabel, linked, today } from './ui.js';

// LINE opens links in its own browser, which forgets everything; this parameter asks for the real one.
const shareUrl = (data, kind) => `${location.origin}${location.pathname}?openExternalBrowser=1#/${kind}/${data}`;
// Chat apps cut very long messages off, and a cut link is useless.
const LONGEST = 8000;
const onlyHere = /^(localhost|127\.|\[::1\])/.test(location.hostname);

export function tripMenu(trip) {
  openSheet(trip.name, [menu(
    ['分享', '連結、文字、圖片或 PDF 手冊', () => shareSheet(trip)],
    ['請 AI 幫忙排行程', '用你自己的 ChatGPT 等 AI，不用付費', () => askAssistant(trip)],
    ['加到手機行事曆', '有填時間的景點會各自變成一個活動，30 分鐘前提醒', () => { $dialog.close(); saveFile(`${fileName(trip.name)}.ics`, 'text/calendar', tripCalendar(trip)); }],
    trip.startDate <= today() ? ['旅程回顧', '去了哪些地方、花了多少、照片和日記', () => showRecap(trip)] : null,
    ['編輯旅程', '名稱、日期、目的地、預算、封面，或刪除', () => editTrip(trip)],
    ['複製成新旅程', '景點和清單照抄，花費不帶過去', () => duplicate(trip)],
  )]);
}

// One day of a trip, as a small trip of its own.
export function shareDay(trip, date) {
  const number = core.tripDays(trip).indexOf(date) + 1;
  shareSheet({ ...trip, name: `${trip.name}（第 ${number} 天）`, startDate: date, endDate: date, stops: trip.stops.filter((s) => s.date === date), expenses: [], payments: [], bookings: [] }, { day: true, whole: trip });
}

// `whole` is the trip that a single day was taken from.
function shareSheet(trip, { day = false, whole = trip, notes = false } = {}) {
  // People write codes into notes, and an address may lead to a booking. Both only go along when someone says so, and then
  // without what looks private.
  const versions = [false, true].map((along) => {
    const plan = publicTrip(trip, { notes: along });
    // Started before the tap: phones only open the share menu straight from a tap, not after a wait.
    const version = { plan, data: encodeTrip(plan).catch(() => '') };
    version.data.then((text) => { version.ready = text; });
    return version;
  });
  const noted = versions[1].plan.stops.filter((s) => s.note || s.url);
  const what = [noted.some((s) => s.note) ? '備註' : '', noted.some((s) => s.url) ? '網址' : ''].filter(Boolean).join('和');
  const tick = h('input', { type: 'checkbox', name: 'notes', checked: notes });
  const chosen = () => versions[Number(tick.checked)];
  const withLink = (kind, which = chosen) => async () => {
    const { ready, data } = which();
    const text = ready ?? await data;
    const url = text && shareUrl(text, kind);
    if (url && url.length <= LONGEST) { send({ title: chosen().plan.name, url, copied: onlyHere ? '已複製，但現在只有這台電腦打得開。放上網之後，朋友才點得開。' : undefined }); return; }
    $dialog.close();
    toast(NO_LINK);
  };
  const withText = () => send({ title: chosen().plan.name, text: tripText(publicTrip(trip)) });
  const look = h('button', { type: 'button', className: 'soft', onclick: async () => {
    const shown = chosen(); // and this one is sent, whatever is ticked by then
    const text = await shown.data;
    // Out of the very link, so that it cannot show anything else than what a friend gets.
    const got = shareUrl(text, 'join').length <= LONGEST ? await decodeTrip(text, newId).catch(() => null) : null;
    if (!$dialog.open || !look.isConnected) return;
    showPreview({
      trip, whole, got, plan: shown.plan, sendText: withText, sendLink: withLink('join', () => shown), back: () => shareSheet(trip, { day, whole, notes: shown === versions[1] }),
    });
  } }, '先看朋友會看到什麼');
  openSheet(`分享${day ? '這一天' : '旅程'}`, [
    h('p', { className: 'when' }, '會帶出景點和時間，不含花費、清單、訂位、照片、日記和重要資訊。'),
    noted.length ? h('label', { className: 'check' }, tick, h('span', {}, `連${what}一起傳`)) : null,
    noted.length ? h('p', { className: 'hint' }, '看起來像電話、代號、密碼或個人訂單網址的會先拿掉，但不一定抓得乾淨，請先看過。') : null,
    h('div', { className: 'softs' }, look),
    menu(
      ['傳連結給朋友', '朋友點開就能看，也能加進自己的行程線', withLink('join')],
      ['傳只能看的連結', '點開就能看，沒有加進去的按鈕', withLink('view')],
      ['傳文字版', '每天的時間和景點，適合貼到 LINE 群組', withText],
      ['做成圖片', '一張好看的行程圖，直接傳給大家', () => makePictures(chosen().plan)],
      day ? null : ['做成 PDF 手冊', '可以列印，也能在手機上翻', () => askBooklet(trip, chosen().plan)],
    )]);
}

const NO_LINK = '這趟旅程太長，做不成連結。可以改傳文字版。';
// `got` is the trip as it comes out of the link, or null when there can be none.
function showPreview({ trip, whole, plan, got, sendLink, sendText, back }) {
  const button = (label, run) => h('button', { type: 'button', className: 'primary', onclick: run }, label);
  const link = h('div', {},
    got ? h('div', { className: 'friend' }, h('h3', {}, got.name), ...arrived(got, true)) : h('p', { className: 'hint' }, NO_LINK),
    got && isLong(got) ? h('p', { className: 'hint' }, '景點比較多，朋友那邊會先收起來，點「每天的行程」才展開。') : null,
    ...(got ? [h('p', { className: 'hint' }, `朋友按「加進我的旅程」後會有自己的一份${takenAlong(got)}。只能看的連結沒有這個按鈕。`)] : []),
    ...staying(trip, whole, plan), h('div', { className: 'actions' }, got ? button('傳連結給朋友', sendLink) : null, h('button', { type: 'button', className: 'outline', onclick: back }, '回上一步')));
  const text = h('div', { hidden: true }, h('div', { className: 'friend plain-text' }, tripText(publicTrip(trip))),
    ...staying(trip, whole), h('div', { className: 'actions' }, button('傳文字版', sendText), h('button', { type: 'button', className: 'outline', onclick: back }, '回上一步')));
  const kinds = chips('朋友收到的', 'kind', [['link', '連結打開後'], ['text', '文字版']], ['link']);
  const both = h('div', {}, link, text);
  kinds.addEventListener('change', ({ target }) => {
    // The sheet stays as high as it is, or what was just tapped would move away.
    both.style.minHeight = `${both.offsetHeight - ($dialog.scrollHeight - $dialog.clientHeight)}px`;
    link.hidden = target.value !== 'link';
    text.hidden = !link.hidden;
  });
  openSheet('朋友會看到這樣', [kinds, both]);
}

// What of a shared trip only shows once it was added.
function takenAlong(trip) {
  const some = (...keys) => trip.stops.some((stop) => keys.some((key) => stop[key] !== undefined));
  const parts = [some('stay') && '停留時間', some('open', 'close', 'shut') && '營業時間', (trip.by || some('by', 'ride')) && '交通方式', trip.place && '目的地', (trip.cover || trip.theme) && '封面和顏色'].filter(Boolean);
  return parts.length ? `，還會帶上${parts.join('、')}` : '';
}

// What does not go to others, in words. `plan` is what goes, or nothing for the text, which has neither notes nor addresses.
function staying(trip, whole, plan) {
  const bare = (note) => note.replace(/\s+/g, '').replace(/[，；,;]$/, '');
  const left = trip.stops.map((stop, i) => ({ name: stop.name, renamed: publicName(stop.name, stop.kind) !== stop.name.replace(/\s+/g, ' ').trim(), note: bare(stop.note) !== bare(plan?.stops[i].note ?? ''), url: Boolean(stop.url && !plan?.stops[i].url) }));
  const sent = plan?.stops.some((stop) => stop.note || stop.url);
  const [notes, urls] = ['note', 'url'].map((key) => left.filter((stop) => stop[key]).length);
  const photos = photosIn(whole).length;
  const all = [!sent && notes ? `${notes} 站的備註` : '', !sent && urls ? `${urls} 個網址` : '',
    ...Object.entries(LISTS).map(([key, words]) => (key !== 'stops' && whole[key]?.length ? `${whole[key].length} ${words}` : '')),
    photos ? `${photos} 張照片` : '', whole.budget ? '預算' : '', whole.memo ? '重要資訊' : ''].filter(Boolean);
  const cut = left.filter((stop) => stop.renamed || (sent && (stop.note || stop.url))).map((stop) => stop.name);
  const title = publicTitle(trip.name);
  return [
    title === trip.name.trim() ? null : h('p', { className: 'hint' }, `旅程名稱裡的代號也先拿掉，朋友看到的是「${title}」。`),
    cut.length ? h('p', { className: 'hint' }, `這些站裡像代號、電話或訂單網址的內容，已經先拿掉：${cut.slice(0, 4).join('、')}${cut.length > 4 ? `等 ${cut.length} 站` : ''}。`) : null,
    all.length ? h('p', { className: 'hint' }, `留在你這裡，不會傳出去：${all.join('、')}。`) : null,
  ].filter(Boolean);
}

function duplicate(trip) {
  const copy = core.copyTrip(trip, newId);
  $dialog.close();
  const error = commit({ ...state, trips: [...state.trips, copy] });
  if (error) { toast(error); return; }
  go(copy, copy.startDate, 'plan');
  editTrip(copy);
}

const METHOD_NAMES = [['', '自動'], ...core.MOVES.map((by) => [by, MOVES[by].label, by])];

export function editTrip(trip) {
  const id = trip?.id ?? newId();
  // Without a max, Chrome lets the year run to six digits when a date is typed.
  const day = { type: 'date', max: '9999-12-31' };
  const start = field('出發', 'startDate', trip?.startDate ?? '', day);
  const end = field('回程', 'endDate', trip?.endDate ?? '', day);
  const [startInput, endInput] = [start, end].map((label) => label.querySelector('input'));
  // The return date moves along only until someone sets it. Measured from the saved trip, because a date
  // picker reports every turn of its wheel. On a new trip it starts at the departure: iPhones would open it on today.
  let follows = true;
  endInput.addEventListener('change', () => { follows = false; });
  startInput.addEventListener('change', () => { if (follows) endInput.value = trip ? core.movedEnd(trip, startInput.value) : startInput.value; });
  const fixed = trip?.expenses.length || trip?.payments?.length;
  const money = fixed ? field('幣別（有花費後不能改）', 'currency', trip.currency, { readOnly: true })
    : select('幣別', 'currency', trip?.currency ?? 'TWD', Object.keys(core.DECIMALS).map((c) => [c, c]));
  const goal = destination(trip?.place ?? null, (place) => {
    const code = COUNTRIES[place.country]?.currency;
    const input = money.querySelector('select');
    if (trip || !code || !input || input.value === code) return '';
    input.value = code;
    return `幣別先改成 ${code}，可以再換。`;
  });
  const photo = photoField(trip?.photo ? [trip.photo] : [], '用自己的照片當封面', 1);
  const covers = h('fieldset', { className: 'chips covers' }, h('legend', {}, '封面插畫'), ...[['', '自動'], ...COVERS.map((cover) => [cover.key, cover.name, drawn(cover)])].map(([key, name, style]) => h('label', {},
    h('input', { type: 'radio', name: 'cover', value: key, checked: key === (trip?.cover ?? '') }), h('span', { style: style ?? '' }, h('b', {}, name)))));
  // What "automatic" comes to depends on what the form says by now.
  const showAuto = ({ target }) => {
    if (!target.open) return;
    const { name, startDate } = Object.fromEntries(new FormData(target.closest('form')));
    const cover = coverFor({ id, name, startDate, stops: trip?.stops ?? [], ...(goal.place() && { place: goal.place() }) });
    covers.querySelector('span').style.cssText = drawn(cover);
  };
  const themes = h('fieldset', { className: 'chips themes' }, h('legend', {}, '顏色'), ...THEMES.map(({ key, name, light }) => h('label', {},
    h('input', { type: 'radio', name: 'theme', value: key, checked: key === (trip?.theme ?? THEMES[0].key) }), h('span', {}, light ? h('i', { style: `background:linear-gradient(${light['--coach']} 55%, ${light['--cream']} 0)` }) : null, name))));
  openForm({
    title: trip ? '編輯旅程' : '新增旅程',
    submit: trip ? '儲存' : '新增旅程',
    typing: !trip,
    body: [
      field('旅程名稱', 'name', trip?.name ?? '', { maxLength: 60, placeholder: '例如：京都賞楓', autocomplete: 'off', ...(!trip && { autofocus: true }) }),
      goal.node,
      h('div', { className: 'pair' }, start, end),
      h('div', { className: 'pair' }, field('總預算（可不填）', 'budget', trip?.budget ? core.amountInput(trip.budget, trip.currency) : '', { inputMode: 'decimal', autocomplete: 'off', placeholder: '0' }), money),
      h('details', { className: 'extra', ontoggle: showAuto }, h('summary', {}, '封面、顏色和交通方式'), covers, photo.node, themes, chips('平常怎麼移動', 'by', METHOD_NAMES, [trip?.by ?? ''])),
    ],
    save(data) {
      const budget = core.parseAmount(data.budget || '0', data.currency);
      if (budget === null) return AMOUNT_HELP;
      const problem = goal.problem();
      if (problem) return problem;
      const dated = trip ? core.withDates(trip, data.startDate, data.endDate) : { id, startDate: data.startDate, endDate: data.endDate, stops: [], expenses: [] };
      const { place: _, cover, theme, by, photo: __, rates, ...rest } = dated;
      const [own] = photo.ids();
      const next = {
        ...rest, name: data.name.trim(), currency: data.currency, budget, ...(goal.place() && { place: goal.place() }),
        ...(data.cover && { cover: data.cover }), ...(data.theme && data.theme !== THEMES[0].key && { theme: data.theme }), ...(data.by && { by: data.by }), ...(own && { photo: own }),
        // Rates set by hand say what other money is worth in the money of the trip, so they go when that changes.
        ...(rates && data.currency === trip.currency && { rates }),
      };
      const wrong = core.tripProblem(next);
      if (wrong) return wrong;
      // A trip that keeps its length takes its diary along.
      const written = trip && core.tripDays(trip).length !== core.tripDays(next).length ? core.diaryLeftOut(trip, next) : [];
      if (written.length) return `新日期會少掉有寫日記的 ${written.map(core.shortDate).join('、')}。請先把那幾天的日記存到別處並清空，再縮短旅程。`;
      if (trip) return commitTrip(next);
      const error = commit({ ...state, trips: [...state.trips, next] });
      if (!error) go(next, openingDay(next), 'plan');
      return error;
    },
    remove: trip && {
      confirm: `確定刪除整趟旅程（${trip.stops.length} 個景點、${trip.expenses.length} 筆花費）`,
      run: () => {
        const error = throwAway(trip);
        if (!error) goHome();
        return error;
      },
    },
  });
}

// Where the trip goes: it opens the map there, helps the search, and tells the currency and emergency numbers.
function destination(start, onChoose) {
  let place = start;
  const name = field('目的地（可不填）', 'goal', start?.name ?? '', { maxLength: 80, placeholder: '城市或國家，例如：東京', autocomplete: 'off' });
  const input = name.querySelector('input');
  const status = h('p', { role: 'status', className: 'hint' });
  const results = h('ul');
  const choose = (found) => {
    place = { name: found.name, lat: found.lat, lng: found.lng, ...(found.country && { country: found.country }), ...(found.box && { box: found.box }) };
    input.value = found.name;
    results.replaceChildren();
    status.textContent = [`已選：${found.detail}。`, onChoose(place)].join('');
  };
  const find = h('button', { type: 'button', className: 'soft', onclick: async () => {
    const query = input.value.trim();
    if (!query) { status.textContent = '先輸入城市或國家。'; return; }
    find.disabled = true;
    status.textContent = '正在找。';
    let problem = '';
    const places = await findDestination(query).catch((error) => { problem = error.message; return null; });
    find.disabled = false;
    if (query !== input.value.trim()) return;
    if (places?.length === 1) { choose(places[0]); return; }
    status.textContent = places ? (places.length ? '點一下，選這個地方：' : '找不到這個地方，換個寫法試試。') : /[一-鿿]/.test(problem) ? problem : '現在查不到，請檢查網路。目的地可以之後再填。';
    results.replaceChildren(...(places ?? []).map((found) => h('li', {}, h('button', { type: 'button', onclick: () => choose(found) }, h('b', {}, icon('now')), h('span', {}, h('strong', {}, found.name), found.detail)))));
  } }, '找');
  input.addEventListener('input', () => { if (place && input.value.trim() !== place.name) { place = null; status.textContent = ''; } results.replaceChildren(); });
  // Enter looks it up instead of sending the whole form. The one that only picks the characters comes as 229.
  input.addEventListener('keydown', (event) => { if (event.key === 'Enter' && event.keyCode !== 229 && input.value.trim() && !place) { event.preventDefault(); find.click(); } });
  return {
    node: h('div', { className: 'place goal' }, h('div', { className: 'with-button' }, name, find), status, results),
    place: () => place,
    problem: () => (input.value.trim() && !place ? '目的地還沒選好。按「找」選一個，或先清空。' : null),
  };
}

export function pasteLink() {
  openForm({
    title: '貼上朋友的連結', submit: '打開', typing: true,
    body: [h('label', {}, '連結', h('textarea', { name: 'link', rows: 3, autofocus: true, placeholder: '在聊天裡複製連結，貼在這裡' }))],
    save({ link }) {
      const [, kind, data] = link.match(/#\/(join|view)\/([\w-]+)/) ?? [];
      if (!data) return '這不是行程線的分享連結。';
      openShared(data, { onlyLook: kind === 'view' });
      return null;
    },
  });
}

// Someone sent a link: show what is in it before anything is saved.
export async function openShared(data, { onlyLook = false } = {}) {
  let trip;
  try { trip = await decodeTrip(data, newId); } catch (error) { toast(error.message); return; }
  const twin = state.trips.some((t) => t.name === trip.name && t.startDate === trip.startDate);
  openSheet(trip.name, [
    ...arrived(trip),
    twin && !onlyLook ? h('p', { className: 'hint' }, '你已經有一趟同名、同一天出發的旅程。加入後會變成兩趟，不會蓋掉原本的。') : null,
    // iPhones never open a link in the app on the home screen, and that keeps its trips apart from Safari's.
    !onlyLook && onIPhone() && !installed() ? h('p', { className: 'hint' }, '主畫面已經有行程線的話，請在聊天裡複製這個連結，再到主畫面的行程線按「貼上朋友的連結」。') : null,
    onlyLook ? null : h('div', { className: 'actions' }, h('button', { type: 'button', className: 'primary', onclick: () => {
      $dialog.close();
      const error = commit({ ...state, trips: [...state.trips, trip] });
      if (error) toast(error);
      else go(trip, openingDay(trip), 'plan');
    } }, '加進我的旅程')),
  ], onlyLook ? '看完了' : '不用了');
}

const isLong = (trip) => trip.stops.length > 12;
// What a link says about its trip, for the friend and for whoever looks at it before sending.
const arrived = (trip, open = !isLong(trip)) => [
  h('p', {}, `朋友傳來一趟旅程。${dateRange(trip)}，${trip.stops.length} 個景點${trip.stops.some((s) => s.note) ? '，含備註' : ''}。`),
  routeMap(trip),
  reading(trip, open),
];

// The whole plan to read, day by day.
const reading = (trip, open) => h('details', { className: 'extra', open }, h('summary', {}, '每天的行程'), ...core.tripDays(trip).map((date, i) => {
  const stops = trip.stops.filter((s) => s.date === date);
  return stops.length ? h('section', {}, h('h3', {}, `第 ${i + 1} 天 ${dayLabel(date)}`), h('ol', { className: 'reading' }, ...stops.map((s) => h('li', {}, h('time', {}, s.time), h('span', {}, h('strong', {}, s.name), s.note ? h('small', {}, ...linked(s.note)) : null, s.url ? h('small', {}, ...linked(s.url)) : null))))) : null;
}).filter(Boolean));

// What others get has a drawing on its cover. The own photo takes its place only when someone asks for it here.
const coverChoice = (trip, own, again) => (trip.photo ? [
  h('p', { className: 'hint' }, own ? '封面是你的照片，收到的人都看得到。' : '封面用插畫，沒有放你的照片。'),
  h('div', { className: 'softs' }, h('button', { type: 'button', className: 'soft', onclick: () => again({ own: !own }) }, own ? '改用插畫當封面' : '改放我的封面照片')),
] : []);

// Drawn first, sent with a second tap: phones only open the share menu straight from a tap.
async function makePictures(trip, { own = false } = {}) {
  openSheet('做成圖片', [h('p', { role: 'status' }, '正在畫圖，請等一下。')], '取消');
  const sheet = $dialog.firstChild;
  try {
    const { tripPictures } = await import('./poster.js');
    if (own) await photoReady(trip.photo);
    const pictures = await tripPictures(trip, { look: printLook(trip, { own }) });
    if ($dialog.open && $dialog.firstChild === sheet) offerFiles('行程圖片', pictures.map(({ name, blob }) => new File([blob], name, { type: blob.type })), { show: true, cover: coverChoice(trip, own, (choice) => makePictures(trip, choice)) });
  } catch { if ($dialog.open && $dialog.firstChild === sheet) { $dialog.close(); toast('這支手機畫不出圖片，可以改傳文字版。'); } }
}
// Codes, phone numbers and the door code are for the bag, not for everybody.
function askBooklet(trip, plan) {
  openSheet('做成 PDF 手冊', [menu(
    ['傳給別人', plan.stops.some((s) => s.note) ? '每天的行程，和剛才勾選的備註' : '每天的行程，不含備註', () => makeBooklet(plan)],
    ['自己帶著', '再加上備註、訂位代號、清單、聯絡人和重要資訊', () => makeBooklet(trip, { own: true, all: true })],
  )]);
}
async function makeBooklet(trip, { own = false, all = false } = {}) {
  openSheet('做成 PDF 手冊', [h('p', { role: 'status' }, '正在排版，天數多的話要等幾秒。')], '取消');
  const sheet = $dialog.firstChild;
  try {
    const { tripBooklet } = await import('./poster.js');
    if (own && trip.photo) await photoReady(trip.photo);
    const blob = await tripBooklet(trip, { parts: all ? ['plan', 'bookings', 'checklist', 'contacts'] : ['plan'], look: printLook(trip, { own }) });
    if ($dialog.open && $dialog.firstChild === sheet) offerFiles('旅遊手冊', [new File([blob], `${fileName(trip.name)}.pdf`, { type: 'application/pdf' })], {
      words: all ? '排好了。裡面有訂位代號和重要資訊，留著自己用就好。' : '排好了。只有每天的行程，可以傳給別人。', cover: all ? [] : coverChoice(trip, own, (choice) => makeBooklet(trip, choice)),
    });
  } catch { if ($dialog.open && $dialog.firstChild === sheet) { $dialog.close(); toast('這支手機做不出 PDF，可以改用圖片或文字版。'); } }
}
function offerFiles(title, files, { show = false, words = '', cover = [] }) {
  const urls = files.map((file) => URL.createObjectURL(file));
  $dialog.addEventListener('close', () => setTimeout(() => urls.forEach((url) => URL.revokeObjectURL(url)), 60000), { once: true });
  const shares = onPhone() && navigator.canShare?.({ files });
  openSheet(title, [
    show ? h('div', { className: 'pictures' }, ...urls.map((url, i) => h('img', { src: url, alt: `行程圖片第 ${i + 1} 張` }))) : h('p', {}, words),
    ...cover,
    h('div', { className: 'actions' },
      shares ? h('button', { type: 'button', className: 'primary', onclick: () => navigator.share({ files }).catch(() => { /* closed */ }) }, '傳出去') : null,
      ...files.map((file, i) => h('a', { className: shares ? 'outline' : 'primary', href: urls[i], download: file.name }, files.length > 1 ? `存第 ${i + 1} 張` : '存起來'))),
  ]);
}
