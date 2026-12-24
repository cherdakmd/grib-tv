import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import {
  ArrowRight,
  CheckCircle2,
  Copy,
  Download,
  Eye,
  Keyboard,
  Layers,
  MonitorPlay,
  Radio,
  RefreshCw,
  Settings2,
} from "lucide-react";
import { CopyButton } from "@/components/controls";
import { DonationAlertsMark, TwitchIcon } from "@/components/BrandIcons";

export const metadata: Metadata = { title: "OBS оверлеи" };
export const dynamic = "force-dynamic";

const OVERLAYS = [
  {
    name: "Полный оверлей",
    desc: "Танк гриба, все показатели, живой чат и баннеры донатов. Главная сцена стрима.",
    path: "/overlay",
    size: "1920×1080",
    icon: <MonitorPlay size={22} />,
    accent: "from-tea-500 to-tea-700",
  },
  {
    name: "Только донаты",
    desc: "Прозрачный слой: показывается только при новом донате. Идеален поверх игры.",
    path: "/overlay/alert",
    size: "1920×360",
    icon: <DonationAlertsMark size={22} />,
    accent: "from-donate to-donate-deep",
  },
  {
    name: "Чат",
    desc: "Компактная лента сообщений чата и реакций гриба для боковой панели.",
    path: "/overlay/chat",
    size: "640×900",
    icon: <TwitchIcon size={20} />,
    accent: "from-twitch to-twitch-deep",
  },
  {
    name: "Виджет гриба",
    desc: "Маленькая карточка: банка + 4 показателя. Для углов экрана и вторичных сцен.",
    path: "/overlay/widget",
    size: "480×640",
    icon: <Eye size={22} />,
    accent: "from-leaf to-[#3f6b28]",
  },
];

const STEPS = [
  {
    icon: <Layers size={19} />,
    title: "Добавь источник Browser",
    text: "В OBS: «+» → Media Sources → Browser. Назови источник, например «Гриб — полный оверлей».",
  },
  {
    icon: <Copy size={19} />,
    title: "Вставь URL оверлея",
    text: "Скопируй адрес из карточек ниже и вставь в поле URL. Добавь ?mushroom=<id> или ?theme=light при необходимости.",
  },
  {
    icon: <Settings2 size={19} />,
    title: "Настрой размер",
    text: "Укажи разрешение и FPS (30), отметь «Transparent background» — фон оверлея прозрачный, он ляжет поверх игры.",
  },
  {
    icon: <RefreshCw size={19} />,
    title: "Включи автообновление",
    text: "В свойствах источника: «Refresh browser when scene becomes active». Оверлей опрашивает API каждые 3 секунды.",
  },
];

const HOTKEYS = [
  { keys: "!чай", action: "Подлить чая: +здоровье, +настроение, разбавляет брожение" },
  { keys: "!сахар", action: "Добавить сахар: быстрый скачок брожения" },
  { keys: "!гладить", action: "Погладить: гриб довольный, настроение растёт" },
  { keys: "!поговорить", action: "Болтать: настроение и рост" },
  { keys: "!спой", action: "Спеть: +12 настроения, +рост" },
  { keys: "!трясти", action: "Встряска: брожение вверх, здоровье чуть вниз" },
  { keys: "!имя <имя>", action: "Переименовать гриба прямо из чата" },
];

export default async function ObsPage() {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  const base = `${proto}://${host}`;

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <p className="font-display text-[0.7rem] font-black uppercase tracking-[0.28em] text-tea-500">OBS · Browser Source</p>
      <h1 className="mt-2 font-display text-3xl font-black leading-tight text-tea-950 sm:text-5xl">
        Оверлеи для <span className="text-gradient-tea">OBS Studio</span>
      </h1>
      <p className="mt-3 max-w-2xl text-[0.92rem] font-semibold leading-relaxed text-tea-900/60">
        Гриб живёт прямо в сцене: зрители пишут команды в чат, донаты DonationAlerts запускают эффекты и мутации — а оверлей
        обновляет характеристики и показывает баннеры в реальном времени. Без плагинов: только Browser Source.
      </p>

      {/* overlay cards */}
      <div className="mt-10 grid gap-4 sm:grid-cols-2">
        {OVERLAYS.map((o) => (
          <article
            key={o.path}
            className="grib-card group flex flex-col p-6 transition-all duration-300 hover:-translate-y-1 hover:shadow-soft"
          >
            <div className="flex items-center gap-3.5">
              <span className={`grid h-12 w-12 place-items-center rounded-2xl bg-gradient-to-br text-white shadow-md transition-transform group-hover:scale-110 ${o.accent}`}>
                {o.icon}
              </span>
              <div>
                <h2 className="font-display text-base font-black text-tea-950">{o.name}</h2>
                <p className="text-[0.68rem] font-extrabold uppercase tracking-wider text-tea-800/55">OBS {o.size} · 30 FPS</p>
              </div>
            </div>
            <p className="mt-3.5 flex-1 text-[0.86rem] font-semibold leading-relaxed text-tea-900/65">{o.desc}</p>
            <div className="mt-4 flex items-center gap-2 rounded-xl bg-tea-950 px-3 py-2.5">
              <Radio size={14} className="shrink-0 text-tea-300" />
              <code className="min-w-0 flex-1 truncate font-mono text-[0.72rem] text-tea-100">{base}{o.path}</code>
              <CopyButton text={`${base}${o.path}`} tone="onDark" />
            </div>
          </article>
        ))}
      </div>

      {/* steps */}
      <section className="mt-14">
        <h2 className="font-display text-2xl font-black text-tea-950 sm:text-3xl">Подключение за 2 минуты</h2>
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {STEPS.map((s, i) => (
            <article key={s.title} className="grib-card relative p-5">
              <span className="grid h-11 w-11 place-items-center rounded-2xl bg-tea-500/12 text-tea-700">{s.icon}</span>
              <span className="absolute right-4 top-4 font-display text-3xl font-black text-tea-500/15">{i + 1}</span>
              <h3 className="mt-4 text-[0.92rem] font-extrabold text-tea-950">{s.title}</h3>
              <p className="mt-1.5 text-[0.8rem] font-semibold leading-relaxed text-tea-900/60">{s.text}</p>
            </article>
          ))}
        </div>
      </section>

      {/* hotkeys */}
      <section className="mt-12 grid gap-6 lg:grid-cols-[1.05fr_0.95fr]">
        <div className="grib-card p-6 sm:p-8">
          <h2 className="flex items-center gap-2.5 font-display text-xl font-black text-tea-950">
            <span className="grid h-10 w-10 place-items-center rounded-2xl bg-twitch/12 text-twitch-deep">
              <Keyboard size={19} />
            </span>
            Команды чата, которые видит оверлей
          </h2>
          <ul className="mt-5 flex flex-col gap-2.5">
            {HOTKEYS.map((h) => (
              <li key={h.keys} className="flex items-start gap-3 rounded-xl bg-cream-50/80 px-4 py-3 ring-1 ring-tea-700/10">
                <code className="shrink-0 rounded-lg bg-twitch/12 px-2.5 py-1 font-mono text-[0.78rem] font-black text-twitch-deep">{h.keys}</code>
                <span className="text-[0.82rem] font-bold leading-snug text-tea-900/70">{h.action}</span>
              </li>
            ))}
          </ul>
          <p className="mt-4 text-[0.78rem] font-semibold text-tea-900/55">
            Донаты DonationAlerts усиливают эффекты по сумме: от 1 ₽ — поддержка, 100 ₽ — подача, 300 ₽ — царская подача, 1000 ₽ — мифическая мутация.
          </p>
        </div>

        <div className="flex flex-col gap-4">
          <div className="relative overflow-hidden rounded-[2rem] bg-tea-950 p-7 text-cream-50 shadow-2xl">
            <div className="pointer-events-none absolute -right-14 -top-14 h-52 w-52 rounded-full bg-tea-500/25 blur-3xl" />
            <h2 className="relative font-display text-xl font-black">Десктопное приложение</h2>
            <p className="relative mt-2.5 text-[0.88rem] font-semibold leading-relaxed text-cream-200/70">
              Хочешь всё локально на своём ПК — без сайта? Скачай ГРИБ.TV для Windows / macOS / Linux: встроенный Twitch-бот,
              локальный сервер оверлеев и полный пульт в одном окне.
            </p>
            <Link
              href="/download"
              className="relative mt-6 inline-flex items-center gap-2 rounded-2xl bg-gradient-to-r from-tea-500 to-amber-400 px-6 py-3.5 font-display text-[0.82rem] font-black uppercase tracking-wide text-tea-950 shadow-lg transition hover:brightness-105 active:scale-95"
            >
              <Download size={18} /> Скачать приложение
            </Link>
          </div>

          <div className="grib-card p-6">
            <h2 className="font-display text-lg font-black text-tea-950">Если оверлей пустой</h2>
            <ul className="mt-4 flex flex-col gap-2.5 text-[0.84rem] font-semibold leading-relaxed text-tea-900/65">
              <li className="flex gap-2"><CheckCircle2 size={17} className="mt-0.5 shrink-0 text-leaf" /> Проверь, что <span className="font-mono">{base}/api/health</span> отвечает <span className="font-mono text-leaf">ok</span>.</li>
              <li className="flex gap-2"><CheckCircle2 size={17} className="mt-0.5 shrink-0 text-leaf" /> Убедись, что включён «Transparent background» и источник активен в сцене.</li>
              <li className="flex gap-2"><CheckCircle2 size={17} className="mt-0.5 shrink-0 text-leaf" /> Оверлей опрашивает сервер каждые 3 секунды — новые события появятся сами.</li>
              <li className="flex gap-2"><CheckCircle2 size={17} className="mt-0.5 shrink-0 text-leaf" /> Локальный режим без интернета — в десктопном приложении (порт 8765).</li>
            </ul>
          </div>

          <Link href="/integrations" className="inline-flex items-center gap-2 text-[0.85rem] font-black text-tea-700 transition hover:gap-3 hover:text-tea-600">
            Настроить Twitch и DonationAlerts <ArrowRight size={16} strokeWidth={2.8} />
          </Link>
        </div>
      </section>
    </div>
  );
}
