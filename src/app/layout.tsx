import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "Гриб.TV — симулятор чайного гриба для Twitch и DonationAlerts",
    template: "%s · Гриб.TV",
  },
  description:
    "Живой симулятор чайного гриба (SCOBY) для стримеров: зрители Twitch влияют командами чата, донатеры DonationAlerts — щедрыми эффектами и мутациями. OBS-оверлеи и десктопное приложение.",
  keywords: ["чайный гриб", "комбуча", "SCOBY", "Twitch", "DonationAlerts", "OBS", "симулятор", "интерактив для стрима"],
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ru">
      <body className="min-h-dvh antialiased">
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link
          href="https://fonts.googleapis.com/css2?family=Manrope:wght@400;500;600;700;800&family=Unbounded:wght@500;600;700;800;900&display=swap"
          rel="stylesheet"
        />
        {children}
      </body>
    </html>
  );
}
