export function Logo({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden className="block">
      <path d="M3 6.5h9.5a5.5 5.5 0 0 1 0 11H3z" fill="var(--brand)" />
      <path d="M3 6.5h4v11H3z" fill="#1b0e06" opacity="0.32" />
      <path d="M19.5 12h2" stroke="var(--brand)" strokeWidth="2" strokeLinecap="round" />
    </svg>
  )
}
