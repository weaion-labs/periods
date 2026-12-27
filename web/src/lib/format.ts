import type { MonitorStatus } from '../types/periods'

export interface StatusVisual {
  label: string
  shortLabel: string
  hex: string
  cssVar: string
  textClass: string
  chipClass: string
}

export const STATUS_VISUALS: Record<MonitorStatus, StatusVisual> = {
  up: {
    label: 'Up',
    shortLabel: 'Up',
    hex: '#6fbf93',
    cssVar: 'var(--seed-acid)',
    textClass: 'text-[var(--ink)]',
    chipClass: 'bg-[var(--seed-acid)]',
  },
  degraded: {
    label: 'Slow',
    shortLabel: 'Slow',
    hex: '#f0ab3c',
    cssVar: 'var(--seed-sun)',
    textClass: 'text-[var(--ink)]',
    chipClass: 'bg-[var(--seed-sun)]',
  },
  down: {
    label: 'Down',
    shortLabel: 'Down',
    hex: '#ff2446',
    cssVar: 'var(--seed-tangerine)',
    textClass: 'text-[var(--ink)]',
    chipClass: 'bg-[var(--seed-tangerine)]',
  },
  maintenance: {
    label: 'Maintenance',
    shortLabel: 'Maint',
    hex: '#a48ad6',
    cssVar: 'var(--seed-lilac)',
    textClass: 'text-[var(--ink)]',
    chipClass: 'bg-[var(--seed-lilac)]',
  },
  paused: {
    label: 'Paused',
    shortLabel: 'Hold',
    hex: '#8a716d',
    cssVar: 'var(--seed-paused)',
    textClass: 'text-[var(--ink-3)]',
    chipClass: 'bg-[var(--seed-paused)]',
  },
  pending: {
    label: 'Checking',
    shortLabel: 'Sync',
    hex: '#e2708d',
    cssVar: 'var(--seed-electric)',
    textClass: 'text-[var(--ink)]',
    chipClass: 'bg-[var(--seed-electric)]',
  },
}

export function formatLatency(ms?: number | null): string {
  if (ms === undefined || ms === null || Number.isNaN(ms)) return '--'
  if (ms >= 1000) return `${(ms / 1000).toFixed(2)}s`
  return `${Math.round(ms)}ms`
}

export function formatUptime(pct?: number | null): string {
  if (pct === undefined || pct === null || Number.isNaN(pct)) return '100%'
  if (pct === 100) return '100%'
  return `${pct.toFixed(1)}%`
}

export function formatRelativeTime(iso?: string): string {
  if (!iso) return '--'
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000))
  if (diffSec < 3) return 'Now'
  if (diffSec < 60) return `${diffSec}s`
  const min = Math.floor(diffSec / 60)
  if (min < 60) return `${min}m`
  const hr = Math.floor(min / 60)
  if (hr < 24) return `${hr}h`
  return `${Math.floor(hr / 24)}d`
}

export function formatDurationSeconds(sec: number): string {
  if (sec < 60) return `${Math.max(1, Math.round(sec))}s`
  const min = Math.floor(sec / 60)
  const remSec = Math.round(sec % 60)
  if (min < 60) return remSec > 0 ? `${min}m ${remSec}s` : `${min}m`
  const hr = Math.floor(min / 60)
  const remMin = min % 60
  return remMin > 0 ? `${hr}h ${remMin}m` : `${hr}h`
}

export function formatClock(iso: string): string {
  const d = new Date(iso)
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })
}

export function compactURL(raw: string): string {
  return raw.replace(/^https?:\/\//i, '').replace(/\/$/, '')
}

/** 1234 -> 1.2k, so counters stay one glance wide. */
export function formatCount(n?: number | null): string {
  if (!n) return '0'
  if (n < 1000) return String(n)
  if (n < 1_000_000) return `${(n / 1000).toFixed(n < 10_000 ? 1 : 0)}k`
  return `${(n / 1_000_000).toFixed(1)}M`
}

export function formatBytes(n: number): string {
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  let i = 0
  while (n >= 1000 && i < units.length - 1) {
    n /= 1000
    i++
  }
  return `${n >= 100 || i === 0 ? Math.round(n) : n.toFixed(1)} ${units[i]}`
}

export function formatDayTime(iso?: string): string {
  if (!iso) return '--'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleString([], { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false })
}
