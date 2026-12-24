// Brand glyphs removed from lucide-react — hand-rolled inline SVG versions.
export function TwitchIcon({ size = 20, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M11.571 4.714h1.715v5.143H11.57zm4.715 0H18v5.143h-1.714zM6 0 1.714 4.286v15.428h5.143V24l4.286-4.286h3.428L22.286 12V0zm14.571 11.143-3.428 3.428h-3.429l-3 3v-3H6.857V1.714h13.714Z" />
    </svg>
  );
}

export function DonationAlertsMark({ size = 20, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <rect x="1.5" y="1.5" width="21" height="21" rx="6.5" fill="#FF5A2C" />
      <rect x="1.5" y="1.5" width="21" height="21" rx="6.5" stroke="#FFFFFF" strokeOpacity="0.35" strokeWidth="1.2" />
      <path
        d="M12 5.6c.5 2.6 1.9 4 4.5 4.5-2.6.5-4 1.9-4.5 4.5-.5-2.6-1.9-4-4.5-4.5 2.6-.5 4-1.9 4.5-4.5Z"
        fill="#FFFFFF"
      />
      <path d="M17.4 14.6c.24 1.25.92 1.93 2.17 2.17-1.25.24-1.93.92-2.17 2.17-.24-1.25-.92-1.93-2.17-2.17 1.25-.24 1.93-.92 2.17-2.17Z" fill="#FFD9C9" />
    </svg>
  );
}
