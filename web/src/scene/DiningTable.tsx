import { useMemo } from 'react';
import { Text } from '@react-three/drei';
import type { TableLayout } from '../simulation/venueLayout';
import type { ZoneLensMode } from '../types';
import { getWeddingTextures } from '../utils/proceduralTextures';
import type { TableDiff, TableMetrics } from '../utils/metrics';

interface DiningTableProps {
  layout: TableLayout;
  metrics?: TableMetrics;
  diff?: TableDiff;
  isSelected: boolean;
  isActivatedFlex: boolean;
  isBattleBaseline?: boolean;
  zoneLens: ZoneLensMode;
  showLabels: boolean;
  onSelect: (tableId: string) => void;
}

export function DiningTable({
  layout,
  metrics,
  diff,
  isSelected,
  isActivatedFlex,
  isBattleBaseline = false,
  zoneLens,
  showLabels,
  onSelect,
}: DiningTableProps) {
  const { table, x, z, radius } = layout;
  const textures = useMemo(() => getWeddingTextures(), []);
  const seatEquiv = metrics?.seatEquiv ?? 0;
  const isInactiveFlex = table.is_flex_table && seatEquiv === 0 && !isActivatedFlex;
  const hasViolation =
    (metrics &&
      (metrics.seatEquiv > table.capacity ||
        metrics.wheelchairCount > table.max_wheelchairs ||
        (metrics.wheelchairCount > 0 && !table.is_accessible) ||
        (table.zone === 'ENTRANCE_DRAUGHTY' && metrics.elderCount > 0) ||
        metrics.exclusionsOnTable.length > 0)) ??
    false;

  // In Natural view, only show floor ring when selected, violated, or activated flex
  let ringColor: string | null = null;
  if (isSelected) {
    ringColor = '#C8A45C';
  } else if (hasViolation) {
    ringColor = '#DC3545';
  } else if (isActivatedFlex && zoneLens !== 'natural') {
    ringColor = '#0D9488';
  } else if (diff?.isTouched && zoneLens !== 'natural') {
    ringColor = isBattleBaseline ? '#DC3545' : '#059669';
  }

  let clothColor = isInactiveFlex ? '#EAE2D6' : '#FFF9F0';
  if (zoneLens === 'temperature') {
    clothColor =
      table.zone === 'HEATED'
        ? '#FDE68A'
        : table.zone === 'ENTRANCE_DRAUGHTY'
          ? '#BFDBFE'
          : '#FFF8EE';
  } else if (zoneLens === 'accessibility') {
    clothColor = table.is_accessible ? '#A7F3D0' : '#E5E7EB';
  } else if (zoneLens === 'capacity') {
    const ratio = seatEquiv / Math.max(1, table.capacity);
    clothColor = isInactiveFlex
      ? '#CBD5E1'
      : ratio >= 1
        ? '#FECACA'
        : ratio >= 0.75
          ? '#FDE68A'
          : '#BBF7D0';
  } else if (zoneLens === 'constraint') {
    if (hasViolation) clothColor = '#FCA5A5';
    else if (metrics?.hasPinned) clothColor = '#FDE68A';
    else if (table.zone === 'ENTRANCE_DRAUGHTY') clothColor = '#BFDBFE';
  }

  return (
    <group
      position={[x, 0, z]}
      onClick={(e) => {
        e.stopPropagation();
        onSelect(table.table_id);
      }}
    >
      {/* Interactive Highlight Ring on Floor (only on selection/lens/violation) */}
      {ringColor && (
        <mesh position={[0, 0.025, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[radius + 0.78, radius + 0.94, 36]} />
          <meshBasicMaterial color={ringColor} transparent opacity={0.9} />
        </mesh>
      )}

      {/* Tablecloth & Tabletop (metalness: 0.0, roughness: 0.88 for matte ivory linen) */}
      <mesh position={[0, 0.74, 0]} receiveShadow>
        <cylinderGeometry args={[radius, radius * 1.03, 0.08, 22]} />
        <meshStandardMaterial
          map={textures.damaskMap}
          color={clothColor}
          roughness={0.88}
          metalness={0.0}
          envMapIntensity={0.1}
        />
      </mesh>
      <mesh position={[0, 0.41, 0]} receiveShadow>
        <cylinderGeometry args={[radius * 0.99, radius * 0.93, 0.64, 22]} />
        <meshStandardMaterial
          map={textures.damaskMap}
          color={clothColor}
          roughness={0.92}
          metalness={0.0}
          envMapIntensity={0.1}
        />
      </mesh>

      {/* Embroidered Burgundy & Gold Table Runner */}
      <mesh position={[0, 0.786, 0]}>
        <boxGeometry args={[radius * 0.34, 0.012, radius * 1.88]} />
        <meshStandardMaterial
          map={textures.carpetMap}
          color="#780C28"
          roughness={0.82}
          metalness={0.0}
        />
      </mesh>

      {/* Gold Centerpiece Vase + Multi-Petal Floral Arrangement & Foliage */}
      <mesh position={[0, 0.88, 0]}>
        <cylinderGeometry args={[0.11, 0.075, 0.2, 12]} />
        <meshStandardMaterial color="#C8A45C" roughness={0.32} metalness={0.8} />
      </mesh>
      {/* Green Foliage Base */}
      {[0, 1.2, 2.4, 3.6, 4.8].map((ang, i) => (
        <mesh
          key={`leaf-${i}`}
          position={[Math.cos(ang) * 0.14, 0.99, Math.sin(ang) * 0.14]}
          rotation={[0.45, ang, 0]}
        >
          <boxGeometry args={[0.07, 0.015, 0.16]} />
          <meshStandardMaterial color="#3B6E4C" roughness={0.75} metalness={0.0} />
        </mesh>
      ))}
      {/* Sculpted Floral Blooms (Rose, Marigold, Ivory) */}
      {[
        [0, 1.05, 0, '#A8183B', 0.095],
        [0.09, 1.04, 0.06, '#F59E0B', 0.075],
        [-0.08, 1.05, 0.07, '#FB7185', 0.07],
        [0.04, 1.08, -0.08, '#FBBF24', 0.075],
        [-0.07, 1.03, -0.06, '#FFF1E6', 0.065],
      ].map(([fx, fy, fz, fc, fr], idx) => (
        <mesh key={idx} position={[fx as number, fy as number, fz as number]}>
          <dodecahedronGeometry args={[fr as number, 1]} />
          <meshStandardMaterial color={fc as string} roughness={0.7} metalness={0.0} />
        </mesh>
      ))}

      {/* Physical Table Number Tent Sign */}
      <mesh position={[-0.26, 0.85, 0.18]} rotation={[0, 0.35, 0]}>
        <boxGeometry args={[0.16, 0.14, 0.05]} />
        <meshStandardMaterial color="#FFF9F2" roughness={0.4} />
      </mesh>

      {/* Small Warm Decorative Table Candle/Lamp */}
      <mesh position={[0.28, 0.87, -0.15]}>
        <cylinderGeometry args={[0.05, 0.065, 0.16, 10]} />
        <meshStandardMaterial
          color="#FEF3C7"
          emissive="#F59E0B"
          emissiveIntensity={isInactiveFlex ? 0.12 : 1.0}
        />
      </mesh>

      {/* Chairs & Place Settings are rendered via InstancedChairsAndProps for 60 FPS */}

      {/* Pure WebGL SDF Table Label (zero DOM/Html unmount race conditions) */}
      {(showLabels || isSelected) && (
        <Text
          position={[0, 1.5, 0]}
          fontSize={0.28}
          color={isSelected ? '#780C28' : isActivatedFlex ? '#059669' : '#301D21'}
          outlineWidth={0.03}
          outlineColor="#FFF9F2"
          anchorX="center"
          anchorY="middle"
        >
          {`${table.table_id}${metrics ? ` · ${metrics.seatEquiv}/${table.capacity}` : ''}`}
        </Text>
      )}
    </group>
  );
}
