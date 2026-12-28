import * as React from 'react';
import { SIDEWAYS, useMedia } from './useMedia';

interface DrawerProps {
  tabs: { id: string; label: string; content: React.ReactNode }[];
  /** called after it opened or closed, which leaves another amount of room for the rest */
  onResized: () => void;
}

const SWIPE = 24; // px

/** Sits below the 3D view and takes room from it instead of covering it, so changes stay visible. */
const Drawer: React.FC<DrawerProps> = ({ tabs, onResized }) => {
  // next to the view there is always room for it
  const beside = useMedia(SIDEWAYS);
  const [opened, setOpen] = React.useState(false);
  const open = opened || beside;
  const [chosen, setActive] = React.useState(tabs[0].id);
  // not every shape has all the tabs
  const current = tabs.find((t) => t.id === chosen) ?? tabs[0];
  const active = current.id;
  const stopTracking = React.useRef(() => {});
  React.useEffect(() => () => stopTracking.current(), []);
  const swiped = React.useRef(false);
  const first = React.useRef(true);

  const resized = React.useRef(onResized);
  resized.current = onResized;
  React.useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    // wait until the canvas has its new size
    let handle = requestAnimationFrame(() => (handle = requestAnimationFrame(() => resized.current())));
    return () => cancelAnimationFrame(handle);
  }, [open]);

  const swipe = {
    onPointerDown: (down: React.PointerEvent) => {
      swiped.current = false;
      stopTracking.current();
      // on the window, as a quick swipe leaves the bar right away
      const move = (e: PointerEvent) => {
        if (Math.abs(e.clientY - down.clientY) < SWIPE) return;
        setOpen(e.clientY < down.clientY);
        swiped.current = true;
        stopTracking.current();
      };
      const stop = () => {
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', stop);
        window.removeEventListener('pointercancel', stop);
      };
      stopTracking.current = stop;
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', stop);
      window.addEventListener('pointercancel', stop);
    },
    // the click that follows a swipe is not a tap
    onClickCapture: (e: React.MouseEvent) => {
      if (swiped.current) e.stopPropagation();
      swiped.current = false;
    },
  };

  return (
    <section className='panel drawer' aria-label='Settings, readings and export'>
      <div className='drawer-bar' {...swipe}>
        {!beside && (
          <button
            className='handle'
            aria-label={open ? 'Close drawer' : 'Open drawer'}
            aria-expanded={open}
            onClick={() => setOpen(!open)}
          />
        )}
        <div className='drawer-tabs'>
          {tabs.map((t) => (
            <button
              key={t.id}
              aria-expanded={open && t.id === active}
              onClick={() => {
                setOpen(!(open && t.id === active));
                setActive(t.id);
              }}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>
      {open && (
        <div className='drawer-content' key={active}>
          {current.content}
        </div>
      )}
    </section>
  );
};

export default Drawer;
