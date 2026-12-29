import Link from "next/link";
import {
  ArrowRight,
  ChartNoAxesColumnIncreasing,
  Database,
  FlaskConical,
  MessageSquareText,
  MonitorPlay,
  Radio,
  Sparkles,
  Users,
} from "lucide-react";
import Simulator from "@/components/Simulator";
import DonationGoalCard from "@/components/DonationGoalCard";
import SetupBanner from "@/components/SetupBanner";
import Reveal from "@/components/Reveal";
import EffectIcon from "@/components/EffectIcon";
import { DonationAlertsMark, TwitchIcon } from "@/components/BrandIcons";
import { ART_STYLES, DEFAULT_EFFECTS, STAGES, formatAmount } from "@/lib/game";
import { DEFAULT_SPEECH } from "@/lib/speech";
import { getActiveMushroomRow, getSettingsRow, toSettingsDTO } from "@/lib/server";
import { donationStats } from "@/lib/donations-stats";
import { DEFAULT_SOUND } from "@/lib/sound";

const AUDIENCE = [
  {
    key: "twitch",
    icon: <TwitchIcon size={26} />,
    chip: "text-twitch bg-twitch/12 ring-twitch/25",
    title: "Зрителям Twitch",
    text: "Копите баллы канала и выкупайте награды: «подкормить гриб», «промыть SCOBY», «подкислить» — гриб отвечает репликами и растёт. Команд чата больше нет.",
    points: ["Награды за баллы канала", "Зритель решает, что сделать с грибом", "Мгновенная реакция и пузырьки"],
    cta: { href: "#sim", label: "Поиграть в пульте" },
  },
  {
    key: "donate",
    icon: <DonationAlertsMark size={28} />,
    chip: "text-donate-deep bg-donate/10 ring-donate/25",
    title: "Донатерам DonationAlerts",
    text: "Сумма доната выбирает эффект: от тёплой поддержки до мифической мутации с сменой окраски. Чем крупнее сумма — тем богаче звук и ярче анимация.",
    points: ["от 1 ₽ — донат-поддержка", "100 / 300 / 500 ₽ — подачи и пир-комбо", "от 700 ₽ — реанимация, от 1000 ₽ — мутация"],
    cta: { href: "#sim", label: "Отправить донат" },
  },
  {
    key: "streamer",
    icon: <FlaskConical size={26} />,
    chip: "text-tea-700 bg-tea-500/12 ring-tea-500/25",
    title: "Стримеру",
    text: "Студия SCOBY: собери гриб из сосудов, оттенков, взглядов и аксессуаров, выведи его в эфир и настрой эффекты — всё в браузере или в приложении.",
    points: ["Студия: 5 сосудов, узоры, аксессуары", "Сорт чая, характер, девиз на этикетке", "Живой предпросмотр и пресеты"],
    cta: { href: "/mushrooms/new", label: "Открыть студию" },
  },
];

// Цель донатов и топ живут в БД, поэтому страница рендерится на запрос,
// а не на этапе build (в CI базы может не быть вовсе).
export const dynamic = "force-dynamic";

async function loadStats() {
  try {
    return await donationStats(await getSettingsRow());
  } catch {
    return null;
  }
}

export default async function HomePage() {
  const stats = await loadStats();
  // Звук пульта: настройки из базы + стиль активного гриба («auto» тембр).
  // Без базы страница всё равно должна открыться — поэтому в try.
  let sound = DEFAULT_SOUND;
  let speech = DEFAULT_SPEECH;
  let art: string | null = null;
  try {
    const row = await getSettingsRow();
    const settings = toSettingsDTO(row);
    sound = settings.sound;
    speech = settings.speech;
    art = (await getActiveMushroomRow())?.art ?? null;
  } catch {
    /* база ещё не готова — звук останется дефолтным */
  }
  return (
    <>
      {/* ============================================================= HERO */}
      <section className="relative mx-auto max-w-7xl px-4 pt-12 sm:px-6 sm:pt-16">
        <Reveal className="mx-auto max-w-3xl text-center">
          <span className="inline-flex items-center gap-2 rounded-full border border-red-400/30 bg-red-500/10 px-4 py-1.5 text-[0.68rem] font-black uppercase tracking-[0.2em] text-red-600">
            <span className="live-dot h-2 w-2 rounded-full bg-red-500" />
            Интерактив для Twitch-эфира
          </span>
          <h1 className="mt-6 font-display text-[2.05rem] font-black leading-[1.1] tracking-tight text-tea-950 sm:text-6xl">
            Вырасти <span className="text-gradient-tea">чайный гриб</span> вместе со зрителями
          </h1>
          <p className="mx-auto mt-5 max-w-2xl text-[0.95rem] font-semibold leading-relaxed text-tea-900/65 sm:text-lg">
            Живой симулятор SCOBY для зрителей Twitch и донатеров DonationAlerts. Зритель тратит{" "}
            <span className="whitespace-nowrap rounded-md bg-twitch/10 px-1.5 py-0.5 font-mono text-[0.92em] font-extrabold text-twitch-deep">
              баллы канала
            </span>{" "}
            на награду или отправляет{" "}
            <span className="whitespace-nowrap rounded-md bg-donate/10 px-1.5 py-0.5 font-mono text-[0.92em] font-extrabold text-donate-deep">
              донат
            </span>{" "}
            — гриб реагирует, звучит и растёт. Собери гриб в студии SCOBY и настрой эффекты — или включи готовый мастер настройки.
          </p>
          <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <a
              href="#sim"
              className="group inline-flex w-full items-center justify-center gap-2.5 rounded-2xl bg-gradient-to-r from-tea-600 via-tea-500 to-tea-400 px-7 py-4 font-display text-[0.85rem] font-black uppercase tracking-wide text-white shadow-[0_24px_60px_-20px_rgba(151,83,22,0.95)] transition hover:brightness-105 active:scale-[0.99] sm:w-auto"
            >
              <Sparkles size={18} />
              Открыть пульт симулятора
              <ArrowRight size={18} className="transition-transform group-hover:translate-x-1" />
            </a>
            <Link
              href="/register"
              className="inline-flex w-full items-center justify-center gap-2 rounded-2xl border-2 border-tea-950/15 bg-white/70 px-7 py-[14px] font-display text-[0.85rem] font-black uppercase tracking-wide text-tea-950 backdrop-blur transition hover:border-tea-950/40 hover:bg-white active:scale-[0.99] sm:w-auto"
            >
              Создать аккаунт
            </Link>
          </div>

          <div className="mt-10 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {/* Цифры берутся из каталогов движка, а не вписаны руками:
                добавили эффект или стадию — счётчик на главной не отстанет. */}
            {[
              { icon: <Sparkles size={16} />, value: String(DEFAULT_EFFECTS.length), label: "эффектов влияния" },
              { icon: <ChartNoAxesColumnIncreasing size={16} />, value: String(STAGES.length), label: "стадий эволюции" },
              { icon: <Radio size={16} />, value: "4 c", label: "обновление пульта" },
              { icon: <Database size={16} />, value: String(Object.keys(ART_STYLES).length), label: "стилей банки" },
            ].map((s) => (
              <div key={s.label} className="grib-card flex items-center gap-2.5 px-4 py-3 text-left">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-tea-500/12 text-tea-700">{s.icon}</span>
                <span>
                  <span className="block font-display text-base font-black leading-none text-tea-950">{s.value}</span>
                  <span className="mt-1 block text-[0.66rem] font-extrabold uppercase tracking-wide text-tea-800/55">{s.label}</span>
                </span>
              </div>
            ))}
          </div>
        </Reveal>
      </section>

      <SetupBanner />

      {/* ========================================================= SIMULATOR */}
      <Simulator sound={sound} speech={speech} art={art} />

      {/* ================================================= DONATION GOAL / TOPS */}
      {stats && (
        <section id="goal" className="mx-auto mt-10 max-w-7xl scroll-mt-24 px-4 sm:px-6">
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)]">
            <DonationGoalCard stats={stats} />
            <div className="grib-card flex flex-col justify-center gap-2 p-5">
              <p className="font-display text-[1.02rem] font-black text-tea-950">Как гриб становится токсичным</p>
              <p className="text-[0.8rem] font-semibold leading-relaxed text-tea-900/70">
                Если гриб не кормить и не гладить больше 3 часов, закваска киснет: растёт токсичность, падает настроение,
                а реплики становятся язвительными. Спасают кнопки{" "}
                <span className="font-extrabold text-tea-950">«Промыть гриб»</span> и{" "}
                <span className="font-extrabold text-tea-950">«Помириться с грибом»</span> в пульте, а также
                донат-реанимация от 700 ₽. Следите за шкалой токсичности в пульте — она всегда на виду.
              </p>
            </div>
          </div>
        </section>
      )}

      {/* ====================================================== HOW IT WORKS */}
      <section className="mx-auto mt-24 max-w-7xl px-4 sm:px-6">
        <Reveal className="mx-auto max-w-2xl text-center">
          <span className="field-label !text-[0.72rem]">Как это работает</span>
          <h2 className="font-display text-3xl font-black leading-tight text-tea-950 sm:text-4xl">
            Три способа <span className="text-gradient-tea">повлиять на гриб</span>
          </h2>
          <p className="mt-4 text-[0.95rem] font-semibold text-tea-900/60">
            Один живой SCOBY в эфире и три аудитории, у каждой — свой пульт воздействия.
          </p>
        </Reveal>

        <div className="mt-10 grid gap-5 md:grid-cols-3">
          {AUDIENCE.map((a, i) => (
            <Reveal key={a.key} delay={i * 110}>
              <article className="grib-card group flex h-full flex-col p-6 transition-transform duration-300 hover:-translate-y-1.5">
                <span className={`grid h-14 w-14 place-items-center rounded-2xl ring-1 ${a.chip}`}>{a.icon}</span>
                <h3 className="mt-5 font-display text-lg font-extrabold text-tea-950">{a.title}</h3>
                <p className="mt-2.5 text-[0.88rem] font-semibold leading-relaxed text-tea-900/65">{a.text}</p>
                <ul className="mt-4 flex flex-col gap-2">
                  {a.points.map((p) => (
                    <li key={p} className="flex items-start gap-2 text-[0.8rem] font-bold text-tea-800/80">
                      <span className="mt-0.5 grid h-4.5 w-4.5 shrink-0 place-items-center rounded-full bg-leaf/15 text-leaf">
                        <ArrowRight size={11} strokeWidth={3} />
                      </span>
                      {p}
                    </li>
                  ))}
                </ul>
                <a
                  href={a.cta.href}
                  className="mt-6 inline-flex items-center gap-1.5 pt-2 text-[0.82rem] font-black text-tea-700 transition hover:gap-2.5 hover:text-tea-600"
                >
                  {a.cta.label} <ArrowRight size={15} strokeWidth={2.8} />
                </a>
              </article>
            </Reveal>
          ))}
        </div>
      </section>

      {/* ================================================= EFFECTS SHOWCASE */}
      <section className="mx-auto mt-24 max-w-7xl px-4 sm:px-6">
        <Reveal className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-end">
          <div className="max-w-xl">
            <span className="field-label !text-[0.72rem]">Каталог воздействий</span>
            <h2 className="font-display text-3xl font-black leading-tight text-tea-950 sm:text-4xl">
              Что можно сделать <span className="text-gradient-tea">с грибом</span>
            </h2>
          </div>
          <Link
            href="/effects"
            className="inline-flex items-center gap-2 rounded-full border-2 border-tea-950/15 bg-white/70 px-5 py-2.5 text-[0.82rem] font-black text-tea-950 transition hover:border-tea-950/40 active:scale-95"
          >
            Настроить эффекты <ArrowRight size={16} />
          </Link>
        </Reveal>

        <div className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {DEFAULT_EFFECTS.map((e, i) => (
            <Reveal key={e.code} delay={(i % 5) * 70}>
              <article className="group flex h-full flex-col rounded-3xl border border-tea-700/10 bg-white/75 p-4 shadow-card backdrop-blur transition-all duration-300 hover:-translate-y-1 hover:border-tea-400/50 hover:shadow-soft">
                <div className="flex items-center justify-between">
                  <span
                    className={`grid h-11 w-11 place-items-center rounded-2xl text-white shadow-md transition-transform duration-300 group-hover:scale-110 group-hover:-rotate-6 ${
                      e.source === "donation"
                        ? "bg-gradient-to-br from-donate to-donate-deep"
                        : "bg-gradient-to-br from-tea-400 to-tea-600"
                    }`}
                  >
                    <EffectIcon name={e.icon} size={20} />
                  </span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[0.58rem] font-black uppercase tracking-wider ring-1 ${
                      e.source === "donation" ? "bg-donate/10 text-donate-deep ring-donate/25" : "bg-twitch/10 text-twitch-deep ring-twitch/20"
                    }`}
                  >
                    {e.source === "donation" ? (e.minAmount > 1 ? `от ${formatAmount(e.minAmount)}` : "донат") : "пульт"}
                  </span>
                </div>
                <h3 className="mt-3 text-[0.86rem] font-extrabold leading-tight text-tea-950">{e.label}</h3>
                <p className="mt-1 line-clamp-3 text-[0.7rem] font-semibold leading-snug text-tea-900/55">{e.description}</p>
              </article>
            </Reveal>
          ))}
        </div>
      </section>

      {/* ====================================================== INTEGRATIONS */}
      <section className="mx-auto mt-24 grid max-w-7xl gap-5 px-4 sm:px-6 lg:grid-cols-2">
        <Reveal>
          <article className="relative h-full overflow-hidden rounded-[2rem] bg-gradient-to-br from-[#5b21b6] via-twitch-deep to-[#2a1065] p-7 text-white shadow-[0_40px_90px_-40px_rgba(109,40,217,0.8)] sm:p-9">
            <div className="pointer-events-none absolute -right-16 -top-16 h-64 w-64 rounded-full bg-white/10 blur-2xl" />
            <TwitchIcon size={40} className="relative text-white" />
            <h2 className="relative mt-5 font-display text-2xl font-black leading-tight sm:text-3xl">Баллы канала</h2>
            <p className="relative mt-3 max-w-md text-[0.9rem] font-semibold leading-relaxed text-white/75">
              Подключите Twitch — и гриб станет наградой за баллы: зритель выкупает «подкормить гриб» или «подкислить», а
              EventSub-колбэк{" "}
              <span className="font-mono text-[0.82em] text-[#d9c8ff]">/api/integrations/twitch/event</span> и опрос наград
              применяют эффект за секунды. Команд чата нет — только деньги и баллы.
            </p>
            <div className="relative mt-6 flex flex-wrap gap-3">
              <Link
                href="/integrations"
                className="inline-flex items-center gap-2 rounded-2xl bg-white px-5 py-3 font-display text-[0.8rem] font-black uppercase tracking-wide text-twitch-deep transition hover:bg-[#f1eaff] active:scale-95"
              >
                <MessageSquareText size={17} /> Настройки Twitch
              </Link>
              <span className="inline-flex items-center gap-2 rounded-2xl bg-white/10 px-5 py-3 text-[0.8rem] font-extrabold ring-1 ring-white/20">
                <Users size={16} /> Награды за баллы
              </span>
            </div>
          </article>
        </Reveal>

        <Reveal delay={120}>
          <article className="relative h-full overflow-hidden rounded-[2rem] bg-gradient-to-br from-[#ff7a4d] via-donate to-[#c22e08] p-7 text-white shadow-[0_40px_90px_-40px_rgba(255,90,44,0.8)] sm:p-9">
            <div className="pointer-events-none absolute -left-16 -bottom-16 h-64 w-64 rounded-full bg-yellow-200/20 blur-2xl" />
            <DonationAlertsMark size={44} />
            <h2 className="relative mt-5 font-display text-2xl font-black leading-tight sm:text-3xl">Принимай донаты DonationAlerts</h2>
            <p className="relative mt-3 max-w-md text-[0.9rem] font-semibold leading-relaxed text-white/85">
              Вебхук <span className="font-mono text-[0.82em] text-[#ffe3d8]">/api/webhooks/donationalerts</span> понимает
              официальный формат алерта и Centrifugo-обёртку, дедуплицирует события по id доната и применяет эффект по сумме.
              Тестовый донат можно отправить прямо из пульта.
            </p>
            <div className="relative mt-6 flex flex-wrap gap-3">
              <Link
                href="/integrations"
                className="inline-flex items-center gap-2 rounded-2xl bg-white px-5 py-3 font-display text-[0.8rem] font-black uppercase tracking-wide text-donate-deep transition hover:bg-[#fff1eb] active:scale-95"
              >
                <Radio size={17} /> Вебхуки и тесты
              </Link>
              <span className="inline-flex items-center gap-2 rounded-2xl bg-white/15 px-5 py-3 text-[0.8rem] font-extrabold ring-1 ring-white/25">
                <Database size={16} /> Донаты в базе
              </span>
            </div>
          </article>
        </Reveal>
      </section>

      {/* ================================================= OBS + DESKTOP APP */}
      <section className="mx-auto mt-24 max-w-7xl px-4 sm:px-6">
        <Reveal className="mx-auto max-w-2xl text-center">
          <span className="field-label !text-[0.72rem]">Не только сайт</span>
          <h2 className="font-display text-3xl font-black leading-tight text-tea-950 sm:text-4xl">
            <span className="text-gradient-tea">OBS-оверлеи</span> и приложение для ПК
          </h2>
          <p className="mt-4 text-[0.95rem] font-semibold text-tea-900/60">
            Гриб живёт поверх вашего стрима в OBS, а весь пульт стримера ставится на компьютер как обычная программа —
            с иконкой в трее, локальным сервером и автонастройкой базы.
          </p>
        </Reveal>

        <div className="mt-10 grid gap-5 lg:grid-cols-2">
          <Reveal>
            <article className="relative flex h-full flex-col overflow-hidden rounded-[2rem] border border-tea-700/10 bg-white/80 p-7 shadow-card backdrop-blur">
              <span className="grid h-14 w-14 place-items-center rounded-2xl bg-gradient-to-br from-tea-400 to-tea-600 text-white shadow-md">
                <MonitorPlay size={26} />
              </span>
              <h3 className="mt-5 font-display text-xl font-black text-tea-950">Прозрачный виджет для OBS</h3>
              <p className="mt-2.5 text-[0.88rem] font-semibold leading-relaxed text-tea-900/65">
                Источник «Браузер» в OBS открывает страницу <span className="font-mono text-[0.86em]">/overlay</span> — фон
                прозрачный, а сцена собирается в студии оверлея: банка, характеристики, лента событий, цель эфира и крупные
                алерты донатов. Правки в редакторе OBS подхватывает сам.
              </p>
              <div className="mt-4 rounded-2xl bg-tea-950 p-4 font-mono text-[0.7rem] leading-relaxed text-[#ffe9c2]">
                {"http://localhost:3789/overlay?jar=1&stats=1&chat=1&alerts=1&pos=br&scale=100"}
              </div>
              <div className="mt-5 flex flex-wrap gap-2.5">
                <Link
                  href="/integrations#obs"
                  className="inline-flex items-center gap-2 rounded-2xl bg-tea-950 px-5 py-3 font-display text-[0.78rem] font-black uppercase tracking-wide text-cream-50 transition hover:bg-tea-800 active:scale-95"
                >
                  Готовые пресеты <ArrowRight size={16} strokeWidth={2.8} />
                </Link>
                <a
                  href="/overlay?jar=1&name=1&badge=1&stats=1&chat=0&alerts=1&pos=br&scale=100"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-2 rounded-2xl border-2 border-tea-950/15 bg-white/70 px-5 py-[10px] font-display text-[0.78rem] font-black uppercase tracking-wide text-tea-950 transition hover:border-tea-950/40 active:scale-95"
                >
                  Открыть оверлей
                </a>
              </div>
            </article>
          </Reveal>

          <Reveal delay={110}>
            <article className="relative flex h-full flex-col overflow-hidden rounded-[2rem] border border-tea-950/50 bg-gradient-to-br from-[#43290f] via-[#2c1908] to-[#140a03] p-7 text-cream-100 shadow-[0_40px_90px_-40px_rgba(36,18,6,0.9)]">
              <div className="pointer-events-none absolute -right-16 -bottom-16 h-56 w-56 rounded-full bg-tea-400/20 blur-3xl" />
              <span className="grid h-14 w-14 place-items-center rounded-2xl bg-white/10 text-white ring-1 ring-white/20">
                <MonitorPlay size={26} />
              </span>
              <h3 className="mt-5 font-display text-xl font-black">Приложение Гриб.TV для ПК</h3>
              <p className="mt-2.5 text-[0.88rem] font-semibold leading-relaxed text-cream-200/75">
                Electron-приложение со встроенным сервером и встроенной базой данных: запускает всё локально, живёт в
                системном трее, показывает оверлей поверх окон для проверки и копирует OBS-ссылку одним кликом. Ничего
                настраивать не нужно — таблицы и демо-гриб создаются сами при первом запуске.
              </p>
              <ul className="mt-4 flex flex-col gap-2 text-[0.82rem] font-bold text-cream-200/80">
                <li>• Иконка в трее: пульт, оверлей, копирование ссылки для OBS</li>
                <li>• Полноэкранный предпросмотр оверлея поверх всех окон</li>
                <li>• Сборки: Windows (portable exe / NSIS), Linux (AppImage, deb), macOS (DMG)</li>
              </ul>
              <pre className="mt-5 overflow-x-auto rounded-2xl bg-black/40 p-4 font-mono text-[0.7rem] leading-relaxed text-[#ffe9c2] ring-1 ring-white/10">
                {"npm run build && npm run desktop:prepare\ncd desktop && npm install\nnpm start        # запуск приложения\nnpm run dist     # сборка установщика"}
              </pre>
              <div className="mt-5 flex flex-wrap items-center gap-2.5">
                <Link
                  href="/download"
                  className="inline-flex items-center gap-2 rounded-2xl bg-gradient-to-r from-tea-500 via-tea-400 to-amber-300 px-5 py-3 font-display text-[0.78rem] font-black uppercase tracking-wide text-tea-950 shadow-[0_18px_44px_-16px_rgba(224,169,78,0.8)] transition hover:brightness-105 active:scale-95"
                >
                  Скачать приложение <ArrowRight size={16} strokeWidth={2.8} />
                </Link>
                <span className="text-[0.74rem] font-semibold text-cream-200/55">
                  Windows · macOS · Linux — установщики на странице загрузки
                </span>
              </div>
            </article>
          </Reveal>
        </div>
      </section>

      {/* ============================================================== CTA */}
      <section className="mx-auto mt-24 max-w-7xl px-4 sm:px-6">
        <Reveal>
          <div className="relative overflow-hidden rounded-[2.5rem] bg-tea-950 px-6 py-14 text-center shadow-2xl sm:px-12 sm:py-20">
            <div className="pointer-events-none absolute left-1/2 top-0 h-72 w-[42rem] -translate-x-1/2 rounded-full bg-tea-500/25 blur-3xl" />
            <div className="pointer-events-none absolute -bottom-24 left-10 h-64 w-64 rounded-full bg-twitch/20 blur-3xl" />
            <div className="relative">
              <p className="font-display text-[0.72rem] font-black uppercase tracking-[0.3em] text-tea-300">твой эфир · твои правила</p>
              <h2 className="mx-auto mt-4 max-w-2xl font-display text-3xl font-black leading-[1.12] text-cream-50 sm:text-5xl">
                Готов вырастить <span className="text-gradient-light">легендарный гриб?</span>
              </h2>
              <p className="mx-auto mt-5 max-w-xl text-[0.95rem] font-semibold text-cream-200/70">
                Аккаунт нужен только для управления грибами и эффектами. Зрители могут влиять на симулятор сразу — без регистрации.
              </p>
              <div className="mt-9 flex flex-col items-center justify-center gap-3 sm:flex-row">
                <Link
                  href="/register"
                  className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-tea-500 via-tea-400 to-amber-300 px-8 py-4 font-display text-[0.85rem] font-black uppercase tracking-wide text-tea-950 shadow-[0_24px_60px_-18px_rgba(224,169,78,0.8)] transition hover:brightness-105 active:scale-[0.99] sm:w-auto"
                >
                  Создать аккаунт <ArrowRight size={18} strokeWidth={2.8} />
                </Link>
                <Link
                  href="/login"
                  className="inline-flex w-full items-center justify-center gap-2 rounded-2xl border-2 border-white/20 bg-white/[0.06] px-8 py-[14px] font-display text-[0.85rem] font-black uppercase tracking-wide text-cream-50 transition hover:border-white/40 hover:bg-white/10 active:scale-[0.99] sm:w-auto"
                >
                  Демо-вход
                </Link>
              </div>
            </div>
          </div>
        </Reveal>
      </section>
    </>
  );
}
