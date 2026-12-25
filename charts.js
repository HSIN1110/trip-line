// The charts of the budget page: what the money went on, how much each day, how much of the budget is gone.
import { h } from './ui.js';

function svg(tag, props, ...children) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [key, value] of Object.entries(props)) node.setAttribute(key, value);
  node.append(...children);
  return node;
}

const sum = (list) => list.reduce((total, value) => total + value, 0);

// Rounded, but never as if nothing or everything were gone.
export function percent(part) {
  if (part > 0 && part < .01) return '<1%';
  if (part >= 100) return '>9999%';
  const whole = Math.round(part * 100);
  return `${part < 1 ? Math.min(99, whole) : part > 1 ? Math.max(101, whole) : 100}%`;
}

// "TWD 12,500" is too long beside an axis or inside a ring; 1.25萬 is not. `scale` keeps one unit along an axis.
const number = (text) => Number(text.replace(/[^\d.]/g, ''));
export function brief(text, scale = text) {
  const [size, unit] = [[1e12, '兆'], [1e8, '億'], [1e4, '萬'], [1, '']].find(([least]) => number(scale) >= least) ?? [1, ''];
  const value = number(text) / size;
  return value ? `${value.toLocaleString('zh-TW', { maximumSignificantDigits: 4 })}${unit}` : '0';
}

const RADIUS = 54;
const AROUND = 2 * Math.PI * RADIUS;
const GAP = 2.5;

// How long each part is along the ring. Tiny ones get enough to be seen; the others give it up together.
export function lengths(values, whole = AROUND, least = GAP + 4) {
  const min = Math.min(least, whole / values.length);
  const own = values.map((value) => value / sum(values) * whole);
  const tiny = own.filter((length) => length < min);
  const rest = (whole - tiny.length * min) / (whole - sum(tiny));
  return own.map((length) => (length < min ? min : length * rest));
}

// A loop line: each part is a stretch of it, with a station that carries the first character of its name.
export function donut(parts, { title, format }) {
  const some = parts.filter((part) => part.value > 0);
  const total = sum(some.map((part) => part.value));
  const sizes = lengths(some.map((part) => part.value));
  const [track, signs] = [[], []];
  some.forEach(({ label, color }, i) => {
    const start = sum(sizes.slice(0, i));
    const gap = some.length > 1 ? GAP : 0;
    track.push(svg('circle', { r: RADIUS, fill: 'none', stroke: color, 'stroke-width': 14, 'stroke-dasharray': `${sizes[i] - gap} ${AROUND}`, 'stroke-dashoffset': -start - gap / 2 }));
    if (sizes[i] < 28) return;
    const angle = (start + sizes[i] / 2) / RADIUS;
    const [x, y] = [Math.sin(angle) * RADIUS, -Math.cos(angle) * RADIUS];
    track.push(svg('circle', { cx: -y, cy: x, r: 12, fill: color }));
    signs.push(svg('circle', { cx: x, cy: y, r: 9.5 }), svg('text', { x, y: y + 4.4, 'text-anchor': 'middle' }, [...label][0]));
  });
  const layer = (name, ...shapes) => svg('svg', { class: name, viewBox: '-67 -67 134 134', 'aria-hidden': 'true' }, ...shapes);
  const [, unit, amount] = format(total).match(/^(.* )?(.*)$/);
  const long = amount.length > 9;
  const inside = long ? brief(amount) : amount;
  return h('figure', { className: 'charts' }, h('figcaption', {}, title), h('div', { className: 'charts-side' },
    h('div', { className: 'charts-ring' },
      layer('charts-loop', svg('g', { transform: 'rotate(-90)' }, ...track)),
      layer('charts-signs', ...(some.length ? signs : [svg('circle', { class: 'charts-none', r: RADIUS })])),
      some.length ? h('p', {}, h('small', {}, `${long ? '共約' : '共'} ${unit ?? ''}`), h('b', { style: `font-size:${Math.min(24, 124 / inside.length)}px` }, inside)) : h('p', {}, h('small', {}, '還沒有花費'))),
    some.length ? h('div', { className: 'charts-parts' }, h('table', {}, ...some.map(({ label, value, color }) => h('tr', {},
      h('th', { scope: 'row' }, h('i', { style: `background:${color}` }), label), h('td', {}, percent(value / total)), h('td', {}, h('b', {}, format(value).split(' ').at(-1))))))) : null));
}

const HIGH = 128;
const SLOT = 36;

// Zero and two to four round steps, up to the highest value or just past it.
export function ticks(most) {
  if (!most) return [0];
  const power = 10 ** Math.floor(Math.log10(most / 4));
  const step = Math.max(1, [1, 2, 5, 10].map((n) => n * power).find((n) => n >= most / 4));
  return Array.from({ length: Math.ceil(most / step) + 1 }, (_, i) => i * step);
}

// One bar a day, standing on a line with a station for every day. A tap or the arrow keys pick a day, which is then put in words.
export function bars(days, { title, format, limit = 0 }) {
  const highest = Math.max(0, ...days.map((day) => day.value));
  const marks = ticks(Math.max(highest, limit));
  const top = marks.at(-1);
  const high = top ? HIGH : 0;
  const y = (value) => 8 + high - (top ? value / top * high : 0);
  const middle = (i) => `${(i + .5) / days.length * 100}%`;
  const across = (name, value) => svg('line', { class: name, x2: '100%', y1: y(value), y2: y(value) });
  const bar = (value) => {
    const tall = Math.max(2, y(0) - y(value));
    const round = Math.min(4, tall);
    return svg('path', { d: `M-11 ${y(0)}v${round - tall}q0 ${-round} ${round} ${-round}h${22 - 2 * round}q${round} 0 ${round} ${round}v${tall - round}z` });
  };
  // Where every date would not fit, some are left out, but never today's.
  const names = days.map((day) => day.label.split('（')[0]);
  const every = Math.ceil(Math.max(0, ...names.map((name) => name.length)) * 7 / SLOT);
  const start = Math.max(0, days.findIndex((day) => day.today));
  const columns = days.map((day, i) => svg('svg', { x: middle(i), class: day.today ? 'charts-today' : '' },
    ...(day.value ? [bar(day.value)] : []), svg('circle', { cy: y(0) + 6, r: 4.5 }),
    ...((i - start) % every ? [] : [svg('text', { y: y(0) + 27, 'text-anchor': 'middle' }, names[i])])));
  const band = svg('svg', {}, svg('rect', { x: -SLOT / 2, width: SLOT, height: y(0), rx: 8 }));
  const plot = svg('svg', { class: 'charts-plot', height: y(0) + 34, style: `min-width:${days.length * SLOT}px`, 'aria-hidden': 'true' },
    ...(highest ? [band] : []), ...marks.slice(1).map((mark) => across('charts-grid', mark)),
    svg('line', { class: 'charts-track', x2: '100%', y1: y(0) + 6, y2: y(0) + 6 }), ...columns,
    ...(limit ? [across('charts-halo', limit), across('charts-limit', limit)] : []));

  let picked = days.findIndex((day) => day.today);
  if (picked < 0) picked = Math.max(0, days.findIndex((day) => day.value === highest));
  const words = h('p', { className: 'charts-now' });
  const pick = (i) => {
    picked = Math.max(0, Math.min(days.length - 1, i));
    const { label, value, today } = days[picked];
    const which = today ? '今天 ' : value === highest && days.length > 1 ? '最多的一天 ' : '';
    band.setAttribute('x', middle(picked));
    columns.forEach((column, k) => column.classList.toggle('charts-picked', k === picked));
    words.replaceChildren(h('span', {}, `${which}${label}`), ' ', h('b', {}, format(value)));
    scroller.setAttribute('aria-valuenow', picked + 1);
    scroller.setAttribute('aria-valuetext', `${which}${label}，${format(value)}`);
  };
  const show = () => { scroller.scrollLeft = (picked + .5) / days.length * scroller.scrollWidth - scroller.clientWidth / 2; };
  const point = (event) => { const box = plot.getBoundingClientRect(); pick(Math.floor((event.clientX - box.left) / box.width * days.length)); };
  const scroller = h('div', highest ? {
    className: 'charts-scroll', tabIndex: 0, role: 'slider', 'aria-label': `${title}，選一天`, 'aria-valuemin': 1, 'aria-valuemax': days.length, onclick: point,
    onpointermove: (event) => { if (event.pointerType === 'mouse') point(event); },
    onkeydown: (event) => {
      const to = { ArrowLeft: picked - 1, ArrowRight: picked + 1, Home: 0, End: days.length - 1 }[event.key];
      if (to === undefined) return;
      event.preventDefault();
      pick(to);
      show();
    },
  } : { className: 'charts-scroll' }, plot);
  if (highest) pick(picked); else words.append('還沒有花費');
  // Opens at the picked day as soon as it has a width, and goes back there when the phone is turned.
  new ResizeObserver(show).observe(scroller);

  return h('figure', { className: 'charts' }, h('figcaption', {}, title), words,
    h('div', { className: 'charts-days' }, h('div', { className: 'charts-axis', style: `height:${high}px`, 'aria-hidden': 'true' }, ...(top ? marks : []).map((mark) => h('span', {}, brief(format(mark), format(top)))).reverse()), scroller),
    limit ? h('p', { className: 'charts-note' }, `虛線：平均每天的預算 ${format(limit)}`) : null,
    h('div', { className: 'sr' }, h('table', {}, h('caption', {}, title), ...days.map((day) => h('tr', {}, h('th', { scope: 'row' }, `${day.label}${day.today ? '（今天）' : ''}`), h('td', {}, format(day.value)))))));
}

// The way to the station where the budget ends. Past it the line goes on in pieces, and the words say so.
export function gauge(used, { title, detail }) {
  const over = used > 1;
  const near = used >= .8;
  // The dot and the station never cover each other, unless the budget is gone to the last dollar.
  const end = over ? Math.max(7, Math.min(93, 100 / used)) : 100;
  const at = used >= 1 ? 100 : Math.min(93, used * 100);
  const line = (name, from, to) => svg('line', { class: name, x1: `${from}%`, x2: `${to}%`, y1: 11, y2: 11 });
  const state = over ? '超支' : used === 1 ? '剛好用完' : near ? '快用完了' : '';
  return h('figure', { className: `charts charts-gauge${over ? ' charts-over' : near ? ' charts-near' : ''}` },
    h('figcaption', {}, title, h('span', {}, state), h('b', {}, percent(used))),
    svg('svg', { height: 40, 'aria-hidden': 'true' },
      over ? line('charts-beyond', end, 100) : line('charts-ahead', 0, 100), line('charts-used', 0, Math.min(at, end)),
      svg('circle', { class: 'charts-end', cx: `${end}%`, cy: 11, r: 7.5 }), svg('circle', { class: 'charts-here', cx: `${at}%`, cy: 11, r: used === 1 ? 5 : 7 }),
      svg('text', { x: `${end}%`, y: 36, 'text-anchor': 'middle' }, '預算')),
    h('p', {}, detail));
}
