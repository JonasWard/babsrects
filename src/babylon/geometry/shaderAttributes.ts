import { Buffer } from '@babylonjs/core/Buffers/buffer.pure';
import type { Mesh } from '@babylonjs/core/Meshes/mesh.pure';

type Values = number[] | Float32Array;

/** what the shaders need besides the usual: which way to move every point, and where it is in the pattern */
export const setShaderAttributes = (mesh: Mesh, directions: Values, patternUVs?: Values) => {
  const set = (name: string, values: Values, size: number) =>
    mesh.setVerticesBuffer(new Buffer(mesh.getEngine(), values, false, size).createVertexBuffer(name, 0, size));

  set('directionA', directions, 3);
  if (patternUVs) set('patternUV', patternUVs, 2);
};
