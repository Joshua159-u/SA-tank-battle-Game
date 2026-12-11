import * as THREE from 'three';
import { VEH, SHELL, MOD, NATIONS } from './data.js';
import { Unit } from './vehicle.js';
import { setView, paintDamage } from './models.js';
import { predict, resolveHit } from './damage.js';
import { FX } from './fx.js';

const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
function makeAnalysisBullet(color, radius = .034, length = .48) {
  const group = new THREE.Group();
  const material = new THREE.MeshBasicMaterial({ color, depthTest: false });
  const body = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, length * .68, 8).rotateX(Math.PI / 2), material);
  const nose = new THREE.Mesh(new THREE.ConeGeometry(radius * 1.08, length * .32, 8).rotateX(Math.PI / 2), material);
  nose.position.z = length * .5;
  group.add(body, nose);
  return group;
}
function disposeAnalysisBullet(group) {
  if (!group) return;
  group.traverse((part) => {
    if (!part.isMesh) return;
    part.geometry?.dispose();
    part.material?.dispose();
  });
}

function standLabel(title, detail) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = 'rgba(12,18,24,.94)'; g.fillRect(0, 0, c.width, c.height);
  g.strokeStyle = '#c79b3b'; g.lineWidth = 6; g.strokeRect(3, 3, c.width - 6, c.height - 6);
  g.fillStyle = '#f3f4f6'; g.font = '700 30px system-ui'; g.textAlign = 'center'; g.textBaseline = 'middle';
  let name = String(title || 'Ammo'); if (name.length > 25) name = name.slice(0, 23) + '…';
  g.fillText(name, 256, 43);
  g.fillStyle = '#fcd34d'; g.font = '800 24px system-ui'; g.fillText(String(detail || ''), 256, 91);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function concreteTex() {
  const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d');
  g.fillStyle = '#8d8a83'; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 9000; i++) { g.fillStyle = `rgba(${Math.random() < .5 ? '40,38,35' : '230,225,215'},${Math.random() * .06})`; g.fillRect(Math.random() * 512, Math.random() * 512, 3, 3); }
  g.strokeStyle = 'rgba(40,40,40,.5)'; g.lineWidth = 2; for (let i = 0; i <= 4; i++) { g.beginPath(); g.moveTo(i * 128, 0); g.lineTo(i * 128, 512); g.moveTo(0, i * 128); g.lineTo(512, i * 128); g.stroke(); }
  // tyre / track marks
  g.fillStyle = 'rgba(50,48,44,.35)';
  for (let r = 0; r < 3; r++) for (let i = 0; i < 26; i++) { g.save(); g.translate(60 + r * 170, i * 20); g.rotate(.3); g.fillRect(-14, 0, 28, 8); g.restore(); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(6, 6); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

export class Hangar {
  constructor(renderer) {
    this.RN = renderer;
    const sc = this.scene = new THREE.Scene();
    { const c = document.createElement('canvas'); c.width = 2; c.height = 256; const g = c.getContext('2d'), gr = g.createLinearGradient(0, 0, 0, 256);
      gr.addColorStop(0, '#5f8fc4'); gr.addColorStop(.5, '#b7cde0'); gr.addColorStop(1, '#e8dcc4'); g.fillStyle = gr; g.fillRect(0, 0, 2, 256);
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; sc.background = t; }
    sc.fog = new THREE.Fog(0xcfd8de, 80, 420);
    sc.add(new THREE.HemisphereLight(0xdfe9f5, 0x6b5a45, 1.1));
    const sun = this.sun = new THREE.DirectionalLight(0xfff1dc, 2.6); sun.position.set(-18, 26, 14); sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -14, right: 14, top: 14, bottom: -14, near: 1, far: 80 }); sun.shadow.bias = -.0005; sc.add(sun);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(120, 120), new THREE.MeshStandardMaterial({ map: concreteTex(), roughness: .95 })); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; sc.add(floor);
    const grass = new THREE.Mesh(new THREE.PlaneGeometry(900, 900), new THREE.MeshLambertMaterial({ color: 0x7a7a45 })); grass.rotation.x = -Math.PI / 2; grass.position.y = -.02; sc.add(grass);
    // autumn trees
    const tg = new THREE.ConeGeometry(2.4, 8, 8), sg = new THREE.SphereGeometry(3, 9, 7), trunk = new THREE.CylinderGeometry(.25, .35, 3, 6);
    const cols = [0xc4692a, 0xd99a2b, 0x9a4a22, 0x3f5a2a, 0xb8862a, 0x6b7a2a];
    // Keep randomly placed trees away from the hangar complex and the original barn.
    const buildingClearance = [
      [-27, 48, 27],  // Main hangar
      [-1, 58, 29],   // Workshop / central building
      [29, 47, 24],   // Side building
      [43, 30, 17],   // Small service shed
      [-34, -30, 20]  // Original barn
    ];
    for (let i = 0; i < 70; i++) {
      const a = i / 70 * Math.PI * 2 + Math.random() * .1, d = 62 + Math.random() * 70;
      const x = Math.cos(a) * d, z = Math.sin(a) * d, conifer = Math.random() < .35;
      if (buildingClearance.some(([bx, bz, radius]) => Math.hypot(x - bx, z - bz) < radius)) continue;
      const t = new THREE.Mesh(trunk, new THREE.MeshLambertMaterial({ color: 0x4a3420 })); t.position.set(x, 1.5, z); sc.add(t);
      const f = new THREE.Mesh(conifer ? tg : sg, new THREE.MeshLambertMaterial({ color: conifer ? 0x2f4a26 : cols[i % cols.length] }));
      f.position.set(x, conifer ? 6.5 : 5.5, z); f.scale.setScalar(1 + Math.random() * .8); sc.add(f);
    }
    // mountains
    for (let i = 0; i < 16; i++) {
      const a = i / 16 * Math.PI * 2, d = 330 + Math.random() * 40, h = 60 + Math.random() * 70;
      const m = new THREE.Mesh(new THREE.ConeGeometry(90 + Math.random() * 50, h, 7), new THREE.MeshLambertMaterial({ color: 0x8f97a0 }));
      m.position.set(Math.cos(a) * d, h / 2 - 2, Math.sin(a) * d); sc.add(m);
      const cap = new THREE.Mesh(new THREE.ConeGeometry(30, h * .3, 7), new THREE.MeshLambertMaterial({ color: 0xf2f4f6 })); cap.position.set(m.position.x, h - h * .15 - 2, m.position.z); sc.add(cap);
    }
    // props: floodlight towers, concrete barriers, a crane / gun mount, crates
    const grey = new THREE.MeshStandardMaterial({ color: 0x9a9890, roughness: .9 }), dark = new THREE.MeshStandardMaterial({ color: 0x3a3d40, roughness: .7 });
    [[-22, -26], [24, -24], [30, 14]].forEach(([x, z]) => {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(.2, .3, 18, 8), dark); p.position.set(x, 9, z); p.castShadow = true; sc.add(p);
      for (let i = 0; i < 4; i++) { const l = new THREE.Mesh(new THREE.BoxGeometry(1, .8, .3), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff6d5, emissiveIntensity: .6 })); l.position.set(x + (i % 2 - .5) * 1.2, 17.5 + (i >> 1) * .9, z); l.lookAt(0, 0, 0); sc.add(l); }
    });
    for (let i = 0; i < 6; i++) { const b = new THREE.Mesh(new THREE.BoxGeometry(2.8, 1.1, .7), grey); b.position.set(16 + (i % 3) * 3, .55, -18 - (i / 3 | 0) * 1.2); b.castShadow = b.receiveShadow = true; sc.add(b); }
    [[-14, -12], [-15.5, -11], [-14.5, -10]].forEach(([x, z], i) => { const c = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.1, 1.4), new THREE.MeshStandardMaterial({ color: i % 2 ? 0x6b5a3a : 0x4f5a3a })); c.position.set(x, .55 + (i === 2 ? 1.1 : 0), z); c.castShadow = true; sc.add(c); });
    // Original barn: keep its original position and group orientation.
    // The curved gable/roof end faces the viewing side; do not yaw-rotate the barn group.
    {
      const barn = new THREE.Group();
      barn.position.set(-34, 0, -30);
      sc.add(barn);

      const barnWall = new THREE.MeshStandardMaterial({ color: 0x7d7468, roughness: 0.92 });
      const barnRoof = new THREE.MeshStandardMaterial({ color: 0x5a5e62, roughness: 0.85 });

      const walls = new THREE.Mesh(new THREE.BoxGeometry(14, 7, 10), barnWall);
      walls.position.y = 3.5;
      walls.castShadow = true;
      walls.receiveShadow = true;
      barn.add(walls);

      const curvedRoof = new THREE.Mesh(
        new THREE.CylinderGeometry(7.5, 7.5, 14, 24, 1, false, 0, Math.PI),
        barnRoof
      );
      // Preserve the original barn's roof-axis orientation.
      curvedRoof.rotation.z = Math.PI / 2;
      curvedRoof.position.y = 7;
      curvedRoof.castShadow = true;
      barn.add(curvedRoof);
    }
    // Maintenance buildings are placed ahead of the vehicle (+Z). The default hangar
    // camera starts behind the vehicle so these buildings appear in its forward view.
    const backWall = new THREE.MeshStandardMaterial({ color: 0x777b78, roughness: .92 });
    const backRoof = new THREE.MeshStandardMaterial({ color: 0x454b50, metalness: .22, roughness: .72 });
    const backDoor = new THREE.MeshStandardMaterial({ color: 0x343b40, roughness: .88 });
    const makeBackdropBuilding = (x, z, w, h, d, tint = backWall) => {
      const group = new THREE.Group();
group.position.set(x, 0, z);

// Rotate the building entrance towards the tank.
group.rotation.y = Math.atan2(-x, -z);

sc.add(group);
      const shell = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), tint); shell.position.y = h / 2; shell.castShadow = true; shell.receiveShadow = true; group.add(shell);
      const roof = new THREE.Mesh(new THREE.BoxGeometry(w + .8, .45, d + .8), backRoof); roof.position.y = h + .2; roof.castShadow = true; group.add(roof);
      const door = new THREE.Mesh(new THREE.BoxGeometry(w * .34, h * .72, .16), backDoor); door.position.set(0, h * .36, d / 2 + .09); group.add(door);
      for (const side of [-1, 1]) {
        const window = new THREE.Mesh(new THREE.BoxGeometry(w * .11, h * .18, .12), new THREE.MeshStandardMaterial({ color: 0x9db5c2, emissive: 0x283d49, emissiveIntensity: .15, roughness: .45 }));
        window.position.set(side * w * .34, h * .68, d / 2 + .08); group.add(window);
      }
      return group;
    };
    makeBackdropBuilding(-27, 48, 25, 8, 18);
    makeBackdropBuilding(-1, 58, 32, 10, 20, new THREE.MeshStandardMaterial({ color: 0x898b86, roughness: .9 }));
    makeBackdropBuilding(29, 47, 23, 7, 16);
    // Smaller service shed sits off to the right of the forward hangar backdrop.
    makeBackdropBuilding(43, 30, 13, 5, 11, new THREE.MeshStandardMaterial({ color: 0x6c7776, roughness: .94 }));

    this.cam = new THREE.PerspectiveCamera(42, 1, .1, 1500);
    this.yaw = Math.PI + .7; this.pitch = .18; this.dist = 13; this.tgtDist = 13; this.idle = 0;
    this.fx = new FX(sc, () => 0);
    this.mode = 'off'; this.inspect = false;
    this.RC = new THREE.Raycaster(); this.mv = new THREE.Vector2(); this.shots = new THREE.Group(); sc.add(this.shots);
    this.ammoDisplay = new THREE.Group(); this.ammoDisplay.name = 'hangar-ammunition-display';
    this.ammoStandWidth = 0; this.ammoStandOffset = 0;
    this.attacker = { nat: 'USSR', veh: 'T-54', ammo: 0 };
  }

  show(name, camo) {
    // Build the next vehicle first. If its model throws, keep the previous
    // hangar vehicle visible instead of leaving the scene empty.
    const u = new Unit(name, this.scene, { camo });
    // Ordinary Hangar X-ray keeps its original module palette. Pen X-ray has
    // its own black/yellow/orange/red damage-state palette.
    u.v.xrayStyle = 'hangar';
    if (this.unit) this.scene.remove(this.unit.g);
    this.fx.clear(); this.clearShots();
    this.unit = u;
    u.onDebris = (d) => this.fx.addDebris(d);
    u.x = 0; u.y = 0; u.z = 0;
    if (u.air) {
      u.q.setFromAxisAngle(new THREE.Vector3(1, 0, 0), -(u.v.root.userData.restPitch || 0));
      u.vel.set(0, 0, 0);
      if (u.air === 'plane') {
        const cg = u.worldCgOffset();
        u.x = cg.x; u.y = cg.y; u.z = cg.z;
      }
    }
    u.place();
    if (u.air === 'plane') {
      // The aircraft model uses its CG as the root origin. Use the actual
      // rotated model bounds so every aircraft's landing gear rests on y=0.
      u.g.updateMatrixWorld(true);
      const bounds = new THREE.Box3().setFromObject(u.g);
      if (Number.isFinite(bounds.min.y)) {
        u.y -= bounds.min.y;
        u.place();
      }
    }
    this.buildAmmoStand(u);
    const V = VEH[name];
    this.focusY = V.plane ? .15 : V.heli ? 2 : (V.m.clr + V.m.H) * .8;
    this.tgtDist = V.plane || V.heli ? Math.max(15, Math.max(u.v.L, u.v.W) * 2.2) : Math.max(9.5, V.m.L * 1.75);
    if (u.v.tu) { u.v.tu.rotation.y = 0; }
    setView(u.v, this.inspect && this.mode !== 'off' ? this.mode : 'normal');
    if (this.inspect && (this.mode === 'xray' || this.mode === 'pen')) paintDamage(u.v, null);
  }
  clearShots() { while (this.shots.children.length) this.shots.remove(this.shots.children[0]); this.lastR = null; }

  // Hangar ammo display: upright plate facing the vehicle, with a separated vertical display round.
  // Plate depth is a visual-only scale from the in-game penetration rating.
  buildAmmoStand(unit) {
    this.ammoDisplay.removeFromParent();
    this.ammoDisplay.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) {
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        mats.forEach((m) => { if (m.map) m.map.dispose(); m.dispose(); });
      }
    });
    this.ammoDisplay.clear();
    // Show every gun ammunition option plus the aircraft's secondary store, even when a loadout has zero rounds loaded.
    const items = unit.air === 'plane'
      ? unit.spec.gun.ammo.map((a, i) => ({ ...a, c: unit.ammo[i]?.c ?? 0, max: unit.ammo[i]?.max ?? a.c }))
          .concat(unit.spec.sec ? [{ ...unit.spec.sec, c: unit.sec?.c ?? 0, max: unit.sec?.max ?? unit.spec.sec.c }] : [])
      : unit.ammo.concat(unit.sec ? [unit.sec] : []);
    this.ammoStandWidth = 0;
    if (!items.length) return;

    const spacing = .9;
    this.ammoStandWidth = .82;
    const rowAngle = 0; // A straight row along the vehicle, not a diagonal offset.
    const rowX = -Math.sin(rowAngle), rowZ = Math.cos(rowAngle);
    items.forEach((a, i) => {
      const stand = new THREE.Group();
      const rowOffset = (i - (items.length - 1) / 2) * spacing;
      stand.position.set(rowX * rowOffset, 0, rowZ * rowOffset);
      this.ammoDisplay.add(stand);

      const baseMat = new THREE.MeshStandardMaterial({ color: 0x4f5658, metalness: .62, roughness: .72 });
      const postMat = new THREE.MeshStandardMaterial({ color: 0x858b8e, metalness: .72, roughness: .48 });
      const steelMat = new THREE.MeshStandardMaterial({ color: 0x9da19d, metalness: .68, roughness: .58, side: THREE.DoubleSide });
      const pad = new THREE.Mesh(new THREE.BoxGeometry(.82, .035, .36), baseMat);
      pad.position.y = .0175;
      pad.castShadow = pad.receiveShadow = true;
      stand.add(pad);

      // The round stands vertically; its mid-body is aligned with the plate's opening.
      const holeY = .55;
      const plateW = .25, plateH = .30, holeR = .041;
      const rating = Math.max(0, Number(a.pen) || 0);
      // Visual-only game display scaling, not real-world armour or penetration data.
      const thickness = .012 + THREE.MathUtils.clamp(rating / 1000, 0, 1) * .055;

      // Upright plate support feet.
      for (const side of [-1, 1]) {
        const brace = new THREE.Mesh(new THREE.BoxGeometry(.045, holeY - plateH / 2 - .035, .035), postMat);
        brace.position.set(.36, (.035 + holeY - plateH / 2) / 2, side * .085);
        brace.castShadow = brace.receiveShadow = true;
        stand.add(brace);
      }

      const shape = new THREE.Shape();
      shape.moveTo(-plateW / 2, -plateH / 2);
      shape.lineTo(plateW / 2, -plateH / 2);
      shape.lineTo(plateW / 2, plateH / 2);
      shape.lineTo(-plateW / 2, plateH / 2);
      shape.closePath();
      const hole = new THREE.Path();
      hole.absarc(0, 0, holeR, 0, Math.PI * 2, true);
      shape.holes.push(hole);
      const plateGeo = new THREE.ExtrudeGeometry(shape, {
        depth: thickness, bevelEnabled: true, bevelSegments: 2, steps: 1,
        bevelSize: .003, bevelThickness: .002
      });
      plateGeo.computeVertexNormals();

      const plateMount = new THREE.Group();
      plateMount.position.set(.36, holeY, 0);
      // The vertical plate faces inward, toward the tank; leave a visible air gap to the round.
      plateMount.rotation.y = Math.PI / 2;
      stand.add(plateMount);
      const plate = new THREE.Mesh(plateGeo, steelMat);
      plate.position.z = -thickness / 2;
      plate.castShadow = plate.receiveShadow = true;
      plateMount.add(plate);

      const holeShade = new THREE.Mesh(new THREE.CircleGeometry(holeR * .88, 24),
        new THREE.MeshBasicMaterial({ color: 0x171a1b, side: THREE.DoubleSide }));
      holeShade.position.z = -thickness / 2 - .004;
      plateMount.add(holeShade);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(holeR, .005, 6, 24),
        new THREE.MeshStandardMaterial({ color: 0xc3c7c3, metalness: .82, roughness: .38 }));
      rim.position.z = thickness / 2 + .004;
      plateMount.add(rim);

      // The display silhouette follows this vehicle's game ammunition class.
      // These are decorative proportions, not real-world projectile dimensions.
      const type = String(a.t || '').toUpperCase();
      const family = type === 'ROCKET' ? 'rocket'
        : type === 'ATGM' ? 'missile'
        : /^(APFSDS|APDS|APCR|AP|APHE)$/.test(type) ? 'kinetic'
        : /^(HE|HEM|HESH|AC_HE)$/.test(type) ? 'blast'
        : type === 'HEAT' ? 'special'
        : /^(AC_AP|MG)$/.test(type) ? 'small'
        : 'standard';
      const profile = family === 'kinetic'
        ? { radius: .026, length: .31, nose: .085, tint: 0xb8c0b5 }
        : family === 'blast'
          ? { radius: .046, length: .22, nose: .045, tint: 0xd68a42 }
          : family === 'special'
            ? { radius: .036, length: .26, nose: .09, tint: 0xb6a05b }
            : family === 'rocket'
              ? { radius: .043, length: .245, nose: .085, tint: 0x9b9f83 }
              : family === 'missile'
                ? { radius: .031, length: .30, nose: .095, tint: 0x9da99b }
                : family === 'small'
                  ? { radius: .024, length: .19, nose: .045, tint: 0x9da99b }
                  : { radius: .036, length: .255, nose: .07, tint: 0x9da99b };
      const ammoColor = {
        APFSDS: 0x9db7a5, APDS: 0xb5bcb7, APCR: 0xa8c0cb, AP: 0xa6a99c,
        APHE: 0xc09b55, HE: 0x87955f, HEM: 0x73865e, HESH: 0x8e745a,
        HEAT: 0xb98b4d, AC_AP: 0xd2aa68, AC_HE: 0xe28c59, MG: 0xe2c16e,
        ATGM: 0x9cad9f, ROCKET: 0x83946d
      };
      profile.tint = ammoColor[type] || profile.tint;
      const ammoX = .10, baseCapLength = .055;
      const isAircraft = unit.air === 'plane';
      const ammoCenterY = isAircraft ? .035 + profile.radius + .008 : .55;
      if (!isAircraft) {
        const ammoBottom = profile.length / 2 + baseCapLength;
        const ammoBaseY = ammoCenterY - ammoBottom - .009;
        const supportHeight = Math.max(.12, ammoBaseY - .035);
        const ammoPost = new THREE.Mesh(new THREE.CylinderGeometry(.014, .019, supportHeight, 10), postMat);
        ammoPost.position.set(ammoX, .035 + supportHeight / 2, 0);
        ammoPost.castShadow = true;
        stand.add(ammoPost);
        const cradle = new THREE.Mesh(new THREE.BoxGeometry(.12, .018, .105), postMat);
        cradle.position.set(ammoX, ammoBaseY, 0);
        cradle.castShadow = cradle.receiveShadow = true;
        stand.add(cradle);
        const retainingBand = new THREE.Mesh(new THREE.TorusGeometry(profile.radius + .009, .006, 6, 20),
          new THREE.MeshStandardMaterial({ color: 0x6f7779, metalness: .68, roughness: .48 }));
        retainingBand.rotation.x = Math.PI / 2;
        retainingBand.position.set(ammoX, ammoCenterY - profile.length * .18, 0);
        stand.add(retainingBand);
      }

      const ammoModel = new THREE.Group();
      ammoModel.position.set(ammoX, ammoCenterY, 0);
      // Aircraft rounds lie horizontally on the floor pad; ground-vehicle rounds stay upright.
      ammoModel.rotation.set(0, 0, isAircraft ? Math.PI / 2 : 0);
      ammoModel.userData.previewFamily = family;
      stand.add(ammoModel);

      const shellMat = new THREE.MeshStandardMaterial({ color: profile.tint, metalness: .42, roughness: .48 });
      const caseMat = new THREE.MeshStandardMaterial({ color: 0x858b86, metalness: .62, roughness: .5 });
      const body = new THREE.Mesh(new THREE.CylinderGeometry(profile.radius, profile.radius, profile.length, 14), shellMat);
      body.castShadow = true;
      ammoModel.add(body);
      const nose = new THREE.Mesh(new THREE.ConeGeometry(profile.radius, profile.nose, 12), shellMat);
      nose.position.y = profile.length / 2 + profile.nose / 2;
      nose.castShadow = true;
      ammoModel.add(nose);
      const baseCap = new THREE.Mesh(new THREE.CylinderGeometry(profile.radius + .003, profile.radius + .003, baseCapLength, 14), caseMat);
      baseCap.position.y = -(profile.length / 2 + baseCapLength / 2);
      baseCap.castShadow = true;
      ammoModel.add(baseCap);
      const band = new THREE.Mesh(new THREE.TorusGeometry(profile.radius + .002, .0045, 5, 16),
        new THREE.MeshStandardMaterial({ color: 0xc3b58a, metalness: .72, roughness: .4 }));
      band.rotation.x = Math.PI / 2;
      band.position.y = -profile.length * .2;
      ammoModel.add(band);

      // Recognisable, simplified game silhouettes for rockets and guided missiles.
      if (family === 'rocket' || family === 'missile') {
        const finMat = new THREE.MeshStandardMaterial({
          color: family === 'rocket' ? 0x747d65 : 0x87918a,
          metalness: .28, roughness: .66, side: THREE.DoubleSide
        });
        const finShape = new THREE.Shape();
        finShape.moveTo(profile.radius * .55, -profile.length * .22);
        finShape.lineTo(profile.radius * 2.55, -profile.length * .22);
        finShape.lineTo(profile.radius * 1.9, -profile.length * .48);
        finShape.lineTo(profile.radius * .55, -profile.length * .43);
        finShape.closePath();
        const finGeo = new THREE.ExtrudeGeometry(finShape, {
          depth: .008, bevelEnabled: true, bevelSegments: 1,
          steps: 1, bevelSize: .001, bevelThickness: .001
        });
        finGeo.translate(0, 0, -.004);
        for (let finIndex = 0; finIndex < 4; finIndex++) {
          const fin = new THREE.Mesh(finGeo, finMat);
          fin.rotation.y = finIndex * Math.PI / 2;
          fin.castShadow = true;
          fin.receiveShadow = true;
          ammoModel.add(fin);
        }
        const nozzle = new THREE.Mesh(
          new THREE.CylinderGeometry(profile.radius * .72, profile.radius * 1.12, .035, 12),
          caseMat
        );
        nozzle.position.y = -profile.length / 2 - .006;
        nozzle.castShadow = true;
        ammoModel.add(nozzle);
      }

      // Invisible generous hit volume makes the hover preview easier to trigger.
      const hoverHit = new THREE.Mesh(
        new THREE.CylinderGeometry(Math.max(.065, profile.radius * 1.8), Math.max(.065, profile.radius * 1.8), profile.length + profile.nose + .12, 10),
        new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
      );
      hoverHit.position.y = profile.nose / 2;
      ammoModel.add(hoverHit);

      // Store full game ammo details on the round itself for the hover panel.
      const ammoName = a.n || a.name || a.t || 'Ammo';
      const shellStats = SHELL[a.t] || {};
      const nation = NATIONS.find((entry) => entry.id === unit.spec?.nat) || null;
      const ammoSpec = {
        name: ammoName,
        type: a.t || '—',
        vehicleName: this.unit ? this.unit.name : '',
        weaponName: unit.spec?.gun?.name || '',
        family,
        nation: nation ? nation.name : 'Unknown nation',
        flag: nation ? nation.flagImage : '',
        pen: Math.max(0, Number(a.pen) || 0),
        velocity: Number.isFinite(Number(shellStats.v)) ? Number(shellStats.v) : null,
        ricochet: Number.isFinite(Number(shellStats.ric)) ? Number(shellStats.ric) : null,
        loaded: Number.isFinite(Number(a.c)) ? Number(a.c) : null,
        capacity: Number.isFinite(Number(a.max)) ? Number(a.max) : null,
        reload: Number.isFinite(Number(a.reload)) ? Number(a.reload)
          : Number.isFinite(Number(unit.spec?.gun?.reload)) ? Number(unit.spec.gun.reload) : null
      };
      ammoModel.userData.ammoSpec = ammoSpec;
    });

    unit.g.add(this.ammoDisplay);
    this.positionAmmoStand();
  }

  positionAmmoStand() {
    if (!this.unit || !this.ammoDisplay || !this.ammoStandWidth) return;
    if (this.ammoDisplay.parent !== this.unit.g) this.unit.g.add(this.ammoDisplay);
    const sideOffset = (this.unit.v.W || 3) * .5 + .42;
    if (this.unit.air === 'plane') {
      // The display sits beside the aircraft at floor height, not at its elevated CG root.
      this.unit.g.updateMatrixWorld(true);
      const rootQ = this.unit.g.getWorldQuaternion(new THREE.Quaternion());
      const side = new THREE.Vector3(sideOffset, 0, 0).applyQuaternion(rootQ);
      const floorPoint = new THREE.Vector3(
        this.unit.x + side.x,
        0,
        this.unit.z + side.z
      );
      this.ammoDisplay.position.copy(this.unit.g.worldToLocal(floorPoint));
    } else {
      this.ammoDisplay.position.set(sideOffset, 0, 0);
    }
    // Counter the model's tail-dragger pitch so the ammunition stand remains level.
    const levelPitch = this.unit.air === 'plane' && this.unit.spec?.m?.gear === 'tail'
      ? (this.unit.v.root.userData.restPitch || 0) : 0;
    this.ammoDisplay.rotation.set(levelPitch, Math.PI, 0);
  }

  setMode(m) {
    this.mode = m; this.anim = null; this.clearShots();
    if (!this.unit) return;
    // A fresh replica so earlier test shots don't stay on it.
    if (this.unit.v.modules.some((x) => x.hp < x.max) || !this.unit.alive) this.show(this.unit.name, this.camo);
    setView(this.unit.v, m === 'off' ? 'normal' : m);
    if (m === 'xray' || m === 'pen') paintDamage(this.unit.v, null);
    $('tip').style.display = 'none';
  }

  drag(dx, dy) { this.yaw -= dx * .006; this.pitch = Math.max(-.05, Math.min(1.2, this.pitch + dy * .004)); this.idle = 0; }
  zoom(d) { this.tgtDist = Math.max(5, Math.min(40, this.tgtDist * (1 + d * .001))); }

  frame(dt, vw, vh) {
    this.idle += dt;
    if (!this.inspect && this.idle > 5) this.yaw += dt * .12;
    this.dist += (this.tgtDist - this.dist) * Math.min(1, dt * 6);
    const fy = this.focusY || 1.5;
    this.cam.position.set(Math.sin(this.yaw) * Math.cos(this.pitch) * this.dist, fy + Math.sin(this.pitch) * this.dist + .5, Math.cos(this.yaw) * Math.cos(this.pitch) * this.dist);
    // keep the vehicle a bit right of centre (the info panel sits on the left), like the original hangar
    this.cam.lookAt(0, fy, 0);
    if (!this.inspect) { const r = new THREE.Vector3().setFromMatrixColumn(this.cam.matrixWorld, 0); this.cam.position.addScaledVector(r, -this.dist * .12); }
    this.cam.aspect = vw / vh; this.cam.updateProjectionMatrix();
    this.fx.step(dt);
    if (this.anim) this.stepAnim(dt);
    this.positionAmmoStand();
    if (this.unit && this.unit.v.rotor) this.unit.v.rotor.rotation.y += dt * .3;
    // Keep destroyed X-ray parts blinking red continuously while the inspection view is visible.
    if (this.inspect && this.unit && (this.unit.v.view === 'xray' || this.unit.v.view === 'pen')) {
      paintDamage(this.unit.v, this.lastR && this.lastR.hits);
    }
    this.RN.render(this.scene, this.cam);
  }

  hideAmmoTooltip() {
    const tip = $('tip');
    if (tip) {
      tip.style.display = 'none';
      tip.classList.remove('ammo-tip');
    }
  }

  // Show the selected round's game statistics when the pointer is over the 3D ammo model.
  hoverAmmo(ex, ey, rect) {
    const tip = $('tip');
    if (!tip || !this.unit || !this.ammoDisplay || this.inspect || this.mode !== 'off') {
      this.hideAmmoTooltip();
      return;
    }
    this.mv.set((ex - rect.left) / rect.width * 2 - 1, -((ey - rect.top) / rect.height) * 2 + 1);
    this.RC.setFromCamera(this.mv, this.cam);
    const hit = this.RC.intersectObject(this.ammoDisplay, true).find((entry) => {
      let node = entry.object;
      while (node && node !== this.ammoDisplay) {
        if (node.userData && node.userData.ammoSpec) return true;
        node = node.parent;
      }
      return false;
    });
    if (!hit) {
      this.hideAmmoTooltip();
      return;
    }
    let node = hit.object;
    while (node && node !== this.ammoDisplay && !(node.userData && node.userData.ammoSpec)) node = node.parent;
    const spec = node && node.userData ? node.userData.ammoSpec : null;
    if (!spec) {
      this.hideAmmoTooltip();
      return;
    }
    const esc = (value) => String(value).replace(/[&<>"']/g, (ch) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[ch]);
    const row = (label, value) => '<div class="tt-r"><span>' + esc(label) + '</span><b>' + esc(value) + '</b></div>';
    const section = (title, body) => '<section class="tt-section"><div class="tt-section-title">' + esc(title) + '</div>' + body + '</section>';
    const performance = [
      row('Muzzle velocity', spec.velocity == null ? 'Not modelled' : spec.velocity + ' m/s · game value'),
      row('Ricochet threshold', spec.ricochet == null ? 'Not modelled' : spec.ricochet + '° · game value')
    ].join('');
    const weaponName = spec.weaponName ? row('Main cannon', spec.weaponName) : '';
    const armorRating = row('Penetration (game value)', spec.pen + ' mm');
    const ammunitionState = [
      spec.loaded == null ? '' : row('Loaded rounds', spec.loaded),
      spec.capacity == null ? '' : row('Vehicle capacity', spec.capacity),
      spec.reload == null ? '' : row('Reload time', spec.reload + ' s')
    ].join('');
    const family = ['kinetic', 'blast', 'special', 'small', 'rocket', 'missile'].includes(spec.family) ? spec.family : 'standard';
    const isAcAp = ['AC_AP', 'AC-AP'].includes(String(spec.type || '').toUpperCase());
    // A purely visual pixel scale driven by the game's own rating.
    const impactThicknessPx = 16 + Math.round(Math.min(500, Math.max(0, Number(spec.pen) || 0) / 500 * 48));
    const isImpalaMG = spec.vehicleName === 'Impala Mk I' && String(spec.type).toUpperCase() === 'MG';
    const ammoLook = {
      APFSDS: { main: '#91b7a7', accent: '#d1c88b', edge: '#e0eee6', glow: '#8fe2c4' },
      APDS:   { main: '#aebcb7', accent: '#d2c27f', edge: '#edf2e9', glow: '#b6e0d2' },
      APCR:   { main: '#9bb8c7', accent: '#d2c27f', edge: '#e5f1f5', glow: '#9cd7ed' },
      AP:     { main: '#929d94', accent: '#b9a16a', edge: '#dbe2d9', glow: '#c4d2c8' },
      APHE:   { main: '#aa824d', accent: '#e1c17a', edge: '#f3dfae', glow: '#ffc36d' },
      HE:     { main: '#71874e', accent: '#c8aa60', edge: '#dce7c9', glow: '#ffc06b' },
      HEM:    { main: '#63794d', accent: '#b89c61', edge: '#d8e0c7', glow: '#f6c778' },
      HESH:   { main: '#84674f', accent: '#c19b6a', edge: '#e6d4bc', glow: '#f0b47c' },
      HEAT:   { main: '#ad8144', accent: '#e3c06a', edge: '#f0dfac', glow: '#ffd36d' },
      AC_AP:  { main: '#b18b50', accent: '#e2c16d', edge: '#f2e2b5', glow: '#ffdb84' },
      AC_HE:  { main: '#bd7348', accent: '#e9b66a', edge: '#f4dfb4', glow: '#ff9b5e' },
      MG:     { main: '#b98d43', accent: '#f0cf7b', edge: '#fff0c3', glow: '#ffdf83' },
      ATGM:   { main: '#819b91', accent: '#c4d0bb', edge: '#e5eee8', glow: '#a3e6d0' },
      ROCKET: { main: '#78875c', accent: '#c4b16e', edge: '#e2e8d2', glow: '#ffc47b' }
    };
    const roundLook = ammoLook[String(spec.type || '').toUpperCase()] || ammoLook.AP;
    const impactCopy = {
      kinetic: { title: 'KINETIC GAME EFFECT', note: 'A slim, dart-like game round crosses the single display panel.' },
      blast: { title: 'BLAST ROUND EFFECT', note: 'A short, broad game shell is shown crossing the display panel.' },
      special: { title: 'SPECIAL ROUND EFFECT', note: 'A distinct tapered game round crosses the display panel.' },
      rocket: { title: 'ROCKET EFFECT', note: 'A finned rocket-shaped game projectile crosses the display panel.' },
      missile: { title: 'GUIDED MISSILE EFFECT', note: 'A slim finned missile-shaped game projectile crosses the display panel.' },
      small: { title: 'COMPACT EFFECT', note: 'A compact game round crosses the display panel.' },
      standard: { title: 'IMPACT EVENT', note: 'A standard game round crosses the display panel.' }
    };
    const impactInfo = impactCopy[family] || impactCopy.standard;
    const roundSvgArtBase = family === 'rocket'
      ? '<ellipse cx="111" cy="64" rx="83" ry="5" fill="#000" opacity=".28"/>' +
        '<path d="M54 29 L30 15 L38 35 L38 41 L30 61 L54 47 Z" fill="' + roundLook.main + '" stroke="' + roundLook.edge + '" stroke-width="1.2"/>' +
        '<path d="M54 31 L43 24 L47 35 L47 41 L43 52 L54 45 Z" fill="' + roundLook.main + '" stroke="' + roundLook.edge + '" stroke-width=".8"/>' +
        '<rect x="48" y="28" width="128" height="20" rx="8" fill="' + roundLook.main + '" stroke="' + roundLook.edge + '" stroke-width="1.4"/>' +
        '<path d="M53 30 H165" stroke="#fff" stroke-opacity=".48" stroke-width="2"/>' +
        '<path d="M70 28 V48 M77 28 V48" stroke="' + roundLook.accent + '" stroke-width="3"/>' +
        '<path d="M174 28 L218 38 L174 48 Q181 38 174 28 Z" fill="' + roundLook.edge + '" stroke="' + roundLook.edge + '" stroke-width="1.1"/>' +
        '<path d="M183 32 L211 38 L183 44" fill="none" stroke="#fff" stroke-opacity=".45" stroke-width="1.2"/>' +
        '<path d="M48 33 Q44 38 48 43" stroke="#28342e" stroke-width="3" fill="none"/>'
      : family === 'missile'
        ? '<ellipse cx="112" cy="63" rx="84" ry="5" fill="#000" opacity=".26"/>' +
          '<path d="M58 31 L39 20 L46 36 L46 40 L39 56 L58 45 Z" fill="' + roundLook.main + '" stroke="' + roundLook.edge + '" stroke-width="1"/>' +
          '<path d="M61 31 H177 Q188 31 197 38 Q188 45 177 45 H61 Z" fill="' + roundLook.main + '" stroke="' + roundLook.edge + '" stroke-width="1.2"/>' +
          '<path d="M197 31 L222 38 L197 45 Q204 38 197 31 Z" fill="' + roundLook.edge + '" stroke="' + roundLook.edge + '" stroke-width="1"/>' +
          '<path d="M71 32 V44 M77 32 V44" stroke="' + roundLook.accent + '" stroke-width="2.5"/>' +
          '<path d="M90 33 H174" stroke="#fff" stroke-opacity=".38" stroke-width="1.5"/>'
        : family === 'kinetic'
          ? '<ellipse cx="118" cy="58" rx="94" ry="4" fill="#000" opacity=".24"/>' +
            '<path d="M17 33 L37 27 L48 31 H180 L222 38 L180 45 H48 L37 49 L17 43 L28 38 Z" fill="' + roundLook.main + '" stroke="' + roundLook.edge + '" stroke-width="1.1"/>' +
            '<path d="M30 34 L48 32 L48 44 L30 42" fill="#7b887f"/>' +
            '<path d="M55 32 H177" stroke="#fff" stroke-opacity=".5" stroke-width="1.4"/>'
          : family === 'blast'
            ? '<ellipse cx="120" cy="62" rx="78" ry="6" fill="#000" opacity=".28"/>' +
              '<path d="M42 24 Q42 19 50 19 H157 Q177 19 195 38 Q177 57 157 57 H50 Q42 57 42 52 Z" fill="' + roundLook.main + '" stroke="' + roundLook.edge + '" stroke-width="1.2"/>' +
              '<path d="M43 25 Q43 20 51 20 H155" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width="2"/>' +
              '<path d="M59 20 V56 M67 20 V56" stroke="' + roundLook.accent + '" stroke-width="3"/>'
            : family === 'special'
              ? '<ellipse cx="117" cy="62" rx="82" ry="5" fill="#000" opacity=".28"/>' +
                '<path d="M35 25 Q35 20 43 20 H158 L213 38 L158 56 H43 Q35 56 35 51 Z" fill="' + roundLook.main + '" stroke="#edf0e6" stroke-width="1.2"/>' +
                '<path d="M158 20 L213 38 L158 56" fill="' + roundLook.edge + '" stroke="' + roundLook.edge + '" stroke-width="1"/>' +
                '<path d="M56 21 V55 M64 21 V55" stroke="' + roundLook.accent + '" stroke-width="3"/>'
              : family === 'small'
                ? '<ellipse cx="116" cy="58" rx="65" ry="4" fill="#000" opacity=".25"/>' +
                  '<path d="M46 32 Q46 28 52 28 H160 L191 38 L160 48 H52 Q46 48 46 44 Z" fill="' + roundLook.main + '" stroke="' + roundLook.edge + '" stroke-width="1.1"/>' +
                  '<path d="M54 29 V47 M61 29 V47" stroke="' + roundLook.accent + '" stroke-width="3"/>'
                : '<ellipse cx="119" cy="62" rx="92" ry="6" fill="#000" opacity=".28"/>' +
                  '<path d="M25 23 Q25 18 32 18 H155 Q185 18 211 38 Q185 58 155 58 H32 Q25 58 25 53 Z" fill="' + roundLook.main + '" stroke="' + roundLook.edge + '" stroke-width="1.2"/>' +
                  '<path d="M25 23 Q25 18 32 18 H155" fill="none" stroke="#fff" stroke-opacity=".45" stroke-width="2"/>' +
                  '<path d="M38 20 V56 M44 20 V56" stroke="' + roundLook.accent + '" stroke-width="2.5"/>' +
                  '<path d="M154 18 Q185 18 211 38" fill="none" stroke="#f8faf5" stroke-width="1.4" opacity=".58"/>';
    const roundMarks = {
      APFSDS: '<path d="M82 31 L91 45 M91 31 L100 45" stroke="' + roundLook.accent + '" stroke-width="2.2"/>',
      APDS:   '<path d="M86 31 V45" stroke="' + roundLook.accent + '" stroke-width="3.2"/>',
      APCR:   '<path d="M82 38 L91 30 L100 38 L91 46 Z" fill="' + roundLook.accent + '" opacity=".9"/>',
      AP:     '<path d="M80 32 H96 M80 44 H96" stroke="' + roundLook.accent + '" stroke-width="2"/>',
      APHE:   '<circle cx="90" cy="38" r="5" fill="none" stroke="' + roundLook.accent + '" stroke-width="2.8"/>',
      HE:     '<circle cx="90" cy="38" r="4" fill="' + roundLook.accent + '"/>',
      HEM:    '<circle cx="84" cy="38" r="3" fill="' + roundLook.accent + '"/><circle cx="96" cy="38" r="3" fill="' + roundLook.edge + '"/>',
      HESH:   '<path d="M82 31 L98 45 M98 31 L82 45" stroke="' + roundLook.accent + '" stroke-width="2.4"/>',
      HEAT:   '<path d="M82 32 L90 38 L82 44 M98 32 L90 38 L98 44" stroke="' + roundLook.accent + '" stroke-width="2.2" fill="none"/>',
      AC_AP:  '<path d="M84 30 V46 M91 30 V46" stroke="' + roundLook.accent + '" stroke-width="2.6"/>',
      AC_HE:  '<circle cx="90" cy="38" r="6" fill="none" stroke="' + roundLook.accent + '" stroke-width="2.5"/><circle cx="90" cy="38" r="2" fill="' + roundLook.edge + '"/>',
      MG:     '<path d="M82 32 V44 M87 32 V44 M92 32 V44" stroke="' + roundLook.accent + '" stroke-width="1.8"/>',
      ATGM:   '<path d="M80 32 L89 38 L80 44 M100 32 L91 38 L100 44" stroke="' + roundLook.accent + '" stroke-width="2.2" fill="none"/>',
      ROCKET: '<path d="M82 31 H100 M82 45 H100" stroke="' + roundLook.accent + '" stroke-width="2.4"/>'
    };
    const roundSvgArt = roundSvgArtBase + (roundMarks[String(spec.type || '').toUpperCase()] || '');
    const impactPreview = '<section class="tt-impact-block family-' + family + (isAcAp ? ' family-ac-ap' : '') + (isImpalaMG ? ' impala-mk1-mg' : '') + '" style="--round-main:' + roundLook.main + ';--round-accent:' + roundLook.accent + ';--round-edge:' + roundLook.edge + ';--round-glow:' + roundLook.glow + '">' +
      '<div class="tt-impact-head"><b>IN-GAME IMPACT</b><span>' + esc(impactInfo.title) + '</span></div>' +
      '<div class="tt-impact-scene">' +
        '<div class="tt-impact-labels"><span>APPROACH</span><span>ONE PANEL</span><span>EXIT</span></div>' +
        '<div class="tt-impact-trail"></div>' +
        '<svg class="tt-impact-projectile" viewBox="0 0 240 76" role="img" aria-label="Stylised ' + family + ' game projectile">' + roundSvgArt + '</svg>' +
        '<div class="tt-panel-stack" style="--impact-thickness:' + impactThicknessPx + 'px">' +
          '<div class="tt-impact-layer tt-layer-single"><i class="tt-panel-face"></i><i class="tt-panel-edge"></i><b></b></div>' +
        '</div>' +
        '<div class="tt-impact-explosion"><i></i><i></i><i></i><b></b></div>' +
        '<div class="tt-impact-contact"></div><div class="tt-impact-sparks"><i></i><i></i><i></i><i></i><i></i><i></i></div>' +
        '<div class="tt-impact-debris"><i></i><i></i><i></i><i></i><i></i><i></i></div>' +
      '</div>' +
      '<div class="tt-impact-steps"><span><b>01</b> Round in motion</span><span><b>02</b> Panel pass</span><span><b>03</b> Exit burst</span></div>' +
      '<small class="tt-impact-note">' + esc(impactInfo.note) + ' Stylised game-only visual effect.</small></section>';
    const roundArt = '<svg class="tt-round-art" viewBox="0 0 240 76" role="img" aria-label="Stylised ' + family + ' game ammunition profile">' + roundSvgArt + '</svg>';
    const preview = '<aside class="tt-ammo-preview family-' + family + '">' +
      '<div class="tt-section-title">ROUND PROFILE</div>' + roundArt +
      '<div class="tt-preview-meta">' + esc(spec.nation || '') + ' · ' + esc(spec.type || 'Unclassified') + '</div></aside>';
    const stats = '<div class="tt-ammo-stats">' +
      section('GAME PERFORMANCE', performance) +
      section('WEAPON & GAME ARMOUR', weaponName + armorRating) +
      (ammunitionState ? section('VEHICLE AMMUNITION', ammunitionState) : section('ADDITIONAL DATA', row('Game model', 'Visual-only profile'))) +
      '</div>';
    tip.innerHTML =
      '<div class="tt-ammo-layout">' +
        '<div class="tt-ammo-title"><div class="tt-h">' + (spec.flag ? '<img class="nation-flag ammo-nation-flag" src="' + esc(spec.flag) + '" alt="" aria-hidden="true">' : '') + ' ' + esc(spec.name) + '</div><div class="tt-type">' + esc(spec.type || 'Unclassified') + ' · AMMUNITION · ' + esc(spec.nation || 'Vehicle') + '</div></div>' +
        preview + stats + impactPreview +
      '</div>';
    tip.classList.add('ammo-tip');
    tip.style.display = 'block';
    // Prefer the right of the round, flip left if necessary, then clamp to the viewport.
    const cardW = tip.offsetWidth, cardH = tip.offsetHeight, gap = 16;
    let left = ex + gap;
    if (left + cardW > innerWidth - 8) left = ex - cardW - gap;
    left = Math.max(8, Math.min(left, innerWidth - cardW - 8));
    let top = ey - 12;
    if (top + cardH > innerHeight - 8) top = innerHeight - cardH - 8;
    top = Math.max(8, top);
    tip.style.left = left + 'px';
    tip.style.top = top + 'px';
  }

  // ── hover & shoot in inspection ──
  pick(ex, ey, rect, list) {
    this.mv.set((ex - rect.left) / rect.width * 2 - 1, -((ey - rect.top) / rect.height) * 2 + 1);
    this.RC.setFromCamera(this.mv, this.cam);
    return this.RC.intersectObjects(list, false)[0];
  }
  attackerAmmo() {
    const V = VEH[this.attacker.veh], l = V.gun.ammo.concat(V.sec ? [{ t: V.sec.t, n: V.sec.name, pen: V.sec.pen }] : []);
    return l[Math.min(this.attacker.ammo, l.length - 1)];
  }
  hover(ex, ey, rect) {
    this.lastEv = [ex, ey, rect];
    const tip = $('tip'), u = this.unit; tip.classList.remove('ammo-tip'); if (!u || !this.inspect || this.mode === 'off') { tip.style.display = 'none'; return; }
    const pos = (h) => { tip.style.left = Math.min(ex + 16, innerWidth - 330) + 'px'; tip.style.top = Math.min(ey + 16, innerHeight - 220) + 'px'; tip.style.display = 'block'; };
    if (this.mode === 'xray') {
      $('xh').style.display = 'none';
      // Pick the internal module under the mouse (closest), even through the hull.
      const h = this.pick(ex, ey, rect, u.v.modules.map((m) => m.hb));
      u.v.modules.forEach((m) => (m.mat.emissiveIntensity = this.lastR && this.lastR.hits.has(m.id) ? .9 : .25));
      if (!h) { tip.style.display = 'none'; return; }
      const md = h.object.userData.mod; md.mat.emissiveIntensity = 1.1;
      const st = md.hp <= 0 ? '<span style="color:#ff6a6a">Destroyed</span>' : md.hp < md.max ? '<span style="color:#ffb020">Damaged ' + Math.round(md.hp / md.max * 100) + '%</span>' : '<span style="color:#5fd38a">Operational</span>';
      tip.innerHTML = '<div class="tt-h">' + md.nm + '</div><div class="tt-s">' + MOD[md.kind].name + ' · ' + st + '</div>' + Object.entries(md.specs).filter(([, v]) => v).map(([k, v]) => '<div class="tt-r"><span>' + k + '</span><b>' + v + '</b></div>').join('');
      pos(); return;
    }
    const h = this.pick(ex, ey, rect, u.v.armor);
    const xh = $('xh');
    if (!h) { tip.style.display = 'none'; xh.style.display = 'none'; this.aimHit = null; return; }
    const dir = h.point.clone().sub(this.cam.position).normalize(), am = this.attackerAmmo(), P = predict(u, h, dir, am, VEH[this.attacker.veh]);
    this.aimHit = { h, dir };
    // Show the reticle outline only when the selected plate is predicted to be penetrable.
    const canPenetrate = !P.ric && P.chance > .75;
    xh.style.display = canPenetrate ? 'block' : 'none';
    if (canPenetrate) {
      xh.style.left = ex + 'px';
      xh.style.top = ey + 'px';
      xh.style.borderColor = '#3ecf6e';
    }
    const col = P.ric ? '#ff3b3b' : P.chance > .75 ? '#3ecf6e' : P.chance > .25 ? '#ffd020' : '#ff3b3b';
    const verdict = P.part ? 'Hits the ' + P.zone.toLowerCase() : P.ric ? 'Ricochet likely' : P.chance > .75 ? 'Penetration' : P.chance > .25 ? 'Possible penetration' : 'No penetration';
    tip.innerHTML = '<div class="tt-h">' + P.zone + '</div>' +
      '<div class="tt-r"><span>Armor</span><b>' + P.mm + ' mm</b></div>' +
      '<div class="tt-r"><span>Impact angle</span><b>' + Math.round(P.angle) + '°</b></div>' +
      '<div class="tt-r"><span>Effective armor</span><b>' + P.eff + ' mm</b></div>' +
      (P.plates.length > 1 ? '<div class="tt-r"><span>Layers</span><b>' + P.plates.join(' → ') + '</b></div>' : '') +
      '<div class="tt-r"><span>' + am.n + '</span><b>' + (P.pen || am.pen) + ' mm</b></div>' +
      '<div class="tt-v" style="color:' + col + '">' + verdict + '</div>' +
      (P.angle > 60 && !P.part ? '<div class="tt-n">The shell meets this plate at a glancing angle, so it has to cross much more steel.</div>' : '') +
      '<div class="tt-n">Click to fire a test shot</div>';
    pos();
  }
  // Test shot: the vehicle turns X-ray for a few seconds to show what the shell did, then goes back to the armor view.
  // The view mode itself stays on Armor. A new shot replaces the previous one straight away.
  shoot() {
    if (this.mode !== 'armor' || !this.aimHit || !this.unit) return;
    const am = this.attackerAmmo();
    let { h, dir } = this.aimHit, u = this.unit;
    if (this.anim || !u.alive || u.v.modules.some((m) => m.hp < m.max)) {
      this.anim = null; this.show(u.name, this.camo); u = this.unit; setView(u.v, 'armor'); u.g.updateMatrixWorld(true);
      const h2 = this.lastEv && this.pick(this.lastEv[0], this.lastEv[1], this.lastEv[2], u.v.armor); if (!h2) return;
      h = h2; this.aimHit = { h, dir };
    }
    // A new test shot ends the previous destruction flash. Only parts destroyed by
    // this shot will flash; already-destroyed parts return to black/red-outline.
    for (const md of u.v.modules) if (md.hp <= 0) md.destroyFlashUntil = 0;
    const R = resolveHit(u, h, dir, am, 100, VEH[this.attacker.veh]);
    this.lastR = R;
    const ammoDetonated = !!(R.killed && /ammo rack detonated/i.test(u.deathReason || ''));
    if (ammoDetonated) {
      u.g.updateMatrixWorld(true);
      const blastPoint = u.v.tu
        ? u.v.tu.getWorldPosition(new THREE.Vector3())
        : h.point.clone();
      this.fx.burst(blastPoint, 0xff8a1a, 42, 13, 1.0, 1.15);
      this.fx.burst(blastPoint, 0xff4a12, 25, 10, .85, 1.05);
      this.fx.puff(blastPoint, 0x242424, 6, 2.8, 1.25);
    }
    if (R.overpressure) {
      // Overpressure opens Pen X-ray so affected crew and internal damage are visible.
      setView(u.v, 'pen');
    } else if (R.kind === 'pen' || ammoDetonated) {
      setView(u.v, 'pen');
    } else {
      setView(u.v, 'armor');
    }
    paintDamage(u.v, R.hits);
    this.clearShotsKeep();
    const projectiles = [];
    const addProjectile = (from, to, color, radius, delay, duration) => {
      const delta = to.clone().sub(from);
      if (delta.lengthSq() < .015) return;
      const mesh = makeAnalysisBullet(color, radius);
      mesh.position.copy(from);
      mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), delta.clone().normalize());
      this.shots.add(mesh);
      projectiles.push({ mesh, from: from.clone(), to: to.clone(), delay, duration, elapsed: 0 });
    };
    addProjectile(h.point.clone().addScaledVector(dir, -6), h.point, 0xffdf75, .038, 0, 1.25);
    if (R.kind === 'pen') {
      u.g.updateMatrixWorld(true);
      for (const path of R.paths.slice(0, 18)) {
        const from = u.g.localToWorld(path.a.clone());
        const to = u.g.localToWorld(path.b.clone());
        const distance = from.distanceTo(to);
        if (distance < .12) continue;
        addProjectile(from, to, path.main ? 0xff9f43 : 0xff5148,
          path.main ? .034 : .019, .8, clamp(distance / 6, .75, 2.25));
      }
    } else if (R.kind === 'ricochet' && R.refl) {
      u.g.updateMatrixWorld(true);
      const reflected = R.refl.clone().transformDirection(u.g.matrixWorld);
      addProjectile(h.point, h.point.clone().addScaledVector(reflected, 5.5), 0xffdf75, .032, .8, 1.2);
    }
    const duration = ammoDetonated ? 5.8 : 5.2;
    this.anim = {
      R, t: 0, at: h.point.clone(), dir, dur: duration, t0: performance.now(),
      projectiles
    };
    $('tip').style.display = 'none';
    this.onResult && this.onResult(R);
  }
  endShot() {
    this.anim = null; this.clearShots();
    if (!this.unit) return;
    this.show(this.unit.name, this.camo);
    if (this.inspect && this.mode === 'armor') setView(this.unit.v, 'armor');
    this.onShotEnd && this.onShotEnd();
  }
  clearShotsKeep() { while (this.shots.children.length) this.shots.remove(this.shots.children[0]); }
  stepAnim(dt) {
    const A = this.anim;
    A.t += dt;
    for (const projectile of A.projectiles || []) {
      projectile.elapsed += dt;
      if (projectile.elapsed < projectile.delay) continue;
      const progress = clamp((projectile.elapsed - projectile.delay) / projectile.duration, 0, 1);
      const direction = projectile.to.clone().sub(projectile.from);
      projectile.mesh.position.copy(projectile.from).lerp(projectile.to, progress);
      if (direction.lengthSq() > .001) {
        projectile.mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), direction.normalize());
      }
      if (progress >= 1) {
        this.shots.remove(projectile.mesh);
        disposeAnalysisBullet(projectile.mesh);
        projectile.done = true;
      }
    }
    A.projectiles = (A.projectiles || []).filter((projectile) => !projectile.done);
    if ((performance.now() - A.t0) / 1000 > A.dur) this.endShot();
  }
  keepLines() {
    const R = this.lastR;
    if (!R) return;
    const mk = new THREE.Mesh(
      new THREE.SphereGeometry(.075, 10, 8),
      new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false })
    );
    mk.position.copy(this.anim ? this.anim.at : R.entryW);
    mk.renderOrder = 10;
    this.shots.add(mk);
  }
}

export function addLine(parent, a, b, col, op = 1) {
  const g = new THREE.BufferGeometry().setFromPoints([a, b]);
  const l = new THREE.Line(g, new THREE.LineBasicMaterial({ color: col, transparent: true, opacity: op, depthTest: false }));
  l.renderOrder = 9; parent.add(l);
  // thicker look: a thin cylinder too
  const len = a.distanceTo(b); if (len > .01) {
    const c = new THREE.Mesh(new THREE.CylinderGeometry(.025, .025, len, 5), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: op * .9, depthTest: false }));
    c.position.copy(a).lerp(b, .5); c.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()); c.renderOrder = 9; parent.add(c);
  }
  return l;
}
