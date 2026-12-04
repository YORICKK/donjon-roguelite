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
 * Monstres. hp/atk au rang ★1, cd : secondes entre deux coups. tier : palier de déblocage (1 = de base).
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
  // Monstres à débloquer un par un dans le Grimoire (unlock) : disponibles dès qu'ils sont débloqués, quel que soit le bestiaire.
  araignee: { name: 'Araignée des cryptes', icon: '🕷️', tier: 1, cost: 3, hp: 16, atk: 3, cd: 0.9, trait: 'venom', unlock: 'm_araignee', desc: 'Venin : empoisonne sa cible (2 dégâts/s pendant 4 s).' },
  myconide: { name: 'Myconide', icon: '🍄', tier: 2, cost: 4, hp: 32, atk: 3, cd: 1.4, trait: 'spores', unlock: 'm_myconide', desc: 'Spores : soigne les autres monstres de la salle (2 PV/s).' },
  mimique: { name: 'Mimique', icon: '📦', tier: 2, cost: 5, hp: 40, atk: 7, cd: 1.5, trait: 'ambush', unlock: 'm_mimique', desc: 'Embuscade : les héros la fouillent 2 s, puis son premier coup fait triple dégâts.' },
  diablotin: { name: 'Diablotin', icon: '😈', tier: 3, cost: 6, hp: 30, atk: 6, cd: 1.0, trait: 'sly', unlock: 'm_diablotin', desc: 'Fourbe : frappe le héros le plus fragile et l’enflamme.' },
  gargouille: { name: 'Gargouille', icon: '🗿', tier: 3, cost: 7, hp: 56, atk: 7, cd: 1.5, armor: 1, trait: 'stone', unlock: 'm_gargouille', desc: 'Pierre : armure +3 tant qu’elle a plus de la moitié de ses PV, puis frappe 50 % plus fort.' },
  oeil_neant: { name: 'Œil du néant', icon: '👁️', tier: 4, cost: 11, hp: 70, atk: 9, cd: 1.6, trait: 'gaze', unlock: 'm_oeil_neant', desc: 'Regard du néant : chaque coup terrifie sa cible (−50 % de dégâts pendant 3 s).' },
};

/** Pièges : ils se déclenchent quand les héros entrent dans la salle (une fois par nuit). */
export const TRAPS = {
  pics: { name: 'Fosse à pics', tier: 1, cost: 2, icon: '🗡️', desc: '10 dégâts au premier héros.', model: 'trap_spikes' },
  filet: { name: 'Filet', tier: 1, cost: 3, icon: '🕸️', desc: 'Immobilise les héros 3 s.', model: 'trap_net' },
  flammes: { name: 'Jet de flammes', tier: 1, cost: 4, icon: '🔥', desc: '5 dégâts à tous + brûlure.', model: 'trap_flame' },
  rocher: { name: 'Rocher roulant', tier: 2, cost: 5, icon: '🌑', desc: '22 dégâts au premier héros.', model: 'trap_boulder' },
  gaz: { name: 'Gaz toxique', tier: 2, cost: 5, icon: '☠️', desc: 'Poison : 2 dégâts/s pendant 6 s à tous.', model: 'trap_gas' },
  glyphe: { name: 'Glyphe de mana', tier: 3, cost: 3, icon: '🔷', desc: 'Vous rend 4 points de mana.', model: 'trap_glyph' },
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
  tier2: { name: 'Bestiaire II', icon: '👹', cost: 6, desc: 'Spectre, Ogre, Salamandre ; Rocher roulant, Gaz toxique ; Autel de sang, Coffre-appât.' },
  tier3: { name: 'Bestiaire III', icon: '👹', cost: 14, req: 'tier2', desc: 'Chevalier du vide, Méduse, Gardien de cristal ; Glyphe de mana.' },
  tier4: { name: 'Bestiaire IV', icon: '👹', cost: 26, req: 'tier3', desc: 'Démon de lave, Horreur astrale.' },
  sp_chaines: { name: 'Chaînes d’ombre', icon: '⛓️', cost: 5, desc: 'Nouveau sort : immobilise les héros.' },
  sp_reveil: { name: 'Réveil des morts', icon: '💀', cost: 8, req: 'sp_chaines', desc: 'Nouveau sort : relève les monstres tombés.' },
  sp_frenesie: { name: 'Frénésie', icon: '💢', cost: 8, desc: 'Nouveau sort : les monstres frappent 2× plus vite.' },
  sp_drain: { name: 'Drain d’âme', icon: '👻', cost: 14, req: 'sp_frenesie', desc: 'Nouveau sort : blesse les héros et soigne le Cœur.' },
  m_araignee: { name: 'Nid d’araignées', icon: '🕷️', cost: 4, monster: 'araignee', desc: 'Nouveau monstre : l’Araignée des cryptes, qui empoisonne.' },
  m_mimique: { name: 'Coffres affamés', icon: '📦', cost: 7, req: 'm_araignee', monster: 'mimique', desc: 'Nouveau monstre : la Mimique, un coffre qui mord.' },
  m_myconide: { name: 'Champignonnière', icon: '🍄', cost: 6, monster: 'myconide', desc: 'Nouveau monstre : le Myconide, qui soigne ses alliés.' },
  m_gargouille: { name: 'Statues vivantes', icon: '🗿', cost: 10, req: 'm_myconide', monster: 'gargouille', desc: 'Nouveau monstre : la Gargouille, dure comme la pierre.' },
  m_diablotin: { name: 'Pacte infernal', icon: '😈', cost: 10, monster: 'diablotin', desc: 'Nouveau monstre : le Diablotin, qui vise les plus faibles.' },
  m_oeil_neant: { name: 'Regard du néant', icon: '👁️', cost: 16, req: 'm_diablotin', monster: 'oeil_neant', desc: 'Nouveau monstre : l’Œil du néant, qui terrifie les héros.' },
  heart1: { name: 'Cœur robuste', icon: '❤️', cost: 4, desc: 'Le Cœur a +15 PV.' },
  heart2: { name: 'Cœur de pierre', icon: '❤️', cost: 10, req: 'heart1', desc: 'Le Cœur a encore +15 PV et frappe plus fort.' },
  gold1: { name: 'Trésor caché', icon: '💰', cost: 5, desc: '+3 or au début de chaque partie.' },
  gold2: { name: 'Dîme des ténèbres', icon: '💰', cost: 12, req: 'gold1', desc: '+1 or de revenu à chaque nuit.' },
  room1: { name: 'Fouisseurs', icon: '⛏️', cost: 9, desc: 'Une salle de plus au départ.' },
  mana1: { name: 'Puits de mana', icon: '🔷', cost: 7, desc: '+2 mana au début de chaque nuit.' },
  shop1: { name: 'Marchand d’ombres', icon: '🛒', cost: 8, desc: 'Une carte de plus à la boutique.' },
};
export const hasUnlock = (meta, id) => !!meta?.unlocks?.[id];
export function unlockState(meta, id) {
  const u = UNLOCKS[id];
  if (hasUnlock(meta, id)) return 'owned';
  if (u.req && !hasUnlock(meta, u.req)) return 'locked';
  return (meta?.souls || 0) >= u.cost ? 'buyable' : 'poor';
}
export function maxTier(meta) {
  return hasUnlock(meta, 'tier4') ? 4 : hasUnlock(meta, 'tier3') ? 3 : hasUnlock(meta, 'tier2') ? 2 : 1;
}
/** Monstres débloqués un par un (en plus des paliers du bestiaire). */
export function unlockedMonsters(meta) {
  return Object.entries(MONSTERS).filter(([, d]) => d.unlock && hasUnlock(meta, d.unlock)).map(([id]) => id);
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
