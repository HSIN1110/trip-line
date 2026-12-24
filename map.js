// The map: one Leaflet map, moved into whichever trip is open.
import { $dialog, dayColor, h, toast } from './ui.js';

export const mapNode = h('div', { id: 'map' });
export const mapNote = h('p', { className: 'map-note', role: 'status' });

let map;
let tiles;
let layer;
let mine;
let shownDay;
let shownTrip;
let act = {};
let picking;
const TAIWAN = [[23.7, 121], 7];

export function drawMap({ trip, date }, handlers) {
  act = handlers;
  if (!map) {
    map = L.map(mapNode).setView(...TAIWAN);
    tiles = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19, attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(map);
    layer = L.layerGroup().addTo(map);
    mine = L.layerGroup().addTo(map);
    // Two taps zoom in, so wait a moment to see whether a second one follows.
    map.on('click', ({ latlng }) => {
      clearTimeout(picking);
      picking = setTimeout(() => { const { lat, lng } = latlng.wrap(); if (!$dialog.open) act.onSpot({ lat, lng }); }, 300);
    });
    map.on('dblclick', () => clearTimeout(picking));
  }
  clearTimeout(picking);
  map.invalidateSize();
  layer.clearLayers();
  const color = dayColor(trip, date);
  const points = trip.stops.filter((s) => s.date === date).map((stop, i) => ({ stop, number: i + 1 })).filter(({ stop }) => stop.lat !== null);
  const line = points.map(({ stop }) => [stop.lat, stop.lng]);
  L.polyline(line, { color: '#fff', weight: 9 }).addTo(layer);
  L.polyline(line, { color, weight: 5 }).addTo(layer);
  for (const { stop, number } of points) {
    const pin = L.marker([stop.lat, stop.lng], {
      title: stop.name, alt: `第 ${number} 站 ${stop.name}`,
      icon: L.divIcon({ className: 'pin', html: String(number), iconSize: [32, 32] }),
    }).on('click', () => act.onStop(stop)).on('keypress', ({ originalEvent }) => { if (originalEvent.key === 'Enter') act.onStop(stop); }).addTo(layer).getElement();
    pin.id = `pin-${stop.id}`;
    pin.style.setProperty('--line', color);
  }
  const day = `${trip.id}/${date}/${points.map(({ stop }) => `${stop.id}${stop.lat}${stop.lng}`).sort()}`;
  const area = line.length ? line : trip.stops.filter((s) => s.lat !== null).map((s) => [s.lat, s.lng]);
  if (area.length && day !== shownDay) map.fitBounds(area, { padding: [40, 40], maxZoom: 15 });
  else if (!area.length && trip.id !== shownTrip) map.setView(...TAIWAN);
  shownDay = day;
  shownTrip = trip.id;
  showConnection();
}

export function center() {
  const { lat, lng } = map.getCenter().wrap();
  return { lat, lng };
}

// On a phone the map may have scrolled out of sight.
export function lookAt({ lat, lng }) {
  map.setView([lat, lng], 16);
  mapNode.scrollIntoView({ block: 'nearest' });
}

let here = null;
// Where the phone is, for as long as that is likely to still be true.
export function whereNow() {
  if (here && Date.now() - here.at > 10 * 60000) { here = null; mine.clearLayers(); }
  return here;
}
export function locate() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) { reject(new Error('這個瀏覽器不能定位。')); return; }
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      here = { lat: coords.latitude, lng: coords.longitude, at: Date.now() };
      mine.clearLayers();
      L.circle(here, { radius: coords.accuracy, stroke: false, fillColor: '#1a73e8', fillOpacity: .16, interactive: false }).addTo(mine);
      L.circleMarker(here, { radius: 8, color: '#fff', weight: 3, fillColor: '#1a73e8', fillOpacity: 1, interactive: false }).addTo(mine);
      resolve(here);
    }, ({ code }) => {
      reject(new Error(code === 1 ? '沒有開放定位。到瀏覽器的網站設定允許「位置」後再試一次。' : '現在定位不到。請確認手機的定位有打開，或到戶外再試。'));
    }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 });
  });
}
export const showMe = () => locate().then((spot) => map.setView(spot, Math.max(map.getZoom(), 15)), (error) => toast(error.message));

export function showConnection() {
  mapNote.textContent = navigator.onLine ? '' : '目前離線，地圖不會更新。行程照樣可以改。';
}
// Leaflet never retries tiles that failed while offline.
addEventListener('online', () => { showConnection(); tiles?.redraw(); });
addEventListener('offline', showConnection);
