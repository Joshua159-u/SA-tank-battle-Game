import * as THREE from 'three';

const TERRAIN_SEGMENT_SCALE = { low: .16, medium: .5, high: 1, ultra: 1.15 };
// Low uses one outer terrain mesh to avoid paying for dozens of tiny terrain draw calls.
const TERRAIN_CHUNK_COUNT = { low: 1, medium: 2, high: 3, ultra: 4 };
let terrainQualityLevel = 'high';
const ENVIRONMENT_BUBBLE = {
  low:    { radius: 360, aimLength: 420, aimWidth: 150 },
  medium: { radius: 520, aimLength: 620, aimWidth: 220 },
  high:   { radius: 760, aimLength: 900, aimWidth: 320 },
  ultra:  { radius: 1040, aimLength: 1250, aimWidth: 440 }
};
let terrainSegmentScale = TERRAIN_SEGMENT_SCALE.high;
let terrainChunkCount = TERRAIN_CHUNK_COUNT.high;
let environmentBubble = ENVIRONMENT_BUBBLE.high;
let environmentBubbleEnabled = false;

export function setEnvironmentBubbleEnabled(enabled) {
  environmentBubbleEnabled = !!enabled;
}

export function isEnvironmentBubbleEnabled() {
  return environmentBubbleEnabled;
}

export function setTerrainQuality(level) {
  terrainQualityLevel = TERRAIN_SEGMENT_SCALE[level] ? level : 'high';
  terrainSegmentScale = TERRAIN_SEGMENT_SCALE[terrainQualityLevel];
  terrainChunkCount = TERRAIN_CHUNK_COUNT[terrainQualityLevel];
  environmentBubble = ENVIRONMENT_BUBBLE[terrainQualityLevel] || ENVIRONMENT_BUBBLE.high;
}

// Render-only streaming: collision data, capture points, vehicles and AI stay resident.
// A round bubble follows the viewed unit; aiming adds a forward corridor in sight direction.
export function updateEnvironmentBubble(obs, center, direction, aiming = false) {
  if (!obs || !obs.root || !center) return;

  let cache = obs._environmentBubbleCache;
  if (!environmentBubbleEnabled) {
    if (cache?.wasEnabled) {
      for (const item of cache.objects) item.object.visible = item.originalVisible;
      for (const item of cache.chunks) item.object.visible = item.originalVisible;
      cache.wasEnabled = false;
      cache.lastUpdate = -Infinity;
    }
    return;
  }

  const x = Number(center.x) || 0, z = Number(center.z) || 0;
  let dx = Number(direction?.x) || 0, dz = Number(direction?.z) || 0;
  const directionLength = Math.hypot(dx, dz);
  if (directionLength > 1e-5) { dx /= directionLength; dz /= directionLength; }
  else { dx = Math.sin(Number(center.hd) || 0); dz = Math.cos(Number(center.hd) || 0); }

  if (!cache) {
    const objectItems = new Map();
    for (const obstacle of obs) {
      if (!Array.isArray(obstacle?.ms)) continue;
      for (const mesh of obstacle.ms) {
        if (!mesh || !mesh.isObject3D) continue;
        let root = mesh;
        while (root.parent && root.parent !== obs.root) root = root.parent;
        if (root.parent !== obs.root || root === obs.root) continue;
        const existing = objectItems.get(root);
        if (existing) {
          existing.radius = Math.max(existing.radius, Number(obstacle.r) || 0);
        } else {
          objectItems.set(root, {
            object: root,
            x: root.position.x,
            z: root.position.z,
            radius: Number(obstacle.r) || 0,
            originalVisible: root.visible
          });
        }
      }
    }
    cache = {
      objects: [...objectItems.values()],
      chunks: (obs.bubbleChunks || []).map((item) => ({
        ...item, originalVisible: item.object.visible
      })),
      lastUpdate: -Infinity,
      lastX: NaN,
      lastZ: NaN,
      lastDX: NaN,
      lastDZ: NaN,
      lastAiming: null
    };
    obs._environmentBubbleCache = cache;
  }
  cache.wasEnabled = true;

  const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const movedSq = Number.isFinite(cache.lastX)
    ? (x - cache.lastX) ** 2 + (z - cache.lastZ) ** 2
    : Infinity;
  const directionDot = Number.isFinite(cache.lastDX)
    ? dx * cache.lastDX + dz * cache.lastDZ
    : -1;
  if (now - cache.lastUpdate < 90 && movedSq < 16 &&
      directionDot > .985 && cache.lastAiming === !!aiming) return;

  cache.lastUpdate = now;
  cache.lastX = x; cache.lastZ = z;
  cache.lastDX = dx; cache.lastDZ = dz;
  cache.lastAiming = !!aiming;

  const radius = environmentBubble.radius;
  const aimLength = aiming ? environmentBubble.aimLength : 0;
  const aimWidth = environmentBubble.aimWidth;
  const shouldShow = (objectX, objectZ, pad = 0) => {
    const rx = objectX - x, rz = objectZ - z;
    if (rx * rx + rz * rz <= (radius + pad) ** 2) return true;
    if (!aimLength) return false;
    const forward = rx * dx + rz * dz;
    if (forward < -pad || forward > radius + aimLength + pad) return false;
    const lateral = Math.abs(rx * dz - rz * dx);
    return lateral <= aimWidth + pad;
  };

  for (const item of cache.objects) {
    const visible = item.originalVisible && shouldShow(item.x, item.z, item.radius);
    if (item.object.visible !== visible) item.object.visible = visible;
  }
  for (const item of cache.chunks) {
    const visible = shouldShow(item.x, item.z, item.radius || 0);
    if (item.object.visible !== visible) item.object.visible = visible;
  }
}

// ─────────────────────────────────────────────────────────────
//  Map: "Bushveld Farm". A dry riverbed winds north–south through the middle, a rocky koppie sits in the
//  west and a long ridge in the north-east. A farmstead with a house, barn, windmill and stone kraal stands
//  in the north, a small rondavel village in the west, and dirt roads link them, crossing the river on a
//  low-water causeway. Three capture points: A (farm), B (river crossing), C (koppie).
// ─────────────────────────────────────────────────────────────

// Battle area: ground vehicles fight inside ±ARENA. Aircraft can fly out to ±AIR.
export const ARENA = 150;
// Aircraft limit: ±AIR. Tank maps keep a 1.3 km box; the dedicated air map is much bigger (set by setMap).
export let AIR = 1400;
// Full playable map width: ground maps now include extended airfield approaches.
export let MAP_SPAN = 2800;
// Current map state (live bindings, switched by setMap). The bushveld values below are the defaults.
const B_DEPOT = { x: -35, z: -30, r: 9 };
// Spawn points you can pick on the deploy / respawn screen (all on open ground next to roads).
const B_SPAWNS = [
  { id: 1, name: 'West line – North', x: -126, z: -24 },
  { id: 2, name: 'West line – South', x: -126, z: 24 },
];
const B_ENEMY_SPAWNS = [
  { id: 1, name: 'East line – North', x: 126, z: -24 },
  { id: 2, name: 'East line – South', x: 126, z: 24 },
];

const FARM = { x: 0, z: 72 }, KOPPIE = { x: -98, z: 50 }, RIDGE = { x: 90, z: -88 }, VILLAGE = { x: -78, z: -78 };
const B_ROADS = [
  [[-35, -30], [-22, 0], [-8, 34], [0, 60]],
  [[-22, 0], [20, 10], [56, 16], [95, 32], [150, 44]],
  [[0, 60], [-45, 92], [-95, 150]],
  [[-35, -30], [-60, -60], [-78, -78]],
];
const B_CAPS = [
  { id: 'A', name: 'Farmstead', x: FARM.x + 14, z: FARM.z - 14, r: 14 },
  { id: 'B', name: 'River crossing', x: 0, z: 0, r: 14 },
  { id: 'C', name: 'Koppie', x: KOPPIE.x + 4, z: KOPPIE.z - 4, r: 14 },
];

const sm = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const riverX = (z) => 38 + 26 * Math.sin(z * .017 + .5) + 6 * Math.sin(z * .05);
function segD(x, z, [ax, az], [bx, bz]) { const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz))); return Math.hypot(x - ax - dx * t, z - az - dz * t); }

// Continue every road that reaches the edge of the ground battle area out to the
// playable map boundary. The final segment follows the road's existing direction.
function extendRoadNetwork(paths, edge, threshold = 112) {
  const extendEnd = (end, previous) => {
    const dx = end[0] - previous[0], dz = end[1] - previous[1];
    let t = Infinity;
    if (dx > 1e-8) t = Math.min(t, (edge - end[0]) / dx);
    else if (dx < -1e-8) t = Math.min(t, (-edge - end[0]) / dx);
    if (dz > 1e-8) t = Math.min(t, (edge - end[1]) / dz);
    else if (dz < -1e-8) t = Math.min(t, (-edge - end[1]) / dz);
    return Number.isFinite(t) && t > 0 ? [end[0] + dx * t, end[1] + dz * t] : end;
  };
  return (paths || []).map((path) => {
    if (!path || path.length < 2) return path;
    const out = path.map(([x, z]) => [x, z]);
    const last = out.length - 1;
    if (Math.max(Math.abs(out[0][0]), Math.abs(out[0][1])) >= threshold) out[0] = extendEnd(out[0], out[1]);
    if (Math.max(Math.abs(out[last][0]), Math.abs(out[last][1])) >= threshold) out[last] = extendEnd(out[last], out[last - 1]);
    return out;
  });
}
B_ROADS.splice(0, B_ROADS.length, ...extendRoadNetwork(B_ROADS, 1340));
export function roadD(x, z) { let d = 1e9; for (const r of CUR.roads) for (let i = 0; i < r.length - 1; i++) d = Math.min(d, segD(x, z, r[i], r[i + 1])); return d; }
// The river crossing sits where road 2 meets the riverbed.
B_CAPS[1].x = riverX(17); B_CAPS[1].z = 17;

const g2 = (x, z, cx, cz, s) => Math.exp(-((x - cx) ** 2 + (z - cz) ** 2) / (2 * s * s));
function flatten(h, x, z, cx, cz, r0, r1, to) { const k = 1 - sm(r0, r1, Math.hypot(x - cx, z - cz)); return h + (to - h) * k; }
function baseH(x, z) {
  return 1.8 * Math.sin(x * .035 + .4) * Math.cos(z * .03) + .9 * Math.sin(x * .09 + z * .07) + .35 * Math.cos(z * .21 - x * .15);
}
// Height field. Inner part is the detailed battle ground, outer part is big rolling hills.
function bushHf(x, z) {
  let h = baseH(x, z);
  // koppie: steep rocky hill with a flat-ish top
  h += 15 * Math.min(1, 1.25 * g2(x, z, KOPPIE.x, KOPPIE.z, 20)) + 2.5 * Math.sin(x * .3) * Math.cos(z * .27) * g2(x, z, KOPPIE.x, KOPPIE.z, 18);
  // long NE ridge (rotated ellipse)
  { const u = ((x - RIDGE.x) + (z - RIDGE.z)) * .707, v = ((x - RIDGE.x) - (z - RIDGE.z)) * .707; h += 10 * Math.exp(-(u * u) / (2 * 16 * 16) - (v * v) / (2 * 48 * 48)); }
  // small rise behind the village
  h += 4 * g2(x, z, VILLAGE.x - 20, VILLAGE.z - 15, 18);
  // flat pads for the farm, the depot and the village
  h = flatten(h, x, z, FARM.x, FARM.z, 22, 34, baseH(FARM.x, FARM.z) + .4);
  h = flatten(h, x, z, B_DEPOT.x, B_DEPOT.z, 13, 26, baseH(B_DEPOT.x, B_DEPOT.z));
  h = flatten(h, x, z, VILLAGE.x, VILLAGE.z, 14, 24, baseH(VILLAGE.x, VILLAGE.z) + 1);
  for (const p of [...B_SPAWNS, ...B_ENEMY_SPAWNS]) h = flatten(h, x, z, p.x, p.z, 8, 22, baseH(p.x, p.z));
  // roads are graded a little smoother
  const rd = roadD(x, z); h -= .25 * (1 - sm(2, 5, rd));
  // dry riverbed: sandy floor about 3.5 m down with banks, filled in at the causeway
  const d = Math.abs(x - riverX(z)), bed = (1 - sm(6, 13, d)) * 3.6 * (1 - .8 * (1 - sm(3, 8, rd)));
  h -= bed;
  const far = sm(150, 260, Math.max(Math.abs(x), Math.abs(z)));
  const hills = 22 * Math.sin(x * .011 + 1.3) * Math.cos(z * .009 - .4) + 9 * Math.sin(x * .027 + z * .021) + 12;
  return h * (1 - far) + hills * far;
}

// Surface normal from central differences.
export function normalAt(x, z, e = .8) {
  const n = new THREE.Vector3(hf(x - e, z) - hf(x + e, z), 2 * e, hf(x, z - e) - hf(x, z + e));
  return n.normalize();
}

// Ground colour (0..1 RGB): dry bushveld grass with greener patches, red dirt roads, pale river sand, grey rock on steep slopes.
function bushCol(x, z, h) {
  const n = (Math.sin(x * .3) * Math.cos(z * .27) + 1) * .5, patch = sm(.35, .9, Math.sin(x * .021 + 1) * Math.cos(z * .017) * .5 + .5);
  let r = .6 - patch * .2 + n * .04, g = .55 - patch * .08 + n * .04, b = .33 - patch * .08;
  const rd = roadD(x, z), road = 1 - sm(2, 4, rd);
  r += (.56 - r) * road; g += (.4 - g) * road; b += (.28 - b) * road;
  const sand = 1 - sm(5, 9, Math.abs(x - riverX(z)));
  r += (.8 - r) * sand; g += (.71 - g) * sand; b += (.52 - b) * sand;
  const dx = hf(x + 1, z) - hf(x - 1, z), dz = hf(x, z + 1) - hf(x, z - 1), slope = Math.hypot(dx, dz) / 2;
  const rock = sm(.45, .8, slope) * (1 - sand);
  r += (.52 - r) * rock; g += (.48 - g) * rock; b += (.44 - b) * rock;
  for (const c of [FARM, B_DEPOT]) { const k = (1 - sm(14, 22, Math.hypot(x - c.x, z - c.z))) * .5; r += (.6 - r) * k; g += (.5 - g) * k; b += (.36 - b) * k; }
  if (h > 26) { const k = sm(26, 34, h); r += (.55 - r) * k; g += (.52 - g) * k; b += (.46 - b) * k; }
  return [r, g, b];
}

function groundMesh(size, segs, drop, inner) {
  // Chunk Mode keeps the original quality-based terrain grid. Bubble Mode instead
  // uses one continuous outer surface; the moving environment bubble streams scenery.
  // The inner playable ground keeps its own detailed mesh. Low simplifies only
  // the large outer terrain surface, which covers distant hills and approaches.
  const minimumSegments = inner ? 72 : terrainQualityLevel === 'low' ? 144 : 180;
  const baseQualitySegments = Math.max(minimumSegments, Math.round(segs * terrainSegmentScale));
  const bubbleDetailScale = !inner && environmentBubbleEnabled
    ? Math.min(1, environmentBubble.radius / Math.max(1, size * .5))
    : 1;
  const qualitySegments = !inner && environmentBubbleEnabled
    ? Math.max(96, Math.round(baseQualitySegments * bubbleDetailScale))
    : baseQualitySegments;
  const chunks = !inner && size >= 1000 && !environmentBubbleEnabled ? terrainChunkCount : 1;
  const chunkSize = size / chunks;
  const segmentsPerChunk = chunks > 1
    ? Math.max(36, Math.ceil(qualitySegments / chunks))
    : qualitySegments;
  const group = chunks > 1 ? new THREE.Group() : null;
  const material = new THREE.MeshLambertMaterial({ vertexColors: true });
  let singleMesh = null;
  for (let row = 0; row < chunks; row++) {
    for (let col = 0; col < chunks; col++) {
      const centerX = -size / 2 + chunkSize * (col + .5);
      const centerZ = -size / 2 + chunkSize * (row + .5);
      const g = new THREE.PlaneGeometry(chunkSize, chunkSize, segmentsPerChunk, segmentsPerChunk);
      g.rotateX(-Math.PI / 2);
      const p = g.attributes.position, colors = [];
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i) + centerX, z = p.getZ(i) + centerZ, h = hf(x, z);
        const inside = Math.max(Math.abs(x), Math.abs(z)) < 168;
        p.setY(i, h - (!inner && inside ? drop : 0));
        const [r, gg, b] = groundCol(x, z, h);
        colors.push(r, gg, b);
      }
      g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
      g.computeVertexNormals();
      const mesh = new THREE.Mesh(g, material);
      mesh.position.set(centerX, 0, centerZ);
      mesh.receiveShadow = true;
      if (group) group.add(mesh);
      else singleMesh = mesh;
    }
  }
  return group || singleMesh;
}

// Seeded random so the map is the same every battle (needed for the full map view).
export function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

const lam = (c) => new THREE.MeshLambertMaterial({ color: c });
// One shared plane and material render every runway dash as GPU instances.
const RUNWAY_MARKING_GEOMETRY = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
const RUNWAY_MARKING_MATERIAL = new THREE.MeshBasicMaterial({ color: 0xe8e8e8 });

// Build large distant forests as spatial cells. Per-tree references keep the
// existing falling-tree animation working while whole scenery cells stream in/out.
function addBubbleInstanceBatches(scene, obs, records, layers, cellSize = 420) {
  if (!records || !records.length) return;
  if (!Array.isArray(obs.bubbleChunks)) obs.bubbleChunks = [];
  const cells = new Map();

  for (const record of records) {
    const cx = Math.floor(record.x / cellSize), cz = Math.floor(record.z / cellSize);
    const key = cx + ':' + cz;
    let cell = cells.get(key);
    if (!cell) { cell = { cx, cz, records: [] }; cells.set(key, cell); }
    cell.records.push(record);
  }

  for (const cell of cells.values()) {
    const group = new THREE.Group();
    group.name = 'environment-bubble-cell';
    const meshes = layers.map((layer) => new THREE.InstancedMesh(
      layer.geometry, layer.material, cell.records.length
    ));

    cell.records.forEach((record, index) => {
      for (let layerIndex = 0; layerIndex < meshes.length; layerIndex++) {
        const mesh = meshes[layerIndex];
        const matrix = record.matrices[layerIndex];
        mesh.setMatrixAt(index, matrix);
        if (record.obstacle) {
          const details = record.partData?.[layerIndex] || {};
          if (!record.obstacle.instanceParts) record.obstacle.instanceParts = [];
          record.obstacle.instanceParts[layerIndex] = {
            mesh, index, matrix, ...details
          };
        }
      }
    });

    for (let layerIndex = 0; layerIndex < meshes.length; layerIndex++) {
      const mesh = meshes[layerIndex];
      mesh.instanceMatrix.needsUpdate = true;
      mesh.castShadow = layers[layerIndex]?.castShadow === true;
      mesh.receiveShadow = layers[layerIndex]?.receiveShadow === true;
      group.add(mesh);
    }
    const x = (cell.cx + .5) * cellSize, z = (cell.cz + .5) * cellSize;
    scene.add(group);
    obs.bubbleChunks.push({
      object: group,
      x,
      z,
      radius: cellSize * Math.SQRT1_2
    });
  }
}

// Lower presets instance the destructible ground trees. Each tree keeps its own
// obstacle record and per-instance transform so collisions and falling remain intact.
function useInstancedGroundTrees() {
  return terrainQualityLevel === 'low' || terrainQualityLevel === 'medium';
}

function makeDynamicTreeInstanceRecord(transform, obstacle, baseY, {
  crownOffset, crownScale = [1, 1, 1], crownYaw = 0,
  trunkOffset, trunkScale = [1, 1, 1], trunkYaw = 0,
  crownPivotY = crownOffset, trunkPivotY = trunkOffset
}) {
  transform.position.set(obstacle.x, baseY + crownOffset, obstacle.z);
  transform.scale.set(crownScale[0], crownScale[1], crownScale[2]);
  transform.rotation.set(0, crownYaw, 0);
  transform.updateMatrix();
  const crownMatrix = transform.matrix.clone();

  transform.position.set(obstacle.x, baseY + trunkOffset, obstacle.z);
  transform.scale.set(trunkScale[0], trunkScale[1], trunkScale[2]);
  transform.rotation.set(0, trunkYaw, 0);
  transform.updateMatrix();
  const trunkMatrix = transform.matrix.clone();

  return {
    x: obstacle.x,
    z: obstacle.z,
    obstacle,
    matrices: [crownMatrix, trunkMatrix],
    partData: [
      { pivotY: crownPivotY, scale: [...crownScale], yaw: crownYaw },
      { pivotY: trunkPivotY, scale: [...trunkScale], yaw: trunkYaw }
    ]
  };
}

function addDynamicTreeBatchGroups(scene, obs, groups, trunkGeometry, trunkMaterial, cellSize = 420) {
  for (const batch of groups.values()) {
    if (!batch.records.length) continue;
    addBubbleInstanceBatches(scene, obs, batch.records, [
      { geometry: batch.geometry, material: batch.material, castShadow: true, receiveShadow: true },
      { geometry: trunkGeometry, material: trunkMaterial, castShadow: true, receiveShadow: true }
    ], cellSize);
  }
}

// Populate the outer map with small roadside buildings. This uses its own seeded
// generator, so adding buildings never changes the existing tree placement or counts.
function addOuterRoadBuildings(scene, obs, paths, {
  edge = 644, seed = 1, bodyMats = [], roofMats = [], waterAt = () => false,
  keepClear = () => false, spacing = 118, firstAt = 210, flatRoof = false
} = {}) {
  if (!bodyMats.length || !roofMats.length) return;
  const R = rng(seed), placed = [];
  const placeOne = (x, z, heading, index, size = 0) => {
    if (Math.max(Math.abs(x), Math.abs(z)) > edge - 14 ||
      roadD(x, z) < 16 || onRunway(x, z, 42) || waterAt(x, z, 14) ||
      keepClear(x, z) || placed.some((p) => Math.hypot(x - p.x, z - p.z) < 22)) return false;
    const w = size ? 8 + R() * 3 : 10 + R() * 4;
    const d = size ? 7 + R() * 2 : 8 + R() * 3;
    const h = 2.8 + R() * 2.2, y = hf(x, z) - .12;
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), bodyMats[index % bodyMats.length]);
    body.position.set(x, y + h / 2, z); body.rotation.y = heading;
    body.castShadow = body.receiveShadow = true; scene.add(body);
    const roof = flatRoof
      ? new THREE.Mesh(new THREE.BoxGeometry(w + .8, .65, d + .8), roofMats[index % roofMats.length])
      : new THREE.Mesh(new THREE.ConeGeometry(Math.max(w, d) * .76, 1.8, 4), roofMats[index % roofMats.length]);
    roof.position.set(x, y + h + (flatRoof ? .3 : .9), z);
    roof.rotation.y = heading + (flatRoof ? 0 : Math.PI / 4);
    roof.castShadow = true; scene.add(roof);
    obs.push({ x, z, r: Math.max(w, d) * .58, hp: 1, k: 'bld', h: h + 1.2, ms: [body, roof] });
    placed.push({ x, z });
    return true;
  };

  (paths || []).forEach((path, pathIndex) => {
    if (!path || path.length < 2) return;
    let walked = 0, nextAt = firstAt, station = 0;
    for (let i = 0; i < path.length - 1; i++) {
      const [ax, az] = path[i], [bx, bz] = path[i + 1];
      const dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz);
      if (len < 1) continue;
      while (nextAt <= walked + len && nextAt < edge - 20) {
        const t = (nextAt - walked) / len;
        const x = ax + dx * t, z = az + dz * t;
        if (Math.max(Math.abs(x), Math.abs(z)) > 188) {
          const nx = -dz / len, nz = dx / len;
          const side = (station + pathIndex) % 2 ? -1 : 1;
          const offset = 24 + R() * 7;
          const cx = x + nx * side * offset, cz = z + nz * side * offset;
          const heading = Math.atan2(dx, dz);
          const made = placeOne(cx, cz, heading, station + pathIndex);
          // A second house makes each roadside stop look like a small settlement.
          if (made) placeOne(cx + dx / len * (13 + R() * 5) + nx * side * 10,
            cz + dz / len * (13 + R() * 5) + nz * side * 10, heading, station + pathIndex + 1, 1);
        }
        nextAt += spacing; station++;
      }
      walked += len;
    }
  });
}
// Static obstacles: k = 'tree' (can be knocked down), 'rock', 'bld' (building), 'wall'. h = height for shell hits.
function bushBuild(scene) {
  scene.add(groundMesh(340, 220, 0, true));
  scene.add(groundMesh(2800, 900, .6, false));
  const obs = [], R = rng(77);
  const DEPOT = B_DEPOT, CAPS = B_CAPS;
  const clear = (x, z, pad = 0) => Math.hypot(x - DEPOT.x, z - DEPOT.z) > 18 + pad && Math.hypot(x - FARM.x, z - FARM.z) > 26 + pad && Math.hypot(x - VILLAGE.x, z - VILLAGE.z) > 18 + pad &&
    roadD(x, z) > 5 + pad && Math.abs(x - riverX(z)) > 9 && Math.hypot(x - DEPOT.x - 12, z - DEPOT.z - 12) > 10 &&
    [...B_SPAWNS, ...B_ENEMY_SPAWNS].every((p) => Math.hypot(x - p.x, z - p.z) > 13 + pad);
  const place = (m, x, y, z) => { m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; scene.add(m); return m; };

  // ── acacia (umbrella thorn) trees: trunk + flat canopy, same layout as before so knocked trees still work ──
  const trunkG = new THREE.CylinderGeometry(.16, .28, 2.9, 6), canG = new THREE.CylinderGeometry(2.6, 3.0, .9, 9), canG2 = new THREE.SphereGeometry(1.7, 8, 6);
  const trunkM = lam(0x5a4028), leafM = [0x5c6b2a, 0x4f6326, 0x6b7330, 0x3f5a26].map(lam);
  const batchGroundTrees = useInstancedGroundTrees();
  const treeBatches = new Map();
  const treeTransform = batchGroundTrees ? new THREE.Object3D() : null;
  let n = 0;
  for (let i = 0; i < 700 && n < 120; i++) {
    const x = (R() - .5) * 296, z = (R() - .5) * 296;
    if (!clear(x, z) || Math.hypot(x, z) < 10) continue;
    const y = hf(x, z), big = R() < .65;
    const obstacle = { x, z, r: .8, hp: 1, k: 'tree', h: 5 };
    if (batchGroundTrees) {
      const crownYaw = R() * 6;
      const crownSize = big ? 1 + R() * .3 : 1;
      const key = (big ? 'large' : 'small') + ':' + (n % 4);
      let batch = treeBatches.get(key);
      if (!batch) {
        batch = { geometry: big ? canG : canG2, material: leafM[n % 4], records: [] };
        treeBatches.set(key, batch);
      }
      batch.records.push(makeDynamicTreeInstanceRecord(treeTransform, obstacle, y, {
        crownOffset: 3.15, crownScale: [crownSize, 1, crownSize], crownYaw,
        trunkOffset: 1.45, trunkPivotY: .8, crownPivotY: 3.3
      }));
      obs.push(obstacle);
    } else {
      const t1 = place(new THREE.Mesh(trunkG, trunkM), x, y + 1.45, z);
      const t2 = place(new THREE.Mesh(big ? canG : canG2, leafM[n % 4]), x, y + 3.15, z);
      t2.rotation.y = R() * 6;
      if (big) t2.scale.set(1 + R() * .3, 1, 1 + R() * .3);
      obs.push({ ...obstacle, ms: [t1, t2] });
    }
    n++;
  }
  if (batchGroundTrees) addDynamicTreeBatchGroups(scene, obs, treeBatches, trunkG, trunkM, 420);
  // ── rocks: boulder fields on the koppie and ridge, a few scattered ──
  const rockG = new THREE.DodecahedronGeometry(1.2), rockM = [lam(0x8a8378), lam(0x77706a), lam(0x9a8f80)];
  const rock = (x, z, s) => { const y = hf(x, z); const r = place(new THREE.Mesh(rockG, rockM[obs.length % 3]), x, y + .3 * s, z); r.scale.set(s, s * (.6 + R() * .5), s * (.8 + R() * .6)); r.rotation.set(R(), R() * 6, R()); obs.push({ x, z, r: 1.15 * s, hp: 1, k: 'rock', h: 1.6 * s, ms: [r] }); };
  for (let i = 0; i < 46; i++) { const a = R() * 6.28, d = 6 + R() * 22; const x = KOPPIE.x + Math.cos(a) * d, z = KOPPIE.z + Math.sin(a) * d; if (Math.hypot(x - CAPS[2].x, z - CAPS[2].z) > 7) rock(x, z, 1 + R() * 1.6); }
  for (let i = 0; i < 24; i++) { const t = R() * 2 - 1, x = RIDGE.x + t * 50 * .707 + (R() - .5) * 18, z = RIDGE.z - t * 50 * .707 + (R() - .5) * 18; if (Math.max(Math.abs(x), Math.abs(z)) < 145) rock(x, z, 1 + R() * 1.3); }
  for (let i = 0; i < 40; i++) { const x = (R() - .5) * 290, z = (R() - .5) * 290; if (clear(x, z, 2)) rock(x, z, .8 + R() * 1.2); }

  // ── low bushes (visual cover only) ──
  const bush = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 7, 5), lam(0x6b6a32), 420), dm = new THREE.Object3D();
  let bi = 0;
  for (let i = 0; i < 1400 && bi < 420; i++) { const x = (R() - .5) * 300, z = (R() - .5) * 300; if (roadD(x, z) < 3 || Math.abs(x - riverX(z)) < 7 || Math.hypot(x - FARM.x, z - FARM.z) < 20 || Math.hypot(x - DEPOT.x, z - DEPOT.z) < 14 || Math.hypot(x - DEPOT.x - 12, z - DEPOT.z - 12) < 16 || Math.hypot(x - DEPOT.x - 14, z - DEPOT.z - 14) < 16) continue; const s = .45 + R() * .7; dm.position.set(x, hf(x, z) + s * .35, z); dm.scale.set(s * (1 + R() * .5), s * .6, s * (1 + R() * .5)); dm.rotation.y = R() * 6; dm.updateMatrix(); bush.setMatrixAt(bi++, dm.matrix); }
  bush.count = bi; bush.castShadow = true; scene.add(bush);

  // ── buildings ──
  const white = lam(0xe8e2d0), ochre = lam(0xc9a76a), tin = new THREE.MeshStandardMaterial({ color: 0x9aa3a8, metalness: .6, roughness: .5 }), rust = lam(0x8a4a2a), thatch = lam(0xa88a50), wood = lam(0x6b4a2a), stone = lam(0x8f8678), dark = lam(0x2a2a2a);
  const bld = (x, z, w, d, hgt, rot, wallM, roofM, k = 'bld') => {
    const y = Math.min(hf(x - w / 2, z - d / 2), hf(x + w / 2, z + d / 2), hf(x, z)) - .2, g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = rot; scene.add(g);
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, hgt, d), wallM); body.position.y = hgt / 2; body.castShadow = body.receiveShadow = true; g.add(body);
    // pitched corrugated roof
    const roof = new THREE.Mesh(new THREE.CylinderGeometry(.01, d * .62, w + .4, 4, 1, false, Math.PI / 4), roofM); roof.rotation.z = Math.PI / 2; roof.scale.set(1, 1, .55); roof.position.y = hgt + d * .18; roof.castShadow = true; g.add(roof);
    // door and windows
    const door = new THREE.Mesh(new THREE.PlaneGeometry(1, 2), wood); door.position.set(0, 1, d / 2 + .01); g.add(door);
    [-1, 1].forEach((s) => { const wdw = new THREE.Mesh(new THREE.PlaneGeometry(1, .9), dark); wdw.position.set(s * w * .3, hgt * .6, d / 2 + .01); g.add(wdw); });
    // collision: circles along the long axis
    const nC = Math.max(1, Math.round(w / d)), cr = Math.max(w / nC, d) * .55;
    for (let i = 0; i < nC; i++) { const o = (i - (nC - 1) / 2) * w / nC; obs.push({ x: x + Math.cos(rot) * o, z: z - Math.sin(rot) * o, r: cr, hp: 1, k, h: hgt + 1, ms: i ? [] : [body, roof] }); }
    return g;
  };
  // farmstead
  bld(FARM.x - 8, FARM.z + 6, 11, 7, 3.2, .1, white, rust);
  bld(FARM.x + 12, FARM.z + 10, 13, 8, 4.5, -.05, ochre, tin);
  bld(FARM.x - 14, FARM.z - 10, 6, 4, 2.6, .5, white, tin);
  // windmill + water tank
  { const x = FARM.x + 2, z = FARM.z - 4, y = hf(x, z), g = new THREE.Group(); g.position.set(x, y, z); scene.add(g);
    for (let i = 0; i < 4; i++) { const leg = new THREE.Mesh(new THREE.CylinderGeometry(.06, .08, 9.5, 5), tin); const a = i * Math.PI / 2 + Math.PI / 4; leg.position.set(Math.cos(a) * .7, 4.7, Math.sin(a) * .7); leg.rotation.set(Math.sin(a) * .08, 0, -Math.cos(a) * .08); g.add(leg); }
    const hub = new THREE.Group(); hub.position.set(0, 9.6, .3); g.add(hub);
    for (let i = 0; i < 16; i++) { const b = new THREE.Mesh(new THREE.BoxGeometry(.25, 1.5, .03), tin); b.position.set(Math.cos(i / 16 * 6.28) * 1.0, Math.sin(i / 16 * 6.28) * 1.0, 0); b.rotation.z = i / 16 * 6.28 + Math.PI / 2; hub.add(b); }
    const vane = new THREE.Mesh(new THREE.BoxGeometry(.04, .9, 1.6), tin); vane.position.set(0, 9.6, -1.2); g.add(vane);
    const tank = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.2, 1.6, 18), tin); tank.position.set(4, .8, 1); tank.castShadow = true; g.add(tank);
    obs.push({ x: x + 4, z: z + 1, r: 2.4, hp: 1, k: 'bld', h: 1.8, ms: [tank] }); obs.push({ x, z, r: .9, hp: 1, k: 'bld', h: 9, ms: [] });
    world.windmill = hub; }
  // stone kraal (cattle pen): ring of low wall segments with a gap
  { const cx = FARM.x - 6, cz = FARM.z - 24, rr = 9;
    for (let i = 0; i < 22; i++) { if (i === 5 || i === 6) continue; const a = i / 22 * Math.PI * 2, x = cx + Math.cos(a) * rr, z = cz + Math.sin(a) * rr, y = hf(x, z);
      const w = new THREE.Mesh(new THREE.BoxGeometry(2.7, 1.3, .7), stone); w.position.set(x, y + .55, z); w.rotation.y = -a + Math.PI / 2; w.castShadow = w.receiveShadow = true; scene.add(w);
      obs.push({ x, z, r: 1.0, hp: 1, k: 'wall', h: 1.3, ms: [w] }); } }
  // rondavel village: round huts with thatched cones
  for (let i = 0; i < 6; i++) {
    const a = i / 6 * Math.PI * 2 + .3, x = VILLAGE.x + Math.cos(a) * 9, z = VILLAGE.z + Math.sin(a) * 9, y = hf(x, z) - .1, r0 = 2.2 + (i % 2) * .4;
    const hut = new THREE.Mesh(new THREE.CylinderGeometry(r0, r0, 2.4, 14), i % 3 ? white : ochre); hut.position.set(x, y + 1.2, z); hut.castShadow = hut.receiveShadow = true; scene.add(hut);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(r0 + .5, 2.2, 14), thatch); roof.position.set(x, y + 3.5, z); roof.castShadow = true; scene.add(roof);
    obs.push({ x, z, r: r0 + .2, hp: 1, k: 'bld', h: 4.3, ms: [hut, roof] });
  }
  // causeway concrete edges where road 2 crosses the river
  { const z0 = 17, x0 = riverX(z0); [-1, 1].forEach((s) => { const e = new THREE.Mesh(new THREE.BoxGeometry(16, .35, .4), stone); e.position.set(x0, hf(x0, z0 + s * 3.4) + .15, z0 + s * 3.4); e.rotation.y = -.18; scene.add(e); }); }
  // fence line along the farm road (posts only, no collision)
  { const post = new THREE.InstancedMesh(new THREE.CylinderGeometry(.05, .06, 1.3, 4), wood, 80); let k = 0; const r = B_ROADS[0];
    for (let i = 0; i < r.length - 1 && k < 80; i++) { const [ax, az] = r[i], [bx, bz] = r[i + 1], L = Math.hypot(bx - ax, bz - az); for (let t = 0; t < L && k < 80; t += 4) { const f = t / L, x = ax + (bx - ax) * f + 4.5 * (bz - az) / L, z = az + (bz - az) * f - 4.5 * (bx - ax) / L; dm.position.set(x, hf(x, z) + .6, z); dm.scale.set(1, 1, 1); dm.rotation.set(0, 0, 0); dm.updateMatrix(); post.setMatrixAt(k++, dm.matrix); } }
    post.count = k; scene.add(post); }

  // Far bushveld for flying, divided into camera-streamed spatial cells.
  const farTreeRecords = [];
  for (let i = 0; i < 3000; i++) {
    let x, z; do { x = (R() - .5) * 2800; z = (R() - .5) * 2800; } while (Math.max(Math.abs(x), Math.abs(z)) < 180 || onRunway(x, z, 55) || Math.abs(x - riverX(z)) < 16);
    const scale = 1 + R(), y = hf(x, z);
    dm.position.set(x, y + 3.15 * scale, z); dm.rotation.set(0, R() * 6, 0); dm.scale.setScalar(scale); dm.updateMatrix();
    const canopyMatrix = dm.matrix.clone();
    dm.position.set(x, y + 1.45 * scale, z); dm.rotation.set(0, 0, 0); dm.scale.setScalar(scale); dm.updateMatrix();
    farTreeRecords.push({ x, z, matrices: [canopyMatrix, dm.matrix.clone()] });
  }
  addBubbleInstanceBatches(scene, obs, farTreeRecords, [
    { geometry: canG, material: leafM[0] },
    { geometry: trunkG, material: trunkM }
  ], 420);

  // Small farm settlements continue along the extended outer roads; tree layout above is unchanged.
  addOuterRoadBuildings(scene, obs, B_ROADS, {
    edge: 1320, seed: 7701, bodyMats: [white, ochre], roofMats: [rust, tin],
    keepClear: (x, z) => Math.abs(x - riverX(z)) < 25
  });

  markers(scene, obs);
  obs.windmill = world.windmill;
  return obs;
}
const world = {};

// Capture point flags and the repair/resupply depot (shared by all ground maps).
function markers(scene, obs) {
  const tin = new THREE.MeshStandardMaterial({ color: 0x9aa3a8, metalness: .6, roughness: .5 });
  // Capture point markers: flag pole + ring on the ground.
  const caps = CAPS.map((c) => {
    const y = hf(c.x, c.z), g = new THREE.Group(); g.position.set(c.x, y, c.z); scene.add(g);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(.06, .06, 7, 6), tin); pole.position.y = 3.5; g.add(pole);
    const flagM = new THREE.MeshLambertMaterial({ color: 0xe5e7eb, side: THREE.DoubleSide }); const flag = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 1.1), flagM); flag.position.set(.9, 6.3, 0); g.add(flag);
    const pts = []; for (let i = 0; i <= 48; i++) { const a = i / 48 * Math.PI * 2, x = c.x + Math.cos(a) * c.r, z = c.z + Math.sin(a) * c.r; pts.push(new THREE.Vector3(x, hf(x, z) + .25, z)); }
    const ring = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: .8 })); scene.add(ring);
    return { ...c, flagM, ringM: ring.material };
  });
  obs.caps = caps;

}


// Pre-rendered top-down picture of the whole battlefield (used by the full map and minimap).
export function mapImage(obs, px = 512) {
  const c = document.createElement('canvas'); c.width = c.height = px;
  const g = c.getContext('2d'), S = MAP_SPAN, HS = S / 2, k = px / S, ci = 1.5 * Math.max(1, S / 340);
  const img = g.createImageData(px, px);
  for (let j = 0; j < px; j++) for (let i = 0; i < px; i++) {
    const x = -HS + i / k, z = -HS + j / k, h = hf(x, z), dx = hf(x + 1, z) - h, dz = hf(x, z + 1) - h;
    const shade = Math.max(.55, Math.min(1.3, 1 + (-dx - dz) * .9)), o = (j * px + i) * 4, [r, gg, b] = groundCol(x, z, h);
    img.data[o] = r * 255 * shade; img.data[o + 1] = gg * 255 * shade; img.data[o + 2] = b * 255 * shade; img.data[o + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  // contour lines
  g.fillStyle = 'rgba(40,40,20,.22)';
  for (let j = 0; j < px; j += 2) for (let i = 0; i < px; i += 2) {
    const x = -HS + i / k, z = -HS + j / k;
    if (Math.floor(hf(x, z) / ci) !== Math.floor(hf(x + 2 / k, z) / ci)) g.fillRect(i, j, 1, 1);
  }
  obs.forEach((o) => {
    const X = (o.x + HS) * k, Y = (o.z + HS) * k;
    if (o.k === 'bld') { g.fillStyle = '#6b4a35'; g.strokeStyle = '#2a1d14'; g.lineWidth = 1; g.fillRect(X - o.r * k * .8, Y - o.r * k * .8, o.r * k * 1.6, o.r * k * 1.6); g.strokeRect(X - o.r * k * .8, Y - o.r * k * .8, o.r * k * 1.6, o.r * k * 1.6); return; }
    g.fillStyle = o.k === 'tree' ? '#3d5220' : o.k === 'wall' ? '#8f8678' : '#a39e94';
    g.beginPath(); g.arc(X, Y, o.k === 'tree' ? 2.6 : o.k === 'wall' ? 1.6 : Math.max(1.5, o.r * k * .7), 0, 6.3); g.fill();
  });
  // Both airfields and their AA positions appear on the full map.
  for (const [rw, sites, tint, label] of [
    [CUR.runway, aaSitesFor(CUR.runway), '#86efac', '✈ Friendly Airfield'],
    [CUR.enemyRunway, aaSitesFor(CUR.enemyRunway), '#fca5a5', '✈ Enemy Airfield']
  ]) if (rw) {
    g.save(); g.translate((rw.x + HS) * k, (rw.z + HS) * k); g.rotate(-rw.hd + Math.PI / 2);
    g.fillStyle = '#2f3032'; g.strokeStyle = '#fff'; g.lineWidth = 1;
    g.fillRect(-rw.len / 2 * k, -Math.max(2, rw.w / 2 * k), rw.len * k, Math.max(4, rw.w * k));
    g.strokeRect(-rw.len / 2 * k, -Math.max(2, rw.w / 2 * k), rw.len * k, Math.max(4, rw.w * k)); g.restore();
    g.fillStyle = '#fff'; g.font = `bold ${px / 34}px system-ui`; g.textAlign = 'center';
    g.fillText(label, (rw.x + HS) * k, (rw.z + HS) * k - 10); g.textAlign = 'left';
    g.fillStyle = tint; for (const a of sites) { g.beginPath(); g.arc((a.x + HS) * k, (a.z + HS) * k, 2.5, 0, 6.3); g.fill(); }
  }
  // battle boundary
  g.strokeStyle = 'rgba(255,80,60,.8)'; g.setLineDash([6, 4]); g.lineWidth = 2;
  if (S < 1000) g.strokeRect((HS - ARENA) * k, (HS - ARENA) * k, ARENA * 2 * k, ARENA * 2 * k); g.setLineDash([]);
  // grid
  g.strokeStyle = 'rgba(255,255,255,.18)'; g.lineWidth = 1; g.font = `${px / 40}px system-ui`; g.fillStyle = 'rgba(255,255,255,.7)';
  for (let i = 0; i <= 8; i++) {
    const p = i * px / 8; g.beginPath(); g.moveTo(p, 0); g.lineTo(p, px); g.moveTo(0, p); g.lineTo(px, p); g.stroke();
    if (i < 8) { g.fillText('ABCDEFGH'[i], 4, p + px / 16 + 4); g.fillText(String(i + 1), p + px / 16 - 3, px / 32); }
  }
  return c;
}

// Capture point badges are coloured from the local player's team perspective.
export function drawCaps(ctx, caps, tx, scale, playerTeam = 0) {
  for (const c of caps || []) {
    const [x, y] = tx(c.x, c.z), r = Math.max(7, c.r * scale);
    const owner = playerTeam === 1 ? -c.own : c.own;
    ctx.fillStyle = owner > 0 ? 'rgba(74,222,128,.35)' : owner < 0 ? 'rgba(239,68,68,.35)' : 'rgba(255,255,255,.22)';
    ctx.strokeStyle = owner > 0 ? '#4ade80' : owner < 0 ? '#ef4444' : '#fff'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(x, y, r, 0, 6.3); ctx.fill(); ctx.stroke();
    if (c.prog > 0 && c.prog < 1) { ctx.strokeStyle = '#fde047'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(x, y, r + 2, -Math.PI / 2, -Math.PI / 2 + c.prog * 6.283); ctx.stroke(); }
    ctx.fillStyle = '#fff'; ctx.font = '800 ' + Math.round(Math.max(10, r * .9)) + 'px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(c.id, x, y + 1); ctx.textBaseline = 'alphabetic';
  }
}

export function sky(scene, top = 0x6fa8dc, bottom = 0xdfeaf2) {
  const c = document.createElement('canvas'); c.width = 2; c.height = 256;
  const g = c.getContext('2d'), gr = g.createLinearGradient(0, 0, 0, 256);
  gr.addColorStop(0, '#' + new THREE.Color(top).getHexString()); gr.addColorStop(.55, '#' + new THREE.Color(bottom).getHexString()); gr.addColorStop(1, '#c9c2b0');
  g.fillStyle = gr; g.fillRect(0, 0, 2, 256);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  scene.background = t;
}

// ─────────────────────────────────────────────────────────────
//  Map: "Kalahari Outpost" (armoured cars, light tanks and IFVs). Wide-open red dunes in long NW–SE ridges,
//  a white salt pan in the middle, two granite inselbergs and a walled border outpost with a water tower.
//  Lots of long sight lines and little cover: speed and scouting matter. Points: A (outpost), B (pan), C (inselberg).
// ─────────────────────────────────────────────────────────────
const K_OUT = { x: 60, z: 70 }, K_PAN = { x: -10, z: -5 }, K_ROCK = [{ x: -95, z: 60, s: 16, h: 13 }, { x: 85, z: -85, s: 13, h: 10 }];
const K_DEPOT = { x: -40, z: -95, r: 9 };
const K_ROADS = extendRoadNetwork([[[-40, -95], [-20, -40], [-10, -5], [25, 35], [60, 70]], [[-10, -5], [-60, 30], [-120, 70]], [[25, 35], [90, 20], [150, 0]]], 1340);
const K_CAPS = [{ id: 'A', name: 'Outpost', x: K_OUT.x - 4, z: K_OUT.z - 22, r: 14 }, { id: 'B', name: 'Salt pan', x: K_PAN.x, z: K_PAN.z, r: 16 }, { id: 'C', name: 'Inselberg', x: K_ROCK[0].x + 18, z: K_ROCK[0].z - 14, r: 14 }];
const K_SPAWNS = [{ id: 1, name: 'West line – North', x: -126, z: -24 }, { id: 2, name: 'West line – South', x: -126, z: 24 }];
const K_ENEMY_SPAWNS = [{ id: 1, name: 'East line – North', x: 126, z: -24 }, { id: 2, name: 'East line – South', x: 126, z: 24 }];
function kalaHf(x, z) {
  const u = (x + z) * .707, v = (x - z) * .707;
  // long dune ridges with a steep lee side, a bit of cross-rippling, flattened on the pan
  const ph = u * .045 + Math.sin(v * .02) * 1.4, ridge = Math.pow(Math.abs(Math.sin(ph)), 1.6);
  let h = 5.5 * ridge + 1.2 * Math.sin(v * .06 + u * .02) + .4 * Math.sin(x * .2) * Math.cos(z * .17);
  for (const r of K_ROCK) { const k = g2(x, z, r.x, r.z, r.s); h += r.h * Math.min(1, 1.4 * k) + 3 * k * Math.sin(x * .4) * Math.cos(z * .35); }
  h = flatten(h, x, z, K_PAN.x, K_PAN.z, 26, 44, .2);
  h = flatten(h, x, z, K_OUT.x, K_OUT.z, 20, 32, 2.5);
  h = flatten(h, x, z, K_DEPOT.x, K_DEPOT.z, 13, 24, 1.5);
  for (const p of [...K_SPAWNS, ...K_ENEMY_SPAWNS]) h = flatten(h, x, z, p.x, p.z, 8, 22, 1.0);
  h -= .3 * (1 - sm(2, 5, roadD(x, z)));
  const far = sm(150, 260, Math.max(Math.abs(x), Math.abs(z)));
  return h * (1 - far) + (8 + 7 * ridge + 10 * Math.sin(x * .013) * Math.cos(z * .011)) * far;
}
function kalaCol(x, z, h) {
  const n = (Math.sin(x * .27) * Math.cos(z * .31) + 1) * .5;
  let r = .78 + n * .04 - h * .006, g = .48 + n * .03 - h * .004, b = .3 + n * .02;
  const pan = 1 - sm(24, 34, Math.hypot(x - K_PAN.x, z - K_PAN.z)); r += (.9 - r) * pan; g += (.88 - g) * pan; b += (.8 - b) * pan;
  const road = 1 - sm(2, 4, roadD(x, z)); r += (.7 - r) * road * .6; g += (.5 - g) * road * .6; b += (.36 - b) * road * .6;
  let rk = 0; for (const q of K_ROCK) rk = Math.max(rk, sm(.35, .6, g2(x, z, q.x, q.z, q.s)));
  r += (.55 - r) * rk; g += (.45 - g) * rk; b += (.4 - b) * rk;
  const grass = sm(.6, .95, Math.sin(x * .05 + 2) * Math.cos(z * .043) * .5 + .5) * (1 - pan) * .35; r += (.66 - r) * grass; g += (.6 - g) * grass; b += (.36 - b) * grass;
  return [r, g, b];
}
function kalaBuild(scene) {
  scene.add(groundMesh(340, 220, 0, true)); scene.add(groundMesh(2800, 900, .6, false));
  const obs = [], R = rng(31), dm = new THREE.Object3D(), treeTransform = new THREE.Object3D();
  const place = (m, x, y, z) => { m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; scene.add(m); return m; };
  const clear = (x, z) => roadD(x, z) > 5 && Math.hypot(x - K_PAN.x, z - K_PAN.z) > 30 && Math.hypot(x - K_OUT.x, z - K_OUT.z) > 26 && Math.hypot(x - K_DEPOT.x, z - K_DEPOT.z) > 18 &&
    [...K_SPAWNS, ...K_ENEMY_SPAWNS].every((s) => Math.hypot(x - s.x, z - s.z) > 13);
  // camelthorn trees (sparse) – knockable
  const trunkG = new THREE.CylinderGeometry(.18, .3, 2.7, 6), canG = new THREE.CylinderGeometry(3.0, 3.3, .8, 9), trunkM = lam(0x5a3e28), leafM = [lam(0x6b6a34), lam(0x5d6230)];
  const batchGroundTrees = useInstancedGroundTrees();
  const treeBatches = new Map();
  for (let i = 0, n = 0; i < 500 && n < 45; i++) {
    const x = (R() - .5) * 296, z = (R() - .5) * 296;
    if (!clear(x, z)) continue;
    const y = hf(x, z), obstacle = { x, z, r: .8, hp: 1, k: 'tree', h: 5 };
    if (batchGroundTrees) {
      const key = String(n % 2);
      let batch = treeBatches.get(key);
      if (!batch) { batch = { geometry: canG, material: leafM[n % 2], records: [] }; treeBatches.set(key, batch); }
      treeTransform.position.set(x, y + 2.9, z);
      treeTransform.scale.set(1, 1, 1);
      treeTransform.rotation.set(0, 0, 0);
      treeTransform.updateMatrix();
      const crownMatrix = treeTransform.matrix.clone();
      treeTransform.position.set(x, y + 1.35, z);
      treeTransform.updateMatrix();
      const trunkMatrix = treeTransform.matrix.clone();
      batch.records.push({
        x, z, obstacle, matrices: [crownMatrix, trunkMatrix],
        partData: [
          { pivotY: 3.3, scale: [1, 1, 1], yaw: 0 },
          { pivotY: .8, scale: [1, 1, 1], yaw: 0 }
        ]
      });
      obs.push(obstacle);
    } else {
      const t1 = place(new THREE.Mesh(trunkG, trunkM), x, y + 1.35, z);
      const t2 = place(new THREE.Mesh(canG, leafM[n % 2]), x, y + 2.9, z);
      obs.push({ ...obstacle, ms: [t1, t2] });
    }
    n++;
  }
  if (batchGroundTrees) addDynamicTreeBatchGroups(scene, obs, treeBatches, trunkG, trunkM, 420);
  // granite boulders on the inselbergs
  const rockG = new THREE.DodecahedronGeometry(1.2), rockM = [lam(0x8a6a58), lam(0x7a5e4e)];
  const rock = (x, z, s) => { const y = hf(x, z); const r = place(new THREE.Mesh(rockG, rockM[obs.length % 2]), x, y + .3 * s, z); r.scale.set(s, s * (.7 + R() * .4), s * (.9 + R() * .5)); r.rotation.set(R(), R() * 6, R()); obs.push({ x, z, r: 1.15 * s, hp: 1, k: 'rock', h: 1.6 * s, ms: [r] }); };
  for (const q of K_ROCK) for (let i = 0; i < 30; i++) { const a = R() * 6.28, d = 4 + R() * q.s * 1.2; const x = q.x + Math.cos(a) * d, z = q.z + Math.sin(a) * d; if (Math.max(Math.abs(x), Math.abs(z)) < 146 && Math.hypot(x - K_CAPS[2].x, z - K_CAPS[2].z) > 8) rock(x, z, 1.2 + R() * 1.8); }
  for (let i = 0; i < 25; i++) { const x = (R() - .5) * 290, z = (R() - .5) * 290; if (clear(x, z)) rock(x, z, .7 + R()); }
  // tufts of grass (visual)
  const tuft = new THREE.InstancedMesh(new THREE.ConeGeometry(.5, .6, 5), lam(0xa89a5a), 500); let bi = 0;
  for (let i = 0; i < 1500 && bi < 500; i++) { const x = (R() - .5) * 300, z = (R() - .5) * 300; if (roadD(x, z) < 3 || Math.hypot(x - K_PAN.x, z - K_PAN.z) < 28) continue; dm.position.set(x, hf(x, z) + .2, z); dm.scale.setScalar(.6 + R() * .8); dm.rotation.set(0, R() * 6, 0); dm.updateMatrix(); tuft.setMatrixAt(bi++, dm.matrix); }
  tuft.count = bi; scene.add(tuft);
  // Sparse camelthorn silhouettes continue the Kalahari dunes in streamed spatial cells.
  const farTreeRecords = [];
  for (let i = 0; i < 22000 && farTreeRecords.length < 2200; i++) {
    const x = (R() - .5) * 2800, z = (R() - .5) * 2800;
    if (Math.max(Math.abs(x), Math.abs(z)) < 180 || roadD(x, z) < 5 ||
      Math.hypot(x - K_PAN.x, z - K_PAN.z) < 65 ||
      Math.hypot(x - K_OUT.x, z - K_OUT.z) < 36 ||
      Math.hypot(x - K_DEPOT.x, z - K_DEPOT.z) < 28 || onRunway(x, z, 55)) continue;
    const y = hf(x, z), scale = .7 + R() * .85;
    dm.position.set(x, y + 2.9 * scale, z); dm.scale.setScalar(scale); dm.rotation.set(0, R() * 6, 0); dm.updateMatrix();
    const canopyMatrix = dm.matrix.clone();
    dm.position.set(x, y + 1.35 * scale, z); dm.scale.setScalar(scale); dm.rotation.set(0, 0, 0); dm.updateMatrix();
    farTreeRecords.push({ x, z, matrices: [canopyMatrix, dm.matrix.clone()] });
  }
  addBubbleInstanceBatches(scene, obs, farTreeRecords, [
    { geometry: canG, material: leafM[0] },
    { geometry: trunkG, material: trunkM }
  ], 420);
  // walled outpost with a gate, barracks, water tower and sandbag nests
  const wallM = lam(0xc2a27a), roofM = new THREE.MeshStandardMaterial({ color: 0x9aa3a8, metalness: .6, roughness: .5 }), bag = lam(0xa08a5a);
  const half = 16, seg = 4;
  for (let sd = 0; sd < 4; sd++) for (let i = -half + seg / 2; i < half; i += seg) {
    const gate = sd === 2 && Math.abs(i) < seg; if (gate) continue;
    const x = K_OUT.x + (sd === 0 ? half : sd === 1 ? -half : i), z = K_OUT.z + (sd === 2 ? -half : sd === 3 ? half : i), y = hf(x, z);
    const w = place(new THREE.Mesh(new THREE.BoxGeometry(sd < 2 ? .8 : seg, 2.2, sd < 2 ? seg : .8), wallM), x, y + 1.1, z);
    obs.push({ x, z, r: 2.1, hp: 1, k: 'wall', h: 2.2, ms: [w] });
  }
  [[-7, 6, 12, 6], [7, 8, 8, 6]].forEach(([dx, dz, w, d]) => { const x = K_OUT.x + dx, z = K_OUT.z + dz, y = hf(x, z); const b = place(new THREE.Mesh(new THREE.BoxGeometry(w, 3, d), wallM), x, y + 1.5, z); const r = place(new THREE.Mesh(new THREE.BoxGeometry(w + .6, .2, d + .6), roofM), x, y + 3.1, z); const nC = Math.max(1, Math.round(w / d)); for (let i = 0; i < nC; i++) obs.push({ x: x + (i - (nC - 1) / 2) * w / nC, z, r: Math.max(w / nC, d) * .55, hp: 1, k: 'bld', h: 3.5, ms: i ? [] : [b, r] }); });
  { const x = K_OUT.x + 8, z = K_OUT.z - 6, y = hf(x, z); for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + Math.PI / 4; const leg = new THREE.Mesh(new THREE.CylinderGeometry(.1, .12, 8, 5), roofM); leg.position.set(x + Math.cos(a) * 1.3, y + 4, z + Math.sin(a) * 1.3); scene.add(leg); } const tank = place(new THREE.Mesh(new THREE.CylinderGeometry(2, 2, 2.4, 14), roofM), x, y + 9.2, z); obs.push({ x, z, r: 1.6, hp: 1, k: 'bld', h: 10, ms: [tank] }); }
  for (let i = 0; i < 5; i++) { const a = i / 5 * 6.28, x = K_PAN.x + Math.cos(a) * 20, z = K_PAN.z + Math.sin(a) * 20, y = hf(x, z); const b = place(new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.4, .9, 10, 1, true, 0, Math.PI * 1.3), bag), x, y + .45, z); b.rotation.y = -a + Math.PI * .85; obs.push({ x, z, r: 1.6, hp: 1, k: 'wall', h: .9, ms: [b] }); }
  // Far-road settlements continue the outpost roads without changing camelthorn placement.
  addOuterRoadBuildings(scene, obs, K_ROADS, {
    edge: 1320, seed: 3107, bodyMats: [wallM], roofMats: [roofM],
    keepClear: (x, z) => Math.hypot(x - K_PAN.x, z - K_PAN.z) < 75 ||
      Math.hypot(x - K_OUT.x, z - K_OUT.z) < 45
  });
  // far dunes for flying
  markers(scene, obs);
  return obs;
}

// ─────────────────────────────────────────────────────────────
//  Map: "Drakensberg Pass" (air battles). Towering basalt peaks around a long valley with a river and a
//  mountain village, so you can dive through valleys and use peaks as cover.
// ─────────────────────────────────────────────────────────────
function drakHf(x, z) {
  const valley = Math.abs(z - 60 * Math.sin(x * .004)) / 220;
  const peaks = Math.abs(Math.sin(x * .011 + 1) * Math.cos(z * .013)) * 95 + Math.abs(Math.sin(x * .029 + z * .021)) * 38 + 14 * Math.sin(x * .07) * Math.cos(z * .06);
  return 4 + Math.min(1, valley * valley * 2.4) * peaks + 6 * Math.sin(x * .02 + z * .015);
}
function drakCol(x, z, h) {
  const dx = hf(x + 2, z) - hf(x - 2, z), dz = hf(x, z + 2) - hf(x, z - 2), slope = Math.hypot(dx, dz) / 4;
  let r = .38, g = .5, b = .27;
  const rock = sm(.5, .95, slope); r += (.42 - r) * rock; g += (.38 - g) * rock; b += (.34 - b) * rock;
  const snow = sm(90, 115, h); r += (.95 - r) * snow; g += (.96 - g) * snow; b += (.98 - b) * snow;
  const river = 1 - sm(5, 10, Math.abs(z - 60 * Math.sin(x * .004))); r += (.3 - r) * river; g += (.45 - g) * river; b += (.6 - b) * river;
  return [r, g, b];
}
function drakBuild(scene) {
  scene.add(groundMesh(340, 160, 0, true)); scene.add(groundMesh(3600, 1000, .6, false));
  const obs = [], R = rng(9), dm = new THREE.Object3D();
  const pineGeometry = new THREE.ConeGeometry(2.2, 7, 7), pineMaterial = lam(0x2f4a26);
  const pineRecords = [];
  for (let i = 0; i < 16800 && pineRecords.length < 4200; i++) {
    const x = (R() - .5) * 5000, z = (R() - .5) * 5000, h = hf(x, z);
    if (h > 80 || Math.abs(z - 60 * Math.sin(x * .004)) < 14 || onRunway(x, z, 55)) continue;
    dm.position.set(x, h + 3, z); dm.scale.setScalar(1 + R()); dm.rotation.set(0, 0, 0); dm.updateMatrix();
    pineRecords.push({ x, z, matrices: [dm.matrix.clone()] });
  }
  addBubbleInstanceBatches(scene, obs, pineRecords, [
    { geometry: pineGeometry, material: pineMaterial }
  ], 500);
  // mountain village in the valley
  const white = lam(0xe8e2d0), roof = lam(0x8a4a2a);
  for (let i = 0; i < 10; i++) { const x = -40 + (i % 5) * 14, z = 60 * Math.sin(x * .004) + (i < 5 ? 18 : -18), y = hf(x, z) - .2; const b = new THREE.Mesh(new THREE.BoxGeometry(8, 4, 6), white); b.position.set(x, y + 2, z); scene.add(b); const r = new THREE.Mesh(new THREE.ConeGeometry(6, 3, 4), roof); r.position.set(x, y + 5.5, z); r.rotation.y = Math.PI / 4; scene.add(r); obs.push({ x, z, r: 4, hp: 1, k: 'bld', h: 7, ms: [b, r] }); }
  return obs;
}

// ───────────── original procedural map collection ─────────────
// These are new fictional battlefields with different terrain profiles and scenery.
// They are not copied from War Thunder or from real battle maps.
const VARIANT_SPECS = [
  { id: 'alpine_reservoir', biome: 'alpine_lake', name: 'Alpine Reservoir', shape: 'basin', palette: [0.36, 0.48, 0.37], road: [0.48, 0.44, 0.36], rock: [0.48, 0.49, 0.47], seed: 101 },
  { id: 'black_pine_valley', biome: 'taiga', name: 'Black Pine Valley', shape: 'valley', palette: [0.29, 0.39, 0.27], road: [0.39, 0.34, 0.28], rock: [0.43, 0.43, 0.40], seed: 103 },
  { id: 'red_canyon', biome: 'red_badlands', name: 'Red Canyon', shape: 'canyon', palette: [0.62, 0.39, 0.26], road: [0.72, 0.48, 0.31], rock: [0.53, 0.38, 0.30], seed: 107 },
  { id: 'salt_lake_flats', biome: 'salt_pan', name: 'Salt Lake Flats', shape: 'flat', palette: [0.72, 0.68, 0.56], road: [0.59, 0.50, 0.39], rock: [0.61, 0.59, 0.53], seed: 109, singleSpawn: true },
  { id: 'ironworks_district', biome: 'industrial', name: 'Ironworks District', shape: 'rolling', palette: [0.38, 0.39, 0.34], road: [0.31, 0.31, 0.30], rock: [0.42, 0.42, 0.40], seed: 113, urban: true },
  { id: 'olive_coast', biome: 'mediterranean', name: 'Olive Coast', shape: 'coast', palette: [0.48, 0.51, 0.34], road: [0.54, 0.43, 0.31], rock: [0.47, 0.48, 0.43], seed: 127 },
  { id: 'steppe_crossing', biome: 'steppe', name: 'Steppe Crossing', shape: 'rolling', palette: [0.59, 0.57, 0.35], road: [0.65, 0.48, 0.31], rock: [0.51, 0.48, 0.40], seed: 131, singleSpawn: true },
  { id: 'frozen_river', biome: 'frozen', name: 'Frozen River', shape: 'river', palette: [0.68, 0.75, 0.78], road: [0.43, 0.47, 0.49], rock: [0.48, 0.52, 0.55], seed: 137 },
  { id: 'marshland_causeway', biome: 'wetland', name: 'Marshland Causeway', shape: 'river', palette: [0.34, 0.45, 0.36], road: [0.47, 0.39, 0.29], rock: [0.40, 0.44, 0.40], seed: 139 },
  { id: 'vineyard_hills', biome: 'vineyard', name: 'Vineyard Hills', shape: 'ridge', palette: [0.46, 0.49, 0.31], road: [0.57, 0.43, 0.30], rock: [0.48, 0.46, 0.40], seed: 149 },
  { id: 'granite_basin', biome: 'granite', name: 'Granite Basin', shape: 'basin', palette: [0.47, 0.47, 0.43], road: [0.48, 0.41, 0.34], rock: [0.57, 0.55, 0.51], seed: 151 },
  { id: 'cedar_frontier', biome: 'temperate_forest', name: 'Cedar Frontier', shape: 'forest', palette: [0.31, 0.42, 0.28], road: [0.45, 0.38, 0.29], rock: [0.44, 0.44, 0.41], seed: 157 },
  { id: 'sandstone_pass', biome: 'desert_canyon', name: 'Sandstone Pass', shape: 'canyon', palette: [0.68, 0.49, 0.33], road: [0.75, 0.56, 0.37], rock: [0.56, 0.43, 0.35], seed: 163 },
  { id: 'coastal_port', biome: 'harbor', name: 'Coastal Port', shape: 'coast', palette: [0.40, 0.49, 0.44], road: [0.37, 0.38, 0.36], rock: [0.48, 0.50, 0.48], seed: 167, urban: true },
  { id: 'snowline_pass', biome: 'alpine_snow', name: 'Snowline Pass', shape: 'ridge', palette: [0.72, 0.77, 0.79], road: [0.39, 0.42, 0.45], rock: [0.54, 0.57, 0.59], seed: 173 },
  { id: 'copper_plateau', biome: 'copper_desert', name: 'Copper Plateau', shape: 'plateau', palette: [0.61, 0.43, 0.29], road: [0.69, 0.49, 0.32], rock: [0.53, 0.43, 0.37], seed: 179, singleSpawn: true },
  { id: 'north_sea_skies', biome: 'north_sea', name: 'North Sea Skies', shape: 'coast', palette: [0.39, 0.49, 0.52], road: [0.34, 0.38, 0.40], rock: [0.48, 0.52, 0.54], seed: 181, airOnly: true },
  { id: 'volcanic_ridge', biome: 'volcanic', name: 'Volcanic Ridge', shape: 'ridge', palette: [0.27, 0.28, 0.28], road: [0.40, 0.34, 0.29], rock: [0.38, 0.36, 0.34], seed: 191, airOnly: true },
  { id: 'highland_moor', biome: 'moorland', name: 'Highland Moor', shape: 'valley', palette: [0.38, 0.46, 0.36], road: [0.45, 0.42, 0.35], rock: [0.47, 0.49, 0.46], seed: 193, airOnly: true },
  { id: 'river_delta', biome: 'delta', name: 'River Delta', shape: 'river', palette: [0.34, 0.47, 0.43], road: [0.46, 0.40, 0.32], rock: [0.43, 0.47, 0.45], seed: 197, airOnly: true },
];

function makeVariantMap(spec) {
  const depot = spec.airOnly ? { x: 0, z: 0, r: 0 } : { x: -58, z: 68, r: 8 };
  const spawns = spec.airOnly ? [] : spec.singleSpawn
    ? [{ id: 1, name: 'West line', x: -126, z: 0 }]
    : [{ id: 1, name: 'West line – North', x: -126, z: -24 }, { id: 2, name: 'West line – South', x: -126, z: 24 }];
  const enemySpawns = spec.airOnly ? [] : spawns.map((p) => ({ ...p, name: p.name.replace('West', 'East'), x: 126 }));
  const roadLayouts = {
    alpine_lake: [
      [[-145, 18], [-104, 5], [-70, -22], [-28, -42], [12, -35], [64, -8], [105, 24], [145, 38]],
      [[-104, 5], [-118, 58], [-84, 94], [-32, 112]],
      [[12, -35], [40, -80], [84, -106], [140, -98]]
    ],
    taiga: [
      [[-145, -42], [-106, -18], [-75, 14], [-30, 26], [8, 4], [48, -26], [94, -16], [145, 12]],
      [[-75, 14], [-92, 64], [-50, 106], [12, 132]],
      [[48, -26], [76, -72], [120, -92]]
    ],
    red_badlands: [
      [[-145, 32], [-104, 28], [-72, 0], [-34, -18], [8, -10], [42, 18], [83, 26], [145, 4]],
      [[-72, 0], [-94, -52], [-65, -104]],
      [[42, 18], [58, 70], [102, 104]]
    ],
    salt_pan: [
      [[-145, -10], [-96, -8], [-50, -6], [0, -4], [50, -2], [100, 0], [145, 2]],
      [[-84, 82], [-48, 52], [-12, 30], [20, 30], [68, 52], [116, 88]],
      [[-118, -92], [-66, -64], [-8, -48], [52, -52], [116, -72]]
    ],
    industrial: [
      [[-145, 12], [-110, 12], [-78, 12], [-45, 12], [0, 12], [45, 12], [84, 12], [120, 12], [145, 12]],
      [[-72, -104], [-72, -58], [-38, -22], [0, 12], [42, 48], [92, 48]],
      [[-20, 145], [-20, 98], [10, 62], [45, 48]]
    ],
    mediterranean: [
      [[-145, 38], [-108, 18], [-82, -14], [-38, -34], [8, -24], [44, 4], [82, 18], [145, 12]],
      [[-82, -14], [-98, -70], [-64, -108], [-18, -124]],
      [[44, 4], [62, 52], [100, 78], [145, 72]]
    ],
    steppe: [
      [[-145, -30], [-100, -22], [-56, -12], [-10, -8], [38, 4], [88, 20], [145, 28]],
      [[-92, 82], [-48, 56], [0, 48], [62, 62], [120, 92]],
      [[-105, -100], [-54, -76], [12, -62], [82, -72], [135, -98]]
    ],
    frozen: [
      [[-145, 42], [-104, 20], [-62, -8], [-24, -30], [20, -28], [62, -4], [104, 28], [145, 42]],
      [[-62, -8], [-84, -58], [-50, -102], [0, -126]],
      [[62, -4], [88, 52], [128, 86]]
    ],
    wetland: [
      [[-145, -52], [-100, -34], [-62, -4], [-26, 30], [18, 38], [62, 18], [104, -18], [145, -38]],
      [[-110, 88], [-70, 62], [-26, 30], [18, -8], [68, -40], [124, -72]],
      [[-54, -145], [-38, -96], [-26, -48], [-26, 30]]
    ],
    vineyard: [
      [[-145, 22], [-108, 14], [-70, 2], [-30, -12], [8, -10], [50, 6], [94, 26], [145, 30]],
      [[-90, -110], [-60, -76], [-30, -44], [8, -10]],
      [[50, 6], [66, 54], [100, 92], [138, 118]]
    ],
    granite: [
      [[-145, -18], [-110, -4], [-76, 26], [-34, 42], [8, 18], [42, -18], [88, -34], [145, -18]],
      [[-76, 26], [-94, 78], [-60, 122]],
      [[42, -18], [68, -74], [112, -108]]
    ],
    temperate_forest: [
      [[-145, 8], [-108, 42], [-70, 48], [-32, 22], [8, -18], [52, -34], [98, -12], [145, 22]],
      [[-70, 48], [-88, 96], [-42, 128]],
      [[52, -34], [76, -84], [126, -112]]
    ],
    desert_canyon: [
      [[-145, -18], [-106, -16], [-70, 4], [-34, 38], [8, 40], [48, 10], [88, -16], [145, -14]],
      [[-70, 4], [-92, -48], [-62, -98]],
      [[48, 10], [76, 62], [120, 96]]
    ],
    harbor: [
      [[-145, 28], [-110, 28], [-75, 28], [-38, 28], [0, 28], [42, 28], [86, 28], [145, 28]],
      [[-64, -116], [-64, -62], [-28, -18], [0, 28]],
      [[42, 28], [74, 0], [110, -34], [145, -56]]
    ],
    alpine_snow: [
      [[-145, -24], [-108, -42], [-72, -20], [-34, 18], [10, 38], [52, 22], [94, -16], [145, -30]],
      [[-72, -20], [-92, -76], [-54, -122]],
      [[52, 22], [84, 74], [126, 112]]
    ],
    copper_desert: [
      [[-145, 4], [-108, -18], [-70, -34], [-28, -20], [12, 12], [58, 34], [104, 22], [145, 0]],
      [[-70, -34], [-90, -88], [-54, -124]],
      [[58, 34], [82, 82], [126, 104]]
    ],
    north_sea: [
      [[-145, -18], [-104, -24], [-62, -30], [-20, -20], [24, 0], [70, 18], [112, 20], [145, 10]],
      [[-80, 100], [-52, 62], [-20, -20], [0, -88]],
      [[70, 18], [96, 64], [135, 94]]
    ],
    volcanic: [
      [[-145, 42], [-104, 12], [-66, -18], [-24, -38], [20, -20], [64, 14], [106, 34], [145, 28]],
      [[-66, -18], [-88, -70], [-58, -114]],
      [[64, 14], [88, 66], [124, 112]]
    ],
    moorland: [
      [[-145, -32], [-106, -2], [-66, 26], [-22, 36], [22, 12], [64, -22], [108, -34], [145, -14]],
      [[-66, 26], [-88, 76], [-54, 118]],
      [[22, 12], [44, 62], [92, 98], [136, 92]]
    ],
    delta: [
      [[-145, -46], [-106, -18], [-70, 18], [-28, 44], [12, 28], [48, -8], [88, -34], [145, -40]],
      [[-108, 102], [-64, 72], [-24, 44], [18, 10], [60, -24], [104, -70]],
      [[-24, 44], [-40, -2], [-22, -54], [8, -102]]
    ]
  };
  const roads = extendRoadNetwork(roadLayouts[spec.biome] || [
    [[-145, -24], [-100, -12], [-55, 8], [0, 22], [55, 8], [100, -12], [145, -24]],
    [[-88, 88], [-48, 62], [0, 22], [52, 50], [104, 82]],
    [[-92, -106], [-46, -70], [0, -40], [66, -68], [124, -100]]
  ], spec.airOnly ? 1788 : 1340);
  const caps = spec.airOnly ? [] : [
    { id: 'A', name: 'West objective', x: -48, z: -42, r: 13 },
    { id: 'B', name: 'Central objective', x: 0, z: 0, r: 15 },
    { id: 'C', name: 'East objective', x: 48, z: 42, r: 13 },
  ];
  const seed = spec.seed, depot0 = depot;
  const rawHeight = (x, z) => {
    const wave = 1.5 * Math.sin(x * .043 + seed) * Math.cos(z * .037 - seed * .3) + .7 * Math.sin((x + z) * .11);
    const ridge = 13 * Math.exp(-((x - 22 * Math.sin(z * .018 + seed)) ** 2) / (2 * 22 * 22));
    const basin = -6 * Math.exp(-(x * x + z * z) / (2 * 48 * 48));
    let h = wave;
    switch (spec.shape) {
      case 'ridge': h += ridge + 4 * Math.sin(z * .035 + seed); break;
      case 'valley': h += 15 * Math.exp(-(x * x) / (2 * 38 * 38)) - 5 * Math.exp(-(x * x) / (2 * 13 * 13)) + 5 * Math.sin(z * .026); break;
      case 'canyon': h += 18 * Math.exp(-((Math.abs(x) - 58) ** 2) / (2 * 19 * 19)) - 9 * Math.exp(-(x * x) / (2 * 24 * 24)) + 2 * Math.sin(z * .04); break;
      case 'basin': h += 12 * Math.exp(-(x * x + z * z) / (2 * 70 * 70)) + basin; break;
      case 'plateau': h += 12 * (1 - sm(22, 58, Math.hypot(x - 18, z + 10))) + 3 * Math.sin(z * .03); break;
      case 'river': h += 6 * Math.sin(x * .025 + seed) - 5 * (1 - sm(7, 22, Math.abs(x - 24 * Math.sin(z * .018)))); break;
      case 'coast': h += 5 * Math.sin(z * .025 + seed) + 9 * Math.exp(-((x + 44) ** 2) / (2 * 32 * 32)); break;
      case 'forest': h += 7 * Math.sin(x * .04) * Math.cos(z * .025) + 8 * Math.exp(-(x * x + z * z) / (2 * 80 * 80)); break;
      default: h += 4 * Math.sin(x * .026 + seed) * Math.cos(z * .03); break;
    }
    if (spec.biome === 'salt_pan') {
      h = h * .22 + 1.2 * Math.sin(x * .018 + seed) * Math.sin(z * .021 - seed);
    } else if (spec.biome === 'volcanic') {
      const crater = Math.hypot(x - 26, z + 18);
      h += 24 * Math.exp(-(crater * crater) / (2 * 32 * 32));
      h -= 9 * Math.exp(-((crater - 15) ** 2) / (2 * 5 * 5));
      h += 2.5 * Math.sin(Math.hypot(x + 62, z - 48) * .12);
    } else if (spec.biome === 'alpine_lake') {
      h += 9 * Math.exp(-((x + 72) ** 2) / (2 * 30 * 30));
      h -= 7 * Math.exp(-((x * x) / (2 * 44 * 44) + ((z + 108) ** 2) / (2 * 23 * 23)));
    } else if (spec.biome === 'delta') {
      const c1 = 22 * Math.sin(z * .018), c2 = -52 + 13 * Math.sin(z * .023 + 1.4), c3 = 73 + 10 * Math.sin(z * .02 + 2.1);
      h -= 4.5 * Math.exp(-((x - c1) ** 2) / (2 * 8 * 8));
      h -= 3.2 * Math.exp(-((x - c2) ** 2) / (2 * 6 * 6));
      h -= 3.0 * Math.exp(-((x - c3) ** 2) / (2 * 7 * 7));
    } else if (spec.biome === 'wetland') {
      const channel = 28 * Math.sin(z * .02 + .7);
      h -= 4.2 * Math.exp(-((x - channel) ** 2) / (2 * 13 * 13));
      h += 1.4 * Math.sin(x * .075 + seed) * Math.cos(z * .065);
    } else if (spec.biome === 'vineyard') {
      h += 3.5 * Math.sin((x + z * .38) * .12) * sm(25, 80, Math.abs(x));
    } else if (spec.biome === 'moorland') {
      h += 2.5 * Math.sin(x * .08 + seed) * Math.cos(z * .065);
      h -= 2.2 * Math.exp(-((x - 35 * Math.sin(z * .025)) ** 2) / (2 * 15 * 15));
    } else if (spec.biome === 'red_badlands' || spec.biome === 'desert_canyon') {
      h += 5 * Math.exp(-((Math.abs(x) - 95) ** 2) / (2 * 15 * 15));
      h += 2 * Math.sin(z * .055 + seed) * sm(35, 90, Math.abs(x));
    } else if (spec.biome === 'harbor' || spec.biome === 'north_sea' || spec.biome === 'mediterranean') {
      h -= 5 * sm(76, 122, -z + 7 * Math.sin(x * .025 + seed));
    }
    // Keep the two team lanes and central depot level enough for vehicles to deploy cleanly.
    for (const p of [...spawns, ...enemySpawns]) h = flatten(h, x, z, p.x, p.z, 8, 22, wave * .15);
    if (!spec.airOnly) h = flatten(h, x, z, depot0.x, depot0.z, 10, 24, 0);
    return h;
  };
  const hfMapBase = (x, z) => {
    let h = rawHeight(x, z);
    const far = sm(150, 260, Math.max(Math.abs(x), Math.abs(z)));
    h = spec.airOnly ? h * (1 - far) + (12 + 24 * Math.sin(x * .006 + seed) * Math.cos(z * .006)) * far
      : h * (1 - far) + (5 + 9 * Math.sin(x * .012 + seed) * Math.cos(z * .01)) * far;
    if (['mediterranean', 'harbor', 'north_sea'].includes(spec.biome)) {
      const sea = sm(82, 120, -z + 7 * Math.sin(x * .025 + seed));
      h = h * (1 - sea) - 2.8 * sea;
    }
    return h;
  };
  const bridgeDeckY = spec.id === 'frozen_river' ? hfMapBase(0, 0) + 1 : null;
  const hfMap = (x, z) => {
    let h = hfMapBase(x, z);
    if (bridgeDeckY !== null) {
      const alongBridge = 1 - sm(17, 47, Math.abs(x));
      const acrossBridge = 1 - sm(4.5, 9, Math.abs(z));
      const blend = alongBridge * acrossBridge;
      h += (bridgeDeckY - h) * blend;
    }
    return h;
  };
  const saltPools = [];
  if (spec.biome === 'salt_pan') {
    const poolRng = rng((seed ^ 0x5a17c3) >>> 0);
    for (let i = 0; i < 14; i++) saltPools.push({
      x: -112 + (i % 5) * 48 + (poolRng() - .5) * 10,
      z: -112 + Math.floor(i / 5) * 66 + (poolRng() - .5) * 12,
      radius: 5 + poolRng() * 5
    });
  }
  const isWaterAt = (x, z, margin = 0) => {
    if (spec.shape === 'river' || spec.biome === 'wetland' || spec.biome === 'delta') {
      const main = Math.abs(x - 24 * Math.sin(z * .018));
      let distance = main;
      if (spec.biome === 'delta') distance = Math.min(main,
        Math.abs(x - (-52 + 13 * Math.sin(z * .023 + 1.4))),
        Math.abs(x - (73 + 10 * Math.sin(z * .02 + 2.1))));
      else if (spec.biome === 'wetland') distance = Math.min(main, Math.abs(x - (28 * Math.sin(z * .02 + .7))));
      if (distance < 13 + margin) return true;
    }
    if (spec.biome === 'alpine_lake' && Math.hypot(x / 1.55, (z + 108) / .72) < 34 + margin / 1.2) return true;
    if (['mediterranean', 'harbor', 'north_sea'].includes(spec.biome) &&
      sm(82, 120, -z + 7 * Math.sin(x * .025 + seed)) > .25) return true;
    if (saltPools.some((pool) => Math.hypot(x - pool.x, z - pool.z) < pool.radius + 3 + margin)) return true;
    return false;
  };
  const col = (x, z, h) => {
    const n = (Math.sin(x * .21 + seed) * Math.cos(z * .18 - seed) + 1) * .5;
    let [r, g, b] = spec.palette;
    r += (n - .5) * .065; g += (n - .5) * .075; b += (n - .5) * .065;
    const slope = Math.hypot(hfMap(x + 1, z) - hfMap(x - 1, z), hfMap(x, z + 1) - hfMap(x, z - 1)) * .5;
    const rockMix = sm(.55, 2.8, slope);
    [r, g, b] = [r + (spec.rock[0] - r) * rockMix, g + (spec.rock[1] - g) * rockMix, b + (spec.rock[2] - b) * rockMix];
    const rd = roads.reduce((d, path) => Math.min(d, ...path.slice(1).map((p, i) => segD(x, z, path[i], p))), 1e9);
    const roadMix = 1 - sm(2, 5.5, rd);
    [r, g, b] = [r + (spec.road[0] - r) * roadMix, g + (spec.road[1] - g) * roadMix, b + (spec.road[2] - b) * roadMix];

    if (spec.biome === 'salt_pan') {
      const crust = .12 + .12 * Math.sin(x * .18 + seed) * Math.sin(z * .16);
      const salt = .78 + crust;
      r += (salt - r) * .78; g += (salt * .99 - g) * .78; b += (salt * .92 - b) * .78;
      const pool = 1 - sm(5, 13, Math.abs(Math.sin(x * .022 + seed) * 24 + z * .18));
      r += (.42 - r) * pool * .62; g += (.55 - g) * pool * .62; b += (.58 - b) * pool * .62;
    } else if (spec.biome === 'red_badlands' || spec.biome === 'desert_canyon' || spec.biome === 'copper_desert') {
      const strata = .5 + .5 * Math.sin(h * .82 + x * .035 + seed);
      const layer = sm(.28, .9, strata) * .45;
      r += (.75 - r) * layer; g += (.32 - g) * layer; b += (.19 - b) * layer;
    } else if (spec.biome === 'industrial') {
      const concrete = .5 + .5 * Math.sin(x * .18 + seed) * Math.cos(z * .16);
      r += (.32 - r) * concrete * .28; g += (.34 - g) * concrete * .28; b += (.34 - b) * concrete * .28;
    } else if (spec.biome === 'steppe') {
      const grassBands = .5 + .5 * Math.sin(x * .07 + z * .035 + seed);
      r += (.72 - r) * grassBands * .2; g += (.66 - g) * grassBands * .18; b += (.37 - b) * grassBands * .12;
    } else if (spec.biome === 'wetland' || spec.biome === 'delta' || spec.biome === 'moorland') {
      const damp = .5 + .5 * Math.sin(x * .08 + seed) * Math.cos(z * .06);
      r += (.22 - r) * damp * .28; g += (.36 - g) * damp * .3; b += (.31 - b) * damp * .28;
    } else if (spec.biome === 'vineyard') {
      const rows = 1 - sm(.8, 2.1, Math.abs(((x + z * .34 + 180) % 12) - 6));
      r += (.25 - r) * rows * .35; g += (.34 - g) * rows * .42; b += (.19 - b) * rows * .3;
    } else if (spec.biome === 'volcanic') {
      const ash = .5 + .5 * Math.sin(x * .06 + seed) * Math.cos(z * .08);
      r += (.18 - r) * .48; g += (.19 - g) * .5; b += (.20 - b) * .5;
      const fissure = 1 - sm(1.2, 4.2, Math.abs(Math.sin(x * .035 + z * .021) * 12));
      r += (.62 - r) * fissure * .5; g += (.22 - g) * fissure * .34; b += (.08 - b) * fissure * .25;
      r += (ash - .5) * .035; g += (ash - .5) * .035;
    } else if (spec.biome === 'granite') {
      const grain = .5 + .5 * Math.sin(x * .19 + seed) * Math.sin(z * .22);
      r += (.62 - r) * grain * .22; g += (.62 - g) * grain * .22; b += (.59 - b) * grain * .2;
    }

    if (spec.shape === 'river' || spec.biome === 'wetland' || spec.biome === 'delta') {
      const mainChannel = Math.abs(x - 24 * Math.sin(z * .018));
      let dWater = mainChannel;
      if (spec.biome === 'delta') {
        dWater = Math.min(mainChannel, Math.abs(x - (-52 + 13 * Math.sin(z * .023 + 1.4))), Math.abs(x - (73 + 10 * Math.sin(z * .02 + 2.1))));
      } else if (spec.biome === 'wetland') dWater = Math.min(mainChannel, Math.abs(x - (28 * Math.sin(z * .02 + .7))));
      const waterEdge = 1 - sm(spec.biome === 'delta' ? 5 : 4, spec.biome === 'delta' ? 12 : 10, dWater);
      const water = spec.biome === 'frozen' ? [.72, .84, .9] : spec.biome === 'wetland' ? [.19, .34, .29] : spec.biome === 'delta' ? [.22, .48, .48] : [.26, .42, .56];
      [r, g, b] = [r + (water[0] - r) * waterEdge, g + (water[1] - g) * waterEdge, b + (water[2] - b) * waterEdge];
    }
    if (spec.biome === 'alpine_lake') {
      const lake = 1 - sm(30, 44, Math.hypot(x, z + 108));
      [r, g, b] = [r + (.18 - r) * lake, g + (.48 - g) * lake, b + (.58 - b) * lake];
    }
    if (['mediterranean', 'harbor', 'north_sea'].includes(spec.biome)) {
      const sea = sm(82, 120, -z + 7 * Math.sin(x * .025 + seed));
      const seaColor = spec.biome === 'north_sea' ? [.18, .34, .43] : spec.biome === 'harbor' ? [.12, .31, .39] : [.19, .42, .48];
      [r, g, b] = [r + (seaColor[0] - r) * sea, g + (seaColor[1] - g) * sea, b + (seaColor[2] - b) * sea];
    }
    if (spec.biome === 'frozen' || spec.biome === 'alpine_snow') {
      const snow = sm(-3, 22, h) * .72;
      [r, g, b] = [r + (.91 - r) * snow, g + (.95 - g) * snow, b + (.99 - b) * snow];
    }
    return [r, g, b];
  };
  const build = (scene) => {
    scene.add(groundMesh(340, 150, 0, true));
    scene.add(groundMesh(spec.airOnly ? 3600 : 2800, spec.airOnly ? 1000 : 900, .6, false));
    const obs = [], R = rng(seed), dm = new THREE.Object3D();
    const treeKind = ['taiga', 'temperate_forest', 'alpine_snow', 'alpine_lake'].includes(spec.biome) ? 'pine'
      : spec.biome === 'mediterranean' ? 'olive'
      : spec.biome === 'steppe' || spec.biome === 'salt_pan' || spec.biome === 'copper_desert' ? 'scrub'
      : spec.biome === 'wetland' || spec.biome === 'delta' ? 'wetland'
      : spec.biome === 'vineyard' ? 'vine'
      : 'drywood';
    const treeMat = lam(treeKind === 'pine' ? 0x24452f : treeKind === 'olive' ? 0x697044 : treeKind === 'wetland' ? 0x456c4e : treeKind === 'scrub' ? 0x777044 : 0x53663b);
    const trunkMat = lam(treeKind === 'pine' ? 0x584a38 : treeKind === 'wetland' ? 0x594b36 : 0x6a4b2e);
    const treeGeo = treeKind === 'pine' ? new THREE.ConeGeometry(1.8, 7.2, 7)
      : treeKind === 'olive' ? new THREE.SphereGeometry(2.2, 9, 7)
      : treeKind === 'wetland' ? new THREE.SphereGeometry(1.55, 8, 6)
      : treeKind === 'scrub' ? new THREE.SphereGeometry(1.15, 7, 5)
      : treeKind === 'vine' ? new THREE.SphereGeometry(1.35, 8, 6)
      : new THREE.CylinderGeometry(2.6, 2.9, .9, 9);
    const trunkGeo = new THREE.CylinderGeometry(.12, .22, treeKind === 'pine' ? 2.1 : 1.7, 6);
    const leaf = new THREE.MeshStandardMaterial({ color: treeKind === 'pine' ? 0x315b3d : treeKind === 'olive' ? 0x7f8a48 : treeKind === 'wetland' ? 0x507c55 : treeKind === 'scrub' ? 0x88814b : treeKind === 'vine' ? 0x526f36 : 0x6b7835 });
    const airTreeCount = treeKind === 'pine' ? 2200 : treeKind === 'scrub' ? 700 : treeKind === 'wetland' ? 1350 : 1650;
    const groundTreeCount = treeKind === 'pine' ? (spec.biome === 'taiga' ? 188 : 135)
      : treeKind === 'olive' ? 82 : treeKind === 'wetland' ? 62
      : treeKind === 'scrub' ? (spec.biome === 'salt_pan' ? 12 : 46)
      : treeKind === 'vine' ? 26 : 118;
    const crownHeight = treeKind === 'pine' ? 3.75 : treeKind === 'olive' ? 2.7 : treeKind === 'wetland' ? 2.6 : treeKind === 'scrub' ? 1.1 : treeKind === 'vine' ? 1.7 : 2.25;
    if (spec.airOnly) {
      // Air maps use spatially streamed instanced cells, with per-tree animation references retained.
      const airForestRecords = [];
      for (let i = 0; i < airTreeCount * 9 && airForestRecords.length < airTreeCount; i++) {
        const x = (R() - .5) * 5000, z = (R() - .5) * 5000;
        if (roadD(x, z) < 4 || onRunway(x, z, 55) || isWaterAt(x, z, 8)) continue;
        const y = hf(x, z), sca = .75 + R() * 1.1;
        const crownY = treeKind === 'drywood' ? 2.05 * sca : crownHeight * sca;
        const yaw = R() * 6;
        dm.position.set(x, y + crownY, z);
        dm.scale.set(sca, treeKind === 'pine' ? sca : 1, sca);
        dm.rotation.set(0, yaw, 0); dm.updateMatrix();
        const crownMatrix = dm.matrix.clone();
        dm.position.set(x, y + .8 * sca, z);
        dm.scale.set(sca, sca, sca); dm.rotation.set(0, 0, 0); dm.updateMatrix();
        const trunkMatrix = dm.matrix.clone();
        const crownRadius = treeKind === 'pine' ? 1.8 : treeKind === 'olive' ? 2.2
          : treeKind === 'wetland' ? 1.55 : treeKind === 'scrub' ? 1.15
          : treeKind === 'vine' ? 1.35 : 2.9;
        const crownHalfHeight = treeKind === 'pine' ? 3.6 * sca : treeKind === 'olive' ? 2.2
          : treeKind === 'wetland' ? 1.55 : treeKind === 'scrub' ? 1.15
          : treeKind === 'vine' ? 1.35 : .45;
        const obstacle = {
          x, z, r: crownRadius * sca, h: crownY + crownHalfHeight, hp: 1, k: 'tree'
        };
        obs.push(obstacle);
        airForestRecords.push({
          x, z,
          matrices: [crownMatrix, trunkMatrix],
          obstacle,
          partData: [
            { pivotY: crownY, scale: [sca, treeKind === 'pine' ? sca : 1, sca], yaw },
            { pivotY: .8 * sca, scale: [sca, sca, sca], yaw: 0 }
          ]
        });
      }
      addBubbleInstanceBatches(scene, obs, airForestRecords, [
        { geometry: treeGeo, material: treeMat },
        { geometry: trunkGeo, material: trunkMat }
      ], 450);
    } else {
      // Fill the whole playable tank map with the same biome population baseline
      // used by the aircraft field. Keep the central destructible tree count, then
      // distribute the remaining population in the outer ring up to the map edge.
      const farCount = Math.min(2600, Math.round(Math.max(0, airTreeCount - groundTreeCount) * Math.pow((spec.airOnly ? 1800 : 1400) / 650, 2)));
      const farForestRecords = [];
      const farR = rng((seed ^ 0x71c3ab) >>> 0);
      const treeExtent = spec.airOnly ? 1800 : 1400;
      for (let i = 0; i < farCount * 24 && farForestRecords.length < farCount; i++) {
        const x = (farR() - .5) * treeExtent * 2, z = (farR() - .5) * treeExtent * 2;
        if (Math.max(Math.abs(x), Math.abs(z)) < 230 || roadD(x, z) < 5 ||
          onRunway(x, z, 65) || isWaterAt(x, z, 10)) continue;
        const y = hf(x, z), sca = .72 + farR() * 1.05;
        const crownY = treeKind === 'drywood' ? 2.05 * sca : crownHeight * sca;
        const yaw = farR() * 6;
        dm.position.set(x, y + crownY, z);
        dm.scale.set(sca, treeKind === 'pine' ? sca : 1, sca);
        dm.rotation.set(0, yaw, 0); dm.updateMatrix();
        const crownMatrix = dm.matrix.clone();
        dm.position.set(x, y + .8 * sca, z);
        dm.scale.set(sca, sca, sca); dm.rotation.set(0, 0, 0); dm.updateMatrix();
        const trunkMatrix = dm.matrix.clone();
        const crownRadius = treeKind === 'pine' ? 1.8 : treeKind === 'olive' ? 2.2
          : treeKind === 'wetland' ? 1.55 : treeKind === 'scrub' ? 1.15
          : treeKind === 'vine' ? 1.35 : 2.9;
        const crownHalfHeight = treeKind === 'pine' ? 3.6 * sca : treeKind === 'olive' ? 2.2
          : treeKind === 'wetland' ? 1.55 : treeKind === 'scrub' ? 1.15
          : treeKind === 'vine' ? 1.35 : .45;
        const obstacle = {
          x, z, r: crownRadius * sca, h: crownY + crownHalfHeight, hp: 1, k: 'tree'
        };
        obs.push(obstacle);
        farForestRecords.push({
          x, z,
          matrices: [crownMatrix, trunkMatrix],
          obstacle,
          partData: [
            { pivotY: crownY, scale: [sca, treeKind === 'pine' ? sca : 1, sca], yaw },
            { pivotY: .8 * sca, scale: [sca, sca, sca], yaw: 0 }
          ]
        });
      }
      addBubbleInstanceBatches(scene, obs, farForestRecords, [
        { geometry: treeGeo, material: treeMat },
        { geometry: trunkGeo, material: trunkMat }
      ], 450);
      // Ground maps use destructible trees with a biome-matched silhouette.
      const batchGroundTrees = useInstancedGroundTrees();
      const groundTreeRecords = [];
      const treeTransform = batchGroundTrees ? new THREE.Object3D() : null;
      let ti = 0;
      for (let i = 0; i < groundTreeCount * 14 && ti < groundTreeCount; i++) {
        const x = (R() - .5) * 290, z = (R() - .5) * 290;
        if (roadD(x, z) < 4 || [...spawns, ...enemySpawns].some((p) => Math.hypot(x - p.x, z - p.z) < 16) ||
          Math.hypot(x - depot0.x, z - depot0.z) < 18 || onRunway(x, z, 55) || isWaterAt(x, z, 8)) continue;
        const y = hf(x, z), crownScale = .78 + R() * .55;
        const trunkYaw = R() * 6, crownYaw = R() * 6;
        const obstacle = { x, z, r: .88 * crownScale, hp: 1, k: 'tree', h: crownHeight + 1.5 };
        const crownOffset = treeKind === 'drywood' ? 1.90 : crownHeight;
        const trunkOffset = treeKind === 'pine' ? 1.05 : .85;
        const crownScaleVector = [
          crownScale * (treeKind === 'olive' ? 1.15 : 1),
          treeKind === 'drywood' ? .56 : 1,
          crownScale * (treeKind === 'olive' ? 1.1 : 1)
        ];
        if (batchGroundTrees) {
          groundTreeRecords.push(makeDynamicTreeInstanceRecord(treeTransform, obstacle, y, {
            crownOffset, crownScale: crownScaleVector, crownYaw,
            trunkOffset, trunkYaw, crownPivotY: 3.3, trunkPivotY: .8
          }));
          obs.push(obstacle);
        } else {
          const trunk = new THREE.Mesh(trunkGeo, trunkMat), crown = new THREE.Mesh(treeGeo, leaf);
          trunk.position.set(x, y + trunkOffset, z);
          crown.position.set(x, y + crownOffset, z);
          crown.scale.set(crownScaleVector[0], crownScaleVector[1], crownScaleVector[2]);
          trunk.rotation.y = trunkYaw; crown.rotation.y = crownYaw;
          trunk.castShadow = crown.castShadow = true;
          trunk.receiveShadow = crown.receiveShadow = true;
          scene.add(trunk, crown);
          obs.push({ ...obstacle, ms: [trunk, crown] });
        }
        ti++;
      }
      if (batchGroundTrees && groundTreeRecords.length) {
        addBubbleInstanceBatches(scene, obs, groundTreeRecords, [
          { geometry: treeGeo, material: leaf, castShadow: true, receiveShadow: true },
          { geometry: trunkGeo, material: trunkMat, castShadow: true, receiveShadow: true }
        ], 450);
      }
    }
    const rockGeo = spec.biome === 'volcanic' ? new THREE.ConeGeometry(1.5, 2.8, 6)
      : spec.biome === 'salt_pan' ? new THREE.OctahedronGeometry(1.1)
      : spec.biome === 'granite' ? new THREE.BoxGeometry(2.2, 1.8, 2.0)
      : new THREE.DodecahedronGeometry(1.4);
    const rockMat = lam(spec.biome === 'volcanic' ? 0x292a2b : spec.biome === 'salt_pan' ? 0xbab7a9 : spec.biome === 'red_badlands' || spec.biome === 'desert_canyon' ? 0x9a5940 : spec.rockColor || 0x858078);
    const rockCount = spec.biome === 'salt_pan' ? 10 : spec.biome === 'volcanic' ? 52 : spec.biome === 'granite' ? 58 : spec.biome === 'red_badlands' || spec.biome === 'desert_canyon' ? 44 : 30;
    for (let i = 0; i < rockCount; i++) {
      const x = (R() - .5) * 280, z = (R() - .5) * 280;
      if (roadD(x, z) < 5 || [...spawns, ...enemySpawns].some((p) => Math.hypot(x - p.x, z - p.z) < 14)) continue;
      const size = .8 + R() * (spec.biome === 'granite' ? 2.4 : 1.8), rock = new THREE.Mesh(rockGeo, rockMat);
      rock.position.set(x, hf(x, z) + size * .48, z); rock.scale.set(size, size * (.65 + R() * .58), size * (.7 + R() * .6)); rock.rotation.set(R() * .4, R() * 6, R() * .4); rock.castShadow = true; rock.receiveShadow = true; scene.add(rock);
      obs.push({ x, z, r: 1.25 * size, hp: 1, k: 'rock', h: 1.8 * size, ms: [rock] });
    }
    const wallColor = spec.biome === 'industrial' ? 0x777d80 : spec.biome === 'harbor' ? 0xb5ad9c
      : spec.biome === 'mediterranean' ? 0xd5c6a4 : spec.biome === 'taiga' || spec.biome === 'temperate_forest' ? 0x857765
      : spec.biome === 'salt_pan' ? 0xc7c1b2 : 0x9b8b75;
    const wallMat = lam(wallColor);
    const roofMat = lam(spec.biome === 'vineyard' || spec.biome === 'mediterranean' ? 0x8b5d43 : spec.biome === 'salt_pan' ? 0xb9b5a7 : 0x41464a);
    const siteSets = {
      industrial: [[-58, -50], [55, -48], [58, 66], [-55, 72], [-12, -82], [30, -78]],
      harbor: [[-58, -50], [55, -48], [58, 66], [-55, 72], [0, -90]],
      mediterranean: [[-58, -50], [55, -48], [-55, 72]],
      vineyard: [[-58, -50], [58, 66]],
      taiga: [[-58, -50], [58, 66]],
      temperate_forest: [[-58, -50], [58, 66]],
      steppe: [[-58, -50], [58, 66]],
      wetland: [[-58, -50], [58, 66]],
      delta: [[-58, -50], [58, 66]],
      alpine_lake: [[-58, -50], [58, 66]],
      alpine_snow: [[-58, -50], [58, 66]],
      frozen: [[-58, -50]],
      moorland: [[-58, -50], [58, 66]],
      granite: [[-58, -50], [58, 66]],
      red_badlands: [[-58, -50]],
      desert_canyon: [[-58, -50]],
      copper_desert: [[-58, -50]],
      salt_pan: [[-58, -50]],
      volcanic: []
    };
    const sites = spec.airOnly ? [] : (siteSets[spec.biome] || [[-58, -50], [58, 66]]);
    sites.forEach(([x, z], i) => {
      const w = spec.biome === 'industrial' || spec.biome === 'harbor' ? 10 + (i % 2) * 5 : 7 + (i % 2) * 3;
      const d = spec.biome === 'industrial' || spec.biome === 'harbor' ? 9 + (i % 3) * 2 : 6 + (i % 3);
      const h = spec.biome === 'industrial' || spec.biome === 'harbor' ? 5 + (i % 2) * 2 : 3 + (i % 2) * 1.4;
      const y = hf(x, z), group = new THREE.Group();
      group.position.set(x, y, z); group.rotation.y = (i % 2) * .4; scene.add(group);
      const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMat);
      body.position.y = h / 2; body.castShadow = body.receiveShadow = true; group.add(body);
      const roofGeo = ['industrial', 'harbor'].includes(spec.biome) ? new THREE.BoxGeometry(w + .5, .45, d + .5)
        : new THREE.ConeGeometry(Math.max(w, d) * .72, 2.0, 4);
      const roof = new THREE.Mesh(roofGeo, roofMat);
      roof.position.y = h + (roofGeo.type === 'ConeGeometry' ? .75 : .2);
      if (roofGeo.type === 'ConeGeometry') roof.rotation.y = Math.PI / 4;
      roof.castShadow = true; group.add(roof);
      obs.push({ x, z, r: Math.max(w, d) * .58, hp: 1, k: 'bld', h: h + 1, ms: [body, roof] });
    });
    // Frozen River's terrain height field makes the bridge deck traversable.
    // Other river maps retain their original blocking bridge behavior.
    if (spec.shape === 'river') {
      const bridgeBaseY = spec.id === 'frozen_river' ? hfMapBase(0, 0) : hf(0, 0);
      const bridge = new THREE.Mesh(new THREE.BoxGeometry(34, .8, 9), lam(0x777b7b)); bridge.position.set(0, bridgeBaseY + (spec.id === 'frozen_river' ? .61 : .6), 0); bridge.castShadow = bridge.receiveShadow = true; scene.add(bridge);
      if (spec.id !== 'frozen_river') obs.push({ x: 0, z: 0, r: 8, hp: 1, k: 'wall', h: 1.1, ms: [bridge] });
      const water = new THREE.Mesh(new THREE.PlaneGeometry(18, 300), new THREE.MeshStandardMaterial({ color: 0x31586b, roughness: .35, metalness: .08, transparent: true, opacity: .72 }));
      water.rotation.x = -Math.PI / 2; water.position.set(24, -2.7, 0); scene.add(water);
    }
    if (spec.urban) {
      for (let i = 0; i < 5; i++) {
        const x = -30 + i * 15, z = i % 2 ? 18 : -18, y = hf(x, z), h = 7 + (i % 3) * 2;
        const block = new THREE.Mesh(new THREE.BoxGeometry(10, h, 9), wallMat); block.position.set(x, y + h / 2, z); block.castShadow = block.receiveShadow = true; scene.add(block);
        obs.push({ x, z, r: 6.5, hp: 1, k: 'bld', h: h + 1, ms: [block] });
      }
    }
    // Biome landmarks are deliberately different per map; these are decorative scenery,
    // not real-world tactical replicas. Props stay near the map edges and away from spawn lanes.
    const placeDecor = (mesh, x, z, yOffset = 0) => {
      mesh.position.set(x, hf(x, z) + yOffset, z);
      mesh.castShadow = true; mesh.receiveShadow = true; scene.add(mesh); return mesh;
    };
    const boxDecor = (x, z, w, h, d, color, rot = 0) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), lam(color));
      placeDecor(m, x, z, h / 2); m.rotation.y = rot; return m;
    };
    const poleDecor = (x, z, radius, height, color, sides = 8) => {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(radius * .8, radius, height, sides), lam(color));
      placeDecor(m, x, z, height / 2); return m;
    };

    if (spec.biome === 'alpine_lake') {
      const lake = new THREE.Mesh(new THREE.CircleGeometry(34, 48), new THREE.MeshStandardMaterial({ color: 0x2f8194, roughness: .22, metalness: .12, transparent: true, opacity: .88 }));
      lake.rotation.x = -Math.PI / 2; lake.scale.set(1.55, .72, 1); lake.position.set(0, hf(0, -108) + .18, -108); scene.add(lake);
      for (const [x, z, s] of [[-105, -110, 1.4], [96, -104, 1.7], [82, 92, 1.3], [-94, 92, 1.1]]) {
        const cliff = new THREE.Mesh(new THREE.ConeGeometry(12 * s, 28 * s, 5), lam(0x6b7774));
        placeDecor(cliff, x, z, 12 * s); cliff.rotation.z = .12;
      }
    } else if (spec.biome === 'salt_pan') {
      for (const poolData of saltPools) {
        const { x, z, radius } = poolData;
        const pool = new THREE.Mesh(new THREE.CircleGeometry(radius, 9), new THREE.MeshStandardMaterial({ color: 0x9dc5c6, roughness: .25, transparent: true, opacity: .62 }));
        pool.rotation.x = -Math.PI / 2; pool.position.set(x, hf(x, z) + .16, z); scene.add(pool);
        const crust = new THREE.Mesh(new THREE.RingGeometry(6, 7.5, 9), lam(0xe4e1d5));
        crust.rotation.x = -Math.PI / 2; crust.position.set(x, hf(x, z) + .18, z); scene.add(crust);
      }
    } else if (spec.biome === 'industrial') {
      for (const [x, z, h] of [[-30, -94, 16], [-10, -88, 20], [12, -96, 13], [88, 82, 11]]) {
        poleDecor(x, z, 2.3, h, 0x545c60, 12);
        const cap = new THREE.Mesh(new THREE.CylinderGeometry(2.8, 2.4, 1.2, 12), lam(0x8b9293));
        placeDecor(cap, x, z, h + .3);
      }
      boxDecor(22, -112, 34, 2, 9, 0x656c70);
      boxDecor(22, -112, 2.4, 15, 2.4, 0x555c60);
    } else if (spec.biome === 'mediterranean') {
      for (let i = 0; i < 9; i++) {
        const x = -116 + i * 28, z = -102 + (i % 3) * 18;
        if (isWaterAt(x, z, 7)) continue;
        const trunk = new THREE.Mesh(new THREE.CylinderGeometry(.22, .34, 2.2, 7), lam(0x6b4a2d));
        placeDecor(trunk, x, z, 1.1);
        const crown = new THREE.Mesh(new THREE.SphereGeometry(2.8, 9, 7), lam(0x77844b));
        placeDecor(crown, x, z, 3.2); crown.scale.set(1.2, .7, 1.0);
      }
      const tower = new THREE.Mesh(new THREE.CylinderGeometry(2.5, 3.2, 9, 10), lam(0xe0d3b9));
      placeDecor(tower, 116, 104, 4.5);
    } else if (spec.biome === 'steppe') {
      for (let i = 0; i < 7; i++) {
        const x = -118 + i * 38, z = -104 + (i % 2) * 26;
        poleDecor(x, z, .28, 9, 0x725b3b, 6);
        const blades = new THREE.Mesh(new THREE.BoxGeometry(4.8, .22, .25), lam(0xb8b5a0));
        blades.position.set(x, hf(x, z) + 7.2, z); blades.rotation.y = i * .7; scene.add(blades);
        const hub = new THREE.Mesh(new THREE.SphereGeometry(.45, 8, 6), lam(0xd4cbb0));
        placeDecor(hub, x, z, 7.2);
      }
    } else if (spec.biome === 'frozen' || spec.biome === 'wetland' || spec.biome === 'delta') {
      const stream = (centerFn, width, color, opacity = .8) => {
        const verts = [], indices = [], steps = 96, z0 = -158, z1 = 158;
        for (let i = 0; i <= steps; i++) {
          const z = z0 + (z1 - z0) * i / steps, x = centerFn(z), y = hf(x, z) + .12;
          verts.push(x - width / 2, y, z, x + width / 2, y, z);
          if (i < steps) { const a = i * 2; indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3)); geo.setIndex(indices); geo.computeVertexNormals();
        const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color, roughness: spec.biome === 'frozen' ? .12 : .28, metalness: .08, transparent: true, opacity, side: THREE.DoubleSide }));
        mesh.renderOrder = 2; scene.add(mesh);
      };
      stream((z) => 24 * Math.sin(z * .018), spec.biome === 'frozen' ? 9 : 7, spec.biome === 'frozen' ? 0x9bc6d2 : spec.biome === 'wetland' ? 0x274b43 : 0x247b83);
      if (spec.biome === 'delta') {
        stream((z) => -52 + 13 * Math.sin(z * .023 + 1.4), 5, 0x2b8290, .78);
        stream((z) => 73 + 10 * Math.sin(z * .02 + 2.1), 5, 0x2b8290, .78);
      }
      if (spec.biome === 'wetland' || spec.biome === 'delta') {
        const reedMat = lam(0x71804b), reedGeo = new THREE.CylinderGeometry(.045, .08, 2.1, 5);
        for (let i = 0; i < 90; i++) {
          const z = -145 + R() * 290, cx = 24 * Math.sin(z * .018), x = cx + (R() - .5) * 18;
          const reed = new THREE.Mesh(reedGeo, reedMat);
          reed.position.set(x, hf(x, z) + 1.0, z); reed.rotation.z = (R() - .5) * .18; scene.add(reed);
        }
      }
    } else if (spec.biome === 'vineyard') {
      for (let row = 0; row < 7; row++) {
        const z = -112 + row * 30;
        for (let col = 0; col < 9; col++) {
          const x = -118 + col * 29;
          if (roadD(x, z) < 8) continue;
          const post = new THREE.Mesh(new THREE.CylinderGeometry(.045, .06, 1.8, 5), lam(0x6b5137));
          placeDecor(post, x, z, .9);
          const vine = new THREE.Mesh(new THREE.SphereGeometry(.9, 7, 5), lam(0x486c35));
          placeDecor(vine, x, z, 1.7); vine.scale.set(1.7, .5, .65);
        }
      }
    } else if (spec.biome === 'harbor' || spec.biome === 'north_sea') {
      const sea = new THREE.Mesh(new THREE.PlaneGeometry(spec.airOnly ? 3600 : 340, spec.airOnly ? 1000 : 92),
        new THREE.MeshStandardMaterial({ color: spec.biome === 'north_sea' ? 0x254858 : 0x1d6577, roughness: .28, metalness: .12, transparent: true, opacity: .86, side: THREE.DoubleSide }));
      sea.rotation.x = -Math.PI / 2; sea.position.set(0, -2.45, spec.airOnly ? -1360 : -135); scene.add(sea);
      if (spec.biome === 'harbor') {
        for (let i = 0; i < 9; i++) boxDecor(-112 + i * 27, -88 + (i % 2) * 15, 17, 4.6, 7, [0x9c513c, 0x4e6b83, 0xc08a44, 0x58745a][i % 4], i % 2 ? .1 : 0);
        for (const x of [-86, 70]) {
          poleDecor(x, -116, .55, 22, 0x4e565a, 8);
          const arm = new THREE.Mesh(new THREE.BoxGeometry(30, .7, .8), lam(0x5c666b));
          arm.position.set(x + 12, hf(x, -116) + 20, -116); scene.add(arm);
          const leg = new THREE.Mesh(new THREE.BoxGeometry(.7, 13, .7), lam(0x5c666b));
          leg.position.set(x + 22, hf(x, -116) + 7, -116); scene.add(leg);
        }
      } else {
        for (const [x, z] of [[-112, -104], [-74, -122], [72, -108], [112, -132]]) {
          const cliff = new THREE.Mesh(new THREE.ConeGeometry(15, 36, 5), lam(0x687b83));
          placeDecor(cliff, x, z, 16); cliff.rotation.z = .16;
        }
      }
    } else if (spec.biome === 'volcanic') {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(42, 62, 9), lam(0x343334));
      placeDecor(cone, 26, -18, 28); cone.scale.set(1.25, 1, .9);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(16, 2.2, 6, 32), lam(0x6c3630));
      rim.rotation.x = Math.PI / 2; rim.position.set(26, hf(26, -18) + 55, -18); scene.add(rim);
      for (let i = 0; i < 9; i++) {
        const flow = new THREE.Mesh(new THREE.BoxGeometry(2.3, .14, 22 + R() * 14), new THREE.MeshStandardMaterial({ color: 0x7d3d24, emissive: 0x9a3513, emissiveIntensity: .28 }));
        flow.position.set(-120 + i * 30, hf(-120 + i * 30, 92) + .18, 92 + (R() - .5) * 30); flow.rotation.y = R() * .5; scene.add(flow);
      }
    } else if (spec.biome === 'moorland') {
      for (let i = 0; i < 12; i++) {
        const x = -110 + (i % 4) * 70, z = -106 + Math.floor(i / 4) * 70;
        const pond = new THREE.Mesh(new THREE.CircleGeometry(4 + R() * 3, 12), new THREE.MeshStandardMaterial({ color: 0x435c50, roughness: .3, transparent: true, opacity: .82 }));
        pond.rotation.x = -Math.PI / 2; pond.position.set(x, hf(x, z) + .14, z); scene.add(pond);
      }
      for (let row = 0; row < 4; row++) {
        const wall = new THREE.Mesh(new THREE.BoxGeometry(120, .65, .8), lam(0x716f65));
        wall.position.set(0, hf(0, -100 + row * 58) + .32, -100 + row * 58); scene.add(wall);
      }
    } else if (spec.biome === 'red_badlands' || spec.biome === 'desert_canyon' || spec.biome === 'copper_desert') {
      const rockColor = spec.biome === 'copper_desert' ? 0x9a5634 : 0xa75e42;
      for (const [x, z, h, r] of [[-108, -92, 28, 15], [-42, -124, 36, 19], [78, -106, 31, 17], [116, 98, 23, 14]]) {
        const mesa = new THREE.Mesh(new THREE.CylinderGeometry(r * .76, r, h, 7), lam(rockColor));
        placeDecor(mesa, x, z, h / 2); mesa.rotation.z = (R() - .5) * .18;
        const cap = new THREE.Mesh(new THREE.CylinderGeometry(r * .82, r * .8, 1.4, 7), lam(0xb87a58));
        placeDecor(cap, x, z, h + .6);
      }
    } else if (spec.biome === 'granite') {
      for (const [x, z, s] of [[-106, -100, 1], [-76, -118, 1.5], [94, -102, 1.7], [110, 104, 1.2]]) {
        const slab = new THREE.Mesh(new THREE.BoxGeometry(18 * s, 8 * s, 12 * s), lam(0x777b7d));
        placeDecor(slab, x, z, 4 * s); slab.rotation.set(.15, R() * .7, .12);
      }
    }
    // Continue settlements along the roads beyond the ground battle area.
    // Air-only maps also receive sparse roadside structures along their extended routes.
    addOuterRoadBuildings(scene, obs, roads, {
      edge: spec.airOnly ? 1788 : 1320,
      seed: (seed ^ 0x31a5d7) >>> 0,
      bodyMats: [wallMat],
      roofMats: [roofMat],
      waterAt: isWaterAt,
      spacing: spec.airOnly ? 330 : 118,
      firstAt: spec.airOnly ? 430 : 210,
      flatRoof: ['industrial', 'harbor', 'north_sea'].includes(spec.biome)
    });
    if (!spec.airOnly) markers(scene, obs);
    return obs;
  };
  const skyTop = spec.biome === 'volcanic' ? 0x8c746b : spec.biome === 'north_sea' || spec.biome === 'frozen' ? 0x6686a1
    : spec.biome === 'salt_pan' || spec.biome === 'copper_desert' || spec.biome === 'red_badlands' || spec.biome === 'desert_canyon' ? 0x78a6d2
    : spec.biome === 'harbor' || spec.biome === 'mediterranean' ? 0x5e9bc4 : spec.biome === 'taiga' || spec.biome === 'temperate_forest' ? 0x7195a5 : 0x78a6cd;
  const skyBottom = spec.biome === 'frozen' || spec.biome === 'alpine_snow' ? 0xe0e9ef
    : spec.biome === 'volcanic' ? 0xc3a08e : spec.biome === 'salt_pan' ? 0xf0e7d4 : 0xe2d7c2;
  return {
    air: spec.airOnly ? 1800 : 1400,
    runway: { x: spec.airOnly ? -1240 : -980, z: spec.airOnly ? 0 : -880, hd: Math.PI / 2, len: 330, w: 28 },
    enemyRunway: { x: spec.airOnly ? 1240 : 980, z: spec.airOnly ? 0 : 880, hd: -Math.PI / 2, len: 330, w: 28 },
    name: spec.name, hf: hfMap, col, build, depot, spawns, enemySpawns, caps, roads,
    sky: [skyTop, skyBottom], fog: spec.id.includes('snow') ? 0xc8d5df : 0xbfc9c9,
  };
}
const GENERATED_MAPS = Object.fromEntries(VARIANT_SPECS.map((spec) => [spec.id, makeVariantMap(spec)]));

// ───────────── map registry ─────────────
const MAPS = {
  // Runways are placed behind the battlefield so aircraft can take off, land and rearm.
  bushveld: { air: 1400, runway: { x: -980, z: -880, hd: Math.PI / 2, len: 330, w: 28 }, enemyRunway: { x: 980, z: 880, hd: -Math.PI / 2, len: 330, w: 28 }, name: 'Bushveld Farm', hf: bushHf, col: bushCol, build: bushBuild, depot: B_DEPOT, spawns: B_SPAWNS, enemySpawns: B_ENEMY_SPAWNS, caps: B_CAPS, roads: B_ROADS, sky: [0x6fa8dc, 0xdfeaf2], fog: 0xc9d6df },
  kalahari: { air: 1400, runway: { x: 980, z: 880, hd: -Math.PI / 2, len: 330, w: 28 }, enemyRunway: { x: -980, z: -880, hd: Math.PI / 2, len: 330, w: 28 }, name: 'Kalahari Outpost', hf: kalaHf, col: kalaCol, build: kalaBuild, depot: K_DEPOT, spawns: K_SPAWNS, enemySpawns: K_ENEMY_SPAWNS, caps: K_CAPS, roads: K_ROADS, sky: [0x5f9fe0, 0xf3e6cf], fog: 0xe8d8bc },
  drakensberg: { air: 1800, runway: { x: -1450, z: 28, hd: Math.PI / 2, len: 330, w: 28 }, enemyRunway: { x: 1450, z: -28, hd: -Math.PI / 2, len: 330, w: 28 }, name: 'Drakensberg Pass', hf: drakHf, col: drakCol, build: drakBuild, depot: { x: 0, z: 2000, r: 0 }, spawns: [], enemySpawns: [], caps: [], roads: [], sky: [0x4f8fd8, 0xdce8f2], fog: 0xc6d4e0 },
  ...GENERATED_MAPS,
};
const LAST_MAP = { ground: null, air: null };
function chooseMap(pool, mode) {
  const key = mode === 'air' ? 'air' : 'ground';
  if (!pool.length) return key === 'air' ? 'drakensberg' : 'bushveld';

  // Draw afresh for every new match. Avoid only the immediately previous map,
  // so the same vehicle never has a fixed map assignment or a repeating cycle.
  const freshPool = pool.length > 1 && LAST_MAP[key]
    ? pool.filter(([id]) => id !== LAST_MAP[key])
    : pool;
  const picked = freshPool[Math.floor(Math.random() * freshPool.length)] || pool[0];
  LAST_MAP[key] = picked[0];
  return picked[0];
}
export function mapFor(_vehName, mode, _VEH) {
  // Vehicle identity does not influence map selection; only battle mode limits eligibility.
  const pool = Object.entries(MAPS).filter(([, m]) => mode === 'air' ? !m.caps.length : m.caps.length > 0);
  return chooseMap(pool, mode);
}
let CUR = MAPS.bushveld;
export let MAP_ID = 'bushveld', MAP_NAME = CUR.name, DEPOT = CUR.depot, SPAWNS = CUR.spawns, ENEMY_SPAWNS = CUR.enemySpawns || [], CAPS = CUR.caps, ROADS = CUR.roads, MAP_SKY = CUR.sky, MAP_FOG = CUR.fog, ENEMY_RUNWAY = CUR.enemyRunway;
export const MAP_LIST = () => Object.entries(MAPS).map(([id, m]) => ({ id, name: m.name, ground: m.caps.length > 0 }));
export function mapPreview(id, px = 320, showAirfield = false) {
  const map = MAPS[id] || MAPS.bushveld;
  let centerX = 0, centerZ = 0;
  let span = map.air > 1000 ? map.air * 2 : 340;
  const runways = [map.runway, map.enemyRunway].filter(Boolean);
  if (showAirfield && runways.length && map.air <= 1000) {
    let minX = -170, maxX = 170, minZ = -170, maxZ = 170;
    for (const rw of runways) {
      const hx = Math.abs(Math.sin(rw.hd)) * rw.len / 2 + Math.abs(Math.cos(rw.hd)) * rw.w / 2 + 55;
      const hz = Math.abs(Math.cos(rw.hd)) * rw.len / 2 + Math.abs(Math.sin(rw.hd)) * rw.w / 2 + 55;
      minX = Math.min(minX, rw.x - hx); maxX = Math.max(maxX, rw.x + hx);
      minZ = Math.min(minZ, rw.z - hz); maxZ = Math.max(maxZ, rw.z + hz);
    }
    centerX = (minX + maxX) / 2; centerZ = (minZ + maxZ) / 2;
    span = Math.max(maxX - minX, maxZ - minZ) * 1.08;
  }
  const half = span / 2, scale = px / span;
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = px;
  // Main deploy UI reuses these exact bounds for spawn markers, map clicks and the 3D orbit camera.
  canvas._mapView = { centerX, centerZ, span };
  const g = canvas.getContext('2d'), img = g.createImageData(px, px);
  for (let y = 0; y < px; y++) for (let x = 0; x < px; x++) {
    const wx = centerX - half + x / scale, wz = centerZ - half + y / scale;
    const height = map.hf(wx, wz);
    const dx = map.hf(wx + 1.5, wz) - height, dz = map.hf(wx, wz + 1.5) - height;
    const shade = Math.max(.68, Math.min(1.22, 1 - (dx + dz) * .32));
    const col = map.col(wx, wz, height), at = (y * px + x) * 4;
    img.data[at] = Math.max(0, Math.min(255, col[0] * 255 * shade));
    img.data[at + 1] = Math.max(0, Math.min(255, col[1] * 255 * shade));
    img.data[at + 2] = Math.max(0, Math.min(255, col[2] * 255 * shade));
    img.data[at + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const point = (x, z) => [px / 2 + (x - centerX) * scale, px / 2 + (z - centerZ) * scale];
  g.lineJoin = 'round'; g.lineCap = 'round';
  for (const road of (map.roads || [])) {
    g.beginPath();
    road.forEach(([x, z], i) => { const [px0, py0] = point(x, z); if (!i) g.moveTo(px0, py0); else g.lineTo(px0, py0); });
    g.strokeStyle = 'rgba(45,42,34,.72)'; g.lineWidth = Math.max(2, px / 150); g.stroke();
  }
  for (const cap of (map.caps || [])) {
    const [x, y] = point(cap.x, cap.z);
    g.beginPath(); g.arc(x, y, Math.max(4, px / 35), 0, Math.PI * 2);
    g.fillStyle = 'rgba(230,230,210,.2)'; g.fill(); g.strokeStyle = '#e8e8d8'; g.lineWidth = 1.4; g.stroke();
  }
  for (let i = 0; i < runways.length; i++) {
    const rw = runways[i], [x, y] = point(rw.x, rw.z);
    g.save(); g.translate(x, y); g.rotate(-rw.hd + Math.PI / 2);
    g.fillStyle = i ? '#414044' : '#333536'; g.strokeStyle = i ? 'rgba(245,180,180,.9)' : 'rgba(245,245,235,.8)'; g.lineWidth = 1;
    g.fillRect(-rw.len / 2 * scale, -Math.max(2, rw.w / 2 * scale), rw.len * scale, Math.max(4, rw.w * scale));
    g.strokeRect(-rw.len / 2 * scale, -Math.max(2, rw.w / 2 * scale), rw.len * scale, Math.max(4, rw.w * scale)); g.restore();
  }
  for (const [slots, color] of [[map.spawns || [], '#65e59a'], [map.enemySpawns || [], '#ef7770']]) {
    for (const sp of slots) {
      const [x, y] = point(sp.x, sp.z); g.beginPath(); g.arc(x, y, Math.max(3, px / 58), 0, Math.PI * 2);
      g.fillStyle = color; g.fill(); g.strokeStyle = '#f5f5ea'; g.stroke();
    }
  }
  g.strokeStyle = 'rgba(255,255,255,.25)'; g.lineWidth = 1; g.strokeRect(.5, .5, px - 1, px - 1);
  return canvas;
}
export function mapPreviewAsync(id, px = 320, showAirfield = false) {
  return new Promise((resolve, reject) => {
    const map = MAPS[id] || MAPS.bushveld;
    let centerX = 0, centerZ = 0;
    let span = map.air > 1000 ? map.air * 2 : 340;
    const runways = [map.runway, map.enemyRunway].filter(Boolean);
    if (showAirfield && runways.length && map.air <= 1000) {
      let minX = -170, maxX = 170, minZ = -170, maxZ = 170;
      for (const rw of runways) {
        const hx = Math.abs(Math.sin(rw.hd)) * rw.len / 2 + Math.abs(Math.cos(rw.hd)) * rw.w / 2 + 55;
        const hz = Math.abs(Math.cos(rw.hd)) * rw.len / 2 + Math.abs(Math.sin(rw.hd)) * rw.w / 2 + 55;
        minX = Math.min(minX, rw.x - hx); maxX = Math.max(maxX, rw.x + hx);
        minZ = Math.min(minZ, rw.z - hz); maxZ = Math.max(maxZ, rw.z + hz);
      }
      centerX = (minX + maxX) / 2; centerZ = (minZ + maxZ) / 2;
      span = Math.max(maxX - minX, maxZ - minZ) * 1.08;
    }
    const half = span / 2, scale = px / span;
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = px;
    canvas._mapView = { centerX, centerZ, span };
    const g = canvas.getContext('2d'), img = g.createImageData(px, px);
    const point = (x, z) => [px / 2 + (x - centerX) * scale, px / 2 + (z - centerZ) * scale];
    let row = 0;
    const finish = () => {
      g.putImageData(img, 0, 0);
      g.lineJoin = 'round'; g.lineCap = 'round';
      for (const road of (map.roads || [])) {
        g.beginPath();
        road.forEach(([x, z], i) => { const [px0, py0] = point(x, z); if (!i) g.moveTo(px0, py0); else g.lineTo(px0, py0); });
        g.strokeStyle = 'rgba(45,42,34,.72)'; g.lineWidth = Math.max(2, px / 150); g.stroke();
      }
      for (const cap of (map.caps || [])) {
        const [x, y] = point(cap.x, cap.z);
        g.beginPath(); g.arc(x, y, Math.max(4, px / 35), 0, Math.PI * 2);
        g.fillStyle = 'rgba(230,230,210,.2)'; g.fill(); g.strokeStyle = '#e8e8d8'; g.lineWidth = 1.4; g.stroke();
      }
      for (let i = 0; i < runways.length; i++) {
        const rw = runways[i], [x, y] = point(rw.x, rw.z);
        g.save(); g.translate(x, y); g.rotate(-rw.hd + Math.PI / 2);
        g.fillStyle = i ? '#414044' : '#333536'; g.strokeStyle = i ? 'rgba(245,180,180,.9)' : 'rgba(245,245,235,.8)'; g.lineWidth = 1;
        g.fillRect(-rw.len / 2 * scale, -Math.max(2, rw.w / 2 * scale), rw.len * scale, Math.max(4, rw.w * scale));
        g.strokeRect(-rw.len / 2 * scale, -Math.max(2, rw.w / 2 * scale), rw.len * scale, Math.max(4, rw.w * scale)); g.restore();
      }
      for (const [slots, color] of [[map.spawns || [], '#65e59a'], [map.enemySpawns || [], '#ef7770']]) {
        for (const sp of slots) {
          const [x, y] = point(sp.x, sp.z); g.beginPath(); g.arc(x, y, Math.max(3, px / 58), 0, Math.PI * 2);
          g.fillStyle = color; g.fill(); g.strokeStyle = '#f5f5ea'; g.stroke();
        }
      }
      g.strokeStyle = 'rgba(255,255,255,.25)'; g.lineWidth = 1; g.strokeRect(.5, .5, px - 1, px - 1);
      resolve(canvas);
    };
    const drawRows = () => {
      try {
        const end = Math.min(px, row + 8);
        for (let y = row; y < end; y++) for (let x = 0; x < px; x++) {
          const wx = centerX - half + x / scale, wz = centerZ - half + y / scale;
          const height = map.hf(wx, wz);
          const dx = map.hf(wx + 1.5, wz) - height, dz = map.hf(wx, wz + 1.5) - height;
          const shade = Math.max(.68, Math.min(1.22, 1 - (dx + dz) * .32));
          const col = map.col(wx, wz, height), at = (y * px + x) * 4;
          img.data[at] = Math.max(0, Math.min(255, col[0] * 255 * shade));
          img.data[at + 1] = Math.max(0, Math.min(255, col[1] * 255 * shade));
          img.data[at + 2] = Math.max(0, Math.min(255, col[2] * 255 * shade));
          img.data[at + 3] = 255;
        }
        row = end;
        if (row < px) requestAnimationFrame(drawRows);
        else finish();
      } catch (error) {
        reject(error);
      }
    };
    drawRows();
  });
}

export function setMap(id) {
  CUR = MAPS[id] || MAPS.bushveld; MAP_ID = MAPS[id] ? id : 'bushveld';
  AIR = CUR.air || 650; MAP_SPAN = AIR * 2; MAP_NAME = CUR.name; DEPOT = CUR.depot; SPAWNS = CUR.spawns; ENEMY_SPAWNS = CUR.enemySpawns || []; CAPS = CUR.caps; ROADS = CUR.roads; MAP_SKY = CUR.sky; MAP_FOG = CUR.fog; ENEMY_RUNWAY = CUR.enemyRunway;
}
// Both teams have a runway; both strips are flattened into the terrain and accepted by landing checks.
function rwLocalAt(r, x, z) {
  const c = Math.cos(r.hd), s = Math.sin(r.hd), dx = x - r.x, dz = z - r.z;
  return [dx * s + dz * c, dx * c - dz * s];
}
function rwHeight(r) {
  if (!r) return 0;
  if (r.h === undefined) {
    let h = 0;
    for (let i = -2; i <= 2; i++) h += CUR.hf(r.x + Math.sin(r.hd) * i * r.len / 4, r.z + Math.cos(r.hd) * i * r.len / 4);
    r.h = h / 5 + .3;
  }
  return r.h;
}
function blendRunway(h, x, z, r) {
  if (!r) return h;
  const [u, v] = rwLocalAt(r, x, z);
  const k = (1 - sm(r.len / 2 + 10, r.len / 2 + 70, Math.abs(u))) *
    (1 - sm(r.w / 2 + 8, r.w / 2 + 45, Math.abs(v)));
  return k > 0 ? h + (rwHeight(r) - h) * k : h;
}
export function hf(x, z) {
  let h = CUR.hf(x, z);
  h = blendRunway(h, x, z, CUR.runway);
  return blendRunway(h, x, z, CUR.enemyRunway);
}
export function onRunwayAt(x, z, r, pad = 0) {
  if (!r) return false;
  const [u, v] = rwLocalAt(r, x, z);
  return Math.abs(u) < r.len / 2 + 8 + pad && Math.abs(v) < r.w / 2 + 6 + pad;
}
export function onRunway(x, z, pad = 0) {
  return onRunwayAt(x, z, CUR.runway, pad) || onRunwayAt(x, z, CUR.enemyRunway, pad);
}
export function runway() { return CUR.runway; }
export function enemyRunway() { return CUR.enemyRunway; }
export function groundCol(x, z, h) {
  const c = CUR.col(x, z, h);
  for (const r of [CUR.runway, CUR.enemyRunway]) {
    if (!r) continue;
    const [u, v] = rwLocalAt(r, x, z);
    if (Math.abs(u) < r.len / 2 + 6 && Math.abs(v) < r.w / 2 + 4) return [.33, .33, .32];
  }
  return c;
}
// Runway strip, centre-line dashes, hangar, control tower and windsock.
// Anti-aircraft guns guarding the airfield (positions in world space, used by the battle to shoot at enemy aircraft).
function aaSitesFor(r) {
  if (!r) return [];
  const at = (lx, lz) => [r.x + Math.sin(r.hd) * lz + Math.cos(r.hd) * lx, r.z + Math.cos(r.hd) * lz - Math.sin(r.hd) * lx];
  return [[-r.w / 2 - 22, -r.len / 2 + 20], [-r.w / 2 - 22, r.len / 2 - 20], [r.w / 2 + 45, -r.len / 2 + 40], [r.w / 2 + 45, r.len / 2 - 30], [0, r.len / 2 + 45], [0, -r.len / 2 - 45]].map(([a, b]) => { const [x, z] = at(a, b); return { x, z, y: hf(x, z) }; });
}
export function aaSites() { return aaSitesFor(CUR.runway); }
function airfield(scene, r, enemy = false) {
  if (!r) return;
  const g = new THREE.PlaneGeometry(r.w, r.len, 4, 40).rotateX(-Math.PI / 2), p = g.attributes.position;
  const at = (lx, lz) => [r.x + Math.sin(r.hd) * lz + Math.cos(r.hd) * lx, r.z + Math.cos(r.hd) * lz - Math.sin(r.hd) * lx];
  for (let i = 0; i < p.count; i++) { const [x, z] = at(p.getX(i), p.getZ(i)); p.setX(i, x); p.setZ(i, z); p.setY(i, hf(x, z) + .1); }
  g.computeVertexNormals();
  const strip = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ color: enemy ? 0x454348 : 0x3a3b3c, side: THREE.DoubleSide })); strip.receiveShadow = true; scene.add(strip);
  const markerTransforms = [];
  const markerPosition = new THREE.Vector3();
  const markerScale = new THREE.Vector3();
  const markerQuaternion = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, r.hd, 0));
  const markerMatrix = new THREE.Matrix4();
  const addRunwayMarker = (lx, lz, width, length) => {
    const [x, z] = at(lx, lz);
    markerPosition.set(x, hf(x, z) + .16, z);
    markerScale.set(width, length, 1);
    markerMatrix.compose(markerPosition, markerQuaternion, markerScale);
    markerTransforms.push(markerMatrix.clone());
  };
  for (let lz = -r.len / 2 + 15; lz < r.len / 2 - 10; lz += 18) {
    addRunwayMarker(0, lz, .9, 8);
  }
  for (const e of [-1, 1]) for (let i = -3; i <= 3; i++) {
    addRunwayMarker(i * 3, e * (r.len / 2 - 6), 1.4, 9);
  }
  if (markerTransforms.length) {
    const markings = new THREE.InstancedMesh(
      RUNWAY_MARKING_GEOMETRY, RUNWAY_MARKING_MATERIAL, markerTransforms.length
    );
    markerTransforms.forEach((matrix, index) => markings.setMatrixAt(index, matrix));
    markings.instanceMatrix.needsUpdate = true;
    markings.computeBoundingSphere();
    scene.add(markings);
  }
  const box = (lx, lz, w, h, d, col) => { const [x, z] = at(lx, lz), y = hf(x, z); const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshLambertMaterial({ color: col })); m.position.set(x, y + h / 2 - .2, z); m.rotation.y = r.hd; m.castShadow = true; scene.add(m); return m; };
  box(r.w / 2 + 28, 20, 26, 9, 22, 0x8a9098); box(r.w / 2 + 28, 20, 27, .6, 23, 0x5d6470);
  box(r.w / 2 + 16, -40, 4, 12, 4, 0xd8d2c0); box(r.w / 2 + 16, -40, 5.5, 2.4, 5.5, 0x4a6b8a).position.y += 6;
  const [sx, sz] = at(-r.w / 2 - 8, r.len / 2 - 30), sy = hf(sx, sz); const pole = new THREE.Mesh(new THREE.CylinderGeometry(.07, .07, 6, 5), new THREE.MeshLambertMaterial({ color: 0xdddddd })); pole.position.set(sx, sy + 3, sz); scene.add(pole);
  const sock = new THREE.Mesh(new THREE.ConeGeometry(.5, 2.4, 8, 1, true).rotateZ(Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0xf97316, side: THREE.DoubleSide })); sock.position.set(sx + 1.2, sy + 5.6, sz); scene.add(sock);
}
// Builds the current map into its own group so a later battle can swap maps. Returns the obstacle list.
export function buildWorld(scene) {
  const root = new THREE.Group(); root.name = 'map:' + MAP_ID; scene.add(root);
  const obs = CUR.build(root); obs.root = root; if (!obs.caps) obs.caps = [];
  airfield(root, CUR.runway, false);
  airfield(root, CUR.enemyRunway, true);
  // Build matching AA silhouettes at both airfields. Only friendly sites are connected
  // to the existing battle AA controller; enemy sites are visual map scenery.
  const addAAMount = (a, enemy = false) => {
    const g = new THREE.Group(); g.position.set(a.x, a.y, a.z); root.add(g);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(2.4, .5, 6, 14).rotateX(Math.PI / 2), lam(enemy ? 0x8f5550 : 0xa08a5a)); ring.position.y = .3; g.add(ring);
    const ped = new THREE.Mesh(new THREE.CylinderGeometry(.5, .7, 1.2, 8), lam(0x4b5a35)); ped.position.y = .6; g.add(ped);
    const mount = new THREE.Group(); mount.position.y = 1.3; g.add(mount);
    mount.add(new THREE.Mesh(new THREE.BoxGeometry(1.2, .7, 1.2), lam(0x4b5a35)));
    const gun = new THREE.Group(); mount.add(gun);
    for (const sx of [-.25, .25]) { const b = new THREE.Mesh(new THREE.CylinderGeometry(.06, .07, 2.6, 6).rotateX(Math.PI / 2), lam(0x22262b)); b.position.set(sx, .1, 1.3); gun.add(b); }
    return { ...a, mount, gun, cd: Math.random() * 2 };
  };
  obs.aa = aaSites().map((a) => addAAMount(a, false));
  // Enemy runway AA mounts are also exposed to the arcade battle controller.
  obs.enemyAA = aaSitesFor(CUR.enemyRunway).map((a) => addAAMount(a, true));
  return obs;
}
