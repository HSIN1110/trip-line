// The drawings a trip can have on its cover, which one suits it, and the colours a trip can bring.

// `sky` is the flat colour the words stand on: every drawing starts with exactly this colour at its top and left edge.
// `ink` says whether words on it are dark or light. `dusk` is the sky of the same drawing in the evening, for a phone in
// dark mode; tools/dusk.mjs makes those files. The night train has only the one.
export const COVERS = [
  { key: 'coast', name: '海岸', file: 'covers/coast.svg', sky: '#ffefd0', dusk: '#1d4448', ink: 'dark' },
  { key: 'mountain', name: '高山', file: 'covers/mountain.svg', sky: '#dcf0ea', dusk: '#1f414a', ink: 'dark' },
  { key: 'field', name: '稻田', file: 'covers/field.svg', sky: '#e5f3dc', dusk: '#22433a', ink: 'dark' },
  { key: 'island', name: '海島', file: 'covers/island.svg', sky: '#cdf3ef', dusk: '#17434f', ink: 'dark' },
  { key: 'temple', name: '古都', file: 'covers/temple.svg', sky: '#fde6e3', dusk: '#3a2a4a', ink: 'dark' },
  { key: 'city', name: '城市', file: 'covers/city.svg', sky: '#ffe4d2', dusk: '#2b2a4d', ink: 'dark' },
  { key: 'snow', name: '雪國', file: 'covers/snow.svg', sky: '#dfedf6', dusk: '#22395a', ink: 'dark' },
  { key: 'night', name: '夜車', file: 'covers/night.svg', sky: '#17224c', ink: 'light' },
];

const TOKENS = ['--coach', '--on-coach', '--cream', '--on-cream', '--action', '--on-action', '--ink', '--muted', '--paper', '--canvas', '--wash', '--rule', '--field'];
const colours = (values) => Object.fromEntries(values.split(' ').map((value, i) => [TOKENS[i], value]));

// The first one is the look of the app itself, the same values as at the top of app.css. `npm test` checks the contrast
// of all of them.
export const THEMES = [
  { key: 'sea', name: '海岸',
    light: colours('#10494a #d2ebe7 #ffda84 #143e3f #10494a #ffffff #143e3f #4f6a6d #ffffff #f3f5ee #e9f3ef #d8e4df #78938f'),
    dark: colours('#103b3e #cae9e4 #ffda84 #143e3f #ffda84 #143e3f #ecf8f6 #aec7c4 #142d31 #0c2226 #1f3f45 #345158 #7b9a97') },
  // Taiwan's blue ordinary train: coach blue with a cream band.
  { key: 'train', name: '藍皮車',
    light: colours('#1c3a70 #cdd9ee #f1e2b6 #13233f #1c3a70 #ffffff #13233f #55647d #ffffff #f7f3e6 #e8edf7 #d9deea #7a8aa4'),
    dark: colours('#17315f #c9d5ea #f1e2b6 #13233f #f1e2b6 #13233f #e8eef8 #a6b5ce #12203d #0b152b #1d3056 #2f446d #7489b0') },
  { key: 'forest', name: '森林',
    light: colours('#2e451c #e0ebcf #f5c98a #2b3a1c #2e451c #ffffff #26351d #586549 #ffffff #f5f6ea #e8f0d9 #dbe3cb #7f8e73'),
    dark: colours('#2b421c #d9e6c8 #f5c98a #2b3a1c #f5c98a #2b3a1c #eff5e8 #b5c3a8 #1d2a18 #121d0f #2d3f24 #425536 #87987a') },
  { key: 'harvest', name: '稻浪',
    light: colours('#5a4009 #f3e6c0 #ffd657 #3b2c08 #5a4009 #ffffff #38290c #6d5f40 #ffffff #fbf7e8 #f8edc8 #e8dfc0 #968a63'),
    dark: colours('#523c0b #f0e2b8 #ffd657 #3b2c08 #ffd657 #3b2c08 #faf4e1 #d0c4a0 #2b220e #1c1608 #3f3315 #574822 #988b60') },
  { key: 'dusk', name: '晚霞',
    light: colours('#55296a #ecdcf4 #ffbd93 #3a1b48 #55296a #ffffff #361e42 #6d5a78 #ffffff #fcf4ee #f5e8f3 #e8dbe8 #9583a0'),
    dark: colours('#462157 #e6d4ef #ffbd93 #3a1b48 #ffbd93 #3a1b48 #f6eef9 #c5b4cf #2a1a34 #1c1024 #3d2849 #543b62 #967fa3') },
  { key: 'blossom', name: '花季',
    light: colours('#86284f #fbdfe9 #ffd3de #581a3a #86284f #ffffff #451a30 #7a5667 #ffffff #fdf4f5 #fbe7ed #f1dbe2 #a47f8e'),
    dark: colours('#732445 #f7d6e2 #ffc8d7 #4f1532 #ffc8d7 #4f1532 #fcf0f4 #d5b4c2 #331622 #220e17 #491f31 #643446 #a47c8d') },
  { key: 'snow', name: '雪國',
    light: colours('#28597f #e2f0fa #dff2fd #123752 #285a80 #ffffff #17334b #51687c #ffffff #f0f6fb #e1eef7 #d1e0eb #768ea1'),
    dark: colours('#1f4d70 #d5e8f5 #cdeafb #123752 #cdeafb #123752 #eaf4fb #a9c0d1 #142939 #0c1c29 #203c52 #36546c #7895aa') },
];

let mode = null;
let shown = THEMES[0];
function paint() {
  const now = mode.matches ? shown.dark : shown.light;
  for (const [token, value] of Object.entries(now)) document.documentElement.style.setProperty(token, value);
  // The page has one theme-color for each mode; the browser picks the right one itself.
  for (const meta of document.querySelectorAll('meta[name="theme-color"]')) {
    const own = !meta.media ? now : meta.media.includes('dark') ? shown.dark : shown.light;
    meta.content = own['--coach'];
  }
}
// Colours the whole page, and again whenever the phone turns dark or light. Without a key, or with one from a newer
// version, it is the look of the app itself.
export function applyTheme(key) {
  shown = THEMES.find((theme) => theme.key === key) ?? THEMES[0];
  if (!mode) {
    mode = matchMedia('(prefers-color-scheme: dark)');
    mode.addEventListener('change', paint);
  }
  paint();
}

// What gives a place away. The first drawing wins a tie, and the last list of a line only counts in winter.
const words = (list) => new RegExp(list, 'g');
const HINTS = [
  ['snow', words('滑雪|雪場|雪祭|賞雪|玩雪|雪景|雪國|雪鄉|樹冰|流冰'), words('北海道|札幌|小樽|旭川|函館|網走|二世古|登別|洞爺|美瑛|富良野|青森|秋田|岩手|山形|藏王|銀山|新潟|湯澤|長野|白馬|輕井澤|志賀高原|白川鄉|合掌村|飛驒|立山|平昌|江原|合歡|武嶺|哈爾濱|長白山|瑞士|策馬特|少女峰|阿爾卑斯|冰島|挪威|芬蘭|瑞典|阿拉斯加|班夫|黃刀鎮|皇后鎮')],
  ['island', words('沖繩|石垣|宮古島|西表|澎湖|蘭嶼|綠島|小琉球|馬祖|金門|帛琉|關島|塞班|峇里|長灘|宿霧|薄荷島|巴拉望|普吉|蘇美|喀比|馬爾地夫|夏威夷|大溪地|斐濟|濟州|富國島|蘭卡威|沙巴|海島|跳島|浮潛|潛水')],
  ['temple', words('京都|奈良|宇治|鎌倉|日光|金澤|姬路|高野山|伊勢|寺|神社|神宮|廟|古都|古城|古鎮|老街|台南|臺南|鹿港|慶州|全州|北村|會安|順化|大城|清邁|吳哥|蒲甘|龍坡邦|西安|蘇州|杭州|麗江|櫻|賞楓|楓葉|紅葉')],
  ['field', words('池上|關山|鹿野|富里|玉里|縱谷|伯朗大道|稻|美濃|梯田|田園|農場|牧場|花海|薰衣草|北海道|美瑛|富良野|十勝|托斯卡尼|普羅旺斯')],
  ['mountain', words('阿里山|奮起湖|合歡|清境|武嶺|玉山|雪山|雪霸|武陵|梨山|太平山|溪頭|杉林溪|奧萬大|司馬庫斯|拉拉山|太魯閣|日月潭|上高地|立山|黑部|富士|河口湖|箱根|輕井澤|長野|白馬|白川鄉|飛驒|瑞士|策馬特|少女峰|阿爾卑斯|多洛米|班夫|尼泊爾|登山|爬山|百岳|步道|露營|森林')],
  ['coast', words('花蓮|台東|臺東|南迴|多良|太麻里|七星潭|三仙台|清水斷崖|蘇花|宜蘭|頭城|福隆|北海岸|野柳|基隆|九份|淡水|墾丁|恆春|高美|海岸|海邊|海線|看海|濱海|湘南|江之島|釜山|峴港|大洋路|五漁村')],
  ['night', words('夜車|臥鋪|觀星|星空|銀河|極光|跨年')],
  ['city', words('台北|臺北|新竹|台中|臺中|高雄|東京|橫濱|大阪|神戶|名古屋|福岡|博多|仙台|札幌|首爾|香港|澳門|上海|新加坡|吉隆坡|曼谷|胡志明|河內|紐約|舊金山|洛杉磯|西雅圖|溫哥華|倫敦|巴黎|柏林|巴塞隆納|雪梨|墨爾本|杜拜')],
];
const LANDS = { temple: 'JP KR CN TH VN KH LA MM IN TR EG GR', island: 'PH ID MV PW GU MP FJ MY', mountain: 'CH AT NP NZ NO IS CA PE CL' };
const PLAIN = ['coast', 'mountain', 'field', 'city'];

// A drawing for a trip nobody has picked one for: from its name, else its destination, else its stops. The same trip
// always gets the same one.
export function suggestCover({ id, name, place, startDate, stops }) {
  const south = (place ?? stops.find((stop) => stop.lat !== null))?.lat < 0;
  const winter = (south ? ['06', '07', '08', '09'] : ['12', '01', '02', '03']).includes(startDate.slice(5, 7));
  for (const text of [name, place?.name ?? '', stops.map((stop) => stop.name).join(' ')]) {
    const count = (list) => (list && text.match(list)?.length) || 0;
    const found = HINTS.map(([key, always, cold]) => ({ key, hits: count(always) + (winter ? count(cold) : 0) }));
    const most = Math.max(...found.map(({ hits }) => hits));
    if (most) return found.find(({ hits }) => hits === most).key;
  }
  const country = place?.country ?? stops.find((stop) => stop.country)?.country ?? 'TW';
  if (country !== 'TW') return Object.keys(LANDS).find((key) => LANDS[key].includes(country)) ?? 'city';
  return PLAIN[[...id].reduce((sum, char) => sum + char.charCodeAt(0), 0) % PLAIN.length];
}
