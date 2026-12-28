import { Button, Popover } from 'antd';
import * as React from 'react';
import { DEFAULT_GCODE_SETTINGS, GcodeSettings } from '../babylon/production/gcode';
import NumberField from './NumberField';

interface ExportPanelProps {
  /** id of the shape, another one closes the printer settings */
  shape: string;
  /** shaders only move things on screen, exports do not have their pattern */
  patterned: boolean;
  hasPaths: boolean;
  busy: boolean;
  /** shows the printer settings on the page itself instead of in a popover */
  inline?: boolean;
  onExport: (kind: 'stl' | 'obj') => void;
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
      <Button type='primary' block disabled={disabled} onClick={() => onDownload(settings)}>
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
    ? 'Exports do not include the shader pattern'
    : undefined;
  const meshButtons = (
    <>
      <Button disabled={busy} onClick={() => onExport('stl')}>STL</Button>
      <Button disabled={busy} onClick={() => onExport('obj')}>OBJ</Button>
    </>
  );

  if (inline)
    return (
      <div className='export-inline'>
        {note && <p>{note}</p>}
        <h2>3D model</h2>
        <div className='exports'>{meshButtons}</div>
        <h2>G-code</h2>
        {hasPaths ? (
          <GcodeForm disabled={busy} onDownload={onExportGcode} />
        ) : (
          <p>This shape is not made of lines, so there is nothing to print as G-code.</p>
        )}
      </div>
    );

  return (
    <footer className='export-bar'>
      <span>{note ?? 'Export'}</span>
      <div className='exports with-gcode'>
        {meshButtons}
        <Popover
          trigger='click'
          placement='topRight'
          title='Printer settings'
          visible={printing}
          onVisibleChange={setPrinting}
          content={
            <GcodeForm
              onDownload={(settings) => {
                setPrinting(false);
                onExportGcode(settings);
              }}
            />
          }
        >
          <Button type='primary' disabled={busy || !hasPaths}>G-code</Button>
        </Popover>
      </div>
    </footer>
  );
};

export default ExportPanel;
