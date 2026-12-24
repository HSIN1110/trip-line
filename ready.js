// Getting ready: what to pack or arrange, and what you will need to look up on the way.
import { HOME } from './online.js';
import { commitTrip, commitUndoable, newId, withTrip } from './state.js';
import { h, linked, openForm, toast } from './ui.js';

const USUAL = ['身分證', '健保卡', '信用卡和現金', '手機充電器', '行動電源', '換洗衣物', '盥洗用品', '常備藥', '雨具', '水壺'];
const ABROAD = ['護照', '簽證或入境登記', '網卡或 eSIM', '外幣現金', '轉接頭', '旅平險'];

export function readyView(trip) {
  const items = trip.checklist ?? [];
  const done = items.filter((item) => item.done).length;
  const change = (checklist) => { const error = commitTrip({ ...trip, checklist }); if (error) toast(error); return !error; };
  const add = (...texts) => change([...items, ...texts.map((text) => ({ id: newId(), text }))]);
  const tick = (item) => change(items.map((other) => (other === item ? { id: item.id, text: item.text, ...(!item.done && { done: true }) } : other)));
  const drop = (item) => { const error = commitUndoable(withTrip({ ...trip, checklist: items.filter((other) => other !== item) }), `已刪除「${item.text}」`); if (error) toast(error); };
  const missing = (trip.currency === HOME ? USUAL : [...ABROAD, ...USUAL]).filter((text) => !items.some((item) => item.text === text));
  return h('main', { className: 'ready' },
    h('section', {},
      h('h2', {}, '行李和待辦', items.length ? h('small', {}, done === items.length ? '全部完成' : `完成 ${done}／${items.length}`) : null),
      items.length ? h('div', { className: 'meter', 'aria-hidden': 'true' }, h('i', { style: `width:${(done / items.length) * 100}%` })) : null,
      h('ul', { className: 'items' }, ...items.map((item, i) => h('li', {},
        h('label', {}, h('input', { id: `item-${item.id}`, type: 'checkbox', checked: item.done === true, 'aria-label': item.text, onchange: () => tick(item) }), h('span', {}, item.text)),
        h('button', { id: `drop-${i}`, className: 'quiet', 'aria-label': `刪除 ${item.text}`, onclick: () => drop(item) }, '刪除')))),
      h('form', { noValidate: true, onsubmit: (event) => {
        event.preventDefault();
        const input = event.target.elements.namedItem('item');
        const text = input.value.trim();
        input.value = '';
        if (text && !add(text)) input.value = text;
      } }, h('input', { id: 'add-item', name: 'item', 'aria-label': '新增一項', placeholder: '例如：訂接駁車', maxLength: 100, enterKeyHint: 'done', autocomplete: 'off' }), h('button', { className: 'primary' }, '加入')),
      missing.length ? h('div', { className: 'usual' }, h('p', {}, '常用項目，點一下就加入：'),
        h('div', {}, ...missing.map((text, i) => h('button', { id: `usual-${i}`, onclick: () => add(text) }, text)), h('button', { className: 'all', onclick: () => add(...missing) }, '全部加入'))) : null),
    h('section', { className: 'memo' },
      h('h2', {}, '重要資訊'),
      trip.memo ? h('p', { className: 'note' }, ...linked(trip.memo)) : h('p', { className: 'empty' }, '航班、訂房編號、緊急聯絡電話都可以放這裡。沒有網路也看得到，電話點了就能撥。'),
      h('button', { id: 'memo', className: 'quiet', onclick: () => editMemo(trip) }, trip.memo ? '編輯' : '填寫')));
}

function editMemo(trip) {
  openForm({
    title: '重要資訊', submit: '儲存', typing: true,
    body: [h('label', {}, '只存在這台裝置，分享連結不會帶出去', h('textarea', { name: 'memo', value: trip.memo ?? '', rows: 9, maxLength: 5000, autofocus: true, placeholder: '去程 BR198 08:50 桃園二航\n飯店 02-2345-6789，訂房編號 A123' }))],
    save({ memo }) {
      const { memo: _, ...rest } = trip;
      return commitTrip(memo.trim() ? { ...rest, memo: memo.trim() } : rest);
    },
  });
}
