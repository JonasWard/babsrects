import * as React from 'react';

/** narrow screens, and phones on their side; the second one is also in App.css */
export const MOBILE = '(max-width: 900px), (max-height: 480px)';
export const SIDEWAYS = '(max-height: 480px) and (orientation: landscape)';

export const useMedia = (query: string) => {
  const [matches, setMatches] = React.useState(() => window.matchMedia(query).matches);

  React.useEffect(() => {
    const media = window.matchMedia(query);
    const update = () => setMatches(media.matches);
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, [query]);

  return matches;
};
