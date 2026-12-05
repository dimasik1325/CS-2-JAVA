// ============================================================
// ARENA STRIKE — graphics settings, quality presets, post FX
// Feature #70 quality, #71 resolution scale, dynamic adaptation
// ============================================================
import * as THREE from 'three';

// ------------------------------------------------------------
// Quality presets (Feature #70)
// ------------------------------------------------------------
export const QUALITY_PRESETS = {
  low: {
    id: 'low', name: 'Низкое',
    pixelRatio: 1.0,
    shadows: false,
    shadowMapSize: 512,
    antialias: false,
    particleMul: 0.4,
    decalMax: 60,
    tracerMax: 24,
    shellMax: 16,
    rainCount: 400,
    torchShadows: false,
    toneMapping: THREE.NoToneMapping,
    exposure: 1.0,
    fogDensityMul: 1.2,
    propDensity: 0.5,
    hpBarDpr: 1,
    minimapDpr: 1,
  },
  medium: {
    id: 'medium', name: 'Среднее',
    pixelRatio: 1.25,
    shadows: true,
    shadowMapSize: 1024,
    antialias: true,
    particleMul: 0.7,
    decalMax: 120,
    tracerMax: 40,
    shellMax: 32,
    rainCount: 800,
    torchShadows: false,
    toneMapping: THREE.ACESFilmicToneMapping,
    exposure: 1.0,
    fogDensityMul: 1.1,
    propDensity: 0.8,
    hpBarDpr: 1,
    minimapDpr: 1,
  },
  high: {
    id: 'high', name: 'Высокое',
    pixelRatio: 1.5,
    shadows: true,
    shadowMapSize: 2048,
    antialias: true,
    particleMul: 1.0,
    decalMax: 180,
    tracerMax: 60,
    shellMax: 50,
    rainCount: 1400,
    torchShadows: true,
    toneMapping: THREE.ACESFilmicToneMapping,
    exposure: 1.05,
    fogDensityMul: 1.0,
    propDensity: 1.0,
    hpBarDpr: 1.5,
    minimapDpr: 1.5,
  },
  ultra: {
    id: 'ultra', name: 'Ультра',
    pixelRatio: 2.0,
    shadows: true,
    shadowMapSize: 4096,
    antialias: true,
    particleMul: 1.4,
    decalMax: 240,
    tracerMax: 80,
    shellMax: 60,
    rainCount: 2000,
    torchShadows: true,
    toneMapping: THREE.ACESFilmicToneMapping,
    exposure: 1.1,
    fogDensityMul: 0.9,
    propDensity: 1.3,
    hpBarDpr: 2,
    minimapDpr: 2,
  },
};

// ------------------------------------------------------------
// Applies quality to renderer / scene
// ------------------------------------------------------------
export class QualityManager {
  constructor(renderer, scene) {
    this.renderer = renderer;
    this.scene = scene;
    this.current = 'high';
    this.preset = QUALITY_PRESETS.high;
    this.resolutionScale = 1;
    this.autoAdapt = true;
    this.fpsHistory = [];
    this.adaptCooldown = 4;
    this.forced = false;
  }

  apply(qualityId, resolutionScale = 1) {
    const p = QUALITY_PRESETS[qualityId] || QUALITY_PRESETS.high;
    this.current = p.id;
    this.preset = p;
    this.resolutionScale = resolutionScale;

    // pixel ratio
    const pr = Math.min(window.devicePixelRatio || 1, p.pixelRatio) * resolutionScale;
    this.renderer.setPixelRatio(pr);

    // tone mapping
    this.renderer.toneMapping = p.toneMapping;
    this.renderer.toneMappingExposure = p.exposure;

    // shadows
    this.renderer.shadowMap.enabled = p.shadows;
    this.renderer.shadowMap.type = p.shadows
      ? (p.id === 'low' ? THREE.BasicShadowMap : THREE.PCFSoftShadowMap)
      : THREE.BasicShadowMap;

    // resize to apply
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setSize(w, h, false);

    // scene-wide: disable castShadow on lights if low
    this.scene.traverse((o) => {
      if (o.isLight && o.castShadow !== undefined) {
        o.castShadow = p.shadows && (p.torchShadows || o.isDirectionalLight);
      }
      if (o.isMesh && o.castShadow !== undefined) {
        // keep as-is; shadow map size already set at light creation
      }
    });

    // shadow map size for main sun
    this.scene.traverse((o) => {
      if (o.isDirectionalLight && o.shadow) {
        const size = p.shadowMapSize;
        if (o.shadow.mapSize.width !== size) {
          o.shadow.mapSize.set(size, size);
          if (o.shadow.map) {
            o.shadow.map.dispose();
            o.shadow.map = null;
          }
        }
      }
    });

    return p;
  }

  // adaptive: drop quality if FPS low, raise if stable high
  adapt(fps, dt) {
    if (!this.autoAdapt || this.forced) return null;
    this.adaptCooldown -= dt;
    this.fpsHistory.push(fps);
    if (this.fpsHistory.length > 60) this.fpsHistory.shift();
    if (this.adaptCooldown > 0) return null;

    const avg = this.fpsHistory.reduce((a, b) => a + b, 0) / this.fpsHistory.length;
    const order = ['low', 'medium', 'high', 'ultra'];
    const idx = order.indexOf(this.current);

    if (avg < 24 && idx > 0) {
      this.adaptCooldown = 6;
      this.fpsHistory = [];
      return this.apply(order[idx - 1], this.resolutionScale);
    }
    if (avg > 55 && idx < order.length - 1 && this.fpsHistory.length >= 45) {
      // only upgrade if we've been stable
      this.adaptCooldown = 10;
      this.fpsHistory = [];
      return this.apply(order[idx + 1], this.resolutionScale);
    }
    return null;
  }

  setResolutionScale(scale) {
    this.resolutionScale = scale;
    this.apply(this.current, scale);
  }

  info() {
    return {
      quality: this.current,
      resolutionScale: this.resolutionScale,
      pixelRatio: this.renderer.getPixelRatio(),
      shadows: this.renderer.shadowMap.enabled,
      autoAdapt: this.autoAdapt,
      fpsAvg: this.fpsHistory.length
        ? Math.round(this.fpsHistory.reduce((a, b) => a + b, 0) / this.fpsHistory.length)
        : 0,
    };
  }
}

// ------------------------------------------------------------
// Simple full-screen color grade / vignette overlay (CSS-based
// so we don't need EffectComposer pass overhead)
// ------------------------------------------------------------
export class ColorGrade {
  constructor(root) {
    this.el = document.createElement('div');
    this.el.style.cssText = `
      position:fixed;inset:0;pointer-events:none;z-index:12;
      mix-blend-mode:soft-light;opacity:0.35;
      background:radial-gradient(ellipse at center, transparent 55%, rgba(0,0,0,0.55) 100%);
      transition:background .5s, opacity .5s;
    `;
    root.appendChild(this.el);
    this.mood = 'normal';
    this.flashEl = document.createElement('div');
    this.flashEl.style.cssText = `
      position:fixed;inset:0;pointer-events:none;z-index:13;
      background:#fff;opacity:0;transition:opacity .12s;
    `;
    root.appendChild(this.flashEl);
    this._flashT = 0;
  }

  setMood(mood) {
    this.mood = mood;
    const styles = {
      normal: {
        bg: 'radial-gradient(ellipse at center, transparent 55%, rgba(0,0,0,0.55) 100%)',
        opacity: 0.35,
        blend: 'soft-light',
      },
      danger: {
        bg: 'radial-gradient(ellipse at center, transparent 40%, rgba(120,0,0,0.7) 100%)',
        opacity: 0.55,
        blend: 'multiply',
      },
      lowhp: {
        bg: 'radial-gradient(ellipse at center, transparent 35%, rgba(140,0,10,0.85) 100%)',
        opacity: 0.7,
        blend: 'multiply',
      },
      powerup: {
        bg: 'radial-gradient(ellipse at center, transparent 60%, rgba(40,80,255,0.4) 100%)',
        opacity: 0.5,
        blend: 'screen',
      },
      slowmo: {
        bg: 'linear-gradient(180deg, rgba(60,0,80,0.3), rgba(0,20,60,0.35))',
        opacity: 0.55,
        blend: 'color',
      },
      nuke: {
        bg: 'radial-gradient(circle at center, rgba(255,255,180,0.9), rgba(255,160,40,0.5) 50%, transparent 80%)',
        opacity: 0.9,
        blend: 'screen',
      },
      death: {
        bg: 'radial-gradient(ellipse at center, transparent 20%, rgba(80,0,0,0.95) 100%)',
        opacity: 0.9,
        blend: 'multiply',
      },
      menu: {
        bg: 'radial-gradient(ellipse at center, transparent 70%, rgba(0,0,0,0.4) 100%)',
        opacity: 0.3,
        blend: 'soft-light',
      },
    };
    const s = styles[mood] || styles.normal;
    this.el.style.background = s.bg;
    this.el.style.opacity = String(s.opacity);
    this.el.style.mixBlendMode = s.blend;
  }

  flash(color = '#ffffff', strength = 0.6, duration = 0.15) {
    this.flashEl.style.background = color;
    this.flashEl.style.opacity = String(strength);
    this._flashT = duration;
    // force reflow then fade via timeout
    clearTimeout(this._flashTO);
    this._flashTO = setTimeout(() => {
      this.flashEl.style.transition = `opacity ${duration}s`;
      this.flashEl.style.opacity = '0';
      setTimeout(() => { this.flashEl.style.transition = 'opacity .05s'; }, duration * 1000);
    }, 30);
  }

  update(dt, player) {
    if (!player) return;
    const frac = player.hp / player.maxHp;
    // auto danger mood when low HP (unless overridden by events)
    if (this.mood === 'normal' || this.mood === 'danger' || this.mood === 'lowhp') {
      if (frac < 0.25) this.setMood('lowhp');
      else if (frac < 0.5) this.setMood('danger');
      else if (this.mood !== 'normal') this.setMood('normal');
    }
  }
}

// ------------------------------------------------------------
// Camera effects: FOV punch, tilt, motion feel
// ------------------------------------------------------------
export class CameraFX {
  constructor(camera) {
    this.camera = camera;
    this.baseFov = 75;
    this.fovPunch = 0;
    this.fovPunchDecay = 6;
    this.tilt = 0;
    this.tiltTarget = 0;
    this.rollNoise = 0;
    this.speedFov = 0;
    this.zoomMul = 1;
    this._baseRotZ = 0;
  }

  punch(amount = 2) {
    this.fovPunch = Math.min(12, this.fovPunch + amount);
  }

  setTilt(v) {
    this.tiltTarget = v;
  }

  // call each frame AFTER player sets camera.rotation
  update(dt, player, weaponAdsZoom = 1, adsT = 0) {
    // fov punch decay
    if (this.fovPunch > 0) {
      this.fovPunch = Math.max(0, this.fovPunch - this.fovPunchDecay * dt);
    }

    // speed-based FOV kick
    const hSpeed = player ? Math.hypot(player.vel.x, player.vel.z) : 0;
    const sprintBonus = player && player.sprinting ? 6 : 0;
    const slideBonus = player && player.sliding ? 8 : 0;
    const targetSpeedFov = (sprintBonus + slideBonus) * Math.min(1, hSpeed / 8);
    this.speedFov += (targetSpeedFov - this.speedFov) * Math.min(1, 8 * dt);

    // ADS zoom handled by main loop setting camera.fov; we add punch on top
    const targetFov = this.baseFov
      + this.speedFov
      + this.fovPunch;
    // main loop also lerps toward ads fov — we apply punch additively after
    // (main sets camera.fov; we add residual punch)
    // handled externally: getPunch()

    // tilt smoothing (slide lean)
    this.tilt += (this.tiltTarget - this.tilt) * Math.min(1, 6 * dt);
    if (player && player.sliding) {
      // lean into slide direction
      const turn = (player.vel.x * Math.cos(player.yaw) - player.vel.z * Math.sin(player.yaw));
      this.tiltTarget = THREE.MathUtils.clamp(-turn * 0.03, -0.12, 0.12);
    } else {
      this.tiltTarget = 0;
    }

    // apply roll
    if (this.camera.rotation) {
      this.camera.rotation.z += this.tilt;
    }
  }

  getFovAdditive() {
    return this.speedFov + this.fovPunch;
  }
}

// ------------------------------------------------------------
// Damage direction indicators (arc arrows on screen edge)
// ------------------------------------------------------------
export class DamageDirections {
  constructor(root, max = 6) {
    this.root = root;
    this.items = [];
    this.max = max;
    for (let i = 0; i < max; i++) {
      const el = document.createElement('div');
      el.style.cssText = `
        position:absolute;left:50%;top:50%;width:0;height:0;
        pointer-events:none;opacity:0;z-index:17;
      `;
      const arrow = document.createElement('div');
      arrow.style.cssText = `
        position:absolute;left:-12px;top:-70px;width:24px;height:28px;
        background:radial-gradient(ellipse at bottom, rgba(255,40,40,0.9), transparent 70%);
        clip-path:polygon(50% 0%, 0% 100%, 100% 100%);
      `;
      el.appendChild(arrow);
      root.appendChild(el);
      this.items.push({ el, life: 0, angle: 0 });
    }
    this.cursor = 0;
  }

  // angle in radians relative to player facing (0 = front)
  hit(angle, severity = 1) {
    const it = this.items[this.cursor];
    this.cursor = (this.cursor + 1) % this.max;
    it.life = 0.9 * Math.min(1.5, severity);
    it.angle = angle;
    it.el.style.opacity = '1';
    it.el.style.transform = `rotate(${angle}rad)`;
  }

  update(dt) {
    for (const it of this.items) {
      if (it.life <= 0) continue;
      it.life -= dt;
      const t = Math.max(0, it.life / 0.9);
      it.el.style.opacity = String(t * 0.9);
      if (it.life <= 0) it.el.style.opacity = '0';
    }
  }

  clear() {
    for (const it of this.items) {
      it.life = 0;
      it.el.style.opacity = '0';
    }
  }
}

// ------------------------------------------------------------
// Muzzle flash light (world-space, short-lived)
// ------------------------------------------------------------
export class MuzzleFlashLight {
  constructor(scene) {
    this.light = new THREE.PointLight(0xffcc66, 0, 8, 2);
    this.light.visible = false;
    scene.add(this.light);
    this.t = 0;
    this.duration = 0.05;
  }

  fire(worldPos, intensity = 3) {
    this.light.position.copy(worldPos);
    this.light.intensity = intensity;
    this.light.visible = true;
    this.t = this.duration;
  }

  update(dt) {
    if (this.t > 0) {
      this.t -= dt;
      this.light.intensity = Math.max(0, this.light.intensity * (this.t / this.duration));
      if (this.t <= 0) this.light.visible = false;
    }
  }
}

// ------------------------------------------------------------
// Bullet impact sparks light (pooled)
// ------------------------------------------------------------
export class ImpactLights {
  constructor(scene, max = 6) {
    this.pool = [];
    for (let i = 0; i < max; i++) {
      const l = new THREE.PointLight(0xffaa44, 0, 4, 2);
      l.visible = false;
      scene.add(l);
      this.pool.push({ light: l, t: 0, dur: 0.08 });
    }
    this.cursor = 0;
  }

  flash(pos, color = 0xffaa44) {
    const p = this.pool[this.cursor];
    this.cursor = (this.cursor + 1) % this.pool.length;
    p.light.position.copy(pos);
    p.light.color.setHex(color);
    p.light.intensity = 2;
    p.light.visible = true;
    p.t = p.dur;
  }

  update(dt) {
    for (const p of this.pool) {
      if (p.t > 0) {
        p.t -= dt;
        p.light.intensity = Math.max(0, 2 * (p.t / p.dur));
        if (p.t <= 0) p.light.visible = false;
      }
    }
  }
}

// ------------------------------------------------------------
// Performance monitor (rolling stats)
// ------------------------------------------------------------
export class PerfMonitor {
  constructor() {
    this.frames = 0;
    this.time = 0;
    this.fps = 60;
    this.frameMs = 16.6;
    this.minFps = 60;
    this.maxFps = 60;
    this.drawCalls = 0;
    this.triangles = 0;
    this.history = [];
    this.sampleTimer = 0;
  }

  update(dt, renderer) {
    this.frames++;
    this.time += dt;
    this.sampleTimer += dt;
    if (this.time >= 0.5) {
      this.fps = Math.round(this.frames / this.time);
      this.frameMs = Math.round((this.time / this.frames) * 1000 * 10) / 10;
      this.minFps = Math.min(this.minFps, this.fps);
      this.maxFps = Math.max(this.maxFps, this.fps);
      this.frames = 0;
      this.time = 0;
    }
    if (this.sampleTimer >= 2) {
      this.sampleTimer = 0;
      if (renderer && renderer.info) {
        this.drawCalls = renderer.info.render.calls;
        this.triangles = renderer.info.render.triangles;
      }
      this.history.push({ t: performance.now(), fps: this.fps, dc: this.drawCalls, tris: this.triangles });
      if (this.history.length > 120) this.history.shift();
    }
  }

  resetStats() {
    this.minFps = this.fps;
    this.maxFps = this.fps;
    this.history = [];
  }

  report() {
    return {
      fps: this.fps,
      frameMs: this.frameMs,
      min: this.minFps,
      max: this.maxFps,
      drawCalls: this.drawCalls,
      triangles: this.triangles,
      samples: this.history.length,
    };
  }
}

// ------------------------------------------------------------
// Resolution scale helper — canvas CSS vs buffer
// ------------------------------------------------------------
export function applyResolution(renderer, camera, scale) {
  const w = window.innerWidth;
  const h = window.innerHeight;
  const pr = Math.min(window.devicePixelRatio || 1, 2) * scale;
  renderer.setPixelRatio(pr);
  renderer.setSize(w, h, false);
  renderer.domElement.style.width = w + 'px';
  renderer.domElement.style.height = h + 'px';
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  return pr;
}

// ------------------------------------------------------------
// FOV helper: convert horizontal feel to vertical three.js fov
// ------------------------------------------------------------
export function effectiveFov(baseFov, adsZoom, adsT, punch = 0) {
  const adsFov = baseFov / Math.max(1, adsZoom);
  const mixed = baseFov + (adsFov - baseFov) * adsT;
  return mixed + punch;
}

// ------------------------------------------------------------
// Low-HP heartbeat CSS pulse
// ------------------------------------------------------------
export class Heartbeat {
  constructor(root) {
    this.el = document.createElement('div');
    this.el.style.cssText = `
      position:fixed;inset:0;pointer-events:none;z-index:11;
      box-shadow:inset 0 0 80px rgba(255,0,20,0.0);
      transition:box-shadow .2s;
    `;
    root.appendChild(this.el);
    this.phase = 0;
    this.intensity = 0;
  }

  update(dt, hpFrac) {
    const target = hpFrac < 0.35 ? (0.35 - hpFrac) / 0.35 : 0;
    this.intensity += (target - this.intensity) * Math.min(1, 4 * dt);
    if (this.intensity < 0.02) {
      this.el.style.boxShadow = 'inset 0 0 80px rgba(255,0,20,0)';
      return;
    }
    this.phase += dt * (2 + this.intensity * 4);
    const pulse = (Math.sin(this.phase * Math.PI * 2) * 0.5 + 0.5);
    const a = this.intensity * (0.25 + pulse * 0.45);
    this.el.style.boxShadow = `inset 0 0 ${60 + pulse * 40}px rgba(255,0,20,${a.toFixed(3)})`;
  }
}

// ------------------------------------------------------------
// Screen-space vignette that reacts to speed (rush feel)
// ------------------------------------------------------------
export class SpeedVignette {
  constructor(root) {
    this.el = document.createElement('div');
    this.el.style.cssText = `
      position:fixed;inset:0;pointer-events:none;z-index:11;opacity:0;
      background:radial-gradient(ellipse at center, transparent 50%, rgba(20,30,50,0.7) 100%);
      transition:opacity .2s;
    `;
    root.appendChild(this.el);
    this.amount = 0;
  }

  update(dt, speedFrac) {
    const target = Math.max(0, speedFrac - 0.5) * 1.4;
    this.amount += (target - this.amount) * Math.min(1, 5 * dt);
    this.el.style.opacity = String(Math.min(0.85, this.amount));
  }
}
