// How long the way from one place to the next takes. Worked out on the phone from the straight line, so it is always there,
// and always only "about": the free servers that know the roads ask a website to show its owner's e-mail address.
import { distanceKm } from './core.js';

export const MOVES = { walk: { label: '走路' }, bike: { label: '騎車' }, car: { label: '開車' }, transit: { label: '大眾運輸' } };

// Short ways on foot, unless the trip is known to go some other way.
export const usualMove = (trip, from, to) => (distanceKm(from, to) <= 1.2 ? 'walk' : trip.by ?? 'transit');

// Streets are longer than the straight line, by less the further one goes; and long ways are driven faster.
const LIMITS = { walk: 40, bike: 150, car: 900, transit: 900 };
const pace = {
  walk: () => 4.5,
  bike: () => 13,
  car: (km) => (km < 8 ? 22 : km < 40 ? 40 : km < 150 ? 62 : 75),
  transit: (km) => (km < 10 ? 18 : km < 40 ? 30 : km < 150 ? 55 : 90),
};
const EXTRA = { walk: 0, bike: 2, car: 5, transit: 8 }; // unlocking, parking, waiting
const nicely = (minutes) => (minutes < 20 ? Math.max(1, Math.round(minutes)) : Math.round(minutes / 5) * 5);

// `{ km, minutes }`, or null where a guess would be nonsense, such as 300 km on foot.
export function estimate(from, to, by) {
  const straight = distanceKm(from, to);
  if (!(by in MOVES) || straight > LIMITS[by]) return null;
  const km = straight * (straight < 30 ? 1.35 : 1.25);
  return { km, minutes: nicely(km / pace[by](km) * 60 + EXTRA[by]) };
}
