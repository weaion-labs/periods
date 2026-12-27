import type { DayBucket } from '../types/periods'

const DAYS = 90

/** One bar per day for the last 90 days. Height never changes, so gaps mean "no data". */
export function DayStrip({ days }: { days: DayBucket[] }) {
  const byDay = new Map(days.map((d) => [d.t, d]))
  const today = Math.floor(Date.now() / 86_400_000)
  const cells = Array.from({ length: DAYS }, (_, i) => {
    const t = today - (DAYS - 1 - i)
    return { t, d: byDay.get(t) ?? byDay.get(t * 86_400) }
  })
  return (
    <div className="rule shadow-hard-sm bg-[var(--paper-bright)] p-4">
      <div className="flex items-center justify-between mb-2.5 font-display text-[11px]">
        <span>Last 90 days</span>
        <span className="font-mono-tech text-[10.5px] text-[var(--ink-3)]">{days.length} recorded</span>
      </div>
      <div className="flex gap-[2px] h-7">
        {cells.map(({ t, d }) => {
          const pct = d && d.n > 0 ? (d.ok / d.n) * 100 : null
          const color =
            pct === null
              ? 'var(--paper-dim)'
              : pct >= 99.5
                ? 'var(--seed-acid)'
                : pct >= 95
                  ? 'var(--seed-sun)'
                  : 'var(--seed-tangerine)'
          const date = new Date(t * 86_400_000).toLocaleDateString([], { day: '2-digit', month: 'short' })
          return (
            <div
              key={t}
              className="flex-1"
              style={{ backgroundColor: color }}
              title={pct === null ? `${date}: no data` : `${date}: ${pct.toFixed(pct === 100 ? 0 : 2)}% up`}
            />
          )
        })}
      </div>
    </div>
  )
}
