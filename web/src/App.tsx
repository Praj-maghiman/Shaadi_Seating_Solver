import { useCallback, useEffect, useMemo, useState } from 'react';
import { GOLDEN_FIXTURES, fetchPreset, runRepair } from './api';
import { BlockerPanel } from './components/BlockerPanel';
import { HallGrid } from './components/HallGrid';
import { HeaderBar } from './components/HeaderBar';
import { KpiBanner } from './components/KpiBanner';
import { SidePanel } from './components/SidePanel';
import { TableInspector } from './components/TableInspector';
import type {
  DisruptionRequest,
  Overrides,
  PresetId,
  RepairResponse,
  VenueState,
  ViewMode,
} from './types';
import {
  computeProofSummary,
  computeTableDiffs,
  computeTableMetricsMap,
  computeV1Kpis,
} from './utils/metrics';

function getInitialFixtureMode(): string | null {
  if (typeof window === 'undefined') return null;
  return new URLSearchParams(window.location.search).get('fixture');
}

export function App() {
  const [selectedPreset, setSelectedPreset] = useState<PresetId>('nri_ballroom_400');
  const [v1State, setV1State] = useState<VenueState | null>(null);
  const [disruptionRequest, setDisruptionRequest] = useState<DisruptionRequest | null>(null);
  const [activeOverrides, setActiveOverrides] = useState<Overrides>({
    allow_main_hall_elder: false,
    allow_unpin_non_elder: false,
    activate_flex_accessible: false,
  });
  const [repairResponse, setRepairResponse] = useState<RepairResponse | null>(null);
  const [viewMode, setViewMode] = useState<ViewMode>('v1');
  const [selectedTableId, setSelectedTableId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadPreset = useCallback(async (presetId: PresetId) => {
    setIsLoading(true);
    setErrorMsg(null);
    setSelectedPreset(presetId);
    setRepairResponse(null);
    setViewMode('v1');
    setSelectedTableId(null);

    try {
      const bundle = await fetchPreset(presetId);
      setV1State(bundle.v1_state);
      setDisruptionRequest(bundle.disruption_request);
      setActiveOverrides({ ...bundle.disruption_request.overrides });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    const fixtureParam = getInitialFixtureMode();
    if (fixtureParam === 'golden') {
      setV1State(GOLDEN_FIXTURES.venueV1);
      setDisruptionRequest(GOLDEN_FIXTURES.changeLateRsvp);
      setActiveOverrides({ ...GOLDEN_FIXTURES.changeLateRsvp.overrides });
      setRepairResponse(GOLDEN_FIXTURES.resultV2);
      setViewMode('quiet_repair');
      setIsLoading(false);
      return;
    }
    if (fixtureParam === 'blocker') {
      setV1State(GOLDEN_FIXTURES.venueV1);
      setDisruptionRequest(GOLDEN_FIXTURES.changeLateRsvp);
      setActiveOverrides({ ...GOLDEN_FIXTURES.changeLateRsvp.overrides });
      setRepairResponse(GOLDEN_FIXTURES.resultBlocker);
      setViewMode('v1');
      setIsLoading(false);
      return;
    }
    void loadPreset('nri_ballroom_400');
  }, [loadPreset]);

  const executeRepair = useCallback(
    async (overridesToUse: Overrides) => {
      if (!v1State || !disruptionRequest) return;
      setIsLoading(true);
      setErrorMsg(null);
      try {
        const res = await runRepair(
          v1State,
          disruptionRequest,
          overridesToUse,
          selectedPreset,
        );
        setRepairResponse(res);
        setActiveOverrides(overridesToUse);
        if (res.status === 'SOLVED' && res.quiet_repair.state) {
          setViewMode('quiet_repair');
        } else {
          setViewMode('v1');
        }
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : String(err));
      } finally {
        setIsLoading(false);
      }
    },
    [disruptionRequest, selectedPreset, v1State],
  );

  const handleRunRepair = () => {
    void executeRepair(activeOverrides);
  };

  const handleApplyOverride = (overrideKey: keyof Overrides) => {
    const nextOverrides: Overrides = {
      ...activeOverrides,
      [overrideKey]: true,
    };
    void executeRepair(nextOverrides);
  };

  const handleReset = () => {
    if (!disruptionRequest) return;
    setRepairResponse(null);
    setViewMode('v1');
    setSelectedTableId(null);
    setActiveOverrides({ ...disruptionRequest.overrides });
    setErrorMsg(null);
  };

  const displayedState: VenueState | null = useMemo(() => {
    if (!v1State) return null;
    if (viewMode === 'quiet_repair' && repairResponse?.quiet_repair.state) {
      return repairResponse.quiet_repair.state;
    }
    if (viewMode === 'baseline' && repairResponse?.full_resolve_baseline?.state) {
      return repairResponse.full_resolve_baseline.state;
    }
    return v1State;
  }, [repairResponse, v1State, viewMode]);

  const v1Kpis = useMemo(
    () => (v1State ? computeV1Kpis(v1State) : null),
    [v1State],
  );

  const metricsMap = useMemo(
    () => (displayedState ? computeTableMetricsMap(displayedState) : {}),
    [displayedState],
  );

  const diffsMap = useMemo(
    () =>
      v1State
        ? computeTableDiffs(v1State, displayedState, repairResponse, viewMode)
        : {},
    [displayedState, repairResponse, v1State, viewMode],
  );

  const proof = useMemo(() => {
    if (!v1State || !disruptionRequest || !repairResponse) return null;
    return computeProofSummary(v1State, disruptionRequest, repairResponse);
  }, [disruptionRequest, repairResponse, v1State]);

  const selectedMetrics = selectedTableId ? metricsMap[selectedTableId] : undefined;
  const selectedDiff = selectedTableId ? diffsMap[selectedTableId] : undefined;

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      <HeaderBar
        selectedPreset={selectedPreset}
        onSelectPreset={(id) => void loadPreset(id)}
        onRunRepair={handleRunRepair}
        onReset={handleReset}
        hasRepair={repairResponse !== null}
        isLoading={isLoading}
        awsMeta={repairResponse?.aws_meta ?? null}
      />

      {errorMsg && (
        <div className="max-w-[1880px] mx-auto w-full px-4 pt-3">
          <div className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-900 flex items-center justify-between">
            <span>Error: {errorMsg}</span>
            <button
              type="button"
              onClick={() => setErrorMsg(null)}
              className="underline cursor-pointer ml-4"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {v1Kpis && disruptionRequest && (
        <KpiBanner
          v1Kpis={v1Kpis}
          disruptionRequest={disruptionRequest}
          repairResponse={repairResponse}
          proof={proof}
          viewMode={viewMode}
          onChangeViewMode={setViewMode}
        />
      )}

      {repairResponse?.status === 'UNSOLVABLE' &&
        repairResponse.quiet_repair.blocker_diagnostics && (
          <BlockerPanel
            diagnostics={repairResponse.quiet_repair.blocker_diagnostics}
            activeOverrides={activeOverrides}
            isLoading={isLoading}
            onApplyOverride={handleApplyOverride}
          />
        )}

      <main className="max-w-[1880px] mx-auto w-full px-4 pb-5 flex-1">
        {!displayedState ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center text-sm text-slate-500">
            Loading venue seating plan...
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-start">
            {/* Left ~65%: 2D Zone-Grouped Hall Grid + Inline Inspector */}
            <div className="lg:col-span-8 flex flex-col gap-3">
              {selectedMetrics && (
                <TableInspector
                  metrics={selectedMetrics}
                  diff={selectedDiff}
                  viewMode={viewMode}
                  onClose={() => setSelectedTableId(null)}
                />
              )}

              <HallGrid
                tables={displayedState.tables}
                metricsMap={metricsMap}
                diffsMap={diffsMap}
                viewMode={viewMode}
                selectedTableId={selectedTableId}
                onSelectTable={(tid) =>
                  setSelectedTableId((prev) => (prev === tid ? null : tid))
                }
              />
            </div>

            {/* Right ~35%: Operational Side Panel (3 Tabs) */}
            <div className="lg:col-span-4 lg:sticky lg:top-[68px]">
              {disruptionRequest && (
                <SidePanel
                  disruptionRequest={disruptionRequest}
                  repairResponse={repairResponse}
                  proof={proof}
                />
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

export default App;
