import { ArcRotateCamera } from '@babylonjs/core/Cameras/arcRotateCamera.pure';
import { Engine } from '@babylonjs/core/Engines/engine.pure';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight.pure';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight.pure';
import { Material } from '@babylonjs/core/Materials/material.pure';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial.pure';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color.pure';
import { Matrix, Vector3 } from '@babylonjs/core/Maths/math.vector.pure';
import { Buffer, VertexBuffer } from '@babylonjs/core/Buffers/buffer.pure';
import { LinesMesh } from '@babylonjs/core/Meshes/linesMesh.pure';
import { Mesh } from '@babylonjs/core/Meshes/mesh.pure';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.pure';
import { Scene } from '@babylonjs/core/scene.pure';
import { CreateLineSystem } from '@babylonjs/core/Meshes/Builders/linesBuilder.pure';
import type { Shape, Surroundings } from '../generators/types';
import type { Surface } from './geometry/meshGrowth';
import { ParallelTransportMesh, withoutDuplicates } from './geometry/parallelTransportFrames';
import { createMaterial, MaterialId } from './materials';
import { registerBabylon } from './register';
import { bake, BakedMesh, normalize, smoothNormals, SourceMesh } from './production/bake';
import { PATTERNS } from './shaders/patterns';
import type { ArSession, ArStatus } from './webAR';

export type View = 'perspective' | 'top' | 'front' | 'side';

export interface Stats {
  size: [number, number, number];
  points: number;
  /** mm of path, 0 for shapes without one */
  length: number;
  triangles: number;
}

// horizontal and vertical angle, with z up a horizontal angle of 90 degrees looks from -y
const VIEWS: Record<View, [number, number]> = {
  perspective: [Math.PI / 3, Math.PI / 2.7],
  top: [Math.PI / 2, 0.001],
  front: [Math.PI / 2, Math.PI / 2],
  side: [0, Math.PI / 2],
};

/** Owns everything Babylon: there is exactly one engine and one scene for as long as the canvas is there. */
export class SceneController {
  private engine: Engine;
  private scene: Scene;
  private camera: ArcRotateCamera;
  private meshes: Mesh[] = [];
  /** a surface that is still growing, only to look at */
  private preview?: Mesh;
  /** an earlier moment of the growth, shown instead of the shape itself */
  private moment?: Mesh;
  private material?: Material;
  private look: { id: MaterialId; color: string } = { id: 'plain', color: '#ffffff' };
  private sky: HemisphericLight;
  private sun: DirectionalLight;
  private inAR = false;
  private grid?: LinesMesh;
  private min = Vector3.Zero();
  private max = Vector3.Zero();
  private points = 0;
  private length = 0;
  private awakeUntil = 0;
  private waiting = false;
  private time = 0;
  private observer: ResizeObserver;

  paths: Vector3[][] = [];
  tube = { radius: 1.5, divisions: 8 };
  playing = true;
  animated = false;
  /** what has to stay in view besides the shape itself */
  room?: Surroundings;
  /** called after everything is drawn, for what is on top of the 3D view */
  onFrame?: () => void;

  constructor(private canvas: HTMLCanvasElement) {
    registerBabylon();
    this.engine = new Engine(canvas, true, {}, true);
    this.scene = new Scene(this.engine);
    // same handedness as the printer and the exported files, z is up
    this.scene.useRightHandedSystem = true;
    this.scene.clearColor = new Color4(0, 0, 0, 0);

    const sky = (this.sky = new HemisphericLight('sky', new Vector3(0, 0, 1), this.scene));
    sky.intensity = 0.55;
    sky.groundColor = new Color3(0.45, 0.5, 0.55);
    const sun = (this.sun = new DirectionalLight('sun', new Vector3(0.9, 0.7, -0.6), this.scene));
    sun.intensity = 0.55;

    this.camera = new ArcRotateCamera('camera', ...VIEWS.perspective, 500, Vector3.Zero(), this.scene);
    this.camera.upVector = new Vector3(0, 0, 1);
    this.camera.attachControl(canvas, true);
    this.camera.wheelDeltaPercentage = 0.02;
    this.camera.pinchDeltaPercentage = 0.02;

    ['pointerdown', 'pointermove', 'wheel', 'keydown'].forEach((e) =>
      canvas.addEventListener(e, () => this.wake(1500), { passive: true })
    );

    this.observer = new ResizeObserver(() => {
      this.engine.resize();
      this.wake();
    });
    this.observer.observe(canvas);

    this.engine.runRenderLoop(() => {
      const moving = this.animated && this.playing;
      // nothing changes most of the time, so do not keep the graphics card busy
      if (!this.inAR && !moving && performance.now() > this.awakeUntil) return;
      if (moving && this.material instanceof ShaderMaterial) {
        this.time += Math.min(this.engine.getDeltaTime(), 100) / 1000;
        this.material.setFloat('time', this.time);
      }
      this.scene.render();
      this.onFrame?.();
    });
  }

  private wake = (duration = 300) => {
    this.awakeUntil = Math.max(this.awakeUntil, performance.now() + duration);
  };

  /** the built-in shaders are downloaded when they are first needed, which can take longer than any fixed time */
  private wakeWhenReady() {
    this.wake();
    if (this.waiting) return;
    this.waiting = true;
    this.scene.executeWhenReady(() => {
      this.waiting = false;
      this.wake();
    });
  }

  clear() {
    this.meshes.forEach((m) => m.dispose());
    this.meshes = [];
    this.paths = [];
    this.length = 0;
    this.showMoment();
    this.removePreview();
    this.wake();
  }

  private removePreview() {
    this.preview?.dispose();
    this.preview = undefined;
    this.points = 0;
    this.min = new Vector3(Infinity, Infinity, Infinity);
    this.max = new Vector3(-Infinity, -Infinity, -Infinity);
  }

  private surfaceMesh({ positions, indices }: Surface) {
    const normals = normalize(smoothNormals(positions, indices));
    const mesh = new Mesh('surface', this.scene);
    const vertexData = new VertexData();
    Object.assign(vertexData, { positions, indices, normals });
    vertexData.applyToMesh(mesh);
    // which way the shaders move it
    mesh.setVerticesBuffer(new Buffer(this.engine, normals, false, 3).createVertexBuffer('directionA', 0, 3));
    this.prepare(mesh);
    return mesh;
  }

  /** looks back at a surface of before, or at the shape itself again. The shape does not change */
  showMoment(surface?: Surface) {
    this.moment?.dispose();
    this.moment = surface && this.surfaceMesh(surface);
    this.meshes.forEach((m) => m.setEnabled(!surface));
    this.wake();
  }

  /** shows a surface that is still growing, until the next one or the first path */
  showPreview(surface: Surface) {
    this.removePreview();
    const { positions } = surface;
    this.points = positions.length / 3;
    for (let i = 0; i < positions.length; i += 3) {
      this.min.minimizeInPlaceFromFloats(positions[i], positions[i + 1], positions[i + 2]);
      this.max.maximizeInPlaceFromFloats(positions[i], positions[i + 1], positions[i + 2]);
    }
    this.preview = this.surfaceMesh(surface);
  }

  private prepare(mesh: Mesh) {
    mesh.material = this.material ?? null;
    mesh.isPickable = false;
    // the shaders move vertices outside of the bounding box Babylon knows about
    mesh.alwaysSelectAsActiveMesh = true;
    this.wakeWhenReady();
  }

  private addMesh(mesh: Mesh) {
    this.prepare(mesh);
    if (this.moment) mesh.setEnabled(false);
    this.meshes.push(mesh);
  }

  private addTube(path: Vector3[]) {
    if (withoutDuplicates(path).length < 2) return;
    this.addMesh(
      new ParallelTransportMesh(path, this.tube.radius, this.tube.divisions, this.material, 2, this.scene)
    );
  }

  addPath(path: Vector3[]) {
    if (this.preview) this.removePreview();
    this.paths.push(path);
    path.forEach((v, i) => {
      this.min.minimizeInPlace(v);
      this.max.maximizeInPlace(v);
      if (i > 0) this.length += Vector3.Distance(path[i - 1], v);
    });
    this.points += path.length;
    this.addTube(path);
  }

  show(shape: Shape) {
    this.clear();
    shape.paths?.forEach((p) => this.addPath(p));
    shape.meshes?.(this.scene).forEach((mesh) => {
      const { minimumWorld, maximumWorld } = mesh.getBoundingInfo().boundingBox;
      this.min.minimizeInPlace(minimumWorld);
      this.max.maximizeInPlace(maximumWorld);
      this.points += mesh.getTotalVertices();
      this.addMesh(mesh);
    });
  }

  setTube(radius: number, divisions: number) {
    if (radius === this.tube.radius && divisions === this.tube.divisions) return;
    this.tube = { radius, divisions };
    if (this.paths.length === 0) return;
    this.meshes.forEach((m) => m.dispose());
    this.meshes = [];
    this.paths.forEach((p) => this.addTube(p));
  }

  setMaterial(id: MaterialId, color: string) {
    const previous = this.material;
    this.look = { id, color };
    this.material = createMaterial(this.scene, id, color);
    if (this.material instanceof ShaderMaterial) this.material.setFloat('time', this.time);
    this.meshes.forEach((m) => (m.material = this.material));
    [this.preview, this.moment].forEach((m) => m && (m.material = this.material));
    previous?.dispose();
    this.wakeWhenReady();
  }

  /** fits the shape in the view, leaves the direction as it is when no view is given */
  fit(view?: View) {
    if (!Number.isFinite(this.min.x)) return;
    const size = this.max.subtract(this.min);
    let radius = Math.max(size.length() / 2 + this.tube.radius, 1);
    let target = this.min.add(this.max).scale(0.5);
    if (this.room) {
      // from the bed up to the top of the sphere
      const [x, y, z] = this.room.centre;
      const height = z + this.room.radius;
      target = new Vector3(x, y, height / 2);
      radius = Math.max(radius, height / 2, this.room.radius) * 1.12;
    }
    const aspect = this.engine.getAspectRatio(this.camera);
    const halfAngle = Math.atan(Math.tan(this.camera.fov / 2) * Math.min(1, aspect));

    this.camera.setTarget(target);
    this.camera.radius = (radius / Math.sin(halfAngle)) * 0.88;
    this.camera.lowerRadiusLimit = radius * 0.05;
    this.camera.upperRadiusLimit = radius * 20;
    this.camera.minZ = radius * 0.01;
    this.camera.maxZ = radius * 40;
    this.camera.panningSensibility = 1500 / radius;
    if (view) [this.camera.alpha, this.camera.beta] = VIEWS[view];
    this.drawGrid(size);
    this.wakeWhenReady();
  }

  /** the print bed, a line every 10, 50 or 100 mm */
  private drawGrid(size: Vector3) {
    this.grid?.dispose();
    const extent = Math.max(size.x, size.y);
    const step = extent > 1500 ? 500 : extent > 600 ? 100 : extent > 80 ? 50 : 10;
    const centerX = Math.round((this.min.x + this.max.x) / 2 / step) * step;
    const centerY = Math.round((this.min.y + this.max.y) / 2 / step) * step;
    const count = Math.min(20, Math.ceil(extent / 2 / step) + 1);
    const half = count * step;
    const z = this.min.z - this.tube.radius;
    const lines: Vector3[][] = [];
    for (let i = -count; i <= count; i++) {
      const o = i * step;
      lines.push([new Vector3(centerX + o, centerY - half, z), new Vector3(centerX + o, centerY + half, z)]);
      lines.push([new Vector3(centerX - half, centerY + o, z), new Vector3(centerX + half, centerY + o, z)]);
    }
    this.grid = CreateLineSystem('grid', { lines }, this.scene);
    this.grid.color = new Color3(0.27, 0.42, 0.46);
    this.grid.isPickable = false;
  }

  /** position within the canvas, in the pixels of the page */
  toScreen([x, y, z]: number[]) {
    const { clientWidth: width, clientHeight: height } = this.canvas;
    const viewport = this.camera.viewport.toGlobal(width, height);
    const point = Vector3.Project(new Vector3(x, y, z), Matrix.IdentityReadOnly, this.scene.getTransformMatrix(), viewport);
    return { x: point.x, y: point.y };
  }

  /** the line from the camera through a position within the canvas */
  rayThrough(x: number, y: number) {
    const { clientWidth: width, clientHeight: height } = this.canvas;
    const m = this.camera.getViewMatrix().m;
    const scale = Math.tan(this.camera.fov / 2);
    const across = ((x / width) * 2 - 1) * scale * (width / height);
    const upwards = (1 - (y / height) * 2) * scale;
    const direction = new Vector3(
      m[0] * across + m[1] * upwards - m[2],
      m[4] * across + m[5] * upwards - m[6],
      m[8] * across + m[9] * upwards - m[10]
    ).normalize();
    return { origin: this.camera.globalPosition.asArray() as number[], direction: direction.asArray() as number[] };
  }

  get stats(): Stats {
    const size = Number.isFinite(this.min.x) ? this.max.subtract(this.min) : Vector3.Zero();
    return {
      size: [size.x, size.y, size.z],
      points: this.points,
      length: this.length,
      triangles: [...this.meshes, this.preview].reduce((sum, m) => sum + (m?.getTotalIndices() ?? 0) / 3, 0),
    };
  }

  private source(mesh: Mesh): SourceMesh {
    return {
      positions: mesh.getVerticesData(VertexBuffer.PositionKind),
      normals: mesh.getVerticesData(VertexBuffer.NormalKind),
      indices: mesh.getIndices(),
      directions: mesh.isVerticesDataPresent('directionA') ? mesh.getVerticesData('directionA') : undefined,
    };
  }

  /** what is on screen right now, with the pattern of the shader in the geometry */
  baked(maxTubeSides = Infinity): BakedMesh {
    const { id, color } = this.look;
    if (this.paths.length === 0 || this.tube.divisions <= maxTubeSides)
      return bake(this.meshes.map((m) => this.source(m)), id, color, this.time);

    const sources = this.meshes.map((m) => {
      const { curvePoints } = m as ParallelTransportMesh;
      const light = new ParallelTransportMesh(curvePoints, this.tube.radius, maxTubeSides, undefined, 2, this.scene);
      const source = this.source(light);
      light.dispose();
      return source;
    });
    return bake(sources, id, color, this.time);
  }

  /** the lines to print, moved by the pattern of the shader like the tubes around them */
  bakedPaths(): Vector3[][] {
    const pattern = PATTERNS[this.look.id];
    if (!pattern) return this.paths;
    return this.meshes.map((m) =>
      (m as ParallelTransportMesh)
        ._constructFrames((m as ParallelTransportMesh).curvePoints)
        .map(({ position: p, normal }) => p.add(normal.scale(pattern(p.x, p.y, p.z, this.time))))
    );
  }

  /** shows the shape in the room through the camera of the phone */
  async startAR(
    overlay: HTMLElement,
    onStatus: (status: ArStatus) => void,
    onEnd: () => void
  ): Promise<ArSession> {
    const { startWebAR } = await import(/* webpackChunkName: "webar" */ './webAR');

    // millimetres and z-up to metres and y-up, standing on the origin
    const [x, y, bottom] = this.baked().base;
    const model = new TransformNode('model', this.scene);
    model.scaling.setAll(0.001);
    model.rotation.x = -Math.PI / 2;
    model.position.set(-x / 1000, -bottom / 1000, y / 1000);
    this.meshes.forEach((m) => (m.parent = model));
    const swapUp = () =>
      [this.sky, this.sun].forEach(({ direction: d }) =>
        this.inAR ? d.set(d.x, d.z, -d.y) : d.set(d.x, -d.z, d.y)
      );

    this.inAR = true;
    this.grid?.setEnabled(false);
    swapUp();

    return startWebAR(this.scene, model, overlay, onStatus, () => {
      this.inAR = false;
      this.meshes.forEach((m) => (m.parent = null));
      model.dispose();
      this.grid?.setEnabled(true);
      swapUp();
      this.engine.resize();
      this.wake(1000);
      onEnd();
    });
  }

  dispose() {
    this.observer.disconnect();
    this.engine.stopRenderLoop();
    this.scene.dispose();
    this.engine.dispose();
  }
}
