export interface Surface {
  /** x, y and z of all the points after each other */
  positions: number[];
  /** three points per triangle, counter clockwise when seen from the outside */
  indices: number[];
}

interface MeshGrowthInput {
  /** radius of the sphere it starts from */
  radius: number;
  /** radius of the sphere it stays in */
  boundary: number;
  /** length the edges try to have */
  edgeLength: number;
  /** chance per edge and per step to be split */
  rate: number;
  repulsion: number;
  stiffness: number;
  random: () => number;
}

/** no new points above this number, it would only get slower */
const MAX_POINTS = 12000;
/** points closer to each other than this number of edges push */
const REACH = 2.2;
const SPRING = 0.25;
/** of an edge, per step: small enough for folds to notice each other before they touch */
const MAX_MOVE = 0.2;
/** the spheres are cut off by the bed a little, so there is something to stand on */
const STANDING = 0.92;

const next = (h: number) => (h % 3 === 2 ? h - 2 : h + 1);
const previous = (h: number) => (h % 3 === 0 ? h + 2 : h - 1);

/** a sphere of triangles that are all about the same size */
const icosphere = (radius: number, edgeLength: number): Surface => {
  const t = (1 + Math.sqrt(5)) / 2;
  let points = [
    [-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t],
    [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1],
  ];
  let faces = [
    [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
    [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1],
  ];
  const onSphere = (p: number[]) => {
    const length = Math.hypot(...p);
    return p.map((v) => (v / length) * radius);
  };
  points = points.map(onSphere);

  for (let edge = radius * 1.05; edge > edgeLength * 1.5; edge /= 2) {
    const middles = new Map<string, number>();
    const middle = (a: number, b: number) => {
      const key = a < b ? `${a}-${b}` : `${b}-${a}`;
      if (!middles.has(key)) {
        middles.set(key, points.length);
        points.push(onSphere(points[a].map((v, i) => v + points[b][i])));
      }
      return middles.get(key);
    };
    faces = faces.flatMap(([a, b, c]) => {
      const [x, y, z] = [middle(a, b), middle(b, c), middle(c, a)];
      return [[a, x, z], [b, y, x], [c, z, y], [x, y, z]];
    });
  }
  return { positions: points.flat(), indices: faces.flat() };
};

/**
 * Differential growth of a closed surface: new points keep appearing, so it gets too large for the room
 * it has and starts to fold. Edges hold their points together, all other points push each other away.
 *
 * Corner `h` of a triangle is also the edge from that corner to the next one, and `twins[h]` is the same
 * edge of the triangle on the other side. The surface stays closed because every change keeps these pairs.
 */
export class MeshGrowth {
  positions: number[];
  indices: number[];
  /** the other half of every edge */
  readonly twins: number[] = [];

  constructor(private input: MeshGrowthInput) {
    const { positions, indices } = icosphere(input.radius, input.edgeLength);
    this.positions = positions.map((v, i) => (i % 3 === 2 ? Math.max(0, v + input.radius * STANDING) : v));
    this.indices = indices;

    const edges = new Map<string, number>();
    indices.forEach((a, h) => edges.set(`${a}-${indices[next(h)]}`, h));
    indices.forEach((a, h) => this.twins.push(edges.get(`${indices[next(h)]}-${a}`)));
  }

  get pointCount() {
    return this.positions.length / 3;
  }

  private pair(h: number, g: number) {
    this.twins[h] = g;
    this.twins[g] = h;
  }

  private distance(a: number, b: number) {
    const p = this.positions;
    const [x, y, z] = [p[a * 3] - p[b * 3], p[a * 3 + 1] - p[b * 3 + 1], p[a * 3 + 2] - p[b * 3 + 2]];
    return Math.sqrt(x * x + y * y + z * z);
  }

  /** a new point halfway, which makes four triangles out of two */
  private split(h: number) {
    const { positions: p, indices: f, twins } = this;
    const g = twins[h];
    const [a, b, c, d] = [f[h], f[g], f[previous(h)], f[previous(g)]];
    const m = this.pointCount;
    for (let k = 0; k < 3; k++) p.push((p[a * 3 + k] + p[b * 3 + k]) / 2);

    const [outerH, outerG] = [twins[next(h)], twins[previous(g)]];
    const n = f.length;
    f.push(m, b, c, b, m, d);
    f[next(h)] = m;
    f[g] = m;
    this.pair(h, g);
    this.pair(n, n + 3);
    this.pair(n + 1, outerH);
    this.pair(n + 2, next(h));
    this.pair(n + 4, previous(g));
    this.pair(n + 5, outerG);
  }

  private connected(h: number, b: number) {
    let e = h;
    do {
      if (this.indices[next(e)] === b) return true;
      e = this.twins[previous(e)];
    } while (e !== h);
    return false;
  }

  private normal(a: number, b: number, c: number): [number, number, number] {
    const p = this.positions;
    const [ax, ay, az] = [p[a * 3], p[a * 3 + 1], p[a * 3 + 2]];
    const [ux, uy, uz] = [p[b * 3] - ax, p[b * 3 + 1] - ay, p[b * 3 + 2] - az];
    const [vx, vy, vz] = [p[c * 3] - ax, p[c * 3 + 1] - ay, p[c * 3 + 2] - az];
    return [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
  }

  /** turns the edge between two triangles when that makes them less stretched */
  private flip(h: number) {
    const { indices: f, twins } = this;
    const g = twins[h];
    const [a, b, c, d] = [f[h], f[g], f[previous(h)], f[previous(g)]];
    const [ab, bc, ca, ad, db] = [
      this.distance(a, b), this.distance(b, c), this.distance(c, a), this.distance(a, d), this.distance(d, b),
    ];
    const angle = (x: number, y: number) => Math.acos(Math.min(1, Math.max(-1, (x * x + y * y - ab * ab) / (2 * x * y))));
    if (angle(bc, ca) + angle(ad, db) <= Math.PI + 0.05 || this.connected(previous(h), d)) return;

    // not across a fold, that would cut through it
    const dot = (u: number[], v: number[]) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
    const before = this.normal(a, b, c);
    if (dot(before, this.normal(b, a, d)) <= 0) return;
    if (dot(before, this.normal(a, d, c)) <= 0 || dot(before, this.normal(d, b, c)) <= 0) return;

    const [outerAD, outerDB, outerBC] = [twins[next(g)], twins[previous(g)], twins[next(h)]];
    f[next(h)] = d;
    f[g] = d;
    f[next(g)] = b;
    f[previous(g)] = c;
    this.pair(h, outerAD);
    this.pair(next(h), previous(g));
    this.pair(g, outerDB);
    this.pair(next(g), outerBC);
  }

  private move() {
    const { positions: p, indices: f, twins } = this;
    const { edgeLength, repulsion, stiffness, boundary } = this.input;
    const n = this.pointCount;
    const force = new Float64Array(n * 3);
    const middle = new Float64Array(n * 3);

    // the points around every point after each other, from `start[i]` to `start[i + 1]`
    const start = new Int32Array(n + 1);
    for (let h = 0; h < f.length; h++) start[f[h] + 1]++;
    for (let i = 0; i < n; i++) start[i + 1] += start[i];
    const filled = start.slice();
    const around = new Int32Array(f.length);
    for (let h = 0; h < f.length; h++) around[filled[f[h]]++] = f[next(h)];

    for (let h = 0; h < f.length; h++) {
      const [a, b] = [f[h] * 3, f[next(h)] * 3];
      const count = start[f[h] + 1] - start[f[h]];
      for (let k = 0; k < 3; k++) middle[a + k] += p[b + k] / count;
      if (h > twins[h]) continue;
      const length = Math.max(1e-9, this.distance(f[h], f[next(h)]));
      const pull = (SPRING * (length - edgeLength)) / length;
      for (let k = 0; k < 3; k++) {
        const v = (p[b + k] - p[a + k]) * pull;
        force[a + k] += v;
        force[b + k] -= v;
      }
    }
    for (let i = 0; i < n * 3; i++) force[i] += (middle[i] - p[i]) * stiffness;

    // points in cubes as large as the reach, so only the ones close by have to be looked at
    const reach = edgeLength * REACH;
    const size = Math.ceil((2 * boundary) / reach) + 4;
    const heads = new Int32Array(size * size * size).fill(-1);
    const following = new Int32Array(n);
    const cell = (i: number) =>
      ((Math.floor((p[i * 3] + boundary) / reach) + 1) * size + Math.floor((p[i * 3 + 1] + boundary) / reach) + 1) * size +
      Math.floor(p[i * 3 + 2] / reach) + 1;
    const cells = Int32Array.from({ length: n }, (_, i) => cell(i));
    for (let i = 0; i < n; i++) {
      following[i] = heads[cells[i]];
      heads[cells[i]] = i;
    }

    for (let i = 0; i < n; i++)
      for (let dx = -1; dx <= 1; dx++)
        for (let dy = -1; dy <= 1; dy++)
          for (let dz = -1; dz <= 1; dz++)
            for (let j = heads[cells[i] + (dx * size + dy) * size + dz]; j >= 0; j = following[j]) {
              if (j <= i) continue;
              const x = p[i * 3] - p[j * 3];
              const y = p[i * 3 + 1] - p[j * 3 + 1];
              const z = p[i * 3 + 2] - p[j * 3 + 2];
              const squared = x * x + y * y + z * z;
              if (squared >= reach * reach || squared < 1e-12) continue;
              let connected = false;
              for (let k = start[i]; k < start[i + 1] && !connected; k++) connected = around[k] === j;
              if (connected) continue;
              const length = Math.sqrt(squared);
              const push = (repulsion * edgeLength * (1 - length / reach) ** 2) / length;
              force[i * 3] += x * push;
              force[i * 3 + 1] += y * push;
              force[i * 3 + 2] += z * push;
              force[j * 3] -= x * push;
              force[j * 3 + 1] -= y * push;
              force[j * 3 + 2] -= z * push;
            }

    for (let i = 0; i < n * 3; i += 3) {
      const length = Math.hypot(force[i], force[i + 1], force[i + 2]);
      const scale = Math.min(1, (MAX_MOVE * edgeLength) / Math.max(length, 1e-12));
      for (let k = 0; k < 3; k++) p[i + k] += force[i + k] * scale;
    }
    this.stayInside();
  }

  /** within the boundary, and above the bed */
  private stayInside() {
    const p = this.positions;
    const { boundary } = this.input;
    const centre = boundary * STANDING;
    for (let i = 0; i < p.length; i += 3) {
      const fromCentre = Math.hypot(p[i], p[i + 1], p[i + 2] - centre);
      if (fromCentre > boundary) {
        p[i] *= boundary / fromCentre;
        p[i + 1] *= boundary / fromCentre;
        p[i + 2] = centre + ((p[i + 2] - centre) * boundary) / fromCentre;
      }
      p[i + 2] = Math.max(0, p[i + 2]);
    }
  }

  private step(rate: number) {
    const { edgeLength, random } = this.input;
    const { indices: f, twins } = this;
    for (let h = 0, end = f.length; h < end && this.pointCount < MAX_POINTS; h++) {
      if (h > twins[h]) continue;
      const length = this.distance(f[h], f[next(h)]);
      if (length > edgeLength * 1.5 || (length > edgeLength * 0.75 && random() < rate)) this.split(h);
    }
    for (let h = 0; h < f.length; h++) if (h < twins[h]) this.flip(h);
    this.move();
  }

  grow = () => this.step(this.input.rate);

  /** lets the folds settle, without new points */
  relax = () => this.step(0);

  /** takes out the small bumps. Every second round pushes outwards again, so it does not shrink (Taubin smoothing) */
  smooth = (rounds: number) => {
    const { positions: p, indices: f } = this;
    for (let round = 0; round < rounds * 2; round++) {
      const sum = new Float64Array(p.length);
      const count = new Uint16Array(this.pointCount);
      for (let h = 0; h < f.length; h++) {
        count[f[h]]++;
        for (let k = 0; k < 3; k++) sum[f[h] * 3 + k] += p[f[next(h)] * 3 + k];
      }
      const strength = round % 2 === 0 ? 0.5 : -0.53;
      for (let i = 0; i < p.length; i++) p[i] += (sum[i] / count[(i / 3) | 0] - p[i]) * strength;
      this.stayInside();
    }
  };
}
