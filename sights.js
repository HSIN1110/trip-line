// Sights near a place, well known and less known. Wikidata knows what is a temple, a museum or a market and where it
// stands; Wikipedia knows how much each is read about in Chinese. Neither knows stars, and nothing here pretends to.
// Asked only when someone opens the list.
import { ask, withQuery, within } from './ask.js';
import { distanceKm } from './core.js';

const WIKIDATA = 'https://www.wikidata.org/w/api.php';
const WIKIPEDIA = 'https://zh.wikipedia.org/w/api.php';
const BASIC = { action: 'query', format: 'json', formatversion: '2', origin: '*' };
const polite = (signal, gap = 400) => ({ gap, signal, headers: { 'Api-User-Agent': `trip-line (${globalThis.location?.host ?? 'trip planner'})` } });

// What people go to see: temples and shrines, museums, parks and gardens, castles, old houses, markets, towers, water,
// woods and views. Chosen from what the most read articles around 22 cities are.
const SIGHTS = `Q2680845 Q33506 Q22698 Q845945 Q5393308 Q79007 Q17431399 Q44539 Q22746 Q427287 Q207694 Q23397 Q16970 Q5003624 Q7245816 Q16560
Q174782 Q4989906 Q15914744 Q618618 Q1802963 Q43501 Q1329623 Q249027 Q15894910 Q842400 Q1785071 Q132510 Q2416723 Q12570 Q53536964 Q177380 Q32815
Q1962840 Q82117 Q2319498 Q34038 Q2281788 Q1133961 Q1081138 Q210272 Q21683788 Q839954 Q1200957 Q39715 Q92026 Q1440300 Q134962447 Q170321 Q23413
Q4421 Q10926815 Q697295 Q125923641 Q1088552 Q842153 Q40080 Q1566035 Q153562 Q282587 Q1151612 Q588140 Q5773747 Q16735822 Q1107656 Q46169 Q199451
Q1251750 Q655311 Q37654 Q28142754 Q167346 Q570116 Q842402 Q4895393 Q9684219 Q63183471 Q106695446 Q97662266 Q2516357 Q185113 Q5004679 Q35509
Q150784 Q1863818 Q11420231 Q1071482 Q57831 Q202570 Q11546861 Q7624088 Q6017969 Q120680118 Q35112127 Q1497364`.split(/\s+/);
// Bridges, quarters, hills, islands and towers are worth going to when many read about them, but most are just there.
const SOMETIMES = 'Q12280 Q537127 Q123705 Q5327369 Q8502 Q207326 Q23442 Q41176 Q11303 Q24354 Q11315 Q216107 Q4022 Q12284 Q811979 Q1420027 Q31374404 Q12518'.split(' ');
// Of all that is read about, how far up a bridge has to be: among the first 30, or the first quarter where there is little.
const isKnown = (at, count) => at < Math.min(30, count / 4);
// A town or its broadcaster can be of a kind that is also a sight. 羅東夜市 ends like a town, but is none.
const NOT_ONE = /(?:(?:^|[^夜朝花魚早果])市|[縣府都道]|^.{1,4}[區鄉鎮村里]|放送局|電視台|電[臺台]|會議[場廳]|會議中心|公司|機場|車站|轉運站|大學|學院|學校|高中|國中|國小|醫院|法院|議會|政府|縣廳|役所|大使館|球場|體育[場館]|競技場|發電廠|警察局|消防局|營區|大樓|大廈)$/;
// Nobody would call these hidden, however little the encyclopedia is asked about them.
const CROWDED = /夜市|樂園|影城|水族館|動物園|購物中心|百貨|outlet|車站|商圈/i;

const spotOf = (page) => { const [at] = page.coordinates ?? []; return Number.isFinite(at?.lat) && Number.isFinite(at?.lon) ? { lat: at.lat, lng: at.lon } : null; };
const near = ({ lat, lng, km }) => `nearcoord:${Math.max(1, Math.round(km))}km,${lat.toFixed(4)},${lng.toFixed(4)}`;

async function ofKind(area, kinds, limit, signal) {
  const { query } = await ask(withQuery(WIKIDATA, {
    ...BASIC, generator: 'search', gsrsearch: `${near(area)} haswbstatement:${kinds.map((kind) => `P31=${kind}`).join('|')} -haswbstatement:P576`, // nor what was torn down
    gsrsort: 'incoming_links_desc', gsrlimit: String(limit),
    prop: 'coordinates|pageprops', colimit: 'max', ppprop: 'wb-sitelinks',
  }), polite(signal));
  return (query?.pages ?? []).sort((a, b) => a.index - b.index).flatMap((page) => {
    const spot = spotOf(page);
    return spot ? [{ id: page.title, ...spot, languages: Number(page.pageprops?.['wb-sitelinks']) || 0 }] : [];
  });
}

// What is read about most comes first; stations, schools and accidents are among it.
async function mostRead(area, signal) {
  const { query } = await ask(withQuery(WIKIPEDIA, {
    ...BASIC, generator: 'search', gsrsearch: near(area), gsrqiprofile: 'popular_inclinks_pv', gsrlimit: '200', gsrnamespace: '0',
    prop: 'pageprops|info', ppprop: 'wikibase_item', inprop: 'varianttitles',
  }), polite(signal, 1000));
  return (query?.pages ?? []).filter((page) => page.pageprops?.wikibase_item).sort((a, b) => a.index - b.index)
    .map((page) => ({ id: page.pageprops.wikibase_item, title: page.title, name: page.varianttitles?.['zh-tw'] ?? page.title }));
}

const seen = new Map(); // what was asked already
function once(key, run) {
  if (!seen.has(key)) {
    if (seen.size > 40) seen.delete(seen.keys().next().value);
    const asked = run();
    seen.set(key, asked);
    asked.catch(() => seen.delete(key));
  }
  return seen.get(key);
}

// 安平古堡 (台南) is told apart where that matters; here everybody knows where they are.
const plainly = (name) => name.replace(/\s*[(（][^()（）]*[)）]$/, '');

// Every sight in the area `{ lat, lng, km }`: `{ id, lat, lng, languages, rank, name?, title? }`. `rank` counts the
// sights people read about, from 1; those nobody looked up have none.
export function sightsIn(area) {
  return once(`in ${near(area)}`, async () => {
    const signal = within(15000);
    const [sure, some, read] = await Promise.allSettled([ofKind(area, SIGHTS, 300, signal), ofKind(area, SOMETIMES, 150, signal), mostRead(area, signal)]);
    if (!sure.value) throw sure.reason;
    const pages = read.value ?? [];
    const order = new Map(pages.map((page, i) => [page.id, { ...page, at: i }]));
    const all = new Map(sure.value.map((sight) => [sight.id, sight]));
    for (const place of some.value ?? []) if (isKnown(order.get(place.id)?.at ?? Infinity, pages.length) && !all.has(place.id)) all.set(place.id, place);
    const list = [...all.values()].filter(({ id }) => !NOT_ONE.test(plainly(order.get(id)?.name ?? '')));
    // Some articles forgot to say where the place is, 清水寺 for one. In how many languages there is something about it
    // tells how well known it must be; without Wikipedia that has to do for all of them.
    const fame = ({ id, languages }) => (order.has(id) ? 200 - order.get(id).at * 200 / Math.max(120, pages.length) : languages >= (pages.length ? 20 : 4) ? 120 + Math.min(79, languages) : 0);
    const ranks = new Map(list.filter(fame).sort((a, b) => fame(b) - fame(a)).map(({ id }, i) => [id, i + 1]));
    return list.map((sight) => {
      const { title, name } = order.get(sight.id) ?? {};
      return { ...sight, rank: ranks.get(sight.id) ?? null, ...(title && { title, name: plainly(name) }) };
    });
  });
}

const FAMOUS = 24;
const FEW = 14; // languages: more than that have heard of it all over the world
// Three ways to look at them. Less known is what somebody has written about, but few people look up.
export function popular(sights) { return sights.filter(({ rank }) => rank).sort((a, b) => a.rank - b.rank); }
// `spots` is where one is that day: close ones come first, as nobody goes far for a place hardly anybody has heard of.
export function hidden(sights, spots = []) {
  const known = sights.filter(({ rank }) => rank).length;
  const line = Math.max(6, Math.min(FAMOUS, Math.round(known * .4)));
  // An article in Chinese says it can be read about here; some more languages say that it is worth a visit.
  const far = (sight) => (spots.length ? Math.min(...spots.map((spot) => distanceKm(spot, sight))) : 0);
  const worth = new Map(sights.map((sight) => [sight, (sight.title ? 3 : 0) + Math.min(6, sight.languages) + (sight.rank ? 0 : 1.5) - far(sight) / 4]));
  return sights.filter(({ rank, languages, title }) => (!rank || rank > line) && languages <= FEW && (title || languages > 1)).sort((a, b) => worth.get(b) - worth.get(a) || b.languages - a.languages);
}
export const closest = (sights, spots) => sights.map((sight) => ({ ...sight, far: Math.min(...spots.map((spot) => distanceKm(spot, sight))) })).sort((a, b) => a.far - b.far);

// As written in Taiwan: Wikidata puts what somebody wrote in simplified Chinese into our characters. A name may also be
// Japanese or English, a sentence in those helps nobody here.
const inChinese = (text) => /^zh/.test(text?.['source-language'] ?? text?.language ?? '');
// What they are called, a few words about each, and where one can read about them.
async function names(list, signal) {
  const { entities } = await ask(withQuery(WIKIDATA, {
    action: 'wbgetentities', format: 'json', origin: '*', ids: list.map(({ id }) => id).join('|'), props: 'labels|descriptions|sitelinks', languages: 'zh-tw|ja|en', languagefallback: '1', sitefilter: 'zhwiki|jawiki|enwiki',
  }), polite(signal));
  return new Map(Object.entries(entities ?? {}).map(([id, { labels, descriptions, sitelinks }]) => [id, {
    name: (inChinese(labels?.['zh-tw']) ? labels['zh-tw'] : labels?.ja ?? labels?.['zh-tw'] ?? labels?.en)?.value ?? '', about: inChinese(descriptions?.['zh-tw']) ? descriptions['zh-tw'].value : '', title: sitelinks?.zhwiki?.title,
    page: sitelinks?.jawiki ? `https://ja.wikipedia.org/wiki/${encodeURIComponent(sitelinks.jawiki.title)}` : sitelinks?.enwiki ? `https://en.wikipedia.org/wiki/${encodeURIComponent(sitelinks.enwiki.title)}` : '',
  }]));
}

const PICTURE = /^https:\/\/(?:upload|thumb)\.wikimedia\.org\//; // where the page may load them from
// A picture of each, as far as there is one free to use. The link leads to who took it.
async function pictures(list, signal) {
  const { query } = await ask(withQuery(WIKIDATA, { ...BASIC, titles: list.map(({ id }) => id).join('|'), prop: 'pageimages', piprop: 'thumbnail|name', pithumbsize: '640', pilimit: '50' }), polite(signal));
  return new Map((query?.pages ?? []).filter(({ thumbnail }) => PICTURE.test(thumbnail?.source ?? ''))
    .map(({ title, thumbnail, pageimage }) => [title, { photo: thumbnail.source, credit: `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(pageimage)}` }]));
}

// The first sentences of an article. At most 20 at a time.
async function introductions(titles, signal) {
  const { query } = await ask(withQuery(WIKIPEDIA, {
    ...BASIC, titles: titles.join('|'), variant: 'zh-tw', redirects: '1', prop: 'extracts', exintro: '1', explaintext: '1', exlimit: '20',
  }), polite(signal, 1000));
  const moved = new Map([...(query?.normalized ?? []), ...(query?.redirects ?? [])].map(({ from, to }) => [from, to]));
  const pages = new Map((query?.pages ?? []).map((page) => [page.title, page]));
  return new Map(titles.map((title) => [title, sentences(pages.get(moved.get(title) ?? title)?.extract ?? '')]));
}

// Readings, foreign spellings and dates in the first bracket are for an encyclopedia, not for a list.
const sentences = (text) => {
  let plain = text.replace(/\s+/g, ' ').trim();
  for (let i = 0; i < 3; i += 1) plain = plain.replace(/\s*[（(][^（()）]*[）)]/g, '');
  const [whole = plain] = plain.match(/^.{12,}?[。！？]/) ?? [];
  // A very long one ends at the last pause that leaves it readable.
  return whole.length <= 90 ? whole : `${whole.slice(0, 90).replace(/[，、；][^，、；]*$/, '')}…`;
};

// `{ …sight, name, about, text, photo?, credit?, page }` for what is about to be shown, in the same order. What nobody has a name for is left out.
export async function described(list) {
  const signal = within(12000);
  if (!list.length) return [];
  const found = await once(`names ${list.map(({ id }) => id)}`, () => names(list, signal));
  const named = list.map((sight) => {
    const { name = '', ...more } = found.get(sight.id) ?? {};
    return { about: '', ...more, ...sight, name: sight.name ?? plainly(name) };
  }).filter(({ name }) => name && !NOT_ONE.test(name));
  const titles = named.map(({ title }) => title).filter(Boolean).slice(0, 20);
  // Without its picture and its story a place is still worth showing.
  const nothing = () => new Map();
  const [stories, photos] = await Promise.all([titles.length ? once(`intro ${titles}`, () => introductions(titles, signal)).catch(nothing) : nothing(), named.length ? once(`photos ${named.map(({ id }) => id)}`, () => pictures(named, signal)).catch(nothing) : nothing()]);
  return named.map((sight) => ({ ...sight, text: stories.get(sight.title) ?? '', ...photos.get(sight.id), page: sight.title ? `https://zh.wikipedia.org/wiki/${encodeURIComponent(sight.title)}` : sight.page ?? '' }));
}
// Known only once they have their names.
export const crowded = ({ name }) => CROWDED.test(name);
