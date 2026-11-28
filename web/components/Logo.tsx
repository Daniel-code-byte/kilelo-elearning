export function Logo({ light = false, size = 28 }: { light?: boolean; size?: number }) {
  return (
    <span className="inline-flex items-center gap-2">
      <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden>
        <rect width="32" height="32" rx="8" fill={light ? '#C8961E' : '#0B1F3A'} />
        <path d="M6 24 L13 11 L17 17 L20 13 L26 24 Z" fill={light ? '#0B1F3A' : '#C8961E'} />
        <circle cx="22" cy="8.5" r="2.2" fill={light ? '#0B1F3A' : '#C8961E'} />
      </svg>
      <span className={`text-lg font-extrabold tracking-tight ${light ? 'text-white' : 'text-navy-900'}`}>Kilelo</span>
    </span>
  );
}
