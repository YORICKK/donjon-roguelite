// Banc d'essai du décor du donjon (chargé dans le navigateur par tools/scenery.mjs via Vite).
// Construit le vrai donjon du jeu pour un biome donné, avec un groupe de héros, puis renvoie les statistiques de rendu.
import { createDungeonScene } from '../src/scene/dungeon.js';
import { LEVELS } from '../src/data/levels.js';

let scene = null;

export async function show(levelId, room = 0) {
  const canvas = document.querySelector('canvas');
  if (!scene) scene = createDungeonScene(canvas);
  const level = LEVELS.find((l) => l.id === levelId);
  const types = [
    { type: 'combat', enemyId: level.enemies[0], shape: { w: 11, d: 10, pillars: 2, torches: 4 } },
    { type: 'chest', shape: { w: 10, d: 9, pillars: 4, torches: 3 } },
    { type: 'rest', shape: { w: 12, d: 11, pillars: 0, torches: 2 } },
  ];
  scene.build(types, level);
  scene.setParty([
    { uid: 'a', classId: 'guerrier', alive: true },
    { uid: 'b', classId: 'mage', alive: true },
    { uid: 'c', classId: 'clerc', alive: true },
  ]);
  scene.jumpTo(room);
  // attend le chargement du kit (le donjon est reconstruit quand il arrive)
  for (let k = 0; k < 100 && !scene.three.getObjectByProperty('isInstancedMesh', true); k++) await new Promise((r) => setTimeout(r, 100));
  scene.jumpTo(room);
  await new Promise((r) => setTimeout(r, 1500));
  return scene.stats();
}

/** Triangles par maillage visible (pour savoir où passe le budget). */
export function breakdown() {
  const rows = [];
  scene.three.traverseVisible((o) => {
    if (!o.isMesh || !o.geometry?.attributes.position) return;
    const g = o.geometry;
    const tris = (g.index ? g.index.count : g.attributes.position.count) / 3;
    const n = o.isInstancedMesh ? o.count : 1;
    let name = o.isInstancedMesh ? `inst:${o.material.name}:${tris}` : (o.name || o.parent?.name || '?');
    if (!o.isInstancedMesh) for (let p = o; p && p.parent; p = p.parent) if (p.name && !/^(Scene|)$/.test(p.name)) { name = p.name; }
    rows.push([name, Math.round(tris * n), n]);
  });
  const agg = {};
  for (const [k, t, n] of rows) { agg[k] = agg[k] || [0, 0]; agg[k][0] += t; agg[k][1] += 1; }
  return Object.entries(agg).sort((a, b) => b[1][0] - a[1][0]).slice(0, 25);
}

/** Repaire du Maître du donjon (vue d'ensemble de 5 salles). */
export async function showLair() {
  const { createLair } = await import('../src/scene/lair.js');
  document.body.innerHTML = '<div id="stage" style="position:fixed;inset:0"></div>';
  const lair = createLair(document.getElementById('stage'));
  await lair.ready;
  lair.setHeart({ hp: 20, max: 20 }, 3);
  lair.setRooms([[], [], [], [], []]);
  lair.overview(0, 2);
  await new Promise((r) => setTimeout(r, 1500));
}
