import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from '../lib/api'
import type {
  AlertEvent,
  Incident,
  LiveFeedEntry,
  MonitorStats,
  MonitorStatus,
  OverviewPayload,
  ProbeResult,
} from '../types/periods'

interface ProbeEventData {
  monitor_id: string
  monitor_name: string
  group: string
  result: ProbeResult
  stats: MonitorStats
  in_maintenance: boolean
}

export function useLiveStream() {
  const [overview, setOverview] = useState<OverviewPayload | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [connected, setConnected] = useState(false)
  const [flashingIds, setFlashingIds] = useState<Record<string, number>>({})
  const [feed, setFeed] = useState<LiveFeedEntry[]>([])
  const [lastPulseAt, setLastPulseAt] = useState<string | null>(null)

  const refreshTimer = useRef<number | null>(null)

  const pushFeed = useCallback((entry: LiveFeedEntry) => {
    setFeed((prev) => [entry, ...prev].slice(0, 80))
  }, [])

  const loadOverview = useCallback(async (silent = false) => {
    try {
      if (!silent) setLoading(true)
      const data = await api.getOverview(48)
      setOverview(data)
      setError(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to connect to Periods')
    } finally {
      if (!silent) setLoading(false)
    }
  }, [])

  const markFlash = useCallback((monitorId: string) => {
    const now = Date.now()
    setFlashingIds((prev) => ({ ...prev, [monitorId]: now }))
    window.setTimeout(() => {
      setFlashingIds((prev) => {
        if (prev[monitorId] !== now) return prev
        const next = { ...prev }
        delete next[monitorId]
        return next
      })
    }, 1050)
  }, [])

  useEffect(() => {
    void loadOverview(false)
    // Security and traffic counters are not pushed, so refresh them quietly.
    const id = window.setInterval(() => {
      if (!document.hidden) void loadOverview(true)
    }, 60_000)
    return () => window.clearInterval(id)
  }, [loadOverview])

  useEffect(() => {
    let es: EventSource | null = null
    let reconnectTimer: number | null = null
    let closed = false

    const connect = () => {
      if (closed) return
      es = new EventSource('/api/v1/events')

      es.addEventListener('session_expired', () => {
        window.dispatchEvent(new Event('periods:unauthorized'))
      })

      es.addEventListener('connected', () => {
        setConnected(true)
      })

      es.onopen = () => {
        setConnected(true)
      }

      es.addEventListener('probe', (ev) => {
        try {
          const parsed = JSON.parse((ev as MessageEvent).data) as { payload: ProbeEventData; timestamp: string }
          const p = parsed.payload
          setLastPulseAt(parsed.timestamp)
          markFlash(p.monitor_id)

          pushFeed({
            id: p.result.id || `${p.monitor_id}-${Date.now()}`,
            kind: 'probe',
            timestamp: p.result.timestamp || parsed.timestamp,
            title: p.monitor_name,
            detail: p.result.success
              ? `${p.result.protocol.toUpperCase()} ${p.result.status_code ? `HTTP ${p.result.status_code}` : 'OK'} in ${p.result.duration_ms}ms`
              : p.result.errors?.[0] ||
                p.result.condition_results.find((c) => !c.success)?.condition ||
                'Probe failed',
            status: p.in_maintenance ? 'maintenance' : p.result.status,
            latencyMs: p.result.duration_ms,
            monitorId: p.monitor_id,
          })

          setOverview((prev) => {
            if (!prev) return prev
            const monitors = prev.monitors.map((m) => {
              if (m.config.id !== p.monitor_id) return m
              const history = [...m.history, p.result].slice(-48)
              const nextStatus: MonitorStatus = m.config.paused
                ? 'paused'
                : p.in_maintenance
                  ? 'maintenance'
                  : p.result.status
              return {
                ...m,
                status: nextStatus,
                in_maintenance: p.in_maintenance,
                latest: p.result,
                history,
                stats: p.stats,
              }
            })

            let up = 0
            let degraded = 0
            let down = 0
            let maint = 0
            let paused = 0
            let latSum = 0
            let latCnt = 0
            let upSum = 0
            let upCnt = 0

            for (const m of monitors) {
              if (m.status === 'up') up++
              else if (m.status === 'degraded') degraded++
              else if (m.status === 'down') down++
              else if (m.status === 'maintenance') maint++
              else if (m.status === 'paused') paused++

              if (m.latest && m.latest.duration_ms > 0) {
                latSum += m.latest.duration_ms
                latCnt++
              }
              if (m.stats.total_checks > 0) {
                upSum += m.stats.uptime_24h
                upCnt++
              }
            }

            const active = up + degraded + down
            const readiness =
              active > 0 ? Math.round(((up * 100 + degraded * 72) / active) * 10) / 10 : 100
            const overall =
              down > 0
                ? 'outage'
                : degraded > 0
                  ? 'degraded'
                  : maint > 0 && active === 0
                    ? 'maintenance'
                    : 'operational'

            return {
              ...prev,
              monitors,
              summary: {
                ...prev.summary,
                overall_status: overall,
                readiness_score: readiness,
                up_count: up,
                degraded_count: degraded,
                down_count: down,
                maintenance_count: maint,
                paused_count: paused,
                avg_latency_ms: latCnt > 0 ? Math.round((latSum / latCnt) * 10) / 10 : 0,
                fleet_uptime_24h: upCnt > 0 ? Math.round((upSum / upCnt) * 100) / 100 : 100,
                server_time: parsed.timestamp,
              },
            }
          })
        } catch {
          // ignore malformed SSE frame
        }
      })

      es.addEventListener('incident', (ev) => {
        try {
          const parsed = JSON.parse((ev as MessageEvent).data) as { payload: Incident; timestamp: string }
          const inc = parsed.payload
          pushFeed({
            id: `inc-${inc.id}-${inc.status}-${Date.now()}`,
            kind: 'incident',
            timestamp: parsed.timestamp,
            title: `${inc.status === 'open' ? 'Incident Open' : 'Incident Resolved'}: ${inc.monitor_name}`,
            detail: inc.summary,
            status: inc.status === 'open' ? 'down' : 'up',
            monitorId: inc.monitor_id,
          })
          setOverview((prev) => {
            if (!prev) return prev
            const existingIdx = prev.incidents.findIndex((i) => i.id === inc.id)
            const nextIncidents =
              existingIdx >= 0
                ? prev.incidents.map((item, i) => (i === existingIdx ? inc : item))
                : [inc, ...prev.incidents].slice(0, 60)
            const openCount = nextIncidents.filter((i) => i.status === 'open').length
            const monitors = prev.monitors.map((m) =>
              m.config.id === inc.monitor_id
                ? { ...m, open_incident: inc.status === 'open' ? inc : undefined }
                : m
            )
            return {
              ...prev,
              monitors,
              incidents: nextIncidents,
              summary: { ...prev.summary, open_incidents: openCount },
            }
          })
        } catch {
          // ignore
        }
      })

      es.addEventListener('alert', (ev) => {
        try {
          const parsed = JSON.parse((ev as MessageEvent).data) as { payload: AlertEvent; timestamp: string }
          const a = parsed.payload
          pushFeed({
            id: `alert-${a.id}`,
            kind: 'alert',
            timestamp: a.timestamp || parsed.timestamp,
            title: `Alert (${a.provider_type.toUpperCase()}): ${a.monitor_name}`,
            detail: a.success ? a.message : `Dispatch failed: ${a.error}`,
            status: a.event_type === 'triggered' ? 'down' : 'up',
            monitorId: a.monitor_id,
          })
        } catch {
          // ignore
        }
      })

      const scheduleRefresh = () => {
        if (refreshTimer.current) window.clearTimeout(refreshTimer.current)
        refreshTimer.current = window.setTimeout(() => {
          void loadOverview(true)
        }, 120)
      }

      es.addEventListener('monitor_updated', scheduleRefresh)
      es.addEventListener('monitor_deleted', scheduleRefresh)
      es.addEventListener('config_reloaded', () => {
        pushFeed({
          id: `reload-${Date.now()}`,
          kind: 'system',
          timestamp: new Date().toISOString(),
          title: 'Configuration Hot-Reloaded',
          detail: 'Monitor fleet synchronized from monitors.yaml',
          status: 'info',
        })
        scheduleRefresh()
      })
      es.addEventListener('maintenance_updated', scheduleRefresh)

      es.onerror = () => {
        setConnected(false)
        es?.close()
        if (!closed) {
          reconnectTimer = window.setTimeout(connect, 2500)
        }
      }
    }

    connect()

    return () => {
      closed = true
      es?.close()
      if (reconnectTimer) window.clearTimeout(reconnectTimer)
      if (refreshTimer.current) window.clearTimeout(refreshTimer.current)
    }
  }, [loadOverview, markFlash, pushFeed])

  return {
    overview,
    loading,
    error,
    connected,
    flashingIds,
    feed,
    lastPulseAt,
    refresh: () => loadOverview(true),
  }
}
