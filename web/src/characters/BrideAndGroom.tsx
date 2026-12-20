import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import type * as THREE from 'three';
import { getWeddingTextures } from '../utils/proceduralTextures';

interface BrideAndGroomProps {
  position: [number, number, number];
  photoPoseWeightRef: React.MutableRefObject<number>;
}

/**
 * Layer B Hero Couple on the Wedding Stage.
 * Completely independent of backend guest count and conservation.
 */
export function BrideAndGroom({ position, photoPoseWeightRef }: BrideAndGroomProps) {
  const textures = useMemo(() => getWeddingTextures(), []);
  const brideHeadRef = useRef<THREE.Group>(null);
  const groomHeadRef = useRef<THREE.Group>(null);
  const brideArmRef = useRef<THREE.Group>(null);
  const groomArmRef = useRef<THREE.Group>(null);

  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    const pose = photoPoseWeightRef.current; // 1 = posing for camera, 0 = relaxed looking at each other

    if (brideHeadRef.current) {
      // Look toward groom (-0.35 rad) when relaxed, or straight at camera (0) when posing
      brideHeadRef.current.rotation.y = -0.35 * (1 - pose) + Math.sin(t * 0.8) * 0.05;
      brideHeadRef.current.rotation.x = Math.sin(t * 1.1) * 0.03;
    }
    if (groomHeadRef.current) {
      groomHeadRef.current.rotation.y = 0.35 * (1 - pose) + Math.cos(t * 0.7) * 0.05;
      groomHeadRef.current.rotation.x = Math.sin(t * 1.0) * 0.03;
    }
    if (brideArmRef.current) {
      brideArmRef.current.rotation.z = 0.15 + pose * 0.12 + Math.sin(t * 1.3) * 0.04;
    }
    if (groomArmRef.current) {
      groomArmRef.current.rotation.z = -0.15 - pose * 0.1 + Math.cos(t * 1.2) * 0.04;
    }
  });

  return (
    <group position={position}>
      {/* GROOM (Left, Ivory & Gold Embroidered Sherwani + Maroon Safa Turban) */}
      <group position={[-0.42, 0, 0.1]}>
        {/* Legs / Churidar */}
        {[-0.08, 0.08].map((lx, i) => (
          <group key={i} position={[lx, 0.42, 0]}>
            <mesh position={[0, -0.2, 0]} castShadow>
              <cylinderGeometry args={[0.055, 0.042, 0.82, 10]} />
              <meshStandardMaterial color="#FBF4E9" roughness={0.6} />
            </mesh>
            <mesh position={[0, -0.4, 0.04]} castShadow>
              <boxGeometry args={[0.085, 0.05, 0.17]} />
              <meshStandardMaterial color="#C8A45C" roughness={0.35} metalness={0.5} />
            </mesh>
          </group>
        ))}

        {/* Sherwani Coat & Skirt */}
        <mesh position={[0, 1.05, 0]} castShadow>
          <cylinderGeometry args={[0.16, 0.14, 0.48, 12]} />
          <meshStandardMaterial map={textures.damaskMap} color="#FFF5E4" roughness={0.5} />
        </mesh>
        <mesh position={[0, 0.72, 0]} castShadow>
          <cylinderGeometry args={[0.145, 0.19, 0.36, 12]} />
          <meshStandardMaterial map={textures.damaskMap} color="#FFF5E4" roughness={0.5} />
        </mesh>
        {/* Gold Stole & Varamala Garland */}
        <mesh position={[0.08, 1.05, 0.02]} rotation={[0, 0, 0.25]}>
          <boxGeometry args={[0.08, 0.5, 0.28]} />
          <meshStandardMaterial map={textures.goldBrocadeMap} color="#C8A45C" roughness={0.35} metalness={0.35} />
        </mesh>
        <mesh position={[0, 1.16, 0.12]} rotation={[0.4, 0, 0]}>
          <torusGeometry args={[0.13, 0.032, 8, 16]} />
          <meshStandardMaterial color="#F59E0B" roughness={0.65} />
        </mesh>

        {/* Groom Head + Safa Turban */}
        <group ref={groomHeadRef} position={[0, 1.4, 0]}>
          <mesh position={[0, 0.05, 0]} castShadow>
            <sphereGeometry args={[0.115, 14, 12]} />
            <meshStandardMaterial color="#C68863" roughness={0.55} />
          </mesh>
          {/* Eyes & Smile */}
          {[-0.038, 0.038].map((ex, i) => (
            <mesh key={i} position={[ex, 0.06, 0.105]}>
              <sphereGeometry args={[0.013, 6, 6]} />
              <meshStandardMaterial color="#1C1412" />
            </mesh>
          ))}
          {/* Royal Maroon & Gold Turban */}
          <mesh position={[0, 0.12, 0]} rotation={[Math.PI / 2 - 0.12, 0, 0]} castShadow>
            <torusGeometry args={[0.118, 0.052, 10, 18]} />
            <meshStandardMaterial color="#780C28" roughness={0.55} />
          </mesh>
          <mesh position={[0, 0.18, 0]}>
            <sphereGeometry args={[0.105, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.5]} />
            <meshStandardMaterial color="#780C28" roughness={0.55} />
          </mesh>
          {/* Gold Kalgi */}
          <mesh position={[0.04, 0.22, 0.09]} rotation={[-0.2, 0, -0.2]}>
            <coneGeometry args={[0.025, 0.1, 6]} />
            <meshStandardMaterial color="#C8A45C" metalness={0.85} roughness={0.2} />
          </mesh>
        </group>

        {/* Arms */}
        <group ref={groomArmRef} position={[-0.19, 1.24, 0]}>
          <mesh position={[0, -0.2, 0]} castShadow>
            <cylinderGeometry args={[0.04, 0.032, 0.44, 8]} />
            <meshStandardMaterial color="#FFF5E4" roughness={0.5} />
          </mesh>
        </group>
        <group position={[0.19, 1.24, 0]}>
          <mesh position={[0, -0.2, 0]} castShadow>
            <cylinderGeometry args={[0.04, 0.032, 0.44, 8]} />
            <meshStandardMaterial color="#FFF5E4" roughness={0.5} />
          </mesh>
        </group>
      </group>

      {/* BRIDE (Right, Royal Crimson & Gold Embroidered Lehenga + Bridal Dupatta) */}
      <group position={[0.42, 0, 0.1]}>
        {/* Flared Bridal Lehenga Skirt */}
        <mesh position={[0, 0.42, 0]} castShadow>
          <cylinderGeometry args={[0.15, 0.38, 0.84, 18]} />
          <meshStandardMaterial map={textures.carpetMap} color="#8C0D2F" roughness={0.55} />
        </mesh>
        {/* Gold Lehenga Hem Border */}
        <mesh position={[0, 0.05, 0]}>
          <cylinderGeometry args={[0.37, 0.39, 0.08, 18]} />
          <meshStandardMaterial map={textures.goldBrocadeMap} color="#C8A45C" metalness={0.45} roughness={0.35} />
        </mesh>
        {/* Fitted Choli */}
        <mesh position={[0, 1.0, 0]} castShadow>
          <cylinderGeometry args={[0.13, 0.11, 0.36, 12]} />
          <meshStandardMaterial color="#8C0D2F" roughness={0.55} />
        </mesh>
        {/* Gold Necklace & Bridal Dupatta */}
        <mesh position={[0, 1.15, 0.08]} rotation={[0.5, 0, 0]}>
          <torusGeometry args={[0.09, 0.016, 6, 14]} />
          <meshStandardMaterial color="#EAB308" metalness={0.85} roughness={0.2} />
        </mesh>
        <mesh position={[-0.08, 1.0, -0.02]} rotation={[0, 0, -0.22]}>
          <boxGeometry args={[0.09, 0.56, 0.24]} />
          <meshStandardMaterial color="#B91C3B" transparent opacity={0.88} roughness={0.45} />
        </mesh>
        {/* Varamala Garland */}
        <mesh position={[0, 1.11, 0.1]} rotation={[0.45, 0, 0]}>
          <torusGeometry args={[0.12, 0.028, 8, 16]} />
          <meshStandardMaterial color="#F59E0B" roughness={0.65} />
        </mesh>

        {/* Bride Head + Hair Gajra + Maang Tikka */}
        <group ref={brideHeadRef} position={[0, 1.31, 0]}>
          <mesh position={[0, 0.05, 0]} castShadow>
            <sphereGeometry args={[0.11, 14, 12]} />
            <meshStandardMaterial color="#D8A07A" roughness={0.55} />
          </mesh>
          {[-0.036, 0.036].map((ex, i) => (
            <mesh key={i} position={[ex, 0.06, 0.098]}>
              <sphereGeometry args={[0.013, 6, 6]} />
              <meshStandardMaterial color="#1C1412" />
            </mesh>
          ))}
          {/* Hair & Bridal Veil */}
          <mesh position={[0, 0.07, -0.01]}>
            <sphereGeometry args={[0.116, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.6]} />
            <meshStandardMaterial color="#1B1311" roughness={0.75} />
          </mesh>
          <mesh position={[0, 0.05, -0.12]}>
            <sphereGeometry args={[0.06, 8, 8]} />
            <meshStandardMaterial color="#FFF9F2" roughness={0.65} />
          </mesh>
          <mesh position={[0, 0.11, 0.095]}>
            <sphereGeometry args={[0.018, 6, 6]} />
            <meshStandardMaterial color="#FACC15" metalness={0.85} roughness={0.2} />
          </mesh>
        </group>

        {/* Arms */}
        <group ref={brideArmRef} position={[0.16, 1.15, 0]}>
          <mesh position={[0, -0.18, 0]} castShadow>
            <cylinderGeometry args={[0.034, 0.028, 0.4, 8]} />
            <meshStandardMaterial color="#D8A07A" roughness={0.55} />
          </mesh>
        </group>
        <group position={[-0.16, 1.15, 0]}>
          <mesh position={[0, -0.18, 0]} castShadow>
            <cylinderGeometry args={[0.034, 0.028, 0.4, 8]} />
            <meshStandardMaterial color="#D8A07A" roughness={0.55} />
          </mesh>
        </group>
      </group>
    </group>
  );
}
