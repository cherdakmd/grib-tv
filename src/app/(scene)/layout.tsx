import type { ReactNode } from "react";

// Chrome-free layout: полноформатный редактор сцены открывается в отдельном окне
// (шапка сайта, подвал и звуковой слой здесь не нужны — они мешают холсту).
export default function SceneLayout({ children }: { children: ReactNode }) {
  return <div className="min-h-dvh bg-[#1b1108]">{children}</div>;
}
