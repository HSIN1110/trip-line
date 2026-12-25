// Binds JPEG pages into a PDF: every page is one picture, with places to tap on top. Needs no page.

const ascii = (text) => text.replace(/[^\x21-\x7e]+/g, encodeURIComponent).replace(/[\\()]/g, '\\$&');
// Text in a PDF is either plain Latin or, like this, UTF-16 written out in figures.
const wide = (text) => `<FEFF${Array.from({ length: text.length }, (_, i) => text.charCodeAt(i).toString(16).padStart(4, '0')).join('').toUpperCase()}>`;

// `pages` is a list of { jpeg, width, height, links }: a Blob, its size in dots, and `[x, y, width, height, address]` in
// parts of the page, from the top left. `paper` is the size in points, 72 to an inch.
export function bindPages(pages, { title, paper: [width, height] }) {
  const parts = [];
  const offsets = [];
  let size = 0;
  const add = (...chunks) => { for (const chunk of chunks) { parts.push(chunk); size += chunk.size ?? chunk.length; } };
  const object = (number, ...chunks) => { offsets[number] = size; add(`${number} 0 obj\n`, ...chunks, '\nendobj\n'); };
  const at = (n) => Number(n.toFixed(2));
  const [first, step] = [5, 2]; // four objects come before the pages, and every page takes two
  const link = ([x, y, w, h, href]) => `<< /Type /Annot /Subtype /Link /Border [0 0 0] /Rect [${[x * width, (1 - y - h) * height, (x + w) * width, (1 - y) * height].map(at).join(' ')}] /A << /S /URI /URI (${ascii(href)}) >> >>`;

  // The second line tells other programs that this is not a text file.
  add('%PDF-1.4\n', new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));
  object(1, '<< /Type /Catalog /Pages 2 0 R /Lang (zh-TW) /ViewerPreferences << /DisplayDocTitle true >> >>');
  object(2, `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${first + i * step} 0 R`).join(' ')}] >>`);
  object(3, `<< /Title ${wide(title)} >>`);
  const draw = `q ${at(width)} 0 0 ${at(height)} 0 0 cm /P Do Q`;
  object(4, `<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`);
  pages.forEach(({ jpeg, width: across, height: down, links = [] }, i) => {
    const page = first + i * step;
    object(page, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${at(width)} ${at(height)}] /Resources << /XObject << /P ${page + 1} 0 R >> >> /Contents 4 0 R${links.length ? ` /Annots [${links.map(link).join(' ')}]` : ''} >>`);
    object(page + 1, `<< /Type /XObject /Subtype /Image /Width ${across} /Height ${down} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.size} >>\nstream\n`, jpeg, '\nendstream');
  });
  const table = size;
  add(`xref\n0 ${offsets.length}\n0000000000 65535 f \n`, ...offsets.slice(1).map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`));
  add(`trailer\n<< /Size ${offsets.length} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${table}\n%%EOF\n`);
  return new Blob(parts, { type: 'application/pdf' });
}
