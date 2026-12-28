import { Vector3 } from '@babylonjs/core/Maths/math.vector.pure';

export interface GcodeSettings {
  /** nozzle temperature in °C */
  temperature: number;
  /** extruder units per mm travelled */
  extrusion: number;
  /** where the middle of the shape's footprint ends up on the machine, z is the bed */
  center: { x: number; y: number; z: number };
  /** mm/min while extruding */
  printSpeed: number;
}

export const DEFAULT_GCODE_SETTINGS: GcodeSettings = {
  temperature: 190,
  extrusion: 0.5,
  center: { x: 200, y: 200, z: 235 },
  printSpeed: 1800,
};

const TRAVEL_SPEED = 4800;
const RETRACTION = 0.5;
const CLEARANCE = 4.5;

const n3 = (v: number) => v.toFixed(3);
const n5 = (v: number) => v.toFixed(5);

export const boundingBox = (positions: Vector3[]) => {
  const min = new Vector3(Infinity, Infinity, Infinity);
  const max = new Vector3(-Infinity, -Infinity, -Infinity);
  positions.forEach((v) => {
    min.minimizeInPlace(v);
    max.maximizeInPlace(v);
  });
  return { min, max };
};

export const createGcode = (
  paths: Vector3[][],
  settings: GcodeSettings = DEFAULT_GCODE_SETTINGS
): string => {
  const { temperature, extrusion, center, printSpeed } = settings;
  const { min, max } = boundingBox(paths.flat());
  const offset = new Vector3(
    center.x - (min.x + max.x) * 0.5,
    center.y - (min.y + max.y) * 0.5,
    center.z - min.z
  );

  const lines = [
    'G21 ; millimetres',
    'G90 ; absolute positions',
    'M82 ; absolute extrusion',
    'M106 S0',
    `M104 S${temperature} T0`,
    `M109 S${temperature} T0`,
    'G28 ; home all axes',
    'T0',
    'G92 E0',
    `G1 E${n5(-RETRACTION)} F${printSpeed}`,
  ];

  let e = 0;
  let top = center.z;

  paths.forEach((path, index) => {
    const [first, ...rest] = path.map((v) => v.add(offset));
    if (index > 0) lines.push(`G1 E${n5(e - RETRACTION)} F${printSpeed}`);
    lines.push(
      `G0 Z${n3(Math.max(top, first.z) + CLEARANCE)} F${TRAVEL_SPEED}`,
      `G0 X${n3(first.x)} Y${n3(first.y)} F${TRAVEL_SPEED}`,
      `G0 Z${n3(first.z)} F${TRAVEL_SPEED}`,
      `G1 E${n5(e)} F${printSpeed}`
    );

    let previous = first;
    top = Math.max(top, first.z);
    rest.forEach((v) => {
      e += Vector3.Distance(previous, v) * extrusion;
      lines.push(`G1 X${n3(v.x)} Y${n3(v.y)} Z${n3(v.z)} E${n5(e)}`);
      top = Math.max(top, v.z);
      previous = v;
    });
  });

  lines.push(
    `G1 E${n5(e - RETRACTION)} F${printSpeed}`,
    `G0 Z${n3(top + 20)} F${TRAVEL_SPEED}`,
    'M104 S0 T0 ; heater off',
    'M84 ; motors off'
  );

  return lines.join('\n') + '\n';
};

/**
 * Reads the extruded parts of a gcode file. Travel moves split the result into separate paths.
 * Handles absolute and relative positions (G90/G91) and extrusion (M82/M83).
 */
export const parseGcode = (content: string): Vector3[][] => {
  const paths: Vector3[][] = [];
  let current: Vector3[] | undefined;
  let position = Vector3.Zero();
  let e = 0;
  let relative = false;
  let relativeE = false;

  content.split(/\r?\n/).forEach((raw) => {
    const line = raw.replace(/;.*$|\([^)]*\)/g, '').toUpperCase();
    const words: Record<string, number> = {};
    for (const [, letter, value] of line.matchAll(/([A-Z])\s*(-?(?:\d+\.?\d*|\.\d+))/g))
      if (!(letter in words)) words[letter] = parseFloat(value);

    if (words.G === 90) relative = relativeE = false;
    else if (words.G === 91) relative = relativeE = true;
    else if (words.M === 82) relativeE = false;
    else if (words.M === 83) relativeE = true;
    else if (words.G === 92) {
      if (words.E !== undefined) e = words.E;
      position = new Vector3(words.X ?? position.x, words.Y ?? position.y, words.Z ?? position.z);
    } else if (words.G === 0 || words.G === 1) {
      const next = relative
        ? position.add(new Vector3(words.X ?? 0, words.Y ?? 0, words.Z ?? 0))
        : new Vector3(words.X ?? position.x, words.Y ?? position.y, words.Z ?? position.z);
      const extruded = words.E === undefined ? 0 : relativeE ? words.E : words.E - e;
      if (words.E !== undefined) e = relativeE ? e + words.E : words.E;

      const moved = !next.equals(position);
      if (moved && extruded > 0) {
        if (!current) paths.push((current = [position]));
        current.push(next);
      } else if (moved) current = undefined;
      position = next;
    }
  });

  return paths;
};
