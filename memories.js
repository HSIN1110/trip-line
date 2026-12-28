// Looking back: a few words and photos for each day, what a whole trip came to, and every place one has been.
import * as core from './core.js';
import { COUNTRIES } from './countries.js';
import { dotsMap } from './map.js';
import { photoField, photoStrip } from './pictures.js';
import { commitTrip, state } from './state.js';
import { dateRange, dayLabel, h, icon, openForm, openSheet, today } from './ui.js';
import { wayTo } from './ways.js';

const pageOf = (trip, date) => trip.diary?.find((page) => page.date === date);

// Below the list of a day that has begun.
export function diaryCard(trip, date) {
  if (date > today()) return null;
  const page = pageOf(trip, date);
  return h('section', { className: 'diary' },
    page ? h('h3', {}, '這天的日記') : null,
    page?.text ? h('p', { className: 'note' }, page.text) : null,
    page?.photos ? photoStrip(page.photos) : null,
    h('button', { id: 'diary', className: 'soft', onclick: () => editDiary(trip, date) }, icon('camera'), page ? '改日記和照片' : '寫日記、放照片'));
}

function editDiary(trip, date) {
  const page = pageOf(trip, date);
  const photos = photoField(page?.photos ?? [], '加照片', 12);
  openForm({
    title: `${dayLabel(date)}的日記`, submit: '儲存', typing: true, shown: photos.redraw,
    body: [
      h('label', {}, '只存在這台裝置，分享時不會帶出去', h('textarea', { name: 'text', value: page?.text ?? '', rows: 6, maxLength: 5000, autofocus: true, placeholder: '今天最喜歡什麼？' })),
      photos.node,
    ],
    save({ text }) {
      const others = (trip.diary ?? []).filter((other) => other.date !== date);
      const ids = photos.ids();
      const pages = text.trim() || ids.length ? [...others, { date, text: text.trim(), ...(ids.length && { photos: ids }) }].sort((a, b) => a.date.localeCompare(b.date)) : others;
      const { diary: _, ...rest } = trip;
      return commitTrip({ ...rest, ...(pages.length && { diary: pages }) });
    },
  });
}

const TAIWAN = { south: 21.8, north: 26.5, west: 118, east: 122.2 };
// Kinmen and Matsu lie close to Xiamen and Fuzhou, so there it takes the trip to tell.
const inTaiwan = ({ lat, lng }) => lat > TAIWAN.south && lat < TAIWAN.north && lng > TAIWAN.west && lng < TAIWAN.east;
const countryOf = (trip, stop) => stop.country ?? (stop.lat !== null && inTaiwan(stop) && !(trip.place?.country === 'CN' && stop.lng < 120) ? 'TW' : trip.place?.country);
// Ticked off, or on a trip that is over: people do not tick every stop.
const beenTo = (trip, stop) => stop.done || trip.endDate < today();

export function tripRecap(trip) {
  const been = trip.stops.filter((stop) => beenTo(trip, stop));
  const days = core.tripDays(trip);
  const ways = days.flatMap((date) => { const stops = been.filter((s) => s.date === date); return stops.slice(1).map((stop, i) => wayTo(trip, stops[i], stop)); }).filter((way) => way?.km);
  const km = (by) => ways.filter((way) => (by === 'walk') === (way.by === 'walk')).reduce((sum, way) => sum + way.km, 0);
  // Half way through, the days to come are not over yet, nor is what was already paid for them part of a usual day.
  const gone = days.filter((date) => date <= today()).length;
  const perDay = Math.round(trip.expenses.filter((e) => e.date <= today()).reduce((sum, e) => sum + e.amount, 0) / gone);
  const { spent, byCategory } = core.budgetSummary(trip);
  const [most] = [...byCategory].sort((a, b) => b.amount - a.amount);
  const busiest = days.map((date) => ({ date, count: been.filter((s) => s.date === date).length })).sort((a, b) => b.count - a.count)[0];
  const photos = [...new Set([...trip.stops.flatMap((s) => s.photos ?? []), ...(trip.diary ?? []).flatMap((page) => page.photos ?? [])])];
  return { days: gone, soFar: gone < days.length, been: been.length, walked: km('walk'), rode: km('ride'), flew: ways.some((way) => way.far), spent, perDay, most, busiest: busiest.count > 1 ? busiest : null, photos };
}

export function showRecap(trip) {
  const recap = tripRecap(trip);
  const figure = (value, unit, text) => h('li', {}, h('b', {}, value, h('small', {}, unit)), h('span', {}, text));
  const far = (km) => (km < 10 ? km.toFixed(1) : String(Math.round(km)));
  openSheet(`${trip.name}回顧`, [
    h('p', { className: 'when' }, dateRange(trip)),
    h('ul', { className: 'figures' },
      figure(String(recap.days), '天', '一起走過'), figure(String(recap.been), '站', '去過的地方'),
      recap.walked >= .1 ? figure(far(recap.walked), '公里', '大約走路') : null, recap.rode >= 1 ? figure(far(recap.rode), '公里', recap.flew ? '大約搭車或搭飛機' : '大約搭車') : null,
      recap.photos.length ? figure(String(recap.photos.length), '張', '照片') : null),
    recap.spent ? h('p', {}, `總共花了 ${core.formatAmount(recap.spent, trip.currency)}${recap.perDay ? `，${recap.soFar ? '到今天' : ''}平均一天 ${core.formatAmount(recap.perDay, trip.currency)}` : ''}。花最多的是${recap.most.category}。`) : null,
    recap.busiest ? h('p', {}, `最忙的一天是 ${dayLabel(recap.busiest.date)}，去了 ${recap.busiest.count} 個地方。`) : null,
    recap.photos.length ? photoStrip(recap.photos.slice(0, 24)) : null,
    ...(trip.diary ?? []).filter((page) => page.text).map((page) => h('section', { className: 'diary' }, h('h3', {}, dayLabel(page.date)), h('p', { className: 'note' }, page.text))),
    recap.been ? null : h('p', { className: 'empty' }, '還沒有到過的景點。旅途中按「到了」，這裡就會慢慢長出來。'),
  ]);
}

export function footprints(trips = state.trips) {
  const places = trips.flatMap((trip) => trip.stops.filter((stop) => stop.lat !== null && beenTo(trip, stop)).map((stop) => ({ ...stop, trip: trip.name, code: countryOf(trip, stop) })));
  return { places, countries: [...new Set(places.map((place) => place.code).filter(Boolean))] };
}

export function footprintCard() {
  const { places, countries } = footprints();
  if (!places.length) return null;
  const names = countries.map((code) => COUNTRIES[code]?.name).filter(Boolean);
  return h('section', { className: 'prints' }, h('h2', {}, '旅遊足跡'),
    h('p', {}, `去過 ${places.length} 個地方${names.length ? `，在${names.join('、')}` : ''}。`),
    h('button', { id: 'prints', className: 'soft', onclick: () => {
      const map = dotsMap(places);
      openSheet('旅遊足跡', [h('p', {}, '按過「到了」的景點，和已經結束的旅程，都會出現在這裡。'), map.node]);
      map.draw();
    } }, icon('map'), '打開足跡地圖'));
}
