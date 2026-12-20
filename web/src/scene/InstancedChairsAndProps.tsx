import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { VenueLayout } from '../simulation/venueLayout';

interface InstancedChairsAndPropsProps {
  layout: VenueLayout;
}

/**
 * Renders ALL chairs and place settings across the entire 44-table venue using
 * 6 THREE.InstancedMesh draw calls instead of ~4,400 individual React <mesh> calls.
 */
export function InstancedChairsAndProps({ layout }: InstancedChairsAndPropsProps) {
  const seatRef = useRef<THREE.InstancedMesh>(null);
  const backRef = useRef<THREE.InstancedMesh>(null);
  const legRef = useRef<THREE.InstancedMesh>(null);
  const plateRef = useRef<THREE.InstancedMesh>(null);
  const glassRef = useRef<THREE.InstancedMesh>(null);
  const napkinRef = useRef<THREE.InstancedMesh>(null);

  const { totalChairs, activeChairCount } = useMemo(() => {
    let total = 0;
    let active = 0;
    for (const tl of layout.tableList) {
      total += tl.chairs.length;
      if (!tl.table.is_flex_table) active += tl.chairs.length;
    }
    return { totalChairs: total, activeChairCount: active };
  }, [layout]);

  useLayoutEffect(() => {
    const dummy = new THREE.Object3D();
    let ci = 0;
    let pi = 0;

    for (const tl of layout.tableList) {
      const { x, z, radius, chairRadius, chairs, table } = tl;
      for (const c of chairs) {
        // Chair seat
        dummy.position.set(c.x, 0.44, c.z);
        dummy.rotation.set(0, c.yaw, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        seatRef.current?.setMatrixAt(ci, dummy.matrix);

        // Chair backrest (behind seat relative to table center)
        const bx = c.x - Math.sin(c.yaw) * 0.17;
        const bz = c.z - Math.cos(c.yaw) * 0.17;
        dummy.position.set(bx, 0.72, bz);
        dummy.updateMatrix();
        backRef.current?.setMatrixAt(ci, dummy.matrix);

        // Chair base frame
        dummy.position.set(c.x, 0.22, c.z);
        dummy.updateMatrix();
        legRef.current?.setMatrixAt(ci, dummy.matrix);

        ci += 1;

        // Place settings on non-flex tables
        if (!table.is_flex_table && pi < activeChairCount) {
          const localX = c.x - x;
          const localZ = c.z - z;
          const len = Math.max(0.01, Math.hypot(localX, localZ));
          const dirX = -localX / len;
          const dirZ = -localZ / len;
          const px = c.x + dirX * (chairRadius - radius * 0.72);
          const pz = c.z + dirZ * (chairRadius - radius * 0.72);

          dummy.position.set(px, 0.795, pz);
          dummy.rotation.set(0, c.yaw, 0);
          dummy.updateMatrix();
          plateRef.current?.setMatrixAt(pi, dummy.matrix);

          // Water glass offset
          const gx = px + Math.cos(c.yaw) * 0.12 - Math.sin(c.yaw) * 0.05;
          const gz = pz - Math.sin(c.yaw) * 0.12 - Math.cos(c.yaw) * 0.05;
          dummy.position.set(gx, 0.84, gz);
          dummy.updateMatrix();
          glassRef.current?.setMatrixAt(pi, dummy.matrix);

          // Napkin offset
          const nx = px - Math.cos(c.yaw) * 0.12;
          const nz = pz + Math.sin(c.yaw) * 0.12;
          dummy.position.set(nx, 0.795, nz);
          dummy.updateMatrix();
          napkinRef.current?.setMatrixAt(pi, dummy.matrix);

          pi += 1;
        }
      }
    }

    [seatRef, backRef, legRef, plateRef, glassRef, napkinRef].forEach((r) => {
      if (r.current) r.current.instanceMatrix.needsUpdate = true;
    });
  }, [activeChairCount, layout]);

  if (totalChairs === 0) return null;

  return (
    <group>
      <instancedMesh ref={seatRef} args={[undefined, undefined, totalChairs]}>
        <boxGeometry args={[0.38, 0.055, 0.38]} />
        <meshStandardMaterial color="#FFF6E8" roughness={0.75} metalness={0.0} />
      </instancedMesh>

      <instancedMesh ref={backRef} args={[undefined, undefined, totalChairs]}>
        <boxGeometry args={[0.36, 0.5, 0.04]} />
        <meshStandardMaterial color="#C8A45C" roughness={0.32} metalness={0.8} />
      </instancedMesh>

      <instancedMesh ref={legRef} args={[undefined, undefined, totalChairs]}>
        <boxGeometry args={[0.32, 0.42, 0.32]} />
        <meshStandardMaterial color="#C8A45C" roughness={0.34} metalness={0.78} wireframe />
      </instancedMesh>

      {activeChairCount > 0 && (
        <>
          <instancedMesh ref={plateRef} args={[undefined, undefined, activeChairCount]}>
            <cylinderGeometry args={[0.12, 0.11, 0.02, 12]} />
            <meshStandardMaterial color="#FFFDF9" roughness={0.25} />
          </instancedMesh>

          <instancedMesh ref={glassRef} args={[undefined, undefined, activeChairCount]}>
            <cylinderGeometry args={[0.025, 0.02, 0.085, 8]} />
            <meshStandardMaterial color="#DCEEF8" roughness={0.1} metalness={0.2} transparent opacity={0.72} />
          </instancedMesh>

          <instancedMesh ref={napkinRef} args={[undefined, undefined, activeChairCount]}>
            <boxGeometry args={[0.055, 0.014, 0.1]} />
            <meshStandardMaterial color="#780C28" roughness={0.75} />
          </instancedMesh>
        </>
      )}
    </group>
  );
}
