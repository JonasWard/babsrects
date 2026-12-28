const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n;
});

const crc32 = (data: Uint8Array) => {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) c = CRC_TABLE[(c ^ data[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};

const concat = (parts: Uint8Array[]) => {
  const result = new Uint8Array(parts.reduce((sum, p) => sum + p.length, 0));
  let offset = 0;
  parts.forEach((p) => {
    result.set(p, offset);
    offset += p.length;
  });
  return result;
};

const ascii = (text: string) => Uint8Array.from(text, (c) => c.charCodeAt(0));

const bigEndian = (v: number) => Uint8Array.of(v >>> 24, v >>> 16, v >>> 8, v);

/** uncompressed zip, with the content of every file at a multiple of 64 bytes as usdz asks for */
export const createZip = (files: { name: string; data: Uint8Array }[]): Uint8Array<ArrayBuffer> => {
  const local: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;

  files.forEach(({ name, data }) => {
    const nameBytes = ascii(name);
    // an extra field needs at least 4 bytes for its own header
    let padding = (64 - ((offset + 30 + nameBytes.length) % 64)) % 64;
    if (padding > 0 && padding < 4) padding += 64;
    const extra = new Uint8Array(padding);
    if (padding > 0) new DataView(extra.buffer).setUint32(0, 0x1986 | ((padding - 4) << 16), true);

    // version, flags, method, time, date, crc, sizes, name and extra length: the same in both headers
    const common = (extraLength: number) => {
      const view = new DataView(new ArrayBuffer(26));
      view.setUint16(0, 10, true);
      view.setUint16(8, 0x21, true); // 1 January 1980
      view.setUint32(10, crc32(data), true);
      view.setUint32(14, data.length, true);
      view.setUint32(18, data.length, true);
      view.setUint16(22, nameBytes.length, true);
      view.setUint16(24, extraLength, true);
      return new Uint8Array(view.buffer);
    };

    const rest = new DataView(new ArrayBuffer(14));
    rest.setUint32(10, offset, true);
    central.push(ascii('PK\x01\x02\x0a\x00'), common(0), new Uint8Array(rest.buffer), nameBytes);

    const header = [ascii('PK\x03\x04'), common(padding), nameBytes, extra];
    local.push(...header, data);
    offset += header.reduce((sum, p) => sum + p.length, 0) + data.length;
  });

  const directory = concat(central);
  const end = new DataView(new ArrayBuffer(18));
  end.setUint16(4, files.length, true);
  end.setUint16(6, files.length, true);
  end.setUint32(8, directory.length, true);
  end.setUint32(12, offset, true);

  return concat([...local, directory, ascii('PK\x05\x06'), new Uint8Array(end.buffer)]);
};

/** uncompressed rgb png, only meant for small images */
export const createPNG = (size: number, pixel: (x: number, y: number) => number[]): Uint8Array<ArrayBuffer> => {
  const raw = new Uint8Array(size * (size * 3 + 1));
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) raw.set(pixel(x, y), y * (size * 3 + 1) + 1 + x * 3);

  const blocks: Uint8Array[] = [Uint8Array.of(0x78, 0x01)];
  for (let i = 0; i < raw.length; i += 65535) {
    const block = raw.subarray(i, i + 65535);
    const n = block.length;
    blocks.push(Uint8Array.of(i + n === raw.length ? 1 : 0, n & 255, n >> 8, ~n & 255, (~n >> 8) & 255), block);
  }
  let [a, b] = [1, 0];
  raw.forEach((v) => {
    a = (a + v) % 65521;
    b = (b + a) % 65521;
  });
  blocks.push(bigEndian(((b << 16) | a) >>> 0));

  const chunk = (type: string, data: Uint8Array) => {
    const content = concat([ascii(type), data]);
    return concat([bigEndian(data.length), content, bigEndian(crc32(content))]);
  };

  return concat([
    ascii('\x89PNG\r\n\x1a\n'),
    chunk('IHDR', concat([bigEndian(size), bigEndian(size), Uint8Array.of(8, 2, 0, 0, 0)])),
    chunk('IDAT', concat(blocks)),
    chunk('IEND', new Uint8Array(0)),
  ]);
};
