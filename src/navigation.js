// ============================================================
// ARENA STRIKE — navigation: grid A*, flow fields, steering
// Used by enemy AI for smarter approach paths around cover.
// ============================================================
import * as THREE from 'three';

// ------------------------------------------------------------
// Spatial grid built from world box colliders
// ------------------------------------------------------------
export class NavGrid {
  constructor(world, cellSize = 2) {
    this.world = world;
    this.cell = cellSize;
    this.origin = new THREE.Vector3(-world.bounds - 4, 0, -world.bounds - 4);
    this.width = Math.ceil((world.bounds + 4) * 2 / cellSize);
    this.height = Math.ceil((world.bounds + 4) * 2 / cellSize);
    this.blocked = new Uint8Array(this.width * this.height);
    this.danger = new Float32Array(this.width * this.height);
    this.cost = new Float32Array(this.width * this.height);
    this.rebuild();
  }

  idx(x, z) {
    return z * this.width + x;
  }

  worldToCell(x, z) {
    const cx = Math.floor((x - this.origin.x) / this.cell);
    const cz = Math.floor((z - this.origin.z) / this.cell);
    return {
      x: Math.max(0, Math.min(this.width - 1, cx)),
      z: Math.max(0, Math.min(this.height - 1, cz)),
    };
  }

  cellToWorld(cx, cz) {
    return new THREE.Vector3(
      this.origin.x + (cx + 0.5) * this.cell,
      0,
      this.origin.z + (cz + 0.5) * this.cell,
    );
  }

  isBlocked(cx, cz) {
    if (cx < 0 || cz < 0 || cx >= this.width || cz >= this.height) return true;
    return this.blocked[this.idx(cx, cz)] === 1;
  }

  isBlockedWorld(x, z) {
    const c = this.worldToCell(x, z);
    return this.isBlocked(c.x, c.z);
  }

  rebuild() {
    this.blocked.fill(0);
    this.cost.fill(1);

    for (const col of this.world.boxColliders) {
      // skip very tall or floor-like
      const h = col.max.y - col.min.y;
      if (h < 0.4) continue;
      const c0 = this.worldToCell(col.min.x, col.min.z);
      const c1 = this.worldToCell(col.max.x, col.max.z);
      for (let z = c0.z; z <= c1.z; z++) {
        for (let x = c0.x; x <= c1.x; x++) {
          this.blocked[this.idx(x, z)] = 1;
        }
      }
    }

    // mark low cover as costly instead of blocked? keep simple: all blocked
    // precompute soft cost near walls (hug penalty)
    for (let z = 0; z < this.height; z++) {
      for (let x = 0; x < this.width; x++) {
        if (this.isBlocked(x, z)) continue;
        let near = 0;
        for (let dz = -1; dz <= 1; dz++) {
          for (let dx = -1; dx <= 1; dx++) {
            if (this.isBlocked(x + dx, z + dz)) near++;
          }
        }
        this.cost[this.idx(x, z)] = 1 + near * 0.35;
      }
    }
  }

  // ----------------------------------------------------------
  // A* pathfind on grid
  // ----------------------------------------------------------
  findPath(fromWorld, toWorld, maxNodes = 900) {
    const start = this.worldToCell(fromWorld.x, fromWorld.z);
    const goal = this.worldToCell(toWorld.x, toWorld.z);

    if (this.isBlocked(goal.x, goal.z)) {
      // find nearest free around goal
      const free = this.nearestFree(goal.x, goal.z, 6);
      if (!free) return null;
      goal.x = free.x;
      goal.z = free.z;
    }
    if (this.isBlocked(start.x, start.z)) {
      const free = this.nearestFree(start.x, start.z, 4);
      if (!free) return null;
      start.x = free.x;
      start.z = free.z;
    }

    const startI = this.idx(start.x, start.z);
    const goalI = this.idx(goal.x, goal.z);

    // binary-heap-lite: simple open list array
    const gScore = new Float32Array(this.width * this.height).fill(Infinity);
    const fScore = new Float32Array(this.width * this.height).fill(Infinity);
    const cameFrom = new Int32Array(this.width * this.height).fill(-1);
    const closed = new Uint8Array(this.width * this.height);

    gScore[startI] = 0;
    fScore[startI] = this.h(start, goal);

    const open = [startI];
    let nodes = 0;

    while (open.length > 0 && nodes < maxNodes) {
      // pick lowest fScore in open (linear — grid is small)
      let bi = 0;
      for (let i = 1; i < open.length; i++) {
        if (fScore[open[i]] < fScore[open[bi]]) bi = i;
      }
      const cur = open.splice(bi, 1)[0];
      if (cur === goalI) {
        return this.reconstruct(cameFrom, cur);
      }
      closed[cur] = 1;
      nodes++;

      const cx = cur % this.width;
      const cz = (cur / this.width) | 0;

      // 8-directional
      for (let dz = -1; dz <= 1; dz++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dz === 0) continue;
          const nx = cx + dx;
          const nz = cz + dz;
          if (this.isBlocked(nx, nz)) continue;
          // prevent corner cutting
          if (dx !== 0 && dz !== 0) {
            if (this.isBlocked(cx + dx, cz) || this.isBlocked(cx, cz + dz)) continue;
          }
          const ni = this.idx(nx, nz);
          if (closed[ni]) continue;
          const step = (dx !== 0 && dz !== 0) ? 1.4142 : 1;
          const tentative = gScore[cur] + step * this.cost[ni];
          if (tentative < gScore[ni]) {
            cameFrom[ni] = cur;
            gScore[ni] = tentative;
            fScore[ni] = tentative + this.h({ x: nx, z: nz }, goal);
            if (!open.includes(ni)) open.push(ni);
          }
        }
      }
    }

    // no full path — return partial toward goal
    let best = startI;
    let bestH = fScore[startI];
    for (let i = 0; i < gScore.length; i++) {
      if (gScore[i] < Infinity && fScore[i] < bestH) {
        bestH = fScore[i];
        best = i;
      }
    }
    if (best !== startI) return this.reconstruct(cameFrom, best);
    return null;
  }

  h(a, b) {
    const dx = Math.abs(a.x - b.x);
    const dz = Math.abs(a.z - b.z);
    return Math.max(dx, dz) + 0.4142 * Math.min(dx, dz);
  }

  reconstruct(cameFrom, endI) {
    const path = [];
    let cur = endI;
    let guard = 0;
    while (cur !== -1 && guard++ < 2000) {
      const x = cur % this.width;
      const z = (cur / this.width) | 0;
      path.push(this.cellToWorld(x, z));
      cur = cameFrom[cur];
    }
    path.reverse();
    return path;
  }

  nearestFree(cx, cz, radius) {
    for (let r = 1; r <= radius; r++) {
      for (let dz = -r; dz <= r; dz++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
          const nx = cx + dx;
          const nz = cz + dz;
          if (!this.isBlocked(nx, nz)) return { x: nx, z: nz };
        }
      }
    }
    return null;
  }

  // ----------------------------------------------------------
  // Danger field: proximity to player & recently fired lines
  // ----------------------------------------------------------
  addDanger(x, z, radius, strength = 1) {
    const c = this.worldToCell(x, z);
    const rc = Math.ceil(radius / this.cell);
    for (let dz = -rc; dz <= rc; dz++) {
      for (let dx = -rc; dx <= rc; dx++) {
        const nx = c.x + dx;
        const nz = c.z + dz;
        if (nx < 0 || nz < 0 || nx >= this.width || nz >= this.height) continue;
        const d = Math.hypot(dx, dz) * this.cell;
        if (d > radius) continue;
        const i = this.idx(nx, nz);
        this.danger[i] = Math.min(3, this.danger[i] + strength * (1 - d / radius));
      }
    }
  }

  decayDanger(dt) {
    for (let i = 0; i < this.danger.length; i++) {
      if (this.danger[i] > 0) this.danger[i] = Math.max(0, this.danger[i] - dt * 0.8);
    }
  }

  dangerAt(x, z) {
    const c = this.worldToCell(x, z);
    return this.danger[this.idx(c.x, c.z)];
  }

  // sample passable direction with lowest danger (flank hint)
  flankHint(fromWorld, targetWorld) {
    const from = this.worldToCell(fromWorld.x, fromWorld.z);
    const to = this.worldToCell(targetWorld.x, targetWorld.z);
    const baseAng = Math.atan2(to.z - from.z, to.x - from.x);
    let best = null;
    let bestScore = Infinity;
    for (let a = -1.2; a <= 1.2; a += 0.3) {
      const ang = baseAng + a;
      const dist = 8;
      const tx = fromWorld.x + Math.cos(ang) * dist;
      const tz = fromWorld.z + Math.sin(ang) * dist;
      if (this.isBlockedWorld(tx, tz)) continue;
      const d = this.dangerAt(tx, tz);
      // prefer angles that still close distance to target
      const remain = Math.hypot(tx - targetWorld.x, tz - targetWorld.z);
      const score = d * 2 + remain * 0.1 + Math.abs(a) * 0.5;
      if (score < bestScore) {
        bestScore = score;
        best = new THREE.Vector3(tx, 0, tz);
      }
    }
    return best;
  }

  // line of sight on grid (Bresenham)
  hasLineOfSight(fromWorld, toWorld) {
    const a = this.worldToCell(fromWorld.x, fromWorld.z);
    const b = this.worldToCell(toWorld.x, toWorld.z);
    let x0 = a.x, z0 = a.z;
    const x1 = b.x, z1 = b.z;
    const dx = Math.abs(x1 - x0);
    const dz = Math.abs(z1 - z0);
    const sx = x0 < x1 ? 1 : -1;
    const sz = z0 < z1 ? 1 : -1;
    let err = dx - dz;
    let guard = 0;
    while (guard++ < 500) {
      if (this.isBlocked(x0, z0)) return false;
      if (x0 === x1 && z0 === z1) break;
      const e2 = 2 * err;
      if (e2 > -dz) { err -= dz; x0 += sx; }
      if (e2 < dx) { err += dx; z0 += sz; }
    }
    return true;
  }
}

// ------------------------------------------------------------
// Flow field: precomputed direction toward a goal region
// Useful for swarms converging on the player
// ------------------------------------------------------------
export class FlowField {
  constructor(nav) {
    this.nav = nav;
    this.dirX = new Float32Array(nav.width * nav.height);
    this.dirZ = new Float32Array(nav.width * nav.height);
    this.integration = new Float32Array(nav.width * nav.height);
    this.goal = null;
    this.dirty = true;
  }

  setGoal(worldPos) {
    this.goal = worldPos.clone();
    this.dirty = true;
  }

  // Dijkstra integration from goal cells, then derive directions
  compute() {
    if (!this.goal) return;
    const nav = this.nav;
    const goalCell = nav.worldToCell(this.goal.x, this.goal.z);
    const dist = new Float32Array(nav.width * nav.height).fill(Infinity);
    const N = nav.width * nav.height;

    // multi-source: goal cell + neighbors if blocked
    const sources = [];
    const gi = nav.idx(goalCell.x, goalCell.z);
    if (!nav.isBlocked(goalCell.x, goalCell.z)) {
      sources.push(gi);
      dist[gi] = 0;
    } else {
      for (let r = 1; r <= 4; r++) {
        const free = nav.nearestFree(goalCell.x, goalCell.z, r);
        if (free) {
          const fi = nav.idx(free.x, free.z);
          sources.push(fi);
          dist[fi] = 0;
          break;
        }
      }
    }
    if (!sources.length) return;

    // simple bucket queue via array (grid ≤ ~4k cells)
    const queue = [...sources];
    while (queue.length) {
      // extract min (linear scan OK for this size)
      let mi = 0;
      for (let i = 1; i < queue.length; i++) {
        if (dist[queue[i]] < dist[queue[mi]]) mi = i;
      }
      const cur = queue.splice(mi, 1)[0];
      const cx = cur % nav.width;
      const cz = (cur / nav.width) | 0;

      for (let dz = -1; dz <= 1; dz++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dz === 0) continue;
          const nx = cx + dx;
          const nz = cz + dz;
          if (nav.isBlocked(nx, nz)) continue;
          if (dx !== 0 && dz !== 0) {
            if (nav.isBlocked(cx + dx, cz) || nav.isBlocked(cx, cz + dz)) continue;
          }
          const ni = nav.idx(nx, nz);
          const step = (dx !== 0 && dz !== 0) ? 1.4142 : 1;
          const nd = dist[cur] + step * nav.cost[ni];
          if (nd < dist[ni]) {
            dist[ni] = nd;
            queue.push(ni);
          }
        }
      }
    }

    this.integration.set(dist);

    // derive direction = downhill gradient
    for (let z = 0; z < nav.height; z++) {
      for (let x = 0; x < nav.width; x++) {
        const i = nav.idx(x, z);
        if (nav.blocked[i] || !isFinite(dist[i])) {
          this.dirX[i] = 0;
          this.dirZ[i] = 0;
          continue;
        }
        // pick neighbor with smallest dist
        let bx = 0, bz = 0, best = dist[i];
        for (let dz = -1; dz <= 1; dz++) {
          for (let dx = -1; dx <= 1; dx++) {
            if (dx === 0 && dz === 0) continue;
            const nx = x + dx;
            const nz = z + dz;
            if (nav.isBlocked(nx, nz)) continue;
            const nd = dist[nav.idx(nx, nz)];
            if (nd < best) {
              best = nd;
              bx = dx;
              bz = dz;
            }
          }
        }
        const len = Math.hypot(bx, bz) || 1;
        this.dirX[i] = bx / len;
        this.dirZ[i] = bz / len;
      }
    }
    this.dirty = false;
  }

  sample(worldPos) {
    if (this.dirty) this.compute();
    const c = this.nav.worldToCell(worldPos.x, worldPos.z);
    const i = this.nav.idx(c.x, c.z);
    return new THREE.Vector3(this.dirX[i], 0, this.dirZ[i]);
  }

  // cost-to-goal (for staggered arrivals)
  costAt(worldPos) {
    if (this.dirty) this.compute();
    const c = this.nav.worldToCell(worldPos.x, worldPos.z);
    return this.integration[this.nav.idx(c.x, c.z)];
  }
}

// ------------------------------------------------------------
// Steering behaviours for individual enemies
// ------------------------------------------------------------
export class Steering {
  constructor(nav) {
    this.nav = nav;
    this.path = null;
    this.pathIdx = 0;
    this.repathTimer = 0;
    this.repathInterval = 0.6 + Math.random() * 0.5;
    this.arriveRadius = 1.2;
    this.velocity = new THREE.Vector3();
    this.maxSpeed = 5;
    this.slowRadius = 3;
  }

  /**
   * Compute steering force.
   * pos: current world pos, target: desired world pos
   * returns THREE.Vector3 velocity to apply
   */
  seek(pos, target, dt, opts = {}) {
    this.maxSpeed = opts.speed || 5;
    this.repathTimer -= dt;

    const direct = target.clone().sub(pos);
    direct.y = 0;
    const dist = direct.length();

    // repath if needed
    const needPath = opts.usePath !== false && dist > this.arriveRadius * 2;
    if (needPath && (this.repathTimer <= 0 || !this.path || this.pathIdx >= this.path.length)) {
      this.repathTimer = this.repathInterval;
      const p = this.nav.findPath(pos, target);
      if (p && p.length > 1) {
        this.path = p;
        this.pathIdx = 0;
      } else {
        this.path = null;
      }
    }

    let desiredDir;
    if (this.path && this.pathIdx < this.path.length) {
      // follow path
      let waypoint = this.path[this.pathIdx];
      while (waypoint && pos.distanceTo(waypoint) < this.arriveRadius && this.pathIdx < this.path.length - 1) {
        this.pathIdx++;
        waypoint = this.path[this.pathIdx];
      }
      if (waypoint) {
        desiredDir = waypoint.clone().sub(pos);
        desiredDir.y = 0;
        if (desiredDir.lengthSq() > 0.0001) desiredDir.normalize();
      }
    }

    if (!desiredDir) {
      desiredDir = direct.clone().normalize();
    }

    // arrival slow-down
    let speed = this.maxSpeed;
    if (dist < this.slowRadius) {
      speed = this.maxSpeed * Math.max(0.35, dist / this.slowRadius);
    }

    const desiredVel = desiredDir.multiplyScalar(speed);

    // avoidance: sample danger and blocked ahead
    if (opts.avoid !== false) {
      const ahead = pos.clone().addScaledVector(desiredDir, this.nav.cell * 1.2);
      if (this.nav.isBlockedWorld(ahead.x, ahead.z)) {
        // rotate desired 90°
        const rot = new THREE.Vector3(-desiredDir.z, 0, desiredDir.x);
        const alt1 = pos.clone().addScaledVector(rot, this.nav.cell * 1.2);
        const alt2 = pos.clone().addScaledVector(rot.clone().negate(), this.nav.cell * 1.2);
        if (!this.nav.isBlockedWorld(alt1.x, alt1.z)) desiredDir.copy(rot);
        else if (!this.nav.isBlockedWorld(alt2.x, alt2.z)) desiredDir.copy(rot).negate();
        desiredVel.copy(desiredDir.multiplyScalar(speed * 0.8));
      }

      // danger avoid
      const danger = this.nav.dangerAt(pos.x, pos.z);
      if (danger > 0.6) {
        const away = pos.clone().sub(opts.dangerSource || target).normalize();
        desiredVel.addScaledVector(away, danger * 2.5);
      }

      // separation from other enemies
      if (opts.neighbors) {
        for (const n of opts.neighbors) {
          const d = pos.clone().sub(n);
          d.y = 0;
          const dl = d.length();
          if (dl > 0.001 && dl < 1.6) {
            desiredVel.addScaledVector(d.normalize(), (1.6 - dl) * 3.5);
          }
        }
      }
    }

    // smooth acceleration
    const accel = opts.accel || 10;
    this.velocity.lerp(desiredVel, Math.min(1, accel * dt));
    return this.velocity.clone();
  }

  // wander for idle/patrol
  wander(pos, dt, seed = 0) {
    const t = performance.now() * 0.001 + seed;
    const ang = t * 0.7 + Math.sin(t * 1.3) * 0.8;
    const dir = new THREE.Vector3(Math.cos(ang), 0, Math.sin(ang));
    this.velocity.lerp(dir.multiplyScalar(this.maxSpeed * 0.4), Math.min(1, 6 * dt));
    return this.velocity.clone();
  }

  // strafe around target at keep distance
  strafe(pos, target, dt, dirSign = 1, keepDist = 12) {
    const toT = target.clone().sub(pos);
    toT.y = 0;
    const dist = toT.length();
    const radial = toT.clone().normalize();
    const tangent = new THREE.Vector3(-radial.z, 0, radial.x).multiplyScalar(dirSign);

    // radial correction
    const radialErr = dist - keepDist;
    const radialVel = radial.clone().multiplyScalar(radialErr * 0.5);

    const desired = tangent.multiplyScalar(this.maxSpeed * 0.7).add(radialVel);
    this.velocity.lerp(desired, Math.min(1, 8 * dt));
    return this.velocity.clone();
  }

  flee(pos, threat, dt, panic = 1) {
    const away = pos.clone().sub(threat);
    away.y = 0;
    if (away.lengthSq() < 0.01) away.set(1, 0, 0);
    away.normalize().multiplyScalar(this.maxSpeed * panic);
    this.velocity.lerp(away, Math.min(1, 12 * dt));
    return this.velocity.clone();
  }

  reset() {
    this.path = null;
    this.pathIdx = 0;
    this.repathTimer = 0;
    this.velocity.set(0, 0, 0);
  }
}

// ------------------------------------------------------------
// Cover points: derived from colliders — spots enemies can hug
// ------------------------------------------------------------
export function extractCoverPoints(world, maxPoints = 64) {
  const points = [];
  for (const col of world.boxColliders) {
    const h = col.max.y - col.min.y;
    if (h < 1.0 || h > 4) continue; // waist-high or full cover
    const w = col.max.x - col.min.x;
    const d = col.max.z - col.min.z;
    if (w > 12 || d > 12) continue; // walls too big
    // corners around the box
    const pad = 0.9;
    const corners = [
      [col.min.x - pad, col.min.z - pad],
      [col.max.x + pad, col.min.z - pad],
      [col.min.x - pad, col.max.z + pad],
      [col.max.x + pad, col.max.z + pad],
      [(col.min.x + col.max.x) / 2, col.min.z - pad],
      [(col.min.x + col.max.x) / 2, col.max.z + pad],
      [col.min.x - pad, (col.min.z + col.max.z) / 2],
      [col.max.x + pad, (col.min.z + col.max.z) / 2],
    ];
    for (const [x, z] of corners) {
      if (Math.abs(x) > world.bounds || Math.abs(z) > world.bounds) continue;
      points.push(new THREE.Vector3(x, 0, z));
      if (points.length >= maxPoints) return points;
    }
  }
  return points;
}

// pick best cover relative to a threat
export function pickCover(candidates, fromPos, threatPos, minDist = 4, maxDist = 18) {
  let best = null;
  let bestScore = Infinity;
  for (const c of candidates) {
    const dFrom = c.distanceTo(fromPos);
    const dThreat = c.distanceTo(threatPos);
    if (dFrom > maxDist || dThreat < minDist) continue;
    // want cover that is between-ish: closer to us than threat, but not too close to threat
    const score = dFrom * 0.5 + Math.max(0, minDist - dThreat) * 3 + Math.abs(dThreat - 8) * 0.3;
    if (score < bestScore) {
      bestScore = score;
      best = c;
    }
  }
  return best;
}

// ------------------------------------------------------------
// Path smoothing: string-pulling using LOS
// ------------------------------------------------------------
export function smoothPath(path, nav, iterations = 2) {
  if (!path || path.length < 3) return path;
  let out = path.slice();
  for (let it = 0; it < iterations; it++) {
    const result = [out[0]];
    let i = 0;
    while (i < out.length - 1) {
      let j = out.length - 1;
      // find farthest visible from i
      for (; j > i + 1; j--) {
        if (nav.hasLineOfSight(out[i], out[j])) break;
      }
      result.push(out[j]);
      i = j;
    }
    if (result.length >= out.length) break;
    out = result;
  }
  return out;
}

// ------------------------------------------------------------
// Manager: one nav grid + N flow fields for dynamic goals
// ------------------------------------------------------------
export class NavigationManager {
  constructor(world) {
    this.world = world;
    this.grid = new NavGrid(world, 2);
    this.playerFlow = new FlowField(this.grid);
    this.covers = extractCoverPoints(world);
    this.enabled = true;
    this.rebuildCooldown = 0;
  }

  rebuild() {
    this.grid.rebuild();
    this.covers = extractCoverPoints(this.world);
    this.playerFlow.dirty = true;
  }

  update(dt, playerPos) {
    this.rebuildCooldown -= dt;
    this.grid.decayDanger(dt);
    if (this.playerFlow.goal && this.playerFlow.goal.distanceTo(playerPos) > 3) {
      this.playerFlow.setGoal(playerPos);
    } else if (!this.playerFlow.goal) {
      this.playerFlow.setGoal(playerPos);
    }
  }

  // convenience for one enemy
  steerEnemy(enemy, targetPos, dt, neighbors = []) {
    if (!this.enabled) {
      const d = targetPos.clone().sub(enemy.pos);
      d.y = 0;
      return d.normalize().multiplyScalar(enemy.speed);
    }
    if (!enemy._steer) {
      enemy._steer = new Steering(this.grid);
      enemy._steer.maxSpeed = enemy.speed;
    }
    return enemy._steer.seek(enemy.pos, targetPos, dt, {
      speed: enemy.speed,
      neighbors,
      dangerSource: null,
    });
  }

  findPath(from, to) {
    const p = this.grid.findPath(from, to);
    return p ? smoothPath(p, this.grid) : null;
  }

  los(a, b) {
    return this.grid.hasLineOfSight(a, b);
  }

  markDanger(pos, radius, strength) {
    this.grid.addDanger(pos.x, pos.z, radius, strength);
  }

  bestCover(from, threat) {
    return pickCover(this.covers, from, threat);
  }
}
