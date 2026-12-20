import {
  cloneRiggedCharacter,
  loadCharacterAsset,
  type LoadedCharacterAsset,
} from '../CharacterAssetManager';

export type AssetLoadState = 'idle' | 'loading' | 'ready' | 'failed';

export const characterAssetTelemetry = {
  state: 'idle' as AssetLoadState,
  loadDurationMs: 0,
  activeSkeletonCount: 0,
};

let pendingPromise: Promise<LoadedCharacterAsset | null> | null = null;

/**
 * Loads local GLB character assets with timing telemetry and graceful fallback.
 * Never throws; returns null on failure so V5 GuestCharacter fallback remains active.
 */
export function loadEnhancedHumanAsset(): Promise<LoadedCharacterAsset | null> {
  if (pendingPromise) return pendingPromise;

  const t0 = performance.now();
  characterAssetTelemetry.state = 'loading';

  pendingPromise = loadCharacterAsset('Michelle.glb').then((asset) => {
    characterAssetTelemetry.loadDurationMs = Math.round(performance.now() - t0);
    characterAssetTelemetry.state = asset ? 'ready' : 'failed';
    return asset;
  });

  return pendingPromise;
}

export { cloneRiggedCharacter };
