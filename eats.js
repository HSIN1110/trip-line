// Places to eat close to a stop, from OpenStreetMap: what they cook, and whether they are open when one gets there. It knows
// no stars. The public server is asked for one stop at a time, and only when somebody opens the list.
import { ask, withQuery, within } from './ask.js';
import { addDays, distanceKm, weekday } from './core.js';
import { estimate } from './routes.js';

const OVERPASS = 'https://overpass-api.de/api/interpreter';
const FIELDS = ['::id', '::lat', '::lon', '::timestamp', 'name', '"name:zh"', '"name:zh-Hant"', '"name:zh-TW"', '"name:en"', 'amenity', 'shop', 'cuisine', 'opening_hours', 'brand', 'website'];
// In the middle of a city there is enough around the corner.
const REACH = [350, 900];
const ENOUGH = 12;

const COOKING = {
  ramen: '拉麵', noodle: '麵', noodles: '麵', beef_noodle: '牛肉麵', udon: '烏龍麵', soba: '蕎麥麵', sushi: '壽司', japanese: '日式', izakaya: '居酒屋', yakitori: '串燒', kushikatsu: '炸串', tempura: '天婦羅', tonkatsu: '炸豬排', beef_bowl: '牛丼', donburi: '丼飯',
  curry: '咖哩', okonomiyaki: '大阪燒', takoyaki: '章魚燒', yakiniku: '燒肉', barbecue: '燒肉', bbq: '燒烤', kaiseki: '懷石料理', shabu: '涮涮鍋', sukiyaki: '壽喜燒', eel: '鰻魚', unagi: '鰻魚', tofu: '豆腐料理', chinese: '中式', taiwanese: '台灣料理', cantonese: '粵菜', sichuan: '川菜', shanghai: '上海菜',
  dumpling: '餃子', dumplings: '餃子', gyoza: '餃子', hotpot: '火鍋', hot_pot: '火鍋', dim_sum: '港式點心', korean: '韓式', thai: '泰式', vietnamese: '越南料理', indian: '印度料理', indonesian: '印尼料理', malaysian: '馬來料理', asian: '亞洲料理', italian: '義式', pizza: '披薩', pasta: '義大利麵', french: '法式', american: '美式',
  burger: '漢堡', steak_house: '牛排', steak: '牛排', seafood: '海鮮', fish: '魚料理', fish_and_chips: '炸魚薯條', chicken: '雞肉', fried_chicken: '炸雞', vegetarian: '素食', vegan: '純素', breakfast: '早餐', brunch: '早午餐', coffee_shop: '咖啡', coffee: '咖啡', tea: '茶', bubble_tea: '手搖飲', juice: '果汁', ice_cream: '冰品', dessert: '甜點', cake: '蛋糕',
  donut: '甜甜圈', crepe: '可麗餅', waffle: '鬆餅', sandwich: '三明治', kebab: '沙威瑪', mexican: '墨西哥菜', spanish: '西班牙菜', german: '德國菜', turkish: '土耳其菜', greek: '希臘菜', mediterranean: '地中海菜', middle_eastern: '中東菜', international: '多國料理', regional: '當地料理', local: '當地料理', buffet: '吃到飽', bento: '便當', snack: '小吃', street_food: '小吃', soup: '湯', porridge: '粥', bagel: '貝果', pancake: '鬆餅', wagashi: '和菓子',
};
const SELLS = { cafe: '咖啡', ice_cream: '冰品', fast_food: '速食', food_court: '美食街', bakery: '麵包', pastry: '甜點', confectionery: '甜點', tea: '茶', restaurant: '', bubble_tea: '手搖飲' };
const SWEET = /咖啡|茶|冰品|甜|蛋糕|可麗餅|鬆餅|手搖飲|果汁|麵包|和菓子/;
const SMALL = /速食|美食街|小吃|章魚燒|餃子|三明治|沙威瑪|漢堡|炸雞|點心|炸串|貝果|便當|粥/;
export const SORTS = ['正餐', '小吃', '甜點飲料'];

const DAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
const RULE = /^((?:(?:Mo|Tu|We|Th|Fr|Sa|Su|PH)(?:\s*-\s*(?:Mo|Tu|We|Th|Fr|Sa|Su))?\s*,?\s*)*)\s*((?:\d{1,2}:\d{2}\s*-\s*\d{1,2}:\d{2}\+?\s*,?\s*)*|off|closed|24\/7|00:00-24:00)$/;
const clock = (text) => { const [hours, minutes] = text.split(':').map(Number); return hours * 60 + minutes; };
// Whether they are open on a day at a minute of it: true, false, or null when what is written there says more than this reads.
export function openAt(hours, date, minute) {
  if (!hours?.trim()) return null;
  if (hours.trim() === '24/7') return true;
  const today = '日一二三四五六'.indexOf(weekday(date));
  const spans = Array.from({ length: 7 }, () => null);
  for (const part of hours.replace(/\s*\|\|.*$/, '').split(';').map((rule) => rule.trim()).filter(Boolean)) {
    const [, days, times] = part.match(RULE) ?? [];
    if (times === undefined || !times) return null;
    if (/^PH\s*$/.test(days)) continue; // nobody here knows which days those are
    const meant = days.replace(/PH\s*,?/g, '').trim() ? new Set() : new Set([0, 1, 2, 3, 4, 5, 6]);
    for (const [, from, to] of days.matchAll(/(Mo|Tu|We|Th|Fr|Sa|Su)(?:\s*-\s*(Mo|Tu|We|Th|Fr|Sa|Su))?/g)) {
      for (let day = DAYS.indexOf(from); ; day = (day + 1) % 7) { meant.add(day); if (day === DAYS.indexOf(to ?? from)) break; }
    }
    const open = /off|closed/.test(times) ? [] : /24/.test(times) && !/\d{1,2}:\d{2}\s*-\s*\d{1,2}:\d{2}/.test(times.replace('00:00-24:00', '')) ? [[0, 1440]]
      : [...times.matchAll(/(\d{1,2}:\d{2})\s*-\s*(\d{1,2}:\d{2})/g)].map(([, from, to]) => { const [start, end] = [clock(from), clock(to)]; return [start, end <= start ? end + 1440 : end]; });
    for (const day of meant) spans[day] = open;
  }
  if (spans.every((list) => list === null)) return null;
  // Bars stay open into the next morning.
  return (spans[today] ?? []).some(([from, to]) => minute >= from && minute < to) || (spans[(today + 6) % 7] ?? []).some(([from, to]) => minute + 1440 >= from && minute + 1440 < to);
}

const words = (cuisine) => [...new Set(cuisine.split(/[;,]/).map((word) => COOKING[word.trim().toLowerCase()]).filter(Boolean))].slice(0, 3);
function readRow(row, spot) {
  // What holds a comma or a quote comes in quotes.
  const [id, lat, lng, edited, name, zh, hant, taiwan, english, amenity, shop, cuisine, hours, brand, url] = row.split('\t').map((cell) => (/^".*"$/.test(cell) ? cell.slice(1, -1).replaceAll('""', '"') : cell));
  const at = { lat: Number(lat), lng: Number(lng) };
  if (!name || !lat || !Number.isFinite(at.lat) || !Number.isFinite(at.lng)) return null;
  const kind = [...words(cuisine ?? ''), ...(cuisine && words(cuisine).length ? [] : [SELLS[amenity] || SELLS[shop] || ''])].filter(Boolean).join('、');
  const sort = SWEET.test(kind) || amenity === 'cafe' || amenity === 'ice_cream' || shop ? '甜點飲料' : SMALL.test(kind) || amenity === 'fast_food' || amenity === 'food_court' ? '小吃' : '正餐';
  const walk = estimate(spot, at, 'walk');
  // Korean or Thai says nothing to most people from Taiwan; the English name at least can be read aloud.
  const readable = /[㐀-鿿\u3040-\u30ffA-Za-z]/.test(name) ? name : taiwan || hant || zh || (english ? `${name} ${english}` : name);
  return { id: `e${id}`, name: readable.trim(), kind, sort, hours: hours ?? '', chain: Boolean(brand), url: /^https?:\/\/\S{3,490}$/i.test(url ?? '') ? url : '', edited: (edited ?? '').slice(0, 4), ...at, km: distanceKm(spot, at), walk: walk?.minutes ?? null };
}

const seen = new Map();
// Everything to eat around a spot, the closest first.
export function eatsNear(spot) {
  const key = `${spot.lat.toFixed(4)},${spot.lng.toFixed(4)}`;
  if (!seen.has(key)) {
    if (seen.size > 30) seen.delete(seen.keys().next().value);
    const asked = look(spot);
    seen.set(key, asked);
    asked.catch(() => seen.delete(key));
  }
  return seen.get(key);
}
async function look(spot) {
  const signal = within(25000);
  let found = [];
  for (const reach of REACH) {
    const around = `around:${reach},${spot.lat.toFixed(5)},${spot.lng.toFixed(5)}`;
    const data = `[out:csv(${FIELDS.join(',')};false;"\\t")][timeout:20];(nwr(${around})[amenity~"^(restaurant|cafe|fast_food|food_court|ice_cream)$"][name];nwr(${around})[shop~"^(bakery|pastry|confectionery|tea|bubble_tea)$"][name];);out meta center 700;`;
    const text = await ask(withQuery(OVERPASS, { data }), { gap: 1500, signal, as: 'text' });
    // Too busy inside, it still answers with a page that says so.
    if (/^\s*</.test(text)) throw new Error('服務現在太忙，請過幾分鐘再試。');
    found = text.split('\n').map((row) => readRow(row, spot)).filter(Boolean);
    if (found.length >= ENOUGH) break;
  }
  // The same shop drawn twice, as a point and as a house.
  const kept = [];
  for (const place of found.sort((a, b) => a.km - b.km)) if (!kept.some((other) => other.name === place.name && distanceKm(other, place) < .06)) kept.push(place);
  return kept;
}

// What fits comes first: open when one is there, with something known about it, and not far. `minute` is when one arrives.
export function choose(places, { sort = '', want = '', date, minute = null } = {}) {
  // 25:00 is one in the morning of the day after.
  const day = minute >= 1440 ? addDays(date, Math.floor(minute / 1440)) : date;
  const wanted = want.trim();
  const fits = (place) => (!sort || place.sort === sort) && (!wanted || `${place.name}${place.kind}`.toLowerCase().includes(wanted.toLowerCase()));
  const rank = (place) => (place.walk ?? 15) + (place.open === false ? 40 : place.open ? -7 : 0) - (place.kind ? 3 : 0) + (Number(place.edited) < new Date().getFullYear() - 5 ? 4 : 0);
  return places.filter(fits).map((place) => ({ ...place, open: minute === null ? null : openAt(place.hours, day, minute % 1440) })).sort((a, b) => rank(a) - rank(b));
}
