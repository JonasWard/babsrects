import { Button } from '@/Components/ui/button';
import { Switch } from '@/Components/ui/switch';
import { CheckIcon, TriangleAlertIcon } from 'lucide-react';
import * as React from 'react';
import type { Stage } from '../babylon/geometry/meshGrowth';
import type { Light } from '../babylon/geometry/treeGrowth';
import { MATERIALS, MaterialId } from '../babylon/materials';
import { defaultValues, Generator, ParamValue, ParamValues } from '../generators';
import Choice from './Choice';
import Field from './Field';
import LightsField from './LightsField';
import NumberField from './NumberField';
import StageForm from './StageForm';

export interface Look {
  radius: number;
  divisions: number;
  material: MaterialId;
  color: string;
}

export const COLORS = [
  { value: '#ead9c3', label: 'Sand' },
  { value: '#e07a5b', label: 'Coral' },
  { value: '#f4f4f0', label: 'White' },
  { value: '#7fb8b0', label: 'Lagoon' },
  { value: '#6d7a80', label: 'Slate' },
];

interface ShapeSettingsProps {
  generator: Generator;
  values: ParamValues;
  onChange: (id: string, value: ParamValue) => void;
  onReset: () => void;
  look: Look;
  onLook: (look: Partial<Look>) => void;
  playing: boolean;
  onPlaying: (playing: boolean) => void;
  hasPaths: boolean;
  /** which light or stage */
  chosen: number;
  onChoose: (index: number) => void;
  /** the lights and stages are somewhere else */
  onlyNumbers?: boolean;
}

const ShapeSettings: React.FC<ShapeSettingsProps> = (props) => {
  const { generator, values, look, onLook } = props;
  const defaults = defaultValues(generator);
  const changed = generator.params.some((p) => values[p.id] !== defaults[p.id]);
  const animated = MATERIALS.find((m) => m.id === look.material).animated;

  return (
    <div className='settings'>
      <header>
        <h2>{generator.name}</h2>
        {changed && (
          <Button variant='link' size='xs' onClick={props.onReset}>
            Reset
          </Button>
        )}
      </header>
      <p>{generator.description}</p>

      {generator.params.map((p) => {
        if (p.kind === 'lights')
          return props.onlyNumbers ? null : (
            <LightsField
              key={p.id}
              lights={values[p.id] as Light[]}
              onChange={(v) => props.onChange(p.id, v)}
              chosen={props.chosen}
              onChoose={props.onChoose}
            />
          );
        if (p.kind === 'stages')
          return props.onlyNumbers ? null : (
            <StageForm
              key={p.id}
              stages={values[p.id] as Stage[]}
              onChange={(v) => props.onChange(p.id, v)}
              chosen={props.chosen}
              onChoose={props.onChoose}
            />
          );
        if (p.kind === 'choice')
          return (
            <Field key={p.id} label={p.label} hint={p.hint}>
              <Choice
                label={p.label}
                value={values[p.id] as string}
                options={p.options}
                onChange={(v) => props.onChange(p.id, v)}
              />
            </Field>
          );
        const note = p.note?.(values[p.id] as number);
        return (
          <React.Fragment key={p.id}>
            <NumberField
              label={p.label}
              hint={p.hint}
              unit={p.unit}
              min={p.min}
              max={p.max}
              step={p.step}
              value={values[p.id] as number}
              onChange={(v) => props.onChange(p.id, v)}
            />
            {note && (
              <p className={note.good ? 'note good' : 'note'}>
                {note.good ? <CheckIcon /> : <TriangleAlertIcon />}
                {note.text}
              </p>
            )}
          </React.Fragment>
        );
      })}

      <h3>Look</h3>
      {props.hasPaths && (
        <>
          <NumberField label='Tube radius' unit='mm' min={0.1} max={15} step={0.05} value={look.radius} onChange={(radius) => onLook({ radius })} />
          <NumberField label='Tube sides' min={3} max={24} value={look.divisions} onChange={(divisions) => onLook({ divisions })} />
        </>
      )}
      <Field label='Material'>
        <Choice
          label='Material'
          value={look.material}
          options={MATERIALS.map((m) => ({ value: m.id, label: m.label }))}
          onChange={(material: MaterialId) => onLook({ material })}
        />
      </Field>
      {look.material === 'plain' && (
        <Field label='Colour'>
          <div className='swatches' role='radiogroup' aria-label='Colour'>
            {COLORS.map((c) => (
              <button
                key={c.value}
                role='radio'
                aria-checked={look.color === c.value}
                aria-label={c.label}
                title={c.label}
                style={{ background: c.value }}
                onClick={() => onLook({ color: c.value })}
              />
            ))}
          </div>
        </Field>
      )}
      {animated && (
        <Field label='Animate'>
          <Switch aria-label='Animate' checked={props.playing} onCheckedChange={props.onPlaying} />
        </Field>
      )}
    </div>
  );
};

export default ShapeSettings;
