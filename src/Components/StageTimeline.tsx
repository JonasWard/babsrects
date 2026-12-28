import { Button } from '@/Components/ui/button';
import { Slider } from '@/Components/ui/slider';
import * as React from 'react';
import type { Stage } from '../babylon/geometry/meshGrowth';
import { growthSteps, MAX_STAGES, PLACES, STAGE_PRESETS } from '../generators/stages';

interface StageTimelineProps {
  stages: Stage[];
  onChange: (stages: Stage[]) => void;
  chosen: number;
  onChoose: (index: number) => void;
  /** pictures of the shape at the end of every stage, as far as they are there */
  pictures: (string | undefined)[];
  /** the step that is on screen, the last one is the finished shape */
  step: number;
  onStep: (step: number) => void;
  growing: boolean;
  /** below each other instead of next to each other */
  compact?: boolean;
}

const placeName = (stage: Stage) => PLACES.find((p) => p.id === stage.place).label;

const StageTimeline: React.FC<StageTimelineProps> = (props) => {
  const { stages, onChange, chosen, onChoose, pictures, step, onStep, growing, compact } = props;
  const total = growthSteps(stages);
  const add = () => {
    onChange([...stages, { ...stages[stages.length - 1], length: 30 }]);
    onChoose(stages.length);
  };

  return (
    <section className={compact ? 'stages compact' : 'stages'} aria-label='Stages'>
      <header>
        <h2>Stages</h2>
        <div className='stage-presets'>
          {STAGE_PRESETS.map((p) => (
            <Button
              key={p.label}
              variant='outline'
              size='xs'
              aria-pressed={stages === p.stages}
              onClick={() => {
                onChange(p.stages);
                onChoose(p.stages.length - 1);
              }}
            >
              {p.label}
            </Button>
          ))}
        </div>
        {stages.length < MAX_STAGES && (
          <Button variant='outline' size='xs' onClick={add}>
            Add stage
          </Button>
        )}
      </header>
      <div className='stage-blocks'>
        {stages.map((s, i) => (
          <button
            key={i}
            aria-pressed={i === chosen}
            style={compact ? undefined : { flexGrow: s.length }}
            onClick={() => onChoose(i)}
          >
            {pictures[i] ? <img src={pictures[i]} alt='' /> : <span className='no-picture' />}
            <span>
              <strong>{placeName(s)}</strong>
              <span>{s.length} steps</span>
            </span>
          </button>
        ))}
      </div>
      <div className='stage-moment'>
        <Slider
          min={0}
          max={total}
          value={[step]}
          disabled={growing}
          thumbLabels={['Moment in the growth']}
          onValueChange={([v]) => onStep(v)}
        />
        <span>
          {growing ? 'Growing' : step < total ? `Step ${step} of ${total}, exports are of the finished shape` : 'Finished'}
        </span>
      </div>
    </section>
  );
};

export default StageTimeline;
