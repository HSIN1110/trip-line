// A trip as a booklet to print or to read on the phone: A5 pages, drawn one after the other and bound into a PDF.
import * as core from './core.js';
import { ASKS, arrivalDay, dialable } from './bookings.js';
import { linkify } from './formats.js';
import { box, figure, finish, icon, loadCover, lookOf, newPage, newPen, put, rail, station, text } from './pen.js';
import { bindPages } from './pdf.js';
import { EDGE, LEFT, RAIL, RIGHT, WIDTH, dayUnit, drawEnd, drawSheet, drawUnits, emptyUnit, stopUnits, titleBlock } from './stations.js';
import { fill, linksOn } from './typeset.js';

const A5 = [148, 210].map((mm) => mm / 25.4 * 72);
const HEIGHT = WIDTH * 210 / 148;
const SCALE = 200 * 148 / 25.4 / WIDTH; // 200 dots to the inch
const QUALITY = 0.6; // the smallest that still looks clean at twice the size
const BAND = 176; // the coloured top of a page
const TOP = BAND + 44;
const BOTTOM = HEIGHT - 108;
const MARGIN = 60;
const INNER = WIDTH - 2 * MARGIN;
const LINE = 13;
const STYLE = { name: 38, note: 29, small: 27, time: 42, leave: 25, gap: 36 };
const PARTS = ['plan', 'bookings', 'checklist', 'contacts'];

// `parts` says what goes in besides the cover: plan, bookings, checklist, contacts, money. `onPage` hears how far it is.
export async function tripBooklet(trip, { parts = PARTS, look, onPage = () => {} } = {}) {
  await document.fonts?.ready;
  const wanted = new Set(parts);
  const all = core.tripDays(trip);
  const book = { trip, all, days: all, pen: newPen(), look: lookOf(look), style: STYLE, firstPage: new Map() };
  const image = await loadCover(book.look.cover);
  const sheets = [
    ...coverPages({ ...book, image, plan: wanted.has('plan') }),
    ...(wanted.has('plan') ? dayPages(book) : []),
    ...(wanted.has('bookings') && trip.bookings?.length ? listPages(book, '訂位', bookingUnits(book)) : []),
    ...(wanted.has('checklist') && trip.checklist?.length ? checklistPages(book) : []),
    ...(wanted.has('contacts') && (trip.contacts?.length || trip.memo?.trim()) ? listPages(book, trip.contacts?.length ? '聯絡人和重要資訊' : '重要資訊', contactUnits(book)) : []),
    ...(wanted.has('money') && (trip.expenses.length || trip.budget) ? listPages(book, '旅費', moneyUnits(book)) : []),
  ];
  sheets.forEach(({ date }, i) => { if (date && !book.firstPage.has(date)) book.firstPage.set(date, i + 1); });
  const pages = [];
  // One page at a time: a phone has no room for all of them.
  for (const [i, { draw }] of sheets.entries()) {
    const ctx = newPage(WIDTH, HEIGHT, SCALE);
    const { width, height } = ctx.canvas;
    box(ctx, 0, 0, WIDTH, HEIGHT, 0, book.look.paper);
    const links = [];
    draw(ctx, links);
    if (i) put(ctx, String(i + 1), RIGHT, HEIGHT - 44, figure(30), book.look.muted, 'right');
    const jpeg = await finish(ctx, 'image/jpeg', QUALITY);
    pages.push({ jpeg, width, height, links: links.map(([x, y, w, h, href]) => [x / WIDTH, y / HEIGHT, w / WIDTH, h / HEIGHT, href]) });
    onPage(i + 1, sheets.length);
  }
  return bindPages(pages, { title: trip.name, paper: A5 });
}

// Cover: the drawing, the name, and every day as a station. More than a week does not fit there and gets its own pages.
function coverPages(book) {
  const { look, all, image, plan } = book;
  const title = titleBlock(book);
  const rows = plan ? all.map((date, i) => dayRow(book, date, i)) : [];
  const beside = rows.length <= 7;
  const listed = beside ? rows.length * 92 + 60 : 0;
  const high = image ? HEIGHT - title.height - listed - 150 : 0;
  const draw = (ctx, links) => {
    box(ctx, 0, 0, WIDTH, HEIGHT, 0, look.coach);
    title.draw(ctx, high);
    const color = look.lines[0];
    const from = drawSheet(ctx, look, high + title.height, HEIGHT, color, LINE);
    if (!beside || !rows.length) { rail(ctx, RAIL, from, HEIGHT, LINE, color); return; }
    const units = rows.map((row) => row(92, true));
    const top = from - 8;
    const end = top + listed - 30;
    const last = drawUnits(ctx, units, top, { from, to: end, before: units[0], line: LINE });
    drawEnd(ctx, end + LINE / 2, LINE, last.color);
  };
  if (beside) return [{ draw }];
  const groups = fill(rows.map((row) => row(62, false)), BOTTOM - TOP);
  let before = null;
  return [{ draw }, ...groups.map((units, i) => {
    const incoming = before ?? units[0];
    before = units.at(-1);
    return { draw(ctx) {
      drawBand(ctx, book, '每日行程');
      const isLast = i === groups.length - 1;
      const height = units.reduce((sum, unit) => sum + unit.height, 0);
      const last = drawUnits(ctx, units, TOP, { from: BAND, to: isLast ? TOP + height + 10 : HEIGHT, before: incoming, line: LINE });
      if (isLast) drawEnd(ctx, TOP + height + 10 + LINE, LINE, last.color);
    } };
  })];
}

const dayRow = ({ pen, look, trip, firstPage }, date, i) => (height, dark) => ({
  height, dot: height / 2, color: look.lines[i % look.lines.length],
  draw(ctx, y) {
    const middle = y + height / 2;
    const names = trip.stops.filter((s) => s.date === date).map((s) => s.name);
    station(ctx, RAIL, middle, 17, look.lines[i % look.lines.length], look.paper);
    put(ctx, `${core.shortDate(date)} ${core.weekday(date)}`, 200, middle + 13, figure(36), dark ? '#fff' : look.ink, 'right');
    put(ctx, names.length ? pen.lines(names.join('、'), text(30), RIGHT - LEFT - 90, 1)[0] : '還沒安排', LEFT, middle + 11, text(30), names.length ? look.ink : look.muted);
    put(ctx, String(firstPage.get(date)), RIGHT, middle + 11, figure(30), look.muted, 'right');
  },
});

function drawBand(ctx, { pen, look, trip }, title, used = 0) {
  box(ctx, 0, 0, WIDTH, BAND, 0, look.coach);
  if (title) put(ctx, title, MARGIN, 116, text(54, 700), '#fff');
  const from = used || MARGIN + pen.width(title, text(54, 700));
  put(ctx, pen.lines(trip.name, text(27), RIGHT - from - 40, 1)[0], RIGHT, 114, text(27), look.onCoach, 'right');
}

// One or more pages for every day. The line runs through all of them, from the bottom of one page to the top of the next.
function dayPages(book) {
  const { pen, look, trip, all } = book;
  let before = null;
  return all.flatMap((date, index) => {
    const day = { ...book, date, number: index + 1, color: look.lines[index % look.lines.length], stops: trip.stops.filter((s) => s.date === date) };
    const groups = fill(day.stops.length ? stopUnits(day) : [emptyUnit(day)], BOTTOM - TOP);
    return groups.map((group, i) => {
      const plate = dayUnit({ ...day, again: i > 0, band: TOP });
      const incoming = before;
      const isLast = i === groups.length - 1;
      const isEnd = isLast && index === all.length - 1;
      const end = TOP + group.reduce((sum, { height }) => sum + height, 0);
      before = [plate, ...group].filter(({ dot }) => dot !== undefined).at(-1);
      return { date, draw(ctx) {
        drawBand(ctx, book, '', LEFT + pen.width(`${core.shortDate(date)}`, figure(68)) + 40 * (i ? 8 : 5));
        box(ctx, 0, BAND, EDGE, HEIGHT - BAND, 0, look.wash);
        const from = incoming ? 0 : plate.dot;
        box(ctx, RAIL - LINE * 1.3, from, LINE * 2.6, BAND - from, 0, look.paper);
        const last = drawUnits(ctx, [plate, ...group], 0, { from, to: isEnd ? end : HEIGHT, before: incoming ?? plate, line: LINE });
        if (isEnd) drawEnd(ctx, end + LINE, LINE, last.color);
        if (isLast) drawNotes(ctx, look, end + (isEnd ? 50 : 10));
      } };
    });
  });
}

// What is left of a day's page is for writing by hand.
function drawNotes(ctx, look, y) {
  if (BOTTOM - y < 250) return;
  put(ctx, '筆記', LEFT, y + 44, text(29, 700), look.muted);
  for (let line = y + 122; line <= BOTTOM; line += 64) box(ctx, LEFT, line, RIGHT - LEFT, 2, 0, look.rule);
}

// Pages without the line: a list under a title.
function listPages(book, title, units) {
  return fill(units, BOTTOM - TOP).map((group) => ({ draw(ctx, links) {
    drawBand(ctx, book, title);
    let y = TOP;
    for (const unit of group) { unit.draw(ctx, y, links); y += unit.height; }
  } }));
}

const space = (height, keep = false) => ({ height, keep, draw() {} });
const heading = (look, words) => ({ height: 74, keep: true, draw: (ctx, y) => { put(ctx, words, MARGIN, y + 46, text(34, 700), look.ink); box(ctx, MARGIN, y + 64, INNER, 3, 0, look.ink); } });

// Lines of ordinary text; phone numbers and web addresses in them can be tapped.
function paragraph(pen, look, words, { x = MARGIN, width = INNER, size = 29, color = look.ink, wrap = (unit) => unit } = {}) {
  const font = text(size);
  const lines = pen.lines(words, font, width);
  const links = linksOn(lines, words, linkify);
  return lines.map((line, i) => wrap({ height: size * 1.5, keep: i === 0 || i === lines.length - 2, draw(ctx, y, places) {
    put(ctx, line, x, y + size * 1.05, font, color);
    for (const { from, to, href } of links[i]) places.push([x + pen.width(line.slice(0, from), font), y, pen.width(line.slice(from, to), font), size * 1.5, href]);
  } }));
}

const TWO_ENDS = { 住宿: ['入住', '退房'], 租車: ['取車', '還車'] };
const ICON = { 火車: '交通', 租車: 'car', 餐廳: '餐飲', 其他: 'star' };
const dayWords = (date) => (date ? `${core.shortDate(date)}（${core.weekday(date)}）` : '');

// Every booking is a ticket with its number on the stub.
function bookingUnits({ pen, look, trip }) {
  const order = (b) => `${b.date ?? '9999'} ${b.time ?? '99'}`;
  return [...trip.bookings].sort((a, b) => order(a).localeCompare(order(b))).flatMap((b) => {
    const [x, width] = [MARGIN + 36, INNER - 72];
    const slice = (unit) => ({ ...unit, draw(ctx, y, links) { box(ctx, MARGIN, y - 0.5, INNER, unit.height + 1, 0, look.wash); unit.draw(ctx, y, links); } });
    const names = pen.lines(b.title, text(38, 700), width);
    // Where it goes from here to there; or else `to` is an address, which needs the room of a whole line.
    const leads = Boolean(b.from || (ASKS[b.kind].from && b.to));
    const address = leads ? '' : b.to?.trim();
    const twoEnds = leads || b.endDate || b.endTime;
    const units = [{ height: 70, keep: true, draw(ctx, y) {
      box(ctx, MARGIN, y, INNER, 71, [26, 26, 0, 0], look.wash);
      icon(ctx, ICON[b.kind] ?? b.kind, x + 18, y + 44, 38, look.coach);
      put(ctx, b.kind, x + 50, y + 54, text(28, 700), look.muted);
      if (!twoEnds) put(ctx, [dayWords(b.date), b.time].filter(Boolean).join(' '), x + width, y + 55, figure(34), look.ink, 'right');
    } }, ...names.map((line) => slice({ height: 52, keep: true, draw: (ctx, y) => put(ctx, line, x, y + 38, text(38, 700), look.ink) }))];
    if (twoEnds) units.push(...endUnits(pen, look, b, leads, x, width).map(slice));
    if (address) units.push(...paragraph(pen, look, address, { x, width, size: 30, wrap: slice }), slice(space(10, true)));
    const stub = [[ASKS[b.kind].code, b.code, figure(40)], ['電話', b.phone, figure(34)]].filter(([, value]) => value?.trim());
    const more = [b.url?.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, ''), b.note?.trim()];
    if (stub.length || more.some(Boolean)) units.push(tear(look));
    const beside = Math.max(170, ...stub.map(([label]) => pen.width(label, text(27)) + 30));
    for (const [label, value, font] of stub) {
      const lines = pen.lines(value, font, width - beside);
      units.push(...lines.map((line, i) => slice({ height: 56, keep: true, draw(ctx, y, links) {
        if (!i) put(ctx, label, x, y + 38, text(27), look.muted);
        put(ctx, line, x + beside, y + 40, font, look.ink);
        const call = label === '電話' && dialable(value);
        if (call) links.push([x + beside, y, pen.width(line, font), 56, `tel:${call}`]);
      } })));
    }
    if (more[0]) {
      const [line] = pen.lines(more[0], text(27), width, 1);
      units.push(slice({ height: 44, keep: true, draw(ctx, y, links) { put(ctx, line, x, y + 31, text(27), look.muted); links.push([x, y, pen.width(line, text(27)), 44, b.url]); } }));
    }
    if (more[1]) units.push(...paragraph(pen, look, more[1], { x, width, size: 27, color: look.muted, wrap: slice }));
    units.at(-1).keep = true;
    return [...units, { height: 60, draw: (ctx, y) => box(ctx, MARGIN, y - 1, INNER, 27, [0, 0, 26, 26], look.wash) }];
  });
}

// Where the stub is torn off: a dotted line between two notches.
const tear = (look) => ({ height: 44, keep: true, draw(ctx, y) {
  box(ctx, MARGIN, y - 0.5, INNER, 45, 0, look.wash);
  ctx.save();
  Object.assign(ctx, { strokeStyle: look.muted, lineWidth: 3, lineCap: 'round' });
  ctx.setLineDash([0, 13]);
  ctx.beginPath();
  ctx.moveTo(MARGIN + 36, y + 22);
  ctx.lineTo(MARGIN + INNER - 36, y + 22);
  ctx.stroke();
  ctx.restore();
  for (const x of [MARGIN, MARGIN + INNER]) { ctx.fillStyle = look.paper; ctx.beginPath(); ctx.arc(x, y + 22, 17, 0, 2 * Math.PI); ctx.fill(); }
} });

// From here to there, or from the first day to the last: two stations and the line between them.
function endUnits(pen, look, b, leads, x, width) {
  const half = width / 2 - 30;
  const [start, end] = TWO_ENDS[b.kind] ?? ['', ''];
  const font = text(30, leads ? 700 : 400);
  const places = (leads ? [b.from, b.to] : [start, end]).map((words) => (words ? pen.lines(words, font, half) : []));
  const when = [[dayWords(b.date), b.time], [dayWords(arrivalDay(b)), b.endTime]];
  const rows = Math.max(...places.map((lines) => lines.length));
  return [{ height: 118 + rows * 42, keep: true, draw(ctx, y) {
    const middle = y + 34;
    Object.assign(ctx, { strokeStyle: look.coach, lineWidth: 8 });
    ctx.beginPath();
    ctx.moveTo(x + 14, middle);
    ctx.lineTo(x + width - 14, middle);
    ctx.stroke();
    [x + 14, x + width - 14].forEach((at) => station(ctx, at, middle, 14, look.coach, look.wash));
    when.forEach(([date, time], i) => {
      const [at, align] = i ? [x + width, 'right'] : [x, 'left'];
      put(ctx, [date, time].filter(Boolean).join(' '), at, middle + 62, figure(36), look.ink, align);
      places[i].forEach((line, n) => put(ctx, line, at, middle + 106 + n * 42, font, leads ? look.ink : look.muted, align));
    });
  } }];
}

// Two columns with boxes to tick.
function checklistPages(book) {
  const { pen, look, trip } = book;
  const width = (INNER - 48) / 2;
  const named = [...new Set(trip.checklist.map((item) => item.group ?? ''))].filter(Boolean);
  const groups = trip.checklist.some((item) => !item.group) ? [...named, ''] : named;
  const units = groups.flatMap((group) => {
    const items = trip.checklist.filter((item) => (item.group ?? '') === group);
    const name = group || (groups.length > 1 ? '其他' : '');
    return [...(name ? pen.lines(name, text(31, 700), width).map((line, i, all) => ({ height: i < all.length - 1 ? 44 : 64, keep: true, draw: (ctx, y, x) => {
      put(ctx, line, x, y + 38, text(31, 700), look.ink);
      if (i === all.length - 1) box(ctx, x, y + 52, width, 3, 0, look.ink);
    } })) : []), ...items.map((item) => itemUnit(pen, look, item, width)), space(26)];
  });
  const total = units.reduce((sum, { height }) => sum + height, 0);
  // A short list stands in two columns of the same length instead of one long one.
  let room = Math.min(BOTTOM - TOP, Math.max(560, total / 2));
  while (room < BOTTOM - TOP && fill(units, room).length > 2) room += 20;
  const columns = fill(units, Math.min(room, BOTTOM - TOP));
  return columns.flatMap((column, i) => (i % 2 ? [] : [{ draw(ctx) {
    drawBand(ctx, book, '行李和待辦');
    [column, columns[i + 1] ?? []].forEach((list, n) => {
      let y = TOP;
      for (const unit of list) { unit.draw(ctx, y, MARGIN + n * (width + 48)); y += unit.height; }
    });
  } }]));
}

function itemUnit(pen, look, { text: words, count, due, done }, width) {
  const lines = pen.lines(`${words}${count ? ` ×${count}` : ''}`, figure(29, 400), width - 54);
  return { height: lines.length * 42 + (due ? 34 : 0) + 16, draw(ctx, y, x) {
    if (done) box(ctx, x, y + 7, 34, 34, 8, look.coach);
    else { Object.assign(ctx, { strokeStyle: look.muted, lineWidth: 3 }); ctx.beginPath(); ctx.roundRect(x + 1.5, y + 8.5, 31, 31, 7); ctx.stroke(); }
    if (done) icon(ctx, 'check', x + 17, y + 24, 28, '#fff');
    lines.forEach((line, i) => put(ctx, line, x + 54, y + 35 + i * 42, figure(29, 400), done ? look.muted : look.ink));
    if (due) put(ctx, `${core.shortDate(due)} 前`, x + 54, y + 35 + lines.length * 42 - 6, figure(25), done ? look.muted : look.action);
  } };
}

function contactUnits({ pen, look, trip }) {
  const { contacts = [], memo = '' } = trip;
  const people = contacts.flatMap(({ name, phone }) => {
    const beside = pen.width(name, text(33, 700)) + pen.width(phone, figure(40)) + 50 < INNER;
    const names = pen.lines(name, text(33, 700), INNER);
    const numbers = pen.lines(phone, figure(40), INNER);
    const call = dialable(phone);
    const height = beside ? 86 : names.length * 46 + numbers.length * 52 + 34;
    return [{ height, draw(ctx, y, links) {
      names.forEach((line, i) => put(ctx, line, MARGIN, y + 54 + i * 46, text(33, 700), look.ink));
      const under = beside ? y + 57 : y + 60 + names.length * 46;
      numbers.forEach((line, i) => put(ctx, line, beside ? RIGHT : MARGIN, under + i * 52, figure(40), look.ink, beside ? 'right' : 'left'));
      if (call) { const long = pen.width(numbers[0], figure(40)); links.push([beside ? RIGHT - long : MARGIN, under - 42, long, 56, `tel:${call}`]); }
      box(ctx, MARGIN, y + height - 2, INNER, 2, 0, look.rule);
    } }];
  });
  if (!memo.trim()) return people;
  return [...people, ...(people.length ? [space(30), heading(look, '重要資訊'), space(16, true)] : []), ...paragraph(pen, look, memo.trim())];
}

function moneyUnits({ pen, look, trip }) {
  const money = (amount) => core.formatAmount(amount, trip.currency);
  const { spent, remaining, byCategory } = core.budgetSummary(trip);
  const color = (category) => look.lines[core.CATEGORIES.indexOf(category) % look.lines.length];
  const units = [{ height: trip.budget ? 226 : 150, draw(ctx, y) {
    const [label, amount] = !trip.budget ? ['已花', spent] : remaining < 0 ? ['已超支', -remaining] : ['預算還剩', remaining];
    put(ctx, label, MARGIN, y + 32, text(29), look.muted);
    put(ctx, money(amount), MARGIN, y + 104, figure(70), remaining < 0 && trip.budget ? look.action : look.ink);
    if (!trip.budget) return;
    box(ctx, MARGIN, y + 130, INNER, 18, 9, look.wash);
    box(ctx, MARGIN, y + 130, Math.max(18, INNER * Math.min(1, spent / trip.budget)), 18, 9, remaining < 0 ? look.action : look.coach);
    put(ctx, `預算 ${money(trip.budget)}，已花 ${money(spent)}`, MARGIN, y + 190, figure(29, 400), look.muted);
  } }];
  const row = (words, amount, { small = '', mark = null, share = 0, keep = false } = {}) => {
    const font = figure(36);
    const lines = pen.lines(words, text(31), INNER - pen.width(amount, font) - 40 - (mark ? 40 : 0));
    const height = lines.length * 44 + (small ? 38 : 0) + (share ? 24 : 0) + 24;
    return { height, keep, draw(ctx, y) {
      const x = MARGIN + (mark ? 40 : 0);
      if (mark) { ctx.fillStyle = mark; ctx.beginPath(); ctx.arc(MARGIN + 13, y + 30, 11, 0, 2 * Math.PI); ctx.fill(); }
      lines.forEach((line, i) => put(ctx, line, x, y + 41 + i * 44, text(31), look.ink));
      put(ctx, amount, RIGHT - 2, y + 42, font, look.ink, 'right');
      if (small) put(ctx, pen.lines(small, text(26), INNER - 40, 1)[0], x, y + 36 + lines.length * 44, text(26), look.muted);
      if (share) box(ctx, x, y + lines.length * 44 + 14, Math.max(6, (INNER - 40) * share), 8, 4, mark);
      box(ctx, MARGIN, y + height - 2, INNER, 2, 0, look.rule);
    } };
  };
  if (byCategory.length) units.push(heading(look, '花在哪裡'), ...byCategory.map(({ category, amount }) => row(category, money(amount), { mark: color(category), share: amount / spent })), space(34));
  const people = trip.people ?? [];
  const name = (id) => people.find((p) => p.id === id)?.name ?? '';
  if (people.length) {
    const transfers = core.settleUp(trip);
    units.push(heading(look, '每個人各花多少'), ...core.personStats(trip).map((p) => row(p.name, money(p.share), { small: `付了 ${money(p.paid)}` })), space(34),
      heading(look, '分帳'), ...(transfers.length ? transfers.map((t) => row(`${name(t.from)} 給 ${name(t.to)}`, money(t.amount))) : paragraph(pen, look, '都結清了。')), space(34));
  }
  if (trip.expenses.length) units.push(heading(look, '花費'));
  const byDate = [...trip.expenses].sort((a, b) => a.date.localeCompare(b.date));
  units.push(...byDate.map((e) => row(e.note || e.category, money(e.amount), { small: [dayWords(e.date), e.category, e.method, e.paidBy ? `${name(e.paidBy)}付` : ''].filter(Boolean).join('，'), mark: color(e.category) })));
  return units;
}
