// Apparence des sorts du Mage en combat : école (couleur), forme de l'effet, et animation Blender
// (spells.glb, objet + action « spell_<anim> »). Sans modèle, la scène joue un effet de particules.
//   kind : bolt (projectile) | ray (trait instantané) | nova (onde sur la cible) | rain (pluie sur la cible)
//          | self (sur le mage : bouclier, relance) | heal (soin du groupe)
import { TILES } from './wheel.js';

export const SCHOOLS = {
  feu: { name: 'Feu', icon: '🔥', color: 0xff6a1a, css: '#ff6a1a' },
  givre: { name: 'Givre', icon: '❄️', color: 0x8fd8ff, css: '#8fd8ff' },
  foudre: { name: 'Foudre', icon: '⚡', color: 0xffe14a, css: '#ffe14a' },
  arcane: { name: 'Arcane', icon: '🔮', color: 0xb36bff, css: '#b36bff' },
  neutre: { name: 'Neutre', icon: '✨', color: 0xffe3a0, css: '#c9b28a' },
};

// Par tuile : { anim (nom de l'effet Blender), kind, size }. L'école vient de la tuile elle-même (TILES[id].school).
const LOOKS = {
  t_etincelle: { anim: 'etincelle', kind: 'bolt', size: 0.14 },
  t_feu: { anim: 'feu', kind: 'bolt', size: 0.2 },
  t_boule_feu: { anim: 'boule_feu', kind: 'bolt', size: 0.34 },
  t_meteore: { anim: 'meteore', kind: 'rain', size: 0.4 },
  t_apocalypse: { anim: 'apocalypse', kind: 'rain', size: 0.45 },
  t_givre: { anim: 'givre', kind: 'bolt', size: 0.2 },
  t_blizzard: { anim: 'blizzard', kind: 'nova' },
  t_gel: { anim: 'gel', kind: 'nova' },
  t_eclair: { anim: 'eclair', kind: 'ray' },
  t_chaine: { anim: 'chaine', kind: 'ray' },
  t_tempete: { anim: 'tempete', kind: 'rain' },
  t_projectile: { anim: 'projectile', kind: 'bolt', size: 0.22 },
  t_nova: { anim: 'nova', kind: 'nova' },
  t_trou_noir: { anim: 'trou_noir', kind: 'nova' },
  t_bouclier: { anim: 'bouclier', kind: 'self' },
  t_encore: { anim: 'projectile', kind: 'self' },
  t_jackpot: { anim: 'nova', kind: 'self' },
  t_soin: { kind: 'heal' },
  t_priere: { kind: 'heal' },
  t_parade: { anim: 'bouclier', kind: 'self' },
  t_rate: { kind: 'self' },
};

/** Apparence d'un sort : couleur de son école, forme de l'effet et animation. */
export function spellLook(tileId) {
  const base = LOOKS[tileId] || {};
  const school = SCHOOLS[TILES[tileId]?.school] ? TILES[tileId].school : base.school || guessSchool(tileId);
  return { kind: 'bolt', ...base, school, color: SCHOOLS[school].color };
}

function guessSchool(id) {
  if (/feu|meteore|apocalypse|etincelle|boule/.test(id)) return 'feu';
  if (/givre|gel|blizzard|glace/.test(id)) return 'givre';
  if (/eclair|foudre|chaine|tempete/.test(id)) return 'foudre';
  if (/nova|arcane|trou_noir|projectile|encore|jackpot|bouclier/.test(id)) return 'arcane';
  return 'neutre';
}
