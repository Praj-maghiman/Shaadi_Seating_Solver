import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { SimGuestRecord } from '../simulation/simulationAdapter';
import type { VenueLayout } from '../simulation/venueLayout';

interface InstancedSeatedCrowdProps {
  guests: SimGuestRecord[];
  layout: VenueLayout;
  dimmed: boolean;
  onSelectGuest: (guestId: string) => void;
}

/**
 * Renders all LOD-2 stationary seated guests
 * using 8 THREE.InstancedMesh draw calls instead of ~5,600 individual meshes.
 */
export function InstancedSeatedCrowd({
  guests,
  layout,
  dimmed,
  onSelectGuest,
}: InstancedSeatedCrowdProps) {
  const shadowRef = useRef<THREE.InstancedMesh>(null);
  const lowerRef = useRef<THREE.InstancedMesh>(null);
  const torsoRef = useRef<THREE.InstancedMesh>(null);
  const headRef = useRef<THREE.InstancedMesh>(null);
  const hairRef = useRef<THREE.InstancedMesh>(null);
  const skirtRef = useRef<THREE.InstancedMesh>(null);
  const dupattaRef = useRef<THREE.InstancedMesh>(null);
  const wcRef = useRef<THREE.InstancedMesh>(null);

  const instancedGuests = guests;

  // Pre-baked merged geometries in character-local space (seated pose)
  const geos = useMemo(() => {
    const shadow = new THREE.CircleGeometry(0.28, 12);
    shadow.rotateX(-Math.PI / 2);
    shadow.translate(0, 0.012, 0);

    // Baked seated lower body (thighs horizontal + shins vertical + shoes)
    const lThigh = new THREE.CylinderGeometry(0.052, 0.044, 0.34, 7);
    lThigh.rotateX(-1.48);
    lThigh.translate(-0.065, 0.45, 0.14);

    const rThigh = new THREE.CylinderGeometry(0.052, 0.044, 0.34, 7);
    rThigh.rotateX(-1.48);
    rThigh.translate(0.065, 0.45, 0.14);

    const lShin = new THREE.CylinderGeometry(0.042, 0.034, 0.34, 7);
    lShin.translate(-0.065, 0.25, 0.29);

    const rShin = new THREE.CylinderGeometry(0.042, 0.034, 0.34, 7);
    rShin.translate(0.065, 0.25, 0.29);

    const lFoot = new THREE.BoxGeometry(0.075, 0.045, 0.15);
    lFoot.translate(-0.065, 0.07, 0.33);

    const rFoot = new THREE.BoxGeometry(0.075, 0.045, 0.15);
    rFoot.translate(0.065, 0.07, 0.33);

    const lowerBody = mergeGeometries([lThigh, rThigh, lShin, rShin, lFoot, rFoot]);

    // Merged torso + relaxed seated arms
    const torso = new THREE.CylinderGeometry(0.135, 0.112, 0.42, 10);
    torso.translate(0, 0.7, 0);
    const lArm = new THREE.CylinderGeometry(0.038, 0.03, 0.38, 6);
    lArm.rotateX(-0.4);
    lArm.translate(-0.165, 0.7, 0.06);
    const rArm = new THREE.CylinderGeometry(0.038, 0.03, 0.38, 6);
    rArm.rotateX(-0.4);
    rArm.translate(0.165, 0.7, 0.06);
    const upperBody = mergeGeometries([torso, lArm, rArm]);

    const head = new THREE.SphereGeometry(0.112, 10, 8);
    head.translate(0, 1.01, 0);

    const hair = new THREE.SphereGeometry(0.12, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.58);
    hair.translate(0, 1.025, -0.01);

    const skirt = new THREE.CylinderGeometry(0.12, 0.24, 0.46, 10);
    skirt.translate(0, 0.42, 0.04);

    const dupatta = new THREE.BoxGeometry(0.075, 0.48, 0.25);
    dupatta.rotateZ(0.28);
    dupatta.translate(0.07, 0.7, 0.02);

    // Merged wheelchair assembly
    const wcSeat = new THREE.BoxGeometry(0.42, 0.05, 0.42);
    wcSeat.translate(0, 0.43, 0);
    const wcBack = new THREE.BoxGeometry(0.42, 0.44, 0.05);
    wcBack.translate(0, 0.67, -0.19);
    const wcL = new THREE.TorusGeometry(0.26, 0.024, 6, 16);
    wcL.rotateY(Math.PI / 2);
    wcL.translate(-0.25, 0.26, -0.06);
    const wcR = new THREE.TorusGeometry(0.26, 0.024, 6, 16);
    wcR.rotateY(Math.PI / 2);
    wcR.translate(0.25, 0.26, -0.06);
    const wheelchair = mergeGeometries([wcSeat, wcBack, wcL, wcR]);

    return { shadow, lowerBody, upperBody, head, hair, skirt, dupatta, wheelchair };
  }, []);

  useLayoutEffect(() => {
    const count = instancedGuests.length;
    if (count === 0) return;

    const dummy = new THREE.Object3D();
    const zeroDummy = new THREE.Object3D();
    zeroDummy.scale.set(0, 0, 0);
    zeroDummy.updateMatrix();
    const col = new THREE.Color();

    instancedGuests.forEach((rec, i) => {
      const chair =
        rec.v1TableId && rec.v1ChairIndex !== null
          ? layout.tables[rec.v1TableId]?.chairs[rec.v1ChairIndex]
          : undefined;
      const x = chair?.x ?? 0;
      const z = chair?.z ?? 0;
      const yaw = chair?.yaw ?? 0;
      const s = rec.appearance.heightScale;

      dummy.position.set(x, 0, z);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(s, s, s);
      dummy.updateMatrix();

      shadowRef.current?.setMatrixAt(i, dummy.matrix);
      lowerRef.current?.setMatrixAt(i, dummy.matrix);
      torsoRef.current?.setMatrixAt(i, dummy.matrix);
      headRef.current?.setMatrixAt(i, dummy.matrix);
      hairRef.current?.setMatrixAt(i, dummy.matrix);

      const isSkirt =
        rec.appearance.archetype === 'female_saree' ||
        rec.appearance.archetype === 'female_lehenga' ||
        rec.appearance.archetype === 'female_anarkali' ||
        rec.appearance.archetype === 'elder_female';

      skirtRef.current?.setMatrixAt(i, isSkirt ? dummy.matrix : zeroDummy.matrix);
      dupattaRef.current?.setMatrixAt(i, rec.appearance.hasDupatta ? dummy.matrix : zeroDummy.matrix);
      wcRef.current?.setMatrixAt(i, rec.guest.is_wheelchair ? dummy.matrix : zeroDummy.matrix);

      // Per-instance deterministic colors
      col.set(isSkirt ? rec.appearance.primaryColor : '#EAE0D2');
      lowerRef.current?.setColorAt(i, col);

      col.set(rec.appearance.primaryColor);
      torsoRef.current?.setColorAt(i, col);
      skirtRef.current?.setColorAt(i, col);

      col.set(rec.appearance.skinColor);
      headRef.current?.setColorAt(i, col);

      col.set(rec.appearance.hairColor);
      hairRef.current?.setColorAt(i, col);

      col.set(rec.appearance.accentColor);
      dupattaRef.current?.setColorAt(i, col);
    });

    [shadowRef, lowerRef, torsoRef, headRef, hairRef, skirtRef, dupattaRef, wcRef].forEach((r) => {
      if (r.current) {
        r.current.count = count;
        r.current.instanceMatrix.needsUpdate = true;
        if (r.current.instanceColor) r.current.instanceColor.needsUpdate = true;
      }
    });
  }, [instancedGuests, layout]);

  if (instancedGuests.length === 0) return null;
  const maxInstances = Math.max(500, instancedGuests.length);
  const opacity = dimmed ? 0.42 : 1;

  const handleClick = (e: { stopPropagation: () => void; instanceId?: number }) => {
    e.stopPropagation();
    if (e.instanceId !== undefined && instancedGuests[e.instanceId]) {
      onSelectGuest(instancedGuests[e.instanceId].guest.guest_id);
    }
  };

  return (
    <group>
      <instancedMesh ref={shadowRef} args={[geos.shadow, undefined, maxInstances]}>
        <meshBasicMaterial color="#2A1812" transparent opacity={0.2} />
      </instancedMesh>

      <instancedMesh ref={lowerRef} args={[geos.lowerBody, undefined, maxInstances]} onClick={handleClick}>
        <meshStandardMaterial roughness={0.75} metalness={0.0} transparent={dimmed} opacity={opacity} />
      </instancedMesh>

      <instancedMesh ref={torsoRef} args={[geos.upperBody, undefined, maxInstances]} onClick={handleClick}>
        <meshStandardMaterial roughness={0.68} metalness={0.0} transparent={dimmed} opacity={opacity} />
      </instancedMesh>

      <instancedMesh ref={headRef} args={[geos.head, undefined, maxInstances]} onClick={handleClick}>
        <meshStandardMaterial roughness={0.6} metalness={0.0} transparent={dimmed} opacity={opacity} />
      </instancedMesh>

      <instancedMesh ref={hairRef} args={[geos.hair, undefined, maxInstances]} onClick={handleClick}>
        <meshStandardMaterial roughness={0.78} metalness={0.0} transparent={dimmed} opacity={opacity} />
      </instancedMesh>

      <instancedMesh ref={skirtRef} args={[geos.skirt, undefined, maxInstances]} onClick={handleClick}>
        <meshStandardMaterial roughness={0.72} metalness={0.0} transparent={dimmed} opacity={opacity} />
      </instancedMesh>

      <instancedMesh ref={dupattaRef} args={[geos.dupatta, undefined, maxInstances]} onClick={handleClick}>
        <meshStandardMaterial roughness={0.5} metalness={0.2} transparent={dimmed} opacity={opacity} />
      </instancedMesh>

      <instancedMesh ref={wcRef} args={[geos.wheelchair, undefined, maxInstances]} onClick={handleClick}>
        <meshStandardMaterial color="#374151" roughness={0.5} metalness={0.5} />
      </instancedMesh>
    </group>
  );
}
