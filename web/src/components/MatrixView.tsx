import {
  STATUS_VISUALS,
  compactURL,
  formatLatency,
  formatRelativeTime,
  formatUptime,
} from '../lib/format'
import type { MonitorView } from '../types/periods'
import { MiniSparkline } from './Sparkline'

interface MatrixViewProps {
  monitors: MonitorView[]
  flashingIds: Record<string, number>
  onSelect: (id: string) => void
  onTrigger: (id: string) => void
}

export function MatrixView({ monitors, flashingIds, onSelect, onTrigger }: MatrixViewProps) {
  return (
    <div className="rule shadow-hard bg-[var(--paper-bright)] overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-[var(--paper-dim)] text-[var(--ink)] text-[10px] uppercase tracking-[0.08em] border-b-[1.5px] border-[var(--line)]">
              <th className="py-3 px-5 font-display font-normal">Status</th>
              <th className="py-3 px-5 font-display font-normal">Target</th>
              <th className="py-3 px-5 font-display font-normal">Category</th>
              <th className="py-3 px-5 font-display font-normal">Proto</th>
              <th className="py-3 px-5 font-display font-normal text-right">RTT</th>
              <th className="py-3 px-5 font-display font-normal text-right">P95</th>
              <th className="py-3 px-5 font-display font-normal text-right whitespace-nowrap">24h SLA</th>
              <th className="py-3 px-5 font-display font-normal">Signal</th>
              <th className="py-3 px-5 font-display font-normal">Meta</th>
              <th className="py-3 px-5 font-display font-normal text-right">Last</th>
              <th className="py-2.5 px-3 font-display font-normal" />
            </tr>
          </thead>
          <tbody className="divide-y-[1.5px] divide-[var(--line)] text-[12.5px]">
            {monitors.map((m) => {
              const vis = STATUS_VISUALS[m.status] || STATUS_VISUALS.pending
              const isFlash = Boolean(flashingIds[m.config.id])
              return (
                <tr
                  key={m.config.id}
                  onClick={() => onSelect(m.config.id)}
                  className={`cursor-pointer transition-colors hover:bg-[var(--paper-dim)] ${
                    isFlash ? 'animate-row-pulse' : ''
                  }`}
                >
                  <td className="py-3 px-5 whitespace-nowrap">
                    <span className="inline-flex items-center gap-2 font-display text-[11px]">
                      <span className={`seed ${vis.chipClass}`} />
                      {vis.shortLabel}
                    </span>
                  </td>
                  <td className="py-2.5 px-5">
                    <div className="text-[var(--ink)] font-semibold">{m.config.name}</div>
                    <div className="font-mono-tech text-[10.5px] text-[var(--ink-3)] max-w-[260px] truncate">
                      {compactURL(m.config.url)}
                    </div>
                  </td>
                  <td className="py-3 px-5 font-mono-tech text-[10.5px] uppercase text-[var(--ink-3)]">
                    {m.config.group}
                  </td>
                  <td className="py-3 px-5 font-mono-tech text-[10.5px] uppercase text-[var(--ink-3)]">
                    {m.latest?.protocol || m.config.type}
                  </td>
                  <td className="py-3 px-5 text-right font-mono-tech font-bold text-[var(--ink)]">
                    {m.latest ? formatLatency(m.latest.duration_ms) : '--'}
                  </td>
                  <td className="py-3 px-5 text-right font-mono-tech text-[var(--ink-3)]">
                    {m.stats.p95_latency_ms ? formatLatency(m.stats.p95_latency_ms) : '--'}
                  </td>
                  <td className={`py-3 px-5 text-right font-mono-tech font-bold ${vis.textClass}`}>
                    {formatUptime(m.stats.uptime_24h)}
                  </td>
                  <td className="py-2.5 px-5">
                    <MiniSparkline history={m.history} accentHex={vis.hex} width={70} height={18} />
                  </td>
                  <td className="py-3 px-5 whitespace-nowrap font-mono-tech text-[10.5px] text-[var(--ink-3)]">
                    {m.latest?.tls?.expiry_days ? (
                      <span>tls {Math.round(m.latest.tls.expiry_days)}d</span>
                    ) : m.latest?.status_code ? (
                      <span>http {m.latest.status_code}</span>
                    ) : m.latest?.dns ? (
                      <span>{m.latest.dns.rcode.toLowerCase()}</span>
                    ) : (
                      '--'
                    )}
                  </td>
                  <td className="py-3 px-5 whitespace-nowrap text-right font-mono-tech text-[10px] uppercase text-[var(--ink-3)]">
                    {formatRelativeTime(m.latest?.timestamp)}
                  </td>
                  <td className="py-2.5 px-3 text-right">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        onTrigger(m.config.id)
                      }}
                      className="btn !py-1 !px-2 !text-[10px]"
                    >
                      Run
                    </button>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}
