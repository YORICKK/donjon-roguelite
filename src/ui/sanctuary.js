// Sanctuaire : on y dépense les éclats gagnés à chaque run (même perdue).
// Deux onglets : l'arbre de talents du Mage (3 branches) et le Grimoire (sorts épiques et légendaires à apprendre
// pour qu'ils puissent tomber en butin).
import { TALENTS, TALENT_BRANCHES, talentState, GRIMOIRE_COST, grimoireSpells } from '../data/meta.js';
import { TILES, tileColor } from '../data/wheel.js';
import { RARITY } from '../data/items.js';
import { esc } from './dom.js';

export function renderSanctuary(app) {
  const p = app.profile;
  const tab = app.sanctTab === 'grimoire' ? 'grimoire' : 'talents';
  const shards = p.shards || 0;
  const talents = Object.entries(TALENT_BRANCHES).map(([bid, b]) => {
    const nodes = Object.entries(TALENTS).filter(([, t]) => t.branch === bid).map(([id, t]) => {
      const st = talentState(p, id);
      return `<button class="talent ${st}" style="--bc:${b.color}" data-action="buyTalent" data-id="${id}" ${st === 'buyable' ? '' : 'aria-disabled="true"'}>
        <b>${esc(t.name)}</b><span class="small">${esc(t.desc)}</span>
        <span class="cost">${st === 'owned' ? '✅ Acquis' : st === 'locked' ? '🔒' : `💎 ${t.cost}`}</span></button>`;
    }).join('<span class="link"></span>');
    return `<div class="branch"><h3 style="color:${b.color}">${b.icon} ${esc(b.name)}</h3>${nodes}</div>`;
  }).join('');
  const learned = p.grimoire || {};
  const spells = grimoireSpells().sort((a, b) => (GRIMOIRE_COST[TILES[a].rarity] - GRIMOIRE_COST[TILES[b].rarity]) || TILES[a].name.localeCompare(TILES[b].name));
  const grimoire = spells.map((id) => {
    const t = TILES[id];
    const cost = GRIMOIRE_COST[t.rarity];
    const have = !!learned[id];
    return `<button class="spell-card ${have ? 'owned' : shards >= cost ? 'buyable' : 'poor'}" style="--tc:${tileColor(id)};--rc:${RARITY[t.rarity]?.color || '#888'}" data-action="learnSpell" data-id="${id}">
      <span class="ico">${t.icon}</span><span><b>${esc(t.name)}</b><br><span class="small muted">${esc(t.text)}</span></span>
      <span class="cost">${have ? '📖 Appris' : `💎 ${cost}`}</span></button>`;
  }).join('');
  return `
  <div class="screen"><div class="panel ornate sanctuary">
    <div class="sanct-head">
      <h2>🕯️ Sanctuaire</h2>
      <span class="shards">💎 <b>${shards}</b> éclats</span>
      <div class="seg-tabs">
        <button class="${tab === 'talents' ? 'on' : ''}" data-action="sanctTab" data-id="talents">🌳 Talents</button>
        <button class="${tab === 'grimoire' ? 'on' : ''}" data-action="sanctTab" data-id="grimoire">📖 Grimoire</button>
      </div>
      <button class="ghost small" data-action="sanctBack">◀ Retour</button>
    </div>
    <p class="muted small">${tab === 'talents'
      ? 'Chaque run, même perdue, rapporte des éclats. Les talents s’appliquent à tous vos prochains runs.'
      : 'Les sorts épiques et légendaires doivent être appris ici avant de pouvoir tomber en butin, au marchand ou en bibliothèque.'}</p>
    ${tab === 'talents' ? `<div class="talent-tree">${talents}</div>` : `<div class="grimoire">${grimoire}</div>`}
  </div></div>`;
}

/** Ligne de fin de run : éclats gagnés. */
export function shardLine(gain) {
  if (!gain) return '';
  return `<p class="result-ok shard-line">💎 +${gain.n} éclats (total ${gain.total}) <button class="small" data-action="sanctuary">🕯️ Sanctuaire</button></p>`;
}
