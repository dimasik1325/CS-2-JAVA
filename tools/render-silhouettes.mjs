// Программный рендер силуэтов (вид сбоку и сверху) объектов THREE в PNG — для проверки моделей без GPU.
import zlib from 'node:zlib';
import fs from 'node:fs';
import * as THREE from 'three';

function crc32(buf) {
  let c,
    crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}
export function writePng(file, w, h, rgb) {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 3 + 1)] = 0;
    rgb.copy(raw, y * (w * 3 + 1) + 1, y * w * 3, (y + 1) * w * 3);
  }
  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(td));
    return Buffer.concat([len, td, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  fs.writeFileSync(
    file,
    Buffer.concat([
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
      chunk('IHDR', ihdr),
      chunk('IDAT', zlib.deflateSync(raw)),
      chunk('IEND', Buffer.alloc(0)),
    ]),
  );
}

// view: 'side' (горизонталь = -Z вперёд вправо, вертикаль = Y), 'top' (горизонталь = Z, вертикаль = X)
export function renderTiles(objs, file, { tile = 260, cols = 4, label = [] } = {}) {
  const rows = Math.ceil(objs.length / cols);
  const W = tile * cols,
    H = tile * rows * 2;
  const img = Buffer.alloc(W * H * 3, 24);
  const zb = new Float32Array(W * H).fill(-1e9);
  const _a = new THREE.Vector3(),
    _b = new THREE.Vector3(),
    _c = new THREE.Vector3(),
    _n = new THREE.Vector3(),
    _e1 = new THREE.Vector3(),
    _e2 = new THREE.Vector3();
  objs.forEach((obj, i) => {
    obj.updateMatrixWorld(true);
    const tris = [];
    obj.traverse((o) => {
      if (!o.isMesh || !o.visible) return;
      const pa = o.geometry.attributes.position,
        ix = o.geometry.index,
        cnt = ix ? ix.count : pa.count;
      for (let t = 0; t + 2 < cnt; t += 3) {
        const g = (k) =>
          o.getVertexPosition(ix ? ix.getX(k) : k, new THREE.Vector3()).applyMatrix4(o.matrixWorld);
        tris.push([g(t), g(t + 1), g(t + 2)]);
      }
    });
    const bb = new THREE.Box3();
    for (const t of tris) for (const p of t) bb.expandByPoint(p);
    const sz = bb.getSize(new THREE.Vector3());
    for (const view of ['side', 'top']) {
      const ox = (i % cols) * tile,
        oy = Math.floor(i / cols) * tile * 2 + (view === 'top' ? tile : 0);
      const span = Math.max(sz.z, view === 'side' ? sz.y : sz.x) * 1.08 || 1;
      const sc = (tile - 10) / span;
      const P = (p) =>
        view === 'side'
          ? [
              ox + tile / 2 + -(p.z - (bb.min.z + bb.max.z) / 2) * sc,
              oy + tile / 2 - (p.y - (bb.min.y + bb.max.y) / 2) * sc,
              p.x,
            ]
          : [
              ox + tile / 2 + -(p.z - (bb.min.z + bb.max.z) / 2) * sc,
              oy + tile / 2 + (p.x - (bb.min.x + bb.max.x) / 2) * sc,
              p.y,
            ];
      for (const [a, b, c] of tris) {
        _e1.subVectors(b, a);
        _e2.subVectors(c, a);
        _n.crossVectors(_e1, _e2).normalize();
        const facing = Math.abs(view === 'side' ? _n.x : _n.y);
        const shade = Math.round(70 + 170 * facing);
        const A = P(a),
          B = P(b),
          C = P(c);
        const minX = Math.max(ox, Math.floor(Math.min(A[0], B[0], C[0]))),
          maxX = Math.min(ox + tile - 1, Math.ceil(Math.max(A[0], B[0], C[0])));
        const minY = Math.max(oy, Math.floor(Math.min(A[1], B[1], C[1]))),
          maxY = Math.min(oy + tile - 1, Math.ceil(Math.max(A[1], B[1], C[1])));
        const d = (B[0] - A[0]) * (C[1] - A[1]) - (C[0] - A[0]) * (B[1] - A[1]);
        if (Math.abs(d) < 1e-9) continue;
        for (let y = minY; y <= maxY; y++)
          for (let x = minX; x <= maxX; x++) {
            const px = x + 0.5,
              py = y + 0.5;
            const w1 = ((B[0] - px) * (C[1] - py) - (C[0] - px) * (B[1] - py)) / d;
            const w2 = ((C[0] - px) * (A[1] - py) - (A[0] - px) * (C[1] - py)) / d;
            const w3 = 1 - w1 - w2;
            if (w1 < 0 || w2 < 0 || w3 < 0) continue;
            const z = w1 * A[2] + w2 * B[2] + w3 * C[2];
            const k = y * W + x;
            if (z < zb[k]) continue;
            zb[k] = z;
            img[k * 3] = shade;
            img[k * 3 + 1] = shade;
            img[k * 3 + 2] = Math.min(255, shade + 15);
          }
      }
      // рамка + маркер «перед» (справа)
      for (let x = ox; x < ox + tile; x++) {
        const k1 = oy * W + x;
        img[k1 * 3] = 90;
        img[k1 * 3 + 1] = 40;
        img[k1 * 3 + 2] = 40;
      }
      for (let y = oy + tile / 2 - 6; y < oy + tile / 2 + 6; y++) {
        const k = y * W + ox + tile - 3;
        img[k * 3] = 255;
        img[k * 3 + 1] = 60;
        img[k * 3 + 2] = 60;
      }
    }
  });
  writePng(file, W, H, img);
}

// Перспективный рендер (камера THREE) нескольких кадров в одну PNG-ленту: кадры [{objs, color}] → тайлы W×H.
// Затенение по нормали к камере; overlay: прямоугольники HUD [x0,y0,x1,y1] в долях кадра.
export function renderPerspective(frames, camera, file, { W = 480, H = 270, cols = 3, overlay = [] } = {}) {
  const rows = Math.ceil(frames.length / cols);
  const IW = W * cols,
    IH = H * rows;
  const img = Buffer.alloc(IW * IH * 3, 30);
  const zb = new Float32Array(IW * IH);
  const _n = new THREE.Vector3(),
    _e1 = new THREE.Vector3(),
    _e2 = new THREE.Vector3(),
    v = new THREE.Vector3();
  camera.updateMatrixWorld(true);
  camera.updateProjectionMatrix();
  frames.forEach((fr, i) => {
    const ox = (i % cols) * W,
      oy = Math.floor(i / cols) * H;
    for (let k = 0; k < W * H; k++) zb[(oy + Math.floor(k / W)) * IW + ox + (k % W)] = 1e9;
    for (const [x0, y0, x1, y1] of overlay)
      for (let y = Math.floor(y0 * H); y < y1 * H; y++)
        for (let x = Math.floor(x0 * W); x < x1 * W; x++) {
          const k = (oy + y) * IW + ox + x;
          img[k * 3] = 60;
          img[k * 3 + 1] = 30;
          img[k * 3 + 2] = 30;
        }
    for (const { obj, color = [200, 200, 210] } of fr) {
      obj.updateMatrixWorld(true);
      obj.traverse((o) => {
        if (!o.isMesh || !o.visible) return;
        let vis = true;
        for (let p = o; p; p = p.parent)
          if (!p.visible) {
            vis = false;
            break;
          }
        if (!vis) return;
        if (o.isSkinnedMesh) o.skeleton.update();
        const pa = o.geometry.attributes.position,
          ix = o.geometry.index,
          cnt = ix ? ix.count : pa.count;
        const P = new Array(pa.count),
          Wp = new Array(pa.count);
        for (let k = 0; k < pa.count; k++) {
          o.getVertexPosition(k, v).applyMatrix4(o.matrixWorld);
          Wp[k] = v.clone();
          const c = v.clone().applyMatrix4(camera.matrixWorldInverse);
          const pr = c.clone().applyMatrix4(camera.projectionMatrix);
          P[k] = [ox + (pr.x * 0.5 + 0.5) * W, oy + (0.5 - pr.y * 0.5) * H, -c.z];
        }
        for (let t = 0; t + 2 < cnt; t += 3) {
          const ia = ix ? ix.getX(t) : t,
            ib = ix ? ix.getX(t + 1) : t + 1,
            ic = ix ? ix.getX(t + 2) : t + 2;
          const A = P[ia],
            B = P[ib],
            C = P[ic];
          if (A[2] < 0.01 || B[2] < 0.01 || C[2] < 0.01) continue;
          _e1.subVectors(Wp[ib], Wp[ia]);
          _e2.subVectors(Wp[ic], Wp[ia]);
          _n.crossVectors(_e1, _e2).normalize();
          const toCam = camera.position.clone().sub(Wp[ia]).normalize();
          const sh = 0.35 + 0.65 * Math.abs(_n.dot(toCam));
          const minX = Math.max(ox, Math.floor(Math.min(A[0], B[0], C[0]))),
            maxX = Math.min(ox + W - 1, Math.ceil(Math.max(A[0], B[0], C[0])));
          const minY = Math.max(oy, Math.floor(Math.min(A[1], B[1], C[1]))),
            maxY = Math.min(oy + H - 1, Math.ceil(Math.max(A[1], B[1], C[1])));
          const d = (B[0] - A[0]) * (C[1] - A[1]) - (C[0] - A[0]) * (B[1] - A[1]);
          if (Math.abs(d) < 1e-9) continue;
          for (let y = minY; y <= maxY; y++)
            for (let x = minX; x <= maxX; x++) {
              const px = x + 0.5,
                py = y + 0.5;
              const w1 = ((B[0] - px) * (C[1] - py) - (C[0] - px) * (B[1] - py)) / d;
              const w2 = ((C[0] - px) * (A[1] - py) - (A[0] - px) * (C[1] - py)) / d;
              const w3 = 1 - w1 - w2;
              if (w1 < 0 || w2 < 0 || w3 < 0) continue;
              const z = w1 * A[2] + w2 * B[2] + w3 * C[2];
              const k = y * IW + x;
              if (z > zb[k]) continue;
              zb[k] = z;
              img[k * 3] = color[0] * sh;
              img[k * 3 + 1] = color[1] * sh;
              img[k * 3 + 2] = color[2] * sh;
            }
        }
      });
    }
    for (let x = ox; x < ox + W; x++) {
      const k = oy * IW + x;
      img[k * 3] = 120;
    }
    for (let y = oy; y < oy + H; y++) {
      const k = y * IW + ox;
      img[k * 3] = 120;
    }
  });
  writePng(file, IW, IH, img);
}
