import type { Metadata } from "next";
import Link from "next/link";
import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import {
  Apple,
  ArrowRight,
  Bot,
  Download,
  GitBranch,
  Monitor,
  MonitorPlay,
  Package,
  Server,
  ShieldCheck,
  Terminal,
  WifiOff,
} from "lucide-react";
import { CopyButton } from "@/components/controls";

export const metadata: Metadata = { title: "Скачать приложение" };
export const dynamic = "force-dynamic";

const DOWNLOADS_DIR = path.join(process.cwd(), "public", "downloads");
const DESKTOP_DIR = path.join(process.cwd(), "desktop");

function appVersion(): string {
  try {
    const pkg = JSON.parse(readFileSync(path.join(DESKTOP_DIR, "package.json"), "utf8")) as { version?: string };
    return pkg.version ?? "1.0.0";
  } catch {
    return "1.0.0";
  }
}

type LocalFile = { name: string; href: string; size: string };

function localFile(name: string): LocalFile | null {
  const full = path.join(DOWNLOADS_DIR, name);
  if (!existsSync(full)) return null;
  const mb = Math.round(statSync(full).size / 1024 / 1024);
  return { name, href: `/downloads/${name}`, size: `${mb} МБ` };
}

function checksums(): string | null {
  const full = path.join(DOWNLOADS_DIR, "SHA256SUMS.txt");
  return existsSync(full) ? readFileSync(full, "utf8") : null;
}

export default function DownloadPage() {
  const version = appVersion();
  // DESKTOP_RELEASES_URL=https://github.com/OWNER/REPO/releases (any trailing /latest is ignored)
  const releasesUrl = process.env.DESKTOP_RELEASES_URL || "";
  const releasesBase = releasesUrl.replace(/\/latest\/?$/, "").replace(/\/$/, "");
  const releaseAsset = (name: string) => `${releasesBase}/latest/download/${name}`;
  const linuxAppImage = localFile(`GribTV-${version}-linux.AppImage`);
  const linuxDeb = localFile(`GribTV-${version}-linux.deb`);
  const sums = checksums();

  const platforms = [
    {
      name: "Windows",
      note: "Windows 10 / 11, 64-bit. Установщик с ярлыками и мастером установки, а также portable-версия без установки.",
      icon: <Monitor size={26} />,
      accent: "from-tea-500 to-tea-700",
      primary: releasesBase
        ? { label: "Скачать установщик .exe", href: releaseAsset(`GribTV-Setup-${version}.exe`) }
        : null,
      extra: releasesUrl ? "Portable-версия (без установки) — на той же странице релиза." : "Установщик собирается в GitHub Actions при публикации тега версии.",
    },
    {
      name: "macOS",
      note: "macOS 12+, Apple Silicon и Intel. Открой .dmg и перетащи ГРИБ.TV в «Программы».",
      icon: <Apple size={26} />,
      accent: "from-[#5b21b6] to-twitch-deep",
      primary: releasesBase ? { label: "Скачать .dmg (Intel / Apple Silicon)", href: `${releasesBase}/latest` } : null,
      extra: "При первом запуске: правый клик → «Открыть» (сборка без платного сертификата Apple).",
    },
    {
      name: "Linux",
      note: "x64. AppImage не требует установки: сделай файл исполняемым и запусти. .deb — для Debian / Ubuntu.",
      icon: <Terminal size={26} />,
      accent: "from-leaf to-[#3f6b28]",
      primary: linuxAppImage
        ? { label: `Скачать AppImage · ${linuxAppImage.size}`, href: linuxAppImage.href }
        : releasesBase
          ? { label: "Скачать AppImage", href: releaseAsset(`GribTV-${version}-linux.AppImage`) }
          : null,
      extra: linuxDeb ? `Также доступен .deb (${linuxDeb.size}).` : "",
    },
  ];

  const features = [
    { icon: <Bot size={20} />, title: "Встроенный Twitch-бот", text: "Подключается к каналу через IRC и сам обрабатывает команды чата — без внешних сервисов и вебхуков." },
    { icon: <Server size={20} />, title: "Локальный сервер оверлеев", text: "Запускает http://127.0.0.1:8765 с теми же оверлеями, что и веб-версия. В OBS указываешь локальный адрес." },
    { icon: <WifiOff size={20} />, title: "Работает офлайн", text: "Своя база на ПК, собственный движок симуляции. Интернет нужен только для Twitch и DonationAlerts." },
    { icon: <ShieldCheck size={20} />, title: "Данные только у тебя", text: "Грибы, эффекты и журнал хранятся в профиле пользователя на ПК. Сервер не видит настройки эфира." },
  ];

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <p className="font-display text-[0.7rem] font-black uppercase tracking-[0.28em] text-tea-500">Десктопное приложение · v{version}</p>
      <h1 className="mt-2 max-w-3xl font-display text-3xl font-black leading-tight text-tea-950 sm:text-5xl">
        ГРИБ.TV для <span className="text-gradient-tea">твоего ПК</span> — вместо сайта
      </h1>
      <p className="mt-4 max-w-2xl text-[0.95rem] font-semibold leading-relaxed text-tea-900/60">
        Отдельное приложение для стримера: пульт управления, Twitch-бот, локальные OBS-оверлеи и синхронизация DonationAlerts
        в одном окне. Скачай установщик для своей системы и запусти — ничего настраивать на сервере не нужно.
      </p>

      {/* platform cards */}
      <div className="mt-10 grid gap-4 md:grid-cols-3">
        {platforms.map((p) => (
          <article key={p.name} className="grib-card flex flex-col p-6 transition-all duration-300 hover:-translate-y-1 hover:shadow-soft">
            <span className={`grid h-14 w-14 place-items-center rounded-2xl bg-gradient-to-br text-white shadow-md ${p.accent}`}>{p.icon}</span>
            <h2 className="mt-4 font-display text-lg font-black text-tea-950">{p.name}</h2>
            <p className="mt-2 text-[0.86rem] font-semibold leading-relaxed text-tea-900/65">{p.note}</p>
            {p.extra && <p className="mt-2 text-[0.76rem] font-bold leading-relaxed text-tea-800/50">{p.extra}</p>}
            <div className="mt-auto pt-5">
              {p.primary ? (
                <a
                  href={p.primary.href}
                  target={p.primary.href.startsWith("/") ? undefined : "_blank"}
                  rel="noreferrer"
                  className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-tea-950 px-5 py-3 font-display text-[0.8rem] font-black uppercase tracking-wide text-cream-50 transition hover:bg-tea-800 active:scale-95"
                >
                  <Download size={17} /> {p.primary.label}
                </a>
              ) : (
                <span className="inline-flex w-full cursor-not-allowed items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-tea-700/25 px-5 py-3 text-[0.8rem] font-black text-tea-800/50">
                  <Package size={16} /> Скоро в релизе
                </span>
              )}
            </div>
          </article>
        ))}
      </div>

      {linuxAppImage && (
        <section className="grib-card mt-6 p-6 sm:p-7">
          <h2 className="font-display text-lg font-black text-tea-950">Установка на Linux</h2>
          <pre className="mt-4 overflow-auto rounded-2xl bg-tea-950 p-4 font-mono text-[0.74rem] leading-relaxed text-[#b9f0c8]">{`chmod +x ${linuxAppImage.name}
./${linuxAppImage.name}                # запуск без установки
# или для Debian/Ubuntu:
sudo apt install ./${linuxDeb?.name ?? `GribTV-${version}-linux.deb`}`}</pre>
          {sums && (
            <div className="mt-4 flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-[0.72rem] font-black uppercase tracking-[0.14em] text-tea-700">Контрольные суммы SHA-256</p>
                <pre className="mt-2 overflow-auto rounded-xl bg-cream-100 p-3 font-mono text-[0.68rem] text-tea-900/70">{sums}</pre>
              </div>
              <CopyButton text={sums} />
            </div>
          )}
        </section>
      )}

      {/* features */}
      <section className="mt-14 grid gap-4 sm:grid-cols-2">
        {features.map((f) => (
          <article key={f.title} className="grib-card flex gap-4 p-6 transition-transform duration-300 hover:-translate-y-1">
            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-tea-500/12 text-tea-700">{f.icon}</span>
            <div>
              <h3 className="font-display text-[0.98rem] font-extrabold text-tea-950">{f.title}</h3>
              <p className="mt-1.5 text-[0.86rem] font-semibold leading-relaxed text-tea-900/60">{f.text}</p>
            </div>
          </article>
        ))}
      </section>

      {/* how to start */}
      <section className="mt-12 grid gap-6 lg:grid-cols-[1.05fr_0.95fr]">
        <div className="grib-card p-6 sm:p-8">
          <h2 className="flex items-center gap-2.5 font-display text-xl font-black text-tea-950">
            <span className="grid h-10 w-10 place-items-center rounded-2xl bg-tea-500/12 text-tea-700">
              <Package size={19} />
            </span>
            Первый запуск за 3 шага
          </h2>
          <ol className="mt-5 flex flex-col gap-3">
            {[
              "Установи приложение и запусти «ГРИБ.TV». Откроется пульт, а локальный сервер стартует на порту 8765.",
              "Во вкладке «Интеграции» подключи Twitch-канал и DonationAlerts (client ID, секрет и код авторизации).",
              "В OBS добавь Browser Source с адресом http://127.0.0.1:8765/overlay — готово, гриб в эфире.",
            ].map((step, i) => (
              <li key={step} className="flex gap-3 rounded-xl bg-cream-50/80 px-4 py-3 ring-1 ring-tea-700/10">
                <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-tea-600 font-display text-[0.78rem] font-black text-white">{i + 1}</span>
                <span className="text-[0.88rem] font-bold leading-relaxed text-tea-900/75">{step}</span>
              </li>
            ))}
          </ol>
        </div>

        <div className="flex flex-col gap-4">
          <div className="relative overflow-hidden rounded-[2rem] bg-gradient-to-br from-[#5b21b6] via-twitch-deep to-[#2a1065] p-7 text-white shadow-soft">
            <div className="pointer-events-none absolute -right-14 -top-14 h-52 w-52 rounded-full bg-white/10 blur-2xl" />
            <h2 className="relative flex items-center gap-2 font-display text-xl font-black">
              <MonitorPlay size={22} /> OBS в локальном режиме
            </h2>
            <p className="relative mt-3 text-[0.88rem] font-semibold leading-relaxed text-white/80">
              Оверлеи работают без интернета и сайта: <span className="font-mono text-[0.86em] text-[#d9c8ff]">http://127.0.0.1:8765/overlay</span>, а
              также <span className="font-mono text-[0.86em] text-[#d9c8ff]">/overlay/alert</span>, <span className="font-mono text-[0.86em] text-[#d9c8ff]">/overlay/chat</span> и{" "}
              <span className="font-mono text-[0.86em] text-[#d9c8ff]">/overlay/widget</span>.
            </p>
            <Link
              href="/obs"
              className="relative mt-6 inline-flex items-center gap-2 rounded-2xl bg-white px-5 py-3 font-display text-[0.8rem] font-black uppercase tracking-wide text-twitch-deep transition hover:bg-[#f1eaff] active:scale-95"
            >
              Инструкция по OBS <ArrowRight size={16} />
            </Link>
          </div>

          <div className="grib-card p-6">
            <h2 className="flex items-center gap-2 font-display text-lg font-black text-tea-950">
              <GitBranch size={20} /> Сборка из исходников
            </h2>
            <p className="mt-2.5 text-[0.86rem] font-semibold leading-relaxed text-tea-900/60">
              Папка <span className="font-mono text-tea-700">desktop/</span> — Electron + Node.js. Установщики Windows и macOS собирает
              GitHub Actions при публикации тега <span className="font-mono text-tea-700">v{version}</span>.
            </p>
            <pre className="mt-4 overflow-auto rounded-2xl bg-tea-950 p-4 font-mono text-[0.72rem] leading-relaxed text-[#b9f0c8]">{`cd desktop
npm install
npm start                 # запуск в режиме разработки
npm run dist:linux        # AppImage + deb (на Linux)`}</pre>
          </div>
        </div>
      </section>

      <p className="mt-10 flex items-center justify-center gap-2 text-center text-[0.78rem] font-bold text-tea-900/50">
        <Monitor size={14} /> Приложение не подписано коммерческим сертификатом: Windows SmartScreen может показать предупреждение — нажмите «Подробнее» → «Выполнить в любом случае».
      </p>
      <p className="mt-2 flex items-center justify-center gap-2 text-center text-[0.72rem] font-bold text-tea-900/40">
        <Apple size={13} /> <span>Версия {version} · MIT</span>
      </p>
    </div>
  );
}
