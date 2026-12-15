import * as THREE from 'three';
import { VEH, SHELL, MOD } from './data.js';
import { buildVehicle, batchVehicleArmorRenderMeshes } from './models.js';
import { hf, ARENA, AIR, onRunway } from './terrain.js';

// Aircraft fly at a compressed scale so they fit the battlefield; the HUD converts back to real km/h.
export const AIR_SCALE = .42, HELI_SCALE = .55;
const GRAV = 9.81;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const wrapA = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const burnt = new THREE.MeshStandardMaterial({ color: 0x1c1b1a, roughness: 1 });
const SPARE = ['Commander', 'Loader', 'Radio operator', 'Machine gunner', 'Instructor'];

// Ballistic launch angle to hit a point dd metres away and dh metres higher.
export function solvePitch(dd, dh, v, hi) {
  const g = GRAV, v2 = v * v, disc = v2 * v2 - g * (g * dd * dd + 2 * dh * v2);
  if (disc < 0) return hi ? Math.PI / 4 : Math.atan2(dh, dd) + .3;
  const s = Math.sqrt(disc);
  return Math.atan((v2 + (hi ? s : -s)) / (g * dd));
}

export class Unit {
  constructor(name, scene, o = {}) {
    this.name = name; this.isPlayer = o.player === true; this.spec = VEH[name]; this.scene = scene;
    this.camo = Number.isFinite(Number(o.camo)) ? Math.max(0, Math.floor(Number(o.camo))) : 0;
    this.v = buildVehicle(name, this.camo);
    this.renderDetailMeshes = [];
    this.renderDetailLodVisible = true;
    this.renderDetailLodCheckAt = 0;
    if (!this.isPlayer) {
      batchVehicleArmorRenderMeshes(this.v);
      // These batches contain only unarmoured cosmetic fittings on the fixed hull
      // and turret. Wheels, moving parts, weapon geometry and armour remain visible.
      // Include the merged cosmetic detail groups inside each wheel pivot as
      // well as the hull/turret. Low settings can then drop small rims, bolts and
      // trim at distance while keeping the actual wheel, track and vehicle body.
      const runningGearDetailParents = new Set();
      for (const wheel of this.v.wheels || []) {
        if (wheel?.g) runningGearDetailParents.add(wheel.g);
        if (wheel?.spin) runningGearDetailParents.add(wheel.spin);
      }
      this.renderDetailMeshes = this.v.ext.filter((mesh) =>
        mesh && mesh.isMesh && mesh.name === 'Batched cosmetic vehicle details' &&
        (mesh.parent === this.v.hull || mesh.parent === this.v.tu ||
          runningGearDetailParents.has(mesh.parent))
      );
      // Non-player vehicles keep receiving scene shadows, but do not add a second
      // full set of vehicle meshes to the directional light's shadow render pass.
      this.v.root.traverse((object) => {
        if (object.isMesh) object.castShadow = false;
      });
    }
    this.g = this.v.root; scene.add(this.g);
    this.team = o.team || 0; this.x = o.x || 0; this.z = o.z || 0; this.hd = o.hd || 0;
    this.sAlive = true; // Lets the battle loop catch deaths even on the first frame after spawning.
    this.y = hf(this.x, this.z); this.spd = 0; this.yr = 0; this.pv = 0; this.rv = 0; this.acc = 0;
    this.ty = this.hd; this.gpit = 0; this.alive = true; this.time = 0;
    this.fire = 0; this.extg = 2; this.locked = false; this.deadT = {}; this.lost = { 1: 0, '-1': 0 };
    this.air = this.spec.heli ? 'heli' : this.spec.plane ? 'plane' : null;
    const G = this.spec.gun, ld = o.loadout;
    this.ammo = G.ammo.map((a, i) => ({ ...a, c: ld && ld[i] != null ? ld[i] : a.c, max: a.c }));
    this.mg = this.spec.mg ? { ...this.spec.mg, t: 'MG', c: this.spec.mg.c, max: this.spec.mg.c } : null;
    this.mgRl = 0;
    // Cache the lowest landing-gear point in aircraft-local coordinates. This
    // keeps the wheels on the terrain even when pitch, roll, or yaw changes.
    this.gearContactPointsLocal = this.air === 'plane' ? this.findPlaneGearContacts() : null;
    // Link aircraft gun groups by calibre. Different calibres fire together;
    // alternate ammo types of the same calibre remain selectable.
    const groupsByCalibre = new Map();
    this.ammo.forEach((a, i) => {
      const calibre = String(a.n || '').match(/(\d+(?:\.\d+)?)\s*mm/i)?.[1] || 'other-' + i;
      if (!groupsByCalibre.has(calibre)) groupsByCalibre.set(calibre, { calibre, indices: [] });
      groupsByCalibre.get(calibre).indices.push(i);
    });
    const gunName = String(G.name || '');
    this.linkedAmmoGroups = [...groupsByCalibre.values()].map((group) => {
      const calibrePattern = String(group.calibre).replace('.', '\\.');
      const countMatch = group.calibre.startsWith('other-') ? null
        : gunName.match(new RegExp('(\\d+)\\s*[×x]\\s*' + calibrePattern + '\\s*mm', 'i'));
      return { ...group, barrels: countMatch ? Math.max(1, Number(countMatch[1]) || 1) : 1, selected: group.indices[0] };
    });
    this.dualPrimary = this.air === 'plane' && (
      this.linkedAmmoGroups.length > 1 || this.linkedAmmoGroups.some((group) => group.barrels > 1)
    );
    this.sel = 0; this.loaded = 0; this.rl = 0; this.mag = G.mag || 0;
    this.sec = this.spec.sec ? { ...this.spec.sec, c: ld && ld[G.ammo.length] != null ? ld[G.ammo.length] : this.spec.sec.c, max: this.spec.sec.c } : null; this.srl = 0;
    this.crewN = this.v.modules.filter((m) => m.kind === 'crew').length;
    this.v.modules.filter((m) => m.kind === 'crew').forEach((m) => {
      m.originalRole = m.role;
      m.stationAssignedAt = 0;
    });
    // Aircraft also have a structural damage pool: enough hits anywhere and the airframe breaks up.
    if (this.air) this.shp = this.shpMax = 45 + this.spec.mass * 12;
    if (this.air) {
      this.q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), this.hd);
      this.vel = new THREE.Vector3(); this.thr = .8;
      this.y = this.air === 'plane' ? hf(this.x, this.z) + 160 : hf(this.x, this.z) + 2;
      this.gearDown = this.air === 'plane'
        ? (typeof o.gearDown === 'boolean' ? o.gearDown : true)
        : false;
      if (this.air === 'plane' && this.v.gear) this.v.gear.forEach((part) => (part.visible = this.gearDown));
      if (this.air === 'plane') {
        this.vel.set(Math.sin(this.hd), 0, Math.cos(this.hd)).multiplyScalar(this.spec.vmax / 3.6 * AIR_SCALE * .75);
        // The aircraft model is built around its centre of gravity; move the
        // simulation position from the old gear-level origin to that CG point.
        const cg = this.worldCgOffset();
        this.x += cg.x; this.y += cg.y; this.z += cg.z;
      }
    }
    this.visualElapsed = 0;
    this.visualWheelLeftSpeed = 0;
    this.visualWheelRightSpeed = 0;
    this.visualWheelTracked = false;
    this.visualSteerAngle = 0;
    this.visualRotorRate = 0;
    this.visualTailRotorRate = 0;
    this.visualPropRate = 0;
    this.place();
  }

  // Cache the gear vertices in aircraft-local space. The contact point is
  // selected again for the current attitude, so tail-wheel and nose-wheel
  // aircraft both rest on whichever wheel is lowest at touchdown.
  findPlaneGearContacts() {
    const root = this.v.root;
    root.updateMatrixWorld(true);
    const rootInverse = root.matrixWorld.clone().invert();
    const points = [];
    const point = new THREE.Vector3();
    for (const part of this.v.gear || []) {
      const positions = part?.geometry?.attributes?.position;
      if (!part?.isMesh || !positions) continue;
      part.updateWorldMatrix(true, false);
      for (let i = 0; i < positions.count; i++) {
        points.push(point.fromBufferAttribute(positions, i)
          .applyMatrix4(part.matrixWorld)
          .applyMatrix4(rootInverse).clone());
      }
    }
    return points;
  }

  // Height of the actual visible surface. The runway mesh is drawn 0.1 m
  // above the terrain height field, so the wheels must use that same surface.
  groundHeightAt(x, z) {
    return hf(x, z) + (onRunway(x, z, -7) ? .125 : 0);
  }

  // World-space offset from the landing-gear ground reference to the aircraft root.
  // Re-evaluate the lowest gear vertex at the current pitch, roll and yaw.
  worldCgOffset(q = this.q, baseX = this.x, baseZ = this.z) {
    if (this.air === 'plane') {
      const rotation = q || new THREE.Quaternion();
      let highestRequiredRoot = -Infinity;
      let contact = null;
      // Check the terrain below every point of the actual landing gear.
      // The highest required root position prevents one wheel clipping into
      // sloped runways or uneven ground while another wheel touches down.
      for (const localPoint of this.gearContactPointsLocal || []) {
        const rotated = localPoint.clone().applyQuaternion(rotation);
        const terrainY = this.groundHeightAt(baseX + rotated.x, baseZ + rotated.z);
        const requiredRootY = terrainY - rotated.y;
        if (requiredRootY > highestRequiredRoot) {
          highestRequiredRoot = requiredRootY;
          contact = rotated;
        }
      }
      if (contact) return contact.negate();
      return new THREE.Vector3(0, this.v.cgOffset?.y || 0, 0);
    }
    return new THREE.Vector3();
  }

  // ── state queries ──
  mods(k) { return this.v.modules.filter((m) => m.kind === k); }
  ok(k) { const l = this.mods(k); return !l.length || l.some((m) => m.hp > 0); }
  crewAlive() { return this.v.modules.filter((m) => m.kind === 'crew' && m.hp > 0); }
  crewAtStation(role) {
    // The explicit crew ID is authoritative after a reassignment. This avoids
    // picking the knocked-out original or another crew member with a matching
    // historical role when the same station is checked again.
    const assignedId = this.crewSwitches?.[role]?.crewId;
    if (Number.isInteger(assignedId)) {
      const assigned = this.v.modules.find((m) => m.kind === 'crew' && m.id === assignedId);
      if (assigned) return assigned;
    }
    const crew = this.v.modules.filter((m) => m.kind === 'crew' && m.role === role);
    return crew.find((m) => m.hp > 0)
      || crew.reduce((latest, m) => !latest || (m.stationAssignedAt || 0) > (latest.stationAssignedAt || 0) ? m : latest, null);
  }
  isCrewSwitching(role) {
    const assigned = this.crewAtStation(role);
    if (!assigned || assigned.hp > 0 || assigned.replacedBy || !this.replacementCrew(role)) return false;
    return this.time - (this.deadT[role] || 0) < 10;
  }
  getCrewSwitchingRoles() {
    return [...new Set(this.v.modules
      .filter((m) => m.kind === 'crew' && m.hp <= 0 && !m.replacedBy)
      .map((m) => m.role))]
      .filter((role) => this.isCrewSwitching(role));
  }
  getCrewReassignedRoles() {
    return [...new Set(this.v.modules.filter((m) => m.kind === 'crew' && m.hp > 0 && m.replacementFor).map((m) => m.replacementFor))];
  }
  replacementCrew(role) {
    const current = this.crewAtStation(role);
    const protectedRoles = role === 'Gunner' ? ['Driver', 'Pilot']
      : role === 'Driver' ? ['Gunner', 'Pilot']
      : ['Driver', 'Pilot'];
    // Only fully healthy crew may transfer to a new station. Yellow/damaged
    // or already reassigned crew must remain where they currently are.
    const available = this.crewAlive().filter((m) =>
      m !== current &&
      m.hp > 0 &&
      !m.replacementFor && !m.reassignedFrom &&
      m.role !== role && !protectedRoles.includes(m.role)
    );
    const priority = role === 'Gunner'
      ? ['Commander', 'Loader', 'Radio operator', 'Machine gunner', 'Instructor']
      : role === 'Driver'
        ? ['Commander', 'Radio operator', 'Loader', 'Machine gunner', 'Instructor']
        : ['Commander', 'Loader', 'Radio operator', 'Machine gunner', 'Instructor'];
    for (const candidateRole of priority) {
      const candidate = available.find((m) => m.role === candidateRole);
      if (candidate) return candidate;
    }
    return available.find((m) => SPARE.includes(m.role)) || null;
  }
  switchCrewStation(role, knockedOut, replacement) {
    if (!knockedOut || !replacement || knockedOut === replacement ||
        knockedOut.hp > 0 || knockedOut.replacedBy ||
        replacement.hp <= 0 ||
        replacement.replacementFor || replacement.reassignedFrom) return false;
    // Finish the exchange: the original crew member returns to the role
    // they held before the handover, at full health. The replacement returns
    // to their own original role and is left at zero health.
    // This prevents both crew members from keeping the same station label.
    const originalRole = String(replacement.originalRole || replacement.reassignedFrom || replacement.role || 'Crew');
    replacement.reassignedFrom = null;
    replacement.replacementFor = null;
    replacement.role = originalRole;
    replacement.nm = originalRole;
    replacement.specs = { ...(replacement.specs || {}), Role: originalRole };
    replacement.stationAssignedAt = this.time;
    replacement.hp = 0;
    replacement.destroyFlashUntil = 0;
    knockedOut.role = role;
    knockedOut.nm = role;
    knockedOut.specs = { ...(knockedOut.specs || {}), Role: role };
    knockedOut.hp = knockedOut.max;
    knockedOut.replacedBy = null;
    knockedOut.stationAssignedAt = this.time;
    knockedOut.crewSwitchStartedAt = 0;
    knockedOut.crewSwitchStartedAtReal = 0;
    this.crewSwitches = this.crewSwitches || {};
    this.crewSwitches[role] = { from: originalRole, crewId: knockedOut.id, time: this.time };
    if (role === 'Driver' && this.mods('engine').some((m) => m.hp > 0) && this.ok('trans')) {
      this.locked = false;
    }
    return true;
  }
  hasCrewRole(role) {
    return this.v.modules.some((m) => m.kind === 'crew' &&
      (m.role === role || m.originalRole === role));
  }
  station(role) {
    const assigned = this.crewAtStation(role);
    // A role that does not exist on this vehicle is not required; a role that
    // has been reassigned away must not silently count as an available station.
    if (!assigned) return !this.hasCrewRole(role);
    if (assigned.hp > 0) return true;
    if (assigned.replacedBy || this.time - (this.deadT[role] || 0) < 10) return false;
    const replacement = this.replacementCrew(role);
    return !!replacement && this.switchCrewStation(role, assigned, replacement);
  }
  canDrive() {
    if (this.air) return this.ok('engine') && this.station('Pilot');
    return this.mods('engine').some((m) => m.hp > 0) && this.ok('trans') && this.station('Driver');
  }
  canOperateMG() {
    // Machine guns use the crew's gunner/pilot station, but are independent
    // of the main cannon's breech and barrel condition.
    const operatorRole = this.hasCrewRole('Gunner') ? 'Gunner'
      : this.hasCrewRole('Pilot') ? 'Pilot' : null;
    return !operatorRole || this.station(operatorRole);
  }
  hasFunctionalWeaponTube(barrelKind = 'barrel', breechKind = 'breech') {
    const barrels = this.mods(barrelKind);
    const breeches = this.mods(breechKind);
    if (!barrels.length && !breeches.length) return true;
    if (!barrels.length) return breeches.some((part) => part.hp > 0);
    return barrels.some((barrel) => barrel.hp > 0 &&
      (!breeches.length || breeches.some((breech) =>
        breech.hp > 0 && (breech.tubeIndex == null || barrel.tubeIndex == null ||
          breech.tubeIndex === barrel.tubeIndex))));
  }
  canFire() {
    if (this.spec.mg?.mount === 'main' && !this.ammo.length) {
      return this.hasFunctionalWeaponTube('mgBarrel', 'mgBreech') && this.canOperateMG();
    }
    if (!this.hasFunctionalWeaponTube('barrel', 'breech')) return false;
    return this.canOperateMG();
  }
  canReload() {
    // Loading is a separate crew task. The loader can continue while the gunner
    // is knocked out; firing itself is still blocked by canFire().
    return this.alive;
  }
  reloadMul() {
    const loader = this.crewAtStation('Loader');
    const loaderUnavailable = this.hasCrewRole('Loader') && (!loader || loader.hp <= 0);
    return (loaderUnavailable ? 2.0 : 1) * (this.crewAlive().length < this.crewN - 1 ? 1.15 : 1);
  }
  travMul() { const d = this.mods('tdrive')[0]; return !d ? 1 : d.hp <= 0 ? .15 : d.hp < d.max * .6 ? .55 : 1; }
  trackBroken(side) { const t = this.v.tracks.find((t) => t.side === side); return t && t.mod.hp <= 0; }
  needsRepair() { return this.fire > 0 || this.v.modules.some((m) => m.kind !== 'crew' && m.hp < m.max); }
  repairDuration(target) {
    if (target === 'fire') return 4;
    const durations = {
      wheel: 5, track: 6, radiator: 6, barrel: 6, mgBarrel: 6, fuel: 6,
      hdrive: 7, tail: 7, trans: 8, breech: 8, mgBreech: 8, ammo: 8,
      launcher: 8, tdrive: 8, engine: 10, wing: 10, rotor: 10
    };
    return durations[target && target.kind] || 7;
  }
  getRepairQueue() {
    const queue = [];
    if (this.fire > 0) queue.push('fire');
    const damaged = this.v.modules.filter((m) => m.kind !== 'crew' && m.hp < m.max);
    damaged.sort((a, b) => this.repairDuration(a) - this.repairDuration(b));
    return queue.concat(damaged);
  }

  // ── damage ──
  damageModule(md, dmg, R) {
    if (md.hp <= 0) { R && R.hits.add(md.id); return; }
    md.hp = Math.max(0, md.hp - dmg); R && R.hits.add(md.id);
    if (md.hp <= 0) md.destroyFlashUntil = performance.now() + 900;
    if (md.hp > 0) { R && R.events.push(md.nm + ' damaged'); return; }
    if (md.kind === 'crew') {
      this.deadT[md.role] = this.time;
      md.crewSwitchStartedAt = this.time;
      md.crewSwitchStartedAtReal = performance.now();
      R && R.events.push(md.nm + ' knocked out');
      return;
    }
    R && R.events.push(md.nm + ' destroyed');
    if (md.kind === 'track') { const t = this.v.tracks.find((t) => t.mod === md); if (t) t.mesh.visible = false; }
    if (md.kind === 'wheel') this.loseWheel(md);
  }
  loseWheel(md) {
    const w = this.v.wheels.find((w) => w.mod === md); if (!w || !w.g.visible) return;
    this.lost[w.side]++;
    w.g.updateMatrixWorld(true);
    // Build a visual-only detached wheel. A normal Object3D.clone() copies userData,
    // but wheel armour userData points to a module whose hitbox points back to the module.
    // That circular reference can throw during Three.js cloning and stop the battle loop.
    const p = new THREE.Vector3(), q = new THREE.Quaternion(), scale = new THREE.Vector3();
    w.g.getWorldPosition(p); w.g.getWorldQuaternion(q); w.g.getWorldScale(scale);
    const rootInv = w.g.matrixWorld.clone().invert(), clone = new THREE.Group();
    w.g.traverse((part) => {
      if (!part.isMesh) return;
      const mesh = new THREE.Mesh(part.geometry, part.material);
      const local = rootInv.clone().multiply(part.matrixWorld);
      local.decompose(mesh.position, mesh.quaternion, mesh.scale);
      mesh.castShadow = part.castShadow; mesh.receiveShadow = part.receiveShadow;
      clone.add(mesh);
    });
    clone.position.copy(p); clone.quaternion.copy(q); clone.scale.copy(scale);
    this.scene.add(clone);
    // Remove every armour raycast surface belonging to this wheel module.
    // This also catches wheel meshes that are not direct children of the spin group.
    md._wheelDetached = true;
    md._wheelDetachedArmor = this.v.armor.filter((part) => part.userData?.armor?.mod === md);
    this.v.armor = this.v.armor.filter((part) => part.userData?.armor?.mod !== md);
    if (w.spin) w.spin.traverse((part) => { if (part.isMesh) part.visible = false; });
    w.g.visible = false;
    const side = new THREE.Vector3(w.side, 0, 0).applyQuaternion(this.g.quaternion);
    const fwd = new THREE.Vector3(Math.sin(this.hd), 0, Math.cos(this.hd));
    this.onDebris && this.onDebris({ m: clone, r: w.r, vel: fwd.multiplyScalar(this.spd).addScaledVector(side, 3 + Math.random() * 2).add(new THREE.Vector3(0, 2.5, 0)), spin: 0, lean: 0, life: 30 });
  }
  restoreWheel(md) {
    const wheel = this.v.wheels.find((item) => item.mod === md);
    if (!wheel) return false;
    const wasHidden = !wheel.g.visible;
    wheel.g.visible = true;
    if (wheel.spin) wheel.spin.traverse((part) => { if (part.isMesh) part.visible = true; });
    if (Array.isArray(md._wheelDetachedArmor)) {
      for (const part of md._wheelDetachedArmor) {
        if (!this.v.armor.includes(part)) this.v.armor.push(part);
      }
      md._wheelDetachedArmor = null;
    }
    md._wheelDetached = false;
    if (wasHidden) this.lost[wheel.side] = Math.max(0, (this.lost[wheel.side] || 0) - 1);
    return true;
  }
  afterHit(R) {
    if (!this.alive) return;
    const dead = (k) => R.hits.size && this.mods(k).some((m) => m.hp <= 0 && R.hits.has(m.id));
    if (dead('ammo') && Math.random() < .72) return this.kill('Ammo rack detonated', R);
    if (dead('launcher') && Math.random() < .3) return this.kill('Missiles detonated', R);
    if (!this.fire && ((dead('fuel') && Math.random() < .6) || (this.mods('engine').some((m) => R.hits.has(m.id)) && Math.random() < .22))) { this.fire = 16; R.events.push('FIRE'); }
    // Vehicles designed for two or more crew are knocked out as soon as
    // fewer than two remain. Single-seat vehicles remain usable until that
    // sole crew member is knocked out.
    const requiredCrew = Math.min(2, this.crewN);
    if (this.crewAlive().length < requiredCrew) return this.kill('Crew knocked out', R);
    if (this.air && !this.station('Pilot')) return this.kill('Pilot killed', R);
    if (this.air === 'heli' && this.mods('rotor').some((m) => m.hp <= 0)) return this.kill('Rotor destroyed', R);
    if (this.air === 'plane' && this.mods('wing').some((m) => m.hp <= 0)) return this.kill('Wing torn off', R);
  }
  detachTurretForAmmoExplosion() {
    const turret = this.v && this.v.tu;
    if (this.air || !turret || !turret.parent || this.turretDetached || !this.onDebris) return;
    this.g.updateMatrixWorld(true);
    turret.updateMatrixWorld(true);
    const world = turret.matrixWorld.clone();
    const inverse = world.clone().invert();
    const position = new THREE.Vector3().setFromMatrixPosition(world);
    const rotation = new THREE.Quaternion().setFromRotationMatrix(world);
    const flying = new THREE.Group();
    // Only the exterior turret shell moves. Internal crew, breech, turret drive
    // and ammo modules are not exterior meshes and stay inside the vehicle.
    const shellParts = (this.v.ext || []).filter((part) => {
      let parent = part.parent;
      while (parent && parent !== turret) parent = parent.parent;
      return parent === turret && part.isMesh && !!part.geometry && part.visible;
    });
    for (const part of shellParts) {
      const mesh = new THREE.Mesh(part.geometry, part.material);
      const relative = inverse.clone().multiply(part.matrixWorld);
      relative.decompose(mesh.position, mesh.quaternion, mesh.scale);
      mesh.castShadow = part.castShadow;
      mesh.receiveShadow = part.receiveShadow;
      flying.add(mesh);
      part.visible = false;
    }
    if (!flying.children.length) return;
    flying.position.copy(position);
    flying.quaternion.copy(rotation);
    this.scene.add(flying);
    // The external turret shell is gone, so remove all turret armour raycasts.
    this.v.armor = this.v.armor.filter((plate) => {
      let parent = plate.parent;
      while (parent && parent !== turret) parent = parent.parent;
      const belongsToTurret = parent === turret || plate.userData?.armor?.frame === 'turret';
      if (!belongsToTurret) return true;
      plate.raycast = () => {};
      plate.userData.detachedTurret = true;
      return false;
    });
    // Keep the turret group and its internal module groups in the vehicle.
    this.turretDetached = true;
    const forward = new THREE.Vector3(Math.sin(this.hd), 0, Math.cos(this.hd));
    const side = new THREE.Vector3(forward.z, 0, -forward.x);
    this.onDebris({
      m: flying, r: 2.1,
      vel: forward.multiplyScalar(1.6).addScaledVector(side, (Math.random() - .5) * 2.2)
        .add(new THREE.Vector3(0, 7.5, 0)),
      spin: 0, lean: 0, yaw: this.hd + (turret.rotation.y || 0), life: 13
    });
  }
  kill(reason, R) {
    if (!this.alive) return;
    this.alive = false; this.deathReason = reason; this.fire = 0; this.fireExtinguishing = false;
    if (/^ammo rack detonated$/i.test(String(reason || '').trim())) this.detachTurretForAmmoExplosion();
    if (R) R.events.push(reason.toUpperCase()), (R.killed = true);
    for (const m of this.v.ext) if (m.material && !m.material.transparent) m.material = burnt;
  }

  // The shortest repair is selected first; each finished part is restored immediately.
  getRepairTarget() { return this.getRepairQueue()[0] || null; }

  // Repair the supplied target, not a second independently selected module.
  // Returns a label of what was fixed or null.
  repairStep(target = this.getRepairTarget()) {
    if (target === 'fire') {
      if (this.fire <= 0) return null;
      this.fire = 0;
      this.fireExtinguishing = false;
      return 'Fire extinguished';
    }
    const m = target && this.v.modules.includes(target) && target.kind !== 'crew' && target.hp < target.max
      ? target
      : null;
    if (!m) return null;
    const k = m.kind;
    m.hp = m.max;
    if (k === 'track') { const t = this.v.tracks.find((t) => t.mod === m); if (t) t.mesh.visible = true; }
    if (k === 'wheel') this.restoreWheel(m);
    if (k === 'engine' || k === 'trans') this.locked = false;
    return m.nm + ' repaired';
  }

  // ── ground physics ──
  drive(dt, inp, world) {
    const S = this.spec, M = S.m, L = this.v.L, W = this.v.W;
    // Accumulate only for cosmetic motion; movement and collision physics remain per-frame.
    this.visualElapsed = Math.min(.35, (Number(this.visualElapsed) || 0) + dt);
    this.visualWheelLeftSpeed = 0;
    this.visualWheelRightSpeed = 0;
    this.visualWheelTracked = false;
    this.visualSteerAngle = Number(this.steerA) || 0;
    this.visualRotorRate = 0;
    this.visualTailRotorRate = 0;
    this.visualPropRate = 0;
    this.time += dt;
    // Complete any eligible takeover automatically after its ten-second delay,
    // so the replacement physically occupies the station before it is used.
    for (const role of ['Gunner', 'Loader', 'Driver', 'Pilot']) {
      const assigned = this.crewAtStation(role);
      if (assigned && assigned.hp <= 0 && this.time - (this.deadT[role] || 0) >= 10) {
        this.station(role);
      }
    }
    if (this.air) return this.fly(dt, inp, world);
    const tracked = M.kind === 'tracked', mass = S.mass * 1000;
    const canDrive = this.alive && this.canDrive() && !this.locked;
    const engHP = this.mods('engine').reduce((a, m) => a + (m.hp > 0 ? (m.hp / m.max > .5 ? 1 : .55) : 0), 0) / Math.max(1, this.mods('engine').length);
    const radOK = this.mods('radiator').filter((m) => m.hp > 0).length / Math.max(1, this.mods('radiator').length);
    const nW = this.v.wheels.filter((w) => w.mod).length / 2 || 1, lost = this.lost[1] + this.lost[-1];
    const wheelF = tracked ? 1 : Math.max(.25, 1 - lost / (nW * 2) * 1.4);
    const vF = S.vmax / 3.6 * wheelF, vR = S.vrev / 3.6 * wheelF;
    const P = S.engine.hp * 745.7 * .62 * engHP * (.7 + .3 * radOK) * (this.fire > 0 ? .6 : 1);
    // A knocked-out driver cannot steer while the vehicle is coasting or waiting for a replacement.
    let thr = canDrive ? inp.thr : 0, steer = canDrive ? inp.steer : 0;

    // Track damage → differential drive.
    const bL = tracked && this.trackBroken(1), bR = tracked && this.trackBroken(-1);
    if (tracked && (bL || bR) && canDrive) {
      if (bL && bR) thr = 0;
      else { steer = (bL ? 1 : -1) * Math.max(Math.abs(thr), Math.abs(steer)) * .7; thr *= .15; }
    }
    // Slope along the heading
    const fx = Math.sin(this.hd), fz = Math.cos(this.hd), k = L * .42, w = W * .42;
    const hF = hf(this.x + fx * k, this.z + fz * k), hB = hf(this.x - fx * k, this.z - fz * k);
    const hLf = hf(this.x + fz * w, this.z - fx * w), hRt = hf(this.x - fz * w, this.z + fx * w);
    const grade = (hF - hB) / (2 * k);
    let a = -GRAV * grade / Math.sqrt(1 + grade * grade);
    const v0 = this.spd;
    const trac = (tracked ? 3.2 : 2.6) * 1.15;
    if (thr > 0) a += this.spd < vF ? Math.min(trac, P / (mass * Math.max(1.5, Math.abs(this.spd)))) * thr * (this.spd < -.3 ? 2 : 1) : -1.5;
    else if (thr < 0) a += this.spd > .3 ? -7.8 * -thr : this.spd > -vR ? -Math.min(trac * .7, P / (mass * Math.max(1.5, Math.abs(this.spd)))) * -thr : 1.5;
    if (inp.brake || (!canDrive && thr === 0 && inp.thr < 0)) a -= Math.sign(this.spd) * 8.4;
    this.spd += a * dt;
    // Rolling resistance (plus engine drag when coasting dead).
    const res = (tracked ? .55 : .3) + (!canDrive ? .45 : 0) + .0008 * this.spd * this.spd;
    this.spd = Math.sign(this.spd) * Math.max(0, Math.abs(this.spd) - res * dt);
    if (thr === 0 && Math.abs(this.spd) < .25 && Math.abs(grade) < .6) this.spd = 0; // brakes hold
    if (this.spd > vF) this.spd += (vF - this.spd) * Math.min(1, dt * 2);
    if (this.spd < -vR) this.spd += (-vR - this.spd) * Math.min(1, dt * 2);
    // Engine dead: may only coast and slow down; once braked to a stop, it stays put.
    if (!this.canDrive() || !this.alive) {
      if (Math.abs(this.spd) > Math.abs(v0)) this.spd = v0;
      if ((inp.brake || inp.thr < 0 || !this.alive) && Math.abs(this.spd) < .3) { this.spd = 0; if (this.alive && !this.canDrive()) this.locked = true; }
      if (this.locked) this.spd = 0;
    }
    this.acc = (this.spd - v0) / Math.max(dt, 1e-3);

    // Steering
    let yt;
    if (tracked) {
      const turnMax = clamp((.35 + S.engine.hp / S.mass * .012) * 1.15, .45, 1.04);
      yt = steer * turnMax * (1 - .45 * Math.min(1, Math.abs(this.spd) / Math.max(1, vF))) * (canDrive || (bL !== bR) ? 1 : 0);
      if (!canDrive) yt *= 0;
    } else {
      const wb = Math.max(1.5, M.axles[M.axles.length - 1] - M.axles[0]);
      this.steerA = steer * .63 * (1 - .55 * Math.min(1, Math.abs(this.spd) / 25));
      yt = this.spd / wb * Math.tan(this.steerA);
      yt += (this.lost[1] - this.lost[-1]) * .02 * this.spd; // dragging a missing wheel pulls the car
    }
    this.yr += (yt - this.yr) * Math.min(1, dt * 5);
    this.hd += this.yr * dt;
    this.move(dt, world, L, W);

    // Terrain alignment with a simple spring suspension.
    const tp = -Math.atan2(hF - hB, 2 * k) + clamp(this.acc * .006, -.05, .05), tr = Math.atan2(hLf - hRt, 2 * w) + (this.lost[1] - this.lost[-1]) * -.05;
    this.pv += ((tp - this.g.rotation.x) * 40 - this.pv * 7) * dt; this.rv += ((tr - this.g.rotation.z) * 40 - this.rv * 7) * dt;
    this.g.rotation.order = 'YXZ';
    this.g.rotation.set(this.g.rotation.x + this.pv * dt, this.hd, this.g.rotation.z + this.rv * dt);
    this.y = (hF + hB + hLf + hRt) / 4 - (lost ? .12 : 0);
    this.place(true);
    // Save wheel / track speeds for a separate staggered visual-only update.
    const vl = this.spd - this.yr * W / 2, vr = this.spd + this.yr * W / 2;
    this.visualWheelLeftSpeed = vl;
    this.visualWheelRightSpeed = vr;
    this.visualWheelTracked = tracked;
    this.visualSteerAngle = Number(this.steerA) || 0;
  }

  move(dt, world, L, W) {
    const nx = clamp(this.x + Math.sin(this.hd) * this.spd * dt, -ARENA, ARENA), nz = clamp(this.z + Math.cos(this.hd) * this.spd * dt, -ARENA, ARENA);
    const blocked = (x, z) => {
      for (const u of world.units) if (u !== this && !u.air && obb(x, z, this.hd, L / 2, W / 2, u.x, u.z, u.hd, u.v.L / 2, u.v.W / 2) && Math.hypot(x - u.x, z - u.z) <= Math.hypot(this.x - u.x, this.z - u.z) + .01) return u;
      for (const o of world.obs) if (o.hp > 0 && Math.hypot(o.x - x, o.z - z) < o.r + W * .5) {
        if (o.k === 'tree' && Math.abs(this.spd) > .65 && this.spec.mass > 5) { world.knock(o, this.x, this.z); this.spd *= .9; continue; }
        // only block moves that go deeper into the obstacle, so you can always back or turn out of it
        if (Math.hypot(o.x - x, o.z - z) <= Math.hypot(o.x - this.x, o.z - this.z) + .01) return o;
      }
      return null;
    };
    if (!blocked(nx, nz)) { this.x = nx; this.z = nz; }
    else { this.spd *= .3; if (Math.abs(this.spd) < .4) this.spd = 0; if (!blocked(nx, this.z)) this.x = nx; else if (!blocked(this.x, nz)) this.z = nz; }
    // Hard rams can leave two vehicles overlapping: push this one back out a little every frame so neither gets stuck.
    for (const u of world.units) if (u !== this && !u.air && obb(this.x, this.z, this.hd, L / 2, W / 2, u.x, u.z, u.hd, u.v.L / 2, u.v.W / 2)) {
      const dx = this.x - u.x, dz = this.z - u.z, d = Math.hypot(dx, dz) || 1, push = Math.min(.25, 6 * dt);
      this.x = clamp(this.x + dx / d * push, -ARENA, ARENA); this.z = clamp(this.z + dz / d * push, -ARENA, ARENA);
    }
  }

  place(keepRot) {
    this.g.position.set(this.x, this.y, this.z);
    if (!keepRot && !this.air) { this.g.rotation.order = 'YXZ'; this.g.rotation.set(0, this.hd, 0); }
    if (this.air) this.g.quaternion.copy(this.q);
  }

  // ── flight ──
  fly(dt, inp, world) {
    const S = this.spec, up = new THREE.Vector3(0, 1, 0);
    const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(this.q), gnd = hf(this.x, this.z);
    const collideWithTree = (fromX, fromY, fromZ, toX, toY, toZ) => {
      const dx = toX - fromX, dz = toZ - fromZ;
      const lengthSq = dx * dx + dz * dz || 1;
      const airRadius = Math.max(1.35, Math.min(3.2, (this.v.W || 5) * .28));
      const airHalfHeight = this.air === 'heli' ? 2.2 : 1.55;
      for (const obstacle of world?.obs || []) {
        if (!obstacle || obstacle.k !== 'tree' || obstacle.hp <= 0) continue;
        const along = clamp(((obstacle.x - fromX) * dx + (obstacle.z - fromZ) * dz) / lengthSq, 0, 1);
        const hitX = fromX + dx * along;
        const hitZ = fromZ + dz * along;
        if (Math.hypot(obstacle.x - hitX, obstacle.z - hitZ) > (obstacle.r || .8) + airRadius) continue;
        const hitY = fromY + (toY - fromY) * along;
        const treeBase = hf(obstacle.x, obstacle.z);
        const treeTop = treeBase + (Number(obstacle.h) || 5);
        if (hitY + airHalfHeight < treeBase || hitY - airHalfHeight > treeTop) continue;
        this.kill('Tree collision');
        return true;
      }
      return false;
    };
    // Once a plane's death explosion has played, keep its position fixed for the kill camera.
    if (this.air === 'plane' && this.exploded) { this.spd = 0; this.vel.set(0, 0, 0); this.place(); return; }
    const ok = this.alive && this.canDrive();
    if (this.air === 'heli') {
      const vmax = S.vmax / 3.6 * HELI_SCALE, tail = this.ok('tail');
      const h = new THREE.Vector3(Math.sin(this.hd), 0, Math.cos(this.hd)), side = new THREE.Vector3(Math.cos(this.hd), 0, -Math.sin(this.hd));
      const tgt = ok ? h.clone().multiplyScalar(inp.thr * vmax * (inp.thr < 0 ? .3 : 1)).addScaledVector(side, (inp.strafe || 0) * vmax * .25) : new THREE.Vector3();
      tgt.y = ok ? (inp.lift || 0) * 9 : -6;
      if (!this.alive) tgt.y = -18;
      const dv = tgt.sub(this.vel); this.vel.addScaledVector(dv, Math.min(1, dt * (ok ? 1.1 : .6)));
      this.hd += ((ok && tail ? inp.steer * 1.1 : 0) + (!tail && this.alive ? 2.2 : 0)) * dt;
      const previousX = this.x, previousY = this.y, previousZ = this.z;
      this.x = clamp(this.x + this.vel.x * dt, -AIR, AIR); this.z = clamp(this.z + this.vel.z * dt, -AIR, AIR); this.y += this.vel.y * dt;
      if (this.alive && collideWithTree(previousX, previousY, previousZ, this.x, this.y, this.z)) {
        this.place();
        return;
      }
      const fl = gnd + 1.6;
      if (this.y < fl) { if (this.vel.y < -9 && this.alive) this.kill('Crashed'); this.y = fl; this.vel.multiplyScalar(.5); this.vel.y = Math.max(0, this.vel.y); }
      this.y = Math.min(this.y, gnd + 220);
      const lf = this.vel.dot(h), ls = this.vel.dot(side);
      this.q.setFromEuler(new THREE.Euler(lf / vmax * .28, this.hd, -ls / vmax * .3 + -inp.steer * .12, 'YXZ'));
      this.spd = this.vel.length();
      this.visualRotorRate = this.alive ? 22 : 4;
      this.visualTailRotorRate = 40;
    } else {
      const vmax = S.vmax / 3.6 * AIR_SCALE, stall = S.vstall / 3.6 * AIR_SCALE;
      this.thr = clamp(this.thr + (inp.thr || 0) * dt * .6, 0, 1);
      if (this.landed) return this.taxi(dt, inp, vmax, stall, gnd, ok);
      let sp = this.vel.length();
      const aMax = vmax * .24;
      // Reduce excessive energy bleed during a steady, powered level flight.
      const levelFlight = 1 - clamp(Math.abs(fwd.y) / .3, 0, 1);
      const dragFactor = .82 - .28 * levelFlight * this.thr;
      const drag = aMax / (vmax * vmax) * dragFactor;
      const thrust = ok ? this.thr * aMax : 0;
      sp += (thrust - drag * sp * sp - GRAV * fwd.y * .82) * dt;
      sp = clamp(sp, stall * .15, vmax);
      const flightForward = new THREE.Vector3(0, 0, 1).applyQuaternion(this.q);
      const flightUp = new THREE.Vector3(0, 1, 0).applyQuaternion(this.q);
      const flightRight = new THREE.Vector3(-1, 0, 0).applyQuaternion(this.q);
      const pitchLoad = 1 / Math.max(.55, Math.cos(Math.asin(clamp(flightForward.y, -.95, .95))));
      const bankAngle = Math.atan2(-flightRight.y, flightUp.y);
      const bankLoad = 1 / Math.max(.42, Math.cos(bankAngle));
      const loadFactor = clamp(Math.max(pitchLoad, bankLoad), 1, 2.7);
      const effectiveStall = stall * Math.sqrt(loadFactor);
      const stallMargin = effectiveStall * 1.08;
      const stallSeverity = clamp((stallMargin - sp) / Math.max(.01, stallMargin - effectiveStall), 0, 1);
      // Hysteresis keeps the stall instructor from flickering at its threshold.
      this.stalling = this.alive && !this.landed &&
        (this.stalling ? sp < stallMargin * 1.12 : sp < stallMargin);
      if (!this.stalling) this.stallRecoveryPitch = null;
      // mouse-aim instructor: bank and pull toward the aim direction
      const inv = this.q.clone().invert(), t = inp.aimDir ? inp.aimDir.clone().applyQuaternion(inv) : new THREE.Vector3(0, 0, 1);
      const off = Math.acos(clamp(t.z, -1, 1));
      let roll = 0, pitch = 0, yaw = 0;
      const manualRoll = clamp(Number(inp.roll) || 0, -1, 1);
      if (this.alive) {
        const want = off > .04 ? Math.atan2(-t.x, Math.max(.05, t.y)) * Math.min(1, off / .25) : 0;
        const lUp = new THREE.Vector3(0, 1, 0).applyQuaternion(this.q), lRight = new THREE.Vector3(-1, 0, 0).applyQuaternion(this.q);
        const curBank = Math.atan2(-lRight.y, lUp.y);
        // Manual A/D input takes full control of the roll axis, so the mouse-flight
        // instructor cannot level the wings halfway through a deliberate roll.
        roll = Math.abs(manualRoll) > .01
          ? manualRoll * 3.4
          : clamp((want * (off > .04 ? 1 : 0) - (off < .25 ? curBank * .5 : 0)) * 3, -2.4, 2.4);
        pitch = -clamp(Math.atan2(t.y, t.z) * 2.2, -1, 1) * Math.min(1, sp / (stall * 1.4));
        yaw = clamp(Math.atan2(t.x, t.z) * 1.2, -.35, .35) + (inp.yaw || 0) * .4;
      } else { roll = 1.6; pitch = .4; }
      const heavyStall = this.stalling ? clamp((stallSeverity - .08) / .92, 0, 1) : 0;
      if (this.stalling) {
        // A shallow stall remains controllable. As airspeed falls farther below
        // the loaded stall speed, lift fades, the aircraft starts descending,
        // and the instructor gently lowers the nose. Pilot input can oppose it.
        const currentPitch = Math.atan2(-flightForward.y, flightUp.y);
        if (!Number.isFinite(this.stallRecoveryPitch)) {
          this.stallRecoveryPitch = Math.max(0, currentPitch);
        }
        // The flight model's positive local-X pitch is nose-down. Let a deep
        // stall try to rotate all the way through the requested 180° recovery arc.
        const recoveryLimit = Math.PI - .025;
        const progress = clamp(this.stallRecoveryPitch, -Math.PI, recoveryLimit);
        const remainingRecovery = Math.max(0, recoveryLimit - Math.max(0, progress));
        const recoveryRate = Math.min(
          heavyStall * (.25 + heavyStall * .7),
          remainingRecovery / Math.max(dt, .001)
        );
        pitch += recoveryRate;
        // Prevent an automatic roll from turning a stall into an uncontrolled spin.
        // A/D remains fully available to the pilot.
        if (Math.abs(manualRoll) <= .01 && heavyStall > .12) {
          roll = clamp(roll, -.6, .6);
        }
        this.stallRecoveryPitch = clamp(progress + pitch * dt, -Math.PI, recoveryLimit);
      }
      const dq = new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch * dt, yaw * dt, roll * dt, 'XYZ'));
      this.q.multiply(dq).normalize();
      const nf = new THREE.Vector3(0, 0, 1).applyQuaternion(this.q);
      // A climb spends kinetic energy; available engine thrust offsets that loss.
      const climbLoad = Math.max(0, nf.y);
      sp = clamp(sp - GRAV * climbLoad * dt * .18 * Math.max(.25, 1 - this.thr), stall * .15, vmax);
      // In a deep stall the airflow can no longer force the velocity to follow
      // the nose. Reduce that alignment and let gravity build a visible descent.
      const airflowAuthority = 1 - heavyStall * .72;
      this.vel.lerp(nf.multiplyScalar(sp), Math.min(1, dt * 3 * airflowAuthority));
      if (this.stalling) this.vel.y -= GRAV * dt * heavyStall * .72;
      if (!this.stalling && this.vel.lengthSq() > 1e-6) this.vel.setLength(sp);
      // Stay in the play area: gently steer back
      if (Math.abs(this.x) > AIR * .9 || Math.abs(this.z) > AIR * .9) { this.outT = (this.outT || 0) + dt; } else this.outT = 0;
      // The simulation position is now the CG; terrain/runway contact is measured
      // below the actual landing gear, not below the centre of the airframe.
      const cgBeforeMove = this.worldCgOffset();
      const gearXBeforeMove = this.x - cgBeforeMove.x, gearZBeforeMove = this.z - cgBeforeMove.z;
      const gearGroundBeforeMove = this.groundHeightAt(gearXBeforeMove, gearZBeforeMove);
      const heightAboveRunwayBeforeMove = this.y - (gearGroundBeforeMove + cgBeforeMove.y);
      // Flare braking is for descending approaches only. Applying it during a
      // positive climb was slowing take-off and keeping the aircraft pressed down.
      if (this.alive && this.gearDown && this.vel.y < -.25 &&
          onRunway(gearXBeforeMove, gearZBeforeMove, 30) &&
          heightAboveRunwayBeforeMove < 14) {
        this.vel.y = Math.max(this.vel.y, -3);
        sp = Math.min(sp, Math.max(stall * 1.3, sp - dt * 8));
        const currentSpeed = this.vel.length();
        if (currentSpeed > sp && currentSpeed > .001) this.vel.setLength(sp);
      }
      const previousX = this.x, previousY = this.y, previousZ = this.z;
      this.x += this.vel.x * dt; this.z += this.vel.z * dt; this.y += this.vel.y * dt;
      this.x = clamp(this.x, -AIR, AIR); this.z = clamp(this.z, -AIR, AIR);
      if (this.alive && collideWithTree(previousX, previousY, previousZ, this.x, this.y, this.z)) {
        this.place();
        return;
      }
      const cgAtContact = this.worldCgOffset();
      const gearX = this.x - cgAtContact.x, gearZ = this.z - cgAtContact.z;
      const gearGround = this.groundHeightAt(gearX, gearZ);
      const gearRunway = onRunway(gearX, gearZ, 22);
      if (this.y <= gearGround + cgAtContact.y + .55) {
        const nose = new THREE.Vector3(0, 0, 1).applyQuaternion(this.q);
        const lUp = new THREE.Vector3(0, 1, 0).applyQuaternion(this.q);
        const actualLandingSpeed = Math.hypot(this.vel.x, this.vel.z);
        // Forgiving runway contact: small approach-speed or attitude errors no longer destroy the aircraft.
        const landingSpeedLimit = gearRunway ? stall * 2.8 : stall * 2.45;
        const descentLimit = gearRunway ? -16 : -14.5;
        if (this.alive && this.gearDown && this.vel.y > descentLimit &&
            nose.y > -.58 && lUp.y > .18 && actualLandingSpeed < landingSpeedLimit) {
          this.landed = true;
          this.y = gearGround + cgAtContact.y + .025;
          this.spd = actualLandingSpeed;
          this.hd = Math.atan2(nose.x, nose.z);
          this.vel.y = 0;
          this.vel.x = Math.sin(this.hd) * this.spd;
          this.vel.z = Math.cos(this.hd) * this.spd;
          this.place();
          return;
        }
        this.y = gearGround + cgAtContact.y + .12;
        if (this.alive) this.kill(gearRunway
          ? (this.gearDown ? 'Hard landing' : 'Belly landing – gear was up')
          : 'Hard ground landing');
        this.vel.multiplyScalar(.2);
      }
      this.y = Math.min(this.y, 900);
      this.spd = this.vel.length();
      const e = new THREE.Euler().setFromQuaternion(this.q, 'YXZ'); this.hd = e.y;
      this.visualPropRate = this.alive ? 20 + this.thr * 40 : 3;
    }
    this.place();
  }

  // Plane on the ground: roll along the heading, brake with low throttle, steer with the mouse or A/D,
  // and take off by speeding past the stall speed and pulling the nose up.
  taxi(dt, inp, vmax, stall, gnd, ok) {
    const aMax = vmax * .24;
    this.stalling = false;
    let sp = this.spd;
    const runwayBeforeMove = onRunway(this.x, this.z, 30);
    const rollingDrag = runwayBeforeMove ? .6 : 1.15;
    sp += ((ok ? this.thr * aMax * 1.1 : 0) - (this.thr < .2 ? 7 : rollingDrag) - .002 * sp * sp) * dt;
    sp = Math.max(0, sp);
    const aim = inp.aimDir || new THREE.Vector3(Math.sin(this.hd), 0, Math.cos(this.hd));
    const want = Math.atan2(aim.x, aim.z), turn = clamp(wrapA(want - this.hd), -1, 1) * Math.min(1, sp / 6) * .9 - (inp.roll || 0) * .6;
    if (this.alive) this.hd += turn * dt;
    this.x = clamp(this.x + Math.sin(this.hd) * sp * dt, -AIR, AIR);
    this.z = clamp(this.z + Math.cos(this.hd) * sp * dt, -AIR, AIR);
    const lift = sp > stall * (runwayBeforeMove ? 1.05 : 1.22) && aim.y > .04 && ok;
    this.q.setFromEuler(new THREE.Euler(
      -(this.v.root.userData.restPitch || 0) * Math.max(0, 1 - sp / stall) - (lift ? .12 : 0),
      this.hd, 0, 'YXZ'
    ));
    const cg = this.worldCgOffset();
    const gearX = this.x - cg.x, gearZ = this.z - cg.z;
    const g2 = this.groundHeightAt(gearX, gearZ);
    this.y = g2 + cg.y;
    if (!onRunway(gearX, gearZ, 30)) {
      // Grass and ordinary terrain add rolling resistance, but must not clamp
      // a landed aircraft to zero speed or prevent it from accelerating again.
      this.y = g2 + cg.y + .025;
    }
    this.vel.set(Math.sin(this.hd), 0, Math.cos(this.hd)).multiplyScalar(sp);
    this.spd = sp;
    if (lift) { this.landed = false; this.y = g2 + 1.5 + cg.y; this.vel.y = 3; }
    this.gearDown = true;
    if (this.v.gear) this.v.gear.forEach((part) => (part.visible = true));
    this.visualPropRate = this.alive ? 10 + this.thr * 40 : 0;
    this.place();
  }

  // ── weapons ──
  aim(pt, dt, hiOverride, aimDirection = null) {
    if (!this.alive || this.air === 'plane' || this.spec.gun?.fixed) return;
    const S = this.spec, G = S.gun;
    const operatorRole = this.hasCrewRole('Gunner') ? 'Gunner'
      : this.air === 'heli' && this.hasCrewRole('Pilot') ? 'Pilot' : null;
    if (operatorRole && !this.station(operatorRole)) {
      this.playerTurretYawVelocity = 0;
      this.playerTurretPitchVelocity = 0;
      return;
    }
    this.g.updateMatrixWorld(true);
    const turretOrigin = this.v.tu.getWorldPosition(new THREE.Vector3());
    const dx = pt.x - turretOrigin.x, dz = pt.z - turretOrigin.z;
    const dd = Math.hypot(dx, dz), dh = pt.y - turretOrigin.y;
    let want = Math.atan2(dx, dz);
    const playerMechanicalAim = this.isPlayer && !this.air;
    let playerRootInverse = null;
    let playerAimLocalDirection = null;
    const playerAimObject = this.v.muzzle || this.v.gp;
    // Very close camera-ray hits can sit behind the gun muzzle in third person.
    // Solving muzzle-to-hitpoint parallax in that case would turn the turret
    // backwards. For those near hits, keep the gun on the camera's forward ray.
    let playerAimPoint = pt;
    if (this.isPlayer && playerAimObject && pt && pt.isVector3 &&
        aimDirection && aimDirection.isVector3 && aimDirection.lengthSq() > 1e-8) {
      const muzzlePosition = playerAimObject.getWorldPosition(new THREE.Vector3());
      const viewForward = aimDirection.clone().normalize();
      const forwardDepth = playerAimPoint.clone().sub(muzzlePosition).dot(viewForward);
      const minimumForwardAimDepth = 12;
      if (forwardDepth < minimumForwardAimDepth) {
        playerAimPoint = muzzlePosition.addScaledVector(viewForward, minimumForwardAimDepth);
      }
    }
    if (playerMechanicalAim && this.v.gp && playerAimObject && pt && pt.isVector3) {
      playerRootInverse = this.g.getWorldQuaternion(new THREE.Quaternion()).invert();
      // Solve from the actual muzzle position to the world point beneath the
      // screen-centre reticle. The camera and muzzle are offset in third person,
      // so a merely parallel camera ray leaves a visible parallax error.
      const minPitch = G.dep[0] * Math.PI / 180;
      let candidateYaw = this.ty, candidatePitch = this.gpit;
      for (let i = 0; i < 8; i++) {
        this.v.tu.rotation.y = candidateYaw - this.hd;
        this.v.gp.rotation.x = -candidatePitch;
        this.g.updateMatrixWorld(true);
        const muzzlePosition = playerAimObject.getWorldPosition(new THREE.Vector3());
        const localDirection = playerAimPoint.clone().sub(muzzlePosition).applyQuaternion(playerRootInverse);
        const horizontalDistance = Math.hypot(localDirection.x, localDirection.z);
        if (horizontalDistance > .05) {
          candidateYaw = wrapA(this.hd + Math.atan2(localDirection.x, localDirection.z));
        }
        candidatePitch = clamp(
          Math.atan2(localDirection.y, Math.max(.05, horizontalDistance)),
          minPitch,
          G.dep[1] * Math.PI / 180
        );
      }
      want = candidateYaw;
      this.v.tu.rotation.y = this.ty - this.hd;
      this.v.gp.rotation.x = -this.gpit;
      this.g.updateMatrixWorld(true);
    }
    const rate = (Math.max(24, S.trav * 2) * Math.PI / 180) * this.travMul();
    // Gunner availability is enforced above. No half-speed emergency turret
    // control remains while the gunner is knocked out.
    const maxAimSpeed = playerMechanicalAim
      ? Math.max(5, Number(S.trav) || 18) * Math.PI / 180 * this.travMul()
      : 0;
    const maxAimAccel = playerMechanicalAim
      ? Math.max(25 * Math.PI / 180, maxAimSpeed * 7)
      : 0;
    const stepMechanicalAxis = (error, velocity, settleAngle = 0.002, settleSpeed = 0.012) => {
      // Settle cleanly once the gun is effectively on the sight centre.
      // Horizontal yaw uses a tighter tolerance to remove the small left/right offset;
      // vertical pitch keeps its previous tolerance unchanged.
      if (Math.abs(error) <= settleAngle && Math.abs(velocity) <= settleSpeed) {
        return { delta: error, velocity: 0 };
      }

      const acceleration = clamp(error * 25 - velocity * 10, -maxAimAccel, maxAimAccel);
      const nextVelocity = clamp(velocity + acceleration * dt, -maxAimSpeed, maxAimSpeed);
      const delta = nextVelocity * dt;
      const isMovingTowardTarget = Math.sign(delta) === Math.sign(error);
      return isMovingTowardTarget && Math.abs(delta) >= Math.abs(error)
        ? { delta: error, velocity: 0 }
        : { delta, velocity: nextVelocity };
    };

    if (playerMechanicalAim) {
      const yawMotion = stepMechanicalAxis(
        wrapA(want - this.ty),
        Number(this.playerTurretYawVelocity) || 0,
        0.00025,
        0.001
      );
      this.playerTurretYawVelocity = yawMotion.velocity;
      this.ty += yawMotion.delta;
    } else {
      this.ty += clamp(wrapA(want - this.ty), -rate * dt, rate * dt);
    }
    // Apply the new player turret yaw before measuring gun-pivot height and range.
    // The pitch solver then follows the exact point where the barrel rotates.
    if (playerMechanicalAim) {
      this.v.tu.rotation.y = this.ty - this.hd;
      this.g.updateMatrixWorld(true);
    }
    const pitchOrigin = new THREE.Vector3();
    let pitchDd, pitchDh;
    if (playerMechanicalAim && playerAimLocalDirection) {
      // Keep pitch on the same stable sight ray as yaw.
      pitchDd = Math.hypot(playerAimLocalDirection.x, playerAimLocalDirection.z);
      pitchDh = playerAimLocalDirection.y;
    } else if (playerMechanicalAim && playerAimObject && playerRootInverse) {
      playerAimObject.getWorldPosition(pitchOrigin);
      const localDirection = pt.clone().sub(pitchOrigin).applyQuaternion(playerRootInverse);
      pitchDd = Math.hypot(localDirection.x, localDirection.z);
      pitchDh = localDirection.y;
    } else {
      pitchOrigin.copy(turretOrigin);
      const pitchDx = pt.x - pitchOrigin.x, pitchDz = pt.z - pitchOrigin.z;
      pitchDd = Math.hypot(pitchDx, pitchDz);
      pitchDh = pt.y - pitchOrigin.y;
    }
    const am = this.curAmmo() || { t: 'MG' }, vel = SHELL[am.t].v;
    if (this.air === 'heli') {
      // Player helicopter aiming converges from the actual muzzle to the
      // screen-centre world point. AI helicopters keep their existing solver.
      const tu = this.v.tu, par = tu.parent;
      par.updateMatrixWorld(true);
      let yaw, pit;
      const playerHeliAim = this.isPlayer && pt && pt.isVector3 && this.v.muzzle;
      if (playerHeliAim) {
        const parentRotation = par.getWorldQuaternion(new THREE.Quaternion()).invert();
        let candidateYaw = tu.rotation.y, candidatePitch = this.gpit;
        const lo = G.dep[0] * Math.PI / 180, hi = G.dep[1] * Math.PI / 180;
        // Let the helicopter door gun traverse from directly ahead to directly behind.
        const heliPitchLimit = 15 * Math.PI / 180;
        const aimPitchMin = Math.max(lo, -heliPitchLimit);
        const aimPitchMax = Math.min(hi, heliPitchLimit);
        candidatePitch = clamp(candidatePitch, aimPitchMin, aimPitchMax);
        for (let i = 0; i < 10; i++) {
          tu.rotation.y = candidateYaw;
          this.v.gp.rotation.x = -candidatePitch;
          this.g.updateMatrixWorld(true);
          const muzzlePosition = this.v.muzzle.getWorldPosition(new THREE.Vector3());
          const localDirection = playerAimPoint.clone().sub(muzzlePosition).applyQuaternion(parentRotation);
          const horizontalDistance = Math.hypot(localDirection.x, localDirection.z);
          const wrappedYaw = Math.atan2(localDirection.x, localDirection.z);
          candidateYaw += wrapA(wrappedYaw - candidateYaw);
          candidatePitch = clamp(
            Math.atan2(localDirection.y, Math.max(.05, horizontalDistance)),
            aimPitchMin,
            aimPitchMax
          );
        }
        yaw = candidateYaw;
        // Re-measure pitch after applying the current traverse step so the
        // displayed barrel and its next movement are based on the same point.
        // The helicopter gun mount uses its vehicle's traverse drive instead
        // of snapping to the camera direction.
        const heliDriveRate = Math.max(540, Number(S.trav) || 0) * Math.PI / 180;
        const currentYaw = Number.isFinite(tu.rotation.y) ? tu.rotation.y : 0;
        // Keep yaw continuous through the rear-facing ±180° boundary. Clamping
        // the absolute angle here makes the gun stick when it crosses that point.
        tu.rotation.y = currentYaw
          + clamp(wrapA(yaw - currentYaw), -heliDriveRate * dt, heliDriveRate * dt);
        this.g.updateMatrixWorld(true);
        const muzzlePosition = this.v.muzzle.getWorldPosition(new THREE.Vector3());
        const localDirection = playerAimPoint.clone().sub(muzzlePosition).applyQuaternion(parentRotation);
        pit = Math.atan2(localDirection.y, Math.max(.05, Math.hypot(localDirection.x, localDirection.z)));
      } else {
        const lp = par.worldToLocal(pt.clone()).sub(tu.position);
        yaw = Math.atan2(lp.x, lp.z);
        pit = Math.atan2(lp.y, Math.hypot(lp.x, lp.z));
        const sp = solvePitch(dd, dh, vel, false);
        if (!SHELL[am.t].guided && isFinite(sp)) pit += sp - Math.atan2(dh, dd);
        const hr = Math.max(60, S.trav) * Math.PI / 180 * this.travMul();
        tu.rotation.y += clamp(wrapA(yaw - tu.rotation.y), -hr * dt, hr * dt);
      }
      const lo = G.dep[0] * Math.PI / 180, hi = G.dep[1] * Math.PI / 180;
      const heliPitchLimit = 15 * Math.PI / 180;
      const wantedPitch = clamp(
        pit,
        playerHeliAim ? Math.max(lo, -heliPitchLimit) : lo,
        playerHeliAim ? Math.min(hi, heliPitchLimit) : hi
      );
      const pitchDriveRate = playerHeliAim
        ? 15 * Math.PI / 180 * this.travMul()
        : 2.5;
      this.gpit += clamp(wantedPitch - this.gpit, -pitchDriveRate * dt, pitchDriveRate * dt);
      this.v.gp.rotation.x = -this.gpit;
      this.ty = this.hd + tu.rotation.y;
      this.aimErr = Math.abs(wrapA(yaw - tu.rotation.y)) + Math.abs(wantedPitch - this.gpit);
      return;
    }
    // Player-controlled guns follow the sight's direct line; do not add ballistic elevation that lifts the barrel while aiming.
    // AI guns keep the ballistic solver so their firing behaviour is unchanged.
    let p = (playerMechanicalAim || SHELL[am.t].guided)
      ? Math.atan2(pitchDh, pitchDd)
      : solvePitch(dd, dh, vel, G.hi || hiOverride);
    const rel = this.ty - this.hd;
    const hp = this.air ? 0 : (-this.g.rotation.x) * Math.cos(rel) + this.g.rotation.z * Math.sin(rel);
    const lo = G.dep[0] * Math.PI / 180, hi = G.dep[1] * Math.PI / 180;
    // Restore the original direct sight-line aim: no extra elevation trim
    // and no target selection or tracking.
    const local = clamp(
      playerMechanicalAim ? p : p - hp,
      Math.max(lo, this.minPitch(rel)),
      hi
    );
    if (playerMechanicalAim) {
      const pitchMotion = stepMechanicalAxis(
        local - this.gpit,
        Number(this.playerTurretPitchVelocity) || 0
      );
      this.playerTurretPitchVelocity = pitchMotion.velocity;
      this.gpit += pitchMotion.delta;
    } else {
      this.gpit += clamp(local - this.gpit, -dt * 1.6, dt * 1.6);
    }
    this.v.tu.rotation.y = this.air === 'heli' ? this.ty - this.hd : rel;
    this.v.gp.rotation.x = -this.gpit;
    this.aimErr = Math.abs(wrapA(want - this.ty));
  }
  // Lowest gun pitch at a turret angle where the barrel still clears the hull (driver cab, glacis, deck boxes).
  // Worked out once per 10° of turret traverse from the model itself and cached.
  minPitch(rel) {
    const G = this.spec.gun, M = this.spec.m; if (this.air || !M.gun || !(M.gun.len > 0)) return -1;
    const step = Math.PI / 18, k = Math.round(wrapA(rel) / step); this._mp = this._mp || {};
    if (this._mp[k] !== undefined) return this._mp[k];
    const v = this.v, meshes = v.armor.filter((m) => m.userData.armor.frame !== 'turret' && !m.userData.armor.mod);
    const ty0 = v.tu.rotation.y, gx0 = v.gp.rotation.x, RC = new THREE.Raycaster(), o = new THREE.Vector3(), q = new THREE.Quaternion(), d = new THREE.Vector3();
    const lo = G.dep[0] * Math.PI / 180, hi = G.dep[1] * Math.PI / 180; let res = lo;
    v.tu.rotation.y = k * step;
    for (let pp = lo; pp <= hi; pp += .02) {
      v.gp.rotation.x = -pp; this.g.updateMatrixWorld(true);
      v.gp.getWorldPosition(o); v.gp.getWorldQuaternion(q); d.set(0, 0, 1).applyQuaternion(q);
      RC.set(o.addScaledVector(d, .45), d); RC.far = M.gun.len + .2;
      if (!RC.intersectObjects(meshes, false).length) { res = pp; break; }
      res = pp;
    }
    v.tu.rotation.y = ty0; v.gp.rotation.x = gx0; this.g.updateMatrixWorld(true);
    return (this._mp[k] = res);
  }
  nextAmmoIndex(afterIndex = this.loaded) {
    const count = this.ammo.length;
    if (!count) return -1;
    const start = Number.isInteger(afterIndex) ? afterIndex : -1;
    for (let step = 1; step <= count; step++) {
      const index = ((start + step) % count + count) % count;
      if (this.ammo[index] && this.ammo[index].c > 0) return index;
    }
    return -1;
  }
  curAmmo() {
    if (this.dualPrimary) {
      const group = this.linkedAmmoGroups.find((entry) => entry.indices.some((i) => this.ammo[i].c > 0));
      if (group) return this.ammo[group.selected] || this.ammo[group.indices[0]];
    }
    return this.ammo.find((a) => a.c > 0) || this.ammo[this.loaded] || this.ammo[0] || this.mg;
  }
  totalAmmo() { return this.ammo.reduce((a, b) => a + b.c, 0) + (this.mg ? this.mg.c : 0); }
  select(i) {
    if (this.dualPrimary) {
      if (i < 0 || i >= this.ammo.length || this.ammo[i].c <= 0) return false;
      const group = this.linkedAmmoGroups.find((entry) => entry.indices.includes(i));
      if (!group) return false;
      group.selected = i; this.sel = this.loaded = i; return true;
    }
    if (i === this.sel || i >= this.ammo.length || this.ammo[i].c <= 0) return false;
    if (!this.canReload()) return false;
    const G = this.spec.gun; this.sel = i;
    if (G.mag) { if (this.mag < G.mag) return 'Finish the belt first'; this.loaded = i; return true; }
    this.loaded = i; this.rl = G.reload * this.reloadMul(); return true;
  }
  // Returns one shell descriptor, an array for linked aircraft cannon belts, or null.
  tryFire() {
    const G = this.spec.gun;
    // A vehicle whose only primary weapon is a main-mounted machine gun (e.g. BRDM-2)
    // fires it with the main trigger, not the secondary-machine-gun key.
    // Aircraft machine guns are part of the aircraft's primary gun battery.
    if ((this.air === 'plane' || this.spec.mg?.mount === 'main') && !this.ammo.length) return this.tryFireMG();
    if (!this.alive || !this.ammo.length || this.rl > 0 || !this.canFire()) return null;
    if (this.dualPrimary) {
      const ready = [];
      for (const group of this.linkedAmmoGroups) {
        let index = group.selected;
        if (!this.ammo[index] || this.ammo[index].c <= 0) {
          index = group.indices.find((i) => this.ammo[i].c > 0);
          if (index == null) continue;
          group.selected = index;
        }
        ready.push({ group, index, ammo: this.ammo[index], count: Math.min(group.barrels, this.ammo[index].c) });
      }
      if (!ready.length) return null;
      const totalBarrels = ready.reduce((sum, item) => sum + item.count, 0);
      const wingSpan = this.spec.m?.wing?.span || this.v.W || 8;
      const spacing = totalBarrels > 1 ? wingSpan * .72 / (totalBarrels - 1) : 0;
      const right = new THREE.Vector3(1, 0, 0).applyQuaternion(this.g.quaternion);
      const shots = [];
      let barrelIndex = 0;
      for (const item of ready) for (let barrel = 0; barrel < item.count; barrel++) {
        item.ammo.c--;
        const shot = this.muzzleShot(item.ammo, this.v.muzzle);
        shot.pos.addScaledVector(right, (barrelIndex - (totalBarrels - 1) / 2) * spacing);
        shots.push(shot); barrelIndex++;
      }
      // Move an exhausted aircraft belt to the next available type in the same calibre group.
      for (const item of ready) {
        if (item.ammo.c > 0) continue;
        const position = item.group.indices.indexOf(item.index);
        let next = -1;
        for (let step = 1; step <= item.group.indices.length; step++) {
          const candidate = item.group.indices[(position + step) % item.group.indices.length];
          if (this.ammo[candidate]?.c > 0) { next = candidate; break; }
        }
        if (next >= 0) {
          item.group.selected = next;
          if (this.sel === item.index) this.sel = this.loaded = next;
        }
      }
      const ammoAvailable = this.ammo.some((item) => item.c > 0);
      if (!ammoAvailable) {
        this.rl = 0;
        if (G.mag) this.mag = 0;
      } else if (G.mag) {
        this.mag--;
        this.rl = 1 / G.rof;
        if (this.mag <= 0) { this.mag = G.mag; this.rl = G.reload * this.reloadMul(); }
      } else if (G.rof && !G.reload) this.rl = 1 / G.rof;
      else this.rl = G.reload * this.reloadMul();
      return shots;
    }
    let index = Number.isInteger(this.loaded) ? this.loaded : 0;
    let a = this.ammo[index];
    if (!a || a.c <= 0) {
      index = this.nextAmmoIndex(index);
      if (index < 0) {
        this.rl = 0;
        if (G.mag) this.mag = 0;
        return null;
      }
      this.loaded = this.sel = index;
      a = this.ammo[index];
    }
    a.c--;
    if (a.c <= 0) {
      const next = this.nextAmmoIndex(index);
      if (next < 0) {
        // No primary rounds remain: do not start a reload cycle for an empty weapon.
        this.rl = 0;
        if (G.mag) this.mag = 0;
      } else {
        // Switch immediately to the next available shell and load that type.
        this.loaded = this.sel = next;
        if (G.mag) {
          this.mag = G.mag;
          this.rl = G.reload * this.reloadMul();
        } else if (G.rof && !G.reload) this.rl = 1 / G.rof;
        else this.rl = G.reload * this.reloadMul();
      }
    } else if (G.mag) {
      this.mag--;
      this.rl = 1 / G.rof;
      if (this.mag <= 0) {
        this.mag = G.mag;
        this.rl = G.reload * this.reloadMul();
        // A belt change requested while firing takes effect for this reload.
        this.loaded = this.sel;
      }
    } else if (G.rof && !G.reload) this.rl = 1 / G.rof;
    else {
      this.rl = G.reload * this.reloadMul();
      this.loaded = this.ammo[this.sel].c > 0 ? this.sel : this.loaded;
    }
    return this.muzzleShot(a, this.v.muzzle);
  }
  tryFireMG() {
    if (!this.mg || !this.alive || this.mg.c <= 0 || this.mgRl > 0 ||
        !this.hasFunctionalWeaponTube('mgBarrel', 'mgBreech')) return null;
    // The machine gun remains operable when the main cannon's breech/barrel
    // is destroyed, while still requiring its normal crew-control station.
    if (this.air !== 'plane' && !this.canOperateMG()) return null;
    const aircraftBattery = this.air === 'plane';
    const countMatch = aircraftBattery ? this.mg.name.match(/(\d+)\s*[×x]/i) : null;
    const barrels = countMatch ? Math.max(1, Number(countMatch[1]) || 1) : 1;
    const count = Math.min(barrels, this.mg.c);
    this.mg.c -= count;
    this.mgRl = 1 / Math.max(1, this.mg.rof || 12);
    const descriptor = { t: 'MG', n: this.mg.name, pen: this.mg.pen };
    if (!aircraftBattery || count === 1) return this.muzzleShot(descriptor, this.v.mgMuzzle || this.v.muzzle);
    const span = this.spec.m?.wing?.span || this.v.W || 8;
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(this.g.quaternion);
    const shots = [];
    for (let i = 0; i < count; i++) {
      const shot = this.muzzleShot(descriptor, this.v.mgMuzzle || this.v.muzzle);
      shot.pos.addScaledVector(right, (i - (count - 1) / 2) * span * .055);
      shots.push(shot);
    }
    return shots;
  }
  tryFireSec() {
    if (!this.sec || !this.alive || this.sec.c <= 0 || this.srl > 0) return null;
    if (this.air !== 'plane' && !this.canFire()) return null;
    this.sec.c--; this.srl = this.sec.reload;
    const s = this.muzzleShot({ t: this.sec.t, n: this.sec.name, pen: this.sec.pen }, this.v.muzzle);
    if (this.air) { s.pos.addScaledVector(new THREE.Vector3(1, 0, 0).applyQuaternion(this.g.quaternion), (this.sec.c % 2 ? 1 : -1) * 2.2); }
    if (this.air === 'heli') s.dir = new THREE.Vector3(0, 0, 1).applyQuaternion(this.v.gp.getWorldQuaternion(new THREE.Quaternion()));
    return s;
  }
  muzzleShot(a, obj) {
    this.g.updateMatrixWorld(true);
    const pos = new THREE.Vector3(), q = new THREE.Quaternion();
    obj.getWorldPosition(pos); obj.getWorldQuaternion(q);
    const dir = new THREE.Vector3(0, 0, 1).applyQuaternion(q);
    // The player's shots follow the barrel exactly; AI keeps its small spread for balance.
    if (!this.isPlayer) {
      const spread = SHELL[a.t].small ? .006 : .0015;
      dir.x += (Math.random() - .5) * spread;
      dir.y += (Math.random() - .5) * spread;
    }
    dir.normalize();
    const v = SHELL[a.t].v + (this.air === 'plane' ? this.spd : 0);
    return { pos, dir, a, v, from: this };
  }
  animateAirVisuals(dt) {
    if (!this.v || !Number.isFinite(dt) || dt <= 0) return;
    if (this.air === 'heli') {
      if (this.v.rotor) this.v.rotor.rotation.y += dt * (this.alive ? 22 : 4);
      if (this.v.tailRotor) this.v.tailRotor.rotation.x += dt * 40;
    } else if (this.air === 'plane' && this.v.prop) {
      this.v.prop.rotation.z += dt * (this.alive ? 20 + Math.max(0, Number(this.thr) || 0) * 40 : 3);
    }
  }

  // Rendering-only motion. Called at a distance-aware cadence by the battle renderer.
  // This never changes vehicle position, collisions, suspension, or AI state.
  animateDriveVisuals() {
    const elapsed = Math.min(.35, Math.max(0, Number(this.visualElapsed) || 0));
    if (!this.v || elapsed <= 0) return;
    this.visualElapsed = 0;

    if (this.air === 'heli') {
      if (this.v.rotor) this.v.rotor.rotation.y += elapsed * (Number(this.visualRotorRate) || 0);
      if (this.v.tailRotor) this.v.tailRotor.rotation.x += elapsed * (Number(this.visualTailRotorRate) || 0);
      return;
    }
    if (this.air === 'plane') {
      if (this.v.prop) this.v.prop.rotation.z += elapsed * (Number(this.visualPropRate) || 0);
      return;
    }

    const leftSpeed = Number(this.visualWheelLeftSpeed) || 0;
    const rightSpeed = Number(this.visualWheelRightSpeed) || 0;
    const tracked = !!this.visualWheelTracked;
    for (const wheel of this.v.wheels || []) {
      if (!wheel || (!this.alive && tracked)) continue;
      if (tracked && this.trackBroken(wheel.side)) continue;
      const speed = tracked ? (wheel.side > 0 ? leftSpeed : rightSpeed) : (Number(this.spd) || 0);
      if (wheel.spin && Number(wheel.r) > 0) wheel.spin.rotation.x += speed * elapsed / wheel.r;
      if (wheel.steer && wheel.g) {
        wheel.g.rotation.y = (Number(this.visualSteerAngle) || 0) * (wheel.z > 0 ? 1 : -1);
      }
    }
    for (const track of this.v.tracks || []) {
      if (track.tex) track.tex.offset.x -= (track.side > 0 ? leftSpeed : rightSpeed) * elapsed * 5.5;
    }
  }
  tick(dt) {
    // The reload timer pauses completely until the Gunner and any required
    // Loader are back at their stations.
    if (this.canReload()) this.rl = Math.max(0, this.rl - dt);
    this.srl = Math.max(0, this.srl - dt); this.mgRl = Math.max(0, this.mgRl - dt);
    if (this.fire > 0 && this.alive) {
      // Keep the vehicle alive while the extinguisher is actively working.
      // The engine still takes fire damage until the extinguishing finishes.
      if (!this.fireExtinguishing) this.fire -= dt;
      const e = this.mods('engine')[0]; if (e && e.hp > 0) e.hp = Math.max(0, e.hp - dt * 3);
      if (this.fire <= 0) this.kill('Burned out');
    }
  }
}

function obb(ax, az, ah, al, aw, bx, bz, bh, bl, bw) {
  const dx = bx - ax, dz = bz - az;
  for (const [x, z] of [[Math.sin(ah), Math.cos(ah)], [Math.cos(ah), -Math.sin(ah)], [Math.sin(bh), Math.cos(bh)], [Math.cos(bh), -Math.sin(bh)]]) {
    const d = Math.abs(dx * x + dz * z);
    const ra = al * Math.abs(Math.sin(ah) * x + Math.cos(ah) * z) + aw * Math.abs(Math.cos(ah) * x - Math.sin(ah) * z);
    const rb = bl * Math.abs(Math.sin(bh) * x + Math.cos(bh) * z) + bw * Math.abs(Math.cos(bh) * x - Math.sin(bh) * z);
    if (d > ra + rb) return false;
  }
  return true;
}
