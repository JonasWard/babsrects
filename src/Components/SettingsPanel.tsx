import { Button } from '@/Components/ui/button';
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from '@/Components/ui/popover';
import { Switch } from '@/Components/ui/switch';
import * as React from 'react';
import { MATERIALS, MaterialId } from '../babylon/materials';
import { DEFAULT_GCODE_SETTINGS, GcodeSettings } from '../babylon/production/gcode';
import { defaultValues, Generator, ParamValue, ParamValues } from '../generators';
import Choice from './Choice';
import Field from './Field';
import NumberField from './NumberField';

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

interface SettingsPanelProps {
  generator: Generator;
  values: ParamValues;
  onChange: (id: string, value: ParamValue) => void;
  onReset: () => void;
  look: Look;
  onLook: (look: Partial<Look>) => void;
  playing: boolean;
  onPlaying: (playing: boolean) => void;
  hasPaths: boolean;
  busy: boolean;
  onExport: (kind: 'stl' | 'obj') => void;
  onExportGcode: (settings: GcodeSettings) => void;
}

const GcodeForm: React.FC<{ onDownload: (settings: GcodeSettings) => void }> = ({ onDownload }) => {
  const [settings, setSettings] = React.useState(DEFAULT_GCODE_SETTINGS);
  const set = (part: Partial<GcodeSettings>) => setSettings((s) => ({ ...s, ...part }));
  const setCenter = (axis: 'x' | 'y' | 'z') => (v: number) =>
    setSettings((s) => ({ ...s, center: { ...s.center, [axis]: v } }));

  return (
    <div className='gcode-form'>
      <NumberField label='Nozzle' unit='°C' min={0} max={300} value={settings.temperature} onChange={(temperature) => set({ temperature })} />
      <NumberField label='Extrusion' hint='Extruder units per mm of path' min={0.01} max={3} step={0.01} value={settings.extrusion} onChange={(extrusion) => set({ extrusion })} />
      <NumberField label='Speed' unit='mm/min' min={60} max={12000} step={60} value={settings.printSpeed} onChange={(printSpeed) => set({ printSpeed })} />
      <NumberField label='Centre x' unit='mm' min={0} max={1000} value={settings.center.x} onChange={setCenter('x')} />
      <NumberField label='Centre y' unit='mm' min={0} max={1000} value={settings.center.y} onChange={setCenter('y')} />
      <NumberField label='Bed height' hint='Z of the first layer on your machine' unit='mm' min={0} max={1000} step={0.1} value={settings.center.z} onChange={setCenter('z')} />
      <Button size='sm' className='mt-3 w-full' onClick={() => onDownload(settings)}>
        Download G-code
      </Button>
    </div>
  );
};

const SettingsPanel: React.FC<SettingsPanelProps> = (props) => {
  const { generator, values, look, onLook } = props;
  const [printing, setPrinting] = React.useState(false);
  React.useEffect(() => setPrinting(false), [generator]);
  const defaults = defaultValues(generator);
  const changed = generator.params.some((p) => values[p.id] !== defaults[p.id]);
  const animated = MATERIALS.find((m) => m.id === look.material).animated;

  return (
    <aside className='panel settings' aria-label='Settings'>
      <div className='settings-scroll'>
        <header>
          <h2>{generator.name}</h2>
          {changed && (
            <Button variant='link' size='xs' onClick={props.onReset}>
              Reset
            </Button>
          )}
        </header>
        <p>{generator.description}</p>

        {generator.params.map((p) =>
          p.kind === 'number' ? (
            <NumberField
              key={p.id}
              label={p.label}
              hint={p.hint}
              unit={p.unit}
              min={p.min}
              max={p.max}
              step={p.step}
              value={values[p.id] as number}
              onChange={(v) => props.onChange(p.id, v)}
            />
          ) : (
            <Field key={p.id} label={p.label} hint={p.hint}>
              <Choice
                label={p.label}
                value={values[p.id] as string}
                options={p.options}
                onChange={(v) => props.onChange(p.id, v)}
              />
            </Field>
          )
        )}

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

      <footer>
        <span>{look.material !== 'plain' && animated ? 'Export, without the shader pattern' : 'Export'}</span>
        <div className='exports'>
          <Button variant='outline' size='sm' disabled={props.busy} onClick={() => props.onExport('stl')}>STL</Button>
          <Button variant='outline' size='sm' disabled={props.busy} onClick={() => props.onExport('obj')}>OBJ</Button>
          <Popover open={printing} onOpenChange={setPrinting}>
            <PopoverTrigger asChild>
              <Button size='sm' disabled={props.busy || !props.hasPaths}>G-code</Button>
            </PopoverTrigger>
            <PopoverContent side='top' align='end' className='w-auto' aria-label='Printer settings'>
              <PopoverTitle>Printer settings</PopoverTitle>
              <GcodeForm
                onDownload={(settings) => {
                  setPrinting(false);
                  props.onExportGcode(settings);
                }}
              />
            </PopoverContent>
          </Popover>
        </div>
      </footer>
    </aside>
  );
};

export default SettingsPanel;
