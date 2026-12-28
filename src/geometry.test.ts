import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Vector2, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { VertexBuffer } from '@babylonjs/core/Meshes/buffer';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { Scene } from '@babylonjs/core/scene';
import { describe, expect, it } from 'vitest';
import { sdGyroid } from './babylon/geometry/distanceFunctions';
import { createHelicalCurve } from './babylon/geometry/directedCurve';
import { ParallelTransportMesh } from './babylon/geometry/parallelTransportFrames';
import { MeshGrowth, Stage } from './babylon/geometry/meshGrowth';
import { offsetPolyline } from './babylon/geometry/postProcessing';
import { loopsAt, sliceBranches, sliceMesh } from './babylon/geometry/slicing';
import { Light, SELF_SUPPORTING_ANGLE, TreeGrowth, TreeInput } from './babylon/geometry/treeGrowth';
import { HalfEdge, VolumetricCell } from './babylon/geometry/volumetricMesh';
import { boundingBox, createGcode, DEFAULT_GCODE_SETTINGS, parseGcode } from './babylon/production/gcode';
import { bake } from './babylon/production/bake';
import { createGLB } from './babylon/production/glb';
import { createSTL } from './babylon/production/stl';
import { createUSDZ, directionToUV, uvToDirection } from './babylon/production/usdz';
import { DATASETS } from './data';
import { defaultValues, GENERATORS } from './generators';
import { seededRandom } from './generators/random';
import { growthSteps, PLACES, STAGE_PRESETS } from './generators/stages';
import { laplacianSmoothing, resample } from './shapeGen/dataHandling';
import { catmullPolylineN, tweeningZ } from './shapeGen/postProcessing';

const scene = new Scene(new NullEngine());
const readings = DATASETS[0].readings;
const line = (direction: number[], count = 5) =>
  Array.from({ length: count }, (_, i) => Vector3.FromArray(direction).scale(i));

const triangles = (mesh: Mesh) => ({
  positions: mesh.getVerticesData(VertexBuffer.PositionKind),
  indices: mesh.getIndices(),
});

/** positive when all the faces point outwards */
const volume = ({ positions: p, indices }: ReturnType<typeof triangles>) => {
  let sum = 0;
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => Vector3.FromArray(p, indices[i + k] * 3));
    sum += Vector3.Dot(a, b.cross(c)) / 6;
  }
  return sum;
};

/** every edge is used once in both directions, comparing positions rather than vertex indices */
const isWatertight = ({ positions: p, indices }: ReturnType<typeof triangles>) => {
  const key = (i: number) => [0, 1, 2].map((k) => (p[i * 3 + k] + 0).toFixed(4)).join();
  const edges = new Map<string, number>();
  for (let i = 0; i < indices.length; i += 3)
    [0, 1, 2].forEach((k) => {
      const [a, b] = [key(indices[i + k]), key(indices[i + ((k + 1) % 3)])];
      edges.set(`${a}|${b}`, (edges.get(`${a}|${b}`) ?? 0) + 1);
    });
  return [...edges].every(([e, n]) => n === 1 && edges.get(e.split('|').reverse().join('|')) === 1);
};

const run = (id: string, params = {}) => {
  const generator = GENERATORS.find((g) => g.id === id);
  const values = { ...defaultValues(generator), ...params };
  if (generator.grow) return { paths: [...generator.grow(values, readings)].filter(Array.isArray) as Vector3[][] };
  return generator.build(values, readings);
};

describe('data handling', () => {
  it('smooths with the same number of values on both sides', () => {
    expect(laplacianSmoothing([0, 0, 3, 0, 0], 1)).toEqual([0, 1, 1, 1, 0]);
  });
  it('keeps the first and last value when resampling', () => {
    expect(resample([1, 2, 3], 5)).toEqual([1, 1.5, 2, 2.5, 3]);
  });
});

describe('post processing', () => {
  it.each([0, 1, 2, 3, 4, 5])('keeps the end points after %i rounds of rounding', (n) => {
    const vs = catmullPolylineN(line([10, 0, 0], 10), n);
    expect(vs[0].x).toBe(0);
    expect(vs[vs.length - 1].x).toBe(90);
    expect(vs.every((v, i) => i === 0 || v.x > vs[i - 1].x)).toBe(true);
  });
  it('keeps the height of the layers', () => {
    const layer = (z: number) => [new Vector3(0, 0, z), new Vector3(1, 0, z)];
    expect(tweeningZ([layer(0), layer(2), layer(4)], 2).map((v) => v.z)).toEqual([0, 1, 2, 3, 4, 5]);
  });
  it('offsets by a distance that does not depend on the segment length', () => {
    const square = [[0, 0], [10, 0], [10, 10], [0, 10]].map(([x, y]) => new Vector2(x, y));
    const [a, , c] = offsetPolyline(square, 0, 0, () => 1);
    expect([a.x, a.y, c.x, c.y].map((v) => +v.toFixed(6))).toEqual([-1, -1, 11, 11]);
  });
  it('evaluates the gyroid', () => {
    const expected = Math.sin(1) * Math.cos(2) + Math.sin(2) * Math.cos(3) + Math.sin(3) * Math.cos(1);
    expect(sdGyroid(new Vector3(1, 2, 3), 1)).toBeCloseTo(expected);
  });
  it('climbs one pitch per turn', () => {
    const [first, last] = [0, 32].map((i) => createHelicalCurve(5, 10, 1, 32)[i]);
    expect(last.subtract(first).asArray().map((v) => +v.toFixed(6) + 0)).toEqual([0, 0, 10]);
  });
});

describe('tubes', () => {
  it.each([
    [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1], [-1, 1, 0], [-1, 0, -1],
  ])('is a closed solid facing outwards along %i %i %i', (...direction) => {
    const mesh = triangles(new ParallelTransportMesh(line(direction), 0.5, 16, undefined, 1, scene));
    const length = Vector3.FromArray(direction).length() * 4;
    const area = 8 * Math.sin((2 * Math.PI) / 16) * 0.25;
    expect(volume(mesh)).toBeCloseTo(length * area, 3);
    expect(isWatertight(mesh)).toBe(true);
  });
  it('survives duplicate points and square turns', () => {
    const points = [[0, 0, 0], [0, 0, 0], [1, 0, 0], [1, 0, 1], [1, 1, 1], [1, 1, 1]].map((v) => Vector3.FromArray(v));
    const { positions } = triangles(new ParallelTransportMesh(points, 0.1, 6, undefined, 1, scene));
    expect(Array.from(positions).every(Number.isFinite)).toBe(true);
  });
});

describe('volumes', () => {
  it('walks around a face once', () => {
    const edges = VolumetricCell.simplePlanarCell(1, 1).faces[0].edges as HalfEdge[];
    expect(edges[0].getChain()).toEqual(edges);
  });
  it('finds all the faces around an inner vertex, and around one on the border', () => {
    const counts = VolumetricCell.simplePlanarCell(2, 2).getAllVertices().map((v) => v.getFaces().length);
    expect(counts.sort()).toEqual([1, 1, 1, 1, 2, 2, 2, 2, 4]);
  });
  it('makes closed solids facing outwards', () => {
    const meshes = run('voxels', { display: 'solid', fill: 1, x: 2, y: 2, z: 2, size: 3 }).meshes(scene).map(triangles);
    expect(meshes).toHaveLength(8);
    meshes.forEach((m) => {
      expect(volume(m)).toBeCloseTo(27);
      expect(isWatertight(m)).toBe(true);
    });
  });
});

describe('normals', () => {
  it.each(['helix', 'voxels'])('of %s point the same way as the faces', (id) => {
    const shape = run(id, id === 'voxels' ? { display: 'solid' } : {});
    const mesh = shape.meshes
      ? shape.meshes(scene)[0]
      : new ParallelTransportMesh(shape.paths[0], 2, 8, undefined, 1, scene);
    const { positions, indices } = triangles(mesh);
    const normals = mesh.getVerticesData(VertexBuffer.NormalKind);
    // the last triangles of a tube are its caps, which share the normals of the side
    const end = shape.meshes ? indices.length : indices.length - 12 * 3;
    for (let i = 0; i < end; i += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => Vector3.FromArray(positions, indices[i + k] * 3));
      const face = b.subtract(a).cross(c.subtract(a));
      expect(Vector3.Dot(face, Vector3.FromArray(normals, indices[i] * 3))).toBeGreaterThan(0);
    }
  });
});

describe('generators', () => {
  it.each(GENERATORS.map((g) => g.id))('%s gives finite geometry', (id) => {
    const shape = run(id);
    const values = shape.paths
      ? shape.paths.flat().flatMap((v) => v.asArray())
      : shape.meshes(scene).flatMap((m) => Array.from(m.getVerticesData(VertexBuffer.PositionKind)));
    expect(values.length).toBeGreaterThan(0);
    expect(values.every(Number.isFinite)).toBe(true);
  });
  it('makes a column with the requested height and radii', () => {
    const [path] = run('column', { rounding: 0, smoothing: 0, profile: 'straight' }).paths;
    const radii = path.map((v) => Math.hypot(v.x, v.y));
    expect(Math.min(...radii)).toBeCloseTo(180);
    expect(Math.max(...radii)).toBeCloseTo(240);
    expect(path[path.length - 1].z).toBeCloseTo(199.75 * 2);
  });
  it('does not leave loose ends when rounding', () => {
    const [path] = run('column', { rounding: 3, profile: 'straight', minRadius: 100, maxRadius: 100 }).paths;
    // a rounded square stays well inside of its corners
    expect(Math.max(...path.map((v) => Math.hypot(v.x, v.y)))).toBeLessThan(90);
  });
  it('goes around once per layer with points in between', () => {
    const [path] = run('column', { rounding: 0, between: 3, layers: 2, profile: 'straight' }).paths;
    const angles = path.slice(0, 16).map((v) => (Math.atan2(v.y, v.x) + 2 * Math.PI) % (2 * Math.PI));
    angles.forEach((a, i) => expect(a).toBeCloseTo((i / 16) * 2 * Math.PI));
  });
  it('grows within the boundary, without crossing itself', () => {
    const paths = run('growth').paths;
    const last = paths[paths.length - 1];
    const crosses = (a: Vector3, b: Vector3, c: Vector3, d: Vector3) => {
      const side = (p: Vector3, q: Vector3, r: Vector3) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
      return side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;
    };
    let crossings = 0;
    for (let i = 1; i < last.length; i++)
      for (let j = i + 2; j < last.length; j++) if (crosses(last[i - 1], last[i], last[j - 1], last[j])) crossings++;

    expect(last.length).toBeGreaterThan(paths[0].length * 2);
    expect(Math.max(...last.map((v) => Math.hypot(v.x, v.y)))).toBeLessThan(110);
    expect(crossings).toBe(0);
  });
});

describe('growth settings', () => {
  const growth = GENERATORS.find((g) => g.id === 'growth');
  const ends = growth.params.flatMap((p) => (p.kind === 'number' && p.id !== 'layers' ? [[p.id, p.min], [p.id, p.max]] : [])) as [string, number][];

  it('still gives the same shape for the same settings', () => {
    const { paths } = run('growth');
    const last = paths[paths.length - 1];
    expect(paths.flat()).toHaveLength(27388);
    expect(last[100].x).toBeCloseTo(29.1495);
    expect(last[100].y).toBeCloseTo(34.1906);
  });
  it.each([
    ...ends.map(([id, v]) => ({ layers: 10, [id]: v })),
    { layers: 10, spacing: 100, boundary: 20 },
    { layers: 10, spacing: 4, repulsion: 3, insertion: 0.5, smoothing: 0 },
  ])('stays inside of the boundary with %o', (settings) => {
    const values = { ...defaultValues(growth), ...settings };
    // folds that touch can be pushed out twice as far in a corner
    const limit = +values.boundary + 4 * +values.relief + 1e-6;
    const points = run('growth', settings).paths.flat();
    expect(points.every((v) => Math.hypot(v.x, v.y) <= limit)).toBe(true);
  });
});

describe('growing surfaces', () => {
  const BOUNDARY = 45;
  const grown = (seed: number, stages: Stage[] = [{ place: 'everywhere', length: 50, strength: 0.6, fold: 13 }]) => {
    const surface = new MeshGrowth({ radius: 20, boundary: BOUNDARY, stages, random: seededRandom(seed) });
    const counts = [surface.pointCount];
    for (let i = 0; i < growthSteps(stages); i++) if (surface.grow() !== undefined) counts.push(surface.pointCount);
    surface.smooth(5);
    return Object.assign(surface, { counts });
  };
  const surface = grown(1);

  it.each<[string, Stage[]]>([
    ...PLACES.map(({ id }): [string, Stage[]] => [id, [{ place: id, length: 45, strength: 0.7, fold: 13 }]]),
    ...STAGE_PRESETS.map(({ label, stages }): [string, Stage[]] => [
      label,
      stages.map((s) => ({ ...s, length: Math.round(s.length / 2), fold: s.fold * 1.3 })),
    ]),
  ])('stays closed, above the bed and inside of the boundary: %s', (_, stages) => {
    const { positions: p, indices: f, twins, pointCount, counts } = grown(1, stages);
    // every stage adds something
    counts.slice(1).forEach((n, i) => expect(n).toBeGreaterThan(counts[i] * 1.2));
    f.forEach((a, h) => {
      const twin = twins[h];
      expect(twins[twin]).toBe(h);
      expect(f[twin % 3 === 2 ? twin - 2 : twin + 1]).toBe(a);
    });
    // points - edges + faces is 2 for everything without holes through it
    expect(pointCount - f.length / 2 + f.length / 3).toBe(2);
    for (let i = 0; i < p.length; i += 3) {
      expect(p[i + 2]).toBeGreaterThanOrEqual(0);
      expect(Math.hypot(p[i], p[i + 1], p[i + 2] - BOUNDARY * 0.92)).toBeLessThan(BOUNDARY + 0.001);
    }
  });
  it('gives the same shape for the same seed', () => {
    expect(grown(1).positions).toEqual(surface.positions);
    expect(grown(2).positions).not.toEqual(surface.positions);
  });
  it('is cut into closed loops, from the bottom up', () => {
    const { positions, indices } = surface.subdivided();
    expect(indices.length).toBe(surface.indices.length * 4);
    const layers = [...sliceMesh(positions, indices, 2)];
    const loops = layers.flat();
    expect(loops.length).toBeGreaterThan(layers.length);
    loops.forEach((loop) => expect(loop[0].equals(loop[loop.length - 1])).toBe(true));
    layers.forEach((paths, i) => paths.forEach((path) => expect(path.every((v) => v.z === (i + 0.5) * 2)).toBe(true)));
  });
  it('cuts a cube into squares, also exactly through its points', () => {
    const corners = [0, 10].flatMap((z) => [[0, 0, z], [10, 0, z], [10, 10, z], [0, 10, z]]).flat();
    const sides = [[0, 2, 1], [0, 3, 2], [4, 5, 6], [4, 6, 7]].concat(
      [0, 1, 2, 3].flatMap((i) => [[i, (i + 1) % 4, ((i + 1) % 4) + 4], [i, ((i + 1) % 4) + 4, i + 4]])
    );
    [3, 10].forEach((h) => {
      const loops = loopsAt(corners, sides, h);
      expect(loops).toHaveLength(1);
      const { min, max } = boundingBox(loops[0]);
      expect(max.subtract(min).asArray()).toEqual([10, 10, 0]);
    });
    expect([...sliceMesh(corners, sides.flat(), 2)]).toHaveLength(5);
  });
  it('hardly touches itself in the default blob', () => {
    const loops = run('blob').paths;
    const layers = new Map<number, [Vector3, Vector3][]>();
    loops.forEach((loop) =>
      loop.slice(1).forEach((v, i) => layers.set(v.z, [...(layers.get(v.z) ?? []), [loop[i], v]]))
    );
    const side = (p: Vector3, q: Vector3, r: Vector3) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
    let crossings = 0;
    layers.forEach((pieces) =>
      pieces.forEach(([a, b], i) => {
        for (let j = i + 1; j < pieces.length; j++) {
          const [c, d] = pieces[j];
          if (a.equals(c) || a.equals(d) || b.equals(c) || b.equals(d)) continue;
          if (side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0) crossings++;
        }
      })
    );
    expect(crossings).toBeLessThan(loops.flat().length / 1000);
  });
});

describe('trees', () => {
  const light = (azimuth: number, height: number, strength = 1): Light => ({ azimuth, height, strength });
  const plant = (settings: Partial<TreeInput> = {}, seed = 1) => {
    const tree = new TreeGrowth({
      lights: [light(0, 35)], angle: SELF_SUPPORTING_ANGLE, crown: 60, trunk: 20, density: 400, twig: 3, gnarliness: 0,
      random: seededRandom(seed), ...settings,
    });
    while (tree.grow());
    return tree.pieces();
  };
  const LAYER = 1.6;
  const contains = (loop: Vector3[], p: Vector3) =>
    loop.slice(1).reduce((inside, b, i) => {
      const a = loop[i];
      return a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x ? !inside : inside;
    }, false);
  /** loops without anything of the layer before below them */
  const startingInMidAir = (layers: Vector3[][][]) =>
    layers.slice(1).flatMap((loops, i) =>
      loops.filter((loop) => !loop.some((p) =>
        layers[i].some((below) => contains(below, p) || below.some((v) => Math.hypot(v.x - p.x, v.y - p.y) < LAYER * 1.15))
      ))
    );

  it.each([
    [[light(0, 5, 1.2)]],
    [[light(200, 35), light(20, 60, 0.4)]],
    [[light(0, 20), light(120, 20), light(240, 20)]],
    [[0, 45, 90, 135, 180, 225, 270, 315].map((a, i) => light(a, 8 + i * 10, 0.3 + i * 0.1))],
  ])('stands on its own with the lights %#', (lights) => {
    [1, 2].forEach((seed) => {
      const layers = [...sliceBranches(plant({ lights, gnarliness: seed === 1 ? 0 : 0.6 }, seed), LAYER)];
      layers.flat().forEach((loop) => expect(loop[0].equals(loop[loop.length - 1])).toBe(true));
      expect(layers.flat().length).toBeGreaterThan(layers.length);
      expect(startingInMidAir(layers)).toHaveLength(0);
    });
  });
  it('has no branch that is flatter than allowed', () => {
    [20, 43, 60].forEach((angle) =>
      plant({ angle, trunk: 10, gnarliness: 0.5 }).slice(15).forEach(({ from, to }) => {
        const length = Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]);
        expect((to[2] - from[2]) / length).toBeGreaterThanOrEqual(Math.sin((angle * Math.PI) / 180) - 1e-6);
      })
    );
  });
  it('grows towards the light, and more where there is more', () => {
    const middle = (pieces: ReturnType<typeof plant>) => pieces.reduce((sum, p) => sum + p.to[0], 0) / pieces.length;
    expect(middle(plant())).toBeGreaterThan(5);
    expect(middle(plant({ lights: [light(180, 35)] }))).toBeLessThan(-5);
    expect(middle(plant({ lights: [light(0, 35), light(180, 35, 0.4)] }))).toBeGreaterThan(2);
  });
  it('gives the same tree for the same seed, and one without light too', () => {
    expect(plant()).toEqual(plant());
    expect(plant({}, 2)).not.toEqual(plant());
    expect(plant({ lights: [] }).length).toBeGreaterThan(50);
  });
  it.each(['angle', 'crown', 'trunk', 'density', 'twig', 'gnarliness', 'layerHeight'])('gives a shape at both ends of %s', (id) => {
    const param = GENERATORS.find((g) => g.id === 'tree').params.find((p) => p.id === id);
    if (param.kind !== 'number') throw new Error();
    [param.min, param.max].forEach((v) => {
      const points = run('tree', { [id]: v }).paths.flat();
      expect(points.length).toBeGreaterThan(500);
      expect(points.every((p) => Number.isFinite(p.x + p.y + p.z) && p.z > 0)).toBe(true);
    });
  });
});

describe('exports', () => {
  const paths = [line([1, 0, 0]), line([0, 1, 0]).map((v) => v.add(new Vector3(0, 0, 3)))];

  it('writes gcode on the bed, and turns the heater off', () => {
    const lines = createGcode(paths).trim().split('\n');
    const heights = lines.map((l) => /Z([\d.]+)/.exec(l)?.[1]).filter(Boolean).map(Number);
    expect(Math.min(...heights)).toBe(DEFAULT_GCODE_SETTINGS.center.z);
    expect(lines.slice(-2)[0]).toContain('M104 S0');
  });
  it('reads back what it writes', () => {
    const parsed = parseGcode(createGcode(paths));
    expect(parsed.map((p) => p.length)).toEqual([5, 5]);
    const size = (ps: Vector3[][]) => { const { min, max } = boundingBox(ps.flat()); return max.subtract(min).asArray(); };
    size(parsed).forEach((v, i) => expect(v).toBeCloseTo(size(paths)[i], 2));
  });
  it('reads relative moves, partial coordinates and comments', () => {
    const parsed = parseGcode('G1 X1 Y1 Z1 F100\nG1 X5 E1 ; X9\nG91\nG1 Y2 E1\nG0 X10\nG1 X1 E1');
    expect(parsed.map((p) => p.map((v) => v.asArray()))).toEqual([
      [[1, 1, 1], [5, 1, 1], [5, 3, 1]],
      [[15, 3, 1], [16, 3, 1]],
    ]);
  });
  const sources = (ps: Vector3[][]) =>
    ps.map((p) => {
      const mesh = new ParallelTransportMesh(p, 0.2, 6, undefined, 1, scene);
      return {
        ...triangles(mesh),
        normals: mesh.getVerticesData(VertexBuffer.NormalKind),
        directions: mesh.getVerticesData('directionA'),
      };
    });

  it('merges the shape when baking, and leaves a plain one as it is', () => {
    const parts = sources(paths);
    const mesh = bake(parts, 'plain', '#ff0000', 3);
    const n = parts[0].positions.length;
    expect(mesh.positions[n]).toBeCloseTo(parts[1].positions[0]);
    expect(mesh.indices[parts[0].indices.length]).toBe(parts[1].indices[0] + n / 3);
    expect(mesh.base[2]).toBeCloseTo(-0.2, 1);
  });
  it.each(['b', 'c', 'd'] as const)('moves the points along the direction of the shader for %s', (id) => {
    const parts = sources([line([20, 3, 0], 8)]);
    const [a, b] = [bake(parts, id, '', 1), bake(parts, id, '', 2)];
    const [{ positions: p, directions: d }] = parts;
    let furthest = 0;
    for (let i = 0; i < p.length; i += 3) {
      const moved = Vector3.FromArray(a.positions, i).subtract(Vector3.FromArray(p, i));
      expect(moved.cross(Vector3.FromArray(d, i)).length()).toBeLessThan(1e-3);
      furthest = Math.max(furthest, moved.length());
    }
    expect(furthest).toBeGreaterThan(0.1);
    expect(b.positions).not.toEqual(a.positions);
    for (let i = 0; i < a.normals.length; i += 3) expect(Vector3.FromArray(a.normals, i).length()).toBeCloseTo(1);
  });
  it('writes binary stl', () => {
    const mesh = bake(sources(paths), 'plain', '#ffffff', 0);
    const stl = createSTL(mesh);
    expect(stl.byteLength).toBe(84 + (50 * mesh.indices.length) / 3);
    expect(new DataView(stl).getUint32(80, true)).toBe(mesh.indices.length / 3);
  });
  it.each(['plain', 'b'] as const)('writes glb for %s', (id) => {
    const glb = createGLB(bake(sources(paths), id, '#ff0000', 0), 'test');
    const view = new DataView(glb);
    expect(view.getUint32(8, true)).toBe(glb.byteLength);
    const json = JSON.parse(new TextDecoder().decode(new Uint8Array(glb, 20, view.getUint32(12, true))));
    expect('COLOR_0' in json.meshes[0].primitives[0].attributes).toBe(id !== 'plain');
  });
  it('puts the files in a usdz at multiples of 64 bytes', () => {
    const data = createUSDZ(bake(sources(paths), 'b', '', 0));
    const view = new DataView(data.buffer);
    let offset = 0;
    const names: string[] = [];
    while (view.getUint32(offset, true) === 0x04034b50) {
      const nameLength = view.getUint16(offset + 26, true);
      names.push(new TextDecoder().decode(data.subarray(offset + 30, offset + 30 + nameLength)));
      const start = offset + 30 + nameLength + view.getUint16(offset + 28, true);
      expect(start % 64).toBe(0);
      offset = start + view.getUint32(offset + 18, true);
    }
    expect(names).toEqual(['shape.usda', 'directions.png']);
  });
  it('finds every direction back in the colour image', () => {
    for (let i = 0; i < 200; i++) {
      const v = new Vector3(Math.sin(i), Math.cos(i * 1.7), Math.sin(i * 0.37 + 1)).normalize();
      const back = Vector3.FromArray(uvToDirection(...directionToUV(v.x, v.y, v.z)));
      expect(Vector3.Distance(v, back)).toBeLessThan(1e-6);
    }
  });
});
