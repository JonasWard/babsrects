import { Effect } from '@babylonjs/core/Materials/effect.pure';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial.pure';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.pure';
import { Color3 } from '@babylonjs/core/Maths/math.color.pure';
import { Scene } from '@babylonjs/core/scene.pure';
import shaders from './shaders/shaders';

export type MaterialId = 'plain' | keyof typeof shaders;

export const MATERIALS: { id: MaterialId; label: string; animated: boolean }[] = [
  { id: 'plain', label: 'Plain', animated: false },
  { id: 'a', label: 'Normals', animated: false },
  { id: 'b', label: 'Schwarz D waves', animated: true },
  { id: 'c', label: 'Perlin noise', animated: true },
  { id: 'd', label: 'Gyroid ripples', animated: true },
];

const SHADER_NAME = 'babsrects-';

const createShaderMaterial = (scene: Scene, id: keyof typeof shaders) => {
  const name = SHADER_NAME + id;
  Effect.ShadersStore[name + 'VertexShader'] = shaders[id].vertex;
  Effect.ShadersStore[name + 'FragmentShader'] = shaders[id].fragment;

  const material = new ShaderMaterial(
    name,
    scene,
    { vertex: name, fragment: name },
    {
      attributes: ['position', 'normal', 'directionA', 'patternUV'],
      uniforms: ['worldViewProjection', 'time'],
    }
  );
  material.setFloat('time', 0);
  return material;
};

export const createMaterial = (scene: Scene, id: MaterialId, color: string) => {
  const material = id === 'plain' ? new StandardMaterial('plain', scene) : createShaderMaterial(scene, id);
  if (material instanceof StandardMaterial) {
    material.diffuseColor = Color3.FromHexString(color);
    material.specularColor = new Color3(0.08, 0.08, 0.08);
  }
  // surfaces are visible from below too
  material.backFaceCulling = false;
  return material;
};
