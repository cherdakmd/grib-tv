import Link from "next/link";
import { DonationAlertsMark, TwitchIcon } from "./BrandIcons";
import Logo from "./Logo";

const COLUMNS: Array<{ title: string; links: Array<{ href: string; label: string }> }> = [
  {
    title: "Пульт",
    links: [
      { href: "/", label: "Симулятор эфира" },
      { href: "/mushrooms", label: "Мои грибы" },
      { href: "/mushrooms/new", label: "Вырастить гриб" },
      { href: "/effects", label: "Каталог эффектов" },
    ],
  },
  {
    title: "Данные",
    links: [
      { href: "/history", label: "Журнал воздействий" },
      { href: "/integrations", label: "Twitch + DonationAlerts" },
      { href: "/login", label: "Войти" },
      { href: "/register", label: "Регистрация" },
    ],
  },
  {
    title: "Эфир",
    links: [
      { href: "/obs", label: "OBS оверлеи" },
      { href: "/overlay", label: "Полный оверлей" },
      { href: "/overlay/alert", label: "Донат-алерт" },
      { href: "/download", label: "Десктопное приложение" },
    ],
  },
  {
    title: "API и вебхуки",
    links: [
      { href: "/api/webhooks/donationalerts", label: "DA webhook endpoint" },
      { href: "/api/integrations/twitch/event", label: "Twitch EventSub endpoint" },
      { href: "/api/health", label: "Health check" },
    ],
  },
];

export default function SiteFooter() {
  return (
    <footer className="relative z-[2] mt-20 overflow-hidden bg-tea-950 text-cream-100">
      <div className="pointer-events-none absolute -left-32 -top-32 h-96 w-96 rounded-full bg-tea-500/20 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-40 -right-24 h-96 w-96 rounded-full bg-twitch/20 blur-3xl" />

      <div className="relative mx-auto grid max-w-7xl gap-10 px-4 py-14 sm:px-6 md:grid-cols-[1.5fr_1fr_1fr_1.2fr]">
        <div>
          <Logo light />
          <p className="mt-4 max-w-xs text-[0.86rem] font-semibold leading-relaxed text-cream-200/70">
            Живой симулятор чайного гриба (SCOBY) для стримеров: зрители Twitch влияют командами чата, а донатеры
            DonationAlerts запускают щедрые эффекты и мутации.
          </p>
          <div className="mt-5 flex flex-wrap gap-2">
            <span className="inline-flex items-center gap-2 rounded-full bg-white/[0.08] px-3 py-1.5 text-[0.72rem] font-extrabold ring-1 ring-white/10">
              <TwitchIcon size={15} className="text-[#c9b2ff]" /> Twitch Chat
            </span>
            <span className="inline-flex items-center gap-2 rounded-full bg-white/[0.08] px-3 py-1.5 text-[0.72rem] font-extrabold ring-1 ring-white/10">
              <DonationAlertsMark size={16} /> DonationAlerts
            </span>
            <span className="inline-flex items-center gap-2 rounded-full bg-white/[0.08] px-3 py-1.5 text-[0.72rem] font-extrabold ring-1 ring-white/10">
              🫧 PostgreSQL
            </span>
          </div>
        </div>

        {COLUMNS.map((col) => (
          <nav key={col.title} aria-label={col.title}>
            <h3 className="font-display text-[0.72rem] font-black uppercase tracking-[0.2em] text-tea-300">{col.title}</h3>
            <ul className="mt-4 flex flex-col gap-2.5">
              {col.links.map((l) => (
                <li key={l.label}>
                  <Link
                    href={l.href}
                    className="text-[0.86rem] font-bold text-cream-200/70 transition hover:pl-1 hover:text-cream-50"
                  >
                    {l.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        ))}
      </div>

      <div className="relative border-t border-white/10">
        <div className="mx-auto flex max-w-7xl flex-col gap-1.5 px-4 py-5 text-[0.72rem] font-semibold text-cream-200/50 sm:flex-row sm:items-center sm:px-6">
          <p>© {new Date().getFullYear()} Гриб.TV — выращено с буль-любовью к SCOBY.</p>
          <p className="sm:ml-auto">Фанатский проект. Не аффилирован с Twitch Interactive, Inc. и DonationAlerts.</p>
        </div>
      </div>
    </footer>
  );
}
