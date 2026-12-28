import type { TriangleMesh } from './bake';

/** binary STL: an ascii one easily gets to hundreds of megabytes with these shapes */
export const createSTL = ({ positions: p, indices }: TriangleMesh): ArrayBuffer => {
  const count = indices.length / 3;
  const buffer = new ArrayBuffer(84 + count * 50);
  const view = new DataView(buffer);
  'babsrects'.split('').forEach((c, i) => view.setUint8(i, c.charCodeAt(0)));
  view.setUint32(80, count, true);

  let offset = 84;
  const write = (v: number) => {
    view.setFloat32(offset, v, true);
    offset += 4;
  };

  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = [indices[i] * 3, indices[i + 1] * 3, indices[i + 2] * 3];
    const [ux, uy, uz] = [p[b] - p[a], p[b + 1] - p[a + 1], p[b + 2] - p[a + 2]];
    const [vx, vy, vz] = [p[c] - p[a], p[c + 1] - p[a + 1], p[c + 2] - p[a + 2]];
    const normal = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    const length = Math.hypot(...normal) || 1;

    normal.forEach((n) => write(n / length));
    [a, b, c].forEach((v) => {
      write(p[v]);
      write(p[v + 1]);
      write(p[v + 2]);
    });
    offset += 2; // attribute byte count, unused
  }

  return buffer;
};
