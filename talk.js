// Saying it instead of tapping: the phone turns speech into words, helper.js finds out what is meant, and this shows what
// will happen before anything does.
import * as core from './core.js';
import { COUNTRIES, HELP_ABROAD } from './countries.js';
import { clockText, spanText } from './day.js';
import { askGoogle, findFood, findSights, whereabouts } from './finder.js';
import { examples, understand } from './helper.js';
import { convert as exchange, editExpense, rateFor } from './money.js';
import { setDone } from './now.js';
import { crossRate, freshRates, freshWeather, knownWeather } from './online.js';
import { askAssistant } from './assist.js';
import { typedItem } from './packing.js';
import { openQuestion } from './picks.js';
import { emergencyNumbers } from './ready.js';
import { tripMenu } from './share.js';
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
    typed = false;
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

  // Whoever types goes on typing: the microphone only opens for those who used it.
  let typed = !Ear;
  const again = () => { answer(tryThese()); say(READY); if (typed) { input.value = ''; input.focus(); } else listen(); };
  const tryThese = (more = false) => h('ol', {}, ...examples(now(), day, more).map((text) => h('li', {}, h('button', { type: 'button', onclick: () => hear(text) }, text))));
  const button = (text, run, className = 'primary') => h('button', { type: 'button', className, onclick: run }, text);
  const actions = (...parts) => h('div', { className: 'actions' }, ...parts.filter(Boolean), button(typed ? '換一句' : '再說一次', again, 'quiet'));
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
    stop({ name, date: on, outside: away, guessed, time = '', stay, kind = '景點', note = '', like, nowhere }) {
      const to = on === '' ? '' : on ?? date;
      const found = h('small', { role: 'status' }, '正在找位置。');
      let spot = null;
      // 回飯店 is where that hotel is.
      const same = like ? spotted(like) : null;
      const looking = (same?.lat != null ? Promise.resolve({ lat: same.lat, lng: same.lng, detail: '和你訂的那間同一個位置' }) : nowhere ? Promise.resolve(null) : whereabouts(now(), name)).then((place) => { spot = place; found.textContent = place ? place.detail : '找不到位置，加進去之後可以再標。'; });
      const place = () => ({ ...(kind !== '景點' && { kind }), ...(stay && { stay }) });
      answer(
        words([to ? nameDay(to) : '先收藏，之後再排', away ? `「${away}」不在這趟旅程裡，先放這天` : '', guessed ? '還沒出發，所以從現在打開的這天算' : ''].filter(Boolean).join('。')),
        h('p', { className: 'heard' }, time ? h('time', {}, time) : null, h('strong', {}, name), stay ? `待 ${spanText(stay)}` : '', found, note ? h('small', {}, `備註：${note}`) : null),
        actions(button('加進去', async ({ currentTarget }) => {
          currentTarget.disabled = true;
          await Promise.race([looking, new Promise((resolve) => { setTimeout(resolve, 2500); })]);
          const { ideas = [], ...rest } = now();
          const item = { id: newId(), name, lat: spot?.lat ?? null, lng: spot?.lng ?? null, note, ...place(), ...(spot?.url && { url: spot.url }), ...(spot?.country && { country: spot.country }) };
          if (to) doIt({ ...rest, ...(ideas.length && { ideas }), stops: core.saveStop(rest.stops, { ...item, date: to, time }) }, `「${name}」加到 ${dayLabel(to)}${time ? ` ${time}` : ''}`);
          else doIt({ ...rest, ideas: [...ideas, item] }, `「${name}」放到收藏了`);
          if (to && to !== date) go(now(), to, 'plan');
        }), button('改一下', () => editStop(now(), { date: to, time, name, note, ...place(), ...(spot && { lat: spot.lat, lng: spot.lng }) }, { seek: !spot }), 'soft')));
    },
    // Several at once: all of them are shown, where they will be, and saved together.
    stops({ stops }) {
      const away = stops.find((one) => one.outside)?.outside;
      const plans = stops.map((one) => ({ ...one, to: one.date || date || day, old: one.stop ? spotted(one.stop) : null, about: h('small', {}) }));
      const days = new Set(plans.map(({ to }) => to));
      const say = (plan) => {
        const { old, to, there, spot, looked, nowhere, note } = plan;
        const where = there ? '已經排好了，不會再加' : old ? `已經有了，從 ${old.date ? dayLabel(old.date) : '收藏'} 移過來` : nowhere ? '還沒選店，之後用「附近好吃的」找' : !looked ? '正在找位置。' : spot ? spot.detail : '找不到位置，加進去之後可以再標。';
        plan.about.textContent = [days.size > 1 ? dayLabel(to) : '', where, note ? `備註：${note}` : ''].filter(Boolean).join('　');
      };
      plans.forEach(say);
      const looking = (async () => { for (const plan of plans) if (!plan.old && !plan.nowhere) { plan.spot = await whereabouts(now(), plan.name); plan.looked = true; say(plan); } })();
      const fresh = plans.filter(({ there }) => !there);
      answer(words([days.size === 1 ? nameDay(plans[0].to) : `${plans.length} 站，分在 ${days.size} 天`, away ? `「${away}」不在這趟旅程裡，先放這天` : ''].filter(Boolean).join('。')),
        h('ol', { className: 'reading' }, ...plans.map((plan) => h('li', {}, h('time', {}, plan.time ?? ''), h('span', {}, h('strong', {}, plan.name), plan.stay ? `　待 ${spanText(plan.stay)}` : '', plan.about)))),
        actions(fresh.length ? button(fresh.length > 1 ? `${fresh.length} 站都加進去` : '加進去', async ({ currentTarget }) => {
          currentTarget.disabled = true;
          currentTarget.textContent = '正在找位置…';
          await Promise.race([looking, new Promise((resolve) => { setTimeout(resolve, 9000); })]);
          if (!currentTarget.isConnected) return;
          const { ideas = [], ...rest } = now();
          let { stops: next } = rest;
          for (const { name, to, time = '', stay, kind = '景點', note = '', old, spot } of fresh) {
            const item = old ? { ...old, date: to, time: time || old.time || '', ...(stay && { stay }) }
              : { id: newId(), name, date: to, time, lat: spot?.lat ?? null, lng: spot?.lng ?? null, note, ...(kind !== '景點' && { kind }), ...(stay && { stay }), ...(spot?.url && { url: spot.url }), ...(spot?.country && { country: spot.country }) };
            next = core.saveStop(next, item);
          }
          const left = ideas.filter((idea) => !fresh.some(({ old }) => old?.id === idea.id));
          doIt({ ...rest, ...(left.length && { ideas: left }), stops: next }, `已排好 ${fresh.length} 站`);
          if (currentTarget.isConnected) currentTarget.textContent = '再試一次';
          else if (days.size === 1 && plans[0].to !== date) go(now(), plans[0].to, 'plan');
        }) : button('看那一天', close(() => go(now(), plans[0].to, 'plan')))));
    },
    each({ pieces }) {
      say('一次做一件');
      answer(words('這句有好幾件事。點一下，先做哪一件：'), h('ol', {}, ...pieces.map((text) => h('li', {}, h('button', { type: 'button', onclick: () => hear(text) }, text)))));
    },
    help() { say('這些都可以說'); answer(tryThese(true)); },
    sos() {
      say('先打電話');
      const numbers = emergencyNumbers(now());
      answer(...(numbers.length ? numbers : [words('還不知道這趟在哪個國家。很多國家用手機都可以撥 112。到「更多」的「編輯旅程」選好目的地，這裡就會是當地的電話。'),
        h('div', { className: 'ready-numbers' }, h('a', { href: 'tel:112' }, h('b', {}, '112'), '緊急電話'), ...HELP_ABROAD.map(({ name, phone }) => h('a', { href: `tel:${phone.replace(/[^+\d]/g, '')}` }, h('b', { style: 'font-size:20px' }, phone), name)))]), actions(button('看緊急聯絡', close(() => go(now(), day, 'ready')), 'soft')));
    },
    open: ({ tab }) => { $dialog.close(); go(now(), day, tab); },
    menu: () => tripMenu(now()),
    budget({ amount: figure, said }) {
      const { budget, currency } = now();
      const amount = core.parseAmount(String(figure), currency);
      if (amount === null) { REPLIES.ask({ said }); return; }
      answer(words(budget ? `預算從 ${core.formatAmount(budget, currency)} 改成` : '這趟的預算設成'), h('p', { className: 'heard' }, h('strong', {}, core.formatAmount(amount, currency))), actions(button('就這樣改', () => doIt({ ...now(), budget: amount }, `預算改成 ${core.formatAmount(amount, currency)}`))));
    },
    async convert({ amount: figure, from, to }) {
      const { currency, place } = now();
      const source = from ?? (currency === 'TWD' ? COUNTRIES[place?.country]?.currency : currency) ?? 'USD';
      const target = to ?? (source === 'TWD' ? (currency === 'TWD' ? COUNTRIES[place?.country]?.currency ?? 'USD' : currency) : 'TWD');
      const amount = core.parseAmount(String(figure), source) ?? Math.round(figure * 10 ** core.DECIMALS[source]);
      const text = h('p', { className: 'heard', role: 'status' }, '正在查匯率。');
      answer(text, actions());
      const rate = () => (target === currency ? rateFor(now(), source) : crossRate(source, target));
      if (!rate()) await freshRates().catch(() => false);
      const found = source === target ? 1 : rate();
      text.replaceChildren(...(found ? [h('strong', {}, core.formatAmount(exchange(amount, source, target, found), target)), h('small', {}, `${core.formatAmount(amount, source)}，匯率 ${Number(found.toPrecision(4))}。刷卡和換錢會有一點差。`)] : [h('strong', {}, '還查不到'), h('small', {}, '連上網路後再試一次。')]));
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
    weather({ date: on = day, outside: away }) {
      const spot = now().stops.find((s) => s.date === on && s.lat !== null) ?? now().stops.find((s) => s.lat !== null) ?? trip.place;
      const text = h('p', { className: 'heard', role: 'status' }, '正在查天氣。');
      const show = (weather) => text.replaceChildren(...(weather ? [icon(weather.icon), h('strong', {}, `${weather.sky} ${Math.round(weather.min)}–${Math.round(weather.max)}°`), h('small', {}, Number.isFinite(weather.rain) ? `降雨機率 ${weather.rain}%` : '')] : [h('strong', {}, '還查不到'), h('small', {}, spot ? '天氣預報只看得到 16 天內。' : '先排一個有地圖位置的景點，才知道要查哪裡。')]));
      answer(words(away ? `「${away}」不在這趟旅程裡。${nameDay(on)}：` : nameDay(on)), text, actions());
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
    move({ stop: id, date: on, time, stay, outside: away, again: twice }) {
      const stop = spotted(id);
      if (away) { answer(words(`「${away}」不在這趟旅程裡。`), actions()); return; }
      const next = { ...stop, date: on ?? stop.date ?? day, time: time ?? stop.time ?? '', ...(stay && { stay }) };
      const kept = !stop.date;
      const longer = stay ? `待 ${spanText(stay)}` : '';
      answer(words(`從 ${kept ? '收藏' : [dayLabel(stop.date), stop.time, stay && stop.stay ? `待 ${spanText(stop.stay)}` : ''].filter(Boolean).join(' ')} 改${time || on || kept ? '到' : '成'}`), h('p', { className: 'heard' }, next.time ? h('time', {}, next.time) : null, h('strong', {}, stop.name), longer, h('small', {}, nameDay(next.date))), actions(button('就這樣改', () => {
        const { ideas = [], ...rest } = now();
        const left = ideas.filter((idea) => idea.id !== id);
        const moved = core.saveStop(rest.stops, next);
        doIt({ ...rest, ...(left.length && { ideas: left }), stops: time ? core.sortByTime(moved, next.date) : moved }, time || on || kept ? `「${stop.name}」改到 ${dayLabel(next.date)}${next.time ? ` ${next.time}` : ''}` : `「${stop.name}」改成${longer}`);
      }), twice ? button('另外再排一次', () => REPLIES.stop({ name: twice, date: on ?? stop.date, time, stay, kind: stop.kind }), 'soft') : null));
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
  const form = h('form', { className: 'with-button', noValidate: true, onsubmit: (event) => { event.preventDefault(); stopListening(); typed = true; if (input.value.trim()) hear(input.value); else { say(READY); input.focus(); } } }, input, h('button', { className: 'primary' }, '送出'));
  openSheet('用講的', [h('div', { className: 'talk', style: `--line:${date ? dayColor(trip, date) : '#7a5200'}` }, board, mic, Ear ? null : words(KEYBOARD), form, reply, words('說話由手機或瀏覽器轉成文字；行程留在這支手機，不會傳出去。'))]);
  answer(tryThese());
  $dialog.addEventListener('close', stopListening, { once: true });
}
