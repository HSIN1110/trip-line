// What pictures and the booklet say about a trip, and what of a note friends may see. Needs no page.
import { shortDate, tripDays, weekday } from './core.js';
import { spanText } from './day.js';
import { linkify } from './formats.js';

const DATE = /\d{4}[-/.]\d{1,2}[-/.]\d{1,2}/g;
const LONG_NUMBER = /\d(?:[ ()-]?\d){7,}/;
// Also one written with a space or two around its dashes: 02 - 2345 - 6789.
const PHONE = /(?:\+|\b0)\d(?:[ ().–-]{0,3}\d){6,}/;
const LABEL = '(?:編號|代號|代碼|序號|票號|密碼|確認碼|驗證碼|門碼|鎖碼|暗號|訂單|護照|身分證|帳號|卡號|房號|booking|reference|confirmation|passw|passcode|PNR|\\bPIN\\b|\\bcode\\b|\\bID\\b)';
// A label with any number behind it, however short: 密碼：12-34.
const CODE = new RegExp(`${LABEL}[^\\n]*(?:\\d|[A-Za-z0-9](?:-?[A-Za-z0-9]){2,})`, 'i');
// The name of a network is no secret, what stands behind it is: WiFi: cafe1234.
const WIFI = /wi-?fi(?:[^\n]*\d|[^\S\n]*[:=是][^\S\n]*[a-z0-9]{3,})/i;
// 訂位：AB12CD. A time or a number of people may stand there as well, so only what looks like a code counts.
const BOOKED = '(?:訂位|訂房|訂票|預約|預訂|取票|報到|會員)';
const PLAIN = '(?!\\d{1,2}(?:am|pm|pax)(?![a-z\\d]))';
const BOOKING = new RegExp(`${BOOKED}[^\\S\\n]*(?:[:=是為][^\\S\\n]*)?${PLAIN}(?:(?=[a-z-]*\\d)(?=[\\d-]*[a-z])[a-z\\d-]{4,}|\\d(?:-?\\d){4,})|${BOOKED}[^\\S\\n]*[:=][^\\S\\n]*${PLAIN}[a-z\\d](?:-?[a-z\\d]){4,}`, 'i');
// A word in capitals may be the name of a shop, but nobody can tell, and what is left out can be seen before sending.
const CAPITALS = '(?:[A-ZＡ-Ｚ](?:-?[A-ZＡ-Ｚ]){4,}|[A-ZＡ-Ｚ]{2,}-[A-ZＡ-Ｚ]{2,})';
const BOOKING_IN_CAPITALS = new RegExp(`${BOOKED}[^\\S\\n]*(?:[:=是為][^\\S\\n]*)?${CAPITALS}(?![A-Za-z])`);
const [ABC, NUM] = ['A-Za-zＡ-Ｚａ-ｚ', '\\d０-９'];
// The same on the next line: with letters and figures, in capitals, or a long number, but no date.
const BOOKING_BELOW = new RegExp(`(^|[\\n，。；！？])[^\\n，。；！？]*${BOOKED}[^\\S\\n]*[：:=＝是為]?[^\\S\\n]*\\n\\s*(?!\\d{4}[-/.]\\d{1,2}[-/.]\\d)${PLAIN}(?:(?=[${ABC}-]*[${NUM}])(?=[${NUM}-]*[${ABC}])[${ABC}${NUM}-]{4,}|[${NUM}](?:-?[${NUM}]){4,}|${CAPITALS})(?![${ABC}${NUM}])[^\\S\\n]*[，。；！？]?`, 'g');
// Without its beginning it is an address all the same: booking.example/order?pin=1
const ADDRESS = /(?:^|[^a-z\d.-])(?:www\.|(?:[a-z\d-]+\.)+[a-z]{2,}[/?#])\S/i;
// 訂房代碼： at the end of a line, and the code on the next one.
const CODE_BELOW = new RegExp(`(^|[\\n，。；！？])[^\\n，。；！？]*${LABEL}[^\\S\\n]*[：:=＝是為]?[^\\S\\n]*\\n\\s*[^\\n]*[A-Za-z0-9Ａ-Ｚａ-ｚ０-９][^\\n]*`, 'gi');
const isPrivate = (words) => {
  const plain = words.normalize('NFKC').replace(DATE, '');
  return LONG_NUMBER.test(plain) || PHONE.test(plain) || CODE.test(plain) || BOOKING.test(plain) || BOOKING_IN_CAPITALS.test(plain) || WIFI.test(plain) || ADDRESS.test(plain) || /\S@\S/.test(plain) || linkify(plain).some((part) => part.href);
};

// A note without the parts that hold a phone number, an address on the web, or a code. What is left still reads well.
export function publicNote(note) {
  const parts = note.replace(/\r\n?/g, '\n').replace(CODE_BELOW, '$1').replace(BOOKING_BELOW, '$1').match(/[^，。；！？\n]+?(?:[，。；！？\n]+|[,;.!?] +|$)/g) ?? [];
  return parts.filter((part) => !isPrivate(part)).join('').replace(/\s*\n\s*/g, '\n').trim().replace(/[，；,;]$/, '');
}

// The address of a booking usually has the booking behind a question mark, but not always. So no address goes to others
// unless someone has seen it and says so, and these not even then.
const isPublic = (url) => url && !/[?#@]/.test(url);

// The trip as others get it: without notes and addresses, or with what of them is not private.
export const publicTrip = (trip, { notes = false } = {}) => ({
  ...trip, stops: trip.stops.map(({ url, ...stop }) => ({ ...stop, note: notes ? publicNote(stop.note) : '', ...(notes && isPublic(url) && { url }) })),
});

export function publicName(name, kind = '景點') {
  const kept = linkify(name).filter((part) => !part.href).join('').replace(LONG_NUMBER, '').replace(/[（(]\s*[)）]/g, '');
  return kept.replace(/\s+/g, ' ').trim() || kind;
}

// The same words as beside the stops in the app. `label` is the name of the way of moving.
export const wayWords = (way, label) => `${way.by ? label : '路上'}${way.given ? ' ' : '約 '}${spanText(way.minutes)}`;
export const distanceText = (km) => (km < 1 ? `${Math.max(50, Math.round(km * 20) * 50)} 公尺` : `${km < 10 ? km.toFixed(1) : Math.round(km)} 公里`);

// From when to when, or which days when some in between are left out.
export function whenWords(trip, days) {
  const all = tripDays(trip);
  const numbers = days.map((date) => all.indexOf(date) + 1);
  if (numbers.at(-1) - numbers[0] !== days.length - 1) return { some: `第 ${numbers.join('、')} 天` };
  const at = (date) => [shortDate(date), weekday(date)];
  return { year: days[0].slice(0, 4), from: at(days[0]), to: days.length > 1 ? at(days.at(-1)) : null };
}

// Fit for every phone and computer to save under.
export const fileName = (name) => name.replace(/[\\/:*?"<>|\x00-\x1f]+/g, ' ').replace(/\s+/g, ' ').replace(/^[. ]+|[. ]+$/g, '').slice(0, 60).replace(/[\ud800-\udbff]$/, '') || '行程';
