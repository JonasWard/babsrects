import * as React from 'react';
import { supportsQuickLook } from '../babylon/quickLook';

/** which kind of AR this device can do, if any */
export const useArSupport = () => {
  const [support, setSupport] = React.useState<'quicklook' | 'webxr' | undefined>(() =>
    supportsQuickLook() ? 'quicklook' : undefined
  );

  React.useEffect(() => {
    const xr = (navigator as any).xr;
    if (support || !xr?.isSessionSupported) return;
    let gone = false;
    xr.isSessionSupported('immersive-ar').then(
      (supported: boolean) => {
        if (gone || !supported) return;
        setSupport('webxr');
        // a session has to start soon after the tap, so do not start loading only then
        import(/* webpackChunkName: "webar" */ '../babylon/webAR').catch(() => undefined);
      },
      () => undefined
    );
    return () => {
      gone = true;
    };
  }, [support]);

  return support;
};
