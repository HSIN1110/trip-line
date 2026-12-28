// Asks the free public services: one question at a time each, no faster than they allow, and not at all for a while after a refusal.
const OFFLINE = '目前離線。連上網路後再試一次。';
const BUSY = '服務現在太忙，請過幾分鐘再試。';
const SLOW = '等太久沒有回應，請再試一次。';
const LOST = '連不上服務。請檢查網路後再試一次。';

export const withQuery = (url, query) => `${url}?${new URLSearchParams(query)}`;
const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });
const lines = new Map();

// A signal to give up after so many milliseconds. iOS 15 has no AbortSignal.timeout.
export function within(ms) {
  if (AbortSignal.timeout) return AbortSignal.timeout(ms);
  const patience = new AbortController();
  setTimeout(() => patience.abort(), ms);
  return patience.signal;
}

// `gap` is the time between the start of two questions to the same service, in milliseconds. The answer to a question that
// makes no sense to the service (400) is passed on as well: it says why. `as` is how to read it. Fails with a message to show.
export async function ask(url, { gap = 1100, signal = within(10000), headers = {}, as = 'json' } = {}) {
  const { host } = new URL(url);
  if (!lines.has(host)) lines.set(host, { last: null, next: 0, rest: 0 });
  const line = lines.get(host);
  const before = line.last;
  const turn = (async () => {
    await before;
    if (navigator.onLine === false) throw new Error(OFFLINE);
    if (Date.now() < line.rest) throw new Error(BUSY);
    if (line.next > Date.now()) await sleep(line.next - Date.now());
    signal.throwIfAborted(); // Whoever waited too long has given up; the service need not hear of it.
    line.next = Date.now() + gap;
    const response = await fetch(url, { signal, headers });
    if (response.ok || response.status === 400) return response[as]();
    // They may say how long to stay away.
    if (response.status !== 404) line.rest = Date.now() + Math.min(3600, Math.max(60, Number(response.headers.get('retry-after')) || 0)) * 1000;
    throw new Error(BUSY);
  })();
  line.last = turn.catch(() => { /* the next one gets its turn all the same */ });
  const enough = new Promise((_, reject) => { signal.addEventListener('abort', () => reject(signal.reason), { once: true }); });
  try {
    return await Promise.race([turn, enough]);
  } catch (error) {
    if (signal.aborted) throw new Error(SLOW);
    throw [OFFLINE, BUSY].includes(error.message) ? error : new Error(LOST);
  }
}
