// Défi du jour : même graine et même pacte pour tout le monde, en mode infini ; classement du jour.
import { PACTS } from './relics.js';

/** Date du jour (heure de Paris approximée par l'heure locale), au format AAAA-MM-JJ. */
export function todayKey(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** Pacte imposé du jour (tourne chaque jour). */
export function dailyPact(key = todayKey()) {
  const ids = Object.keys(PACTS);
  let h = 0;
  for (const ch of key) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return ids[h % ids.length];
}

export const dailySeed = (key = todayKey()) => `daily-${key}`;
