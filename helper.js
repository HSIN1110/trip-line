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
function stayIn(text) {
  const [whole, short, hours, half, more, minutes] = text.match(LONG) ?? [];
  if (!whole) return null;
  const stay = Math.round(short ? 30 : hours ? numberOf(hours) * 60 + (half || more ? 30 : 0) : numberOf(minutes));
  return stay >= 1 && stay <= 1440 ? { whole, stay } : null;
}

const NEAR_DAYS = { 今天: 0, 今日: 0, 今晚: 0, 明天: 1, 明日: 1, 明早: 1, 明晚: 1, 大後天: 3, 後天: 2 };
const DAY = new RegExp(`(大後天|今天|今日|今晚|明天|明日|明早|明晚|後天)|第\\s*(${NUMBER})\\s*天|(這個?|下個?)?(?:星期|週|禮拜)([一二三四五六日天])|(\\d{1,2})\\s*[月/]\\s*(\\d{1,2})\\s*[日號]?|(${HAN}{1,3})月(${HAN}{1,3})[日號]|(\\d{1,2}|${HAN}{1,3})\\s*號(?!\\s*(?:出口|入口|線|館|店|門|月台|航廈|公園|車|樓|房|碼頭))`);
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
    const next = days[days.indexOf(date) + NEAR_DAYS[word]];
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
const SPENT_ON = [['交通', /計程車|小黃|地鐵|捷運|公車|巴士|火車|高鐵|新幹線|電車|機票|船票|渡輪|加油|停車|租車|uber|車票|車資|交通/i], ['住宿', /飯店|旅館|民宿|住宿|房費|房錢|青旅/],
  ['門票', /門票|入場|參觀|體驗|票/], ['餐飲', /[早午晚正]餐|宵夜|消夜|早午餐|吃|喝|飲料|咖啡|[拉烏]麵|麵|飯|壽司|點心|甜點|蛋糕|小吃|便當|啤酒|酒|茶|冰|水/], ['購物', /買|伴手禮|藥妝|衣服|鞋|紀念品|禮物|超商|便利商店|超市|購物/]];
const PAID_BY = [['信用卡', /刷卡|信用卡|刷了/], ['電子支付', /line ?pay|街口|apple ?pay|google ?pay|悠遊付|paypay|支付/i], ['交通卡', /悠遊卡|一卡通|西瓜卡|suica|icoca|pasmo|交通卡/i], ['現金', /現金|付現/]];
// AB1234, 房號 502 and 電話 0912… are figures, but no money.
const NUMBERED = /[A-Za-z#\-]\s*\d+$|(?:代號|編號|號碼|房號|密碼|電話|手機|班次|車次)[^，,。]*$/;
const PAYING = '信用卡|現金|付現|line ?pay|街口|apple ?pay|google ?pay|悠遊付|paypay|悠遊卡|一卡通|西瓜卡|suica|icoca|pasmo';
const first = (list, text) => list.find(([, test]) => test.test(text))?.[0];

function spending(text, about, country) {
  if (ASKS.test(text)) return null;
  const all = [...text.matchAll(AMOUNT)].map(([whole, number, coin]) => ({ whole, amount: numberOf(number), coin, sure: coin || /[元塊圓盾$]/.test(whole) })).filter(({ amount }) => amount > 0);
  const paid = PAID.test(text);
  // 地鐵 220 says no more than that, but what would the figure at its end be otherwise?
  const bare = text.replace(new RegExp(`用?(?:${PAYING})|刷卡`, 'gi'), '').trim();
  const last = !about.at && first(SPENT_ON, text) && !NUMBERED.test(bare) && !ADDING.test(text) ? all.filter(({ whole, amount }) => amount >= 10 && bare.endsWith(whole.trim())).at(-1) : null;
  const best = all.find(({ sure }) => sure) ?? (paid ? all.at(-1) : last ?? null);
  if (!best) return null;
  const rest = text.replace(best.whole, ' ').replace(about.day?.whole ?? '\0', ' ').replace(/[吃喝]了|剛剛|剛才|記(?:一筆|帳)/g, ' ').replace(new RegExp(PAID.source, 'g'), ' ').replace(new RegExp(`用?(?:${PAYING})`, 'gi'), ' ');
  // In Vietnam 盾 are dong; in Indonesia they are rupiah, which nobody here can count in.
  const dong = country === 'VN' && best.whole.endsWith('盾') ? 'VND' : undefined;
  return { do: 'spend', amount: best.amount, currency: MONEY.find(([, words]) => new RegExp(words).test(best.coin ?? '\0'))?.[0] ?? dong, category: first(SPENT_ON, text) ?? '其他', method: first(PAID_BY, text), note: tidy(rest), ...about.when };
}

const MEALS = /早午餐|[早午晚]餐|宵夜|消夜|下午茶/;
// 拉麵 is a kind of food; 一蘭拉麵 is a shop.
const FOODS = '拉麵|烏龍麵|蕎麥麵|沾麵|牛肉麵|麵食|壽司|生魚片|海鮮|燒肉|燒烤|烤肉|串燒|居酒屋|火鍋|涮涮鍋|壽喜燒|鰻魚飯|炸豬排|天婦羅|咖哩|丼飯|牛排|漢堡|披薩|義大利麵|韓式料理|泰式料理|日式料理|中式料理|印度料理|義式料理|法式料理|早午餐|小籠包|水餃|餃子|臭豆腐|滷肉飯|夜市|小吃|甜點|蛋糕|冰淇淋|冰品|剉冰|麵包|咖啡廳?|咖啡店|手搖飲?|珍珠奶茶|飲料|抹茶|素食|便當|早餐店?|海產';
const HUNGRY = /好吃|美食|餐廳|吃(?:什麼|甚麼|啥|飯|東西|的)|(?:哪裡|哪邊|去哪)(?:可以)?吃|肚子餓|餓了|吃點|小吃|踩雷/;
const EATING = /(?:吃|用)?(?:早午餐|[早午晚]餐|宵夜|消夜|下午茶)|吃飯|吃東西/;
const SEEK = /附近|推薦|哪裡|哪邊|哪有|有沒有|有什麼|找|想吃|想喝|要吃|要喝|吃什麼|好吃/;
function eating(text, about, known) {
  const [want] = text.match(new RegExp(FOODS)) ?? [];
  const named = tidy(about.rest.replace(EATING, '')).replace(/^(?:飯|東西)$/, '');
  const generic = HUNGRY.test(text) || (EATING.test(text) && !named) || (want && (SEEK.test(text) || about.rest === want)) || (MEALS.test(text) && (SEEK.test(text) || tidy(about.rest.replace(MEALS, '')) === ''));
  if (!generic) return null;
  // 晚上六點吃一蘭拉麵 and 七點到先斗町吃飯 are plans, not questions.
  if ((about.at || about.day) && !known && !SEEK.test(text.replace(EATING, '')) && named && !new RegExp(`^(?:${FOODS})$`).test(named)) return null;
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
const PROPER = '(?!住宿|先斗町|先嗇宮|再發|會安|會津|會稽|會昌|加賀|加茂|加拿大|加州|加德滿都|加勒比|住吉|住友|走馬瀨|玩具|看守|看見|排雲|來義|來吉|來來|回向|回音|到津|放山|要塞|坐漁|泡泡|泡菜|買賣|在欉|也門|我家|我們的|想念|就是)';
const FILLER = new RegExp(`^(?:${PROPER}(?:那|嗯|呃|欸|喂|請|麻煩|幫我?|可以|可不可以|能不能|我們?|想要?|要|會|打算|準備|先|再|然後|接著|還要|也|就|把|在|於|是|的|去|到|前往|來|回|加上?|加入|新增|排進?|安排|放|逛逛?|參觀|看看?|玩|走走?|爬|泡|搭乘?|坐|住進?|入住|吃|喝|買|一個|一下|，|,|、|\\s))+`);
const ENDING = /(?:好不好|可以嗎|好嗎|好了|一下|起來|的?行程裡?|到?行程|裡面?|這裡|那裡|玩|吧|喔|哦|噢|啊|呀|啦|嗎|呢|了|的|。|，|,|！|!|？|\?|\s)+$/;
// What one does there, and how one gets there, are not part of its name.
const DOING = /(?:拍照|打卡|參拜|走走|逛逛|看看|買東西|吃東西|吃飯|(?:吃|用)(?:早午餐|[早午晚]餐|宵夜|消夜|下午茶)|(?:加|放|排|移|安排)[到在進])$/;
const BY = /(?:搭乘?|坐|騎|開|轉乘?)(?:電車|公車|巴士|客運|地鐵|捷運|火車|高鐵|新幹線|計程車|小黃|渡輪|船|纜車|腳踏車|單車|機車|飛機|車)(?=(?:去|到|前往|回).)/;
// 去逛逛吧 ends in a word that says nothing, 酒吧 does not.
const BAR = /(?:酒|網|咖啡|沙拉|壽司|鐵板)$/;
const ended = (text) => text.replace(ENDING, (tail, at) => (tail[0] === '吧' && BAR.test(text.slice(0, at)) ? '吧' : ''));
const tidy = (text) => { let [now, was] = [text.trim(), null]; while (now !== was) { was = now; now = ended(now.replace(FILLER, '')).trim(); } return now.replace(/\s+/g, ' '); };
const NIGHTS = /住\s*(?:[一兩二三四五六七]|\d)\s*[晚夜]/;
const PLACES = '廁所|洗手間|化妝室|便利商店|超商|藥局|藥妝店?|提款機|ATM|停車場|加油站|醫院|診所|警察局|郵局|換錢|換匯|超市|置物櫃|寄物|充電站';
// 加一個景點清水寺 names a place, whatever else it sounds like.
const ADDING = /^(?:請|麻煩|幫我?|我們?|想|要|再|先)*(?:加上?|新增|加入|排進?|安排|收藏)(?:一個|個|一站)?(?:景點|地點|地方|行程|餐廳|店家?)?[:：]?\s*(?=.{2,})/;
const KIND = [['餐飲', /吃|喝|早餐|午餐|晚餐|餐廳|咖啡/], ['住宿', /入住|住進|住在|[去要想晚]住(?!吉|友)|住.[晚夜]|飯店|旅館|民宿|check ?in/i], ['交通', /搭|坐車|轉車|機場|車站/], ['購物', /買|逛街|購物|百貨|outlet/i]];

// `{ do, … }`: what is meant, and what it takes to do it. `date` is the day that is open, `today` the one on the calendar.
export function understand(said, { trip, date, today }) {
  const text = said.normalize('NFKC').replace(/点/g, '點').replace(/两/g, '兩').replace(/万/g, '萬').replace(/[。.!！]+$/, '').trim();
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

  if (has(/預算|花了?多少|多少錢|剩.*錢|錢.*剩/, /多少|剩|還有|幾/)) return { do: 'left', ...when };
  const spent = spending(text, about, trip.place?.country);
  if (spent) return spent;
  if (has(/還有幾天|倒數|幾天後?出發|什麼時候出發|哪天出發/)) return { do: 'countdown' };
  if (has(/帶我去|導航|怎麼[去走過到]|怎樣去|路線/)) {
    const to = tidy(rest.replace(/帶我去|導航到?|怎麼(?:去|走|過去|到)|怎樣去|路線/g, ' '));
    return { do: 'way', to: known?.stop.id ?? null, name: known ? known.stop.name : /下一站|^$/.test(to) ? '' : to };
  }
  if (known && has(/幾點|什麼時候|何時/) && !/開門|關門|營業|休息|打烊|公休|有開/.test(text)) return { do: 'when', stop: known.stop.id };
  const adding = ADDING.test(text) && !ASKS.test(text) && !/推薦|附近|熱門|行程$/.test(text);
  const [around] = text.match(new RegExp(PLACES, 'i')) ?? [];
  if (around && has(/哪|附近|最近|找|有沒有/)) return { do: 'around', what: around };
  if (has(/(?:排|規劃|安排|計畫)(?:一下|出)?(?:我?的|這趟|這幾天|整趟|整個)?.*行程/) && !at) return { do: 'plan' };
  // 我還沒到清水寺 and 不要刪掉清水寺 say the opposite.
  const not = /還沒|還沒有|沒有?到|尚未|快到|(?:不要|別|不用|先不)(?:把.{1,20})?(?:刪|取消|改|移|換|延|挪)/.test(text);
  if (known && !not && has(/刪掉|刪除|取消|不去/)) return { do: 'remove', stop: known.stop.id };
  if (known && !not && (day || at) && has(/改|移|換|延|挪|提前|排到/)) return { do: 'move', stop: known.stop.id, ...when, ...(at && { time: at.time }) };
  if (known && !not && known.stop.date && !day && !at && !ASKS.test(text) && has(/到了|已經到|抵達|到.+了$/)) return { do: 'done', stop: known.stop.id };
  if (has(/下一站|接下來|等一下(?:要)?去|再來(?:要)?去|現在要去/)) return { do: 'next' };
  if (has(/提醒|記得|記一下|記下|別忘|不要忘|行李|清單|待辦|(?:要|得)帶/) && !/要不要帶|需不需要帶/.test(text) && !at) {
// 買伴手禮 stays as it is: here the verb belongs to it.
    const thing = ended(text.replace(/.*?(?:提醒我?|記得|記一?下|別忘了?|不要忘(?:了|記)?|行李(?:裡|箱)?|清單|待辦|(?=(?:要|得)帶))/, ' ').replace(/^\s*(?:要|得|加上?|放|裡|，|,|\s)*(?:帶|(?=.))/, ' ')).trim();
    if (thing) return { do: 'pack', text: thing.replace(new RegExp(`${HAN}+(?=[件雙個條包瓶盒張支本副套組])`), (n) => ` ${numberOf(n)}`).trim() };
  }
  if (!adding && (has(SIGHTS) || (HIDDEN.test(text) && !HUNGRY.test(text)) || (RAIN.test(text) && /去哪|哪裡|地方|怎麼辦/.test(text)))) {
    return { do: 'sights', look: HIDDEN.test(text) ? 'hidden' : /附近|順路|近一點|離.+近/.test(text) ? 'near' : 'popular', want: RAIN.test(text) ? '室內、下雨也能去' : '', near: known?.stop.id ?? null, ...when };
  }
  if (has(/天氣|下雨|氣溫|溫度|幾度|冷嗎|熱嗎|會冷|會熱|要帶傘|要帶外套|要不要帶|穿什麼/)) return { do: 'weather', ...when };
  const food = adding ? null : eating(text, about, known?.stop);
  if (food) return food;
  const later2 = /收藏|先存|存起來|之後再排|還不確定/.test(text);
  if (!later2 && has(/行程|計畫|安排|(?:要|會)?去哪(?:裡|邊|些)?|有什麼|要做什麼|幹嘛/) && !at && (known === null || /什麼|哪/.test(text))) return { do: 'day', ...when };
  const name = tidy((adding ? rest.replace(/^(?:景點|地點|地方|行程|餐廳|店家?)[:：]?\s*/, '') : rest).replace(/先?收藏(?:起來)?|先?存起來|之後再排|還不確定/g, ' ').trim().replace(DOING, '')).slice(0, 100);
  // Two plans in one sentence are not one stop, and 提早半小時 is about one there is already.
  const several = Boolean(timeIn(later)) || (later.match(new RegExp(PARTS, 'g')) ?? []).length > (at ? 0 : 1);
  if (several || (stay && /提[早前]|延後|多待|少待/.test(text)) || /哪[裡邊個些]|什麼|怎麼/.test(text)) return { do: 'ask' };
  // A plan needs a name, and something that says it is one.
  const planned = later2 || adding || day || at || stay || new RegExp(`^(?:${PARTS}|請|麻煩|幫我?|我們?|想|要|先|再|然後|\\s)*(?:去|到|加|新增|排|安排|逛|參觀|爬|泡|搭|住|看|吃|喝)`).test(text);
  if (name.length < 2 || !planned || ASKS.test(text) || name.length > 30) return { do: 'ask' };
  return { do: 'stop', name, ...(later2 ? { date: '' } : when), ...(at && { time: at.time }), ...(stay && { stay: stay.stay }), kind: first(KIND, text.replace(BY, ' ')) ?? '景點' };
}

// Four things one could say here, from what this trip has.
export function examples(trip, date) {
  const stops = trip.stops.filter((s) => s.date === date);
  const spot = namesOf(stops.find((s) => s.lat !== null) ?? stops[0] ?? { name: '' }).at(-1);
  const several = core.tripDays(trip).length > 1;
  return [`${several ? '第二天' : ''}早上九點去${trip.place?.name ?? ''}車站`, spot ? `${spot}附近有什麼好吃的` : '附近有什麼好吃的', '推薦冷門景點', '午餐花了 350'];
}
