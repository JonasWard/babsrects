import { createPNG, createZip } from './archive';
import { BakedMesh, hexToLinear } from './bake';

/*
 * Apple's AR viewer does not reliably show colours stored per vertex, so the pattern colours are in a
 * small image with every direction in it. A vertex looks its own direction up (octahedral mapping).
 */
const TEXTURE_SIZE = 128;

const flip = (a: number, b: number) => (1 - Math.abs(b)) * (a < 0 ? -1 : 1);

export const directionToUV = (x: number, y: number, z: number): [number, number] => {
  const sum = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1;
  let [u, v] = [x / sum, y / sum];
  if (z < 0) [u, v] = [flip(u, v), flip(v, u)];
  return [u * 0.5 + 0.5, v * 0.5 + 0.5];
};

export const uvToDirection = (s: number, t: number): [number, number, number] => {
  let [x, y] = [s * 2 - 1, t * 2 - 1];
  const z = 1 - Math.abs(x) - Math.abs(y);
  if (z < 0) [x, y] = [flip(x, y), flip(y, x)];
  const length = Math.hypot(x, y, z);
  return [x / length, y / length, z / length];
};

const createDirectionTexture = () =>
  createPNG(TEXTURE_SIZE, (x, y) =>
    uvToDirection((x + 0.5) / TEXTURE_SIZE, 1 - (y + 0.5) / TEXTURE_SIZE).map((n) =>
      Math.round((0.5 + 0.5 * n) * 255)
    )
  );

const short = (v: number, digits: number) => String(+v.toFixed(digits));

/** three numbers at a time as (x, y, z), in the metres and y-up of the viewer */
const tuples = (data: ArrayLike<number>, map: (x: number, y: number, z: number) => string) => {
  const result: string[] = [];
  for (let i = 0; i < data.length; i += 3) result.push(map(data[i], data[i + 1], data[i + 2]));
  return result.join(',');
};

/**
 * The image folds open along its edges, so a triangle with corners on both sides of a fold would run
 * through all the colours in between. Those get their own corners, with the one colour of its middle.
 */
const splitAtFolds = (mesh: BakedMesh) => {
  const { normals } = mesh;
  const positions = Array.from(mesh.positions);
  const allNormals = Array.from(normals);
  const indices = Array.from(mesh.indices);
  const uvs: [number, number][] = [];
  for (let i = 0; i < normals.length; i += 3)
    uvs.push(directionToUV(normals[i], normals[i + 1], normals[i + 2]));

  for (let i = 0; i < indices.length; i += 3) {
    const corners = [indices[i], indices[i + 1], indices[i + 2]];
    const middle = [0, 1, 2].map((k) => corners.reduce((sum, c) => sum + normals[c * 3 + k], 0));
    // without a fold in between, the middle on the image is also the middle of the directions
    const [s, r] = [0, 1].map((k) => corners.reduce((sum, c) => sum + uvs[c][k], 0) / 3);
    const onImage = uvToDirection(s, r);
    const length = Math.hypot(...middle);
    if (middle.reduce((sum, m, k) => sum + m * onImage[k], 0) > 0.8 * length) continue;

    const uv = directionToUV(middle[0], middle[1], middle[2]);
    corners.forEach((c, k) => {
      indices[i + k] = uvs.length;
      uvs.push(uv);
      for (let j = 0; j < 3; j++) {
        positions.push(mesh.positions[c * 3 + j]);
        allNormals.push(normals[c * 3 + j]);
      }
    });
  }

  return { positions, normals: allNormals, indices, uvs };
};

export const createUSDZ = (mesh: BakedMesh): Uint8Array<ArrayBuffer> => {
  const patterned = mesh.color === 'normals';
  const { positions, normals, indices, uvs } = patterned ? splitAtFolds(mesh) : { ...mesh, uvs: [] };
  const [cx, cy, bottom] = mesh.base;
  const point = (x: number, y: number, z: number) =>
    `(${short((x - cx) / 1000, 5)},${short((z - bottom) / 1000, 5)},${short((cy - y) / 1000, 5)})`;
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < positions.length; i++) {
    min[i % 3] = Math.min(min[i % 3], positions[i]);
    max[i % 3] = Math.max(max[i % 3], positions[i]);
  }

  const usda = `#usda 1.0
(
    customLayerData = {
        string creator = "babsrects"
    }
    defaultPrim = "Shape"
    metersPerUnit = 1
    upAxis = "Y"
)

def Xform "Shape" (
    assetInfo = {
        string name = "Shape"
    }
    kind = "component"
)
{
    def Mesh "Mesh" (
        prepend apiSchemas = ["MaterialBindingAPI"]
    )
    {
        uniform bool doubleSided = 1
        uniform token subdivisionScheme = "none"
        float3[] extent = [${point(min[0], max[1], min[2])}, ${point(max[0], min[1], max[2])}]
        int[] faceVertexCounts = [${Array(indices.length / 3).fill(3).join(',')}]
        int[] faceVertexIndices = [${indices.join(',')}]
        point3f[] points = [${tuples(positions, point)}]
        normal3f[] normals = [${tuples(normals, (x, y, z) => `(${short(x, 2)},${short(z, 2)},${short(-y, 2)})`)}] (
            interpolation = "vertex"
        )${
          patterned
            ? `
        texCoord2f[] primvars:st = [${uvs.map(([s, t]) => `(${short(s, 3)},${short(t, 3)})`).join(',')}] (
            interpolation = "vertex"
        )`
            : ''
        }
        rel material:binding = </Shape/Material>
    }

    def Material "Material"
    {
        token outputs:surface.connect = </Shape/Material/Surface.outputs:surface>

        def Shader "Surface"
        {
            uniform token info:id = "UsdPreviewSurface"
            color3f inputs:diffuseColor${
              patterned
                ? '.connect = </Shape/Material/Colors.outputs:rgb>'
                : ` = (${hexToLinear(mesh.color).map((c) => short(c, 4)).join(', ')})`
            }
            float inputs:metallic = 0
            float inputs:roughness = 0.8
            token outputs:surface
        }${
          patterned
            ? `

        def Shader "Colors"
        {
            uniform token info:id = "UsdUVTexture"
            asset inputs:file = @directions.png@
            token inputs:sourceColorSpace = "sRGB"
            float2 inputs:st.connect = </Shape/Material/Coordinates.outputs:result>
            token inputs:wrapS = "clamp"
            token inputs:wrapT = "clamp"
            float3 outputs:rgb
        }

        def Shader "Coordinates"
        {
            uniform token info:id = "UsdPrimvarReader_float2"
            string inputs:varname = "st"
            float2 outputs:result
        }`
            : ''
        }
    }
}
`;

  const files = [{ name: 'shape.usda', data: new TextEncoder().encode(usda) }];
  if (patterned) files.push({ name: 'directions.png', data: createDirectionTexture() });
  return createZip(files);
};
