import * as THREE from 'three';

// Historical collection only. These records are deliberately separate from VEH,
// the research tree, player presets, battle simulation and damage systems.
export const HISTORY_EXHIBITS = [
  {
    id: 'concept-1', name: 'Concept 1', category: 'armoured',
    period: '1976–1979', model: 'wheels8',
    summary: 'An early 8×8 test vehicle from the New Generation Armoured Car programme, associated with the Ratel-based development path.',
    source: 'Rooikat development history'
  },
  {
    id: 'concept-2', name: 'Concept 2', category: 'armoured',
    period: '1976–1979', model: 'wheels8-low',
    summary: 'A second 8×8 test vehicle in the same programme, associated with Eland-derived automotive components.',
    source: 'Rooikat development history'
  },
  {
    id: 'concept-3', name: 'Concept 3', category: 'armoured',
    period: '1976–1979', model: 'wheels8-high',
    summary: 'The third 8×8 concept in the programme, based on the Saracen vehicle family.',
    source: 'Rooikat development history'
  },
  {
    id: 'skokiaan', name: 'Skokiaan', category: 'tracked',
    period: '1973', model: 'tracked-low',
    summary: 'A South African Centurion upgrade project. Three prototypes were evaluated before the programme gave way to the Semel project.',
    source: 'SA Armour Museum'
  },
  {
    id: 'bismarck', name: 'Bismarck', category: 'armoured',
    period: '1982–1983', model: 'wheels8-heavy',
    summary: 'A heavy armoured-car prototype from the South African vehicle-development competition that preceded the Rooikat.',
    source: 'Rooikat development history'
  },
  {
    id: 'g6-rhino', name: 'G6 Rhino', category: 'artillery',
    period: '1980s', model: 'wheels6-high',
    summary: 'A South African wheeled, self-propelled artillery vehicle, displayed here as a non-functional chassis silhouette.',
    source: 'South African vehicle history'
  },
  {
    id: 't6-turret', name: 'T6 Turret', category: 'artillery',
    period: '1990s development', model: 'turret',
    summary: 'An artillery-turret development project intended for installation on a suitable vehicle chassis. This exhibit shows only a blank display shell.',
    source: 'SIPRI historical equipment summary'
  },
  {
    id: 't5-52-condor', name: 'T5-52 Condor', category: 'artillery',
    period: '2018 public presentation', model: 'truck8',
    summary: 'A South African truck-mounted artillery-system project presented by Denel. The model is a generic, unarmed truck-platform display.',
    source: 'Denel / DefenceWeb project coverage'
  },
  {
    id: 'za-35', name: 'ZA-35', category: 'air-defence',
    period: '1990s development', model: 'wheels8-sensor',
    summary: 'A South African air-defence development associated with a Rooikat-family vehicle platform. Displayed without functional equipment.',
    source: 'SIPRI historical equipment summary'
  },
  {
    id: 'cactus', name: 'Cactus', category: 'air-defence',
    period: 'From 1971', model: 'support4',
    summary: 'An air-defence system that entered South African service in the early 1970s. This entry represents the support-vehicle element only.',
    source: 'South African Air Defence Artillery Corps history'
  },
  {
    id: 'ystervark', name: 'Ystervark', category: 'air-defence',
    period: '1980s', model: 'truck4',
    summary: 'A locally adapted protected support vehicle developed for mobile air-defence units.',
    source: 'South African Western Front newsletter history'
  },
  {
    id: 'sarc-mk-vi', name: 'SARC Mk VI', category: 'armoured',
    period: '1940s', model: 'wheels6-low',
    summary: 'A later South African Reconnaissance Car in the Marmon-Herrington family. Only a small number of Mk VI vehicles were built.',
    source: 'South African Aviation Foundation Museum'
  },
  {
    id: 'mttd', name: 'MTTD', category: 'armoured',
    period: '1990s', model: 'wheels8-high',
    summary: 'The Medium Turret Technology Demonstrator, a South African technology-demonstration vehicle associated with the Rooikat family.',
    source: 'SA Armour Museum'
  },
  {
    id: 'cheetah-mk-i', name: 'Cheetah Mk.I', category: 'armoured',
    period: '1982 development', model: 'wheels6',
    summary: 'One of the Cheetah armoured-car prototypes developed during the next stage of South Africa’s reconnaissance-vehicle programme.',
    source: 'Rooikat development history'
  },
  {
    id: 'cheetah-mk-ii', name: 'Cheetah Mk.II', category: 'armoured',
    period: '1982–1984 development', model: 'wheels6-high',
    summary: 'A later Cheetah prototype in the same development family. The programme contributed to the vehicle lineage that became the Rooikat.',
    source: 'Rooikat development history'
  }
];

const CATEGORY_LABELS = [
  { id: 'all', label: 'All exhibits' },
  { id: 'armoured', label: 'Armoured prototypes' },
  { id: 'tracked', label: 'Tracked development' },
  { id: 'artillery', label: 'Artillery projects' },
  { id: 'air-defence', label: 'Air-defence projects' }
];

const MATERIALS = {
  hull: new THREE.MeshStandardMaterial({ color: 0x857b60, roughness: .88, metalness: .12 }),
  upper: new THREE.MeshStandardMaterial({ color: 0xa09677, roughness: .86, metalness: .10 }),
  edge: new THREE.MeshStandardMaterial({ color: 0x55584e, roughness: .9 }),
  rubber: new THREE.MeshStandardMaterial({ color: 0x202326, roughness: .96 }),
  hub: new THREE.MeshStandardMaterial({ color: 0x74766d, roughness: .72, metalness: .22 }),
  glass: new THREE.MeshStandardMaterial({ color: 0x52636b, roughness: .32, metalness: .12 }),
  stage: new THREE.MeshStandardMaterial({ color: 0x363d42, roughness: .84, metalness: .18 }),
  trim: new THREE.MeshStandardMaterial({ color: 0x9b947d, roughness: .78, metalness: .18 })
};

function addBox(parent, material, width, height, length, x, y, z, bevel = false) {
  const geometry = new THREE.BoxGeometry(width, height, length);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function addWheel(parent, x, y, z, radius = .36, thickness = .24) {
  const tire = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius, thickness, 16),
    MATERIALS.rubber
  );
  tire.rotation.z = Math.PI / 2;
  tire.position.set(x, y, z);
  tire.castShadow = true;
  parent.add(tire);

  const hub = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * .43, radius * .43, thickness + .018, 12),
    MATERIALS.hub
  );
  hub.rotation.z = Math.PI / 2;
  hub.position.set(x + (x > 0 ? 1 : -1) * (thickness * .48), y, z);
  parent.add(hub);
}

function addWheeledDisplay(parent, cfg) {
  const length = cfg.length || 6.2;
  const width = cfg.width || 2.55;
  const height = cfg.height || 1.05;
  const radius = cfg.radius || .34;
  const axles = Math.max(2, Math.min(4, Math.round((cfg.wheels || 6) / 2)));
  const lowerY = radius + .22;

  addBox(parent, MATERIALS.edge, width * 1.02, .42, length * .94, 0, lowerY, 0);
  addBox(parent, MATERIALS.hull, width, height * .72, length * .84, 0, lowerY + .31, -.03);
  addBox(parent, MATERIALS.upper, width * .84, .22, length * .58, 0, lowerY + height * .72, -.06);

  for (let i = 0; i < axles; i++) {
    const z = axles === 1 ? 0 : length * .34 - i * (length * .68 / (axles - 1));
    for (const side of [-1, 1]) {
      addWheel(parent, side * (width * .51), radius, z, radius, .24);
      addBox(parent, MATERIALS.trim, .16, .09, .48, side * (width * .51), radius * 1.9, z);
    }
  }

  // Raised display shapes are generic, closed and non-functional: no barrels,
  // launch rails, sighting devices, internal parts or working mechanisms.
  if (cfg.cabin) {
    addBox(parent, MATERIALS.hull, width * .76, height * .68, length * .30,
      0, lowerY + height * .78, length * .23);
    addBox(parent, MATERIALS.glass, width * .62, height * .20, .035,
      0, lowerY + height * 1.02, length * .385);
    for (const side of [-1, 1]) {
      addBox(parent, MATERIALS.glass, .035, height * .18, length * .20,
        side * width * .39, lowerY + height * .92, length * .21);
    }
  } else if (cfg.pod) {
    const podW = width * (cfg.pod === 'wide' ? .72 : .58);
    const podL = length * (cfg.pod === 'long' ? .38 : .30);
    addBox(parent, MATERIALS.upper, podW, height * .48, podL,
      0, lowerY + height * .90, -.03);
    addBox(parent, MATERIALS.trim, podW * .70, .045, podL * .58,
      0, lowerY + height * 1.15, -.03);
  }

  // Small non-functional running-board and light details.
  for (const side of [-1, 1]) {
    addBox(parent, MATERIALS.edge, .07, .10, length * .52,
      side * (width * .55), .32, 0);
    addBox(parent, MATERIALS.trim, .12, .08, .045,
      side * (width * .30), lowerY + .13, length * .43);
  }
}

function addTrackedDisplay(parent, tall = false) {
  const length = 7.0;
  const width = 3.0;
  const radius = .34;
  addBox(parent, MATERIALS.edge, width, .45, length * .92, 0, .55, 0);

  for (const side of [-1, 1]) {
    addBox(parent, MATERIALS.rubber, .28, .70, length * .94,
      side * (width * .50), .43, 0);
    for (let i = 0; i < 6; i++) {
      const z = length * .34 - i * (length * .68 / 5);
      const wheel = new THREE.Mesh(
        new THREE.CylinderGeometry(radius, radius, .31, 14),
        MATERIALS.hub
      );
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(side * (width * .50), .42, z);
      parent.add(wheel);
    }
  }

  addBox(parent, MATERIALS.hull, width * .88, .92, length * .78, 0, 1.05, -.02);
  addBox(parent, MATERIALS.upper, width * .78, .30, length * .42, 0, 1.62, -.20);
  if (tall) {
    addBox(parent, MATERIALS.hull, width * .61, .55, length * .35, 0, 2.02, -.12);
  } else {
    addBox(parent, MATERIALS.hull, width * .56, .42, length * .31, 0, 1.92, -.12);
  }
  addBox(parent, MATERIALS.trim, width * .28, .05, .08, 0, 2.23, -.12);
}

function addTurretDisplay(parent) {
  // A blank, inert exhibit shell on a museum plinth; intentionally no barrel.
  const base = new THREE.Mesh(
    new THREE.CylinderGeometry(1.18, 1.28, .28, 12),
    MATERIALS.edge
  );
  base.position.y = .35;
  base.castShadow = true;
  parent.add(base);

  addBox(parent, MATERIALS.hull, 2.25, .72, 2.05, 0, .92, 0);
  addBox(parent, MATERIALS.upper, 1.92, .24, 1.72, 0, 1.40, -.04);
  addBox(parent, MATERIALS.trim, .42, .18, .28, 0, 1.60, -.28);
}

function createDisplayModel(entry) {
  const group = new THREE.Group();
  const type = entry.model;

  if (type.startsWith('tracked')) {
    addTrackedDisplay(group, type === 'tracked-tall');
  } else if (type === 'turret') {
    addTurretDisplay(group);
  } else {
    const cfg = {
      'wheels8': { wheels: 8, length: 6.8, width: 2.6, pod: 'low' },
      'wheels8-low': { wheels: 8, length: 6.3, width: 2.5, pod: 'low' },
      'wheels8-high': { wheels: 8, length: 7.0, width: 2.65, pod: 'wide' },
      'wheels8-heavy': { wheels: 8, length: 7.4, width: 2.85, height: 1.22, pod: 'wide' },
      'wheels6': { wheels: 6, length: 6.0, width: 2.45, pod: 'low' },
      'wheels6-low': { wheels: 6, length: 5.5, width: 2.2, pod: 'low' },
      'wheels6-high': { wheels: 6, length: 7.0, width: 2.7, height: 1.22, pod: 'wide' },
      'wheels8-sensor': { wheels: 8, length: 6.8, width: 2.65, pod: 'wide' },
      'truck8': { wheels: 8, length: 7.4, width: 2.7, height: 1.14, cabin: true, pod: 'long' },
      'truck4': { wheels: 4, length: 5.5, width: 2.45, height: 1.15, cabin: true, pod: 'low' },
      'support4': { wheels: 4, length: 5.7, width: 2.4, height: 1.05, cabin: true, pod: 'wide' }
    }[type] || { wheels: 6, length: 6.0, width: 2.5, pod: 'low' };
    addWheeledDisplay(group, cfg);
  }

  // Keep every model centred and at the same museum-display size.
  const bounds = new THREE.Box3().setFromObject(group);
  const center = bounds.getCenter(new THREE.Vector3());
  group.position.x -= center.x;
  group.position.z -= center.z;
  group.position.y -= bounds.min.y;
  const size = bounds.getSize(new THREE.Vector3());
  const scale = Math.min(1, 7.4 / Math.max(size.x, size.z, 1));
  group.scale.setScalar(scale);
  return group;
}

export class HistoryGallery {
  constructor() {
    this.root = document.getElementById('historyGallery');
    this.canvas = document.getElementById('historyModelCanvas');
    this.list = document.getElementById('historyList');
    this.filters = document.getElementById('historyFilters');
    this.name = document.getElementById('historyName');
    this.meta = document.getElementById('historyMeta');
    this.description = document.getElementById('historyDescription');
    this.source = document.getElementById('historySource');
    this.selectedId = HISTORY_EXHIBITS[0].id;
    this.filter = 'all';
    this.opened = false;
    this.dragging = false;
    this.lastPointer = null;
    this.yaw = .55;
    this.pitch = .24;
    this.distance = 10;
    this.frameId = 0;
    this.model = null;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x17212a);
    this.scene.add(new THREE.HemisphereLight(0xe5edf5, 0x574c3c, 2.0));
    const key = new THREE.DirectionalLight(0xffe8c3, 2.6);
    key.position.set(-8, 12, 10);
    this.scene.add(key);
    const fill = new THREE.DirectionalLight(0x9cb8d1, 1.0);
    fill.position.set(8, 6, -8);
    this.scene.add(fill);

    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(100, 100),
      new THREE.MeshStandardMaterial({ color: 0x20282e, roughness: .94 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -.12;
    this.scene.add(floor);

    const plinth = new THREE.Mesh(
      new THREE.CylinderGeometry(4.35, 4.48, .20, 48),
      MATERIALS.stage
    );
    plinth.position.y = -.02;
    plinth.receiveShadow = true;
    this.scene.add(plinth);

    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(4.18, .025, 6, 80),
      MATERIALS.trim
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = .09;
    this.scene.add(ring);

    this.camera = new THREE.PerspectiveCamera(38, 1, .1, 100);
    this.camera.position.set(8.5, 5.5, 10);
    this.camera.lookAt(0, 1, 0);

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'low-power'
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.shadowMap.enabled = false;

    document.getElementById('historyClose').addEventListener('click', () => this.close());
    this.canvas.addEventListener('pointerdown', (event) => {
      this.dragging = true;
      this.lastPointer = { x: event.clientX, y: event.clientY };
      this.canvas.setPointerCapture?.(event.pointerId);
    });
    this.canvas.addEventListener('pointermove', (event) => {
      if (!this.dragging || !this.lastPointer) return;
      const dx = event.clientX - this.lastPointer.x;
      const dy = event.clientY - this.lastPointer.y;
      this.yaw += dx * .009;
      this.pitch = Math.max(-.05, Math.min(.72, this.pitch + dy * .006));
      this.lastPointer = { x: event.clientX, y: event.clientY };
    });
    const endDrag = () => { this.dragging = false; this.lastPointer = null; };
    this.canvas.addEventListener('pointerup', endDrag);
    this.canvas.addEventListener('pointercancel', endDrag);
    this.canvas.addEventListener('wheel', (event) => {
      event.preventDefault();
      this.distance = Math.max(7, Math.min(16, this.distance + event.deltaY * .008));
    }, { passive: false });

    document.getElementById('historyGallery').addEventListener('click', (event) => {
      if (event.target === this.root) this.close();
    });
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && this.opened) this.close();
    });

    this.renderFilters();
    this.renderList();
    this.select(this.selectedId);
  }

  open() {
    if (!this.root) return;
    this.opened = true;
    this.root.hidden = false;
    this.resize();
    this.animate();
  }

  close() {
    this.opened = false;
    this.root.hidden = true;
    if (this.frameId) cancelAnimationFrame(this.frameId);
    this.frameId = 0;
    this.dragging = false;
  }

  resize() {
    if (!this.opened || !this.canvas) return;
    const width = Math.max(1, this.canvas.clientWidth);
    const height = Math.max(1, this.canvas.clientHeight);
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  renderFilters() {
    this.filters.innerHTML = CATEGORY_LABELS.map((category) =>
      '<button type="button" data-history-filter="' + category.id + '"' +
      (category.id === this.filter ? ' class="active"' : '') + '>' +
      category.label + '</button>'
    ).join('');
    this.filters.onclick = (event) => {
      const button = event.target.closest('[data-history-filter]');
      if (!button) return;
      this.filter = button.dataset.historyFilter;
      this.renderFilters();
      this.renderList();
    };
  }

  renderList() {
    const items = HISTORY_EXHIBITS.filter((entry) =>
      this.filter === 'all' || entry.category === this.filter
    );
    this.list.innerHTML = items.map((entry) =>
      '<button type="button" data-history-id="' + entry.id + '"' +
      (entry.id === this.selectedId ? ' class="active"' : '') + '>' +
      '<span>' + entry.name + '</span><small>' + entry.period + '</small></button>'
    ).join('');
    this.list.onclick = (event) => {
      const button = event.target.closest('[data-history-id]');
      if (!button) return;
      this.select(button.dataset.historyId);
    };
  }

  select(id) {
    const entry = HISTORY_EXHIBITS.find((item) => item.id === id);
    if (!entry) return;
    this.selectedId = id;
    this.list.querySelectorAll('[data-history-id]').forEach((button) => {
      button.classList.toggle('active', button.dataset.historyId === id);
    });
    this.name.textContent = entry.name;
    this.meta.textContent = entry.period + '  ·  ' + CATEGORY_LABELS.find((item) => item.id === entry.category).label;
    this.description.textContent = entry.summary;
    this.source.textContent = 'Historical note: ' + entry.source;
    if (this.model) {
      this.scene.remove(this.model);
      this.model.traverse((part) => { if (part.geometry) part.geometry.dispose(); });
    }
    this.model = createDisplayModel(entry);
    this.scene.add(this.model);
    this.yaw = .55;
    this.pitch = .24;
    this.distance = 10;
    this.renderListSelectionOnly();
    this.resize();
  }

  renderListSelectionOnly() {
    this.list.querySelectorAll('[data-history-id]').forEach((button) => {
      button.classList.toggle('active', button.dataset.historyId === this.selectedId);
    });
  }

  animate() {
    if (!this.opened) return;
    this.frameId = requestAnimationFrame(() => this.animate());
    if (!this.dragging && this.model) this.yaw += .0018;
    const horizontal = Math.cos(this.pitch) * this.distance;
    this.camera.position.set(
      Math.sin(this.yaw) * horizontal,
      1.5 + Math.sin(this.pitch) * this.distance,
      Math.cos(this.yaw) * horizontal
    );
    this.camera.lookAt(0, 1.05, 0);
    this.renderer.render(this.scene, this.camera);
  }
}
