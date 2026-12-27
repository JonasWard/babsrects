import { Tooltip } from 'antd';
import * as React from 'react';

const Field: React.FC<{ label: string; hint?: string }> = ({ label, hint, children }) => (
  <div className='field'>
    {hint ? (
      <Tooltip title={hint} placement='left'>
        <span className='field-label has-hint' tabIndex={0}>
          {label}
        </span>
      </Tooltip>
    ) : (
      <span className='field-label'>{label}</span>
    )}
    {children}
  </div>
);

export default Field;
