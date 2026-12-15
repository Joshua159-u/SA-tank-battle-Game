// Deployment rebuild marker: 2026-12-12 public republish.
import * as THREE from 'three';
import { SPAWNS, ENEMY_SPAWNS, MAP_NAME, MAP_LIST, MAP_SPAN, AIR, runway, enemyRunway, mapPreview, mapPreviewAsync, setTerrainQuality, setEnvironmentBubbleEnabled } from './terrain.js';
import { Sound, engineOff, music } from './sound.js';
import { VEH, NATIONS, CATS, PRESET_CATS, TREE, RANKS, CAMO, SHELL, MAX_SLOTS, isAir } from './data.js';
import { S, brStr, modeName, setProfileStorageKey } from './state.js';
import { openAccountSession, logoutToAccountScreen } from './accounts.js';
import { setCloudProfileUserId, flushCloudProfileSave } from './cloud.js';
import { initMultiplayer } from './multiplayer.js';
import { buildVehicle } from './models.js';
import { Multiplayer3D } from './multiplayer3d.js';
import { Hangar } from './hangar.js';
import { Battle } from './battle.js';
import { createModeSessions } from './mode-sessions.js';
import { drawFull } from './hud.js';

const $ = (id) => document.getElementById(id);
const body = document.body;
const fmt = (n) => Math.round(n).toLocaleString('en-US');

const CURRENT_BUILD_ID = import.meta.env.VITE_APP_BUILD || 'dev';
let gameUpdateAvailable = false;
let updatePromptDeferred = false;
let battleFinishedSinceLoad = false;
let updateCheckInProgress = false;

function maybeShowGameUpdate() {
  if (!gameUpdateAvailable || updatePromptDeferred) return;
  // Never interrupt a live battle, deployment, map intro or shared free-play session.
  // In the hangar / menus, show the update as soon as it is detected.
  if (['battle', 'deploy', 'map-intro', 'mp-freeplay'].some((scene) => body.classList.contains(scene))) return;
  const screen = $('updateScreen');
  if (screen) screen.style.display = 'grid';
}

async function checkForGameUpdate() {
  // Development builds can still compare against a published version.txt.
  if (updateCheckInProgress) return;
  updateCheckInProgress = true;
  try {
    const url = new URL('version.txt', document.baseURI);
    url.searchParams.set('check', String(Date.now()));
    const response = await fetch(url, { cache: 'no-store' });
    if (!response.ok) return;
    const latestBuild = (await response.text()).trim();
    if (latestBuild && latestBuild !== 'dev' && latestBuild !== CURRENT_BUILD_ID) {
      gameUpdateAvailable = true;
      maybeShowGameUpdate();
    }
  } catch (_) {
    // Update checks are optional. A network hiccup must never interrupt a battle.
  } finally {
    updateCheckInProgress = false;
  }
}

$('updateReload').addEventListener('click', () => location.reload());
$('updateLater').addEventListener('click', () => {
  updatePromptDeferred = true;
  $('updateScreen').style.display = 'none';
});
setTimeout(checkForGameUpdate, 4000);
setInterval(checkForGameUpdate, 20000);
window.addEventListener('focus', checkForGameUpdate);
window.addEventListener('online', checkForGameUpdate);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) checkForGameUpdate();
});

// Country flags are local SVG files so they render consistently on every device.
const nationFlagImage = (nation, className = 'nation-flag') =>
  '<img class="' + className + '" src="' + nation.flagImage + '" alt="" aria-hidden="true" draggable="false">';

const ACTIVE_ACCOUNT = await openAccountSession();
setProfileStorageKey(ACTIVE_ACCOUNT.id);

// ───────────── renderer ─────────────
// ChromeOS and lower-spec devices use a lighter default renderer to avoid
// making the browser work harder than necessary during battles.
const DEVICE_MEMORY_GB = Number(navigator.deviceMemory) || Infinity;
const CPU_CORES = Number(navigator.hardwareConcurrency) || Infinity;
const LOW_POWER_DEVICE =
  /\bCrOS\b/i.test(navigator.userAgent) ||
  DEVICE_MEMORY_GB <= 4 ||
  CPU_CORES <= 4;
const RN = new THREE.WebGLRenderer({
  canvas: $('gl'),
  antialias: !LOW_POWER_DEVICE,
  alpha: true
});
RN.setPixelRatio(Math.max(1, Math.min(devicePixelRatio || 1, 1.5)));
RN.shadowMap.enabled = true; RN.shadowMap.type = THREE.PCFSoftShadowMap;
RN.info.autoReset = false;
RN.toneMapping = THREE.ACESFilmicToneMapping; RN.toneMappingExposure = 1.05;
let VW = innerWidth, VH = innerHeight;
const resize = () => { VW = innerWidth; VH = innerHeight; RN.setSize(VW, VH, false); };
addEventListener('resize', resize); resize();

const GRAPHICS_KEY = 'tankBattleGraphicsQuality_v1';
const ENVIRONMENT_RENDER_MODE_KEY = 'tankBattleEnvironmentRenderMode_v1';
let environmentRenderMode = 'chunks';
try {
  if (localStorage.getItem(ENVIRONMENT_RENDER_MODE_KEY) === 'bubble') environmentRenderMode = 'bubble';
} catch (_) {}
setEnvironmentBubbleEnabled(environmentRenderMode === 'bubble');

const GRAPHICS = {
  // Lower presets trade some render resolution for more headroom. An adaptive
  // controller moves within each preset's range to use spare GPU capacity.
  low:    { shadows: false, shadowType: THREE.BasicShadowMap, shadowSize: 256, renderScale: .78, minRenderScale: .55, maxRenderScale: 1.00 },
  medium: { shadows: true,  shadowType: THREE.BasicShadowMap, shadowSize: 512, renderScale: .90, minRenderScale: .68, maxRenderScale: 1.10 },
  high:   { shadows: true,  shadowType: THREE.PCFSoftShadowMap, shadowSize: 1024, renderScale: 1.00, minRenderScale: .78, maxRenderScale: 1.25 },
  ultra:  { shadows: true,  shadowType: THREE.PCFSoftShadowMap, shadowSize: 1536, renderScale: 1.15, minRenderScale: .92, maxRenderScale: 1.50 },
};
let adaptiveRenderScale = 1;
let currentRendererPixelRatio = RN.getPixelRatio();
let slowRenderWindows = 0;
let fastRenderWindows = 0;
function applyRendererScale(scale) {
  const dpr = Number(window.devicePixelRatio) || 1;
  const pixelRatio = Math.max(.55, Math.min(1.5, dpr * scale));
  if (Math.abs(pixelRatio - currentRendererPixelRatio) < .01) return;
  currentRendererPixelRatio = pixelRatio;
  RN.setPixelRatio(pixelRatio);
  resize();
}
function adaptRenderScale(fps) {
  if (mode !== 'battle') return;
  const profile = GRAPHICS[graphicsQuality] || GRAPHICS.low;
  if (fps < 53) {
    slowRenderWindows++;
    fastRenderWindows = 0;
    if (slowRenderWindows >= 2 && adaptiveRenderScale > profile.minRenderScale) {
      adaptiveRenderScale = Math.max(profile.minRenderScale, adaptiveRenderScale - .06);
      applyRendererScale(adaptiveRenderScale);
      slowRenderWindows = 0;
    }
  } else if (fps > 59) {
    fastRenderWindows++;
    slowRenderWindows = 0;
    if (fastRenderWindows >= 4 && adaptiveRenderScale < profile.maxRenderScale) {
      adaptiveRenderScale = Math.min(profile.maxRenderScale, adaptiveRenderScale + .03);
      applyRendererScale(adaptiveRenderScale);
      fastRenderWindows = 0;
    }
  } else {
    slowRenderWindows = 0;
    fastRenderWindows = 0;
  }
}
let graphicsQuality = LOW_POWER_DEVICE ? 'low' : 'high';
try {
  const savedQuality = localStorage.getItem(GRAPHICS_KEY);
  if (savedQuality && GRAPHICS[savedQuality]) graphicsQuality = savedQuality;
} catch (_) {}
if (!GRAPHICS[graphicsQuality]) graphicsQuality = LOW_POWER_DEVICE ? 'low' : 'high';

S.load(ACTIVE_ACCOUNT.gameState || {});
setCloudProfileUserId(ACTIVE_ACCOUNT.userId, ACTIVE_ACCOUNT.id);
// Save the one-time removed-vehicle RP refund after the cloud profile is selected.
if (S.removedVehicleRPRefunded > 0) S.save();

const BATTLE_RECOVERY_KEY = 'tankBattleRecovery_v1_' + encodeURIComponent(String(ACTIVE_ACCOUNT.id || ''));
let recoveredBattleNotice = null;

function createBattleRecoveryId() {
  return String(ACTIVE_ACCOUNT.id || 'player') + '-' + Date.now() + '-' + Math.random().toString(36).slice(2, 9);
}

function restoreInterruptedBattleProgress() {
  let record = null;
  try { record = JSON.parse(localStorage.getItem(BATTLE_RECOVERY_KEY) || 'null'); } catch (_) {}
  if (!record || typeof record !== 'object' || !record.id) return;

  const recoveryId = String(record.id);
  if (String(S.lastBattleRecoveryId || '') === recoveryId) {
    clearBattleRecovery(recoveryId);
    return;
  }

  const kills = Math.max(0, Math.min(100000, Math.floor(Number(record.kills) || 0)));
  const earnSL = Math.max(0, Math.min(1000000000, Math.floor(Number(record.earnSL) || 0)));
  const earnRP = Math.max(0, Math.min(1000000000, Math.floor(Number(record.earnRP) || 0)));
  if (!earnSL && !earnRP) {
    clearBattleRecovery(recoveryId);
    return;
  }

  const recoveryNation = VEH[record.vehicleName]?.nat || S.nat;
  S.sl += earnSL;
  S.xp += earnRP;
  const rewardTrees = record.earnRPByTree && typeof record.earnRPByTree === 'object'
    ? Object.entries(record.earnRPByTree) : [];
  let restoredTreeRP = 0;
  for (const [key, rawAmount] of rewardTrees) {
    const [nation, category] = String(key).split('|');
    const amount = Math.min(Math.max(0, earnRP - restoredTreeRP), Math.max(0, Math.floor(Number(rawAmount) || 0)));
    if (!S.nations[nation] || !['army', 'air', 'heli', 'blue', 'coast'].includes(category) || !amount) continue;
    S.addRP(nation, amount, category);
    restoredTreeRP += amount;
  }
  if (restoredTreeRP < earnRP) S.addRP(recoveryNation, earnRP - restoredTreeRP, VEH[record.vehicleName]?.cat || 'army');
  S.lastBattleRecoveryId = recoveryId;
  S.save();

  // Keep the local recovery record until the cloud confirms the reward save.
  void flushCloudProfileSave().then((saved) => {
    if (saved) clearBattleRecovery(recoveryId);
  }).catch(() => {});

  const wave = Math.max(0, Math.min(100000, Math.floor(Number(record.wave) || 0)));
  const resultText = record.multiplayer
    ? 'You earned ' + fmt(earnSL) + ' SL and ' + fmt(earnRP) + ' RP (' + kills + ' multiplayer kills).'
    : 'You earned ' + fmt(earnSL) + ' SL and ' + fmt(earnRP) + ' RP (' + kills + ' kills, wave ' + wave + ').';
  recoveredBattleNotice = { title: 'Battle results', text: resultText };
}
restoreInterruptedBattleProgress();
if (!S.named && S.name === 'Commander') {
  S.name = ACTIVE_ACCOUNT.displayName;
  S.save();
}
const hangar = new Hangar(RN);
const battle = new Battle(RN);
battle.localPlayerName = ACTIVE_ACCOUNT.displayName;

function clearBattleRecovery(expectedId = null) {
  try {
    if (expectedId) {
      const current = JSON.parse(localStorage.getItem(BATTLE_RECOVERY_KEY) || 'null');
      if (!current || String(current.id) !== String(expectedId)) return;
    }
    localStorage.removeItem(BATTLE_RECOVERY_KEY);
  } catch (_) {}
}

function storeBattleRecovery() {
  if (!battle || !battle.active || !battle.pl || battle.test || !battle.recoveryId) return;
  const record = {
    id: String(battle.recoveryId),
    vehicleName: String(battle.pl.name || ''),
    kills: Math.max(0, Math.floor(Number(battle.kills) || 0)),
    earnSL: Math.max(0, Math.floor(Number(battle.earnSL) || 0)),
    earnRP: Math.max(0, Math.floor(Number(battle.earnRP) || 0)),
    earnRPByTree: battle.earnRPByTree && typeof battle.earnRPByTree === 'object' ? { ...battle.earnRPByTree } : {},
    wave: Math.max(0, Math.floor(Number(battle.wave) || 0)),
    multiplayer: !!battle.networkMode,
    savedAt: Date.now()
  };
  // Preserve a banked record while its cloud save is still being confirmed.
  if (!record.earnSL && !record.earnRP && String(S.lastBattleRecoveryId || '') === record.id) return;
  if (!record.kills && !record.earnSL && !record.earnRP) {
    clearBattleRecovery(record.id);
    return;
  }
  try { localStorage.setItem(BATTLE_RECOVERY_KEY, JSON.stringify(record)); } catch (_) {}
}
battle.onProgress = storeBattleRecovery;
addEventListener('pagehide', storeBattleRecovery);
addEventListener('beforeunload', storeBattleRecovery);
addEventListener('error', storeBattleRecovery);
addEventListener('unhandledrejection', storeBattleRecovery);
let activeLobbyState = null;
const multiplayer = initMultiplayer({
  userId: ACTIVE_ACCOUNT.userId,
  playerName: ACTIVE_ACCOUNT.displayName,
  getSelectedBattleMode: () => selectedBattleMode,
  getBattleSelection: () => ({ domain: selectedBattleDomain, mode: selectedBattleMode }),
  onLobbyChange: (lobbyState) => {
    activeLobbyState = lobbyState;
    if (typeof mode !== 'undefined' && mode === 'hangar') {
      if (lobbyState && !lobbyState.isHost && isOnline1v1Mode(lobbyState.battleMode)) {
        // Keep the Host's selected Ground/Air 1 vs 1 domain after it arrives over the lobby channel.
        selectedBattleDomain = selectedBattleDomain === 'air' || S.preset?.cat === 'air' ? 'air' : 'ground';
        selectedBattleMode = lobbyState.battleMode;
        selectedBattleRules = 'realistic';
      }
      renderTop();
      renderInfo();
    }
  },
  createStartPayload: () => {
    const domain = selectedBattleDomain === 'air' ? 'air' : 'ground';
    const vehicleName = domain === 'air'
      ? multiplayerAirVehicleForOnlineMatch()
      : multiplayerGroundVehicleForOnlineMatch();
    if (!vehicleName) {
      throw new Error(domain === 'air'
        ? 'Choose an aircraft or helicopter in an Aviation preset before starting Online Air · 1 vs 1.'
        : 'Choose a ground vehicle in your Army preset before starting Online · 1 vs 1.');
    }
    return {
      domain,
      mapId: battle.mapForVehicle(vehicleName, domain),
      vehicleName,
      playerName: ACTIVE_ACCOUNT.displayName,
      playerVehiclesRemaining: S.preset.slots.filter((name) => name && VEH[name] && (domain === 'air' ? isAir(name) : !isAir(name))).length,
      rules: 'realistic',
      battleModeId: selectedBattleMode,
      matchType: activeLobbyState?.matchType || 'friend'
    };
  },
  onStartMatch: enterMultiplayerBattle,
  onMatchMessage: handleMultiplayerMessage,
  onLeaveMatch: leaveMultiplayerBattle,
  onLeaveTeamForBattle: leaveTeamAndStartBattle,
  onConfirmLeaveTeam: (destination) => confirmLeaveMultiplayerTeam(destination),
  onCancelJoining: returnToHangarAfterJoinCancel
});
const deployCam = new THREE.PerspectiveCamera(52, 1, .5, 24000);
battle.deployCamera = deployCam;
let deployOrbit = -Math.PI / 4;
let deployCameraView = { centerX: 0, centerZ: 0, span: 340 };
let deployCameraWide = false;
function updateDeployCamera(dt = 0) {
  const view = deployCameraView || { centerX: 0, centerZ: 0, span: MAP_SPAN || 340 };
  const span = Math.max(340, view.span || MAP_SPAN || 340);
  // A plane in a Tank Battle gets a wider orbit centred between the battlefield and runway.
  const radius = deployCameraWide ? span * .88 : (span > 1000 ? 250 : 108);
  const targetY = 1.5;
  deployOrbit = (deployOrbit + dt * .14) % (Math.PI * 2);
  deployCam.fov = deployCameraWide ? 48 : 46;
  deployCam.aspect = VW / Math.max(1, VH);
  deployCam.near = .5;
  deployCam.far = Math.max(5000, span * 5);
  // Height equals horizontal radius: keep the 45-degree downward view while showing the whole airfield.
  deployCam.position.set(view.centerX + Math.cos(deployOrbit) * radius, targetY + radius, view.centerZ + Math.sin(deployOrbit) * radius);
  deployCam.lookAt(view.centerX, targetY, view.centerZ);
  deployCam.updateProjectionMatrix();
}
function applyGraphicsQuality(level, persist = true) {
  const q = GRAPHICS[level] || GRAPHICS.high;
  graphicsQuality = GRAPHICS[level] ? level : 'high';
  battle.graphicsQuality = graphicsQuality;
  setTerrainQuality(graphicsQuality);
  adaptiveRenderScale = q.renderScale;
  slowRenderWindows = 0;
  fastRenderWindows = 0;
  applyRendererScale(adaptiveRenderScale);
  RN.shadowMap.enabled = q.shadows;
  RN.shadowMap.type = q.shadowType;
  RN.shadowMap.autoUpdate = q.shadows;
  // Disable every shadow path on Low, not only the renderer's shadow-map pass.
  // Keep each object's original flags so Medium/High/Ultra can restore them.
  const shadowDefaults = applyGraphicsQuality.shadowDefaults || (applyGraphicsQuality.shadowDefaults = new WeakMap());
  for (const scene of [hangar.scene, battle.scene]) {
    scene.traverse((obj) => {
      if (obj.isMesh || obj.isLight) {
        let original = shadowDefaults.get(obj);
        if (!original) {
          original = { castShadow: !!obj.castShadow, receiveShadow: !!obj.receiveShadow };
          shadowDefaults.set(obj, original);
        }
        obj.castShadow = q.shadows && original.castShadow;
        if (obj.isMesh) obj.receiveShadow = q.shadows && original.receiveShadow;
      }
      if (!obj.isLight || !obj.shadow) return;
      if (q.shadows) obj.shadow.mapSize.set(q.shadowSize, q.shadowSize);
      if (obj.shadow.map) { obj.shadow.map.dispose(); obj.shadow.map = null; }
      obj.shadow.needsUpdate = q.shadows && obj.castShadow;
    });
  }
  resize();
  if (persist) { try { localStorage.setItem(GRAPHICS_KEY, graphicsQuality); } catch (_) {} }
  const select = $('qualitySelect');
  if (select) select.value = graphicsQuality;
  const pauseSelect = $('pQualitySelect');
  if (pauseSelect) pauseSelect.value = graphicsQuality;
}
function applyEnvironmentRenderMode(mode, persist = true) {
  environmentRenderMode = mode === 'bubble' ? 'bubble' : 'chunks';
  // The terrain mesh layout is selected when the next battlefield is built.
  // Do not pretend that changing this dropdown can rebuild an active map in-place.
  if (!battle.active) setEnvironmentBubbleEnabled(environmentRenderMode === 'bubble');
  if (persist) {
    try { localStorage.setItem(ENVIRONMENT_RENDER_MODE_KEY, environmentRenderMode); } catch (_) {}
  }
  const select = $('renderModeSelect');
  if (select) select.value = environmentRenderMode;
  const pauseSelect = $('pRenderModeSelect');
  if (pauseSelect) pauseSelect.value = environmentRenderMode;
  if (battle.active) battle.say('World rendering will change next battle.', 2, true);
}
applyGraphicsQuality(graphicsQuality, false);
applyEnvironmentRenderMode(environmentRenderMode, false);
 if (location.hash === '#debug') { window.__battle = battle; window.__start = (n) => startBattle(n, { test: true }); window.__match = (n) => { match = { preset: S.N.cur, started: true }; dead.clear(); startBattle(n, {}); }; }
let mode = 'hangar', sel = null, assign = false, catView = null, treeCat = 'army', treeOpen = false;
let dead = new Set(); let match = null;
let mpFreePlayRoot = null;
let mp3d = null;
let mpDriveKeys = Object.create(null);

function firstMultiplayerVehicle() {
  const slots = S.preset && S.preset.slots;
  if (Array.isArray(slots)) {
    for (const name of slots) if (name && VEH[name]) return name;
  }
  const owned = S.N && S.N.owned;
  if (Array.isArray(owned)) {
    for (const name of owned) if (name && VEH[name]) return name;
  }
  return null;
}

function multiplayerVehicleForActivePreset() {
  const slots = Array.isArray(S.preset && S.preset.slots) ? S.preset.slots : [];
  const airPreset = S.preset && S.preset.cat === 'air';

  if (airPreset) {
    // An aircraft deliberately selected by the player takes priority.
    if (sel && VEH[sel] && VEH[sel].plane) return sel;
    const presetAircraft = slots.find((name) => name && VEH[name] && VEH[name].plane);
    if (presetAircraft) return presetAircraft;
    const ownedAircraft = (S.N && Array.isArray(S.N.owned) ? S.N.owned : [])
      .find((name) => name && VEH[name] && VEH[name].plane);
    return ownedAircraft || null;
  }

  // Do not carry a stale aircraft selection into a ground preset, or a stale tank into an air preset.
  if (sel && VEH[sel] && !VEH[sel].plane) return sel;
  const presetGroundVehicle = slots.find((name) => name && VEH[name] && !VEH[name].plane);
  if (presetGroundVehicle) return presetGroundVehicle;

  const ownedGroundVehicle = (S.N && Array.isArray(S.N.owned) ? S.N.owned : [])
    .find((name) => name && VEH[name] && !VEH[name].plane);
  return ownedGroundVehicle || firstMultiplayerVehicle();
}

function multiplayerGroundVehicleForOnlineMatch() {
  const isGroundVehicle = (name) => Boolean(name && VEH[name] && VEH[name].cat === 'army' && !isAir(name));
  const presets = S.N && Array.isArray(S.N.presets) ? S.N.presets : [];
  let presetIndex = Number.isInteger(S.N.cur) ? S.N.cur : 0;
  let preset = presets[presetIndex];

  if (!preset || preset.cat !== 'army' || !Array.isArray(preset.slots) || !preset.slots.some(isGroundVehicle)) {
    presetIndex = presets.findIndex((item) =>
      item && item.cat === 'army' && Array.isArray(item.slots) && item.slots.some(isGroundVehicle)
    );
  }
  if (presetIndex < 0) return null;

  if (S.N.cur !== presetIndex) {
    S.N.cur = presetIndex;
    // Online matchmaking can move the player to an Army preset automatically.
    // Remember the chosen 1 vs 1 mode on that preset as well.
    if (isOnline1v1Mode(selectedBattleMode)) S.preset.lastBattleMode = selectedBattleMode;
    S.save();
    catView = 'army';
  }

  const slots = Array.isArray(S.preset && S.preset.slots) ? S.preset.slots : [];
  const vehicleName = sel && slots.includes(sel) && isGroundVehicle(sel)
    ? sel
    : slots.find(isGroundVehicle);
  if (!vehicleName) return null;
  if (sel !== vehicleName) display(vehicleName);
  return vehicleName;
}



function multiplayerAirVehicleForOnlineMatch() {
  const presets = S.N && Array.isArray(S.N.presets) ? S.N.presets : [];
  const hasAirVehicle = (preset) => Boolean(
    preset && Array.isArray(preset.slots) && preset.slots.some((name) => name && VEH[name] && isAir(name))
  );
  let presetIndex = Number.isInteger(S.N.cur) ? S.N.cur : 0;

  if (!hasAirVehicle(presets[presetIndex])) {
    presetIndex = presets.findIndex((preset) => preset && preset.cat === 'air' && hasAirVehicle(preset));
    if (presetIndex < 0) presetIndex = presets.findIndex(hasAirVehicle);
  }
  if (presetIndex < 0) return null;

  if (S.N.cur !== presetIndex) {
    S.N.cur = presetIndex;
    S.save();
    catView = S.preset.cat;
  }

  const slots = Array.isArray(S.preset && S.preset.slots) ? S.preset.slots : [];
  const vehicleName = sel && slots.includes(sel) && isAir(sel)
    ? sel
    : slots.find((name) => name && VEH[name] && isAir(name));
  if (!vehicleName) return null;
  if (sel !== vehicleName) display(vehicleName);
  return vehicleName;
}

// ───────────── thumbnails (rendered from the real models) ─────────────
const thumbs = {};
let TR, TS, TC;

// A simple 2D thumbnail keeps a research tile visible even when WebGL or a
// particular vehicle's 3D preview fails. Bosvark is drawn as a six-wheel truck
// with a cab, a flatbed and an open-top cargo box; this is only a UI thumbnail.
function fallbackThumb(n) {
  const c = document.createElement('canvas'); c.width = 192; c.height = 96;
  const g = c.getContext('2d');
  if (!g) return '';
  g.fillStyle = '#17212a'; g.fillRect(0, 0, 192, 96);
  g.fillStyle = '#26343d'; g.fillRect(4, 4, 184, 88);
  g.strokeStyle = '#586975'; g.lineWidth = 1; g.strokeRect(4.5, 4.5, 183, 87);
  g.fillStyle = '#75836a'; g.strokeStyle = '#b3bd9c'; g.lineWidth = 1.5;
  if (n === 'Bosvark AA') {
    // Truck side silhouette: cab at the front, long flat deck, open box on it.
    g.fillRect(28, 55, 139, 8);
    g.fillRect(25, 48, 97, 8);
    g.fillRect(119, 35, 43, 23);
    g.fillRect(132, 25, 30, 18);
    g.fillStyle = '#263b48'; g.fillRect(137, 28, 20, 11);
    g.fillStyle = '#69795d'; g.fillRect(43, 39, 68, 12);
    g.fillStyle = '#26343b'; g.fillRect(47, 41, 60, 7);
    g.strokeStyle = '#aab69a'; g.strokeRect(42.5, 38.5, 69, 13);
    g.fillStyle = '#b9c2a1';
    [48, 99, 151].forEach((x) => { g.beginPath(); g.arc(x, 67, 10, 0, Math.PI * 2); g.fill(); });
    g.fillStyle = '#20272b';
    [48, 99, 151].forEach((x) => { g.beginPath(); g.arc(x, 67, 5, 0, Math.PI * 2); g.fill(); });
  } else {
    g.fillRect(34, 48, 124, 17);
    g.fillRect(65, 30, 65, 20);
    g.fillStyle = '#263b48'; g.fillRect(76, 33, 42, 8);
    g.fillStyle = '#b9c2a1';
    [54, 83, 111, 140].forEach((x) => { g.beginPath(); g.arc(x, 68, 9, 0, Math.PI * 2); g.fill(); });
    g.fillStyle = '#20272b';
    [54, 83, 111, 140].forEach((x) => { g.beginPath(); g.arc(x, 68, 4, 0, Math.PI * 2); g.fill(); });
  }
  return c.toDataURL('image/png');
}

const thumbJobs = new Set();
const thumbReady = new Set();
function renderVehicleThumb(n) {
  let v = null;
  try {
    if (!TR) {
      TR = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
      TR.setSize(192, 96); TR.toneMapping = THREE.ACESFilmicToneMapping;
      TS = new THREE.Scene();
      TS.add(new THREE.HemisphereLight(0xffffff, 0x555555, 2));
      const d = new THREE.DirectionalLight(0xffffff, 2); d.position.set(-3, 5, 4); TS.add(d);
      TC = new THREE.PerspectiveCamera(30, 2, .1, 200);
    }
    v = buildVehicle(n, 0);
    if (v.spec?.plane && Number.isFinite(v.root.userData.restPitch)) {
      v.root.quaternion.setFromAxisAngle(new THREE.Vector3(1, 0, 0), -v.root.userData.restPitch);
      v.root.updateMatrixWorld(true);
    }
    TS.add(v.root);
    const box = new THREE.Box3().setFromObject(v.root), center = box.getCenter(new THREE.Vector3()), size = box.getSize(new THREE.Vector3()).length();
    TC.position.set(center.x - size * .95, center.y + size * .35, center.z + size * .95); TC.lookAt(center);
    TR.render(TS, TC);
    thumbs[n] = TR.domElement.toDataURL();
    thumbReady.add(n);
    document.querySelectorAll('img[data-vehicle-thumb]').forEach((img) => {
      if (img.dataset.vehicleThumb === n) img.src = thumbs[n];
    });
    return thumbs[n];
  } catch (err) {
    console.warn('Vehicle thumbnail failed for ' + n + '; using a canvas fallback.', err);
    thumbs[n] = fallbackThumb(n);
    thumbReady.add(n);
    return thumbs[n];
  } finally {
    if (v?.root?.parent === TS) TS.remove(v.root);
  }
}

function thumb(n) {
  if (!thumbs[n]) thumbs[n] = fallbackThumb(n);
  // The deploy list must respond immediately. Build detailed 3D thumbnails only
  // while the player is in the hangar and the browser has idle time available.
  if (!thumbReady.has(n) && mode === 'hangar' && !thumbJobs.has(n)) {
    thumbJobs.add(n);
    const render = () => {
      if (mode !== 'hangar') { thumbJobs.delete(n); return; }
      try { renderVehicleThumb(n); } finally { thumbJobs.delete(n); }
    };
    if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(render, { timeout: 1800 });
    else window.setTimeout(render, 350);
  }
  return thumbs[n];
}

// ───────────── modal helpers ─────────────
function modal({ title, text = '', input, options, ok = 'OK', cancel = 'Cancel' }) {
  return new Promise((res) => {
    $('mTitle').textContent = title; $('mBody').innerHTML = text;
    const I = $('mInput'), Se = $('mSelect');
    I.style.display = input != null ? 'block' : 'none'; I.value = input || '';
    Se.style.display = options ? 'block' : 'none'; if (options) Se.innerHTML = options.map(([v, t]) => '<option value="' + v + '">' + t + '</option>').join('');
    $('mOk').textContent = ok; $('mCancel').style.display = cancel ? '' : 'none'; $('mCancel').textContent = cancel || '';
    $('modal').style.display = 'flex'; if (input != null) setTimeout(() => I.focus(), 30);
    const done = (v) => { $('modal').style.display = 'none'; $('mOk').onclick = $('mCancel').onclick = I.onkeydown = null; res(v); };
    $('mOk').onclick = () => done(input != null ? (I.value.trim() || null) : options ? Se.value : true);
    $('mCancel').onclick = () => done(null);
    I.onkeydown = (e) => { if (e.key === 'Enter') $('mOk').click(); if (e.key === 'Escape') $('mCancel').click(); e.stopPropagation(); };
  });
}
const flash = (t) => modal({ title: t.title || 'Notice', text: t.text || t, cancel: null });
const CONTROLS = `<b>Ground vehicles</b>
<kbd>W</kbd>/<kbd>S</kbd> throttle & brake/reverse · <kbd>A</kbd>/<kbd>D</kbd> steer
Mouse aims the turret · <kbd>LMB</kbd>/<kbd>Space</kbd> fire · <kbd>RMB</kbd>/<kbd>Shift</kbd> gunner sight
<kbd>1</kbd>-<kbd>4</kbd> pick shell · <kbd>Ctrl</kbd> missiles · <kbd>F</kbd> start/stop repair · <kbd>6</kbd> extinguish
Aircraft fire all mounted gun calibres together (including 7.62 mm). Land at your own airfield to repair and rearm.
<kbd>M</kbd> full battlefield map · <kbd>Esc</kbd> pause

<b>Helicopter</b>: <kbd>W</kbd>/<kbd>S</kbd> forward/back, <kbd>A</kbd>/<kbd>D</kbd> yaw, <kbd>E</kbd>/<kbd>Q</kbd> climb/descend, mouse aims the chin gun.
<b>Aircraft</b>: mouse points where to fly, <kbd>W</kbd>/<kbd>S</kbd> throttle, <kbd>A</kbd>/<kbd>D</kbd> roll, <kbd>Q</kbd>/<kbd>E</kbd> rudder.

When the engine is destroyed you coast and slow down, you cannot speed up again, and once you brake to a stop you stay there until you repair it.
Damage is remembered: a damaged track or wheel breaks with the next hit. The bottom-right diagram shows your vehicle from above.

<b>Hangar</b>: drag to rotate. Double-click the vehicle to inspect it in Armor or X-Ray mode.`;

// ───────────── hangar UI ─────────────
function curCamo(n) { return S.N.camo[n] || 0; }

const deployMapPreviewCache = new Map();
const deployMapPreviewAsyncCache = new Map();
function deployMapPreviewKey(id, px, showAirfield) {
  return String(id) + ':' + String(px) + ':' + (showAirfield ? 'airfield' : 'ground');
}
function cachedDeployMapPreview(id, px, showAirfield = false) {
  const key = deployMapPreviewKey(id, px, showAirfield);
  if (!deployMapPreviewCache.has(key)) {
    deployMapPreviewCache.set(key, mapPreview(id, px, showAirfield));
  }
  return deployMapPreviewCache.get(key);
}
function cachedDeployMapPreviewAsync(id, px, showAirfield = false) {
  const key = deployMapPreviewKey(id, px, showAirfield);
  if (deployMapPreviewCache.has(key)) return Promise.resolve(deployMapPreviewCache.get(key));
  if (!deployMapPreviewAsyncCache.has(key)) {
    const pending = mapPreviewAsync(id, px, showAirfield).then((canvas) => {
      deployMapPreviewCache.set(key, canvas);
      deployMapPreviewAsyncCache.delete(key);
      return canvas;
    }).catch((error) => {
      deployMapPreviewAsyncCache.delete(key);
      throw error;
    });
    deployMapPreviewAsyncCache.set(key, pending);
  }
  return deployMapPreviewAsyncCache.get(key);
}
function display(n) {
  if (!VEH[n]) return;
  sel = n; hangar.camo = curCamo(n);
  try {
    hangar.show(n, curCamo(n));
  } catch (err) {
    console.error('Could not load hangar model for ' + n, err);
    flash({ title: 'Model could not be loaded', text: n + ': ' + (err && err.message ? err.message : String(err)) });
  }
  renderAll();
}
function renderAll() { renderTop(); renderInfo(); renderSlots(); renderPresetBar(); renderRight(); if (treeOpen) renderTree(); }

let selectedBattleDomain = S.preset.cat === 'air' ? 'air' : 'ground';
let selectedBattleRules = selectedBattleDomain === 'air' ? 'wave' : 'realistic';
let selectedBattleMode = selectedBattleDomain === 'air' ? 'air-arcade' : 'ground-arcade';

function defaultBattleModeForPreset(preset) {
  return preset && preset.cat === 'air' ? 'air-arcade' : 'ground-arcade';
}
function battleModeFitsPreset(preset, modeId) {
  const airModes = ['air-arcade', 'air-realistic', 'online-1v1-arcade', 'online-1v1-realistic'];
  const groundModes = [
    'ground-arcade', 'ground-realistic', 'ground-wave',
    'online-1v1-arcade', 'online-1v1-realistic', 'online-pvp'
  ];
  return (preset && preset.cat === 'air' ? airModes : groundModes).includes(modeId);
}
function restoreBattleSelectionForPreset(preset = S.preset) {
  selectedBattleDomain = preset && preset.cat === 'air' ? 'air' : 'ground';
  const remembered = preset && preset.lastBattleMode;
  selectedBattleMode = battleModeFitsPreset(preset, remembered)
    ? remembered
    : defaultBattleModeForPreset(preset);
  selectedBattleRules = rulesForBattleMode(selectedBattleMode);
}
function saveBattleSelectionForPreset() {
  const preset = S.preset;
  if (!preset || !battleModeFitsPreset(preset, selectedBattleMode)) return;
  preset.lastBattleMode = selectedBattleMode;
  S.save();
}
// Load the remembered mode for the currently selected preset at startup.
restoreBattleSelectionForPreset();

function isOnline1v1Mode(modeId) {
  return modeId === 'online-1v1-arcade' || modeId === 'online-1v1-realistic';
}
function rulesForBattleMode(modeId) {
  return modeId === 'ground-wave' || modeId === 'air-arcade' ? 'wave' : 'realistic';
}
function battleModeOptions() {
  if (selectedBattleDomain === 'air') return [
    { id: 'air-arcade', label: 'Air Arcade Battles' },
    { id: 'air-realistic', label: 'Air Realistic Battles · Coming Later', disabled: true },
    { id: 'online-1v1-arcade', label: 'Online Air · 1 vs 1 Arcade' },
    { id: 'online-1v1-realistic', label: 'Online Air · 1 vs 1 Realistic' }
  ];
  return [
    { id: 'ground-arcade', label: 'Ground Arcade Battles' },
    { id: 'ground-realistic', label: 'Ground Realistic Battles' },
    { id: 'ground-wave', label: 'Wave Mode' },
    { id: 'online-1v1-arcade', label: 'Online · 1 vs 1 Arcade' },
    { id: 'online-1v1-realistic', label: 'Online · 1 vs 1 Realistic' },
    { id: 'online-pvp', label: 'Online · Players vs Players · Coming Later', disabled: true }
  ];
}
function closeBattleModeMenu() {
  const menu = $('battleModeMenu');
  if (menu) menu.hidden = true;
  const picker = $('modePicker');
  if (picker) picker.setAttribute('aria-expanded', 'false');
  const typeMenu = $('battleTypeMenu');
  if (typeMenu) typeMenu.hidden = true;
  const typePicker = $('battleTypePicker');
  if (typePicker) typePicker.setAttribute('aria-expanded', 'false');
}
function renderBattleSelectors() {
  const team = multiplayer.getLobbyState();
  const hostCanChoose = !team || (team.isHost && team.matchType !== 'random');
  $('modePicker').textContent = selectedBattleDomain.toUpperCase() + ' ▾';
  $('modePicker').disabled = !hostCanChoose;
  $('modePicker').title = hostCanChoose ? 'Choose Ground, Air or Naval' : 'Only the Host can change the battle mode';
  $('battleModeMenu').querySelectorAll('[data-domain]').forEach((option) => {
    option.disabled = !hostCanChoose || option.dataset.domain === 'naval';
    option.setAttribute('aria-checked', option.dataset.domain === selectedBattleDomain ? 'true' : 'false');
  });
  const options = battleModeOptions();
  const selected = options.find((option) => option.id === selectedBattleMode) || options[0];
  $('battleTypePicker').textContent = selected.label.toUpperCase() + ' ▾';
  $('battleTypePicker').disabled = selectedBattleDomain === 'naval' || !hostCanChoose;
  $('battleTypePicker').title = hostCanChoose ? 'Choose the battle mode' : 'Only the Host can change the battle mode';
  $('battleTypeMenu').innerHTML = options.map((option) =>
    '<button type="button" role="menuitemradio" data-battle-mode="' + option.id + '"' +
      (option.disabled || !hostCanChoose ? ' disabled aria-disabled="true"' : '') +
      ' aria-checked="' + (option.id === selectedBattleMode ? 'true' : 'false') + '">' +
      option.label + '</button>'
  ).join('');
}
function broadcastBattleSelection() {
  const team = multiplayer.getLobbyState();
  if (!team || !team.isHost) return;
  if (isOnline1v1Mode(selectedBattleMode)) {
    void multiplayer.setLobbyBattleMode(selectedBattleMode).catch((error) => {
      console.warn('Could not save the squad battle mode:', error);
    });
  }
  void multiplayer.sendMatchMessage({
    type: 'battle-mode-selection',
    domain: selectedBattleDomain,
    mode: selectedBattleMode
  }).catch(() => {});
}
function selectBattleDomain(domain) {
  const team = multiplayer.getLobbyState();
  if (team && !team.isHost) return;
  if (domain !== 'ground' && domain !== 'air') return;
  void multiplayer.cancelMatchmaking(true);
  const presetCategory = domain === 'air' ? 'air' : 'army';
  const presetIndex = S.N.presets.findIndex((preset) => preset.cat === presetCategory);
  if (presetIndex < 0) {
    flash({ title: 'Preset unavailable', text: 'Create an ' + (domain === 'air' ? 'Aviation' : 'Army') + ' preset before entering this battle type.' });
    restoreBattleSelectionForPreset(S.preset);
    renderTop();
    return;
  }
  S.N.cur = presetIndex;
  restoreBattleSelectionForPreset(S.preset);
  S.save();
  catView = presetCategory;
  broadcastBattleSelection();
  closeBattleModeMenu();
  const firstVehicle = S.preset.slots.find(Boolean);
  if (firstVehicle) display(firstVehicle);
  else renderAll();
}
function renderTop() {
  $('pname').textContent = '- ' + S.name + ' -'; $('lvl').textContent = S.level();
  $('sl').textContent = fmt(S.sl);
  const N = S.N;
  const categoryFreeRP = Object.values(N.freeByCat || {}).reduce((sum, value) => sum + Math.max(0, Number(value) || 0), 0);
  $('rpTop').textContent = fmt((N.free || 0) + categoryFreeRP);
  const p = S.preset;
  renderBattleSelectors();
  $('toBattle').disabled = !p.slots.some(Boolean) || selectedBattleDomain === 'naval';
  $('nats').innerHTML = NATIONS.map((n) => '<button data-n="' + n.id + '" class="' + (n.id === S.nat ? 'on' : '') + '">' + nationFlagImage(n) + ' ' + n.name + '</button>').join('');
}
$('modePicker').onclick = () => {
  const menu = $('battleModeMenu');
  const opening = menu.hidden;
  closeBattleModeMenu();
  if (opening) {
    menu.hidden = false;
    $('modePicker').setAttribute('aria-expanded', 'true');
  }
};
$('battleModeMenu').querySelectorAll('[data-domain]').forEach((option) => {
  option.onclick = () => selectBattleDomain(option.dataset.domain);
});
$('battleTypePicker').onclick = () => {
  const team = multiplayer.getLobbyState();
  if (team && !team.isHost) return;
  const menu = $('battleTypeMenu');
  const opening = menu.hidden;
  closeBattleModeMenu();
  if (opening) {
    menu.hidden = false;
    $('battleTypePicker').setAttribute('aria-expanded', 'true');
  }
};
$('battleTypeMenu').onclick = (event) => {
  const team = multiplayer.getLobbyState();
  if (team && !team.isHost) return;
  const option = event.target.closest('[data-battle-mode]');
  if (!option || option.disabled) return;
  if (!isOnline1v1Mode(option.dataset.battleMode)) void multiplayer.cancelMatchmaking(true);
  selectedBattleMode = option.dataset.battleMode;
  selectedBattleRules = rulesForBattleMode(selectedBattleMode);
  saveBattleSelectionForPreset();
  broadcastBattleSelection();
  closeBattleModeMenu();
  renderTop();
};
addEventListener('pointerdown', (e) => {
  if (!e.target.closest('#battleWrap') && !e.target.closest('#battleTypeWrap')) closeBattleModeMenu();
});
function armorStr(a) {
  const values = Array.isArray(a) ? a.slice(0, 3) : [];
  return values.length ? values.join(' / ') + ' mm' : '—';
}
function renderInfo() {
  if (!sel) { $('info').innerHTML = ''; return; }
  const V = VEH[sel], st = S.status(sel), G = V.gun, nat = NATIONS.find((x) => x.id === V.nat);
  const engine = V.engine || {};
  const ammo = Array.isArray(G.ammo) ? G.ammo : [];
  const shells = ammo.reduce((a, b) => a + (Number(b.c) || 0), 0);
  const best = Math.max(0, ...ammo.map((a) => Number(a.pen) || 0), V.sec ? Number(V.sec.pen) || 0 : 0, V.mg ? Number(V.mg.pen) || 0 : 0);
  const primaryMGOnly = !!(V.mg && V.mg.mount === 'main' && ammo.length === 0);
  const isAirVehicle = !!(V.plane || V.heli);
  const engineOutput = engine.thrust
    ? fmt(engine.thrust) + ' kN thrust'
    : engine.hp ? fmt(engine.hp) + ' hp' : '—';
  let h = '<div class="ih"><button type="button" data-info-collapse title="Hide vehicle information" aria-label="Hide vehicle information">◀</button><span>' + nationFlagImage(nat, 'nation-flag info-flag') + ' ' + sel + '</span></div><div class="sub"><span>Rank: <b>' + RANKS[V.rank] + '</b></span><span>Battle rating: <b>' + brStr(V.br) + '</b></span></div>';
  const R = (k, v) => '<div class="r"><span>' + k + ':</span><span>' + v + '</span></div>';
  const gameOnlyGround = V.gameOnlyStats && V.cat === 'army';
  if (V.gameOnlyStats && V.cat !== 'army') {
    h += '<div class="grp"><div class="w">Vehicle system</div>' +
      '<div style="color:#9fb0c0">Simplified in-game vehicle representation</div></div>';
  } else {
    h += '<div class="grp"><div class="w">Guns' +
      (gameOnlyGround ? '<span style="font-size:9px;color:#9fb0c0"> · GAME VALUES</span>' : '') + '</div>' +
      (primaryMGOnly
        ? '<div class="w">' + V.mg.name + ' (Ammo: ' + fmt(V.mg.c) + ')</div><div style="color:#9fb0c0">' + V.mg.calibre + ' · ' + V.mg.pen + ' mm penetration · Main weapon (LMB)</div>'
        : '<div class="w">' + G.name + ' (Ammo: ' + shells + ')</div>' +
          (V.sec ? '<div class="w">' + V.sec.name + ' (Ammo: ' + V.sec.c + ')</div>' : '') +
          '<div style="color:#9fb0c0">' + ammo.map((a) => a.n + ' · ' + a.pen + ' mm').join('<br>') + '</div>' +
          (V.mg ? '<div class="w">' + V.mg.name + ' (Ammo: ' + fmt(V.mg.c) + ')</div>' +
            '<div style="color:#9fb0c0">' + V.mg.calibre + ' · ' + V.mg.pen + ' mm penetration</div>' : '')) +
      (gameOnlyGround && V.armamentNote ? '<div style="color:#9fb0c0;font-size:10px">' + V.armamentNote + '</div>' : '') +
      '</div>';
  }
  if (V.gameOnlyStats && V.cat !== 'army') {
    h += '<div class="grp">' +
      R('Turret movement', V.trav + ' °/s') +
      R('Vehicle system cooldown', G.reload + ' s') +
      R('Elevation range', G.dep[0] + ' / ' + G.dep[1] + '°') +
      '</div>' +
      '<div class="grp">' +
      R('Hull shield rating', V.armor.h[0]) +
      R('Turret shield rating', V.armor.t[0]) +
      R('System strength', best) +
      '</div>' +
      '<div class="grp">' +
      R('Crew', (V.crew || []).length) +
      R('Weight class', V.mass) +
      R('Power rating', engine.hp) +
      R('Top speed', V.vmax + ' km/h') +
      R('Type', V.type + ' · ' + V.year) +
      '</div>';
  } else {
    if (isAirVehicle) {
      const airDetails = [
        R('Max speed', V.vmax + ' km/h'),
        V.plane ? R('Stall speed', V.vstall + ' km/h') : '',
        R('Power unit', engine.name || '—'),
        R('Engine output', engineOutput),
        R('Fuel', (V.fuel || 0) + ' L'),
        V.plane && V.m && V.m.wing ? R('Wingspan', Number(V.m.wing.span).toFixed(1) + ' m') : '',
        V.plane && V.m ? R('Length', Number(V.m.len).toFixed(1) + ' m') : '',
        V.heli && V.m && V.m.rotor ? R('Main rotor diameter', Number(V.m.rotor.r * 2).toFixed(1) + ' m') : '',
        V.armor && V.armor.h ? R(V.heli ? 'Cabin protection' : 'Fuselage protection', armorStr(V.armor.h)) : '',
        R('Max penetration', best + ' mm')
      ].join('');
      h += '<div class="grp">' + airDetails + '</div>';
    } else {
      h += '<div class="grp">' + R('Turret rotation speed', V.trav + ' °/s') + R('Vertical guidance', G.dep[0] + ' / ' + G.dep[1] + '°') + R('Reloading rate', primaryMGOnly
          ? fmt(V.mg.rof || 12) + ' rounds/s'
          : (G.mag ? G.reload + ' s (' + (V.name === 'Cactus' ? 'magazine' : 'belt') + ' of ' + G.mag + ')' : G.reload + ' s')) + '</div>';
      h += '<div class="grp">' +
        R('Hull armor', armorStr(V.armor && V.armor.h)) +
        R('Turret armor', armorStr(V.armor && V.armor.t)) +
        R('Max penetration', best + ' mm') +
        '</div>';
    }
    h += '<div class="grp">' +
      R('Crew', (V.crew || []).length + ' (' + (V.crew || []).join(', ') + ')') +
      R('Mass', V.mass + ' t') +
      (isAirVehicle ? '' : R('Engine power', engineOutput)) +
      (isAirVehicle ? '' : R('Max speed', V.vmax + ' / ' + V.vrev + ' km/h')) +
      R('Type', V.type + ' · ' + V.year) +
      '</div>';
  }
  h += '<div class="desc">' + V.desc + '</div>';
  h += '<div class="foot"><div class="views"><button data-view="off">◻ Off</button><button data-view="armor">⬢ Armor</button><button data-view="xray">◎ X-Ray</button></div>';
  const req = S.requirement(sel);
  if (st === 'owned') {
    const inP = S.preset.slots.includes(sel), fits = S.fits(S.preset, sel);
    h += '<button class="act green" id="addSlot" ' + (!fits ? 'disabled' : '') + '>' + (inP ? '⇄ Move to another slot' : fits ? '➕ Put in a slot of "' + S.preset.name + '"' : 'Does not fit the "' + S.preset.name + '" preset') + '</button>';
  } else if (st === 'buy') h += '<button class="act gold" id="buyV">🪙 Purchase vehicle</button>';
  else if (st === 'locked') h += '<button class="act" disabled>🔒 Research ' + req.text + ' first</button>';
  else {
    const have = S.nations[V.nat].rp[sel] || 0;
    h += '<button class="act' + (st === 'researching' ? ' gold' : '') + '" id="resV">' + (st === 'researching' ? '🔬 Researching… ' : '🔬 Research ') + fmt(have) + ' / ' + fmt(V.rp) + ' RP</button><div class="bar" style="margin:4px 8px"><i style="width:' + (have / V.rp * 100) + '%"></i></div>';
  }
  if (V.parent) h += '<div class="desc" style="font-style:normal">Requires: ' + V.parent + (S.researched(V.parent) ? ' ✓' : '') + '</div>';
  h += '<button class="act" id="testD">🎯 Test drive</button>';
  h += '</div>';
  $('info').innerHTML = h;
}
function renderRight() {
  const N = S.N;
  const category = treeOpen ? treeCat : (sel && VEH[sel] ? VEH[sel].cat : treeCat);
  const t = N.targets && N.targets[category]
    ? N.targets[category]
    : N.target && VEH[N.target]?.cat === category ? N.target : null;
  const free = Math.max(0, Number(N.freeByCat && N.freeByCat[category]) || 0) + Math.max(0, Number(N.free) || 0);
  const categoryName = CATS.find((item) => item.id === category)?.name || category;
  let h = '<h4>Research · ' + categoryName + '</h4>';
  if (t && !S.owns(t) && !S.requirement(t).ok) {
    h += '<div style="color:#9fb0c0">' + t + ' is locked – research ' + S.requirement(t).text + ' first.</div>';
  } else if (t && !S.owns(t) && !S.researched(t)) {
    const have = N.rp[t] || 0;
    h += '<div><b>' + t + '</b></div><div class="bar"><i style="width:' + (have / VEH[t].rp * 100) + '%"></i></div><div style="color:#9fb0c0">' + fmt(have) + ' / ' + fmt(VEH[t].rp) + ' RP · earned with ' + categoryName + ' vehicles</div>';
  } else if (t && S.owns(t)) {
    h += '<div style="color:#9fb0c0">' + t + ' is already owned.</div>';
  } else {
    h += '<div style="color:#9fb0c0">' + (t ? t + ' is researched – buy it in the tree.' : 'Nothing selected. Open ︽ Research ︽ and pick the next vehicle in this tree.') + '</div>' + (free ? '<div style="color:#fde68a">Unspent in this tree: ' + fmt(free) + ' RP</div>' : '');
  }
  $('resCard').innerHTML = h;
  if (!sel) return;
  const owned = S.owns(sel);
  $('camoCard').innerHTML = '<h4>Camouflage</h4><div class="camos">' + CAMO.map((c, i) => {
    const has = i === 0 || S.N.camoOwned.includes(sel + ':' + i), bg = c.a ? (c.pat ? 'linear-gradient(135deg,#' + hex(c.a) + ' 50%,#' + hex(c.b) + ' 50%)' : '#' + hex(c.a)) : '#6e6a45';
    return '<button title="' + c.n + (has ? '' : ' – 3,000 SL') + '" data-c="' + i + '" class="' + (curCamo(sel) === i ? 'on' : '') + (has ? '' : ' lock') + '" style="background:' + bg + '"></button>';
  }).join('') + '</div><div style="color:#9fb0c0;margin-top:4px">' + CAMO[curCamo(sel)].n + (owned ? '' : ' · own the vehicle to buy camos') + '</div>';
}
const hex = (c) => c.toString(16).padStart(6, '0');

function renderSlots() {
  const N = S.N, p = S.preset;
  let h = '';
  for (let i = 0; i < N.slots; i++) {
    const n = p.slots[i];
    if (!n) { h += '<div class="slot empty' + (assign ? ' assign' : '') + '" data-s="' + i + '">Empty slot</div>'; continue; }
    const V = VEH[n];
    h += '<div class="slot' + (n === sel ? ' on' : '') + (assign ? ' assign' : '') + '" data-s="' + i + '"><img data-vehicle-thumb="' + n + '" src="' + thumb(n) + '"><div class="sn">' + n + '</div><div class="sb">' + brStr(V.br) + '</div><div class="sr">' + RANKS[V.rank] + ' · ' + (V.heli ? 'Heli' : V.plane ? 'Air' : V.type.split(' ').slice(-1)[0]) + '</div><button class="sx" data-x="' + i + '" title="Remove">✖</button></div>';
  }
  const pr = S.slotPrice();
  if (N.slots < MAX_SLOTS && pr != null) h += '<div class="slot buy" data-buy="1"><b>🔒 Crew slot</b>' + fmt(pr) + ' SL</div>';
  $('slots').innerHTML = h;
}
function renderPresetBar() {
  const N = S.N;
  $('cats').innerHTML = CATS.filter((c) => PRESET_CATS.includes(c.id)).map((c) => '<button data-cat="' + c.id + '" class="' + (catView === c.id ? 'on' : '') + '">' + c.name + '</button>').join('');
  $('presets').innerHTML = N.presets.map((p, i) => ({ p, i })).filter(({ p }) => !catView || p.cat === catView).map(({ p, i }) => {
    const br = S.presetBR(p);
    return '<button data-p="' + i + '" class="' + (i === N.cur ? 'on' : '') + '">' + p.name + (br ? ' · ' + brStr(br) : '') + '</button>';
  }).join('');
}

function treeThumb(n) {
  try {
    return thumb(n);
  } catch (err) {
    // A single bad 3D preview must never prevent the whole research tree opening.
    console.warn('Research tree thumbnail failed for ' + n, err);
    return '';
  }
}

function renderTree() {
  const nat = S.nat, cols = (TREE[nat] || {})[treeCat] || [];
  $('treeTabs').innerHTML = CATS.map((c) => '<button data-tc="' + c.id + '" class="' + (c.id === treeCat ? 'on' : '') + '">' + c.icon + ' ' + c.name + '</button>').join('');
  const treeNation = NATIONS.find((x) => x.id === nat);
  $('treeInfo').innerHTML = nationFlagImage(treeNation, 'nation-flag tree-flag') + ' ' + treeNation.name + ' · one active vehicle in each tree (Army, Air and Helicopters)';
  const list = Object.keys(VEH).filter((n) => VEH[n].nat === nat && VEH[n].cat === treeCat);
  if (!cols.length || !list.length) { $('treeBody').innerHTML = '<div class="tempty">No ' + CATS.find((c) => c.id === treeCat).name.toLowerCase() + ' vessels or aircraft are available for this nation yet.<br><small>The preset for it is already set up and will hold them when they are added.</small></div>'; return; }
  const ranks = [1, 2, 3, 4, 5, 6].filter((r) => r <= Math.max(4, ...list.map((n) => VEH[n].rank)));
  let h = '<div class="tgrid" style="grid-template-columns:40px repeat(' + cols.length + ', 180px)"><div></div>' + cols.map((c) => '<div class="tcolh">' + c + '</div>').join('');
  for (const r of ranks) {
    h += '<div class="trank">' + RANKS[r] + '</div>';
    cols.forEach((_, ci) => {
      const here = list.filter((n) => VEH[n].col === ci && VEH[n].rank === r);
      h += '<div class="tcell">' + here.map((n, k) => {
        const V = VEH[n], st = S.status(n), have = S.nations[nat].rp[n] || 0;
        const parent = V.parent ? VEH[V.parent] : null;
        const arrow = parent && parent.nat === nat && parent.cat === treeCat
          ? '<div class="tarrow" title="Requires ' + V.parent + '"><span></span><b>▼</b></div>'
          : '';
        const lbl = st === 'owned' ? '✓ Owned' : st === 'buy' ? 'Ready to buy' : st === 'locked' ? '🔒 needs ' + S.requirement(n).text : (st === 'researching' ? '🔬 ' : '') + fmt(have) + '/' + fmt(V.rp) + ' RP';
        const priceLabel = (V.rp > 0 ? fmt(V.rp) + ' RP' : 'Free RP') + ' · ' + (V.sl > 0 ? fmt(V.sl) + ' SL' : 'Free SL');
        const image = treeThumb(n);
        return arrow + '<div class="tv ' + st + (n === sel ? ' sel' : '') + '" data-t="' + n + '" title="' + n + '">' + (image ? '<img src="' + image + '">' : '<div style="position:absolute;left:2px;top:5px;width:64px;height:40px;display:grid;place-items:center;color:#9fb0c0;background:#141b22">◇</div>') + '<div class="n">' + n + '</div><div class="price">' + priceLabel + '</div><div class="s">' + lbl + '</div><div class="b">' + brStr(V.br) + '</div>' + (st === 'available' || st === 'researching' ? '<div class="pr" style="width:' + (have / V.rp * 100) + '%"></div>' : '') + '</div>';
      }).join('') + '</div>';
    });
  }
  $('treeBody').innerHTML = h + '</div>';
}
function setTree(o) { treeOpen = o; body.classList.toggle('tree-open', o); $('resTab').classList.toggle('on', o); if (o) renderTree(); renderRight(); }

// ───────────── hangar events ─────────────
$('resTab').onclick = () => setTree(!treeOpen);
$('treeClose').onclick = () => setTree(false);
$('treeTabs').onclick = (e) => { const c = e.target.closest('[data-tc]'); if (c) { treeCat = c.dataset.tc; renderTree(); renderRight(); } };
let treeSelectionTimer = null;
$('treeBody').onclick = (e) => {
  const t = e.target.closest('[data-t]');
  if (!t) return;
  display(t.dataset.t);
  if (treeSelectionTimer) clearTimeout(treeSelectionTimer);
  // Keep double-click research intact, then uncover the selected vehicle in the hangar.
  treeSelectionTimer = setTimeout(() => {
    treeSelectionTimer = null;
    setTree(false);
  }, 450);
};
$('treeBody').ondblclick = (e) => {
  if (treeSelectionTimer) clearTimeout(treeSelectionTimer);
  treeSelectionTimer = null;
  const t = e.target.closest('[data-t]');
  if (!t) return;
  const n = t.dataset.t, st = S.status(n);
  if (st === 'available') { S.setTarget(n); renderAll(); }
  else if (st === 'buy') $('buyV') && $('buyV').click();
  setTree(false);
};
$('nats').onclick = (e) => {
  const b = e.target.closest('[data-n]'); if (!b || b.dataset.n === S.nat) return;
  S.nat = b.dataset.n;
  restoreBattleSelectionForPreset(S.preset);
  S.save(); assign = false;
  const first = S.preset.slots.find(Boolean) || S.N.owned[0]; display(first);
};
$('slots').onclick = async (e) => {
  const x = e.target.closest('[data-x]');
  if (x) { S.preset.slots[+x.dataset.x] = null; S.save(); renderAll(); return; }
  if (e.target.closest('[data-buy]')) {
    const pr = S.slotPrice();
    if (S.sl < pr) return flash({ title: 'Not enough Silver Lions', text: 'A new crew slot for ' + NATIONS.find((n) => n.id === S.nat).name + ' costs ' + fmt(pr) + ' SL.' });
    if (await modal({ title: 'Buy crew slot', text: 'Buy a new ' + NATIONS.find((n) => n.id === S.nat).name + ' crew slot for ' + fmt(pr) + ' SL?\nEach nation has its own slots; all of its presets get the new slot.', ok: 'Buy' })) { S.buySlot(); renderAll(); }
    return;
  }
  const s = e.target.closest('[data-s]'); if (!s) return;
  const i = +s.dataset.s;
  if (assign) { assign = false; S.setSlot(i, sel); renderAll(); return; }
  if (S.preset.slots[i]) display(S.preset.slots[i]);
};
$('cats').onclick = (e) => {
  const b = e.target.closest('[data-cat]'); if (!b) return;
  catView = catView === b.dataset.cat ? null : b.dataset.cat;
  const i = S.N.presets.findIndex((p) => p.cat === catView);
  if (catView && i >= 0) { S.N.cur = i; S.save(); }
  restoreBattleSelectionForPreset(S.preset);
  treeCat = catView || treeCat;
  closeBattleModeMenu();
  renderAll();
};
$('presets').onclick = (e) => {
  const b = e.target.closest('[data-p]'); if (!b) return;
  S.N.cur = +b.dataset.p;
  restoreBattleSelectionForPreset(S.preset);
  S.save(); assign = false;
  closeBattleModeMenu();
  const f = S.preset.slots.find(Boolean); if (f) display(f); else renderAll();
};
$('presetBtn').onclick = (e) => {
  e.stopPropagation(); const m = $('presetMenu');
  m.innerHTML = '<button data-pm="new">➕ New preset…</button><button data-pm="rename">✏ Rename "' + S.preset.name + '"</button><button data-pm="clear">🧹 Empty all slots</button>' + (S.N.presets.length > 1 ? '<button data-pm="del" style="color:#fca5a5">🗑 Delete "' + S.preset.name + '"</button>' : '');
  m.style.display = m.style.display === 'flex' ? 'none' : 'flex';
};
$('presetMenu').onclick = async (e) => {
  const b = e.target.closest('[data-pm]'); if (!b) return; $('presetMenu').style.display = 'none';
  const a = b.dataset.pm;
  if (a === 'new') {
    const name = await modal({ title: 'New preset', text: 'Name your preset:', input: 'My preset ' + (S.N.presets.length + 1) }); if (!name) return;
    const cat = await modal({ title: 'Preset type', text: 'What will "' + name + '" hold?\nHelicopters have no preset of their own: put them in an Army or Aviation preset.', options: CATS.filter((c) => PRESET_CATS.includes(c.id)).map((c) => [c.id, c.name]) }); if (!cat) return;
    S.newPreset(name, cat);
  } else if (a === 'rename') { const n = await modal({ title: 'Rename preset', input: S.preset.name }); if (n) { S.preset.name = n; S.save(); } }
  else if (a === 'clear') { S.preset.slots = S.preset.slots.map(() => null); S.save(); }
  else if (a === 'del') { if (await modal({ title: 'Delete preset', text: 'Delete "' + S.preset.name + '"?', ok: 'Delete' })) { S.N.presets.splice(S.N.cur, 1); S.N.cur = 0; S.save(); } }
  restoreBattleSelectionForPreset(S.preset);
  renderAll();
};
$('menuBtn').onclick = (e) => { e.stopPropagation(); const m = $('menu'); m.style.display = m.style.display === 'flex' ? 'none' : 'flex'; };
$('menu').onclick = async (e) => {
  const b = e.target.closest('[data-m]'); if (!b) return; $('menu').style.display = 'none';
  if (b.dataset.m === 'accounts') { await logoutToAccountScreen(); return; }
  if (b.dataset.m === 'name') askName();
  if (b.dataset.m === 'help') flash({ title: 'Controls', text: CONTROLS });
  if (b.dataset.m === 'sound') { Sound.toggleMute(); sndUi(); return; }
};
$('helpBtn').onclick = () => flash({ title: 'Controls', text: CONTROLS });
$('pwrap').onclick = () => askName();
addEventListener('click', () => { $('presetMenu').style.display = 'none'; $('menu').style.display = 'none'; });
async function askName() { const n = await modal({ title: 'Player name', text: 'This name is shown at the top of the hangar.', input: S.name }); if (n) { S.name = n; S.named = 1; S.save(); renderTop(); } }

const INFO_COLLAPSE_KEY = 'tankBattleInfoCollapsed_v2';

function readInfoCollapsed() {
  try {
    const current = localStorage.getItem(INFO_COLLAPSE_KEY);
    if (current !== null) return current === '1';
    return localStorage.getItem('tankBattleInfoCollapsed_v1') === '1';
  } catch (_) {
    return false;
  }
}

function setInfoCollapsed(collapsed) {
  const hidden = Boolean(collapsed);
  body.classList.toggle('info-collapsed', hidden);
  const restore = $('infoRestore');
  if (restore) {
    restore.textContent = '▶';
    restore.setAttribute('aria-label', hidden ? 'Show vehicle information' : 'Hide vehicle information');
    restore.setAttribute('aria-expanded', String(!hidden));
    // The restore arrow is only shown in the hangar, never in deploy or battle.
    restore.style.display = hidden && body.classList.contains('hangar') ? 'block' : 'none';
  }
  try {
    localStorage.setItem(INFO_COLLAPSE_KEY, hidden ? '1' : '0');
    localStorage.setItem('tankBattleInfoCollapsed_v1', hidden ? '1' : '0');
  } catch (_) {}
}

$('infoRestore').onclick = (e) => {
  e.preventDefault();
  e.stopPropagation();
  setInfoCollapsed(false);
};
$('info').onclick = async (e) => {
  const collapseButton = e.target.closest('[data-info-collapse]');
  if (collapseButton) {
    e.preventDefault();
    e.stopPropagation();
    setInfoCollapsed(true);
    return;
  }
  const v = e.target.closest('[data-view]'); if (v) { if (v.dataset.view !== 'off') enterInspect(v.dataset.view); return; }
  const id = e.target.id;
  if (id === 'resV') { S.setTarget(sel); renderAll(); }
  if (id === 'buyV') {
    const V = VEH[sel];
    if (S.sl < V.sl) return flash({ title: 'Not enough Silver Lions', text: sel + ' costs ' + fmt(V.sl) + ' SL. Earn more by destroying enemies.' });
    if (await modal({ title: 'Purchase', text: 'Buy ' + sel + ' for ' + fmt(V.sl) + ' SL?', ok: 'Buy' })) { S.buy(sel); renderAll(); }
  }
  if (id === 'addSlot') {
    const p = S.preset, empty = p.slots.indexOf(null);
    if (!p.slots.includes(sel) && empty >= 0) { S.setSlot(empty, sel); renderAll(); }
    else { assign = true; renderSlots(); }
  }
  if (id === 'testD') {
    const lobbyState = multiplayer.getLobbyState();
    const waitingForInvitation = Boolean(lobbyState && (lobbyState.invitePending || lobbyState.status === 'invited'));
    if (!waitingForInvitation && !(await confirmLeaveMultiplayerTeam('start a test drive'))) return;
    match = null;
    startBattle(sel, { test: true });
  }
};
$('camoCard').onclick = async (e) => {
  const b = e.target.closest('[data-c]'); if (!b || !sel) return; const i = +b.dataset.c, key = sel + ':' + i;
  if (i && !S.N.camoOwned.includes(key)) {
    if (!S.owns(sel)) return;
    if (S.sl < 3000) return flash('Not enough Silver Lions (3,000 SL).');
    if (!(await modal({ title: 'Camouflage', text: 'Buy "' + CAMO[i].n + '" for ' + sel + ' (3,000 SL)?', ok: 'Buy' }))) return;
    S.sl -= 3000; S.N.camoOwned.push(key);
  }
  S.N.camo[sel] = i; S.save(); display(sel);
};

// ───────────── inspection (double-click) ─────────────
function enterInspect(view = 'xray') {
  hangar.inspect = true; body.classList.add('inspect'); setTree(false);
  $('inspName').innerHTML = nationFlagImage(NATIONS.find((n) => n.id === VEH[sel].nat), 'nation-flag inspect-flag') + ' ' + sel;
  fillAttacker(); setInspView(view);
}
function exitInspect() { hangar.inspect = false; hangar.setMode('off'); body.classList.remove('inspect', 'mode-armor', 'mode-xray', 'mode-pen'); $('tip').style.display = 'none'; $('xh').style.display = 'none'; $('shotRes').style.display = 'none'; }
function updateInspViewUI(v) {
  document.querySelectorAll('#inspBar button').forEach((b) => b.classList.toggle('on', b.dataset.v === v));
  $('inspHelp').textContent = v === 'xray'
    ? 'X-Ray: original crew, engine and ammo colours · no armor-preview layer'
    : v === 'armor'
      ? 'Armor: hover to see thickness and impact angle · click to fire a test shot'
      : 'Drag to rotate · scroll to zoom · Esc to exit';
}
function setInspView(v) {
  hangar.setMode(v);
  body.classList.toggle('mode-armor', v === 'armor');
  body.classList.toggle('mode-xray', v === 'xray');
  body.classList.remove('mode-pen');
  updateInspViewUI(v);
  $('shotRes').style.display = 'none';
}
hangar.onShotEnd = () => {
  $('shotRes').style.display = 'none';
  body.classList.remove('mode-pen');
  updateInspViewUI(hangar.mode);
};
hangar.onResult = (R) => {
  const penetrated = R.kind === 'pen';
  body.classList.toggle('mode-pen', penetrated && !R.overpressure);
  if (R.overpressure) $('inspHelp').textContent = 'OVERPRESSURE X-RAY: showing the crew and internal modules affected by the hit';
  else if (penetrated) $('inspHelp').textContent = 'PENETRATION X-RAY: the test shell penetrated the armor · showing the temporary internal result';
  else updateInspViewUI(hangar.mode);
  const t = R.overpressure
    ? '<b style="color:#ff8a5a">OVERPRESSURE · CREW · ' + (penetrated ? 'PENETRATION' : 'NO PENETRATION') + '</b>'
    : penetrated ? '<b style="color:#ff8a5a">Penetration</b>' : R.kind === 'ricochet' ? '<b style="color:#fde047">Ricochet</b>' : R.kind === 'part' ? '<b>Hit on ' + R.zone + '</b>' : '<b style="color:#cbd5e1">No penetration</b>';
  const ev = [...new Set(R.events)];
  const heading = R.overpressure ? 'OVERPRESSURE X-RAY' : penetrated ? 'PENETRATION X-RAY' : 'SHOT RESULT';
  $('shotRes').innerHTML = '<div style="color:#67d5ff;font-weight:800;letter-spacing:.08em">' + heading + '</div>' + t + '<div style="color:#9fb0c0;margin:4px 0">' + R.ammo.n + ' (' + R.ammo.pen + ' mm) vs ' + (R.plates || []).map((p) => p.nm + ' ' + p.mm + ' mm @ ' + p.angle + '° = ' + p.eff + ' mm').join(' → ') + '</div>' + (ev.length ? ev.map((x) => '<div>• ' + x + '</div>').join('') : '<div style="color:#9fb0c0">No internal damage</div>');
  $('shotRes').style.display = 'block';
};
$('inspBar').onclick = (e) => { const b = e.target.closest('[data-v]'); if (b) setInspView(b.dataset.v); };
$('inspExit').onclick = exitInspect;
function fillAttacker() {
  const A = hangar.attacker, an = $('aNat'), av = $('aVeh'), am = $('aAmmo');
  an.innerHTML = NATIONS.map((n) => '<option value="' + n.id + '"' + (n.id === A.nat ? ' selected' : '') + '>' + n.name + '</option>').join('');
  const fillV = () => { const l = Object.keys(VEH).filter((n) => VEH[n].nat === A.nat); if (!l.includes(A.veh)) A.veh = l[0]; av.innerHTML = l.map((n) => '<option' + (n === A.veh ? ' selected' : '') + '>' + n + '</option>').join(''); fillA(); };
  const fillA = () => { const V = VEH[A.veh], l = V.gun.ammo.concat(V.sec ? [{ n: V.sec.name, pen: V.sec.pen, t: V.sec.t }] : []); if (A.ammo >= l.length) A.ammo = 0; am.innerHTML = l.map((a, i) => '<option value="' + i + '"' + (i === A.ammo ? ' selected' : '') + '>' + a.n + ' · ' + a.pen + ' mm</option>').join(''); };
  an.onchange = () => { A.nat = an.value; fillV(); }; av.onchange = () => { A.veh = av.value; A.ammo = 0; fillA(); }; am.onchange = () => { A.ammo = +am.value; };
  fillV();
}

// canvas: drag rotate, hover, click, double-click
const cvs = RN.domElement; let drag = null;
cvs.addEventListener('pointerleave', () => { if (mode === 'hangar') hangar.hideAmmoTooltip(); });
cvs.addEventListener('pointerdown', (e) => { if (mode !== 'hangar') return; drag = { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY }; });
addEventListener('pointermove', (e) => {
  if (mode !== 'hangar') return;
  if (drag) {
    hangar.drag(e.clientX - drag.x, e.clientY - drag.y);
    drag.x = e.clientX; drag.y = e.clientY;
    hangar.hideAmmoTooltip();
    return;
  }
  if (e.target === cvs) {
    const rect = cvs.getBoundingClientRect();
    if (hangar.inspect) hangar.hover(e.clientX, e.clientY, rect);
    else hangar.hoverAmmo(e.clientX, e.clientY, rect);
  } else hangar.hideAmmoTooltip();
});
addEventListener('pointerup', (e) => {
  if (mode !== 'hangar' || !drag) return;
  const click = Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) < 5; drag = null;
  if (click && hangar.inspect && e.target === cvs) hangar.shoot();
});
cvs.addEventListener('wheel', (e) => { if (mode === 'hangar') hangar.zoom(e.deltaY); }, { passive: true });
cvs.addEventListener('dblclick', () => { if (mode === 'hangar' && !hangar.inspect && sel) enterInspect('xray'); });
cvs.addEventListener('contextmenu', (e) => e.preventDefault());
addEventListener('keydown', (e) => { if (e.key === 'Escape') closeBattleModeMenu(); if (e.key === 'Escape' && mode === 'hangar') { if (hangar.inspect) exitInspect(); else if (treeOpen) setTree(false); else if (assign) { assign = false; renderSlots(); } } });

// ───────────── deploy & battle ─────────────
async function confirmLeaveMultiplayerTeam(destination) {
  const team = multiplayer.getLobbyState();
  if (!team) return true;
  const reason = team.teammateInBattle
    ? 'Your teammate is already in a battle. Leave the team to start another battle.'
    : team.waitingForFriend
      ? 'Your friend has not accepted the invitation or is not ready yet.'
      : 'You are currently in a team.';
  const confirmed = await modal({
    title: 'Leave team?',
    text: reason + ' Leave the team and ' + destination + '?',
    ok: 'Leave team',
    cancel: 'Cancel'
  });
  if (!confirmed) return false;
  await multiplayer.leaveLobby();
  return true;
}

function startSinglePlayerBattle({ preservePendingInvite = false } = {}) {
  closeBattleModeMenu();
  activateModeSession('singlePlayer');
  const soloModeId = preservePendingInvite && isOnline1v1Mode(selectedBattleMode)
    ? (selectedBattleDomain === 'air' ? 'air' : 'ground') +
      (selectedBattleMode.endsWith('-realistic') ? '-realistic' : '-arcade')
    : selectedBattleMode;
  match = { preset: S.N.cur, started: false, domain: selectedBattleDomain, rules: selectedBattleRules, battleModeId: soloModeId, recoveryId: createBattleRecoveryId() };
  updatePromptDeferred = false;
  battleFinishedSinceLoad = false;
  dead.clear();
  beginMapIntro();
}

async function leaveTeamAndStartBattle() {
  if (!(await confirmLeaveMultiplayerTeam('enter battle'))) return false;
  startSinglePlayerBattle();
  return true;
}

$('toBattle').onclick = async () => {
  const lobbyState = multiplayer.getLobbyState();
  const waitingForInvitation = Boolean(lobbyState && (lobbyState.invitePending || lobbyState.status === 'invited'));
  if (waitingForInvitation) {
    // Let the Host play locally while the other computer decides whether to accept.
    // Keep the invitation open and resume it when the player returns to the hangar.
    startSinglePlayerBattle({ preservePendingInvite: true });
    return;
  }
  if (isOnline1v1Mode(selectedBattleMode)) {
    if (multiplayer.getLobbyState()) {
      if (!(await confirmLeaveMultiplayerTeam('search for a 1 vs 1 opponent'))) return;
      // Pending invitations are intentionally left alone by the Test Drive
      // confirmation path; clear any remaining lobby before matchmaking.
      if (multiplayer.getLobbyState()) await multiplayer.leaveLobby();
    }
    try {
      multiplayer.startMatchmaking(selectedBattleMode, { domain: selectedBattleDomain });
    } catch (error) {
      flash({ title: 'Matchmaking unavailable', text: error?.message || 'Could not search for another player.' });
    }
    return;
  }
  if (!(await confirmLeaveMultiplayerTeam('enter battle'))) return;
  startSinglePlayerBattle();
};
let dSel = null;
let mapIntroTimer = null;
let multiplayerMapIntroTimer = null;
let multiplayerMapIntroToken = 0;

function hideMultiplayerMapIntro() {
  multiplayerMapIntroToken++;
  if (multiplayerMapIntroTimer) clearTimeout(multiplayerMapIntroTimer);
  multiplayerMapIntroTimer = null;
  $('mapIntro').style.display = 'none';
}

function beginMultiplayerMapIntro({ domain, mapId, vehicleName, battleModeId }) {
  hideMultiplayerMapIntro();
  const token = multiplayerMapIntroToken;
  const aircraft = !!VEH[vehicleName]?.plane;
  const selectedMap = MAP_LIST().find((item) => item.id === mapId);
  const modeLabel = domain === 'air' ? 'AIR' : 'GROUND';
  const rulesLabel = String(battleModeId || '').endsWith('realistic') ? 'REALISTIC' : 'ARCADE';

  $('infoRestore').style.display = 'none';
  $('mapIntro').style.display = 'flex';
  $('mapIntroName').textContent = selectedMap ? selectedMap.name : 'Preparing battlefield…';
  $('mapIntroVehicle').textContent = vehicleName;
  $('mapIntroMode').textContent = 'ONLINE ' + modeLabel + ' · 1 VS 1 · ' + rulesLabel;
  $('mapIntroDesc').textContent = 'Your team connection is confirmed. The battlefield is readying the deployment area and synchronizing both players.';
  $('mapIntroStatus').textContent = 'TEAM CONNECTED · PREPARING SPAWN SELECTION';
  $('mapIntroFill').style.animation = 'mapIntroSweep 1.25s ease-in-out infinite';

  // Reuse the same map overview and moving 3D deployment camera used by Single Player.
  try {
    const preview = cachedDeployMapPreview(mapId, 320, aircraft);
    deployCameraWide = aircraft;
    deployCameraView = preview._mapView || { centerX: 0, centerZ: 0, span: MAP_SPAN };
    const canvas = $('mapIntroMap');
    const context = canvas.getContext('2d');
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.drawImage(preview, 0, 0, canvas.width, canvas.height);
  } catch (error) {
    console.warn('Could not prepare the multiplayer map preview:', error);
  }

  // Hold the same briefing screen briefly after the online connection is ready.
  multiplayerMapIntroTimer = setTimeout(() => {
    if (token !== multiplayerMapIntroToken) return;
    multiplayerMapIntroTimer = null;
    if (mode !== 'battle' || !battle.networkMode || !battle.deploySelectionOpen) {
      $('mapIntro').style.display = 'none';
      return;
    }
    $('mapIntro').style.display = 'none';
    openDeploy();
  }, 7000);
}

function beginMapIntro() {
  engineOff();
  const avail = S.preset.slots.filter((n) => n && !dead.has(n));
  if (!avail.length) return toHangar();
  if (!dSel || dead.has(dSel) || !avail.includes(dSel)) dSel = sel && avail.includes(sel) ? sel : avail[0];

  const showMapError = (error) => {
    console.error('Could not prepare the selected battlefield:', error);
    mode = 'hangar';
    body.className = 'hangar';
    $('mapIntro').style.display = 'none';
    flash({
      title: 'Map could not be loaded',
      text: 'The battlefield could not be prepared. Error: ' + (error && error.message ? error.message : String(error))
    });
  };

  try {
    // Pick one map for the entire match. It stays the same through deploy and respawns.
    dMap = battle.mapForVehicle(dSel, battleMode(dSel));
    mode = 'map-intro';
    body.className = 'map-intro';
    $('infoRestore').style.display = 'none';
    $('mapIntro').style.display = 'flex';
    const selectedMap = MAP_LIST().find((m) => m.id === dMap);
    $('mapIntroName').textContent = selectedMap ? selectedMap.name : 'Preparing battlefield…';
    $('mapIntroVehicle').textContent = dSel;
    $('mapIntroMode').textContent = battleMode(dSel) === 'air'
      ? 'AVIATION BATTLE'
      : match && match.rules === 'wave'
        ? 'GROUND WAVE MODE · CO-OPERATIVE TEAM'
        : match && match.battleModeId === 'ground-arcade'
          ? 'GROUND ARCADE BATTLES'
          : 'GROUND REALISTIC BATTLES · MIXED-NATION TEAMS';
    $('mapIntroStatus').textContent = 'LOADING ' + (selectedMap ? selectedMap.name.toUpperCase() : 'BATTLEFIELD') + ' · PREPARING WORLD';
    $('mapIntroFill').style.animation = 'mapIntroSweep 1.25s ease-in-out infinite';
    const planeInTankBattle = !!VEH[dSel].plane && match && match.rules === 'realistic';
    const preview = cachedDeployMapPreview(dMap, 320, planeInTankBattle);
    deployCameraWide = planeInTankBattle;
    deployCameraView = preview._mapView || { centerX: 0, centerZ: 0, span: MAP_SPAN };
    const previewCtx = $('mapIntroMap').getContext('2d');
    previewCtx.clearRect(0, 0, $('mapIntroMap').width, $('mapIntroMap').height);
    previewCtx.drawImage(preview, 0, 0, $('mapIntroMap').width, $('mapIntroMap').height);
    if (mapIntroTimer) clearTimeout(mapIntroTimer);

    // Paint the preview first, then build the 3D map and open the deployment screen.
    requestAnimationFrame(() => {
      if (mode !== 'map-intro') return;
      requestAnimationFrame(() => {
        if (mode !== 'map-intro') return;
        try {
          battle.loadMap(dMap);
          $('mapIntroName').textContent = MAP_NAME;
          $('mapIntroStatus').textContent = 'WORLD READY · OPENING SPAWN SELECTION';
          $('mapIntro').style.display = 'none';
          openDeploy();
        } catch (error) {
          showMapError(error);
        }
      });
    });
  } catch (error) {
    showMapError(error);
  }
}
function openDeploy() {
  engineOff();
  dSpawn = SPAWNS[0]?.id || 1; // always start on a marked west-side spawn; never choose a random position
  const keepBattleRunning = !!(battle.networkMode && battle.active);
  if (keepBattleRunning) {
    // Keep the real multiplayer simulation and renderer running behind the vehicle selector.
    battle.deploySelectionOpen = true;
    battle.over = false;
    battle.kc = null;
    battle.K = Object.create(null);
    if (battle.mouse) battle.mouse.l = 0;
    try { document.exitPointerLock(); } catch (_) {}
    mode = 'battle';
    body.className = 'battle deploy-open';
    setPerformanceMonitorEnabled(performanceMonitorEnabled, false);
  } else {
    mode = 'deploy';
    body.className = 'deploy';
  }
  // The body mode owns panel visibility: Single Player uses body.deploy,
  // Multiplayer uses body.battle.deploy-open. Never keep an inline display value,
  // otherwise the panel can leak into another mode after a transition.
  $('deploy').style.display = '';
  $('infoRestore').style.display = 'none';
  const avail = S.preset.slots.filter((n) => n && !dead.has(n));
  if (!avail.length) return toHangar();
  if (!dSel || dead.has(dSel) || !S.preset.slots.includes(dSel)) dSel = sel && avail.includes(sel) ? sel : avail[0];
  renderDeploy();
}
function renderDeploy() {
  $('dSlots').innerHTML = S.preset.slots.filter(Boolean).map((n) => '<div class="slot' + (n === dSel ? ' on' : '') + (dead.has(n) ? ' dead' : '') + '" data-d="' + n + '"><img data-vehicle-thumb="' + n + '" src="' + thumb(n) + '"><div class="sn">' + n + '</div><div class="sb">' + brStr(VEH[n].br) + '</div><div class="sr">' + (dead.has(n) ? 'Destroyed' : RANKS[VEH[n].rank]) + '</div></div>').join('');
  const V = VEH[dSel], N = S.N; N.load = N.load || {};
  const list = V.gun.ammo.concat(V.sec ? [{ n: V.sec.name, c: V.sec.c }] : []);
  const primaryMGOnly = !!(V.mg && V.mg.mount === 'main' && !V.gun.ammo.length);
  const ld = N.load[dSel] = N.load[dSel] && N.load[dSel].length === list.length ? N.load[dSel] : list.map((a) => a.c);
  const cap = list.reduce((a, b) => a + b.c, 0), used = ld.reduce((a, b) => a + b, 0);
  $('dLoad').innerHTML = primaryMGOnly
    ? '<div class="ld"><span>' + V.mg.name + '</span><b>' + fmt(V.mg.c) + '</b><i>Fixed supply</i></div>'
    : list.map((a, i) => '<div class="ld"><span>' + a.n + '</span><button class="pb" data-a="' + i + '" data-d="-1">−</button><b>' + ld[i] + '</b><button class="pb" data-a="' + i + '" data-d="1">+</button></div>').join('') + '<div style="color:#9fb0c0">Rack space: ' + used + ' / ' + cap + '</div>';
  const live = !!(battle.networkMode || (match && match.started && match.deployed !== false));
  // Every new match already has its random map loaded during the 10-second map intro.
  // Keep the selector hidden so vehicle changes and ammo edits cannot reroll the map.
  $('dMapSel').style.display = 'none';
  if (!live) {
    if (!dMap || dMap === 'auto') dMap = battle.mapForVehicle(dSel, battleMode(dSel));
    if (battle.mapId !== dMap) battle.loadMap(dMap);
    if (!SPAWNS.some((x) => x.id === dSpawn)) dSpawn = SPAWNS[0]?.id || 1;
  }
  const bomberEligible = V.plane && isBomberAircraft(dSel);
  if (!bomberEligible && dAirSpawn === 'bomber') dAirSpawn = 'air';
  if (V.plane && !['air', 'ground', 'bomber'].includes(dAirSpawn)) dAirSpawn = 'air';
  const aircraftSpawnOptions = V.plane ? [
    { id: 'air', label: 'Air Start', detail: 'Begin already in flight' },
    ...(localDeployRunway() ? [{ id: 'ground', label: 'Runway Start', detail: 'Begin on the runway' }] : []),
    ...(bomberEligible ? [{ id: 'bomber', label: 'High Bomber Start', detail: 'Begin at higher altitude' }] : [])
  ] : [];
  $('dAirSpawn').innerHTML = V.plane ? `
    <b>Aircraft Spawn</b>
    <div class="air-spawn-buttons">
      ${aircraftSpawnOptions.map((option) => `
        <button type="button" data-air-spawn="${option.id}" class="${dAirSpawn === option.id ? 'on' : ''}" aria-pressed="${dAirSpawn === option.id}">
          <span>${option.label}</span><small>${option.detail}</small>
        </button>`).join('')}
    </div>` : '';
  $('dAirSpawn').style.display = V.plane ? 'flex' : 'none';
  $('dAirSpawn').setAttribute('aria-hidden', V.plane ? 'false' : 'true');
  $('dSpawnTxt').style.display = V.plane ? 'none' : 'block';
  const mapCanvas = $('dMap'), g = mapCanvas.getContext('2d');
  const planeInTankBattle = !!V.plane && match && match.rules === 'realistic';
  const renderToken = ++deployRenderToken;
  const deployStillOpen = () => renderToken === deployRenderToken
    && (mode === 'deploy' || (mode === 'battle' && battle.deploySelectionOpen));
  if (planeInTankBattle) {
    // The aircraft overview samples the terrain many times. Build it in small
    // animation-frame chunks so selecting an aircraft and pressing Deploy stay responsive.
    mapCanvas.style.cursor = 'wait';
    $('dSpawnTxt').textContent = 'Preparing aircraft map…';
    $('dSpawnTxt').style.display = 'block';
    cachedDeployMapPreviewAsync(dMap, 320, true).then((overview) => {
      if (!deployStillOpen()) return;
      mapCanvas._mapView = overview._mapView;
      deployCameraView = overview._mapView;
      deployCameraWide = true;
      const context = mapCanvas.getContext('2d');
      context.clearRect(0, 0, mapCanvas.width, mapCanvas.height);
      context.drawImage(overview, 0, 0, mapCanvas.width, mapCanvas.height);
      $('dSpawnTxt').style.display = 'none';
      mapCanvas.style.cursor = 'pointer';
      drawSpawns();
    }).catch((error) => {
      console.warn('Could not prepare the aircraft deployment map:', error);
      if (!deployStillOpen()) return;
      mapCanvas._mapView = null;
      deployCameraView = { centerX: 0, centerZ: 0, span: MAP_SPAN };
      deployCameraWide = false;
      drawFull(g, battle.mapImg, { x: -35 + 12, z: -30 + 12, hd: .78 }, live ? battle.units.filter((u) => u.team && u.alive) : [], live ? battle.wave : 0, battle.caps);
      $('dSpawnTxt').style.display = 'none';
      mapCanvas.style.cursor = 'pointer';
      drawSpawns();
    });
  } else {
    mapCanvas.style.cursor = 'crosshair';
    mapCanvas._mapView = null;
    deployCameraView = { centerX: 0, centerZ: 0, span: MAP_SPAN };
    deployCameraWide = false;
    drawFull(g, battle.mapImg, { x: -35 + 12, z: -30 + 12, hd: .78 }, live ? battle.units.filter((u) => u.team && u.alive) : [], live ? battle.wave : 0, battle.caps);
    drawSpawns();
  }
  // respawn header: what killed you, battle score so far, vehicles left
  const left = S.preset.slots.filter((n) => n && !dead.has(n)).length, total = S.preset.slots.filter(Boolean).length;
  $('dTitle').textContent = live ? 'Respawn – choose your next vehicle' : 'Choose a vehicle';
  const battleSummary = live && match && match.rules === 'realistic'
    ? 'Tickets: ' + Math.ceil(battle.teamTickets[0]) + ' / ' + Math.ceil(battle.teamTickets[1]) + ' · Enemy vehicles remaining: ' + Math.max(0, battle.enemyTanksTotal - battle.enemyTanksLost)
    : 'Wave ' + (battle.wave || 0) + ' · ' + (battle.kills || 0) + ' kills · +' + fmt(battle.earnSL) + ' SL · +' + fmt(battle.earnRP) + ' RP';
  $('dInfo').innerHTML = live ? '<b>DESTROYED</b>' + (battle.killer ? ' by ' + battle.killer.name : '') + '<div>' + (battle.pl && battle.pl.deathReason || '') + '</div><div class="ds">' + battleSummary + '</div><div class="ds">Vehicles left: ' + left + ' / ' + total + '</div>' : '';
  $('dInfo').style.display = live ? 'block' : 'none';
  $('dGo').textContent = live ? '▶ To Battle!' : '▶ Deploy';
  $('dBack').textContent = (battle.networkMode || (match && match.started)) ? 'Leave battle' : 'Back to hangar';
}
let dSpawn = 1, dMap = 'auto', dAirSpawn = 'air', deployRenderToken = 0;

// In online 1 vs 1 the Guest owns the east-side spawn line and runway.
// Keep the map markers and the clickable selection aligned with Battle's team.
function localDeploySpawns() {
  return battle.networkMode && battle.playerTeam === 1 ? ENEMY_SPAWNS : SPAWNS;
}
function opponentDeploySpawns() {
  return battle.networkMode && battle.playerTeam === 1 ? SPAWNS : ENEMY_SPAWNS;
}
function localDeployRunway() {
  return battle.networkMode && battle.playerTeam === 1 ? enemyRunway() : runway();
}

const modeSessions = createModeSessions();
// The game keeps one shared vehicle/battle engine and one shared deploy UI.
// Only the active match's session data is swapped when changing modes.
function saveActiveModeSession() {
  const session = modeSessions.current();
  session.match = match;
  session.dead = dead;
  session.deploy.selectedVehicle = dSel;
  session.deploy.spawn = dSpawn;
  session.deploy.map = dMap;
  session.deploy.airSpawn = dAirSpawn;
}
function activateModeSession(name) {
  saveActiveModeSession();
  const session = modeSessions.activate(name);
  match = session.match;
  dead = session.dead;
  dSel = session.deploy.selectedVehicle;
  dSpawn = session.deploy.spawn;
  dMap = session.deploy.map;
  dAirSpawn = session.deploy.airSpawn;
  return session;
}
$('dMapPick').onchange = (e) => { dMap = e.target.value; renderDeploy(); };
$('dAirSpawn').onclick = (e) => {
  const button = e.target.closest('[data-air-spawn]');
  if (!button || !VEH[dSel]?.plane) return;
  const requested = button.dataset.airSpawn;
  if (requested === 'bomber' && !isBomberAircraft(dSel)) return;
  if (requested === 'ground' && !localDeployRunway()) return;
  dAirSpawn = requested;
  renderDeploy();
};
function isBomberAircraft(name) {
  const V = VEH[name];
  if (!V || !V.plane) return false;
  const type = String(V.type || '').trim().toLowerCase();
  // Fighter-bombers, attackers and strike aircraft do not qualify for the dedicated bomber lane.
  return V.bomber === true || V.airRole === 'bomber' || V.role === 'bomber'
    || /^(light|medium|heavy|strategic) bomber$/.test(type) || type === 'bomber';
}
function drawSpawns() {
  const c = $('dMap'), g = c.getContext('2d');
  const view = c._mapView || { centerX: 0, centerZ: 0, span: MAP_SPAN };
  const k = c.width / view.span, half = view.span / 2;

  if (VEH[dSel]?.plane) {
    const spots = [];
    const rw = localDeployRunway();
    if (rw) spots.push({
      id: 'ground',
      x: rw.x - Math.sin(rw.hd) * rw.len * .32,
      z: rw.z - Math.cos(rw.hd) * rw.len * .32,
      dx: 0, dy: 0
    });
    const airX = (battle.networkMode && battle.playerTeam === 1 ? 1 : -1) * Math.min(850, AIR * .48);
    spots.push({ id: 'air', x: airX, z: 0, dx: -18, dy: 0 });
    if (battle.networkMode && battle.networkOnlyPlayers) {
      // Make the other player's air start visible on the opposite side of the map.
      // It is informational only; only the local player's start buttons are clickable.
      const enemyX = -airX;
      const enemyPx = (enemyX - view.centerX + half) * k;
      const enemyPy = (0 - view.centerZ + half) * k;
      g.save();
      g.fillStyle = 'rgba(180,45,45,.96)';
      g.strokeStyle = '#fff';
      g.lineWidth = 2;
      g.beginPath(); g.arc(enemyPx, enemyPy, 10, 0, Math.PI * 2); g.fill(); g.stroke();
      g.fillStyle = '#fff'; g.font = '800 11px system-ui'; g.textAlign = 'center';
      g.textBaseline = 'middle'; g.fillText('E', enemyPx, enemyPy);
      g.textBaseline = 'alphabetic'; g.font = '700 9px system-ui';
      g.fillText('OPPONENT', enemyPx, enemyPy + 21);
      g.restore();
    }
    if (isBomberAircraft(dSel)) {
      // The dedicated bomber button sits beside the normal air button; no leader line is drawn.
      spots.push({ id: 'bomber', x: airX, z: 0, dx: 18, dy: 0 });
    }

    c._airButtons = [];
    spots.forEach((spot) => {
      const px = (spot.x - view.centerX + half) * k;
      const py = (spot.z - view.centerZ + half) * k;
      const w = 32, h = 32;
      const bx = Math.max(3, Math.min(c.width - w - 3, px + spot.dx - w / 2));
      const by = Math.max(3, Math.min(c.height - h - 3, py + spot.dy - h / 2));
      const selected = dAirSpawn === spot.id;

      // Each small aircraft picture is the complete button. There are no labels,
      // connector lines or extra spawn-point dots.
      g.fillStyle = selected ? 'rgba(25,91,58,.98)' : 'rgba(12,23,28,.94)';
      g.fillRect(bx, by, w, h);
      g.strokeStyle = selected ? '#fde68a' : 'rgba(235,243,238,.88)';
      g.lineWidth = selected ? 2.2 : 1.2;
      g.strokeRect(bx + .6, by + .6, w - 1.2, h - 1.2);

      g.save();
      g.translate(bx + w / 2, by + h / 2);
      g.scale(.62, .62);
      g.fillStyle = '#f3f7f4';
      g.strokeStyle = '#f3f7f4';
      g.lineJoin = 'round';
      if (spot.id === 'bomber') {
        // Broad-wing multi-engine bomber pictogram.
        g.beginPath();
        g.moveTo(0, -22); g.lineTo(3, -8); g.lineTo(21, -1);
        g.lineTo(22, 4); g.lineTo(4, 2); g.lineTo(5, 11);
        g.lineTo(12, 17); g.lineTo(12, 19); g.lineTo(0, 15);
        g.lineTo(-12, 19); g.lineTo(-12, 17); g.lineTo(-5, 11);
        g.lineTo(-4, 2); g.lineTo(-22, 4); g.lineTo(-21, -1);
        g.lineTo(-3, -8); g.closePath(); g.fill();
        g.fillStyle = '#26362f';
        for (const x of [-14, -5, 5, 14]) {
          g.beginPath(); g.arc(x, 0, 2.1, 0, Math.PI * 2); g.fill();
        }
      } else {
        // Fighter / runway-start pictogram. The ground version adds tiny landing gear.
        g.beginPath();
        g.moveTo(0, -22); g.lineTo(3, -7); g.lineTo(18, 1);
        g.lineTo(19, 5); g.lineTo(3, 3); g.lineTo(2, 12);
        g.lineTo(7, 17); g.lineTo(7, 19); g.lineTo(0, 16);
        g.lineTo(-7, 19); g.lineTo(-7, 17); g.lineTo(-2, 12);
        g.lineTo(-3, 3); g.lineTo(-19, 5); g.lineTo(-18, 1);
        g.lineTo(-3, -7); g.closePath(); g.fill();
        if (spot.id === 'ground') {
          g.strokeStyle = '#fde68a';
          g.lineWidth = 2.4;
          g.beginPath();
          g.moveTo(-7, 11); g.lineTo(-7, 21);
          g.moveTo(7, 11); g.lineTo(7, 21);
          g.stroke();
        }
      }
      g.restore();
      c._airButtons.push({ id: spot.id, x: bx, y: by, w, h });
    });
    c.style.cursor = 'pointer';
    c.setAttribute('aria-label', 'Choose an aircraft start using the picture buttons on the map.');
    $('dSpawnTxt').textContent = '';
    $('dSpawnTxt').style.display = 'none';
    return;
  }

  c._airButtons = [];
  c.style.cursor = 'crosshair';
  const paint = (sp, friendly) => {
    const x = (sp.x - view.centerX + half) * k, y = (sp.z - view.centerZ + half) * k, on = friendly && sp.id === dSpawn;
    const onlineDuel = !!battle.networkMode && battle.networkOnlyPlayers;
    const radius = on ? 16 : onlineDuel ? 13 : 11;
    g.fillStyle = friendly ? (on ? '#4ade80' : 'rgba(30,110,75,.96)') : 'rgba(180,45,45,.96)';
    g.strokeStyle = '#fff'; g.lineWidth = onlineDuel ? 2.5 : 2;
    g.beginPath(); g.arc(x, y, radius, 0, 6.3); g.fill(); g.stroke();
    g.fillStyle = '#fff'; g.font = '800 12px system-ui'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText((friendly ? 'P' : 'E') + sp.id, x, y + 1); g.textBaseline = 'alphabetic';
    g.fillStyle = '#fff'; g.font = '600 10px system-ui'; g.fillText(sp.name, x, y + 25);
  };
  const localSpawns = localDeploySpawns();
  const opponentSpawns = opponentDeploySpawns();
  localSpawns.forEach((sp) => paint(sp, true));
  opponentSpawns.forEach((sp) => paint(sp, false));
  const selected = localSpawns.find((sp) => sp.id === dSpawn) || localSpawns[0];
  $('dSpawnTxt').style.display = 'block';
  $('dSpawnTxt').textContent = MAP_NAME + (selected ? ' · Your spawn: ' + selected.name + ' · enemy spawns are on the opposite side' : '');
}
$('dMap').onclick = (e) => {
  const c = $('dMap'), r = c.getBoundingClientRect();
  const px = (e.clientX - r.left) * c.width / r.width;
  const py = (e.clientY - r.top) * c.height / r.height;
  if (VEH[dSel]?.plane) {
    const button = (c._airButtons || []).find((b) => px >= b.x && px <= b.x + b.w && py >= b.y && py <= b.y + b.h);
    if (button) { dAirSpawn = button.id; renderDeploy(); }
    return;
  }
  const localSpawns = localDeploySpawns();
  if (!localSpawns.length) return;
  const view = c._mapView || { centerX: 0, centerZ: 0, span: MAP_SPAN };
  const k = view.span / r.width;
  const x = (e.clientX - r.left) * k + view.centerX - view.span / 2;
  const z = (e.clientY - r.top) * k + view.centerZ - view.span / 2;
  let best = null, bd = 1e9;
  for (const sp of localSpawns) { const d = Math.hypot(sp.x - x, sp.z - z); if (d < bd) { bd = d; best = sp; } }
  if (best && bd < 28 * Math.max(1, view.span / 340)) { dSpawn = best.id; renderDeploy(); }
};
$('dSlots').onclick = (e) => { const s = e.target.closest('[data-d]'); if (s && !dead.has(s.dataset.d)) { dSel = s.dataset.d; renderDeploy(); } };
$('dLoad').onclick = (e) => {
  const b = e.target.closest('[data-a]'); if (!b) return; const ld = S.N.load[dSel], i = +b.dataset.a, d = +b.dataset.d;
  const V = VEH[dSel], list = V.gun.ammo.concat(V.sec ? [{ c: V.sec.c }] : []), cap = list.reduce((a, x) => a + x.c, 0), used = ld.reduce((a, x) => a + x, 0);
  const step = list[i].c >= 100 ? 25 : list[i].c >= 30 ? 5 : 1;
  if (d > 0) ld[i] += Math.min(step, cap - used); else ld[i] = Math.max(0, ld[i] - step);
  S.save(); renderDeploy();
};
$('dBack').onclick = () => toHangar();
$('dGo').onclick = () => {
  if (!dSel || !VEH[dSel] || dead.has(dSel)) {
    flash({ title: 'Choose a vehicle', text: 'Select an available vehicle before deploying.' });
    return;
  }

  const playerVehiclesRemaining = S.preset.slots.filter((n) => n && !dead.has(n)).length;
  if (battle.networkMode) {
    // Request pointer-lock immediately inside the Deploy click gesture, before
    // constructing the selected vehicle. Cursor-based aiming remains available
    // when the browser rejects the request.
    try { RN.domElement.focus({ preventScroll: true }); } catch (_) { try { RN.domElement.focus(); } catch (_) {} }
    try {
      if (document.pointerLockElement !== RN.domElement) {
        const request = RN.domElement.requestPointerLock();
        if (request && typeof request.catch === 'function') request.catch(() => {});
      }
    } catch (_) {}
    // Multiplayer already has a live world. Spawn the selected vehicle into that
    // existing Battle instance instead of rebuilding the simulation a second time.
    const spawned = battle.deployPlayer(dSel, {
      camo: curCamo(dSel),
      loadout: S.N.load[dSel],
      spawn: dSpawn,
      airSpawn: dAirSpawn,
      playerVehiclesRemaining
    });
    if (!spawned) {
      flash({
        title: 'Spawn failed',
        text: battle.lastDeployError || 'The selected vehicle could not be deployed into the current Multiplayer battle. Please try again.'
      });
      return;
    }

    if (match) match.deployed = true;
    battle.deploySelectionOpen = false;
    battle.awaitingSpawn = false;
    mode = 'battle';
    body.className = 'battle';
    setPerformanceMonitorEnabled(performanceMonitorEnabled, false);
    $('over').style.display = 'none';
    $('deploy').style.display = 'none';
    $('fullmap').style.display = 'none';
    try { RN.domElement.focus({ preventScroll: true }); } catch (_) { try { RN.domElement.focus(); } catch (_) {} }

    const p = battle.pl;
    let quaternion = null;
    if (p.air && p.q) quaternion = { x: p.q.x, y: p.q.y, z: p.q.z, w: p.q.w };
    battle.sendNetworkPacket({
      type: 'battle-player-init',
      role: battle.networkRole,
      playerName: ACTIVE_ACCOUNT.displayName,
      vehicleName: p.name,
      camo: p.camo,
      turretYaw: p.v && p.v.tu ? p.v.tu.rotation.y : null,
      barrelPitch: p.v && p.v.gp ? p.v.gp.rotation.x : null,
      x: p.x, y: p.y, z: p.z, heading: p.hd,
      pitch: p.air ? (p.q ? new THREE.Euler().setFromQuaternion(p.q, 'YXZ').x : 0) : p.g.rotation.x,
      roll: p.air ? (p.q ? new THREE.Euler().setFromQuaternion(p.q, 'YXZ').z : 0) : p.g.rotation.z,
      speed: p.spd || 0,
      alive: true,
      spawnId: battle.networkSpawnId,
      playerVehiclesRemaining,
      spawnShield: Math.max(0, battle.protT || 0),
      airHealth: Number.isFinite(p.shp) ? p.shp : null,
      quaternion
    });
    return;
  }

  const started = startBattle(dSel, {
    keepWave: match && match.started,
    rules: match && match.rules,
    playerVehiclesRemaining,
    loadout: S.N.load[dSel], spawn: dSpawn, airSpawn: dAirSpawn, map: battle.mapId
  });
  if (started && match) {
    match.started = true;
    match.deployed = true;
    battle.deploySelectionOpen = false;
    document.body.classList.remove('deploy-open');
  }
};

const battleMode = (n, test) => {
  if (!VEH[n].plane) return 'ground';
  if (test) return 'air';
  // The top-level Ground / Air selector now controls the battle domain independently
  // from the selected ruleset (Realistic or Waves).
  return match && match.domain === 'air' ? 'air' : 'ground';
};
function startBattle(n, o = {}) {
  // Only switch the UI into Battle after Battle.start has successfully created
  // the player's vehicle and initialized the match.
  try {
    exitInspect();
    const bmode = battleMode(n, o.test);
    const rules = o.test ? 'wave' : (match && match.rules) || o.rules || 'realistic';
    const playerVehiclesRemaining = Number.isFinite(o.playerVehiclesRemaining)
      ? o.playerVehiclesRemaining
      : S.preset.slots.filter((v) => v && !dead.has(v)).length;
    const multiplayerOptions = o.multiplayer || (match && match.multiplayer) || undefined;
    const keepBattleProgress = !!o.keepWave;
    setEnvironmentBubbleEnabled(environmentRenderMode === 'bubble');
    battle.start(n, { ...o, multiplayer: multiplayerOptions, battleModeId: (match && match.battleModeId) || o.battleModeId || '', rules, playerVehiclesRemaining, camo: curCamo(n), mode: bmode });
    if (!battle.test) {
      if (match && (!keepBattleProgress || !match.recoveryId)) match.recoveryId = createBattleRecoveryId();
      battle.recoveryId = (match && match.recoveryId) || createBattleRecoveryId();
      storeBattleRecovery();
    } else {
      // Test Drive has no recovery record; keep any previous pending reward save.
      battle.recoveryId = null;
    }

    mode = 'battle';
    body.className = 'battle';
    setPerformanceMonitorEnabled(performanceMonitorEnabled, false);
    $('deploy').style.display = '';
    $('infoRestore').style.display = 'none';
    $('pause').style.display = 'none';
    try { RN.domElement.focus({ preventScroll: true }); RN.domElement.requestPointerLock(); } catch (_) {}
    return true;
  } catch (error) {
    console.error('Could not start Single Player Battle:', error);
    try { battle.stop(); battle.clear(); } catch (cleanupError) { console.warn('Battle cleanup failed:', cleanupError); }
    mode = 'deploy';
    body.className = 'deploy';
    $('deploy').style.display = '';
    $('pause').style.display = 'none';
    $('over').style.display = 'none';
    $('deploy').style.display = '';
    flash({
      title: 'Battle could not start',
      text: 'The game stopped the start process instead of freezing. Error: ' + (error && error.message ? error.message : String(error))
    });
    return false;
  }
}

function ensureMultiplayerFreePlayUI() {
  if (mpFreePlayRoot) return;
  mpFreePlayRoot = document.createElement('section');
  mpFreePlayRoot.id = 'mpFreePlayScreen';
  mpFreePlayRoot.setAttribute('aria-label', 'Shared 3D multiplayer free-drive world');
  mpFreePlayRoot.innerHTML =
    '<div class="mp-freeplay-head">' +
      '<div><span>SHARED MULTIPLAYER</span><b>3D FREE DRIVE</b><small id="mpFreeplayMapName">Loading world…</small></div>' +
      '<div class="mp-freeplay-live"><i></i><span id="mpFreeplayStatus">Connecting to player…</span></div>' +
    '</div>' +
    '<div class="mp-freeplay-footer">' +
      '<div><kbd>W</kbd>/<kbd>S</kbd> Drive · <kbd>A</kbd>/<kbd>D</kbd> Steer · Helicopter/plane: <kbd>Q</kbd>/<kbd>E</kbd> control</div>' +
      '<small id="mpFreeplayLoad">Shared 3D world · both players are visible</small>' +
    '</div>';
  document.body.append(mpFreePlayRoot);
}

function enterMultiplayerFreePlay(payload = {}) {
  if (mode === 'mp-freeplay') return;
  activateModeSession('multiplayerFreePlay');
  const mapId = typeof payload.mapId === 'string' && payload.mapId ? payload.mapId : (battle.mapId || 'bushveld');
  battle.stop();
  battle.clear();

  const role = payload.role === 'guest' ? 'guest' : 'host';
  const vehicleName = String(multiplayerVehicleForActivePreset() || payload.vehicleName || firstMultiplayerVehicle() || '').slice(0, 40);
  ensureMultiplayerFreePlayUI();

  mp3d = new Multiplayer3D(RN, (packet) => multiplayer.sendMatchMessage(packet));
  const worldInfo = mp3d.start({
    mapId,
    role,
    vehicleName,
    playerName: ACTIVE_ACCOUNT.displayName,
    opponentName: payload.opponentName || 'Other player'
  });

  mpFreePlayRoot.querySelector('#mpFreeplayMapName').textContent = String(worldInfo.mapName || mapId).toUpperCase();
  mpFreePlayRoot.querySelector('#mpFreeplayStatus').textContent = 'Connected · shared world loading';
  mpFreePlayRoot.querySelector('#mpFreeplayLoad').textContent = worldInfo.lowPower
    ? 'Light graphics enabled · adaptive frame rate · shared traffic simulation'
    : 'Enhanced graphics · shared traffic simulation';
  mpFreePlayRoot.hidden = false;
  mode = 'mp-freeplay';
  body.className = 'mp-freeplay';
  $('deploy').style.display = '';
  $('pause').style.display = 'none';
  $('over').style.display = 'none';
  $('deploy').style.display = 'none';
}

function enterMultiplayerBattle(payload = {}) {
  if (mode === 'battle' && battle.networkMode) return;
  hideMultiplayerMapIntro();
  activateModeSession('multiplayerBattle');
  const role = payload.role === 'guest' ? 'guest' : 'host';
  const domain = payload.domain === 'air' ? 'air' : 'ground';
  const localVehicle = domain === 'air'
    ? multiplayerAirVehicleForOnlineMatch()
    : multiplayerGroundVehicleForOnlineMatch();
  if (!VEH[localVehicle] || (domain === 'air' ? !isAir(localVehicle) : isAir(localVehicle))) {
    const message = domain === 'air'
      ? 'Online Air · 1 vs 1 needs an aircraft or helicopter in an Aviation preset.'
      : 'Online · 1 vs 1 needs a ground vehicle in an Army preset.';
    flash({ title: domain === 'air' ? 'Aircraft required' : 'Ground vehicle required', text: message });
    throw new Error(message);
  }
  const requestedBattleMode = String(payload.battleModeId || selectedBattleMode || '');
  // Friend-team Ground Realistic is a team battle with AI on both sides.
  // Random matchmaking remains a strict player-only Online 1 vs 1.
  const friendGroundRealistic = payload.matchType !== 'random' &&
    domain === 'ground' && requestedBattleMode === 'ground-realistic';
  const friendAirArcade = payload.matchType !== 'random' &&
    domain === 'air' && requestedBattleMode === 'air-arcade';
  const battleModeId = friendGroundRealistic
    ? 'ground-realistic'
    : friendAirArcade
      ? 'air-arcade'
      : isOnline1v1Mode(requestedBattleMode)
        ? requestedBattleMode
        : 'online-1v1-arcade';
  selectedBattleDomain = domain;
  selectedBattleMode = battleModeId;
  selectedBattleRules = 'realistic';
  const mapId = typeof payload.mapId === 'string' ? payload.mapId : battle.mapForVehicle(localVehicle, domain);
  const opponentVehicleName = VEH[payload.vehicleName] ? payload.vehicleName : localVehicle;
  const multiplayerOptions = {
    role,
    playerName: ACTIVE_ACCOUNT.displayName,
    opponentName: payload.opponentName || 'Other player',
    opponentVehicleName,
    opponentVehiclesRemaining: role === 'guest' && Number.isFinite(payload.playerVehiclesRemaining)
      ? payload.playerVehiclesRemaining : 0,
    onlyPlayers: !friendGroundRealistic && !friendAirArcade,
    battleModeId,
    send: (packet) => multiplayer.sendMatchMessage(packet)
  };
  match = {
    preset: S.N.cur,
    started: true,
    recoveryId: createBattleRecoveryId(),
    deployed: false,
    rules: 'realistic',
    battleModeId,
    mapId,
    multiplayer: multiplayerOptions
  };
  dead.clear();
  dSel = localVehicle;
  dMap = mapId;
  exitInspect();
  $('infoRestore').style.display = 'none';
  $('pause').style.display = 'none';
  $('over').style.display = 'none';
  $('deploy').style.display = 'none';
  $('fullmap').style.display = 'none';
  try {
    setEnvironmentBubbleEnabled(environmentRenderMode === 'bubble');
    battle.start(localVehicle, {
      map: mapId,
      rules: 'realistic',
      battleModeId,
      mode: domain,
      camo: curCamo(localVehicle),
      loadout: S.N.load[localVehicle],
      playerVehiclesRemaining: S.preset.slots.filter((name) => name && VEH[name] && (domain === 'air' ? isAir(name) : !isAir(name))).length,
      multiplayer: multiplayerOptions,
      awaitingSpawn: true
    });
    battle.recoveryId = match.recoveryId;
    storeBattleRecovery();
    updatePromptDeferred = false;
    battleFinishedSinceLoad = false;
    battle.networkLocalName = ACTIVE_ACCOUNT.displayName;
    battle.say(domain === 'air'
      ? '2 PLAYER AIR BATTLE · HIT THE OTHER PLAYER TO DEAL DAMAGE'
      : '2 PLAYER BATTLE · HIT THE OTHER PLAYER TO DEAL DAMAGE', 2, true);
    mode = 'battle';
    body.className = 'battle';
    setPerformanceMonitorEnabled(performanceMonitorEnabled, false);
    $('pause').style.display = 'none';
    $('over').style.display = 'none';
    $('deploy').style.display = 'none';
    $('fullmap').style.display = 'none';
    beginMultiplayerMapIntro({ domain, mapId, vehicleName: localVehicle, battleModeId });
  } catch (error) {
    hideMultiplayerMapIntro();
    console.error('Could not start multiplayer Battle:', error);
    try { battle.stop(); battle.clear(); } catch (cleanupError) { console.warn('Battle cleanup failed:', cleanupError); }
    match = null;
    dead.clear();
    activateModeSession('singlePlayer');
    mode = 'hangar';
    body.className = 'hangar';
    throw new Error('Battle could not start: ' + (error?.message || String(error)));
  }
}
function returnToHangarAfterJoinCancel() {
  if (mode !== 'battle' && mode !== 'deploy') return;
  hideMultiplayerMapIntro();
  // Cancel only aborts the current launch attempt. It does not leave the team,
  // notify a player-left event, or bank a partial battle result.
  battle.stop();
  battle.clear();
  match = null;
  dead.clear();
  activateModeSession('singlePlayer');
  mode = 'hangar';
  body.className = 'hangar';
  $('deploy').style.display = '';
  $('pause').style.display = 'none';
  $('over').style.display = 'none';
  $('fullmap').style.display = 'none';
  setInfoCollapsed(readInfoCollapsed());
  display(sel || S.preset.slots.find(Boolean) || S.N.owned[0]);
  leavingMultiplayerBattle = false;
}
let leavingMultiplayerBattle = false;
async function leaveMultiplayerBattle() {
  if (!battle.networkMode || (mode !== 'battle' && mode !== 'deploy') || leavingMultiplayerBattle) return;
  hideMultiplayerMapIntro();
  leavingMultiplayerBattle = true;
  const completedBattle = !!(match && match.started);
  bank();
  // Notify the other player before stopping the shared session so the 1 vs 1
  // can end immediately without replacing the missing player with AI.
  await battle.sendNetworkPacket({ type: 'battle-player-left', role: battle.networkRole, playerName: ACTIVE_ACCOUNT.displayName });
  await multiplayer.endMatch();
  battle.stop();
  battle.clear();
  match = null;
  dead.clear();
  activateModeSession('singlePlayer');
  mode = 'hangar';
  body.className = 'hangar';
  $('deploy').style.display = '';
  $('pause').style.display = 'none';
  $('over').style.display = 'none';
  $('deploy').style.display = 'none';
  $('fullmap').style.display = 'none';
  setInfoCollapsed(readInfoCollapsed());
  display(sel || S.preset.slots.find(Boolean) || S.N.owned[0]);
  if (completedBattle) {
    battleFinishedSinceLoad = true;
    checkForGameUpdate();
  }
  maybeShowGameUpdate();
  leavingMultiplayerBattle = false;
}

function handleMultiplayerMessage(packet) {
  if (!packet || typeof packet !== 'object') return;
  if (packet.type === 'battle-mode-selection' && mode === 'hangar') {
    const team = multiplayer.getLobbyState();
    if (team && !team.isHost) {
      const domain = packet.domain === 'air' ? 'air' : 'ground';
      const modeId = String(packet.mode || '');
      const validModes = domain === 'air'
        ? ['air-arcade', 'air-realistic', 'online-1v1-arcade', 'online-1v1-realistic']
        : ['ground-arcade', 'ground-realistic', 'ground-wave', 'online-1v1-arcade', 'online-1v1-realistic', 'online-pvp'];
      if (validModes.includes(modeId)) {
        selectedBattleDomain = domain;
        selectedBattleMode = modeId;
        selectedBattleRules = rulesForBattleMode(modeId);
        renderTop();
      }
    }
    return;
  }
  if (mode === 'battle' && battle.networkMode) {
    battle.receiveMultiplayerPacket(packet);
    if (packet.type === 'battle-end') multiplayer.endMatch();
    return;
  }
  if (packet.type === 'end' && mode === 'mp-freeplay') {
    leaveMultiplayerFreePlay();
    return;
  }
  if (mode === 'mp-freeplay' && mp3d) {
    mp3d.receive(packet);
    if (packet.type === 'free-drive-position') {
      const status = mpFreePlayRoot && mpFreePlayRoot.querySelector('#mpFreeplayStatus');
      if (status) status.textContent = String(packet.playerName || 'Other player').slice(0, 30) + ' · connected';
      const load = mpFreePlayRoot && mpFreePlayRoot.querySelector('#mpFreeplayLoad');
      if (load) load.textContent = 'Shared 3D world · stronger computer handles more traffic simulation';
    }
  }
}

function leaveMultiplayerFreePlay() {
  if (mode !== 'mp-freeplay') return;
  mpDriveKeys = Object.create(null);
  if (mpFreePlayRoot) mpFreePlayRoot.hidden = true;
  if (mp3d) {
    mp3d.stop();
    mp3d = null;
  }
  battle.stop();
  battle.clear();
  activateModeSession('singlePlayer');
  mode = 'hangar';
  body.className = 'hangar';
  $('deploy').style.display = '';
  display(sel || S.preset.slots.find(Boolean) || S.N.owned[0]);
  maybeShowGameUpdate();
}

function updateMultiplayerFreePlay(dt, now) {
  if (mp3d) mp3d.update(dt, now, mpDriveKeys);
}

addEventListener('keydown', (event) => {
  if (mode !== 'mp-freeplay') return;
  const key = event.key.toLowerCase();
  if (['w', 'a', 's', 'd', 'q', 'e', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(key)) {
    event.preventDefault();
    mpDriveKeys[key] = true;
  }
});
addEventListener('keyup', (event) => {
  if (mode !== 'mp-freeplay') return;
  mpDriveKeys[event.key.toLowerCase()] = false;
});
addEventListener('blur', () => { mpDriveKeys = Object.create(null); });

battle.onDeath = () => {
  if (battle.networkMode) {
    // Multiplayer now follows the same vehicle-lineup flow as Single Player.
    // A lost vehicle is marked destroyed locally; deploy stays in the current match.
    dead.add(battle.pl.name);
    const remainingVehicles = S.preset.slots.filter((name) => name && !dead.has(name));
    battle.playerVehiclesRemaining = remainingVehicles.length;
    if (remainingVehicles.length) {
      $('over').style.display = 'none';
      openDeploy();
      return;
    }
    battle.localPlayerOut = true;
    battle.over = false;
    battle.deploySelectionOpen = false;
    battle.awaitingSpawn = false;
    $('over').style.display = 'none';
    battle.sendNetworkPacket({ type: 'battle-player-out', role: battle.networkRole, playerName: ACTIVE_ACCOUNT.displayName });
    if (battle.networkOnlyPlayers) {
      battle.finishBattle('DEFEAT', 'You have run out of vehicles. The other player wins.');
    } else if (battle.networkOpponentOut || battle.networkOpponentLeft) {
      battle.finishBattle('BATTLE COMPLETE', battle.networkOpponentLeft ? 'The other player left. The battle is complete.' : 'Both players have run out of vehicles.');
      multiplayer.endMatch();
    } else battle.say('OUT OF VEHICLES · WAITING FOR THE OTHER PLAYER', 5, true);
    return;
  }
  if (battle.test) { $('over').style.display = 'none'; return toHangar(); }
  dead.add(battle.pl.name);
  if (S.preset.slots.some((n) => n && !dead.has(n))) { $('over').style.display = 'none'; openDeploy(); }
  else if (battle.rules === 'realistic' && battle.mode === 'ground') {
    battle.result = 'DEFEAT'; battle.endReason = 'Your team has run out of vehicles.'; battle.showOver(true);
  } else battle.showOver(true); // nothing left to spawn in: final results, then back to the hangar
};
const PERFORMANCE_MONITOR_KEY = 'sa_tank_battle_performance_monitor';
let performanceMonitorEnabled = true;
try { performanceMonitorEnabled = localStorage.getItem(PERFORMANCE_MONITOR_KEY) !== '0'; } catch (_) {}
function setPerformanceMonitorEnabled(enabled, persist = true) {
  performanceMonitorEnabled = !!enabled;
  document.body.classList.toggle('performance-monitor-hidden', !performanceMonitorEnabled);
  const button = $('pPerfToggle');
  if (button) {
    button.textContent = 'Performance panel: ' + (performanceMonitorEnabled ? 'On' : 'Off');
    button.setAttribute('aria-pressed', performanceMonitorEnabled ? 'true' : 'false');
  }
  if (persist) {
    try { localStorage.setItem(PERFORMANCE_MONITOR_KEY, performanceMonitorEnabled ? '1' : '0'); } catch (_) {}
  }
}
setPerformanceMonitorEnabled(performanceMonitorEnabled, false);
battle.onPause = () => {
  if (mode === 'battle' && !battle.over && !battle.deploySelectionOpen) {
    setPerformanceMonitorEnabled(performanceMonitorEnabled, false);
    $('pause').style.display = 'flex';
  }
};
$('pPerfToggle').onclick = () => setPerformanceMonitorEnabled(!performanceMonitorEnabled);
$('pResume').onclick = () => { $('pause').style.display = 'none'; try { RN.domElement.focus({ preventScroll: true }); RN.domElement.requestPointerLock(); } catch (_) {} };
$('pHangar').onclick = () => toHangar();
$('oNext').onclick = () => battle.onDeath();
$('oHangar').onclick = () => {
  if (battle.networkMode) return leaveMultiplayerBattle();
  if (!battle.test) dead.add(battle.pl.name);
  toHangar();
};

function toHangar() {
  if (battle.networkMode) {
    leaveMultiplayerBattle();
    return;
  }
  const completedBattle = !!(match && match.started && !battle.test);
  if (mode === 'battle' || mode === 'deploy') bank();
  battle.stop(); battle.clear(); match = null; dead.clear();
  mode = 'hangar'; body.className = 'hangar'; $('pause').style.display = 'none'; $('over').style.display = 'none';
  const collapsed = readInfoCollapsed();
  setInfoCollapsed(collapsed);
  display(sel || S.preset.slots.find(Boolean));
  if (completedBattle) {
    battleFinishedSinceLoad = true;
    checkForGameUpdate();
  }
  // Also handles an update detected during a battle that was exited early.
  maybeShowGameUpdate();
}
function bank(showNotice = true) {
  if (battle.test) return false;
  const earnedSL = Math.max(0, Math.floor(Number(battle.earnSL) || 0));
  const earnedRP = Math.max(0, Math.floor(Number(battle.earnRP) || 0));
  const recoveryId = battle.recoveryId ? String(battle.recoveryId) : null;
  if (!earnedSL && !earnedRP) {
    if (recoveryId && String(S.lastBattleRecoveryId || '') === recoveryId) {
      void flushCloudProfileSave().then((saved) => {
        if (saved) clearBattleRecovery(recoveryId);
      }).catch(() => {});
    } else {
      clearBattleRecovery(recoveryId);
    }
    return false;
  }
  const vehicle = battle.pl && VEH[battle.pl.name];
  const nat = vehicle?.nat || S.nat;
  S.sl += earnedSL;
  S.xp += earnedRP;
  const rewardTrees = battle.earnRPByTree && typeof battle.earnRPByTree === 'object'
    ? Object.entries(battle.earnRPByTree) : [];
  let assignedRP = 0;
  for (const [key, rawAmount] of rewardTrees) {
    const [treeNation, category] = String(key).split('|');
    const remaining = Math.max(0, earnedRP - assignedRP);
    const amount = Math.min(remaining, Math.max(0, Math.floor(Number(rawAmount) || 0)));
    if (!S.nations[treeNation] || !['army', 'air', 'heli', 'blue', 'coast'].includes(category) || !amount) continue;
    S.addRP(treeNation, amount, category);
    assignedRP += amount;
  }
  if (assignedRP < earnedRP) S.addRP(nat, earnedRP - assignedRP, vehicle?.cat || 'army');
  if (recoveryId) S.lastBattleRecoveryId = recoveryId;
  S.save();
  const msg = battle.networkMode
    ? 'You earned ' + fmt(earnedSL) + ' SL and ' + fmt(earnedRP) + ' RP (' + battle.kills + ' multiplayer kills).'
    : 'You earned ' + fmt(earnedSL) + ' SL and ' + fmt(earnedRP) + ' RP (' + battle.kills + ' kills, wave ' + battle.wave + ').';
  battle.earnSL = 0; battle.earnRP = 0; battle.earnRPByTree = Object.create(null);

  // Clear the recovery copy only after the latest cloud save is confirmed.
  if (recoveryId) {
    void flushCloudProfileSave().then((saved) => {
      if (saved) clearBattleRecovery(recoveryId);
    }).catch(() => {});
  } else {
    clearBattleRecovery();
  }
  if (showNotice) setTimeout(() => flash({ title: 'Battle results', text: msg }), 50);
  return true;
}

// ───────────── loop ─────────────
let last = performance.now();
let perfWindowStart = 0;
let perfFrameCount = 0;
let perfFrameWorkTotal = 0;
let perfFPS = 0;
let perfAverageFrameWork = 0;
let perfUiLast = 0;
function loop(t) {
  const frameWorkStartedAt = performance.now();
  RN.info.reset();
  // Keep native display resolution and never cap the frame rate. Low improves
  // performance through geometry batching, simpler distant terrain and no shadows.
  // Skipping requestAnimationFrame callbacks would create uneven frame pacing.
  const dt = Math.min(.05, (t - last) / 1000); last = t;
  try {
    if (mode === 'battle') {
      if (battle.networkMode && battle.deploySelectionOpen) updateDeployCamera(dt);
      battle.frame(dt, VW, VH);
    }
    else if (mode === 'mp-freeplay') updateMultiplayerFreePlay(dt, t);
    else if (mode === 'deploy') {
      updateDeployCamera(dt);
      RN.setViewport(0, 0, VW, VH);
      RN.setScissorTest(false);
      RN.render(battle.scene, deployCam);
    }
    else hangar.frame(dt, VW, VH);
  } catch (error) {
    console.error('Game frame failed:', error);
    if (mode === 'battle' || mode === 'deploy') {
      const wasMultiplayer = !!battle.networkMode;
      const detail = String(error && error.message ? error.message : error).slice(0, 240);
      // Commit any confirmed kills/captures before recovering from the error.
      try { bank(false); } catch (saveError) { console.warn('Could not commit battle rewards after the error:', saveError); }
      if (wasMultiplayer) {
        try { battle.sendNetworkPacket({ type: 'battle-end', reason: 'A game error stopped the battle.' }); } catch (_) {}
      }
      try { battle.stop(); } catch (_) {}
      try { battle.clear(); } catch (_) {}
      mode = 'hangar';
      body.className = 'hangar';
      $('pause').style.display = 'none';
      $('over').style.display = 'none';
      $('deploy').style.display = 'none';
      $('fullmap').style.display = 'none';
      try { display(sel || S.preset.slots.find(Boolean) || S.N.owned[0]); } catch (restoreError) { console.error('Hangar recovery failed:', restoreError); }
      flash({
        title: wasMultiplayer ? 'Multiplayer Battle error' : 'Battle error',
        text: 'The game recovered instead of staying frozen. Error: ' + detail
      });
    }
  }
  releaseBootScreen();
  music(mode !== 'battle' && !Sound.muted);

  // Rolling monitor: CPU frame work is measured separately from animation-frame cadence.
  const frameWorkMs = performance.now() - frameWorkStartedAt;
  perfFrameCount++;
  perfFrameWorkTotal += frameWorkMs;
  if (!perfWindowStart) perfWindowStart = t;
  if (t - perfWindowStart >= 500) {
    const windowMs = Math.max(1, t - perfWindowStart);
    perfFPS = perfFrameCount * 1000 / windowMs;
    perfAverageFrameWork = perfFrameWorkTotal / Math.max(1, perfFrameCount);
    adaptRenderScale(perfFPS);
    perfFrameCount = 0;
    perfFrameWorkTotal = 0;
    perfWindowStart = t;
  }
  if (mode === 'battle' && t - perfUiLast >= 250) {
    perfUiLast = t;
    const renderInfo = RN.info.render || {};
    const memoryInfo = RN.info.memory || {};
    const units = Array.isArray(battle.units) ? battle.units : [];
    let aiCount = 0, aiDetailUnits = 0, aiDetailLod = 0;
    let aiArmorSources = 0, aiArmorBatches = 0;
    for (const unit of units) if (unit && unit.ai && !unit.networkPlayer) {
      aiCount++;
      if (unit.renderDetailMeshes?.length) {
        aiDetailUnits++;
        if (unit.renderDetailLodVisible === false) aiDetailLod++;
      }
      aiArmorSources += Number(unit.aiArmorRenderSourceCount) || 0;
      aiArmorBatches += Number(unit.aiArmorRenderBatchCount) || 0;
    }
    const setText = (id, value) => { const el = $(id); if (el) el.textContent = value; };
    setText('perfRate', 'FPS ' + Math.round(perfFPS) + ' · frame ' + perfAverageFrameWork.toFixed(1) + ' ms · ' + graphicsQuality.toUpperCase() + ' · scale ' + adaptiveRenderScale.toFixed(2) + 'x');
    setText('perfRender', 'Draw calls ' + (renderInfo.calls || 0) + ' · tris ' + Math.round((renderInfo.triangles || 0) / 1000) + 'k');
    setText('perfAI', 'AI think ' + (Number(battle.perfAIThinkMs) || 0).toFixed(1) + ' ms · move ' + (Number(battle.perfAIMovementMs) || 0).toFixed(1) + ' ms');
    setText('perfUnits', 'Units ' + units.length + ' · AI ' + aiCount + ' · geo ' + (memoryInfo.geometries || 0));
    setText('perfLOD', 'AI detail LOD ' + aiDetailLod + '/' + aiDetailUnits);
    setText('perfBatch', 'AI armour meshes ' + aiArmorSources + ' → ' + aiArmorBatches + ' batches');
  }
  requestAnimationFrame(loop);
}

let bootScreenReleased = false;
function releaseBootScreen() {
  if (bootScreenReleased) return;
  bootScreenReleased = true;
  const overlay = $('bootLoading');
  if (!overlay) return;
  overlay.classList.add('is-hidden');
  setTimeout(() => overlay.remove(), 550);
}

// first run
display(S.preset.slots.find(Boolean) || S.N.owned[0]);
setInfoCollapsed(readInfoCollapsed());
requestAnimationFrame(loop);
if (!S.named) setTimeout(askName, 300);
if (recoveredBattleNotice) setTimeout(() => flash(recoveredBattleNotice), 2200);

// ───────────── sound settings (top-left menu and the pause screen) ─────────────
function sndUi() {
  const t = Sound.muted ? '🔇 Sound: off' : '🔊 Sound: on';
  $('sndBtn').textContent = t; $('pSound').textContent = t;
  $('sndVol').value = $('pVol').value = Math.round(Sound.volume * 100);
}
for (const id of ['sndVol', 'pVol']) { $(id).oninput = (e) => { Sound.setVolume(e.target.value / 100); sndUi(); }; $(id).onclick = (e) => e.stopPropagation(); }
$('qualitySelect').value = graphicsQuality;
$('qualitySelect').onchange = (e) => applyGraphicsQuality(e.target.value);
$('qualitySelect').onclick = (e) => e.stopPropagation();
$('pQualitySelect').value = graphicsQuality;
$('pQualitySelect').onchange = (e) => applyGraphicsQuality(e.target.value);
$('pQualitySelect').onclick = (e) => e.stopPropagation();
$('renderModeSelect').value = environmentRenderMode;
$('renderModeSelect').onchange = (e) => applyEnvironmentRenderMode(e.target.value);
$('renderModeSelect').onclick = (e) => e.stopPropagation();
$('pRenderModeSelect').value = environmentRenderMode;
$('pRenderModeSelect').onchange = (e) => applyEnvironmentRenderMode(e.target.value);
$('pRenderModeSelect').onclick = (e) => e.stopPropagation();
$('pSound').onclick = () => { Sound.toggleMute(); sndUi(); };
sndUi();
