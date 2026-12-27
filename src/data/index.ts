import * as july23 from './23.07.2022';
import * as july24 from './24.07.2022';
import * as july24to25 from './24-25.07.2022';

export type Channel = 'light' | 'noise' | 'temperature' | 'humidity';
export type Readings = Record<Channel, number[]>;

export const CHANNELS: { id: Channel; label: string; unit: string; digits: number }[] = [
  { id: 'light', label: 'Light', unit: '', digits: 0 },
  { id: 'noise', label: 'Noise', unit: 'dB', digits: 1 },
  { id: 'temperature', label: 'Temperature', unit: '°C', digits: 1 },
  { id: 'humidity', label: 'Humidity', unit: '%', digits: 1 },
];

const toReadings = (d: typeof july23): Readings => ({
  light: d.lightValues,
  noise: d.noiseValues,
  temperature: d.temperature,
  humidity: d.humidity,
});

export const DATASETS: { id: string; label: string; readings: Readings }[] = [
  { id: '23', label: '23 July 2022', readings: toReadings(july23) },
  { id: '24', label: '24 July 2022', readings: toReadings(july24) },
  { id: '24-25', label: '24–25 July 2022', readings: toReadings(july24to25) },
];

export const readingCount = (r: Readings) => r.light.length;

export const sliceReadings = (r: Readings, [from, to]: [number, number]): Readings => ({
  light: r.light.slice(from, to + 1),
  noise: r.noise.slice(from, to + 1),
  temperature: r.temperature.slice(from, to + 1),
  humidity: r.humidity.slice(from, to + 1),
});
