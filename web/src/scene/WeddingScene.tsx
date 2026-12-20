import { useMemo, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { weddingAudio } from '../audio/WeddingAudioEngine';
import { GuestCharacter } from '../characters/GuestCharacter';
import { InstancedSeatedCrowd } from '../characters/InstancedSeatedCrowd';
import { partitionGuestLOD } from '../characters/premium/CharacterLODManager';
import { PremiumGuest } from '../characters/premium/PremiumGuest';
import { PerfProbe, type PerfSnapshot } from '../components/dev/PerfOverlay';
import type { SimulationPlan } from '../simulation/simulationAdapter';
import type { VenueLayout } from '../simulation/venueLayout';
import { simClock, useSimulationStore } from '../stores/simulationStore';
import type {
  CameraMode,
  CharacterQuality,
  DisruptionRequest,
  PresetId,
  QualityPreset,
  RepairResponse,
  VenueState,
  ViewMode,
  ZoneLensMode,
} from '../types';
import { computeTableDiffs, computeTableMetricsMap } from '../utils/metrics';
import { CameraController } from './CameraController';
import { MovementTrails } from './MovementTrails';
import { VenueLighting } from './VenueLighting';
import { WeddingVenue } from './WeddingVenue';

function SimulationTicker() {
  const syncUiTime = useSimulationStore((s) => s.syncUiTime);
  const setPlaying = useSimulationStore((s) => s.setPlaying);
  const accumRef = useRef(0);

  useFrame((_, delta) => {
    if (!simClock.isPlaying || simClock.duration <= 0) return;
    const dt = Math.min(delta, 0.05) * simClock.speed;
    simClock.timeSec += dt;
    if (simClock.timeSec >= simClock.duration) {
      simClock.timeSec = simClock.duration;
      simClock.isPlaying = false;
      setPlaying(false);
      syncUiTime(simClock.timeSec);
      return;
    }
    accumRef.current += delta;
    if (accumRef.current >= 0.066) {
      accumRef.current = 0;
      syncUiTime(simClock.timeSec);
    }
  });

  return null;
}

interface WeddingSceneProps {
  v1State: VenueState;
  layout: VenueLayout;
  preset: PresetId;
  plan: SimulationPlan;
  disruptionRequest: DisruptionRequest | null;
  response: RepairResponse | null;
  viewMode: ViewMode;
  cameraMode: CameraMode;
  zoneLens: ZoneLensMode;
  quality: QualityPreset;
  characterQuality?: CharacterQuality;
  showZoneBanners: boolean;
  selectedTableId: string | null;
  selectedGuestId: string | null;
  cinematicActive: boolean;
  isBattleBaseline?: boolean;
  isBattleMode?: boolean;
  enableFlash?: boolean;
  showPerf?: boolean;
  onPerfUpdate?: (snap: PerfSnapshot) => void;
  onSelectTable: (tableId: string) => void;
  onSelectGuest: (guestId: string) => void;
  onSelectZone: (zone: 'HEATED' | 'MAIN_HALL' | 'ENTRANCE_DRAUGHTY' | 'RESERVE') => void;
  onFinishCinematic: () => void;
  onUserInteract: () => void;
}

export function WeddingScene({
  v1State,
  layout,
  preset,
  plan,
  disruptionRequest,
  response,
  viewMode,
  cameraMode,
  zoneLens,
  quality,
  characterQuality = 'auto',
  showZoneBanners,
  selectedTableId,
  selectedGuestId,
  cinematicActive,
  isBattleBaseline = false,
  isBattleMode = false,
  enableFlash = true,
  showPerf = false,
  onPerfUpdate,
  onSelectTable,
  onSelectGuest,
  onSelectZone,
  onFinishCinematic,
  onUserInteract,
}: WeddingSceneProps) {
  const activeState = useMemo(() => {
    if (viewMode === 'quiet_repair' && response?.status === 'SOLVED' && response.quiet_repair.state) {
      return response.quiet_repair.state;
    }
    if (viewMode === 'baseline' && response?.full_resolve_baseline?.state) {
      return response.full_resolve_baseline.state;
    }
    return v1State;
  }, [response, v1State, viewMode]);

  const metricsMap = useMemo(() => computeTableMetricsMap(activeState), [activeState]);
  const diffsMap = useMemo(
    () => computeTableDiffs(v1State, activeState, response, viewMode),
    [activeState, response, v1State, viewMode],
  );
  const activatedFlexSet = useMemo(
    () => new Set(plan.activatedFlexTableIds),
    [plan.activatedFlexTableIds],
  );

  // Detect heater failure disruption (DOWNGRADE_TABLE_ZONE) when repair is active
  const failedHeaterIds = useMemo(() => {
    const set = new Set<string>();
    if (viewMode === 'v1' || !disruptionRequest) return set;
    const hasHeaterFailure = disruptionRequest.disruptions.some(
      (d) => d.type === 'DOWNGRADE_TABLE_ZONE',
    );
    if (hasHeaterFailure && layout.heaters.length > 0) {
      // Turn off the two heaters closest to the downgraded tables
      set.add(layout.heaters[layout.heaters.length - 1].id);
      if (layout.heaters.length > 1) {
        set.add(layout.heaters[layout.heaters.length - 2].id);
      }
    }
    return set;
  }, [disruptionRequest, layout.heaters, viewMode]);

  const dpr: [number, number] =
    quality === 'high' ? [1, 1.75] : quality === 'performance' ? [1, 1] : [1, 1.25];

  // Section 17: Hide movement trails in NATURAL VIEW; only show in Movement View or Battle Mode
  const showMovementTrails =
    (zoneLens === 'movement' || isBattleMode) &&
    plan.movedGuestCount + plan.newGuestCount > 0;

  const effectiveCharQuality: CharacterQuality = isBattleMode
    ? 'standard'
    : characterQuality;

  // Selective LOD partition: max 8 LOD 0, max 16 LOD 1, remaining ~380+ in LOD 2 InstancedMesh
  const lodPartition = useMemo(
    () =>
      partitionGuestLOD(plan.guests, {
        characterQuality: effectiveCharQuality,
        cameraMode,
        selectedGuestId,
        selectedTableId,
      }),
    [cameraMode, effectiveCharQuality, plan.guests, selectedGuestId, selectedTableId],
  );

  return (
    <Canvas
      shadows={quality === 'high'}
      dpr={dpr}
      gl={{
        antialias: quality !== 'performance',
        toneMapping: THREE.ACESFilmicToneMapping,
        toneMappingExposure: 1.02,
        powerPreference: 'default',
        failIfMajorPerformanceCaveat: false,
      }}
      onCreated={({ gl }) => {
        gl.domElement.addEventListener('webglcontextlost', (e) => {
          e.preventDefault();
        });
      }}
      camera={{ position: [11.5, 13.5, layout.entranceZ + 4.5], fov: 42, near: 0.3, far: 150 }}
      onPointerMissed={() => onSelectTable('')}
    >
      <SimulationTicker />
      {showPerf && onPerfUpdate && <PerfProbe onUpdate={onPerfUpdate} />}
      <VenueLighting
        hallWidth={layout.hallWidth}
        hallDepth={layout.hallDepth}
        stageCenterZ={layout.stageCenterZ}
        quality={quality}
        preset={preset}
      />
      <WeddingVenue
        layout={layout}
        preset={preset}
        metricsMap={metricsMap}
        diffsMap={diffsMap}
        selectedTableId={selectedTableId}
        activatedFlexIds={activatedFlexSet}
        failedHeaterIds={failedHeaterIds}
        zoneLens={zoneLens}
        showZoneBanners={showZoneBanners}
        isBattleBaseline={isBattleBaseline}
        showWaiters={!isBattleMode}
        enableFlash={enableFlash}
        onShutter={() => weddingAudio.playShutter()}
        onSelectTable={onSelectTable}
        onSelectZone={onSelectZone}
      />
      {showMovementTrails && (
        <MovementTrails
          plan={plan}
          accentColor={isBattleBaseline ? '#DC3545' : '#059669'}
        />
      )}
      {/* 8-draw-call InstancedMesh batch for all LOD 2 stationary seated guests */}
      <InstancedSeatedCrowd
        guests={lodPartition.instancedGuests}
        layout={layout}
        dimmed={zoneLens === 'movement'}
        onSelectGuest={onSelectGuest}
      />
      {/* Selective LOD 0/1 animated guests (never duplicates instanced guests) */}
      {lodPartition.activeGuests.map(({ record: rec, lod }) =>
        isBattleBaseline ? (
          <GuestCharacter
            key={rec.guest.guest_id}
            record={rec}
            layout={layout}
            isSelected={selectedGuestId === rec.guest.guest_id}
            zoneLens={zoneLens}
            quality={quality}
            onSelect={onSelectGuest}
          />
        ) : (
          <PremiumGuest
            key={rec.guest.guest_id}
            record={rec}
            lod={lod}
            layout={layout}
            isSelected={selectedGuestId === rec.guest.guest_id}
            zoneLens={zoneLens}
            quality={quality}
            characterQuality={effectiveCharQuality}
            onSelect={onSelectGuest}
          />
        ),
      )}
      <CameraController
        layout={layout}
        plan={plan}
        cameraMode={cameraMode}
        selectedTableId={selectedTableId}
        selectedGuestId={selectedGuestId}
        cinematicActive={cinematicActive}
        onFinishCinematic={onFinishCinematic}
        onUserInteract={onUserInteract}
      />
    </Canvas>
  );
}
