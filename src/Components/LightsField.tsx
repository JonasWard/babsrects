import { Button } from '@/Components/ui/button';
import { Slider } from '@/Components/ui/slider';
import { XIcon } from 'lucide-react';
import * as React from 'react';
import type { Light } from '../babylon/geometry/treeGrowth';
import { LIGHT_PRESETS, lightName, MIN_HEIGHT, nudge, oneMore } from '../generators/lights';
import { followPointer } from './followPointer';

interface LightsFieldProps {
  lights: Light[];
  onChange: (lights: Light[]) => void;
  /** index of the light that is also marked in the 3D view */
  chosen: number;
  onChoose: (index: number) => void;
  /** one light at a time, with a dial that is large enough for a thumb */
  compact?: boolean;
}

const HORIZON = 24;

/** the sky from above: the edge is the horizon, the middle is straight overhead */
const LightDial: React.FC<{ light: Light; onChange: (light: Light) => void; onGrab: () => void }> = ({
  light,
  onChange,
  onGrab,
}) => {
  const angle = (light.azimuth * Math.PI) / 180;
  const distance = HORIZON * (1 - light.height / 90);
  const [x, y] = [28 + distance * Math.cos(angle), 28 - distance * Math.sin(angle)];

  return (
    <button
      className='light-dial'
      aria-label={`Aim the light ${lightName(light).toLowerCase()}, by dragging or with the arrow keys`}
      onPointerDown={(e) => {
        onGrab();
        const box = e.currentTarget;
        const aim = (px: number, py: number) => {
          const [dx, dy] = [(px / box.clientWidth) * 56 - 28, 28 - (py / box.clientHeight) * 56];
          onChange({
            ...light,
            azimuth: Math.round((Math.atan2(dy, dx) * 180) / Math.PI),
            height: Math.round(Math.max(MIN_HEIGHT, 90 * (1 - Math.min(1, Math.hypot(dx, dy) / HORIZON)))),
          });
        };
        followPointer(e, box, aim);
      }}
      onKeyDown={(e) => {
        const next = nudge(light, e.key);
        if (!next) return;
        e.preventDefault();
        onGrab();
        onChange(next);
      }}
    >
      <svg viewBox='0 0 56 56' aria-hidden>
        <circle className='sky' cx={28} cy={28} r={26} />
        <circle className='halfway' cx={28} cy={28} r={HORIZON / 2} />
        <line x1={x} y1={y} x2={28} y2={28} />
        <circle className='tree' cx={28} cy={28} r={3} />
        <circle className='sun' cx={x} cy={y} r={5} />
      </svg>
    </button>
  );
};

const LightsField: React.FC<LightsFieldProps> = ({ lights, onChange, chosen, onChoose, compact }) => {
  const replace = (index: number) => (light: Light) => onChange(lights.map((l, i) => (i === index ? light : l)));
  const remove = (index: number) => {
    onChange(lights.filter((_, i) => i !== index));
    onChoose(Math.max(0, index - 1));
  };
  const add = () => {
    onChange([...lights, oneMore(lights)]);
    onChoose(lights.length);
  };
  const presets = (
    <div className='presets'>
      {LIGHT_PRESETS.map((p) => (
        <Button
          key={p.label}
          variant='outline'
          size='xs'
          aria-pressed={lights === p.lights}
          onClick={() => {
            onChange(p.lights);
            onChoose(0);
          }}
        >
          {p.label}
        </Button>
      ))}
    </div>
  );
  const strength = (light: Light, index: number) => (
    <Slider
      min={0.1}
      max={1.2}
      step={0.05}
      value={[light.strength]}
      thumbLabels={[`Strength of the light ${lightName(light).toLowerCase()}`]}
      onValueChange={([v]) => {
        onChoose(index);
        replace(index)({ ...light, strength: v });
      }}
    />
  );
  const none = lights.length === 0 && <p>Without light the tree grows straight up.</p>;
  const percent = (light: Light) => `${Math.round(light.strength * 100)}%`;

  if (compact) {
    const light = lights[chosen];
    return (
      <section className='lights compact' aria-label='Lights'>
        {presets}
        {lights.length > 0 && (
          <div className='light-tabs'>
            {lights.map((l, i) => (
              <Button key={i} variant='outline' size='sm' aria-pressed={i === chosen} onClick={() => onChoose(i)}>
                {lightName(l)}
              </Button>
            ))}
          </div>
        )}
        {none}
        {light && (
          <div className='light'>
            <LightDial light={light} onChange={replace(chosen)} onGrab={() => {}} />
            <div>
              <strong>{lightName(light)}</strong>
              <span>{light.height}° high</span>
              <div className='light-strength'>
                <span>Strength</span>
                <span>{percent(light)}</span>
              </div>
              {strength(light, chosen)}
            </div>
          </div>
        )}
        <div className='light-buttons'>
          <Button variant='outline' size='sm' onClick={add}>
            Add light
          </Button>
          {light && (
            <Button variant='outline' size='sm' onClick={() => remove(chosen)}>
              Remove light
            </Button>
          )}
        </div>
        <p>The circle is the sky from above: the edge is the horizon, the middle is straight overhead.</p>
      </section>
    );
  }

  return (
    <section className='lights' aria-label='Lights'>
      <header>
        <h3>Lights</h3>
        <span>{lights.length === 1 ? '1 light' : `${lights.length} lights`}</span>
      </header>
      {presets}
      {none}
      <ul>
        {lights.map((l, i) => (
          <li key={i} className={i === chosen ? 'light chosen' : 'light'}>
            <LightDial light={l} onChange={replace(i)} onGrab={() => onChoose(i)} />
            <div>
              <div className='light-strength'>
                <strong>{lightName(l)}</strong>
                <span>{percent(l)}</span>
              </div>
              {strength(l, i)}
            </div>
            <Button
              variant='ghost'
              size='icon-sm'
              aria-label={`Remove the light ${lightName(l).toLowerCase()}`}
              onClick={() => remove(i)}
            >
              <XIcon />
            </Button>
          </li>
        ))}
      </ul>
      <Button variant='outline' size='sm' className='w-full' onClick={add}>
        Add light
      </Button>
    </section>
  );
};

export default LightsField;
