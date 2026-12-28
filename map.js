// The maps: one big one, moved into whichever trip is open, and small ones inside forms.
import { $dialog, colorAt, dayColor, h, menu, openSheet, toast } from './ui.js';

export const mapNode = h('div', { id: 'map' });
export const mapNote = h('p', { className: 'map-note', role: 'status' });

const TAIWAN = [[23.7, 121], 7];
const IDEA_COLOR = colorAt(3);
const TILES = ['https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' }];
const WORDS = { zoomInTitle: '放大', zoomOutTitle: '縮小' };
const FIT = { padding: [40, 40], maxZoom: 15 };

function newMap(node, options = {}) {
  const map = L.map(node, { zoomControl: false, ...options });
  L.control.zoom(WORDS).addTo(map);
  const tiles = L.tileLayer(...TILES).addTo(map);
  // Leaflet never retries tiles that failed while offline.
  const again = () => tiles.redraw();
  addEventListener('online', again);
  map.on('unload', () => removeEventListener('online', again));
  return map;
}
// Leaflet ends a zoom a quarter of a second later, whether or not the map is still there.
function dropMap(map) { if (map) { map._animatingZoom = false; map.remove(); } }
// Once the dialog with this node in it has closed. That news comes late, when the next form can already be open.
function whenClosed(node, run) {
  const closed = () => {
    if ($dialog.open && node.isConnected) return;
    $dialog.removeEventListener('close', closed);
    run();
  };
  $dialog.addEventListener('close', closed);
}
const pinIcon = (text) => L.divIcon({ className: 'pin', html: text, iconSize: [32, 32] });
const located = (stop) => stop.lat !== null;
// The map goes round and round: every place comes back 360 degrees further on. So places are put side by side without the
// widest gap between any of them, or the way from Taipei to Los Angeles would lead across Europe instead of the Pacific.
// Gives back where a place lies then.
function sideBySide(places) {
  const lngs = places.map(({ lng }) => lng).sort((a, b) => a - b);
  let widest = lngs[0] + 360 - lngs.at(-1);
  let cut = -Infinity;
  lngs.slice(1).forEach((lng, i) => { if (lng - lngs[i] > widest) [widest, cut] = [lng - lngs[i], (lng + lngs[i]) / 2]; });
  return ({ lat, lng }) => [lat, lng < cut ? lng + 360 : lng];
}

let map;
let at = sideBySide([]); // on the big one, as it is now
let layer;
let mine;
let shown = []; // the places that are to be in view
let fitted; // the view that has them all, unless there are none
let shownDay;
let shownTrip;
let latest;
let act = {};
let picking;

const wholeDay = () => map._getBoundsCenterZoom(shown.map(at), FIT);
const looksAt = ({ center, zoom }) => map.getZoom() === zoom && map.latLngToContainerPoint(center).distanceTo(map.getSize().divideBy(2)) < 3;
// The phone was turned, or the window changed. Someone who has moved the map keeps what they were looking at.
function refit() {
  map._onZoomTransitionEnd(); // Had it only been on its way to the whole day, it is there now.
  map.invalidateSize({ animate: false });
  if (!fitted || !looksAt(fitted)) return;
  fitted = wholeDay();
  if (!looksAt(fitted)) map.setView(fitted.center, fitted.zoom, { animate: false });
}

export function drawMap(view, handlers) {
  // Without the program for maps, everything else still works.
  if (!globalThis.L) { mapNote.textContent = '地圖沒有載入。關掉行程線再打開一次。'; return; }
  const { trip, date, ideas } = view;
  latest = view;
  act = handlers;
  if (!map) {
    map = newMap(mapNode).setView(...TAIWAN);
    layer = L.layerGroup().addTo(map);
    mine = L.layerGroup().addTo(map);
    // Two taps zoom in, so wait a moment to see whether a second one follows.
    map.on('click', ({ latlng }) => {
      clearTimeout(picking);
      picking = setTimeout(() => { const { lat, lng } = latlng.wrap(); if (!$dialog.open) act.onSpot({ lat, lng }); }, 300);
    });
    map.on('dblclick', () => clearTimeout(picking));
    // A tablet turned on its side, or a window made wider, shows the map beside the list without the page being drawn anew.
    new ResizeObserver(() => { if (mapNode.clientWidth) { if (shownDay === null) drawMap(latest, act); else refit(); } }).observe(mapNode);
  }
  clearTimeout(picking);
  showConnection();
  // Out of sight it has no size to work with; it catches up when it is shown.
  if (!mapNode.clientWidth) { shownDay = null; return; }
  map.invalidateSize({ animate: false });
  layer.clearLayers();
  const color = ideas ? IDEA_COLOR : dayColor(trip, date);
  const stops = ideas ? trip.ideas ?? [] : trip.stops.filter((s) => s.date === date);
  const points = stops.map((stop, i) => ({ stop, number: ideas ? '★' : String(i + 1) })).filter(({ stop }) => located(stop));
  shown = points.length ? points.map(({ stop }) => stop) : trip.stops.filter(located);
  at = sideBySide(shown);
  if (!ideas) points.slice(1).forEach(({ stop }, i) => drawWay(points[i].stop, stop, color));
  for (const { stop, number } of points) {
    const open = () => chooseNear(points, stop);
    const pin = L.marker(at(stop), { title: stop.name, alt: ideas ? stop.name : `第 ${number} 站 ${stop.name}`, icon: pinIcon(number) })
      .on('click', open).on('keypress', ({ originalEvent }) => { if (originalEvent.key === 'Enter') open(); }).addTo(layer).getElement();
    pin.id = `pin-${stop.id}`;
    pin.style.setProperty('--line', color);
  }
  const day = `${trip.id}/${ideas ? 'ideas' : date}/${points.map(({ stop }) => `${stop.id}${stop.lat}${stop.lng}`).sort()}`;
  if (shown.length) { if (day !== shownDay) { fitted = wholeDay(); map.setView(fitted.center, fitted.zoom); } }
  else if (day !== shownDay || trip.id !== shownTrip) { fitted = null; goTo(map, trip.place); }
  shownDay = day;
  shownTrip = trip.id;
}

// Dashes say: as the crow flies, not along a road.
function drawWay(from, to, color) {
  const line = [at(from), at(to)];
  L.polyline(line, { color: '#fff', weight: 9 }).addTo(layer);
  L.polyline(line, { color, weight: 5, dashArray: '2 9' }).addTo(layer);
}

// Pins that lie on top of each other cannot be told apart by a finger.
function chooseNear(points, stop) {
  const pixel = map.latLngToContainerPoint(at(stop));
  const near = points.filter(({ stop: other }) => pixel.distanceTo(map.latLngToContainerPoint(at(other))) < 34);
  if (near.length === 1) act.onStop(stop);
  else openSheet('這裡有好幾個景點', [menu(...near.map(({ stop: s, number }) => [`${number}　${s.name}`, s.time ?? '', () => act.onStop(s)]))]);
}

function goTo(target, place) {
  if (place?.box) { const [south, west, north, east] = place.box; target.fitBounds([[south, west], [north, east]]); }
  else if (place) target.setView(place, 11);
  else target.setView(...TAIWAN);
}

export function lookAt(stop) {
  if (!map || !mapNode.clientWidth) return;
  map.setView(at(stop), Math.max(map.getZoom(), 15));
  mapNode.querySelector('.pin.active')?.classList.remove('active');
  document.getElementById(`pin-${stop.id}`)?.classList.add('active');
}

// A small map in a form. It shows what a search found, and lets one tap another spot or drag the pin to the right door.
export function spotMap({ onMove, onChoose }) {
  const node = h('div', { className: 'spot-map', hidden: true });
  let own = null;
  let pins = null;
  const open = () => {
    if (own) return;
    own = newMap(node, { attributionControl: true });
    pins = L.layerGroup().addTo(own);
    own.on('click', ({ latlng }) => { const { lat, lng } = latlng.wrap(); onMove({ lat, lng }); });
    whenClosed(node, () => { dropMap(own); own = null; });
  };
  return {
    node,
    hide() { node.hidden = true; },
    // `spot` is the chosen place, `found` a list to choose from, `around` where to look when there is neither.
    draw({ spot = null, found = [], around = null }) {
      if (!globalThis.L) return;
      node.hidden = false;
      if (!node.clientWidth) return;
      open();
      own.invalidateSize({ animate: false });
      pins.clearLayers();
      const beside = sideBySide(found);
      found.forEach((place, i) => L.marker(beside(place), { title: place.name, alt: `第 ${i + 1} 個結果 ${place.name}`, icon: pinIcon(String(i + 1)) }).on('click', () => onChoose(place)).addTo(pins));
      if (found.length) { own.fitBounds(found.map(beside), { padding: [30, 30], maxZoom: 15 }); return; }
      if (spot) {
        L.marker(spot, { draggable: true, autoPan: true, title: '拖曳可以調整位置', alt: '選好的位置', icon: pinIcon('') })
          .on('dragend', ({ target }) => { const { lat, lng } = target.getLatLng().wrap(); onMove({ lat, lng }); }).addTo(pins);
        if (own._loaded && own.getBounds().contains(spot) && own.getZoom() > 13) return;
        own.setView(spot, 16);
      } else if (!own._loaded) goTo(own, around);
    },
  };
}

let here = null;
// Where the phone is, for as long as that is likely to still be true.
export function whereNow() {
  if (here && Date.now() - here.at > 10 * 60000) { here = null; mine?.clearLayers(); }
  return here;
}
export function locate() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) { reject(new Error('這個瀏覽器不能定位。')); return; }
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      here = { lat: coords.latitude, lng: coords.longitude, at: Date.now() };
      if (mine) {
        mine.clearLayers();
        // Whichever way round the stops are shown, now or later.
        for (const turn of [-360, 0, 360]) {
          const spot = [here.lat, here.lng + turn];
          L.circle(spot, { radius: coords.accuracy, stroke: false, fillColor: '#1a73e8', fillOpacity: .16, interactive: false }).addTo(mine);
          L.circleMarker(spot, { radius: 8, color: '#fff', weight: 3, fillColor: '#1a73e8', fillOpacity: 1, interactive: false }).addTo(mine);
        }
      }
      resolve(here);
    }, ({ code }) => {
      reject(new Error(code === 1 ? '沒有開放定位。到瀏覽器的網站設定允許「位置」後再試一次。' : '現在定位不到。請確認手機的定位有打開，或到戶外再試。'));
    }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 });
  });
}
export const showMe = () => locate().then((spot) => { if (mapNode.clientWidth) map.setView(at(spot), Math.max(map.getZoom(), 15)); }, (error) => toast(error.message));

export function showConnection() {
  mapNote.textContent = navigator.onLine ? '' : '目前離線，地圖不會更新。行程照樣可以改。';
}
addEventListener('online', showConnection);
addEventListener('offline', showConnection);

// Every place at once, as dots.
export function dotsMap(places) {
  const node = h('div', { className: 'dots-map' });
  return {
    node,
    draw() {
      const own = newMap(node);
      whenClosed(node, () => dropMap(own));
      const beside = sideBySide(places);
      own.fitBounds(places.map(beside), { padding: [24, 24], maxZoom: 12 });
      for (const place of places) L.circleMarker(beside(place), { radius: 7, color: '#fff', weight: 2, fillColor: '#ac3818', fillOpacity: 1 }).bindTooltip(document.createTextNode(`${place.name}（${place.trip}）`)).addTo(own);
    },
  };
}
