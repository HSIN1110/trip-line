// A trip in the shapes other apps understand, and places as other apps write them. Nothing here touches the page.
import * as core from './core.js';

export function tripText(trip) {
  const days = core.tripDays(trip).map((date, i) => {
    const stops = trip.stops.filter((s) => s.date === date).map((s) => `${s.time} ${s.name}`.trim());
    return [`第 ${i + 1} 天 ${core.shortDate(date)}（${core.weekday(date)}）`, ...(stops.length ? stops : ['未安排'])].join('\n');
  });
  return [`${trip.name}\n${core.daySpan(trip, trip.startDate.replaceAll('-', '/'))}`, ...days].join('\n\n');
}

export function settlementText(trip) {
  const name = (id) => trip.people.find((p) => p.id === id).name;
  const lines = core.settleUp(trip).map((t) => `${name(t.from)} 給 ${name(t.to)} ${core.formatAmount(t.amount, trip.currency)}`);
  return [`${trip.name} 分帳`, ...(lines.length ? lines : ['都結清了'])].join('\n');
}

// Calendar files allow 75 bytes a line; a Chinese character takes three and must not be cut in half.
function fold(line) {
  const lines = [''];
  let size = 0;
  for (const char of line) {
    const bytes = new TextEncoder().encode(char).length;
    if (size + bytes > 74) { lines.push(' '); size = 1; }
    lines[lines.length - 1] += char;
    size += bytes;
  }
  return lines.join('\r\n');
}

// Times carry no zone, so the calendar shows 09:30 as 09:30 wherever the phone is.
export function tripCalendar(trip, now = new Date()) {
  const text = (value) => value.replace(/[\\;,]/g, '\\$&').replace(/\r\n?|\n/g, '\\n').replace(/[\x00-\x08\x0b-\x1f\x7f]/g, '');
  const compact = (value) => value.replace(/[-:]/g, '');
  const stamp = `${compact(now.toISOString().slice(0, 19))}Z`;
  const event = (id, ...lines) => ['BEGIN:VEVENT', `UID:${id}@trip-line`, `DTSTAMP:${stamp}`, ...lines, 'END:VEVENT'];
  const later = (date, time, minutes) => new Date(Date.parse(`${date}T${time}:00Z`) + minutes * 60000).toISOString().slice(0, 16);
  const stops = trip.stops.filter((s) => s.time).flatMap((s) => {
    const start = `${s.date}T${s.time}`;
    const following = trip.stops.filter((o) => o.time).map((o) => `${o.date}T${o.time}`).filter((time) => time > start);
    const end = s.stay ? later(s.date, s.time, s.stay) : [later(s.date, s.time, 60), ...following].sort()[0];
    return event(s.id, `DTSTART:${compact(start)}00`, `DTEND:${compact(end)}00`, `SUMMARY:${text(s.name)}`,
      ...(s.lat === null ? [] : [`LOCATION:${text(s.name)}`, `GEO:${s.lat.toFixed(6)};${s.lng.toFixed(6)}`]), ...(s.note ? [`DESCRIPTION:${text(s.note)}`] : []),
      'BEGIN:VALARM', 'ACTION:DISPLAY', 'TRIGGER:-PT30M', `DESCRIPTION:${text(s.name)}`, 'END:VALARM');
  });
  const whole = event(trip.id, `DTSTART;VALUE=DATE:${compact(trip.startDate)}`, `DTEND;VALUE=DATE:${compact(core.addDays(trip.endDate, 1))}`,
    `SUMMARY:${text(trip.name)}`, `DESCRIPTION:${text(tripText(trip))}`, 'TRANSP:TRANSPARENT');
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//trip-line//TW', 'CALSCALE:GREGORIAN', ...whole, ...stops, 'END:VCALENDAR', ''].map(fold).join('\r\n');
}

const MAX_SHARED = 300000;
const MAX_STOPS = 500;
const STOP_EXTRAS = ['stay', 'by', 'ride', 'open', 'close', 'shut', 'url', 'country', 'rating'];
const TRIP_EXTRAS = ['place', 'cover', 'theme', 'by'];
const only = (from, keys) => Object.fromEntries(keys.filter((key) => from?.[key] !== undefined).map((key) => [key, from[key]]));
// No longer than the forms allow, not ending in half an emoji, and without marks that make text read in another direction.
const cut = (value, most) => (typeof value === 'string' ? value.replace(/[\u202a-\u202e\u2066-\u2069]/g, '').slice(0, most).replace(/[\ud800-\udbff]$/, '') : value);
async function pass(bytes, stream, limit = Infinity) {
  const reader = new Blob([bytes]).stream().pipeThrough(stream).getReader();
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return new Blob(chunks).arrayBuffer();
    size += value.length;
    // A tiny link can unpack into something enormous.
    if (size > limit) { reader.cancel(); throw new Error('too large'); }
    chunks.push(value);
  }
}

// The plan only: no money, checklist or memo. The link carries it all, so no server is involved.
export async function encodeTrip(trip) {
  const days = core.tripDays(trip);
  const near = (degrees) => Number(degrees.toFixed(5));
  // What came later sits behind the rest, where older versions of the app do not look.
  const some = (from, keys) => { const found = keys.filter((key) => from[key] !== undefined); return found.length ? Object.fromEntries(found.map((key) => [key, from[key]])) : null; };
  const stops = trip.stops.map((s) => {
    const more = some(s, STOP_EXTRAS);
    const place = s.lat === null ? (more ? [null, null] : []) : [near(s.lat), near(s.lng)];
    return [days.indexOf(s.date), s.time, s.name, s.note, Math.max(0, core.KINDS.indexOf(s.kind)), ...place, ...(more ? [more] : [])];
  });
  const about = some(trip, TRIP_EXTRAS);
  const plain = new TextEncoder().encode(JSON.stringify([1, trip.name, trip.startDate, days.length, trip.currency, stops, ...(about ? [about] : [])]));
  if (plain.length > MAX_SHARED || stops.length > MAX_STOPS) throw new Error('too large');
  // Not deflate-raw: this one carries a checksum, so an altered link cannot open as another trip.
  const packed = globalThis.CompressionStream ? new Uint8Array(await pass(plain, new CompressionStream('deflate'))) : (await import('./inflate.js')).store(plain);
  return btoa(Array.from(packed, (byte) => String.fromCharCode(byte)).join('')).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

export async function decodeTrip(text, newId) {
  try {
    const packed = Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), (char) => char.charCodeAt(0));
    const plain = globalThis.DecompressionStream ? await pass(packed, new DecompressionStream('deflate'), MAX_SHARED) : (await import('./inflate.js')).inflate(packed, MAX_SHARED);
    const [version, name, startDate, length, currency, stops, about] = JSON.parse(new TextDecoder().decode(plain));
    // Very long texts or lists would freeze the phone of whoever opens the link.
    if (version !== 1 || !(length >= 1 && length <= core.MAX_DAYS) || stops.length > MAX_STOPS) throw new Error('unknown format');
    const trip = {
      id: newId(), name: cut(name, 100), startDate, endDate: core.addDays(startDate, length - 1), currency, budget: 0, expenses: [], ...only(about, TRIP_EXTRAS), ...(about?.place && { place: { ...about.place, name: cut(about.place.name, 80) } }),
      stops: stops.map(([day, time, stopName, note, kind, lat = null, lng = null, more]) => ({ id: newId(), date: core.addDays(startDate, day), time, name: cut(stopName, 100), lat, lng, note: cut(note, 1000), ...(kind ? { kind: core.KINDS[kind] } : {}), ...only(more, STOP_EXTRAS) })),
    };
    // A link can come from anyone, so it passes the same checks as a backup file.
    return core.parseState(JSON.stringify({ schemaVersion: 1, trips: [trip] })).trips[0];
  } catch {
    throw new Error('這個連結不完整，請朋友重新傳一次。');
  }
}

// What ends the sentence is no part of the address, but a bracket that was opened in it is: /wiki/Paris_(mythology)
function trimmed(link) {
  let end = link.length;
  let open = link.split(')').length - link.split('(').length; // closed more often than opened
  for (; end && (/[.,;:!?]/.test(link[end - 1]) || (link[end - 1] === ')' && open > 0)); end -= 1) if (link[end - 1] === ')') open -= 1;
  return link.slice(0, end);
}

// What to dial. The (0) of +81 (0)75 is for calls within the country only, but Italy keeps it from abroad as well.
export const toDial = (text) => text.replace(/^(\+(?!39)\d{1,3}[\s-]*)\(0\)/, '$1').replace(/[^\d+]/g, '');

// Splits a note into plain text, web links and phone numbers.
export function linkify(text) {
  const parts = [];
  let last = 0;
  for (const { 0: found, index } of text.matchAll(/https?:\/\/[^\s<>"'，。、；！？）」]+|(?:\+\d{1,3}|\b0)[\d ()-]{7,16}\d\b/gi)) {
    const web = /^http/i.test(found);
    // "02-2345-6789 18:00" is a number and a time, not one long number.
    const number = () => (/[:：/]/.test(text[index + found.length] ?? '') ? found.replace(/ \d{1,2}$/, '') : found).replace(/^(0[1-9](?:\D*\d){7,}?) .*$/, '$1');
    const link = web ? trimmed(found) : number();
    const digits = link.replace(/\D/g, '').length;
    if (web || (digits >= 9 && digits <= 15)) {
      parts.push(text.slice(last, index), { text: link, href: web ? link : `tel:${toDial(link)}` });
      last = index + link.length;
    }
  }
  return [...parts, text.slice(last)].filter((part) => part !== '');
}

// Coordinates, or a map link that carries them. Null means an ordinary name; short links hide the place.
export function readPlace(text) {
  const pair = '(-?\\d{1,3}\\.\\d+)\\s*[,，]\\s*(-?\\d{1,3}\\.\\d+)';
  const raw = text.match(/https?:\/\/\S+/i)?.[0];
  if (!raw) {
    const [, lat, lng] = text.trim().match(new RegExp(`^[(（]?${pair}[)）]?$`)) ?? [];
    return lat ? spot(lat, lng, '') : degrees(text.trim());
  }
  let link = raw;
  try { link = decodeURIComponent(raw.replaceAll('+', ' ')); } catch { /* keep it as typed */ }
  const named = link.match(/\/place\/([^/@?]+)\//)?.[1] ?? '';
  // !3d!4d is the place itself, the last one if there was an earlier search. @ is only the middle of the screen, and on
  // a route that is somewhere on the way.
  const patterns = ['.*!3d(-?\\d+\\.\\d+)!4d(-?\\d+\\.\\d+)', `[?&](?:q|query|ll|coordinate|destination)=(?:loc:)?${pair}`, `/(?:place|search)/${pair}`];
  for (const pattern of link.includes('/maps/dir/') ? patterns : [...patterns, `@${pair}`]) {
    const [, lat, lng] = link.match(new RegExp(pattern)) ?? [];
    const found = spot(lat, lng, /^[\d.,°'" NSEW-]+$/.test(named) ? '' : named);
    if (found) return found;
  }
  return { hidden: true };
}

// 25°02'02.0"N 121°33'52.2"E and 25.0339° N, 121.5645° E, as Google and Apple write them.
function degrees(text) {
  const part = (signs) => `(\\d{1,3}(?:\\.\\d+)?)\\s*°\\s*(?:([0-5]?\\d(?:\\.\\d+)?)\\s*['′’]\\s*(?:([0-5]?\\d(?:\\.\\d+)?)\\s*(?:["″”]|''))?)?\\s*([${signs}])`;
  const [, ...found] = text.match(new RegExp(`^[(（]?${part('NS')}\\s*[,，]?\\s*${part('EW')}[)）]?$`, 'i')) ?? [];
  if (!found.length) return null;
  const [lat, lng] = [found.slice(0, 4), found.slice(4)].map(([whole, minutes = 0, seconds = 0, side]) => (/[SW]/i.test(side) ? -1 : 1) * (Number(whole) + minutes / 60 + seconds / 3600));
  return spot(lat, lng, '');
}

function spot(lat, lng, name) {
  const [y, x] = [Number(lat), Number(lng)];
  return lat !== undefined && Math.abs(y) <= 90 && Math.abs(x) <= 180 ? { lat: y, lng: x, name } : null;
}

// What Google Maps and other apps send through the phone's share menu: a name, an address, a link.
export function readShared({ title = '', text = '', url = '' }) {
  const lines = [...new Set([title, ...text.split('\n'), url].map((line) => line.trim()).filter(Boolean))];
  const name = lines.find((line) => !/^https?:\/\//i.test(line)) ?? '';
  const place = readPlace(lines.join(' '));
  return { name: cut(name, 100), note: cut(lines.filter((line) => line !== name).join('\n'), 1000), ...(place?.lat !== undefined && { lat: place.lat, lng: place.lng }) };
}
