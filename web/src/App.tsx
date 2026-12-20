import { Component, type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { weddingAudio } from './audio/WeddingAudioEngine';
import { GOLDEN_FIXTURES, fetchPreset, isLiveAwsMode, runRepair } from './api';
import { BlockerPanel } from './components/BlockerPanel';
import { BattleModeView } from './components/comparison/BattleModeView';
import { FloatingControls } from './components/controls/FloatingControls';
import { CharacterShowcase } from './components/dev/CharacterShowcase';
import { PerfOverlay, type PerfSnapshot } from './components/dev/PerfOverlay';
import { HallGrid } from './components/HallGrid';
import { RightDrawer } from './components/inspectors/RightDrawer';
import { KpiBanner } from './components/KpiBanner';
import { ExecutionDetailsModal } from './components/layout/ExecutionDetailsModal';
import { LeftSidebar } from './components/layout/LeftSidebar';
import { LoadingOverlay } from './components/layout/LoadingOverlay';
import { TopNav } from './components/layout/TopNav';
import { SidePanel } from './components/SidePanel';
import { TableInspector } from './components/TableInspector';
import { WeddingScene } from './scene/WeddingScene';
import { buildSimulationPlan } from './simulation/simulationAdapter';
import { computeVenueLayout } from './simulation/venueLayout';
import { simClock, useSimulationStore } from './stores/simulationStore';
import type { Disruption, Overrides, PresetId } from './types';
import { computeProofSummary, computeTableDiffs, computeTableMetricsMap, computeV1Kpis } from './utils/metrics';

class WebGLErrorBoundary extends Component<
  { fallback: ReactNode; children: ReactNode },
  { hasError: boolean; errorMessage: string }
> {
  constructor(props: { fallback: ReactNode; children: ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }
  static getDerivedStateFromError(error: Error) {
    return { hasError: true, errorMessage: error?.message || 'WebGL rendering error' };
  }
  componentDidCatch(error: Error) {
    console.error('3D Scene ErrorBoundary caught:', error);
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="h-full w-full flex flex-col">
          <div className="bg-amber-50 border-b border-amber-200 px-4 py-2 flex items-center justify-between text-xs text-amber-950">
            <span>
              <strong>3D View Fallback Active:</strong> {this.state.errorMessage}
            </span>
            <button
              type="button"
              onClick={() => this.setState({ hasError: false, errorMessage: '' })}
              className="px-3 py-1 rounded-lg bg-[#780C28] text-[#FFF9F2] font-semibold cursor-pointer"
            >
              Retry 3D View
            </button>
          </div>
          <div className="flex-1 overflow-auto">{this.props.fallback}</div>
        </div>
      );
    }
    return this.props.children;
  }
}

function getQueryParam(key: string): string | null {
  if (typeof window === 'undefined') return null;
  return new URLSearchParams(window.location.search).get(key);
}

export function App() {
  const store = useSimulationStore();
  const [execModalOpen, setExecModalOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(false);
  const [presentationMode, setPresentationMode] = useState(false);
  const [showcaseMode, setShowcaseMode] = useState(() => getQueryParam('showcase') === '1');
  const [showPerf] = useState(() => getQueryParam('perf') === '1');
  const [perfSnap, setPerfSnap] = useState<PerfSnapshot | null>(null);
  const [loadingStage, setLoadingStage] = useState('Preparing wedding venue...');
  const [sampleDisruptions, setSampleDisruptions] = useState<Disruption[]>([]);
  const [sampleLabel, setSampleLabel] = useState<string | undefined>(undefined);
  const requestSeqRef = useRef(0);

  const loadPreset = useCallback(async (presetId: PresetId) => {
    const seq = ++requestSeqRef.current;
    store.setLoading(true, isLiveAwsMode() ? 'connecting' : 'demo');
    setLoadingStage('Loading seating arrangement...');

    try {
      const bundle = await fetchPreset(presetId, true);
      if (seq !== requestSeqRef.current) return;

      setSampleDisruptions(bundle.sample_disruptions ?? []);
      setSampleLabel(bundle.sample_label);

      setLoadingStage('Generating 3D wedding hall...');
      const layout = computeVenueLayout(bundle.v1_state);
      const quietPlan = buildSimulationPlan(
        bundle.v1_state,
        layout,
        bundle.disruption_request,
        null,
        'v1',
      );

      store.setPresetData({
        preset: presetId,
        v1State: bundle.v1_state,
        disruptionRequest: bundle.disruption_request,
        overrides: { ...bundle.disruption_request.overrides },
        layout,
        quietPlan,
        baselinePlan: null,
        repairResponse: null,
        viewMode: 'v1',
      });
      store.setLoading(false, isLiveAwsMode() ? 'connected' : 'demo');
    } catch (err) {
      if (seq !== requestSeqRef.current) return;
      store.setConnectionStatus(isLiveAwsMode() ? 'failed' : 'demo');
      store.setError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  useEffect(() => {
    const charParam = getQueryParam('characters');
    if (charParam === 'enhanced' || charParam === 'standard' || charParam === 'auto') {
      store.setCharacterQuality(charParam);
    }
    const fixtureParam = getQueryParam('fixture');
    if (fixtureParam === 'golden' || fixtureParam === 'blocker') {
      const v1 = GOLDEN_FIXTURES.venueV1;
      const req = GOLDEN_FIXTURES.changeLateRsvp;
      const resp =
        fixtureParam === 'golden' ? GOLDEN_FIXTURES.resultV2 : GOLDEN_FIXTURES.resultBlocker;
      const layout = computeVenueLayout(v1);
      const quietPlan = buildSimulationPlan(v1, layout, req, resp, 'quiet_repair');
      const baselinePlan = resp.full_resolve_baseline?.state
        ? buildSimulationPlan(v1, layout, req, resp, 'baseline')
        : null;
      store.setPresetData({
        preset: 'nri_ballroom_400',
        v1State: v1,
        disruptionRequest: req,
        overrides: { ...req.overrides },
        layout,
        quietPlan,
        baselinePlan,
        repairResponse: resp,
        viewMode: resp.status === 'SOLVED' ? 'quiet_repair' : 'v1',
      });
      store.setLoading(false, 'demo');
      return;
    }
    void loadPreset('nri_ballroom_400');
  }, [loadPreset]);

  const executeRepair = useCallback(
    async (overridesToUse: Overrides) => {
      if (!store.v1State || !store.disruptionRequest || !store.layout) return;
      const seq = ++requestSeqRef.current;
      store.setLoading(true, isLiveAwsMode() ? 'connecting' : 'demo');
      setLoadingStage('Running Quiet Repair solver...');

      try {
        const res = await runRepair(
          store.v1State,
          store.disruptionRequest,
          overridesToUse,
          store.selectedPreset,
        );
        if (seq !== requestSeqRef.current) return;

        const nextMode = res.status === 'SOLVED' && res.quiet_repair.state ? 'quiet_repair' : 'v1';
        const quietPlan = buildSimulationPlan(
          store.v1State,
          store.layout,
          store.disruptionRequest,
          res,
          nextMode,
        );
        const baselinePlan = res.full_resolve_baseline?.state
          ? buildSimulationPlan(
              store.v1State,
              store.layout,
              store.disruptionRequest,
              res,
              'baseline',
            )
          : null;

        store.setRepairResult({
          response: res,
          overrides: overridesToUse,
          quietPlan,
          baselinePlan,
          viewMode: nextMode,
        });
        store.setLoading(false, isLiveAwsMode() ? 'connected' : 'demo');
      } catch (err) {
        if (seq !== requestSeqRef.current) return;
        store.setConnectionStatus(isLiveAwsMode() ? 'failed' : 'demo');
        store.setError(err instanceof Error ? err.message : String(err));
      }
    },
    [store],
  );

  const handleResetToV1 = () => {
    if (!store.v1State || !store.disruptionRequest || !store.layout) return;
    const v1Plan = buildSimulationPlan(
      store.v1State,
      store.layout,
      store.disruptionRequest,
      null,
      'v1',
    );
    store.setPresetData({
      preset: store.selectedPreset,
      v1State: store.v1State,
      disruptionRequest: store.disruptionRequest,
      overrides: { ...store.disruptionRequest.overrides },
      layout: store.layout,
      quietPlan: v1Plan,
      baselinePlan: null,
      repairResponse: null,
      viewMode: 'v1',
    });
  };

  const handleToggleFullscreen = () => {
    if (!document.fullscreenElement) {
      void document.documentElement.requestFullscreen().catch(() => {});
      setIsFullscreen(true);
    } else {
      void document.exitFullscreen().catch(() => {});
      setIsFullscreen(false);
    }
  };

  const handleTogglePlay = () => {
    if (store.isPlaying) {
      store.setPlaying(false);
    } else {
      if (simClock.timeSec >= simClock.duration && simClock.duration > 0) {
        store.seekTime(0);
      }
      store.setPlaying(true);
    }
  };

  const handleReplay = () => {
    store.seekTime(0);
    store.setPlaying(true);
  };

  const active2DState = useMemo(() => {
    if (!store.v1State) return null;
    if (
      store.viewMode === 'quiet_repair' &&
      store.repairResponse?.status === 'SOLVED' &&
      store.repairResponse.quiet_repair.state
    ) {
      return store.repairResponse.quiet_repair.state;
    }
    if (
      store.viewMode === 'baseline' &&
      store.repairResponse?.full_resolve_baseline?.state
    ) {
      return store.repairResponse.full_resolve_baseline.state;
    }
    return store.v1State;
  }, [store.repairResponse, store.v1State, store.viewMode]);

  const metrics2D = useMemo(
    () => (active2DState ? computeTableMetricsMap(active2DState) : {}),
    [active2DState],
  );
  const diffs2D = useMemo(
    () =>
      store.v1State
        ? computeTableDiffs(store.v1State, active2DState, store.repairResponse, store.viewMode)
        : {},
    [active2DState, store.repairResponse, store.v1State, store.viewMode],
  );

  const v1Kpis = useMemo(
    () => (store.v1State ? computeV1Kpis(store.v1State) : null),
    [store.v1State],
  );
  const proof2D = useMemo(
    () =>
      store.v1State && store.disruptionRequest && store.repairResponse
        ? computeProofSummary(store.v1State, store.disruptionRequest, store.repairResponse)
        : null,
    [store.disruptionRequest, store.repairResponse, store.v1State],
  );

  const fallback2D = store.v1State && active2DState && store.disruptionRequest && v1Kpis && (
    <div className="flex-1 overflow-auto p-4 space-y-4">
      <KpiBanner
        v1Kpis={v1Kpis}
        disruptionRequest={store.disruptionRequest}
        repairResponse={store.repairResponse}
        proof={proof2D}
        viewMode={store.viewMode}
        onChangeViewMode={(m) => store.setViewMode(m)}
      />
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <div className="xl:col-span-8 space-y-4">
          <HallGrid
            tables={active2DState.tables}
            metricsMap={metrics2D}
            diffsMap={diffs2D}
            viewMode={store.viewMode}
            selectedTableId={store.selectedTableId}
            onSelectTable={(tid) => store.selectTable(tid)}
          />
          {store.selectedTableId && metrics2D[store.selectedTableId] && (
            <TableInspector
              metrics={metrics2D[store.selectedTableId]}
              diff={diffs2D[store.selectedTableId]}
              viewMode={store.viewMode}
              onClose={() => store.selectTable(null)}
            />
          )}
        </div>
        <div className="xl:col-span-4">
          <SidePanel
            disruptionRequest={store.disruptionRequest}
            repairResponse={store.repairResponse}
            proof={proof2D}
          />
        </div>
      </div>
    </div>
  );

  if (showcaseMode) {
    return (
      <CharacterShowcase
        onBack={() => {
          setShowcaseMode(false);
          if (typeof window !== 'undefined') {
            const url = new URL(window.location.href);
            url.searchParams.delete('showcase');
            window.history.replaceState({}, '', url.toString());
          }
        }}
      />
    );
  }

  return (
    <div className="h-screen w-screen flex flex-col bg-[#FFF9F2] text-[#301D21] overflow-hidden select-none">
      <TopNav
        appTab={store.appTab}
        selectedPreset={store.selectedPreset}
        showZoneBanners={store.showZoneBanners}
        connectionStatus={store.connectionStatus}
        qualityPreset={store.qualityPreset}
        characterQuality={store.characterQuality}
        isFullscreen={isFullscreen}
        soundEnabled={soundEnabled}
        presentationMode={presentationMode}
        repairResponse={store.repairResponse}
        onSelectTab={store.setAppTab}
        onSelectPreset={(p) => void loadPreset(p)}
        onToggleZoneBanners={() => store.setShowZoneBanners(!store.showZoneBanners)}
        onReset={handleResetToV1}
        onChangeQuality={store.setQualityPreset}
        onChangeCharacterQuality={store.setCharacterQuality}
        onToggleFullscreen={handleToggleFullscreen}
        onToggleSound={() => {
          const next = !soundEnabled;
          setSoundEnabled(next);
          weddingAudio.setEnabled(next);
        }}
        onTogglePresentation={() => {
          const next = !presentationMode;
          setPresentationMode(next);
          store.setLeftSidebarOpen(!next);
          store.setRightPanelOpen(false);
          store.setShowZoneBanners(!next);
        }}
        onOpenExecutionDetails={() => setExecModalOpen(true)}
      />

      {store.errorMsg && (
        <div className="bg-red-50 border-b border-red-200 px-4 py-2 text-xs text-red-900 flex items-center justify-between">
          <span>
            <strong>Error:</strong> {store.errorMsg}
          </span>
          <button
            type="button"
            onClick={() => store.setError(null)}
            className="underline font-semibold cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      <div className="flex-1 flex min-h-0 relative">
        {store.isLoading && <LoadingOverlay stage={loadingStage} />}

        {/* Left Collapsible Scenario & Zone Panel */}
        {store.appTab === 'hall_3d' && (
          <LeftSidebar
            isOpen={store.leftSidebarOpen}
            selectedPreset={store.selectedPreset}
            v1State={store.v1State}
            disruptionRequest={store.disruptionRequest}
            sampleDisruptions={sampleDisruptions}
            sampleLabel={sampleLabel}
            repairResponse={store.repairResponse}
            viewMode={store.viewMode}
            isLoading={store.isLoading}
            onToggleOpen={() => store.setLeftSidebarOpen(!store.leftSidebarOpen)}
            onSelectPreset={(p) => void loadPreset(p)}
            onChangeDisruptionRequest={store.setDisruptionRequest}
            onRunQuietRepair={() => void executeRepair(store.activeOverrides)}
            onOpenCompare={() => store.setAppTab('compare')}
            onReset={handleResetToV1}
            onFocusZone={(z) => {
              store.selectZone(z);
              const map = {
                HEATED: 'zone_heated',
                MAIN_HALL: 'zone_main',
                ENTRANCE_DRAUGHTY: 'zone_entrance',
                RESERVE: 'zone_reserve',
              } as const;
              store.setCameraMode(map[z]);
            }}
          />
        )}

        {/* MAIN VIEWPORT */}
        {store.appTab === 'hall_3d' && store.v1State && store.layout && store.quietPlan && (
          <main className="flex-1 relative min-w-0 min-h-0 bg-[#F6EBDD]">
            <WebGLErrorBoundary fallback={fallback2D}>
              <WeddingScene
                v1State={store.v1State}
                layout={store.layout}
                preset={store.selectedPreset}
                plan={store.quietPlan}
                disruptionRequest={store.disruptionRequest}
                response={store.repairResponse}
                viewMode={store.viewMode}
                cameraMode={store.cameraMode}
                zoneLens={store.zoneLens}
                quality={store.qualityPreset}
                characterQuality={store.characterQuality}
                showZoneBanners={store.showZoneBanners}
                selectedTableId={store.selectedTableId}
                selectedGuestId={store.selectedGuestId}
                cinematicActive={store.cinematicActive}
                showPerf={showPerf}
                onPerfUpdate={setPerfSnap}
                onSelectTable={(tid) => store.selectTable(tid || null)}
                onSelectGuest={(gid) => store.selectGuest(gid)}
                onSelectZone={(z) => {
                  store.selectZone(z);
                  const map = {
                    HEATED: 'zone_heated',
                    MAIN_HALL: 'zone_main',
                    ENTRANCE_DRAUGHTY: 'zone_entrance',
                    RESERVE: 'zone_reserve',
                  } as const;
                  store.setCameraMode(map[z]);
                }}
                onFinishCinematic={() => store.setCinematicActive(false)}
                onUserInteract={() => {
                  if (store.cinematicActive) store.setCinematicActive(false);
                }}
              />
            </WebGLErrorBoundary>

            <FloatingControls
              zoneLens={store.zoneLens}
              cameraMode={store.cameraMode}
              cinematicActive={store.cinematicActive}
              isPlaying={store.isPlaying}
              playbackSpeed={store.playbackSpeed}
              uiTimeSec={store.uiTimeSec}
              plan={store.quietPlan}
              leftSidebarOpen={store.leftSidebarOpen}
              onChangeZoneLens={store.setZoneLens}
              onChangeCameraMode={store.setCameraMode}
              onSkipCinematic={() => store.setCinematicActive(false)}
              onTogglePlay={handleTogglePlay}
              onReplay={handleReplay}
              onSeek={store.seekTime}
              onChangeSpeed={store.setPlaybackSpeed}
              onToggleFullscreen={handleToggleFullscreen}
            />
            {showPerf && <PerfOverlay snap={perfSnap} />}
          </main>
        )}

        {/* COMPARE / ALGORITHM BATTLE MODE */}
        {store.appTab === 'compare' &&
          store.v1State &&
          store.layout &&
          store.quietPlan &&
          store.baselinePlan &&
          store.repairResponse && (
            <BattleModeView
              v1State={store.v1State}
              layout={store.layout}
              preset={store.selectedPreset}
              disruptionRequest={store.disruptionRequest}
              baselinePlan={store.baselinePlan}
              quietPlan={store.quietPlan}
              response={store.repairResponse}
              cameraMode={store.cameraMode}
              quality={store.qualityPreset}
              isPlaying={store.isPlaying}
              playbackSpeed={store.playbackSpeed}
              uiTimeSec={store.uiTimeSec}
              onTogglePlay={handleTogglePlay}
              onReplay={handleReplay}
              onSeek={store.seekTime}
              onChangeSpeed={store.setPlaybackSpeed}
              onExitCompare={() => store.setAppTab('hall_3d')}
            />
          )}

        {store.appTab === 'compare' &&
          (!store.repairResponse || store.repairResponse.status !== 'SOLVED') && (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-3">
              <h3 className="font-serif-display text-3xl font-bold text-[#780C28]">
                Run Quiet Repair First
              </h3>
              <p className="text-sm text-[#301D21]/75 max-w-md">
                Algorithm Battle Mode compares a solved Quiet Repair plan against the Hungarian-aligned
                Full Re-Solve baseline side by side in 3D.
              </p>
              <button
                type="button"
                onClick={() => {
                  store.setAppTab('hall_3d');
                  void executeRepair(store.activeOverrides);
                }}
                className="px-5 py-2.5 rounded-xl bg-[#780C28] text-[#FFF9F2] border border-[#C8A45C] text-xs font-semibold cursor-pointer"
              >
                Run Quiet Repair Now
              </button>
            </div>
          )}

        {/* DEDICATED 2D FLOOR PLAN PAGE (Floor Grid & Table Inspector only) */}
        {store.appTab === 'floor_plan' && store.v1State && active2DState && (
          <div className="flex-1 overflow-auto bg-[#F6EBDD]/40 p-4 space-y-4">
            <div className="max-w-[1600px] mx-auto flex flex-wrap items-center justify-between gap-3 bg-[#FFF9F2] border border-[#C8A45C]/45 rounded-2xl px-4 py-3 shadow-xs">
              <div>
                <h2 className="font-serif-display text-xl font-bold text-[#780C28]">
                  2D Banquet Floor Plan
                </h2>
                <p className="text-xs text-[#301D21]/70">
                  Interactive table-by-table seating map across all four venue zones. Click any table to inspect guests.
                </p>
              </div>
              {store.repairResponse && (
                <div className="flex items-center gap-1 bg-[#F6EBDD] p-1 rounded-xl border border-[#C8A45C]/40 text-xs font-semibold">
                  {(
                    [
                      { id: 'v1' as const, label: 'v1 Locked' },
                      {
                        id: 'quiet_repair' as const,
                        label: 'Quiet Repair',
                        disabled:
                          store.repairResponse.status !== 'SOLVED' ||
                          !store.repairResponse.quiet_repair.state,
                      },
                      {
                        id: 'baseline' as const,
                        label: 'Full Re-Solve',
                        disabled: !store.repairResponse.full_resolve_baseline?.state,
                      },
                    ]
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={opt.disabled}
                      onClick={() => store.setViewMode(opt.id)}
                      className={`px-3 py-1 rounded-lg transition cursor-pointer disabled:opacity-40 ${
                        store.viewMode === opt.id
                          ? 'bg-[#780C28] text-[#FFF9F2]'
                          : 'text-[#301D21]/80 hover:bg-[#FFF9F2]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="max-w-[1600px] mx-auto grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
              <div className={store.selectedTableId ? 'xl:col-span-8' : 'xl:col-span-12'}>
                <HallGrid
                  tables={active2DState.tables}
                  metricsMap={metrics2D}
                  diffsMap={diffs2D}
                  viewMode={store.viewMode}
                  selectedTableId={store.selectedTableId}
                  onSelectTable={(tid) => store.selectTable(tid)}
                />
              </div>
              {store.selectedTableId && metrics2D[store.selectedTableId] && (
                <div className="xl:col-span-4">
                  <TableInspector
                    metrics={metrics2D[store.selectedTableId]}
                    diff={diffs2D[store.selectedTableId]}
                    viewMode={store.viewMode}
                    onClose={() => store.selectTable(null)}
                  />
                </div>
              )}
            </div>
          </div>
        )}

        {/* DEDICATED INSIGHTS PAGE (KPIs, Blocker Diagnostics, Audit Trail, Usher Sheet, Proof only) */}
        {store.appTab === 'insights' && store.v1State && store.disruptionRequest && v1Kpis && (
          <div className="flex-1 overflow-auto bg-[#F6EBDD]/40 py-4 space-y-4">
            <KpiBanner
              v1Kpis={v1Kpis}
              disruptionRequest={store.disruptionRequest}
              repairResponse={store.repairResponse}
              proof={proof2D}
              viewMode={store.viewMode}
              onChangeViewMode={(m) => store.setViewMode(m)}
            />
            {store.repairResponse?.status === 'UNSOLVABLE' &&
              store.repairResponse.quiet_repair.blocker_diagnostics && (
                <BlockerPanel
                  diagnostics={store.repairResponse.quiet_repair.blocker_diagnostics}
                  activeOverrides={store.activeOverrides}
                  isLoading={store.isLoading}
                  onApplyOverride={(key) => {
                    const next: Overrides = { ...store.activeOverrides, [key]: true };
                    void executeRepair(next);
                  }}
                />
              )}
            <div className="max-w-[1880px] mx-auto px-4">
              <SidePanel
                disruptionRequest={store.disruptionRequest}
                repairResponse={store.repairResponse}
                proof={proof2D}
              />
            </div>
          </div>
        )}

        {/* RIGHT CONTEXTUAL DRAWER */}
        {store.appTab === 'hall_3d' && store.v1State && (
          <RightDrawer
            isOpen={store.rightPanelOpen}
            activeTab={store.rightPanelTab}
            v1State={store.v1State}
            disruptionRequest={store.disruptionRequest}
            repairResponse={store.repairResponse}
            viewMode={store.viewMode}
            plan={store.quietPlan}
            selectedTableId={store.selectedTableId}
            selectedGuestId={store.selectedGuestId}
            selectedZoneId={store.selectedZoneId}
            activeOverrides={store.activeOverrides}
            isLoading={store.isLoading}
            onClose={() => store.setRightPanelOpen(false)}
            onChangeTab={store.setRightPanelTab}
            onSelectGuest={(gid) => store.selectGuest(gid)}
            onSelectTable={(tid) => store.selectTable(tid)}
            onFollowGuest={(gid) => {
              store.selectGuest(gid);
              store.setCameraMode('guest_follow');
            }}
            onFocusTable={(tid) => {
              store.selectTable(tid);
              store.setCameraMode('table_inspect');
            }}
            onApplyOverride={(key) => {
              const next: Overrides = { ...store.activeOverrides, [key]: true };
              void executeRepair(next);
            }}
            onOpenCompare={() => store.setAppTab('compare')}
          />
        )}
      </div>

      <ExecutionDetailsModal
        isOpen={execModalOpen}
        connectionStatus={store.connectionStatus}
        response={store.repairResponse}
        onClose={() => setExecModalOpen(false)}
      />
    </div>
  );
}

export default App;
