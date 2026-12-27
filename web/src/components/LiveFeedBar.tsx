import { STATUS_VISUALS, formatClock } from '../lib/format'
import type { LiveFeedEntry } from '../types/periods'

interface LiveFeedBarProps {
  open: boolean
  connected: boolean
  entries: LiveFeedEntry[]
  onClose: () => void
  onSelectMonitor: (id: string) => void
}

export function LiveFeedBar({
  open,
  connected,
  entries,
  onClose,
  onSelectMonitor,
}: LiveFeedBarProps) {
  if (!open) return null

  return (
    <div className="fixed bottom-4 right-4 z-40 w-[calc(100vw-2rem)] sm:w-[440px] rule shadow-hard-lg bg-[var(--paper-bright)]">
      <div className="flex items-center justify-between px-3.5 py-2 border-b-[1.5px] border-[var(--line)] bg-[var(--paper-dim)]">
        <div className="flex items-center gap-2 font-display text-[11px] text-[var(--ink)]">
          <span className={`seed h-3 w-3 ${connected ? 'seed-up' : 'seed-degraded'}`} />
          <span>Live stream</span>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="font-display text-[10px] bg-[var(--tangerine)] text-[var(--ink)] px-2 py-0.5 cursor-pointer"
        >
          Close
        </button>
      </div>

      <div className="max-h-72 overflow-y-auto divide-y-[1.5px] divide-[var(--line)] text-[12px]">
        {entries.length === 0 ? (
          <div className="p-6 text-center font-mono-tech text-[11px] uppercase text-[var(--ink-3)]">
            Awaiting telemetry pulses...
          </div>
        ) : (
          entries.slice(0, 35).map((entry) => {
            const color =
              entry.status === 'info'
                ? 'var(--ink-3)'
                : (STATUS_VISUALS[entry.status] || STATUS_VISUALS.up).cssVar
            return (
              <div
                key={entry.id}
                onClick={() => entry.monitorId && onSelectMonitor(entry.monitorId)}
                className={`px-3.5 py-1.5 flex items-start justify-between gap-3 ${
                  entry.monitorId ? 'cursor-pointer hover:bg-[var(--paper-dim)]' : ''
                }`}
              >
                <div className="flex items-start gap-2 min-w-0">
                  <span className={`seed mt-1 h-3 w-3`} style={{ backgroundColor: color }} />
                  <div className="min-w-0">
                    <div className="font-bold truncate">{entry.title}</div>
                    <div className="text-[var(--ink-3)] truncate">{entry.detail}</div>
                  </div>
                </div>
                <span className="font-mono-tech text-[10px] text-[var(--ink-3)] shrink-0">
                  {formatClock(entry.timestamp)}
                </span>
              </div>
            )
          })
        )}
      </div>
    </div>
  )
}
