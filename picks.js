// Star ratings, from an AI that can look things up in Google Maps: this writes the question and reads its answer. The free
// services know no stars, and Google allows its own only beside its own map. No page, no network.
import * as core from './core.js';
import { spanText } from './day.js';
import { publicName, publicTitle } from './wording.js';

const MOST = 30;
const told = (stop) => publicName(stop.name, stop.kind);
const AS_ASKED = '每個一行，只照這個格式回答，不要表格，也不要其他說明。';

// `near` are the stops to eat close to.
export function foodQuestion(trip, date, { near = [], want = '' } = {}) {
  const day = trip.stops.filter((s) => s.date === date).map((s) => [s.time, told(s), s.stay ? `待 ${spanText(s.stay)}` : ''].filter(Boolean).join(' '));
  return [
    `請用 Google 地圖查，幫我找${trip.place?.name ?? ''}好吃、不踩雷的店。`,
    day.length ? `我 ${date}（星期${core.weekday(date)}）的行程：\n${day.join('\n')}` : '',
    want.trim() ? `想吃：${want.trim()}` : '',
    `${near.length ? `在${near.map((s) => `「${told(s)}」`).join('、')}走路 10 分鐘內，` : ''}${near.length > 1 ? '每一站找 3 家' : '找 6 家'}${want.trim() ? '' : '，有正餐也有小吃'}。`,
    '星數 4.0 以上，評論不能太少，我到的時間要有開，不要只有觀光客才去的店。',
    `${AS_ASKED}店名用招牌上的原文：`,
    `店名（料理，4.3星，1200則，${near.length ? told(near[0]) : '某站'}附近）推薦吃什麼，要注意什麼`,
  ].filter(Boolean).join('\n');
}

export function sightQuestion(trip, { want = '' } = {}) {
  const known = [...new Set([...trip.stops, ...(trip.ideas ?? [])].map(told))].slice(0, 30);
  return [
    `請用 Google 地圖查${trip.place?.name ?? `「${publicTitle(trip.name)}」這趟旅程附近`}的景點：熱門 5 個，冷門但值得去 5 個。`,
    want.trim() ? `我想要：${want.trim()}` : '',
    known.length ? `這些已經排了，不要再列：${known.join('、')}` : '',
    AS_ASKED,
    '名稱（熱門，4.6星，52000則，待90分）一句推薦原因',
    '名稱（冷門，4.4星，320則，待60分）一句推薦原因',
  ].filter(Boolean).join('\n');
}

// Anything else someone says, with what an AI has to know about the trip to answer it.
export const openQuestion = (trip, text) => [
  `我要去${trip.place?.name ?? '旅行'}，${trip.startDate}${trip.endDate === trip.startDate ? '' : ` 到 ${trip.endDate}`}。`, text.trim(),
].join('\n');

const FIGURE = '([1-5](?:[.．]\\d)?)';
// In each, first what stands before it and stays, then the figure: 14.5 is no 4.5.
const STARS = [new RegExp(`(^|[^\\d.．])${FIGURE}\\s*顆?\\s*(?:星|★|⭐|☆|stars?\\b|[/／]\\s*5(?:\\.0)?(?!\\d))(?!\\s*(?:以上|以下))`, 'i'),
  /()(?:★|⭐|☆|評分|評價|星等|星級|星數|rating)\ufe0f?\s*[:：]?\s*(?:Google\s*)?([1-5][.．]\d)(?!\d|\s*星?\s*(?:以上|以下))/i, /(^|[^\d.．])([1-5][.．]\d)(?=\s*[（(]\s*[\d,，]+)/,
  /([（(，,、]\s*)([1-5][.．]\d)(?=\s*[，,、]\s*[\d,，.]{1,12}\s*(?:萬|千|k)?\s*則)/i];
// First what stands before it, as in STARS: in 4.2，200則 there are 200, not 2,200.
const COUNT = [/(^|[^\d.．])(\d{1,3}(?:[,，]\d{3})+(?!\d)|\d+(?:\.\d+)?)\s*(萬|千|k)?\s*(?:\+|多)?\s*(?:[則条條筆篇](?:\s*評[價論])?|[個人]評[價論]|評[論價]|reviews?\b)/i, /()[1-5][.．]\d\s*(?:[/／]\s*5(?:\.0)?)?\s*(?:星|★|⭐)?\s*[（(]\s*([\d,，]+)\s*(k)?\+?\s*[）)]/i];
const LEAD = /^[\s\p{P}\p{S}\p{M}\u200d]*(?:\d{1,2}\s*[.、．)）]\s*)?[\s*_#>•·\-–—「『【[]*/u;
// Words that say what follows, and the heading of a table: not names.
const LABEL = /^(?:店名|名稱|餐廳名稱|景點名稱|景點|餐廳|評分|評價|星[數等級]|google\s*(?:地圖|評[分價]|星數)?|評論數?|rating)$/i;
const DETAIL = /^(?:推薦|特色|類型|料理|地址|地點|位置|營業|注意|必[點吃]|理由|原因|價[位格]|預算|交通|電話|備註|說明|亮點|簡介|評論|星數|評[分價])/;
const NEAR = /^(.{1,40}?)\s*(?:附近|旁邊?|周邊|一帶)(?:的?(?:推薦|餐廳|美食|小吃|景點|店家?))*$/;

const bare = (text) => text.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/[*_`]/g, '');
const trimmed = (text) => text.replace(/^[\s\p{P}\p{S}]+/u, '').replace(/[\s:：,，、;；|｜\-–—~～★⭐☆（(「『【[\]】』」]+$/u, '').trim();
function starsIn(text) {
  const found = STARS.map((test) => text.match(test)).find(Boolean);
  const stars = found && Number(found[2].replace('．', '.'));
  return stars >= 1 && stars <= 5 ? { stars, at: found.index + found[1].length } : null;
}
function countIn(text) {
  const [whole, , figures, unit = ''] = COUNT.map((test) => text.match(test)).find(Boolean) ?? [];
  if (!whole) return null;
  const count = Math.round(Number(figures.replace(/[,，]/g, '')) * ({ 萬: 1e4, 千: 1e3, k: 1e3 }[unit.toLowerCase()] ?? 1));
  return Number.isFinite(count) ? count : null;
}
// What is left of a line once the figures have been read.
const without = (text) => COUNT.reduce((rest, test) => rest.replace(test, '$1 '), STARS.reduce((rest, test) => rest.replace(test, '$1 '), text)).replace(/[（(]\s*(?:[\d,，]+\+?)?\s*[)）]|約(?=\s*(?:[，,、）)]|$))/g, ' ');

// One line, or null when it tells no rating. Its name can be empty: then it is the one in the line above.
function readLine(line) {
  const cells = line.split(/[|｜]/).map((cell) => cell.trim()).filter(Boolean);
  // The heading of a table says what its figures are, the cells below often do not.
  const alone = cells.length > 2 && !starsIn(line) ? cells.slice(1).find((cell) => /^[1-5]\.\d$/.test(cell)) : null;
  const found = alone ? { stars: Number(alone) } : starsIn(line);
  if (!found) return null;
  if (cells.length > 2) {
    const [name, ...others] = cells.slice(/^\d{1,2}[.、]?$/.test(cells[0]) ? 1 : 0);
    return { name: trimmed(name.replace(LEAD, '')), stars: found.stars, count: countIn(line) ?? countIn(`${others.find((cell) => /^[\d,，]{2,}\+?$/.test(cell)) ?? ''}則`), about: [], note: others.map(without).map(trimmed).filter((cell) => cell && !/^[\d,，.]+$/.test(cell)).join('，') };
  }
  const bracket = [...line.matchAll(/[（(]([^（()）]*)[）)]/g)].find(([, inside]) => starsIn(inside));
  const before = line.slice(0, bracket ? bracket.index : found.at);
  const about = (bracket ? without(bracket[1]) : '').split(/[，,、；;／/]/).map(trimmed).filter(Boolean);
  const after = line.slice(bracket ? bracket.index + bracket[0].length : found.at);
  return { name: trimmed(before.replace(LEAD, '')), stars: found.stars, count: countIn(bracket ? bracket[1] : line), about, note: trimmed(without(after).replace(/^[\s\p{P}\p{S}]+/u, '')) };
}

// Up to 30 `{ name, stars, count, kind, near, stay, hidden, note }` in the order they came. Forgiving about how it looks:
// lists, bold names, tables, and the rating on a line of its own are all common.
export function readPicks(text) {
  const picks = [];
  let last = null;
  let above = '';
  let near = '';
  // How far in a line begins, and whether it is one of a list: what belongs to a name stands further in, or in a list below it.
  const placed = (raw) => ({ indent: raw.search(/\S/), item: /^\s*[-•·*]\s/.test(raw) });
  let [named, aboveNamed] = [null, null];
  for (const given of text.slice(0, 40000).split('\n')) {
    // Copied from a page, the cells of a table are apart by tabs.
    const raw = (given.trim().split('\t').length > 2 ? given.replace(/\t/g, ' | ') : given).replace(/[０-９]/g, (digit) => digit.normalize('NFKC')).replace(/(\d)．(?=\d)/g, '$1.');
    const here = placed(raw);
    const line = bare(raw).trim();
    if (!line || /^[\s|:：\-–—=]+$/.test(line)) continue;
    const plain = trimmed(line.replace(LEAD, ''));
    const read = readLine(line);
    if (!read) {
      const [, place] = plain.match(NEAR) ?? [];
      if (place) { near = place; last = null; above = ''; continue; }
      // What stands under a name belongs to it, until another name comes.
      if (last && (DETAIL.test(plain) || (here.item && (!named.item || here.indent > named.indent)))) last.note = [last.note, plain].filter(Boolean).join('，').slice(0, 300);
      else { above = plain; aboveNamed = here; last = null; }
      continue;
    }
    const label = !read.name || LABEL.test(read.name);
    const name = label ? above : read.name;
    if (!name || LABEL.test(name) || name.includes('。') || name.length > 80 || picks.some((pick) => pick.name === name)) continue;
    const place = read.about.map((part) => part.match(NEAR)?.[1]).find(Boolean);
    const stay = Number(read.about.map((part) => part.match(/待\s*(\d+)\s*分/)?.[1]).find(Boolean) ?? 0);
    const rest = read.about.filter((part) => !NEAR.test(part) && !/^(?:熱門|冷門|隱藏|待\s*\d+\s*分|google|[\d.．~～–-]+)$/i.test(part));
    last = { name, stars: read.stars, count: read.count, kind: rest.join('、'), near: place ?? near, stay: stay >= 1 && stay <= 1440 ? stay : 0, hidden: read.about.some((part) => /冷門|隱藏/.test(part)), note: read.note.slice(0, 300) };
    named = label ? aboveNamed : here;
    above = '';
    picks.push(last);
    if (picks.length >= MOST) break;
  }
  return picks;
}

// 4.8 from 12 people says less than 4.5 from 2,000: everybody starts with some reviews of an ordinary place.
const USUAL = { stars: 3.9, count: 120 };
export const trust = ({ stars, count }) => (USUAL.stars * USUAL.count + stars * (count ?? 60)) / (USUAL.count + (count ?? 60));
// What to look out for before going, in a few words.
export function doubts({ stars, count }) {
  if (stars < 4) return '不到 4 星';
  return count !== null && count < 100 ? '評論還不多' : '';
}
