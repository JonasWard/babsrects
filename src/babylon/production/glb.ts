import { BakedMesh, hexToLinear, toLinear } from './bake';

const FLOAT = 5126;
const UNSIGNED_SHORT = 5123;
const UNSIGNED_INT = 5125;
const VERTICES = 34962;
const INDICES = 34963;

/** binary glTF. The node turns mm and z-up into the metres and y-up that glTF asks for */
export const createGLB = (mesh: BakedMesh, name: string): ArrayBuffer => {
  const { positions, normals, indices, base } = mesh;
  const count = positions.length / 3;
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  positions.forEach((v, i) => {
    min[i % 3] = Math.min(min[i % 3], v);
    max[i % 3] = Math.max(max[i % 3], v);
  });

  const parts: { data: ArrayBufferView; target: number }[] = [
    { data: positions, target: VERTICES },
    { data: normals, target: VERTICES },
    { data: indices, target: INDICES },
  ];
  const accessors: object[] = [
    { bufferView: 0, componentType: FLOAT, count, type: 'VEC3', min, max },
    { bufferView: 1, componentType: FLOAT, count, type: 'VEC3' },
    { bufferView: 2, componentType: UNSIGNED_INT, count: indices.length, type: 'SCALAR' },
  ];
  const attributes: Record<string, number> = { POSITION: 0, NORMAL: 1 };

  if (mesh.color === 'normals') {
    const colors = new Uint16Array(count * 4).fill(65535);
    for (let i = 0; i < count; i++)
      for (let k = 0; k < 3; k++)
        colors[i * 4 + k] = Math.round(toLinear(0.5 + 0.5 * normals[i * 3 + k]) * 65535);
    parts.push({ data: colors, target: VERTICES });
    accessors.push({ bufferView: 3, componentType: UNSIGNED_SHORT, normalized: true, count, type: 'VEC4' });
    attributes.COLOR_0 = 3;
  }

  let byteLength = 0;
  const bufferViews = parts.map(({ data, target }) => {
    const view = { buffer: 0, byteOffset: byteLength, byteLength: data.byteLength, target };
    byteLength += data.byteLength; // all of them are a multiple of 4
    return view;
  });

  const half = Math.SQRT1_2;
  const json = JSON.stringify({
    asset: { version: '2.0', generator: 'babsrects' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [
      {
        name,
        mesh: 0,
        rotation: [-half, 0, 0, half],
        scale: [0.001, 0.001, 0.001],
        translation: [-base[0] / 1000, -base[2] / 1000, base[1] / 1000],
      },
    ],
    meshes: [{ name, primitives: [{ attributes, indices: 2, material: 0 }] }],
    materials: [
      {
        name: mesh.color === 'normals' ? 'pattern' : 'plain',
        doubleSided: true,
        pbrMetallicRoughness: {
          baseColorFactor: [...(mesh.color === 'normals' ? [1, 1, 1] : hexToLinear(mesh.color)), 1],
          metallicFactor: 0,
          roughnessFactor: 0.8,
        },
      },
    ],
    accessors,
    bufferViews,
    buffers: [{ byteLength }],
  });

  const text = new TextEncoder().encode(json);
  const textLength = Math.ceil(text.length / 4) * 4;
  const glb = new ArrayBuffer(12 + 8 + textLength + 8 + byteLength);
  const view = new DataView(glb);
  const bytes = new Uint8Array(glb);

  [0x46546c67, 2, glb.byteLength, textLength, 0x4e4f534a].forEach((v, i) => view.setUint32(i * 4, v, true));
  bytes.fill(0x20, 20, 20 + textLength);
  bytes.set(text, 20);

  let offset = 20 + textLength;
  view.setUint32(offset, byteLength, true);
  view.setUint32(offset + 4, 0x004e4942, true);
  offset += 8;
  parts.forEach(({ data }) => {
    bytes.set(new Uint8Array(data.buffer, data.byteOffset, data.byteLength), offset);
    offset += data.byteLength;
  });

  return glb;
};
