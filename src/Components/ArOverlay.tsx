import { Button } from 'antd';
import * as React from 'react';
import type { ArSession, ArStatus } from '../babylon/webAR';

const HINTS: Record<ArStatus['phase'], string> = {
  searching: 'Move your phone slowly to find the floor or a table',
  aiming: 'Tap to place it here',
  placed: 'Drag to turn, pinch to resize',
};

/** the page on top of the camera image, always there because AR needs to know it before it starts */
const ArOverlay = React.forwardRef<HTMLDivElement, { status?: ArStatus; session?: ArSession }>(
  ({ status, session }, ref) => (
    <div className='ar-overlay' ref={ref} hidden={!status}>
      {status && (
        <>
          <p role='status'>{HINTS[status.phase]}</p>
          <div className='ar-buttons'>
            {status.phase === 'placed' && <Button onClick={session?.move}>Move</Button>}
            {Math.abs(status.scale - 1) > 0.005 && (
              <Button onClick={session?.realSize}>Real size (now {Math.round(status.scale * 100)}%)</Button>
            )}
            <Button onClick={session?.end}>Close</Button>
          </div>
        </>
      )}
    </div>
  )
);

export default ArOverlay;
