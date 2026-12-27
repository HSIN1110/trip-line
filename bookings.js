// Bookings: what each kind is asked for, the order they come up in, and what is worth pointing out. Nothing here touches the page.
import { addDays, tripDays, tripPhase } from './core.js';
import { toDial } from './formats.js';

// A `way` leads from one place to another, a `stay` lasts from one day to another, everything else happens once.
// Where there is no `from`, `to` is simply the address.
export const ASKS = {
  航班: { form: 'way', title: '航班', example: 'BR198', code: '訂位代號', start: '起飛', end: '抵達', from: '出發機場', to: '抵達機場', nextDay: true },
  火車: { form: 'way', title: '車次', example: '自強 408', code: '訂票代碼', start: '開車', end: '抵達', from: '起站', to: '到站', nextDay: true },
  住宿: { form: 'stay', title: '旅館名稱', code: '訂房編號', start: '入住', end: '退房', to: '地址', phone: true },
  租車: { form: 'stay', title: '租車公司', code: '預約編號', start: '取車', end: '還車', from: '取車地點', to: '還車地點', phone: true },
  餐廳: { form: 'once', title: '餐廳名稱', code: '訂位代號或姓名', to: '地址', phone: true },
  票券: { form: 'once', title: '票券名稱', code: '票號或訂單編號', to: '地址' },
  其他: { form: 'once', title: '名稱', code: '編號', to: '地址', phone: true },
};

const overnight = ({ date, time, endDate, endTime }) => Boolean(date && !endDate && time && endTime && endTime < time);
// The day it ends, or nothing when that is not known. A train that seems to arrive before it left arrives the next day.
// With a flight it may as well be the same one: 23:50 in Taipei is morning in Los Angeles.
export const endDay = (booking) => booking.endDate ?? (booking.kind === '火車' && overnight(booking) ? addDays(booking.date, 1) : undefined);
// Which day to put beside the time of arrival; nothing is better than a wrong one.
export const arrivalDay = (booking) => endDay(booking) ?? (booking.endTime && !overnight(booking) ? booking.date : undefined);
const days = (booking) => [booking.date, booking.endDate ?? (overnight(booking) ? addDays(booking.date, 1) : undefined)].filter(Boolean).sort();
// What is over moves down, but never on the day itself: a late train still needs its ticket.
export function inOrder(bookings, today) {
  const start = ({ date = '9999', time = '99' }) => `${date} ${time}`;
  const sorted = [...bookings].sort((a, b) => start(a).localeCompare(start(b)));
  const over = (booking) => days(booking).length > 0 && days(booking).at(-1) < today;
  return { ahead: sorted.filter((booking) => !over(booking)), past: sorted.filter(over).reverse() };
}

// Which of its dates lies outside the trip: `date`, `endDate` or nothing.
export const outsideTrip = (booking, trip) => [['date', booking.date], ['endDate', endDay(booking)]].find(([, day]) => day && (day < trip.startDate || day > trip.endDate))?.[0] ?? '';
export const nights = ({ date, endDate }) => (date && endDate ? tripDays({ startDate: date, endDate }).length - 1 : 0);

// The first flight usually leaves on the first day and the next one brings you home; a new hotel follows the one before.
export function likelyDates(kind, trip, today) {
  const day = tripPhase(trip, today).phase === 'during' ? today : trip.startDate;
  const earlier = (trip.bookings ?? []).filter((booking) => booking.kind === kind);
  if (ASKS[kind].form === 'way') return { date: earlier.length ? trip.endDate : day };
  if (ASKS[kind].form !== 'stay') return { date: day };
  const left = earlier.map((booking) => booking.endDate ?? '').sort().at(-1);
  const date = left >= trip.startDate && left < trip.endDate ? left : day;
  return { date, ...(date < trip.endDate && { endDate: trip.endDate }) };
}

const minutes = (text) => Number(text.slice(0, 2)) * 60 + Number(text.slice(3));
export function bookingProblem({ kind, title, date, time, endDate, endTime, url }) {
  const asks = ASKS[kind];
  if (!title) return `請填${asks.title}。`;
  if (asks.form === 'stay' && date && endDate && (kind === '住宿' ? endDate <= date : `${endDate} ${endTime ?? '99'}` < `${date} ${time ?? ''}`)) return `${asks.end}要在${asks.start}之後。`;
  if (kind === '航班' && date && endDate && endDate < addDays(date, -1)) return '抵達不能比起飛早這麼多。'; // One day less is possible across the date line.
  // Across a border to the west a train can arrive a little before it left. More than that is a slip.
  if (kind === '火車' && date && endDate && (endDate < date || (endDate === date && time && endTime && minutes(time) - minutes(endTime) > 120))) return '抵達要在開車之後。';
  if (url && (!/^https?:\/\/[^\s/]+\.\S+$/i.test(url) || url.length > 500)) return '網址看起來不完整，請整段複製再貼一次。';
  return null;
}

// The number alone: a phone would dial the digits of an extension as well.
export function dialable(text) {
  const [number] = text.normalize('NFKC').match(/\+?\d[\d\s().-]*/) ?? [''];
  const digits = toDial(number);
  return digits.length > 2 ? digits : null;
}
