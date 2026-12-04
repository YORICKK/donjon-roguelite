// Roue de combat façon casino : SVG (8 cases égales, jante dorée, ampoules qui clignotent, aiguille),
// et animation des lancers (la roue décélère et s'arrête sur la case tirée par le moteur).
import { TILES, tileColor } from '../data/wheel.js';
import { esc } from './dom.js';

const R = 100; // rayon de la zone des cases
const BULBS = 16;

const polar = (deg, r) => {
  const a = ((deg - 90) * Math.PI) / 180;
  return [Math.cos(a) * r, Math.sin(a) * r];
};

function shade(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const c = (v) => Math.max(0, Math.min(255, Math.round(v * f)));
  return `rgb(${c(n >> 16)},${c((n >> 8) & 255)},${c(n & 255)})`;
}

const DEFAULT_SKIN = {
  seg: null, rim: ['#fff1b8', '#e3b25a', '#8a5a16', '#f6d27a'], line: '#f6d27a', bulb: null, back: '#1b0f08',
  hub: ['#fff6d0', '#e3b25a', '#7a4b10'],
};

/** Contour d'un anneau entre les rayons r0 et r1, de l'angle a0 à a1. */
function bandPath(a0, a1, r0, r1) {
  const [x0, y0] = polar(a0, r1), [x1, y1] = polar(a1, r1), [x2, y2] = polar(a1, r0), [x3, y3] = polar(a0, r0);
  const f = (n) => n.toFixed(2);
  return `M${f(x0)} ${f(y0)} A${r1} ${r1} 0 0 1 ${f(x1)} ${f(y1)} L${f(x2)} ${f(y2)} A${r0} ${r0} 0 0 0 ${f(x3)} ${f(y3)} Z`;
}

/**
 * SVG d'une roue. opts : { size, uid, selected (index de case en surbrillance), editable (cases cliquables),
 * skin (palette du skin du mage : cases aux couleurs du skin, l'école reste visible en bande sur le bord) }.
 * La case i est centrée sur l'angle i × (360° / nombre de cases) (0° = en haut, sous l'aiguille).
 */
export function wheelSvg(wheel, opts = {}) {
  const { size = 220, uid = '', selected = -1, editable = false, label = '', skin = null } = opts;
  const P = { ...DEFAULT_SKIN, ...(skin || {}) };
  if (skin) P.hub = [P.rim[0], P.rim[1], P.rim[2]];
  const id = `w${Math.random().toString(36).slice(2, 8)}`;
  const SEG = 360 / wheel.length;
  const many = wheel.length > 8;
  const segs = wheel.map((tid, i) => {
    const t = TILES[tid] || TILES.t_rate;
    const a0 = i * SEG - SEG / 2;
    const a1 = a0 + SEG;
    const [x0, y0] = polar(a0, R);
    const [x1, y1] = polar(a1, R);
    const school = tileColor(tid);
    const miss = t.kind === 'miss';
    const col = P.seg ? (miss ? '#202024' : P.seg[i % 2]) : school;
    const band = P.seg && !miss ? `<path class="band" d="${bandPath(a0 + 1.2, a1 - 1.2, R * 0.84, R - 1.5)}" fill="${school}" />` : '';
    const [ix, iy] = polar(i * SEG, R * (many ? 0.74 : 0.66));
    const [nx, ny] = polar(i * SEG, R * (many ? 0.42 : 0.36));
    const max = many ? 10 : 11;
    const short = t.name.length > max ? `${t.name.slice(0, max - 1)}…` : t.name;
    // case d'ulti : voile lumineux qui pulse (CSS .seg.ult) pour qu'on la repère tout de suite
    const ult = t.ult ? `<path class="ult-glow" d="M0 0 L${x0.toFixed(2)} ${y0.toFixed(2)} A${R} ${R} 0 0 1 ${x1.toFixed(2)} ${y1.toFixed(2)} Z" />` : '';
    return `<g class="seg${i === selected ? ' sel' : ''}${t.kind === 'miss' ? ' miss' : ''}${t.ult ? ' ult' : ''}" data-seg="${i}" ${editable ? `data-action="slot" data-i="${i}"` : ''}>
      <path d="M0 0 L${x0.toFixed(2)} ${y0.toFixed(2)} A${R} ${R} 0 0 1 ${x1.toFixed(2)} ${y1.toFixed(2)} Z" fill="url(#${id}g${i})" />
      <defs><radialGradient id="${id}g${i}" cx="0" cy="0" r="${R}" gradientUnits="userSpaceOnUse">
        <stop offset="0.15" stop-color="${shade(col, 0.55)}" /><stop offset="0.75" stop-color="${col}" /><stop offset="1" stop-color="${shade(col, 1.35)}" />
      </radialGradient></defs>
      ${band}${ult}
      <text x="${ix.toFixed(1)}" y="${iy.toFixed(1)}" class="seg-ico" transform="rotate(${i * SEG} ${ix.toFixed(1)} ${iy.toFixed(1)})">${t.icon}</text>
      <text x="${nx.toFixed(1)}" y="${ny.toFixed(1)}" class="seg-name" transform="rotate(${i * SEG > 180 ? i * SEG + 90 : i * SEG - 90} ${nx.toFixed(1)} ${ny.toFixed(1)})">${esc(short)}</text>
    </g>`;
  }).join('');
  const lines = wheel.map((_, i) => {
    const [x, y] = polar(i * SEG - SEG / 2, R);
    return `<line x1="0" y1="0" x2="${x.toFixed(2)}" y2="${y.toFixed(2)}" />`;
  }).join('');
  const bulbs = Array.from({ length: BULBS }, (_, i) => {
    const [x, y] = polar((i * 360) / BULBS, R + 11);
    return `<circle class="bulb ${i % 2 ? 'odd' : 'even'}" cx="${x.toFixed(2)}" cy="${y.toFixed(2)}" r="3.6" />`;
  }).join('');
  return `<div class="wheel${many ? ' many' : ''}${skin ? ' skinned' : ''}" style="--size:${size}px;${P.bulb ? `--bulb:${P.bulb};` : ''}" data-wheel="${esc(uid)}" data-n="${wheel.length}">
    <svg viewBox="-125 -125 250 250" aria-label="Roue de combat">
      <defs>
        <linearGradient id="${id}rim" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="${P.rim[0]}" /><stop offset="0.35" stop-color="${P.rim[1]}" /><stop offset="0.65" stop-color="${P.rim[2]}" /><stop offset="1" stop-color="${P.rim[3]}" />
        </linearGradient>
        <radialGradient id="${id}hub"><stop offset="0" stop-color="${P.hub[0]}" /><stop offset="0.5" stop-color="${P.hub[1]}" /><stop offset="1" stop-color="${P.hub[2]}" /></radialGradient>
      </defs>
      <circle r="${R + 19}" fill="${P.back}" />
      <circle r="${R + 16}" fill="url(#${id}rim)" />
      <circle r="${R + 6}" fill="#2a1609" />
      <g class="bulbs">${bulbs}</g>
      <g class="rot" data-rot>
        ${segs}
        <g class="sep">${lines}</g>
        <circle r="${R}" fill="none" stroke="${P.line}" stroke-width="2" />
      </g>
      <circle r="17" fill="url(#${id}hub)" stroke="#5a3a10" stroke-width="2" />
      <circle r="6" fill="#fff6d0" opacity="0.8" />
      <g class="pointer" data-pointer><path d="M-11 -${R + 22} L11 -${R + 22} L0 -${R - 8} Z" fill="url(#${id}rim)" stroke="#5a3a10" stroke-width="2" /><circle cy="-${R + 20}" r="5" fill="#ff2e55" /></g>
    </svg>
    ${label ? `<div class="wheel-label">${label}</div>` : ''}
  </div>`;
}

/** Angle final pour que la case `idx` s'arrête sous l'aiguille (avec un léger décalage aléatoire). */
function targetAngle(current, idx, turns, n) {
  const SEG = 360 / n;
  const base = -idx * SEG + (Math.random() - 0.5) * SEG * 0.6;
  let target = current + turns * 360;
  target += ((base - target) % 360 + 360) % 360;
  return target;
}

// Rythme des animations (partagé avec l'hôte, qui attend la fin des roues avant de passer à la suite)
export const SPIN_TIMING = { main: { duration: 1700, gap: 450 }, ultDelay: 700, ultFast: { duration: 750, gap: 180 }, ultSlow: { duration: 1300, gap: 400 } };

/** Rythme de la roue d'ulti selon son nombre de lancers. */
export const ultTiming = (maxPicks) => (maxPicks > 4 ? SPIN_TIMING.ultFast : SPIN_TIMING.ultSlow);

/** Durée totale (ms) de l'animation des roues d'un résultat (roue principale puis roues d'ulti). */
export function spinsDuration(result) {
  const raw = Object.values(result?.spins || {});
  if (!raw.length) return 0;
  const step = (t) => t.duration + 60 + t.gap;
  const mainRounds = Math.max(0, ...raw.map((x) => Object.values(x.picks || {}).length));
  let ms = mainRounds * step(SPIN_TIMING.main);
  const ultRounds = Math.max(0, ...raw.flatMap((x) => Object.values(x.ults || {}).map((u) => Object.values(u.picks || {}).length)));
  if (ultRounds) ms += SPIN_TIMING.ultDelay + ultRounds * step(ultTiming(ultRounds));
  return ms;
}

/**
 * Anime les lancers : spins = [{ uid, picks: [index…] }]. Toutes les roues tournent en même temps,
 * un lancer après l'autre. Appelle onStep(uid, k, idx) à chaque arrêt et onDone() à la fin.
 */
export function animateWheels(root, spins, { onStep, onDone, onSpin, duration = 1700, gap = 450 } = {}) {
  const els = spins.map((s) => ({ s, el: root.querySelector(`[data-wheel="${CSS.escape(s.uid)}"]`) })).filter((x) => x.el);
  const rounds = Math.max(0, ...spins.map((s) => s.picks.length));
  let k = 0;
  const angles = new Map();
  const step = () => {
    if (k >= rounds) { onDone?.(); return; }
    for (const { s, el } of els) {
      const idx = s.picks[k];
      const rot = el.querySelector('[data-rot]');
      if (idx === undefined || !rot) continue;
      onSpin?.(s.uid, k, idx, duration);
      el.querySelectorAll('.seg.win').forEach((g) => g.classList.remove('win'));
      el.classList.add('spinning');
      const a = targetAngle(angles.get(s.uid) || 0, idx, duration < 1000 ? 2 : 4 + Math.floor(Math.random() * 2), Number(el.dataset.n) || 8);
      angles.set(s.uid, a);
      rot.style.transition = `transform ${duration}ms cubic-bezier(0.12, 0.72, 0.1, 1)`;
      rot.style.transform = `rotate(${a}deg)`;
    }
    setTimeout(() => {
      for (const { s, el } of els) {
        const idx = s.picks[k];
        el.classList.remove('spinning');
        if (idx === undefined) continue;
        el.querySelector(`.seg[data-seg="${idx}"]`)?.classList.add('win');
        el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash');
        onStep?.(s.uid, k, idx);
      }
      k += 1;
      setTimeout(step, gap);
    }, duration + 60);
  };
  step();
}

/** Positionne directement les roues sur leur dernier lancer (sans animation). */
export function settleWheels(root, spins) {
  for (const s of spins) {
    const el = root.querySelector(`[data-wheel="${CSS.escape(s.uid)}"]`);
    const idx = s.picks[s.picks.length - 1];
    if (!el || idx === undefined) continue;
    el.querySelector('[data-rot]').style.transform = `rotate(${(-idx * 360) / (Number(el.dataset.n) || 8)}deg)`;
    el.querySelector(`.seg[data-seg="${idx}"]`)?.classList.add('win');
  }
}
