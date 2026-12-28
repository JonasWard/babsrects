import type { MaterialId } from '../materials';
import { PATTERNS } from '../shaders/patterns';

/** plain triangle data, independent of Babylon. In mm and z-up, like everything else in here */
export interface TriangleMesh {
  positions: ArrayLike<number>;
  normals: ArrayLike<number>;
  indices: ArrayLike<number>;
}

export interface SourceMesh extends TriangleMesh {
  /** which way the shader moves every vertex, without it nothing moves */
  directions?: ArrayLike<number>;
}

/** one mesh with the shader pattern in the geometry itself */
export interface BakedMesh {
  positions: Float32Array;
  normals: Float32Array;
  indices: Uint32Array;
  /** single colour as #rrggbb, or the direction of the surface as a colour like the shaders do */
  color: string | 'normals';
  /** middle of the footprint and the lowest point */
  base: [number, number, number];
}

/** normals of the points, longer where more triangles meet */
export const smoothNormals = (p: ArrayLike<number>, indices: ArrayLike<number>) => {
  const n = new Float32Array(p.length);
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = [indices[i] * 3, indices[i + 1] * 3, indices[i + 2] * 3];
    const [ux, uy, uz] = [p[b] - p[a], p[b + 1] - p[a + 1], p[b + 2] - p[a + 2]];
    const [vx, vy, vz] = [p[c] - p[a], p[c + 1] - p[a + 1], p[c + 2] - p[a + 2]];
    const [x, y, z] = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    for (const v of [a, b, c]) {
      n[v] += x;
      n[v + 1] += y;
      n[v + 2] += z;
    }
  }
  return n;
};

export const normalize = (n: Float32Array) => {
  for (let i = 0; i < n.length; i += 3) {
    const length = Math.hypot(n[i], n[i + 1], n[i + 2]);
    if (length > 1e-12) {
      n[i] /= length;
      n[i + 1] /= length;
      n[i + 2] /= length;
    } else n[i + 2] = 1; // a file with normals of length 0 is not valid
  }
  return n;
};

export const bake = (
  meshes: SourceMesh[],
  material: MaterialId,
  plainColor: string,
  time: number
): BakedMesh => {
  const total = (key: 'positions' | 'indices') => meshes.reduce((sum, m) => sum + m[key].length, 0);
  const positions = new Float32Array(total('positions'));
  const normals = new Float32Array(positions.length);
  const indices = new Uint32Array(total('indices'));
  const pattern = PATTERNS[material];

  let v = 0;
  let t = 0;
  meshes.forEach((m) => {
    positions.set(m.positions, v);
    normals.set(m.normals, v);
    for (let i = 0; i < m.indices.length; i++) indices[t + i] = m.indices[i] + v / 3;

    const d = m.directions;
    if (pattern && d)
      for (let i = 0; i < d.length; i += 3) {
        const [x, y, z] = [m.positions[i], m.positions[i + 1], m.positions[i + 2]];
        const distance = pattern(x, y, z, time);
        positions[v + i] = x + d[i] * distance;
        positions[v + i + 1] = y + d[i + 1] * distance;
        positions[v + i + 2] = z + d[i + 2] * distance;
      }
    v += m.positions.length;
    t += m.indices.length;
  });

  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < positions.length; i++) {
    min[i % 3] = Math.min(min[i % 3], positions[i]);
    max[i % 3] = Math.max(max[i % 3], positions[i]);
  }

  return {
    positions,
    normals: normalize(pattern ? smoothNormals(positions, indices) : normals),
    indices,
    color: material === 'plain' ? plainColor : 'normals',
    base: [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, min[2]],
  };
};

/** 0–1 as it is on screen to the linear value that files and renderers calculate with */
export const toLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);

export const hexToLinear = (hex: string) =>
  [1, 3, 5].map((i) => toLinear(parseInt(hex.slice(i, i + 2), 16) / 255));
