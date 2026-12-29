import { useState } from 'react'
import {
  STATUS_VISUALS,
  compactURL,
  formatCount,
  formatClock,
  formatLatency,
  formatRelativeTime,
  formatUptime,
} from '../lib/format'
import type { MonitorView, ProbeResult } from '../types/periods'

interface MonitorCardProps {
  monitor: MonitorView
  flashing: boolean
  onSelect: (id: string) => void
  onTrigger: (id: string) => void
}

const SLOTS = 20

export function MonitorCard({ monitor, flashing, onSelect, onTrigger }: MonitorCardProps) {
  const [hoveredTick, setHoveredTick] = useState<{ item: ProbeResult; idx: number } | null>(null)
  const vis = STATUS_VISUALS[monitor.status] || STATUS_VISUALS.pending

  const padded: Array<ProbeResult | null> = []
  const recent = monitor.history.slice(-SLOTS)
  const missing = Math.max(0, SLOTS - recent.length)
  for (let i = 0; i < missing; i++) padded.push(null)
  for (const r of recent) padded.push(r)

  const certDays = monitor.latest?.tls?.expiry_days

  const subline =
    monitor.status === 'down' && monitor.open_incident
      ? monitor.open_incident.summary
      : monitor.status === 'degraded'
        ? 'Works, but slower than its limit'
        : compactURL(monitor.config.url)

  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={`${monitor.config.name}, ${vis.label}, ${formatLatency(monitor.latest?.duration_ms)}, ${formatUptime(monitor.stats.uptime_24h)}`}
      onClick={() => onSelect(monitor.config.id)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          onSelect(monitor.config.id)
        }
      }}
      className={`group relative px-5 py-4 transition-colors hover:bg-[var(--paper-dim)] cursor-pointer outline-none focus-visible:bg-[var(--paper-dim)] ${
        flashing ? 'animate-row-pulse' : ''
      }`}
    >
      {/* Row 1: Seed + name + protocol + TLS | RTT SLA RUN */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className={`seed ${vis.chipClass}`} />
          <span className="text-[14px] font-bold text-[var(--ink)] truncate">
            {monitor.config.name}
          </span>
          <span className="font-mono-tech text-[10px] uppercase tracking-[0.06em] bg-[var(--paper-dim)] px-1.5 py-0.5">
            {monitor.latest?.protocol || monitor.config.type}
          </span>
          {certDays !== undefined && certDays > 0 && (
            <span className={certDays <= 10 ? 'font-mono-tech text-[10px] uppercase font-semibold text-[var(--danger)]' : 'hidden sm:inline font-mono-tech text-[10px] uppercase text-[var(--ink-3)]'}>
              tls {Math.round(certDays)}d
            </span>
          )}
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <span className="font-mono-tech text-[13px] text-[var(--ink)] w-14 text-right">
            {monitor.latest ? formatLatency(monitor.latest.duration_ms) : '--'}
          </span>

          <span className="font-mono-tech text-[12px] w-14 text-right">
            {formatUptime(monitor.stats.uptime_24h)}
          </span>

          <button
            type="button"
            title="Run check now"
            aria-label={`Run check for ${monitor.config.name}`}
            onClick={(e) => {
              e.stopPropagation()
              onTrigger(monitor.config.id)
            }}
            className="font-display text-[10px] border-[2px] border-[var(--line)] px-1.5 py-0.5 bg-[var(--paper-bright)] opacity-0 group-hover:opacity-100 focus:opacity-100 hover:bg-[var(--tangerine)] cursor-pointer"
          >
            Run
          </button>
        </div>
      </div>

      {/* Row 2: Target / failure | 20-slot strip + ago */}
      <div className="mt-2.5 flex items-center justify-between gap-4 pl-[19px]">
        <span
          className={`text-[11.5px] truncate min-w-0 ${
            monitor.status === 'down'
              ? 'font-bold text-[var(--danger)]'
              : monitor.status === 'degraded'
                ? 'font-semibold text-[var(--ink-3)]'
                : 'text-[var(--ink-3)]'
          }`}
        >
          {subline}
        </span>

        <div className="relative flex items-center gap-2.5 shrink-0" onMouseLeave={() => setHoveredTick(null)}>
          <div className="flex items-center gap-[3px] h-4 w-[120px] sm:w-[140px]">
            {padded.map((item, idx) => {
              if (!item) {
                return (
                  <div
                    key={`empty-${idx}`}
                    className="flex-1 h-3 bg-[var(--rule-soft)]"
                  />
                )
              }
              const barVis = STATUS_VISUALS[item.status] || STATUS_VISUALS.up
              const isHovered = hoveredTick?.idx === idx
              return (
                <div
                  key={item.id || idx}
                  onMouseEnter={() => setHoveredTick({ item, idx })}
                  className="flex-1 transition-all duration-100"
                  style={{
                    height: isHovered ? '16px' : '12px',
                    backgroundColor: barVis.cssVar,
                  }}
                />
              )
            })}
          </div>

          <span className="font-mono-tech text-[10px] uppercase w-8 text-right text-[var(--ink-3)]">
            {formatRelativeTime(monitor.latest?.timestamp)}
          </span>

          {hoveredTick && (
            <div className="pointer-events-none absolute -top-16 right-0 z-30 rule bg-[var(--paper-bright)] px-3 py-2 text-[11px] shadow-hard-sm">
              <div className="flex items-center justify-between gap-4">
                <span className="font-display text-[11px]">{vis.label}</span>
                <span className="font-mono-tech text-[var(--ink-3)]">
                  {formatClock(hoveredTick.item.timestamp)}
                </span>
              </div>
              <div className="flex items-center justify-between font-mono-tech text-[var(--ink)] mt-1 gap-4">
                <span>{formatLatency(hoveredTick.item.duration_ms)}</span>
                {hoveredTick.item.status_code ? <span>HTTP {hoveredTick.item.status_code}</span> : null}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Row 3: today's visitors, only when access logs are connected */}
      {monitor.traffic && monitor.traffic.hits > 0 && (
        <div className="mt-2 pl-[19px] flex flex-wrap gap-x-4 gap-y-0.5 font-mono-tech text-[10.5px] text-[var(--ink-3)]">
          <Figure n={monitor.traffic.hits} label="hits" />
          <Figure n={monitor.traffic.visitors} label="visitors" />
          <Figure n={monitor.traffic.bots} label="bots" />
          <Figure n={monitor.traffic.ai_bots} label="AI" />
          <Figure n={monitor.traffic.errors} label="errors" />
          {monitor.traffic.red_flags > 0 && (
            <span className="font-semibold text-[var(--danger)]">
              {formatCount(monitor.traffic.red_flags)} red flag{monitor.traffic.red_flags === 1 ? '' : 's'}
            </span>
          )}
        </div>
      )}
    </div>
  )
}

function Figure({ n, label }: { n: number; label: string }) {
  return (
    <span>
      <span className={n > 0 ? 'text-[var(--ink)]' : ''}>{formatCount(n)}</span> {label}
    </span>
  )
}
