import { useMemo, useRef } from 'react';
import { BrideAndGroom } from '../characters/BrideAndGroom';
import { Photographer } from '../characters/Photographer';
import { getWeddingTextures } from '../utils/proceduralTextures';

interface WeddingStageProps {
  centerZ: number;
  width: number;
  depth: number;
  enableFlash?: boolean;
  onShutter?: () => void;
}

export function WeddingStage({
  centerZ,
  width,
  depth,
  enableFlash = true,
  onShutter,
}: WeddingStageProps) {
  const textures = useMemo(() => getWeddingTextures(), []);
  const photoPoseWeightRef = useRef(0);

  const floralArchNodes = useMemo(() => {
    const items: Array<{ x: number; y: number; z: number; color: string; r: number }> = [];
    const span = width * 0.72;
    const count = 28;
    for (let i = 0; i <= count; i++) {
      const t = i / count;
      const x = -span / 2 + t * span;
      const archY = 3.85 + Math.sin(t * Math.PI) * 1.25;
      items.push({
        x,
        y: archY,
        z: centerZ - depth / 2 + 1.1,
        color: i % 4 === 0 ? '#9B1136' : i % 3 === 0 ? '#FB7185' : i % 2 === 0 ? '#F59E0B' : '#FFF1E6',
        r: 0.16 + (i % 3) * 0.035,
      });
    }
    return items;
  }, [centerZ, depth, width]);

  const stageFrontZ = centerZ + depth / 2;

  return (
    <group>
      {/* Cream Marble Stage Platform (matte-satin, zero black mirror) */}
      <mesh position={[0, 0.35, centerZ]} receiveShadow>
        <boxGeometry args={[width, 0.7, depth]} />
        <meshStandardMaterial
          map={textures.marbleMap}
          color="#FFF7EB"
          roughness={0.5}
          metalness={0.0}
          envMapIntensity={0.15}
        />
      </mesh>
      <mesh position={[0, 0.69, stageFrontZ + 0.02]}>
        <boxGeometry args={[width + 0.06, 0.08, 0.06]} />
        <meshStandardMaterial color="#C8A45C" roughness={0.32} metalness={0.82} />
      </mesh>

      {/* Carpeted Stage Stairs + Side Floral Posts */}
      <mesh position={[0, 0.16, stageFrontZ + 0.45]} receiveShadow>
        <boxGeometry args={[4.4, 0.32, 0.9]} />
        <meshStandardMaterial map={textures.carpetMap} color="#780C28" roughness={0.82} metalness={0.0} />
      </mesh>
      <mesh position={[0, 0.71, centerZ + 0.35]} receiveShadow>
        <boxGeometry args={[4.4, 0.02, depth - 0.6]} />
        <meshStandardMaterial map={textures.carpetMap} color="#780C28" roughness={0.82} metalness={0.0} />
      </mesh>

      {/* Layered Luxury Mandap Backdrop */}
      <group position={[0, 0.7, centerZ - depth / 2 + 0.4]}>
        {/* Warm Ivory & Gold Brocade Back Wall */}
        <mesh position={[0, 2.4, 0]} receiveShadow>
          <boxGeometry args={[width * 0.92, 4.8, 0.22]} />
          <meshStandardMaterial
            map={textures.goldBrocadeMap}
            color="#F5E5CE"
            roughness={0.75}
            metalness={0.05}
          />
        </mesh>

        {/* Maroon Velvet Pleated Drapes (layered folds across left, center-flank, right) */}
        {[-0.42, -0.36, -0.22, 0.22, 0.36, 0.42].map((frac, i) => (
          <mesh key={i} position={[width * frac, 2.35, 0.22]}>
            <cylinderGeometry args={[0.26, 0.34, 4.5, 12]} />
            <meshStandardMaterial color="#780C28" roughness={0.85} metalness={0.0} />
          </mesh>
        ))}

        {/* Central Ornamental Gold Jaali Archway */}
        <mesh position={[0, 2.3, 0.2]}>
          <torusGeometry args={[2.1, 0.14, 10, 28, Math.PI]} />
          <meshStandardMaterial color="#C8A45C" roughness={0.3} metalness={0.8} />
        </mesh>
        {/* Inner Warm Glowing Curtain Backdrop */}
        <mesh position={[0, 2.0, 0.16]}>
          <boxGeometry args={[4.2, 3.8, 0.08]} />
          <meshStandardMaterial
            map={textures.damaskMap}
            color="#FFF5E6"
            emissive="#FFD59A"
            emissiveIntensity={0.22}
            roughness={0.8}
            metalness={0.0}
          />
        </mesh>

        {/* Hanging Marigold Garlands inside the Central Arch */}
        {[-1.5, -1.0, -0.5, 0, 0.5, 1.0, 1.5].map((gx, i) => (
          <mesh key={i} position={[gx, 3.2 - (1.8 - Math.abs(gx)) * 0.25, 0.28]}>
            <cylinderGeometry args={[0.045, 0.045, 1.6, 8]} />
            <meshStandardMaterial color={i % 2 === 0 ? '#F59E0B' : '#FB923C'} roughness={0.7} />
          </mesh>
        ))}

        {/* Golden Mandap Columns + Warm Lanterns */}
        {[-width * 0.38, -width * 0.18, width * 0.18, width * 0.38].map((px, i) => (
          <group key={i} position={[px, 2.25, 0.42]}>
            <mesh>
              <cylinderGeometry args={[0.15, 0.19, 4.5, 14]} />
              <meshStandardMaterial color="#C8A45C" roughness={0.3} metalness={0.82} />
            </mesh>
            {/* Hanging Brass Lantern */}
            <mesh position={[0, 1.4, 0.32]}>
              <cylinderGeometry args={[0.09, 0.07, 0.26, 8]} />
              <meshStandardMaterial
                color="#FEF3C7"
                emissive="#F59E0B"
                emissiveIntensity={1.5}
              />
            </mesh>
          </group>
        ))}
      </group>

      {/* Multi-Layer Floral & Foliage Arch */}
      {floralArchNodes.map((m, idx) => (
        <group key={idx} position={[m.x, m.y, m.z]}>
          <mesh>
            <dodecahedronGeometry args={[m.r, 1]} />
            <meshStandardMaterial color={m.color} roughness={0.7} metalness={0.0} />
          </mesh>
          {idx % 2 === 0 && (
            <mesh position={[0, -0.14, 0.05]} rotation={[0.4, idx, 0]}>
              <boxGeometry args={[0.12, 0.02, 0.22]} />
              <meshStandardMaterial color="#2D6A4F" roughness={0.75} />
            </mesh>
          )}
        </group>
      ))}

      {/* Upholstered Royal Wedding Sofa with Bolster Cushions */}
      <group position={[0, 0.72, centerZ - 0.85]}>
        <mesh position={[0, 0.28, 0]}>
          <boxGeometry args={[2.5, 0.34, 0.92]} />
          <meshStandardMaterial map={textures.damaskMap} color="#FFF8EC" roughness={0.78} metalness={0.0} />
        </mesh>
        {/* Tufted Maroon/Gold Backrest */}
        <mesh position={[0, 0.82, -0.34]}>
          <cylinderGeometry args={[1.25, 1.25, 0.22, 20, 1, false, -Math.PI / 2, Math.PI]} />
          <meshStandardMaterial color="#C8A45C" roughness={0.32} metalness={0.78} />
        </mesh>
        <mesh position={[0, 0.74, -0.22]}>
          <boxGeometry args={[2.25, 0.7, 0.14]} />
          <meshStandardMaterial map={textures.damaskMap} color="#FFF8EC" roughness={0.78} />
        </mesh>
        {/* Maroon Bolster Cushions */}
        {[-0.98, 0.98].map((bx, i) => (
          <mesh key={i} position={[bx, 0.54, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.12, 0.12, 0.65, 12]} />
            <meshStandardMaterial color="#780C28" roughness={0.75} />
          </mesh>
        ))}
      </group>

      {/* Side Floral Installations on Gold Urns */}
      {[-width * 0.44, width * 0.44].map((ux, idx) => (
        <group key={idx} position={[ux, 0.7, stageFrontZ - 0.55]}>
          <mesh position={[0, 0.35, 0]}>
            <cylinderGeometry args={[0.26, 0.16, 0.7, 12]} />
            <meshStandardMaterial color="#C8A45C" roughness={0.3} metalness={0.8} />
          </mesh>
          {[
            [0, 0.85, 0, '#9B1136', 0.24],
            [0.14, 0.94, 0.1, '#F59E0B', 0.16],
            [-0.14, 0.92, -0.08, '#FB7185', 0.15],
            [0, 1.02, 0.08, '#FFF1E6', 0.14],
          ].map(([fx, fy, fz, fc, fr], fi) => (
            <mesh key={fi} position={[fx as number, fy as number, fz as number]}>
              <dodecahedronGeometry args={[fr as number, 1]} />
              <meshStandardMaterial color={fc as string} roughness={0.7} />
            </mesh>
          ))}
        </group>
      ))}

      {/* Layer B Living Couple + Wedding Photographer */}
      <BrideAndGroom
        position={[0, 0.71, centerZ + 0.3]}
        photoPoseWeightRef={photoPoseWeightRef}
      />
      <Photographer
        stageFrontZ={stageFrontZ}
        photoPoseWeightRef={photoPoseWeightRef}
        enableFlash={enableFlash}
        onShutter={onShutter}
      />
    </group>
  );
}
