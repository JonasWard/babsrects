import { Button } from '@/Components/ui/button';
import { CameraIcon, PauseIcon, PlayIcon } from 'lucide-react';
import * as React from 'react';
import { MATERIALS } from '../babylon/materials';
import { createGcode, GcodeSettings, parseGcode } from '../babylon/production/gcode';
import { download } from '../babylon/production/download';
import { createGLB } from '../babylon/production/glb';
import { createSTL } from '../babylon/production/stl';
import { createUSDZ } from '../babylon/production/usdz';
import { openQuickLook } from '../babylon/quickLook';
import { SceneController, Stats, View } from '../babylon/SceneController';
import type { Stage, Surface } from '../babylon/geometry/meshGrowth';
import type { Light } from '../babylon/geometry/treeGrowth';
import type { ArSession, ArStatus } from '../babylon/webAR';
import { DATASETS, readingCount, sliceReadings } from '../data';
import { defaultValues, Generator, GENERATORS, ParamValue, ParamValues, Preview } from '../generators';
import { growthSteps } from '../generators/stages';
import ArOverlay from './ArOverlay';
import Drawer from './Drawer';
import ExportPanel, { MeshFormat } from './ExportPanel';
import LightArrows from './LightArrows';
import LightsField from './LightsField';
import Logo from './Logo';
import OpenGcode from './OpenGcode';
import ReadingsStrip from './ReadingsStrip';
import ShapeList from './ShapeList';
import ShapeSettings, { COLORS, Look } from './ShapeSettings';
import ShapeTabs from './ShapeTabs';
import StageForm from './StageForm';
import StageTimeline from './StageTimeline';
import { thumbnail } from './thumbnail';
import { useArSupport } from './useArSupport';
import { MOBILE, useMedia } from './useMedia';

const VIEWS: { id: View; label: string }[] = [
  { id: 'perspective', label: 'Perspective' },
  { id: 'top', label: 'Top' },
  { id: 'front', label: 'Front' },
  { id: 'side', label: 'Side' },
];

const FRAME_BUDGET = 12; // ms
/** a surface is sliced a few layers at a time, or it would be over before you see it */
const LAYERS_PER_FRAME = 3;
/** slow shapes start again this long after the last change, and not for every step of a drag */
const SETTLING_TIME = 150; // ms

/** the AR viewer of Apple gets slow with more than about 100,000 triangles */
const AR_TRIANGLES = 100000;
const AR_TUBE_SIDES = 5;

/** number of moments of a growth that are kept to look back at */
const MOMENTS = 24;

const datasetReadings = (id: string) => DATASETS.find((d) => d.id === id).readings;

const int = (v: number) => Math.round(v).toLocaleString('en');

const Workspace: React.FC = () => {
  const mobile = useMedia(MOBILE);
  const canvas = React.useRef<HTMLCanvasElement>(null);
  const controller = React.useRef<SceneController>(undefined);
  /** shape the camera was last pointed at, changing a parameter should not move it */
  const framed = React.useRef<string>(undefined);
  const paused = React.useRef(false);
  const arOverlay = React.useRef<HTMLDivElement>(null);
  const arSupport = useArSupport();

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
  /** a grown surface is being cut into layers */
  const [slicing, setSlicing] = React.useState(false);
  const [arStatus, setArStatus] = React.useState<ArStatus>();
  const [arSession, setArSession] = React.useState<ArSession>();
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

  const wanted = React.useMemo(() => ({ generator, values, readings }), [generator, values, readings]);
  const [settled, setSettled] = React.useState(wanted);
  const shown = generator.grow && settled.generator === generator ? settled : wanted;
  React.useEffect(() => {
    const handle = setTimeout(() => setSettled(wanted), SETTLING_TIME);
    return () => clearTimeout(handle);
  }, [wanted]);

  const lightsParam = generator.params.find((p) => p.kind === 'lights');
  const lights = lightsParam && (values[lightsParam.id] as Light[]);
  const stagesParam = generator.params.find((p) => p.kind === 'stages');
  const stages = stagesParam && (values[stagesParam.id] as Stage[]);
  /** the light or the stage that is being changed */
  const [chosen, setChosen] = React.useState(0);
  React.useEffect(() => setChosen(0), [generator]);
  const moments = React.useRef<{ step: number; surface: Surface }[]>([]);
  const [step, setStep] = React.useState(0);
  const [pictures, setPictures] = React.useState<string[]>([]);
  const around = React.useMemo(
    () => (lightsParam?.kind === 'lights' ? lightsParam.around(values) : undefined),
    [lightsParam, values]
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
    const { generator, values, readings } = shown;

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
        const lit = generator.params.find((p) => p.kind === 'lights');
        scene.room = lit?.kind === 'lights' ? lit.around(values) : undefined;
        if (generator.build) {
          scene.show(generator.build(values, readings));
          setStats(scene.stats);
          frame();
          return;
        }

        scene.clear();
        paused.current = false;
        setProgress('growing');
        setSlicing(false);
        let grown = false;
        moments.current = [];
        setPictures([]);
        setStep(0);
        const staged = generator.params.find((p) => p.kind === 'stages');
        const interval = staged ? Math.ceil(growthSteps(values[staged.id] as Stage[]) / MOMENTS) : 0;
        const remember = ({ preview, step, ended }: Preview) => {
          if (step === undefined) return;
          setStep(step);
          if (step % interval !== 0 && ended === undefined) return;
          const surface = { positions: Float32Array.from(preview.positions), indices: Uint32Array.from(preview.indices) };
          moments.current.push({ step, surface });
          if (ended !== undefined) setPictures((all) => [...all, thumbnail(surface)]);
        };
        const steps = generator.grow(values, readings);

        const tick = () => {
          try {
            const start = performance.now();
            let done = false;
            let layers = 0;
            let preview: Surface | undefined;
            while (!paused.current && !done && performance.now() - start < FRAME_BUDGET) {
              const step = steps.next();
              done = step.done;
              if (!step.value) {
                if (grown && ++layers === LAYERS_PER_FRAME) break;
                continue;
              }
              if ('preview' in step.value) {
                preview = step.value.preview;
                grown = true;
                remember(step.value);
              } else {
                preview = undefined;
                scene.addPath(step.value);
                if (grown) setSlicing(true);
              }
            }
            if (preview) scene.showPreview(preview);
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
  }, [shown]);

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

  const exportMesh = (format: MeshFormat) => {
    const mesh = controller.current.baked();
    const data = { stl: createSTL, glb: createGLB, usdz: createUSDZ }[format](mesh, generator.name);
    download(data, `${fileName}.${format}`);
  };

  const lookAt = (wantedStep: number) => {
    setStep(wantedStep);
    const finished = wantedStep >= growthSteps(stages);
    const closest = moments.current.reduce((a, b) =>
      Math.abs(b.step - wantedStep) < Math.abs(a.step - wantedStep) ? b : a
    );
    controller.current.showMoment(finished ? undefined : closest.surface);
  };

  const viewInAR = async () => {
    if (stages) lookAt(growthSteps(stages));
    try {
      if (arSupport === 'quicklook') {
        const sides = stats.triangles > AR_TRIANGLES ? AR_TUBE_SIDES : undefined;
        openQuickLook(createUSDZ(controller.current.baked(sides)));
        return;
      }
      const session = await controller.current.startAR(arOverlay.current, setArStatus, () => {
        setArStatus(undefined);
        setArSession(undefined);
      });
      setArSession(session);
    } catch (e) {
      console.warn(e);
      setNotice('AR could not start. Check that this site may use the camera, and try again.');
    }
  };

  const exportGcode = (settings: GcodeSettings) =>
    download(createGcode(controller.current.bakedPaths(), settings), `${fileName}.gcode`);

  const animated = MATERIALS.find((m) => m.id === look.material).animated;
  const busy = progress !== undefined || !stats;
  const hasPaths = stats ? stats.length > 0 : true;

  const change = (id: string, value: ParamValue) =>
    setParams((p) => ({ ...p, [selected]: { ...p[selected], [id]: value } }));

  const settings = (
    <ShapeSettings
      generator={generator}
      values={values}
      onChange={change}
      onReset={() => setParams((p) => ({ ...p, [selected]: {} }))}
      look={look}
      onLook={({ color: newColor, ...rest }) => {
        if (newColor) setColor(newColor);
        else setLooks((l) => ({ ...l, [selected]: { ...l[selected], ...rest } }));
      }}
      playing={playing}
      onPlaying={setPlaying}
      hasPaths={hasPaths}
      chosen={chosen}
      onChoose={setChosen}
      onlyNumbers={mobile}
    />
  );

  const readingsStrip = usesReadings && (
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
  );

  const timeline = stages && (
    <StageTimeline
      stages={stages}
      onChange={(v) => change(stagesParam.id, v)}
      chosen={chosen}
      onChoose={setChosen}
      pictures={pictures}
      step={step}
      onStep={lookAt}
      growing={busy || shown !== wanted}
      compact={mobile}
    />
  );

  const exportPanel = (
    <ExportPanel
      shape={selected}
      patterned={animated}
      hasPaths={hasPaths}
      busy={busy}
      inline={mobile}
      onExport={exportMesh}
      onExportGcode={exportGcode}
    />
  );

  // the 3D view stays in the same place in both layouts, so it survives rotating a phone
  return (
    <div className={mobile ? 'workspace mobile' : 'workspace'}>
      {mobile ? (
        <ShapeTabs generators={generators} selected={selected} onSelect={setSelected} />
      ) : (
        <ShapeList generators={generators} selected={selected} onSelect={setSelected} onOpenGcode={openGcode} />
      )}

      <main>
        <canvas ref={canvas} aria-label={`3D view of ${generator.name}`} />
        {lights && !arStatus && !error && (
          <LightArrows
            controller={controller}
            around={around}
            lights={lights}
            onChange={(index, light) => change(lightsParam.id, lights.map((l, i) => (i === index ? light : l)))}
            chosen={chosen}
            onChoose={setChosen}
          />
        )}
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
            {progress === 'paused' ? 'Continue' : 'Pause'} {slicing ? 'slicing' : 'growing'}
          </Button>
        )}
        {error && (
          <div className='error' role='alert'>
            {error}
          </div>
        )}
        {arSupport && (
          <Button className='ar-button' size='sm' disabled={busy} onClick={viewInAR}>
            <CameraIcon />
            View in AR
          </Button>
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
      <ArOverlay ref={arOverlay} status={arStatus} session={arSession} />

      {mobile ? (
        <Drawer
          onResized={() => controller.current?.fit()}
          tabs={[
            ...(lights
              ? [
                  {
                    id: 'lights',
                    label: 'Lights',
                    content: (
                      <LightsField
                        compact
                        lights={lights}
                        onChange={(v) => change(lightsParam.id, v)}
                        chosen={chosen}
                        onChoose={setChosen}
                      />
                    ),
                  },
                ]
              : []),
            ...(stages
              ? [
                  {
                    id: 'stages',
                    label: 'Stages',
                    content: (
                      <>
                        {timeline}
                        <StageForm
                          stages={stages}
                          onChange={(v) => change(stagesParam.id, v)}
                          chosen={chosen}
                          onChoose={setChosen}
                        />
                      </>
                    ),
                  },
                ]
              : []),
            { id: 'settings', label: 'Settings', content: settings },
            ...(readingsStrip ? [{ id: 'readings', label: 'Readings', content: readingsStrip }] : []),
            {
              id: 'export',
              label: 'Export',
              content: (
                <>
                  {exportPanel}
                  <OpenGcode onOpen={openGcode} />
                </>
              ),
            },
          ]}
        />
      ) : (
        <>
          {(readingsStrip || timeline) && <div className='panel readings-area'>{readingsStrip || timeline}</div>}
          <aside className='panel side' aria-label='Settings'>
            <Logo />
            <div className='side-scroll'>{settings}</div>
            {exportPanel}
          </aside>
        </>
      )}
    </div>
  );
};

export default Workspace;
