import { Vector3 } from '@babylonjs/core/Maths/math.vector.pure';

// all curves are z-up, just like the printer

/** a walk that keeps turning by small random amounts */
export const createDirectedCurve = (
  segmentLength: number,
  segmentVariation: number,
  maxTurn: number,
  count: number,
  random: () => number = Math.random
): Vector3[] => {
  let alpha = 0;
  let beta = 0;
  let gamma = 0;
  const points = [Vector3.Zero()];

  for (let i = 0; i < count; i++) {
    const direction = new Vector3(
      -Math.cos(alpha) * Math.sin(beta) * Math.sin(gamma) - Math.sin(alpha) * Math.cos(gamma),
      -Math.sin(alpha) * Math.sin(beta) * Math.sin(gamma) + Math.cos(alpha) * Math.cos(gamma),
      Math.cos(beta) * Math.sin(gamma)
    );
    const length = segmentLength * (1 + (random() - 0.5) * segmentVariation);
    points.push(points[i].add(direction.scale(length)));

    alpha += random() * maxTurn;
    beta += random() * maxTurn;
    gamma += random() * maxTurn;
  }

  return points;
};

export const createHelicalCurve = (
  radius: number,
  pitch: number,
  turns: number,
  divisions: number
): Vector3[] =>
  Array.from({ length: Math.round(turns * divisions) + 1 }, (_, i) => {
    const t = i / divisions;
    const angle = t * 2 * Math.PI;
    return new Vector3(radius * Math.cos(angle), radius * Math.sin(angle), pitch * t);
  });

export const createSinoidCurve = (
  amplitude: number,
  periodLength: number,
  periods: number,
  divisions: number
): Vector3[] =>
  Array.from({ length: Math.round(periods * divisions) + 1 }, (_, i) => {
    const t = i / divisions;
    return new Vector3((t - periods / 2) * periodLength, amplitude * Math.sin(t * 2 * Math.PI), 0);
  });

export const createLine = (start: Vector3, step: Vector3, count: number): Vector3[] =>
  Array.from({ length: count + 1 }, (_, i) => start.add(step.scale(i)));

/** closed circle, the last point equals the first */
export const createCircle = (center: Vector3, radius: number, divisions: number): Vector3[] =>
  Array.from({ length: divisions + 1 }, (_, i) => {
    const angle = ((i % divisions) / divisions) * 2 * Math.PI;
    return center.add(new Vector3(Math.cos(angle) * radius, Math.sin(angle) * radius, 0));
  });
