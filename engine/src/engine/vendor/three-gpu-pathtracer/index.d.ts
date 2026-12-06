// The part of three-gpu-pathtracer's API the engine uses (stage.ts Tracer).
import type * as THREE from 'three';

export class PathTracingRenderer {
  samples: number;
  tiles: THREE.Vector2;
  stableNoise: boolean;
  alpha: boolean;
  readonly isCompiling: boolean;
  readonly target: THREE.WebGLRenderTarget;
  material: THREE.ShaderMaterial & { bounces: number; transmissiveBounces: number; filterGlossyFactor: number; seed: number; backgroundAlpha: number; bvh: { updateFrom(b: unknown): void }; attributesArray: { updateFrom(...a: unknown[]): void } };
  setSize(w: number, h: number): void;
  setCamera(c: THREE.Camera): void;
  reset(): void;
  update(): void;
  dispose(): void;
}

export class WebGLPathTracer {
  constructor(renderer: THREE.WebGLRenderer);
  renderToCanvas: boolean;
  synchronizeRenderSize: boolean;
  renderScale: number;
  bounces: number;
  transmissiveBounces: number;
  filterGlossyFactor: number;
  tiles: THREE.Vector2;
  readonly samples: number;
  readonly isCompiling: boolean;
  setScene(scene: THREE.Scene, camera: THREE.Camera): unknown;
  updateCamera(): void;
  updateMaterials(): void;
  updateLights(): void;
  updateEnvironment(): void;
  reset(): void;
  dispose(): void;
  _pathTracer: PathTracingRenderer;
  _generator: { generate(): { bvhChanged: boolean; bvh: unknown; geometry: THREE.BufferGeometry; needsMaterialIndexUpdate: boolean; materials: THREE.Material[] } };
}
