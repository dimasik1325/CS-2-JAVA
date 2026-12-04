// Визуальные эффекты: частицы, кровь, трассеры, взрывы
import * as THREE from 'three';
import { floorAt } from './world.js';

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _p = new THREE.Vector3();
const _c = new THREE.Color();
const _e = new THREE.Euler();

class ParticleSystem {
  constructor(scene, max, additive) {
    this.max = max;
    const mat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: additive,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      depthWrite: !additive,
      fog: true,
    });
    this.mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), mat, max);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    for (let i = 0; i < max; i++) {
      this.mesh.setColorAt(i, _c.setRGB(1, 1, 1));
      _m.makeScale(0, 0, 0);
      this.mesh.setMatrixAt(i, _m);
    }
    scene.add(this.mesh);
    this.p = new Float32Array(max * 3);
    this.v = new Float32Array(max * 3);
    this.life = new Float32Array(max);
    this.maxLife = new Float32Array(max);
    this.size = new Float32Array(max);
    this.grav = new Float32Array(max);
    this.drag = new Float32Array(max);
    this.cursor = 0;
    this.alive = 0;
  }
  emit(x, y, z, vx, vy, vz, life, size, color, grav = 9.8, drag = 0) {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % this.max;
    this.p[i * 3] = x;
    this.p[i * 3 + 1] = y;
    this.p[i * 3 + 2] = z;
    this.v[i * 3] = vx;
    this.v[i * 3 + 1] = vy;
    this.v[i * 3 + 2] = vz;
    this.life[i] = life;
    this.maxLife[i] = life;
    this.size[i] = size;
    this.grav[i] = grav;
    this.drag[i] = drag;
    this.mesh.setColorAt(i, _c.set(color));
    this.dirtyColor = true;
  }
  update(dt) {
    const m = this.mesh;
    for (let i = 0; i < this.max; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= dt;
      const k = i * 3;
      if (this.life[i] <= 0) {
        _m.makeScale(0, 0, 0);
        m.setMatrixAt(i, _m);
        continue;
      }
      const d = 1 - this.drag[i] * dt;
      this.v[k] *= d;
      this.v[k + 1] = this.v[k + 1] * d - this.grav[i] * dt;
      this.v[k + 2] *= d;
      this.p[k] += this.v[k] * dt;
      this.p[k + 1] += this.v[k + 1] * dt;
      this.p[k + 2] += this.v[k + 2] * dt;
      if (this.p[k + 1] < 0.02) {
        this.p[k + 1] = 0.02;
        this.v[k + 1] *= -0.2;
        this.v[k] *= 0.6;
        this.v[k + 2] *= 0.6;
      }
      const f = this.life[i] / this.maxLife[i];
      const s = this.size[i] * (0.3 + 0.7 * f);
      _p.set(this.p[k], this.p[k + 1], this.p[k + 2]);
      _q.setFromEuler(_e.set(this.life[i] * 5 + i, this.life[i] * 3, 0));
      _s.set(s, s, s);
      _m.compose(_p, _q, _s);
      m.setMatrixAt(i, _m);
    }
    m.instanceMatrix.needsUpdate = true;
    if (this.dirtyColor && m.instanceColor) {
      m.instanceColor.needsUpdate = true;
      this.dirtyColor = false;
    }
  }
  clear() {
    this.life.fill(0);
    for (let i = 0; i < this.max; i++) {
      _m.makeScale(0, 0, 0);
      this.mesh.setMatrixAt(i, _m);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

export class Effects {
  constructor(scene, settings) {
    this.scene = scene;
    this.settings = settings;
    const mult = Math.max(0.3, settings.particles);
    this.solid = new ParticleSystem(scene, Math.floor(900 * mult), false);
    this.glow = new ParticleSystem(scene, Math.floor(900 * mult), true);
    // трассеры
    this.tracers = [];
    // тонкий и неяркий: с HDR-свечением прежний трассер превращался в толстый «световой меч»
    const tmat = new THREE.MeshBasicMaterial({
      color: 0xffd890,
      transparent: true,
      opacity: 0.5,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const tgeo = new THREE.BoxGeometry(0.012, 0.012, 1);
    tgeo.translate(0, 0, -0.5);
    for (let i = 0; i < 40; i++) {
      const t = new THREE.Mesh(tgeo, tmat.clone());
      t.visible = false;
      t.frustumCulled = false;
      scene.add(t);
      this.tracers.push({ mesh: t, life: 0 });
    }
    // кровь на земле
    this.decals = [];
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d');
    for (let i = 0; i < 14; i++) {
      g.fillStyle = `rgba(${90 + Math.random() * 40},0,0,${0.6 + Math.random() * 0.4})`;
      g.beginPath();
      g.arc(64 + (Math.random() - 0.5) * 50, 64 + (Math.random() - 0.5) * 50, 6 + Math.random() * 22, 0, 7);
      g.fill();
    }
    this.decalTex = new THREE.CanvasTexture(c);
    this.decalTex.colorSpace = THREE.SRGBColorSpace;
    this.decalGeo = new THREE.PlaneGeometry(1, 1);
    this.decalGeo.rotateX(-Math.PI / 2);
    this.decalIndex = 0;
    // вспышки взрывов
    this.flashes = [];
    for (let i = 0; i < 2; i++) {
      const l = new THREE.PointLight(0xff8a3a, 0, 30, 1.5);
      scene.add(l);
      this.flashes.push({ light: l, t: 0 });
    }
    // ударные волны
    this.rings = [];
    const rgeo = new THREE.RingGeometry(0.8, 1, 32);
    rgeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < 4; i++) {
      const r = new THREE.Mesh(
        rgeo,
        new THREE.MeshBasicMaterial({
          color: 0xffaa55,
          transparent: true,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
        }),
      );
      r.visible = false;
      scene.add(r);
      this.rings.push({ mesh: r, t: 0, max: 1 });
    }
    // облака кислоты / яда
    this.clouds = [];
  }

  n(base) {
    return Math.max(1, Math.round(base * this.settings.particles));
  }

  blood(pos, dir, amount = 1, color = 0x8a0a0a) {
    const cnt = this.n(10 * amount);
    for (let i = 0; i < cnt; i++) {
      this.solid.emit(
        pos.x,
        pos.y,
        pos.z,
        (dir ? dir.x * 3 : 0) + (Math.random() - 0.5) * 4,
        Math.random() * 4,
        (dir ? dir.z * 3 : 0) + (Math.random() - 0.5) * 4,
        0.5 + Math.random() * 0.6,
        0.05 + Math.random() * 0.07,
        Math.random() < 0.3 ? 0x4a0000 : color,
      );
    }
  }
  bloodDecal(x, z, size = 1) {
    if (!this.settings.bloodDecals) return;
    let d;
    if (this.decals.length < 70) {
      d = new THREE.Mesh(
        this.decalGeo,
        new THREE.MeshBasicMaterial({
          map: this.decalTex,
          transparent: true,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -2,
        }),
      );
      this.scene.add(d);
      this.decals.push(d);
    } else {
      d = this.decals[this.decalIndex % this.decals.length];
      this.decalIndex++;
    }
    d.position.set(x, floorAt(x, z) + 0.02 + Math.random() * 0.01, z);
    d.rotation.y = Math.random() * 6;
    const s = (0.8 + Math.random() * 1.2) * size;
    d.scale.set(s, 1, s);
    d.material.opacity = 0.9;
  }
  sparks(pos, normal) {
    const cnt = this.n(6);
    for (let i = 0; i < cnt; i++) {
      this.glow.emit(
        pos.x,
        pos.y,
        pos.z,
        (normal ? normal.x * 2 : 0) + (Math.random() - 0.5) * 3,
        Math.random() * 3,
        (normal ? normal.z * 2 : 0) + (Math.random() - 0.5) * 3,
        0.15 + Math.random() * 0.2,
        0.03,
        0xffd27a,
        6,
      );
    }
    this.solid.emit(
      pos.x,
      pos.y,
      pos.z,
      Math.random() - 0.5,
      1,
      Math.random() - 0.5,
      0.6,
      0.06,
      0x555555,
      2,
      1,
    );
  }
  tracer(from, to) {
    const t = this.tracers.find((x) => x.life <= 0) || this.tracers[0];
    // трассер начинается в паре метров перед стволом (как в современных шутерах): у самой камеры полоса
    // выглядела как луч, торчащий из-под оружия назад/вбок
    const full = from.distanceTo(to);
    if (full < 4) return;
    const skip = Math.min(2.5, full * 0.3);
    t.mesh.position.copy(from).lerp(to, skip / full);
    t.mesh.lookAt(to);
    t.mesh.scale.set(1, 1, full - skip);
    t.mesh.visible = true;
    t.mesh.material.opacity = 0.5;
    t.life = 0.05;
  }
  fire(pos, vel, size = 0.25) {
    this.glow.emit(
      pos.x,
      pos.y,
      pos.z,
      vel.x,
      vel.y,
      vel.z,
      0.35 + Math.random() * 0.25,
      size,
      Math.random() < 0.5 ? 0xff6a10 : 0xffb030,
      -2,
      1.5,
    );
  }
  smoke(pos, n = 1) {
    for (let i = 0; i < this.n(n); i++)
      this.solid.emit(
        pos.x + (Math.random() - 0.5) * 0.4,
        pos.y,
        pos.z + (Math.random() - 0.5) * 0.4,
        (Math.random() - 0.5) * 0.6,
        1 + Math.random(),
        (Math.random() - 0.5) * 0.6,
        1.2 + Math.random(),
        0.25 + Math.random() * 0.25,
        0x2a2a2a,
        -0.5,
        0.8,
      );
  }
  acid(pos, n = 1) {
    for (let i = 0; i < this.n(n); i++)
      this.glow.emit(
        pos.x,
        pos.y,
        pos.z,
        (Math.random() - 0.5) * 2,
        Math.random() * 2,
        (Math.random() - 0.5) * 2,
        0.4 + Math.random() * 0.3,
        0.08,
        0x77ff22,
        4,
        0.5,
      );
  }
  explosion(pos, radius = 6) {
    const cnt = this.n(60);
    for (let i = 0; i < cnt; i++) {
      const a = Math.random() * Math.PI * 2,
        e = Math.random() * Math.PI * 0.5,
        sp = 4 + Math.random() * radius * 2;
      this.glow.emit(
        pos.x,
        pos.y + 0.5,
        pos.z,
        Math.cos(a) * Math.cos(e) * sp,
        Math.sin(e) * sp,
        Math.sin(a) * Math.cos(e) * sp,
        0.4 + Math.random() * 0.5,
        0.2 + Math.random() * 0.4,
        [0xffdd55, 0xff8822, 0xff4400][i % 3],
        3,
        3,
      );
    }
    for (let i = 0; i < this.n(25); i++) {
      const a = Math.random() * Math.PI * 2,
        sp = 2 + Math.random() * 6;
      this.solid.emit(
        pos.x,
        pos.y + 0.3,
        pos.z,
        Math.cos(a) * sp,
        3 + Math.random() * 8,
        Math.sin(a) * sp,
        0.8 + Math.random() * 0.8,
        0.08 + Math.random() * 0.1,
        0x1a1a1a,
        12,
      );
    }
    this.smoke(pos, 12);
    const f = this.flashes.find((x) => x.t <= 0) || this.flashes[0];
    f.light.position.set(pos.x, pos.y + 2, pos.z);
    f.t = 0.35;
    f.light.intensity = 60;
    const r = this.rings.find((x) => x.t <= 0) || this.rings[0];
    r.mesh.position.set(pos.x, 0.1, pos.z);
    r.t = 0.45;
    r.max = radius;
    r.mesh.visible = true;
  }
  addCloud(pos, radius, life, color = 0x66ff22) {
    this.clouds.push({ pos: pos.clone(), radius, life, color, tick: 0 });
  }
  snowBurst(pos) {
    for (let i = 0; i < 14; i++) {
      const a = Math.random() * Math.PI * 2,
        e = Math.random() * Math.PI;
      const sp = 2 + Math.random() * 3;
      this.solid.emit(
        pos.x,
        pos.y,
        pos.z,
        Math.sin(e) * Math.cos(a) * sp,
        Math.cos(e) * sp + 1,
        Math.sin(e) * Math.sin(a) * sp,
        0.5 + Math.random() * 0.4,
        0.05 + Math.random() * 0.06,
        0xf0f6ff,
        9,
        0.9,
      );
    }
    this.glow.emit(pos.x, pos.y, pos.z, 0, 1.5, 0, 0.25, 0.18, 0xaaccff, -0.5, 0.8);
  }
  update(dt) {
    this.solid.update(dt);
    this.glow.update(dt);
    for (const t of this.tracers) {
      if (t.life > 0) {
        t.life -= dt;
        t.mesh.material.opacity = Math.max(0, t.life / 0.05) * 0.5;
        if (t.life <= 0) t.mesh.visible = false;
      }
    }
    for (const f of this.flashes) {
      if (f.t > 0) {
        f.t -= dt;
        f.light.intensity = Math.max(0, f.t / 0.35) * 60;
      }
    }
    for (const r of this.rings) {
      if (r.t > 0) {
        r.t -= dt;
        const k = 1 - r.t / 0.45;
        r.mesh.scale.setScalar(0.5 + k * r.max);
        r.mesh.material.opacity = (1 - k) * 0.8;
        if (r.t <= 0) r.mesh.visible = false;
      }
    }
    for (const d of this.decals) if (d.material.opacity > 0.25) d.material.opacity -= dt * 0.01;
    for (let i = this.clouds.length - 1; i >= 0; i--) {
      const c = this.clouds[i];
      c.life -= dt;
      c.tick -= dt;
      if (c.tick <= 0) {
        c.tick = 0.08;
        const a = Math.random() * Math.PI * 2,
          r = Math.random() * c.radius;
        this.glow.emit(
          c.pos.x + Math.cos(a) * r,
          0.1,
          c.pos.z + Math.sin(a) * r,
          0,
          0.6 + Math.random(),
          0,
          0.8,
          0.18 + Math.random() * 0.2,
          c.color,
          -0.3,
          0.5,
        );
      }
      if (c.life <= 0) this.clouds.splice(i, 1);
    }
  }
  clear() {
    this.solid.clear();
    this.glow.clear();
    for (const d of this.decals) d.material.opacity = 0;
    this.clouds.length = 0;
    for (const t of this.tracers) {
      t.life = 0;
      t.mesh.visible = false;
    }
  }
}
