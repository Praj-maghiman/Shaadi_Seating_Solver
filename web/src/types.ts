export type Zone = 'HEATED' | 'MAIN_HALL' | 'ENTRANCE_DRAUGHTY';

export interface Table {
  table_id: string;
  label: string;
  zone: Zone;
  capacity: number;
  is_accessible: boolean;
  max_wheelchairs: number;
  is_flex_table: boolean;
  adjacent_ids: string[];
}

export interface Guest {
  guest_id: string;
  name: string;
  household_id: string;
  is_elder: boolean;
  is_wheelchair: boolean;
  caregiver_id: string | null;
}

export interface Unit {
  unit_id: string;
  is_atomic: boolean;
  guest_ids: string[];
  seat_equiv: number;
  wheelchair_count: number;
  has_elder: boolean;
  assigned_table_id: string | null;
}

export interface Household {
  household_id: string;
  name: string;
  is_pinned: boolean;
  is_flex: boolean;
  units: Unit[];
}

export interface Exclusion {
  guest_a: string;
  guest_b: string;
  label: string;
}

export interface VenueState {
  event_id: string;
  version: number;
  tables: Table[];
  guests: Record<string, Guest>;
  households: Household[];
  exclusions: Exclusion[];
}

export type Disruption =
  | {
      type: 'ADD_HOUSEHOLD';
      household: Household;
      guests: Record<string, Guest>;
    }
  | {
      type: 'ADD_EXCLUSION';
      exclusion: Exclusion;
    }
  | {
      type: 'DOWNGRADE_TABLE_ZONE';
      table_id: string;
      new_zone: Zone;
    }
  | {
      type: 'CANCEL_HOUSEHOLD';
      household_id: string;
    };

export interface Overrides {
  allow_main_hall_elder: boolean;
  allow_unpin_non_elder: boolean;
  activate_flex_accessible: boolean;
}

export interface DisruptionRequest {
  event_id: string;
  base_version: number;
  scenario_label: string;
  disruptions: Disruption[];
  overrides: Overrides;
}

export type HardRuleCode = 'H1' | 'H2' | 'H3' | 'H4' | 'H5' | 'H6';

export interface HardViolation {
  code: HardRuleCode;
  message: string;
  entity_ids: string[];
}

export interface SoftMetrics {
  moved_guests: number;
  moved_units: number;
  disrupted_households: number;
  flex_seats_used: number;
  elder_warm_satisfaction: number;
}

export interface ValidationReport {
  is_valid: boolean;
  hard_violations: HardViolation[];
  soft_metrics: SoftMetrics;
  summary: string;
}

export type AuditTemplateId =
  | 'TPL_RELOCATE_NON_ELDER'
  | 'TPL_SEAT_NEW_UNIT'
  | 'TPL_SPLIT_FEUD_PAIR'
  | 'TPL_ACTIVATE_FLEX'
  | 'TPL_CANCEL_HOUSEHOLD';

export interface AuditCard {
  card_id: string;
  template_id: AuditTemplateId;
  title: string;
  summary: string;
  reason_code: string;
  affected_unit_ids: string[];
  from_table_id: string | null;
  to_table_id: string | null;
  guest_delta: number;
}

export type UsherAction = 'MOVE' | 'SEAT_NEW' | 'REMOVE' | 'STAY';

export interface UsherChangeRow {
  unit_id: string;
  household_name: string;
  guest_names: string[];
  guest_count: number;
  seat_equiv: number;
  from_table_id: string | null;
  from_table_label: string | null;
  to_table_id: string | null;
  to_table_label: string | null;
  action: UsherAction;
  notes: string;
}

export interface BlockingConstraint {
  code: HardRuleCode;
  description: string;
  deficit_seats: number;
  deficit_wheelchair_slots: number;
  affected_table_ids: string[];
}

export interface OverridePreview {
  override_key: keyof Overrides;
  label: string;
  description: string;
  predicted_status: 'SOLVED' | 'UNSOLVABLE';
  estimated_moved_guests: number;
  tradeoff_summary: string;
}

export interface BlockerDiagnostics {
  reason_summary: string;
  blocking_constraints: BlockingConstraint[];
  override_previews: OverridePreview[];
}

export interface QuietRepairResult {
  state: VenueState | null;
  validation: ValidationReport;
  audit_trail: AuditCard[];
  usher_change_sheet: UsherChangeRow[];
  blocker_diagnostics: BlockerDiagnostics | null;
}

export interface BaselineResult {
  state: VenueState | null;
  validation: ValidationReport;
}

export interface AwsMeta {
  request_id: string;
  duration_ms: number;
  dynamodb_version: number;
  execution_mode: 'LOCAL_STUB' | 'LOCAL_SOLVER' | 'AWS_LAMBDA';
}

export interface RepairResponse {
  event_id: string;
  version: number;
  status: 'SOLVED' | 'UNSOLVABLE';
  quiet_repair: QuietRepairResult;
  full_resolve_baseline: BaselineResult | null;
  aws_meta: AwsMeta;
}

export type PresetId =
  | 'nri_ballroom_400'
  | 'destination_240'
  | 'unsolvable_overload';

export type ViewMode = 'v1' | 'baseline' | 'quiet_repair';

export interface PresetBundle {
  preset: PresetId;
  v1_state: VenueState;
  disruption_request: DisruptionRequest;
  sample_disruptions?: Disruption[];
  sample_label?: string;
}

export type AppTab = 'hall_3d' | 'compare' | 'floor_plan' | 'insights';

export type CameraMode =
  | 'isometric'
  | 'top_down'
  | 'cinematic'
  | 'wedding_moments'
  | 'wedding_entrance'
  | 'stage_camera'
  | 'bride_groom'
  | 'photographer_view'
  | 'guest_eye_level'
  | 'table_inspect'
  | 'guest_follow'
  | 'zone_heated'
  | 'zone_main'
  | 'zone_entrance'
  | 'zone_reserve';

export type ZoneLensMode =
  | 'natural'
  | 'temperature'
  | 'accessibility'
  | 'constraint'
  | 'movement'
  | 'capacity';

export type QualityPreset = 'auto' | 'high' | 'balanced' | 'performance';

export type CharacterQuality = 'auto' | 'enhanced' | 'standard';

export type ConnectionStatus = 'demo' | 'connecting' | 'connected' | 'failed';

export type RightPanelTab = 'inspector' | 'audit' | 'usher' | 'proof';

