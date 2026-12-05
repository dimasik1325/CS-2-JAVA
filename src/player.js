// ============================================================
// ARENA STRIKE — player controller
// Features: #11 sprint, #12 stamina, #13 crouch, #14 slide,
//           #15 double jump, #16 dash, #52 regen, #53 armor,
//           #68 sensitivity, #69 invert Y, #85 aim assist
// ============================================================
import * as THREE from 'three';
import { DEFAULT_SETTINGS } from './config.js';
import { footstep, play } from './audio.js';

export class Player {
  constructor(camera, world) {
    this.camera = camera;
    this.world = world;

    // --- transform ---
    this.pos = new THREE.Vector3(0, 1.6, 0); // eye height base
    this.vel = new THREE.Vector3();
    this.yaw = 0;
    this.pitch = 0;
    this.eyeHeight = 1.6;
    this.crouchEye = 0.95;
    this.radius = 0.42;

    // --- health / armor (Features #52, #53) ---
    this.maxHp = 100;
    this.hp = 100;
    this.maxArmor = 100;
    this.armor = 0;
    this.alive = true;
    this.invulnTimer = 0;
    this.lastDamageTime = -99;
    this.regenDelay = 5.0;
    this.regenRate = 8; // hp/s after delay
    this.regenEnabled = true;

    // --- stamina (Feature #12) ---
    this.stamina = 100;
    this.maxStamina = 100;
    this.staminaDrain = 22; // per sec sprinting
    this.staminaRegen = 18;
    this.staminaDelay = 0.8;
    this.lastStaminaUse = -99;

    // --- movement state ---
    this.sprinting = false;   // Feature #11
    this.crouching = false;   // Feature #13
    this.sliding = false;     // Feature #14
    this.slideTimer = 0;
    this.slideDir = new THREE.Vector3();
    this.onGround = true;
    this.jumpsLeft = 2;       // Feature #15: double jump
    this.jumpCount = 0;
    this.dashTimer = 0;       // Feature #16
    this.dashCooldown = 0;
    this.dashDir = new THREE.Vector3();
    this.baseSpeed = 6.2;
    this.sprintMul = 1.55;
    this.crouchMul = 0.5;
    this.adsMul = 0.55;
    this.adsing = false;
    this.sensitivity = DEFAULT_SETTINGS.sensitivity;
    this.invertY = DEFAULT_SETTINGS.invertY;
    this.fov = DEFAULT_SETTINGS.fov;
    this.aimAssist = DEFAULT_SETTINGS.aimAssist;
    this.autoSprint = false;

    // --- bob & sway ---
    this.bobPhase = 0;
    this.bobAmp = 0;
    this.landDip = 0;
    this.stepAccum = 0;

    // --- flags ---
    this.noclip = false;
    this.godMode = false;
    this.sprintingUnlocked = true;
    this.perks = new Set();
    this.powerups = new Map(); // id -> remaining seconds

    // --- stats for session ---
    this.stats = {
      damageDealt: 0,
      damageTaken: 0,
      distance: 0,
      jumps: 0,
      slides: 0,
      dashes: 0,
      headshots: 0,
    };

    this._tmp = new THREE.Vector3();
    this._fwd = new THREE.Vector3();
    this._right = new THREE.Vector3();
  }

  // ---------- settings (Features #68/#69) ----------
  applySettings(s) {
    this.sensitivity = s.sensitivity;
    this.invertY = s.invertY;
    this.fov = s.fov;
    this.aimAssist = s.aimAssist;
    this.autoSprint = s.autoSprint;
  }

  // ---------- perks ----------
  hasPerk(id) { return this.perks.has(id); }

  addPerk(id) {
    this.perks.add(id);
    // apply stat mods
    switch (id) {
      case 'juggernaut':
        this.maxHp += 50;
        this.hp = Math.min(this.maxHp, this.hp + 50);
        break;
      case 'marathon':
        this.baseSpeed *= 1.3;
        break;
      case 'ironhide':
        this.damageTakenMul = 0.8;
        break;
      case 'regeneration':
        this.regenRate *= 2;
        this.regenDelay = 3;
        break;
      case 'adroitness':
        this.adsMul = 0.44;
        break;
      case 'lifeline':
        this.healBonus = 1.5;
        break;
      default:
        break;
    }
    if (!this.damageTakenMul) this.damageTakenMul = 1;
    if (!this.healBonus) this.healBonus = 1;
  }

  // ---------- powerups (Features #54..#58) ----------
  grantPowerup(id, duration) {
    this.powerups.set(id, duration);
  }

  hasPowerup(id) { return (this.powerups.get(id) || 0) > 0; }

  _tickPowerups(dt) {
    for (const [id, t] of this.powerups) {
      const nt = t - dt;
      if (nt <= 0) this.powerups.delete(id);
      else this.powerups.set(id, nt);
    }
  }

  // ---------- input ----------
  handleLook(dx, dy) {
    const sens = 0.0022 * this.sensitivity;
    this.yaw -= dx * sens;
    const ySign = this.invertY ? 1 : -1;
    this.pitch += dy * sens * ySign;
    const lim = Math.PI / 2 - 0.05;
    this.pitch = Math.max(-lim, Math.min(lim, this.pitch));
    // wrap yaw
    if (this.yaw > Math.PI) this.yaw -= Math.PI * 2;
    if (this.yaw < -Math.PI) this.yaw += Math.PI * 2;
  }

  getForward(out = this._fwd) {
    out.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    // yaw=0 looks toward -Z convention in three.js camera — adjust:
    out.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    return out;
  }

  getRight(out = this._right) {
    const f = this.getForward(this._fwd);
    out.set(-f.z, 0, f.x);
    return out;
  }

  getLookDir(out = new THREE.Vector3()) {
    out.set(
      -Math.sin(this.yaw) * Math.cos(this.pitch),
      Math.sin(this.pitch),
      -Math.cos(this.yaw) * Math.cos(this.pitch),
    );
    return out;
  }

  // ---------- movement update ----------
  update(dt, input) {
    if (!this.alive) return;
    this._tickPowerups(dt);

    const powerSpeed = this.hasPowerup('speed') ? 1.45 : 1;
    const powerInfinite = this.hasPowerup('infinite');

    // --- crouch (Feature #13) ---
    this.crouching = !!(input.crouch && this.onGround && !this.sliding);
    const targetEye = this.crouching ? this.crouchEye : this.eyeHeight;

    // --- sprint (Feature #11) ---
    const moving = Math.abs(input.fwd) > 0.1 || Math.abs(input.strafe) > 0.1;
    this.sprinting = !!(
      (input.sprint || this.autoSprint) &&
      moving && this.onGround && !this.adsing && !this.crouching &&
      this.stamina > 1 && !this.sliding
    );

    // --- stamina (Feature #12) ---
    if (this.sprinting) {
      this.stamina -= this.staminaDrain * dt;
      this.lastStaminaUse = this.gameTime || 0;
      if (this.stamina <= 0) {
        this.stamina = 0;
        this.sprinting = false;
      }
    } else if (this.stamina < this.maxStamina) {
      const since = (this.gameTime || 0) - this.lastStaminaUse;
      if (since > this.staminaDelay) {
        this.stamina = Math.min(this.maxStamina, this.stamina + this.staminaRegen * dt);
      }
    }

    // --- desired horizontal velocity ---
    const f = this.getForward(this._fwd);
    const r = this.getRight(this._right);
    const wish = this._tmp.set(0, 0, 0)
      .addScaledVector(f, input.fwd)
      .addScaledVector(r, input.strafe);
    if (wish.lengthSq() > 1) wish.normalize();

    let speed = this.baseSpeed * powerSpeed;
    if (this.sprinting) speed *= this.sprintMul;
    if (this.crouching && !this.sliding) speed *= this.crouchMul;
    if (this.adsing) speed *= this.adsMul;
    if (this.sliding) speed *= 1.8;

    // --- slide (Feature #14) ---
    if (input.slide && this.onGround && this.sprinting && !this.sliding && this.stamina > 15) {
      this.sliding = true;
      this.slideTimer = 0.75;
      this.slideDir.copy(f);
      this.stamina -= 15;
      this.stats.slides++;
      play('dash');
    }
    if (this.sliding) {
      this.slideTimer -= dt;
      const t = Math.max(0, this.slideTimer / 0.75);
      speed = this.baseSpeed * (1.2 + 0.9 * t);
      wish.copy(this.slideDir);
      if (this.slideTimer <= 0 || !this.onGround) {
        this.sliding = false;
      }
    }

    // --- dash (Feature #16) ---
    if (this.dashCooldown > 0) this.dashCooldown -= dt;
    if (input.dash && this.dashCooldown <= 0 && moving) {
      this.dashDir.copy(wish.lengthSq() > 0.01 ? wish : f);
      this.dashTimer = 0.18;
      this.dashCooldown = 1.6;
      this.stats.dashes++;
      play('dash');
    }
    if (this.dashTimer > 0) {
      this.dashTimer -= dt;
      const dashSpeed = 24;
      this.vel.x = this.dashDir.x * dashSpeed;
      this.vel.z = this.dashDir.z * dashSpeed;
      // brief invuln on dash
      this.invulnTimer = Math.max(this.invulnTimer, 0.08);
    } else {
      // accelerate
      const accel = this.onGround ? 14 : 4;
      const targetVx = wish.x * speed;
      const targetVz = wish.z * speed;
      this.vel.x += (targetVx - this.vel.x) * Math.min(1, accel * dt);
      this.vel.z += (targetVz - this.vel.z) * Math.min(1, accel * dt);
      // friction when no input
      if (!moving && this.onGround) {
        const fr = Math.pow(0.001, dt);
        this.vel.x *= fr;
        this.vel.z *= fr;
      }
    }

    // --- jump / double jump (Feature #15) ---
    if (this.onGround) {
      this.jumpsLeft = 2;
      this.jumpCount = 0;
    }
    if (input.jump && !this._jumpHeld) {
      if (this.onGround) {
        this.vel.y = 7.4;
        this.onGround = false;
        this.jumpCount = 1;
        this.jumpsLeft = 1;
        this.stats.jumps++;
        play('dash');
      } else if (this.jumpsLeft > 0) {
        this.vel.y = 6.8;
        this.jumpsLeft--;
        this.jumpCount++;
        this.stats.jumps++;
        play('dash');
        // small forward burst on double jump
        this.vel.x += f.x * 1.5;
        this.vel.z += f.z * 1.5;
      }
    }
    this._jumpHeld = !!input.jump;

    // --- gravity ---
    this.vel.y -= 22 * dt;
    if (this.vel.y < -40) this.vel.y = -40;

    // --- integrate ---
    const prev = this.pos.clone();
    this.pos.x += this.vel.x * dt;
    this.pos.z += this.vel.z * dt;
    this.pos.y += this.vel.y * dt;

    // --- world collision (circle) ---
    const circle = this.pos.clone();
    const hit = this.world.resolveCircle(circle, this.radius);
    if (hit) {
      this.pos.x = circle.x;
      this.pos.z = circle.z;
      // kill velocity into wall
      // (approximate: if position corrected on x, zero x vel)
    }

    // --- floor ---
    const ground = this.world.groundHeight(this.pos.x, this.pos.z);
    if (this.pos.y - this.eyeHeight <= ground) {
      if (!this.onGround && this.vel.y < -6) {
        this.landDip = Math.min(0.25, -this.vel.y * 0.02);
      }
      this.pos.y = ground + this.eyeHeight;
      this.vel.y = 0;
      this.onGround = true;
    } else {
      this.onGround = false;
    }

    // ceiling clamp
    if (this.pos.y > 40) { this.pos.y = 40; this.vel.y = 0; }

    // --- camera eye smoothing ---
    this.eyeSmooth = this.eyeSmooth ?? this.eyeHeight;
    this.eyeSmooth += (targetEye - this.eyeSmooth) * Math.min(1, 14 * dt);
    // slide lowers camera
    const eyeNow = this.sliding ? this.eyeSmooth * 0.6 : this.eyeSmooth;

    // --- head bob ---
    const hSpeed = Math.hypot(this.vel.x, this.vel.z);
    if (this.onGround && hSpeed > 0.5) {
      const rate = this.sprinting ? 11 : 8;
      this.bobPhase += dt * rate;
      this.bobAmp = Math.min(1, hSpeed / 8);
      // footsteps
      this.stepAccum += hSpeed * dt;
      if (this.stepAccum > (this.sprinting ? 2.4 : 2.0)) {
        this.stepAccum = 0;
        footstep();
      }
    } else {
      this.bobAmp *= Math.pow(0.01, dt);
    }
    this.landDip = Math.max(0, this.landDip - dt * 1.2);

    // --- apply to camera ---
    const bobY = Math.sin(this.bobPhase * 2) * 0.035 * this.bobAmp;
    const bobX = Math.cos(this.bobPhase) * 0.025 * this.bobAmp;
    const r2 = this.getRight(this._right);

    this.camera.position.set(
      this.pos.x + r2.x * bobX,
      this.pos.y + bobY - this.landDip,
      this.pos.z + r2.z * bobX,
    );
    this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');

    // --- distance stat ---
    const moved = this.pos.distanceTo(prev);
    this.stats.distance += moved;

    // --- regen (Feature #52) ---
    const sinceDmg = (this.gameTime || 0) - this.lastDamageTime;
    if (this.regenEnabled && this.hp > 0 && sinceDmg > this.regenDelay && this.hp < this.maxHp) {
      this.hp = Math.min(this.maxHp, this.hp + this.regenRate * dt);
    }

    // --- powerup armor decay into hp? no — armor is pool ---
    if (this.invulnTimer > 0) this.invulnTimer -= dt;
  }

  // ---------- damage (Features #53 armor, #56) ----------
  takeDamage(amount) {
    if (!this.alive || this.godMode || this.invulnTimer > 0) return 0;
    if (this.hasPowerup('armor')) amount *= 0.55;

    let remaining = amount;
    // armor absorbs first
    if (this.armor > 0) {
      const absorbed = Math.min(this.armor, remaining * 0.7);
      this.armor -= absorbed;
      remaining -= absorbed;
    }
    // perk reduction
    if (this.damageTakenMul && this.damageTakenMul < 1) {
      remaining *= this.damageTakenMul;
    }
    this.hp -= remaining;
    this.stats.damageTaken += remaining;
    this.lastDamageTime = this.gameTime || 0;
    this.lastHurt = performance.now();

    if (this.hp <= 0) {
      this.hp = 0;
      this.alive = false;
    }
    return remaining;
  }

  heal(amount) {
    if (!this.alive) return;
    const mul = this.healBonus || 1;
    this.hp = Math.min(this.maxHp, this.hp + amount * mul);
  }

  addArmor(amount) {
    this.armor = Math.min(this.maxArmor, this.armor + amount);
  }

  // ---------- ADS (Feature #75) ----------
  getAdsFov(baseFov, weaponAdsZoom) {
    return baseFov / weaponAdsZoom;
  }

  // ---------- aim assist (Feature #85) ----------
  // Called with list of enemy screen positions; returns adjusted yaw/pitch delta
  applyAimAssist(enemies, dt) {
    if (!this.aimAssist || this.aimAssist <= 0) return;
    const strength = this.aimAssist * 2.2 * dt;
    let best = null;
    let bestDist = 0.12; // ~7 degrees
    for (const e of enemies) {
      if (!e.alive) continue;
      const d = e.pos.clone().sub(this.pos);
      const dist = d.length();
      if (dist > 40 || dist < 2) continue;
      // angle between look and target
      const look = this.getLookDir(this._tmp);
      const dir = d.normalize();
      const dot = look.dot(dir);
      if (dot < 0.97) continue; // outside cone
      const ang = Math.acos(Math.min(1, dot));
      if (ang < bestDist) {
        bestDist = ang;
        best = dir;
      }
    }
    if (best) {
      // nudge yaw/pitch toward target
      const look = this.getLookDir(new THREE.Vector3());
      const delta = best.clone().sub(look).multiplyScalar(strength);
      this.yaw += Math.atan2(-delta.x, -delta.z) * 0.5;
      this.pitch += Math.asin(Math.max(-1, Math.min(1, delta.y))) * 0.5;
    }
  }

  reset(spawn) {
    this.pos.copy(spawn);
    this.pos.y = spawn.y + this.eyeHeight;
    this.vel.set(0, 0, 0);
    this.hp = this.maxHp;
    this.armor = 0;
    this.alive = true;
    this.stamina = this.maxStamina;
    this.sliding = false;
    this.dashTimer = 0;
    this.dashCooldown = 0;
    this.jumpsLeft = 2;
    this.invulnTimer = 1.5;
    this.powerups.clear();
    this.yaw = 0;
    this.pitch = 0;
    this.lastDamageTime = -99;
  }

  // for HUD
  getHudState() {
    return {
      hp: this.hp,
      maxHp: this.maxHp,
      armor: this.armor,
      maxArmor: this.maxArmor,
      stamina: this.stamina,
      maxStamina: this.maxStamina,
      sprinting: this.sprinting,
      crouching: this.crouching,
      sliding: this.sliding,
      dashReady: this.dashCooldown <= 0,
      jumps: this.jumpsLeft,
      powerups: [...this.powerups.entries()].map(([id, t]) => ({ id, t })),
      alive: this.alive,
    };
  }
}
