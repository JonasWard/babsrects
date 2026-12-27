declare module 'b-spline' {
  export default function bspline(
    t: number,
    degree: number,
    points: number[][],
    knots?: number[],
    weights?: number[]
  ): number[];
}
