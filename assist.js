// Help from whichever AI someone already uses: this writes the question, and turns the answer into stops. Nothing is
// sent anywhere from here.
import * as core from './core.js';
import { spanText } from './day.js';
import { askGoogle } from './finder.js';
import { question, readAnswer } from './question.js';
import { send } from './send.js';
import { commitUndoable, go, newId, route, withTrip } from './state.js';
import { $dialog, dayLabel, h, openForm, openSheet, outside, toast } from './ui.js';
import { publicTitle } from './wording.js';

const LONGEST = 7000; // characters an address may have before somebody on the way cuts it off

export function askAssistant(trip) {
  const wishes = h('textarea', { name: 'wishes', rows: 2, maxLength: 500, placeholder: '例如：帶長輩、不要太趕、想吃海鮮' });
  const answer = h('textarea', { name: 'answer', rows: 6, placeholder: '第1天\n09:00 清水寺（景點，待90分）' });
  const status = h('p', { className: 'hint', role: 'status' });
  // What is wished for is only known when the link is used.
  const google = outside(askGoogle(''), { className: 'soft', onclick: () => { google.href = askGoogle(question(trip, wishes.value)); } }, '到 Google AI 問');
  const paste = h('button', { type: 'button', className: 'soft', onclick: async () => {
    try { answer.value = await navigator.clipboard.readText(); status.textContent = answer.value.trim() ? '貼好了，按下面的按鈕看結果。' : '剪貼簿是空的，先去複製答案。'; } catch { status.textContent = '這個瀏覽器不讓我直接貼。長按上面的框，選「貼上」。'; answer.focus(); }
  } }, '貼上答案');
  openForm({
    title: '請 AI 幫忙排', submit: '看看排出來的行程',
    body: [
      h('p', {}, '請 Google 的 AI 或你平常在用的 AI 排，再把答案貼回來，不用付費。會帶過去的只有目的地、日期、總預算、景點的名稱和時間，還有你寫的需求。'),
      h('label', {}, '一、有什麼需求（可不填）', wishes),
      h('p', { className: 'hint' }, '二、拿去問 AI'),
      h('div', { className: 'softs' }, askGoogle(question(trip)).length < LONGEST ? google : null, h('button', { type: 'button', className: 'soft', onclick: () => send({ title: `${publicTitle(trip.name)} 行程`, text: question(trip, wishes.value), copied: '問題已複製，到 AI 那邊貼上送出。', keep: true }) }, '複製問題，問別的 AI')),
      h('label', {}, '三、把 AI 的回答貼回來', answer), h('div', { className: 'softs' }, paste), status,
    ],
    save({ answer: text }) {
      const stops = readAnswer(text, trip);
      if (!stops.length) return text.trim() ? '看不出行程。請 AI 照格式回答，每行開頭要有時間，例如 09:00。' : '還沒貼上 AI 的回答。';
      setTimeout(() => preview(trip, stops));
      return null;
    },
  });
}

function preview(trip, stops) {
  const days = core.tripDays(trip).filter((date) => stops.some((s) => s.date === date));
  openSheet(`排出 ${stops.length} 個景點`, [
    h('p', {}, '還沒存。AI 可能會寫錯營業時間或地名，加進去後記得逐一找位置確認。'),
    ...days.map((date) => h('section', {}, h('h3', {}, dayLabel(date)), h('ol', { className: 'reading' }, ...stops.filter((s) => s.date === date).map((s) => h('li', {}, h('time', {}, s.time), h('span', {}, h('strong', {}, s.name), h('small', {}, [s.kind, s.stay ? `待 ${spanText(s.stay)}` : '', s.note].filter(Boolean).join('，')))))))),
    h('div', { className: 'actions' }, h('button', { type: 'button', className: 'primary', onclick: () => {
      $dialog.close();
      const next = { ...trip, stops: stops.map((s) => ({ ...s, id: newId() })).reduce(core.saveStop, trip.stops) };
      const error = commitUndoable(withTrip(next), `已加入 ${stops.length} 個景點`);
      if (error) { toast(error); return; }
      // To where something new can be seen, unless that is so already.
      const { date, ideas } = route();
      go(next, !ideas && days.includes(date) ? date : days[0], 'plan');
    } }, '加進行程')),
  ], '不用了');
}
