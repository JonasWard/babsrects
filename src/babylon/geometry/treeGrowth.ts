import type { Surface } from './meshGrowth';
import { dot } from './vectors';

/** light without a position, only a side it comes from */
export interface Light {
  /** degrees around the tree, 0 is along x and 90 along y */
  azimuth: number;
  /** degrees above the horizon, 90 is straight from above */
  height: number;
  /** 1 is normal */
  strength: number;
}

type Point = [number, number, number];

/** part of a branch, with round ends */
export interface Piece {
  from: Point;
  to: Point;
  radius: number;
}

export interface TreeInput {
  lights: Light[];
  /** no branch is flatter than this, in degrees above the horizon */
  angle: number;
  /** how far the crown reaches towards a light */
  crown: number;
  trunk: number;
  /** number of points of light */
  density: number;
  /** diameter of the thinnest branches */
  twig: number;
  /** 0 to 1 */
  gnarliness: number;
  random: () => number;
}

/** steeper than this, every layer rests on the one below */
export const SELF_SUPPORTING_ANGLE = 43;

const RADIANS = Math.PI / 180;
const MAX_PIECES = 9000;
/** branches do not start lower than this part of the trunk */
const LOWEST_FORK = 0.6;
/** part of the crown that is there without any light */
const DARK_REACH = 0.42;
const DARK_CHANCE = 0.12;
/** a point of light is given up when no branch got closer to it in this number of steps */
const PATIENCE = 5;
/** a new branch has to differ at least this much from the ones that are there: cosine of the angle */
const SAME_DIRECTION = 0.88;
/** how much branches keep their direction, and are drawn up and to the lights in general */
const INERTIA = 0.9;
const INERTIA_OF_FORKS = 0.15;
const UPWARDS = 0.15;
const TO_LIGHTS = 0.12;
/** a branch is as thick as the ones it carries together, following r^n = r1^n + r2^n */
const THICKNESS_POWER = 2.6;
const PREVIEW_SIDES = 6;

export const lightDirection = ({ azimuth, height }: Pick<Light, 'azimuth' | 'height'>): Point => [
  Math.cos(azimuth * RADIANS) * Math.cos(height * RADIANS),
  Math.sin(azimuth * RADIANS) * Math.cos(height * RADIANS),
  Math.sin(height * RADIANS),
];

const normalize = (v: Point): Point => {
  const length = Math.hypot(...v) || 1;
  return [v[0] / length, v[1] / length, v[2] / length];
};

interface Target {
  point: Point;
  /** the closest piece that can grow to it, and how far away that is */
  nearest: number;
  distance: number;
  waited: number;
}

/**
 * Space colonization: a crown is filled with points of light, and branches grow towards the ones they are
 * closest to until those are reached. Where there is more light there are more points, and so more branches.
 */
export class TreeGrowth {
  private points: Point[] = [[0, 0, 0]];
  private parents = [-1];
  private directions: Point[] = [[0, 0, 1]];
  private children: number[][] = [[]];
  private targets: Target[] = [];
  private step: number;
  private reached: number;
  private steepness: number;
  private lights: { direction: Point; strength: number }[];

  constructor(private input: TreeInput) {
    this.step = Math.max(1.2, input.crown / 31);
    this.reached = input.crown / 10.5;
    this.steepness = Math.tan(input.angle * RADIANS);
    this.lights = input.lights.map((l) => ({ direction: lightDirection(l), strength: l.strength }));

    for (let i = 0; this.points[i][2] < input.trunk; i++) {
      const z = this.points[i][2];
      const bend = input.gnarliness * 0.45;
      this.add(i, normalize([bend * Math.sin(z * 0.09 + 1), bend * Math.cos(z * 0.07 + 2), 1]));
    }
    this.fillCrown();
    this.points.forEach((_, i) => this.offer(i));
  }

  private add(parent: number, direction: Point) {
    const p = this.points[parent];
    this.children[parent].push(this.points.length);
    this.points.push([p[0] + direction[0] * this.step, p[1] + direction[1] * this.step, p[2] + direction[2] * this.step]);
    this.parents.push(parent);
    this.directions.push(direction);
    this.children.push([]);
  }

  /** the crown reaches further where light comes from, and has more points of light there */
  private fillCrown() {
    const { crown, trunk, density, random } = this.input;
    const top = this.points[this.points.length - 1];
    const centre: Point = [top[0], top[1], trunk + crown * 0.88];
    const bottom = trunk + crown * 0.25;
    const lowest = trunk * LOWEST_FORK;

    for (let tries = 0; this.targets.length < density && tries < density * 400; tries++) {
      const at = [0, 1, 2].map(() => (random() * 2 - 1) * 1.15) as Point;
      const length = Math.hypot(...at);
      let reach = DARK_REACH;
      let chance = DARK_CHANCE;
      this.lights.forEach(({ direction, strength }) => {
        const facing = Math.max(0, dot(at, direction));
        reach = Math.max(reach, DARK_REACH + (1 - DARK_REACH) * Math.min(1.2, strength) * (facing / (length || 1)) ** 3);
        chance += strength * facing;
      });
      const point = at.map((v, k) => centre[k] + v * crown) as Point;
      // a branch that may not be flatter could never get there, so give that light to the rest of the crown
      const tooFlat = point[2] - lowest < this.steepness * Math.hypot(point[0] - top[0], point[1] - top[1]);
      if (length > reach || point[2] < bottom || tooFlat || random() > chance) continue;
      this.targets.push({ point, nearest: -1, distance: crown * 1.6, waited: 0 });
    }
  }

  /** checks for which points of light a new piece is the closest one */
  private offer(i: number) {
    const [x, y, z] = this.points[i];
    if (z < this.input.trunk * LOWEST_FORK) return;
    this.targets.forEach((t) => {
      const [dx, dy, dz] = [t.point[0] - x, t.point[1] - y, t.point[2] - z];
      const distance = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (distance >= t.distance || dz < this.steepness * Math.hypot(dx, dy)) return;
      if (t.distance - distance > this.step * 0.05) t.waited = 0;
      t.distance = distance;
      t.nearest = i;
    });
  }

  /** the steepest direction that is close to the wanted one */
  private limit(d: Point): Point {
    const lowest = Math.sin(this.input.angle * RADIANS);
    if (d[2] >= lowest) return d;
    const flat = Math.hypot(d[0], d[1]) || 1;
    const scale = Math.sqrt(1 - lowest * lowest) / flat;
    return [d[0] * scale, d[1] * scale, lowest];
  }

  /** makes every branch with light in reach a step longer, false when there is nothing left to grow to */
  grow(): boolean {
    const { gnarliness } = this.input;
    const pulls = new Map<number, { pull: Point; distance: number }>();
    this.targets.forEach((t) => {
      t.waited++;
      if (t.nearest < 0) return;
      const from = this.points[t.nearest];
      const to = normalize([t.point[0] - from[0], t.point[1] - from[1], t.point[2] - from[2]]);
      const known = pulls.get(t.nearest);
      // the end of a branch goes to the middle of its light, a fork to the closest point only: the
      // middle would nearly always be along the branch that is there already
      if (this.children[t.nearest].length === 0) {
        const pull = (known?.pull ?? [0, 0, 0]).map((v, k) => v + to[k]) as Point;
        pulls.set(t.nearest, { pull, distance: 0 });
      } else if (!(known?.distance < t.distance) && !this.isTaken(t.nearest, to))
        pulls.set(t.nearest, { pull: to, distance: t.distance });
    });

    const before = this.points.length;
    pulls.forEach(({ pull }, i) => {
      const fork = this.children[i].length > 0;
      const [x, y, z] = this.points[i];
      const inertia = fork ? INERTIA_OF_FORKS : INERTIA;
      const d = normalize(pull).map((v, k) => v + this.directions[i][k] * inertia) as Point;
      d[2] += UPWARDS;
      this.lights.forEach(({ direction, strength }) => direction.forEach((v, k) => (d[k] += v * strength * TO_LIGHTS)));
      d[0] += gnarliness * Math.sin(y * 0.11 + z * 0.17 + i * 0.01);
      d[1] += gnarliness * Math.cos(x * 0.12 + z * 0.15 + i * 0.013);
      const direction = this.limit(normalize(d));
      if (!this.isTaken(i, direction)) this.add(i, direction);
    });

    for (let i = before; i < this.points.length; i++) this.offer(i);
    this.targets = this.targets.filter((t) => t.distance > this.reached && t.waited < PATIENCE);
    return this.points.length > before && this.targets.length > 0 && this.points.length < MAX_PIECES;
  }

  private isTaken = (i: number, direction: Point) =>
    this.children[i].some((child) => dot(this.directions[child], direction) > SAME_DIRECTION);

  /** the branches so far, each as thick as what it has to carry */
  pieces(): Piece[] {
    const weights = new Float64Array(this.points.length);
    const twig = (this.input.twig / 2) ** THICKNESS_POWER;
    for (let i = this.points.length - 1; i > 0; i--) {
      if (this.children[i].length === 0) weights[i] = twig;
      weights[this.parents[i]] += weights[i];
    }
    return this.points.slice(1).map((to, k) => {
      const radius = weights[k + 1] ** (1 / THICKNESS_POWER);
      // wider at the bottom, to stand on
      return { from: this.points[this.parents[k + 1]], to, radius: radius * (1 + 0.7 * Math.exp(-to[2] / (radius + 1))) };
    });
  }

  /** simple tubes to look at while it grows */
  surface(): Surface {
    const positions: number[] = [];
    const indices: number[] = [];
    this.pieces().forEach(({ from, to, radius }) => {
      const along = normalize([to[0] - from[0], to[1] - from[1], to[2] - from[2]]);
      const side = normalize(Math.abs(along[2]) > 0.9 ? [along[2], 0, -along[0]] : [along[1], -along[0], 0]);
      const other: Point = [
        along[1] * side[2] - along[2] * side[1],
        along[2] * side[0] - along[0] * side[2],
        along[0] * side[1] - along[1] * side[0],
      ];
      const start = positions.length / 3;
      for (let j = 0; j < PREVIEW_SIDES; j++) {
        const a = (j / PREVIEW_SIDES) * 2 * Math.PI;
        [from, to].forEach((p) =>
          p.forEach((v, k) => positions.push(v + (side[k] * Math.cos(a) + other[k] * Math.sin(a)) * radius))
        );
        const [b, n] = [start + j * 2, start + ((j + 1) % PREVIEW_SIDES) * 2];
        indices.push(b, n, b + 1, b + 1, n, n + 1);
      }
    });
    return { positions, indices };
  }
}
