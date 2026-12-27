import { useMemo, useState } from 'react'
import { STATUS_VISUALS, formatLatency, formatUptime } from '../lib/format'
import type { MonitorView, SystemSummary } from '../types/periods'

interface ConstellationViewProps {
  summary: SystemSummary
  monitors: MonitorView[]
  flashingIds: Record<string, number>
  onSelect: (id: string) => void
}

interface GroupNode {
  name: string
  x: number
  y: number
  healthy: number
  total: number
  accent: string
}

interface ServiceNode {
  monitor: MonitorView
  groupName: string
  x: number
  y: number
  groupX: number
  groupY: number
}

const GROUP_COLORS = ['var(--pod-1)', 'var(--pod-2)', 'var(--pod-3)', 'var(--pod-4)', 'var(--pod-5)']

function accentFor(name: string): string {
  let h = 0
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0
  return GROUP_COLORS[h % GROUP_COLORS.length]
}

export function ConstellationView({
  summary,
  monitors,
  flashingIds,
  onSelect,
}: ConstellationViewProps) {
  const [hoveredId, setHoveredId] = useState<string | null>(null)
  const [hoveredGroup, setHoveredGroup] = useState<string | null>(null)

  const layout = useMemo(() => {
    const rowH = 50
    const padY = 18
    const totalRows = Math.max(monitors.length, 1)
    const H = Math.max(340, totalRows * rowH + padY * 2)
    const W = 1080

    const coreX = 32
    const coreW = 210
    const coreH = 84
    const coreY = H / 2 - coreH / 2

    const groupX = 352
    const groupW = 216
    const groupH = 46

    const svcX = 690
    const svcW = 358
    const svcH = 40

    const byGroup = new Map<string, MonitorView[]>()
    for (const m of monitors) {
      const arr = byGroup.get(m.config.group) || []
      arr.push(m)
      byGroup.set(m.config.group, arr)
    }

    const groups: GroupNode[] = []
    const services: ServiceNode[] = []
    let rowIdx = 0

    for (const [gName, items] of byGroup.entries()) {
      const startRow = rowIdx
      const endRow = rowIdx + items.length - 1
      const midY = padY + ((startRow + endRow) / 2) * rowH + rowH / 2

      const healthy = items.filter((m) => m.status === 'up').length
      const accent = accentFor(gName)

      groups.push({
        name: gName,
        x: groupX,
        y: midY - groupH / 2,
        healthy,
        total: items.length,
        accent,
      })

      for (const m of items) {
        const y = padY + rowIdx * rowH + (rowH - svcH) / 2
        services.push({
          monitor: m,
          groupName: gName,
          x: svcX,
          y,
          groupX: groupX + groupW,
          groupY: midY,
        })
        rowIdx++
      }
    }

    return { W, H, coreX, coreY, coreW, coreH, groupW, groupH, svcW, svcH, groups, services }
  }, [monitors])

  const activeGroup = useMemo(() => {
    if (hoveredGroup) return hoveredGroup
    if (hoveredId) {
      return layout.services.find((s) => s.monitor.config.id === hoveredId)?.groupName || null
    }
    return null
  }, [hoveredGroup, hoveredId, layout.services])

  const cubicPath = (x1: number, y1: number, x2: number, y2: number) => {
    const dx = (x2 - x1) * 0.5
    return `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`
  }

  const coreOutX = layout.coreX + layout.coreW
  const coreOutY = layout.coreY + layout.coreH / 2

  return (
    <div className="rule shadow-hard bg-[var(--paper-bright)] overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 border-b-[1.5px] border-[var(--line)]">
        <div className="flex items-center gap-2">
          <span className="seed seed-up" />
          <h3 className="font-display text-[13px]">Service topology</h3>
        </div>
        <div className="flex items-center gap-3 font-mono-tech text-[10px] uppercase">
          <span className="inline-flex items-center gap-1.5">
            <span className="seed h-2.5 w-2.5 seed-up" /> Nominal
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="seed h-2.5 w-2.5 seed-degraded" /> Slow
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="seed h-2.5 w-2.5 seed-down" /> Down
          </span>
        </div>
      </div>

      <div className="topology-canvas overflow-x-auto p-3 sm:p-5">
        <svg
          viewBox={`0 0 ${layout.W} ${layout.H}`}
          className="w-full max-h-[480px] min-w-[780px] mx-auto h-auto select-none"
        >
          {layout.groups.map((g) => {
            const gx = g.x
            const gy = g.y + layout.groupH / 2
            const d = cubicPath(coreOutX, coreOutY, gx, gy)
            const highlight = !activeGroup || activeGroup === g.name
            const color = activeGroup === g.name ? g.accent : 'var(--ink-3)'
            return (
              <path
                key={`c-g-${g.name}`}
                d={d}
                fill="none"
                stroke={color}
                strokeWidth={activeGroup === g.name ? 4 : 2}
                strokeOpacity={highlight ? 0.95 : 0.2}
              />
            )
          })}

          {layout.services.map((s) => {
            const vis = STATUS_VISUALS[s.monitor.status] || STATUS_VISUALS.pending
            const sx = s.x
            const sy = s.y + layout.svcH / 2
            const d = cubicPath(s.groupX, s.groupY, sx, sy)
            const isFlashing = Boolean(flashingIds[s.monitor.config.id])
            const isFocused = hoveredId === s.monitor.config.id || hoveredGroup === s.groupName
            const dimmed =
              (hoveredId !== null && hoveredId !== s.monitor.config.id) ||
              (hoveredGroup !== null && hoveredGroup !== s.groupName)

            return (
              <g key={`g-s-${s.monitor.config.id}`}>
                <path
                  d={d}
                  fill="none"
                  stroke={
                    isFocused || isFlashing || s.monitor.status === 'down'
                      ? vis.cssVar
                      : 'var(--ink-3)'
                  }
                  strokeWidth={isFocused || isFlashing ? 3.5 : 1.8}
                  strokeOpacity={dimmed ? 0.12 : 0.9}
                />
                {isFlashing && (
                  <rect width="8" height="8" x="-4" y="-4" fill={vis.cssVar} stroke="var(--line)" strokeWidth="1.5" opacity="0">
                    <animateMotion dur="0.6s" repeatCount="1" path={d} fill="freeze" />
                    <animate attributeName="opacity" values="0;1;1;0" keyTimes="0;0.08;0.85;1" dur="0.6s" fill="freeze" />
                  </rect>
                )}
              </g>
            )
          })}

          {/* Core node */}
          <g>
            <rect
              x={layout.coreX}
              y={layout.coreY}
              width={layout.coreW}
              height={layout.coreH}
              fill="var(--ink)"
              rx="0"
            />
            <rect x={layout.coreX} y={layout.coreY} width="6" height={layout.coreH} fill="var(--tangerine)" />
            <text
              x={layout.coreX + 18}
              y={layout.coreY + 30}
              fill="var(--paper-bright)"
              fontSize="19"
              fontFamily="Space Grotesk, sans-serif" fontWeight={700}
            >
              PERIODS
              <tspan fill="var(--tangerine)">.</tspan>
            </text>
            <text
              x={layout.coreX + 18}
              y={layout.coreY + 52}
              fill="var(--paper-dim)"
              fontSize="10.5"
              fontFamily="IBM Plex Mono, monospace"
            >
              {summary.total_monitors} probes / {formatLatency(summary.avg_latency_ms)}
            </text>
            <text
              x={layout.coreX + 18}
              y={layout.coreY + 70}
              fill="var(--paper-dim)"
              fontSize="10.5"
              fontFamily="IBM Plex Mono, monospace"
            >
              sla {formatUptime(summary.fleet_uptime_24h)}
            </text>
            <rect x={coreOutX - 4} y={coreOutY - 4} width="8" height="8" fill="var(--tangerine)" stroke="var(--paper-bright)" strokeWidth="2" />
          </g>

          {/* Group nodes */}
          {layout.groups.map((g) => {
            const isDim = activeGroup !== null && activeGroup !== g.name
            return (
              <g
                key={`grp-${g.name}`}
                className="cursor-pointer"
                opacity={isDim ? 0.35 : 1}
                onMouseEnter={() => setHoveredGroup(g.name)}
                onMouseLeave={() => setHoveredGroup(null)}
              >
                <rect
                  x={g.x}
                  y={g.y}
                  width={layout.groupW}
                  height={layout.groupH}
                  fill={g.accent}
                  stroke="var(--line)"
                  strokeWidth="2.5"
                />
                <rect x={g.x + 12} y={g.y + 12} width="22" height="22" fill="var(--paper-bright)" stroke="var(--line)" strokeWidth="2" />
                <text
                  x={g.x + 12 + 11}
                  y={g.y + 12 + 17}
                  textAnchor="middle"
                  fill="var(--ink)"
                  fontSize="13"
                  fontWeight="700"
                  fontFamily="IBM Plex Mono, monospace"
                >
                  {g.total}
                </text>
                <text
                  x={g.x + 40}
                  y={g.y + 19}
                  fill="var(--ink)"
                  fontSize="11"
                  fontWeight="700"
                  fontFamily="Space Grotesk, sans-serif"
                >
                  {g.name.toUpperCase()}
                </text>
                <text
                  x={g.x + 40}
                  y={g.y + 34}
                  fill="var(--ink)"
                  fontSize="9.5"
                  fontFamily="IBM Plex Mono, monospace"
                >
                  {g.healthy}/{g.total} nominal
                </text>
              </g>
            )
          })}

          {/* Service nodes */}
          {layout.services.map((s) => {
            const vis = STATUS_VISUALS[s.monitor.status] || STATUS_VISUALS.pending
            const isHovered = hoveredId === s.monitor.config.id
            const isFlashing = Boolean(flashingIds[s.monitor.config.id])
            const isDim =
              (hoveredId !== null && hoveredId !== s.monitor.config.id) ||
              (hoveredGroup !== null && hoveredGroup !== s.groupName)

            return (
              <g
                key={`svc-${s.monitor.config.id}`}
                className="cursor-pointer"
                opacity={isDim ? 0.3 : 1}
                onMouseEnter={() => setHoveredId(s.monitor.config.id)}
                onMouseLeave={() => setHoveredId(null)}
                onClick={() => onSelect(s.monitor.config.id)}
              >
                <rect
                  x={s.x}
                  y={s.y}
                  width={layout.svcW}
                  height={layout.svcH}
                  fill={s.monitor.status === 'down' ? 'var(--coral)' : 'var(--paper-bright)'}
                  stroke={isFlashing ? vis.cssVar : 'var(--line)'}
                  strokeWidth={isHovered || isFlashing ? 3 : 2}
                />
                <rect x={s.x + 10} y={s.y + 14} width="12" height="12" fill={vis.cssVar} stroke="var(--line)" strokeWidth="2" />
                <text
                  x={s.x + 28}
                  y={s.y + 18}
                  fill="var(--ink)"
                  fontSize="12"
                  fontWeight="700"
                  fontFamily="Space Grotesk, sans-serif"
                >
                  {s.monitor.config.name.length > 26
                    ? s.monitor.config.name.slice(0, 25) + '...'
                    : s.monitor.config.name}
                </text>
                <text
                  x={s.x + 28}
                  y={s.y + 33}
                  fill="var(--ink-3)"
                  fontSize="9.5"
                  fontFamily="IBM Plex Mono, monospace"
                >
                  {s.monitor.latest?.protocol || s.monitor.config.type} / {formatUptime(s.monitor.stats.uptime_24h)}
                </text>
                <text
                  x={s.x + layout.svcW - 12}
                  y={s.y + 24}
                  textAnchor="end"
                  fill="var(--ink)"
                  fontSize="12.5"
                  fontWeight="700"
                  fontFamily="IBM Plex Mono, monospace"
                >
                  {s.monitor.latest ? formatLatency(s.monitor.latest.duration_ms) : '--'}
                </text>
              </g>
            )
          })}
        </svg>
      </div>
    </div>
  )
}
