import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector.pure';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.pure';
import type { Scene } from '@babylonjs/core/scene.pure';
import { WebXRHitTest } from '@babylonjs/core/XR/features/WebXRHitTest';
import { WebXRExperienceHelper } from '@babylonjs/core/XR/webXRExperienceHelper';

export type ArStatus = { phase: 'searching' | 'aiming' | 'placed'; scale: number };

export interface ArSession {
  /** lets the shape follow the phone again */
  move: () => void;
  realSize: () => void;
  end: () => void;
}

const MIN_SCALE = 0.02;
const MAX_SCALE = 20;

/**
 * Shows `model` (in metres, standing on the origin) in the room, using the live scene and so with
 * working shaders. The shape follows the middle of the screen until the first tap.
 */
export const startWebAR = async (
  scene: Scene,
  model: TransformNode,
  overlay: HTMLElement,
  onStatus: (status: ArStatus) => void,
  onEnd: () => void
): Promise<ArSession> => {
  const helper = await WebXRExperienceHelper.CreateAsync(scene);
  const root = new TransformNode('ar root', scene);
  root.rotationQuaternion = Quaternion.Identity();
  model.parent = root;
  root.setEnabled(false);

  let status: ArStatus = { phase: 'searching', scale: 1 };
  const update = (part: Partial<ArStatus>) => {
    status = { ...status, ...part };
    root.scaling.setAll(status.scale);
    onStatus(status);
  };

  let turn = 0;
  const setTurn = (angle: number) => {
    turn = angle;
    Quaternion.RotationAxisToRef(Vector3.UpReadOnly, turn, root.rotationQuaternion);
  };

  const place = () => status.phase === 'aiming' && update({ phase: 'placed' });

  // one finger turns, two fingers scale, a tap places
  const fingers = new Map<number, { x: number; y: number }>();
  let travelled = 0;
  const spread = () => {
    const [a, b] = Array.from(fingers.values());
    return Math.hypot(a.x - b.x, a.y - b.y);
  };
  const isButton = (e: Event) => !!(e.target as HTMLElement).closest('button');
  const down = (e: PointerEvent) => {
    if (isButton(e)) return;
    if (fingers.size === 0) travelled = 0;
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  };
  const move = (e: PointerEvent) => {
    const finger = fingers.get(e.pointerId);
    if (!finger) return;
    const before = fingers.size === 2 ? spread() : 0;
    const dx = e.clientX - finger.x;
    travelled += Math.hypot(dx, e.clientY - finger.y);
    finger.x = e.clientX;
    finger.y = e.clientY;
    if (fingers.size === 1) setTurn(turn + dx * 0.01);
    if (fingers.size === 2 && before > 0)
      update({ scale: Math.min(MAX_SCALE, Math.max(MIN_SCALE, (status.scale * spread()) / before)) });
  };
  const up = (e: PointerEvent) => {
    if (!fingers.delete(e.pointerId)) return;
    if (e.type === 'pointerup' && fingers.size === 0 && travelled < 10) place();
  };
  const listeners: [string, (e: any) => void][] = [
    ['pointerdown', down],
    ['pointermove', move],
    ['pointerup', up],
    ['pointercancel', up],
  ];
  listeners.forEach(([name, f]) => overlay.addEventListener(name, f));

  const cleanUp = () => {
    listeners.forEach(([name, f]) => overlay.removeEventListener(name, f));
    model.parent = null;
    root.dispose();
    helper.dispose();
    onEnd();
  };

  try {
    const hitTest = helper.featuresManager.enableFeature(
      WebXRHitTest,
      'latest',
      {},
      true,
      true
    ) as WebXRHitTest;
    // otherwise all results of a frame share the position of the last one
    hitTest.autoCloneTransformation = true;
    hitTest.onHitTestResultObservable.add((results) => {
      if (status.phase === 'placed') return;
      // floors and tables only: what points away from a surface has to point up
      const level = results.find((r) => r.transformationMatrix.m[5] > 0.9);
      if (!level) return;
      root.position.copyFrom(level.position);
      root.setEnabled(true);
      if (status.phase === 'searching') update({ phase: 'aiming' });
    });

    helper.camera.minZ = 0.05;
    helper.camera.maxZ = 100;
    const manager = await helper.enterXRAsync('immersive-ar', 'local', undefined, {
      optionalFeatures: ['dom-overlay'],
      domOverlay: { root: overlay },
    } as XRSessionInit);

    manager.onXRSessionEnded.addOnce(cleanUp);
    // headsets have no page on top of the view to tap on, only the trigger
    if (!(manager.session as any).domOverlayState)
      manager.session.addEventListener('select', () =>
        status.phase === 'placed' ? update({ phase: 'aiming' }) : place()
      );
    update({});

    return {
      move: () => update({ phase: 'aiming' }),
      realSize: () => update({ scale: 1 }),
      end: () => manager.session.end().catch(() => undefined),
    };
  } catch (e) {
    cleanUp();
    throw e;
  }
};
