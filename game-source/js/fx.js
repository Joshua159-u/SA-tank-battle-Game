import * as THREE from 'three';
import { hf } from './terrain.js';

const geoP = new THREE.BoxGeometry(.25, .25, .25);
const geoSmoke = new THREE.SphereGeometry(.5, 8, 6);
const pm = {};
const pmat = (c) => pm[c] || (pm[c] = new THREE.MeshBasicMaterial({ color: c, transparent: true }));

export class FX {
  constructor(scene, ground = hf) {
    this.scene = scene;
    this.parts = [];
    this.debris = [];
    this.ground = ground;
    this.smoke = [];
    this.maxSmoke = 96;
  }
  burst(p, col, n, sp, life = .7, size = 1) {
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(geoP, pmat(col)); m.position.copy(p); m.scale.setScalar(size * (.6 + Math.random() * .8)); this.scene.add(m);
      this.parts.push({ m, life: life * (.6 + Math.random() * .8), v: new THREE.Vector3((Math.random() - .5) * sp, Math.random() * sp, (Math.random() - .5) * sp), g: 12 });
    }
  }
  puff(p, col, grow = 2.5, life = 2, rise = 2) {
    // Bound the number of live smoke meshes during busy multiplayer sessions.
    while (this.smoke.length >= this.maxSmoke) {
      const oldest = this.smoke.shift();
      this.scene.remove(oldest.m);
      oldest.m.material.dispose();
    }
    const material = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: .55, depthWrite: false });
    const m = new THREE.Mesh(geoSmoke, material);
    m.position.copy(p);
    this.scene.add(m);
    this.smoke.push({ m, life, max: life, grow, rise });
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
    for (const p of this.parts) { p.v.y -= p.g * dt; p.m.position.addScaledVector(p.v, dt); p.life -= dt; if (p.life <= 0) this.scene.remove(p.m); }
    this.parts = this.parts.filter((p) => p.life > 0);
    for (const s of this.smoke) {
      s.life -= dt;
      const t = 1 - s.life / s.max;
      s.m.scale.setScalar(1 + t * s.grow);
      s.m.position.y += s.rise * dt;
      s.m.material.opacity = .55 * (1 - t);
      if (s.life <= 0) {
        this.scene.remove(s.m);
        s.m.material.dispose();
      }
    }
    this.smoke = this.smoke.filter((s) => s.life > 0);
    this.debris = this.debris.filter((d) => {
      const m = d.m, r = d.r;
      d.life -= dt;
      if (d.life <= 0) {
        // Wheel meshes share geometry/materials with the vehicle, so remove the clone
        // from the scene without disposing those shared resources.
        this.scene.remove(m);
        return false;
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
      return true;
    });
  }
  clear() {
    [...this.parts, ...this.debris].forEach((p) => this.scene.remove(p.m));
    for (const s of this.smoke) {
      this.scene.remove(s.m);
      s.m.material.dispose();
    }
    this.parts = [];
    this.smoke = [];
    this.debris = [];
  }
}
