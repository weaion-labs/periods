import { useEffect, useState } from 'react'
import { api } from '../lib/api'
import { formatClock, formatDurationSeconds, formatRelativeTime } from '../lib/format'
import type { Incident } from '../types/periods'
import { useConfirm } from './ConfirmDialog'

interface IncidentsViewProps {
  incidents: Incident[]
  onSelectMonitor: (monitorId: string) => void
  onChanged: () => void
}

export function IncidentsView({ incidents, onSelectMonitor, onChanged }: IncidentsViewProps) {
  const [filter, setFilter] = useState<'all' | 'open' | 'resolved'>('all')
  const [busyId, setBusyId] = useState<string | null>(null)
  const [clearing, setClearing] = useState(false)
  const [notice, setNotice] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null)
  const confirm = useConfirm()

  useEffect(() => {
    if (!notice) return
    const id = window.setTimeout(() => setNotice(null), 4000)
    return () => window.clearTimeout(id)
  }, [notice])

  const resolve = async (inc: Incident) => {
    setBusyId(inc.id)
    try {
      await api.resolveIncident(inc.id)
      setNotice({ kind: 'ok', text: `${inc.monitor_name} incident closed.` })
      onChanged()
    } catch (err) {
      setNotice({ kind: 'err', text: err instanceof Error ? err.message : 'Resolve failed' })
    } finally {
      setBusyId(null)
    }
  }

  const silence = async (inc: Incident) => {
    setBusyId(inc.id)
    try {
      const now = new Date()
      await api.addMaintenance({
        name: `Silence ${inc.monitor_name}`,
        description: 'Quiet period created from the incident log',
        start: now.toISOString(),
        end: new Date(now.getTime() + 60 * 60 * 1000).toISOString(),
        targets: [inc.monitor_id],
      })
      await api.resolveIncident(inc.id).catch(() => undefined)
      setNotice({ kind: 'ok', text: `${inc.monitor_name} is quiet for 1 hour, no checks or alerts.` })
      onChanged()
    } catch (err) {
      setNotice({ kind: 'err', text: err instanceof Error ? err.message : 'Silence failed' })
    } finally {
      setBusyId(null)
    }
  }

  const clear = async (status: 'resolved' | 'all') => {
    const label = status === 'all' ? 'every incident, including open ones' : 'all resolved incidents'
    const ok = await confirm({ title: 'Delete incidents?', message: `Delete ${label}? This cannot be undone.`, confirmLabel: 'Delete', danger: true })
    if (!ok) return
    setClearing(true)
    try {
      const res = await api.clearIncidents(status)
      setNotice({ kind: 'ok', text: `Cleared ${res.cleared} incident${res.cleared === 1 ? '' : 's'}.` })
      onChanged()
    } catch (err) {
      setNotice({ kind: 'err', text: err instanceof Error ? err.message : 'Clear failed' })
    } finally {
      setClearing(false)
    }
  }

  const filtered = incidents
    .filter((inc) => (filter === 'all' ? true : inc.status === filter))
    .sort((a, b) => Number(b.status === 'open') - Number(a.status === 'open'))
  const openCount = incidents.filter((i) => i.status === 'open').length

  return (
    <div className="space-y-6">
      <div className="rule shadow-hard bg-[var(--paper-bright)] px-5 py-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="seed seed-down" />
          <h3 className="font-display text-[14px]">Incident log</h3>
        </div>

        <div className="flex flex-wrap items-center gap-2 font-display text-[11px]">
          {(['all', 'open', 'resolved'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setFilter(tab)}
              className={`px-3 py-1 rule shadow-hard-sm cursor-pointer ${
                filter === tab
                  ? 'bg-[var(--ink)] text-[var(--paper-bright)]'
                  : 'bg-[var(--paper-bright)] hover:bg-[var(--tangerine)]'
              }`}
            >
              {tab}
              {tab === 'open' && openCount > 0 ? ` ${openCount}` : ''}
            </button>
          ))}

          <span className="w-px h-5 bg-[var(--rule-soft)]" />

          <button
            type="button"
            disabled={clearing || incidents.every((i) => i.status === 'open')}
            onClick={() => void clear('resolved')}
            className="px-3 py-1 rule shadow-hard-sm bg-[var(--paper-bright)] hover:bg-[var(--paper-dim)] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          >
            Clear resolved
          </button>
          <button
            type="button"
            disabled={clearing || incidents.length === 0}
            onClick={() => void clear('all')}
            className="px-3 py-1 rule shadow-hard-sm bg-[var(--paper-bright)] hover:bg-[var(--coral)] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          >
            Clear all
          </button>
        </div>
      </div>

      {notice && (
        <div
          role="status"
          className={`rule shadow-hard-sm px-4 py-2 text-[12.5px] ${
            notice.kind === 'ok' ? 'bg-[var(--acid)] text-[var(--on-accent)]' : 'bg-[var(--coral)] text-[var(--on-accent)]'
          }`}
        >
          {notice.text}
        </div>
      )}

      {openCount > 0 && (
        <p className="text-[12px] text-[var(--ink-3)] px-1">
          An incident closes by itself when its monitor recovers. If it is still failing, resolving it just opens a new one on the next probe.
          Use <span className="font-semibold text-[var(--ink)]">Silence 1h</span> to stop checks and alerts for an hour.
        </p>
      )}

      {filtered.length === 0 ? (
        <div className="rule shadow-hard bg-[var(--paper-bright)] p-12 text-center">
          <div className="h-10 w-10 rule bg-[var(--acid)] mx-auto" />
          <p className="font-display mt-3 text-lg">No incidents</p>
          <p className="text-[12px] text-[var(--ink-3)] mt-1">
            All monitored endpoints are passing health contracts.
          </p>
        </div>
      ) : (
        <div className="space-y-5">
          {filtered.map((inc) => {
            const isOpen = inc.status === 'open'
            return (
              <div
                key={inc.id}
                className={`rule shadow-hard p-5 ${
                  isOpen ? 'bg-[var(--coral)]' : 'bg-[var(--paper-bright)]'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="flex items-start gap-3 min-w-0">
                    <span className={`seed mt-1 ${isOpen ? 'seed-down' : 'seed-up'}`} />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-display text-[10.5px] bg-[var(--ink)] text-[var(--paper-bright)] px-2 py-0.5">
                          {isOpen ? 'Ongoing' : 'Resolved'}
                        </span>
                        <span className="text-[14px] font-bold text-[var(--ink)]">
                          {inc.monitor_name}
                        </span>
                        <span className="font-mono-tech text-[10.5px] uppercase text-[var(--ink-3)]">
                          {inc.group}
                        </span>
                      </div>
                      <p className="text-[12px] text-[var(--ink)] mt-1">{inc.summary}</p>
                      {inc.failed_conditions && inc.failed_conditions.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 mt-2">
                          {inc.failed_conditions.map((fc, i) => (
                            <span
                              key={i}
                              className="font-mono-tech text-[10.5px] bg-[var(--paper-bright)] border-2 border-[var(--line)] px-2 py-0.5"
                            >
                              {fc}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-col items-end gap-1 shrink-0 text-[11px]">
                    <span className="font-mono-tech font-bold text-[var(--ink)]">
                      duration {formatDurationSeconds(inc.duration_seconds)}
                    </span>
                    <span className="font-mono-tech text-[var(--ink-3)]">
                      {formatClock(inc.started_at)} / {formatRelativeTime(inc.started_at)}
                    </span>
                    <div className="flex items-center gap-1.5 mt-1">
                      <button
                        type="button"
                        onClick={() => onSelectMonitor(inc.monitor_id)}
                        className="btn btn-ghost !py-1 !px-2 !text-[10px]"
                      >
                        Inspect
                      </button>
                      {isOpen && (
                        <>
                          <button
                            type="button"
                            disabled={busyId === inc.id}
                            onClick={() => void silence(inc)}
                            className="btn !py-1 !px-2 !text-[10px]"
                            title="Open a 1 hour maintenance window for this monitor"
                          >
                            {busyId === inc.id ? '...' : 'Silence 1h'}
                          </button>
                          <button
                            type="button"
                            disabled={busyId === inc.id}
                            onClick={() => void resolve(inc)}
                            className="btn !py-1 !px-2 !text-[10px]"
                            title="Close this incident now"
                          >
                            Resolve
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
