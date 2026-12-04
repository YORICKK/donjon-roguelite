// Reliques : objets passifs gardés jusqu'à la fin du run, partagés par tout le groupe.
// On en gagne en battant une élite ou un gardien, à l'Autel de sang et dans certains coffres.
// Effets (lus par core/engine.js via relicSum / hasRelic) :
//   school { feu: n… } dégâts en plus pour les sorts de l'école · burnPlus brûlure en plus par sort de feu
//   startBurn / startChill brûlure / froid sur l'ennemi au début de chaque combat · shatter multiplicateur du Fracas
//   resonance bonus par sort arcanique (Résonance) · lifesteal soin du lanceur par sort qui touche
//   guardHeal soin en plus des gardes · maxHp PV max (à l'obtention) · healAfter soin après chaque combat gagné
//   goldMult or gagné en plus (part) · armor dégâts subis en moins · firstSpins lancers en plus au 1er tour
//   reveal portes inconnues révélées · luck chance · enemyHp PV des ennemis en moins (part) · phylactery évite une mort

export const RELICS = {
  r_braise: { name: 'Braise éternelle', icon: '🕯️', desc: 'Sorts de feu : +1 brûlure', burnPlus: 1 },
  r_tison: { name: 'Tison ardent', icon: '🔥', desc: 'Chaque combat commence avec 3 brûlures sur l’ennemi', startBurn: 3 },
  r_cristal: { name: 'Cristal de givre', icon: '💎', desc: 'Chaque combat commence avec l’ennemi glacé (froid 1)', startChill: 1 },
  r_paratonnerre: { name: 'Paratonnerre', icon: '🗼', desc: 'Fracas : dégâts ×3 au lieu de ×2', shatter: 1 },
  r_diapason: { name: 'Diapason arcanique', icon: '🎐', desc: 'Résonance : +3 par sort arcanique au lieu de +2', resonance: 1 },
  r_grimoire_feu: { name: 'Grimoire des flammes', icon: '📕', desc: 'Sorts de feu : +2 dégâts', school: { feu: 2 } },
  r_grimoire_givre: { name: 'Grimoire du givre', icon: '📘', desc: 'Sorts de givre : +2 dégâts', school: { givre: 2 } },
  r_grimoire_foudre: { name: 'Grimoire de l’orage', icon: '📒', desc: 'Sorts de foudre : +2 dégâts', school: { foudre: 2 } },
  r_grimoire_arcane: { name: 'Grimoire arcanique', icon: '📗', desc: 'Sorts arcaniques : +2 dégâts', school: { arcane: 2 } },
  r_coeur: { name: 'Cœur de golem', icon: '🫀', desc: '+6 PV max', maxHp: 6 },
  r_pierre_lune: { name: 'Pierre de lune', icon: '🌙', desc: 'Soigne 3 PV après chaque combat gagné', healAfter: 3 },
  r_bourse: { name: 'Bourse sans fond', icon: '👛', desc: '+30 % d’or', goldMult: 0.3 },
  r_ecaille: { name: 'Écaille de dragon', icon: '🐉', desc: '−1 dégât subi à chaque coup', armor: 1 },
  r_sablier: { name: 'Sablier fêlé', icon: '⏳', desc: '+1 lancer au premier tour de chaque combat', firstSpins: 1 },
  r_oeil: { name: 'Œil du devin', icon: '👁️', desc: 'Les portes inconnues sont révélées', reveal: true },
  r_trefle: { name: 'Trèfle à quatre feuilles', icon: '🍀', desc: '+1 chance (roue et jets)', luck: 1 },
  r_miroir: { name: 'Miroir brisé', icon: '🪞', desc: 'Les ennemis ont 10 % de PV en moins', enemyHp: 0.1 },
  r_calice: { name: 'Calice de sang', icon: '🍷', desc: 'Chaque sort qui touche soigne son lanceur de 1 PV', lifesteal: 1 },
  r_egide: { name: 'Égide', icon: '🛡️', desc: 'Les gardes soignent 2 PV de plus', guardHeal: 2 },
  r_phylactere: { name: 'Phylactère', icon: '⚱️', desc: 'Une fois par run, un héros qui meurt revient avec 1/3 de ses PV', phylactery: true },
};

/** Somme d'un effet numérique sur les reliques du groupe (pour les écoles : relicSum(game, 'school', 'feu')). */
export function relicSum(game, key, school = null) {
  let n = 0;
  for (const id of game?.relics || []) {
    const r = RELICS[id];
    if (!r) continue;
    const v = school ? r.school?.[school] : r[key];
    if (typeof v === 'number') n += v;
    else if (v === true) n += 1;
  }
  return n;
}

export const hasRelic = (game, key) => (game?.relics || []).some((id) => RELICS[id]?.[key]);

// ---------- Pactes : modificateurs choisis au départ (plus dur, mais plus de récompenses) ----------
export const PACTS = {
  p_vigueur: { name: 'Pacte de vigueur', icon: '💪', desc: 'Ennemis +25 % PV · butin plus rare', enemyHp: 0.25, lootBoost: 1, shards: 0.25 },
  p_fureur: { name: 'Pacte de fureur', icon: '😠', desc: 'Ennemis +20 % dégâts · +50 % d’or', enemyDmg: 0.2, gold: 0.5, shards: 0.25 },
  p_fragile: { name: 'Pacte de fragilité', icon: '🥀', desc: 'Héros −25 % PV max · une relique au départ', heroHp: -0.25, startRelic: 1, shards: 0.3 },
  p_ombre: { name: 'Pacte de l’ombre', icon: '🌑', desc: 'Toutes les portes sont inconnues · +1 relique au gardien', allUnknown: true, bossRelic: 1, shards: 0.2 },
  p_maudit: { name: 'Pacte maudit', icon: '🕸️', desc: 'Deux tuiles maudites dans la roue · éclats ×1,5', curses: 2, shards: 0.5 },
};

/** Somme d'un effet des pactes actifs du run. */
export function pactSum(game, key) {
  let n = 0;
  for (const id of game?.pacts || []) {
    const v = PACTS[id]?.[key];
    if (typeof v === 'number') n += v;
    else if (v === true) n += 1;
  }
  return n;
}
