export type Phase =
  | 'INIT'
  | 'DETECTING'
  | 'GENERATING'
  | 'EXECUTING'
  | 'CLARIFYING'
  | 'FIXING'
  | 'FINISHED'

export interface MetaPayload {
  demo_trimmed: boolean | null
  snapshot_id: string | null
  note: string
  /** 服务端是否启用跨请求会话恢复（阶段 7.3 图入口）；缺省视为 false。 */
  session_persistent?: boolean
}

export interface ClarificationOption {
  id: string
  label: string
  interpretation: string
}

export interface ClarifyTurn {
  turn: number
  asked_slot: string | null
  options: ClarificationOption[]
  answer: string | null
  sql: string
  execution_ok: boolean
  ex: boolean | null
  error_code: string | null
  latency_s: number
  tokens: { input_tokens: number; output_tokens: number; total_tokens: number } | null
}

export interface ClarifyResult {
  version: string
  question: string
  turns: ClarifyTurn[]
  final_turn: number
  final_sql: string
  final_ex: boolean | null
  first_ex: boolean | null
  detection: { slot: string | null; divergent: boolean; reason: string } | null
  business_semantics: boolean
  max_turns: number
  terminated_reason: string
  state_history: string[]
}

export interface ResultPayload {
  turn: number
  columns: string[]
  rows: (string | number | null)[][]
  row_count: number
  truncated: boolean
  elapsed_ms: number
  error_code: string | null
  error_message: string | null
}

export type ChartType = 'bar' | 'line' | 'pie' | 'table'

export interface ChartPayload {
  turn: number
  type: ChartType
  source: 'rule' | 'llm'
  option: Record<string, unknown> | null
  reason: string
}

export interface ClarificationPayload {
  slot: string
  question: string
  options: ClarificationOption[]
  default_option_id: string
}

export interface TraceTable {
  name: string
  description: string
  columns: string[]
}

export interface ExplainTrace {
  parse_ok: boolean
  tables: TraceTable[]
  unknown: string[]
}

export interface ExplainPayload {
  turn: number
  summary: string
  trace: ExplainTrace
}

export interface AssistantData {
  id: string
  question: string
  phase: Phase | null
  result: ClarifyResult | null
  table: ResultPayload | null
  chart: ChartPayload | null
  explain: ExplainPayload | null
  clarify: ClarificationPayload | null
  answeredOption: string | null
  error: string | null
  status: 'running' | 'done' | 'error'
  needsClarification: boolean
  terminatedReason: string | null
}

export interface RunOption {
  run_id: string
  stage: string | null
  finished_at: string | null
  split: string | null
  sample_count: number | null
  dataset_sha256: string | null
  model: string | null
  seed: number | null
  temperature: number | null
  ex: number | null
  total: number | null
  ex_rate: number | null
  clarify_enabled: boolean
  repair_enabled: boolean
  /** 静态快照预配的对比基线；在线接口不返回。 */
  baseline_run_id?: string | null
}

export interface EvidenceIndex {
  generated_at: string
  source: { artifacts_dir: string; run_count: number }
  runs: RunOption[]
}

export interface EvidenceRunMeta {
  run_id: string
  stage: string | null
  finished_at: string | null
  split: string | null
  sample_count: number | null
  dataset_sha256: string | null
  model: string | null
  seed: number | null
  temperature: number | null
  business_semantics_version: string | null
  business_semantics_hash: string | null
  system_prompt_hash: string | null
  schema_hash: string | null
  database_manifest_sha256: string | null
  max_rows: number | null
  clarify_enabled: boolean
  repair_enabled: boolean
}

export interface BoundaryMeta {
  label: string
  value: string | number | null
}

export interface EvidenceCard {
  key: string
  label: string
  value: string
  rate: string | null
  denominator: number
  run_id: string
  note: string
}

export interface SemanticsItem {
  dimension: string | null
  assumption: string | null
}

export interface DemoUnderstood {
  category: string | null
  difficulty: string | null
  scope: string | null
  tables: string[]
  operators: string[]
  semantics: SemanticsItem[]
}

export interface ConfirmOption {
  id: string
  label: string
  interpretation: string
  default: boolean
}

export interface ConfirmBlock {
  asked_slot: string | null
  gold_slot: string | null
  oracle_outcome: string | null
  selection: string
  selection_note: string
  question: { slot: string; question: string; options: ConfirmOption[] } | null
}

export interface DemoAnswer {
  row_count: number | null
  truncated: boolean
  latency_s: number | null
  ex: boolean
  error_code: string | null
  sql: string
  note: string
}

export interface WhyClarify {
  detection_version: string | null
  slot: string | null
  divergent: boolean
  reason: string | null
  hit_note: string
  candidates: {
    option_id: string | null
    sql: string | null
    execution_ok: boolean | null
    error_code: string | null
    row_count: number | null
  }[]
  divergent_pairs: { left: string; right: string; reason: string }[]
  asked_slot: string | null
  terminated_reason: string | null
  max_turns: number | null
}

export interface SqlOrigin {
  trace: ExplainTrace
  semantics: SemanticsItem[]
  business_semantics_version: string | null
  business_semantics_hash: string | null
  system_prompt_hash: string | null
  schema_hash: string | null
  model: string | null
  temperature: number | null
  seed: number | null
  note: string
}

export interface RepairDetail {
  initial_error_code: string | null
  first_sql: string | null
  first_error_message: string | null
  repaired_sql: string | null
  repair_count: number | null
  stop_reason: string | null
  recovered: boolean
  reverted: boolean
  ex_repaired: boolean
  max_repairs: number | null
}

export interface ExecutionRepair {
  attempt_count: number
  latency_s: number | null
  row_count: number | null
  truncated: boolean
  error_code: string | null
  repair: RepairDetail | null
}

export interface VerdictBlock {
  ex: boolean
  failure_type: string | null
  attribution: {
    label: string | null
    failure_type: string | null
    source: string | null
    detail: string | null
  }
  gold_sql: string | null
  final_sql: string | null
  gold_row_count: number | null
  final_row_count: number | null
  gold_result_hash: string | null
  final_result_hash: string | null
  hash_match: boolean
  note: string
}

export interface EvidenceDemo {
  id: string
  kind: 'clear' | 'ambiguous' | 'repair'
  question: string
  understood: DemoUnderstood
  confirm: ConfirmBlock | null
  answer: DemoAnswer
  groups: {
    why_clarify: WhyClarify
    sql_origin: SqlOrigin
    execution_repair: ExecutionRepair
    verdict: VerdictBlock
  }
}

export interface ComparisonFlip {
  id: string
  question: string
  label: string
}

export interface EvidenceComparison {
  available: boolean
  issues: string[]
  baseline_run_id: string
  run_id: string
  baseline_stage: string | null
  stage: string | null
  pair_total: number
  usable: number
  insufficient_sample: boolean
  counts: {
    both_pass?: number
    fixed?: number
    regressed?: number
    both_fail?: number
    net?: number
  }
  rates: { baseline: number; candidate: number; delta: number } | null
  ci: { low: number; high: number; resamples: number; seed: number } | null
  llm_error_ids: string[]
  fixed: ComparisonFlip[]
  regressed: ComparisonFlip[]
}

export interface FalseClarify {
  count: number
  clear_total: number
  ids: string[]
  rate: number
  upper_bound: number
  sample_rule: string
  criterion: string
  detection_space: string
}

export interface ClarifyStats {
  enabled: boolean
  items: number | null
  detected: number | null
  divergent: number | null
  asked: number | null
  matched: number | null
  wrong_slot: number | null
  terminated_reasons: Record<string, number>
  degraded: number | null
  avg_turns_all: number | null
  avg_turns_asked: number | null
}

export interface RepairStats {
  enabled: boolean
  items: number | null
  triggered: number | null
  recovered: number | null
  ex_repaired: number | null
  regressed: number | null
  stop_reasons: Record<string, number>
  insufficient_sample: boolean
}

export interface EvidencePayload {
  run: EvidenceRunMeta
  available_runs: RunOption[]
  boundary: { summary: string; statements: string[]; meta: BoundaryMeta[] }
  cards: EvidenceCard[]
  attribution: { lines: string[]; counts: { label: string; count: number }[] }
  false_clarify: FalseClarify
  clarify: ClarifyStats
  repair: RepairStats
  demos: EvidenceDemo[]
  comparison: EvidenceComparison | null
  method: Record<string, string>
}

interface EventBase {
  session_id?: string | null
}

export interface SessionEvent extends EventBase {
  created_at: number
}

export type StreamEvent =
  | { event: 'session'; data: SessionEvent }
  | { event: 'phase'; data: EventBase & { phase: Phase } }
  | { event: 'turn'; data: EventBase & { result: ClarifyResult } }
  | { event: 'result'; data: EventBase & ResultPayload }
  | { event: 'explain'; data: EventBase & ExplainPayload }
  | { event: 'chart'; data: EventBase & ChartPayload }
  | { event: 'clarification'; data: EventBase & ClarificationPayload }
  | {
      event: 'done'
      data: EventBase & {
        final_turn: number
        terminated_reason: string
        needs_clarification: boolean
      }
    }
  | { event: 'error'; data: EventBase & { code: string; message: string } }
  | { event: 'message'; data: EventBase }
