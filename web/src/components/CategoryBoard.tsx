import { useMemo } from 'react'
import type { MonitorStatus, MonitorView } from '../types/periods'
import { MonitorCard } from './MonitorCard'

interface CategoryBoardProps {
  monitors: MonitorView[]
  flashingIds: Record<string, number>
  sortMode: 'attention' | 'group' | 'latency'
  onSelectMonitor: (id: string) => void
  onTriggerMonitor: (id: string) => void
  onFocusGroup: (group: string) => void
}

interface CategorySection {
  index: number
  name: string
  items: MonitorView[]
  priority: number
  downCount: number
  slowCount: number
  upCount: number
  accent: string
}

const STATUS_PRIORITY: Record<MonitorStatus, number> = {
  down: 0,
  degraded: 1,
  pending: 2,
  up: 3,
  maintenance: 4,
  paused: 5,
}

const POD_ACCENTS = ['var(--pod-1)', 'var(--pod-2)', 'var(--pod-3)', 'var(--pod-4)', 'var(--pod-5)']

function accentFor(name: string): string {
  let h = 0
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0
  return POD_ACCENTS[h % POD_ACCENTS.length]
}

export function CategoryBoard({
  monitors,
  flashingIds,
  sortMode,
  onSelectMonitor,
  onTriggerMonitor,
  onFocusGroup,
}: CategoryBoardProps) {
  const { leftCol, rightCol, singleColumn } = useMemo(() => {
    const map = new Map<string, MonitorView[]>()
    for (const m of monitors) {
      const grp = m.config.group || 'Core'
      const arr = map.get(grp) || []
      arr.push(m)
      map.set(grp, arr)
    }

    const sections: CategorySection[] = Array.from(map.entries()).map(([name, rawItems]) => {
      const items = [...rawItems]
      if (sortMode === 'attention') {
        items.sort((a, b) => {
          const d = (STATUS_PRIORITY[a.status] ?? 9) - (STATUS_PRIORITY[b.status] ?? 9)
          return d !== 0 ? d : a.config.name.localeCompare(b.config.name)
        })
      } else if (sortMode === 'latency') {
        items.sort((a, b) => (b.latest?.duration_ms || 0) - (a.latest?.duration_ms || 0))
      }

      const downCount = items.filter((m) => m.status === 'down').length
      const slowCount = items.filter((m) => m.status === 'degraded').length
      const upCount = items.filter((m) => m.status === 'up').length
      const priority = downCount > 0 ? 0 : slowCount > 0 ? 1 : 2

      return {
        index: 0,
        name,
        items,
        priority,
        downCount,
        slowCount,
        upCount,
        accent: accentFor(name),
      }
    })

    if (sortMode === 'attention') {
      sections.sort((a, b) => {
        if (a.priority !== b.priority) return a.priority - b.priority
        return b.items.length - a.items.length || a.name.localeCompare(b.name)
      })
    } else if (sortMode === 'latency') {
      sections.sort((a, b) => {
        const aMax = Math.max(...a.items.map((i) => i.latest?.duration_ms || 0))
        const bMax = Math.max(...b.items.map((i) => i.latest?.duration_ms || 0))
        return bMax - aMax
      })
    }

    sections.forEach((s, i) => {
      s.index = i + 1
    })

    if (sections.length <= 1) {
      return { leftCol: sections, rightCol: [] as CategorySection[], singleColumn: true }
    }

    const left: CategorySection[] = []
    const right: CategorySection[] = []
    let leftWeight = 0
    let rightWeight = 0

    for (const sec of sections) {
      const weight = sec.items.length + 0.7
      if (leftWeight <= rightWeight) {
        left.push(sec)
        leftWeight += weight
      } else {
        right.push(sec)
        rightWeight += weight
      }
    }

    return { leftCol: left, rightCol: right, singleColumn: false }
  }, [monitors, sortMode])

  const renderSection = (sec: CategorySection) => (
    <section key={sec.name} aria-label={sec.name} className="rule shadow-hard bg-[var(--paper-bright)]">
      {/* Flap header */}
      <div className="flex items-center justify-between gap-3 px-5 py-3 border-b-[1.5px] border-[var(--line)] bg-[var(--paper-dim)]">
        <button
          type="button"
          onClick={() => onFocusGroup(sec.name)}
          className="flex items-center gap-2 min-w-0 text-left group cursor-pointer"
        >
          <span className="font-mono-tech text-[10px] font-bold text-[var(--ink-3)]">
            {String(sec.index).padStart(2, '0')}.
          </span>
          <span className="seed" style={{ backgroundColor: sec.accent }} />
          <h3 className="font-display text-[13px] text-[var(--ink)] group-hover:underline transition-colors truncate">
            {sec.name}
          </h3>
          <span className="font-mono-tech text-[10px] text-[var(--ink-3)]">({sec.items.length})</span>
        </button>

        <div className="flex items-center gap-2 shrink-0">
          {sec.downCount > 0 && (
            <span className="font-display text-[10.5px] bg-[var(--tangerine)] text-[var(--on-accent)] px-2 py-0.5 rule">
              {sec.downCount} down
            </span>
          )}
          {sec.slowCount > 0 && (
            <span className="font-display text-[10.5px] bg-[var(--sun)] text-[var(--ink)] px-2 py-0.5 rule">
              {sec.slowCount} slow
            </span>
          )}
          {sec.downCount === 0 && sec.slowCount === 0 && (
            <span className="font-mono-tech text-[10px] uppercase text-[var(--ink-3)]">
              {sec.upCount}/{sec.items.length} up
            </span>
          )}
        </div>
      </div>

      {/* Monitor rows */}
      <div className="divide-y-[2px] divide-[var(--line)]">
        {sec.items.map((mon) => (
          <MonitorCard
            key={mon.config.id}
            monitor={mon}
            flashing={Boolean(flashingIds[mon.config.id])}
            onSelect={onSelectMonitor}
            onTrigger={onTriggerMonitor}
          />
        ))}
      </div>

      {/* Sawtooth footer edge */}
      <div aria-hidden="true" className="h-[6px] border-t-[1.5px] border-[var(--line)]" style={{ background: sec.accent }} />
    </section>
  )

  if (singleColumn) {
    return <div className="space-y-7 animate-pop-in">{leftCol.map(renderSection)}</div>
  }

  return (
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-7 items-start animate-pop-in">
      <div className="space-y-7">{leftCol.map(renderSection)}</div>
      <div className="space-y-7">{rightCol.map(renderSection)}</div>
    </div>
  )
}
