// On the way: the next stop, when to set out, the weather, and what is still to come today.
import * as core from './core.js';
import { clockText, spanText, toClock, toMinutes } from './day.js';
import { findFood } from './finder.js';
import { showMe, whereNow } from './map.js';
import { diaryCard } from './memories.js';
import { editExpense } from './money.js';
import { freshWeather, knownWeather } from './online.js';
import { MOVES, estimate, faster, usualMove } from './routes.js';
import { commitUndoable, route, withTrip } from './state.js';
import { editStop, showStop } from './stops.js';
import { clock, h, icon, outside, refocus, toast, today } from './ui.js';
import { directions, planOf, searchNear, wayTo } from './ways.js';

export function setDone(trip, stop, done) {
  const { done: _, ...rest } = stop;
  const next = withTrip({ ...trip, stops: trip.stops.map((s) => (s.id === stop.id ? { ...rest, ...(done && { done }) } : s)) });
  const error = commitUndoable(next, done ? `到了 ${stop.name}` : `${stop.name} 改回還沒到`);
  if (error) toast(error);
}

function countdown(time) {
  if (!time) return '';
  const left = toMinutes(time) - toMinutes(clock());
  return left <= 0 ? '時間到了' : `還有 ${spanText(left)}`;
}

const NEAR = .5; // km
// From where the phone is, or else from the stop before.
function wayThere(trip, stops, stop) {
  const here = whereNow();
  const before = stops[stops.indexOf(stop) - 1];
  const whole = before ? wayTo(trip, before, stop) : null;
  // At the stop before there is nothing to guess that is not known better: an express, or minutes written down by hand.
  if (!here || stop.lat === null || (whole && before.lat !== null && core.distanceKm(here, before) < NEAR)) return whole;
  const by = stop.by ?? usualMove(trip, here, stop);
  const way = estimate(here, stop, by);
  return way && { ...way, by, here: true };
}

function setOut(way, stop) {
  if (!way?.minutes) return null;
  const there = `${way.here ? '從你的位置' : '從上一站'}${way.by ? MOVES[way.by].label : ''}${way.given ? '' : '約'} ${spanText(way.minutes)}`;
  // When to leave for an express or a plane is on the ticket.
  if (way.loose) return h('p', {}, `${there}，${faster(way.km)}會更快`);
  if (!stop.time) return h('p', {}, there);
  const leave = toMinutes(stop.time) - way.minutes;
  const late = toMinutes(clock()) - leave;
  if (late >= 0 && toMinutes(clock()) < toMinutes(stop.time)) return h('p', { className: 'go' }, `該出發了，${there}`);
  return leave >= 0 && late < 0 ? h('p', {}, `${toClock(leave)} 出發，${there}`) : h('p', {}, there);
}

// The sign above the carriage door: only on the day itself.
export function nextSign(trip, date) {
  const sign = (...children) => h('section', { className: 'next' }, ...children);
  const stops = trip.stops.filter((s) => s.date === date);
  if (date !== today() || !stops.length) return sign();
  const stop = core.nextStop(stops, clock());
  if (!stop) {
    const tomorrow = core.addDays(date, 1);
    const morning = core.sortByTime(trip.stops, tomorrow).find((s) => s.date === tomorrow);
    // What was never ticked off is listed below as not visited, so nobody can say it was.
    return sign(h('strong', {}, stops.every((s) => s.done) ? '今天的站都走完了' : '今天排的時間都過了'), morning ? h('p', {}, `明天第一站：${`${morning.time} ${morning.name}`.trim()}`) : null);
  }
  const way = wayThere(trip, stops, stop);
  return sign(
    h('p', {}, h('b', {}, '下一站'), stop.time ? h('time', {}, stop.time) : null, h('span', {}, countdown(stop.time))),
    h('strong', {}, stop.name),
    setOut(way, stop),
    h('div', { id: `next-${stop.id}` }, outside(directions(stop, { by: way?.by }), { id: 'navigate', className: 'cream' }, '導航'),
      h('button', { id: 'arrived', className: 'outline', 'aria-label': `到了 ${stop.name}`, onclick: () => setDone(trip, stop, true) }, '到了')));
}

// The countdown moves on, but only what has changed is swapped: a button must not vanish from under a finger.
// What is left of the day changes with the next stop.
export function refreshSign() {
  const current = route();
  const sign = document.querySelector('.next');
  if (current?.tab !== 'plan' || !sign) return;
  const focused = sign.contains(document.activeElement) ? document.activeElement.id : '';
  const next = [...nextSign(current.trip, current.date).children];
  if (sign.children.length === next.length) [...sign.children].forEach((part, i) => { if (!part.isEqualNode(next[i])) part.replaceWith(next[i]); });
  else sign.replaceChildren(...next);
  if (focused && !sign.contains(document.activeElement)) refocus(focused);
  const list = document.querySelector('.coming');
  const coming = list && comingUp(current.trip, current.date);
  if (!list || list.isEqualNode(coming)) return;
  const used = list.contains(document.activeElement) ? document.activeElement.id : '';
  list.replaceWith(coming);
  if (used) refocus(used);
}

const RAINY = 60;
const INDOORS = ['博物館', '百貨公司', '咖啡廳'];
// The forecast, and somewhere dry to go when it will rain.
export function weatherLine(trip, date) {
  const line = h('div', { className: 'weather' });
  const spot = trip.stops.find((s) => s.date === date && s.lat !== null) ?? trip.stops.find((s) => s.lat !== null) ?? trip.place;
  if (!spot || date < today()) return line;
  const show = (weather) => {
    if (!weather) return;
    const old = Date.now() - weather.at > 12 * 3600000 ? '，較早查的' : '';
    line.replaceChildren(icon(weather.icon), h('span', {}, `${weather.sky} ${Math.round(weather.min)}–${Math.round(weather.max)}°${Number.isFinite(weather.rain) ? ` 降雨 ${weather.rain}%` : ''}${old}`),
      outside('https://open-meteo.com/', {}, 'Open-Meteo'),
      ...(weather.rain >= RAINY ? [h('p', { className: 'rain' }, '可能會下雨，找附近室內的地方：', ...INDOORS.map((what) => outside(searchNear(what, spot), {}, what)))] : []));
  };
  show(knownWeather(spot, date));
  freshWeather(spot, date, today()).then(show, () => { /* the last known forecast stays */ });
  return line;
}

const row = (trip) => ({ stop, arrive, guessed }) => h('li', {}, h('button', { id: `ahead-${stop.id}`, onclick: () => showStop(trip, stop) },
  h('time', {}, arrive === null ? '' : guessed ? `約 ${clockText(arrive)}` : toClock(arrive)), h('span', {}, stop.name), stop.kind ? icon(stop.kind) : null));

function comingUp(trip, date) {
  const stops = trip.stops.filter((s) => s.date === date);
  const next = core.nextStop(stops, clock());
  const ahead = planOf(trip, stops).filter(({ stop }) => !stop.done && stop !== next);
  return h('section', { className: 'coming' }, ...(ahead.length ? [h('h2', {}, next ? '接下來' : '沒去的站'), h('ol', { className: 'ahead' }, ...ahead.map(row(trip)))] : []));
}

export function nowView(trip, date) {
  const stops = trip.stops.filter((s) => s.date === date);
  const been = stops.filter((s) => s.done);
  return h('div', { className: 'list now' },
    nextSign(trip, date),
    h('div', { className: 'quick' },
      h('button', { id: 'quick-spend', className: 'soft', onclick: () => editExpense(trip, { date }) }, icon('budget'), '記花費'),
      h('button', { id: 'quick-stop', className: 'soft', onclick: () => editStop(trip, { date }) }, icon('plus'), '加一站'),
      h('button', { id: 'quick-food', className: 'soft', 'aria-haspopup': 'dialog', onclick: () => findFood(trip, date) }, icon('餐飲'), '找吃的'),
      h('button', { id: 'quick-here', className: 'soft', onclick: () => showMe().then(refreshSign) }, icon('locate'), '我的位置')),
    weatherLine(trip, date),
    comingUp(trip, date),
    been.length ? h('details', { className: 'been' }, h('summary', {}, `已經到過 ${been.length} 站`), h('ol', { className: 'ahead' }, ...planOf(trip, stops).filter(({ stop }) => stop.done).map(row(trip)))) : null,
    been.length ? diaryCard(trip, date) : null);
}
