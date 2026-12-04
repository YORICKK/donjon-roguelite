// Progression entre les runs (le Sanctuaire) : chaque run, même perdue, rapporte des éclats.
// Les éclats achètent des talents (arbre à 3 branches) et ouvrent le Grimoire (sorts épiques et légendaires
// qui peuvent ensuite tomber en butin). Mourir rend donc les runs suivantes plus fortes.
import { TILES } from './wheel.js';

// ---------- Arbre de talents du Mage : chaque nœud demande le précédent de sa branche ----------
// Effets par héros : maxHp, dmg, luck, upgrades (tuiles de départ améliorées), healAfter
// Effets de groupe : goldStart, potions, startRelic, startRelicId, goldMult, shardMult
export const TALENT_BRANCHES = {
  puissance: { name: 'Puissance', icon: '🔥', color: '#ff7a3a' },
  survie: { name: 'Survie', icon: '🛡️', color: '#5fb8e6' },
  fortune: { name: 'Fortune', icon: '💰', color: '#e3b25a' },
};

export const TALENTS = {
  pu1: { branch: 'puissance', name: 'Étincelle intérieure', desc: '+1 dégât à chaque sort', cost: 5, dmg: 1 },
  pu2: { branch: 'puissance', name: 'Maîtrise élémentaire', desc: 'Une tuile de départ améliorée (+)', cost: 10, upgrades: 1, req: 'pu1' },
  pu3: { branch: 'puissance', name: 'Concentration', desc: '+1 chance sur la roue', cost: 18, luck: 1, req: 'pu2' },
  pu4: { branch: 'puissance', name: 'Virtuose', desc: 'Deux tuiles de départ améliorées de plus', cost: 28, upgrades: 2, req: 'pu3' },
  pu5: { branch: 'puissance', name: 'Archimagie', desc: '+2 dégâts à chaque sort', cost: 45, dmg: 2, req: 'pu4' },
  su1: { branch: 'survie', name: 'Robustesse', desc: '+3 PV max', cost: 5, maxHp: 3 },
  su2: { branch: 'survie', name: 'Trousse de voyage', desc: '+1 potion de soin au départ', cost: 10, potions: 1, req: 'su1' },
  su3: { branch: 'survie', name: 'Régénération', desc: 'Soigne 2 PV après chaque combat gagné', cost: 18, healAfter: 2, req: 'su2' },
  su4: { branch: 'survie', name: 'Peau de pierre', desc: '+5 PV max', cost: 28, maxHp: 5, req: 'su3' },
  su5: { branch: 'survie', name: 'Seconde chance', desc: 'Commence avec le Phylactère (évite une mort)', cost: 45, startRelicId: 'r_phylactere', req: 'su4' },
  fo1: { branch: 'fortune', name: 'Bourse garnie', desc: '+15 or au départ', cost: 5, goldStart: 15 },
  fo2: { branch: 'fortune', name: 'Chasseur d’éclats', desc: '+25 % d’éclats à chaque run', cost: 10, shardMult: 0.25, req: 'fo1' },
  fo3: { branch: 'fortune', name: 'Héritage', desc: 'Une relique au hasard au départ', cost: 20, startRelic: 1, req: 'fo2' },
  fo4: { branch: 'fortune', name: 'Marchandage', desc: '+20 % d’or', cost: 28, goldMult: 0.2, req: 'fo3' },
  fo5: { branch: 'fortune', name: 'Fortune du destin', desc: 'Une relique de départ de plus', cost: 45, startRelic: 1, req: 'fo4' },
};

/** Somme d'un effet sur une liste de talents (ids). */
export function talentSum(ids, key) {
  let n = 0;
  for (const id of ids || []) {
    const v = TALENTS[id]?.[key];
    if (typeof v === 'number') n += v;
  }
  return n;
}

export const ownedTalents = (profile) => Object.keys(profile?.talents || {}).filter((id) => TALENTS[id]);

/** Un talent peut-il être acheté ? (pas déjà pris, le précédent est pris, assez d'éclats) */
export function talentState(profile, id) {
  const t = TALENTS[id];
  const have = profile?.talents || {};
  if (have[id]) return 'owned';
  if (t.req && !have[t.req]) return 'locked';
  return (profile?.shards || 0) >= t.cost ? 'buyable' : 'poor';
}

// ---------- Grimoire : les sorts épiques et légendaires doivent être appris pour tomber en butin ----------
export const GRIMOIRE_COST = { epique: 8, legendaire: 15 };
export const grimoireLocked = (id) => !!TILES[id]?.school && !TILES[id]?.upgradeOf && !!GRIMOIRE_COST[TILES[id]?.rarity];
export const grimoireSpells = () => Object.keys(TILES).filter(grimoireLocked);
export const learnedSpells = (profile) => Object.keys(profile?.grimoire || {}).filter((id) => profile.grimoire[id]);

// ---------- Éclats gagnés à la fin d'un run ----------
/**
 * Éclats d'un run : salles traversées, ennemis vaincus, gardiens, profondeur, victoire ; × pactes et talents.
 * Une défaite rapporte quand même (moins qu'une victoire).
 */
export function shardsFor(game, { pactMult = 0, talentMult = 0 } = {}) {
  if (!game) return 0;
  const rooms = Math.max(0, (game.roomIndex || 0));
  const base = rooms + (game.kills || 0) * 0.5 + (game.elites || 0) * 3 + (game.bosses || 0) * 6 + (game.outcome === 'victory' ? 8 : 0);
  return Math.max(1, Math.round(base * (1 + pactMult + talentMult)));
}
