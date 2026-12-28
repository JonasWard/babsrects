import { Slider } from '@/Components/ui/slider';
import * as React from 'react';
import Field from './Field';
import NumberInput from './NumberInput';

interface NumberFieldProps {
  label: string;
  hint?: string;
  unit?: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
}

const NumberField: React.FC<NumberFieldProps> = ({ label, hint, unit, value, onChange, ...range }) => (
  <Field label={label} hint={hint}>
    <div className='number-field'>
      <Slider {...range} value={[value]} thumbLabels={[label]} onValueChange={([v]) => onChange(v)} />
      <NumberInput {...range} label={label} unit={unit} value={value} onChange={onChange} />
    </div>
  </Field>
);

export default NumberField;
