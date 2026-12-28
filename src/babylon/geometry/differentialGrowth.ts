import { Vector2 } from '@babylonjs/core/Maths/math.vector.pure';

type HashDict = { [cellID: string]: Vector2[] };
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
};

const RANGE_OFFSET = 1000;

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

const coordinateGrounding = (v: Vector2, gridFraction: number): string => {
  return (
    (RANGE_OFFSET + v.x * gridFraction).toFixed() +
    '-' +
    (RANGE_OFFSET + v.y * gridFraction).toFixed()
  );
};

const hashDistance = (vs: Vector2[], gridSpacing: number): HashDict => {
  const vectorMap: HashDict = {};

  const gridFraction = 1 / gridSpacing;

  vs.forEach((v) => {
    const key = coordinateGrounding(v, gridFraction);
    if (!vectorMap[key]) {
      vectorMap[key] = [];
    }
    vectorMap[key].push(v);
  });

  return vectorMap;
};

const _getNeighbourhoodOffsets = (gridSpacing: number): Vector2[] => {
  const offsets: Vector2[] = [];
  for (let i = -1; i <= 1; i++) {
    for (let j = -1; j <= 1; j++) {
      offsets.push(new Vector2(i * gridSpacing, j * gridSpacing));
    }
  }

  return offsets;
};

const getNeighbours = (
  vectorMap: HashDict,
  v: Vector2,
  gridSpacing: number
): Vector2[] => {
  const vectors: Vector2[] = [];
  const gridFraction = 1 / gridSpacing;

  _getNeighbourhoodOffsets(gridSpacing).forEach((offset) => {
    const key = coordinateGrounding(v.add(offset), gridFraction);
    if (vectorMap[key]) vectors.push(...vectorMap[key]);
  });

  return vectors;
};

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

  /** no new points where there are more neighbours than this */
  static repulsionMaximumThreshold = 45;
  /** always new points where there are fewer neighbours than this */
  static repulsionMinimumThreshold = 20;

  hashDict: HashDict = {};
  hashDictBoundary: HashDict = {};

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
  }

  private neighbourCount = (v: Vector2) =>
    getNeighbours(this.hashDict, v, this.repulsionRadius).length +
    getNeighbours(this.hashDictBoundary, v, this.repulsionRadius).length;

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
    this.move((v) => {
      const total = new Vector2(0, 0);
      const push = (others: Vector2[], strength: number) =>
        others.forEach((other) => {
          const dx = v.x - other.x;
          const dy = v.y - other.y;
          const d = Math.sqrt(dx * dx + dy * dy);
          if (d < 1e-9 || d >= this.repulsionRadius) return;
          const scale = (strength * (1 - d / this.repulsionRadius) ** 2) / d;
          total.x += dx * scale;
          total.y += dy * scale;
        });

      push(getNeighbours(this.hashDict, v, this.repulsionRadius), this.repulsionStrength);
      push(getNeighbours(this.hashDictBoundary, v, this.repulsionRadius), this.repulsionStrength * 10);
      return total;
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

  public grow = (boundary: Vector2[] = []) => {
    this.split();
    this.attraction();

    this.hashDict = hashDistance(this.vs, this.repulsionRadius);
    this.hashDictBoundary = hashDistance(boundary, this.repulsionRadius);
    this.repulsion();
    this.randomInsert();
    this.smoothing();

    this.iteration += 1;
  };

  /** the points in the order in which they are connected */
  public polygon = (): Vector2[] => this.edges.map(([v]) => v.clone());
}
