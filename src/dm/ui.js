// Interface du mode « Maître du donjon » (HTML par-dessus la scène 3D du donjon en coupe).
import { esc } from '../ui/dom.js';
import { portrait } from '../ui/common.js';
import {
  MONSTERS, TRAPS, OBJECTS, DIFFS, CARD_KIND, cardDef, sellValue, SPELLS, HEROES, UNLOCKS, unlockState, NIGHTS, BENCH, MAX_ROOMS, MANA_MAX,
  UNLOCK_GROUPS, SHOP_LEVELS, EGGS, nestSlots,
} from './data.js';
import { canCast, digCost, incomeFor, rerollCost, REPAIR, shopUpgradeCost } from './engine.js';

// Vignettes rendues depuis les modèles Blender du jeu (tools/thumbs.mjs -> public/icons/dm)
const ART_DIR = `${import.meta.env?.BASE_URL ?? '/'}icons/dm/`;
const UNLOCK_ART = {
  heart1: 'heart', heart2: 'heart', heart3: 'heart', gold1: 'gold', gold2: 'gold', room1: 'ladder', mana1: 'glyphe', shop1: 'coffre', shop2: 'coffre',
  hr_pics: 'pics', hr_venin: 'aiguilles', hr_givre: 'givre', hr_feu: 'braises', nest1: 'egg_araignee', nest2: 'egg_behemoth', nest3: 'egg_wyrm',
  sp_chaines: 'sp_chaines', sp_reveil: 'sp_reveil', sp_frenesie: 'sp_frenesie', sp_drain: 'sp_drain',
};
const DIFF_ART = { apprenti: 'rat_geant', maitre: 'ogre', cauchemar: 'demon_lave' };
const art = (key, cls = '') => `<img class="dm-art ${cls}" src="${ART_DIR}${key}.webp" alt="" draggable="false">`;

const KIND_LABEL = { monster: 'Monstre', trap: 'Piège', object: 'Objet' };
const stars = (n) => '★'.repeat(n || 1);

function statsLine(id, star = 1) {
  const m = MONSTERS[id];
  if (!m) return '';
  const k = [0, 1, 1.8, 3.2][star];
  return `❤️ ${Math.round(m.hp * k)} · ⚔️ ${Math.round(m.atk * k)}${m.armor ? ` · 🛡️ ${m.armor}` : ''}`;
}

/** Carte (boutique ou réserve). */
function card(id, { star = 1, act, data = '', price = null, sel = false, poor = false, empty = false } = {}) {
  if (empty) return '<div class="dm-card empty"></div>';
  const kind = CARD_KIND(id);
  const d = cardDef(id);
  return `<button class="dm-card ${kind} ${sel ? 'sel' : ''} ${poor ? 'poor' : ''}" data-act="${act}" ${data}>
    ${art(id, 'ic')}
    <span class="nm">${esc(d.name)}</span>
    ${price !== null ? `<span class="pr">💰${price}</span>` : `<span class="sr">${stars(star)}</span>`}
  </button>`;
}

// ---------------------------------------------------------------- Accueil
export function renderHome(st) {
  const meta = st.meta;
  const run = meta.run;
  return `
  <div class="dm-home">
    <div class="dm-title">
      <h1>🏰 Maître du donjon</h1>
      <p>Creusez votre repaire, peuplez-le de monstres et de pièges, et empêchez les héros d’atteindre le Cœur.
        Survivez à ${NIGHTS} nuits pour régner sur le royaume souterrain.</p>
      <div class="dm-chips">
        <span class="chip">👻 <b>${meta.souls || 0}</b> âmes</span>
        <span class="chip">🏆 Record : nuit ${meta.best || 0}</span>
        <span class="chip">⛓️ ${(meta.captives || []).length} captif${(meta.captives || []).length > 1 ? 's' : ''}</span>
      </div>
    </div>
    <div class="dm-home-btns">
      ${run && !run.over ? `<button class="primary" data-act="continue">▶ Continuer · nuit ${run.night}</button>` : ''}
      <button class="${run && !run.over ? '' : 'primary'}" data-act="newRun">⚔️ Nouvelle partie</button>
      <button data-act="unlocks">📜 Grimoire du maître</button>
      <button data-act="raids">🗡️ Raids</button>
      <button class="ghost" data-act="help">❓ Comment jouer</button>
      <button class="ghost" data-act="quit">◀ Menu principal</button>
    </div>
  </div>`;
}

export function renderDiff(st) {
  const cur = st.meta.diff || (st.meta.runs ? 'maitre' : 'apprenti');
  return `
  <div class="dm-modal"><div class="panel ornate dm-diff">
    <h2>Choisissez la difficulté</h2>
    <div class="dm-diff-list">${Object.entries(DIFFS).map(([id, d]) => `<button class="${id === cur ? 'primary' : ''}" data-act="diff" data-id="${id}">
      ${art(DIFF_ART[id] || id, 'ic')}<b>${esc(d.name)}</b><span class="small">${esc(d.desc)}</span><span class="small muted">Âmes ×${d.souls}</span></button>`).join('')}</div>
    <button class="ghost small" data-act="closeModal">Annuler</button>
  </div></div>`;
}

export function renderHelp() {
  return `
  <div class="dm-modal"><div class="panel ornate dm-help">
    <h2>❓ Comment jouer</h2>
    <ul>
      <li><b>Chaque nuit</b>, des héros entrent par la surface et descendent salle après salle vers le <b>Cœur</b> ❤️. S’ils le brisent, la partie est perdue.</li>
      <li><b>Entre deux nuits</b>, achetez des cartes à la boutique 💰 et posez-les dans les salles (touchez une carte, puis un emplacement).</li>
      <li><b>Trois cartes identiques fusionnent</b> en une carte plus forte : ★ → ★★ → ★★★.</li>
      <li><b>Pièges</b> 🗡️ : ils frappent quand les héros entrent dans la salle. <b>Objets</b> 🏮 : ils renforcent la salle.</li>
      <li><b>Pendant l’assaut</b>, lancez vos sorts avec la mana 🔷 : ils visent la salle où se trouvent les héros.</li>
      <li>⛏️ <b>Creusez</b> de nouvelles salles pour allonger le chemin des héros.</li>
      <li>Les héros vaincus peuvent être <b>capturés</b> : envoyez-les en <b>raid</b> contre les donjons des autres joueurs.</li>
      <li>🛒 <b>Améliorez la boutique</b> avec votre or (4 niveaux) : chaque niveau met en vente des monstres, pièges et objets plus puissants, jusqu’à la fin de la partie.</li>
      <li>Pièges à statuts : <b>poison</b> 🧪 (dégâts dans la durée), <b>gel</b> ❄️ (les héros frappent 2× moins vite), <b>brûlé</b> 🔥 (dégâts dans la durée et +30 % de dégâts subis).</li>
      <li>Même en cas de défaite, vous gagnez des <b>âmes</b> 👻 : dans le Grimoire, renforcez la <b>salle du Cœur</b> (pièges, nids d’œufs de boss qui éclosent après 10, 15 ou 20 nuits tenues), vos sorts et votre économie.</li>
    </ul>
    <button class="primary" data-act="closeModal">J’ai compris</button>
  </div></div>`;
}

// ---------------------------------------------------------------- Préparation d'une nuit
function topBar(st, extra = '') {
  const run = st.run;
  return `
  <div class="dm-top">
    <button class="ghost small" data-act="home" title="Menu du mode">☰</button>
    <span class="chip night">🌙 Nuit <b>${run.night}</b>/${NIGHTS}${run.diff && run.diff !== 'maitre' ? ` · ${art(DIFF_ART[run.diff], 'inl')}` : ''}</span>
    <span class="chip gold">💰 <b>${run.gold}</b></span>
    <span class="chip heart ${run.heart.hp < run.heart.max * 0.35 ? 'low' : ''}">❤️ <b>${Math.ceil(run.heart.hp)}</b>/${run.heart.max}</span>
    ${extra}
  </div>`;
}

function wavePreview(run) {
  return `<div class="dm-wave">
    <span class="kicker">Vague</span>
    <div class="dm-wave-heroes">${run.wave.heroes.map((h) => `<span class="wh ${h.champion ? 'champ' : ''}" title="${esc(HEROES[h.classId]?.name || '')} niv. ${h.level} — ${esc(HEROES[h.classId]?.desc || '')}">${portrait(h.classId, 'tiny')}<small>${h.champion ? '👑' : ''}${h.level}</small></span>`).join('')}</div>
  </div>`;
}

function selectionInfo(st) {
  const run = st.run;
  const sel = st.sel;
  if (!sel) {
    return run.bench.length ? '<div class="dm-info hint muted small">Touchez une carte de la réserve, puis un emplacement ➕ dans le donjon.</div>' : '';
  }
  const c = sel.card;
  const d = cardDef(c.id);
  const kind = CARD_KIND(c.id);
  return `<div class="dm-info">
    <b>${art(c.id, 'inl')} ${esc(d.name)} <span class="sr">${stars(c.star)}</span></b>
    <span class="small muted">${KIND_LABEL[kind]}${kind === 'monster' ? ` · ${statsLine(c.id, c.star)}` : ''}</span>
    <span class="small">${esc(d.desc)}</span>
    <span class="row-btns">
      ${sel.where === 'room' ? '<button class="small" data-act="unplace">↩ Réserve</button>' : ''}
      <button class="small ghost" data-act="sell">Vendre +${sellValue(c)}💰</button>
    </span>
  </div>`;
}

export function renderBuild(st) {
  const run = st.run;
  const shop = run.shop.map((id, i) => (id ? card(id, { act: 'buy', data: `data-i="${i}"`, price: cardDef(id).cost, poor: cardDef(id).cost > run.gold }) : card(null, { empty: true }))).join('');
  const bench = Array.from({ length: BENCH }, (_, i) => {
    const c = run.bench[i];
    return c ? card(c.id, { star: c.star, act: 'pick', data: `data-uid="${c.uid}"`, sel: st.sel?.card.uid === c.uid }) : card(null, { empty: true });
  }).join('');
  const hurt = run.heart.hp < run.heart.max;
  const lv = run.shopLevel || 1;
  const L = SHOP_LEVELS[lv - 1];
  const upCost = shopUpgradeCost(run);
  const next = SHOP_LEVELS[lv];
  const shopLvl = `<span class="dm-shoplv" title="Niveau de boutique ${lv}/${SHOP_LEVELS.length}">${L.icon}<small>${lv}/${SHOP_LEVELS.length}</small></span>`;
  const upBtn = upCost === null ? '' : `<button class="dm-shopup" data-act="upgradeShop" ${run.gold < upCost ? 'disabled' : ''} title="${esc(next.name)} : de nouvelles cartes en vente jusqu’à la fin de la partie">⬆️<small>${esc(next.name)}</small><b>💰${upCost}</b></button>`;
  return `
  ${topBar(st, `<span class="grow"></span>${wavePreview(run)}`)}
  <div class="dm-bottom">
    <div class="dm-row">
      <span class="lbl">Boutique ${shopLvl}</span>
      <div class="dm-cards">${shop}</div>
      <button class="dm-reroll" data-act="reroll" ${run.gold < rerollCost() ? 'disabled' : ''}>🎲<small>💰${rerollCost()}</small></button>
      ${upBtn}
    </div>
    <div class="dm-row">
      <span class="lbl">Réserve</span>
      <div class="dm-cards">${bench}</div>
      ${selectionInfo(st)}
    </div>
    <div class="dm-actions">
      ${hurt ? `<button class="small" data-act="repair" ${run.gold < REPAIR.gold ? 'disabled' : ''}>❤️ +${REPAIR.hp} · 💰${REPAIR.gold}</button>` : ''}
      <button class="primary go" data-act="fight">⚔️ Lancer la nuit ${run.night}</button>
    </div>
  </div>`;
}

// ---------------------------------------------------------------- Assaut
export function renderAssault(st) {
  const s = st.assault;
  const raid = st.mode === 'raid' || st.mode === 'report';
  const spells = raid ? '' : s.spells.map((id) => {
    const sp = SPELLS[id];
    return `<button class="dm-spell" data-act="cast" data-id="${id}" ${canCast(s, id) ? '' : 'disabled'} title="${esc(sp.desc)}">
      ${art(`sp_${id}`, 'ic')}<span class="nm">${esc(sp.name)}</span><span class="mn">🔷${sp.mana}</span></button>`;
  }).join('');
  const title = st.mode === 'raid' ? `🗡️ Raid sur « ${esc(st.raidTarget?.name || '?')} »` : st.mode === 'report' ? `🛡️ Raid de ${esc(st.report?.attackerName || '?')}` : `🌙 Nuit ${st.run.night}/${NIGHTS}`;
  return `
  <div class="dm-top">
    <span class="chip night">${title}</span>
    <span class="grow"></span>
    <button class="small" data-act="speed">${st.speed === 1 ? '▶ ×1' : st.speed === 2 ? '⏩ ×2' : '⏩ ×4'}</button>
    <button class="small ghost" data-act="pause">${st.paused ? '▶' : '⏸'}</button>
    ${raid ? '<button class="small ghost" data-act="skip">⏭</button>' : ''}
  </div>
  ${raid ? '' : `<div class="dm-mana"><span>🔷</span><div class="bar"><i data-mana style="width:${(100 * s.mana) / MANA_MAX}%"></i></div><b data-mana-n>${Math.floor(s.mana)}</b></div>`}
  <div class="dm-spells">${spells}</div>
  <ul class="dm-log" data-log>${s.log.slice(-3).map((l) => `<li>${esc(l)}</li>`).join('')}</ul>
  ${st.paused ? '<div class="dm-paused">⏸ Pause</div>' : ''}`;
}

/** Mise à jour légère pendant l'assaut (sans tout redessiner). */
export function patchAssault(root, st) {
  const s = st.assault;
  const bar = root.querySelector('[data-mana]');
  if (bar) bar.style.width = `${(100 * s.mana) / MANA_MAX}%`;
  const n = root.querySelector('[data-mana-n]');
  if (n) n.textContent = Math.floor(s.mana);
  root.querySelectorAll('.dm-spell').forEach((b) => { b.disabled = !canCast(s, b.dataset.id); });
  const log = root.querySelector('[data-log]');
  const key = s.log.length + (s.log[s.log.length - 1] || '');
  if (log && log.dataset.key !== key) {
    log.dataset.key = key;
    log.innerHTML = s.log.slice(-3).map((l) => `<li>${esc(l)}</li>`).join('');
  }
}

// ---------------------------------------------------------------- Fin de nuit / fin de partie
export function renderNightEnd(st) {
  const e = st.nightEnd;
  const run = st.run;
  const inc = e.income;
  return `
  <div class="dm-modal"><div class="panel ornate dm-result">
    <h2 class="${e.dmWin ? 'result-ok' : 'result-bad'}">${e.dmWin ? `🏆 Nuit ${e.night} : les héros sont tombés !` : `💔 Nuit ${e.night} : le Cœur a été touché`}</h2>
    <ul class="lines">
      <li>☠️ ${e.kills} héros vaincu${e.kills > 1 ? 's' : ''} · 💰 +${e.bounty} de butin</li>
      ${e.heartLost ? `<li>❤️ Le Cœur a perdu ${Math.round(e.heartLost)} PV</li>` : '<li>❤️ Le Cœur est intact</li>'}
      ${inc ? `<li>💰 Revenu : +${inc.base}${inc.interest ? ` · intérêts +${inc.interest}` : ''}</li>` : ''}
      ${(st.nightCaptives || []).map((c) => `<li>⛓️ ${esc(c.name)} (${esc(HEROES[c.classId]?.name || '')}) est capturé</li>`).join('')}
      ${(st.merged || []).map((m) => `<li>✨ Fusion : ${esc(cardDef(m.id).name)} ${stars(m.star)}</li>`).join('')}
      ${(st.hatched || []).map((e) => `<li>🐣 <b>${esc(e.name)}</b> éclot : ${esc(MONSTERS[e.boss].name)} garde désormais la salle du Cœur !</li>`).join('')}
    </ul>
    ${!run.over ? `<div class="dm-next">${wavePreview(run)}</div><button class="primary" data-act="nextNight">Préparer la nuit ${run.night} ▶</button>` : '<button class="primary" data-act="runEnd">Voir le bilan ▶</button>'}
  </div></div>`;
}

export function renderRunEnd(st) {
  const r = st.runEnd;
  return `
  <div class="dm-modal"><div class="panel ornate dm-result">
    <h2 class="${r.won ? 'result-ok' : 'result-bad'}">${r.won ? '👑 Victoire ! Le royaume renonce à vous déloger.' : `💥 Le Cœur est brisé à la nuit ${r.night}`}</h2>
    <ul class="lines">
      <li>🌙 ${r.nights} nuit${r.nights > 1 ? 's' : ''} tenue${r.nights > 1 ? 's' : ''}${r.record ? ' — <b>nouveau record !</b>' : ''}</li>
      <li>☠️ ${r.kills} héros vaincus</li>
      <li>👻 +${r.souls} âmes (total ${r.total})${r.shards ? ` · 💎 +${r.shards} éclats` : ''}</li>
      ${r.canBuy ? `<li>📜 Vous pouvez débloquer : <b>${esc(r.canBuy)}</b></li>` : ''}
    </ul>
    <div class="row-btns">
      <button class="primary" data-act="unlocks">📜 Grimoire du maître</button>
      <button data-act="newRun">⚔️ Rejouer</button>
      <button class="ghost" data-act="home">◀ Retour</button>
    </div>
  </div></div>`;
}

// ---------------------------------------------------------------- Grimoire du maître (déblocages)
export function renderUnlocks(st) {
  const meta = st.meta;
  const item = ([id, u]) => {
    const state = unlockState(meta, id);
    return `<button class="dm-unlock ${state}" data-act="buyUnlock" data-id="${id}">
      ${art(UNLOCK_ART[id] || id, 'ic')}
      <span><b>${esc(u.name)}</b><br><span class="small muted">${esc(u.desc)}</span></span>
      <span class="cost">${state === 'owned' ? '✅' : state === 'locked' ? `🔒 ${esc(UNLOCKS[u.req].name)}` : `👻 ${u.cost}`}</span>
    </button>`;
  };
  const groups = Object.entries(UNLOCK_GROUPS).map(([g, title]) => `
    <h3 class="dm-unlock-h">${esc(title)}</h3>
    ${g === 'heart' ? renderNest(meta) : ''}
    <div class="dm-unlock-grid">${Object.entries(UNLOCKS).filter(([, u]) => u.group === g).map(item).join('')}</div>`).join('');
  return `
  <div class="dm-modal"><div class="panel ornate dm-unlocks">
    <div class="dm-head"><h2>📜 Grimoire du maître</h2><span class="chip">👻 <b>${meta.souls || 0}</b> âmes</span><span class="grow"></span><button class="ghost small" data-act="home">◀ Retour</button></div>
    <p class="muted small">Les âmes se gagnent à chaque partie, même perdue. Ces améliorations sont permanentes. Les monstres, pièges et objets se débloquent pendant la partie en améliorant la boutique.</p>
    ${groups}
  </div></div>`;
}

/** Nids de la salle du Cœur : œufs en incubation (nuits tenues, toutes parties confondues) et boss éclos. */
function renderNest(meta) {
  const slots = nestSlots(meta);
  const nest = meta.nest || [];
  const cells = Array.from({ length: 3 }, (_, i) => {
    if (i >= slots) return `<div class="dm-nest locked">🔒<span class="small muted">${esc(UNLOCKS[`nest${i + 1}`].name)}</span></div>`;
    const e = nest[i];
    if (!e || !EGGS[e.egg]) return '<div class="dm-nest empty">🥚<span class="small muted">Nid vide</span></div>';
    const egg = EGGS[e.egg];
    const done = e.nights >= egg.need;
    return `<div class="dm-nest ${done ? 'hatched' : ''}">${art(done ? egg.boss : e.egg, 'ic')}
      <span><b>${esc(done ? MONSTERS[egg.boss].name : egg.name)}</b><br><span class="small muted">${done ? esc(MONSTERS[egg.boss].desc) : `Éclosion : ${e.nights}/${egg.need} nuits`}</span></span>
      ${done ? '' : `<i class="dm-nest-bar"><i style="width:${(100 * e.nights) / egg.need}%"></i></i>`}</div>`;
  }).join('');
  const eggs = Object.entries(EGGS).map(([id, egg]) => `<button class="dm-unlock ${!slots ? 'locked' : (meta.souls || 0) >= egg.cost ? 'buyable' : 'poor'}" data-act="buyEgg" data-id="${id}">
      ${art(id, 'ic')}<span><b>${esc(egg.name)}</b><br><span class="small muted">${esc(egg.desc)} Donne : ${esc(MONSTERS[egg.boss].name)}.</span></span><span class="cost">👻 ${egg.cost}</span></button>`).join('');
  return `<div class="dm-nests">${cells}</div><div class="dm-unlock-grid">${eggs}</div>`;
}

// ---------------------------------------------------------------- Raids
export function renderRaids(st) {
  const meta = st.meta;
  const caps = meta.captives || [];
  const pick = st.raidPick || [];
  const capsHtml = caps.map((h, i) => `<button class="captive ${pick.includes(i) ? 'on' : ''}" data-act="raidPick" data-i="${i}">${portrait(h.classId, 'tiny')}<b>${esc(h.name)}</b><span class="small muted">${esc(HEROES[h.classId]?.name || '')} niv. ${h.heroLevel || 1}</span></button>`).join('');
  const targets = st.raidTargets;
  const list = !targets ? '<p class="muted small">Chargement des donjons…</p>' : targets.map((d, i) => `
    <div class="raid-target"><span><b>${d.ai ? '🤖' : '🏰'} ${esc(d.name)}</b><br><span class="small muted">nuit ${d.night || d.level} · ${(d.rooms || []).length} salles · ❤️ ${d.heart?.max || '?'}${(d.heartRoom?.bosses || []).length ? ` · 🐣 ${d.heartRoom.bosses.map((b) => esc(MONSTERS[b]?.name || b)).join(', ')}` : ''}${d.ai ? ' · ordinateur' : ''}</span></span>
      <button class="small" data-act="raidGo" data-i="${i}" ${pick.length ? '' : 'disabled'}>⚔️ Attaquer</button></div>`).join('');
  const reports = st.raidReports;
  const rep = !reports ? '<p class="muted small">Chargement…</p>' : !reports.length ? '<p class="muted small">Personne n’a encore attaqué votre donjon.</p>'
    : reports.map((r, i) => {
      const claimed = meta.claimed?.[r.id];
      return `<div class="raid-report ${r.dmWin ? 'won' : 'lost'}"><span>${r.dmWin ? '🛡️' : '💥'} <b>${esc(r.attackerName || '?')}</b> : ${r.dmWin ? 'repoussé' : 'a brisé votre Cœur'}<br>
        <span class="small muted">${new Date(r.at).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })} · ${(r.heroes || []).map((h) => esc(h.name)).join(', ')}</span></span>
        <span class="row-btns"><button class="small" data-act="reportWatch" data-i="${i}">▶ Revoir</button>${r.dmWin && !claimed ? `<button class="small primary" data-act="reportClaim" data-i="${i}">👻 +2</button>` : ''}</span></div>`;
    }).join('');
  return `
  <div class="dm-modal"><div class="panel ornate dm-raids">
    <div class="dm-head"><h2>🗡️ Raids</h2><span class="grow"></span><button class="ghost small" data-act="home">◀ Retour</button></div>
    <div class="raid-cols">
      <div>
        <h3>Vos captifs <span class="muted small">(jusqu’à 4)</span></h3>
        <div class="captives">${capsHtml || '<p class="muted small">Aucun captif : les héros vaincus pendant vos nuits peuvent être capturés.</p>'}</div>
        <h3>Donjons à attaquer</h3>
        <div class="raid-list">${list}</div>
      </div>
      <div>
        <h3>Défense de votre donjon</h3>
        <p class="muted small">Les 3 dernières nuits tenues de chaque partie sont publiées. Un donjon vaincu disparaît de la liste des raids.</p>
        <div class="raid-list">${rep}</div>
      </div>
    </div>
  </div></div>`;
}

export function renderRaidEnd(st) {
  const r = st.raidEnd;
  return `
  <div class="dm-modal"><div class="panel ornate dm-result">
    <h2 class="${r.win ? 'result-ok' : 'result-bad'}">${r.title}</h2>
    <ul class="lines">${r.lines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>
    <div class="row-btns"><button class="primary" data-act="raids">Continuer ▶</button></div>
  </div></div>`;
}

export { MAX_ROOMS, digCost, incomeFor };
