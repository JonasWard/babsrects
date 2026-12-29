import { Button } from '@/Components/ui/button';
import * as React from 'react';

interface PresetsProps<T> {
  presets: { label: string; value: T }[];
  current: T;
  onPick: (value: T) => void;
}

const Presets = <T,>({ presets, current, onPick }: PresetsProps<T>) => (
  <div className='presets'>
    {presets.map(({ label, value }) => (
      <Button key={label} variant='outline' size='xs' aria-pressed={current === value} onClick={() => onPick(value)}>
        {label}
      </Button>
    ))}
  </div>
);

export default Presets;
