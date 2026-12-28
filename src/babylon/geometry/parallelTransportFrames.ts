import { Material } from '@babylonjs/core/Materials/material.pure';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.pure';
import { Buffer } from '@babylonjs/core/Buffers/buffer.pure';
import { Mesh } from '@babylonjs/core/Meshes/mesh.pure';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { Scene } from '@babylonjs/core/scene.pure';

/** points on top of each other have no direction, and so no frame either */
export const withoutDuplicates = (points: Vector3[]): Vector3[] =>
  points.filter((v, i) => i === 0 || Vector3.DistanceSquared(v, points[i - 1]) > 1e-10);

export class ParallelTransportMesh extends Mesh {
  curvePoints: Vector3[];
  radius: number;
  divisions: number;
  uvScale: number;

  constructor(
    curvePoints: Vector3[],
    radius = 1.5,
    divisions: number,
    material: Material | undefined,
    uvScale: number,
    scene: Scene
  ) {
    // initializing a mesh
    super('parallelTransportMesh', scene);

    this.curvePoints = withoutDuplicates(curvePoints);
    this.radius = radius;
    this.divisions = divisions;
    this.uvScale = uvScale;

    const { positions, uvs, directions, directionA, patternUV } = this._constructPositions();

    const vertexData = new VertexData();
    vertexData.positions = positions;
    vertexData.uvs = uvs;
    vertexData.indices = this._indices();
    vertexData.normals = directions;
    vertexData.applyToMesh(this);

    // for the shaders: which way to move, and how far along the path
    const engine = scene.getEngine();
    this.setVerticesBuffer(new Buffer(engine, directionA, false, 3).createVertexBuffer('directionA', 0, 3));
    this.setVerticesBuffer(new Buffer(engine, patternUV, false, 2).createVertexBuffer('patternUV', 0, 2));

    if (material) {
      this.material = material;
    }
  }

  /** triangles, counter clockwise when seen from the outside, open tubes get a cap on both ends */
  _indices(): number[] {
    const indices: number[] = [];
    const last = this.curvePoints.length - 1;

    for (let i = 0; i < last; i++) {
      const iA = i * this.divisions;
      const iB = (i + 1) * this.divisions;
      for (let j = 0; j < this.divisions; j++) {
        const next = (j + 1) % this.divisions;
        indices.push(iA + j, iB + j, iA + next, iA + next, iB + j, iB + next);
      }
    }

    if (!this._isClosed(this.curvePoints)) {
      const iE = last * this.divisions;
      for (let j = 1; j < this.divisions - 1; j++) {
        indices.push(0, j, j + 1);
        indices.push(iE, iE + j + 1, iE + j);
      }
    }

    return indices;
  }

  _isClosed(curvePoints: Vector3[]): boolean {
    // checking whether the polygon is closed
    return (
      Vector3.DistanceSquared(
        curvePoints[0],
        curvePoints[curvePoints.length - 1]
      ) < 1e-6
    );
  }

  _constructPositions() {
    const vDelta = this.uvScale / this.divisions;
    const uDelta = this.uvScale / (2.0 * Math.PI * this.radius);
    const circle = Array.from({ length: this.divisions }, (_, i) => {
      const alpha = (i / this.divisions) * 2 * Math.PI;
      return { n: Math.cos(alpha), b: Math.sin(alpha), v: i * vDelta };
    });

    const positions: number[] = [];
    const uvs: number[] = [];
    const directions: number[] = [];
    const directionA: number[] = [];
    const patternUV: number[] = [];

    this._constructFrames(this.curvePoints).forEach(({ normal, biNormal, length, position }) => {
      const u = length * uDelta;

      circle.forEach(({ n, b, v }) => {
        const d = normal.scale(n).addInPlace(biNormal.scale(b));
        positions.push(
          position.x + d.x * this.radius,
          position.y + d.y * this.radius,
          position.z + d.z * this.radius
        );
        directions.push(d.x, d.y, d.z);
        directionA.push(normal.x, normal.y, normal.z);
        uvs.push(u, v);
        patternUV.push(u, position.z * uDelta);
      });
    });

    return { positions, uvs, directions, directionA, patternUV };
  }

  _constructRawTangents(curvePoints: Vector3[], isClosed = false): Vector3[] {
    const rawTangents = [];

    for (let i = 0; i < curvePoints.length - 1; i++) {
      rawTangents.push(curvePoints[i + 1].subtract(curvePoints[i]).normalize());
    }

    if (isClosed) {
      rawTangents.push(rawTangents[0].clone());
    } else {
      rawTangents.push(rawTangents[rawTangents.length - 1].clone());
    }

    return rawTangents;
  }

  __tangentAndLength(t0: Vector3, t1: Vector3) {
    const t = t0.scale(0.5).add(t1.scale(0.5));
    const l = t.length();

    if (l < 1e-6) {
      // case that two tangents are anti-parallel
      return { t: t1, l: 1.0 };
    }

    return { t: t.normalize(), l: 1 / l };
  }

  _constructLocalTangents(rawTangents: Vector3[], isClosed = false) {
    const tangents = [];
    const widthScales = [];

    if (isClosed) {
      const { t, l } = this.__tangentAndLength(
        rawTangents[rawTangents.length - 1],
        rawTangents[0]
      );
      tangents.push(t);
      widthScales.push(l);
    } else {
      tangents.push(rawTangents[0]);
      widthScales.push(1.0);
    }

    for (let i = 0; i < rawTangents.length - 1; i++) {
      const { t, l } = this.__tangentAndLength(
        rawTangents[i],
        rawTangents[i + 1]
      );
      tangents.push(t);
      widthScales.push(l);
    }

    return { tangents, widthScales };
  }

  _constructFrames(curvePoints: Vector3[]) {
    const isClosed = this._isClosed(curvePoints);

    // construct tangents
    const rawTangents = this._constructRawTangents(curvePoints, isClosed);
    const { tangents, widthScales } = this._constructLocalTangents(
      rawTangents,
      isClosed
    );

    // construct frames
    let previousN = this.__firstNormal(tangents[0]);
    let previousL = 0;

    const frames: {
      normal: Vector3;
      biNormal: Vector3;
      tangent: Vector3;
      width: number;
      length: number;
      position: Vector3;
    }[] = [];

    // first frame
    frames.push({
      position: curvePoints[0],
      normal: previousN,
      biNormal: previousN.cross(tangents[0]).normalize(),
      tangent: tangents[0],
      width: widthScales[0],
      length: previousL,
    });

    // loop to construct all the other frames with
    for (let i = 1; i < tangents.length; i++) {
      const { n, b } = this._newNormalBinormal(previousN, tangents[i]);

      previousL += Vector3.Distance(curvePoints[i - 1], curvePoints[i]);

      frames.push({
        position: curvePoints[i],
        normal: n,
        biNormal: b,
        tangent: tangents[i],
        width: widthScales[i],
        length: previousL,
      });

      previousN = n;
    }

    return frames;
  }

  __firstNormal(tangent: Vector3) {
    if (Math.abs(tangent.x) < 1e-6 && Math.abs(tangent.z) < 1e-6) return new Vector3(1, 0, 0);

    // project to world xy & rotate 90 degrees
    return new Vector3(-tangent.z, 0, tangent.x).normalize();
  }

  _newNormalBinormal(previousN: Vector3, currentT: Vector3) {
    let b = previousN.cross(currentT);
    // the path turned exactly into the direction of the previous normal, start over
    if (b.length() < 1e-6) b = this.__firstNormal(currentT).cross(currentT);
    b.normalize();
    const n = currentT.cross(b).normalize();

    return { n, b };
  }
}
