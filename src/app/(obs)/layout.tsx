import type { Metadata } from "next";
import type { ReactNode } from "react";

// OBS Browser Source layout: no header/footer, fully transparent background
// so the overlay composites cleanly over the game/stream scene.
export const metadata: Metadata = {
  title: "OBS Overlay",
  robots: { index: false, follow: false },
};

export default function ObsLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <style>{`html, body { background: transparent !important; } body::after { display: none !important; }`}</style>
      <div className="h-dvh w-full overflow-hidden bg-transparent text-cream-50">{children}</div>
    </>
  );
}
