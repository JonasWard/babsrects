import { Vector3 } from '@babylonjs/core/Maths/math.vector.pure';
import { numberRemapping } from './dataHandling';
import { catmullPolylineN, positionScaling, tweeningZ } from './postProcessing';

type ScaleFunction = (z: number) => number;

/** repeats the first layer flat on the print bed, for extra grip */
const basePasses = (firstLayer: Vector3[], count: number): Vector3[] =>
  Array.from({ length: count }, () => firstLayer.map((v) => new Vector3(v.x, v.y, 0))).flat();

/**
 * Rounds a path that goes around in layers. The end points of a rounded polyline stay on the original,
 * unrounded corners, and would stick out as loose ends: start and stop one corner further in instead.
 */
const roundLayers = (path: Vector3[], n: number): Vector3[] => {
  const perPoint = 2 ** Math.min(n, 10);
  return n > 0 && path.length > 3 ? catmullPolylineN(path, n).slice(perPoint, -perPoint) : path;
};

/** a wall going back and forth, one side bulges out with the first series, the other with the second */
export const lightAndSoundToWall = (
  lightArray: number[],
  noiseArray: number[],
  options: {
    layerHeight: number;
    width: number;
    depth: number;
    relief: number;
    resolution: number;
    scaleFunction: ScaleFunction;
    catmullCount: number;
    extraBottomLayers: number;
  }
): Vector3[] => {
  const { layerHeight, width, depth, relief, resolution, scaleFunction } = options;
  const light = numberRemapping(lightArray, 0, relief);
  const noise = numberRemapping(noiseArray, 0, relief);

  // circle segment that is 0 at both ends and 1 in the middle
  const bulge = Array.from({ length: resolution + 1 }, (_, i) => {
    const edge = Math.sqrt(3) / 2;
    return (Math.sqrt(1 - (i / resolution - 0.5) ** 2) - edge) / (1 - edge);
  });

  const positions = light.flatMap((lv, layer) => {
    const side = (direction: 1 | -1, value: number, zOffset: number) =>
      bulge.map((b, i) => {
        const t = i / resolution;
        const v = new Vector3(
          -0.5 * width * direction,
          (t - 0.5) * depth * direction,
          layerHeight * (layer + zOffset + t * 0.5)
        );
        const scaled = positionScaling(v, scaleFunction);
        scaled.x -= direction * b * value;
        return scaled;
      });

    return [...side(1, lv, 0), ...side(-1, noise[layer], 0.5)];
  });

  const firstLayer = positions.slice(0, 2 * (resolution + 1));
  return roundLayers(
    [...basePasses(firstLayer, options.extraBottomLayers), ...positions],
    options.catmullCount
  );
};

/** every series is a corner of the column, its values are the radius at that height */
export const dataToLayers = (
  dataArrays: number[][],
  layerHeight: number,
  inBetweenPositions: number,
  inBetweenRadius: number
): Vector3[][] => {
  const stepsPerCorner = inBetweenPositions + 1;
  const pointCount = dataArrays.length * stepsPerCorner;

  return dataArrays[0].map((_, layer) =>
    Array.from({ length: pointCount }, (_, i) => {
      const angle = (i / pointCount) * 2 * Math.PI;
      const radius =
        i % stepsPerCorner === 0 ? dataArrays[i / stepsPerCorner][layer] : inBetweenRadius;
      return new Vector3(Math.cos(angle) * radius, Math.sin(angle) * radius, layer * layerHeight);
    })
  );
};

export const dataToColumn = (
  dataArrays: number[][],
  options: {
    minRadius: number;
    maxRadius: number;
    layerHeight: number;
    scaleFunction: ScaleFunction;
    catmullCount: number;
    extraBottomLayers: number;
    inBetweenPositions: number;
  }
): Vector3[] => {
  const { minRadius, maxRadius, layerHeight, scaleFunction } = options;
  const layers = dataToLayers(
    dataArrays.map((data) => numberRemapping(data, minRadius, maxRadius)),
    layerHeight,
    options.inBetweenPositions,
    (minRadius + maxRadius) * 0.5
  );

  const path = [
    ...basePasses(layers[0], options.extraBottomLayers),
    ...tweeningZ(layers, layerHeight),
  ].map((v) => positionScaling(v, scaleFunction));

  return roundLayers(path, options.catmullCount);
};
