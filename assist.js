// Help from whichever AI someone already uses: this writes the question, and turns the answer into stops. Nothing is
// sent anywhere from here.
import * as core from './core.js';
import { spanText } from './day.js';
import { question, readAnswer } from './question.js';
import { send } from './send.js';
import { commitUndoable, go, newId, route, withTrip } from './state.js';
import { $dialog, dayLabel, h, openForm, openSheet, toast } from './ui.js';
import { publicTitle } from './wording.js';

export function askAssistant(trip) {
  const wishes = h('textarea', { name: 'wishes', rows: 2, maxLength: 500, placeholder: '例如：帶長輩、不要太趕、想吃海鮮' });
  const answer = h('textarea', { name: 'answer', rows: 6, placeholder: '第1天\n09:00 清水寺（景點，待90分）' });
  openForm({
    title: '請 AI 幫忙排', submit: '看看排出來的行程',
    body: [
      h('p', {}, '用你平常在用的 AI，例如 ChatGPT、Gemini 或 Claude。這裡不會送出任何資料，也不用付費。'),
      h('label', {}, '一、有什麼需求（可不填）', wishes),
      h('div', { className: 'softs' }, h('button', { type: 'button', className: 'soft', onclick: () => send({ title: `${publicTitle(trip.name)} 行程`, text: question(trip, wishes.value), copied: '問題已複製，到 AI 那邊貼上送出。', keep: true }) }, '二、複製問題，拿去問 AI')),
      h('label', {}, '三、把 AI 的回答貼回來', answer),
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
