// How long the way from one place to the next takes. Worked out on the phone from the straight line, so it is always there,
// and always only "about": the free servers that know the roads ask a website to show its owner's e-mail address.
import { distanceKm } from './core.js';

export const MOVES = { walk: { label: '走路' }, bike: { label: '騎車' }, car: { label: '開車' }, transit: { label: '大眾運輸' } };

// Short ways on foot, unless the trip is known to go some other way.
export const usualMove = (trip, from, to) => (distanceKm(from, to) <= 1.2 ? 'walk' : trip.by ?? 'transit');

// Streets are longer than the straight line, by less the further one goes; and long ways are driven faster.
const LIMITS = { walk: 40, bike: 150, car: 900, transit: 900 };
// Kilometres and the speed on a way of that length; in between it rises evenly, or a longer way would seem to take less.
const PACE = {
  walk: [[0, 4.5]],
  bike: [[0, 13]],
  car: [[4, 22], [18, 40], [77, 62], [250, 75]],
  transit: [[5, 18], [20, 30], [77, 55], [250, 90]],
};
function pace(by, km) {
  const steps = PACE[by];
  const next = steps.findIndex(([far]) => km < far);
  if (next <= 0) return steps.at(next)[1];
  const [[from, slow], [to, fast]] = [steps[next - 1], steps[next]];
  return slow + (fast - slow) * (km - from) / (to - from);
}
const EXTRA = { walk: 0, bike: 2, car: 5, transit: 8 }; // unlocking, parking, waiting
const nicely = (minutes) => (minutes < 20 ? Math.max(1, Math.round(minutes)) : Math.round(minutes / 5) * 5);

// The guess for public transport is one for ordinary trains and buses. On a long way, or from one station or airport to
// another, there may be an express, which takes half as long, a high-speed train, a third, or a plane: such a guess is `loose`.
// Even further away hardly anyone goes without a plane, and across a border the clocks can differ as well.
const LONG = 80;
const BY_PLANE = 350;
const STATION = /站|駅|機場|机场|空港|航廈|station|airport|terminal/i;
const express = (from, to, straight) => straight > LONG || (straight > 20 && [from, to].every(({ name }) => STATION.test(name ?? '')));
const abroad = (from, to) => Boolean(from.country && to.country) && from.country !== to.country;

export const faster = (km) => (km > 100 ? '搭高鐵、快車或飛機' : '搭高鐵或快車');

// `{ km, minutes, loose }`, or null where all of it would be nonsense, such as 300 km on foot. Where it may well be a plane,
// which is `far`, the minutes are null: nobody can tell.
export function estimate(from, to, by) {
  const straight = distanceKm(from, to);
  if (!(by in MOVES) || straight > LIMITS[by]) return null;
  const km = straight * 1.25 + Math.min(3, straight * .1);
  if (by === 'transit' && straight > (abroad(from, to) ? LONG : BY_PLANE)) return { km, minutes: null, loose: true, far: true };
  return { km, minutes: nicely(km / pace(by, km) * 60 + EXTRA[by]), loose: by === 'transit' && express(from, to, straight) };
}
