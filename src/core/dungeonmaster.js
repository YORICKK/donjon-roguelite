// Mode « Maître du donjon » : le joueur construit un donjon (salles, monstres, pièges, gardien) avec un budget,
// puis un groupe de héros joué par l'ordinateur tente de le traverser. Plus les héros tombent tôt, mieux c'est.
// Tout passe par le vrai moteur (createGame / resolveChoice / advance) et la politique du mode auto : un assaut
// est déterministe pour une graine donnée, donc rejouable à l'identique (utile pour les raids asynchrones).
import { createGame, getChoices, resolveChoice, advance, finishLevelUp } from './engine.js';
import { chooseVote, pickBoon } from './autoplay.js';
import { Rng } from './rng.js';
import { ENEMIES, EVENTS } from '../data/events.js';
import { LEVELS } from '../data/levels.js';
import { classStarterWheel } from '../data/wheel.js';
import { CLASSES } from '../data/classes.js';

const SHAPE = { w: 10, d: 10, pillars: 2, torches: 3 };

// ---------- Catalogue ----------
/** Coût d'un monstre (selon ses PV et ses dégâts) ; une élite coûte le double ; un gardien est payé à part. */
export function monsterCost(id, elite = false) {
  const e = ENEMIES[id];
  if (!e) return 99;
  const base = Math.max(2, Math.round(e.hp / 5 + e.dmg * 0.8));
  return elite ? base * 2 : base;
}
export const TRAP_COST = 3;

/** Monstres et gardiens par palier : on débloque le palier suivant en montant de niveau de maître. */
export const TIERS = LEVELS.map((l) => ({ monsters: [...l.enemies], bosses: [...new Set([...(l.bosses || []), l.boss].filter(Boolean))] }));

export function dmProgress(profile) {
  const dm = profile?.dm || {};
  const level = dm.level || 1;
  return { level, xp: dm.xp || 0, need: 10 + level * 6, best: dm.best ?? null, wins: dm.wins || 0, captives: Object.values(dm.captives || {}) };
}

/** Ce que le maître peut placer : monstres et gardiens des paliers débloqués (1 palier de plus tous les 2 niveaux). */
export function dmCatalog(profile) {
  const { level } = dmProgress(profile);
  const tiers = Math.min(TIERS.length, 1 + Math.floor((level - 1) / 2));
  const monsters = [...new Set(TIERS.slice(0, tiers).flatMap((t) => t.monsters))];
  const bosses = [...new Set(TIERS.slice(0, tiers).flatMap((t) => t.bosses))];
  return { monsters, bosses, budget: 16 + level * 6, slots: Math.min(8, 4 + Math.ceil(level / 2)), tiers };
}

/** Coût total d'un plan de donjon. slot : { kind: 'monster'|'elite'|'trap', id } ; boss : id. */
export function layoutCost(layout) {
  let n = 0;
  for (const s of layout.rooms || []) {
    if (!s) continue;
    if (s.kind === 'trap') n += TRAP_COST;
    else n += monsterCost(s.id, s.kind === 'elite');
  }
  return n;
}

/** Donjon de départ proposé (et donjon de l'ordinateur pour les raids sans adversaire). */
export function defaultLayout(profile) {
  const cat = dmCatalog(profile);
  const rooms = [];
  for (let i = 0; i < cat.slots - 1; i++) rooms.push(i % 3 === 2 ? { kind: 'trap' } : { kind: 'monster', id: cat.monsters[i % cat.monsters.length] });
  return { rooms, boss: cat.bosses[0] };
}

/** Plan valide : budget respecté, monstres et gardien disponibles, au moins une salle. */
export function validateLayout(layout, profile) {
  const cat = dmCatalog(profile);
  const rooms = (layout.rooms || []).filter(Boolean);
  if (!rooms.length) return 'Placez au moins une salle.';
  if (rooms.length > cat.slots - 1) return `Au plus ${cat.slots - 1} salles avant le gardien.`;
  if (!cat.bosses.includes(layout.boss)) return 'Choisissez un gardien.';
  for (const r of rooms) if (r.kind !== 'trap' && !cat.monsters.includes(r.id)) return 'Monstre indisponible.';
  if (layoutCost(layout) > cat.budget) return `Budget dépassé (${layoutCost(layout)} / ${cat.budget}).`;
  return null;
}

// ---------- Les héros attaquants ----------
const HERO_NAMES = ['Aldric', 'Brune', 'Cassian', 'Dahlia', 'Edwin', 'Fenna', 'Gaspard', 'Hilde', 'Ivo', 'Jorah', 'Kaelen', 'Lyra'];
const HERO_CLASSES = ['guerrier', 'voleur', 'clerc', 'necromancien', 'mage'].filter((c) => CLASSES[c]);

/** Groupe de héros pour un assaut : plus nombreux et plus forts quand le maître progresse. */
export function heroParty(seed, dmLevel = 1) {
  const rng = new Rng(`${seed}|heroes`);
  const n = dmLevel >= 5 ? 3 : 2;
  const party = {};
  for (let i = 0; i < n; i++) {
    const classId = rng.pick(HERO_CLASSES);
    party[`h${i}`] = { name: rng.pick(HERO_NAMES), classId, equipped: [], wheel: classStarterWheel(classId), heroLevel: Math.min(12, 1 + Math.floor((dmLevel - 1) / 2)) };
  }
  return party;
}

// ---------- L'assaut ----------
/** Carte linéaire du donjon du maître : une porte par étage, gardien au bout. */
function layoutMap(layout, seed) {
  const rng = new Rng(`${seed}|dm-map`);
  const rooms = (layout.rooms || []).filter(Boolean).map((s) => {
    if (s.kind === 'trap') {
      const pool = EVENTS.trap.filter((e) => !e.hidden && !e.themes);
      return { type: 'trap', eventId: rng.pick(pool.length ? pool : EVENTS.trap).id, shape: SHAPE };
    }
    return { type: s.kind === 'elite' ? 'elite' : 'combat', enemyId: s.id, shape: SHAPE };
  });
  rooms.push({ type: 'boss', enemyId: layout.boss, shape: SHAPE });
  const floors = rooms.map((room, f) => [{ id: `${f}-0`, floor: f, type: room.type, room, next: f + 1 < rooms.length ? [`${f + 1}-0`] : [] }]);
  return { floors };
}

/**
 * Joue l'assaut des héros contre le donjon. Retourne les étapes (états successifs, pour le replay),
 * la profondeur atteinte et le verdict. heroes : joueurs façon salon (voir heroParty).
 */
export function simulateRaid(layout, heroes, seed, { levelId = 1, keepFrames = true } = {}) {
  let g = createGame(seed, levelId, heroes);
  g.map = layoutMap(layout, seed);
  const total = g.map.floors.length;
  const frames = keepFrames ? [g] : [];
  for (let step = 0; g.phase !== 'over' && step < 1200; step++) {
    if (g.phase === 'result') g = advance(g, seed);
    else if (g.phase === 'levelup') {
      const picks = {};
      for (const [uid, offer] of Object.entries(g.offers || {})) picks[uid] = pickBoon(heroes[uid].classId, offer);
      g = finishLevelUp({ ...g, picks }, seed);
    } else g = resolveChoice(g, heroes, chooseVote(g, heroes, getChoices(g, heroes)), seed);
    if (keepFrames) frames.push(g);
  }
  // salles franchies : la salle où ils sont tombés ne compte pas
  const reached = Math.max(0, g.roomIndex - (g.outcome === 'victory' ? 0 : 1));
  const dmWin = g.outcome !== 'victory';
  const fallen = Object.entries(g.party).filter(([, m]) => !m.alive).map(([uid]) => ({ ...heroes[uid], uid }));
  return { frames, final: g, total, reached, depth: g.roomIndex, dmWin, fallen };
}

/** Récompenses du maître : XP (plus si les héros tombent tôt), éclats, héros capturés. */
export function raidRewards(res) {
  const stopped = Math.max(0, res.total - res.reached);
  const xp = res.dmWin ? 4 + stopped * 2 : 1 + Math.floor(res.reached / 2);
  const shards = res.dmWin ? 2 + stopped : 1;
  return { xp, shards, captives: res.dmWin ? res.fallen.map((h) => ({ name: h.name, classId: h.classId, heroLevel: h.heroLevel })) : [] };
}

/** Applique les récompenses au profil (niveau de maître, éclats, captifs, meilleur score). */
export function applyRaidRewards(profile, res, rewards) {
  const dm = { ...(profile.dm || {}) };
  dm.xp = (dm.xp || 0) + rewards.xp;
  dm.level = dm.level || 1;
  let ups = 0;
  while (dm.xp >= 10 + dm.level * 6) { dm.xp -= 10 + dm.level * 6; dm.level += 1; ups++; }
  dm.wins = (dm.wins || 0) + (res.dmWin ? 1 : 0);
  dm.best = dm.best == null ? res.reached : Math.min(dm.best, res.reached);
  const caps = Object.values(dm.captives || {});
  dm.captives = [...caps, ...rewards.captives].slice(-12);
  profile.dm = dm;
  profile.shards = (profile.shards || 0) + rewards.shards;
  return ups;
}

/** Plan « malin » : dépense tout le budget (monstres les plus forts possibles, une élite, un piège). */
export function smartLayout(profile, seed = 'ia') {
  const cat = dmCatalog(profile);
  const rng = new Rng(`${seed}|smart`);
  const boss = cat.bosses[cat.bosses.length - 1];
  const n = cat.slots - 1;
  const rooms = [];
  let left = cat.budget;
  const byCost = [...cat.monsters].sort((a, b) => monsterCost(a) - monsterCost(b));
  for (let i = 0; i < n; i++) {
    const slotsLeft = n - i;
    const share = left / slotsLeft;
    if (i === 1 && left - TRAP_COST >= monsterCost(byCost[0]) * (slotsLeft - 1)) { rooms.push({ kind: 'trap' }); left -= TRAP_COST; continue; }
    const elite = byCost.filter((id) => monsterCost(id, true) <= share * 1.6 && left - monsterCost(id, true) >= monsterCost(byCost[0]) * (slotsLeft - 1));
    if (i === n - 1 && elite.length) { const id = elite[elite.length - 1]; rooms.push({ kind: 'elite', id }); left -= monsterCost(id, true); continue; }
    const fit = byCost.filter((id) => monsterCost(id) <= share + 1);
    const id = fit.length ? fit[Math.max(0, fit.length - 1 - rng.int(0, Math.min(1, fit.length - 1)))] : byCost[0];
    rooms.push({ kind: 'monster', id });
    left -= monsterCost(id);
  }
  while (layoutCost({ rooms }) > cat.budget && rooms.length) rooms.pop();
  return { rooms, boss };
}

/** Puissance du donjon : les monstres du maître utilisent l'échelle d'un niveau de campagne (PV, dégâts, DD). */
export const raidLevelId = (dmLevel = 1) => Math.min(LEVELS.length, 2 + Math.floor((dmLevel - 1) / 2));
