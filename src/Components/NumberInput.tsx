import { Input } from '@/Components/ui/input';
import * as React from 'react';

interface NumberInputProps {
  label: string;
  unit?: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
}

const decimals = (v: number) => (String(v).split('.')[1] ?? '').length;

/** passes on every valid number while typing, and corrects what is left when you are done */
const NumberInput: React.FC<NumberInputProps> = ({ label, unit, value, min, max, step = 1, onChange }) => {
  /** what is being typed, undefined when the field just shows the value */
  const [draft, setDraft] = React.useState<string>();
  const clamp = (v: number) => Math.min(max, Math.max(min, v));
  const parse = (text: string) => (text.trim() === '' ? NaN : Number(text.replace(',', '.')));

  const type = (text: string) => {
    setDraft(text);
    const v = parse(text);
    if (v >= min && v <= max) onChange(v);
  };
  const finish = () => {
    const v = draft === undefined ? NaN : parse(draft);
    if (Number.isFinite(v) && clamp(v) !== value) onChange(clamp(v));
    setDraft(undefined);
  };
  const nudge = (by: number) => {
    setDraft(undefined);
    onChange(clamp(Number((value + by).toFixed(Math.max(decimals(step), decimals(value))))));
  };

  return (
    <div
      className={unit ? 'number-input with-unit' : 'number-input'}
      style={unit && ({ '--unit-width': `calc(${unit.length}ch + 8px)` } as React.CSSProperties)}
    >
      <Input
        className='h-7 px-2 md:text-sm tabular-nums'
        role='spinbutton'
        inputMode='decimal'
        autoComplete='off'
        aria-label={label}
        aria-valuenow={value}
        aria-valuemin={min}
        aria-valuemax={max}
        value={draft ?? value.toFixed(Math.max(decimals(step), decimals(value)))}
        onChange={(e) => type(e.target.value)}
        onBlur={finish}
        onKeyDown={(e) => {
          if (e.key === 'Enter') finish();
          if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
          e.preventDefault();
          nudge(e.key === 'ArrowUp' ? step : -step);
        }}
      />
      {unit && <span>{unit}</span>}
    </div>
  );
};

export default NumberInput;
