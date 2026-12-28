import { Button } from '@/Components/ui/button';
import { PauseIcon, PlayIcon } from 'lucide-react';
import * as React from 'react';
import { MATERIALS } from '../babylon/materials';
import { createGcode, GcodeSettings, parseGcode } from '../babylon/production/gcode';
import { createOBJ, createSTL, download } from '../babylon/production/meshExport';
import { SceneController, Stats, View } from '../babylon/SceneController';
import { DATASETS, readingCount, sliceReadings } from '../data';
import { defaultValues, Generator, GENERATORS, ParamValues } from '../generators';
import ReadingsStrip from './ReadingsStrip';
import SettingsPanel, { COLORS, Look } from './SettingsPanel';
import ShapeList from './ShapeList';

const VIEWS: { id: View; label: string }[] = [
  { id: 'perspective', label: 'Perspective' },
  { id: 'top', label: 'Top' },
  { id: 'front', label: 'Front' },
  { id: 'side', label: 'Side' },
];

const FRAME_BUDGET = 12; // ms

const datasetReadings = (id: string) => DATASETS.find((d) => d.id === id).readings;

const int = (v: number) => Math.round(v).toLocaleString('en');

const Workspace: React.FC = () => {
  const canvas = React.useRef<HTMLCanvasElement>(null);
  const controller = React.useRef<SceneController>(undefined);
  /** shape the camera was last pointed at, changing a parameter should not move it */
  const framed = React.useRef<string>(undefined);
  const paused = React.useRef(false);

  const [imported, setImported] = React.useState<Generator>();
  const [selected, setSelected] = React.useState(GENERATORS[0].id);
  const [params, setParams] = React.useState<Record<string, ParamValues>>({});
  const [looks, setLooks] = React.useState<Record<string, Partial<Look>>>({});
  const [color, setColor] = React.useState(COLORS[0].value);
  const [playing, setPlaying] = React.useState(true);
  const [datasetId, setDatasetId] = React.useState(DATASETS[0].id);
  const [range, setRange] = React.useState<[number, number]>([0, readingCount(DATASETS[0].readings) - 1]);
  const [stats, setStats] = React.useState<Stats>();
  const [progress, setProgress] = React.useState<'growing' | 'paused' | undefined>();
  const [error, setError] = React.useState<string>();
  const [notice, setNotice] = React.useState<string>();

  const generators = imported ? [...GENERATORS, imported] : GENERATORS;
  const generator = generators.find((g) => g.id === selected);
  const values = React.useMemo(
    () => ({ ...defaultValues(generator), ...params[selected] }),
    [generator, params, selected]
  );
  const look: Look = {
    radius: generator.tubeRadius,
    divisions: 8,
    material: generator.material ?? 'plain',
    ...looks[selected],
    color,
  };

  const usesReadings = generator.channels.length > 0;
  const [from, to] = range;
  const readings = React.useMemo(
    () => (usesReadings ? sliceReadings(datasetReadings(datasetId), [from, to]) : undefined),
    [usesReadings, datasetId, from, to]
  );

  React.useEffect(() => {
    if (!notice) return;
    const handle = setTimeout(() => setNotice(undefined), 6000);
    return () => clearTimeout(handle);
  }, [notice]);

  React.useEffect(() => {
    try {
      controller.current = new SceneController(canvas.current);
    } catch (e) {
      setError('This browser cannot show 3D graphics (WebGL is not available).');
      return;
    }
    return () => {
      controller.current.dispose();
      controller.current = undefined;
    };
  }, []);

  React.useEffect(() => {
    controller.current?.setTube(look.radius, look.divisions);
    if (controller.current) setStats(controller.current.stats);
  }, [look.radius, look.divisions]);

  React.useEffect(() => {
    if (!controller.current) return;
    controller.current.setMaterial(look.material, look.color);
    controller.current.animated = MATERIALS.find((m) => m.id === look.material).animated;
  }, [look.material, look.color]);

  React.useEffect(() => {
    if (controller.current) controller.current.playing = playing;
  }, [playing]);

  // builds the shape, one frame later so dragging a slider stays smooth
  React.useEffect(() => {
    const scene = controller.current;
    if (!scene) return;

    const frame = () => {
      if (framed.current === generator.id) return;
      framed.current = generator.id;
      scene.fit('perspective');
    };
    const fail = (e: unknown) => {
      console.error(e);
      scene.clear();
      setStats(undefined);
      setProgress(undefined);
      setError('This combination of settings does not give a shape. Reset the settings or try other values.');
    };

    let handle = requestAnimationFrame(() => {
      try {
        setError(undefined);
        setProgress(undefined);
        if (generator.build) {
          scene.show(generator.build(values, readings));
          setStats(scene.stats);
          frame();
          return;
        }

        scene.clear();
        paused.current = false;
        setProgress('growing');
        const steps = generator.grow(values, readings);

        const tick = () => {
          try {
            const start = performance.now();
            let done = false;
            while (!paused.current && !done && performance.now() - start < FRAME_BUDGET) {
              const step = steps.next();
              done = step.done;
              if (step.value) scene.addPath(step.value);
            }
            if (!paused.current) {
              scene.fit(framed.current === generator.id ? undefined : 'perspective');
              framed.current = generator.id;
              setStats(scene.stats);
            }
            if (done) setProgress(undefined);
            else handle = requestAnimationFrame(tick);
          } catch (e) {
            fail(e);
          }
        };
        tick();
      } catch (e) {
        fail(e);
      }
    });

    return () => cancelAnimationFrame(handle);
  }, [generator, values, readings]);

  const togglePause = () => {
    paused.current = !paused.current;
    setProgress(paused.current ? 'paused' : 'growing');
  };

  const openGcode = async (file: File) => {
    const paths = parseGcode(await file.text());
    if (paths.length === 0) {
      setNotice(`No extruded lines found in ${file.name}`);
      return;
    }
    setNotice(undefined);
    const id = `gcode-${Date.now()}`;
    setImported({
      id,
      name: file.name,
      group: 'Opened',
      description: 'The extruded lines of this file.',
      channels: [],
      params: [],
      tubeRadius: 1,
      build: () => ({ paths }),
    });
    setSelected(id);
  };

  const fileName = generator.name.replace(/\.\w+$/, '').replace(/[^\w-]+/g, '-').toLowerCase();

  const exportMesh = (kind: 'stl' | 'obj') => {
    const meshes = controller.current.triangleMeshes();
    download(kind === 'stl' ? [createSTL(meshes)] : createOBJ(meshes), `${fileName}.${kind}`);
  };

  const exportGcode = (settings: GcodeSettings) =>
    download([createGcode(controller.current.paths, settings)], `${fileName}.gcode`);

  return (
    <div className='workspace'>
      <ShapeList generators={generators} selected={selected} onSelect={setSelected} onOpenGcode={openGcode} />

      <main>
        <canvas ref={canvas} aria-label={`3D view of ${generator.name}`} />
        <div className='views'>
          {VIEWS.map((v) => (
            <button key={v.id} onClick={() => controller.current?.fit(v.id)}>
              {v.label}
            </button>
          ))}
        </div>
        {progress && (
          <Button variant='outline' size='sm' className='progress' onClick={togglePause}>
            {progress === 'paused' ? <PlayIcon /> : <PauseIcon />}
            {progress === 'paused' ? 'Continue growing' : 'Pause growing'}
          </Button>
        )}
        {error && (
          <div className='error' role='alert'>
            {error}
          </div>
        )}
        {notice && (
          <div className='notice' role='alert'>
            {notice}
          </div>
        )}
        {stats && !error && (
          <dl className='stats'>
            <div>
              <dt>Size</dt>
              <dd>{stats.size.map(int).join(' × ')} mm</dd>
            </div>
            {stats.length > 0 && (
              <div>
                <dt>Path</dt>
                <dd>{(stats.length / 1000).toLocaleString('en', { maximumFractionDigits: 1 })} m</dd>
              </div>
            )}
            <div>
              <dt>Points</dt>
              <dd>{int(stats.points)}</dd>
            </div>
            <div>
              <dt>Triangles</dt>
              <dd>{int(stats.triangles)}</dd>
            </div>
          </dl>
        )}
      </main>

      <ReadingsStrip
        datasetId={datasetId}
        onDataset={(id) => {
          setDatasetId(id);
          setRange([0, readingCount(datasetReadings(id)) - 1]);
        }}
        range={range}
        onRange={setRange}
        used={generator.channels}
      />

      <SettingsPanel
        generator={generator}
        values={values}
        onChange={(id, value) => setParams((p) => ({ ...p, [selected]: { ...p[selected], [id]: value } }))}
        onReset={() => setParams((p) => ({ ...p, [selected]: {} }))}
        look={look}
        onLook={({ color: newColor, ...rest }) => {
          if (newColor) setColor(newColor);
          else setLooks((l) => ({ ...l, [selected]: { ...l[selected], ...rest } }));
        }}
        playing={playing}
        onPlaying={setPlaying}
        hasPaths={stats ? stats.length > 0 : true}
        busy={progress !== undefined || !stats}
        onExport={exportMesh}
        onExportGcode={exportGcode}
      />
    </div>
  );
};

export default Workspace;
