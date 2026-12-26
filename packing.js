// What to pack and arrange: ready-made lists, and how a typed line becomes an item. Nothing here touches the page.
import { addDays, tripDays, tripPhase } from './core.js';

// An item without a group belongs to the last one.
export const GROUPS = ['待辦', '文件', '衣物', '盥洗', '電子用品', '藥品', '其他'];
export const REST = '其他';
export const FIRST = '先做這些';
const SOON = 7;

const SKIN = '洗面乳和保養品';
const LEAVING = '關瓦斯、關窗戶、倒垃圾';

export const TEMPLATES = [
  { name: '國內', groups: {
    待辦: ['訂車票', '訂住宿', LEAVING],
    文件: ['身分證', '健保卡', '悠遊卡或一卡通', '信用卡和現金', '駕照（要開車或騎車的話）'],
    衣物: ['換洗衣物', '內衣褲', '襪子', '薄外套', '好走的鞋'],
    盥洗: ['牙刷牙膏（旅館不再主動提供）', SKIN, '毛巾', '防曬乳'],
    電子用品: ['手機充電器', '行動電源（搭飛機不能托運）', '耳機'],
    藥品: ['常備藥', '暈車藥', 'OK 繃', '防蚊液'],
    其他: ['雨具', '水壺', '衛生紙和濕紙巾', '購物袋'],
  } },
  { name: '國外', groups: {
    待辦: ['確認護照效期（最好還有六個月以上）', '確認要不要簽證或電子旅行許可', '換外幣', '買旅平險', '網路報到', LEAVING],
    文件: ['護照', '信用卡', '外幣現金', '機票', '訂房確認信'],
    衣物: ['換洗衣物', '內衣褲', '襪子', '薄外套', '好走的鞋', '睡衣'],
    盥洗: ['牙刷牙膏', SKIN, '液體分裝瓶（手提每瓶不超過 100 ml）', '防曬乳'],
    電子用品: ['手機充電器', '行動電源（不能托運，最多 2 個）', '轉接頭（日本多半不用）', '網卡或 eSIM', '耳機'],
    藥品: ['常備藥（留著原包裝）', '腸胃藥', 'OK 繃'],
    其他: ['雨具', '水壺', '原子筆', '摺疊購物袋'],
  } },
  { name: '海島', groups: {
    衣物: ['泳衣', '拖鞋或涼鞋', '遮陽帽'],
    盥洗: ['防曬乳', '曬後舒緩凝膠'],
    藥品: ['暈船藥', '防蚊液'],
    其他: ['太陽眼鏡', '防水手機袋', '浮潛面鏡', '海灘巾', '裝濕衣服的袋子'],
  } },
  { name: '露營', groups: {
    待辦: ['確認營地規定和進場時間'],
    露營裝備: ['帳篷和營釘', '睡袋', '睡墊', '營燈和頭燈', '桌椅', '爐具', '瓦斯罐（不能帶上飛機）', '鍋具和餐具', '保冰桶', '延長線', '打火機', '垃圾袋'],
    衣物: ['保暖外套'],
    藥品: ['防蚊液', 'OK 繃'],
    其他: ['雨具', '衛生紙和濕紙巾'],
  } },
  { name: '滑雪', groups: {
    待辦: ['訂雪票、教練和雪具', '確認保險有包含滑雪'],
    滑雪裝備: ['雪衣雪褲', '雪鏡', '防水手套', '毛帽', '面罩或脖圍', '安全帽和護具（可以用租的）'],
    衣物: ['發熱衣褲', '厚襪子'],
    盥洗: ['防曬乳', '護唇膏'],
    藥品: ['痠痛貼布'],
    其他: ['暖暖包'],
  } },
  { name: '商務', groups: {
    待辦: ['確認會議時間和地點'],
    工作用品: ['名片', '筆電和充電器', '簡報備份', '投影轉接線', '會議資料', '筆記本和筆', '收據袋'],
    衣物: ['正式服裝', '皮鞋'],
  } },
  { name: '帶小孩', groups: {
    待辦: ['問租車公司有沒有安全座椅'],
    文件: ['小孩的健保卡', '兒童健康手冊'],
    小孩用品: ['尿布', '衛生紙和濕紙巾', '奶粉和奶瓶', '副食品和餐具', '小孩的水壺', '推車或揹巾', '小孩的備用衣服', '安撫玩具和繪本'],
    盥洗: ['兒童防曬乳'],
    藥品: ['退燒藥', '體溫計', '兒童防蚊液'],
  } },
  { name: '出國文件', groups: {
    待辦: ['確認護照效期（最好還有六個月以上）', '確認要不要簽證或電子旅行許可', '確認信用卡和提款卡能在國外用', '換外幣', '買旅平險', '填入境登記（看目的地要不要）', '網路報到'],
    文件: ['護照', '簽證（需要的話）', '機票', '訂房確認信', '旅平險保單', '護照影本和大頭照（和護照分開放）', '駕照正本和國際駕照（日本只認日文譯本）'],
  } },
];

// Days before departure by which it should be done.
const AHEAD = {
  '確認護照效期（最好還有六個月以上）': 60, 確認要不要簽證或電子旅行許可: 30, 訂住宿: 30, 訂車票: 28, '訂雪票、教練和雪具': 14,
  確認信用卡和提款卡能在國外用: 7, 換外幣: 7, 確認保險有包含滑雪: 7, 問租車公司有沒有安全座椅: 7, 確認營地規定和進場時間: 7,
  買旅平險: 3, '填入境登記（看目的地要不要）': 3, 確認會議時間和地點: 3, 網路報到: 1, [LEAVING]: 0,
};
// One for every day, up to a week.
const DAILY = ['內衣褲', '襪子'];

// 「襪子 3雙」 and 「襪子 x3」 say how many. A bare number stays: it is part of a name, like 「iPhone 15」.
const UNITS = '雙件條套個支枝瓶罐包袋盒片張本份組顆粒副頂把台臺隻卷捲箱';
const COUNTED = [new RegExp(`^(.*(?:[^\\d\\s.,/:-]|\\d\\s))\\s*(\\d{1,3})\\s*[${UNITS}]$`), /^(.+?)\s*[×*]\s*(\d{1,3})$/, /^(.*(?:\s|[^\x00-\x7f]))[xX]\s*(\d{1,3})$/];
export function readItem(line) {
  const text = line.trim().replace(/\s+/g, ' ');
  const plain = text.replace(/[０-９ｘＸ＊]/g, (char) => String.fromCharCode(char.charCodeAt(0) - 0xfee0));
  const [, name, number] = COUNTED.map((form) => plain.match(form)).find(Boolean) ?? [];
  if (!name?.trim() || Number(number) < 1) return { text };
  return { text: name.trim(), ...(Number(number) > 1 && { count: Number(number) }) };
}

// The same thing written a little differently: a remark in brackets, spaces and the number do not count.
const same = (text) => (readItem(text).text.replace(/（.*?）|\(.*?\)/g, '') || text).replace(/\s/g, '').toLowerCase();
const known = new Map(TEMPLATES.flatMap(({ groups }) => Object.entries(groups).flatMap(([group, texts]) => texts.map((text) => [same(text), group]))).reverse());
const HINTS = [
  ['待辦', /^(訂(?!書)|買|換(?!洗)|查|辦|問|填(?!充)|申請|預約|確認|聯絡|通知|繳|寄|下載|安排|開通|列印|影印)/],
  ['衣物', /^(?!洗).*(衣|褲|襪|鞋|帽|裙|恤|外套|背心|圍巾|手套|皮帶|領帶)/],
  ['盥洗', /牙|洗[面臉髮衣]|沐浴|毛巾|浴巾|浴帽|防曬|保養|乳液|鬍|衛生棉|棉條|梳子|化妝|卸妝|面膜|護唇|隱形眼鏡|吹風機/],
  ['電子用品', /充電|電源|傳輸線|轉接|延長線|耳機|相機|鏡頭|記憶卡|筆電|平板|手機|電池|網卡|sim/i],
  ['藥品', /藥|ok ?繃|口罩|體溫計|酒精|貼布|防蚊|維他命|維生素/i],
  ['文件', /護照|簽證|駕照|證件|證$|卡$|車票|機票|門票|船票|券$|保單|影本|大頭照|現金|幣/],
];
// Where a typed item most likely belongs. Null when there is nothing to go by.
export const groupFor = (text) => known.get(same(text)) ?? HINTS.find(([, words]) => words.test(text))?.[0] ?? null;

const inGroup = (item, group) => ({ ...item, ...(group && group !== REST && { group }) });
export const typedItem = (line) => { const item = readItem(line); return inGroup(item, groupFor(item.text)); };

// What somebody has written down stays as it is: 護照（爸爸） is not 護照（媽媽）, nor one thing in two groups the same.
export const exactly = ({ text, group = REST }) => `${group}\n${text.replace(/\s/g, '').toLowerCase()}`;
const roughly = ({ text }) => same(text);

// Everything on the chosen lists that is not on this one yet, each thing once. `key` says when two are the same.
export function missing(wanted, list, key = roughly) {
  const there = new Set(list.map(key));
  return wanted.filter((item) => !there.has(key(item)) && there.add(key(item)));
}

export function templateItems(names, trip, today) {
  const { phase } = tripPhase(trip, today);
  const days = Math.min(tripDays(trip).length, 7);
  // Too late for the usual day means today; once the trip has begun there is nothing left to be early for.
  const due = (text) => { const day = addDays(trip.startDate, -AHEAD[text]); return day < today ? today : day; };
  return TEMPLATES.filter(({ name }) => names.includes(name)).flatMap(({ groups }) => Object.entries(groups).flatMap(([group, texts]) => texts.map((text) => ({
    ...inGroup({ text }, group), ...(DAILY.includes(text) && days > 1 && { count: days }), ...(text in AHEAD && phase === 'before' && { due: due(text) }),
  }))));
}

// The list of another trip, to be done all over again.
export const copiedItems = (trip) => (trip.checklist ?? []).map(({ text, group, count }) => ({ text, ...(group && { group }), ...(count && { count }) }));

// How pressing a date is: `late`, `soon` or nothing. After the trip, what belonged before its end no longer matters.
export function pressing({ due }, trip, today) {
  if (!due || (today > trip.endDate && due <= trip.endDate)) return '';
  if (due < today) return 'late';
  return due <= addDays(today, SOON) ? 'soon' : '';
}

// Group by group, the person's own ones before the rest.
export function grouped(items) {
  const own = [...new Set(items.map((item) => item.group ?? REST))].filter((name) => !GROUPS.includes(name));
  return [...GROUPS.slice(0, -1), ...own, REST].map((name) => ({ name, items: items.filter((item) => (item.group ?? REST) === name) })).filter((group) => group.items.length);
}

// The list as it is shown: pressing things first, then group by group, and at the end what was done before `settled` was
// noted. Ticking changes nothing here, so no row moves away from under a finger.
export function arrange(trip, today, settled) {
  const items = trip.checklist ?? [];
  const open = items.filter((item) => !settled.has(item.id));
  const first = open.filter((item) => pressing(item, trip, today)).sort((a, b) => a.due.localeCompare(b.due));
  return {
    groups: [...(first.length ? [{ name: FIRST, items: first }] : []), ...grouped(open.filter((item) => !first.includes(item)))],
    finished: grouped(items.filter((item) => settled.has(item.id))).flatMap((group) => group.items),
  };
}
