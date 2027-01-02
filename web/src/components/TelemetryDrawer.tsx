import { useEffect, useState } from 'react'
import { api } from '../lib/api'
import {
  STATUS_VISUALS,
  formatClock,
  formatCount,
  formatLatency,
  formatRelativeTime,
  formatUptime,
} from '../lib/format'
import type { MonitorConfig, MonitorView } from '../types/periods'
import { LatencyAreaChart } from './Sparkline'
import { DayStrip } from './DayStrip'
import { useConfirm } from './ConfirmDialog'

interface TelemetryDrawerProps {
  monitorId: string | null
  initialMonitor?: MonitorView
  onClose: () => void
  onEdit: (mon: MonitorConfig) => void
  onDeleted: () => void
  onRefresh: () => void
}

export function TelemetryDrawer({
  monitorId,
  initialMonitor,
  onClose,
  onEdit,
  onDeleted,
  onRefresh,
}: TelemetryDrawerProps) {
  const [detail, setDetail] = useState<MonitorView | null>(initialMonitor || null)
  const [probing, setProbing] = useState(false)
  const [copiedKey, setCopiedKey] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const confirm = useConfirm()

  useEffect(() => {
    if (!monitorId) {
      setDetail(null)
      return
    }
    if (initialMonitor && initialMonitor.config.id === monitorId) {
      setDetail((prev) => ({ ...initialMonitor, days: prev?.config.id === monitorId ? prev.days : undefined }))
    }
    let cancelled = false
    api
      .getMonitorDetail(monitorId, 120)
      .then((d) => {
        if (!cancelled) setDetail((prev) => ({ ...d, traffic: d.traffic ?? prev?.traffic }))
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [monitorId, initialMonitor])

  if (!monitorId || !detail) return null

  const vis = STATUS_VISUALS[detail.status] || STATUS_VISUALS.pending
  const latest = detail.latest
  const origin = window.location.origin

  const handleProbeNow = async () => {
    try {
      setProbing(true)
      setActionError(null)
      await api.triggerProbe(detail.config.id)
      const fresh = await api.getMonitorDetail(detail.config.id, 120)
      setDetail(fresh)
      onRefresh()
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Probe failed')
    } finally {
      setProbing(false)
    }
  }

  const handleTogglePause = async () => {
    try {
      setActionError(null)
      await api.togglePause(detail.config.id)
      const fresh = await api.getMonitorDetail(detail.config.id, 120)
      setDetail(fresh)
      onRefresh()
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Action failed')
    }
  }

  const handleDelete = async () => {
    const ok = await confirm({
      title: 'Delete monitor and history?',
      message: `Delete monitor "${detail.config.name}" and its telemetry history? This cannot be undone.`,
      confirmLabel: 'Delete monitor',
      danger: true,
    })
    if (!ok) return
    try {
      await api.deleteMonitor(detail.config.id)
      onDeleted()
      onClose()
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Delete failed')
    }
  }

  const copySnippet = (key: string, text: string) => {
    navigator.clipboard.writeText(text)
    setCopiedKey(key)
    window.setTimeout(() => setCopiedKey(null), 1600)
  }

  const timing = latest?.timing
  const segments = timing
    ? [
        { label: 'DNS', ms: timing.dns_ms, color: 'var(--seed-electric)' },
        { label: 'TCP', ms: timing.tcp_ms, color: 'var(--seed-lilac)' },
        { label: 'TLS', ms: timing.tls_ms, color: 'var(--ink-3)' },
        { label: 'TTFB', ms: timing.ttfb_ms, color: 'var(--seed-acid)' },
        { label: 'XFER', ms: timing.transfer_ms, color: 'var(--seed-sun)' },
      ].filter((s) => s.ms > 0)
    : []
  const segTotal = Math.max(
    segments.reduce((acc, s) => acc + s.ms, 0),
    1
  )

  const badgeStatusUrl = `${origin}/api/v1/badges/${detail.config.id}/status.svg`
  const badgeUptimeUrl = `${origin}/api/v1/badges/${detail.config.id}/uptime/24h.svg`
  const badgeLatencyUrl = `${origin}/api/v1/badges/${detail.config.id}/latency/24h.svg`

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="fixed inset-0 bg-[var(--scrim)]" onClick={onClose} aria-hidden="true" />

      <aside className="relative z-10 w-full max-w-2xl h-full overflow-y-auto bg-[var(--paper)] border-l-[1.5px] border-[var(--line)] animate-slide-in-right">
        <div className="sticky top-0 z-20 flex items-start justify-between gap-4 px-5 py-4 border-b-[1.5px] border-[var(--line)] bg-[var(--paper-dim)] text-[var(--ink)]">
          <div className="min-w-0">
            <div className="flex items-center gap-2 font-mono-tech text-[10px] uppercase tracking-[0.06em]">
              <span className={`seed h-3 w-3 ${vis.chipClass}`} />
              <span className={''}>{vis.label}</span>
              <span className="text-[var(--ink-3)]">
                {detail.config.group} / {detail.config.type}
              </span>
            </div>
            <h2 className="font-display text-2xl text-[var(--ink)] mt-2 truncate">
              {detail.config.name}
            </h2>
            <div className="flex items-center gap-2 mt-1 font-mono-tech text-[11px] text-[var(--ink-3)] truncate">
              <span className="truncate">{detail.config.url}</span>
              {detail.config.type === 'http' && (
                <a
                  href={detail.config.url}
                  target="_blank"
                  rel="noreferrer"
                  className="text-[var(--danger)] hover:underline shrink-0"
                >
                  Open
                </a>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="font-display text-[10px] bg-[var(--tangerine)] text-[var(--ink)] px-2.5 py-1 shadow-hard-sm cursor-pointer shrink-0"
          >
            Esc
          </button>
        </div>

        <div className="p-5 space-y-4">
          {actionError && (
            <div className="rule shadow-hard-sm bg-[var(--coral)] px-3 py-2 text-[12px] font-bold">
              {actionError}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={probing}
              onClick={handleProbeNow}
              className="btn btn-block"
            >
              {probing ? 'Checking...' : 'Check now'}
            </button>
            <button type="button" onClick={handleTogglePause} className="btn">
              {detail.config.paused ? 'Resume' : 'Pause'}
            </button>
            <button type="button" onClick={() => onEdit(detail.config)} className="btn">
              Edit
            </button>
            <button type="button" onClick={handleDelete} className="btn ml-auto !text-[var(--danger)]">
              Delete
            </button>
          </div>

          {detail.config.description && (
            <p className="text-[12px] text-[var(--ink-3)]">{detail.config.description}</p>
          )}

          <div className="grid grid-cols-4 rule shadow-hard-sm bg-[var(--paper-bright)]">
            {[
              { label: '1h uptime', val: formatUptime(detail.stats.uptime_1h) },
              { label: '24h uptime', val: formatUptime(detail.stats.uptime_24h) },
              { label: '7d uptime', val: formatUptime(detail.stats.uptime_7d) },
              { label: '30d uptime', val: formatUptime(detail.stats.uptime_30d) },
            ].map((item) => (
              <div key={item.label} className="p-3 border-r-2 last:border-r-0 border-[var(--line)]">
                <div className="font-display text-[10px] text-[var(--ink-3)]">{item.label}</div>
                <div className="font-display text-lg mt-1">{item.val}</div>
              </div>
            ))}
          </div>

          {detail.days && detail.days.length > 0 && <DayStrip days={detail.days} />}

          {initialMonitor?.traffic && (
            <div className="grid grid-cols-3 sm:grid-cols-6 rule shadow-hard-sm bg-[var(--paper-bright)]">
              {(
                [
                  ['Hits today', initialMonitor.traffic.hits],
                  ['Visitors', initialMonitor.traffic.visitors],
                  ['Bots', initialMonitor.traffic.bots],
                  ['AI bots', initialMonitor.traffic.ai_bots],
                  ['Errors', initialMonitor.traffic.errors],
                  ['Red flags', initialMonitor.traffic.red_flags],
                ] as const
              ).map(([label, n]) => (
                <div key={label} className="p-3">
                  <div className="font-display text-[10px] text-[var(--ink-3)]">{label}</div>
                  <div className={`font-display text-lg mt-1 ${label === 'Red flags' && n > 0 ? 'text-[var(--danger)]' : ''}`}>
                    {formatCount(n)}
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="space-y-3">
            <LatencyAreaChart history={detail.history} accentHex={vis.hex} />
            <div className="grid grid-cols-6 rule bg-[var(--paper-bright)] text-center">
              {[
                { label: 'Last', val: formatLatency(latest?.duration_ms) },
                { label: 'Avg', val: formatLatency(detail.stats.avg_latency_ms) },
                { label: 'P50', val: formatLatency(detail.stats.p50_latency_ms) },
                { label: 'P95', val: formatLatency(detail.stats.p95_latency_ms) },
                { label: 'P99', val: formatLatency(detail.stats.p99_latency_ms) },
                { label: 'Max', val: formatLatency(detail.stats.max_latency_ms) },
              ].map((stat) => (
                <div key={stat.label} className="py-2 px-1 border-r-2 last:border-r-0 border-[var(--line)]">
                  <div className="font-display text-[9px] text-[var(--ink-3)]">{stat.label}</div>
                  <div className="font-mono-tech text-[11.5px] font-bold mt-0.5">{stat.val}</div>
                </div>
              ))}
            </div>
          </div>

          {timing && (
            <div className="rule shadow-hard-sm bg-[var(--paper-bright)] p-4">
              <div className="flex items-center justify-between mb-2.5 font-display text-[11px]">
                <span>Timing waterfall</span>
                <span className="font-mono-tech text-[10.5px] text-[var(--ink-3)]">
                  total {formatLatency(timing.total_ms)}
                  {latest?.ip ? ` / ip ${latest.ip}` : ''}
                </span>
              </div>
              {segments.length > 0 ? (
                <>
                  <div className="flex h-3 w-full border-2 border-[var(--line)]">
                    {segments.map((s) => (
                      <div
                        key={s.label}
                        title={`${s.label}: ${s.ms}ms`}
                        style={{
                          width: `${Math.max(4, (s.ms / segTotal) * 100)}%`,
                          backgroundColor: s.color,
                        }}
                        className="h-full"
                      />
                    ))}
                  </div>
                  <div className="flex flex-wrap gap-x-4 gap-y-1.5 mt-2.5 font-mono-tech text-[10.5px] uppercase">
                    {segments.map((s) => (
                      <span key={s.label} className="inline-flex items-center gap-1.5">
                        <span className="h-3 w-3 border-[1.5px] border-[var(--line)]" style={{ backgroundColor: s.color }} />
                        {s.label} <strong className="font-bold">{s.ms}ms</strong>
                      </span>
                    ))}
                  </div>
                </>
              ) : (
                <div className="text-[12px] text-[var(--ink-3)]">
                  Direct round trip {formatLatency(timing.total_ms)}
                </div>
              )}
            </div>
          )}

          <div className="rule shadow-hard-sm bg-[var(--paper-bright)]">
            <div className="flex items-center justify-between px-5 py-3 border-b-[1.5px] border-[var(--line)] bg-[var(--paper-dim)] text-[var(--ink)] font-display text-[11px]">
              <span>Checks</span>
              <span className="font-mono-tech text-[10px]">interval {detail.config.interval}</span>
            </div>
            <div className="divide-y-[1.5px] divide-[var(--line)]">
              {(latest?.condition_results || []).map((cr, idx) => (
                <div
                  key={idx}
                  className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 text-[12px]"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className={`font-display text-[10px] uppercase border-[2px] border-[var(--line)] px-1.5 py-0.5 ${
                        cr.success ? 'bg-[var(--acid)]' : 'bg-[var(--tangerine)]'
                      }`}
                    >
                      {cr.success ? 'Pass' : 'Fail'}
                    </span>
                    <span className="font-bold break-all">{cr.condition}</span>
                  </div>
                  <span className="font-mono-tech text-[11px] text-[var(--ink-3)]">
                    {cr.error ? cr.error : `got ${cr.actual || 'ok'}`}
                  </span>
                </div>
              ))}
              {latest?.errors && latest.errors.length > 0 && (
                <div className="px-4 py-2 text-[12px] font-bold bg-[var(--coral)]">
                  {latest.errors.join(' / ')}
                </div>
              )}
            </div>
          </div>

          {latest?.tls && (
            <div className="rule shadow-hard-sm bg-[var(--paper-bright)] p-4">
              <div className="flex items-center justify-between mb-3 font-display text-[11px]">
                <span className="bg-[var(--acid)] px-2 py-0.5">TLS certificate</span>
                <span className="font-mono-tech text-[10.5px] text-[var(--ink-3)]">{latest.tls.version}</span>
              </div>
              <div className="grid grid-cols-2 gap-3 text-[12px]">
                <div>
                  <div className="font-display text-[10px] text-[var(--ink-3)]">Subject</div>
                  <div className="font-bold truncate mt-0.5">{latest.tls.subject || '--'}</div>
                </div>
                <div>
                  <div className="font-display text-[10px] text-[var(--ink-3)]">Issuer</div>
                  <div className="font-bold truncate mt-0.5">{latest.tls.issuer || '--'}</div>
                </div>
                <div>
                  <div className="font-display text-[10px] text-[var(--ink-3)]">Expires in</div>
                  <div className="font-bold mt-0.5">{latest.tls.expiry_days.toFixed(1)} days</div>
                </div>
                <div>
                  <div className="font-display text-[10px] text-[var(--ink-3)]">Cipher</div>
                  <div className="truncate mt-0.5 text-[var(--ink-3)]">{latest.tls.cipher_suite}</div>
                </div>
              </div>
            </div>
          )}

          {latest?.dns && (
            <div className="rule shadow-hard-sm bg-[var(--paper-bright)] p-4">
              <div className="flex items-center justify-between mb-2 font-display text-[11px]">
                <span>DNS lookup</span>
                <span className="bg-[var(--acid)] px-2 py-0.5">{latest.dns.rcode}</span>
              </div>
              <div className="font-mono-tech text-[11px] text-[var(--ink-3)] mb-2">
                {latest.dns.query_type} {latest.dns.query_name} / {latest.dns.resolver}
              </div>
              {latest.dns.answers && latest.dns.answers.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {latest.dns.answers.map((ans) => (
                    <span
                      key={ans}
                      className="font-mono-tech text-[11px] bg-[var(--paper-bright)] border-2 border-[var(--line)] px-2 py-0.5"
                    >
                      {ans}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="rule shadow-hard-sm bg-[var(--paper-bright)]">
            <div className="px-5 py-3 border-b-[1.5px] border-[var(--line)] bg-[var(--paper-dim)] text-[var(--ink)] font-display text-[11px]">
              Embeddable SVG badges
            </div>
            <div className="divide-y-[1.5px] divide-[var(--line)]">
              {[
                { key: 'status', label: 'Status', url: badgeStatusUrl },
                { key: 'uptime', label: 'Uptime 24h', url: badgeUptimeUrl },
                { key: 'latency', label: 'Latency', url: badgeLatencyUrl },
              ].map((b) => (
                <div key={b.key} className="flex items-center justify-between gap-2 px-4 py-2">
                  <img src={b.url} alt={b.label} className="h-7" />
                  <button
                    type="button"
                    onClick={() => copySnippet(b.key, `![${detail.config.name} ${b.label}](${b.url})`)}
                    className="btn !py-1 !px-2 !text-[10px] shrink-0"
                  >
                    {copiedKey === b.key ? 'Copied' : 'Copy md'}
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="rule shadow-hard-sm bg-[var(--paper-bright)]">
            <div className="flex items-center justify-between px-5 py-3 border-b-[1.5px] border-[var(--line)] bg-[var(--paper-dim)] text-[var(--ink)] font-display text-[11px]">
              <span>Probe log</span>
              <span className="font-mono-tech text-[10px]">{detail.stats.total_checks} total</span>
            </div>
            <div className="divide-y-[1.5px] divide-[var(--line)] max-h-56 overflow-y-auto bg-[var(--paper)] text-[12px]">
              {[...detail.history]
                .reverse()
                .slice(0, 20)
                .map((h) => {
                  const hVis = STATUS_VISUALS[h.status] || STATUS_VISUALS.up
                  return (
                    <div key={h.id} className="flex items-center justify-between px-4 py-1.5 gap-3">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className={`seed h-3 w-3 ${hVis.chipClass}`} />
                        <span className="font-display text-[10.5px]">{hVis.shortLabel}</span>
                        <span className="font-mono-tech text-[11px] text-[var(--ink-3)] truncate">
                          {h.status_code ? `http ${h.status_code}` : h.dns ? h.dns.rcode : h.protocol}
                          {h.errors?.[0] ? ` / ${h.errors[0]}` : ''}
                        </span>
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        <span className="font-mono-tech font-bold">{formatLatency(h.duration_ms)}</span>
                        <span className="font-mono-tech text-[10.5px] text-[var(--ink-3)]" title={formatRelativeTime(h.timestamp)}>
                          {formatClock(h.timestamp)}
                        </span>
                      </div>
                    </div>
                  )
                })}
            </div>
          </div>
        </div>
      </aside>
    </div>
  )
}
