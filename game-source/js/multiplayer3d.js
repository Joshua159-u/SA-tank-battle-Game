import * as THREE from 'three';
import {
  MAP_FOG, MAP_NAME, MAP_SKY, MAP_SPAN, SPAWNS, ENEMY_SPAWNS,
  buildWorld, hf, setMap, sky
} from './terrain.js';
import { Unit } from './vehicle.js';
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
    if (this.scene) {
      for (const pulse of this.tagPulses) {
        this.scene.remove(pulse.mesh);
        pulse.mesh.geometry.dispose();
        pulse.mesh.material.dispose();
      }
    }
    this.tagPulses = [];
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
    this.worldObjects = [];
    this.worldUnits = [];
    this.movementObstacles = [];
    this.moveWorld = null;
    this.oldShadowType = null;
    this.tagPulses = [];
    this.lastTagPulse = 0;
    this.tagScores = { local: 0, remote: 0 };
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
    this.oldShadowType = this.renderer.shadowMap.type;
    if (this.lowPower) this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 0.85));
    this.renderer.shadowMap.enabled = !this.lowPower;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    setMap(this.mapId);
    this.scene = new THREE.Scene();
    sky(this.scene, MAP_SKY[0], MAP_SKY[1]);
    this.scene.fog = new THREE.Fog(MAP_FOG, 140, this.mapId === 'drakensberg' ? 3200 : 900);
    this.scene.add(new THREE.HemisphereLight(0xdfe9f5, 0x5d5140, 1.15));
    const sun = new THREE.DirectionalLight(0xfff1dc, 2.4);
    sun.castShadow = !this.lowPower;
    sun.shadow.mapSize.set(this.lowPower ? 512 : 2048, this.lowPower ? 512 : 2048);
    Object.assign(sun.shadow.camera, { left: -45, right: 45, top: 45, bottom: -45, near: 1, far: 200 });
    sun.shadow.bias = -0.0006;
    this.scene.add(sun, sun.target);
    this.worldObjects = buildWorld(this.scene);
    this.movementObstacles = this.worldObjects.filter((object) => object && object.k !== 'tree');
    this.worldUnits = [];
    this.moveWorld = { units: this.worldUnits, obs: this.movementObstacles, knock: () => {} };

    this.camera = new THREE.PerspectiveCamera(66, 1, 0.2, 6000);
    const localSpawn = this.role === 'guest'
      ? (ENEMY_SPAWNS[0] || { x: 126, z: 0 })
      : (SPAWNS[0] || { x: -126, z: 0 });
    const remoteSpawn = this.role === 'guest'
      ? (SPAWNS[0] || { x: -126, z: 0 })
      : (ENEMY_SPAWNS[0] || { x: 126, z: 0 });

    const localHeading = this.role === 'guest' ? -Math.PI / 2 : Math.PI / 2;
    const localX = Number(localSpawn.x) || 0;
    const localZ = Number(localSpawn.z) || 0;
    const remoteX = Number(remoteSpawn.x) || 0;
    const remoteZ = Number(remoteSpawn.z) || 0;
    this.local = {
      x: localX, z: localZ,
      y: hf(localX, localZ),
      heading: localHeading, speed: 0, pitch: 0, roll: 0
    };
    this.remote = {
      x: remoteX, z: remoteZ,
      y: hf(remoteX, remoteZ),
      heading: -localHeading, speed: 0, pitch: 0, roll: 0
    };

    this.localModel = this.makePlayerModel(this.vehicleName, this.local, this.role === 'guest' ? 1 : 0);
    this.remoteModel = this.makePlayerModel(this.vehicleName, this.remote, this.role === 'guest' ? 0 : 1);
    this.localAir = !!this.localModel.unit.air;
    this.local.y = this.localModel.unit.y;
    this.remote.y = this.remoteModel.unit.y;
    this.worldUnits = [this.localModel.unit, this.remoteModel.unit];
    this.moveWorld.units = this.worldUnits;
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
    this.tagPulses = [];
    this.lastTagPulse = 0;
    this.tagScores = { local: 0, remote: 0 };
    this.updateTagHud();
    this.active = true;
    return { mapName: MAP_NAME, lowPower: this.lowPower, powerScore: this.powerScore };
  }

  makePlayerModel(name, state, team = 0) {
    const validName = VEH[name] ? name : this.vehicleName;
    const unit = new Unit(validName, this.scene, {
      x: Number(state && state.x) || 0,
      z: Number(state && state.z) || 0,
      hd: Number(state && state.heading) || 0,
      team,
      camo: 0
    });
    return { name: validName, model: unit.v, root: unit.g, unit, team };
  }

  positionModel(entry, state) {
    if (!entry || !state || !entry.unit) return;
    const unit = entry.unit;
    unit.x = state.x;
    unit.z = state.z;
    unit.y = Number.isFinite(state.y) ? state.y : hf(state.x, state.z);
    unit.hd = state.heading;
    if (unit.air) {
      if (Number.isFinite(state.yawQuaternionX) && unit.q) {
        unit.q.set(
          state.yawQuaternionX,
          state.yawQuaternionY,
          state.yawQuaternionZ,
          state.yawQuaternionW
        ).normalize();
      } else if (unit.q) {
        unit.q.setFromEuler(new THREE.Euler(state.pitch || 0, state.heading, state.roll || 0, 'YXZ'));
      }
      unit.place();
    } else {
      unit.g.position.set(unit.x, unit.y, unit.z);
      unit.g.rotation.order = 'YXZ';
      unit.g.rotation.set(Number(state.pitch) || 0, unit.hd, Number(state.roll) || 0);
    }
  }

  ensureRemoteModel(name) {
    const safeName = VEH[name] ? name : this.vehicleName;
    if (this.remoteModel && this.remoteModel.name === safeName) return;
    if (this.remoteModel) this.scene.remove(this.remoteModel.root);
    const team = this.role === 'guest' ? 0 : 1;
    this.remoteModel = this.makePlayerModel(safeName, this.remote, team);
    this.worldUnits = [this.localModel.unit, this.remoteModel.unit];
    if (this.moveWorld) this.moveWorld.units = this.worldUnits;
    this.positionModel(this.remoteModel, this.remote);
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
      this.opponentName = String(packet.playerName || this.opponentName).slice(0, 30);
      this.updateAuthority();
      const limit = Math.max(50, MAP_SPAN / 2 - 15);
      const x = clamp(packet.x, -limit, limit);
      const z = clamp(packet.z, -limit, limit);
      const y = Number.isFinite(packet.y) ? packet.y : hf(x, z);
      const q = packet.quaternion && [packet.quaternion.x, packet.quaternion.y, packet.quaternion.z, packet.quaternion.w].every(Number.isFinite)
        ? packet.quaternion : null;
      this.remoteTarget = {
        x, y: clamp(y, hf(x, z) - 1, hf(x, z) + 340),
        z, heading: packet.heading,
        speed: Number.isFinite(packet.speed) ? clamp(packet.speed, -150, 250) : 0,
        pitch: Number(packet.pitch) || 0,
        roll: Number(packet.roll) || 0,
        quaternion: q,
        vehicleName: String(packet.vehicleName || this.vehicleName).slice(0, 40),
        seen: performance.now()
      };
      this.ensureRemoteModel(this.remoteTarget.vehicleName);
      return;
    }
    if (packet.type === 'free-drive-tag-pulse') {
      if (packet.role === this.role) return;
      const values = [packet.x, packet.y, packet.z, packet.dx, packet.dy, packet.dz];
      if (!values.every(Number.isFinite)) return;
      const direction = new THREE.Vector3(packet.dx, packet.dy, packet.dz);
      if (direction.lengthSq() < 0.2) return;
      const origin = new THREE.Vector3(packet.x, packet.y, packet.z);
      this.addTagPulse(origin, direction.normalize(), false);
      return;
    }
    if (packet.type === 'free-drive-tag-hit') {
      if (packet.role === this.role) return;
      this.tagScores.remote += 1;
      this.updateTagHud('You were tagged by ' + String(packet.playerName || this.opponentName).slice(0, 30));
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

  updateTagHud(message = '') {
    const score = document.getElementById('mpFreeplayScore');
    if (score) {
      score.textContent = 'TAG SCORE · ' + this.playerName + ' ' + this.tagScores.local +
        ' — ' + this.tagScores.remote + ' ' + this.opponentName;
    }
    const status = document.getElementById('mpFreeplayTagStatus');
    if (status && message) status.textContent = String(message).slice(0, 70);
  }

  addTagPulse(origin, direction, localOwner) {
    if (!this.scene) return;
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.34, 10, 8),
      new THREE.MeshBasicMaterial({ color: 0x68f0ff })
    );
    mesh.position.copy(origin);
    this.scene.add(mesh);
    this.tagPulses.push({
      mesh,
      direction: direction.clone().normalize(),
      distance: 0,
      localOwner: !!localOwner
    });
  }

  fireTagPulse(now) {
    if (!this.scene || !this.localModel || now - this.lastTagPulse < 650) return;
    const unit = this.localModel.unit;
    if (!unit) return;
    this.lastTagPulse = now;
    let direction;
    if (unit.air === 'plane' && unit.q) {
      direction = new THREE.Vector3(0, 0, 1).applyQuaternion(unit.q).normalize();
    } else {
      direction = new THREE.Vector3(Math.sin(unit.hd), 0, Math.cos(unit.hd)).normalize();
    }
    const length = Math.max(2.5, Number(unit.spec && unit.spec.m && unit.spec.m.L) * 0.45 || 3);
    const height = unit.air ? 1.2 : Math.max(1.1, Number(unit.spec && unit.spec.m && unit.spec.m.H) * 0.52 || 1.1);
    const origin = new THREE.Vector3(unit.x, unit.y + height, unit.z).addScaledVector(direction, length);
    this.addTagPulse(origin, direction, true);
    this.send({
      type: 'free-drive-tag-pulse',
      role: this.role,
      x: origin.x, y: origin.y, z: origin.z,
      dx: direction.x, dy: direction.y, dz: direction.z,
      playerName: this.playerName
    });
  }

  updateTagPulses(dt, now) {
    if (!this.scene || !this.tagPulses.length) return;
    const speed = 88;
    for (let i = this.tagPulses.length - 1; i >= 0; i--) {
      const pulse = this.tagPulses[i];
      const previous = pulse.mesh.position.clone();
      const step = pulse.direction.clone().multiplyScalar(speed * dt);
      pulse.mesh.position.add(step);
      pulse.distance += step.length();

      if (pulse.localOwner && this.remoteTarget && this.remoteModel &&
          now - this.remoteTarget.seen < 2200) {
        const targetUnit = this.remoteModel.unit;
        const target = new THREE.Vector3(
          this.remote.x,
          this.remote.y + (targetUnit && targetUnit.air ? 1.4 : 0.9),
          this.remote.z
        );
        const stepLengthSq = step.lengthSq();
        const along = stepLengthSq > 0
          ? clamp(target.clone().sub(previous).dot(step) / stepLengthSq, 0, 1)
          : 0;
        const closest = previous.clone().addScaledVector(step, along);
        if (closest.distanceToSquared(target) <= 14.44) {
          this.tagScores.local += 1;
          this.updateTagHud('You tagged ' + this.opponentName);
          this.send({
            type: 'free-drive-tag-hit',
            role: this.role,
            playerName: this.playerName
          });
          this.scene.remove(pulse.mesh);
          pulse.mesh.geometry.dispose();
          pulse.mesh.material.dispose();
          this.tagPulses.splice(i, 1);
          continue;
        }
      }

      if (pulse.distance > 112) {
        this.scene.remove(pulse.mesh);
        pulse.mesh.geometry.dispose();
        pulse.mesh.material.dispose();
        this.tagPulses.splice(i, 1);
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
    const unit = this.localModel && this.localModel.unit;
    if (!unit) return;
    const throttle = (keys.w || keys.arrowup ? 1 : 0) - (keys.s || keys.arrowdown ? 1 : 0);
    const turn = (keys.d || keys.arrowright ? 1 : 0) - (keys.a || keys.arrowleft ? 1 : 0);
    const input = { thr: throttle, steer: turn, brake: false };

    if (unit.air === 'heli') {
      input.lift = (keys.e ? 1 : 0) - (keys.q ? 1 : 0);
    } else if (unit.air === 'plane') {
      input.aimDir = new THREE.Vector3(0, 0, 1).applyQuaternion(unit.q);
      input.roll = turn;
      input.yaw = (keys.q ? 1 : 0) - (keys.e ? 1 : 0);
    }

    unit.drive(dt, input, this.moveWorld || { units: this.worldUnits, obs: this.movementObstacles, knock: () => {} });

    this.local.x = unit.x;
    this.local.y = unit.y;
    this.local.z = unit.z;
    this.local.heading = unit.hd;
    this.local.speed = unit.spd;
    this.local.pitch = unit.g.rotation.x || 0;
    this.local.roll = unit.g.rotation.z || 0;
  }

  updateRemote(dt) {
    if (!this.remoteTarget || !this.remoteModel || !this.remoteModel.unit) return;
    const alpha = Math.min(1, dt * 8);
    this.remote.x += (this.remoteTarget.x - this.remote.x) * alpha;
    this.remote.y += (this.remoteTarget.y - this.remote.y) * alpha;
    this.remote.z += (this.remoteTarget.z - this.remote.z) * alpha;
    this.remote.heading += wrapAngle(this.remoteTarget.heading - this.remote.heading) * alpha;
    this.remote.pitch += (this.remoteTarget.pitch - this.remote.pitch) * alpha;
    this.remote.roll += (this.remoteTarget.roll - this.remote.roll) * alpha;
    this.remote.speed += (this.remoteTarget.speed - this.remote.speed) * alpha;

    const entry = this.remoteModel;
    const unit = entry.unit;
    unit.x = this.remote.x;
    unit.y = this.remote.y;
    unit.z = this.remote.z;
    unit.hd = this.remote.heading;
    if (unit.air && this.remoteTarget.quaternion) {
      const targetQ = new THREE.Quaternion(
        this.remoteTarget.quaternion.x,
        this.remoteTarget.quaternion.y,
        this.remoteTarget.quaternion.z,
        this.remoteTarget.quaternion.w
      );
      unit.q.slerp(targetQ, alpha);
      unit.place();
    } else {
      unit.g.position.set(unit.x, unit.y, unit.z);
      unit.g.rotation.order = 'YXZ';
      unit.g.rotation.set(this.remote.pitch, this.remote.heading, this.remote.roll);
    }

    for (const wheel of unit.v.wheels || []) {
      if (wheel && wheel.spin && wheel.spin.rotation) {
        wheel.spin.rotation.x += this.remote.speed * dt / Math.max(0.2, wheel.r || 0.4);
      }
    }
    for (const track of unit.v.tracks || []) {
      if (track && track.tex) track.tex.offset.x -= this.remote.speed * dt * 5.5;
    }
    if (unit.v.rotor && unit.v.rotor.rotation) unit.v.rotor.rotation.y += dt * 22;
    if (unit.v.tailRotor && unit.v.tailRotor.rotation) unit.v.tailRotor.rotation.x += dt * 40;
    if (unit.v.prop && unit.v.prop.rotation) unit.v.prop.rotation.z += dt * 38;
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
    const unit = this.localModel && this.localModel.unit;
    if (!unit || !this.camera) return;
    this.camera.aspect = width / Math.max(1, height);
    const direction = unit.air === 'plane'
      ? new THREE.Vector3(0, 0, 1).applyQuaternion(unit.q).normalize()
      : new THREE.Vector3(Math.sin(unit.hd), 0, Math.cos(unit.hd));
    const focusHeight = unit.air ? 2 : unit.spec.m.clr + unit.spec.m.H + 0.9;
    const focus = new THREE.Vector3(unit.x, unit.y + focusHeight, unit.z);
    const distance = unit.air === 'plane' ? 17 : unit.air === 'heli' ? 19 : 8 + unit.spec.m.L * 0.9;
    const cameraPosition = focus.clone().addScaledVector(direction, -distance);
    cameraPosition.y += unit.air === 'plane' ? 3.5 : 1.4;
    cameraPosition.y = Math.max(cameraPosition.y, hf(cameraPosition.x, cameraPosition.z) + 1.2);
    this.camera.position.lerp(cameraPosition, unit.air === 'plane' ? Math.min(1, dt * 12) : 1);
    this.camera.lookAt(this.camera.position.clone().add(direction));
    this.camera.fov += (62 - this.camera.fov) * Math.min(1, dt * 10);
    this.camera.updateProjectionMatrix();
  }

  update(dt, now, keys = {}) {
    if (!this.active || !this.scene || !this.camera) return;
    const delta = Math.min(0.05, Math.max(0, dt));
    this.updateAuthority();
    this.updateLocal(delta, keys);
    this.updateRemote(delta);
    if (keys.space) this.fireTagPulse(now);
    this.updateTagPulses(delta, now);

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
        roll: this.local.roll,
        speed: this.local.speed,
        quaternion: this.localModel && this.localModel.unit && this.localModel.unit.air
          ? {
              x: this.localModel.unit.q.x,
              y: this.localModel.unit.q.y,
              z: this.localModel.unit.q.z,
              w: this.localModel.unit.q.w
            }
          : null,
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
    if (this.oldShadowType !== null) this.renderer.shadowMap.type = this.oldShadowType;
    this.scene = null;
    this.camera = null;
    this.localModel = null;
    this.remoteModel = null;
    this.traffic = [];
    this.local = null;
    this.remote = null;
    this.remoteTarget = null;
    this.worldObjects = [];
    this.worldUnits = [];
    this.movementObstacles = [];
    this.moveWorld = null;
  }
}
