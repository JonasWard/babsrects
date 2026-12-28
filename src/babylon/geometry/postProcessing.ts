import { Vector2, Vector3 } from '@babylonjs/core/Maths/math.vector.pure';
import { sdGyroid } from './distanceFunctions';

export type OffsetFunction = (v: Vector2, h: number, hIndex: number) => number;

/** outward normals (for a counter clockwise, closed polygon), longer in the corners so the sides shift evenly */
const getOffsetDirections = (vs: Vector2[]): Vector2[] => {
  const normals = vs.map((v, i) => {
    const d = vs[(i + 1) % vs.length].subtract(v).normalize();
    return new Vector2(d.y, -d.x);
  });

  return normals.map((n1, i) => {
    const n0 = normals[(i + normals.length - 1) % normals.length];
    const miter = n0.add(n1);
    if (miter.length() < 1e-6) return n1;
    miter.normalize();
    // limited, or a sharp corner would shoot off towards infinity
    return miter.scale(1 / Math.max(Vector2.Dot(miter, n1), 0.5));
  });
};

/** shifts a closed polygon outwards by the amount the value function returns */
export const offsetPolyline = (
  vs: Vector2[],
  h: number,
  hIndex: number,
  valueFunction: OffsetFunction
): Vector2[] => {
  const offsetDirections = getOffsetDirections(vs);
  return vs.map((v, i) => v.add(offsetDirections[i].scale(valueFunction(v, h, hIndex))));
};

/** gyroid relief of which the frequency depends on the amount of light at that layer */
export const lightGyroidRelief =
  (amplitude: number, lightValues: number[]): OffsetFunction =>
  (v, h, hIndex) => {
    const light = lightValues[Math.min(hIndex, lightValues.length - 1)];
    const wave = sdGyroid(new Vector3(v.x, v.y, h), 0.1) * light * 0.00004;
    return (Math.sin(wave) + 1) * amplitude;
  };
