// The days of a trip as stations along one line: what pictures and the booklet have in common. Left of the line is when,
// right of it is where.
import { shortDate, weekday } from './core.js';
import { toClock } from './day.js';
import { figure, fillWith, icon, put, rail, run, station, text } from './pen.js';
import { MOVES } from './routes.js';
import { hoursText } from './stops.js';
import { planOf, wayTo } from './ways.js';
import { distanceText, publicName, publicNote, wayWords, whenWords } from './wording.js';

// Everything is laid out on a field 1080 wide, whatever the size of the page.
export const WIDTH = 1080;
export const RAIL = 250; // the middle of the line
export const EDGE = 226; // where the paper begins; the column left of it holds the times
export const LEFT = 322;
export const RIGHT = 1022;
const TIMES = 200; // times end here
const BEND = 120;
const DAY = 1440; // minutes

// A unit is a piece of the page that cannot be cut: its height, how to draw it, whether it stays with the next one, and
// where the line has a station (`dot`) and what the line looks like from there on.

export function dayUnit({ pen, look, color, date, number, again = false, band = 0 }) {
  const dot = again && !band ? 74 : 96;
  const [strong, quiet] = band ? ['#fff', look.onCoach] : [look.ink, look.muted];
  const words = [['第', text(34, 700), '#fff'], [` ${number} `, figure(58), '#fff'], ['天', text(34, 700), '#fff']];
  const width = words.reduce((sum, [part, font]) => sum + pen.width(part, font), 0);
  return {
    height: band || dot + 74, dot, color, keep: true, opens: !again,
    draw(ctx, y) {
      const middle = y + dot;
      ctx.fillStyle = look.paper;
      ctx.beginPath();
      ctx.roundRect(28, middle - 49, 260, 98, 49);
      ctx.fill();
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.roundRect(35, middle - 42, 246, 84, 42);
      ctx.fill();
      run(ctx, 158 - width / 2, middle + 20, ...words);
      run(ctx, LEFT, middle + 24, [shortDate(date), figure(68), strong], [` 星期${weekday(date)}`, text(40, 700), strong], [again ? '（續）' : '', text(34), quiet]);
    },
  };
}

export const emptyUnit = ({ look, style }) => ({
  height: 84 + style.gap, draw: (ctx, y) => put(ctx, '這天還沒安排', LEFT, y + 48, text(style.note), look.muted),
});

// The stops of one day. A `brief` style is for friends: shortened, and without what is private.
export function stopUnits({ pen, look, style, trip, color, stops }) {
  const { brief } = style;
  return planOf(trip, stops).flatMap((entry, i) => {
    const { stop } = entry;
    const way = stops[i + 1] ? wayTo(trip, stop, stops[i + 1]) : null;
    const note = brief ? publicNote(stop.note) : stop.note.trim();
    const [nameFont, noteFont] = [text(style.name, 700), text(style.note)];
    const names = pen.lines(brief ? publicName(stop.name, stop.kind) : stop.name, nameFont, RIGHT - LEFT - (stop.kind ? style.name * 1.5 : 0), brief ? 3 : undefined);
    const hours = brief ? '' : hoursText(stop);
    const lines = [...(hours ? pen.lines(`營業時間 ${hours}`, noteFont, RIGHT - LEFT) : []), ...(note ? pen.lines(note, noteFont, RIGHT - LEFT, brief?.notes) : [])];
    const units = [headUnit({ pen, look, style, color, entry, names, nameFont, walking: way?.by === 'walk' }),
      ...lines.map((line, n) => ({
        // Nothing stands alone at the top or the bottom of a page.
        height: style.note * 1.45, keep: n === 0 || n >= lines.length - 2 || Boolean(brief),
        draw: (ctx, y) => put(ctx, line, LEFT, y + style.note * 1.02, noteFont, look.muted),
      })),
      ...(way?.minutes ? [wayUnit({ pen, look, style, way })] : [])];
    units.at(-1).height += style.gap;
    units.at(-1).keep = false;
    return units;
  });
}

function headUnit({ pen, look, style, color, entry: { stop, arrive, guessed, leave }, names, nameFont, walking }) {
  const line = style.name * 1.32;
  const dot = style.name * 0.8;
  const base = dot + style.name * 0.36;
  return {
    height: dot * 2 + (names.length - 1) * line, dot, color, walking, keep: true,
    draw(ctx, y) {
      station(ctx, RAIL, y + dot, style.name / 2, color, look.paper);
      const [strong, quiet] = style.dark ? ['#fff', look.onCoach] : [look.ink, look.muted];
      if (arrive !== null) {
        const words = guessed ? `約 ${toClock(arrive)}` : toClock(arrive);
        const font = figure(guessed ? style.time * 0.8 : style.time);
        put(ctx, words, TIMES, y + dot + style.time * 0.35, font, guessed ? quiet : strong, 'right');
      }
      if (arrive >= DAY) put(ctx, '隔天', TIMES, y + dot - style.time * 0.6, text(style.leave), quiet, 'right');
      const later = leave >= DAY && !(arrive >= DAY) ? '隔天 ' : '';
      if (leave !== null) put(ctx, `${later}${toClock(leave)} 離開`, TIMES, y + dot + style.time * 0.35 + style.leave * 1.4, figure(style.leave * (later ? 0.82 : 1), 400), quiet, 'right');
      names.forEach((words, i) => put(ctx, words, LEFT, y + base + i * line, nameFont, look.ink));
      if (stop.kind) icon(ctx, stop.kind, LEFT + pen.width(names.at(-1), nameFont) + style.name, y + base + (names.length - 1) * line - style.name * 0.37, style.name * 0.98, color);
    },
  };
}

function wayUnit({ look, style, way }) {
  const size = style.small;
  return {
    height: size * 1.9,
    draw(ctx, y) {
      const base = y + size * 1.5;
      icon(ctx, way.by ?? 'clock', LEFT + size * 0.6, base - size * 0.36, size * 1.25, look.muted);
      const end = run(ctx, LEFT + size * 1.6, base, [wayWords(way, MOVES[way.by]?.label), figure(size, 400), look.muted]);
      if (way.km && !style.brief) put(ctx, distanceText(way.km), end + size * 0.7, base, figure(size * 0.92, 400), look.muted);
    },
  };
}

// First the line, from `from` to `to`, then everything that stands on it. `before` is the unit the line comes from.
// Gives back the last unit with a station: the line goes on from there.
export function drawUnits(ctx, units, y, { from, to, before, line }) {
  const placed = units.map((unit) => { y += unit.height; return [unit, y - unit.height]; });
  let last = before;
  for (const [unit, top] of placed.filter(([{ dot }]) => dot !== undefined)) {
    rail(ctx, RAIL, from, top + unit.dot, line, last.color, last.walking);
    from = top + unit.dot;
    last = unit;
  }
  rail(ctx, RAIL, from, to, line, last.color, last.walking);
  placed.forEach(([unit, top]) => unit.draw(ctx, top));
  return last;
}

// The end of the line.
export function drawEnd(ctx, y, line, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.roundRect(RAIL - line * 2.2, y - line, line * 4.4, line, line / 3);
  ctx.fill();
}

// Name, dates, destination and drawing. Below it the line comes in from the right and turns down along the times.
export function titleBlock({ pen, look, trip, days, image }) {
  const sizes = [[104, 1], [92, 2], [76, 2], [66, 3], [58, 4]];
  const fits = ([size, most]) => pen.title(trip.name, text(size, 700), WIDTH - 100, 9).length <= most;
  const [size, most] = sizes.find(fits) ?? sizes.at(-1);
  const names = pen.title(trip.name, text(size, 700), WIDTH - 100, most);
  const when = whenWords(trip, days);
  const place = trip.place ? pen.lines(trip.place.name, text(42, 700), WIDTH - 100, 1)[0] : '';
  // In brackets: Monday alone, 一, would look like a dash.
  const large = ([date, day]) => [[date, figure(62), look.cream], [`（${day}）`, text(36, 700), look.cream]];
  const span = (parts) => parts.reduce((sum, [words, font]) => sum + pen.width(words, font), 0);
  const some = when.some && pen.lines(when.some, figure(50), WIDTH - 100, 1)[0];
  const year = [`${when.year} `, figure(42, 400), look.onCoach];
  const used = some ? pen.width(some, figure(50)) : span([year, ...large(when.from)]) + (when.to ? 160 + span(large(when.to)) : 0);
  const beside = used + pen.width(place, text(42, 700)) + 60 < RIGHT - 40;
  const top = image ? 34 : 96;
  const dates = top + size * 0.98 + (names.length - 1) * size * 1.2 + 104;
  return {
    height: dates + (beside || !place ? 0 : 66) + 60,
    // `y` is where the drawing ends and the words begin.
    draw(ctx, y) {
      if (image) fillWith(ctx, image, 0, 0, WIDTH, y);
      names.forEach((words, i) => put(ctx, words, 40, y + top + size * 0.98 + i * size * 1.2, text(size, 700), '#fff'));
      const base = y + dates;
      if (some) put(ctx, some, 40, base, figure(50), look.cream);
      else {
        const x = run(ctx, 40, base, year, ...large(when.from));
        if (when.to) {
          fromTo(ctx, x + 14, x + 126, base - 21, look.cream, look.coach);
          run(ctx, x + 160, base, ...large(when.to));
        }
      }
      if (place) put(ctx, place, beside ? RIGHT : 40, beside ? base : base + 66, text(42, 700), '#fff', beside ? 'right' : 'left');
    },
  };
}
// From one date to the other.
function fromTo(ctx, from, to, y, color, back) {
  Object.assign(ctx, { strokeStyle: color, lineWidth: 6 });
  ctx.beginPath();
  ctx.moveTo(from, y);
  ctx.lineTo(to, y);
  ctx.stroke();
  for (const x of [from, to]) {
    ctx.fillStyle = back;
    ctx.beginPath();
    ctx.arc(x, y, 10, 0, 2 * Math.PI);
    ctx.fill();
    ctx.stroke();
  }
}

// The paper with the line around its corner. Gives back where the line runs straight down.
export function drawSheet(ctx, look, y, bottom, color, line) {
  const inset = RAIL - EDGE;
  ctx.fillStyle = look.paper;
  ctx.beginPath();
  ctx.roundRect(EDGE, y, WIDTH, bottom - y, [BEND, 0, 0, 0]);
  ctx.fill();
  Object.assign(ctx, { strokeStyle: color, lineWidth: line });
  ctx.beginPath();
  ctx.moveTo(WIDTH, y + inset);
  ctx.lineTo(EDGE + BEND, y + inset);
  ctx.arc(EDGE + BEND, y + BEND, BEND - inset, -Math.PI / 2, Math.PI, true);
  ctx.stroke();
  return y + BEND;
}
