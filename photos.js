// Photos on this device: made smaller, stored apart from the trips, and handed to the page as addresses.
import { newId, step } from './db.js';

const DAY = 86400000;
const HEAVY = 600000; // bytes
const MANY = 60; // addresses held at once
const WIDEST = 3200; // pixels, for pictures that come with a backup

export async function addPhoto(file, { side = 1600 } = {}) {
  const blob = await shrink(file, side);
  const photo = { at: Date.now(), type: blob.type, bytes: await blob.arrayBuffer() };
  const id = newId();
  try {
    await step('readwrite', ['photos'], (photos) => photos.put(photo, id));
  } catch (error) {
    throw new Error(error.name === 'QuotaExceededError' ? '手機空間不夠，照片沒有存進去。' : '這個瀏覽器不能存照片，可能是無痕視窗。其他功能照常能用。');
  }
  show(id, photo);
  return id;
}

async function shrink(file, side) {
  if (file.type && !/^image\/(?!svg)/.test(file.type)) throw new Error('這個檔案不是照片。');
  const url = URL.createObjectURL(file);
  try {
    // An <img> turns the picture the way the camera was held, in every browser; createImageBitmap does not.
    const image = new Image();
    await new Promise((resolve, reject) => { image.onload = resolve; image.onerror = reject; image.src = url; });
    const scale = Math.min(1, side / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const paint = canvas.getContext('2d');
    paint.fillStyle = '#fff'; // See-through parts would turn black.
    paint.fillRect(0, 0, canvas.width, canvas.height);
    paint.imageSmoothingQuality = 'high';
    paint.drawImage(image, 0, 0, canvas.width, canvas.height);
    let blob;
    for (const quality of [.82, .7, .55]) {
      blob = await new Promise((resolve) => { canvas.toBlob(resolve, 'image/jpeg', quality); });
      if (blob.size <= HEAVY) break;
    }
    canvas.width = 0; // iPhones allow only so much canvas in all, and give it back late.
    return blob;
  } catch {
    throw new Error('這張照片打不開。請換一張，或先轉成 JPG。');
  } finally { URL.revokeObjectURL(url); }
}

const addresses = new Map(); // by photo id, the ones used longest ago first
const asked = new Set(); // on their way, or known not to be here
const queue = [];
let fetching = false;
const waiting = new Set();
// `run` is called when photos asked for by photoUrl have come: time to draw again. Returns a way to stop that.
export const onPhotos = (run) => { waiting.add(run); return () => waiting.delete(run); };

function show(id, { type, bytes }) {
  addresses.set(id, URL.createObjectURL(new Blob([bytes], { type })));
  asked.delete(id);
}

// An address for an <img>, or null as long as there is none.
export function photoUrl(id) {
  if (!id) return null;
  const url = addresses.get(id);
  if (url) {
    addresses.delete(id);
    addresses.set(id, url);
    return url;
  }
  if (!asked.has(id)) {
    asked.add(id);
    queue.push(id);
    if (!fetching) { fetching = true; setTimeout(fetchPhotos); }
  }
  return null;
}

async function fetchPhotos() {
  try {
    while (queue.length) {
      const ids = queue.splice(0, 12);
      const photos = await readPhotos(ids).catch(() => null);
      // A photo that is not here stays asked for, or every redraw would ask for the next one. Without an answer it may ask again.
      ids.forEach((id, i) => { if (!photos) asked.delete(id); else if (photos[i] && !addresses.has(id)) show(id, photos[i]); });
      if (photos?.some(Boolean)) for (const run of waiting) run();
    }
    letGo();
  } finally { fetching = false; }
}
const readPhotos = (ids) => step('readonly', ['photos'], (photos) => ids.map((id) => photos.get(id)));

// An address keeps its photo in memory, so once there are many, those not on the page are given back.
function letGo() {
  for (const [id, url] of addresses) {
    if (addresses.size <= MANY) return;
    if (!document.querySelector(`img[src="${url}"], [style*="${url}"]`)) forget(id);
  }
}
function forget(id) {
  URL.revokeObjectURL(addresses.get(id));
  addresses.delete(id);
}

// The ids of all photos in a trip, in several, or in a whole state.
export function photosIn(value) {
  const found = new Set();
  const look = (part) => {
    for (const [key, inner] of Object.entries(part ?? {})) {
      if (key === 'photo') found.add(inner);
      else if (key === 'photos') for (const id of inner) found.add(id);
      else if (typeof inner === 'object') look(inner);
    }
  };
  look(value);
  return [...found];
}

// Every photo that something on this device still refers to: the trips, the bin, old versions. In a text that cannot be
// read any word may be one, so that damaged data does not cost the photos as well.
export async function photosOf(state) {
  const read = (text) => { try { return photosIn(JSON.parse(text)); } catch { return text.match(/[\w-]+/g) ?? []; } };
  const old = await step('readonly', ['texts'], (texts) => texts.getAll());
  const stored = Object.keys(localStorage).filter((key) => key.startsWith('trip-line')).map((key) => localStorage.getItem(key));
  return new Set([...photosIn(state), ...[...old, ...stored].flatMap(read)]);
}

// Removes all photos but these. New ones stay for a day, as the form they were added to may still be open.
export async function tidyPhotos(ids, now = Date.now()) {
  const used = new Set(ids);
  const unused = (all) => all.filter((id) => !used.has(id));
  const old = await step('readwrite', ['photos'], (photos) => {
    const request = photos.index('at').getAllKeys(IDBKeyRange.upperBound(now - DAY));
    request.onsuccess = () => { for (const id of unused(request.result)) photos.delete(id); };
    return request;
  });
  for (const id of unused(old)) if (addresses.has(id)) forget(id);
  return unused(old).length;
}

// Which of these photos are on this device.
export async function photosHere(ids) {
  if (!ids.length) return new Set();
  const keys = await step('readonly', ['photos'], (photos) => ids.map((id) => photos.getKey(id)));
  return new Set(ids.filter((_, i) => keys[i] !== undefined));
}

// For a backup: the photo as text, or null when it is not here.
export async function photoData(id) {
  const [photo] = await readPhotos([id]);
  if (!photo) return null;
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(new Blob([photo.bytes], { type: photo.type }));
  });
}

// Puts photos from a backup ([id, text] pairs, or a Blob with the text) back under their ids. One that is here already stays
// as it is.
// `progress` hears of each one, and stops it by answering false. Resolves to how many made it (`kept`), and to a way of
// taking out again those that were not here before (`takeBack`).
export async function keepPhotos(pictures, progress = () => {}) {
  let kept = 0;
  const added = new Map();
  const takeBack = async () => {
    // One that another tab has put here since has a time of its own, and stays.
    await step('readwrite', ['photos'], (photos) => {
      for (const [id, at] of added) { const own = photos.get(id); own.onsuccess = () => { if (own.result?.at === at) photos.delete(id); }; }
    }).catch(() => { /* the daily tidying finds those that no trip refers to */ });
    for (const id of added.keys()) if (addresses.has(id)) forget(id);
  };
  for (const [id, text] of pictures) {
    try {
      const photo = unpack(typeof text === 'string' ? text : await text.text());
      await step('readwrite', ['photos'], (photos) => {
        const own = photos.get(id);
        own.onsuccess = () => {
          if (!own.result) added.set(id, photo.at);
          photos.put({ ...(own.result ?? photo), at: photo.at }, id);
        };
      });
    } catch (error) {
      if (error.name === 'InvalidCharacterError') continue; // Only this one is damaged.
      return { kept, takeBack };
    }
    asked.delete(id);
    kept += 1;
    if (progress(kept) === false) break;
  }
  return { kept, takeBack };
}
function unpack(text) {
  const [head, data] = text.split(',');
  const chars = atob(data);
  const bytes = new Uint8Array(chars.length);
  for (let i = 0; i < chars.length; i += 1) bytes[i] = chars.charCodeAt(i);
  return { at: Date.now(), type: head.slice(5, head.indexOf(';')), bytes: bytes.buffer };
}

// Whether a text from a backup holds a picture of a sane size. Its header tells, so that a small file that unpacks into
// something enormous is caught before the phone tries to draw it.
export function isPicture(text) {
  if (typeof text !== 'string' || text.length > 3e6) return false;
  const [, type, data] = text.slice(0, 90000).match(/^data:image\/(jpeg|png);base64,([A-Za-z0-9+/]*)/) ?? [];
  if (!data) return false;
  const start = Uint8Array.from(atob(data.slice(0, data.length - (data.length % 4))), (char) => char.charCodeAt(0));
  const [width, height] = (type === 'png' ? pngSize : jpegSize)(start);
  return width > 0 && height > 0 && Math.max(width, height) <= WIDEST;
}
const number = (bytes, at) => bytes[at] * 256 + bytes[at + 1];
function pngSize(bytes) {
  const real = [137, 80, 78, 71].every((byte, i) => bytes[i] === byte);
  return real && !number(bytes, 16) && !number(bytes, 20) ? [number(bytes, 18), number(bytes, 22)] : [];
}
function jpegSize(bytes) {
  if (number(bytes, 0) !== 0xffd8) return [];
  // From one part of the header to the next, until the one with the size.
  for (let at = 2; bytes[at] === 0xff; at += 2 + number(bytes, at + 2)) {
    const mark = bytes[at + 1];
    if (mark >= 0xc0 && mark <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(mark)) return [number(bytes, at + 7), number(bytes, at + 5)];
  }
  return [];
}
