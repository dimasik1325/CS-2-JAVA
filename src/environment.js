// ============================================================
// ARENA STRIKE — environment: day/night, props interaction,
// destructible details, ambient particles, surface sounds
// ============================================================
import * as THREE from 'three';
import { WEATHER } from './config.js';

// ------------------------------------------------------------
// Day / night cycle (Feature #8)
// ------------------------------------------------------------
export class DayNightCycle {
  constructor(scene, sun, hemi) {
    this.scene = scene;
    this.sun = sun;
    this.hemi = hemi;
    this.enabled = false;
    this.time = 0.35; // 0..1, 0=midnight 0.5=noon
    this.speed = 0.008; // full cycle ~125s at default (demo speed)
    this.paused = false;
    this._baseSunColor = new THREE.Color(sun ? sun.color : 0xffffff);
    this._baseAmbient = new THREE.Color(0x556677);
    this.stars = null;
    this.moon = null;
    this.transitionT = 0;
  }

  enable(on = true) {
    this.enabled = on;
    if (on) this._buildCelestial();
    else this._teardown();
  }

  _buildCelestial() {
    if (this.stars) return;
    // stars
    const count = 400;
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      // dome
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.random() * Math.PI * 0.48;
      const r = 180;
      pos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      pos[i * 3 + 1] = r * Math.cos(phi) + 5;
      pos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.stars = new THREE.Points(geo, new THREE.PointsMaterial({
      color: 0xffffff,
      size: 0.7,
      transparent: true,
      opacity: 0,
      fog: false,
      depthWrite: false,
    }));
    this.scene.add(this.stars);

    // moon
    this.moon = new THREE.Mesh(
      new THREE.SphereGeometry(4, 16, 16),
      new THREE.MeshBasicMaterial({ color: 0xddeeff, fog: false, transparent: true, opacity: 0 }),
    );
    this.scene.add(this.moon);
  }

  _teardown() {
    if (this.stars) { this.scene.remove(this.stars); this.stars.geometry.dispose(); this.stars = null; }
    if (this.moon) { this.scene.remove(this.moon); this.moon = null; }
    if (this.sun) {
      this.sun.color.copy(this._baseSunColor);
      this.sun.intensity = 1.1;
    }
    if (this.hemi) this.hemi.intensity = 0.7;
  }

  setTime(t) {
    this.time = ((t % 1) + 1) % 1;
  }

  timeLabel() {
    const h = Math.floor(this.time * 24);
    const m = Math.floor((this.time * 24 - h) * 60);
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }

  isNight() {
    return this.time < 0.22 || this.time > 0.8;
  }

  update(dt) {
    if (!this.enabled || this.paused) return;
    this.time = (this.time + dt * this.speed) % 1;

    const angle = this.time * Math.PI * 2 - Math.PI / 2; // 0.25 = sunrise
    const sunH = Math.sin(angle); // -1..1
    const daylight = THREE.MathUtils.clamp(sunH * 1.4 + 0.25, 0.05, 1);

    if (this.sun) {
      this.sun.position.set(Math.cos(angle) * 80, sunH * 80, 30);
      this.sun.intensity = daylight * 1.25;
      // color: orange at horizon, white at noon
      const warm = 1 - Math.min(1, Math.abs(sunH) * 3);
      this.sun.color.setHSL(
        0.08 + (1 - warm) * 0.05,
        0.4 * warm + 0.1,
        0.55 + 0.3 * daylight,
      );
      this.sun.castShadow = daylight > 0.15;
    }

    if (this.hemi) {
      this.hemi.intensity = 0.25 + daylight * 0.55;
      // night bluish
      this.hemi.color.setHSL(0.6, 0.3, 0.15 + daylight * 0.4);
    }

    // fog / background color
    const dayC = new THREE.Color(0x152238);
    const nightC = new THREE.Color(0x04060c);
    const duskC = new THREE.Color(0x3a1a28);
    const sky = nightC.clone();
    if (daylight > 0.3) sky.copy(nightC).lerp(dayC, (daylight - 0.3) / 0.7);
    else sky.copy(nightC).lerp(duskC, daylight / 0.3 * 0.5);

    if (this.scene.fog) this.scene.fog.color.copy(sky);
    if (this.scene.background && this.scene.background.isColor) {
      this.scene.background.copy(sky);
    }

    // stars fade in at night
    if (this.stars) {
      const night = 1 - daylight;
      this.stars.material.opacity = Math.max(0, night * 1.2 - 0.2);
      this.stars.rotation.y += dt * 0.005;
    }

    // moon opposite the sun
    if (this.moon) {
      const mx = -Math.cos(angle) * 120;
      const my = -sunH * 120;
      this.moon.position.set(mx, my, -60);
      const visible = my > -10;
      this.moon.material.opacity = visible ? Math.min(1, (my + 10) / 40) : 0;
    }
  }
}

// ------------------------------------------------------------
// Ambient dust / floating particles (indoor feel)
// ------------------------------------------------------------
export class AmbientParticles {
  constructor(scene, count = 200, area = 40) {
    this.area = area;
    this.count = count;
    this.positions = new Float32Array(count * 3);
    this.speeds = new Float32Array(count);
    this.phases = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      this.positions[i * 3] = (Math.random() - 0.5) * area * 2;
      this.positions[i * 3 + 1] = Math.random() * 8 + 0.5;
      this.positions[i * 3 + 2] = (Math.random() - 0.5) * area * 2;
      this.speeds[i] = 0.1 + Math.random() * 0.3;
      this.phases[i] = Math.random() * Math.PI * 2;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    this.points = new THREE.Points(geo, new THREE.PointsMaterial({
      color: 0xffeecc,
      size: 0.05,
      transparent: true,
      opacity: 0.35,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }));
    this.points.frustumCulled = false;
    scene.add(this.points);
    this.t = 0;
  }

  setEnabled(on) {
    this.points.visible = on;
  }

  update(dt) {
    if (!this.points.visible) return;
    this.t += dt;
    const p = this.positions;
    for (let i = 0; i < this.count; i++) {
      const i3 = i * 3;
      // slow drift
      p[i3] += Math.sin(this.t * 0.3 + this.phases[i]) * dt * 0.15;
      p[i3 + 1] += Math.cos(this.t * 0.2 + this.phases[i]) * dt * 0.1;
      p[i3 + 2] += Math.sin(this.t * 0.25 + this.phases[i] * 1.3) * dt * 0.15;
      // wrap
      if (p[i3 + 1] > 9) p[i3 + 1] = 0.5;
      if (p[i3 + 1] < 0.2) p[i3 + 1] = 8.5;
    }
    this.points.geometry.attributes.position.needsUpdate = true;
  }
}

// ------------------------------------------------------------
// Electrical sparks / flickering lights for dungeon mood
// ------------------------------------------------------------
export class FxLights {
  constructor(scene) {
    this.scene = scene;
    this.sparks = [];
    this.flickers = [];
    this.timer = 2 + Math.random() * 4;
  }

  addFlicker(light, { intensity = 1, freq = 8, jitter = 0.4, offChance = 0.002 } = {}) {
    this.flickers.push({
      light,
      base: intensity,
      freq,
      jitter,
      offChance,
      phase: Math.random() * 100,
      off: 0,
    });
    light.userData.baseIntensity = intensity;
  }

  // one-shot spark burst at position
  spark(pos, color = 0xaaccff) {
    const light = new THREE.PointLight(color, 4, 6, 2);
    light.position.copy(pos);
    this.scene.add(light);
    this.sparks.push({ light, life: 0.25, maxLife: 0.25 });
  }

  update(dt, t) {
    // flicker
    for (const f of this.flickers) {
      if (f.off > 0) {
        f.off -= dt;
        f.light.intensity = 0;
        continue;
      }
      const n = Math.sin(t * f.freq + f.phase) * 0.5
        + Math.sin(t * f.freq * 2.7 + f.phase) * 0.3
        + (Math.random() - 0.5) * f.jitter;
      f.light.intensity = Math.max(0, f.base * (1 + n * 0.5));
      if (Math.random() < f.offChance) {
        f.off = 0.05 + Math.random() * 0.15;
      }
    }
    // sparks decay
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const s = this.sparks[i];
      s.life -= dt;
      s.light.intensity = 4 * Math.max(0, s.life / s.maxLife) * (0.5 + Math.random() * 0.5);
      if (s.life <= 0) {
        this.scene.remove(s.light);
        this.sparks.splice(i, 1);
      }
    }
    // ambient random sparks
    this.timer -= dt;
    if (this.timer <= 0) {
      this.timer = 3 + Math.random() * 8;
      if (this.flickers.length) {
        const f = this.flickers[(Math.random() * this.flickers.length) | 0];
        this.spark(f.light.position.clone());
      }
    }
  }
}

// ------------------------------------------------------------
// Surface material response: footsteps, bullet decals tint,
// AI preferred paths (metal catwalks vs concrete)
// ------------------------------------------------------------
export const SURFACE_PROPS = {
  metal: {
    name: 'Металл',
    footstep: 'metal',
    decalColor: 0x8899aa,
    sparkColor: 0xffdd88,
    friction: 0.85,
    reflectivity: 0.6,
    aiPrefer: false,
  },
  concrete: {
    name: 'Бетон',
    footstep: 'concrete',
    decalColor: 0x666666,
    sparkColor: 0xffcc66,
    friction: 1.0,
    reflectivity: 0.15,
    aiPrefer: true,
  },
  stone: {
    name: 'Камень',
    footstep: 'concrete',
    decalColor: 0x777766,
    sparkColor: 0xffaa44,
    friction: 1.0,
    reflectivity: 0.1,
    aiPrefer: true,
  },
  wood: {
    name: 'Дерево',
    footstep: 'wood',
    decalColor: 0x997744,
    sparkColor: 0xffbb55,
    friction: 0.95,
    reflectivity: 0.05,
    aiPrefer: false,
  },
  grass: {
    name: 'Трава',
    footstep: 'grass',
    decalColor: 0x446633,
    sparkColor: 0xaaff66,
    friction: 1.1,
    reflectivity: 0.0,
    aiPrefer: false,
  },
  water: {
    name: 'Вода',
    footstep: 'water',
    decalColor: 0x334455,
    sparkColor: 0x66aaff,
    friction: 0.7,
    reflectivity: 0.8,
    aiPrefer: false,
  },
};

export function surfaceOf(surfaceId) {
  return SURFACE_PROPS[surfaceId] || SURFACE_PROPS.concrete;
}

// ------------------------------------------------------------
// Wind / weather state applied to world
// ------------------------------------------------------------
export class WeatherController {
  constructor(scene, world) {
    this.scene = scene;
    this.world = world;
    this.current = 'clear';
    this.blend = 1;
    this.targetFog = 0.012;
    this.baseFog = 0.012;
    this.wind = new THREE.Vector2(0.3, 0.1);
    this.windTarget = new THREE.Vector2(0.3, 0.1);
    this.lightningFlash = 0;
    this.thunderQueue = [];
    this.onThunder = null;
    this.cycleTimer = 45 + Math.random() * 40;
    this.automatic = true;
  }

  set(id, instant = false) {
    const def = WEATHER[id] || WEATHER.clear;
    this.current = id;
    this.baseFog = this.world.mapDef ? this.world.mapDef.fogDensity : 0.012;
    this.targetFog = this.baseFog * def.fogMul;
    this.blend = instant ? 1 : 0;

    // wind
    const winds = {
      clear: [0.2, 0.05],
      rain: [0.8, 0.3],
      fog: [0.05, 0.02],
      storm: [1.6, 0.7],
    };
    const w = winds[id] || winds.clear;
    this.windTarget.set(w[0], w[1]);

    // sun intensity
    if (this.world.sun) {
      this.world.sun.userData.weatherMul = def.sunMul;
    }

    // rain particles
    if (this.world && id === 'rain' || id === 'storm') {
      // handled by main RainSystem
    }
    return def;
  }

  update(dt) {
    // auto cycle
    if (this.automatic) {
      this.cycleTimer -= dt;
      if (this.cycleTimer <= 0) {
        this.cycleTimer = 50 + Math.random() * 60;
        const ids = Object.keys(WEATHER);
        // weighted toward clear
        const roll = Math.random();
        let next = 'clear';
        if (roll > 0.75) next = ids[(Math.random() * ids.length) | 0];
        this.set(next);
      }
    }

    // fog blend
    this.blend = Math.min(1, this.blend + dt * 0.3);
    if (this.world.scene.fog) {
      const cur = this.world.scene.fog.density;
      const next = cur + (this.targetFog - cur) * Math.min(1, dt * 0.5);
      this.world.scene.fog.density = next;
    }

    // wind lerp
    this.wind.lerp(this.windTarget, Math.min(1, dt * 0.4));

    // storm lightning
    if (this.current === 'storm') {
      if (Math.random() < dt * 0.15) {
        this.lightningFlash = 1;
        if (this.onThunder) {
          const delay = 0.3 + Math.random() * 1.5;
          setTimeout(() => this.onThunder(), delay * 1000);
        }
      }
    }
    if (this.lightningFlash > 0) {
      this.lightningFlash = Math.max(0, this.lightningFlash - dt * 4);
      if (this.world.sun) {
        const base = (this.world.mapDef.sunIntensity || 1) * (this.world.sun.userData.weatherMul || 1);
        this.world.sun.intensity = base + this.lightningFlash * 4;
      }
    }
  }

  // apply wind to particles/rain each frame
  windAt(pos, t) {
    const gust = Math.sin(t * 0.5 + pos.x * 0.1) * 0.3 + 1;
    return new THREE.Vector3(this.wind.x * gust, 0, this.wind.y * gust);
  }
}

// ------------------------------------------------------------
// Interactive world objects: switch panels, levers (cosmetic
// + small gameplay effects like opening a shortcut light)
// ------------------------------------------------------------
export class Interactables {
  constructor(scene, world) {
    this.scene = scene;
    this.world = world;
    this.items = [];
  }

  addPanel(pos, { label = 'Свет', color = 0x4488ff, action = null } = {}) {
    const group = new THREE.Group();
    group.position.copy(pos);

    const box = new THREE.Mesh(
      new THREE.BoxGeometry(0.5, 0.7, 0.15),
      new THREE.MeshStandardMaterial({ color: 0x333840, metalness: 0.6, roughness: 0.4 }),
    );
    box.position.y = 1.2;
    group.add(box);

    const screen = new THREE.Mesh(
      new THREE.BoxGeometry(0.35, 0.25, 0.05),
      new THREE.MeshStandardMaterial({
        color,
        emissive: color,
        emissiveIntensity: 0.7,
      }),
    );
    screen.position.set(0, 1.3, 0.1);
    group.add(screen);

    const light = new THREE.PointLight(color, 0.6, 6);
    light.position.set(0, 1.3, 0.5);
    group.add(light);

    this.scene.add(group);
    const item = {
      type: 'panel',
      group,
      screen,
      light,
      label,
      pos: pos.clone().add(new THREE.Vector3(0, 1.2, 0)),
      radius: 1.6,
      active: true,
      cooldown: 0,
      action: action || (() => {
        // toggle a nearby light group
        this.items.forEach((it) => {
          if (it.type === 'lightbank' && it.pos.distanceTo(pos) < 25) {
            it.active = !it.active;
          }
        });
      }),
    };
    this.items.push(item);
    return item;
  }

  addLightBank(pos, count = 3) {
    const group = new THREE.Group();
    group.position.copy(pos);
    const lights = [];
    for (let i = 0; i < count; i++) {
      const l = new THREE.PointLight(0xffe0a0, 1.2, 14, 1.6);
      l.position.set((i - (count - 1) / 2) * 8, 6, 0);
      group.add(l);
      lights.push(l);
      // fixture
      const fix = new THREE.Mesh(
        new THREE.BoxGeometry(1.2, 0.3, 0.6),
        new THREE.MeshStandardMaterial({ color: 0x22262c, emissive: 0xffeecc, emissiveIntensity: 0.5 }),
      );
      fix.position.copy(l.position).add(new THREE.Vector3(0, 0.3, 0));
      group.add(fix);
    }
    this.scene.add(group);
    const item = {
      type: 'lightbank',
      group,
      lights,
      pos: pos.clone(),
      active: true,
      radius: 0,
    };
    this.items.push(item);
    return item;
  }

  // returns nearest interactable within range of player
  nearest(pos, range = 2) {
    let best = null;
    let bestD = range;
    for (const it of this.items) {
      if (it.type !== 'panel') continue;
      const d = it.pos.distanceTo(pos);
      if (d < bestD) {
        bestD = d;
        best = it;
      }
    }
    return best;
  }

  interact(item) {
    if (!item || item.cooldown > 0) return false;
    item.cooldown = 0.5;
    try { item.action(item); } catch (e) { /* ignore */ }
    // visual pulse
    item.screen.material.emissiveIntensity = 2;
    setTimeout(() => {
      if (item.screen) item.screen.material.emissiveIntensity = 0.7;
    }, 200);
    return true;
  }

  update(dt) {
    for (const it of this.items) {
      if (it.cooldown > 0) it.cooldown -= dt;
      if (it.type === 'lightbank') {
        for (const l of it.lights) {
          l.intensity = it.active ? 1.2 : 0;
        }
      }
      if (it.type === 'panel' && it.screen) {
        // subtle blink when available
        if (it.cooldown <= 0) {
          it.screen.material.emissiveIntensity = 0.5 + Math.sin(performance.now() * 0.004) * 0.2;
        }
      }
    }
  }

  clear() {
    for (const it of this.items) {
      this.scene.remove(it.group);
    }
    this.items = [];
  }
}

// ------------------------------------------------------------
// Footprint / scorch decals left by gameplay
// ------------------------------------------------------------
export class ScorchMarks {
  constructor(scene, max = 40) {
    this.scene = scene;
    this.max = max;
    this.pool = [];
    this.cursor = 0;

    const cv = document.createElement('canvas');
    cv.width = cv.height = 64;
    const g = cv.getContext('2d');
    const grad = g.createRadialGradient(32, 32, 4, 32, 32, 30);
    grad.addColorStop(0, 'rgba(10,8,6,0.9)');
    grad.addColorStop(0.5, 'rgba(30,20,10,0.55)');
    grad.addColorStop(1, 'rgba(40,30,20,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
    // noise
    for (let i = 0; i < 200; i++) {
      g.fillStyle = `rgba(0,0,0,${Math.random() * 0.3})`;
      g.fillRect(Math.random() * 64, Math.random() * 64, 2, 2);
    }
    const tex = new THREE.CanvasTexture(cv);

    const geo = new THREE.PlaneGeometry(1, 1);
    for (let i = 0; i < max; i++) {
      const mat = new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        side: THREE.DoubleSide,
      });
      const m = new THREE.Mesh(geo, mat);
      m.rotation.x = -Math.PI / 2;
      m.visible = false;
      scene.add(m);
      this.pool.push(m);
    }
  }

  add(pos, size = 1.5, opacity = 0.7) {
    const m = this.pool[this.cursor];
    this.cursor = (this.cursor + 1) % this.max;
    m.visible = true;
    m.position.set(pos.x, 0.02, pos.z);
    m.scale.set(size, size, 1);
    m.rotation.z = Math.random() * Math.PI * 2;
    m.material.opacity = opacity;
  }

  update(dt) {
    for (const m of this.pool) {
      if (m.visible) {
        m.material.opacity -= dt * 0.01; // very slow fade
        if (m.material.opacity <= 0) m.visible = false;
      }
    }
  }

  clear() {
    for (const m of this.pool) {
      m.visible = false;
      m.material.opacity = 0;
    }
  }
}

// ------------------------------------------------------------
// Kill zone / hazard strip (visual + damage over time)
// ------------------------------------------------------------
export class HazardZones {
  constructor(scene, world) {
    this.scene = scene;
    this.world = world;
    this.zones = [];
  }

  add(pos, radius, { dps = 5, color = 0xff4400, label = 'Опасно' } = {}) {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(radius - 0.3, radius, 48),
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.55,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(pos.x, 0.05, pos.z);
    this.scene.add(ring);

    const fill = new THREE.Mesh(
      new THREE.CircleGeometry(radius, 48),
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.12,
        depthWrite: false,
      }),
    );
    fill.rotation.x = -Math.PI / 2;
    fill.position.set(pos.x, 0.04, pos.z);
    this.scene.add(fill);

    this.zones.push({
      pos: pos.clone(), radius, dps, color, label,
      ring, fill, t: 0,
    });
  }

  // returns damage for player if inside any zone
  damageAt(pos, dt) {
    let dmg = 0;
    for (const z of this.zones) {
      const d = Math.hypot(pos.x - z.pos.x, pos.z - z.pos.z);
      if (d < z.radius) dmg += z.dps * dt;
    }
    return dmg;
  }

  update(dt) {
    for (const z of this.zones) {
      z.t += dt;
      const pulse = 0.4 + Math.sin(z.t * 4) * 0.2;
      z.ring.material.opacity = pulse;
      z.ring.rotation.z += dt * 0.4;
      z.fill.material.opacity = 0.08 + Math.sin(z.t * 4) * 0.04;
    }
  }

  clear() {
    for (const z of this.zones) {
      this.scene.remove(z.ring);
      this.scene.remove(z.fill);
    }
    this.zones = [];
  }
}
