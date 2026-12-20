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

function normalizePresetPayload(
  presetId: PresetId,
  raw: unknown,
  startEmpty: boolean,
): PresetBundle {
  const obj = raw as Record<string, unknown>;
  const v1 = (obj.v1_state ?? obj.venue_state ?? obj.state) as VenueState | undefined;
  const req = (obj.disruption_request ?? obj.request) as DisruptionRequest | undefined;
  if (!v1 || !req) {
    throw new Error(`Invalid preset payload received for ${presetId}`);
  }
  const sampleDisruptions = req.disruptions ?? [];
  const sampleLabel = req.scenario_label;
  return {
    preset: presetId,
    v1_state: v1,
    disruption_request: startEmpty
      ? {
          ...req,
          scenario_label: 'Custom User Disruptions',
          disruptions: [],
        }
      : req,
    sample_disruptions: sampleDisruptions,
    sample_label: sampleLabel,
  };
}

export async function fetchPreset(
  presetId: PresetId,
  startEmpty = true,
): Promise<PresetBundle> {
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
    return normalizePresetPayload(presetId, data, startEmpty);
  }

  // Try local Python server via Vite /api proxy first
  try {
    const res = await fetch(`/api?preset=${encodeURIComponent(presetId)}`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
    if (res.ok) {
      const data = await res.json();
      return normalizePresetPayload(presetId, data, startEmpty);
    }
  } catch {
    // Fall back to static mock JSON if local_server.py is not running
  }

  const mock = await loadMockPreset(presetId);
  return normalizePresetPayload(presetId, mock, startEmpty);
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

  if (!effectiveRequest.disruptions || effectiveRequest.disruptions.length === 0) {
    throw new Error(
      'Please enter at least one occurring change (late RSVP, feud/exclusion, heater/zone change, or cancellation) before running Quiet Repair.',
    );
  }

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

  // Try local Python Quiet-Repair server (/api -> http://127.0.0.1:8000)
  try {
    const res = await fetch('/api', {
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
    if (res.ok) {
      return (await res.json()) as RepairResponse;
    }
    if (res.status >= 400 && res.status < 500) {
      const errJson = (await res.json().catch(() => null)) as { error?: string } | null;
      throw new Error(errJson?.error || `Solver rejected request (${res.status})`);
    }
  } catch (err) {
    // Re-throw explicit 4xx validation/solver errors from local_server.py
    if (err instanceof Error && !err.message.includes('Failed to fetch')) {
      throw err;
    }
  }

  // Fallback to static mocks only when the request matches an unmodified preset/golden fixture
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

  const mock = await loadMockPreset(inferredPreset);
  const matchesPresetSample =
    JSON.stringify(effectiveRequest.disruptions) ===
    JSON.stringify(mock.disruption_request.disruptions);

  if (!matchesPresetSample) {
    throw new Error(
      'Local Python solver server is not running. Start it in a terminal with: python tools/local_server.py',
    );
  }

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

  return {
    ...mock.response,
    aws_meta: {
      ...mock.response.aws_meta,
      execution_mode: 'LOCAL_STUB',
    },
  };
}
