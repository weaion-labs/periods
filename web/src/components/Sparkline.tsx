import { useState } from 'react'
import { formatClock, formatLatency } from '../lib/format'
import type { ProbeResult } from '../types/periods'

interface MiniSparklineProps {
  history: ProbeResult[]
  accentHex: string
  width?: number
  height?: number
}

export function MiniSparkline({ history, accentHex, width = 70, height = 18 }: MiniSparklineProps) {
  const points = history.slice(-24)
  if (points.length < 2) {
    return (
      <div
        className="flex items-center justify-center font-mono-tech text-[10px] text-[var(--ink-3)]"
        style={{ width, height }}
      >
        --
      </div>
    )
  }

  const values = points.map((p) => p.duration_ms || 1)
  const min = Math.min(...values)
  const max = Math.max(...values)
  const span = Math.max(max - min, 10)

  const coords = values.map((v, idx) => {
    const x = (idx / (values.length - 1)) * (width - 4) + 2
    const y = height - 3 - ((v - min) / span) * (height - 6)
    return { x, y }
  })

  const linePath = coords.map((c, i) => `${i === 0 ? 'M' : 'L'}${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ')

  return (
    <svg width={width} height={height} className="overflow-visible shrink-0" aria-hidden="true">
      <path
        d={linePath}
        fill="none"
        stroke={accentHex}
        strokeWidth="2.4"
        strokeLinecap="square"
        strokeLinejoin="miter"
      />
    </svg>
  )
}

interface LatencyAreaChartProps {
  history: ProbeResult[]
  accentHex: string
}

export function LatencyAreaChart({ history, accentHex }: LatencyAreaChartProps) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null)
  const points = history.slice(-80)

  if (points.length < 2) {
    return (
      <div className="h-44 rule bg-[var(--paper-dim)] shadow-hard-sm flex items-center justify-center font-mono-tech text-[11px] uppercase text-[var(--ink-3)]">
        Collecting latency samples...
      </div>
    )
  }

  const W = 560
  const H = 164
  const padL = 42
  const padR = 12
  const padT = 16
  const padB = 24

  const values = points.map((p) => p.duration_ms || 0)
  const maxVal = Math.max(...values, 20)
  const plotW = W - padL - padR
  const plotH = H - padT - padB

  const coords = points.map((p, i) => {
    const x = padL + (i / (points.length - 1)) * plotW
    const y = padT + plotH - (p.duration_ms / maxVal) * plotH
    return { x, y, p }
  })

  const lineD = coords.map((c, i) => `${i === 0 ? 'M' : 'L'}${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ')

  const ticks = [0, 0.5, 1].map((frac) => ({
    y: padT + plotH * (1 - frac),
    label: Math.round(maxVal * frac),
  }))

  const active = hoverIdx !== null ? coords[hoverIdx] : null

  return (
    <div className="relative rule bg-[var(--paper-bright)] shadow-hard-sm p-3">
      <div className="flex items-center justify-between mb-2">
        <span className="font-display text-[11px]">Response latency</span>
        {active ? (
          <span className="font-mono-tech text-[11px]">
            {formatClock(active.p.timestamp)} /{' '}
            <span className="font-bold" style={{ color: active.p.success ? 'var(--ink)' : 'var(--tangerine)' }}>
              {formatLatency(active.p.duration_ms)}
            </span>
          </span>
        ) : (
          <span className="font-mono-tech text-[10.5px] uppercase text-[var(--ink-3)]">
            last {points.length} probes
          </span>
        )}
      </div>

      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="w-full h-40 select-none"
        onMouseLeave={() => setHoverIdx(null)}
        onMouseMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect()
          const relX = ((e.clientX - rect.left) / rect.width) * W
          const clamped = Math.max(padL, Math.min(padL + plotW, relX))
          const ratio = (clamped - padL) / plotW
          setHoverIdx(Math.round(ratio * (points.length - 1)))
        }}
      >
        {ticks.map((t) => (
          <g key={t.label}>
            <line
              x1={padL}
              y1={t.y}
              x2={W - padR}
              y2={t.y}
              stroke="var(--paper-dim)"
              strokeWidth="1.5"
            />
            <text
              x={padL - 8}
              y={t.y + 3}
              textAnchor="end"
              fill="var(--ink-3)"
              fontSize="9.5"
              fontFamily="IBM Plex Mono, monospace"
            >
              {t.label}
            </text>
          </g>
        ))}

        <path
          d={lineD}
          fill="none"
          stroke={accentHex}
          strokeWidth="3.5"
          strokeLinejoin="miter"
        />

        {coords.map((c, idx) =>
          !c.p.success ? (
            <rect key={idx} x={c.x - 3} y={c.y - 3} width="7" height="7" fill="var(--tangerine)" stroke="var(--ink)" strokeWidth="1.5" />
          ) : null
        )}

        {active && (
          <g>
            <line x1={active.x} y1={padT} x2={active.x} y2={padT + plotH} stroke="var(--ink)" strokeWidth="1.5" strokeDasharray="3 3" />
            <rect
              x={active.x - 4}
              y={active.y - 4}
              width="9"
              height="9"
              fill={active.p.success ? accentHex : 'var(--tangerine)'}
              stroke="var(--ink)"
              strokeWidth="1.5"
            />
          </g>
        )}

        <text x={padL} y={H - 5} fill="var(--ink-3)" fontSize="9" fontFamily="IBM Plex Mono, monospace">
          {formatClock(points[0].timestamp)}
        </text>
        <text x={W - padR} y={H - 5} textAnchor="end" fill="var(--ink-3)" fontSize="9" fontFamily="IBM Plex Mono, monospace">
          {formatClock(points[points.length - 1].timestamp)}
        </text>
      </svg>
    </div>
  )
}
