import bspline from 'b-spline';

export const getMin = (data: number[]) => data.reduce((min, v) => (min < v ? min : v), Infinity);
export const getMax = (data: number[]) => data.reduce((max, v) => (max > v ? max : v), -Infinity);

/** maps the data onto [min, max], a constant series ends up halfway */
export const numberRemapping = (data: number[], min: number, max: number) => {
  const dataMin = getMin(data);
  const dataMax = getMax(data);

  if (dataMax - dataMin < 1e-9) return data.map(() => (min + max) * 0.5);

  const multiplier = (max - min) / (dataMax - dataMin);
  return data.map((v) => (v - dataMin) * multiplier + min);
};

/** average over the value itself and `neighbourCount` values on either side */
export const laplacianSmoothing = (data: number[], neighbourCount: number) => {
  if (neighbourCount < 1) return data;
  return data.map((_, i) => {
    const start = Math.max(0, i - neighbourCount);
    const end = Math.min(data.length - 1, i + neighbourCount);
    let sum = 0;
    for (let j = start; j <= end; j++) sum += data[j];
    return sum / (end - start + 1);
  });
};

/** linearly resamples the data to `count` values, keeping the first and the last one */
export const resample = (data: number[], count: number): number[] => {
  if (count === 1 || data.length === 1) return Array(count).fill(data[0]);
  const step = (data.length - 1) / (count - 1);

  return Array.from({ length: count }, (_, i) => {
    const t = Math.min(i * step, data.length - 1);
    const a = Math.min(Math.floor(t), data.length - 2);
    return data[a] + (data[a + 1] - data[a]) * (t - a);
  });
};

/** quadratic b-spline through the control values, t is clamped to [0, 1] */
export const sampleSpline = (t: number, values: number[]): number =>
  bspline(Math.min(1, Math.max(0, t)), 2, values.map((v) => [v]))[0];

export const VASE_PROFILE = [0.8, 0.9, 1, 0.9, 0.7, 0.4, 0.4, 0.2];
