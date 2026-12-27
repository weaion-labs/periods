import { useEffect, useMemo, useState } from 'react'
import { STATUS_VISUALS, formatLatency } from '../lib/format'
import type { MonitorView } from '../types/periods'

interface CommandPaletteProps {
  open: boolean
  monitors: MonitorView[]
  onClose: () => void
  onSelectMonitor: (id: string) => void
  onAction: (action: string) => void
}

export function CommandPalette({
  open,
  monitors,
  onClose,
  onSelectMonitor,
  onAction,
}: CommandPaletteProps) {
  const [query, setQuery] = useState('')

  useEffect(() => {
    if (open) setQuery('')
  }, [open])

  const commands = useMemo(
    () => [
      { id: 'add-monitor', label: 'Add a monitor', hint: 'N' },
      { id: 'probe-all', label: 'Check everything now', hint: 'R' },
      { id: 'view-grid', label: 'Go to Monitors', hint: '1' },
      { id: 'view-traffic', label: 'Go to Traffic', hint: 'T' },
      { id: 'view-security', label: 'Go to Security', hint: 'S' },
      { id: 'view-incidents', label: 'Go to Incidents', hint: '4' },
      { id: 'view-constellation', label: 'Go to Topology', hint: '5' },
      { id: 'view-matrix', label: 'Go to Matrix', hint: '6' },
      { id: 'open-alerts', label: 'Go to Alert Channels', hint: 'A' },
      { id: 'open-maintenance', label: 'Go to Maintenance', hint: 'M' },
      { id: 'export-yaml', label: 'Go to Live Config', hint: '7' },
      { id: 'toggle-feed', label: 'Toggle live event log', hint: 'L' },
    ],
    []
  )

  const q = query.trim().toLowerCase()
  const filteredMonitors = monitors.filter(
    (m) =>
      !q ||
      m.config.name.toLowerCase().includes(q) ||
      m.config.group.toLowerCase().includes(q) ||
      m.config.url.toLowerCase().includes(q)
  )
  const filteredCommands = commands.filter((c) => !q || c.label.toLowerCase().includes(q))

  if (!open) return null

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center pt-[12vh] px-4">
      <div className="fixed inset-0 bg-[var(--scrim)]" onClick={onClose} />
      <div className="relative z-10 w-full max-w-lg rule shadow-hard-lg bg-[var(--paper-bright)]">
        <div className="flex items-center gap-3 px-4 py-3 border-b-[1.5px] border-[var(--line)]">
          <span className="font-display text-[12px] bg-[var(--tangerine)] px-2 py-0.5">&gt;_</span>
          <input
            autoFocus
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Command or target..."
            className="w-full input !border-0 !shadow-none !bg-transparent"
          />
          <span className="font-mono-tech text-[10px] uppercase text-[var(--ink-3)]">esc</span>
        </div>

        <div className="max-h-[56vh] overflow-y-auto">
          {filteredCommands.length > 0 && (
            <div className="py-1.5">
              <div className="px-4 py-1 font-display text-[10px] text-[var(--ink-3)]">
                Commands
              </div>
              {filteredCommands.map((cmd) => (
                <button
                  key={cmd.id}
                  type="button"
                  onClick={() => {
                    onAction(cmd.id)
                    onClose()
                  }}
                  className="w-full flex items-center justify-between px-4 py-2 text-[13px] hover:bg-[var(--paper-dim)] cursor-pointer"
                >
                  <span className="font-semibold">{cmd.label}</span>
                  <span className="font-mono-tech text-[10px] uppercase text-[var(--ink-3)]">{cmd.hint}</span>
                </button>
              ))}
            </div>
          )}

          {filteredMonitors.length > 0 && (
            <div className="py-1.5 border-t-[1.5px] border-[var(--line)]">
              <div className="px-4 py-1 font-display text-[10px] text-[var(--ink-3)]">
                Targets ({filteredMonitors.length})
              </div>
              {filteredMonitors.slice(0, 12).map((m) => {
                const vis = STATUS_VISUALS[m.status] || STATUS_VISUALS.pending
                return (
                  <button
                    key={m.config.id}
                    type="button"
                    onClick={() => {
                      onSelectMonitor(m.config.id)
                      onClose()
                    }}
                    className="w-full flex items-center justify-between px-4 py-2 text-[13px] hover:bg-[var(--paper-dim)] cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-2.5 min-w-0">
                      <span className={`seed h-3 w-3 ${vis.chipClass}`} />
                      <span className="font-bold truncate">{m.config.name}</span>
                      <span className="font-mono-tech text-[10.5px] uppercase text-[var(--ink-3)] truncate">
                        {m.config.group}
                      </span>
                    </span>
                    <span className="font-mono-tech text-[11px] shrink-0">
                      {formatLatency(m.latest?.duration_ms)}
                    </span>
                  </button>
                )
              })}
            </div>
          )}

          {filteredCommands.length === 0 && filteredMonitors.length === 0 && (
            <div className="p-6 text-center text-[12px] text-[var(--ink-3)]">No matches found</div>
          )}
        </div>
      </div>
    </div>
  )
}
