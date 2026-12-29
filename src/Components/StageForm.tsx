import { Button } from '@/Components/ui/button';
import * as React from 'react';
import type { Place, Stage } from '../babylon/geometry/meshGrowth';
import { PLACES } from '../generators/stages';
import NumberField from './NumberField';

interface StageFormProps {
  stages: Stage[];
  onChange: (stages: Stage[]) => void;
  chosen: number;
  onChoose: (index: number) => void;
}

const DRAWINGS: Record<Place, string> = {
  everywhere: 'M20 6a10 10 0 1 1-.01 0M20 2V.500M20 30v1.500M6 16H4.500M34 16h1.500M10 6L9 5M30 6l1-1M10 26l-1 1M30 26l1 1',
  tips: 'M20 30V14M20 22L10 10M20 22L30 10M20 14V3M10 10V4M10 10L4 8M30 10V4M30 10l6-2',
  patches: 'M12 24C4 22 5 12 12 11C13 3 24 2 26 9C36 8 37 20 29 22C26 29 16 30 12 24M14 15c3-2 5 0 5 3M25 13c3 0 4 2 3 5',
  top: 'M8 29C6 16 12 10 20 10S34 16 32 29ZM20 7V1M16.500 4L20 .800L23.500 4',
};

const StageForm: React.FC<StageFormProps> = ({ stages, onChange, chosen, onChoose }) => {
  const stage = stages[chosen] ?? stages[0];
  const set = (part: Partial<Stage>) => onChange(stages.map((s) => (s === stage ? { ...s, ...part } : s)));

  return (
    <section className='stage-form' aria-label='Stage'>
      <header>
        <h3>Where it grows</h3>
        <span>
          Stage {stages.indexOf(stage) + 1} of {stages.length}
        </span>
      </header>
      <div className='places'>
        {PLACES.map((p) => (
          <Button key={p.id} variant='outline' aria-pressed={p.id === stage.place} onClick={() => set({ place: p.id })}>
            <svg viewBox='0 0 40 32' aria-hidden>
              <path d={DRAWINGS[p.id]} />
            </svg>
            {p.label}
          </Button>
        ))}
      </div>
      <NumberField label='Length' unit='steps' min={10} max={150} value={stage.length} onChange={(length) => set({ length })} />
      <NumberField label='Strength' hint='How fast new surface appears' min={0.05} max={1} step={0.05} value={stage.strength} onChange={(strength) => set({ strength })} />
      <NumberField label='Fold size' hint='How far folds stay apart. Small folds stay small, as there is a limit to the number of points' unit='mm' min={6} max={40} value={stage.fold} onChange={(fold) => set({ fold })} />
      {stages.length > 1 && (
        <Button
          variant='outline'
          size='sm'
          className='mt-2 w-full'
          onClick={() => {
            onChange(stages.filter((s) => s !== stage));
            onChoose(Math.max(0, chosen - 1));
          }}
        >
          Remove stage
        </Button>
      )}
    </section>
  );
};

export default StageForm;
