import { Vector3 } from '@babylonjs/core/Maths/math.vector.pure';
import { Mesh } from '@babylonjs/core/Meshes/mesh.pure';
import { Scene } from '@babylonjs/core/scene.pure';
import type { MaterialId } from '../babylon/materials';
import type { Stage, Surface } from '../babylon/geometry/meshGrowth';
import type { Light } from '../babylon/geometry/treeGrowth';
import type { Channel, Readings } from '../data';

export type ParamValue = number | string | Light[] | Stage[];
export type ParamValues = Record<string, ParamValue>;

/** a sphere around the shape */
export interface Surroundings {
  centre: number[];
  radius: number;
}

export type Param = { id: string; label: string; hint?: string } & (
  | { kind: 'number'; min: number; max: number; step?: number; unit?: string; value: number; note?: (value: number) => { good: boolean; text: string } }
  | { kind: 'choice'; options: { value: string; label: string }[]; value: string }
  // drawn as arrows in the 3D view, at `around`
  | { kind: 'lights'; value: Light[]; around: (values: any) => Surroundings }
  // on a timeline, that also goes back to earlier moments of the growth
  | { kind: 'stages'; value: Stage[] }
);

export interface Shape {
  /** shown as tubes, and printable */
  paths?: Vector3[][];
  /** anything that is not a tube */
  meshes?: (scene: Scene) => Mesh[];
}

export interface Preview {
  preview: Surface;
  /** how far the growth is, for shapes with stages */
  step?: number;
  /** the stage that just ended */
  ended?: number;
}

/** a path to add, or a surface to look at until the first path is there. Nothing is a moment to pause */
type Step = Vector3[] | Preview | undefined;

export interface Generator {
  id: string;
  name: string;
  group: string;
  description: string;
  params: Param[];
  /** readings that shape the result, empty when it does not depend on them */
  channels: Channel[];
  tubeRadius: number;
  material?: MaterialId;
  build?: (params: any, readings: Readings) => Shape;
  /** for shapes that take a while: what it yields is shown as soon as it is there */
  grow?: (params: any, readings: Readings) => Steps<Step>;
}

// the built-in type, as its name is taken by the interface above
type Steps<T> = globalThis.Generator<T, void, unknown>;

/** the setting of this kind, for the kinds of which a shape has one at most */
export const paramOf = <K extends Param['kind']>({ params }: Generator, kind: K) =>
  params.find((p) => p.kind === kind) as Extract<Param, { kind: K }> | undefined;

export const defaultValues = (generator: Generator): ParamValues =>
  Object.fromEntries(generator.params.map((p) => [p.id, p.value]));
