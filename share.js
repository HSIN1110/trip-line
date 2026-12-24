// What can be done with a whole trip: pass it on, put it in the calendar, change it, copy it.
import * as core from './core.js';
import { decodeTrip, encodeTrip, tripCalendar, tripText } from './formats.js';
import { routeMap } from './plan.js';
import { saveFile, send } from './send.js';
import { commit, commitTrip, commitUndoable, go, goHome, newId, state } from './state.js';
import { $dialog, AMOUNT_HELP, dateRange, field, h, installed, menu, onIPhone, openForm, openSheet, openingDay, select, toast } from './ui.js';

// LINE opens links in its own browser, which forgets everything; this parameter asks for the real one.
const shareUrl = (data) => `${location.origin}${location.pathname}?openExternalBrowser=1#/join/${data}`;
// Chat apps cut very long messages off, and a cut link is useless.
const LONGEST = 8000;
const onlyHere = /^(localhost|127\.|\[::1\])/.test(location.hostname);

export function tripMenu(trip) {
  // Started before the tap: phones only open the share menu straight from a tap, not after a wait.
  const making = encodeTrip(trip).then(shareUrl).then((url) => (url.length > LONGEST ? '' : url), () => '');
  let link;
  making.then((url) => { link = url; });
  const withLink = async () => {
    const url = link ?? await making;
    if (url) { send({ title: trip.name, url, copied: onlyHere ? '已複製，但現在只有這台電腦打得開。放上網之後，朋友才點得開。' : undefined }); return; }
    $dialog.close();
    toast('這趟旅程太長，或手機系統太舊，做不成連結。可以改傳文字版。');
  };
  openSheet(trip.name, [menu(
    ['傳連結給朋友', '朋友點開就能加進自己的行程線。含景點和備註，不含花費、清單和重要資訊', withLink],
    ['傳文字版', '每天的時間和景點，適合貼到 LINE 群組', () => send({ title: trip.name, text: tripText(trip) })],
    ['加到手機行事曆', '有填時間的景點會各自變成一個活動，30 分鐘前提醒', () => { $dialog.close(); saveFile(`${trip.name}.ics`, 'text/calendar', tripCalendar(trip)); }],
    ['編輯旅程', '名稱、日期、預算，或刪除', () => editTrip(trip)],
    ['複製成新旅程', '景點和清單照抄，花費不帶過去', () => duplicate(trip)],
  )]);
}

function duplicate(trip) {
  const copy = core.copyTrip(trip, newId);
  $dialog.close();
  const error = commit({ ...state, trips: [...state.trips, copy] });
  if (error) { toast(error); return; }
  go(copy, copy.startDate, 'plan');
  editTrip(copy);
}

export function editTrip(trip) {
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
  openForm({
    title: trip ? '編輯旅程' : '新增旅程',
    submit: trip ? '儲存' : '新增旅程',
    typing: !trip,
    body: [
      field('旅程名稱', 'name', trip?.name ?? '', { maxLength: 60, placeholder: '例如：京都賞楓', ...(!trip && { autofocus: true }) }),
      h('div', { className: 'pair' }, start, end),
      h('div', { className: 'pair' },
        field('總預算', 'budget', trip ? core.amountInput(trip.budget, trip.currency) : '', { inputMode: 'decimal', placeholder: '0' }),
        fixed ? field('幣別（有花費後不能改）', 'currency', trip.currency, { readOnly: true })
          : select('幣別', 'currency', trip?.currency ?? 'TWD', Object.keys(core.DECIMALS).map((c) => [c, c]))),
    ],
    save(data) {
      const budget = core.parseAmount(data.budget || '0', data.currency);
      if (budget === null) return AMOUNT_HELP;
      const dated = trip ? core.withDates(trip, data.startDate, data.endDate) : { id: newId(), startDate: data.startDate, endDate: data.endDate, stops: [], expenses: [] };
      const next = { ...dated, name: data.name.trim(), currency: data.currency, budget };
      const problem = core.tripProblem(next);
      if (problem) return problem;
      if (trip) return commitTrip(next);
      const error = commit({ ...state, trips: [...state.trips, next] });
      if (!error) go(next, openingDay(next), 'plan');
      return error;
    },
    remove: trip && {
      confirm: `確定刪除整趟旅程（${trip.stops.length} 個景點、${trip.expenses.length} 筆花費）`,
      run: () => {
        const error = commitUndoable({ ...state, trips: state.trips.filter((t) => t.id !== trip.id) }, `已刪除「${trip.name}」`);
        if (!error) goHome();
        return error;
      },
    },
  });
}

export function pasteLink() {
  openForm({
    title: '貼上朋友的連結', submit: '打開', typing: true,
    body: [h('label', {}, '連結', h('textarea', { name: 'link', rows: 3, autofocus: true, placeholder: '在聊天裡複製連結，貼在這裡' }))],
    save({ link }) {
      const [, data] = link.match(/#\/join\/([\w-]+)/) ?? [];
      if (!data) return '這不是行程線的分享連結。';
      openShared(data);
      return null;
    },
  });
}

// Someone sent a link: show what is in it before anything is saved.
export async function openShared(data) {
  let trip;
  try { trip = await decodeTrip(data, newId); } catch (error) { toast(error.message); return; }
  const twin = state.trips.some((t) => t.name === trip.name && t.startDate === trip.startDate);
  openSheet(trip.name, [
    h('p', {}, `朋友傳來一趟旅程。${dateRange(trip)}，${trip.stops.length} 個景點${trip.stops.some((s) => s.note) ? '，含備註' : ''}。`),
    routeMap(trip),
    twin ? h('p', { className: 'hint' }, '你已經有一趟同名、同一天出發的旅程。加入後會變成兩趟，不會蓋掉原本的。') : null,
    // iPhones never open a link in the app on the home screen, and that keeps its trips apart from Safari's.
    onIPhone() && !installed() ? h('p', { className: 'hint' }, '主畫面已經有行程線的話，請在聊天裡複製這個連結，再到主畫面的行程線按「貼上朋友的連結」。') : null,
    h('div', { className: 'actions' }, h('button', { type: 'button', className: 'primary', onclick: () => {
      $dialog.close();
      const error = commit({ ...state, trips: [...state.trips, trip] });
      if (error) toast(error);
      else go(trip, openingDay(trip), 'plan');
    } }, '加進我的旅程')),
  ], '不用了');
}
