// What a drawn page is made of: canvas, type, icons, the railway line with its stations, and the cover picture.
import { breakLines, evenLines } from './typeset.js';
import { icon as appIcon } from './ui.js';

const TEXT = '"Noto Sans TC", "PingFang TC", "Microsoft JhengHei", system-ui, sans-serif';
const FIGURE = `"DIN Alternate", Bahnschrift, "Roboto Condensed", sans-serif-condensed, ${TEXT}`;

// iOS 15 cannot draw rounded boxes by itself. The corners go around from the upper left one.
for (const { prototype } of [CanvasRenderingContext2D, Path2D]) {
  prototype.roundRect ??= function roundRect(x, y, width, height, radii) {
    const [a, b = a, c = a, d = b] = [radii].flat();
    const fit = Math.min(1, width / (a + b), width / (c + d), height / (b + c), height / (d + a));
    this.moveTo(x + a * fit, y);
    this.arcTo(x + width, y, x + width, y + height, b * fit);
    this.arcTo(x + width, y + height, x, y + height, c * fit);
    this.arcTo(x, y + height, x, y, d * fit);
    this.arcTo(x, y, x + width, y, a * fit);
    this.closePath();
  };
}

export const text = (size, weight = 400) => `${weight} ${size}px ${TEXT}`;
export const figure = (size, weight = 700) => `${weight} ${size}px ${FIGURE}`;

// The coastal railway, for when nobody says otherwise.
const LOOK = {
  coach: '#10494a', onCoach: '#d2ebe7', cream: '#ffda84', onCream: '#143e3f', action: '#ac3818',
  ink: '#143e3f', muted: '#4f6a6d', paper: '#ffffff', wash: '#e9f3ef', rule: '#d8e4df',
  lines: ['#b3273e', '#2563a8', '#23745a', '#95590d', '#67489c', '#1b7280', '#8c4f3a'],
  cover: new URL('covers/coast.svg', import.meta.url).href,
};

const NO_ROOM = '圖片做不出來，手機的記憶體可能不夠。請關掉其他 app，或只選幾天再試一次。';

export const lookOf = (look = {}) => ({ ...LOOK, ...Object.fromEntries(Object.entries(look).filter(([, value]) => value !== undefined)) });

export function newPage(width, height, scale = 1) {
  const canvas = document.createElement('canvas');
  Object.assign(canvas, { width: Math.round(width * scale), height: Math.round(height * scale) });
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) throw new Error(NO_ROOM);
  ctx.scale(scale, scale);
  return ctx;
}

// Phones hold on to the memory of a canvas until it is made small.
export async function finish({ canvas }, type, quality) {
  const blob = await new Promise((resolve) => { canvas.toBlob(resolve, type, quality); });
  Object.assign(canvas, { width: 0, height: 0 });
  if (!blob) throw new Error(NO_ROOM);
  return blob;
}

// Measures words. The widths are remembered: a long trip asks for the same characters over and over.
export function newPen() {
  const ctx = newPage(1, 1);
  const fonts = new Map();
  const measure = (font) => {
    if (!fonts.has(font)) fonts.set(font, new Map());
    const widths = fonts.get(font);
    return (words) => {
      if (!widths.has(words)) { ctx.font = font; widths.set(words, ctx.measureText(words).width); }
      return widths.get(words);
    };
  };
  return {
    width: (words, font) => measure(font)(words),
    lines: (words, font, width, most) => breakLines(words, width, measure(font), { most }),
    title: (words, font, width, most) => evenLines(words, width, measure(font), most),
  };
}

export function put(ctx, words, x, y, font, color, align = 'left') {
  Object.assign(ctx, { font, fillStyle: color, textAlign: align, textBaseline: 'alphabetic' });
  ctx.fillText(words, x, y);
}
// Several kinds of type on one line; gives back where it ends.
export function run(ctx, x, y, ...parts) {
  for (const [words, font, color] of parts) {
    put(ctx, words, x, y, font, color);
    x += ctx.measureText(words).width;
  }
  return x;
}

export function box(ctx, x, y, width, height, radius, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.roundRect(x, y, width, height, radius);
  ctx.fill();
}

// The app's own icons, taken from there as shapes on a field of 24 by 24, and two that only the booklet needs.
const shapes = new Map([
  ['航班', new Path2D('M12 2.8c1 0 1.7 1.3 1.7 3v3.7l7 4.1v2l-7-2.1v4l2.1 1.6v1.6L12 19.6l-3.8 1.1v-1.6l2.1-1.6v-4l-7 2.1v-2l7-4.1V5.8c0-1.7.7-3 1.7-3z')],
  ['票券', new Path2D('M3.5 7h17v3.2a1.9 1.9 0 0 0 0 3.6V17h-17v-3.2a1.9 1.9 0 0 0 0-3.6zM14.5 7v1.4M14.5 11.3v1.4M14.5 15.6V17')],
]);
function shapeOf(name) {
  if (shapes.has(name)) return shapes.get(name);
  const shape = new Path2D();
  for (const part of appIcon(name).querySelectorAll('path, circle, rect')) {
    const [x, y, r, w, h, rx] = ['cx', 'cy', 'r', 'width', 'height', 'rx'].map((key) => Number(part.getAttribute(key)));
    if (part.localName === 'path') shape.addPath(new Path2D(part.getAttribute('d')));
    else if (part.localName === 'circle') { shape.moveTo(x + r, y); shape.arc(x, y, r, 0, 2 * Math.PI); }
    else shape.roundRect(Number(part.getAttribute('x')), Number(part.getAttribute('y')), w, h, rx);
  }
  shapes.set(name, shape);
  return shape;
}
export function icon(ctx, name, x, y, size, color) {
  ctx.save();
  ctx.translate(x - size / 2, y - size / 2);
  ctx.scale(size / 24, size / 24);
  Object.assign(ctx, { strokeStyle: color, lineWidth: 2, lineCap: 'round', lineJoin: 'round' });
  ctx.stroke(shapeOf(name));
  ctx.restore();
}

// A stretch of line. On foot it is dotted, and the dots keep step from one piece to the next.
export function rail(ctx, x, from, to, width, color, walking = false) {
  if (to <= from) return;
  const gap = width * 1.7;
  ctx.save();
  Object.assign(ctx, { strokeStyle: color, lineWidth: walking ? width * 0.8 : width, lineCap: walking ? 'round' : 'butt' });
  if (walking) { ctx.setLineDash([0, gap]); ctx.lineDashOffset = from % gap; }
  ctx.beginPath();
  ctx.moveTo(x, from);
  ctx.lineTo(x, to);
  ctx.stroke();
  ctx.restore();
}

// White between the ring and whatever lies behind it, as on a printed route map.
export function station(ctx, x, y, radius, color, paper) {
  ctx.fillStyle = paper;
  ctx.beginPath();
  ctx.arc(x, y, radius * 1.26, 0, 2 * Math.PI);
  ctx.fill();
  Object.assign(ctx, { strokeStyle: color, lineWidth: radius * 0.44 });
  ctx.beginPath();
  ctx.arc(x, y, radius * 0.78, 0, 2 * Math.PI);
  ctx.stroke();
}

// A drawing or a photo, or null when there is none to be had. Some browsers draw nothing for a drawing without a size
// of its own, so it is given one.
export async function loadCover(address) {
  if (!address) return null;
  let source = address;
  if (/\.svg($|[?#])/.test(address)) {
    const drawing = await fetch(address).then((answer) => (answer.ok ? answer.text() : ''), () => '');
    const [, start, width, height] = drawing.match(/(<svg(?![^>]*\swidth=)[^>]*?viewBox="[-\d.]+[ ,]+[-\d.]+[ ,]+([\d.]+)[ ,]+([\d.]+)")/) ?? [];
    const sized = start ? drawing.replace(start, `${start} width="${width * 2}" height="${height * 2}"`) : drawing;
    if (!sized) return null;
    source = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(sized)}`;
  }
  const image = new Image();
  return new Promise((resolve) => {
    image.onload = () => resolve(image.naturalWidth ? image : null);
    image.onerror = () => resolve(null);
    image.src = source;
  });
}

// Fills the box without distorting; what is too much is cut off evenly.
export function fillWith(ctx, image, x, y, width, height) {
  const scale = Math.max(width / image.naturalWidth, height / image.naturalHeight);
  const [w, h] = [image.naturalWidth * scale, image.naturalHeight * scale];
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, width, height);
  ctx.clip();
  ctx.drawImage(image, x + (width - w) / 2, y + (height - h) / 2, w, h);
  ctx.restore();
}
