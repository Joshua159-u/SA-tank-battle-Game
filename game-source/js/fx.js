import * as THREE from 'three';
import { hf } from './terrain.js';

const geoP = new THREE.BoxGeometry(.25, .25, .25);
const geoSmoke = new THREE.SphereGeometry(.5, 8, 6);
const MAX_PARTS = 1024;
const MAX_SMOKE = 96;

function makeInstancedPool(scene, geometry, material, count) {
  const mesh = new THREE.InstancedMesh(geometry, material, count);
  const dummy = new THREE.Object3D();
  dummy.scale.setScalar(0);
  dummy.updateMatrix();
  for (let i = 0; i < count; i++) mesh.setMatrixAt(i, dummy.matrix);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  scene.add(mesh);
  return mesh;
}

export class FX {
  constructor(scene, ground = hf) {
    this.scene = scene;
    this.parts = [];
    this.freeParts = [];
    this.partsPool = [];
    this.debris = [];
    this.ground = ground;
    this.smoke = [];
    this.freeSmoke = [];
    this.smokePool = [];
    this.dummy = new THREE.Object3D();
    this.puffPosition = new THREE.Vector3();
    this.particleColor = new THREE.Color();
    this.particleMesh = makeInstancedPool(
      scene,
      geoP,
      new THREE.MeshBasicMaterial({ color: 0xffffff, vertexColors: true }),
      MAX_PARTS
    );
    this.smokeMesh = makeInstancedPool(
      scene,
      geoSmoke,
      new THREE.MeshBasicMaterial({
        color: 0xffffff, vertexColors: true, transparent: true, opacity: .55, depthWrite: false
      }),
      MAX_SMOKE
    );
    for (let index = 0; index < MAX_PARTS; index++) {
      const particle = {
        index, active: false, pos: new THREE.Vector3(), velocity: new THREE.Vector3(),
        color: new THREE.Color(), life: 0, maxLife: 1, size: 1, gravity: 12
      };
      this.partsPool.push(particle);
      this.freeParts.push(particle);
    }
    for (let index = 0; index < MAX_SMOKE; index++) {
      const smoke = {
        index, active: false, pos: new THREE.Vector3(), color: new THREE.Color(),
        life: 0, maxLife: 1, grow: 0, rise: 0
      };
      this.smokePool.push(smoke);
      this.freeSmoke.push(smoke);
    }
  }
  writeInstance(mesh, index, position, scale) {
    this.dummy.position.copy(position);
    this.dummy.scale.setScalar(scale);
    this.dummy.quaternion.identity();
    this.dummy.updateMatrix();
    mesh.setMatrixAt(index, this.dummy.matrix);
  }
  hideInstance(mesh, index) {
    this.dummy.position.set(0, 0, 0);
    this.dummy.scale.setScalar(0);
    this.dummy.quaternion.identity();
    this.dummy.updateMatrix();
    mesh.setMatrixAt(index, this.dummy.matrix);
  }
  burst(p, col, n, sp, life = .7, size = 1) {
    this.particleColor.set(col);
    for (let i = 0; i < n; i++) {
      const particle = this.freeParts.pop();
      if (!particle) break;
      particle.active = true;
      particle.pos.copy(p);
      particle.velocity.set((Math.random() - .5) * sp, Math.random() * sp, (Math.random() - .5) * sp);
      particle.color.copy(this.particleColor);
      particle.life = life * (.6 + Math.random() * .8);
      particle.maxLife = particle.life;
      particle.size = size * (.6 + Math.random() * .8);
      this.parts.push(particle);
      this.writeInstance(this.particleMesh, particle.index, particle.pos, particle.size);
      this.particleMesh.setColorAt(particle.index, particle.color);
    }
    this.particleMesh.instanceMatrix.needsUpdate = true;
    if (this.particleMesh.instanceColor) this.particleMesh.instanceColor.needsUpdate = true;
  }
  puff(p, col, grow = 2.5, life = 2, rise = 2) {
    const smoke = this.freeSmoke.pop();
    if (!smoke) return;
    smoke.active = true;
    smoke.pos.copy(p);
    smoke.color.set(col);
    smoke.life = life;
    smoke.maxLife = Math.max(.001, life);
    smoke.grow = grow;
    smoke.rise = rise;
    this.smoke.push(smoke);
    this.writeInstance(this.smokeMesh, smoke.index, smoke.pos, 1);
    this.smokeMesh.setColorAt(smoke.index, smoke.color);
    this.smokeMesh.instanceMatrix.needsUpdate = true;
    if (this.smokeMesh.instanceColor) this.smokeMesh.instanceColor.needsUpdate = true;
  }
  // Reuse one scratch vector for recurring ambient smoke. puff() copies it
  // immediately into a pooled smoke object, so no per-puff Vector3 is needed.
  puffAt(x, y, z, col, grow = 2.5, life = 2, rise = 2) {
    if (!this.freeSmoke.length) return false;
    this.puffPosition.set(x, y, z);
    this.puff(this.puffPosition, col, grow, life, rise);
    return true;
  }
  // A wheel that came off: it rolls, bounces down hills, slows and topples over.
  addDebris(d) {
    d.ang = 0; d.tilt = 0;
    // Keep a short rolling-debris window in long battles instead of accumulating clones.
    while (this.debris.length >= 12) {
      const oldest = this.debris.shift();
      this.scene.remove(oldest.m);
    }
    this.debris.push(d);
  }
  step(dt) {
    for (let i = this.parts.length - 1; i >= 0; i--) {
      const particle = this.parts[i];
      particle.velocity.y -= particle.gravity * dt;
      particle.pos.addScaledVector(particle.velocity, dt);
      particle.life -= dt;
      if (particle.life <= 0) {
        particle.active = false;
        this.hideInstance(this.particleMesh, particle.index);
        this.parts[i] = this.parts[this.parts.length - 1];
        this.parts.pop();
        this.freeParts.push(particle);
      } else {
        const fade = Math.max(.2, particle.life / particle.maxLife);
        this.writeInstance(this.particleMesh, particle.index, particle.pos, particle.size * fade);
      }
    }
    if (this.parts.length) this.particleMesh.instanceMatrix.needsUpdate = true;

    for (let i = this.smoke.length - 1; i >= 0; i--) {
      const smoke = this.smoke[i];
      smoke.life -= dt;
      if (smoke.life <= 0) {
        smoke.active = false;
        this.hideInstance(this.smokeMesh, smoke.index);
        this.smoke[i] = this.smoke[this.smoke.length - 1];
        this.smoke.pop();
        this.freeSmoke.push(smoke);
        continue;
      }
      const t = 1 - smoke.life / smoke.maxLife;
      smoke.pos.y += smoke.rise * dt;
      this.writeInstance(this.smokeMesh, smoke.index, smoke.pos, 1 + t * smoke.grow);
      this.particleColor.copy(smoke.color).multiplyScalar(1 - t);
      this.smokeMesh.setColorAt(smoke.index, this.particleColor);
    }
    if (this.smoke.length) {
      this.smokeMesh.instanceMatrix.needsUpdate = true;
      if (this.smokeMesh.instanceColor) this.smokeMesh.instanceColor.needsUpdate = true;
    }

    let activeDebris = 0;
    for (let i = 0; i < this.debris.length; i++) {
      const d = this.debris[i];
      const m = d.m, r = d.r;
      d.life -= dt;
      if (d.life <= 0) {
        // Wheel meshes share geometry/materials with the vehicle, so remove the clone
        // from the scene without disposing those shared resources.
        this.scene.remove(m);
        continue;
      }
      d.vel.y -= 9.81 * dt; m.position.addScaledVector(d.vel, dt);
      const gy = this.ground(m.position.x, m.position.z), e = 1;
      const hx = this.ground(m.position.x + e, m.position.z) - gy, hz = this.ground(m.position.x, m.position.z + e) - gy;
      const lying = d.tilt > 1.2, floor = gy + (lying ? .18 : r);
      if (m.position.y < floor) {
        m.position.y = floor;
        if (d.vel.y < -2) d.vel.y *= -.3; else d.vel.y = 0;
        // roll down the slope, friction slows it
        d.vel.x += -hx * 9.81 * dt * .7; d.vel.z += -hz * 9.81 * dt * .7;
        const sp = Math.hypot(d.vel.x, d.vel.z), fr = Math.max(0, sp - dt * (lying ? 6 : .9));
        if (sp > 0) { d.vel.x *= fr / sp; d.vel.z *= fr / sp; }
        if (fr < 1.6 && !lying) d.tilt += dt * (1.6 - fr) * 1.2;
      }
      const sp = Math.hypot(d.vel.x, d.vel.z);
      if (sp > .05) d.yaw = Math.atan2(d.vel.x, d.vel.z);
      d.ang += (lying ? 0 : sp / r) * dt;
      m.rotation.set(0, 0, 0); m.rotation.order = 'YZX';
      m.rotation.y = d.yaw || 0; m.rotation.z = Math.min(Math.PI / 2, d.tilt); m.rotation.x = d.ang;
      this.debris[activeDebris++] = d;
    }
    this.debris.length = activeDebris;
  }
  clear() {
    for (const particle of this.parts) {
      particle.active = false;
      this.hideInstance(this.particleMesh, particle.index);
      this.freeParts.push(particle);
    }
    for (const smoke of this.smoke) {
      smoke.active = false;
      this.hideInstance(this.smokeMesh, smoke.index);
      this.freeSmoke.push(smoke);
    }
    for (const debris of this.debris) this.scene.remove(debris.m);
    this.parts.length = 0;
    this.smoke.length = 0;
    this.debris.length = 0;
    this.particleMesh.instanceMatrix.needsUpdate = true;
    this.smokeMesh.instanceMatrix.needsUpdate = true;
  }
}
