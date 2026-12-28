import { Button } from '@/Components/ui/button';
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from '@/Components/ui/popover';
import * as React from 'react';
import { DEFAULT_GCODE_SETTINGS, GcodeSettings } from '../babylon/production/gcode';
import NumberField from './NumberField';

export type MeshFormat = 'stl' | 'glb' | 'usdz';

const FORMATS: { id: MeshFormat; use: string }[] = [
  { id: 'stl', use: 'For 3D printing' },
  { id: 'glb', use: 'For Blender and the web' },
  { id: 'usdz', use: 'For iPhone and iPad' },
];

interface ExportPanelProps {
  /** id of the shape, another one closes the printer settings */
  shape: string;
  /** a shader is moving the shape */
  patterned: boolean;
  hasPaths: boolean;
  busy: boolean;
  /** shows the printer settings on the page itself instead of in a popover */
  inline?: boolean;
  onExport: (format: MeshFormat) => void;
  onExportGcode: (settings: GcodeSettings) => void;
}

const GcodeForm: React.FC<{ disabled?: boolean; onDownload: (settings: GcodeSettings) => void }> = ({
  disabled,
  onDownload,
}) => {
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
      <Button size='sm' className='mt-3 w-full' disabled={disabled} onClick={() => onDownload(settings)}>
        Download G-code
      </Button>
    </div>
  );
};

const ExportPanel: React.FC<ExportPanelProps> = ({
  shape,
  patterned,
  hasPaths,
  busy,
  inline,
  onExport,
  onExportGcode,
}) => {
  const [printing, setPrinting] = React.useState(false);
  React.useEffect(() => setPrinting(false), [shape]);

  const note = busy
    ? 'Ready to export once the shape is finished'
    : patterned
    ? 'Exports have the pattern as it is right now'
    : undefined;
  const meshButtons = FORMATS.map(({ id, use }) => (
    <Button key={id} variant='outline' size='sm' title={use} disabled={busy} onClick={() => onExport(id)}>
      {id.toUpperCase()}
      {inline && <small>{use}</small>}
    </Button>
  ));
  const warning = patterned && (
    <p>The pattern moves the print lines too. Check in your slicer or viewer that they still support each other.</p>
  );

  if (inline)
    return (
      <div className='export-inline'>
        {note && <p>{note}</p>}
        <h2>3D model</h2>
        <div className='exports'>{meshButtons}</div>
        <h2>G-code</h2>
        {hasPaths ? (
          <>
            {warning}
            <GcodeForm disabled={busy} onDownload={onExportGcode} />
          </>
        ) : (
          <p>This shape is not made of lines, so there is nothing to print as G-code.</p>
        )}
      </div>
    );

  return (
    <footer className='export-bar'>
      <span>{note ?? 'Export'}</span>
      <div className='exports'>
        {meshButtons}
        <Popover open={printing} onOpenChange={setPrinting}>
          <PopoverTrigger asChild>
            <Button size='sm' className='gcode-button' disabled={busy || !hasPaths}>G-code</Button>
          </PopoverTrigger>
          <PopoverContent side='top' align='end' className='w-auto' aria-label='Printer settings'>
            <PopoverTitle>Printer settings</PopoverTitle>
            <div className='gcode-popover'>
              {warning}
              <GcodeForm
                onDownload={(settings) => {
                  setPrinting(false);
                  onExportGcode(settings);
                }}
              />
            </div>
          </PopoverContent>
        </Popover>
      </div>
    </footer>
  );
};

export default ExportPanel;
