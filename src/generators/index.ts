import { Vector2, Vector3 } from '@babylonjs/core/Maths/math.vector.pure';
import { Growth } from '../babylon/geometry/differentialGrowth';
import {
  createCircle,
  createDirectedCurve,
  createHelicalCurve,
  createLine,
  createSinoidCurve,
} from '../babylon/geometry/directedCurve';
import { lightGyroidRelief, offsetPolyline } from '../babylon/geometry/postProcessing';
import { MeshGrowth } from '../babylon/geometry/meshGrowth';
import { profile } from '../babylon/geometry/rrreefsProfile';
import { sliceBranches, sliceMesh } from '../babylon/geometry/slicing';
import { createSurface } from '../babylon/geometry/surface';
import { SELF_SUPPORTING_ANGLE, TreeGrowth } from '../babylon/geometry/treeGrowth';
import { VolumetricCell, VolumetricMesh } from '../babylon/geometry/volumetricMesh';
import { laplacianSmoothing, numberRemapping, resample, sampleSpline, VASE_PROFILE } from '../shapeGen/dataHandling';
import { dataToColumn, lightAndSoundToWall } from '../shapeGen/dataToShape';
import { DEFAULT_LIGHTS } from './lights';
import { seededRandom } from './random';
import type { Generator, Param } from './types';

export * from './types';

const number = (
  id: string,
  label: string,
  value: number,
  min: number,
  max: number,
  step = 1,
  unit?: string,
  hint?: string
): Param => ({ kind: 'number', id, label, value, min, max, step, unit, hint });

const layers = (value: number, max = 400) => number('layers', 'Layers', value, 2, max);
const layerHeight = (value: number) => number('layerHeight', 'Layer height', value, 0.5, 10, 0.1, 'mm');
const seed = number('seed', 'Seed', 1, 1, 100, 1, undefined, 'Another number gives another variation');

const depthProfile = (value: string): Param => ({
  kind: 'choice',
  id: 'profile',
  label: 'Depth profile',
  hint: 'How the depth changes from bottom to top',
  value,
  options: [
    { value: 'straight', label: 'Straight' },
    { value: 'taper', label: 'Taper' },
    { value: 'vase', label: 'Vase' },
    { value: 'light', label: 'Light readings' },
  ],
});

/** the depth never goes all the way to zero at the top, hence the bit of extra height */
const profileFunction = (kind: string, height: number, light: number[]) => {
  const domain = height * 1.25;
  if (kind === 'taper') return (z: number) => 1 - z / domain;
  if (kind === 'vase') return (z: number) => sampleSpline(z / domain, VASE_PROFILE);
  if (kind === 'light') {
    const values = numberRemapping(laplacianSmoothing(resample(light, 100), 12), 0.2, 1);
    return (z: number) => sampleSpline(z / domain, values);
  }
  return () => 1;
};

const wall: Generator = {
  id: 'wall',
  name: 'Light & sound wall',
  group: 'From readings',
  description: 'One continuous line. Light pushes one side out, noise the other.',
  channels: ['light', 'noise'],
  tubeRadius: 1.5,
  params: [
    layers(200),
    layerHeight(2),
    number('width', 'Width', 50, 0, 200, 1, 'mm'),
    number('depth', 'Depth', 250, 50, 500, 5, 'mm'),
    number('relief', 'Relief', 150, 0, 300, 5, 'mm', 'How far the highest reading pushes the wall out'),
    number('resolution', 'Points per side', 2, 2, 20),
    number('smoothing', 'Smoothing', 10, 0, 50, 1, undefined, 'Readings averaged on either side'),
    number('rounding', 'Round corners', 3, 0, 5),
    depthProfile('taper'),
    number('base', 'Base passes', 0, 0, 10, 1, undefined, 'Repeats the first layer flat on the bed'),
  ],
  build: (p, readings) => ({
    paths: [
      lightAndSoundToWall(
        resample(laplacianSmoothing(readings.light, p.smoothing), p.layers),
        resample(laplacianSmoothing(readings.noise, p.smoothing), p.layers),
        {
          layerHeight: p.layerHeight,
          width: p.width,
          depth: p.depth,
          relief: p.relief,
          resolution: p.resolution,
          scaleFunction: profileFunction(p.profile, p.layers * p.layerHeight, readings.light),
          catmullCount: p.rounding,
          extraBottomLayers: p.base,
        }
      ),
    ],
  }),
};

const column: Generator = {
  id: 'column',
  name: 'Four-corner column',
  group: 'From readings',
  description: 'Every corner follows one reading, climbing in a single spiral.',
  channels: ['temperature', 'humidity', 'light', 'noise'],
  tubeRadius: 1.5,
  params: [
    layers(200),
    layerHeight(2),
    number('minRadius', 'Smallest radius', 180, 10, 400, 5, 'mm'),
    number('maxRadius', 'Largest radius', 240, 10, 400, 5, 'mm'),
    number('between', 'Points in between', 0, 0, 12, 1, undefined, 'Extra points between two corners, on the average radius'),
    number('smoothing', 'Smoothing', 5, 0, 50, 1, undefined, 'Readings averaged on either side'),
    number('rounding', 'Round corners', 3, 0, 5),
    depthProfile('light'),
    number('base', 'Base passes', 0, 0, 10, 1, undefined, 'Repeats the first layer flat on the bed'),
  ],
  build: (p, readings) => ({
    paths: [
      dataToColumn(
        [readings.temperature, readings.humidity, readings.light, readings.noise].map((d) =>
          laplacianSmoothing(resample(d, p.layers), p.smoothing)
        ),
        {
          minRadius: p.minRadius,
          maxRadius: p.maxRadius,
          layerHeight: p.layerHeight,
          scaleFunction: profileFunction(p.profile, p.layers * p.layerHeight, readings.light),
          catmullCount: p.rounding,
          extraBottomLayers: p.base,
          inBetweenPositions: p.between,
        }
      ),
    ],
  }),
};

/** the line stops growing at this number of points, the layers continue */
const MAX_LINE_POINTS = 12000;
/** and the shape is finished at this number, as phones run out of memory with much more */
const MAX_POINTS = 450000;

const growth: Generator = {
  id: 'growth',
  name: 'Differential growth',
  group: 'Growth',
  description: 'A ring that keeps growing inside a boundary, one layer at a time. Light sets the relief.',
  channels: ['light'],
  tubeRadius: 1.2,
  params: [
    number('layers', 'Layers', 60, 2, 400, 1, undefined, 'A very detailed shape stops earlier, at 450,000 points'),
    layerHeight(2.5),
    number('steps', 'Steps per layer', 4, 1, 60),
    number('radius', 'Start radius', 40, 5, 300, 1, 'mm'),
    number('boundary', 'Boundary radius', 110, 20, 500, 1, 'mm'),
    number('spacing', 'Spacing', 14, 4, 100, 1, 'mm', 'Points closer than this push each other away. The line can cross itself when it is very small'),
    number('repulsion', 'Repulsion', 0.75, 0.05, 3, 0.05, undefined, 'How hard points push. The line can cross itself above 2'),
    number('smoothing', 'Stiffness', 0.5, 0, 1, 0.05, undefined, 'How straight the line tries to be. It can cross itself at 0'),
    number('insertion', 'Random growth', 0.01, 0, 0.5, 0.005),
    number('relief', 'Relief', 0, 0, 20, 0.1, 'mm', 'Pushes the line outwards in waves. Folds can touch above 5 mm'),
    seed,
  ],
  *grow(p, readings) {
    const ring = (radius: number, spacing: number) =>
      createCircle(Vector3.Zero(), radius, Math.max(12, Math.round((2 * Math.PI * radius) / spacing)))
        .slice(0, -1)
        .map((v) => new Vector2(v.x, v.y));

    const curve = new Growth({
      vs: ring(Math.min(p.radius, p.boundary - 1), p.spacing / 5),
      repulsion: p.repulsion,
      repulsionRadius: p.spacing,
      attractionRadius: p.spacing / 4,
      smoothingValue: p.smoothing,
      randomInsertionRate: p.insertion,
      random: seededRandom(p.seed),
      maxRadius: p.boundary,
    });
    const boundary = ring(p.boundary, p.spacing / 5);
    const relief = lightGyroidRelief(p.relief, resample(readings.light, p.layers));

    let points = 0;
    for (let layer = 0; layer < p.layers && points < MAX_POINTS; layer++) {
      points += curve.vs.length;
      const h = layer * p.layerHeight;
      const polygon = p.relief > 0 ? offsetPolyline(curve.polygon(), h, layer, relief) : curve.polygon();
      yield [...polygon, polygon[0]].map((v) => new Vector3(v.x, v.y, h));

      for (let i = 0; i < p.steps && layer < p.layers - 1; i++) {
        if (curve.vs.length < MAX_LINE_POINTS) curve.grow(boundary);
        yield undefined;
      }
    }
  },
};

/** steps without new points at the end, for the folds to settle */
const SETTLING_STEPS = 20;
const SMOOTHING_ROUNDS = 10;

const blob: Generator = {
  id: 'blob',
  name: 'Growing blob',
  group: 'Growth',
  description:
    'A sphere that grows into folds like coral, and is cut into layers when it is done. It has overhangs, so it needs support or a material that can take them.',
  channels: [],
  tubeRadius: 1,
  params: [
    number('steps', 'Growth steps', 80, 10, 300),
    number('radius', 'Start radius', 25, 10, 100, 1, 'mm'),
    number('boundary', 'Boundary radius', 100, 30, 300, 1, 'mm', 'The folds stay inside a sphere of this size'),
    number('detail', 'Detail', 5, 3, 15, 0.5, 'mm', 'Size of the triangles. The folds get smaller with it, and so does the shape'),
    number('rate', 'Growth rate', 0.02, 0.005, 0.1, 0.005, undefined, 'Faster gives more and tighter folds'),
    number('repulsion', 'Repulsion', 0.6, 0.1, 1.5, 0.05, undefined, 'How hard the folds push each other away'),
    number('stiffness', 'Stiffness', 0.6, 0.1, 1, 0.05, undefined, 'How smooth the surface tries to be. Folds can touch when it is low'),
    layerHeight(2),
    seed,
  ],
  *grow(p) {
    const surface = new MeshGrowth({
      radius: Math.min(p.radius, p.boundary - 1),
      boundary: p.boundary,
      edgeLength: p.detail,
      rate: p.rate,
      repulsion: p.repulsion,
      stiffness: p.stiffness,
      random: seededRandom(p.seed),
    });
    yield { preview: surface };
    for (let i = 0; i < p.steps + SETTLING_STEPS; i++) {
      if (i < p.steps) surface.grow();
      else surface.relax();
      yield { preview: surface };
    }
    surface.smooth(SMOOTHING_ROUNDS);
    yield { preview: surface };

    for (const paths of sliceMesh(surface.positions, surface.indices, p.layerHeight)) {
      yield* paths;
      yield undefined;
    }
  },
};

const tree: Generator = {
  id: 'tree',
  name: 'Growing tree',
  group: 'Growth',
  description: 'Branches grow towards the light. More light on a side gives more branches there.',
  channels: [],
  tubeRadius: 0.8,
  params: [
    {
      kind: 'lights',
      id: 'lights',
      label: 'Lights',
      value: DEFAULT_LIGHTS,
      around: (p) => ({ centre: [0, 0, p.trunk + p.crown * 0.88], radius: p.crown * 1.4 }),
    },
    {
      ...number('angle', 'Branch angle', SELF_SUPPORTING_ANGLE, 10, 75, 1, '°', 'No branch is flatter than this'),
      note: (v) =>
        v >= SELF_SUPPORTING_ANGLE
          ? { good: true, text: 'Prints without support' }
          : { good: false, text: 'Flat branches may need support' },
    } as Param,
    number('crown', 'Crown size', 78, 30, 200, 1, 'mm', 'How far the branches reach towards a light'),
    number('trunk', 'Trunk height', 26, 5, 120, 1, 'mm'),
    number('density', 'Density', 700, 100, 2000, 50, undefined, 'Number of points of light that branches grow towards'),
    number('twig', 'Twig thickness', 3, 1.5, 8, 0.1, 'mm', 'Of the thinnest branches. The others follow from what they carry'),
    number('gnarliness', 'Gnarliness', 0, 0, 1, 0.05),
    layerHeight(1.6),
    seed,
  ],
  *grow(p) {
    const branches = new TreeGrowth({ ...p, random: seededRandom(p.seed) });
    yield { preview: branches.surface() };
    while (branches.grow()) yield { preview: branches.surface() };

    for (const paths of sliceBranches(branches.pieces(), p.layerHeight)) {
      yield* paths;
      yield undefined;
    }
  },
};

const reef: Generator = {
  id: 'reef',
  name: 'Reef profile',
  group: 'Curves',
  description: 'Stacked slots with two round ends, made for shader patterns.',
  channels: [],
  tubeRadius: 2.75,
  material: 'd',
  params: [
    number('rows', 'Rows', 60, 1, 150),
    number('spacing', 'Row height', 5, 1, 20, 0.5, 'mm'),
    number('length', 'Straight part', 150, 1, 400, 1, 'mm'),
    number('radius', 'End radius', 150, 10, 300, 1, 'mm'),
    number('step', 'Point distance', 5, 2, 40, 1, 'mm'),
  ],
  build: (p) => ({
    paths: Array.from({ length: p.rows }, (_, i) => profile(p.length, p.radius, p.step, i * p.spacing)),
  }),
};

const circles: Generator = {
  id: 'circles',
  name: 'Circle stack',
  group: 'Curves',
  description: 'The plain cylinder used as a printer test.',
  channels: [],
  tubeRadius: 2.2,
  params: [
    number('layers', 'Layers', 6, 1, 200),
    layerHeight(4),
    number('radius', 'Radius', 125, 5, 300, 1, 'mm'),
    number('divisions', 'Points per circle', 64, 3, 256),
  ],
  build: (p) => ({
    paths: Array.from({ length: p.layers }, (_, i) =>
      createCircle(new Vector3(0, 0, i * p.layerHeight), p.radius, p.divisions)
    ),
  }),
};

const helix: Generator = {
  id: 'helix',
  name: 'Helix',
  group: 'Curves',
  description: 'A coil with a constant pitch.',
  channels: [],
  tubeRadius: 2.5,
  params: [
    number('radius', 'Radius', 50, 1, 200, 1, 'mm'),
    number('pitch', 'Pitch', 12, 1, 100, 0.5, 'mm', 'Height gained every turn'),
    number('turns', 'Turns', 12, 0.5, 60, 0.5),
    number('divisions', 'Points per turn', 64, 6, 200),
  ],
  build: (p) => ({ paths: [createHelicalCurve(p.radius, p.pitch, p.turns, p.divisions)] }),
};

const sine: Generator = {
  id: 'sine',
  name: 'Sine wave',
  group: 'Curves',
  description: 'A single flat wave.',
  channels: [],
  tubeRadius: 3,
  params: [
    number('amplitude', 'Amplitude', 60, 1, 200, 1, 'mm'),
    number('period', 'Period', 50, 5, 200, 1, 'mm'),
    number('periods', 'Periods', 6, 0.5, 40, 0.5),
    number('divisions', 'Points per period', 48, 6, 200),
  ],
  build: (p) => ({ paths: [createSinoidCurve(p.amplitude, p.period, p.periods, p.divisions)] }),
};

const walk: Generator = {
  id: 'walk',
  name: 'Wandering line',
  group: 'Curves',
  description: 'A line that keeps turning by small random amounts.',
  channels: [],
  tubeRadius: 4,
  params: [
    number('count', 'Points', 2000, 10, 10000, 10),
    number('length', 'Point distance', 1, 0.1, 10, 0.1, 'mm'),
    number('variation', 'Distance variation', 0.2, 0, 1, 0.05),
    number('turn', 'Turn', 0.06, 0.001, 0.5, 0.001, 'rad', 'Largest change of direction per point'),
    seed,
  ],
  build: (p) => ({
    paths: [createDirectedCurve(p.length, p.variation, p.turn, p.count, seededRandom(p.seed))],
  }),
};

const lines: Generator = {
  id: 'lines',
  name: 'Line field',
  group: 'Curves',
  description: 'Straight lines above each other, a blank canvas for the shaders.',
  channels: [],
  tubeRadius: 2.75,
  material: 'c',
  params: [
    number('rows', 'Rows', 40, 1, 150),
    number('spacing', 'Row height', 5, 1, 20, 0.5, 'mm'),
    number('length', 'Length', 300, 10, 600, 10, 'mm'),
    number('step', 'Point distance', 3, 1, 20, 1, 'mm'),
  ],
  build: (p) => ({
    paths: Array.from({ length: p.rows }, (_, i) =>
      createLine(new Vector3(-p.length / 2, 0, i * p.spacing), new Vector3(p.step, 0, 0), Math.ceil(p.length / p.step))
    ),
  }),
};

const voxels: Generator = {
  id: 'voxels',
  name: 'Voxel cells',
  group: 'Volumes',
  description: 'Half-edge cells extruded from a grid, as solids or as rounded frames.',
  channels: [],
  tubeRadius: 0.8,
  params: [
    {
      kind: 'choice',
      id: 'display',
      label: 'Show as',
      value: 'frames',
      options: [
        { value: 'frames', label: 'Frames' },
        { value: 'solid', label: 'Solids' },
      ],
    },
    number('x', 'Cells in x', 4, 1, 8),
    number('y', 'Cells in y', 4, 1, 8),
    number('z', 'Cells in z', 3, 1, 8),
    number('size', 'Cell size', 20, 2, 60, 1, 'mm'),
    number('fill', 'Filled', 0.5, 0.05, 1, 0.05, undefined, 'Share of the grid that has a cell'),
    seed,
  ],
  build: (p) => {
    const random = seededRandom(p.seed);
    const cells: VolumetricCell[] = [];

    for (let k = 0; k < p.z; k++) {
      const plane = VolumetricCell.simplePlanarCell(p.x, p.y, p.size, k * p.size);
      const filled = plane.faces.map((_, i) => i).filter(() => random() < p.fill);
      if (filled.length > 0) cells.push(...plane.extrudeUpwards(filled, p.size, true, false).slice(1));
    }

    const mesh = new VolumetricMesh(cells);
    if (p.display === 'solid') return { meshes: (scene) => mesh.cells.map((c) => c.babylonMesh(scene)) };
    return {
      paths: mesh.getPolygons().map((polygon) =>
        [...polygon, polygon[0]].map((v) => new Vector3(v.x, v.y, v.z))
      ),
    };
  },
};

const surface: Generator = {
  id: 'surface',
  name: 'Dynamic surface',
  group: 'Volumes',
  description: 'A flat sheet that the shaders lift up.',
  channels: [],
  tubeRadius: 1,
  material: 'c',
  params: [
    number('x', 'Cells in x', 150, 1, 300),
    number('y', 'Cells in y', 150, 1, 300),
    number('size', 'Cell size', 2, 0.5, 10, 0.5, 'mm'),
  ],
  build: (p) => ({ meshes: (scene) => [createSurface(p.size, p.x, p.y, scene)] }),
};

export const GENERATORS: Generator[] = [
  wall, column, growth, blob, tree, reef, circles, helix, sine, walk, lines, voxels, surface,
];
