// Moteur du mode « Maître du donjon » : la partie (nuits, boutique, fusions, Cœur) et l'assaut (simulation
// déterministe à pas fixe : mêmes graine + mêmes sorts aux mêmes pas = même assaut, d'où les replays et les raids).
import { Rng } from '../core/rng.js';
import {
  COLS, SLOTS, MAX_ROOMS, START_ROOMS, NIGHTS, BENCH, SHOP_SIZE, MANA_MAX,
  MONSTERS, TRAPS, OBJECTS, CARD_KIND, cardDef, STAR_MULT, sellValue, SPELLS, BASE_SPELLS,
  HEROES, HERO_NAMES, CHAMPION_TITLES, hasUnlock, availableSpells, DIFFS, SHOP_LEVELS, heartRoomFor,
} from './data.js';

export const DT = 0.1; // pas de simulation (secondes)
const WALK = 0.42; // vitesse des héros (salles par seconde)
const FIGHT_AT = 0.22; // où les héros s'arrêtent dans une salle (fraction)
const HEART_HP = 60;
export const RAID_BONUS = 1.7;

// ======================================================================
// La partie
// ======================================================================
let uidSeq = 0;
const newCard = (id, star = 1) => ({ uid: `c${Date.now().toString(36)}${(uidSeq++).toString(36)}`, id, star });
const emptyRoom = () => ({ s: Array(SLOTS).fill(null) });

export function newRun(meta, seed, diff = 'maitre') {
  const rooms = START_ROOMS + (hasUnlock(meta, 'room1') ? 1 : 0);
  const heartMax = HEART_HP + (hasUnlock(meta, 'heart1') ? 15 : 0) + (hasUnlock(meta, 'heart2') ? 15 : 0) + (hasUnlock(meta, 'heart3') ? 10 : 0);
  const run = {
    seed, diff: DIFFS[diff] ? diff : 'maitre', night: 1, gold: 10 + (hasUnlock(meta, 'gold1') ? 3 : 0),
    heart: { hp: heartMax, max: heartMax, atk: hasUnlock(meta, 'heart2') ? 11 : 8 },
    rooms: Array.from({ length: rooms }, emptyRoom),
    bench: [newCard('rat_geant'), newCard('gobelin'), newCard('pics')],
    shop: [], rerolls: 0, shopLevel: 1, shopDiscount: hasUnlock(meta, 'shop2') ? 2 : 0, spells: availableSpells(meta),
    manaStart: 3 + (hasUnlock(meta, 'mana1') ? 2 : 0), income: hasUnlock(meta, 'gold2') ? 1 : 0,
    shopSize: SHOP_SIZE + (hasUnlock(meta, 'shop1') ? 1 : 0),
    kills: 0, captives: [], over: false, won: false, history: [],
  };
  // premier donjon déjà peuplé : un rat, un gobelin et une fosse à pics
  const [rat, gob, pics] = run.bench;
  run.rooms[0].s[2] = rat;
  run.rooms[1].s[0] = pics;
  run.rooms[1].s[2] = gob;
  run.bench = [];
  rollShop(run);
  run.wave = waveFor(seed, 1);
  return run;
}

const allCards = (run) => [...run.rooms.flatMap((r) => r.s.filter(Boolean)), ...run.bench];

export function rollShop(run) {
  const rng = new Rng(`${run.seed}|shop|${run.night}|${run.rerolls}`);
  const pool = [];
  for (const [table, w] of [[MONSTERS, 6], [TRAPS, 3], [OBJECTS, 1.4]]) {
    for (const [id, d] of Object.entries(table)) {
      if (d.boss || d.tier > (run.shopLevel || 1)) continue;
      // les cartes du niveau qu'on vient d'atteindre sortent un peu plus souvent
      const tierW = [0, 10, 8, 7, 6][d.tier] * (d.tier === (run.shopLevel || 1) && d.tier > 1 ? 1.3 : 1);
      pool.push([id, w * tierW]);
    }
  }
  const weights = Object.fromEntries(pool);
  run.shop = Array.from({ length: run.shopSize }, () => rng.weighted(weights));
}

/** Amélioration de la boutique (pendant la partie) : ouvre le niveau suivant et renouvelle la boutique gratuitement. */
export function shopUpgradeCost(run) {
  const next = SHOP_LEVELS[run.shopLevel || 1];
  return next ? Math.max(3, next.cost - (run.shopDiscount || 0)) : null;
}
export function upgradeShop(run) {
  const cost = shopUpgradeCost(run);
  if (cost === null) return 'La boutique est déjà au niveau maximum.';
  if (run.gold < cost) return 'Pas assez d’or.';
  run.gold -= cost;
  run.shopLevel = (run.shopLevel || 1) + 1;
  run.rerolls += 1;
  rollShop(run);
  return null;
}

export const rerollCost = () => 1;
export function reroll(run) {
  if (run.gold < rerollCost()) return 'Pas assez d’or.';
  run.gold -= rerollCost();
  run.rerolls += 1;
  rollShop(run);
  return null;
}

/** Achète la carte n° i de la boutique : elle va dans la réserve, puis les fusions sont faites. */
export function buy(run, i) {
  const id = run.shop[i];
  if (!id) return 'Déjà acheté.';
  const cost = cardDef(id).cost;
  if (run.gold < cost) return 'Pas assez d’or.';
  // la carte peut fusionner directement même si la réserve est pleine
  const same = allCards(run).filter((c) => c.id === id && c.star === 1).length;
  if (run.bench.length >= BENCH && same < 2) return 'Réserve pleine : placez ou vendez une carte.';
  run.gold -= cost;
  run.shop[i] = null;
  run.bench.push(newCard(id));
  return { merged: mergeAll(run) };
}

/** Trois cartes identiques de même rang fusionnent en une carte du rang supérieur (jusqu'à ★3). */
export function mergeAll(run) {
  const merged = [];
  for (let guard = 0; guard < 10; guard++) {
    const groups = {};
    for (const c of allCards(run)) if (c.star < 3) (groups[`${c.id}|${c.star}`] ||= []).push(c);
    const g = Object.values(groups).find((l) => l.length >= 3);
    if (!g) break;
    // on garde de préférence une carte déjà posée dans le donjon
    const onBoard = (c) => run.rooms.some((r) => r.s.includes(c));
    const sorted = [...g].sort((a, b) => onBoard(b) - onBoard(a));
    const [keep, ...rest] = sorted;
    for (const c of rest.slice(0, 2)) removeCard(run, c.uid);
    keep.star += 1;
    merged.push({ id: keep.id, star: keep.star, uid: keep.uid });
  }
  return merged;
}

function removeCard(run, uid) {
  const b = run.bench.findIndex((c) => c.uid === uid);
  if (b >= 0) { run.bench.splice(b, 1); return; }
  for (const r of run.rooms) { const k = r.s.findIndex((c) => c?.uid === uid); if (k >= 0) { r.s[k] = null; return; } }
}

export function findCard(run, uid) {
  const b = run.bench.findIndex((c) => c.uid === uid);
  if (b >= 0) return { where: 'bench', i: b, card: run.bench[b] };
  for (let r = 0; r < run.rooms.length; r++) {
    const k = run.rooms[r].s.findIndex((c) => c?.uid === uid);
    if (k >= 0) return { where: 'room', room: r, slot: k, card: run.rooms[r].s[k] };
  }
  return null;
}

/** Pose (ou déplace) une carte dans une salle ; la carte qui occupait la place est échangée. */
export function place(run, uid, room, slot) {
  const from = findCard(run, uid);
  if (!from || !run.rooms[room] || slot < 0 || slot >= SLOTS) return 'Emplacement invalide.';
  const there = run.rooms[room].s[slot];
  if (there?.uid === uid) return null;
  if (from.where === 'bench') {
    run.bench.splice(from.i, 1);
    if (there) run.bench.push(there);
  } else run.rooms[from.room].s[from.slot] = there || null;
  run.rooms[room].s[slot] = from.card;
  return null;
}

/** Remet une carte posée dans la réserve. */
export function unplace(run, uid) {
  const from = findCard(run, uid);
  if (!from || from.where !== 'room') return null;
  if (run.bench.length >= BENCH) return 'Réserve pleine.';
  run.rooms[from.room].s[from.slot] = null;
  run.bench.push(from.card);
  return null;
}

export function sell(run, uid) {
  const f = findCard(run, uid);
  if (!f) return 'Carte introuvable.';
  run.gold += sellValue(f.card);
  removeCard(run, uid);
  return null;
}

export const digCost = (run) => 4 + 2 * run.rooms.length;
export function dig(run) {
  if (run.rooms.length >= MAX_ROOMS) return 'Le donjon ne peut pas être plus profond.';
  if (run.gold < digCost(run)) return 'Pas assez d’or.';
  run.gold -= digCost(run);
  run.rooms.push(emptyRoom());
  return null;
}

export const REPAIR = { gold: 1, hp: 5 };
export function repair(run) {
  if (run.heart.hp >= run.heart.max) return 'Le Cœur est intact.';
  if (run.gold < REPAIR.gold) return 'Pas assez d’or.';
  run.gold -= REPAIR.gold;
  run.heart.hp = Math.min(run.heart.max, run.heart.hp + REPAIR.hp);
  return null;
}

/** Revenu de fin de nuit : base + intérêts (1 or par tranche de 10, au plus 3). */
export function incomeFor(run) {
  const base = 6 + Math.floor(run.night * 0.7) + (run.income || 0);
  const interest = Math.min(3, Math.floor(run.gold / 10));
  return { base, interest, total: base + interest };
}

/** Fin d'une nuit : butin, captifs, revenu, nuit suivante (ou fin de partie). */
export function endNight(run, res) {
  run.kills += res.kills;
  run.gold += res.bounty;
  run.heart.hp = Math.max(0, res.heartHp);
  const entry = { night: run.night, dmWin: res.dmWin, kills: res.kills, bounty: res.bounty, heartLost: res.heartLost };
  run.history.push(entry);
  run.captives.push(...res.captives);
  if (!res.dmWin && run.heart.hp <= 0) { run.over = true; run.won = false; return entry; }
  if (run.night >= NIGHTS) { run.over = true; run.won = true; return entry; }
  const inc = incomeFor(run);
  entry.income = inc;
  run.gold += inc.total;
  run.heart.hp = Math.min(run.heart.max, run.heart.hp + 4); // le Cœur se régénère un peu
  run.night += 1;
  run.rerolls = 0;
  rollShop(run);
  run.wave = waveFor(run.seed, run.night);
  return entry;
}

/** Âmes gagnées en fin de partie (monnaie des améliorations permanentes), même en cas de défaite. */
export function soulsFor(run) {
  const nights = run.history.filter((h) => h.dmWin).length;
  return Math.round((nights + Math.floor(run.kills / 5) + (run.won ? 10 : 0)) * (DIFFS[run.diff]?.souls || 1));
}

// ======================================================================
// Les vagues de héros
// ======================================================================
export const heroScale = (level) => 1 + 0.2 * (level - 1) + 0.012 * (level - 1) ** 2;
export function waveFor(seed, night) {
  const rng = new Rng(`${seed}|wave|${night}`);
  const n = night <= 2 ? 2 : night <= 5 ? 3 : night <= 9 ? 4 : 5;
  const level = 1 + Math.floor((night - 1) / 2);
  const classes = Object.keys(HEROES);
  const heroes = [];
  for (let i = 0; i < n; i++) {
    const classId = i === 0 && night >= 3 ? 'guerrier' : i === 1 && night >= 4 ? 'clerc' : rng.pick(classes);
    heroes.push({ name: rng.pick(HERO_NAMES), classId, level: Math.max(1, level - (i >= 3 ? 1 : 0)) });
  }
  const champions = night === NIGHTS ? 2 : night % 5 === 0 ? 1 : 0;
  for (let k = 0; k < champions; k++) {
    const h = heroes[k];
    h.champion = true;
    h.name = `${h.name} ${rng.pick(CHAMPION_TITLES)}`;
  }
  return { night, heroes };
}

// ======================================================================
// L'assaut
// ======================================================================
/**
 * dungeon : { rooms: [{ s: [carte|null] }], heart: { hp, max, atk }, spells, night }
 * heroes : [{ name, classId, level, champion }]
 * opts.ai : le maître est joué par l'ordinateur (raids, simulations).
 */
export function createAssault(dungeon, heroes, seed, { ai = false, mana, raid = false } = {}) {
  const hr = dungeon.heartRoom || {};
  const night = dungeon.night || 1;
  // raids : les captifs sont des vétérans (plus robustes), et le maître absent démarre sans mana
  const diff = (DIFFS[dungeon.diff]?.heroes || 1) * (raid ? RAID_BONUS : 1);
  if (raid) mana = 0;
  const s = {
    seed, tick: 0, t: 0, ai, night, power: 1 + 0.08 * (night - 1),
    nRooms: dungeon.rooms.length,
    rooms: dungeon.rooms.map((r) => ({ cards: r.s.map((c) => (c ? { id: c.id, star: c.star || 1 } : null)), fired: false })),
    heart: { hp: dungeon.heart.hp, max: dungeon.heart.max, atk: dungeon.heart.atk || 8, cd: 1.0, left: 0.6, vengeful: !!hr.vengeful },
    heartTraps: (hr.traps || []).filter((id) => HEART_TRAPS[id]), heartFired: false,
    heroes: heroes.map((h, i) => {
      const d = HEROES[h.classId] || HEROES.guerrier;
      const k = heroScale(h.level || 1) * (h.champion ? 2 : 1) * (night === 1 ? 0.75 : night === 2 ? 0.9 : 1) * diff; // premières nuits : des recrues
      const hp = Math.round(d.hp * k);
      return {
        u: `h${i}`, name: h.name, classId: h.classId, level: h.level || 1, champion: !!h.champion,
        hp, max: hp, atk: d.atk * heroScale(h.level || 1) * (h.champion ? 1.4 : 1) * diff, cd: d.cd, left: 0.4 + i * 0.25, armor: d.armor || 0,
        alive: true, burn: 0, poison: 0, stun: 0, fear: 0, frost: 0,
      };
    }),
    monsters: [],
    p: -1, mode: 'walk', wait: 0, cur: -1,
    mana: mana ?? 3, manaMax: MANA_MAX, spells: dungeon.spells || BASE_SPELLS, cast: [],
    frenzy: {}, events: [], log: [], over: false, dmWin: false, kills: 0, bounty: 0, captives: [], heartStart: dungeon.heart.hp,
  };
  s.rng = new Rng(`${seed}|assault`);
  dungeon.rooms.forEach((r, ri) => r.s.forEach((c, si) => {
    if (!c || CARD_KIND(c.id) !== 'monster') return;
    const d = MONSTERS[c.id];
    const m = STAR_MULT[c.star || 1];
    const hp = Math.round(d.hp * m);
    s.monsters.push({ u: `m${ri}_${si}`, id: c.id, star: c.star || 1, room: ri, slot: si, hp, max: hp, atk: d.atk * m, cd: d.cd, left: 0.3 + si * 0.2, armor: d.armor || 0, trait: d.trait, alive: true, rose: false, weak: 0 });
  }));
  // boss éclos des œufs : ils gardent la salle du Cœur (case n° nRooms) et grandissent avec les nuits
  const nr = dungeon.rooms.length;
  (hr.bosses || []).filter((id) => MONSTERS[id]?.boss).slice(0, 3).forEach((id, k) => {
    const d = MONSTERS[id];
    const g = 1 + 0.07 * (night - 1);
    const hp = Math.round(d.hp * g);
    s.monsters.push({ u: `m${nr}_${k}`, id, star: 1, room: nr, slot: k, boss: true, hp, max: hp, atk: d.atk * g, cd: d.cd, left: 0.5 + k * 0.3, armor: d.armor || 0, trait: d.trait, alive: true, rose: false, weak: 0 });
  });
  return s;
}

const ev = (s, e) => s.events.push({ ...e, t: s.t });
const say = (s, line) => { s.log.push(line); if (s.log.length > 30) s.log.shift(); };
const aliveHeroes = (s) => s.heroes.filter((h) => h.alive);
const roomMonsters = (s, r) => s.monsters.filter((m) => m.room === r && m.alive);
const roomHas = (s, r, id) => s.rooms[r]?.cards.find((c) => c?.id === id) || null;

/** Pièges permanents de la salle du Cœur (déblocages hr_*). */
const HEART_TRAPS = {
  hr_pics: (s, hs) => { for (const h of hs) hurtHero(s, h, 15 * s.power, 'heartTrap'); },
  hr_venin: (s, hs) => { for (const h of hs) h.poison = Math.max(h.poison, 10); },
  hr_givre: (s, hs) => { for (const h of hs) h.frost = Math.max(h.frost, 6); },
  hr_feu: (s, hs) => { for (const h of hs) h.burn = Math.max(h.burn, 8); },
};
export const BURN_TAKEN = 1.3; // brûlé : +30 % de dégâts subis
export const FROST_SLOW = 0.5; // gelé : frappe 2× moins vite

function hurtHero(s, h, dmg, src, extra = {}) {
  if (!h.alive) return 0;
  if (h.burn > 0 && src !== 'burn') dmg *= BURN_TAKEN;
  const n = Math.max(1, Math.round(dmg - h.armor));
  h.hp -= n;
  ev(s, { k: 'hit', a: src, b: h.u, n, ...extra });
  if (h.hp <= 0) {
    h.hp = 0; h.alive = false;
    s.kills += 1;
    s.bounty += h.champion ? 8 : 2 + Math.floor(h.level / 2);
    ev(s, { k: 'die', u: h.u });
    say(s, `☠️ ${h.name} tombe${h.champion ? ' : un champion de moins !' : '.'}`);
    if (h.champion || s.rng.chance(0.35)) s.captives.push({ name: h.name.split(' ')[0], classId: h.classId, heroLevel: h.level });
  }
  return n;
}

function hurtMonster(s, m, dmg, h, extra = {}) {
  if (!m.alive) return 0;
  if (m.trait === 'dodge' && s.rng.chance(0.35)) { ev(s, { k: 'miss', a: h.u, b: m.u }); return 0; }
  const armor = m.armor + (m.trait === 'stone' && m.hp > m.max / 2 ? 3 : 0);
  const n = Math.max(1, Math.round(dmg - armor));
  m.hp -= n;
  ev(s, { k: 'hit', a: h.u, b: m.u, n, ...extra });
  if (m.trait === 'thorns') hurtHero(s, h, Math.max(1, Math.round(n * 0.3)), m.u, { thorns: true });
  if (m.hp <= 0) {
    if (m.trait === 'undying' && !m.rose) {
      m.rose = true; m.hp = Math.round(m.max / 2);
      ev(s, { k: 'rise', u: m.u });
      say(s, `💀 ${MONSTERS[m.id].name} se relève !`);
    } else {
      m.hp = 0; m.alive = false;
      ev(s, { k: 'die', u: m.u });
    }
  }
  return n;
}

function fireTraps(s, r) {
  const room = s.rooms[r];
  if (room.fired) return;
  room.fired = true;
  room.cards.forEach((c, slot) => {
    if (!c || CARD_KIND(c.id) !== 'trap') return;
    const heroes = aliveHeroes(s);
    if (!heroes.length) return;
    const thief = heroes.find((h) => h.classId === 'voleur');
    if (thief && s.rng.chance(0.4)) { ev(s, { k: 'disarm', room: r, slot, u: thief.u }); say(s, `🗝️ ${thief.name} désamorce : ${TRAPS[c.id].name}.`); return; }
    const m = STAR_MULT[c.star] * s.power;
    ev(s, { k: 'trap', room: r, slot, id: c.id });
    say(s, `${TRAPS[c.id].icon} ${TRAPS[c.id].name} !`);
    if (c.id === 'pics') hurtHero(s, heroes[0], 10 * m, `t${r}_${slot}`);
    else if (c.id === 'rocher') hurtHero(s, heroes[0], 22 * m, `t${r}_${slot}`);
    else if (c.id === 'flammes') for (const h of heroes) { h.burn = Math.max(h.burn, 3 * (c.star >= 2 ? 1.5 : 1)); hurtHero(s, h, 5 * m, `t${r}_${slot}`); }
    else if (c.id === 'aiguilles') { hurtHero(s, heroes[0], 4 * m, `t${r}_${slot}`); heroes[0].poison = Math.max(heroes[0].poison, 8 * (c.star >= 2 ? 1.5 : 1)); }
    else if (c.id === 'givre') for (const h of heroes) h.frost = Math.max(h.frost, 5 * (c.star >= 2 ? 1.4 : 1));
    else if (c.id === 'braises') for (const h of heroes) h.burn = Math.max(h.burn, 7 * (c.star >= 2 ? 1.4 : 1));
    else if (c.id === 'gaz') for (const h of heroes) h.poison = Math.max(h.poison, 6 * (c.star >= 2 ? 1.5 : 1));
    else if (c.id === 'filet') { for (const h of heroes) h.stun = Math.max(h.stun, 3 * (c.star >= 2 ? 1.4 : 1)); s.wait = Math.max(s.wait, 1.5); }
    else if (c.id === 'glyphe') s.mana = Math.min(s.manaMax, s.mana + 4 * STAR_MULT[c.star]);
  });
  if (roomMonsters(s, r).some((m) => m.trait === 'ambush') && aliveHeroes(s).length) { s.wait = Math.max(s.wait, 2); say(s, '📦 Un coffre ? Les héros s’approchent pour le fouiller…'); }
  const chest = roomHas(s, r, 'coffre');
  if (chest && aliveHeroes(s).length) { s.wait = Math.max(s.wait, 3 * STAR_MULT[chest.star]); ev(s, { k: 'loot', room: r }); say(s, '💰 Les héros pillent le coffre-appât…'); }
}

function heroAct(s, h, inHeart) {
  const r = s.cur;
  const foes = roomMonsters(s, inHeart ? s.nRooms : r);
  let mult = h.fear > 0 ? 0.5 : 1;
  if (h.classId === 'clerc') {
    const hurt = aliveHeroes(s).filter((x) => x.hp < x.max * 0.7).sort((a, b) => a.hp / a.max - b.hp / b.max)[0];
    if (hurt) {
      const n = Math.round(3 + 1.2 * h.level);
      hurt.hp = Math.min(hurt.max, hurt.hp + n);
      ev(s, { k: 'heal', a: h.u, b: hurt.u, n });
      return;
    }
  }
  if (inHeart && !foes.length) {
    const n = Math.max(1, Math.round(h.atk * mult));
    s.heart.hp -= n;
    ev(s, { k: 'hit', a: h.u, b: 'heart', n });
    return;
  }
  if (!foes.length) return;
  if (h.classId === 'mage') {
    ev(s, { k: 'cast', a: h.u });
    for (const m of foes) hurtMonster(s, m, h.atk * mult * 0.85, h, { aoe: true });
    return;
  }
  const target = foes.find((m) => m.trait === 'taunt') || foes.sort((a, b) => a.slot - b.slot)[0];
  let crit = false;
  if (h.classId === 'voleur' && s.rng.chance(0.25)) { mult *= 2; crit = true; }
  const n = hurtMonster(s, target, h.atk * mult, h, crit ? { crit } : {});
  if (h.classId === 'necromancien' && n) { h.hp = Math.min(h.max, h.hp + Math.ceil(n / 2)); target.weak = 4; }
}

function monsterAct(s, m) {
  const heroes = aliveHeroes(s);
  if (!heroes.length) return;
  const sameRoom = roomMonsters(s, m.room);
  let dmg = m.atk * (m.weak > 0 ? 0.8 : 1);
  if (m.trait === 'gang') dmg += 2 * (sameRoom.filter((x) => x.id === 'gobelin').length - 1);
  const brasero = roomHas(s, m.room, 'brasero');
  if (brasero) dmg *= 1 + 0.3 * STAR_MULT[brasero.star];
  if (m.trait === 'stone' && m.hp <= m.max / 2) dmg *= 1.5;
  if (m.trait === 'ambush' && !m.sprung) { m.sprung = true; dmg *= 3; }
  if (m.trait === 'cleave') { ev(s, { k: 'atk', a: m.u }); for (const h of heroes) hurtHero(s, h, dmg * 0.75, m.u); return; }
  if (m.trait === 'queen') { ev(s, { k: 'atk', a: m.u }); for (const h of heroes) { hurtHero(s, h, dmg * 0.6, m.u); h.poison = Math.max(h.poison, 4); } return; }
  if (m.trait === 'breath') { ev(s, { k: 'atk', a: m.u }); for (const h of heroes) { h.burn = Math.max(h.burn, 4); hurtHero(s, h, dmg * 0.7, m.u); } return; }
  const target = m.trait === 'sly' ? [...heroes].sort((a, b) => a.hp - b.hp)[0] : heroes.find((h) => h.classId === 'guerrier') || s.rng.pick(heroes);
  ev(s, { k: 'atk', a: m.u, b: target.u });
  hurtHero(s, target, dmg, m.u);
  if (m.trait === 'venom') target.poison = Math.max(target.poison, 4);
  if (m.trait === 'sly') target.burn = Math.max(target.burn, 2);
  if (m.trait === 'gaze') target.fear = Math.max(target.fear, 3);
  if (m.trait === 'stun') target.stun = Math.max(target.stun, 1);
  if (m.trait === 'burn') target.burn = Math.max(target.burn, 3);
}

/** Un pas de simulation. */
export function stepAssault(s) {
  if (s.over) return s;
  const dt = DT;
  s.tick += 1; s.t += dt;
  s.mana = Math.min(s.manaMax, s.mana + 0.45 * dt);
  for (const k of Object.keys(s.frenzy)) { s.frenzy[k] -= dt; if (s.frenzy[k] <= 0) delete s.frenzy[k]; }
  const heroes = aliveHeroes(s);
  // effets dans la durée
  for (const h of heroes) {
    h.stun = Math.max(0, h.stun - dt); h.fear = Math.max(0, h.fear - dt); h.frost = Math.max(0, h.frost - dt);
    if (h.burn > 0) { h.burn -= dt; if (s.tick % 10 === 0) hurtHero(s, h, 2 * s.power, 'burn', { dot: 'burn' }); }
    if (h.poison > 0) { h.poison -= dt; if (s.tick % 10 === 5) hurtHero(s, h, 2 * s.power, 'poison', { dot: 'poison' }); }
  }
  for (const m of s.monsters) if (m.weak > 0) m.weak -= dt;

  if (s.mode === 'walk') {
    if (s.wait > 0) { s.wait -= dt; }
    else if (!heroes.some((h) => h.stun > 0)) {
      s.p += WALK * dt;
      const r = Math.floor(s.p);
      if (r !== s.cur && r >= 0 && s.p - r >= FIGHT_AT) {
        s.cur = r;
        if (r >= s.nRooms) {
          s.mode = 'heart'; s.p = r + FIGHT_AT; ev(s, { k: 'heartReached' }); say(s, '💔 Les héros atteignent le Cœur du donjon !');
          if (!s.heartFired) {
            s.heartFired = true;
            for (const id of s.heartTraps) { HEART_TRAPS[id](s, aliveHeroes(s)); ev(s, { k: 'heartTrap', id }); }
            if (roomMonsters(s, s.nRooms).length) say(s, '🥚 Les gardiens du Cœur se dressent devant eux !');
          }
        }
        else {
          s.p = r + FIGHT_AT;
          ev(s, { k: 'enter', room: r });
          fireTraps(s, r);
          if (roomMonsters(s, r).length) s.mode = 'fight';
        }
      }
    }
  } else if (s.mode === 'fight' || s.mode === 'heart') {
    const inHeart = s.mode === 'heart';
    if (s.wait > 0) s.wait -= dt;
    const slow = !inHeart && roomMonsters(s, s.cur).some((m) => m.trait === 'slow') ? 0.7 : 1;
    for (const h of aliveHeroes(s)) {
      if (h.stun > 0 || s.wait > 0) continue;
      h.left -= dt * slow * (h.frost > 0 ? FROST_SLOW : 1);
      if (h.left <= 0) { h.left += h.cd; heroAct(s, h, inHeart); }
    }
    if (!inHeart) {
      const r = s.cur;
      const altar = roomHas(s, r, 'autel');
      const aura = roomMonsters(s, r).filter((m) => m.trait === 'aura');
      for (const m of roomMonsters(s, r)) {
        if (altar) m.hp = Math.min(m.max, m.hp + 2 * STAR_MULT[altar.star] * dt);
        const spores = roomMonsters(s, r).filter((x) => x.trait === 'spores' && x !== m).length;
        if (spores) m.hp = Math.min(m.max, m.hp + 2 * spores * dt);
        m.left -= dt * (s.frenzy[r] ? 2 : 1);
        if (m.left <= 0) { m.left += m.cd; monsterAct(s, m); }
      }
      if (aura.length && s.tick % 10 === 0) for (const h of aliveHeroes(s)) hurtHero(s, h, 2 * aura.length, 'aura', { dot: 'burn' });
      if (!roomMonsters(s, r).length && aliveHeroes(s).length) {
        s.mode = 'walk';
        ev(s, { k: 'clear', room: r });
        const cleric = aliveHeroes(s).find((h) => h.classId === 'clerc');
        if (cleric) for (const h of aliveHeroes(s)) { const n = Math.round(h.max * 0.08); h.hp = Math.min(h.max, h.hp + n); ev(s, { k: 'heal', a: cleric.u, b: h.u, n }); }
      }
    } else {
      for (const m of roomMonsters(s, s.nRooms)) {
        m.left -= dt;
        if (m.left <= 0) { m.left += m.cd; monsterAct(s, m); }
      }
      s.heart.left -= dt;
      if (s.heart.left <= 0 && aliveHeroes(s).length) {
        s.heart.left += s.heart.cd;
        const targets = s.heart.vengeful ? aliveHeroes(s) : [s.rng.pick(aliveHeroes(s))];
        for (const t of targets) {
          ev(s, { k: 'atk', a: 'heart', b: t.u });
          hurtHero(s, t, s.heart.atk * s.power * (s.heart.vengeful ? 0.7 : 1), 'heart');
        }
      }
    }
  }
  if (s.ai) aiCast(s);
  if (!aliveHeroes(s).length) { s.over = true; s.dmWin = true; ev(s, { k: 'end', dmWin: true }); say(s, '🏆 Tous les héros sont tombés !'); }
  else if (s.heart.hp <= 0) { s.heart.hp = 0; s.over = true; s.dmWin = false; ev(s, { k: 'end', dmWin: false }); say(s, '💥 Le Cœur du donjon est brisé…'); }
  else if (s.tick > 6000) { s.over = true; s.dmWin = true; } // garde-fou (10 minutes de jeu)
  return s;
}

/** Peut-on lancer ce sort maintenant ? */
export function canCast(s, id) {
  const sp = SPELLS[id];
  if (!sp || s.over || !s.spells.includes(id) || s.mana < sp.mana) return false;
  if (s.p < 0) return false; // héros encore à la surface
  if (id === 'reveil') return s.mode !== 'heart' && s.monsters.some((m) => m.room === s.cur && !m.alive);
  if (id === 'frenesie') return s.mode === 'fight';
  return aliveHeroes(s).length > 0;
}

export function castSpell(s, id) {
  if (!canCast(s, id)) return false;
  const sp = SPELLS[id];
  s.mana -= sp.mana;
  s.cast.push({ tick: s.tick, id });
  ev(s, { k: 'spell', id, room: s.cur });
  say(s, `${sp.icon} ${sp.name} !`);
  const heroes = aliveHeroes(s);
  if (id === 'eboulement') for (const h of heroes) hurtHero(s, h, 10 * s.power, 'spell');
  else if (id === 'terreur') for (const h of heroes) h.fear = 5;
  else if (id === 'chaines') for (const h of heroes) h.stun = Math.max(h.stun, 2.5);
  else if (id === 'frenesie') s.frenzy[s.cur] = 6;
  else if (id === 'reveil') for (const m of s.monsters.filter((x) => x.room === s.cur && !x.alive)) { m.alive = true; m.hp = Math.round(m.max / 2); ev(s, { k: 'rise', u: m.u }); }
  else if (id === 'drain') { let tot = 0; for (const h of heroes) tot += hurtHero(s, h, 8 * s.power, 'spell'); s.heart.hp = Math.min(s.heart.max, s.heart.hp + tot); ev(s, { k: 'heal', a: 'spell', b: 'heart', n: tot }); }
  return true;
}

/** Le maître joué par l'ordinateur (raids, simulations) : règles simples. */
export function aiCast(s) {
  const heroes = aliveHeroes(s);
  if (!heroes.length) return;
  const fighting = s.mode === 'fight' || s.mode === 'heart';
  if (!fighting) return;
  if (s.mode === 'heart' && s.heart.hp < s.heart.max * 0.5 && castSpell(s, 'drain')) return;
  if (s.mode === 'heart' && castSpell(s, 'chaines')) return;
  if (s.mode === 'fight' && roomMonsters(s, s.cur).length >= 2 && s.mana >= 8 && castSpell(s, 'frenesie')) return;
  if (s.monsters.filter((m) => m.room === s.cur && !m.alive).length >= 2 && castSpell(s, 'reveil')) return;
  if (heroes.length >= 2 && s.mana >= 6) castSpell(s, 'eboulement');
}

/** Joue un assaut jusqu'au bout (rejoue les sorts enregistrés si on en donne). */
export function runAssault(dungeon, heroes, seed, { ai = true, casts = null, mana, raid = false } = {}) {
  const s = createAssault(dungeon, heroes, seed, { ai: ai && !casts, mana, raid });
  let k = 0;
  while (!s.over) {
    stepAssault(s);
    while (casts && k < casts.length && casts[k].tick <= s.tick) castSpell(s, casts[k++].id);
    s.events.length = 0;
  }
  return s;
}

/** Résultat d'un assaut, pour endNight. */
export function assaultResult(s) {
  return {
    dmWin: s.dmWin, kills: s.kills, bounty: s.bounty, heartHp: s.heart.hp, heartLost: Math.max(0, s.heartStart - s.heart.hp),
    captives: s.dmWin ? s.captives : s.captives.slice(0, 1), depth: Math.max(0, s.cur), total: s.nRooms,
  };
}

/** Donjon publié pour les raids (format Firestore : pas de tableaux imbriqués). */
export function publishable(run, name, best, heartRoom = null) {
  return {
    name: String(name).slice(0, 16), level: Math.max(1, Math.min(200, best || run.night)), night: run.night,
    rooms: run.rooms.map((r) => ({ s: r.s.map((c) => (c ? { id: c.id, star: c.star } : null)) })),
    heart: { hp: run.heart.max, max: run.heart.max, atk: run.heart.atk }, spells: run.spells,
    heartRoom: { bosses: [...(heartRoom?.bosses || [])], traps: [...(heartRoom?.traps || [])], vengeful: !!heartRoom?.vengeful },
  };
}

/** Donjon de l'ordinateur (adversaire des raids quand personne n'a publié). */
export function aiDungeon(seed, night = 4) {
  const rng = new Rng(`${seed}|ai-dungeon`);
  const n = Math.min(MAX_ROOMS, 3 + Math.floor(night / 2));
  const tier = night >= 9 ? 4 : night >= 6 ? 3 : night >= 3 ? 2 : 1;
  const mons = Object.entries(MONSTERS).filter(([, d]) => !d.boss && d.tier <= tier).map(([id]) => id);
  const traps = Object.entries(TRAPS).filter(([, d]) => d.tier <= tier && d.tier < 3).map(([id]) => id);
  const rooms = Array.from({ length: n }, (_, i) => ({
    s: [rng.chance(0.6) ? { id: rng.pick(traps), star: 1 } : null, { id: rng.pick(mons), star: 1 + (rng.chance(night / 20) ? 1 : 0) }, rng.chance(0.4 + night / 30) ? { id: rng.pick(mons), star: 1 } : null],
  }));
  const max = HEART_HP + night * 3;
  // les forteresses avancées ont elles aussi une salle du Cœur gardée
  const heartRoom = {
    bosses: night >= 14 ? ['reine_araignee', 'behemoth'] : night >= 10 ? ['reine_araignee'] : [],
    traps: ['hr_pics', 'hr_venin', 'hr_givre', 'hr_feu'].slice(0, Math.max(0, Math.floor((night - 3) / 3))),
  };
  return { name: 'Donjon de l’ordinateur', level: night, night, rooms, heart: { hp: max, max, atk: 5 }, heartRoom, spells: ['eboulement', 'terreur', 'chaines'], ai: true };
}

/** Héros de raid à partir des captifs. */
export const raidHeroes = (captives) => captives.map((c) => ({ name: c.name, classId: c.classId, level: c.heroLevel || 1 }));

/** Placement automatique (pour l'équilibrage et le mode « conseillé ») : achète et pose au mieux. */
export function autoBuild(run) {
  const score = (id) => (MONSTERS[id] ? 3 + MONSTERS[id].tier * 2 : TRAPS[id] ? 2 + TRAPS[id].tier : 1 + OBJECTS[id].tier);
  for (let guard = 0; guard < 20; guard++) {
    // améliorer la boutique dès qu'il reste de quoi acheter derrière
    const up = shopUpgradeCost(run);
    if (up !== null && run.night >= 2 * (run.shopLevel || 1) - 1 && run.gold >= up + 4) { upgradeShop(run); continue; }
    // creuser si le donjon est plein et qu'on a de l'or
    const free = run.rooms.flatMap((r, ri) => r.s.map((c, si) => (c ? null : [ri, si])).filter(Boolean));
    if (!free.length && run.gold >= digCost(run) + 2 && run.rooms.length < MAX_ROOMS) { dig(run); continue; }
    const pick = run.shop.map((id, i) => [id, i]).filter(([id]) => id && cardDef(id).cost <= run.gold)
      .sort((a, b) => score(b[0]) - score(a[0]) || allCards(run).filter((c) => c.id === b[0]).length - allCards(run).filter((c) => c.id === a[0]).length)[0];
    if (pick && run.bench.length < BENCH) { buy(run, pick[1]); continue; }
    if (run.gold >= 3 && run.heart.hp < run.heart.max * 0.6) { repair(run); continue; }
    break;
  }
  // poser la réserve : monstres au fond des salles, pièges devant, objets au milieu
  for (const c of [...run.bench]) {
    const kind = CARD_KIND(c.id);
    const pref = kind === 'trap' ? [0, 1, 2] : kind === 'object' ? [1, 0, 2] : [2, 1, 0];
    let done = false;
    for (let ri = 0; ri < run.rooms.length && !done; ri++) for (const si of pref) if (!run.rooms[ri].s[si]) { place(run, c.uid, ri, si); done = true; break; }
  }
}

export { COLS, SLOTS, MAX_ROOMS, NIGHTS, BENCH };
