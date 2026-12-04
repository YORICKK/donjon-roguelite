// Roue de combat en 3D (public/models/wheel.glb, faite dans Blender).
// La roue est dans le plan XY et regarde vers +Z ; l'objet vide `rot` tourne autour de Z.
// Case 0 en haut, puis sens horaire vu de face : amener la case i sous l'aiguille = rotation.z = i × 30°.
// Chaque héros a sa roue (cases aux couleurs de sa tenue, icône du sort sur chaque case) ; elle apparaît
// entre les combattants, tourne au rythme des lancers, puis se retire avant les animations de combat.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { TILES, tileColor } from '../data/wheel.js';

let template = null;
let loading = null;
function loadTemplate() {
  loading ||= new GLTFLoader().loadAsync(`${import.meta.env.BASE_URL}models/wheel.glb`)
    .then((g) => { template = g.scene; return template; })
    .catch(() => null);
  return loading;
}
loadTemplate();

const iconCache = new Map();
/** Pastille ronde : icône du sort sur la couleur de son école. */
function iconTexture(tileId) {
  if (iconCache.has(tileId)) return iconCache.get(tileId);
  const t = TILES[tileId] || TILES.t_rate;
  const c = document.createElement('canvas');
  c.width = c.height = 96;
  const g = c.getContext('2d');
  const miss = t.kind === 'miss';
  g.beginPath(); g.arc(48, 48, 44, 0, Math.PI * 2);
  g.fillStyle = miss ? 'rgba(20,20,24,0.75)' : tileColor(tileId);
  g.fill();
  g.lineWidth = 5; g.strokeStyle = 'rgba(255,240,200,0.9)'; g.stroke();
  g.font = '54px "Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(t.icon, 48, 52);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  iconCache.set(tileId, tex);
  return tex;
}

const easeOut = (x) => 1 - (1 - x) ** 4;

export class Wheels3D {
  constructor(scene) {
    this.scene = scene;
    this.items = new Map(); // uid -> { obj, rot, pointer, from, to, t, dur, scale, state }
  }

  get ready() { return !!template; }

  /** Affiche une roue par héros. list : [{ uid, wheel: [12 ids], skin: palette (data/skins.js) | null }]. */
  show(list) {
    this.clear();
    if (!template || !list.length) return false;
    const n = list.length;
    const scale = n === 1 ? 0.95 : Math.min(0.85, 2.5 / n);
    list.forEach((w, i) => {
      const obj = template.clone(true);
      const rot = obj.getObjectByName('rot');
      const pointer = obj.getObjectByName('pointer');
      const P = w.skin;
      obj.traverse((o) => {
        if (!o.isMesh) return;
        o.material = o.material.clone();
        const name = o.material.name || '';
        const seg = /^seg_mat_(\d+)/.exec(name);
        if (seg) {
          const k = Number(seg[1]);
          const id = w.wheel[k] || 't_rate';
          const miss = TILES[id]?.kind === 'miss';
          o.material.color.set(miss ? '#1c1c20' : P?.seg ? P.seg[k % 2] : tileColor(id));
        } else if (name === 'wheel_gold' && P?.rim) o.material.color.set(P.rim[1]);
        else if (name === 'bulb_mat' && P?.bulb) { o.material.color.set(P.bulb); if (o.material.emissive) o.material.emissive.set(P.bulb); }
        else if (name === 'wheel_dark' && P?.back) o.material.color.set(P.back);
      });
      // icônes des sorts, posées sur chaque case (elles tournent avec la roue)
      for (let k = 0; k < 12; k++) {
        const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: iconTexture(w.wheel[k] || 't_rate'), depthTest: true }));
        const a = (-k * Math.PI * 2) / 12;
        s.position.set(Math.sin(-a) * 0.6, Math.cos(a) * 0.6, 0.09);
        s.scale.setScalar(0.27);
        rot.add(s);
      }
      const x = (i - (n - 1) / 2) * 2.3 * scale;
      obj.position.set(x, 1.5, 3.2);
      obj.scale.setScalar(0.001);
      this.scene.add(obj);
      this.items.set(w.uid, { obj, rot, pointer, from: 0, to: 0, t: 1, dur: 1, scale, grow: 0, state: 'in', tick: 0 });
    });
    return true;
  }

  /** Lance la roue d'un héros pour s'arrêter sur la case idx en `ms` millisecondes. */
  spin(uid, idx, ms) {
    const w = this.items.get(uid);
    if (!w) return;
    const step = (Math.PI * 2) / 12;
    const cur = w.rot.rotation.z;
    const turns = ms < 1000 ? 2 : 4;
    let target = idx * step;
    while (target < cur + turns * Math.PI * 2) target += Math.PI * 2;
    Object.assign(w, { from: cur, to: target, t: 0, dur: ms / 1000 });
  }

  /** Met directement les roues sur leur dernier lancer. */
  settle(spins) {
    for (const s of spins) {
      const w = this.items.get(s.uid);
      const idx = s.picks[s.picks.length - 1];
      if (w && idx !== undefined) { w.rot.rotation.z = (idx * Math.PI * 2) / 12; w.t = 1; }
    }
  }

  /** Les roues se retirent (rapetissent et s'éloignent) ; renvoie la durée en ms. */
  hide() {
    let any = false;
    for (const w of this.items.values()) { w.state = 'out'; w.grow = 1; any = true; }
    return any ? 380 : 0;
  }

  clear() {
    for (const w of this.items.values()) this.scene.remove(w.obj);
    this.items.clear();
  }

  update(dt) {
    for (const [uid, w] of this.items) {
      if (w.state === 'in') w.grow = Math.min(1, w.grow + dt * 4);
      else { w.grow = Math.max(0, w.grow - dt * 2.8); if (w.grow <= 0) { this.scene.remove(w.obj); this.items.delete(uid); continue; } }
      const g = w.state === 'in' ? 1 - (1 - w.grow) ** 3 : w.grow;
      w.obj.scale.setScalar(Math.max(0.001, w.scale * g));
      if (w.state === 'out') w.obj.position.y += dt * 1.5;
      if (w.t < 1) {
        w.t = Math.min(1, w.t + dt / w.dur);
        const prev = w.rot.rotation.z;
        w.rot.rotation.z = w.from + (w.to - w.from) * easeOut(w.t);
        // l'aiguille claque contre les picots (16 ampoules = 16 picots par tour)
        const speed = (w.rot.rotation.z - prev) / Math.max(dt, 1e-3);
        w.tick += speed * dt * (16 / (Math.PI * 2));
        if (w.pointer) w.pointer.rotation.z = Math.sin(w.tick * Math.PI * 2) * Math.min(0.35, speed * 0.03);
      } else if (w.pointer) w.pointer.rotation.z *= 0.8;
    }
  }
}
