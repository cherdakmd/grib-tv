import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Database, Download, GitBranch, Laptop, Monitor, PackageOpen, ShieldCheck, Terminal } from "lucide-react";
import DownloadHint, { type HintFile } from "@/components/DownloadHint";
import { CopyButton } from "@/components/controls";
import { fetchLatestRelease, formatBytes, readDownloadManifest } from "@/lib/downloads";

export const metadata: Metadata = { title: "Скачать приложение" };

// Готовые установщики публикует release-workflow по тегу vX.Y.Z.
const RELEASES_URL = "https://github.com/cherdakmd/grib-tv/releases/latest";
export const dynamic = "force-dynamic";

/** Одна строка списка загрузок: локальный файл из downloads/ или ассет GitHub Releases. */
type DownloadRow = {
  file: string;
  platform: "windows" | "macos" | "linux" | "other";
  kind: string;
  arch: string;
  size: number;
  href: string;
  sha256?: string;
};

const PLATFORMS: Array<{
  id: "windows" | "macos" | "linux";
  title: string;
  icon: React.ReactNode;
  note: string;
  buildCmd: string;
}> = [
  {
    id: "windows",
    title: "Windows 10 / 11",
    icon: <Monitor size={22} />,
    note: "Установщик GribTV-Setup-… (ярлыки, деинсталлятор, запуск после установки) и портативный GribTV-Portable-… без установки. Не подписаны: SmartScreen → «Подробнее» → «Выполнить в любом случае».",
    buildCmd: "cd desktop && npm run dist:win",
  },
  {
    id: "macos",
    title: "macOS 12+",
    icon: <Laptop size={22} />,
    note: "DMG-образ (x64 и Apple Silicon). Сборка выполняется на macOS: electron-builder не умеет кросс-собирать DMG.",
    buildCmd: "cd desktop && npm run dist:mac",
  },
  {
    id: "linux",
    title: "Linux",
    icon: <Terminal size={22} />,
    note: "AppImage (портативный запуск), .deb для Debian/Ubuntu/Mint и .rpm для Fedora/RHEL/openSUSE.",
    buildCmd: "cd desktop && npm run dist:linux",
  },
];

function FileRow({ f }: { f: DownloadRow }) {
  return (
    <div className="rounded-2xl border border-tea-700/12 bg-cream-50/80 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="min-w-0 flex-1">
          <p className="truncate font-mono text-[0.8rem] font-extrabold text-tea-950">{f.file}</p>
          <p className="mt-0.5 text-[0.72rem] font-semibold text-tea-900/55">
            {f.kind} · {f.arch} · {formatBytes(f.size)}
          </p>
        </div>
        <a
          href={f.href}
          target={f.href.startsWith("http") ? "_blank" : undefined}
          rel={f.href.startsWith("http") ? "noreferrer" : undefined}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-gradient-to-r from-tea-600 to-tea-400 px-4 py-2.5 text-[0.78rem] font-black uppercase tracking-wide text-white shadow-[0_12px_28px_-14px_rgba(151,83,22,0.9)] transition hover:brightness-105 active:scale-95"
        >
          <Download size={15} /> Скачать
        </a>
      </div>
      {f.sha256 ? (
        <div className="mt-2.5 flex items-center gap-2 rounded-xl bg-tea-950/[0.05] px-3 py-1.5">
          <span className="shrink-0 text-[0.62rem] font-black uppercase tracking-wider text-tea-700/70">sha256</span>
          <code className="min-w-0 flex-1 truncate font-mono text-[0.68rem] text-tea-800">{f.sha256}</code>
          <CopyButton text={f.sha256}>Копировать хэш</CopyButton>
        </div>
      ) : (
        <p className="mt-2 text-[0.68rem] font-semibold text-tea-900/45">
          Файл открывается на GitHub Releases — там же лежат контрольные суммы и заметки о версии.
        </p>
      )}
    </div>
  );
}

export default async function DownloadPage() {
  const manifest = readDownloadManifest();
  const localFiles = manifest?.files ?? [];
  // Локальные файлы (если сайт собрали с downloads/) важнее; иначе показываем
  // ассеты последнего GitHub Release — страница перестаёт быть пустой.
  const release = localFiles.length === 0 ? await fetchLatestRelease() : null;
  const rows: DownloadRow[] =
    localFiles.length > 0
      ? localFiles.map((f) => ({ ...f, href: `/api/download/${encodeURIComponent(f.file)}` }))
      : (release?.assets ?? []).map((a) => ({
          file: a.file,
          platform: a.platform,
          kind: a.kind,
          arch: a.arch,
          size: a.size,
          href: a.url,
        }));
  const hintFiles: HintFile[] = rows.map((f) => ({
    platform: f.platform,
    file: f.file,
    label: f.kind,
    size: formatBytes(f.size),
  }));

  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <Link href="/" className="inline-flex items-center gap-1.5 text-[0.82rem] font-black text-tea-700 transition hover:gap-2.5 hover:text-tea-600">
        <ArrowLeft size={16} strokeWidth={2.8} /> К симулятору
      </Link>

      <p className="mt-4 font-display text-[0.7rem] font-black uppercase tracking-[0.28em] text-tea-500">Desktop app · Windows · macOS · Linux</p>
      <h1 className="mt-2 font-display text-3xl font-black leading-tight text-tea-950 sm:text-5xl">
        Скачать приложение <span className="text-gradient-tea">Гриб.TV</span>
      </h1>
      <p className="mt-3 max-w-2xl text-[0.92rem] font-semibold leading-relaxed text-tea-900/60">
        Ставится на компьютер стримера как обычная программа: поднимает встроенный сервер, живёт в системном трее,
        показывает OBS-оверлей поверх окон и копирует ссылку для браузер-источника одним кликом. Интернет не нужен —
        шрифты и ассеты упакованы внутрь.
      </p>
      <p className="mt-2 max-w-2xl text-[0.86rem] font-semibold leading-relaxed text-tea-900/55">
        Ничего готовить не нужно: база данных встроена в приложение. Установили, запустили — и при первом запуске
        открывается пошаговый мастер: аккаунт → гриб → Twitch → донаты → OBS. Ключи Twitch и DonationAlerts вводятся
        прямо в окне приложения. Внешнюю PostgreSQL можно подключить позже в меню «База данных».
      </p>

      <div className="mt-5 flex flex-wrap items-center gap-3">
        <a
          href={RELEASES_URL}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-2 rounded-2xl bg-tea-950 px-5 py-3 text-[0.8rem] font-black uppercase tracking-wide text-cream-50 transition hover:bg-tea-800 active:scale-95"
        >
          <Download size={16} /> GitHub Releases
        </a>
        <p className="text-[0.78rem] font-semibold text-tea-900/55">
          Последняя версия для Windows, macOS и Linux — с хэшами и заметками о релизе.
        </p>
      </div>

      <div className="mt-7">
        <DownloadHint files={hintFiles} />
      </div>

      {release && rows.length > 0 && (
        <div className="mt-5 flex flex-wrap items-center gap-2.5 rounded-2xl border border-leaf/25 bg-leaf/10 px-4 py-3">
          <span className="rounded-full bg-leaf/20 px-2.5 py-1 text-[0.64rem] font-black uppercase tracking-wider text-[#3f6b28]">
            Актуальный релиз · {release.tag}
          </span>
          <p className="min-w-0 flex-1 text-[0.78rem] font-bold text-tea-900/75">
            Установщики ниже скачаны с GitHub Releases — кнопка «Скачать» открывает файл на GitHub.
            {release.publishedAt && ` Опубликовано ${new Date(release.publishedAt).toLocaleDateString("ru-RU")}.`}
          </p>
        </div>
      )}

      {rows.length === 0 ? (
        <div className="grib-card mt-6 p-6 sm:p-8">
          <h2 className="flex items-center gap-2.5 font-display text-lg font-black text-tea-950">
            <span className="grid h-10 w-10 place-items-center rounded-2xl bg-tea-500/12 text-tea-700">
              <PackageOpen size={19} />
            </span>
            Установщики не найдены
          </h2>
          <p className="mt-3 text-[0.86rem] font-semibold leading-relaxed text-tea-900/65">
            Не удалось получить список файлов последнего релиза. Готовые файлы всегда лежат в{" "}
            <a href={RELEASES_URL} target="_blank" rel="noreferrer" className="font-extrabold text-tea-700 underline underline-offset-2">
              GitHub Releases
            </a>
            . Или соберите установщик из исходников — это несколько команд:
          </p>
          <pre className="mt-3 overflow-x-auto rounded-2xl bg-tea-950 p-4 font-mono text-[0.72rem] leading-relaxed text-[#ffe9c2]">
            {"npm install && npm run build\nnpm run desktop:prepare\ncd desktop && npm install\nnpm run dist:win   # портативный .exe\nnpm run dist:win:nsis # установщик Setup\nnpm run dist:linux  # AppImage + deb\nnpm run dist:mac    # DMG (только на macOS)"}
          </pre>
          <p className="mt-3 text-[0.78rem] font-semibold text-tea-900/55">
            Готовые файлы появятся в <span className="font-mono">desktop/dist</span> и попадут на эту страницу после{" "}
            <span className="font-mono">npm run downloads:collect</span>.
          </p>
        </div>
      ) : (
        <div className="mt-6 flex flex-col gap-5">
          {PLATFORMS.map((p) => {
            const list = rows.filter((f) => f.platform === p.id);
            return (
              <section key={p.id} className="grib-card p-5 sm:p-6">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="grid h-12 w-12 place-items-center rounded-2xl bg-gradient-to-br from-tea-400 to-tea-600 text-white shadow-md">
                    {p.icon}
                  </span>
                  <div className="min-w-0">
                    <h2 className="font-display text-lg font-black text-tea-950">{p.title}</h2>
                    <p className="text-[0.76rem] font-semibold text-tea-900/55">{p.note}</p>
                  </div>
                  {list.length > 0 && (
                    <span className="ml-auto rounded-full bg-leaf/15 px-3 py-1 text-[0.64rem] font-black uppercase tracking-wider text-[#3f6b28]">
                      доступно · {list.length}
                    </span>
                  )}
                </div>

                {list.length > 0 ? (
                  <div className="mt-4 flex flex-col gap-2.5">
                    {list.map((f) => (
                      <FileRow key={f.file} f={f} />
                    ))}
                  </div>
                ) : (
                  <div className="mt-4 rounded-2xl border border-dashed border-tea-700/25 bg-cream-50/60 px-4 py-3.5">
                    <p className="text-[0.8rem] font-bold text-tea-900/60">
                      Для этой ОС файл в последнем релизе не найден — проверьте{" "}
                      <a href={RELEASES_URL} target="_blank" rel="noreferrer" className="text-tea-700 underline underline-offset-2">
                        GitHub Releases
                      </a>
                      .
                    </p>
                    <pre className="mt-2 overflow-x-auto rounded-xl bg-tea-950 px-3.5 py-2.5 font-mono text-[0.7rem] text-[#ffe9c2]">{p.buildCmd}</pre>
                  </div>
                )}
              </section>
            );
          })}

          {rows.some((f) => f.platform === "other") && (
            <section className="grib-card p-5 sm:p-6">
              <div className="flex flex-wrap items-center gap-3">
                <span className="grid h-12 w-12 place-items-center rounded-2xl bg-tea-950 text-cream-50 shadow-md">
                  <GitBranch size={22} />
                </span>
                <div className="min-w-0">
                  <h2 className="font-display text-lg font-black text-tea-950">Исходный код одним файлом</h2>
                  <p className="text-[0.76rem] font-semibold text-tea-900/55">
                    Весь репозиторий с историей коммитов (git bundle). Скачайте, распакуйте одной командой и запушьте на
                    свой GitHub.
                  </p>
                </div>
              </div>
              <div className="mt-4 flex flex-col gap-2.5">
                {rows
                  .filter((f) => f.platform === "other")
                  .map((f) => (
                    <FileRow key={f.file} f={f} />
                  ))}
              </div>
              <pre className="mt-3 overflow-x-auto rounded-2xl bg-tea-950 p-4 font-mono text-[0.7rem] leading-relaxed text-[#ffe9c2]">
                {"git clone grib-tv-source.bundle grib-tv\ncd grib-tv\ngit remote set-url origin https://github.com/<ваш-логин>/grib-tv.git\ngit push -u origin main\ngit tag v1.0.0 && git push origin v1.0.0   # CI соберёт установщики в Release"}
              </pre>
              <p className="mt-2.5 text-[0.76rem] font-semibold text-tea-900/55">
                Перед пушем создайте пустой репозиторий <span className="font-mono">grib-tv</span> на github.com/new (без
                README и .gitignore — они уже внутри).
              </p>
            </section>
          )}
        </div>
      )}

      <section className="mt-10 grid gap-5 md:grid-cols-2">
        <div className="grib-card p-6">
          <h2 className="flex items-center gap-2.5 font-display text-lg font-black text-tea-950">
            <span className="grid h-10 w-10 place-items-center rounded-2xl bg-twitch/12 text-twitch-deep">
              <ShieldCheck size={19} />
            </span>
            Что внутри приложения
          </h2>
          <ul className="mt-4 flex flex-col gap-2 text-[0.84rem] font-semibold text-tea-900/70">
            <li>• Встроенный сервер Гриб.TV — ничего доустанавливать не нужно</li>
            <li>• Иконка в трее: пульт, оверлей, копирование ссылки для OBS, папка настроек</li>
            <li>• Прозрачный OBS-оверлей поверх всех окон для проверки алертов</li>
            <li>• Меню с горячими клавишами: Ctrl+Shift+O — оверлей, Ctrl+Shift+C — ссылка</li>
            <li>• Встроенная база данных (PostgreSQL внутри приложения) — создаётся сама при первом запуске</li>
            <li>• По желанию — внешняя PostgreSQL через меню «База данных» с проверкой подключения</li>
          </ul>
        </div>

        <div className="grib-card p-6">
          <h2 className="flex items-center gap-2.5 font-display text-lg font-black text-tea-950">
            <span className="grid h-10 w-10 place-items-center rounded-2xl bg-donate/12 text-donate-deep">
              <PackageOpen size={19} />
            </span>
            Первый запуск
          </h2>
          <ol className="mt-4 flex flex-col gap-2.5 text-[0.84rem] font-semibold text-tea-900/70">
            <li>
              <b>1.</b> Запустите скачанный файл и откройте «Гриб.TV».
            </li>
            <li>
              <b>2.</b> Подождите несколько секунд: приложение само поднимет сервер и встроенную базу, создаст таблицы и
              демо-гриба и откроет пульт. Никаких настроек и строк подключения.
            </li>
            <li>
              <b>3.</b> Войдите: <span className="font-mono">demo@grib.lab</span> / <span className="font-mono">demo1234</span>{" "}
              (или создайте свой аккаунт) — попадёте в пульт с живым симулятором.
            </li>
            <li>
              <b>4.</b> Раздел «Интеграции» → «Twitch и баллы канала» → подключите канал, затем в карточке «Награды за
              баллы» выберите эффекты и нажмите «Создать в Twitch». Зритель выкупает награду за баллы — гриб реагирует.
              Команд чата нет: влияют только донаты и баллы.
            </li>
            <li>
              <b>5.</b> В трее нажмите «Скопировать ссылку для OBS» и вставьте её в OBS как источник «Браузер». Кнопка
              «Показать / скрыть OBS-оверлей» (или <span className="font-mono">Ctrl+Shift+O</span>) покажет виджет поверх
              всех окон для проверки.
            </li>
            <li>
              <b>6.</b> Донаты: на странице «Интеграции» подключите OAuth DonationAlerts (или используйте вебхук{" "}
              <span className="font-mono">/api/webhooks/donationalerts</span>). Для быстрой проверки — вкладка
              «Донаты» в пульте: донат 1000 ₽ вызовет мифическую мутацию.
            </li>
          </ol>
          <p className="mt-3 text-[0.76rem] font-semibold text-tea-900/50">
            Демо-аккаунт для входа: <span className="font-mono">demo@grib.lab</span> / <span className="font-mono">demo1234</span>
          </p>
        </div>
      </section>

      <section className="mt-5 grid gap-5 md:grid-cols-2">
        <div className="grib-card p-6">
          <h2 className="flex items-center gap-2.5 font-display text-lg font-black text-tea-950">
            <span className="grid h-10 w-10 place-items-center rounded-2xl bg-tea-500/12 text-tea-700">
              <Database size={19} />
            </span>
            Внешняя PostgreSQL (необязательно)
          </h2>
          <p className="mt-3 text-[0.84rem] font-semibold leading-relaxed text-tea-900/65">
            Встроенной базы хватает для эфира. Внешняя PostgreSQL нужна, только если вы хотите общие данные с веб-версией
            или облаком: меню «База данных» → «Внешняя PostgreSQL…». Вернуться можно в любой момент.
          </p>
          <div className="mt-4 flex flex-col gap-3">
            <div>
              <p className="text-[0.78rem] font-extrabold text-tea-900">1. Docker (быстрее всего)</p>
              <pre className="mt-1.5 overflow-x-auto rounded-xl bg-tea-950 px-3.5 py-2.5 font-mono text-[0.68rem] leading-relaxed text-[#ffe9c2]">
                {"docker run -d --name grib-db \\\n  -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=app_db \\\n  -p 5432:5432 postgres:16"}
              </pre>
              <p className="mt-1.5 text-[0.72rem] font-semibold text-tea-900/55">
                Строка подключения: <span className="font-mono">postgresql://postgres:postgres@127.0.0.1:5432/app_db</span>
              </p>
            </div>
            <div>
              <p className="text-[0.78rem] font-extrabold text-tea-900">2. Обычный установщик PostgreSQL</p>
              <p className="mt-1 text-[0.76rem] font-semibold text-tea-900/60">
                postgresql.org/download → после установки создайте базу <span className="font-mono">app_db</span> и
                используйте строку <span className="font-mono">postgresql://postgres:пароль@127.0.0.1:5432/app_db</span>.
              </p>
            </div>
            <div>
              <p className="text-[0.78rem] font-extrabold text-tea-900">3. Облако (без установки)</p>
              <p className="mt-1 text-[0.76rem] font-semibold text-tea-900/60">
                Neon, Supabase или Railway дают бесплатную базу. Скопируйте connection string вида{" "}
                <span className="font-mono">postgresql://user:pass@host/db?sslmode=require</span> — приложение работает с
                ней напрямую.
              </p>
            </div>
            <div>
              <p className="text-[0.78rem] font-extrabold text-tea-900">4. Уже есть база от веб-версии</p>
              <p className="mt-1 text-[0.76rem] font-semibold text-tea-900/60">
                Укажите ту же строку подключения — грибы, эффекты и журнал эфира подхватятся сразу.
              </p>
            </div>
          </div>
        </div>

        <div className="grib-card p-6">
          <h2 className="flex items-center gap-2.5 font-display text-lg font-black text-tea-950">
            <span className="grid h-10 w-10 place-items-center rounded-2xl bg-berry/12 text-berry">
              <ShieldCheck size={19} />
            </span>
            Если что-то не запускается
          </h2>
          <ul className="mt-4 flex flex-col gap-3 text-[0.82rem] font-semibold text-tea-900/70">
            <li>
              <b className="text-tea-950">Windows: «Система защитила ваш компьютер».</b> Сборка не подписана сертификатом —
              нажмите «Подробнее» → «Выполнить в любом случае». Это обычное предупреждение SmartScreen для
              неподписанных приложений.
            </li>
            <li>
              <b className="text-tea-950">Linux: AppImage не запускается.</b> Выдайте права на запуск:{" "}
              <span className="font-mono">chmod +x GribTV-&lt;версия&gt;-linux-x64.AppImage</span>. Если пишет про FUSE —{" "}
              <span className="font-mono">sudo apt install libfuse2t64</span> (или{" "}
              <span className="font-mono">libfuse2</span>), либо запустите{" "}
              <span className="font-mono">./GribTV-&lt;версия&gt;-linux-x64.AppImage --appimage-extract-and-run</span>. Пакеты:{" "}
              <span className="font-mono">sudo apt install ./GribTV-…deb</span> ·{" "}
              <span className="font-mono">sudo dnf install ./GribTV-…rpm</span>.
            </li>
            <li>
              <b className="text-tea-950">macOS: «Не удаётся открыть приложение».</b> Кликните по приложению правой
              кнопкой → «Открыть» → «Открыть» (сборка без нотаризации Apple).
            </li>
            <li>
              <b className="text-tea-950">Подключили внешнюю PostgreSQL, а она недоступна.</b> Приложение откроет окно
              базы данных: исправьте строку подключения или нажмите «Использовать встроенную базу».
            </li>
            <li>
              <b className="text-tea-950">Порт занят.</b> Приложение само берёт свободный порт (по умолчанию 3789);
              актуальный адрес всегда виден в трее → «О приложении» и на странице «Интеграции».
            </li>
          </ul>
        </div>
      </section>

      <p className="mt-8 rounded-2xl border border-dashed border-tea-700/25 bg-white/60 px-5 py-4 text-center text-[0.84rem] font-bold text-tea-800/70">
        Хотите просто попробовать без установки?{" "}
        <Link href="/" className="text-tea-700 underline decoration-tea-400/60 underline-offset-4 hover:text-tea-600">
          Откройте веб-версию симулятора
        </Link>
        .
      </p>
    </div>
  );
}
