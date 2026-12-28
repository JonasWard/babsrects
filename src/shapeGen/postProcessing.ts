import { Vector3 } from '@babylonjs/core/Maths/math.vector.pure';

/**
 * One round of Catmull-Clark style smoothing of an open polyline.
 * The first and last point stay where they are.
 */
const catmullPolyline = (vs: Vector3[]): Vector3[] => {
  const result = [vs[0]];

  for (let i = 0; i < vs.length - 1; i++) {
    const mid = vs[i].add(vs[i + 1]).scale(0.5);
    if (i > 0) {
      const previousMid = vs[i - 1].add(vs[i]).scale(0.5);
      result.push(previousMid.add(mid).scale(0.5).add(vs[i]).scale(0.5));
    }
    result.push(mid);
  }

  result.push(vs[vs.length - 1]);
  return result;
};

export const catmullPolylineN = (vs: Vector3[], n: number): Vector3[] => {
  if (vs.length < 3) return vs;
  for (let i = 0; i < Math.min(n, 10); i++) vs = catmullPolyline(vs);
  return vs;
};

const catmullPolygon = (vs: Vector3[]): Vector3[] => {
  const midPoints = vs.map((v, i) => v.add(vs[(i + 1) % vs.length]).scale(0.5));
  return midPoints.flatMap((m, i) => [
    m
      .add(midPoints[(i + midPoints.length - 1) % midPoints.length])
      .scale(0.5)
      .add(vs[i])
      .scale(0.5),
    m,
  ]);
};

export const catmullPolygonN = (vs: Vector3[], n: number): Vector3[] => {
  for (let i = 0; i < Math.min(n, 10); i++) vs = catmullPolygon(vs);
  return vs;
};

/** scales the depth (y) of a position depending on its height */
export const positionScaling = (v: Vector3, f: (z: number) => number): Vector3 =>
  new Vector3(v.x, v.y * f(v.z), v.z);

/** turns stacked layers into one continuous, steadily climbing path */
export const tweeningZ = (layers: Vector3[][], layerHeight: number): Vector3[] =>
  layers.flatMap((layer) => {
    const zStep = layerHeight / layer.length;
    return layer.map((v, i) => new Vector3(v.x, v.y, v.z + zStep * i));
  });
