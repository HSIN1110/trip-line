// What a link needs on phones without CompressionStream and DecompressionStream (iOS before 16.4). Only those load this.
// The format is the one those two call 'deflate': RFC 1950 around RFC 1951.
const LENGTH = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
const LENGTH_BITS = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
const BACK = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577];
const BACK_BITS = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];
const ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];
const LONGEST_BLOCK = 65535;

const bad = () => { throw new Error('bad data'); };

function checksum(bytes) {
  let [a, b] = [1, 0];
  for (const byte of bytes) { a = (a + byte) % 65521; b = (b + a) % 65521; }
  return b * 65536 + a;
}

// How many codes there are of each length, and what they stand for, the shorter codes first.
function table(lengths) {
  const count = new Array(16).fill(0);
  for (const length of lengths) if (length) count[length] += 1;
  let free = 1;
  for (let length = 1; length < 16; length += 1) { free = free * 2 - count[length]; if (free < 0) bad(); }
  const symbols = [];
  for (let length = 1; length < 16; length += 1) lengths.forEach((own, symbol) => { if (own === length) symbols.push(symbol); });
  return { count, symbols };
}

export function inflate(packed, limit = Infinity) {
  const end = packed.length - 4; // The checksum comes last.
  if (end < 3 || (packed[0] & 15) !== 8 || packed[1] & 32 || (packed[0] * 256 + packed[1]) % 31) bad();
  const out = [];
  let at = 2;
  let bit = 0;
  const put = (byte) => { if (out.length >= limit) throw new Error('too large'); out.push(byte); };
  const read = (bits) => {
    let value = 0;
    for (let i = 0; i < bits; i += 1) {
      if (at >= end) bad();
      value += ((packed[at] >> bit) & 1) << i;
      bit = (bit + 1) % 8;
      if (!bit) at += 1;
    }
    return value;
  };
  const next = ({ count, symbols }) => {
    let [code, first, index] = [0, 0, 0];
    for (let length = 1; length < 16; length += 1) {
      code += read(1);
      if (code - first < count[length]) return symbols[index + code - first];
      index += count[length];
      first = (first + count[length]) * 2;
      code *= 2;
    }
    return bad();
  };
  const tables = () => {
    const [sizes, backs, known] = [read(5) + 257, read(5) + 1, read(4) + 4];
    const short = new Array(19).fill(0);
    for (let i = 0; i < known; i += 1) short[ORDER[i]] = read(3);
    const of = table(short);
    const lengths = [];
    while (lengths.length < sizes + backs) {
      const symbol = next(of);
      if (symbol === 16 && !lengths.length) bad();
      const value = symbol < 16 ? symbol : symbol === 16 ? lengths[lengths.length - 1] : 0;
      const times = symbol < 16 ? 1 : symbol === 16 ? 3 + read(2) : symbol === 17 ? 3 + read(3) : 11 + read(7);
      for (let i = 0; i < times; i += 1) lengths.push(value);
    }
    if (lengths.length > sizes + backs) bad();
    return [table(lengths.slice(0, sizes)), table(lengths.slice(sizes))];
  };
  const fixed = () => [table(Array.from({ length: 288 }, (_, i) => (i < 144 ? 8 : i < 256 ? 9 : i < 280 ? 7 : 8))), table(new Array(30).fill(5))];
  for (let last = 0; !last;) {
    last = read(1);
    const kind = read(2);
    if (kind === 3) bad();
    if (kind) {
      const [sizes, backs] = kind === 1 ? fixed() : tables();
      for (let symbol = next(sizes); symbol !== 256; symbol = next(sizes)) {
        if (symbol < 256) put(symbol);
        else {
          if (symbol > 285) bad();
          const length = LENGTH[symbol - 257] + read(LENGTH_BITS[symbol - 257]);
          const far = next(backs);
          if (far > 29) bad();
          const back = BACK[far] + read(BACK_BITS[far]);
          if (back > out.length) bad();
          for (let i = 0; i < length; i += 1) put(out[out.length - back]);
        }
      }
    } else {
      if (bit) { bit = 0; at += 1; }
      const length = read(16);
      if (read(16) !== LONGEST_BLOCK - length || at + length > end) bad();
      for (let i = 0; i < length; i += 1, at += 1) put(packed[at]);
    }
  }
  if (bit) at += 1;
  const plain = Uint8Array.from(out);
  if (at !== end || new DataView(packed.buffer, packed.byteOffset).getUint32(end) !== checksum(plain)) bad();
  return plain;
}

// Not made smaller, only put into the same form, so that every phone can open the link.
export function store(plain) {
  const blocks = Math.max(1, Math.ceil(plain.length / LONGEST_BLOCK));
  const out = new Uint8Array(plain.length + blocks * 5 + 6);
  const view = new DataView(out.buffer);
  view.setUint16(0, 0x7801);
  let at = 2;
  for (let i = 1; i <= blocks; i += 1) {
    const part = plain.subarray((i - 1) * LONGEST_BLOCK, i * LONGEST_BLOCK);
    view.setUint8(at, i === blocks ? 1 : 0);
    view.setUint16(at + 1, part.length, true);
    view.setUint16(at + 3, LONGEST_BLOCK - part.length, true);
    out.set(part, at + 5);
    at += 5 + part.length;
  }
  view.setUint32(at, checksum(plain));
  return out;
}
