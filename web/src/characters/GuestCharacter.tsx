import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { evaluateGuestAtTime, type SimGuestRecord } from '../simulation/simulationAdapter';
import type { VenueLayout } from '../simulation/venueLayout';
import { simClock } from '../stores/simulationStore';
import type { QualityPreset, ZoneLensMode } from '../types';

// Shared module-level geometries so 400 characters reuse GPU buffers efficiently
const GEO = {
  shadowDisc: new THREE.CircleGeometry(0.28, 16),
  head: new THREE.SphereGeometry(0.112, 14, 12),
  nose: new THREE.ConeGeometry(0.016, 0.036, 6),
  ear: new THREE.SphereGeometry(0.022, 6, 6),
  brow: new THREE.BoxGeometry(0.032, 0.008, 0.01),
  hairCap: new THREE.SphereGeometry(0.119, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.58),
  bun: new THREE.SphereGeometry(0.055, 8, 8),
  turban: new THREE.TorusGeometry(0.114, 0.044, 8, 16),
  eye: new THREE.SphereGeometry(0.013, 6, 6),
  neck: new THREE.CylinderGeometry(0.038, 0.044, 0.08, 8),
  necklace: new THREE.TorusGeometry(0.075, 0.012, 6, 12),
  torso: new THREE.CylinderGeometry(0.135, 0.112, 0.42, 12),
  skirt: new THREE.CylinderGeometry(0.12, 0.24, 0.48, 14),
  dupatta: new THREE.BoxGeometry(0.075, 0.48, 0.25),
  upperArm: new THREE.CylinderGeometry(0.038, 0.033, 0.24, 8),
  foreArm: new THREE.CylinderGeometry(0.031, 0.025, 0.22, 8),
  hand: new THREE.SphereGeometry(0.03, 6, 6),
  thigh: new THREE.CylinderGeometry(0.052, 0.044, 0.34, 8),
  shin: new THREE.CylinderGeometry(0.042, 0.034, 0.34, 8),
  foot: new THREE.BoxGeometry(0.075, 0.045, 0.15),
  wcSeat: new THREE.BoxGeometry(0.42, 0.05, 0.42),
  wcBack: new THREE.BoxGeometry(0.42, 0.44, 0.05),
  wcWheel: new THREE.TorusGeometry(0.26, 0.024, 8, 20),
  wcCaster: new THREE.CylinderGeometry(0.065, 0.065, 0.03, 10),
  wcArm: new THREE.BoxGeometry(0.04, 0.04, 0.36),
};

type AmbientRole = 'speaker' | 'listener' | 'diner' | 'drinker' | 'stage_watcher';

interface GuestCharacterProps {
  record: SimGuestRecord;
  layout: VenueLayout;
  isSelected: boolean;
  zoneLens: ZoneLensMode;
  quality: QualityPreset;
  onSelect: (guestId: string) => void;
}

export function GuestCharacter({
  record,
  layout,
  isSelected,
  zoneLens,
  quality,
  onSelect,
}: GuestCharacterProps) {
  const rootRef = useRef<THREE.Group>(null);
  const bodyRef = useRef<THREE.Group>(null);
  const headRef = useRef<THREE.Group>(null);
  const leftArmRef = useRef<THREE.Group>(null);
  const rightArmRef = useRef<THREE.Group>(null);
  const leftThighRef = useRef<THREE.Group>(null);
  const rightThighRef = useRef<THREE.Group>(null);
  const leftShinRef = useRef<THREE.Group>(null);
  const rightShinRef = useRef<THREE.Group>(null);
  const leftWheelRef = useRef<THREE.Mesh>(null);
  const rightWheelRef = useRef<THREE.Mesh>(null);
  const frameCounter = useRef(0);

  const { guest, appearance, status } = record;
  const isMovingType = status === 'MOVE' || status === 'SEAT_NEW';
  const dimmed = zoneLens === 'movement' && !isMovingType && !isSelected;
  const opacity = dimmed ? 0.42 : 1;

  // Deterministic ambient social role per guest
  const roles: AmbientRole[] = ['speaker', 'listener', 'diner', 'drinker', 'stage_watcher'];
  const ambientRole = roles[Math.floor(appearance.idlePhaseOffset * 10) % roles.length];

  useFrame(({ clock }) => {
    const root = rootRef.current;
    if (!root) return;

    frameCounter.current += 1;
    if (!isMovingType && !isSelected && quality !== 'high' && frameCounter.current % 3 !== 0) {
      return;
    }

    const pose = evaluateGuestAtTime(record, layout, simClock.timeSec);
    root.visible = pose.visible;
    if (!pose.visible) return;

    root.position.set(pose.x, 0, pose.z);
    root.rotation.y = pose.yaw;

    const sit = pose.sitBlend;
    const t = clock.elapsedTime + appearance.idlePhaseOffset;
    const isIdle = pose.animState === 'SEATED_IDLE' || pose.animState === 'SEATED_FINAL';

    if (bodyRef.current) {
      const walkBounce = pose.animState === 'WALK' ? Math.abs(Math.sin(pose.walkCyclePhase)) * 0.035 : 0;
      const breath = Math.sin(t * 1.8) * 0.008;
      bodyRef.current.position.y = (0.72 - sit * 0.24 + walkBounce + breath) * appearance.heightScale;

      const lean =
        pose.animState === 'STAND_UP' || pose.animState === 'SIT_DOWN'
          ? Math.sin(sit * Math.PI) * 0.24
          : isIdle && ambientRole === 'diner'
            ? Math.max(0, Math.sin(t * 0.6)) * 0.08
            : 0;
      bodyRef.current.rotation.x = lean;

      // Subtle conversational torso turn toward table neighbor
      bodyRef.current.rotation.y =
        isIdle && (ambientRole === 'speaker' || ambientRole === 'listener')
          ? Math.sin(t * 0.35) * 0.14
          : 0;
    }

    if (headRef.current) {
      if (isIdle) {
        if (ambientRole === 'listener') {
          headRef.current.rotation.x = Math.sin(t * 2.2) * 0.09;
          headRef.current.rotation.y = 0.25 * Math.sin(t * 0.4);
        } else if (ambientRole === 'speaker') {
          headRef.current.rotation.y = Math.sin(t * 0.9) * 0.28;
          headRef.current.rotation.x = Math.sin(t * 1.5) * 0.05;
        } else if (ambientRole === 'stage_watcher') {
          headRef.current.rotation.y = Math.sin(t * 0.3) * 0.35;
          headRef.current.rotation.x = -0.04;
        } else {
          headRef.current.rotation.y = Math.sin(t * 0.5) * 0.16;
          headRef.current.rotation.x = 0.08;
        }
      } else {
        headRef.current.rotation.set(0, 0, 0);
      }
    }

    if (guest.is_wheelchair) {
      if (leftThighRef.current && rightThighRef.current) {
        leftThighRef.current.rotation.x = -1.45;
        rightThighRef.current.rotation.x = -1.45;
      }
      if (leftShinRef.current && rightShinRef.current) {
        leftShinRef.current.rotation.x = 1.45;
        rightShinRef.current.rotation.x = 1.45;
      }
      if (leftWheelRef.current && rightWheelRef.current) {
        leftWheelRef.current.rotation.z = -pose.walkCyclePhase * 0.8;
        rightWheelRef.current.rotation.z = -pose.walkCyclePhase * 0.8;
      }
    } else if (pose.animState === 'WALK') {
      const stride = Math.sin(pose.walkCyclePhase) * 0.55;
      if (leftThighRef.current && rightThighRef.current) {
        leftThighRef.current.rotation.x = stride;
        rightThighRef.current.rotation.x = -stride;
      }
      if (leftShinRef.current && rightShinRef.current) {
        leftShinRef.current.rotation.x = Math.max(0, -stride * 0.82);
        rightShinRef.current.rotation.x = Math.max(0, stride * 0.82);
      }
      if (leftArmRef.current && rightArmRef.current) {
        leftArmRef.current.rotation.x = -stride * 0.65;
        rightArmRef.current.rotation.x = stride * 0.65;
        leftArmRef.current.rotation.z = 0;
        rightArmRef.current.rotation.z = 0;
      }
    } else {
      const hipAngle = -1.48 * sit;
      const kneeAngle = 1.48 * sit;
      if (leftThighRef.current && rightThighRef.current) {
        leftThighRef.current.rotation.x = hipAngle;
        rightThighRef.current.rotation.x = hipAngle;
      }
      if (leftShinRef.current && rightShinRef.current) {
        leftShinRef.current.rotation.x = kneeAngle;
        rightShinRef.current.rotation.x = kneeAngle;
      }

      // Ambient hand gestures while seated (talking, eating, drinking)
      if (leftArmRef.current && rightArmRef.current) {
        if (isIdle && ambientRole === 'speaker') {
          const gesture = Math.max(0, Math.sin(t * 2.6)) * 0.38;
          leftArmRef.current.rotation.x = -0.4 - gesture * 0.5;
          rightArmRef.current.rotation.x = -0.4 - gesture;
          rightArmRef.current.rotation.z = -gesture * 0.25;
        } else if (isIdle && ambientRole === 'drinker') {
          const sip = Math.max(0, Math.sin(t * 0.55));
          rightArmRef.current.rotation.x = -0.35 - sip * 0.75;
          leftArmRef.current.rotation.x = -0.35;
        } else if (isIdle && ambientRole === 'diner') {
          const eat = Math.max(0, Math.sin(t * 1.4)) * 0.35;
          rightArmRef.current.rotation.x = -0.45 - eat;
          leftArmRef.current.rotation.x = -0.35;
        } else {
          leftArmRef.current.rotation.x = -0.35 * sit;
          rightArmRef.current.rotation.x = -0.35 * sit;
          rightArmRef.current.rotation.z = 0;
        }
      }
    }
  });

  const isSkirtWearer =
    appearance.archetype === 'female_saree' ||
    appearance.archetype === 'female_lehenga' ||
    appearance.archetype === 'female_anarkali' ||
    appearance.archetype === 'elder_female';

  // High-detail facial features only on moving, selected, or High-quality characters
  const highDetail = isMovingType || isSelected || quality === 'high';

  return (
    <group
      ref={rootRef}
      onClick={(e) => {
        e.stopPropagation();
        onSelect(guest.guest_id);
      }}
    >
      {/* Ground Contact Shadow Disc so characters are always visually grounded */}
      <mesh position={[0, 0.012, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <primitive object={GEO.shadowDisc} attach="geometry" />
        <meshBasicMaterial color="#2A1812" transparent opacity={0.22} />
      </mesh>

      {/* Selection / Movement Highlight Ring (never shown permanently in Natural View) */}
      {(isSelected || (zoneLens === 'movement' && isMovingType)) && (
        <mesh position={[0, 0.03, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.32, 0.42, 20]} />
          <meshBasicMaterial
            color={isSelected ? '#C8A45C' : '#059669'}
            transparent
            opacity={0.92}
          />
        </mesh>
      )}

      {/* Detailed Wheelchair Assembly */}
      {guest.is_wheelchair && (
        <group position={[0, 0, 0]}>
          <mesh geometry={GEO.wcSeat} position={[0, 0.43, 0]} castShadow>
            <meshStandardMaterial color="#1F2937" roughness={0.65} />
          </mesh>
          <mesh geometry={GEO.wcBack} position={[0, 0.67, -0.19]} castShadow>
            <meshStandardMaterial color="#1F2937" roughness={0.65} />
          </mesh>
          {[-0.22, 0.22].map((ax, i) => (
            <mesh key={i} geometry={GEO.wcArm} position={[ax, 0.58, -0.02]}>
              <meshStandardMaterial color="#374151" roughness={0.5} />
            </mesh>
          ))}
          <mesh
            ref={leftWheelRef}
            geometry={GEO.wcWheel}
            position={[-0.25, 0.26, -0.06]}
            rotation={[0, Math.PI / 2, 0]}
            castShadow
          >
            <meshStandardMaterial color="#9CA3AF" metalness={0.78} roughness={0.28} />
          </mesh>
          <mesh
            ref={rightWheelRef}
            geometry={GEO.wcWheel}
            position={[0.25, 0.26, -0.06]}
            rotation={[0, Math.PI / 2, 0]}
            castShadow
          >
            <meshStandardMaterial color="#9CA3AF" metalness={0.78} roughness={0.28} />
          </mesh>
          {[-0.18, 0.18].map((cx, i) => (
            <mesh
              key={i}
              geometry={GEO.wcCaster}
              position={[cx, 0.065, 0.19]}
              rotation={[0, 0, Math.PI / 2]}
            >
              <meshStandardMaterial color="#374151" roughness={0.5} />
            </mesh>
          ))}
        </group>
      )}

      {/* Articulated Human Body */}
      <group ref={bodyRef} position={[0, 0.48, 0]} scale={appearance.heightScale}>
        <mesh geometry={GEO.torso} position={[0, 0.22, 0]} castShadow>
          <meshStandardMaterial
            color={appearance.primaryColor}
            roughness={0.6}
            transparent={dimmed}
            opacity={opacity}
          />
        </mesh>

        {appearance.gender === 'female' && (
          <mesh geometry={GEO.necklace} position={[0, 0.4, 0.04]} rotation={[0.6, 0, 0]}>
            <meshStandardMaterial color="#EAB308" metalness={0.85} roughness={0.2} />
          </mesh>
        )}

        {appearance.hasDupatta && (
          <mesh geometry={GEO.dupatta} position={[0.07, 0.22, 0.02]} rotation={[0, 0, 0.28]}>
            <meshStandardMaterial
              color={appearance.accentColor}
              roughness={0.45}
              metalness={0.25}
              transparent={dimmed}
              opacity={opacity}
            />
          </mesh>
        )}

        {isSkirtWearer && (
          <mesh geometry={GEO.skirt} position={[0, -0.05, 0.04]} castShadow>
            <meshStandardMaterial
              color={appearance.primaryColor}
              roughness={0.68}
              transparent={dimmed}
              opacity={opacity}
            />
          </mesh>
        )}

        {/* Sculpted Head with Facial Geometry */}
        <group ref={headRef} position={[0, 0.47, 0]}>
          <mesh geometry={GEO.head} position={[0, 0.06, 0]}>
            <meshStandardMaterial
              color={appearance.skinColor}
              roughness={0.55}
              transparent={dimmed}
              opacity={opacity}
            />
          </mesh>
          {highDetail && (
            <>
              <mesh geometry={GEO.neck} position={[0, -0.04, 0]}>
                <meshStandardMaterial color={appearance.skinColor} roughness={0.58} />
              </mesh>
              <mesh geometry={GEO.nose} position={[0, 0.055, 0.112]} rotation={[Math.PI / 2, 0, 0]}>
                <meshStandardMaterial color={appearance.skinColor} roughness={0.58} />
              </mesh>
              {[-0.11, 0.11].map((ex, i) => (
                <mesh key={i} geometry={GEO.ear} position={[ex, 0.055, 0]}>
                  <meshStandardMaterial color={appearance.skinColor} roughness={0.58} />
                </mesh>
              ))}
              {[-0.038, 0.038].map((ex, i) => (
                <group key={i}>
                  <mesh geometry={GEO.eye} position={[ex, 0.072, 0.1]}>
                    <meshStandardMaterial color="#1F1614" />
                  </mesh>
                  <mesh geometry={GEO.brow} position={[ex, 0.095, 0.102]}>
                    <meshStandardMaterial color={appearance.hairColor} />
                  </mesh>
                </group>
              ))}
            </>
          )}
          <mesh geometry={GEO.hairCap} position={[0, 0.075, -0.01]}>
            <meshStandardMaterial color={appearance.hairColor} roughness={0.75} />
          </mesh>
          {appearance.gender === 'female' && (
            <mesh geometry={GEO.bun} position={[0, 0.06, -0.12]}>
              <meshStandardMaterial color={appearance.hairColor} roughness={0.75} />
            </mesh>
          )}
          {appearance.hasTurban && (
            <mesh
              geometry={GEO.turban}
              position={[0, 0.12, 0]}
              rotation={[Math.PI / 2 - 0.15, 0, 0]}
            >
              <meshStandardMaterial color={appearance.accentColor} roughness={0.52} />
            </mesh>
          )}
        </group>

        {/* Arms */}
        <group ref={leftArmRef} position={[-0.165, 0.38, 0]}>
          <mesh geometry={GEO.upperArm} position={[0, -0.11, 0]} castShadow>
            <meshStandardMaterial color={appearance.primaryColor} roughness={0.62} />
          </mesh>
          <mesh geometry={GEO.foreArm} position={[0, -0.31, 0.05]} rotation={[-0.3, 0, 0]}>
            <meshStandardMaterial color={appearance.skinColor} roughness={0.58} />
          </mesh>
          <mesh geometry={GEO.hand} position={[0, -0.42, 0.08]}>
            <meshStandardMaterial color={appearance.skinColor} roughness={0.58} />
          </mesh>
        </group>

        <group ref={rightArmRef} position={[0.165, 0.38, 0]}>
          <mesh geometry={GEO.upperArm} position={[0, -0.11, 0]} castShadow>
            <meshStandardMaterial color={appearance.primaryColor} roughness={0.62} />
          </mesh>
          <mesh geometry={GEO.foreArm} position={[0, -0.31, 0.05]} rotation={[-0.3, 0, 0]}>
            <meshStandardMaterial color={appearance.skinColor} roughness={0.58} />
          </mesh>
          <mesh geometry={GEO.hand} position={[0, -0.42, 0.08]}>
            <meshStandardMaterial color={appearance.skinColor} roughness={0.58} />
          </mesh>
        </group>

        {/* Legs */}
        <group ref={leftThighRef} position={[-0.065, 0.0, 0]}>
          <mesh geometry={GEO.thigh} position={[0, -0.16, 0]}>
            <meshStandardMaterial
              color={isSkirtWearer ? appearance.primaryColor : '#EAE0D2'}
              roughness={0.68}
            />
          </mesh>
          <group ref={leftShinRef} position={[0, -0.32, 0]}>
            <mesh geometry={GEO.shin} position={[0, -0.16, 0]}>
              <meshStandardMaterial
                color={isSkirtWearer ? appearance.skinColor : '#EAE0D2'}
                roughness={0.68}
              />
            </mesh>
            <mesh geometry={GEO.foot} position={[0, -0.33, 0.04]}>
              <meshStandardMaterial color="#4A2E20" roughness={0.55} />
            </mesh>
          </group>
        </group>

        <group ref={rightThighRef} position={[0.065, 0.0, 0]}>
          <mesh geometry={GEO.thigh} position={[0, -0.16, 0]}>
            <meshStandardMaterial
              color={isSkirtWearer ? appearance.primaryColor : '#EAE0D2'}
              roughness={0.68}
            />
          </mesh>
          <group ref={rightShinRef} position={[0, -0.32, 0]}>
            <mesh geometry={GEO.shin} position={[0, -0.16, 0]}>
              <meshStandardMaterial
                color={isSkirtWearer ? appearance.skinColor : '#EAE0D2'}
                roughness={0.68}
              />
            </mesh>
            <mesh geometry={GEO.foot} position={[0, -0.33, 0.04]}>
              <meshStandardMaterial color="#4A2E20" roughness={0.55} />
            </mesh>
          </group>
        </group>
      </group>
    </group>
  );
}
