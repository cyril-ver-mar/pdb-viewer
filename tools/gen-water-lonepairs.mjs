#!/usr/bin/env node
/**
 * Неподелённые sp³-пары воды для рис. 1.12 → JSON для 3Dmol.addCustom.
 *
 * Геометрия: плоскость H–O–H = xz (y = 0), водороды в полупространстве z > 0,
 * две LP направлены в полупространство z < 0 (над/под плоскостью по ±y).
 * У каждой гибридной орбитали оба лепестка: крупный («+») и малый («−»).
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_DIR = path.join(__dirname, '../structures/_book/files/ch1/1m12');
const RES = 52;
const SCALE = 1.7; // Å
const ROH = 0.957;
const SQ3 = Math.sqrt(3);
const PHI = Math.acos(-1 / 3); // 109.471°
const HALF = PHI / 2;
const SH = Math.sin(HALF), CH = Math.cos(HALF);

// Связи в плоскости xz (y=0); LP в плоскости yz, противоположно H.
const BOND_DIRS = [
  [SH, 0, CH],
  [-SH, 0, CH]
];
const LONE_DIRS = [
  [0, SH, -CH],
  [0, -SH, -CH]
];

const COL_POS = '#2fbf71';
const COL_NEG = '#3d7fe0';

function hybA(sFrac) {
  const a = Math.sqrt(sFrac), b = Math.sqrt(1 - sFrac), n = a + b * SQ3;
  return (x, y, z) => (a + b * SQ3 * x) / n;
}
const Afn = hybA(1 / 4);
// чуть уже капля → меньше «вылезает» в плоскость HOH
const nPow = 3.4;

function field(x, y, z) {
  const r = Math.sqrt(x * x + y * y + z * z);
  if (r < 1e-9) return 0;
  const A = Afn(x / r, y / r, z / r);
  return (A < 0 ? -1 : 1) * Math.pow(Math.abs(A), nPow) / r;
}

function fibDirs(n) {
  const d = [], ga = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < n; i++) {
    const y = 1 - 2 * (i + 0.5) / n, r = Math.sqrt(1 - y * y), t = ga * i;
    d.push([Math.cos(t) * r, y, Math.sin(t) * r]);
  }
  return d;
}

function orbitalBounds() {
  const dirs = fibDirs(1200);
  const RM = 48, steps = 400;
  let maxP = 0, maxN = 0, rmaxP = 0, rmaxN = 0;
  for (const u of dirs) {
    for (let s = 1; s <= steps; s++) {
      const r = RM * s / steps;
      const v = field(u[0] * r, u[1] * r, u[2] * r);
      if (v > maxP) maxP = v;
      if (-v > maxN) maxN = -v;
    }
  }
  // iso по каждой фазе отдельно: иначе малый лепесток гибрида никогда не пересекает порог крупного
  const isoP = 0.16 * maxP;
  const isoN = 0.20 * Math.max(maxN, 1e-9);
  for (const u of dirs) {
    for (let s = steps; s >= 1; s--) {
      const r = RM * s / steps;
      const v = field(u[0] * r, u[1] * r, u[2] * r);
      if (v > isoP) { if (r > rmaxP) rmaxP = r; break; }
    }
    for (let s = steps; s >= 1; s--) {
      const r = RM * s / steps;
      const v = field(u[0] * r, u[1] * r, u[2] * r);
      if (-v > isoN) { if (r > rmaxN) rmaxN = r; break; }
    }
  }
  const rmax = Math.max(rmaxP, rmaxN) * 1.12;
  return { isoP, isoN, rmax, norm: 1 / Math.max(rmaxP, 1e-9), maxP, maxN, rmaxP, rmaxN };
}

const CO = [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]];
const TETS = [[0, 5, 1, 6], [0, 1, 2, 6], [0, 2, 3, 6], [0, 3, 7, 6], [0, 7, 4, 6], [0, 4, 5, 6]];

function sampleField(fn, c, L, N) {
  const vals = new Float32Array(N * N * N), h = 2 * L / (N - 1);
  let p = 0;
  for (let k = 0; k < N; k++) {
    const z = c[2] - L + k * h;
    for (let j = 0; j < N; j++) {
      const y = c[1] - L + j * h;
      for (let i = 0; i < N; i++) {
        const x = c[0] - L + i * h;
        vals[p++] = fn(x, y, z);
      }
    }
  }
  return { vals, N, c, L, h };
}

function marchTets(F, iso, sign) {
  const { vals, N, c, L, h } = F, NN = N * N, NNN = NN * N;
  const pos = [], idx = [], map = new Map();
  const gp = (g, out) => {
    const i = g % N, j = ((g / N) | 0) % N, k = (g / NN) | 0;
    out[0] = c[0] - L + i * h; out[1] = c[1] - L + j * h; out[2] = c[2] - L + k * h;
    return out;
  };
  const A = [0, 0, 0], B = [0, 0, 0], cg = new Int32Array(8), cv = new Float64Array(8);
  function vert(a, b) {
    const key = a < b ? a * NNN + b : b * NNN + a;
    let id = map.get(key); if (id !== undefined) return id;
    const va = sign * vals[a], vb = sign * vals[b], t = (iso - va) / (vb - va || 1e-12);
    gp(a, A); gp(b, B);
    pos.push(A[0] + t * (B[0] - A[0]), A[1] + t * (B[1] - A[1]), A[2] + t * (B[2] - A[2]));
    id = pos.length / 3 - 1; map.set(key, id); return id;
  }
  function addTri(i0, i1, i2, dx, dy, dz) {
    const ax = pos[i0 * 3], ay = pos[i0 * 3 + 1], az = pos[i0 * 3 + 2];
    const ux = pos[i1 * 3] - ax, uy = pos[i1 * 3 + 1] - ay, uz = pos[i1 * 3 + 2] - az;
    const vx = pos[i2 * 3] - ax, vy = pos[i2 * 3 + 1] - ay, vz = pos[i2 * 3 + 2] - az;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    if (nx * nx + ny * ny + nz * nz < 1e-24 * h * h * h * h) return;
    if (nx * dx + ny * dy + nz * dz >= 0) idx.push(i0, i1, i2); else idx.push(i0, i2, i1);
  }
  const ins = [0, 0, 0, 0], outs = [0, 0, 0, 0];
  for (let k = 0; k < N - 1; k++) for (let j = 0; j < N - 1; j++) for (let i = 0; i < N - 1; i++) {
    const base = i + j * N + k * NN; let anyIn = false, anyOut = false;
    for (let q = 0; q < 8; q++) {
      const g = base + CO[q][0] + CO[q][1] * N + CO[q][2] * NN;
      cg[q] = g; const v = sign * vals[g]; cv[q] = v;
      if (v > iso) anyIn = true; else anyOut = true;
    }
    if (!anyIn || !anyOut) continue;
    for (const tt of TETS) {
      let ni = 0, no = 0;
      for (const q of tt) { if (cv[q] > iso) ins[ni++] = q; else outs[no++] = q; }
      if (ni === 0 || no === 0) continue;
      let dx = 0, dy = 0, dz = 0;
      for (let m = 0; m < no; m++) { const o = CO[outs[m]]; dx += o[0] / no; dy += o[1] / no; dz += o[2] / no; }
      for (let m = 0; m < ni; m++) { const o = CO[ins[m]]; dx -= o[0] / ni; dy -= o[1] / ni; dz -= o[2] / ni; }
      if (ni === 1) {
        const a = cg[ins[0]];
        addTri(vert(a, cg[outs[0]]), vert(a, cg[outs[1]]), vert(a, cg[outs[2]]), dx, dy, dz);
      } else if (ni === 3) {
        const a = cg[outs[0]];
        addTri(vert(cg[ins[0]], a), vert(cg[ins[1]], a), vert(cg[ins[2]], a), dx, dy, dz);
      } else {
        const a = cg[ins[0]], b = cg[ins[1]], cc = cg[outs[0]], d = cg[outs[1]];
        const v1 = vert(a, cc), v2 = vert(a, d), v3 = vert(b, d), v4 = vert(b, cc);
        addTri(v1, v2, v3, dx, dy, dz); addTri(v1, v3, v4, dx, dy, dz);
      }
    }
  }
  return { positions: new Float32Array(pos), index: new Uint32Array(idx) };
}

function quatFromTo(ax, ay, az, bx, by, bz) {
  let la = Math.hypot(ax, ay, az) || 1, lb = Math.hypot(bx, by, bz) || 1;
  ax /= la; ay /= la; az /= la; bx /= lb; by /= lb; bz /= lb;
  const dx = ay * bz - az * by, dy = az * bx - ax * bz, dz = ax * by - ay * bx;
  const d = ax * bx + ay * by + az * bz;
  if (d < -0.999999) {
    let ox = Math.abs(ax) < 0.9 ? 1 : 0, oy = ox ? 0 : 1, oz = 0;
    let cx = ay * oz - az * oy, cy = az * ox - ax * oz, cz = ax * oy - ay * ox;
    const cl = Math.hypot(cx, cy, cz) || 1; cx /= cl; cy /= cl; cz /= cl;
    return [0, cx, cy, cz];
  }
  const s = Math.sqrt((1 + d) * 2); const inv = 1 / s;
  return [s * 0.5, dx * inv, dy * inv, dz * inv];
}
function applyQuat(q, x, y, z) {
  const [w, qx, qy, qz] = q;
  const ix = w * x + qy * z - qz * y;
  const iy = w * y + qz * x - qx * z;
  const iz = w * z + qx * y - qy * x;
  const iw = -qx * x - qy * y - qz * z;
  return [
    ix * w + iw * -qx + iy * -qz - iz * -qy,
    iy * w + iw * -qy + iz * -qx - ix * -qz,
    iz * w + iw * -qz + ix * -qy - iy * -qx
  ];
}

function phaseMesh(dir, info, sign, color, opacity) {
  const iso = sign > 0 ? info.isoP : info.isoN;
  // запас по объёму выборки, чтобы не срезать кончик
  const F = sampleField(field, [0, 0, 0], info.rmax * 1.28, RES);
  const part = marchTets(F, iso, sign);
  const q = quatFromTo(1, 0, 0, dir[0], dir[1], dir[2]);
  const pos = [];
  for (let i = 0; i < part.positions.length; i += 3) {
    const [x, y, z] = applyQuat(q,
      part.positions[i] * info.norm * SCALE,
      part.positions[i + 1] * info.norm * SCALE,
      part.positions[i + 2] * info.norm * SCALE);
    pos.push(+x.toFixed(3), +y.toFixed(3), +z.toFixed(3));
  }
  return {
    dir: dir.map(v => +v.toFixed(6)),
    phase: sign > 0 ? '+' : '-',
    color,
    opacity,
    pos,
    idx: Array.from(part.index)
  };
}

function writePdb(atoms) {
  const lines = ['TITLE     Water H2O for fig 1.12 lone-pair orbitals'];
  atoms.forEach((a, i) => {
    const serial = String(i + 1).padStart(5, ' ');
    const name = (a.name.length === 4 ? a.name : (' ' + a.name)).padEnd(4, ' ').slice(0, 4);
    const xyz = [a.x, a.y, a.z].map(v => v.toFixed(3).padStart(8, ' ')).join('');
    const elem = a.elem.padStart(2, ' ');
    lines.push('HETATM' + serial + ' ' + name + ' UNL A   1    ' + xyz + '  1.00  0.00          ' + elem);
  });
  lines.push('CONECT    1    2    3');
  lines.push('END');
  return lines.join('\n') + '\n';
}

fs.mkdirSync(OUT_DIR, { recursive: true });
const info = orbitalBounds();
const lobes = [];
for (const dir of LONE_DIRS) {
  lobes.push(phaseMesh(dir, info, +1, COL_POS, 0.58));
  lobes.push(phaseMesh(dir, info, -1, COL_NEG, 0.55));
}
const orb = {
  app: 'pdb-viewer-orbitals',
  version: 2,
  note: 'Две неподелённые sp³-пары O в H₂O: оба лепестка; HOH в плоскости xz, LP в z<0',
  geometry: {
    plane: 'xz',
    hohAngleDeg: +(PHI * 180 / Math.PI).toFixed(3),
    bondDirs: BOND_DIRS,
    loneDirs: LONE_DIRS
  },
  lobes
};
fs.writeFileSync(path.join(OUT_DIR, '1-12-1.orb.json'), JSON.stringify(orb));
const atoms = [
  { name: 'O', elem: 'O', x: 0, y: 0, z: 0 },
  { name: 'H1', elem: 'H', x: BOND_DIRS[0][0] * ROH, y: BOND_DIRS[0][1] * ROH, z: BOND_DIRS[0][2] * ROH },
  { name: 'H2', elem: 'H', x: BOND_DIRS[1][0] * ROH, y: BOND_DIRS[1][1] * ROH, z: BOND_DIRS[1][2] * ROH }
];
fs.writeFileSync(path.join(OUT_DIR, '1-12-1.pdb'), writePdb(atoms));
const hoh = Math.acos(
  BOND_DIRS[0][0] * BOND_DIRS[1][0] + BOND_DIRS[0][1] * BOND_DIRS[1][1] + BOND_DIRS[0][2] * BOND_DIRS[1][2]
) * 180 / Math.PI;
console.log('wrote', OUT_DIR, 'HOH°', hoh.toFixed(2), 'lobes', lobes.map(l => ({
  phase: l.phase, v: l.pos.length / 3, f: l.idx.length / 3, dir: l.dir
})));
console.log('size', fs.statSync(path.join(OUT_DIR, '1-12-1.orb.json')).size);
