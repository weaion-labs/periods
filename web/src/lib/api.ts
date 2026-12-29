import type {
  Attacker,
  AlertEvent,
  AuthSession,
  AlertProviderInput,
  AlertProviderView,
  ConfigRevisionEntry,
  ConfigState,
  Incident,
  LiveValidationReport,
  MaintenanceWindow,
  MonitorConfig,
  MonitorView,
  OverviewPayload,
  ProbeResult,
  SecurityView,
  TrafficView,
} from '../types/periods'

export const UNAUTHORIZED_EVENT = 'periods:unauthorized'

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(init?.headers as Record<string, string> | undefined),
  }
  const res = await fetch(path, {
    credentials: 'same-origin',
    ...init,
    headers,
  })
  if (res.status === 401 && !path.startsWith('/api/v1/auth/')) {
    // Session missing or expired: let the auth gate show the login screen.
    window.dispatchEvent(new Event(UNAUTHORIZED_EVENT))
  }
  if (!res.ok) {
    let msg = `HTTP ${res.status}`
    try {
      const body = await res.json()
      if (body?.error) msg = body.error
    } catch {
      // ignore
    }
    throw new Error(msg)
  }
  return res.json() as Promise<T>
}

export const api = {
  getOverview(history = 48): Promise<OverviewPayload> {
    return request<OverviewPayload>(`/api/v1/overview?history=${history}`)
  },

  getMonitorDetail(id: string, history = 120): Promise<MonitorView> {
    return request<MonitorView>(`/api/v1/monitors/${encodeURIComponent(id)}?history=${history}`)
  },

  createMonitor(payload: Partial<MonitorConfig>): Promise<MonitorConfig> {
    return request<MonitorConfig>('/api/v1/monitors', {
      method: 'POST',
      body: JSON.stringify(payload),
    })
  },

  updateMonitor(id: string, payload: Partial<MonitorConfig>): Promise<MonitorConfig> {
    return request<MonitorConfig>(`/api/v1/monitors/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    })
  },

  deleteMonitor(id: string): Promise<{ deleted: string }> {
    return request<{ deleted: string }>(`/api/v1/monitors/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    })
  },

  testMonitor(payload: Partial<MonitorConfig>): Promise<ProbeResult> {
    return request<ProbeResult>('/api/v1/monitors/test', {
      method: 'POST',
      body: JSON.stringify(payload),
    })
  },

  triggerProbe(id: string): Promise<ProbeResult> {
    return request<ProbeResult>(`/api/v1/monitors/${encodeURIComponent(id)}/probe`, {
      method: 'POST',
    })
  },

  togglePause(id: string): Promise<MonitorConfig> {
    return request<MonitorConfig>(`/api/v1/monitors/${encodeURIComponent(id)}/pause`, {
      method: 'POST',
    })
  },

  triggerAll(): Promise<{ triggered: number }> {
    return request<{ triggered: number }>('/api/v1/probe-all', { method: 'POST' })
  },

  getIncidents(status = 'all'): Promise<Incident[]> {
    return request<Incident[]>(`/api/v1/incidents?status=${status}&limit=100`)
  },

  getAlerts(): Promise<AlertEvent[]> {
    return request<AlertEvent[]>('/api/v1/alerts?limit=60')
  },

  getProviders(): Promise<AlertProviderView[]> {
    return request<AlertProviderView[]>('/api/v1/alerts/providers')
  },

  upsertProvider(payload: AlertProviderInput): Promise<AlertProviderView> {
    return request<AlertProviderView>('/api/v1/alerts/providers', {
      method: 'POST',
      body: JSON.stringify(payload),
    })
  },

  deleteProvider(id: string): Promise<{ deleted: string }> {
    return request<{ deleted: string }>(`/api/v1/alerts/providers/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    })
  },

  testProvider(id: string): Promise<AlertEvent> {
    return request<AlertEvent>(`/api/v1/alerts/providers/${encodeURIComponent(id)}/test`, {
      method: 'POST',
    })
  },

  resolveIncident(id: string): Promise<Incident> {
    return request<Incident>(`/api/v1/incidents/${encodeURIComponent(id)}/resolve`, { method: 'POST' })
  },

  clearIncidents(status: 'resolved' | 'all' = 'resolved'): Promise<{ cleared: number; status: string }> {
    return request<{ cleared: number; status: string }>(`/api/v1/incidents?status=${status}`, {
      method: 'DELETE',
    })
  },

  addMaintenance(payload: Partial<MaintenanceWindow>): Promise<MaintenanceWindow> {
    return request<MaintenanceWindow>('/api/v1/maintenance', {
      method: 'POST',
      body: JSON.stringify(payload),
    })
  },

  deleteMaintenance(id: string): Promise<{ deleted: string }> {
    return request<{ deleted: string }>(`/api/v1/maintenance/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    })
  },

  getSecurity(): Promise<SecurityView> {
    return request<SecurityView>('/api/v1/security')
  },

  getAttacker(ip: string): Promise<Attacker> {
    return request<Attacker>(`/api/v1/security/attacker?ip=${ip}`)
  },

  setCase(id: string, action: 'resolve' | 'reopen'): Promise<{ changed: number }> {
    return request(`/api/v1/security/cases/${encodeURIComponent(id)}/${action}`, { method: 'POST' })
  },

  resolveAllCases(): Promise<{ changed: number }> {
    return request('/api/v1/security/resolve-all', { method: 'POST' })
  },

  getTraffic(days: number): Promise<TrafficView> {
    return request<TrafficView>(`/api/v1/traffic?days=${days}`)
  },

  // Secure HttpOnly Cookie Auth
  login(token: string): Promise<{ authenticated: boolean }> {
    return request<{ authenticated: boolean }>('/api/v1/auth/login', {
      method: 'POST',
      body: JSON.stringify({ token }),
    })
  },

  getSession(): Promise<AuthSession> {
    return request<AuthSession>('/api/v1/auth/session')
  },

  loginWithPassword(password: string): Promise<{ authenticated: boolean; expires_at?: string }> {
    return request<{ authenticated: boolean; expires_at?: string }>('/api/v1/auth/login', {
      method: 'POST',
      body: JSON.stringify({ password }),
    })
  },

  logout(): Promise<{ authenticated: boolean }> {
    return request<{ authenticated: boolean }>('/api/v1/auth/logout', {
      method: 'POST',
    })
  },

  // Live YAML Config Studio
  getConfigState(): Promise<ConfigState> {
    return request<ConfigState>('/api/v1/config/state')
  },

  updateSettings(payload: {
    revision: string
    title: string
    subtitle: string
    public_status: boolean
    metrics: boolean
  }): Promise<{ applied: boolean; revision: string; yaml: string; report: LiveValidationReport; revisions: ConfigRevisionEntry[] }> {
    return request('/api/v1/config/settings', { method: 'PUT', body: JSON.stringify(payload) })
  },

  validateYAML(yaml: string): Promise<LiveValidationReport> {
    return request<LiveValidationReport>('/api/v1/config/validate', {
      method: 'POST',
      body: JSON.stringify({ yaml }),
    })
  },

  applyYAML(
    yaml: string,
    revision: string
  ): Promise<{
    applied: boolean
    revision: string
    yaml: string
    report: LiveValidationReport
    revisions: ConfigRevisionEntry[]
  }> {
    return request('/api/v1/config/yaml', {
      method: 'PUT',
      headers: { 'X-Periods-Revision': revision },
      body: JSON.stringify({ yaml }),
    })
  },

  rollbackConfig(revision: string): Promise<{
    rolled_back: boolean
    revision: string
    yaml: string
    revisions: ConfigRevisionEntry[]
  }> {
    return request('/api/v1/config/rollback', {
      method: 'POST',
      body: JSON.stringify({ revision }),
    })
  },
}
