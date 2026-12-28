import { Button } from '@/Components/ui/button';
import { Dialog, DialogContent, DialogTitle } from '@/Components/ui/dialog';
import { Slider } from '@/Components/ui/slider';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/Components/ui/table';
import * as React from 'react';
import { Channel, CHANNELS, DATASETS, Readings, readingCount } from '../data';
import { getMax, getMin } from '../shapeGen/dataHandling';
import Choice from './Choice';

interface ReadingsStripProps {
  datasetId: string;
  onDataset: (id: string) => void;
  range: [number, number];
  onRange: (range: [number, number]) => void;
  /** channels the current shape uses */
  used: Channel[];
}

const W = 1000;
const H = 100;

const format = (v: number, digits: number, unit: string) =>
  v.toLocaleString('en', { minimumFractionDigits: digits, maximumFractionDigits: digits }) + (unit && ` ${unit}`);

const Chart: React.FC<{
  channel: typeof CHANNELS[number];
  data: number[];
  range: [number, number];
  used: boolean;
  hover: number | undefined;
  onHover: (index: number | undefined) => void;
}> = React.memo(({ channel, data, range, used, hover, onHover }) => {
  const last = data.length - 1;
  const [min, max] = React.useMemo(() => [getMin(data), getMax(data)], [data]);
  const line = React.useMemo(
    () =>
      data
        .map((v, i) => `${((i / last) * W).toFixed(1)},${(H - 3 - ((v - min) / (max - min || 1)) * (H - 6)).toFixed(1)}`)
        .join(' '),
    [data, min, max, last]
  );
  const x = (i: number) => (i / last) * W;
  const move = (e: React.PointerEvent) => {
    const box = e.currentTarget.getBoundingClientRect();
    onHover(Math.round(Math.min(1, Math.max(0, (e.clientX - box.left) / box.width)) * last));
  };

  return (
    <figure className={used ? 'chart' : 'chart unused'}>
      <figcaption>
        <span>{channel.label}</span>
        <strong>
          {hover === undefined
            ? `${format(min, channel.digits, '')} – ${format(max, channel.digits, channel.unit)}`
            : format(data[hover], channel.digits, channel.unit)}
        </strong>
      </figcaption>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio='none'
        role='img'
        aria-label={`${channel.label}, from ${format(min, channel.digits, channel.unit)} to ${format(max, channel.digits, channel.unit)}`}
        onPointerMove={move}
        onPointerLeave={() => onHover(undefined)}
      >
        <line className='axis' x1={0} x2={W} y1={H - 0.5} y2={H - 0.5} />
        <polygon className='area' points={`0,${H} ${line} ${W},${H}`} />
        <polyline className='line' points={line} />
        <rect className='outside' x={0} y={0} width={x(range[0])} height={H} />
        <rect className='outside' x={x(range[1])} y={0} width={W - x(range[1])} height={H} />
        {hover !== undefined && <line className='crosshair' x1={x(hover)} x2={x(hover)} y1={0} y2={H} />}
      </svg>
    </figure>
  );
});

const ReadingsTable: React.FC<{ readings: Readings }> = ({ readings }) => (
  <Table containerClassName='max-h-[60vh] overflow-y-auto' className='tabular-nums'>
    <TableHeader className='sticky top-0 bg-background shadow-[0_1px_0_var(--line)]'>
      <TableRow>
        <TableHead>Reading</TableHead>
        {CHANNELS.map((c) => (
          <TableHead key={c.id} className='text-right'>
            {c.unit ? `${c.label} (${c.unit})` : c.label}
          </TableHead>
        ))}
      </TableRow>
    </TableHeader>
    <TableBody>
      {readings.light.map((_, i) => (
        <TableRow key={i}>
          <TableCell className='py-1.5'>{i + 1}</TableCell>
          {CHANNELS.map((c) => (
            <TableCell key={c.id} className='py-1.5 text-right'>
              {format(readings[c.id][i], c.digits, '')}
            </TableCell>
          ))}
        </TableRow>
      ))}
    </TableBody>
  </Table>
);

const ReadingsStrip: React.FC<ReadingsStripProps> = ({ datasetId, onDataset, range, onRange, used }) => {
  const [hover, setHover] = React.useState<number>();
  const [table, setTable] = React.useState(false);
  const { readings } = DATASETS.find((d) => d.id === datasetId);
  const count = readingCount(readings);

  return (
    <section className='panel readings' aria-label='Readings'>
      <header>
        <h2>Readings</h2>
        <Choice
          label='Dataset'
          value={datasetId}
          options={DATASETS.map((d) => ({ value: d.id, label: d.label }))}
          onChange={(id) => {
            setHover(undefined);
            onDataset(id);
          }}
        />
        <span className='note'>
          {hover !== undefined
            ? `Reading ${hover + 1} of ${count}`
            : used.length === 0
            ? 'This shape does not use the readings'
            : `Using ${range[0] + 1}–${range[1] + 1} of ${count}`}
        </span>
        <Button variant='link' size='xs' onClick={() => setTable(true)}>
          Table
        </Button>
      </header>
      <div className='charts'>
        {CHANNELS.map((c) => (
          <Chart
            key={c.id}
            channel={c}
            data={readings[c.id]}
            range={range}
            used={used.includes(c.id)}
            hover={hover}
            onHover={setHover}
          />
        ))}
      </div>
      <Slider
        className='range'
        min={0}
        max={count - 1}
        value={range}
        disabled={used.length === 0}
        thumbLabels={['First reading', 'Last reading']}
        // a shape needs at least a handful of readings
        minStepsBetweenThumbs={5}
        onValueChange={([a, b]) => onRange([a, b])}
      />
      <Dialog open={table} onOpenChange={setTable}>
        <DialogContent className='sm:max-w-[680px]' aria-describedby={undefined}>
          <DialogTitle>Readings</DialogTitle>
          <ReadingsTable readings={readings} />
        </DialogContent>
      </Dialog>
    </section>
  );
};

export default ReadingsStrip;
