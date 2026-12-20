import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import type * as THREE from 'three';
import { getPathLength, samplePathAtProgress, type Waypoint } from '../simulation/pathfinding';
import type { VenueLayout } from '../simulation/venueLayout';

interface WaiterProps {
  id: string;
  layout: VenueLayout;
  phaseOffset: number;
}

/**
 * Layer B Wedding Staff Waiter carrying a silver serving tray along the main aisles.
 * Completely independent of backend guest counts and seating assignments.
 */
export function Waiter({ layout, phaseOffset }: WaiterProps) {
  const rootRef = useRef<THREE.Group>(null);
  const leftLegRef = useRef<THREE.Group>(null);
  const rightLegRef = useRef<THREE.Group>(null);

  const waypoints: Waypoint[] = [
    { x: -layout.hallWidth * 0.36, z: layout.crossAisleZ },
    { x: -1.1, z: layout.crossAisleZ },
    { x: 1.1, z: layout.crossAisleZ },
    { x: layout.hallWidth * 0.36, z: layout.crossAisleZ },
    { x: 1.1, z: layout.crossAisleZ },
    { x: -1.1, z: layout.crossAisleZ },
    { x: -layout.hallWidth * 0.36, z: layout.crossAisleZ },
  ];
  const totalLen = getPathLength(waypoints);

  useFrame(({ clock }) => {
    const t = clock.elapsedTime + phaseOffset;
    const cycleDur = Math.max(16, totalLen / 0.95);
    const prog = (t % cycleDur) / cycleDur;
    const sample = samplePathAtProgress(waypoints, prog);

    if (rootRef.current) {
      rootRef.current.position.set(sample.x, 0, sample.z);
      rootRef.current.rotation.y = sample.yaw;
    }

    const stride = Math.sin(t * 5.2) * 0.45;
    if (leftLegRef.current && rightLegRef.current) {
      leftLegRef.current.rotation.x = stride;
      rightLegRef.current.rotation.x = -stride;
    }
  });

  return (
    <group ref={rootRef}>
      {/* Trousers */}
      <group ref={leftLegRef} position={[-0.075, 0.72, 0]}>
        <mesh position={[0, -0.34, 0]} castShadow>
          <cylinderGeometry args={[0.05, 0.038, 0.68, 8]} />
          <meshStandardMaterial color="#1F2937" roughness={0.7} />
        </mesh>
      </group>
      <group ref={rightLegRef} position={[0.075, 0.72, 0]}>
        <mesh position={[0, -0.34, 0]} castShadow>
          <cylinderGeometry args={[0.05, 0.038, 0.68, 8]} />
          <meshStandardMaterial color="#1F2937" roughness={0.7} />
        </mesh>
      </group>

      {/* Bandhgala Staff Jacket (Ivory & Maroon Collar) */}
      <mesh position={[0, 0.98, 0]} castShadow>
        <cylinderGeometry args={[0.145, 0.125, 0.46, 10]} />
        <meshStandardMaterial color="#FFF8EE" roughness={0.55} />
      </mesh>
      <mesh position={[0, 1.21, 0]}>
        <cylinderGeometry args={[0.065, 0.075, 0.06, 10]} />
        <meshStandardMaterial color="#780C28" roughness={0.6} />
      </mesh>

      {/* Head */}
      <group position={[0, 1.32, 0]}>
        <mesh position={[0, 0.05, 0]} castShadow>
          <sphereGeometry args={[0.105, 10, 10]} />
          <meshStandardMaterial color="#C68863" roughness={0.6} />
        </mesh>
        <mesh position={[0, 0.075, -0.01]}>
          <sphereGeometry args={[0.112, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.58]} />
          <meshStandardMaterial color="#1C1412" roughness={0.75} />
        </mesh>
      </group>

      {/* Raised Right Arm + Silver Serving Tray with Glasses */}
      <group position={[0.16, 1.12, 0.14]}>
        <mesh position={[0, -0.08, -0.04]} rotation={[0.9, 0, 0]}>
          <cylinderGeometry args={[0.032, 0.028, 0.28, 8]} />
          <meshStandardMaterial color="#FFF8EE" roughness={0.55} />
        </mesh>
        {/* Silver Tray */}
        <mesh position={[0, 0.06, 0.12]} castShadow>
          <cylinderGeometry args={[0.22, 0.2, 0.02, 16]} />
          <meshStandardMaterial color="#E5E7EB" metalness={0.85} roughness={0.2} />
        </mesh>
        {/* Glasses on Tray */}
        {[
          [-0.07, 0.12, 0.08],
          [0.07, 0.12, 0.16],
          [0.0, 0.12, 0.04],
        ].map(([gx, gy, gz], i) => (
          <mesh key={i} position={[gx, gy, gz]}>
            <cylinderGeometry args={[0.025, 0.02, 0.09, 8]} />
            <meshStandardMaterial color="#BAE6FD" transparent opacity={0.8} roughness={0.1} />
          </mesh>
        ))}
      </group>
    </group>
  );
}
