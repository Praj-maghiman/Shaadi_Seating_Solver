import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { evaluateGuestAtTime, type SimGuestRecord } from '../simulation/simulationAdapter';
import type { VenueLayout } from '../simulation/venueLayout';
import { simClock } from '../stores/simulationStore';
import type { QualityPreset, ZoneLensMode } from '../types';
import {
  cloneRiggedCharacter,
  loadCharacterAsset,
  type LoadedCharacterAsset,
} from './CharacterAssetManager';
import { GuestCharacter } from './GuestCharacter';

interface RiggedGuestProps {
  record: SimGuestRecord;
  layout: VenueLayout;
  isSelected: boolean;
  zoneLens: ZoneLensMode;
  quality: QualityPreset;
  onSelect: (guestId: string) => void;
}

/**
 * Renders a real rigged GLB human character (Michelle.glb) using SkeletonUtils.clone
 * and THREE.AnimationMixer synchronized to the deterministic simulation clock.
 * Falls back to GuestCharacter while loading or for wheelchair/male/distant guests.
 */
export function RiggedGuest({
  record,
  layout,
  isSelected,
  zoneLens,
  quality,
  onSelect,
}: RiggedGuestProps) {
  const [asset, setAsset] = useState<LoadedCharacterAsset | null>(null);
  const rootRef = useRef<THREE.Group>(null);
  const mixerRef = useRef<THREE.AnimationMixer | null>(null);
  const idleActionRef = useRef<THREE.AnimationAction | null>(null);
  const walkActionRef = useRef<THREE.AnimationAction | null>(null);
  const lastAnimRef = useRef<'idle' | 'walk'>('idle');

  const isMovingFemale =
    record.appearance.gender === 'female' &&
    !record.guest.is_wheelchair &&
    (record.status === 'MOVE' || record.status === 'SEAT_NEW' || isSelected);

  useEffect(() => {
    if (!isMovingFemale) return;
    let mounted = true;
    void loadCharacterAsset('Michelle.glb').then((loaded) => {
      if (mounted && loaded) setAsset(loaded);
    });
    return () => {
      mounted = false;
    };
  }, [isMovingFemale]);

  const clonedScene = useMemo(() => {
    if (!asset) return null;
    const clone = cloneRiggedCharacter(asset);
    clone.scale.setScalar(0.95 * record.appearance.heightScale);
    clone.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.isMesh && mesh.material) {
        const mat = (mesh.material as THREE.MeshStandardMaterial).clone();
        // Tint clothing subtly with Indian wedding palette without altering skin
        if (mat.name.toLowerCase().includes('body') || mat.name.toLowerCase().includes('cloth')) {
          mat.color.lerp(new THREE.Color(record.appearance.primaryColor), 0.35);
        }
        mat.roughness = 0.72;
        mat.metalness = 0.05;
        mesh.material = mat;
      }
    });
    return clone;
  }, [asset, record.appearance.heightScale, record.appearance.primaryColor]);

  useEffect(() => {
    if (!clonedScene || !asset) return;
    const mixer = new THREE.AnimationMixer(clonedScene);
    mixerRef.current = mixer;

    const idleClip =
      asset.animations.find((c) => c.name.toLowerCase().includes('idle')) ??
      asset.animations[0];
    const walkClip =
      asset.animations.find((c) => c.name.toLowerCase().includes('walk')) ??
      asset.animations[1] ??
      idleClip;

    if (idleClip) {
      const act = mixer.clipAction(idleClip);
      act.play();
      idleActionRef.current = act;
    }
    if (walkClip) {
      const act = mixer.clipAction(walkClip);
      act.enabled = true;
      act.setEffectiveWeight(0);
      act.play();
      walkActionRef.current = act;
    }

    return () => {
      mixer.stopAllAction();
      mixerRef.current = null;
    };
  }, [asset, clonedScene]);

  useFrame((_, delta) => {
    if (!clonedScene || !rootRef.current) return;
    const pose = evaluateGuestAtTime(record, layout, simClock.timeSec);
    rootRef.current.visible = pose.visible;
    if (!pose.visible) return;

    rootRef.current.position.set(pose.x, 0, pose.z);
    rootRef.current.rotation.y = pose.yaw;

    const wantWalk = pose.animState === 'WALK';
    if (mixerRef.current) {
      if (wantWalk && lastAnimRef.current !== 'walk') {
        lastAnimRef.current = 'walk';
        idleActionRef.current?.crossFadeTo(walkActionRef.current!, 0.25, false);
        walkActionRef.current?.setEffectiveWeight(1);
      } else if (!wantWalk && lastAnimRef.current !== 'idle') {
        lastAnimRef.current = 'idle';
        walkActionRef.current?.crossFadeTo(idleActionRef.current!, 0.25, false);
        idleActionRef.current?.setEffectiveWeight(1);
      }
      mixerRef.current.update(Math.min(delta, 0.05) * (simClock.isPlaying ? simClock.speed : 1));
    }
  });

  // Fallback to articulated procedural guest if not a moving/selected female or while GLB loads
  if (!isMovingFemale || !clonedScene) {
    return (
      <GuestCharacter
        record={record}
        layout={layout}
        isSelected={isSelected}
        zoneLens={zoneLens}
        quality={quality}
        onSelect={onSelect}
      />
    );
  }

  return (
    <group
      ref={rootRef}
      onClick={(e) => {
        e.stopPropagation();
        onSelect(record.guest.guest_id);
      }}
    >
      {isSelected && (
        <mesh position={[0, 0.03, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.35, 0.45, 24]} />
          <meshBasicMaterial color="#C8A45C" transparent opacity={0.95} />
        </mesh>
      )}
      <primitive object={clonedScene} />
    </group>
  );
}
