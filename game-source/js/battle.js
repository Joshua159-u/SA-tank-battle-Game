import * as THREE from 'three';
import { VEH, NATIONS, SHELL, MOD, isAir } from './data.js';
import { Unit, wrapA, AIR_SCALE, HELI_SCALE } from './vehicle.js';
import { buildWorld, mapImage, hf, sky, ARENA, AIR, MAP_NAME, SPAWNS, ENEMY_SPAWNS, setMap, mapFor, MAP_ID, MAP_SKY, MAP_FOG, onRunway, onRunwayAt, runway, enemyRunway, updateEnvironmentBubble, isEnvironmentBubbleEnabled } from './terrain.js';
import { traceArmor, resolveHit, blast } from './damage.js';
import { buildVehicle, setView, paintDamage, batchVehicleArmorRenderMeshes } from './models.js';
import { drawDamage, drawMini, drawFull } from './hud.js';
import { FX } from './fx.js';
import { addLine } from './hangar.js';
import { sGun, sHit, sGround, sExplosion, sReloaded, sUi, engine, engineOff, Sound } from './sound.js';

const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const shellAmmoType = (shell) => {
  const type = typeof shell?.a?.t === 'string' ? shell.a.t : '';
  return Object.prototype.hasOwnProperty.call(SHELL, type) ? type : null;
};
const fmtInt = (value) => Math.round(Number(value) || 0).toLocaleString('en-US');
const isBomberAircraft = (name) => {
  const V = VEH[name];
  if (!V || !V.plane) return false;
  const type = String(V.type || '').trim().toLowerCase();
  // Fighter-bombers, attackers and strike aircraft do not qualify for the dedicated bomber lane.
  return V.bomber === true || V.airRole === 'bomber' || V.role === 'bomber'
    || /^(light|medium|heavy|strategic) bomber$/.test(type) || type === 'bomber';
};
const fwdOf = (ay, p) => new THREE.Vector3(Math.sin(ay) * Math.cos(p), Math.sin(p), Math.cos(ay) * Math.cos(p));
const upOf = (ay, p) => new THREE.Vector3(-Math.sin(ay) * Math.sin(p), Math.cos(p), -Math.cos(ay) * Math.sin(p));
const geoT = new THREE.CylinderGeometry(.05, .05, 1.6, 5).rotateX(Math.PI / 2);
const trMat = [new THREE.MeshBasicMaterial({ color: 0xfde047 }), new THREE.MeshBasicMaterial({ color: 0xff6a2a })];
const ammoBulletMats = {
  APFSDS: new THREE.MeshBasicMaterial({ color: 0x8fe2c4 }),
  APDS:   new THREE.MeshBasicMaterial({ color: 0xb6e0d2 }),
  APCR:   new THREE.MeshBasicMaterial({ color: 0x9cd7ed }),
  AP:     new THREE.MeshBasicMaterial({ color: 0xc4d2c8 }),
  APHE:   new THREE.MeshBasicMaterial({ color: 0xffc36d }),
  HE:     new THREE.MeshBasicMaterial({ color: 0xffc06b }),
  HEM:    new THREE.MeshBasicMaterial({ color: 0xf6c778 }),
  HESH:   new THREE.MeshBasicMaterial({ color: 0xf0b47c }),
  HEAT:   new THREE.MeshBasicMaterial({ color: 0xffd36d }),
  AC_AP:  new THREE.MeshBasicMaterial({ color: 0xffdb84 }),
  AC_HE:  new THREE.MeshBasicMaterial({ color: 0xff9b5e }),
  MG:     new THREE.MeshBasicMaterial({ color: 0xffdf83 }),
  ATGM:   new THREE.MeshBasicMaterial({ color: 0xa3e6d0 }),
  ROCKET: new THREE.MeshBasicMaterial({ color: 0xffc47b })
};
const misGeo = new THREE.CylinderGeometry(.08, .08, 1.1, 8).rotateX(Math.PI / 2);

const KC_GHOST = new THREE.MeshStandardMaterial({ color: 0x5fd36a, transparent: true, opacity: .22, depthWrite: false, roughness: .5, emissive: 0x1f6b2a, emissiveIntensity: .4 });
const KC_EDGE = new THREE.LineBasicMaterial({ color: 0x7dff8a, transparent: true, opacity: .8 });

const HC_MK = new THREE.SphereGeometry(.07, 8, 6), HC_MK_HIT = new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false }), HC_MK_PEN = new THREE.MeshBasicMaterial({ color: 0xff4a2a, depthTest: false });
function makeHitcamProjectile(color, radius = .034, length = .48) {
  const group = new THREE.Group();
  const material = new THREE.MeshBasicMaterial({ color, depthTest: false });
  const body = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, length * .68, 8).rotateX(Math.PI / 2), material);
  const nose = new THREE.Mesh(new THREE.ConeGeometry(radius * 1.08, length * .32, 8).rotateX(Math.PI / 2), material);
  nose.position.z = length * .5;
  group.add(body, nose);
  group.userData.projectileMaterial = material;
  return group;
}
function disposeHitcamProjectile(group) {
  group.traverse((part) => { if (part.isMesh) part.geometry?.dispose(); });
  group.userData.projectileMaterial?.dispose();
}
function addHitcamProjectile(scene, projectiles, from, to, color, radius, delay, duration) {
  if (!from || !to || from.distanceToSquared(to) < .015) return;
  const mesh = makeHitcamProjectile(color, radius);
  const direction = to.clone().sub(from);
  mesh.position.copy(from);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), direction.normalize());
  scene.add(mesh);
  projectiles.push({ mesh, from: from.clone(), to: to.clone(), delay, duration, elapsed: 0, done: false });
}
function appendHitcamProjectiles(scene, projectiles, R) {
  const entry = R.entry || new THREE.Vector3(0, 1, 0);
  const direction = R.dirL || new THREE.Vector3(0, 0, 1);
  addHitcamProjectile(scene, projectiles, entry.clone().addScaledVector(direction, -6),
    entry, 0xffdf75, .038, 0, 1.25);
  if (R.kind === 'pen' || R.kind === 'blast') {
    for (const path of (R.paths || []).slice(0, 18)) {
      const distance = path.a.distanceTo(path.b);
      if (distance < .12) continue;
      addHitcamProjectile(scene, projectiles, path.a, path.b,
        path.main ? 0xff9f43 : 0xffa51f, path.main ? .034 : .019,
        .8, clamp(distance / 6, .75, 2.25));
    }
  } else if (R.kind === 'ricochet' && R.refl) {
    addHitcamProjectile(scene, projectiles, entry,
      entry.clone().addScaledVector(R.refl, 5.5), 0xffdf75, .032, .8, 1.2);
  } else if (R.kind === 'nopen') {
    if (R.refl) addHitcamProjectile(scene, projectiles, entry,
      entry.clone().addScaledVector(R.refl, 1.6), 0xffdf75, .026, .8, 1.0);
    for (const fragment of (R.frags || []).slice(0, 7)) {
      addHitcamProjectile(scene, projectiles, entry,
        entry.clone().addScaledVector(fragment, 1.1), 0xffa51f, .018, .8, 1.1);
    }
  }
}
function syncHitcamReplica(rep, source) {
  rep.modules.forEach((module, i) => {
    const original = source.modules[i];
    if (!original) return;
    module.hp = original.hp;
    module.destroyFlashUntil = original.destroyFlashUntil || 0;
    module.crewSwitchStartedAt = original.crewSwitchStartedAt || 0;
    module.crewSwitchStartedAtReal = original.crewSwitchStartedAtReal || 0;
    if (module.kind === 'crew') {
      module.role = original.role;
      module.originalRole = original.originalRole;
      module.replacementFor = original.replacementFor || null;
      module.reassignedFrom = original.reassignedFrom || null;
      module.replacedBy = original.replacedBy || null;
      module.stationAssignedAt = original.stationAssignedAt || 0;
      module.nm = original.nm;
      module.specs = { ...(original.specs || {}) };
      module.hb.position.copy(original.hb.position);
      module.vis.position.copy(original.vis.position);
    }
  });
  rep.wheels.forEach((wheel, i) => { if (source.wheels[i]) wheel.g.visible = source.wheels[i].g.visible; });
  rep.tracks.forEach((track, i) => { if (source.tracks[i]) track.mesh.visible = source.tracks[i].mesh.visible; });
  if (rep.root && source.root) rep.root.quaternion.copy(source.root.quaternion);
  if (rep.tu && source.tu) rep.tu.quaternion.copy(source.tu.quaternion);
  if (rep.gp && source.gp) rep.gp.quaternion.copy(source.gp.quaternion);
  rep.root.updateMatrixWorld(true);
}
function disableRemoteVehicleShadows(unit) {
  if (!unit || !unit.g || typeof unit.g.traverse !== 'function') return;
  unit.g.traverse((object) => {
    if (!object.isMesh) return;
    object.castShadow = false;
    object.receiveShadow = false;
  });
}

export class Battle {
  constructor(renderer) {
    this.RN = renderer;
    const sc = this.scene = new THREE.Scene();
    sky(sc); sc.fog = new THREE.Fog(0xc9d6df, 140, 700);
    sc.add(new THREE.HemisphereLight(0xdfe9f5, 0x5d5140, 1.15));
    const sun = this.sun = new THREE.DirectionalLight(0xfff1dc, 2.4); sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -45, right: 45, top: 45, bottom: -45, near: 1, far: 200 }); sun.shadow.bias = -.0006;
    sc.add(sun, sun.target);
    this.cam = new THREE.PerspectiveCamera(60, 1, .2, 5000);
    this.fx = new FX(sc);
    this.RC = new THREE.Raycaster();
    this.K = {}; this.mouse = { l: 0, r: 0 }; this.ay = 0; this.cpn = .05; this.zoom = false;
    this.hc = { scene: new THREE.Scene(), cam: new THREE.PerspectiveCamera(40, 1.6, .05, 100), t: 99 };
    this.hc.scene.background = null;
    this.hc.scene.add(new THREE.HemisphereLight(0xffffff, 0x8899aa, 3.2), new THREE.AmbientLight(0xffffff, 1.2)); const hl = new THREE.DirectionalLight(0xffffff, 2.6); hl.position.set(4, 8, 3); this.hc.scene.add(hl); const hl2 = new THREE.DirectionalLight(0xffffff, 1.6); hl2.position.set(-5, 4, -6); this.hc.scene.add(hl2);
    const grid = new THREE.GridHelper(20, 20, 0x8fb0cc, 0x5d7890); this.hc.scene.add(grid);
    this.ov = $('ov').getContext('2d'); this.dmgCtx = $('dmg').getContext('2d'); this.miniCtx = $('mini').getContext('2d'); this.fullCtx = $('fullc').getContext('2d');
    this.active = false;
    this.localPlayerName = 'Player';
    this.killStreak = { count: 0, sl: 0, rp: 0, until: 0, title: '' };
    this.killCreditNotice = null;
    this.networkMode = false;
    this.battleModeId = '';
    this.deploySelectionOpen = false;
    this.awaitingSpawn = false;
    this.networkRole = 'host';
    this.networkAIControl = false;
    this.networkSend = null;
    this.networkOpponentName = 'Other player';
    this.networkOpponentVehicle = '';
    this.remotePlayer = null;
    this.networkStateTimer = 0;
    this.networkModulesTimer = 0;
    this.networkSpawnId = 0;
    this.networkProjectileSequence = 0;
    this.networkProjectileSyncTimer = 0;
    this.networkProjectileSendGeneration = 0;
    this.networkProjectileSendBusy = false;
    this.pendingNetworkProjectilePacket = null;
    this.pendingNetworkShots = [];
    this.networkShotsFlushTimer = 0;
    this.smallGunSoundTimers = new Map();
    this.localPlayerOut = false;
    this.networkOpponentOut = false;
    this.networkOpponentLeft = false;
    this.networkAISendTimer = 0;
    this.networkAIStateSequence = 0;
    this.networkAILastSequence = 0;
    this.networkAISentCount = 0;
    this.networkAIReceivedCount = 0;
    this.networkAIReceivedAt = 0;
    this.networkAIMirrorRepairs = 0;
    this.networkAISendFailed = false;
    this.networkAIDamageSequence = 0;
    this.networkAIDamageSequences = Object.create(null);
    this.networkAIMirrors = new Map();
    this.networkTeamSummary = null;
    this.networkTeamNations = null;
    this.networkDamageSeq = 0;
    this.lastNetworkDamageSeq = 0;
    this.lastNetworkDamageSourceSpawnId = null;
    this.projectileMeshPools = new Map();
    this.projectileStatePool = [];
    this.perfAIThinkMs = 0;
    this.perfAIMovementMs = 0;
    this.visualAnimationFrame = 0;
    this.visualProjectionMatrix = new THREE.Matrix4();
    this.visualFrustum = new THREE.Frustum();
    this.visualBounds = new THREE.Sphere(new THREE.Vector3(), 1);
    this.hitcamVisualRefresh = 0;
    this.bindInput();
  }

  // ───────────── lifecycle ─────────────
  // Swap the battlefield. The map is chosen per match from the vehicle you deploy with (see mapFor).
  loadMap(id) {
    const renderMode = isEnvironmentBubbleEnabled() ? 'bubble' : 'chunks';
    if (this.obs && this.mapId === id && this.environmentRenderMode === renderMode) return;
    if (this.obs && this.obs.root) {
      this.scene.remove(this.obs.root);
      const mapMaterials = new Set();
      this.obs.root.traverse((m) => {
        if (m.geometry) m.geometry.dispose();
        if (m.material) (Array.isArray(m.material) ? m.material : [m.material]).forEach((material) => mapMaterials.add(material));
      });
      mapMaterials.forEach((material) => material.dispose());
    }
    setMap(id); this.mapId = MAP_ID;
    sky(this.scene, MAP_SKY[0], MAP_SKY[1]); this.scene.fog = new THREE.Fog(MAP_FOG, MAP_ID === 'drakensberg' ? 350 : 220, MAP_ID === 'drakensberg' ? 3200 : 2200);
    this.obs = buildWorld(this.scene);
    this.environmentRenderMode = renderMode;
    this.mapImg = mapImage(this.obs, 560); this.caps = this.obs.caps;
  }
  // Ground spawns are fixed in a line: player on the west, opponents on the east.
  playerSpawn(id = 1) { return SPAWNS.find((sp) => sp.id === id) || SPAWNS[0] || { x: -126, z: 0, id: 1, name: 'West line' }; }
  enemySpawn(index = 0) {
    const slots = ENEMY_SPAWNS.length ? ENEMY_SPAWNS : [
      { id: 1, name: 'East line – North', x: Math.min(126, ARENA - 12), z: -24 },
      { id: 2, name: 'East line – South', x: Math.min(126, ARENA - 12), z: 24 },
    ];
    return slots[index % slots.length];
  }
  mapForVehicle(name, mode) { return mapFor(name, mode, VEH); }
  start(name, o = {}) {
    const mp = o.multiplayer && typeof o.multiplayer === 'object' ? o.multiplayer : null;
    this.networkMode = !!mp;
    this.battleModeId = String(o.battleModeId || mp?.battleModeId || '').slice(0, 64);
    this.networkRole = mp?.role === 'guest' ? 'guest' : 'host';
    this.networkOnlyPlayers = this.networkMode && mp?.onlyPlayers === true;
    this.networkAIControl = this.networkMode && this.networkRole === 'host' && !this.networkOnlyPlayers;
    this.networkSend = typeof mp?.send === 'function' ? mp.send : null;
    this.networkOpponentName = String(mp?.opponentName || 'Other player').slice(0, 30);
    this.networkOpponentVehicle = VEH[mp?.opponentVehicleName] ? mp.opponentVehicleName : name;
    this.networkOpponentVehiclesRemaining = Number.isFinite(mp?.opponentVehiclesRemaining)
      ? Math.max(0, Math.floor(mp.opponentVehiclesRemaining)) : 0;
    this.playerTeam = this.networkMode && this.networkRole === 'guest' ? 1 : 0;
    this.networkStateTimer = 0;
    this.networkModulesTimer = 0;
    this.networkSpawnId = this.networkMode ? (Number(this.networkSpawnId) || 0) + 1 : 0;
    this.networkProjectileSequence = 0;
    this.networkProjectileSyncTimer = 0;
    this.networkProjectileSendGeneration = (Number(this.networkProjectileSendGeneration) || 0) + 1;
    this.networkProjectileSendBusy = false;
    this.pendingNetworkProjectilePacket = null;
    this.networkDamageSeq = 0;
    this.lastNetworkDamageSeq = 0;
    this.lastNetworkDamageSourceSpawnId = null;
    this.remotePlayer = null;
    this.localPlayerOut = false;
    this.networkOpponentOut = false;
    this.networkOpponentLeft = false;
    this.networkAISendTimer = 0;
    this.networkAIStateSequence = 0;
    this.networkAILastSequence = 0;
    this.networkAISentCount = 0;
    this.networkAIReceivedCount = 0;
    this.networkAIReceivedAt = 0;
    this.networkAIMirrorRepairs = 0;
    this.networkAISendFailed = false;
    this.networkAIDamageSequence = 0;
    this.networkAIDamageSequences = Object.create(null);
    this.networkAIMirrors = new Map();
    this.networkTeamSummary = null;
    this.networkTeamNations = null;
    // Rebuild the remote player from the latest network state on respawn;
    // keep the existing AI units, but never retain a duplicate remote player.
    const survivors = o.keepWave && this.units
      ? this.units.filter((u) => u !== this.pl && !u.networkPlayer && u.alive)
      : [];
    if (!o.keepWave) this.loadMap(o.map || mapFor(name, o.mode || 'ground', VEH));
    this.clear();
    this.test = !!o.test; this.rules = this.test ? 'wave' : (o.rules || 'wave');
    this.wave = o.keepWave ? this.wave : 0; this.kills = o.keepWave ? this.kills : 0;
    this.playerVehiclesRemaining = Number.isFinite(o.playerVehiclesRemaining) ? Math.max(1, o.playerVehiclesRemaining) : (o.keepWave ? (this.playerVehiclesRemaining || 1) : 1);
    if (!o.keepWave) {
      this.earnSL = 0; this.earnRP = 0; this.earnRPByTree = Object.create(null); this.log = [];
      this.killStreak = { count: 0, sl: 0, rp: 0, until: 0, title: '' };
      this.killCreditNotice = null;
      this.teamTickets = { 0: 1000, 1: 1000 };
      this.enemyTanksTotal = 0; this.enemyTanksSpawned = 0; this.enemyTanksLost = 0; this.enemyReinforceT = 4;
      this.friendlyBotsTotal = 0; this.friendlyBotsLost = 0;
      this.friendlyBotVehiclesTotal = 0; this.friendlyBotVehiclesLost = 0;
      this.enemyBotsLost = 0; this.aiBots = { 0: [], 1: [] }; this.battleTime = 0;
      this.aiVehicleUsed = new Set(); this.aiNationCursor = 0; this.aiLayoutIndex = 0;
      this.teamNations = {
        0: this.playerTeam === 0 ? new Set([VEH[name].nat]) : new Set(),
        1: this.playerTeam === 1 ? new Set([VEH[name].nat]) : new Set()
      };
      for (const c of this.caps) { c.v = 0; c.own = 0; c.prog = 0; this.paintCap(c); }
    }
    const V = VEH[name];
    // Battle type: ground vehicles use the west spawn line; the opposing team uses the east line.
    this.mode = o.mode || 'ground'; document.body.classList.toggle('airbattle', this.mode === 'air');
    const sp = this.playerSpawn(o.spawn || 1);
    // Team 0 uses the west-side spawn and Team 1 uses the matching east-side spawn.
    if (!o.keepWave || !this.enemySpawnPoint) this.enemySpawnPoint = this.enemySpawn((sp.id || 1) - 1);
    this.friendlySpawnPoint = { x: sp.x, z: sp.z };
    const ownSpawn = this.playerTeam === 1 ? this.enemySpawnPoint : sp;
    const rw = this.playerTeam === 1 ? enemyRunway() : runway();
    let sx = ownSpawn.x, sz = ownSpawn.z, hd = this.playerTeam === 1 ? -Math.PI / 2 : Math.PI / 2;
    // High bomber spawn is reserved for aircraft with an explicit bomber role.
    const requestedAirSpawn = o.airSpawn || 'air';
    const airSpawn = requestedAirSpawn === 'bomber' && !isBomberAircraft(name) ? 'air' : requestedAirSpawn;
    if (V.plane) {
      if (airSpawn === 'ground' && rw) {
        sx = rw.x - Math.sin(rw.hd) * rw.len * .32;
        sz = rw.z - Math.cos(rw.hd) * rw.len * .32;
        hd = rw.hd;
      } else {
        sx = (this.playerTeam === 1 ? 1 : -1) * Math.min(850, AIR * .48);
        sz = 0;
        hd = this.playerTeam === 1 ? -Math.PI / 2 : Math.PI / 2;
      }
    }
    // Ground Realistic enemy AI searches toward the chosen ground spawn, even
    // when the player starts the match in an aircraft above the battlefield.
    const aiSearchSpawn = this.mode === 'ground' ? ownSpawn : { x: sx, z: sz };
    if (!o.keepWave || !this.playerSpawnPoint) this.playerSpawnPoint = { x: aiSearchSpawn.x, z: aiSearchSpawn.z };
    // Keep the spawn shield paused until the player actually deploys.
    this.protT = o.awaitingSpawn ? 0 : 5;
    this.awaitingSpawn = !!o.awaitingSpawn;
    this.deploySelectionOpen = this.awaitingSpawn;
    this.pl = new Unit(name, this.scene, {
      x: sx, z: sz, hd, player: true, camo: o.camo, loadout: o.loadout, team: this.playerTeam,
      gearDown: V.plane ? (airSpawn === 'ground' && !!rw) : undefined
    });
    if (V.heli) { this.pl.y = hf(sx, sz) + 18; this.pl.place(); }
    if (this.networkMode) {
      const opponentRole = this.networkRole === 'host' ? 'guest' : 'host';
      const opponentName = VEH[this.networkOpponentVehicle] ? this.networkOpponentVehicle : name;
      const otherSpawn = this.playerTeam === 0 ? this.enemySpawnPoint : sp;
      const otherHeading = this.playerTeam === 0 ? -Math.PI / 2 : Math.PI / 2;
      const remoteX = VEH[opponentName].plane
        ? (this.playerTeam === 0 ? 1 : -1) * Math.min(850, AIR * .48)
        : otherSpawn.x;
      const remoteZ = VEH[opponentName].plane ? 0 : otherSpawn.z;
      this.remotePlayer = new Unit(opponentName, this.scene, {
        x: remoteX, z: remoteZ, hd: otherHeading, team: 1 - this.playerTeam, camo: 0,
        gearDown: VEH[opponentName].plane ? false : undefined
      });
      this.remotePlayer.networkPlayer = true;
      disableRemoteVehicleShadows(this.remotePlayer);
      this.remotePlayer.networkSpawnId = 0;
      this.remotePlayer.networkSpawnShield = 5;
      // Do not let AI target a made-up remote vehicle before that player deploys.
      this.remotePlayer.alive = false;
      this.remotePlayer.sAlive = false;
      this.remotePlayer.g.visible = false;
      this.remotePlayer.networkId = 'player-' + opponentRole;
      this.remotePlayer.displayName = this.networkOpponentName;
      if (this.remotePlayer.air === 'plane') {
        this.remotePlayer.y = hf(remoteX, remoteZ) + 300 + this.remotePlayer.worldCgOffset().y;
        this.remotePlayer.gearDown = false;
        this.remotePlayer.landed = false;
        this.remotePlayer.q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), otherHeading);
        this.remotePlayer.place();
      } else if (this.remotePlayer.air === 'heli') {
        this.remotePlayer.y = hf(remoteX, remoteZ) + 18;
        this.remotePlayer.place();
      }
    }
    this.pl.networkId = 'player-' + this.networkRole;
    if (V.plane) {
      if (airSpawn === 'ground' && rw) {
        this.pl.landed = true; this.pl.gearDown = true; this.pl.thr = 0; this.pl.spd = 0;
        this.pl.y = this.pl.groundHeightAt(sx, sz) + this.pl.worldCgOffset().y; this.pl.vel.set(0, 0, 0);
      } else {
        this.pl.landed = false; this.pl.gearDown = false; this.pl.thr = .8;
        if (this.pl.v.gear) this.pl.v.gear.forEach((part) => (part.visible = false));
        this.pl.y = hf(sx, sz) + (airSpawn === 'bomber' ? 760 : 300) + this.pl.worldCgOffset().y;
      }
      this.pl.q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), hd);
      this.pl.hd = hd; this.pl.place();
    }
    this.pl.onDebris = (d) => this.fx.addDebris(d);
    this.units = [this.pl, ...(this.remotePlayer ? [this.remotePlayer] : []), ...survivors];
    for (const u of survivors) if (!u.g.parent) this.scene.add(u.g);
    if (this.awaitingSpawn) {
      // This hidden placeholder lets the camera/HUD and AI simulation initialise,
      // but it is not a live player vehicle and is never sent to the other client.
      this.pl.alive = false;
      this.pl.sAlive = false;
      this.pl.g.visible = false;
    }
    this.shells = []; this.enemyAANotified = false;
    if (!o.keepWave) {
      this.aiPool = this.makeGroundAIPool(name);
      if (!this.test && this.mode === 'ground') {
        const rosters = this.buildRealisticTeams(name);
        this.teamNations = this.playerTeam === 0 ? rosters.nations : { 0: rosters.nations[1], 1: rosters.nations[0] };
        this.aiTeamPools = this.playerTeam === 0 ? rosters.pools : { 0: rosters.pools[1], 1: rosters.pools[0] };
        this.unusedNation = rosters.unusedId;
        this.aiPool = this.aiTeamPools[1 - this.playerTeam];
        if (this.networkMode && this.networkOnlyPlayers) {
          // Online 1 vs 1 is always player-only, regardless of other battle-rule
          // defaults. No AI roster or delayed AI spawn queue is created.
          this.aiBots = { 0: [], 1: [] };
          this.friendlyBotsTotal = 0; this.friendlyBotsLost = 0;
          this.friendlyBotVehiclesTotal = 0; this.friendlyBotVehiclesLost = 0;
          this.enemyBotsLost = 0;
          this.enemyTanksTotal = 0; this.enemyTanksSpawned = 0; this.enemyTanksLost = 0;
          this.pendingAIBotSpawns = [];
          this.pendingAIBotSpawnTimer = 0;
        } else if (this.rules === 'realistic') {
          this.aiTeamAirPools = {
            0: this.makeTeamAirPool(name, [...this.teamNations[0]]),
            1: this.makeTeamAirPool(name, [...this.teamNations[1]])
          };
          if (this.networkMode && this.networkRole === 'guest') {
            // The Host creates and controls the shared AI roster; the Guest only mirrors it.
            this.aiBots = { 0: [], 1: [] };
            this.friendlyBotsTotal = 0; this.friendlyBotsLost = 0;
            this.friendlyBotVehiclesTotal = 0; this.friendlyBotVehiclesLost = 0;
            this.enemyTanksTotal = 0; this.enemyTanksSpawned = 0;
            this.pendingAIBotSpawns = []; this.pendingAIBotSpawnTimer = 0;
          } else {
            const team0Count = this.networkMode ? 7 : (this.playerTeam === 0 ? 7 : 8);
            const team1Count = this.networkMode ? 7 : (this.playerTeam === 0 ? 8 : 7);
            this.aiBots = {
              0: this.makeAIBotRoster(0, team0Count, this.aiTeamPools[0], this.aiTeamAirPools[0]),
              1: this.makeAIBotRoster(1, team1Count, this.aiTeamPools[1], this.aiTeamAirPools[1])
            };
            this.friendlyBotsTotal = this.aiBots[this.playerTeam].length;
            this.friendlyBotsLost = 0;
            this.friendlyBotVehiclesTotal = this.aiBots[this.playerTeam].reduce((sum, bot) => sum + bot.lineup.length, 0);
            this.friendlyBotVehiclesLost = 0;
            this.enemyTanksTotal = this.aiBots[1 - this.playerTeam].reduce((sum, bot) => sum + bot.lineup.length, 0);
            this.enemyTanksSpawned = this.aiBots[1 - this.playerTeam].length;
            this.pendingAIBotSpawns = [
              ...(this.aiBots[0] || []),
              ...(this.aiBots[1] || [])
            ];
            this.pendingAIBotSpawnTimer = 0;
            for (const bot of this.pendingAIBotSpawns) bot.initialPending = true;
          }
        } else {
          this.friendlyBotsTotal = 7;
          this.friendlyBotsLost = 0;
          const friendlyPool = this.aiTeamPools[this.playerTeam];
          this.spawnGround(friendlyPool, 7, this.pl, this.playerTeam, true);
        }
      }
    }
    this.ay = this.pl.hd; this.cpn = V.plane ? 0 : .05; this.zoom = false; this.full = false;
    this.spawnT = 6; this.flash = null; this.flashT = 0; this.over = false; this.deadT = 0; this.result = null; this.endReason = '';
    this.kc = null; this.planeDeathT = null; this.killer = null; this.killR = null; document.body.classList.remove('killcam'); $('kcam').style.display = 'none';
    this.repairing = false; this.repairStartHold = null; this.resetRepairPlan(); this.ext = 0; this.extinguishingUnit = null; this.resT = 0; this.prevP = new THREE.Vector3(this.pl.x, this.pl.y, this.pl.z); this.plVel = new THREE.Vector3();
    this.active = true; this.hc.t = 99; $('hitcam').style.display = 'none'; $('fullmap').style.display = 'none'; $('over').style.display = 'none';
    this.say(V.plane ? (airSpawn === 'ground' ? 'Runway start – W to accelerate, pull up to take off' : airSpawn === 'bomber' ? 'High bomber spawn – mouse to steer, W/S throttle' : 'Air spawn – mouse to steer, W/S throttle') : V.heli ? 'W/S fly, A/D turn, E/Q climb' : 'Battle started', 2);
  }
  deployPlayer(name, o = {}) {
    this.lastDeployError = '';
    if (!this.networkMode) { this.lastDeployError = 'The current Battle session is not in Multiplayer mode.'; return false; }
    if (!this.active) { this.lastDeployError = 'The Multiplayer battlefield is not active yet.'; return false; }
    if (!VEH[name]) { this.lastDeployError = 'The selected vehicle is not available.'; return false; }
    if (!this.pl) { this.lastDeployError = 'The Multiplayer player slot has not been initialized.'; return false; }
    if (!Array.isArray(this.units)) { this.lastDeployError = 'The Multiplayer battlefield has not finished loading.'; return false; }

    const oldPlayer = this.pl;
    const V = VEH[name];
    const sp = this.playerSpawn(o.spawn || 1);
    this.enemySpawnPoint = this.enemySpawn((sp.id || 1) - 1);
    this.friendlySpawnPoint = { x: sp.x, z: sp.z };
    const ownSpawn = this.playerTeam === 1 ? this.enemySpawnPoint : sp;
    const rw = this.playerTeam === 1 ? enemyRunway() : runway();
    let sx = ownSpawn.x, sz = ownSpawn.z;
    let hd = this.playerTeam === 1 ? -Math.PI / 2 : Math.PI / 2;

    const requestedAirSpawn = o.airSpawn || 'air';
    const airSpawn = requestedAirSpawn === 'bomber' && !isBomberAircraft(name) ? 'air' : requestedAirSpawn;
    if (V.plane) {
      if (airSpawn === 'ground' && rw) {
        sx = rw.x - Math.sin(rw.hd) * rw.len * .32;
        sz = rw.z - Math.cos(rw.hd) * rw.len * .32;
        hd = rw.hd;
      } else {
        sx = (this.playerTeam === 1 ? 1 : -1) * Math.min(850, AIR * .48);
        sz = 0;
        hd = this.playerTeam === 1 ? -Math.PI / 2 : Math.PI / 2;
      }
    }

    const player = new Unit(name, this.scene, {
      x: sx, z: sz, hd, player: true, camo: o.camo, loadout: o.loadout, team: this.playerTeam,
      gearDown: V.plane ? (airSpawn === 'ground' && !!rw) : undefined
    });
    player.networkId = 'player-' + this.networkRole;
    player.onDebris = (debris) => this.fx.addDebris(debris);
    if (V.heli) { player.y = hf(sx, sz) + 18; player.place(); }
    if (V.plane) {
      if (airSpawn === 'ground' && rw) {
        player.landed = true;
        player.gearDown = true;
        player.thr = 0;
        player.spd = 0;
        player.y = player.groundHeightAt(sx, sz) + player.worldCgOffset().y;
        player.vel.set(0, 0, 0);
      } else {
        player.landed = false;
        player.gearDown = false;
        if (player.v.gear) player.v.gear.forEach((part) => (part.visible = false));
        player.thr = .8;
        player.y = hf(sx, sz) + (airSpawn === 'bomber' ? 760 : 300) + player.worldCgOffset().y;
      }
      player.q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), hd);
      player.hd = hd;
      player.place();
    }

    const otherUnits = this.units.filter((unit) => unit !== oldPlayer);
    if (oldPlayer.fireExtinguishing) oldPlayer.fireExtinguishing = false;
    if (this.extinguishingUnit === oldPlayer) { this.extinguishingUnit = null; this.ext = 0; }
    if (oldPlayer.g) this.scene.remove(oldPlayer.g);
    this.pl = player;
    this.units = [player, ...otherUnits];

    this.playerSpawnPoint = this.mode === 'ground'
      ? { x: ownSpawn.x, z: ownSpawn.z }
      : { x: sx, z: sz };
    this.playerVehiclesRemaining = Number.isFinite(o.playerVehiclesRemaining)
      ? Math.max(1, o.playerVehiclesRemaining)
      : (this.playerVehiclesRemaining || 1);

    this.networkSpawnId = (Number(this.networkSpawnId) || 0) + 1;
    this.networkDamageSeq = 0;
    this.lastNetworkDamageSeq = 0;
    this.lastNetworkDamageSourceSpawnId = null;
    this.networkStateTimer = 0;
    this.networkModulesTimer = 0;
    this.protT = 5;
    this.awaitingSpawn = false;
    this.deploySelectionOpen = false;
    this.over = false;
    this.kc = null;
    this.planeDeathT = null;
    this.killer = null;
    this.killR = null;
    this.repairing = false;
    this.repairStartHold = null;
    this.resetRepairPlan();
    this.ext = 0;
    this.resT = 0;
    this.svcT = 0;
    this.K = Object.create(null);
    if (this.mouse) this.mouse.l = 0;
    this.ay = player.hd;
    this.cpn = V.plane ? 0 : .05;
    this.zoom = false;
    this.full = false;
    this.prevP.set(player.x, player.y, player.z);
    this.plVel.set(0, 0, 0);
    this.hudT = 0;
    this.active = true;
    this.hc.t = 99;
    $('kcam').style.display = 'none';
    $('hitcam').style.display = 'none';
    $('fullmap').style.display = 'none';
    $('over').style.display = 'none';
    document.body.classList.remove('killcam', 'deploy-open');
    this.say(V.plane
      ? (airSpawn === 'ground' ? 'Runway start – W to accelerate, pull up to take off' : airSpawn === 'bomber' ? 'High bomber spawn – mouse to steer, W/S throttle' : 'Air spawn – mouse to steer, W/S throttle')
      : V.heli ? 'W/S fly, A/D turn, E/Q climb' : 'Battle started', 2);
    return true;
  }

  clear() {
    if (this.units) for (const u of this.units) this.scene.remove(u.g);
    this.remotePlayer = null;
    this.pendingAIBotSpawns = [];
    this.pendingAIBotSpawnTimer = 0;
    if (this.shells) for (const s of this.shells) this.releaseProjectile(s);
    this.fx.clear();
    const resetInstancedTrees = new Set();
    for (const o of this.obs || []) {
      if (o.k !== 'tree' || o.hp !== 0) continue;
      o.hp = 1;
      o.fl = null;
      const by = hf(o.x, o.z);
      if (Array.isArray(o.ms)) {
        o.ms.forEach((m, i) => {
          m.position.set(o.x, by + [.8, 3.3][i], o.z);
          m.quaternion.identity();
        });
      }
      for (const part of o.instanceParts || []) {
        part.mesh.setMatrixAt(part.index, part.matrix);
        resetInstancedTrees.add(part.mesh);
      }
    }
    for (const mesh of resetInstancedTrees) mesh.instanceMatrix.needsUpdate = true;
  }
  startKillcam() {
    const p = this.pl, k = this.killer;
    this.repairing = false;
    this.repairStartHold = null;
    this.resetRepairPlan();
    if (p.air === 'plane') {
      // Keep the normal chase camera: planes do not enter the in-world kill/hit camera.
      this.kc = null;
      this.planeDeathT = 0;
      document.body.classList.remove('killcam');
      $('kcam').style.display = 'none';
      $('hitcam').style.display = 'none';
      $('bmsg').textContent = '';
      if (!p.exploded) {
        const at = new THREE.Vector3(p.x, p.y + 1.2, p.z);
        // Larger multi-layer fireball, expanding fragments and a tall smoke cloud.
        this.fx.puff(at, 0xfff0b0, 8.5, .5, .25);
        this.fx.puff(at, 0xff9a20, 7, 1.05, .45);
        this.fx.puff(at, 0xff3b12, 5.5, .9, .2);
        this.fx.burst(at, 0xffe08a, 78, 23, 1.35, 1.35);
        this.fx.burst(at, 0xff8a1a, 62, 18, 1.25, 1.2);
        this.fx.burst(at, 0xff4a12, 34, 14, 1.1, 1.05);
        this.fx.puff(at, 0x242424, 6.5, 3.4, 1.3);
        p.exploded = true;
        p.g.visible = false;
      }
      return;
    }
    this.kc = { real: 0, a: k ? Math.atan2(k.x - p.x, k.z - p.z) + .5 : this.ay + Math.PI };
    document.body.classList.add('killcam');
    $('kcreason').textContent = p.deathReason || 'Destroyed';
    $('kctxt').textContent = k ? 'You have been killed by ' + k.name : 'You have been destroyed';
    $('kcam').style.display = 'block'; $('bmsg').textContent = ''; $('hitcam').style.display = 'none';
    const v = p.v, R = this.killR;
    setView(v, R && R.overpressure ? 'pen' : 'xray'); paintDamage(v, R ? R.hits : new Set(), performance.now(), p.time);
    for (const m of v.ext) { m.material = KC_GHOST; if (m.userData.edges) m.userData.edges.material = KC_EDGE; }
    this.kc.lines = new THREE.Group(); v.root.add(this.kc.lines); this.kc.R = R;
    // camera: above and behind the shell's line of flight, looking down on the hit
    v.root.updateMatrixWorld(true);
    const dW = R && R.dirL ? R.dirL.clone().transformDirection(v.root.matrixWorld) : new THREE.Vector3(Math.sin(this.kc.a), 0, Math.cos(this.kc.a)).negate();
    dW.y = 0; if (dW.lengthSq() < .01) dW.set(0, 0, 1); dW.normalize();
    const c = new THREE.Vector3(p.x, p.y + 1, p.z), L = Math.max(4, (v.L || 3) * 2);
    this.kc.look = c; this.kc.cp = c.clone().addScaledVector(dW, -(L * .55 + 2)).add(new THREE.Vector3(0, L * .55 + 2.5, 0));
    this.kc.cp.y = Math.max(this.kc.cp.y, hf(this.kc.cp.x, this.kc.cp.z) + 2);
    // orbit parameters so the mouse can look around the wreck
    const off = this.kc.cp.clone().sub(c); this.kc.dist = off.length(); this.kc.yaw = Math.atan2(off.x, off.z); this.kc.pit = Math.asin(clamp(off.y / this.kc.dist, -1, 1));
  }
  stepKillLines() {
    // In-game X-ray has moving projectile models, not trajectory/penetration lines.
    if (this.kc && this.kc.R) paintDamage(this.pl.v, this.kc.R.hits, performance.now(), this.pl.time);
  }
  endKillcam() {
    if (!this.kc || this.over) return;
    this.over = true; document.body.classList.remove('killcam'); $('kcam').style.display = 'none'; $('hitcam').style.display = 'none';
    try { document.exitPointerLock(); } catch (_) {}
    // In a real battle go straight to the respawn screen (or the final results if nothing is left). Test drives show the summary.
    if (!this.test && this.onDeath) this.onDeath(); else this.showOver();
  }
  // Airfield anti-aircraft guns: each turns towards the nearest enemy aircraft within range and fires leading flak bursts.
  stepAA(dt) {
    if (!this.obs.aa || this.over) return;
    this.aaFrom = this.aaFrom || { team: 0, name: 'Airfield AA', alive: true };
    for (const a of this.obs.aa) {
      a.cd -= dt;
      let tg = null, bd = 750;
      for (const u of this.units) if (u.team && u.alive && u.air) { const d = Math.hypot(u.x - a.x, u.y - a.y, u.z - a.z); if (d < bd) { bd = d; tg = u; } }
      if (!tg) continue;
      const pos = new THREE.Vector3(a.x, a.y + 1.6, a.z), tp = new THREE.Vector3(tg.x, tg.y + 1.5, tg.z), v = SHELL.AC_HE.v, t = bd / v;
      const lead = tp.clone().addScaledVector(tg.vel || new THREE.Vector3(), t); lead.y += .5 * 9.81 * t * t;
      const dir = lead.clone().sub(pos).normalize();
      a.mount.rotation.y = Math.atan2(dir.x, dir.z); a.gun.rotation.x = -Math.asin(dir.y);
      if (a.cd <= 0 && this.los(pos, tp)) {
        a.cd = .28 + Math.random() * .15;
        dir.x += (Math.random() - .5) * .03; dir.y += (Math.random() - .5) * .03; dir.z += (Math.random() - .5) * .03; dir.normalize();
        this.addShell({ pos: pos.clone().addScaledVector(dir, 2.5), dir, a: { t: 'AC_HE', n: '40 mm flak', pen: 8 }, v, from: this.aaFrom, flak: 1 });
      }
    }
  }
  // Enemy airfield AA mirrors friendly arcade AA cadence and flak effects,
  // but targets the player's aircraft. Aim remains direct and non-predictive.
  stepEnemyAA(dt) {
    if (!this.obs.enemyAA || this.over) return;
    this.enemyAAFrom = this.enemyAAFrom || { team: 1, name: 'Enemy Airfield AA', alive: true };
    const v = SHELL.AC_HE.v;

    for (const a of this.obs.enemyAA) {
      a.cd -= dt;
      let tg = null, bestDistance = Infinity;
      for (const candidate of this.units) {
        if (candidate.team !== 0 || !candidate.alive || !candidate.air) continue;
        const distance = Math.hypot(candidate.x - a.x, candidate.y - a.y, candidate.z - a.z);
        if (distance < bestDistance) { bestDistance = distance; tg = candidate; }
      }
      if (!tg) continue;
      const tp = new THREE.Vector3(tg.x, tg.y + 1.5, tg.z);
      const pos = new THREE.Vector3(a.x, a.y + 1.6, a.z);
      const d = pos.distanceTo(tp);
      if (d > 750) continue;

      const dir = tp.clone().sub(pos).normalize();
      a.mount.rotation.y = Math.atan2(dir.x, dir.z);
      a.gun.rotation.x = -Math.asin(clamp(dir.y, -1, 1));

      if (a.cd <= 0 && this.los(pos, tp)) {
        a.cd = .28 + Math.random() * .15;
        dir.x += (Math.random() - .5) * .03;
        dir.y += (Math.random() - .5) * .03;
        dir.z += (Math.random() - .5) * .03;
        dir.normalize();
        this.addShell({
          pos: pos.clone().addScaledVector(dir, 2.5),
          dir,
          a: { t: 'AC_HE', n: '40 mm flak', pen: 8 },
          v,
          from: this.enemyAAFrom,
          flak: 1,
          flakTargetTeam: 0
        });
        if (!this.enemyAANotified) {
          this.say('WARNING: ENEMY AIRFIELD AA', 1.6, true);
          this.enemyAANotified = true;
        }
      }
    }
  }
  paintCap(c) {
    const own = c.own * (this.playerTeam === 1 ? -1 : 1);
    const col = own > 0 ? 0x4ade80 : own < 0 ? 0xef4444 : 0xe5e7eb;
    c.flagM.color.setHex(col); c.ringM.color.setHex(col);
  }
  resetRepairPlan() {
    this.repairQueue = [];
    this.repairPlan = [];
    this.repairTotalSeconds = 0;
    this.repairElapsed = 0;
    this.repairTarget = null;
    this.repT = 0;
  }
  prepareRepairPlan(unit) {
    const crewFactor = Math.max(.4, unit.crewAlive().length / Math.max(1, unit.crewN));
    this.repairQueue = unit.getRepairQueue().map((target) => ({
      target,
      seconds: unit.repairDuration(target) / crewFactor
    }));
    this.repairPlan = this.repairQueue.slice();
    this.repairTotalSeconds = this.repairPlan.reduce((sum, item) => sum + item.seconds, 0);
    this.repairElapsed = 0;
    this.repairTarget = this.repairQueue.length ? this.repairQueue[0].target : null;
    this.repT = 0;
  }
  repairRate(unit) {
    const direction = this.playerTeam === 1 ? -1 : 1;
    const onFriendlyPoint = !unit.air && this.caps.some((c) =>
      c.own === direction && Math.hypot(unit.x - c.x, unit.z - c.z) < c.r
    );
    return airService(unit) ? 3 : onFriendlyPoint ? 2 : 1;
  }
  friendlyCapturePoint(unit) {
    if (!unit || !unit.alive) return null;
    if (unit.air && (unit.y - hf(unit.x, unit.z) >= 5 || Math.abs(unit.spd) >= 3)) return null;
    const owner = unit.team === 1 ? -1 : 1;
    return this.caps.find((c) => c.own === owner && Math.hypot(unit.x - c.x, unit.z - c.z) < c.r) || null;
  }
  resupplyAtCapturePoints(dt) {
    for (const unit of this.units || []) {
      if (!unit || !unit.alive || unit.networkPlayer || unit.networkAI) continue;
      const point = this.friendlyCapturePoint(unit);
      if (!point) {
        unit.capAmmoResupplyT = 0;
        continue;
      }
      unit.capAmmoResupplyT = (unit.capAmmoResupplyT || 0) + dt;
      if (unit.capAmmoResupplyT < 1.5) continue;
      unit.capAmmoResupplyT = 0;
      let supplied = 0;
      const refill = (stock) => {
        if (!stock || !Number.isFinite(stock.c) || !Number.isFinite(stock.max) || stock.c >= stock.max) return;
        const amount = Math.min(stock.max - stock.c, Math.max(1, Math.ceil(stock.max / 4)));
        stock.c += amount;
        supplied += amount;
      };
      for (const stock of unit.ammo) refill(stock);
      refill(unit.mg);
      refill(unit.sec);
      // Resupply reserve ammunition gradually, without refilling a partly used belt.
      // If the main magazine was completely empty, begin one proper reload once rounds arrive.
      const G = unit.spec && unit.spec.gun;
      if (supplied && G && G.mag && unit.mag <= 0 && unit.rl <= 0 && !unit.dualPrimary) {
        const selected = unit.ammo[unit.sel] && unit.ammo[unit.sel].c > 0
          ? unit.sel : unit.nextAmmoIndex(unit.sel);
        if (selected >= 0) {
          unit.sel = unit.loaded = selected;
          unit.mag = G.mag;
          unit.rl = G.reload * unit.reloadMul();
        }
      }
    }
  }
  // Capture points: stand inside to take them (8 s). Enemies inside push it back the other way.
  stepCaps(dt) {
    const direction = this.playerTeam === 1 ? -1 : 1;
    for (const c of this.caps) {
      const inside = (u) => u.alive && Math.hypot(u.x - c.x, u.z - c.z) < c.r && (!u.air || u.y - hf(u.x, u.z) < 5);
      const me = this.units.some((u) => u.team === this.playerTeam && inside(u));
      const foe = this.units.some((u) => u.team === 1 - this.playerTeam && inside(u));
      if (me && !foe) c.v = clamp(c.v + direction * dt / 8, -1, 1);
      else if (foe && !me) c.v = clamp(c.v - direction * dt / 12, -1, 1);
      const was = c.own;
      if (c.v >= 1) c.own = 1; else if (c.v <= -1) c.own = -1; else if ((c.own > 0 && c.v < 0) || (c.own < 0 && c.v > 0)) c.own = 0;
      c.prog = c.own === 0 ? Math.abs(c.v) : (c.own > 0 ? (c.v < 1 ? c.v : 0) : (c.v > -1 ? -c.v : 0));
      if (c.own !== was) {
        this.paintCap(c);
        if (c.own === direction) { const sl = this.test ? 0 : Math.round(400 + VEH[this.pl.name].br * 120), rp = this.test ? 0 : 250; this.addBattleRewards(sl, rp); this.feed('⚑ Point ' + c.id + ' (' + c.name + ') captured' + (sl ? ' (+' + sl + ' SL, +' + rp + ' RP)' : ''), '#86efac'); this.say('POINT ' + c.id + ' CAPTURED', 2, true); sUi('cap'); }
        else if (c.own === -direction) { this.feed('⚑ The enemy captured point ' + c.id, '#fca5a5'); this.say('POINT ' + c.id + ' LOST', 2, true); sUi('lost'); }
      }
    }
    if (this.rules === 'realistic' && this.mode === 'ground') {
      const friendlyHeld = this.caps.filter((c) => c.own === direction).length;
      const enemyHeld = this.caps.filter((c) => c.own === -direction).length;
      const enemyTeam = 1 - this.playerTeam;
      this.teamTickets[enemyTeam] = Math.max(0, this.teamTickets[enemyTeam] - friendlyHeld * dt);
      this.teamTickets[this.playerTeam] = Math.max(0, this.teamTickets[this.playerTeam] - enemyHeld * dt);
      if (this.teamTickets[this.playerTeam] <= 0) this.finishBattle('DEFEAT', 'Your team ran out of tickets.');
      else if (this.teamTickets[enemyTeam] <= 0) this.finishBattle('VICTORY', 'The enemy team ran out of tickets.');
    }
  }
  stop() { engineOff(); this.active = false; this.deploySelectionOpen = false; this.awaitingSpawn = false; this.networkMode = false; this.networkSend = null; this.remotePlayer = null; this.pendingAIBotSpawns = []; this.pendingAIBotSpawnTimer = 0; try { document.exitPointerLock(); } catch (_) {} }

  // ───────────── input ─────────────
  bindInput() {
    const cvs = this.RN.domElement;
    cvs.tabIndex = 0;
    cvs.style.touchAction = 'none';
    const codeKeys = {
      KeyW: 'w', KeyA: 'a', KeyS: 's', KeyD: 'd',
      ArrowUp: 'arrowup', ArrowDown: 'arrowdown',
      ArrowLeft: 'arrowleft', ArrowRight: 'arrowright',
      Space: ' '
    };
    const keyName = (e) => codeKeys[e.code] || String(e.key || '').toLowerCase();

    // Capture controls at the window level so focus on a hidden deploy button
    // cannot prevent the battle from receiving keyboard input.
    addEventListener('keydown', (e) => {
      if (!this.active) return;
      const k = keyName(e);
      // Use the physical M key and handle it before deployment/other input guards.
      if (e.code === 'KeyM' || k === 'm') {
        e.preventDefault();
        this.K.m = true;
        this.full = true;
        $('fullmap').style.display = 'flex';
        return;
      }
      if (this.deploySelectionOpen || this.awaitingSpawn) {
        this.K = Object.create(null);
        return;
      }
      if (!k) return;
      this.K[k] = true;
      if (e.code === 'ControlLeft' || e.code === 'ControlRight' || k === 'control') this.K.ctrl = true;
      if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
      if (k === ' ' && this.kc && !this.over) { this.endKillcam(); return; }
      if (e.repeat) return;
      if ('1234'.includes(k) && k.length === 1) { const r = this.pl.select(+k - 1); if (typeof r === 'string') this.say(r); else if (r) this.say('Loading ' + this.pl.ammo[+k - 1].n); }
      if (k === 'g' && this.pl.air === 'plane' && !this.pl.landed) { const pl = this.pl; pl.gearDown = !pl.gearDown; if (pl.v.gear) pl.v.gear.forEach((m) => (m.visible = pl.gearDown)); this.say(pl.gearDown ? 'Landing gear DOWN' : 'Landing gear UP'); }
      if (k === 'n') { const mu = Sound.toggleMute(); this.say(mu ? 'Sound off (N)' : 'Sound on (N)'); }
      if (k === 'shift' || k === 'z') this.zoom = !this.zoom;
      if (k === 'f') {
        if (this.pl.air && !airService(this.pl)) this.say('Return to your own airfield and land to repair');
        else if (!this.repairing) {
          if (this.pl.needsRepair() && this.pl.alive) {
            this.repairStartHold = performance.now();
            this.say('Hold F for 1 second to start repairing', 1.2, true);
          } else this.say('Nothing to repair');
        } else this.fHold = performance.now();
      }
      if (k === '6' || k === 'x') this.extinguish();
      if (k === 'enter' && this.over) this.onDeath && this.onDeath();
    }, true);
    addEventListener('keyup', (e) => {
      const k = keyName(e);
      this.K[k] = false;
      if (e.code === 'KeyM' || k === 'm') {
        this.K.m = false;
        this.full = false;
        $('fullmap').style.display = 'none';
      }
      if (k === 'f') { this.fHold = null; this.repairStartHold = null; }
      if (e.code && e.code.startsWith('Control')) this.K.ctrl = false;
    }, true);
    addEventListener('blur', () => {
      this.K = Object.create(null);
      this.mouse.l = 0;
      this.fHold = null;
      this.repairStartHold = null;
      this.lastPointerPosition = null;
      this.full = false;
      $('fullmap').style.display = 'none';
    });

    const requestLock = () => {
      try {
        const request = cvs.requestPointerLock();
        if (request && typeof request.catch === 'function') request.catch(() => {});
      } catch (_) {}
    };

    // Pointer-lock is preferred, but never required: aiming and firing also work
    // with the normal cursor on browsers that refuse pointer-lock.
    cvs.addEventListener('pointerdown', (e) => {
      if (!this.active || this.deploySelectionOpen || this.awaitingSpawn) return;
      if (this.over) { this.onDeath && this.onDeath(); return; }
      try { cvs.focus({ preventScroll: true }); } catch (_) { try { cvs.focus(); } catch (_) {} }
      if (e.button === 0) this.mouse.l = 1;
      if (e.button === 2) this.zoom = !this.zoom;
      if (e.button === 1) this.K.ctrl = true;
      if (document.pointerLockElement !== cvs) requestLock();
    });
    addEventListener('pointerup', (e) => {
      if (e.button === 0) this.mouse.l = 0;
      if (e.button === 1) this.K.ctrl = false;
    });
    cvs.addEventListener('pointermove', (e) => {
      if (!this.active || this.deploySelectionOpen || this.awaitingSpawn) return;
      // Only pointer-lock movement controls any battle camera.
      // Moving or dragging the ordinary visible cursor must not rotate the view.
      if (document.pointerLockElement !== cvs) {
        this.lastPointerPosition = null;
        return;
      }
      if (this.kc && this.kc.cp) {
        const K0 = this.kc;
        K0.yaw -= (e.movementX || 0) * .005;
        K0.pit = clamp(K0.pit + (e.movementY || 0) * .004, .08, 1.45);
        return;
      }
      this.lastPointerPosition = null;
      const dx = e.movementX || 0, dy = e.movementY || 0;
      const scale = this.zoom ? .0009 : .0028;
      // Keep horizontal sight rotation within a clean -180° to +180° range.
      this.ay = wrapA(this.ay - dx * scale);
      this.cpn = wrapA(this.cpn - dy * scale);
    });
    addEventListener('wheel', (e) => {
      if (!this.active) return;
      if (this.kc && this.kc.cp) { this.kc.dist = clamp(this.kc.dist * (1 + e.deltaY * .001), 4, 40); return; }
      if (this.pl && !this.pl.air) this.zoom = e.deltaY < 0;
    }, { passive: true });
    document.addEventListener('pointerlockchange', () => {
      this.lastPointerPosition = null;
      if (this.active && !document.pointerLockElement && !this.over && !this.deploySelectionOpen && !this.awaitingSpawn && this.onPause) this.onPause();
    });
  }
  extinguish() {
    const p = this.pl; if (!(p.fire > 0) || this.ext > 0) return;
    if (p.extg <= 0) { this.say('No extinguishers left'); return; }
    p.extg--; this.ext = 2.5; this.extinguishingUnit = p; p.fireExtinguishing = true; this.say('Extinguishing…', 2);
  }

  // ───────────── messages ─────────────
  say(t, d = 1.6, big) { const m = $('bmsg'); m.textContent = t; m.className = big ? 'big' : ''; this.msgT = d; }
  feed(t, col = '#fff') { this.log.unshift({ t, col, time: 6 }); this.log.length = Math.min(6, this.log.length); }

  // ───────────── world helpers ─────────────
  knock(o, fx, fz) { const l = Math.hypot(o.x - fx, o.z - fz) || 1; o.hp = 0; o.fl = { a: 0, dx: (o.x - fx) / l, dz: (o.z - fz) / l }; }
  fallTrees(dt) {
    const ax = new THREE.Vector3();
    const position = new THREE.Vector3();
    const scale = new THREE.Vector3();
    const rotation = new THREE.Quaternion();
    const yawRotation = new THREE.Quaternion();
    const matrix = new THREE.Matrix4();
    const up = new THREE.Vector3(0, 1, 0);
    for (const o of this.obs || []) if (o.fl && o.fl.a < 1.45) {
      o.fl.a = Math.min(1.45, o.fl.a + dt * 2.5);
      const a = o.fl.a, by = hf(o.x, o.z);
      ax.set(o.fl.dz, 0, -o.fl.dx);
      if (Array.isArray(o.instanceParts)) {
        for (const part of o.instanceParts) {
          position.set(
            o.x + o.fl.dx * Math.sin(a) * part.pivotY,
            by + Math.cos(a) * part.pivotY,
            o.z + o.fl.dz * Math.sin(a) * part.pivotY
          );
          rotation.setFromAxisAngle(ax, a);
          if (part.yaw) {
            yawRotation.setFromAxisAngle(up, part.yaw);
            rotation.multiply(yawRotation);
          }
          scale.set(part.scale[0], part.scale[1], part.scale[2]);
          matrix.compose(position, rotation, scale);
          part.mesh.setMatrixAt(part.index, matrix);
          part.mesh.instanceMatrix.needsUpdate = true;
        }
      } else if (Array.isArray(o.ms)) {
        o.ms.forEach((m, i) => {
          const y0 = [.8, 3.3][i];
          m.position.set(
            o.x + o.fl.dx * Math.sin(a) * y0,
            by + Math.cos(a) * y0,
            o.z + o.fl.dz * Math.sin(a) * y0
          );
          m.quaternion.setFromAxisAngle(ax, a);
        });
      }
    }
  }
  los(a, b) {
    const distance = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
    const steps = Math.max(14, Math.ceil(distance / 4));
    for (let i = 1; i < steps; i++) {
      const t = i / steps, x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t, y = a.y + (b.y - a.y) * t;
      if (y < hf(x, z) - .2) return false;
    }
    return true;
  }
  // Ground-vehicle visibility also checks solid game cover, not only the terrain ridge.
  groundLOS(a, b) {
    if (!this.los(a, b)) return false;
    const dx = b.x - a.x, dz = b.z - a.z, len2 = dx * dx + dz * dz;
    if (len2 < .01) return true;
    for (const o of this.obs) {
      if (!o || o.hp <= 0 || o.k === 'tree') continue;
      const t = clamp(((o.x - a.x) * dx + (o.z - a.z) * dz) / len2, 0, 1);
      if (t < .04 || t > .96) continue;
      const px = a.x + dx * t, pz = a.z + dz * t;
      if (Math.hypot(o.x - px, o.z - pz) > (o.r || 1) + .9) continue;
      const rayY = a.y + (b.y - a.y) * t;
      const obstacleHeight = Number.isFinite(o.h) ? o.h : (o.k === 'bld' ? 7 : o.k === 'wall' ? 3 : 2.5);
      if (rayY <= hf(o.x, o.z) + obstacleHeight + .35) return false;
    }
    return true;
  }
  // Choose a safe, terrain-aware heading toward a game waypoint.
  groundRouteHeading(e, tx, tz) {
    const direct = Math.atan2(tx - e.x, tz - e.z);
    const look = clamp((e.v.L || 5) * 2.5, 18, 30);
    const offsets = [0, .32, -.32, .68, -.68, 1.05, -1.05, 1.48, -1.48, 1.95, -1.95, Math.PI];
    let best = direct, bestScore = Infinity, found = false;
    for (const offset of offsets) {
      const heading = direct + offset, sx = Math.sin(heading), sz = Math.cos(heading);
      const ex = e.x + sx * look, ez = e.z + sz * look;
      const segX = ex - e.x, segZ = ez - e.z, segLen2 = segX * segX + segZ * segZ;
      let blocked = false;
      for (const o of this.obs) {
        if (!o || o.hp <= 0 || o.k === 'tree') continue;
        const t = clamp(((o.x - e.x) * segX + (o.z - e.z) * segZ) / segLen2, .04, .96);
        const px = e.x + segX * t, pz = e.z + segZ * t;
        const clearance = (o.r || 1) + (e.v.W || 3) * .58 + 1.1;
        if (Math.hypot(o.x - px, o.z - pz) < clearance) { blocked = true; break; }
      }
      if (blocked) continue;
      for (const u of this.units) {
        if (u === e || !u.alive || u.air) continue;
        const t = clamp(((u.x - e.x) * segX + (u.z - e.z) * segZ) / segLen2, .08, .92);
        const px = e.x + segX * t, pz = e.z + segZ * t;
        if (Math.hypot(u.x - px, u.z - pz) < (e.v.W + u.v.W) * .48 + 1.2) { blocked = true; break; }
      }
      if (blocked) continue;
      let prevY = hf(e.x, e.z), steepest = 0;
      for (let i = 1; i <= 4; i++) {
        const x = e.x + sx * look * i / 4, z = e.z + sz * look * i / 4, y = hf(x, z);
        steepest = Math.max(steepest, Math.abs(y - prevY) / (look / 4));
        prevY = y;
      }
      if (steepest > 1.3) continue;
      const remaining = Math.hypot(tx - ex, tz - ez);
      const score = remaining + Math.abs(offset) * 4.2 + Math.max(0, steepest - .32) * 18;
      if (score < bestScore) { bestScore = score; best = heading; found = true; }
    }
    return found ? best : direct;
  }
  // Point where a ray first meets terrain, an obstacle or a vehicle.
  rayWorld(o, d, max = 900, skip) {
    let lo = 0, hit = max;
    for (let t = 2; t < max; t += 3) { const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t; if (y < hf(x, z)) { lo = t - 3; hit = t; break; } }
    if (hit < max) { let a = lo, b = hit; for (let i = 0; i < 10; i++) { const m = (a + b) / 2; const x = o.x + d.x * m, y = o.y + d.y * m, z = o.z + d.z * m; if (y < hf(x, z)) b = m; else a = m; } hit = b; }
    this.RC.set(o, d); this.RC.near = 0; this.RC.far = hit;
    // Some trees are stored in shared InstancedMesh objects, not in ob.ms.
    // Build a unique mesh list and support both obstacle storage formats.
    const meshSet = new Set();
    for (const u of this.units || []) {
      if (u === skip) continue;
      for (const mesh of u.v?.armor || []) if (mesh) meshSet.add(mesh);
    }
    for (const ob of this.obs || []) {
      if (!ob || ob.hp <= 0 || Math.hypot(ob.x - o.x, ob.z - o.z) >= hit + 5) continue;
      if (Array.isArray(ob.ms)) {
        for (const mesh of ob.ms) if (mesh) meshSet.add(mesh);
      }
      if (Array.isArray(ob.instanceParts)) {
        for (const part of ob.instanceParts) if (part?.mesh) meshSet.add(part.mesh);
      }
    }
    const h = this.RC.intersectObjects([...meshSet], false)[0];
    return h ? { p: h.point, d: h.distance, obj: h.object } : { p: o.clone().addScaledVector(d, hit), d: hit };
  }

  // ───────────── teams, waves & AI ─────────────
  makeGroundAIPool(name, nationIds = null) {
    const nation = VEH[name].nat, br = VEH[name].br;
    const allowed = nationIds ? new Set(nationIds) : null;
    const nations = allowed ? [...allowed] : NATIONS.map((n) => n.id).filter((id) => id !== nation);
    const pool = [];
    for (const id of nations) {
      const all = Object.keys(VEH).filter((n) => VEH[n].nat === id && VEH[n].cat === 'army' && !isAir(n));
      const close = all.filter((n) => Math.abs(VEH[n].br - br) <= 2);
      const candidates = close.length ? close : all.sort((a, b) => Math.abs(VEH[a].br - br) - Math.abs(VEH[b].br - br)).slice(0, 4);
      pool.push(...candidates);
    }
    return pool;
  }
  makeTeamAirPool(name, nationIds = []) {
    const br = VEH[name].br, allowed = new Set(nationIds);
    const all = Object.keys(VEH).filter((n) => allowed.has(VEH[n].nat) && VEH[n].plane && VEH[n].cat === 'air');
    const close = all.filter((n) => Math.abs(VEH[n].br - br) <= 2.5);
    return close.length ? close : all.sort((a, b) => Math.abs(VEH[a].br - br) - Math.abs(VEH[b].br - br)).slice(0, 12);
  }
  makeAIBotLineup(groundPool, airPool, startsInAircraft = false) {
    const target = 4 + (Math.random() * 3 | 0);
    const ground = [...new Set(groundPool)];
    for (let i = ground.length - 1; i > 0; i--) {
      const j = Math.random() * (i + 1) | 0;
      [ground[i], ground[j]] = [ground[j], ground[i]];
    }
    const includeAircraft = airPool.length > 0 && (startsInAircraft || Math.random() < .18);
    const groundCount = Math.min(ground.length, Math.max(1, target - (includeAircraft ? 1 : 0)));
    const lineup = ground.slice(0, groundCount);
    if (includeAircraft) {
      const plane = airPool[Math.random() * airPool.length | 0];
      if (startsInAircraft) lineup.unshift(plane);
      else lineup.push(plane);
    }
    return lineup;
  }
  makeAIBotRoster(team, count, groundPool, airPool) {
    const indexes = Array.from({ length: count }, (_, i) => i);
    for (let i = indexes.length - 1; i > 0; i--) {
      const j = Math.random() * (i + 1) | 0;
      [indexes[i], indexes[j]] = [indexes[j], indexes[i]];
    }
    const openingAircraft = airPool.length && Math.random() < .55 ? 1 + (Math.random() * 2 | 0) : 0;
    const airStarts = new Set(indexes.slice(0, openingAircraft));
    return Array.from({ length: count }, (_, index) => ({
      id: team + '-' + index, team, index,
      lineup: this.makeAIBotLineup(groundPool, airPool, airStarts.has(index)),
      nextIndex: 0, active: null, respawnAt: 0, eliminated: false
    }));
  }
  deployAIBotRoster(team) {
    if (this.networkOnlyPlayers) return;
    const bots = this.aiBots[team] || [];
    const groundBots = bots.filter((bot) => bot.lineup.length && !VEH[bot.lineup[0]].plane);
    const airBots = bots.filter((bot) => bot.lineup.length && !!VEH[bot.lineup[0]].plane);
    const base = team === 0 ? this.friendlySpawnPoint : this.enemySpawnPoint;
    this.spawnGround(this.aiTeamPools[team], groundBots.length, base, team, true, groundBots);
    this.spawnAir(this.aiTeamAirPools[team], airBots.length, team, true, airBots);
  }
  spawnAIBotVehicle(bot) {
    if (this.networkOnlyPlayers) return 0;
    if (!bot || bot.active || bot.eliminated || bot.nextIndex >= bot.lineup.length) return 0;
    const name = bot.lineup[bot.nextIndex];
    if (VEH[name].plane) return this.spawnAir([name], 1, bot.team, true, [bot]);
    const base = bot.team === 0 ? this.friendlySpawnPoint : this.enemySpawnPoint;
    return this.spawnGround([name], 1, base, bot.team, true, [bot]);
  }
  updateAIBotRespawns(dt = 0) {
    if (this.networkOnlyPlayers) return;
    // Create at most one detailed AI vehicle per short interval. The match and
    // player start immediately, while the rest of the team joins progressively.
    if (this.pendingAIBotSpawns && this.pendingAIBotSpawns.length) {
      this.pendingAIBotSpawnTimer = Math.max(0, (this.pendingAIBotSpawnTimer || 0) - dt);
      if (this.pendingAIBotSpawnTimer <= 0) {
        const bot = this.pendingAIBotSpawns.shift();
        if (bot) {
          bot.initialPending = false;
          this.spawnAIBotVehicle(bot);
        }
        this.pendingAIBotSpawnTimer = 0.14;
      }
    }
    for (const team of [0, 1]) {
      for (const bot of (this.aiBots && this.aiBots[team]) || []) {
        if (!bot.initialPending && !bot.active && !bot.eliminated && bot.nextIndex < bot.lineup.length && this.battleTime >= bot.respawnAt) {
          this.spawnAIBotVehicle(bot);
        }
      }
    }
    if (this.networkMode && this.networkRole === 'guest' && this.networkAIControl) this.updateNetworkTeamSummary();
  }
  buildRealisticTeams(name) {
    const playerNation = VEH[name].nat;
    const remaining = NATIONS.map((n) => n.id).filter((id) => id !== playerNation);
    for (let i = remaining.length - 1; i > 0; i--) {
      const j = Math.random() * (i + 1) | 0; [remaining[i], remaining[j]] = [remaining[j], remaining[i]];
    }
    // Each match uses only some countries. The player's country is always friendly;
    // all other selected countries are assigned exclusively to one side or left unused.
    const leaveCountryUnused = Math.random() < .45;
    const maxFriendlyExtras = remaining.length - 2 - (leaveCountryUnused ? 1 : 0);
    const friendlyExtras = 1 + (Math.random() * Math.max(1, maxFriendlyExtras) | 0);
    const friendlyIds = [playerNation, ...remaining.splice(0, friendlyExtras)];
    let unusedId = null;
    if (leaveCountryUnused && remaining.length > 1) unusedId = remaining.splice(Math.random() * remaining.length | 0, 1)[0];
    const enemyIds = remaining;
    if (!enemyIds.length) {
      const fallback = friendlyIds.pop();
      enemyIds.push(fallback);
    }
    const nations = { 0: new Set(friendlyIds), 1: new Set(enemyIds) };
    return {
      nations,
      pools: {
        0: this.makeGroundAIPool(name, friendlyIds),
        1: this.makeGroundAIPool(name, enemyIds)
      },
      unusedId
    };
  }
  makeTeamVehicleLineup(pool) {
    const groups = new Map();
    for (const name of [...new Set(pool)]) {
      const nation = VEH[name].nat;
      if (!groups.has(nation)) groups.set(nation, []);
      groups.get(nation).push(name);
    }
    const nations = [...groups.keys()];
    for (let i = nations.length - 1; i > 0; i--) {
      const j = Math.random() * (i + 1) | 0;
      [nations[i], nations[j]] = [nations[j], nations[i]];
    }
    for (const choices of groups.values()) {
      for (let i = choices.length - 1; i > 0; i--) {
        const j = Math.random() * (i + 1) | 0;
        [choices[i], choices[j]] = [choices[j], choices[i]];
      }
    }
    const total = [...groups.values()].reduce((sum, choices) => sum + choices.length, 0);
    const target = Math.min(total, 4 + (Math.random() * 3 | 0)); // usually 4–6 distinct tanks
    const lineup = [];
    while (lineup.length < target) {
      let added = false;
      for (const nation of nations) {
        const choices = groups.get(nation);
        if (choices && choices.length && lineup.length < target) {
          lineup.push(choices.pop());
          added = true;
        }
      }
      if (!added) break;
    }
    return lineup;
  }
  pickAIVehicle(pool, team = 1) {
    if (!pool.length) return null;
    const lineup = this.aiTeamLineups && this.aiTeamLineups[team];
    if (lineup && lineup.length) return lineup[Math.random() * lineup.length | 0];
    if (!this.aiVehicleUsed) this.aiVehicleUsed = new Set();
    const fresh = pool.filter((n) => !this.aiVehicleUsed.has(n));
    const available = fresh.length ? fresh : pool;
    const nations = [...new Set(available.map((n) => VEH[n].nat))].sort();
    const nation = nations[this.aiNationCursor++ % nations.length];
    const choices = available.filter((n) => VEH[n].nat === nation);
    const name = choices[Math.random() * choices.length | 0];
    this.aiVehicleUsed.add(name);
    return name;
  }
  teamNationLabel(team) {
    const ids = this.teamNations && this.teamNations[team] ? this.teamNations[team] : new Set();
    return NATIONS.filter((n) => ids.has(n.id)).map((n) => n.id).join(' ')
      || (team === 0 ? 'Friendly team' : 'Enemy team');
  }
  finishBattle(result, reason) {
    if (this.over) return;
    if (this.networkMode) {
      if (this.networkOnlyPlayers) {
        // A true 1 vs 1 ends as soon as either player has no vehicles left.
        if (!(this.localPlayerOut || this.networkOpponentOut || this.networkOpponentLeft)) return;
      } else if (!(this.localPlayerOut && (this.networkOpponentOut || this.networkOpponentLeft))) {
        return;
      }
    }
    this.over = true; this.deploySelectionOpen = false; this.awaitingSpawn = false; document.body.classList.remove('deploy-open'); this.result = result; this.endReason = reason || '';
    document.body.classList.remove('killcam'); $('kcam').style.display = 'none'; $('hitcam').style.display = 'none';
    try { document.exitPointerLock(); } catch (_) {}
    if (this.networkMode) {
      const opponentResult = this.networkOnlyPlayers
        ? (this.result === 'DEFEAT' ? 'VICTORY' : this.result === 'VICTORY' ? 'DEFEAT' : this.result)
        : this.result;
      const opponentReason = this.networkOnlyPlayers
        ? (this.result === 'DEFEAT' ? 'The other player has run out of vehicles.'
          : this.result === 'VICTORY' ? 'You have run out of vehicles.' : this.endReason)
        : this.endReason;
      this.sendNetworkPacket({
        type: 'battle-end', role: this.networkRole,
        result: this.result, reason: this.endReason,
        opponentResult, opponentReason
      });
    }
    this.showOver(true);
  }
  spawnWave() {
    if (this.networkOnlyPlayers) return 0;
    this.wave++;
    const pbr = VEH[this.pl.name].br, nat = VEH[this.pl.name].nat;
    const air = this.mode === 'air', ok = (n) => VEH[n].nat !== nat && (air ? VEH[n].plane : VEH[n].cat === 'army' && !isAir(n));
    let pool = air ? Object.keys(VEH).filter((n) => ok(n) && Math.abs(VEH[n].br - pbr) <= 2) : (this.aiPool || this.makeGroundAIPool(this.pl.name));
    if (!pool.length) pool = Object.keys(VEH).filter(ok).sort((a, b) => Math.abs(VEH[a].br - pbr) - Math.abs(VEH[b].br - pbr));
    this.units = this.units.filter((u) => { if (u !== this.pl && !u.alive) { this.scene.remove(u.g); return false; } return true; });
    const n = this.wave + 1;
    // Repeated waves use the same marked team lanes rather than scattering vehicles around the player.
    if (air) {
      // Air Realistic is an aircraft-versus-aircraft mode: never add enemy ground vehicles to its waves.
      this.spawnAir(pool, Math.min(3, 1 + this.wave));
      return;
    }
    // Ground Wave Mode keeps its announced wave count exact: n ground vehicles, no extra random air support.
    return this.spawnGround(pool, n, this.pl);
  }
  spawnGround(pool, n, base, team = 1, quiet = false, botAgents = null) {
    if (!pool.length || n <= 0) return 0;
    const slots = team === 0
      ? (SPAWNS.length ? SPAWNS : [{ id: 1, x: -126, z: -24 }, { id: 2, x: -126, z: 24 }])
      : [this.enemySpawnPoint || this.enemySpawn(0)];
    const count = Math.max(0, Math.floor(n)), roles = ['balanced', 'flank', 'sniper', 'rush', 'guard', 'support'];
    let spawned = 0;
    for (let i = 0; i < count; i++) {
      const bot = botAgents ? botAgents[i] : null;
      const slotIndex = bot ? bot.index : i;
      const sp = team === 1 ? slots[0] : (this.rules === 'realistic' ? (this.friendlySpawnPoint || base || this.pl) : slots[i % slots.length]);
      let x, z;
      if (this.rules === 'realistic') {
        // Every AI pilot keeps the same separate spawn slot when switching vehicles.
        const columns = 4, gap = 12, col = slotIndex % columns, row = Math.floor(slotIndex / columns);
        x = clamp(sp.x + (row - 1.5) * gap, -ARENA + 10, ARENA - 10);
        z = clamp(sp.z + (col - 1.5) * gap, -ARENA + 10, ARENA - 10);
      } else if (team === 1) {
        const columns = Math.ceil(Math.sqrt(count)), rows = Math.ceil(count / columns);
        const col = i % columns, row = Math.floor(i / columns), gap = 8;
        x = clamp(sp.x + (row - (rows - 1) / 2) * gap, -ARENA + 10, ARENA - 10);
        z = clamp(sp.z + (col - (columns - 1) / 2) * gap, -ARENA + 10, ARENA - 10);
      } else {
        const lane = Math.floor(i / slots.length);
        x = clamp(sp.x + lane * 10, -ARENA + 10, ARENA - 10);
        z = sp.z + (i % 2 === 0 ? -1 : 1) * (lane * 8 + 2);
      }
      const name = bot ? bot.lineup[bot.nextIndex++] : this.pickAIVehicle(pool, team);
      if (!name) continue;
      const hd = team === 1 ? -Math.PI / 2 : Math.PI / 2;
      const e = new Unit(name, this.scene, { x, z, hd, team, camo: 0 });
      e.onDebris = (d) => this.fx.addDebris(d);
      const known = base || this.pl;
      // Both teams advance toward the opposing spawn lane, independent of host/guest role.
      const spawnPoint = team === 0
        ? (this.enemySpawnPoint || { x: known.x, z: known.z })
        : (this.friendlySpawnPoint || { x: known.x, z: known.z });
      const layoutIndex = this.aiLayoutIndex++;
      e.ai = {
        ps: roles[layoutIndex % roles.length], layout: roles[layoutIndex % roles.length], dir: i % 2 ? 1 : -1,
        off: new THREE.Vector3(), offT: 0, st: 0, sx: x, sz: z, back: 0, rep: 0,
        lastSeen: new THREE.Vector3(known.x, known.y, known.z), lastSeenT: 0,
        lastSearchStarted: false, lastSearchT: 0, searchPhase: 0,
        spawnTarget: { x: spawnPoint.x, z: spawnPoint.z },
        spawnSearchStarted: false, spawnSearchT: 0, spawnSearchPhase: 0,
        navT: 0, navHeading: Math.atan2(spawnPoint.x - x, spawnPoint.z - z),
        fireDelay: 4 + Math.random() * 3
      };
      if (bot) {
        e.ai.bot = bot;
        bot.spawnSerial = (Number(bot.spawnSerial) || 0) + 1;
        e.networkAIId = bot.id + ':' + bot.spawnSerial;
        bot.active = e;
      }
      if (this.teamNations && this.teamNations[team]) this.teamNations[team].add(VEH[name].nat);
      this.units.push(e); spawned++;
    }
    if (!quiet && team === 1) {
      this.feed(this.rules === 'wave' ? 'Wave ' + this.wave + ': ' + spawned + ' enemies deployed' : 'Enemy reinforcements deployed', '#fde68a');
      if (this.rules === 'wave') this.say('Wave ' + this.wave, 2, true);
    }
    return spawned;
  }
  // Aircraft spawn near their own airfield, facing back toward the battlefield.
  spawnAir(pool, n, team = 1, quiet = false, botAgents = null) {
    if (!pool.length || n <= 0) return 0;
    const home = team === 1 ? enemyRunway() : runway();
    if (!home) return 0;
    const count = Math.min(Math.floor(n), botAgents ? botAgents.length : 3);
    const fx = Math.sin(home.hd), fz = Math.cos(home.hd);
    const sx = Math.cos(home.hd), sz = -Math.sin(home.hd);
    const choices = [...pool];
    for (let i = choices.length - 1; i > 0; i--) {
      const j = Math.random() * (i + 1) | 0;
      [choices[i], choices[j]] = [choices[j], choices[i]];
    }
    for (let i = 0; i < count; i++) {
      const bot = botAgents ? botAgents[i] : null;
      const name = bot ? bot.lineup[bot.nextIndex++] : choices[i % choices.length];
      const offset = bot ? ((bot.index % 3) - 1) * 48 : (i - (count - 1) / 2) * 48;
      const x = clamp(home.x + fx * 150 + sx * offset, -AIR * .92, AIR * .92);
      const z = clamp(home.z + fz * 150 + sz * offset, -AIR * .92, AIR * .92);
      const bomber = isBomberAircraft(name);
      const e = new Unit(name, this.scene, { x, z, hd: home.hd, team, camo: 0, gearDown: false });
      // Unit positions use the aircraft CG, while the runway height is measured
      // at the landing-gear reference point. Convert back to gear coordinates.
      const cg = e.worldCgOffset();
      const gearX = e.x - cg.x, gearZ = e.z - cg.z;
      e.y = hf(gearX, gearZ) + (bomber ? 320 : 240) + cg.y;
      e.gearDown = false; e.landed = false;
      if (e.v.gear) e.v.gear.forEach((part) => (part.visible = false));
      e.q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), home.hd); e.hd = home.hd;
      e.place();
      e.onDebris = (dd) => this.fx.addDebris(dd);
      e.ai = { air: 1, bot: bot || null, fireDelay: 5 + Math.random() * 3, jink: 0, off: new THREE.Vector3(), patrolPhase: Math.random() * Math.PI * 2 };
      if (bot) {
        bot.spawnSerial = (Number(bot.spawnSerial) || 0) + 1;
        e.networkAIId = bot.id + ':' + bot.spawnSerial;
        bot.active = e;
      }
      this.units.push(e);
    }
    if (!quiet && team === 1) {
      this.feed(this.rules === 'wave' ? 'Wave ' + this.wave + ': ' + count + ' enemy aircraft deployed' : 'Enemy aircraft deployed', '#fde68a');
      if (this.rules === 'wave') this.say('Wave ' + this.wave + ' – enemy aircraft', 2, true);
    }
    return count;
  }
  // Aircraft AI chooses opposing targets and returns to its own runway when damaged or low on ammunition.
  aiAir(e, dt) {
    const A = e.ai, me = new THREE.Vector3(e.x, e.y, e.z);
    const home = e.team ? enemyRunway() : runway();
    const ammoLeft = e.totalAmmo(), ammoMax = e.ammo.reduce((sum, a) => sum + a.max, 0) + (e.mg ? e.mg.max : 0);
    const targets = this.units.filter((u) => u !== e && !u.networkAI && u.alive && (u.team || 0) !== (e.team || 0));
    targets.sort((a, b) => Math.hypot(a.x - e.x, a.y - e.y, a.z - e.z) - Math.hypot(b.x - e.x, b.y - e.y, b.z - e.z));
    const targetUnit = targets[0] || null;
    const tp = targetUnit ? new THREE.Vector3(targetUnit.x, targetUnit.y + (targetUnit.air ? 1 : 1.5), targetUnit.z) : null;

    if (!A.returning && home && (e.shp < e.shpMax * .48 || (ammoMax > 0 && ammoLeft < ammoMax * .16)
      || Math.max(Math.abs(e.x), Math.abs(e.z)) > AIR * .84)) A.returning = true;

    if (A.returning && home) {
      const runwayDistance = Math.hypot(e.x - home.x, e.z - home.z);
      e.gearDown = runwayDistance < 420;
      if (e.v.gear) e.v.gear.forEach((part) => (part.visible = e.gearDown));
      if (e.landed) {
        e.thr = 0;
        if (e.shp >= e.shpMax * .96 && ammoLeft >= ammoMax * .85 && !e.needsRepair()) {
          A.returning = false; e.landed = false; e.thr = .8; e.gearDown = false;
          if (e.v.gear) e.v.gear.forEach((part) => (part.visible = false));
          e.q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), home.hd); e.hd = home.hd;
          return { thr: 1, aimDir: new THREE.Vector3(Math.sin(home.hd), .16, Math.cos(home.hd)), roll: 0, yaw: 0, steer: 0 };
        }
        return { thr: 0, aimDir: new THREE.Vector3(Math.sin(home.hd), 0, Math.cos(home.hd)), roll: 0, yaw: 0, steer: 0 };
      }

      const forward = new THREE.Vector3(Math.sin(home.hd), 0, Math.cos(home.hd));
      const centre = new THREE.Vector3(home.x, hf(home.x, home.z), home.z);
      const far = centre.clone().addScaledVector(forward, -(home.len * .5 + 75));
      far.y = hf(far.x, far.z) + 95;
      const near = centre.clone().addScaledVector(forward, -home.len * .2);
      near.y = hf(near.x, near.z) + 30;
      const touchdown = centre.clone().addScaledVector(forward, home.len * .1);
      touchdown.y = hf(touchdown.x, touchdown.z) + 4;
      const distanceFar = me.distanceTo(far), distanceNear = me.distanceTo(near);
      const waypoint = distanceFar > 165 ? far : distanceNear > 95 ? near : touchdown;
      const aimDir = waypoint.sub(me).normalize();
      const stall = Math.max(1, e.spec.vstall / 3.6 * AIR_SCALE);
      const speed = e.vel.length();
      const targetSpeed = stall * 1.5;
      const throttle = speed > targetSpeed * 1.15 ? -.45 : speed < targetSpeed * .88 ? .18 : -.04;
      return { thr: throttle, aimDir, roll: 0, yaw: 0, steer: 0 };
    }

    if (!targetUnit) {
      A.patrolPhase = (A.patrolPhase || 0) + dt * .16;
      const x = Math.sin(A.patrolPhase) * 150, z = Math.cos(A.patrolPhase) * 150;
      const patrol = new THREE.Vector3(x, hf(x, z) + 220, z);
      return { thr: 0, aimDir: patrol.sub(me).normalize(), roll: 0, yaw: 0, steer: 0 };
    }

    const d = me.distanceTo(tp), ammo = e.curAmmo(), muzzleSpeed = ammo ? SHELL[ammo.t].v : 500;
    const velocity = targetUnit === this.pl ? this.plVel
      : (A.targetVelocity || (A.targetVelocity = new THREE.Vector3()));
    if (targetUnit !== this.pl) {
      if (targetUnit.vel) velocity.copy(targetUnit.vel);
      else velocity.set(
        Math.sin(targetUnit.hd || 0) * (targetUnit.spd || 0), 0,
        Math.cos(targetUnit.hd || 0) * (targetUnit.spd || 0)
      );
    }
    const tof = d / Math.max(80, muzzleSpeed + e.spd);
    const lead = tp.clone().addScaledVector(velocity, tof * .75);
    A.jink -= dt;
    if (A.jink <= 0) {
      A.jink = 2 + Math.random() * 2;
      A.off.set((Math.random() - .5) * 30, (Math.random() - .5) * 20, (Math.random() - .5) * 30);
    }
    let aim = lead.clone().add(d < 120 ? A.off.clone().multiplyScalar(4) : A.off.clone().multiplyScalar(.15)).sub(me).normalize();
    const alt = e.y - hf(e.x, e.z);
    if (alt < 60) aim.y = Math.max(aim.y, .5);
    if (alt < 30) aim.set(aim.x * .3, 1, aim.z * .3);
    if (Math.max(Math.abs(e.x), Math.abs(e.z)) > AIR * .8) aim = new THREE.Vector3(-e.x, 0, -e.z).normalize().setY(.1);
    aim.normalize();
    const nose = new THREE.Vector3(0, 0, 1).applyQuaternion(e.q), off = nose.angleTo(lead.clone().sub(me).normalize());
    A.fireDelay -= dt;
    const targetProtected = targetUnit === this.pl && this.protT > 0;
    if (targetUnit.alive && d < 650 && off < .09 && A.fireDelay <= 0
      && !targetProtected && this.los(me, tp)) {
      const shot = e.tryFire() || (!e.ammo.some((a) => a.c > 0) ? e.tryFireMG() : null);
      if (shot) this.addShots(shot);
      if (e.mg && e.ammo.length && d < 260 && Math.random() < dt * 2.5) { const mgShot = e.tryFireMG(); if (mgShot) this.addShell(mgShot); }
      A.fireDelay = 1 + Math.random() * 2.5;
    }
    return { thr: 1, aimDir: aim, roll: 0, yaw: 0, steer: 0 };
  }
  aiStep(e, dt) {
    const inp = { thr: 0, steer: 0, brake: false };
    if (!e.alive) return inp;
    if (e.ai.air) return this.aiAir(e, dt);
    const A = e.ai;
    const targets = this.units.filter((u) => u !== e && !u.networkAI && u.alive && (u.team || 0) !== (e.team || 0) && (!u.air || u.air === 'heli'));
    targets.sort((a, b) => Math.hypot(a.x - e.x, a.z - e.z) - Math.hypot(b.x - e.x, b.z - e.z));
    if (!targets.length) {
      if (e.needsRepair()) {
        A.rep = (A.rep || 0) + dt;
        if (Math.abs(e.spd) > 1.2) A.rep = 0;
        else if (A.rep >= 8) { e.repairStep(); A.rep = 0; }
        return { thr: 0, steer: 0, brake: true };
      }
      A.rep = 0;
      // Keep opening bots active while the opposite side's queued vehicles are
      // still being built. They advance toward the opposing deployment lane.
      const point = A.spawnTarget || (e.team === this.playerTeam ? this.enemySpawnPoint : this.friendlySpawnPoint) || this.playerSpawnPoint;
      if (!point) return inp;
      const dx = point.x - e.x, dz = point.z - e.z;
      const distance = Math.hypot(dx, dz);
      const heading = this.groundRouteHeading(e, point.x, point.z);
      const error = wrapA(heading - e.hd);
      let throttle = distance > 12 ? 1 : 0;
      if (throttle > 0 && Math.abs(error) > 1.2) throttle = .35;
      return { thr: throttle, steer: clamp(error * 2, -1, 1), brake: false };
    }
    const p = targets[0];
    const eyeE = new THREE.Vector3(e.x, e.y + (e.spec.m.clr + e.spec.m.H) * .72, e.z);
    const eyeP = new THREE.Vector3(p.x, p.y + (p.air === 'heli' ? 1.4 : (p.spec.m.clr + p.spec.m.H) * .72), p.z);
    const visible = p.alive && this.groundLOS(eyeE, eyeP);

    if (visible) {
      A.lastSeen.copy(new THREE.Vector3(p.x, p.y, p.z));
      A.lastSeenT = 12;
      A.lastSearchStarted = false;
      A.lastSearchT = 0;
      A.spawnSearchStarted = false;
      A.spawnSearchT = 0;
    } else {
      A.lastSeenT = Math.max(0, (A.lastSeenT || 0) - dt);
    }

    const mobilityDamaged = !e.canDrive()
      || e.v.modules.some((m) => (m.kind === 'track' || m.kind === 'wheel') && m.hp <= 0);
    if (e.needsRepair() && (!visible || mobilityDamaged)) {
      A.rep = (A.rep || 0) + dt;
      if (Math.abs(e.spd) > 1.2) A.rep = 0;
      else if (A.rep >= 8) { e.repairStep(); A.rep = 0; }
      return { thr: 0, steer: 0, brake: true };
    }
    A.rep = 0;

    const spawn = A.spawnTarget || this.playerSpawnPoint || { x: -126, z: 0 };
    let targetX = visible ? p.x : (A.lastSeenT > 0 ? A.lastSeen.x : spawn.x);
    let targetZ = visible ? p.z : (A.lastSeenT > 0 ? A.lastSeen.z : spawn.z);
    let memorySearch = !visible && A.lastSeenT > 0;
    let spawnSearch = !visible && A.lastSeenT <= 0;
    let dx = targetX - e.x, dz = targetZ - e.z, d = Math.hypot(dx, dz);

    // Briefly search around the last visible point, then fall back to the known spawn marker.
    if (memorySearch && d < 24) {
      if (!A.lastSearchStarted) {
        A.lastSearchStarted = true;
        A.lastSearchT = 4.5;
        A.searchPhase = 0;
      }
      A.lastSearchT = Math.max(0, A.lastSearchT - dt);
      A.searchPhaseT = (A.searchPhaseT || 0) - dt;
      if (A.searchPhaseT <= 0) {
        A.searchPhaseT = 1.1;
        A.searchPhase++;
      }
      if (A.lastSearchT > 0) {
        const angle = A.searchPhase * 2.05 + (A.dir || 1) * .25;
        const radius = 7 + (A.searchPhase % 3) * 3;
        targetX = A.lastSeen.x + Math.sin(angle) * radius;
        targetZ = A.lastSeen.z + Math.cos(angle) * radius;
      } else {
        A.lastSeenT = 0;
        memorySearch = false;
        spawnSearch = true;
        targetX = spawn.x;
        targetZ = spawn.z;
      }
      dx = targetX - e.x; dz = targetZ - e.z; d = Math.hypot(dx, dz);
    }

    // If the player is still missing, the spawn marker becomes the next objective.
    // At the marker, the tank visits a few nearby game waypoints and then scans in place.
    if (spawnSearch) {
      targetX = spawn.x;
      targetZ = spawn.z;
      dx = targetX - e.x; dz = targetZ - e.z; d = Math.hypot(dx, dz);
      if (d < 23) {
        if (!A.spawnSearchStarted) {
          A.spawnSearchStarted = true;
          A.spawnSearchT = 6.5;
          A.spawnSearchPhase = 0;
        }
        A.spawnSearchT = Math.max(0, A.spawnSearchT - dt);
        A.spawnSearchPhaseT = (A.spawnSearchPhaseT || 0) - dt;
        if (A.spawnSearchPhaseT <= 0) {
          A.spawnSearchPhaseT = 1.25;
          A.spawnSearchPhase++;
        }
        if (A.spawnSearchT > 0) {
          const angle = A.spawnSearchPhase * 1.72 + (A.dir || 1) * .35;
          const radius = 6 + (A.spawnSearchPhase % 3) * 3;
          targetX = spawn.x + Math.sin(angle) * radius;
          targetZ = spawn.z + Math.cos(angle) * radius;
        }
        dx = targetX - e.x; dz = targetZ - e.z; d = Math.hypot(dx, dz);
      }
    }

    const R = { rush: [12, 35], balanced: [40, 75], sniper: [80, 130], flank: [35, 70], guard: [55, 90], support: [65, 105] }[A.ps] || [30, 65];
    let thr = 0;
    if (visible) {
      thr = d > R[1] ? 1 : d < R[0] ? -.7 : A.ps === 'flank' ? .6 : 0;
      if (A.ps === 'flank' && d < R[1] + 30) targetX += A.dir * 12;
    } else if (memorySearch || spawnSearch) {
      thr = d > 7 ? 1 : (A.spawnSearchT > 0 || A.lastSearchT > 0 ? .22 : 0);
    }
    if (p.air && visible) thr = d > 60 ? .4 : 0;

    let want = this.groundRouteHeading(e, targetX, targetZ);
    if (!visible && spawnSearch && A.spawnSearchT <= 0 && d < 23) {
      // A simple idle scan once the spawn waypoint has been checked.
      A.idleScan = (A.idleScan || 0) + dt * .55 * (A.dir || 1);
      want = e.hd + Math.sin(A.idleScan) * .7;
      thr = 0;
    }
    if (Math.abs(e.x) > ARENA - 15 || Math.abs(e.z) > ARENA - 15) {
      want = Math.atan2(-e.x, -e.z);
      thr = 1;
    }

    let err = wrapA(want - e.hd);
    if (thr < 0) err = wrapA(Math.atan2(dx, dz) - e.hd);
    inp.steer = clamp(err * 2, -1, 1);
    if (thr > 0 && Math.abs(err) > 1.2) thr = .35;
    if (thr === 0 && Math.abs(err) > .5 && e.spec.m.kind === 'tracked') inp.steer = clamp(err * 2, -1, 1);
    if (thr === 0 && e.spec.m.kind === 'wheeled' && Math.abs(err) > .6 && (visible || memorySearch || (spawnSearch && A.spawnSearchT > 0))) thr = .3;

    A.navT = (A.navT || 0) - dt;
    if (A.navT <= 0) {
      A.navT = .4;
      A.navHeading = this.groundRouteHeading(e, targetX, targetZ);
    }
    if (Number.isFinite(A.navHeading) && (thr > 0 || visible)) {
      err = wrapA(A.navHeading - e.hd);
      inp.steer = clamp(err * 2, -1, 1);
      if (thr > 0 && Math.abs(err) > 1.2) thr = .35;
    }

    A.st += dt;
    if (A.st > 1.6) {
      if (Math.abs(thr) > .2 && Math.hypot(e.x - A.sx, e.z - A.sz) < .8) A.back = 1.4;
      A.sx = e.x; A.sz = e.z; A.st = 0;
    }
    if (A.back > 0) { A.back -= dt; thr = -.65; inp.steer = -inp.steer || 1; }
    inp.thr = thr;

    A.offT -= dt;
    if (A.offT <= 0) {
      A.offT = 1.5 + Math.random() * 2;
      A.off.set((Math.random() - .5) * 1.6, (Math.random() - .3) * .8, (Math.random() - .5) * 1.6);
    }
    const aimBase = visible ? p : A.lastSeenT > 0 ? A.lastSeen : { x: targetX, y: hf(targetX, targetZ), z: targetZ };
    const tp = new THREE.Vector3(
      aimBase.x,
      aimBase.y + (p.air ? 1.4 : (p.spec.m.clr + p.spec.m.H) * .75),
      aimBase.z
    );
    if (visible) {
      tp.add(A.off);
      const playerDistance = Math.hypot(p.x - e.x, p.air === 'heli' ? p.y - e.y : 0, p.z - e.z);
      const leadAmmo = e.curAmmo() || { t: 'MG' };
      const targetVelocity = p === this.pl
        ? this.plVel
        : (A.targetVelocity || (A.targetVelocity = new THREE.Vector3())).set(
          Math.sin(p.hd || 0) * (p.spd || 0), 0, Math.cos(p.hd || 0) * (p.spd || 0)
        );
      if (p.air && p.vel) targetVelocity.copy(p.vel);
      tp.addScaledVector(targetVelocity, playerDistance / SHELL[leadAmmo.t].v * .8);
    }
    e.aim(tp, dt);
    A.fireDelay -= dt;
    const playerDistance = Math.hypot(p.x - e.x, p.air === 'heli' ? p.y - e.y : 0, p.z - e.z);
    const targetProtected = p === this.pl && this.protT > 0;
    if (visible && p.alive && playerDistance < 420 && e.aimErr < .07 && A.fireDelay <= 0 && !targetProtected) {
      const tu = new THREE.Vector3();
      e.v.tu.getWorldPosition(tu);
      if (this.groundLOS(tu, tp)) {
        const shots = e.tryFire() || (!e.ammo.some((a) => a.c > 0) ? e.tryFireMG() : null);
        if (shots) {
          for (const s of (Array.isArray(shots) ? shots : [shots])) {
            s.dir.x += (Math.random() - .5) * .014;
            s.dir.y += (Math.random() - .5) * .008;
            s.dir.z += (Math.random() - .5) * .014;
            s.dir.normalize();
            this.addShell(s);
          }
          e.rl *= 1.25;
          A.fireDelay = .4 + Math.random();
        }
        if (e.mg && playerDistance < 115 && Math.random() < dt * 2.5) { const mgShot = e.tryFireMG(); if (mgShot) this.addShell(mgShot); }
        if (e.sec && playerDistance > 60 && Math.random() < dt * .12) {
          const s2 = e.tryFireSec();
          if (s2) { s2.target = p; this.addShell(s2); }
        }
      }
    }
    return inp;
  }

  // ───────────── shells ─────────────
  addShots(shots) {
    if (!shots) return;
    const list = Array.isArray(shots) ? shots : [shots];
    this.sendNetworkPlayerShots(list.filter((shot) => shot && shot.from === this.pl));
    for (const shot of list) this.addShell(shot, false);
  }
  acquireProjectile(geometry, material) {
    const key = geometry === misGeo ? 'missile:' + material.uuid : 'shell:' + material.uuid;
    const pool = this.projectileMeshPools.get(key);
    const mesh = pool && pool.length ? pool.pop() : new THREE.Mesh(geometry, material);
    mesh.userData.projectilePoolKey = key;
    return mesh;
  }
  releaseProjectile(shell) {
    if (!shell) return;
    const mesh = shell.m;
    if (mesh?.isMesh) {
      mesh.removeFromParent();
      const key = mesh.userData.projectilePoolKey;
      if (key) {
        let pool = this.projectileMeshPools.get(key);
        if (!pool) this.projectileMeshPools.set(key, pool = []);
        if (pool.length < 256) {
          mesh.position.set(0, 0, 0);
          mesh.quaternion.identity();
          mesh.scale.setScalar(1);
          mesh.visible = true;
          pool.push(mesh);
        }
      }
    }
    shell.active = false;
    shell.pos = shell.dir = shell.a = shell.from = shell.target = null;
    shell.networkProjectileId = shell.networkProjectileUpdateSequence = undefined;
    shell.networkSync = null;
    shell.flak = shell.flakTargetTeam = shell.networkVisualOnly = shell.networkSilent = undefined;
    if (shell.vel) shell.vel.set(0, 0, 0);
    if (this.projectileStatePool.length < 512) this.projectileStatePool.push(shell);
  }
  addShell(s, transmit = true) {
    const type = shellAmmoType(s);
    if (!type) { console.warn('Ignored projectile without a valid ammo type.'); return null; }
    const T = SHELL[type];
    const fallbackMat = trMat[s.from.team ? 1 : 0];
    const projectileMat = ammoBulletMats[type] || fallbackMat;
    if (transmit && this.networkMode && s.from === this.pl) this.sendNetworkPlayerShots([s]);
    if (this.networkMode && this.networkRole === 'host' && s.from && s.from.networkAIId && !T.guided && !T.rocket) {
      this.sendNetworkPacket({type:'battle-ai-shot',role:this.networkRole,aiId:s.from.networkAIId,
        ammo:{t:type,n:String(s.a.n||type).slice(0,60),pen:clamp(Number(s.a.pen)||0,0,5000)},
        pos:s.pos.toArray(),dir:s.dir.toArray(),speed:Number(s.v)||T.v});
    }
    // P-51D MG rounds are simulated normally, but their individual flight meshes
    // are omitted. This keeps six-gun strafing light; impacts still register normally.
    const impactOnlyTracer = T.small && type === 'MG' && s.from && String(s.from.name || '').startsWith('P-51D');
    const p51MachineGunLife = T.small && type === 'MG' && s.from && s.from.name === 'P-51D' ? 3.6 : null;
    const shellLife = T.guided ? 9 : s.flak ? 3.5 : p51MachineGunLife || (T.small ? 5 : 4.5);
    const shell = this.projectileStatePool.pop() || {
      vel: new THREE.Vector3(),
      stepFrom: new THREE.Vector3(),
      stepVector: new THREE.Vector3(),
      stepDirection: new THREE.Vector3(),
      stepTo: new THREE.Vector3(),
      targetVector: new THREE.Vector3(),
      lookTarget: new THREE.Vector3(),
      tracerPosition: new THREE.Vector3(),
      tracerPlaceholder: { position: null, lookAt() {} },
      active: false
    };
    shell.tracerPlaceholder.position = shell.tracerPosition;
    shell.pos = s.pos;
    shell.dir = s.dir;
    shell.a = s.a;
    shell.v = s.v;
    shell.from = s.from;
    shell.target = s.target || null;
    shell.flak = s.flak || 0;
    shell.flakTargetTeam = s.flakTargetTeam;
    shell.networkVisualOnly = s.networkVisualOnly === true;
    shell.networkProjectileId = s.networkProjectileId;
    shell.networkProjectileUpdateSequence = Number(s.networkProjectileUpdateSequence) || 0;
    shell.networkSilent = s.networkSilent === true;
    shell.networkSync = null;
    shell.smokeTimer = Number(s.smokeTimer) || 0;
    const m = impactOnlyTracer
      ? shell.tracerPlaceholder
      : this.acquireProjectile(T.guided || T.rocket ? misGeo : geoT, projectileMat);
    if (!impactOnlyTracer) {
      if (T.rocket) {
        // Larger arcade-only visual tracer so rockets remain readable in shared battles.
        m.scale.set(1.55, 1.55, 2.35);
      }
      if (T.small) {
        // The Impala Mk I's in-game 7.62 mm MG round is deliberately easier to see than its fine tracer streak.
        const impalaGunRound = type === 'MG' && s.from && s.from.name === 'Impala Mk I';
        const size = impalaGunRound ? .9 : .6;
        m.scale.set(size, size, impalaGunRound ? .88 : .7);
      }
      m.position.copy(s.pos);
      this.scene.add(m);
    } else {
      m.position.copy(s.pos);
    }
    shell.m = m;
    shell.impactOnlyTracer = impactOnlyTracer;
    shell.vel.copy(s.dir).multiplyScalar(s.v);
    shell.life = shellLife;
    shell.dist = 0;
    shell.active = true;
    this.shells.push(shell);
    if (!s.networkSilent) {
      if (!T.small) { this.fx.burst(s.pos, 0xffc34d, 6, 5, .25); this.fx.puff(s.pos, 0xd8d2c4, 2, 1.2, 1); }
      let playGunSound = true;
      if (T.small) {
        // High-rate machine guns share one sound event per vehicle every 85 ms.
        // All rounds still fire and deal their normal damage.
        const owner = s.from === this.pl ? 'local-player'
          : String(s.from && (s.from.networkAIId || s.from.networkId || s.from.name) || 'vehicle');
        const now = performance.now();
        const nextSoundAt = this.smallGunSoundTimers.get(owner) || 0;
        playGunSound = now >= nextSoundAt;
        if (playGunSound) this.smallGunSoundTimers.set(owner, now + 85);
      }
      if (playGunSound) sGun(
        T.guided ? 'missile' : T.rocket ? 'rocket' : type === 'MG' ? 'mg' : T.small ? 'ac' : 'gun',
        this.dl(s.pos),
        s.from === this.pl,
        {
          vehicle: s.from && s.from.name,
          weapon: type === 'MG' && s.from && s.from.mg ? s.from.mg.name : s.from && s.from.spec && s.from.spec.gun && s.from.spec.gun.name || s.a.n,
          ammo: type,
          power: s.from && s.from.spec && s.from.spec.mass ? Math.sqrt(s.from.spec.mass / 20) : 1
        }
      );
    }
    return shell;
  }
  // distance from the listener (camera) for sound falloff
  dl(p) { return this.cam.position.distanceTo(p); }
  stepShells(dt) {
    this.networkProjectileSyncTimer = Math.max(0, (this.networkProjectileSyncTimer || 0) - dt);
    const syncNetworkProjectiles = this.networkMode && this.networkProjectileSyncTimer <= 0;
    if (syncNetworkProjectiles) this.networkProjectileSyncTimer = .08;
    const projectileUpdates = [];
    let activeShells = 0;
    for (let shellIndex = 0; shellIndex < this.shells.length; shellIndex++) {
      const s = this.shells[shellIndex];
      const type = shellAmmoType(s);
      if (!type) { this.releaseProjectile(s); continue; }
      const T = SHELL[type];
      // Every machine-gun bullet gets continuous collision checks along its path.
      // Three-metre swept segments preserve reliable hits without restoring per-frame
      // projectile meshes for the P-51D.
      // MG rounds use a longer swept ray. Armour is still tested along the
      // complete segment, reducing repeated raycasts without skipping plates.
      const collisionStep = T.small && type === 'MG' ? 15 : 3;
      const n = Math.max(1, Math.ceil(s.vel.length() * dt / collisionStep));
      const h = dt / n;
      for (let i = 0; i < n && s.life > 0; i++) {
        // Smoke trails are visual only; emit them at a controlled interval
        // instead of allocating a new mesh on every physics substep.
        if (T.rocket || T.guided) {
          s.smokeTimer = Math.max(0, (Number(s.smokeTimer) || 0) - h);
          if (s.smokeTimer <= 0) {
            if (T.rocket) this.fx.puff(s.m.position, 0xc8cbd0, 1.15, .5, .32);
            else this.fx.puff(s.m.position, 0xcfcfcf, 1.5, .8, .3);
            s.smokeTimer = T.rocket ? .12 : .16;
          }
        }
        if (s.networkVisualOnly && s.networkProjectileId) {
          const from = s.stepFrom.copy(s.m.position);
          const sync = s.networkSync;
          if (sync) {
            sync.elapsed = Math.min(sync.duration, sync.elapsed + h);
            const blend = sync.duration > 0 ? clamp(sync.elapsed / sync.duration, 0, 1) : 1;
            s.m.position.lerpVectors(sync.fromPos, sync.toPos, blend);
            s.vel.lerpVectors(sync.fromVel, sync.toVel, blend);
            if (blend >= 1) s.networkSync = null;
          } else {
            if (T.rocket) s.vel.y -= 9.81 * h * .3;
            s.m.position.addScaledVector(s.vel, h);
          }
          s.dist += from.distanceTo(s.m.position);
          continue;
        }
        if (T.guided) {
          const tg = s.target ? s.targetVector.set(s.target.x, s.target.y + 1.3, s.target.z)
            : s.from === this.pl ? s.targetVector.copy(this.aimPt) : null;
          if (tg) s.vel.lerp(tg.sub(s.m.position).setLength(T.v), Math.min(1, 2.5 * h));
        } else s.vel.y -= 9.81 * h * (T.rocket ? .3 : 1);
        const from = s.stepFrom.copy(s.m.position);
        const step = s.stepVector.copy(s.vel).multiplyScalar(h);
        const len = step.length(), dir = s.stepDirection.copy(step).normalize();
        let best = null;
        if (!s.networkVisualOnly) {
          for (const u of this.units) {
            const networkAIFire = !!(s.from && s.from.networkAIId);
            if (u === s.from || (u.networkPlayer && s.from !== this.pl && !networkAIFire) ||
                (u.team || 0) === ((s.from && s.from.team) || 0)) continue;
            // Machine-gun rounds pass through wrecks. They only trigger hit feedback
            // and damage calculations against vehicles that are still alive.
            if (T.small && type === 'MG' && !u.alive) continue;
            const rad = u.air ? 11 : u.spec.m.L * .75 + 1;
            const dx = u.x - from.x, dy = u.y + 1.2 - from.y, dz = u.z - from.z;
            const along = clamp(dx * dir.x + dy * dir.y + dz * dir.z, 0, len);
            const offX = dx - dir.x * along, offY = dy - dir.y * along, offZ = dz - dir.z * along;
            if (offX * offX + offY * offY + offZ * offZ > rad * rad) continue;
            const hh = traceArmor(u, from, dir, len);
            if (hh && (!best || hh.distance < best.h.distance)) best = { u, h: hh };
          }
        }
        const to = s.stepTo.copy(from).add(step);
        if (s.networkVisualOnly) {
          s.m.position.copy(to); s.dist += len;
          continue;
        }
        // Shared airfield flak proximity effect; source selects the opposing aircraft team.
        if (s.flak) {
          const targetTeam = s.flakTargetTeam === undefined ? 1 : s.flakTargetTeam;
          const tg = this.units.find((u) => ((u.team || 0) === targetTeam) && u.alive && u.air &&
            Math.hypot(u.x - to.x, u.y + 1.5 - to.y, u.z - to.z) < 7);
          if (tg) {
            const protectedPlayer = tg === this.pl && this.protT > 0;
            this.fx.burst(to, protectedPlayer ? 0x9be7ff : 0x555555, 8, 6, .5);
            this.fx.puff(to, protectedPlayer ? 0x9be7ff : 0x333333, 3, 1.5, 1.2);
            if (protectedPlayer) {
              this.say('SPAWN SHIELD BLOCKED ENEMY AA', 1.4);
            } else {
              tg.shp -= 16;
              if (tg.shp <= 0) {
                const enemySource = !!(s.from && s.from.team);
                tg.kill(enemySource ? 'Shot down by enemy airfield AA' : 'Shot down by airfield AA');
                this.feed(enemySource
                  ? '✈ Enemy airfield AA shot down ' + tg.name
                  : '✈ Airfield AA shot down ' + tg.name, enemySource ? '#fca5a5' : '#86efac');
              }
            }
            s.life = 0;
            break;
          }
        }
        if (best && best.u === this.pl && this.protT > 0) { this.fx.burst(best.h.point, 0x9be7ff, 6, 4, .3); s.life = 0; break; }
        if (best) { this.impact(s, best.u, best.h, dir); s.life = 0; break; }
        if (to.y < hf(to.x, to.z)) { this.groundHit(s, to); s.life = 0; break; }
        // High-flying MG rounds cannot reach ground obstacles. Skip the expensive
        // obstacle-list scan unless the swept path is close to terrain level.
        const machineGunRound = T.small && type === 'MG';
        const midX = (from.x + to.x) * .5, midZ = (from.z + to.z) * .5;
        const groundAlongPath = Math.max(hf(from.x, from.z), hf(midX, midZ), hf(to.x, to.z));
        const needsObstacleTest = !machineGunRound || Math.min(from.y, to.y) < groundAlongPath + 18;
        const ob = needsObstacleTest ? this.obs.find((o) => {
          if (o.hp <= 0) return false;
          // Test the full projectile step, not only its end point, so narrow tree trunks are not skipped.
          const dx = to.x - from.x, dz = to.z - from.z;
          const lenSq = dx * dx + dz * dz || 1;
          const along = clamp(((o.x - from.x) * dx + (o.z - from.z) * dz) / lenSq, 0, 1);
          const px = from.x + dx * along, pz = from.z + dz * along, py = from.y + (to.y - from.y) * along;
          return Math.hypot(o.x - px, o.z - pz) < o.r && py < hf(o.x, o.z) + (o.h || (o.k === 'tree' ? 5 : 2.2));
        }) : null;
        if (ob) {
          if (ob.k === 'tree') {
            // HE-style blast shells burst against trees rather than passing through them.
            this.knock(ob, from.x, from.z);
            if (T.splash) {
              this.groundHit(s, to);
              s.life = 0;
              break;
            }
            if (T.small) { s.life = 0; break; }
            s.vel.multiplyScalar(.85);
          } else { this.groundHit(s, to); s.life = 0; break; }
        }
        s.m.position.copy(to); s.dist += len;
      }
      s.life -= dt;
      if (this.networkMode && s.from === this.pl && s.networkProjectileId &&
        (T.guided || T.rocket) && (syncNetworkProjectiles || s.life <= 0)) {
        s.networkProjectileUpdateSequence = (Number(s.networkProjectileUpdateSequence) || 0) + 1;
        projectileUpdates.push({
          projectileId: s.networkProjectileId,
          sequence: s.networkProjectileUpdateSequence,
          ammo: { t: type, n: String(s.a.n || type).slice(0, 60), pen: clamp(Number(s.a.pen) || 0, 0, 5000) },
          pos: s.m.position.toArray(),
          velocity: s.vel.toArray(),
          life: Math.max(0, s.life),
          active: s.life > 0,
          interval: .08
        });
      }
      s.m.lookAt(s.lookTarget.copy(s.m.position).add(s.vel));
      if (s.life <= 0) this.releaseProjectile(s);
      else this.shells[activeShells++] = s;
    }
    if (projectileUpdates.length) this.sendNetworkProjectileStates(projectileUpdates);
    this.shells.length = activeShells;
  }
  groundHit(s, p) {
    const type = shellAmmoType(s);
    if (!type) { if (s) s.life = 0; return; }
    if (s?.m && p) s.m.position.copy(p);
    const T = SHELL[type];
    sGround(this.dl(p), !!T.splash && !T.small, { ammo: type, source: s.from && s.from.name });
    this.fx.burst(p, 0x6b5a3a, T.splash ? 16 : 6, T.splash ? 9 : 5, .8);
    if (T.splash && !T.small) { this.fx.puff(p, 0x4a4036, 4, 1.6, 2); this.fx.burst(p, 0xff9a2a, 10, 8, .35); }
    if (T.splash) for (const u of this.units) if (u !== s.from && (!u.networkPlayer || s.from === this.pl || (this.networkMode && s.from && s.from.networkAIId)) && (u.team || 0) !== ((s.from && s.from.team) || 0) && Math.hypot(u.x - p.x, u.z - p.z) < T.splash + u.spec.m.L * .5 && Math.abs(u.y - p.y) < 6) {
      if (u === this.pl && this.protT > 0) continue;
      if (u.networkPlayer && (s.from === this.pl || (this.networkMode && this.networkRole === 'host' && s.from && s.from.networkAIId))) {
        if (Number(u.networkSpawnShield) > 0) {
          this.fx.burst(new THREE.Vector3(u.x, u.y + 1.5, u.z), 0x9be7ff, 8, 4, .3);
          this.say('OPPONENT SPAWN SHIELD ACTIVE', 1.0);
          continue;
        }
        u.onDebris = (d) => this.fx.addDebris(d);
        const wasAlive = u.alive, R = blast(u, p, s.a);
        if (R) {
          this.noteUnitDamage(u, s, !!(R.hits && R.hits.size));
          if (s.from === this.pl) this.sendNetworkPlayerDamage(u, s.a, R);
          this.report(s, u, R, wasAlive);
        }
        continue;
      }
      u.onDebris = (d) => this.fx.addDebris(d);
      for (const md of u.v.modules) if (md.hp <= 0) md.destroyFlashUntil = 0;
      const wasAlive = u.alive, R = blast(u, p, s.a);
      if (R) {
        this.noteUnitDamage(u, s, !!(R.hits && R.hits.size));
        if (u.networkAI) this.sendNetworkAIDamage(u, R, s.a);
        this.report(s, u, R, wasAlive);
      }
    }
  }
  addBattleRewards(sl = 0, rp = 0, vehicleName = this.pl && this.pl.name) {
    const silver = Math.max(0, Math.floor(Number(sl) || 0));
    const research = Math.max(0, Math.floor(Number(rp) || 0));
    this.earnSL = (Number(this.earnSL) || 0) + silver;
    this.earnRP = (Number(this.earnRP) || 0) + research;
    const vehicle = VEH[vehicleName] || (this.pl && VEH[this.pl.name]);
    if (research > 0 && vehicle) {
      this.earnRPByTree = this.earnRPByTree || Object.create(null);
      const key = vehicle.nat + '|' + vehicle.cat;
      this.earnRPByTree[key] = (Number(this.earnRPByTree[key]) || 0) + research;
    }
    if ((silver || research) && this.onProgress) this.onProgress();
    return { sl: silver, rp: research };
  }
  noteUnitDamage(unit, shot, damaged) {
    if (!unit || !shot || !damaged) return;
    unit.lastDamageCredit = {
      byLocalPlayer: shot.from === this.pl,
      vehicleName: String(shot.from && shot.from.name || ''),
      ammo: {
        t: String(shot.a && shot.a.t || ''),
        n: String(shot.a && (shot.a.n || shot.a.t) || 'Unknown ammo').slice(0, 60)
      },
      at: performance.now()
    };
  }
  awardPlayerKill(unit, ammo, rewardVehicleName = unit.lastDamageCredit?.vehicleName || (this.pl && this.pl.name)) {
    if (!unit || unit === this.pl || unit.team === this.pl?.team || unit.killRewardGranted || this.test) return false;
    unit.killRewardGranted = true;
    this.kills = (Number(this.kills) || 0) + 1;
    const sl = Math.round(900 + (VEH[unit.name]?.br || 0) * 260);
    const rp = Math.round(500 + (VEH[unit.name]?.br || 0) * 160);
    this.addBattleRewards(sl, rp, rewardVehicleName);
    const now = performance.now();
    const streak = this.killStreak && now <= this.killStreak.until
      ? this.killStreak
      : { count: 0, sl: 0, rp: 0, until: 0, title: '' };
    streak.count++;
    streak.sl += sl;
    streak.rp += rp;
    streak.until = now + 6000;
    const crash = unit.air === 'plane' &&
      /crash|tree collision|hard landing|belly landing|ground landing|wing torn off/i.test(String(unit.deathReason || ''));
    streak.title = streak.count > 1 ? streak.count + 'X TARGETS DESTROYED'
      : crash ? 'ENEMY CRASHED' : 'TARGET DESTROYED';
    this.killStreak = streak;
    this.killCreditNotice = {
      playerName: String(this.localPlayerName || this.networkLocalName || 'Player').slice(0, 30),
      ammoName: (() => {
        const raw = String(ammo && (ammo.n || ammo.t) || unit.lastDamageCredit?.ammo?.n || 'Unknown ammo')
          .replace(/^\d+\s*[×x]\s*/i, '').trim();
        const calibre = raw.match(/^\d+(?:\.\d+)?\s*mm\b/i);
        return (calibre ? calibre[0].replace(/\s+/g, ' ') : (raw.match(/^[A-Z0-9][A-Z0-9./_-]*/i)?.[0] || raw.split(/\s+/)[0] || 'Unknown')).slice(0, 24);
      })(),
      targetName: String(unit.networkPlayer ? (unit.displayName || unit.name) : (unit.name || 'Enemy vehicle')).slice(0, 60),
      until: now + 7500
    };
    this.feed((crash ? '✈ ENEMY CRASHED: ' : '✖ ') + unit.name + ' (+' + sl + ' SL, +' + rp + ' RP)', '#fca5a5');
    // The kill banner already displays this event; avoid a duplicate centre-screen panel.
    sUi('kill');
    this.fx.burst(new THREE.Vector3(unit.x, unit.y + 1.5, unit.z), 0xff7a1a, 30, 12, 1);
    return true;
  }
  awardDelayedKill(unit) {
    const credit = unit && unit.lastDamageCredit;
    if (!credit || !credit.byLocalPlayer || unit.killRewardGranted ||
      performance.now() - (Number(credit.at) || 0) > 90000) return false;
    return this.awardPlayerKill(unit, credit.ammo, credit.vehicleName);
  }
  impact(s, u, h, dir) {
    const type = shellAmmoType(s);
    if (!type) return;
    if (s?.m && h?.point) s.m.position.copy(h.point);
    const networkTarget = u.networkPlayer && s.from === this.pl;
    if (networkTarget && Number(u.networkSpawnShield) > 0) {
      this.fx.burst(h.point, 0x9be7ff, 8, 5, .3);
      this.say('OPPONENT SPAWN SHIELD ACTIVE', 1.0);
      return;
    }
    u.onDebris = (d) => this.fx.addDebris(d);
    // Each new shell ends previous destruction flashes; newly destroyed parts may flash.
    for (const md of u.v.modules) if (md.hp <= 0) md.destroyFlashUntil = 0;
    const airHealthBefore = Number.isFinite(u.shp) ? u.shp : null;
    const wasAlive = u.alive, R = resolveHit(u, h, dir, s.a, s.dist, s.from);
    const T = SHELL[type];
    sHit(R.kind, this.dl(h.point), !T.small, u === this.pl, { ammo: type, source: s.from && s.from.name, weapon: s.a.n });
    if (u.air && u.alive) {
      u.shp -= T.dmg * (T.splash ? 1.6 : 1) * (R.kind === 'pen' ? 1 : .7);
      if (u.shp < u.shpMax * .45 && !u.fire && Math.random() < .25) { u.fire = 12; R.events.push('FIRE'); }
      if (u.shp <= 0) u.kill(u.air === 'plane' ? 'Airframe destroyed' : 'Helicopter destroyed', R);
    }
    const airHealthDamaged = airHealthBefore !== null && Number.isFinite(u.shp) && u.shp < airHealthBefore;
    this.noteUnitDamage(u, s, !!(R.hits && R.hits.size) || airHealthDamaged);
    if (networkTarget) this.sendNetworkPlayerDamage(u, s.a, R);
    if (u.networkAI) this.sendNetworkAIDamage(u, R, s.a);
    this.fx.burst(h.point, R.kind === 'ricochet' ? 0xfff2a0 : R.kind === 'pen' ? 0xffa030 : 0xcfcfcf, R.kind === 'pen' ? 12 : 7, 7, .45);
    if (T.splash && !T.small) this.fx.puff(h.point, 0x3a342e, 3, 1.4, 1.5);
    if (R.kind === 'ricochet' && R.refl) { const rd = R.refl.clone().transformDirection(u.g.matrixWorld); this.fx.burst(h.point.clone().addScaledVector(rd, 1.5), 0xfde047, 3, 3, .3); }
    this.report(s, u, R, wasAlive);
  }
  report(s, u, R, wasAlive) {
    const type = shellAmmoType(s);
    if (!type) return;
    const mine = s.from === this.pl, onMe = u === this.pl;
    const ev = [...new Set(R.events)].filter((x) => !/damaged$/.test(x) || R.events.length < 4).slice(0, 4).join(', ');
    const txt = R.kind === 'ricochet' ? 'Ricochet' : R.kind === 'nopen' ? 'Non-penetration' : R.kind === 'blast' ? 'Near miss' : R.kind === 'part' ? 'Hit' : 'Penetration';
    if (mine && !this.networkMode && !u.team) return;
    if (mine) {
      // Machine guns and autocannons fire many rounds, so non-penetrating hits are shown too, but at most every ~1.2 s
      // (penetrations and kills always replace what is on screen).
      const small = SHELL[type].small, now = performance.now();
      const blastDamage = R.kind === 'blast' && R.hits && R.hits.size > 0;
      const showDamageXray = R.kind !== 'blast' || blastDamage;
      const smallHitcamReady = !small || now - (Number(this.hcLast) || 0) >= 160;
      let hitcamR = R;
      if (small && R.hits && R.hits.size) {
        this.smallHitcamPending = this.smallHitcamPending || new Map();
        let pending = this.smallHitcamPending.get(u);
        if (!pending) pending = { hits: new Set(), events: [], latest: R, at: now };
        for (const id of R.hits) pending.hits.add(id);
        pending.events.push(...(R.events || []));
        pending.latest = R;
        pending.at = now;
        this.smallHitcamPending.set(u, pending);
        if (smallHitcamReady || R.killed) {
          hitcamR = { ...pending.latest, hits: new Set(pending.hits), events: [...new Set(pending.events)] };
          this.smallHitcamPending.delete(u);
        } else {
          hitcamR = null;
        }
      } else if (small) {
        hitcamR = R.killed ? R : null;
      }
      if (showDamageXray && (!small || wasAlive) &&
          (blastDamage || !small || (hitcamR && (hitcamR.hits.size > 0 || hitcamR.killed)))) {
        const result = hitcamR || R;
        const label = result.overpressure
          ? 'OVERPRESSURE · CREW · ' + (result.kind === 'pen' ? 'PENETRATION' : 'NO PENETRATION')
          : blastDamage
            ? 'Blast damage · ' + result.hits.size + ' parts'
            : small ? 'Burst on ' + (result.zone || 'target') : txt + (ev ? ': ' + ev : '');
        this.showHitcam(u, result, label, false, small && !blastDamage);
        this.hcLast = now;
      }
      if (wasAlive && !u.alive) this.awardPlayerKill(u, s.a);
      else if (R.kind !== 'blast' && (!small || R.kind === 'pen' || this.msgT <= 0)) this.say(txt + (ev ? ' – ' + ev : ''), 1.8);
    } else if (onMe) {
      this.flash = R.hits; this.flashT = 2.2;
      if (R.kind !== 'blast' || R.hits.size) this.feed((R.kind === 'pen' ? '⚠ You were penetrated' : R.kind === 'ricochet' ? 'Enemy shell ricocheted' : R.kind === 'nopen' ? 'Armor held' : 'You were hit') + (ev ? ': ' + ev : '') + ' (' + (R.zone || '') + ')', R.kind === 'pen' ? '#fca5a5' : '#e5e7eb');
      if (wasAlive && !u.alive) { this.killer = s.from; this.killR = R; this.killTxt = txt + (ev ? ': ' + ev : ''); }
    }
  }

  flushSmallHitcamPending() {
    const pendingMap = this.smallHitcamPending;
    if (!pendingMap || !pendingMap.size) return;
    const now = performance.now();
    if (now - (Number(this.hcLast) || 0) < 160) return;
    let chosenUnit = null, chosen = null;
    for (const [unit, pending] of pendingMap) {
      if (!chosen || pending.at > chosen.at) { chosenUnit = unit; chosen = pending; }
    }
    if (!chosen || !chosenUnit) return;
    pendingMap.delete(chosenUnit);
    const R = { ...chosen.latest, hits: new Set(chosen.hits), events: [...new Set(chosen.events)] };
    const label = R.overpressure
      ? 'OVERPRESSURE · CREW · ' + (R.kind === 'pen' ? 'PENETRATION' : 'NO PENETRATION')
      : 'Burst on ' + (R.zone || 'target');
    this.showHitcam(chosenUnit, R, label, false, true);
    this.hcLast = now;
  }

  // ───────────── hit camera: a 3D X-ray replica of what your shell did ─────────────
  // stack = add this hit to the replica already on screen (machine guns / autocannons: every round shows).
  showHitcam(u, R, label, still, stack) {
    const H = this.hc;
    R.frags = R.kind === 'nopen' && !R.overpressure && R.refl
      ? Array.from({ length: 7 }, () => R.refl.clone().add(new THREE.Vector3(Math.random() - .5, Math.random() - .5, Math.random() - .5).multiplyScalar(1.1)).normalize())
      : null;
    if (stack && H.rep && H.u === u && H.t < H.end - .5 && !H.still) {
      H.list.push({ R, t0: H.t }); if (H.list.length > 40) H.list.shift();
      syncHitcamReplica(H.rep, u.v);
      H.rep.crewSwitchingRoles = new Set(u.getCrewSwitchingRoles());
      for (const id of R.hits) H.hits.add(id);
      paintDamage(H.rep, H.hits, performance.now(), u.time);
      appendHitcamProjectiles(H.rep.root, H.projectiles, R);
      H.end = H.t + 4;
      const n = H.list.length, pens = H.list.filter((x) => x.R.kind === 'pen').length;
      H.baseLabel = label + ' · ' + n + ' hits' + (pens ? ' (' + pens + ' pen.)' : '');
      const switching = u.getCrewSwitchingRoles();
      $('hctxt').textContent = H.baseLabel + (switching.length ? ' · ' + switching.map((role) => role.toUpperCase() + ' SWITCHING').join(' / ') : '');
      $('hctxt').style.color = switching.length ? '#ffb020' : pens || R.killed || R.overpressure ? '#ff8a5a' : '#cbd5e1';
      return;
    }
    H.still = !!still;
    if (H.rep) H.scene.remove(H.rep.root);
    for (const projectile of H.projectiles || []) {
      projectile.mesh.removeFromParent(); disposeHitcamProjectile(projectile.mesh);
    }
    H.projectiles = [];
    const rep = buildVehicle(u.name, 0);
    syncHitcamReplica(rep, u.v);
    // The hit-camera is a second render of the same vehicle. Batch its outer
    // armour only; individual source plates stay attached for the real hit tests.
    batchVehicleArmorRenderMeshes(rep);
    H.hits = new Set(R.hits);
    rep.crewSwitchingRoles = new Set(u.getCrewSwitchingRoles());
    setView(rep, R.overpressure ? 'pen' : 'xray'); paintDamage(rep, H.hits, performance.now(), u.time, H.armorHits);
    rep.lines = new THREE.Group(); rep.root.add(rep.lines);
    H.scene.add(rep.root); H.rep = rep; H.u = u; H.list = [{ R, t0: 0 }]; H.t = 0; H.end = 4.5;
    const e = R.entry || new THREE.Vector3(0, 1, 0), dL = R.dirL || new THREE.Vector3(0, 0, -1);
    const focus = R.focus || e;
    const side = new THREE.Vector3().crossVectors(dL, new THREE.Vector3(0, 1, 0)).normalize();
    if (side.lengthSq() < .1) side.set(1, 0, 0);
    const hullRotation = u.v.root.quaternion.clone();
    H.cam.position.copy(focus).addScaledVector(side, 6.5).addScaledVector(dL, -4).add(new THREE.Vector3(0, 3.2, 0))
      .applyQuaternion(hullRotation);
    H.look = focus.clone().addScaledVector(dL, 1).applyQuaternion(hullRotation);
    H.baseLabel = label;
    const switching = u.getCrewSwitchingRoles();
    $('hctxt').textContent = label + (switching.length ? ' · ' + switching.map((role) => role.toUpperCase() + ' SWITCHING').join(' / ') : '');
    $('hcname').textContent = u.name;
    $('hctxt').style.color = switching.length ? '#ffb020' : R.kind === 'pen' || R.kind === 'blast' || R.killed || R.overpressure ? '#ff8a5a' : R.kind === 'ricochet' ? '#fde047' : '#cbd5e1';

    const ammoDetonated = !!(R.killed && /^ammo rack detonated$/i.test(u.deathReason || ''));
    H.orbit = ammoDetonated;
    H.orbitCenter = new THREE.Vector3(0, Math.max(.35, (rep.spec?.m?.H || 1) * .48), 0)
      .applyQuaternion(hullRotation);
    H.orbitRadius = Math.max(9, (rep.L || 5) * 1.8);
    H.orbitHeight = Math.max(4.5, (rep.spec?.m?.H || 1) * 1.15 + 2.5);
    H.orbitStartYaw = Math.atan2(H.cam.position.x - H.orbitCenter.x, H.cam.position.z - H.orbitCenter.z);
    H.orbitDuration = 3.8;
    appendHitcamProjectiles(H.rep.root, H.projectiles, R);
    $('hitcam').style.display = 'block';
    this.hitcamVisualRefresh = 0;
  }
  stepHitcam(dt) {
    const H = this.hc; if (!H.rep) return; H.t += dt;
    if (H.t > H.end) {
      $('hitcam').style.display = 'none';
      for (const projectile of H.projectiles || []) {
        projectile.mesh.removeFromParent(); disposeHitcamProjectile(projectile.mesh);
      }
      H.projectiles = [];
      return;
    }
    for (const projectile of H.projectiles || []) {
      projectile.elapsed += dt;
      if (projectile.elapsed < projectile.delay) continue;
      const progress = clamp((projectile.elapsed - projectile.delay) / projectile.duration, 0, 1);
      const direction = projectile.to.clone().sub(projectile.from);
      projectile.mesh.position.copy(projectile.from).lerp(projectile.to, progress);
      if (direction.lengthSq() > .001) {
        projectile.mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), direction.normalize());
      }
      if (progress >= 1) {
        H.scene.remove(projectile.mesh);
        disposeHitcamProjectile(projectile.mesh);
        projectile.done = true;
      }
    }
    H.projectiles = (H.projectiles || []).filter((projectile) => !projectile.done);
    this.hitcamVisualRefresh = (Number(this.hitcamVisualRefresh) || 0) + dt;
    if (this.hitcamVisualRefresh >= .1) {
      this.hitcamVisualRefresh %= .1;
      const switching = H.u && typeof H.u.getCrewSwitchingRoles === 'function' ? H.u.getCrewSwitchingRoles() : [];
      H.rep.crewSwitchingRoles = new Set(switching);
      paintDamage(H.rep, H.hits, performance.now(), H.u ? H.u.time : null);
      if (H.baseLabel) {
        $('hctxt').textContent = H.baseLabel + (switching.length ? ' · ' + switching.map((role) => role.toUpperCase() + ' SWITCHING').join(' / ') : '');
        if (switching.length) $('hctxt').style.color = '#ffb020';
      }
    }
    // No lingering bullet/penetration lines; paintDamage controls module states.
    if (H.orbit) {
      const progress = Math.min(1, H.t / H.orbitDuration);
      const eased = progress * progress * (3 - 2 * progress);
      const yaw = H.orbitStartYaw + Math.PI * 2 * eased;
      H.cam.position.set(
        H.orbitCenter.x + Math.sin(yaw) * H.orbitRadius,
        H.orbitCenter.y + H.orbitHeight,
        H.orbitCenter.z + Math.cos(yaw) * H.orbitRadius
      );
      H.cam.lookAt(H.orbitCenter);
    } else {
      H.cam.lookAt(H.look);
    }
  }

  // ───────────── multiplayer ─────────────
  sendNetworkPacket(packet) {
    if (typeof this.networkSend !== 'function') return Promise.resolve(false);
    try {
      return Promise.resolve(this.networkSend(packet)).then(() => true).catch((error) => {
        if (packet && packet.type === 'battle-ai-state') this.networkAISendFailed = true;
        console.warn('Battle network update failed:', error);
        return false;
      });
    } catch (error) {
      if (packet && packet.type === 'battle-ai-state') this.networkAISendFailed = true;
      console.warn('Battle network update could not be queued:', error);
      return Promise.resolve(false);
    }
  }
  sendNetworkPlayerShots(shots) {
    if (!this.networkMode || !this.pl || !Array.isArray(shots) || !shots.length) return;
    const encoded = shots.filter((shot) => shot && shot.from === this.pl).slice(0, 32).map((shot) => {
      const type = String(shot.a && shot.a.t || '');
      if (!SHELL[type] || !shot.pos || !shot.dir) return null;
      const pos = shot.pos.toArray(), dir = shot.dir.toArray();
      if (![...pos, ...dir].every(Number.isFinite)) return null;
      const trackedProjectile = !!(SHELL[type].guided || SHELL[type].rocket);
      let projectileId = null;
      if (trackedProjectile) {
        this.networkProjectileSequence = (this.networkProjectileSequence || 0) + 1;
        projectileId = String(this.networkSpawnId) + ':' + this.networkProjectileSequence;
        shot.networkProjectileId = projectileId;
        shot.networkProjectileUpdateSequence = 0;
      }
      return {
        ...(projectileId ? { projectileId } : {}),
        ammo: { t: type, n: String(shot.a.n || type).slice(0, 60), pen: clamp(Number(shot.a.pen) || 0, 0, 5000) },
        pos, dir, speed: clamp(Number(shot.v) || SHELL[type].v, 1, 3000)
      };
    }).filter(Boolean);
    if (!encoded.length) return;
    this.pendingNetworkShots = this.pendingNetworkShots || [];
    this.pendingNetworkShots.push(...encoded);
    // Flush a full batch immediately; otherwise frame() sends at a fixed interval.
    if (this.pendingNetworkShots.length >= 32 || encoded.some((shot) => shot.projectileId)) {
      this.flushNetworkPlayerShots();
    }
  }
  flushNetworkPlayerShots() {
    if (!this.networkMode || !this.pl || !this.pendingNetworkShots?.length) return;
    const batch = this.pendingNetworkShots.splice(0, 32);
    void this.sendNetworkPacket({
      type: 'battle-player-shots', role: this.networkRole,
      spawnId: this.networkSpawnId, shots: batch
    });
    if (this.pendingNetworkShots.length >= 32) this.flushNetworkPlayerShots();
  }
  sendNetworkProjectileStates(projectiles) {
    if (!this.networkMode || !this.pl || !Array.isArray(projectiles) || !projectiles.length) return;
    // Keep at most one update in flight. While it is being acknowledged, replace
    // the queued snapshot with the newest positions instead of building a backlog.
    this.pendingNetworkProjectilePacket = {
      type: 'battle-player-projectile-state',
      role: this.networkRole,
      spawnId: this.networkSpawnId,
      projectiles: projectiles.slice(0, 32)
    };
    if (this.networkProjectileSendBusy) return;
    this.networkProjectileSendBusy = true;
    const generation = this.networkProjectileSendGeneration;
    const flush = async () => {
      try {
        while (this.networkMode && generation === this.networkProjectileSendGeneration &&
          this.pendingNetworkProjectilePacket) {
          const packet = this.pendingNetworkProjectilePacket;
          this.pendingNetworkProjectilePacket = null;
          await this.sendNetworkPacket(packet);
        }
      } finally {
        // An old battle's pending send must not alter a newer battle's queue.
        if (generation !== this.networkProjectileSendGeneration) return;
        this.networkProjectileSendBusy = false;
        if (this.networkMode && this.pendingNetworkProjectilePacket) {
          const latest = this.pendingNetworkProjectilePacket;
          this.sendNetworkProjectileStates(latest.projectiles);
        }
      }
    };
    void flush();
  }
  setNetworkOpponent(name, displayName = '', spawnId = 0, camo = 0) {
    if (!this.networkMode || !VEH[name]) return;
    const incomingSpawnId = Number.isFinite(Number(spawnId)) ? Number(spawnId) : 0;
    const incomingCamo = Number.isFinite(Number(camo)) ? Math.max(0, Math.floor(Number(camo))) : 0;
    if (displayName) this.networkOpponentName = String(displayName).slice(0, 30);
    if (this.remotePlayer && this.remotePlayer.name === name && this.remotePlayer.networkSpawnId === incomingSpawnId && this.remotePlayer.networkCamo === incomingCamo) {
      this.remotePlayer.displayName = this.networkOpponentName;
      return;
    }
    const old = this.remotePlayer;
    // Existing aircraft coordinates are CG-based. Convert them to the common
    // gear/base reference before constructing the replacement vehicle, otherwise
    // a second aircraft replacement accumulates the CG offset.
    const oldCg = old && old.air === 'plane' ? old.worldCgOffset() : new THREE.Vector3();
    const x = old ? old.x - oldCg.x : (this.playerTeam === 0 ? this.enemySpawnPoint.x : this.friendlySpawnPoint.x);
    const z = old ? old.z - oldCg.z : (this.playerTeam === 0 ? this.enemySpawnPoint.z : this.friendlySpawnPoint.z);
    const y = old ? old.y - oldCg.y : hf(x, z);
    const heading = old ? old.hd : (this.playerTeam === 0 ? -Math.PI / 2 : Math.PI / 2);
    if (old) {
      this.scene.remove(old.g);
      this.units = this.units.filter((unit) => unit !== old);
    }
    const opponentRole = this.networkRole === 'host' ? 'guest' : 'host';
    const unit = new Unit(name, this.scene, {
      x, z, hd: heading, team: 1 - this.playerTeam, camo: incomingCamo,
      gearDown: VEH[name].plane ? false : undefined
    });
    unit.networkPlayer = true;
    disableRemoteVehicleShadows(unit);
    unit.networkSpawnId = incomingSpawnId;
    unit.networkCamo = incomingCamo;
    unit.networkSpawnShield = 5;
    unit.networkId = 'player-' + opponentRole;
    unit.displayName = this.networkOpponentName;
    if (unit.air === 'plane') {
      unit.y = Math.max(y, hf(x, z) + 240) + unit.worldCgOffset().y;
      unit.gearDown = false; unit.landed = false;
      unit.q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), heading);
      unit.place();
    } else {
      unit.y = unit.air === 'heli' ? Math.max(y, hf(x, z) + 12) : hf(x, z);
      unit.place();
    }
    this.remotePlayer = unit;
    this.units.push(unit);
  }
  receiveMultiplayerPacket(packet) {
    if (!this.networkMode || !packet || typeof packet !== 'object') return;
    if (this.networkOnlyPlayers && typeof packet.type === 'string' && packet.type.startsWith('battle-ai-')) return;
    if (packet.type === 'battle-player-shots') { if (packet.role !== this.networkRole) this.receiveNetworkPlayerShots(packet); return; }
    if (packet.type === 'battle-player-projectile-state') {
      if (packet.role !== this.networkRole) this.receiveNetworkPlayerProjectileStates(packet);
      return;
    }
    if (packet.type === 'battle-ai-state') { if (this.networkRole === 'guest') this.receiveNetworkAIState(packet); return; }
    if (packet.type === 'battle-ai-damage') { if (this.networkRole === 'host' && packet.role !== this.networkRole) this.receiveNetworkAIDamage(packet); return; }
    if (packet.type === 'battle-ai-shot') { if (this.networkRole === 'guest' && packet.role !== this.networkRole) this.receiveNetworkAIShot(packet); return; }
    if (packet.type === 'battle-player-collision') {
      // The host is authoritative for player-to-player aircraft collisions.
      if (this.networkRole !== 'guest' || packet.role !== 'host' || !this.pl?.alive || !this.remotePlayer) return;
      if (Number(packet.sourceSpawnId) !== Number(this.remotePlayer.networkSpawnId) ||
          Number(packet.targetSpawnId) !== Number(this.networkSpawnId)) return;
      this.pl.kill('Mid-air collision');
      this.remotePlayer.alive = false;
      this.remotePlayer.sAlive = false;
      this.remotePlayer.g.visible = false;
      this.remotePlayer.networkTarget = null;
      return;
    }
    if (packet.type === 'battle-player-out' || packet.type === 'battle-player-left') {
      if (packet.role === this.networkRole) return;
      if (packet.type === 'battle-player-out') this.networkOpponentOut = true;
      else this.networkOpponentLeft = true;
      if (this.remotePlayer) {
        this.remotePlayer.alive = false; this.remotePlayer.sAlive = false;
        this.remotePlayer.g.visible = false; this.remotePlayer.networkTarget = null;
      }
      if (packet.type === 'battle-player-left' && this.networkOnlyPlayers) {
        this.finishBattle('BATTLE COMPLETE', 'The other player left. This 1 vs 1 battle has ended.');
        return;
      }
      if (packet.type === 'battle-player-out' && this.networkOnlyPlayers) {
        this.finishBattle('VICTORY', 'The other player has run out of vehicles.');
        return;
      }
      if (packet.type === 'battle-player-left' && packet.role === 'host' && this.networkRole === 'guest') {
        this.promoteNetworkAI();
      }
      if (this.localPlayerOut) this.finishBattle('BATTLE COMPLETE', this.networkOpponentLeft ? 'The other player left. The battle is complete.' : 'Both players have run out of vehicles.');
      else this.say(this.networkOpponentLeft ? 'THE OTHER PLAYER LEFT · CONTINUE THE BATTLE' : 'THE OTHER PLAYER IS OUT OF VEHICLES', 3, true);
      return;
    }
    if (packet.type === 'battle-player-init' || packet.type === 'battle-player-state') {
      if (packet.role === this.networkRole) return;
      if (Number.isFinite(packet.playerVehiclesRemaining)) {
        this.networkOpponentVehiclesRemaining = Math.max(0, Math.floor(packet.playerVehiclesRemaining));
      }
      if (typeof packet.vehicleName === 'string' && VEH[packet.vehicleName]) {
        this.setNetworkOpponent(packet.vehicleName, packet.playerName || this.networkOpponentName, packet.spawnId, packet.camo);
      }
      if (!this.remotePlayer || ![packet.x, packet.y, packet.z, packet.heading].every(Number.isFinite)) return;
      if (Number.isFinite(packet.spawnShield)) this.remotePlayer.networkSpawnShield = clamp(packet.spawnShield, 0, 5);
      if (Number.isFinite(packet.fire)) this.remotePlayer.fire = clamp(packet.fire, 0, 60);
      if (Number.isFinite(packet.airHealth) && Number.isFinite(this.remotePlayer.shpMax)) {
        this.remotePlayer.shp = clamp(packet.airHealth, 0, this.remotePlayer.shpMax);
      }
      if (Array.isArray(packet.modules)) this.applyNetworkModuleState(this.remotePlayer, packet.modules);
      this.remotePlayer.networkTarget = {
        x: packet.x, y: packet.y, z: packet.z,
        heading: packet.heading,
        pitch: Number(packet.pitch) || 0,
        roll: Number(packet.roll) || 0,
        turretYaw: Number.isFinite(packet.turretYaw) ? packet.turretYaw : null,
        barrelPitch: Number.isFinite(packet.barrelPitch) ? packet.barrelPitch : null,
        speed: Number(packet.speed) || 0,
        gearDown: packet.gearDown === true,
        quaternion: packet.quaternion && [packet.quaternion.x, packet.quaternion.y, packet.quaternion.z, packet.quaternion.w].every(Number.isFinite)
          ? packet.quaternion : null,
        alive: packet.alive !== false
      };
      return;
    }
    if (packet.type === 'battle-player-damage') {
      if (packet.role === this.networkRole || !this.pl?.alive || !this.remotePlayer) return;
      if (Number(packet.targetSpawnId) !== this.networkSpawnId) return;
      if (Number(packet.sourceSpawnId) !== this.remotePlayer.networkSpawnId) return;
      if (!Number.isInteger(packet.sequence) || packet.sequence < 1) return;
      if (this.lastNetworkDamageSourceSpawnId !== packet.sourceSpawnId) {
        this.lastNetworkDamageSourceSpawnId = packet.sourceSpawnId;
        this.lastNetworkDamageSeq = 0;
      }
      if (packet.sequence <= this.lastNetworkDamageSeq) return;
      this.lastNetworkDamageSeq = packet.sequence;
      if (packet.targetVehicleName && packet.targetVehicleName !== this.pl.name) return;
      const ammoType = String(packet.ammo?.t || '');
      if (!SHELL[ammoType] || !Number.isFinite(packet.ammo?.pen)) return;
      const ammo = { t: ammoType, n: String(packet.ammo?.n || ammoType).slice(0, 60), pen: clamp(Number(packet.ammo.pen), 0, 5000) };
      const validKinds = new Set(['pen', 'part', 'nopen', 'ricochet', 'blast']);
      const vec = (value) => Array.isArray(value) && value.length === 3 && value.every(Number.isFinite)
        ? new THREE.Vector3(value[0], value[1], value[2]) : null;
      const R = {
        unit: this.pl, ammo, kind: validKinds.has(packet.kind) ? packet.kind : 'part',
        overpressure: !!packet.overpressure,
        zone: String(packet.zone || '').slice(0, 60),
        mm: Number(packet.mm) || 0, eff: Number(packet.eff) || 0,
        angle: Number(packet.angle) || 0, pen: Number(packet.pen) || 0,
        paths: Array.isArray(packet.paths) ? packet.paths.slice(0, 40).map((path) => ({
          a: vec(path?.a) || new THREE.Vector3(), b: vec(path?.b) || new THREE.Vector3(), main: !!path?.main
        })) : [],
        entry: vec(packet.entry) || new THREE.Vector3(),
        entryW: vec(packet.entryW) || new THREE.Vector3(),
        dirL: vec(packet.dirL) || new THREE.Vector3(0, 0, 1),
        at: vec(packet.at), refl: vec(packet.refl), nrm: vec(packet.nrm),
        hits: new Set(), events: []
      };
      const modules = Array.isArray(packet.modules) ? packet.modules.slice(0, 100) : [];
      for (const change of modules) {
        if (!Number.isInteger(change?.id) || !Number.isFinite(change?.hp)) continue;
        const module = this.pl.v.modules.find((item) => item.id === change.id);
        if (!module) continue;
        const desiredHp = clamp(change.hp, 0, module.max);
        if (desiredHp < module.hp) this.pl.damageModule(module, module.hp - desiredHp, R);
        else if (desiredHp > module.hp) module.hp = desiredHp;
        R.hits.add(module.id);
      }
      R.events = Array.isArray(packet.events) ? packet.events.filter((event) => typeof event === 'string').slice(0, 30) : R.events;
      if (Number.isFinite(packet.fire)) this.pl.fire = clamp(packet.fire, 0, 60);
      if (Number.isFinite(packet.airHealth) && Number.isFinite(this.pl.shpMax)) this.pl.shp = clamp(packet.airHealth, 0, this.pl.shpMax);
      const wasAlive = this.pl.alive;
      if (packet.alive === false && this.pl.alive) this.pl.kill(String(packet.deathReason || 'Vehicle destroyed').slice(0, 100), R);
      const shot = { from: this.remotePlayer, a: ammo, dist: Math.max(0, Number(packet.distance) || 0) };
      this.report(shot, this.pl, R, wasAlive);
      return;
    }
    if (packet.type === 'battle-end') {
      this.over = true;
      this.deploySelectionOpen = false;
      this.awaitingSpawn = false;
      document.body.classList.remove('deploy-open');
      this.result = String(packet.opponentResult || packet.result || 'BATTLE COMPLETE').slice(0, 40);
      this.endReason = String(packet.opponentReason || packet.reason || 'The multiplayer battle is complete.').slice(0, 100);
      this.showOver(true);
    }
  }
  sendLocalNetworkState(dt) {
    if (!this.networkMode || !this.pl || this.over || this.awaitingSpawn) return;
    this.networkStateTimer -= dt;
    if (this.networkStateTimer > 0) return;
    this.networkStateTimer = 0.14;
    this.networkModulesTimer = (Number(this.networkModulesTimer) || 0) - dt;
    const includeModules = this.networkModulesTimer <= 0;
    if (includeModules) this.networkModulesTimer = .5;
    const p = this.pl;
    let quaternion = null;
    if (p.air && p.q) quaternion = { x: p.q.x, y: p.q.y, z: p.q.z, w: p.q.w };
    this.sendNetworkPacket({
      type: 'battle-player-state',
      role: this.networkRole,
      playerName: String(this.networkLocalName || 'Player').slice(0, 30),
      vehicleName: p.name,
      camo: p.camo,
      turretYaw: p.v && p.v.tu ? p.v.tu.rotation.y : null,
      barrelPitch: p.v && p.v.gp ? p.v.gp.rotation.x : null,
      x: p.x, y: p.y, z: p.z, heading: p.hd,
      pitch: p.air ? (p.q ? new THREE.Euler().setFromQuaternion(p.q, 'YXZ').x : 0) : p.g.rotation.x,
      roll: p.air ? (p.q ? new THREE.Euler().setFromQuaternion(p.q, 'YXZ').z : 0) : p.g.rotation.z,
      speed: p.spd || 0, alive: !!p.alive, spawnId: this.networkSpawnId,
      gearDown: p.air === 'plane' ? !!p.gearDown : null,
      playerVehiclesRemaining: Math.max(0, Math.floor(this.playerVehiclesRemaining || 0)),
      spawnShield: Math.max(0, this.protT || 0),
      fire: clamp(Number(p.fire) || 0, 0, 60),
      airHealth: Number.isFinite(p.shp) ? p.shp : null, quaternion,
      ...(includeModules ? { modules: p.v && Array.isArray(p.v.modules) ? p.v.modules.map((module) => {
        const state = { id: module.id, hp: module.hp };
        if (module.kind === 'crew') {
          state.role = module.role;
          state.originalRole = module.originalRole || module.role;
          state.replacementFor = module.replacementFor || null;
          state.reassignedFrom = module.reassignedFrom || null;
          state.replacedBy = Number.isInteger(module.replacedBy) ? module.replacedBy : null;
          state.stationAssignedAt = Number(module.stationAssignedAt) || 0;
          state.nm = module.nm || module.role;
          state.hb = module.hb.position.toArray();
          state.vis = module.vis.position.toArray();
        }
        return state;
      }) : [] } : {})
    });
  }
  applyNetworkModuleState(unit, modules) {
    if (!unit || !Array.isArray(modules)) return;
    for (const entry of modules.slice(0, 100)) {
      const id = Array.isArray(entry) ? entry[0] : entry && entry.id;
      const hp = Array.isArray(entry) ? entry[1] : entry && entry.hp;
      if (!Number.isInteger(id) || !Number.isFinite(hp)) continue;
      const module = unit.v.modules.find((item) => item.id === id);
      if (!module) continue;
      if (!Array.isArray(entry) && module.kind === 'crew') {
        if (typeof entry.role === 'string') module.role = entry.role;
        if (typeof entry.originalRole === 'string') module.originalRole = entry.originalRole;
        if (typeof entry.replacementFor === 'string' || entry.replacementFor === null) module.replacementFor = entry.replacementFor;
        if (typeof entry.reassignedFrom === 'string' || entry.reassignedFrom === null) module.reassignedFrom = entry.reassignedFrom;
        if (Number.isInteger(entry.replacedBy) || entry.replacedBy === null) module.replacedBy = entry.replacedBy;
        if (Number.isFinite(entry.stationAssignedAt)) module.stationAssignedAt = entry.stationAssignedAt;
        if (typeof entry.nm === 'string') module.nm = entry.nm;
        if (Array.isArray(entry.hb) && entry.hb.length === 3 && entry.hb.every(Number.isFinite)) module.hb.position.fromArray(entry.hb);
        if (Array.isArray(entry.vis) && entry.vis.length === 3 && entry.vis.every(Number.isFinite)) module.vis.position.fromArray(entry.vis);
        module.specs = { ...(module.specs || {}), Role: module.role };
      }
      const desired = clamp(hp, 0, module.max);
      if (desired < module.hp) unit.damageModule(module, module.hp - desired);
      else {
        module.hp = desired;
        if (desired > 0 && module.kind === 'wheel' && typeof unit.restoreWheel === 'function') unit.restoreWheel(module);
        if (desired > 0 && module.kind === 'track') {
          const track = unit.v.tracks.find((item) => item.mod === module);
          if (track) track.mesh.visible = true;
        }
      }
    }
  }
  receiveNetworkAIState(packet) {
    if (this.networkRole !== 'guest' || this.networkAIControl || packet.role !== 'host' || !Array.isArray(packet.bots)) return;
    const sequence = Number(packet.sequence) || 0;
    if (sequence && sequence <= this.networkAILastSequence) return;
    if (sequence) this.networkAILastSequence = sequence;
    this.networkAIReceivedAt = performance.now();
    this.networkAIReceivedCount = packet.bots.length;
    this.networkTeamSummary = packet.summary || this.networkTeamSummary;
    if (packet.teamNations && typeof packet.teamNations === 'object') {
      this.networkTeamNations = {
        0: new Set(Array.isArray(packet.teamNations[0]) ? packet.teamNations[0] : []),
        1: new Set(Array.isArray(packet.teamNations[1]) ? packet.teamNations[1] : [])
      };
      this.teamNations = this.networkTeamNations;
    }
    const seen = new Set();
    for (const state of packet.bots.slice(0, 40)) {
      if (!state || typeof state.id !== 'string' || !VEH[state.name] || ![state.x,state.y,state.z,state.heading].every(Number.isFinite)) continue;
      seen.add(state.id);
      const targetTeam = state.team === 1 ? 1 : 0;
      const targetCamo = Math.max(0, Math.floor(Number(state.camo) || 0));
      let unit = this.networkAIMirrors.get(state.id);
      // A bot ID can reappear after a rematch or a delayed old snapshot.
      // Never keep showing an older vehicle model for a newer authoritative state.
      const needsRebuild = !!unit && (
        unit.name !== state.name ||
        unit.team !== targetTeam ||
        Math.max(0, Math.floor(Number(unit.camo) || 0)) !== targetCamo ||
        !this.units.includes(unit)
      );
      if (needsRebuild) {
        this.scene.remove(unit.g);
        this.units = this.units.filter((item) => item !== unit);
        this.networkAIMirrors.delete(state.id);
        this.networkAIMirrorRepairs = (this.networkAIMirrorRepairs || 0) + 1;
        unit = null;
      }
      if (!unit) {
        unit = new Unit(state.name, this.scene, { x: state.x, z: state.z, hd: state.heading, team: targetTeam, camo: targetCamo });
        unit.networkPlayer = true; unit.networkAI = true; unit.networkAIId = state.id; unit.y = state.y;
        this.networkAIMirrors.set(state.id, unit); this.units.push(unit);
      }
      unit.team = targetTeam;
      const wasAlive = unit.alive;
      unit.alive = state.alive !== false;
      unit.sAlive = unit.alive;
      if (wasAlive && !unit.alive) this.awardDelayedKill(unit);
      unit.exploded = !!state.exploded;
      unit.g.visible = !unit.exploded;
      unit.networkTarget = state;
    }
    for (const [id, unit] of this.networkAIMirrors) {
      if (seen.has(id)) continue;
      this.scene.remove(unit.g); this.units = this.units.filter((item) => item !== unit); this.networkAIMirrors.delete(id);
    }
    if (Array.isArray(packet.rosters)) {
      const nextRosters = { 0: [], 1: [] };
      for (const raw of packet.rosters.slice(0, 32)) {
        if (!raw || typeof raw.id !== 'string') continue;
        const team = raw.team === 1 ? 1 : 0;
        const lineup = Array.isArray(raw.lineup)
          ? raw.lineup.filter((name) => typeof name === 'string' && !!VEH[name]).slice(0, 10) : [];
        if (!lineup.length) continue;
        const bot = {
          id: raw.id.slice(0, 40), team,
          index: Math.max(0, Math.floor(Number(raw.index) || 0)),
          lineup,
          nextIndex: clamp(Math.floor(Number(raw.nextIndex) || 0), 0, lineup.length),
          active: null,
          respawnAt: Math.max(0, Number(raw.respawnAt) || 0),
          eliminated: !!raw.eliminated,
          initialPending: !!raw.initialPending,
          spawnSerial: Math.max(0, Math.floor(Number(raw.spawnSerial) || 0))
        };
        const activeId = String(raw.activeId || '');
        const active = activeId ? this.networkAIMirrors.get(activeId) : null;
        if (active && active.alive) bot.active = active;
        nextRosters[team].push(bot);
      }
      this.aiBots = nextRosters;
    }
    if (packet.stats && typeof packet.stats === 'object') {
      const stats = packet.stats;
      const value = (key, fallback = 0) => Number.isFinite(Number(stats[key])) ? Number(stats[key]) : fallback;
      // The Host calls Team 0 friendly and Team 1 enemy; reverse those counters
      // for the Guest, whose own team is Team 1.
      this.friendlyBotsTotal = value('enemyBotsTotal', (this.aiBots[1] || []).length);
      this.friendlyBotsLost = value('enemyBotsLost');
      this.friendlyBotVehiclesTotal = value('enemyTanksTotal');
      this.friendlyBotVehiclesLost = value('enemyTanksLost');
      this.enemyBotsLost = value('friendlyBotsLost');
      this.enemyTanksTotal = value('friendlyBotVehiclesTotal');
      this.enemyTanksSpawned = value('friendlyBotsTotal');
      this.enemyTanksLost = value('friendlyBotVehiclesLost');
      this.battleTime = value('battleTime', this.battleTime || 0);
      if (stats.teamTickets && Number.isFinite(Number(stats.teamTickets[0])) && Number.isFinite(Number(stats.teamTickets[1]))) {
        this.teamTickets = { 0: Number(stats.teamTickets[0]), 1: Number(stats.teamTickets[1]) };
      }
    }
  }
  updateNetworkTeamSummary() {
    const summary = {};
    for (const team of [0, 1]) {
      const roster = this.aiBots && this.aiBots[team] || [];
      const total = roster.reduce((sum, bot) => sum + bot.lineup.length, 0);
      const losses = roster.reduce((sum, bot) => sum + Math.max(0, bot.nextIndex - (bot.active && bot.active.alive ? 1 : 0)), 0);
      summary[team] = {
        botsLeft: roster.filter((bot) => !bot.eliminated).length,
        vehiclesLeft: Math.max(0, total - losses)
      };
    }
    this.networkTeamSummary = summary;
  }
  createLocalNetworkBotAI(unit, bot) {
    const index = Math.max(0, Number(bot && bot.index) || 0);
    const player = this.pl || unit;
    if (unit.air === 'plane') {
      return {
        air: 1, bot, fireDelay: 1 + (index % 5) * .22,
        jink: 0, off: new THREE.Vector3(), patrolPhase: index * .43, returning: false
      };
    }
    const point = unit.team === 0 ? this.enemySpawnPoint : this.friendlySpawnPoint;
    const target = point || this.playerSpawnPoint || { x: -126, z: 0 };
    const styles = ['balanced', 'flank', 'sniper', 'rush', 'guard', 'support'];
    return {
      ps: styles[index % styles.length], dir: index % 2 ? 1 : -1,
      off: new THREE.Vector3(), offT: 0, st: 0, sx: unit.x, sz: unit.z,
      back: 0, rep: 0, lastSeen: new THREE.Vector3(player.x, player.y, player.z),
      lastSeenT: unit.alive ? 6 : 0, lastSearchStarted: false, lastSearchT: 0,
      searchPhase: 0, spawnSearchStarted: false, spawnSearchT: 0, spawnSearchPhase: 0,
      navT: 0, navHeading: Math.atan2(target.x - unit.x, target.z - unit.z),
      spawnTarget: { x: target.x, z: target.z }, fireDelay: 1 + (index % 5) * .22, bot
    };
  }
  promoteNetworkAI() {
    if (!this.networkMode || this.networkOnlyPlayers || this.networkRole !== 'guest' || this.networkAIControl) return;
    this.networkAIControl = true;
    if (!this.aiBots) this.aiBots = { 0: [], 1: [] };
    const botsById = new Map();
    for (const team of [0, 1]) for (const bot of this.aiBots[team] || []) botsById.set(bot.id, bot);
    for (const [id, unit] of this.networkAIMirrors) {
      unit.networkTarget = null;
      unit.sAlive = !!unit.alive;
      const baseId = String(id).split(':')[0];
      let bot = botsById.get(baseId);
      if (!bot && unit.alive) {
        const parts = baseId.split('-');
        const team = parts[0] === '1' ? 1 : 0;
        const parsedIndex = Number(parts[1]);
        bot = {
          id: baseId, team, index: Number.isFinite(parsedIndex) ? parsedIndex : (this.aiBots[team] || []).length,
          lineup: [unit.name], nextIndex: 1, active: unit, respawnAt: this.battleTime + 2,
          eliminated: false, initialPending: false, spawnSerial: Number(String(id).split(':')[1]) || 1
        };
        this.aiBots[team].push(bot);
        botsById.set(baseId, bot);
      } else if (bot && !bot.active && unit.alive && !bot.eliminated) {
        bot.active = unit;
        if (bot.nextIndex < 1) bot.nextIndex = 1;
      }
      if (bot && bot.active === unit && unit.alive) {
        unit.networkPlayer = false;
        unit.networkAI = false;
        unit.ai = this.createLocalNetworkBotAI(unit, bot);
      }
    }
    this.networkAIMirrors.clear();
    this.pendingAIBotSpawns = [ ...(this.aiBots[0] || []), ...(this.aiBots[1] || []) ].filter((bot) => bot.initialPending);
    this.pendingAIBotSpawnTimer = 0;
    this.updateNetworkTeamSummary();
    this.networkAIReceivedAt = 0;
    this.say('HOST LEFT · GUEST NOW CONTROLS THE AI', 4, true);
  }
  receiveNetworkAIDamage(packet) {
    const unit = this.units.find((item) => item.networkAIId === packet.aiId && !item.networkAI);
    if (!unit || !Array.isArray(packet.modules)) return;
    const sequence = Number(packet.sequence) || 0;
    if (sequence <= (this.networkAIDamageSequences[packet.aiId] || 0)) return;
    this.networkAIDamageSequences[packet.aiId] = sequence;
    const R = { unit, hits: new Set(), events: [], kind: 'pen', killed: false, overpressure: !!packet.overpressure };
    for (const entry of packet.modules.slice(0, 100)) {
      const id = Array.isArray(entry) ? entry[0] : entry && entry.id;
      const hp = Array.isArray(entry) ? entry[1] : entry && entry.hp;
      if (!Number.isInteger(id) || !Number.isFinite(hp)) continue;
      const module = unit.v.modules.find((item) => item.id === id);
      if (!module) continue;
      const desired = clamp(hp, 0, module.max);
      if (desired < module.hp) unit.damageModule(module, module.hp - desired, R);
      else module.hp = desired;
    }
    if (Number.isFinite(packet.fire)) unit.fire = clamp(packet.fire, 0, 60);
    if (Number.isFinite(packet.airHealth) && Number.isFinite(unit.shpMax)) unit.shp = clamp(packet.airHealth, 0, unit.shpMax);
    if (packet.alive === false && unit.alive) unit.kill(String(packet.deathReason || 'Vehicle destroyed').slice(0,100), R);
  }
  receiveNetworkPlayerShots(packet) {
    const remote = this.remotePlayer;
    if (!remote || this.networkOpponentLeft || this.networkOpponentOut ||
      !Number.isFinite(Number(packet.spawnId)) || Number(packet.spawnId) !== Number(remote.networkSpawnId) ||
      !Array.isArray(packet.shots)) return;
    const vec = (value) => Array.isArray(value) && value.length === 3 && value.every(Number.isFinite)
      ? new THREE.Vector3(value[0], value[1], value[2]) : null;
    for (const shot of packet.shots.slice(0, 32)) {
      const type = String(shot && shot.ammo && shot.ammo.t || '');
      const pos = vec(shot && shot.pos), dir = vec(shot && shot.dir);
      if (!SHELL[type] || !pos || !dir || !Number.isFinite(shot.speed)) continue;
      const ammo = { ...SHELL[type], t: type, n: String(shot.ammo.n || type).slice(0, 60), pen: clamp(Number(shot.ammo.pen) || 0, 0, 5000) };
      this.addShell({
        pos, dir, v: clamp(shot.speed, 1, 3000), a: ammo,
        from: remote, networkVisualOnly: true,
        networkProjectileId: typeof shot.projectileId === 'string' ? shot.projectileId.slice(0, 80) : null,
        networkProjectileUpdateSequence: 0
      });
    }
  }
  receiveNetworkPlayerProjectileStates(packet) {
    const remote = this.remotePlayer;
    if (!remote || Number(packet.spawnId) !== Number(remote.networkSpawnId) ||
      !Array.isArray(packet.projectiles)) return;
    const vec = (value) => Array.isArray(value) && value.length === 3 && value.every(Number.isFinite)
      ? new THREE.Vector3(value[0], value[1], value[2]) : null;
    for (const state of packet.projectiles.slice(0, 32)) {
      const id = typeof state?.projectileId === 'string' ? state.projectileId.slice(0, 80) : '';
      const type = String(state?.ammo?.t || '');
      const spec = SHELL[type];
      const pos = vec(state?.pos), velocity = vec(state?.velocity);
      const sequence = Number(state?.sequence);
      if (!id || !spec || !(spec.guided || spec.rocket) || !pos || !velocity ||
        !Number.isInteger(sequence) || sequence < 1) continue;
      let replica = this.shells.find((shell) =>
        shell.networkVisualOnly && shell.networkProjectileId === id && shell.from === remote);
      if (replica && sequence <= (Number(replica.networkProjectileUpdateSequence) || 0)) continue;
      if (state.active !== true) {
        if (!replica) continue;
        replica.m.position.copy(pos);
        replica.networkProjectileUpdateSequence = sequence;
        replica.networkSync = null;
        this.fx.burst(pos, 0xffa45f, 10, 6, .4);
        this.fx.puff(pos, 0x8b8880, 3, 1.2, .8);
        replica.life = 0;
        continue;
      }
      if (!replica) {
        const ammo = {
          ...spec, t: type,
          n: String(state.ammo?.n || type).slice(0, 60),
          pen: clamp(Number(state.ammo?.pen) || 0, 0, 5000)
        };
        const speed = velocity.length();
        if (speed < 1) continue;
        replica = this.addShell({
          pos: pos.clone(), dir: velocity.clone().normalize(), v: speed, a: ammo,
          from: remote, networkVisualOnly: true, networkProjectileId: id,
          networkProjectileUpdateSequence: sequence, networkSilent: true
        }, false);
      }
      if (!replica) continue;
      replica.networkSync = {
        fromPos: replica.m.position.clone(),
        toPos: pos,
        fromVel: replica.vel.clone(),
        toVel: velocity,
        elapsed: 0,
        duration: clamp(Number(state.interval) || .08, .04, .2)
      };
      replica.networkProjectileUpdateSequence = sequence;
      if (Number.isFinite(Number(state.life))) replica.life = clamp(Number(state.life), .1, 12);
    }
  }
  receiveNetworkAIShot(packet) {
    const unit = this.networkAIMirrors.get(String(packet.aiId || ''));
    const type = String(packet.ammo && packet.ammo.t || '');
    const vec = (value) => Array.isArray(value) && value.length === 3 && value.every(Number.isFinite) ? new THREE.Vector3(value[0],value[1],value[2]) : null;
    const pos = vec(packet.pos), dir = vec(packet.dir);
    if (!unit || !SHELL[type] || !pos || !dir || !Number.isFinite(packet.speed)) return;
    const ammo = { ...SHELL[type], t: type, n: String(packet.ammo.n || type).slice(0,60), pen: clamp(Number(packet.ammo.pen)||0,0,5000) };
    this.addShell({ pos, dir, v: clamp(packet.speed,1,3000), a: ammo, from: unit, flak: !!packet.flak });
  }
  sendNetworkAIDamage(unit, result, ammo, force = false) {
    if (!this.networkMode || this.networkOnlyPlayers || this.networkRole !== 'guest' || !unit?.networkAI || !unit.networkAIId || !result) return;
    if (SHELL[ammo?.t]?.small && !force) {
      this.pendingNetworkAIDamage = this.pendingNetworkAIDamage || new Map();
      const pending = this.pendingNetworkAIDamage.get(unit.networkAIId);
      if (pending) {
        for (const id of result.hits || []) pending.hits.add(id);
        pending.events.push(...(result.events || [])); pending.result = result;
      } else this.pendingNetworkAIDamage.set(unit.networkAIId, { unit, result, hits: new Set(result.hits || []), events: [...(result.events || [])] });
      if (!unit.alive) this.flushNetworkAIDamage();
      return;
    }
    this.networkAIDamageSequence = (this.networkAIDamageSequence || 0) + 1;
    this.sendNetworkPacket({ type:'battle-ai-damage', role:this.networkRole, aiId:unit.networkAIId,
      sequence:this.networkAIDamageSequence,
      modules:unit.v.modules.filter((module) => result.hits?.has(module.id)).map((module) => [module.id,module.hp]),
      fire:Number(unit.fire)||0, airHealth:Number.isFinite(unit.shp)?unit.shp:null,
      alive:!!unit.alive, deathReason:String(unit.deathReason||'').slice(0,100),
      overpressure:!!result.overpressure });
  }
  sendNetworkAIState(dt = 0) {
    if (!this.networkMode || this.networkOnlyPlayers || this.networkRole !== 'host' || this.over) return;
    this.networkAISendTimer = Math.max(0,(this.networkAISendTimer||0)-dt);
    if (this.networkAISendTimer > 0) return;
    this.networkAISendTimer = .18;
    const bots = this.units.filter((unit)=>unit.networkAIId && unit.ai && unit.ai.bot).slice(0,40).map((unit)=>({
      id:unit.networkAIId, name:unit.name, team:unit.team===1?1:0,
      x:unit.x,y:unit.y,z:unit.z,heading:unit.hd,
      pitch:unit.air?(unit.q?new THREE.Euler().setFromQuaternion(unit.q,'YXZ').x:0):unit.g.rotation.x,
      roll:unit.air?(unit.q?new THREE.Euler().setFromQuaternion(unit.q,'YXZ').z:0):unit.g.rotation.z,
      speed:unit.spd||0,alive:!!unit.alive,exploded:!!unit.exploded,camo:Number(unit.camo)||0,
      turretYaw:unit.v&&unit.v.tu?unit.v.tu.rotation.y:null,barrelPitch:unit.v&&unit.v.gp?unit.v.gp.rotation.x:null,
      fire:Number(unit.fire)||0,airHealth:Number.isFinite(unit.shp)?unit.shp:null,
      gearDown:unit.air==='plane'?!!unit.gearDown:null,
      quaternion:unit.air&&unit.q?{x:unit.q.x,y:unit.q.y,z:unit.q.z,w:unit.q.w}:null,
      modules:unit.v.modules.map((module)=>[module.id,module.hp])
    }));
    const summary={};
    for(const team of [0,1]){
      const roster=this.aiBots[team]||[],total=roster.reduce((sum,bot)=>sum+bot.lineup.length,0);
      const losses=team===this.playerTeam?this.friendlyBotVehiclesLost:this.enemyTanksLost;
      summary[team]={botsLeft:roster.filter((bot)=>!bot.eliminated).length,vehiclesLeft:Math.max(0,total-losses)};
    }
    this.networkAIStateSequence = (this.networkAIStateSequence || 0) + 1;
    this.networkAISentCount = bots.length;
    const teamNations = {
      0: [...(this.teamNations && this.teamNations[0] ? this.teamNations[0] : [])],
      1: [...(this.teamNations && this.teamNations[1] ? this.teamNations[1] : [])]
    };
    const rosters = [0, 1].flatMap((team) => (this.aiBots[team] || []).map((bot) => ({
      id: bot.id, team, index: bot.index,
      lineup: bot.lineup.slice(0, 10), nextIndex: bot.nextIndex,
      respawnAt: bot.respawnAt, eliminated: !!bot.eliminated,
      initialPending: !!bot.initialPending, spawnSerial: bot.spawnSerial || 0,
      activeId: bot.active && bot.active.networkAIId || null
    })));
    const stats = {
      friendlyBotsTotal: (this.aiBots[0] || []).length,
      friendlyBotsLost: this.friendlyBotsLost,
      friendlyBotVehiclesTotal: this.friendlyBotVehiclesTotal,
      friendlyBotVehiclesLost: this.friendlyBotVehiclesLost,
      enemyBotsTotal: (this.aiBots[1] || []).length,
      enemyBotsLost: this.enemyBotsLost,
      enemyTanksTotal: this.enemyTanksTotal,
      enemyTanksSpawned: this.enemyTanksSpawned,
      enemyTanksLost: this.enemyTanksLost,
      battleTime: this.battleTime,
      teamTickets: { 0: this.teamTickets[0], 1: this.teamTickets[1] }
    };
    void this.sendNetworkPacket({
      type: 'battle-ai-state', role: this.networkRole,
      sequence: this.networkAIStateSequence, bots, summary, teamNations, rosters, stats
    }).then((ok) => { if (ok) this.networkAISendFailed = false; });
  }
  updateRemoteNetworkAI(dt) {
    if (!this.networkAIMirrors || !this.networkAIMirrors.size) return;
    const k=Math.min(1,dt*14);
    for(const unit of this.networkAIMirrors.values()){
      const target=unit.networkTarget;if(!target)continue;
      unit.x+=(target.x-unit.x)*k;unit.y+=(target.y-unit.y)*k;unit.z+=(target.z-unit.z)*k;
      unit.hd+=wrapA(target.heading-unit.hd)*k;unit.spd=Number(target.speed)||0;
      unit.alive=target.alive!==false;unit.fire=Number(target.fire)||0;
      if(unit.air==='plane'&&typeof target.gearDown==='boolean'&&unit.gearDown!==target.gearDown){
        unit.gearDown=target.gearDown;
        if(unit.v.gear)unit.v.gear.forEach(part=>part.visible=unit.gearDown);
      }
      if(Number.isFinite(target.airHealth)&&Number.isFinite(unit.shpMax))unit.shp=clamp(target.airHealth,0,unit.shpMax);
      if(unit.air&&target.quaternion&&unit.q){
        const q=new THREE.Quaternion(target.quaternion.x,target.quaternion.y,target.quaternion.z,target.quaternion.w).normalize();unit.q.slerp(q,k);unit.place();
      }else{
        unit.g.position.set(unit.x,unit.y,unit.z);unit.g.rotation.order='YXZ';
        unit.g.rotation.set((Number(target.pitch)||0)*k+unit.g.rotation.x*(1-k),unit.hd,(Number(target.roll)||0)*k+unit.g.rotation.z*(1-k));
      }
      if(unit.v&&unit.v.tu&&Number.isFinite(target.turretYaw)){const current=unit.v.tu.rotation.y;unit.v.tu.rotation.y=current+wrapA(target.turretYaw-current)*k;}
      if(unit.v&&unit.v.gp&&Number.isFinite(target.barrelPitch))unit.v.gp.rotation.x+=(target.barrelPitch-unit.v.gp.rotation.x)*k;
      if(target.modules)this.applyNetworkModuleState(unit,target.modules);
      unit.exploded=!!target.exploded;unit.g.visible=!unit.exploded;
      unit.animateAirVisuals(dt);
    }
  }
  updateRemoteNetworkPlayer(dt) {
    const u = this.remotePlayer, target = u && u.networkTarget;
    if (!u) return;
    if (this.networkOpponentLeft || this.networkOpponentOut) {
      u.alive = false; u.sAlive = false; u.g.visible = false; u.networkTarget = null;
      return;
    }
    if (!target) return;
    const k = Math.min(1, dt * 12);
    const previousPosition = new THREE.Vector3(u.x, u.y, u.z);
    u.x += (target.x - u.x) * k;
    u.y += (target.y - u.y) * k;
    u.z += (target.z - u.z) * k;
    if (u.vel && dt > 1e-4) {
      const measuredVelocity = new THREE.Vector3(
        u.x - previousPosition.x, u.y - previousPosition.y, u.z - previousPosition.z
      ).divideScalar(dt);
      u.vel.lerp(measuredVelocity, Math.min(1, dt * 8));
    }
    u.hd += wrapA(target.heading - u.hd) * k;
    u.spd = target.speed;
    if (target.alive !== u.alive) {
      const wasAlive = u.alive;
      u.alive = target.alive;
      u.g.visible = target.alive;
      if (wasAlive && !u.alive) this.awardDelayedKill(u);
    }
    if (u.air === 'plane' && typeof target.gearDown === 'boolean' && u.gearDown !== target.gearDown) {
      u.gearDown = target.gearDown;
      if (u.v.gear) u.v.gear.forEach((part) => (part.visible = u.gearDown));
    }
    if (u.air) {
      if (target.quaternion && u.q) {
        const q = new THREE.Quaternion(target.quaternion.x, target.quaternion.y, target.quaternion.z, target.quaternion.w).normalize();
        u.q.slerp(q, k);
      } else if (u.q) {
        u.q.slerp(new THREE.Quaternion().setFromEuler(new THREE.Euler(target.pitch, target.heading, target.roll, 'YXZ')), k);
      }
      u.place();
    } else {
      u.g.position.set(u.x, u.y, u.z);
      u.g.rotation.order = 'YXZ';
      u.g.rotation.set(target.pitch * k + u.g.rotation.x * (1 - k), u.hd, target.roll * k + u.g.rotation.z * (1 - k));
    }
    // Match the visible weapon articulation on the remote vehicle as well as its hull.
    if (u.v && u.v.tu && Number.isFinite(target.turretYaw)) {
      const currentYaw = u.v.tu.rotation.y;
      u.v.tu.rotation.y = currentYaw + wrapA(target.turretYaw - currentYaw) * k;
    }
    if (u.v && u.v.gp && Number.isFinite(target.barrelPitch)) {
      u.v.gp.rotation.x += (target.barrelPitch - u.v.gp.rotation.x) * k;
    }
    u.animateAirVisuals(dt);
  }
  updateCosmeticAnimations() {
    const frame = ++this.visualAnimationFrame;
    const camera = this.cam;
    if (!camera || !this.units) return;
    this.visualProjectionMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.visualFrustum.setFromProjectionMatrix(this.visualProjectionMatrix);
    const cameraPosition = camera.position;

    for (let i = 0; i < this.units.length; i++) {
      const unit = this.units[i];
      if (!unit || !(Number(unit.visualElapsed) > 0) || typeof unit.animateDriveVisuals !== 'function') continue;

      // Keep the player's vehicle perfectly smooth. Non-AI units are not distance-throttled.
      if (unit === this.pl || !unit.ai) {
        unit.animateDriveVisuals();
        continue;
      }

      this.visualBounds.center.set(unit.x, unit.y, unit.z);
      this.visualBounds.radius = Math.max(3, Number(unit.v?.L) || 3, Number(unit.v?.W) || 3) * .7;
      const inView = this.visualFrustum.intersectsSphere(this.visualBounds);
      const dx = unit.x - cameraPosition.x;
      const dy = unit.y - cameraPosition.y;
      const dz = unit.z - cameraPosition.z;
      const distanceSq = dx * dx + dy * dy + dz * dz;

      // Far outside the camera view: cosmetic rotation can sleep.
      // AI, movement, collision and damage updates still run at their normal cadence.
      if (!inView && distanceSq > 650 * 650) {
        unit.visualElapsed = 0;
        continue;
      }

      let everyFrames = 1;
      if (distanceSq > 800 * 800) everyFrames = inView ? 8 : 10;
      else if (distanceSq > 450 * 450) everyFrames = inView ? 4 : 8;
      else if (distanceSq > 200 * 200) everyFrames = inView ? 2 : 4;
      else if (!inView) everyFrames = 3;

      // Stable index staggering avoids updating distant vehicles on the same frame.
      if (frame % everyFrames === i % everyFrames) unit.animateDriveVisuals();
    }
  }

  sendNetworkPlayerDamage(target, ammo, result, force = false) {
    if (!this.networkMode || target !== this.remotePlayer || !target?.networkPlayer || !result) return;
    if (SHELL[ammo?.t]?.small && !force) {
      const pending = this.pendingNetworkPlayerDamage;
      if (pending && pending.target === target && pending.spawnId === Number(target.networkSpawnId || 0)) {
        for (const id of result.hits || []) pending.hits.add(id);
        pending.events.push(...(result.events || []));
        pending.result = result; pending.ammo = ammo;
      } else {
        if (pending) this.flushNetworkPlayerDamage();
        this.pendingNetworkPlayerDamage = { target, spawnId: Number(target.networkSpawnId || 0), ammo, result, hits: new Set(result.hits || []), events: [...(result.events || [])] };
      }
      if (!target.alive) this.flushNetworkPlayerDamage();
      return;
    }
    const safeAmmo = SHELL[ammo?.t] ? { t: ammo.t, n: String(ammo.n || ammo.t).slice(0, 60), pen: clamp(Number(ammo.pen) || 0, 0, 5000) } : null;
    if (!safeAmmo) return;
    const modules = target.v.modules.filter((module) => result.hits?.has(module.id)).map((module) => ({ id: module.id, hp: module.hp }));
    const packVec = (v) => v && Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z) ? v.toArray() : null;
    this.networkDamageSeq = (this.networkDamageSeq || 0) + 1;
    this.sendNetworkPacket({
      type: 'battle-player-damage', role: this.networkRole,
      sequence: this.networkDamageSeq,
      sourceSpawnId: this.networkSpawnId,
      targetSpawnId: Number(target.networkSpawnId) || 0,
      targetVehicleName: target.name,
      playerName: String(this.networkLocalName || 'Player').slice(0, 30),
      ammo: safeAmmo, kind: result.kind, overpressure: !!result.overpressure, zone: result.zone,
      angle: result.angle, mm: result.mm, eff: result.eff, pen: result.pen,
      modules, events: Array.isArray(result.events) ? result.events.slice(0, 30) : [],
      alive: !!target.alive, deathReason: String(target.deathReason || '').slice(0, 100),
      fire: Number(target.fire) || 0,
      airHealth: Number.isFinite(target.shp) ? target.shp : null,
      distance: Number(result.distance) || 0,
      entry: packVec(result.entry), entryW: packVec(result.entryW), dirL: packVec(result.dirL),
      at: packVec(result.at), refl: packVec(result.refl), nrm: packVec(result.nrm),
      paths: (result.paths || []).slice(0, 40).map((path) => ({ a: packVec(path.a), b: packVec(path.b), main: !!path.main }))
    });
  }
  flushNetworkPlayerDamage() {
    const pending = this.pendingNetworkPlayerDamage;
    if (!pending) return;
    this.pendingNetworkPlayerDamage = null;
    const result = { ...pending.result, hits: pending.hits, events: [...new Set(pending.events)].slice(0, 30) };
    this.sendNetworkPlayerDamage(pending.target, pending.ammo, result, true);
  }
  flushNetworkAIDamage() {
    const pending = this.pendingNetworkAIDamage;
    if (!pending || !pending.size) return;
    this.pendingNetworkAIDamage = new Map();
    for (const entry of pending.values()) {
      const result = { ...entry.result, hits: entry.hits, events: [...new Set(entry.events)].slice(0, 30) };
      this.sendNetworkAIDamage(entry.unit, result, null, true);
    }
  }
  // ───────────── main update ─────────────
  frame(dt, vw, vh) {
    // Kill cam: the battle keeps running in slow motion while the camera shows what destroyed you.
    if (this.kc) { this.kc.real += dt; dt *= .25; }
    if (this.protT > 0 && !this.deploySelectionOpen) this.protT -= dt;
    const p = this.pl, K = this.K;
    this.updateRemoteNetworkPlayer(dt);
    this.updateRemoteNetworkAI(dt);
    this.networkDamageFlushTimer = Math.max(0, (Number(this.networkDamageFlushTimer) || 0) - dt);
    if (this.networkDamageFlushTimer <= 0) {
      this.networkDamageFlushTimer = .12;
      this.flushNetworkPlayerDamage();
      this.flushNetworkAIDamage();
    }
    this.networkShotsFlushTimer = Math.max(0, (Number(this.networkShotsFlushTimer) || 0) - dt);
    if (this.networkShotsFlushTimer <= 0) {
      this.networkShotsFlushTimer = .06;
      this.flushNetworkPlayerShots();
    }
    this.sendLocalNetworkState(dt);
    this.sendNetworkAIState(dt);
    this.fallTrees(dt);
    const world = { units: this.units, obs: this.obs, knock: (o, x, z) => this.knock(o, x, z) };
    // camera direction & aim point
    const cf = fwdOf(this.ay, this.cpn);
    // player input
    const inp = { thr: (K.w || K.arrowup ? 1 : 0) - (K.s || K.arrowdown ? 1 : 0), steer: (K.a || K.arrowleft ? 1 : 0) - (K.d || K.arrowright ? 1 : 0), brake: !!K[' '] && p.air !== 'plane' && false };
    if (p.air === 'heli') { inp.lift = (K.e ? 1 : 0) - (K.q ? 1 : 0); }
    // Start a repair only after F has remained down for one full second.
    if (this.repairStartHold && !this.repairing) {
      const canStartRepair = p.alive && p.needsRepair() && (!p.air || airService(p));
      if (!canStartRepair) this.repairStartHold = null;
      else if (performance.now() - this.repairStartHold >= 1000) {
        this.repairStartHold = null;
        this.repairing = true;
        this.prepareRepairPlan(p);
        this.fHold = null;
        if (this.repairTarget) this.say('Repairing started', 1.2, true);
        else { this.repairing = false; this.resetRepairPlan(); this.say('Nothing to repair'); }
      }
    }
    // No driving while the crew repairs (ground vehicles). Trying to move only shows a warning.
    if (this.repairing && !p.air) {
      if (inp.thr || inp.steer) { this.noMoveT = (this.noMoveT || 0) - dt; if (this.noMoveT <= 0) { this.say("You can't move while repairing", 1.5, true); this.noMoveT = 1.5; } }
      inp.thr = 0; inp.steer = 0; inp.brake = true;
    }
    if (this.repairing && this.fHold && performance.now() - this.fHold >= 2000) {
      this.repairing = false;
      this.resetRepairPlan();
      this.fHold = null;
      this.say('Repair stopped', 1.6, true);
    }
    if (p.air === 'plane') { inp.aimDir = cf; inp.roll = (K.d ? 1 : 0) - (K.a ? 1 : 0); inp.steer = 0; inp.yaw = (K.q ? 1 : 0) - (K.e ? 1 : 0); }
    if (!this.over) {
      // The player's temporary vehicle stays parked while selecting; AI units still fight.
      if (!this.deploySelectionOpen && !this.localPlayerOut) {
        p.drive(dt, inp, world);
        p.tick(dt);
      }
      let aiThinkMs = 0, aiMovementMs = 0;
      for (const u of this.units) if (u !== p && !u.networkPlayer && u.ai) {
        const wasAlive = u.alive;
        const thinkStartedAt = performance.now();
        const ai = this.aiStep(u, dt);
        aiThinkMs += performance.now() - thinkStartedAt;
        const movementStartedAt = performance.now();
        u.drive(dt, ai, world);
        u.tick(dt);
        aiMovementMs += performance.now() - movementStartedAt;
        if (wasAlive && !u.alive) this.awardDelayedKill(u);
      }
      // Diagnostics only: measure existing AI and movement work without changing it.
      this.perfAIThinkMs = aiThinkMs;
      this.perfAIMovementMs = aiMovementMs;
    }
    if (this.rules === 'realistic' && this.mode === 'ground') this.battleTime += dt;
    this.plVel.set(p.x - this.prevP.x, p.y - this.prevP.y, p.z - this.prevP.z).multiplyScalar(1 / Math.max(dt, 1e-3)); this.prevP.set(p.x, p.y, p.z);

    // camera
    const spectator = this.localPlayerOut
      ? (this.units.find((unit) => unit !== p && unit.alive && unit.team === this.playerTeam && (unit.networkAI || !unit.networkPlayer)) || this.units.find((unit) => unit !== p && unit.alive) || p)
      : p;
    const H0 = spectator.air ? 2 : spectator.spec.m.clr + spectator.spec.m.H + .9;
    const focus = new THREE.Vector3(spectator.x, spectator.y + H0, spectator.z);
    const sniper = this.zoom && !p.air && !this.kc && !this.localPlayerOut;
    if (this.kc) {
      const K0 = this.kc;
      // follow the wreck if it is still rolling (or a dead aircraft falling)
      if (K0.look) K0.look.set(p.x, p.y + 1, p.z);
      const cpo = K0.look.clone().add(new THREE.Vector3(Math.sin(K0.yaw) * Math.cos(K0.pit), Math.sin(K0.pit), Math.cos(K0.yaw) * Math.cos(K0.pit)).multiplyScalar(K0.dist));
      cpo.y = Math.max(cpo.y, hf(cpo.x, cpo.z) + 1); this.cam.position.lerp(cpo, Math.min(1, K0.real < .3 ? K0.real * 4 : dt * 40));
      this.cam.up.copy(upOf(K0.yaw, K0.pit)); this.cam.lookAt(K0.look);
      this.cam.fov += (55 - this.cam.fov) * .15;
      this.stepKillLines();
    } else if (sniper) {
      const tp = new THREE.Vector3(); p.v.tu.getWorldPosition(tp); tp.y += p.spec.m.tur.h + .25;
      this.cam.position.copy(tp); this.cam.up.copy(upOf(this.ay, this.cpn)); this.cam.lookAt(tp.clone().add(cf));
      this.cam.fov += (14 - this.cam.fov) * Math.min(1, dt * 10);
    } else {
      // Keep the mouse-controlled camera direction (cf). The spectator target only
      // changes what the camera follows after the local player is out of vehicles.
      // Locking the view to the vehicle heading prevents normal orbit movement.
      const dist = spectator.air === 'plane' ? 17 : spectator.air === 'heli' ? 19 : 8 + spectator.spec.m.L * .9;
      const cp = focus.clone().addScaledVector(cf, -dist); cp.y += spectator.air === 'plane' ? 3.5 : 1.4;
      cp.y = Math.max(cp.y, hf(cp.x, cp.z) + 1.2);
      this.cam.position.lerp(cp, spectator.air === 'plane' ? Math.min(1, dt * 12) : 1);
      this.cam.up.copy(upOf(this.ay, this.cpn));
      this.cam.lookAt(this.cam.position.clone().add(cf));
      this.cam.fov += (62 - this.cam.fov) * Math.min(1, dt * 10);
    }
    this.cam.aspect = vw / vh; this.cam.updateProjectionMatrix(); this.cam.updateMatrixWorld();
    // Use the camera's actual world-space forward ray for both the sight point
    // and player turret control. This keeps the visible reticle and gun control
    // on the exact same screen-centre direction.
    const sightDirection = this.cam.getWorldDirection(new THREE.Vector3()).normalize();
    // Stream only scenery visuals around the camera-follow target; units, AI and capture points remain resident.
    updateEnvironmentBubble(this.obs, spectator, sightDirection, this.zoom && !this.kc && !this.localPlayerOut);
    this.updateCosmeticAnimations();
    const ah = this.rayWorld(this.cam.position.clone(), sightDirection, 800, p);
    this.aimPt = ah.p; this.aimD = ah.d;
    if (!this.over && !this.deploySelectionOpen && !this.localPlayerOut) {
      if (!p.air || p.air === 'heli') {
        // The turret follows only the player's manually controlled camera direction.
        p.aim(this.aimPt, dt, null, sightDirection);
      }
      if (this.mouse.l) {
        this.addShots(p.tryFire());
        // Aircraft with a separate machine-gun battery fire it from the same LMB input.
        if (p.air === 'plane' && p.ammo.length && p.mg) this.addShots(p.tryFireMG());
        // Helicopters with separate MG mounts (including the Oryx door guns) share the primary click.
        if (p.air === 'heli' && p.mg && p.mg.mount !== 'main') this.addShots(p.tryFireMG());
      }
      if (K[' '] && p.air !== 'plane' && p.spec.mg?.mount !== 'main') this.addShots(p.tryFireMG());
      if (K.ctrl) { const s = p.tryFireSec(); if (s) { this.addShell(s); this.say(s.a.n + ' away'); } }
    }
    this.stepShells(dt);
    this.flushSmallHitcamPending();
    if (!this.over && this.mode !== 'air') this.stepCaps(dt);
    // mid-air collisions: aircraft can't fly through each other
    // In online play the host alone decides player-versus-player collision outcomes.
    // Otherwise both clients can detect slightly different interpolated positions.
    const collisionAuthority = !this.networkMode || this.networkRole === 'host';
    const fl = this.units.filter((u) => u.air && u.alive && (collisionAuthority || !u.networkPlayer));
    for (let i = 0; i < fl.length; i++) for (let j = i + 1; j < fl.length; j++) {
      const a = fl[i], b2 = fl[j], ra = Math.max(a.v.L, a.v.W) * .55, rb = Math.max(b2.v.L, b2.v.W) * .55;
      // swept test: closest approach of the two aircraft during this frame (they move fast)
      const r1 = new THREE.Vector3(a.x - b2.x, a.y - b2.y, a.z - b2.z), r0 = a.cp0 && b2.cp0 ? a.cp0.clone().sub(b2.cp0) : r1.clone(), dr = r1.clone().sub(r0);
      const t = dr.lengthSq() > 1e-6 ? clamp(-r0.dot(dr) / dr.lengthSq(), 0, 1) : 1;
      if (r0.addScaledVector(dr, t).length() < ra + rb) {
        for (const u of [a, b2]) { u.kill('Mid-air collision'); this.fx.burst(new THREE.Vector3(u.x, u.y + 1.5, u.z), 0xff7a1a, 25, 10, .8); }
        const foe = a === p ? b2 : b2 === p ? a : null;
        if (foe) { this.killer = foe; this.feed('💥 Mid-air collision with ' + foe.name, '#fca5a5'); }
        if (this.networkMode && this.networkRole === 'host' && foe === this.remotePlayer && foe.networkPlayer) {
          this.sendNetworkPacket({
            type: 'battle-player-collision',
            role: 'host',
            sourceSpawnId: Number(this.networkSpawnId) || 0,
            targetSpawnId: Number(foe.networkSpawnId) || 0
          });
        }
      }
    }
    for (const u of this.units) if (u.air) (u.cp0 = u.cp0 || new THREE.Vector3()).set(u.x, u.y, u.z);
    if (this.obs.windmill) this.obs.windmill.rotation.z += dt * 1.5;
    this.stepAA(dt);
    this.stepEnemyAA(dt);
    // Destruction effects: all destroyed vehicles make the explosion sound;
    // enemy planes also get the visible fireball and smoke (player planes use startKillcam).
    for (const u of this.units) {
      if (u.sAlive && !u.alive) {
        // Aircraft and their visible debris are cleared quickly; ground wrecks remain longer.
        u.wreckDespawnAt = performance.now() + (u.air ? 5000 : 15000);
        const at = new THREE.Vector3(u.x, u.y + 1.2, u.z);
        if (this.rules === 'realistic' && this.mode === 'ground' && u !== p && !u.lossCounted) {
          u.lossCounted = true;
          const bot = u.ai && u.ai.bot;
          if (u.team === 1 - this.playerTeam) this.enemyTanksLost++;
          else if (u.team === this.playerTeam) this.friendlyBotVehiclesLost++;
          if (bot && bot.active === u) {
            bot.active = null;
            if (bot.nextIndex < bot.lineup.length) bot.respawnAt = this.battleTime + 3.5 + Math.random() * 2;
            else {
              bot.eliminated = true;
              if (bot.team === this.playerTeam) this.friendlyBotsLost++;
              else this.enemyBotsLost++;
            }
          }
        }
        sExplosion(this.dl(at), u === this.pl, { vehicle: u.name, engine: u.spec && u.spec.engine && u.spec.engine.name, mass: u.spec && u.spec.mass, air: u.air });
        if (u !== p && u.air === 'plane' && !u.exploded) {
          // Enemy aircraft use the same large, layered destruction effect as the player's plane.
          this.fx.puff(at, 0xfff0b0, 8.5, .55, .3);
          this.fx.puff(at, 0xff9a20, 7.5, 1.1, .5);
          this.fx.puff(at, 0xff3b12, 5.8, .95, .25);
          this.fx.burst(at, 0xffe08a, 76, 23, 1.4, 1.3);
          this.fx.burst(at, 0xff8a1a, 58, 19, 1.3, 1.2);
          this.fx.burst(at, 0xff4a12, 36, 15, 1.15, 1.05);
          this.fx.puff(at, 0x242424, 7, 3.5, 1.35);
          u.exploded = true;
          u.g.visible = false;
          u.spd = 0;
          if (u.vel) u.vel.set(0, 0, 0);
          // The aircraft is gone; its hidden hull must no longer absorb later shell raycasts.
          u.v.armor.length = 0;
        }
      }
      u.sAlive = u.alive;
    }
    // Despawn local wrecks after 15 seconds. Network players and replicated AI
    // remain owned by their existing multiplayer synchronization lifecycle.
    const wreckNow = performance.now();
    this.units = this.units.filter((u) => {
      if (u.alive || !Number.isFinite(u.wreckDespawnAt) || wreckNow < u.wreckDespawnAt) return true;
      if (u.networkPlayer || u.networkAI) {
        if (u.air) { u.g.visible = false; u.v.armor.length = 0; }
        return true;
      }
      this.scene.remove(u.g);
      return false;
    });
    { const G = p.spec.gun, big = !G.rof || G.mag; if (p.alive && this.sRl > 0 && p.rl <= 0 && big && p.ammo.some((a) => a.c > 0) && !(G.mag && p.mag < G.mag)) sReloaded({ vehicle: p.name, weapon: G.name }); this.sRl = p.rl; }
    {
      const M = p.spec.m, E = p.spec.engine || {};
      const engineName = String(E.name || '');
      const isJet = /turbojet|turbofan|afterburner|jet engine/i.test(engineName);
      const kind = p.air === 'plane' ? (isJet ? 'jet' : 'prop') : p.air === 'heli' ? 'heli' : M.kind === 'tracked' ? 'tracks' : 'wheels';
      const load = p.air === 'plane' ? p.thr : Math.abs(inp.thr || 0) + (p.air === 'heli' ? .5 : 0);
      const sp = p.air ? .5 : Math.abs(p.spd) / Math.max(1, p.spec.vmax / 3.6);
      engine(kind, load, sp, p.alive && this.active && !this.over && (p.air || p.canDrive()), {
        vehicleName: p.name, engineName, hp: E.hp, rpm: E.rpm, thrust: E.thrust, mobility: M.kind
      });
    }
    this.fx.step(dt);
    // fire & smoke
    for (const u of this.units) {
      if (u.fire > 0 && Math.random() < dt * 14) this.fx.puffAt(u.x, u.y + 1.5, u.z, Math.random() < .4 ? 0xff7a20 : 0x2b2b2b, 3, 1.6, 3);
      if (!u.alive && Math.random() < dt * 4) this.fx.puffAt(u.x + (Math.random() - .5), u.y + 1.6, u.z, 0x2b2b2b, 4, 2.5, 3.5);
    }
    // repair / resupply / extinguish
    // Aircraft service: a plane stopped on the runway, or a helicopter landed on the runway,
    // is repaired, patched up and rearmed by the ground crew.
    if (p.alive && airService(p)) {
      this.svcT = (this.svcT || 0) + dt;
      if (p.shp < p.shpMax) p.shp = Math.min(p.shpMax, p.shp + p.shpMax * dt / 8);
      if (this.svcT > 1.5) { this.svcT = 0; if (!this.repairing) { const r = p.repairStep(); if (r) { this.feed('🔧 ' + r, '#86efac'); sUi('wrench'); } }
        for (const a of p.ammo) a.c = Math.min(a.max, a.c + Math.ceil(a.max / 4)); if (p.mg) p.mg.c = Math.min(p.mg.max, p.mg.c + Math.ceil(p.mg.max / 4)); if (p.sec) p.sec.c = Math.min(p.sec.max, p.sec.c + Math.ceil(p.sec.max / 4)); if (p.mag !== undefined && p.spec.gun.mag) p.mag = p.spec.gun.mag; }
    } else this.svcT = 0;
    for (const aiAircraft of this.units) {
      if (aiAircraft === p || aiAircraft.networkPlayer || !aiAircraft.ai ||
          !aiAircraft.air || !aiAircraft.alive || !airService(aiAircraft)) continue;
      aiAircraft.ai.serviceT = (aiAircraft.ai.serviceT || 0) + dt; aiAircraft.thr = 0;
      if (aiAircraft.shp < aiAircraft.shpMax) aiAircraft.shp = Math.min(aiAircraft.shpMax, aiAircraft.shp + aiAircraft.shpMax * dt / 8);
      if (aiAircraft.ai.serviceT > 1.5) {
        aiAircraft.ai.serviceT = 0; aiAircraft.repairStep();
        for (const a of aiAircraft.ammo) a.c = Math.min(a.max, a.c + Math.ceil(a.max / 4));
        if (aiAircraft.mg) aiAircraft.mg.c = Math.min(aiAircraft.mg.max, aiAircraft.mg.c + Math.ceil(aiAircraft.mg.max / 4));
        if (aiAircraft.sec) aiAircraft.sec.c = Math.min(aiAircraft.sec.max, aiAircraft.sec.c + Math.ceil(aiAircraft.sec.max / 4));
        if (aiAircraft.spec.gun.mag) aiAircraft.mag = aiAircraft.spec.gun.mag;
      }
    }
    this.resupplyAtCapturePoints(dt);
    if (this.ext > 0) {
      this.ext = Math.max(0, this.ext - dt);
      if (this.ext <= 0) {
        const extinguishedUnit = this.extinguishingUnit;
        this.extinguishingUnit = null;
        if (extinguishedUnit) extinguishedUnit.fireExtinguishing = false;
        // Only report success when the same vehicle is still alive and its fire was actually cleared.
        if (extinguishedUnit && extinguishedUnit.alive && extinguishedUnit.fire > 0) {
          extinguishedUnit.fire = 0;
          if (extinguishedUnit === p) this.say('Fire extinguished');
        }
      }
    }
    if (this.repairing && p.air && !airService(p)) {
      this.repairing = false; this.repairStartHold = null; this.resetRepairPlan(); this.fHold = null;
      this.say('Return to your own airfield to repair', 2);
    }
    if (this.repairing && p.alive && (!p.air || airService(p))) {
      const crewF = Math.max(.4, p.crewAlive().length / Math.max(1, p.crewN));
      const stillDamaged = (target) => target === 'fire'
        ? p.fire > 0
        : !!(target && p.v.modules.includes(target) && target.kind !== 'crew' && target.hp < target.max);
      this.repairQueue = (this.repairQueue || []).filter((entry) => stillDamaged(entry.target));
      // Include any new damage without restarting parts already repaired.
      for (const target of p.getRepairQueue()) {
        if (this.repairQueue.some((entry) => entry.target === target)) continue;
        const entry = { target, seconds: p.repairDuration(target) / crewF };
        this.repairQueue.push(entry);
        this.repairPlan.push(entry);
        this.repairTotalSeconds += entry.seconds;
      }
      const current = this.repairQueue[0] || null;
      this.repairTarget = current ? current.target : null;
      if (!current) {
        this.repairing = false;
        this.repairStartHold = null;
        this.resetRepairPlan();
      } else {
        this.repT += dt * this.repairRate(p);
        if (this.repT >= current.seconds) {
          this.repT = 0;
          const repaired = p.repairStep(current.target);
          this.repairElapsed += current.seconds;
          this.repairQueue.shift();
          if (repaired) {
            this.feed('🔧 ' + repaired, '#86efac');
            this.say(repaired, 1.4, true);
            sUi('wrench');
          }
          this.repairTarget = this.repairQueue.length ? this.repairQueue[0].target : null;
          if (!p.needsRepair() || !this.repairQueue.length) {
            this.repairing = false;
            this.repairStartHold = null;
            this.resetRepairPlan();
            // Keep the just-repaired part's name visible, including on the last repair.
            this.say(repaired || 'Repairs complete', 1.8, true);
          }
        }
      }
    }
    // Waves increase by one enemy each round. Realistic Battles use finite team reserves.
    if (this.rules === 'wave') {
      const enemies = this.units.filter((u) => u.team === 1 && u.alive && (this.mode === 'air' ? u.air === 'plane' : !u.air)).length;
      if (!enemies) { this.spawnT -= dt; if (this.spawnT <= 0) { if (this.wave) this.addBattleRewards(300, 220); this.spawnWave(); this.spawnT = 8; } } else this.spawnT = 8;
    } else if (this.rules === 'realistic' && this.mode === 'ground' && !this.over) {
      this.updateAIBotRespawns(dt);
      const liveEnemies = this.units.filter((u) => u.team === 1 - this.playerTeam && u.alive).length;
      if (liveEnemies === 0 && this.enemyTanksLost >= this.enemyTanksTotal) {
        this.finishBattle('VICTORY', 'The enemy team has run out of vehicles.');
      }
    }
    // death
    if (!p.alive && !this.over && !this.deploySelectionOpen && !this.localPlayerOut) {
      // In player-only 1 vs 1, the final vehicle ends the battle immediately;
      // do not hold the defeated player in the killcam or aircraft death timer.
      if (this.networkOnlyPlayers && this.playerVehiclesRemaining <= 1) {
        this.kc = null;
        this.planeDeathT = null;
        this.over = true;
        document.body.classList.remove('killcam');
        $('kcam').style.display = 'none';
        $('hitcam').style.display = 'none';
        try { document.exitPointerLock(); } catch (_) {}
        if (!this.test && this.onDeath) this.onDeath(); else this.showOver();
      } else if (p.air === 'plane') {
        if (this.planeDeathT == null) this.startKillcam();
        else {
          this.planeDeathT += dt;
          if (this.planeDeathT > 2.8) {
            this.over = true;
            $('kcam').style.display = 'none';
            $('hitcam').style.display = 'none';
            try { document.exitPointerLock(); } catch (_) {}
            if (!this.test && this.onDeath) this.onDeath(); else this.showOver();
          }
        }
      } else if (!this.kc) this.startKillcam();
      else if (this.kc.real > 10) this.endKillcam();
    }
    // sun follows the player for shadows
    this.sun.position.set(p.x - 30, p.y + 60, p.z + 20); this.sun.target.position.set(p.x, p.y, p.z);
    this.stepHitcam(dt);

    this.RN.setScissorTest(false); this.RN.setViewport(0, 0, vw, vh);
    const showPlayerModel = !sniper && !p.exploded && (p.alive || !!this.kc) && !this.awaitingSpawn;
    p.g.visible = showPlayerModel;
    const deploymentCamera = this.networkMode && this.deploySelectionOpen && this.deployCamera;
    const renderCamera = deploymentCamera || this.cam;
    // Distant AI units keep their full gameplay model and armour raycasts, while
    // non-essential exterior fittings use a distance LOD to lower draw calls.
    const lodNow = performance.now();
    const quality = this.graphicsQuality || 'high';
    // Lower presets hide small, non-essential hull/turret and running-gear fittings
    // sooner. The full vehicle bodies, wheels, tracks, simulation and hit surfaces remain.
    const detailDistance = quality === 'low' ? 18
      : quality === 'medium' ? 48
        : quality === 'ultra' ? 144 : 96;
    const detailDistanceSq = detailDistance * detailDistance;
    const detailRestoreSq = detailDistanceSq * .72 * .72;
    for (const unit of this.units) {
      if (!unit || unit === p || !unit.renderDetailMeshes?.length ||
          lodNow - (unit.renderDetailLodCheckAt || 0) < 180) continue;
      unit.renderDetailLodCheckAt = lodNow;
      const dx = renderCamera.position.x - unit.g.position.x;
      const dy = renderCamera.position.y - unit.g.position.y;
      const dz = renderCamera.position.z - unit.g.position.z;
      const distanceSq = dx * dx + dy * dy + dz * dz;
      const showDetails = unit.renderDetailLodVisible
        ? distanceSq < detailDistanceSq
        : distanceSq < detailRestoreSq;
      if (showDetails !== unit.renderDetailLodVisible) {
        unit.renderDetailLodVisible = showDetails;
        for (const mesh of unit.renderDetailMeshes) mesh.visible = showDetails;
      }
    }
    this.RN.render(this.scene, renderCamera);
    p.g.visible = !p.exploded && (p.alive || !!this.kc) && !this.awaitingSpawn;
    const hitcamRenderNow = performance.now();
    if (!this.kc && $('hitcam').style.display !== 'none' && this.hc.rep &&
        hitcamRenderNow - (this.hitcamLastRenderAt || 0) >= 100) {
      // The X-ray inset is presentation-only. Refresh it at 10 Hz instead of
      // rendering a second complete 3D scene on every main-scene frame.
      this.hitcamLastRenderAt = hitcamRenderNow;
      const r = $('hcview').getBoundingClientRect(), cr = this.RN.domElement.getBoundingClientRect();
      const x = r.left - cr.left, y = cr.bottom - r.bottom;
      this.RN.setScissorTest(true); this.RN.setScissor(x, y, r.width, r.height); this.RN.setViewport(x, y, r.width, r.height);
      this.hc.cam.aspect = r.width / r.height; this.hc.cam.updateProjectionMatrix();
      const oldClearColor = this.RN.getClearColor(new THREE.Color()).clone();
      const oldClearAlpha = this.RN.getClearAlpha();
      this.RN.setClearColor(0x3a4e62, .25);
      this.RN.render(this.hc.scene, this.hc.cam);
      this.RN.setClearColor(oldClearColor, oldClearAlpha);
      this.RN.setScissorTest(false); this.RN.setViewport(0, 0, vw, vh);
    }
    this.hud(dt, vw, vh, sniper);
  }

  // ───────────── HUD ─────────────
  hud(dt, vw, vh, sniper) {
    const p = this.pl, o = this.ov, c = o.canvas;
    // Use the selected mode ID, not the shared combat-rules engine: Ground
    // Arcade currently shares realistic damage rules but must keep Arcade HUD intel.
    const realisticBattle = this.battleModeId
      ? this.battleModeId.endsWith('-realistic')
      : this.rules === 'realistic';
    if (c.width !== vw || c.height !== vh) { c.width = vw; c.height = vh; }
    o.clearRect(0, 0, vw, vh);
    const proj = (v) => { const q = v.clone().project(this.cam); return q.z < 1 ? [(q.x + 1) / 2 * vw, (1 - q.y) / 2 * vh] : null; };
    const arcadeLeadMode = [
      'online-1v1-arcade',
      'ground-arcade',
      'air-arcade'
    ].includes(this.battleModeId);
    // enemy markers
    for (const u of this.units) if (u !== p && u.alive) {
      const friendly = (u.team || 0) === (p.team || 0);
      const d = u.air ? Math.hypot(u.x - p.x, u.y - p.y, u.z - p.z) : Math.hypot(u.x - p.x, u.z - p.z);
      // Aircraft specs do not have tank clearance/height fields; use a safe body offset.
      const markerHeight = u.air ? 2.2 : u.spec.m.clr + u.spec.m.H + 2.2;
      const s = proj(new THREE.Vector3(u.x, u.y + markerHeight, u.z)); if (!s) continue;
      // Realistic battles only reveal friendly contacts. Enemy vehicles have
      // no marker or nameplate, so they can use concealment and cover.
      const realisticLabels = realisticBattle;
      const arcadeLabels = this.battleModeId.endsWith('-arcade') ||
        (!this.battleModeId && this.rules !== 'realistic' && this.rules !== 'wave');
      const showFriendlyContact = !realisticLabels || friendly;
      if (showFriendlyContact) {
        o.fillStyle = friendly ? '#60c8ff' : '#ef4444'; o.beginPath();
        if (friendly) o.fillRect(s[0] - 4, s[1] - 4, 8, 8);
        else { o.moveTo(s[0], s[1] + 6); o.lineTo(s[0] - 5, s[1]); o.lineTo(s[0], s[1] - 6); o.lineTo(s[0] + 5, s[1]); o.fill(); }
      }

      // Arcade: show every vehicle. Realistic: show only your own team.
      const showVehicleLabel = arcadeLabels || (realisticLabels && friendly);
      if (showVehicleLabel) {
        const playerLabel = u.networkPlayer && !u.networkAI
          ? String(u.displayName || this.networkOpponentName || 'Player').slice(0, 30)
          : '';
        const vehicleLabel = String(u.name || '').slice(0, 42);
        o.save();
        o.textAlign = 'center';
        o.lineJoin = 'round';
        o.lineWidth = 3;
        o.strokeStyle = 'rgba(0,0,0,.88)';
        if (playerLabel) {
          o.fillStyle = '#ffffff';
          o.font = '800 12px system-ui';
          o.strokeText(playerLabel, s[0], s[1] - 24);
          o.fillText(playerLabel, s[0], s[1] - 24);
        }
        o.fillStyle = '#e8edf2';
        o.font = '600 11px system-ui';
        const vehicleY = playerLabel ? s[1] - 10 : s[1] - 14;
        o.strokeText(vehicleLabel, s[0], vehicleY);
        o.fillText(vehicleLabel, s[0], vehicleY);
        o.restore();
      }
    }
    // Aiming marker stays yellow when every ammunition store is empty.
    const outOfAmmo = !p.ammo.some((a) => a.c > 0)
      && !(p.mg && p.mg.c > 0) && !(p.sec && p.sec.c > 0);
    // crosshair
    const cx = vw / 2, cy = vh / 2;
    if (sniper) {
      const scopeRadius = Math.min(vw, vh) * .45;
      o.fillStyle = 'rgba(0,0,0,.92)';
      o.beginPath(); o.rect(0, 0, vw, vh); o.arc(cx, cy, scopeRadius, 0, 6.3, true); o.fill();
      // Keep the hit camera visible: clear the scope mask where its panel sits.
      if ($('hitcam').style.display !== 'none') {
        const r = $('hcview').getBoundingClientRect(), cr = c.getBoundingClientRect(), kx = vw / cr.width, ky = vh / cr.height;
        o.clearRect((r.left - cr.left) * kx, (r.top - cr.top) * ky, r.width * kx, r.height * ky);
      }

      // Graduated sight reticle inspired by the supplied reference:
      // numbered horizontal stadia and a vertical drop scale, with no range readout.
      o.save();
      o.strokeStyle = 'rgba(12,16,12,.92)';
      o.fillStyle = 'rgba(12,16,12,.95)';
      o.lineWidth = 1.15;
      o.textAlign = 'center';
      o.textBaseline = 'middle';
      o.font = '600 9px system-ui';

      const horizontalStep = Math.min(10, vh * .027);
      const maxHorizontalSteps = Math.min(16, Math.floor(scopeRadius * .92 / horizontalStep));

      // Main horizontal crosshair, broken around the centre.
      o.beginPath();
      o.moveTo(cx - scopeRadius, cy); o.lineTo(cx - 13, cy);
      o.moveTo(cx + 13, cy); o.lineTo(cx + scopeRadius, cy);
      o.stroke();

      // Horizontal stadia: 8, 16, 24, 32 on both sides.
      for (let side of [-1, 1]) {
        for (let i = 1; i <= maxHorizontalSteps; i++) {
          const x = cx + side * i * horizontalStep;
          const major = i % 4 === 0;
          const tick = major ? 9 : i % 2 === 0 ? 6 : 3.5;
          o.beginPath();
          o.moveTo(x, cy - 1);
          o.lineTo(x, cy + tick);
          o.stroke();
          if (major) {
            o.fillText(String(i * 2), x, cy - 12);
          }
        }
      }

      // Vertical centre line and lower drop stadia: 4 through 28.
      o.beginPath();
      o.moveTo(cx, cy - scopeRadius); o.lineTo(cx, cy + scopeRadius);
      o.stroke();
      const verticalStep = Math.min(19, scopeRadius * .115);
      for (let i = 1; i <= 7; i++) {
        const y = cy + i * verticalStep;
        const tick = i % 2 === 0 ? 10 : 6;
        o.beginPath();
        o.moveTo(cx - tick, y);
        o.lineTo(cx + tick * .55, y);
        o.stroke();
        o.textAlign = 'right';
        o.fillText(String(i * 4), cx - 15, y);
        o.textAlign = 'center';
      }

      // Small centre aiming mark, leaving the main reticle easy to see.
      o.strokeRect(cx - 3, cy - 3, 6, 6);
      o.restore();
    } else {
      const rocketAim = p.sec?.t === 'ROCKET' || (p.curAmmo && p.curAmmo()?.t === 'ROCKET');
      o.strokeStyle = rocketAim ? 'rgba(255,174,74,.98)' : 'rgba(255,255,255,.85)';
      o.lineWidth = rocketAim ? 2 : 1.5;
      o.beginPath(); o.arc(cx, cy, rocketAim ? 14 : 11, 0, 6.3); o.stroke();
      o.beginPath();
      o.moveTo(cx - (rocketAim ? 21 : 16), cy); o.lineTo(cx - (rocketAim ? 9 : 6), cy);
      o.moveTo(cx + (rocketAim ? 9 : 6), cy); o.lineTo(cx + (rocketAim ? 21 : 16), cy);
      o.moveTo(cx, cy - (rocketAim ? 21 : 16)); o.lineTo(cx, cy - (rocketAim ? 9 : 6));
      o.moveTo(cx, cy + (rocketAim ? 9 : 6)); o.lineTo(cx, cy + (rocketAim ? 21 : 16));
      o.stroke();
      o.fillStyle = rocketAim ? '#ffb04a' : '#fff'; o.fillRect(cx - 1, cy - 1, 2, 2);
      if (rocketAim) {
        o.fillStyle = '#ffd39a'; o.font = '800 9px system-ui'; o.textAlign = 'center';
        o.fillText('ROCKET AIM', cx, cy + 29);
      }
    }

    // Compare the barrel axis with the reticle at the same camera-depth as the white aim point.
    // Projecting a fixed 120 m point causes third-person parallax, even when the barrel
    // is correctly lined up with the centre ray.
    if (p.alive && p.air !== 'plane' && p.v.gp) {
      p.g.updateMatrixWorld(true);
      // Read the same muzzle object used by muzzleShot(), so this marker
      // tracks the actual in-game firing origin and direction.
      const firingPoint = p.v.muzzle || p.v.gp;
      const barrelOrigin = firingPoint.getWorldPosition(new THREE.Vector3());
      const barrelQ = firingPoint.getWorldQuaternion(new THREE.Quaternion());
      const barrelDir = new THREE.Vector3(0, 0, 1).applyQuaternion(barrelQ).normalize();
      const cameraForward = this.cam.getWorldDirection(new THREE.Vector3()).normalize();
      const aimDepth = this.aimPt
        ? this.aimPt.clone().sub(this.cam.position).dot(cameraForward)
        : 120;
      const originDepth = barrelOrigin.clone().sub(this.cam.position).dot(cameraForward);
      const alongView = barrelDir.dot(cameraForward);
      const markerDistance = alongView > 0.02
        ? (aimDepth - originDepth) / alongView
        : 120;
      const markerWorld = Number.isFinite(markerDistance) && markerDistance > 0
        ? barrelOrigin.clone().addScaledVector(barrelDir, markerDistance)
        : barrelOrigin.clone().addScaledVector(barrelDir, 120);
      const marker = proj(markerWorld);
      const markerInFront = markerWorld.clone().sub(this.cam.position)
        .dot(cameraForward) > 0;
      if (marker && markerInFront && Number.isFinite(marker[0]) && Number.isFinite(marker[1])) {
        // Draw the marker at the current barrel direction without smoothing lag.
        const markerX = marker[0], markerY = marker[1];
        o.strokeStyle = (p.rl > 0 || outOfAmmo) ? 'rgba(255,190,60,.9)' : 'rgba(120,255,140,.95)';
        o.lineWidth = 2;
        o.beginPath();
        o.arc(markerX, markerY, 6, 0, 6.3);
        o.stroke();
        o.beginPath();
        o.moveTo(markerX - 10, markerY); o.lineTo(markerX - 6, markerY);
        o.moveTo(markerX + 6, markerY); o.lineTo(markerX + 10, markerY);
        o.stroke();
      }
    } else if (p.air === 'plane') {
      // Fixed-gun nose marker stays visible in the sight picture.
      const nose = new THREE.Vector3(0, 0, 1).applyQuaternion(p.q);
      const noseScreen = proj(new THREE.Vector3(p.x, p.y, p.z).addScaledVector(nose, 300));
      if (noseScreen) {
        o.strokeStyle = outOfAmmo ? '#fbbf24' : '#7dff8f';
        o.lineWidth = 2;
        o.beginPath();
        o.arc(noseScreen[0], noseScreen[1], 9, 0, 6.3);
        o.moveTo(noseScreen[0] - 18, noseScreen[1]); o.lineTo(noseScreen[0] - 9, noseScreen[1]);
        o.moveTo(noseScreen[0] + 9, noseScreen[1]); o.lineTo(noseScreen[0] + 18, noseScreen[1]);
        o.stroke();
      }
      // Restore the original per-target predictor, limited to the three Arcade modes.
      if (arcadeLeadMode) {
        const ammoType = (p.curAmmo() || { t: 'MG' }).t;
        const shotSpeed = Math.max(40, (SHELL[ammoType] || SHELL.MG).v + p.spd);
        const playerPos = new THREE.Vector3(p.x, p.y, p.z);
        for (const u of this.units) {
          if (realisticBattle || u === p || !u.alive || (u.team || 0) === (p.team || 0)) continue;
          const targetHeight = u.air ? 1.5 : (u.spec.m.clr + u.spec.m.H * .65);
          const tp = new THREE.Vector3(u.x, u.y + targetHeight, u.z);
          const d = tp.distanceTo(playerPos);
          if (d > 900) continue;
          const targetVelocity = u.air && u.vel
            ? u.vel
            : new THREE.Vector3(Math.sin(u.hd || 0) * (u.spd || 0), 0, Math.cos(u.hd || 0) * (u.spd || 0));
          const t = d / shotSpeed;
          const lp = tp.clone().addScaledVector(targetVelocity, t);
          lp.y += .5 * 9.81 * t * t;
          const q = proj(lp), q0 = proj(tp);
          if (!q) continue;
          const close = d < 450;
          o.strokeStyle = u.air
            ? (close ? '#ff5a5a' : 'rgba(255,120,120,.6)')
            : (close ? '#ffc04d' : 'rgba(255,192,77,.65)');
          o.lineWidth = 2;
          o.beginPath(); o.moveTo(q[0], q[1] - 7); o.lineTo(q[0] + 7, q[1]);
          o.lineTo(q[0], q[1] + 7); o.lineTo(q[0] - 7, q[1]); o.closePath(); o.stroke();
          if (q0) {
            o.setLineDash([3, 4]);
            o.beginPath(); o.moveTo(q0[0], q0[1]); o.lineTo(q[0], q[1]); o.stroke();
            o.setLineDash([]);
          }
        }
      }
    }
    // reload ring
    const G = p.spec.gun, rlMax = G.mag && p.mag === G.mag && p.rl > 1 / (G.rof || 1) + .01 ? G.reload * p.reloadMul() : G.mag ? 1 / G.rof : G.reload * p.reloadMul();
    if (p.rl > 0 && !sniper) { o.strokeStyle = '#fbbf24'; o.lineWidth = 3; o.beginPath(); o.arc(cx, cy, 16, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (1 - p.rl / Math.max(.01, rlMax))); o.stroke(); }

    // Persistent, prominent warning while the player's vehicle is burning.
    if (p.fire > 0 && p.alive) {
      const fireSize = Math.max(38, Math.min(64, vh * .065)), fireY = Math.max(105, vh * .22);
      o.save();
      o.textAlign = 'center'; o.textBaseline = 'middle';
      o.font = '900 ' + fireSize + 'px system-ui';
      o.lineWidth = 7; o.strokeStyle = 'rgba(0,0,0,.9)'; o.fillStyle = '#ff3b30';
      o.strokeText('FIRE!', cx, fireY); o.fillText('FIRE!', cx, fireY);
      o.font = '800 14px system-ui'; o.lineWidth = 4; o.fillStyle = '#fff';
      o.strokeText('PRESS 6 TO EXTINGUISH', cx, fireY + fireSize * .68);
      o.fillText('PRESS 6 TO EXTINGUISH', cx, fireY + fireSize * .68);
      o.restore();
    }

    // text panels (10 Hz)
    this.hudT = (this.hudT || 0) - dt;
    if (this.hudT <= 0) {
      this.hudT = .1;
      const sp = p.air === 'plane' ? p.spd / AIR_SCALE : p.air === 'heli' ? p.spd / HELI_SCALE : p.spd;
      // shell selector, bottom centre: key, shell type, name, rounds left; the loaded shell shows the reload bar
      const rlF = p.rl > 0 ? Math.max(0, 1 - p.rl / Math.max(.01, rlMax)) : 1;
      const aircraftAmmoTiles = p.ammo.map((a, i) => '<div class="air-ammo-entry' + (i === p.sel ? ' on' : '') + (i === p.loaded ? ' ld' : '') + (a.c <= 0 ? ' em' : '') + '"><b>' + (i + 1) + '</b><span>' + a.c + '</span><i>' + a.t.replace('AC_', '') + '</i><div class="nm" title="' + a.n + '">' + a.n + '</div>' + (i === p.loaded && rlF < 1 ? '<div class="rl" style="width:' + Math.round(rlF * 100) + '%"></div>' : '') + '</div>').join('');
      const mgInfo = p.air && p.mg
        ? '<div class="' + (p.air && p.ammo.length ? 'air-ammo-entry ' : 'am ') + 'mg-info' + (p.mg.c <= 0 ? ' em' : '') + '"><b>MG</b><span>' + fmtInt(p.mg.c) + '</span><i>' + (p.mg.calibre || 'MG') + '</i><div class="nm" title="' + p.mg.name + '">' + p.mg.name + '</div></div>'
        : '';
      const primaryAmmo = p.air && p.mg && p.ammo.length
        ? '<div class="am air-ammo-group">' + aircraftAmmoTiles + mgInfo + '</div>'
        : p.air
          ? p.ammo.map((a, i) => '<div class="am' + (i === p.sel ? ' on' : '') + (i === p.loaded ? ' ld' : '') + (a.c <= 0 ? ' em' : '') + '"><b>' + (i + 1) + '</b><span>' + a.c + '</span><i>' + a.t.replace('AC_', '') + '</i><div class="nm" title="' + a.n + '">' + a.n + '</div>' + (i === p.loaded && rlF < 1 ? '<div class="rl" style="width:' + Math.round(rlF * 100) + '%"></div>' : '') + '</div>').join('') + mgInfo
          : p.ammo.map((a, i) => '<div class="am' + (i === p.sel ? ' on' : '') + (i === p.loaded ? ' ld' : '') + (a.c <= 0 ? ' em' : '') + '"><b>' + (i + 1) + '</b><span>' + a.c + '</span><i>' + a.t.replace('AC_', '') + '</i><div class="nm" title="' + a.n + '">' + a.n + '</div>' + (i === p.loaded && rlF < 1 ? '<div class="rl" style="width:' + Math.round(rlF * 100) + '%"></div>' : '') + '</div>').join('');
      const am = primaryAmmo +
        (p.sec ? '<div class="am sec' + (p.sec.c <= 0 ? ' em' : '') + '"><b>Ctrl</b><span>' + p.sec.c + '</span><i>' + p.sec.t + '</i><div class="nm">' + p.sec.name + '</div>' + (p.srl > 0 ? '<div class="rl" style="width:' + Math.round(Math.max(0, 1 - p.srl / Math.max(.01, p.sec.reload)) * 100) + '%;background:#60a5fa"></div>' : '') + '</div>' : '');
      const st = [];
      if (!p.canDrive() && p.alive) st.push(p.locked ? '<span class="bad">ENGINE OUT – press F to repair</span>' : '<span class="bad">ENGINE OUT – coasting, press S to brake</span>');
      if (!p.canFire() && p.alive) st.push('<span class="bad">GUN INOPERABLE</span>');

      if (p.air === 'plane') {
        // Aircraft MGs under 20 mm are shown only in the bottom-centre ammo group.
        if (p.mg && Number.parseFloat(p.mg.calibre) >= 20) {
          st.push('<span class="mg-status"><b>LMB</b> · AIRCRAFT GUNS · ' + p.mg.name + ' · ' + fmtInt(p.mg.c) + ' rounds</span>');
        }
      } else if (p.mg && p.spec.mg?.mount !== 'main') {
        st.push('<span class="mg-status"><b>SPACE</b> · ' + p.mg.name + ' · ' + fmtInt(p.mg.c) + ' rounds</span>');
      } else if (p.mg && p.spec.mg?.mount === 'main') {
        st.push('<span class="mg-status"><b>LMB</b> · MAIN WEAPON · ' + p.mg.name + ' · ' + fmtInt(p.mg.c) + ' rounds</span>');
      }
      if (this.protT > 0 && p.alive) st.push('<span class="ok">🛡 Spawn protection ' + this.protT.toFixed(1) + ' s</span>');
      if (this.repairing) st.push('<span class="ok">🔧 Repairing</span>');
      else if (p.needsRepair() && p.alive && p.air && !airService(p)) st.push('<span>Land at your own airfield to repair</span>');
      else if (p.needsRepair() && p.alive) st.push('<span>F – repair</span>');
      const resupplyPoint = this.friendlyCapturePoint(p);
      const needsAmmo = p.ammo.some((a) => a.c < a.max)
        || (p.mg && p.mg.c < p.mg.max) || (p.sec && p.sec.c < p.sec.max);
      if (resupplyPoint && needsAmmo) st.push('<span class="ok">⚑ ' + resupplyPoint.name + ' · ammo resupply</span>');
      if (p.alive && airService(p)) st.push('<span class="ok">🛬 Airfield: repairing & rearming' + (p.air === 'plane' ? ' · throttle up (W) and pull up to take off' : '') + '</span>');
      else if (p.air === 'plane' && p.landed) st.push('<span class="ok">On the runway · slow down to repair and rearm</span>');
      else if (p.air === 'plane' && p.alive && onRunway(p.x, p.z, 120) && p.y - hf(p.x, p.z) < 60) st.push(p.gearDown ? '<span class="ok">Landing: throttle down (S), keep the wings level and descend gently</span>' : '<span class="bad">Lower the landing gear (G) to land</span>');
      else if (p.air && p.alive && (p.shp < p.shpMax * .7 || p.ammo.some((a) => a.c < a.max * .3) || (p.mg && p.mg.c < p.mg.max * .3))) st.push('<span>Land on the airfield (✈ on the map) to repair and rearm</span>');
      $('bammo').innerHTML = am;
      $('ammoWarning').style.display = p.alive && outOfAmmo ? 'block' : 'none';
      $('criticalSpeedWarning').style.display = p.air === 'plane' && p.alive && p.stalling ? 'block' : 'none';
      $('bstate').innerHTML = st.join('');
      const banner = this.killStreak && performance.now() < this.killStreak.until ? this.killStreak : null;
      $('killBanner').style.display = banner ? 'block' : 'none';
      if (banner) {
        $('killBannerTitle').textContent = banner.title;
        $('killBannerReward').textContent = '+' + fmtInt(banner.sl) + ' SL  ·  +' + fmtInt(banner.rp) + ' RP';
      }
      const credit = this.killCreditNotice && performance.now() < this.killCreditNotice.until ? this.killCreditNotice : null;
      $('killCredit').style.display = credit ? 'block' : 'none';
      if (credit) {
        $('killCreditLine').textContent = credit.playerName + '  ·  ' + credit.ammoName + '  ·  ' + credit.targetName;
      }
      $('bspd').innerHTML = '<b>' + Math.round(Math.abs(sp) * 3.6) + '</b> km/h' + (p.air ? ' · ALT ' + Math.round(p.y - hf(p.x, p.z)) + ' m' + (p.air === 'plane' ? ' · THR ' + Math.round(p.thr * 100) + '% · GEAR ' + (p.gearDown ? 'DOWN' : 'UP') : '') : p.spd < -.3 ? ' · R' : '') + ' · Crew ' + p.crewAlive().length + '/' + p.crewN;
      $('bcaps').innerHTML = this.caps.map((c) => {
        const owner = c.own * (this.playerTeam === 1 ? -1 : 1);
        return '<span class="cp' + (owner > 0 ? ' us' : owner < 0 ? ' them' : '') + '" title="' + c.name + '">' + c.id + (c.prog > 0 && c.prog < 1 ? '<i style="width:' + Math.round(c.prog * 100) + '%"></i>' : '') + '</span>';
      }).join('');
      if (this.networkMode && this.networkOnlyPlayers) {
        $('bscore').textContent = MAP_NAME + ' · ONLINE 1 VS 1 ' + (this.battleModeId === 'online-1v1-realistic' ? 'REALISTIC' : 'ARCADE') + ' · TWO REAL PLAYERS · NO AI';
      } else if (this.networkMode) {
        const hostBots = this.aiBots[0] || [], guestBots = this.aiBots[1] || [];
        const hostSummary = this.networkTeamSummary && this.networkTeamSummary[0];
        const guestSummary = this.networkTeamSummary && this.networkTeamSummary[1];
        const hostBotsLeft = hostSummary ? hostSummary.botsLeft : hostBots.filter((bot) => !bot.eliminated).length;
        const guestBotsLeft = guestSummary ? guestSummary.botsLeft : guestBots.filter((bot) => !bot.eliminated).length;
        const hostBotVehicles = hostSummary ? hostSummary.vehiclesLeft : Math.max(0, hostBots.reduce((sum, bot) => sum + bot.lineup.length, 0) - (this.playerTeam === 0 ? this.friendlyBotVehiclesLost : this.enemyTanksLost));
        const guestBotVehicles = guestSummary ? guestSummary.vehiclesLeft : Math.max(0, guestBots.reduce((sum, bot) => sum + bot.lineup.length, 0) - (this.playerTeam === 1 ? this.friendlyBotVehiclesLost : this.enemyTanksLost));
        const localHumanLeft = Math.max(0, this.playerVehiclesRemaining || 0);
        const remoteHumanLeft = Math.max(0, this.networkOpponentVehiclesRemaining || 0);
        const hostVehiclesLeft = hostBotVehicles + (this.playerTeam === 0 ? localHumanLeft : remoteHumanLeft);
        const guestVehiclesLeft = guestBotVehicles + (this.playerTeam === 1 ? localHumanLeft : remoteHumanLeft);
        const aiSyncLabel = this.networkRole === 'host'
          ? (this.networkAISendFailed ? ' · AI SEND FAILED' : ' · AI SHARING ' + this.networkAISentCount)
          : this.networkAIControl
            ? ' · AI CONTROL TRANSFERRED'
            : (this.networkAIReceivedAt && performance.now() - this.networkAIReceivedAt < 1800
              ? ' · AI SYNC ' + this.networkAIMirrors.size + (this.networkAIMirrorRepairs ? ' · MODEL FIXED ' + this.networkAIMirrorRepairs : '')
              : ' · AI SYNC WAITING');
        $('bscore').textContent = MAP_NAME + ' · 2 PLAYER BATTLE · HOST ' + hostBotsLeft + ' bots / ' + hostVehiclesLeft
          + ' vehicles — GUEST ' + guestBotsLeft + ' bots / ' + guestVehiclesLeft + ' vehicles' + aiSyncLabel;
      } else if (this.rules === 'realistic' && this.mode === 'ground') {
        const friendly = this.teamNationLabel(this.playerTeam || 0), enemy = this.teamNationLabel(1 - (this.playerTeam || 0));
        const friendlyLeft = Math.max(0, this.friendlyBotVehiclesTotal - this.friendlyBotVehiclesLost) + (this.playerVehiclesRemaining || 1), enemyLeft = Math.max(0, this.enemyTanksTotal - this.enemyTanksLost);
        const friendlyBotsLeft = (this.aiBots[this.playerTeam || 0] || []).filter((bot) => !bot.eliminated).length, enemyBotsLeft = (this.aiBots[1 - (this.playerTeam || 0)] || []).filter((bot) => !bot.eliminated).length;
        const groundModeLabel = this.battleModeId === 'ground-arcade' ? 'GROUND ARCADE' : 'GROUND REALISTIC';
        $('bscore').textContent = MAP_NAME + ' · ' + groundModeLabel + ' · ' + friendly + ' ' + Math.ceil(this.teamTickets[0]) + ' tickets / ' + friendlyBotsLeft + ' bots · ' + friendlyLeft + ' vehicles — ' + enemy + ' ' + Math.ceil(this.teamTickets[1]) + ' tickets / ' + enemyBotsLeft + ' bots · ' + enemyLeft + ' vehicles';
      } else {
        $('bscore').textContent = MAP_NAME + ' · Wave ' + this.wave + ' · Enemies ' + this.units.filter((u) => u.team === 1 && u.alive).length + ' · Kills ' + this.kills + (this.test ? ' · TEST DRIVE' : ' · +' + fmtInt(this.earnSL) + ' SL · +' + fmtInt(this.earnRP) + ' RP');
      }
      $('blog').innerHTML = this.log.map((l) => '<div style="color:' + l.col + '">' + l.t + '</div>').join('');
    }
    this.log.forEach((l) => (l.time -= dt)); this.log = this.log.filter((l) => l.time > 0);
    // big repair banner, centre of the screen a bit high
    const rb = $('brep');
    if (this.repairStartHold && !this.repairing && p.alive) {
      const startHold = Math.min(1, (performance.now() - this.repairStartHold) / 1000);
      rb.style.display = 'block';
      rb.innerHTML = '<div class="rt">PREPARING REPAIR</div><div class="rp">Keep holding F</div><div class="rbar"><i style="width:' + startHold * 100 + '%"></i></div><div class="rs">' + Math.max(0, 1 - (performance.now() - this.repairStartHold) / 1000).toFixed(1) + ' s</div>';
    } else if (this.repairing && p.alive) {
      const current = this.repairQueue && this.repairQueue[0];
      const need = current ? current.seconds : 1;
      const hold = this.fHold ? Math.min(1, (performance.now() - this.fHold) / 2000) : 0;
      const next = current ? current.target : this.repairTarget;
      const nextName = next === 'fire' ? 'Fire' : (next && next.nm);
      const speed = this.repairRate(p);
      const workLeft = (this.repairQueue || []).reduce((sum, entry) => sum + entry.seconds, 0);
      const remaining = Math.max(0, workLeft - this.repT) / speed;
      rb.style.display = 'block';
      rb.innerHTML = '<div class="rt">🔧 REPAIRING</div>' + (nextName ? '<div class="rp">' + nextName + '</div>' : '') +
        '<div class="rbar"><i style="width:' + Math.min(100, this.repT / need * 100) + '%"></i></div>' +
        '<div class="rs">' + remaining.toFixed(1) + ' s remaining</div>' +
        (speed > 1 ? '<div class="rs">' + speed + '× repair speed' + (speed === 2 ? ' on your captured point' : '') + '</div>' : '') +
        '<div class="rh">' + (hold ? 'Stopping repair… <span class="rbar sm"><i style="width:' + hold * 100 + '%"></i></span>' : 'Hold F for 2 s to stop repairing') + '</div>';
    } else rb.style.display = 'none';
    if (this.msgT > 0) { this.msgT -= dt; if (this.msgT <= 0) $('bmsg').textContent = ''; }
    // damage diagram (bottom right), minimap, full map
    if (this.flashT > 0) this.flashT -= dt; else this.flash = null;
    drawDamage(this.dmgCtx, p, this.flash);
    drawMini(this.miniCtx, this.mapImg, p, this.units, p.air ? (AIR > 1000 ? 900 : 480) : 120, this.mode === 'air' ? [] : this.caps, runway(), realisticBattle);
    if (this.full) drawFull(this.fullCtx, this.mapImg, p, this.units, this.wave, this.caps, realisticBattle);
  }
  showOver(final) {
    $('over').style.display = 'flex';
    $('oreason').textContent = this.result ? this.result + ' — ' + this.endReason : final ? 'No vehicles left – battle over' : this.pl.deathReason || 'Destroyed';
    $('oNext').style.display = final ? 'none' : '';
    $('oHangar').textContent = final ? 'Return to hangar' : 'Return to hangar';
    const totals = this.rules === 'realistic' && this.mode === 'ground'
      ? ' · Tickets ' + Math.ceil(this.teamTickets[0]) + ' / ' + Math.ceil(this.teamTickets[1]) + ' · Enemy vehicles left ' + Math.max(0, this.enemyTanksTotal - this.enemyTanksLost)
      : ' · Wave ' + this.wave;
    $('osum').textContent = this.kills + ' kills' + totals + (this.test ? '' : ' · +' + fmtInt(this.earnSL) + ' SL · +' + fmtInt(this.earnRP) + ' RP');
  }
}
const airService = (p) => {
  const homeRunway = p.team ? enemyRunway() : runway();
  if (!homeRunway || !onRunwayAt(p.x, p.z, homeRunway, 4) || p.spd >= 3) return false;
  return p.air === 'plane' ? p.landed : p.air === 'heli' && p.y - hf(p.x, p.z) < 2.5;
};
