// Rendu des vignettes du mode Maître du donjon (chargé dans le navigateur par tools/thumbs.mjs via Vite).
// Chaque sujet = un ou plusieurs modèles Blender du jeu, rendus avec le moteur du jeu sur fond transparent.
import * as THREE from 'three';
import { loadKit, cloneModel, applyShinyLook } from '../src/scene/kit.js';
import { ENEMIES } from '../src/data/events.js';

const SIZE = 192;

export async function renderThumbs(subjects) {
  const [kit, lair, spells] = await Promise.all([loadKit(), loadKit(['lair.glb']), loadKit(['spells.glb'])]);
  Object.assign(kit.pieces, lair.pieces, spells.pieces);
  Object.assign(kit.animations, spells.animations);

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(2);
  renderer.setSize(SIZE, SIZE);
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  const camera = new THREE.PerspectiveCamera(30, 1, 0.05, 100);

  const out = {};
  for (const [key, s] of Object.entries(subjects)) {
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xfff4e0, 0x3a3048, 1.6));
    const key1 = new THREE.DirectionalLight(0xffe6c0, 2.6);
    key1.position.set(2.5, 4, 4);
    scene.add(key1);
    const rim = new THREE.DirectionalLight(0x9fc4ff, 2.2);
    rim.position.set(-3, 2.5, -3);
    scene.add(rim);

    const group = new THREE.Group();
    let ok = false;
    for (const part of s.parts) {
      const src = kit.pieces[part.name];
      if (!src) { console.warn('pièce absente', part.name); continue; }
      const obj = cloneModel(src);
      if (part.look) applyShinyLook(obj, part.look, part.name);
      if (part.tint) {
        const t = new THREE.Color(part.tint);
        obj.traverse((o) => {
          if (!o.isMesh) return;
          o.material = o.material.clone();
          o.material.color.lerp(t, 0.55).multiply(t).multiplyScalar(1.6);
          o.material.emissive = t.clone().multiplyScalar(0.25);
        });
      }
      if (part.clip && kit.animations[part.clip]) {
        const mixer = new THREE.AnimationMixer(obj);
        const a = mixer.clipAction(kit.animations[part.clip]);
        a.play();
        mixer.update(kit.animations[part.clip].duration * (part.t ?? 0.5));
      }
      if (part.pos) obj.position.fromArray(part.pos);
      if (part.rot) obj.rotation.set(...part.rot);
      if (part.scale) obj.scale.multiplyScalar(part.scale);
      group.add(obj);
      ok = true;
    }
    if (!ok) continue;
    group.rotation.y = s.yaw ?? -0.55;
    scene.add(group);
    group.updateMatrixWorld(true);

    // Cadrage automatique sur la boîte englobante (vue légèrement plongeante)
    const box = new THREE.Box3().setFromObject(group, true);
    const c = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    const width = Math.max(size.x, size.z);
    let r = Math.max(width, size.y) * 0.5;
    // Personnages élancés : cadrage en buste pour rester lisibles sur une petite carte
    if (s.portrait) {
      r = size.y * 0.27;
      c.y = box.max.y - r * 1.05;
    } else if (s.bust !== false && size.y > 1.5 * width) {
      r = Math.max(width * 0.62, size.y * 0.3);
      c.y = box.max.y - r * 0.92;
    }
    r *= s.zoom ?? 1;
    const dist = (r / Math.tan(THREE.MathUtils.degToRad(15))) * 1.08;
    const pitch = s.pitch ?? 0.28;
    camera.position.set(c.x, c.y + Math.sin(pitch) * dist, c.z + Math.cos(pitch) * dist);
    camera.lookAt(c);
    renderer.setSize(s.size || SIZE, s.size || SIZE);
    renderer.render(scene, camera);
    out[key] = renderer.domElement.toDataURL(s.png ? 'image/png' : 'image/webp', 0.9);
  }
  return out;
}

/** Sujets : monstres, pièges, objets, sorts, améliorations, difficultés. */
export function subjects() {
  const S = {};
  const enemy = (id) => {
    const e = ENEMIES[id] || {};
    return { name: e.model || `enemy_${id}`, look: e.look };
  };
  for (const id of ['rat_geant', 'gobelin', 'squelette', 'spectre', 'ogre', 'salamandre', 'chevalier_vide', 'meduse', 'gardien_cristal', 'demon_lave', 'horreur_astrale', 'araignee', 'mimique', 'myconide', 'gargouille', 'diablotin', 'oeil_neant', 'reine_araignee', 'behemoth', 'wyrm']) {
    S[id] = { parts: [enemy(id)], zoom: id === 'chevalier_vide' ? 0.8 : id === 'oeil_neant' ? 0.85 : 1 };
  }
  const traps = { pics: ['trap_spikes'], filet: ['trap_net'], flammes: ['trap_flame'], rocher: ['trap_boulder'], gaz: ['trap_gas'], glyphe: ['trap_glyph'], aiguilles: ['trap_needles'], givre: ['trap_frost'], braises: ['trap_embers'] };
  for (const [id, names] of Object.entries(traps)) S[id] = { parts: names.map((name) => ({ name })), pitch: 0.55 };
  S.brasero = { parts: [{ name: 'obj_brazier' }] };
  S.autel = { parts: [{ name: 'altar' }] };
  S.coffre = { parts: [{ name: 'chest_body' }, { name: 'chest_lid', pos: [0, 0.5, -0.3], rot: [-0.7, 0, 0] }] };
  S.heart = { parts: [{ name: 'dm_heart' }] };
  S.gold = { parts: [{ name: 'lair_gold' }], pitch: 0.5 };
  S.ladder = { parts: [{ name: 'lair_ladder' }] };
  S.gate = { parts: [{ name: 'lair_gate' }] };
  // œufs de boss (nids de la salle du Cœur)
  S.egg_araignee = { parts: [{ name: 'egg_spider' }], pitch: 0.3 };
  S.egg_behemoth = { parts: [{ name: 'egg_behemoth' }], pitch: 0.3 };
  S.egg_wyrm = { parts: [{ name: 'egg_wyrm' }], pitch: 0.3 };
  const tint = (name, color, extra = {}) => ({ name, tint: color, ...extra });
  // Sorts du Maître du donjon
  S.sp_eboulement = { parts: [{ name: 'trap_boulder', scale: 0.8 }, { name: 'rubble', pos: [0.3, 0, 0.2] }, { name: 'rubble', pos: [-0.4, 0, -0.1], rot: [0, 2, 0] }], pitch: 0.35 };
  S.sp_terreur = { parts: [tint('enemy_spectre', 0x9a6cff)] };
  S.sp_reveil = { parts: [tint('enemy_squelette', 0x8dff9a)] };
  S.sp_chaines = { parts: [tint('trap_net', 0xb07cff)], pitch: 0.45 };
  S.sp_frenesie = { parts: [tint('enemy_gobelin', 0xff6a50)] };
  S.sp_drain = { parts: [tint('dm_heart', 0xc070ff)] };
  // Portrait du mage (menus, salon, combat) : même cadrage que les autres portraits de public/portraits
  S.portrait_mage = { parts: [{ name: 'hero_mage' }], portrait: true, yaw: -0.3, pitch: 0.08, size: 256, png: true };
  return S;
}
