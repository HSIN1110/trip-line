// Saying it instead of tapping: the phone turns speech into words, helper.js finds out what is meant, and this shows what
// will happen before anything does.
import * as core from './core.js';
import { clockText, spanText } from './day.js';
import { askGoogle, findFood, findSights, whereabouts } from './finder.js';
import { examples, understand } from './helper.js';
import { editExpense } from './money.js';
import { setDone } from './now.js';
import { freshWeather, knownWeather } from './online.js';
import { askAssistant } from './assist.js';
import { typedItem } from './packing.js';
import { openQuestion } from './picks.js';
import { commitUndoable, go, newId, state, withTrip } from './state.js';
import { editStop } from './stops.js';
import { $dialog, clock, dayColor, dayLabel, h, icon, openSheet, outside, phaseText, toast, today } from './ui.js';
import { directions, lookUp, planOf } from './ways.js';

const Ear = globalThis.SpeechRecognition ?? globalThis.webkitSpeechRecognition;
const READY = '想做什麼，說一句就好';
// Some phones go on listening for ever when they hear only noise, and never say that it has ended.
const PATIENCE = 15000;
const ASKING = 90000; // Before it begins one may have to read two questions about the microphone.
const KEYBOARD = '點下面的框，再按鍵盤上的麥克風，用講的一樣可以。';
const PROBLEMS = {
  'not-allowed': '沒有開放麥克風。到瀏覽器的網站設定允許「麥克風」，或改用打字。', 'no-speech': '沒有聽到聲音，再說一次。', 'audio-capture': '找不到麥克風。', network: '語音要連上網路才聽得懂。可以先用打字的。',
  'service-not-allowed': KEYBOARD, 'language-not-supported': KEYBOARD,
};

export function openTalk(trip, date) {
  const now = () => state.trips.find((t) => t.id === trip.id) ?? trip;
  const day = date || core.tripDays(trip)[0];
  const board = h('p', { className: 'board', role: 'status' }, READY);
  const say = (text, live = false) => { board.textContent = text; board.toggleAttribute('data-live', live); };
  const reply = h('div', { className: 'reply' });
  // The sheet stands on the lower edge: were it to shrink, the button to stop would move away from the finger that just
  // pressed the one to start.
  const answer = (...parts) => {
    reply.style.minHeight = `${reply.offsetHeight}px`;
    reply.replaceChildren(...parts.filter(Boolean));
    reply.querySelector('.primary, .outline')?.scrollIntoView({ block: 'nearest' });
  };
  const input = h('input', { 'aria-label': '用打字的', placeholder: '或在這裡打字', maxLength: 200, autocomplete: 'off', enterKeyHint: 'send' });
  let ear = null;
  let tired; // the clock that ends listening to nothing

  const mic = h('button', { type: 'button', className: 'signal', hidden: !Ear, onclick: () => (ear ? ear.stop() : listen()) });
  const showMic = (live) => { mic.setAttribute('aria-label', live ? '停' : '開始說話'); mic.replaceChildren(live ? '停' : icon('mic')); };
  function listen() {
    let [words, problem] = ['', ''];
    const wait = (ms) => { clearTimeout(tired); tired = setTimeout(() => { own.stop(); setTimeout(() => own.onend?.(), 2000); }, ms); };
    try { ear = new Ear(); } catch { say(KEYBOARD); input.focus(); return; }
    const own = ear;
    Object.assign(ear, { lang: 'zh-TW', interimResults: true, continuous: false, maxAlternatives: 1 });
    ear.onresult = ({ results }) => { words = [...results].map(([best]) => best.transcript).join(''); say(`${words}…`, true); wait(PATIENCE); };
    ear.onstart = () => wait(PATIENCE);
    ear.onerror = ({ error }) => { problem = error; };
    ear.onend = () => {
      if (ear !== own) return; // Said twice, or too late.
      clearTimeout(tired);
      ear = null;
      showMic(false);
      if (!board.isConnected) return;
      if (words.trim()) { hear(words); return; }
      say(problem === 'aborted' ? READY : PROBLEMS[problem] ?? PROBLEMS['no-speech']);
      if ([PROBLEMS['service-not-allowed'], PROBLEMS['not-allowed'], PROBLEMS.network].includes(PROBLEMS[problem])) input.focus();
    };
    answer();
    say('請說', true);
    showMic(true);
    wait(ASKING);
    try { ear.start(); } catch { ear.onend(); }
  }

  // Closed or typed instead: half a sentence that was heard by then must not do anything any more.
  function stopListening() {
    clearTimeout(tired);
    if (!ear) return;
    const unwanted = ear;
    ear = null;
    unwanted.onresult = unwanted.onerror = unwanted.onend = null;
    unwanted.abort();
    showMic(false);
  }

  const again = () => { answer(tryThese()); say(READY); if (Ear) listen(); else { input.value = ''; input.focus(); } };
  const tryThese = () => h('ol', {}, ...examples(now(), day).map((text) => h('li', {}, h('button', { type: 'button', onclick: () => hear(text) }, text))));
  const button = (text, run, className = 'primary') => h('button', { type: 'button', className, onclick: run }, text);
  const actions = (...parts) => h('div', { className: 'actions' }, ...parts.filter(Boolean), button('再說一次', again, 'quiet'));
  const close = (run) => () => { $dialog.close(); run(); };
  const words = (text) => h('p', { className: 'hint' }, text);
  // Done, with a way back, and ready for the next sentence.
  const doIt = (next, done) => {
    const error = commitUndoable(withTrip(next), done);
    if (error) { toast(error); for (const pressed of reply.querySelectorAll('button:disabled')) pressed.disabled = false; return; }
    say('好了，還要做什麼？');
    input.value = '';
    answer(tryThese());
  };
  const spotted = (id) => [...now().stops, ...(now().ideas ?? [])].find((stop) => stop.id === id);
  const nameDay = (d) => `第 ${core.tripDays(trip).indexOf(d) + 1} 天　${dayLabel(d)}`;

  const REPLIES = {
    nothing() { again(); },
    food: ({ want, near, date: on, time }) => findFood(now(), on ?? spotted(near)?.date ?? date, { want, near, time }),
    sights: ({ look, want, near, date: on }) => findSights(now(), on ?? spotted(near)?.date ?? date, { look, want, near }),
    stop({ name, date: on, outside: away, guessed, time = '', stay, kind }) {
      const to = on === '' ? '' : on ?? date;
      const found = h('small', { role: 'status' }, '正在找位置。');
      let spot = null;
      const looking = whereabouts(now(), name).then((place) => { spot = place; found.textContent = place ? place.detail : '找不到位置，加進去之後可以再標。'; });
      const place = () => ({ ...(kind !== '景點' && { kind }), ...(stay && { stay }) });
      answer(
        words([to ? nameDay(to) : '先收藏，之後再排', away ? `「${away}」不在這趟旅程裡，先放這天` : '', guessed ? '還沒出發，所以從現在打開的這天算' : ''].filter(Boolean).join('。')),
        h('p', { className: 'heard' }, time ? h('time', {}, time) : null, h('strong', {}, name), stay ? `待 ${spanText(stay)}` : '', found),
        actions(button('加進去', async ({ currentTarget }) => {
          currentTarget.disabled = true;
          await Promise.race([looking, new Promise((resolve) => { setTimeout(resolve, 2500); })]);
          const { ideas = [], ...rest } = now();
          const item = { id: newId(), name, lat: spot?.lat ?? null, lng: spot?.lng ?? null, note: '', ...place(), ...(spot?.url && { url: spot.url }), ...(spot?.country && { country: spot.country }) };
          if (to) doIt({ ...rest, ...(ideas.length && { ideas }), stops: core.saveStop(rest.stops, { ...item, date: to, time }) }, `「${name}」加到 ${dayLabel(to)}${time ? ` ${time}` : ''}`);
          else doIt({ ...rest, ideas: [...ideas, item] }, `「${name}」放到收藏了`);
          if (to && to !== date) go(now(), to, 'plan');
        }), button('改一下', () => editStop(now(), { date: to, time, name, ...place(), ...(spot && { lat: spot.lat, lng: spot.lng }) }, { seek: !spot }), 'soft')));
    },
    // Money is shown in its own form first: who paid, and in which currency, is easily heard wrong.
    spend: ({ amount, currency, category, method, note, date: on }) => editExpense(now(), { date: on ?? (core.tripDays(trip).includes(today()) ? today() : day), category, note, ...(method && { method }), typed: { amount: String(amount), currency: currency ?? trip.currency } }),
    left({ date: on }) {
      const { budget, expenses, currency } = now();
      if (on) {
        const that = expenses.filter((e) => e.date === on);
        answer(words(nameDay(on)), h('p', { className: 'heard' }, h('strong', {}, `花了 ${core.formatAmount(that.reduce((sum, e) => sum + e.amount, 0), currency)}`), h('small', {}, `${that.length} 筆`)), actions(button('看預算', close(() => go(now(), on, 'budget')))));
        return;
      }
      const spent = expenses.reduce((sum, e) => sum + e.amount, 0);
      const money = (value) => core.formatAmount(value, currency);
      answer(h('p', { className: 'heard' }, h('strong', {}, budget ? (budget >= spent ? `還剩 ${money(budget - spent)}` : `超過 ${money(spent - budget)}`) : `花了 ${money(spent)}`), h('small', {}, budget ? `已花 ${money(spent)}，預算 ${money(budget)}` : '這趟還沒有設預算')), actions(button('看預算', close(() => go(now(), day, 'budget')))));
    },
    // The form for a whole plan is there already.
    plan: () => askAssistant(now()),
    around({ what }) { answer(h('p', { className: 'heard' }, h('strong', {}, what)), actions(outside(lookUp(what), { className: 'primary' }, '在 Google 地圖找最近的'))); },
    when({ stop: id }) {
      const stop = spotted(id);
      const arrive = stop.date ? planOf(now(), now().stops.filter((s) => s.date === stop.date)).find((entry) => entry.stop.id === id)?.arrive ?? null : null;
      answer(words(stop.date ? nameDay(stop.date) : '還在收藏，沒有排日期'), h('p', { className: 'heard' }, arrive === null ? null : h('time', {}, clockText(arrive)), h('strong', {}, stop.name), arrive === null ? '還沒填時間' : stop.time ? '' : '大約'), actions(stop.date ? button('看那一天', close(() => go(now(), stop.date, 'plan'))) : null));
    },
    countdown() { answer(h('p', { className: 'heard' }, h('strong', {}, phaseText(now())), h('small', {}, `${dayLabel(trip.startDate)}出發`)), actions()); },
    next() {
      const on = core.tripDays(trip).includes(today()) ? today() : day;
      const stops = now().stops.filter((s) => s.date === on);
      const stop = on === today() ? core.nextStop(stops, clock()) : stops[0];
      answer(...(stop ? [words(on === today() ? '下一站' : `還沒出發。${nameDay(on)}的第一站`), h('p', { className: 'heard' }, stop.time ? h('time', {}, stop.time) : null, h('strong', {}, stop.name)), actions(outside(directions(stop, { by: stop.by }), { className: 'primary' }, '導航'), button('看那一天', close(() => go(now(), on, 'plan')), 'soft'))]
        : [h('p', { className: 'heard' }, h('strong', {}, stops.length ? '今天的站都走完了' : '這天還沒有排景點')), actions(button('找景點', () => findSights(now(), on)))]));
    },
    day({ date: on = day, outside: away }) {
      const stops = now().stops.filter((s) => s.date === on);
      answer(words(away ? `「${away}」不在這趟旅程裡。${nameDay(on)}是這樣排的：` : nameDay(on)), stops.length ? h('ol', { className: 'reading' }, ...stops.map((s) => h('li', {}, h('time', {}, s.time), h('span', {}, h('strong', {}, s.name))))) : h('p', {}, '還沒有排景點。'), actions(button('打開這一天', close(() => go(now(), on, 'plan')))));
    },
    weather({ date: on = day }) {
      const spot = now().stops.find((s) => s.date === on && s.lat !== null) ?? now().stops.find((s) => s.lat !== null) ?? trip.place;
      const text = h('p', { className: 'heard', role: 'status' }, '正在查天氣。');
      const show = (weather) => text.replaceChildren(...(weather ? [icon(weather.icon), h('strong', {}, `${weather.sky} ${Math.round(weather.min)}–${Math.round(weather.max)}°`), h('small', {}, Number.isFinite(weather.rain) ? `降雨機率 ${weather.rain}%` : '')] : [h('strong', {}, '還查不到'), h('small', {}, spot ? '天氣預報只看得到 16 天內。' : '先排一個有地圖位置的景點，才知道要查哪裡。')]));
      answer(words(nameDay(on)), text, actions());
      if (!spot) { show(null); return; }
      freshWeather(spot, on, today()).then((weather) => show(weather ?? knownWeather(spot, on)), () => show(knownWeather(spot, on)));
    },
    way({ to, name }) {
      const stop = to ? spotted(to) : name ? null : core.nextStop(now().stops.filter((s) => s.date === (core.tripDays(trip).includes(today()) ? today() : day)), clock());
      if (!stop && !name) { REPLIES.next(); return; }
      answer(h('p', { className: 'heard' }, h('strong', {}, stop?.name ?? name)), actions(outside(stop ? directions(stop, { by: stop.by }) : directions({ name, lat: null }), { className: 'primary' }, '用 Google 地圖帶路'), stop ? null : outside(lookUp(name), { className: 'soft' }, '先看在哪裡')));
    },
    pack({ text }) {
      const item = { id: newId(), ...typedItem(text) };
      answer(words(`準備清單${item.group ? `，${item.group}` : ''}`), h('p', { className: 'heard' }, h('strong', {}, item.text), item.count ? `×${item.count}` : ''),
        actions(button('加進清單', () => doIt({ ...now(), checklist: [...(now().checklist ?? []), item] }, `已加到清單：${item.text}`))));
    },
    move({ stop: id, date: on, time, outside: away }) {
      const stop = spotted(id);
      if (away) { answer(words(`「${away}」不在這趟旅程裡。`), actions()); return; }
      const next = { ...stop, date: on ?? stop.date ?? day, time: time ?? stop.time ?? '' };
      const kept = !stop.date;
      answer(words(`從 ${kept ? '收藏' : [dayLabel(stop.date), stop.time].filter(Boolean).join(' ')} 改到`), h('p', { className: 'heard' }, next.time ? h('time', {}, next.time) : null, h('strong', {}, stop.name), nameDay(next.date)), actions(button('就這樣改', () => {
        const { ideas = [], ...rest } = now();
        const left = ideas.filter((idea) => idea.id !== id);
        const moved = core.saveStop(rest.stops, next);
        doIt({ ...rest, ...(left.length && { ideas: left }), stops: time ? core.sortByTime(moved, next.date) : moved }, `「${stop.name}」改到 ${dayLabel(next.date)}${next.time ? ` ${next.time}` : ''}`);
      })));
    },
    remove({ stop: id }) {
      const stop = spotted(id);
      answer(words([stop.date ? nameDay(stop.date) : '收藏', stop.time].filter(Boolean).join(' ')), h('p', { className: 'heard' }, h('strong', {}, stop.name)), actions(button('刪除', () => {
        const { ideas = [], ...rest } = now();
        const left = ideas.filter((idea) => idea.id !== id);
        doIt({ ...rest, ...(left.length && { ideas: left }), stops: rest.stops.filter((s) => s.id !== id) }, `已刪除「${stop.name}」`);
      }, 'outline')));
    },
    done({ stop: id }) { const stop = spotted(id); setDone(now(), stop, true); say(`到了 ${stop.name}`); answer(tryThese()); },
    ask({ said }) {
      say('這句我不會');
      answer(words(`「${said}」可以拿去問 Google AI，會一起帶上目的地和日期。`), outside(askGoogle(openQuestion(now(), said)), { className: 'outline' }, '拿去問 Google AI'), tryThese());
    },
  };
  function hear(said) {
    const meant = understand(said, { trip: now(), date: day, today: today() });
    say(said);
    input.value = '';
    answer();
    REPLIES[meant.do]({ ...meant, said: said.trim() });
  }

  showMic(false);
  const form = h('form', { className: 'with-button', noValidate: true, onsubmit: (event) => { event.preventDefault(); stopListening(); if (input.value.trim()) hear(input.value); else { say(READY); input.focus(); } } }, input, h('button', { className: 'primary' }, '送出'));
  openSheet('用講的', [h('div', { className: 'talk', style: `--line:${date ? dayColor(trip, date) : '#7a5200'}` }, board, mic, Ear ? null : words(KEYBOARD), form, reply, words('說話由手機或瀏覽器轉成文字；行程留在這支手機，不會傳出去。'))]);
  answer(tryThese());
  $dialog.addEventListener('close', stopListening, { once: true });
}
