// Contrôleur de l'application : écrans, salon, boucle de l'hôte, sauvegarde du butin.
import { MAX_EQUIPPED } from './data/items.js';
import { heroLevel } from './data/heroes.js';
import { WHEEL_SIZE, TILES, ownedTiles, autoWheel, classStarterWheel, ULT_WHEELS } from './data/wheel.js';
import { animateWheels, settleWheels, spinsDuration, ultTiming } from './ui/wheel.js';
import { LEVELS, getLevel, isEndless, ENDLESS_BASE, ENDLESS_START } from './data/levels.js';
import { Rng, randomSeed } from './core/rng.js';
import {
  createGame, generateDungeon, getChoices, tallyVotes, votersFor, resolveChoice, advance, finishLevelUp, keptLoot, stepKey,
  VOTE_SECONDS, PICK_SECONDS,
} from './core/engine.js';
import { profiles, multiLobbies, soloLobbies, leaderboard, raids, makeCode, emptyProfile, mergeProfiles } from './net/index.js';
import { createBattleScene } from './scene/battle.js';
import { ENEMIES, INTENTS } from './data/events.js';
import { STATUS } from './data/run.js';
import { esc } from './ui/dom.js';
import { toast } from './ui/dom.js';
import { renderName, renderMenu, renderInventory, renderLeaderboard, renderLobby, renderGame, currentWheel, renderSanctuary, renderDm, renderDmWatch, renderRaids } from './ui/views.js';
import {
  dmProgress, dmCatalog, defaultLayout, smartLayout, validateLayout, heroParty, simulateRaid, raidRewards, applyRaidRewards, raidLevelId,
} from './core/dungeonmaster.js';
import { TALENTS, talentState, talentSum, GRIMOIRE_COST, grimoireLocked, shardsFor } from './data/meta.js';
import { pactSum } from './data/relics.js';
import { CLASSES, ACTIVE_CLASSES } from './data/classes.js';
import { SKINS, skinUnlocked, unlockedSkins, currentSkin, skinWheel } from './data/skins.js';
import { todayKey, dailyPact, dailySeed } from './data/daily.js';
import { actionFor } from './scene/anim.js';
import { chooseVote, pickBoon } from './core/autoplay.js';

const RESULT_AUTO_MS = 9000;
const ui = document.getElementById('ui');
const scene = createBattleScene(document.getElementById('scene'), document.getElementById('hud'));
scene.build(generateDungeon('menu', 1), getLevel(1));
if (import.meta.env.DEV) window.__scene = scene; // débogage uniquement (absent du build)

// Compteur de performance : ajouter ?fps à l'adresse (ex. https://…/?fps) pour l'afficher, y compris sur téléphone.
if (new URLSearchParams(location.search).has('fps')) {
  const box = document.createElement('div');
  box.style.cssText = 'position:fixed;left:6px;bottom:6px;z-index:20;font:11px monospace;color:#0f0;background:rgba(0,0,0,.65);padding:3px 6px;border-radius:4px;pointer-events:none;white-space:pre';
  document.body.appendChild(box);
  setInterval(() => {
    const s = scene.stats();
    box.textContent = `${s.fps} i/s · ${s.calls} appels · ${Math.round(s.triangles / 1000)}k tri · ${s.lights} lum · res ×${s.pixelRatio}`;
  }, 500);
}

const app = {
  screen: 'name', // name | menu | inventory | lobby
  name: localStorage.getItem('donjon:name') || '',
  auto: localStorage.getItem('donjon:auto') === '1', // mode auto : le jeu vote pour vous
  uid: null,
  profile: null,
  api: null, // backend du salon courant
  code: null,
  lobby: null,
  unsub: null,
  unpresence: null,
  solo: false,
  builtSeed: null,
  animatedResult: null,
  savedRun: null,
  busy: false,
  waLink: '',
};
const pendingRoom = new URLSearchParams(location.search).get('room');

// ---------- Rendu ----------
function render() {
  const L = app.lobby;
  // Pendant que les roues tournent, on ne redessine pas l'écran (sinon l'animation serait coupée,
  // par exemple quand la sauvegarde de fin de run met à jour le salon) : on redessinera à la fin.
  if (app.spinning && app.screen === 'lobby' && L?.game && app.spinning === `${L.seed}|${L.game.roomIndex}|${L.game.round}`) {
    app.renderPending = true;
    return;
  }
  let html;
  if (app.screen === 'name') html = renderName(app, pendingRoom);
  else if (app.screen === 'menu') html = renderMenu(app);
  else if (app.screen === 'inventory') html = renderInventory(app);
  else if (app.screen === 'leaderboard') html = renderLeaderboard(app);
  else if (app.screen === 'sanctuary') html = renderSanctuary(app);
  else if (app.screen === 'dm') html = renderDm(app);
  else if (app.screen === 'raids') html = renderRaids(app);
  else if (app.screen === 'dmwatch' && app.dmRun) html = renderDmWatch(app);
  else if (!L) html = '<div class="screen"><div class="panel">Connexion au salon…</div></div>';
  else if (L.status === 'playing' && L.game) html = renderGame(app, L);
  else html = renderLobby(app, L);
  // Préserve le défilement du panneau d'événement entre deux rendus
  const sheet = ui.querySelector('[data-sheet]');
  const keepScroll = sheet ? sheet.scrollTop : 0;
  ui.innerHTML = html;
  const nextSheet = ui.querySelector('[data-sheet]');
  if (nextSheet) nextSheet.scrollTop = keepScroll;
  afterRender();
}

// ---------- Effets après rendu (dés, timer, scène, mobile) ----------
function afterRender() {
  const g = app.lobby?.status === 'playing' ? app.lobby.game : null;
  const key = g ? `${app.lobby.seed}|${g.roomIndex}|${g.round}` : null;
  const wheelsEl = ui.querySelector('.spins');
  const die = ui.querySelector('[data-die]');
  if (wheelsEl && g?.lastResult?.spins) {
    const raw = Object.values(g.lastResult.spins);
    const spins = raw.map((x) => ({ uid: x.uid, picks: Object.values(x.picks || {}) }));
    // lancers des roues d'ulti (uid « joueur:uK »)
    const ultSpins = raw.flatMap((x) => Object.values(x.ults || {}).map((u, k) => ({ uid: `${x.uid}:u${k}`, picks: Object.values(u.picks || {}) })));
    const allSpins = [...spins, ...ultSpins];
    const lines = ui.querySelector('[data-lines]');
    // Roue 3D (Blender) : remplace la roue dessinée des héros ; la roue d'ulti reste dessinée
    const use3d = scene.wheelsReady && isFightRoom(g);
    wheelsEl.classList.toggle('w3d', use3d);
    if (app.animatedResult !== key) {
      app.animatedResult = key;
      app.spinning = key;
      if (use3d) {
        scene.showWheels(spins.map((s) => {
          const p = app.lobby.players?.[s.uid] || {};
          return { uid: s.uid, wheel: Object.values(g.party[s.uid]?.wheel || {}), skin: p.classId === 'mage' ? skinWheel(p.skin) : null };
        }));
      }
      lines.style.visibility = 'hidden';
      wheelsEl.querySelectorAll('[data-got]').forEach((x) => x.classList.add('hidden'));
      animateWheels(wheelsEl, spins, {
        onSpin: (uid, k, idx, ms) => { if (use3d) scene.spinWheel(uid, idx, ms); },
        onStep: (uid, k) => {
          const el = ui.querySelector(`.spins [data-wheel="${CSS.escape(uid)}"]`)?.closest('.spin')?.querySelectorAll('[data-got]')[k];
          el?.classList.remove('hidden');
          el?.classList.add('pop');
          if (uid === app.uid) buzz(15);
        },
        onDone: () => {
          if (app.spinning !== key) return;
          // la roue se retire, puis le combat se joue (sorts, coups)
          const finish = () => {
            if (app.spinning !== key) return;
            const wait = use3d ? scene.hideWheels() : 0;
            setTimeout(() => {
              if (app.spinning !== key) return;
              app.spinning = null;
              render(); // affiche les lignes et les PV de l'ennemi
              reactScene(g);
            }, wait);
          };
          if (!ultSpins.length) { finish(); return; }
          if (use3d) scene.hideWheels();
          // ULTI ! la roue spéciale surgit puis enchaîne ses lancers
          const el = ui.querySelector('.spins');
          el?.querySelectorAll('.ult-spin').forEach((u) => { u.classList.remove('hidden'); u.classList.add('appear'); });
          el?.querySelector('.ult-spin')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
          buzz([30, 30, 30, 30, 80]);
          const timing = ultTiming(Math.max(...ultSpins.map((u) => u.picks.length)));
          setTimeout(() => animateWheels(el, ultSpins, {
            ...timing,
            onStep: (uid, k) => {
              const g2 = ui.querySelector(`.spins [data-wheel="${CSS.escape(uid)}"]`)?.closest('.spin')?.querySelectorAll('[data-got]')[k];
              g2?.classList.remove('hidden');
              g2?.classList.add('pop');
            },
            onDone: finish,
          }), 700);
        },
      });
    } else if (app.spinning !== key) settleWheels(wheelsEl, allSpins);
    else { // re-rendu pendant l'animation : on montre le résultat final
      app.spinning = null;
      if (use3d) scene.hideWheels();
      settleWheels(wheelsEl, allSpins);
      reactScene(g);
    }
  } else if (die && g?.lastResult) {
    const finalCls = die.dataset.success === 'true' ? 'success' : 'fail';
    if (app.animatedResult !== key) {
      app.animatedResult = key;
      const lines = ui.querySelector('[data-lines]');
      const txt = ui.querySelector('[data-rolltext]');
      lines.style.visibility = 'hidden';
      txt.style.visibility = 'hidden';
      die.classList.add('rolling');
      reactScene(g); // l'action se joue pendant que le dé roule
      const iv = setInterval(() => { die.textContent = 1 + Math.floor(Math.random() * 20); }, 60);
      setTimeout(() => {
        clearInterval(iv);
        die.classList.remove('rolling');
        die.classList.add(finalCls);
        die.textContent = die.dataset.final;
        lines.style.visibility = '';
        txt.style.visibility = '';
      }, 900);
    } else die.classList.add(finalCls);
  } else if (g?.lastResult && app.animatedResult !== key) {
    app.animatedResult = key;
    reactScene(g);
  }
  tickCountdown();
  updateInset();
}

// Vibration (mobile) : seulement après une interaction réelle, sinon le navigateur la refuse.
const buzz = (p) => { if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.(p); };

/** État des ennemis pour la scène : chef mort ?, sbires morts (ordre de room.pack), cible actuelle. */
function enemyView(g) {
  const room = g.rooms[g.roomIndex] || {};
  const front = g.enemy;
  const alive = new Set();
  if (front && front.hp > 0 && !front.fled) alive.add(front.slot ?? -1);
  for (const m of Object.values(g.pack || {})) if (m.hp > 0) alive.add(m.slot);
  const leaderFront = !front || (front.slot ?? -1) === -1;
  return {
    leaderDead: !!front && !front.fled && !alive.has(-1),
    packDead: (room.pack || []).map((_, i) => !alive.has(i)),
    targetSlot: front && !leaderFront && front.hp > 0 ? front.slot : -1,
    hpFrac: front && leaderFront ? front.hp / front.maxHp : null,
  };
}

/** Données de la couche HTML de la scène : PV, statuts et intentions au-dessus de chaque combattant. */
function hudData(g, players) {
  const allies = Object.entries(g.party).map(([uid, m]) => ({
    uid,
    name: esc(players[uid]?.name || '?'),
    hp: m.alive ? m.hp : 0,
    maxHp: m.maxHp,
    tags: [
      m.poison > 0 && { icon: STATUS.poison.icon, n: m.poison, title: STATUS.poison.label },
      g.blessed > 0 && m.alive && { icon: STATUS.blessed.icon, n: g.blessed, title: STATUS.blessed.label },
    ].filter(Boolean),
  }));
  const fighting = g.enemy && isFightRoom(g);
  const units = fighting ? [g.enemy, ...Object.values(g.pack || {}).filter((m) => m !== g.enemy && m.slot !== g.enemy.slot)] : [];
  const enemies = units.filter(Boolean).map((u) => {
    const e = ENEMIES[u.id] || {};
    const it = INTENTS[u.intent] || INTENTS.attack;
    return {
      slot: u.slot ?? -1,
      name: esc(e.name || '?'),
      hp: Math.max(0, u.hp),
      maxHp: u.maxHp,
      target: u === g.enemy,
      intent: u.hp > 0 && g.phase === 'vote' ? { icon: it.icon, title: it.label } : null,
      tags: [
        u.burn > 0 && { icon: '🔥', n: u.burn, title: 'Brûlure' },
        u.chill > 0 && { icon: '❄️', n: u.chill, title: 'Froid : frappe moins fort' },
        u.frozen && { icon: '🧊', n: '', title: 'Gelé : perd sa prochaine action' },
        u.poison > 0 && { icon: '🧪', n: u.poison, title: 'Empoisonné' },
        u.rage > 0 && { icon: '😡', n: u.rage, title: 'Rage' },
      ].filter(Boolean),
    };
  });
  return { allies, enemies };
}
const isFightRoom = (g) => !!g.rooms[g.roomIndex]?.enemyId;

function reactScene(g, players = app.lobby?.players || {}, latest = () => app.lobby?.game) {
  const ev = enemyView(g);
  const r = g.lastResult;
  const room = g.rooms[g.roomIndex];
  const champ = players[r.championUid];
  const hurt = r.hurt || [];
  if (hurt.includes(app.uid)) buzz([60, 40, 120]);
  // Sorts lancés par chaque héros : les cases tirées sur sa roue, puis sur sa roue d'ulti
  const casts = Object.values(r.spins || {}).map((s) => {
    const wheel = Object.values(g.party[s.uid]?.wheel || {});
    const ults = Object.values(s.ults || {}).flatMap((u) => Object.values(u.picks || {}).map((i) => ULT_WHEELS[u.wheel]?.wheel[i]));
    return { uid: s.uid, spells: [...Object.values(s.picks || {}).map((i) => wheel[i]), ...ults].filter(Boolean) };
  });
  const dur = scene.playResult({
    casts,
    championUid: r.championUid,
    anim: actionFor(r, champ ? CLASSES[champ.classId]?.skill.id : null),
    skillId: r.choiceId?.startsWith('skill:') && champ ? CLASSES[champ.classId]?.skill.id : null,
    success: r.roll ? r.roll.success : true,
    fled: !!g.enemy?.fled,
    enemyDied: ev.leaderDead,
    enemyHpFrac: ev.hpFrac,
    packDead: ev.packDead,
    targetSlot: ev.targetSlot,
    hurt,
    poisoned: r.poisoned || [],
    pets: r.pets || [],
    healed: !!r.healed || r.lines.some((l) => l.startsWith('💚')),
    chestOpen: room.type === 'chest' && r.lines.some((l) => l.startsWith('🎁')),
  });
  if (g.outcome === 'victory') setTimeout(() => scene.cheer(), 2200);
  // les barres de PV se mettent à jour quand les coups portent
  setTimeout(() => { const g2 = latest(); if (g2) scene.setHud(hudData(g2, players)); }, Math.max(300, (dur || 0) - 700));
  return dur || 0;
}

// ---------- Maître du donjon : replay d'un assaut dans la scène de combat ----------
function startReplay(run) {
  clearTimeout(app.dmRun?.timer);
  app.dmRun = { ...run, idx: 0, speed: app.dmRun?.speed || 1, done: false };
  app.screen = 'dmwatch';
  const f = run.res.final;
  scene.build(f.rooms, getLevel(f.levelId));
  app.builtSeed = 'dm-replay';
  scene.jumpTo(0);
  scene.setParty(replayParty(run.res.frames[0], run.players), true);
  render();
  app.dmRun.timer = setTimeout(stepReplay, 600);
}
const replayParty = (g, players) => Object.entries(g.party).map(([uid, m]) => ({ uid, classId: players[uid]?.classId, skin: null, alive: m.alive, pet: null }));
function stepReplay() {
  const run = app.dmRun;
  if (!run || run.done || app.screen !== 'dmwatch') return;
  const frames = run.res.frames;
  if (run.idx >= frames.length - 1) { run.done = true; render(); return; }
  run.idx += 1;
  const g = frames[run.idx];
  const prev = frames[run.idx - 1];
  let wait = 200;
  if (g.roomIndex !== prev.roomIndex) { scene.goToRoom(g.roomIndex); wait = 2300; }
  scene.setParty(replayParty(g, run.players));
  if (g.phase === 'vote' && g.enemy) {
    const ev = enemyView(g);
    scene.setRoomState({ packDead: ev.packDead, targetSlot: ev.targetSlot, enemyDead: ev.leaderDead, ...(ev.hpFrac !== null ? { enemyHpFrac: ev.hpFrac } : {}) });
  }
  if (g.lastResult && (g.phase === 'result' || (g.phase === 'over' && prev.phase !== 'over') || g.phase === 'levelup') && prev.phase !== 'result') {
    wait = Math.max(1300, reactScene(g, run.players, () => app.dmRun?.res.frames[app.dmRun.idx]));
  } else scene.setHud(hudData(g, run.players));
  render();
  run.timer = setTimeout(stepReplay, wait / run.speed);
}
function leaveReplay(to) {
  clearTimeout(app.dmRun?.timer);
  app.dmRun = null;
  app.screen = to;
  app.builtSeed = null;
  scene.setHud(null);
  syncScene();
  render();
}
/** Héros prêts à combattre à partir d'une liste { name, classId, heroLevel }. */
function heroesFrom(list, prefix = 'c') {
  return Object.fromEntries(list.map((h, i) => [`${prefix}${i}`, { name: h.name, classId: h.classId, equipped: [], wheel: classStarterWheel(h.classId), heroLevel: h.heroLevel || 1 }]));
}
async function loadRaids() {
  app.raidTargets = null;
  app.raidReports = null;
  render();
  const lvl = dmProgress(app.profile).level;
  const ai = { name: 'Donjon de l’ordinateur', level: lvl, layout: smartLayout({ dm: { level: lvl } }, `ia-${todayKey()}`), ai: true };
  try {
    const list = await raids.list(20);
    app.raidTargets = [ai, ...list.filter((d) => d.uid !== app.uid && d.layout)];
  } catch (e) { console.warn(e); app.raidTargets = [ai]; }
  try { app.raidReports = await raids.reportsFor(app.uid, 20); } catch (e) { console.warn(e); app.raidReports = []; }
  if (app.screen === 'raids') render();
}

function tickCountdown() {
  const g = app.lobby?.game;
  const el = ui.querySelector('[data-countdown]');
  const bar = ui.querySelector('[data-timerbar]');
  if (!el || !g || !['vote', 'path', 'levelup'].includes(g.phase)) return;
  const left = Math.max(0, (g.deadline - Date.now()) / 1000);
  el.textContent = `⏳ ${Math.ceil(left)} s`;
  bar.style.width = `${(100 * left) / (g.phase === 'levelup' ? PICK_SECONDS : VOTE_SECONDS)}%`;
  bar.parentElement.classList.toggle('urgent', left < 8);
}
setInterval(tickCountdown, 250);

// ---------- Mode auto ----------
// Vote à votre place le choix le plus probable / le plus rentable (même politique que le bot du simulateur),
// et choisit vos bonus de niveau et vos copies de tuile. Un court délai laisse voir la situation avant le vote.
const AUTO_DELAY = 1300;
const autoSeen = new Map();
function autoTick() {
  const L = app.lobby;
  if (!app.auto || app.screen !== 'lobby' || !L || L.status !== 'playing' || !L.game || app.spinning) return;
  const g = L.game;
  const players = L.players || {};
  const me = players[app.uid];
  if (!me?.classId || !g.party?.[app.uid]) return;
  const key = `${L.seed}|${g.levelId}|${g.roomIndex}|${g.round}|${g.phase}|${g.offerKind || ''}`;
  if (!autoSeen.has(key)) { autoSeen.clear(); autoSeen.set(key, Date.now()); return; }
  if (Date.now() - autoSeen.get(key) < AUTO_DELAY) return;
  if (g.phase === 'vote' || g.phase === 'path') {
    if (g.votes?.[app.uid] || !votersFor(g, players).includes(app.uid)) return;
    const choices = getChoices(g, players);
    if (!choices.length) return;
    upd({ [`game/votes/${app.uid}`]: chooseVote(g, players, choices) });
  } else if (g.phase === 'levelup') {
    const offer = g.offers?.[app.uid];
    if (!offer || g.picks?.[app.uid]) return;
    upd({ [`game/picks/${app.uid}`]: pickBoon(me.classId, offer) });
  }
}
setInterval(autoTick, 300);

// Sur mobile, le panneau du bas cache une partie de la scène : on décale la caméra vers le haut.
function updateInset() {
  const sheet = ui.querySelector('[data-sheet]');
  if (!sheet) { scene.setBottomInset(0); return; }
  const r = sheet.getBoundingClientRect();
  const fullWidth = r.width > window.innerWidth * 0.8;
  scene.setBottomInset(fullWidth ? window.innerHeight - r.top : 0);
}
window.addEventListener('resize', () => updateInset());

// ---------- Synchronisation de la scène avec l'état ----------
function syncScene() {
  const L = app.lobby;
  if (L?.status === 'playing' && L.game) {
    const g = L.game;
    const key = `${L.seed}|${g.levelId}|${g.rooms.length}`;
    if (app.builtSeed !== key) {
      const sameRun = app.builtSeed?.startsWith(`${L.seed}|`);
      scene.build(g.rooms, getLevel(g.levelId));
      // Nouvelle salle ajoutée : on repart de la précédente pour marcher jusqu'à elle
      if (sameRun) scene.jumpTo(Math.max(0, g.roomIndex - 1));
      app.builtSeed = key;
    }
    scene.goToRoom(g.roomIndex);
    if (g.phase === 'levelup' && app.levelFx !== g.plevel) { app.levelFx = g.plevel; scene.cheer(); }
    scene.setParty(Object.entries(g.party).map(([uid, m]) => ({ uid, classId: L.players?.[uid]?.classId, skin: L.players?.[uid]?.skin || null, alive: m.alive, pet: m.pet || null })));
    // Souffle du dragonnet à l'entrée d'une salle de combat (une seule fois par salle)
    const petKey = `${L.seed}|${g.roomIndex}`;
    if (g.phase === 'vote' && g.round === 0 && g.introPets?.length && app.petIntro !== petKey) {
      app.petIntro = petKey;
      setTimeout(() => scene.playPets(g.introPets), 2300); // après l'arrivée de la caméra
    }
    if (g.phase === 'vote' && g.enemy) {
      const ev = enemyView(g);
      scene.setRoomState({ packDead: ev.packDead, targetSlot: ev.targetSlot, enemyDead: ev.leaderDead, ...(ev.hpFrac !== null ? { enemyHpFrac: ev.hpFrac } : {}) });
    }
    // Pendant l'animation des roues, les PV affichés restent ceux d'avant le tour
    const spinKey = `${L.seed}|${g.roomIndex}|${g.round}`;
    const pending = g.lastResult?.spins && app.animatedResult !== spinKey; // roues pas encore animées
    if (!app.spinning && !pending) scene.setHud(hudData(g, L.players || {}));
  } else {
    scene.setHud(null);
    if (app.builtSeed !== 'menu') {
      scene.build(generateDungeon('menu', L?.levelId || 1), getLevel(L?.levelId || 1));
      app.builtSeed = 'menu';
    }
    // Dans le salon, on voit déjà son groupe se former
    const players = Object.entries(L?.players || {}).filter(([, p]) => p.classId && p.online !== false);
    scene.setParty(players.map(([uid, p]) => ({ uid, classId: p.classId, skin: p.skin || null, alive: true, pet: p.companion || null })));
  }
}

// ---------- Salon ----------
function inviteUrl() {
  return `${location.origin}${location.pathname}?room=${app.code}`;
}
const inviteText = () => `⚔️ Rejoins mon donjon ! Code ${app.code} : ${inviteUrl()}`;

function onLobby(state) {
  if (!state) {
    toast('Ce salon n’existe plus.');
    leaveLobby();
    return;
  }
  const sig = JSON.stringify(state);
  if (sig === app.lobbySig) return;
  app.lobbySig = sig;
  app.lobby = normalize(state);
  maybeSaveRun();
  syncScene();
  render();
}

function normalize(L) {
  if (L.game) {
    L.game.party = L.game.party || {};
    L.game.votes = L.game.votes || {};
    L.game.loot = L.game.loot ? Object.values(L.game.loot) : [];
    L.game.rooms = Object.values(L.game.rooms || {});
    L.game.enemy = L.game.enemy || null;
    L.game.bag = L.game.bag || {};
    L.game.intro = L.game.intro ? Object.values(L.game.intro) : [];
    L.game.introPets = L.game.introPets ? Object.values(L.game.introPets) : [];
    L.game.flags = L.game.flags || {};
    L.game.offers = L.game.offers || {};
    L.game.picks = L.game.picks || {};
    if (L.game.shop) L.game.shop = Object.values(L.game.shop);
    if (L.game.lastResult) {
      L.game.lastResult.lines = Object.values(L.game.lastResult.lines || {});
      L.game.lastResult.hurt = Object.values(L.game.lastResult.hurt || {});
      L.game.lastResult.poisoned = Object.values(L.game.lastResult.poisoned || {});
      L.game.lastResult.pets = Object.values(L.game.lastResult.pets || {});
    }
  }
  for (const p of Object.values(L.players || {})) p.equipped = p.equipped ? Object.values(p.equipped) : [];
  return L;
}

async function enterLobby(api, code, create, levelId = null, extra = null) {
  app.api = api;
  app.code = code;
  app.waLink = `https://wa.me/?text=${encodeURIComponent(inviteText())}`;
  app.lobby = null;
  app.lobbySig = null;
  app.lobbyStep = ACTIVE_CLASSES.length === 1 ? 'wheel' : 'class';
  app.screen = 'lobby';
  render();
  // une seule classe jouable : on la donne d'office (avec sa roue et son niveau)
  const only = ACTIVE_CLASSES.length === 1 ? ACTIVE_CLASSES[0] : null;
  const meta = { talents: app.profile.talents || {}, grimoire: app.profile.grimoire || {} };
  const hero = only ? { classId: only, heroLevel: heroLevel(app.profile.heroXp?.[only] || 0), wheel: currentWheel(app, only), skin: currentSkin(app.profile, only), ...meta } : { classId: null };
  const player = { name: app.name, joinedAt: Date.now(), online: true, ready: false, equipped: [], ...hero };
  if (create) {
    await api.create(code, {
      hostUid: app.uid, status: 'lobby', levelId: levelId || Math.min(app.profile.unlockedLevel || 1, LEVELS.length), seed: randomSeed(),
      daily: null, pacts: null, ...(extra || {}),
      players: { [app.uid]: player },
    });
  } else {
    if (!(await api.exists(code))) { toast('Salon introuvable.'); app.screen = 'menu'; render(); return; }
    const heroPatch = Object.fromEntries(Object.entries(hero).map(([k, v]) => [`players/${app.uid}/${k}`, v]));
    await api.update(code, { [`players/${app.uid}/name`]: app.name, [`players/${app.uid}/joinedAt`]: Date.now(), ...(only ? heroPatch : {}) });
  }
  if (!app.solo) history.replaceState(null, '', `?room=${code}`);
  app.unpresence = api.setupPresence(code, app.uid);
  app.unsub = api.subscribe(code, onLobby);
}

function leaveLobby() {
  app.unsub?.();
  app.unpresence?.();
  if (app.api && app.code && app.lobby) {
    const p = app.lobby.players?.[app.uid];
    if (app.lobby.status === 'lobby' && p && app.lobby.hostUid !== app.uid) app.api.update(app.code, { [`players/${app.uid}`]: null });
    else app.api.update(app.code, { [`players/${app.uid}/online`]: false });
  }
  Object.assign(app, { api: null, code: null, lobby: null, unsub: null, unpresence: null, solo: false, screen: 'menu' });
  history.replaceState(null, '', location.pathname);
  syncScene();
  render();
}

const upd = (patch) => app.api.update(app.code, patch);

// ---------- Boucle de l'hôte ----------
let resolving = null;
setInterval(async () => {
  const L = app.lobby;
  if (!L || L.hostUid !== app.uid || L.status !== 'playing' || !L.game) return;
  const g = L.game;
  const key = `${L.seed}|${stepKey(g)}`;
  if (resolving === key) return;
  const players = L.players || {};
  if (g.phase === 'levelup') {
    const pickers = Object.keys(g.offers || {}).filter((u) => g.party[u]?.alive && players[u]?.online !== false);
    if (!pickers.every((u) => g.picks?.[u]) && Date.now() < g.deadline) return;
    resolving = key;
    await upd({ game: finishLevelUp(g, L.seed) });
  } else if (g.phase === 'vote' || g.phase === 'path') {
    const voters = votersFor(g, players);
    const allVoted = voters.length > 0 && voters.every((u) => g.votes[u]);
    if (!allVoted && Date.now() < g.deadline) return;
    resolving = key;
    const choices = getChoices(g, players);
    const rng = new Rng(`${L.seed}|tally|${g.roomIndex}|${g.round}`);
    const choiceId = tallyVotes(g.votes, choices, L.hostUid, rng);
    const next = resolveChoice(g, players, choiceId, L.seed);
    next.resultAt = Date.now();
    await upd({ game: next });
  } else if (g.phase === 'result') {
    if (Date.now() - (g.resultAt || 0) < RESULT_AUTO_MS + spinsDuration(g.lastResult)) return;
    if (app.spinning) return; // la roue tourne encore ici
    resolving = key;
    await doContinue();
  }
}, 400);

async function doContinue() {
  const next = advance(app.lobby.game, app.lobby.seed);
  const patch = { game: next };
  if (next.phase === 'over') patch.lastOutcome = next.outcome;
  await upd(patch);
}

// ---------- Sauvegarde du butin (chaque joueur sauvegarde son propre profil) ----------
async function maybeSaveRun() {
  const L = app.lobby;
  const g = L?.game;
  if (!g || !g.outcome || !g.party?.[app.uid]) return;
  const runKey = `${app.code}|${L.seed}`;
  if (app.savedRun === runKey || localStorage.getItem(`donjon:saved:${app.uid}`) === runKey) return;
  app.savedRun = runKey;
  localStorage.setItem(`donjon:saved:${app.uid}`, runKey);
  // XP du run conservée sur le héros (même en cas de défaite)
  const classId = L.players?.[app.uid]?.classId;
  if (classId && g.xp > 0) {
    const heroXp = { ...(app.profile.heroXp || {}) };
    const before = heroXp[classId] || 0;
    heroXp[classId] = before + g.xp;
    app.profile.heroXp = heroXp;
    app.heroGain = { runKey, classId, gain: g.xp, before: heroLevel(before), after: heroLevel(heroXp[classId]), xp: heroXp[classId] };
    Promise.resolve(upd({ [`players/${app.uid}/heroLevel`]: app.heroGain.after })).catch(() => {});
  }
  const skinsBefore = unlockedSkins(app.profile);
  // Éclats : chaque run en rapporte, même perdue (pactes et talents en donnent plus)
  const myTalents = Object.keys(app.profile.talents || {});
  const shardN = shardsFor(g, { pactMult: pactSum(g, 'shards'), talentMult: talentSum(myTalents, 'shardMult') });
  app.profile.shards = (app.profile.shards || 0) + shardN;
  app.shardGain = { runKey, n: shardN, total: app.profile.shards };
  const inv = { ...(app.profile.inventory || {}) };
  for (const id of keptLoot(g)) inv[id] = (inv[id] || 0) + 1;
  app.profile.inventory = inv;
  app.profile.runs = (app.profile.runs || 0) + 1;
  if (isEndless(g.levelId)) {
    // Mode infini : record = étage le plus profond atteint, publié au classement s'il progresse
    const depth = g.levelId - ENDLESS_BASE;
    if (depth > (app.profile.bestDepth || 0)) {
      app.profile.bestDepth = depth;
      const party = Object.keys(g.party || {}).length;
      leaderboard.submit(app.uid, { name: app.name.slice(0, 16), depth, classId: classId || null, party })
        .catch((e) => console.warn('Classement indisponible', e));
    }
    if (g.daily) {
      leaderboard.submitDaily(g.daily, app.uid, { name: app.name.slice(0, 16), depth, party: Object.keys(g.party || {}).length })
        .catch((e) => console.warn('Classement du jour indisponible', e));
    }
  } else if (g.outcome === 'victory') {
    app.profile.wins = (app.profile.wins || 0) + 1;
    app.profile.unlockedLevel = Math.min(LEVELS.length, Math.max(app.profile.unlockedLevel || 1, g.levelId + 1));
  }
  // Nouvelles tenues gagnées par ce run (les défaites comptent aussi)
  for (const id of unlockedSkins(app.profile).filter((s) => !skinsBefore.includes(s))) {
    toast(`${SKINS[id].icon} Nouvelle tenue débloquée : ${SKINS[id].name} ! (à choisir dans l'éditeur de roue)`);
  }
  try { await profiles.save(app.uid, app.profile); } catch (e) { console.error(e); toast('Sauvegarde impossible : ' + e.message); }
}

// ---------- Salon : étapes et roue ----------
function goStep(step) {
  app.lobbyStep = step;
  render();
  ui.querySelectorAll('.screen, .panel').forEach((el) => { el.scrollTop = 0; });
}

/** Enregistre la roue d'une classe dans le profil et la transmet au salon. */
function saveWheel(classId, wheel) {
  app.profile.wheels = { ...(app.profile.wheels || {}), [classId]: wheel };
  app.profile.ultSeen = { ...(app.profile.ultSeen || {}), [classId]: true };
  upd({ [`players/${app.uid}/wheel`]: wheel });
  render();
  clearTimeout(app.wheelSaveT);
  app.wheelSaveT = setTimeout(() => profiles.save(app.uid, app.profile).catch((e) => console.error(e)), 600);
}

/** Talents ou grimoire modifiés : sauvegarde, et mise à jour du salon en cours. */
function afterMetaChange(msg) {
  toast(msg);
  Promise.resolve(profiles.save(app.uid, app.profile)).catch((e) => console.warn(e));
  if (app.lobby && app.lobby.status === 'lobby') upd({ [`players/${app.uid}/talents`]: app.profile.talents || {}, [`players/${app.uid}/grimoire`]: app.profile.grimoire || {} });
  render();
}

// ---------- Actions ----------
const actions = {
  async solo() {
    app.solo = true;
    await enterLobby(soloLobbies, `SOLO-${app.uid}`, true);
  },
  async daily() {
    app.solo = true;
    const day = todayKey();
    await enterLobby(soloLobbies, `SOLO-${app.uid}`, true, ENDLESS_START, { daily: day, seed: dailySeed(day), pacts: { [dailyPact(day)]: true } });
  },
  async dailyBoard() {
    app.screen = 'leaderboard';
    app.boardDaily = todayKey();
    app.board = null;
    render();
    try { app.board = await leaderboard.topDaily(app.boardDaily, 20); } catch (e) { console.warn(e); app.board = []; app.boardError = true; }
    if (app.screen === 'leaderboard') render();
  },
  pact(el) {
    const L = app.lobby;
    if (!L || L.hostUid !== app.uid || L.daily) return;
    upd({ [`pacts/${el.dataset.id}`]: L.pacts?.[el.dataset.id] ? null : true });
  },
  info(el) { toast(el.dataset.text); },
  // ---------- Maître du donjon ----------
  dm() {
    const saved = app.profile.dm?.layout;
    app.dm = { layout: saved ? { rooms: Object.values(saved.rooms || {}), boss: saved.boss } : defaultLayout(app.profile), sel: 0, elite: false };
    if (!dmCatalog(app.profile).bosses.includes(app.dm.layout.boss)) app.dm.layout.boss = dmCatalog(app.profile).bosses[0];
    app.screen = 'dm';
    render();
  },
  dmSlot(el) { app.dm.sel = el.dataset.i === 'boss' ? 'boss' : Number(el.dataset.i); render(); },
  dmElite(el) { app.dm.elite = !!el.checked; render(); },
  dmPlace(el) {
    const rooms = [...app.dm.layout.rooms];
    rooms[app.dm.sel] = el.dataset.kind === 'trap' ? { kind: 'trap' } : { kind: el.dataset.kind, id: el.dataset.id };
    app.dm.layout = { ...app.dm.layout, rooms };
    const slots = dmCatalog(app.profile).slots - 1;
    if (app.dm.sel < slots - 1) app.dm.sel += 1;
    render();
  },
  dmClear() { const rooms = [...app.dm.layout.rooms]; rooms[app.dm.sel] = null; app.dm.layout = { ...app.dm.layout, rooms }; render(); },
  dmBoss(el) { app.dm.layout = { ...app.dm.layout, boss: el.dataset.id }; render(); },
  dmSmart() { app.dm.layout = smartLayout(app.profile, `${app.uid}-${Date.now()}`); toast('✨ Donjon conseillé : tout le budget est utilisé.'); render(); },
  dmAssault() {
    const lay = { rooms: app.dm.layout.rooms.filter(Boolean), boss: app.dm.layout.boss };
    const err = validateLayout(lay, app.profile);
    if (err) { toast(err); return; }
    const lvl = dmProgress(app.profile).level;
    const seed = `dm-${app.uid}-${Date.now()}`;
    const heroes = heroParty(seed, lvl);
    const res = simulateRaid(lay, heroes, seed, { levelId: raidLevelId(lvl) });
    const rw = raidRewards(res);
    const ups = applyRaidRewards(app.profile, res, rw);
    app.profile.dm.layout = lay;
    Promise.resolve(profiles.save(app.uid, app.profile)).catch((e) => console.warn(e));
    raids.publish(app.uid, { name: app.name.slice(0, 16), level: app.profile.dm.level, layout: lay }).catch((e) => console.warn('Publication du donjon impossible', e));
    const summary = [
      `⭐ +${rw.xp} XP de maître${ups ? ` — niveau ${app.profile.dm.level} ! (budget et salles en plus${dmCatalog(app.profile).tiers > dmCatalog({ dm: { level: app.profile.dm.level - ups } }).tiers ? ', nouveaux monstres' : ''})` : ''}`,
      `💎 +${rw.shards} éclats`,
      ...rw.captives.map((h) => `⛓️ ${h.name} (${CLASSES[h.classId]?.name || ''}) est capturé : envoyez-le en raid !`),
    ];
    startReplay({ kind: 'defense', res, players: heroes, title: 'Assaut sur votre donjon', summary });
  },
  dmSpeed() { if (app.dmRun) { app.dmRun.speed = app.dmRun.speed > 1 ? 1 : 3; render(); } },
  dmSkip() {
    const run = app.dmRun;
    if (!run) return;
    clearTimeout(run.timer);
    run.idx = run.res.frames.length - 1;
    const g = run.res.final;
    scene.jumpTo(g.roomIndex);
    scene.setParty(replayParty(g, run.players));
    scene.setHud(hudData(g, run.players));
    run.done = true;
    render();
  },
  dmReplay() { const run = app.dmRun; if (run) startReplay({ ...run }); },
  dmBack() { leaveReplay(app.dmRun?.kind === 'defense' ? 'dm' : 'raids'); },
  raids() { app.screen = 'raids'; app.raidPick = []; loadRaids(); },
  raidPick(el) {
    const i = Number(el.dataset.i);
    const pick = new Set(app.raidPick || []);
    if (pick.has(i)) pick.delete(i); else if (pick.size < 3) pick.add(i); else toast('3 héros au plus par raid.');
    app.raidPick = [...pick];
    render();
  },
  raidGo(el) {
    const target = app.raidTargets?.[Number(el.dataset.i)];
    const caps = dmProgress(app.profile).captives;
    const chosen = (app.raidPick || []).map((i) => caps[i]).filter(Boolean);
    if (!target || !chosen.length) return;
    const seed = `raid-${app.uid}-${Date.now()}`;
    const heroes = heroesFrom(chosen);
    const res = simulateRaid(target.layout, heroes, seed, { levelId: raidLevelId(target.level) });
    // captifs tombés : perdus ; survivants : de retour (et un peu plus forts)
    const fallen = new Set(res.fallen.map((h) => h.uid));
    const keep = caps.filter((_, i) => !(app.raidPick || []).includes(i));
    const back = chosen.filter((_, k) => !fallen.has(`c${k}`)).map((h) => ({ ...h, heroLevel: Math.min(12, (h.heroLevel || 1) + 1) }));
    const win = !res.dmWin;
    const shards = win ? 6 + res.total : 1 + Math.floor(res.reached / 2);
    app.profile.dm = { ...(app.profile.dm || {}), captives: [...keep, ...back] };
    app.profile.shards = (app.profile.shards || 0) + shards;
    Promise.resolve(profiles.save(app.uid, app.profile)).catch((e) => console.warn(e));
    if (!target.ai && target.uid) {
      raids.report({
        attacker: app.uid, attackerName: app.name.slice(0, 16), defender: target.uid, seed, level: target.level, layout: target.layout,
        heroes: chosen, dmWin: res.dmWin, depth: res.depth, total: res.total,
      }).catch((e) => console.warn('Rapport de raid non envoyé', e));
    }
    app.raidPick = [];
    const summary = [
      win ? `🏆 Raid réussi contre « ${target.name} » !` : `☠️ Raid repoussé à la salle ${res.depth} / ${res.total}.`,
      `💎 +${shards} éclats`,
      back.length ? `⛓️ De retour (niveau +1) : ${back.map((h) => h.name).join(', ')}` : '⛓️ Aucun captif n’est revenu.',
    ];
    startReplay({ kind: 'raid', res, players: heroes, title: `Raid sur « ${target.name} »`, summary });
  },
  reportWatch(el) {
    const r = app.raidReports?.[Number(el.dataset.i)];
    if (!r) return;
    const heroes = heroesFrom(Object.values(r.heroes || {}));
    const layout = { rooms: Object.values(r.layout?.rooms || {}), boss: r.layout?.boss };
    const res = simulateRaid(layout, heroes, r.seed, { levelId: raidLevelId(r.level) });
    startReplay({ kind: 'report', res, players: heroes, title: `Raid de ${r.attackerName || '?'}`, summary: null });
  },
  reportClaim(el) {
    const r = app.raidReports?.[Number(el.dataset.i)];
    if (!r || !r.dmWin || app.profile.dm?.claimed?.[r.id]) return;
    app.profile.dm = { ...(app.profile.dm || {}), claimed: { ...(app.profile.dm?.claimed || {}), [r.id]: true } };
    app.profile.shards = (app.profile.shards || 0) + 3;
    Promise.resolve(profiles.save(app.uid, app.profile)).catch((e) => console.warn(e));
    toast('💎 +3 éclats pour votre défense victorieuse !');
    render();
  },
  // ---------- Sanctuaire ----------
  sanctuary() { app.sanctFrom = app.screen === 'menu' ? 'menu' : app.lobby ? 'lobby' : 'menu'; app.screen = 'sanctuary'; render(); },
  sanctBack() { app.screen = app.sanctFrom === 'lobby' && app.lobby ? 'lobby' : 'menu'; render(); },
  sanctTab(el) { app.sanctTab = el.dataset.id; render(); },
  buyTalent(el) {
    const id = el.dataset.id;
    const st = talentState(app.profile, id);
    if (st === 'owned') return;
    if (st === 'locked') { toast('🔒 Prenez d’abord le talent précédent de cette branche.'); return; }
    if (st === 'poor') { toast(`Il faut 💎 ${TALENTS[id].cost} éclats.`); return; }
    app.profile.shards -= TALENTS[id].cost;
    app.profile.talents = { ...(app.profile.talents || {}), [id]: true };
    afterMetaChange(`🌳 Talent appris : ${TALENTS[id].name}`);
  },
  learnSpell(el) {
    const id = el.dataset.id;
    if (!grimoireLocked(id) || app.profile.grimoire?.[id]) return;
    const cost = GRIMOIRE_COST[TILES[id].rarity];
    if ((app.profile.shards || 0) < cost) { toast(`Il faut 💎 ${cost} éclats.`); return; }
    app.profile.shards -= cost;
    app.profile.grimoire = { ...(app.profile.grimoire || {}), [id]: true };
    afterMetaChange(`📖 Sort appris : ${TILES[id].icon} ${TILES[id].name} — il peut maintenant tomber en butin.`);
  },
  async endless() {
    app.solo = true;
    await enterLobby(soloLobbies, `SOLO-${app.uid}`, true, ENDLESS_START);
  },
  async create() {
    let code = makeCode();
    for (let i = 0; i < 5 && (await multiLobbies.exists(code)); i++) code = makeCode();
    await enterLobby(multiLobbies, code, true);
  },
  inventory() { app.screen = 'inventory'; render(); },
  async leaderboard() {
    app.boardDaily = null;
    app.screen = 'leaderboard';
    app.board = null;
    render();
    try { app.board = await leaderboard.top(20); } catch (e) { console.warn(e); app.board = []; app.boardError = true; }
    if (app.screen === 'leaderboard') render();
  },
  menu() { app.screen = 'menu'; render(); },
  logout() { app.screen = 'name'; render(); },
  /** Connexion Google : lie le compte invité (même progression) ou bascule sur un compte existant (fusion). */
  async google() {
    const typed = document.querySelector('#pseudo')?.value.trim();
    const before = app.profile || app.cachedProfile || null;
    let res;
    try {
      res = await profiles.google(); // la fenêtre Google s'ouvre tout de suite (geste de l'utilisateur)
    } catch (e) {
      console.error(e);
      if (e.code !== 'auth/popup-closed-by-user' && e.code !== 'auth/cancelled-popup-request') toast('Connexion Google impossible : ' + (e.code || e.message));
      return;
    }
    if (!res) return; // redirection en cours
    let profile = await profiles.load(res.uid);
    if (res.switched && before) {
      profile = mergeProfiles(profile, before);
      toast('Compte Google retrouvé : vos objets d’invité y ont été ajoutés.');
    } else {
      profile = profile || before;
      toast('Connecté avec Google ✔ Votre progression est sauvegardée sur ce compte.');
    }
    const name = (typed || profile?.name || app.name || res.displayName?.split(' ')[0] || 'Aventurier').slice(0, 16);
    profile = { ...(profile || emptyProfile(name)), name };
    await profiles.save(res.uid, profile);
    Object.assign(app, { uid: res.uid, name, profile, account: res, cachedProfile: profile, screen: 'menu' });
    localStorage.setItem('donjon:name', name);
    render();
    if (pendingRoom) enterLobby(multiLobbies, pendingRoom.toUpperCase(), false);
  },
  async googleLogout() {
    if (!confirm('Se déconnecter du compte Google ? Votre progression reste enregistrée sur ce compte.')) return;
    await profiles.signOut();
    Object.assign(app, { uid: null, profile: null, cachedProfile: null, account: null, screen: 'name' });
    render();
    toast('Déconnecté. Vous jouerez en invité jusqu’à la prochaine connexion.');
  },
  copy() {
    navigator.clipboard?.writeText(inviteUrl()).then(() => toast('Lien copié !'), () => toast(inviteUrl()));
  },
  async share() {
    try { await navigator.share({ title: 'Donjon Roguelite', text: inviteText(), url: inviteUrl() }); }
    catch (e) { if (e.name !== 'AbortError') actions.copy(); }
  },
  class(el) {
    const id = el.dataset.id;
    upd({
      [`players/${app.uid}/classId`]: id,
      [`players/${app.uid}/heroLevel`]: heroLevel(app.profile.heroXp?.[id] || 0),
      [`players/${app.uid}/wheel`]: currentWheel(app, id),
    });
  },
  equip(el) {
    const me = app.lobby.players[app.uid];
    let eq = [...(me.equipped || [])];
    const id = el.dataset.id;
    if (eq.includes(id)) eq = eq.filter((x) => x !== id);
    else if (eq.length < MAX_EQUIPPED) eq.push(id);
    else { toast(`Maximum ${MAX_EQUIPPED} objets.`); return; }
    upd({ [`players/${app.uid}/equipped`]: eq });
  },
  pet(el) {
    const me = app.lobby.players[app.uid];
    upd({ [`players/${app.uid}/companion`]: me.companion === el.dataset.id ? null : el.dataset.id });
  },
  nextStep() { goStep(app.lobbyStep === 'wheel' ? 'gear' : 'wheel'); },
  prevStep() { goStep(app.lobbyStep === 'gear' ? 'wheel' : 'class'); },
  // ---------- Éditeur de roue ----------
  slot(el) { app.wheelSlot = Number(el.dataset.i); render(); },
  skin(el) {
    const id = el.dataset.id;
    const s = SKINS[id];
    if (!s) return;
    if (!skinUnlocked(app.profile, id)) {
      const [n, max] = s.progress ? s.progress(app.profile) : [0, 1];
      toast(`🔒 ${s.name} : ${s.how} (${Math.min(n, max)}/${max}).`);
      return;
    }
    app.profile.skins = { ...(app.profile.skins || {}), mage: id };
    upd({ [`players/${app.uid}/skin`]: id });
    Promise.resolve(profiles.save(app.uid, app.profile)).catch((e) => console.warn(e));
    render();
  },
  tile(el) {
    const me = app.lobby.players[app.uid];
    const wheel = currentWheel(app, me.classId);
    const slot = app.wheelSlot || 0;
    const id = el.dataset.id;
    const owned = ownedTiles(app.profile.inventory || {}, me.classId);
    const used = wheel.filter((x, i) => x === id && i !== slot).length;
    if (!TILES[id] || used >= owned[id]) { toast('Plus d’exemplaire de cette tuile.'); return; }
    wheel[slot] = id;
    app.wheelSlot = (slot + 1) % WHEEL_SIZE;
    saveWheel(me.classId, wheel);
  },
  resetWheel() {
    const me = app.lobby.players[app.uid];
    app.wheelSlot = 0;
    saveWheel(me.classId, classStarterWheel(me.classId));
  },
  autoWheel() {
    const me = app.lobby.players[app.uid];
    app.wheelSlot = 0;
    saveWheel(me.classId, autoWheel(me.classId, app.profile.inventory || {}, CLASSES[me.classId].stats));
    toast('Roue optimale : vos meilleures tuiles sont placées.');
  },
  tileFilter(el) { app.tileFilter = el.dataset.id; render(); },
  ready() {
    const me = app.lobby.players[app.uid];
    upd({ [`players/${app.uid}/ready`]: !me.ready });
  },
  start() {
    const L = app.lobby;
    const seed = L.seed || randomSeed();
    // l'hôte qui lance est forcément là, même si sa présence n'a pas encore été rétablie
    const players = Object.fromEntries(Object.entries(L.players || {}).filter(([uid, p]) => (p.online !== false || uid === app.uid) && p.classId));
    const pacts = Object.keys(L.pacts || {}).filter((id) => L.pacts[id]);
    upd({ status: 'playing', seed, game: createGame(seed, L.levelId || 1, players, { pacts, daily: L.daily || null }), [`players/${app.uid}/online`]: true });
  },
  toggleAuto() {
    app.auto = !app.auto;
    try { localStorage.setItem('donjon:auto', app.auto ? '1' : '0'); } catch { /* stockage indisponible */ }
    toast(app.auto ? '🤖 Mode auto : le jeu choisit pour vous les options les plus sûres.' : 'Mode auto désactivé : à vous de jouer.');
    render();
  },
  pick(el) {
    buzz(15);
    upd({ [`game/picks/${app.uid}`]: el.dataset.id });
  },
  vote(el) {
    buzz(15);
    upd({ [`game/votes/${app.uid}`]: el.dataset.id });
  },
  continue() { if (app.spinning) return; resolving = `${app.lobby.seed}|${stepKey(app.lobby.game)}`; doContinue(); },
  relobby() {
    const patch = { status: 'lobby', game: null, seed: app.lobby.daily ? dailySeed(app.lobby.daily) : randomSeed() };
    for (const uid of Object.keys(app.lobby.players || {})) patch[`players/${uid}/ready`] = false;
    upd(patch);
  },
  abandon() {
    if (app.lobby.hostUid === app.uid) {
      if (!confirm('Abandonner le run pour tout le groupe ? Aucun butin ne sera conservé.')) return;
      actions.relobby();
    } else leaveLobby();
  },
  leave() { leaveLobby(); },
};

// Mobile : le jeu se joue en paysage. Au premier toucher, on passe en plein écran et on verrouille
// l'orientation quand le navigateur le permet (Android) ; sinon l'écran « Tournez votre téléphone » prend le relais.
const coarse = window.matchMedia('(pointer: coarse)').matches;
async function lockLandscape() {
  if (!coarse || document.fullscreenElement) return;
  try {
    await document.documentElement.requestFullscreen?.({ navigationUI: 'hide' });
    await screen.orientation?.lock?.('landscape');
  } catch { /* non pris en charge (iOS…) : l'écran de rotation suffit */ }
}
if (coarse) window.addEventListener('pointerdown', lockLandscape, { once: true });

ui.addEventListener('click', (e) => {
  const el = e.target.closest('[data-action]');
  if (!el || el.disabled) return;
  e.preventDefault();
  actions[el.dataset.action]?.(el);
});

ui.addEventListener('change', (e) => {
  if (e.target.matches('[data-change="level"]')) upd({ levelId: Number(e.target.value) });
});

ui.addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.target;
  if (form.dataset.form === 'name') {
    const name = form.name.value.trim().slice(0, 16);
    if (!name) return;
    form.name.blur(); // ferme le clavier mobile
    app.busy = true; render();
    try {
      app.uid = await profiles.signIn(name);
      app.name = name;
      localStorage.setItem('donjon:name', name);
      app.profile = (await profiles.load(app.uid)) || emptyProfile(name);
      app.account = (await profiles.account?.()) || null;
      if (app.profile.name !== name) { app.profile.name = name; profiles.save(app.uid, app.profile); }
      app.screen = 'menu';
    } catch (err) {
      console.error(err);
      toast('Connexion impossible : ' + err.message);
    }
    app.busy = false;
    render();
    if (app.screen === 'menu' && pendingRoom) enterLobby(multiLobbies, pendingRoom.toUpperCase(), false);
  } else if (form.dataset.form === 'join') {
    const code = form.code.value.trim().toUpperCase();
    form.code.blur();
    if (code) enterLobby(multiLobbies, code, false);
  }
});

// Compte déjà mémorisé sur cet appareil : on précharge sa progression (utile pour la fusion vers Google)
// et on reprend son pseudo.
if (profiles.googleAvailable) {
  profiles.account().then(async (acc) => {
    if (!acc) return;
    app.account = acc;
    try { app.cachedProfile = await profiles.load(acc.uid); } catch { /* hors ligne */ }
    if (acc.switched && acc.previousProfile) {
      app.cachedProfile = mergeProfiles(app.cachedProfile, acc.previousProfile);
      await profiles.save(acc.uid, app.cachedProfile);
      toast('Compte Google retrouvé : vos objets d’invité y ont été ajoutés.');
    }
    if (!app.name) app.name = app.cachedProfile?.name || acc.displayName?.split(' ')[0] || '';
    if (app.screen === 'name') render();
  }).catch((e) => console.warn(e));
}

render();
