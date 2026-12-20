import { useEffect, useRef } from 'react';
import { OrbitControls } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import gsap from 'gsap';
import type * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { evaluateGuestAtTime, type SimulationPlan } from '../simulation/simulationAdapter';
import type { VenueLayout } from '../simulation/venueLayout';
import { simClock } from '../stores/simulationStore';
import type { CameraMode } from '../types';

interface CameraControllerProps {
  layout: VenueLayout;
  plan: SimulationPlan | null;
  cameraMode: CameraMode;
  selectedTableId: string | null;
  selectedGuestId: string | null;
  cinematicActive: boolean;
  onFinishCinematic: () => void;
  onUserInteract: () => void;
}

export function CameraController({
  layout,
  plan,
  cameraMode,
  selectedTableId,
  selectedGuestId,
  cinematicActive,
  onFinishCinematic,
  onUserInteract,
}: CameraControllerProps) {
  const controlsRef = useRef<OrbitControlsImpl>(null);
  const { camera } = useThree();
  const tweenRef = useRef<gsap.core.Tween | gsap.core.Timeline | null>(null);

  const centerZ = (layout.stageCenterZ + layout.entranceZ) / 2;

  // Cancel any GSAP camera tween when the user grabs the controls
  useEffect(() => {
    const controls = controlsRef.current;
    if (!controls) return;
    const handleStart = () => {
      if (tweenRef.current) {
        tweenRef.current.kill();
        tweenRef.current = null;
      }
      onUserInteract();
    };
    controls.addEventListener('start', handleStart);
    return () => {
      controls.removeEventListener('start', handleStart);
    };
  }, [onUserInteract]);

  // Cinematic 3.5-second intro or mode transitions
  useEffect(() => {
    const controls = controlsRef.current;
    if (!controls) return;

    if (tweenRef.current) {
      tweenRef.current.kill();
      tweenRef.current = null;
    }

    if (cameraMode === 'wedding_moments') {
      const firstTable = layout.tableList[0];
      const tx = firstTable?.x ?? -3.5;
      const tz = firstTable?.z ?? centerZ - 4;
      camera.position.set(tx + 2.8, 2.2, tz + 3.4);
      controls.target.set(tx, 1.0, tz);
      controls.update();

      const tl = gsap.timeline({
        onComplete: () => {
          onFinishCinematic();
        },
      });
      // 0-2.5s: Nearby dining guests conversing -> 2.5-4.5s: Cross-aisle waiter pass
      tl.to(camera.position, {
        x: 2.2,
        y: 2.3,
        z: layout.crossAisleZ + 3.2,
        duration: 2.5,
        ease: 'power1.inOut',
        onUpdate: () => controls.update(),
      });
      tl.to(
        controls.target,
        { x: 0, y: 1.1, z: layout.crossAisleZ, duration: 2.5, ease: 'power1.inOut' },
        0,
      );
      // 4.5-7.5s: Reveal Bride & Groom + Photographer flash
      tl.to(camera.position, {
        x: -1.4,
        y: 2.2,
        z: layout.stageCenterZ + layout.stageDepth / 2 + 3.8,
        duration: 3.0,
        ease: 'power1.inOut',
        onUpdate: () => controls.update(),
      });
      tl.to(
        controls.target,
        { x: 0, y: 1.5, z: layout.stageCenterZ + 0.3, duration: 3.0, ease: 'power1.inOut' },
        2.5,
      );
      // 7.5-9.5s: Transition to Grand Ballroom overview
      tl.to(camera.position, {
        x: 11.5,
        y: 13.5,
        z: layout.entranceZ + 4.5,
        duration: 2.0,
        ease: 'power2.inOut',
        onUpdate: () => controls.update(),
      });
      tl.to(
        controls.target,
        { x: 0, y: 0.6, z: centerZ - 0.8, duration: 2.0, ease: 'power2.inOut' },
        5.5,
      );
      tweenRef.current = tl;
      return () => {
        tl.kill();
      };
    }

    if (cinematicActive || cameraMode === 'cinematic') {
      // Start INSIDE entrance arch (z = entranceZ - 1.2) so marigold beam never occludes camera
      camera.position.set(0, 2.2, layout.entranceZ - 1.2);
      controls.target.set(0, 1.4, layout.stageCenterZ + 2);
      controls.update();

      const tl = gsap.timeline({
        onComplete: () => {
          onFinishCinematic();
        },
      });
      // 0-2.2s: Glide beside dining guests
      tl.to(camera.position, {
        x: 2.0,
        y: 2.8,
        z: centerZ + 1.5,
        duration: 2.2,
        ease: 'power1.inOut',
        onUpdate: () => controls.update(),
      });
      // 2.2-4.6s: Reveal Bride & Groom on stage
      tl.to(camera.position, {
        x: -2.2,
        y: 2.6,
        z: layout.stageCenterZ + layout.stageDepth / 2 + 4.4,
        duration: 2.4,
        ease: 'power1.inOut',
        onUpdate: () => controls.update(),
      });
      tl.to(
        controls.target,
        {
          x: 0,
          y: 1.5,
          z: layout.stageCenterZ + 0.3,
          duration: 2.4,
          ease: 'power1.inOut',
        },
        2.2,
      );
      // 4.6-6.8s: Rise into tight Grand Ballroom overview (fills 85-90% viewport)
      tl.to(camera.position, {
        x: 11.5,
        y: 13.5,
        z: layout.entranceZ + 4.5,
        duration: 2.2,
        ease: 'power2.inOut',
        onUpdate: () => controls.update(),
      });
      tl.to(
        controls.target,
        {
          x: 0,
          y: 0.6,
          z: centerZ - 0.8,
          duration: 2.2,
          ease: 'power2.inOut',
        },
        4.6,
      );
      tweenRef.current = tl;
      return () => {
        tl.kill();
      };
    }

    let targetPos: [number, number, number] = [11.5, 13.5, layout.entranceZ + 4.5];
    let targetLook: [number, number, number] = [0, 0.6, centerZ - 0.8];

    switch (cameraMode) {
      case 'isometric':
        targetPos = [11.5, 13.5, layout.entranceZ + 4.5];
        targetLook = [0, 0.6, centerZ - 0.8];
        break;
      case 'top_down':
        targetPos = [0, Math.max(26, layout.hallDepth * 1.1), centerZ + 0.5];
        targetLook = [0, 0, centerZ];
        break;
      case 'wedding_entrance':
        targetPos = [0, 2.4, layout.entranceZ + 5.2];
        targetLook = [0, 1.4, centerZ];
        break;
      case 'stage_camera':
        targetPos = [0, 3.6, layout.stageCenterZ + layout.stageDepth / 2 + 7.5];
        targetLook = [0, 1.6, layout.stageCenterZ];
        break;
      case 'bride_groom':
        targetPos = [1.1, 2.1, layout.stageCenterZ + layout.stageDepth / 2 + 2.8];
        targetLook = [0, 1.55, layout.stageCenterZ + 0.3];
        break;
      case 'photographer_view':
        targetPos = [0.2, 1.55, layout.stageCenterZ + layout.stageDepth / 2 + 2.0];
        targetLook = [0, 1.65, layout.stageCenterZ + 0.3];
        break;
      case 'guest_eye_level':
        targetPos = [1.4, 1.55, centerZ + 3.2];
        targetLook = [0, 1.35, layout.stageCenterZ + 1.5];
        break;
      case 'zone_heated':
        targetPos = [0, 9.5, layout.zones.HEATED.maxZ + 8];
        targetLook = [layout.zones.HEATED.centerX, 1.0, layout.zones.HEATED.centerZ - 1.5];
        break;
      case 'zone_main':
        targetPos = [0, 14, layout.zones.MAIN_HALL.maxZ + 9];
        targetLook = [layout.zones.MAIN_HALL.centerX, 0.5, layout.zones.MAIN_HALL.centerZ];
        break;
      case 'zone_entrance':
        targetPos = [-6, 8, layout.entranceZ + 7];
        targetLook = [
          layout.zones.ENTRANCE_DRAUGHTY.centerX,
          0.8,
          layout.zones.ENTRANCE_DRAUGHTY.centerZ,
        ];
        break;
      case 'zone_reserve':
        targetPos = [8, 8.5, layout.entranceZ + 7];
        targetLook = [layout.zones.RESERVE.centerX, 0.8, layout.zones.RESERVE.centerZ];
        break;
      case 'table_inspect': {
        const tl = selectedTableId ? layout.tables[selectedTableId] : undefined;
        if (tl) {
          targetPos = [tl.x + 4.2, 4.2, tl.z + 5.2];
          targetLook = [tl.x, 0.8, tl.z];
        }
        break;
      }
      case 'guest_follow': {
        const gRec = selectedGuestId ? plan?.guestsById[selectedGuestId] : undefined;
        if (gRec) {
          const pose = evaluateGuestAtTime(gRec, layout, simClock.timeSec);
          targetPos = [pose.x + 3.5, 4.0, pose.z + 4.5];
          targetLook = [pose.x, 1.0, pose.z];
        }
        break;
      }
    }

    const tl = gsap.timeline();
    tl.to(camera.position, {
      x: targetPos[0],
      y: targetPos[1],
      z: targetPos[2],
      duration: 1.0,
      ease: 'power2.out',
      onUpdate: () => controls.update(),
    });
    tl.to(
      controls.target,
      {
        x: targetLook[0],
        y: targetLook[1],
        z: targetLook[2],
        duration: 1.0,
        ease: 'power2.out',
      },
      0,
    );
    tweenRef.current = tl;

    return () => {
      tl.kill();
    };
  }, [camera, cameraMode, centerZ, cinematicActive, layout, onFinishCinematic, plan, selectedGuestId, selectedTableId]);

  // Smoothly follow guest when in guest_follow mode
  useFrame(() => {
    if (cameraMode !== 'guest_follow' || !selectedGuestId || !plan || !controlsRef.current) return;
    const rec = plan.guestsById[selectedGuestId];
    if (!rec) return;
    const pose = evaluateGuestAtTime(rec, layout, simClock.timeSec);
    controlsRef.current.target.lerp(
      { x: pose.x, y: 1.0, z: pose.z } as THREE.Vector3,
      0.12,
    );
    controlsRef.current.update();
  });

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enableDamping
      dampingFactor={0.08}
      minDistance={3.5}
      maxDistance={58}
      minPolarAngle={0.12}
      maxPolarAngle={Math.PI / 2 - 0.06}
    />
  );
}
