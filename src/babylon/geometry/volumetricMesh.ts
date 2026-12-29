import { Vector3 } from '@babylonjs/core/Maths/math.vector.pure';
import { Mesh } from '@babylonjs/core/Meshes/mesh.pure';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { Scene } from '@babylonjs/core/scene.pure';
import { catmullPolygonN } from '../../shapeGen/postProcessing';

type IVector = { x: number; y: number; z: number };

const toIVector = (v: Vector3): IVector => ({ x: v.x, y: v.y, z: v.z });

export class VolumetricVertex {
  position: Vector3;
  halfEdge?: HalfEdge;
  private offspring?: VolumetricVertex;

  constructor(position: Vector3, halfEdge?: HalfEdge) {
    this.position = position;

    if (halfEdge) this.halfEdge = halfEdge;
  }

  public setHalfEdge = (he: HalfEdge) => this.halfEdge = he;

  public getHalfEdges = (): HalfEdge[] => {
    return this.halfEdge.getVertexEdges();
  }

  public getFaces = (): VolumetricFace[] =>
    this.getHalfEdges().map((he) => he.face);

  public getNormal = (): Vector3 => {
    const normal = new Vector3(0, 0, 0);
    this.getFaces().forEach((f) =>
      normal.addInPlace(f.getNormal())
    );

    return normal.normalize();
  };

  public setOffspring(value: number) {
    this.offspring = new VolumetricVertex(
      this.position.add(this.getNormal().scale(value))
    );
  }

  public getOffspring(value?: number): VolumetricVertex {
    if (!this.offspring) this.setOffspring(value);
    return this.offspring;
  }
}

export class HalfEdge {
  vertex: VolumetricVertex;
  face?: VolumetricFace;
  next: HalfEdge;
  halfEdgePair: HalfEdge | undefined;
  halfFacePair: HalfEdge | undefined;
  previous?: HalfEdge;
  private faceOffspring?: VolumetricFace;

  constructor(vertex: VolumetricVertex, next?: HalfEdge, halfEdgePair?: HalfEdge, halfFacePair?: HalfEdge) {
    this.setVertex(vertex);

    if (next) this.setNext(next);
    if (halfEdgePair) this.halfEdgePair = halfEdgePair;
    if (halfFacePair) this.halfFacePair = halfFacePair;
  }

  public getDirectionVector = (): Vector3 | undefined => {
    if (this.previous)
      return this.vertex.position.subtract(this.previous.vertex.position);
    console.warn(
      'this edge does not have a previous edge defined, can not calculate its direction vector'
    );
  };

  public setVertex = (vertex: VolumetricVertex) => {
    this.vertex = vertex;
    this.vertex.setHalfEdge(this);
  };

  public setPair = (other: HalfEdge) => {
    let previousOther: HalfEdge;
    if (this.halfEdgePair) previousOther = this.halfEdgePair;
    this.halfEdgePair = other;
    other.halfEdgePair = this;

    return previousOther;
  };

  public constructPair = () => {
    const halfEdgePair = new HalfEdge(this.getVertexPrevious());
    this.setPair(halfEdgePair);
    return halfEdgePair;
  };

  public setNext = (next: HalfEdge) => {
    this.next = next;
    next.previous = this;
  };

  public setFace = (face: VolumetricFace) => (this.face = face);

  public getVertexPrevious = (): VolumetricVertex => this.previous.vertex;

  public getChain = (): HalfEdge[] => {
    const hedges: HalfEdge[] = [this];

    for (let current = this.next; current && current !== this; current = current.next)
      hedges.push(current);

    return hedges;
  }

  public getVertexEdges = (): HalfEdge[] => {
    const hedges: Set<HalfEdge> = new Set();
    let current: HalfEdge = this;

    // around the vertex in one direction, ends at the border of the surface
    while (current && !hedges.has(current)) {
      hedges.add(current);
      current = current.next?.halfEdgePair;
    }

    // and in the other one, for whatever is on the other side of that border
    current = this.halfEdgePair?.previous;
    while (current && !hedges.has(current)) {
      hedges.add(current);
      current = current.halfEdgePair?.previous;
    }

    return Array.from(hedges);
  }

  public getA = () =>
    this.vertex.position.add(
      this.next.vertex.position.subtract(this.vertex.position).scale(0.25)
    );

  public getB = () =>
    this.vertex.position.add(
      this.next.vertex.position.subtract(this.vertex.position).scale(0.75)
    );

  /**
   * Method that returns a quad face extruded, using the offsprings of VolumetrixVertexes of the start and end point of the edge
   * should only be used when actually extruding all the edges of a face
   * returns VolumetricFace with 4 edges ordered like : [original pair, next, top, previous]
   */
  public getFaceOffspring = (): VolumetricFace => {
    if (!this.faceOffspring) {
      const pair = new HalfEdge(this.previous.vertex, undefined, this);
      const previous = new HalfEdge(this.vertex, pair);
      const top = new HalfEdge(this.vertex.getOffspring(), previous);
      const next = new HalfEdge(this.previous.vertex.getOffspring(), top);
      pair.setNext(next)

      this.faceOffspring = new VolumetricFace([pair, next, top, previous]);
    }

    return this.faceOffspring;
  };

  public static constructClosingFaceFromEdges = (
    hEdges: HalfEdge[],
    face?: VolumetricFace
  ) => {
    // assumes that the given edges form a ring

    const newFaceEdges = hEdges.map((e) => e.constructPair());

    // assigning the vertices to one another
    newFaceEdges.reverse();
    HalfEdge.linkChain(newFaceEdges);
    
    const newFace = face ?? new VolumetricFace([]);
    newFace.setEdges(newFaceEdges);

    return newFace;
  };

  public static linkChain = (hEdges: HalfEdge[]) =>
    hEdges.forEach((he, i) => he.setNext(hEdges[(i + 1) % hEdges.length]));
}

class VolumetricFace {
  edges: HalfEdge[];
  neighbour?: VolumetricFace;
  cell?: VolumetricCell;

  constructor(
    edges: HalfEdge[],
    neighbour?: VolumetricFace,
    cell?: VolumetricCell
  ) {
    this.setEdges(edges);

    this.neighbour = neighbour;
    this.cell = cell;
  }

  public setEdges = (edges: HalfEdge[]) => {
    this.edges = edges;
    edges.forEach((edge) => edge.setFace(this));
  };

  public getEdges = (): HalfEdge[] => {
    return this.edges;
  }

  public isClosed = (): boolean => this.edges.every((edge) => edge.halfEdgePair);

  public vertexPolygon = (): VolumetricVertex[] =>
    this.edges.map((edge) => edge.vertex);

  public getPolygon = (): IVector[] =>
    catmullPolygonN(
      this.edges.map((he) => [he.getA(), he.getB()]).flat(),
      3
    ).map(toIVector);

  public getNormal = (): Vector3 | undefined => {
    if (this.edges.length < 3) return;
    // if (!this.isClosed()) return;

    const edge0dir = this.edges[0].getDirectionVector();
    if (!edge0dir) return;
    for (let i = 0; i < this.edges.length; i++) {
      const edge1dir = this.edges[i].getDirectionVector();
      const normal = edge1dir.cross(edge0dir);
      if (normal.length() > 0.00001) return normal.normalizeToNew();
    }
  };

  public toTriangles = (): VolumetricVertex[] => {
    if (this.edges.length === 3) return this.vertexPolygon();
    if (this.edges.length === 4) {
      const [a, b, c, d] = this.vertexPolygon();
      return [a, b, c, a, c, d];
    } else return [];
  };

  public extrudeFace = (
    height: number = 10,
    splitOffCell: boolean = false,
    linkFace: boolean = true
  ): VolumetricFace[] => {
    if (this.neighbour) return;
    this.vertexPolygon().forEach((v) => v.getOffspring(height));

    const newFaces = this.getEdges().map((edge) => edge.getFaceOffspring());
    newFaces.forEach((f, i) =>
      f.edges[3].setPair(newFaces[(i + 1) % newFaces.length].edges[1])
    );

    if (splitOffCell) {
      const topFace = HalfEdge.constructClosingFaceFromEdges(newFaces.map((f) => f.edges[2]));
      const bottomFace = HalfEdge.constructClosingFaceFromEdges(newFaces.map((f) => f.edges[0]).reverse());

      if (linkFace) bottomFace.edges.forEach((he, i) => he.setPair(this.getEdges()[i]));

      newFaces.push(...[topFace, bottomFace]);
    } else {
      newFaces.push(
        HalfEdge.constructClosingFaceFromEdges(
          newFaces.map((f) => f.edges[2]),
          this
        )
      );
    }

    return newFaces;
  };
}

export class VolumetricCell {
  faces: VolumetricFace[];
  mesh?: VolumetricMesh;
  state: boolean;
  geometricID?: number[];

  constructor(
    faces: VolumetricFace[],
    mesh?: VolumetricMesh,
    geometricID?: number[],
    state = true
  ) {
    this.faces = faces;
    this.mesh = mesh;
    this.state = state;

    this.geometricID = geometricID;
  }

  public getPolygons = (): IVector[][] => {
    return this.faces.map((face) => face.getPolygon());
  };

  public static simplePlanarCell = (
    xCount = 4,
    yCount = 4,
    sideL = 1,
    z = 0
  ): VolumetricCell => {
    // base grid -> flat VolumetricCell
    const baseGridVertices: VolumetricVertex[][] = [];

    for (let i = 0; i < xCount + 1; i++) {
      const yArray: VolumetricVertex[] = [];
      const x = i * sideL;
      for (let j = 0; j < yCount + 1; j++) {
        const y = j * sideL;

        yArray.push(new VolumetricVertex(new Vector3(x, y, z)));
      }

      baseGridVertices.push(yArray);
    }

    const faceGrid: VolumetricFace[][] = [];
    const faces: VolumetricFace[] = [];

    // constructing the edges
    for (let i = 0; i < xCount; i++) {
      const yFaceRow: VolumetricFace[] = [];
      for (let j = 0; j < yCount; j++) {
        const v00 = baseGridVertices[i][j];
        const v01 = baseGridVertices[i][j + 1];
        const v11 = baseGridVertices[i + 1][j + 1];
        const v10 = baseGridVertices[i + 1][j];

        const edge3 = new HalfEdge(v10); // left 3
        const edge2 = new HalfEdge(v11); // top 2
        const edge1 = new HalfEdge(v01); // right 1
        const edge0 = new HalfEdge(v00); // bottom 0
        const edgeChain = [edge0, edge1, edge2, edge3];
        HalfEdge.linkChain(edgeChain);

        const volumetricFace = new VolumetricFace(edgeChain);
        faces.push(volumetricFace);

        yFaceRow.push(volumetricFace);
      }

      faceGrid.push(yFaceRow);
    }

    // connecting the edges
    // right to left
    for (let i = 1; i < xCount; i++) {
      for (let j = 0; j < yCount; j++) {
        const face0 = faceGrid[i - 1][j];
        const face1 = faceGrid[i][j];

        face0.edges[3].setPair(face1.edges[1]);
      }
    }

    // right to left
    for (let i = 0; i < xCount; i++) {
      for (let j = 1; j < yCount; j++) {
        const face0 = faceGrid[i][j - 1];
        const face1 = faceGrid[i][j];

        face0.edges[2].setPair(face1.edges[0]);
      }
    }

    return new VolumetricCell(faces);
  };

  public getAllVertices = (): VolumetricVertex[] => {
    const vertices: Set<VolumetricVertex> = new Set();

    this.faces.forEach((face) =>
      face.vertexPolygon().forEach((v) => vertices.add(v))
    );

    return Array.from(vertices);
  };

  private generateOffsprings = (h: number) =>
    this.getAllVertices().forEach((v) => v.getOffspring(h));

  public extrudeUpwards = (
    faceIndices?: number[],
    offspringHeight: number = 1,
    splitOffCell: boolean = false,
    linkFaces: boolean = true
  ): VolumetricCell[] => {
    this.generateOffsprings(offspringHeight);

    const newCells: VolumetricCell[] = [this];

    if (faceIndices && faceIndices.length > 0) {
      const descending = [...faceIndices].sort((a, b) => b - a);

      descending.forEach((i) => {
        const newFaces = this.faces[i].extrudeFace(
          offspringHeight,
          splitOffCell,
          linkFaces
        );
        if (splitOffCell) newCells.push(new VolumetricCell(newFaces));
        else this.faces.splice(i, 1, ...newFaces);
      });
    } else {
      if (splitOffCell)
        this.faces.forEach((f) =>
          newCells.push(
            new VolumetricCell(
              f.extrudeFace(offspringHeight, splitOffCell, linkFaces)
            )
          )
        );
      else
        this.faces = this.faces
          .map((f) => f.extrudeFace(offspringHeight, splitOffCell, linkFaces))
          .flat();
    }

    return newCells;
  };

  /** flat shaded: every triangle has its own vertices, with the normal of that triangle */
  public babylonMesh = (scene: Scene) => {
    const corners = this.faces.flatMap((face) => face.toTriangles()).map((v) => v.position);
    const normals: number[] = [];

    for (let i = 0; i < corners.length; i += 3) {
      const [a, b, c] = corners.slice(i, i + 3);
      const normal = b.subtract(a).cross(c.subtract(a)).normalize().asArray();
      normals.push(...normal, ...normal, ...normal);
    }

    const mesh = new Mesh('volMesh', scene);
    const vertexData = new VertexData();

    vertexData.positions = corners.flatMap((v) => v.asArray());
    vertexData.indices = corners.map((_, i) => i);
    vertexData.normals = normals;
    vertexData.applyToMesh(mesh);

    return mesh;
  };
}

export class VolumetricMesh {
  cells: VolumetricCell[];

  constructor(cells: VolumetricCell[]) {
    this.cells = cells;
  }

  public getPolygons = () => this.cells.map((c) => c.getPolygons()).flat();
}
