// What a trip looks like: its own photo or a drawing, and its colours.
import { photoUrl } from './photos.js';
import { COVERS, THEMES, suggestCover } from './themes.js';
import { LINES } from './ui.js';

export const coverFor = (trip) => COVERS.find((cover) => cover.key === (trip.cover ?? suggestCover(trip))) ?? COVERS[0];

// Class and style for an element that shows the cover behind its text.
export function coverLook(trip) {
  const photo = trip.photo ? photoUrl(trip.photo) : null;
  if (photo) return { className: 'photo', style: `--cover:url("${photo}")` };
  const { file, sky, ink } = coverFor(trip);
  return { className: ink === 'light' ? 'drawn night' : 'drawn', style: `--cover:url(${file});--sky:${sky}` };
}

// The same look for pictures and booklets, which are drawn on a canvas and need plain values.
export function printLook(trip) {
  const theme = THEMES.find(({ key }) => key === trip.theme) ?? THEMES[0];
  const value = (name) => theme.light?.[name];
  const photo = trip.photo ? photoUrl(trip.photo) : null;
  return {
    coach: value('--coach'), onCoach: value('--on-coach'), cream: value('--cream'), onCream: value('--on-cream'), action: value('--action'),
    wash: value('--wash'), rule: value('--rule'), muted: value('--muted'), lines: LINES, cover: photo ?? coverFor(trip).file,
  };
}
