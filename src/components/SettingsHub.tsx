"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  Bot,
  ChevronDown,
  Coins,
  Download,
  Gauge,
  Layers,
  Mic,
  MonitorPlay,
  Palette,
  Plug,
  Settings2,
  ShieldCheck,
  Sparkles,
  Volume2,
} from "lucide-react";
import { cn } from "@/lib/game";
import { DEFAULT_OVERLAY, overlayQuery, type OverlayConfig } from "@/lib/overlay";
import type { SoundSettings } from "@/lib/sound";
import { DEFAULT_SPEECH, type SpeechSettings } from "@/lib/speech";
import SoundStudio from "./SoundStudio";
import VoiceCard from "./VoiceCard";

// ===========================================================================
// SettingsHub — единая страница «Настройки».
//
// Всё, что раньше было разбросано по десяти пунктам меню, собрано здесь:
// слева — разделы, справа — подпункты в спойлерах (details/summary). Верхняя
// панель от этого короче, а настройки не теряются: их видно по разделам, а не
// по случайным ссылкам в шапке.
// ===========================================================================

type SectionId = "sound" | "voice" | "overlay" | "integrations" | "pet" | "data" | "account";

const SECTIONS: Array<{ id: SectionId; label: string; hint: string; icon: React.ReactNode }> = [
  { id: "sound", label: "Звук", hint: "Громкость, тембр, микшер и сигналы событий", icon: <Volume2 size={16} /> },
  { id: "voice", label: "Голос и реплики", hint: "Нейросетевые голоса Piper, свои фразы и профили", icon: <Mic size={16} /> },
  { id: "overlay", label: "Оверлей и OBS", hint: "Редактор блоков и ссылки для эфира", icon: <MonitorPlay size={16} /> },
  { id: "integrations", label: "Интеграции", hint: "Twitch, донаты, баллы канала, Telegram", icon: <Plug size={16} /> },
  { id: "pet", label: "Питомец", hint: "Внешность, гардероб, журнал, цели, статистика", icon: <Palette size={16} /> },
  { id: "data", label: "Данные и приложение", hint: "Бэкап, версия, десктоп, здоровье сервера", icon: <Download size={16} /> },
  { id: "account", label: "Аккаунт и тариф", hint: "Профиль, план, выход", icon: <ShieldCheck size={16} /> },
];

/** Спойлер: заголовок с подсказкой + содержимое. */
function Spoiler({
  title,
  hint,
  icon,
  open,
  children,
}: {
  title: string;
  hint?: string;
  icon?: React.ReactNode;
  open?: boolean;
  children: React.ReactNode;
}) {
  return (
    <details className="group rounded-2xl border border-tea-700/12 bg-white/60 shadow-[0_10px_30px_-24px_rgba(36,18,6,0.6)]" open={open}>
      <summary className="flex cursor-pointer list-none items-center gap-2.5 px-4 py-3 [&::-webkit-details-marker]:hidden">
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-tea-950/[0.06] text-tea-700">{icon ?? <Settings2 size={15} />}</span>
        <span className="min-w-0 flex-1">
          <span className="block text-[0.9rem] font-black text-tea-950">{title}</span>
          {hint && <span className="block text-[0.72rem] font-semibold leading-snug text-tea-900/50">{hint}</span>}
        </span>
        <ChevronDown size={16} className="shrink-0 text-tea-800/40 transition-transform group-open:rotate-180" />
      </summary>
      <div className="border-t border-tea-700/10 px-4 py-4">{children}</div>
    </details>
  );
}

function LinkRow({ href, title, hint }: { href: string; title: string; hint: string }) {
  return (
    <Link
      href={href}
      className="flex items-center gap-2 rounded-xl border border-tea-700/12 bg-cream-50/70 px-3 py-2.5 transition hover:border-tea-400 hover:bg-white"
    >
      <span className="min-w-0 flex-1">
        <span className="block text-[0.84rem] font-extrabold text-tea-950">{title}</span>
        <span className="block text-[0.72rem] font-semibold leading-snug text-tea-900/50">{hint}</span>
      </span>
      <ArrowUpRight size={15} className="shrink-0 text-tea-600" />
    </Link>
  );
}

const OBS_LINKS: Array<{ id: string; label: string; hint: string; config: Partial<OverlayConfig> }> = [
  {
    id: "jar",
    label: "Гриб в углу эфира",
    hint: "Банка, имя и объём — ничего лишнего",
    config: { jar: true, name: true, badge: true, jarGauge: true, stats: false, chat: false, alerts: false, goals: false, sound: false },
  },
  {
    id: "full",
    label: "Полный эфир",
    hint: "Банка, шкалы, лента, донаты и звук",
    config: { jar: true, name: true, badge: true, stats: true, chat: true, alerts: true, sound: true },
  },
  {
    id: "sound",
    label: "Только звук и голос",
    hint: "Невидимый источник: сигналы и синтез речи",
    config: { jar: false, name: false, badge: false, stats: false, chat: false, alerts: false, goals: false, sound: true, voice: true },
  },
];

export default function SettingsHub({
  sound,
  speech,
  replica,
  authed,
  userLabel,
  plan,
}: {
  sound: SoundSettings;
  speech: SpeechSettings;
  replica: string;
  authed: boolean;
  userLabel: string | null;
  plan: string;
}) {
  const [active, setActive] = useState<SectionId>("sound");

  const linkFor = (patch: Partial<OverlayConfig>) => {
    const query = overlayQuery({ ...DEFAULT_OVERLAY, ...patch });
    return `/overlay${query ? `?${query}` : ""}`;
  };

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,15rem)_minmax(0,1fr)] lg:items-start">
      {/* ------------------------------- РАЗДЕЛЫ ------------------------------- */}
      <nav className="lg:sticky lg:top-24" aria-label="Разделы настроек">
        <div className="flex gap-1.5 overflow-x-auto rounded-2xl border border-tea-700/12 bg-white/70 p-1.5 lg:flex-col lg:overflow-visible">
          {SECTIONS.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => {
                setActive(s.id);
                document.getElementById(`settings-${s.id}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
              }}
              aria-current={active === s.id ? "true" : undefined}
              className={cn(
                "flex shrink-0 items-center gap-2 rounded-xl px-3 py-2 text-left text-[0.82rem] font-extrabold transition lg:w-full",
                active === s.id ? "bg-tea-950 text-cream-50" : "text-tea-900/70 hover:bg-tea-950/5",
              )}
            >
              <span className={cn("shrink-0", active === s.id ? "text-cream-100" : "text-tea-600")}>{s.icon}</span>
              <span className="min-w-0">
                <span className="block truncate">{s.label}</span>
                <span className={cn("hidden text-[0.66rem] font-semibold leading-snug lg:block", active === s.id ? "text-cream-100/60" : "text-tea-900/40")}>
                  {s.hint}
                </span>
              </span>
            </button>
          ))}
        </div>
      </nav>

      {/* ------------------------------ СОДЕРЖИМОЕ ------------------------------ */}
      <div className="flex min-w-0 flex-col gap-6">
        {/* ------------------------------- ЗВУК ------------------------------- */}
        <section id="settings-sound" className="scroll-mt-24">
          <h2 className="flex items-center gap-2 font-display text-lg font-black text-tea-950">
            <Volume2 size={18} className="text-tea-600" /> Звук
          </h2>
          <p className="mt-1 text-[0.8rem] font-semibold leading-relaxed text-tea-900/55">
            Всё звучание банки: общая громкость, громкость каждой группы, тембр, сигналы и своя раскладка. Настройки
            общие для пульта, страниц и OBS.
          </p>
          <div className="mt-3 flex flex-col gap-2.5">
            <Spoiler title="Громкость, тембр, микшер и свои сигналы" hint="25 сигналов, 7 тембров, зал, стерео, даккинг" icon={<Volume2 size={15} />} open>
              <SoundStudio initial={sound} overlayHref={linkFor({ sound: true })} />
              <div className="mt-3">
                <LinkRow
                  href="/settings#settings-voice"
                  title="Голос гриба — в разделе «Голос и реплики»"
                  hint="Piper, свои фразы, болталки и профили живут там, чтобы не дублировать одну и ту же карточку"
                />
              </div>
            </Spoiler>
            <Spoiler title="Звук в OBS" hint="Громкость и тембр прямо в источнике" icon={<MonitorPlay size={15} />}>
              <p className="text-[0.8rem] font-semibold leading-relaxed text-tea-900/60">
                В OBS звук включается параметрами ссылки, а громкость и привязки берутся из этой страницы:
              </p>
              <ul className="mt-2 flex flex-col gap-1 text-[0.78rem] font-semibold text-tea-900/70">
                <li><code className="rounded bg-tea-950/[0.06] px-1.5 py-0.5 font-mono text-[0.74rem]">sound=1</code> — включить сигналы;</li>
                <li><code className="rounded bg-tea-950/[0.06] px-1.5 py-0.5 font-mono text-[0.74rem]">vol=70</code> — своя громкость;</li>
                <li><code className="rounded bg-tea-950/[0.06] px-1.5 py-0.5 font-mono text-[0.74rem]">pack=pixel</code> — свой тембр;</li>
                <li><code className="rounded bg-tea-950/[0.06] px-1.5 py-0.5 font-mono text-[0.74rem]">rev=60</code> — зал (реверб);</li>
                <li><code className="rounded bg-tea-950/[0.06] px-1.5 py-0.5 font-mono text-[0.74rem]">stereo=off</code> — моно;</li>
                <li><code className="rounded bg-tea-950/[0.06] px-1.5 py-0.5 font-mono text-[0.74rem]">duck=on</code> — приглушать под голос;</li>
                <li><code className="rounded bg-tea-950/[0.06] px-1.5 py-0.5 font-mono text-[0.74rem]">alertCue=coin</code> — звук только для донат-всплывашки.</li>
              </ul>
              <p className="mt-2 text-[0.74rem] font-semibold text-tea-900/50">
                В свойствах источника включите «Управление звуком через OBS», иначе звук играет, но не попадает в запись.
              </p>
            </Spoiler>
          </div>
        </section>

        {/* ------------------------------- ГОЛОС ------------------------------- */}
        <section id="settings-voice" className="scroll-mt-24">
          <h2 className="flex items-center gap-2 font-display text-lg font-black text-tea-950">
            <Mic size={18} className="text-tea-600" /> Голос и реплики
          </h2>
          <p className="mt-1 text-[0.8rem] font-semibold leading-relaxed text-tea-900/55">
            Нейросетевые голоса Piper: ставятся из каталога одной кнопкой или из файла `.onnx` + `.onnx.json`,
            считаются на этом компьютере — без интернета во время эфира. Второй вариант — системный Web Speech.
            Здесь же свои фразы на события, свои болталки и профили голоса.
          </p>
          <div className="mt-3">
            <Spoiler title="Движок, голос, свои реплики и профили" hint="Piper (нейросеть) + Web Speech, без интернета" icon={<Mic size={15} />} open>
              <VoiceCard initial={speech ?? DEFAULT_SPEECH} replica={replica} />
            </Spoiler>
          </div>
        </section>

        {/* ------------------------------ ОВЕРЛЕЙ ------------------------------ */}
        <section id="settings-overlay" className="scroll-mt-24">
          <h2 className="flex items-center gap-2 font-display text-lg font-black text-tea-950">
            <MonitorPlay size={18} className="text-tea-600" /> Оверлей и OBS
          </h2>
          <p className="mt-1 text-[0.8rem] font-semibold leading-relaxed text-tea-900/55">
            Виджет собран из шести блоков — у каждого свой угол, размер, шрифт и цвета. Готовые ссылки ниже, тонкая
            настройка — в редакторе.
          </p>
          <div className="mt-3 flex flex-col gap-2.5">
            <Spoiler title="Редактор и пресеты" hint="Банка, инфо-полоски, шкалы, сбор средств, донаты, лента" icon={<Layers size={15} />} open>
              <LinkRow href="/overlay-studio" title="Открыть редактор оверлея" hint="Живой предпросмотр, вкладки по блокам, демо-донат, пресеты" />
              <div className="mt-2 grid gap-1.5 sm:grid-cols-2">
                <LinkRow href="/settings#settings-overlay" title="Сбор средств" hint="Полоса или кольцо, процент и награда — блок «Сбор средств» в редакторе" />
                <LinkRow href="/goals" title="Название и сумма цели" hint="Страница «Цели эфира»: что собираем и зачем" />
              </div>
            </Spoiler>
            <Spoiler title="Готовые ссылки для OBS" hint="Скопируйте и вставьте в источник «Браузер»" icon={<MonitorPlay size={15} />}>
              <div className="flex flex-col gap-1.5">
                {OBS_LINKS.map((l) => (
                  <div key={l.id} className="rounded-xl border border-tea-700/12 bg-cream-50/70 px-3 py-2">
                    <p className="text-[0.82rem] font-extrabold text-tea-950">{l.label}</p>
                    <p className="text-[0.7rem] font-semibold text-tea-900/50">{l.hint}</p>
                    <code className="mt-1 block break-all font-mono text-[0.66rem] text-tea-800/70">{linkFor(l.config)}</code>
                  </div>
                ))}
              </div>
              <p className="mt-2 text-[0.74rem] font-semibold leading-relaxed text-tea-900/50">
                В OBS: «Источники» → «+» → «Браузер», ширина 1920, высота 1080. Для прозрачности оставьте фон
                «Прозрачный» (по умолчанию).
              </p>
            </Spoiler>
          </div>
        </section>

        {/* ---------------------------- ИНТЕГРАЦИИ ---------------------------- */}
        <section id="settings-integrations" className="scroll-mt-24">
          <h2 className="flex items-center gap-2 font-display text-lg font-black text-tea-950">
            <Plug size={18} className="text-tea-600" /> Интеграции
          </h2>
          <p className="mt-1 text-[0.8rem] font-semibold leading-relaxed text-tea-900/55">
            Зритель влияет только донатом или наградой за баллы канала. Команды чата в приложении не работают — чат не
            читается.
          </p>
          <div className="mt-3 flex flex-col gap-2.5">
            <Spoiler title="Twitch и награды за баллы" hint="OAuth по коду, награды создаются сами" icon={<Bot size={15} />} open>
              <LinkRow href="/integrations#twitch" title="Подключение Twitch" hint="Client ID, Device Code Flow, права channel:manage:redemptions" />
              <div className="mt-2">
                <LinkRow href="/integrations#rewards" title="Награды за баллы канала" hint="Список наград, синхронизация с Helix, EventSub-колбэки" />
              </div>
            </Spoiler>
            <Spoiler title="Донаты" hint="DonationAlerts или универсальный вебхук" icon={<Coins size={15} />}>
              <LinkRow href="/integrations#donations" title="DonationAlerts" hint="OAuth, автосинхронизация, пороги эффектов по сумме" />
              <div className="mt-2">
                <LinkRow href="/integrations#webhooks" title="Универсальный вебхук" hint="Для любого сервиса донатов: токен и пример запроса" />
              </div>
            </Spoiler>
            <Spoiler title="Уведомления в Telegram" hint="Стадии, вылупление, болезни" icon={<Sparkles size={15} />}>
              <LinkRow href="/integrations#telegram" title="Telegram-бот" hint="Токен @BotFather и chat id, кнопка «Отправить тест»" />
            </Spoiler>
            <Spoiler title="Диагностика" hint="Проверить всю цепочку одним нажатием" icon={<Gauge size={15} />}>
              <LinkRow href="/integrations#doctor" title="Проверить всё" hint="Токен, права, донаты, баллы канала и журнал — где рвётся" />
            </Spoiler>
          </div>
        </section>

        {/* ------------------------------ ПИТОМЕЦ ------------------------------ */}
        <section id="settings-pet" className="scroll-mt-24">
          <h2 className="flex items-center gap-2 font-display text-lg font-black text-tea-950">
            <Palette size={18} className="text-tea-600" /> Питомец
          </h2>
          <div className="mt-3 grid gap-1.5 sm:grid-cols-2">
            <LinkRow href="/mushrooms" title="Мои грибы" hint="Список, активный гриб, создание нового" />
            <LinkRow href="/look" title="Гардероб и коллекция" hint="43 предмета: шляпки, наряды, стёкла, реплики" />
            <LinkRow href="/mushrooms/new" title="Студия SCOBY" hint="Имя, чай, стиль графики, форма банки, шкалы" />
            <LinkRow href="/history" title="Журнал воздействий" hint="Кто что сделал и что изменилось" />
            <LinkRow href="/goals" title="Цели эфира" hint="Сбор средств с прогрессом и наградой" />
            <LinkRow href="/stats" title="Статистика" hint="Рост, донаты, няньки, недельная сводка" />
          </div>
        </section>

        {/* ------------------------------- ДАННЫЕ ------------------------------- */}
        <section id="settings-data" className="scroll-mt-24">
          <h2 className="flex items-center gap-2 font-display text-lg font-black text-tea-950">
            <Download size={18} className="text-tea-600" /> Данные и приложение
          </h2>
          <div className="mt-3 flex flex-col gap-2.5">
            <Spoiler title="Резервная копия" hint="JSON-копия базы: скачать и восстановить" icon={<ShieldCheck size={15} />}>
              <LinkRow href="/integrations#backup" title="Бэкап и восстановление" hint="«Скачать копию» и восстановление со словом ВОССТАНОВИТЬ" />
              <p className="mt-2 text-[0.74rem] font-semibold leading-relaxed text-tea-900/50">
                Облачные сохранения с историей и восстановлением в разработке — план в{" "}
                <code className="font-mono">docs/CLOUD.md</code>.
              </p>
            </Spoiler>
            <Spoiler title="Десктоп-приложение и мастер" hint="Установщики и пошаговая настройка" icon={<Download size={15} />}>
              <LinkRow href="/download" title="Скачать приложение" hint="Windows, Linux, macOS — установщики с GitHub Releases" />
              <div className="mt-2">
                <LinkRow href="/setup" title="Мастер настройки" hint="Аккаунт → гриб → баллы канала → донаты → OBS" />
              </div>
            </Spoiler>
            <Spoiler title="Сервер и версия" hint="Healthcheck и версия приложения" icon={<Gauge size={15} />}>
              <p className="text-[0.78rem] font-semibold text-tea-900/60">
                Проверка живости: <Link href="/api/health" className="font-extrabold text-tea-700 hover:text-tea-500">/api/health</Link>
              </p>
              <p className="mt-1 text-[0.74rem] font-semibold text-tea-900/50">
                Версия приложения указана в подвале сайта и в «Гриб.TV → О программе» десктоп-версии.
              </p>
            </Spoiler>
          </div>
        </section>

        {/* ------------------------------- АККАУНТ ------------------------------- */}
        <section id="settings-account" className="scroll-mt-24">
          <h2 className="flex items-center gap-2 font-display text-lg font-black text-tea-950">
            <ShieldCheck size={18} className="text-tea-600" /> Аккаунт и тариф
          </h2>
          <div className="mt-3 rounded-2xl border border-tea-700/12 bg-white/60 p-4">
            <p className="text-[0.86rem] font-extrabold text-tea-950">
              {authed ? userLabel ?? "Вы вошли" : "Гость"}
            </p>
            <p className="mt-1 text-[0.76rem] font-semibold leading-relaxed text-tea-900/55">
              Тариф: <b>{plan === "pro" ? "Pro" : plan === "studio" ? "Studio" : "Бесплатный"}</b>. Механика игры — рост,
              забота, болезни, донаты и баллы — бесплатна всегда; платными будут только дополнительные облачные слоты,
              сезонная косметика и премиальные голоса. Оплата пока не подключена.
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {authed ? (
                <span className="inline-flex items-center gap-1.5 rounded-xl bg-leaf/12 px-3 py-1.5 text-[0.74rem] font-extrabold text-[#3f6b28]">
                  <ShieldCheck size={13} /> Сессия активна
                </span>
              ) : (
                <>
                  <Link href="/login" className="rounded-xl bg-tea-950 px-3.5 py-2 text-[0.78rem] font-extrabold text-cream-50 transition hover:bg-tea-800">
                    Войти
                  </Link>
                  <Link href="/register" className="rounded-xl border border-tea-700/20 bg-white px-3.5 py-2 text-[0.78rem] font-extrabold text-tea-800 transition hover:border-tea-400">
                    Создать аккаунт
                  </Link>
                </>
              )}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
