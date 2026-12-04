// Tests des règles (node --test). Simule des runs complets (carte, salles, boutique, niveaux)
// avec des votes automatiques.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  generateMap, createGame, getChoices, tallyVotes, resolveChoice, advance, finishLevelUp, keptLoot, votersFor,
  nextNodes, previewChoice, computeCharacter,
} from '../src/core/engine.js';
import { Rng } from '../src/core/rng.js';
import { LEVELS } from '../src/data/levels.js';
const players = {
  a: { name: 'Alice', classId: 'guerrier', equipped: [] },
  b: { name: 'Bob', classId: 'mage', equipped: ['grimoire_use'] },
};

test('la carte est déterministe, connexe, et finit par le boss', () => {
  for (const level of LEVELS) {
    const m1 = generateMap('abc', level.id);
    assert.deepEqual(m1, generateMap('abc', level.id));
    assert.equal(m1.floors.length, level.rooms + 1);
    assert.equal(m1.floors.at(-1)[0].type, 'boss');
    for (let f = 0; f < m1.floors.length - 1; f++) {
      for (const n of m1.floors[f]) assert.ok(n.next.length >= 1, `porte sans issue ${n.id}`);
      for (const n of m1.floors[f + 1]) assert.ok(m1.floors[f].some((p) => p.next.includes(n.id)), `porte inaccessible ${n.id}`);
    }
  }
});

test('vote majoritaire, égalité tranchée par l\'hôte, choix désactivés ignorés', () => {
  const choices = [{ id: 'x' }, { id: 'y' }, { id: 'z', disabled: true }];
  const rng = new Rng('t');
  assert.equal(tallyVotes({ a: 'y', b: 'y', c: 'x' }, choices, 'c', rng), 'y');
  assert.equal(tallyVotes({ a: 'x', c: 'y' }, choices, 'c', rng), 'y');
  assert.notEqual(tallyVotes({ a: 'z' }, choices, 'c', rng), 'z');
});

function playRun(seed, levelId) {
  let g = createGame(seed, levelId, players);
  const stats = { shops: 0, buys: 0, levelups: 0, elites: 0, uses: 0 };
  for (let steps = 0; g.phase !== 'over'; steps++) {
    assert.ok(steps < 800, 'run infini');
    const rng = new Rng(`${seed}|${steps}`);
    if (g.phase === 'levelup') {
      stats.levelups++;
      const picks = {};
      for (const [uid, offer] of Object.entries(g.offers)) picks[uid] = rng.pick(offer);
      g = finishLevelUp({ ...g, picks }, seed);
      continue;
    }
    if (g.phase === 'result') { g = advance(g, seed); continue; }
    const choices = getChoices(g, players);
    assert.ok(choices.filter((c) => !c.disabled).length > 0, `aucun choix en phase ${g.phase}`);
    assert.ok(choices.length <= 5, `${choices.length} choix proposés (max 5) en phase ${g.phase}`);
    stats.maxChoices = Math.max(stats.maxChoices || 0, choices.length);
    for (const c of choices) {
      const p = previewChoice(g, players, c);
      if (p) assert.ok(p.chance >= 0.05 && p.chance <= 0.95);
    }
    const allowed = choices.filter((c) => !c.disabled);
    // Bot : achète quand il peut, sinon choix au hasard (sans fuir trop souvent)
    let pick = allowed.find((c) => c.id.startsWith('buy:')) || rng.pick(allowed.filter((c) => c.id !== 'fuir') || allowed);
    if (!pick) pick = allowed[0];
    if (g.phase === 'path' && nextNodes(g).some((n) => n.type === 'shop')) stats.shops++;
    if (pick.id.startsWith('buy:')) stats.buys++;
    if (pick.id.startsWith('use:')) stats.uses++;
    const votes = Object.fromEntries(votersFor(g, players).map((u) => [u, pick.id]));
    g = resolveChoice(g, players, tallyVotes(votes, choices, 'a', rng), seed);
    if (g.rooms[g.roomIndex].type === 'elite' && g.round === 0 && g.phase === 'vote') stats.elites++;
    assert.ok(g.gold >= 0, 'or négatif');
    for (const m of Object.values(g.party)) assert.ok(m.hp >= 0 && m.hp <= m.maxHp, 'PV hors limites');
  }
  return { g, stats };
}

test('des runs complets se terminent, avec boutiques, niveaux, objets valides', () => {
  const outcomes = { victory: 0, defeat: 0 };
  const total = { shops: 0, buys: 0, levelups: 0, elites: 0, uses: 0 };
  for (let s = 0; s < 150; s++) {
    for (const level of LEVELS) {
      const { g, stats } = playRun(`seed${s}`, level.id);
      outcomes[g.outcome]++;
      for (const k of Object.keys(total)) total[k] += stats[k];
      for (const id of g.loot) assert.ok(ITEMS[id], `objet inconnu ${id}`);
      if (g.outcome === 'defeat') assert.ok(keptLoot(g).length <= 1);
    }
  }
  assert.ok(outcomes.victory > 0 && outcomes.defeat > 0, JSON.stringify(outcomes));
  assert.ok(total.levelups > 0 && total.buys > 0 && total.elites > 0 && total.uses > 0, JSON.stringify(total));
  console.log('Issues :', outcomes, 'Systèmes :', total);
});

import { EVENTS } from '../src/data/events.js';
import { CONSUMABLES } from '../src/data/run.js';
import { CLASSES } from '../src/data/classes.js';

const EFFECT_KEYS = new Set(['sacrifice', 'relic', 'upgrade', 'study', 'studyBoost', 'purge', 'curseTile', 'text', 'damage', 'damageAll', 'heal', 'gold', 'loot', 'lootBoost', 'xp', 'poison', 'poisonAll', 'bless',
  'item', 'maxHp', 'refreshSkills', 'flag', 'unflag', 'curse', 'cleanse', 'reveal', 'next', 'cure', 'companion', 'companionBoost']);

test('contenu des événements cohérent', () => {
  const all = Object.values(EVENTS).flat();
  const ids = new Set(all.map((e) => e.id));
  assert.equal(ids.size, all.length, 'identifiants d’événements en double');
  for (const ev of all) {
    for (const c of ev.choices) {
      assert.ok(c.safe || (c.stat && c.dc), `${ev.id}/${c.id} : ni jet ni safe`);
      if (c.class) assert.ok(CLASSES[c.class], `${ev.id}/${c.id} : classe inconnue`);
      for (const eff of [c.success, c.fail].filter(Boolean)) {
        for (const k of Object.keys(eff)) assert.ok(EFFECT_KEYS.has(k), `${ev.id}/${c.id} : effet inconnu ${k}`);
        if (eff.next) assert.ok(ids.has(eff.next), `${ev.id}/${c.id} : enchaînement vers ${eff.next} introuvable`);
        if (eff.item) assert.ok(CONSUMABLES[eff.item], `${ev.id}/${c.id} : consommable inconnu`);
      }
      if (!c.safe) assert.ok(c.fail, `${ev.id}/${c.id} : jet sans effet d'échec`);
    }
  }
  // Chaque événement caché est atteignable par un enchaînement
  const targets = new Set(all.flatMap((e) => e.choices.flatMap((c) => [c.success?.next, c.fail?.next])).filter(Boolean));
  for (const ev of all.filter((e) => e.hidden)) assert.ok(targets.has(ev.id), `${ev.id} caché mais jamais atteint`);
  // Assez de variété par biome et par type
  for (const level of LEVELS) {
    for (const [type, list] of Object.entries(EVENTS)) {
      const pool = list.filter((e) => !e.hidden && (!e.themes || e.themes.includes(level.theme)));
      assert.ok(pool.length >= 3, `${level.theme}/${type} : seulement ${pool.length} événements`);
    }
  }
});

test('fils rouges : un allié libéré affaiblit le boss, la déesse soigne', () => {
  let g = createGame('arc', 1, players);
  const withAlly = structuredClone(g);
  withAlly.flags = { allie: true, faveur: true };
  // on saute directement au boss
  const bossNode = g.map.floors.at(-1)[0];
  const go = (state) => { const s = structuredClone(state); s.nodeId = g.map.floors.at(-2)[0].id; s.phase = 'path'; return resolveChoice(s, players, `go:${bossNode.id}`, 'arc'); };
  const plain = go(g);
  for (const m of Object.values(withAlly.party)) m.hp = 3;
  const ally = go(withAlly);
  assert.ok(ally.enemy.hp < plain.enemy.hp, 'le boss devrait être affaibli');
  assert.ok(Object.values(ally.party).every((m) => m.hp === 9), 'la déesse soigne de 6');
  assert.equal(ally.intro.length, 2);
});

test('jamais plus de 5 choix, même à 4 héros avec un sac plein', () => {
  const four = {
    a: { name: 'A', classId: 'guerrier', equipped: [] }, b: { name: 'B', classId: 'mage', equipped: [] },
    c: { name: 'C', classId: 'voleur', equipped: [] }, d: { name: 'D', classId: 'clerc', equipped: [] },
  };
  for (let s = 0; s < 60; s++) {
    let g = createGame(`full${s}`, 1 + (s % 3), four);
    g.bag = { potion_soin: 2, bombe: 2, eau_benite: 1, parchemin_fuite: 1 };
    for (const m of Object.values(g.party)) m.hp = Math.ceil(m.maxHp / 3);
    for (let step = 0; step < 6 && g.phase !== 'over'; step++) {
      if (g.phase === 'result') { g = advance(g, 'x'); continue; }
      if (g.phase === 'levelup') { g = finishLevelUp(g, 'x'); continue; }
      const choices = getChoices(g, four);
      assert.ok(choices.length <= 5, `${choices.length} choix`);
      const ids = choices.map((c) => c.id);
      if (g.phase === 'vote' && g.enemy) assert.ok(ids.includes('roue'), 'la roue reste toujours proposée');
      if (g.phase === 'vote' && g.enemy && Object.values(g.party).some((m) => m.alive && m.hp / m.maxHp <= 0.4)) assert.ok(ids.includes('use:potion_soin'), 'potion proposée quand le groupe est blessé');
      g = resolveChoice(g, four, choices.find((c) => !c.disabled).id, `full${s}`);
    }
  }
});

import { ITEMS } from '../src/data/items.js';

test('compagnons : pouvoirs en jeu et obtention', () => {
  const pp = (pet) => ({ a: { name: 'A', classId: 'guerrier', equipped: [], companion: pet }, b: { name: 'B', classId: 'mage', equipped: [] } });
  const enterFight = (P, seed, levelId = 3) => {
    let g = createGame(seed, levelId, P);
    const n = g.map.floors[0][0];
    n.room = { type: 'combat', enemyId: 'ogre', shape: { w: 10, d: 10, pillars: 0, torches: 2 } };
    return resolveChoice(g, P, `go:${n.id}`, seed);
  };
  // Dragon : souffle à l'entrée du combat
  const withDragon = enterFight(pp('pet_dragon'), 'd1');
  const without = enterFight(pp(null), 'd1');
  assert.ok(withDragon.enemy.hp < without.enemy.hp, 'le dragon doit brûler l\'ennemi');
  assert.ok(withDragon.intro.some((l) => l.includes('dragonnet')));
  // Ours : +4 PV et coups atténués
  const bearGame = createGame('b1', 1, pp('pet_ours'));
  const plainGame = createGame('b1', 1, pp(null));
  assert.equal(bearGame.party.a.maxHp, plainGame.party.a.maxHp + 4);
  // Loup : mord au moins une fois sur plusieurs tours
  let bites = 0;
  for (let k = 0; k < 30; k++) {
    const g = enterFight(pp('pet_loup'), `w${k}`);
    const r = resolveChoice(g, pp('pet_loup'), 'roue', `w${k}`);
    if (r.lastResult.pets.some((p) => p.kind === 'bite')) bites++;
  }
  assert.ok(bites > 3 && bites < 25, `morsures : ${bites}/30`);
  // Un compagnon n'est jamais tiré comme objet ordinaire, mais bien par l'événement
  for (let k = 0; k < 200; k++) {
    for (const lv of [1, 2, 3]) {
      const g = createGame(`c${k}`, lv, pp(null));
      assert.ok(!g.loot.some((id) => ITEMS[id].companion));
    }
  }
  let found = 0;
  for (let k = 0; k < 40; k++) {
    let g = createGame(`ev${k}`, 1, pp(null));
    const n = g.map.floors[0][0];
    n.room = { type: 'npc', eventId: 'animal_blesse', shape: { w: 10, d: 10, pillars: 0, torches: 2 } };
    g = resolveChoice(g, pp(null), `go:${n.id}`, `ev${k}`);
    g.gold = 10;
    g = resolveChoice(g, pp(null), 'nourrir', `ev${k}`);
    if (g.loot.some((id) => ITEMS[id].companion)) found++;
  }
  assert.equal(found, 40, 'nourrir l\'animal donne toujours un compagnon');
});

test('variantes chromatiques : environ 1 fois sur 10, même pouvoir', async () => {
  const { rollCompanion } = await import('../src/core/engine.js');
  let shiny = 0;
  const N = 4000;
  for (let k = 0; k < N; k++) if (ITEMS[rollCompanion(new Rng(`s${k}`), 3)].shiny) shiny++;
  assert.ok(shiny / N > 0.07 && shiny / N < 0.13, `taux chromatique ${(shiny / N * 100).toFixed(1)} %`);
  for (const [id, it] of Object.entries(ITEMS)) {
    if (!it.shiny) continue;
    const base = ITEMS[it.variantOf];
    assert.equal(it.power, base.power, `${id} : même pouvoir`);
    assert.equal(it.rarity, base.rarity);
    assert.equal(it.model, base.model);
  }
});

test('niveau de héros permanent : paliers, bonus cumulés et effet en run', async () => {
  const { heroLevel, heroBonus, HERO_XP, HERO_MAX } = await import('../src/data/heroes.js');
  assert.equal(heroLevel(0), 1);
  assert.equal(heroLevel(HERO_XP[1] - 1), 1);
  assert.equal(heroLevel(HERO_XP[1]), 2);
  assert.equal(heroLevel(1e6), HERO_MAX);
  const max = heroBonus('guerrier', HERO_MAX);
  assert.deepEqual(max, { stats: { for: 2 }, hp: 8, dmg: 2, luck: 1 });
  const base = computeCharacter('mage', [], [], null, 1);
  const lv10 = computeCharacter('mage', [], [], null, HERO_MAX);
  assert.equal(lv10.maxHp - base.maxHp, 8);
  assert.equal(lv10.stats.int - base.stats.int, 2);
  const g = createGame('hero', 1, { a: { name: 'A', classId: 'clerc', equipped: [], heroLevel: 4 } });
  assert.equal(g.party.a.maxHp, computeCharacter('clerc').maxHp + 4);
});

test('roue de combat : 2 lancers, roue de départ commune, tuiles limitées aux exemplaires', async () => {
  const { STARTER_WHEEL, sanitizeWheel, WHEEL_SIZE, TILES, classStarterWheel } = await import('../src/data/wheel.js');
  // la roue est validée selon l'inventaire : pas plus d'exemplaires que possédés, sinon « Raté »
  const w = sanitizeWheel(['t_hache', 't_hache', 't_hache'], { t_hache: 2 });
  assert.equal(w.length, WHEEL_SIZE);
  assert.deepEqual(w.slice(0, 3), ['t_hache', 't_hache', 't_rate']);
  assert.deepEqual(sanitizeWheel([]), STARTER_WHEEL);
  // en combat : chaque héros vivant lance sa roue 2 fois (plus avec « Encore ! »)
  const P = { a: { name: 'A', classId: 'guerrier', equipped: [] }, b: { name: 'B', classId: 'clerc', equipped: [], wheel: Array(12).fill('t_encore') } };
  let g = createGame('wheel', 1, P);
  const n = g.map.floors[0][0];
  n.room = { type: 'combat', enemyId: 'ogre', shape: { w: 10, d: 10, pillars: 0, torches: 2 } };
  g = resolveChoice(g, P, `go:${n.id}`, 'wheel');
  assert.deepEqual(g.party.a.wheel, classStarterWheel('guerrier'), 'roue de départ avec ulti par défaut');
  assert.ok(getChoices(g, P).some((c) => c.id === 'roue'));
  const r = resolveChoice(g, P, 'roue', 'wheel').lastResult;
  const spins = Object.fromEntries(r.spins.map((s) => [s.uid, s.picks]));
  assert.equal(spins.a.length, 2);
  assert.equal(spins.b.length, 8, '« Encore ! » relance jusqu\'à 8 fois au maximum');
  // une roue pleine de parades bloque toujours l'attaque normale
  const G = { a: { name: 'A', classId: 'guerrier', equipped: [], wheel: Array(12).fill('t_parade') } };
  for (let k = 0; k < 20; k++) {
    let h = createGame(`g${k}`, 1, G);
    const m = h.map.floors[0][0];
    m.room = { type: 'combat', enemyId: 'ogre', shape: { w: 10, d: 10, pillars: 0, torches: 2 } };
    h = resolveChoice(h, G, `go:${m.id}`, `g${k}`);
    h.enemy.intent = 'attack';
    const after = resolveChoice(h, G, 'roue', `g${k}`);
    assert.equal(after.party.a.hp, h.party.a.hp, 'la parade bloque');
  }
  assert.ok(Object.values(TILES).every((t) => t.kind && t.name && t.icon));
});

test('ultis : chaque classe a sa tuile, sa roue apparaît et tourne plusieurs fois', async () => {
  const { classStarterWheel, ULT_WHEELS, TILES, sanitizeWheel } = await import('../src/data/wheel.js');
  for (const cls of Object.keys(CLASSES)) {
    assert.ok(classStarterWheel(cls).includes(`ult_${cls}`), `${cls} reçoit son ulti`);
    // l'ulti d'une autre classe n'est pas accepté
    const other = cls === 'mage' ? 'guerrier' : 'mage';
    assert.equal(sanitizeWheel(Array(8).fill(`ult_${other}`), null, cls)[0], 't_rate');
  }
  assert.ok(ULT_WHEELS.assassin.spins > ULT_WHEELS.berserker.spins, 'l\'assassin lance beaucoup plus');
  // une roue pleine d'ultis : la roue spéciale tourne à chaque fois
  const P = { a: { name: 'A', classId: 'voleur', equipped: [], wheel: Array(12).fill('ult_voleur') } };
  let g = createGame('ult', 1, P);
  const n = g.map.floors[0][0];
  n.room = { type: 'combat', enemyId: 'ogre', shape: { w: 10, d: 10, pillars: 0, torches: 2 } };
  g = resolveChoice(g, P, `go:${n.id}`, 'ult');
  const r = resolveChoice(g, P, 'roue', 'ult').lastResult;
  const sp = r.spins[0];
  assert.equal(sp.ults.length, 2, 'deux tuiles ulti = deux roues spéciales');
  for (const u of sp.ults) { assert.equal(u.wheel, 'assassin'); assert.ok(u.picks.length >= 7); }
  assert.ok(r.lines.some((l) => l.includes("Roue de l'assassin")));
  assert.ok(Object.values(TILES).filter((t) => t.ultOnly).every((t) => t.kind && t.icon));
});

test('jackpot : un lancer de plus et un multiplicateur qui double à chaque jackpot', async () => {
  const { MAX_SPINS, TILES, WHEEL_SIZE } = await import('../src/data/wheel.js');
  const wheel = Array(WHEEL_SIZE).fill('t_jackpot'); wheel[0] = 't_epee'; wheel[1] = 't_epee';
  for (let k = 0; k < 15; k++) {
    const P = { a: { name: 'A', classId: 'guerrier', equipped: [], wheel } };
    let g = createGame(`jp${k}`, 1, P);
    const n = g.map.floors[0][0];
    n.room = { type: 'combat', enemyId: 'ogre', shape: { w: 10, d: 10, pillars: 0, torches: 2 } };
    g = resolveChoice(g, P, `go:${n.id}`, `jp${k}`);
    const r = resolveChoice(g, P, 'roue', `jp${k}`).lastResult;
    const picks = r.spins[0].picks;
    const j = picks.filter((i) => TILES[wheel[i]].kind === 'jackpot').length;
    assert.equal(picks.length, Math.min(MAX_SPINS, 2 + j), 'chaque jackpot ajoute un lancer');
    if (j) assert.ok(r.lines.some((l) => l.includes(`×${2 ** j}`)), `multiplicateur ×${2 ** j}`);
  }
});

test('mode infini : escalier après le boss, descente, butin des étages assuré', async () => {
  const { ENDLESS_START, getLevel } = await import('../src/data/levels.js');
  const map = generateMap('inf', ENDLESS_START);
  const last = map.floors[map.floors.length - 1][0];
  const boss = map.floors[map.floors.length - 2][0];
  assert.equal(last.type, 'stairs');
  assert.deepEqual(boss.next, [last.id]);
  assert.ok(getLevel(ENDLESS_START + 5).enemyScale > getLevel(ENDLESS_START).enemyScale, 'plus dur en descendant');
  // On se place directement dans la salle de l'escalier
  let g = createGame('inf', ENDLESS_START, players);
  g = resolveChoice({ ...g, nodeId: boss.id }, players, `go:${last.id}`, 'inf');
  assert.deepEqual(getChoices(g, players).map((c) => c.id), ['descend', 'retreat']);
  g.loot = ['dague_rouillee', 'epee_runique'];
  g.banked = 2;
  g.party.b.alive = false;
  const down = resolveChoice(g, players, 'descend', 'inf');
  assert.equal(down.levelId, ENDLESS_START + 1);
  assert.equal(down.phase, 'path');
  assert.equal(down.rooms.length, 1);
  assert.ok(down.party.b.alive, 'les morts reviennent à l’étage suivant');
  // Défaite plus bas : le butin des étages finis est gardé + le plus rare de l'étage en cours
  const lost = { ...down, loot: [...down.loot, 'bottes_cuir', 'cape_ombre'], outcome: 'defeat' };
  assert.deepEqual(keptLoot(lost), ['dague_rouillee', 'epee_runique', 'cape_ombre']);
  const out = advance(resolveChoice(g, players, 'retreat', 'inf'), 'inf');
  assert.equal(out.outcome, 'victory');
  assert.equal(out.phase, 'over');
});

test('sbires : un par joueur en plus, relève avec dégâts en trop, fuite à la mort du boss', () => {
  const trio = {
    a: { name: 'A', classId: 'guerrier', equipped: [] },
    b: { name: 'B', classId: 'mage', equipped: [] },
    c: { name: 'C', classId: 'clerc', equipped: [] },
  };
  const enter = (type) => {
    const g = createGame('pack', 2, trio);
    const node = g.map.floors.flat().find((n) => n.room.type === type);
    return resolveChoice({ ...g, map: { floors: [[node]] } }, trio, `go:${node.id}`, 'pack');
  };
  let g = enter('combat');
  assert.ok(g.pack.length >= 2, `au moins 2 sbires pour 3 joueurs (${g.pack.length})`);
  assert.deepEqual(g.rooms[g.roomIndex].pack, g.pack.map((m) => m.id), 'la scène connaît les sbires');
  // le poison achève le chef : le 1er sbire prend la relève et encaisse le surplus
  const first = g.pack[0];
  const t = resolveChoice({ ...g, enemy: { ...g.enemy, hp: 1, poison: 2, poisonDmg: 1 } }, trio, 'roue', 'pack');
  assert.equal(t.lastResult.roomDone, false, 'la salle continue tant que des sbires sont debout');
  assert.ok(t.enemy.slot >= 0, 'un sbire est devant');
  assert.ok(t.pack.length < g.pack.length);
  if (t.enemy.slot === 0) assert.ok(t.enemy.hp < first.hp || t.lastResult.lines.some((l) => l.includes('relève')));
  // boss vaincu : ses sbires s'enfuient, la salle est finie
  const b = enter('boss');
  assert.ok(b.pack.length >= 2);
  const end = resolveChoice({ ...b, enemy: { ...b.enemy, hp: 1, poison: 2, poisonDmg: 5 } }, trio, 'roue', 'pack');
  assert.equal(end.lastResult.roomDone, true);
  assert.equal(end.pack.length, 0);
  assert.ok(end.lastResult.lines.some((l) => l.includes('enfuient')));
});

test('mode infini : après le boss, chaque héros copie une tuile pour le reste du run', async () => {
  const { ENDLESS_START } = await import('../src/data/levels.js');
  const { copyOffers } = await import('../src/core/engine.js');
  const duo = { a: { name: 'A', classId: 'guerrier', equipped: [] }, b: { name: 'B', classId: 'mage', equipped: [] } };
  let g = createGame('copy', ENDLESS_START, duo);
  const boss = g.map.floors[g.map.floors.length - 2][0];
  g = resolveChoice({ ...g, map: { floors: [[boss]] } }, duo, `go:${boss.id}`, 'copy');
  // le boss (et ses sbires) tombent sous le poison pendant le tour
  g = resolveChoice({ ...g, enemy: { ...g.enemy, hp: 1, poison: 2, poisonDmg: 5 } }, duo, 'roue', 'copy');
  assert.equal(g.lastResult.roomDone, true);
  assert.equal(g.pendingCopy, true);
  g.xp = 0; g.plevel = 1; // pas de montée de niveau ici : on va droit à la copie
  g = advance(g, 'copy');
  assert.equal(g.phase, 'levelup');
  assert.equal(g.offerKind, 'copy');
  const offer = g.offers.a;
  assert.deepEqual(offer, copyOffers(g.party.a));
  assert.ok(!offer.includes('t_rate'), 'on ne copie pas un « Raté »');
  const before = [...g.party.a.wheel];
  const pick = offer[0];
  const done = finishLevelUp({ ...g, picks: { a: pick } }, 'copy');
  const after = done.party.a.wheel;
  assert.equal(after.filter((x) => x === pick).length, before.filter((x) => x === pick).length + 1, 'une copie de plus');
  assert.equal(after.filter((x) => x === 't_rate').length, before.filter((x) => x === 't_rate').length - 1, 'un « Raté » remplacé');
  assert.equal(done.party.b.wheel.length, 12, 'B a reçu une copie au hasard');
  assert.equal(done.phase, 'path');
  assert.equal(done.pendingCopy, false);
  assert.deepEqual(duo.a.wheel, undefined, 'la roue du profil n’est pas touchée');
});

test('mode infini : montée de niveau puis Miroir — deux étapes distinctes pour l’hôte (partie bloquée sinon)', async () => {
  const { ENDLESS_START } = await import('../src/data/levels.js');
  const { stepKey } = await import('../src/core/engine.js');
  const { XP_LEVELS } = await import('../src/data/run.js');
  const solo = { a: { name: 'A', classId: 'guerrier', equipped: [] } };
  let g = createGame('chain', ENDLESS_START, solo);
  const boss = g.map.floors[g.map.floors.length - 2][0];
  g = resolveChoice({ ...g, map: { floors: [[boss]] } }, solo, `go:${boss.id}`, 'chain');
  g = resolveChoice({ ...g, enemy: { ...g.enemy, hp: 1, poison: 2, poisonDmg: 5 } }, solo, 'roue', 'chain');
  assert.equal(g.pendingCopy, true);
  g.xp = XP_LEVELS[g.plevel]; // le boss fait aussi monter de niveau
  g = advance(g, 'chain');
  assert.equal(g.offerKind, 'boon');
  const boonKey = stepKey(g);
  g = finishLevelUp({ ...g, picks: { a: g.offers.a[0] } }, 'chain');
  assert.equal(g.phase, 'levelup');
  assert.equal(g.offerKind, 'copy');
  assert.notEqual(stepKey(g), boonKey, 'l’hôte doit voir le Miroir comme une nouvelle étape');
  g = finishLevelUp({ ...g, picks: { a: g.offers.a[0] } }, 'chain');
  assert.equal(g.phase, 'path');
});

test('mode auto : choisit toujours un choix valide, descend ou remonte à l’escalier', async () => {
  const { chooseVote, pickBoon } = await import('../src/core/autoplay.js');
  const { ENDLESS_START } = await import('../src/data/levels.js');
  // un run entier joué par le mode auto : chaque vote doit être un choix proposé
  let g = createGame('auto', 1, players);
  for (let i = 0; i < 400 && g.phase !== 'over'; i++) {
    if (g.phase === 'result') { g = advance(g, 'auto'); continue; }
    if (g.phase === 'levelup') {
      const picks = {};
      for (const [u, o] of Object.entries(g.offers)) { picks[u] = pickBoon(players[u].classId, o); assert.ok(Object.values(o).includes(picks[u])); }
      g = finishLevelUp({ ...g, picks }, 'auto');
      continue;
    }
    const choices = getChoices(g, players);
    const id = chooseVote(g, players, choices);
    assert.ok(choices.some((c) => c.id === id && !c.disabled), `choix valide (${id})`);
    g = resolveChoice(g, players, id, 'auto');
  }
  assert.equal(g.phase, 'over');
  // escalier : descend en bonne santé, remonte à bout de forces
  const map = generateMap('st', ENDLESS_START);
  const boss = map.floors[map.floors.length - 2][0], st = map.floors[map.floors.length - 1][0];
  let s = createGame('st', ENDLESS_START, players);
  s = resolveChoice({ ...s, map, nodeId: boss.id }, players, `go:${st.id}`, 'st');
  assert.equal(chooseVote(s, players, getChoices(s, players)), 'descend');
  for (const m of Object.values(s.party)) m.hp = 1;
  assert.equal(chooseVote(s, players, getChoices(s, players)), 'retreat');
});

test('Mage : écoles de sorts (brûlure, froid, gel, Fracas, Combustion, Résonance, zone)', async () => {
  const { WHEEL_SIZE, TILES, classStarterWheel } = await import('../src/data/wheel.js');
  const fight = (wheel, seed = 'mage', enemyPatch = {}, players = 1) => {
    const P = {};
    for (let i = 0; i < players; i++) P['m' + i] = { name: 'M' + i, classId: 'mage', equipped: [], wheel };
    let g = createGame(seed, 1, P);
    const n = g.map.floors[0][0];
    n.room = { type: 'combat', enemyId: 'ogre', shape: { w: 10, d: 10, pillars: 0, torches: 2 } };
    g = resolveChoice(g, P, `go:${n.id}`, seed);
    g.enemy = { ...g.enemy, hp: 999, maxHp: 999, ...enemyPatch };
    return { g, P, after: resolveChoice(g, P, 'roue', seed) };
  };
  const full = (id) => Array(WHEEL_SIZE).fill(id);
  // le Mage démarre avec sa roue d'écoles
  assert.ok(classStarterWheel('mage').every((id) => TILES[id]));
  assert.ok(TILES['t_feu++'] && TILES['t_feu++'].base > TILES['t_feu+'].base && TILES['t_feu+'].base > TILES.t_feu.base, 'améliorations + et ++');
  // Feu : 2 lancers de Trait de feu → brûlure, et Combustion au 2e
  let { after } = fight(full('t_feu'));
  assert.ok(JSON.stringify(after.lastResult).includes('Combustion'), 'deux sorts de feu : Combustion');
  // Givre : Prison de glace gèle → l'ennemi ne frappe pas
  let g;
  ({ g, after } = fight(full('t_gel'), 'gel', { intent: 'attack' }));
  assert.ok(after.lastResult.lines.some((l) => l.includes('est gelé')), 'l’ennemi gelé perd son action');
  assert.equal(after.party.m0.hp, g.party.m0.hp, 'aucun dégât reçu');
  // Foudre sur un ennemi glacé : Fracas
  ({ after } = fight(full('t_eclair'), 'fracas', { chill: 2 }));
  assert.ok(JSON.stringify(after.lastResult).includes('Fracas'));
  assert.equal(after.enemy.chill || 0, 0, 'le Fracas brise le froid');
  // Arcane : Résonance au 2e projectile
  ({ after } = fight(full('t_projectile'), 'reso'));
  assert.ok(JSON.stringify(after.lastResult).includes('🔮+2'));
  // Brûlure : persiste et brûle en fin de tour
  ({ after } = fight(full('t_etincelle'), 'burn'));
  assert.ok(after.enemy.burn >= 0);
  assert.ok(after.lastResult.lines.some((l) => l.includes('brûle')));
});

test('tenues du mage : déblocage par exploits, tenue de départ par défaut, palette de roue', async () => {
  const { SKINS, unlockedSkins, currentSkin, skinWheel, DEFAULT_SKIN } = await import('../src/data/skins.js');
  assert.deepEqual(unlockedSkins({}), [DEFAULT_SKIN], 'au départ, seule la tenue de l’Académie');
  assert.ok(unlockedSkins({ runs: 5 }).includes('braise'), '5 runs, même perdues : Pyromancien');
  assert.ok(unlockedSkins({ wins: 1 }).includes('givre'));
  assert.equal(unlockedSkins({ runs: 30, wins: 6, bestDepth: 5, heroXp: { mage: 1e6 } }).length, Object.keys(SKINS).length);
  assert.equal(currentSkin({ skins: { mage: 'dore' } }), DEFAULT_SKIN, 'une tenue verrouillée n’est pas portée');
  assert.equal(currentSkin({ wins: 6, skins: { mage: 'dore' } }), 'dore');
  for (const id of Object.keys(SKINS)) {
    const w = skinWheel(id);
    assert.equal(w.seg.length, 2);
    assert.equal(w.rim.length, 4);
  }
  assert.deepEqual(skinWheel('inconnu'), SKINS[DEFAULT_SKIN].wheel);
});

test('runs variées : pactes, talents, reliques, forge, malédictions, bibliothèque', async () => {
  const { RELICS } = await import('../src/data/relics.js');
  const { TILES } = await import('../src/data/wheel.js');
  const P = { a: { name: 'A', classId: 'mage', equipped: [], talents: { su1: true, fo1: true, fo2: true, fo3: true, pu1: true, pu2: true } } };
  // pacte maudit : 2 malédictions dans la roue ; talents : PV, or, relique, amélioration
  const base = createGame('pacte', 1, { a: { name: 'A', classId: 'mage', equipped: [] } });
  const g = createGame('pacte', 1, P, { pacts: ['p_maudit', 'p_vigueur'] });
  assert.equal(g.party.a.wheel.filter((id) => id === 't_maudit').length, 2, 'deux malédictions');
  assert.equal(g.party.a.maxHp, base.party.a.maxHp + 3, 'Robustesse : +3 PV');
  assert.equal(g.gold, 15, 'Bourse garnie');
  assert.equal(g.relics.length, 1, 'Héritage : une relique');
  assert.ok(g.party.a.wheel.some((id) => id.endsWith('+')), 'une tuile de départ améliorée');
  assert.ok(RELICS[g.relics[0]]);
  // effets d'événement : forge, bibliothèque, purification, relique
  const fake = (type, eventId, choiceId) => {
    const h = createGame('ev', 1, P, { pacts: ['p_maudit'] });
    const n = h.map.floors[0][0];
    n.room = { type, eventId, shape: { w: 10, d: 10, pillars: 0, torches: 2 } };
    const in1 = resolveChoice(h, P, `go:${n.id}`, 'ev');
    return { before: in1, after: resolveChoice(in1, P, choiceId, 'ev') };
  };
  let { before, after } = fake('forge', 'forge_abandonnee', 'forge_seul');
  const ups = (w) => w.join('').split('+').length - 1; // niveaux d'amélioration cumulés
  assert.equal(ups(after.party.a.wheel), ups(before.party.a.wheel) + 1, 'la forge améliore un sort');
  ({ before, after } = fake('library', 'bibliotheque_engloutie', 'purifier_b'));
  assert.equal(after.party.a.wheel.filter((id) => id === 't_maudit').length, 0, 'purification');
  ({ before, after } = fake('altar', 'autel_sang', 'sacrifier'));
  assert.equal(after.relics.length, before.relics.length + 1, 'l’autel donne une relique');
  assert.ok(after.party.a.hp < before.party.a.hp, 'contre des PV');
  ({ before, after } = fake('library', 'bibliotheque_engloutie', 'etudier'));
  assert.ok(after.party.a.wheel.filter((id) => TILES[id]?.school).length > before.party.a.wheel.filter((id) => TILES[id]?.school).length, 'de nouveaux sorts');
});

test('Sanctuaire : éclats à chaque run (même perdue), talents en chaîne, grimoire qui filtre le butin', async () => {
  const { shardsFor, talentState, TALENTS, grimoireSpells, grimoireLocked } = await import('../src/data/meta.js');
  const { rollLoot } = await import('../src/core/engine.js');
  const { Rng } = await import('../src/core/rng.js');
  const lost = shardsFor({ roomIndex: 3, kills: 2, outcome: 'defeat' });
  const won = shardsFor({ roomIndex: 6, kills: 6, bosses: 1, outcome: 'victory' });
  assert.ok(lost >= 1 && won > lost, `défaite ${lost}, victoire ${won}`);
  assert.ok(shardsFor({ roomIndex: 6, kills: 6, bosses: 1, outcome: 'victory' }, { pactMult: 0.5 }) > won, 'les pactes rapportent plus');
  assert.equal(talentState({ shards: 100 }, 'pu2'), 'locked', 'il faut le talent précédent');
  assert.equal(talentState({ shards: 100, talents: { pu1: true } }, 'pu2'), 'buyable');
  assert.equal(talentState({ shards: 1 }, 'pu1'), 'poor');
  assert.equal(Object.keys(TALENTS).length, 15);
  // sans grimoire, aucun sort verrouillé ne tombe ; avec, il peut tomber
  const locked = grimoireSpells();
  assert.ok(locked.length >= 8 && locked.every(grimoireLocked));
  const drops = new Set();
  for (let i = 0; i < 400; i++) drops.add(rollLoot(new Rng(`g${i}`), 6, 2, true, []));
  assert.ok(![...drops].some((id) => locked.includes(id)), 'grimoire vide : pas de sort épique ou légendaire');
  const learned = new Set();
  for (let i = 0; i < 400; i++) learned.add(rollLoot(new Rng(`g${i}`), 6, 2, true, [locked[0], locked[1]]));
  assert.ok([...learned].some((id) => id === locked[0] || id === locked[1]), 'un sort appris peut tomber');
});

test('Maître du donjon : budget, assaut déterministe (rejouable), récompenses et captifs', async () => {
  const DM = await import('../src/core/dungeonmaster.js');
  const profile = { dm: { level: 3 } };
  const cat = DM.dmCatalog(profile);
  const lay = DM.smartLayout(profile, 'test');
  assert.equal(DM.validateLayout(lay, profile), null, 'le donjon conseillé est valide');
  assert.ok(DM.layoutCost(lay) <= cat.budget);
  assert.ok(DM.validateLayout({ rooms: Array(cat.slots).fill({ kind: 'elite', id: cat.monsters[0] }), boss: lay.boss }, profile), 'trop de salles refusé');
  const heroes = DM.heroParty('seed-1', 3);
  const a = DM.simulateRaid(lay, heroes, 'seed-1', { levelId: DM.raidLevelId(3) });
  const b = DM.simulateRaid(lay, heroes, 'seed-1', { levelId: DM.raidLevelId(3), keepFrames: false });
  assert.deepEqual([a.depth, a.dmWin, a.reached], [b.depth, b.dmWin, b.reached], 'même graine, même assaut (replay des raids)');
  assert.ok(a.frames.length > 3 && a.total === lay.rooms.length + 1);
  // sur plusieurs assauts, le maître gagne parfois et perd parfois
  let wins = 0;
  for (let i = 0; i < 20; i++) wins += DM.simulateRaid(lay, DM.heroParty(`s${i}`, 3), `s${i}`, { levelId: DM.raidLevelId(3), keepFrames: false }).dmWin ? 1 : 0;
  assert.ok(wins > 0 && wins < 20, `maître : ${wins}/20 victoires`);
  // récompenses : XP, niveau, éclats, captifs
  const p = { shards: 0, dm: { level: 1, xp: 0 } };
  const res = { dmWin: true, total: 5, reached: 1, depth: 2, fallen: [{ name: 'X', classId: 'guerrier', heroLevel: 1 }] };
  const rw = DM.raidRewards(res);
  DM.applyRaidRewards(p, res, rw);
  assert.equal(p.dm.captives.length, 1);
  assert.ok(p.shards > 0 && (p.dm.xp > 0 || p.dm.level > 1));
});
