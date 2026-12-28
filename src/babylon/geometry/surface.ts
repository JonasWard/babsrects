import { Buffer } from '@babylonjs/core/Buffers/buffer.pure';
import { Mesh } from '@babylonjs/core/Meshes/mesh.pure';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { Scene } from '@babylonjs/core/scene.pure';

/** flat grid around the origin, with the same attributes as the tubes so all shaders work on it */
export const createSurface = (size: number, xCount: number, yCount: number, scene: Scene): Mesh => {
  const positions: number[] = [];
  const uvs: number[] = [];
  const up: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= xCount; i++) {
    const x = (i - xCount / 2) * size;
    for (let j = 0; j <= yCount; j++) {
      const y = (j - yCount / 2) * size;
      positions.push(x, y, 0);
      uvs.push(i * size, j * size);
      up.push(0, 0, 1);

      if (i < xCount && j < yCount) {
        const a = i * (yCount + 1) + j;
        const b = a + yCount + 1;
        indices.push(a, b, a + 1, a + 1, b, b + 1);
      }
    }
  }

  const mesh = new Mesh('surface', scene);
  const vertexData = new VertexData();
  Object.assign(vertexData, { positions, indices, uvs, normals: up });
  vertexData.applyToMesh(mesh);

  const attributes: [string, number[], number][] = [
    ['directionA', up, 3],
    ['patternUV', uvs, 2],
  ];
  attributes.forEach(([name, data, stride]) =>
    mesh.setVerticesBuffer(new Buffer(scene.getEngine(), data, false, stride).createVertexBuffer(name, 0, stride))
  );

  return mesh;
};
