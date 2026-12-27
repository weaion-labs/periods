import { useEffect, useMemo, useState } from 'react'
import { useLiveStream } from './hooks/useLiveStream'
import { useTheme } from './hooks/useTheme'
import { api } from './lib/api'
import { formatCount, formatLatency, formatUptime } from './lib/format'
import type { MonitorConfig, MonitorStatus } from './types/periods'
import { CategoryBoard } from './components/CategoryBoard'
import { ConstellationView } from './components/ConstellationView'
import { MatrixView } from './components/MatrixView'
import { SecurityView } from './components/SecurityView'
import { TrafficView } from './components/TrafficView'
import { IncidentsView } from './components/IncidentsView'
import { AlertsView } from './components/AlertsView'
import { MaintenanceView } from './components/MaintenanceView'
import { ConfigView } from './components/ConfigView'
import { TelemetryDrawer } from './components/TelemetryDrawer'
import { MonitorModal } from './components/MonitorModal'
import { LiveFeedBar } from './components/LiveFeedBar'
import { CommandPalette } from './components/CommandPalette'
import type { SessionInfo } from './components/AuthGate'
import { Logo } from './components/Logo'

type PageView = 'monitors' | 'traffic' | 'security' | 'topology' | 'matrix' | 'incidents' | 'alerts' | 'maintenance' | 'config'
type SortMode = 'attention' | 'group' | 'latency'

const STATUS_PRIORITY: Record<MonitorStatus, number> = {
  down: 0,
  degraded: 1,
  pending: 2,
  up: 3,
  maintenance: 4,
  paused: 5,
}

export default function App({ session }: { session?: SessionInfo }) {
  const { theme, toggle: toggleTheme } = useTheme()
  const minutesLeft = useMinutesLeft(session?.expiresAt)
  const { overview, loading, error, connected, flashingIds, feed, refresh } = useLiveStream()

  const [page, setPage] = useState<PageView>('monitors')
  const [searchQuery, setSearchQuery] = useState('')
  const [selectedGroup, setSelectedGroup] = useState<string>('ALL')
  const [statusFilter, setStatusFilter] = useState<'all' | MonitorStatus>('all')
  const [sortMode, setSortMode] = useState<SortMode>('attention')
  const [sweeping, setSweeping] = useState(false)

  const [selectedMonitorId, setSelectedMonitorId] = useState<string | null>(null)
  const [monitorModalOpen, setMonitorModalOpen] = useState(false)
  const [editingMonitor, setEditingMonitor] = useState<MonitorConfig | null>(null)
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [feedOpen, setFeedOpen] = useState(false)

  const handleSweepAll = async () => {
    setSweeping(true)
    try {
      await api.triggerAll()
    } catch {
      // ignore
    } finally {
      window.setTimeout(() => setSweeping(false), 600)
    }
  }

  const handleTriggerSingle = async (id: string) => {
    try {
      await api.triggerProbe(id)
    } catch {
      // ignore
    }
  }

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setPaletteOpen((v) => !v)
        return
      }
      if (e.key === 'Escape') {
        setPaletteOpen(false)
        setSelectedMonitorId(null)
        setMonitorModalOpen(false)
        return
      }
      const target = e.target as HTMLElement | null
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')
      ) {
        return
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return

      switch (e.key.toLowerCase()) {
        case '1':
          setPage('monitors')
          break
        case '2':
        case 't':
          setPage('traffic')
          break
        case '3':
        case 's':
          setPage('security')
          break
        case '4':
          setPage('incidents')
          break
        case '5':
          setPage('topology')
          break
        case '6':
          setPage('matrix')
          break
        case '7':
        case 'y':
          setPage('config')
          break
        case 'a':
          setPage('alerts')
          break
        case 'm':
          setPage('maintenance')
          break
        case 'n':
          setEditingMonitor(null)
          setMonitorModalOpen(true)
          break
        case 'l':
          setFeedOpen((v) => !v)
          break
        case 'r':
          void handleSweepAll()
          break
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  const filteredMonitors = useMemo(() => {
    const list = overview?.monitors || []
    const q = searchQuery.trim().toLowerCase()
    const matching = list.filter((m) => {
      if (selectedGroup !== 'ALL' && m.config.group !== selectedGroup) return false
      if (statusFilter !== 'all' && m.status !== statusFilter) return false
      if (q) {
        const hay = `${m.config.name} ${m.config.group} ${m.config.url} ${m.config.type} ${(m.config.tags || []).join(' ')}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })

    if (sortMode === 'attention') {
      return [...matching].sort((a, b) => {
        const diff = (STATUS_PRIORITY[a.status] ?? 9) - (STATUS_PRIORITY[b.status] ?? 9)
        return diff !== 0 ? diff : a.config.name.localeCompare(b.config.name)
      })
    }
    if (sortMode === 'latency') {
      return [...matching].sort((a, b) => (b.latest?.duration_ms || 0) - (a.latest?.duration_ms || 0))
    }
    return matching
  }, [overview, selectedGroup, statusFilter, searchQuery, sortMode])

  const categorySummaries = useMemo(() => {
    const list = overview?.monitors || []
    const map = new Map<string, { name: string; count: number; color: string }>()
    for (const m of list) {
      const grp = m.config.group || 'Core'
      const cur = map.get(grp) || { name: grp, count: 0, color: 'var(--seed-acid)' }
      cur.count++
      if (m.status === 'down') cur.color = 'var(--seed-tangerine)'
      else if (m.status === 'degraded' && cur.color !== 'var(--seed-tangerine)') {
        cur.color = 'var(--seed-sun)'
      }
      map.set(grp, cur)
    }
    return Array.from(map.values())
  }, [overview])

  const selectedMonitor = useMemo(
    () => overview?.monitors.find((m) => m.config.id === selectedMonitorId),
    [overview, selectedMonitorId]
  )

  const handlePaletteAction = (action: string) => {
    switch (action) {
      case 'add-monitor':
        setEditingMonitor(null)
        setMonitorModalOpen(true)
        break
      case 'probe-all':
        void handleSweepAll()
        break
      case 'view-grid':
        setPage('monitors')
        break
      case 'view-traffic':
        setPage('traffic')
        break
      case 'view-security':
        setPage('security')
        break
      case 'view-constellation':
        setPage('topology')
        break
      case 'view-matrix':
        setPage('matrix')
        break
      case 'view-incidents':
        setPage('incidents')
        break
      case 'toggle-feed':
        setFeedOpen((v) => !v)
        break
      case 'open-alerts':
        setPage('alerts')
        break
      case 'open-maintenance':
        setPage('maintenance')
        break
      case 'export-yaml':
        setPage('config')
        break
    }
  }

  const enabledAlertCount = (overview?.providers || []).filter((p) => p.enabled).length
  const activeMaintCount = (overview?.maintenance || []).filter((m) => m.active).length

  const navItems: Array<{ id: PageView; label: string; count?: number; alert?: boolean }> = [
    { id: 'monitors', label: 'Monitors', count: overview?.summary.total_monitors },
    { id: 'traffic', label: 'Traffic' },
    {
      id: 'security',
      label: 'Security',
      count: overview?.security.open_cases,
      alert: Boolean(overview && overview.security.urgent > 0),
    },
    {
      id: 'incidents',
      label: 'Incidents',
      count: overview?.summary.open_incidents,
      alert: Boolean(overview && overview.summary.open_incidents > 0),
    },
    { id: 'topology', label: 'Topology' },
    { id: 'matrix', label: 'Matrix' },
    { id: 'alerts', label: 'Alerts', count: enabledAlertCount > 0 ? enabledAlertCount : undefined },
    { id: 'maintenance', label: 'Maintenance', count: activeMaintCount > 0 ? activeMaintCount : undefined },
    { id: 'config', label: 'Config' },
  ]

  const cycleSort = () => {
    setSortMode((prev) =>
      prev === 'attention' ? 'group' : prev === 'group' ? 'latency' : 'attention'
    )
  }

  const showStrip = page === 'monitors' || page === 'topology' || page === 'matrix'

  return (
    <div className="min-h-screen ledger-canvas text-[var(--ink)] flex flex-col">
      {/* ---------- TOP BAR ---------- */}
      <header className="sticky top-0 z-30 border-b-[1.5px] border-[var(--line)] bg-[var(--paper-bright)] text-[var(--ink)]">
        <div className="px-5 sm:px-10 h-[56px] flex items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0 shrink-0">
            <button
              type="button"
              onClick={() => {
                setPage('monitors')
                setSelectedGroup('ALL')
              }}
              className="flex items-center gap-2 cursor-pointer text-left"
            >
              <Logo size={26} className="shrink-0" />
              <span className="font-display text-[19px]">{overview?.summary.title || 'Periods'}</span>
            </button>

            <span className="hidden sm:inline-flex items-center gap-2 text-[12px] text-[var(--ink-3)] border-l border-[var(--rule-soft)] pl-4">
              <span className={`seed h-2.5 w-2.5 ${connected ? 'seed-up' : 'seed-degraded'}`} />
              {connected ? 'Live' : 'Syncing'}
              {overview?.summary.demo_mode ? ' / Demo' : ''}
            </span>
          </div>

          <nav className="hidden xl:flex items-stretch h-[56px]" aria-label="Primary">
            {navItems.map((item) => {
              const active = page === item.id
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setPage(item.id)}
                  className={`px-2.5 text-[13.5px] font-semibold flex items-center gap-1.5 border-b-[3px] border-t-[3px] border-t-transparent cursor-pointer transition-colors ${
                    active
                      ? 'border-b-[var(--seed-tangerine)] text-[var(--ink)]'
                      : 'border-b-transparent text-[var(--ink-3)] hover:text-[var(--ink)]'
                  }`}
                >
                  <span>{item.label}</span>
                  {item.count !== undefined && item.count > 0 && (
                    <span
                      className={`font-mono-tech text-[10px] px-1 ${
                        item.alert ? 'bg-[var(--tangerine)] text-[var(--on-accent)]' : 'text-[var(--ink-3)]'
                      }`}
                    >
                      {item.count}
                    </span>
                  )}
                </button>
              )
            })}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              className="btn btn-ghost"
              title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            >
              {theme === 'dark' ? (
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
                  <circle cx="12" cy="12" r="4.2" />
                  <path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M18.7 5.3l-1.6 1.6M6.9 17.1l-1.6 1.6" />
                </svg>
              ) : (
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
                  <path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z" />
                </svg>
              )}
            </button>
            {session?.passwordRequired && (
              <button
                type="button"
                onClick={session.logout}
                className="hidden md:inline-flex btn btn-ghost"
                title="Sign out now"
              >
                <span>Lock</span>
                {minutesLeft !== null && (
                  <span className="font-mono-tech text-[10px] text-[var(--ink-3)]">{minutesLeft}m</span>
                )}
              </button>
            )}
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              className="hidden md:inline-flex btn btn-ghost font-mono-tech"
              title="Command palette"
            >
              ⌘K
            </button>
            <button
              type="button"
              onClick={() => setFeedOpen((v) => !v)}
              className={`hidden sm:inline-flex btn ${feedOpen ? 'btn-acid' : 'btn-ghost'}`}
            >
              Log
            </button>
            <button
              type="button"
              onClick={() => {
                setEditingMonitor(null)
                setMonitorModalOpen(true)
              }}
              className="btn btn-ink"
            >
              + Monitor
            </button>
          </div>
        </div>

        <div className="flex xl:hidden items-center gap-1 px-3 py-1.5 border-t border-[var(--rule-soft)] overflow-x-auto">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setPage(item.id)}
              className={`px-2.5 py-1 text-[12.5px] font-semibold shrink-0 cursor-pointer border-b-2 ${
                page === item.id ? 'border-[var(--tangerine)]' : 'border-transparent text-[var(--ink-3)]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </header>

      {/* ---------- STICKER STATUS BAND ---------- */}
      {overview && showStrip && (
        <section aria-label="Fleet status" className="px-5 sm:px-10 pt-7">
          <div className="grid grid-cols-2 lg:grid-cols-12 gap-5">
            {/* Panel 1: Fleet headline */}
            <div className={`col-span-2 lg:col-span-4 sticker sticker-interactive ${overview.summary.down_count > 0 ? 'bg-[var(--tangerine)] text-[var(--on-accent)]' : overview.summary.degraded_count > 0 ? 'bg-[var(--sun)]' : 'bg-[var(--mint)]'} px-5 py-[18px] flex flex-col justify-between gap-2`} onClick={() => setStatusFilter('all')}>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12px] font-semibold opacity-80">Status</span>
              </div>

              <div className="flex items-end justify-between gap-3">
                <span className="font-display text-[30px] leading-none">
                  {overview.summary.down_count > 0
                    ? `${overview.summary.down_count} Down`
                    : overview.summary.degraded_count > 0
                      ? `${overview.summary.degraded_count} Slow`
                      : 'All up'}
                </span>
                <span className="font-mono-tech text-[11px] font-semibold text-[var(--ink)] bg-[var(--paper-bright)] px-1.5 py-0.5 rule shadow-hard-sm">
                  {`${formatUptime(overview.summary.fleet_uptime_24h)} over 24h`}
                </span>
              </div>

              <div className="flex items-center gap-1.5 text-[var(--ink)] font-mono-tech text-[10.5px] uppercase font-semibold">
                {(['up', 'degraded', 'down'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation()
                      setStatusFilter((s) => (s === st ? 'all' : st))
                    }}
                    className={`px-2 py-0.5 rule bg-[var(--paper-bright)] hover:bg-[var(--ink)] hover:text-[var(--paper-bright)] cursor-pointer ${
                      statusFilter === st ? 'outline-[2px] outline-offset-1 outline-[var(--ink)]' : ''
                    }`}
                  >
                    {st} {overview.summary[st === 'up' ? 'up_count' : st === 'degraded' ? 'degraded_count' : 'down_count']}
                  </button>
                ))}
              </div>
            </div>

            {/* Panel 2: RTT */}
            <div className="lg:col-span-2 sticker bg-[var(--paper-bright)] px-5 py-[18px] flex flex-col justify-between gap-2">
              <span className="text-[12px] font-semibold text-[var(--ink-3)] self-start">
                Response time
              </span>
              <div className="font-display text-[30px] leading-none">
                {formatLatency(overview.summary.avg_latency_ms)}
              </div>
              <span className="text-[12px] text-[var(--ink-3)]">
                Average
              </span>
            </div>

            {/* Panel 3: Security at a glance */}
            <button
              type="button"
              onClick={() => setPage('security')}
              className={`lg:col-span-3 sticker sticker-interactive text-left px-5 py-[18px] flex flex-col justify-between gap-2 ${
                overview.security.urgent > 0 ? 'bg-[var(--tangerine)] text-[var(--on-accent)]' : 'bg-[var(--paper-bright)]'
              }`}
            >
              <span className={`text-[12px] font-semibold ${overview.security.urgent > 0 ? '' : 'text-[var(--ink-3)]'}`}>Security</span>
              <span className="font-display text-[30px] leading-none">
                {overview.security.open_cases === 0 ? 'Quiet' : `${overview.security.open_cases} open`}
              </span>
              <span className={`text-[12px] ${overview.security.urgent > 0 ? '' : 'text-[var(--ink-3)]'}`}>
                {overview.security.sentinel_ok
                  ? `${formatCount(overview.security.ssh_bots_today)} SSH bots today`
                  : 'Log watcher is not running'}
              </span>
            </button>

            {/* Panel 4: Incidents + Sweep */}
            <div className="col-span-2 lg:col-span-3 sticker bg-[var(--paper-bright)] px-5 py-[18px] flex flex-col justify-between gap-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12px] font-semibold text-[var(--ink-3)]">
                  Open incidents
                </span>
                <span
                  className={`font-display text-[15px] ${
                    overview.summary.open_incidents > 0 ? 'text-[var(--danger)]' : ''
                  }`}
                >
                  {overview.summary.open_incidents}
                </span>
              </div>

              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search monitors"
                className="input !py-2 text-[12.5px]"
              />

              <div className="flex items-center gap-2">
                {page === 'monitors' && (
                  <button type="button" onClick={cycleSort} className="btn !px-2.5 !py-1.5" title="Cycle sort">
                    {sortMode === 'attention' ? 'Problems first' : sortMode === 'latency' ? 'Slowest first' : 'By category'}
                  </button>
                )}
                <button type="button" disabled={sweeping} onClick={handleSweepAll} className="btn btn-ink !px-2.5 !py-1.5 flex-1">
                  {sweeping ? 'Checking...' : 'Check all'}
                </button>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* ---------- CATEGORY TABS ---------- */}
      {overview && (showStrip || (page === 'traffic' && overview.traffic_connected)) && (
        <div className="px-5 sm:px-10 pt-6 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => {
                setSelectedGroup('ALL')
                setStatusFilter('all')
              }}
              className={`chip sticker-interactive !shadow-none ${
                selectedGroup === 'ALL' && statusFilter === 'all'
                  ? '!bg-[var(--tangerine)] text-[var(--on-accent)]'
                  : ''
              }`}
            >
              All ({overview.monitors.length})
            </button>

            {categorySummaries.map((cat, idx) => {
              const active = selectedGroup === cat.name
              return (
                <button
                  key={cat.name}
                  type="button"
                  onClick={() => setSelectedGroup((prev) => (prev === cat.name ? 'ALL' : cat.name))}
                  className={`chip sticker-interactive !shadow-none ${
                    active ? '!bg-[var(--tangerine)] text-[var(--on-accent)]' : ''
                  }`}
                >
                  <span className="seed h-2.5 w-2.5" style={{ backgroundColor: cat.color }} />
                  <span>{String(idx + 1).padStart(2, '0')} {cat.name}</span>
                  <span className="opacity-60">{cat.count}</span>
                </button>
              )
            })}
          </div>

          {statusFilter !== 'all' && (
            <button
              type="button"
              onClick={() => setStatusFilter('all')}
              className="chip sticker-interactive !shadow-none !bg-[var(--tangerine)]"
            >
              Clear {statusFilter}
            </button>
          )}
        </div>
      )}

      {/* ---------- MAIN ---------- */}
      <main className="flex-1 px-5 sm:px-10 pt-6 pb-8">
        {error && (
          <div className="mb-4 rule shadow-hard bg-[var(--coral)] px-4 py-3 text-[12px] font-semibold flex items-center justify-between gap-3">
            <span>Link fault: {error}</span>
            <button type="button" onClick={() => void refresh()} className="btn !border-[var(--line)]">
              Retry
            </button>
          </div>
        )}

        {loading && !overview ? (
          <div className="py-24 text-center">
            <div className="h-8 w-8 rule bg-[var(--acid)] mx-auto animate-row-pulse" />
            <p className="font-display mt-3 text-[13px]">Loading the board...</p>
          </div>
        ) : overview ? (
          page === 'config' ? (
            <ConfigView
              monitors={overview?.monitors || []}
              onApplied={() => void refresh()}
              onEditMonitor={(mon) => {
                setEditingMonitor(mon)
                setMonitorModalOpen(true)
              }}
              onAddMonitor={() => {
                setEditingMonitor(null)
                setMonitorModalOpen(true)
              }}
            />
          ) : page === 'alerts' ? (
            <AlertsView providers={overview.providers} onChanged={() => void refresh()} />
          ) : page === 'maintenance' ? (
            <MaintenanceView
              windows={overview.maintenance}
              groups={overview.groups}
              onChanged={() => void refresh()}
            />
          ) : page === 'incidents' ? (
            <IncidentsView
              incidents={overview.incidents}
              onSelectMonitor={(id) => setSelectedMonitorId(id)}
              onChanged={() => void refresh()}
            />
          ) : page === 'security' ? (
            <SecurityView onChanged={() => void refresh()} />
          ) : page === 'traffic' ? (
            <TrafficView selectedGroup={selectedGroup} onSelectMonitor={(id) => setSelectedMonitorId(id)} />
          ) : page === 'topology' ? (
            <ConstellationView
              summary={overview.summary}
              monitors={filteredMonitors}
              flashingIds={flashingIds}
              onSelect={(id) => setSelectedMonitorId(id)}
            />
          ) : page === 'matrix' ? (
            <MatrixView
              monitors={filteredMonitors}
              flashingIds={flashingIds}
              onSelect={(id) => setSelectedMonitorId(id)}
              onTrigger={handleTriggerSingle}
            />
          ) : filteredMonitors.length === 0 ? (
            <div className="rule shadow-hard bg-[var(--paper-bright)] p-12 text-center">
              <p className="font-display text-xl">No monitors match</p>
              <p className="text-[12px] text-[var(--ink-3)] mt-1">
                Clear the filters or add a monitor.
              </p>
              <div className="flex items-center justify-center gap-2 mt-4">
                {(searchQuery || selectedGroup !== 'ALL' || statusFilter !== 'all') && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('')
                      setSelectedGroup('ALL')
                      setStatusFilter('all')
                    }}
                    className="btn"
                  >
                    Reset filters
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setEditingMonitor(null)
                    setMonitorModalOpen(true)
                  }}
                  className="btn btn-block"
                >
                  + Monitor
                </button>
              </div>
            </div>
          ) : (
            <CategoryBoard
              monitors={filteredMonitors}
              flashingIds={flashingIds}
              sortMode={sortMode}
              onSelectMonitor={(id) => setSelectedMonitorId(id)}
              onTriggerMonitor={handleTriggerSingle}
              onFocusGroup={(grp) => setSelectedGroup((prev) => (prev === grp ? 'ALL' : grp))}
            />
          )
        ) : null}
      </main>

      {/* ---------- FOOTER ---------- */}
      <footer className="border-t-[1.5px] border-[var(--line)] bg-[var(--paper-dim)] px-5 sm:px-10 py-3 flex flex-wrap items-center justify-between gap-3 font-mono-tech text-[10px] uppercase tracking-[0.1em] text-[var(--ink-3)]">
        <span>Periods / uptime, traffic, security</span>
        <div className="flex items-center gap-3">
          <a href="/metrics" target="_blank" rel="noreferrer" className="hover:underline">
            /metrics
          </a>
          <a href="/api/v1/status" target="_blank" rel="noreferrer" className="hover:underline">
            status.json
          </a>
          <a href="/api/v1/feed.rss" target="_blank" rel="noreferrer" className="hover:underline">
            rss
          </a>
        </div>
      </footer>

      <TelemetryDrawer
        monitorId={selectedMonitorId}
        initialMonitor={selectedMonitor}
        onClose={() => setSelectedMonitorId(null)}
        onEdit={(mon) => {
          setSelectedMonitorId(null)
          setEditingMonitor(mon)
          setMonitorModalOpen(true)
        }}
        onDeleted={() => void refresh()}
        onRefresh={() => void refresh()}
      />

      <MonitorModal
        open={monitorModalOpen}
        editing={editingMonitor}
        existingGroups={overview?.groups || []}
        onClose={() => setMonitorModalOpen(false)}
        onSaved={() => void refresh()}
      />

      <LiveFeedBar
        open={feedOpen}
        connected={connected}
        entries={feed}
        onClose={() => setFeedOpen(false)}
        onSelectMonitor={(id) => setSelectedMonitorId(id)}
      />

      <CommandPalette
        open={paletteOpen}
        monitors={overview?.monitors || []}
        onClose={() => setPaletteOpen(false)}
        onSelectMonitor={(id) => setSelectedMonitorId(id)}
        onAction={handlePaletteAction}
      />
    </div>
  )
}

/** Minutes until the login session expires, refreshed every 15 seconds. */
function useMinutesLeft(expiresAt?: string): number | null {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!expiresAt) return
    const id = window.setInterval(() => setNow(Date.now()), 15_000)
    return () => window.clearInterval(id)
  }, [expiresAt])
  if (!expiresAt) return null
  return Math.max(0, Math.ceil((new Date(expiresAt).getTime() - now) / 60_000))
}
