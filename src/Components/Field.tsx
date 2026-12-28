import { Tooltip, TooltipContent, TooltipTrigger } from '@/Components/ui/tooltip';
import * as React from 'react';

const Hint: React.FC<{ label: string; hint: string }> = ({ label, hint }) => {
  const [open, setOpen] = React.useState(false);

  return (
    <Tooltip open={open} onOpenChange={setOpen}>
      <TooltipTrigger asChild>
        <span
          className='field-label has-hint'
          tabIndex={0}
          // tooltips do not open on touch screens by themselves, and close on a click
          onClick={(e) => {
            e.preventDefault();
            setOpen(true);
          }}
        >
          {label}
        </span>
      </TooltipTrigger>
      <TooltipContent side='left' sideOffset={4} className='max-w-60'>
        {hint}
      </TooltipContent>
    </Tooltip>
  );
};

const Field: React.FC<React.PropsWithChildren<{ label: string; hint?: string }>> = ({ label, hint, children }) => (
  <div className='field'>
    {hint ? <Hint label={label} hint={hint} /> : <span className='field-label'>{label}</span>}
    {children}
  </div>
);

export default Field;
