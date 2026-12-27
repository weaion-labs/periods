/** Periods mark: one blood drop. Same geometry as public/favicon.svg. */
export function Logo({ size = 24, className = '' }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" shapeRendering="crispEdges" aria-hidden="true" className={className}>
      <rect width="32" height="32" fill="var(--paper)" />
      <rect x="1" y="1" width="30" height="30" fill="none" stroke="var(--line)" strokeWidth="2" />
      <path
        fill="var(--tangerine)"
        d="M15 5h2v3h2v4h2v3h2v3h1v5h-2v2h-2v2h-8v-2h-2v-2H8v-5h1v-3h2v-3h2V8h2z"
      />
      <path fill="#ff9aa5" d="M11 18h2v4h2v2h-3v-2h-1z" />
    </svg>
  )
}
