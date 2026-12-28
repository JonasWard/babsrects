import type { MaterialId } from '../materials';

/**
 * The displacement of the shaders (`distanceFunction3d` in shaders.ts) in plain code, for everything
 * that needs the moved points outside of the graphics card. Keep both the same.
 */
type Pattern = (x: number, y: number, z: number, time: number) => number;

const { sin, cos, floor, abs } = Math;

const schwarzD = (x: number, y: number, z: number, scale: number) => {
  const [sx, sy, sz] = [sin(x * scale), sin(y * scale), sin(z * scale)];
  const [cx, cy, cz] = [cos(x * scale), cos(y * scale), cos(z * scale)];
  return (sx * sy * sz + sx * cy * cz + cx * sy * cz + cx * cy * sz) * 0.3333;
};

const gyroid = (x: number, y: number, z: number, scale: number) =>
  sin(x * scale) * cos(x * scale) + sin(y * scale) * cos(y * scale) + sin(z * scale) * cos(z * scale);

const mod289 = (x: number) => x - floor(x / 289) * 289;
const permute = (x: number) => {
  const m = mod289(x);
  return mod289((m * 34 + 1) * m);
};
const fract = (x: number) => x - floor(x);
const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const step = (edge: number, x: number) => (x < edge ? 0 : 1);

/** classic Perlin noise by Stefan Gustavson, one corner of the cell at a time */
const perlin = (x: number, y: number, z: number) => {
  const [ix, iy, iz] = [floor(x), floor(y), floor(z)];
  const [fx, fy, fz] = [x - ix, y - iy, z - iz];

  const corner = (dx: number, dy: number, dz: number) => {
    const hash = permute(permute(permute(mod289(ix + dx)) + mod289(iy + dy)) + mod289(iz + dz));
    let gx = hash / 7 + 0.0001;
    let gy = fract(floor(gx) / 7 + 0.0001) - 0.5;
    gx = fract(gx);
    const gz = 0.5 - abs(gx) - abs(gy);
    const outside = step(gz, 0.001);
    gx -= outside * (step(0, gx) - 0.5);
    gy -= outside * (step(0, gy) - 0.5);
    const norm = 1.79284291400159 - 0.85373472095314 * (gx * gx + gy * gy + gz * gz);
    return norm * (gx * (fx - dx) + gy * (fy - dy) + gz * (fz - dz));
  };

  const [u, v, w] = [fade(fx), fade(fy), fade(fz)];
  const edge = (dx: number, dy: number) => mix(corner(dx, dy, 0), corner(dx, dy, 1), w);
  return 2.2 * mix(mix(edge(0, 0), edge(0, 1), v), mix(edge(1, 0), edge(1, 1), v), u);
};

export const PATTERNS: Partial<Record<MaterialId, Pattern>> = {
  b: (x, y, z, time) => {
    const t = 1 + 0.5 * sin(time * 0.5);
    return (schwarzD(x, y, z, 0.1 * t) * 25) / t;
  },
  c: (x, y, z, time) => {
    const t = 0.75 + 0.25 * sin(time);
    const scale = 0.01 * t;
    return (perlin(x * scale, y * scale, z * scale) * 100) / t;
  },
  d: (x, y, z, time) =>
    schwarzD(x, y, z, 0.001 * gyroid(x, y, z, 0.2 * (1.2 + sin(time * 0.2)))) * 100,
};
