import { useMemo } from 'react';
import { Text } from '@react-three/drei';
import { Waiter } from '../characters/Waiter';
import type { VenueLayout } from '../simulation/venueLayout';
import type { PresetId, ZoneLensMode } from '../types';
import { getWeddingTextures } from '../utils/proceduralTextures';
import type { TableDiff, TableMetrics } from '../utils/metrics';
import { Entrance } from './Entrance';
import { Heater } from './Heater';
import { InstancedChairsAndProps } from './InstancedChairsAndProps';
import { InstancedTablesAndDecor } from './InstancedTablesAndDecor';
import { ReserveSection } from './ReserveSection';
import { WeddingStage } from './WeddingStage';

interface WeddingVenueProps {
  layout: VenueLayout;
  preset: PresetId;
  metricsMap: Record<string, TableMetrics>;
  diffsMap: Record<string, TableDiff>;
  selectedTableId: string | null;
  activatedFlexIds: Set<string>;
  failedHeaterIds: Set<string>;
  zoneLens: ZoneLensMode;
  showZoneBanners: boolean;
  isBattleBaseline?: boolean;
  showWaiters?: boolean;
  enableFlash?: boolean;
  onShutter?: () => void;
  onSelectTable: (tableId: string) => void;
  onSelectZone: (zone: 'HEATED' | 'MAIN_HALL' | 'ENTRANCE_DRAUGHTY' | 'RESERVE') => void;
}

export function WeddingVenue({
  layout,
  preset,
  metricsMap,
  diffsMap,
  selectedTableId,
  activatedFlexIds,
  failedHeaterIds,
  zoneLens,
  showZoneBanners,
  isBattleBaseline = false,
  showWaiters = true,
  enableFlash = true,
  onShutter,
  onSelectTable,
  onSelectZone,
}: WeddingVenueProps) {
  const textures = useMemo(() => getWeddingTextures(), []);
  const { hallWidth, hallDepth, zones, heaters } = layout;
  const centerZ = (layout.stageCenterZ - layout.stageDepth / 2 + layout.entranceZ) / 2;
  const heatedW = zones.HEATED.maxX - zones.HEATED.minX;
  const heatedD = zones.HEATED.maxZ - zones.HEATED.minZ;
  const isDestination = preset === 'destination_240';

  return (
    <group>
      {/* Cream Marble / Terrace Floor (metalness: 0.0, roughness: 0.54 — zero black mirror) */}
      <mesh position={[0, 0, centerZ]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[hallWidth + 6, hallDepth + 6]} />
        <meshStandardMaterial
          map={textures.marbleMap}
          color={isDestination ? '#EFE3D3' : '#F6EDE0'}
          roughness={0.54}
          metalness={0.0}
          envMapIntensity={0.14}
        />
      </mesh>

      {/* Heated Zone Warm Amber Carpet */}
      <mesh
        position={[zones.HEATED.centerX, 0.012, zones.HEATED.centerZ]}
        rotation={[-Math.PI / 2, 0, 0]}
        receiveShadow
      >
        <planeGeometry args={[heatedW, heatedD]} />
        <meshStandardMaterial
          map={textures.goldBrocadeMap}
          color={zoneLens === 'temperature' ? '#F59E0B' : '#E5AA56'}
          roughness={0.85}
          metalness={0.0}
          transparent
          opacity={zoneLens === 'temperature' ? 0.65 : 0.45}
        />
      </mesh>

      {/* Grand Central Royal Maroon & Gold Mandala Carpet Aisle */}
      <mesh position={[0, 0.018, centerZ + 0.5]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[2.9, hallDepth - 4.2]} />
        <meshStandardMaterial map={textures.carpetMap} color="#780C28" roughness={0.8} />
      </mesh>
      {[-1.5, 1.5].map((bx, i) => (
        <mesh key={i} position={[bx, 0.02, centerZ + 0.5]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[0.1, hallDepth - 4.2]} />
          <meshStandardMaterial color="#C8A45C" roughness={0.28} metalness={0.75} />
        </mesh>
      ))}

      {/* Cross Aisle Maroon Carpet */}
      <mesh
        position={[0, 0.016, layout.crossAisleZ]}
        rotation={[-Math.PI / 2, 0, 0]}
        receiveShadow
      >
        <planeGeometry args={[hallWidth - 3, 2.1]} />
        <meshStandardMaterial map={textures.carpetMap} color="#780C28" roughness={0.8} />
      </mesh>

      {/* Perimeter Walls (Hotel Ballroom) or Resort Columns + Palms (Destination Banquet) */}
      {!isDestination ? (
        <>
          <mesh position={[-hallWidth / 2, 2.6, centerZ]} receiveShadow>
            <boxGeometry args={[0.35, 5.2, hallDepth + 2]} />
            <meshStandardMaterial map={textures.damaskMap} color="#F7EBDC" roughness={0.82} metalness={0.0} />
          </mesh>
          <mesh position={[hallWidth / 2, 2.6, centerZ]} receiveShadow>
            <boxGeometry args={[0.35, 5.2, hallDepth + 2]} />
            <meshStandardMaterial map={textures.damaskMap} color="#F7EBDC" roughness={0.82} metalness={0.0} />
          </mesh>
          <mesh position={[0, 2.6, layout.stageCenterZ - layout.stageDepth / 2 - 0.6]} receiveShadow>
            <boxGeometry args={[hallWidth + 0.4, 5.2, 0.35]} />
            <meshStandardMaterial map={textures.damaskMap} color="#F7EBDC" roughness={0.82} metalness={0.0} />
          </mesh>
          {/* Decorative Wall Mouldings, Maroon Fabric Panels, Gold Sconces & Potted Plants */}
          {[-0.65, -0.2, 0.25, 0.65].map((frac, idx) => {
            const wz = centerZ + frac * (hallDepth * 0.32);
            return (
              <group key={idx}>
                {/* Left & Right Wall Maroon Fabric Panels + Gold Trim */}
                {[-1, 1].map((side) => (
                  <group key={side} position={[side * (hallWidth / 2 - 0.22), 2.5, wz]}>
                    <mesh>
                      <boxGeometry args={[0.08, 3.8, 2.4]} />
                      <meshStandardMaterial color="#780C28" roughness={0.85} metalness={0.0} />
                    </mesh>
                    <mesh position={[-side * 0.05, 0, 0]}>
                      <boxGeometry args={[0.04, 4.0, 2.6]} />
                      <meshStandardMaterial color="#C8A45C" roughness={0.35} metalness={0.78} />
                    </mesh>
                    {/* Warm Wall Sconce Lamp */}
                    <mesh position={[-side * 0.14, 0.8, 0]}>
                      <cylinderGeometry args={[0.08, 0.06, 0.24, 8]} />
                      <meshStandardMaterial color="#FFF4D2" emissive="#FBBF24" emissiveIntensity={1.2} />
                    </mesh>
                    {/* Potted Indoor Plant at Wall Base */}
                    <group position={[-side * 0.55, -2.1, 1.5]}>
                      <mesh position={[0, 0.22, 0]}>
                        <cylinderGeometry args={[0.2, 0.14, 0.44, 10]} />
                        <meshStandardMaterial color="#C8A45C" roughness={0.35} metalness={0.75} />
                      </mesh>
                      <mesh position={[0, 0.65, 0]}>
                        <dodecahedronGeometry args={[0.32, 1]} />
                        <meshStandardMaterial color="#2D6A4F" roughness={0.78} />
                      </mesh>
                    </group>
                  </group>
                ))}
              </group>
            );
          })}
          {/* Proper Multi-Tier Crystal & Gold Chandeliers with Ceiling Mounts */}
          {[-4, 4].map((cz, i) => (
            <group key={i} position={[0, 7.8, cz]}>
              {/* Ceiling canopy & central column */}
              <mesh position={[0, 1.1, 0]}>
                <cylinderGeometry args={[0.04, 0.04, 2.2, 8]} />
                <meshStandardMaterial color="#C8A45C" metalness={0.85} roughness={0.28} />
              </mesh>
              <mesh position={[0, 2.15, 0]}>
                <cylinderGeometry args={[0.35, 0.22, 0.12, 16]} />
                <meshStandardMaterial color="#C8A45C" metalness={0.85} roughness={0.28} />
              </mesh>
              {/* Upper & Lower Tiers */}
              <mesh rotation={[Math.PI / 2, 0, 0]}>
                <torusGeometry args={[1.05, 0.045, 8, 24]} />
                <meshStandardMaterial color="#C8A45C" metalness={0.85} roughness={0.28} />
              </mesh>
              <mesh position={[0, -0.35, 0]} rotation={[Math.PI / 2, 0, 0]}>
                <torusGeometry args={[0.6, 0.038, 8, 20]} />
                <meshStandardMaterial color="#FFFDF5" emissive="#FFE4A0" emissiveIntensity={1.2} />
              </mesh>
              {/* 6 Radial Arms + Candle Bulbs */}
              {[0, 1, 2, 3, 4, 5].map((arm) => {
                const ang = (arm / 6) * Math.PI * 2;
                return (
                  <mesh
                    key={arm}
                    position={[Math.cos(ang) * 1.05, 0.12, Math.sin(ang) * 1.05]}
                  >
                    <sphereGeometry args={[0.075, 8, 8]} />
                    <meshStandardMaterial color="#FFFBEB" emissive="#FDE68A" emissiveIntensity={1.4} />
                  </mesh>
                );
              })}
            </group>
          ))}
        </>
      ) : (
        <>
          {/* Destination Resort Open-Air Columns & Palm Trees */}
          {[-0.7, -0.25, 0.25, 0.7].map((frac, idx) => (
            <group key={idx}>
              {[-hallWidth / 2 + 0.6, hallWidth / 2 - 0.6].map((px, side) => (
                <group key={side} position={[px, 0, centerZ + frac * (hallDepth * 0.35)]}>
                  <mesh position={[0, 2.2, 0]} castShadow>
                    <cylinderGeometry args={[0.22, 0.26, 4.4, 12]} />
                    <meshStandardMaterial color="#F3E6D4" roughness={0.5} />
                  </mesh>
                  {/* Palm Tree outside terrace */}
                  <group position={[px < 0 ? -1.8 : 1.8, 0, 0.4]}>
                    <mesh position={[0, 2.1, 0]} castShadow>
                      <cylinderGeometry args={[0.12, 0.18, 4.2, 8]} />
                      <meshStandardMaterial color="#6D4C3D" roughness={0.85} />
                    </mesh>
                    {[0, 1.2, 2.4, 3.6, 4.8].map((ang, fi) => (
                      <mesh
                        key={fi}
                        position={[Math.cos(ang) * 0.6, 4.2, Math.sin(ang) * 0.6]}
                        rotation={[0.4, ang, 0]}
                      >
                        <boxGeometry args={[0.35, 0.05, 1.3]} />
                        <meshStandardMaterial color="#2D6A4F" roughness={0.7} />
                      </mesh>
                    ))}
                  </group>
                </group>
              ))}
            </group>
          ))}
        </>
      )}

      {/* Living Wedding Stage (Bride, Groom & Photographer) */}
      <WeddingStage
        centerZ={layout.stageCenterZ}
        width={layout.stageWidth}
        depth={layout.stageDepth}
        enableFlash={enableFlash}
        onShutter={onShutter}
      />

      {/* Standing Patio Heaters */}
      {heaters.map((h) => (
        <Heater key={h.id} position={[h.x, 0, h.z]} isFailed={failedHeaterIds.has(h.id)} />
      ))}

      {/* Entrance & Draughty Zone */}
      <Entrance
        entranceZ={layout.entranceZ}
        draughtyBounds={zones.ENTRANCE_DRAUGHTY}
        showColdOverlay={zoneLens === 'temperature'}
      />

      {/* Reserve Flex Tables Alcove */}
      <ReserveSection
        bounds={zones.RESERVE}
        hasActivatedFlex={activatedFlexIds.size > 0}
      />

      {/* Layer B Ambient Wedding Staff Waiters */}
      {showWaiters && (
        <>
          <Waiter id="WAITER_1" layout={layout} phaseOffset={0} />
          <Waiter id="WAITER_2" layout={layout} phaseOffset={11} />
        </>
      )}

      {/* Instanced Gold Chiavari Chairs & Place Settings (6 draw calls for entire hall) */}
      <InstancedChairsAndProps layout={layout} />

      {/* Instanced Dining Tables & Centerpieces (7 draw calls for all 44 tables) */}
      <InstancedTablesAndDecor
        layout={layout}
        metricsMap={metricsMap}
        diffsMap={diffsMap}
        selectedTableId={selectedTableId}
        activatedFlexIds={activatedFlexIds}
        isBattleBaseline={isBattleBaseline}
        zoneLens={zoneLens}
        onSelectTable={onSelectTable}
      />

      {/* Pure WebGL Zone Banners (zero React 19 Html portal unmount races) */}
      {showZoneBanners && (
        <group>
          <Text
            position={[zones.HEATED.centerX, 3.2, zones.HEATED.minZ + 1.0]}
            fontSize={0.55}
            color="#FFF9F2"
            outlineWidth={0.07}
            outlineColor="#520B20"
            anchorX="center"
            anchorY="middle"
            onClick={(e) => {
              e.stopPropagation();
              onSelectZone('HEATED');
            }}
          >
            Heated Indoor
          </Text>

          <Text
            position={[zones.MAIN_HALL.centerX, 2.8, zones.MAIN_HALL.centerZ]}
            fontSize={0.58}
            color="#FFF9F2"
            outlineWidth={0.07}
            outlineColor="#301D21"
            anchorX="center"
            anchorY="middle"
            onClick={(e) => {
              e.stopPropagation();
              onSelectZone('MAIN_HALL');
            }}
          >
            Main Hall
          </Text>

          <Text
            position={[zones.ENTRANCE_DRAUGHTY.centerX, 2.7, zones.ENTRANCE_DRAUGHTY.centerZ]}
            fontSize={0.44}
            color="#E0F2FE"
            outlineWidth={0.06}
            outlineColor="#1E3A5F"
            anchorX="center"
            anchorY="middle"
            onClick={(e) => {
              e.stopPropagation();
              onSelectZone('ENTRANCE_DRAUGHTY');
            }}
          >
            {`Near Entrance / Draughty\n(H3 · No elder seating)`}
          </Text>

          <Text
            position={[zones.RESERVE.centerX, 3.1, zones.RESERVE.minZ + 1.2]}
            fontSize={0.44}
            color={activatedFlexIds.size > 0 ? '#D1FAE5' : '#FFF9F2'}
            outlineWidth={0.06}
            outlineColor={activatedFlexIds.size > 0 ? '#065F46' : '#301D21'}
            anchorX="center"
            anchorY="middle"
            onClick={(e) => {
              e.stopPropagation();
              onSelectZone('RESERVE');
            }}
          >
            {`Reserve Flex Tables\n(${activatedFlexIds.size > 0 ? `${activatedFlexIds.size} Activated` : 'Inactive'})`}
          </Text>
        </group>
      )}
    </group>
  );
}
