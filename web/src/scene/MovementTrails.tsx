import { useMemo } from 'react';
import { Line } from '@react-three/drei';
import type { SimulationPlan } from '../simulation/simulationAdapter';

interface MovementTrailsProps {
  plan: SimulationPlan;
  accentColor?: string;
}

export function MovementTrails({ plan, accentColor = '#059669' }: MovementTrailsProps) {
  const paths = useMemo(() => {
    const out: Array<{ id: string; points: Array<[number, number, number]> }> = [];
    // Limit simultaneous trail lines in baseline 193-guest mode for visual clarity & FPS
    const movers = plan.guests.filter((g) => g.status === 'MOVE' || g.status === 'SEAT_NEW');
    const slice = movers.slice(0, 32);
    for (const rec of slice) {
      if (rec.waypoints.length < 2) continue;
      out.push({
        id: rec.guest.guest_id,
        points: rec.waypoints.map((w) => [w.x, 0.08, w.z]),
      });
    }
    return out;
  }, [plan]);

  return (
    <group>
      {paths.map((p) => (
        <Line
          key={p.id}
          points={p.points}
          color={accentColor}
          lineWidth={2.2}
          dashed
          dashSize={0.35}
          gapSize={0.22}
          transparent
          opacity={0.85}
        />
      ))}
    </group>
  );
}
