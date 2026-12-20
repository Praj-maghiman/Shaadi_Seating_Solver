import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import type * as THREE from 'three';

interface HeaterProps {
  position: [number, number, number];
  isFailed?: boolean;
}

export function Heater({ position, isFailed = false }: HeaterProps) {
  const glowRef = useRef<THREE.MeshStandardMaterial>(null);
  const lightRef = useRef<THREE.PointLight>(null);

  useFrame(({ clock }) => {
    if (isFailed) {
      if (glowRef.current) glowRef.current.emissiveIntensity = 0.05;
      if (lightRef.current) lightRef.current.intensity = 0;
      return;
    }
    const pulse = 1.45 + Math.sin(clock.elapsedTime * 3.2 + position[0]) * 0.3;
    if (glowRef.current) glowRef.current.emissiveIntensity = pulse;
    if (lightRef.current) lightRef.current.intensity = 3.2 + Math.sin(clock.elapsedTime * 3.2) * 0.4;
  });

  return (
    <group position={position}>
      {/* Heavy weighted base */}
      <mesh position={[0, 0.1, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.32, 0.38, 0.2, 16]} />
        <meshStandardMaterial color="#8C6D3F" roughness={0.32} metalness={0.82} />
      </mesh>
      {/* Lower body */}
      <mesh position={[0, 0.65, 0]} castShadow>
        <cylinderGeometry args={[0.18, 0.24, 0.95, 16]} />
        <meshStandardMaterial color="#A8844A" roughness={0.28} metalness={0.84} />
      </mesh>
      {/* Glowing amber glass heating core (dims off when heater fails) */}
      <mesh position={[0, 1.55, 0]}>
        <cylinderGeometry args={[0.13, 0.13, 0.9, 14]} />
        <meshStandardMaterial
          ref={glowRef}
          color={isFailed ? '#4B5563' : '#F59E0B'}
          emissive={isFailed ? '#1F2937' : '#FF8C00'}
          emissiveIntensity={isFailed ? 0.05 : 1.5}
          roughness={0.2}
        />
      </mesh>
      <pointLight
        ref={lightRef}
        position={[0, 1.6, 0]}
        color="#FF9E2C"
        intensity={isFailed ? 0 : 3.2}
        distance={6.5}
        decay={2}
      />
      {/* Protective cage bars */}
      {[0, 1, 2, 3].map((idx) => {
        const ang = (idx / 4) * Math.PI * 2;
        return (
          <mesh key={idx} position={[Math.cos(ang) * 0.17, 1.55, Math.sin(ang) * 0.17]}>
            <cylinderGeometry args={[0.015, 0.015, 0.95, 6]} />
            <meshStandardMaterial color="#5C4422" metalness={0.85} roughness={0.28} />
          </mesh>
        );
      })}
      {/* Top reflector hood */}
      <mesh position={[0, 2.12, 0]} castShadow>
        <coneGeometry args={[0.52, 0.24, 20]} />
        <meshStandardMaterial color="#C8A45C" roughness={0.22} metalness={0.85} />
      </mesh>
    </group>
  );
}
