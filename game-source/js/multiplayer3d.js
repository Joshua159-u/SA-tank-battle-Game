import * as THREE from 'three';
import {
  MAP_FOG, MAP_NAME, MAP_SKY, MAP_SPAN, SPAWNS, ENEMY_SPAWNS,
  buildWorld, hf, setMap, sky
} from './terrain.js';
import { buildVehicle } from './models.js';
import { VEH } from './data.js';

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const wrapAngle = (angle) => Math.atan2(Math.sin(angle), Math.cos(angle));

function devicePower() {
  const memory = Number(navigator.deviceMemory) || 2;
  const cores = Number(navigator.hardwareConcurrency) || 2;
  const score = memory * 2 + cores;
  const low = /\bCrOS\b/i.test(navigator.userAgent) || memory <= 4 || cores <= 4;
  return { score, low };
}

function makeTrafficVehicle(scene, color) {
  const root = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color, roughness: 0.8, metalness: 0.08 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x273b49, roughness: 0.35, metalness: 0.15 });
  const tyreMat = new THREE.MeshStandardMaterial({ color: 0x20262b, roughness: 1 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.8, 4.2), bodyMat);
  body.position.y = 0.85;
  root.add(body);
  const cab = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.85, 1.75), glassMat);
  cab.position.set(0, 1.55, 0.35);
  root.add(cab);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.12, 1.9), bodyMat);
  roof.position.set(0, 2.02, 0.35);
  root.add(roof);
  const wheelGeometry = new THREE.CylinderGeometry(0.43, 0.43, 0.28, 10);
  const wheels = [];
  for (const x of [-1.05, 1.05]) {
    for (const z of [-1.35, 1.35]) {
      const wheel = new THREE.Mesh(wheelGeometry, tyreMat);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(x, 0.48, z);
      root.add(wheel);
      wheels.push(wheel);
    }
  }
  root.traverse((object) => {
    if (object.isMesh) {
      object.castShadow = false;
      object.receiveShadow = false;
    }
  });
  scene.add(root);
  return { root, wheels };
}

export class Multiplayer3D {
  constructor(renderer, sendPacket) {
    this.renderer = renderer;
    this.sendPacket = sendPacket;
    this.active = false;
    this.scene = null;
    this.camera = null;
    this.localModel = null;
    this.remoteModel = null;
    this.traffic = [];
    this.remoteTarget = null;
    this.remotePower = null;
    this.remoteRole = null;
    this.lastPositionSend = 0;
    this.lastTrafficSend = 0;
    this.lastRender = 0;
    this.role = 'host';
    this.powerScore = 0;
    this.lowPower = false;
    this.authority = false;
    this.local = null;
    this.remote = null;
    this.mapId = 'bushveld';
    this.playerName = 'Player';
    this.opponentName = 'Other player';
    this.vehicleName = '';
    this.oldPixelRatio = null;
    this.oldShadowEnabled = null;
    this.localAir = false;
  }

  start(options = {}) {
    this.role = options.role === 'guest' ? 'guest' : 'host';
    this.mapId = typeof options.mapId === 'string' ? options.mapId : 'bushveld';
    this.playerName = String(options.playerName || 'Player').slice(0, 30);
    this.opponentName = String(options.opponentName || 'Other player').slice(0, 30);
    this.vehicleName = VEH[options.vehicleName] ? options.vehicleName : (Object.keys(VEH)[0] || '');
    if (!this.vehicleName) throw new Error('No vehicle is available for the 3D session.');

    const power = devicePower();
    this.powerScore = power.score;
    this.lowPower = power.low;

    this.oldPixelRatio = this.renderer.getPixelRatio();
    this.oldShadowEnabled = this.renderer.shadowMap.enabled;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.lowPower ? 0.72 : 1.2));
    this.renderer.shadowMap.enabled = !this.lowPower;

    setMap(this.mapId);
    this.scene = new THREE.Scene();
    sky(this.scene, MAP_SKY[0], MAP_SKY[1]);
    this.scene.fog = new THREE.Fog(MAP_FOG, 150, this.mapId === 'drakensberg' ? 3200 : 1000);
    this.scene.add(new THREE.HemisphereLight(0xdfe9f5, 0x625642, 1.4));
    this.scene.add(new THREE.AmbientLight(0xffffff, 0.25));
    const sun = new THREE.DirectionalLight(0xfff1dc, 2.1);
    sun.position.set(-180, 260, 110);
    sun.castShadow = !this.lowPower;
    if (!this.lowPower) {
      sun.shadow.mapSize.set(768, 768);
      Object.assign(sun.shadow.camera, { left: -180, right: 180, top: 180, bottom: -180, near: 1, far: 650 });
    }
    this.scene.add(sun);
    buildWorld(this.scene);

    this.camera = new THREE.PerspectiveCamera(66, 1, 0.2, 6000);
    const localSpawn = this.role === 'guest'
      ? (ENEMY_SPAWNS[0] || { x: 126, z: 0 })
      : (SPAWNS[0] || { x: -126, z: 0 });
    const remoteSpawn = this.role === 'guest'
      ? (SPAWNS[0] || { x: -126, z: 0 })
      : (ENEMY_SPAWNS[0] || { x: 126, z: 0 });

    this.localAir = !!(VEH[this.vehicleName] && (VEH[this.vehicleName].plane || VEH[this.vehicleName].heli));
    const localHeading = this.role === 'guest' ? -Math.PI / 2 : Math.PI / 2;
    this.local = {
      x: Number(localSpawn.x) || 0,
      z: Number(localSpawn.z) || 0,
      y: hf(Number(localSpawn.x) || 0, Number(localSpawn.z) || 0) + (this.localAir ? 65 : 0),
      heading: localHeading,
      speed: this.localAir ? 34 : 0,
      pitch: 0
    };
    this.remote = {
      x: Number(remoteSpawn.x) || 0,
      z: Number(remoteSpawn.z) || 0,
      y: hf(Number(remoteSpawn.x) || 0, Number(remoteSpawn.z) || 0),
      heading: -localHeading,
      pitch: 0
    };

    this.localModel = this.makePlayerModel(this.vehicleName);
    this.remoteModel = this.makePlayerModel(this.vehicleName);
    this.positionModel(this.localModel, this.local);
    this.positionModel(this.remoteModel, this.remote);

    this.createTraffic();
    this.authority = this.role === 'host';
    this.remotePower = null;
    this.remoteRole = null;
    this.remoteTarget = null;
    this.lastPositionSend = 0;
    this.lastTrafficSend = 0;
    this.lastRender = 0;
    this.active = true;
    return { mapName: MAP_NAME, lowPower: this.lowPower, powerScore: this.powerScore };
  }

  makePlayerModel(name) {
    const validName = VEH[name] ? name : this.vehicleName;
    const model = buildVehicle(validName, 0);
    this.scene.add(model.root);
    return { name: validName, model, root: model.root };
  }

  positionModel(entry, state) {
    if (!entry || !state) return;
    const groundY = hf(state.x, state.z);
    const y = Number.isFinite(state.y) ? state.y : groundY;
    entry.root.position.set(state.x, y, state.z);
    entry.root.rotation.order = 'YXZ';
    entry.root.rotation.set(Number(state.pitch) || 0, state.heading, 0);
  }

  ensureRemoteModel(name) {
    const safeName = VEH[name] ? name : this.vehicleName;
    if (this.remoteModel && this.remoteModel.name === safeName) return;
    if (this.remoteModel) this.scene.remove(this.remoteModel.root);
    this.remoteModel = this.makePlayerModel(safeName);
  }

  createTraffic() {
    const routes = [
      [{ x: -118, z: -104 }, { x: 104, z: -104 }, { x: 112, z: 108 }, { x: -105, z: 108 }],
      [{ x: 116, z: 16 }, { x: 20, z: 16 }, { x: -100, z: 16 }, { x: 20, z: 16 }]
    ];
    const colors = [0x9aaf83, 0x8498a8];
    this.traffic = routes.map((route, index) => {
      const start = route[0];
      const vehicle = makeTrafficVehicle(this.scene, colors[index]);
      const item = {
        id: index,
        route,
        routeIndex: 1,
        x: start.x,
        z: start.z,
        heading: 0,
        speed: index === 0 ? 5.2 : 4.2,
        root: vehicle.root,
        wheels: vehicle.wheels,
        target: null
      };
      item.root.position.set(item.x, hf(item.x, item.z), item.z);
      return item;
    });
  }

  updateAuthority() {
    if (Number.isFinite(this.remotePower)) {
      this.authority = this.powerScore > this.remotePower ||
        (this.powerScore === this.remotePower && this.role === 'host');
    } else {
      this.authority = this.role === 'host';
    }
  }

  receive(packet) {
    if (!this.active || !packet || typeof packet !== 'object') return;
    if (packet.type === 'free-drive-position') {
      if (packet.role === this.role) return;
      if (!Number.isFinite(packet.x) || !Number.isFinite(packet.z) || !Number.isFinite(packet.heading)) return;
      this.remotePower = Number.isFinite(packet.powerScore) ? packet.powerScore : this.remotePower;
      this.remoteRole = packet.role === 'guest' ? 'guest' : 'host';
      this.updateAuthority();
      const limit = Math.max(50, MAP_SPAN / 2 - 15);
      const x = clamp(packet.x, -limit, limit);
      const z = clamp(packet.z, -limit, limit);
      const y = Number.isFinite(packet.y) ? packet.y : hf(x, z);
      this.remoteTarget = {
        x, y: clamp(y, hf(x, z) - 1, hf(x, z) + 340),
        z, heading: packet.heading,
        pitch: Number(packet.pitch) || 0,
        vehicleName: String(packet.vehicleName || this.vehicleName).slice(0, 40),
        seen: performance.now()
      };
      this.ensureRemoteModel(this.remoteTarget.vehicleName);
      return;
    }
    if (packet.type === 'free-drive-traffic-state' && Array.isArray(packet.traffic)) {
      if (this.authority) return;
      for (let i = 0; i < this.traffic.length; i++) {
        const state = packet.traffic[i];
        if (!state || !Number.isFinite(state.x) || !Number.isFinite(state.z) || !Number.isFinite(state.heading)) continue;
        this.traffic[i].target = {
          x: state.x,
          z: state.z,
          heading: state.heading
        };
      }
    }
  }

  send(packet) {
    try {
      Promise.resolve(this.sendPacket(packet)).catch((error) => console.warn('3D multiplayer update:', error));
    } catch (error) {
      console.warn('3D multiplayer update:', error);
    }
  }

  updateLocal(dt, keys) {
    const throttle = (keys.w || keys.arrowup ? 1 : 0) - (keys.s || keys.arrowdown ? 1 : 0);
    const turn = (keys.d || keys.arrowright ? 1 : 0) - (keys.a || keys.arrowleft ? 1 : 0);
    if (this.localAir) {
      this.local.speed = clamp(this.local.speed + throttle * 18 * dt, 26, 74);
      this.local.heading += turn * 0.85 * dt;
      const climb = (keys.q ? 1 : 0) - (keys.e ? 1 : 0);
      this.local.y += climb * 24 * dt;
      this.local.x += Math.sin(this.local.heading) * this.local.speed * dt;
      this.local.z += Math.cos(this.local.heading) * this.local.speed * dt;
      this.local.pitch = clamp(climb * 0.2, -0.22, 0.22);
      const floor = hf(this.local.x, this.local.z) + 18;
      this.local.y = clamp(this.local.y, floor, floor + 260);
    } else {
      this.local.speed = clamp(this.local.speed + throttle * 13 * dt, -8, 28);
      if (!throttle) this.local.speed *= Math.pow(0.035, dt);
      this.local.heading += turn * (0.45 + Math.min(1, Math.abs(this.local.speed) / 22)) *
        (this.local.speed < 0 ? -1 : 1) * dt;
      this.local.x += Math.sin(this.local.heading) * this.local.speed * dt;
      this.local.z += Math.cos(this.local.heading) * this.local.speed * dt;
      this.local.y = hf(this.local.x, this.local.z);
      this.local.pitch = 0;
    }
    const limit = Math.max(50, MAP_SPAN / 2 - 15);
    this.local.x = clamp(this.local.x, -limit, limit);
    this.local.z = clamp(this.local.z, -limit, limit);
    this.positionModel(this.localModel, this.local);

    const model = this.localModel && this.localModel.model;
    if (model && Array.isArray(model.wheels)) {
      for (const wheel of model.wheels) {
        if (wheel && wheel.spin && wheel.spin.rotation) {
          wheel.spin.rotation.x += this.local.speed * dt / Math.max(0.2, wheel.r || 0.4);
        }
      }
    }
    if (model && model.rotor && model.rotor.rotation) model.rotor.rotation.y += dt * 22;
    if (model && model.prop && model.prop.rotation) model.prop.rotation.z += dt * 38;
  }

  updateRemote(dt) {
    if (!this.remoteTarget || !this.remoteModel) return;
    const alpha = Math.min(1, dt * 8);
    this.remote.x += (this.remoteTarget.x - this.remote.x) * alpha;
    this.remote.y += (this.remoteTarget.y - this.remote.y) * alpha;
    this.remote.z += (this.remoteTarget.z - this.remote.z) * alpha;
    this.remote.heading += wrapAngle(this.remoteTarget.heading - this.remote.heading) * alpha;
    this.remote.pitch += ((this.remoteTarget.pitch || 0) - (this.remote.pitch || 0)) * alpha;
    this.positionModel(this.remoteModel, this.remote);
  }

  updateTrafficAuthority(dt) {
    for (const item of this.traffic) {
      const target = item.route[item.routeIndex];
      const dx = target.x - item.x;
      const dz = target.z - item.z;
      const distance = Math.hypot(dx, dz);
      if (distance < 2.5) {
        item.routeIndex = (item.routeIndex + 1) % item.route.length;
        continue;
      }
      item.heading = Math.atan2(dx, dz);
      const step = Math.min(distance, item.speed * dt);
      item.x += Math.sin(item.heading) * step;
      item.z += Math.cos(item.heading) * step;
      item.root.position.set(item.x, hf(item.x, item.z), item.z);
      item.root.rotation.y = item.heading;
      for (const wheel of item.wheels) wheel.rotation.x += step / 0.43;
    }
  }

  updateTrafficRemote(dt) {
    const alpha = Math.min(1, dt * 6);
    for (const item of this.traffic) {
      if (!item.target) continue;
      item.x += (item.target.x - item.x) * alpha;
      item.z += (item.target.z - item.z) * alpha;
      item.heading += wrapAngle(item.target.heading - item.heading) * alpha;
      item.root.position.set(item.x, hf(item.x, item.z), item.z);
      item.root.rotation.y = item.heading;
    }
  }

  updateCamera(dt, width, height) {
    if (!this.local || !this.camera) return;
    this.camera.aspect = width / Math.max(1, height);
    this.camera.updateProjectionMatrix();
    const back = this.localAir ? 34 : 24;
    const up = this.localAir ? 15 : 12;
    const desired = new THREE.Vector3(
      this.local.x - Math.sin(this.local.heading) * back,
      this.local.y + up,
      this.local.z - Math.cos(this.local.heading) * back
    );
    this.camera.position.lerp(desired, Math.min(1, dt * 4));
    this.camera.lookAt(
      this.local.x + Math.sin(this.local.heading) * 7,
      this.local.y + 2,
      this.local.z + Math.cos(this.local.heading) * 7
    );
  }

  update(dt, now, keys = {}) {
    if (!this.active || !this.scene || !this.camera) return;
    const delta = Math.min(0.05, Math.max(0, dt));
    this.updateAuthority();
    this.updateLocal(delta, keys);
    this.updateRemote(delta);

    if (this.authority) {
      this.updateTrafficAuthority(delta);
      if (now - this.lastTrafficSend > 280) {
        this.lastTrafficSend = now;
        this.send({
          type: 'free-drive-traffic-state',
          traffic: this.traffic.map((item) => ({ x: item.x, z: item.z, heading: item.heading }))
        });
      }
    } else {
      this.updateTrafficRemote(delta);
    }

    if (now - this.lastPositionSend > 120) {
      this.lastPositionSend = now;
      this.send({
        type: 'free-drive-position',
        role: this.role,
        powerScore: this.powerScore,
        x: this.local.x,
        y: this.local.y,
        z: this.local.z,
        heading: this.local.heading,
        pitch: this.local.pitch,
        vehicleName: this.vehicleName,
        playerName: this.playerName
      });
    }

    const renderInterval = this.lowPower ? 1000 / 30 : 1000 / 60;
    if (now - this.lastRender < renderInterval) return;
    this.lastRender = now;
    this.updateCamera(delta, window.innerWidth, window.innerHeight);
    this.renderer.render(this.scene, this.camera);
  }

  stop() {
    this.active = false;
    if (this.oldPixelRatio !== null) this.renderer.setPixelRatio(this.oldPixelRatio);
    if (this.oldShadowEnabled !== null) this.renderer.shadowMap.enabled = this.oldShadowEnabled;
    this.scene = null;
    this.camera = null;
    this.localModel = null;
    this.remoteModel = null;
    this.traffic = [];
    this.local = null;
    this.remote = null;
    this.remoteTarget = null;
  }
}
