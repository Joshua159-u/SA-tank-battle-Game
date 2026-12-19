import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { VEH, MOD, CAMO } from './data.js';

// ─────────────── geometry helpers ───────────────

// Loft through horizontal sections: levels = [[y, [[x, z], ...]], ...]. Every section has the same
// number of points and is convex. Flat shaded, outward facing (needed for armor ray hits).
export function loft(levels) {
  const pos = [], uv = [];
  const cen = levels.map(([y, p]) => { let x = 0, z = 0; for (const q of p) { x += q[0]; z += q[1]; } return new THREE.Vector3(x / p.length, y, z / p.length); });
  const A = new THREE.Vector3(), B = new THREE.Vector3(), D = new THREE.Vector3(), N = new THREE.Vector3(), T = new THREE.Vector3();
  const tri = (a, b, c, ref, side) => {
    A.set(...a); B.set(...b); D.set(...c);
    N.subVectors(B, A).cross(T.subVectors(D, A));
    if (N.lengthSq() < 1e-9) return;
    T.copy(A).add(B).add(D).multiplyScalar(1 / 3).sub(ref);
    if (N.dot(T) < 0) [b, c] = [c, b];
    for (const p of [a, b, c]) { pos.push(p[0], p[1], p[2]); uv.push(side ? p[0] + p[2] : p[0], side ? p[1] : p[2]); }
  };
  const n = levels[0][1].length, last = levels.length - 1;
  const P = (l, i) => { const [y, p] = levels[l]; return [p[i][0], y, p[i][1]]; };
  const rb = cen[0].clone(); rb.y += 1; const rt = cen[last].clone(); rt.y -= 1;
  for (let i = 1; i < n - 1; i++) { tri(P(0, 0), P(0, i), P(0, i + 1), rb); tri(P(last, 0), P(last, i), P(last, i + 1), rt); }
  for (let l = 0; l < last; l++) {
    const ref = cen[l].clone().add(cen[l + 1]).multiplyScalar(.5);
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; tri(P(l, i), P(l, j), P(l + 1, j), ref, 1); tri(P(l, i), P(l + 1, j), P(l + 1, i), ref, 1); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}
// Convex prism between a bottom and a top polygon ([x,z] lists, same count).
export const prism = (bot, top, y0, y1) => loft([[y0, bot], [y1, top]]);

// Rounded / chamfered rectangle section: half width hw, front z zf, rear z zr. Corner radii can be [rx, rz].
// n = points per corner (2 = chamfer, 3+ = rounded). Sections lofted together must use the same n.
export function sec(hw, zf, zr, rf = .02, rb = .02, n = 2, dx = 0) {
  const r2 = (r) => (Array.isArray(r) ? r : [r, r]);
  let [fx, fz] = r2(rf), [bx, bz] = r2(rb);
  const len = Math.max(.01, zf - zr);
  fx = Math.min(Math.max(fx, .003), hw); bx = Math.min(Math.max(bx, .003), hw);
  fz = Math.max(fz, .003); bz = Math.max(bz, .003);
  if (fz + bz > len) { const k = len / (fz + bz); fz *= k; bz *= k; }
  const pts = [];
  const arc = (cx, cz, rx, rz, a0) => { for (let i = 0; i < n; i++) { const a = a0 + i / (n - 1) * Math.PI / 2; pts.push([dx + cx + Math.cos(a) * rx, cz + Math.sin(a) * rz]); } };
  arc(hw - fx, zf - fz, fx, fz, 0);
  arc(-(hw - fx), zf - fz, fx, fz, Math.PI / 2);
  arc(-(hw - bx), zr + bz, bx, bz, Math.PI);
  arc(hw - bx, zr + bz, bx, bz, Math.PI * 1.5);
  return pts;
}
// 2D convex hull (monotone chain), CCW.
function hull2(pts) {
  const p = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], up = [];
  for (const q of p) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
  for (let i = p.length - 1; i >= 0; i--) { const q = p[i]; while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); }
  return lo.slice(0, -1).concat(up.slice(0, -1));
}
const circHull = (cs, add) => hull2(cs.flatMap(([z, y, r]) => Array.from({ length: 28 }, (_, i) => [z + Math.cos(i / 28 * Math.PI * 2) * (r + add), y + Math.sin(i / 28 * Math.PI * 2) * (r + add)])));
const rect = (x0, x1, z0, z1) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
const ngon = (w, l, n, zoff = 0, fr = 1) => Array.from({ length: n }, (_, i) => {
  const a = i / n * Math.PI * 2; const z = Math.cos(a) * l / 2; return [Math.sin(a) * w / 2 * (z > 0 ? fr : 1), z + zoff];
});

function stadium(len, r) {
  const s = new THREE.Shape(), a = len / 2 - r;
  s.moveTo(-a, -r); s.lineTo(a, -r); s.absarc(a, 0, r, -Math.PI / 2, Math.PI / 2, false);
  s.lineTo(-a, r); s.absarc(-a, 0, r, Math.PI / 2, Math.PI * 1.5, false);
  return s;
}

// ─────────────── materials ───────────────
const texCache = {};
function camoTex(a, b, pat, seed) {
  const k = a + '_' + b + '_' + pat; if (texCache[k]) return texCache[k];
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
  const ca = new THREE.Color(a), cb = new THREE.Color(b);
  g.fillStyle = '#' + ca.getHexString(); g.fillRect(0, 0, 256, 256);
  let s = seed || 7; const R = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  if (pat) { g.fillStyle = '#' + cb.getHexString(); for (let i = 0; i < 14; i++) { g.beginPath(); g.ellipse(R() * 256, R() * 256, 20 + R() * 40, 10 + R() * 24, R() * 3, 0, 6.3); g.fill(); } }
  // weathering
  for (let i = 0; i < 2500; i++) { g.fillStyle = `rgba(${R() < .5 ? '0,0,0' : '255,255,240'},${R() * .05})`; g.fillRect(R() * 256, R() * 256, 2 + R() * 4, 2 + R() * 4); }
  g.fillStyle = 'rgba(90,70,40,.12)'; g.fillRect(0, 200, 256, 56);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(.35, .35); t.colorSpace = THREE.SRGBColorSpace;
  return (texCache[k] = t);
}
const std = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: .8, metalness: .15, ...o });
const DARK = std(0x22262b, { roughness: .9 }), RUBBER = std(0x16181b, { roughness: .95 }), STEEL = std(0x5c636b, { metalness: .5, roughness: .5 }),
  GLASS = std(0x22384a, { roughness: .1, metalness: .3, transparent: true, opacity: .8 });

// Materials created independently with identical render properties can share a
// geometry batch. Texture identity and shader-affecting flags remain part of the key.
function vehicleMaterialBatchKey(material) {
  const colorKey = (value) => value && typeof value.getHex === 'function' ? value.getHex() : '';
  const textureKey = (name) => material[name]?.uuid || '';
  const vectorKey = (name) => {
    const value = material[name];
    return value && Number.isFinite(value.x) && Number.isFinite(value.y)
      ? value.x + ',' + value.y : '';
  };
  return [
    material.type,
    colorKey(material.color), colorKey(material.emissive), colorKey(material.specular),
    material.roughness, material.metalness, material.emissiveIntensity,
    material.envMapIntensity, material.opacity, material.transparent,
    material.alphaTest, material.side, material.blending,
    material.blendSrc, material.blendDst, material.blendEquation,
    material.depthTest, material.depthWrite, material.colorWrite,
    material.vertexColors, material.flatShading, material.wireframe,
    material.wireframeLinewidth, material.toneMapped, material.dithering,
    material.polygonOffset, material.polygonOffsetFactor, material.polygonOffsetUnits,
    material.premultipliedAlpha, material.alphaToCoverage,
    vectorKey('normalScale'), vectorKey('clearcoatNormalScale'),
    ...['map', 'alphaMap', 'aoMap', 'lightMap', 'emissiveMap', 'bumpMap',
      'normalMap', 'displacementMap', 'roughnessMap', 'metalnessMap',
      'envMap', 'specularMap'].map(textureKey)
  ].map((value) => value === undefined || value === null ? '' : String(value)).join('|');
}

let trackTex;
function getTrackTex() {
  if (trackTex) return trackTex;
  const c = document.createElement('canvas'); c.width = 64; c.height = 32; const g = c.getContext('2d');
  g.fillStyle = '#2b2e31'; g.fillRect(0, 0, 64, 32);
  for (let i = 0; i < 4; i++) { g.fillStyle = '#4a4f55'; g.fillRect(i * 16 + 2, 2, 11, 28); g.fillStyle = '#1a1c1e'; g.fillRect(i * 16 + 13, 0, 3, 32); g.fillStyle = '#5d636a'; g.fillRect(i * 16 + 5, 13, 5, 6); }
  trackTex = new THREE.CanvasTexture(c); trackTex.wrapS = trackTex.wrapT = THREE.RepeatWrapping; trackTex.colorSpace = THREE.SRGBColorSpace;
  return trackTex;
}

// ─────────────── builder context ───────────────
class Ctx {
  constructor(name, camo) {
    this.spec = VEH[name]; this.name = name;
    this.root = new THREE.Group(); this.root.name = name;
    this.armor = []; this.modules = []; this.ext = []; this.wheels = []; this.tracks = [];
    const cm = CAMO[camo] || CAMO[0];
    const fac = this.spec.nat === 'USSR' ? [0x4b5a35, 0x3a4628, 1] : [0x6e6a45, 0x5a5636, 0];
    const a = cm.a ?? fac[0], b = cm.b ?? fac[1], pat = cm.a ? cm.pat : fac[2];
    this.body = std(0xffffff, { map: camoTex(a, b, pat, 11) });
    this.acc = std(new THREE.Color(a).multiplyScalar(.78).getHex(), { map: camoTex(a, b, pat, 23) });
  }
  mesh(parent, geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
    const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz);
    m.castShadow = true; m.receiveShadow = true; parent.add(m); this.ext.push(m); return m;
  }
  // Armor plate. mm can be a number or {f,s,r,t,b}. frame = 'hull' | 'turret'.
  armorM(parent, geo, mat, mm, nm, frame = 'hull', x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
    const m = this.mesh(parent, geo, mat, x, y, z, rx, ry, rz);
    m.userData.armor = { mm, nm, frame }; this.armor.push(m); return m;
  }
  module(parent, kind, nm, size, pos, specs = {}, extra = {}) {
    const def = MOD[kind];
    const hb = new THREE.Mesh(new THREE.BoxGeometry(...size), new THREE.MeshBasicMaterial({ visible: false }));
    hb.position.set(...pos); parent.add(hb);
    const vis = new THREE.Group(); vis.position.set(...pos); vis.visible = false; parent.add(vis);
    const mat = new THREE.MeshStandardMaterial({ color: def.col, roughness: .55, metalness: .2, emissive: def.col, emissiveIntensity: .25 });
    buildModuleVis(vis, kind, size, mat, this.name);
    const mod = { id: this.modules.length, kind, nm, hp: def.hp * (extra.hpMul || 1), max: def.hp * (extra.hpMul || 1), hb, vis, mat, specs, size, pos, parent, ...extra };
    hb.userData.mod = mod; this.modules.push(mod); return mod;
  }
}


function mergeModuleVisualMeshes(group, material) {
  const meshes = group.children.filter((object) =>
    object && object.isMesh && object.geometry && object.material === material &&
    !object.isSkinnedMesh && !object.isInstancedMesh
  );
  if (meshes.length < 2) return;

  const geometries = [];
  let merged = null;
  try {
    for (const source of meshes) {
      source.updateMatrix();
      const geometry = source.geometry.clone();
      geometry.applyMatrix4(source.matrix);
      geometries.push(geometry);
    }
    merged = mergeGeometries(geometries, false);
  } catch (error) {
    console.warn('Could not merge internal module visuals:', error);
  }
  if (!merged) {
    for (const geometry of geometries) geometry.dispose();
    return;
  }

  for (const geometry of geometries) geometry.dispose();
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  const visual = new THREE.Mesh(merged, material);
  visual.name = 'Merged internal module visual';
  visual.castShadow = false;
  visual.receiveShadow = false;
  visual.raycast = () => {};
  for (const source of meshes) group.remove(source);
  group.add(visual);

  const stillUsed = new Set();
  group.traverse((object) => {
    if (object.isMesh && object.geometry) stillUsed.add(object.geometry);
  });
  const disposed = new Set();
  for (const source of meshes) {
    if (!stillUsed.has(source.geometry) && !disposed.has(source.geometry)) {
      source.geometry.dispose();
      disposed.add(source.geometry);
    }
  }
}

function buildModuleVis(g, kind, [w, h, d], mat, vehicleName) {
  const add = (geo, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, m = mat) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); g.add(o); return o; };
  if (kind === 'crew') {
    add(new THREE.CapsuleGeometry(Math.min(w, d) * .3, h * .35, 4, 8), 0, -h * .05, 0);
    add(new THREE.SphereGeometry(Math.min(w, d) * .24, 10, 8), 0, h * .38, 0);
    add(new THREE.BoxGeometry(w * .55, h * .14, d * .55), 0, -h * .42, d * .18);
  } else if (kind === 'engine') {
    add(new THREE.BoxGeometry(w * .8, h * .6, d * .9), 0, -h * .15, 0);
    for (let i = 0; i < 4; i++) [-1, 1].forEach((s) => add(new THREE.BoxGeometry(w * .22, h * .3, d * .18), s * w * .25, h * .28, -d * .33 + i * d * .22, 0, 0, s * .4));
    add(new THREE.CylinderGeometry(h * .18, h * .18, w * .9, 10), 0, -h * .1, d * .5, 0, 0, Math.PI / 2);
  } else if (kind === 'launcher') {
    if (vehicleName === 'BMP-1' || vehicleName === 'BMP-2') {
      // One fixed, non-functional display tube for the BMP launcher X-ray.
      const r = Math.min(w * .27, h * .42);
      add(new THREE.CapsuleGeometry(r, d * .72, 4, 10), 0, 0, 0, Math.PI / 2);
      add(new THREE.CylinderGeometry(r * 1.08, r * 1.08, w * .12, 10).rotateX(Math.PI / 2),
        0, 0, d * .28);
    } else {
      // Three non-functional, capsule-shaped display pods for the ZT3 X-ray.
      const r = Math.min(w / 3 * .28, h * .28);
      const bodyLen = vehicleName === 'Ratel ZT3' ? d * .88 : d * .52;
      for (let i = 0; i < 3; i++) {
        const x = (i - 1) * w * .30;
        add(new THREE.CapsuleGeometry(r, bodyLen, 4, 10), x, 0, 0, Math.PI / 2);
      }
    }
  } else if (kind === 'ammo') {
    const nx = Math.max(1, Math.round(w / .16)), nz = Math.max(1, Math.round(d / .16)), r = Math.min(w / nx, d / nz) * .38;
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
      add(new THREE.CylinderGeometry(r, r, h * .9, 8), -w / 2 + (i + .5) * w / nx, 0, -d / 2 + (j + .5) * d / nz);
      add(new THREE.ConeGeometry(r, h * .2, 8), -w / 2 + (i + .5) * w / nx, h * .5, -d / 2 + (j + .5) * d / nz);
    }
  } else if (kind === 'breech' || kind === 'mgBreech') {
    add(new THREE.BoxGeometry(w, h, d * .7), 0, 0, -d * .1);
    add(new THREE.CylinderGeometry(w * .3, w * .3, d, 10), 0, 0, d * .1, Math.PI / 2);
  } else if (kind === 'barrel' || kind === 'mgBarrel') {
    const r = Math.max(.018, Math.min(w * .22, h * .22));
    add(new THREE.CylinderGeometry(r, r, d * .96, 12).rotateX(Math.PI / 2), 0, 0, 0);
    add(new THREE.TorusGeometry(r * 1.22, r * .22, 6, 12), 0, 0, d * .45);
  } else if (kind === 'wheel') {
    add(new THREE.CylinderGeometry(h / 2, h / 2, w, 14), 0, 0, 0, 0, 0, Math.PI / 2);
  } else if (kind === 'fuel') {
    add(new THREE.BoxGeometry(w * .95, h * .95, d * .95));
    add(new THREE.CylinderGeometry(.05, .05, .1, 8), w * .2, h * .52, d * .3);
  } else if (kind === 'trans') {
    add(new THREE.BoxGeometry(w * .7, h * .8, d * .8));
    [-1, 1].forEach((s) => add(new THREE.CylinderGeometry(h * .3, h * .3, w * .2, 12), s * w * .42, 0, 0, 0, 0, Math.PI / 2));
  } else if (kind === 'tdrive' || kind === 'hdrive') {
    add(new THREE.CylinderGeometry(Math.min(w, d) * .45, Math.min(w, d) * .45, h, 12));
  } else if (kind === 'rotor') {
    add(new THREE.CylinderGeometry(w * .3, w * .4, h, 12));
  } else add(new THREE.BoxGeometry(w, h, d));
  // A single module keeps its individual damage colour while drawing all of its
  // decorative sub-parts in one mesh (especially useful for large ammo racks).
  mergeModuleVisualMeshes(g, mat);
}

// ─────────────── ground vehicles ───────────────
// Hull recipes per style. Tracked: lt = track-guard line (fraction of H), lf/lr = belly setback front/rear,
// nf/nr = setback at the track-guard line, g/rs = glacis and rear setback at the roof, ss = side slope inset,
// wide = upper hull spans the tracks (else narrow hull with fender shelves), mid = [height fraction, front setback, side inset].
const THULL = {
  // Original SA Tank Battle visual profiles; deliberately broad fictional silhouettes.
  zaScout: { lt: .55, lf: .28, lr: .24, nf: .025, nr: .05, g: .70, ss: .045, rs: .22, wide: 0 },
  zaLight: { lt: .48, lf: .42, lr: .30, nf: .035, nr: .06, g: .88, ss: .14, rs: .28, wide: 1 },
  zaMedium: { lt: .46, lf: .54, lr: .34, nf: .04, nr: .07, g: 1.08, ss: .12, rs: .30, wide: 1, mid: [.42, .56, .035] },
  zaMBT: { lt: .48, lf: .58, lr: .34, nf: .04, nr: .07, g: 1.18, ss: .10, rs: .29, wide: 1, mid: [.46, .62, .035] },
  zaHeavy: { lt: .50, lf: .62, lr: .40, nf: .035, nr: .075, g: 1.12, ss: .08, rs: .34, wide: 1, mid: [.48, .60, .025] },
  zaModern: { lt: .48, lf: .55, lr: .36, nf: .035, nr: .06, g: 1.32, ss: .11, rs: .28, wide: 1, mid: [.52, .78, .04] },

  centurion: { lt: .5, lf: .7, lr: .35, nf: .06, nr: .1, g: 0.95, ss: .05, rs: .3, wide: 1, mid: [.42, .5, .02] },
  olifantB: { lt: .5, lf: .7, lr: .35, nf: .06, nr: .1, g: 1.0, ss: .05, rs: .3, wide: 1, mid: [.42, .55, .02] },
  olifant2: { lt: .5, lf: .7, lr: .35, nf: .06, nr: .1, g: 1.0, ss: .05, rs: .3, wide: 1, mid: [.42, .55, .02] },
  ttd: { lt: .5, lf: .55, lr: .35, nf: .04, nr: .1, g: 1.3, ss: .06, rs: .25, wide: 1 },
  pt76: { lt: .52, lf: .95, lr: .25, nf: .02, nr: .05, g: .95, ss: .22, rs: .18, wide: 1 },
  bmp: { lt: .4, lf: .45, lr: .2, nf: .02, nr: .03, g: 2.35, ss: .32, rs: .12, wide: 1, mid: [.5, 1.0, .03] },
  bmp2: { lt: .4, lf: .45, lr: .2, nf: .02, nr: .03, g: 2.35, ss: .32, rs: .12, wide: 1, mid: [.5, 1.0, .03] },
  t34: { lt: .4, lf: .62, lr: .45, nf: .02, nr: .03, g: 1.3, ss: .4, rs: .45, wide: 1 },
  t54: { lt: .42, lf: .45, lr: .35, nf: .03, nr: .05, g: 1.05, ss: .04, rs: .3, wide: 0 },
  t55: { lt: .42, lf: .45, lr: .35, nf: .03, nr: .05, g: 1.05, ss: .04, rs: .3, wide: 0 },
  t62: { lt: .42, lf: .45, lr: .35, nf: .03, nr: .05, g: 1.1, ss: .04, rs: .3, wide: 0 },
  t72: { lt: .42, lf: .4, lr: .35, nf: .03, nr: .05, g: 1.45, ss: .04, rs: .25, wide: 0 },
  is2: { lt: .5, lf: .6, lr: .4, nf: .03, nr: .08, g: 1.05, ss: .32, rs: .55, wide: 1 },
  sherman: { lt: .36, lf: .45, lr: .3, nf: .03, nr: .05, g: 1.05, ss: .16, rs: .3, wide: 1, lc: 1, mid: [.48, .50, .08] },
  comet: { lt: .46, lf: .5, lr: .35, nf: .06, nr: .08, g: .62, ss: .04, rs: .3, wide: 1, mid: [.3, .15, .01] },
  t26: { lt: .58, lf: .25, lr: .25, nf: .02, nr: .05, g: .68, ss: .03, rs: .20, wide: 0 },
  shilka: { lt: .45, lf: .95, lr: .2, nf: .02, nr: .05, g: 1.15, ss: .22, rs: .15, wide: 1 },
  amx13: { lt: .45, lf: .55, lr: .2, nf: .02, nr: .04, g: 1.3, ss: .12, rs: .1, wide: 1 },
    chieftain: {
    lt: .47,
    lf: .58,
    lr: .32,
    nf: .04,
    nr: .08,
    g: 1.55,
    ss: .08,
    rs: .24,
    wide: 1,
    mid: [.34, .98, .03]
  },
  m24: { lt: .42, lf: .45, lr: .3, nf: .03, nr: .05, g: .9, ss: .15, rs: .3, wide: 1 },
  m26: { lt: .45, lf: .5, lr: .35, nf: .03, nr: .06, g: 1.05, ss: .1, rs: .35, wide: 1 },
  patton: { lt: .5, lf: .6, lr: .45, nf: .3, nr: .25, g: 1.05, ss: .12, rs: .45, wide: 1 },
  amx30: { lt: .45, lf: .5, lr: .3, nf: .03, nr: .05, g: 1.35, ss: .1, rs: .3, wide: 1 },
  m55: { lt: .5, lf: .72, lr: .2, nf: .04, nr: .06, g: .94, ss: .06, rs: .2, wide: 1, mid: [.38, .82, .03] },
};

// Individual non-functional hull silhouettes for the twenty new South African tank designs.
// They reuse the same general vehicle builder, but each one gets its own hull proportions.
const ZA_CONCEPT_TANK_HULLS = Object.freeze({
  'Kokerboom Mk.I': { ...THULL.zaScout, lt: .54, lf: .31, lr: .25, nf: .03, nr: .055, g: .76, ss: .04, rs: .21 },
  'Rooibok Mk.I': { ...THULL.zaScout, lt: .52, lf: .34, lr: .28, nf: .035, nr: .06, g: .73, ss: .055, rs: .23 },
  'Gemsbok Mk.I': { ...THULL.zaLight, lt: .47, lf: .45, lr: .31, nf: .03, nr: .055, g: .91, ss: .15, rs: .29 },
  'Protea Mk.I': { ...THULL.zaMedium, lt: .45, lf: .57, lr: .36, nf: .045, nr: .075, g: 1.04, ss: .13, rs: .32 },
  'Lynx Mk.I': { ...THULL.zaScout, lt: .50, lf: .37, lr: .29, nf: .025, nr: .055, g: .82, ss: .08, rs: .25 },
  'Kestrel Tank Mk.II': { ...THULL.zaMedium, lt: .47, lf: .56, lr: .35, nf: .04, nr: .07, g: 1.12, ss: .11, rs: .31 },
  'Bushbuck Mk.II': { ...THULL.zaMedium, lt: .46, lf: .59, lr: .36, nf: .03, nr: .065, g: 1.02, ss: .14, rs: .30 },
  'Maroela Mk.II': { ...THULL.zaHeavy, lt: .51, lf: .64, lr: .42, nf: .04, nr: .08, g: 1.16, ss: .075, rs: .36 },
  'Sundew Mk.II': { ...THULL.zaMedium, lt: .44, lf: .58, lr: .37, nf: .035, nr: .07, g: 1.18, ss: .10, rs: .31 },
  'Veldtiger Mk.III': { ...THULL.zaMBT, lt: .49, lf: .61, lr: .38, nf: .035, nr: .075, g: 1.24, ss: .095, rs: .30 },
  'Highveld Mk.III': { ...THULL.zaMBT, lt: .47, lf: .56, lr: .36, nf: .04, nr: .065, g: 1.12, ss: .12, rs: .28 },
  'Thornveld Mk.III': { ...THULL.zaMedium, lt: .45, lf: .60, lr: .35, nf: .04, nr: .065, g: 1.09, ss: .13, rs: .29 },
  'Dassie Heavy Mk.III': { ...THULL.zaHeavy, lt: .52, lf: .66, lr: .43, nf: .035, nr: .08, g: 1.08, ss: .065, rs: .37 },
  'Kalahari MBT Mk.IV': { ...THULL.zaModern, lt: .46, lf: .60, lr: .37, nf: .035, nr: .065, g: 1.37, ss: .12, rs: .29 },
  'Aardwolf Concept Mk.IV': { ...THULL.zaHeavy, lt: .51, lf: .65, lr: .42, nf: .03, nr: .075, g: 1.18, ss: .07, rs: .35 },
  'Umkhombe Mk.IV': { ...THULL.zaModern, lt: .47, lf: .57, lr: .38, nf: .03, nr: .07, g: 1.29, ss: .10, rs: .30 },
  'Ndlovu MBT Mk.V': { ...THULL.zaModern, lt: .45, lf: .62, lr: .39, nf: .035, nr: .07, g: 1.42, ss: .115, rs: .31 },
  'Aardwolf Heavy Mk.V': { ...THULL.zaHeavy, lt: .53, lf: .68, lr: .45, nf: .03, nr: .08, g: 1.20, ss: .055, rs: .38 },
  'Black Rhino Mk.V': { ...THULL.zaHeavy, lt: .50, lf: .67, lr: .41, nf: .035, nr: .075, g: 1.15, ss: .08, rs: .35 },
  'Kudu Prime Mk.V': { ...THULL.zaModern, lt: .46, lf: .59, lr: .37, nf: .03, nr: .065, g: 1.34, ss: .095, rs: .30 },
  'Karoo AA Mk.II': { ...THULL.shilka, lt: .44, lf: .91, lr: .24, nf: .025, nr: .055, g: 1.12, ss: .20, rs: .18 },
  'Rooiveld SPAA Mk.IV': { ...THULL.shilka, lt: .46, lf: .90, lr: .25, nf: .025, nr: .06, g: 1.18, ss: .18, rs: .20 },
  // Dedicated display silhouettes for the tracked museum vehicles.
  'Skokiaan': { ...THULL.centurion, lt: .50, lf: .68, lr: .36, nf: .055, nr: .095, g: .94, ss: .055, rs: .31, wide: 1, mid: [.42, .52, .025] },
  'T6 Turret': { ...THULL.centurion, lt: .49, lf: .60, lr: .38, nf: .045, nr: .09, g: 1.02, ss: .07, rs: .29, wide: 1, mid: [.45, .58, .03] }
});

const ZA_CONCEPT_TANK_FINISH = Object.freeze({
  'Kokerboom Mk.I': 'compact',
  'Rooibok Mk.I': 'compact',
  'Gemsbok Mk.I': 'cast',
  'Protea Mk.I': 'rounded',
  'Lynx Mk.I': 'angular',
  'Kestrel Tank Mk.II': 'medium',
  'Bushbuck Mk.II': 'sloped',
  'Maroela Mk.II': 'heavy',
  'Sundew Mk.II': 'low',
  'Veldtiger Mk.III': 'angular',
  'Highveld Mk.III': 'cast',
  'Thornveld Mk.III': 'rounded',
  'Dassie Heavy Mk.III': 'heavy',
  'Kalahari MBT Mk.IV': 'modern',
  'Aardwolf Concept Mk.IV': 'faceted',
  'Umkhombe Mk.IV': 'modern',
  'Ndlovu MBT Mk.V': 'modern',
  'Aardwolf Heavy Mk.V': 'heavy',
  'Black Rhino Mk.V': 'faceted',
  'Kudu Prime Mk.V': 'low',
  'Kudu Scout Mk.I': 'compact',
  'Bergkat AA Mk.I': 'support',
  'Karoo AA Mk.II': 'support',
  'Rooiveld SPAA Mk.IV': 'support',
  'Mamba IFV Mk.V': 'ifv',
  'Korhaan SPAA Mk.V': 'support',
  'SARC Mk VI': 'scout',
  'Cheetah Mk.I': 'scout',
  'Cheetah Mk.II': 'scout',
  'Bismarck': 'heavy',
  'Rooikat MTTD': 'demonstrator',
  'Concept 1': 'armoured-car',
  'Concept 2': 'armoured-car',
  'Concept 3': 'carrier',
  'Skokiaan': 'tracked',
  'G6 Rhino': 'artillery-carrier',
  'T6 Turret': 'tracked-project',
  'T5-52 Condor': 'truck-carrier',
  'Cactus': 'support',
  'Ystervark': 'support',
  'ZA-35': 'wheeled-support'
});

// Extra mesh dressing is display-only: no added hitboxes, armour plates, weapon parts or collision.
function addZAConceptTankFinish(c, hull, turret, topY, lowerTop, turretH, turretL, turretW) {
  const S = c.spec, M = S.m;
  if (ZA_REBUILT_PROTOTYPES.has(c.name)) return;
  if (S.nat !== 'ZA' || S.gameOnlyStats !== true || !ZA_CONCEPT_TANK_FINISH[c.name]) return;

  const L = M.L, W = M.W, H = M.H;
  const rank = Math.max(1, Number(S.rank) || 1);
  const finish = ZA_CONCEPT_TANK_FINISH[c.name];
  const hullAdd = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) =>
    c.mesh(hull, geo, mat, x, y, z, rx, ry, rz);
  const turretAdd = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) =>
    c.mesh(turret, geo, mat, x, y, z, rx, ry, rz);

  // Low-profile rear deck grilles, each model with a slightly different layout.
  const ventCount = finish === 'heavy' ? 6 : finish === 'compact' ? 3 : 4;
  const ventW = Math.min(W * (finish === 'heavy' ? .42 : .34), 1.15);
  const ventL = Math.min(L * .19, finish === 'low' ? .48 : .72);
  const ventZ = -L * .31;
  hullAdd(box(ventW, .025, ventL), DARK, 0, topY + .014, ventZ);
  for (let i = 0; i < ventCount; i++) {
    const z = ventZ - ventL * .39 + (ventL * .78) * i / Math.max(1, ventCount - 1);
    hullAdd(box(ventW * .88, .018, .025), STEEL, 0, topY + .033, z);
  }

  // Side service panels, hinge strips and visible fasteners along both fenders.
  const panelCount = finish === 'heavy' ? 5 : finish === 'compact' ? 3 : 4;
  const panelH = Math.min(.30, H * .28);
  const panelW = Math.min(L * .115, .72);
  [-1, 1].forEach((side) => {
    const outerX = side * (W / 2 + .045);
    for (let i = 0; i < panelCount; i++) {
      const z = -L * .34 + (L * .68) * i / Math.max(1, panelCount - 1);
      const y = lowerTop + panelH * .48;
      hullAdd(box(.045, panelH, panelW), c.acc, outerX, y, z);
      hullAdd(box(.016, .022, panelW * .78), DARK, side * (W / 2 + .071), y + panelH * .32, z);
      for (const edge of [-1, 1]) {
        hullAdd(new THREE.SphereGeometry(.018, 6, 5), STEEL,
          side * (W / 2 + .075), y + panelH * .23, z + edge * panelW * .34);
      }
    }

    // External grab rail and a small rear marker lamp.
    hullAdd(box(.035, .035, L * .24), STEEL,
      side * (W / 2 + .07), lowerTop + panelH + .08, -L * .12);
    hullAdd(box(.12, .10, .045), DARK, side * W * .34, lowerTop + .12, -L / 2 - .018);
    hullAdd(box(.075, .06, .025), GLASS, side * W * .34, lowerTop + .12, -L / 2 - .045);
  });

  // Paired towing eyes at the front edge and distinct bow light housings.
  [-1, 1].forEach((side) => {
    hullAdd(new THREE.TorusGeometry(.07, .016, 6, 12), STEEL,
      side * W * .30, lowerTop + .10, L / 2 + .035, Math.PI / 2);
    const lampX = side * W * .31;
    hullAdd(box(.15, .105, .055), DARK, lampX, lowerTop + H * .60, L / 2 - .08);
    hullAdd(box(.095, .06, .022), GLASS, lampX, lowerTop + H * .60, L / 2 - .045);
  });

  // Turret roof fittings and side stowage are deliberately non-functional.
  const sideX = turretW / 2 + .035;
  const packH = Math.max(.12, turretH * (finish === 'heavy' ? .28 : .20));
  [-1, 1].forEach((side) => {
    turretAdd(box(.07, packH, turretL * .35), c.acc,
      side * sideX, turretH * .38, -turretL * .12);
    turretAdd(box(.018, .025, turretL * .28), DARK,
      side * (sideX + .042), turretH * .50, -turretL * .12);
    for (let i = 0; i < 3; i++) {
      turretAdd(box(.025, .035, .045), STEEL,
        side * (sideX + .052), turretH * (.27 + i * .09), -turretL * .24 + i * .12);
    }
  });

  // Two roof access covers and a shallow rear storage block.
  [-1, 1].forEach((side) => {
    const x = side * turretW * .22;
    turretAdd(box(turretW * .20, .025, turretL * .18), DARK, x, turretH + .014, -turretL * .20);
    turretAdd(box(turretW * .16, .018, turretL * .14), c.acc, x, turretH + .028, -turretL * .20);
  });
  turretAdd(box(turretW * .42, turretH * .18, .13), c.acc,
    0, turretH * .27, -turretL * .52);
  turretAdd(box(turretW * .48, .035, .045), STEEL,
    0, turretH * .38, -turretL * .54);

  // A different upper-surface character for each broad visual family.
  if (finish === 'angular' || finish === 'faceted' || finish === 'modern') {
    [-1, 1].forEach((side) => {
      turretAdd(box(turretW * .34, turretH * .32, .10), c.acc,
        side * turretW * .36, turretH * .58, turretL * .22, 0, 0, side * .10);
    });
    if (finish === 'modern' || finish === 'faceted') {
      turretAdd(box(turretW * .48, .055, .12), DARK, 0, turretH + .035, turretL * .06);
    }
  } else if (finish === 'cast' || finish === 'rounded') {
    [-1, 1].forEach((side) => {
      turretAdd(new THREE.SphereGeometry(.10, 8, 6), STEEL,
        side * turretW * .43, turretH * .43, turretL * .24);
    });
  } else if (finish === 'heavy') {
    [-1, 1].forEach((side) => {
      turretAdd(box(turretW * .19, turretH * .34, turretL * .42), c.acc,
        side * (turretW * .47 + .035), turretH * .42, -turretL * .08);
    });
    turretAdd(box(turretW * .58, turretH * .22, .18), c.acc, 0, turretH * .32, -turretL * .50);
  } else if (finish === 'low' || finish === 'compact') {
    [-1, 1].forEach((side) => {
      turretAdd(box(.055, turretH * .18, turretL * .30), DARK,
        side * (turretW * .48 + .025), turretH * .34, -turretL * .05);
    });
  } else {
    turretAdd(box(turretW * .3, .025, turretL * .12), DARK,
      0, turretH + .02, -turretL * .18);
  }
}

// Wheeled: bw = belly width factor, bf/br = belly setback, lt = waist height, wf/wr = waist setback,
// cf/cr = plan-view nose and tail chamfer, tf/tr = roof setback, ss = side slope inset.
const WHULL = {
  marmon: { bw: .72, bf: .6, br: .35, lt: .5, wf: .05, wr: .1, cf: [.35, .35], cr: [.18, .15], tf: 1.25, tr: .35, ss: .28 },
  eland: { bw: .6, bf: .85, br: .45, lt: .52, wf: .02, wr: .05, cf: [.55, .6], cr: [.25, .2], tf: .95, tr: .3, ss: .22 },
     ratel: {
    bw: .78,
    bf: 1.05,
    br: .35,
    lt: .48,
    // Shift the entire upper front plate 0.30 m rearward while preserving
    // its existing 4-degree increase in backward recline.
    wf: .34,
    wr: .05,
    cf: [.28, .24],
    cr: [.1, .1],
    tf: 2.484,
    tr: .05,
    ss: .40
  },

  zt3: {
    bw: .78,
    // Use the Ratel's lower and upper front profile; keep the ZT3 rear.
    bf: 1.05,
    br: .35,
    lt: .48,
    wf: .34,
    wr: .05,
    cf: [.28, .24],
    cr: [.1, .1],
    tf: 2.484,
    tr: .12,
    ss: .15
  },
  rooikat: { bw: .68, bf: 1.5, br: .55, lt: .5, wf: .02, wr: .05, cf: [.85, .75], cr: [.22, .2], tf: 1.55, tr: .3, ss: .32 },
  badger: { bw: .72, bf: 1.0, br: .4, lt: .48, wf: .02, wr: .05, cf: [.45, .35], cr: [.12, .1], tf: 1.4, tr: .12, ss: .22 },
  ebr: { bw: .6, bf: .9, br: .9, lt: .5, wf: .02, wr: .02, cf: [.55, .6], cr: [.55, .6], tf: 1.0, tr: 1.0, ss: .2 },
  brdm: { bw: .62, bf: 1.25, br: .6, lt: .5, wf: .02, wr: .1, cf: [.65, .6], cr: [.32, .28], tf: 1.25, tr: .55, ss: .34 },
  // Fictional, non-technical visual profiles: intentionally distinct body silhouettes.
  concept1: { bw: .76, bf: .78, br: .42, lt: .46, wf: .12, wr: .05, cf: [.42, .38], cr: [.12, .1], tf: 1.28, tr: .22, ss: .24 },
  concept2: { bw: .68, bf: .92, br: .48, lt: .5, wf: .03, wr: .04, cf: [.62, .58], cr: [.22, .18], tf: 1.02, tr: .28, ss: .3 },
  concept3: { bw: .8, bf: .76, br: .38, lt: .52, wf: .18, wr: .04, cf: [.3, .28], cr: [.1, .1], tf: 1.42, tr: .18, ss: .14 },
  // Lower, more locomotive-like truck silhouette: shorter upright cab, compact bonnet, long rear deck.
  bosvark: { bw: .90, bf: .30, br: .16, lt: .46, wf: .72, wr: .88, cf: [.20, .18], cr: [.06, .06], tf: 1.00, tr: .82, ss: .04 },
};

// Per-vehicle wheeled hull profiles for the newer South African scout / IFV line.
const ZA_CONCEPT_WHEELED_HULLS = Object.freeze({
  'Kudu Scout Mk.I': { ...WHULL.concept1, lt: .45, wf: .16, tf: 1.18, ss: .19, cf: [.46, .40], cr: [.14, .11] },
  'Mamba IFV Mk.V': { ...WHULL.badger, lt: .49, wf: .05, tf: 1.32, ss: .24, cf: [.48, .38], cr: [.14, .12] },

  // Individual, non-functional body silhouettes for the fifteen museum vehicles.
  // These values shape only the visible hull shell; they do not affect combat or handling.
  'SARC Mk VI': { ...WHULL.marmon, bw: .76, bf: .68, br: .42, lt: .50, wf: .07, wr: .11, cf: [.36, .34], cr: [.18, .15], tf: 1.18, tr: .34, ss: .23 },
  'Cheetah Mk.I': { ...WHULL.rooikat, bw: .75, bf: 1.22, br: .50, lt: .49, wf: .08, wr: .07, cf: [.62, .55], cr: [.21, .18], tf: 1.42, tr: .26, ss: .28 },
  'Cheetah Mk.II': { ...WHULL.rooikat, bw: .78, bf: 1.30, br: .48, lt: .50, wf: .06, wr: .06, cf: [.68, .60], cr: [.20, .18], tf: 1.50, tr: .24, ss: .29 },
  'Bismarck': { ...WHULL.rooikat, bw: .84, bf: 1.34, br: .53, lt: .52, wf: .05, wr: .06, cf: [.70, .64], cr: [.22, .20], tf: 1.52, tr: .27, ss: .27 },
  'Concept 1': { ...WHULL.concept1, bw: .74, bf: .76, br: .44, lt: .46, wf: .12, wr: .05, cf: [.42, .38], cr: [.12, .10], tf: 1.28, tr: .22, ss: .22 },
  'Concept 2': { ...WHULL.concept2, bw: .70, bf: .92, br: .48, lt: .49, wf: .04, wr: .05, cf: [.62, .58], cr: [.22, .18], tf: 1.05, tr: .28, ss: .29 },
  'Concept 3': { ...WHULL.concept3, bw: .80, bf: .76, br: .40, lt: .52, wf: .18, wr: .04, cf: [.30, .28], cr: [.10, .10], tf: 1.42, tr: .18, ss: .13 },
  'G6 Rhino': { ...WHULL.badger, bw: .86, bf: 1.35, br: .58, lt: .53, wf: .07, wr: .12, cf: [.68, .60], cr: [.24, .20], tf: 1.62, tr: .48, ss: .24 },
  'T5-52 Condor': { ...WHULL.bosvark, bw: .90, bf: .28, br: .18, lt: .45, wf: .70, wr: .82, cf: [.20, .18], cr: [.08, .07], tf: 1.00, tr: .78, ss: .04 },
  'Cactus': { ...WHULL.bosvark, bw: .92, bf: .32, br: .16, lt: .45, wf: .76, wr: .88, cf: [.20, .18], cr: [.07, .06], tf: .98, tr: .82, ss: .035 },
  'Ystervark': { ...WHULL.bosvark, bw: .92, bf: .34, br: .18, lt: .46, wf: .78, wr: .88, cf: [.18, .16], cr: [.08, .06], tf: 1.02, tr: .84, ss: .04 },
  'ZA-35': { ...WHULL.rooikat, bw: .82, bf: 1.22, br: .46, lt: .50, wf: .07, wr: .06, cf: [.64, .58], cr: [.20, .18], tf: 1.48, tr: .24, ss: .25 }
});

// Turret recipe row format: [yFrac, halfWidthFrac, frontFrac, rearFrac,
// frontCornerX, frontCornerZ, rearCornerX, rearCornerZ].
// Front/rear and corner values are normalized fractions; n is points per corner.
const TUR = {
  // Original, non-functional turret silhouettes for fictional SA Tank Battle designs.
  zaCompactRound: { n: 6, rows: [[0, .92, .70, .88, .72, .50, .62, .42], [.28, 1, .76, .92, .78, .54, .68, .46], [.72, .94, .68, .86, .78, .52, .66, .44], [1, .72, .46, .66, .70, .40, .55, .34]], gz: .64 },
  zaCompactRound2: { n: 6, rows: [[0, .94, .72, .90, .68, .48, .60, .42], [.34, 1, .78, .94, .74, .54, .65, .46], [.76, .90, .66, .86, .72, .48, .62, .42], [1, .68, .42, .62, .65, .36, .52, .32]], gz: .62 },
  zaCompactAngular: { n: 4, rows: [[0, .92, .72, .88, .54, .34, .30, .25], [.38, 1, .76, .94, .58, .38, .32, .26], [.82, .88, .62, .86, .50, .32, .28, .22], [1, .72, .42, .66, .42, .26, .24, .18]], gz: .61 },
  zaLowCast: { n: 5, rows: [[0, .94, .72, .92, .78, .52, .64, .44], [.30, 1, .76, .96, .82, .56, .68, .48], [.75, .88, .62, .86, .74, .48, .62, .42], [1, .62, .36, .60, .55, .32, .48, .30]], gz: .65 },
  zaMediumRound: { n: 6, rows: [[0, .94, .74, .94, .72, .52, .62, .44], [.18, 1, .78, .98, .76, .56, .66, .48], [.78, .96, .72, .92, .74, .52, .64, .44], [1, .76, .48, .72, .66, .40, .56, .36]], gz: .68 },
  zaMediumRound2: { n: 6, rows: [[0, .94, .70, .92, .68, .48, .65, .45], [.24, 1, .76, .96, .74, .52, .69, .48], [.82, .90, .62, .88, .70, .46, .64, .42], [1, .68, .40, .64, .60, .34, .52, .32]], gz: .66 },
  zaSlopedRound: { n: 5, rows: [[0, .96, .76, .96, .64, .46, .58, .40], [.35, 1, .78, .98, .68, .48, .62, .42], [.78, .92, .66, .90, .70, .48, .64, .42], [1, .68, .38, .64, .56, .30, .48, .28]], gz: .65 },
  zaLongRound: { n: 6, rows: [[0, .94, .78, 1, .68, .48, .68, .48], [.20, 1, .82, 1, .74, .54, .72, .52], [.84, .96, .78, .98, .72, .50, .70, .50], [1, .72, .48, .72, .62, .38, .58, .38]], gz: .70 },
  zaHeavyRound: { n: 6, rows: [[0, .96, .76, .98, .72, .50, .66, .46], [.24, 1, .80, 1, .78, .54, .72, .50], [.78, .98, .72, .94, .76, .50, .70, .46], [1, .76, .44, .70, .65, .36, .60, .34]], gz: .67 },
  zaHeavyRound2: { n: 6, rows: [[0, .96, .74, .98, .68, .48, .62, .44], [.30, 1, .78, 1, .74, .52, .68, .48], [.82, .92, .66, .90, .72, .46, .66, .42], [1, .70, .40, .66, .58, .32, .52, .30]], gz: .66 },
  zaLowAngular: { n: 4, rows: [[0, .96, .72, .96, .46, .32, .24, .18], [.28, 1, .76, .98, .50, .34, .28, .20], [.76, .88, .62, .88, .46, .30, .24, .18], [1, .68, .38, .62, .36, .22, .20, .14]], gz: .63 },
  zaCastRound: { n: 6, rows: [[0, .96, .76, .98, .80, .56, .70, .50], [.30, 1, .82, 1, .84, .60, .74, .54], [.80, .92, .68, .92, .78, .52, .70, .48], [1, .64, .42, .62, .58, .34, .50, .30]], gz: .68 },
  zaLowDome: { n: 6, rows: [[0, .96, .78, .98, .92, .62, .82, .56], [.32, 1, .82, 1, .94, .64, .84, .58], [.82, .88, .66, .90, .82, .54, .76, .48], [1, .56, .34, .54, .48, .26, .44, .24]], gz: .70 },
  zaAngledMedium: { n: 4, rows: [[0, .94, .72, .94, .56, .36, .28, .20], [.30, 1, .76, .98, .60, .40, .32, .22], [.82, .88, .62, .88, .50, .32, .26, .18], [1, .62, .34, .58, .40, .24, .22, .14]], gz: .63 },
  zaHeavyFaceted: { n: 3, rows: [[0, .98, .76, .98, .42, .28, .22, .14], [.36, 1, .80, 1, .44, .30, .24, .16], [.82, .94, .70, .92, .42, .26, .22, .14], [1, .70, .42, .66, .30, .18, .16, .10]], gz: .66 },
  zaModernAngled: { n: 3, rows: [[0, .98, .78, 1, .40, .28, .22, .14], [.28, 1, .82, 1, .42, .30, .24, .16], [.76, .92, .68, .94, .40, .26, .22, .14], [1, .68, .38, .64, .28, .16, .15, .10]], gz: .64 },
  zaModernLow: { n: 3, rows: [[0, .98, .72, .98, .38, .26, .20, .12], [.34, 1, .78, 1, .40, .28, .22, .14], [.80, .92, .64, .92, .38, .24, .20, .12], [1, .64, .34, .60, .26, .15, .14, .09]], gz: .61 },
  zaHeavyWide: { n: 3, rows: [[0, .98, .78, 1, .36, .24, .18, .10], [.36, 1, .82, 1, .38, .26, .20, .12], [.80, .96, .74, .98, .36, .24, .18, .10], [1, .74, .42, .70, .28, .16, .12, .08]], gz: .67 },
  zaHeavyFacetedWide: { n: 3, rows: [[0, .98, .76, .98, .34, .22, .16, .09], [.34, 1, .80, 1, .36, .24, .18, .10], [.84, .94, .68, .92, .34, .22, .16, .09], [1, .68, .38, .64, .25, .14, .12, .07]], gz: .65 },
  zaModernRound: { n: 6, rows: [[0, .96, .76, .98, .72, .50, .64, .45], [.28, 1, .80, 1, .76, .54, .68, .48], [.82, .94, .68, .92, .74, .50, .66, .46], [1, .70, .40, .66, .58, .32, .52, .30]], gz: .67 },

  centurion: { n: 4, rows: [[0, .95, .78, 1, .8, .5, .35, .25], [.45, 1, .78, 1, .8, .5, .35, .25], [.85, .94, .55, .98, .75, .4, .32, .22], [1, .84, .38, .95, .65, .3, .3, .2]], gz: .66 },
  olifantB: { n: 2, rows: [[0, .92, .7, 1, .55, .45, .14, .1], [.5, 1, .74, 1, .6, .5, .14, .1], [1, .87, .5, .97, .5, .32, .12, .1]], gz: .62 },
  olifant2: { n: 2, rows: [[0, .92, .7, 1, .55, .45, .14, .1], [.5, 1, .74, 1, .6, .5, .14, .1], [1, .87, .5, .97, .5, .32, .12, .1]], gz: .62 },
  ttd: { n: 2, rows: [[0, .9, .6, 1, .75, .55, .1, .08], [.5, 1, .66, 1, .8, .6, .1, .08], [1, .9, .25, .96, .7, .3, .1, .08]], gz: .55 },
  t34: { n: 2, rows: [[0, .94, .62, 1, .38, .32, .42, .3], [.62, 1, .64, .98, .38, .32, .45, .3], [1, .86, .46, .9, .4, .3, .42, .28]], gz: .62 },
  dome: { n: 5, rows: [[0, 1, 1, 1, 1, 1, 1, 1], [.3, .98, .97, .98, 1, 1, 1, 1], [.6, .86, .84, .86, 1, 1, 1, 1], [.84, .62, .58, .64, 1, 1, 1, 1], [1, .3, .26, .32, 1, 1, 1, 1]], gz: .9 },
  dome62: { n: 5, rows: [[0, 1, 1, 1, 1, 1, 1, 1], [.38, .97, .96, .97, 1, 1, 1, 1], [.74, .8, .78, .8, 1, 1, 1, 1], [1, .46, .42, .46, 1, 1, 1, 1]], gz: .92 },
  dome72: { n: 5, rows: [[0, 1, 1, 1, 1, .9, 1, 1], [.45, .97, .96, .96, 1, .9, 1, 1], [.8, .8, .74, .82, 1, .9, 1, 1], [1, .52, .42, .56, 1, .9, 1, 1]], gz: .9 },
  cone: { n: 5, rows: [[0, 1, 1, 1, 1, 1, 1, 1], [1, .7, .66, .72, 1, 1, 1, 1]], gz: .66 },
  bmp: {
    n: 5,
    rows: [
      [0, .98, .90, 1, .92, .78, .92, .78],
      [.28, 1, .94, 1, .92, .78, .92, .78],
      [.72, .82, .78, .88, .86, .68, .86, .68],
      [1, .58, .52, .66, .72, .52, .72, .52]
    ],
    gz: .66
  },
  pt76: { n: 4, rows: [[0, .98, .94, 1, .85, .85, .9, .9], [.42, 1, .96, 1, .9, .9, .92, .92], [1, .92, .86, .94, .82, .78, .88, .84]], gz: .66 },
  bmp2: {
    n: 4,
    rows: [
      [0, .96, .86, .98, .78, .56, .42, .32],
      [.30, 1, .91, 1, .82, .58, .44, .34],
      [.72, .88, .78, .94, .76, .52, .40, .30],
      [1, .68, .48, .76, .62, .38, .34, .24]
    ],
    gz: .6
  },
  sherman: { n: 4, rows: [[0, .95, .76, 1, .85, .6, .95, .5], [.55, 1, .78, 1, .9, .62, 1, .5], [1, .86, .5, .9, .85, .5, .9, .45]], gz: .7 },
  m55: {
    n: 4,
    rows: [
      [0, .92, .68, .96, .48, .32, .30, .24],
      [.32, 1, .70, .98, .58, .38, .32, .26],
      [.78, 1, .68, .94, .62, .42, .34, .28],
      [1, .94, .58, .88, .52, .34, .30, .24]
    ],
    gz: .60
  },
  comet: { n: 2, rows: [[0, .96, .74, 1, .16, .14, .1, .08], [.12, 1, .78, 1, .16, .14, .1, .08], [1, .95, .7, .98, .16, .14, .1, .08]], gz: .72 },
  is2: { n: 4, rows: [[0, .95, .7, 1, .92, .55, .6, .3], [.5, 1, .72, 1, .92, .55, .65, .3], [1, .8, .44, .9, .82, .4, .55, .25]], gz: .66 },
  t26: { n: 5, rows: [[0, 1, .66, .66, 1, 1, 1, 1], [1, 1, .66, .66, 1, 1, 1, 1]], gz: .62, bustle: [.4, .62, 1, .15, .8] },
  rooikat: { n: 2, rows: [[0, .9, .7, 1, .55, .55, .1, .1], [.5, 1, .72, 1, .6, .6, .1, .1], [1, .82, .5, .95, .5, .4, .1, .1]], gz: .66 },
  ratel: { n: 2, rows: [[0, .95, .72, 1, .5, .4, .2, .2], [1, .8, .45, .9, .45, .35, .2, .2]], gz: .62 },
  eland: { n: 2, rows: [[0, .95, .8, 1, .55, .45, .25, .2], [.6, 1, .8, 1, .6, .5, .25, .2], [1, .88, .55, .95, .55, .4, .25, .2]], gz: .7 },
  badger: { n: 2, rows: [[0, .95, .72, 1, .5, .4, .1, .1], [1, .82, .38, .95, .45, .3, .1, .1]], gz: .6 },
  g6Howitzer: { n: 4, rows: [[0, .98, .82, 1, .25, .18, .16, .12], [.18, 1, .86, 1, .28, .20, .17, .12], [.78, .92, .72, .96, .24, .16, .15, .10], [1, .70, .48, .82, .18, .12, .12, .08]], gz: .7 },
  t5Howitzer: { n: 4, rows: [[0, .96, .82, 1, .22, .16, .15, .10], [.20, 1, .88, 1, .24, .18, .15, .10], [.76, .94, .80, .96, .20, .14, .14, .09], [1, .72, .54, .82, .16, .10, .12, .08]], gz: .68 },
  cactusLauncher: { n: 4, rows: [[0, .94, .78, .94, .18, .13, .12, .08], [.26, 1, .82, .98, .20, .14, .12, .08], [.82, .88, .72, .90, .16, .11, .11, .07], [1, .66, .48, .68, .12, .08, .08, .05]], gz: .62 },
  ystervarkAA: { n: 6, rows: [[0, .98, .80, .96, .55, .38, .42, .30], [.18, 1, .84, .98, .58, .40, .44, .31], [.74, .94, .70, .88, .54, .36, .40, .28], [1, .72, .44, .65, .42, .28, .31, .22]], gz: .72 },
  za35Radar: { n: 4, rows: [[0, .98, .82, .98, .26, .18, .20, .14], [.20, 1, .86, 1, .28, .19, .21, .14], [.78, .92, .72, .92, .24, .16, .18, .12], [1, .72, .48, .74, .18, .11, .15, .09]], gz: .7 },
  bosvarkAA: { n: 6, rows: [[0, .94, .82, .92, .58, .52, .48, .44], [.30, 1, .88, .96, .62, .55, .50, .46], [.76, .86, .72, .84, .68, .60, .58, .52], [1, .58, .46, .60, .76, .68, .68, .60]], gz: .76 },
  sarcMkVI: { n: 5, rows: [[0, .92, .76, .94, .64, .48, .52, .40], [.26, 1, .78, .96, .68, .50, .56, .42], [.72, .92, .66, .84, .62, .44, .50, .36], [1, .66, .42, .62, .46, .30, .40, .28]], gz: .68 },
  cheetahMkI: { n: 4, rows: [[0, .94, .72, .96, .48, .34, .28, .20], [.24, 1, .78, 1, .50, .36, .30, .22], [.74, .90, .64, .88, .46, .30, .26, .18], [1, .64, .38, .60, .34, .20, .20, .14]], gz: .64 },
  cheetahMkII: { n: 4, rows: [[0, .96, .76, .98, .42, .30, .24, .18], [.18, 1, .82, 1, .44, .32, .26, .18], [.80, .92, .68, .92, .40, .26, .22, .15], [1, .66, .40, .64, .32, .18, .18, .12]], gz: .66 },
  bismarck: { n: 4, rows: [[0, .98, .82, 1, .28, .20, .22, .16], [.22, 1, .86, 1, .30, .22, .24, .17], [.78, .94, .76, .96, .27, .18, .22, .15], [1, .72, .48, .76, .18, .12, .16, .11]], gz: .68 },
  mttdTurret: { n: 3, rows: [[0, .96, .78, 1, .22, .15, .16, .11], [.24, 1, .82, 1, .24, .16, .17, .12], [.82, .88, .70, .92, .18, .12, .14, .09], [1, .62, .42, .68, .12, .08, .10, .07]], gz: .66 },
  concept1: { n: 4, rows: [[0, .90, .72, .90, .54, .38, .42, .30], [.32, 1, .78, .96, .60, .42, .48, .34], [.80, .86, .62, .84, .52, .34, .40, .28], [1, .58, .34, .56, .36, .22, .30, .20]], gz: .62 },
  concept2: { n: 4, rows: [[0, .94, .74, .96, .40, .28, .24, .17], [.24, 1, .80, 1, .42, .30, .25, .18], [.78, .92, .68, .92, .38, .24, .22, .15], [1, .68, .42, .66, .28, .16, .16, .11]], gz: .65 },
  concept3: { n: 4, rows: [[0, .94, .76, .98, .70, .50, .64, .46], [.28, 1, .80, 1, .76, .54, .68, .48], [.78, .92, .68, .92, .70, .48, .62, .44], [1, .68, .42, .66, .58, .34, .50, .32]], gz: .67 },
  skokiaan: { n: 4, rows: [[0, .96, .76, .98, .72, .48, .58, .38], [.38, 1, .80, 1, .78, .52, .62, .42], [.82, .92, .66, .90, .68, .42, .54, .34], [1, .72, .42, .68, .55, .30, .46, .28]], gz: .66 },
  t6Turret: { n: 3, rows: [[0, .96, .78, .98, .30, .21, .20, .14], [.24, 1, .84, 1, .32, .23, .22, .15], [.80, .92, .72, .92, .28, .18, .20, .13], [1, .68, .42, .68, .20, .12, .15, .10]], gz: .68 },
  marmon: { n: 2, rows: [[0, 1, .85, 1, .45, .45, .45, .45], [1, .88, .74, .9, .4, .4, .4, .4]], gz: .75 },
  shilka: { n: 2, rows: [[0, 1, .96, 1, .12, .12, .08, .08], [1, .95, .86, .98, .12, .12, .08, .08]], gz: .9 },
  amx13: { n: 2, rows: [[0, .75, .5, .6, .3, .3, .3, .3], [.3, .85, .62, 1, .35, .35, .2, .2], [1, .7, .42, .98, .35, .3, .2, .2]], gz: .5 },

  // Individual visual profiles for previously mismatched vehicles.
  eland20: {
    n: 3,
    rows: [
      [0, .90, .74, .96, .65, .45, .35, .25],
      [.58, 1, .78, 1, .68, .48, .35, .25],
      [1, .86, .50, .92, .58, .35, .30, .20]
    ],
    gz: .68
  },

  m24: {
    n: 4,
    rows: [
      [0, .94, .75, .98, .72, .52, .42, .28],
      [.55, 1, .78, .98, .74, .54, .44, .28],
      [1, .88, .55, .90, .68, .38, .40, .22]
    ],
    gz: .68
  },

  m26: {
    n: 4,
    rows: [
      [0, .96, .72, .96, .86, .55, .60, .32],
      [.50, 1, .74, .98, .90, .58, .62, .34],
      [1, .86, .48, .90, .78, .36, .52, .24]
    ],
    gz: .66
  },

  patton: {
    n: 5,
    rows: [
      [0, .96, .80, 1, 1, 1, 1, 1],
      [.36, 1, .82, 1, 1, 1, 1, 1],
      [.72, .94, .80, .98, 1, 1, 1, 1],
      [1, .76, .58, .86, 1, 1, 1, 1]
    ],
    gz: .70
  },

  m60: {
    n: 4,
    rows: [
      [0, .96, .72, 1, .78, .56, .35, .24],
      [.42, 1, .76, 1, .80, .58, .36, .25],
      [.82, .92, .66, .98, .72, .42, .34, .22],
      [1, .82, .45, .90, .62, .30, .30, .18]
    ],
    gz: .66
  },



  amx30: {
    n: 4,
    rows: [
      [0, .92, .72, .98, .85, .56, .35, .22],
      [.42, 1, .78, 1, .88, .58, .36, .24],
      [.82, .90, .66, .96, .78, .42, .32, .20],
      [1, .72, .42, .88, .60, .26, .28, .16]
    ],
    gz: .66
  },

  chieftain: {
    n: 4,
    rows: [
      [0, .95, .78, 1, .78, .60, .32, .20],
      [.45, 1, .82, 1, .82, .62, .34, .22],
      [.82, .94, .65, .98, .76, .42, .32, .20],
      [1, .80, .48, .90, .66, .30, .28, .18]
    ],
    gz: .62
  },

  cromwell: {
    n: 3,
    rows: [
      [0, .94, .75, .98, .28, .22, .20, .16],
      [.12, 1, .78, 1, .28, .22, .20, .16],
      [1, .88, .60, .94, .28, .22, .20, .16]
    ],
    gz: .70
  },  
};

const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const cylZ = (r1, r2, len, seg = 12) => new THREE.CylinderGeometry(r1, r2, len, seg).rotateX(Math.PI / 2);
const cylX = (r, len, seg = 14) => new THREE.CylinderGeometry(r, r, len, seg).rotateZ(Math.PI / 2);
// One continuous exterior body profile for the Ratel family.
// The raised front cabin is integrated into the hull silhouette.


function ground(c) {
  const S = c.spec, M = S.m, A = S.armor, L = M.L, W = M.W, H = M.H;
  const clr = Number.isFinite(M.clr) ? M.clr : 0.46;
  const tracked = M.kind === 'tracked', st = M.style;
  const hullProfile = (ZA_CONCEPT_TANK_HULLS[c.name] || ZA_CONCEPT_WHEELED_HULLS[c.name]) ? c.name : st;
  const hullMM = { f: A.h[0], s: A.h[1], r: A.h[2], t: A.h[3], b: A.h[4] }, turMM = { f: A.t[0], s: A.t[1], r: A.t[2], t: A.t[3], b: A.t[3] };
  const hull = new THREE.Group(); c.root.add(hull); c.hull = hull;
  const topY = clr + H;
  let tw = 0, lowerTop, Wi;

  if (tracked) {
    const R = ZA_CONCEPT_TANK_HULLS[hullProfile] || THULL[hullProfile] || THULL[st] || THULL.centurion;
    tw = M.tw || Math.max(.38, Math.min(.66, W * .17)); Wi = W - 2 * tw - .04;
    lowerTop = clr + H * R.lt;
    const gear = trackGear(c, hull, M, W, tw, R.wide ? lowerTop - .02 : lowerTop + .1);
    // lower hull between the tracks
    const lowLv = [[clr, sec(Wi / 2, L / 2 - R.lf, -L / 2 + R.lr, .05, .05, 3)]];
    if (R.lc) lowLv.push([clr + (lowerTop - clr) * .55, sec(Wi / 2, L / 2 - R.lf * .25, -L / 2 + R.lr * .5, .25, .05, 3)]);
    lowLv.push([lowerTop, sec(Wi / 2, L / 2 - R.nf, -L / 2 + R.nr, R.lc ? .3 : .05, .05, 3)]);
    c.armorM(hull, loft(lowLv), c.body, hullMM, 'Lower hull');
    // upper hull
    const Wu = R.wide ? W / 2 : Wi / 2 + .04, cf = R.wide ? .08 : .05;
    const upLv = [[lowerTop, sec(Wu, L / 2 - R.nf, -L / 2 + R.nr, cf, cf, 2)]];
    if (R.mid) { const y = lowerTop + (topY - lowerTop) * R.mid[0]; upLv.push([y, sec(Wu - R.mid[2], L / 2 - R.mid[1], -L / 2 + R.nr + (R.rs - R.nr) * R.mid[0], cf, cf, 2)]); }
    upLv.push([topY, sec(Wu - R.ss, L / 2 - R.g, -L / 2 + R.rs, cf * .8, cf * .8, 2)]);
    c.armorM(hull, loft(upLv), c.body, hullMM, 'Upper hull');
    if (!R.wide) {
      // fender shelves over the tracks
      [-1, 1].forEach((sd) => {
        const fy = gear.top + .04, x = sd * (W / 2 - tw / 2 - .01);
        c.mesh(hull, box(tw + .06, .03, L * .9), c.acc, x, fy, -.02);
        c.mesh(hull, box(tw + .06, .03, .5), c.acc, x, fy - .1, L * .45 + .2, .35);
      });
    }
    // side skirts
    if (M.skirt) [-1, 1].forEach((sd) => {
      const x = sd * (W / 2 + .03);
      if (M.skirt === 'flaps') c.armorM(hull, box(.025, .45, L * .82), RUBBER, 10, 'Side skirt', 'hull', x - sd * .02, gear.top - .12, .1);
      else {
        const y0 = M.skirt === 'upper' ? gear.top - .38 : gear.cy + M.wr * .15, y1 = R.wide ? lowerTop : gear.top + .05, nP = 5, pl = L * .9 / nP;
        for (let i = 0; i < nP; i++) c.armorM(hull, box(.035, y1 - y0, pl - .03), c.acc, 6, 'Side skirt', 'hull', x, (y0 + y1) / 2, -L * .45 + pl * (i + .5));
      }
    });
  } else {
    const R = ZA_CONCEPT_WHEELED_HULLS[c.name] || WHULL[hullProfile] || WHULL[st] || WHULL.ratel;
const ww = Math.max(.32, M.wr * .7);
Wi = W - 2 * ww - .08;

lowerTop = Math.max(
  clr + H * R.lt,
  Math.min(2 * M.wr + .04, clr + H * .7)
);

// Lower hull: Bosvark gets a straight truck chassis; all other wheeled vehicles
// retain their existing hull profile.
if (st === 'bosvark') {
  const chassisH = lowerTop - clr;
  c.armorM(
    hull,
    box(W * .92, chassisH, L * .94),
    c.body,
    hullMM,
    'Truck chassis',
    'hull',
    0,
    clr + chassisH / 2,
    0
  );
} else {
  c.armorM(
    hull,
    loft([
      [
        clr,
        sec(
          Wi / 2 * R.bw,
          L / 2 - R.bf,
          -L / 2 + R.br,
          [.2, .2], [.15, .15], 2
        )
      ],
      [
        lowerTop,
        sec(
          Wi / 2,
          L / 2 - R.wf - .02,
          -L / 2 + R.wr + .02,
          [R.cf[0] * .6, R.cf[1]],
          R.cr,
          2
        )
      ]
    ]),
    c.body,
    hullMM,
    'Lower hull'
  );
}

// Upper hull: a separate cab shell for Bosvark, standard profiles for the rest.
let upperLevels;
if (st === 'bosvark') {
  const cabBaseFront = L / 2 - R.wf;
  const cabRoofFront = L / 2 - R.tf;
  // Keep the cab as a distinct, compact upright volume rather than a long wedge.
  // The space behind it becomes a longer, clearly visible flatbed.
  const cabBaseRear = .90;
  const cabRoofRear = .82;
  const cabMidY = lowerTop + (topY - lowerTop) * .58;
  const cabMidFront = cabBaseFront + (cabRoofFront - cabBaseFront) * .58;
  const cabMidRear = cabBaseRear + (cabRoofRear - cabBaseRear) * .58;
  upperLevels = [
    [lowerTop, sec(W / 2 - .015, cabBaseFront, cabBaseRear, [.20, .18], [.08, .08], 4)],
    [cabMidY, sec(W / 2 - .035, cabMidFront, cabMidRear, [.16, .16], [.07, .07], 4)],
    [topY, sec(W / 2 - .09, cabRoofFront, cabRoofRear, [.12, .12], [.06, .06], 4)]
  ];
} else {
  upperLevels = [
    [
      lowerTop,
      sec(
        W / 2,
        L / 2 - R.wf,
        -L / 2 + R.wr,
        R.cf, R.cr, 2
      )
    ]
  ];
  if (st === 'ratel' || st === 'zt3') {
    const sideInsetPerHeight = Math.tan(10 * Math.PI / 180);
    const shoulderT = .62;
    const shoulderY = lowerTop + (topY - lowerTop) * shoulderT;
    const shoulderFront = R.wf + (R.tf - R.wf) * shoulderT;
    const shoulderRear = R.wr + (R.tr - R.wr) * shoulderT;
    const shoulderHalf = W / 2 - sideInsetPerHeight * (shoulderY - lowerTop);
    const roofHalf = W / 2 - sideInsetPerHeight * (topY - lowerTop);
    upperLevels.push([
      shoulderY,
      sec(shoulderHalf, L / 2 - shoulderFront, -L / 2 + shoulderRear,
        [R.cf[0] * .8, R.cf[1] * .8], R.cr, 2)
    ]);
    upperLevels.push([
      topY,
      sec(roofHalf, L / 2 - R.tf, -L / 2 + R.tr,
        [Math.max(.05, R.cf[0] - .14), Math.max(.05, R.cf[1] * .5)], R.cr, 2)
    ]);
  } else {
    upperLevels.push([
      topY,
      sec(W / 2 - R.ss, L / 2 - R.tf, -L / 2 + R.tr,
        [Math.max(.05, R.cf[0] - R.ss), Math.max(.05, R.cf[1] * .5)], R.cr, 2)
    ]);
  }
}
c.armorM(hull, loft(upperLevels), c.body, hullMM, 'Upper hull');

    // Smaller insert shifted rearward, leaving clear space around the cabin.
    if (st === 'ratel') {
      const half = W * .16;
      const y0 = lowerTop + .012;
      const y1 = lowerTop + .065;
      const zFront = L / 2 - R.tf - .22;
      const zTop = zFront - .02;
      const zBack = zTop - .24;
      const side = [
        [-half, y0, zFront],
        [-half, y1, zTop],
        [-half, y1, zBack],
        [ half, y0, zFront],
        [ half, y1, zTop],
        [ half, y1, zBack]
      ];
      const faces = [
        [0, 1, 2], [3, 5, 4],
        [0, 3, 4], [0, 4, 1],
        [1, 4, 5], [1, 5, 2],
        [2, 5, 3], [2, 3, 0]
      ];
      const wedgeGeo = new THREE.BufferGeometry();
      wedgeGeo.setAttribute('position', new THREE.Float32BufferAttribute(
        faces.flatMap((face) => face.flatMap((i) => side[i])), 3
      ));
      wedgeGeo.computeVertexNormals();
      const wedgeMat = c.body.clone();
      wedgeMat.side = THREE.DoubleSide;
      c.armorM(hull, wedgeGeo, wedgeMat, hullMM, 'Lower front wedge');
    }

    M.axles.forEach((z, ai) => [-1, 1].forEach((sd) => {
      const steer = z > 0 && (ai >= M.axles.length - (M.axles.length > 3 ? 2 : 1));
      const pivot = new THREE.Group(); pivot.position.set(sd * (W / 2 - ww / 2 - .02), M.wr, z); hull.add(pivot);
      const spin = new THREE.Group(); pivot.add(spin);
      c.mesh(spin, cylX(M.wr * 1.035, ww, 22), RUBBER);
      c.mesh(spin, cylX(M.wr * .68, ww * .7, 22), std(0x1d2024, { roughness: .95 }));
      c.mesh(spin, cylX(M.wr * .58, ww + .02, 12), c.acc);
      c.mesh(spin, cylX(M.wr * .2, ww + .08, 8), STEEL);
      for (let j = 0; j < 8; j++) c.mesh(spin, box(.04, .05, .05), DARK, sd * (ww / 2 + .02), Math.cos(j * .785) * M.wr * .42, Math.sin(j * .785) * M.wr * .42);
      // tread blocks
      for (let j = 0; j < 14; j++) { const a = j / 14 * Math.PI * 2; c.mesh(spin, box(ww * .9, .05, .1), RUBBER, 0, Math.cos(a) * M.wr, Math.sin(a) * M.wr, -a); }
      const mod = c.module(hull, 'wheel', (sd > 0 ? 'Left ' : 'Right ') + ['rear', 'middle', 'front', 'front'][Math.min(3, Math.round(ai / Math.max(1, M.axles.length - 1) * 2))] + ' wheel', [ww, M.wr * 2.07, M.wr * 2.07], [sd * (W / 2 - ww / 2 - .02), M.wr, z],
        { Tyre: M.wr > .6 ? '14.00 × 20 run-flat' : '11.00 × 16 run-flat', Diameter: Math.round(M.wr * 2000) + ' mm' }, { side: sd, axleZ: z });
      c.wheels.push({ g: pivot, spin, r: M.wr, side: sd, steer, mod, z });
      spin.children.forEach((ch) => { ch.userData.armor = { mm: 15, nm: mod.nm, frame: 'hull', mod }; c.armor.push(ch); });
      // wheel arch / mudguard
      c.mesh(hull, box(ww + .12, .05, M.wr * 2.25), c.acc, sd * (W / 2 - ww / 2), lowerTop + .01, z);
      c.mesh(hull, box(ww + .12, M.wr * .55, .05), c.acc, sd * (W / 2 - ww / 2), lowerTop - M.wr * .27, z - M.wr * 1.12);
    }));
  }
  c.L = L; c.W = W; c.tw = tw; c.Wi = Wi; c.lowerTop = lowerTop;
  hullDeco(c, hull, st, topY, lowerTop, hullMM, hullProfile);

  // ── turret ──
  const T = M.tur, isBmp = st === 'bmp' || st === 'bmp2';
  const tu = new THREE.Group();
  // Truck-carried systems sit on the bed; tracked and armoured-car turrets
  // remain on the upper hull roof.
  const openTruckDeck = ['T5-52 Condor', 'Cactus', 'Ystervark'].includes(c.name);
  const ystervarkMount = c.name === 'Ystervark';
  const turretBaseY = c.name === 'T5-52 Condor'
    ? topY + .04
    : st === 'bosvark'
      ? lowerTop + (ystervarkMount ? .50 : openTruckDeck ? .20 : .12)
      : topY - (isBmp ? .025 : 0);
  tu.position.set(T.x || 0, turretBaseY, (T.z || 0) - (ystervarkMount ? .45 : 0));
  hull.add(tu); c.tu = tu;
  const th = T.h * (isBmp ? .92 : 1), tl = T.l, tw2 = T.w;
  const isBosvarkAA = c.name === 'Bosvark AA';
  const rec = st === 'm55'
      ? {
          // Square plan-view casemate: all cross-sections keep identical
          // width and length; bevels affect only the corners, not the footprint.
          n: 4,
          rows: [
            [0, 1, 1, 1, .12, .12, .12, .12],
            [.32, 1, 1, 1, .14, .14, .14, .14],
            [.78, 1, 1, 1, .14, .14, .14, .14],
            [1, 1, 1, 1, .18, .18, .18, .18]
          ],
          gz: .60
        }
      : (st === 'bmp' ? TUR.bmp : (TUR[T.shape] || TUR.ratel));
  const lv = rec.rows.map(([yf, hf, ff, rf, a, b, cc, d]) => { const hw = tw2 / 2 * hf; return [yf * th, sec(hw, tl / 2 * ff, -tl / 2 * rf, [a * hw, b * tl / 2], [cc * hw, d * tl / 2], rec.n)]; });
  // turret ring collar
  c.mesh(tu, new THREE.CylinderGeometry(Math.min(tw2, tl) * .42, Math.min(tw2, tl) * .44, .08, 20), DARK, 0, .03, 0);
  if (isBosvarkAA) {
    c.armorM(tu, new THREE.CylinderGeometry(tw2 * .31, tw2 * .34, .12, 16),
      c.body, turMM, 'Open gun platform', 'turret', 0, .08, 0);
    [-1, 1].forEach((side) => {
      c.armorM(tu, box(.07, th * .72, tl * .78), c.acc, turMM,
        'Gun shield', 'turret', side * (tw2 / 2 - .035), th * .42, -.02);
    });
    c.armorM(tu, box(tw2 * .82, th * .56, .07), c.acc, turMM,
      'Rear gun shield', 'turret', 0, th * .34, -tl * .45);
  } else if (c.name === 'Ystervark') {
    c.armorM(tu, new THREE.CylinderGeometry(tw2 * .42, tw2 * .46, .16, 16),
      c.body, turMM, 'Exposed twin-gun turntable', 'turret', 0, .10, 0);
    [-1, 1].forEach((side) => {
      c.armorM(tu, box(.07, th * .38, tl * .42), c.acc, turMM,
        'Open gun shield', 'turret', side * tw2 * .39, th * .28, tl * .03);
    });
  } else if (c.name === 'Cactus') {
    c.armorM(tu, new THREE.CylinderGeometry(tw2 * .42, tw2 * .46, th * .22, 16), c.body, turMM,
      'Launcher turntable', 'turret', 0, th * .12, 0);
  } else c.armorM(tu, loft(lv), c.body, turMM, 'Turret', 'turret');
  if (rec.bustle) { const [w, l0, l1, y0, y1] = rec.bustle; c.armorM(tu, prism(sec(tw2 / 2 * w, -tl / 2 * l0, -tl / 2 * l1, .05, .08, 2), sec(tw2 / 2 * w * .92, -tl / 2 * l0, -tl / 2 * l1 * .96, .05, .08, 2), th * y0, th * y1), c.body, turMM, 'Turret bustle', 'turret'); }
  turretDeco(c, tu, st, tw2, tl, th, turMM);
  addZAConceptTankFinish(c, hull, tu, topY, lowerTop, th, tl, tw2);

  // ── gun ──
  const Gm = M.gun, gz = tl / 2 * rec.gz;
  // the Ratel's raised driver cab sits in front of the turret, so the gun is mounted high enough to clear it
  const gy = Math.max(th * (T.shape.startsWith('dome') ? .42 : .48), st === 'ratel' ? .42 + Gm.r * 1.7 + .05 : 0);
  const gp = new THREE.Group();
  gp.position.set(0, gy - (st === 'ratel' ? .17 : 0),
    gz - (st === 'ratel' ? .29 : st === 'sherman' ? .18 : .15));
  tu.add(gp); c.gp = gp;
  const mant = Gm.mant || 'box', mmM = Math.round(turMM.f * 1.1);
  if (st !== 'zt3') {
    if (mant === 'box') c.armorM(gp, box(Math.max(.42, Gm.r * 7), Math.max(.36, th * .62), .45), c.acc, mmM, 'Gun mantlet', 'turret', 0, 0, .2);
    else if (mant === 'flat') c.armorM(gp, box(Math.max(.4, Gm.r * 10), Math.max(.3, th * .55), .2), c.acc, mmM, 'Gun mantlet', 'turret', 0, 0, .22);
    else if (mant === 'round') { const g = new THREE.SphereGeometry(1, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2); g.scale(Math.max(.28, Gm.r * 5), Math.max(.26, th * .36), .45); c.armorM(gp, g, c.acc, mmM, 'Gun mantlet', 'turret', 0, 0, .1); }
    else c.armorM(gp, cylZ(Gm.r * 2.4, Gm.r * 2.8, .4, 12), c.acc, mmM, 'Gun mantlet', 'turret', 0, 0, .25);
  }
  c.muzzle = new THREE.Object3D(); gp.add(c.muzzle);
  if (Gm.len > 0) {
    const z0 = st === 'ratel' ? .29 : (st === 'eland' || st === 'marmon') ? .25 : .35;
    const barrelZ = z0 + (st === 'sherman' ? -.03 : 0);
    // Every tube receives independent game damage and X-ray records.
    const xs = Gm.quad
      ? [[-.22, .14], [.22, .14], [-.22, -.12], [.22, -.12]]
      : Gm.dual
        ? (st === 'bosvark' ? [[-.16, 0], [.16, 0]] : [[-.12, 0], [.12, 0]])
        : [[0, 0]];
    const primaryMG = S.mg?.mount === 'main';
    const barrelKind = primaryMG ? 'mgBarrel' : 'barrel';
    const breechKind = primaryMG ? 'mgBreech' : 'breech';
    const barrelBase = primaryMG ? 'Machine-gun barrel' : 'Gun barrel';
    const breechBase = primaryMG ? 'Machine-gun breech' : 'Gun breech';
    xs.forEach(([x, y], index) => {
      const number = index + 1;
      const barrelName = xs.length > 1 ? barrelBase + ' ' + number : barrelBase;
      const breechName = xs.length > 1 ? breechBase + ' ' + number : breechBase;
      if (st === 'bosvark' && Gm.dual) {
        c.mesh(gp, box(.09, .09, .18), c.acc, x, y, barrelZ - .035);
      }
      const bar = c.mesh(gp, cylZ(Gm.r * 1.15, Gm.r * 1.6, Gm.len, 14), DARK, x, y, barrelZ + Gm.len / 2);
      if (Gm.quad) c.mesh(gp, cylZ(Gm.r * 2, Gm.r * 2, .5, 8), DARK, x, y, barrelZ + Gm.len * .82);
      const barrelModule = c.module(gp, barrelKind, barrelName,
        [Math.max(.11, Gm.r * 4.4), Math.max(.11, Gm.r * 4.4), Gm.len],
        [x, y, barrelZ + Gm.len / 2],
        { System: S.gun.name, Tube: number + ' / ' + xs.length, Length: Gm.len.toFixed(1) + ' m' },
        { tubeIndex: index });
      bar.userData.armor = { mm: 30, nm: barrelName, frame: 'turret', mod: barrelModule };
      if (!c.armor.includes(bar)) c.armor.push(bar);

      if (st !== 'zt3') {
        const breechModule = c.module(gp, breechKind, breechName,
          [Math.max(.18, Gm.r * 4.8), Math.max(.18, Gm.r * 4.5), .72],
          [x, y, barrelZ - .34],
          {
            System: S.gun.name, Tube: number + ' / ' + xs.length,
            Reload: primaryMG ? 'Continuous feed' : S.gun.reload + ' s',
            Ammunition: S.gun.ammo.map((a) => a.n).join(', ') || 'Machine-gun belt'
          },
          { tubeIndex: index });
        // The breech collision volume is independent and directly damageable.
        breechModule.hb.userData.armor = {
          mm: 24, nm: breechName, frame: 'turret', mod: breechModule
        };
        if (!c.armor.includes(breechModule.hb)) c.armor.push(breechModule.hb);
      }
    });
    if (Gm.quad) c.mesh(gp, box(.75, .55, .6), c.acc, 0, 0, .1);
    if (Gm.fume) c.mesh(gp, cylZ(Gm.r * 1.85, Gm.r * 1.85, Math.max(.3, Gm.len * .1), 12), DARK, 0, 0, barrelZ + Gm.len * Gm.fume);
    if (Gm.sleeve) for (let i = 0; i < 3; i++) c.mesh(gp, cylZ(Gm.r * 1.45, Gm.r * 1.45, Gm.len * .16, 12), c.acc, 0, 0, barrelZ + Gm.len * (.18 + i * .25));
    if (Gm.brake === 1) { c.mesh(gp, cylZ(Gm.r * 1.9, Gm.r * 1.9, .28, 10), DARK, 0, 0, barrelZ + Gm.len); }
    if (Gm.brake === 2) { c.mesh(gp, box(Gm.r * 4.4, Gm.r * 2.6, .14), DARK, 0, 0, barrelZ + Gm.len - .08); c.mesh(gp, box(Gm.r * 4.4, Gm.r * 2.6, .14), DARK, 0, 0, barrelZ + Gm.len + .14); c.mesh(gp, cylZ(Gm.r * 1.3, Gm.r * 1.3, .4, 10), DARK, 0, 0, barrelZ + Gm.len + .03); }
    c.muzzle.position.set(0, 0, barrelZ + Gm.len + .15);
  } else c.muzzle.position.set(0, .45, 1.3);
  internals(c, hull, tu, gp, topY, lowerTop, th, tl, tw2);
}

// Tracks: the belt is the convex hull around sprocket, idler and road wheels, so it follows the real running gear.
function trackGear(c, hull, M, W, tw, topMax) {
  const L = M.L, th = .07, sus = M.sus || 'torsion', n = M.rw, wr = M.wr;
  const len = L * (M.tl || .95), sr = M.sr || .3, ir = M.ir || sr * .92;
  const fwd = M.spr === 'front' ? 1 : -1;
  const cy = wr + th;
  const sy = Math.min(M.sy || Math.max(cy + .12, sr + th + .12), topMax - th - sr), iy = Math.min(M.iy || Math.max(cy + .06, ir + th + .06), topMax - th - ir);
  const zS = fwd * (len / 2 - sr - th), zI = -fwd * (len / 2 - ir - th);
  const zF = Math.max(zS, zI), zR = Math.min(zS, zI), rF = zF === zS ? sr : ir, rR = zR === zS ? sr : ir;
  const z0 = zF - (rF + wr) * (sus === 'christie' ? .62 : .8), z1 = zR + (rR + wr) * (sus === 'christie' ? .62 : .8);
  const defGaps = { horstmann: [.62, 1.1, .62, 1.1, .62], vvss: [.7, 1.7, .7, 1.7, .7], leaf: [.75, .9, .75, 1.7, .75, .9, .75] }[sus];
  const gaps = M.gaps || (defGaps && defGaps.length === n - 1 ? defGaps : Array(n - 1).fill(1));
  const tot = gaps.reduce((a, b) => a + b, 0), wz = [z0]; gaps.forEach((g) => wz.push(wz[wz.length - 1] - (z0 - z1) * g / tot));
  const circles = [[zS, sy, sr], [zI, iy, ir], ...wz.map((z) => [z, cy, wr])];
  const outer = circHull(circles, th), inner = circHull(circles, .006);
  const topAt = (z) => { let y = -1; for (let i = 0; i < inner.length; i++) { const a = inner[i], b = inner[(i + 1) % inner.length]; if ((a[0] - z) * (b[0] - z) <= 0 && a[0] !== b[0]) y = Math.max(y, a[1] + (b[1] - a[1]) * (z - a[0]) / (b[0] - a[0])); } return y; };
  let top = 0; for (const p of outer) top = Math.max(top, p[1]);
  const tex = getTrackTex();
  [-1, 1].forEach((sd) => {
    const x = sd * (W / 2 - tw / 2);
    const sh = new THREE.Shape(outer.map(([a, b]) => new THREE.Vector2(a, b)));
    sh.holes.push(new THREE.Path(inner.slice().reverse().map(([a, b]) => new THREE.Vector2(a, b))));
    const geo = new THREE.ExtrudeGeometry(sh, { depth: tw, bevelEnabled: false, curveSegments: 1 });
    geo.rotateY(-Math.PI / 2); geo.translate(tw / 2, 0, 0);
    const t = tex.clone(); t.needsUpdate = true; t.repeat.set(len * 1.6, 1 / tw);
    const belt = c.mesh(hull, geo, [std(0x2a2d30, { roughness: .95 }), std(0xffffff, { map: t, roughness: .9, metalness: .3 })], x);
    const mod = c.module(hull, 'track', (sd > 0 ? 'Left' : 'Right') + ' track', [tw, top, len], [x, top / 2, 0],
      { Type: 'Steel link track', Width: Math.round(tw * 1000) + ' mm', Suspension: { christie: 'Christie', torsion: 'Torsion bar', horstmann: 'Horstmann bogies', vvss: 'VVSS bogies', leaf: 'Leaf-spring bogies', pt: 'Torsion bar' }[sus] }, { side: sd });
    belt.userData.armor = { mm: 20, nm: mod.nm, frame: 'hull', mod }; c.armor.push(belt);
    c.tracks.push({ mesh: belt, tex: t, side: sd, mod });
    // sprocket + idler
    [[zS, sy, sr, 1], [zI, iy, ir, 0]].forEach(([z, y, r, spr]) => {
      const wg = new THREE.Group(); wg.position.set(x, y, z); hull.add(wg);
      c.mesh(wg, cylX(r - .02, tw * .78, 16), STEEL);
      c.mesh(wg, cylX(r * .45, tw * .95, 10), c.acc);
      if (spr) for (let j = 0; j < 12; j++) c.mesh(wg, box(tw * .5, .1, .09), DARK, 0, Math.cos(j * .524) * r, Math.sin(j * .524) * r, j * .524);
      else for (let j = 0; j < 5; j++) c.mesh(wg, box(tw * .82, r * 1.6, .05), DARK, 0, 0, 0, j * .628);
      c.wheels.push({ g: wg, r, side: sd, spin: wg, fixed: 1 });
    });
    // road wheels
    wz.forEach((z, i) => {
      const wg = new THREE.Group(); wg.position.set(x, cy, z); hull.add(wg);
      const twin = sus !== 'vvss' && sus !== 'leaf';
      const tyre = c.mesh(wg, cylX(wr * 1.035, tw * .84, 20), RUBBER);
      tyre.userData.xrayArmor = 15; // visual-only X-ray protection tint
      c.mesh(wg, cylX(wr * .86, tw * .88, 18), c.acc);
      if (twin) c.mesh(wg, cylX(wr * .9, .06, 16), DARK);
      c.mesh(wg, cylX(wr * .25, tw * .96, 10), STEEL);
      // Extra wheel-face finish for fictional ZA tracked tanks; decorative only.
      if (c.spec.gameOnlyStats === true && c.spec.nat === 'ZA' && c.spec.cat === 'army' && /tank/i.test(c.spec.type || '')) {
        const faceX = sd * (tw * .445);
        c.mesh(wg, new THREE.TorusGeometry(wr * .43, .014, 5, 18),
          STEEL, faceX, 0, 0, 0, Math.PI / 2);
        c.mesh(wg, new THREE.TorusGeometry(wr * .25, .010, 5, 14),
          DARK, faceX + sd * .004, 0, 0, 0, Math.PI / 2);
        for (let bolt = 0; bolt < 8; bolt++) {
          const angle = bolt * Math.PI / 4;
          c.mesh(wg, new THREE.SphereGeometry(.018, 6, 5), STEEL,
            faceX + sd * .012,
            Math.cos(angle) * wr * .34,
            Math.sin(angle) * wr * .34);
        }
      }
      if (sus === 'torsion' || sus === 'pt') for (let j = 0; j < (sus === 'pt' ? 8 : 6); j++) c.mesh(wg, box(tw * .9, wr * .6, .05), c.acc, 0, Math.cos(j * Math.PI / (sus === 'pt' ? 4 : 3)) * wr * .5, Math.sin(j * Math.PI / (sus === 'pt' ? 4 : 3)) * wr * .5, j * Math.PI / (sus === 'pt' ? 4 : 3));
      if (sus === 'christie') for (let j = 0; j < 8; j++) c.mesh(wg, box(tw * .9, .06, .06), DARK, 0, Math.cos(j * .785) * wr * .55, Math.sin(j * .785) * wr * .55);
      c.wheels.push({ g: wg, r: wr, side: sd, spin: wg, fixed: 1 });
      // bogies / swing arms
      if ((sus === 'vvss' || sus === 'horstmann') && i % 2 === 0 && wz[i + 1] !== undefined) {
        const zm = (z + wz[i + 1]) / 2;
        if (sus === 'vvss') { c.mesh(hull, box(.16, wr * 2.2, Math.abs(z - wz[i + 1]) * .9), c.acc, x - sd * (tw * .55), cy + wr * .35, zm); c.mesh(hull, cylX(.09, tw * .55, 10), STEEL, x, cy + wr * 2.05, zm - .05); }
        else c.mesh(hull, cylZ(.09, .09, Math.abs(z - wz[i + 1]) * 1.1, 10), STEEL, x - sd * (tw * .55), cy + wr * .65, zm);
      }
      if (sus === 'leaf' && i % 4 === 0) { const zm = (z + wz[Math.min(wz.length - 1, i + 3)]) / 2; c.mesh(hull, box(.12, .2, Math.abs(z - wz[Math.min(wz.length - 1, i + 3)]) + .2), c.acc, x - sd * tw * .55, cy + wr * 1.1, zm); }
    });
    // return rollers
    const nr = M.rr ?? 3;
    for (let i = 0; i < nr; i++) {
      const z = zS + (zI - zS) * (i + 1) / (nr + 1), rrr = sus === 'leaf' ? .07 : .09, y = topAt(z) - rrr;
      if (y > cy + wr) c.mesh(hull, cylX(rrr, tw * .7, 10), STEEL, x, y, z);
    }
  });
  return { top, sy, iy, zS, zI, cy };
}

const ZA_REBUILT_PROTOTYPES = new Set([
  'SARC Mk VI', 'Cheetah Mk.I', 'Cheetah Mk.II', 'Bismarck',
  'Skokiaan', 'G6 Rhino', 'T6 Turret', 'T5-52 Condor', 'Cactus',
  'Ystervark', 'ZA-35'
]);

const ZA_REBUILT_HULL_PROFILES = Object.freeze({
  'SARC Mk VI':       { lower: .74, shoulder: .88, roof: .62, lf: .07, sf: .18, rf: .39, lr: .08, sr: .12, rr: .20, rise: .48 },
  'Cheetah Mk.I':     { lower: .88, shoulder: .97, roof: .71, lf: .05, sf: .22, rf: .41, lr: .06, sr: .09, rr: .16, rise: .50 },
  'Cheetah Mk.II':    { lower: .94, shoulder: 1.00, roof: .91, lf: .04, sf: .12, rf: .20, lr: .05, sr: .07, rr: .12, rise: .62 },
  'Bismarck':         { lower: .99, shoulder: 1.00, roof: .98, lf: .04, sf: .08, rf: .15, lr: .05, sr: .06, rr: .10, rise: .66 },
  'Skokiaan':         { lower: .96, shoulder: 1.00, roof: .78, lf: .06, sf: .20, rf: .31, lr: .08, sr: .13, rr: .21, rise: .54 },
  'G6 Rhino':         { lower: .96, shoulder: 1.00, roof: .85, lf: .03, sf: .01, rf: .28, lr: .06, sr: .09, rr: .15, rise: .68 },
  'T6 Turret':        { lower: .94, shoulder: 1.00, roof: .72, lf: .06, sf: .20, rf: .34, lr: .07, sr: .12, rr: .19, rise: .54 },
  'T5-52 Condor':     { lower: .91, shoulder: 1.00, roof: .87, lf: .05, sf: .08, rf: .12, lr: .06, sr: .80, rr: .82, rise: .65 },
  'Cactus':           { lower: .88, shoulder: .97, roof: .82, lf: .02, sf: .02, rf: .15, lr: .06, sr: .12, rr: .14, rise: .62 },
  'Ystervark':        { lower: .89, shoulder: .97, roof: .84, lf: .09, sf: .12, rf: .16, lr: .06, sr: .14, rr: .16, rise: .61 },
  'ZA-35':            { lower: .95, shoulder: 1.00, roof: .88, lf: .05, sf: .13, rf: .24, lr: .05, sr: .08, rr: .13, rise: .66 }
});

function buildReworkedPrototypeHull(c, hull, topY, lowerTop, mm) {
  const M = c.spec.m, name = c.name, L = M.L, W = M.W;
  const clr = Number.isFinite(M.clr) ? M.clr : .46;
  const profile = ZA_REBUILT_HULL_PROFILES[name];
  const utilityTruck = ['T5-52 Condor', 'Cactus', 'Ystervark', 'G6 Rhino'].includes(name);
  const add = (geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) =>
    c.mesh(hull, geo, mat, x, y, z, rx, ry, rz);
  const armor = (geo, label, x = 0, y = 0, z = 0, mat = c.body) =>
    c.armorM(hull, geo, mat, mm, label, 'hull', x, y, z);

  for (const part of [...hull.children]) {
    if (!['Lower hull', 'Upper hull', 'Truck chassis'].includes(part.userData?.armor?.nm)) continue;
    hull.remove(part);
    c.armor = c.armor.filter((item) => item !== part);
    c.ext = c.ext.filter((item) => item !== part);
    part.geometry.dispose();
  }

  const section = (halfWidth, front, rear, frontCorner, rearCorner, offsetX = 0) =>
    sec(halfWidth, front, rear, frontCorner, rearCorner, 3, offsetX);
  armor(loft([
    [clr, section(W * profile.lower * .46, L / 2 - L * profile.lf,
      -L / 2 + L * profile.lr, [.14, .14], [.10, .12])],
    [lowerTop, section(W * .47, L / 2 - L * profile.sf,
      -L / 2 + L * profile.sr, [.18, .16], [.12, .12])]
  ]), 'Reworked lower hull');

  const shoulderY = lowerTop + (topY - lowerTop) * profile.rise;
  if (!utilityTruck) {
    armor(loft([
      [lowerTop, section(W * .47, L / 2 - L * profile.sf,
        -L / 2 + L * profile.sr, [.18, .16], [.12, .12])],
      [shoulderY, section(W * profile.shoulder * .50, L / 2 - L * profile.sf,
        -L / 2 + L * profile.sr, [.20, .17], [.14, .13])],
      [topY, section(W * profile.roof * .50, L / 2 - L * profile.rf,
        -L / 2 + L * profile.rr, [.14, .11], [.10, .10])]
    ]), 'Reworked upper hull');
  }

  const frontBase = L / 2 - L * profile.sf;
  const frontRoof = L / 2 - L * profile.rf;
  const frontAngle = Math.atan2(frontBase - frontRoof, Math.max(.1, topY - lowerTop));
  const windowAt = (side, width, height, t = .72) => {
    const y = lowerTop + (topY - lowerTop) * t;
    const z = frontBase + (frontRoof - frontBase) * t;
    const x = side * W * .20;
    add(new THREE.PlaneGeometry(width, height), DARK, x, y, z + .018, -frontAngle);
    add(new THREE.PlaneGeometry(width * .86, height * .78), GLASS, x, y, z + .03, -frontAngle);
  };
  const sideWindow = (side, z, width, height, y = topY - .22) => {
    const x = side * (W * .47 + .012);
    add(new THREE.PlaneGeometry(width, height), DARK, x, y, z, 0, side * Math.PI / 2);
    add(new THREE.PlaneGeometry(width * .82, height * .76), GLASS,
      x + side * .01, y, z, 0, side * Math.PI / 2);
  };

  [-1, 1].forEach((side) => {
    const x = side * (W / 2 - .06);
    if (name !== 'Cactus') {
      add(box(.12, .09, .16), DARK, x, lowerTop + .14, L / 2 - .22);
      add(box(.085, .055, .025), GLASS, x, lowerTop + .14, L / 2 - .13);
    }
    add(box(.045, .045, L * .70), c.acc, side * (W / 2 + .02), lowerTop + .035, 0);
  });

  if (name === 'G6 Rhino') {
    const cabW = W * .78, cabD = Math.min(L * .28, 1.65);
    const cabX = 0;
    const cabRear = L / 2 - cabD;
    const cabBottom = lowerTop, cabRoof = topY + .18;
    armor(loft([
      [lowerTop, section(W * .47, cabRear + .18, -L / 2 + .08,
        [.14, .12], [.10, .12])],
      [topY, section(W * .43, cabRear - .08, -L / 2 + .20,
        [.12, .10], [.08, .10])]
    ]), 'Rear artillery compartment');
    armor(loft([
      [cabBottom, section(cabW * .50, L / 2 - .04, cabRear, [.10, .11], [.08, .08], cabX)],
      [cabRoof, section(cabW * .46, L / 2 - .42, cabRear + .05, [.09, .09], [.07, .07], cabX)]
    ]), 'Armoured cab');
    const cabMidY = (cabBottom + cabRoof) / 2;
    const cabFront = L / 2 - .22;
    [-1, 1].forEach((side) => {
      const x = cabX + side * cabW * .18;
      add(new THREE.PlaneGeometry(cabW * .29, (cabRoof - cabBottom) * .43), DARK,
        x, cabMidY, cabFront, -.24);
      add(new THREE.PlaneGeometry(cabW * .25, (cabRoof - cabBottom) * .34), GLASS,
        x, cabMidY, cabFront + .012, -.24);
      const sideX = cabX + side * (cabW / 2 + .012);
      add(new THREE.PlaneGeometry(cabD * .48, (cabRoof - cabBottom) * .36),
        DARK, sideX, cabMidY, cabRear + cabD * .48, 0, side * Math.PI / 2);
      add(new THREE.PlaneGeometry(cabD * .39, (cabRoof - cabBottom) * .28),
        GLASS, sideX + side * .01, cabMidY, cabRear + cabD * .48, 0, side * Math.PI / 2);
    });
    add(box(W * .42, .04, .10), DARK, cabX, cabRoof + .025, L / 2 - .16);
    add(box(W * .94, .18, .24), DARK, 0, clr + .17, L / 2 + .12);
    [-1, 1].forEach((side) => {
      add(box(.20, .14, .06), GLASS, side * W * .38, lowerTop + .20, L / 2 + .06);
      add(box(.045, .18, .28), c.acc, side * W * .48, lowerTop + .12, L / 2 + .12);
    });
  } else if (utilityTruck) {
    const cabD = Math.min(L * .24, 1.55);
    const cabW = W * .74;
    const cabFront = L / 2 - .50;
    const cabRear = cabFront - cabD;
    const cabBottom = lowerTop + .025;
    const cabRoof = topY + .045;
    const cabFrontTop = cabFront - .34;
    const cabRearTop = cabRear + .10;
    const cabHeight = cabRoof - cabBottom;
    const cabMidY = (cabBottom + cabRoof) / 2;
    const cabMidZ = (cabFront + cabRear) / 2;
    const windshieldPitch = Math.atan2(cabFront - cabFrontTop, cabHeight);
    armor(loft([
      [cabBottom, section(cabW * .49, cabFront, cabRear, [.12, .10], [.08, .08])],
      [cabRoof, section(cabW * .44, cabFrontTop, cabRearTop, [.10, .09], [.07, .07])]
    ]), 'Armoured truck cab');
    [-1, 1].forEach((side) => {
      const sideX = side * (cabW * .465 + .025);
      add(box(cabD * .42, cabHeight * .34, .035), DARK,
        sideX, cabMidY, cabMidZ, 0, side * Math.PI / 2);
      add(box(cabD * .36, cabHeight * .28, .04), GLASS,
        sideX + side * .025, cabMidY, cabMidZ, 0, side * Math.PI / 2);
    });
    const frontGlassY = cabBottom + cabHeight * .80;
    const frontGlassZ = cabFront + (cabFrontTop - cabFront) * .80 + .018;
    [-1, 1].forEach((side) => {
      const x = side * cabW * .15;
      add(box(cabW * .30, cabHeight * .38, .035), DARK,
        x, frontGlassY, frontGlassZ, -windshieldPitch);
      add(box(cabW * .265, cabHeight * .33, .04), GLASS,
        x, frontGlassY, frontGlassZ + .025, -windshieldPitch);
      add(box(.035, .045, .12), DARK, side * (cabW * .50 + .015),
        cabBottom + cabHeight * .42, cabRear + cabD * .27);
      add(box(.035, .025, .32), DARK, side * (cabW * .50 + .12),
        cabBottom + cabHeight * .50, cabFront - .15);
      add(box(.09, .12, .08), DARK, side * (cabW * .50 + .16),
        cabBottom + cabHeight * .50, cabFront - .08);
    });

    const hoodTop = cabBottom + .34;
    armor(loft([
      [lowerTop + .015, section(W * .40, L / 2 + .02, cabFront - .02, [.10, .10], [.07, .08])],
      [hoodTop, section(W * .35, L / 2 - .16, cabFront + .10, [.08, .08], [.06, .06])]
    ]), 'Sloped engine bonnet');
    const hoodBottom = lowerTop + .015;
    const hoodPitch = Math.atan2(.18, hoodTop - hoodBottom);
    const hoodFrontAt = (y) => L / 2 + .02 - .18 * ((y - hoodBottom) / (hoodTop - hoodBottom));
    const grilleY = hoodTop - .13;
    add(box(cabW * .40, .20, .04), DARK, 0, grilleY,
      hoodFrontAt(grilleY) + .025, -hoodPitch);
    for (let i = 0; i < 5; i++) {
      const barY = grilleY - .075 + i * .037;
      add(box(cabW * .36, .014, .02), STEEL, 0, barY,
        hoodFrontAt(barY) + .052, -hoodPitch);
    }
    [-1, 1].forEach((side) => {
      const lampY = hoodTop - .08;
      const lampX = side * W * .29;
      const lampZ = hoodFrontAt(lampY);
      add(box(.19, .15, .06), DARK, lampX, lampY, lampZ + .03, -hoodPitch);
      add(box(.13, .10, .025), GLASS, lampX, lampY, lampZ + .068, -hoodPitch);
    });
    if (name === 'Cactus') {
      const bumperY = lowerTop - .09;
      const bottomFront = L / 2 - L * profile.lf;
      const topFront = L / 2 - L * profile.sf;
      const hullPitch = Math.atan2(bottomFront - topFront, lowerTop - clr);
      const hullFrontAt = (y) => bottomFront -
        (bottomFront - topFront) * ((y - clr) / (lowerTop - clr));
      add(box(W * .84, .12, .14), DARK, 0, bumperY,
        hullFrontAt(bumperY) + .035, -hullPitch);
    } else {
      add(box(W * .94, .14, .20), DARK, 0, clr + .12, L / 2 + .12);
    }

    const deckLength = cabRear + L / 2 - .10;
    const deckZ = (cabRear - L / 2 + .10) / 2;
    const deckY = lowerTop + (name === 'Cactus' || name === 'Ystervark' ? .06 : .12);
    armor(box(W * .88, .12, deckLength), 'Open vehicle deck', 0, deckY, deckZ);
    if (name === 'T5-52 Condor') {
      const mountBottom = deckY + .06;
      const mountHeight = topY + .04 - mountBottom;
      armor(new THREE.CylinderGeometry(W * .38, W * .42, mountHeight, 16),
        'Elevated artillery mount', 0, mountBottom + mountHeight / 2, M.tur.z);
      [-1, 1].forEach((side) => {
        add(box(.055, .23, deckLength * .88), c.acc,
          side * W * .46, deckY + .15, deckZ);
        for (let i = 0; i < 4; i++) {
          add(box(.07, .28, .06), STEEL, side * W * .46, deckY + .15,
            deckZ - deckLength * .40 + i * deckLength * .27);
        }
      });
    } else if (name === 'Cactus') {
      const cabDepth = Math.min(L * .24, 1.55);
      const cabRear = L / 2 - .50 - cabDepth;
      const grilleZ = cabRear - .48;
      [-1, 1].forEach((side) => {
        const x = side * (W * .47 + .025);
        add(box(.05, .58, .86), DARK, x, lowerTop + .35, grilleZ);
        add(box(.055, .045, .92), c.acc, x, lowerTop + .66, grilleZ);
        add(box(.055, .045, .92), c.acc, x, lowerTop + .04, grilleZ);
        for (let i = 0; i < 7; i++) {
          add(box(.025, .018, .78), STEEL, x + side * .03,
            lowerTop + .12 + i * .075, grilleZ);
        }
      });
      const rearZ = deckZ - deckLength / 2 + .025;
      [-1, 1].forEach((side) => {
        const x = side * W * .20;
        add(box(W * .29, .46, .05), DARK, x, lowerTop + .33, rearZ);
        add(box(W * .32, .055, .08), c.acc, x, lowerTop + .59, rearZ);
        add(box(W * .32, .055, .08), c.acc, x, lowerTop + .07, rearZ);
        for (let i = 0; i < 4; i++) {
          add(box(W * .25, .018, .025), STEEL, x,
            lowerTop + .15 + i * .09, rearZ + .035);
        }
      });
    } else if (name === 'Ystervark') {
      [-1, 1].forEach((side) => {
        add(box(.045, .20, deckLength * .74), c.acc,
          side * W * .46, deckY + .14, deckZ - deckLength * .10);
      });
    }
  } else {
    windowAt(-1, W * .20, .20, .76);
    windowAt(1, W * .20, .20, .76);
  }

  if (name === 'SARC Mk VI') {
    add(box(W * .62, .28, L * .24), c.body, 0, lowerTop + .18, L * .27);
    add(box(W * .70, .08, .12), DARK, 0, lowerTop + .06, L / 2 + .03);
  } else if (name === 'Bismarck' || name === 'Rooikat MTTD') {
    const ventLength = name === 'Rooikat MTTD' ? .72 : .58;
    add(box(W * .30, .025, ventLength), DARK, 0, topY + .016, -L * .35);
    for (let i = 0; i < 5; i++) {
      add(box(W * .27, .018, .035), STEEL, 0, topY + .034,
        -L * .35 - ventLength * .4 + i * ventLength * .2);
    }
    [-1, 1].forEach((side) => {
      add(box(.08, .16, L * .68), c.acc, side * (W / 2 + .035), lowerTop + .13, -.02);
    });
  } else if (name === 'Concept 1') {
    [-1, 1].forEach((side) => {
      add(box(.06, .12, L * .62), c.acc, side * (W / 2 + .03), lowerTop + .08, -.04);
    });
  } else if (name === 'Concept 2') {
    add(box(W * .38, .08, .52), c.acc, 0, lowerTop + .12, L * .24);
  } else if (name === 'Concept 3') {
    [-1, 1].forEach((side) => {
      for (let i = 0; i < 3; i++) sideWindow(side, L * .20 - i * .72, .42, .24, topY - .25);
    });
  } else if (name === 'Skokiaan' || name === 'T6 Turret') {
    [-1, 1].forEach((side) => {
      add(box(.09, .12, L * .74), c.acc, side * (W / 2 + .045), lowerTop + .08, 0);
    });
  } else if (name === 'G6 Rhino') {
    add(box(W * .64, .16, .40), DARK, 0, lowerTop + .18, L / 2 + .10);
    [-1, 1].forEach((side) => {
      add(box(.15, .12, .46), c.acc, side * W * .36, lowerTop + .12, -L * .36);
      add(box(.10, .10, .18), DARK, side * W * .36, lowerTop + .12, -L * .36);
    });
  } else if (name === 'ZA-35') {
    [-1, 1].forEach((side) => {
      add(box(.12, .11, L * .74), c.acc, side * (W / 2 + .035), lowerTop + .10, 0);
    });
  }
}

function hullDeco(c, hull, st, topY, lowerTop, mm, hullProfile = st) {
  const S = c.spec, M = S.m, L = M.L, W = M.W, H = M.H, tracked = M.kind === 'tracked';
  const clr = Number.isFinite(M.clr) ? M.clr : 0.46;
  const R = (tracked
    ? ZA_CONCEPT_TANK_HULLS[hullProfile] || THULL[hullProfile] || THULL[st] || THULL.centurion
    : ZA_CONCEPT_WHEELED_HULLS[hullProfile] || WHULL[hullProfile] || WHULL[st] || WHULL.ratel),
    front = L / 2 - (tracked ? R.g : R.tf);
  const add = (geo, mat, x, y, z, rx, ry, rz) => c.mesh(hull, geo, mat, x, y, z, rx, ry, rz);
  // glacis plane helper: point on the front slope at height fraction t
  const gl = (t) => { const z0 = L / 2 - (tracked ? R.nf : R.wf), y0 = lowerTop; return [y0 + (topY - y0) * t, z0 + (front - z0) * t]; };
  const glA = Math.atan2((L / 2 - (tracked ? R.nf : R.wf)) - front, topY - lowerTop); // slope angle from vertical
  const clamp01 = (v) => Math.max(0, Math.min(1, v));
  const hullSideHalfAt = (y) => {
    const frac = clamp01((y - lowerTop) / Math.max(.01, topY - lowerTop));
    if (tracked) {
      const tw = M.tw || Math.max(.38, Math.min(.66, W * .17));
      const baseHalf = R.wide ? W / 2 : (W - 2 * tw - .04) / 2 + .04;
      return baseHalf - (R.ss || 0) * frac;
    }
    return W / 2 - (R.ss || 0) * frac;
  };
  const sideCentre = (side, y, thickness) =>
    side * (hullSideHalfAt(y) + thickness / 2 + .004);
  if (ZA_REBUILT_PROTOTYPES.has(c.name)) {
    buildReworkedPrototypeHull(c, hull, topY, lowerTop, mm);
    return;
  }
  // headlights
  if (st === 'ratel' || st === 'zt3') {
    // Keep the cabin the same size; set its lower front corner 1 cm behind
    // the sloped upper front plate instead of enlarging or bending the cab.
    const cabW = W * .28;
    const cabH = .42;
    const cabDepth = .72;
    const cabBottomY = topY - cabH;
    const cabY = cabBottomY + cabH / 2;
    const zLow = L / 2 - R.wf;
    const zHigh = L / 2 - R.tf;
    const tBottom = (cabBottomY - lowerTop) / (topY - lowerTop);
    const frontAtBottom = zLow + (zHigh - zLow) * tBottom;
    const cabFrontGap = .01;
    const cabZ = frontAtBottom - cabFrontGap - cabDepth / 2;
    const cabFrontZ = cabZ + cabDepth / 2;
    const cabRearZ = cabZ - cabDepth / 2;
    const frame = DARK.clone(); frame.side = THREE.DoubleSide;
    const glass = GLASS.clone(); glass.side = THREE.DoubleSide;

    c.armorM(hull, box(cabW, cabH, cabDepth), c.body, mm,
      'Separate driver cabin', 'hull', 0, cabY, cabZ);

    // A separate rear brace begins 1 cm behind the cabin and reaches onto
    // the upper-hull roof. Its top view is triangular; its sides taper 10°.
    const supportFrontZ = cabRearZ;
    const roofFrontZ = L / 2 - R.tf;
    const supportBackZ = roofFrontZ - .02;
    const supportDepth = supportFrontZ - supportBackZ;
    const supportOuterHalf = Math.min(W / 2 - .16, cabW * 1.4);
    const supportSideInset = Math.tan(10 * Math.PI / 180) * cabH;
    const supportBottomY = cabBottomY;
    const supportTopY = topY + .003;
    const cabHalf = cabW / 2;

    const braceTop = [
      [-cabHalf, supportFrontZ],
      [ cabHalf, supportFrontZ],
      [0, supportBackZ]
    ];
    const braceBottom = [
      [-cabHalf - supportSideInset, supportFrontZ],
      [ cabHalf + supportSideInset, supportFrontZ],
      [0, supportBackZ]
    ];
    c.armorM(hull, loft([
      [supportBottomY, braceBottom],
      [supportTopY, braceTop]
    ]), c.body, mm, 'Cabin triangular rear brace');

    // Side fillers make the top of the rear brace level and continuous.
    const leftFillTop = [
      [-supportOuterHalf, supportFrontZ],
      [-cabHalf, supportFrontZ],
      [0, supportBackZ],
      [-supportOuterHalf, supportBackZ]
    ];
    const leftFillBottom = [
      [-supportOuterHalf - supportSideInset, supportFrontZ],
      [-cabHalf - supportSideInset, supportFrontZ],
      [0, supportBackZ],
      [-supportOuterHalf - supportSideInset, supportBackZ]
    ];
    c.armorM(hull, loft([
      [supportBottomY, leftFillBottom],
      [supportTopY, leftFillTop]
    ]), c.body, mm, 'Left cabin support filler');

    const rightFillTop = [
      [cabHalf, supportFrontZ],
      [supportOuterHalf, supportFrontZ],
      [supportOuterHalf, supportBackZ],
      [0, supportBackZ]
    ];
    const rightFillBottom = [
      [cabHalf + supportSideInset, supportFrontZ],
      [supportOuterHalf + supportSideInset, supportFrontZ],
      [supportOuterHalf + supportSideInset, supportBackZ],
      [0, supportBackZ]
    ];
    c.armorM(hull, loft([
      [supportBottomY, rightFillBottom],
      [supportTopY, rightFillTop]
    ]), c.body, mm, 'Right cabin support filler');

    // Extend the visible side glazing along the new rear side section;
    // the front cab face and its angle remain unchanged.
    const sideRun = Math.sqrt(cabHalf * cabHalf + supportDepth * supportDepth);
    const sideAngle = Math.atan2(-supportDepth, cabHalf);
    const sideWindowZ = (supportFrontZ + supportBackZ) / 2;
    [-1, 1].forEach((side) => {
      const sideRot = side > 0 ? sideAngle : Math.PI - sideAngle;
      const sideX = side * (cabHalf / 2 + .012);
      add(new THREE.PlaneGeometry(sideRun * .82, cabH * .48),
        frame, sideX, cabY, sideWindowZ, 0, sideRot);
      add(new THREE.PlaneGeometry(sideRun * .68, cabH * .34),
        glass, side * (cabHalf / 2 + .022), cabY, sideWindowZ, 0, sideRot);
    });

    // Front glazing stays flat and keeps its original size and position
    // relative to the cab; do not tilt the cab's outer front face further.
    add(new THREE.PlaneGeometry(cabW * .72, cabH * .48),
      frame, 0, cabY, cabFrontZ + .012);
    add(new THREE.PlaneGeometry(cabW * .60, cabH * .36),
      glass, 0, cabY, cabFrontZ + .022);
    [-1, 1].forEach((side) => {
      const sideRot = side * Math.PI / 2;
      add(new THREE.PlaneGeometry(cabDepth * .55, cabH * .48),
        frame, side * (cabW / 2 + .012), cabY, cabZ, 0, sideRot);
      add(new THREE.PlaneGeometry(cabDepth * .43, cabH * .35),
        glass, side * (cabW / 2 + .022), cabY, cabZ, 0, sideRot);
    });
    add(box(.28, .025, .22), c.body, 0,
      cabY + cabH / 2 + .015, cabZ - cabDepth * .24);
  } else if (st === 'zt3') {
    // Keep the ZT3's existing simple front glazing unchanged.
    const [cabY, cabZ] = gl(.78);
    const cabW = W * .58;
    const cabH = .27;
    const panelZ = cabZ + .012;
    add(new THREE.PlaneGeometry(cabW, cabH), DARK, 0, cabY, panelZ, -glA);
    add(new THREE.PlaneGeometry(cabW * .91, cabH * .76), GLASS, 0, cabY, panelZ + .008, -glA);
    [-1, 1].forEach((side) => {
      add(box(.025, cabH * .82, .018), DARK, side * cabW * .17, cabY, panelZ + .014, -glA);
    });
    add(box(.42, .035, .36), c.acc, 0, topY + .012, L / 2 - R.tf - .48);
  }

  if (st === 'rooikat') {
    add(box(W * .7, .05, .9), DARK, 0, topY + .02, -L / 2 + 1.0);
    add(box(.3, .1, .06), GLASS, 0, gl(.9)[0], gl(.9)[1] + .03, -glA);
    [-1, 1].forEach((s) => add(box(.06, .2, 2.6), c.body, s * (W / 2 - R.ss * .4), lowerTop + .28, -.2));
  }
  if (st === 'badger') {
    const sidePlateY = lowerTop + .36;
    [-1, 1].forEach((s) => c.armorM(hull, box(.05, .7, L * .62), c.body, 16, 'Add-on side armor', 'hull', sideCentre(s, sidePlateY, .05), sidePlateY, -.3));
    add(box(.9, .12, .04), GLASS, -W * .15, gl(.92)[0], gl(.92)[1] + .03, -glA);
  }
  if (st === 'brdm') {
    add(box(1.2, .25, .5), DARK, 0, topY - .1, L / 2 - R.tf - .25, -.5);
    [-1, 1].forEach((s) => {
      add(box(.3, .16, .05), GLASS, s * .35, gl(.75)[0], gl(.75)[1] + .03, -glA);
      // Keep the simplified BRDM-2 to its four main road wheels.
    });
  }

  // Restore the legacy Centurion / Olifant stowage silhouette.
  if (st === 'centurion' || st === 'olifantB' || st === 'olifant2') {
    [-1, 1].forEach((side) => {
      for (let i = 0; i < 3; i++) {
        add(box(.42, .3, L * .2), c.acc,
          side * (W / 2 - .24), lowerTop + .15, -L * .3 + i * L * .23);
      }
    });
    add(box(W * .6, .1, .3), DARK, 0, topY + .05, -L / 2 + .35);
    if (st !== 'centurion') {
      [-1, 1].forEach((side) => add(box(.5, .35, .5), c.acc,
        side * (W / 2 - .3), topY + .17, -L / 2 + .7));
    }
    // Olifant Mk2's extra bow panel is represented as a thin cosmetic surface.
    if (st === 'olifant2') {
      const [panelY, panelZ] = gl(.80);
      add(box(W * .64, .08, .62), c.acc, 0, panelY, panelZ + .025, -glA);
    }
  }

  // Restore the TTD's characteristic long side storage boxes.
  if (st === 'ttd') {
    [-1, 1].forEach((side) => add(box(.4, .28, L * .5), c.acc,
      side * (W / 2 - .24), lowerTop + .14, -L * .1));
  }

  // Original arcade-only exterior shapes. These change the vehicle body only;
  // they do not add or alter weapon systems, sights, controls, or firing logic.
  if (st === 'concept1') {
    const front = L / 2 - R.tf;
    add(box(W * .62, .10, .36), c.acc, 0, lowerTop + .08, front + .02);
    [-1, 1].forEach((side) => {
      const panelY = lowerTop + .18, windowY = topY - .18, sideDetailY = lowerTop + .24;
      add(box(.08, .17, .72), c.acc, sideCentre(side, panelY, .08), panelY, L * .23);
      add(box(.045, .12, .20), GLASS, sideCentre(side, windowY, .045), windowY, front + .02);
      add(box(.06, .34, L * .5), DARK, sideCentre(side, sideDetailY, .06), sideDetailY, -.2);
    });
    add(box(W * .36, .08, .13), DARK, 0, topY - .12, -L * .42);
  }
  if (st === 'concept2') {
    const front = L / 2 - R.tf;
    add(box(W * .72, .12, .42), c.acc, 0, lowerTop + .08, front + .02);
    [-1, 1].forEach((side) => {
      const panelY = lowerTop + .16, windowY = topY - .15, detailY = lowerTop + .13;
      add(box(.09, .14, L * .62), c.acc, sideCentre(side, panelY, .09), panelY, -.02);
      add(box(.05, .10, .18), GLASS, sideCentre(side, windowY, .05), windowY, front + .015);
      add(box(.08, .09, .12), DARK, sideCentre(side, detailY, .08), detailY, L * .32);
    });
    add(box(W * .55, .1, .14), DARK, 0, topY - .1, -L * .44);
  }
  if (st === 'concept3') {
    // Taller, roomier carrier-style shell. Side trim follows the upper-hull taper.
    [-1, 1].forEach((side) => {
      for (let i = 0; i < 3; i++) {
        const windowY = topY - .28 + i * 0;
        const z = .55 - i * .82;
        add(box(.035, .24, .48), DARK, sideCentre(side, windowY, .035), windowY, z);
        add(box(.045, .16, .34), GLASS, sideCentre(side, windowY, .045), windowY, z);
      }
      const skirtY = lowerTop + .08;
      add(box(.09, .10, L * .72), c.acc, sideCentre(side, skirtY, .09), skirtY, -.06);
    });
    add(box(W * .5, .62, .06), c.acc, 0, topY - .32, -L / 2 + .04);
    add(box(W * .32, .38, .035), DARK, 0, topY - .32, -L / 2 + .05);
    add(box(W * .74, .08, .18), c.acc, 0, lowerTop + .1, L * .34);
  }
  if (c.name === 'Bosvark AA' || c.name === 'T5-52 Condor') {
    bosvarkTruckDeco(c, hull, topY, lowerTop, mm, front, gl, glA);
  }

  // Vehicle-specific body details. Cosmetic fittings stay visual-only; structural
  // hull additions use armorM so the hit geometry follows the visible silhouette.
  // This section does not alter weapon parts, armor values, handling or firing.
  if (S.nat === 'ZA' && S.gameOnlyStats === true) {
    const sidePanel = (side, z, width, height, y, material = c.acc) =>
      add(box(.055, height, width), material, side * (W / 2 + .045), y, z);
    const sideLocker = (side, z, width = .62, height = .24, y = lowerTop + .25) =>
      add(box(.18, height, width), c.acc, side * (W / 2 + .09), y, z);
    const frontWindow = (side, width, height, t = .76) => {
      const [wy, wz] = gl(t);
      add(new THREE.PlaneGeometry(width, height), DARK,
        side * W * .22, wy, wz + .022, -glA);
      add(new THREE.PlaneGeometry(width * .88, height * .80), GLASS,
        side * W * .22, wy, wz + .035, -glA);
    };

    if (c.name === 'SARC Mk VI') {
      // Older reconnaissance-car body: side-mounted spare wheel and separated access panels.
      const side = -1, spareR = M.wr * .78, spareX = side * (W / 2 + .16);
      add(cylX(spareR, .15, 20), RUBBER, spareX, lowerTop + .24, -L * .16);
      add(cylX(spareR * .58, .16, 18), STEEL, spareX, lowerTop + .24, -L * .16);
      [-1, 1].forEach(s => {
        sidePanel(s, -.26, L * .42, .16, lowerTop + .20);
        sidePanel(s, .48, L * .24, .12, lowerTop + .18, DARK);
      });
    } else if (c.name === 'Cheetah Mk.I' || c.name === 'Cheetah Mk.II') {
      // Low armoured-car nose, glazed front corners and long wheel-arch fender lines.
      frontWindow(-1, .28, .18, .80);
      frontWindow(1, .28, .18, .80);
      [-1, 1].forEach(side => {
        add(box(.075, .075, L * .72), c.acc,
          side * (W / 2 + .055), lowerTop + .10, -.04);
        add(box(.12, .13, .52), DARK,
          side * (W / 2 + .07), lowerTop + .22, -L * .26);
      });
    } else if (c.name === 'Bismarck') {
      // Heavier eight-wheel prototype body with broad, segmented side service panels.
      [-1, 1].forEach(side => {
        for (let i = 0; i < 4; i++) {
          const z = -L * .34 + i * L * .22;
          sidePanel(side, z, L * .15, .25, lowerTop + .27);
          add(box(.018, .035, L * .10), DARK,
            side * (W / 2 + .078), lowerTop + .40, z);
        }
        sideLocker(side, -L * .25, .72, .22, lowerTop + .29);
      });
    } else if (c.name === 'Rooikat MTTD') {
      // Demonstrator hull: removable-looking service covers and a restrained rear deck grille.
      [-1, 1].forEach(side => {
        sideLocker(side, -L * .18, .72, .24, lowerTop + .30);
        sidePanel(side, L * .22, .62, .18, lowerTop + .19, DARK);
      });
      add(box(W * .34, .025, L * .12), DARK, 0, topY + .02, -L * .34);
      for (let i = 0; i < 4; i++) {
        add(box(W * .29, .016, .035), STEEL, 0, topY + .038, -L * .39 + i * .11);
      }
    } else if (c.name === 'Skokiaan') {
      // Tracked modernisation demonstrator: access covers and separated fender lockers.
      [-1, 1].forEach(side => {
        sideLocker(side, -L * .26, .58, .22, lowerTop + .18);
        sidePanel(side, L * .20, .72, .20, lowerTop + .24);
      });
      [-1, 1].forEach(side => {
        add(box(W * .16, .025, .28), c.acc, side * W * .23, topY + .025, -L * .34);
      });
    } else if (c.name === 'G6 Rhino') {
      // The G6 has a distinct forward crew cab and a rear artillery turret.
      const cabW = W * .66, cabH = .58, cabD = 1.05;
      const cabZ = L / 2 - cabD / 2 - .18, cabY = topY - cabH / 2;
      c.armorM(hull, box(cabW, cabH, cabD), c.body, mm,
        'Armoured crew cab', 'hull', 0, cabY, cabZ);
      const cabFront = cabZ + cabD / 2 + .012;
      [-1, 1].forEach((side) => {
        add(new THREE.PlaneGeometry(cabW * .42, cabH * .52), DARK,
          side * cabW * .24, cabY + .02, cabFront);
        add(new THREE.PlaneGeometry(cabW * .36, cabH * .42), GLASS,
          side * cabW * .24, cabY + .02, cabFront + .008);
        add(new THREE.PlaneGeometry(cabD * .56, cabH * .48), DARK,
          side * (cabW / 2 + .012), cabY + .02, cabZ, 0, side * Math.PI / 2);
        add(new THREE.PlaneGeometry(cabD * .44, cabH * .38), GLASS,
          side * (cabW / 2 + .022), cabY + .02, cabZ, 0, side * Math.PI / 2);
      });
      add(box(W * .88, .15, .16), DARK, 0, clr + .18, L / 2 + .045);
      [-1, 1].forEach(side => {
        sideLocker(side, -L * .23, .78, .32, lowerTop + .28);
        add(box(.10, .22, .045), STEEL,
          side * (W / 2 + .13), lowerTop + .26, L * .22);
      });
    } else if (c.name === 'T6 Turret') {
      // Tracked test chassis: clean access panels and long fender-edge strips.
      [-1, 1].forEach(side => {
        sidePanel(side, -.24, L * .40, .28, lowerTop + .26);
        sidePanel(side, .35, L * .22, .20, lowerTop + .20, DARK);
        add(box(.08, .045, L * .82), c.acc, side * (W / 2 + .06), lowerTop + .04, 0);
      });
    } else if (c.name === 'T5-52 Condor') {
      // Heavy truck-carrier exterior: cab steps, mirrors and side lockers around the deck.
      [-1, 1].forEach(side => {
        sideLocker(side, -L * .24, .74, .24, lowerTop + .30);
        add(box(.28, .065, .42), DARK, side * (W / 2 + .15), clr + .22, L * .20);
        add(box(.07, .035, .34), STEEL, side * (W / 2 + .16), clr + .18, L * .20);
      });
    } else if (c.name === 'Cactus') {
      // Compact utility 4x4 body with simple storage cases on the rear service deck.
      frontWindow(-1, .26, .17, .78);
      frontWindow(1, .26, .17, .78);
      [-1, 1].forEach(side => {
        sideLocker(side, -L * .18, .58, .26, lowerTop + .26);
        add(box(.06, .09, .48), DARK, side * (W / 2 + .02), lowerTop + .42, -.12);
      });
      add(box(W * .44, .035, .26), DARK, 0, lowerTop + .19, -L * .34);
    } else if (c.name === 'Ystervark') {
      // Utility carrier body: taller blank equipment lockers and reinforced side steps.
      frontWindow(-1, .27, .18, .76);
      frontWindow(1, .27, .18, .76);
      [-1, 1].forEach(side => {
        sideLocker(side, -L * .20, .72, .34, lowerTop + .30);
        add(box(.30, .06, .38), STEEL, side * (W / 2 + .15), clr + .18, .18);
      });
      add(box(W * .42, .035, .30), DARK, 0, lowerTop + .20, -L * .32);
    } else if (c.name === 'ZA-35') {
      // Eight-wheel development chassis: forward glazing, long fender rails and rear service lockers.
      frontWindow(-1, .30, .22, .78);
      frontWindow(1, .30, .22, .78);
      [-1, 1].forEach(side => {
        sideLocker(side, -L * .22, .72, .30, lowerTop + .30);
        add(box(.075, .075, L * .70), c.acc,
          side * (W / 2 + .055), lowerTop + .09, -.02);
      });
    } else if (c.name === 'Concept 1' || c.name === 'Concept 2' || c.name === 'Concept 3') {
      // Keep the three programme concepts visually separate with small body-only trim.
      const panelZ = c.name === 'Concept 3' ? -.22 : -.08;
      [-1, 1].forEach(side => {
        sidePanel(side, panelZ, L * .20, .12, lowerTop + .13, DARK);
      });
    }
  }

  // Extra exterior dressing for the original fictional South African tank line.
  // These are cosmetic meshes only: they do not add armour, modules, weapons,
  // sights, damage surfaces or collision behaviour.
  const zaConceptGround = S.nat === 'ZA' && S.cat === 'army' &&
    S.gameOnlyStats === true && !!ZA_CONCEPT_TANK_FINISH[c.name];
  if (zaConceptGround) {
    const rank = Math.max(1, Number(S.rank) || 1);
    const [lampY, lampZ] = gl(.2);

    // Paired protected marker lamps on the glacis.
    [-1, 1].forEach((side) => {
      const x = side * W * .34;
      add(box(.18, .12, .055), DARK, x, lampY, lampZ + .035, -glA);
      add(box(.12, .07, .025), GLASS, x, lampY, lampZ + .068, -glA);
    });

    // Rear engine-deck ventilation grille and shallow slats.
    const grilleZ = -L * .34;
    const grilleLength = Math.min(.62, L * .16);
    add(box(W * .34, .025, grilleLength), DARK, 0, topY + .014, grilleZ);
    for (let i = 0; i < 5; i++) {
      add(box(W * .29, .016, .035), STEEL, 0, topY + .032,
        grilleZ - grilleLength * .38 + i * grilleLength * .19);
    }

    // Distinct, non-functional fender and side-panel dressing for the fictional designs.
    // These pieces are display-only and are not registered as armour or collision surfaces.
    if (tracked) {
      const panelCount = rank >= 4 ? 4 : rank >= 2 ? 3 : 2;
      const panelLength = Math.min(.62, L * .17);
      const panelHeight = Math.min(.34, H * .32);
      const firstPanelZ = -L * .30;
      const lastPanelZ = L * .28;
      [-1, 1].forEach((side) => {
        for (let i = 0; i < panelCount; i++) {
          const z = panelCount === 1 ? 0 : firstPanelZ + (lastPanelZ - firstPanelZ) * i / (panelCount - 1);
          const x = side * (W / 2 + .055);
          const y = lowerTop + panelHeight * .50;
          add(box(.065, panelHeight, panelLength), c.acc, x, y, z);
          add(box(.018, .025, panelLength * .86), DARK, side * (W / 2 + .092),
            y + panelHeight * .40, z);
          [-1, 1].forEach((end) => {
            add(new THREE.SphereGeometry(.021, 6, 5), STEEL,
              side * (W / 2 + .105), y + panelHeight * .28, z + end * panelLength * .34);
          });
          [-1, 1].forEach((end) => {
            add(box(.02, .045, .035), STEEL,
              side * (W / 2 + .095), y - panelHeight * .34, z + end * panelLength * .36);
          });
        }
      });
    }

    // Low-profile inspection covers and paired lifting eyes on the rear deck.
    [-1, 1].forEach((side) => {
      add(box(W * .12, .025, Math.min(.38, L * .11)), c.acc,
        side * W * .22, topY + .025, -L * .34);
      add(new THREE.TorusGeometry(.045, .012, 5, 10), STEEL,
        side * W * .36, topY + .065, -L * .43, Math.PI / 2);
    });

    // Small exterior service lockers and tie-down rails, kept separate from
    // the model's armour and damage geometry.
    const lockerY = lowerTop + (topY - lowerTop) * .38;
    [-1, 1].forEach((side) => {
      const x = side * (W / 2 + .09);
      add(box(.16, .22, Math.min(.62, L * .16)), c.acc,
        x, lockerY, -L * .23);
      add(box(.035, .045, .27), DARK, side * (W / 2 + .18),
        lockerY + .02, -L * .23);
      if (rank >= 2) {
        add(box(.045, .10, L * .22), DARK,
          side * (W / 2 + .035), lockerY + .22, -L * .02);
        add(box(.055, .025, L * .19), STEEL,
          side * (W / 2 + .06), lockerY + .275, -L * .02);
      }
    });

    // Simple towing eyes and rear running lamps for a finished exterior.
    [-1, 1].forEach((side) => {
      const x = side * W * .30;
      add(new THREE.TorusGeometry(.085, .02, 6, 12), STEEL,
        x, clr + .14, L / 2 + .055);
      add(new THREE.TorusGeometry(.085, .02, 6, 12), STEEL,
        x, clr + .14, -L / 2 - .055);
      add(box(.14, .12, .05), DARK, side * W * .34,
        clr + .2, -L / 2 - .015);
      add(box(.09, .07, .025), GLASS, side * W * .34,
        clr + .2, -L / 2 - .045);
    });

    // Higher-rank concepts receive a rear stowage rack, not an armour package.
    if (rank >= 4) {
      add(box(W * .54, .24, .08), DARK, 0, topY + .16, -L / 2 + .25);
      add(box(W * .48, .12, .32), c.acc, 0, topY + .24, -L / 2 + .25);
      [-1, 1].forEach((side) => {
        add(box(.04, .28, .04), STEEL,
          side * W * .25, topY + .16, -L / 2 + .25);
      });
    }
  }
}


function bosvarkTruckDeco(c, hull, topY, lowerTop, mm, front, gl, glA) {
  const M = c.spec.m, L = M.L, W = M.W, clr = Number.isFinite(M.clr) ? M.clr : .46;
  const add = (geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) =>
    c.mesh(hull, geo, mat, x, y, z, rx, ry, rz);

  // The model's forward direction is +Z. Keep the truck body independent
  // of any weapon assembly: this section builds only the ordinary 6x6 cab,
  // bonnet, chassis, cargo deck and road-going exterior fittings.
  const deckY = lowerTop + .12;
  const deckFront = .96;
  const deckRear = -L / 2 + .14;
  const deckLength = deckFront - deckRear;
  const deckMid = (deckFront + deckRear) / 2;

  // Exposed chassis rails and cross-members beneath the body and deck.
  [-1, 1].forEach(side => {
    add(box(.17, .24, L * .90), DARK, side * W * .30, lowerTop - .17, 0);
  });
  [-2.45, -.95, 1.25].forEach(z => {
    add(box(W * .80, .13, .16), STEEL, 0, lowerTop - .13, z);
  });

  // A shaped, low bonnet in front of the upright cab. Its chamfered loft
  // gives it a truck-like nose rather than another plain cube.
  const hoodFront = L / 2 - .07;
  const hoodRear = L / 2 - 1.02;
  const hoodBottom = lowerTop + .09;
  const hoodTop = lowerTop + .43;
  const hood = loft([
    [hoodBottom, sec(W * .38, hoodFront, hoodRear, [.16, .12], [.14, .12], 3)],
    [hoodTop, sec(W * .35, hoodFront - .04, hoodRear + .10, [.13, .10], [.12, .10], 3)]
  ]);
  add(hood, c.body);
  // Two shallow bonnet seams make the front deck read as a shaped truck panel.
  [-1, 1].forEach(side => {
    add(box(.025, .018, .72), c.acc, side * W * .285, hoodTop + .008, (hoodFront + hoodRear) / 2);
  });

  // Broad dark radiator grille, horizontal grille bars and front lamps.
  add(box(W * .64, .38, .045), DARK, 0, lowerTop + .27, L / 2 + .006, 0, 0, 0);
  for (let i = 0; i < 5; i++) {
    add(box(W * .56, .018, .018), STEEL, 0, lowerTop + .13 + i * .065, L / 2 + .035);
  }
  [-1, 1].forEach(side => {
    const lampX = side * W * .405;
    add(box(.25, .19, .075), c.acc, lampX, lowerTop + .27, L / 2 + .012);
    add(box(.17, .12, .035), GLASS, lampX, lowerTop + .28, L / 2 + .055);
    add(box(.09, .07, .025), STEEL, side * W * .485, lowerTop + .28, L / 2 + .045);
  });

  // Heavy but simple front bumper and lower valance.
  add(box(W * 1.08, .19, .24), DARK, 0, clr + .12, L / 2 + .12);
  [-1, 1].forEach(side => {
    add(box(.18, .10, .15), STEEL, side * W * .39, clr + .12, L / 2 + .25);
  });

  // Split windscreen follows the cab's slightly sloped front face.
  const [screenY, screenZ] = gl(.76);
  [-1, 1].forEach(side => {
    const x = side * W * .19;
    add(new THREE.PlaneGeometry(W * .34, .40), DARK, x, screenY, screenZ + .012, -glA);
    add(new THREE.PlaneGeometry(W * .305, .34), GLASS, x, screenY, screenZ + .023, -glA);
  });
  add(box(.045, .42, .025), c.acc, 0, screenY, screenZ + .018, -glA);

  // Side door glazing, small rear quarter windows and clear door outlines.
  [-1, 1].forEach(side => {
    const x = side * (W / 2 + .014);
    add(new THREE.PlaneGeometry(.78, .42), DARK, x, topY - .34, 1.88, 0, side * Math.PI / 2);
    add(new THREE.PlaneGeometry(.68, .33), GLASS, x + side * .012, topY - .34, 1.88, 0, side * Math.PI / 2);
    add(new THREE.PlaneGeometry(.32, .30), DARK, x, topY - .35, 1.16, 0, side * Math.PI / 2);
    add(new THREE.PlaneGeometry(.25, .23), GLASS, x + side * .012, topY - .35, 1.16, 0, side * Math.PI / 2);

    // Door seam and handle.
    add(box(.024, .66, .025), DARK, side * (W / 2 + .018), topY - .69, 1.38);
    add(box(.035, .045, .17), STEEL, side * (W / 2 + .038), topY - .66, 1.55);

    // Mirror arm and mirror housing.
    add(box(.035, .025, .34), DARK, side * (W / 2 + .10), topY - .38, 2.48);
    add(box(.10, .18, .08), DARK, side * (W / 2 + .16), topY - .34, 2.57);

    // Lower door skin, hinges and a more readable two-piece access step.
    add(box(.045, .40, .72), c.body, side * (W / 2 + .018), topY - .77, 1.52);
    [1.18, 1.82].forEach(z => {
      add(box(.055, .10, .075), STEEL, side * (W / 2 + .048), topY - .77, z);
    });
    add(box(.30, .075, .46), DARK, side * (W / 2 + .13), clr + .20, 1.26);
    add(box(.26, .035, .38), STEEL, side * (W / 2 + .13), clr + .145, 1.26);
    for (let rib = 0; rib < 3; rib++) {
      add(box(.23, .018, .035), DARK, side * (W / 2 + .13), clr + .225, 1.12 + rib * .14);
    }
  });

  // Flat roof edge and small, non-functional marker lamps.
  add(box(W * .90, .055, .12), c.acc, 0, topY + .025, .88);
  [-1, 1].forEach(side => {
    add(box(.11, .055, .09), STEEL, side * W * .34, topY + .06, .88);
  });

  // External upright air-intake / exhaust-style pipes as visual truck fittings.
  [-1, 1].forEach(side => {
    const pipeX = side * (W * .43);
    const pipeZ = 2.73;
    add(new THREE.CylinderGeometry(.055, .075, .95, 12), DARK, pipeX, lowerTop + .73, pipeZ);
    add(new THREE.CylinderGeometry(.085, .085, .075, 12), STEEL, pipeX, lowerTop + 1.22, pipeZ);
  });

  // Rounded wheel-arch lips over all six tyres. The underlying wheel and
  // suspension positions remain controlled by the existing vehicle data.
  const wheelWidth = M.wr * .7;
  M.axles.forEach(z => [-1, 1].forEach(side => {
    const wheelX = side * (W / 2 - wheelWidth / 2 - .02);
    add(new THREE.TorusGeometry(M.wr * 1.12, .045, 6, 28, Math.PI),
      c.acc, wheelX, M.wr, z, 0, Math.PI / 2, 0);
    add(box(.48, .045, M.wr * 2.18), c.acc,
      wheelX, lowerTop + .015, z);
  }));

  // Long open cargo deck with transverse floor ribs and drop-side rails.
  add(box(W * .94, .11, deckLength), c.body, 0, deckY - .05, deckMid);
  for (let i = 0; i < 11; i++) {
    const z = deckFront - .22 - i * ((deckLength - .42) / 10);
    add(box(W * .84, .024, .045), c.acc, 0, deckY + .008, z);
  }
  [-1, 1].forEach(side => {
    add(box(.065, .25, deckLength), c.acc, side * W * .46, deckY + .13, deckMid);
    [deckFront - .10, deckFront - 1.25, deckFront - 2.45, deckRear + 1.10, deckRear + .13].forEach(z => {
      add(box(.075, .31, .075), STEEL, side * W * .46, deckY + .14, z);
      add(box(.085, .075, .055), STEEL, side * (W * .46 + .035), deckY + .015, z);
    });
  });

  // Front bulkhead and rear tailgate for a conventional cargo body.
  add(box(W * .92, .28, .075), c.acc, 0, deckY + .14, deckFront - .035);
  add(box(W * .93, .25, .075), c.acc, 0, deckY + .125, deckRear);

  // Rear lamps and bumper; purely exterior details.
  [-1, 1].forEach(side => {
    add(box(.18, .22, .07), DARK, side * W * .39, deckY + .16, deckRear - .055);
    add(box(.11, .13, .035), GLASS, side * W * .39, deckY + .17, deckRear - .098);
  });
  add(box(W * .92, .12, .18), STEEL, 0, clr + .10, deckRear - .14);
  // Flexible-looking rear mudflaps are cosmetic body details only.
  [-1, 1].forEach(side => {
    add(box(.055, .42, .10), DARK, side * (W / 2 - .25), clr + .22, -2.72);
    add(box(.08, .055, .12), STEEL, side * (W / 2 - .25), clr + .43, -2.72);
  });
}
function buildReworkedPrototypeTurret(c, tu, w, l, h, mm) {
  const add = (geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) =>
    c.mesh(tu, geo, mat, x, y, z, rx, ry, rz);
  const plate = (geo, name, x = 0, y = 0, z = 0, mat = c.acc) =>
    c.armorM(tu, geo, mat, mm, name, 'turret', x, y, z);
  const hatch = (x, z, radius = .22) => {
    add(new THREE.CylinderGeometry(radius, radius, .04, 12), c.acc, x, h + .02, z);
    add(new THREE.CylinderGeometry(radius * .72, radius * .72, .025, 12), DARK, x, h + .052, z);
  };

  if (c.name === 'SARC Mk VI') {
    hatch(-w * .22, -l * .10, .18);
    add(box(.12, .08, .20), DARK, w * .26, h * .88, -l * .22);
  } else if (c.name === 'Cheetah Mk.I') {
    hatch(-w * .24, -l * .16, .20);
    add(box(w * .24, .12, .20), c.acc, w * .25, h * .88, -l * .28);
  } else if (c.name === 'Cheetah Mk.II') {
    hatch(-w * .24, -l * .12, .22);
    add(box(w * .34, h * .18, .24), c.acc, 0, h * .88, -l * .38);
    add(box(.32, .16, .28), DARK, w * .24, h * .84, l * .14);
  } else if (c.name === 'Bismarck') {
    [-1, 1].forEach((side) => {
      plate(box(.08, h * .55, l * .58), 'Turret side armor',
        side * (w / 2 + .02), h * .42, -l * .08);
    });
    hatch(-w * .24, -l * .12, .25);
    add(box(w * .36, h * .20, .34), c.acc, 0, h * .34, -l * .52);
  } else if (c.name === 'Rooikat MTTD') {
    hatch(-w * .24, -l * .18, .22);
    add(box(w * .22, .18, .28), DARK, w * .25, h + .12, -l * .15);
    add(box(w * .16, .14, .20), STEEL, w * .25, h + .28, -l * .15);
    add(box(w * .42, h * .16, .18), c.acc, 0, h * .30, -l * .52);
  } else if (c.name === 'Concept 1') {
    hatch(-w * .20, -l * .12, .16);
    add(box(w * .18, .08, .22), DARK, w * .22, h * .88, -l * .28);
  } else if (c.name === 'Concept 2') {
    hatch(-w * .23, -l * .16, .19);
    hatch(w * .22, -l * .08, .16);
    add(box(w * .38, h * .16, .25), c.acc, 0, h * .32, -l * .48);
  } else if (c.name === 'Concept 3') {
    hatch(-w * .22, -l * .12, .20);
    add(box(w * .32, h * .12, .20), c.acc, 0, h * .34, -l * .48);
  } else if (c.name === 'Skokiaan') {
    hatch(-w * .24, -l * .14, .25);
    hatch(w * .24, -l * .12, .20);
    add(box(w * .78, h * .24, .16), c.acc, 0, h * .30, -l * .54);
  } else if (c.name === 'G6 Rhino') {
    add(box(w * .68, h * .30, .32), c.acc, 0, h * .32, -l * .54);
    add(box(w * .72, .12, .18), DARK, 0, h * .20, -l * .55);
    hatch(-w * .25, -l * .16, .26);
    add(box(.34, .18, .30), DARK, w * .30, h * .82, -l * .18);
  } else if (c.name === 'T6 Turret') {
    hatch(-w * .24, -l * .16, .22);
    add(box(w * .30, h * .18, .26), DARK, w * .22, h * .82, -l * .12);
    add(box(w * .76, h * .22, .18), c.acc, 0, h * .34, -l * .53);
  } else if (c.name === 'T5-52 Condor') {
    add(box(w * .78, h * .34, .34), c.acc, 0, h * .30, -l * .47);
    add(box(w * .72, .12, .18), DARK, 0, h * .14, -l * .48);
    hatch(-w * .28, -l * .20, .21);
  } else if (c.name === 'Cactus') {
    const vehicleM = c.spec.m;
    const podLength = Math.max(l * .82, vehicleM.L * .54), podY = h * .58;
    const podZ = -l * .04, rackWidth = Math.min(w * 1.35, vehicleM.W * .84);
    const radius = Math.min(.14, vehicleM.W * .06);
    const bodyLength = podLength * .78;
    const bodyFront = podZ + bodyLength / 2;
    const bodyRear = podZ - bodyLength / 2;
    const noseLength = radius * 2.8;
    const supportY = podY - h * .15 - radius - .05;
    for (const z of [podZ - podLength * .26, podZ + podLength * .26]) {
      add(box(rackWidth, .09, .12), c.acc, 0, supportY, z);
    }
    const tubeLayout = [[-.18, .15], [.18, .15], [-.18, -.15], [.18, -.15]];
    for (const [xOffset, yOffset] of tubeLayout) {
      const x = w * xOffset, y = podY + h * yOffset;
      plate(cylZ(radius, radius, bodyLength, 12), 'Missile canister',
        x, y, podZ, c.acc);
      const nose = new THREE.ConeGeometry(radius, noseLength, 12);
      nose.rotateX(Math.PI / 2);
      add(nose, c.acc, x, y, bodyFront + noseLength * .45);
      add(new THREE.TorusGeometry(radius * 1.08, .018, 6, 12), STEEL,
        x, y, bodyFront);
      add(cylZ(radius * .72, radius * .72, .025, 12), DARK,
        x, y, bodyRear - .02);
    }
    const mastZ = podZ - podLength * .92 * .52;
    add(new THREE.CylinderGeometry(.065, .085, h * .88, 10),
      DARK, 0, podY + h * .62, mastZ);
    add(new THREE.CylinderGeometry(.47, .47, .055, 20),
      STEEL, 0, podY + h * 1.08, mastZ, Math.PI / 2);
    add(box(.055, h * .60, .035), c.acc,
      0, podY + h * 1.08, mastZ - .035);
  } else if (c.name === 'Ystervark') {
    add(new THREE.CylinderGeometry(w * .34, w * .38, .12, 16), DARK, 0, .12, 0);
    plate(box(w * .56, h * .20, .07), 'Low front gun shield',
      0, h * .18, l * .34);
    [-1, 1].forEach((side) => {
      plate(box(.055, h * .28, l * .42), 'Open side gun shield',
        side * w * .40, h * .23, -l * .02);
      add(box(w * .22, .10, l * .18), c.body,
        side * w * .24, h * .12, -l * .25);
    });
    add(box(w * .30, .16, .16), c.acc, 0, h * .18, -l * .36);
    add(box(.09, .12, .12), STEEL, 0, h * .34, -l * .34);
  } else if (c.name === 'ZA-35') {
    const radarZ = -l * .22;
    add(new THREE.CylinderGeometry(.06, .08, h * .82, 10), DARK, 0, h * .90, radarZ);
    add(box(w * .58, h * .38, .08), STEEL, 0, h * 1.48, radarZ);
    add(box(w * .48, h * .27, .03), DARK, 0, h * 1.48, radarZ + .05);
    hatch(-w * .25, -l * .13, .22);
  }
}

function turretDeco(c, tu, st, w, l, h, mm) {
  const add = (geo, mat, x, y, z, rx, ry, rz) => c.mesh(tu, geo, mat, x, y, z, rx, ry, rz);
  const T = c.spec.m.tur, shape = T.shape, small = w < 1.7, bmpStyle = st === 'bmp' || st === 'bmp2';
  if (ZA_REBUILT_PROTOTYPES.has(c.name)) {
    buildReworkedPrototypeTurret(c, tu, w, l, h, mm);
    return;
  }
  if (c.name === 'Bosvark AA') {
    [-1, 1].forEach((side) => {
      add(box(.28, .18, .42), c.acc, side * w * .28, .12, -l * .28);
      add(box(.30, .025, .04), STEEL, side * w * .28, .22, -l * .28);
    });
    return;
  }
  if (c.name === 'Cactus') {
    const rackLength = l * .72, tubeRadius = Math.min(.07, w * .045);
    add(box(w * .92, h * .48, rackLength), c.acc, 0, h * .62, -.02);
    for (const row of [-1, 1]) {
      for (let col = 0; col < 4; col++) {
        const x = (col - 1.5) * w * .21;
        const y = h * .62 + row * h * .16;
        add(cylZ(tubeRadius, tubeRadius, rackLength * .90, 12), DARK,
          x, y, .03, -.10);
        add(new THREE.TorusGeometry(tubeRadius * 1.18, .012, 6, 12), STEEL,
          x, y, rackLength * .45 + .03, -.10);
      }
    }
    add(new THREE.CylinderGeometry(.035, .045, .46, 10), DARK, -w * .30, h + .28, -l * .30);
    add(box(.58, .38, .06), STEEL, -w * .30, h + .67, -l * .30);
    add(box(.46, .26, .035), DARK, -w * .30, h + .67, -l * .26);
    return;
  }
  if (c.name === 'T5-52 Condor') {
    add(box(w * .82, h * .22, .18), DARK, 0, h * .77, -l * .22);
    [-1, 1].forEach((side) => {
      add(cylZ(.055, .055, l * .42, 10), STEEL, side * w * .31, h * .58, -l * .06);
      add(box(.10, .08, .42), DARK, side * w * .31, h * .58, -l * .32);
    });
    add(box(w * .56, .06, .12), STEEL, 0, h * .91, -l * .37);
    return;
  }
  if (c.name === 'Ystervark') {
    add(box(w * .72, h * .23, .12), DARK, 0, h * .76, -l * .20);
    add(box(.22, .16, .20), STEEL, -w * .30, h * .95, -l * .18);
    add(box(.18, .10, .18), DARK, -w * .30, h * 1.10, -l * .18);
    return;
  }
  if (st === 'bosvark') return;
  if (st === 'm55') {
    // Static, cosmetic details give the vehicle a tall rear casemate silhouette.
    // The top recess, side shields and barrel are display geometry only.
    add(box(w * .72, .035, l * .64), DARK, 0, h - .025, -l * .04);
    [-1, 1].forEach((side) => {
      add(box(.10, h * .34, l * .78), c.acc, side * w * .46, h * .67, -l * .06);
      add(box(.13, .08, l * .78), STEEL, side * w * .46, h * .85, -l * .06);
    });
    add(box(w * .9, h * .18, .14), c.acc, 0, h * .88, l * .43);
    add(box(w * .72, .22, .40), c.acc, 0, h * .20, -l * .47);
    add(box(.48, .05, .42), DARK, -w * .24, h + .015, -l * .28);
    return;
  }
  // commander cupola (left side = +x) and periscopes
  const cx = shape === 'shilka' ? w * .3 : w * .22, cz = -l * (shape.startsWith('dome') ? .12 : .18);
  const ch = h * (bmpStyle ? .78 : shape.startsWith('dome') ? .82 : .98);
  const cupolaR = bmpStyle ? .22 : small ? .24 : .32;
  const cupolaTopR = bmpStyle ? .20 : small ? .22 : .29;
  const cupolaHeight = bmpStyle ? .16 : .22;
  const cupolaOffset = bmpStyle ? .08 : .1;
  if (shape !== 'marmon') {
    add(new THREE.CylinderGeometry(cupolaR, bmpStyle ? .24 : small ? .27 : .35, cupolaHeight, 14), c.acc, cx, ch + cupolaOffset, cz);
    add(new THREE.CylinderGeometry(cupolaTopR, bmpStyle ? .22 : small ? .24 : .31, .05, 14), DARK, cx, ch + cupolaOffset + cupolaHeight * .5 + .025, cz);
    const periRing = bmpStyle ? .22 : small ? .25 : .33;
    for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2; add(box(bmpStyle ? .075 : .09, .07, .05), GLASS, cx + Math.sin(a) * periRing, ch + cupolaOffset + cupolaHeight * .28, cz + Math.cos(a) * periRing, 0, a); }
  }
  // loader hatch
  if (!small && shape !== 'shilka') add(new THREE.CylinderGeometry(bmpStyle ? .18 : .24, bmpStyle ? .18 : .24, .04, 12), c.acc, -w * .22, h * (shape.startsWith('dome') ? .9 : 1) + .02, -l * .1);
  // antenna
  const antennaX = -w * .12, antennaZ = -l * .22;
  add(new THREE.CylinderGeometry(.055, .065, .08, 10), c.acc,
    antennaX, h + .04, antennaZ);
  add(new THREE.CylinderGeometry(.012, .02, 2.15, 6), DARK,
    antennaX, h + .08 + 1.075, antennaZ);
  // smoke dischargers on modern turrets
  if (['olifantB', 'olifant2', 'ttd', 'rooikat', 'badger', 'dome72'].includes(shape) || st === 'ttd') [-1, 1].forEach((s) => { for (let i = 0; i < 4; i++) add(cylZ(.045, .045, .22, 8), DARK, s * (w * .42), h * .7 + (i % 2) * .1, l * .18 - (i >> 1) * .12, -.4, s * .5); });
  if (shape === 'centurion' || shape === 'olifantB' || shape === 'olifant2') {
    [-1, 1].forEach((s) => add(box(.32, h * .55, l * .5), c.acc, s * (w / 2 + .1), h * .42, -l * .15)); // side bins
    add(box(w * .8, h * .5, .3), c.acc, 0, h * .4, -l / 2 - .12); // rear basket
    if (shape === 'olifant2') [-1, 1].forEach((s) => c.armorM(tu, prism(sec(w * .2, l * .55, l * .3, [.25, .2], .03, 2, s * w * .25), sec(w * .18, l * .48, l * .3, [.2, .15], .03, 2, s * w * .24), h * .05, h * .95), c.acc, Math.round(mm.f * .6), 'Add-on turret armor', 'turret'));
    if (shape === 'olifantB') [-1, 1].forEach((s) => c.armorM(tu, prism(sec(w * .17, l * .5, l * .3, [.2, .18], .03, 2, s * w * .27), sec(w * .15, l * .44, l * .3, [.16, .12], .03, 2, s * w * .26), h * .1, h * .9), c.acc, Math.round(mm.f * .4), 'Add-on turret armor', 'turret'));
    add(box(.3, .35, .4), DARK, w * .3, h + .18, l * .1); // gunner sight box
  }
  if (shape === 'ttd') { add(box(.4, .35, .5), DARK, w * .25, h + .18, l * .05); add(box(.35, .3, .4), DARK, -w * .1, h + .15, -l * .2); add(box(w * .7, h * .7, .35), c.acc, 0, h * .4, -l / 2 - .1); }
  if (shape === 'dome' || shape === 'dome62') {
    // IR searchlight (T-55/T-62), DShK on the loader hatch, snorkel tube on the rear
    if (st !== 't54') { add(cylZ(.18, .18, .25, 12), c.acc, -w * .26, h * .55, l * .32); add(new THREE.CircleGeometry(.16, 12), std(0x3a1010, { roughness: .2 }), -w * .26, h * .55, l * .32 + .13); }
    add(cylZ(.03, .03, 1.3, 6), DARK, -w * .22, h * .95 + .2, -l * .05);
    add(cylZ(.08, .08, 1.6, 8), c.acc, w * .1, h * .4, -l / 2 - .02, 0, Math.PI / 2);
  }
  if (shape === 'dome72') {
    add(cylZ(.15, .15, .22, 12), c.acc, w * .3, h * .55, l * .32); // IR light left of gun
    add(cylZ(.03, .03, 1.2, 6), DARK, w * .22, h + .3, -l * .1); // NSVT on the cupola
    add(box(.3, .25, .3), DARK, -w * .15, h + .05, l * .1); // gunner sight
    add(cylZ(.1, .1, 1.7, 8), c.acc, 0, h * .45, -l / 2 - .06, 0, Math.PI / 2);
  }
  if (shape === 't34') {
    add(box(.12, .14, .3), DARK, -w * .1, h + .05, l * .1);
    add(box(.12, .14, .3), DARK, w * .05, h + .05, -l * .1);
    [-1, 1].forEach((s) => add(cylX(.05, .1, 8), DARK, s * w * .49, h * .55, -l * .1)); // pistol ports
  }
  if (shape === 'is2') { add(cylZ(.03, .03, 1.3, 6), DARK, -w * .2, h + .3, -l * .1); add(box(.3, .3, .45), c.acc, 0, h * .45, -l / 2 - .1); }
  if (c.name === 'Sherman Firefly') {
    // Firefly radio bustle (counterweight box) and loader's hatch
    c.armorM(tu, prism(sec(w * .3, -l * .42, -l * .78, .05, .06), sec(w * .28, -l * .42, -l * .74, .05, .06), h * .25, h * .82), c.body, 25, 'Turret bustle', 'turret');
    add(cylZ(.03, .03, 1.1, 6), DARK, w * .25, h + .15, -l * .05);
  }
  if (shape === 'comet') {
    [-1, 1].forEach((s) => add(box(.26, h * .6, l * .55), c.acc, s * (w / 2 + .1), h * .4, -l * .1));
    add(box(w * .7, h * .5, .3), c.acc, 0, h * .45, -l / 2 - .12);
  }
  if (shape === 't26') add(box(.14, .16, .3), DARK, -w * .2, h + .05, 0);
  if (shape === 'shilka') {
    // Raised radar reflector with its concave face pointing toward the vehicle front (+Z).
    const dishZ = -l * .27;
    add(new THREE.CylinderGeometry(.045, .065, .90, 10), DARK,
      0, h + .27, dishZ - .08);
    add(box(.12, .10, .30), c.acc, 0, h + .70, dishZ - .12);

    const dishGeo = new THREE.LatheGeometry([
      new THREE.Vector2(0, -.18),
      new THREE.Vector2(.18, -.16),
      new THREE.Vector2(.36, -.10),
      new THREE.Vector2(.52, -.02),
      new THREE.Vector2(.62, .08)
    ], 24).rotateX(Math.PI / 2);
    add(dishGeo, std(0x87929b, { side: THREE.DoubleSide, metalness: .65, roughness: .38 }),
      0, h + .72, dishZ);
    add(new THREE.TorusGeometry(.62, .025, 8, 24), STEEL,
      0, h + .72, dishZ + .08);
    add(new THREE.SphereGeometry(.075, 10, 8), DARK,
      0, h + .72, dishZ - .16);

    [-1, 1].forEach((s) => {
      add(box(.04, h * .5, l * .5), c.acc,
        s * (w / 2 + .02), h * .5, 0);
    });
  }
  if (st === 'bmp' || st === 'bmp2') {
    // Static, non-functional launcher display: a tube on a small support, shown in X-ray too.
    const launcherX = st === 'bmp' ? 0 : -w * .22;
    const launcherY = h + .14;
    const launcherZ = st === 'bmp' ? l * .35 : 0;
    const launcherLen = st === 'bmp' ? .92 : 1.10;
    const launcherR = st === 'bmp' ? .055 : .065;

    add(box(.22, .06, .34), c.acc, launcherX, h + .045, launcherZ - .06);
    add(box(.055, .10, .07), DARK, launcherX - .075, h + .105, launcherZ - .06);
    add(box(.055, .10, .07), DARK, launcherX + .075, h + .105, launcherZ - .06);
    add(cylZ(launcherR, launcherR * 1.08, launcherLen, 12),
      std(st === 'bmp' ? 0x6b573d : 0x525c4d), launcherX, launcherY, launcherZ);
    add(new THREE.TorusGeometry(launcherR * 1.12, .012, 6, 12),
      STEEL, launcherX, launcherY, launcherZ + launcherLen * .43);
    add(new THREE.CircleGeometry(launcherR * .88, 12), DARK,
      launcherX, launcherY, launcherZ + launcherLen / 2 + .003);

    c.module(tu, 'launcher', st === 'bmp' ? 'BMP-1 launcher display' : 'BMP-2 launcher display',
      [.20, .16, launcherLen], [launcherX, launcherY, launcherZ],
      { Display: 'Fixed non-functional visual assembly' });
  }
  if (shape === 'cone' && st === 'brdm') add(cylZ(.025, .025, 1.0, 6), DARK, .15, h * .45, .7);
  if (shape === 'eland' || shape === 'ratel') { add(cylZ(.025, .025, .9, 6), DARK, w * .28, h + .12, l * .15); [-1, 1].forEach((s) => add(cylZ(.04, .04, .18, 8), DARK, s * w * .4, h * .8, l * .25, -.5, s * .5)); }
  if (shape === 'rooikat') add(box(.4, .3, .45), DARK, w * .25, h + .15, l * .15);
  if (shape === 'badger') { add(box(.4, .4, .45), DARK, w * .2, h + .2, l * .05); add(box(w * .8, h * .6, .25), c.acc, 0, h * .4, -l / 2 - .1); }
  if (c.name === 'G6 Rhino') {
    add(box(w * .68, h * .18, .22), DARK, 0, h * .82, -l * .30);
    [-1, 1].forEach((side) => {
      add(cylZ(.035, .035, l * .34, 8), STEEL, side * w * .29, h * .58, -l * .16);
    });
  }
  if (c.name === 'ZA-35') {
    const mastZ = -l * .24;
    add(new THREE.CylinderGeometry(.055, .075, .52, 12), DARK, 0, h + .25, mastZ);
    add(box(w * .46, .44, .07), STEEL, 0, h + .70, mastZ);
    add(box(w * .36, .29, .025), DARK, 0, h + .70, mastZ + .045);
    [-1, 1].forEach((side) => {
      add(box(.13, .08, .30), DARK, side * w * .34, h * .88, l * .18);
    });
  }
  if (st === 'zt3') {
    // Original rectangular display housing retained, with the three display ports
    // extended along its length. All parts are fixed visual props only.
    const rackY = h + .38;
    const rackZ = .18;
    const rackDepth = 1.16;
    const rackW = .72;
    const rackH = .24;
    const rackX = -w * .30;
    const podRadius = .065;
    const podOffsets = [-.20, 0, .20];

    const housing = c.armorM(tu, box(rackW, rackH, rackDepth), c.acc, 10,
      'ZT3 display housing', 'turret', rackX, rackY, rackZ);
    const frontZ = rackZ + rackDepth / 2 + .004;
    podOffsets.forEach((offset) => {
      add(new THREE.TorusGeometry(.067, .014, 6, 12), STEEL,
        rackX + offset, rackY, frontZ);
      add(new THREE.CircleGeometry(.050, 12), DARK,
        rackX + offset, rackY, frontZ + .002);
    });

    // Exactly two rear support legs, connected to the underside of the housing.
    const rearLegZ = rackZ - rackDepth * .36;
    [-1, 1].forEach((side) => {
      const px = rackX + side * .12;
      add(box(.12, .05, .14), DARK, px, h + .025, rearLegZ);
      add(box(.065, .28, .065), c.acc, px, h + .16, rearLegZ);
    });
    add(box(.48, .06, .10), c.acc, rackX, h + .27, rearLegZ);

    const lm = c.module(tu, 'launcher', 'Three stylised display pods',
      [.60, .17, rackDepth], [rackX, rackY, rackZ],
      { Display: '3 fixed non-functional visual pods', Count: '3' });
    housing.userData.armor.mod = lm;
  }

  // Additional non-functional exterior fittings for fictional ZA tank turrets.
  // Kept cosmetic: no weapon, sight, armour or combat-performance data is added.
  const S = c.spec;
  const zaConceptTank = S.nat === 'ZA' && S.cat === 'army' &&
    S.gameOnlyStats === true && /tank/i.test(S.type || '');
  if (zaConceptTank) {
    const rank = Math.max(1, Number(S.rank) || 1);

    // Compact rear stowage pack and tie-down rail.
    add(box(w * .44, h * .20, .16), c.acc,
      0, h * .22, -l * .53);
    add(box(w * .50, .035, .055), STEEL,
      0, h * .34, -l * .55);
    [-1, 1].forEach((side) => {
      add(box(.035, .045, .24), DARK,
        side * w * .25, h * .34, -l * .55);
    });

    // Additional external trim gives each concept a more finished, hand-built silhouette.
    // All pieces are cosmetic props; they do not alter turret protection or functionality.
    [-1, 1].forEach((side) => {
      const sideX = side * (w * .50 + .025);
      add(box(.045, h * .26, l * .34), c.acc,
        sideX, h * .40, -l * .08);
      add(box(.018, .025, l * .27), DARK,
        side * (w * .50 + .052), h * .53, -l * .08);
      for (let i = 0; i < 3; i++) {
        add(box(.022, .035, .035), STEEL,
          side * (w * .50 + .055), h * (.30 + i * .075), -l * .18 + i * .10);
      }
      // Small grab handles along the turret shoulder.
      for (let i = 0; i < 2; i++) {
        add(box(.035, .035, .14), DARK,
          side * (w * .43), h * .24, l * (.12 - i * .28));
      }
    });

    // Fine surface detail for a finished model shell: seams, small fasteners,
    // hinge tabs and inspection covers. All parts are visual-only.
    [-1, 1].forEach((side) => {
      const outerX = side * (w * .50 + .058);
      for (let i = 0; i < 4; i++) {
        const z = -l * .28 + i * l * .14;
        add(new THREE.SphereGeometry(.018, 6, 5), STEEL, outerX, h * .37, z);
      }
      add(box(.018, .022, l * .18), DARK, outerX + side * .006, h * .18, l * .16);
      add(box(.028, .055, .08), STEEL, outerX, h * .25, -l * .33);
    });
    add(box(w * .23, .028, l * .14), DARK, -w * .28, h + .025, -l * .28);
    [-1, 1].forEach((side) => {
      add(box(.08, .025, .045), STEEL, side * w * .31, h + .03, -l * .28);
    });

    // A segmented rear storage frame on later-rank designs.
    if (rank >= 3) {
      const rackZ = -l * .54;
      add(box(w * .48, .045, .045), DARK, 0, h * .48, rackZ);
      add(box(w * .42, .035, .045), STEEL, 0, h * .23, rackZ);
      [-1, 1].forEach((side) => {
        add(box(.035, h * .27, .045), STEEL,
          side * w * .22, h * .35, rackZ);
      });
      if (rank >= 5) {
        add(box(w * .32, h * .12, .18), c.acc,
          0, h * .36, -l * .56);
      }
    }

    // Later-rank designs receive extra external grab rails and storage latches.
    if (rank >= 3) {
      [-1, 1].forEach((side) => {
        add(box(.035, .04, l * .24), STEEL,
          side * (w * .48), h * .23, -l * .12);
        add(box(.12, .035, .04), DARK,
          side * (w * .40), h * .25, -l * .34);
      });
    }
    if (rank >= 5) {
      add(box(w * .58, .055, .065), STEEL,
        0, h * .48, -l * .57);
    }
  }
}

// Engine, transmission, crew, ammo, fuel… placed per layout.
function internals(c, hull, tu, gp, topY, lowerTop, th, tl, tw) {
  const S = c.spec, M = S.m, L = M.L, Wi = c.Wi, H = M.H;
  const clr = Number.isFinite(M.clr) ? M.clr : 0.46;
  const midY = clr + H * .45, ih = H * .7;
  const eng = M.engine, front = eng.startsWith('front');
  const ez = front ? L / 2 - L * .17 : -L / 2 + L * .17, ex = eng.endsWith('left') ? -Wi * .2 : eng.endsWith('right') ? Wi * .2 : 0;
  const ew = eng === 'front' || eng === 'rear' ? Wi * .55 : Wi * .45;
  const spd = `${S.vmax} km/h forward / ${S.vrev} km/h reverse`;
  c.module(hull, 'engine', 'Engine', [ew, ih * .75, L * .17], [ex, midY, ez], { Model: S.engine.name, Power: S.engine.hp + ' hp' + (S.engine.rpm ? ' at ' + S.engine.rpm + ' rpm' : ''), 'Max speed': spd, 'Power/weight': (S.engine.hp / S.mass).toFixed(1) + ' hp/t' });
  const tf = front || M.transFront;
  c.module(hull, 'trans', 'Transmission', [Wi * .7, ih * .45, .45], [0, clr + ih * .35, tf ? L / 2 - .4 : -L / 2 + .35], { Model: S.trans.name, Gears: S.trans.gears, 'Max speed': spd });
  [-1, 1].forEach((s) => c.module(hull, 'radiator', (s > 0 ? 'Left' : 'Right') + ' radiator', [.25, ih * .5, L * .14], [ex + s * (ew / 2 + .17), midY + .1, ez], { Cooling: 'Liquid' }));
  c.module(hull, 'fuel', 'Fuel tank', [.35, ih * .6, L * .16], [-Wi / 2 + .22, midY, front ? -L * .1 : L * .02], { Capacity: Math.round(S.fuel * .55) + ' L', Fuel: S.engine.name.includes('petrol') ? 'Petrol' : 'Diesel' });
  c.module(hull, 'fuel', 'Fuel tank', [.35, ih * .6, L * .16], [Wi / 2 - .22, midY, front ? -L * .28 : -L * .16], { Capacity: Math.round(S.fuel * .45) + ' L' });
  const inRatelCab = M.style === 'ratel' || M.style === 'zt3';
  const ratelCabSeatY = topY - .21;
  const ratelCabBottomY = topY - .42;
  const ratelFrontAtBottom = L / 2 - WHULL.ratel.wf
    + ((L / 2 - WHULL.ratel.tf) - (L / 2 - WHULL.ratel.wf))
      * ((ratelCabBottomY - lowerTop) / (topY - lowerTop));
  const dz = inRatelCab
    ? ratelFrontAtBottom - .01 - .36
    : front ? L / 2 - L * .36 : L / 2 - L * .17 - (M.kind === 'tracked' ? .2 : 0) - (M.transFront ? .35 : 0);
  const driverY = inRatelCab ? ratelCabSeatY : clr + .55;
  const roles = S.crew.slice();
  const crewSpec = (r) => ({ Role: r, Station: r === 'Driver' || r === 'Machine gunner' || r === 'Radio operator' ? 'Hull' : 'Turret', 'Can replace': roles.filter((x) => x !== r).join(', ') });
  const dx = inRatelCab ? 0 : eng === 'frontright' ? -Wi * .22 : M.kind === 'wheeled' ? 0 : M.style === 'sherman' || M.style === 'comet' || M.style === 't34' ? Wi * .2 : -Wi * .22;
  c.module(hull, 'crew', 'Driver', [.5, .9, .55], [dx, driverY, dz], crewSpec('Driver'), { role: 'Driver' });
  const shells = S.gun.ammo.reduce((a, b) => a + b.c, 0) + (S.sec ? S.sec.c : 0) + (S.mg ? S.mg.c : 0);
  if (S.crew.length === 3 && S.gun.name.includes('autoloader')) c.module(hull, 'ammo', 'Autoloader carousel', [Wi * .75, .3, Math.min(tl, 2.0)], [0, clr + .2, M.tur.z], { Rounds: '22 in the carousel', Contents: S.gun.ammo.map((a) => a.n).join(', ') });
  if (M.style !== 'zt3') c.module(hull, 'ammo', 'Hull ammo rack', [.5, .5, .65], [-dx || Wi * .25, clr + .35, dz], { Rounds: Math.ceil(shells * .6) + ' rounds', Contents: S.gun.ammo.map((a) => a.n).join(', ') });
  roles.filter((r) => r === 'Machine gunner' || r === 'Radio operator').forEach((r) => c.module(hull, 'crew', r, [.5, .85, .55], [-dx || Wi * .24, clr + .55, dz - .1], crewSpec(r), { role: r }));
  const tcrew = roles.filter((r) => r === 'Commander' || r === 'Gunner' || r === 'Loader');
  const seats = { Commander: [tw * .22, -tl * .2], Gunner: [tw * .22, tl * .12], Loader: [-tw * .25, -tl * .05] };
  if (tcrew.length === 2) seats.Gunner = [-tw * .2, 0];
  tcrew.forEach((r) => c.module(tu, 'crew', r, [.5, .95, .55], [seats[r][0], -.2, seats[r][1]], crewSpec(r), { role: r }));
  if (M.style !== 'zt3') c.module(tu, 'ammo', 'Turret ammo rack', [tw * .45, .35, .45], [0, th * .35, -tl * .42], { Rounds: Math.floor(shells * .4) + ' rounds' });
  c.module(tu, 'tdrive', 'Turret drive', [.25, .3, .25], [-tw * .35, .05, tl * .2], { 'Traverse speed': S.trav + ' °/s', Type: S.mass > 20 ? 'Electro-hydraulic' : 'Manual / electric' });
  if (M.style === 'zt3') c.module(tu, 'breech', 'Launcher sight & guidance unit', [.4, .3, .5], [.4, th * .5, .4], { System: 'ZT3 laser beam-riding guidance', Reload: S.gun.reload + ' s for 3 tubes' });
}

// ─────────────── aircraft liveries and markings ───────────────
let impalaTex;
function impalaLivery() {
  if (impalaTex) return impalaTex;
  const c = document.createElement('canvas'); c.width = 512; c.height = 512; const g = c.getContext('2d');
  // u (x) = around the fuselage (0 bottom, .25 right, .5 top, .75 left), v (y, flipped) = tail→nose
  const sil = g.createLinearGradient(0, 0, 512, 0); ['#b9bec4', '#d8dce0', '#eef0f2', '#d8dce0', '#b9bec4'].forEach((s, i) => sil.addColorStop(i / 4, s));
  g.fillStyle = sil; g.fillRect(0, 0, 512, 512);
  const Y = (v) => (1 - v) * 512;
  g.fillStyle = '#f08a1c'; g.fillRect(0, Y(1), 512, Y(.9) - Y(1));
  [128, 384].forEach((uc) => {
    const dir = uc < 256 ? -1 : 1;
    const band = (off, col, w) => {
      g.strokeStyle = col; g.lineWidth = w; g.beginPath();
      g.moveTo(uc + dir * (60 + off), Y(.91)); g.bezierCurveTo(uc + dir * (70 + off), Y(.72), uc + dir * (-10 + off), Y(.6), uc + dir * (-40 + off), Y(.36)); g.stroke();
    };
    band(0, '#1f4fa8', 26); band(-30, '#ffffff', 10); band(-52, '#f08a1c', 22);
    g.fillStyle = '#d62020'; g.fillRect(uc - 70, Y(.31), 140, 6);
  });
  impalaTex = new THREE.CanvasTexture(c); impalaTex.colorSpace = THREE.SRGBColorSpace; return impalaTex;
}
const hex = (n) => '#' + new THREE.Color(n).getHexString();
const livCache = {};
// Generic livery: top colour a (with b camo blotches if pat), underside colour, optional coloured nose band.
function liveryTex(L) {
  const k = JSON.stringify(L); if (livCache[k]) return livCache[k];
  const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d');
  g.fillStyle = hex(L.a); g.fillRect(0, 0, 512, 512);
  let s = 31; const R = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  if (L.pat) { g.fillStyle = hex(L.b); for (let i = 0; i < 22; i++) { g.beginPath(); g.ellipse(80 + R() * 352, R() * 512, 20 + R() * 50, 30 + R() * 70, R() * 3, 0, 6.3); g.fill(); } }
  if (L.metal) { for (let i = 0; i < 12; i++) { g.fillStyle = `rgba(0,0,0,${.03 + R() * .05})`; g.fillRect(0, i * 44, 512, 2); } }
  if (L.under) { const gr = g.createLinearGradient(0, 0, 512, 0); gr.addColorStop(0, hex(L.under)); gr.addColorStop(.16, hex(L.under)); gr.addColorStop(.2, 'rgba(0,0,0,0)'); gr.addColorStop(.8, 'rgba(0,0,0,0)'); gr.addColorStop(.84, hex(L.under)); gr.addColorStop(1, hex(L.under)); g.fillStyle = gr; g.fillRect(0, 0, 512, 512); }
  if (L.nose) { g.fillStyle = hex(L.nose); g.fillRect(0, 0, 512, 34); }
  for (let i = 0; i < 1800; i++) { g.fillStyle = `rgba(${R() < .5 ? '0,0,0' : '255,255,255'},${R() * .04})`; g.fillRect(R() * 512, R() * 512, 3, 3); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; if (L.rep) t.repeat.set(L.rep, L.rep); return (livCache[k] = t);
}
function decal(txt, col = '#1f4fa8') {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  const ring = (cols) => cols.forEach((cl, i) => { g.fillStyle = cl; g.beginPath(); g.arc(64, 64, 60 * (1 - i / cols.length), 0, 6.3); g.fill(); });
  const star = (cx, cy, r, fill) => { g.fillStyle = fill; g.beginPath(); for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2 - Math.PI / 2, rr = i % 2 ? r * .4 : r; g.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr); } g.fill(); };
  if (txt === 'castle' || txt === 'saaf') {
    g.fillStyle = col; g.beginPath();
    for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2 - Math.PI / 2, r = i % 2 ? 26 : 60; g.lineTo(64 + Math.cos(a) * r, 64 + Math.sin(a) * r); }
    g.fill(); g.fillStyle = '#f08a1c'; g.fillRect(52, 50, 24, 26); g.fillStyle = col; g.fillRect(58, 56, 12, 20);
  } else if (txt === 'raf') ring(['#1f3f8a', '#ffffff', '#c62828']);
  else if (txt === 'fr') ring(['#c62828', '#ffffff', '#1f3f8a']);
  else if (txt === 'usaf') { g.fillStyle = '#1f3f8a'; g.fillRect(4, 48, 120, 32); g.beginPath(); g.arc(64, 64, 40, 0, 6.3); g.fill(); g.fillStyle = '#fff'; g.fillRect(8, 52, 112, 24); star(64, 66, 36, '#fff'); g.fillStyle = '#c62828'; g.fillRect(10, 61, 108, 6); star(64, 66, 34, '#fff'); }
  else if (txt === 'star') { star(64, 66, 60, '#ffffff'); star(64, 66, 50, '#c62828'); }
  else { g.fillStyle = '#1b1b1b'; g.font = 'bold 56px system-ui'; g.textAlign = 'center'; g.fillText(txt, 64, 84); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, side: THREE.DoubleSide });
}
function stick(c, parent, mat, w, h, x, y, z, rx = 0, ry = 0, rz = 0) {
  const d = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat); d.position.set(x, y, z); d.rotation.set(rx, ry, rz); parent.add(d); c.ext.push(d); return d;
}

// Half wing / tailplane planform, mirrored by side s. Root at x0, tip at x0 + span. Leading edge at z, sweep = tip LE setback.
// Lofted through three levels so it has an airfoil-like lens section. ell = elliptical planform (Spitfire).
function wingGeo(s, x0, span, z, cr, ct, sweep, th, ell) {
  const N = ell ? 9 : 2, le = [], te = [];
  for (let i = 0; i < N; i++) {
    const f = i / (N - 1), x = s * (x0 + span * f * (ell ? .985 : 1));
    if (ell) { const k = Math.sqrt(Math.max(0, 1 - f * f)), mid = z - cr * .35; le.push([x, mid + cr * .35 * k]); te.push([x, mid - cr * .65 * k - .02]); }
    else { le.push([x, z - sweep * f]); te.push([x, z - sweep * f - (cr + (ct - cr) * f)]); }
  }
  const poly = [...le, ...te.reverse()];
  const ord = s > 0 ? poly : poly.slice().reverse();
  const qc = (p) => { const f = Math.abs(p[0]) - x0; const fr = Math.max(0, Math.min(1, f / span)); const zq = ell ? z - cr * .35 : z - sweep * fr - (cr + (ct - cr) * fr) * .3; return [p[0], zq + (p[1] - zq) * .55]; };
  const thin = ord.map(qc);
  return loft([[-th / 2, thin], [-th * .1, ord], [th / 2, thin]]);
}
// Vertical fin: base chord cr at z (leading edge), tip chord ct at height h, tip LE setback sweep.
function finGeo(z, cr, ct, h, sweep, t, round) {
  const n = round ? 5 : 2, pts = (y, w) => [[w, z - (y / h) * sweep], [w, z - (y / h) * sweep - (cr + (ct - cr) * y / h)], [-w, z - (y / h) * sweep - (cr + (ct - cr) * y / h)], [-w, z - (y / h) * sweep]];
  const lv = [];
  for (let i = 0; i < n; i++) { const f = i / (n - 1), y = h * (round ? Math.sin(f * Math.PI / 2) : f), w = t * (1 - f * .6); const p = pts(y, w); if (round && i > 0) { const sh = (1 - Math.cos(f * Math.PI / 2)) * cr * .25; p[0][1] -= sh; p[3][1] -= sh; p[1][1] += sh * .5; p[2][1] += sh * .5; } lv.push([y, p]); }
  const g = loft(lv); g.rotateZ(0); return g;
}

// ─────────────── helicopters ───────────────
const HGLASS = std(0x7fa3b8, { roughness: .08, metalness: .3, transparent: true, opacity: .55 });

// Cosmetic cabin and access-panel finishing for newly generated ZA rotorcraft.
// Rooivalk and Oryx are preserved; no functional rotor or weapon geometry is changed.
function addZAHeliSurfaceFinish(c, hull, M, rAt, zMin, zMax) {
  const S = c.spec;
  if (S.nat !== 'ZA' || S.cat !== 'heli' || S.gameOnlyStats !== true ||
      ['Rooivalk', 'Oryx'].includes(c.name)) return;

  const sideSurfaceX = (side, z, y = 0) => {
    const radius = Math.max(.08, rAt(z));
    const section = Math.sqrt(Math.max(.02, radius * radius - (y / Math.max(.1, M.sy)) ** 2));
    return side * (M.sx * section + .012);
  };
  const detail = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) =>
    c.mesh(hull, geo, mat, x, y, z, rx, ry, rz);

  const cockpitZ = M.cockpits.length ? M.cockpits[0][0] : zMax * .55;
  const cabinLength = zMax - zMin;
  const doorZ = Math.max(zMin * .65, Math.min(zMax * .35, cockpitZ - cabinLength * .28));
  const windowStations = [
    cockpitZ - cabinLength * .035,
    doorZ + cabinLength * .035,
    doorZ - cabinLength * .035
  ].filter((z, i, arr) => z > zMin + .25 && z < zMax - .25 && arr.findIndex((v) => Math.abs(v - z) < .20) === i);

  [-1, 1].forEach((side) => {
    // Side windows are placed on the curved fuselage side.
    windowStations.forEach((z, i) => {
      const y = .10;
      const x = sideSurfaceX(side, z, y);
      detail(new THREE.PlaneGeometry(i === 0 ? .48 : .56, .28), DARK,
        x, y, z, 0, side * Math.PI / 2);
      detail(new THREE.PlaneGeometry(i === 0 ? .40 : .48, .21), HGLASS,
        x + side * .006, y, z, 0, side * Math.PI / 2);
      // Window frame divider.
      detail(box(.018, .25, .025), STEEL, x + side * .012, y, z, 0, 0, 0);
    });

    // Sliding-door seam and a flush lower access panel.
    const doorY = -.30;
    const doorX = sideSurfaceX(side, doorZ, doorY);
    detail(box(.018, .54, .70), DARK, doorX, doorY, doorZ);
    detail(box(.018, .025, .48), STEEL, sideSurfaceX(side, doorZ, doorY + .20),
      doorY + .20, doorZ);
    detail(box(.018, .025, .48), STEEL, sideSurfaceX(side, doorZ, doorY - .20),
      doorY - .20, doorZ);
    detail(box(.024, .045, .11), STEEL, sideSurfaceX(side, doorZ - .22, doorY),
      doorY, doorZ - .22);

    // Small flush service covers toward the aft cabin.
    const aftZ = Math.max(zMin + .35, doorZ - cabinLength * .15);
    const aftY = -.02;
    const aftX = sideSurfaceX(side, aftZ, aftY);
    detail(box(.018, .16, .22), DARK, aftX, aftY, aftZ);
    detail(box(.022, .11, .17), body, aftX + side * .005, aftY, aftZ);
  });

  // Tail-boom bands sit around the tube surface on helicopter variants that have a boom.
  if (M.boom) {
    const [z0, z1, y, r0, r1] = M.boom;
    const radius = Math.max(.035, (r0 + r1) * .5);
    [-.28, .28].forEach((fraction) => {
      const z = (z0 + z1) / 2 + (z0 - z1) * fraction;
      detail(new THREE.TorusGeometry(radius + .008, .012, 5, 16), STEEL, 0, y, z);
    });
  }

  // Nacelle bands are surface trim, not extra equipment.
  (M.nacelles || []).forEach(([x, y, z, len, radius]) => {
    [-1, 1].forEach((side) => {
      [-.24, .24].forEach((fraction) => {
        detail(new THREE.TorusGeometry(radius + .008, .012, 5, 14), STEEL,
          side * x, y, z + len * fraction);
      });
    });
  });
}

function heli(c) {
  const S = c.spec, M = S.m, r = c.root;
  const liv = M.livery === 'soviet' ? { a: 0x6b7350, b: 0x8a7a55, pat: 1, under: 0x9fb4c4 } : { a: 0x5c6152, b: 0x474b40, pat: 0 };
  const body = std(0xffffff, { map: liveryTex(liv), roughness: .6 }), dark = std(0x3a3f38, { roughness: .7 });
  const hull = new THREE.Group(); r.add(hull); c.hull = hull; hull.position.y = M.hy;
  const prof = M.prof.map(([r0, z]) => new THREE.Vector2(r0, z)).reverse();
  const fus = new THREE.LatheGeometry(prof, 18); fus.rotateX(Math.PI / 2); fus.scale(M.sx, M.sy, 1);
  c.armorM(hull, fus, body, A0(S), 'Fuselage');
  const zMax = Math.max(...M.prof.map((p) => p[1])), zMin = Math.min(...M.prof.map((p) => p[1]));
  const rAt = (z) => { let best = 0; for (let i = 0; i < M.prof.length - 1; i++) { const [r1, z1] = M.prof[i], [r2, z2] = M.prof[i + 1]; if ((z - z1) * (z - z2) <= 0 && z1 !== z2) best = r1 + (r2 - r1) * (z - z1) / (z2 - z1); } return best; };
  // tail boom (open-frame Alouette style is a tube)
  if (M.boom) { const [z0, z1, y, r0, r1] = M.boom; c.armorM(hull, cylZ(r0, r1, z0 - z1, 10), body, 4, 'Tail boom', 'hull', 0, y, (z0 + z1) / 2); }
  // canopies
  M.cockpits.forEach(([z, y, l, w, h]) => {
    const g = new THREE.SphereGeometry(1, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2); g.scale(w, h, l / 2);
    c.armorM(hull, g, HGLASS, 8, 'Canopy', 'hull', 0, y, z);
    for (let i = -1; i <= 1; i++) c.mesh(hull, box(.03, h * .95, .03), dark, 0, y + h * .45, z + i * l * .28);
  });
  // engines
  const engs = [];
  (M.nacelles || []).forEach(([x, y, z, len, rr]) => [-1, 1].forEach((s) => {
    const n = new THREE.CapsuleGeometry(rr, len - rr * 2, 4, 12); n.rotateX(Math.PI / 2);
    c.armorM(hull, n, body, 8, 'Engine nacelle', 'hull', s * x, y, z);
    c.mesh(hull, cylZ(rr * .7, rr * .8, .25, 12), DARK, s * x, y, z - len / 2 - .05);
    c.mesh(hull, cylZ(rr * .85, rr * .85, .06, 12), DARK, s * x, y, z + len / 2 - .02);
    engs.push([s * x, y, z, len, rr]);
  }));
  if (M.engineTop) { const [z, y, len, rr] = M.engineTop; c.mesh(hull, cylZ(rr, rr * .8, len, 12), STEEL, 0, y, z); c.mesh(hull, cylZ(rr * .6, rr * .6, .3, 10), DARK, 0, y, z - len / 2 - .1); engs.push([0, y, z, len, rr]); }
  // rotor mast + head + blades
  const R0 = M.rotor;
  c.mesh(hull, new THREE.CylinderGeometry(.14, .24, R0.y - M.prof[0][0] * M.sy, 10), STEEL, 0, (R0.y + M.sy * rAt(R0.z) * .8) / 2, R0.z);
  c.mesh(hull, prism(sec(M.sx * .45, R0.z + .9, R0.z - 1.2, .3, .4, 3), sec(M.sx * .3, R0.z + .6, R0.z - .9, .25, .3, 3), M.sy * rAt(R0.z) * .8, R0.y - .35), body);
  const rotor = new THREE.Group(); rotor.position.set(0, R0.y, R0.z); hull.add(rotor); c.rotor = rotor;
  c.mesh(rotor, new THREE.CylinderGeometry(.3, .3, .22, 12), STEEL);
  for (let i = 0; i < R0.n; i++) { const g = box(.42, .045, R0.r); g.translate(0, 0, R0.r / 2 + .3); c.mesh(rotor, g, DARK, 0, 0, 0, 0, i * Math.PI * 2 / R0.n); }
  // fin, stabiliser, tail rotor
  if (M.fin) { const [zf, zr, ztf, ztr, y0, y1] = M.fin; c.armorM(hull, loft([[y0, [[.07, zf], [.07, zr], [-.07, zr], [-.07, zf]]], [y1, [[.04, ztf], [.04, ztr], [-.04, ztr], [-.04, ztf]]]]), body, 4, 'Tail fin'); }
  if (M.stab) { const [span, ch, z, y, ends] = M.stab; c.mesh(hull, box(span, .06, ch), body, 0, y, z); if (ends) [-1, 1].forEach((s) => c.mesh(hull, box(.05, .5, ch), body, s * span / 2, y + .15, z)); }
  const T0 = M.tail, tr = new THREE.Group(); tr.position.set(T0.side * .28, T0.y, T0.z); hull.add(tr); c.tailRotor = tr;
  c.mesh(tr, cylX(.1, .2, 8), STEEL);
  for (let i = 0; i < T0.n; i++) { const g = box(.03, T0.r, .13); g.translate(0, T0.r / 2, 0); c.mesh(tr, g, DARK, T0.side * .08, 0, 0, i * Math.PI * 2 / T0.n); }
  // stub wings and stores
  const W0 = M.wings;
  if (W0) [-1, 1].forEach((s) => {
    const x0 = M.sx * rAt(W0.z) * .85;
    const wg = c.mesh(hull, prism(sec(W0.span / 2, W0.z + .45, W0.z - .45, .08, .08, 2, s * (x0 + W0.span / 2)), sec(W0.span / 2, W0.z + .38, W0.z - .38, .06, .06, 2, s * (x0 + W0.span / 2)), -.06, .06), body, 0, W0.y, 0);
    if (W0.anhedral) wg.rotation.z = s * -.18;
    const n = W0.n || 2;
    for (let i = 0; i < n; i++) {
      const x = s * (x0 + W0.span * (i + .6) / (n + .2)), y = W0.y - .3 - (W0.anhedral ? (x0 + W0.span * (i + .6) / (n + .2) - x0) * .18 : 0);
      c.mesh(hull, box(.06, .2, .5), dark, x, W0.y - .12, W0.z);
      const kind = W0.pods === 'mix' ? (i === n - 1 ? 'atgm' : 'rocket') : W0.pods;
      if (kind === 'rocket') { c.mesh(hull, cylZ(.22, .22, 1.6, 14), std(0x5a6050), x, y, W0.z); c.mesh(hull, new THREE.ConeGeometry(.22, .35, 14).rotateX(Math.PI / 2), std(0x5a6050), x, y, W0.z + .95); }
      else for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) c.mesh(hull, cylZ(.08, .08, 1.5, 8), std(0xd1d5db), x + (a - .5) * .19, y + (b - .5) * .19, W0.z);
    }
  });
  addZAHeliSurfaceFinish(c, hull, M, rAt, zMin, zMax);
  // landing gear
  const gy = -M.hy;
  [-1, 1].forEach((s) => { const x = s * (M.sx * rAt(zMax * .25) + .25); c.mesh(hull, cylX(.04, Math.abs(x) * 1.0, 6), STEEL, x / 2, gy + .55, zMax * .25); c.mesh(hull, new THREE.CylinderGeometry(.04, .04, M.hy - .3, 6), STEEL, x, gy + .3 + (M.hy - .3) / 2, zMax * .25); c.mesh(r, cylX(.3, .2, 14), RUBBER, x, .3, zMax * .25); });
  c.mesh(r, cylX(.2, .12, 12), RUBBER, 0, .2, zMin * .78);
  c.mesh(hull, new THREE.CylinderGeometry(.03, .03, M.hy - .2 + M.sy * rAt(zMin * .78), 6), STEEL, 0, gy + .2 + (M.hy - .2 + M.sy * rAt(zMin * .78)) / 2 - .1, zMin * .78);
  // markings
  const mk = { USSR: 'star', FR: 'fr', UK: 'raf', USA: 'usaf' }[S.nat] || 'castle';
  [-1, 1].forEach((s) => stick(c, hull, decal(mk), .8, .8, s * (M.sx * rAt(zMin * .28) + .01), 0, zMin * .28, 0, s * Math.PI / 2));
  // gun
  const G0 = M.gun, tu = new THREE.Group(); hull.add(tu); c.tu = tu;
  if (G0.type === 'chin') { tu.position.set(0, G0.y, G0.z); c.armorM(tu, new THREE.SphereGeometry(.3, 12, 8), DARK, 10, 'Gun turret', 'turret'); }
  else if (G0.type === 'door') { tu.position.set(G0.x, G0.y, G0.z); c.mesh(tu, box(.12, .3, .2), DARK); }
  else tu.position.set(0, G0.y, G0.z);
  const gp = new THREE.Group(); tu.add(gp); c.gp = gp;
  const bar = c.mesh(gp, cylZ(.045, .05, G0.len, 8), DARK, 0, 0, G0.len / 2 + .1);
  c.muzzle = new THREE.Object3D(); c.muzzle.position.set(0, 0, G0.len + .2); gp.add(c.muzzle);
  // modules
  const sp = { Model: S.engine.name, Power: fmtN(S.engine.hp) + ' shp total', 'Max speed': S.vmax + ' km/h' };
  engs.forEach(([x, y, z, len, rr], i) => c.module(hull, 'engine', engs.length > 1 ? (x > 0 ? 'Left engine' : 'Right engine') : 'Engine', [rr * 1.6, rr * 1.6, len * .9], [x, y, z], sp));
  const crew = S.crew.slice(), seats = [];
  if (M.cockpits.length > 1) M.cockpits.forEach(([z, y]) => seats.push([0, y - .35, z]));
  else { const [z, y, , w] = M.cockpits[0]; seats.push([w * .45, y - .45, z], [-w * .45, y - .45, z]); }
  seats.push([G0.x || .5, .1, G0.type === 'door' ? G0.z - .3 : 0]);
  const order = M.cockpits.length > 1 ? ['Gunner', 'Pilot'] : ['Pilot', 'Co-pilot', 'Gunner'];
  order.filter((rl) => crew.includes(rl)).forEach((rl, i) => c.module(hull, 'crew', rl, [.5, .9, .6], seats[Math.min(i, seats.length - 1)], { Role: rl }, { role: rl }));
  c.module(hull, 'fuel', 'Fuel tanks', [M.sx * .9, .6, 2], [0, -M.sy * .35, R0.z - .6], { Capacity: S.fuel + ' L', Protection: 'Self-sealing' });
  c.module(hull, 'ammo', 'Ammunition', [.5, .35, .6], [0, -M.sy * .3, R0.z + 1.2], { Rounds: (S.gun.ammo.reduce((a, b) => a + b.c, 0) + (S.mg ? S.mg.c : 0)) + ' × ' + (S.mg ? S.mg.name : S.gun.name.split(' (')[0]) });
  c.module(hull, 'rotor', 'Main rotor gearbox', [.9, .6, .9], [0, R0.y - .6, R0.z], { Rotor: R0.n + '-blade, ' + (R0.r * 2).toFixed(1) + ' m', Gearbox: S.trans.name });
  c.module(hull, 'tail', 'Tail rotor & boom', [.4, .9, 3.0], [0, T0.y - .6, T0.z + 1.8], { Rotor: T0.n + '-blade tail rotor' });
  if (W0) c.module(hull, 'launcher', 'Weapon pylons', [W0.span * 2 + 1, .4, 1.4], [0, W0.y - .25, W0.z], { Stores: S.sec ? S.sec.name : '—' });
  const hb = c.module(gp, 'barrel', 'Gun barrel', [.12, .12, G0.len], [0, 0, G0.len / 2 + .1], { Gun: S.gun.name });
  bar.userData.armor = { mm: 20, nm: 'Gun barrel', frame: 'turret', mod: hb }; c.armor.push(bar);
  c.L = Math.max(zMax, -zMin); c.W = M.sx;
  const out = []; M.prof.forEach(([r0, z]) => out.push([r0 * M.sx, z])); for (let i = M.prof.length - 1; i >= 0; i--) out.push([-M.prof[i][0] * M.sx, M.prof[i][1]]);
  c.outline = out; c.rotorR = R0.r; c.rotorZ = R0.z;
}
const fmtN = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
const A0 = (S) => S.armor.h[0];

// ─────────────── aircraft ───────────────

// Cosmetic exterior finishing for newly generated ZA aircraft only.
// Existing Impala Mk I/II and Cheetah C retain their original meshes.
function addZAPlaneSurfaceFinish(c, hull, M, profile, halfLength, bodyRadius, bodyHeight, skin) {
  const S = c.spec;
  if (S.nat !== 'ZA' || S.cat !== 'air' || S.gameOnlyStats !== true ||
      ['Impala Mk I', 'Impala Mk II', 'Cheetah C'].includes(c.name)) return;

  const radiusAt = (z) => {
    const t = Math.max(0, Math.min(1, (z + halfLength) / M.len));
    for (let i = 0; i < profile.length - 1; i++) {
      const [ta, ra] = profile[i], [tb, rb] = profile[i + 1];
      if (t >= ta && t <= tb) return ra + (rb - ra) * ((t - ta) / Math.max(.001, tb - ta));
    }
    return profile[profile.length - 1][1];
  };
  const detail = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) =>
    c.mesh(hull, geo, mat, x, y, z, rx, ry, rz);
  const panelStations = S.rank <= 2 ? [-halfLength * .14] : [-halfLength * .12, -halfLength * .42];

  // Flush service covers along the fuselage sides; each follows the local body radius.
  [-1, 1].forEach((side) => {
    panelStations.forEach((z, i) => {
      const radius = radiusAt(z);
      const x = side * (radius + .006);
      const y = i ? -.04 : .02;
      detail(box(.018, .15, .26), DARK, x, y, z);
      detail(box(.024, .105, .205), skin, side * (radius + .012), y, z);
      [-1, 1].forEach((end) => {
        detail(new THREE.SphereGeometry(.014, 5, 4), STEEL,
          side * (radius + .025), y, z + end * .09);
      });
    });
    // A small aft access cover, aligned with the narrowing rear fuselage.
    const aftZ = -halfLength * .60, aftRadius = radiusAt(aftZ);
    detail(box(.018, .10, .18), DARK, side * (aftRadius + .006), -.015, aftZ);
    detail(box(.022, .064, .14), skin, side * (aftRadius + .012), -.015, aftZ);
  });

  // Shallow dorsal service panel sits on the fuselage crown, not above it.
  const crownZ = -halfLength * .16, crownY = radiusAt(crownZ) * bodyHeight;
  detail(box(.30, .018, .42), DARK, 0, crownY + .006, crownZ);
  detail(box(.25, .012, .36), skin, 0, crownY + .016, crownZ);

  // Small identification / inspection marks near the tailplane root.
  [-1, 1].forEach((side) => {
    const z = M.fin.z - M.fin.cr * .30;
    const x = side * Math.max(.12, bodyRadius * .55);
    detail(box(.11, .014, .17), DARK, x, bodyHeight * .42, z);
  });
}

function plane(c) {
  const S = c.spec, M = S.m, r = c.root, hull = new THREE.Group(); r.add(hull); c.hull = hull;
  const Lh = M.len / 2, R0 = M.r, hs = M.hs, Wg = M.wing;
  const L0 = M.livery;
  const silver = std(0xd8dce0, { metalness: .6, roughness: .35 }), orange = std(0xf08a1c, { roughness: .5 }), blue = std(0x1f4fa8, { roughness: .5 });
  const fusMat = L0 === 'falcons' ? std(0xffffff, { map: impalaLivery(), metalness: .55, roughness: .35 }) : std(0xffffff, { map: liveryTex(L0), metalness: L0.metal ? .55 : .1, roughness: L0.metal ? .35 : .7 });
  const skin = L0 === 'falcons' ? silver : std(0xffffff, { map: liveryTex({ ...L0, nose: 0, under: 0, rep: .22 }), metalness: L0.metal ? .55 : .1, roughness: L0.metal ? .35 : .7 });
  // fuselage profile, tail (t=0) → nose (t=1)
  const tR = M.tailR, prop = M.nose === 'prop' || M.nose === 'radial', nl = M.noseL;
  const nosePt = { prop: R0 * .72, radial: R0 * .95, solid: .04, intake: R0 * .82, cone: R0 * .62 }[M.nose];
  let P;
  if (Array.isArray(M.bodyProfile) && M.bodyProfile.length >= 7) {
    P = M.bodyProfile.map(([t, radiusRatio]) => [t, R0 * radiusRatio]);
  } else {
    P = [[0, tR * (prop ? .35 : 1)], [.04, tR * (prop ? .6 : 1.05)], [.15, R0 * .5], [.32, R0 * .74], [.5, R0 * .94], [.62, R0], [.74, R0 * .99]];
    if (M.nose === 'solid') P.push([1 - nl * .75, R0 * .9], [1 - nl * .45, R0 * .62], [1 - nl * .15, R0 * .3], [1, nosePt]);
    else if (M.nose === 'cone') P.push([1 - nl * .8, R0 * .92], [1 - nl * .4, R0 * .8], [1, nosePt]);
    else if (M.nose === 'intake') P.push([1 - nl * .7, R0 * .96], [1 - nl * .3, R0 * .9], [1, nosePt]);
    else P.push([1 - nl * .6, R0 * .96], [1 - nl * .2, R0 * .86], [1, nosePt]);
  }
  const lp = P.map(([t, rr]) => new THREE.Vector2(rr, -Lh + t * M.len));
  if (prop) lp.unshift(new THREE.Vector2(0, -Lh - .02));
  const fus = new THREE.LatheGeometry(lp, 22); fus.rotateX(Math.PI / 2); fus.scale(1, hs, 1);
  c.armorM(hull, fus, fusMat, A0(S), 'Fuselage');
  if (!prop && M.nose !== 'solid') { c.mesh(hull, new THREE.CircleGeometry(nosePt * .92, 20), DARK, 0, 0, Lh - .01); }
  if (M.nose === 'cone') { const g = new THREE.ConeGeometry(nosePt * .7, 1.1, 18).rotateX(Math.PI / 2); c.mesh(hull, g, M.intake === 'nose' ? silver : DARK, 0, 0, Lh + .4); if (M.intake === 'nose') c.mesh(hull, new THREE.CircleGeometry(nosePt * .95, 20), DARK, 0, 0, Lh - .02); }
  // jet exhaust
  if (!prop) c.mesh(hull, cylZ(tR * .95, tR * .85, .3, 16), DARK, 0, 0, -Lh + .05);
  // propeller
  if (prop) {
    const pr = new THREE.Group(); pr.position.set(0, 0, Lh + .02); hull.add(pr); c.prop = pr;
    const sp = new THREE.ConeGeometry(nosePt * .55, .6, 16).rotateX(Math.PI / 2); sp.translate(0, 0, .3);
    c.mesh(pr, sp, L0.nose ? std(L0.nose) : DARK);
    for (let i = 0; i < M.prop.n; i++) { const g = box(.2, M.prop.r, .05); g.translate(0, M.prop.r / 2, .15); c.mesh(pr, g, DARK, 0, 0, 0, 0, 0, i * Math.PI * 2 / M.prop.n); }
    if (M.nose === 'radial') { c.mesh(hull, cylZ(R0 * .98, R0 * .98, .5, 22), skin, 0, 0, Lh - .3); for (let i = 0; i < 9; i++) { const a = i / 9 * Math.PI * 2; c.mesh(hull, cylZ(.08, .08, .3, 6), DARK, Math.cos(a) * R0 * .6, Math.sin(a) * R0 * .6, Lh - .05); } }
    else for (let i = 0; i < 6; i++) [-1, 1].forEach((s) => c.mesh(hull, cylZ(.04, .05, .14, 6), DARK, s * R0 * .85, R0 * .25 - i * .02, Lh - 1.2 - i * .17)); // exhaust stubs
  }
  // canopy
  const [cz, cl, ch, cw] = M.canopy, topY = R0 * hs * .82;
  const cg = new THREE.SphereGeometry(1, 22, 10, 0, Math.PI * 2, 0, Math.PI / 2); cg.scale(cw, ch, cl / 2);
  c.mesh(hull, cg, std(0x9fc4d8, { transparent: true, opacity: .45, roughness: .05, metalness: .4 }), 0, topY, cz);
  if (!M.bubble) { c.mesh(hull, box(.04, ch * .95, .04), DARK, 0, topY + ch * .45, cz + cl * .3); c.mesh(hull, box(cw * 2, .03, .04), DARK, 0, topY + ch * .7, cz); c.mesh(hull, box(.04, ch * .95, .04), DARK, 0, topY + ch * .4, cz - cl * .2); }
  if (!M.bubble && prop) { // razorback / fairing behind the canopy
    c.mesh(hull, prism(sec(cw * .6, cz - cl * .35, cz - cl * 1.9, .1, .1, 2), sec(.05, cz - cl * .4, cz - cl * 1.7, .02, .02, 2), topY - .05, topY + ch * .75), skin);
  }
  M.seats.forEach((z, i) => { c.mesh(hull, box(.4, .5, .3), DARK, 0, topY - .05, z - .1); c.mesh(hull, new THREE.SphereGeometry(.14, 8, 6), std(0xe6e6e6), 0, topY + .3, z); });
  // wings
  const x0 = Wg.ell ? R0 * .4 : R0 * .6, halfSpan = Wg.span / 2 - x0, dih = (Wg.dih || 0) * Math.PI / 180;
  const wingYAt = (fraction) => Wg.y + Math.sin(dih) * halfSpan * fraction;
  [-1, 1].forEach((s) => {
    const w = c.armorM(hull, wingGeo(s, x0, halfSpan, Wg.z, Wg.cr, Wg.ct, Wg.sweep, Wg.th, Wg.ell), skin, 3, (s > 0 ? 'Left' : 'Right') + ' wing', 'hull', 0, Wg.y, 0);
    w.rotation.z = s * dih;
    const tipX = s * (x0 + halfSpan), tipY = Wg.y + Math.sin(dih) * halfSpan, tipZ = Wg.ell ? Wg.z - Wg.cr * .35 : Wg.z - Wg.sweep - Wg.ct / 2;
    if (Wg.tank) { const tk = new THREE.SphereGeometry(1, 14, 10); tk.scale(Wg.tank, Wg.tank, 1.55); c.mesh(hull, tk, L0 === 'falcons' ? orange : skin, tipX, tipY, tipZ + .2); if (L0 === 'falcons') c.mesh(hull, cylZ(Wg.tank * 1.02, Wg.tank * 1.02, .35, 14), blue, tipX, tipY, tipZ - .45); }
    // roundel on the upper wing, ailerons line
    const dz = Wg.ell ? Wg.z - Wg.cr * .4 : Wg.z - Wg.sweep * .65 - (Wg.cr + (Wg.ct - Wg.cr) * .65) * .5;
    const dx = s * (x0 + halfSpan * .65), dy = Wg.y + Math.sin(dih) * halfSpan * .65 + Wg.th * .32;
    stick(c, hull, decal(L0 === 'falcons' ? 'castle' : L0.roundel || 'castle'), Math.min(1.3, Wg.ct * .9 + .3), Math.min(1.3, Wg.ct * .9 + .3), dx, dy, dz, -Math.PI / 2, 0, -s * dih);
    if (Wg.fences) for (let i = 0; i < 2; i++) { const f = .35 + i * .3; c.mesh(hull, box(.02, .12, Wg.cr * (1 - f * .5)), skin, s * (x0 + halfSpan * f), Wg.y + Math.sin(dih) * halfSpan * f + .06, Wg.z - Wg.sweep * f - Wg.cr * .45); }
    // Underwing stores have visible cosmetic pylons so they meet the lower wing skin.
    if (M.pods || Wg.pods) {
      const wingBottom25 = wingYAt(.25) - Wg.th * .5;
      const storeX = s * (x0 + halfSpan * .25), storeZ = Wg.z - Wg.cr * .35, storeY = wingYAt(.25) - .3;
      c.mesh(hull, box(.14, .16, .18), DARK, storeX, (wingBottom25 + storeY + .12) / 2, storeZ);
      c.mesh(hull, new THREE.CapsuleGeometry(.12, 1.2, 4, 8).rotateX(Math.PI / 2), std(0x6b7280), storeX, storeY, storeZ);
      const wingBottom50 = wingYAt(.5) - Wg.th * .5;
      const podX = s * (x0 + halfSpan * .5), podZ = Wg.z - Wg.sweep * .5 - Wg.cr * .3, podY = wingYAt(.5) - .32;
      c.mesh(hull, box(.14, .13, .16), DARK, podX, (wingBottom50 + podY + .18) / 2, podZ);
      c.mesh(hull, cylZ(.18, .18, 1.0, 10), std(0x52525b), podX, podY, podZ);
    }
    if (Wg.pods) {
      const wingBottom = wingYAt(.75) - Wg.th * .5;
      const storeX = s * (x0 + halfSpan * .75), storeZ = Wg.z - Wg.sweep * .75 - Wg.cr * .3, storeY = wingYAt(.75) - .32;
      c.mesh(hull, box(.14, .12, .16), DARK, storeX, (wingBottom + storeY + .20) / 2, storeZ);
      c.mesh(hull, cylZ(.2, .2, 1.4, 10), std(0x52525b), storeX, storeY, storeZ);
    }
    if (M.rads) c.mesh(hull, box(.35, .2, .9), skin, s * (x0 + halfSpan * .25),
      Wg.y - Wg.th * .5 - .10, Wg.z - Wg.cr * .55);
    // intakes
    if (M.intake === 'root') c.mesh(hull, cylZ(.18, .22, .6, 10), skin, s * R0 * .9, Wg.y + .2, Wg.z - .3);
    if (M.intake === 'side') { c.mesh(hull, prism(sec(.25, Wg.z + 1.2, Wg.z - 2.5, [.2, .8], .1, 2, s * (R0 * .9)), sec(.22, Wg.z + .9, Wg.z - 2.5, [.18, .5], .1, 2, s * (R0 * .9)), -R0 * .5, R0 * .45), skin); c.mesh(hull, new THREE.PlaneGeometry(.35, .8), DARK, s * R0 * .9, 0, Wg.z + 1.21); }
    if (M.twin) c.mesh(hull, cylZ(.42, .45, 4.0, 14), skin, s * (R0 + .25), -.1, Wg.z - 2.2);
  });
  // tail
  const F = M.fin;
  c.armorM(hull, finGeo(F.z, F.cr, F.ct, F.h, F.sweep, .07, F.round), skin, 3, 'Fin', 'hull', 0, R0 * hs * .55, 0);
  if (L0 === 'falcons') { c.mesh(hull, finGeo(F.z - F.sweep * .55, F.cr * .55, F.ct, F.h * .45, F.sweep * .45, .072, 0), orange, 0, R0 * hs * .55 + F.h * .55, 0); }
  if (M.stab) [-1, 1].forEach((s) => c.mesh(hull, wingGeo(s, .1, M.stab.span / 2 - .1, M.stab.z, M.stab.cr, M.stab.ct, M.stab.sweep || 0, .08), skin, 0, M.stab.y, 0));
  if (M.canard) [-1, 1].forEach((s) => c.mesh(hull, wingGeo(s, R0 * .7, M.canard.span / 2 - R0 * .7, M.canard.z, M.canard.cr, M.canard.ct, M.canard.sweep || 0, .06), skin, 0, M.canard.y, 0));
  if (M.scoop) c.mesh(hull, prism(sec(.32, Wg.z - Wg.cr * .4, Wg.z - Wg.cr - 1.0, [.1, .5], .1, 2), sec(.3, Wg.z - Wg.cr * .55, Wg.z - Wg.cr - .9, [.1, .4], .1, 2), -R0 * hs - .38, -R0 * hs * .6), skin);
  // Extra surface detailing for the new South African aircraft tree.
  // Decorative only: flight handling, damage and weapon behaviour are unchanged.
  if (S.nat === 'ZA' && S.gameOnlyStats === true) {
    const wingTopAt = (fraction) => wingYAt(fraction) + Wg.th * .5 - .004;
    const navRed = std(0xb52d32, { emissive: 0x4a0808, roughness: .35 });
    const navGreen = std(0x36a66b, { emissive: 0x073d1b, roughness: .35 });
    const lensWhite = std(0xdce8ee, { emissive: 0x29343a, roughness: .25 });
    [-1, 1].forEach((side) => {
      const rootX = side * (x0 + halfSpan * .24);
      const rootZ = Wg.z - Wg.sweep * .24 - Wg.cr * .42;
      // Wing-root access covers and a restrained row of fasteners.
      c.mesh(hull, box(.34, .018, Math.max(.24, Wg.cr * .34)), DARK,
        rootX, wingTopAt(.24), rootZ);
      c.mesh(hull, box(.29, .012, Math.max(.20, Wg.cr * .28)), skin,
        rootX, wingTopAt(.24) + .012, rootZ);
      for (let bolt = 0; bolt < 4; bolt++) {
        c.mesh(hull, new THREE.SphereGeometry(.012, 5, 4), STEEL,
          rootX + (bolt % 2 ? .12 : -.12), wingTopAt(.24) + .014,
          rootZ + (bolt < 2 ? .09 : -.09));
      }
      // Aileron/flap separation line and small hinge fairings.
      const outerX = side * (x0 + halfSpan * .78);
      const outerZ = Wg.z - Wg.sweep * .78 - Wg.ct * .72;
      c.mesh(hull, box(.018, .014, Math.max(.28, Wg.ct * .66)), DARK,
        outerX, wingTopAt(.78), outerZ);
      c.mesh(hull, box(.10, .035, .12), skin,
        side * (x0 + halfSpan * .62), wingYAt(.62) - .005,
        Wg.z - Wg.sweep * .62 - Wg.ct * .70);
      // Navigation lamp and a small wingtip probe.
      const tipX = side * (x0 + halfSpan * .97);
      const tipY = wingYAt(.97) + Wg.th * .5 + .055;
      const tipZ = Wg.ell ? Wg.z - Wg.cr * .35 : Wg.z - Wg.sweep - Wg.ct * .42;
      c.mesh(hull, new THREE.SphereGeometry(.055, 8, 6),
        side > 0 ? navGreen : navRed, tipX, tipY, tipZ);
      c.mesh(hull, new THREE.SphereGeometry(.026, 7, 5), lensWhite,
        tipX, tipY + .008, tipZ + .035);
      c.mesh(hull, cylX(.012, .42, 6), STEEL,
        side * (x0 + halfSpan * .90), Wg.y + .035, tipZ - .10);
    });
    // Slim aerial behind the cockpit and small fuselage service panels.
    c.mesh(hull, new THREE.CylinderGeometry(.009, .014, .34, 6), STEEL,
      0, topY + .18, cz - cl * .58);
    [-1, 1].forEach((side) => {
      c.mesh(hull, box(.12, .014, .28), DARK,
        side * R0 * .52, R0 * hs * .78, cz - cl * .88);
    });
  }
  addZAPlaneSurfaceFinish(c, hull, M, P, Lh, R0, hs, skin);
  // markings and code
  const mk = L0 === 'falcons' ? 'castle' : L0.roundel;
  [-1, 1].forEach((s) => {
    stick(c, hull, decal(mk), .8, .8, s * (R0 * .78 + .02), 0, -Lh * .42, 0, s * Math.PI / 2);
    stick(c, hull, decal(L0 === 'falcons' ? '524' : L0.code || ''), .9, .42, s * (R0 * .9 + .02), -.05, Lh * .1 - .4, 0, s * Math.PI / 2);
  });
  // landing gear (wheels live in the hull so tail-draggers can sit nose-up in the hangar)
  const g0 = hull.children.length;
  const gearY = -R0 * hs - .9, mz = Wg.ell ? Wg.z - .1 : Wg.z - Wg.cr * .45, mx = M.gear === 'tail' ? Math.max(1.0, Wg.span * .16) : Math.max(1.2, Wg.span * .14);
  [-1, 1].forEach((s) => { c.mesh(hull, new THREE.CylinderGeometry(.05, .05, 1.1, 6), STEEL, s * mx, gearY + .55, mz, 0, 0, M.gear === 'tail' ? s * .12 : 0); c.mesh(hull, cylX(.3, .18, 14), RUBBER, s * mx, gearY, mz); });
  let hy = -gearY + .3;
  if (M.gear === 'tri') { c.mesh(hull, new THREE.CylinderGeometry(.04, .04, 1.1, 6), STEEL, 0, gearY + .55, Lh * .62); c.mesh(hull, cylX(.24, .14, 12), RUBBER, 0, gearY - .06, Lh * .62); }
  else {
    const tz = -Lh + .5, ty = -tR * hs - .3;
    c.mesh(hull, new THREE.CylinderGeometry(.03, .03, .35, 6), STEEL, 0, ty + .17, tz); c.mesh(hull, cylX(.12, .08, 10), RUBBER, 0, ty, tz);
    const mainB = gearY - .3, tailB = ty - .12, th = Math.atan2(tailB - mainB, mz - tz);
    r.userData.restPitch = th; hy = -(mz * Math.tan(th)) - mainB;
  }
  // Keep the aircraft origin on the fuselage centreline, rather than
  // offsetting it toward the wing's leading quarter. Preserve the vertical
  // landing-gear reference so runway height calculations remain consistent.
  const cgOffset = new THREE.Vector3(0, hy, 0);
  // The root is the fuselage-centre pivot. Keep the model centred on it;
  // cgOffset is only used by runway/landing calculations to locate the gear.
  c.cgOffset = cgOffset;
  c.gear = hull.children.slice(g0);
  const tu = new THREE.Group(); hull.add(tu); c.tu = tu; const gp = new THREE.Group(); tu.add(gp); c.gp = gp;
  c.muzzle = new THREE.Object3D(); c.muzzle.position.set(0, prop ? 0 : -R0 * .4, Lh + .5); gp.add(c.muzzle);
  // modules
  const ez = prop ? Lh - M.len * .14 : -Lh + M.len * .25;
  const eng = S.engine;
  c.module(hull, 'engine', 'Engine', [R0 * 1.2, R0 * hs * 1.1, M.len * (prop ? .2 : .28)], [0, 0, ez], { Model: eng.name, [eng.thrust ? 'Thrust' : 'Power']: eng.thrust ? eng.thrust + ' kN' : fmtN(eng.hp) + ' hp', 'Max speed': S.vmax + ' km/h', 'Stall speed': S.vstall + ' km/h' });
  if (M.twin) c.module(hull, 'engine', 'Second engine', [.7, .7, 3.6], [-(R0 + .25), -.1, Wg.z - 2.2], { Model: eng.name });
  c.module(hull, 'fuel', 'Fuselage fuel tank', [R0 * 1.1, R0 * hs * .9, M.len * .14], [0, 0, prop ? Lh - M.len * .32 : Wg.z - Wg.cr * .5], { Capacity: Math.round(S.fuel * .6) + ' L' });
  const roles = S.crew;
  M.seats.forEach((z, i) => { const rl = roles[i] || 'Pilot'; c.module(hull, 'crew', rl, [.45, .8, .5], [0, topY - .1, z], { Role: rl + (M.seats.length > 1 ? (i ? ' (rear seat)' : ' (front seat)') : '') }, { role: rl }); });
  [-1, 1].forEach((s) => c.module(hull, 'wing', (s > 0 ? 'Left' : 'Right') + ' wing', [halfSpan * .9, Wg.th * 2 + .1, Wg.cr * .8], [s * (x0 + halfSpan * .48), Wg.y + Math.sin(dih) * halfSpan * .48, Wg.z - Wg.sweep * .48 - Wg.cr * .45], { Span: Wg.span + ' m total' }, { side: s }));
  [-1, 1].forEach((s) => c.module(hull, 'fuel', 'Wing fuel tank', [halfSpan * .35, Wg.th + .05, Wg.cr * .4], [s * (x0 + halfSpan * .2), Wg.y + Math.sin(dih) * halfSpan * .2, Wg.z - Wg.sweep * .2 - Wg.cr * .4], { Capacity: Math.round(S.fuel * .2) + ' L' }));
  c.module(hull, 'tail', 'Tail controls', [1.0, 1.2, 1.4], [0, R0 * .6, F.z - F.cr * .5], { Surfaces: 'Elevators & rudder' });
  [-1, 1].forEach((s) => c.module(hull, 'ammo', 'Gun ammunition', [.3, .25, 1.0], [s * (prop ? x0 + halfSpan * .3 : R0 * .5), prop ? Wg.y : -R0 * .5, prop ? Wg.z - Wg.cr * .4 : Lh * .45], { Weapon: S.gun.name, Rounds: (S.gun.ammo.reduce((a, b) => a + b.c, 0) + (S.mg ? S.mg.c : 0)) + '' }));
  c.L = Lh; c.W = Wg.span / 2;
  // top-down outline for the HUD damage diagram
  const o = [[0, Lh + (prop ? .4 : M.nose === 'cone' ? .9 : 0)], [R0, Lh * .55]];
  if (M.canard) o.push([M.canard.span / 2, M.canard.z - M.canard.sweep - M.canard.ct], [R0, M.canard.z - M.canard.sweep - M.canard.ct - .1]);
  o.push([R0, Wg.z], [Wg.span / 2, Wg.ell ? Wg.z - Wg.cr * .35 : Wg.z - Wg.sweep], [Wg.span / 2, Wg.ell ? Wg.z - Wg.cr * .4 : Wg.z - Wg.sweep - Wg.ct], [R0, Wg.z - Wg.cr]);
  if (M.stab) o.push([R0 * .6, M.stab.z], [M.stab.span / 2, M.stab.z - (M.stab.sweep || 0)], [M.stab.span / 2, M.stab.z - (M.stab.sweep || 0) - M.stab.ct], [tR, -Lh]);
  else o.push([tR, -Lh]);
  c.outline = [...o, ...o.slice().reverse().map(([x, z]) => [-x, z])];
}

// Bring small, unarmoured cosmetic meshes into contact with the nearest hull / wing / turret skin.
// This runs for every nation, but deliberately ignores large parts, moving subassemblies and armour geometry.
function snapSmallCosmeticMeshes(c) {
  const parents = [c.hull, c.tu].filter(Boolean);
  const raycaster = new THREE.Raycaster();
  const axes = [];
  for (const x of [-1, 0, 1]) {
    for (const y of [-1, 0, 1]) {
      for (const z of [-1, 0, 1]) {
        if (x === 0 && y === 0 && z === 0) continue;
        axes.push(new THREE.Vector3(x, y, z).normalize());
      }
    }
  }
  const surfaceName = /hull|fuselage|wing|fin|tail|turret|canopy|engine nacelle/i;

  for (const parent of parents) {
    parent.updateMatrixWorld(true);
    const targets = c.armor.filter((mesh) =>
      mesh && mesh.isMesh && mesh.parent === parent && mesh.geometry &&
      surfaceName.test(mesh.userData.armor?.nm || '')
    );
    if (!targets.length) continue;

    const targetBounds = targets.map((mesh) => {
      if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
      return mesh.geometry.boundingBox
        ? mesh.geometry.boundingBox.clone().applyMatrix4(mesh.matrix)
        : null;
    }).filter(Boolean);

    for (const obj of c.ext) {
      if (!obj || !obj.isMesh || obj.parent !== parent || obj.userData.armor ||
          obj.userData.skipSurfaceSnap || !obj.geometry) continue;
      if (!obj.geometry.boundingBox) obj.geometry.computeBoundingBox();
      const bounds = obj.geometry.boundingBox;
      if (!bounds) continue;
      const size = bounds.getSize(new THREE.Vector3());
      const maxSize = Math.max(size.x, size.y, size.z);
      if (maxSize < .025 || maxSize > 1.25) continue;

      const localCentre = obj.position.clone();
      // Interior items (e.g. cockpit seats) are intentionally not moved.
      if (targetBounds.some((b) => b.containsPoint(localCentre))) continue;

      obj.updateMatrixWorld(true);
      const origin = obj.getWorldPosition(new THREE.Vector3());
      const corners = [];
      for (const x of [bounds.min.x, bounds.max.x])
        for (const y of [bounds.min.y, bounds.max.y])
          for (const z of [bounds.min.z, bounds.max.z])
            corners.push(new THREE.Vector3(x, y, z).applyMatrix4(obj.matrixWorld));

      let best = null;
      for (const axis of axes) {
        const direction = axis.clone().transformDirection(parent.matrixWorld).normalize();
        raycaster.set(origin, direction);
        raycaster.near = .001;
        raycaster.far = .85;
        const hits = raycaster.intersectObjects(targets, false);
        if (!hits.length) continue;
        const hit = hits[0];
        let extent = 0;
        for (const corner of corners) {
          extent = Math.max(extent, corner.clone().sub(origin).dot(direction));
        }
        const gap = hit.distance - extent;
        if (gap > .012 && gap <= .80 && (!best || gap < best.gap)) {
          best = { direction, gap };
        }
      }
      if (!best) continue;

      const shift = best.gap - .004;
      const destination = origin.clone().addScaledVector(best.direction, shift);
      parent.worldToLocal(destination);
      obj.position.copy(destination);
      obj.updateMatrix();
      obj.updateMatrixWorld(true);
    }
  }
}

// Merge opaque, non-armour exterior details that share the same parent and material.
// Armor plates, moving/hidden pieces, transparent surfaces and tagged meshes stay separate.
// This reduces renderer draw calls without changing hitboxes, armour raycasts or vehicle physics.
function batchVehicleCosmeticMeshes(c) {
  const groups = new Map();
  const retained = [];
  const attributeKey = (geometry) => Object.keys(geometry.attributes).sort().map((name) => {
    const attribute = geometry.attributes[name];
    return name + ':' + attribute.itemSize + ':' + !!attribute.normalized + ':' + attribute.array.constructor.name;
  }).join('|') + '|indexed:' + !!geometry.index;

  for (const mesh of c.ext) {
    const material = mesh && mesh.material;
    const geometry = mesh && mesh.geometry;
    const userDataKeys = mesh && mesh.userData ? Object.keys(mesh.userData) : [];
    const batchable = mesh && mesh.isMesh && geometry && geometry.attributes?.position &&
      material && !Array.isArray(material) && material.isMaterial &&
      !material.transparent && !(material.alphaTest > 0) && material.depthWrite !== false &&
      mesh.visible && mesh.parent && !mesh.isSkinnedMesh && !mesh.isInstancedMesh &&
      !userDataKeys.length && !mesh.name &&
      !Object.keys(geometry.morphAttributes || {}).length &&
      (!geometry.drawRange || (geometry.drawRange.start === 0 &&
        (geometry.drawRange.count === Infinity || geometry.drawRange.count === geometry.attributes.position.count))) &&
      mesh.onBeforeRender === THREE.Object3D.prototype.onBeforeRender;

    if (!batchable) {
      retained.push(mesh);
      continue;
    }

    const key = [
      mesh.parent.uuid, vehicleMaterialBatchKey(material), attributeKey(geometry),
      mesh.castShadow ? 1 : 0, mesh.receiveShadow ? 1 : 0,
      mesh.renderOrder || 0, mesh.layers.mask, mesh.frustumCulled ? 1 : 0
    ].join('::');
    let group = groups.get(key);
    if (!group) {
      group = {
        parent: mesh.parent, material, castShadow: mesh.castShadow,
        receiveShadow: mesh.receiveShadow, renderOrder: mesh.renderOrder,
        layers: mesh.layers.mask, frustumCulled: mesh.frustumCulled, meshes: []
      };
      groups.set(key, group);
    }
    group.meshes.push(mesh);
  }

  const replaced = [];
  for (const group of groups.values()) {
    if (group.meshes.length < 2) {
      retained.push(...group.meshes);
      continue;
    }

    const geometries = [];
    let merged = null;
    try {
      for (const source of group.meshes) {
        source.updateMatrix();
        const geometry = source.geometry.clone();
        geometry.applyMatrix4(source.matrix);
        geometries.push(geometry);
      }
      merged = mergeGeometries(geometries, false);
    } catch (error) {
      console.warn('Could not batch cosmetic vehicle meshes:', error);
    }

    if (!merged) {
      for (const geometry of geometries) geometry.dispose();
      retained.push(...group.meshes);
      continue;
    }

    merged.computeBoundingBox();
    merged.computeBoundingSphere();
    const batch = new THREE.Mesh(merged, group.material);
    batch.name = 'Batched cosmetic vehicle details';
    batch.castShadow = group.castShadow;
    batch.receiveShadow = group.receiveShadow;
    batch.renderOrder = group.renderOrder;
    batch.layers.mask = group.layers;
    batch.frustumCulled = group.frustumCulled;
    group.parent.add(batch);

    for (const source of group.meshes) {
      source.removeFromParent();
      replaced.push(source);
    }
    retained.push(batch);
  }

  c.ext = retained;

  // Dispose source buffers only when no remaining part of this vehicle references them.
  if (replaced.length) {
    const stillUsed = new Set();
    c.root.traverse((object) => {
      if (object.isMesh && object.geometry) stillUsed.add(object.geometry);
    });
    const disposed = new Set();
    for (const source of replaced) {
      const geometry = source.geometry;
      if (geometry && !stillUsed.has(geometry) && !disposed.has(geometry)) {
        geometry.dispose();
        disposed.add(geometry);
      }
    }
  }
}

// Non-player vehicles keep their original individual armour meshes for gameplay
// raycasts, but render visually through same-parent/material batches. Keeping the
// source objects visible to Raycaster while hiding only their materials preserves
// their world transforms and the existing collision/damage surface list.
export function batchVehicleArmorRenderMeshes(v) {
  if (!v || v.aiArmorRenderBatched || !Array.isArray(v.ext) || !Array.isArray(v.armor)) return 0;

  const groups = new Map();
  const retained = [];
  const attributeKey = (geometry) => Object.keys(geometry.attributes).sort().map((name) => {
    const attribute = geometry.attributes[name];
    return name + ':' + attribute.itemSize + ':' + !!attribute.normalized + ':' + attribute.array.constructor.name;
  }).join('|') + '|indexed:' + !!geometry.index;

  for (const mesh of v.ext) {
    const armour = mesh && mesh.userData && mesh.userData.armor;
    const material = mesh && mesh.material;
    const geometry = mesh && mesh.geometry;
    const batchable = !!armour && !armour.mod && mesh.isMesh && geometry &&
      geometry.attributes?.position && material && !Array.isArray(material) &&
      material.isMaterial && material.visible !== false && !material.transparent &&
      !(material.alphaTest > 0) && material.depthWrite !== false &&
      mesh.visible && mesh.parent && !mesh.isSkinnedMesh && !mesh.isInstancedMesh &&
      !mesh.name &&
      !Object.keys(geometry.morphAttributes || {}).length &&
      (!geometry.drawRange || (geometry.drawRange.start === 0 &&
        (geometry.drawRange.count === Infinity || geometry.drawRange.count === geometry.attributes.position.count))) &&
      mesh.onBeforeRender === THREE.Object3D.prototype.onBeforeRender &&
      !mesh.customDepthMaterial && !mesh.customDistanceMaterial;

    if (!batchable) {
      retained.push(mesh);
      continue;
    }

    const key = [
      mesh.parent.uuid, vehicleMaterialBatchKey(material), attributeKey(geometry),
      mesh.castShadow ? 1 : 0, mesh.receiveShadow ? 1 : 0,
      mesh.renderOrder || 0, mesh.layers.mask, mesh.frustumCulled ? 1 : 0
    ].join('::');
    let group = groups.get(key);
    if (!group) {
      group = {
        parent: mesh.parent, material, castShadow: mesh.castShadow,
        receiveShadow: mesh.receiveShadow, renderOrder: mesh.renderOrder,
        layers: mesh.layers.mask, frustumCulled: mesh.frustumCulled, meshes: []
      };
      groups.set(key, group);
    }
    group.meshes.push(mesh);
  }

  let batchCount = 0;
  let sourceMeshCount = 0;
  for (const group of groups.values()) {
    if (group.meshes.length < 2) {
      retained.push(...group.meshes);
      continue;
    }

    const geometries = [];
    let merged = null;
    try {
      for (const source of group.meshes) {
        source.updateMatrix();
        const geometry = source.geometry.clone();
        geometry.applyMatrix4(source.matrix);
        geometries.push(geometry);
      }
      merged = mergeGeometries(geometries, false);
    } catch (error) {
      console.warn('Could not batch AI armour render meshes:', error);
    }

    if (!merged) {
      for (const geometry of geometries) geometry.dispose();
      retained.push(...group.meshes);
      continue;
    }

    // mergeGeometries copies the attributes into its result; release the temporary clones.
    for (const geometry of geometries) geometry.dispose();
    merged.computeBoundingBox();
    merged.computeBoundingSphere();
    const visual = new THREE.Mesh(merged, group.material);
    visual.name = 'AI batched armour visual';
    visual.castShadow = group.castShadow;
    visual.receiveShadow = group.receiveShadow;
    visual.renderOrder = group.renderOrder;
    visual.layers.mask = group.layers;
    visual.frustumCulled = group.frustumCulled;
    group.parent.add(visual);

    // Keep collision geometry attached and transformed for Raycaster, but make
    // its per-part materials invisible to WebGL. Only the merged visual is drawn.
    const raycastMaterial = group.material.clone();
    raycastMaterial.visible = false;
    for (const source of group.meshes) {
      // Keep source out of v.ext so it is not handled as a rendered exterior mesh.
      // The object stays attached and raycastable; only its cloned material is hidden.
      source.material = raycastMaterial;
    }
    retained.push(visual);
    sourceMeshCount += group.meshes.length;
    batchCount++;
  }

  v.ext = retained;
  v.aiArmorRenderBatched = true;
  v.aiArmorRenderBatchCount = batchCount;
  v.aiArmorRenderSourceCount = sourceMeshCount;
  return batchCount;
}

// ─────────────── public API ───────────────
export function buildVehicle(name, camo = 0) {
  const c = new Ctx(name, camo), k = c.spec.m.kind;
  if (k === 'heli') heli(c); else if (k === 'plane') plane(c); else ground(c);
  snapSmallCosmeticMeshes(c);
  let mgMuzzle = null;
  if (c.spec.mg) {
    const mg = c.spec.mg;
    if (mg.mount === 'main') mgMuzzle = c.muzzle;
    else {
      const mount = new THREE.Group(); mount.name = 'Machine-gun mount';
      mount.position.set(mg.mount === 'roof' ? -.24 : -.18, mg.mount === 'roof' ? .3 : .08, .28);
      (c.gp || c.hull || c.root).add(mount);
      const countMatch = String(mg.name || '').match(/(\d+)\s*[×x]/i);
      const barrelCount = countMatch ? Math.max(1, Math.min(4, Number(countMatch[1]) || 1))
        : /quad|four/i.test(mg.name || '') ? 4
          : /twin|dual|double|paired/i.test(mg.name || '') || mg.mount === 'paired' ? 2 : 1;
      const radius = String(mg.calibre).startsWith('14.5') ? .025 : String(mg.calibre).startsWith('12.7') ? .019 : .012;
      const length = String(mg.calibre).startsWith('14.5') ? 1.05 : String(mg.calibre).startsWith('12.7') ? .9 : .72;
      const positions = barrelCount === 4 ? [-.21, -.07, .07, .21]
        : barrelCount === 3 ? [-.16, 0, .16]
          : barrelCount === 2 ? [-.12, .12] : [0];
      positions.forEach((x, index) => {
        const number = index + 1;
        const barrelName = barrelCount > 1 ? 'Machine-gun barrel ' + number : 'Machine-gun barrel';
        const breechName = barrelCount > 1 ? 'Machine-gun breech ' + number : 'Machine-gun breech';
        const barrel = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, length, 8), DARK);
        barrel.rotation.x = Math.PI / 2; barrel.position.set(x, 0, length / 2); mount.add(barrel);
        if (k !== 'plane' && k !== 'heli') {
          const barrelModule = c.module(mount, 'mgBarrel', barrelName,
            [Math.max(.09, radius * 4.5), Math.max(.09, radius * 4.5), length],
            [x, 0, length / 2], { System: mg.name, Tube: number + ' / ' + barrelCount, Calibre: mg.calibre },
            { tubeIndex: index });
          barrel.userData.armor = { mm: 18, nm: barrelName, frame: 'turret', mod: barrelModule };
          c.armor.push(barrel);
          const breechModule = c.module(mount, 'mgBreech', breechName,
            [Math.max(.12, radius * 6), .12, .24], [x, 0, -.015],
            { System: mg.name, Tube: number + ' / ' + barrelCount, Calibre: mg.calibre },
            { tubeIndex: index });
          breechModule.hb.userData.armor = { mm: 16, nm: breechName, frame: 'turret', mod: breechModule };
          c.armor.push(breechModule.hb);
        }
      });
      const receiver = new THREE.Mesh(new THREE.BoxGeometry(barrelCount > 1 ? .52 : .12, .11, .2), STEEL);
      receiver.position.set(0, 0, -.02); mount.add(receiver);
      mgMuzzle = new THREE.Object3D(); mgMuzzle.position.set(0, 0, length); mount.add(mgMuzzle);
    }
  }
  // The armor meshes remain individual for raycasts and damage; only opaque cosmetic
  // exterior meshes are merged into same-parent, same-material draw batches.
  batchVehicleCosmeticMeshes(c);
  const v = {
    name, spec: c.spec, kind: k, root: c.root, hull: c.hull, tu: c.tu, gp: c.gp, muzzle: c.muzzle, mgMuzzle,
    armor: c.armor, modules: c.modules, ext: c.ext, wheels: c.wheels, tracks: c.tracks, rotor: c.rotor, tailRotor: c.tailRotor, prop: c.prop, outline: c.outline, rotorR: c.rotorR, rotorZ: c.rotorZ, gear: c.gear,
    L: c.L, W: c.W, tw: c.tw, Wi: c.Wi,
    cgOffset: c.cgOffset || null,
  };
  c.root.userData.v = v;
  return v;
}

// Armor thickness at a hit, using the face normal expressed in the plate's frame.
export function armorAt(mesh, nFrame) {
  const a = mesh?.userData?.armor;
  if (!a) return { mm: 15, nm: 'Armour plate' };
  const name = String(a.nm || 'Armour plate');
  if (Number.isFinite(a.mm)) return { mm: a.mm, nm: name };

  // Older / incomplete vehicle records may not contain an armour object.
  // Use a harmless fallback instead of throwing on m.t or m.s.
  const m = a.mm && typeof a.mm === 'object' ? a.mm : null;
  if (!m) return { mm: 15, nm: name };
  const normal = nFrame && Number.isFinite(nFrame.x) && Number.isFinite(nFrame.y) && Number.isFinite(nFrame.z)
    ? nFrame : { x: 0, y: 0, z: 1 };
  const ax = Math.abs(normal.x);
  const pre = a.frame === 'turret' ? 'Turret'
    : /lower/i.test(name) ? 'Lower hull'
      : /cab/i.test(name) ? 'Driver cab' : 'Upper hull';
  const thickness = (value) => Number.isFinite(value) ? value : 15;
  if (normal.y > .95) return { mm: thickness(m.t), nm: pre + ' roof' };
  if (normal.y < -.8) return { mm: thickness(m.b), nm: pre + ' belly' };
  if (ax > .6) return { mm: thickness(m.s), nm: pre + ' side' };
  if (normal.z > .12) return { mm: thickness(m.f), nm: a.frame === 'turret' ? 'Turret front' : normal.y > .35 ? pre.replace(' hull', '') + ' front plate (glacis)' : pre + ' front plate' };
  if (normal.z < -.12) return { mm: thickness(m.r), nm: pre + ' rear' };
  return { mm: thickness(normal.y > 0 ? m.t : m.b), nm: pre + (normal.y > 0 ? ' roof' : ' belly') };
}
export function frameOf(v, mesh) { return mesh.userData.armor.frame === 'turret' ? v.tu : v.hull; }

// ─────────────── views: normal / xray / armor ───────────────
// Keep the pale X-ray hull fill barely visible while leaving its edge outlines clear.
const ghostMat = new THREE.MeshStandardMaterial({ color: 0xa9bed2, transparent: true, opacity: .10, depthWrite: false, roughness: .4 });
const edgeMat = new THREE.LineBasicMaterial({ color: 0xdbe9f5, transparent: true, opacity: .6 });
const penGhostMat = new THREE.MeshBasicMaterial({
  color: 0x050505, transparent: true, opacity: .18, depthWrite: false, side: THREE.DoubleSide
});
const penEdgeMat = new THREE.LineBasicMaterial({ color: 0xff3038, transparent: false, opacity: 1, depthWrite: false });
export const armorColor = (mm) => {
  const t = Math.min(1, Math.log(Math.max(4, mm) / 4) / Math.log(300 / 4));
  return new THREE.Color().setHSL(.33 - t * .36 < 0 ? .97 : .33 - t * .36, .85, .5 - t * .12);
};
// Keep the X-ray palette as it was; Armor View gets a brighter, more saturated colour map.
const armorPreviewColor = (mm) => {
  const t = Math.min(1, Math.log(Math.max(4, mm) / 4) / Math.log(300 / 4));
  // Thin = vivid green, medium = yellow/orange, thick = vivid red.
  const hue = .34 * (1 - t);
  const lightness = .57 - t * .07;
  return new THREE.Color().setHSL(hue, 1, lightness);
};
// X-ray inspection keeps the original thickness-based colour scale.
const xrayArmorMats = new Map();
function xrayArmorMaterial(mm) {
  const thickness = Math.max(4, Math.round(mm || 15));
  if (!xrayArmorMats.has(thickness)) {
    xrayArmorMats.set(thickness, new THREE.MeshStandardMaterial({
      color: armorColor(thickness),
      transparent: true,
      opacity: .62,
      depthWrite: false,
      roughness: .48,
      metalness: .18
    }));
  }
  return xrayArmorMats.get(thickness);
}
function xrayArmorThickness(armor) {
  if (typeof armor === 'number') return armor;
  if (typeof armor === 'object' && armor) {
    const values = [armor.f, armor.s, armor.r, armor.t, armor.b].filter(Number.isFinite);
    if (values.length) return values.reduce((sum, value) => sum + value, 0) / values.length;
  }
  return 15;
}

const armorOverlayMat = new THREE.MeshBasicMaterial({
  vertexColors: true,
  transparent: true,
  // Keep armor-thickness colours visible without washing out the vehicle's paint.
  opacity: .42,
  depthWrite: false,
  polygonOffset: true,
  polygonOffsetFactor: -1,
  polygonOffsetUnits: -1,
  side: THREE.DoubleSide
});

export function setView(v, mode) {
  v.view = mode;
  for (const m of v.ext) {
    if (m.userData.mat0 === undefined) m.userData.mat0 = m.material;
    if (m.userData.edges) m.userData.edges.visible = false;
    if (m.userData.xrayShell) m.userData.xrayShell.visible = false;
    if (m.userData.armorOverlay) m.userData.armorOverlay.visible = false;
    if (mode === 'normal') {
      m.material = m.userData.mat0; m.visible = true; m.castShadow = true;
    } else if (mode === 'xray') {
      // Internal inspection X-ray: neutral translucent hull, with the original
      // component colours visible inside (crew, engine, ammo, transmission, etc.).
      m.material = ghostMat;
      if (m.userData.edges) m.userData.edges.material = edgeMat;
      m.visible = true;
      m.castShadow = false;
      if (!m.userData.edges && m.geometry && m.geometry.attributes.position.count < 4000) {
        const e = new THREE.LineSegments(new THREE.EdgesGeometry(m.geometry, 25), edgeMat);
        e.raycast = () => {}; m.add(e); m.userData.edges = e;
      }
      if (m.userData.edges) m.userData.edges.visible = true;
    } else if (mode === 'pen') {
      // Pen X-ray keeps the dark hull in battle without the old red outlines.
      // The Hangar may keep its analysis outline as a separate inspection aid.
      m.material = penGhostMat;
      m.visible = true;
      m.castShadow = false;
      const showPenOutline = v.xrayStyle === 'hangar';
      if (showPenOutline && !m.userData.edges && m.geometry && m.geometry.attributes.position.count < 4000) {
        const e = new THREE.LineSegments(new THREE.EdgesGeometry(m.geometry, 25), penEdgeMat);
        e.raycast = () => {}; m.add(e); m.userData.edges = e;
      }
      if (m.userData.edges) {
        if (showPenOutline) m.userData.edges.material = penEdgeMat;
        m.userData.edges.visible = showPenOutline;
      }
    } else if (mode === 'armor') {
      // Keep the vehicle's original paint/material visible; show an expanded,
      // translucent thickness-colour shell just outside the real surface.
      m.material = m.userData.mat0;
      m.visible = true;
      const armor = m.userData.armor;
      if (armor || m.userData.xrayArmor !== undefined) {
        if (!m.userData.armorOverlay) {
          const overlayGeometry = armorOverlayGeometry(v, m);
          const overlay = new THREE.Mesh(overlayGeometry, armorOverlayMat);
          overlay.name = 'Armor colour outer layer';
          overlay.raycast = () => {};
          overlay.renderOrder = 4;
          m.add(overlay);
          m.userData.armorOverlay = overlay;
        }
        m.userData.armorOverlay.visible = true;
      }
    }
  }
  for (const md of v.modules) md.vis.visible = mode === 'xray' || mode === 'pen';
  // Refresh module fills and outlines as soon as the selected view changes.
  paintDamage(v);
}
const moduleOutlineMat = new THREE.LineBasicMaterial({
  color: 0xdbe9f5,
  transparent: true,
  opacity: .82,
  depthWrite: false
});
const modulePenOutlineMat = new THREE.LineBasicMaterial({
  color: 0xff3038, transparent: false, opacity: 1, depthWrite: false
});
const moduleCrewKoOutlineMat = new THREE.LineBasicMaterial({
  color: 0xff3038, transparent: false, opacity: 1, depthWrite: false
});
const moduleCrewReassignedOutlineMat = new THREE.LineBasicMaterial({
  color: 0x22d3ee, transparent: false, opacity: 1, depthWrite: false
});
const moduleDamageOutlineMat = new THREE.LineBasicMaterial({
  color: 0xffa51f, transparent: false, opacity: 1, depthWrite: false
});
// Dark wheel contour is easier to read against the translucent X-ray hull.
const wheelOutlineMat = new THREE.LineBasicMaterial({
  color: 0x050607,
  transparent: false,
  depthWrite: false
});
function inflatedGeometry(source) {
  const g = source.index ? source.toNonIndexed() : source.clone();
  if (!g.getAttribute('normal')) g.computeVertexNormals();
  g.computeBoundingSphere();
  const p = g.attributes.position, normals = g.attributes.normal;
  const offset = Math.max(.006, Math.min(.018, (g.boundingSphere?.radius || 1) * .008));
  const n = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    n.fromBufferAttribute(normals, i);
    if (n.lengthSq() < 1e-10) continue;
    n.normalize();
    p.setXYZ(i, p.getX(i) + n.x * offset, p.getY(i) + n.y * offset, p.getZ(i) + n.z * offset);
  }
  p.needsUpdate = true;
  g.computeBoundingSphere();
  return g;
}
function setModuleOutline(md, visible, penetration = false, destroyed = false, crewKo = destroyed) {
  for (const part of md.vis.children) {
    if (!part.isMesh || !part.geometry) continue;
    if (!part.userData.xrayOutline) {
      const edge = new THREE.LineSegments(new THREE.EdgesGeometry(part.geometry, 18), moduleOutlineMat);
      const wheelRadius = md.kind === 'wheel' ? Math.max(.05, Math.min(md.size[1], md.size[2]) * .5) : 0;
      part.userData.xrayOutline = edge;
      edge.scale.setScalar(wheelRadius ? 1 + .01 / wheelRadius : 1.006);
      edge.raycast = () => {};
      edge.renderOrder = 3;
      edge.frustumCulled = false;
      part.add(edge);
    }
    part.userData.xrayOutline.material = md.kind === 'crew' && crewKo
      ? moduleCrewKoOutlineMat
      : penetration || destroyed
        ? modulePenOutlineMat
        : md.kind === 'wheel' ? wheelOutlineMat : moduleOutlineMat;
    part.userData.xrayOutline.visible = visible;
  }
}
function armorOverlayGeometry(v, m) {
  // Expand the colour mesh slightly along its normals so it reads as a separate
  // outer skin instead of sitting directly on the original tank surface.
  const g = inflatedGeometry(m.geometry);
  const p = g.attributes.position, cols = [];
  const n = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), c2 = new THREE.Vector3();
  const armor = m.userData.armor;
  let normalMatrix = null;
  if (armor) {
    const frame = frameOf(v, m);
    frame.updateMatrixWorld(true); m.updateMatrixWorld(true);
    const rel = new THREE.Matrix4().copy(frame.matrixWorld).invert().multiply(m.matrixWorld);
    normalMatrix = new THREE.Matrix3().getNormalMatrix(rel);
  }
  for (let i = 0; i < p.count; i += 3) {
    let col;
    if (armor) {
      a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); c2.fromBufferAttribute(p, i + 2);
      n.copy(b).sub(a).cross(c2.clone().sub(a)).applyMatrix3(normalMatrix).normalize();
      col = armorPreviewColor(armorAt(m, n).mm);
    } else {
      col = armorPreviewColor(xrayArmorThickness(m.userData.xrayArmor));
    }
    for (let k = 0; k < 3; k++) cols.push(col.r, col.g, col.b);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  return g;
}

// Hangar keeps its earlier module palette. The in-game replay uses its separate
// black/yellow/orange/red condition display.
export function paintDamage(v, hits, now = performance.now(), switchTime = null) {
  const xray = v.view === 'xray' || v.view === 'pen';
  const pen = v.view === 'pen';
  const hangarStyle = v.xrayStyle === 'hangar';
  const flashOn = Math.floor(now / 120) % 2 === 0;
  const switchingRoles = v.crewSwitchingRoles instanceof Set
    ? v.crewSwitchingRoles
    : new Set(Array.isArray(v.crewSwitchingRoles) ? v.crewSwitchingRoles : []);
  for (const md of v.modules) {
    const f = md.max > 0 ? md.hp / md.max : 0;
    const hit = hits && hits.has(md.id);
    const destroyed = f <= 0;
    const flashing = !hangarStyle && destroyed && md.kind !== 'crew' && now < (Number(md.destroyFlashUntil) || 0);
    // Exchange the X-ray status markers after a completed crew switch:
    // the original knocked-out crew member becomes blue, while the replacement
    // is shown with a black fill and red outline. Actual HP is unchanged.
    const switchedOutKO = xray && md.kind === 'crew' && destroyed && Number.isInteger(md.replacedBy);
    const reassignedCrew = xray && md.kind === 'crew' && !destroyed && !!md.replacementFor;
    // Keep the knocked-out crew member visible beside the replacement.
    if (xray) md.vis.visible = true;

    let col;
    if (switchedOutKO) {
      // The crew member who was knocked out is shown in the normal living-crew blue.
      col = 0x55a8e8;
    } else if (reassignedCrew) {
      // The crew member who took over inherits the red/black X-ray status marker.
      col = 0x050505;
    } else if (hangarStyle && !pen) {
      // Ordinary Hangar X-ray: preserve the original component colours.
      // Only destroyed modules turn black with a red outline.
      col = destroyed ? 0x050505
        : md.kind === 'crew'
          ? (f < .99 ? 0xffb020 : MOD[md.kind].col)
          : f < .5 ? 0xff6a1a
          : f < .99 ? 0xffb020
          : MOD[md.kind].col;
    } else {
      // Pen X-ray (and the battlefield damage X-ray):
      // untouched = black/no outline, then yellow, orange, red as damage increases.
      // A destroyed module returns to black with a red outline.
      col = destroyed
        ? (flashing ? (flashOn ? 0xff3030 : 0xff941a) : 0x050505)
        : md.kind === 'crew'
          ? (f < .99 ? 0xffd21f : MOD[md.kind].col)
          : f < .34 ? 0xff302b
            : f < .67 ? 0xff791c
            : f < (hangarStyle ? 1 : .99) ? 0xffd21f
            : 0x050505;
    }
    md.mat.color.setHex(col);
    md.mat.emissive.setHex(!hangarStyle && flashing ? (flashOn ? 0xff3020 : 0xff8614) : 0x000000);
    md.mat.emissiveIntensity = !hangarStyle && flashing ? 1.45 : 0;
    const fade = !xray && !hit && !!hits;
    md.mat.transparent = fade;
    md.mat.opacity = fade ? .35 : 1;

    // Keep red outlines on destroyed internal modules in the battlefield X-ray.
    // The vehicle's outer-hull Pen X-ray edges are controlled separately by setView().
    const outlineVisible = destroyed && !flashing && !switchedOutKO;
    const replacementOutline = reassignedCrew;
    const crewKoOutline = md.kind === 'crew' &&
      !switchedOutKO && (destroyed || replacementOutline);
    setModuleOutline(md, xray && (outlineVisible || replacementOutline), false, destroyed, crewKoOutline);

    const switching = md.kind === 'crew' && destroyed && !md.replacedBy && switchingRoles.has(md.role);
    if (md.kind === 'crew' && xray && switching) {
      if (!md.switchRing) {
        const ringMat = new THREE.MeshBasicMaterial({
          color: 0xffb020, transparent: true, opacity: .98,
          depthTest: false, depthWrite: false
        });
        md.switchRing = new THREE.Mesh(new THREE.TorusGeometry(.19, .025, 6, 24), ringMat);
        md.switchRing.rotation.x = Math.PI / 2;
        md.switchRing.raycast = () => {};
        md.switchRing.renderOrder = 12;
        md.switchRing.position.set(0, Math.max(.16, md.size[1] * .62), 0);
        const markerMat = new THREE.MeshBasicMaterial({
          color: 0xfff2c2, depthTest: false, depthWrite: false
        });
        md.switchRingMarker = new THREE.Mesh(new THREE.SphereGeometry(.045, 8, 6), markerMat);
        md.switchRingMarker.position.set(.19, 0, 0);
        md.switchRingMarker.raycast = () => {};
        md.switchRingMarker.renderOrder = 13;
        md.switchRing.add(md.switchRingMarker);
        md.vis.add(md.switchRing);
      }
      md.switchRing.material.color.setHex(0xffb020);
      md.switchRing.visible = true;
      const hasSimulationClock = Number.isFinite(switchTime) && Number.isFinite(Number(md.crewSwitchStartedAt));
      const switchElapsed = Math.min(10000, Math.max(0, hasSimulationClock
        ? (switchTime - Number(md.crewSwitchStartedAt)) * 1000
        : now - (Number(md.crewSwitchStartedAtReal) || now)));
      md.switchRing.rotation.y = switchElapsed * (Math.PI * 2 / 10000);
    } else if (md.switchRing) {
      md.switchRing.visible = false;
    }
  }

}
