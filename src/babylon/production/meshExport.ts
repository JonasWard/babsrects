/** plain triangle data, independent of Babylon */
export interface TriangleMesh {
  positions: ArrayLike<number>;
  indices: ArrayLike<number>;
  normals?: ArrayLike<number>;
  uvs?: ArrayLike<number>;
}

const triangleCount = (meshes: TriangleMesh[]) =>
  meshes.reduce((sum, m) => sum + m.indices.length / 3, 0);

/** binary STL: an ascii one easily gets to hundreds of megabytes with these shapes */
export const createSTL = (meshes: TriangleMesh[]): ArrayBuffer => {
  const count = triangleCount(meshes);
  const buffer = new ArrayBuffer(84 + count * 50);
  const view = new DataView(buffer);
  'babsrects'.split('').forEach((c, i) => view.setUint8(i, c.charCodeAt(0)));
  view.setUint32(80, count, true);

  let offset = 84;
  const write = (v: number) => {
    view.setFloat32(offset, v, true);
    offset += 4;
  };

  meshes.forEach(({ positions: p, indices }) => {
    for (let i = 0; i < indices.length; i += 3) {
      const [a, b, c] = [indices[i] * 3, indices[i + 1] * 3, indices[i + 2] * 3];
      const [ux, uy, uz] = [p[b] - p[a], p[b + 1] - p[a + 1], p[b + 2] - p[a + 2]];
      const [vx, vy, vz] = [p[c] - p[a], p[c + 1] - p[a + 1], p[c + 2] - p[a + 2]];
      const normal = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
      const length = Math.hypot(...normal) || 1;

      normal.forEach((n) => write(n / length));
      [a, b, c].forEach((v) => {
        write(p[v]);
        write(p[v + 1]);
        write(p[v + 2]);
      });
      offset += 2; // attribute byte count, unused
    }
  });

  return buffer;
};

/** returned in parts, so a large mesh does not have to fit in a single string */
export const createOBJ = (meshes: TriangleMesh[]): string[] => {
  const parts: string[] = [];
  const f = (v: number) => +v.toFixed(5);
  let vertexOffset = 1;
  let uvOffset = 1;
  let normalOffset = 1;

  meshes.forEach(({ positions, indices, normals, uvs }, index) => {
    const lines = [`o shape_${index}`];
    for (let i = 0; i < positions.length; i += 3)
      lines.push(`v ${f(positions[i])} ${f(positions[i + 1])} ${f(positions[i + 2])}`);
    if (uvs) for (let i = 0; i < uvs.length; i += 2) lines.push(`vt ${f(uvs[i])} ${f(uvs[i + 1])}`);
    if (normals)
      for (let i = 0; i < normals.length; i += 3)
        lines.push(`vn ${f(normals[i])} ${f(normals[i + 1])} ${f(normals[i + 2])}`);

    const corner = (i: number) =>
      `${i + vertexOffset}/${uvs ? i + uvOffset : ''}/${normals ? i + normalOffset : ''}`.replace(/\/+$/, '');
    for (let i = 0; i < indices.length; i += 3)
      lines.push(`f ${corner(indices[i])} ${corner(indices[i + 1])} ${corner(indices[i + 2])}`);

    vertexOffset += positions.length / 3;
    if (uvs) uvOffset += uvs.length / 2;
    if (normals) normalOffset += normals.length / 3;
    parts.push(lines.join('\n') + '\n');
  });

  return parts;
};

export const download = (parts: BlobPart[], name: string) => {
  const url = URL.createObjectURL(new Blob(parts, { type: 'application/octet-stream' }));
  const element = document.createElement('a');
  element.href = url;
  element.download = name;
  document.body.appendChild(element);
  element.click();
  element.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
};
