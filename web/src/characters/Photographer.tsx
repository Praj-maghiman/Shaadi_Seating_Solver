import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import type * as THREE from 'three';

interface PhotographerProps {
  stageFrontZ: number;
  photoPoseWeightRef: React.MutableRefObject<number>;
  enableFlash?: boolean;
  onShutter?: () => void;
}

/**
 * Layer B Wedding Photographer operating continuously in front of the stage.
 * Moves between 3 stage-front positions, gestures, raises DSLR to eye level, and flashes.
 */
export function Photographer({
  stageFrontZ,
  photoPoseWeightRef,
  enableFlash = true,
  onShutter,
}: PhotographerProps) {
  const rootRef = useRef<THREE.Group>(null);
  const armsRef = useRef<THREE.Group>(null);
  const flashLightRef = useRef<THREE.PointLight>(null);
  const lastShotCycleRef = useRef(-1);

  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    const cycleLen = 9.0;
    const cycleIdx = Math.floor(t / cycleLen);
    const localT = t % cycleLen; // 0..9s

    // Smoothly move between X = -1.6, 0, +1.5
    const targets = [-1.5, 0.2, 1.4];
    const fromX = targets[cycleIdx % targets.length];
    const toX = targets[(cycleIdx + 1) % targets.length];
    const moveT = localT < 2.0 ? localT / 2.0 : 1.0;
    const smoothMove = moveT * moveT * (3 - 2 * moveT);
    const curX = fromX + (toX - fromX) * smoothMove;
    const curZ = stageFrontZ + 1.9 + Math.sin(cycleIdx * 1.7) * 0.25;

    if (rootRef.current) {
      rootRef.current.position.set(curX, 0, curZ);
      // Face toward stage center (0, stageFrontZ - 1.5)
      rootRef.current.rotation.y = Math.atan2(-curX, stageFrontZ - 1.5 - curZ);
    }

    // 2.0..4.5s: Couple poses & Photographer raises camera
    const isPosing = localT >= 2.2 && localT <= 5.8;
    photoPoseWeightRef.current += ((isPosing ? 1 : 0) - photoPoseWeightRef.current) * 0.08;

    const raiseTarget = localT >= 3.0 && localT <= 5.2 ? 1 : 0;
    if (armsRef.current) {
      // -1.15 rad lifts camera to eye level; -0.35 lowers it
      const targetRot = -0.35 - raiseTarget * 0.95;
      armsRef.current.rotation.x += (targetRot - armsRef.current.rotation.x) * 0.12;
    }

    // Subtle localized flash at localT ~ 4.2s
    const flashWindow = localT >= 4.15 && localT <= 4.32;
    if (flashWindow && lastShotCycleRef.current !== cycleIdx) {
      lastShotCycleRef.current = cycleIdx;
      onShutter?.();
    }
    if (flashLightRef.current) {
      flashLightRef.current.intensity = enableFlash && flashWindow ? 18 : 0;
    }
  });

  return (
    <group ref={rootRef} position={[0, 0, stageFrontZ + 1.9]}>
      {/* Trousers & Shoes */}
      {[-0.08, 0.08].map((lx, i) => (
        <group key={i} position={[lx, 0.42, 0]}>
          <mesh position={[0, -0.2, 0]} castShadow>
            <cylinderGeometry args={[0.055, 0.042, 0.82, 8]} />
            <meshStandardMaterial color="#1F2937" roughness={0.7} />
          </mesh>
          <mesh position={[0, -0.4, 0.04]}>
            <boxGeometry args={[0.08, 0.045, 0.15]} />
            <meshStandardMaterial color="#111827" roughness={0.5} />
          </mesh>
        </group>
      ))}

      {/* Charcoal Waistcoat & White Shirt */}
      <mesh position={[0, 1.04, 0]} castShadow>
        <cylinderGeometry args={[0.15, 0.13, 0.46, 10]} />
        <meshStandardMaterial color="#2D3142" roughness={0.65} />
      </mesh>
      {/* Camera Strap across torso */}
      <mesh position={[0.04, 1.05, 0.02]} rotation={[0, 0, 0.4]}>
        <boxGeometry args={[0.035, 0.48, 0.27]} />
        <meshStandardMaterial color="#111827" roughness={0.8} />
      </mesh>

      {/* Head */}
      <group position={[0, 1.38, 0]}>
        <mesh position={[0, 0.05, 0]} castShadow>
          <sphereGeometry args={[0.11, 12, 10]} />
          <meshStandardMaterial color="#B47451" roughness={0.58} />
        </mesh>
        <mesh position={[0, 0.075, -0.01]}>
          <sphereGeometry args={[0.116, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.58]} />
          <meshStandardMaterial color="#1C1412" roughness={0.75} />
        </mesh>
      </group>

      {/* Arms + Hand-Attached DSLR Camera + Flash */}
      <group ref={armsRef} position={[0, 1.24, 0.06]} rotation={[-0.35, 0, 0]}>
        {[-0.17, 0.17].map((ax, i) => (
          <mesh key={i} position={[ax, -0.16, 0.12]} rotation={[0.8, 0, ax < 0 ? -0.25 : 0.25]}>
            <cylinderGeometry args={[0.036, 0.028, 0.36, 8]} />
            <meshStandardMaterial color="#F3F4F6" roughness={0.6} />
          </mesh>
        ))}

        {/* DSLR Body */}
        <group position={[0, -0.24, 0.28]}>
          <mesh castShadow>
            <boxGeometry args={[0.18, 0.12, 0.09]} />
            <meshStandardMaterial color="#18181B" roughness={0.4} metalness={0.4} />
          </mesh>
          {/* Telephoto Lens */}
          <mesh position={[0, 0, 0.09]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.042, 0.046, 0.12, 12]} />
            <meshStandardMaterial color="#27272A" roughness={0.3} metalness={0.6} />
          </mesh>
          {/* Hot-shoe Flash Unit */}
          <mesh position={[0, 0.09, 0]}>
            <boxGeometry args={[0.06, 0.06, 0.05]} />
            <meshStandardMaterial color="#E4E4E7" emissive="#FFFFFF" emissiveIntensity={0.2} />
          </mesh>
          <pointLight ref={flashLightRef} position={[0, 0.12, 0.2]} color="#FFFDF5" intensity={0} distance={10} />
        </group>
      </group>
    </group>
  );
}
