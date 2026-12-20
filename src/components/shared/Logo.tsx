import { useId } from 'react'

/** The SheetEase mark: a burgundy squircle holding three ivory sheet rows that bend into an S. Original artwork. */
export function LogoMark({ size = 32, className = '' }: { size?: number; className?: string }) {
  const gid = `se-g-${useId().replace(/:/g, '')}`
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" className={className} aria-hidden>
      <defs>
        <linearGradient id={gid} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#A83B43" />
          <stop offset="0.55" stopColor="#790B13" />
          <stop offset="1" stopColor="#450609" />
        </linearGradient>
      </defs>
      <path d="M32 2c16.6 0 30 3.4 30 30S48.6 62 32 62 2 58.6 2 32 15.4 2 32 2Z" fill={`url(#${gid})`} />
      <path d="M45 19.5H25.5a6.5 6.5 0 0 0 0 13h13a6.5 6.5 0 0 1 0 13H19" fill="none" stroke="#FFF0DC" strokeWidth="5.2" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="45.5" cy="45.5" r="3.2" fill="#D4B58C" />
      <path d="M14 32h4M46 32h4" stroke="#FFF0DC" strokeOpacity=".35" strokeWidth="2" strokeLinecap="round" />
    </svg>
  )
}

export function Wordmark({ className = '' }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2.5 ${className}`}>
      <LogoMark size={30} />
      <span className="font-display text-[19px] font-bold tracking-[-0.02em]">
        Sheet<span className="text-accent">Ease</span>
      </span>
    </span>
  )
}
