// The part of Spark's API the engine uses (splat.ts Splat).
import * as THREE from 'three';

export class PackedSplats {
  pushSplat(center: THREE.Vector3, scales: THREE.Vector3, quaternion: THREE.Quaternion, opacity: number, color: THREE.Color): void;
}

export class SplatMesh extends THREE.Object3D {
  constructor(o?: { url?: string; fileBytes?: Uint8Array | ArrayBuffer; fileName?: string; maxSplats?: number; constructSplats?: (s: PackedSplats) => Promise<void> | void });
  readonly initialized: Promise<SplatMesh>;
  readonly isInitialized: boolean;
  opacity: number;
  getBoundingBox(centersOnly?: boolean): THREE.Box3;
  dispose(): void;
}

export class SparkRenderer extends THREE.Mesh {
  constructor(o: { renderer: THREE.WebGLRenderer; autoUpdate?: boolean; preUpdate?: boolean; maxStdDev?: number; premultipliedAlpha?: boolean });
  autoUpdate: boolean;
  update(o: { scene: THREE.Scene; camera: THREE.Camera }): Promise<void>;
  dispose(): void;
}
