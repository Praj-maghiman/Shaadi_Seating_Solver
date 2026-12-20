import { useMemo, useState } from 'react';
import { Flame, Plus, Trash2, UserMinus, UserPlus, Users, Wand2 } from 'lucide-react';
import type { Disruption, DisruptionRequest, Guest, VenueState, Zone } from '../types';

interface DisruptionBuilderProps {
  v1State: VenueState;
  disruptionRequest: DisruptionRequest;
  sampleDisruptions?: Disruption[];
  sampleLabel?: string;
  onChangeDisruptionRequest: (next: DisruptionRequest) => void;
}

type BuilderTab = 'late' | 'feud' | 'heater' | 'cancel';

export function DisruptionBuilder({
  v1State,
  disruptionRequest,
  sampleDisruptions,
  sampleLabel,
  onChangeDisruptionRequest,
}: DisruptionBuilderProps) {
  const [tab, setTab] = useState<BuilderTab>('late');

  // Late Comers (ADD_HOUSEHOLD) state
  const [hhName, setHhName] = useState('');
  const [guestCount, setGuestCount] = useState(2);
  const [hasElder, setHasElder] = useState(false);
  const [hasWheelchair, setHasWheelchair] = useState(false);
  const [isFlex, setIsFlex] = useState(false);
  const [isAtomic, setIsAtomic] = useState(true);

  // Feud / Separation (ADD_EXCLUSION) state
  const [guestA, setGuestA] = useState('');
  const [guestB, setGuestB] = useState('');
  const [feudLabel, setFeudLabel] = useState('');

  // Heater / Zone Downgrade (DOWNGRADE_TABLE_ZONE) state
  const [tableId, setTableId] = useState('');
  const [newZone, setNewZone] = useState<Zone>('ENTRANCE_DRAUGHTY');

  // Cancellation (CANCEL_HOUSEHOLD) state
  const [cancelHhId, setCancelHhId] = useState('');

  const allGuests = useMemo(() => {
    const map: Record<string, Guest> = { ...v1State.guests };
    for (const d of disruptionRequest.disruptions) {
      if (d.type === 'ADD_HOUSEHOLD') {
        Object.assign(map, d.guests);
      }
    }
    return Object.values(map).sort((a, b) => a.name.localeCompare(b.name));
  }, [v1State.guests, disruptionRequest.disruptions]);

  const activeHouseholds = useMemo(() => {
    const cancelled = new Set(
      disruptionRequest.disruptions
        .filter((d) => d.type === 'CANCEL_HOUSEHOLD')
        .map((d) => d.household_id),
    );
    return v1State.households
      .filter((h) => !cancelled.has(h.household_id))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [v1State.households, disruptionRequest.disruptions]);

  const updateDisruptions = (nextDisruptions: Disruption[], label?: string) => {
    const summaryParts = nextDisruptions.map((d) => {
      if (d.type === 'ADD_HOUSEHOLD') return `+${Object.keys(d.guests).length} ${d.household.name}`;
      if (d.type === 'ADD_EXCLUSION') return `Feud: ${d.exclusion.label}`;
      if (d.type === 'DOWNGRADE_TABLE_ZONE') return `${d.table_id} -> ${d.new_zone}`;
      return `Cancel ${d.household_id}`;
    });
    onChangeDisruptionRequest({
      ...disruptionRequest,
      scenario_label:
        label ??
        (summaryParts.length > 0 ? summaryParts.join(' · ') : 'Custom User Disruptions'),
      disruptions: nextDisruptions,
    });
  };

  const handleAddLateComers = () => {
    const cleanName = hhName.trim() || `Late Family ${disruptionRequest.disruptions.length + 1}`;
    const count = Math.max(1, Math.min(10, guestCount));
    const stamp = Date.now().toString(36).toUpperCase().slice(-5);
    const hhId = `HH_USR_${stamp}`;
    const unitId = `U_USR_${stamp}_1`;

    const newGuests: Record<string, Guest> = {};
    const guestIds: string[] = [];
    let caregiverId: string | null = null;

    for (let i = 0; i < count; i++) {
      const gid = `G_USR_${stamp}_${i + 1}`;
      guestIds.push(gid);
      const isElderGuest = hasElder && i === 0;
      const isWcGuest = hasWheelchair && i === 0;
      if (i === 1 && (hasElder || hasWheelchair)) {
        caregiverId = gid;
      }
      newGuests[gid] = {
        guest_id: gid,
        name: count === 1 ? cleanName : `${cleanName} (${i + 1})`,
        household_id: hhId,
        is_elder: isElderGuest,
        is_wheelchair: isWcGuest,
        caregiver_id: null,
      };
    }

    if (caregiverId && guestIds.length > 1) {
      newGuests[guestIds[0]].caregiver_id = caregiverId;
    }

    const wcCount = hasWheelchair ? 1 : 0;
    const seatEquiv = count + wcCount;

    const disruption: Disruption = {
      type: 'ADD_HOUSEHOLD',
      household: {
        household_id: hhId,
        name: cleanName,
        is_pinned: false,
        is_flex: isFlex,
        units: [
          {
            unit_id: unitId,
            is_atomic: isAtomic,
            guest_ids: guestIds,
            seat_equiv: seatEquiv,
            wheelchair_count: wcCount,
            has_elder: hasElder,
            assigned_table_id: null,
          },
        ],
      },
      guests: newGuests,
    };

    updateDisruptions([...disruptionRequest.disruptions, disruption]);
    setHhName('');
  };

  const handleAddFeud = () => {
    const a = guestA || allGuests[0]?.guest_id || '';
    const b = guestB || allGuests.find((g) => g.guest_id !== a)?.guest_id || '';
    if (!a || !b || a === b) return;
    const nameA = allGuests.find((g) => g.guest_id === a)?.name ?? a;
    const nameB = allGuests.find((g) => g.guest_id === b)?.name ?? b;
    const label = feudLabel.trim() || `${nameA} vs ${nameB}`;

    const disruption: Disruption = {
      type: 'ADD_EXCLUSION',
      exclusion: {
        guest_a: a,
        guest_b: b,
        label,
      },
    };
    updateDisruptions([...disruptionRequest.disruptions, disruption]);
    setFeudLabel('');
  };

  const handleAddHeaterDowngrade = () => {
    const tid = tableId || v1State.tables[0]?.table_id || '';
    if (!tid) return;
    const disruption: Disruption = {
      type: 'DOWNGRADE_TABLE_ZONE',
      table_id: tid,
      new_zone: newZone,
    };
    updateDisruptions([...disruptionRequest.disruptions, disruption]);
  };

  const handleAddCancel = () => {
    const hid = cancelHhId || activeHouseholds[0]?.household_id || '';
    if (!hid) return;
    const disruption: Disruption = {
      type: 'CANCEL_HOUSEHOLD',
      household_id: hid,
    };
    updateDisruptions([...disruptionRequest.disruptions, disruption]);
    setCancelHhId('');
  };

  const handleRemove = (idx: number) => {
    const next = disruptionRequest.disruptions.filter((_, i) => i !== idx);
    updateDisruptions(next);
  };

  const selectedGuestA = guestA || allGuests[0]?.guest_id || '';
  const selectedGuestB =
    guestB && guestB !== selectedGuestA
      ? guestB
      : allGuests.find((g) => g.guest_id !== selectedGuestA)?.guest_id || '';
  const selectedTableId = tableId || v1State.tables[0]?.table_id || '';
  const selectedCancelHhId = cancelHhId || activeHouseholds[0]?.household_id || '';

  return (
    <div className="rounded-xl bg-[#F6EBDD]/80 border border-[#C8A45C]/45 p-3 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-[#780C28]">
          Occurring Changes
        </span>
        <div className="flex items-center gap-1.5">
          {sampleDisruptions && sampleDisruptions.length > 0 && (
            <button
              type="button"
              onClick={() => updateDisruptions([...sampleDisruptions], sampleLabel)}
              title="Load built-in scenario example"
              className="px-2 py-0.5 rounded-md bg-[#FFF9F2] border border-[#C8A45C]/60 text-[10px] font-semibold text-[#780C28] hover:bg-[#780C28] hover:text-[#FFF9F2] flex items-center gap-1 cursor-pointer transition"
            >
              <Wand2 className="w-2.5 h-2.5" />
              <span>Sample</span>
            </button>
          )}
          {disruptionRequest.disruptions.length > 0 && (
            <button
              type="button"
              onClick={() => updateDisruptions([])}
              className="px-2 py-0.5 rounded-md bg-[#FFF9F2] border border-[#C8A45C]/50 text-[10px] font-semibold text-[#301D21]/75 hover:text-[#DC3545] cursor-pointer"
            >
              Clear
            </button>
          )}
        </div>
      </div>

      {/* Type Tabs */}
      <div className="grid grid-cols-4 gap-1 bg-[#FFF9F2] p-0.5 rounded-lg border border-[#C8A45C]/35">
        {(
          [
            { id: 'late' as const, label: 'Late', icon: UserPlus },
            { id: 'feud' as const, label: 'Feud', icon: Users },
            { id: 'heater' as const, label: 'Zone', icon: Flame },
            { id: 'cancel' as const, label: 'Cancel', icon: UserMinus },
          ]
        ).map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`py-1 px-1 rounded-md text-[10px] font-semibold flex items-center justify-center gap-1 cursor-pointer transition ${
              tab === id
                ? 'bg-[#780C28] text-[#FFF9F2]'
                : 'text-[#301D21]/75 hover:text-[#780C28]'
            }`}
          >
            <Icon className="w-3 h-3 shrink-0" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {/* Active Form */}
      {tab === 'late' && (
        <div className="space-y-2 text-xs">
          <input
            type="text"
            value={hhName}
            onChange={(e) => setHhName(e.target.value)}
            placeholder="Family / Guest name (e.g. Kapoor Family)"
            className="w-full px-2.5 py-1.5 rounded-lg bg-[#FFF9F2] border border-[#C8A45C]/50 text-xs text-[#301D21] focus:outline-none focus:border-[#780C28]"
          />
          <div className="flex items-center justify-between gap-2">
            <label className="text-[11px] font-medium text-[#301D21]/80">Guests:</label>
            <input
              type="number"
              min={1}
              max={10}
              value={guestCount}
              onChange={(e) => setGuestCount(Number(e.target.value) || 1)}
              className="w-16 px-2 py-1 rounded-lg bg-[#FFF9F2] border border-[#C8A45C]/50 text-xs text-center tabular-nums"
            />
          </div>
          <div className="grid grid-cols-2 gap-1.5 text-[11px] text-[#301D21]/85">
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={hasElder}
                onChange={(e) => setHasElder(e.target.checked)}
                className="accent-[#780C28]"
              />
              <span>Elder (H3)</span>
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={hasWheelchair}
                onChange={(e) => setHasWheelchair(e.target.checked)}
                className="accent-[#780C28]"
              />
              <span>Wheelchair (H2)</span>
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={isFlex}
                onChange={(e) => setIsFlex(e.target.checked)}
                className="accent-[#780C28]"
              />
              <span>Flex guests</span>
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={isAtomic}
                onChange={(e) => setIsAtomic(e.target.checked)}
                className="accent-[#780C28]"
              />
              <span>Keep together</span>
            </label>
          </div>
          <button
            type="button"
            onClick={handleAddLateComers}
            className="w-full py-1.5 rounded-lg bg-[#FFF9F2] border border-[#780C28]/60 text-[11px] font-semibold text-[#780C28] hover:bg-[#780C28] hover:text-[#FFF9F2] flex items-center justify-center gap-1 cursor-pointer transition"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Late Comers</span>
          </button>
        </div>
      )}

      {tab === 'feud' && (
        <div className="space-y-2 text-xs">
          <select
            value={selectedGuestA}
            onChange={(e) => setGuestA(e.target.value)}
            className="w-full px-2 py-1.5 rounded-lg bg-[#FFF9F2] border border-[#C8A45C]/50 text-[11px] text-[#301D21]"
          >
            {allGuests.map((g) => (
              <option key={g.guest_id} value={g.guest_id}>
                Guest A: {g.name} ({g.guest_id})
              </option>
            ))}
          </select>
          <select
            value={selectedGuestB}
            onChange={(e) => setGuestB(e.target.value)}
            className="w-full px-2 py-1.5 rounded-lg bg-[#FFF9F2] border border-[#C8A45C]/50 text-[11px] text-[#301D21]"
          >
            {allGuests
              .filter((g) => g.guest_id !== selectedGuestA)
              .map((g) => (
                <option key={g.guest_id} value={g.guest_id}>
                  Guest B: {g.name} ({g.guest_id})
                </option>
              ))}
          </select>
          <input
            type="text"
            value={feudLabel}
            onChange={(e) => setFeudLabel(e.target.value)}
            placeholder="Feud reason (optional)"
            className="w-full px-2.5 py-1.5 rounded-lg bg-[#FFF9F2] border border-[#C8A45C]/50 text-xs text-[#301D21] focus:outline-none focus:border-[#780C28]"
          />
          <button
            type="button"
            onClick={handleAddFeud}
            className="w-full py-1.5 rounded-lg bg-[#FFF9F2] border border-[#780C28]/60 text-[11px] font-semibold text-[#780C28] hover:bg-[#780C28] hover:text-[#FFF9F2] flex items-center justify-center gap-1 cursor-pointer transition"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Feud / Separation</span>
          </button>
        </div>
      )}

      {tab === 'heater' && (
        <div className="space-y-2 text-xs">
          <select
            value={selectedTableId}
            onChange={(e) => setTableId(e.target.value)}
            className="w-full px-2 py-1.5 rounded-lg bg-[#FFF9F2] border border-[#C8A45C]/50 text-[11px] text-[#301D21]"
          >
            {v1State.tables.map((t) => (
              <option key={t.table_id} value={t.table_id}>
                {t.table_id} · {t.label} ({t.zone})
              </option>
            ))}
          </select>
          <select
            value={newZone}
            onChange={(e) => setNewZone(e.target.value as Zone)}
            className="w-full px-2 py-1.5 rounded-lg bg-[#FFF9F2] border border-[#C8A45C]/50 text-[11px] text-[#301D21]"
          >
            <option value="ENTRANCE_DRAUGHTY">ENTRANCE_DRAUGHTY (Heater Failed)</option>
            <option value="MAIN_HALL">MAIN_HALL</option>
            <option value="HEATED">HEATED</option>
          </select>
          <button
            type="button"
            onClick={handleAddHeaterDowngrade}
            className="w-full py-1.5 rounded-lg bg-[#FFF9F2] border border-[#780C28]/60 text-[11px] font-semibold text-[#780C28] hover:bg-[#780C28] hover:text-[#FFF9F2] flex items-center justify-center gap-1 cursor-pointer transition"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Zone / Heater Change</span>
          </button>
        </div>
      )}

      {tab === 'cancel' && (
        <div className="space-y-2 text-xs">
          <select
            value={selectedCancelHhId}
            onChange={(e) => setCancelHhId(e.target.value)}
            className="w-full px-2 py-1.5 rounded-lg bg-[#FFF9F2] border border-[#C8A45C]/50 text-[11px] text-[#301D21]"
          >
            {activeHouseholds.map((h) => (
              <option key={h.household_id} value={h.household_id}>
                {h.name} ({h.household_id})
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={handleAddCancel}
            className="w-full py-1.5 rounded-lg bg-[#FFF9F2] border border-[#780C28]/60 text-[11px] font-semibold text-[#780C28] hover:bg-[#780C28] hover:text-[#FFF9F2] flex items-center justify-center gap-1 cursor-pointer transition"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Cancellation</span>
          </button>
        </div>
      )}

      {/* Queued Disruptions List */}
      <div className="space-y-1 pt-1 border-t border-[#C8A45C]/30">
        {disruptionRequest.disruptions.length === 0 ? (
          <p className="text-[11px] text-[#301D21]/65 italic">
            No changes entered yet. Add late comers, feuds, zone changes, or cancellations above.
          </p>
        ) : (
          disruptionRequest.disruptions.map((d, i) => {
            const label =
              d.type === 'DOWNGRADE_TABLE_ZONE'
                ? `${d.table_id} → ${d.new_zone}`
                : d.type === 'ADD_HOUSEHOLD'
                  ? `Late RSVP: ${d.household.name} (+${Object.keys(d.guests).length})`
                  : d.type === 'ADD_EXCLUSION'
                    ? `Feud: ${d.exclusion.label}`
                    : `Cancel: ${d.household_id}`;
            return (
              <div
                key={i}
                className="px-2 py-1 rounded-md bg-[#FFF9F2] border border-[#C8A45C]/45 text-[11px] font-medium text-[#520B20] flex items-center justify-between gap-2"
              >
                <span className="truncate">{label}</span>
                <button
                  type="button"
                  onClick={() => handleRemove(i)}
                  title="Remove change"
                  className="text-[#301D21]/50 hover:text-[#DC3545] cursor-pointer shrink-0"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
