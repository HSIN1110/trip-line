// Photos inside forms and pages: adding them, showing them small, and one at full size.
import { addPhoto, onPhotos, photoUrl } from './photos.js';
import { h, icon, toast } from './ui.js';

const MOST = 6;

// Tapping a small photo shows it on the whole screen; tapping again puts it away.
function showLarge(id) {
  const url = photoUrl(id);
  if (!url) return;
  const viewer = h('dialog', { className: 'viewer', 'aria-label': '照片' }, h('button', { type: 'button', 'aria-label': '關閉照片', onclick: () => viewer.close() }, h('img', { src: url, alt: '' })));
  viewer.addEventListener('close', () => viewer.remove());
  document.body.append(viewer);
  viewer.showModal();
}

const small = (id, i) => {
  const url = photoUrl(id);
  const picture = (src) => h('img', { src, alt: '' });
  const node = h('button', { type: 'button', className: 'shot', 'aria-label': `看第 ${i + 1} 張照片`, onclick: () => showLarge(id) }, url ? picture(url) : icon('camera'));
  // It comes a moment later, and nobody draws a form again for that.
  if (!url) photoReady(id).then((late) => { if (late) node.replaceChildren(picture(late)); });
  return node;
};
// The address of a photo as soon as it has been read, or null when it is not here.
export const photoReady = (id) => new Promise((resolve) => {
  if (photoUrl(id)) { resolve(photoUrl(id)); return; }
  const stop = onPhotos(() => { if (photoUrl(id)) { stop(); resolve(photoUrl(id)); } });
  setTimeout(() => { stop(); resolve(photoUrl(id)); }, 4000);
});
export const photoStrip = (ids) => h('div', { className: 'shots' }, ...ids.map(small));

// A part of a form that holds photos. They are stored at once; `ids()` tells which ones to keep.
export function photoField(start, label, most = MOST) {
  let ids = [...start];
  const strip = h('div', { className: 'shots' });
  const picker = h('input', { type: 'file', accept: 'image/*', multiple: most > 1, className: 'sr', 'aria-label': label });
  const add = h('label', { className: 'soft shot-add' }, icon('camera'), h('span', {}, label), picker);
  const draw = () => {
    strip.replaceChildren(...ids.map((id, i) => h('span', {}, small(id, i), h('button', { type: 'button', className: 'shot-off', 'aria-label': `拿掉第 ${i + 1} 張照片`, onclick: () => { ids = ids.filter((other) => other !== id); draw(); } }, icon('plus')))));
    add.hidden = ids.length >= most;
  };
  picker.addEventListener('change', async () => {
    const files = [...picker.files].slice(0, most - ids.length);
    picker.value = '';
    for (const file of files) {
      try { ids.push(await addPhoto(file)); } catch (error) { toast(error.message); }
      draw();
    }
  });
  draw();
  return { node: h('div', { className: 'photos' }, strip, add), ids: () => ids, redraw: draw };
}
