import * as React from 'react';
import { Light, lightDirection } from '../babylon/geometry/treeGrowth';
import type { SceneController } from '../babylon/SceneController';
import { lightName, MIN_HEIGHT, nudge } from '../generators/lights';
import type { Surroundings } from '../generators/types';
import { followPointer } from './followPointer';

interface LightArrowsProps {
  controller: React.RefObject<SceneController | undefined>;
  /** the sphere the arrows are around */
  around: Surroundings;
  lights: Light[];
  onChange: (index: number, light: Light) => void;
  chosen: number;
  onChoose: (index: number) => void;
}

const INNER = 0.8; // of the way from the middle to the start of the arrow

const dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** the lights as arrows around the shape, on top of the 3D view. Dragging the start of one aims it */
const LightArrows: React.FC<LightArrowsProps> = ({ controller, around, lights, onChange, chosen, onChoose }) => {
  const root = React.useRef<HTMLDivElement>(null);
  const { centre, radius } = around;

  // moved directly and not through React, as this happens for every frame while the camera turns
  React.useLayoutEffect(() => {
    const scene = controller.current;
    if (!scene) return;
    const place = () => {
      const { origin } = scene.rayThrough(0, 0);
      const towardsViewer = origin.map((o, k) => o - centre[k]);
      lights.forEach((l, i) => {
        const direction = lightDirection(l);
        const at = (r: number) => scene.toScreen(centre.map((c, k) => c + direction[k] * r));
        const [start, end] = [at(radius), at(radius * INNER)];
        const angle = Math.atan2(end.y - start.y, end.x - start.x);
        const size = 9 + l.strength * 8;
        const corner = (r: number, turn: number) =>
          `${end.x + r * Math.cos(angle + turn)},${end.y + r * Math.sin(angle + turn)}`;

        const arrow = root.current.children[i] as HTMLElement;
        const [line] = arrow.getElementsByTagName('line');
        const [head] = arrow.getElementsByTagName('polygon');
        const [handle] = arrow.getElementsByTagName('button');
        Object.entries({ x1: start.x, y1: start.y, x2: end.x, y2: end.y }).forEach(([k, v]) => line.setAttribute(k, `${v}`));
        line.style.strokeWidth = `${2 + l.strength * 5}`;
        head.setAttribute('points', [corner(size, 0), corner(size * 0.8, 1.9), corner(size * 0.8, -1.9)].join(' '));
        handle.style.transform = `translate(${start.x}px, ${start.y}px)`;
        arrow.classList.toggle('behind', dot(direction, towardsViewer) < -0.15 * Math.hypot(...towardsViewer));
      });
    };
    place();
    scene.onFrame = place;
    return () => {
      scene.onFrame = undefined;
    };
  }, [controller, lights, radius, ...centre]);

  const aim = (e: React.PointerEvent, index: number) => {
    onChoose(index);
    const scene = controller.current;
    const light = lights[index];
    const start = lightDirection(light);
    const towardsStart = scene.rayThrough(0, 0).origin.map((o, k) => centre[k] + start[k] * radius - o);
    // it stays on the side of the shape where it was, in front or behind
    const side = dot(start, towardsStart) < 0 ? -1 : 1;

    followPointer(e, root.current, (x, y) => {
      // where the line of sight goes through the sphere, or passes it closest
      const { origin, direction } = scene.rayThrough(x, y);
      const from = origin.map((o, k) => o - centre[k]);
      const closest = -dot(from, direction);
      const inside = closest ** 2 - dot(from, from) + radius ** 2;
      const t = closest + side * Math.sqrt(Math.max(0, inside));
      const at = from.map((f, k) => f + direction[k] * t);
      const length = Math.hypot(...at);
      const d = at.map((v) => v / length);
      onChange(index, {
        ...light,
        azimuth: Math.round((Math.atan2(d[1], d[0]) * 180) / Math.PI),
        height: Math.round(Math.max(MIN_HEIGHT, (Math.asin(Math.max(-1, Math.min(1, d[2]))) * 180) / Math.PI)),
      });
    });
  };

  return (
    <div className='light-arrows' ref={root}>
      {lights.map((l, i) => (
        <div key={i} className={i === chosen ? 'chosen' : undefined}>
          <svg aria-hidden>
            <line />
            <polygon />
          </svg>
          <button
            aria-label={`Aim the light ${lightName(l).toLowerCase()} in the 3D view, by dragging or with the arrow keys`}
            onPointerDown={(e) => aim(e, i)}
            onKeyDown={(e) => {
              const next = nudge(l, e.key);
              if (!next) return;
              e.preventDefault();
              onChoose(i);
              onChange(i, next);
            }}
          />
        </div>
      ))}
    </div>
  );
};

export default LightArrows;
