// Données du mode « Maître du donjon » : un jeu de défense de donjon à part entière.
// Le donjon est vu en coupe : des salles creusées sur plusieurs étages, reliées par des escaliers, et le Cœur
// au fond. Chaque nuit, une vague de héros descend depuis la surface. Entre deux nuits, on achète des cartes
// (monstres, pièges, objets) à la boutique, on les place dans les salles, et trois cartes identiques fusionnent.

export const COLS = 3; // salles par étage
export const SLOTS = 3; // emplacements par salle
export const MAX_ROOMS = 11; // 4 étages : 11 salles + le Cœur
export const START_ROOMS = 3;
export const NIGHTS = 15; // survivre à 15 nuits = victoire
export const BENCH = 6; // cartes en réserve
export const SHOP_SIZE = 5;
export const MANA_MAX = 10;

/**
 * Monstres. hp/atk au rang ★1, cd : secondes entre deux coups. tier : niveau de boutique requis (1 à 4, voir SHOP_LEVELS).
 * model : modèle Blender (enemies.glb). trait : capacité spéciale (voir engine.js).
 */
export const MONSTERS = {
  rat_geant: { name: 'Rat géant', icon: '🐀', tier: 1, cost: 2, hp: 14, atk: 3, cd: 0.8, trait: 'swift', desc: 'Rapide : frappe très souvent.' },
  gobelin: { name: 'Gobelin', icon: '👺', tier: 1, cost: 3, hp: 18, atk: 4, cd: 1.1, trait: 'gang', desc: 'Meute : +2 dégâts par autre gobelin dans la salle.' },
  squelette: { name: 'Squelette', icon: '💀', tier: 1, cost: 3, hp: 20, atk: 4, cd: 1.2, trait: 'undying', desc: 'Se relève une fois à mi-vie.' },
  spectre: { name: 'Spectre', icon: '👻', tier: 2, cost: 5, hp: 22, atk: 6, cd: 1.3, trait: 'dodge', desc: 'Intangible : esquive 35 % des coups.' },
  ogre: { name: 'Ogre', icon: '👹', tier: 2, cost: 6, hp: 62, atk: 9, cd: 2.0, trait: 'stun', desc: 'Coup de massue : étourdit sa cible 1 s.' },
  salamandre: { name: 'Salamandre', icon: '🦎', tier: 2, cost: 5, hp: 26, atk: 4, cd: 1.0, trait: 'burn', desc: 'Brûlure : 2 dégâts/s pendant 3 s.' },
  chevalier_vide: { name: 'Chevalier du vide', icon: '🛡️', tier: 3, cost: 8, hp: 74, atk: 8, cd: 1.4, armor: 2, trait: 'taunt', desc: 'Rempart : armure 2, les héros le frappent en premier.' },
  meduse: { name: 'Méduse spectrale', icon: '🦑', tier: 3, cost: 7, hp: 36, atk: 6, cd: 1.3, trait: 'slow', desc: 'Engourdit : les héros frappent 30 % moins vite.' },
  gardien_cristal: { name: 'Gardien de cristal', icon: '💠', tier: 3, cost: 9, hp: 92, atk: 7, cd: 1.8, armor: 3, trait: 'thorns', desc: 'Épines : renvoie 30 % des dégâts reçus.' },
  demon_lave: { name: 'Démon de lave', icon: '😈', tier: 4, cost: 10, hp: 78, atk: 11, cd: 1.6, trait: 'aura', desc: 'Fournaise : brûle tous les héros de la salle (2/s).' },
  horreur_astrale: { name: 'Horreur astrale', icon: '🐙', tier: 4, cost: 12, hp: 88, atk: 12, cd: 1.9, trait: 'cleave', desc: 'Tentacules : frappe tous les héros à la fois.' },
  araignee: { name: 'Araignée des cryptes', icon: '🕷️', tier: 1, cost: 3, hp: 16, atk: 3, cd: 0.9, trait: 'venom', desc: 'Venin : empoisonne sa cible (2 dégâts/s pendant 4 s).' },
  myconide: { name: 'Myconide', icon: '🍄', tier: 2, cost: 4, hp: 32, atk: 3, cd: 1.4, trait: 'spores', desc: 'Spores : soigne les autres monstres de la salle (2 PV/s).' },
  mimique: { name: 'Mimique', icon: '📦', tier: 2, cost: 5, hp: 40, atk: 7, cd: 1.5, trait: 'ambush', desc: 'Embuscade : les héros la fouillent 2 s, puis son premier coup fait triple dégâts.' },
  diablotin: { name: 'Diablotin', icon: '😈', tier: 3, cost: 6, hp: 30, atk: 6, cd: 1.0, trait: 'sly', desc: 'Fourbe : frappe le héros le plus fragile et l’enflamme.' },
  gargouille: { name: 'Gargouille', icon: '🗿', tier: 3, cost: 7, hp: 56, atk: 7, cd: 1.5, armor: 1, trait: 'stone', desc: 'Pierre : armure +3 tant qu’elle a plus de la moitié de ses PV, puis frappe 50 % plus fort.' },
  oeil_neant: { name: 'Œil du néant', icon: '👁️', tier: 4, cost: 11, hp: 70, atk: 9, cd: 1.6, trait: 'gaze', desc: 'Regard du néant : chaque coup terrifie sa cible (−50 % de dégâts pendant 3 s).' },
  // Boss nés des œufs de la salle du Cœur (voir EGGS) : jamais en boutique.
  reine_araignee: { name: 'Reine-araignée', icon: '🕷️', boss: true, tier: 9, cost: 0, hp: 190, atk: 9, cd: 1.3, armor: 1, trait: 'queen', desc: 'Couvée : mord tous les héros et les empoisonne.' },
  behemoth: { name: 'Béhémoth', icon: '🐗', boss: true, tier: 9, cost: 0, hp: 330, atk: 16, cd: 1.8, armor: 3, trait: 'stun', desc: 'Charge : coups dévastateurs qui étourdissent, armure 3.' },
  wyrm: { name: 'Wyrm du néant', icon: '🐉', boss: true, tier: 9, cost: 0, hp: 430, atk: 13, cd: 1.6, armor: 2, trait: 'breath', desc: 'Souffle : brûle tous les héros (brûlé : +30 % de dégâts subis).' },
};

/** Pièges : ils se déclenchent quand les héros entrent dans la salle (une fois par nuit). */
export const TRAPS = {
  pics: { name: 'Fosse à pics', tier: 1, cost: 2, icon: '🗡️', desc: '10 dégâts au premier héros.', model: 'trap_spikes' },
  filet: { name: 'Filet', tier: 1, cost: 3, icon: '🕸️', desc: 'Immobilise les héros 3 s.', model: 'trap_net' },
  flammes: { name: 'Jet de flammes', tier: 1, cost: 4, icon: '🔥', desc: '5 dégâts à tous, brûlés 3 s (+30 % de dégâts subis).', model: 'trap_flame' },
  aiguilles: { name: 'Aiguilles empoisonnées', tier: 1, cost: 3, icon: '🧪', desc: '4 dégâts au premier héros, empoisonné 8 s.', model: 'trap_needles' },
  rocher: { name: 'Rocher roulant', tier: 2, cost: 5, icon: '🌑', desc: '22 dégâts au premier héros.', model: 'trap_boulder' },
  gaz: { name: 'Gaz toxique', tier: 2, cost: 5, icon: '☠️', desc: 'Tous les héros empoisonnés 6 s (2 dégâts/s).', model: 'trap_gas' },
  givre: { name: 'Piège de givre', tier: 2, cost: 4, icon: '❄️', desc: 'Tous les héros gelés 5 s : ils frappent 2× moins vite.', model: 'trap_frost' },
  glyphe: { name: 'Glyphe de mana', tier: 3, cost: 3, icon: '🔷', desc: 'Vous rend 4 points de mana.', model: 'trap_glyph' },
  braises: { name: 'Lit de braises', tier: 3, cost: 5, icon: '♨️', desc: 'Tous les héros brûlés 7 s : 2 dégâts/s et +30 % de dégâts subis.', model: 'trap_embers' },
};

/** Objets : effets passifs sur la salle. */
export const OBJECTS = {
  brasero: { name: 'Brasero de guerre', tier: 1, cost: 4, icon: '🏮', desc: 'Monstres de la salle : +30 % de dégâts.', model: 'obj_brazier' },
  autel: { name: 'Autel de sang', tier: 2, cost: 4, icon: '🩸', desc: 'Monstres de la salle : régénèrent 2 PV/s.', model: 'obj_altar' },
  coffre: { name: 'Coffre-appât', tier: 2, cost: 2, icon: '💰', desc: 'Les héros s’arrêtent 3 s pour le piller.', model: 'obj_chest' },
};

export const CARD_KIND = (id) => (MONSTERS[id] ? 'monster' : TRAPS[id] ? 'trap' : OBJECTS[id] ? 'object' : null);
export const cardDef = (id) => MONSTERS[id] || TRAPS[id] || OBJECTS[id] || null;
export const cardIcon = (id) => cardDef(id)?.icon || '?';
export const STAR_MULT = [0, 1, 1.8, 3.2]; // ★1, ★2, ★3
/** Prix de revente : moitié de ce que la carte a coûté (3 copies par étoile). */
export const sellValue = (c) => Math.max(1, Math.floor((cardDef(c.id)?.cost || 1) * 3 ** ((c.star || 1) - 1) / 2));

/** Sorts du maître : lancés pendant l'assaut sur la salle où se trouvent les héros. */
export const SPELLS = {
  eboulement: { name: 'Éboulement', icon: '☄️', mana: 4, desc: '10 dégâts à tous les héros.' },
  terreur: { name: 'Terreur', icon: '😱', mana: 3, desc: 'Héros : −50 % de dégâts pendant 5 s.' },
  reveil: { name: 'Réveil des morts', icon: '💀', mana: 5, desc: 'Relève les monstres tombés de la salle.', unlock: 'sp_reveil' },
  chaines: { name: 'Chaînes d’ombre', icon: '⛓️', mana: 3, desc: 'Immobilise les héros 2,5 s.', unlock: 'sp_chaines' },
  frenesie: { name: 'Frénésie', icon: '💢', mana: 4, desc: 'Monstres de la salle : frappent 2× plus vite 6 s.', unlock: 'sp_frenesie' },
  drain: { name: 'Drain d’âme', icon: '👻', mana: 6, desc: '8 dégâts à chaque héros, soigne le Cœur d’autant.', unlock: 'sp_drain' },
};
export const BASE_SPELLS = ['eboulement', 'terreur'];

/** Héros attaquants (modèles de heroes.glb). */
export const HEROES = {
  guerrier: { name: 'Guerrier', hp: 44, atk: 6, cd: 1.2, armor: 1, desc: 'Provoque les monstres, armure 1.' },
  voleur: { name: 'Voleuse', hp: 28, atk: 5, cd: 0.75, desc: 'Désamorce 40 % des pièges, coups critiques.' },
  clerc: { name: 'Clerc', hp: 30, atk: 3, cd: 1.7, desc: 'Soigne le héros le plus blessé.' },
  mage: { name: 'Mage', hp: 24, atk: 4, cd: 1.6, desc: 'Ses sorts touchent tous les monstres.' },
  necromancien: { name: 'Nécromancien', hp: 28, atk: 4, cd: 1.3, desc: 'Draine la vie, affaiblit les monstres.' },
};
export const HERO_NAMES = ['Aldric', 'Brune', 'Cassian', 'Dahlia', 'Edwin', 'Fenna', 'Gaspard', 'Hilde', 'Ivo', 'Jorah', 'Kaelen', 'Lyra', 'Maël', 'Nora', 'Oswin', 'Pia', 'Quentin', 'Rose', 'Sven', 'Tilda'];
export const CHAMPION_TITLES = ['le Hardi', 'la Lame', 'le Juste', 'l’Inflexible', 'la Lumière', 'Tueur de dragons'];

/** Améliorations permanentes achetées avec les âmes (gagnées à chaque partie, même perdue). */
export const UNLOCKS = {
  // Sorts
  sp_chaines: { group: 'spells', name: 'Chaînes d’ombre', icon: '⛓️', cost: 5, desc: 'Nouveau sort : immobilise les héros.' },
  sp_reveil: { group: 'spells', name: 'Réveil des morts', icon: '💀', cost: 8, req: 'sp_chaines', desc: 'Nouveau sort : relève les monstres tombés.' },
  sp_frenesie: { group: 'spells', name: 'Frénésie', icon: '💢', cost: 8, desc: 'Nouveau sort : les monstres frappent 2× plus vite.' },
  sp_drain: { group: 'spells', name: 'Drain d’âme', icon: '👻', cost: 14, req: 'sp_frenesie', desc: 'Nouveau sort : blesse les héros et soigne le Cœur.' },
  // Salle du Cœur (la salle finale) : le Cœur, ses pièges et le nid des œufs de boss
  heart1: { group: 'heart', name: 'Cœur robuste', icon: '❤️', cost: 4, desc: 'Le Cœur a +15 PV.' },
  heart2: { group: 'heart', name: 'Cœur de pierre', icon: '❤️', cost: 10, req: 'heart1', desc: 'Le Cœur a encore +15 PV et frappe plus fort.' },
  heart3: { group: 'heart', name: 'Cœur vengeur', icon: '❤️', cost: 18, req: 'heart2', desc: 'Le Cœur frappe tous les héros à la fois.' },
  hr_pics: { group: 'heart', name: 'Herse du sanctuaire', icon: '🗡️', cost: 6, trap: true, desc: 'Salle du Cœur : 15 dégâts à chaque héros qui y entre.' },
  hr_venin: { group: 'heart', name: 'Racines venimeuses', icon: '🧪', cost: 8, trap: true, desc: 'Salle du Cœur : les héros sont empoisonnés 10 s.' },
  hr_givre: { group: 'heart', name: 'Brume glacée', icon: '❄️', cost: 9, trap: true, req: 'hr_pics', desc: 'Salle du Cœur : les héros sont gelés 6 s.' },
  hr_feu: { group: 'heart', name: 'Fournaise du Cœur', icon: '🔥', cost: 12, trap: true, req: 'hr_venin', desc: 'Salle du Cœur : les héros sont brûlés 8 s.' },
  nest1: { group: 'heart', name: 'Nid d’œuf', icon: '🥚', cost: 6, desc: 'Un emplacement d’œuf de boss dans la salle du Cœur.' },
  nest2: { group: 'heart', name: 'Deuxième nid', icon: '🥚', cost: 14, req: 'nest1', desc: 'Un deuxième emplacement d’œuf.' },
  nest3: { group: 'heart', name: 'Troisième nid', icon: '🥚', cost: 24, req: 'nest2', desc: 'Un troisième emplacement d’œuf.' },
  // Économie
  gold1: { group: 'eco', name: 'Trésor caché', icon: '💰', cost: 5, desc: '+3 or au début de chaque partie.' },
  gold2: { group: 'eco', name: 'Dîme des ténèbres', icon: '💰', cost: 12, req: 'gold1', desc: '+1 or de revenu à chaque nuit.' },
  room1: { group: 'eco', name: 'Fouisseurs', icon: '⛏️', cost: 9, desc: 'Une salle de plus au départ.' },
  mana1: { group: 'eco', name: 'Puits de mana', icon: '🔷', cost: 7, desc: '+2 mana au début de chaque nuit.' },
  shop1: { group: 'eco', name: 'Marchand d’ombres', icon: '🛒', cost: 8, desc: 'Une carte de plus à la boutique.' },
  shop2: { group: 'eco', name: 'Guilde des marchands', icon: '🛒', cost: 10, desc: 'Améliorer la boutique coûte 2 or de moins.' },
};
export const UNLOCK_GROUPS = { heart: 'Salle du Cœur', spells: 'Sorts', eco: 'Économie' };
/** Anciens déblocages (bestiaires, monstres) remplacés par la boutique à niveaux : remboursés. */
export const RETIRED_UNLOCKS = { tier2: 6, tier3: 14, tier4: 26, m_araignee: 4, m_mimique: 7, m_myconide: 6, m_gargouille: 10, m_diablotin: 10, m_oeil_neant: 16 };

/** Niveaux de boutique (pendant une partie seulement) : chaque niveau ouvre de nouvelles cartes (tier). */
export const SHOP_LEVELS = [
  { name: 'Étal du gobelin', icon: '🛖', cost: 0 },
  { name: 'Comptoir des ombres', icon: '🏚️', cost: 7 },
  { name: 'Bazar infernal', icon: '🏯', cost: 11 },
  { name: 'Marché du néant', icon: '🌌', cost: 16 },
];

/** Œufs de boss : posés dans un nid de la salle du Cœur, ils éclosent après « need » nuits tenues (toutes parties confondues). */
export const EGGS = {
  egg_araignee: { name: 'Œuf de Reine-araignée', boss: 'reine_araignee', need: 10, cost: 8, model: 'egg_spider', desc: 'Éclot après 10 nuits tenues.' },
  egg_behemoth: { name: 'Œuf de Béhémoth', boss: 'behemoth', need: 15, cost: 14, model: 'egg_behemoth', desc: 'Éclot après 15 nuits tenues.' },
  egg_wyrm: { name: 'Œuf de Wyrm du néant', boss: 'wyrm', need: 20, cost: 22, model: 'egg_wyrm', desc: 'Éclot après 20 nuits tenues.' },
};
export const nestSlots = (meta) => ['nest1', 'nest2', 'nest3'].filter((id) => hasUnlock(meta, id)).length;
/** Salle du Cœur d'un maître : boss éclos et pièges permanents (copiée dans le donjon à chaque nuit et publiée pour les raids). */
export function heartRoomFor(meta) {
  const nest = (meta?.nest || []).slice(0, nestSlots(meta));
  return {
    bosses: nest.filter((e) => e && EGGS[e.egg] && e.nights >= EGGS[e.egg].need).map((e) => EGGS[e.egg].boss),
    eggs: nest.filter((e) => e && EGGS[e.egg] && e.nights < EGGS[e.egg].need).map((e) => e.egg),
    traps: Object.keys(UNLOCKS).filter((id) => UNLOCKS[id].trap && hasUnlock(meta, id)),
    vengeful: hasUnlock(meta, 'heart3'),
  };
}

export const hasUnlock = (meta, id) => !!meta?.unlocks?.[id];
export function unlockState(meta, id) {
  const u = UNLOCKS[id];
  if (hasUnlock(meta, id)) return 'owned';
  if (u.req && !hasUnlock(meta, u.req)) return 'locked';
  return (meta?.souls || 0) >= u.cost ? 'buyable' : 'poor';
}
export function availableSpells(meta) {
  return Object.entries(SPELLS).filter(([, s]) => !s.unlock || hasUnlock(meta, s.unlock)).map(([id]) => id);
}

/** Difficulté choisie au début de la partie : force des héros et âmes gagnées. */
export const DIFFS = {
  apprenti: { name: 'Apprenti', icon: '🌱', heroes: 0.75, souls: 0.6, desc: 'Héros plus faibles. Idéal pour découvrir le mode.' },
  maitre: { name: 'Maître', icon: '⚔️', heroes: 1, souls: 1, desc: 'Le défi prévu.' },
  cauchemar: { name: 'Cauchemar', icon: '💀', heroes: 1.3, souls: 1.6, desc: 'Héros bien plus forts, beaucoup plus d’âmes.' },
};
