export type MonitorStatus = 'up' | 'degraded' | 'down' | 'maintenance' | 'paused' | 'pending'
export type MonitorProtocol = 'http' | 'tcp' | 'dns' | 'tls' | 'ws'

export interface DNSConfig {
  query_name?: string
  query_type?: string
  resolver?: string
}

export interface MonitorAlertRule {
  provider: string
  failure_threshold?: number
  success_threshold?: number
  send_on_resolved?: boolean
  cooldown?: string
  description?: string
}

export interface MonitorConfig {
  id: string
  name: string
  group: string
  description?: string
  type: MonitorProtocol
  url: string
  method?: string
  headers?: Record<string, string>
  body?: string
  interval: string
  timeout: string
  degraded_threshold_ms?: number
  insecure?: boolean
  follow_redirects?: boolean
  dns?: DNSConfig
  conditions: string[]
  alerts?: MonitorAlertRule[]
  tags?: string[]
  paused: boolean
}

export interface ConditionResult {
  condition: string
  success: boolean
  actual?: string
  error?: string
}

export interface TimingBreakdown {
  dns_ms: number
  tcp_ms: number
  tls_ms: number
  ttfb_ms: number
  transfer_ms: number
  total_ms: number
}

export interface TLSInfo {
  version: string
  cipher_suite: string
  issuer: string
  subject: string
  not_after: string
  expiry_hours: number
  expiry_days: number
  dns_names?: string[]
  verified: boolean
}

export interface DNSInfo {
  query_name: string
  query_type: string
  resolver: string
  rcode: string
  answers?: string[]
}

export interface ProbeResult {
  id: string
  monitor_id: string
  timestamp: string
  status: MonitorStatus
  success: boolean
  status_code?: number
  connected: boolean
  duration_ms: number
  timing: TimingBreakdown
  tls?: TLSInfo
  dns?: DNSInfo
  ip?: string
  protocol: string
  condition_results: ConditionResult[]
  errors?: string[]
  body_preview?: string
}

export interface MonitorStats {
  total_checks: number
  failed_checks: number
  uptime_1h: number
  uptime_24h: number
  uptime_7d: number
  uptime_30d: number
  uptime_90d?: number
  avg_latency_ms: number
  min_latency_ms: number
  max_latency_ms: number
  p50_latency_ms: number
  p95_latency_ms: number
  p99_latency_ms: number
}

export interface Incident {
  id: string
  monitor_id: string
  monitor_name: string
  group: string
  status: 'open' | 'resolved'
  severity: 'critical' | 'degraded'
  started_at: string
  resolved_at?: string
  duration_seconds: number
  failure_count: number
  summary: string
  failed_conditions?: string[]
}

export interface AlertProviderView {
  id: string
  name: string
  type: string
  enabled: boolean
  default: boolean
  configured: boolean
  url?: string
  url_preview?: string
  topic?: string
  priority?: string
  click_url?: string
  chat_id?: string
  has_token?: boolean
  smtp_host?: string
  smtp_port?: number
  smtp_tls?: string
  from?: string
  to?: string[]
  username?: string
}

export interface AlertProviderInput {
  id?: string
  name: string
  type: 'ntfy' | 'email' | 'webhook' | 'discord' | 'slack' | 'telegram'
  enabled: boolean
  default: boolean
  url?: string
  token?: string
  username?: string
  password?: string
  chat_id?: string
  topic?: string
  priority?: string
  click_url?: string
  smtp_host?: string
  smtp_port?: number
  smtp_tls?: string
  from?: string
  to?: string[]
}

export interface ConfigDiff {
  added_monitors: string[]
  modified_monitors: string[]
  removed_monitors: string[]
  unchanged_monitors: number
  providers_changed: boolean
  maintenance_changed: boolean
  settings_changed: boolean
}

export interface LiveValidationReport {
  valid: boolean
  errors?: string[]
  warnings?: string[]
  diagnostics?: LintDiagnostic[]
  monitor_count: number
  provider_count: number
  diff: ConfigDiff
}

export interface LintDiagnostic {
  line?: number
  severity: 'error' | 'warning'
  path?: string
  message: string
}

export interface ConfigRevisionEntry {
  revision: string
  timestamp: string
  summary: string
  monitors: number
}

export interface AuthSession {
  auth_required: boolean
  password_required: boolean
  authenticated: boolean
  session_timeout_seconds: number
  expires_at?: string
  live_config_edit_enabled: boolean
  block_private_targets: boolean
}

export interface ConfigState {
  yaml: string
  revision: string
  editable: boolean
  auth_required: boolean
  authenticated: boolean
  block_private_targets: boolean
  storage_type: string
  bind_address: string
  revisions: ConfigRevisionEntry[]
  persisted: boolean
  settings: { title: string; subtitle: string; public_status: boolean; metrics: boolean }
  security: { password_enabled: boolean; admin_token_set: boolean; session_timeout_seconds: number }
  storage: { type: string; retention_days: number; max_history_per_endpoint: number }
}

export interface AlertEvent {
  id: string
  monitor_id: string
  monitor_name: string
  provider_id: string
  provider_type: string
  event_type: 'triggered' | 'resolved' | 'test'
  success: boolean
  status_code?: number
  message: string
  error?: string
  timestamp: string
}

export interface MaintenanceWindow {
  id: string
  name: string
  description?: string
  start: string
  end: string
  days?: string[]
  targets?: string[]
  active: boolean
}

export interface MonitorView {
  config: MonitorConfig
  status: MonitorStatus
  in_maintenance: boolean
  latest?: ProbeResult
  history: ProbeResult[]
  stats: MonitorStats
  open_incident?: Incident
  traffic?: SiteCounts
  days?: DayBucket[]
}

export interface SystemSummary {
  title: string
  subtitle: string
  overall_status: 'operational' | 'degraded' | 'outage' | 'maintenance'
  readiness_score: number
  total_monitors: number
  up_count: number
  degraded_count: number
  down_count: number
  maintenance_count: number
  paused_count: number
  avg_latency_ms: number
  fleet_uptime_24h: number
  open_incidents: number
  started_at: string
  server_time: string
  auth_required: boolean
  demo_mode: boolean
}

export interface OverviewPayload {
  summary: SystemSummary
  monitors: MonitorView[]
  groups: string[]
  incidents: Incident[]
  maintenance: MaintenanceWindow[]
  providers: AlertProviderView[]
  security: SecuritySummary
  traffic_connected: boolean
}

export interface LiveFeedEntry {
  id: string
  kind: 'probe' | 'incident' | 'alert' | 'system'
  timestamp: string
  title: string
  detail: string
  status: MonitorStatus | 'info'
  latencyMs?: number
  monitorId?: string
}

export interface DayBucket {
  t: number
  n: number
  ok: number
}

export interface SiteCounts {
  hits: number
  visitors: number
  bots: number
  ai_bots: number
  errors: number
  red_flags: number
  /** Scanner tries: probes, attack strings, traps. */
  probes: number
}

export interface SecuritySummary {
  open_cases: number
  urgent: number
  ssh_bots_today: number
  sentinel_ok: boolean
}

export type Severity = 'info' | 'low' | 'medium' | 'high' | 'critical'

export interface SecurityCase {
  id: string
  rule: string
  ip: string
  status: 'open' | 'resolved'
  severity: Severity
  score: number
  title: string
  summary: string
  verdict: string
  first_seen: string
  last_seen: string
  count: number
  evidence: string[]
  recommended_next_steps: string[]
}

export interface Attacker {
  ip: string
  first_seen: string
  last_seen: string
  doors: string[]
  tries: number
  fake_keys: number
  got_in: boolean
  known: boolean
  steps: Array<{ time: string; until: string; door: string; text: string; count: number }>
}

export interface SecurityView {
  host: string
  sentinel_ok: boolean
  last_seen: string
  errors: string[]
  ssh_bots_today: number
  ssh_bots_week: number
  ssh_bots_month: number
  days: Array<{ day: string; ssh_bots: number; honey: number; traps: number; logins: number }>
  cases: SecurityCase[]
  logins: Array<{ time: string; ip: string; user: string; fresh: boolean }>
  honeyports: Array<{ name: string; port: number }>
  trap_hosts: string[]
  wanted_paths: Array<{ name: string; hits: number }>
  wanted_names: Array<{ name: string; hits: number }>
  canaries: number
  baits: number
  watch: Array<{ name: string; hits: number }>
  attackers: Attacker[]
}

export interface SiteTraffic extends SiteCounts {
  host: string
  monitor_id: string
  name: string
  group: string
  bytes: number
  days: Array<Omit<SiteCounts, 'probes'> & { day: string }>
  top_paths: Array<{ name: string; hits: number }>
  top_bots: Array<{ name: string; hits: number }>
}

export interface TrafficFlag {
  time: string
  ip: string
  host: string
  path: string
  kind: string
  severity: Severity
  detail: string
  red: boolean
  count: number
  hosts: string[]
}

export interface TrafficView {
  connected: boolean
  updated_at: string
  days: number
  sites: SiteTraffic[]
  flags: TrafficFlag[]
}
