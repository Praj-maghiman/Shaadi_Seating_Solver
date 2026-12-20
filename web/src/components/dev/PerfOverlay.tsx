import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';

export interface PerfSnapshot {
  fps: number;
  frameMs: number;
  calls: number;
  triangles: number;
  geometries: number;
  textures: number;
}

export function PerfProbe({ onUpdate }: { onUpdate: (snap: PerfSnapshot) => void }) {
  const { gl } = useThree();
  const frames = useRef(0);
  const last = useRef(performance.now());

  useFrame(() => {
    frames.current += 1;
    const now = performance.now();
    const elapsed = now - last.current;
    if (elapsed >= 500) {
      const fps = Math.round((frames.current * 1000) / elapsed);
      const frameMs = Math.round((elapsed / frames.current) * 10) / 10;
      onUpdate({
        fps,
        frameMs,
        calls: gl.info.render.calls,
        triangles: gl.info.render.triangles,
        geometries: gl.info.memory.geometries,
        textures: gl.info.memory.textures,
      });
      frames.current = 0;
      last.current = now;
    }
  });

  useEffect(() => {
    return () => {
      // clean
    };
  }, []);

  return null;
}

export function PerfOverlay({ snap }: { snap: PerfSnapshot | null }) {
  if (!snap) return null;
  return (
    <div className="absolute top-14 left-3 z-30 rounded-xl bg-[#301D21]/90 text-[#FFF9F2] border border-[#C8A45C]/60 px-3 py-2 text-[11px] font-mono space-y-0.5 shadow-lg pointer-events-none">
      <div className="font-bold text-[#C8A45C]">DEV PERF MONITOR</div>
      <div>FPS: {snap.fps} ({snap.frameMs} ms)</div>
      <div>Draw Calls: {snap.calls}</div>
      <div>Triangles: {snap.triangles.toLocaleString()}</div>
      <div>Geometries: {snap.geometries} · Textures: {snap.textures}</div>
    </div>
  );
}
