import * as THREE from 'three';

/** Runs `step(t)` every frame with t going from 0 to 1 over `ms` milliseconds. */
export function tween(ms: number, step: (t: number) => void): Promise<void> {
  return new Promise((resolve) => {
    const startedAt = performance.now();
    const frame = (now: number): void => {
      const t = Math.min(1, (now - startedAt) / ms);
      step(t);
      if (t < 1) requestAnimationFrame(frame);
      else resolve();
    };
    requestAnimationFrame(frame);
  });
}

/** Frees the GPU memory of every mesh below `root` (geometry, materials and textures). */
export function disposeTree(root: THREE.Object3D): void {
  root.traverse((object) => {
    if (object instanceof THREE.Mesh) {
      object.geometry.dispose();
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      for (const material of materials) {
        if ('map' in material && material.map instanceof THREE.Texture) material.map.dispose();
        material.dispose();
      }
    }
  });
}

export const easeOut = (t: number): number => 1 - (1 - t) ** 3;
