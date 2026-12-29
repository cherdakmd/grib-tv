"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  Bot,
  Check,
  ChevronDown,
  Coins,
  Copy,
  Download,
  Gauge,
  HeartHandshake,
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
import type { SoundSettings } from "@/lib/sound";
import { DEFAULT_SPEECH, type SpeechSettings } from "@/lib/speech";
import SoundStudio from "./SoundStudio";
import VoiceCard from "./VoiceCard";
import InteractivityCard, { type MemoryFriend } from "./InteractivityCard";

// ===========================================================================
// SettingsHub — единая страница «Настройки».
//
// Всё, что раньше было разбросано по десяти пунктам меню, собрано здесь:
// слева — разделы, справа — подпункты в спойлерах (details/summary). Верхняя
// панель от этого короче, а настройки не теряются: их видно по разделам, а не
// по случайным ссылкам в шапке.
// ===========================================================================

type SectionId = "sound" | "voice" | "interactive" | "overlay" | "integrations" | "pet" | "data" | "account";

const SECTIONS: Array<{ id: SectionId; label: string; hint: string; icon: React.ReactNode }> = [
  { id: "sound", label: "Звук", hint: "Готовые пресеты, громкость, тембр и сигналы", icon: <Volume2 size={16} /> },
  { id: "voice", label: "Голос и реплики", hint: "Вкладка «Просто»: кто, когда и что говорит", icon: <Mic size={16} /> },
  { id: "interactive", label: "Интерактив и память", hint: "Личные приветствия, память зрителей, болтовня", icon: <HeartHandshake size={16} /> },
  { id: "overlay", label: "Оверлей и OBS", hint: "Одна постоянная ссылка и редактор сцен", icon: <MonitorPlay size={16} /> },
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

/** Кусок кода в подсказке: одинаково выглядит в любом спойлере. */
function Code({ children }: { children: React.ReactNode }) {
  return <code className="rounded bg-tea-950/[0.06] px-1.5 py-0.5 font-mono text-[0.72rem]">{children}</code>;
}

/** Постоянная ссылка для OBS: origin подставляем на клиенте, чтобы не ловить hydration mismatch. */
function ObsLinkBox() {
  const [url, setUrl] = useState("/overlay");
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    setUrl(`${window.location.origin}/overlay`);
  }, []);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      /* буфер обмена недоступен — ссылку видно и можно выделить вручную */
    }
  };
  return (
    <div className="rounded-2xl border-2 border-tea-500/40 bg-gradient-to-br from-cream-50 to-white p-4">
      <p className="font-display text-[0.95rem] font-black text-tea-950">Одна ссылка навсегда</p>
      <p className="mt-1 text-[0.76rem] font-semibold leading-relaxed text-tea-900/60">
        Вставьте её в OBS один раз — источник «Браузер». Сцены и правки переключаются в редакторе, а OBS подхватывает их
        мгновенно (поток событий) и на всякий случай сверяется раз в 10 секунд. Адрес в OBS менять больше не нужно.
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl bg-tea-950 px-3.5 py-2.5">
        <code className="min-w-0 flex-1 break-all font-mono text-[0.76rem] font-bold text-[#ffe9c2]">{url}</code>
        <button
          type="button"
          onClick={() => void copy()}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-gradient-to-r from-tea-500 to-tea-400 px-3 py-1.5 text-[0.72rem] font-black uppercase tracking-wide text-tea-950 transition hover:brightness-105 active:scale-95"
        >
          {copied ? <Check size={13} /> : <Copy size={13} />}
          {copied ? "Скопировано" : "Копировать"}
        </button>
      </div>
      <ul className="mt-3 flex flex-col gap-1 text-[0.74rem] font-semibold text-tea-900/65">
        <li>• Размер источника: 1920×1080 для 16:9 или 1080×1920 для 9:16 — формат берётся из активной сцены.</li>
        <li>• Фон — «Прозрачный». Для звука включите «Управление звуком через OBS» в свойствах источника.</li>
        <li>
          • Нужен только звук и голос без картинки? В редакторе сцены выключите видимые блоки, а на вкладке «Звук и
          голос» оставьте «Звук событий» и «Голос гриба».
        </li>
      </ul>
    </div>
  );
}

export default function SettingsHub({
  sound,
  speech,
  replica,
  authed,
  userLabel,
  plan,
  friends = [],
  memoryTotal = 0,
  mushroomId = null,
  mushroomName = "гриб",
}: {
  sound: SoundSettings;
  speech: SpeechSettings;
  replica: string;
  authed: boolean;
  userLabel: string | null;
  plan: string;
  friends?: MemoryFriend[];
  memoryTotal?: number;
  mushroomId?: string | null;
  mushroomName?: string;
}) {
  const [active, setActive] = useState<SectionId>("sound");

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
            Всё звучание банки по шагам: готовый пресет в один клик → общая громкость → что именно звучит (группы и
            сигналы) → свои звуки. Настройки общие для пульта, страниц и OBS и применяются там мгновенно.
          </p>
          <div className="mt-3 flex flex-col gap-2.5">
            <Spoiler title="Быстрые пресеты, громкость, тембр и свои сигналы" hint="Начните с пресета: «Тихий эфир», «Стандарт», «Праздничный» или «Только донаты»" icon={<Volume2 size={15} />} open>
              <SoundStudio initial={sound} overlayHref="/overlay" />
              <div className="mt-3">
                <LinkRow
                  href="/settings#settings-voice"
                  title="Голос гриба — в разделе «Голос и реплики»"
                  hint="Piper, свои фразы, болталки и профили живут там, чтобы не дублировать одну и ту же карточку"
                />
              </div>
            </Spoiler>
            <Spoiler title="Звук в OBS — по шагам" hint="Одна ссылка, галочки в сцене, мгновенное применение" icon={<MonitorPlay size={15} />}>
              <ol className="flex list-decimal flex-col gap-1.5 pl-4 text-[0.8rem] font-semibold leading-relaxed text-tea-900/70">
                <li>
                  В OBS источник «Браузер» открывает постоянную ссылку <Code>/overlay</Code> — ту же, что и картинка.
                </li>
                <li>
                  В <Link href="/overlay-studio" className="font-extrabold text-tea-700 underline underline-offset-2">редакторе сцены</Link> откройте вкладку
                  «Звук и голос» и включите «Звук событий» и «Голос гриба». Там же можно переопределить громкость, тембр и
                  голос только для OBS.
                </li>
                <li>
                  Громкость, группы и раскладка сигналов берутся с этой страницы. Поменяли ползунок — OBS применил сразу,
                  без перезагрузки источника.
                </li>
                <li>
                  В свойствах источника включите «Управление звуком через OBS», иначе звук играет, но не попадает в запись.
                </li>
              </ol>
              <details className="mt-3 rounded-xl border border-tea-700/12 bg-cream-50/60 px-3 py-2">
                <summary className="cursor-pointer text-[0.74rem] font-extrabold text-tea-800/70">
                  Параметры ссылки для разовой отладки (обычно не нужны)
                </summary>
                <ul className="mt-2 flex flex-col gap-1 text-[0.74rem] font-semibold text-tea-900/65">
                  <li><Code>sound=1</Code> — включить сигналы поверх сцены;</li>
                  <li><Code>vol=70</Code> — своя громкость; <Code>pack=pixel</Code> — тембр; <Code>rev=60</Code> — зал;</li>
                  <li><Code>stereo=off</Code> — моно; <Code>duck=on</Code> — приглушать под голос;</li>
                  <li><Code>alertCue=coin</Code> — свой звук только для донат-всплывашки.</li>
                </ul>
              </details>
            </Spoiler>
          </div>
        </section>

        {/* ------------------------------- ГОЛОС ------------------------------- */}
        <section id="settings-voice" className="scroll-mt-24">
          <h2 className="flex items-center gap-2 font-display text-lg font-black text-tea-950">
            <Mic size={18} className="text-tea-600" /> Голос и реплики
          </h2>
          <p className="mt-1 text-[0.8rem] font-semibold leading-relaxed text-tea-900/55">
            Начните с вкладки <b>«Просто»</b>: три шага — кто говорит (голос и кнопка «Послушать»), когда говорит
            (события, болтовня, ИИ) и кого узнаёт (личные приветствия). Для тонкой настройки рядом — голоса Piper,
            свои реплики, ИИ-реплики и профили. Нейросетевые голоса Piper считаются на этом компьютере — без интернета
            во время эфира.
          </p>
          <div className="mt-3">
            <Spoiler title="Простой режим, голоса, реплики, ИИ и профили" hint="Вкладка «Просто» → «Голоса» → «Свои реплики» → «ИИ-реплики» → «Профили голоса»" icon={<Mic size={15} />} open>
              <VoiceCard initial={speech ?? DEFAULT_SPEECH} replica={replica} />
            </Spoiler>
          </div>
        </section>

        {/* --------------------------- ИНТЕРАКТИВ И ПАМЯТЬ --------------------------- */}
        <section id="settings-interactive" className="scroll-mt-24">
          <h2 className="flex items-center gap-2 font-display text-lg font-black text-tea-950">
            <HeartHandshake size={18} className="text-tea-600" /> Интерактив и память
          </h2>
          <p className="mt-1 text-[0.8rem] font-semibold leading-relaxed text-tea-900/55">
            Кого гриб помнит, с кем здоровается лично и как часто болтает сам. Эти же переключатели есть во вкладке
            «Просто» у голоса — здесь они собраны вместе с витриной зрителей.
          </p>
          <div className="mt-3">
            <Spoiler title="Личные приветствия, память зрителей и болтовня" hint="Новички, вернувшиеся, главный любимец — и кто уже в памяти гриба" icon={<HeartHandshake size={15} />} open>
              <InteractivityCard
                initial={speech ?? DEFAULT_SPEECH}
                friends={friends}
                totalTracked={memoryTotal}
                authed={authed}
                mushroomId={mushroomId}
                mushroomName={mushroomName}
              />
            </Spoiler>
          </div>
        </section>

        {/* ------------------------------ ОВЕРЛЕЙ ------------------------------ */}
        <section id="settings-overlay" className="scroll-mt-24">
          <h2 className="flex items-center gap-2 font-display text-lg font-black text-tea-950">
            <MonitorPlay size={18} className="text-tea-600" /> Оверлей и OBS
          </h2>
          <p className="mt-1 text-[0.8rem] font-semibold leading-relaxed text-tea-900/55">
            Виджет собран из шести блоков — у каждого свой угол, размер, шрифт и цвета. Ссылка для OBS одна и не меняется,
            а сцены и правки применяются в эфире сразу после сохранения в редакторе.
          </p>
          <div className="mt-3 flex flex-col gap-2.5">
            <Spoiler title="Редактор и пресеты" hint="Банка, инфо-полоски, шкалы, сбор средств, донаты, лента" icon={<Layers size={15} />} open>
              <LinkRow href="/overlay-studio" title="Открыть редактор оверлея" hint="Живой предпросмотр, вкладки по блокам, демо-донат, пресеты" />
              <div className="mt-2 grid gap-1.5 sm:grid-cols-2">
                <LinkRow href="/settings#settings-overlay" title="Сбор средств" hint="Полоса или кольцо, процент и награда — блок «Сбор средств» в редакторе" />
                <LinkRow href="/goals" title="Название и сумма цели" hint="Страница «Цели эфира»: что собираем и зачем" />
              </div>
            </Spoiler>
            <Spoiler title="Ссылка для OBS — одна и навсегда" hint="Вставили один раз: сцены и правки доезжают до эфира мгновенно" icon={<MonitorPlay size={15} />} open>
              <ObsLinkBox />
              <p className="mt-2 text-[0.74rem] font-semibold leading-relaxed text-tea-900/50">
                Сцены («Классика», «Полный эфир», «Донат-шоу», портреты 9:16 и свои) переключаются во вкладке «Сцены»
                редактора — адрес источника в OBS при этом не меняется.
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
