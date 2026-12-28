// The budget: how much is left, what it went on, who owes whom, and the form for a cost.
import * as core from './core.js';
import { bars, donut, gauge } from './charts.js';
import { settlementText } from './formats.js';
import { HOME, crossRate, freshRates, ratesDate } from './online.js';
import { photoField } from './pictures.js';
import { expensesCsv, expensesXlsx } from './report.js';
import { saveBlob, saveFile, send } from './send.js';
import { commitTrip, commitUndoable, newId, redraw, withTrip } from './state.js';
import { $dialog, AMOUNT_HELP, chips, colorAt, dayLabel, dayOptions, field, h, icon, menu, openForm, openSheet, outside, select, toast, today } from './ui.js';
import { fileName, publicTitle } from './wording.js';

const NEARLY = .8;
const unit = (currency) => 10 ** core.DECIMALS[currency];
// The amount in another currency, in the smallest unit; null when the rate is not known. 300 × 0.205 comes out a hair
// under 61.5, so the last digits, which are not real, go first.
export const convert = (amount, from, to, rate) => (rate > 0 ? Math.round(Number((amount / unit(from) * rate * unit(to)).toPrecision(14))) : null);
// What one unit is worth in the money of the trip: as set by hand, or today's rate.
export const rateFor = (trip, currency) => trip.rates?.[currency] ?? crossRate(currency, trip.currency);

const about = (amount, trip) => {
  const home = trip.currency === HOME ? null : convert(amount, trip.currency, HOME, trip.rates?.[HOME] ? 1 / trip.rates[HOME] : crossRate(trip.currency, HOME));
  return home === null ? '' : `約 ${core.formatAmount(home, HOME)}`;
};

export function budgetView(trip, date) {
  const { spent, remaining, byCategory } = core.budgetSummary(trip);
  const money = (amount) => core.formatAmount(amount, trip.currency);
  // Without a budget there is nothing to overspend.
  const planned = trip.budget > 0;
  const main = planned ? remaining : spent;
  // On the way, a cost is most likely today's, whichever day was looked at last.
  const { phase } = core.tripPhase(trip, today());
  const when = phase === 'during' ? today() : date;
  const daily = core.dailyAllowance(trip, today());
  const foreign = trip.currency !== HOME || trip.expenses.some((e) => e.foreign);
  const ratedOn = foreign ? ratesDate(trip.currency, HOME, ...trip.expenses.flatMap((e) => (e.foreign ? [e.foreign.currency] : []))) : 0;
  if (foreign) freshRates().then((news) => { if (news) redraw(); });
  const days = core.tripDays(trip).map((d) => ({ date: d, items: trip.expenses.filter((e) => e.date === d) }));
  const sum = (items) => items.reduce((total, e) => total + e.amount, 0);
  return h('main', { className: 'budget' },
    h('p', {}, planned ? (remaining < 0 ? '已超支' : phase === 'after' ? '預算還剩' : '還可以花') : '已花'),
    // Millions of dong would break in the middle of the number where letters are set large.
    h('p', { className: ['remaining', planned && remaining < 0 ? 'over' : '', money(main).length > 13 ? 'long' : ''].filter(Boolean).join(' ') }, money(main)),
    about(main, trip) ? h('p', { className: 'converted' }, about(main, trip)) : null,
    planned ? gauge(spent / trip.budget, { title: '預算用了多少', detail: `已花 ${money(spent)}，預算 ${money(trip.budget)}` }) : h('p', {}, '還沒設預算。想設的話，按「更多」，再選「編輯旅程」。'),
    daily?.days > 1 ? h('p', { className: 'daily' }, `${phase === 'before' ? '這趟' : '還有'} ${daily.days} 天，平均每天可以花 ${money(daily.amount)}`) : null,
    h('div', { className: 'softs' },
      h('button', { id: 'add-expense', className: 'primary', onclick: () => editExpense(trip, { date: when }) }, icon('plus'), '新增花費'),
      trip.expenses.length ? h('button', { id: 'report', className: 'soft', onclick: () => exportReport(trip) }, '匯出報表') : null),
    byCategory.length ? h('section', {}, h('h2', {}, '花在哪裡'),
      donut(byCategory.map((row) => ({ label: row.category, value: row.amount, color: colorAt(core.CATEGORIES.indexOf(row.category)) })), { title: '各類花費', format: money }),
      bars(days.map(({ date: d, items }) => ({ label: core.shortDate(d), value: sum(items), today: d === today() })), { title: '每天花費', format: money, limit: planned ? Math.floor(trip.budget / days.length) : undefined })) : null,
    splitSection(trip, money),
    h('h2', {}, '花費'),
    trip.expenses.length ? null : h('p', { className: 'empty' }, '還沒有花費。'),
    ...days.filter(({ items }) => items.length).map(({ date: d, items }) => h('section', { className: 'spent' },
      h('h3', {}, dayLabel(d), h('b', {}, money(sum(items)))),
      h('ul', {}, ...items.map((e) => h('li', {}, expenseRow(trip, e, money)))))),
    ratedOn ? h('p', { className: 'credit' }, `參考匯率的日期是 ${new Date(ratedOn).toLocaleDateString('zh-TW')}。`, outside('https://www.exchangerate-api.com', {}, 'Rates By Exchange Rate API')) : null);
}

function expenseRow(trip, e, money) {
  const payer = trip.people?.find((p) => p.id === e.paidBy)?.name;
  const among = e.shares ? '，各付各的' : e.sharedBy ? `，${e.sharedBy.length} 人分` : '';
  const detail = [e.category, e.method, payer ? `${payer}付${among}` : ''].filter(Boolean).join('，');
  return h('button', { id: `expense-${e.id}`, className: 'expense', onclick: () => editExpense(trip, e) },
    h('span', {}, e.note || e.category, h('small', {}, detail), e.photos ? h('small', {}, `收據 ${e.photos.length} 張`) : null),
    h('b', {}, money(e.amount), e.foreign ? h('small', {}, core.formatAmount(e.foreign.amount, e.foreign.currency)) : null));
}

function exportReport(trip) {
  const name = `${fileName(trip.name)} 花費`;
  const run = (work) => async () => {
    $dialog.close();
    try { await work(); } catch { toast('報表做不出來，請再試一次。'); }
  };
  openSheet('匯出報表', [menu(
    ['Excel 檔', '花費、統計和分帳各一頁，可以自己再加算式', run(async () => saveBlob(`${name}.xlsx`, await expensesXlsx(trip)))],
    ['CSV 檔', '給 Google 試算表或其他記帳軟體用', run(() => saveFile(`${name}.csv`, 'text/csv', expensesCsv(trip)))],
  )]);
}

function splitSection(trip, money) {
  if (!trip.people?.length) {
    return h('section', { className: 'split' }, h('h2', {}, '分帳'),
      h('p', {}, '和朋友一起出門？填上同行的人，就能算出誰該給誰多少。'),
      h('button', { id: 'people', className: 'soft', onclick: () => editPeople(trip) }, '加入同行的人'));
  }
  const name = (id) => trip.people.find((p) => p.id === id).name;
  const save = (change, message) => { const error = commitUndoable(withTrip({ ...trip, ...change }), message); if (error) toast(error); };
  const [me] = trip.people;
  const transfers = core.settleUp(trip);
  const payments = trip.payments ?? [];
  const open = trip.expenses.filter((e) => !e.paidBy);
  const line = (t, label, detail, run) => h('li', {}, h('span', {}, h('strong', {}, `${name(t.from)} 給 ${name(t.to)}`), detail ? h('small', {}, detail) : null), h('b', {}, money(t.amount)), h('button', { className: 'quiet', 'aria-label': `${label}：${name(t.from)} 給 ${name(t.to)}`, onclick: run }, label));
  const stats = core.personStats(trip).filter((p) => p.paid || p.share);
  return h('section', { className: 'split' }, h('h2', {}, '分帳'),
    h('p', {}, trip.people.map((p) => p.name).join('、')),
    transfers.length + payments.length ? h('ul', {},
      ...transfers.map((t) => line(t, '記還款', null, () => repay(trip, t, name))),
      ...payments.map((p) => line(p, '刪除', '已經還了', () => save({ payments: payments.filter((other) => other !== p) }, '已刪除這筆還款')))) : null,
    transfers.length ? null : h('p', {}, trip.expenses.some((e) => e.paidBy) ? '都結清了。' : '記花費時選好誰付的，這裡就會算出結果。'),
    open.length ? h('p', { className: 'open' }, `有 ${open.length} 筆花費還沒填誰付的，沒有算進去。`,
      h('button', { className: 'quiet', onclick: () => save({ expenses: trip.expenses.map((e) => (e.paidBy ? e : { ...e, paidBy: me.id })) }, `已設成 ${me.name} 付的`) }, `都算 ${me.name} 付的`)) : null,
    stats.length ? h('details', { className: 'persons' }, h('summary', {}, '每個人各花多少'), h('ul', {}, ...stats.map((p) => h('li', {},
      h('span', {}, h('strong', {}, p.name), h('small', {}, p.byCategory.map((row) => `${row.category} ${money(row.amount)}`).join('、') || '還沒有分到花費')),
      h('b', {}, money(p.share), h('small', {}, `先付了 ${money(p.paid)}`)))))) : null,
    h('div', { className: 'softs' },
      h('button', { id: 'people', className: 'soft', onclick: () => editPeople(trip) }, '編輯同行的人'),
      transfers.length ? h('button', { className: 'soft', onclick: () => send({ title: `${publicTitle(trip.name)} 分帳`, text: settlementText({ ...trip, name: publicTitle(trip.name) }) }) }, '傳給大家') : null));
}

// All of it, or only a part.
function repay(trip, { from, to, amount }, name) {
  const all = core.amountInput(amount, trip.currency);
  openForm({
    title: `${name(from)} 還給 ${name(to)}`, submit: '記下來',
    body: [h('p', {}, '還清就直接記下來，只還一部分就改金額。'), field(`還了多少（${trip.currency}）`, 'amount', all, { inputMode: 'decimal' })],
    save(data) {
      const value = core.parseAmount(data.amount, trip.currency);
      if (!value) return AMOUNT_HELP;
      if (value > amount) return `最多只要還 ${all}。`;
      return commitUndoable(withTrip({ ...trip, payments: [...(trip.payments ?? []), { id: newId(), from, to, amount: value }] }), `${name(from)} 還了 ${name(to)} ${core.formatAmount(value, trip.currency)}`);
    },
  });
}

function editPeople(trip) {
  const list = h('div');
  const add = (person) => {
    const input = h('input', { name: 'person', value: person.name, maxLength: 20, 'aria-label': '同行的人', placeholder: '名字', autocomplete: 'off' });
    input.dataset.id = person.id;
    list.append(input);
    return input;
  };
  const known = trip.people?.length ? trip.people : null;
  (known ?? [{ id: newId(), name: '我' }, { id: newId(), name: '' }]).forEach(add);
  openForm({
    title: '同行的人', submit: '儲存',
    body: [
      h('p', {}, known ? '清空名字就會移除。增加或減少人數時，「大家一起分」的花費會重新計算。' : '每個人一格，包含你自己。'),
      list,
      h('button', { type: 'button', className: 'quiet', onclick: () => add({ id: newId(), name: '' }).focus() }, '再加一個人'),
    ],
    save() {
      const people = [...list.children].map((input) => ({ id: input.dataset.id, name: input.value.trim() })).filter((p) => p.name);
      if (new Set(people.map((p) => p.name)).size < people.length) return '有兩個人同名，請改成分得出來的名字。';
      if (people.length === 1) return '至少要兩個人才能分帳。';
      const kept = new Set(people.map((p) => p.id));
      const uses = (id) => trip.expenses.some((e) => e.paidBy === id || e.sharedBy?.includes(id) || [...(e.shares ?? []), ...(e.foreign?.shares ?? [])].some((share) => share.id === id)) || trip.payments?.some((p) => p.from === id || p.to === id);
      const busy = (trip.people ?? []).find((p) => !kept.has(p.id) && uses(p.id));
      if (busy) return `${busy.name} 還有花費或還款紀錄，要先改掉才能移除。`;
      const { people: _, ...rest } = trip;
      return commitTrip(people.length ? { ...rest, people } : rest);
    },
  });
}

const METHOD = 'trip-line-method';
const lastMethod = () => { try { return localStorage.getItem(METHOD) ?? ''; } catch { return ''; } };
const keepMethod = (method) => { try { localStorage.setItem(METHOD, method); } catch { /* only a convenience */ } };

export function editExpense(trip, expense) {
  const isNew = !expense.id;
  const home = trip.currency;
  // `typed` is what somebody said: in whole money, not yet saved.
  const shown = expense.foreign ?? { amount: expense.amount, currency: expense.typed?.currency ?? home };
  const people = trip.people ?? [];
  const everyone = people.map((p) => p.id);

  const amount = field('金額', 'amount', isNew ? expense.typed?.amount ?? '' : core.amountInput(shown.amount, shown.currency), { inputMode: 'decimal', autocomplete: 'off', ...(isNew && { autofocus: true }) });
  const currency = select('幣別', 'currency', shown.currency, Object.keys(core.DECIMALS).map((code) => [code, code]));
  const rate = field('', 'rate', expense.foreign?.rate ?? '', { inputMode: 'decimal', autocomplete: 'off' });
  const hint = h('p', { className: 'hint' });
  const [amountInput, currencyInput, rateInput] = [amount, currency, rate].map((label) => label.querySelector('input, select'));
  const chosen = () => currencyInput.value;
  const readRate = () => { const value = Number(rateInput.value.normalize('NFKC').trim()); return value > 0 && Number.isFinite(value) ? value : null; };

  // Everyone the same, or each their own amount.
  const uneven = h('input', { type: 'checkbox', name: 'uneven', checked: Boolean(expense.shares) });
  const own = h('div', { className: 'own' }, ...people.map((p) => field(p.name, `share-${p.id}`, '', { inputMode: 'decimal', autocomplete: 'off', placeholder: '0' })));
  const left = h('p', { className: 'hint', role: 'status' });
  const among = people.length ? chips('分給誰', 'sharedBy', people.map((p) => [p.id, p.name]), expense.sharedBy ?? everyone, 'checkbox') : null;
  if (expense.shares) {
    // Costs from before the parts were kept as they were typed: worked out again, so that they add up.
    const again = () => { const parts = core.splitLike(shown.amount, expense.shares.map((share) => share.amount)); return expense.shares.map(({ id }, i) => ({ id, amount: parts[i] })); };
    for (const share of expense.foreign ? expense.foreign.shares ?? again() : expense.shares) {
      const input = own.querySelector(`[name="share-${share.id}"]`);
      if (input) input.value = core.amountInput(share.amount, shown.currency);
    }
  }

  function refresh() {
    const code = chosen();
    const foreign = code !== home;
    rate.hidden = !foreign;
    rate.firstChild.textContent = `匯率：1 ${code} 等於多少 ${home}`;
    const value = core.parseAmount(amountInput.value, code);
    const rated = foreign ? readRate() : null;
    const inTrip = foreign ? value && rated ? convert(value, code, home, rated) : null : value;
    hint.textContent = foreign ? (inTrip ? `等於 ${core.formatAmount(inTrip, home)}` : rateInput.value ? '' : '查不到匯率，請自己填。') : inTrip ? about(inTrip, trip) : '';
    if (!people.length) return;
    own.hidden = left.hidden = !uneven.checked;
    among.hidden = uneven.checked;
    if (!uneven.checked) return;
    const shares = everyone.map((id) => core.parseAmount(own.querySelector(`[name="share-${id}"]`).value || '0', code));
    const rest = shares.includes(null) || !value ? null : value - shares.reduce((a, b) => a + b, 0);
    left.textContent = rest === null ? '' : rest === 0 ? '剛好分完。' : rest > 0 ? `還有 ${core.formatAmount(rest, code)} 沒分到人。` : `多分了 ${core.formatAmount(-rest, code)}。`;
  }
  const suggestRate = () => { const known = chosen() === home ? null : rateFor(trip, chosen()); rateInput.value = known ? String(Number(known.toPrecision(5))) : ''; };
  if (!expense.foreign) suggestRate();
  currencyInput.addEventListener('change', () => {
    suggestRate();
    refresh();
    if (chosen() !== home) freshRates().then((news) => { if (news && !rateInput.value) { suggestRate(); refresh(); } });
  });
  for (const part of [amount, rate, own]) part.addEventListener('input', refresh);
  uneven.addEventListener('change', refresh);
  const photos = photoField(expense.photos ?? [], '收據照片');

  openForm({
    title: isNew ? '新增花費' : '編輯花費', submit: isNew ? '新增花費' : '儲存', typing: isNew,
    shown: refresh,
    body: [
      h('div', { className: 'pair money' }, amount, currency), rate, hint,
      field('說明（可不填）', 'note', expense.note ?? '', { maxLength: 100 }),
      h('div', { className: 'pair' }, select('日期', 'date', expense.date, dayOptions(trip)), select('分類', 'category', expense.category ?? '餐飲', core.CATEGORIES.map((c) => [c, c]))),
      chips('怎麼付的（可不選）', 'method', core.METHODS.map((m) => [m, m]), [expense.method ?? (isNew ? lastMethod() : '')]),
      people.length ? chips('誰付的', 'paidBy', people.map((p) => [p.id, p.name]), [expense.paidBy ?? (isNew ? people[0].id : '')]) : null,
      among,
      people.length ? h('label', { className: 'check' }, uneven, h('span', {}, '每個人金額不一樣')) : null,
      people.length ? own : null, people.length ? left : null,
      photos.node,
    ],
    save(data, form) {
      const code = data.currency;
      const value = core.parseAmount(data.amount, code);
      if (!value) return AMOUNT_HELP;
      const foreign = code !== home;
      const rated = foreign ? readRate() : null;
      if (foreign && !rated) return `請填匯率：1 ${code} 等於多少 ${home}。`;
      const total = foreign ? convert(value, code, home, rated) : value;
      if (!total) return `換算後不到 ${home} 的最小單位，請檢查金額和匯率。`;
      const sharedBy = form.getAll('sharedBy');
      let shares = null;
      let handed = null; // the parts in the other currency, as typed
      if (people.length && uneven.checked) {
        const typed = everyone.map((id) => ({ id, amount: core.parseAmount(data[`share-${id}`] || '0', code) }));
        if (typed.some((share) => share.amount === null)) return AMOUNT_HELP;
        if (typed.reduce((sum, share) => sum + share.amount, 0) !== value) return `每個人的金額加起來要剛好是 ${core.formatAmount(value, code)}。`;
        shares = typed.filter((share) => share.amount);
        if (foreign) {
          handed = shares;
          const parts = core.splitLike(total, handed.map((share) => share.amount));
          shares = handed.map(({ id }, i) => ({ id, amount: parts[i] })).filter((share) => share.amount);
        }
      } else if (people.length && !sharedBy.length) return '請選這筆要分給誰。';
      const next = {
        id: expense.id ?? newId(), date: data.date, category: data.category, amount: total, note: data.note.trim(),
        ...(data.paidBy && { paidBy: data.paidBy }), ...(shares ? { shares } : people.length && sharedBy.length < people.length && { sharedBy }),
        ...(data.method && { method: data.method }), ...(foreign && { foreign: { currency: code, amount: value, rate: rated, ...(handed && { shares: handed }) } }), ...(photos.ids().length && { photos: photos.ids() }),
      };
      if (data.method) keepMethod(data.method);
      // A rate set by hand is remembered for the rest of the trip.
      const set = isNew || code !== shown.currency || rated !== expense.foreign?.rate;
      const own = foreign && set && Math.abs(rated / (rateFor(trip, code) ?? 0) - 1) > .0001 ? { rates: { ...trip.rates, [code]: rated } } : {};
      const before = core.budgetSummary(trip).spent;
      const saved = { ...trip, ...own, expenses: isNew ? [...trip.expenses, next] : trip.expenses.map((e) => (e.id === next.id ? next : e)) };
      const error = commitTrip(saved);
      if (!error) warnBudget(saved, before);
      return error;
    },
    remove: expense.id && { confirm: '確定刪除這筆花費', run: () => commitUndoable(withTrip({ ...trip, expenses: trip.expenses.filter((e) => e.id !== expense.id) }), '已刪除這筆花費') },
  });
}

// Said once, at the moment a cost crosses the line.
function warnBudget(trip, before) {
  if (!trip.budget) return;
  const { spent, remaining } = core.budgetSummary(trip);
  const crossed = (part) => before < trip.budget * part && spent >= trip.budget * part;
  if (remaining < 0 && before <= trip.budget) toast(`超過預算 ${core.formatAmount(-remaining, trip.currency)} 了。`);
  else if (remaining >= 0 && crossed(NEARLY)) toast(`預算用了 ${Math.round((spent / trip.budget) * 100)}%，剩 ${core.formatAmount(remaining, trip.currency)}。`);
}
