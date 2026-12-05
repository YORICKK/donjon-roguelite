// Contrôleur du mode « Maître du donjon » : écrans, partie en cours, assauts en direct, raids.
// main.js appelle openDungeonMaster(ctx) ; ce module gère ensuite son propre écran jusqu'au retour au menu.
import { createLair } from '../scene/lair.js';
import { DT, newRun, buy, reroll, place, unplace, sell, dig, digCost, repair, findCard, endNight, soulsFor,
  createAssault, stepAssault, assaultResult, runAssault, publishable, aiDungeon, raidHeroes, mergeAll, upgradeShop } from './engine.js';
import { cardDef, UNLOCKS, unlockState, MAX_ROOMS, SLOTS, hasUnlock, CARD_KIND, EGGS, nestSlots, heartRoomFor, RETIRED_UNLOCKS, RETIRED_SPELL_UNLOCKS, SHOP_LEVELS } from './data.js';
import { renderHome, renderHelp, renderBuild, renderAssault, patchAssault, renderNightEnd, renderRunEnd, renderUnlocks, renderRaids, renderRaidEnd, renderDiff } from './ui.js';

// ?turbo : mode caché pour le bot de test, la nuit se résout en quelques images (pas d'effets visuels).
const TURBO = typeof location !== 'undefined' && new URLSearchParams(location.search).has('turbo');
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
  // boutique à niveaux : les anciens bestiaires et monstres à débloquer sont remboursés
  if (!meta.v3) {
    let refund = 0;
    for (const [id, cost] of Object.entries(RETIRED_UNLOCKS)) if (meta.unlocks?.[id]) { refund += cost; delete meta.unlocks[id]; }
    meta.souls = (meta.souls || 0) + refund;
    meta.v3 = true;
    if (meta.run) { meta.run.shopLevel = meta.run.shopLevel || Math.min(4, meta.run.tier || 1); delete meta.run.tier; delete meta.run.extra; }
    if (refund) setTimeout(() => ctx.toast(`👻 Les bestiaires sont remplacés par la boutique à niveaux : ${refund} âmes vous sont rendues.`), 600);
  }
  // sorts du maître retirés : âmes rendues
  if (!meta.v4) {
    let refund = 0;
    for (const [id, cost] of Object.entries(RETIRED_SPELL_UNLOCKS)) if (meta.unlocks?.[id]) { refund += cost; delete meta.unlocks[id]; }
    meta.souls = (meta.souls || 0) + refund;
    meta.v4 = true;
    if (meta.run) { delete meta.run.spells; delete meta.run.manaStart; }
    if (refund) setTimeout(() => ctx.toast(`👻 Les sorts du maître sont retirés : ${refund} âmes vous sont rendues.`), 900);
  }
  meta.nest = meta.nest || [];
  const st = { view: 'home', meta, run: meta.run || null, sel: null, speed: 1, paused: false, modal: null };
  // turbo : le bot lit l'état de la partie (lecture seule, il joue toujours par les boutons)
  if (TURBO) window.__dm = { get run() { return st.run && JSON.parse(JSON.stringify(st.run)); }, cardDef, kind: CARD_KIND };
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
  function showDungeon(rooms, heart, heartRoom = heartRoomFor(meta)) {
    lair.setHeart(heart, heartRoom);
    lair.setRooms(rooms);
  }
  /** Une nuit tenue fait avancer l'incubation des œufs (toutes parties confondues). */
  function incubate() {
    const hatched = [];
    meta.nest.slice(0, nestSlots(meta)).forEach((e) => {
      if (!e || !EGGS[e.egg]) return;
      const need = EGGS[e.egg].need;
      if (e.nights >= need) return;
      e.nights += 1;
      if (e.nights >= need) hatched.push(EGGS[e.egg]);
    });
    return hatched;
  }
  function home() {
    stopAssault();
    st.view = 'home'; st.modal = null; st.sel = null;
    if (st.run && !st.run.over) showDungeon(st.run.rooms, st.run.heart);
    else showDungeon(aiDungeon('accueil', 6).rooms, { hp: 1, max: 1 }, heartRoomFor(meta));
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
  const refresh = () => { lair.setHeart(st.run.heart, heartRoomFor(meta)); lair.setRooms(st.run.rooms); save(); render(); };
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
      acc += TURBO ? 40 : dt * st.speed;
      let n = 0;
      while (acc >= DT && !s.over && n++ < (TURBO ? 400 : 12)) {
        stepAssault(s);
        lair.stepped();
        if (!TURBO) lair.play(s.events);
        s.events.length = 0;
        acc -= DT;
      }
      lair.setState(s, Math.min(1, acc / DT));
      uiAcc += dt;
      if (uiAcc > 0.15) { uiAcc = 0; patchAssault(ui, st); }
      if (s.over && !s.finished && !endTimer) { s.finished = true; endTimer = setTimeout(() => { endTimer = null; finishAssault(); }, TURBO ? 100 : 1800); }
    });
  }
  function stopAssault() {
    clearTimeout(endTimer); endTimer = null;
    lair.onFrame(null);
    if (st.assault) lair.endAssault();
    st.assault = null;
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
      st.hatched = res.dmWin ? incubate() : [];
      if (res.dmWin) publish(entry.night);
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
    const shards = Math.floor(nights / 2);
    if (shards) profile.shards = (profile.shards || 0) + shards;
    const canBuy = Object.keys(UNLOCKS).filter((id) => unlockState(meta, id) === 'buyable').map((id) => UNLOCKS[id].name).slice(0, 3).join(', ');
    st.runEnd = { night: run.night, nights, kills: run.kills, souls, total: meta.souls, record, shards, canBuy };
  }
  /** Chaque nuit tenue est publiée pour les raids ; on garde les 3 dernières de chaque partie (nuit modulo 3). */
  function publish(night) {
    if (!ctx.raids) return;
    const runKey = String(st.run.seed).split('-').pop().replace(/[^a-z0-9]/gi, '').slice(0, 16) || 'run';
    const id = `${ctx.uid}_${runKey}_${night % 3}`;
    const data = { ...publishable(st.run, ctx.name, night, heartRoomFor(meta)), uid: ctx.uid, run: runKey, night, beaten: false };
    ctx.raids.publish(id, data).catch((e) => console.warn('Publication du donjon impossible', e));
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
    // deux donjons de l'ordinateur : un avant-poste abordable et une forteresse à la mesure de votre record ;
    // un donjon vaincu laisse la place au suivant
    const hard = Math.max(4, Math.min(14, (meta.best || 0) + 2));
    const beatenAi = meta.aiBeaten || {};
    const aiPick = (kind, name, level) => {
      for (let k = 0; k < 50; k++) {
        const key = `ia-${kind}-${todayKey()}-${k}`;
        if (!beatenAi[key]) return { ...aiDungeon(key, level + Math.min(4, k)), name: k ? `${name} ${'I'.repeat(Math.min(3, k)) || ''}`.trim() : name, level: level + Math.min(4, k), aiKey: key };
      }
      return null;
    };
    const ai = [aiPick('a', 'Avant-poste gobelin', 2), aiPick('f', 'Forteresse de l’ordinateur', hard)].filter(Boolean);
    let players = [];
    try {
      const list = await ctx.raids.list(80);
      // une partie = au plus ses 3 dernières nuits ; on propose la plus récente encore invaincue
      const byRun = new Map();
      for (const d of list) {
        if (d.beaten || d.uid === ctx.uid || !Array.isArray(d.rooms) || !d.heart) continue;
        const key = `${d.uid}|${d.run || ''}`;
        if (!byRun.has(key) || (d.updatedAt || 0) > (byRun.get(key).updatedAt || 0)) byRun.set(key, d);
      }
      players = [...byRun.values()].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)).slice(0, 5);
    } catch (e) { console.warn(e); }
    st.raidTargets = [...players, ...ai];
    try { st.raidReports = (await ctx.raids.reportsFor(ctx.uid, 20)).filter((r) => r.v === 2); } catch (e) { console.warn(e); st.raidReports = []; }
    if (st.modal === 'raids') render();
  }
  function raidGo(i) {
    const target = st.raidTargets?.[i];
    const caps = meta.captives || [];
    const chosen = (st.raidPick || []).map((k) => caps[k]).filter(Boolean);
    if (!target || !chosen.length) return;
    const seed = `raid-${ctx.uid}-${Date.now().toString(36)}`;
    const dungeon = { ...target, heart: { ...target.heart, hp: target.heart.max }, heartRoom: target.heartRoom || {} };
    st.raidTarget = target;
    st.raidChosen = chosen;
    st.raidSeed = seed;
    showDungeon(dungeon.rooms, dungeon.heart, dungeon.heartRoom);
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
    // un donjon vaincu disparaît de la liste des raids
    if (win && target.ai && target.aiKey) meta.aiBeaten = { ...(meta.aiBeaten || {}), [target.aiKey]: true };
    if (win && !target.ai && target.id) ctx.raids.beat?.(target.id, ctx.uid).catch((e) => console.warn('Donjon vaincu non signalé', e));
    if (!target.ai && target.uid) {
      ctx.raids.report({
        v: 2, attacker: ctx.uid, attackerName: ctx.name.slice(0, 16), defender: target.uid, seed: st.raidSeed,
        dungeon: { rooms: target.rooms, heart: target.heart, night: target.night || 1, heartRoom: target.heartRoom || {} },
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
    dungeon.heartRoom = r.dungeon.heartRoom ? { ...r.dungeon.heartRoom, bosses: Object.values(r.dungeon.heartRoom.bosses || {}), traps: Object.values(r.dungeon.heartRoom.traps || {}) } : {};
    st.report = r;
    showDungeon(dungeon.rooms, dungeon.heart, dungeon.heartRoom);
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
      // une partie en cours profite tout de suite des améliorations
      if (st.run && !st.run.over) {
        if (id === 'shop2') st.run.shopDiscount = 2;
        if (id === 'heart3') { st.run.heart.max += 10; st.run.heart.hp += 10; }
      }
      showDungeon(st.run && !st.run.over ? st.run.rooms : aiDungeon('accueil', 6).rooms, st.run && !st.run.over ? st.run.heart : { hp: 1, max: 1 });
      save(true);
      toast(`📜 ${UNLOCKS[id].name} débloqué !`);
      render();
    },
    buyEgg(el) {
      const egg = EGGS[el.dataset.id];
      if (!egg) return;
      const slots = nestSlots(meta);
      const free = Array.from({ length: slots }, (_, i) => i).find((i) => !meta.nest[i]);
      if (!slots) { toast('🥚 Débloquez d’abord un nid dans la salle du Cœur.'); return; }
      if (free === undefined) { toast('🥚 Tous les nids sont occupés.'); return; }
      if ((meta.souls || 0) < egg.cost) { toast('👻 Pas assez d’âmes.'); return; }
      meta.souls -= egg.cost;
      meta.nest[free] = { egg: el.dataset.id, nights: 0 };
      save(true);
      toast(`🥚 ${egg.name} déposé dans le nid : il éclora après ${egg.need} nuits tenues.`);
      showDungeon(st.run && !st.run.over ? st.run.rooms : aiDungeon('accueil', 6).rooms, st.run && !st.run.over ? st.run.heart : { hp: 1, max: 1 });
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
    upgradeShop() {
      const e = upgradeShop(st.run);
      if (e) { toast(e); return; }
      const L = SHOP_LEVELS[st.run.shopLevel - 1];
      toast(`${L.icon} Boutique améliorée : ${L.name} ! De nouvelles cartes sont en vente.`);
      refresh();
    },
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
      const dungeon = { rooms: run.rooms, heart: run.heart, night: run.night, diff: run.diff, heartRoom: heartRoomFor(meta) };
      startAssault(createAssault(dungeon, run.wave.heroes, `${run.seed}|n${run.night}`), 'night');
    },
    nextNight() { st.modal = null; toBuild(true); },
    runEnd() { st.modal = 'runEnd'; render(); },
    // assaut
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
