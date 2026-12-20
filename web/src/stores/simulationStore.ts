import { create } from 'zustand';
import type {
  AppTab,
  CameraMode,
  CharacterQuality,
  ConnectionStatus,
  DisruptionRequest,
  Overrides,
  PresetId,
  QualityPreset,
  RepairResponse,
  RightPanelTab,
  VenueState,
  ViewMode,
  ZoneLensMode,
} from '../types';
import type { SimulationPlan } from '../simulation/simulationAdapter';
import type { VenueLayout } from '../simulation/venueLayout';

/**
 * High-frequency mutable clock shared by Three.js useFrame loops and the timeline scrubber
 * without causing 60fps React re-renders across the UI.
 */
export const simClock = {
  timeSec: 0,
  isPlaying: false,
  speed: 1,
  duration: 0,
};

interface SimulationStore {
  appTab: AppTab;
  selectedPreset: PresetId;
  v1State: VenueState | null;
  disruptionRequest: DisruptionRequest | null;
  activeOverrides: Overrides;
  repairResponse: RepairResponse | null;
  viewMode: ViewMode;
  layout: VenueLayout | null;
  quietPlan: SimulationPlan | null;
  baselinePlan: SimulationPlan | null;

  connectionStatus: ConnectionStatus;
  isLoading: boolean;
  errorMsg: string | null;

  // UI & Inspector state
  leftSidebarOpen: boolean;
  rightPanelOpen: boolean;
  rightPanelTab: RightPanelTab;
  selectedTableId: string | null;
  selectedGuestId: string | null;
  selectedZoneId: 'HEATED' | 'MAIN_HALL' | 'ENTRANCE_DRAUGHTY' | 'RESERVE' | null;

  // 3D Viewport controls
  cameraMode: CameraMode;
  zoneLens: ZoneLensMode;
  qualityPreset: QualityPreset;
  characterQuality: CharacterQuality;
  showZoneBanners: boolean;
  isPlaying: boolean;
  playbackSpeed: number;
  uiTimeSec: number; // synced at ~15Hz for scrubber display
  cinematicActive: boolean;

  setAppTab: (tab: AppTab) => void;
  setViewMode: (mode: ViewMode) => void;
  setDisruptionRequest: (req: DisruptionRequest) => void;
  setCameraMode: (mode: CameraMode) => void;
  setZoneLens: (lens: ZoneLensMode) => void;
  setQualityPreset: (q: QualityPreset) => void;
  setCharacterQuality: (cq: CharacterQuality) => void;
  setShowZoneBanners: (show: boolean) => void;
  setLeftSidebarOpen: (open: boolean) => void;
  setRightPanelOpen: (open: boolean) => void;
  setRightPanelTab: (tab: RightPanelTab) => void;
  selectTable: (tableId: string | null) => void;
  selectGuest: (guestId: string | null) => void;
  selectZone: (zone: 'HEATED' | 'MAIN_HALL' | 'ENTRANCE_DRAUGHTY' | 'RESERVE' | null) => void;

  setPlaying: (playing: boolean) => void;
  setPlaybackSpeed: (speed: number) => void;
  seekTime: (timeSec: number) => void;
  syncUiTime: (timeSec: number) => void;
  setCinematicActive: (active: boolean) => void;

  setPresetData: (payload: {
    preset: PresetId;
    v1State: VenueState;
    disruptionRequest: DisruptionRequest;
    overrides: Overrides;
    layout: VenueLayout;
    quietPlan: SimulationPlan;
    baselinePlan: SimulationPlan | null;
    repairResponse: RepairResponse | null;
    viewMode: ViewMode;
  }) => void;
  setRepairResult: (payload: {
    response: RepairResponse;
    overrides: Overrides;
    quietPlan: SimulationPlan;
    baselinePlan: SimulationPlan | null;
    viewMode: ViewMode;
  }) => void;
  setLoading: (loading: boolean, status?: ConnectionStatus) => void;
  setConnectionStatus: (status: ConnectionStatus) => void;
  setError: (msg: string | null) => void;
}

export const useSimulationStore = create<SimulationStore>((set) => ({
  appTab: 'hall_3d',
  selectedPreset: 'nri_ballroom_400',
  v1State: null,
  disruptionRequest: null,
  activeOverrides: {
    allow_main_hall_elder: false,
    allow_unpin_non_elder: false,
    activate_flex_accessible: false,
  },
  repairResponse: null,
  viewMode: 'v1',
  layout: null,
  quietPlan: null,
  baselinePlan: null,

  connectionStatus: 'demo',
  isLoading: true,
  errorMsg: null,

  leftSidebarOpen: true,
  rightPanelOpen: false,
  rightPanelTab: 'inspector',
  selectedTableId: null,
  selectedGuestId: null,
  selectedZoneId: null,

  cameraMode: 'isometric',
  zoneLens: 'natural',
  qualityPreset: 'auto',
  characterQuality: 'auto',
  showZoneBanners: true,
  isPlaying: false,
  playbackSpeed: 1,
  uiTimeSec: 0,
  cinematicActive: true,

  setAppTab: (appTab) => set({ appTab }),
  setViewMode: (viewMode) => set({ viewMode }),
  setDisruptionRequest: (disruptionRequest) => set({ disruptionRequest }),
  setCameraMode: (cameraMode) => set({ cameraMode, cinematicActive: cameraMode === 'cinematic' }),
  setZoneLens: (zoneLens) => set({ zoneLens }),
  setQualityPreset: (qualityPreset) => set({ qualityPreset }),
  setCharacterQuality: (characterQuality) => set({ characterQuality }),
  setShowZoneBanners: (showZoneBanners) => set({ showZoneBanners }),
  setLeftSidebarOpen: (leftSidebarOpen) => set({ leftSidebarOpen }),
  setRightPanelOpen: (rightPanelOpen) => set({ rightPanelOpen }),
  setRightPanelTab: (rightPanelTab) => set({ rightPanelTab, rightPanelOpen: true }),

  selectTable: (tableId) =>
    set({
      selectedTableId: tableId,
      selectedGuestId: null,
      selectedZoneId: null,
      rightPanelOpen: Boolean(tableId),
      rightPanelTab: 'inspector',
    }),

  selectGuest: (guestId) =>
    set({
      selectedGuestId: guestId,
      selectedZoneId: null,
      rightPanelOpen: Boolean(guestId),
      rightPanelTab: 'inspector',
    }),

  selectZone: (zone) =>
    set({
      selectedZoneId: zone,
      selectedTableId: null,
      selectedGuestId: null,
      rightPanelOpen: Boolean(zone),
      rightPanelTab: 'inspector',
    }),

  setPlaying: (isPlaying) => {
    simClock.isPlaying = isPlaying;
    set({ isPlaying });
  },

  setPlaybackSpeed: (playbackSpeed) => {
    simClock.speed = playbackSpeed;
    set({ playbackSpeed });
  },

  seekTime: (timeSec) => {
    const clamped = Math.max(0, Math.min(simClock.duration, timeSec));
    simClock.timeSec = clamped;
    set({ uiTimeSec: clamped });
  },

  syncUiTime: (uiTimeSec) => set({ uiTimeSec }),
  setCinematicActive: (cinematicActive) => set({ cinematicActive }),

  setPresetData: ({
    preset,
    v1State,
    disruptionRequest,
    overrides,
    layout,
    quietPlan,
    baselinePlan,
    repairResponse,
    viewMode,
  }) => {
    simClock.timeSec = 0;
    simClock.isPlaying = false;
    simClock.duration = quietPlan.totalDuration;
    set({
      selectedPreset: preset,
      v1State,
      disruptionRequest,
      activeOverrides: overrides,
      layout,
      quietPlan,
      baselinePlan,
      repairResponse,
      viewMode,
      selectedTableId: null,
      selectedGuestId: null,
      selectedZoneId: null,
      rightPanelOpen: false,
      isPlaying: false,
      uiTimeSec: 0,
      errorMsg: null,
      cameraMode: 'isometric',
      cinematicActive: true,
    });
  },

  setRepairResult: ({ response, overrides, quietPlan, baselinePlan, viewMode }) => {
    const dur = Math.max(quietPlan.totalDuration, baselinePlan?.totalDuration ?? 0);
    simClock.timeSec = 0;
    simClock.duration = dur;
    const shouldPlay = response.status === 'SOLVED' && quietPlan.totalDuration > 0;
    simClock.isPlaying = shouldPlay;
    set({
      repairResponse: response,
      activeOverrides: overrides,
      quietPlan,
      baselinePlan,
      viewMode,
      isPlaying: shouldPlay,
      uiTimeSec: 0,
      rightPanelOpen: response.status === 'UNSOLVABLE',
      rightPanelTab: response.status === 'UNSOLVABLE' ? 'inspector' : 'audit',
    });
  },

  setLoading: (isLoading, status) =>
    set((s) => ({
      isLoading,
      connectionStatus: status ?? s.connectionStatus,
    })),

  setConnectionStatus: (connectionStatus) => set({ connectionStatus }),
  setError: (errorMsg) => set({ errorMsg, isLoading: false }),
}));
