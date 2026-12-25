// The roomier storage of this device, for photos and old versions. The trips themselves never wait for it.
const PATIENCE = 10000;
let connection = null;

function connect() {
  const link = new Promise((resolve, reject) => {
    const request = indexedDB.open('trip-line', 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      db.createObjectStore('photos').createIndex('at', 'at');
      db.createObjectStore('versions', { keyPath: 'at' });
      db.createObjectStore('texts');
    };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const forget = () => { if (connection === link) connection = null; };
      db.onclose = forget;
      // Another tab wants the storage in a newer shape, and would wait for this one for ever.
      db.onversionchange = () => { db.close(); forget(); };
      resolve(db);
    };
  });
  return link;
}

const run = (db, mode, names, work) => new Promise((resolve, reject) => {
  const tx = db.transaction(names, mode);
  let asked;
  tx.oncomplete = () => resolve(Array.isArray(asked) ? asked.map((request) => request.result) : asked?.result);
  tx.onabort = () => reject(tx.error ?? new Error('stopped'));
  try { asked = work(...names.map((name) => tx.objectStore(name))); } catch (error) { tx.abort(); reject(error); }
});

// Some requests as one step: all of it is kept, or nothing. Resolves to what the requests returned by `work` found.
// It may run twice, so `work` has to come to the same thing both times.
export async function step(mode, names, work) {
  for (let tries = 1; ; tries += 1) {
    const link = connection ??= connect();
    let timer;
    const late = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('no answer')), PATIENCE); });
    try {
      return await Promise.race([link.then((db) => run(db, mode, names, work)), late]);
    } catch (error) {
      if (connection === link) connection = null;
      // iPhones cut off an app that was in the background; a new connection works. A full storage stays full.
      if (tries === 2 || error.name === 'QuotaExceededError') throw error;
    } finally { clearTimeout(timer); }
  }
}

// The same as in state.js, which needs a page around it.
export const newId = () => Array.from(crypto.getRandomValues(new Uint32Array(4)), (n) => n.toString(36)).join('');
