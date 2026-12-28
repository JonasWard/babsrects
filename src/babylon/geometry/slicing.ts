import { Vector3 } from '@babylonjs/core/Maths/math.vector.pure';
import type { Piece } from './treeGrowth';

/** loops shorter than this are too small to print, in mm */
const SHORTEST_LOOP = 5;
/** how far a line may be off, which is less than a printer can show, in mm */
const TOLERANCE = 0.05;

/** follows the line from edge to edge until it is back where it started */
const linkLoops = (following: Map<number, number>, points: Map<number, Vector3>): Vector3[][] => {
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

  return linkLoops(following, points);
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

/** leaves out points that are practically on the line between the others (Ramer-Douglas-Peucker) */
const simplify = (path: Vector3[]): Vector3[] => {
  const keep = new Uint8Array(path.length);
  keep[0] = keep[path.length - 1] = 1;
  // both ends of a closed path are the same point, so it has to be split somewhere first
  const middle = path.reduce((b, v, i) => (Vector3.DistanceSquared(v, path[0]) > Vector3.DistanceSquared(path[b], path[0]) ? i : b), 0);
  keep[middle] = 1;
  const parts = [[0, middle], [middle, path.length - 1]];
  while (parts.length > 0) {
    const [start, end] = parts.pop();
    const [a, b] = [path[start], path[end]];
    const [dx, dy] = [b.x - a.x, b.y - a.y];
    const squared = dx * dx + dy * dy || 1;
    let furthest = 0;
    let index = -1;
    for (let i = start + 1; i < end; i++) {
      const [x, y] = [path[i].x - a.x, path[i].y - a.y];
      const t = Math.max(0, Math.min(1, (x * dx + y * dy) / squared));
      const distance = (x - dx * t) ** 2 + (y - dy * t) ** 2;
      if (distance > furthest) [furthest, index] = [distance, i];
    }
    if (furthest < TOLERANCE ** 2) continue;
    keep[index] = 1;
    parts.push([start, index], [index, end]);
  }
  return path.filter((_, i) => keep[i]);
};

/** closed paths, each starting at the point closest to where the one before ended */
const toPaths = (all: Vector3[][], start: Vector3): Vector3[][] => {
  const loops = all.filter((loop) => lengthOf(loop) >= SHORTEST_LOOP);
  const paths: Vector3[][] = [];
  let end = start;
  while (loops.length > 0) {
    const options = loops.map((loop) => nearest(loop, end));
    const best = options.reduce((b, o, i) => (o.distance < options[b].distance ? i : b), 0);
    const [loop] = loops.splice(best, 1);
    const { index } = options[best];
    const path = [...loop.slice(index), ...loop.slice(0, index)];
    path.push(path[0].clone());
    paths.push(simplify(path));
    end = path[0];
  }
  return paths;
};

/** Cuts a closed surface into layers from the bottom up. */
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
    const paths = toPaths(loopsAt(positions, layers[l] ?? [], (l + 0.5) * layerHeight), end);
    end = paths[paths.length - 1]?.[0] ?? end;
    yield paths;
  }
}

const OUTSIDE = 9;
const ROW = 8192;
const MIDDLE = ROW / 2;

/**
 * Where branches cross a height. The distance to the closest branch is measured on a grid, and smoothed a
 * little: that way branches melt together where they meet, without lines inside of each other.
 */
export const branchLoopsAt = (pieces: Piece[], height: number, cell: number): Vector3[][] => {
  const key = (i: number, j: number) => (i + MIDDLE) * ROW + j + MIDDLE;
  const measured = new Map<number, number>();

  pieces.forEach(({ from, to, radius }) => {
    const reach = radius + cell * 4;
    const [dx, dy, dz] = [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
    const squared = dx * dx + dy * dy + dz * dz;
    const range = (axis: number) => [
      Math.floor((Math.min(from[axis], to[axis]) - reach) / cell),
      Math.ceil((Math.max(from[axis], to[axis]) + reach) / cell),
    ];
    const [[left, right], [front, back]] = [range(0), range(1)];
    for (let i = left; i <= right; i++)
      for (let j = front; j <= back; j++) {
        const [x, y, z] = [i * cell - from[0], j * cell - from[1], height - from[2]];
        const t = Math.max(0, Math.min(1, (x * dx + y * dy + z * dz) / squared));
        const distance = Math.sqrt((x - dx * t) ** 2 + (y - dy * t) ** 2 + (z - dz * t) ** 2) - radius;
        const k = key(i, j);
        if (!(measured.get(k) <= distance)) measured.set(k, distance);
      }
  });

  const smoothed = new Map<number, number>();
  measured.forEach((distance, k) => {
    let sum = distance * 4;
    let weight = 4;
    for (const step of [1, -1, ROW, -ROW]) {
      const other = measured.get(k + step);
      if (other === undefined) continue;
      sum += other;
      weight++;
    }
    smoothed.set(k, sum / weight);
  });

  // two triangles per cell of the grid, as those have at most one line through them
  const following = new Map<number, number>();
  const points = new Map<number, Vector3>();
  const at = (k: number) => smoothed.get(k) ?? OUTSIDE;
  const cross = (corners: number[]) => {
    let from: number;
    let to: number;
    corners.forEach((a, n) => {
      const b = corners[(n + 1) % 3];
      const [da, db] = [at(a), at(b)];
      if (da < 0 === db < 0) return;
      const edge = Math.min(a, b) * ROW * ROW + Math.max(a, b);
      if (!points.has(edge)) {
        const t = da / (da - db);
        const [ia, ja, ib, jb] = [Math.floor(a / ROW), a % ROW, Math.floor(b / ROW), b % ROW];
        points.set(edge, new Vector3((ia + (ib - ia) * t - MIDDLE) * cell, (ja + (jb - ja) * t - MIDDLE) * cell, height));
      }
      if (da < 0) from = edge;
      else to = edge;
    });
    if (from !== undefined) following.set(from, to);
  };
  smoothed.forEach((_, k) => {
    cross([k, k + ROW, k + ROW + 1]);
    cross([k, k + ROW + 1, k + 1]);
  });
  return linkLoops(following, points);
};

/** Cuts branches into layers from the bottom up. */
export function* sliceBranches(pieces: Piece[], layerHeight: number): Generator<Vector3[][], void, unknown> {
  if (pieces.length === 0) return;
  const thinnest = pieces.reduce((min, p) => Math.min(min, p.radius), Infinity);
  const cell = Math.min(1.5, Math.max(0.4, thinnest * 0.55));
  const margin = cell * 4;
  const layers: Piece[][] = [];
  pieces.forEach((piece) => {
    const heights = [piece.from[2], piece.to[2]];
    const first = Math.max(0, Math.ceil((Math.min(...heights) - piece.radius - margin) / layerHeight - 0.5));
    const last = (Math.max(...heights) + piece.radius + margin) / layerHeight - 0.5;
    for (let l = first; l <= last; l++) (layers[l] ??= []).push(piece);
  });

  let end = Vector3.Zero();
  for (let l = 0; l < layers.length; l++) {
    const paths = toPaths(branchLoopsAt(layers[l] ?? [], (l + 0.5) * layerHeight, cell), end);
    end = paths[paths.length - 1]?.[0] ?? end;
    yield paths;
  }
}
