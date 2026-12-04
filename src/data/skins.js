// Skins du Mage : tenues alternatives gagnées par les exploits du joueur (jamais achetées).
// Chaque skin a :
//   - un modèle 3D `hero_mage_<id>` dans heroes.glb (Blender) ; à défaut, le mage de base est recoloré (look) ;
//   - une palette pour la roue de base (pas la roue d'ulti) : cases, jante, moyeu, ampoules ;
//   - une condition de déblocage lue dans le profil (les morts comptent : chaque run rapproche d'un skin).
import { heroProgress } from './heroes.js';

export const SKINS = {
  classique: {
    name: 'Mage de l’Académie', icon: '🎓', robe: '#2b3f8c', accent: '#e3b25a',
    wheel: { seg: ['#22305a', '#2d3f74'], rim: ['#fff1b8', '#e3b25a', '#8a5a16', '#f6d27a'], line: '#f6d27a', bulb: '#ffe9a8', back: '#1b0f08' },
    need: null, how: 'Tenue de départ',
  },
  braise: {
    name: 'Pyromancien', icon: '🔥', robe: '#9c2a1a', accent: '#ff8a2a',
    look: { hue: 0.02, sat: 0.75, light: 0.95, glow: 0x3a0e00 },
    wheel: { seg: ['#4e1610', '#6e2214'], rim: ['#ffd0a0', '#e0772e', '#7a2a0a', '#ffb070'], line: '#ffb070', bulb: '#ffb35c', back: '#1e0804' },
    need: (p) => (p.runs || 0) >= 5, how: 'Jouer 5 runs (les défaites comptent)', progress: (p) => [p.runs || 0, 5],
  },
  givre: {
    name: 'Cryomancienne', icon: '❄️', robe: '#cfe8f5', accent: '#9fc9e6',
    look: { hue: 0.55, sat: 0.35, light: 1.35, glow: 0x0a2a3a },
    wheel: { seg: ['#24506a', '#30688a'], rim: ['#ffffff', '#b9d6ea', '#5a7d96', '#e6f3fb'], line: '#e6f3fb', bulb: '#d8f3ff', back: '#08141c' },
    need: (p) => (p.wins || 0) >= 1, how: 'Vaincre un gardien de niveau', progress: (p) => [p.wins || 0, 1],
  },
  orage: {
    name: 'Mage de l’orage', icon: '⚡', robe: '#3b3f4a', accent: '#ffe14a',
    look: { hue: 0.62, sat: 0.12, light: 0.8, glow: 0x2a2400 },
    wheel: { seg: ['#262833', '#363a48'], rim: ['#fff8c0', '#ffd84a', '#6a5a10', '#fff08a'], line: '#ffe14a', bulb: '#fff36a', back: '#0c0c10' },
    need: (p) => (p.bestDepth || 0) >= 5, how: 'Atteindre l’étage 5 du mode infini', progress: (p) => [p.bestDepth || 0, 5],
  },
  arcane: {
    name: 'Arcaniste', icon: '🔮', robe: '#5b2a86', accent: '#ff5ad1',
    look: { hue: 0.78, sat: 0.65, light: 0.95, glow: 0x2a0a3a },
    wheel: { seg: ['#381858', '#4a2272'], rim: ['#ffd6f6', '#c89bff', '#4a1e78', '#ff9ae6'], line: '#ff9ae6', bulb: '#ff8ae0', back: '#12061c' },
    need: (p) => mageLevel(p) >= 5, how: 'Mage niveau 5', progress: (p) => [mageLevel(p), 5],
  },
  ombre: {
    name: 'Nécromage', icon: '💀', robe: '#1d1d22', accent: '#5dff9a',
    look: { hue: 0.38, sat: 0.2, light: 0.45, glow: 0x0a3a1a },
    wheel: { seg: ['#131317', '#1c2620'], rim: ['#c8ffd8', '#5dff9a', '#0e4a26', '#9affc0'], line: '#5dff9a', bulb: '#7dffb0', back: '#050807' },
    need: (p) => (p.runs || 0) >= 25, how: 'Jouer 25 runs', progress: (p) => [p.runs || 0, 25],
  },
  dore: {
    name: 'Archimage', icon: '👑', robe: '#f1ead8', accent: '#ffd24a',
    look: { hue: 0.12, sat: 0.55, light: 1.3, glow: 0x4a3600 },
    wheel: { seg: ['#5e4612', '#806018'], rim: ['#ffffff', '#ffd24a', '#a0700a', '#fff1b8'], line: '#fff1b8', bulb: '#ffffff', back: '#1a1204' },
    need: (p) => (p.wins || 0) >= 6, how: 'Vaincre 6 gardiens', progress: (p) => [p.wins || 0, 6],
  },
};

export const DEFAULT_SKIN = 'classique';
const mageLevel = (p) => heroProgress(p.heroXp?.mage || 0).level;

export const skinUnlocked = (profile, id) => !!SKINS[id] && (!SKINS[id].need || SKINS[id].need(profile || {}));
export const unlockedSkins = (profile) => Object.keys(SKINS).filter((id) => skinUnlocked(profile, id));

/** Skin porté : celui choisi dans le profil s'il est débloqué, sinon la tenue de départ. */
export function currentSkin(profile, classId = 'mage') {
  const id = profile?.skins?.[classId];
  return id && skinUnlocked(profile, id) ? id : DEFAULT_SKIN;
}

/** Palette de roue d'un skin (la tenue de départ si inconnu). */
export const skinWheel = (id) => (SKINS[id] || SKINS[DEFAULT_SKIN]).wheel;
