// Two of the free public services: weather and exchange rates. The plan itself never leaves the device.
import { within } from './ask.js';
import * as core from './core.js';

const WEATHER = 'trip-line-weather';
const RATES = 'trip-line-rates';
const HOUR = 3600000;
export const HOME = 'TWD';

const recall = (key) => {
  try {
    const value = JSON.parse(localStorage.getItem(key));
    return value && typeof value === 'object' ? value : {};
  } catch { return {}; }
};
const keep = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* it can be fetched again */ } };
async function ask(url) {
  const response = await fetch(url, { signal: within(10000) });
  if (!response.ok) throw new Error(`${new URL(url).hostname} ${response.status}`);
  return response.json();
}
const withQuery = (url, query) => `${url}?${new URLSearchParams(query)}`;

// WMO weather codes, up to and including each number.
const SKIES = [[0, '晴', 'sun'], [1, '大致晴朗', 'sun'], [2, '晴時多雲', 'partly'], [3, '陰天', 'cloud'], [48, '有霧', 'fog'], [57, '毛毛雨', 'rain'], [67, '下雨', 'rain'], [77, '下雪', 'snow'], [82, '陣雨', 'rain'], [86, '陣雪', 'snow'], [99, '雷雨', 'thunder']];
const weatherKey = ({ lat, lng }, date) => `${lat.toFixed(2)},${lng.toFixed(2)},${date}`;

export function knownWeather(spot, date) {
  const seen = recall(WEATHER)[weatherKey(spot, date)];
  const sky = seen && SKIES.find(([code]) => seen.code <= code);
  return sky ? { ...seen, sky: sky[1], icon: sky[2] } : null;
}

const asking = new Map();
// Forecasts reach 16 days ahead. Null when there is nothing newer to show.
export async function freshWeather(spot, date, today) {
  const key = weatherKey(spot, date);
  const { days, phase } = core.tripPhase({ startDate: date, endDate: date }, today);
  if (phase === 'after' || days > 15) return null;
  if (Math.abs(Date.now() - (recall(WEATHER)[key]?.at ?? 0)) < 3 * HOUR) return null; // The clock may have been ahead then.
  if (!asking.has(key)) {
    const [latitude, longitude] = key.split(',');
    asking.set(key, ask(withQuery('https://api.open-meteo.com/v1/forecast', {
      latitude, longitude, start_date: date, end_date: date, timezone: 'auto', daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max',
    })).finally(() => asking.delete(key)));
  }
  const { daily } = await asking.get(key);
  const [code, max, min, rain] = [daily.weather_code[0], daily.temperature_2m_max[0], daily.temperature_2m_min[0], daily.precipitation_probability_max[0]];
  if (![code, max, min].every(Number.isFinite)) return null;
  const current = Object.entries(recall(WEATHER)).filter(([k]) => k.slice(-10) >= today);
  keep(WEATHER, { ...Object.fromEntries(current), [key]: { at: Date.now(), code, max, min, rain } });
  return knownWeather(spot, date);
}

// What one unit of a currency is worth in another. Null when no rate has been seen yet.
export function crossRate(from, to) {
  const { rates } = recall(RATES);
  return rates?.[from] > 0 && rates[to] > 0 ? rates[to] / rates[from] : null;
}
// How old they are, for all or only for some: one the service left out keeps the day it is from.
export function ratesDate(...currencies) {
  const { at = 0, since = {} } = recall(RATES);
  return Math.min(at, ...Object.entries(since).filter(([currency]) => !currencies.length || currencies.includes(currency)).map(([, day]) => day));
}

// What the app counts in. Rates kept by a version that knew fewer have to be asked for once more.
const COUNTED = Object.keys(core.DECIMALS).join(' ');
let ratesAsked = 0;
// Published once a day. Resolves to whether there is something new to show.
export async function freshRates() {
  const { at = 0, counted } = recall(RATES);
  if ((counted === COUNTED && Math.abs(Date.now() - at) < 24 * HOUR) || Date.now() - ratesAsked < HOUR / 6) return false;
  ratesAsked = Date.now();
  try {
    const { result, rates } = await ask(`https://open.er-api.com/v6/latest/${HOME}`);
    // Everything is counted from the money at home. Without it the old ones are better, and so they are for one left out.
    if (result !== 'success' || !(rates[HOME] > 0)) return false;
    const given = Object.fromEntries(Object.keys(core.DECIMALS).filter((currency) => rates[currency] > 0).map((currency) => [currency, rates[currency]]));
    const old = recall(RATES);
    const left = Object.keys(old.rates ?? {}).filter((currency) => !given[currency]);
    keep(RATES, { at: Date.now(), counted: COUNTED, rates: { ...old.rates, ...given }, ...(left.length && { since: Object.fromEntries(left.map((currency) => [currency, old.since?.[currency] ?? old.at])) }) });
    return true;
  } catch { return false; }
}
