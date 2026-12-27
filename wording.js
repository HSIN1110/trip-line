// What pictures and the booklet say about a trip, and what of a note friends may see. Needs no page.
import { shortDate, tripDays, weekday } from './core.js';
import { spanText } from './day.js';
import { linkify } from './formats.js';

// Dates are no secret: 2027-04-01 is one, what stands in the middle of 859495-4-45 is not.
const DATE = /^\d{4}([-/.])(?:0?[1-9]|1[0-2])\1(?:0?[1-9]|[12]\d|3[01])$/;
const withoutDates = (words) => words.replace(/[a-z\d]+(?:[-/.][a-z\d]+)*/gi, (part) => (DATE.test(part) ? '' : part));
const LONG_NUMBER = /\d(?:[ ()-]?\d){7,}/;
// Also one written with a space or two around its dashes: 02 - 2345 - 6789.
const PHONE = /(?:\+|\b0)\d(?:[ ().–-]{0,3}\d){6,}/;
// The name of a network is no secret, what stands behind it is: WiFi: cafe1234.
const WIFI = /wi-?fi(?:[^\n]*\d|[^\S\n]*[:=是][^\S\n]*[a-z0-9]{3,})/i;
// Without its beginning it is an address all the same: booking.example/order?pin=1
const ADDRESS = /(?:^|[^a-z\d.-])(?:www\.|(?:[a-z\d-]+\.)+[a-z]{2,}[/?#])\S/i;

// The box with the key in it opens with a few figures: 鑰匙盒 3-5-7-9. Which floor it is on may stay.
const KEY_BOX = /(?:鑰匙[盒箱]|钥匙[盒箱]|キーボックス|key ?box|lock ?box)[^\n]*\d(?:[ -]?\d){2,}/i;

// Behind these a time, a price or a number of people may stand as well, so there it takes something that looks like a code.
const BOOKED = '(?:訂位|訂房|訂票|訂桌|訂餐|預約|預訂|預定|取票|取貨|兌換|報到|入住|會員|check-?in|予約|受付|预订|预约|预定|订位|订房|订票|QR ?碼)';
const LABEL = `(?:${BOOKED}(?:單?號碼?|碼|[^\\S\\n]*#)|編號|代號|代碼|序號|票號|密碼|確認碼|驗證碼|門碼|鎖碼|暗號|訂單|護照|身分證|身份證|帳號|卡號|房號|密語|番号|番號|暗証|パスワード|旅券|密码|订单|编号|代码|序列号|票号|确认[码号]|验证码|门码|预订[码号]|护照|身份证|账号|卡号|房号|booking|reference|confirmation|passw|passcode|PNR|\\bPIN\\b|\\bcode\\b|\\bID\\b)`;
// A label with any number behind it, however short: 密碼：12-34.
const CODE = new RegExp(`${LABEL}[^\\n]*(?:\\d|[A-Za-z0-9](?:-?[A-Za-z0-9]){2,})`, 'i');
const ABOUT = new RegExp(`${LABEL}|${BOOKED}`, 'i');
// 10am, 9am-5pm, 12pax, three days with two nights, and a shop with a number in its name.
const PLAIN = '(?!(?:\\d{1,4}(?:am|pm|pax)(?:-\\d{1,2}(?:am|pm))?|\\d{1,2}[dn]\\d{1,2}[dn]|7-eleven)(?![a-z\\d-]))';
// Letters with figures, or five figures that are no price.
const MIXED = `${PLAIN}(?:(?=[a-z-]*\\d)(?=[\\d-]*[a-z])[a-z\\d-]{4,}|\\d(?:-?\\d){4,}(?!-?\\d|\\s*[元円圓塊]))`;
// A word in capitals may be the name of a shop, but nobody can tell, and what is left out can be seen before sending.
const CAPITALS = '(?:(?=(?:-?[A-Z]){4})[A-Z]+(?:-[A-Z]+)+|[A-Z]{5,})(?![A-Za-z])';
const LOOKS = [new RegExp(`(?:^|[^a-z\\d$¥-])${MIXED}`, 'i'), new RegExp(`(?:^|[^A-Za-z\\d-])${CAPITALS}`)];
const OPENS = [new RegExp(`^[\\s#(「[:]*${MIXED}`, 'i'), new RegExp(`^[\\s#(「[:]*${CAPITALS}`)];
// Six small letters say nothing by themselves, but they do right behind 訂位：
const SMALL = new RegExp(`${BOOKED}[^a-zA-Z\\d]{0,4}[:=是為][^\\S\\n]*[a-z]{6}(?![A-Za-z])`);
const isPrivate = (plain) => LONG_NUMBER.test(plain) || PHONE.test(plain) || CODE.test(plain) || WIFI.test(plain) || KEY_BOX.test(plain) || ADDRESS.test(plain) || SMALL.test(plain)
  || (ABOUT.test(plain) && LOOKS.some((look) => look.test(plain))) || /\S@\S/.test(plain) || linkify(plain).some((part) => part.href);

// The word comes last, so what it is about comes next: 訂房代碼： at the end of a line, and the code on the next one.
const LABEL_LAST = new RegExp(`${LABEL}[\\s:=是為]*$`, 'i');
const ABOUT_LAST = new RegExp(`(?:${LABEL}|${BOOKED})[\\s:=#(碼號單是為的了好囉喔]*$`, 'i');
const END = /[，。；！？,;.!?\s]+$/;
// Flights are numbered like bookings: 報到，搭 BR198.
const FLIGHT = /航班|班機|起飛|降落|轉機|搭/;

// A note without the parts that hold a phone number, an address on the web, or a code. What is left still reads well.
export function publicNote(note) {
  const parts = (note.replace(/\r\n?/g, '\n').match(/[^，。；！？\n]+?(?:[，。；！？\n]+|[,;.!?] +|$)/g) ?? []).map((text) => ({ text, plain: withoutDates(text.normalize('NFKC')) }));
  const out = new Set(parts.filter(({ plain }) => isPrivate(plain)));
  const onlyCode = ({ plain }) => OPENS.some((look) => { const [code] = plain.match(look) ?? []; return code && !/[^\s)」\]]/.test(plain.replace(END, '').slice(code.length)); });
  parts.forEach((part, i) => {
    const last = part.plain.replace(END, '');
    const next = parts[i + 1];
    // A code beside the word, in front of it or behind: AB1234，訂位. On a line of its own it has to stand alone.
    const about = (other, between) => other && ABOUT.test(other.plain) && (!between.text.includes('\n') || onlyCode(part));
    if (LOOKS.some((look) => look.test(part.plain)) && !FLIGHT.test(part.plain) && (about(parts[i - 1], parts[i - 1]) || about(next, part))) out.add(part);
    if (!next || !ABOUT_LAST.test(last)) return;
    const newLine = /\n\s*$/.test(part.text);
    // After a label the whole line is about it, as soon as there is a letter or a figure in it.
    const line = [];
    if (newLine && LABEL_LAST.test(last)) for (const one of parts.slice(i + 1, i + 40)) { line.push(one); if (one.text.includes('\n')) break; }
    const found = line.some(({ plain }) => /[a-z\d]/i.test(plain)) ? line
      : onlyCode(next) || (newLine && OPENS.some((look) => look.test(next.plain))) ? [next] : [];
    if (found.length) for (const one of [part, ...found]) out.add(one);
  });
  return parts.map((part) => (!out.has(part) ? part.text : part.text.includes('\n') ? '\n' : '')).join('').replace(/\s*\n\s*/g, '\n').trim().replace(/[，；,;]$/, '');
}

// The address of a booking usually has the booking behind a question mark, but not always. So no address goes to others
// unless someone has seen it and says so, and these not even then.
const isPublic = (url) => url && !/[?#@]/.test(url);

// The trip as others get it: without notes and addresses, or with what of them is not private. Names lose the phone
// numbers and addresses somebody put there, as they do in the pictures.
export const publicTrip = (trip, { notes = false } = {}) => ({
  ...trip, name: publicTitle(trip.name), stops: trip.stops.map(({ url, ...stop }) => ({ ...stop, name: publicName(stop.name, stop.kind), note: notes ? publicNote(stop.note) : '', ...(notes && isPublic(url) && { url }) })),
});

// A mail address, one on the web without its beginning, a date (which stays), and any long number.
const IN_NAMES = new RegExp(`[\\w.+-]+@[\\w-]+\\.[\\w.-]+|(?:\\bwww\\.|\\b(?:[A-Za-z\\d-]+\\.)+[a-z]{2,}[/?#])[\\x21-\\x7e]*|\\b\\d{4}([-/.])\\d{1,2}\\1\\d{1,2}\\b(?![ ()-]?\\d)|${PHONE.source}|${LONG_NUMBER.source}`, 'g');
// A code right behind the word for it goes together with that word: 旅館 訂位代號 AB12CD. Where such a word is only part of
// the name (密碼咖啡, 預約制) nothing like a code follows it at once.
const SIGN = 'A-Za-z\\d０-９Ａ-Ｚａ-ｚ';
const BEHIND = '[\\s:：=＝是為为は#＃]*';
const HAS_FIGURE = `(?=[A-Za-zＡ-Ｚａ-ｚ-]*[\\d０-９])`;
const KEYS = '(?:密碼|密码|密語|門碼|门码|鎖碼|暗証番号|暗証|パスワード|password|passcode|\\bPIN\\b|鑰匙[盒箱]|钥匙[盒箱]|キーボックス|key ?box|lock ?box)';
const DOORS = '(?:(?:門鎖|大門|房門|门锁|大门|房门|wi-?fi)\\s*)?';
// A key may be two figures long. Anything else with a number takes four, as 編號 A01 is where to go in a museum.
const CODES_IN_NAMES = [
  new RegExp(`${DOORS}${KEYS}${BEHIND}${HAS_FIGURE}[${SIGN}](?:-?[${SIGN}])+[#＃]?`, 'gi'),
  new RegExp(`(?:${BOOKED})?${LABEL}(?:\\s*(?:no\\b\\.?|number|code))?${BEHIND}${HAS_FIGURE}[${SIGN}](?:-?[${SIGN}]){3,}`, 'gi'),
  new RegExp(`(?:訂位|訂房|訂票|預約|預訂|預定|予約|预订|预约|预定|订位|订房|订票)${BEHIND}(?=[A-Z]*\\d)(?=\\d*[A-Z])[A-Z\\d]{6,}(?![A-Za-z\\d])`, 'g'),
];
export function publicName(name, kind = '景點') {
  const kept = linkify(name).filter((part) => !part.href).join('').replace(IN_NAMES, (part) => (DATE.test(part) ? part : '')).replace(/[（(]\s*[)）]/g, '');
  return withoutCodes(kept).replace(/\s+/g, ' ').trim() || kind;
}

function withoutCodes(kept) {
  const rest = CODES_IN_NAMES.reduce((words, codes) => words.replace(codes, (part) => (DATE.test(part.match(/\d[\d./-]*$/)?.[0] ?? '') ? part : '')), kept);
  return rest === kept ? kept : rest.replace(/[（(]\s*[)）]/g, '').replace(/\s+(?=[，,、；;。)）])/g, '').replace(/[\s:：,，、/／-]+$/, '');
}

// The name of a trip often holds its dates, written in every way, so there only what is called a code goes.
export const publicTitle = (name = '') => withoutCodes(name).trim() || '旅程';

// The same words as beside the stops in the app. `label` is the name of the way of moving. A guess that says little stays there,
// where one can put it right.
export const wayWords = (way, label) => (way.loose ? label : `${way.by ? label : '路上'}${way.given ? ' ' : '約 '}${spanText(way.minutes)}`);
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
