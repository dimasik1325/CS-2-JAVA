// ============================================================
// ARENA STRIKE — visual effects: particles, decals, tracers
// Features: #5 rain, #6 lightning, #64 shake, #65 muzzle smoke,
//           #66 shells+decals, #79 tracers, #95 smoke, #48 hp bars
// ============================================================
import * as THREE from 'three';

// ------------------------------------------------------------
// Pooled particle system (Feature #64/#65/#66 support)
// ------------------------------------------------------------
export class ParticleSystem {
  constructor(scene, max = 4000) {
    this.scene = scene;
    this.max = max;
    this.cursor = 0;

    // one BufferGeometry for all particles
    this.positions = new Float32Array(max * 3);
    this.colors = new Float32Array(max * 3);
    this.sizes = new Float32Array(max);
    this.alphas = new Float32Array(max);

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.colors, 3));
    geo.setAttribute('psize', new THREE.BufferAttribute(this.sizes, 1));
    geo.setAttribute('palpha', new THREE.BufferAttribute(this.alphas, 1));

    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: `
        attribute float psize;
        attribute float palpha;
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          vColor = color;
          vAlpha = palpha;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = psize * (300.0 / -mv.z);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          vec2 d = gl_PointCoord - vec2(0.5);
          float r = length(d);
          if (r > 0.5) discard;
          float a = vAlpha * (1.0 - smoothstep(0.2, 0.5, r));
          gl_FragColor = vec4(vColor, a);
        }
      `,
      vertexColors: true,
    });

    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    scene.add(this.points);

    // per-particle state (not in geometry)
    this.vel = new Float32Array(max * 3);
    this.life = new Float32Array(max);
    this.maxLife = new Float32Array(max);
    this.grav = new Float32Array(max);
    this.drag = new Float32Array(max);
    this.baseSize = new Float32Array(max);
    this.fade = new Uint8Array(max); // 0 = linear, 1 = shrink
    this.active = new Uint8Array(max);
    this.aliveCount = 0;
  }

  emit(pos, vel, color, size, life, { gravity = 0, drag = 0.98, fade = 1 } = {}) {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % this.max;

    this.positions[i * 3] = pos.x;
    this.positions[i * 3 + 1] = pos.y;
    this.positions[i * 3 + 2] = pos.z;

    this.vel[i * 3] = vel.x;
    this.vel[i * 3 + 1] = vel.y;
    this.vel[i * 3 + 2] = vel.z;

    const c = color instanceof THREE.Color ? color : new THREE.Color(color);
    this.colors[i * 3] = c.r;
    this.colors[i * 3 + 1] = c.g;
    this.colors[i * 3 + 2] = c.b;

    this.sizes[i] = size;
    this.baseSize[i] = size;
    this.alphas[i] = 1;
    this.life[i] = life;
    this.maxLife[i] = life;
    this.grav[i] = gravity;
    this.drag[i] = drag;
    this.fade[i] = fade;
    this.active[i] = 1;
    this.aliveCount++;
  }

  burst(pos, color, count, { speed = 4, size = 0.15, life = 0.7, up = 1.5, gravity = -9.8, spread = 1 } = {}) {
    for (let n = 0; n < count; n++) {
      const dir = new THREE.Vector3(
        (Math.random() - 0.5) * 2 * spread,
        Math.random() * up,
        (Math.random() - 0.5) * 2 * spread,
      ).normalize().multiplyScalar(speed * (0.4 + Math.random() * 0.8));
      this.emit(pos, dir, color, size * (0.5 + Math.random()), life * (0.5 + Math.random()), { gravity });
    }
  }

  update(dt) {
    const p = this.positions;
    const v = this.vel;
    let any = false;
    for (let i = 0; i < this.max; i++) {
      if (!this.active[i]) continue;
      any = true;
      this.life[i] -= dt;
      if (this.life[i] <= 0) {
        this.active[i] = 0;
        this.alphas[i] = 0;
        this.aliveCount--;
        continue;
      }
      const i3 = i * 3;
      // drag
      const d = Math.pow(this.drag[i], dt * 60);
      v[i3] *= d;
      v[i3 + 1] *= d;
      v[i3 + 2] *= d;
      // gravity
      v[i3 + 1] += this.grav[i] * dt;
      // integrate
      p[i3] += v[i3] * dt;
      p[i3 + 1] += v[i3 + 1] * dt;
      p[i3 + 2] += v[i3 + 2] * dt;

      const t = this.life[i] / this.maxLife[i];
      if (this.fade[i] === 1) {
        this.alphas[i] = t;
        this.sizes[i] = this.baseSize[i] * (0.3 + 0.7 * t);
      } else {
        this.alphas[i] = Math.min(1, t * 3);
      }
    }
    if (any) {
      this.points.geometry.attributes.position.needsUpdate = true;
      this.points.geometry.attributes.color.needsUpdate = true;
      this.points.geometry.attributes.psize.needsUpdate = true;
      this.points.geometry.attributes.palpha.needsUpdate = true;
    }
  }

  clear() {
    this.alphas.fill(0);
    this.active.fill(0);
    this.aliveCount = 0;
    this.points.geometry.attributes.palpha.needsUpdate = true;
  }
}

// ------------------------------------------------------------
// Bullet decals (Feature #66)
// ------------------------------------------------------------
export class DecalSystem {
  constructor(scene, max = 200) {
    this.scene = scene;
    this.max = max;
    this.cursor = 0;
    this.group = new THREE.Group();
    scene.add(this.group);

    // pre-render a soft hole texture
    const cv = document.createElement('canvas');
    cv.width = cv.height = 64;
    const g = cv.getContext('2d');
    const grad = g.createRadialGradient(32, 32, 2, 32, 32, 30);
    grad.addColorStop(0, 'rgba(0,0,0,0.95)');
    grad.addColorStop(0.4, 'rgba(20,15,10,0.75)');
    grad.addColorStop(1, 'rgba(40,30,20,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
    // cracks
    g.strokeStyle = 'rgba(0,0,0,0.5)';
    g.lineWidth = 1.5;
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + Math.random() * 0.5;
      g.beginPath();
      g.moveTo(32, 32);
      g.lineTo(32 + Math.cos(a) * 28, 32 + Math.sin(a) * 28);
      g.stroke();
    }
    this.tex = new THREE.CanvasTexture(cv);

    this.mat = new THREE.MeshBasicMaterial({
      map: this.tex,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      side: THREE.DoubleSide,
    });

    const geo = new THREE.PlaneGeometry(0.22, 0.22);
    this.pool = [];
    for (let i = 0; i < max; i++) {
      const m = new THREE.Mesh(geo, this.mat.clone());
      m.visible = false;
      m.renderOrder = 1;
      this.group.add(m);
      this.pool.push(m);
    }
  }

  add(point, normal, size = 1) {
    const m = this.pool[this.cursor];
    this.cursor = (this.cursor + 1) % this.max;
    m.visible = true;
    m.position.copy(point).addScaledVector(normal, 0.012);
    // orient to normal
    const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
    m.quaternion.copy(quat);
    // random roll
    m.rotateZ(Math.random() * Math.PI * 2);
    const s = size * (0.7 + Math.random() * 0.6);
    m.scale.set(s, s, 1);
    m.material.opacity = 1;
  }

  fadeAll(dt) {
    for (const m of this.pool) {
      if (m.visible) {
        m.material.opacity -= dt * 0.08;
        if (m.material.opacity <= 0) m.visible = false;
      }
    }
  }

  clear() {
    for (const m of this.pool) m.visible = false;
  }
}

// ------------------------------------------------------------
// Tracer lines (Feature #79)
// ------------------------------------------------------------
export class TracerSystem {
  constructor(scene, max = 80) {
    this.scene = scene;
    this.max = max;
    this.cursor = 0;
    this.pool = [];
    this.timers = [];

    const geo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, 0, 1),
    ]);
    for (let i = 0; i < max; i++) {
      const mat = new THREE.LineBasicMaterial({
        color: 0xffdd88,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const line = new THREE.Line(geo, mat);
      line.visible = false;
      line.frustumCulled = false;
      scene.add(line);
      this.pool.push(line);
      this.timers.push(0);
    }
  }

  fire(from, to, color = 0xffdd88) {
    const line = this.pool[this.cursor];
    this.cursor = (this.cursor + 1) % this.max;
    const pos = line.geometry.attributes.position;
    pos.setXYZ(0, from.x, from.y, from.z);
    pos.setXYZ(1, to.x, to.y, to.z);
    pos.needsUpdate = true;
    line.material.color.setHex(color);
    line.material.opacity = 0.85;
    line.visible = true;
    this.timers[this.pool.indexOf(line)] = 0.07;
  }

  update(dt) {
    for (let i = 0; i < this.max; i++) {
      if (!this.pool[i].visible) continue;
      this.timers[i] -= dt;
      this.pool[i].material.opacity = Math.max(0, this.timers[i] / 0.07) * 0.85;
      if (this.timers[i] <= 0) this.pool[i].visible = false;
    }
  }

  clear() {
    for (const l of this.pool) l.visible = false;
  }
}

// ------------------------------------------------------------
// Shell casings (Feature #66)
// ------------------------------------------------------------
export class ShellSystem {
  constructor(scene, max = 60) {
    this.scene = scene;
    this.max = max;
    this.cursor = 0;
    this.shells = [];
    this.velocities = [];
    this.spin = [];
    this.life = [];

    const geo = new THREE.CylinderGeometry(0.012, 0.012, 0.045, 6);
    const mat = new THREE.MeshStandardMaterial({
      color: 0xc8a84e,
      metalness: 0.9,
      roughness: 0.3,
      emissive: 0x221a05,
    });

    for (let i = 0; i < max; i++) {
      const m = new THREE.Mesh(geo, mat);
      m.visible = false;
      scene.add(m);
      this.shells.push(m);
      this.velocities.push(new THREE.Vector3());
      this.spin.push(new THREE.Vector3());
      this.life.push(0);
    }
  }

  eject(pos, right, up, forward) {
    const m = this.shells[this.cursor];
    this.cursor = (this.cursor + 1) % this.max;
    m.visible = true;
    m.position.copy(pos);
    const v = this.velocities[this.cursor === 0 ? this.max - 1 : this.cursor - 1];
    v.copy(right).multiplyScalar(1.5 + Math.random() * 1.2)
      .addScaledVector(up, 2.0 + Math.random() * 1.0)
      .addScaledVector(forward, -0.3 + Math.random() * 0.6);
    const s = this.spin[this.cursor === 0 ? this.max - 1 : this.cursor - 1];
    s.set(Math.random() * 20 - 10, Math.random() * 20 - 10, Math.random() * 20 - 10);
    this.life[this.cursor === 0 ? this.max - 1 : this.cursor - 1] = 4;
  }

  update(dt, floorY = 0) {
    for (let i = 0; i < this.max; i++) {
      const m = this.shells[i];
      if (!m.visible) continue;
      this.life[i] -= dt;
      if (this.life[i] <= 0) { m.visible = false; continue; }
      const v = this.velocities[i];
      v.y -= 14 * dt;
      m.position.addScaledVector(v, dt);
      if (m.position.y < floorY + 0.02) {
        m.position.y = floorY + 0.02;
        v.y = Math.abs(v.y) * 0.3;
        v.x *= 0.7;
        v.z *= 0.7;
        // bounce spin damp
        this.spin[i].multiplyScalar(0.5);
        if (v.length() < 0.3) v.set(0, 0, 0);
      }
      m.rotation.x += this.spin[i].x * dt;
      m.rotation.y += this.spin[i].y * dt;
      m.rotation.z += this.spin[i].z * dt;
      // fade out last second
      if (this.life[i] < 1) m.scale.setScalar(Math.max(0.01, this.life[i]));
    }
  }

  clear() {
    for (const m of this.shells) m.visible = false;
  }
}

// ------------------------------------------------------------
// Rain (Feature #5)
// ------------------------------------------------------------
export class RainSystem {
  constructor(scene, count = 1500, area = 70) {
    this.area = area;
    this.count = count;
    this.positions = new Float32Array(count * 3);
    this.speeds = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      this.positions[i * 3] = (Math.random() - 0.5) * area * 2;
      this.positions[i * 3 + 1] = Math.random() * 30;
      this.positions[i * 3 + 2] = (Math.random() - 0.5) * area * 2;
      this.speeds[i] = 18 + Math.random() * 14;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    const mat = new THREE.PointsMaterial({
      color: 0x88aacc,
      size: 0.08,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    });
    this.points = new THREE.Points(geo, mat);
    this.points.visible = false;
    this.points.frustumCulled = false;
    scene.add(this.points);
  }

  setEnabled(on) { this.points.visible = on; }

  update(dt, playerPos) {
    if (!this.points.visible) return;
    const p = this.positions;
    const half = this.area;
    const px = playerPos ? playerPos.x : 0;
    const pz = playerPos ? playerPos.z : 0;
    for (let i = 0; i < this.count; i++) {
      const i3 = i * 3;
      p[i3 + 1] -= this.speeds[i] * dt;
      p[i3] += dt * 2; // wind
      if (p[i3 + 1] < 0) {
        p[i3 + 1] = 25 + Math.random() * 8;
        p[i3] = px + (Math.random() - 0.5) * half * 2;
        p[i3 + 2] = pz + (Math.random() - 0.5) * half * 2;
      }
      // wrap around player
      if (p[i3] - px > half) p[i3] -= half * 2;
      if (p[i3] - px < -half) p[i3] += half * 2;
      if (p[i3 + 2] - pz > half) p[i3 + 2] -= half * 2;
      if (p[i3 + 2] - pz < -half) p[i3 + 2] += half * 2;
    }
    this.points.geometry.attributes.position.needsUpdate = true;
  }
}

// ------------------------------------------------------------
// Lightning (Feature #6)
// ------------------------------------------------------------
export class LightningSystem {
  constructor(scene, light) {
    this.scene = scene;
    this.light = light; // THREE.DirectionalLight or PointLight to flash
    this.timer = 3 + Math.random() * 6;
    this.flash = 0;
    this.lines = [];
    this.group = new THREE.Group();
    scene.add(this.group);
  }

  strike() {
    // build a jagged bolt from sky to ground
    const pts = [];
    let x = (Math.random() - 0.5) * 60;
    let z = (Math.random() - 0.5) * 60;
    for (let y = 40; y > 0; y -= 2 + Math.random() * 3) {
      x += (Math.random() - 0.5) * 4;
      z += (Math.random() - 0.5) * 4;
      pts.push(new THREE.Vector3(x, y, z));
    }
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    const mat = new THREE.LineBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 1,
      blending: THREE.AdditiveBlending,
    });
    const line = new THREE.Line(geo, mat);
    line.frustumCulled = false;
    this.group.add(line);
    this.lines.push({ line, life: 0.25 });

    this.flash = 1;
  }

  update(dt) {
    this.timer -= dt;
    if (this.timer <= 0) {
      this.strike();
      this.timer = 4 + Math.random() * 9;
    }
    if (this.flash > 0) {
      this.flash = Math.max(0, this.flash - dt * 4);
      if (this.light) {
        this.light.intensity = (this.light.userData.baseIntensity || 1) + this.flash * 3;
      }
    } else if (this.light) {
      this.light.intensity = this.light.userData.baseIntensity || this.light.intensity;
    }
    for (let i = this.lines.length - 1; i >= 0; i--) {
      const L = this.lines[i];
      L.life -= dt;
      L.line.material.opacity = Math.max(0, L.life / 0.25);
      if (L.life <= 0) {
        this.group.remove(L.line);
        L.line.geometry.dispose();
        L.line.material.dispose();
        this.lines.splice(i, 1);
      }
    }
  }
}

// ------------------------------------------------------------
// Screen shake (Feature #64)
// ------------------------------------------------------------
export class ScreenShake {
  constructor() {
    this.trauma = 0; // 0..1
    this.decay = 2.5;
    this.offset = new THREE.Vector3();
    this.rotOffset = 0;
  }

  add(amount) {
    this.trauma = Math.min(1, this.trauma + amount);
  }

  update(dt) {
    if (this.trauma > 0) {
      this.trauma = Math.max(0, this.trauma - this.decay * dt);
      const s = this.trauma * this.trauma;
      this.offset.set(
        (Math.random() * 2 - 1) * s * 0.35,
        (Math.random() * 2 - 1) * s * 0.35,
        (Math.random() * 2 - 1) * s * 0.15,
      );
      this.rotOffset = (Math.random() * 2 - 1) * s * 0.03;
    } else {
      this.offset.set(0, 0, 0);
      this.rotOffset = 0;
    }
  }
}

// ------------------------------------------------------------
// Smoke cloud (Feature #95)
// ------------------------------------------------------------
export class SmokeCloud {
  constructor(scene) {
    this.scene = scene;
    this.clouds = [];
  }

  spawn(pos, radius = 4, duration = 8) {
    const group = new THREE.Group();
    const tex = this._smokeTexture();
    const mat = new THREE.SpriteMaterial({
      map: tex,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      color: 0xbbbbbb,
    });
    const sprites = [];
    for (let i = 0; i < 14; i++) {
      const s = new THREE.Sprite(mat.clone());
      const a = Math.random() * Math.PI * 2;
      const r = Math.random() * radius * 0.6;
      s.position.set(pos.x + Math.cos(a) * r, pos.y + Math.random() * 2, pos.z + Math.sin(a) * r);
      const sc = 2 + Math.random() * 3;
      s.scale.set(sc, sc, 1);
      group.add(s);
      sprites.push(s);
    }
    this.scene.add(group);
    this.clouds.push({ group, sprites, life: duration, maxLife: duration, radius });
  }

  _smokeTexture() {
    if (SmokeCloud._tex) return SmokeCloud._tex;
    const cv = document.createElement('canvas');
    cv.width = cv.height = 128;
    const g = cv.getContext('2d');
    const grad = g.createRadialGradient(64, 64, 8, 64, 64, 60);
    grad.addColorStop(0, 'rgba(200,200,200,0.85)');
    grad.addColorStop(0.5, 'rgba(160,160,160,0.4)');
    grad.addColorStop(1, 'rgba(140,140,140,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 128);
    // noisy edges
    for (let i = 0; i < 400; i++) {
      const x = Math.random() * 128, y = Math.random() * 128;
      const d = Math.hypot(x - 64, y - 64);
      if (d < 60) {
        g.fillStyle = `rgba(180,180,180,${0.1 * (1 - d / 60)})`;
        g.fillRect(x, y, 2, 2);
      }
    }
    SmokeCloud._tex = new THREE.CanvasTexture(cv);
    return SmokeCloud._tex;
  }

  update(dt) {
    for (let i = this.clouds.length - 1; i >= 0; i--) {
      const c = this.clouds[i];
      c.life -= dt;
      const t = c.life / c.maxLife;
      const fadeIn = Math.min(1, (c.maxLife - c.life) * 2);
      const alpha = Math.min(fadeIn, t) * 0.75;
      for (const s of c.sprites) {
        s.material.opacity = alpha * (0.6 + Math.random() * 0.4);
        s.scale.x += dt * 0.3;
        s.scale.y += dt * 0.3;
      }
      if (c.life <= 0) {
        this.scene.remove(c.group);
        for (const s of c.sprites) s.material.dispose();
        this.clouds.splice(i, 1);
      }
    }
  }

  clear() {
    for (const c of this.clouds) this.scene.remove(c.group);
    this.clouds = [];
  }

  blocksSight(from, to) {
    // cheap: if inside any cloud radius, block
    const mid = from.clone().add(to).multiplyScalar(0.5);
    for (const c of this.clouds) {
      if (c.life > 0.5) {
        const p = c.sprites[0].position;
        if (mid.distanceTo(p) < c.radius) return true;
      }
    }
    return false;
  }
}

// ------------------------------------------------------------
// Explosion flash + shockwave ring
// ------------------------------------------------------------
export class ExplosionFX {
  constructor(scene) {
    this.scene = scene;
    this.items = [];
    this.flashGeo = new THREE.SphereGeometry(1, 12, 12);
    this.flashMat = new THREE.MeshBasicMaterial({
      color: 0xffaa33,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.ringGeo = new THREE.RingGeometry(0.9, 1.0, 32);
  }

  spawn(pos, radius = 3) {
    const flash = new THREE.Mesh(this.flashGeo, this.flashMat.clone());
    flash.position.copy(pos);
    flash.scale.setScalar(radius * 0.4);
    this.scene.add(flash);

    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xffcc66,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(this.ringGeo, ringMat);
    ring.position.copy(pos);
    ring.rotation.x = -Math.PI / 2;
    ring.scale.setScalar(0.5);
    this.scene.add(ring);

    this.items.push({ flash, ring, life: 0.6, maxLife: 0.6, radius });
  }

  update(dt) {
    for (let i = this.items.length - 1; i >= 0; i--) {
      const it = this.items[i];
      it.life -= dt;
      const t = 1 - it.life / it.maxLife;
      it.flash.material.opacity = Math.max(0, (1 - t) * 0.9);
      it.flash.scale.setScalar(it.radius * (0.4 + t * 1.4));
      it.ring.scale.setScalar(it.radius * (0.3 + t * 2.2));
      it.ring.material.opacity = Math.max(0, 0.9 * (1 - t));
      if (it.life <= 0) {
        this.scene.remove(it.flash);
        this.scene.remove(it.ring);
        it.flash.material.dispose();
        it.ring.material.dispose();
        this.items.splice(i, 1);
      }
    }
  }

  clear() {
    for (const it of this.items) {
      this.scene.remove(it.flash);
      this.scene.remove(it.ring);
    }
    this.items = [];
  }
}

// ------------------------------------------------------------
// Blood burst on hit
// ------------------------------------------------------------
export function bloodBurst(particles, point, dir, amount = 8) {
  const dark = new THREE.Color(0xaa1122);
  const bright = new THREE.Color(0xff2244);
  for (let i = 0; i < amount; i++) {
    const v = dir.clone()
      .multiplyScalar(2 + Math.random() * 3)
      .add(new THREE.Vector3(
        (Math.random() - 0.5) * 3,
        Math.random() * 2,
        (Math.random() - 0.5) * 3,
      ));
    particles.emit(point, v, Math.random() > 0.5 ? dark : bright,
      0.08 + Math.random() * 0.1, 0.4 + Math.random() * 0.4,
      { gravity: -10, drag: 0.9, fade: 1 });
  }
}

// ------------------------------------------------------------
// Muzzle smoke puff (Feature #65)
// ------------------------------------------------------------
export function muzzleSmoke(particles, point, dir) {
  for (let i = 0; i < 4; i++) {
    const v = dir.clone().multiplyScalar(2 + Math.random() * 2)
      .add(new THREE.Vector3(
        (Math.random() - 0.5) * 1.2,
        Math.random() * 0.8,
        (Math.random() - 0.5) * 1.2,
      ));
    particles.emit(point, v, 0x888888, 0.12 + Math.random() * 0.1,
      0.35 + Math.random() * 0.3, { gravity: 1.5, drag: 0.92, fade: 1 });
  }
}

// ------------------------------------------------------------
// Spark burst on wall hit
// ------------------------------------------------------------
export function sparkBurst(particles, point, normal) {
  for (let i = 0; i < 6; i++) {
    const v = normal.clone().multiplyScalar(2 + Math.random() * 3)
      .add(new THREE.Vector3(
        (Math.random() - 0.5) * 4,
        Math.random() * 3,
        (Math.random() - 0.5) * 4,
      ));
    particles.emit(point, v, 0xffcc44, 0.05, 0.25 + Math.random() * 0.25,
      { gravity: -8, drag: 0.9, fade: 1 });
  }
}

// ------------------------------------------------------------
// Footstep dust
// ------------------------------------------------------------
export function stepDust(particles, point) {
  for (let i = 0; i < 3; i++) {
    particles.emit(
      point.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.3, 0.02, (Math.random() - 0.5) * 0.3)),
      new THREE.Vector3((Math.random() - 0.5) * 0.5, 0.3 + Math.random() * 0.4, (Math.random() - 0.5) * 0.5),
      0x998877, 0.1, 0.4, { gravity: -2, drag: 0.9, fade: 1 },
    );
  }
}

// ------------------------------------------------------------
// Powerup pickup sparkle
// ------------------------------------------------------------
export function pickupSparkle(particles, point, color) {
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const v = new THREE.Vector3(Math.cos(a) * 2, 1.5 + Math.random(), Math.sin(a) * 2);
    particles.emit(point, v, color, 0.1, 0.6, { gravity: -3, drag: 0.95, fade: 1 });
  }
}

// ------------------------------------------------------------
// Level-up pillar
// ------------------------------------------------------------
export function levelPillar(particles, point) {
  for (let i = 0; i < 30; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = 0.5 + Math.random() * 0.5;
    const v = new THREE.Vector3(Math.cos(a) * r, 3 + Math.random() * 4, Math.sin(a) * r);
    particles.emit(point.clone().add(new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r)),
      v, 0x66ffcc, 0.12, 1.0 + Math.random() * 0.5, { gravity: 1, drag: 0.97, fade: 1 });
  }
}

// ------------------------------------------------------------
// Damage number sprites (Feature #28) — HTML overlay based
// ------------------------------------------------------------
export class DamageNumbers {
  constructor(container) {
    this.container = container;
    this.pool = [];
    this.active = [];
    for (let i = 0; i < 40; i++) {
      const el = document.createElement('div');
      el.className = 'dmg-num';
      el.style.cssText = 'position:absolute;pointer-events:none;font-weight:900;font-size:18px;text-shadow:0 1px 3px #000;opacity:0;transition:none;z-index:30;font-family:monospace;';
      container.appendChild(el);
      this.pool.push(el);
    }
  }

  spawn(x, y, amount, { headshot = false, crit = false, heal = false } = {}) {
    const el = this.pool.pop();
    if (!el) return;
    el.textContent = heal ? `+${Math.round(amount)}` : `${Math.round(amount)}`;
    el.style.left = `${x + (Math.random() - 0.5) * 30}px`;
    el.style.top = `${y + (Math.random() - 0.5) * 15}px`;
    el.style.color = heal ? '#44ff88' : headshot ? '#ffdd33' : crit ? '#ff6633' : '#ffffff';
    el.style.fontSize = headshot ? '26px' : crit ? '22px' : '16px';
    el.style.opacity = '1';
    el.style.transform = 'translateY(0)';
    this.active.push({ el, life: 0.85, vy: -40 - Math.random() * 30, x: parseFloat(el.style.left), y: parseFloat(el.style.top) });
  }

  update(dt) {
    for (let i = this.active.length - 1; i >= 0; i--) {
      const a = this.active[i];
      a.life -= dt;
      a.y += a.vy * dt;
      a.vy += 60 * dt;
      a.el.style.left = `${a.x}px`;
      a.el.style.top = `${a.y}px`;
      a.el.style.opacity = String(Math.max(0, Math.min(1, a.life * 2)));
      if (a.life <= 0) {
        a.el.style.opacity = '0';
        this.pool.push(a.el);
        this.active.splice(i, 1);
      }
    }
  }
}

// ------------------------------------------------------------
// FPS counter (Feature #89)
// ------------------------------------------------------------
export class FpsCounter {
  constructor(el) {
    this.el = el;
    this.frames = 0;
    this.acc = 0;
    this.fps = 0;
    this.min = 999;
    this.max = 0;
  }

  update(dt) {
    this.frames++;
    this.acc += dt;
    if (this.acc >= 0.5) {
      this.fps = Math.round(this.frames / this.acc);
      this.min = Math.min(this.min, this.fps);
      this.max = Math.max(this.max, this.fps);
      if (this.el && this.el.style.display !== 'none') {
        this.el.textContent = `FPS ${this.fps} (min ${this.min} max ${this.max})`;
      }
      this.frames = 0;
      this.acc = 0;
    }
  }

  resetStats() {
    this.min = 999;
    this.max = 0;
  }
}
