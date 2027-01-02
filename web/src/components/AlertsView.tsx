import { useEffect, useState } from 'react'
import { api } from '../lib/api'
import { formatClock } from '../lib/format'
import type { AlertEvent, AlertProviderInput, AlertProviderView } from '../types/periods'
import { useConfirm } from './ConfirmDialog'

interface AlertsViewProps {
  providers: AlertProviderView[]
  onChanged: () => void
}

type ProviderKind = AlertProviderInput['type']

const SERVICE_META: Record<ProviderKind, { label: string; tagline: string; color: string }> = {
  ntfy: {
    label: 'ntfy',
    tagline: 'Free instant push to your phone or desktop, ntfy.sh or self-hosted.',
    color: 'var(--acid)',
  },
  email: {
    label: 'Email',
    tagline: 'Plain-text email through any SMTP server (Gmail, Fastmail, Postmark, your own).',
    color: 'var(--coral)',
  },
  webhook: {
    label: 'Webhook',
    tagline: 'JSON HTTP POST to PagerDuty, Home Assistant, or any receiver.',
    color: 'var(--electric)',
  },
  discord: {
    label: 'Discord',
    tagline: 'Outage and recovery embeds posted to a Discord channel.',
    color: 'var(--lilac)',
  },
  slack: {
    label: 'Slack',
    tagline: 'Incoming webhook messages formatted for Slack channels.',
    color: 'var(--sun)',
  },
  telegram: {
    label: 'Telegram',
    tagline: 'Direct bot messages to a personal chat or ops group.',
    color: 'var(--mint)',
  },
}

function randomTopic(): string {
  const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789'
  let suffix = ''
  for (let i = 0; i < 8; i++) {
    suffix += alphabet[Math.floor(Math.random() * alphabet.length)]
  }
  return `periods-${suffix}`
}

export function AlertsView({ providers, onChanged }: AlertsViewProps) {
  const [events, setEvents] = useState<AlertEvent[]>([])
  const [testingId, setTestingId] = useState<string | null>(null)
  const [testFeedback, setTestFeedback] = useState<Record<string, { ok: boolean; text: string }>>({})
  const [togglingId, setTogglingId] = useState<string | null>(null)
  const [banner, setBanner] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null)
  const confirm = useConfirm()

  const [editingId, setEditingId] = useState<string | null>(null)
  const [kind, setKind] = useState<ProviderKind>('ntfy')
  const [name, setName] = useState('')
  const [url, setURL] = useState('https://ntfy.sh')
  const [topic, setTopic] = useState('')
  const [token, setToken] = useState('')
  const [chatID, setChatID] = useState('')
  const [priority, setPriority] = useState('high')
  const [clickURL, setClickURL] = useState('')
  const [isDefault, setIsDefault] = useState(true)
  const [smtpHost, setSmtpHost] = useState('')
  const [smtpPort, setSmtpPort] = useState('')
  const [smtpTLS, setSmtpTLS] = useState('starttls')
  const [mailFrom, setMailFrom] = useState('')
  const [mailTo, setMailTo] = useState('')
  const [smtpUser, setSmtpUser] = useState('')
  const [smtpPass, setSmtpPass] = useState('')
  const [saving, setSaving] = useState(false)
  const [copiedURL, setCopiedURL] = useState(false)

  const loadHistory = () => {
    api
      .getAlerts()
      .then(setEvents)
      .catch(() => {})
  }

  useEffect(() => {
    loadHistory()
  }, [])

  const resetForm = (nextKind: ProviderKind = 'ntfy') => {
    setEditingId(null)
    setKind(nextKind)
    setName('')
    setURL(nextKind === 'ntfy' ? 'https://ntfy.sh' : '')
    setTopic('')
    setToken('')
    setChatID('')
    setPriority('high')
    setClickURL('')
    setIsDefault(true)
    setSmtpHost('')
    setSmtpPort('')
    setSmtpTLS('starttls')
    setMailFrom('')
    setMailTo('')
    setSmtpUser('')
    setSmtpPass('')
    setShowAdvanced(false)
  }

  // Keep advanced section state nudged into components so helper stays stable below.
  const [showAdvanced, setShowAdvanced] = useState(false)

  const startEdit = (p: AlertProviderView) => {
    setBanner(null)
    setEditingId(p.id)
    setKind((p.type as ProviderKind) || 'ntfy')
    setName(p.name)
    setURL(p.type === 'ntfy' ? p.url || 'https://ntfy.sh' : '')
    setTopic(p.topic || '')
    setToken('')
    setChatID(p.chat_id || '')
    setPriority(p.priority || 'high')
    setClickURL(p.click_url || '')
    setIsDefault(p.default)
    setSmtpHost(p.smtp_host || '')
    setSmtpPort(p.smtp_port ? String(p.smtp_port) : '')
    setSmtpTLS(p.smtp_tls || 'starttls')
    setMailFrom(p.from || '')
    setMailTo((p.to || []).join(', '))
    setSmtpUser(p.username || '')
    setSmtpPass('')
    setShowAdvanced(
      Boolean(p.type === 'ntfy' && ((p.url && p.url !== 'https://ntfy.sh') || p.has_token || p.click_url))
    )
  }

  const handleToggleEnabled = async (p: AlertProviderView) => {
    setBanner(null)
    try {
      setTogglingId(p.id)
      await api.upsertProvider({
        id: p.id,
        name: p.name,
        type: p.type as ProviderKind,
        enabled: !p.enabled,
        default: p.default,
        url: p.type === 'ntfy' ? p.url || 'https://ntfy.sh' : undefined,
        topic: p.topic,
        priority: p.priority,
        click_url: p.click_url,
        chat_id: p.chat_id,
        smtp_host: p.smtp_host,
        smtp_port: p.smtp_port,
        smtp_tls: p.smtp_tls,
        from: p.from,
        to: p.to,
        username: p.username,
      })
      onChanged()
    } catch (err) {
      setBanner({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Unable to toggle channel. Configure destination first.',
      })
    } finally {
      setTogglingId(null)
    }
  }

  const handleTest = async (id: string) => {
    setTestingId(id)
    setBanner(null)
    try {
      const ev = await api.testProvider(id)
      setTestFeedback((prev) => ({
        ...prev,
        [id]: {
          ok: true,
          text: providers.find((p) => p.id === id)?.type === 'email' ? 'Email sent' : `Delivered, HTTP ${ev.status_code || 200}`,
        },
      }))
      loadHistory()
    } catch (err) {
      setTestFeedback((prev) => ({
        ...prev,
        [id]: { ok: false, text: err instanceof Error ? err.message : 'Delivery failed' },
      }))
      loadHistory()
    } finally {
      setTestingId(null)
    }
  }

  const handleDelete = async (p: AlertProviderView) => {
    const ok = await confirm({
      title: 'Delete notification channel?',
      message: `Delete notification channel "${p.name}"? This cannot be undone.`,
      confirmLabel: 'Delete channel',
      danger: true,
    })
    if (!ok) return
    try {
      await api.deleteProvider(p.id)
      if (editingId === p.id) resetForm('ntfy')
      onChanged()
    } catch (err) {
      setBanner({ kind: 'err', text: err instanceof Error ? err.message : 'Delete failed' })
    }
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    setBanner(null)
    try {
      setSaving(true)
      const payload: AlertProviderInput = {
        id: editingId || undefined,
        name: name.trim() || `${SERVICE_META[kind].label} Alerts`,
        type: kind,
        enabled: true,
        default: isDefault,
        url: kind === 'email' ? undefined : url.trim() || undefined,
        topic: kind === 'ntfy' ? topic.trim() : undefined,
        priority: kind === 'ntfy' ? priority : undefined,
        click_url: kind === 'ntfy' && clickURL.trim() ? clickURL.trim() : undefined,
        token: token.trim() || undefined,
        chat_id: kind === 'telegram' ? chatID.trim() : undefined,
        ...(kind === 'email'
          ? {
              smtp_host: smtpHost.trim(),
              smtp_port: smtpPort.trim() ? Number(smtpPort) : undefined,
              smtp_tls: smtpTLS,
              from: mailFrom.trim(),
              to: mailTo
                .split(/[,\s]+/)
                .map((t) => t.trim())
                .filter(Boolean),
              username: smtpUser.trim() || undefined,
              password: smtpPass || undefined,
            }
          : {}),
      }
      const saved = await api.upsertProvider(payload)
      setBanner({
        kind: 'ok',
        text: editingId
          ? `Updated ${saved.name}.`
          : `Saved ${saved.name}. Press Test to verify delivery.`,
      })
      resetForm(kind)
      onChanged()
    } catch (err) {
      setBanner({ kind: 'err', text: err instanceof Error ? err.message : 'Failed saving channel' })
    } finally {
      setSaving(false)
    }
  }

  const ntfyPreviewURL = `${(url.trim() || 'https://ntfy.sh').replace(/\/+$/, '')}/${topic.trim() || 'your-topic'}`

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-7 items-start">
      <div className="xl:col-span-7 space-y-7">
        {banner && (
          <div
            className={`rule shadow-hard-sm px-4 py-2.5 text-[12px] font-bold ${
              banner.kind === 'ok' ? 'bg-[var(--acid)]' : 'bg-[var(--coral)]'
            }`}
          >
            {banner.text}
          </div>
        )}

        <section className="rule shadow-hard bg-[var(--paper-bright)]">
          <div className="flex items-center justify-between gap-2 px-5 py-3 border-b-[1.5px] border-[var(--line)] bg-[var(--paper-dim)] text-[var(--ink)]">
            <div>
              <div className="font-display text-[13px]">
                <span className="text-[var(--tangerine)] mr-2">01.</span>
                Notification channels
              </div>
              <p className="text-[11px] text-[var(--ink-3)] mt-0.5">
                Channels marked "all monitors" alert after consecutive failures and notify on recovery.
              </p>
            </div>
            <span className="font-mono-tech text-[10px] uppercase shrink-0">
              {providers.filter((p) => p.enabled).length}/{providers.length} active
            </span>
          </div>

          {providers.length === 0 ? (
            <div className="p-8 text-center text-[12px] text-[var(--ink-3)]">
              No channels configured. Use the composer on the right to connect ntfy or a webhook.
            </div>
          ) : (
            <div className="divide-y-[1.5px] divide-[var(--line)]">
              {providers.map((p) => {
                const fb = testFeedback[p.id]
                const isEditing = editingId === p.id
                const meta = SERVICE_META[(p.type as ProviderKind) || 'webhook']
                return (
                  <div key={p.id} className={`px-5 py-4 ${isEditing ? 'bg-[var(--paper-dim)]' : 'hover:bg-[var(--paper-dim)]/60'}`}>
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`seed ${p.enabled ? (p.type === 'ntfy' ? 'seed-up' : 'seed-maint') : 'seed-paused'}`}
                          />
                          <span className="text-[14px] font-bold">{p.name}</span>
                          <span
                            className="font-mono-tech text-[10px] uppercase border-[2px] border-[var(--line)] px-1.5 py-0.5"
                            style={{ backgroundColor: meta?.color || 'var(--paper-dim)' }}
                          >
                            {p.type}
                          </span>
                          {p.default && (
                            <span className="font-mono-tech text-[10px] uppercase text-[var(--ink-3)]">
                              all monitors
                            </span>
                          )}
                        </div>
                        <div className="font-mono-tech text-[11px] text-[var(--ink-3)] truncate mt-1 pl-[19px]">
                          {p.url_preview || (p.configured ? 'Configured' : 'Not configured, click Edit')}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          role="switch"
                          aria-checked={p.enabled}
                          disabled={togglingId === p.id}
                          onClick={() => void handleToggleEnabled(p)}
                          className={`btn !py-1.5 !px-2.5 !text-[10px] ${p.enabled ? 'btn-acid' : 'btn-ghost'}`}
                        >
                          {p.enabled ? 'On' : 'Off'}
                        </button>
                        <button
                          type="button"
                          disabled={!p.configured || testingId === p.id}
                          onClick={() => void handleTest(p.id)}
                          className="btn !py-1.5 !px-2.5 !text-[10px]"
                        >
                          {testingId === p.id ? 'Sending' : 'Test'}
                        </button>
                        <button
                          type="button"
                          onClick={() => startEdit(p)}
                          className="btn !py-1.5 !px-2.5 !text-[10px]"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDelete(p)}
                          className="btn btn-block !py-1.5 !px-2.5 !text-[10px]"
                        >
                          Delete
                        </button>
                      </div>
                    </div>

                    {fb && (
                      <div className={`mt-2 pl-[19px] text-[11.5px] font-bold ${fb.ok ? 'text-[var(--ink)]' : 'text-[var(--tangerine)]'}`}>
                        {fb.text}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </section>

        <section className="rule shadow-hard bg-[var(--paper-bright)]">
          <div className="flex items-center justify-between px-5 py-3 border-b-[1.5px] border-[var(--line)] bg-[var(--paper-dim)] text-[var(--ink)] font-display text-[13px]">
            <span>
              <span className="text-[var(--tangerine)] mr-2">02.</span>
              Delivery log
            </span>
            <span className="font-mono-tech text-[10px]">{events.length}</span>
          </div>

          {events.length === 0 ? (
            <div className="p-6 text-center text-[12px] text-[var(--ink-3)]">
              No dispatches yet. Press Test on any channel above.
            </div>
          ) : (
            <div className="divide-y-[1.5px] divide-[var(--line)] bg-[var(--paper)] max-h-60 overflow-y-auto text-[12px]">
              {events.map((ev) => (
                <div key={ev.id} className="px-5 py-3 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`font-display text-[10.5px] uppercase border-[2px] border-[var(--line)] px-1.5 py-0.5 ${
                          ev.event_type === 'triggered'
                            ? 'bg-[var(--tangerine)]'
                            : ev.event_type === 'resolved'
                              ? 'bg-[var(--acid)]'
                              : 'bg-[var(--paper-bright)]'
                        }`}
                      >
                        {ev.event_type}
                      </span>
                      <span className="font-bold">{ev.monitor_name}</span>
                      <span className="font-mono-tech text-[10.5px] uppercase text-[var(--ink-3)]">
                        {ev.provider_type}
                      </span>
                    </div>
                    <p className="text-[11.5px] text-[var(--ink-3)] mt-0.5 break-words">
                      {ev.error ? `Failed: ${ev.error}` : ev.message}
                    </p>
                  </div>
                  <span className="font-mono-tech text-[10.5px] text-[var(--ink-3)] shrink-0">
                    {formatClock(ev.timestamp)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Composer */}
      <section className="xl:col-span-5 rule shadow-hard bg-[var(--paper-bright)]">
        <div className="px-5 py-3 border-b-[1.5px] border-[var(--line)] bg-[var(--paper-dim)] text-[var(--ink)] flex items-center justify-between font-display text-[13px]">
          <span>
            <span className="text-[var(--tangerine)] mr-2">+</span>
            {editingId ? 'Edit channel' : 'Add notification channel'}
          </span>
          {editingId && (
            <button
              type="button"
              onClick={() => resetForm('ntfy')}
              className="text-[10px] uppercase text-[var(--tangerine)] hover:underline cursor-pointer"
            >
              Cancel
            </button>
          )}
        </div>

        <form onSubmit={handleSave} className="p-6 space-y-5">
          <div>
            <div className="font-display text-[10px] text-[var(--ink-3)] mb-2">Service</div>
            <div className="grid grid-cols-6 border-[1.5px] border-[var(--line)]">
              {(Object.keys(SERVICE_META) as ProviderKind[]).map((k) => (
                <button
                  key={k}
                  type="button"
                  disabled={Boolean(editingId && kind !== k)}
                  onClick={() => {
                    setKind(k)
                    if (!editingId) setURL(k === 'ntfy' ? 'https://ntfy.sh' : '')
                  }}
                  className={`py-2 font-display text-[10px] uppercase border-r last:border-r-0 border-[var(--line)] transition-colors cursor-pointer disabled:opacity-35 ${
                    kind === k ? 'text-[var(--ink)]' : 'text-[var(--ink-3)]'
                  }`}
                  style={kind === k ? { backgroundColor: SERVICE_META[k].color } : undefined}
                >
                  {SERVICE_META[k].label}
                </button>
              ))}
            </div>
            <p className="text-[11.5px] text-[var(--ink-3)] mt-2">{SERVICE_META[kind].tagline}</p>
          </div>

          <div>
            <label className="font-display block text-[10px] text-[var(--ink-3)] mb-1">
              Channel name
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={kind === 'ntfy' ? 'My phone' : `${SERVICE_META[kind].label} alerts`}
              className="input"
            />
          </div>

          {kind === 'ntfy' && (
            <div className="space-y-3">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="font-display text-[10px] text-[var(--ink-3)]">
                    ntfy topic
                  </label>
                  <button
                    type="button"
                    onClick={() => setTopic(randomTopic())}
                    className="text-[11px] font-bold border-[2px] border-[var(--line)] px-2 py-0.5 bg-[var(--acid)] shadow-hard-sm cursor-pointer"
                  >
                    Dice a topic
                  </button>
                </div>
                <input
                  type="text"
                  required
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                  placeholder="periods-private-9k4m"
                  className="input font-mono-tech"
                />
              </div>

              <div className="border-[1.5px] border-[var(--line)] bg-[var(--paper)] p-4 shadow-hard-sm space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono-tech text-[11px] font-bold truncate">{ntfyPreviewURL}</span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(ntfyPreviewURL)
                        setCopiedURL(true)
                        window.setTimeout(() => setCopiedURL(false), 1400)
                      }}
                      className="btn !py-0.5 !px-2 !text-[10px]"
                    >
                      {copiedURL ? 'Copied!' : 'Copy'}
                    </button>
                    {topic.trim() && (
                      <a
                        href={ntfyPreviewURL}
                        target="_blank"
                        rel="noreferrer"
                        className="btn !py-0.5 !px-2 !text-[10px]"
                      >
                        Open
                      </a>
                    )}
                  </div>
                </div>
                <ol className="space-y-0.5 text-[11px] text-[var(--ink-3)]">
                  <li>1. Open the free ntfy app (iOS/Android) or visit the URL above.</li>
                  <li>2. Subscribe to the topic. Treat it like a password on ntfy.sh.</li>
                  <li>3. Save below, then press Test to verify the push arrives.</li>
                </ol>
              </div>

              <div>
                <button
                  type="button"
                  onClick={() => setShowAdvanced((v) => !v)}
                  className="text-[11px] font-bold uppercase underline decoration-[2px] cursor-pointer"
                >
                  {showAdvanced ? 'Hide advanced' : 'Advanced: URL, token, priority'}
                </button>

                {showAdvanced && (
                  <div className="mt-3 space-y-3 pl-3 border-l-[1.5px] border-[var(--line)]">
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="font-display block text-[10px] text-[var(--ink-3)] mb-1">
                          Server URL
                        </label>
                        <input
                          type="url"
                          value={url}
                          onChange={(e) => setURL(e.target.value)}
                          placeholder="https://ntfy.sh"
                          className="input font-mono-tech"
                        />
                      </div>
                      <div>
                        <label className="font-display block text-[10px] text-[var(--ink-3)] mb-1">
                          Priority
                        </label>
                        <select
                          value={priority}
                          onChange={(e) => setPriority(e.target.value)}
                          className="input"
                        >
                          <option value="urgent">Urgent (5)</option>
                          <option value="high">High (4)</option>
                          <option value="default">Default (3)</option>
                          <option value="low">Low (2)</option>
                          <option value="min">Min (1)</option>
                        </select>
                      </div>
                    </div>
                    <div>
                      <label className="font-display block text-[10px] text-[var(--ink-3)] mb-1">
                        Bearer access token (optional)
                      </label>
                      <input
                        type="password"
                        value={token}
                        onChange={(e) => setToken(e.target.value)}
                        placeholder="tk_..."
                        className="input font-mono-tech"
                      />
                    </div>
                    <div>
                      <label className="font-display block text-[10px] text-[var(--ink-3)] mb-1">
                        Tap click URL (optional)
                      </label>
                      <input
                        type="url"
                        value={clickURL}
                        onChange={(e) => setClickURL(e.target.value)}
                        placeholder="https://status.yourdomain.com"
                        className="input font-mono-tech"
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {(kind === 'webhook' || kind === 'discord' || kind === 'slack') && (
            <div>
              <label className="font-display block text-[10px] text-[var(--ink-3)] mb-1">
                Webhook URL {editingId ? '(blank keeps existing)' : ''}
              </label>
              <input
                type="url"
                required={!editingId}
                value={url}
                onChange={(e) => setURL(e.target.value)}
                placeholder={
                  kind === 'discord'
                    ? 'https://discord.com/api/webhooks/...'
                    : kind === 'slack'
                      ? 'https://hooks.slack.com/services/...'
                      : 'https://receiver.example.com/hook'
                }
                className="input font-mono-tech"
              />
            </div>
          )}

          {kind === 'email' && (
            <div className="space-y-3">
              <div>
                <label className="font-display block text-[10px] text-[var(--ink-3)] mb-1">Send to</label>
                <input
                  type="text"
                  required
                  value={mailTo}
                  onChange={(e) => setMailTo(e.target.value)}
                  placeholder="oncall@example.com, you@example.com"
                  className="input font-mono-tech"
                />
              </div>
              <div>
                <label className="font-display block text-[10px] text-[var(--ink-3)] mb-1">From</label>
                <input
                  type="text"
                  required
                  value={mailFrom}
                  onChange={(e) => setMailFrom(e.target.value)}
                  placeholder="Periods <alerts@example.com>"
                  className="input font-mono-tech"
                />
              </div>
              <div className="grid grid-cols-[1fr_88px_120px] gap-3">
                <div>
                  <label className="font-display block text-[10px] text-[var(--ink-3)] mb-1">SMTP server</label>
                  <input
                    type="text"
                    required
                    value={smtpHost}
                    onChange={(e) => setSmtpHost(e.target.value)}
                    placeholder="smtp.gmail.com"
                    className="input font-mono-tech"
                  />
                </div>
                <div>
                  <label className="font-display block text-[10px] text-[var(--ink-3)] mb-1">Port</label>
                  <input
                    type="number"
                    min={1}
                    max={65535}
                    value={smtpPort}
                    onChange={(e) => setSmtpPort(e.target.value)}
                    placeholder={smtpTLS === 'tls' ? '465' : smtpTLS === 'none' ? '25' : '587'}
                    className="input font-mono-tech"
                  />
                </div>
                <div>
                  <label className="font-display block text-[10px] text-[var(--ink-3)] mb-1">Security</label>
                  <select value={smtpTLS} onChange={(e) => setSmtpTLS(e.target.value)} className="input">
                    <option value="starttls">STARTTLS</option>
                    <option value="tls">TLS</option>
                    <option value="none">None</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-display block text-[10px] text-[var(--ink-3)] mb-1">Username</label>
                  <input
                    type="text"
                    autoComplete="off"
                    value={smtpUser}
                    onChange={(e) => setSmtpUser(e.target.value)}
                    placeholder="alerts@example.com"
                    className="input font-mono-tech"
                  />
                </div>
                <div>
                  <label className="font-display block text-[10px] text-[var(--ink-3)] mb-1">
                    Password {editingId ? '(blank keeps)' : ''}
                  </label>
                  <input
                    type="password"
                    autoComplete="new-password"
                    value={smtpPass}
                    onChange={(e) => setSmtpPass(e.target.value)}
                    placeholder="app password"
                    className="input font-mono-tech"
                  />
                </div>
              </div>
              {smtpTLS === 'none' && smtpUser && (
                <p className="text-[11.5px] text-[var(--danger)]">Credentials are never sent without TLS. Pick STARTTLS or TLS.</p>
              )}
            </div>
          )}

          {kind === 'telegram' && (
            <div className="space-y-3">
              <div>
                <label className="font-display block text-[10px] text-[var(--ink-3)] mb-1">
                  Chat ID
                </label>
                <input
                  type="text"
                  required
                  value={chatID}
                  onChange={(e) => setChatID(e.target.value)}
                  placeholder="-1001234567890"
                  className="input font-mono-tech"
                />
              </div>
              <div>
                <label className="font-display block text-[10px] text-[var(--ink-3)] mb-1">
                  Bot token {editingId ? '(blank keeps existing)' : ''}
                </label>
                <input
                  type="password"
                  required={!editingId}
                  value={token}
                  onChange={(e) => setToken(e.target.value)}
                  placeholder="123456:ABC-DEF..."
                  className="input font-mono-tech"
                />
              </div>
            </div>
          )}

          <label className="flex items-start gap-2.5 pt-3 border-t-[1.5px] border-[var(--line)] text-[12px] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={isDefault}
              onChange={(e) => setIsDefault(e.target.checked)}
              className="mt-1 h-4 w-4 accent-[var(--tangerine)]"
            />
            <span>
              <span className="font-display text-[11px]">Cover all monitors automatically</span>
              <span className="block text-[11px] text-[var(--ink-3)]">
                Alerts on all outages and recoveries without wiring each monitor individually.
              </span>
            </span>
          </label>

          <button type="submit" disabled={saving} className="w-full btn btn-block py-3 text-[13px]">
            {saving
              ? 'Saving...'
              : editingId
                ? 'Save changes'
                : `Save ${SERVICE_META[kind].label} channel`}
          </button>
        </form>
      </section>
    </div>
  )
}
