// ============================================================
// ARENA STRIKE — world / map module
// Features: #1 dungeon map, #3 torches, #4 weather, #7 fog,
//           #9 props, #10/#96 crates, #51 barrels, #8 day/night
// ============================================================
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import dungeonGLB from '../assets/maps/dungeon.glb';
import cargoGLB from '../assets/models/cargo.glb';
import carSedanGLB from '../assets/models/car_sedan.glb';
import carPoliceGLB from '../assets/models/car_police.glb';
import flowerGLB from '../assets/models/flower.glb';
import { MAPS, WEATHER } from './config.js';
import { setSurface } from './audio.js';

// deterministic PRNG for map decoration
function mulberry32(seed) {
  return function () {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class World {
  constructor(scene) {
    this.scene = scene;
    this.mapId = 'arena';
    this.mapDef = MAPS.arena;
    this.root = new THREE.Group();
    scene.add(this.root);

    this.colliders = [];       // {x,z,hw,hh, surface}
    this.boxColliders = [];    // {min:Vec3, max:Vec3}
    this.spawnPoints = [];
    this.pickupPoints = [];
    this.props = [];           // dynamic: crates, barrels
    this.torches = [];
    this.sun = null;
    this.hemi = null;
    this.weather = 'clear';
    this.weatherTimer = 40;
    this.dayTime = 0.4;        // 0..1
    this.dayNightEnabled = false; // Feature #8 toggleable
    this.dungeonModel = null;
    this.loader = new GLTFLoader();
    this.loader.setMeshoptDecoder(MeshoptDecoder);
    this.loadedTemplates = {};
    this.isDungeon = false;
    this.floorY = 0;
    this.bounds = 55;          // half-size of playable area
    this.rand = mulberry32(1337);
  }

  // ---------- Feature #4: weather ----------
  setWeather(id) {
    this.weather = id;
    const w = WEATHER[id] || WEATHER.clear;
    if (this.mapDef) {
      const base = this.mapDef.fogDensity;
      this.scene.fog.density = base * w.fogMul;
      if (this.sun) this.sun.intensity = this.mapDef.sunIntensity * w.sunMul;
    }
    return w;
  }

  weatherTick(dt) {
    this.weatherTimer -= dt;
    if (this.weatherTimer <= 0) {
      this.weatherTimer = 50 + Math.random() * 60;
      const ids = Object.keys(WEATHER);
      const next = ids[(Math.random() * ids.length) | 0];
      this.setWeather(next);
    }
    // Feature #8: day/night
    if (this.dayNightEnabled && this.sun) {
      this.dayTime = (this.dayTime + dt * 0.004) % 1;
      const angle = this.dayTime * Math.PI * 2;
      this.sun.position.set(Math.cos(angle) * 60, Math.sin(angle) * 60 + 10, 20);
      const daylight = Math.max(0.08, Math.sin(angle) * 0.9 + 0.3);
      this.sun.intensity = (this.mapDef.sunIntensity || 1) * daylight;
      const night = new THREE.Color(0x0a1030);
      const day = new THREE.Color(this.mapDef.fogColor);
      const fogC = night.clone().lerp(day, daylight);
      this.scene.fog.color.copy(fogC);
      this.scene.background = this.scene.background && this.scene.background.isColor
        ? (this.scene.background.copy(fogC), this.scene.background)
        : fogC.clone();
    }
  }

  // =========================================================
  // MAP LOADERS
  // =========================================================
  async load(mapId) {
    this.clear();
    this.mapId = mapId;
    this.mapDef = MAPS[mapId] || MAPS.arena;
    this.isDungeon = this.mapDef.glb === 'dungeon';
    this.bounds = this.isDungeon ? 36 : 55;
    this.floorY = 0;

    // fog + background
    this.scene.fog = new THREE.FogExp2(this.mapDef.fogColor, this.mapDef.fogDensity);
    this.scene.background = new THREE.Color(this.mapDef.fogColor);

    // lights
    this.hemi = new THREE.HemisphereLight(
      this.isDungeon ? 0x8899aa : 0x88aacc,
      this.isDungeon ? 0x445566 : 0x334422,
      this.isDungeon ? 1.6 : 0.7,
    );
    this.root.add(this.hemi);

    this.sun = new THREE.DirectionalLight(this.mapDef.sunColor, this.mapDef.sunIntensity);
    this.sun.position.set(35, 55, 20);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const d = this.isDungeon ? 45 : 70;
    this.sun.shadow.camera.left = -d;
    this.sun.shadow.camera.right = d;
    this.sun.shadow.camera.top = d;
    this.sun.shadow.camera.bottom = -d;
    this.sun.shadow.camera.far = 160;
    this.sun.shadow.bias = -0.0006;
    this.sun.userData.baseIntensity = this.mapDef.sunIntensity;
    this.root.add(this.sun);
    this.root.add(this.sun.target);

    this.setWeather('clear');

    if (this.isDungeon) {
      await this._buildDungeon();
    } else {
      this._buildArena();
    }

    this._buildProps();
    this._buildSpawnPoints();
    this._buildPickupPoints();

    setSurface(this.isDungeon ? 'stone' : 'concrete');
    return this;
  }

  // ---------- Feature #1: downloaded dungeon map ----------
  async _buildDungeon() {
    const bytes = await this.loader.parseAsync
      ? null
      : null;
    // GLTFLoader.parse with binary buffer
    const gltf = await new Promise((resolve, reject) => {
      this.loader.parse(dungeonGLB.buffer.slice(
        dungeonGLB.byteOffset,
        dungeonGLB.byteOffset + dungeonGLB.byteLength,
      ), '', resolve, reject);
    });

    const model = gltf.scene;
    // Dungeon bbox from model: approx ±40
    model.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
        if (o.material) {
          o.material.roughness = Math.min(1, (o.material.roughness ?? 0.8) + 0.1);
        }
      }
    });

    // compute real bbox
    const bbox = new THREE.Box3().setFromObject(model);
    const center = bbox.getCenter(new THREE.Vector3());
    model.position.sub(new THREE.Vector3(center.x, bbox.min.y, center.z));
    model.updateMatrixWorld(true);

    this.root.add(model);
    this.dungeonModel = model;

    // walls from bbox + interior block sampling
    const size = bbox.getSize(new THREE.Vector3());
    const hw = size.x / 2 - 1;
    const hd = size.z / 2 - 1;
    this.bounds = Math.min(hw, hd) - 2;

    // outer walls
    this._addWall(0, 4, -hd, hw * 2, 8, 0.6, 'stone');
    this._addWall(0, 4, hd, hw * 2, 8, 0.6, 'stone');
    this._addWall(-hw, 4, 0, 0.6, 8, hd * 2, 'stone');
    this._addWall(hw, 4, 0, 0.6, 8, hd * 2, 'stone');

    // sample collision boxes from meshes (coarse voxel)
    this._voxelizeColliders(model, 2.0);

    // Feature #3: torches around dungeon
    this._buildTorches(Math.floor(hw));

    // ambient fill so it's playable-dark but visible
    const fill = new THREE.PointLight(0xffcc88, 5.0, 100, 0.8);
    fill.position.set(0, 6, 0);
    this.root.add(fill);
    this.torches.push(fill);
    // extra ceiling glow so the map is playable-dark, not pitch black
    const fill2 = new THREE.PointLight(0xaabbff, 3.5, 110, 0.7);
    fill2.position.set(0, 12, 0);
    this.root.add(fill2);
    this.torches.push(fill2);
    // hemisphere boost for dungeon
    if (this.hemi) this.hemi.intensity = 2.2;
    // flat ambient so geometry never goes pitch black
    const amb = new THREE.AmbientLight(0x667799, 1.1);
    this.root.add(amb);
    this.torches.push(amb);
  }

  // ---------- Arena builder ----------
  _buildArena() {
    const B = this.bounds;

    // ground — big textured plane
    const groundTex = this._groundTexture('concrete');
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(B * 2 + 20, B * 2 + 20),
      new THREE.MeshStandardMaterial({ map: groundTex, roughness: 0.95, metalness: 0.05, color: 0x8a8f96 }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.root.add(ground);

    // center platform
    const plat = new THREE.Mesh(
      new THREE.CylinderGeometry(8, 9, 1.2, 24),
      new THREE.MeshStandardMaterial({ color: 0x555a60, roughness: 0.8 }),
    );
    plat.position.y = 0.6;
    plat.receiveShadow = true;
    plat.castShadow = true;
    this.root.add(plat);
    this.boxColliders.push({
      min: new THREE.Vector3(-8, 0, -8),
      max: new THREE.Vector3(8, 1.2, 8),
      surface: 'concrete',
    });

    // ramps to platform
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      const ramp = new THREE.Mesh(
        new THREE.BoxGeometry(4, 0.3, 6),
        new THREE.MeshStandardMaterial({ color: 0x4a4f55, roughness: 0.85 }),
      );
      ramp.position.set(Math.cos(a) * 11, 0.45, Math.sin(a) * 11);
      ramp.rotation.y = -a;
      ramp.rotation.x = i % 2 === 0 ? 0.1 : -0.1;
      ramp.castShadow = true;
      ramp.receiveShadow = true;
      this.root.add(ramp);
    }

    // perimeter walls
    this._addWall(0, 3, -B, B * 2, 6, 1, 'metal');
    this._addWall(0, 3, B, B * 2, 6, 1, 'metal');
    this._addWall(-B, 3, 0, 1, 6, B * 2, 'metal');
    this._addWall(B, 3, 0, 1, 6, B * 2, 'metal');

    // inner cover walls (L-shapes)
    const layouts = [
      [-25, -20, 12, 1, 5, 'metal'],
      [-19, -26, 1, 14, 5, 'metal'],
      [25, 18, 14, 1, 5, 'metal'],
      [31, 24, 1, 12, 5, 'metal'],
      [-28, 22, 10, 1, 4.5, 'concrete'],
      [-23, 27, 1, 10, 4.5, 'concrete'],
      [20, -28, 16, 1, 5, 'concrete'],
      [12, -34, 1, 10, 5, 'concrete'],
      [0, 32, 18, 1, 6, 'metal'],
      [-35, 0, 1, 16, 5, 'metal'],
      [36, -5, 1, 14, 5, 'metal'],
    ];
    for (const [x, z, w, d, h, surf] of layouts) {
      this._addBox(x, h / 2, z, w, h, d, surf === 'metal' ? 0x5a6068 : 0x7a7f85, surf);
    }

    // pillars
    const pillPos = [
      [-14, -14], [14, -14], [-14, 14], [14, 14],
      [0, -30], [0, 30], [-34, -34], [34, 34],
    ];
    for (const [x, z] of pillPos) {
      const p = new THREE.Mesh(
        new THREE.CylinderGeometry(1.2, 1.4, 7, 12),
        new THREE.MeshStandardMaterial({ color: 0x6a7078, roughness: 0.7, metalness: 0.3 }),
      );
      p.position.set(x, 3.5, z);
      p.castShadow = true;
      p.receiveShadow = true;
      this.root.add(p);
      this.boxColliders.push({
        min: new THREE.Vector3(x - 1.4, 0, z - 1.4),
        max: new THREE.Vector3(x + 1.4, 7, z + 1.4),
        surface: 'metal',
      });
    }

    // crates as cover (some breakable — Feature #10/#96)
    const cratePositions = [
      [-8, -30], [-5, -33], [8, 30], [11, 27],
      [-32, -8], [-35, -5], [30, 8], [33, 5],
      [-20, 5], [20, -5], [5, 20], [-5, -20],
    ];
    for (const [x, z] of cratePositions) {
      this._spawnCrate(x, z, this.rand() > 0.4);
    }

    // explosive barrels — Feature #51
    const barrelPos = [
      [-12, -36], [12, 36], [-36, 12], [36, -12],
      [-2, 40], [2, -40], [40, 2], [-40, -2],
    ];
    for (const [x, z] of barrelPos) {
      this._spawnBarrel(x, z);
    }

    // sky gradient dome (lightweight)
    const skyGeo = new THREE.SphereGeometry(B * 2.5, 16, 12);
    const skyMat = new THREE.MeshBasicMaterial({
      color: this.mapDef.fogColor,
      side: THREE.BackSide,
      fog: false,
    });
    const sky = new THREE.Mesh(skyGeo, skyMat);
    sky.name = 'skydome';
    this.root.add(sky);

    // Feature #3: arena flood lights as "torches"
    this._buildTorches(B);
  }

  // ---------- helpers ----------
  _groundTexture(kind) {
    const key = 'ground_' + kind;
    if (this.loadedTemplates[key]) return this.loadedTemplates[key];
    const cv = document.createElement('canvas');
    cv.width = cv.height = 512;
    const g = cv.getContext('2d');
    if (kind === 'concrete') {
      g.fillStyle = '#7d8288';
      g.fillRect(0, 0, 512, 512);
      // noise
      for (let i = 0; i < 9000; i++) {
        const v = 90 + Math.random() * 70;
        g.fillStyle = `rgba(${v},${v + 3},${v + 6},0.5)`;
        g.fillRect(Math.random() * 512, Math.random() * 512, 2, 2);
      }
      // grid lines
      g.strokeStyle = 'rgba(50,55,60,0.55)';
      g.lineWidth = 2;
      for (let i = 0; i <= 512; i += 64) {
        g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 512); g.stroke();
        g.beginPath(); g.moveTo(0, i); g.lineTo(512, i); g.stroke();
      }
      // cracks
      g.strokeStyle = 'rgba(40,42,45,0.7)';
      g.lineWidth = 1;
      for (let i = 0; i < 18; i++) {
        g.beginPath();
        let x = Math.random() * 512, y = Math.random() * 512;
        g.moveTo(x, y);
        for (let s = 0; s < 6; s++) {
          x += (Math.random() - 0.5) * 80;
          y += (Math.random() - 0.5) * 80;
          g.lineTo(x, y);
        }
        g.stroke();
      }
    } else { // stone for dungeon
      g.fillStyle = '#4a4540';
      g.fillRect(0, 0, 512, 512);
      for (let i = 0; i < 6000; i++) {
        const v = 50 + Math.random() * 50;
        g.fillStyle = `rgba(${v},${v - 5},${v - 10},0.6)`;
        g.fillRect(Math.random() * 512, Math.random() * 512, 3, 3);
      }
      // flagstone pattern
      g.strokeStyle = 'rgba(25,22,20,0.8)';
      g.lineWidth = 3;
      for (let row = 0; row < 8; row++) {
        for (let col = 0; col < 8; col++) {
          const off = row % 2 === 0 ? 0 : 32;
          g.strokeRect(col * 64 + off, row * 64, 64, 64);
        }
      }
    }
    const tex = new THREE.CanvasTexture(cv);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(12, 12);
    tex.anisotropy = 4;
    this.loadedTemplates[key] = tex;
    return tex;
  }

  _addWall(x, y, z, w, h, d, surface) {
    const mat = new THREE.MeshStandardMaterial({
      color: surface === 'metal' ? 0x4a5058 : 0x6a6560,
      roughness: surface === 'metal' ? 0.5 : 0.9,
      metalness: surface === 'metal' ? 0.6 : 0.05,
    });
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.root.add(mesh);
    this.boxColliders.push({
      min: new THREE.Vector3(x - w / 2, y - h / 2, z - d / 2),
      max: new THREE.Vector3(x + w / 2, y + h / 2, z + d / 2),
      surface,
    });
  }

  _addBox(x, y, z, w, h, d, color, surface) {
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(w, h, d),
      new THREE.MeshStandardMaterial({ color, roughness: 0.75, metalness: surface === 'metal' ? 0.4 : 0.1 }),
    );
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.root.add(mesh);
    this.boxColliders.push({
      min: new THREE.Vector3(x - w / 2, 0, z - d / 2),
      max: new THREE.Vector3(x + w / 2, h, z + d / 2),
      surface,
    });
    return mesh;
  }

  // Feature #10/#96: crates (some breakable)
  _spawnCrate(x, z, breakable) {
    const s = 1.1 + this.rand() * 0.5;
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(s, s, s),
      new THREE.MeshStandardMaterial({
        color: breakable ? 0x8b6914 : 0x6b5b3b,
        roughness: 0.9,
      }),
    );
    mesh.position.set(x, s / 2, z);
    mesh.rotation.y = this.rand() * Math.PI;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.root.add(mesh);
    this.boxColliders.push({
      min: new THREE.Vector3(x - s / 2, 0, z - s / 2),
      max: new THREE.Vector3(x + s / 2, s, z + s / 2),
      surface: 'wood',
      entity: null, // linked later
    });
    const prop = {
      type: 'crate', mesh, breakable, hp: breakable ? 40 : 9999,
      x, z, half: s / 2, y: s,
      surface: 'wood',
    };
    this.boxColliders[this.boxColliders.length - 1].entity = prop;
    this.props.push(prop);
    return prop;
  }

  // Feature #51: explosive barrel
  _spawnBarrel(x, z) {
    const mesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.5, 0.5, 1.4, 14),
      new THREE.MeshStandardMaterial({
        color: 0xaa2222,
        roughness: 0.5,
        metalness: 0.5,
        emissive: 0x220000,
      }),
    );
    mesh.position.set(x, 0.7, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.root.add(mesh);
    this.boxColliders.push({
      min: new THREE.Vector3(x - 0.5, 0, z - 0.5),
      max: new THREE.Vector3(x + 0.5, 1.4, z + 0.5),
      surface: 'metal',
      entity: null,
    });
    const prop = {
      type: 'barrel', mesh, breakable: true, hp: 25,
      x, z, half: 0.5, y: 1.4,
      explosion: { radius: 7, damage: 140 },
      surface: 'metal',
    };
    this.boxColliders[this.boxColliders.length - 1].entity = prop;
    this.props.push(prop);
    return prop;
  }

  // Feature #3: torches / flood lights
  _buildTorches(extent) {
    const positions = this.isDungeon
      ? [[-18, -18], [18, -18], [-18, 18], [18, 18], [0, 0], [-28, 0], [28, 0], [0, -28], [0, 28]]
      : [[-extent * 0.6, -extent * 0.6], [extent * 0.6, -extent * 0.6],
         [-extent * 0.6, extent * 0.6], [extent * 0.6, extent * 0.6],
         [0, -extent * 0.75], [0, extent * 0.75], [-extent * 0.75, 0], [extent * 0.75, 0]];

    for (const [x, z] of positions) {
      const light = new THREE.PointLight(0xffaa44, this.isDungeon ? 5.0 : 1.1, this.isDungeon ? 35 : 24, 1.2);
      light.position.set(x, this.isDungeon ? 3.5 : 6, z);
      this.root.add(light);
      this.torches.push(light);

      // visible fixture
      if (this.isDungeon) {
        const torch = new THREE.Mesh(
          new THREE.CylinderGeometry(0.08, 0.1, 0.6, 6),
          new THREE.MeshStandardMaterial({ color: 0x332211, emissive: 0xff8822, emissiveIntensity: 1.2 }),
        );
        torch.position.set(x, 3.2, z);
        this.root.add(torch);
        // flicker target
        light.userData.flicker = true;
        light.userData.baseIntensity = light.intensity;
      } else {
        // floodlight pole
        const pole = new THREE.Mesh(
          new THREE.CylinderGeometry(0.15, 0.2, 8, 8),
          new THREE.MeshStandardMaterial({ color: 0x333840, metalness: 0.7, roughness: 0.4 }),
        );
        pole.position.set(x, 4, z);
        pole.castShadow = true;
        this.root.add(pole);
        const head = new THREE.Mesh(
          new THREE.BoxGeometry(1.2, 0.4, 0.8),
          new THREE.MeshStandardMaterial({ color: 0x22262c, emissive: 0xffeecc, emissiveIntensity: 0.6 }),
        );
        head.position.set(x, 8, z);
        head.lookAt(0, 0, 0);
        this.root.add(head);
        light.userData.baseIntensity = light.intensity;
      }
    }
  }

  // Feature #9: decorative props are loaded async in loadProps()
  _buildProps() {
    // dungeon has its own art; arena props load via loadProps()
  }

  async loadProps() {
    if (this.isDungeon) return;
    const B = this.bounds;
    const jobs = [
      { glb: cargoGLB, count: 6, scale: 1.1, collider: true, name: 'cargo' },
      { glb: carSedanGLB, count: 3, scale: 1.0, collider: true, name: 'sedan' },
      { glb: carPoliceGLB, count: 2, scale: 1.0, collider: true, name: 'police' },
      { glb: flowerGLB, count: 14, scale: 0.7, collider: false, name: 'flower' },
    ];
    for (const job of jobs) {
      try {
        const gltf = await this._parseGLB(job.glb);
        const proto = gltf.scene;
        proto.traverse((o) => {
          if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; }
        });
        for (let i = 0; i < job.count; i++) {
          const clone = proto.clone(true);
          // place near edges / random
          let x, z;
          if (job.name === 'flower') {
            x = (this.rand() - 0.5) * B * 1.8;
            z = (this.rand() - 0.5) * B * 1.8;
            if (Math.hypot(x, z) < 10) { x += 14; }
          } else {
            const side = (this.rand() * 4) | 0;
            const t = (this.rand() - 0.5) * B * 1.7;
            const edge = B - 4 - this.rand() * 6;
            if (side === 0) { x = t; z = -edge; }
            else if (side === 1) { x = t; z = edge; }
            else if (side === 2) { x = -edge; z = t; }
            else { x = edge; z = t; }
          }
          clone.position.set(x, job.y || 0, z);
          clone.rotation.y = this.rand() * Math.PI * 2;
          clone.scale.setScalar(job.scale * (0.9 + this.rand() * 0.25));
          this.root.add(clone);

          if (job.collider) {
            const box = new THREE.Box3().setFromObject(clone);
            this.boxColliders.push({
              min: box.min.clone(),
              max: box.max.clone(),
              surface: job.name === 'flower' ? 'grass' : 'metal',
            });
          }
        }
      } catch (e) {
        console.warn('prop load failed', job.name, e);
      }
    }
  }

  _parseGLB(arrayBuffer) {
    return new Promise((resolve, reject) => {
      this.loader.parse(
        arrayBuffer.buffer.slice(arrayBuffer.byteOffset, arrayBuffer.byteOffset + arrayBuffer.byteLength),
        '',
        resolve,
        reject,
      );
    });
  }

  // ---------- spawn points ----------
  _buildSpawnPoints() {
    this.spawnPoints = [];
    const B = this.bounds;
    if (this.isDungeon) {
      // ring around center + corners
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        this.spawnPoints.push(new THREE.Vector3(Math.cos(a) * 22, 0, Math.sin(a) * 22));
      }
      this.spawnPoints.push(new THREE.Vector3(-30, 0, -30));
      this.spawnPoints.push(new THREE.Vector3(30, 0, -30));
      this.spawnPoints.push(new THREE.Vector3(-30, 0, 30));
      this.spawnPoints.push(new THREE.Vector3(30, 0, 30));
      this.spawnPoints.push(new THREE.Vector3(0, 0, -32));
      this.spawnPoints.push(new THREE.Vector3(0, 0, 32));
    } else {
      const N = 40;
      for (let i = 0; i < N; i++) {
        const a = (i / N) * Math.PI * 2;
        const r = B - 6 - (i % 3) * 4;
        this.spawnPoints.push(new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r));
      }
      // some interior
      for (let i = 0; i < 10; i++) {
        this.spawnPoints.push(new THREE.Vector3(
          (this.rand() - 0.5) * B,
          0,
          (this.rand() - 0.5) * B,
        ));
      }
    }
  }

  _buildPickupPoints() {
    this.pickupPoints = [];
    const B = this.bounds;
    const n = this.isDungeon ? 8 : 12;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + 0.3;
      const r = B * 0.45 + (i % 2) * B * 0.2;
      this.pickupPoints.push(new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r));
    }
    // center
    this.pickupPoints.push(new THREE.Vector3(0, 1.4, 0));
  }

  // ---------- voxel collision for dungeon ----------
  _voxelizeColliders(model, cell) {
    // Collect static mesh boxes, convert to coarse grid of blocked cells
    model.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(model);
    const size = box.getSize(new THREE.Vector3());
    const nx = Math.ceil(size.x / cell);
    const nz = Math.ceil(size.z / cell);
    if (nx * nz > 4000) return; // safety

    const blocked = new Uint8Array(nx * nz);
    const meshes = [];
    model.traverse((o) => {
      if (o.isMesh && o.geometry) meshes.push(o);
    });

    // sample: for each mesh bbox mark cells (approx, good enough for FPS cover)
    for (const m of meshes) {
      const mb = new THREE.Box3().setFromObject(m);
      // skip floor-like huge thin boxes (they're ground)
      const ms = mb.getSize(new THREE.Vector3());
      if (ms.x > size.x * 0.8 && ms.z > size.z * 0.8 && ms.y < 2) continue;
      if (ms.y < 0.5) continue; // too flat

      const x0 = Math.max(0, Math.floor((mb.min.x - box.min.x) / cell));
      const x1 = Math.min(nx - 1, Math.floor((mb.max.x - box.min.x) / cell));
      const z0 = Math.max(0, Math.floor((mb.min.z - box.min.z) / cell));
      const z1 = Math.min(nz - 1, Math.floor((mb.max.z - box.min.z) / cell));
      for (let x = x0; x <= x1; x++) {
        for (let z = z0; z <= z1; z++) {
          blocked[z * nx + x] = 1;
        }
      }
    }

    // convert runs of blocked cells into box colliders
    for (let z = 0; z < nz; z++) {
      let runStart = -1;
      for (let x = 0; x <= nx; x++) {
        const on = x < nx && blocked[z * nx + x] === 1;
        if (on && runStart < 0) runStart = x;
        if (!on && runStart >= 0) {
          const wx0 = box.min.x + runStart * cell;
          const wx1 = box.min.x + x * cell;
          const wz = box.min.z + z * cell;
          this.boxColliders.push({
            min: new THREE.Vector3(wx0, 0, wz),
            max: new THREE.Vector3(wx1, 5, wz + cell),
            surface: 'stone',
          });
          runStart = -1;
        }
      }
    }
  }

  // =========================================================
  // COLLISION
  // =========================================================
  // circle vs AABB horizontal collision resolve
  resolveCircle(pos, radius) {
    let hit = null;
    for (const c of this.boxColliders) {
      if (pos.y > c.max.y + 0.1) continue; // above
      // closest point on box
      const cx = Math.max(c.min.x, Math.min(pos.x, c.max.x));
      const cz = Math.max(c.min.z, Math.min(pos.z, c.max.z));
      const dx = pos.x - cx;
      const dz = pos.z - cz;
      const d2 = dx * dx + dz * dz;
      if (d2 < radius * radius) {
        const d = Math.sqrt(d2) || 0.0001;
        const push = (radius - d) / d;
        pos.x += dx * push;
        pos.z += dz * push;
        hit = c;
      }
    }
    // world bounds
    const B = this.bounds;
    if (pos.x < -B) { pos.x = -B; hit = hit || { surface: 'metal' }; }
    if (pos.x > B) { pos.x = B; hit = hit || { surface: 'metal' }; }
    if (pos.z < -B) { pos.z = -B; hit = hit || { surface: 'metal' }; }
    if (pos.z > B) { pos.z = B; hit = hit || { surface: 'metal' }; }
    return hit;
  }

  // ray vs all colliders (AABB slab test)
  raycast(origin, dir, maxDist = 200) {
    let best = null;
    let bestT = maxDist;
    for (const c of this.boxColliders) {
      const t = rayAABB(origin, dir, c.min, c.max, bestT);
      if (t !== null && t < bestT) {
        bestT = t;
        best = c;
      }
    }
    // floor
    if (dir.y < -0.0001) {
      const t = (this.floorY - origin.y) / dir.y;
      if (t > 0 && t < bestT) {
        bestT = t;
        best = { floor: true, min: new THREE.Vector3(origin.x + dir.x * t, this.floorY, origin.z + dir.z * t),
                 max: new THREE.Vector3(origin.x + dir.x * t, this.floorY, origin.z + dir.z * t),
                 surface: this.isDungeon ? 'stone' : 'concrete' };
      }
    }
    if (!best) return null;
    return {
      t: bestT,
      point: new THREE.Vector3().copy(origin).addScaledVector(dir, bestT),
      normal: best.floor
        ? new THREE.Vector3(0, 1, 0)
        : faceNormal(origin, dir, best.min, best.max),
      surface: best.surface || 'concrete',
      entity: best.entity || null,
      box: best,
    };
  }

  // height at x,z (for flying/drone and jump landings)
  groundHeight(x, z) {
    // platform top at center
    if (Math.hypot(x, z) < 8) return 1.2;
    return this.floorY;
  }

  isInsideMap(pos) {
    return Math.abs(pos.x) <= this.bounds + 2 && Math.abs(pos.z) <= this.bounds + 2;
  }

  // random spawn far from player
  pickSpawn(fromPos, minDist = 18) {
    const pts = this.spawnPoints;
    if (!pts.length) return new THREE.Vector3(0, 0, 0);
    let best = null, bestD = -1;
    for (let i = 0; i < 8; i++) {
      const p = pts[(Math.random() * pts.length) | 0];
      const d = fromPos ? p.distanceTo(fromPos) : 999;
      if (d > bestD) { bestD = d; best = p; }
      if (d > minDist * 1.5) break;
    }
    return best.clone();
  }

  flickerTorches(t) {
    for (const l of this.torches) {
      if (l.userData.flicker) {
        const n = Math.sin(t * 11 + l.position.x) * 0.15 + Math.sin(t * 23 + l.position.z) * 0.1;
        l.intensity = l.userData.baseIntensity * (1 + n);
      }
    }
  }

  // damage a breakable prop; returns destroyed prop info
  damageProp(entity, dmg) {
    if (!entity || !entity.breakable) return null;
    entity.hp -= dmg;
    if (entity.hp <= 0) {
      // remove collider + mesh
      const idx = this.boxColliders.findIndex((c) => c.entity === entity);
      if (idx >= 0) this.boxColliders.splice(idx, 1);
      const pidx = this.props.indexOf(entity);
      if (pidx >= 0) this.props.splice(pidx, 1);
      this.root.remove(entity.mesh);
      return entity;
    }
    // shake visual
    entity.mesh.scale.multiplyScalar(0.97);
    return null;
  }

  clear() {
    // dispose children
    while (this.root.children.length) {
      const c = this.root.children.pop();
      c.traverse?.((o) => {
        if (o.geometry) o.geometry.dispose();
        if (o.material) {
          const mats = Array.isArray(o.material) ? o.material : [o.material];
          for (const m of mats) {
            if (m.map) m.map.dispose();
            m.dispose();
          }
        }
      });
    }
    this.colliders = [];
    this.boxColliders = [];
    this.spawnPoints = [];
    this.pickupPoints = [];
    this.props = [];
    this.torches = [];
    this.sun = null;
    this.hemi = null;
    this.dungeonModel = null;
  }
}

// ---------- ray helpers ----------
function rayAABB(o, d, min, max, maxT) {
  let tmin = 0;
  let tmax = maxT;
  const axes = ['x', 'y', 'z'];
  for (const a of axes) {
    const inv = 1 / (d[a] || 1e-12);
    let t1 = (min[a] - o[a]) * inv;
    let t2 = (max[a] - o[a]) * inv;
    if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return null;
  }
  return tmin > 0 ? tmin : (tmax > 0 ? 0 : null);
}

function faceNormal(o, d, min, max) {
  // pick face by nearest slab
  const eps = 0.001;
  if (Math.abs(o.y - max.y) < eps && d.y < 0) return new THREE.Vector3(0, 1, 0);
  const cx = (min.x + max.x) / 2, cy = (min.y + max.y) / 2, cz = (min.z + max.z) / 2;
  // approximate: direction from center to hit
  const hx = o.x + d.x * 0.001;
  const hy = o.y + d.y * 0.001;
  const hz = o.z + d.z * 0.001;
  const dx = hx - cx, dy = hy - cy, dz = hz - cz;
  const ax = Math.abs(dx), ay = Math.abs(dy), az = Math.abs(dz);
  if (ay >= ax && ay >= az) return new THREE.Vector3(0, Math.sign(dy) || 1, 0);
  if (ax >= az) return new THREE.Vector3(Math.sign(dx) || 1, 0, 0);
  return new THREE.Vector3(0, 0, Math.sign(dz) || 1);
}
