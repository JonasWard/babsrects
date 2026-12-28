import type { Light } from '../babylon/geometry/treeGrowth';

const light = (azimuth: number, height: number, strength = 1): Light => ({ azimuth, height, strength });

export const DEFAULT_LIGHTS = [light(0, 38, 1.1), light(180, 38, 0.6), light(90, 86, 0.7)];

export const LIGHT_PRESETS: { label: string; lights: Light[] }[] = [
  { label: 'One side', lights: [light(0, 38, 1.1)] },
  { label: 'Two sides', lights: [light(0, 35), light(180, 35)] },
  { label: 'All around', lights: [0, 72, 144, 216, 288].map((a) => light(a, 32, 0.8)) },
  { label: 'From above', lights: [light(90, 88, 0.8)] },
];

export const MIN_HEIGHT = 5;

const SIDES = ['From the right', 'From behind', 'From the left', 'From the front'];

/** as seen in the front view */
export const lightName = ({ azimuth, height }: Light) =>
  height >= 75 ? 'From above' : SIDES[Math.round((((azimuth % 360) + 360) % 360) / 90) % 4];

/** a light from the side that is furthest away from all the others */
export const oneMore = (lights: Light[]): Light => {
  const gap = (azimuth: number) =>
    lights
      .filter((l) => l.height < 75)
      .reduce((least, l) => {
        const turn = (((l.azimuth - azimuth) % 360) + 360) % 360;
        return Math.min(least, turn, 360 - turn);
      }, 360);
  // the front first, as that is where you are looking from
  const best = [270, 0, 180, 90, 315, 225, 45, 135].reduce((a, b) => (gap(b) > gap(a) ? b : a));
  return light(best, 35, 0.9);
};

/** the arrow keys turn a light, or lift it */
export const nudge = (l: Light, key: string): Light | undefined => {
  if (key === 'ArrowLeft') return { ...l, azimuth: l.azimuth + 5 };
  if (key === 'ArrowRight') return { ...l, azimuth: l.azimuth - 5 };
  if (key === 'ArrowUp') return { ...l, height: Math.min(90, l.height + 5) };
  if (key === 'ArrowDown') return { ...l, height: Math.max(MIN_HEIGHT, l.height - 5) };
};
