import type { Place, Stage } from '../babylon/geometry/meshGrowth';

export const MAX_STAGES = 3;

export const PLACES: { id: Place; label: string }[] = [
  { id: 'everywhere', label: 'Everywhere' },
  { id: 'tips', label: 'At the tips' },
  { id: 'patches', label: 'In patches' },
  { id: 'top', label: 'Towards the top' },
];

const stage = (place: Place, length: number, strength: number, fold: number): Stage => ({ place, length, strength, fold });

export const STAGE_PRESETS: { label: string; stages: Stage[] }[] = [
  { label: 'Rough coral', stages: [stage('patches', 45, 0.5, 24), stage('tips', 35, 0.45, 17), stage('tips', 30, 0.9, 10)] },
  { label: 'Brain', stages: [stage('everywhere', 80, 0.4, 17)] },
  { label: 'Staghorn', stages: [stage('everywhere', 40, 0.4, 17), stage('tips', 60, 0.4, 14)] },
  { label: 'Lobes', stages: [stage('patches', 90, 0.4, 15)] },
  { label: 'Ruffled', stages: [stage('everywhere', 60, 0.5, 24), stage('tips', 45, 0.9, 10)] },
];

export const growthSteps = (stages: Stage[]) => stages.reduce((sum, s) => sum + s.length, 0);
