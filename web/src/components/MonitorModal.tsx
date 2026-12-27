import { useEffect, useState } from 'react'
import { api } from '../lib/api'
import { formatLatency } from '../lib/format'
import type { MonitorConfig, MonitorProtocol, ProbeResult } from '../types/periods'

interface MonitorModalProps {
  open: boolean
  editing?: MonitorConfig | null
  existingGroups: string[]
  onClose: () => void
  onSaved: () => void
}

const PROTOCOLS: Array<{ id: MonitorProtocol; label: string; placeholder: string; defaultConds: string[] }> = [
  {
    id: 'http',
    label: 'HTTP',
    placeholder: 'https://api.example.com/health',
    defaultConds: ['[STATUS] == 200', '[RESPONSE_TIME] < 500'],
  },
  {
    id: 'tcp',
    label: 'TCP',
    placeholder: 'tcp://127.0.0.1:5432',
    defaultConds: ['[CONNECTED] == true', '[RESPONSE_TIME] < 200'],
  },
  {
    id: 'tls',
    label: 'TLS',
    placeholder: 'tls://github.com:443',
    defaultConds: ['[CONNECTED] == true', '[CERTIFICATE_EXPIRATION] > 336h'],
  },
  {
    id: 'dns',
    label: 'DNS',
    placeholder: 'dns://cloudflare.com',
    defaultConds: ['[DNS_RCODE] == NOERROR', '[RESPONSE_TIME] < 400'],
  },
  {
    id: 'ws',
    label: 'WS',
    placeholder: 'wss://echo.websocket.org',
    defaultConds: ['[CONNECTED] == true'],
  },
]

const CONDITION_PRESETS: Record<MonitorProtocol, string[]> = {
  http: [
    '[STATUS] == 200',
    '[RESPONSE_TIME] < 300',
    '[BODY].status == ok',
    '[CERTIFICATE_EXPIRATION] > 168h',
    '[HEADER].Content-Type contains json',
  ],
  tcp: ['[CONNECTED] == true', '[RESPONSE_TIME] < 150'],
  tls: ['[CONNECTED] == true', '[CERTIFICATE_EXPIRATION] > 336h', '[TLS_VERSION] == TLS1.3'],
  dns: ['[DNS_RCODE] == NOERROR', '[RESPONSE_TIME] < 300', '[IP] != ""'],
  ws: ['[CONNECTED] == true', '[RESPONSE_TIME] < 300'],
}

const INTERVAL_PRESETS = ['10s', '15s', '30s', '1m', '5m']

export function MonitorModal({
  open,
  editing,
  existingGroups,
  onClose,
  onSaved,
}: MonitorModalProps) {
  const [name, setName] = useState('')
  const [group, setGroup] = useState('Core Platform')
  const [description, setDescription] = useState('')
  const [type, setType] = useState<MonitorProtocol>('http')
  const [url, setUrl] = useState('')
  const [method, setMethod] = useState('GET')
  const [interval, setInterval] = useState('30s')
  const [timeout, setTimeoutVal] = useState('8s')
  const [degradedMs, setDegradedMs] = useState('')
  const [insecure, setInsecure] = useState(false)
  const [dnsType, setDnsType] = useState('A')
  const [dnsResolver, setDnsResolver] = useState('1.1.1.1:53')
  const [conditions, setConditions] = useState<string[]>(['[STATUS] == 200', '[RESPONSE_TIME] < 500'])
  const [newCond, setNewCond] = useState('')

  const [testing, setTesting] = useState(false)
  const [testResult, setTestResult] = useState<ProbeResult | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setTestResult(null)
    setError(null)
    if (editing) {
      setName(editing.name)
      setGroup(editing.group || 'Core Platform')
      setDescription(editing.description || '')
      setType(editing.type || 'http')
      setUrl(editing.url)
      setMethod(editing.method || 'GET')
      setInterval(editing.interval || '30s')
      setTimeoutVal(editing.timeout || '8s')
      setDegradedMs(editing.degraded_threshold_ms ? String(editing.degraded_threshold_ms) : '')
      setInsecure(Boolean(editing.insecure))
      setDnsType(editing.dns?.query_type || 'A')
      setDnsResolver(editing.dns?.resolver || '1.1.1.1:53')
      setConditions(editing.conditions?.length ? [...editing.conditions] : ['[STATUS] == 200'])
    } else {
      setName('')
      setGroup(existingGroups[0] || 'Core Platform')
      setDescription('')
      setType('http')
      setUrl('')
      setMethod('GET')
      setInterval('30s')
      setTimeoutVal('8s')
      setDegradedMs('')
      setInsecure(false)
      setDnsType('A')
      setDnsResolver('1.1.1.1:53')
      setConditions(['[STATUS] == 200', '[RESPONSE_TIME] < 500'])
    }
  }, [open, editing, existingGroups])

  if (!open) return null

  const buildPayload = (): Partial<MonitorConfig> => {
    const cleanURL = url.trim()
    const payload: Partial<MonitorConfig> = {
      name: name.trim(),
      group: group.trim() || 'Core',
      description: description.trim() || undefined,
      type,
      url: cleanURL,
      interval: interval.trim() || '30s',
      timeout: timeout.trim() || '8s',
      insecure,
      conditions: conditions.map((c) => c.trim()).filter(Boolean),
    }
    if (degradedMs.trim() && Number(degradedMs) > 0) {
      payload.degraded_threshold_ms = Number(degradedMs)
    }
    if (type === 'http') payload.method = method
    if (type === 'dns') {
      payload.dns = {
        query_name: cleanURL.replace(/^dns:\/\//i, ''),
        query_type: dnsType,
        resolver: dnsResolver.trim() || '1.1.1.1:53',
      }
    }
    return payload
  }

  const handleSelectProtocol = (nextProto: MonitorProtocol) => {
    setType(nextProto)
    if (!editing) {
      const def = PROTOCOLS.find((p) => p.id === nextProto)
      if (def) setConditions([...def.defaultConds])
    }
  }

  const handleTest = async () => {
    setError(null)
    setTestResult(null)
    try {
      setTesting(true)
      const res = await api.testMonitor(buildPayload())
      setTestResult(res)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Test check failed')
    } finally {
      setTesting(false)
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    try {
      setSaving(true)
      const payload = buildPayload()
      if (editing) {
        await api.updateMonitor(editing.id, payload)
      } else {
        await api.createMonitor(payload)
      }
      onSaved()
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save monitor')
    } finally {
      setSaving(false)
    }
  }

  const addCondition = (expr: string) => {
    const trimmed = expr.trim()
    if (!trimmed || conditions.includes(trimmed)) return
    setConditions((prev) => [...prev, trimmed])
  }

  const protoMeta = PROTOCOLS.find((p) => p.id === type) || PROTOCOLS[0]

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="fixed inset-0 bg-[var(--scrim)]" onClick={onClose} />
      <div className="relative z-10 w-full max-w-xl max-h-[90vh] overflow-y-auto rule shadow-hard-lg bg-[var(--paper-bright)]">
        <div className="sticky top-0 z-20 flex items-center justify-between px-5 py-3.5 border-b-[1.5px] border-[var(--line)] bg-[var(--paper-dim)] text-[var(--ink)]">
          <div>
            <div className="font-mono-tech text-[10px] uppercase text-[var(--tangerine)]">
              {editing ? 'Modify target' : 'New target'}
            </div>
            <h2 className="font-display text-lg mt-1">
              {editing ? editing.name : 'Add monitor.'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="font-display text-[10px] bg-[var(--tangerine)] text-[var(--ink)] px-2.5 py-1 shadow-hard-sm cursor-pointer"
          >
            Esc
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {error && (
            <div className="rule shadow-hard-sm bg-[var(--coral)] px-3 py-2 text-[12px] font-bold">
              {error}
            </div>
          )}

          <div>
            <div className="font-display text-[10px] text-[var(--ink-3)] mb-2">Protocol</div>
            <div className="grid grid-cols-5 border-[1.5px] border-[var(--line)]">
              {PROTOCOLS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => handleSelectProtocol(p.id)}
                  className={`py-2 font-display text-[10px] uppercase border-r last:border-r-0 border-[var(--line)] transition-colors cursor-pointer ${
                    type === p.id
                      ? 'bg-[var(--tangerine)] text-[var(--ink)]'
                      : 'bg-[var(--paper-bright)] text-[var(--ink-3)] hover:text-[var(--ink)]'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="font-display block text-[10px] text-[var(--ink-3)] mb-1">
                Name
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Edge API Gateway"
                className="input"
              />
            </div>
            <div>
              <label className="font-display block text-[10px] text-[var(--ink-3)] mb-1">
                Category
              </label>
              <input
                type="text"
                list="periods-groups-list"
                value={group}
                onChange={(e) => setGroup(e.target.value)}
                placeholder="Core Platform"
                className="input"
              />
              <datalist id="periods-groups-list">
                {existingGroups.map((g) => (
                  <option key={g} value={g} />
                ))}
              </datalist>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
            {type === 'http' && (
              <div className="sm:col-span-3">
                <label className="font-display block text-[10px] text-[var(--ink-3)] mb-1">
                  Method
                </label>
                <select
                  value={method}
                  onChange={(e) => setMethod(e.target.value)}
                  className="input"
                >
                  {['GET', 'HEAD', 'POST', 'PUT', 'OPTIONS'].map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div className={type === 'http' ? 'sm:col-span-9' : 'sm:col-span-12'}>
              <label className="font-display block text-[10px] text-[var(--ink-3)] mb-1">
                Endpoint URL
              </label>
              <input
                type="text"
                required
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder={protoMeta.placeholder}
                className="input font-mono-tech"
              />
            </div>
          </div>

          {type === 'dns' && (
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="font-display block text-[10px] text-[var(--ink-3)] mb-1">
                  Record type
                </label>
                <select
                  value={dnsType}
                  onChange={(e) => setDnsType(e.target.value)}
                  className="input"
                >
                  {['A', 'AAAA', 'CNAME', 'MX', 'TXT', 'NS'].map((rt) => (
                    <option key={rt} value={rt}>
                      {rt}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="font-display block text-[10px] text-[var(--ink-3)] mb-1">
                  Resolver
                </label>
                <input
                  type="text"
                  value={dnsResolver}
                  onChange={(e) => setDnsResolver(e.target.value)}
                  placeholder="1.1.1.1:53"
                  className="input font-mono-tech"
                />
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="font-display block text-[10px] text-[var(--ink-3)] mb-1">
                Interval
              </label>
              <input
                type="text"
                value={interval}
                onChange={(e) => setInterval(e.target.value)}
                className="input font-mono-tech"
              />
              <div className="flex flex-wrap gap-1.5 mt-2">
                {INTERVAL_PRESETS.map((iv) => (
                  <button
                    key={iv}
                    type="button"
                    onClick={() => setInterval(iv)}
                    className={`font-mono-tech text-[10px] border-2 border-[var(--line)] px-1.5 py-0.5 cursor-pointer ${
                      interval === iv ? 'bg-[var(--acid)]' : 'bg-[var(--paper-bright)] text-[var(--ink-3)]'
                    }`}
                  >
                    {iv}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label className="font-display block text-[10px] text-[var(--ink-3)] mb-1">
                Timeout
              </label>
              <input
                type="text"
                value={timeout}
                onChange={(e) => setTimeoutVal(e.target.value)}
                className="input font-mono-tech"
              />
            </div>
            <div>
              <label className="font-display block text-[10px] text-[var(--ink-3)] mb-1">
                Slow threshold (ms)
              </label>
              <input
                type="number"
                min={0}
                value={degradedMs}
                onChange={(e) => setDegradedMs(e.target.value)}
                placeholder="Optional"
                className="input font-mono-tech"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
            <div className="sm:col-span-9">
              <label className="font-display block text-[10px] text-[var(--ink-3)] mb-1">
                Description
              </label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Optional note"
                className="input"
              />
            </div>
            {(type === 'http' || type === 'tls' || type === 'ws') && (
              <label className="sm:col-span-3 flex items-center gap-2 pb-1 font-display text-[10px] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={insecure}
                  onChange={(e) => setInsecure(e.target.checked)}
                  className="h-4 w-4 accent-[var(--tangerine)]"
                />
                Skip TLS
              </label>
            )}
          </div>

          <div>
            <div className="font-display text-[10px] text-[var(--ink-3)] mb-2">Assertions</div>
            <div className="space-y-2 mb-2">
              {conditions.map((cond, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <input
                    type="text"
                    value={cond}
                    onChange={(e) => {
                      const next = [...conditions]
                      next[idx] = e.target.value
                      setConditions(next)
                    }}
                    className="flex-1 border-[1.5px] border-[var(--line)] bg-[var(--paper)] px-2.5 py-1.5 font-mono-tech text-[11.5px] text-[var(--ink)] outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setConditions(conditions.filter((_, i) => i !== idx))}
                    className="btn btn-block !py-1.5 !px-2 !text-[11px]"
                  >
                    X
                  </button>
                </div>
              ))}
            </div>

            <div className="flex gap-2 items-end">
              <input
                type="text"
                value={newCond}
                onChange={(e) => setNewCond(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    addCondition(newCond)
                    setNewCond('')
                  }
                }}
                placeholder="Add rule, e.g. [BODY].status == ok"
                className="input flex-1"
              />
              <button
                type="button"
                onClick={() => {
                  addCondition(newCond)
                  setNewCond('')
                }}
                className="btn"
              >
                Add
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5 mt-2">
              {(CONDITION_PRESETS[type] || []).map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => addCondition(preset)}
                  className="font-mono-tech text-[10.5px] border-2 border-[var(--line)] px-1.5 py-0.5 bg-[var(--paper-bright)] text-[var(--ink-3)] hover:bg-[var(--sun)] cursor-pointer"
                >
                  + {preset}
                </button>
              ))}
            </div>
          </div>

          {testResult && (
            <div
              className={`rule shadow-hard-sm p-3 text-[12px] space-y-1.5 ${
                testResult.success ? 'bg-[var(--acid)]' : 'bg-[var(--coral)]'
              }`}
            >
              <div className="flex items-center justify-between font-display text-[11px]">
                <span>Dry-run {testResult.status}</span>
                <span>
                  {formatLatency(testResult.duration_ms)}
                  {testResult.status_code ? ` / http ${testResult.status_code}` : ''}
                </span>
              </div>
              {testResult.condition_results.map((cr, idx) => (
                <div key={idx} className="flex items-center justify-between gap-2 font-mono-tech text-[11px]">
                  <span className="font-bold">
                    {cr.success ? 'pass' : 'fail'} {cr.condition}
                  </span>
                  <span className="text-[var(--ink-3)]">{cr.error || `got ${cr.actual}`}</span>
                </div>
              ))}
              {testResult.errors && testResult.errors.length > 0 && (
                <div className="font-bold">{testResult.errors.join(' / ')}</div>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t-[1.5px] border-[var(--line)]">
            <button
              type="button"
              disabled={testing || !url.trim() || !name.trim()}
              onClick={handleTest}
              className="btn"
            >
              {testing ? 'Testing...' : 'Test probe'}
            </button>

            <div className="flex items-center gap-2">
              <button type="button" onClick={onClose} className="btn btn-ghost">
                Cancel
              </button>
              <button type="submit" disabled={saving} className="btn btn-block">
                {saving ? 'Saving...' : editing ? 'Save target' : 'Add monitor'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  )
}
