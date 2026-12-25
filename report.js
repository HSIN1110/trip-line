// The costs of a trip as files for a spreadsheet: CSV, and a real Excel workbook written by hand. Nothing here touches the page.
import * as core from './core.js';

// Cell styles, in the order of cellXfs below. Amounts are 3 or 4, by their decimals; 3 more makes a cell bold.
const [PLAIN, HEAD, DATE, WHOLE, BOLD, WRAPPED, SHARE] = [0, 1, 2, 3, 5, 8, 9];

const text = (value, style = PLAIN) => ({ text: value, style });
const count = (value) => ({ number: value, style: PLAIN, csv: String(value) });
const money = (amount, currency, bold = false) => ({
  number: amount / 10 ** core.DECIMALS[currency], style: WHOLE + (core.DECIMALS[currency] ? 1 : 0) + (bold ? 3 : 0), csv: core.amountInput(amount, currency),
});
// Excel counts the days from 1900, and wrongly up to the end of that February.
const day = (date) => {
  const number = Date.parse(`${date}T00:00:00Z`) / 86400000 + 25569;
  return number > 60 ? { number, style: DATE, csv: date } : text(date);
};

// One row per cost, day by day.
function costs(trip) {
  const days = core.tripDays(trip);
  const people = trip.people ?? [];
  const ids = people.map((p) => p.id);
  const { currency } = trip;
  const rows = [...trip.expenses].sort((a, b) => a.date.localeCompare(b.date)).map((e) => {
    // The app leaves a cost out of the shares until someone says who paid it.
    const shares = e.paidBy ? core.sharesOf(e, ids) : new Map();
    const payer = people.find((p) => p.id === e.paidBy);
    return [
      day(e.date), count(days.indexOf(e.date) + 1), text(e.category), text(e.note, WRAPPED), money(e.amount, currency), text(currency),
      ...(e.foreign ? [money(e.foreign.amount, e.foreign.currency), text(e.foreign.currency), count(e.foreign.rate)] : [null, null, null]), text(e.method ?? ''),
      ...(people.length ? [text(payer?.name ?? ''), ...ids.map((id) => (shares.has(id) ? money(shares.get(id), currency) : null))] : []),
    ];
  });
  const shared = people.length ? ['誰付的', ...people.map((p) => `${p.name}的份`)] : [];
  return [['日期', '第幾天', '分類', '說明', '金額', '幣別', '外幣金額', '外幣', `1 外幣等於幾 ${currency}`, '付款方式', ...shared].map((name) => text(name)), ...rows];
}

// Two tables next to each other, with a free column between them.
const beside = (left, right) => Array.from({ length: Math.max(left.length, right.length) }, (_, i) => [...(left[i] ?? left[0].map(() => null)), null, ...(right[i] ?? [])]);

function totals(trip) {
  const { spent, remaining, byCategory } = core.budgetSummary(trip);
  const cash = (amount, bold) => money(amount, trip.currency, bold);
  const amount = text(`金額（${trip.currency}）`);
  return beside([
    [text('分類'), amount, text('占比')],
    ...byCategory.map((row) => [text(row.category), cash(row.amount), { number: row.amount / spent, style: SHARE }]),
    [text('合計', BOLD), cash(spent, true), null],
    ...(trip.budget ? [[text('預算'), cash(trip.budget), null], [text('還剩'), cash(remaining), null]] : []),
  ], [
    [text('日期'), text('第幾天'), amount],
    ...core.tripDays(trip).map((date, i) => [day(date), count(i + 1), cash(trip.expenses.filter((e) => e.date === date).reduce((sum, e) => sum + e.amount, 0))]),
    [text('合計', BOLD), null, cash(spent, true)],
  ]);
}

function split(trip) {
  const cash = (amount) => money(amount, trip.currency);
  const name = (id) => text(trip.people.find((p) => p.id === id).name);
  const payments = trip.payments ?? [];
  const open = trip.expenses.filter((e) => !e.paidBy).length;
  const transfers = core.settleUp(trip);
  const repaid = (id) => payments.reduce((sum, p) => sum + (p.from === id ? p.amount : 0) - (p.to === id ? p.amount : 0), 0);
  const rows = beside([
    ['姓名', '先付了', '自己的份', '已還款', '差額'].map((title) => text(title)),
    ...core.personStats(trip).map((p) => [text(p.name), cash(p.paid), cash(p.share), cash(repaid(p.id)), cash(p.net)]),
  ], [
    [text('誰要付'), text('付給誰'), text(`金額（${trip.currency}）`)],
    ...(transfers.length ? transfers.map((t) => [name(t.from), name(t.to), cash(t.amount)]) : [[text(open < trip.expenses.length ? '都結清了' : '還沒有')]]),
  ]);
  const note = (words) => [{ ...text(words), loose: true }];
  return [...rows, [], note('差額＝先付了－自己的份＋已還款。正的要收回，負的要付出。'), ...(open ? [note(`有 ${open} 筆花費還沒填誰付的，沒有算進去。`)] : [])];
}

const clean = (value) => value.replace(/\r\n?/g, '\n').replace(/[\x00-\x08\x0b-\x1f\x7f\ufffe\uffff]/g, '');

// Excel reads what looks like a formula, a number or a date as one, even between quotes: =1+1 would be worked out and
// 7-11 would become the 11th of July. An apostrophe in front keeps it as it was written.
function csvText(value) {
  const words = clean(value);
  const risky = /^\s*[=+\-@]|^(?=.*\d)[\s\d.,:/%$()eE+-]+$/.test(words.normalize('NFKC'));
  const safe = risky ? `'${words}` : words;
  return /[",\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

// With the mark in front Excel takes it for UTF-8 on a double click.
export function expensesCsv(trip) {
  return `\ufeff${costs(trip).map((row) => `${row.map((cell) => (cell ? cell.csv ?? csvText(cell.text) : '')).join(',')}\r\n`).join('')}`;
}

// More than 32767 characters in a cell, or a text like _x0041_, which Excel takes for a code, would damage the file.
const xml = (value) => clean(value).slice(0, 32767).replace(/[\ud800-\udbff]$/, '').replace(/_(?=x[\da-f]{4}_)/gi, '_x005F_').replace(/[&<>"]/g, (char) => `&#${char.charCodeAt(0)};`);

const column = (n) => (n > 25 ? column(Math.floor(n / 26) - 1) : '') + String.fromCharCode(65 + (n % 26));
const MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const LINKS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PACKAGE = 'http://schemas.openxmlformats.org/package/2006';
const FILE = 'application/vnd.openxmlformats-officedocument.spreadsheetml';
const START = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';

// A Chinese character is as wide as two digits.
const width = (cell) => (!cell || cell.loose ? 0 : cell.text === undefined ? (cell.csv ?? '100.0%').length * 1.25 : Math.max(...cell.text.split('\n').map((line) => [...line].reduce((sum, char) => sum + (char > '\u2e7f' ? 2 : 1), 0))));

function sheet(rows, strings, first) {
  const place = (value) => { const key = xml(value); if (!strings.has(key)) strings.set(key, strings.size); return strings.get(key); };
  let used = 0;
  const write = (cell, r, c) => {
    if (!cell || cell.text === '') return '';
    const at = `r="${column(c)}${r + 1}" s="${r ? cell.style : HEAD}"`;
    if (cell.text === undefined) return `<c ${at}><v>${cell.number}</v></c>`;
    used += 1;
    return `<c ${at} t="s"><v>${place(cell.text)}</v></c>`;
  };
  const data = rows.map((row, r) => `<row r="${r + 1}">${row.map((cell, c) => write(cell, r, c)).join('')}</row>`).join('');
  const cols = rows[0].map((_, c) => `<col min="${c + 1}" max="${c + 1}" width="${Math.min(44, Math.max(5, ...rows.map((row) => width(row[c])))) + 2}" customWidth="1"/>`).join('');
  const view = `<sheetView${first ? ' tabSelected="1"' : ''} workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A2" sqref="A2"/></sheetView>`;
  return [`${START}<worksheet xmlns="${MAIN}"><sheetViews>${view}</sheetViews><cols>${cols}</cols><sheetData>${data}</sheetData></worksheet>`, used];
}

const face = (more = '') => `<font>${more}<sz val="11"/><name val="Microsoft JhengHei"/><family val="2"/><charset val="136"/></font>`;
const look = (format, font = 0, more = '', wrap = false) => `<xf numFmtId="${format}" fontId="${font}" ${more || 'fillId="0" borderId="0"'} xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="top"${wrap ? ' wrapText="1"' : ''}/></xf>`;
const STYLES = `${START}<styleSheet xmlns="${MAIN}"><numFmts count="2"><numFmt numFmtId="164" formatCode="yyyy/mm/dd"/><numFmt numFmtId="165" formatCode="0.0%"/></numFmts>
<fonts count="2">${face()}${face('<b/>')}</fonts>
<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE9F3EF"/><bgColor indexed="64"/></patternFill></fill></fills>
<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left/><right/><top/><bottom style="thin"><color rgb="FF78938F"/></bottom><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="10">${look(0)}${look(0, 1, 'fillId="2" borderId="1"')}${look(164)}${look(3)}${look(4)}${look(0, 1)}${look(3, 1)}${look(4, 1)}${look(0, 0, '', true)}${look(165)}</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;

const CRC = Uint32Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
const checksum = (bytes) => { let c = -1; for (const byte of bytes) c = CRC[(c ^ byte) & 255] ^ (c >>> 8); return ~c >>> 0; };

// The parts of a ZIP file. The contents are only stored, not compressed: any phone can write that, and the files are small.
function zip(files) {
  const bytes = (...fields) => Uint8Array.from(fields.flatMap(([size, value]) => Array.from({ length: size }, (_, i) => (value / 256 ** i) & 255)));
  const [parts, index] = [[], []];
  const size = (list) => list.reduce((sum, part) => sum + part.length, 0);
  for (const [name, content] of files) {
    const [path, data] = [name, content].map((part) => new TextEncoder().encode(part));
    // Version 2.0, no flags, stored, 1 January 1980, checksum, both sizes, length of the name.
    const about = [[2, 20], [2, 0], [2, 0], [2, 0], [2, 33], [4, checksum(data)], [4, data.length], [4, data.length], [2, path.length], [2, 0]];
    index.push(bytes([4, 0x02014b50], [2, 20], ...about, [2, 0], [2, 0], [2, 0], [4, 0], [4, size(parts)]), path);
    parts.push(bytes([4, 0x04034b50], ...about), path, data);
  }
  return [...parts, ...index, bytes([4, 0x06054b50], [2, 0], [2, 0], [2, files.length], [2, files.length], [4, size(index)], [4, size(parts)], [2, 0])];
}

export async function expensesXlsx(trip) {
  const sheets = [['花費', costs(trip)], ['統計', totals(trip)], ...(trip.people?.length ? [['分帳', split(trip)]] : [])];
  const strings = new Map();
  const pages = sheets.map(([, rows], i) => sheet(rows, strings, i === 0));
  const list = (make) => sheets.map((_, i) => make(i + 1, sheets[i][0])).join('');
  const [styles, words] = [sheets.length + 1, sheets.length + 2];
  const link = (n, type, target) => `<Relationship Id="rId${n}" Type="${LINKS}/${type}" Target="${target}"/>`;
  const part = (name, type) => `<Override PartName="/xl/${name}.xml" ContentType="${FILE}.${type}+xml"/>`;
  const files = [
    ['[Content_Types].xml', `${START}<Types xmlns="${PACKAGE}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${part('workbook', 'sheet.main')}${list((n) => part(`worksheets/sheet${n}`, 'worksheet'))}${part('styles', 'styles')}${part('sharedStrings', 'sharedStrings')}</Types>`],
    ['_rels/.rels', `${START}<Relationships xmlns="${PACKAGE}/relationships">${link(1, 'officeDocument', 'xl/workbook.xml')}</Relationships>`],
    ['xl/workbook.xml', `${START}<workbook xmlns="${MAIN}" xmlns:r="${LINKS}"><bookViews><workbookView/></bookViews><sheets>${list((n, name) => `<sheet name="${name}" sheetId="${n}" r:id="rId${n}"/>`)}</sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels', `${START}<Relationships xmlns="${PACKAGE}/relationships">${list((n) => link(n, 'worksheet', `worksheets/sheet${n}.xml`))}${link(styles, 'styles', 'styles.xml')}${link(words, 'sharedStrings', 'sharedStrings.xml')}</Relationships>`],
    ...pages.map(([content], i) => [`xl/worksheets/sheet${i + 1}.xml`, content]),
    ['xl/styles.xml', STYLES],
    ['xl/sharedStrings.xml', `${START}<sst xmlns="${MAIN}" count="${pages.reduce((sum, [, used]) => sum + used, 0)}" uniqueCount="${strings.size}">${[...strings.keys()].map((value) => `<si><t xml:space="preserve">${value}</t></si>`).join('')}</sst>`],
  ];
  return new Blob(zip(files), { type: `${FILE}.sheet` });
}
