// The free public services: place search, weather, exchange rates. The plan itself never leaves the device.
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
  const response = await fetch(url, { signal: AbortSignal.timeout(10000) });
  if (!response.ok) throw new Error(`${new URL(url).hostname} ${response.status}`);
  return response.json();
}
const withQuery = (url, query) => `${url}?${new URLSearchParams(query)}`;

let lastSearch = 0;
const found = new Map();
export async function searchPlaces(query) {
  if (found.has(query)) return found.get(query);
  // Nominatim allows at most one request per second.
  const wait = lastSearch + 1100 - Date.now();
  lastSearch = Date.now() + Math.max(0, wait);
  if (wait > 0) await new Promise((resolve) => { setTimeout(resolve, wait); });
  const answer = await ask(withQuery('https://nominatim.openstreetmap.org/search', { q: query, format: 'jsonv2', limit: '5', 'accept-language': 'zh-TW,zh,en' }));
  const places = answer.map((p) => ({ name: p.name || p.display_name.split(',')[0], detail: p.display_name, lat: Number(p.lat), lng: Number(p.lon) }));
  found.set(query, places);
  return places;
}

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
  if (Date.now() - (recall(WEATHER)[key]?.at ?? 0) < 3 * HOUR) return null;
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

// Null when the currency needs no converting, or no rate has been seen yet.
export function inHome(amount, currency) {
  const rate = recall(RATES).rates?.[currency];
  return currency === HOME || !(rate > 0) ? null : Math.round(amount / 10 ** core.DECIMALS[currency] / rate);
}
export const ratesDate = () => recall(RATES).at ?? 0;

let ratesAsked = 0;
// Published once a day. Resolves to whether there is something new to show.
export async function freshRates() {
  if (Date.now() - ratesDate() < 24 * HOUR || Date.now() - ratesAsked < HOUR / 6) return false;
  ratesAsked = Date.now();
  try {
    const { result, rates } = await ask(`https://open.er-api.com/v6/latest/${HOME}`);
    if (result !== 'success') return false;
    const wanted = Object.keys(core.DECIMALS).filter((currency) => rates[currency] > 0);
    keep(RATES, { at: Date.now(), rates: Object.fromEntries(wanted.map((currency) => [currency, rates[currency]])) });
    return true;
  } catch { return false; }
}
