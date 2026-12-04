// Habillage « grimoire encré » : les emoji de l'interface deviennent des gravures à l'encre.
// - les emoji les plus courants sont remplacés par des icônes SVG dessinées à la plume (symboles #i-*) ;
// - les autres sont gardés mais passés à l'encre (niveaux de gris, contraste) par la classe .em.
// Un observateur de mutations traite tout ce qui est inséré dans la page : aucun écran n'a besoin d'être modifié.

const S = 'fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"';
const F = 'fill="currentColor" stroke="none"';

// Icônes 24×24, tracé à main levée (la filtre #ink-rough ajoute le tremblé de la plume)
const ICONS = {
  swords: `<path ${S} d="M4 4l10.5 10.5M20 4L9.5 14.5M6.5 13.5l4 4M17.5 13.5l-4 4M8 19l-2.5 2.5M16 19l2.5 2.5M4 4h3M4 4v3M20 4h-3M20 4v3"/>`,
  castle: `<path ${S} d="M4 21V9.5h2.5V7.5H9v2h2V7.5h2v2h2V7.5h2.5v2H20V21zM10 21v-3.5a2 2 0 014 0V21M7 13h1M16 13h1"/><path ${S} d="M12 7.5V3l3 1-3 1"/>`,
  candle: `<path ${S} d="M9 10.5h6V21H9zM12 10.5V8M9 14c1 .5 1.5 1.5 1.2 3"/><path ${F} d="M12 2.5c1.8 2.2 1.8 3.6 0 4.8-1.8-1.2-1.8-2.6 0-4.8z"/>`,
  gem: `<path ${S} d="M6.5 4h11L21 9l-9 12L3 9zM3 9h18M9.5 4L8 9l4 12 4-12-1.5-5"/>`,
  bag: `<path ${S} d="M6 9.5h12l1.2 11.5H4.8zM9 9.5V7a3 3 0 016 0v2.5M8.5 14h7M10 14v2.5h4V14"/>`,
  trophy: `<path ${S} d="M7 4h10v4.5a5 5 0 01-10 0zM7 6H4.5a3 3 0 003 4M17 6h2.5a3 3 0 01-3 4M12 13.5v3.5M8 21h8M9.5 17h5v4h-5z"/>`,
  calendar: `<path ${S} d="M4 6.5h16V21H4zM4 10.5h16M8 3.5v4.5M16 3.5v4.5"/><path ${F} d="M7.5 13h2v2h-2zM11 13h2v2h-2zM14.5 13h2v2h-2zM7.5 16.5h2v2h-2zM11 16.5h2v2h-2z"/>`,
  infinity: `<path ${S} d="M12 12c-2-3-4-4.2-6-4.2a4.2 4.2 0 000 8.4c2 0 4-1.2 6-4.2zm0 0c2 3 4 4.2 6 4.2a4.2 4.2 0 000-8.4c-2 0-4 1.2-6 4.2z"/>`,
  people: `<path ${S} d="M9 11a3 3 0 100-6 3 3 0 000 6zM3 20.5c0-4 2.7-6.2 6-6.2s6 2.2 6 6.2M15.5 5.3a3 3 0 010 5.6M17.5 14.6c2 .8 3.5 2.8 3.5 5.9"/>`,
  skull: `<path ${S} d="M12 3a7 7 0 00-7 7c0 2.6 1.6 3.8 2 5.5V19h10v-3.5c.4-1.7 2-2.9 2-5.5a7 7 0 00-7-7zM10 21v-2M14 21v-2"/><path ${F} d="M7.8 10.5a1.9 1.9 0 103.8 0 1.9 1.9 0 10-3.8 0zM12.4 10.5a1.9 1.9 0 103.8 0 1.9 1.9 0 10-3.8 0zM12 13.5l-1.2 2h2.4z"/>`,
  flame: `<path ${S} d="M12 21.5c-4 0-6.5-2.8-6.5-6.3 0-4.2 4.2-6 4.2-11.2 3 2 5.2 5 5.2 8.2 1-.8 1.4-2 1.3-3.2 2 2 2.3 4.2 2.3 6.2 0 3.5-2.5 6.3-6.5 6.3z"/><path ${S} d="M12 21.5c-1.7 0-2.8-1.2-2.8-2.8 0-2 2-2.8 2-5 1.6 1 3.6 2.8 3.6 5 0 1.6-1.1 2.8-2.8 2.8z"/>`,
  heart: `<path ${S} d="M12 20.5S4.5 16 4.5 9.8A4 4 0 0112 7.5a4 4 0 017.5 2.3c0 6.2-7.5 10.7-7.5 10.7z"/><path ${S} d="M8 9.5c.3-1 1-1.6 2-1.8"/>`,
  coin: `<circle ${S} cx="12" cy="12" r="8.5"/><circle ${S} cx="12" cy="12" r="5.5"/><path ${S} d="M12 9v6M10.5 10.5h3"/>`,
  purse: `<path ${S} d="M9 3.5h6l-1.8 3.2h-2.4zM8.5 7.8C5.5 10.5 4.5 13.5 4.5 15.8c0 3 3 5.2 7.5 5.2s7.5-2.2 7.5-5.2c0-2.3-1-5.3-4-8zM9.5 7.8h5"/><path ${S} d="M13.5 12.2c-.6-.8-3-.9-3 .6s3 .9 3 2.6-2.7 1.4-3.2.6M12 11v.8M12 17v.8"/>`,
  star: `<path ${S} d="M12 3.5l2.5 5.3 5.8.7-4.3 4 1.1 5.8L12 16.5l-5.1 2.8L8 13.5l-4.3-4 5.8-.7z"/>`,
  shield: `<path ${S} d="M12 3l8 3v6c0 5-3.8 8-8 9.5C7.8 20 4 17 4 12V6zM12 3v18.5M4 11h16"/>`,
  target: `<circle ${S} cx="12" cy="12" r="8.5"/><circle ${S} cx="12" cy="12" r="5"/><circle ${F} cx="12" cy="12" r="1.8"/>`,
  chest: `<path ${S} d="M3.5 11h17v9.5h-17zM3.5 11c0-4 3.8-6 8.5-6s8.5 2 8.5 6M7.5 5.8V11M16.5 5.8V11M10.5 11v3.5h3V11"/>`,
  door: `<path ${S} d="M5.5 21V9a6.5 6.5 0 0113 0v12zM3.5 21h17M12 3v18M14.5 13.5h.5"/>`,
  trap: `<path ${S} d="M3 18.5h18M4.5 18.5l1.6-6 1.7 6 1.7-6 1.7 6 1.6-6 1.7 6 1.7-6 1.6 6 1.7-6 1.5 6M12 12.5V9M10 9h4"/>`,
  cart: `<path ${S} d="M3 4h3l2.4 11h10L21 7.5H7M9.5 19.5a1.3 1.3 0 102.6 0 1.3 1.3 0 10-2.6 0M16 19.5a1.3 1.3 0 102.6 0 1.3 1.3 0 10-2.6 0"/>`,
  wizard: `<path ${S} d="M4 20.5h16M6.5 20.5L11.5 3l2.6 8.3 3.4.9-3.6 1.4 2.1 6.9M10 14.5l1.3-1.3M12.5 7.5h.4"/>`,
  shrine: `<path ${S} d="M2.5 5.5c4 1 15 1 19 0M4.5 9h15M7 6v15M17 6v15M12 6v3"/>`,
  wheel: `<circle ${S} cx="12" cy="12" r="8.5"/><path ${S} d="M12 3.5v17M3.5 12h17M6 6l12 12M18 6L6 18"/><circle ${F} cx="12" cy="12" r="2"/>`,
  paw: `<path ${F} d="M12 12.5c-3 0-5 3-5 5 0 1.6 1.3 2.5 2.7 2.2 1-.2 1.5-.6 2.3-.6s1.3.4 2.3.6c1.4.3 2.7-.6 2.7-2.2 0-2-2-5-5-5zM6.5 11a1.8 2.3 -15 103.6 0 1.8 2.3 -15 10-3.6 0zM9.5 6.8a1.8 2.4 0 103.6 0 1.8 2.4 0 10-3.6 0zM14 7.4a1.8 2.4 15 103.6 0 1.8 2.4 15 10-3.6 0zM16.3 11.5a1.7 2.2 25 103.4 0 1.7 2.2 25 10-3.4 0z"/>`,
  sparkle: `<path ${S} d="M12 3c.6 4.6 2.4 6.4 7 7-4.6.6-6.4 2.4-7 7-.6-4.6-2.4-6.4-7-7 4.6-.6 6.4-2.4 7-7zM19 16c.3 1.8 1 2.6 2.5 3-1.5.4-2.2 1.1-2.5 2.8-.3-1.7-1-2.4-2.5-2.8 1.5-.4 2.2-1.2 2.5-3z"/>`,
  book: `<path ${S} d="M12 6.5C9.5 4.8 6.5 4.5 3.5 5v14c3-.5 6-.2 8.5 1.5 2.5-1.7 5.5-2 8.5-1.5V5c-3-.5-6-.2-8.5 1.5zM12 6.5v14M6 8.5c1.3-.1 2.6.1 3.6.6M6 11.5c1.3-.1 2.6.1 3.6.6M14.4 9.1c1-.5 2.3-.7 3.6-.6"/>`,
  die: `<path ${S} d="M5 5h14v14H5z" transform="rotate(-6 12 12)"/><path ${F} d="M8.3 8.6a1.3 1.3 0 102.6 0 1.3 1.3 0 10-2.6 0zM13.1 15.4a1.3 1.3 0 102.6 0 1.3 1.3 0 10-2.6 0zM10.8 12a1.3 1.3 0 102.6 0 1.3 1.3 0 10-2.6 0z"/>`,
  potion: `<path ${S} d="M10 3.5h4M10.5 3.5v5L5.5 18a2 2 0 001.8 3h9.4a2 2 0 001.8-3l-5-9.5v-5M7.5 14.5h9"/>`,
  tree: `<path ${S} d="M12 21.5v-8M12 16l-3-2.5M12 14.5l3-2M7.5 14C4.5 14 3 11.8 3.5 9.5 4 7.3 6 6.5 7.2 6.8 7.8 4.2 10 2.8 12.5 3.2c2.6.4 3.8 2.5 3.8 4 2.2-.4 4.4 1.4 4.2 3.8-.2 2.3-2 3.2-3.5 3"/>`,
  hourglass: `<path ${S} d="M6.5 3h11M6.5 21h11M8 3c0 5 8 5 8 9s-8 4-8 9M16 3c0 5-8 5-8 9s8 4 8 9"/>`,
  crown: `<path ${S} d="M3.5 18h17l1-10.5-5.5 4L12 4.5 8 11.5l-5.5-4zM3.5 21h17"/>`,
  bolt: `<path ${S} d="M13.5 2.5L5.5 13.5h6l-1 8 8-11h-6z"/>`,
  snow: `<path ${S} d="M12 2.5v19M3.8 7.2l16.4 9.6M3.8 16.8l16.4-9.6M9.5 4l2.5 2 2.5-2M9.5 20l2.5-2 2.5 2"/>`,
  drop: `<path ${S} d="M12 3c3 4.3 6 7.6 6 11a6 6 0 01-12 0c0-3.4 3-6.7 6-11zM9.2 14.5c0 1.6 1 2.8 2.4 3.2"/>`,
  key: `<circle ${S} cx="7.5" cy="12" r="4"/><path ${S} d="M11.5 12h9.5M17.5 12v3M20.5 12v2.5"/>`,
  scroll: `<path ${S} d="M7 4h11a2 2 0 012 2v1H9M7 4a2 2 0 00-2 2v12a2 2 0 01-2 2h12a2 2 0 002-2V7M5 20a2 2 0 002-2v-1M10 10.5h5M10 13.5h5"/>`,
  eye: `<path ${S} d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle ${S} cx="12" cy="12" r="3"/><circle ${F} cx="12" cy="12" r="1.2"/>`,
  phone: `<path ${S} d="M7.5 2.5h9a1.5 1.5 0 011.5 1.5v16a1.5 1.5 0 01-1.5 1.5h-9A1.5 1.5 0 016 20V4a1.5 1.5 0 011.5-1.5zM10.5 18.5h3"/>`,
  sword: `<path ${S} d="M19.5 3.5L9 14M19.5 3.5l-.5 3.5-9 9M19.5 3.5L16 4 7 13M6.5 12.5l5 5M8 16l-4 4.5M4 20.5l-1 1"/>`,
  moon: `<path ${S} d="M19 15.5A8 8 0 018.5 5a8 8 0 1010.5 10.5z"/>`,
  bones: `<path ${S} d="M7 7l10 10M7 17L17 7M5 5.5a1.5 1.5 0 012.5-1.5 1.5 1.5 0 011.5 2.5M19 5.5a1.5 1.5 0 00-2.5-1.5 1.5 1.5 0 00-1.5 2.5M5 18.5a1.5 1.5 0 002.5 1.5 1.5 1.5 0 001.5-2.5M19 18.5a1.5 1.5 0 01-2.5 1.5 1.5 1.5 0 01-1.5-2.5"/>`,
  cross: `<path ${S} d="M6 6l12 12M18 6L6 18"/>`,
  check: `<path ${S} d="M4.5 12.5l4.5 4.5 10.5-11"/>`,
  lock: `<path ${S} d="M6 10.5h12V21H6zM8.5 10.5V8a3.5 3.5 0 017 0v2.5M12 14.5v3"/>`,
};

// Emoji -> icône (sans les sélecteurs de variante)
const MAP = {
  '⚔': 'swords', '🗡': 'sword', '🏰': 'castle', '🕯': 'candle', '💎': 'gem', '🎒': 'bag', '🏆': 'trophy', '🗓': 'calendar', '📅': 'calendar',
  '♾': 'infinity', '👥': 'people', '💀': 'skull', '☠': 'skull', '🔥': 'flame', '❤': 'heart', '♥': 'heart', '🪙': 'coin', '💰': 'purse',
  '⭐': 'star', '★': 'star', '🌟': 'star', '🛡': 'shield', '🎯': 'target', '🧰': 'chest', '🚪': 'door', '🪤': 'trap', '🛒': 'cart', '🧙': 'wizard',
  '⛩': 'shrine', '🎡': 'wheel', '🐾': 'paw', '✨': 'sparkle', '📖': 'book', '📕': 'book', '📚': 'book', '🎲': 'die', '🧪': 'potion', '🌳': 'tree',
  '⏳': 'hourglass', '⌛': 'hourglass', '👑': 'crown', '⚡': 'bolt', '❄': 'snow', '💧': 'drop', '🔑': 'key', '📜': 'scroll', '👁': 'eye',
  '📱': 'phone', '🌙': 'moon', '🦴': 'bones', '❌': 'cross', '✖': 'cross', '✅': 'check', '✔': 'check', '🔒': 'lock',
};

const RE = /(\p{Extended_Pictographic}|[☀-➿])(️|‍(\p{Extended_Pictographic}|[☀-➿])️?|[\u{1F3FB}-\u{1F3FF}])*/gu;

function sprite() {
  if (document.getElementById('ink-sprite')) return;
  const defs = Object.entries(ICONS).map(([k, v]) => `<symbol id="i-${k}" viewBox="0 0 24 24">${v}</symbol>`).join('');
  const div = document.createElement('div');
  div.innerHTML = `<svg id="ink-sprite" width="0" height="0" style="position:absolute" aria-hidden="true"><defs>
    <filter id="ink-rough" x="-5%" y="-5%" width="110%" height="110%"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="3" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="1.6"/></filter>
    <filter id="ink-edge" x="-2%" y="-2%" width="104%" height="104%"><feTurbulence type="fractalNoise" baseFrequency="0.04 0.06" numOctaves="3" seed="7" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="5"/></filter>
    ${defs}</defs></svg>`;
  document.body.prepend(div.firstChild);
}

export const icon = (name, cls = '') => `<svg class="gl ink ${cls}" aria-hidden="true"><use href="#i-${name}"/></svg>`;

function inkText(node) {
  const txt = node.nodeValue;
  RE.lastIndex = 0;
  if (!RE.test(txt)) return;
  const p = node.parentNode;
  if (!p || p.closest?.('svg, .em, textarea, input, [data-raw-emoji]') || p.namespaceURI === 'http://www.w3.org/2000/svg') return;
  const frag = document.createDocumentFragment();
  let last = 0;
  txt.replace(RE, (m, _a, _b, _c, idx) => {
    if (idx > last) frag.append(txt.slice(last, idx));
    const key = m.replace(/[️‍]/g, '');
    const name = MAP[key] || MAP[[...key][0]];
    const span = document.createElement('i');
    span.setAttribute('aria-hidden', 'true');
    if (name) {
      span.className = 'em gl-wrap';
      span.innerHTML = `<svg class="gl ink"><use href="#i-${name}"/></svg>`;
    } else {
      span.className = 'em';
      span.textContent = m;
    }
    frag.append(span);
    last = idx + m.length;
    return m;
  });
  if (last < txt.length) frag.append(txt.slice(last));
  p.replaceChild(frag, node);
}

function walk(root) {
  if (root.nodeType === 3) return inkText(root);
  if (root.nodeType !== 1 || root.namespaceURI === 'http://www.w3.org/2000/svg' || root.classList?.contains('em')) return;
  const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const list = [];
  for (let n = tw.nextNode(); n; n = tw.nextNode()) list.push(n);
  list.forEach(inkText);
}

/** À appeler une fois au démarrage : sprite d'icônes, filtres d'encre et conversion automatique des emoji. */
export function installInk() {
  sprite();
  walk(document.body);
  new MutationObserver((muts) => {
    for (const m of muts) {
      if (m.type === 'characterData') inkText(m.target);
      else m.addedNodes.forEach(walk);
    }
  }).observe(document.body, { childList: true, subtree: true, characterData: true });
}
