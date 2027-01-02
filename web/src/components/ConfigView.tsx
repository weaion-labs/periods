import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { api } from '../lib/api'
import { formatClock } from '../lib/format'
import type { ConfigState, LintDiagnostic, LiveValidationReport, MonitorConfig, MonitorView } from '../types/periods'
import { useConfirm } from './ConfirmDialog'

interface ConfigViewProps {
  monitors: MonitorView[]
  onApplied: () => void
  onEditMonitor: (mon: MonitorConfig) => void
  onAddMonitor: () => void
}

const LINE_HEIGHT = 20 // px, keep in sync with leading-[20px]
const EDITOR_PAD = 12 // px, keep in sync with py-3

type Banner = { kind: 'ok' | 'err'; text: string } | null

export function ConfigView({ monitors, onApplied, onEditMonitor, onAddMonitor }: ConfigViewProps) {
  const [state, setState] = useState<ConfigState | null>(null)
  const [draft, setDraft] = useState('')
  const [loadError, setLoadError] = useState<string | null>(null)
  const [validating, setValidating] = useState(false)
  const [report, setReport] = useState<{ draft: string; report: LiveValidationReport } | null>(null)
  const [saving, setSaving] = useState(false)
  const [banner, setBanner] = useState<Banner>(null)
  const [scrollTop, setScrollTop] = useState(0)
  const textareaRef = useRef<HTMLTextAreaElement | null>(null)

  const loadState = useCallback(async () => {
    try {
      const data = await api.getConfigState()
      setState(data)
      setDraft(data.yaml)
      setReport(null)
      setLoadError(null)
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Failed loading configuration')
    }
  }, [])

  useEffect(() => {
    void loadState()
  }, [loadState])

  const isDirty = state !== null && draft !== state.yaml

  // Monitors changed elsewhere (modal, drawer): refresh the YAML unless the user is mid-edit.
  const monitorsKey = useMemo(() => JSON.stringify(monitors.map((m) => m.config)), [monitors])
  const lastMonitorsKey = useRef(monitorsKey)
  useEffect(() => {
    if (monitorsKey === lastMonitorsKey.current) return
    lastMonitorsKey.current = monitorsKey
    if (!isDirty) void loadState()
  }, [monitorsKey, isDirty, loadState])

  // Lint as you type (debounced). The server is the single source of truth.
  useEffect(() => {
    if (!state || !isDirty || !state.editable) {
      if (!isDirty) setReport(null)
      return
    }
    const snapshot = draft
    const timer = window.setTimeout(async () => {
      setValidating(true)
      try {
        const r = await api.validateYAML(snapshot)
        setReport({ draft: snapshot, report: r })
      } catch (err) {
        setReport({
          draft: snapshot,
          report: {
            valid: false,
            errors: [err instanceof Error ? err.message : 'Validation failed'],
            diagnostics: [{ severity: 'error', message: err instanceof Error ? err.message : 'Validation failed' }],
            monitor_count: 0,
            provider_count: 0,
            diff: {
              added_monitors: [],
              modified_monitors: [],
              removed_monitors: [],
              unchanged_monitors: 0,
              providers_changed: false,
              maintenance_changed: false,
              settings_changed: false,
            },
          },
        })
      } finally {
        setValidating(false)
      }
    }, 350)
    return () => window.clearTimeout(timer)
  }, [draft, isDirty, state])

  const currentReport = report && report.draft === draft ? report.report : null
  const diagnostics: LintDiagnostic[] = currentReport?.diagnostics ?? []
  const errorCount = diagnostics.filter((d) => d.severity === 'error').length
  const warningCount = diagnostics.length - errorCount
  // Only allow applying text that has been linted clean in its exact current form.
  const canApply = Boolean(state?.editable && isDirty && !saving && !validating && currentReport?.valid)

  const lineMarks = useMemo(() => {
    const m = new Map<number, 'error' | 'warning'>()
    for (const d of diagnostics) {
      if (!d.line) continue
      if (d.severity === 'error' || !m.has(d.line)) m.set(d.line, d.severity)
    }
    return m
  }, [diagnostics])

  const handleApply = useCallback(async () => {
    if (!state || !canApply) return
    setBanner(null)
    setSaving(true)
    try {
      const res = await api.applyYAML(draft, state.revision)
      setState((prev) => (prev ? { ...prev, yaml: res.yaml, revision: res.revision, revisions: res.revisions } : prev))
      setDraft(res.yaml)
      setReport(null)
      setBanner({ kind: 'ok', text: state.persisted ? 'Applied and saved to monitors.yaml.' : 'Applied (demo mode: not written to disk).' })
      onApplied()
    } catch (err) {
      setBanner({ kind: 'err', text: err instanceof Error ? err.message : 'Apply failed' })
    } finally {
      setSaving(false)
    }
  }, [canApply, draft, onApplied, state])

  const jumpToLine = (line: number) => {
    const el = textareaRef.current
    if (!el) return
    const lines = draft.split('\n')
    let offset = 0
    for (let i = 0; i < line - 1 && i < lines.length; i++) offset += lines[i].length + 1
    el.focus()
    el.setSelectionRange(offset, offset + (lines[line - 1]?.length ?? 0))
    el.scrollTop = Math.max(0, (line - 4) * LINE_HEIGHT)
  }

  if (loadError && !state) {
    return (
      <div className="rule shadow-hard bg-[var(--paper-bright)] p-8 text-[13px]">
        <p className="font-display text-[15px] mb-2">Couldn't load the config</p>
        <p className="text-[var(--ink-3)] mb-4">{loadError}</p>
        <button type="button" className="btn btn-ink" onClick={() => void loadState()}>
          Retry
        </button>
      </div>
    )
  }
  if (!state) {
    return <div className="rule shadow-hard bg-[var(--paper-bright)] p-10 text-center text-[13px]">Loading config...</div>
  }

  const lineCount = Math.max(1, draft.split('\n').length)

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-7 lg:h-[calc(100vh-150px)]">
      {/* ---------- Left: settings ---------- */}
      <div className="lg:col-span-4 flex flex-col gap-5 min-h-0 lg:overflow-y-auto lg:pr-1">
        <GeneralSettings state={state} onSaved={(next) => {
          setState(next)
          setDraft(next.yaml)
          setReport(null)
          onApplied()
        }} dirtyEditor={isDirty} />

        <Card title="Access and storage">
          <Row label="Login">
            {state.security.password_enabled ? (
              <span className="chip !bg-[var(--acid)] !py-0.5">On, {formatDuration(state.security.session_timeout_seconds)} sessions</span>
            ) : (
              <span className="chip !py-0.5">Off</span>
            )}
          </Row>
          <Row label="Storage">
            <span className="font-mono-tech text-[12px]">
              {state.storage.type}, {state.storage.retention_days}d, {state.persisted ? 'saved to monitors.yaml' : 'demo, not saved'}
            </span>
          </Row>
          <p className="text-[11.5px] text-[var(--ink-3)] leading-snug">
            {state.security.password_enabled ? 'Password' : 'To require a login, a password'} comes from <code className="font-mono-tech">PERIODS_WEB_PASSWORD</code>, never from this file.
          </p>
        </Card>

        <Card
          title={`Monitors (${monitors.length})`}
          action={
            <button type="button" className="btn !py-1 !px-2.5 !text-[12px]" onClick={onAddMonitor}>
              + Add
            </button>
          }
          grow
        >
          <MonitorList monitors={monitors} onEdit={onEditMonitor} onDeleted={() => onApplied()} />
        </Card>

        {state.revisions.length > 0 && (
          <Card title={`History (${state.revisions.length})`}>
            <RevisionList
              state={state}
              onRestored={async () => {
                await loadState()
                onApplied()
              }}
            />
          </Card>
        )}
      </div>

      {/* ---------- Right: YAML editor with lint ---------- */}
      <div className="lg:col-span-8 rule shadow-hard bg-[var(--paper-bright)] flex flex-col min-h-[520px] lg:min-h-0">
        <div className="px-5 py-3 border-b-[1.5px] border-[var(--line)] bg-[var(--paper-dim)] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-3 min-w-0">
            <span className="font-display text-[13px]">monitors.yaml</span>
            <LintBadge validating={validating} dirty={isDirty} errors={errorCount} warnings={warningCount} hasReport={!!currentReport} />
          </div>
          <div className="flex items-center gap-1.5">
            {isDirty && (
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => {
                  setDraft(state.yaml)
                  setReport(null)
                  setBanner(null)
                }}
              >
                Discard
              </button>
            )}
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => {
                const blob = new Blob([draft], { type: 'application/yaml' })
                const a = document.createElement('a')
                a.href = URL.createObjectURL(blob)
                a.download = 'monitors.yaml'
                a.click()
                URL.revokeObjectURL(a.href)
              }}
            >
              Download
            </button>
            <button
              type="button"
              disabled={!canApply}
              onClick={() => void handleApply()}
              className="btn btn-ink"
              title={!isDirty ? 'No changes' : !currentReport?.valid ? 'Fix all errors first' : 'Apply and save'}
            >
              {saving ? 'Saving...' : 'Save'}
            </button>
          </div>
        </div>

        {banner && (
          <div
            role="status"
            className={`px-5 py-2 text-[12.5px] border-b-[1.5px] border-[var(--line)] ${
              banner.kind === 'ok' ? 'bg-[var(--acid)]' : 'bg-[var(--coral)]'
            }`}
          >
            {banner.text}
          </div>
        )}

        <div className="relative flex flex-1 min-h-0 bg-[var(--paper)] font-mono-tech text-[12.5px] leading-[20px] overflow-hidden">
          {/* Gutter */}
          <div aria-hidden="true" className="w-12 shrink-0 border-r-[1.5px] border-[var(--line)] bg-[var(--paper-dim)] overflow-hidden">
            <div style={{ transform: `translateY(${-scrollTop}px)`, paddingTop: EDITOR_PAD }}>
              {Array.from({ length: lineCount }, (_, i) => {
                const mark = lineMarks.get(i + 1)
                return (
                  <div
                    key={i}
                    className={`pr-2 text-right select-none ${
                      mark === 'error'
                        ? 'bg-[var(--tangerine)] text-[var(--on-accent)] font-semibold'
                        : mark === 'warning'
                          ? 'bg-[var(--sun)] text-[var(--ink)]'
                          : 'text-[var(--ink-3)]'
                    }`}
                  >
                    {i + 1}
                  </div>
                )
              })}
            </div>
          </div>

          {/* Editor with line highlight overlay */}
          <div className="relative flex-1 min-w-0">
            <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
              <div style={{ transform: `translateY(${-scrollTop}px)` }}>
                {Array.from(lineMarks.entries()).map(([line, sev]) => (
                  <div
                    key={line}
                    className={`absolute left-0 right-0 ${sev === 'error' ? 'bg-[rgba(238,106,60,0.14)]' : 'bg-[rgba(244,210,122,0.28)]'}`}
                    style={{ top: EDITOR_PAD + (line - 1) * LINE_HEIGHT, height: LINE_HEIGHT }}
                  />
                ))}
              </div>
            </div>
            <textarea
              ref={textareaRef}
              spellCheck={false}
              autoCapitalize="off"
              autoComplete="off"
              autoCorrect="off"
              readOnly={!state.editable}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
              onKeyDown={(e) => {
                if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
                  e.preventDefault()
                  if (canApply) void handleApply()
                  return
                }
                if (e.key === 'Tab') {
                  e.preventDefault()
                  const el = e.currentTarget
                  const start = el.selectionStart
                  const end = el.selectionEnd
                  setDraft(draft.substring(0, start) + '  ' + draft.substring(end))
                  window.requestAnimationFrame(() => {
                    el.selectionStart = el.selectionEnd = start + 2
                  })
                }
              }}
              aria-label="monitors.yaml editor"
              className="relative block w-full h-full px-4 py-3 bg-transparent text-[var(--ink)] outline-none resize-none overflow-auto whitespace-pre"
            />
          </div>
        </div>

        {/* Problems panel */}
        <div className="border-t-[1.5px] border-[var(--line)] bg-[var(--paper-bright)] max-h-[132px] overflow-y-auto">
          {diagnostics.length === 0 ? (
            <div className="px-5 py-2.5 text-[12px] text-[var(--ink-3)] flex items-center justify-between">
              <span>
                {!state.editable
                  ? 'Read only: live editing is disabled.'
                  : isDirty
                    ? validating || !currentReport
                      ? 'Checking...'
                      : 'No problems. Ready to save.'
                    : 'Edit the YAML; it is checked as you type and only saved when it is valid.'}
              </span>
              <span className="font-mono-tech text-[10.5px]">Ctrl/Cmd+S saves</span>
            </div>
          ) : (
            <ul className="divide-y divide-[var(--rule-soft)]">
              {diagnostics.map((d, i) => (
                <li key={i}>
                  <button
                    type="button"
                    disabled={!d.line}
                    onClick={() => d.line && jumpToLine(d.line)}
                    className="w-full text-left px-5 py-1.5 flex items-start gap-3 text-[12.5px] hover:bg-[var(--paper-dim)] cursor-pointer disabled:cursor-default"
                  >
                    <span
                      className={`font-mono-tech text-[10.5px] px-1.5 mt-[2px] shrink-0 ${
                        d.severity === 'error' ? 'bg-[var(--tangerine)] text-[var(--on-accent)]' : 'bg-[var(--sun)]'
                      }`}
                    >
                      {d.severity === 'error' ? 'ERR' : 'WARN'}
                    </span>
                    <span className="font-mono-tech text-[11px] text-[var(--ink-3)] w-12 shrink-0 mt-[1px]">
                      {d.line ? `Ln ${d.line}` : ''}
                    </span>
                    <span className="min-w-0">{d.message}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  )
}

/* ---------------------------------------------------------------- */

function Card({
  title,
  action,
  grow,
  children,
}: {
  title: string
  action?: React.ReactNode
  grow?: boolean
  children: React.ReactNode
}) {
  return (
    <section className={`rule shadow-hard bg-[var(--paper-bright)] flex flex-col ${grow ? 'flex-1 min-h-[180px]' : 'shrink-0'}`}>
      <div className="flex items-center justify-between gap-2 px-5 py-2.5 border-b-[1.5px] border-[var(--line)] bg-[var(--paper-dim)]">
        <h3 className="font-display text-[13px]">{title}</h3>
        {action}
      </div>
      <div className={`px-5 py-3.5 space-y-2 ${grow ? 'flex-1 min-h-0 overflow-y-auto' : ''}`}>{children}</div>
    </section>
  )
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 text-[12.5px]">
      <span className="text-[var(--ink-3)]">{label}</span>
      {children}
    </div>
  )
}

function LintBadge({
  validating,
  dirty,
  errors,
  warnings,
  hasReport,
}: {
  validating: boolean
  dirty: boolean
  errors: number
  warnings: number
  hasReport: boolean
}) {
  if (!dirty) return <span className="font-mono-tech text-[10.5px] text-[var(--ink-3)]">saved</span>
  if (validating || !hasReport) return <span className="font-mono-tech text-[10.5px] animate-blink">checking</span>
  if (errors > 0)
    return (
      <span className="font-mono-tech text-[10.5px] bg-[var(--tangerine)] text-[var(--on-accent)] px-1.5">
        {errors} error{errors === 1 ? '' : 's'}
      </span>
    )
  return (
    <span className="font-mono-tech text-[10.5px] bg-[var(--acid)] px-1.5">
      valid{warnings ? `, ${warnings} warning${warnings === 1 ? '' : 's'}` : ''}
    </span>
  )
}

function GeneralSettings({
  state,
  onSaved,
  dirtyEditor,
}: {
  state: ConfigState
  onSaved: (next: ConfigState) => void
  dirtyEditor: boolean
}) {
  const [title, setTitle] = useState(state.settings.title)
  const [subtitle, setSubtitle] = useState(state.settings.subtitle)
  const [publicStatus, setPublicStatus] = useState(state.settings.public_status)
  const [metrics, setMetrics] = useState(state.settings.metrics)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<Banner>(null)
  const confirm = useConfirm()

  useEffect(() => {
    setTitle(state.settings.title)
    setSubtitle(state.settings.subtitle)
    setPublicStatus(state.settings.public_status)
    setMetrics(state.settings.metrics)
  }, [state.settings])

  const changed =
    title !== state.settings.title ||
    subtitle !== state.settings.subtitle ||
    publicStatus !== state.settings.public_status ||
    metrics !== state.settings.metrics
  const titleError = title.trim() === '' ? 'Title is required' : title.length > 80 ? 'Max 80 characters' : null

  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!changed || titleError || busy) return
    if (dirtyEditor && !(await confirm({ title: 'Discard unsaved YAML edits?', message: 'Saving settings will discard your unsaved YAML changes. Continue?', confirmLabel: 'Save settings' }))) return
    setBusy(true)
    setMsg(null)
    try {
      const res = await api.updateSettings({ revision: state.revision, title, subtitle, public_status: publicStatus, metrics })
      onSaved({
        ...state,
        yaml: res.yaml,
        revision: res.revision,
        revisions: res.revisions,
        settings: { title: title.trim(), subtitle: subtitle.trim(), public_status: publicStatus, metrics },
      })
      setMsg({ kind: 'ok', text: 'Saved' })
    } catch (err) {
      setMsg({ kind: 'err', text: err instanceof Error ? err.message : 'Save failed' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="rule shadow-hard bg-[var(--paper-bright)] shrink-0">
      <div className="flex items-center justify-between gap-2 px-5 py-2.5 border-b-[1.5px] border-[var(--line)] bg-[var(--paper-dim)]">
        <h3 className="font-display text-[13px]">General</h3>
        {msg && (
          <span className={`font-mono-tech text-[10.5px] px-1.5 ${msg.kind === 'ok' ? 'bg-[var(--acid)]' : 'bg-[var(--coral)]'}`}>
            {msg.text}
          </span>
        )}
      </div>
      <form onSubmit={save} className="px-5 py-4 space-y-3">
        <label className="block space-y-1">
          <span className="text-[12px] font-semibold">Title</span>
          <input className="input !py-1.5" value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} />
          {titleError && <span className="text-[11.5px] text-[var(--danger)]">{titleError}</span>}
        </label>
        <label className="block space-y-1">
          <span className="text-[12px] font-semibold">Subtitle</span>
          <input className="input !py-1.5" value={subtitle} maxLength={160} onChange={(e) => setSubtitle(e.target.value)} />
        </label>
        <Toggle label="Public status page" hint="/api/v1/status without login" checked={publicStatus} onChange={setPublicStatus} />
        <Toggle label="Prometheus metrics" hint="/metrics endpoint" checked={metrics} onChange={setMetrics} />
        <div className="flex justify-end pt-1">
          <button type="submit" className="btn btn-ink" disabled={!changed || !!titleError || busy}>
            {busy ? 'Saving...' : 'Save settings'}
          </button>
        </div>
      </form>
    </section>
  )
}

function Toggle({
  label,
  hint,
  checked,
  onChange,
}: {
  label: string
  hint: string
  checked: boolean
  onChange: (v: boolean) => void
}) {
  return (
    <label className="flex items-center justify-between gap-3 cursor-pointer">
      <span className="min-w-0">
        <span className="block text-[12.5px] font-semibold">{label}</span>
        <span className="block font-mono-tech text-[10.5px] text-[var(--ink-3)]">{hint}</span>
      </span>
      <input
        type="checkbox"
        role="switch"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="h-4 w-4 accent-[var(--ink)] cursor-pointer shrink-0"
      />
    </label>
  )
}

function MonitorList({
  monitors,
  onEdit,
  onDeleted,
}: {
  monitors: MonitorView[]
  onEdit: (m: MonitorConfig) => void
  onDeleted: () => void
}) {
  const [busyId, setBusyId] = useState<string | null>(null)
  const confirm = useConfirm()
  const sorted = useMemo(
    () => [...monitors].sort((a, b) => (a.config.group || '').localeCompare(b.config.group || '') || a.config.name.localeCompare(b.config.name)),
    [monitors]
  )
  if (sorted.length === 0) {
    return <p className="text-[12px] text-[var(--ink-3)]">No monitors yet.</p>
  }
  return (
    <ul className="-mx-5 -my-3.5 divide-y divide-[var(--rule-soft)]">
      {sorted.map((m) => (
        <li key={m.config.id} className="px-5 py-2 flex items-center gap-3 group">
          <span className={`seed seed-${m.status === 'maintenance' ? 'maint' : m.status === 'pending' ? 'paused' : m.status}`} />
          <div className="min-w-0 flex-1">
            <div className="text-[12.5px] font-semibold truncate">{m.config.name}</div>
            <div className="font-mono-tech text-[10.5px] text-[var(--ink-3)] truncate">
              {m.config.group || 'Ungrouped'} / {m.config.type} / every {m.config.interval}
            </div>
          </div>
          <button type="button" className="btn btn-ghost !py-0.5 !px-2 !text-[11.5px]" onClick={() => onEdit(m.config)}>
            Edit
          </button>
          <button
            type="button"
            className="btn btn-ghost !py-0.5 !px-2 !text-[11.5px] hover:!bg-[var(--coral)]"
            disabled={busyId === m.config.id}
            onClick={async () => {
              const ok = await confirm({
                title: 'Delete monitor?',
                message: `Delete monitor "${m.config.name}"? This cannot be undone.`,
                confirmLabel: 'Delete monitor',
                danger: true,
              })
              if (!ok) return
              setBusyId(m.config.id)
              try {
                await api.deleteMonitor(m.config.id)
                onDeleted()
              } finally {
                setBusyId(null)
              }
            }}
          >
            Delete
          </button>
        </li>
      ))}
    </ul>
  )
}

function RevisionList({ state, onRestored }: { state: ConfigState; onRestored: () => void | Promise<void> }) {
  const [busy, setBusy] = useState<string | null>(null)
  const confirm = useConfirm()
  return (
    <ul className="space-y-1.5 max-h-28 overflow-y-auto">
      {state.revisions.map((r) => (
        <li key={r.revision + r.timestamp} className="flex items-center justify-between gap-2 text-[12px]">
          <div className="min-w-0">
            <span className="font-mono-tech">{r.revision.slice(0, 8)}</span>{' '}
            <span className="font-mono-tech text-[10.5px] text-[var(--ink-3)]">{formatClock(r.timestamp)}</span>
            <div className="text-[11.5px] text-[var(--ink-3)] truncate">{r.summary}</div>
          </div>
          <button
            type="button"
            disabled={busy === r.revision}
            className="btn btn-ghost !py-0.5 !px-2 !text-[11.5px] shrink-0"
            onClick={async () => {
              const ok = await confirm({
                title: 'Restore revision?',
                message: `Restore revision ${r.revision.slice(0, 8)}? Current monitor settings will be replaced.`,
                confirmLabel: 'Restore revision',
              })
              if (!ok) return
              setBusy(r.revision)
              try {
                await api.rollbackConfig(r.revision)
                await onRestored()
              } finally {
                setBusy(null)
              }
            }}
          >
            Restore
          </button>
        </li>
      ))}
    </ul>
  )
}

function formatDuration(seconds: number): string {
  if (seconds % 3600 === 0) return `${seconds / 3600}h`
  if (seconds % 60 === 0) return `${seconds / 60} min`
  return `${seconds}s`
}
