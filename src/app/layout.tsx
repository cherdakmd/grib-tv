import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { Manrope, Unbounded } from "next/font/google";
import "./globals.css";

// Self-hosted fonts (next/font) — works offline inside the desktop app.
const unbounded = Unbounded({
  subsets: ["cyrillic", "latin"],
  weight: ["500", "600", "700", "800", "900"],
  variable: "--font-unbounded",
  display: "swap",
});

const manrope = Manrope({
  subsets: ["cyrillic", "latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-manrope",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "Гриб.TV — симулятор чайного гриба для Twitch и DonationAlerts",
    template: "%s · Гриб.TV",
  },
  description:
    "Живой симулятор чайного гриба (SCOBY): зрители Twitch тратят баллы канала на награды, донатеры DonationAlerts — щедрыми эффектами и мутациями. Приложение для стримера с OBS-оверлеями, звуком и анимациями.",
  applicationName: "Гриб.TV",
  keywords: ["чайный гриб", "комбуча", "SCOBY", "Twitch", "DonationAlerts", "OBS", "симулятор", "интерактив для стрима"],
};

export const viewport: Viewport = {
  themeColor: "#241206",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ru" className={`${unbounded.variable} ${manrope.variable}`}>
      <body className="min-h-dvh antialiased">{children}</body>
    </html>
  );
}
