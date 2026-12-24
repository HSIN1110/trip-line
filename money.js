// Budget, expenses, and who owes whom.
import * as core from './core.js';
import { settlementText } from './formats.js';
import { HOME, freshRates, inHome, ratesDate } from './online.js';
import { send } from './send.js';
import { commitTrip, commitUndoable, newId, redraw, withTrip } from './state.js';
import { AMOUNT_HELP, chips, colorAt, dayLabel, dayOptions, field, h, openForm, outside, select, toast, today } from './ui.js';

const about = (amount, currency) => {
  const home = inHome(amount, currency);
  return home === null ? '' : `約 ${core.formatAmount(home, HOME)}`;
};

export function budgetView(trip, date) {
  const { spent, remaining, byCategory } = core.budgetSummary(trip);
  const money = (amount) => core.formatAmount(amount, trip.currency);
  // Without a budget there is nothing to overspend.
  const planned = trip.budget > 0;
  const main = planned ? remaining : spent;
  // On the way, a cost is most likely today's, whichever day was looked at last.
  const when = core.tripPhase(trip, today()).phase === 'during' ? today() : date;
  const color = (category) => colorAt(core.CATEGORIES.indexOf(category));
  const daily = core.dailyAllowance(trip, today());
  const foreign = trip.currency !== HOME;
  if (foreign) freshRates().then((changed) => { if (changed) redraw(); });
  const days = core.tripDays(trip).map((d) => ({ date: d, items: trip.expenses.filter((e) => e.date === d) })).filter(({ items }) => items.length);
  const payer = (e) => trip.people?.find((p) => p.id === e.paidBy)?.name;
  const person = (e) => (payer(e) ? `，${payer(e)}付${e.sharedBy ? `，${e.sharedBy.length} 人分` : ''}` : '');
  return h('main', { className: 'budget' },
    h('p', {}, planned ? (remaining < 0 ? '已超支' : '還可以花') : '已花'),
    h('p', { className: planned && remaining < 0 ? 'remaining over' : 'remaining' }, money(main)),
    foreign && about(main, trip.currency) ? h('p', { className: 'converted' }, about(main, trip.currency)) : null,
    h('p', {}, planned ? `預算 ${money(trip.budget)}，已花 ${money(spent)}` : '還沒設預算。想設的話，按「更多」，再選「編輯旅程」。'),
    daily?.days > 1 ? h('p', { className: 'daily' }, `平均分給 ${daily.days} 天，每天 ${money(daily.amount)}`) : null,
    h('div', { className: 'meter', 'aria-hidden': 'true' }, ...byCategory.map((row) => h('i', { style: `width:${(row.amount / Math.max(trip.budget, spent)) * 100}%;background:${color(row.category)}` }))),
    h('dl', {}, ...byCategory.map((row) => h('div', {}, h('dt', {}, h('i', { style: `background:${color(row.category)}` }), row.category), h('dd', {}, money(row.amount))))),
    h('div', { className: 'actions' }, h('button', { id: 'add-expense', className: 'primary', onclick: () => editExpense(trip, { date: when }) }, '新增花費')),
    splitSection(trip, money),
    h('h2', {}, '花費'),
    days.length ? null : h('p', { className: 'empty' }, '還沒有花費。'),
    ...days.map(({ date: d, items }) => h('section', { className: 'spent' },
      h('h3', {}, dayLabel(d), h('b', {}, money(items.reduce((sum, e) => sum + e.amount, 0)))),
      h('ul', {}, ...items.map((e) => h('li', {}, h('button', { id: `expense-${e.id}`, className: 'expense', onclick: () => editExpense(trip, e) },
        h('span', {}, e.note || e.category, h('small', {}, `${e.category}${person(e)}`)), h('b', {}, money(e.amount)))))))),
    foreign && ratesDate() ? h('p', { className: 'credit' }, `台幣是用 ${new Date(ratesDate()).toLocaleDateString('zh-TW')} 的匯率估算。`, outside('https://www.exchangerate-api.com', {}, 'Rates By Exchange Rate API')) : null);
}

function splitSection(trip, money) {
  if (!trip.people?.length) {
    return h('section', { className: 'split' }, h('h2', {}, '分帳'),
      h('p', {}, '和朋友一起出門？填上同行的人，就能算出誰該給誰多少。'),
      h('button', { id: 'people', className: 'quiet', onclick: () => editPeople(trip) }, '加入同行的人'));
  }
  const name = (id) => trip.people.find((p) => p.id === id).name;
  const save = (change, message) => { const error = commitUndoable(withTrip({ ...trip, ...change }), message); if (error) toast(error); };
  const [me] = trip.people;
  const transfers = core.settleUp(trip);
  const payments = trip.payments ?? [];
  const open = trip.expenses.filter((e) => !e.paidBy);
  const line = (t, label, detail, run) => h('li', {}, h('span', {}, h('strong', {}, `${name(t.from)} 給 ${name(t.to)}`), detail ? h('small', {}, detail) : null), h('b', {}, money(t.amount)), h('button', { className: 'quiet', 'aria-label': `${label}：${name(t.from)} 給 ${name(t.to)}`, onclick: run }, label));
  return h('section', { className: 'split' }, h('h2', {}, '分帳'),
    h('p', {}, trip.people.map((p) => p.name).join('、')),
    transfers.length + payments.length ? h('ul', {},
      ...transfers.map((t) => line(t, '記還款', null, () => repay(trip, t, name))),
      ...payments.map((p) => line(p, '刪除', '已經還了', () => save({ payments: payments.filter((other) => other !== p) }, '已刪除這筆還款')))) : null,
    transfers.length ? null : h('p', {}, trip.expenses.some((e) => e.paidBy) ? '都結清了。' : '記花費時選好誰付的，這裡就會算出結果。'),
    open.length ? h('p', { className: 'open' }, `有 ${open.length} 筆花費還沒填誰付的，沒有算進去。`,
      h('button', { className: 'quiet', onclick: () => save({ expenses: trip.expenses.map((e) => (e.paidBy ? e : { ...e, paidBy: me.id })) }, `已設成 ${me.name} 付的`) }, `都算 ${me.name} 付的`)) : null,
    h('div', {},
      h('button', { id: 'people', className: 'quiet', onclick: () => editPeople(trip) }, '編輯同行的人'),
      transfers.length ? h('button', { className: 'quiet', onclick: () => send({ title: `${trip.name} 分帳`, text: settlementText(trip) }) }, '傳給大家') : null));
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
    const input = h('input', { name: 'person', value: person.name, maxLength: 20, 'aria-label': '同行的人', placeholder: '名字' });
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
      const uses = (id) => trip.expenses.some((e) => e.paidBy === id || e.sharedBy?.includes(id)) || trip.payments?.some((p) => p.from === id || p.to === id);
      const busy = (trip.people ?? []).find((p) => !kept.has(p.id) && uses(p.id));
      if (busy) return `${busy.name} 還有花費或還款紀錄，要先改掉才能移除。`;
      const { people: _, ...rest } = trip;
      return commitTrip(people.length ? { ...rest, people } : rest);
    },
  });
}

export function editExpense(trip, expense) {
  const isNew = !expense.id;
  const amount = field(`金額（${trip.currency}）`, 'amount', isNew ? '' : core.amountInput(expense.amount, trip.currency), { inputMode: 'decimal', ...(isNew && { autofocus: true }) });
  const hint = h('p', { className: 'hint' });
  const convert = () => { hint.textContent = about(core.parseAmount(amount.querySelector('input').value, trip.currency) ?? 0, trip.currency); };
  amount.addEventListener('input', convert);
  if (!isNew) convert();
  const people = trip.people ?? [];
  const everyone = people.map((p) => p.id);
  openForm({
    title: isNew ? '新增花費' : '編輯花費',
    submit: isNew ? '新增花費' : '儲存',
    typing: isNew,
    body: [
      amount, trip.currency === HOME ? null : hint,
      field('說明（可不填）', 'note', expense.note ?? '', { maxLength: 100 }),
      h('div', { className: 'pair' }, select('日期', 'date', expense.date, dayOptions(trip)), select('分類', 'category', expense.category ?? '餐飲', core.CATEGORIES.map((c) => [c, c]))),
      people.length ? chips('誰付的', 'paidBy', people.map((p) => [p.id, p.name]), [expense.paidBy ?? (isNew ? people[0].id : '')]) : null,
      people.length ? chips('分給誰', 'sharedBy', people.map((p) => [p.id, p.name]), expense.sharedBy ?? everyone, 'checkbox') : null,
    ],
    save(data, form) {
      const value = core.parseAmount(data.amount, trip.currency);
      if (!value) return AMOUNT_HELP;
      const sharedBy = form.getAll('sharedBy');
      if (people.length && !sharedBy.length) return '請選這筆要分給誰。';
      const next = {
        id: expense.id ?? newId(), date: data.date, category: data.category, amount: value, note: data.note.trim(),
        ...(data.paidBy && { paidBy: data.paidBy }), ...(people.length && sharedBy.length < people.length && { sharedBy }),
      };
      return commitTrip({ ...trip, expenses: isNew ? [...trip.expenses, next] : trip.expenses.map((e) => (e.id === next.id ? next : e)) });
    },
    remove: expense.id && { confirm: '確定刪除這筆花費', run: () => commitUndoable(withTrip({ ...trip, expenses: trip.expenses.filter((e) => e.id !== expense.id) }), '已刪除這筆花費') },
  });
}
