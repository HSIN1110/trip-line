import { addDays } from './core.js';

// Every place is real; the times are only a suggestion.
const STOPS = [
  [0, '09:30', '枋寮車站', 22.3681, 120.5955, '南迴線的起點。先確認當天班次。', '交通'],
  [0, '11:30', '多良車站', 22.5075, 120.9589, '看海的舊月台。'],
  [0, '14:00', '臺東車站', 22.7938, 121.123, '租車或轉乘公車。', '交通'],
  [0, '16:30', '鐵道藝術村', 22.7521, 121.1467, ''],
  [1, '09:00', '池上車站', 23.1262, 121.2197, '租腳踏車。', '交通'],
  [1, '10:00', '池上稻田', 23.0968, 121.2126, ''],
  [1, '12:00', '池上便當', null, null, '還沒決定哪一家。', '餐飲'],
  [1, '15:30', '鹿野高台', 22.9129, 121.1195, '傍晚風比較小。'],
  [2, '08:30', '三仙台', 23.1253, 121.4178, '早點去，避開遊覽車。'],
  [2, '13:30', '台東森林公園', 22.7663, 121.1588, ''],
];
const EXPENSES = [[0, '交通', 1180, '火車票'], [0, '住宿', 3200, '臺東市兩晚'], [1, '交通', 1500, '租車'], [1, '餐飲', 260, '池上便當']];
const CHECKLIST = ['訂火車票', '訂旅館', '身分證', '雨具'];

export const exampleTrip = (newId, startDate) => ({
  id: newId(), name: '範例：南迴鐵道三日', startDate, endDate: addDays(startDate, 2), currency: 'TWD', budget: 12000,
  stops: STOPS.map(([day, time, name, lat, lng, note, kind]) => ({ id: newId(), date: addDays(startDate, day), time, name, lat, lng, note, ...(kind && { kind }) })),
  expenses: EXPENSES.map(([day, category, amount, note]) => ({ id: newId(), date: addDays(startDate, day), category, amount, note })),
  checklist: CHECKLIST.map((text) => ({ id: newId(), text })),
  memo: '旅館 15:00 以後入住\n租車還車前先加滿油',
});
