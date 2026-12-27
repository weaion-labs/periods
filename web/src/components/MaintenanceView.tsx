import { useState } from 'react'
import { api } from '../lib/api'
import type { MaintenanceWindow } from '../types/periods'

interface MaintenanceViewProps {
  windows: MaintenanceWindow[]
  groups: string[]
  onChanged: () => void
}

export function MaintenanceView({ windows, groups, onChanged }: MaintenanceViewProps) {
  const [name, setName] = useState('')
  const [target, setTarget] = useState('*')
  const [durationMin, setDurationMin] = useState(30)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    try {
      setSaving(true)
      const now = new Date()
      const end = new Date(now.getTime() + durationMin * 60 * 1000)
      await api.addMaintenance({
        name: name.trim() || 'Scheduled maintenance',
        start: now.toISOString(),
        end: end.toISOString(),
        targets: [target],
      })
      setName('')
      onChanged()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed creating window')
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async (id: string) => {
    try {
      await api.deleteMaintenance(id)
      onChanged()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Delete failed')
    }
  }

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-7 items-start">
      <section className="xl:col-span-7 rule shadow-hard bg-[var(--paper-bright)]">
        <div className="px-5 py-3 border-b-[1.5px] border-[var(--line)] bg-[var(--paper-dim)] text-[var(--ink)] flex items-center justify-between font-display text-[13px]">
          <span>
            <span className="text-[var(--tangerine)] mr-2">01.</span>
            Maintenance windows
          </span>
          <span className="font-mono-tech text-[10px]">{windows.length}</span>
        </div>

        {windows.length === 0 ? (
          <div className="p-10 text-center text-[12px] text-[var(--ink-3)]">
            No maintenance windows active.
          </div>
        ) : (
          <div className="divide-y-[1.5px] divide-[var(--line)]">
            {windows.map((mw) => (
              <div key={mw.id} className="px-5 py-4 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span
                      className={`seed ${mw.active ? 'seed-degraded' : 'seed-paused'}`}
                    />
                    <span className={`text-[14px] font-bold ${mw.active ? '' : 'text-[var(--ink-3)]'}`}>
                      {mw.name}
                    </span>
                    <span className="font-display text-[10px] border-[2px] border-[var(--line)] px-1.5 py-0.5">
                      {mw.active ? 'Active' : 'Scheduled'}
                    </span>
                  </div>
                  <div className="font-mono-tech text-[11px] text-[var(--ink-3)] mt-0.5 pl-[19px]">
                    Scope: {(mw.targets || ['*']).join(', ')}
                  </div>
                </div>
                <button type="button" onClick={() => void handleDelete(mw.id)} className="btn btn-block !py-1.5">
                  Delete
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="xl:col-span-5 rule shadow-hard bg-[var(--paper-bright)]">
        <div className="px-5 py-3 border-b-[1.5px] border-[var(--line)] bg-[var(--paper-dim)] text-[var(--ink)] font-display text-[13px]">
          <span className="text-[var(--tangerine)] mr-2">+</span>
          Start maintenance window
        </div>

        <form onSubmit={handleCreate} className="p-6 space-y-5">
          {error && (
            <div className="rule shadow-hard-sm bg-[var(--coral)] px-3 py-2 text-[12px] font-bold">
              {error}
            </div>
          )}

          <div>
            <label className="font-display block text-[10px] text-[var(--ink-3)] mb-1">
              Reason
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Database migration or deploy"
              className="input"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="font-display block text-[10px] text-[var(--ink-3)] mb-1">
                Scope
              </label>
              <select value={target} onChange={(e) => setTarget(e.target.value)} className="input">
                <option value="*">All monitors</option>
                {groups.map((g) => (
                  <option key={g} value={`group:${g}`}>
                    {g}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="font-display block text-[10px] text-[var(--ink-3)] mb-1">
                Duration
              </label>
              <select
                value={durationMin}
                onChange={(e) => setDurationMin(Number(e.target.value))}
                className="input"
              >
                <option value={15}>15 min</option>
                <option value={30}>30 min</option>
                <option value={60}>1 hour</option>
                <option value={180}>3 hours</option>
              </select>
            </div>
          </div>

          <button type="submit" disabled={saving} className="w-full btn btn-ink py-3">
            {saving ? 'Activating...' : 'Start maintenance window'}
          </button>
        </form>
      </section>
    </div>
  )
}
