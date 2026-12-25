// A trip as pictures for a chat. This is how friends see the app for the first time.
import { tripDays } from './core.js';
import { box, figure, finish, icon, loadCover, lookOf, newPage, newPen, put, text } from './pen.js';
import { EDGE, LEFT, RAIL, RIGHT, WIDTH, dayUnit, drawEnd, drawSheet, drawUnits, emptyUnit, stopUnits, titleBlock } from './stations.js';
import { share } from './typeset.js';
import { fileName } from './wording.js';

export { tripBooklet } from './booklet.js';

const TALLEST = 3500;
const SHORTEST = 1350;
const DRAWING = 515; // drawings are 880 by 420
const STRIP = 124;
const LINE = 16;
const STYLE = { name: 46, note: 35, small: 33, time: 50, leave: 30, gap: 40, dark: true };

function dayUnits(context, date, brief) {
  const { trip, look, all } = context;
  const index = all.indexOf(date);
  const day = { ...context, date, number: index + 1, color: look.lines[index % look.lines.length], stops: trip.stops.filter((s) => s.date === date), style: { ...STYLE, brief } };
  const units = [dayUnit(day), ...(day.stops.length ? stopUnits(day) : [emptyUnit(day)])];
  return units.map((unit) => ({ ...unit, day }));
}

// The whole trip, or only the days in `dates`. Gives back [{ name, blob }], to be sent in this order.
export async function tripPictures(trip, { dates = null, look } = {}) {
  const all = tripDays(trip);
  const days = dates ? all.filter((date) => dates.includes(date)) : all;
  if (!days.length) return [];
  await document.fonts?.ready;
  const context = { trip, all, days, pen: newPen(), look: lookOf(look) };
  const image = await loadCover(context.look.cover);
  const title = titleBlock({ ...context, image });
  const units = days.flatMap((date) => dayUnits(context, date, { notes: days.length === 1 ? 5 : 2 }));
  const drawing = image ? DRAWING : 0;
  const parts = share(units, { first: drawing + title.height + 34 + 170, later: STRIP + 90, again: 148, most: TALLEST });
  const pictures = [];
  let before = units[0];
  for (const [index, [start, end]] of parts.entries()) {
    const picture = { ...context, title: index ? null : title, drawing, units: units.slice(start, end), before, index, count: parts.length };
    if (index && !units[start].opens) picture.units.unshift(dayUnit({ ...units[start].day, again: true }));
    const { ctx, last } = drawPicture(picture);
    before = last;
    const name = `${fileName(trip.name)}${parts.length > 1 ? ` ${String(index + 1).padStart(String(parts.length).length, '0')}` : ''}.png`;
    pictures.push({ name, blob: await finish(ctx, 'image/png') });
  }
  return pictures;
}

function drawPicture({ look, trip, pen, title, drawing, units, before, index, count }) {
  const body = units.reduce((sum, unit) => sum + unit.height, 0);
  const isLast = index === count - 1;
  const foot = isLast ? 170 : 90;
  // A short trip gets more of its drawing, so that the picture stays upright.
  const high = title ? Math.max(drawing, drawing && SHORTEST - title.height - 34 - body - foot) : 0;
  const top = title ? high + title.height : STRIP;
  const height = Math.ceil(top + (title ? 34 : 0) + body + foot);
  const ctx = newPage(WIDTH, height);
  box(ctx, 0, 0, WIDTH, height, 0, look.coach);
  let from = top;
  if (title) {
    title.draw(ctx, high);
    from = drawSheet(ctx, look, top, height, units[0].color, LINE);
  } else {
    box(ctx, EDGE, top, WIDTH, height, 0, look.paper);
    put(ctx, pen.lines(trip.name, text(42, 700), 800, 1)[0], 40, 78, text(42, 700), '#fff');
    put(ctx, `${index + 1}／${count}`, RIGHT, 78, figure(42), look.cream, 'right');
  }
  const to = isLast ? height - foot + 34 : height;
  const last = drawUnits(ctx, units, top + (title ? 34 : 0), { from, to, before, line: LINE });
  if (isLast) {
    drawEnd(ctx, to + LINE, LINE, last.color);
    box(ctx, LEFT, height - 88, 48, 48, 14, look.coach);
    icon(ctx, '交通', LEFT + 24, height - 64, 32, look.cream);
    put(ctx, '行程線', LEFT + 64, height - 52, text(33, 700), look.ink);
  } else {
    put(ctx, '接下一張', LEFT, height - 40, text(33), look.muted);
    put(ctx, `${index + 1}／${count}`, RIGHT, height - 40, figure(36), look.muted, 'right');
  }
  return { ctx, last };
}
