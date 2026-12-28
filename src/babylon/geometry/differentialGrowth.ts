import { Vector2 } from '@babylonjs/core/Maths/math.vector.pure';

export type GrowthEdge = [Vector2, Vector2]

type GrowthInput = {
  vs: Vector2[];
  edges?: GrowthEdge[];
  repulsion?: number;
  attraction?: number;
  repulsionRadius?: number;
  attractionRadius?: number;
  smoothingValue?: number;
  randomInsertionRate?: number;
  random?: () => number;
  /** no point gets further from the origin than this */
  maxRadius?: number;
};

/** keeps the numbers of the cells positive */
const CELL_OFFSET = 1000;
const CELL_ROW = 65536;

const distance = (v1: Vector2, v2: Vector2): number => {
  return v2.subtract(v1).length();
};

const midPoint = (v1: Vector2, v2: Vector2): Vector2 => {
  return v1.add(v2).scale(0.5);
};

const interpolations = (
  v1: Vector2,
  v2: Vector2,
  goalDistance: number
): Vector2[] => {
  const dir = v2.subtract(v1);
  const distance = dir.length();
  const numInterpolations = Math.floor(distance / goalDistance);
  const step = dir.scale(1 / numInterpolations);
  const pts = [];
  for (let i = 1; i < numInterpolations; i++) {
    pts.push(v1.add(step.scale(i)));
  }

  return pts;
};

const EMPTY: number[] = [];

/** the points in square cells, so only the ones close by have to be looked at */
class Grid {
  /** x and y of all the points in a cell after each other */
  private cells = new Map<number, number[]>();
  private fraction: number;

  constructor(vs: Vector2[], private size: number) {
    this.fraction = 1 / size;
    vs.forEach(({ x, y }) => {
      const key = this.cell(x) * CELL_ROW + this.cell(y);
      const cell = this.cells.get(key);
      if (cell) cell.push(x, y);
      else this.cells.set(key, [x, y]);
    });
  }

  private cell = (c: number) => Math.round(CELL_OFFSET + c * this.fraction);

  /** the cell of the point and the eight around it */
  around(x: number, y: number): number[][] {
    const cells: number[][] = [];
    for (let i = -1; i <= 1; i++) {
      const row = this.cell(x + i * this.size) * CELL_ROW;
      for (let j = -1; j <= 1; j++) cells.push(this.cells.get(row + this.cell(y + j * this.size)) ?? EMPTY);
    }
    return cells;
  }

  countAround(x: number, y: number): number {
    return this.around(x, y).reduce((sum, cell) => sum + cell.length, 0) / 2;
  }
}

/**
 * Differential growth of a closed curve: points push each other away, neighbours on the curve hold
 * on to each other, and new points appear wherever there is room.
 *
 * `vs` and the end points of `edges` are the same objects, so points are always moved in place.
 */
export class Growth {
  vs: Vector2[];
  edges: GrowthEdge[];
  repulsionStrength: number;
  attractionStrength: number;
  repulsionRadius: number;
  attractionRadius: number;
  splitDistance: number;
  smoothingValue: number;
  randomInsertionRate: number;
  random: () => number;
  maxRadius: number;

  /** no new points where there are more neighbours than this */
  static repulsionMaximumThreshold = 45;
  /** always new points where there are fewer neighbours than this */
  static repulsionMinimumThreshold = 20;

  private grid: Grid;
  private boundaryGrid: Grid;

  iteration = 0;
  splitCount = 0;
  insertionCount = 0;

  static DEFAULT = {
    repulsion: 0.75,
    attraction: 0.55,
    repulsionRadius: 60,
    attractionRadius: 90,
    smoothingValue: 0.75,
    randomInsertionRate: 0.001,
  };

  constructor(input: GrowthInput) {
    this.vs = [...input.vs];
    this.edges = input.edges ?? this.vs.map((v, i) => [v, this.vs[(i + 1) % this.vs.length]]);
    this.repulsionStrength = input.repulsion ?? Growth.DEFAULT.repulsion;
    this.attractionStrength = input.attraction ?? Growth.DEFAULT.attraction;
    this.repulsionRadius = input.repulsionRadius ?? Growth.DEFAULT.repulsionRadius;
    this.attractionRadius = input.attractionRadius ?? Growth.DEFAULT.attractionRadius;
    this.splitDistance = this.attractionRadius * 2;
    this.smoothingValue = input.smoothingValue ?? Growth.DEFAULT.smoothingValue;
    this.randomInsertionRate = input.randomInsertionRate ?? Growth.DEFAULT.randomInsertionRate;
    this.random = input.random ?? Math.random;
    this.maxRadius = input.maxRadius ?? Infinity;
  }

  private neighbourCount = (v: Vector2) =>
    this.grid.countAround(v.x, v.y) + this.boundaryGrid.countAround(v.x, v.y);

  /** points connected by an edge */
  private connections = (): Map<Vector2, Vector2[]> => {
    const map = new Map<Vector2, Vector2[]>(this.vs.map((v) => [v, []]));
    this.edges.forEach(([a, b]) => {
      map.get(a).push(b);
      map.get(b).push(a);
    });
    return map;
  };

  /** moves all the points at once, so the result does not depend on their order */
  private move = (displacement: (v: Vector2) => Vector2) => {
    const moves = this.vs.map(displacement);
    this.vs.forEach((v, i) => v.addInPlace(moves[i]));
  };

  private randomInsert = () => {
    this.edges = this.edges.flatMap((e): GrowthEdge[] => {
      const [e0, e1] = e;
      const count = this.neighbourCount(e0);
      const forced = count < Growth.repulsionMinimumThreshold;
      const lucky = this.random() < this.randomInsertionRate;
      if (count >= Growth.repulsionMaximumThreshold || !(forced || lucky)) return [e];

      const middle = midPoint(e0, e1);
      this.vs.push(middle);
      this.insertionCount++;
      return [
        [e0, middle],
        [middle, e1],
      ];
    });
  };

  private smoothing = () => {
    const connections = this.connections();
    this.move((v) => {
      const others = connections.get(v);
      if (others.length !== 2) return Vector2.Zero();
      return midPoint(others[0], others[1]).subtract(v).scale(this.smoothingValue);
    });
  };

  private split = () => {
    this.edges = this.edges.flatMap((e): GrowthEdge[] => {
      const [e0, e1] = e;
      if (distance(e0, e1) <= this.splitDistance) return [e];

      const newVs = interpolations(e0, e1, this.attractionRadius);
      this.vs.push(...newVs);
      this.splitCount++;

      const all = [e0, ...newVs, e1];
      return all.slice(1).map((v, i): GrowthEdge => [all[i], v]);
    });
  };

  private repulsion = () => {
    const radius = this.repulsionRadius;
    this.move((v) => {
      const total = new Vector2(0, 0);
      const push = (grid: Grid, strength: number) =>
        grid.around(v.x, v.y).forEach((cell) => {
          for (let i = 0; i < cell.length; i += 2) {
            const dx = v.x - cell[i];
            const dy = v.y - cell[i + 1];
            const d = Math.sqrt(dx * dx + dy * dy);
            if (d < 1e-9 || d >= radius) continue;
            const scale = (strength * (1 - d / radius) ** 2) / d;
            total.x += dx * scale;
            total.y += dy * scale;
          }
        });

      push(this.grid, this.repulsionStrength);
      push(this.boundaryGrid, this.repulsionStrength * 10);
      // further would throw points over their neighbours
      const length = total.length();
      return length > radius / 2 ? total.scaleInPlace(radius / 2 / length) : total;
    });
  };

  /** neighbours on the curve that are further away than the attraction radius pull */
  private attraction = () => {
    const connections = this.connections();
    this.move((v) =>
      connections.get(v).reduce((total, other) => {
        const d = distance(v, other);
        if (d <= this.attractionRadius) return total;
        const pull = (this.attractionStrength * 0.5 * (d - this.attractionRadius)) / d;
        return total.addInPlace(other.subtract(v).scale(pull));
      }, new Vector2(0, 0))
    );
  };

  private stayInside = () =>
    this.vs.forEach((v) => {
      const r = v.length();
      if (r > this.maxRadius) v.scaleInPlace(this.maxRadius / r);
    });

  public grow = (boundary: Vector2[] = []) => {
    this.split();
    this.attraction();

    this.grid = new Grid(this.vs, this.repulsionRadius);
    this.boundaryGrid = new Grid(boundary, this.repulsionRadius);
    this.repulsion();
    this.randomInsert();
    this.smoothing();
    this.stayInside();

    this.iteration += 1;
  };

  /** the points in the order in which they are connected */
  public polygon = (): Vector2[] => this.edges.map(([v]) => v.clone());
}
