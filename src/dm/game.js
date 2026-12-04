// Contrôleur du mode « Maître du donjon » : écrans, partie en cours, assauts en direct, raids.
// main.js appelle openDungeonMaster(ctx) ; ce module gère ensuite son propre écran jusqu'au retour au menu.
import { createLair } from '../scene/lair.js';
import { DT, newRun, buy, reroll, place, unplace, sell, dig, digCost, repair, findCard, endNight, soulsFor,
  createAssault, stepAssault, castSpell, assaultResult, runAssault, publishable, aiDungeon, raidHeroes, mergeAll } from './engine.js';
import { UNLOCKS, unlockState, MAX_ROOMS, SLOTS, maxTier, availableSpells, hasUnlock, CARD_KIND } from './data.js';
import { renderHome, renderHelp, renderBuild, renderAssault, patchAssault, renderNightEnd, renderRunEnd, renderUnlocks, renderRaids, renderRaidEnd, renderDiff } from './ui.js';

const todayKey = () => new Date().toISOString().slice(0, 10);

/**
 * ctx : { profile, uid, name, save(), raids, toast(msg), exit(), onShards?(n) }
 */
export function openDungeonMaster(ctx) {
  const root = document.createElement('div');
  root.className = 'dm-root';
  const stage = document.createElement('div');
  stage.className = 'dm-stage';
  const ui = document.createElement('div');
  ui.className = 'dm-ui';
  root.append(stage, ui);
  document.body.appendChild(root);
  const lair = createLair(stage);

  const profile = ctx.profile;
  const meta = profile.dmMode || (profile.dmMode = { souls: 0, unlocks: {}, best: 0, runs: 0, wins: 0, captives: [] });
  // anciens captifs (première version du mode) : on les garde
  if (!meta.migrated) { meta.captives = [...(meta.captives || []), ...Object.values(profile.dm?.captives || {})].slice(-12); meta.migrated = true; }
  const st = { view: 'home', meta, run: meta.run || null, sel: null, speed: 1, paused: false, modal: null };
  let saveTimer = null;
  const save = (now = false) => {
    meta.run = st.run && !st.run.over ? st.run : null;
    clearTimeout(saveTimer);
    if (now) ctx.save(); else saveTimer = setTimeout(() => ctx.save(), 800);
  };
  const toast = ctx.toast;

  // ---------- Affichage ----------
  function render() {
    let html = '';
    if (st.view === 'home') html = renderHome(st);
    else if (st.view === 'build') html = renderBuild(st);
    else if (st.view === 'assault') html = renderAssault(st);
    if (st.modal === 'help') html += renderHelp();
    else if (st.modal === 'nightEnd') html += renderNightEnd(st);
    else if (st.modal === 'runEnd') html += renderRunEnd(st);
    else if (st.modal === 'unlocks') html += renderUnlocks(st);
    else if (st.modal === 'raids') html += renderRaids(st);
    else if (st.modal === 'raidEnd') html += renderRaidEnd(st);
    else if (st.modal === 'diff') html += renderDiff(st);
    ui.innerHTML = html;
    ui.dataset.view = st.view;
    // la scène cadre la zone libre entre les panneaux
    requestAnimationFrame(() => {
      const top = ui.querySelector('.dm-top')?.getBoundingClientRect().bottom || 0;
      const bottomEl = ui.querySelector('.dm-bottom');
      const bottom = bottomEl ? window.innerHeight - bottomEl.getBoundingClientRect().top : 0;
      lair.setInsets(top, bottom);
    });
    if (st.view === 'build') {
      const sel = st.sel?.card ? findCard(st.run, st.sel.card.uid) : null;
      lair.setBuild({
        on: true,
        sel: sel?.where === 'room' ? { room: sel.room, slot: sel.slot } : null,
        dig: st.run.rooms.length < MAX_ROOMS ? { cost: digCost(st.run) } : null,
      });
    } else if (st.view !== 'assault') lair.setBuild({ on: false });
  }
  function showDungeon(rooms, heart) {
    lair.setRooms(rooms);
    lair.setHeart(heart);
  }
  function home() {
    stopAssault();
    st.view = 'home'; st.modal = null; st.sel = null;
    if (st.run && !st.run.over) showDungeon(st.run.rooms, st.run.heart);
    else showDungeon(aiDungeon('accueil', 6).rooms, { hp: 1, max: 1 });
    lair.overview(-1, 1);
    render();
  }

  // ---------- Partie ----------
  function startRun(diff) {
    st.run = newRun(meta, `${ctx.uid}-${Date.now().toString(36)}`, diff);
    meta.diff = diff;
    meta.runs = (meta.runs || 0) + 1;
    save();
    toBuild(true);
    if (!meta.seenHelp) { meta.seenHelp = true; st.modal = 'help'; render(); }
  }
  function toBuild(reframe = false) {
    stopAssault();
    st.view = 'build';
    st.sel = null;
    showDungeon(st.run.rooms, st.run.heart);
    render();
    if (reframe) requestAnimationFrame(() => requestAnimationFrame(() => lair.overview(0, Math.min(2, Math.floor(st.run.rooms.length / 3) + 1))));
  }
  const refresh = () => { lair.setRooms(st.run.rooms); lair.setHeart(st.run.heart); save(); render(); };
  function announceMerges(merged) {
    for (const m of merged || []) toast(`✨ Fusion ! ${'★'.repeat(m.star)}`);
  }

  // ---------- Assaut en direct ----------
  let acc = 0, uiAcc = 0, endTimer = null;
  function startAssault(s, mode) {
    st.assault = s;
    st.mode = mode;
    st.view = 'assault';
    st.paused = false;
    st.modal = null;
    acc = 0;
    lair.startAssault(s);
    render();
    lair.onFrame((dt) => {
      if (!st.assault || st.paused) { lair.setState(st.assault, 1); return; }
      acc += dt * st.speed;
      let n = 0;
      while (acc >= DT && !s.over && n++ < 12) {
        stepAssault(s);
        lair.stepped();
        while (st.replay && st.replay.k < st.replay.casts.length && st.replay.casts[st.replay.k].tick <= s.tick) castSpell(s, st.replay.casts[st.replay.k++].id);
        lair.play(s.events);
        s.events.length = 0;
        acc -= DT;
      }
      lair.setState(s, Math.min(1, acc / DT));
      uiAcc += dt;
      if (uiAcc > 0.15) { uiAcc = 0; patchAssault(ui, st); }
      if (s.over && !s.finished && !endTimer) { s.finished = true; endTimer = setTimeout(() => { endTimer = null; finishAssault(); }, 1800); }
    });
  }
  function stopAssault() {
    clearTimeout(endTimer); endTimer = null;
    lair.onFrame(null);
    if (st.assault) lair.endAssault();
    st.assault = null;
    st.replay = null;
  }
  function finishAssault() {
    const s = st.assault;
    if (!s) return;
    if (st.mode === 'night') {
      const res = assaultResult(s);
      const entry = endNight(st.run, res);
      st.nightEnd = entry;
      st.nightCaptives = res.captives;
      meta.captives = [...(meta.captives || []), ...res.captives].slice(-12);
      st.merged = [];
      if (res.dmWin) publish();
      if (st.run.over) endRun();
      save(true);
      st.modal = 'nightEnd';
      render();
    } else if (st.mode === 'raid') raidDone(s);
    else { stopAssault(); st.modal = 'raids'; render(); }
  }
  function endRun() {
    const run = st.run;
    const nights = run.history.filter((h) => h.dmWin).length;
    const souls = soulsFor(run);
    const record = nights > (meta.best || 0);
    meta.souls = (meta.souls || 0) + souls;
    meta.best = Math.max(meta.best || 0, nights);
    if (run.won) meta.wins = (meta.wins || 0) + 1;
    const shards = Math.floor(nights / 2);
    if (shards) profile.shards = (profile.shards || 0) + shards;
    const canBuy = Object.keys(UNLOCKS).filter((id) => unlockState(meta, id) === 'buyable').map((id) => UNLOCKS[id].name).slice(0, 3).join(', ');
    st.runEnd = { won: run.won, night: run.night, nights, kills: run.kills, souls, total: meta.souls, record, shards, canBuy };
  }
  function publish() {
    if (!ctx.raids) return;
    ctx.raids.publish(ctx.uid, publishable(st.run, ctx.name, Math.max(meta.best || 0, st.run.night - 1)))
      .catch((e) => console.warn('Publication du donjon impossible', e));
  }

  // ---------- Raids ----------
  async function openRaids() {
    stopAssault();
    st.view = 'home';
    st.modal = 'raids';
    st.raidPick = [];
    st.raidTargets = null;
    st.raidReports = null;
    render();
    // deux donjons de l'ordinateur : un avant-poste abordable et une forteresse à la mesure de votre record
    const hard = Math.max(4, Math.min(12, (meta.best || 0) + 2));
    const ai = [
      { ...aiDungeon(`ia-a-${todayKey()}`, 2), name: 'Avant-poste gobelin', level: 2 },
      { ...aiDungeon(`ia-f-${todayKey()}`, hard), name: 'Forteresse de l’ordinateur', level: hard },
    ];
    try {
      const list = await ctx.raids.list(20);
      st.raidTargets = [...ai, ...list.filter((d) => d.uid !== ctx.uid && Array.isArray(d.rooms) && d.heart)];
    } catch (e) { console.warn(e); st.raidTargets = ai; }
    try { st.raidReports = (await ctx.raids.reportsFor(ctx.uid, 20)).filter((r) => r.v === 2); } catch (e) { console.warn(e); st.raidReports = []; }
    if (st.modal === 'raids') render();
  }
  function raidGo(i) {
    const target = st.raidTargets?.[i];
    const caps = meta.captives || [];
    const chosen = (st.raidPick || []).map((k) => caps[k]).filter(Boolean);
    if (!target || !chosen.length) return;
    const seed = `raid-${ctx.uid}-${Date.now().toString(36)}`;
    const dungeon = { ...target, heart: { ...target.heart, hp: target.heart.max } };
    st.raidTarget = target;
    st.raidChosen = chosen;
    st.raidSeed = seed;
    showDungeon(dungeon.rooms, dungeon.heart);
    lair.overview(0);
    startAssault(createAssault(dungeon, raidHeroes(chosen), seed, { ai: true, raid: true }), 'raid');
  }
  function raidDone(s) {
    const target = st.raidTarget;
    const chosen = st.raidChosen;
    const win = !s.dmWin;
    const caps = meta.captives || [];
    const fallen = new Set(s.heroes.filter((h) => !h.alive).map((h) => Number(h.u.slice(1))));
    const back = chosen.filter((_, k) => !fallen.has(k)).map((h) => ({ ...h, heroLevel: Math.min(12, (h.heroLevel || 1) + 1) }));
    meta.captives = [...caps.filter((_, i) => !(st.raidPick || []).includes(i)), ...back];
    const souls = win ? 5 + Math.floor((target.level || 1) / 3) : 1;
    meta.souls = (meta.souls || 0) + souls;
    if (!target.ai && target.uid) {
      ctx.raids.report({
        v: 2, attacker: ctx.uid, attackerName: ctx.name.slice(0, 16), defender: target.uid, seed: st.raidSeed,
        dungeon: { rooms: target.rooms, heart: target.heart, spells: target.spells || [], night: target.night || 1 },
        heroes: chosen, dmWin: s.dmWin, depth: Math.max(0, s.cur), total: s.nRooms,
      }).catch((e) => console.warn('Rapport de raid non envoyé', e));
    }
    st.raidPick = [];
    save(true);
    stopAssault();
    st.raidEnd = {
      win,
      title: win ? `🏆 Le Cœur de « ${target.name} » est brisé !` : `☠️ Vos captifs sont tombés dans « ${target.name} »`,
      lines: [
        `👻 +${souls} âme${souls > 1 ? 's' : ''}`,
        back.length ? `⛓️ De retour (niveau +1) : ${back.map((h) => h.name).join(', ')}` : '⛓️ Aucun captif n’est revenu.',
      ],
    };
    st.modal = 'raidEnd';
    st.view = 'home';
    if (st.run && !st.run.over) showDungeon(st.run.rooms, st.run.heart);
    render();
  }
  function reportWatch(i) {
    const r = st.raidReports?.[i];
    if (!r?.dungeon) return;
    const dungeon = { ...r.dungeon, rooms: Object.values(r.dungeon.rooms || {}).map((x) => ({ s: Object.values(x.s || {}).map((c) => c || null) })) };
    dungeon.heart = { ...dungeon.heart, hp: dungeon.heart.max };
    st.report = r;
    showDungeon(dungeon.rooms, dungeon.heart);
    lair.overview(0);
    startAssault(createAssault(dungeon, raidHeroes(Object.values(r.heroes || {})), r.seed, { ai: true, raid: true }), 'report');
  }

  // ---------- Actions ----------
  const actions = {
    quit() { close(); },
    home,
    help() { st.modal = 'help'; render(); },
    closeModal() { st.modal = null; render(); },
    newRun() {
      if (st.run && !st.run.over && st.view === 'home' && !st.confirmNew) { st.confirmNew = true; toast('Une partie est en cours : touchez encore « Nouvelle partie » pour l’abandonner.'); return; }
      st.confirmNew = false;
      st.modal = 'diff';
      render();
    },
    diff(el) { st.modal = null; startRun(el.dataset.id); },
    continue() { if (st.run) toBuild(true); },
    unlocks() { stopAssault(); st.view = 'home'; st.modal = 'unlocks'; if (st.run && !st.run.over) showDungeon(st.run.rooms, st.run.heart); render(); },
    buyUnlock(el) {
      const id = el.dataset.id;
      const s = unlockState(meta, id);
      if (s === 'owned') return;
      if (s === 'locked') { toast(`🔒 Débloquez d’abord « ${UNLOCKS[UNLOCKS[id].req].name} ».`); return; }
      if (s === 'poor') { toast('👻 Pas assez d’âmes.'); return; }
      meta.souls -= UNLOCKS[id].cost;
      meta.unlocks = { ...(meta.unlocks || {}), [id]: true };
      // une partie en cours profite tout de suite des nouveaux monstres et sorts
      if (st.run && !st.run.over) { st.run.tier = maxTier(meta); st.run.spells = availableSpells(meta); }
      save(true);
      toast(`📜 ${UNLOCKS[id].name} débloqué !`);
      render();
    },
    raids: openRaids,
    raidPick(el) {
      const i = Number(el.dataset.i);
      const pick = new Set(st.raidPick || []);
      if (pick.has(i)) pick.delete(i); else if (pick.size < 4) pick.add(i); else toast('4 héros au plus par raid.');
      st.raidPick = [...pick];
      render();
    },
    raidGo(el) { raidGo(Number(el.dataset.i)); },
    reportWatch(el) { reportWatch(Number(el.dataset.i)); },
    reportClaim(el) {
      const r = st.raidReports?.[Number(el.dataset.i)];
      if (!r || !r.dmWin || meta.claimed?.[r.id]) return;
      meta.claimed = { ...(meta.claimed || {}), [r.id]: true };
      meta.souls = (meta.souls || 0) + 2;
      save(true);
      toast('👻 +2 âmes pour votre défense victorieuse !');
      render();
    },
    // construction
    buy(el) {
      const r = buy(st.run, Number(el.dataset.i));
      if (typeof r === 'string') { toast(r); return; }
      announceMerges(r.merged);
      // la nouvelle carte est sélectionnée : il reste à toucher un emplacement
      const last = st.run.bench[st.run.bench.length - 1];
      if (last && !r.merged.length) st.sel = { where: 'bench', card: last };
      refresh();
    },
    reroll() { const e = reroll(st.run); if (e) toast(e); refresh(); },
    pick(el) {
      const f = findCard(st.run, el.dataset.uid);
      st.sel = st.sel?.card.uid === el.dataset.uid ? null : f ? { where: f.where, card: f.card } : null;
      render();
    },
    slot(el) {
      const room = Number(el.dataset.room), slot = Number(el.dataset.slot);
      const there = st.run.rooms[room]?.s[slot];
      if (st.sel) {
        if (there && there.uid === st.sel.card.uid) { st.sel = null; render(); return; }
        const e = place(st.run, st.sel.card.uid, room, slot);
        if (e) { toast(e); return; }
        announceMerges(mergeAll(st.run));
        st.sel = null;
        refresh();
        return;
      }
      if (there) { st.sel = { where: 'room', card: there }; render(); }
      else toast('Choisissez d’abord une carte dans la réserve.');
    },
    unplace() { if (!st.sel) return; const e = unplace(st.run, st.sel.card.uid); if (e) toast(e); st.sel = null; refresh(); },
    sell() { if (!st.sel) return; const e = sell(st.run, st.sel.card.uid); if (e) toast(e); st.sel = null; refresh(); },
    dig() { const e = dig(st.run); if (e) { toast(e); return; } toast('⛏️ Nouvelle salle creusée : le Cœur recule !'); refresh(); },
    repair() { const e = repair(st.run); if (e) toast(e); refresh(); },
    fight() {
      const run = st.run;
      const placed = run.rooms.some((r) => r.s.some((c) => c && CARD_KIND(c.id) === 'monster'));
      if (!placed) { toast('Posez au moins un monstre dans une salle !'); return; }
      if (run.bench.length && !st.confirmFight) { st.confirmFight = true; toast(`Il reste ${run.bench.length} carte${run.bench.length > 1 ? 's' : ''} en réserve : touchez encore pour lancer la nuit.`); return; }
      st.confirmFight = false;
      st.sel = null;
      const dungeon = { rooms: run.rooms, heart: run.heart, spells: run.spells, night: run.night, diff: run.diff };
      startAssault(createAssault(dungeon, run.wave.heroes, `${run.seed}|n${run.night}`, { mana: run.manaStart }), 'night');
    },
    nextNight() { st.modal = null; toBuild(true); },
    runEnd() { st.modal = 'runEnd'; render(); },
    // assaut
    cast(el) {
      if (!st.assault || st.paused) return;
      if (castSpell(st.assault, el.dataset.id)) { lair.play(st.assault.events); st.assault.events.length = 0; patchAssault(ui, st); }
    },
    speed() { st.speed = st.speed === 1 ? 2 : st.speed === 2 ? 4 : 1; render(); },
    pause() { st.paused = !st.paused; render(); },
    skip() {
      const s = st.assault;
      if (!s) return;
      while (!s.over) { stepAssault(s); s.events.length = 0; }
      lair.stepped(); lair.setState(s, 1);
    },
  };

  function onClick(e) {
    const el = e.target.closest('[data-act]');
    if (!el || el.disabled) return;
    e.preventDefault();
    if (el.dataset.act !== 'fight') st.confirmFight = false;
    actions[el.dataset.act]?.(el);
  }
  root.addEventListener('click', onClick);

  function close() {
    stopAssault();
    save(true);
    lair.dispose();
    root.remove();
    ctx.exit();
  }

  lair.ready.then(() => { if (st.view === 'home') home(); });
  home();
  return { close };
}

export { SLOTS, hasUnlock };
