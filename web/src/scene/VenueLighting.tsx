import { Component, type ReactNode, Suspense } from 'react';
import { Environment } from '@react-three/drei';
import type { PresetId, QualityPreset } from '../types';

class EnvErrorBoundary extends Component<{ children: ReactNode }, { hasError: boolean }> {
  constructor(props: { children: ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  render() {
    return this.state.hasError ? null : this.props.children;
  }
}

interface VenueLightingProps {
  hallWidth: number;
  hallDepth: number;
  stageCenterZ: number;
  quality: QualityPreset;
  preset: PresetId;
}

export function VenueLighting({
  hallWidth,
  hallDepth,
  stageCenterZ,
  quality,
  preset,
}: VenueLightingProps) {
  const shadowsEnabled = quality === 'high';
  const shadowSize = 1024;
  const isDestination = preset === 'destination_240';

  const bgColor = isDestination ? '#2A2F45' : '#F6EBDD';

  return (
    <>
      <color attach="background" args={[bgColor]} />
      <fog attach="fog" args={[bgColor, 55, 115]} />

      {/* Subtle HDRI reflections (wrapped in EnvErrorBoundary so HDR load failure never crashes 3D) */}
      {quality !== 'performance' && (
        <EnvErrorBoundary>
          <Suspense fallback={null}>
            <Environment
              files="/assets/lighting/royal_esplanade_1k.hdr"
              environmentIntensity={0.2}
            />
          </Suspense>
        </EnvErrorBoundary>
      )}

      {/* Bright, warm ivory interior hemisphere fill */}
      <hemisphereLight
        args={[
          '#FFF8EC',
          '#E5D2BA',
          isDestination ? 1.05 : 1.25,
        ]}
      />

      {/* Main warm sunlight / ballroom key light */}
      <directionalLight
        position={[16, 26, 14]}
        intensity={isDestination ? 1.15 : 1.4}
        color="#FFF4DF"
        castShadow={shadowsEnabled}
        shadow-mapSize-width={shadowSize}
        shadow-mapSize-height={shadowSize}
        shadow-camera-near={5}
        shadow-camera-far={85}
        shadow-camera-left={-hallWidth * 0.7}
        shadow-camera-right={hallWidth * 0.7}
        shadow-camera-top={hallDepth * 0.7}
        shadow-camera-bottom={-hallDepth * 0.7}
        shadow-bias={-0.0005}
      />

      {/* Soft warm fill from opposite side (no blue tint across the hall) */}
      <directionalLight
        position={[-16, 18, -10]}
        intensity={0.55}
        color="#FFEAD0"
      />

      {/* Bright warm stage focal spotlight */}
      <pointLight
        position={[0, 7.0, stageCenterZ + 3.4]}
        intensity={38}
        distance={26}
        decay={1.6}
        color="#FFD98E"
      />

      {/* Warm chandelier pool in center of hall */}
      <pointLight
        position={[0, 8.5, 0]}
        intensity={26}
        distance={36}
        decay={1.5}
        color="#FFE9C2"
      />
    </>
  );
}
