import { InputNumber, Slider } from 'antd';
import * as React from 'react';
import Field from './Field';

/** rc-slider supports this, the types of antd just do not mention it */
export const handleLabel = (label: string | string[]) => ({ ariaLabelForHandle: label } as {});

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

const NumberField: React.FC<NumberFieldProps> = ({ label, hint, unit, onChange, ...range }) => (
  <Field label={label} hint={hint}>
    <div className='number-field'>
      <Slider {...range} tooltipVisible={false} onChange={onChange} {...handleLabel(label)} />
      <InputNumber
        {...range}
        size='small'
        controls={false}
        addonAfter={unit}
        aria-label={label}
        onChange={(v) => typeof v === 'number' && onChange(v)}
      />
    </div>
  </Field>
);

export default NumberField;
