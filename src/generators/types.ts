import { Vector3 } from '@babylonjs/core/Maths/math.vector.pure';
import { Mesh } from '@babylonjs/core/Meshes/mesh.pure';
import { Scene } from '@babylonjs/core/scene.pure';
import type { MaterialId } from '../babylon/materials';
import type { Channel, Readings } from '../data';

export type ParamValue = number | string;
export type ParamValues = Record<string, ParamValue>;

export type Param = { id: string; label: string; hint?: string } & (
  | { kind: 'number'; min: number; max: number; step?: number; unit?: string; value: number }
  | { kind: 'choice'; options: { value: string; label: string }[]; value: string }
);

export interface Shape {
  /** shown as tubes, and printable */
  paths?: Vector3[][];
  /** anything that is not a tube */
  meshes?: (scene: Scene) => Mesh[];
}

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
  /** for shapes that take a while: every yielded path is shown as soon as it is there */
  grow?: (params: any, readings: Readings) => Steps<Vector3[] | undefined>;
}

// the built-in type, as its name is taken by the interface above
type Steps<T> = globalThis.Generator<T, void, unknown>;

export const defaultValues = (generator: Generator): ParamValues =>
  Object.fromEntries(generator.params.map((p) => [p.id, p.value]));
