import { normalize, smoothNormals } from '../babylon/production/bake';
import type { Surface } from '../babylon/geometry/meshGrowth';

const [WIDTH, HEIGHT] = [152, 120];

/** a small picture of a surface as seen in the 3D view, drawn as dots so it takes no time */
export const thumbnail = (surface: Surface): string => {
  const { positions: p, indices } = surface;
  const normals = normalize(smoothNormals(p, indices));
  const count = p.length / 3;
  const [cos, sin] = [Math.cos(0.7), Math.sin(0.7)];
  const [up, down] = [Math.cos(0.38), Math.sin(0.38)];

  const xs = new Float32Array(count);
  const ys = new Float32Array(count);
  const depths = new Float32Array(count);
  let [left, right, bottom, top] = [Infinity, -Infinity, Infinity, -Infinity];
  for (let i = 0; i < count; i++) {
    const [x, y, z] = [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]];
    const back = x * sin + y * cos;
    xs[i] = x * cos - y * sin;
    ys[i] = z * up + back * down;
    depths[i] = back * up - z * down;
    left = Math.min(left, xs[i]);
    right = Math.max(right, xs[i]);
    bottom = Math.min(bottom, ys[i]);
    top = Math.max(top, ys[i]);
  }

  const scale = Math.min((WIDTH - 12) / (right - left), (HEIGHT - 12) / (top - bottom));
  // large enough to leave no holes in between
  const size = Math.max(2, Math.ceil(Math.sqrt((WIDTH * HEIGHT * 8) / count)));
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [WIDTH, HEIGHT];
  const context = canvas.getContext('2d');
  const image = context.createImageData(WIDTH, HEIGHT);
  const nearest = new Float32Array(WIDTH * HEIGHT).fill(Infinity);

  for (let i = 0; i < count; i++) {
    const [nx, ny, nz] = [normals[i * 3], normals[i * 3 + 1], normals[i * 3 + 2]];
    const light = Math.min(1, Math.max(0.2, 0.45 + 0.3 * nz - 0.3 * nx - 0.15 * ny));
    const column = Math.round(WIDTH / 2 + (xs[i] - (left + right) / 2) * scale - size / 2);
    const row = Math.round(HEIGHT / 2 - (ys[i] - (bottom + top) / 2) * scale - size / 2);
    for (let y = Math.max(0, row); y < Math.min(HEIGHT, row + size); y++)
      for (let x = Math.max(0, column); x < Math.min(WIDTH, column + size); x++) {
        const at = y * WIDTH + x;
        if (depths[i] >= nearest[at]) continue;
        nearest[at] = depths[i];
        image.data.set([234 * light, 217 * light, 195 * light, 255], at * 4);
      }
  }
  context.putImageData(image, 0, 0);
  return canvas.toDataURL();
};
