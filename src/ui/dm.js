// Écrans du mode « Maître du donjon » : construction du donjon, replay d'un assaut, raids asynchrones.
import { ENEMIES } from '../data/events.js';
import { CLASSES } from '../data/classes.js';
import { dmProgress, dmCatalog, layoutCost, monsterCost, TRAP_COST } from '../core/dungeonmaster.js';
import { portrait } from './common.js';
import { esc } from './dom.js';

const roomIcon = (s) => (!s ? '➕' : s.kind === 'trap' ? '🪤' : s.kind === 'elite' ? '💀' : '⚔️');
const roomName = (s) => (!s ? 'Salle vide' : s.kind === 'trap' ? 'Piège' : `${ENEMIES[s.id]?.name || '?'}${s.kind === 'elite' ? ' (élite)' : ''}`);
const roomCost = (s) => (!s ? 0 : s.kind === 'trap' ? TRAP_COST : monsterCost(s.id, s.kind === 'elite'));

// ---------- Construction ----------
export function renderDm(app) {
  const p = dmProgress(app.profile);
  const cat = dmCatalog(app.profile);
  const lay = app.dm.layout;
  const cost = layoutCost(lay);
  const sel = app.dm.sel;
  const slots = Array.from({ length: cat.slots - 1 }, (_, i) => lay.rooms[i] || null);
  const slotCards = slots.map((s, i) => `<button class="dm-slot ${sel === i ? 'on' : ''} ${s ? s.kind : 'empty'}" data-action="dmSlot" data-i="${i}">
      <span class="n">${i + 1}</span><span class="ico">${roomIcon(s)}</span><span class="nm">${esc(roomName(s))}</span>${s ? `<span class="c">💰${roomCost(s)}</span>` : ''}</button>`).join('<span class="arrow">›</span>');
  const bossCard = `<button class="dm-slot boss ${sel === 'boss' ? 'on' : ''}" data-action="dmSlot" data-i="boss"><span class="n">👑</span><span class="ico">👹</span><span class="nm">${esc(ENEMIES[lay.boss]?.name || 'Gardien')}</span><span class="c">gratuit</span></button>`;
  let palette;
  if (sel === 'boss') {
    palette = cat.bosses.map((id) => `<button class="dm-pick ${lay.boss === id ? 'on' : ''}" data-action="dmBoss" data-id="${id}"><b>👹 ${esc(ENEMIES[id].name)}</b><span class="small muted">${ENEMIES[id].hp} PV · ${ENEMIES[id].dmg} dég.</span></button>`).join('');
  } else {
    const left = cat.budget - cost + roomCost(lay.rooms[sel]);
    palette = `<button class="dm-pick" data-action="dmPlace" data-kind="trap" ${TRAP_COST > left ? 'disabled' : ''}><b>🪤 Piège</b><span class="small muted">un piège au hasard · 💰${TRAP_COST}</span></button>`
      + cat.monsters.map((id) => {
        const c = monsterCost(id, app.dm.elite);
        return `<button class="dm-pick" data-action="dmPlace" data-kind="${app.dm.elite ? 'elite' : 'monster'}" data-id="${id}" ${c > left ? 'disabled' : ''}>
          <b>${app.dm.elite ? '💀' : '⚔️'} ${esc(ENEMIES[id].name)}</b><span class="small muted">${ENEMIES[id].hp} PV · ${ENEMIES[id].dmg} dég. · 💰${c}</span></button>`;
      }).join('')
      + (lay.rooms[sel] ? `<button class="dm-pick ghost" data-action="dmClear"><b>✕ Vider la salle</b></button>` : '');
  }
  return `
  <div class="screen"><div class="panel ornate dm">
    <div class="dm-head">
      <h2>🏰 Maître du donjon</h2>
      <span class="chip">Niveau ${p.level} · ${p.xp}/${p.need} XP</span>
      <span class="chip ${cost > cat.budget ? 'bad' : 'gold'}">💰 ${cost} / ${cat.budget}</span>
      <span class="chip">⛓️ ${p.captives.length} captif${p.captives.length > 1 ? 's' : ''}</span>
      <span class="grow"></span>
      <button class="ghost small" data-action="menu">◀ Menu</button>
    </div>
    <p class="muted small">Placez vos monstres et vos pièges : des héros vont tenter de traverser votre donjon. Arrêtez-les le plus tôt possible ! Les héros vaincus deviennent vos captifs, à envoyer contre les donjons des autres joueurs.</p>
    <div class="dm-track">${slotCards}<span class="arrow">›</span>${bossCard}</div>
    <div class="dm-palette">
      ${sel === 'boss' ? '' : `<label class="dm-elite"><input type="checkbox" data-action="dmElite" ${app.dm.elite ? 'checked' : ''}/> Élite (×2 coût, plus fort)</label>`}
      <div class="dm-picks">${palette}</div>
    </div>
    <div class="action-bar">
      <button class="primary grow" data-action="dmAssault">⚔️ Lancer l'assaut des héros</button>
      <button data-action="raids">🗡️ Raids et rapports</button>
      <button class="ghost" data-action="dmSmart">✨ Donjon conseillé</button>
    </div>
  </div></div>`;
}

// ---------- Replay d'un assaut (la scène 3D montre le combat, ce panneau raconte) ----------
export function renderDmWatch(app) {
  const run = app.dmRun;
  const g = run.res.frames[Math.min(run.idx, run.res.frames.length - 1)];
  const r = g.lastResult;
  const heroes = Object.entries(g.party).map(([uid, m]) => {
    const h = run.players[uid];
    return `<span class="dm-hero ${m.alive ? '' : 'dead'}">${portrait(h.classId, 'tiny')}<b>${esc(h.name)}</b> ${m.alive ? `${Math.max(0, m.hp)}/${m.maxHp}` : '☠️'}</span>`;
  }).join('');
  const dots = Array.from({ length: run.res.total }, (_, i) => `<span class="dot ${i + 1 < g.roomIndex ? 'past' : i + 1 === g.roomIndex ? 'now' : ''}"></span>`).join('');
  const done = run.done;
  const verdict = run.res.dmWin === (run.kind !== 'raid');
  return `
  <div class="hud"><div class="panel ornate sheet dm-watch" data-sheet>
    <div class="dm-watch-head">
      <span class="kicker">${esc(run.title)}</span>
      <span class="dots">${dots}</span>
      <span class="grow"></span>
      ${done ? '<button class="small primary" data-action="dmBack">Continuer ▶</button><button class="small" data-action="dmReplay">↺ Revoir</button>' : `<button class="small" data-action="dmSpeed">${run.speed > 1 ? '⏩ ×3' : '▶ ×1'}</button><button class="small ghost" data-action="dmSkip">⏭ Résultat</button>`}
    </div>
    <div class="dm-heroes">${heroes}</div>
    ${done ? `
      <h3 class="${verdict ? 'result-ok' : 'result-bad'}">${run.kind === 'raid'
        ? (run.res.dmWin ? '☠️ Vos captifs sont tombés' : '🏆 Vos captifs ont traversé le donjon !')
        : (run.res.dmWin ? `🏆 Les héros sont tombés à la salle ${run.res.depth} / ${run.res.total}` : `😖 Les héros ont vaincu votre gardien`)}</h3>
      ${run.summary ? `<ul class="lines">${run.summary.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>` : ''}`
    : `<ul class="lines">${(r?.lines || ['Les héros entrent dans le donjon…']).slice(-4).map((l) => `<li>${esc(l)}</li>`).join('')}</ul>`}
  </div></div>`;
}

// ---------- Raids asynchrones ----------
export function renderRaids(app) {
  const p = dmProgress(app.profile);
  const pick = app.raidPick || [];
  const caps = p.captives.map((h, i) => `<button class="captive ${pick.includes(i) ? 'on' : ''}" data-action="raidPick" data-i="${i}">${portrait(h.classId, 'tiny')}<b>${esc(h.name)}</b><span class="small muted">${esc(CLASSES[h.classId]?.name || '')} niv. ${h.heroLevel || 1}</span></button>`).join('');
  const targets = app.raidTargets;
  const list = !targets ? '<p class="muted">Chargement des donjons…</p>' : targets.map((d, i) => `
    <div class="raid-target"><span><b>🏰 ${esc(d.name)}</b><br><span class="small muted">maître niv. ${d.level} · ${(d.layout?.rooms || []).length + 1} salles${d.ai ? ' · ordinateur' : ''}</span></span>
      <button class="small" data-action="raidGo" data-i="${i}" ${pick.length ? '' : 'disabled'}>⚔️ Attaquer</button></div>`).join('');
  const reports = app.raidReports;
  const rep = !reports ? '<p class="muted small">Chargement…</p>' : !reports.length ? '<p class="muted small">Personne n’a encore attaqué votre donjon.</p>'
    : reports.map((r, i) => {
      const claimed = app.profile.dm?.claimed?.[r.id];
      return `<div class="raid-report ${r.dmWin ? 'won' : 'lost'}"><span>${r.dmWin ? '🛡️' : '💥'} <b>${esc(r.attackerName || '?')}</b> : ${r.dmWin ? `arrêté salle ${r.depth}/${r.total}` : 'a traversé votre donjon'}<br>
        <span class="small muted">${new Date(r.at).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })} · ${(r.heroes || []).map((h) => esc(h.name)).join(', ')}</span></span>
        <span class="row-btns"><button class="small" data-action="reportWatch" data-i="${i}">▶ Revoir</button>${r.dmWin && !claimed ? `<button class="small primary" data-action="reportClaim" data-i="${i}">💎 +3</button>` : ''}</span></div>`;
    }).join('');
  return `
  <div class="screen"><div class="panel ornate dm raids">
    <div class="dm-head"><h2>🗡️ Raids</h2><span class="grow"></span><button class="ghost small" data-action="dm">◀ Mon donjon</button></div>
    <div class="raid-cols">
      <div>
        <h3>Vos captifs <span class="muted small">(choisissez jusqu'à 3 héros)</span></h3>
        <div class="captives">${caps || '<p class="muted small">Aucun captif : battez des héros dans votre donjon pour en capturer.</p>'}</div>
        <h3>Donjons à attaquer</h3>
        <div class="raid-list">${list}</div>
      </div>
      <div>
        <h3>Défense de votre donjon</h3>
        <div class="raid-list">${rep}</div>
      </div>
    </div>
  </div></div>`;
}
