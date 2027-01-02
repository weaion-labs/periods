import { useCallback, useEffect, useState } from 'react'
import { api } from '../lib/api'
import { formatCount, formatDayTime, formatRelativeTime } from '../lib/format'
import { AttackersCard } from './AttackersCard'
import { useConfirm } from './ConfirmDialog'
import type { SecurityCase, SecurityView as Security, Severity } from '../types/periods'

const SEV_COLOR: Record<Severity, string> = {
  critical: 'var(--seed-tangerine)',
  high: 'var(--seed-tangerine)',
  medium: 'var(--seed-sun)',
  low: 'var(--seed-paused)',
  info: 'var(--seed-paused)',
}

const SEV_RANK: Record<Severity, number> = { critical: 0, high: 1, medium: 2, low: 3, info: 4 }

export function SecurityView({ onChanged }: { onChanged: () => void }) {
  const [data, setData] = useState<Security | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [tab, setTab] = useState<'open' | 'resolved'>('open')
  const [openId, setOpenId] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const confirm = useConfirm()

  const load = useCallback(async () => {
    try {
      setData(await api.getSecurity())
      setError(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load security data')
    }
  }, [])

  useEffect(() => {
    void load()
    const id = window.setInterval(() => {
      if (!document.hidden) void load()
    }, 15_000)
    return () => window.clearInterval(id)
  }, [load])

  const act = async (job: () => Promise<unknown>) => {
    setBusy(true)
    try {
      await job()
      await load()
      onChanged()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'That did not work')
    } finally {
      setBusy(false)
    }
  }

  if (!data) return <p className="py-16 text-center text-[13px] text-[var(--ink-3)]">{error || 'Loading security...'}</p>

  const open = data.cases.filter((c) => c.status === 'open')
  const list = data.cases
    .filter((c) => c.status === tab)
    .sort((a, b) => (tab === 'open' ? SEV_RANK[a.severity] - SEV_RANK[b.severity] : 0) || b.last_seen.localeCompare(a.last_seen))
  const today = data.days[data.days.length - 1]
  const isToday = today?.day === new Date().toISOString().slice(0, 10)
  const caught = isToday ? today.honey + today.traps : 0
  const last = data.logins[0]

  return (
    <div className="space-y-6 animate-pop-in">
      {(!data.sentinel_ok || data.errors.length > 0 || error) && (
        <div role="status" className="rule shadow-hard-sm bg-[var(--sun)] px-4 py-2.5 text-[12.5px]">
          {error ||
            (!data.sentinel_ok
              ? `The log watcher is not running${data.last_seen ? `, last seen ${formatRelativeTime(data.last_seen)} ago` : ''}. Start periods-sentinel.`
              : data.errors.join(' / '))}
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-5">
        <Tile
          label="Open cases"
          value={String(open.length)}
          note={open.length === 0 ? 'Nothing needs you' : `${open.filter((c) => SEV_RANK[c.severity] <= 1).length} urgent`}
          hot={open.some((c) => SEV_RANK[c.severity] <= 1)}
        />
        <Tile
          label="SSH bots today"
          value={formatCount(data.ssh_bots_today)}
          note={`${formatCount(data.ssh_bots_week)} this week, ${formatCount(data.ssh_bots_month)} this month`}
        />
        <Tile
          label="Caught in traps today"
          value={formatCount(caught)}
          note={data.trap_hosts.length ? `Fake files on ${data.trap_hosts.length} site${data.trap_hosts.length === 1 ? '' : 's'}` : 'No traps set up'}
        />
        <Tile
          label="Last login"
          value={last ? (formatRelativeTime(last.time) === 'Now' ? 'Now' : `${formatRelativeTime(last.time)} ago`) : 'None yet'}
          note={last ? `${last.user} from ${last.ip}` : 'No SSH logins seen'}
        />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-7 items-start">
        <div className="xl:col-span-2 space-y-7">
          <section className="rule shadow-hard bg-[var(--paper-bright)]" aria-label="Cases">
            <Head title="Cases">
              {(['open', 'resolved'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTab(t)}
                  className={`px-2.5 py-1 rule text-[11.5px] font-semibold cursor-pointer ${
                    tab === t ? 'bg-[var(--tangerine)] text-[var(--on-accent)]' : 'bg-[var(--paper-bright)] text-[var(--ink-3)]'
                  }`}
                >
                  {t === 'open' ? `Open ${open.length}` : `Resolved ${data.cases.length - open.length}`}
                </button>
              ))}
              {open.length > 1 && tab === 'open' && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    void (async () => {
                      const ok = await confirm({
                        title: 'Resolve all open cases?',
                        message: `Mark all ${open.length} open cases as resolved?`,
                        confirmLabel: 'Resolve all',
                      })
                      if (ok) await act(() => api.resolveAllCases())
                    })()
                  }}
                  className="btn !py-1 !px-2.5 !text-[11.5px]"
                >
                  Resolve all
                </button>
              )}
            </Head>
            {list.length === 0 ? (
              <p className="px-5 py-10 text-center text-[13px] text-[var(--ink-3)]">
                {tab === 'open' ? 'No open cases. SSH bots and trap hits are only counted, they never open one.' : 'Nothing resolved yet.'}
              </p>
            ) : (
              <div className="divide-y divide-[var(--rule-soft)]">
                {list.map((c) => (
                  <CaseRow
                    key={c.id}
                    c={c}
                    open={openId === c.id}
                    busy={busy}
                    onToggle={() => setOpenId((v) => (v === c.id ? null : c.id))}
                    onAct={(a) => void act(() => api.setCase(c.id, a))}
                  />
                ))}
              </div>
            )}
          </section>
          <AttackersCard list={data.attackers} />
        </div>

        <div className="space-y-7">
          <section className="rule shadow-hard bg-[var(--paper-bright)]" aria-label="SSH bots per day">
            <Head title="SSH bots per day" />
            <BotBars days={data.days} />
          </section>

          <section className="rule shadow-hard bg-[var(--paper-bright)]" aria-label="SSH logins">
            <Head title="SSH logins" />
            {data.logins.length === 0 ? (
              <p className="px-5 py-6 text-[12.5px] text-[var(--ink-3)]">No logins seen yet.</p>
            ) : (
              <div className="divide-y divide-[var(--rule-soft)] max-h-64 overflow-y-auto">
                {data.logins.map((l, i) => (
                  <div key={i} className="px-5 py-2 flex items-center justify-between gap-3 text-[12.5px]">
                    <span className="min-w-0 truncate">
                      <span className="font-semibold">{l.user}</span>{' '}
                      <span className="font-mono-tech text-[11.5px] text-[var(--ink-3)]">{l.ip}</span>
                      {l.fresh && <span className="ml-2 font-semibold text-[var(--danger)]">new address</span>}
                    </span>
                    <span className="font-mono-tech text-[11px] text-[var(--ink-3)] shrink-0">{formatDayTime(l.time)}</span>
                  </div>
                ))}
              </div>
            )}
          </section>

          {data.wanted_paths.length + data.wanted_names.length > 0 && (
            <section className="rule shadow-hard bg-[var(--paper-bright)]" aria-label="What bots want">
              <Head title="What bots want" />
              <div className="px-5 py-4 grid grid-cols-2 gap-x-5 text-[12.5px]">
                <Wanted title="Files" list={data.wanted_paths} />
                <Wanted title="SSH names" list={data.wanted_names} />
              </div>
            </section>
          )}

          {data.watch.length > 0 && (
            <section className="rule shadow-hard bg-[var(--paper-bright)]" aria-label="Server watch">
              <Head title="Server watch" />
              <div className="px-5 py-4 space-y-2.5 text-[12.5px]">
                {data.watch.map((w) => (
                  <Fact key={w.name} label={w.name} value={String(w.hits)} />
                ))}
                <p className="text-[12px] text-[var(--ink-3)] pt-1">You get an alert when something new shows up here.</p>
              </div>
            </section>
          )}

          <section className="rule shadow-hard bg-[var(--paper-bright)]" aria-label="Traps">
            <Head title="Traps" />
            <div className="px-5 py-4 space-y-2.5 text-[12.5px]">
              <Fact label="Fake files on" value={data.trap_hosts.join('  ') || 'no site'} />
              {data.honeyports.length > 0 && <Fact label="Fake SSH ports" value={data.honeyports.map((h) => h.port).join(', ')} />}
              <Fact label="Fake keys taken" value={data.baits ? formatCount(data.baits) : 'none yet'} />
              <Fact label="Tripwire files" value={data.canaries ? String(data.canaries) : 'none'} />
            </div>
          </section>
        </div>
      </div>
    </div>
  )
}

function Tile({ label, value, note, hot }: { label: string; value: string; note: string; hot?: boolean }) {
  return (
    <div className={`sticker px-5 py-[18px] flex flex-col gap-2 ${hot ? 'bg-[var(--tangerine)] text-[var(--on-accent)]' : 'bg-[var(--paper-bright)]'}`}>
      <span className={`text-[12px] font-semibold ${hot ? '' : 'text-[var(--ink-3)]'}`}>{label}</span>
      <span className="font-display text-[30px] leading-none">{value}</span>
      <span className={`text-[12px] truncate ${hot ? '' : 'text-[var(--ink-3)]'}`} title={note}>
        {note}
      </span>
    </div>
  )
}

function Head({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 border-b-[1.5px] border-[var(--line)] bg-[var(--paper-dim)]">
      <h3 className="font-display text-[13px]">{title}</h3>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  )
}

function Wanted({ title, list }: { title: string; list: Array<{ name: string; hits: number }> }) {
  const max = Math.max(1, ...list.map((w) => w.hits))
  return (
    <div className="min-w-0">
      <div className="font-semibold mb-2">{title}</div>
      {list.length === 0 && <p className="text-[var(--ink-3)]">Nothing yet</p>}
      <ol className="space-y-1.5">
        {list.map((w) => (
          <li key={w.name} title={`${w.name}, ${formatCount(w.hits)} times`}>
            <div className="flex justify-between gap-2 font-mono-tech text-[11px]">
              <span className="truncate">{w.name}</span>
              <span className="text-[var(--ink-3)] shrink-0">{formatCount(w.hits)}</span>
            </div>
            <div className="h-[3px] mt-0.5 bg-[var(--pod-1)]" style={{ width: `${Math.max(4, (w.hits / max) * 100)}%` }} />
          </li>
        ))}
      </ol>
    </div>
  )
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-start justify-between gap-4">
      <span className="text-[var(--ink-3)] shrink-0">{label}</span>
      <span className="font-mono-tech text-[11.5px] text-right break-words min-w-0">{value}</span>
    </div>
  )
}

function CaseRow({
  c,
  open,
  busy,
  onToggle,
  onAct,
}: {
  c: SecurityCase
  open: boolean
  busy: boolean
  onToggle: () => void
  onAct: (a: 'resolve' | 'reopen') => void
}) {
  return (
    <div>
      <div className="flex items-start gap-3 px-5 py-3.5 hover:bg-[var(--paper-dim)]">
        <button type="button" onClick={onToggle} aria-expanded={open} className="flex items-start gap-3 min-w-0 flex-1 text-left cursor-pointer">
          <span className="seed mt-1" style={{ backgroundColor: SEV_COLOR[c.severity] }} />
          <span className="min-w-0">
            <span className="block text-[14px] font-bold">{c.title || c.rule}</span>
            <span className="block text-[12.5px] text-[var(--ink-3)] mt-0.5">{c.summary}</span>
            <span className="block font-mono-tech text-[11px] text-[var(--ink-3)] mt-1">
              {[c.severity, c.ip, c.count > 1 ? `${formatCount(c.count)} times` : '', formatDayTime(c.last_seen)].filter(Boolean).join('  /  ')}
            </span>
          </span>
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => onAct(c.status === 'open' ? 'resolve' : 'reopen')}
          className="btn !py-1 !px-2.5 !text-[11.5px] shrink-0"
        >
          {c.status === 'open' ? 'Resolve' : 'Reopen'}
        </button>
      </div>
      {open && (
        <div className="px-5 pt-3 pb-4 pl-[42px] space-y-3 text-[12.5px]">
          {c.recommended_next_steps.length > 0 && (
            <div>
              <div className="font-semibold mb-1">What to do</div>
              <ol className="list-decimal pl-4 space-y-0.5 text-[var(--ink-2)]">
                {c.recommended_next_steps.map((s, i) => (
                  <li key={i}>{s}</li>
                ))}
              </ol>
            </div>
          )}
          {c.evidence.length > 0 && (
            <pre className="font-mono-tech text-[11px] whitespace-pre-wrap break-all bg-[var(--paper)] rule px-3 py-2 max-h-48 overflow-y-auto">
              {c.evidence.join('\n')}
            </pre>
          )}
        </div>
      )}
    </div>
  )
}

function BotBars({ days }: { days: Security['days'] }) {
  const recent = days.slice(-30)
  const max = Math.max(1, ...recent.map((d) => d.ssh_bots))
  if (recent.length === 0) return <p className="px-5 py-6 text-[12.5px] text-[var(--ink-3)]">Counting starts with the first log line.</p>
  return (
    <div className="px-5 py-4">
      <div className="flex items-end gap-[3px] h-20">
        {recent.map((d) => (
          <div
            key={d.day}
            title={`${d.day}: ${d.ssh_bots} bots`}
            className="flex-1 max-w-6 bg-[var(--pod-1)] hover:bg-[var(--seed-tangerine)]"
            style={{ height: `${Math.max(3, (d.ssh_bots / max) * 100)}%` }}
          />
        ))}
      </div>
      <div className="flex justify-between mt-2 font-mono-tech text-[10.5px] text-[var(--ink-3)]">
        <span>{recent[0].day.slice(5)}</span>
        <span>peak {formatCount(max)}</span>
        <span>{recent[recent.length - 1].day.slice(5)}</span>
      </div>
    </div>
  )
}
