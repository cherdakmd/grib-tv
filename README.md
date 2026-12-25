# 🫧 Гриб.TV — симулятор чайного гриба для Twitch-эфира

[![CI](https://github.com/cherdakmd/grib-tv/actions/workflows/ci.yml/badge.svg)](https://github.com/cherdakmd/grib-tv/actions/workflows/ci.yml)
[![Release](https://github.com/cherdakmd/grib-tv/actions/workflows/release.yml/badge.svg)](https://github.com/cherdakmd/grib-tv/actions/workflows/release.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-c9852f.svg)](LICENSE)
[![Next.js](https://img.shields.io/badge/Next.js-16-black.svg)](https://nextjs.org)
[![Electron](https://img.shields.io/badge/Electron-33-47848f.svg)](desktop/)

> Замените `cherdakmd/grib-tv` в ссылках бейджей на свой репозиторий после публикации на GitHub
> (или запустите `./scripts/publish-github.sh <owner> <repo>` — он подскажет).

Полноценная интеграция для стримера: зрители **Twitch** влияют на живой чайный гриб (SCOBY) командами чата,
донатеры **DonationAlerts** — щедрыми эффектами и мутациями, а в OBS выводится прозрачный оверлей.
Пульт стримера ставится на ПК как **десктоп-приложение** (Electron) со встроенным сервером.

![Главная страница](docs/screenshots/home.jpg)

## Скриншоты

| Пульт: живой симулятор и чат | OBS-оверлей поверх игры |
| --- | --- |
| ![Симулятор](docs/screenshots/simulator.jpg) | ![Оверлей](docs/screenshots/overlay.jpg) |
| **Коллекция грибов** | **Страница загрузки** |
| ![Грибы](docs/screenshots/mushrooms.jpg) | ![Скачать](docs/screenshots/download.jpg) |

---

## Что умеет

| Блок | Возможности |
| --- | --- |
| **Симулятор** | Анимированная банка с SCOBY (SVG), 4 характеристики, сахар/объём, 5 стадий эволюции, пассивное брожение в реальном времени |
| **Twitch** | Настоящий чат канала через анонимный IRC-релей (без API-ключей) + EventSub-вебхук с проверкой challenge; команды `!чай !сахар !гладить !поговорить !спой !трясти !имя <ник> !help` |
| **DonationAlerts** | OAuth 2.0 (`oauth-user-show`, `oauth-donation-index`, `oauth-donation-subscribe`), синхронизация алертов через API, вебхук с дедупликацией по `id`, пороги эффектов по сумме |
| **OBS** | Прозрачный браузерный источник `/overlay` с пресетами: банка, характеристики, чат-тикер, крупные алерты донатов |
| **Десктоп** | Electron-приложение: встроенный Next.js-сервер, трей, предпросмотр оверлея поверх всех окон, копирование OBS-ссылки, первичная настройка БД, авто-создание схемы |
| **Аккаунты** | Регистрация/вход (bcrypt + JWT в httpOnly-cookie), CRUD грибов, эффектов и журнала |

---

## Скачать готовое приложение

Собранные сборки лежат в `downloads/` и показываются на странице **`/download`** (с размерами и sha256):

| Платформа | Файл | Что это |
| --- | --- | --- |
| **Linux** | `GribTV-1.0.0-linux-x64.AppImage` | Портативный образ: `chmod +x` и запуск, ничего не устанавливается |
| **Debian / Ubuntu / Mint** | `GribTV-1.0.0-linux-x64.deb` | `sudo apt install ./GribTV-1.0.0-linux-x64.deb` |
| **Fedora / RHEL / openSUSE** | rpm собирается локально: `npm run dist:linux` на Fedora/RHEL-хосте | В CI-релизах публикуются AppImage и deb (rpmbuild на Ubuntu-раннерах капризен) |
| Windows 10/11 | `GribTV-Portable-1.0.0-win-x64.exe` | Портативный exe: скачал → запустил, установка не нужна |
| macOS | — | DMG собирается только на macOS: `npm run dist:mac` |
| Windows (NSIS) | — | Установщик с ярлыками: `npm run dist:win:nsis` (надёжнее на Windows) |

### Установка на Linux

```bash
# 1. AppImage — самый простой путь
chmod +x GribTV-1.0.0-linux-x64.AppImage
./GribTV-1.0.0-linux-x64.AppImage
# если ругается на FUSE (Ubuntu 22.04+):
sudo apt install libfuse2t64 || sudo apt install libfuse2
# либо запуск без FUSE:
./GribTV-1.0.0-linux-x64.AppImage --appimage-extract-and-run

# 2. Debian / Ubuntu / Mint
sudo apt install ./GribTV-1.0.0-linux-x64.deb
grib-tv-desktop            # или «Гриб.TV» в меню приложений

# 3. Fedora / RHEL / openSUSE
sudo dnf install ./GribTV-1.0.0-linux-x64.rpm
```

Пакеты создают ярлык в меню приложений (категория AudioVideo) и иконку 🫧.
Приложение поднимает локальный сервер на `http://127.0.0.1:3789`, живёт в системном трее
и работает без интернета — шрифты и ассеты упакованы внутрь.

Если в системе не запускается GUI-приложение (минимальный сервер без X11/Wayland), сервер
можно поднять напрямую из того же runtime: `node resources/runtime/server.js` (в распакованном пакете).

### Публикация на GitHub

```bash
./scripts/publish-github.sh <ваш-логин> grib-tv --public
```

Скрипт делает `git init`, коммит исходников, создаёт репозиторий (если установлен
[gh CLI](https://cli.github.com)) и пушит ветку `main`. Без `gh` он печатает две команды для ручного пуша.

Дальше установщики собирает CI — файлы больше 100 МБ в git не попадают:

```bash
git tag v1.0.0 && git push origin v1.0.0
```

* `.github/workflows/ci.yml` — типы, линтер, сборка и **дымовой тест встроенного сервера**
  (проверяет, что standalone-рантайм отдаёт `/`, `/download`, `/overlay`, `/api/health`).
* `.github/workflows/release.yml` — матрица `ubuntu-latest` / `windows-latest` / `macos-latest`,
  сборка AppImage + deb + rpm, NSIS + portable, DMG и прикрепление файлов к GitHub Release.

Ссылка на скачивание из релиза: `https://github.com/<owner>/<repo>/releases/latest`.

Как пересобрать и опубликовать:

```bash
npm run build && npm run desktop:prepare   # сервер внутрь приложения
cd desktop && npm install
npm run dist:win      # portable exe (Windows-сборка с Linux требует wine)
npm run dist:linux    # AppImage + deb
cd .. && npm run downloads:collect          # downloads/ + manifest.json для страницы /download
```

---

## Быстрый старт (веб-режим)

```bash
git clone https://github.com/<owner>/<repo>.git && cd <repo>
cp .env.example .env          # укажите DATABASE_URL
npm ci
npm run dev                   # http://localhost:3000
```

Демо-аккаунт: **demo@grib.lab / demo1234** (или ник `demo`). Таблицы и демо-данные создаются сами при
первом запросе; `npm run db:push` нужен только при изменении схемы.

Продакшн и проверки:

```bash
npm run build        # продакшн-сборка (output: standalone)
npm run start        # запуск собранного приложения
npm run verify       # typegen + типы + линтер + сборка (то же, что CI)
npm run smoke        # дымовой тест собранного сервера: страницы, API, оверлей
```

Разработка и участие — в [CONTRIBUTING.md](CONTRIBUTING.md), внутреннее устройство —
в [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), история версий — в [CHANGELOG.md](CHANGELOG.md).

---

## OBS: оверлей в эфире

1. В OBS добавьте источник **Браузер** (Browser Source), размер `1920×1080`.
2. URL: `http://localhost:3000/overlay?jar=1&name=1&badge=1&stats=1&chat=1&alerts=1&pos=br&scale=100`
   (в десктоп-приложении порт — `3789`, ссылку можно скопировать из трея).
3. Отключите «Отключать источник, когда он не виден», чтобы не терять алерты.

Параметры ссылки:

| Параметр | Значение | Описание |
| --- | --- | --- |
| `jar` | `1` / `0` | банка с грибом |
| `name`, `badge` | `1` / `0` | имя гриба и подпись со стадией |
| `stats` | `1` / `0` | полосы характеристик |
| `chat` | `1` / `0` | лента последних команд и донатов |
| `alerts` | `1` / `0` | крупные всплывающие баннеры DonationAlerts |
| `pos` | `bl` / `bc` / `br` | позиция банки на экране |
| `scale` | `40…260` | масштаб виджета в процентах |

Фон страницы полностью прозрачный — оверлей ложится поверх игры.

---

## Десктоп-приложение (Windows / macOS / Linux)

Исходники оболочки — в `desktop/` (`main.cjs`, `preload.cjs`, `setup.html`, `electron-builder.yml`).

```bash
npm ci && npm run build           # собрать Next standalone
npm run desktop:prepare           # скопировать сервер в desktop/runtime (+ починить симлинки)
npm run desktop:install           # electron + electron-builder в desktop/
npm run desktop:start             # запустить приложение из исходников
cd desktop
npm run dist                      # собрать установщик для текущей ОС
npm run dist:linux | dist:win | dist:mac
```

> **Нюанс сборки.** Turbopack выносит `serverExternalPackages` (`pg`, `ws`, `bcryptjs`) в
> `.next/node_modules/<пакет>-<hash>` абсолютными симлинками на `node_modules` машины сборки.
> Скопированные в приложение, они «повисают» и сервер падает с `Failed to load external module`.
> `npm run desktop:prepare` переписывает такие ссылки в относительные и проверяет, что абсолютных
> не осталось; тот же сценарий ловит `npm run smoke` и CI. Подробнее — в
> [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

Что делает приложение:

* поднимает **встроенный сервер** (Next standalone) на свободном порту (по умолчанию `3789`);
* **работает без установки PostgreSQL**: по умолчанию поднимает **встроенную базу** (PGlite — PostgreSQL в WASM)
  в папке пользователя (`~/.config/GribTV/database`, `%APPDATA%\GribTV\database`); таблицы и демо-данные
  создаются сами (см. `src/db/bootstrap.ts`) — никаких окон настройки;
* по желанию — **внешняя PostgreSQL** через меню «База данных» (с кнопкой «Проверить подключение»), вернуться
  на встроенную можно в один клик;
* открывает пульт в окне, добавляет **иконку в трей**: «Открыть пульт», «Показать / скрыть OBS-оверлей»,
  «Скопировать ссылку для OBS», «Интеграции и OBS», «Открыть в браузере», «Папка настроек», «Выход»;
* умеет показывать оверлей **поверх всех окон** (прозрачное click-through окно) — удобно проверять алерты;
* **меню с горячими клавишами**: `Ctrl+Shift+O` — оверлей, `Ctrl+Shift+C` — ссылка для OBS, `Ctrl+1…5` — разделы;
* помнит **размер и позицию окна** между запусками;
* если встроенный сервер неожиданно упал — предлагает перезапустить, открыть настройки или выйти;
* поддерживает одну копию приложения (single instance) и корректно гасит сервер при выходе.

Сборки: Windows — портативный exe (`dist:win`) и установщик NSIS (`dist:win:nsis`), Linux — AppImage, deb
и rpm, macOS — DMG (см. `desktop/electron-builder.yml`). Готовые файлы публикуются на странице `/download`
через `npm run downloads:collect`.
Иконка приложения — `desktop/icon.png` (сборщик сам делает из неё `.ico` / `.icns`).
Документация оболочки — [desktop/README.md](desktop/README.md).

---

## Интеграции

### Twitch (без ключей)

`POST /api/integrations/twitch/relay` `{ "action": "start", "channel": "имя_канала" }` — приложение подключается
к `wss://irc-ws.chat.twitch.tv` под анонимным логином `justinfan…`, читает чат канала и передаёт **только команды**
в движок эффектов (обычные сообщения не засоряют журнал). `action: "stop"` — отключение.
`GET /api/integrations/twitch/relay` — статус, счётчики сообщений и применённых эффектов.

Дополнительно работает EventSub-колбэк `POST /api/integrations/twitch/event`:
отвечает на `webhook_callback_verification` и принимает `channel.chat.message`.

### DonationAlerts

1. Создайте приложение в кабинете DonationAlerts, redirect URI:
   `http://localhost:3000/api/integrations/donationalerts/oauth/callback` (или адрес вашего деплоя).
2. Задайте `DONATIONALERTS_CLIENT_ID` и `DONATIONALERTS_CLIENT_SECRET`.
3. На странице `/integrations` нажмите «Подключить DonationAlerts» → «Синхронизировать донаты».

* `GET /api/integrations/donationalerts` — статус подключения;
* `POST /api/integrations/donationalerts/sync` — забрать свежие алерты из `/api/v1/alerts/donations` и применить эффекты;
* `DELETE /api/integrations/donationalerts/sync` — удалить токен;
* `POST /api/webhooks/donationalerts` — вебхук (понимает официальный объект доната и Centrifugo-обёртку,
  дедупликация по `id` → `da-<id>`).

Пороги эффектов настраиваются в `/integrations`: `1 ₽` — поддержка, `100 ₽` — большая подача,
порог «царской подачи» (по умолчанию 300 ₽) и порог мифической мутации (по умолчанию 1000 ₽).

---

## Переменные окружения

| Переменная | Обязательна | Назначение |
| --- | --- | --- |
| `DATABASE_URL` | нет | `postgresql://…` — внешняя база; пусто или `pglite:<путь>` — встроенная PGlite |
| `GRIB_DATA_DIR` | нет | папка встроенной базы (по умолчанию `./.grib-data`, в десктопе — `userData/database`) |
| `AUTH_SECRET` | нет | секрет подписи JWT-сессий (по умолчанию встроенный dev-секрет) |
| `APP_URL` | нет | внешний адрес приложения (для OAuth redirect) |
| `DONATIONALERTS_CLIENT_ID` / `DONATIONALERTS_CLIENT_SECRET` | нет | OAuth-приложение DonationAlerts |
| `DONATIONALERTS_REDIRECT_URI` | нет | переопределение redirect URI |

---

## API (кратко)

| Метод | Маршрут | Назначение |
| --- | --- | --- |
| `POST` | `/api/actions` | Единая точка влияния: `web`, `twitch_chat`, `donation_alerts` |
| `GET` | `/api/mushrooms/active` | Бандл симулятора (гриб, события, эффекты, настройки) |
| `GET/POST` | `/api/mushrooms` | Список / создание гриба |
| `GET/PATCH/DELETE` | `/api/mushrooms/[id]` | Чтение / правка / удаление |
| `GET/POST` | `/api/effects` | Каталог эффектов |
| `GET/PATCH/DELETE` | `/api/effects/[id]` | Управление эффектом |
| `DELETE` | `/api/events/[id]` | Удаление записи журнала |
| `POST` | `/api/auth/[action]` | `register` / `login` / `logout` |
| `GET/PATCH` | `/api/integrations/settings` | Настройки канала, порогов, релея |
| `GET/POST` | `/api/integrations/twitch/relay` | Статус / старт-стоп IRC-релея |
| `POST` | `/api/integrations/twitch/event` | EventSub-колбэк |
| `GET` | `/api/integrations/donationalerts` | Статус OAuth |
| `GET` | `/api/integrations/donationalerts/oauth/start` | Начать OAuth-поток |
| `GET` | `/api/integrations/donationalerts/oauth/callback` | Завершить OAuth-поток |
| `POST/DELETE` | `/api/integrations/donationalerts/sync` | Синхронизация донатов / отключение |
| `POST` | `/api/webhooks/donationalerts` | Вебхук донатов |
| `GET` | `/api/download/[file]` | Отдача установщиков из `downloads/` (HTTP Range) |
| `GET` | `/api/health` | Healthcheck + ленивый бут (сид, схема, авто-старт релея) |

---

## Структура

```
src/
  app/
    (site)/            # пульт стримера: главная, грибы, эффекты, журнал, интеграции, вход
    (overlay)/overlay  # прозрачный OBS-виджет
    api/               # REST: действия, CRUD, интеграции, вебхуки, auth
  components/          # MushroomTank (SVG), Simulator, OverlayClient, ObsSources, …
  db/                  # схема Drizzle + bootstrap.ts (авто-создание таблиц)
  lib/                 # game.ts (движок), server.ts (пайплайн влияния), twitch-relay.ts,
                       # donationalerts.ts, auth.ts, seed.ts
desktop/               # Electron-оболочка + конфиг electron-builder
docs/                  # ARCHITECTURE.md (как всё связано) + screenshots/
scripts/               # prepare-desktop.mjs, smoke.mjs, collect-artifacts.mjs, publish-github.sh
drizzle/               # сгенерированная миграция (справочно)
.github/               # CI, release-workflow (Linux/Windows/macOS), dependabot, шаблоны issue/PR
```

Стек: Next.js 16 (App Router) · React 19 · PostgreSQL + Drizzle ORM · Tailwind CSS 4 · jose/bcrypt · ws · Electron.

## Для разработчиков

| Документ | О чём |
| --- | --- |
| [CONTRIBUTING.md](CONTRIBUTING.md) | быстрый старт, команды, правила кода, коммиты, релизы |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | слои, пайплайн влияния, модель данных, интеграции, сборка, грабли упаковки |
| [desktop/README.md](desktop/README.md) | Electron-оболочка: запуск, сборка установщиков, мост `window.gribDesktop` |
| [CHANGELOG.md](CHANGELOG.md) | что вошло в релизы |
| [SECURITY.md](SECURITY.md) | как сообщить об уязвимости и что считается уязвимостью |
| [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) | правила общения в проекте |

Быстрые команды:

```bash
npm run verify   # typegen + типы + линтер + сборка
npm run smoke    # дымовой тест собранного сервера (нужен npm run build)
npm run db:push  # применить схему Drizzle к базе
npm run db:studio
```

Вопросы и идеи — в issues (шаблоны баг-репорта и фичи подставятся автоматически), правки — через PR.
