// Scène du mode « Maître du donjon » : le donjon vu en coupe, comme une fourmilière.
// La surface en haut (porte du donjon), puis des étages de 3 salles reliés par des échelles, en serpentin :
// étage 0 de gauche à droite, étage 1 de droite à gauche, etc. Le Cœur est dans la case qui suit la dernière salle.
// Pièces Blender : dungeon_kit.glb (sols, murs, torches, décor), enemies.glb / heroes.glb (personnages),
// lair.glb (Cœur, pièges, brasero, échelle, porte, or).
import * as THREE from 'three';
import { loadKit, tintKit, cloneModel, applyShinyLook, seeded } from './kit.js';
import { createGlowMaterial, buildGlowPoints, createFakeLights } from './ambience.js';
import { Animator } from './anim.js';
import { Fx } from './fx.js';
import { ENEMIES } from '../data/events.js';
import { CLASSES } from '../data/classes.js';
import { COLS, SLOTS, MAX_ROOMS, CARD_KIND, MONSTERS, TRAPS, OBJECTS, HERO_PETS } from '../dm/data.js';

// ---------- Géométrie du donjon ----------
export const ROOM_W = 6; // largeur intérieure d'une salle
export const CELL_W = 6.6; // salle + mur
export const FLOOR_H = 4.4; // étage : 3,6 m de salle + 0,8 m de roche
const ROOM_H = 3.6;
const DEPTH = 3.6; // profondeur des salles (z de -1,8 à 1,8)
const SHAFT_X = CELL_W * 1.5 + 0.95; // puits des échelles, de part et d'autre
const FLOORS = Math.ceil((MAX_ROOMS + 1) / COLS);
const SURFACE_Y = FLOOR_H;
const IN_ROOM = 0.8; // part d'une case passée dans la salle (le reste : passage vers la suivante)

export function cellInfo(i) {
  const f = Math.floor(i / COLS);
  const k = i % COLS;
  const col = f % 2 === 0 ? k : COLS - 1 - k;
  const dir = f % 2 === 0 ? 1 : -1;
  return { f, col, dir, x: (col - (COLS - 1) / 2) * CELL_W, y: -f * FLOOR_H };
}
const entryX = (c) => c.x - c.dir * (ROOM_W / 2);
const exitX = (c) => c.x + c.dir * (ROOM_W / 2);
/** Emplacement n° s d'une salle : vers la sortie (les monstres attendent les héros face à l'entrée). */
export function slotPos(i, s) {
  const c = cellInfo(i);
  return new THREE.Vector3(c.x + c.dir * (-0.35 + s * 1.2), c.y, s === 1 ? -0.55 : 0.35);
}

/** Chemin des héros : point (x, y) et direction pour une progression p (voir dm/engine.js). */
function transit(i) {
  // de la sortie de la case i à l'entrée de la case i + 1 (i = -1 : depuis la surface)
  if (i < 0) {
    const c0 = cellInfo(0);
    return [[-SHAFT_X - 7, SURFACE_Y], [-SHAFT_X, SURFACE_Y], [-SHAFT_X, c0.y], [entryX(c0), c0.y]];
  }
  const a = cellInfo(i), b = cellInfo(i + 1);
  if (a.f === b.f) return [[exitX(a), a.y], [entryX(b), b.y]];
  const sx = a.dir * SHAFT_X;
  return [[exitX(a), a.y], [sx, a.y], [sx, b.y], [entryX(b), b.y]];
}
function alongPolyline(pts, t) {
  const lens = [];
  let tot = 0;
  for (let k = 1; k < pts.length; k++) { const l = Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]); lens.push(l); tot += l; }
  let d = Math.max(0, Math.min(1, t)) * tot;
  for (let k = 1; k < pts.length; k++) {
    if (d <= lens[k - 1] || k === pts.length - 1) {
      const u = lens[k - 1] ? Math.min(1, d / lens[k - 1]) : 1;
      const [x0, y0] = pts[k - 1], [x1, y1] = pts[k];
      return { x: x0 + (x1 - x0) * u, y: y0 + (y1 - y0) * u, dx: Math.sign(x1 - x0), climb: Math.abs(y1 - y0) > 0.01 };
    }
    d -= lens[k - 1];
  }
  const [x, y] = pts[pts.length - 1];
  return { x, y, dx: 1, climb: false };
}
export function pathPoint(p) {
  const i = Math.floor(p);
  const u = p - i;
  if (i < 0) return alongPolyline(transit(-1), u);
  const c = cellInfo(i);
  if (u <= IN_ROOM) {
    const t = u / IN_ROOM;
    return { x: entryX(c) + (exitX(c) - entryX(c)) * t, y: c.y, dx: c.dir, climb: false };
  }
  return alongPolyline(transit(i), (u - IN_ROOM) / (1 - IN_ROOM));
}

// ---------- Textures procédurales ----------
function rockTexture(base = '#3b2f27', strata = true) {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = base;
  g.fillRect(0, 0, 256, 256);
  const rnd = seeded(91);
  if (strata) for (let k = 0; k < 9; k++) {
    g.fillStyle = `rgba(${k % 2 ? '0,0,0' : '255,220,170'},${0.05 + rnd() * 0.06})`;
    const y = k * 29 + rnd() * 10;
    g.beginPath();
    g.moveTo(0, y);
    for (let x = 0; x <= 256; x += 32) g.lineTo(x, y + Math.sin(x / 40 + k) * 5 + rnd() * 3);
    g.lineTo(256, y + 14); g.lineTo(0, y + 14); g.fill();
  }
  for (let k = 0; k < 160; k++) {
    g.fillStyle = `rgba(${rnd() < 0.5 ? '0,0,0' : '255,235,200'},${0.08 + rnd() * 0.12})`;
    const r = 1 + rnd() * 5;
    g.beginPath(); g.arc(rnd() * 256, rnd() * 256, r, 0, Math.PI * 2); g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
function skyTexture() {
  const c = document.createElement('canvas');
  c.width = 4; c.height = 256;
  const g = c.getContext('2d');
  const grd = g.createLinearGradient(0, 0, 0, 256);
  grd.addColorStop(0, '#0b1026'); grd.addColorStop(0.7, '#27315a'); grd.addColorStop(1, '#4a3d5e');
  g.fillStyle = grd; g.fillRect(0, 0, 4, 256);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function createLair(container) {
  const isTouch = matchMedia('(pointer: coarse)').matches;
  const canvas = document.createElement('canvas');
  canvas.className = 'lair-canvas';
  const hud = document.createElement('div');
  hud.className = 'lair-hud';
  container.append(canvas, hud);

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !isTouch, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, isTouch ? 1.5 : 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#120d0b');
  const camera = new THREE.PerspectiveCamera(32, 1, 0.5, 120);
  scene.add(new THREE.HemisphereLight(0xc8c0e0, 0x3a2a18, 1.1));
  const key = new THREE.DirectionalLight(0xffe0c0, 1.0);
  key.position.set(-6, 12, 18);
  scene.add(key);
  const focusLight = new THREE.PointLight(0xffb070, 24, 14, 1.5); // lumière qui suit les héros
  focusLight.position.set(0, 2, 3);
  scene.add(focusLight);
  const heartLight = new THREE.PointLight(0xff2040, 20, 10, 1.6);
  scene.add(heartLight);
  const flash = new THREE.PointLight(0xffffff, 0, 16);
  scene.add(flash);

  const world = new THREE.Group(); // roche, salles, décor (reconstruit quand on creuse)
  const board = new THREE.Group(); // cartes posées (monstres, pièges, objets)
  const actors = new THREE.Group(); // héros
  scene.add(world, board, actors);
  const fx = new Fx(scene);
  // flammes des torches : sprites animés, un seul appel de dessin pour tout le repaire
  const glowMat = createGlowMaterial();
  glowMat.uniforms.uFogNear.value = 900;
  glowMat.uniforms.uFogFar.value = 1000;
  // flaques de lumière des torches sur les murs (calculées dans le shader, aucune vraie lumière en plus)
  const torchFx = createFakeLights(isTouch ? 6 : 8);
  let torchSrc = [];
  const torchFocus = new THREE.Vector3();

  const rockMat = new THREE.MeshStandardMaterial({ map: rockTexture(), roughness: 1 });
  rockMat.map.repeat.set(0.25, 0.25);
  const rockFaceMat = new THREE.MeshStandardMaterial({ map: rockTexture('#4b3b30'), roughness: 1 });
  const backMat = new THREE.MeshStandardMaterial({ map: rockTexture('#1d1612', false), roughness: 1 });
  const grassMat = new THREE.MeshStandardMaterial({ color: 0x2f4a22, roughness: 1, flatShading: true });
  const shaftMat = new THREE.MeshStandardMaterial({ color: 0x0d0907, roughness: 1 });

  // ---------- Taille et cadrage ----------
  let insetTop = 0, insetBottom = 0;
  const view = { x: 0, y: 0, dist: 30, tx: 0, ty: 0, tdist: 30 };
  function resize() {
    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // décale le centre de l'image pour cadrer la zone visible entre les panneaux
    const visible = Math.max(80, h - insetTop - insetBottom);
    const off = (insetBottom - insetTop) / 2;
    camera.setViewOffset(w, h, 0, off, w, h);
    camera.updateProjectionMatrix();
    glowMat.uniforms.uScale.value = renderer.getDrawingBufferSize(new THREE.Vector2()).y / (2 * Math.tan((camera.fov * Math.PI) / 360));
    view.visibleFrac = visible / h;
    view.w = w; view.h = h;
  }
  const ro = new ResizeObserver(resize);
  ro.observe(container);
  resize();
  /** Distance de caméra pour voir toute la largeur (puits compris) dans la zone visible. */
  function fitDist(width = SHAFT_X * 2 + 4) {
    const vfov = (camera.fov * Math.PI) / 180;
    const hspan = width / camera.aspect; // hauteur correspondante
    const d = hspan / 2 / Math.tan(vfov / 2);
    return Math.max(14, d);
  }

  // ---------- Glisser pour se déplacer, pincer / molette pour zoomer ----------
  let userPanAt = -1e9;
  const ptrs = new Map();
  let pinch0 = 0, dist0 = 0;
  canvas.addEventListener('pointerdown', (e) => { ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY }); if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch0 = Math.hypot(a.x - b.x, a.y - b.y); dist0 = view.tdist; } });
  canvas.addEventListener('pointermove', (e) => {
    const p = ptrs.get(e.pointerId);
    if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    p.x = e.clientX; p.y = e.clientY;
    if (ptrs.size === 2) {
      const [a, b] = [...ptrs.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinch0) view.tdist = THREE.MathUtils.clamp(dist0 * (pinch0 / d), 10, fitDist() * 1.6);
    } else {
      const k = (2 * view.dist * Math.tan((camera.fov * Math.PI) / 360)) / (view.h || 400);
      view.tx -= dx * k; view.ty += dy * k;
      view.x = view.tx; view.y = view.ty;
    }
    userPanAt = performance.now();
    clampView();
  });
  const up = (e) => { ptrs.delete(e.pointerId); if (ptrs.size < 2) pinch0 = 0; };
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('wheel', (e) => { e.preventDefault(); view.tdist = THREE.MathUtils.clamp(view.tdist * (e.deltaY > 0 ? 1.1 : 0.9), 10, fitDist() * 1.6); userPanAt = performance.now(); clampView(); }, { passive: false });
  let depthFloors = 1;
  function clampView() {
    const halfW = Math.max(0, SHAFT_X + 2 - (view.tdist * Math.tan((camera.fov * Math.PI) / 360) * camera.aspect));
    view.tx = THREE.MathUtils.clamp(view.tx, -halfW, halfW);
    view.ty = THREE.MathUtils.clamp(view.ty, -depthFloors * FLOOR_H + 1.5, SURFACE_Y + 1);
  }
  function lookAt(x, y, dist) {
    view.tx = x; view.ty = y;
    if (dist) view.tdist = dist;
    clampView();
  }

  // ---------- Kit ----------
  let kit = null;
  const ready = Promise.all([loadKit(), loadKit(['lair.glb'])]).then(([k, l]) => {
    kit = k;
    Object.assign(kit.pieces, l.pieces);
    tintKit(kit, { wall: '#4a3c33', floor: '#4a3e34' });
    // matériau « Baked » exclu : partagé avec le donjon, qui y branche ses propres torches
    for (const m of Object.values(kit.materials)) if (m.isMeshStandardMaterial && m.name !== 'Baked') torchFx.patch(m, false);
    kit.materials.M_Stone?.color.multiplyScalar(0.5); // murs du fond plus sombres : les personnages ressortent
    kit.materials.M_StoneFloor?.color.multiplyScalar(0.85);
    if (nRooms) { built = -1; buildWorld(nRooms); syncBoard(true); }
  }).catch((e) => console.warn('Modèles du donjon indisponibles :', e));
  const piece = (name) => (kit?.pieces[name] ? cloneModel(kit.pieces[name]) : null);

  function dispose(g) {
    g.traverse((o) => {
      if (o.geometry && !o.geometry.userData.kit) o.geometry.dispose();
    });
    g.clear();
  }
  const box = (w, h, d, mat, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); world.add(m); return m; };

  // ---------- Construction du décor ----------
  let nRooms = 0, built = -1;
  let heartObj = null, heartCore = null;
  function buildWorld(n) {
    nRooms = n;
    if (built === n && kit) return;
    built = n;
    dispose(world);
    const heartCell = Math.min(n, MAX_ROOMS);
    depthFloors = Math.floor(heartCell / COLS) + 1;
    const rnd = seeded(17);
    const glows = [];
    torchSrc = [];
    // fond : roche sombre derrière tout, ciel au-dessus de la surface
    const back = box(SHAFT_X * 2 + 60, FLOORS * FLOOR_H + 30, 0.2, backMat, 0, -FLOORS * FLOOR_H / 2 - 10, -2.1);
    back.material.map.repeat.set(12, 8);
    const sky = new THREE.Mesh(new THREE.PlaneGeometry(200, 40), new THREE.MeshBasicMaterial({ map: skyTexture(), fog: false }));
    sky.position.set(0, SURFACE_Y + 18, -6);
    world.add(sky);
    // étoiles
    const starsGeo = new THREE.BufferGeometry();
    const sp = [];
    for (let k = 0; k < 140; k++) sp.push((rnd() - 0.5) * 90, SURFACE_Y + 3 + rnd() * 20, -5.8);
    starsGeo.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
    world.add(new THREE.Points(starsGeo, new THREE.PointsMaterial({ color: 0xffffff, size: 0.12 })));
    // surface : herbe et terre, porte du donjon au-dessus du puits de gauche
    box(SHAFT_X * 2 + 60, 0.5, DEPTH + 1, grassMat, 0, SURFACE_Y - 0.25, 0);
    const gate = piece('lair_gate');
    if (gate) { gate.position.set(-SHAFT_X, SURFACE_Y, -1.2); world.add(gate); }
    for (let k = 0; k < 9; k++) {
      const p = piece(rnd() < 0.5 ? 'rubble' : 'bones');
      if (!p) continue;
      p.position.set(-SHAFT_X + 3 + rnd() * 20 * (rnd() < 0.5 ? -1 : 1), SURFACE_Y, -1 + rnd());
      world.add(p);
    }
    // dalles de roche entre les étages (devant : face en coupe plus claire)
    for (let f = -1; f < FLOORS; f++) {
      const top = f < 0 ? SURFACE_Y : -f * FLOOR_H;
      const s = box(SHAFT_X * 2 + 60, FLOOR_H - ROOM_H, DEPTH, rockMat, 0, top - (FLOOR_H - ROOM_H) / 2 - (f < 0 ? 0.5 : 0), 0);
      s.material.map.repeat.set(10, 0.3);
    }
    // cases : salle creusée ou bloc de roche
    for (let i = 0; i < FLOORS * COLS; i++) {
      const c = cellInfo(i);
      const yMid = c.y + ROOM_H / 2;
      if (i > heartCell) {
        const r = box(CELL_W, ROOM_H, DEPTH, rockFaceMat, c.x, yMid, 0);
        r.material.map.repeat.set(1, 0.6);
        continue;
      }
      // sol
      for (let x = -2; x <= 2; x += 2) for (const z of [-0.9, 1.1]) {
        const t = piece(`floor_${Math.floor(rnd() * 3)}`);
        if (t) { t.position.set(c.x + x, c.y, z); t.rotation.y = Math.floor(rnd() * 4) * (Math.PI / 2); world.add(t); }
      }
      // mur du fond
      for (let x = -2; x <= 2; x += 2) {
        const w = piece(`wall_${Math.floor(rnd() * 2)}`);
        if (w) { w.position.set(c.x + x, c.y, -1.75); w.scale.y = ROOM_H / 4; world.add(w); }
      }
      const torch = piece('torch');
      if (torch) {
        const tx = c.x + (i === heartCell ? -2 : 0);
        torch.position.set(tx, c.y + 2.1, -1.45); torch.rotation.y = Math.PI; world.add(torch);
        glows.push({ pos: [tx, c.y + 2.9, -1.09], color: 0xff9944, size: 0.62, kind: 1, phase: i * 2.3 }, { pos: [tx, c.y + 2.88, -1.09], color: 0xff9944, size: 2.6, kind: 0, phase: i * 2.3 });
        for (let k = 0; k < 2; k++) glows.push({ pos: [tx, c.y + 2.98, -1.09], color: 0xff9944, size: 0.05, kind: 2, phase: i * 7 + k * 19 });
        torchSrc.push({ pos: new THREE.Vector3(tx, c.y + 2.75, -0.85), color: new THREE.Color(0xff9944), range: 4.5, intensity: 1.4, phase: i * 2.3, d: 0 });
      }
      // un peu de décor contre le mur
      const props = ['barrel', 'crate', 'bones', 'banner', 'rubble'];
      if (i !== heartCell && rnd() < 0.8) {
        const p = piece(props[Math.floor(rnd() * props.length)]);
        if (p) { p.position.set(c.x + (rnd() < 0.5 ? -2.4 : 2.4), c.y, -1.2); p.rotation.y = rnd() * 0.6 - 0.3; world.add(p); }
      }
      // murs entre les salles (avec porte) et côtés
      for (const side of [-1, 1]) {
        const wx = c.x + side * CELL_W / 2;
        const outer = Math.abs(wx) > CELL_W;
        const lintel = 1.2;
        if (outer) {
          // côté du puits : porte si l'échelle passe par là
          const shaftSide = (c.f % 2 === 0 ? 1 : -1) === side ? 'out' : 'in';
          const linked = (shaftSide === 'in' && (c.f > 0 || side === -1)) || (shaftSide === 'out' && i + (COLS - c.col) <= heartCell && c.col === (side > 0 ? COLS - 1 : 0));
          const open = linked && (c.col === (side > 0 ? COLS - 1 : 0));
          if (open) box(0.6, lintel, DEPTH, rockMat, wx, c.y + ROOM_H - lintel / 2, 0);
          else box(0.6, ROOM_H, DEPTH, rockMat, wx, yMid, 0);
        } else if (side === 1) {
          box(0.6, lintel, DEPTH, rockMat, wx, c.y + ROOM_H - lintel / 2, 0);
        }
      }
    }
    if (glows.length) world.add(buildGlowPoints(glows, glowMat));
    // puits : roche autour, échelles là où les héros descendent
    for (const side of [-1, 1]) {
      const sx = side * SHAFT_X;
      box(40, FLOORS * FLOOR_H + 2, DEPTH, rockMat, side * (SHAFT_X + 0.9 + 20), -FLOORS * FLOOR_H / 2 + FLOOR_H - 1, 0).material.map.repeat.set(4, 2);
      for (let f = -1; f < FLOORS - 1; f++) {
        const goesDown = f === -1 ? side === -1 : (f % 2 === 0 ? 1 : -1) === side;
        const lowerCell = (f + 1) * COLS;
        const used = goesDown && lowerCell <= heartCell;
        const top = f < 0 ? SURFACE_Y : -f * FLOOR_H;
        const bot = -(f + 1) * FLOOR_H;
        if (used) {
          const sh = box(1.6, top - bot - (f < 0 ? 0 : 0), 0.1, shaftMat, sx, (top + bot) / 2, -1.6);
          sh.userData.shaft = true;
          // la dalle est percée : on la redessine de chaque côté du puits
          const lad = piece('lair_ladder');
          if (lad) { lad.position.set(sx, bot, -0.9); lad.scale.y = (top - bot) / 4.5; world.add(lad); }
          // trou dans la dalle (cache noir par-dessus la face avant)
          box(1.4, FLOOR_H - ROOM_H + (f < 0 ? 0.5 : 0) + 0.02, DEPTH + 0.04, shaftMat, sx, top - (FLOOR_H - ROOM_H + (f < 0 ? 0.5 : 0)) / 2, 0);
        }
      }
      // bloc de roche du puits aux étages non reliés
      for (let f = 0; f < FLOORS; f++) {
        const y = -f * FLOOR_H + ROOM_H / 2;
        const linkedAbove = (f === 0 ? side === -1 : ((f - 1) % 2 === 0 ? 1 : -1) === side) && f * COLS <= heartCell;
        const linkedBelow = ((f % 2 === 0 ? 1 : -1) === side) && (f + 1) * COLS <= heartCell;
        if (!linkedAbove && !linkedBelow) box(1.6, ROOM_H, DEPTH, rockFaceMat, sx, y, 0).material.map.repeat.set(0.3, 0.6);
      }
    }
    // le Cœur
    const hc = cellInfo(heartCell);
    heartObj = piece('dm_heart');
    if (heartObj) {
      heartObj.position.set(hc.x + hc.dir * 1.2, hc.y, -0.3);
      heartObj.scale.setScalar(1.1);
      world.add(heartObj);
      heartCore = heartObj.getObjectByName('dm_heart_core');
    }
    for (const dx of [-0.6, 2.3]) { const g = piece('lair_gold'); if (g) { g.position.set(hc.x + hc.dir * dx, hc.y, -1.1); world.add(g); } }
    heartLight.position.set(hc.x + hc.dir * 1.2, hc.y + 2.2, 1.2);
  }
  /** Position du Cœur (pour les effets). */
  const heartPos = () => { const c = cellInfo(Math.min(nRooms, MAX_ROOMS)); return new THREE.Vector3(c.x + c.dir * 1.2, c.y + 1.9, -0.3); };

  // ---------- Cartes posées ----------
  const units = new Map(); // clé `r_s` -> { key, kind, id, star, obj, anim, ... }
  let cards = [];
  function setRooms(rooms) {
    cards = rooms;
    buildWorld(rooms.length);
    syncBoard();
  }
  function makeMonster(id, star) {
    const e = ENEMIES[id] || {};
    const model = kit?.pieces[e.model || `enemy_${id}`];
    const obj = model ? cloneModel(model) : new THREE.Mesh(new THREE.IcosahedronGeometry(0.5, 0), new THREE.MeshStandardMaterial({ color: 0x884444 }));
    if (model && e.look) applyShinyLook(obj, e.look, `enemy_${id}`);
    const scale = Math.min(1.35, (model ? e.scale || 1 : 1)) * 0.95 * (1 + 0.12 * (star - 1));
    obj.scale.multiplyScalar(scale);
    const anim = model ? new Animator(obj) : null;
    return { obj, anim: anim?.rigged ? anim : null, base: scale };
  }
  function syncBoard(force = false) {
    if (!kit) return;
    const seen = new Set();
    cards.forEach((room, ri) => (room.s || []).forEach((c, si) => {
      if (!c) return;
      const k = `${ri}_${si}`;
      seen.add(k);
      const sig = `${c.id}|${c.star}`;
      const old = units.get(k);
      if (old && old.sig === sig && !force) { resetUnit(old); return; }
      if (old) board.remove(old.obj);
      const kind = CARD_KIND(c.id);
      const pos = slotPos(ri, si);
      const dir = cellInfo(ri).dir;
      let u;
      if (kind === 'monster') {
        u = makeMonster(c.id, c.star);
        u.obj.rotation.y = -dir * Math.PI / 2 + dir * 0.35;
      } else {
        const def = kind === 'trap' ? TRAPS[c.id] : OBJECTS[c.id];
        const name = def.model === 'obj_altar' ? 'altar' : def.model === 'obj_chest' ? 'chest_body' : def.model;
        const obj = piece(name) || new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.2, 0.8), new THREE.MeshStandardMaterial({ color: 0x777777 }));
        if (def.model === 'obj_chest') { const lid = piece('chest_lid'); if (lid) obj.add(lid); }
        obj.scale.setScalar((kind === 'trap' ? 0.9 : 0.8) * (1 + 0.1 * (c.star - 1)));
        obj.rotation.y = kind === 'object' ? -dir * 0.4 : 0;
        u = { obj, anim: null, base: obj.scale.x };
      }
      u.obj.position.copy(pos);
      board.add(u.obj);
      Object.assign(u, { key: k, sig, kind, id: c.id, star: c.star, room: ri, slot: si, home: pos.clone(), dir, hp: 1, max: 1, alive: true });
      units.set(k, u);
      resetUnit(u);
    }));
    for (const [k, u] of units) if (!seen.has(k) && !u.heartBoss) { board.remove(u.obj); units.delete(k); }
    syncHeart(force);
  }
  function resetUnit(u) {
    u.alive = true; u.lunge = 0; u.hitT = 0; u.deadT = 0; u.used = false;
    u.obj.position.copy(u.home);
    u.obj.scale.setScalar(u.base);
    u.obj.visible = true;
    if (u.anim) { u.anim.revive(); u.anim.setBase('idle'); }
    const pins = u.obj.getObjectByName('trap_spikes_pins');
    if (pins) pins.position.y = -0.45;
    const boulder = u.obj.getObjectByName('trap_boulder_rock');
    if (boulder) boulder.position.set(0, 0.75, 0);
  }

  // ---------- Héros ----------
  let heroes = []; // { u, obj, anim, alive, p, lunge }
  function setHeroes(list) {
    for (const h of heroes) actors.remove(h.obj);
    heroes = [];
    if (!kit) return;
    list.forEach((hd) => {
      // compagnon d'un héros : petit animal de companions.glb qui suit son maître
      const petDef = hd.pet ? HERO_PETS[hd.classId] : null;
      if (petDef) {
        const pobj = cloneModel(kit.pieces[petDef.model] || kit.pieces.enemy_rat || kit.pieces.hero_guerrier);
        const ps = petDef.power === 'guard' ? 0.8 : 1;
        pobj.scale.setScalar(ps);
        actors.add(pobj);
        const panim = new Animator(pobj);
        panim.setBase('walk');
        heroes.push({ u: hd.u, classId: hd.classId, name: hd.name, pet: true, baseScale: ps, obj: pobj, anim: panim, alive: true, z: [1.15, -0.85, 0.85, -0.55][heroes.length % 4] });
        return;
      }
      const cls = CLASSES[hd.classId];
      const model = kit.pieces[cls?.model || `hero_${hd.classId}`] || kit.pieces.hero_guerrier;
      const obj = cloneModel(model);
      if (cls?.look) applyShinyLook(obj, cls.look, `hero_${hd.classId}`);
      const s = hd.champion ? 1.18 : 0.95;
      obj.scale.setScalar(s);
      actors.add(obj);
      const anim = new Animator(obj);
      anim.setBase('walk');
      heroes.push({ u: hd.u, classId: hd.classId, name: hd.name, champion: hd.champion, baseScale: s, obj, anim, alive: true, z: [0.55, -0.35, 1.0, 0.1, -0.7][heroes.length % 5] });
    });
  }

  // ---------- État de l'assaut (fourni par le contrôleur à chaque pas) ----------
  let state = null; // état de la simulation (dm/engine.js)
  let prevP = -1, curP = -1, alpha = 1;
  function setState(s, a = 1) {
    if (s !== state) { state = s; prevP = curP = s ? s.p : -1; }
    alpha = a;
  }
  function stepped() { prevP = curP; curP = state ? state.p : -1; }

  const at = (obj, y = 1) => obj.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, y, 0));
  const unitObj = (id) => {
    if (id === 'heart') return heartCore || heartObj;
    if (id?.[0] === 'h') return heroes.find((h) => h.u === id);
    if (id?.[0] === 'm') return units.get(id.slice(1));
    return null;
  };
  let shake = 0;
  /** Événements de la simulation -> animations, effets, nombres flottants. */
  function play(events) {
    for (const e of events) {
      if (e.k === 'hit') {
        const a = unitObj(e.a), b = unitObj(e.b);
        if (a?.anim && a.obj && a.u?.[0] === 'h') a.anim.play({ mage: 'cast', clerc: 'pray', voleur: 'stab', necromancien: 'cast' }[a.classId] || 'attack');
        if (a?.u?.[0] === 'h' && a.classId === 'mage' && b?.obj) fx.projectile(at(a.obj, 1.3), at(b.obj, 1), 0x7ab8ff, { duration: 0.3, size: 0.18 });
        if (a?.u?.[0] === 'h' && a.classId === 'necromancien' && b?.obj) fx.projectile(at(a.obj, 1.3), at(b.obj, 1), 0x9a5cff, { duration: 0.35, size: 0.18 });
        if (b === heartCore || b === heartObj) { floatNum(heartPos(), `-${e.n}`, 'heart'); fx.burst(heartPos(), 0xff3050, { count: 10, speed: 2 }); heartHit = 1; continue; }
        if (b?.obj) {
          if (b.anim) b.anim.play('hit');
          b.hitT = 1;
          const col = e.dot === 'burn' ? 0xff8a2a : e.dot === 'poison' ? 0x7ccf5a : 0xd0201a;
          if (!e.dot) fx.slash(at(b.obj, 1), 0xffffff, b.u?.[0] === 'h' ? -1 : 1);
          fx.burst(at(b.obj, 1), col, { count: e.dot ? 6 : 12, speed: 2, size: 0.1 });
          floatNum(at(b.obj, 2), `${e.crit ? '💥' : ''}-${e.n}`, b.u?.[0] === 'h' ? 'hero' : 'foe');
        }
      } else if (e.k === 'atk') {
        const a = unitObj(e.a);
        if (e.a === 'heart') { const b = unitObj(e.b); if (b?.obj) fx.projectile(heartPos(), at(b.obj, 1), 0xff2040, { duration: 0.35, size: 0.3 }); continue; }
        if (a?.anim) a.anim.play('attack');
        if (a) a.lunge = 1;
      } else if (e.k === 'breath') {
        // souffle du dragonnet d'un héros : gerbe de feu vers les monstres
        const a = unitObj(e.a);
        if (a?.obj) { a.anim?.play('attack'); const from = at(a.obj, 0.7); const to = from.clone().add(new THREE.Vector3(pathPoint(a.p ?? 0).dx >= 0 ? 2.2 : -2.2, 0, 0)); fx.projectile(from, to, 0xff7a1a, { duration: 0.35, size: 0.32 }); fx.burst(to, 0xffa030, { count: 18, speed: 2.4 }); }
      } else if (e.k === 'miss') {
        const b = unitObj(e.b);
        if (b?.obj) floatNum(at(b.obj, 2), 'esquive', 'miss');
      } else if (e.k === 'die') {
        const u = unitObj(e.u);
        if (!u) continue;
        u.alive = false;
        if (u.anim) u.anim.die();
        u.deadT = 0;
        fx.burst(at(u.obj, 0.8), u.u?.[0] === 'h' ? 0xffd36b : 0x5a3a7a, { count: 22, speed: 2.5 });
      } else if (e.k === 'rise') {
        const u = unitObj(e.u);
        if (!u) continue;
        u.alive = true; u.deadT = 0; u.obj.scale.setScalar(u.base); u.obj.visible = true;
        u.anim?.revive();
        fx.ring(at(u.obj, 0.05), 0x7cff9a, { radius: 1 });
        floatNum(at(u.obj, 2), 'se relève', 'heal');
      } else if (e.k === 'heal') {
        if (e.b === 'heart') { floatNum(heartPos(), `+${e.n}`, 'heal'); fx.ring(heartPos().setY(heartPos().y - 1.8), 0xff5a8a, { radius: 1.6 }); continue; }
        const b = unitObj(e.b);
        if (b?.obj) { fx.burst(at(b.obj, 0.4), 0x5aff8a, { count: 8, speed: 1, up: 3, gravity: 1.5, life: 0.8, size: 0.12 }); floatNum(at(b.obj, 2.2), `+${e.n}`, 'heal'); }
      } else if (e.k === 'trap') playTrap(e);
      else if (e.k === 'disarm') {
        const u = units.get(`${e.room}_${e.slot}`);
        if (u) { floatNum(at(u.obj, 0.8), 'désamorcé', 'miss'); fx.burst(at(u.obj, 0.3), 0xcccccc, { count: 10 }); u.obj.visible = false; }
      } else if (e.k === 'loot') {
        const u = [...units.values()].find((x) => x.room === e.room && x.id === 'coffre');
        if (u) fx.burst(at(u.obj, 0.8), 0xffd36b, { count: 30, up: 3, life: 1.2 });
      } else if (e.k === 'heartReached') { shake = 0.3; }
      else if (e.k === 'heartTrap') playHeartTrap(e.id);
      else if (e.k === 'end' && !e.dmWin) { fx.burst(heartPos(), 0xff2040, { count: 80, speed: 6, life: 1.5 }); shake = 0.8; if (heartObj) heartObj.visible = false; }
    }
  }
  let heartHit = 0;
  function heroGroup() { return heroes.filter((h) => h.alive); }
  function playTrap(e) {
    const u = units.get(`${e.room}_${e.slot}`);
    if (!u) return;
    const pos = at(u.obj, 0.3);
    const front = heroGroup()[0];
    if (e.id === 'pics') { u.spikeT = 1; fx.burst(pos, 0xaaaaaa, { count: 14 }); }
    else if (e.id === 'flammes') { for (let k = 0; k < 4; k++) setTimeout(() => fx.burst(at(u.obj, 0.3 + k * 0.3), 0xff7a1a, { count: 24, speed: 3, up: 4, gravity: 2, life: 0.8 }), k * 90); }
    else if (e.id === 'rocher') { u.rollT = 1; u.rollFrom = u.obj.position.clone(); u.rollTo = front ? front.obj.position.clone() : u.obj.position.clone(); }
    else if (e.id === 'gaz') { for (let k = 0; k < 3; k++) setTimeout(() => fx.burst(at(u.obj, 0.5), 0x7ccf5a, { count: 30, speed: 1.5, up: 2, gravity: 0.5, life: 1.6, size: 0.3 }), k * 200); }
    else if (e.id === 'filet') { u.netT = 1; heroGroup().forEach((h) => fx.ring(at(h.obj, 0.05), 0xcab27a, { radius: 0.8 })); }
    else if (e.id === 'aiguilles') { if (front) { fx.projectile(pos, at(front.obj, 0.8), 0x7ccf5a, { duration: 0.2, size: 0.12 }); fx.burst(at(front.obj, 0.8), 0x7ccf5a, { count: 16, speed: 1.5 }); } fx.burst(pos, 0x9a9a9a, { count: 10 }); }
    else if (e.id === 'givre') { fx.ring(pos, 0x9ad8ff, { radius: 2.2 }); heroGroup().forEach((h) => fx.burst(at(h.obj, 0.8), 0xcfeeff, { count: 18, speed: 1.5, up: 1, gravity: 0.3, life: 1.2 })); flash.color.set(0x9ad8ff); flash.intensity = 4; flash.position.copy(at(u.obj, 2)); }
    else if (e.id === 'braises') { for (let k = 0; k < 3; k++) setTimeout(() => fx.burst(at(u.obj, 0.3), 0xff6a10, { count: 26, speed: 2.5, up: 5, gravity: 3, life: 0.9 }), k * 110); heroGroup().forEach((h) => fx.burst(at(h.obj, 0.5), 0xff8a2a, { count: 12, up: 3, gravity: 1, life: 0.8 })); }
    else if (e.id === 'glyphe') { fx.ring(pos, 0x9a5cff, { radius: 2 }); fx.burst(pos, 0x4a8cff, { count: 30, up: 4, gravity: 0, life: 1 }); heroGroup().forEach((h) => fx.ring(at(h.obj, 0.05), 0x9a5cff, { radius: 1.2, life: 1.2 })); }
    shake = Math.max(shake, 0.15);
  }

  // ---------- Couche HTML : barres de vie, emplacements, nombres flottants ----------
  let slotsOn = false, selected = null, digInfo = null;
  let floats = [];
  function floatNum(pos, text, kind) {
    const el = document.createElement('div');
    el.className = `lair-float ${kind}`;
    el.textContent = text;
    hud.appendChild(el);
    floats.push({ el, pos: pos.clone(), t: 0 });
  }
  /** Mode construction : pastilles cliquables sur les emplacements et pour creuser. */
  function setBuild({ on, sel = null, dig = null } = {}) {
    slotsOn = !!on; selected = sel; digInfo = dig;
    renderHud();
  }
  function renderHud() {
    floats.forEach((f) => f.el.remove());
    floats = [];
    let html = '';
    if (slotsOn) {
      cards.forEach((room, ri) => (room.s || []).forEach((c, si) => {
        const k = `${ri}_${si}`;
        const isSel = selected && selected.room === ri && selected.slot === si;
        html += `<button class="lair-slot ${c ? 'full' : 'empty'} ${isSel ? 'sel' : ''}" data-act="slot" data-room="${ri}" data-slot="${si}" data-k="${k}">${c ? `<span class="st">${'★'.repeat(c.star)}</span>` : '+'}</button>`;
      }));
      if (digInfo) html += `<button class="lair-dig" data-act="dig" data-k="dig">⛏️ Creuser<br><b>💰 ${digInfo.cost}</b></button>`;
      html += '<div class="lair-bar heart" data-k="heartbar"></div>';
    } else if (state) {
      for (const h of state.heroes) html += `<div class="lair-bar hero ${h.champion ? 'champ' : ''} ${h.pet ? 'pet' : ''}" data-k="${h.u}"><span>${h.pet ? HERO_PETS[h.classId]?.icon || '🐾' : h.name}</span><em></em><i></i></div>`;
      for (const m of state.monsters) html += `<div class="lair-bar foe" data-k="${m.u}"><i></i></div>`;
      html += '<div class="lair-bar heart" data-k="heartbar"><i></i></div>';
    }
    hud.innerHTML = html;
    hudEls = [...hud.querySelectorAll('[data-k]')];
    placeHud();
  }
  let hudEls = [];
  const v3 = new THREE.Vector3();
  function project(v) {
    v3.copy(v).project(camera);
    return [(v3.x * 0.5 + 0.5) * view.w, (-v3.y * 0.5 + 0.5) * view.h, v3.z < 1];
  }
  function placeHud() {
    for (const el of hudEls) {
      const k = el.dataset.k;
      let pos = null, frac = null;
      if (k === 'heartbar') {
        pos = heartPos().add(new THREE.Vector3(0, 1.4, 0));
        const hp = state ? state.heart.hp : heartInfo.hp, max = state ? state.heart.max : heartInfo.max;
        frac = hp / max;
        el.innerHTML = `<b>❤️ ${Math.max(0, Math.ceil(hp))}/${max}</b><i style="width:${Math.max(0, 100 * frac)}%"></i>`;
      } else if (k === 'dig') {
        // sur le bloc de roche qui suit le Cœur : creuser ajoute une salle et repousse le Cœur d'une case
        const c = cellInfo(nRooms + 1);
        pos = new THREE.Vector3(c.x, c.y + 1.8, 1.8);
      } else if (k[0] === 'h') {
        const h = heroes.find((x) => x.u === k);
        const sh = state?.heroes.find((x) => x.u === k);
        if (!h || !sh) continue;
        pos = at(h.obj, h.pet ? 1.35 : h.champion ? 2.6 : 2.25);
        el.classList.toggle('dead', !sh.alive);
        el.querySelector('i').style.width = `${(100 * sh.hp) / sh.max}%`;
        const stx = (sh.burn > 0 ? '🔥' : '') + (sh.poison > 0 ? '☠️' : '') + (sh.frost > 0 ? '❄️' : '') + (sh.stun > 0 ? '💫' : '');
        const em = el.querySelector('em');
        if (em && em.textContent !== stx) em.textContent = stx;
      } else if (k[0] === 'm') {
        const u = units.get(k.slice(1));
        const sm = state?.monsters.find((x) => x.u === k);
        if (!u || !sm) continue;
        pos = at(u.obj, 2.0 * Math.min(1.4, u.base / 0.95));
        el.classList.toggle('dead', !sm.alive);
        el.querySelector('i').style.width = `${(100 * sm.hp) / sm.max}%`;
      } else {
        const [ri, si] = k.split('_').map(Number);
        pos = slotPos(ri, si).add(new THREE.Vector3(0, cards[ri]?.s[si] ? -0.35 : 0.5, 1.2));
        // au doigt : pastilles plus grandes, donc écartées dans la salle et celle du milieu surélevée (sinon elles se chevauchent)
        if (isTouch) { const c = cellInfo(ri); pos.x = c.x + c.dir * (-1.6 + si * 2.0); if (si === 1) pos.y += 0.8; }
      }
      const [x, y, vis] = project(pos);
      el.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%)`;
      el.style.visibility = vis ? '' : 'hidden';
    }
    for (const f of floats) {
      const [x, y] = project(f.pos);
      f.el.style.transform = `translate(${x}px, ${y - f.t * 40}px) translate(-50%, -50%)`;
      f.el.style.opacity = String(Math.max(0, 1 - Math.max(0, f.t - 0.6) * 2.5));
    }
  }
  let heartInfo = { hp: 1, max: 1 };
  // ---------- Salle du Cœur : boss éclos, œufs en incubation, pièges permanents ----------
  let heartRoom = { bosses: [], eggs: [], traps: [] }, heartSig = '';
  const heartDeco = new THREE.Group();
  board.add(heartDeco);
  const HEART_TRAP_MODEL = { hr_pics: 'trap_spikes', hr_venin: 'trap_needles', hr_givre: 'trap_frost', hr_feu: 'trap_embers' };
  const EGG_MODEL = { egg_araignee: 'egg_spider', egg_behemoth: 'egg_behemoth', egg_wyrm: 'egg_wyrm' };
  const BOSS_SCALE = { reine_araignee: 1.9, behemoth: 1.6, wyrm: 1.35 };
  // Emplacements (x vers le Cœur, z) : le plus grand boss au fond, les autres devant, côte à côte, sans se masquer.
  const BOSS_SIZE = { wyrm: 3, behemoth: 2, reine_araignee: 1 };
  const BOSS_SPOT = [[-0.8, -1.0], [0.3, 0.55], [-2.45, 0.5]];
  const EGG_SPOT = [[2.45, 0.9], [2.55, -0.85], [-2.3, -1.2]];
  let eggs = [];
  function setHeart(h, room) {
    heartInfo = { hp: h.hp, max: h.max };
    if (heartObj) heartObj.visible = h.hp > 0;
    if (room) { heartRoom = room; syncHeart(); }
  }
  function syncHeart(force = false) {
    if (!kit || !nRooms) return;
    const sig = JSON.stringify([nRooms, heartRoom.bosses, heartRoom.eggs, heartRoom.traps]);
    if (sig === heartSig && !force) return;
    heartSig = sig;
    for (const [k, u] of units) if (u.heartBoss) { board.remove(u.obj); units.delete(k); }
    heartDeco.clear();
    eggs = [];
    const c = cellInfo(Math.min(nRooms, MAX_ROOMS));
    const bosses = (heartRoom.bosses || []).slice(0, 3);
    const rank = bosses.map((_, k) => k).sort((a, b) => (BOSS_SIZE[bosses[b]] || 0) - (BOSS_SIZE[bosses[a]] || 0) || a - b);
    bosses.forEach((id, k) => {
      const u = makeMonster(id, 1);
      u.base = (BOSS_SCALE[id] || 1.5) * 0.95;
      const spot = BOSS_SPOT[rank.indexOf(k)];
      const pos = new THREE.Vector3(c.x + c.dir * spot[0], c.y, spot[1]);
      u.obj.rotation.y = -c.dir * Math.PI / 2 + c.dir * 0.35;
      u.obj.position.copy(pos);
      board.add(u.obj);
      const key = `${nRooms}_${k}`;
      Object.assign(u, { key, sig: 'boss', kind: 'monster', id, star: 1, room: nRooms, slot: k, home: pos.clone(), dir: c.dir, hp: 1, max: 1, alive: true, heartBoss: true });
      units.set(key, u);
      resetUnit(u);
    });
    (heartRoom.eggs || []).slice(0, 3).forEach((id, k) => {
      const name = EGG_MODEL[id] || id;
      const o = piece(name);
      if (!o) return;
      o.position.set(c.x + c.dir * EGG_SPOT[k][0], c.y, EGG_SPOT[k][1]);
      o.scale.setScalar(0.75);
      o.rotation.y = k * 1.3;
      heartDeco.add(o);
      eggs.push({ shell: o.getObjectByName(`${name}_shell`), ph: k * 1.7 });
    });
    (heartRoom.traps || []).forEach((id, k) => {
      const o = piece(HEART_TRAP_MODEL[id]);
      if (!o) return;
      o.position.set(c.x + c.dir * (-2.25 + k * 0.85), c.y, 1.15);
      o.scale.setScalar(0.5);
      heartDeco.add(o);
    });
  }
  function playHeartTrap(id) {
    const col = { hr_pics: 0xbbbbbb, hr_venin: 0x7ccf5a, hr_givre: 0x9ad8ff, hr_feu: 0xff7a1a }[id] || 0xffffff;
    for (const h of heroGroup()) {
      fx.burst(at(h.obj, 0.3), col, { count: 18, speed: 2.5, up: 3, gravity: 2, life: 0.9 });
      fx.ring(at(h.obj, 0.05), col, { radius: 1 });
    }
    shake = Math.max(shake, 0.35);
  }

  // ---------- Début / fin d'assaut ----------
  function startAssault(s) {
    slotsOn = false; digInfo = null;
    syncBoard();
    for (const u of units.values()) resetUnit(u);
    if (heartObj) heartObj.visible = true;
    setState(s);
    setHeroes(s.heroes);
    renderHud();
  }
  function endAssault() {
    state = null;
    setHeroes([]);
    renderHud();
  }

  // ---------- Boucle ----------
  const clock = new THREE.Clock();
  let running = true, frameCb = null;
  const FRAME_MS = 1000 / 40;
  let last = 0;
  function tick(now) {
    if (!running) return;
    requestAnimationFrame(tick);
    if (now - last < FRAME_MS - 2) return;
    last = now;
    const dt = Math.min(clock.getDelta(), 0.05);
    const t = clock.elapsedTime;
    frameCb?.(dt);
    // héros le long du chemin
    if (state) {
      const p = prevP + (curP - prevP) * alpha;
      state.heroes.forEach((sh, i) => {
        const h = heroes[i];
        if (!h) return;
        if (sh.alive) h.p = p - i * 0.07;
        const pt = pathPoint(h.p ?? -1);
        h.obj.position.x = pt.x - (h.lunge || 0) * 0 + (h.hitT || 0) * -0.15 * pt.dx;
        h.obj.position.y = pt.y;
        h.obj.position.z = pt.climb ? -0.7 : h.z;
        const walking = sh.alive && (state.mode === 'walk' && !state.wait) && !sh.stun;
        h.anim.setBase(walking ? 'walk' : 'idle');
        if (sh.alive) h.obj.rotation.y = pt.climb ? Math.PI : (pt.dx >= 0 ? Math.PI / 2 - 0.3 : -Math.PI / 2 + 0.3);
        h.anim.update(dt);
        h.hitT = Math.max(0, (h.hitT || 0) - dt * 4);
        if (!sh.alive) { h.deadT = (h.deadT || 0) + dt; if (h.deadT > 2.2) h.obj.scale.setScalar(Math.max(0.001, (h.baseScale || 0.95) * (1 - (h.deadT - 2.2) * 1.2))); }
      });
      // la caméra suit les héros (sauf si le joueur vient de déplacer la vue)
      const lead = heroes.find((h, i) => state.heroes[i]?.alive) || heroes[0];
      if (lead && performance.now() - userPanAt > 2500) {
        const lp = lead.obj.position;
        lookAt(lp.x * 0.35, lp.y + 1.6, Math.min(view.tdist, fitDist() * 0.62));
      }
      if (lead) focusLight.position.set(lead.obj.position.x + 1.5, lead.obj.position.y + 2.6, 2.4);
    }
    // monstres, pièges
    for (const u of units.values()) {
      u.anim?.update(dt);
      if (u.kind === 'monster') {
        if (u.lunge) { u.lunge = Math.max(0, u.lunge - dt * 2.5); u.obj.position.x = u.home.x - u.dir * Math.sin(u.lunge * Math.PI) * 0.7; }
        if (u.hitT) { u.hitT = Math.max(0, u.hitT - dt * 4); u.obj.position.x = u.home.x + u.dir * u.hitT * 0.2; }
        if (!u.alive) {
          u.deadT = (u.deadT || 0) + dt;
          if (!u.anim) u.obj.rotation.z = THREE.MathUtils.lerp(u.obj.rotation.z, Math.PI / 2, dt * 5);
          if (u.deadT > 1.6) u.obj.scale.setScalar(Math.max(0.001, u.base * (1 - (u.deadT - 1.6) * 1.4)));
        }
      } else if (u.spikeT !== undefined && u.spikeT > 0) {
        u.spikeT = Math.max(0, u.spikeT - dt * 0.8);
        const pins = u.obj.getObjectByName('trap_spikes_pins');
        if (pins) pins.position.y = u.spikeT > 0.7 ? -0.45 + (1 - u.spikeT) * 1.5 : u.spikeT > 0.2 ? 0 : -0.45 * (1 - u.spikeT * 5);
      } else if (u.rollT > 0) {
        u.rollT = Math.max(0, u.rollT - dt * 1.4);
        const rock = u.obj.getObjectByName('trap_boulder_rock');
        if (rock) { const k = 1 - u.rollT; rock.position.x = (u.rollTo.x - u.rollFrom.x) * k / u.base; rock.rotation.z -= dt * 8 * Math.sign(u.rollFrom.x - u.rollTo.x || 1); if (u.rollT === 0) u.obj.visible = false; }
      } else if (u.netT > 0) u.netT = Math.max(0, u.netT - dt);
      if (u.id === 'brasero') u.obj.children.forEach((c) => { if (c.name === 'obj_brazier_coals') c.scale.y = 0.35 * (1 + Math.sin(t * 7) * 0.08); });
    }
    for (const e of eggs) if (e.shell) { const w = Math.max(0, Math.sin(t * 0.8 + e.ph)) ** 10; e.shell.rotation.z = Math.sin(t * 22) * 0.1 * w; }
    // Cœur qui bat
    if (heartCore) {
      const beat = 1 + Math.max(0, Math.sin(t * 3.2)) ** 6 * 0.12 + heartHit * 0.15;
      heartCore.scale.setScalar(beat);
      heartCore.rotation.z = t * 0.6;
      heartCore.position.y = 1.8 + Math.sin(t * 1.3) * 0.06;
    }
    heartHit = Math.max(0, heartHit - dt * 3);
    heartLight.intensity = 16 + Math.sin(t * 3.2) * 4 + heartHit * 20;
    flash.intensity *= 0.9;
    // caméra
    const k = Math.min(1, dt * 3.5);
    view.x += (view.tx - view.x) * k; view.y += (view.ty - view.y) * k; view.dist += (view.tdist - view.dist) * k;
    camera.position.set(view.x, view.y + 1.2, view.dist);
    if (shake > 0) { camera.position.x += (Math.random() - 0.5) * shake; camera.position.y += (Math.random() - 0.5) * shake * 0.6; shake = Math.max(0, shake - dt * 1.6); }
    camera.lookAt(view.x, view.y, 0);
    fx.update(dt);
    glowMat.uniforms.uTime.value = t;
    torchFocus.set(view.x, view.y, 0);
    for (const s of torchSrc) s.d = s.pos.distanceToSquared(torchFocus);
    torchSrc.sort((a, b) => a.d - b.d);
    torchFx.set(torchSrc, t);
    for (const f of floats) f.t += dt;
    floats = floats.filter((f) => { if (f.t > 1.1) { f.el.remove(); return false; } return true; });
    renderer.render(scene, camera);
    torchFx.off();
    placeHud();
  }
  requestAnimationFrame(tick);

  return {
    ready,
    setRooms, setHeart, setBuild, startAssault, endAssault, setState, stepped, play,
    onFrame(cb) { frameCb = cb; },
    setInsets(top, bottom) { insetTop = top; insetBottom = bottom; resize(); },
    /** Vue d'ensemble (construction) : toute la largeur, centrée sur un étage. */
    overview(floor = 0, floors = 2) {
      // cadre « floors » étages à partir de « floor » dans la zone visible (entre les panneaux)
      const top = floor < 0 ? SURFACE_Y + 3 : -floor * FLOOR_H + ROOM_H + 0.4;
      const bottom = -(Math.max(floor, 0) + floors - 1) * FLOOR_H - 0.4;
      const needH = (top - bottom) / Math.max(0.3, view.visibleFrac || 1);
      const d = Math.max(fitDist(), needH / 2 / Math.tan((camera.fov * Math.PI) / 360));
      view.tdist = d;
      lookAt(0, (top + bottom) / 2 - 1.2);
      view.x = view.tx; view.y = view.ty; view.dist = view.tdist;
    },
    focusRoom(i) { const c = cellInfo(i); lookAt(c.x * 0.5, c.y + 1.8, Math.min(view.tdist, fitDist())); },
    hud,
    setPaused(p) { if (p === !running) return; running = !p; if (running) { clock.getDelta(); requestAnimationFrame(tick); } },
    dispose() { running = false; ro.disconnect(); renderer.dispose(); canvas.remove(); hud.remove(); },
  };
}

export { SLOTS };
