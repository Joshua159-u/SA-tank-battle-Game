import * as THREE from 'three';
import { SHELL } from './data.js';
import { armorAt, frameOf } from './models.js';

const RC = new THREE.Raycaster();
const Q = new THREE.Quaternion(), V = new THREE.Vector3();
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const OUTER = /skirt|add-on|Add-on|launcher box/;

function crewPressureProfile(ammo, T) {
  const type = String(ammo?.t || '');
  if (type === 'HE' || type === 'HEM') {
    const power = Math.max(Number(T.dmg) || 0, Number(ammo?.blastDamage) || 0);
    const blastRadius = Number(ammo?.blastRadius) > 0
      ? Number(ammo.blastRadius)
      : (Number(T.splash) || 0) * .6;
    return {
      maxArmor: Math.max(55, Math.min(92, 34 + power * .39)),
      // Separate arcade pressure score; deliberately not a real-world
      // penetration or explosive-pressure calculation.
      pressureRating: clamp(44 + Math.sqrt(Math.max(1, power)) * 6.2, 58, 110),
      maxPen: Math.max(1, Number(ammo?.pen) || 1),
      flat: !!T.flat,
      probeLength: 10,
      probeCount: 48,
      radius: 10, // Game-only crew assessment range matches the 10 m probe limit.
      probeRange: Math.max(2.8, Math.min(4.2, 1.6 + blastRadius * .12)),
      blastRadius: Math.max(1.2, Math.min(3.0, 1.1 + blastRadius * .22)),
      damage: 18 + Math.min(5, power * .02),
      peak: 12
    };
  }
  if (type === 'HEAT') {
    const power = Math.max(1, Number(T.dmg) || 0);
    return {
      maxArmor: 42,
      pressureRating: clamp(44 + Math.sqrt(power) * 6.2, 58, 110),
      maxPen: Math.max(1, Number(ammo?.pen) || 1),
      flat: !!T.flat,
      probeLength: 10,
      probeCount: 48,
      radius: 10, // Game-only crew assessment range matches the 10 m probe limit.
      probeRange: 2.8,
      blastRadius: 0,
      damage: 20,
      peak: 12
    };
  }
  return null;
}

function finishCrewOverpressure(unit, R, affected, profile, point, range, confirmedArmorPass = false) {
  if (!affected.length) return false;
  let knockoutChance = 0;
  for (const target of affected) {
    const proximity = clamp(1 - target.distance / Math.max(.01, range), 0, 1);
    const probeCoverage = clamp((Number(target.probes) || 1) / 4, 0, 1);
    const resistance = Number.isFinite(Number(target.pressureResistance))
      ? Number(target.pressureResistance)
      : Math.sqrt(Math.max(1, Number(target.armorMm) || 1)) * 10;
    const resistanceFactor = clamp(
      1 - resistance / Math.max(1, Number(profile.pressureRating) || 1),
      0, 1
    );
    const chance = .12 + probeCoverage * .74 + proximity * .10 + resistanceFactor * .04;
    knockoutChance = Math.max(knockoutChance, chance);
  }
  // A direct, penetrable structural hit gets exactly 97%; all other pressure cases stay below 97%.
  knockoutChance = confirmedArmorPass ? .97 : clamp(knockoutChance, .08, .92);
  R.overpressure = true;
  if (Math.random() < knockoutChance) {
    for (const crew of unit.v.modules) {
      if (crew.kind !== 'crew' || crew.hp <= 0) continue;
      unit.damageModule(crew, crew.hp, R);
    }
    R.pressureKnockout = true;
  } else {
    for (const target of affected) {
      unit.damageModule(target.crew, profile.damage + target.falloff * profile.peak, R);
    }
  }
  const focusWorld = affected.reduce(
    (sum, target) => sum.add(target.centre),
    new THREE.Vector3()
  ).multiplyScalar(1 / affected.length);
  R.pressureCrewCount = affected.length;
  R.pressureProbeCount = affected.reduce((sum, target) => sum + (Number(target.probes) || 1), 0);
  if (!R.events.includes('OVERPRESSURE')) R.events.push('OVERPRESSURE');
  R.focus = toLocal(unit, focusWorld);
  R.at = R.focus.clone();
  return true;
}

// Use each crew member's actual in-game hitbox rather than measuring only
// to the centre of the seat. This makes pressure falloff work from above,
// below, left, right, and the front/rear of the crew station.
function closestCrewHitboxPoint(crew, point) {
  const hb = crew.hb;
  hb.updateWorldMatrix(true, false);
  const localPoint = hb.worldToLocal(point.clone());
  const size = crew.size || [.5, .9, .55];
  const half = new THREE.Vector3(
    Math.max(.01, Number(size[0]) * .5),
    Math.max(.01, Number(size[1]) * .5),
    Math.max(.01, Number(size[2]) * .5)
  );
  const nearestLocal = new THREE.Vector3(
    clamp(localPoint.x, -half.x, half.x),
    clamp(localPoint.y, -half.y, half.y),
    clamp(localPoint.z, -half.z, half.z)
  );
  const nearest = hb.localToWorld(nearestLocal);
  const centre = hb.getWorldPosition(new THREE.Vector3());
  return { centre, nearest, distance: nearest.distanceTo(point) };
}

// Check every generated probe against the firing tank; turn any inward-facing probe 90 degrees away.
function pressureProbeDirections(incoming, count, impactPoint, shooter) {
  const shooterPosition = shooter?.v?.root
    ? shooter.v.root.getWorldPosition(new THREE.Vector3())
    : shooter && Number.isFinite(Number(shooter.x)) &&
      Number.isFinite(Number(shooter.y)) && Number.isFinite(Number(shooter.z))
      ? new THREE.Vector3(Number(shooter.x), Number(shooter.y), Number(shooter.z))
      : null;
  // Generate the fan around the direction from the firing tank to the impact.
  // All probes start at least 90 degrees away from the direction back to the shooter.
  const axis = shooterPosition && impactPoint
    ? impactPoint.clone().sub(shooterPosition).normalize()
    : incoming.clone().normalize();
  const seed = Math.abs(axis.y) < .92
    ? new THREE.Vector3(0, 1, 0)
    : new THREE.Vector3(1, 0, 0);
  const right = new THREE.Vector3().crossVectors(axis, seed).normalize();
  const up = new THREE.Vector3().crossVectors(right, axis).normalize();
  const toShooter = shooterPosition && impactPoint
    ? shooterPosition.clone().sub(impactPoint).normalize()
    : axis.clone().negate();
  const directions = [axis.clone()];
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < count; i++) {
    const along = .08 + .91 * ((i + .5) / count);
    const radial = Math.sqrt(Math.max(0, 1 - along * along));
    const angle = i * goldenAngle;
    const candidate = axis.clone().multiplyScalar(along)
      .addScaledVector(right, Math.cos(angle) * radial)
      .addScaledVector(up, Math.sin(angle) * radial)
      .normalize();
    // Unsafe directions are skipped, never visibly drawn or rotated afterwards.
    if (candidate.dot(toShooter) <= 1e-6) directions.push(candidate);
  }
  return directions;
}

// Arcade-only resistance score. Existing armour values are converted to a
// nonlinear game score so this is not a real-world armour or penetration rule.
function pressureArmorResistance(plate) {
  const name = String(plate.nm || '').toLowerCase();
  const zoneFactor = /roof|belly|floor|side|rear|deck/.test(name)
    ? .86
    : /front/.test(name) ? 1.12 : 1;
  return Math.sqrt(Math.max(1, Number(plate.mm) || 1)) * 10 * zoneFactor;
}

function applyCrewOverpressure(unit, point, incoming, profile, R, entryObject = null, shooter = null) {
  if (!profile || !point || !incoming) return false;
  unit.v.root.updateMatrixWorld(true);

  const crewModules = unit.v.modules.filter(
    (crew) => crew.kind === 'crew' && crew.hp > 0
  );
  if (!crewModules.length) return false;

  const crewTargets = crewModules.map((crew) => ({
    crew,
    ...closestCrewHitboxPoint(crew, point)
  })).filter((target) => target.distance < profile.radius);
  if (!crewTargets.length) return false;

  // Invisible game probes have a strict 10 m limit. They test the first
  // collision only: a module, unclassified surface, or non-penetrable plate
  // blocks that direction instead of allowing the ray to search behind it.
  const blockerBoxes = unit.v.modules.map((module) => module.hb);
  const probeTargets = [...unit.v.armor, ...blockerBoxes];
  const directions = pressureProbeDirections(
    incoming, profile.probeCount || 48, point, shooter
  );
  const probeLength = Math.min(10, Math.max(.1, Number(profile.probeLength) || 10));
  const maxPen = Math.max(1, Number(profile.maxPen) || 1);
  let successfulReturns = 0;
  let weakestReturnedPlate = Infinity;

  for (const direction of directions) {
    const insideOrigin = point.clone().addScaledVector(direction, .035);
    RC.set(insideOrigin, direction);
    RC.near = 0;
    RC.far = Math.max(.01, probeLength - .035);
    const collisions = RC.intersectObjects(probeTargets, false);

    let firstHit = null;
    for (const hit of collisions) {
      // Ignore only a numerical self-hit at the ray origin. The very first
      // real surface counts, including a thin entry plate; never skip ahead.
      if (hit.distance <= .005 || hit.distance > probeLength - .035) continue;
      // The surface the shot just entered is the only surface exempted at
      // the ray origin; every later collision blocks this direction.
      if (entryObject && hit.object === entryObject && along < .35) continue;
      firstHit = hit;
      break;
    }
    if (!firstHit) continue;

    const isArmour = unit.v.armor.includes(firstHit.object) &&
      !!firstHit.object.userData.armor;
    if (!isArmour) continue;

    const plate = plateInfo(unit, firstHit, direction);
    const effectiveArmor = profile.flat
      ? plate.mm
      : plate.mm / Math.max(.1, Math.cos(plate.angle * Math.PI / 180));
    if (effectiveArmor >= maxPen) continue;
    successfulReturns++;
    weakestReturnedPlate = Math.min(weakestReturnedPlate, plate.mm);
  }

  // Overpressure requires at least one probe to hit a thin enough armour
  // panel as its first collision. A direct penetration alone cannot bypass it.
  if (!successfulReturns) return false;
  const affected = crewTargets.map((target) => ({
    ...target,
    falloff: clamp(1 - target.distance / Math.max(.01, profile.radius), 0, 1),
    armorMm: Number.isFinite(weakestReturnedPlate) ? weakestReturnedPlate : profile.maxArmor,
    probes: successfulReturns
  }));
  R.pressureProbeCount = successfulReturns;
  // A ray that penetrates its first armour collision confirms overpressure.
  // This confirmed case uses the near-certain 97% knockout chance.
  return finishCrewOverpressure(
    unit, R, affected, profile, point, profile.radius, successfulReturns > 0
  );
}

function applyBlastCrewOverpressure(unit, point, profile, R) {
  if (!profile || !(profile.blastRadius > 0)) return false;
  unit.v.root.updateMatrixWorld(true);
  const affected = [];
  for (const crew of unit.v.modules) {
    if (crew.kind !== 'crew' || crew.hp <= 0) continue;
    const target = closestCrewHitboxPoint(crew, point);
    const ray = target.nearest.clone().sub(point);
    const distance = ray.length();
    if (distance >= profile.blastRadius) continue;
    // Blast overpressure also needs a direct ray-to-panel check. The ray
    // stops at its first collision; intervening modules or thick armour block it.
    if (distance <= .02 || distance > 10) continue;
    ray.divideScalar(distance);
    const blockerBoxes = unit.v.modules.map((module) => module.hb);
    const probeTargets = [...unit.v.armor, ...blockerBoxes];
    RC.set(point.clone().addScaledVector(ray, .015), ray);
    RC.near = 0;
    RC.far = Math.min(10, Math.max(.01, distance - .03));
    const firstHit = RC.intersectObjects(probeTargets, false)[0];
    if (!firstHit || !unit.v.armor.includes(firstHit.object) ||
        !firstHit.object.userData.armor) continue;
    const plate = plateInfo(unit, firstHit, ray);
    const effectiveArmor = profile.flat
      ? plate.mm
      : plate.mm / Math.max(.1, Math.cos(plate.angle * Math.PI / 180));
    if (effectiveArmor >= profile.maxPen) continue;

    const falloff = 1 - distance / profile.blastRadius;
    affected.push({ crew, centre: target.centre, distance, falloff, armorMm: plate.mm, probes: 1 });
  }
  return finishCrewOverpressure(unit, R, affected, profile, point, profile.blastRadius);
}

// Per-round blast tuning is game balance only; armour penetration remains ammo.pen.
function shellStats(ammo) {
  const base = SHELL[ammo?.t] || SHELL.HE;
  return {
    ...base,
    ...(Number.isFinite(Number(ammo?.blastRadius)) ? { splash: Number(ammo.blastRadius) / .6 } : {}),
    ...(Number.isFinite(Number(ammo?.blastDamage)) ? { dmg: Number(ammo.blastDamage) } : {})
  };
}

// Small game-only matchup adjustment for close Battle Ratings.
function matchupPenetration(unit, ammo, shooter) {
  const T = SHELL[ammo && ammo.t];
  if (!T || T.splash || T.small) return 1;
  const attackerBR = Number(shooter && (shooter.spec ? shooter.spec.br : shooter.br));
  const targetBR = Number(unit && unit.spec && unit.spec.br);
  if (!Number.isFinite(attackerBR) || !Number.isFinite(targetBR)) return 1;
  const gap = targetBR - attackerBR;
  if (gap < -.25) return 1;
  if (gap <= 1.25) return 1.15;
  if (gap <= 2.0) return 1.08;
  return 1;
}

// First armor surface a shell segment touches.
export function traceArmor(unit, from, dir, len) {
  RC.set(from, dir); RC.near = 0; RC.far = len;
  return RC.intersectObjects(unit.v.armor, false)[0] || null;
}

const toLocal = (unit, p) => unit.v.root.worldToLocal(p.clone());
function plateInfo(unit, x, dir) {
  const mesh = x.object, a = mesh.userData.armor;
  const n = x.face.normal.clone().transformDirection(mesh.matrixWorld); if (n.dot(dir) > 0) n.negate();
  const angle = Math.acos(Math.min(1, -n.dot(dir))) * 180 / Math.PI;
  if (a.mod) return { a, n, angle, mm: a.mm, nm: a.mod.nm };
  frameOf(unit.v, mesh).getWorldQuaternion(Q).invert();
  const loc = armorAt(mesh, n.clone().applyQuaternion(Q));
  return { a, n, angle, mm: loc.mm, nm: loc.nm };
}

// Resolve a hit. The shell travels through every plate on its line (tracks, skirts, add-on armor, then the hull),
// and after it gets inside, the main shell and its spall are traced through the internal modules.
export function resolveHit(unit, h, dir, ammo, dist, shooter = null) {
  const T = shellStats(ammo);
  const pressureProfile = crewPressureProfile(ammo, T);
  const gamePen = (Number(ammo.pen) || 0) * matchupPenetration(unit, ammo, shooter);
  unit.v.root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(unit.v.root.matrixWorld).invert();
  const R = { unit, ammo, entry: toLocal(unit, h.point), entryW: h.point.clone(), dirL: dir.clone().transformDirection(inv), paths: [], hits: new Set(), events: [], plates: [] };
  RC.set(h.point.clone().addScaledVector(dir, -.03), dir); RC.near = 0; RC.far = 8;
  const list = RC.intersectObjects(unit.v.armor, false);
  if (!list.length) list.push(h);
  let pen = gamePen * (T.kin ? Math.max(.6, 1 - dist / 2500) : 1), first = true, inside = null, insideObject = null, lastEff = 1;
  let directHitCanPen = false;
  R.pen = Math.round(pen);
  const seen = new Set(), seenModules = new Set(), seenWheelAxles = new Set();
  for (const x of list) {
    if (seen.has(x.object)) continue; seen.add(x.object);
    const P = plateInfo(unit, x, dir), eff = Math.round(T.flat ? P.mm : P.mm / Math.max(.1, Math.cos(P.angle * Math.PI / 180)));
    if (first) { R.angle = Math.round(P.angle); R.mm = P.mm; R.eff = eff; R.zone = P.nm; }
    R.plates.push({ nm: P.nm, mm: P.mm, eff, angle: Math.round(P.angle) });
    if (first && !P.a.mod && P.angle > T.ric && (P.angle > T.ric + 6 || Math.random() < .5)) {
      R.kind = 'ricochet'; R.at = toLocal(unit, x.point);
      R.refl = dir.clone().sub(P.n.clone().multiplyScalar(2 * dir.dot(P.n))).transformDirection(inv);
      return R;
    }
    first = false;
    if (P.a.mod) { // running gear, barrel, launcher: the part itself is hit
      // Several wheel meshes can intersect one shell segment. Process each module once.
      if (seenModules.has(P.a.mod)) continue;
      seenModules.add(P.a.mod);
      if (P.a.mod._wheelDetached || P.a.mod.hp <= 0) continue;
      const isWheel = P.a.mod.kind === 'wheel';
      const axleKey = isWheel && Number.isFinite(Number(P.a.mod.axleZ))
        ? Number(P.a.mod.axleZ).toFixed(3) : null;
      const oppositeSideOfSameAxle = isWheel && axleKey !== null && seenWheelAxles.has(axleKey);
      if (isWheel && axleKey !== null) seenWheelAxles.add(axleKey);
      // A penetrating shot can intersect both tyres on one axle. Only detach
      // the first wheel; the far-side tyre still absorbs penetration energy.
      if (!oppositeSideOfSameAxle) {
        unit.damageModule(P.a.mod, T.dmg * (T.small ? .55 : 1) * (T.splash ? 1.3 : 1), R);
      }
      if (T.splash) { splash(unit, x.point, T, R, P.a.mod); R.kind = 'part'; R.zone = P.nm; unit.afterHit(R); return R; }
      pen -= P.mm + (P.a.mod.kind === 'track' ? 25 : P.a.mod.kind === 'wheel' ? 15 : 0);
      if (!T.kin) pen -= 80;
      if (pen <= 0) { R.kind = 'part'; R.zone = P.nm; unit.afterHit(R); return R; }
      continue;
    }
    const outer = OUTER.test(P.a.nm);
    if (!outer && !P.a.mod && !directHitCanPen) directHitCanPen = pen >= eff;
    if (pen < eff) {
      R.kind = R.hits.size ? 'part' : 'nopen'; R.zone = P.nm; R.mm = P.mm; R.eff = eff; R.angle = Math.round(P.angle);
      R.at = toLocal(unit, x.point); R.refl = dir.clone().sub(P.n.clone().multiplyScalar(2 * dir.dot(P.n))).transformDirection(inv); R.nrm = P.n.clone().transformDirection(inv);
      // A sufficiently powerful HE/HEAT hit can knock out nearby crew through
      // thin armour even when the plate itself is not penetrated.
      if (pressureProfile &&
          applyCrewOverpressure(unit, x.point, dir, pressureProfile, R, x.object, shooter)) {
        R.kind = 'nopen';
        unit.afterHit(R);
        return R;
      }
      if (T.splash) splash(unit, x.point, T, R);
      if (R.hits.size) unit.afterHit(R);
      return R;
    }
    pen -= eff; lastEff = eff;
    if (outer) {
      if (!T.kin) pen -= 60;
      if (pen <= 0 && pressureProfile &&
          applyCrewOverpressure(unit, x.point, dir, pressureProfile, R, x.object, shooter)) {
        R.kind = 'nopen'; R.zone = P.nm; unit.afterHit(R); return R;
      }
      if (T.splash) {
        splash(unit, x.point, T, R);
        R.kind = R.hits.size ? 'part' : 'nopen'; R.zone = P.nm;
        if (R.hits.size) unit.afterHit(R);
        return R;
      }
      continue;
    }
    inside = x.point.clone(); insideObject = x.object; R.zone = P.nm; R.mm = P.mm; R.eff = eff; R.angle = Math.round(P.angle);
    break;
  }
  if (!inside) { R.kind = R.hits.size ? 'part' : 'nopen'; if (R.hits.size) unit.afterHit(R); return R; }

  // ── penetration ──
  R.kind = 'pen';
  const over = Math.min(3, Math.max(0, pen) / Math.max(20, lastEff));
  const impactInside = inside.clone();
  // Only a direct hit that penetrates the structural plate can receive the 97% knockout floor.
  if (pressureProfile && directHitCanPen) {
    applyCrewOverpressure(unit, impactInside, dir, pressureProfile, R, insideObject, shooter);
  }
  const start = inside.addScaledVector(dir, .03);
  R.entry = toLocal(unit, start);
  const rays = [];
  const mainLen = T.splash ? 1.0 : T.kin ? 2.5 + over * 3 : 1.6 + over * 2.4;
  rays.push({ d: dir.clone(), len: mainLen, dmg: T.dmg, main: 1 });
  const nf = Math.round(T.frag * (T.small ? 1 : .7 + over * .5));
  for (let i = 0; i < nf; i++) rays.push({ d: cone(dir, T.cone), len: 1.2 + Math.random() * 2.2, dmg: T.dmg * .32 });
  if (ammo.t === 'APHE') { const p2 = start.clone().addScaledVector(dir, 1.1); for (let i = 0; i < 10; i++) rays.push({ d: cone(dir, 2.6), len: 1.6 + Math.random(), dmg: 55, from: p2 }); }
  if (T.splash) for (let i = 0; i < 8; i++) rays.push({ d: cone(dir, 2.4), len: 1.4 + Math.random() * 1.4, dmg: T.dmg * .45 });
  const boxes = unit.v.modules.filter((m) => m.kind !== 'track' && m.kind !== 'wheel').map((m) => m.hb);
  for (const r of rays) {
    const o = r.from || start;
    RC.set(o, r.d); RC.near = 0; RC.far = r.len;
    const hits = RC.intersectObjects(boxes, false), seen2 = new Set();
    let left = r.dmg, end = o.clone().addScaledVector(r.d, r.len);
    for (const x of hits) {
      const md = x.object.userData.mod; if (seen2.has(md.id)) continue; seen2.add(md.id);
      unit.damageModule(md, left * (.75 + Math.random() * .5), R);
      left *= md.kind === 'crew' ? .45 : md.kind === 'engine' || md.kind === 'trans' ? .3 : .6;
      if (left < 6) { end = x.point.clone(); break; }
    }
    R.paths.push({ a: toLocal(unit, o), b: toLocal(unit, end), main: !!r.main });
  }
  unit.afterHit(R);
  return R;
}

// HE landing near a vehicle: only the outside parts (tracks, wheels, barrel) can be hurt.
export function blast(unit, p, ammo) {
  const T = shellStats(ammo); if (!T.splash) return null;
  unit.v.root.updateMatrixWorld(true);
  const origin = toLocal(unit, p);
  const centre = unit.v.root.getWorldPosition(new THREE.Vector3());
  const incoming = centre.clone().sub(p).normalize();
  const inverse = new THREE.Matrix4().copy(unit.v.root.matrixWorld).invert();
  const R = {
    unit, ammo,
    entry: origin.clone(), entryW: p.clone(),
    dirL: incoming.clone().transformDirection(inverse),
    at: origin.clone(), focus: null,
    paths: [], hits: new Set(), events: [],
    kind: 'blast', zone: 'Splash damage'
  };
  splash(unit, p, T, R);
  const pressureProfile = crewPressureProfile(ammo, T);
  if (pressureProfile) applyBlastCrewOverpressure(unit, p, pressureProfile, R);
  if (R.hits.size) {
    // Record a short X-ray trace from the explosion point to each damaged component,
    // and centre the 3D internal view on the affected components rather than off the hull.
    const focusWorld = new THREE.Vector3();
    let focusCount = 0;
    for (const md of unit.v.modules) {
      if (!R.hits.has(md.id)) continue;
      const end = md.hb.getWorldPosition(new THREE.Vector3());
      focusWorld.add(end);
      focusCount++;
      R.paths.push({ a: origin.clone(), b: toLocal(unit, end), main: false });
    }
    if (focusCount) {
      focusWorld.multiplyScalar(1 / focusCount);
      R.focus = toLocal(unit, focusWorld);
      R.at = R.focus.clone();
    }
    unit.afterHit(R);
  }
  return R.hits.size ? R : null;
}

function splash(unit, p, T, R, skip) {
  const rad = T.splash * .6;
  const skipAxleZ = skip && skip.kind === 'wheel' && Number.isFinite(Number(skip.axleZ))
    ? Number(skip.axleZ) : null;
  for (const md of unit.v.modules) {
    if (md === skip || !(md.kind === 'track' || md.kind === 'wheel' || md.kind === 'barrel' || md.kind === 'launcher')) continue;
    // If the shell directly hits one tyre, its splash must not also detach the
    // opposite tyre on that same axle at the same projected position.
    if (skipAxleZ !== null && md.kind === 'wheel' && Number.isFinite(Number(md.axleZ)) &&
        Math.abs(Number(md.axleZ) - skipAxleZ) < .001) continue;
    md.hb.getWorldPosition(V); const d = V.distanceTo(p);
    if (d < rad) unit.damageModule(md, T.dmg * .6 * (1 - d / rad), R);
  }
}

function cone(dir, half) {
  const u = Math.random() * Math.PI * 2, t = Math.acos(1 - Math.random() * (1 - Math.cos(Math.min(Math.PI, half))));
  const a = Math.abs(dir.y) < .9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
  const x = new THREE.Vector3().crossVectors(dir, a).normalize(), y = new THREE.Vector3().crossVectors(dir, x);
  return dir.clone().multiplyScalar(Math.cos(t)).addScaledVector(x, Math.sin(t) * Math.cos(u)).addScaledVector(y, Math.sin(t) * Math.sin(u)).normalize();
}

// Hangar protection analysis: what a given shell would meet here, without changing anything.
export function predict(unit, h, dir, ammo, shooter = null) {
  const T = shellStats(ammo);
  const gamePen = (Number(ammo.pen) || 0) * matchupPenetration(unit, ammo, shooter);
  RC.set(h.point.clone().addScaledVector(dir, -.03), dir); RC.near = 0; RC.far = 8;
  const list = RC.intersectObjects(unit.v.armor, false); if (!list.length) list.push(h);
  const first = plateInfo(unit, list[0], dir);
  let total = 0; const seen = new Set(), plates = [];
  for (const x of list) {
    if (seen.has(x.object)) continue; seen.add(x.object);
    const P = plateInfo(unit, x, dir), eff = T.flat ? P.mm : P.mm / Math.max(.1, Math.cos(P.angle * Math.PI / 180));
    total += eff; plates.push(P.nm);
    if (!P.a.mod && !OUTER.test(P.a.nm)) break;
  }
  const ric = !first.a.mod && first.angle > T.ric;
  return { zone: first.nm, mm: first.mm, angle: first.angle, eff: Math.round(total), plates, ric, part: !!first.a.mod,
    pen: Math.round(gamePen),
    chance: ric ? 0 : first.a.mod ? 1 : Math.max(0, Math.min(1, (gamePen / total - .85) / .3)) };
}
