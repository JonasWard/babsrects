import type * as React from 'react';

/** calls `move` for every step of a drag that starts now, with the position within the element */
export const followPointer = (down: React.PointerEvent, element: Element, move: (x: number, y: number) => void) => {
  if (down.button !== 0) return;
  const follow = (e: PointerEvent) => {
    if (e.pointerId !== down.pointerId) return;
    const box = element.getBoundingClientRect();
    move(e.clientX - box.left, e.clientY - box.top);
  };
  const stop = (e: PointerEvent) => {
    if (e.pointerId !== down.pointerId) return;
    window.removeEventListener('pointermove', follow);
    window.removeEventListener('pointerup', stop);
    window.removeEventListener('pointercancel', stop);
  };
  window.addEventListener('pointermove', follow);
  window.addEventListener('pointerup', stop);
  window.addEventListener('pointercancel', stop);
};
