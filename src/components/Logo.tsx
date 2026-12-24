import { cn } from "@/lib/game";

export function LogoMark({ size = 42, className }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      className={cn("shrink-0", className)}
      role="img"
      aria-label="Логотип Гриб.ТВ — банка с чайным грибом"
    >
      <defs>
        <linearGradient id="grib-logo-bg" x1="4" y1="3" x2="44" y2="45" gradientUnits="userSpaceOnUse">
          <stop stopColor="#E0A94E" />
          <stop offset="0.55" stopColor="#C9852F" />
          <stop offset="1" stopColor="#874A17" />
        </linearGradient>
        <linearGradient id="grib-logo-liquid" x1="24" y1="23" x2="24" y2="41" gradientUnits="userSpaceOnUse">
          <stop stopColor="#D98F3C" />
          <stop offset="1" stopColor="#8A4E16" />
        </linearGradient>
      </defs>
      <rect x="2.5" y="2.5" width="43" height="43" rx="14" fill="url(#grib-logo-bg)" />
      <rect x="2.5" y="2.5" width="43" height="43" rx="14" stroke="#FFF3D6" strokeOpacity="0.55" strokeWidth="1.4" />
      {/* glass jar */}
      <path
        d="M14.5 16.5h19l-1.7 21.1a4.2 4.2 0 0 1-4.2 3.9H20.4a4.2 4.2 0 0 1-4.2-3.9l-1.7-21.1Z"
        fill="#FFF8EA"
        fillOpacity="0.95"
      />
      {/* tea liquid */}
      <path
        d="M15.8 24.5h16.4l-1.15 12.9a2.8 2.8 0 0 1-2.8 2.6H19.75a2.8 2.8 0 0 1-2.8-2.6l-1.15-12.9Z"
        fill="url(#grib-logo-liquid)"
      />
      {/* SCOBY blob */}
      <ellipse cx="24" cy="24.6" rx="7.8" ry="2.7" fill="#F4E4C0" />
      <ellipse cx="24" cy="25.2" rx="7.8" ry="1.5" fill="#D9BF90" fillOpacity="0.8" />
      <circle cx="21.3" cy="24.5" r="0.95" fill="#4D2A12" />
      <circle cx="26.7" cy="24.5" r="0.95" fill="#4D2A12" />
      <path d="M22.4 26.1c.9.9 2.3.9 3.2 0" stroke="#4D2A12" strokeWidth="0.8" strokeLinecap="round" />
      {/* cloth cover */}
      <path
        d="M13.2 16.2c3-2.8 18.6-2.8 21.6 0l-.9 2.4c-3.6-1.9-16.2-1.9-19.8 0l-.9-2.4Z"
        fill="#F8F0DF"
      />
      <rect x="14.6" y="17.6" width="18.8" height="2" rx="1" fill="#C9A86A" />
      {/* bubbles */}
      <circle cx="30.2" cy="31.4" r="1.15" fill="#FFE9C2" fillOpacity="0.95" />
      <circle cx="18.6" cy="34.6" r="0.85" fill="#FFE9C2" fillOpacity="0.85" />
      <circle cx="27.4" cy="36.8" r="0.65" fill="#FFE9C2" fillOpacity="0.7" />
      {/* sparkle */}
      <path d="M37 9.2l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8.8-2Z" fill="#FFF3D6" />
    </svg>
  );
}

export default function Logo({ light = false, className }: { light?: boolean; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <LogoMark size={40} />
      <span className="leading-none">
        <span
          className={cn(
            "block font-display text-[1.05rem] font-extrabold tracking-tight sm:text-lg",
            light ? "text-cream-50" : "text-tea-950",
          )}
        >
          ГРИБ<span className="text-tea-500">.TV</span>
        </span>
        <span
          className={cn(
            "mt-1 block text-[0.6rem] font-bold uppercase tracking-[0.22em]",
            light ? "text-cream-200/80" : "text-tea-700/70",
          )}
        >
          kombucha stream lab
        </span>
      </span>
    </span>
  );
}
