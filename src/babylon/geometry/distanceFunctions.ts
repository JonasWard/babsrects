import { Vector3 } from '@babylonjs/core/Maths/math.vector.pure';

export const sdGyroid = (v: Vector3, scale: number): number => {
  const { x, y, z } = v.scale(scale);
  return Math.sin(x) * Math.cos(y) + Math.sin(y) * Math.cos(z) + Math.sin(z) * Math.cos(x);
};
