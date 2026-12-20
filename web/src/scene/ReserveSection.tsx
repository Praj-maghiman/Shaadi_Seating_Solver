import type { ZoneBounds } from '../simulation/venueLayout';

interface ReserveSectionProps {
  bounds: ZoneBounds;
  hasActivatedFlex: boolean;
}

export function ReserveSection({ bounds, hasActivatedFlex }: ReserveSectionProps) {
  const width = bounds.maxX - bounds.minX;
  const depth = bounds.maxZ - bounds.minZ;
  const postCount = 4;

  return (
    <group>
      {/* Reserve Zone Carpet (Sage when inactive, Emerald-teal tint when activated) */}
      <mesh
        position={[bounds.centerX, 0.015, bounds.centerZ]}
        rotation={[-Math.PI / 2, 0, 0]}
        receiveShadow
      >
        <planeGeometry args={[width, depth]} />
        <meshStandardMaterial
          color={hasActivatedFlex ? '#0F766E' : '#829B80'}
          roughness={0.85}
          transparent
          opacity={hasActivatedFlex ? 0.55 : 0.78}
        />
      </mesh>

      {/* Decorative Jaali Back Screen */}
      <mesh position={[bounds.centerX, 1.3, bounds.minZ - 0.15]} castShadow>
        <boxGeometry args={[width * 0.85, 2.4, 0.12]} />
        <meshStandardMaterial color="#DFC8A6" roughness={0.55} />
      </mesh>
      {/* Marigold top trim on screen */}
      <mesh position={[bounds.centerX, 2.55, bounds.minZ - 0.15]}>
        <boxGeometry args={[width * 0.88, 0.18, 0.18]} />
        <meshStandardMaterial color="#F59E0B" roughness={0.6} />
      </mesh>

      {/* Velvet Rope Stanchions along the West/Front edge (open/lowered when activated) */}
      {!hasActivatedFlex &&
        Array.from({ length: postCount }, (_, i) => {
          const t = i / (postCount - 1);
          const pz = bounds.minZ + 0.6 + t * (depth - 1.2);
          const px = bounds.minX - 0.1;
          return (
            <group key={i} position={[px, 0, pz]}>
              <mesh position={[0, 0.45, 0]} castShadow>
                <cylinderGeometry args={[0.04, 0.05, 0.9, 10]} />
                <meshStandardMaterial color="#C8A45C" roughness={0.25} metalness={0.85} />
              </mesh>
              <mesh position={[0, 0.03, 0]}>
                <cylinderGeometry args={[0.15, 0.16, 0.06, 12]} />
                <meshStandardMaterial color="#C8A45C" roughness={0.25} metalness={0.85} />
              </mesh>
              {i < postCount - 1 && (
                <mesh
                  position={[0, 0.68, (depth - 1.2) / (postCount - 1) / 2]}
                  rotation={[Math.PI / 2, 0, 0]}
                >
                  <cylinderGeometry
                    args={[0.03, 0.03, (depth - 1.2) / (postCount - 1), 8]}
                  />
                  <meshStandardMaterial color="#780C28" roughness={0.75} />
                </mesh>
              )}
            </group>
          );
        })}
    </group>
  );
}
