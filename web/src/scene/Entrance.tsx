import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import type * as THREE from 'three';
import type { ZoneBounds } from '../simulation/venueLayout';

interface EntranceProps {
  entranceZ: number;
  draughtyBounds: ZoneBounds;
  showColdOverlay: boolean;
}

export function Entrance({ entranceZ, draughtyBounds, showColdOverlay }: EntranceProps) {
  const particlesRef = useRef<THREE.Group>(null);

  const particles = useMemo(() => {
    return Array.from({ length: 14 }, (_, i) => ({
      offsetX: -1.8 + (i % 5) * 0.9,
      offsetY: 0.35 + ((i * 0.31) % 1.4),
      speed: 0.9 + (i % 3) * 0.35,
      phase: i * 0.45,
    }));
  }, []);

  useFrame(({ clock }) => {
    if (!particlesRef.current) return;
    const t = clock.elapsedTime;
    particlesRef.current.children.forEach((child, idx) => {
      const p = particles[idx];
      if (!p) return;
      const cycle = ((t * p.speed + p.phase) % 4.5) / 4.5;
      child.position.z = entranceZ - 0.5 - cycle * 5.2;
      child.position.x = p.offsetX - cycle * 2.2 + Math.sin(t * 1.8 + p.phase) * 0.25;
      child.position.y = p.offsetY + Math.sin(t * 2.2 + p.phase) * 0.1;
    });
  });

  const zoneW = draughtyBounds.maxX - draughtyBounds.minX;
  const zoneD = draughtyBounds.maxZ - draughtyBounds.minZ;

  return (
    <group>
      {/* Cool Blue Draughty Carpet */}
      <mesh
        position={[draughtyBounds.centerX, 0.015, draughtyBounds.centerZ]}
        rotation={[-Math.PI / 2, 0, 0]}
        receiveShadow
      >
        <planeGeometry args={[zoneW, zoneD]} />
        <meshStandardMaterial
          color={showColdOverlay ? '#60A5FA' : '#31527A'}
          roughness={0.85}
          transparent
          opacity={showColdOverlay ? 0.65 : 0.88}
        />
      </mesh>

      {/* Carved Wooden Double Entrance Doors (slightly ajar) */}
      <group position={[0, 0, entranceZ]}>
        {/* Left Door */}
        <group position={[-1.7, 0, 0]} rotation={[0, -0.45, 0]}>
          <mesh position={[0.75, 1.75, 0]} castShadow>
            <boxGeometry args={[1.5, 3.5, 0.14]} />
            <meshStandardMaterial color="#6D371A" roughness={0.6} />
          </mesh>
          <mesh position={[0.75, 1.75, 0.08]}>
            <boxGeometry args={[1.15, 2.9, 0.04]} />
            <meshStandardMaterial color="#C8A45C" roughness={0.35} metalness={0.7} />
          </mesh>
        </group>

        {/* Right Door */}
        <group position={[1.7, 0, 0]} rotation={[0, 0.45, 0]}>
          <mesh position={[-0.75, 1.75, 0]} castShadow>
            <boxGeometry args={[1.5, 3.5, 0.14]} />
            <meshStandardMaterial color="#6D371A" roughness={0.6} />
          </mesh>
          <mesh position={[-0.75, 1.75, 0.08]}>
            <boxGeometry args={[1.15, 2.9, 0.04]} />
            <meshStandardMaterial color="#C8A45C" roughness={0.35} metalness={0.7} />
          </mesh>
        </group>

        {/* Entrance Pillars & Marigold Arch */}
        {[-2.1, 2.1].map((px, i) => (
          <group key={i} position={[px, 0, 0.25]}>
            <mesh position={[0, 1.9, 0]} castShadow>
              <boxGeometry args={[0.55, 3.8, 0.55]} />
              <meshStandardMaterial color="#EFE0CB" roughness={0.5} />
            </mesh>
            {/* Floral Urn at base */}
            <mesh position={[0, 0.35, 0.6]} castShadow>
              <cylinderGeometry args={[0.24, 0.16, 0.7, 10]} />
              <meshStandardMaterial color="#C8A45C" roughness={0.3} metalness={0.75} />
            </mesh>
            <mesh position={[0, 0.75, 0.6]} castShadow>
              <sphereGeometry args={[0.32, 10, 10]} />
              <meshStandardMaterial color="#9B1136" roughness={0.7} />
            </mesh>
          </group>
        ))}

        {/* Top Marigold Garland Beam */}
        <mesh position={[0, 3.9, 0.25]} castShadow>
          <boxGeometry args={[4.8, 0.45, 0.45]} />
          <meshStandardMaterial color="#F59E0B" roughness={0.65} />
        </mesh>
      </group>

      {/* Animated Cold-Air Draft Particles */}
      <group ref={particlesRef}>
        {particles.map((_, idx) => (
          <mesh key={idx}>
            <sphereGeometry args={[0.075, 8, 8]} />
            <meshStandardMaterial
              color="#93C5FD"
              emissive="#60A5FA"
              emissiveIntensity={0.9}
              transparent
              opacity={0.75}
            />
          </mesh>
        ))}
      </group>

      {/* Subtle directional cold airflow floor chevrons */}
      {[-1.4, -2.8].map((ax, i) => (
        <mesh
          key={i}
          position={[ax, 0.03, entranceZ - 1.6 - i * 1.1]}
          rotation={[-Math.PI / 2, 0, 0.5]}
        >
          <coneGeometry args={[0.28, 0.65, 3]} />
          <meshStandardMaterial color="#60A5FA" transparent opacity={0.7} />
        </mesh>
      ))}
    </group>
  );
}
