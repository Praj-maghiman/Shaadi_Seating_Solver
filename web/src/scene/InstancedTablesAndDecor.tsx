import { useLayoutEffect, useMemo, useRef } from 'react';
import { Text } from '@react-three/drei';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { VenueLayout } from '../simulation/venueLayout';
import type { ZoneLensMode } from '../types';
import { getWeddingTextures } from '../utils/proceduralTextures';
import type { TableDiff, TableMetrics } from '../utils/metrics';

interface InstancedTablesAndDecorProps {
  layout: VenueLayout;
  metricsMap: Record<string, TableMetrics>;
  diffsMap: Record<string, TableDiff>;
  selectedTableId: string | null;
  activatedFlexIds: Set<string>;
  isBattleBaseline?: boolean;
  zoneLens: ZoneLensMode;
  onSelectTable: (tableId: string) => void;
}

/**
 * Renders all dining tables (ivory linen, runners, gold vases, floral clusters,
 * foliage, lamps, and table tent signs) using 7 THREE.InstancedMesh draw calls
 * instead of ~572 individual React <mesh> calls.
 */
export function InstancedTablesAndDecor({
  layout,
  metricsMap,
  diffsMap,
  selectedTableId,
  activatedFlexIds,
  isBattleBaseline = false,
  zoneLens,
  onSelectTable,
}: InstancedTablesAndDecorProps) {
  const clothRef = useRef<THREE.InstancedMesh>(null);
  const runnerRef = useRef<THREE.InstancedMesh>(null);
  const vaseRef = useRef<THREE.InstancedMesh>(null);
  const foliageRef = useRef<THREE.InstancedMesh>(null);
  const bloomRef = useRef<THREE.InstancedMesh>(null);
  const lampRef = useRef<THREE.InstancedMesh>(null);
  const signRef = useRef<THREE.InstancedMesh>(null);

  const textures = useMemo(() => getWeddingTextures(), []);
  const tables = layout.tableList;

  const geos = useMemo(() => {
    // Unit-radius tablecloth (scaled per table by radius)
    const top = new THREE.CylinderGeometry(1, 1.03, 0.08, 20);
    top.translate(0, 0.74, 0);
    const skirt = new THREE.CylinderGeometry(0.99, 0.93, 0.64, 20);
    skirt.translate(0, 0.41, 0);
    const cloth = mergeGeometries([top, skirt]);

    const runner = new THREE.BoxGeometry(0.34, 0.012, 1.88);
    runner.translate(0, 0.786, 0);

    const vase = new THREE.CylinderGeometry(0.11, 0.075, 0.2, 10);
    vase.translate(0, 0.88, 0);

    const leaves: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 5; i++) {
      const ang = (i / 5) * Math.PI * 2;
      const leaf = new THREE.BoxGeometry(0.07, 0.015, 0.16);
      leaf.rotateX(0.45);
      leaf.rotateY(ang);
      leaf.translate(Math.cos(ang) * 0.14, 0.99, Math.sin(ang) * 0.14);
      leaves.push(leaf);
    }
    const foliage = mergeGeometries(leaves);

    const b1 = new THREE.DodecahedronGeometry(0.1, 1);
    b1.translate(0, 1.05, 0);
    const b2 = new THREE.DodecahedronGeometry(0.075, 0);
    b2.translate(0.09, 1.04, 0.06);
    const b3 = new THREE.DodecahedronGeometry(0.075, 0);
    b3.translate(-0.08, 1.05, 0.07);
    const b4 = new THREE.DodecahedronGeometry(0.07, 0);
    b4.translate(0.04, 1.08, -0.08);
    const bloom = mergeGeometries([b1, b2, b3, b4]);

    const lamp = new THREE.CylinderGeometry(0.05, 0.065, 0.16, 8);
    lamp.translate(0.28, 0.87, -0.15);

    const sign = new THREE.BoxGeometry(0.16, 0.14, 0.05);
    sign.rotateY(0.35);
    sign.translate(-0.26, 0.85, 0.18);

    return { cloth, runner, vase, foliage, bloom, lamp, sign };
  }, []);

  useLayoutEffect(() => {
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();

    tables.forEach((tl, i) => {
      const { table, x, z, radius } = tl;
      const metrics = metricsMap[table.table_id];
      const seatEquiv = metrics?.seatEquiv ?? 0;
      const isInactiveFlex = table.is_flex_table && seatEquiv === 0 && !activatedFlexIds.has(table.table_id);

      // Scaled by table radius for cloth & runner
      dummy.position.set(x, 0, z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(radius, 1, radius);
      dummy.updateMatrix();
      clothRef.current?.setMatrixAt(i, dummy.matrix);
      runnerRef.current?.setMatrixAt(i, dummy.matrix);

      // Unscaled 1:1 for centerpiece, foliage, lamp, sign
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      vaseRef.current?.setMatrixAt(i, dummy.matrix);
      foliageRef.current?.setMatrixAt(i, dummy.matrix);
      bloomRef.current?.setMatrixAt(i, dummy.matrix);
      lampRef.current?.setMatrixAt(i, dummy.matrix);
      signRef.current?.setMatrixAt(i, dummy.matrix);

      // Cloth tint by ZoneLens
      let clothHex = isInactiveFlex ? '#EAE2D6' : '#FFF9F0';
      if (zoneLens === 'temperature') {
        clothHex =
          table.zone === 'HEATED'
            ? '#FDE68A'
            : table.zone === 'ENTRANCE_DRAUGHTY'
              ? '#BFDBFE'
              : '#FFF8EE';
      } else if (zoneLens === 'accessibility') {
        clothHex = table.is_accessible ? '#A7F3D0' : '#E5E7EB';
      } else if (zoneLens === 'capacity') {
        const ratio = seatEquiv / Math.max(1, table.capacity);
        clothHex = isInactiveFlex
          ? '#CBD5E1'
          : ratio >= 1
            ? '#FECACA'
            : ratio >= 0.75
              ? '#FDE68A'
              : '#BBF7D0';
      } else if (zoneLens === 'constraint') {
        const hasViolation =
          metrics &&
          (metrics.seatEquiv > table.capacity ||
            metrics.wheelchairCount > table.max_wheelchairs ||
            (metrics.wheelchairCount > 0 && !table.is_accessible) ||
            (table.zone === 'ENTRANCE_DRAUGHTY' && metrics.elderCount > 0) ||
            metrics.exclusionsOnTable.length > 0);
        if (hasViolation) clothHex = '#FCA5A5';
        else if (metrics?.hasPinned) clothHex = '#FDE68A';
        else if (table.zone === 'ENTRANCE_DRAUGHTY') clothHex = '#BFDBFE';
      }
      col.set(clothHex);
      clothRef.current?.setColorAt(i, col);
    });

    [clothRef, runnerRef, vaseRef, foliageRef, bloomRef, lampRef, signRef].forEach((r) => {
      if (r.current) {
        r.current.instanceMatrix.needsUpdate = true;
        if (r.current.instanceColor) r.current.instanceColor.needsUpdate = true;
      }
    });
  }, [activatedFlexIds, metricsMap, tables, zoneLens]);

  const n = tables.length;
  if (n === 0) return null;

  const handleClick = (e: { stopPropagation: () => void; instanceId?: number }) => {
    e.stopPropagation();
    if (e.instanceId !== undefined && tables[e.instanceId]) {
      onSelectTable(tables[e.instanceId].table.table_id);
    }
  };

  return (
    <group>
      <instancedMesh ref={clothRef} args={[geos.cloth, undefined, n]} onClick={handleClick} receiveShadow>
        <meshStandardMaterial
          map={textures.damaskMap}
          roughness={0.88}
          metalness={0.0}
          envMapIntensity={0.1}
        />
      </instancedMesh>

      <instancedMesh ref={runnerRef} args={[geos.runner, undefined, n]} onClick={handleClick}>
        <meshStandardMaterial map={textures.carpetMap} color="#780C28" roughness={0.82} metalness={0.0} />
      </instancedMesh>

      <instancedMesh ref={vaseRef} args={[geos.vase, undefined, n]}>
        <meshStandardMaterial color="#C8A45C" roughness={0.32} metalness={0.8} />
      </instancedMesh>

      <instancedMesh ref={foliageRef} args={[geos.foliage, undefined, n]}>
        <meshStandardMaterial color="#3B6E4C" roughness={0.75} metalness={0.0} />
      </instancedMesh>

      <instancedMesh ref={bloomRef} args={[geos.bloom, undefined, n]}>
        <meshStandardMaterial color="#C81E4B" roughness={0.7} metalness={0.0} />
      </instancedMesh>

      <instancedMesh ref={lampRef} args={[geos.lamp, undefined, n]}>
        <meshStandardMaterial color="#FEF3C7" emissive="#F59E0B" emissiveIntensity={1.0} />
      </instancedMesh>

      <instancedMesh ref={signRef} args={[geos.sign, undefined, n]}>
        <meshStandardMaterial color="#FFF9F2" roughness={0.45} metalness={0.0} />
      </instancedMesh>

      {/* Selective Floor Rings & WebGL SDF Labels ONLY when selected or non-Natural lens */}
      {tables.map((tl) => {
        const tid = tl.table.table_id;
        const isSel = selectedTableId === tid;
        const diff = diffsMap[tid];
        const isAct = activatedFlexIds.has(tid);
        const metrics = metricsMap[tid];

        let ringColor: string | null = null;
        if (isSel) ringColor = '#C8A45C';
        else if (isAct && zoneLens !== 'natural') ringColor = '#0D9488';
        else if (diff?.isTouched && zoneLens !== 'natural') {
          ringColor = isBattleBaseline ? '#DC3545' : '#059669';
        }

        const showLabel = zoneLens !== 'natural' || isSel;
        if (!ringColor && !showLabel) return null;

        return (
          <group key={tid} position={[tl.x, 0, tl.z]}>
            {ringColor && (
              <mesh position={[0, 0.025, 0]} rotation={[-Math.PI / 2, 0, 0]}>
                <ringGeometry args={[tl.radius + 0.78, tl.radius + 0.94, 32]} />
                <meshBasicMaterial color={ringColor} transparent opacity={0.9} />
              </mesh>
            )}
            {showLabel && (
              <Text
                position={[0, 1.5, 0]}
                fontSize={0.28}
                color={isSel ? '#780C28' : isAct ? '#059669' : '#301D21'}
                outlineWidth={0.03}
                outlineColor="#FFF9F2"
                anchorX="center"
                anchorY="middle"
              >
                {`${tid}${metrics ? ` · ${metrics.seatEquiv}/${tl.table.capacity}` : ''}`}
              </Text>
            )}
          </group>
        );
      })}
    </group>
  );
}
