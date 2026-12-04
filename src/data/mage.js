// Sorts du Mage : quatre écoles qui se combinent sur la roue.
//   Feu    : brûlure (burn) qui s'accumule et brûle l'ennemi à chaque tour ; deux sorts de feu dans le même
//            lancer font « Combustion » (la brûlure explose).
//   Givre  : froid (chill, max 2 : l'ennemi frappe moins fort) et gel (freeze : il perd son action).
//   Foudre : rebondit sur les sbires (chain) ; contre un ennemi glacé, « Fracas » double les dégâts.
//   Arcane : « Résonance », chaque sort arcanique déjà lancé ce tour ajoute +2 aux suivants ; relances.
//
// Champs en plus de ceux des tuiles (data/wheel.js) :
//   school, burn (brûlure ajoutée), chill (froid ajouté), freeze (gèle l'ennemi), aoe (part des dégâts sur
//   chaque sbire), chain (part des dégâts sur 2 sbires), detonate (fait exploser la brûlure : × la valeur).

export const MAGE_TILES = {
  // ---------- Départ (exemplaires gratuits) ----------
  t_etincelle: { name: 'Étincelle', icon: '✨', rarity: 'commun', starter: true, kind: 'dmg', stat: 'int', base: 2, school: 'feu', burn: 1 },
  t_givre: { name: 'Éclat de givre', icon: '🧊', rarity: 'commun', starter: true, kind: 'dmg', stat: 'int', base: 2, school: 'givre', chill: 1 },
  t_projectile: { name: 'Projectile arcanique', icon: '🔹', rarity: 'commun', starter: true, kind: 'dmg', stat: 'int', base: 3, school: 'arcane' },
  t_bouclier: { name: 'Bouclier de mana', icon: '🔰', rarity: 'commun', starter: true, kind: 'guard', school: 'arcane' },

  // ---------- Communes ----------
  t_feu: { name: 'Trait de feu', icon: '🔥', rarity: 'commun', tier: 1, kind: 'dmg', stat: 'int', base: 4, school: 'feu', burn: 1 },
  t_decharge: { name: 'Décharge', icon: '🌩️', rarity: 'commun', tier: 1, kind: 'dmg', stat: 'int', base: 4, school: 'foudre', chain: 0.5 },
  t_brume: { name: 'Brume glacée', icon: '🌫️', rarity: 'commun', tier: 1, kind: 'guard', base: 1, school: 'givre', chill: 1 },
  t_missiles: { name: 'Missiles magiques', icon: '💠', rarity: 'commun', tier: 1, kind: 'dmg', stat: 'int', base: 1, hits: 2, school: 'arcane' },

  // ---------- Rares ----------
  t_boule_feu: { name: 'Boule de feu', icon: '☄️', rarity: 'rare', tier: 1, kind: 'dmg', stat: 'int', base: 5, school: 'feu', burn: 2, aoe: 0.3 },
  t_eclair: { name: 'Éclair', icon: '⚡', rarity: 'rare', tier: 1, kind: 'dmg', stat: 'int', base: 7, school: 'foudre' },
  t_chaine: { name: "Chaîne d'éclairs", icon: '🔗', rarity: 'rare', tier: 1, kind: 'dmg', stat: 'int', base: 4, school: 'foudre', chain: 0.8 },
  t_blizzard: { name: 'Blizzard', icon: '🌨️', rarity: 'rare', tier: 1, kind: 'dmg', stat: 'int', base: 2, school: 'givre', aoe: 1, chill: 1 },
  t_vampire: { name: 'Morsure vampirique', icon: '🦇', rarity: 'rare', tier: 2, kind: 'smite', stat: 'int', base: 3, heal: 2, school: 'arcane' },

  // ---------- Épiques ----------
  t_meteore: { name: 'Météore', icon: '🌠', rarity: 'epique', tier: 2, kind: 'dmg', stat: 'int', base: 8, mult: 2, school: 'feu', burn: 2 },
  t_combustion: { name: 'Combustion', icon: '💥', rarity: 'epique', tier: 2, kind: 'dmg', stat: 'int', base: 2, school: 'feu', detonate: 3 },
  t_gel: { name: 'Prison de glace', icon: '🧊', rarity: 'epique', tier: 2, kind: 'dmg', stat: 'int', base: 3, school: 'givre', freeze: true, chill: 2 },
  t_nova: { name: 'Nova arcanique', icon: '💫', rarity: 'epique', tier: 2, kind: 'dmg', stat: 'int', base: 4, mult: 2, school: 'arcane', aoe: 1 },
  t_encore: { name: 'Surcharge', icon: '🔄', rarity: 'epique', tier: 2, kind: 'respin', school: 'arcane', text: 'La roue tourne 2 fois de plus' },

  // ---------- Légendaires ----------
  t_apocalypse: { name: 'Apocalypse', icon: '🌋', rarity: 'legendaire', tier: 3, kind: 'dmg', stat: 'int', base: 12, mult: 2, school: 'feu', burn: 3, aoe: 0.5 },
  t_tempete: { name: 'Tempête', icon: '⛈️', rarity: 'legendaire', tier: 3, kind: 'dmg', stat: 'int', base: 4, hits: 3, school: 'foudre', chain: 1 },
  t_hiver: { name: 'Hiver éternel', icon: '❄️', rarity: 'legendaire', tier: 3, kind: 'dmg', stat: 'int', base: 6, mult: 2, school: 'givre', aoe: 1, freeze: true, chill: 2 },
  t_trou_noir: { name: 'Trou noir', icon: '🌌', rarity: 'legendaire', tier: 4, kind: 'dmg', stat: 'int', base: 16, mult: 3, school: 'arcane' },
  // ---------- Malédiction (pactes, certains événements) : seulement pendant le run ----------
  t_maudit: { name: 'Malédiction', icon: '🕸️', rarity: 'commun', tier: 9, kind: 'curse', base: 2, runOnly: true, text: 'Le lanceur perd 2 PV (sans en mourir)' },
  t_jackpot: { name: 'Jackpot', icon: '💎', rarity: 'legendaire', tier: 2, kind: 'jackpot', school: 'arcane', text: 'Un lancer de plus et double tout le résultat (2 Jackpots : ×4, puis ×8…)' },
};

/** Roue de départ du Mage : 3 « Raté », deux sorts de chaque école de base, l'ulti. */
export const MAGE_STARTER = ['t_etincelle', 't_rate', 't_givre', 't_bouclier', 't_projectile', 'ult_mage', 't_etincelle', 't_rate', 't_givre', 't_projectile', 't_rate', 't_bouclier'];

const STAT = { int: 'INT', for: 'FOR', dex: 'DEX', sag: 'SAG' };
/** Texte d'une tuile de sort, généré à partir de ses valeurs (aussi pour les versions améliorées). */
export function describeSpell(t) {
  if (t.text && !t.school) return t.text;
  const parts = [];
  if (t.kind === 'dmg' || t.kind === 'smite') {
    const amount = `${t.base}${t.stat ? ` + ${t.mult > 1 ? `${t.mult} × ` : ''}${STAT[t.stat]}` : ''}`;
    parts.push(t.hits > 1 ? `${t.hits} coups de ${amount}` : amount);
  }
  if (t.kind === 'guard') parts.push(`Bloque l'attaque${t.base ? `, soigne de ${t.base}` : ''}`);
  if (t.kind === 'smite') parts.push(`soigne le groupe de ${t.heal}`);
  if (t.burn) parts.push(`🔥 brûlure ${t.burn}`);
  if (t.chill) parts.push(`❄️ froid ${t.chill}`);
  if (t.freeze) parts.push('🧊 gèle l’ennemi');
  if (t.aoe) parts.push(t.aoe >= 1 ? 'touche tous les ennemis' : `${Math.round(t.aoe * 100)} % sur les autres`);
  if (t.chain) parts.push(`rebondit (${Math.round(t.chain * 100)} %)`);
  if (t.detonate) parts.push(`fait exploser la brûlure (×${t.detonate})`);
  if (t.text) parts.push(t.text);
  return parts.join(' · ');
}

// ---------- Améliorations : chaque sort monte jusqu'à « ++ » ----------
export const MAX_UPGRADE = 2;
const SUFFIX = ['', '+', '++'];
/** Version améliorée d'une tuile de sort (niveau 1 ou 2) : plus de dégâts, et un effet renforcé au niveau 2. */
export function upgradedTile(t, lvl) {
  const u = { ...t, name: `${t.name}${SUFFIX[lvl]}`, level: lvl, upgradeOf: t.id || null, starter: false };
  if (t.base) u.base = t.base + Math.max(1, Math.round(t.base * 0.4)) * lvl;
  if (t.kind === 'guard') u.base = (t.base || 0) + 2 * lvl;
  if (t.heal) u.heal = t.heal + lvl;
  if (lvl >= 2) {
    if (t.burn) u.burn = t.burn + 1;
    if (t.chill) u.chill = Math.min(2, t.chill + 1);
    if (t.detonate) u.detonate = t.detonate + 1;
    if (t.chain) u.chain = Math.min(1, t.chain + 0.2);
  }
  delete u.text;
  if (t.text && !t.base && t.kind !== 'guard') u.text = t.text;
  return u;
}
export const baseTileId = (id) => id.replace(/\+{1,2}$/, '');
export const tileLevel = (id) => (id.endsWith('++') ? 2 : id.endsWith('+') ? 1 : 0);
/** Identifiant de la version suivante (« t_feu » → « t_feu+ » → « t_feu++ »), ou null au maximum. */
export const nextUpgrade = (id) => (tileLevel(id) >= MAX_UPGRADE ? null : `${baseTileId(id)}${SUFFIX[tileLevel(id) + 1]}`);
