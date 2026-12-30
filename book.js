// Store previous, clean and pinned recordings in a layout-specific database.
// V4 recordings stay separate because their road coordinates have changed.
import { rating } from './field.js';
export const blank = () => ({
  dist: 0,
  time: 0,
  peak: 0,
  span: 0,
  height: 0,
  air: 0,
  moves: 0,
  combo: 0,
  wins: 0,
  cups: 0,
  clean: 0,
  crashes: 0,
  jam: 0,
  visits: {},
  recent: [],
});
export function logRide(stats, r, win, champion) {
  stats.dist += r.distance;
  stats.time += r.ticks / 120;
  for (const [k, n] of [
    ['peak', 'peak'],
    ['span', 'span'],
    ['height', 'highest'],
    ['air', 'longest'],
    ['combo', 'bestCombo'],
  ])
    stats[k] = Math.max(stats[k], r[n]);
  stats.moves += [...r.seen.values()].reduce((x, y) => x + y, 0);
  stats.crashes += r.crashes;
  stats.wins += Number(win);
  stats.cups += Number(champion);
  stats.visits[r.city] = (stats.visits[r.city] || 0) + 1;
  if (!r.done || r.mode === 4) return;
  if (!r.crashes) stats.clean++;
  const key = r.mode === 6 ? 'jam' : null;
  const value = key ? rating(r).total : null;
  if (key) stats[key] = Math.max(stats[key], value);
  stats.recent.unshift({
    city: r.city,
    time: r.time,
    score: value,
    peak: r.peak,
    crashes: r.crashes,
    mode: r.mode,
  });
  stats.recent.length = Math.min(12, stats.recent.length);
}
let opening;
function connect() {
  if (!opening)
    opening = new Promise((ok, no) => {
      const req = indexedDB.open('descent-tapes-v5', 1);
      req.onupgradeneeded = () => req.result.createObjectStore('clips');
      req.onsuccess = () => ok(req.result);
      req.onblocked = req.onerror = () => no(new Error('Storage unavailable'));
    });
  return opening;
}
export async function clips(key, value) {
  const d = await connect();
  return new Promise((ok, no) => {
    const tx = d.transaction('clips', value ? 'readwrite' : 'readonly'),
      table = tx.objectStore('clips');
    const req = value ? table.put(value, key) : table.get(key);
    tx.oncomplete = () => ok(req.result);
    tx.onabort = tx.onerror = () => no(tx.error || new Error('Storage full'));
  });
}
