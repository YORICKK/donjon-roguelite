// Vérifie les GLB de la refonte Mage : chargement par GLTFLoader (three) et noms attendus.
// Usage : node blender/scripts/check_models.mjs   (depuis la racine du dépôt)
// @gltf-transform est utilisé s'il est installé ; sinon on lit le chunk JSON du GLB.
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const dir = path.resolve(process.argv[2] || 'public/models');
const pad = (n) => String(n).padStart(2, '0');
const SPELLS = ['etincelle', 'feu', 'boule_feu', 'meteore', 'apocalypse', 'givre', 'blizzard', 'gel',
  'eclair', 'chaine', 'tempete', 'projectile', 'nova', 'trou_noir', 'bouclier'].map((s) => `spell_${s}`);

const SKINS = ['braise', 'givre', 'orage', 'arcane', 'ombre', 'dore'];
const MAGES = ['hero_mage', ...SKINS.map((s) => `hero_mage_${s}`)];
const LIMBS = ['hips', 'torso', 'head', 'arm_L', 'forearm_L', 'hand_L', 'arm_R', 'forearm_R', 'hand_R'];
const CASTS = ['cast_feu', 'cast_givre', 'cast_foudre', 'cast_arcane'];

const EXPECT = {
  'wheel.glb': {
    objects: ['rot', 'pointer', 'rim', 'hub',
      ...Array.from({ length: 12 }, (_, i) => `seg_${pad(i)}`),
      ...Array.from({ length: 16 }, (_, i) => `bulb_${pad(i)}`)],
    materials: Array.from({ length: 12 }, (_, i) => `seg_mat_${pad(i)}`),
    actions: ['pointer_tick'],
    children: { rot: [...Array.from({ length: 12 }, (_, i) => `seg_${pad(i)}`), 'hub', ...Array.from({ length: 16 }, (_, i) => `bulb_${pad(i)}`)] },
  },
  'spells.glb': { objects: SPELLS, actions: SPELLS },
  'heroes.glb': {
    objects: ['hero_mage', 'hero_guerrier', 'hero_voleur', 'hero_clerc',
      ...MAGES.flatMap((m) => [m, ...LIMBS.map((l) => `${m}__${l}`)])],
    actions: CASTS,
    // chaque action de lancer doit animer chaque mage (base et skins)
    animates: Object.fromEntries(CASTS.map((c) => [c, MAGES.map((m) => `${m}__arm_R`)])),
  },
};

function readJsonChunk(buf) {
  if (buf.readUInt32LE(0) !== 0x46546c67) throw new Error('pas un GLB');
  return JSON.parse(buf.subarray(20, 20 + buf.readUInt32LE(12)).toString('utf8'));
}

let NodeIO = null;
try { ({ NodeIO } = await import('@gltf-transform/core')); } catch { /* facultatif */ }

let failed = 0;
for (const [file, exp] of Object.entries(EXPECT)) {
  const buf = fs.readFileSync(path.join(dir, file));
  const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  const gltf = await new GLTFLoader().parseAsync(ab, '');
  const names = new Set();
  gltf.scene.traverse((o) => names.add(o.name));
  const mats = new Set();
  gltf.scene.traverse((o) => { if (o.isMesh) mats.add(o.material.name); });
  const clips = gltf.animations.map((c) => `${c.name} (${c.duration.toFixed(2)} s)`);
  const json = readJsonChunk(buf);
  let viaTransform = '';
  if (NodeIO) {
    const doc = await new NodeIO().readBinary(new Uint8Array(buf));
    viaTransform = ` | gltf-transform : ${doc.getRoot().listNodes().length} nœuds, ${doc.getRoot().listAnimations().length} animations`;
  }
  const missing = [
    ...exp.objects.filter((n) => !names.has(n)).map((n) => `objet ${n}`),
    ...(exp.materials || []).filter((n) => !mats.has(n)).map((n) => `matériau ${n}`),
    ...exp.actions.filter((n) => !gltf.animations.some((c) => c.name === n)).map((n) => `action ${n}`),
  ];
  for (const [parent, kids] of Object.entries(exp.children || {})) {
    const p = gltf.scene.getObjectByName(parent);
    for (const k of kids) if (gltf.scene.getObjectByName(k)?.parent !== p) missing.push(`${k} enfant de ${parent}`);
  }
  for (const [clipName, nodes] of Object.entries(exp.animates || {})) {
    const clip = gltf.animations.find((c) => c.name === clipName);
    for (const n of nodes) if (!clip?.tracks.some((t) => t.name.startsWith(`${n}.`))) missing.push(`${clipName} n'anime pas ${n}`);
  }
  // Chaque clip doit pouvoir se lier à ses nœuds
  const mixer = new THREE.AnimationMixer(gltf.scene);
  for (const clip of gltf.animations) {
    for (const t of clip.tracks) {
      const nodeName = t.name.split('.')[0];
      if (!gltf.scene.getObjectByName(nodeName)) missing.push(`piste ${t.name} sans nœud`);
    }
    mixer.clipAction(clip).play();
  }
  mixer.update(0.5);
  console.log(`\n${file} : ${json.nodes.length} nœuds, ${(buf.length / 1024).toFixed(0)} Ko${viaTransform}`);
  console.log('  objets racines :', gltf.scene.children.map((o) => o.name).join(', '));
  console.log('  actions :', clips.join(', '));
  if (missing.length) { failed++; console.log('  MANQUANT :', missing.join(', ')); } else console.log('  OK : tous les noms attendus sont présents');
}
process.exit(failed ? 1 : 0);
