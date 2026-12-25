import type { ReactNode } from "react";

// Transparent, chrome-free layout for OBS browser sources / desktop overlay.
export default function OverlayLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <style
        dangerouslySetInnerHTML={{
          __html: `
            html, body { background: transparent !important; background-image: none !important; overflow: hidden; }
            body::after { display: none !important; }
          `,
        }}
      />
      {children}
    </>
  );
}
