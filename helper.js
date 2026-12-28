// What someone says in one sentence, turned into what the app can do: 明天早上九點去清水寺, 午餐花了 350, 附近有什麼好吃的.
// Rules only, worked out on the phone: nothing said here is sent anywhere. No page, no network.
import * as core from './core.js';
import { toClock, toMinutes } from './day.js';

const DIGITS = { 零: 0, 〇: 0, 一: 1, 二: 2, 兩: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
const UNITS = { 十: 10, 百: 100, 千: 1000 };
const HAN = '[零〇一二兩三四五六七八九十百千萬]';
const NUMBER = `(?:\\d[\\d,]*(?:\\.\\d+)?\\s*[百千萬]?\\d*|${HAN}+)`;

// 三百五 is 350, 一千二 is 1,200, 兩萬五 is 25,000, but 三百零五 is 305. NaN for anything else.
export function numberOf(text) {
  const plain = text.replace(/[,\s]/g, '');
  const [, figures, unit = '', more = ''] = plain.match(/^(\d+(?:\.\d+)?)([百千萬])?(\d*)$/) ?? [];
  if (figures) return unit ? Number(figures) * (UNITS[unit] ?? 10000) + (more ? Number(more) * (more.length > 1 ? 1 : (UNITS[unit] ?? 10000) / 10) : 0) : Number(figures);
  if (!new RegExp(`^${HAN}+$`).test(plain)) return NaN;
  // One figure after the other, as in a year or a room: 三五零.
  if (plain.length > 1 && [...plain].every((char) => char in DIGITS)) return Number([...plain].map((char) => DIGITS[char]).join(''));
  let [total, part, digit, last] = [0, 0, null, 1];
  for (const char of plain) {
    if (char in DIGITS) { digit = DIGITS[char]; if (!digit) last = 1; }
    else if (char === '萬') { total = (total + part + (digit ?? 0)) * 10000; [part, digit, last] = [0, null, 10000]; }
    else { part += (digit ?? 1) * UNITS[char]; [digit, last] = [null, UNITS[char]]; }
  }
  return total + part + (digit ?? 0) * (last > 10 ? last / 10 : 1);
}

const PARTS = '凌晨|清晨|一早|早上|上午|中午|下午(?!茶)|傍晚|晚上|半夜|今晚|明早|明晚';
const AT = new RegExp(`(${PARTS})?\\s*(?:的)?(?:(\\d{1,2})[:：](\\d{2})|(${NUMBER})\\s*[點点時](?!心|餐|什|甚|東西|吃的)\\s*(?:(半)|(一刻|三刻)|(${NUMBER})\\s*分?)?)\\s*(?:整|鐘)?`);
// 三點 without a word for the half of the day is in the afternoon: hardly anybody travels at three in the morning.
function timeIn(text) {
  const found = text.match(AT);
  if (!found) return null;
  const [whole, part = '', hours, minutes, spoken, half, quarter, more] = found;
  let hour = Number(hours ?? numberOf(spoken));
  const minute = half ? 30 : quarter ? (quarter[0] === '一' ? 15 : 45) : Number(minutes ?? (more ? numberOf(more) : 0));
  if (!Number.isInteger(hour) || hour > 24 || !Number.isInteger(minute) || minute > 59) return null;
  const early = /凌晨|清晨|早|上午/.test(part) || (!part && /日出/.test(text));
  if (/下午|傍晚|晚/.test(part)) hour = hour < 12 ? hour + 12 : hour;
  else if (/中午/.test(part)) hour = hour < 10 ? hour + 12 : hour;
  else if (!early && !hours && hour >= 1 && hour <= 6) hour += 12;
  if (/晚|半夜/.test(part) && hour === 12) hour = 24;
  return { whole, time: toClock((hour % 24) * 60 + minute) };
}

const LONG = new RegExp(`(?:大概|大約|差不多)?(?:待|停留|停|玩|逛|花|留)?\\s*(?:(半)\\s*個?\\s*(?:小時|鐘頭)|(${NUMBER})\\s*個?\\s*(半)?\\s*(?:小時|鐘頭)\\s*(半)?|(${NUMBER})\\s*分鐘?)(?:左右)?`);
const ALL_DAY = /(?:玩|待|逛|花)(一整天|整天|一天|半天)/;
function stayIn(text) {
  const [day, length] = text.match(ALL_DAY) ?? [];
  if (day) return { whole: day, stay: length === '半天' ? 240 : 480 };
  const [whole, short, hours, half, more, minutes] = text.match(LONG) ?? [];
  if (!whole) return null;
  const stay = Math.round(short ? 30 : hours ? numberOf(hours) * 60 + (half || more ? 30 : 0) : numberOf(minutes));
  return stay >= 1 && stay <= 1440 ? { whole, stay } : null;
}

const NEAR_DAYS = { 昨天: -1, 昨日: -1, 昨晚: -1, 前天: -2, 今天: 0, 今日: 0, 今晚: 0, 明天: 1, 明日: 1, 明早: 1, 明晚: 1, 大後天: 3, 後天: 2 };
const DAY = new RegExp(`(昨天|昨日|昨晚|前天|大後天|今天|今日|今晚|明天|明日|明早|明晚|後天)|第\\s*(${NUMBER})\\s*天|(這個?|下個?)?(?:星期|週|禮拜)([一二三四五六日天])|(\\d{1,2})\\s*[月/]\\s*(\\d{1,2})\\s*[日號]?|(${HAN}{1,3})月(${HAN}{1,3})[日號]|(\\d{1,2}|${HAN}{1,3})\\s*號(?!\\s*(?:出口|入口|線|館|店|門|月台|航廈|公園|車|樓|房|碼頭))`);
// 下週五 is the one in the week after this one, which begins on a Monday; 星期五 alone the next one there is in the trip.
const WEEK = '一二三四五六日';
function weekdayIn(days, week, which, today) {
  if (which.startsWith('下')) {
    const meant = core.addDays(today, 7 - WEEK.indexOf(core.weekday(today)) + WEEK.indexOf(week));
    // At home, long before, it can only be one of the trip's own days.
    return days.includes(meant) ? meant : today < days[0] && days.filter((d) => core.weekday(d) === week).length === 1 ? days.find((d) => core.weekday(d) === week) : undefined;
  }
  return days.find((d) => core.weekday(d) === week && d >= today) ?? days.find((d) => core.weekday(d) === week);
}

// The day that is meant. `outside` when it is not part of the trip; `guessed` when 明天 can only mean the next day of the plan.
function dayIn(text, { trip, date, today }) {
  const found = text.match(DAY);
  if (!found) return null;
  const [whole, word, number, which = '', week, month, day, hanMonth, hanDay, only] = found;
  const days = core.tripDays(trip);
  const two = (n) => String(n).padStart(2, '0');
  if (word) {
    const meant = core.addDays(today, NEAR_DAYS[word]);
    if (days.includes(meant)) return { whole, date: meant };
    // Planning at home, 明天 is the day after the one that is open.
    const next = NEAR_DAYS[word] < 0 ? null : days[days.indexOf(date) + NEAR_DAYS[word]];
    return next ? { whole, date: next, guessed: true } : { whole, outside: true };
  }
  const meant = number ? days[numberOf(number) - 1]
    : week ? weekdayIn(days, week.replace('天', '日'), which, today)
    : only ? days.find((d) => d.endsWith(`-${two(numberOf(only))}`))
    : days.find((d) => d.slice(5) === `${two(month ?? numberOf(hanMonth))}-${two(day ?? numberOf(hanDay))}`);
  return meant ? { whole, date: meant } : { whole, outside: true };
}

const MONEY = [['JPY', '日圓|日幣|日元|円'], ['USD', '美金|美元'], ['EUR', '歐元'], ['GBP', '英鎊'], ['HKD', '港幣|港元'], ['CNY', '人民幣'], ['KRW', '韓元|韓幣|韓圜'], ['THB', '泰銖|銖'], ['SGD', '新加坡幣|新幣|坡幣'], ['VND', '越南盾|越盾|越南幣|越幣'], ['AUD', '澳洲幣|澳幣|澳元'], ['CHF', '瑞士法郎|瑞郎|法郎'], ['TWD', '新台幣|台幣']];
const COIN = MONEY.map(([, words]) => words).join('|');
const AMOUNT = new RegExp(`(${NUMBER})\\s*(?:(${COIN})|元|塊錢?|圓|盾|\\$)?`, 'g');
const PAID = /花了|花費|花掉|付了|付|刷了|刷卡|買了|繳了|總共|一共|共|結帳/;
const ASKS = /多少|幾[塊元]|[嗎呢？?]/;
// What it is for, by the words around it.
const SPENT_ON = [['交通', /加值|儲值|計程車|小黃|地鐵|捷運|公車|巴士|火車|高鐵|新幹線|電車|機票|船票|渡輪|加油|停車|租車|uber|車票|車資|交通/i], ['住宿', /飯店|旅館|民宿|住宿|房費|房錢|青旅/],
  ['門票', /門票|入場|參觀|體驗|票/], ['餐飲', /[早午晚正]餐|宵夜|消夜|早午餐|吃|喝|飲料|咖啡|[拉烏]麵|麵|飯|壽司|點心|甜點|蛋糕|小吃|便當|啤酒|酒|茶|冰|水/], ['購物', /買|伴手禮|藥妝|衣服|鞋|紀念品|禮物|超商|便利商店|超市|購物/]];
const PAID_BY = [['信用卡', /刷卡|信用卡|刷了/], ['電子支付', /line ?pay|街口|apple ?pay|google ?pay|悠遊付|paypay|支付/i], ['交通卡', /悠遊卡|一卡通|西瓜卡|suica|icoca|pasmo|交通卡/i], ['現金', /現金|付現/]];
// AB1234, 房號 502 and 電話 0912… are figures, but no money.
const NUMBERED = /[A-Za-z#\-]\s*\d+$|(?:代號|編號|號碼|房號|密碼|電話|手機|班次|車次)[^，,。]*$/;
const PAYING = '信用卡|現金|付現|line ?pay|街口|apple ?pay|google ?pay|悠遊付|paypay|悠遊卡|一卡通|西瓜卡|suica|icoca|pasmo';
const first = (list, text) => list.find(([, test]) => test.test(text))?.[0];

const ITEM = `\\D{1,10}${NUMBER}\\s*(?:${COIN}|元|塊錢?|圓)?`;
function spending(text, about, country) {
  if (ASKS.test(text)) return null;
  const all = [...text.matchAll(AMOUNT)].map(([whole, number, coin]) => ({ whole, amount: numberOf(number), coin, sure: coin || /[元塊圓盾$]/.test(whole) })).filter(({ amount }) => amount > 0);
  const paid = PAID.test(text);
  // 地鐵 220 says no more than that, but what would the figure at its end be otherwise?
  const bare = text.replace(new RegExp(`用?(?:${PAYING})|刷卡`, 'gi'), '').trim();
  const last = !about.at && first(SPENT_ON, text) && !NUMBERED.test(bare) && !ADDING.test(text) ? all.filter(({ whole, amount }) => amount >= 10 && bare.endsWith(whole.trim())).at(-1) : null;
  const best = all.find(({ sure }) => sure) ?? (paid ? all.at(-1) : last ?? null);
  if (!best) return null;
  // 零食200跟飲料150 is 350, and the note keeps what it is made of. 2人共2400 is not.
  const several = all.length > 1 && all.every(({ amount }) => amount >= 10) && !/共|總|[x×*]/.test(text) && new RegExp(`^${ITEM}(?:(?:跟|和|加|還有|[、，,\\s])+${ITEM})+$`).test(text.replace(about.day?.whole ?? '\0', '')) && new Set(all.map(({ coin }) => coin)).size === 1;
  if (several) best.amount = all.reduce((sum, { amount }) => sum + amount, 0);
  // 伴手禮花三千五: that 花 is no flower.
  const rest = (several ? text : text.replace(`花${best.whole}`, ' ').replace(best.whole, ' ')).replace(about.day?.whole ?? '\0', ' ').replace(/[吃喝]了|剛剛|剛才|記(?:一筆|帳)/g, ' ').replace(new RegExp(PAID.source, 'g'), ' ').replace(new RegExp(`用?(?:${PAYING})`, 'gi'), ' ');
  // In Vietnam 盾 are dong; in Indonesia they are rupiah, which nobody here can count in.
  const dong = country === 'VN' && best.whole.endsWith('盾') ? 'VND' : undefined;
  return { do: 'spend', amount: best.amount, currency: MONEY.find(([, words]) => new RegExp(words).test(best.coin ?? '\0'))?.[0] ?? dong, category: first(SPENT_ON, text) ?? '其他', ...(/加值|儲值/.test(text) ? { note: '交通卡加值' } : { method: first(PAID_BY, text), note: tidy(rest) }), ...about.when };
}

const MEALS = /早午餐|[早午晚]餐|宵夜|消夜|下午茶/;
// 拉麵 is a kind of food; 一蘭拉麵 is a shop.
const FOODS = '牛肉湯|虱目魚粥?|擔仔麵|鍋燒意麵|鍋燒麵|肉燥飯|火雞肉飯|雞肉飯|控肉飯|肉粽|肉圓|碗粿|蚵仔煎|蚵仔麵線|麵線|米糕|豆花|鹽酥雞|鹹酥雞|雞排|蔥油餅|胡椒餅|羊肉爐|薑母鴨|海鮮粥|肉骨茶|鐵板燒|大阪燒|御好燒|章魚燒|文字燒|可麗餅|鯛魚燒|河粉|春捲|綠咖哩|打拋豬|熱炒|早午茶|港式飲茶|拉麵|烏龍麵|蕎麥麵|沾麵|牛肉麵|麵食|壽司|生魚片|海鮮|燒肉|燒烤|烤肉|串燒|居酒屋|火鍋|涮涮鍋|壽喜燒|鰻魚飯|炸豬排|天婦羅|咖哩|丼飯|牛排|漢堡|披薩|義大利麵|韓式料理|泰式料理|日式料理|中式料理|印度料理|義式料理|法式料理|早午餐|小籠包|水餃|餃子|臭豆腐|滷肉飯|夜市|小吃|甜點|蛋糕|冰淇淋|冰品|剉冰|麵包|咖啡廳?|咖啡店|手搖飲?|珍珠奶茶|飲料|抹茶|素食|便當|早餐店?|海產';
const HUNGRY = /好吃|美食|餐廳|吃(?:什麼|甚麼|啥|飯|東西|的)|(?:哪裡|哪邊|去哪)(?:可以)?吃|肚子餓|餓了|吃點|小吃|踩雷/;
const EATING = /(?:吃|用)?(?:早午餐|[早午晚]餐|宵夜|消夜|下午茶)|吃飯|吃東西/;
const SEEK = /附近|旁邊|周邊|周圍|隔壁|有.{1,8}[嗎？?]|推薦|哪裡|哪邊|哪有|有沒有|有什麼|找|想吃|想喝|要吃|要喝|吃什麼|好吃/;
function eating(text, about, known) {
  // 早餐吃虱目魚粥 is about the porridge.
  const foods = text.match(new RegExp(FOODS, 'g')) ?? [];
  const want = foods.find((food) => !MEALS.test(food)) ?? foods[0];
  const named = tidy(about.rest.replace(EATING, '')).replace(/^(?:飯|東西)$/, '');
  const shop = about.rest.replace(/[吃喝](?:酒|飯|咖啡|茶|點?東西)$/, ''); // 居酒屋喝酒
  const generic = HUNGRY.test(text) || (want && (shop === want || (known && /[吃喝]/.test(text)) || (MEALS.test(text) && !about.at && !about.day))) || (EATING.test(text) && !named) || (want && (SEEK.test(text) || about.rest === want)) || (MEALS.test(text) && (SEEK.test(text) || tidy(about.rest.replace(MEALS, '')) === ''));
  if (!generic) return null;
  // 晚上六點吃一蘭拉麵 and 七點到先斗町吃飯 are plans, not questions.
  if ((about.at || about.day) && !known && !SEEK.test(text.replace(EATING, '')) && named && shop !== want && !new RegExp(`^(?:${FOODS})$`).test(named)) return null;
  const special = !want || /^(?:小吃|夜市)$/.test(want) ? text.match(/想[吃喝]([^，,。的]{2,12})/)?.[1] : '';
  return { do: 'food', want: want ?? (special && !HUNGRY.test(special) ? tidy(special) : ''), near: known?.id ?? null, ...about.when, ...(about.at && { time: about.at.time }) };
}

const HIDDEN = /冷門|隱藏|私房|秘境|祕境|少人|人少|不(?:要)?(?:太)?多人|在地人|沒什麼人/;
const SIGHTS = /景點|好玩|好逛|去哪(?:裡|邊)?(?:玩|逛|走走?|參觀)|哪裡(?:可以|好)?(?:玩|逛|拍照)|必去|必玩|玩什麼|私房|秘境|祕境|(?:推薦|有什麼|有哪些|哪些)(?:的)?地方/;
const RAIN = /下雨|雨天|雨備|室內/;

// Which stop is named, by all of its name or by the part outside or inside its brackets: 金閣寺（鹿苑寺）.
const namesOf = ({ name }) => [name, ...name.split(/[（()）\s]+/)].map((part) => part.trim()).filter((part) => part.length > 1);
function stopIn(text, trip) {
  const all = [...trip.stops, ...(trip.ideas ?? [])].flatMap((stop) => namesOf(stop).map((name) => ({ stop, name }))).filter(({ name }) => text.includes(name));
  return all.sort((a, b) => b.name.length - a.name.length)[0] ?? null;
}

// Names that begin or end like something one says around a name: 住吉大社 is nowhere to stay, 會安 is a town.
const PROPER = '(?!住宿|先斗町|先嗇宮|再發|會安|會津|會稽|會昌|加賀|加茂|加拿大|加州|加德滿都|加勒比|住吉|住友|走馬瀨|玩具|看守|看見|排雲|來義|來吉|來來|回向|回音|到津|放山|要塞|坐漁|加里|泡泡|泡菜|買賣|在欉|也門|我家|我們的|想念|就是)';
const FILLER = new RegExp(`^(?:${PROPER}(?:那|嗯|呃|欸|喂|請|麻煩|幫我?|可以|可不可以|能不能|我們?|想要?|要|會|打算|準備|出發(?=去|到|前往|往)|改成(?=去|到)|先|再|然後|接著|還要|也|就|把|在|於|是|的|去|到|前往|來|回|加入|加上?|新增|排進?|安排|放|逛逛?|參觀|看看?|玩|走走?|爬|泡|搭乘?|坐|住進?|入住|吃|喝|買|一個|一下|check ?in(?=\\s*\\S)|，|,|、|\\s))+`, 'i');
const ENDING = /(?:好不好|可以嗎|好嗎|好了|一下|起來|的?行程裡?|到?行程|裡面?|這裡|那裡|玩|吧|喔|哦|噢|啊|呀|啦|嗎|呢|了|的|在|。|，|,|！|!|？|\?|\s)+$/;
// What one does there, and how one gets there, are not part of its name.
const DOING = /(?:拍照|打卡|參拜|散步|散散步|休息|走走|逛逛|看看|買東西|吃東西|吃飯|(?:吃|用)(?:早午餐|[早午晚]餐|宵夜|消夜|下午茶)|(?:加|放|排|移|安排)[到在進])$/;
const BY = /(?:搭乘?|坐|騎|開|轉乘?)(?:電車|公車|巴士|客運|地鐵|捷運|火車|高鐵|新幹線|計程車|小黃|渡輪|船|纜車|腳踏車|單車|機車|飛機|車)(?=(?:去|到|前往|回).)/;
// 去逛逛吧 ends in a word that says nothing, 酒吧 does not.
const BAR = /(?:酒|網|咖啡|沙拉|壽司|鐵板)$/;
const ended = (text) => text.replace(ENDING, (tail, at) => (tail[0] === '吧' && BAR.test(text.slice(0, at)) ? '吧' : ''));
const tidy = (text) => { let [now, was] = [text.trim(), null]; while (now !== was) { was = now; now = ended(now.replace(FILLER, '')).trim(); } return now.replace(/\s+/g, ' '); };
const NIGHTS = /住\s*(?:[一兩二三四五六七]|\d)\s*[晚夜]/;
const PLACES = '廁所|洗手間|化妝室|便利商店|超商|藥局|藥妝店?|捷運站|地鐵站|公車站|火車站|電車站|派出所|服務台|提款機|ATM|停車場|加油站|醫院|診所|警察局|郵局|換錢|換匯|超市|置物櫃|寄物|充電站';
// 加一個景點清水寺 names a place, whatever else it sounds like.
const ADDING = /^(?:請|麻煩|幫我?|我們?|想|要|再|先)*(?:加入|加上?|新增|排進?|安排|收藏)(?:一個|個|一站)?(?:景點|地點|地方|行程|餐廳|店家?)?[:：]?\s*(?=.{2,})/;
const KIND = [['餐飲', /吃|喝|早餐|午餐|晚餐|餐廳|咖啡/], ['住宿', /入住|住進|住在|[去要想晚]住(?!吉|友)|住.[晚夜]|飯店|旅館|民宿|check ?in/i], ['交通', /搭|坐車|轉車|機場|車站|飛機|班機|航班/], ['購物', /買|逛街|購物|百貨|outlet/i]];

// 動物園看熊貓 is a place and what one does there. Not 道頓堀看板.
const DOES = /^(.{2,}?)((?:看(?!守|板|[台臺])|吃|喝|搭|坐(?!漁)|買(?!賣)|拍(?!賣)|泡(?!菜|泡))[^看吃喝搭坐買拍]{1,12})$/;
// Who comes along is no part of a place.
const WITH = /(?:跟|和|與|帶|陪)(?:我?(?:男朋友|女朋友|朋友|家人|爸媽|爸爸|媽媽|老公|老婆|男友|女友|小孩|孩子|同學|同事|大家))+們?(?:一起)?(?=去|到|吃|喝|逛|看|玩|一起)/g;
const plainly = (said) => said.normalize('NFKC').replace(/点/g, '點').replace(/两/g, '兩').replace(/万/g, '萬').replace(/[。.!！]+$/, '').replace(/(\d),(?=\d{3}(?!\d))/g, '$1')
  // 待久一點 and 早一點 are no time of the day.
  .replace(/([久早晚多快慢近])一點(?![半鐘零〇\d一二三四五六七八九十])/g, '$1些').trim();

// `{ do, … }`: what is meant, and what it takes to do it. `date` is the day that is open, `today` the one on the calendar.
export function understand(said, context) {
  const text = plainly(said);
  const pieces = piecesOf(text, context);
  if (pieces.length > 1) {
    const stops = [];
    let on = '';
    for (const piece of pieces) {
      // What has no day of its own is on the day of the one before.
      const day = dayIn(piece, context)?.whole;
      const { again, ...one } = read(`${day ? '' : on}${stops.length && SPOT.test(piece) ? '去' : ''}${piece}`, context);
      on = day ?? on;
      if (one.do === 'stop' && !(stops.length && REMARK.test(piece))) stops.push(...listed(one));
      // 中午吃拉麵 between two sights has no shop yet, and so no place on the map.
      else if (one.do === 'food' && stops.length && one.near === null) stops.push({ do: 'stop', name: one.want ? `吃${one.want}` : '吃飯', kind: '餐飲', nowhere: true, ...(one.date && { date: one.date }), ...(one.outside && { outside: one.outside }), ...(one.time && { time: one.time }) });
      // One that is planned already moves there, or stays.
      else if (again) { const { do: what, ...more } = one; stops.push({ do: 'stop', name: again, ...more, ...(what === 'when' && { there: true }) }); }
      // What else is said about a place goes into its note: 記得帶傘.
      else if (stops.length && (REMARK.test(piece) || ['ask', 'pack', 'day', 'weather', 'nothing'].includes(one.do))) Object.assign(stops.at(-1), { note: [stops.at(-1).note, piece].filter(Boolean).join('，').slice(0, 300) });
      else { stops.length = 0; break; }
    }
    if (stops.length) return stops.length > 1 ? { do: 'stops', stops } : stops[0];
  }
  const one = read(text, context);
  // Two things of different kinds: one after the other, so that none is lost.
  if (pieces.length > 1 && ['ask', 'remove', 'move', 'done', 'pack', 'plan', 'budget', 'when', 'stop'].includes(one.do) && pieces.some((piece) => read(piece, context).do !== 'ask')) return { do: 'each', pieces };
  if (one.do !== 'stop') return one;
  const stops = listed(one);
  return stops.length > 1 ? { do: 'stops', stops } : one;
}

const REMIND = /^(?:請|麻煩|幫我)*(?:提醒|記得|別忘|不要忘)/;
// What is said about a place, and what is a place without a word before it.
const REMARK = /^(?:人|很|比較|不|可能|可以|聽說|因為|好像|順便(?!去|到)|別|記得)|很多|早點/;
const SPOT = /^[^\s\d去到吃喝看買逛]{1,10}(?:寺|神社|大社|神宮|宮|公園|博物館|美術館|水族館|動物園|樂園|車站|塔|城|山|市場|商圈|老街|街|橋|湖|島|瀑布|夜市|溫泉|海灘|教堂|百貨|町)$/;

// 清水寺、金閣寺跟嵐山 are three, 和平公園 and 昭和新山 are one each.
function listed(stop) {
  const names = stop.name.split(/\s*(?:、|跟|與|還有|以及)\s*/).flatMap((name) => { const [, one, other] = name.match(/^(.{1,}[^昭大平永溫祥中])和(?!平|歌山|服|食|菓|風|樂|牛|室|紙)(.{2,})$/) ?? []; return one?.length > 1 ? [one, other] : [name]; });
  if (names.length < 2 || names.some((name) => name.trim().length < 2)) return [stop];
  const { time, stay, note, ...more } = stop;
  return names.map((name, i) => ({ ...more, name: name.trim(), ...(!i && { ...(time && { time }), ...(stay && { stay }), ...(note && { note }) }) }));
}

// 第一天早上去清水寺，然後去祇園: cut where another plan may begin. A piece that only says when belongs to its neighbour.
function piecesOf(text, context) {
  if (REMIND.test(text)) return [text]; // with the time that is in it
  const cut = text.replace(/\s*[，,；;]?\s*(?:然後|接著|之後(?!再排)|最後)(?:再|就)?(?=.{2,})/g, '\n').replace(/(?:再|順便)(?:去|到)(?=.{2,})/g, '\n去').replace(new RegExp(`、(?=(?:${PARTS})?\\s*(?:\\d{1,2}:\\d{2}|${NUMBER}\\s*[點時]))`, 'g'), '\n').replace(/([^\s\-~到至])\s+(?=\d{1,2}:\d{2}\s*\S)/g, '$1\n').replace(/[，,；;]/g, '\n').replace(new RegExp(`(?:${PARTS})`, 'g'), '\n$&').split('\n').map((piece) => piece.trim()).filter(Boolean);
  const pieces = [];
  let waiting = '';
  for (const piece of cut) {
    const whole = `${waiting}${piece}`;
    const day = dayIn(whole, context);
    const free = whole.replace(day?.whole ?? '\0', ' ');
    const said = tidy(free.replace(timeIn(free)?.whole ?? '\0', ' ').replace(stayIn(free)?.whole ?? '\0', ' ').replace(new RegExp(PARTS, 'g'), ' ').replace(/^\s*(?:到|至|~|-)/, ' '));
    if (said) { pieces.push(whole); waiting = ''; } else waiting = whole;
  }
  if (waiting) { if (pieces.length) pieces[pieces.length - 1] += waiting; else pieces.push(waiting); }
  return pieces;
}

function read(said, { trip, date, today }) {
  const text = said.replace(WITH, '');
  if (!text) return { do: 'nothing' };
  const day = dayIn(text, { trip, date, today });
  // 明晚 says which half of the day it is as well.
  const free = text.replace(day?.whole ?? '\0', /晚$/.test(day?.whole ?? '') ? ' 晚上' : /明早$/.test(day?.whole ?? '') ? ' 早上' : ' ');
  const at = timeIn(free);
  const after = at ? free.replace(at.whole, ' ') : free;
  // 九點到十一點 is two hours from nine.
  const until = at ? timeIn(after.match(/^\s*(?:到|至|~|-)(.*)$/)?.[1] ?? '') : null;
  const long = until ? toMinutes(until.time) - toMinutes(at.time) : 0;
  const later = long > 0 ? after.replace(/^\s*(?:到|至|~|-)/, ' ').replace(until.whole, ' ') : after;
  const stay = long > 0 ? { whole: '\0', stay: long } : stayIn(later);
  const rest = tidy(later.replace(stay?.whole ?? '\0', ' ').replace(new RegExp(PARTS, 'g'), ' ').replace(BY, ' ').replace(NIGHTS, ' '));
  const when = day ? (day.outside ? { outside: day.whole.trim() } : { date: day.date, ...(day.guessed && { guessed: true }) }) : {};
  const about = { day, at, stay, rest, when };
  const known = stopIn(text, trip);
  const has = (...tests) => tests.every((test) => test.test(text));

  // Help first: nobody in need of it should be sent to a search engine.
  if (has(/救護車|報警|叫警察|警察(?:局)?電話|緊急|消防|火警|失火|急救|受傷|被偷|被搶/)) return { do: 'sos' };
  if (/^(?:你好|您好|哈囉|嗨|hi|hello|早安|午安|晚安|謝謝|感謝|幫助|說明|help)(?:你|您|啊|喔|了)*$|你(?:會|可以|能)(?:做|幫我做)?(?:什麼|甚麼|啥)|^怎麼用|可以(?:說|問|做)什麼/i.test(text)) return { do: 'help' };
  const coins = [...text.matchAll(new RegExp(COIN, 'g'))].map(([word]) => MONEY.find(([, words]) => new RegExp(words).test(word))[0]);
  const [, figure] = text.match(new RegExp(`(${NUMBER})\\s*(?:${COIN})`)) ?? [];
  if (figure && !PAID.test(text) && has(/換算|多少|等於|匯率|換成/)) return { do: 'convert', amount: numberOf(figure), from: coins[0], to: coins.find((coin) => coin !== coins[0]) };
  if (has(/匯率/)) return { do: 'convert', amount: 1, from: coins.find((coin) => coin !== 'TWD') };
  const [, plan] = text.match(new RegExp(`(?:總?預算)(?:改成|改為|改到|設成|設為|設定|調成|是|為|[:：]|\\s)*(${NUMBER})`)) ?? [];
  if (plan && !/多少|剩|還有|花/.test(text) && numberOf(plan) >= 100) return { do: 'budget', amount: numberOf(plan) };
  // 門票多少錢 is a question about the world, not about this trip.
  if (has(/預算|花|用了|剩.*錢|錢.*剩|^(?:現在|目前|這趟|一共|總共)*多少錢$/, /多少|剩|還有|幾/)) return { do: 'left', ...when };
  const spent = spending(text, about, trip.place?.country);
  if (spent) return spent;
  if (has(/還有幾天|倒數|幾天後?出發|什麼時候出發|哪天出發/)) return { do: 'countdown' };
  // 飯店 without a name is the one of this trip.
  const inns = !known && /飯店|旅館|民宿|住的地方/.test(text) ? [...trip.stops, ...(trip.ideas ?? [])].filter((stop) => stop.kind === '住宿' || /飯店|旅館|民宿|hotel|hostel|inn\b/i.test(stop.name)) : [];
  const inn = inns.find((stop) => stop.date === date) ?? inns[0];
  if (inn && has(/^(?:我們?|想|要|帶)*回(?:去)?(?:飯店|旅館|民宿|住的地方)$|(?:飯店|旅館|民宿|住的地方).{0,2}(?:在哪|怎麼[去走]|地址)|帶我回/)) return { do: 'way', to: inn.id, name: inn.name };
  if (has(/帶我[去回到]|導航|怎麼[去走過到]|怎樣去|路線/) || (known && has(/在哪|地址|位置/))) {
    // 從飯店到機場怎麼走 is about the second of them.
    const [, goal] = rest.match(/從.+?(?:到|去)(.{2,})/) ?? [];
    const there = goal ? stopIn(goal, trip) : known;
    const to = tidy((goal ?? rest).replace(/帶我[去回到]|導航到?|怎麼(?:去|走|過去|到)|怎樣去|路線/g, ' '));
    return { do: 'way', to: there?.stop.id ?? null, name: there ? there.stop.name : /下一站|^$/.test(to) ? '' : to };
  }
  if (known && has(/要多久|多遠|多長時間/)) {
    const last = stopIn(text.split(/到|去/).slice(1).join(' '), trip) ?? known;
    return { do: 'way', to: last.stop.id, name: last.stop.name };
  }
  if (known && has(/幾點|什麼時候|何時/) && !/開門|關門|營業|休息|打烊|公休|有開/.test(text)) return { do: 'when', stop: known.stop.id };
  const adding = ADDING.test(text) && !ASKS.test(text) && !/推薦|附近|熱門|行程$/.test(text);
  const [around] = text.match(new RegExp(PLACES, 'i')) ?? [];
  if (around && has(/哪|附近|最近|找|有沒有/)) return { do: 'around', what: around };
  if (has(/(?:排|規劃|安排|計畫)(?:一下|出)?(?:我?的|這趟|這幾天|整趟|整個)?.*行程|(?:規劃|計畫)(?:一下)?(?:第.{1,3}天|[這今明後]天|整趟|旅程|旅行)?$/) && !at) return { do: 'plan' };
  // 我還沒到清水寺 and 不要刪掉清水寺 say the opposite.
  const not = /還沒|還沒有|沒有?到|尚未|快到|(?:不要|別|不用|先不)(?:把.{1,20})?(?:刪|取消|改|移|換|延|挪)/.test(text);
  if (known && !not && has(/刪掉|刪除|取消|不去|不要了|不想去/)) return { do: 'remove', stop: known.stop.id };
  // 延後一小時, 提早半小時, 多待二十分, 待兩小時: of a stop that is there.
  if (known && !not && stay && !at && !day) {
    const [, way] = text.match(/(延後|往後|推遲|延|晚(?!上|餐)|提早|提前|往前|早(?!上|餐))/) ?? [];
    if (way) {
      const minute = known.stop.time ? toMinutes(known.stop.time) + (/^[提早往]/.test(way) && way !== '往後' ? -stay.stay : stay.stay) : -1;
      return minute >= 0 && minute < 1440 ? { do: 'move', stop: known.stop.id, time: toClock(minute) } : { do: 'when', stop: known.stop.id };
    }
    const [, more] = text.match(/(多|少)待/) ?? [];
    const total = more ? (known.stop.stay ?? 0) + (more === '多' ? stay.stay : -stay.stay) : stay.stay;
    if (!more || known.stop.stay) return total >= 5 && total <= 1440 ? { do: 'move', stop: known.stop.id, stay: total } : { do: 'ask' };
    return { do: 'ask' };
  }
  if (known && !not && (day || at) && has(/改|移|換|延|挪|提前|排到/)) return { do: 'move', stop: known.stop.id, ...when, ...(at && { time: at.time }) };
  if (known && !not && known.stop.date && !day && !at && !ASKS.test(text) && has(/到了|已經到|抵達|到.+了$|[逛看玩吃走]完|去過/)) return { do: 'done', stop: known.stop.id };
  if (has(/下一站|接下來|等一下(?:要)?去|再來(?:要)?去|現在要去/)) return { do: 'next' };
  if (has(/清單$|還有什麼沒帶|(?:要|該)帶什麼|訂位(?:資料|紀錄)?$|我的(?:航班|訂位|機票)/) && !at) return { do: 'open', tab: 'ready' };
  if (has(/分帳|拆帳|誰.*(?:沒付|欠)|欠.*多少|(?:花費|消費)(?:明細|紀錄)/)) return { do: 'open', tab: 'budget' };
  if (!at && !day && has(/^(?:請|幫我|我要|我想|要|把)*(?:分享|匯出|備份|下載|存成|做成|列印)|傳給|pdf$|旅程(?:的)?(?:名稱|名字|日期)/i)) return { do: 'menu' };
  if (has(/帶.{0,2}傘.{0,2}(?:嗎|[?？])|(?:要不要|需不需要|需要)帶/)) return { do: 'weather', ...when };
  if (has(/提醒|記得|記一下|記下|別忘|不要忘|行李|待辦|(?:要|得)帶|^帶(?!我|路|去)[^去到]{1,12}$|^(?:要|得)買[^去到]{1,12}$/) && !/[嗎?？]$/.test(text) && (!at || REMIND.test(text))) {
// 買伴手禮 stays as it is: here the verb belongs to it.
    const thing = ended(text.replace(/.*?(?:提醒我?|記得|記一?下|別忘了?|不要忘(?:了|記)?|行李(?:裡|箱)?|清單|待辦|(?=(?:要|得)帶))/, ' ').replace(/^\s*(?:要|得|加上?|放|裡|，|,|\s)*(?:帶|(?=.))/, ' ')).trim();
    if (thing) return { do: 'pack', text: thing.replace(new RegExp(`${HAN}+(?=[件雙個條包瓶盒張支本副套組])`), (n) => ` ${numberOf(n)}`).trim() };
  }
  // Whether one that is planned is worth it, nobody here can tell.
  if (known && has(/好玩嗎|好看嗎|好吃嗎|值得|有什麼(?:好看|好玩|特色|特別)/) && !/附近|旁邊|周邊/.test(text)) return { do: 'ask' };
  if (!adding && (has(SIGHTS) || (HIDDEN.test(text) && !HUNGRY.test(text)) || (RAIN.test(text) && /去哪|哪裡|地方|怎麼辦/.test(text)))) {
    return { do: 'sights', look: HIDDEN.test(text) ? 'hidden' : /附近|順路|近一點|離.+近/.test(text) ? 'near' : 'popular', want: RAIN.test(text) ? '室內、下雨也能去' : '', near: known?.stop.id ?? null, ...when };
  }
  if (has(/天氣|下雨|氣溫|溫度|幾度|冷嗎|熱嗎|會冷|會熱|冷不冷|熱不熱|要帶傘|外套.*(?:嗎|[?？])|穿什麼/)) return { do: 'weather', ...when };
  const food = adding ? null : eating(text, about, known?.stop);
  if (food) return food;
  const later2 = /收藏|先存|存起來|之後再排|還不確定/.test(text);
  // 附近有星巴克嗎: the map knows what this app does not.
  const [, thing] = text.match(/附近(?:有沒有|哪裡有|有)(.{2,10}?)(?:嗎|呢|[?？])*$/) ?? [];
  if (thing && !/什麼|哪些|地方/.test(thing)) return { do: 'around', what: thing };
  if (!later2 && !at && !/移|改|換|挪/.test(text) && ((has(/行程|計畫|安排(?!.*(?:去|到|逛|吃|住))|(?:要|會)?去哪(?:裡|邊|些)?|要做什麼|幹嘛/) && (known === null || /什麼|哪/.test(text))) || (day && !known && has(/有什麼/)))) return { do: 'day', ...when };
  const all = tidy((adding ? rest.replace(/^(?:景點|地點|地方|行程|餐廳|店家?)[:：]?\s*/, '') : rest).replace(/先?收藏(?:起來)?|先?存起來|之後再排|還不確定/g, ' ').trim().replace(DOING, ''));
  const [, place, doing] = all.match(DOES) ?? [];
  const name = (place ? tidy(place) : all).slice(0, 100);
  // Two plans in one sentence are not one stop, and 提早半小時 is about one there is already.
  const several = Boolean(timeIn(later)) || (later.match(new RegExp(PARTS, 'g')) ?? []).length > (at ? 0 : 1);
  if (several || (stay && /提[早前]|延後|多待|少待/.test(text)) || /哪[裡邊個些]|什麼|怎麼|[久早晚多快慢]些|(?:星期|禮拜|週)幾|幾[點號月天]|[吃喝逛看玩買走]完|清空|全部|對調/.test(text) || /[,;]|然後|接著|行程|[移搬]到|^(?:東西|票|飯|地方|那邊)$/.test(name)) return { do: 'ask' };
  if (known && namesOf(known.stop).includes(text)) return { do: 'when', stop: known.stop.id, again: text };
  // A plan needs a name, and something that says it is one.
  const planned = later2 || adding || day || at || stay || new RegExp(`^(?:${PARTS}|請|麻煩|幫我?|我們?|想|要|先|再|然後|\\s)*(?:去|到|回|加|新增|排|安排|逛|參觀|爬|泡|搭|住|看|吃|喝)`).test(text);
  if (name.length < 2 || !planned || ASKS.test(text) || name.length > 30) return { do: 'ask' };
  // 回飯店 is back to the one of this trip.
  if (inn && /^(?:飯店|旅館|民宿|住的地方)$/.test(name)) return { do: 'stop', name: inn.name, like: inn.id, ...when, ...(at && { time: at.time }), ...(stay && { stay: stay.stay }), kind: '住宿' };
  // One that is there already is moved, rather than planned a second time without a word.
  if (known && !adding && !later2 && !day?.outside && namesOf(known.stop).includes(name)) {
    const moved = (at && at.time !== known.stop.time) || (day && day.date !== known.stop.date);
    return moved || stay ? { do: 'move', stop: known.stop.id, ...when, ...(at && { time: at.time }), ...(stay && { stay: stay.stay }), again: name } : { do: 'when', stop: known.stop.id, again: name };
  }
  return { do: 'stop', name, ...(doing && { note: doing }), ...(later2 ? { date: '' } : when), ...(at && { time: at.time }), ...(stay && { stay: stay.stay }), kind: first(KIND, text.replace(BY, ' ')) ?? '景點' };
}

// Four things one could say here, from what this trip has, or `more` of them.
export function examples(trip, date, more = false) {
  const stops = trip.stops.filter((s) => s.date === date);
  const spot = namesOf(stops.find((s) => s.lat !== null) ?? stops[0] ?? { name: '' }).at(-1);
  const several = core.tripDays(trip).length > 1;
  return [`${several ? '第二天' : ''}早上九點去${trip.place?.name ?? ''}車站`, spot ? `${spot}附近有什麼好吃的` : '附近有什麼好吃的', '推薦冷門景點', '午餐花了 350',
    ...(more ? [spot ? `${spot}延後一小時` : '還有幾天出發', '早上去車站，然後去老街，最後去夜市', '還剩多少預算', '100 美金是多少台幣', '提醒我帶雨傘', '緊急電話'] : [])];
}
