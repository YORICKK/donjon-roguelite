// Ambiance du donjon sans lumière supplémentaire (mobile d'abord) :
//  - torches « factices » : quelques points lumineux calculés dans le shader des matériaux du kit
//    (flaques de lumière chaude sur les murs et le sol, aucune vraie PointLight, aucun appel de dessin) ;
//  - pierre moins plate : variation de teinte en espace monde, salissure au pied et en haut des murs, mousse ;
//  - flammes et halos en sprites (un seul appel de dessin par salle) ;
//  - débris et champignons lumineux fusionnés (un appel par salle), brume au sol qui suit la caméra.
import * as THREE from 'three';

/** Matériaux de pierre (murs, sols) : reçoivent le grain, la salissure et la mousse. */
export const STONE_MATERIALS = new Set(['M_Stone', 'M_StoneFloor', 'M_MineRock', 'M_Darkstone']);

export function createFakeLights(max) {
  const uniforms = {
    uFkCount: { value: 0 },
    uFkPos: { value: Array.from({ length: max }, () => new THREE.Vector4()) },
    uFkCol: { value: Array.from({ length: max }, () => new THREE.Color(0, 0, 0)) },
    uFkMoss: { value: new THREE.Vector4(0, 0, 0, 0) },
    uFkVig: { value: 0 },
    uFkRes: { value: new THREE.Vector2(1, 1) },
  };

  const COMMON = /* glsl */ `
varying vec3 vFkWorld;
uniform int uFkCount;
uniform vec4 uFkPos[${max}];
uniform vec3 uFkCol[${max}];
uniform vec4 uFkMoss;
uniform float uFkVig;
uniform vec2 uFkRes;
float fkHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float fkNoise(vec3 x) {
  vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(fkHash(i), fkHash(i + vec3(1, 0, 0)), f.x), mix(fkHash(i + vec3(0, 1, 0)), fkHash(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(fkHash(i + vec3(0, 0, 1)), fkHash(i + vec3(1, 0, 1)), f.x), mix(fkHash(i + vec3(0, 1, 1)), fkHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
`;

  /** Branche les torches factices (et, pour la pierre, le grain et la salissure) sur un matériau standard. */
  function patch(material, stone) {
    if (material.userData.fk) return;
    material.userData.fk = true;
    const prev = material.onBeforeCompile;
    material.onBeforeCompile = (shader, r) => {
      prev?.call(material, shader, r);
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vFkWorld;')
        .replace('#include <project_vertex>', `#include <project_vertex>
vec4 fkW = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
fkW = instanceMatrix * fkW;
#endif
vFkWorld = (modelMatrix * fkW).xyz;`);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\n${COMMON}`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
vec3 fkN = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
${stone ? `
float fkG = fkNoise(vFkWorld * vec3(1.1, 1.6, 1.1));
float fkWall = 1.0 - smoothstep(0.35, 0.75, abs(fkN.y));
diffuseColor.rgb *= 0.7 + 0.6 * fkG;
float fkLow = (1.0 - smoothstep(0.1, 1.9, vFkWorld.y)) * fkWall;
float fkMoss = smoothstep(0.45, 0.8, fkNoise(vFkWorld * 2.3) * 0.6 + fkLow * 0.6) * max(fkLow, step(0.5, fkN.y) * 0.35);
diffuseColor.rgb = mix(diffuseColor.rgb, uFkMoss.rgb, fkMoss * uFkMoss.a);
diffuseColor.rgb *= mix(1.0, 0.6 + 0.4 * smoothstep(0.0, 0.8, vFkWorld.y), fkWall);
diffuseColor.rgb *= 1.0 - 0.45 * smoothstep(2.7, 4.0, vFkWorld.y) * fkWall;
` : ''}
vec3 fkSum = vec3(0.0);
for (int i = 0; i < ${max}; i++) {
  if (i >= uFkCount) break;
  vec3 fkD = uFkPos[i].xyz - vFkWorld;
  float fkL = length(fkD);
  float fkA = clamp(1.0 - fkL / uFkPos[i].w, 0.0, 1.0);
  fkSum += uFkCol[i] * (fkA * fkA * clamp(dot(fkN, fkD / max(fkL, 0.001)) * 0.7 + 0.3, 0.0, 1.0));
}
totalEmissiveRadiance += diffuseColor.rgb * fkSum;`)
        .replace('#include <fog_fragment>', `#include <fog_fragment>
vec2 fkUv = gl_FragCoord.xy / uFkRes - 0.5;
gl_FragColor.rgb *= 1.0 - uFkVig * smoothstep(0.25, 0.75, dot(fkUv, fkUv) * 2.2);`);
    };
    const prevKey = material.customProgramCacheKey;
    material.customProgramCacheKey = () => `${prevKey?.call(material) || ''}|fk${max}${stone ? 's' : ''}`;
    material.needsUpdate = true;
  }

  return {
    uniforms, patch,
    /** sources : [{ pos: Vector3 (monde), color: Color, range, intensity }] déjà triées par importance. */
    set(sources, t) {
      const n = Math.min(max, sources.length);
      for (let i = 0; i < n; i++) {
        const s = sources[i];
        const fl = s.flicker === false ? 1 : 0.86 + Math.sin(t * 9 + s.phase) * 0.08 + Math.sin(t * 23.7 + s.phase * 2.1) * 0.06;
        uniforms.uFkPos.value[i].set(s.pos.x, s.pos.y, s.pos.z, s.range);
        uniforms.uFkCol.value[i].copy(s.color).multiplyScalar(s.intensity * fl);
      }
      uniforms.uFkCount.value = n;
    },
    /** Après le rendu du donjon : les autres scènes qui partagent un matériau du kit n'en héritent pas. */
    off() { uniforms.uFkCount.value = 0; uniforms.uFkVig.value = 0; },
  };
}

// ---------- Flammes et halos : sprites additifs, un seul Points par salle ----------
export function createGlowMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uScale: { value: 400 }, uFogNear: { value: 6 }, uFogFar: { value: 30 } },
    vertexShader: /* glsl */ `
uniform float uTime, uScale, uFogNear, uFogFar;
attribute float aSize; attribute float aPhase; attribute float aKind;

varying vec3 vColor; varying float vFade; varying float vKind; varying float vSway;
void main() {
  vec3 pos = position;
  float grow = 1.0;
  if (aKind > 1.5) {
    // escarbille : monte en tournoyant puis s'éteint, en boucle (aucun calcul côté processeur)
    float c = fract(uTime * 0.32 + aPhase * 0.159);
    pos += vec3(sin(uTime * 2.1 + aPhase * 3.0) * 0.14, 1.5, cos(uTime * 1.7 + aPhase) * 0.14) * c;
    grow = 1.0 - c * c;
  }
  vec4 mv = modelViewMatrix * vec4(pos, 1.0);
  float fl = 0.88 + 0.08 * sin(uTime * 9.0 + aPhase) + 0.06 * sin(uTime * 23.7 + aPhase * 2.1);
  gl_PointSize = max(aSize * grow * (aKind > 0.5 && aKind < 1.5 ? (0.9 + 0.2 * sin(uTime * 13.0 + aPhase)) : fl) * uScale / -mv.z, aKind > 1.5 ? 1.5 : 0.0);
  vColor = color * (aKind > 0.5 ? grow : fl);
  vKind = aKind;
  vSway = sin(uTime * 7.0 + aPhase) * 0.08;
  vFade = 1.0 - smoothstep(uFogNear, uFogFar, -mv.z);
  gl_Position = projectionMatrix * mv;
}`,
    fragmentShader: /* glsl */ `
varying vec3 vColor; varying float vFade; varying float vKind; varying float vSway;
void main() {
  vec2 p = gl_PointCoord - 0.5;
  float a;
  if (vKind > 1.5) {
    float d = length(p) * 2.0;
    gl_FragColor = vec4(mix(vColor, vec3(1.0, 0.9, 0.6), 0.4) * (1.0 - smoothstep(0.2, 1.0, d)) * 1.3 * vFade, 1.0);
  } else if (vKind > 0.5) {
    // flamme : goutte étirée vers le haut, cœur clair
    float y = 0.5 - gl_PointCoord.y;           // -0.5 (bas) .. 0.5 (haut)
    float w = 0.28 * (1.0 - smoothstep(-0.35, 0.5, y)) + 0.02;
    float x = (p.x - vSway * (y + 0.5)) / w;
    float v = 1.0 - smoothstep(-0.5, 0.45, y);
    a = clamp(1.0 - x * x, 0.0, 1.0) * v * smoothstep(-0.5, -0.32, y);
    vec3 c = mix(vColor, vec3(1.0, 0.95, 0.75), smoothstep(0.35, 0.9, a));
    gl_FragColor = vec4(c * a * 1.6 * vFade, 1.0);
  } else {
    float d = length(p) * 2.0;
    a = pow(max(1.0 - d, 0.0), 2.2);
    gl_FragColor = vec4(vColor * a * 0.55 * vFade, 1.0);
  }
}`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexColors: true,
  });
}

/** glows : [{ pos: [x,y,z] (local à la salle), color, size, kind: 0 halo | 1 flamme | 2 escarbille }] */
export function buildGlowPoints(glows, material) {
  const n = glows.length;
  const pos = new Float32Array(n * 3), col = new Float32Array(n * 3), size = new Float32Array(n), phase = new Float32Array(n), kind = new Float32Array(n);
  const c = new THREE.Color();
  glows.forEach((g, i) => {
    pos.set(g.pos, i * 3);
    c.set(g.color);
    col.set([c.r, c.g, c.b], i * 3);
    size[i] = g.size;
    phase[i] = g.phase ?? i * 1.7;
    kind[i] = g.kind || 0;
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  geo.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
  geo.setAttribute('aKind', new THREE.BufferAttribute(kind, 1));
  const pts = new THREE.Points(geo, material);
  // sphère englobante élargie (halos, escarbilles qui montent) : la salle derrière la caméra n'est pas dessinée
  geo.computeBoundingSphere();
  geo.boundingSphere.radius += 2.5;
  pts.renderOrder = 5;
  return pts;
}

// ---------- Débris, cailloux et champignons de caverne (une géométrie fusionnée par salle) ----------
const PEBBLE = new THREE.IcosahedronGeometry(1, 0).toNonIndexed();
const STEM = new THREE.CylinderGeometry(0.035, 0.05, 1, 5, 1, true).toNonIndexed();
const CAP = new THREE.ConeGeometry(1, 0.6, 7, 1).toNonIndexed();
const BEAM = new THREE.BoxGeometry(1, 1, 1).toNonIndexed();
const CEIL = new THREE.PlaneGeometry(1, 1, 2, 2).rotateX(Math.PI / 2).toNonIndexed(); // face vers le bas

/**
 * Cailloux le long des murs (le centre reste libre pour l'événement) et touffes de champignons.
 * Renvoie { geometry, glows } (lueurs des chapeaux de champignons, en coordonnées de salle).
 */
export function buildDebris({ W, D, rnd, stone, count, mushrooms, beams, ceiling }) {
  const parts = [];
  const glows = [];
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3(), p = new THREE.Vector3();
  const base = new THREE.Color(stone);
  const add = (src, color, shade = true) => {
    const g = src.clone().applyMatrix4(m);
    const n = g.attributes.position.count;
    const col = new Float32Array(n * 3);
    const c = new THREE.Color();
    for (let i = 0; i < n; i += 3) {
      c.copy(color).multiplyScalar(shade ? 0.75 + rnd() * 0.5 : 1);
      for (let k = 0; k < 3; k++) col.set([c.r, c.g, c.b], (i + k) * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.deleteAttribute('uv');
    parts.push(g);
  };
  // point au hasard dans une bande le long des murs latéraux et du mur du fond
  const edgeSpot = () => {
    const side = rnd();
    if (side < 0.38) return [-W / 2 + 0.45 + rnd() * 1.4, -D / 2 + 0.6 + rnd() * (D - 1.6)];
    if (side < 0.76) return [W / 2 - 0.45 - rnd() * 1.4, -D / 2 + 0.6 + rnd() * (D - 1.6)];
    const x = (rnd() < 0.5 ? -1 : 1) * (2.0 + rnd() * (W / 2 - 2.4));
    return [x, -D / 2 + 0.5 + rnd() * 1.2];
  };
  for (let k = 0; k < count; k++) {
    const [x, z] = edgeSpot();
    const r = 0.05 + Math.pow(rnd(), 2.2) * 0.2;
    s.set(r * (0.8 + rnd() * 0.6), r * (0.45 + rnd() * 0.4), r * (0.8 + rnd() * 0.6));
    q.setFromEuler(e.set(rnd() * 0.6, rnd() * 6.3, rnd() * 0.6));
    m.compose(p.set(x, s.y * 0.35, z), q, s);
    add(PEBBLE, base.clone().offsetHSL(0, -0.05, (rnd() - 0.4) * 0.12));
    // petits éclats autour des gros cailloux
    if (r > 0.13) for (let j = 0; j < 3; j++) {
      const rr = 0.03 + rnd() * 0.04;
      m.compose(p.set(x + (rnd() - 0.5) * 0.7, rr * 0.3, z + (rnd() - 0.5) * 0.7), q.setFromEuler(e.set(rnd(), rnd() * 6, rnd())), s.set(rr, rr * 0.6, rr));
      add(PEBBLE, base);
    }
  }
  if (mushrooms) {
    const cap = new THREE.Color(mushrooms.cap), stem = new THREE.Color(mushrooms.stem || 0xd8d0b8);
    for (let k = 0; k < mushrooms.clusters; k++) {
      const [cx, cz] = edgeSpot();
      const n = 2 + Math.floor(rnd() * 3);
      for (let j = 0; j < n; j++) {
        const h = 0.12 + rnd() * 0.22;
        const x = cx + (rnd() - 0.5) * 0.45, z = cz + (rnd() - 0.5) * 0.45;
        const tilt = (rnd() - 0.5) * 0.4;
        m.compose(p.set(x, h / 2, z), q.setFromEuler(e.set(tilt, 0, tilt * 0.5)), s.set(1, h, 1));
        add(STEM, stem);
        const cr = 0.06 + h * 0.35;
        m.compose(p.set(x + Math.sin(tilt * 0.5) * h * 0.5, h, z + Math.sin(tilt) * h * 0.5), q, s.set(cr, cr * 0.9, cr));
        add(CAP, cap, false);
        if (j === 0) glows.push({ pos: [x, h + 0.05, z], color: mushrooms.glow || mushrooms.cap, size: 0.9 + h * 2, kind: 0, phase: rnd() * 6 });
      }
    }
  }
  if (ceiling) {
    m.compose(p.set(0, ceiling.y, -0.3), q.identity(), s.set(W, 1, D + 0.6));
    add(CEIL, ceiling.color, false);
  }
  // Poutres (bois) ou nervures (pierre) en travers du plafond
  if (beams) {
    for (let z = -D / 2 + 1.6; z < D / 2 - 2.8; z += 2.6) {
      m.compose(p.set(0, beams.y - 0.16, z + (rnd() - 0.5) * 0.3), q.setFromEuler(e.set(0, (rnd() - 0.5) * 0.04, 0)), s.set(W + 0.2, 0.3, 0.32));
      add(BEAM, beams.color);
    }
  }
  if (!parts.length) return { geometry: null, glows };
  const geometry = mergeAll(parts);
  geometry.computeVertexNormals();
  return { geometry, glows };
}

function mergeAll(parts) {
  let n = 0;
  for (const g of parts) n += g.attributes.position.count;
  const pos = new Float32Array(n * 3), col = new Float32Array(n * 3);
  let o = 0;
  for (const g of parts) {
    pos.set(g.attributes.position.array, o * 3);
    col.set(g.attributes.color.array, o * 3);
    o += g.attributes.position.count;
    g.dispose();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return geo;
}

// ---------- Brume au sol (suit la caméra, un seul appel de dessin) ----------
function noiseTexture() {
  const S = 128;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  const img = g.createImageData(S, S);
  // bruit de valeur périodique, 3 octaves
  const grid = (cells, seed) => {
    const v = [];
    let s = seed;
    for (let i = 0; i < cells * cells; i++) { s = (s * 16807) % 2147483647; v.push(s / 2147483647); }
    return (x, y) => {
      const fx = (x / S) * cells, fy = (y / S) * cells;
      const x0 = Math.floor(fx), y0 = Math.floor(fy);
      const tx = fx - x0, ty = fy - y0;
      const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
      const at = (i, j) => v[((j % cells) * cells) + (i % cells)];
      const a = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * sx;
      const b = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * sx;
      return a + (b - a) * sy;
    };
  };
  const o1 = grid(4, 11), o2 = grid(8, 23), o3 = grid(16, 37);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const v = o1(x, y) * 0.55 + o2(x, y) * 0.3 + o3(x, y) * 0.15;
    const a = Math.max(0, Math.min(1, (v - 0.35) * 2.2));
    const i = (y * S + x) * 4;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = 255;
    img.data[i + 3] = a * 255;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

export function createMist() {
  const tex = noiseTexture();
  const material = new THREE.ShaderMaterial({
    uniforms: { uMap: { value: tex }, uTime: { value: 0 }, uColor: { value: new THREE.Color() }, uOpacity: { value: 0 }, uFogNear: { value: 6 }, uFogFar: { value: 30 } },
    vertexShader: /* glsl */ `
varying vec2 vWorld; varying float vDepth;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xz;
  vec4 mv = viewMatrix * w;
  vDepth = -mv.z;
  gl_Position = projectionMatrix * mv;
}`,
    fragmentShader: /* glsl */ `
uniform sampler2D uMap; uniform float uTime, uOpacity, uFogNear, uFogFar; uniform vec3 uColor;
varying vec2 vWorld; varying float vDepth;
void main() {
  float a = texture2D(uMap, vWorld * 0.07 + vec2(uTime * 0.012, uTime * 0.005)).a;
  a *= texture2D(uMap, vWorld * 0.13 + vec2(-uTime * 0.009, uTime * 0.011)).a + 0.35;
  a *= smoothstep(2.5, 6.0, vDepth) * (1.0 - smoothstep(uFogNear, uFogFar, vDepth));
  gl_FragColor = vec4(uColor, a * uOpacity);
}`,
    transparent: true, depthWrite: false,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(16, 26).rotateX(-Math.PI / 2), material);
  mesh.renderOrder = 4;
  mesh.frustumCulled = false;
  mesh.visible = false;
  return mesh;
}
