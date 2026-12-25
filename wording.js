// What pictures and the booklet say about a trip, and what of a note friends may see. Needs no page.
import { shortDate, tripDays, weekday } from './core.js';
import { spanText } from './day.js';
import { linkify } from './formats.js';

const DATE = /\d{4}[-/.]\d{1,2}[-/.]\d{1,2}/g;
const LONG_NUMBER = /\d(?:[ ()-]?\d){7,}/;
// Also one written with a space or two around its dashes: 02 - 2345 - 6789.
const PHONE = /(?:\+|\b0)\d(?:[ ().–-]{0,3}\d){6,}/;
const LABEL = '(?:編號|代號|代碼|序號|密碼|確認碼|驗證碼|門碼|鎖碼|暗號|訂單|護照|身分證|帳號|卡號|房號|booking|reference|confirmation|passw|passcode|PNR|\\bPIN\\b|\\bcode\\b|\\bID\\b)';
// A label with any number behind it, however short: 密碼：12-34.
const CODE = new RegExp(`${LABEL}[^\\n]*(?:\\d|[A-Za-z0-9]{3,})`, 'i');
// The name of a network is no secret, what stands behind it is: WiFi: cafe1234.
const WIFI = /wi-?fi(?:[^\n]*\d|[^\S\n]*[:=是][^\S\n]*[a-z0-9]{3,})/i;
// 訂房代碼： at the end of a line, and the code on the next one.
const CODE_BELOW = new RegExp(`[^\\n，。；！？]*${LABEL}[^\\S\\n]*[：:=＝是為]?[^\\S\\n]*\\n\\s*[^\\n]*[A-Za-z0-9Ａ-Ｚａ-ｚ０-９][^\\n]*`, 'gi');
const isPrivate = (words) => {
  const plain = words.normalize('NFKC').replace(DATE, '');
  return LONG_NUMBER.test(plain) || PHONE.test(plain) || CODE.test(plain) || WIFI.test(plain) || /\S@\S/.test(plain) || linkify(plain).some((part) => part.href);
};

// A note without the parts that hold a phone number, an address on the web, or a code. What is left still reads well.
export function publicNote(note) {
  const parts = note.replace(/\r\n?/g, '\n').replace(CODE_BELOW, '').match(/[^，。；！？\n]+?(?:[，。；！？\n]+|[,;.!?] +|$)/g) ?? [];
  return parts.filter((part) => !isPrivate(part)).join('').replace(/\s*\n\s*/g, '\n').trim().replace(/[，；,;]$/, '');
}

// The trip as others get it: with no notes at all, or with what of them is not private.
export const publicTrip = (trip, { notes = false } = {}) => ({ ...trip, stops: trip.stops.map((stop) => ({ ...stop, note: notes ? publicNote(stop.note) : '' })) });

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
