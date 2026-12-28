import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/Components/ui/select';
import * as React from 'react';

interface ChoiceProps<T extends string> {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
}

const Choice = <T extends string>({ label, value, options, onChange }: ChoiceProps<T>) => (
  <Select value={value} onValueChange={onChange}>
    <SelectTrigger size='sm' aria-label={label} className='w-full data-[size=sm]:h-7 px-2'>
      <SelectValue />
    </SelectTrigger>
    <SelectContent position='popper'>
      {options.map((o) => (
        <SelectItem key={o.value} value={o.value}>
          {o.label}
        </SelectItem>
      ))}
    </SelectContent>
  </Select>
);

export default Choice;
