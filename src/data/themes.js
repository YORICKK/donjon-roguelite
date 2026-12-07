// Biomes visuels, pilotés par les données. Chaque niveau choisit un thème (levels.js : `theme`).
// Les noms correspondent aux pièces des fichiers GLB (dungeon_kit.glb, themes.glb).
//   walls / floors : listes pondérées par répétition (tirées au hasard pour chaque segment)
//   pillar        : pièce utilisée pour les piliers
//   alongWalls    : gros éléments posés contre les murs latéraux (sarcophage, bibliothèque, étai…)
//   corners       : petit décor dans les coins
//   ceilingCorners: décor accroché en haut des coins (toiles d'araignée)
//   floating      : pièces qui flottent et tournent lentement
//   particles     : poussière / étincelles d'ambiance ; fog : distance de brume (début, fin)
//   ambience      : moss (teinte au pied des murs, force), mist (brume au sol : couleur, opacité),
//                   mushrooms (touffes lumineuses : chapeau, lueur, pied), debris (cailloux par salle),
//                   beams (poutres du plafond : 'wood' ou 'stone')
export const THEMES = {
  crypt: {
    walls: ['wall_0', 'wall_1', 'wall_0', 'wall_1', 'crypt_wall_0', 'crypt_wall_1'],
    floors: ['floor_0', 'floor_1', 'floor_2'],
    pillar: 'pillar',
    alongWalls: ['sarcophagus', 'statue', 'coffin', 'tombstone'],
    corners: ['urn', 'candles', 'bones', 'tombstone', 'rubble', 'candles', 'barrel'],
    ceilingCorners: ['cobweb'],
    banner: true,
    particles: { color: 0xe8d6b0, count: 90, size: 0.05, speed: 0.06, rise: 0.02 },
    fog: [6, 32],
    ambience: { moss: [0x4f6030, 0.6], mist: [0x9aa08a, 0.2], mushrooms: { cap: 0xc6e27a, glow: 0x9cff6a }, debris: 40, beams: 'stone' },
  },
  mine: {
    walls: ['mine_wall_0', 'mine_wall_1'],
    floors: ['mine_floor_0', 'mine_floor_1'],
    pillar: 'stalagmite',
    supports: 'mine_support',
    alongWalls: ['minecart', 'ore_pile', 'crystal_blue', 'crate'],
    corners: ['crystal_blue', 'ore_pile', 'stalagmite', 'crate', 'barrel', 'rubble'],
    rails: true,
    particles: { color: 0xc8a878, count: 120, size: 0.04, speed: 0.1, rise: -0.03 },
    fog: [4, 26],
    ambience: { moss: [0x1c160f, 0.55], mist: [0x8a7458, 0.16], mushrooms: { cap: 0x6ad0ff, glow: 0x4ab8ff, stem: 0xa8b8c0 }, debris: 46, beams: 'wood' },
  },
  sanctum: {
    walls: ['sanctum_wall_0', 'sanctum_wall_1'],
    floors: ['sanctum_floor_1', 'sanctum_floor_1', 'sanctum_floor_1', 'sanctum_floor_0'],
    pillar: 'obelisk',
    alongWalls: ['bookshelf', 'brazier', 'statue', 'crystal_purple'],
    corners: ['brazier', 'crystal_purple', 'candles', 'urn'],
    floating: ['rune_stone'],
    particles: { color: 0xc58cff, count: 110, size: 0.07, speed: 0.05, rise: 0.12, additive: true },
    fog: [6, 30],
    ambience: { moss: [0x3a2a5a, 0.4], mist: [0x8058c0, 0.18], debris: 24 },
  },
};

// Niveau 4 : roche de la mine teintée de rouge, braseros partout, braises qui montent.
THEMES.forge = {
  walls: ['mine_wall_0', 'mine_wall_1'],
  floors: ['mine_floor_0', 'mine_floor_1'],
  pillar: 'obelisk',
  alongWalls: ['brazier', 'ore_pile', 'brazier', 'statue'],
  corners: ['brazier', 'rubble', 'ore_pile', 'bones', 'brazier'],
  particles: { color: 0xff7a2a, count: 170, size: 0.06, speed: 0.08, rise: 0.3, additive: true },
  fog: [5, 26],
  ambience: { moss: [0x100606, 0.7], mist: [0x6a2410, 0.22], debris: 44, beams: 'stone' },
};

// Niveau 5 : le sanctuaire flotte dans le vide, cristaux partout, poussière d'étoiles.
THEMES.astral = {
  walls: ['sanctum_wall_0', 'sanctum_wall_1'],
  floors: ['sanctum_floor_1', 'sanctum_floor_0'],
  pillar: 'obelisk',
  alongWalls: ['crystal_purple', 'statue', 'crystal_purple', 'candles'],
  corners: ['crystal_purple', 'urn', 'crystal_purple', 'candles'],
  floating: ['rune_stone', 'crystal_purple'],
  particles: { color: 0xbfd0ff, count: 220, size: 0.05, speed: 0.03, rise: 0.04, additive: true },
  fog: [6, 32],
  ambience: { moss: [0x4a5ac0, 0.3], mist: [0x6a7aff, 0.2], debris: 20 },
};

// Niveau 6 : ruines englouties, coraux, algues et bénitiers géants, bulles qui remontent.
THEMES.abyss = {
  walls: ['sanctum_wall_0', 'sanctum_wall_1', 'mine_wall_0'],
  floors: ['mine_floor_0', 'mine_floor_1', 'sanctum_floor_0'],
  pillar: 'obelisk',
  alongWalls: ['coral', 'giant_clam', 'kelp', 'statue', 'coral'],
  corners: ['kelp', 'coral', 'rubble', 'kelp', 'urn'],
  particles: { color: 0xa0f0ff, count: 200, size: 0.06, speed: 0.04, rise: 0.35, additive: true },
  fog: [4, 24],
  ambience: { moss: [0x1f6a5a, 0.7], mist: [0x40c0c0, 0.24], mushrooms: { cap: 0x40e0d0, glow: 0x40f0e0, stem: 0x90c8b8 }, debris: 34 },
};

/** Décor ajouté selon le type de salle, quel que soit le biome. */
export const ROOM_DRESSING = {
  rest: ['bedroll', 'bedroll', 'table_set'],
  combat: ['weapon_rack'],
  elite: ['weapon_rack', 'weapon_rack'],
  shop: ['table_set'],
  npc: ['table_set'],
  entrance: ['weapon_rack'],
};

export const getTheme = (level) => THEMES[level?.theme] || THEMES.crypt;
