import goldenVenueV1 from '../../contract/fixtures/venue_v1.json';
import goldenChangeLateRsvp from '../../contract/fixtures/change_late_rsvp.json';
import goldenResultV2 from '../../contract/fixtures/result_v2.json';
import goldenResultBlocker from '../../contract/fixtures/result_blocker.json';
import type {
  DisruptionRequest,
  Overrides,
  PresetBundle,
  PresetId,
  RepairResponse,
  VenueState,
} from './types';

const RAW_API_URL = (import.meta.env.VITE_API_URL ?? '').trim();
export const API_URL = RAW_API_URL.replace(/\/+$/, '');

export function isLiveAwsMode(): boolean {
  return API_URL.length > 0;
}

export const GOLDEN_FIXTURES = {
  venueV1: goldenVenueV1 as VenueState,
  changeLateRsvp: goldenChangeLateRsvp as DisruptionRequest,
  resultV2: goldenResultV2 as RepairResponse,
  resultBlocker: goldenResultBlocker as RepairResponse,
};

export interface PresetMeta {
  id: PresetId;
  label: string;
  shortLabel: string;
  badge: string;
}

export const PRESET_OPTIONS: PresetMeta[] = [
  {
    id: 'nri_ballroom_400',
    label: '400-Guest NRI Ballroom (Late RSVP + Feud)',
    shortLabel: '400-Guest NRI Ballroom',
    badge: '44 tables · 400 guests',
  },
  {
    id: 'destination_240',
    label: '240-Guest Destination Banquet (Heater Failure)',
    shortLabel: '240-Guest Destination',
    badge: '26 tables · 240 guests',
  },
  {
    id: 'unsolvable_overload',
    label: 'Warm-Zone Overload (Unsolvable Edge Case)',
    shortLabel: 'Warm-Zone Overload',
    badge: 'Blocker + Overrides',
  },
];

interface MockPresetFile {
  preset: PresetId;
  v1_state: VenueState;
  disruption_request: DisruptionRequest;
  response: RepairResponse;
}

interface MockOverrideFile {
  preset: PresetId;
  overrides: Overrides;
  response: RepairResponse;
}

async function loadMockPreset(presetId: PresetId): Promise<MockPresetFile> {
  switch (presetId) {
    case 'nri_ballroom_400':
      return (await import('./mocks/nri_ballroom_400.json')).default as MockPresetFile;
    case 'destination_240':
      return (await import('./mocks/destination_240.json')).default as MockPresetFile;
    case 'unsolvable_overload':
      return (await import('./mocks/unsolvable_overload.json')).default as MockPresetFile;
  }
}

async function loadUnsolvableSolvedMock(): Promise<MockOverrideFile> {
  return (await import('./mocks/unsolvable_overload_solved.json')).default as MockOverrideFile;
}

function normalizePresetPayload(presetId: PresetId, raw: unknown): PresetBundle {
  const obj = raw as Record<string, unknown>;
  const v1 = (obj.v1_state ?? obj.venue_state ?? obj.state) as VenueState | undefined;
  const req = (obj.disruption_request ?? obj.request) as DisruptionRequest | undefined;
  if (!v1 || !req) {
    throw new Error(`Invalid preset payload received for ${presetId}`);
  }
  return {
    preset: presetId,
    v1_state: v1,
    disruption_request: req,
  };
}

export async function fetchPreset(presetId: PresetId): Promise<PresetBundle> {
  if (isLiveAwsMode()) {
    const url = `${API_URL}?preset=${encodeURIComponent(presetId)}`;
    const res = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(`AWS preset fetch failed (${res.status}): ${text || res.statusText}`);
    }
    const data = await res.json();
    return normalizePresetPayload(presetId, data);
  }

  const mock = await loadMockPreset(presetId);
  return {
    preset: presetId,
    v1_state: mock.v1_state,
    disruption_request: mock.disruption_request,
  };
}

export async function runRepair(
  v1State: VenueState,
  disruptionRequest: DisruptionRequest,
  overrides?: Overrides,
  presetHint?: PresetId,
): Promise<RepairResponse> {
  const effectiveOverrides: Overrides = overrides ?? disruptionRequest.overrides;
  const effectiveRequest: DisruptionRequest = {
    ...disruptionRequest,
    overrides: effectiveOverrides,
  };

  if (isLiveAwsMode()) {
    const res = await fetch(API_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        event_id: v1State.event_id,
        base_version: v1State.version,
        v1_state: v1State,
        disruption_request: effectiveRequest,
        overrides: effectiveOverrides,
      }),
    });
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(`AWS repair invocation failed (${res.status}): ${text || res.statusText}`);
    }
    return (await res.json()) as RepairResponse;
  }

  // Fixture Mock Mode: handle golden contract fixtures directly if selected
  if (v1State.event_id === GOLDEN_FIXTURES.venueV1.event_id) {
    const hasDowngrade = effectiveRequest.disruptions.some(
      (d) => d.type === 'DOWNGRADE_TABLE_ZONE',
    );
    if (hasDowngrade && !effectiveOverrides.allow_main_hall_elder) {
      return {
        ...GOLDEN_FIXTURES.resultBlocker,
        aws_meta: {
          ...GOLDEN_FIXTURES.resultBlocker.aws_meta,
          execution_mode: 'LOCAL_STUB',
        },
      };
    }
    return {
      ...GOLDEN_FIXTURES.resultV2,
      aws_meta: {
        ...GOLDEN_FIXTURES.resultV2.aws_meta,
        execution_mode: 'LOCAL_STUB',
      },
    };
  }

  const inferredPreset: PresetId =
    presetHint ??
    (v1State.event_id.includes('DEST_240')
      ? 'destination_240'
      : v1State.event_id.includes('UNSOLVABLE')
        ? 'unsolvable_overload'
        : 'nri_ballroom_400');

  if (inferredPreset === 'unsolvable_overload' && effectiveOverrides.allow_main_hall_elder) {
    const solved = await loadUnsolvableSolvedMock();
    return {
      ...solved.response,
      aws_meta: {
        ...solved.response.aws_meta,
        execution_mode: 'LOCAL_STUB',
      },
    };
  }

  const mock = await loadMockPreset(inferredPreset);
  return {
    ...mock.response,
    aws_meta: {
      ...mock.response.aws_meta,
      execution_mode: 'LOCAL_STUB',
    },
  };
}
