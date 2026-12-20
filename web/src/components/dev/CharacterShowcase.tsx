import { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { OrbitControls, Text } from '@react-three/drei';
import * as THREE from 'three';
import { BrideAndGroom } from '../../characters/BrideAndGroom';
import {
  cloneRiggedCharacter,
  loadCharacterAsset,
  type LoadedCharacterAsset,
} from '../../characters/CharacterAssetManager';

function RiggedMichellePreview({ position }: { position: [number, number, number] }) {
  const [asset, setAsset] = useState<LoadedCharacterAsset | null>(null);
  const mixerRef = useRef<THREE.AnimationMixer | null>(null);

  useEffect(() => {
    void loadCharacterAsset('Michelle.glb').then((a) => {
      if (a) setAsset(a);
    });
  }, []);

  const cloned = useMemo(() => (asset ? cloneRiggedCharacter(asset) : null), [asset]);

  useEffect(() => {
    if (!cloned || !asset) return;
    const mixer = new THREE.AnimationMixer(cloned);
    const clip = asset.animations.find((c) => c.name.toLowerCase().includes('walk')) ?? asset.animations[0];
    if (clip) mixer.clipAction(clip).play();
    mixerRef.current = mixer;
    return () => {
      mixer.stopAllAction();
    };
  }, [asset, cloned]);

  useFrame((_, d) => mixerRef.current?.update(Math.min(d, 0.05)));

  if (!cloned) return null;
  return <primitive object={cloned} position={position} />;
}

/**
 * Development-only Character Showcase Route (?showcase=1)
 * Displays: Rigged Michelle.glb, Procedural Guest, Bride, and Groom side by side.
 */
export function CharacterShowcase({ onBack }: { onBack: () => void }) {
  const poseRef = useRef(1);

  return (
    <div className="h-screen w-screen flex flex-col bg-[#FFF9F2]">
      <div className="h-12 px-4 border-b border-[#C8A45C]/50 flex items-center justify-between">
        <h1 className="font-serif-display text-2xl font-bold text-[#780C28]">
          Character Asset Showcase (Dev Route)
        </h1>
        <button
          type="button"
          onClick={onBack}
          className="px-3 py-1 rounded-lg bg-[#780C28] text-[#FFF9F2] text-xs font-semibold cursor-pointer"
        >
          Back to Venue
        </button>
      </div>
      <div className="flex-1">
        <Canvas camera={{ position: [0, 1.8, 5.4], fov: 42 }}>
          <color attach="background" args={['#F6EBDD']} />
          <hemisphereLight args={['#FFF8EC', '#D6BFA3', 1.2]} />
          <directionalLight position={[4, 8, 5]} intensity={1.3} color="#FFF3DF" />

          {/* Studio Floor */}
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]}>
            <planeGeometry args={[14, 8]} />
            <meshStandardMaterial color="#EFE3D3" roughness={0.6} metalness={0.0} />
          </mesh>

          {/* 1. Real Rigged GLB Human (Michelle.glb) */}
          <RiggedMichellePreview position={[-2.2, 0, 0]} />
          <Text position={[-2.2, 2.05, 0]} fontSize={0.16} color="#780C28">
            Rigged Michelle.glb
          </Text>

          {/* 2. Bride & Groom Hero Models */}
          <BrideAndGroom position={[0.4, 0, 0]} photoPoseWeightRef={poseRef} />
          <Text position={[0.0, 2.05, 0]} fontSize={0.16} color="#780C28">
            Groom (Sherwani)
          </Text>
          <Text position={[0.85, 2.05, 0]} fontSize={0.16} color="#780C28">
            Bride (Lehenga)
          </Text>

          <OrbitControls target={[-0.6, 1.0, 0]} />
        </Canvas>
      </div>
    </div>
  );
}
