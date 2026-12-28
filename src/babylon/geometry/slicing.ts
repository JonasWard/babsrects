import { Vector3 } from '@babylonjs/core/Maths/math.vector.pure';

/** loops shorter than this are too small to print, in mm */
const SHORTEST_LOOP = 5;

/** where the triangles cross a height: closed loops of points, for a closed surface */
export const loopsAt = (positions: ArrayLike<number>, triangles: number[][], height: number): Vector3[][] => {
  /** for every edge that is crossed, the edge where the line leaves the triangle again */
  const following = new Map<number, number>();
  const points = new Map<number, Vector3>();
  const count = positions.length / 3;

  triangles.forEach((triangle) => {
    let from: number;
    let to: number;
    triangle.forEach((a, k) => {
      const b = triangle[(k + 1) % 3];
      const [za, zb] = [positions[a * 3 + 2], positions[b * 3 + 2]];
      // a point exactly at this height counts as above it, so there are always two crossings or none
      if (za < height === zb < height) return;
      const edge = Math.min(a, b) * count + Math.max(a, b);
      if (!points.has(edge)) {
        const t = (height - za) / (zb - za);
        const along = (axis: number) => positions[a * 3 + axis] + (positions[b * 3 + axis] - positions[a * 3 + axis]) * t;
        points.set(edge, new Vector3(along(0), along(1), height));
      }
      if (za < height) from = edge;
      else to = edge;
    });
    if (from !== undefined) following.set(from, to);
  });

  const loops: Vector3[][] = [];
  while (following.size > 0) {
    const [first] = following.keys();
    const loop: Vector3[] = [];
    for (let edge = first; following.has(edge); ) {
      loop.push(points.get(edge));
      const after = following.get(edge);
      following.delete(edge);
      edge = after;
    }
    loops.push(loop);
  }
  return loops;
};

const lengthOf = (loop: Vector3[]) =>
  loop.reduce((sum, v, i) => sum + Vector3.Distance(v, loop[(i + 1) % loop.length]), 0);

const nearest = (loop: Vector3[], to: Vector3) => {
  let index = 0;
  let distance = Infinity;
  loop.forEach((v, i) => {
    const d = (v.x - to.x) ** 2 + (v.y - to.y) ** 2;
    if (d < distance) [index, distance] = [i, d];
  });
  return { index, distance };
};

/**
 * Cuts a closed surface into layers from the bottom up. Every path is a closed loop, and starts at the
 * point closest to where the one before ended.
 */
export function* sliceMesh(
  positions: ArrayLike<number>,
  indices: ArrayLike<number>,
  layerHeight: number
): Generator<Vector3[][], void, unknown> {
  // every layer only has to look at the triangles that reach it
  const layers: number[][][] = [];
  for (let i = 0; i < indices.length; i += 3) {
    const triangle = [indices[i], indices[i + 1], indices[i + 2]];
    const heights = triangle.map((v) => positions[v * 3 + 2] / layerHeight - 0.5);
    for (let l = Math.max(0, Math.ceil(Math.min(...heights))); l <= Math.max(...heights); l++)
      (layers[l] ??= []).push(triangle);
  }

  let end = Vector3.Zero();
  for (let l = 0; l < layers.length; l++) {
    // halfway the layer, which is what it stands for
    const loops = loopsAt(positions, layers[l] ?? [], (l + 0.5) * layerHeight).filter(
      (loop) => lengthOf(loop) >= SHORTEST_LOOP
    );
    const paths: Vector3[][] = [];
    while (loops.length > 0) {
      const options = loops.map((loop) => nearest(loop, end));
      const best = options.reduce((b, o, i) => (o.distance < options[b].distance ? i : b), 0);
      const [loop] = loops.splice(best, 1);
      const { index } = options[best];
      const path = [...loop.slice(index), ...loop.slice(0, index)];
      path.push(path[0].clone());
      paths.push(path);
      end = path[0];
    }
    yield paths;
  }
}
