// Finds places by name. Wikidata knows what people in Taiwan call the sights of the world; OpenStreetMap knows the shops,
// stations and streets. Both are asked only when someone presses the button, never while typing.
import { ask, withQuery, within } from './ask.js';
import { distanceKm } from './core.js';
import { COUNTRIES } from './countries.js';
import { DESTINATIONS, boxAround } from './destinations.js';

const WIKIDATA = 'https://www.wikidata.org/w/api.php';
const NOMINATIM = 'https://nominatim.openstreetmap.org';
// Many wards in Japan have no Chinese name on the map. Their Japanese one, 東山区, says more here than Higashiyama Ward.
const about = (country) => ({ format: 'jsonv2', addressdetails: '1', 'accept-language': country === 'JP' ? 'zh-TW,zh-Hant,zh,ja,en' : 'zh-TW,zh-Hant,zh,en' });

// The same character in Taiwan, then in Japan or China: 淺草寺 and 浅草寺, 東京站 and 東京駅 are the same names.
const FOREIGN = '國国 東东 車车 灣湾 門门 區区 縣县県 鄉乡 鎮镇 島岛嶋 廣广広 龍龙竜 淺浅 澤泽沢 濱滨浜 關关関 橋桥 灘滩 溪渓 壽寿 寶宝 圓圆円 園园薗 廳厅庁 樓楼 觀观観 廟庙 宮宫 學学 會会 書书 場场塲 機机 鐵铁鉄 銀银 電电 樂乐楽 藝艺芸 術术 歷历歴 動动 魚鱼 鳥鸟 鷹鹰 馬马 豐丰豊 榮荣栄 華华 麗丽 萬万 與与 業业 應应応 慶庆 戀恋 愛爱 戶户戸 齊齐斉 齋斋斎 櫻樱桜 靈灵霊 瀧泷滝 瀨濑瀬 鹽盐塩 條条 舊旧 黃黄 綠绿緑 藍蓝 紅红 銅铜 劍剑剣 歐欧 亞亚亜 爾尔 蘭兰 羅罗 聖圣 凱凯 倫伦 紐纽 約约 維维 納纳 薩萨 諾诺 蘇苏 貝贝 倉仓 嚴严厳 燈灯 發发発 飛飞 風风 陽阳 陰阴 濟济済 漢汉 錦锦 鳳凤 鳴鸣 龜龟亀 農农 廠厂 飯饭 湯汤 燒烧焼 號号 總总総 線线 葉叶 藥药薬 醫医 廈厦 衛卫 寧宁 絲丝 營营営 雙双 單单 傳传伝 統统 軍军 戰战戦 勝胜 賣卖売 買买 貨货 氣气気 溫温 熱热 冰氷 貓猫 獅狮 鄰邻 點点 陸陆 極极 錫锡 賽赛 嶼屿 壩坝 塊块 處处 頂顶 頭头 顏颜 滿满 墾垦 義义 蓮莲 環环 樹树 鎖锁 織织 長长 來来 時时 節节 紀纪 經经 緯纬 遠远 進进 連连 運运 達达 選选 還还 邊边辺 郵邮 釋释 鈴铃 開开 間间 陳陈 隨随 雞鸡鶏 難难 靜静 項项 順顺 領领 須须 養养 騎骑 體体 魯鲁 鮮鲜 鴨鸭 鵝鹅 麥麦 齒齿 稻稲 黑黒 橫横 澀渋涩 藏蔵 德徳 惠恵 佛仏 帶帯带 兩両两 增増 兒児儿 淨浄净 巢巣';
// Here the other forms are written in Taiwan as well: 斗六, 后里.
const LOCAL = '台臺 站驛駅驿 麵面麺 鐮镰鎌 裡里裏 後后 鬥斗 巖岩巌 莊庄荘 遊游 餘余 岳嶽 鐘鍾钟 雲云 塗涂 黨党 灑洒 館馆舘';
const formsOf = (list) => list.split(' ').flatMap(([first, ...others]) => others.map((other) => [other, first]));
const ELSEWHERE = new Map(formsOf(FOREIGN));
const FORM = new Map([...ELSEWHERE, ...formsOf(LOCAL)]);
// 台中高鐵站 and 高鐵台中站 are one, too.
const lineFirst = (text) => text.replace(/^(.{2,}?)站?(高鐵|捷運)站$/, '$2$1站');
const fold = (text) => lineFirst(text.normalize('NFKD').toLowerCase().replace(/火車站|車站|车站/g, '站').replace(/[^\p{L}\p{N}]/gu, '').replace(/[㐀-鿿]/g, (char) => FORM.get(char) ?? char));
const HAN = /[㐀-鿿]/;
const KANA = /[\u3040-\u30ff]/;
const asInTaiwan = (text) => HAN.test(text) && ![...text].some((char) => ELSEWHERE.has(char));
// 東山区 as 東山區. Names with kana in them stay as they are.
const written = (text) => (KANA.test(text) ? text : [...text].map((char) => ELSEWHERE.get(char) ?? char).join(''));

const pairs = (text) => (text.length < 2 ? [text] : Array.from({ length: text.length - 1 }, (_, i) => text.slice(i, i + 2)));
// How well a place answers what was typed: 1 is the very name; less for a longer name, or when only its address fits. Both
// services also answer with places that merely sound alike: Paris for 峇里島.
function fit(words, { names, where }) {
  const whole = words.join('');
  const wanted = words.flatMap(pairs);
  const address = fold(where);
  return Math.max(0, ...names.map(fold).map((name) => {
    if (name === whole) return 1;
    const inName = wanted.filter((pair) => name.includes(pair)).length;
    const inAddress = wanted.filter((pair) => !name.includes(pair) && address.includes(pair)).length;
    return inName ? .9 * (inName + inAddress * .9) / wanted.length - Math.min(.1, Math.max(0, name.length - whole.length) / 100) : 0;
  }));
}

const wordsOf = (text) => text.normalize('NFKC').trim().split(/[\s,、]+/).filter(Boolean);
// 臺東縣 and 台東, 尾道市 and 尾道.
const short = (name) => name.replace(/^(.{2,}?)(特別行政區|特別市|廣域市|群島|本島|市|縣|都|府|省|州|島|區|町|村|鄉|鎮)$/, '$1');
// Not the city of that name, but the state or the ward.
const OTHERS = ['華盛頓州', '紐約州', '金澤區'];
const destinationNamed = (word) => {
  const named = (name) => DESTINATIONS.find((d) => d.names.some((n) => fold(n) === fold(name)));
  return named(word) ?? (OTHERS.includes(fold(word)) ? undefined : named(short(word)));
};
const isCountry = (d) => COUNTRIES[d.country]?.name === d.names[0];
const countryName = (code) => COUNTRIES[code]?.name ?? '';
// The city or island a spot belongs to, as far as the list of destinations tells.
const regionOf = (spot) => DESTINATIONS.filter((d) => !isCountry(d) && distanceKm(d, spot) < d.km).sort((a, b) => a.km - b.km)[0];

const isSpot = ({ lat, lng }) => Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;

// Names people in Taiwan use, with coordinates. Things without a place, such as companies, are left out.
async function fromWikidata(name, signal) {
  const { query } = await ask(withQuery(WIKIDATA, {
    action: 'query', format: 'json', formatversion: '2', origin: '*',
    list: 'wbsearch', wbssearch: name, wbslanguage: 'zh-tw', wbstype: 'item', wbslimit: '10',
    generator: 'wbsearch', gwbssearch: name, gwbslanguage: 'zh-tw', gwbstype: 'item', gwbslimit: '10',
    prop: 'coordinates|entityterms|pageprops', colimit: 'max', wbetlanguage: 'zh-tw', wbetterms: 'description', ppprop: 'wb-sitelinks',
  }), { gap: 300, signal, headers: { 'Api-User-Agent': `trip-line (${globalThis.location?.host ?? 'trip planner'})` } });
  const pages = new Map((query?.pages ?? []).map((page) => [page.title, page]));
  return (query?.wbsearch ?? []).flatMap(({ title, displaytext }) => {
    const page = pages.get(title);
    const spot = { lat: page?.coordinates?.[0]?.lat, lng: page?.coordinates?.[0]?.lon };
    if (!displaytext || !isSpot(spot)) return [];
    // 清水寺 (安來市)
    const [, own, inside = ''] = displaytext.match(/^(.+?)\s*(?:[(（](.*)[)）])?$/);
    const region = regionOf(spot);
    const about = page.entityterms?.description?.[0] ?? '';
    const where = [countryName(region?.country), region?.km < 70 ? region.names[0] : '', inside].filter(Boolean).join(' ');
    // In how many languages there is something to read about it.
    const fame = Math.min(1, Math.log10(1 + (Number(page.pageprops?.['wb-sitelinks']) || 0)) / 2.2);
    return [{ ...spot, name: own, names: [own], where: `${where} ${about}`, detail: about || where || `座標 ${spot.lat.toFixed(2)}, ${spot.lng.toFixed(2)}`, country: region?.country, fame, sight: true }];
  });
}

// 環球影城 is the park, not the station or the hotel beside it.
const BESIDE = /(站|飯店|酒店|旅館|學校|大學|高中|國中|國小)$/;
const DULL = /^(bus_stop|platform|stop|stop_position|subway_entrance|parking.*|bicycle_.*|motorcycle_parking|atm|toilets|taxi|vending_machine|information)$/;
const nameKeys = /^(name|alt_name|official_name|short_name|old_name|brand)(:|$)/;
// The map calls a station just 台中 or 美麗島, and says beside it which railway it belongs to.
function stationNames(name, { category, type }, { operator, network, station, subway }) {
  if (category !== 'railway' || !/^(station|halt)$/.test(type) || /站$/.test(fold(name))) return [];
  const line = /高鐵|高速鐵路/.test(`${network} ${operator}`) ? '高鐵' : station === 'subway' || subway === 'yes' ? '捷運' : '';
  return [`${name}站`, ...(line ? [`${line}${name}站`] : [])];
}
// The words the map uses: 高鐵台中站 for 台中高鐵站, 池袋駅 for 池袋車站, 首爾站 for 首爾車站. Empty when they are the same.
function stationOnMap(name, country) {
  if (lineFirst(name) !== name) return lineFirst(name);
  const [, town, ending] = name.match(/^(.{2,}?)(火車站|車站|站)$/) ?? [];
  if (!town || !country) return '';
  const other = country === 'JP' ? '駅' : country === 'TW' && ending !== '車站' ? '車站' : country === 'TW' ? '火車站' : '站';
  return other === ending ? '' : town + other;
}

function readPlace(raw) {
  const { address = {}, category, type } = raw;
  const extra = raw.extratags ?? {};
  // Number(null) is 0, a place in the sea off Africa.
  const [lat, lng] = [raw.lat, raw.lon].map((value) => (typeof value === 'number' || (typeof value === 'string' && value.trim()) ? Number(value) : NaN));
  const spot = { lat, lng };
  if (!isSpot(spot) || typeof raw.display_name !== 'string') return [];
  // Hong Kong and Guam have their own money and emergency numbers.
  const own = Object.values(address).map((value) => String(value).match(/^(?:CN|US)-(HK|MO|GU|MP)$/)?.[1]).find(Boolean);
  const country = own ?? (/^[a-z]{2}$/.test(address.country_code ?? '') ? address.country_code.toUpperCase() : undefined);
  // Some names are written down in several scripts at once: 烏布皇宮;乌布皇宫.
  const split = (text) => String(text ?? '').split(';').map((part) => part.trim()).filter(Boolean);
  const shown = split(raw.name);
  const others = Object.entries(raw.namedetails ?? {}).filter(([key]) => nameKeys.test(key)).flatMap(([, value]) => split(value));
  const street = [address.road, address.house_number && HAN.test(address.road ?? '') ? `${address.house_number}${address.house_number.includes('號') ? '' : '號'}` : ''].filter(Boolean).join(' ');
  const name = shown.find(asInTaiwan) ?? shown.find((n) => HAN.test(n)) ?? split(raw.namedetails?.name).find((n) => HAN.test(n)) ?? (KANA.test(shown[0] ?? '') ? raw.namedetails?.['name:en'] : null) ?? shown[0] ?? (street || raw.display_name.split(',')[0]);
  const branch = extra.branch && !name.includes(extra.branch) ? extra.branch : '';
  // From the country down to the street, without what only the post office needs.
  const { postcode, house_number: number, neighbourhood, hamlet, subdistrict, village, region } = address;
  const skip = [...shown, raw.name, address.country, postcode, number, neighbourhood, hamlet, subdistrict, address.road,
    ...(address.city || address.town ? [village] : []), ...(address.state ? [region, address.city && address.county] : [])];
  const parts = raw.display_name.split(', ').reverse().filter((part) => HAN.test(part) && !/丁目$/.test(part) && !skip.includes(part)).map(written);
  const line = country === 'JP' ? '' : street;
  const all = [...new Set([country === 'TW' ? '' : countryName(country) || address.country, ...parts, line])].filter(Boolean);
  const where = all.join(' ');
  // What else there is to tell two of the same name apart, from the part of town down to the street, in whatever script.
  const finer = [address.city_district, address.borough, address.suburb, address.quarter, neighbourhood, address.road].filter(Boolean).map(written);
  const url = [extra.website, extra['contact:website']].flatMap((links) => String(links ?? '').split(';')).find((link) => /^https?:\/\/\S{3,490}$/i.test(link));
  return [{
    ...spot, name: branch ? `${name} ${branch}` : name, names: [...shown, ...others, name, ...(branch ? [`${name} ${branch}`] : []), ...stationNames(name, raw, extra)], where, detail: where || raw.display_name,
    finer: [...new Set(finer)].filter((part) => !all.includes(part) && !line.startsWith(part)),
    country, url, hours: hoursInWords(extra.opening_hours), fame: Math.max(0, Number(raw.importance) || 0), dull: category === 'highway' || DULL.test(type), wayIn: category === 'railway' || (category === 'highway' && type !== 'bus_stop'),
    kind: category, box: raw.boundingbox?.map(Number),
  }];
}

const fromNominatim = async (question, signal, country = '') => {
  const answer = await ask(withQuery(`${NOMINATIM}/search`, { ...about(country), limit: '10', extratags: '1', namedetails: '1', ...question }), { signal });
  return Array.isArray(answer) ? answer.flatMap(readPlace) : [];
};

const DAYS = { Mo: '一', Tu: '二', We: '三', Th: '四', Fr: '五', Sa: '六', Su: '日' };
// Opening hours as OpenStreetMap writes them, in words. Seasons and exceptions are not explained, so those are left out.
export function hoursInWords(text) {
  if (!text) return undefined;
  if (text.trim() === '24/7') return '24 小時';
  const day = '(?:Mo|Tu|We|Th|Fr|Sa|Su)';
  const said = text.trim()
    .replace(/\bMo\s*-\s*Su\b/g, '每天')
    .replace(new RegExp(`${day}(?:\\s*[-,]\\s*${day})*`, 'g'), (days) => `星期${days.replace(/\s/g, '').replaceAll('-', '到').replaceAll(',', '、').replace(/[A-Z][a-z]/g, (d) => DAYS[d])}`)
    .replace(/\bPH\b/g, '國定假日').replace(/\s*\b(?:off|closed)\b/g, '公休')
    .replace(/(\d)\s*-\s*(\d)/g, '$1–$2').replace(/(\d),\s*(?=\d)/g, '$1、').replace(/\s*[;,]\s*/g, '，').replace(/，$/, '');
  return /[a-z"+[\]]/i.test(said) || !/\d/.test(said) || said.length > 100 ? undefined : said;
}

const inside = ([south, west, north, east], { lat, lng }) => lat >= south && lat <= north && lng >= west && lng <= east;
// From 1 on the spot down to 0 far away. All of a large destination, such as an island, is close, and what is nearer a little more so.
function closeness(near, spot) {
  const close = 1 / (1 + distanceKm(near, spot) / 15);
  return Math.max(near.box && inside(near.box, spot) ? .6 + close / 20 : 0, close);
}
// Best first: the name counts most, then being close by, then being known all over the world.
function order(candidates, words, near, country) {
  const station = /站$/.test(words.at(-1));
  const beside = (name) => BESIDE.test(name) && (station ? !/站$/.test(name) : !BESIDE.test(words.at(-1)));
  // The way into a station is as good as the station, almost.
  const dullness = (c) => (!c.dull ? 0 : station && c.wayIn ? .15 : .5);
  const rank = (c) => 2 * c.fit + .6 * c.fame + (near ? closeness(near, c) : 0) + (country && c.country === country ? .3 : 0) - dullness(c) - (beside(c.name) ? .3 : 0);
  const list = candidates.map((c) => ({ ...c, fit: fit(words, c) })).filter((c) => c.fit >= .55)
    .map((c) => ({ ...c, rank: rank(c) })).sort((a, b) => b.rank - a.rank);
  return list.filter((c) => c.rank > list[0].rank - 1); // Beside Kyoto's 清水寺 the far smaller ones are only in the way.
}

// The same place from both services, or the two sides of one bus stop. Two branches of a shop in one street are not.
function withoutDoubles(list) {
  const kept = [];
  for (const place of list) {
    const same = kept.find((k) => k.names.some((a) => place.names.some((b) => fold(a) === fold(b))) && distanceKm(k, place) < (k.sight || place.sight ? 1.5 : .06));
    if (!same) kept.push({ ...place });
    else if (same.sight !== place.sight) {
      if (!same.url) same.url = place.url;
      if (!same.hours) same.hours = place.hours;
      // What a sight has is a guess by distance; the map knows on which side of the border it is.
      if (!same.country || (same.sight && place.country)) same.country = place.country;
      if (same.sight && place.where) Object.assign(same, { detail: place.where, finer: place.finer });
    }
  }
  return kept;
}

// Places that would look the same in the list say more about where they are, as little as it takes.
function toldApart(list) {
  const said = ({ detail, finer = [] }, more) => [detail, ...finer.slice(0, more)].join(' ');
  return list.map((place) => {
    const twins = list.filter((other) => other !== place && other.name === place.name);
    const enough = [0, 1, 2, 3].find((more) => twins.every((other) => said(other, more) !== said(place, more)));
    return { ...place, detail: said(place, enough ?? 0) };
  });
}

// What was typed to narrow the search down: 日本 東京, 京都, or a town nobody listed.
function readArea(text) {
  const area = { spot: null, country: '', rest: '' };
  for (const word of wordsOf(text)) {
    const known = destinationNamed(word);
    if (known && !isCountry(known)) area.spot = known;
    if (known) area.country = known.country;
    else area.rest = `${area.rest} ${word}`.trim();
  }
  return area;
}

const viewbox = ([south, west, north, east]) => [west, south, east, north].join(',');
// Places the map counts to another country.
const WITHIN = { HK: 'cn', MO: 'cn', GU: 'us', MP: 'us' };

async function search(query, { area: areaText, near: around, country }) {
  const signal = within(10000);
  let words = wordsOf(query);
  let area = areaText.trim() ? readArea(areaText) : null;
  // 清水寺 京都 can be typed as one, too.
  const other = words.filter((word) => !destinationNamed(word));
  if (!area && other.length && other.length < words.length && HAN.test(other[0])) {
    area = readArea(words.filter((word) => destinationNamed(word)).join(' '));
    words = other;
  }
  // 鼎泰豐 信義店: the map knows the branch by its street or district.
  words = words.map((word, i) => (i ? word.replace(/^(.{2,}?)(分店|門市|店)$/, '$1') : word.replace(/^(7-?11|小七)$/, '7-Eleven')));
  const text = words.join(' ');
  const near = area ? area.spot && { ...area.spot, box: boxAround(area.spot) } : around;
  const wanted = area ? area.country : country;
  const only = wanted ? { countrycodes: WITHIN[wanted] ?? wanted.toLowerCase() } : {};
  const here = near && (near.box ?? boxAround({ ...near, km: 20 }));
  let question = { q: text, countrycodes: 'tw', ...only };
  // Where a trip goes is preferred, not required: the airport one starts from is somewhere else.
  if (near) question = { q: text, viewbox: viewbox(here), ...(area && { bounded: '1' }) };
  else if (area) question = { q: [text, area.rest].filter(Boolean).join(' '), ...only };

  const there = wanted || ((near && regionOf(near)?.country) ?? '');
  const name = HAN.test(words[0]) ? words[0] : text;
  const [known, first] = await Promise.allSettled([fromWikidata(name, signal), fromNominatim(question, signal, there)]);
  // Of the names that only begin like it, those people elsewhere have written about.
  const sights = (known.value ?? []).filter((s) => fold(s.name) === fold(name) || s.fame > .45)
    .filter((s) => !area || !(area.country && s.country && s.country !== area.country) && !(area.spot && distanceKm(area.spot, s) > area.spot.km * 1.5));
  const sort = (more) => withoutDoubles(order([...sights, ...more], words.map(fold), near, wanted || (near ? '' : 'TW')));
  let found = sort(first.value ?? []);
  let failed = [known, first].find((r) => r.status === 'rejected');
  const close = near ? found.filter((c) => c.fit > .75 && inside(here, c)) : [];
  const station = words.length === 1 && !found.some((c) => c.fit === 1) ? stationOnMap(name, there) : '';
  // The very place, although it is far away, or one of its kind here while there are others elsewhere.
  const settled = close.length ? close[0].sight : found[0]?.sight && found[0].fit === 1;
  const elsewhere = close.length < 3 && (!close.length || found.some((c) => c.fit > .75 && !close.includes(c)));
  let again = null;
  if (station) again = { ...question, q: station };
  // Shops with branches everywhere: with coordinates in the question the nearest within some 10 km come first,
  else if (near && !settled && (close.length > 2 || (area && !close.length))) again = { q: `${name} ${near.lat.toFixed(3)},${near.lng.toFixed(3)}` };
  // and when hardly any were among the first ten in the world, only those around here are asked for.
  else if (near && !settled && !area && elsewhere) again = { ...question, q: name, bounded: '1', limit: '40' };
  // Or it is somewhere else, or a branch the map does not know by its street.
  else if (!near && !found.length) again = area ? { ...question, q: name } : { q: name };
  if (first.value && again && JSON.stringify(again) !== JSON.stringify(question)) {
    const [second] = await Promise.allSettled([fromNominatim(again, signal, there)]);
    if (second.value) found = sort([...first.value, ...second.value]);
    else failed ??= second;
  }
  // Finding nothing is only an answer when everybody could be asked.
  if (!found.length && failed) throw failed.reason;
  return toldApart(found.slice(0, 6).map((place) => {
    const typed = place.names.some((n) => fold(n) === fold(query)) && HAN.test(query) && !place.name.includes(' ');
    return { ...place, name: typed ? query.trim() : place.name };
  })).map((place) => tidy({ name: place.name, detail: place.detail, lat: place.lat, lng: place.lng, country: place.country, url: place.url, hours: place.hours }));
}
const tidy = (object) => Object.fromEntries(Object.entries(object).filter(([, value]) => value !== undefined && value !== ''));

// Tapping again asks nobody again.
const seen = new Map();
function once(key, run) {
  if (!seen.has(key)) {
    if (seen.size > 50) seen.delete(seen.keys().next().value);
    const asked = run();
    seen.set(key, asked);
    asked.catch(() => seen.delete(key));
  }
  return seen.get(key);
}

// Up to 6 `{ name, detail, lat, lng, country?, url?, hours? }`, best first. `area` is what someone typed to narrow it down,
// `near` a place to prefer (with its `box`, if it has one), `country` a code to prefer. Fails with a message to show.
export async function searchPlaces(query, { area = '', near = null, country = '' } = {}) {
  if (!query.trim()) return [];
  const box = near?.box?.length === 4 && near.box.every(Number.isFinite) ? near.box : undefined;
  const at = near && isSpot(near) ? { lat: near.lat, lng: near.lng, box } : null;
  return once(JSON.stringify([query.trim(), area.trim(), at && [at.lat.toFixed(3), at.lng.toFixed(3)], country]), () => search(query, { area, near: at, country }));
}

const asDestination = (d) => ({
  name: d.names[0], detail: isCountry(d) ? `${d.names[0]}全境` : `${countryName(d.country)} ${d.names[0]}`, lat: d.lat, lng: d.lng, country: d.country, box: boxAround(d),
});

// The outline of a town, but not the far-off islands that also belong to it.
function outline({ lat, lng, box }) {
  if (box?.length !== 4 || !box.every(Number.isFinite)) return boxAround({ lat, lng, km: 12 });
  const [south, north, west, east] = box;
  const wide = Math.cos(lat * Math.PI / 180);
  const most = Math.max(.12, 3 * Math.min(lat - south, north - lat, (lng - west) * wide, (east - lng) * wide));
  return [Math.max(south, lat - most), Math.max(west, lng - most / wide), Math.min(north, lat + most), Math.min(east, lng + most / wide)].map((degrees) => Number(degrees.toFixed(3)));
}

// Up to 5 `{ name, detail, lat, lng, country, box }`: cities, regions, islands and countries. The usual ones need no network.
export async function findDestination(query) {
  const typed = query.trim();
  if (!typed) return [];
  const known = destinationNamed(typed);
  if (known) return [asDestination(known)];
  return once(`to ${typed}`, async () => {
    const signal = within(10000);
    const words = wordsOf(typed);
    const question = { q: typed, layer: 'address,natural' };
    const [names, map] = await Promise.allSettled([fromWikidata(words[0], signal), fromNominatim(question, signal)]);
    // Ten villages in China called 三义 leave no room for 三義 in 苗栗. Wikidata knows better, but is busy at times.
    const here = names.status === 'rejected' && map.value && HAN.test(typed) && !map.value.some((p) => p.country === 'TW');
    const home = here ? await fromNominatim({ ...question, countrycodes: 'tw' }, signal).catch(() => []) : [];
    const towns = [...home, ...(map.value ?? [])].filter((p) => !p.dull && ['boundary', 'place', 'natural', 'water'].includes(p.kind)).map((p) => ({ ...p, names: [...p.names, short(p.name)], box: outline(p) }));
    const sights = (names.value ?? []).filter((s) => fold(short(s.name)) === fold(short(words[0]))).map((s) => ({ ...s, box: outline(s) }));
    const found = withoutDoubles(order([...towns, ...sights], words.map(fold), null, names.status === 'rejected' ? 'TW' : ''));
    // The country tells the currency and the emergency numbers, so it is worth one more question.
    if (found[0] && !found[0].country) {
      const { lat, lng } = found[0];
      const [there] = await ask(withQuery(`${NOMINATIM}/reverse`, { ...about(''), lat, lon: lng, zoom: '10' }), { signal }).then((raw) => readPlace(raw ?? {}), () => []);
      if (there) found[0] = { ...found[0], country: there.country, detail: there.where };
    }
    const failed = [names, map].find((r) => r.status === 'rejected');
    if (!found.length && failed) throw failed.reason;
    const said = (name) => (HAN.test(typed) && fold(short(name)) === fold(short(typed)) ? typed : name);
    return found.slice(0, 5).map(({ name, detail, lat, lng, country, box }) => tidy({ name: said(name), detail, lat, lng, country, box }));
  });
}
