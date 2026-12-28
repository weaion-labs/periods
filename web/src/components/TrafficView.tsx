import { useEffect, useState } from 'react'
import { api } from '../lib/api'
import { formatBytes, formatCount, formatDayTime } from '../lib/format'
import type { SiteCounts, SiteTraffic, TrafficFlag, TrafficView as Traffic } from '../types/periods'

const RANGES = [
  { days: 1, label: 'Today' },
  { days: 7, label: '7 days' },
  { days: 30, label: '30 days' },
  { days: 90, label: '90 days' },
]

const FLAG_LABELS: Record<string, string> = {
  trap: 'Fell for a trap',
  exposed: 'Secret file was readable',
  probe: 'Looked for weak spots',
  injection: 'Tried attack links',
  'high volume': 'Over 10,000 hits from one address',
}

const COLUMNS: Array<{ key: keyof SiteCounts; label: string }> = [
  { key: 'hits', label: 'Hits' },
  { key: 'visitors', label: 'Visitors' },
  { key: 'bots', label: 'Bots' },
  { key: 'ai_bots', label: 'AI bots' },
  { key: 'errors', label: 'Errors' },
  { key: 'red_flags', label: 'Red flags' },
]

export function TrafficView({ selectedGroup, onSelectMonitor }: { selectedGroup?: string; onSelectMonitor: (id: string) => void }) {
  const [days, setDays] = useState(7)
  const [data, setData] = useState<Traffic | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [openHost, setOpenHost] = useState<string | null>(null)
  const [sort, setSort] = useState<keyof SiteCounts>('hits')

  useEffect(() => {
    let gone = false
    const load = () =>
      api
        .getTraffic(days)
        .then((d) => {
          if (gone) return
          setData(d)
          setError(null)
        })
        .catch((err) => !gone && setError(err instanceof Error ? err.message : 'Could not load traffic'))
    void load()
    const id = window.setInterval(() => {
      if (!document.hidden) void load()
    }, 30_000)
    return () => {
      gone = true
      window.clearInterval(id)
    }
  }, [days])

  if (!data) return <p className="py-16 text-center text-[13px] text-[var(--ink-3)]">{error || 'Loading traffic...'}</p>

  if (!data.connected && data.sites.every((s) => s.hits === 0)) {
    return (
      <div className="rule shadow-hard bg-[var(--paper-bright)] px-6 py-10 max-w-2xl mx-auto">
        <p className="font-display text-xl">No visitor data yet</p>
        <p className="text-[13px] text-[var(--ink-3)] mt-2">
          Periods counts visitors from your web server's access log, and that log is not connected. Turn on JSON access
          logs in Caddy, then set <code className="font-mono-tech">analytics.log_path</code> in periods.json. Hits,
          visitors, bots, AI bots, errors and red flags will then show here and on every monitor.
        </p>
      </div>
    )
  }

  const sites = data.sites
    .filter((s) => !selectedGroup || selectedGroup === 'ALL' || s.group === selectedGroup)
    .sort((a, b) => b[sort] - a[sort] || a.host.localeCompare(b.host))
  const sum = (k: keyof SiteCounts) => sites.reduce((n, s) => n + s[k], 0)
  const top = Math.max(1, ...sites.map((s) => s.hits))
  const shown = new Set(sites.map((s) => s.host))
  const flags = data.flags.filter((f) => f.hosts.some((h) => shown.has(h)))
  const red = flags.filter((f) => f.red)
  const scanners = flags.filter((f) => !f.red)

  return (
    <div className="space-y-6 animate-pop-in">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {RANGES.map((r) => (
            <button
              key={r.days}
              type="button"
              onClick={() => setDays(r.days)}
              className={`px-3 py-1.5 rule text-[12.5px] font-semibold cursor-pointer ${
                days === r.days ? 'bg-[var(--tangerine)] text-[var(--on-accent)]' : 'bg-[var(--paper-bright)] text-[var(--ink-3)] hover:text-[var(--ink)]'
              }`}
            >
              {r.label}
            </button>
          ))}
        </div>
        <span className="text-[12px] text-[var(--ink-3)]">
          {!data.connected ? 'The access log has gone quiet' : data.updated_at ? `Updated ${formatDayTime(data.updated_at)}` : ''}
        </span>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
        {COLUMNS.map((c) => {
          const hot = c.key === 'red_flags' && sum(c.key) > 0
          return (
            <button
              key={c.key}
              type="button"
              onClick={() => setSort(c.key)}
              title={`Sort sites by ${c.label.toLowerCase()}`}
              className={`sticker sticker-interactive px-4 py-3.5 text-left ${hot ? 'bg-[var(--tangerine)] text-[var(--on-accent)]' : 'bg-[var(--paper-bright)]'}`}
            >
              <span className={`block text-[12px] font-semibold ${hot ? '' : 'text-[var(--ink-3)]'}`}>
                {c.label}
                {sort === c.key ? ' \u2193' : ''}
              </span>
              <span className="block font-display text-[26px] leading-none mt-1.5">{formatCount(sum(c.key))}</span>
            </button>
          )
        })}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-7 items-start">
        <section className="xl:col-span-2 rule shadow-hard bg-[var(--paper-bright)]" aria-label="Sites">
          <div className="px-5 py-3 border-b-[1.5px] border-[var(--line)] bg-[var(--paper-dim)] font-display text-[13px]">Sites</div>
          {sites.length === 0 && <p className="px-5 py-8 text-center text-[13px] text-[var(--ink-3)]">No sites in this category.</p>}
          <div className="divide-y divide-[var(--rule-soft)]">
            {sites.map((s) => (
              <SiteRow
                key={s.host}
                s={s}
                share={s.hits / top}
                open={openHost === s.host}
                onToggle={() => setOpenHost((h) => (h === s.host ? null : s.host))}
                onSelectMonitor={onSelectMonitor}
              />
            ))}
          </div>
        </section>

        <div className="space-y-7">
          <section className="rule shadow-hard bg-[var(--paper-bright)]" aria-label="Red flags">
            <div className="px-5 py-3 border-b-[1.5px] border-[var(--line)] bg-[var(--paper-dim)] font-display text-[13px]">Red flags</div>
            {red.length === 0 ? (
              <p className="px-5 py-6 text-[13px] text-[var(--ink-3)]">Nothing needs you.</p>
            ) : (
              <div className="divide-y divide-[var(--rule-soft)] max-h-[360px] overflow-y-auto">
                {red.map((f, i) => (
                  <FlagRow key={i} f={f} />
                ))}
              </div>
            )}
          </section>

          <section className="rule shadow-hard bg-[var(--paper-bright)]" aria-label="Scanners">
            <div className="px-5 py-3 border-b-[1.5px] border-[var(--line)] bg-[var(--paper-dim)] flex items-baseline justify-between gap-3">
              <span className="font-display text-[13px]">Scanners</span>
              <span className="text-[12px] text-[var(--ink-3)]">{plural(sum('probes'), 'try', 'tries')}</span>
            </div>
            {scanners.length === 0 ? (
              <p className="px-5 py-6 text-[13px] text-[var(--ink-3)]">None seen.</p>
            ) : (
              <>
                <p className="px-5 pt-3 text-[12px] text-[var(--ink-3)]">Bots looking for a way in. Normal, and nothing to do.</p>
                <div className="divide-y divide-[var(--rule-soft)] max-h-[480px] overflow-y-auto">
                  {scanners.map((f, i) => (
                    <FlagRow key={i} f={f} />
                  ))}
                </div>
              </>
            )}
          </section>
        </div>
      </div>
    </div>
  )
}

function plural(n: number, one: string, many: string) {
  return `${formatCount(n)} ${n === 1 ? one : many}`
}

function FlagRow({ f }: { f: TrafficFlag }) {
  return (
    <div className="px-5 py-2.5 text-[12.5px]">
      <div className="flex items-baseline justify-between gap-3">
        <span className={`font-semibold min-w-0 truncate ${f.red ? 'text-[var(--danger)]' : ''}`}>{FLAG_LABELS[f.kind] || f.kind}</span>
        <span className="shrink-0 text-[12px] text-[var(--ink-3)]">
          {f.red ? plural(f.count, 'time', 'times') : plural(f.count, 'try', 'tries')}
          {f.hosts.length > 1 ? `, ${f.hosts.length} sites` : ''}
        </span>
      </div>
      <div className="mt-0.5 font-mono-tech text-[11px] text-[var(--ink-3)] break-all">
        {f.host}
        {f.path}
      </div>
      <div className="mt-0.5 font-mono-tech text-[11px] text-[var(--ink-3)]">
        {f.ip}
        {f.detail ? `, ${f.detail}` : ''}, {formatDayTime(f.time)}
      </div>
    </div>
  )
}

function SiteRow({
  s,
  share,
  open,
  onToggle,
  onSelectMonitor,
}: {
  s: SiteTraffic
  share: number
  open: boolean
  onToggle: () => void
  onSelectMonitor: (id: string) => void
}) {
  const peak = Math.max(1, ...s.days.map((d) => d.hits))
  return (
    <div>
      <button type="button" onClick={onToggle} aria-expanded={open} className="w-full text-left px-5 py-3.5 hover:bg-[var(--paper-dim)] cursor-pointer">
        <div className="flex items-baseline justify-between gap-3">
          <span className="min-w-0 truncate">
            <span className="text-[14px] font-bold">{s.name || s.host}</span>
            {s.name && s.name !== s.host && <span className="ml-2 text-[12px] text-[var(--ink-3)]">{s.host}</span>}
          </span>
          {s.red_flags > 0 && (
            <span className="text-[12px] font-semibold text-[var(--danger)] shrink-0">
              {formatCount(s.red_flags)} red flag{s.red_flags === 1 ? '' : 's'}
            </span>
          )}
        </div>
        <div className="mt-2 h-1.5 bg-[var(--paper-dim)]">
          <div className="h-full bg-[var(--pod-1)]" style={{ width: `${Math.max(share * 100, s.hits > 0 ? 1 : 0)}%` }} />
        </div>
        <div className="mt-2 flex flex-wrap gap-x-5 gap-y-0.5 font-mono-tech text-[11.5px] text-[var(--ink-3)]">
          {COLUMNS.slice(0, 5).map((c) => (
            <span key={c.key}>
              <span className={s[c.key] > 0 ? 'text-[var(--ink)]' : ''}>{formatCount(s[c.key])}</span> {c.key === 'ai_bots' ? 'AI bots' : c.label.toLowerCase()}
            </span>
          ))}
          <span>{formatBytes(s.bytes)}</span>
          {s.probes > 0 && <span>{plural(s.probes, 'scanner try', 'scanner tries')}</span>}
        </div>
      </button>

      {open && (
        <div className="px-5 pt-3 pb-5 space-y-4">
          {s.days.length > 1 && (
            <div className="flex items-end gap-[3px] h-20 pt-2">
              {s.days.map((d) => (
                <div
                  key={d.day}
                  title={`${d.day}: ${d.hits} hits, ${d.visitors} visitors, ${d.bots + d.ai_bots} bots`}
                  className="flex-1 max-w-10 bg-[var(--pod-1)] hover:bg-[var(--seed-tangerine)]"
                  style={{ height: `${Math.max(3, (d.hits / peak) * 100)}%` }}
                />
              ))}
            </div>
          )}
          <div className="grid sm:grid-cols-2 gap-5">
            <Top title="Top pages" rows={s.top_paths} empty="No pages yet" />
            <Top title="Top bots" rows={s.top_bots} empty="No bots yet" />
          </div>
          {s.monitor_id && (
            <button type="button" className="btn !py-1 !px-2.5 !text-[12px]" onClick={() => onSelectMonitor(s.monitor_id)}>
              Open monitor
            </button>
          )}
        </div>
      )}
    </div>
  )
}

function Top({ title, rows, empty }: { title: string; rows: Array<{ name: string; hits: number }>; empty: string }) {
  return (
    <div className="min-w-0">
      <div className="text-[12px] font-semibold mb-1.5">{title}</div>
      {rows.length === 0 && <p className="text-[12px] text-[var(--ink-3)]">{empty}</p>}
      {rows.slice(0, 8).map((r) => (
        <div key={r.name} className="flex justify-between gap-3 font-mono-tech text-[11.5px] py-0.5">
          <span className="truncate text-[var(--ink-2)]" title={r.name}>
            {r.name}
          </span>
          <span className="shrink-0">{formatCount(r.hits)}</span>
        </div>
      ))}
    </div>
  )
}
