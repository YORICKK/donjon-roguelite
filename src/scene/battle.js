// Scène de combat en vue de côté : les héros à gauche (tournés vers la droite), les ennemis à droite.
// Une arène par salle, décorée selon le biome (pièces Blender du kit), et une couche HTML au-dessus de
// chaque combattant (nom, PV, statuts, intention de l'ennemi). Même interface que l'ancienne scène
// (build, goToRoom, setParty, setRoomState, playResult, cheer…) pour que main.js reste simple.
import * as THREE from 'three';
import { ENEMIES } from '../data/events.js';
import { loadKit, tintKit, cloneModel, applyShinyLook, applySkinColors, clipFor, seeded } from './kit.js';
import { Animator } from './anim.js';
import { Fx } from './fx.js';
import { getTheme } from '../data/themes.js';
import { ITEMS } from '../data/items.js';
import { CLASSES } from '../data/classes.js';
import { SKINS, DEFAULT_SKIN } from '../data/skins.js';
import { spellLook } from '../data/spells.js';
import { Wheels3D } from './wheel3d.js';

// Emplacements (x, z) : le premier est au premier plan, au plus près du centre.
const ALLY_SPOTS = [[-2.6, 0.6], [-4.0, -0.4], [-3.4, 1.6], [-5.2, 0.8]];
const ENEMY_LEADER = [2.8, 0.2];
const MINION_SPOTS = [[4.6, -0.6], [4.2, 1.5], [6.0, 0.5]];
// Ce que l'on voit à droite dans une salle sans combat
const ROOM_PROPS = { chest: ['chest_body', 'chest_lid'], shop: ['npc_marchand'], rest: ['campfire'], event: ['altar'], forge: ['anvil', 'campfire'], altar: ['altar'] };

export function createBattleScene(canvas, hudRoot) {
  const isTouch = matchMedia('(pointer: coarse)').matches;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !isTouch, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, isTouch ? 1.5 : 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = !isTouch;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 80);
  const CAM_BASE = new THREE.Vector3(0, 2.6, 11);
  const LOOK = new THREE.Vector3(0, 1.25, 0);
  camera.position.copy(CAM_BASE);
  camera.lookAt(LOOK);
  const hemi = new THREE.HemisphereLight(0x9aa8cc, 0x221811, 0.9);
  scene.add(hemi);
  const key = new THREE.DirectionalLight(0xffe2c0, 2.2);
  key.position.set(-4, 9, 7);
  key.castShadow = !isTouch;
  key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, { left: -9, right: 9, top: 6, bottom: -3, near: 1, far: 30 });
  scene.add(key);
  const rim = new THREE.PointLight(0xff9944, 18, 16, 1.4); // lueur du biome derrière les ennemis
  rim.position.set(4, 3, -3);
  scene.add(rim);
  const flashLight = new THREE.PointLight(0xffffff, 0, 16);
  flashLight.position.set(0, 3, 4);
  scene.add(flashLight);

  const arena = new THREE.Group();
  const actors = new THREE.Group();
  scene.add(arena, actors);
  const fx = new Fx(scene);
  const clock = new THREE.Clock();
  let running = true;

  // ---------- Taille, panneau du bas et qualité adaptative ----------
  let bottomInset = 0;
  function resize() {
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    renderer.setSize(w, h, false);
    const aspect = w / h;
    // On cadre la largeur de l'arène (≈ 15 m) : plus l'écran est étroit, plus l'angle vertical s'ouvre.
    const hfov = 64;
    const vfov = Math.min(70, (2 * Math.atan(Math.tan((hfov * Math.PI) / 360) / aspect) * 180) / Math.PI);
    const k = Math.min(bottomInset / 2, h * 0.3);
    if (k > 1) {
      const fullH = h + 2 * k;
      camera.fov = (2 * Math.atan((Math.tan((vfov * Math.PI) / 360) * fullH) / h) * 180) / Math.PI;
      camera.aspect = w / fullH;
      camera.setViewOffset(w, fullH, 0, 2 * k, w, h);
    } else {
      camera.fov = vfov;
      camera.aspect = aspect;
      camera.clearViewOffset();
    }
    camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', resize);
  resize();
  function setBottomInset(px) {
    if (Math.abs(px - bottomInset) < 4) return;
    bottomInset = px;
    resize();
  }
  const maxRatio = Math.min(window.devicePixelRatio, isTouch ? 1.5 : 2);
  const minRatio = Math.min(maxRatio, 1);
  let ratio = maxRatio, frames = 0, acc = 0, goodWindows = 0, fps = 30;
  function adaptQuality(dt) {
    frames++; acc += dt;
    if (acc < 2) return;
    fps = frames / acc; frames = 0; acc = 0;
    if (document.hidden) return;
    if (fps < 22 && ratio > minRatio) { ratio = Math.max(minRatio, ratio - 0.25); goodWindows = 0; renderer.setPixelRatio(ratio); resize(); }
    else if (fps > 27 && ++goodWindows >= 3 && ratio < maxRatio) { ratio = Math.min(maxRatio, ratio + 0.25); goodWindows = 0; renderer.setPixelRatio(ratio); resize(); }
  }

  // ---------- Kit Blender ----------
  let kit = null;
  let spells = null; // effets de sorts (spells.glb), facultatifs
  let level = null;
  let roomDefs = [];
  let current = -1;
  loadKit()
    .then((k) => { kit = k; if (level) { buildArena(); const c = current; current = -1; goToRoom(c); } setParty(lastMembers, true); })
    .catch((e) => console.warn('Kit 3D indisponible :', e));
  loadKit(['spells.glb']).then((k) => { spells = k; }).catch(() => { /* pas encore de modèles de sorts : effets de secours */ });

  const piece = (name) => (kit?.pieces[name] ? cloneModel(kit.pieces[name]) : null);
  const shadows = (obj) => obj.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  const mat = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.9, ...extra });

  function disposeGroup(g) {
    g.traverse((o) => {
      if (o.geometry && !o.geometry.userData.kit) o.geometry.dispose();
      if (o.material) [].concat(o.material).forEach((m) => { if (!m.userData.kit) m.dispose(); });
    });
    g.clear();
  }

  /** Décor de l'arène : sol, mur du fond avec torches et accessoires du biome, quelques piliers. */
  function buildArena() {
    disposeGroup(arena);
    if (!level) return;
    const pal = level.palette;
    const theme = getTheme(level);
    scene.background = new THREE.Color(pal.fog);
    scene.fog = new THREE.Fog(pal.fog, 12, 30);
    rim.color.set(pal.torch);
    if (kit) tintKit(kit, pal);
    const rnd = seeded(level.id * 7 + 3);
    // Sol : dalles du biome sur une bande de 22 × 8 m
    for (let x = -11; x <= 11; x += 2) {
      for (let z = -3; z <= 3; z += 2) {
        const name = theme.floors[Math.floor(rnd() * theme.floors.length)];
        const tile = piece(name) || new THREE.Mesh(new THREE.BoxGeometry(1.95, 0.2, 1.95), mat(pal.floor));
        tile.position.set(x, tile.isMesh ? -0.1 : 0, z);
        tile.rotation.y = Math.floor(rnd() * 4) * (Math.PI / 2);
        tile.traverse((o) => { if (o.isMesh) o.receiveShadow = true; });
        arena.add(tile);
      }
    }
    // Mur du fond (z = -4)
    for (let x = -11; x <= 11; x += 2) {
      const name = theme.walls[Math.floor(rnd() * theme.walls.length)];
      const wall = piece(name) || new THREE.Mesh(new THREE.BoxGeometry(2, 4, 0.6), mat(pal.wall));
      wall.position.set(x, wall.isMesh ? 2 : 0, -4.3);
      arena.add(wall);
      if ((x + 11) % 6 === 2) {
        const torch = piece('torch');
        if (torch) { torch.position.set(x, 2.2, -4.0); torch.rotation.y = Math.PI; arena.add(torch); }
        const glow = new THREE.PointLight(pal.torch, 5, 6, 1.6);
        glow.position.set(x, 2.6, -3.4);
        glow.userData.flicker = rnd() * 10;
        arena.add(glow);
      }
    }
    // Accessoires du biome le long du mur, piliers aux bords
    const along = theme.alongWalls || [];
    for (let i = 0; i < 5 && along.length; i++) {
      const p = piece(along[Math.floor(rnd() * along.length)]);
      if (!p) continue;
      p.position.set(-9 + i * 4.5 + (rnd() - 0.5), 0, -3.4);
      p.rotation.y = (rnd() - 0.5) * 0.6;
      shadows(p);
      arena.add(p);
    }
    for (const x of [-7.5, 7.5]) {
      const p = piece(theme.pillar || 'pillar');
      if (!p) continue;
      p.position.set(x, 0, -2.4);
      arena.add(p);
    }
  }

  // ---------- Héros (à gauche) ----------
  let heroes = []; // { uid, classId, obj, anim, alive, pet }
  let lastMembers = [];
  let partyKey = '';
  function setParty(members, force = false) {
    lastMembers = members;
    const k = JSON.stringify(members.map((m) => [m.uid, m.classId, m.skin || null, m.pet || null]));
    if (k === partyKey && !force) {
      for (const m of members) {
        const h = heroes.find((x) => x.uid === m.uid);
        if (!h || h.alive === m.alive) continue;
        h.alive = m.alive;
        if (!m.alive) setTimeout(() => h.anim.die(), 600); else h.anim.revive();
      }
      return;
    }
    partyKey = k;
    for (const h of heroes) { actors.remove(h.obj); if (h.pet) actors.remove(h.pet.obj); }
    heroes = [];
    if (!kit) return;
    members.forEach((m, i) => {
      const cls = CLASSES[m.classId];
      const skin = m.skin && m.skin !== DEFAULT_SKIN ? SKINS[m.skin] : null;
      const skinModel = skin && kit.pieces[`hero_${m.classId}_${m.skin}`];
      const model = skinModel || kit.pieces[cls?.model || `hero_${m.classId}`];
      const obj = model ? cloneModel(model) : new THREE.Mesh(new THREE.CapsuleGeometry(0.35, 1, 4, 8), mat(cls?.color || 0x2e86de));
      if (!model) obj.position.y = 0.85;
      if (model && !skinModel && skin) applySkinColors(obj, skin.robe, skin.accent, `hero_${m.classId}~${m.skin}`);
      else if (model && !skin && cls?.look) applyShinyLook(obj, cls.look, `hero_${m.classId}`);
      shadows(obj);
      const [x, z] = ALLY_SPOTS[i % ALLY_SPOTS.length];
      obj.position.x = x; obj.position.z = z;
      obj.rotation.y = Math.PI / 2 - 0.25; // de profil, légèrement tourné vers la caméra
      actors.add(obj);
      const anim = new Animator(obj);
      // gestes de lancer par école (Blender) : ceux de la tenue, sinon ceux du mage de base
      const root = skinModel ? `hero_${m.classId}_${m.skin}` : `hero_${m.classId}`;
      for (const school of ['feu', 'givre', 'foudre', 'arcane']) anim.addClip(`cast_${school}`, clipFor(kit.animations?.[`cast_${school}`], root));
      if (!m.alive) anim.die();
      let pet = null;
      const def = ITEMS[m.pet];
      if (def?.companion && kit.pieces[def.model]) {
        const pobj = cloneModel(kit.pieces[def.model]);
        if (def.look) applyShinyLook(pobj, def.look, m.pet);
        shadows(pobj);
        pobj.position.set(x + 1.1, 0, z + 0.7);
        pobj.rotation.y = Math.PI / 2;
        pobj.scale.setScalar(def.scale || 1);
        actors.add(pobj);
        pet = { obj: pobj, anim: new Animator(pobj), flyer: def.power === 'breath' || !!def.flyer };
      }
      heroes.push({ ...m, obj, anim, alive: m.alive, pet, lunge: 0, home: obj.position.clone() });
    });
  }

  // ---------- Ennemis (à droite) ou objet de la salle ----------
  let foes = []; // { slot, id, obj, anim, dead, base }
  let roomProps = [];
  let lid = null;
  let target = -1; // emplacement de l'ennemi visé (-1 : le chef)
  function makeEnemy(id, scale = 1) {
    const e = ENEMIES[id] || {};
    const model = kit?.pieces[e.model || `enemy_${id}`];
    const obj = model ? cloneModel(model) : new THREE.Mesh(new THREE.IcosahedronGeometry(0.6, 0), mat(e.color || 0x884444));
    if (!model) obj.position.y = 0.6;
    if (model && e.look) applyShinyLook(obj, e.look, `enemy_${id}`);
    obj.scale.multiplyScalar((model ? e.scale || 1 : 1) * scale);
    obj.rotation.y = -Math.PI / 2 + 0.25; // face aux héros
    shadows(obj);
    actors.add(obj);
    const anim = model ? new Animator(obj) : null;
    return { obj, anim: anim?.rigged ? anim : null, dead: false, ghost: e.shape === 'ghost' };
  }
  function clearRoom() {
    for (const f of foes) actors.remove(f.obj);
    for (const p of roomProps) actors.remove(p);
    foes = []; roomProps = []; lid = null; target = -1;
  }
  function goToRoom(i) {
    if (i === current) return;
    current = i;
    clearRoom();
    const def = roomDefs[i];
    if (!def || !kit) return;
    if (def.enemyId) {
      const e = ENEMIES[def.enemyId] || {};
      const boss = e.boss || def.type === 'boss';
      const leader = makeEnemy(def.enemyId, (boss ? 1.35 : 1) * (def.type === 'elite' ? 1.15 : 1));
      leader.obj.position.x = ENEMY_LEADER[0] + (boss ? 0.6 : 0); leader.obj.position.z = ENEMY_LEADER[1];
      foes.push({ ...leader, slot: -1, id: def.enemyId });
      (def.pack || []).forEach((id, k) => {
        const m = makeEnemy(id, 0.82);
        const [x, z] = MINION_SPOTS[k % MINION_SPOTS.length];
        m.obj.position.x = x; m.obj.position.z = z;
        foes.push({ ...m, slot: k, id });
      });
      for (const f of foes) { f.home = f.obj.position.clone(); f.base = f.obj.scale.x; }
    } else {
      (ROOM_PROPS[def.type] || []).forEach((name) => {
        const p = piece(name);
        if (!p) return;
        p.position.set(3.2, 0, 0.2);
        p.rotation.y = -Math.PI / 2 + 0.3;
        shadows(p);
        actors.add(p);
        roomProps.push(p);
        if (name === 'chest_lid') lid = p;
      });
    }
  }
  function build(defs, lvl) {
    const changedLevel = !level || level.id !== lvl.id;
    roomDefs = defs;
    level = lvl;
    if (changedLevel) buildArena();
  }
  function jumpTo(i) { current = -1; goToRoom(i); }

  const foeAt = (slot) => foes.find((f) => f.slot === slot);
  const targetFoe = () => (foeAt(target) && !foeAt(target).dead ? foeAt(target) : foes.find((f) => !f.dead)) || null;
  function setRoomState({ enemyDead, chestOpen, packDead, targetSlot } = {}) {
    if (packDead) packDead.forEach((dead, k) => { const f = foeAt(k); if (f && dead && !f.dead) killFoe(f); });
    if (targetSlot !== undefined) target = targetSlot;
    if (enemyDead) { const f = foeAt(-1); if (f && !f.dead) killFoe(f); }
    if (chestOpen && lid) lid.userData.open = true;
  }
  function killFoe(f) {
    f.dead = true;
    if (f.anim) f.anim.die();
    f.deadT = 0;
  }

  // ---------- Couche HTML : nom, PV, statuts, intention ----------
  let hud = { allies: [], enemies: [] };
  /** data = { allies: [{ uid, name, hp, maxHp, tags }], enemies: [{ slot, name, hp, maxHp, intent, tags }] } */
  function setHud(data) { hud = data || { allies: [], enemies: [] }; renderHud(); }
  function renderHud() {
    if (!hudRoot) return;
    const bar = (u) => `<div class="u-hp"><i style="width:${Math.max(0, Math.min(100, (100 * u.hp) / Math.max(1, u.maxHp)))}%"></i><span>${Math.max(0, u.hp)}/${u.maxHp}</span></div>`;
    const tag = (u) => (u.tags || []).map((t) => `<b title="${t.title || ''}">${t.icon}${t.n ? `<small>${t.n}</small>` : ''}</b>`).join('');
    hudRoot.innerHTML = [
      ...hud.allies.map((u) => `<div class="unit ally${u.hp <= 0 ? ' dead' : ''}" data-unit="a:${u.uid}"><div class="u-name">${u.name}</div>${bar(u)}<div class="u-tags">${tag(u)}</div></div>`),
      ...hud.enemies.map((u) => `<div class="unit foe${u.hp <= 0 ? ' dead' : ''}${u.target ? ' target' : ''}" data-unit="e:${u.slot}">${u.intent ? `<div class="u-intent" title="${u.intent.title || ''}">${u.intent.icon}${u.intent.value ? `<span>${u.intent.value}</span>` : ''}</div>` : ''}<div class="u-name">${u.name}</div>${bar(u)}<div class="u-tags">${tag(u)}</div></div>`),
    ].join('');
    placeHud();
  }
  const v3 = new THREE.Vector3();
  function placeHud() {
    if (!hudRoot) return;
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    for (const el of hudRoot.children) {
      const [kind, id] = el.dataset.unit.split(':');
      const obj = kind === 'a' ? heroes.find((x) => x.uid === id)?.obj : foeAt(Number(id))?.obj;
      if (!obj) { el.style.display = 'none'; continue; }
      const top = obj.userData.hudY || (obj.userData.hudY = new THREE.Box3().setFromObject(obj).max.y - obj.position.y + 0.25);
      v3.set(obj.position.x, Math.min(top, 3.4), obj.position.z).project(camera);
      el.style.display = '';
      el.style.transform = `translate(${((v3.x + 1) / 2) * w}px, ${((1 - v3.y) / 2) * h}px) translate(-50%, -100%)`;
    }
  }

  // ---------- Chorégraphie ----------
  const timers = new Set();
  const later = (ms, fn) => { const id = setTimeout(() => { timers.delete(id); fn(); }, ms); timers.add(id); };
  const at = (obj, y = 1.2) => obj.getWorldPosition(new THREE.Vector3()).setY(y);
  let shake = 0;
  const shakeHit = (a = 0.3) => { shake = Math.max(shake, a); };
  function flash(color = 0xff3333) { flashLight.color.set(color); flashLight.intensity = 30; }

  /** Effet d'un sort : modèle animé de spells.glb s'il existe, sinon particules aux couleurs de l'école. */
  function castSpell(tileId, from, to, delay = 0) {
    const look = spellLook(tileId);
    const node = spells?.pieces[`spell_${look.anim || tileId}`];
    later(delay, () => {
      if (node) playSpellModel(node, from, to);
      if (look.kind === 'ray') fx.projectile(from, to, look.color, { duration: 0.18, size: 0.12 });
      else if (look.kind === 'nova') { fx.ring(to.clone().setY(0.05), look.color, { radius: 2.2, life: 0.8 }); fx.burst(to, look.color, { count: 40, speed: 4 }); }
      else if (look.kind === 'rain') for (let k = 0; k < 5; k++) later(k * 90, () => fx.projectile(to.clone().add(new THREE.Vector3((Math.random() - 0.5) * 2, 6, 0)), to, look.color, { duration: 0.35, size: 0.25 }));
      else if (look.kind === 'self') fx.ring(from.clone().setY(0.05), look.color, { radius: 1.4, life: 0.9 });
      else if (look.kind === 'heal') heroes.forEach((h) => h.alive && fx.burst(at(h.obj, 0.4), look.color, { count: 16, speed: 1.2, up: 3, gravity: 1.5, life: 1, size: 0.14 }));
      else fx.projectile(from, to, look.color, { duration: 0.4, size: look.size || 0.24 });
    });
    return look.kind === 'self' || look.kind === 'heal' ? 250 : look.kind === 'ray' ? 200 : look.kind === 'rain' ? 650 : 420;
  }
  const mixers = new Set();
  const wheels3d = new Wheels3D(scene);
  function playSpellModel(node, from, to) {
    const obj = cloneModel(node);
    obj.position.copy(from).setY(0);
    obj.lookAt(to.clone().setY(0));
    obj.rotateY(-Math.PI / 2); // l'effet est modélisé le long de +X
    obj.scale.setScalar(from.distanceTo(to) / 6);
    scene.add(obj);
    const clip = spells.animations?.[node.name];
    if (!clip) { later(900, () => scene.remove(obj)); return; }
    const mixer = new THREE.AnimationMixer(obj);
    const a = mixer.clipAction(clip);
    a.setLoop(THREE.LoopOnce, 1); a.play();
    mixers.add(mixer);
    later(clip.duration * 1000 + 50, () => { mixers.delete(mixer); scene.remove(obj); });
  }

  /**
   * Joue le résultat d'un tour.
   * r = { championUid, spells: [tileId…] (sorts lancés, dans l'ordre), success, enemyDied, packDead, targetSlot,
   *       hurt: [uid…], poisoned, healed, chestOpen, fled }
   */
  function playResult(r) {
    for (const id of timers) clearTimeout(id);
    timers.clear();
    const foe = targetFoe();
    let t = 0;
    // Chaque héros qui a fait tourner sa roue lance ses sorts, l'un après l'autre
    const casts = r.casts?.length ? r.casts : r.championUid ? [{ uid: r.championUid, spells: r.anim ? ['t_etincelle'] : [] }] : [];
    for (const c of casts) {
      const hero = heroes.find((h) => h.uid === c.uid);
      if (!hero || !hero.alive) continue;
      const from = at(hero.obj, 1.4).add(new THREE.Vector3(0.5, 0, 0));
      const to = foe ? at(foe.obj, 1.1) : from.clone().add(new THREE.Vector3(5, 0, 0));
      c.spells.forEach((id, k) => {
        if (spellLook(id).kind === 'self' && id === 't_rate') return; // un « Raté » ne lance rien
        const school = spellLook(id).school;
        later(t, () => { if (hero.anim.rigged) hero.anim.play(hero.anim.actions[`cast_${school}`] ? `cast_${school}` : 'cast'); else hero.lunge = 1; });
        const travel = castSpell(id, from, to, t + 300);
        t += 300 + travel;
        const look = spellLook(id);
        if (foe && look.kind !== 'self' && look.kind !== 'heal') later(t, () => { fx.burst(to, look.color, { count: 24, speed: 3.2 }); foe.anim?.play('hit'); foe.hitT = 1; shakeHit(0.12 + 0.05 * k); });
        t += 200;
      });
    }
    later(t, () => {
      if (r.packDead || r.enemyDied !== undefined || r.targetSlot !== undefined) {
        setRoomState({ packDead: r.packDead, enemyDead: r.enemyDied, targetSlot: r.targetSlot });
      }
      if (r.chestOpen) { setRoomState({ chestOpen: true }); if (lid) fx.burst(at(lid, 1.2), 0xffd36b, { count: 40, speed: 2.5, up: 3, life: 1.2 }); }
    });
    if (r.hurt?.length && foe && !r.enemyDied) {
      later(t + 100, () => { if (foe.anim) foe.anim.play('attack'); foe.lunge = 1; });
      later(t + 550, () => {
        flash(0xff2222); shakeHit(0.3);
        for (const uid of r.hurt) {
          const h = heroes.find((x) => x.uid === uid);
          if (!h) continue;
          if (h.anim.rigged) h.anim.play('hit');
          fx.burst(at(h.obj, 1.2), 0xd0201a, { count: 20, speed: 2.5, size: 0.12 });
        }
      });
    } else if (r.healed) later(t, () => heroes.forEach((h) => h.alive && fx.ring(at(h.obj, 0.05), 0x2bd45a)));
    if (r.poisoned?.length) later(t + 800, () => r.poisoned.forEach((uid) => { const h = heroes.find((x) => x.uid === uid); if (h) fx.burst(at(h.obj, 1), 0x7ccf5a, { count: 14, up: 2, gravity: 1, life: 0.9, size: 0.14 }); }));
    return t + 900;
  }

  function playPets(list) {
    const foe = targetFoe();
    list.forEach(({ uid, kind }, k) => {
      const h = heroes.find((x) => x.uid === uid);
      if (!h?.pet) return;
      later(k * 250, () => {
        h.pet.anim.play('attack');
        if (foe && (kind === 'breath' || kind === 'thorns')) fx.projectile(at(h.pet.obj, 0.6), at(foe.obj, 1.1), kind === 'breath' ? 0xff5a1a : 0x8fb0ff, { duration: 0.45, size: 0.28 });
        else if (foe && kind === 'bite') later(300, () => fx.burst(at(foe.obj, 0.9), 0xffffff, { count: 14 }));
        else if (kind === 'guard') fx.ring(at(h.obj, 0.05), 0xb07a3c, { radius: 1 });
      });
    });
  }
  function cheer() {
    heroes.forEach((h, i) => { if (h.alive) later(i * 120, () => h.anim.play('cheer')); });
    later(200, () => heroes.forEach((h) => h.alive && fx.burst(at(h.obj, 2.2), 0xffd36b, { count: 20, up: 3, gravity: -3, life: 1.2 })));
  }

  // ---------- Boucle (30 i/s) ----------
  const FRAME_MS = 1000 / 30;
  let lastFrame = 0;
  function tick(now = performance.now()) {
    if (!running) return;
    if (now - lastFrame < FRAME_MS - 2) { requestAnimationFrame(tick); return; }
    lastFrame = now;
    const raw = clock.getDelta();
    const dt = Math.min(raw, 0.05);
    const t = clock.elapsedTime;
    for (const h of heroes) {
      h.anim.update(dt);
      h.pet?.anim.update(dt);
      if (h.pet?.flyer) h.pet.obj.position.y = 0.9 + Math.sin(t * 2.4) * 0.12;
      if (!h.anim.rigged) {
        h.lunge = Math.max(0, (h.lunge || 0) - dt * 2);
        h.obj.position.x = h.home.x + Math.sin(h.lunge * Math.PI) * 0.6;
        if (!h.alive) h.obj.rotation.z = THREE.MathUtils.lerp(h.obj.rotation.z, -Math.PI / 2, dt * 4);
      }
    }
    for (const f of foes) {
      f.anim?.update(dt);
      if (f.lunge) { f.lunge = Math.max(0, f.lunge - dt * 2.2); f.obj.position.x = f.home.x - Math.sin(f.lunge * Math.PI) * 1.2; }
      if (f.hitT) { f.hitT = Math.max(0, f.hitT - dt * 4); f.obj.position.x = f.home.x + f.hitT * 0.25; }
      if (!f.anim && !f.dead) f.obj.position.y = (f.home?.y || 0) + Math.sin(t * 2 + f.slot) * 0.04;
      if (f.dead) {
        // disparition progressive après la chute
        f.deadT = (f.deadT || 0) + dt;
        if (!f.anim) f.obj.rotation.z = THREE.MathUtils.lerp(f.obj.rotation.z, Math.PI / 2, dt * 5);
        if (f.deadT > 1.4) f.obj.scale.setScalar(Math.max(0.001, f.base * (1 - (f.deadT - 1.4) * 1.5)));
      }
    }
    if (lid?.userData.open) lid.rotation.z = THREE.MathUtils.lerp(lid.rotation.z, -1.2, dt * 5);
    for (const m of mixers) m.update(dt);
    wheels3d.update(dt);
    arena.children.forEach((o) => { if (o.isLight && o.userData.flicker !== undefined) o.intensity = 5 * (0.85 + Math.sin(t * 9 + o.userData.flicker) * 0.1 + Math.sin(t * 23) * 0.05); });
    camera.position.copy(CAM_BASE);
    if (shake > 0) { camera.position.x += (Math.random() - 0.5) * shake; camera.position.y += (Math.random() - 0.5) * shake * 0.5; shake = Math.max(0, shake - dt * 1.4); }
    camera.lookAt(LOOK);
    flashLight.intensity *= 0.88;
    fx.update(dt);
    adaptQuality(raw);
    renderer.render(scene, camera);
    placeHud();
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);

  return {
    build, goToRoom, jumpTo, setRoomState, setParty, setHud, setBottomInset, playResult, playPets, cheer, flash, shakeHit,
    get wheelsReady() { return wheels3d.ready; },
    showWheels: (list) => wheels3d.show(list),
    spinWheel: (uid, idx, ms) => wheels3d.spin(uid, idx, ms),
    settleWheels: (spins) => wheels3d.settle(spins),
    hideWheels: () => wheels3d.hide(),
    get current() { return current; },
    stats() {
      let lights = 0;
      scene.traverse((o) => { if (o.isLight && o.visible) lights++; });
      return { fps: Math.round(fps), calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, lights, pixelRatio: renderer.getPixelRatio() };
    },
    /** Met la scène en pause (autre mode de jeu affiché) : plus aucun rendu. */
    setPaused(p) { if (p === !running) return; running = !p; canvas.style.visibility = p ? 'hidden' : ''; if (running) { clock.getDelta(); requestAnimationFrame(tick); } },
    dispose() { running = false; renderer.dispose(); window.removeEventListener('resize', resize); },
  };
}
