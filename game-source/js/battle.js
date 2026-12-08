import * as THREE from 'three';
import { VEH, NATIONS, SHELL, MOD, isAir } from './data.js';
import { Unit, wrapA, AIR_SCALE, HELI_SCALE } from './vehicle.js';
import { buildWorld, mapImage, hf, sky, ARENA, AIR, DEPOT, MAP_NAME, SPAWNS, ENEMY_SPAWNS, setMap, mapFor, MAP_ID, MAP_SKY, MAP_FOG, onRunway, onRunwayAt, runway, enemyRunway } from './terrain.js';
import { traceArmor, resolveHit, blast } from './damage.js';
import { buildVehicle, setView, paintDamage } from './models.js';
import { drawDamage, drawMini, drawFull } from './hud.js';
import { FX } from './fx.js';
import { addLine } from './hangar.js';
import { sGun, sHit, sGround, sExplosion, sReloaded, sUi, engine, engineOff, Sound } from './sound.js';

const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const stepManualAimAxis = (error, velocity, dt, maxSpeed, maxAccel) => {
  const acceleration = clamp(error * 25 - velocity * 10, -maxAccel, maxAccel);
  const nextVelocity = clamp(velocity + acceleration * dt, -maxSpeed, maxSpeed);
  const delta = nextVelocity * dt;
  return Math.abs(delta) >= Math.abs(error)
    ? { delta: error, velocity: 0 }
    : { delta, velocity: nextVelocity };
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
export class Battle {
  constructor(renderer) {
    this.RN = renderer;
    const sc = this.scene = new THREE.Scene();
    sky(sc); sc.fog = new THREE.Fog(0xc9d6df, 140, 700);
    sc.add(new THREE.HemisphereLight(0xdfe9f5, 0x5d5140, 1.15));
    const sun = this.sun = new THREE.DirectionalLight(0xfff1dc, 2.4); sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -45, right: 45, top: 45, bottom: -45, near: 1, far: 200 }); sun.shadow.bias = -.0006;
    sc.add(sun, sun.target);
    this.loadMap('bushveld');
    this.cam = new THREE.PerspectiveCamera(60, 1, .2, 5000);
    this.fx = new FX(sc);
    this.RC = new THREE.Raycaster();
    this.K = {}; this.mouse = { l: 0, r: 0 }; this.ay = 0; this.cpn = 0; this.zoom = false;
    this.hc = { scene: new THREE.Scene(), cam: new THREE.PerspectiveCamera(40, 1.6, .05, 100), t: 99 };
    this.hc.scene.background = new THREE.Color(0x3a4e62);
    this.hc.scene.add(new THREE.HemisphereLight(0xffffff, 0x8899aa, 3.2), new THREE.AmbientLight(0xffffff, 1.2)); const hl = new THREE.DirectionalLight(0xffffff, 2.6); hl.position.set(4, 8, 3); this.hc.scene.add(hl); const hl2 = new THREE.DirectionalLight(0xffffff, 1.6); hl2.position.set(-5, 4, -6); this.hc.scene.add(hl2);
    const grid = new THREE.GridHelper(20, 20, 0x8fb0cc, 0x5d7890); this.hc.scene.add(grid);
    this.ov = $('ov').getContext('2d'); this.dmgCtx = $('dmg').getContext('2d'); this.miniCtx = $('mini').getContext('2d'); this.fullCtx = $('fullc').getContext('2d');
    this.active = false;
    this.networkMode = false;
    this.deploySelectionOpen = false;
    this.awaitingSpawn = false;
    this.networkRole = 'host';
    this.networkAIControl = false;
    this.networkAIControlAll = false;
    this.networkAIRosterSeedSent = false;
    this.networkAIRosterReceived = false;
    this.networkAISequences = { host: 0, guest: 0 };
    this.networkSend = null;
    this.networkOpponentName = 'Other player';
    this.networkOpponentVehicle = '';
    this.remotePlayer = null;
    this.networkStateTimer = 0;
    this.networkSpawnId = 0;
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
    this.bindInput();
  }

  // ───────────── lifecycle ─────────────
  // Swap the battlefield. The map is chosen per match from the vehicle you deploy with (see mapFor).
  loadMap(id) {
    if (this.obs && this.mapId === id) return;
    if (this.obs && this.obs.root) { this.scene.remove(this.obs.root); this.obs.root.traverse((m) => { if (m.geometry) m.geometry.dispose(); }); }
    setMap(id); this.mapId = MAP_ID;
    sky(this.scene, MAP_SKY[0], MAP_SKY[1]); this.scene.fog = new THREE.Fog(MAP_FOG, MAP_ID === 'drakensberg' ? 250 : 140, MAP_ID === 'drakensberg' ? 3200 : 900);
    this.obs = buildWorld(this.scene);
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
    this.networkRole = mp?.role === 'guest' ? 'guest' : 'host';
    // Each computer owns and simulates its own team's AI. If the other
    // player leaves, networkAIControlAll lets the survivor take over both.
    this.networkAIControl = this.networkMode;
    this.networkAIControlAll = false;
    this.networkAIRosterSeedSent = false;
    this.networkAIRosterReceived = !this.networkMode || this.networkRole === 'host';
    this.networkAISequences = { host: 0, guest: 0 };
    this.networkSend = typeof mp?.send === 'function' ? mp.send : null;
    this.networkOpponentName = String(mp?.opponentName || 'Other player').slice(0, 30);
    this.networkOpponentVehicle = VEH[mp?.opponentVehicleName] ? mp.opponentVehicleName : name;
    this.networkOpponentVehiclesRemaining = Number.isFinite(mp?.opponentVehiclesRemaining)
      ? Math.max(0, Math.floor(mp.opponentVehiclesRemaining)) : 0;
    this.playerTeam = this.networkMode && this.networkRole === 'guest' ? 1 : 0;
    this.networkStateTimer = 0;
    this.networkSpawnId = this.networkMode ? (Number(this.networkSpawnId) || 0) + 1 : 0;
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
      this.earnSL = 0; this.earnRP = 0; this.log = [];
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
    this.pl = new Unit(name, this.scene, { x: sx, z: sz, hd, player: true, camo: o.camo, loadout: o.loadout, team: this.playerTeam });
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
        x: remoteX, z: remoteZ, hd: otherHeading, team: 1 - this.playerTeam, camo: 0
      });
      this.remotePlayer.networkPlayer = true;
      this.remotePlayer.networkSpawnId = 0;
      this.remotePlayer.networkSpawnShield = 5;
      // Do not let AI target a made-up remote vehicle before that player deploys.
      this.remotePlayer.alive = false;
      this.remotePlayer.sAlive = false;
      this.remotePlayer.g.visible = false;
      this.remotePlayer.networkId = 'player-' + opponentRole;
      this.remotePlayer.displayName = this.networkOpponentName;
      if (this.remotePlayer.air === 'plane') {
        this.remotePlayer.y = hf(remoteX, remoteZ) + 300;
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
        this.pl.y = hf(sx, sz); this.pl.vel.set(0, 0, 0);
      } else {
        this.pl.landed = false; this.pl.gearDown = true; this.pl.thr = .8;
        this.pl.y = hf(sx, sz) + (airSpawn === 'bomber' ? 760 : 300);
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
        if (this.rules === 'realistic') {
          this.aiTeamAirPools = {
            0: this.makeTeamAirPool(name, [...this.teamNations[0]]),
            1: this.makeTeamAirPool(name, [...this.teamNations[1]])
          };
          // Multiplayer runs a smaller local AI roster on each device. The same
          // Unit, driving, capture, camera and respawn systems remain in use, but
          // loading fewer detailed models keeps lower-powered computers responsive.
          // In multiplayer, each human has seven AI teammates (eight units total per team).
          // The roster size is identical on host and guest so both clients build matching team counts.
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
            this.pendingAIBotSpawns = this.networkMode
              ? [...(this.aiBots[this.playerTeam] || [])]
              : [ ...(this.aiBots[0] || []), ...(this.aiBots[1] || []) ];
            this.pendingAIBotSpawnTimer = 0;
            // Both teams' rosters are transferred to the Guest. Mark every bot
            // pending even though each device queues only its own team's spawns.
            for (const team of [0, 1]) {
              for (const bot of this.aiBots[team] || []) bot.initialPending = true;
            }
          }
        } else {
          this.friendlyBotsTotal = 7;
          this.friendlyBotsLost = 0;
          const friendlyPool = this.aiTeamPools[this.playerTeam];
          this.spawnGround(friendlyPool, 7, this.pl, this.playerTeam, true);
        }
      }
    }
    this.ay = this.pl.hd; this.cpn = 0; this.zoom = false; this.full = false;
    this.manualTurretHoldYaw = this.pl.v.tu.rotation.y;
    this.manualGunHoldPitch = this.pl.gpit;
    this.spawnT = 6; this.flash = null; this.flashT = 0; this.over = false; this.deadT = 0; this.result = null; this.endReason = '';
    this.kc = null; this.planeDeathT = null; this.killer = null; this.killR = null; document.body.classList.remove('killcam'); $('kcam').style.display = 'none';
    this.repairing = false; this.repT = 0; this.ext = 0; this.resT = 0; this.prevP = new THREE.Vector3(this.pl.x, this.pl.y, this.pl.z); this.plVel = new THREE.Vector3();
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
      x: sx, z: sz, hd, player: true, camo: o.camo, loadout: o.loadout, team: this.playerTeam
    });
    player.networkId = 'player-' + this.networkRole;
    player.onDebris = (debris) => this.fx.addDebris(debris);
    if (V.plane) {
      if (airSpawn === 'ground' && rw) {
        player.landed = true;
        player.gearDown = true;
        player.thr = 0;
        player.spd = 0;
        player.y = hf(sx, sz);
        player.vel.set(0, 0, 0);
      } else {
        player.landed = false;
        player.gearDown = true;
        player.thr = .8;
        player.y = hf(sx, sz) + (airSpawn === 'bomber' ? 760 : 300);
      }
      player.q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), hd);
      player.hd = hd;
      player.place();
    }

    const otherUnits = this.units.filter((unit) => unit !== oldPlayer);
    if (oldPlayer.g) this.scene.remove(oldPlayer.g);
    this.pl = player;
    this.manualTurretHoldYaw = player.v.tu.rotation.y;
    this.manualGunHoldPitch = player.gpit;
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
    this.protT = 5;
    this.awaitingSpawn = false;
    this.deploySelectionOpen = false;
    this.over = false;
    this.kc = null;
    this.planeDeathT = null;
    this.killer = null;
    this.killR = null;
    this.repairing = false;
    this.repT = 0;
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
    if (this.shells) for (const s of this.shells) this.scene.remove(s.m);
    this.fx.clear();
    for (const o of this.obs) if (o.k === 'tree' && o.hp === 0) { o.hp = 1; o.fl = null; const by = hf(o.x, o.z); o.ms.forEach((m, i) => { m.position.set(o.x, by + [.8, 3.3][i], o.z); m.quaternion.identity(); }); }
  }
  startKillcam() {
    const p = this.pl, k = this.killer;
    this.repairing = false;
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
    setView(v, 'xray'); paintDamage(v, R ? R.hits : new Set());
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
    const K0 = this.kc, R = K0.R, L = K0.lines; if (!L || !R) return;
    while (L.children.length) L.remove(L.children[0]);
    const t = K0.real, e = R.entry || new THREE.Vector3(), dL = R.dirL || new THREE.Vector3(0, 0, 1), st = e.clone().addScaledVector(dL, -6);
    addLine(L, st, st.clone().lerp(e, Math.min(1, t / .6)), 0xfde047, 1);
    if (t > .6) {
      const k = Math.min(1, (t - .6) / 1.2), at = R.at || e;
      if (R.kind === 'pen') for (const pt of R.paths) addLine(L, pt.a, pt.a.clone().lerp(pt.b, k), pt.main ? 0xff3b1a : 0xffa53a, pt.main ? 1 : .85);
      if (R.kind === 'ricochet' && R.refl) addLine(L, at, at.clone().addScaledVector(R.refl, 7 * k), 0xfde047, 1);
      const blink = (t * 5 | 0) % 2; this.pl.v.modules.forEach((m) => { if (R.hits.has(m.id)) m.mat.emissiveIntensity = blink ? 1.3 : .6; });
    }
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
        if (c.own === direction) { const sl = this.test ? 0 : Math.round(400 + VEH[this.pl.name].br * 120), rp = this.test ? 0 : 250; this.earnSL += sl; this.earnRP += rp; this.feed('⚑ Point ' + c.id + ' (' + c.name + ') captured' + (sl ? ' (+' + sl + ' SL, +' + rp + ' RP)' : ''), '#86efac'); this.say('POINT ' + c.id + ' CAPTURED', 2, true); sUi('cap'); }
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

  // Enter scope along the current barrel. Mouse input sets a manual turret
  // target; the turret itself slews toward it at a limited mechanical speed.
  setZoom(enabled) {
    const next = !!enabled;
    const p = this.pl;
    if (next && !this.zoom && p && p.alive && !p.air && p.v && p.v.muzzle) {
      p.g.updateMatrixWorld(true);
      const muzzle = this.K && this.K[' '] && p.v.mgMuzzle ? p.v.mgMuzzle : p.v.muzzle;
      const q = muzzle.getWorldQuaternion(new THREE.Quaternion());
      const bore = new THREE.Vector3(0, 0, 1).applyQuaternion(q).normalize();
      this.ay = Math.atan2(bore.x, bore.z);
      const gunMin = p.spec.gun.dep[0] * Math.PI / 180;
      const gunMax = p.spec.gun.dep[1] * Math.PI / 180;
      this.cpn = clamp(Math.atan2(bore.y, Math.hypot(bore.x, bore.z)), gunMin, gunMax);
      this.aimHullHeading = p.hd;
      this.manualTurretYawTarget = p.v.tu.rotation.y;
      this.manualGunPitchTarget = p.gpit;
      this.manualTurretHoldYaw = p.v.tu.rotation.y;
      this.manualGunHoldPitch = p.gpit;
      this.manualTurretYawVelocity = 0;
      this.manualGunPitchVelocity = 0;
    }
    if (!next && this.zoom && p && !p.air && p.v && p.v.tu && p.v.gp) {
      this.manualTurretHoldYaw = p.v.tu.rotation.y;
      this.manualGunHoldPitch = p.gpit;
    }
    this.zoom = next;
    if (!next) {
      this.aimHullHeading = null;
      this.manualTurretYawTarget = null;
      this.manualGunPitchTarget = null;
      this.manualTurretYawVelocity = 0;
      this.manualGunPitchVelocity = 0;
    }
    this.lastPointerPosition = null;
  }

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
      if (k === 'shift' || k === 'z') this.setZoom(!this.zoom);
      if (k === 'f') {
        if (this.pl.air && !airService(this.pl)) this.say('Return to your own airfield and land to repair');
        else if (!this.repairing) { if (this.pl.needsRepair() && this.pl.alive) { this.repairing = true; this.repT = 0; this.fHold = null; } else this.say('Nothing to repair'); }
        else this.fHold = performance.now();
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
      if (k === 'f') this.fHold = null;
      if (e.code && e.code.startsWith('Control')) this.K.ctrl = false;
    }, true);
    addEventListener('blur', () => {
      this.K = Object.create(null);
      this.mouse.l = 0;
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
      if (e.button === 2) this.setZoom(!this.zoom);
      if (e.button === 1) this.K.ctrl = true;
      if (document.pointerLockElement !== cvs) requestLock();
    });
    addEventListener('pointerup', (e) => {
      if (e.button === 0) this.mouse.l = 0;
      if (e.button === 1) this.K.ctrl = false;
    });
    cvs.addEventListener('pointermove', (e) => {
      if (!this.active || this.deploySelectionOpen || this.awaitingSpawn) return;
      if (this.kc && this.kc.cp) {
        if (document.pointerLockElement === cvs || e.buttons) {
          const K0 = this.kc;
          K0.yaw -= (e.movementX || 0) * .005;
          K0.pit = clamp(K0.pit + (e.movementY || 0) * .004, .08, 1.45);
        }
        return;
      }
      let dx = e.movementX || 0, dy = e.movementY || 0;
      if (document.pointerLockElement !== cvs) {
        const previous = this.lastPointerPosition;
        this.lastPointerPosition = { x: e.clientX, y: e.clientY };
        if (!previous) return;
        dx = e.clientX - previous.x;
        dy = e.clientY - previous.y;
      } else {
        this.lastPointerPosition = null;
      }
      const scale = this.zoom ? .0009 : .0028;
      const yawDelta = -dx * scale;
      const pitchDelta = -dy * scale;
      this.ay = wrapA(this.ay + yawDelta);
      const p = this.pl;
      const plane = p && p.air === 'plane';
      const aimPitchMin = this.zoom && p && !p.air
        ? p.spec.gun.dep[0] * Math.PI / 180
        : plane ? -1.4 : -.45;
      const aimPitchMax = this.zoom && p && !p.air
        ? p.spec.gun.dep[1] * Math.PI / 180
        : plane ? 1.4 : .75;
      this.cpn = clamp(this.cpn + pitchDelta, aimPitchMin, aimPitchMax);

      // Store the player's requested angles. The frame loop moves the turret
      // toward these angles with traverse/elevation speed and acceleration limits.
      if (this.zoom && p && p.alive && !p.air && p.v && p.v.tu && p.v.gp) {
        const G = p.spec.gun;
        const currentYawTarget = Number.isFinite(this.manualTurretYawTarget)
          ? this.manualTurretYawTarget : p.v.tu.rotation.y;
        const currentPitchTarget = Number.isFinite(this.manualGunPitchTarget)
          ? this.manualGunPitchTarget : p.gpit;
        this.manualTurretYawTarget = wrapA(currentYawTarget + yawDelta);
        const minPitch = Math.max(G.dep[0] * Math.PI / 180, p.minPitch(this.manualTurretYawTarget));
        const maxPitch = G.dep[1] * Math.PI / 180;
        this.manualGunPitchTarget = clamp(currentPitchTarget + pitchDelta, minPitch, maxPitch);
      }
    });
    addEventListener('wheel', (e) => {
      if (!this.active) return;
      if (this.kc && this.kc.cp) { this.kc.dist = clamp(this.kc.dist * (1 + e.deltaY * .001), 4, 40); return; }
      if (this.pl && !this.pl.air) this.setZoom(e.deltaY < 0);
    }, { passive: true });
    document.addEventListener('pointerlockchange', () => {
      this.lastPointerPosition = null;
      if (this.active && !document.pointerLockElement && !this.over && !this.deploySelectionOpen && !this.awaitingSpawn && this.onPause) this.onPause();
    });
  }
  extinguish() {
    const p = this.pl; if (!(p.fire > 0) || this.ext > 0) return;
    if (p.extg <= 0) { this.say('No extinguishers left'); return; }
    p.extg--; this.ext = 2.5; this.say('Extinguishing…', 2);
  }

  // ───────────── messages ─────────────
  say(t, d = 1.6, big) { const m = $('bmsg'); m.textContent = t; m.className = big ? 'big' : ''; this.msgT = d; }
  feed(t, col = '#fff') { this.log.unshift({ t, col, time: 6 }); this.log.length = Math.min(6, this.log.length); }

  // ───────────── world helpers ─────────────
  knock(o, fx, fz) { const l = Math.hypot(o.x - fx, o.z - fz) || 1; o.hp = 0; o.fl = { a: 0, dx: (o.x - fx) / l, dz: (o.z - fz) / l }; }
  fallTrees(dt) {
    const ax = new THREE.Vector3();
    for (const o of this.obs) if (o.fl && o.fl.a < 1.45) {
      o.fl.a = Math.min(1.45, o.fl.a + dt * 2.5); const a = o.fl.a, by = hf(o.x, o.z); ax.set(o.fl.dz, 0, -o.fl.dx);
      o.ms.forEach((m, i) => { const y0 = [.8, 3.3][i]; m.position.set(o.x + o.fl.dx * Math.sin(a) * y0, by + Math.cos(a) * y0, o.z + o.fl.dz * Math.sin(a) * y0); m.quaternion.setFromAxisAngle(ax, a); });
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
    const list = []; for (const u of this.units) if (u !== skip) list.push(...u.v.armor);
    for (const ob of this.obs) if (ob.hp > 0 && Math.hypot(ob.x - o.x, ob.z - o.z) < hit + 5) list.push(...ob.ms);
    const h = this.RC.intersectObjects(list, false)[0];
    return h ? { p: h.point, d: h.distance, obj: h.object, hit: true } : { p: o.clone().addScaledVector(d, hit), d: hit, hit: hit < max };
  }



  // Predict where the player's current round will actually land,
  // using the same gravity, vehicle checks and terrain tests as stepShells.
  predictPlayerImpact(useMG = false) {
    const p = this.pl;
    if (!p || !p.alive || p.air === 'plane' || !p.v || !p.v.muzzle) return null;
    const ammo = useMG && p.mg ? p.mg : (p.curAmmo ? p.curAmmo() : p.ammo[p.loaded]);
    const muzzleObject = useMG && p.v.mgMuzzle ? p.v.mgMuzzle : p.v.muzzle;
    const T = ammo && SHELL[ammo.t];
    if (!T || !(T.v > 1)) return null;

    p.g.updateMatrixWorld(true);
    const pos = muzzleObject.getWorldPosition(new THREE.Vector3());
    const muzzleQ = muzzleObject.getWorldQuaternion(new THREE.Quaternion());
    const bore = new THREE.Vector3(0, 0, 1).applyQuaternion(muzzleQ).normalize();
    const vel = bore.multiplyScalar(T.v);
    const gravity = T.guided ? 0 : T.rocket ? 9.81 * .3 : 9.81;
    const maxTime = T.guided ? 9 : 4.5;
    const enemies = this.units.filter((u) => u !== p && u.alive
      && (u.team || 0) !== (p.team || 0));

    let elapsed = 0;
    while (elapsed < maxTime) {
      const h = Math.min(2.5 / Math.max(1, vel.length()), maxTime - elapsed);
      if (!T.guided) vel.y -= gravity * h;

      const from = pos.clone();
      const step = vel.clone().multiplyScalar(h);
      const len = step.length();
      if (len < 1e-6) break;
      const dir = step.clone().normalize();
      const to = from.clone().add(step);

      // Match the live projectile's first vehicle hit.
      let best = null;
      for (const u of enemies) {
        const centre = new THREE.Vector3(u.x, u.y + 1.2, u.z);
        const radius = u.air ? 11 : u.spec.m.L * .75 + 1;
        const along = clamp(centre.clone().sub(from).dot(dir), 0, len);
        if (from.clone().addScaledVector(dir, along).distanceTo(centre) > radius) continue;
        const hit = traceArmor(u, from, dir, len);
        if (hit && (!best || hit.distance < best.distance)) best = hit;
      }
      if (best) return best.point.clone();

      // Refine the terrain contact to keep the marker on the ground surface.
      if (to.y < hf(to.x, to.z)) {
        let low = 0, high = 1;
        for (let i = 0; i < 12; i++) {
          const mid = (low + high) * .5;
          const sample = from.clone().lerp(to, mid);
          if (sample.y < hf(sample.x, sample.z)) high = mid;
          else low = mid;
        }
        const impact = from.clone().lerp(to, high);
        impact.y = hf(impact.x, impact.z);
        return impact;
      }

      // Match obstacle checks; large rounds are slowed by trees, small rounds stop.
      const obstacle = this.obs.find((o) => {
        if (o.hp <= 0) return false;
        const dx = to.x - from.x, dz = to.z - from.z;
        const lenSq = dx * dx + dz * dz || 1;
        const along = clamp(((o.x - from.x) * dx + (o.z - from.z) * dz) / lenSq, 0, 1);
        const px = from.x + dx * along, pz = from.z + dz * along;
        const py = from.y + (to.y - from.y) * along;
        return Math.hypot(o.x - px, o.z - pz) < o.r
          && py < hf(o.x, o.z) + (o.h || (o.k === 'tree' ? 5 : 2.2));
      });
      if (obstacle) {
        const dx = to.x - from.x, dz = to.z - from.z;
        const lenSq = dx * dx + dz * dz || 1;
        const along = clamp(((obstacle.x - from.x) * dx + (obstacle.z - from.z) * dz) / lenSq, 0, 1);
        const px = from.x + dx * along, pz = from.z + dz * along;
        const py = from.y + (to.y - from.y) * along;
        if (obstacle.k !== 'tree' || T.small) return new THREE.Vector3(px, py, pz);
        vel.multiplyScalar(.85);
      }

      pos.copy(to);
      elapsed += h;
    }
    return pos;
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
    const bots = this.aiBots[team] || [];
    const groundBots = bots.filter((bot) => bot.lineup.length && !VEH[bot.lineup[0]].plane);
    const airBots = bots.filter((bot) => bot.lineup.length && !!VEH[bot.lineup[0]].plane);
    const base = team === 0 ? this.friendlySpawnPoint : this.enemySpawnPoint;
    this.spawnGround(this.aiTeamPools[team], groundBots.length, base, team, true, groundBots);
    this.spawnAir(this.aiTeamAirPools[team], airBots.length, team, true, airBots);
  }
  spawnAIBotVehicle(bot) {
    if (!bot || bot.active || bot.eliminated || bot.nextIndex >= bot.lineup.length) return 0;
    const name = bot.lineup[bot.nextIndex];
    if (VEH[name].plane) return this.spawnAir([name], 1, bot.team, true, [bot]);
    const base = bot.team === 0 ? this.friendlySpawnPoint : this.enemySpawnPoint;
    return this.spawnGround([name], 1, base, bot.team, true, [bot]);
  }
  updateAIBotRespawns(dt = 0) {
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
    const controlledTeams = this.networkMode && !this.networkAIControlAll ? [this.playerTeam] : [0, 1];
    for (const team of controlledTeams) {
      for (const bot of (this.aiBots && this.aiBots[team]) || []) {
        if (!bot.initialPending && !bot.active && !bot.eliminated && bot.nextIndex < bot.lineup.length && this.battleTime >= bot.respawnAt) {
          this.spawnAIBotVehicle(bot);
        }
      }
    }
    if (this.networkMode && this.networkAIControl) this.updateNetworkTeamSummary();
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
    if (this.networkMode && !(this.localPlayerOut && (this.networkOpponentOut || this.networkOpponentLeft))) return;
    this.over = true; this.deploySelectionOpen = false; this.awaitingSpawn = false; document.body.classList.remove('deploy-open'); this.result = result; this.endReason = reason || '';
    document.body.classList.remove('killcam'); $('kcam').style.display = 'none'; $('hitcam').style.display = 'none';
    try { document.exitPointerLock(); } catch (_) {}
    if (this.networkMode) this.sendNetworkPacket({ type: 'battle-end', role: this.networkRole, result: this.result, reason: this.endReason });
    this.showOver(true);
  }
  spawnWave() {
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
      const e = new Unit(name, this.scene, { x, z, hd: home.hd, team, camo: 0 });
      e.y = hf(x, z) + (bomber ? 320 : 240);
      e.gearDown = false; e.landed = false;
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
    const targets = this.units.filter((u) => u !== e && u.alive && (u.team || 0) !== (e.team || 0));
    targets.sort((a, b) => Math.hypot(a.x - e.x, a.y - e.y, a.z - e.z) - Math.hypot(b.x - e.x, b.y - e.y, b.z - e.z));
    const targetUnit = targets[0] || null;
    const tp = targetUnit ? new THREE.Vector3(targetUnit.x, targetUnit.y + (targetUnit.air ? 1 : 1.5), targetUnit.z) : null;

    if (!A.returning && home && (e.shp < e.shpMax * .48 || (ammoMax > 0 && ammoLeft < ammoMax * .16)
      || Math.max(Math.abs(e.x), Math.abs(e.z)) > AIR * .84)) A.returning = true;

    if (A.returning && home) {
      e.gearDown = true;
      if (e.v.gear) e.v.gear.forEach((part) => (part.visible = true));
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
    const velocity = targetUnit === this.pl ? this.plVel : (targetUnit.vel || new THREE.Vector3());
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
    const targets = this.units.filter((u) => u !== e && u.alive && (u.team || 0) !== (e.team || 0) && !u.air);
    targets.sort((a, b) => Math.hypot(a.x - e.x, a.z - e.z) - Math.hypot(b.x - e.x, b.z - e.z));
    if (!targets.length) {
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
    const eyeP = new THREE.Vector3(p.x, p.y + (p.spec.m.clr + p.spec.m.H) * .72, p.z);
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

    if (e.needsRepair() && (!e.canDrive() || e.v.modules.some((m) => (m.kind === 'track' || m.kind === 'wheel') && m.hp <= 0))) {
      A.rep += dt;
      if (Math.abs(e.spd) < 1) inp.thr = 0;
      if (A.rep > 14) { e.repairStep(); A.rep = 0; }
    } else A.rep = 0;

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
      const playerDistance = Math.hypot(p.x - e.x, p.z - e.z);
      const leadAmmo = e.curAmmo() || { t: 'MG' };
      tp.addScaledVector(this.plVel, playerDistance / SHELL[leadAmmo.t].v * .8);
    }
    e.aim(tp, dt);
    A.fireDelay -= dt;
    const playerDistance = Math.hypot(p.x - e.x, p.z - e.z);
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
  addShell(s, transmit = true) {
    const T = SHELL[s.a.t];
    const fallbackMat = trMat[s.from.team ? 1 : 0];
    const projectileMat = ammoBulletMats[s.a.t] || fallbackMat;
    if (transmit && this.networkMode && s.from === this.pl) this.sendNetworkPlayerShots([s]);
    if (this.networkMode && s.from && s.from.networkAIId && !s.from.networkPlayer) {
      this.sendNetworkPacket({ type: 'battle-ai-shot', role: this.networkRole, aiId: s.from.networkAIId,
        ammo: { t: s.a.t, n: String(s.a.n || s.a.t).slice(0, 60), pen: clamp(Number(s.a.pen) || 0, 0, 5000) },
        pos: s.pos.toArray(), dir: s.dir.toArray(), speed: Number(s.v) || T.v, flak: !!s.flak });
    }
    const m = new THREE.Mesh(T.guided || T.rocket ? misGeo : geoT, projectileMat);
    if (T.small) {
      // The Impala Mk I's in-game 7.62 mm MG round is deliberately easier to see than its fine tracer streak.
      const impalaGunRound = s.a.t === 'MG' && s.from && s.from.name === 'Impala Mk I';
      const size = impalaGunRound ? .9 : .6;
      m.scale.set(size, size, impalaGunRound ? .88 : .7);
    }
    m.position.copy(s.pos); this.scene.add(m);
    this.shells.push({ ...s, m, vel: s.dir.clone().multiplyScalar(s.v), life: T.guided ? 9 : s.flak ? 3.5 : 4.5, dist: 0 });
    if (!T.small) { this.fx.burst(s.pos, 0xffc34d, 6, 5, .25); this.fx.puff(s.pos, 0xd8d2c4, 2, 1.2, 1); }
    sGun(
      T.guided ? 'missile' : T.rocket ? 'rocket' : s.a.t === 'MG' ? 'mg' : T.small ? 'ac' : 'gun',
      this.dl(s.pos),
      s.from === this.pl,
      {
        vehicle: s.from && s.from.name,
        weapon: s.a.t === 'MG' && s.from && s.from.mg ? s.from.mg.name : s.from && s.from.spec && s.from.spec.gun && s.from.spec.gun.name || s.a.n,
        ammo: s.a.t,
        power: s.from && s.from.spec && s.from.spec.mass ? Math.sqrt(s.from.spec.mass / 20) : 1
      }
    );
  }
  // distance from the listener (camera) for sound falloff
  dl(p) { return this.cam.position.distanceTo(p); }
  stepShells(dt) {
    for (const s of this.shells) {
      const T = SHELL[s.a.t];
      const n = Math.max(1, Math.ceil(s.vel.length() * dt / 3)), h = dt / n;
      for (let i = 0; i < n && s.life > 0; i++) {
        if (T.guided) {
          // Only explicitly assigned AI targets may steer a guided round.
          // Player-fired rounds keep the direction they left the barrel with.
          const tg = s.target ? new THREE.Vector3(s.target.x, s.target.y + 1.3, s.target.z) : null;
          if (tg) s.vel.lerp(tg.sub(s.m.position).setLength(T.v), Math.min(1, 2.5 * h));
          if (Math.random() < .3) this.fx.puff(s.m.position, 0xcfcfcf, 1.5, .8, .3);
        } else s.vel.y -= 9.81 * h * (T.rocket ? .3 : 1);
        const from = s.m.position.clone(), step = s.vel.clone().multiplyScalar(h), len = step.length(), dir = step.clone().normalize();
        let best = null;
        if (!s.networkVisualOnly) {
          for (const u of this.units) {
            const networkAIFire = !!(s.from && s.from.networkAIId);
            if (u === s.from || (u.networkPlayer && s.from !== this.pl && !networkAIFire) || (u.team || 0) === ((s.from && s.from.team) || 0)) continue;
            const c = new THREE.Vector3(u.x, u.y + 1.2, u.z), rad = u.air ? 11 : u.spec.m.L * .75 + 1;
            const t = clamp(c.clone().sub(from).dot(dir), 0, len); if (from.clone().addScaledVector(dir, t).distanceTo(c) > rad) continue;
            const hh = traceArmor(u, from, dir, len); if (hh && (!best || hh.distance < best.h.distance)) best = { u, h: hh };
          }
        }
        const to = from.clone().add(step);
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
        const ob = this.obs.find((o) => {
          if (o.hp <= 0) return false;
          // Test the full projectile step, not only its end point, so narrow tree trunks are not skipped.
          const dx = to.x - from.x, dz = to.z - from.z;
          const lenSq = dx * dx + dz * dz || 1;
          const along = clamp(((o.x - from.x) * dx + (o.z - from.z) * dz) / lenSq, 0, 1);
          const px = from.x + dx * along, pz = from.z + dz * along, py = from.y + (to.y - from.y) * along;
          return Math.hypot(o.x - px, o.z - pz) < o.r && py < hf(o.x, o.z) + (o.h || (o.k === 'tree' ? 5 : 2.2));
        });
        if (ob) {
          if (ob.k === 'tree') {
            // All game projectiles can set off the simple tree-fall effect.
            this.knock(ob, from.x, from.z);
            if (T.small) { s.life = 0; break; }
            s.vel.multiplyScalar(.85);
          } else { this.groundHit(s, to); s.life = 0; break; }
        }
        s.m.position.copy(to); s.dist += len;
      }
      s.life -= dt;
      s.m.lookAt(s.m.position.clone().add(s.vel));
      if (s.life <= 0) this.scene.remove(s.m);
    }
    this.shells = this.shells.filter((s) => s.life > 0);
  }
  groundHit(s, p) {
    const T = SHELL[s.a.t];
    sGround(this.dl(p), !!T.splash && !T.small, { ammo: s.a.t, source: s.from && s.from.name });
    this.fx.burst(p, 0x6b5a3a, T.splash ? 16 : 6, T.splash ? 9 : 5, .8);
    if (T.splash && !T.small) { this.fx.puff(p, 0x4a4036, 4, 1.6, 2); this.fx.burst(p, 0xff9a2a, 10, 8, .35); }
    if (T.splash) for (const u of this.units) if (u !== s.from && (!u.networkPlayer || s.from === this.pl || (this.networkMode && s.from && s.from.networkAIId)) && (u.team || 0) !== ((s.from && s.from.team) || 0) && Math.hypot(u.x - p.x, u.z - p.z) < T.splash + u.spec.m.L * .5 && Math.abs(u.y - p.y) < 6) {
      if (u === this.pl && this.protT > 0) continue;
      if (u.networkPlayer && (s.from === this.pl || (this.networkMode && s.from && s.from.networkAIId && !s.from.networkPlayer))) {
        if (Number(u.networkSpawnShield) > 0) {
          this.fx.burst(new THREE.Vector3(u.x, u.y + 1.5, u.z), 0x9be7ff, 8, 4, .3);
          this.say('OPPONENT SPAWN SHIELD ACTIVE', 1.0);
          continue;
        }
        const wasAlive = u.alive, R = blast(u, p, s.a);
        if (R) {
          if (u.networkAI) this.sendNetworkAIDamage(u, R);
          else this.sendNetworkPlayerDamage(u, s.a, R);
          this.report(s, u, R, wasAlive);
        }
        continue;
      }
      const wasAlive = u.alive, R = blast(u, p, s.a);
      if (R) { if (u.networkAI) this.sendNetworkAIDamage(u, R); this.report(s, u, R, wasAlive); }
    }
  }
  impact(s, u, h, dir) {
    const networkTarget = u.networkPlayer && (s.from === this.pl || (this.networkMode && s.from && s.from.networkAIId && !s.from.networkPlayer));
    if (networkTarget && Number(u.networkSpawnShield) > 0) {
      this.fx.burst(h.point, 0x9be7ff, 8, 5, .3);
      this.say('OPPONENT SPAWN SHIELD ACTIVE', 1.0);
      return;
    }
    const wasAlive = u.alive, R = resolveHit(u, h, dir, s.a, s.dist);
    const T = SHELL[s.a.t];
    sHit(R.kind, this.dl(h.point), !T.small, u === this.pl, { ammo: s.a.t, source: s.from && s.from.name, weapon: s.a.n });
    if (u.air && u.alive) {
      u.shp -= T.dmg * (T.splash ? 1.6 : 1) * (R.kind === 'pen' ? 1 : .7);
      if (u.shp < u.shpMax * .45 && !u.fire && Math.random() < .25) { u.fire = 12; R.events.push('FIRE'); }
      if (u.shp <= 0) u.kill(u.air === 'plane' ? 'Airframe destroyed' : 'Helicopter destroyed', R);
    }
    if (networkTarget) this.sendNetworkPlayerDamage(u, s.a, R);
    if (u.networkAI) this.sendNetworkAIDamage(u, R);
    this.fx.burst(h.point, R.kind === 'ricochet' ? 0xfff2a0 : R.kind === 'pen' ? 0xffa030 : 0xcfcfcf, R.kind === 'pen' ? 12 : 7, 7, .45);
    if (T.splash && !T.small) this.fx.puff(h.point, 0x3a342e, 3, 1.4, 1.5);
    if (R.kind === 'ricochet' && R.refl) { const rd = R.refl.clone().transformDirection(u.g.matrixWorld); this.fx.burst(h.point.clone().addScaledVector(rd, 1.5), 0xfde047, 3, 3, .3); }
    this.report(s, u, R, wasAlive);
  }
  report(s, u, R, wasAlive) {
    const mine = s.from === this.pl, onMe = u === this.pl;
    const ev = [...new Set(R.events)].filter((x) => !/damaged$/.test(x) || R.events.length < 4).slice(0, 4).join(', ');
    const txt = R.kind === 'ricochet' ? 'Ricochet' : R.kind === 'nopen' ? 'Non-penetration' : R.kind === 'blast' ? 'Near miss' : R.kind === 'part' ? 'Hit' : 'Penetration';
    if (mine && !this.networkMode && !u.team) return;
    if (mine) {
      // Machine guns and autocannons fire many rounds, so non-penetrating hits are shown too, but at most every ~1.2 s
      // (penetrations and kills always replace what is on screen).
      const small = SHELL[s.a.t].small, now = performance.now(), quiet = !this.hcLast || now - this.hcLast > 1200;
      const same = this.hc.rep && this.hc.u === u && this.hc.t < this.hc.end - .5;
      const blastDamage = R.kind === 'blast' && R.hits && R.hits.size > 0;
      const showDamageXray = R.kind !== 'blast' || blastDamage;
      if (showDamageXray && (blastDamage || !small || R.kind === 'pen' || R.killed || quiet || same)) {
        const label = blastDamage
          ? 'Blast damage · ' + R.hits.size + ' parts'
          : small ? 'Burst on ' + (R.zone || 'target') : txt + (ev ? ': ' + ev : '');
        this.showHitcam(u, R, label, false, small && !blastDamage);
        this.hcLast = now;
      }
      if (wasAlive && !u.alive) { this.kills++; const sl = Math.round(900 + VEH[u.name].br * 260), rp = Math.round(500 + VEH[u.name].br * 160); this.earnSL += sl; this.earnRP += rp; this.feed('✖ ' + u.name + ' destroyed (+' + sl + ' SL, +' + rp + ' RP)', '#fca5a5'); this.say('TARGET DESTROYED', 2, true); sUi('kill'); this.fx.burst(new THREE.Vector3(u.x, u.y + 1.5, u.z), 0xff7a1a, 30, 12, 1); }
      else if (R.kind !== 'blast' && (!small || R.kind === 'pen' || quiet || this.msgT <= 0)) this.say(txt + (ev ? ' – ' + ev : ''), 1.8);
    } else if (onMe) {
      this.flash = R.hits; this.flashT = 2.2;
      if (R.kind !== 'blast' || R.hits.size) this.feed((R.kind === 'pen' ? '⚠ You were penetrated' : R.kind === 'ricochet' ? 'Enemy shell ricocheted' : R.kind === 'nopen' ? 'Armor held' : 'You were hit') + (ev ? ': ' + ev : '') + ' (' + (R.zone || '') + ')', R.kind === 'pen' ? '#fca5a5' : '#e5e7eb');
      if (wasAlive && !u.alive) { this.killer = s.from; this.killR = R; this.killTxt = txt + (ev ? ': ' + ev : ''); }
    }
  }

  // ───────────── hit camera: a 3D X-ray replica of what your shell did ─────────────
  // stack = add this hit to the replica already on screen (machine guns / autocannons: every round shows).
  showHitcam(u, R, label, still, stack) {
    const H = this.hc;
    R.frags = R.kind === 'nopen' && R.refl ? Array.from({ length: 7 }, () => R.refl.clone().add(new THREE.Vector3(Math.random() - .5, Math.random() - .5, Math.random() - .5).multiplyScalar(1.1)).normalize()) : null;
    if (stack && H.rep && H.u === u && H.t < H.end - .5 && !H.still) {
      H.list.push({ R, t0: H.t }); if (H.list.length > 40) H.list.shift();
      H.rep.modules.forEach((m, i) => { const src = u.v.modules[i]; if (src) m.hp = src.hp; });
      for (const id of R.hits) H.hits.add(id); paintDamage(H.rep, H.hits);
      H.end = H.t + 4;
      const n = H.list.length, pens = H.list.filter((x) => x.R.kind === 'pen').length;
      $('hctxt').textContent = label + ' · ' + n + ' hits' + (pens ? ' (' + pens + ' pen.)' : '');
      $('hctxt').style.color = pens || R.killed ? '#ff8a5a' : '#cbd5e1';
      return;
    }
    H.still = !!still;
    if (H.rep) H.scene.remove(H.rep.root);
    const rep = buildVehicle(u.name, 0);
    rep.modules.forEach((m, i) => { const src = u.v.modules[i]; if (src) m.hp = src.hp; });
    rep.wheels.forEach((w, i) => { if (u.v.wheels[i]) w.g.visible = u.v.wheels[i].g.visible; });
    rep.tracks.forEach((t, i) => { if (u.v.tracks[i]) t.mesh.visible = u.v.tracks[i].mesh.visible; });
    if (rep.tu && u.v.tu) rep.tu.rotation.y = u.v.tu.rotation.y; if (rep.gp && u.v.gp) rep.gp.rotation.x = u.v.gp.rotation.x;
    H.hits = new Set(R.hits);
    setView(rep, 'xray'); paintDamage(rep, H.hits);
    rep.lines = new THREE.Group(); rep.root.add(rep.lines);
    H.scene.add(rep.root); H.rep = rep; H.u = u; H.list = [{ R, t0: 0 }]; H.t = 0; H.end = 4.5;
    const e = R.entry || new THREE.Vector3(0, 1, 0), dL = R.dirL || new THREE.Vector3(0, 0, -1);
    const focus = R.focus || e;
    const side = new THREE.Vector3().crossVectors(dL, new THREE.Vector3(0, 1, 0)).normalize(); if (side.lengthSq() < .1) side.set(1, 0, 0);
    H.cam.position.copy(focus).addScaledVector(side, 6.5).addScaledVector(dL, -4).add(new THREE.Vector3(0, 3.2, 0));
    H.look = focus.clone().addScaledVector(dL, 1);
    $('hctxt').textContent = label; $('hcname').textContent = u.name;
    $('hctxt').style.color = R.kind === 'pen' || R.kind === 'blast' || R.killed ? '#ff8a5a' : R.kind === 'ricochet' ? '#fde047' : '#cbd5e1';
    $('hitcam').style.display = 'block';
  }
  stepHitcam(dt) {
    const H = this.hc; if (!H.rep) return; H.t += dt;
    if (H.t > H.end) { $('hitcam').style.display = 'none'; return; }
    const L = H.rep.lines; while (L.children.length) L.remove(L.children[0]);
    const blink = (H.t * 6 | 0) % 2, many = H.list.length > 1;
    for (const { R, t0 } of H.list) {
      const t = H.t - t0, e = R.entry || new THREE.Vector3(), dL = R.dirL || new THREE.Vector3(0, 0, 1);
      const k = Math.min(1, t / (many ? .15 : .4)), st = e.clone().addScaledVector(dL, many ? -3 : -5);
      addLine(L, st, st.clone().lerp(e, k), 0xfde047, many ? .7 : 1);
      if (t < (many ? .15 : .4)) continue;
      const p = Math.min(1, (t - (many ? .15 : .4)) / (many ? .4 : .8)), at = R.at || e;
      if (R.kind === 'pen') for (const pt of R.paths) addLine(L, pt.a, pt.a.clone().lerp(pt.b, p), pt.main ? 0xff3b1a : 0xffa53a, pt.main ? 1 : .85);
      // Explosive splash damage also gets visible internal X-ray traces.
      if (R.kind === 'blast') for (const pt of R.paths) addLine(L, pt.a, pt.a.clone().lerp(pt.b, p), 0xffa53a, .9);
      // how the shell bounced: a ricochet glances off along the reflected path, a non-penetration breaks up into fragments
      if (R.kind === 'ricochet' && R.refl) addLine(L, at, at.clone().addScaledVector(R.refl, (many ? 3 : 7) * p), 0xfde047, 1);
      if (R.kind === 'nopen') { if (R.refl) addLine(L, at, at.clone().addScaledVector(R.refl, 1.6 * p), 0xfde047, .9); if (R.frags && !many) for (const f of R.frags) addLine(L, at, at.clone().addScaledVector(f, 1.1 * p), 0xd1d5db, .8); }
      // impact marker for every round: white = stopped by the armor, red = went through
      const mk = new THREE.Mesh(HC_MK, R.kind === 'pen' || R.kind === 'blast' ? HC_MK_PEN : HC_MK_HIT); mk.renderOrder = 10; mk.position.copy(at); if (R.kind === 'pen') mk.position.copy(e); L.add(mk);
    }
    H.rep.modules.forEach((m) => { if (H.hits.has(m.id)) m.mat.emissiveIntensity = blink ? 1.3 : .6; });
    if (!H.still) H.rep.root.rotation.y = Math.sin(H.t * .4) * .25;
    H.cam.lookAt(H.look);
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
      return {
        ammo: { t: type, n: String(shot.a.n || type).slice(0, 60), pen: clamp(Number(shot.a.pen) || 0, 0, 5000) },
        pos, dir, speed: clamp(Number(shot.v) || SHELL[type].v, 1, 3000)
      };
    }).filter(Boolean);
    if (!encoded.length) return;
    void this.sendNetworkPacket({
      type: 'battle-player-shots', role: this.networkRole,
      spawnId: this.networkSpawnId, shots: encoded
    });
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
    const x = old ? old.x : (this.playerTeam === 0 ? this.enemySpawnPoint.x : this.friendlySpawnPoint.x);
    const z = old ? old.z : (this.playerTeam === 0 ? this.enemySpawnPoint.z : this.friendlySpawnPoint.z);
    const y = old ? old.y : hf(x, z);
    const heading = old ? old.hd : (this.playerTeam === 0 ? -Math.PI / 2 : Math.PI / 2);
    if (old) {
      this.scene.remove(old.g);
      this.units = this.units.filter((unit) => unit !== old);
    }
    const opponentRole = this.networkRole === 'host' ? 'guest' : 'host';
    const unit = new Unit(name, this.scene, { x, z, hd: heading, team: 1 - this.playerTeam, camo: incomingCamo });
    unit.networkPlayer = true;
    unit.networkSpawnId = incomingSpawnId;
    unit.networkCamo = incomingCamo;
    unit.networkSpawnShield = 5;
    unit.networkId = 'player-' + opponentRole;
    unit.displayName = this.networkOpponentName;
    if (unit.air === 'plane') {
      unit.y = Math.max(y, hf(x, z) + 240);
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
    if (packet.type === 'battle-player-shots') { if (packet.role !== this.networkRole) this.receiveNetworkPlayerShots(packet); return; }
    if (packet.type === 'battle-ai-state') { if (packet.role !== this.networkRole) this.receiveNetworkAIState(packet); return; }
    if (packet.type === 'battle-ai-damage') { if (packet.role !== this.networkRole) this.receiveNetworkAIDamage(packet); return; }
    if (packet.type === 'battle-ai-shot') { if (packet.role !== this.networkRole) this.receiveNetworkAIShot(packet); return; }
    if (packet.type === 'battle-player-out' || packet.type === 'battle-player-left') {
      if (packet.role === this.networkRole) return;
      if (packet.type === 'battle-player-out') this.networkOpponentOut = true;
      else this.networkOpponentLeft = true;
      if (this.remotePlayer) {
        this.remotePlayer.alive = false; this.remotePlayer.sAlive = false;
        this.remotePlayer.g.visible = false; this.remotePlayer.networkTarget = null;
      }
      if (packet.type === 'battle-player-left') this.promoteNetworkAI();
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
      this.result = String(packet.result || 'BATTLE COMPLETE').slice(0, 40);
      this.endReason = String(packet.reason || 'The multiplayer battle is complete.').slice(0, 100);
      this.showOver(true);
    }
  }
  sendLocalNetworkState(dt) {
    if (!this.networkMode || !this.pl || this.over || this.awaitingSpawn) return;
    this.networkStateTimer -= dt;
    if (this.networkStateTimer > 0) return;
    this.networkStateTimer = 0.11;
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
      playerVehiclesRemaining: Math.max(0, Math.floor(this.playerVehiclesRemaining || 0)),
      spawnShield: Math.max(0, this.protT || 0), airHealth: Number.isFinite(p.shp) ? p.shp : null, quaternion,
      modules: p.v && Array.isArray(p.v.modules) ? p.v.modules.map((module) => [module.id, module.hp]) : []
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
      const desired = clamp(hp, 0, module.max);
      if (desired < module.hp) unit.damageModule(module, module.hp - desired);
      else module.hp = desired;
    }
  }
  receiveNetworkAIState(packet) {
    if (!this.networkMode || this.networkAIControlAll || !packet || !['host', 'guest'].includes(packet.role) || packet.role === this.networkRole || !Array.isArray(packet.bots)) return;
    const senderTeam = packet.role === 'host' ? 0 : 1;
    const sequence = Number(packet.sequence) || 0;
    this.networkAISequences = this.networkAISequences || { host: 0, guest: 0 };
    if (sequence && sequence <= (this.networkAISequences[packet.role] || 0)) return;
    if (sequence) this.networkAISequences[packet.role] = sequence;
    this.networkAIReceivedAt = performance.now();
    this.networkAIReceivedCount = packet.bots.length;

    if (packet.seedRosters && this.networkRole === 'guest' && packet.role === 'host') {
      this.networkAIRosterReceived = true;
    }
    if (packet.summary && typeof packet.summary === 'object') {
      this.networkTeamSummary = this.networkTeamSummary || {};
      const summaryTeams = packet.seedRosters ? [0, 1] : [senderTeam];
      for (const team of summaryTeams) {
        if (packet.summary[team]) this.networkTeamSummary[team] = packet.summary[team];
      }
    }
    if (packet.teamNations && typeof packet.teamNations === 'object') {
      this.networkTeamNations = this.networkTeamNations || { 0: new Set(), 1: new Set() };
      const nationTeams = packet.seedRosters ? [0, 1] : [senderTeam];
      for (const team of nationTeams) {
        if (Array.isArray(packet.teamNations[team])) {
          this.networkTeamNations[team] = new Set(packet.teamNations[team]);
        }
      }
      this.teamNations = this.networkTeamNations;
    }

    // Each sender is authoritative only for their own team's active AI models.
    const seen = new Set();
    for (const state of packet.bots.slice(0, 40)) {
      if (!state || typeof state.id !== 'string' || !VEH[state.name] ||
        ![state.x, state.y, state.z, state.heading].every(Number.isFinite) ||
        (state.team === 1 ? 1 : 0) !== senderTeam) continue;
      seen.add(state.id);
      const targetTeam = senderTeam;
      const targetCamo = Math.max(0, Math.floor(Number(state.camo) || 0));
      let unit = this.networkAIMirrors.get(state.id);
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
      unit.alive = state.alive !== false;
      unit.sAlive = unit.alive;
      unit.exploded = !!state.exploded;
      unit.g.visible = !unit.exploded;
      unit.networkTarget = state;
    }
    for (const [id, unit] of this.networkAIMirrors) {
      if (unit.team !== senderTeam || seen.has(id)) continue;
      this.scene.remove(unit.g);
      this.units = this.units.filter((item) => item !== unit);
      this.networkAIMirrors.delete(id);
    }

    if (Array.isArray(packet.rosters)) {
      const rosterTeams = packet.seedRosters && this.networkRole === 'guest' && packet.role === 'host'
        ? [0, 1] : [senderTeam];
      for (const team of rosterTeams) {
        const next = [];
        for (const raw of packet.rosters.slice(0, 32)) {
          if (!raw || typeof raw.id !== 'string' || (raw.team === 1 ? 1 : 0) !== team) continue;
          const lineup = Array.isArray(raw.lineup)
            ? raw.lineup.filter((name) => typeof name === 'string' && !!VEH[name]).slice(0, 10) : [];
          if (!lineup.length) continue;
          const id = raw.id.slice(0, 40);
          const activeId = String(raw.activeId || '');
          const active = activeId ? this.networkAIMirrors.get(activeId) : null;
          const current = (this.aiBots && this.aiBots[team] || []).find((bot) => bot.id === id);
          const bot = {
            id, team,
            index: Math.max(0, Math.floor(Number(raw.index) || 0)),
            lineup,
            nextIndex: clamp(Math.floor(Number(raw.nextIndex) || 0), 0, lineup.length),
            active: active && active.alive ? active : null,
            respawnAt: Math.max(0, Number(raw.respawnAt) || 0),
            eliminated: !!raw.eliminated,
            initialPending: !!raw.initialPending,
            spawnSerial: Math.max(0, Math.floor(Number(raw.spawnSerial) || 0))
          };
          next.push(bot);
        }
        this.aiBots = this.aiBots || { 0: [], 1: [] };
        this.aiBots[team] = next;
      }
      if (packet.seedRosters && this.networkRole === 'guest' && packet.role === 'host') {
        this.pendingAIBotSpawns = [...(this.aiBots[this.playerTeam] || [])].filter((bot) => bot.initialPending);
        this.pendingAIBotSpawnTimer = 0;
      }
    }

    // The host remains authoritative for shared match counters and capture tickets.
    if (packet.role === 'host' && this.networkRole === 'guest' && packet.stats && typeof packet.stats === 'object') {
      const stats = packet.stats;
      const value = (key, fallback = 0) => Number.isFinite(Number(stats[key])) ? Number(stats[key]) : fallback;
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
    this.updateNetworkTeamSummary();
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
    if (!this.networkMode || this.networkAIControlAll) return;
    this.networkAIControl = true;
    this.networkAIControlAll = true;
    if (!this.aiBots) this.aiBots = { 0: [], 1: [] };
    const botsById = new Map();
    for (const team of [0, 1]) for (const bot of this.aiBots[team] || []) botsById.set(bot.id, bot);
    for (const [id, unit] of this.networkAIMirrors) {
      unit.networkTarget = null;
      unit.sAlive = !!unit.alive;
      const baseId = String(id).split(':')[0];
      let bot = botsById.get(baseId);
      if (bot && bot.active === unit && !unit.alive) bot.active = null;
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
    this.say('PLAYER LEFT · REMAINING PLAYER NOW CONTROLS BOTH AI TEAMS', 4, true);
  }
  receiveNetworkAIDamage(packet) {
    if (!this.networkMode || this.networkAIControlAll || packet.role === this.networkRole) return;
    const unit = this.units.find((item) => item.networkAIId === packet.aiId && !item.networkAI);
    if (!unit || !Array.isArray(packet.modules)) return;
    const sequence = Number(packet.sequence) || 0;
    if (sequence <= (this.networkAIDamageSequences[packet.aiId] || 0)) return;
    this.networkAIDamageSequences[packet.aiId] = sequence;
    const R = { unit, hits: new Set(), events: [], kind: 'pen', killed: false };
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
        from: remote, networkVisualOnly: true
      });
    }
  }
  receiveNetworkAIShot(packet) {
    if (!this.networkMode || this.networkAIControlAll || packet.role === this.networkRole) return;
    const unit = this.networkAIMirrors.get(String(packet.aiId || ''));
    const type = String(packet.ammo && packet.ammo.t || '');
    const vec = (value) => Array.isArray(value) && value.length === 3 && value.every(Number.isFinite) ? new THREE.Vector3(value[0],value[1],value[2]) : null;
    const pos = vec(packet.pos), dir = vec(packet.dir);
    if (!unit || !SHELL[type] || !pos || !dir || !Number.isFinite(packet.speed)) return;
    const ammo = { ...SHELL[type], t: type, n: String(packet.ammo.n || type).slice(0,60), pen: clamp(Number(packet.ammo.pen)||0,0,5000) };
    this.addShell({ pos, dir, v: clamp(packet.speed,1,3000), a: ammo, from: unit, flak: !!packet.flak, networkVisualOnly: true });
  }
  sendNetworkAIDamage(unit, result) {
    if (!this.networkMode || !unit?.networkAI || !unit.networkAIId || !result) return;
    this.networkAIDamageSequence = (this.networkAIDamageSequence || 0) + 1;
    this.sendNetworkPacket({ type:'battle-ai-damage', role:this.networkRole, aiId:unit.networkAIId,
      sequence:this.networkAIDamageSequence,
      modules:unit.v.modules.filter((module) => result.hits?.has(module.id)).map((module) => [module.id,module.hp]),
      fire:Number(unit.fire)||0, airHealth:Number.isFinite(unit.shp)?unit.shp:null,
      alive:!!unit.alive, deathReason:String(unit.deathReason||'').slice(0,100) });
  }
  sendNetworkAIState(dt = 0) {
    if (!this.networkMode || this.over) return;
    if (this.networkRole === 'guest' && !this.networkAIRosterReceived) return;
    this.networkAISendTimer = Math.max(0, (this.networkAISendTimer || 0) - dt);
    if (this.networkAISendTimer > 0) return;
    this.networkAISendTimer = .18;

    const controlledTeams = this.networkAIControlAll ? [0, 1] : [this.playerTeam];
    const bots = this.units.filter((unit) =>
      unit.networkAIId && unit.ai && unit.ai.bot && controlledTeams.includes(unit.team)
    ).slice(0, 40).map((unit) => ({
      id: unit.networkAIId, name: unit.name, team: unit.team === 1 ? 1 : 0,
      x: unit.x, y: unit.y, z: unit.z, heading: unit.hd,
      pitch: unit.air ? (unit.q ? new THREE.Euler().setFromQuaternion(unit.q, 'YXZ').x : 0) : unit.g.rotation.x,
      roll: unit.air ? (unit.q ? new THREE.Euler().setFromQuaternion(unit.q, 'YXZ').z : 0) : unit.g.rotation.z,
      speed: unit.spd || 0, alive: !!unit.alive, exploded: !!unit.exploded, camo: Number(unit.camo) || 0,
      turretYaw: unit.v && unit.v.tu ? unit.v.tu.rotation.y : null,
      barrelPitch: unit.v && unit.v.gp ? unit.v.gp.rotation.x : null,
      fire: Number(unit.fire) || 0, airHealth: Number.isFinite(unit.shp) ? unit.shp : null,
      quaternion: unit.air && unit.q ? { x: unit.q.x, y: unit.q.y, z: unit.q.z, w: unit.q.w } : null,
      modules: unit.v.modules.map((module) => [module.id, module.hp])
    }));

    this.updateNetworkTeamSummary();
    const summary = this.networkTeamSummary || {};
    const sequence = this.networkAIStateSequence = (this.networkAIStateSequence || 0) + 1;
    this.networkAISentCount = bots.length;
    const seedRosters = this.networkRole === 'host' && !this.networkAIRosterSeedSent;
    const rosterTeams = seedRosters ? [0, 1] : controlledTeams;
    const teamNations = {};
    for (const team of rosterTeams) {
      teamNations[team] = [...(this.teamNations && this.teamNations[team] ? this.teamNations[team] : [])];
    }
    const rosters = rosterTeams.flatMap((team) => (this.aiBots[team] || []).map((bot) => ({
      id: bot.id, team, index: bot.index,
      lineup: bot.lineup.slice(0, 10), nextIndex: bot.nextIndex,
      respawnAt: bot.respawnAt, eliminated: !!bot.eliminated,
      initialPending: !!bot.initialPending, spawnSerial: bot.spawnSerial || 0,
      activeId: bot.active && bot.active.networkAIId || null
    })));
    const stats = this.networkRole === 'host' ? {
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
    } : null;

    void this.sendNetworkPacket({
      type: 'battle-ai-state', role: this.networkRole, sequence,
      seedRosters, bots, summary, teamNations, rosters, stats
    }).then((ok) => {
      if (!ok) { this.networkAISendFailed = true; return; }
      if (seedRosters) this.networkAIRosterSeedSent = true;
      this.networkAISendFailed = false;
    });
  }
  updateRemoteNetworkAI(dt) {
    if (!this.networkAIMirrors || !this.networkAIMirrors.size) return;
    const k=Math.min(1,dt*14);
    for(const unit of this.networkAIMirrors.values()){
      const target=unit.networkTarget;if(!target)continue;
      unit.x+=(target.x-unit.x)*k;unit.y+=(target.y-unit.y)*k;unit.z+=(target.z-unit.z)*k;
      unit.hd+=wrapA(target.heading-unit.hd)*k;unit.spd=Number(target.speed)||0;
      unit.alive=target.alive!==false;unit.fire=Number(target.fire)||0;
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
    u.x += (target.x - u.x) * k;
    u.y += (target.y - u.y) * k;
    u.z += (target.z - u.z) * k;
    u.hd += wrapA(target.heading - u.hd) * k;
    u.spd = target.speed;
    if (target.alive !== u.alive) {
      u.alive = target.alive;
      u.g.visible = target.alive;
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
  }
  sendNetworkPlayerDamage(target, ammo, result) {
    if (!this.networkMode || target !== this.remotePlayer || !target?.networkPlayer || !result) return;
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
      ammo: safeAmmo, kind: result.kind, zone: result.zone,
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
  // ───────────── main update ─────────────
  frame(dt, vw, vh) {
    // Kill cam: the battle keeps running in slow motion while the camera shows what destroyed you.
    if (this.kc) { this.kc.real += dt; dt *= .25; }
    if (this.protT > 0 && !this.deploySelectionOpen) this.protT -= dt;
    const p = this.pl, K = this.K;
    if (this.zoom && p && !p.air) {
      if (Number.isFinite(this.aimHullHeading)) {
        this.ay = wrapA(this.ay + wrapA(p.hd - this.aimHullHeading));
      }
      this.aimHullHeading = p.hd;
    } else {
      this.aimHullHeading = null;
    }
    this.updateRemoteNetworkPlayer(dt);
    this.updateRemoteNetworkAI(dt);
    this.sendLocalNetworkState(dt);
    this.sendNetworkAIState(dt);
    this.fallTrees(dt);
    const world = { units: this.units, obs: this.obs, knock: (o, x, z) => this.knock(o, x, z) };
    // camera direction & aim point
    const cf = fwdOf(this.ay, this.cpn);
    // player input
    const inp = { thr: (K.w || K.arrowup ? 1 : 0) - (K.s || K.arrowdown ? 1 : 0), steer: (K.a || K.arrowleft ? 1 : 0) - (K.d || K.arrowright ? 1 : 0), brake: !!K[' '] && p.air !== 'plane' && false };
    if (p.air === 'heli') { inp.lift = (K.e ? 1 : 0) - (K.q ? 1 : 0); }
    // No driving while the crew repairs (ground vehicles). Trying to move only shows a warning.
    if (this.repairing && !p.air) {
      if (inp.thr || inp.steer) { this.noMoveT = (this.noMoveT || 0) - dt; if (this.noMoveT <= 0) { this.say("You can't move while repairing", 1.5, true); this.noMoveT = 1.5; } }
      inp.thr = 0; inp.steer = 0; inp.brake = true;
    }
    if (this.repairing && this.fHold && performance.now() - this.fHold >= 3000) { this.repairing = false; this.fHold = null; this.say('Repair stopped', 1.6, true); }
    if (p.air === 'plane') { inp.aimDir = cf; inp.roll = (K.d ? 1 : 0) - (K.a ? 1 : 0); inp.steer = 0; inp.yaw = (K.q ? 1 : 0) - (K.e ? 1 : 0); }
    if (!this.over) {
      // The player's temporary vehicle stays parked while selecting; AI units still fight.
      if (!this.deploySelectionOpen && !this.localPlayerOut) {
        p.drive(dt, inp, world);
        p.tick(dt);
      }
      for (const u of this.units) if (u !== p && !u.networkPlayer) { const ai = this.aiStep(u, dt); u.drive(dt, ai, world); u.tick(dt); }
    }

    // Player-controlled turret mechanics. Horizontal and vertical movement use
    // the exact same acceleration, damping, speed limit and stopping behaviour.
    // This controller runs only while the player is aiming.
    if (this.zoom && p.alive && !p.air && p.v && p.v.tu && p.v.gp) {
      const G = p.spec.gun;
      if (!Number.isFinite(this.manualTurretYawTarget)) this.manualTurretYawTarget = p.v.tu.rotation.y;
      if (!Number.isFinite(this.manualGunPitchTarget)) this.manualGunPitchTarget = p.gpit;

      const crewFactor = p.station('Gunner') ? 1 : .5;
      const maxAimSpeed = Math.max(5, Number(p.spec.trav) || 18)
        * Math.PI / 180 * p.travMul() * crewFactor;
      const maxAimAccel = Math.max(25 * Math.PI / 180, maxAimSpeed * 7);

      const yawError = wrapA(this.manualTurretYawTarget - p.v.tu.rotation.y);
      const yawMotion = stepManualAimAxis(
        yawError,
        Number(this.manualTurretYawVelocity) || 0,
        dt,
        maxAimSpeed,
        maxAimAccel
      );
      this.manualTurretYawVelocity = yawMotion.velocity;
      p.v.tu.rotation.y += yawMotion.delta;

      p.g.updateMatrixWorld(true);
      const minPitch = Math.max(
        G.dep[0] * Math.PI / 180,
        p.minPitch(p.v.tu.rotation.y)
      );
      const maxPitch = G.dep[1] * Math.PI / 180;
      this.manualGunPitchTarget = clamp(this.manualGunPitchTarget, minPitch, maxPitch);

      const pitchError = this.manualGunPitchTarget - p.gpit;
      const pitchMotion = stepManualAimAxis(
        pitchError,
        Number(this.manualGunPitchVelocity) || 0,
        dt,
        maxAimSpeed,
        maxAimAccel
      );
      this.manualGunPitchVelocity = pitchMotion.velocity;
      p.gpit += pitchMotion.delta;

      p.v.gp.rotation.x = -p.gpit;
      p.ty = p.hd + p.v.tu.rotation.y;
      p.g.updateMatrixWorld(true);
    } else if (!this.zoom && p.alive && !p.air && p.v && p.v.tu && p.v.gp) {
      // Keep the last manual turret position fixed outside aim mode. Camera
      // movement alone must never turn or elevate the player's turret.
      if (!Number.isFinite(this.manualTurretHoldYaw)) this.manualTurretHoldYaw = p.v.tu.rotation.y;
      if (!Number.isFinite(this.manualGunHoldPitch)) this.manualGunHoldPitch = p.gpit;
      p.v.tu.rotation.y = this.manualTurretHoldYaw;
      p.gpit = this.manualGunHoldPitch;
      p.v.gp.rotation.x = -p.gpit;
      p.ty = p.hd + p.v.tu.rotation.y;
      p.g.updateMatrixWorld(true);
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
      cpo.y = Math.max(cpo.y, hf(cpo.x, cpo.z) + 1); this.cam.position.lerp(cpo, Math.min(1, K0.real < .3 ? K0.real * 4 : dt * 40)); this.cam.lookAt(K0.look);
      this.cam.fov += (55 - this.cam.fov) * .15;
      this.stepKillLines();
    } else if (sniper) {
      const tp = new THREE.Vector3(); p.v.tu.getWorldPosition(tp); tp.y += p.spec.m.tur.h + .25;
      this.cam.position.copy(tp); this.cam.lookAt(tp.clone().add(cf));
      this.cam.fov += (14 - this.cam.fov) * Math.min(1, dt * 10);
    } else {
      // Keep the mouse-controlled camera direction (cf). The spectator target only
      // changes what the camera follows after the local player is out of vehicles.
      // Locking the view to the vehicle heading prevents normal orbit movement.
      const dist = spectator.air === 'plane' ? 17 : spectator.air === 'heli' ? 19 : 8 + spectator.spec.m.L * .9;
      const cp = focus.clone().addScaledVector(cf, -dist); cp.y += spectator.air === 'plane' ? 3.5 : 1.4;
      cp.y = Math.max(cp.y, hf(cp.x, cp.z) + 1.2);
      this.cam.position.lerp(cp, spectator.air === 'plane' ? Math.min(1, dt * 12) : 1);
      this.cam.lookAt(this.cam.position.clone().add(cf));
      this.cam.fov += (62 - this.cam.fov) * Math.min(1, dt * 10);
    }
    this.cam.aspect = vw / vh; this.cam.updateProjectionMatrix(); this.cam.updateMatrixWorld();
    // The sight scale runs to 2,800 m. Use the first actual surface/vehicle hit
    // as the aim point; 2,800 m is only the maximum sight distance, not a zeroing range.
    const ah = this.rayWorld(this.cam.position.clone(), cf, 2800, p);
    this.aimPt = ah.p; this.aimD = ah.d;
    if (!this.over && !this.deploySelectionOpen && !this.localPlayerOut) {
      // Track the active weapon for impact/reload indicators even outside scope.
      // SPACE selects the coaxial MG; the main trigger selects the main gun.
      const useMGForAim = !!(!this.mouse.l && p.spec.mg?.mount !== 'main'
        && K[' '] && p.mg && p.mg.c > 0 && p.v.mgMuzzle);
      this.aimUsesMG = useMGForAim || !!(p.mgRl > 0 && p.spec.mg?.mount !== 'main');

      // Player turret movement is handled directly by mouse deltas in bindInput().
      // This block only selects the active weapon for the impact/reload display.
      if (this.mouse.l) this.addShots(p.tryFire());
      if (K[' '] && p.air !== 'plane' && p.spec.mg?.mount !== 'main') this.addShots(p.tryFireMG());
      if (K.ctrl) { const s = p.tryFireSec(); if (s) { this.addShell(s); this.say(s.a.n + ' away'); } }
    }
    this.stepShells(dt);
    if (!this.over && this.mode !== 'air') this.stepCaps(dt);
    // mid-air collisions: aircraft can't fly through each other
    const fl = this.units.filter((u) => u.air && u.alive);
    for (let i = 0; i < fl.length; i++) for (let j = i + 1; j < fl.length; j++) {
      const a = fl[i], b2 = fl[j], ra = Math.max(a.v.L, a.v.W) * .55, rb = Math.max(b2.v.L, b2.v.W) * .55;
      // swept test: closest approach of the two aircraft during this frame (they move fast)
      const r1 = new THREE.Vector3(a.x - b2.x, a.y - b2.y, a.z - b2.z), r0 = a.cp0 && b2.cp0 ? a.cp0.clone().sub(b2.cp0) : r1.clone(), dr = r1.clone().sub(r0);
      const t = dr.lengthSq() > 1e-6 ? clamp(-r0.dot(dr) / dr.lengthSq(), 0, 1) : 1;
      if (r0.addScaledVector(dr, t).length() < ra + rb) {
        for (const u of [a, b2]) { u.kill('Mid-air collision'); this.fx.burst(new THREE.Vector3(u.x, u.y + 1.5, u.z), 0xff7a1a, 25, 10, .8); }
        const foe = a === p ? b2 : b2 === p ? a : null;
        if (foe) { this.killer = foe; this.feed('💥 Mid-air collision with ' + foe.name, '#fca5a5'); }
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
    { const G = p.spec.gun, big = !G.rof || G.mag; if (p.alive && this.sRl > 0 && p.rl <= 0 && big && !(G.mag && p.mag < G.mag)) sReloaded({ vehicle: p.name, weapon: G.name }); this.sRl = p.rl; }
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
      if (u.fire > 0 && Math.random() < dt * 14) this.fx.puff(new THREE.Vector3(u.x, u.y + 1.5, u.z), Math.random() < .4 ? 0xff7a20 : 0x2b2b2b, 3, 1.6, 3);
      if (!u.alive && Math.random() < dt * 4) this.fx.puff(new THREE.Vector3(u.x + (Math.random() - .5), u.y + 1.6, u.z), 0x2b2b2b, 4, 2.5, 3.5);
    }
    // repair / resupply / extinguish
    const atDepot = !p.air && Math.hypot(p.x - DEPOT.x, p.z - DEPOT.z) < DEPOT.r;
    // Aircraft service: a plane stopped on the runway, or a helicopter landed on the runway or the repair pad,
    // is repaired, patched up and rearmed by the ground crew.
    if (p.alive && airService(p)) {
      this.svcT = (this.svcT || 0) + dt;
      if (p.shp < p.shpMax) p.shp = Math.min(p.shpMax, p.shp + p.shpMax * dt / 8);
      if (this.svcT > 1.5) { this.svcT = 0; const r = p.repairStep(); if (r) { this.feed('🔧 ' + r, '#86efac'); sUi('wrench'); }
        for (const a of p.ammo) a.c = Math.min(a.max, a.c + Math.ceil(a.max / 4)); if (p.mg) p.mg.c = Math.min(p.mg.max, p.mg.c + Math.ceil(p.mg.max / 4)); if (p.sec) p.sec.c = Math.min(p.sec.max, p.sec.c + Math.ceil(p.sec.max / 4)); if (p.mag !== undefined && p.spec.gun.mag) p.mag = p.spec.gun.mag; }
    } else this.svcT = 0;
    for (const aiAircraft of this.units) {
      if (aiAircraft === p || !aiAircraft.air || !aiAircraft.alive || !airService(aiAircraft)) continue;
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
    if (this.ext > 0) { this.ext -= dt; if (this.ext <= 0) { p.fire = 0; this.say('Fire extinguished'); } }
    if (this.repairing && p.air && !airService(p)) {
      this.repairing = false; this.repT = 0; this.say('Return to your own airfield to repair', 2);
    }
    if (this.repairing && p.alive && (!p.air || airService(p))) {
      const crewF = p.crewAlive().length / Math.max(1, p.crewN), need = 7 / Math.max(.4, crewF);
      this.repT += dt * (atDepot || airService(p) ? 3 : 1);
      if (this.repT >= need) { this.repT = 0; const r = p.repairStep(); if (r) { this.feed('🔧 ' + r, '#86efac'); sUi('wrench'); } if (!p.needsRepair()) { this.repairing = false; this.say('Repairs complete'); } }
    }
    if (atDepot && Math.abs(p.spd) < 2) { this.resT += dt; if (this.resT > .6) { this.resT = 0; const a = p.ammo.find((x) => x.c < x.max); if (a) a.c++; else if (p.mg && p.mg.c < p.mg.max) p.mg.c++; else if (p.sec && p.sec.c < p.sec.max) p.sec.c++; if (p.extg < 2) p.extg++; } }
    // Waves increase by one enemy each round. Realistic Battles use finite team reserves.
    if (this.rules === 'wave') {
      const enemies = this.units.filter((u) => u.team === 1 && u.alive && (this.mode === 'air' ? u.air === 'plane' : !u.air)).length;
      if (!enemies) { this.spawnT -= dt; if (this.spawnT <= 0) { if (this.wave) { this.earnRP += 220; this.earnSL += 300; } this.spawnWave(); this.spawnT = 8; } } else this.spawnT = 8;
    } else if (this.rules === 'realistic' && this.mode === 'ground' && !this.over) {
      this.updateAIBotRespawns(dt);
      const liveEnemies = this.units.filter((u) => u.team === 1 - this.playerTeam && u.alive).length;
      if (liveEnemies === 0 && this.enemyTanksLost >= this.enemyTanksTotal) {
        this.finishBattle('VICTORY', 'The enemy team has run out of vehicles.');
      }
    }
    // death
    if (!p.alive && !this.over && !this.deploySelectionOpen && !this.localPlayerOut) {
      if (p.air === 'plane') {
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
    this.RN.render(this.scene, this.cam);
    p.g.visible = !p.exploded && (p.alive || !!this.kc) && !this.awaitingSpawn;
    if (!this.kc && $('hitcam').style.display !== 'none' && this.hc.rep) {
      const r = $('hcview').getBoundingClientRect(), cr = this.RN.domElement.getBoundingClientRect();
      const x = r.left - cr.left, y = cr.bottom - r.bottom;
      this.RN.setScissorTest(true); this.RN.setScissor(x, y, r.width, r.height); this.RN.setViewport(x, y, r.width, r.height);
      this.hc.cam.aspect = r.width / r.height; this.hc.cam.updateProjectionMatrix();
      this.RN.render(this.hc.scene, this.hc.cam);
      this.RN.setScissorTest(false); this.RN.setViewport(0, 0, vw, vh);
    }
    this.hud(dt, vw, vh, sniper);
  }

  // ───────────── HUD ─────────────
  hud(dt, vw, vh, sniper) {
    const p = this.pl, o = this.ov, c = o.canvas;
    if (c.width !== vw || c.height !== vh) { c.width = vw; c.height = vh; }
    o.clearRect(0, 0, vw, vh);
    const proj = (v) => { const q = v.clone().project(this.cam); return q.z < 1 ? [(q.x + 1) / 2 * vw, (1 - q.y) / 2 * vh] : null; };
    // enemy markers
    for (const u of this.units) if (u !== p && u.alive) {
      // Aircraft specs do not have tank clearance/height fields; use a safe body offset.
      const markerHeight = u.air ? 2.2 : u.spec.m.clr + u.spec.m.H + 2.2;
      const s = proj(new THREE.Vector3(u.x, u.y + markerHeight, u.z)); if (!s) continue;
      const friendly = (u.team || 0) === (p.team || 0);
      const d = u.air ? Math.hypot(u.x - p.x, u.y - p.y, u.z - p.z) : Math.hypot(u.x - p.x, u.z - p.z);
      o.fillStyle = friendly ? '#60c8ff' : '#ef4444'; o.beginPath();
      if (friendly) o.fillRect(s[0] - 4, s[1] - 4, 8, 8);
      else { o.moveTo(s[0], s[1] + 6); o.lineTo(s[0] - 5, s[1]); o.lineTo(s[0], s[1] - 6); o.lineTo(s[0] + 5, s[1]); o.fill(); }
      // Aircraft pilots need to identify ground vehicles from the air as well.
      const labelRange = u.air ? AIR * 2.2 : p.air === 'plane' ? 900 : 260;
      if (d < labelRange) {
        const distanceLabel = u.air ? (d / 1000).toFixed(2) + ' km' : Math.round(d) + ' m';
        o.font = '600 11px system-ui'; o.textAlign = 'center'; o.fillStyle = friendly ? 'rgba(180,230,255,.95)' : 'rgba(255,200,200,.9)';
        o.fillText(u.name + ' · ' + distanceLabel, s[0], s[1] - 10);
      }
    }
    // Sight overlay transition is cosmetic only; it does not alter camera
    // position, world aim direction, weapon controls, or impact calculations.
    const scopeFadeCurrent = Number.isFinite(this.scopeFade) ? this.scopeFade : 0;
    this.scopeFade = scopeFadeCurrent + ((sniper ? 1 : 0) - scopeFadeCurrent) * Math.min(1, dt * 12);

    // crosshair
    const cx = vw / 2, cy = vh / 2;
    if (sniper || this.scopeFade > 0.01) {
      o.save();
      o.globalAlpha *= this.scopeFade;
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
      o.restore();
    } else if (p.air === 'plane') {
      o.strokeStyle = 'rgba(255,255,255,.85)'; o.lineWidth = 1.5; o.beginPath(); o.arc(cx, cy, 11, 0, 6.3); o.stroke();
      o.fillStyle = '#fff'; o.fillRect(cx - 1, cy - 1, 2, 2);
    }

    // White = the point selected by the player's sight.
    // Green = the predicted impact point of the currently loaded round.
    if (p.alive && p.air !== 'plane' && p.v.muzzle && p.v.tu) {
      p.g.updateMatrixWorld(true);
      // Refresh the live impact estimate more often, then snap the canvas
      // marker to whole pixels to avoid small sub-pixel flicker.
      this.aimPreviewT = (this.aimPreviewT || 0) - dt;
      if (this.aimPreviewT <= 0) {
        this.aimPreviewT = .025;
        this.aimPreview = this.predictPlayerImpact(!!this.aimUsesMG);
      }

      // Outside scope/aim mode, restore the white sight-point circle.
      // In manual scope mode, leave only the green/yellow impact marker.
      if (!sniper) {
        const targetMarker = this.aimPt ? proj(this.aimPt) : null;
        if (targetMarker && Number.isFinite(targetMarker[0]) && Number.isFinite(targetMarker[1])) {
          const tx = Math.round(targetMarker[0]), ty = Math.round(targetMarker[1]);
          o.strokeStyle = 'rgba(255,255,255,.98)';
          o.lineWidth = 2;
          o.beginPath(); o.arc(tx, ty, 12, 0, 6.3); o.stroke();
          o.beginPath();
          o.moveTo(tx - 16, ty); o.lineTo(tx - 9, ty);
          o.moveTo(tx + 9, ty); o.lineTo(tx + 16, ty);
          o.moveTo(tx, ty - 16); o.lineTo(tx, ty - 9);
          o.moveTo(tx, ty + 9); o.lineTo(tx, ty + 16);
          o.stroke();
        }
      }

      const impactMarker = this.aimPreview ? proj(this.aimPreview) : null;
      if (impactMarker && Number.isFinite(impactMarker[0]) && Number.isFinite(impactMarker[1])) {
        const ix = Math.round(impactMarker[0]), iy = Math.round(impactMarker[1]);
        const aimingWithMG = !!this.aimUsesMG || p.spec.mg?.mount === 'main' || p.mgRl > 0;
        const waitingToFire = aimingWithMG
          ? (p.mgRl > 0
            || (this.aimUsesMG && !!this.K[' '] && p.mg && p.mg.c > 0)
            || (p.spec.mg?.mount === 'main' && !!this.mouse.l && p.mg && p.mg.c > 0))
          : p.rl > 0;
        const markerColour = waitingToFire ? 'rgba(255,205,55,.98)' : 'rgba(120,255,140,.98)';
        o.strokeStyle = markerColour;
        o.lineWidth = 2.5;
        o.beginPath(); o.arc(ix, iy, 7, 0, 6.3); o.stroke();
        o.beginPath();
        o.moveTo(ix - 11, iy); o.lineTo(ix - 7, iy);
        o.moveTo(ix + 7, iy); o.lineTo(ix + 11, iy);
        o.moveTo(ix, iy - 11); o.lineTo(ix, iy - 7);
        o.moveTo(ix, iy + 7); o.lineTo(ix, iy + 11);
        o.stroke();
        o.fillStyle = markerColour;
        o.fillRect(ix - 1, iy - 1, 2, 2);
      }
    } else if (p.air === 'plane') {
      // Lead indicators: show where to aim for enemy aircraft AND ground vehicles.
      // This is useful in Ground Realistic when the player spawns in a plane.
      const ammoType = (p.curAmmo() || { t: 'MG' }).t;
      const shotSpeed = Math.max(40, (SHELL[ammoType] || SHELL.MG).v + p.spd);
      const playerPos = new THREE.Vector3(p.x, p.y, p.z);
      for (const u of this.units) {
        if (u === p || !u.alive || (u.team || 0) === (p.team || 0)) continue;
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
        if (q0) { o.setLineDash([3, 4]); o.beginPath(); o.moveTo(q0[0], q0[1]); o.lineTo(q[0], q[1]); o.stroke(); o.setLineDash([]); }
      }
      const nose = new THREE.Vector3(0, 0, 1).applyQuaternion(p.q), s = proj(new THREE.Vector3(p.x, p.y, p.z).addScaledVector(nose, 300));
      if (s) { o.strokeStyle = '#7dff8f'; o.lineWidth = 2; o.beginPath(); o.arc(s[0], s[1], 9, 0, 6.3); o.moveTo(s[0] - 18, s[1]); o.lineTo(s[0] - 9, s[1]); o.moveTo(s[0] + 9, s[1]); o.lineTo(s[0] + 18, s[1]); o.stroke(); }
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
      const am = p.ammo.map((a, i) => '<div class="am' + (i === p.sel ? ' on' : '') + (i === p.loaded ? ' ld' : '') + (a.c <= 0 ? ' em' : '') + '"><b>' + (i + 1) + '</b><span>' + a.c + '</span><i>' + a.t.replace('AC_', '') + '</i><div class="nm" title="' + a.n + '">' + a.n + '</div>' + (i === p.loaded && rlF < 1 ? '<div class="rl" style="width:' + Math.round(rlF * 100) + '%"></div>' : '') + '</div>').join('') +
        (p.sec ? '<div class="am sec' + (p.sec.c <= 0 ? ' em' : '') + '"><b>Ctrl</b><span>' + p.sec.c + '</span><i>' + p.sec.t + '</i><div class="nm">' + p.sec.name + '</div>' + (p.srl > 0 ? '<div class="rl" style="width:' + Math.round(Math.max(0, 1 - p.srl / Math.max(.01, p.sec.reload)) * 100) + '%;background:#60a5fa"></div>' : '') + '</div>' : '');
      const st = [];
      if (!p.canDrive() && p.alive) st.push(p.locked ? '<span class="bad">ENGINE OUT – press F to repair</span>' : '<span class="bad">ENGINE OUT – coasting, press S to brake</span>');
      if (!p.canFire() && p.alive) st.push('<span class="bad">GUN INOPERABLE</span>');

      if (p.mg && p.air === 'plane') st.push('<span class="mg-status"><b>LMB</b> · AIRCRAFT GUNS · ' + p.mg.name + ' · ' + fmtInt(p.mg.c) + ' rounds</span>');
      else if (p.mg && p.spec.mg?.mount !== 'main') st.push('<span class="mg-status"><b>SPACE</b> · ' + p.mg.name + ' · ' + fmtInt(p.mg.c) + ' rounds</span>');
      else if (p.mg && p.spec.mg?.mount === 'main') st.push('<span class="mg-status"><b>LMB</b> · MAIN WEAPON · ' + p.mg.name + ' · ' + fmtInt(p.mg.c) + ' rounds</span>');
      if (this.protT > 0 && p.alive) st.push('<span class="ok">🛡 Spawn protection ' + this.protT.toFixed(1) + ' s</span>');
      if (this.repairing) st.push('<span class="ok">🔧 Repairing</span>');
      else if (p.needsRepair() && p.alive && p.air && !airService(p)) st.push('<span>Land at your own airfield to repair</span>');
      else if (p.needsRepair() && p.alive) st.push('<span>F – repair</span>');
      if (atDepotTxt(p)) st.push('<span class="ok">At repair point: resupplying</span>');
      if (p.alive && airService(p)) st.push('<span class="ok">🛬 Airfield: repairing & rearming' + (p.air === 'plane' ? ' · throttle up (W) and pull up to take off' : '') + '</span>');
      else if (p.air === 'plane' && p.landed) st.push('<span class="ok">On the runway · slow down to repair and rearm</span>');
      else if (p.air === 'plane' && p.alive && onRunway(p.x, p.z, 120) && p.y - hf(p.x, p.z) < 60) st.push(p.gearDown ? '<span class="ok">Landing: throttle down (S), keep the wings level and descend gently</span>' : '<span class="bad">Lower the landing gear (G) to land</span>');
      else if (p.air && p.alive && (p.shp < p.shpMax * .7 || p.ammo.some((a) => a.c < a.max * .3) || (p.mg && p.mg.c < p.mg.max * .3))) st.push('<span>Land on the airfield (✈ on the map) to repair and rearm</span>');
      $('bammo').innerHTML = am;
      $('bstate').innerHTML = st.join('');
      $('bspd').innerHTML = '<b>' + Math.round(Math.abs(sp) * 3.6) + '</b> km/h' + (p.air ? ' · ALT ' + Math.round(p.y - hf(p.x, p.z)) + ' m' + (p.air === 'plane' ? ' · THR ' + Math.round(p.thr * 100) + '% · GEAR ' + (p.gearDown ? 'DOWN' : 'UP') : '') : p.spd < -.3 ? ' · R' : '') + ' · Crew ' + p.crewAlive().length + '/' + p.crewN;
      $('bcaps').innerHTML = this.caps.map((c) => {
        const owner = c.own * (this.playerTeam === 1 ? -1 : 1);
        return '<span class="cp' + (owner > 0 ? ' us' : owner < 0 ? ' them' : '') + '" title="' + c.name + '">' + c.id + (c.prog > 0 && c.prog < 1 ? '<i style="width:' + Math.round(c.prog * 100) + '%"></i>' : '') + '</span>';
      }).join('');
      if (this.networkMode) {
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
        const remoteAIOnline = this.networkAIReceivedAt && performance.now() - this.networkAIReceivedAt < 1800;
        const aiSyncLabel = this.networkAIControlAll
          ? ' · ALL AI CONTROL TRANSFERRED'
          : (this.networkAIRosterReceived ? ' · ' + this.networkRole.toUpperCase() + ' TEAM CONTROL' : ' · AI ROSTER WAITING')
            + (remoteAIOnline
              ? ' · REMOTE AI SYNC ' + this.networkAIMirrors.size + (this.networkAIMirrorRepairs ? ' · MODEL FIXED ' + this.networkAIMirrorRepairs : '')
              : ' · REMOTE AI WAITING')
            + (this.networkAISendFailed ? ' · AI SEND FAILED' : '');
        $('bscore').textContent = MAP_NAME + ' · 2 PLAYER BATTLE · HOST ' + hostBotsLeft + ' bots / ' + hostVehiclesLeft
          + ' vehicles — GUEST ' + guestBotsLeft + ' bots / ' + guestVehiclesLeft + ' vehicles' + aiSyncLabel;
      } else if (this.rules === 'realistic' && this.mode === 'ground') {
        const friendly = this.teamNationLabel(this.playerTeam || 0), enemy = this.teamNationLabel(1 - (this.playerTeam || 0));
        const friendlyLeft = Math.max(0, this.friendlyBotVehiclesTotal - this.friendlyBotVehiclesLost) + (this.playerVehiclesRemaining || 1), enemyLeft = Math.max(0, this.enemyTanksTotal - this.enemyTanksLost);
        const friendlyBotsLeft = (this.aiBots[this.playerTeam || 0] || []).filter((bot) => !bot.eliminated).length, enemyBotsLeft = (this.aiBots[1 - (this.playerTeam || 0)] || []).filter((bot) => !bot.eliminated).length;
        $('bscore').textContent = MAP_NAME + ' · GROUND REALISTIC · ' + friendly + ' ' + Math.ceil(this.teamTickets[0]) + ' tickets / ' + friendlyBotsLeft + ' bots · ' + friendlyLeft + ' vehicles — ' + enemy + ' ' + Math.ceil(this.teamTickets[1]) + ' tickets / ' + enemyBotsLeft + ' bots · ' + enemyLeft + ' vehicles';
      } else {
        $('bscore').textContent = MAP_NAME + ' · Wave ' + this.wave + ' · Enemies ' + this.units.filter((u) => u.team === 1 && u.alive).length + ' · Kills ' + this.kills + (this.test ? ' · TEST DRIVE' : ' · +' + fmtInt(this.earnSL) + ' SL · +' + fmtInt(this.earnRP) + ' RP');
      }
      $('blog').innerHTML = this.log.map((l) => '<div style="color:' + l.col + '">' + l.t + '</div>').join('');
    }
    this.log.forEach((l) => (l.time -= dt)); this.log = this.log.filter((l) => l.time > 0);
    // big repair banner, centre of the screen a bit high
    const rb = $('brep');
    if (this.repairing && p.alive) {
      const need = 7 / Math.max(.4, p.crewAlive().length / Math.max(1, p.crewN)), hold = this.fHold ? Math.min(1, (performance.now() - this.fHold) / 3000) : 0;
      const next = p.v.modules.find((m) => m.kind !== 'crew' && m.hp < m.max);
      rb.style.display = 'block';
      rb.innerHTML = '<div class="rt">🔧 REPAIRING</div>' + (next ? '<div class="rp">' + next.nm + '</div>' : '') + '<div class="rbar"><i style="width:' + Math.min(100, this.repT / need * 100) + '%"></i></div><div class="rs">' + Math.max(0, need - this.repT).toFixed(1) + ' s' + (p.v.modules.filter((m) => m.kind !== 'crew' && m.hp < m.max).length > 1 ? ' · ' + p.v.modules.filter((m) => m.kind !== 'crew' && m.hp < m.max).length + ' parts left' : '') + '</div>' +
        '<div class="rh">' + (hold ? 'Stopping repair… <span class="rbar sm"><i style="width:' + hold * 100 + '%"></i></span>' : 'Hold F for 3 s to stop repairing') + '</div>';
    } else rb.style.display = 'none';
    if (this.msgT > 0) { this.msgT -= dt; if (this.msgT <= 0) $('bmsg').textContent = ''; }
    // damage diagram (bottom right), minimap, full map
    if (this.flashT > 0) this.flashT -= dt; else this.flash = null;
    drawDamage(this.dmgCtx, p, this.flash);
    drawMini(this.miniCtx, this.mapImg, p, this.units, p.air ? (AIR > 1000 ? 900 : 480) : 120, this.mode === 'air' ? [] : this.caps, runway());
    if (this.full) drawFull(this.fullCtx, this.mapImg, p, this.units, this.wave, this.caps);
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
const atDepotTxt = (p) => !p.air && Math.hypot(p.x - DEPOT.x, p.z - DEPOT.z) < DEPOT.r && Math.abs(p.spd) < 2;
