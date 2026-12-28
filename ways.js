// From one stop to the next: which way, how long, and the links that show it in Google Maps.
import { dayPlan } from './day.js';
import { estimate, usualMove } from './routes.js';

const located = (spot) => spot.lat !== null && spot.lat !== undefined;
export const point = ({ lat, lng }) => `${lat},${lng}`;

// As written down by hand, or else estimated: then `minutes` is null when nobody can tell. Null altogether when it is not
// even known from where to where.
export function wayTo(trip, from, to) {
  const both = located(from) && located(to);
  const by = to.by ?? (both ? usualMove(trip, from, to) : null);
  const way = both ? estimate(from, to, by) : null;
  if (to.ride) return { ...way, by, minutes: to.ride, given: true, loose: false };
  return both ? { minutes: null, ...way, by } : null;
}

export const planOf = (trip, stops) => dayPlan(stops, (from, to) => wayTo(trip, from, to));

const TRAVEL = { walk: 'walking', bike: 'bicycling', car: 'driving', transit: 'transit' };
const googleMaps = (path, query) => `https://www.google.com/maps/${path}/?${new URLSearchParams({ api: '1', ...query })}`;
// Without a starting point Google Maps starts from where the phone is.
export const directions = (to, { from = null, by = null } = {}) => googleMaps('dir', {
  ...(from && { origin: point(from) }), destination: located(to) ? point(to) : to.name, ...(TRAVEL[by] && { travelmode: TRAVEL[by] }),
});
// Google's documented search link ignores where to look and searches around the user; this form stays at the stop.
export const searchNear = (what, spot) => `https://www.google.com/maps/search/${encodeURIComponent(what)}/@${point(spot)},16z`;
// By its name alone, for a place nobody has the coordinates of.
export const lookUp = (words) => googleMaps('search', { query: words });
