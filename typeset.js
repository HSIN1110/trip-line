// For pages that are drawn: breaks text into lines the way Chinese is set, and spreads what there is over several pages.
// Needs no browser, only a way to measure.

// These never start a line, and these never end one.
const CLOSING = /^[，。、；：？！…‥—～·・．,.;:?!%％‰°℃)\]}）」』】》〉〕｝］”’ー々ぁぃぅぇぉっゃゅょァィゥェォッャュョ]/;
const OPENING = /[（「『【《〈〔｛［“‘([{]$/;
// A line may break on either side of these; everything else only breaks at spaces.
const WIDE = /^(?:[\u1100-\u11ff\u2e80-\u9fff\ua960-\ua97f\uac00-\ud7ff\uf900-\ufaff\ufe30-\ufe4f\uff00-\uffef]|[\u{20000}-\u{3ffff}]|\p{Extended_Pictographic})/u;
const SPACE = /^[ \t\u3000]+$/;

// Browsers from before 2024 may not know how to keep an emoji of several parts together.
const segmenter = (granularity) => (Intl.Segmenter ? new Intl.Segmenter('zh-Hant', { granularity }) : null);
const [letters, wholeWords] = [segmenter('grapheme'), segmenter('word')];
const split = (text, by) => (by ? Array.from(by.segment(text), (part) => part.segment) : [...text]);

// What stays together on a line: a Latin word, a character with its punctuation, or a run of spaces.
function pieces(text, by) {
  const list = [];
  let latin = false; // the last piece goes on with the next Latin letter
  for (const unit of split(text, by)) {
    const last = list.at(-1);
    const space = SPACE.test(unit);
    const wide = WIDE.test(unit);
    const joins = last !== undefined && !space && !SPACE.test(last) && ((latin && !wide) || CLOSING.test(unit) || OPENING.test(last));
    if (joins) list[list.length - 1] += unit; else list.push(unit);
    latin = !space && !wide;
  }
  return list;
}

function shorten(line, width, measure, isAll) {
  const words = line.replaceAll('\n', ' ').trimEnd();
  if (isAll && measure(words) <= width) return words;
  const kept = split(words, letters);
  while (kept.length && measure(`${kept.join('')}…`) > width) kept.pop();
  return `${kept.join('').replace(/[\s，。、；：,.;:]+$/, '')}…`;
}

// Control characters have no shape, and some of them turn the direction of what follows.
const clean = (text) => text.replace(/\r\n?/g, '\n').replace(/[\u202a-\u202e\u2066-\u2069]/g, '').replace(/[\x00-\x09\x0b-\x1f\x7f]/g, ' ');

// `measure` gives the width of a text. With `most`, what does not fit ends in "…"; with `whole`, Chinese words stay whole.
export function breakLines(text, width, measure, { most = Infinity, whole = false } = {}) {
  const lines = [];
  for (const paragraph of clean(text).split('\n')) {
    let line = '';
    let used = 0;
    const next = (end = '') => { lines.push(line + end); line = ''; used = 0; };
    const add = (piece, size) => { line += piece; used += size; };
    for (const piece of pieces(paragraph, whole ? wholeWords : letters)) {
      const size = measure(piece);
      const space = SPACE.test(piece);
      if (space && !line) continue;
      if (used + size <= width || space) { add(piece, size); continue; }
      if (line) next();
      if (size <= width) { add(piece, size); continue; }
      // Longer than a whole line, so it has to be torn apart.
      for (const letter of split(piece, letters)) {
        const small = measure(letter);
        if (used + small > width && line) next();
        add(letter, small);
      }
    }
    next('\n');
  }
  const shown = lines.length > most ? [...lines.slice(0, most - 1), shorten(lines[most - 1] + lines[most], width, measure, lines.length === most + 1)] : lines;
  return shown.map((line) => line.trimEnd());
}

// Where links are on the lines that breakLines made of a text: for each line a list of { from, to, href }. They are looked for
// in the whole text, as an address that goes on in the next line would lead somewhere else.
export function linksOn(lines, text, linkify) {
  const whole = clean(text);
  let end = 0;
  const links = linkify(whole).map((part) => { const from = end; end += (part.text ?? part).length; return { from, to: end, href: part.href }; }).filter(({ href }) => href);
  let at = 0;
  return lines.map((line) => {
    const start = whole.indexOf(line, at);
    if (start < 0) return []; // shortened
    at = start + line.length;
    return links.filter(({ from, to }) => from < at && to > start).map(({ from, to, href }) => ({ from: Math.max(from, start) - start, to: Math.min(to, at) - start, href }));
  });
}

// As few lines as possible, all of about the same length: for titles.
export function evenLines(text, width, measure, most) {
  const count = breakLines(text, width, measure, { whole: true }).length;
  if (count > most) return breakLines(text, width, measure, { most, whole: true });
  let [low, high] = [0, width];
  while (count > 1 && high - low > 4) {
    const middle = (low + high) / 2;
    if (breakLines(text, middle, measure, { whole: true }).length > count) low = middle; else high = middle;
  }
  return breakLines(text, high, measure, { whole: true });
}

// A unit is a piece of a page that cannot be cut: `height`, `keep` when it stays with the next one, `opens` when a new
// day begins with it.

// Fills pages from top to bottom. A unit that keeps with the next one goes along to the next page, unless that would
// leave nothing behind.
export function fill(units, room) {
  const pages = [[]];
  let used = 0;
  for (const unit of units) {
    const page = pages.at(-1);
    if (used + unit.height > room && page.length) {
      let cut = page.length;
      while (cut && page[cut - 1].keep) cut -= 1;
      const moved = cut ? page.splice(cut) : [];
      pages.push(moved);
      used = moved.reduce((sum, { height }) => sum + height, 0);
    }
    pages.at(-1).push(unit);
    used += unit.height;
  }
  return pages;
}

// Which units go on which picture: whole days if that is possible, then as few pictures as possible, then even ones.
// Gives back where each picture starts and ends.
export function share(units, { first, later, again, most }) {
  const best = [{ cost: 0 }];
  for (let end = 1; end <= units.length; end += 1) {
    best[end] = { cost: Infinity };
    let height = 0;
    for (let start = end - 1; start >= 0; start -= 1) {
      height += units[start].height;
      const inDay = start > 0 && !units[start].opens;
      const all = height + (start ? later : first) + (inDay ? again : 0);
      if (all > most && best[end].cost < Infinity) break;
      if (start && units[start - 1].keep) continue;
      const cost = best[start].cost + 1 + (inDay ? 3 : 0) + (all / most) ** 2 / 10;
      if (cost < best[end].cost) best[end] = { cost, start };
    }
  }
  const parts = [];
  for (let end = units.length; end; end = best[end].start) parts.unshift([best[end].start, end]);
  return parts;
}
