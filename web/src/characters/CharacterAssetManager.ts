import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';

export interface LoadedCharacterAsset {
  scene: THREE.Group;
  animations: THREE.AnimationClip[];
}

const loader = new GLTFLoader();
const cache = new Map<string, Promise<LoadedCharacterAsset | null>>();

/**
 * Loads and caches local GLB character assets from /assets/characters/.
 * Uses SkeletonUtils.clone when instantiating independent rigged skeletons.
 */
export function loadCharacterAsset(
  modelName: 'Michelle.glb' | 'Xbot.glb',
): Promise<LoadedCharacterAsset | null> {
  const url = `/assets/characters/${modelName}`;
  if (!cache.has(url)) {
    const promise = loader
      .loadAsync(url)
      .then((gltf: GLTF) => {
        gltf.scene.traverse((obj) => {
          if ((obj as THREE.Mesh).isMesh) {
            obj.castShadow = true;
            obj.receiveShadow = true;
          }
        });
        return {
          scene: gltf.scene,
          animations: gltf.animations ?? [],
        };
      })
      .catch(() => null);
    cache.set(url, promise);
  }
  return cache.get(url)!;
}

export function cloneRiggedCharacter(asset: LoadedCharacterAsset): THREE.Group {
  return SkeletonUtils.clone(asset.scene) as THREE.Group;
}
