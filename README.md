# 🫧 Гриб.TV — симулятор чайного гриба для Twitch-эфира

[![CI](https://github.com/cherdakmd/grib-tv/actions/workflows/ci.yml/badge.svg)](https://github.com/cherdakmd/grib-tv/actions/workflows/ci.yml)
[![Release](https://github.com/cherdakmd/grib-tv/actions/workflows/release.yml/badge.svg)](https://github.com/cherdakmd/grib-tv/actions/workflows/release.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-c9852f.svg)](LICENSE)
[![Next.js](https://img.shields.io/badge/Next.js-16-black.svg)](https://nextjs.org)
[![Electron](https://img.shields.io/badge/Electron-33-47848f.svg)](desktop/)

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
| **Студия SCOBY** | Полноценный редактор гриба: имя и девиз, сорт чая и цвет настоя, **стиль графики (реалистичный / мультяшный)**, форма сосуда (5), оттенок SCOBY (6), взгляд, аксессуар, узор, интенсивность пузырьков, пресеты и «рандом», живой предпросмотр, показатели и флаги эфира |
| **Мастер настройки** | Поэтапный установщик на сайте `/setup`: аккаунт → гриб → Twitch → донаты → OBS. Прогресс сохраняется, шаги загораются по реальному состоянию |
| **Twitch** | Чат через IRC-релей: анонимно, по токену, OAuth с redirect или **по коду (Device Code Flow, без redirect и HTTPS)** — достаточно Client ID приложения типа Public. EventSub-вебхук. Кулдауны команд (личные и общие), антиспам, `!кд` и динамический `!help`. Команды `!чай !сахар !гладить !поговорить !спой !трясти !помыть !помириться !имя <ник> !кд !help` |
| **Токсичность** | Гриб киснет без заботы: после ~3 часов без внимания растёт шкала токсичности (0–100), реплики становятся язвительными, падают настроение и здоровье. `!помыть`, `!помириться` и донат-реанимация возвращают SCOBY к жизни |
| **Баллы канала** | Награды Channel Points создаются автоматически через Helix (`channel:manage:redemptions`), искупления опрашиваются и исполняются ровно один раз (дедуп по redemption id) |
| **Донаты** | DonationAlerts OAuth 2.0 (ключи в UI, refresh-токен), синхронизация алертов, вебхук с дедупликацией и секретом, **универсальный вебхук** `/api/webhooks/donations?token=…` для любого сервиса донатов, пороги эффектов по сумме, пир-комбо от 500 ₽, реанимация от 700 ₽, цель эфира и топ донатеров, три варианта баннера (поддержка / царская подача / мифический донат), серия действий за минуту |
| **OBS** | Прозрачный браузерный источник `/overlay` с пресетами: банка, характеристики, чат-тикер, крупные алерты донатов |
| **Десктоп** | Electron-приложение: встроенный Next.js-сервер, мастер настройки при первом запуске, трей, предпросмотр оверлея поверх всех окон, копирование OBS-ссылки, встроенная БД, авто-создание схемы |
| **Студия оверлея** | `/overlay-studio`: включение каждого элемента, цвета, прозрачность, размеры, позиция, болтовня, чат, шкалы — с живым предпросмотром и пресетами для OBS |
| **Питомец** | Гриб рождается спорой, вылупляется, растёт и стареет: сытость, чистота, бодрость, сон, испарение чая. Стадии и возраст видны в пульте, чат ухаживает командами, стример — кнопками пульта |
| **Цели эфира** | Страница `/goals`: цель по донатам, командам, эффектам, мутациям или зрителям. Прогресс считается по журналу, выполнение закрывается автоматически и падает в ленту, виджет в OBS `/overlay?jar=0&goals=1` |
| **Статистика** | `/stats` за сутки/неделю/месяц/3 месяца: донаты, команды, активные зрители, мутации, график по дням, топ донатеров и зрителей, настроение эфира. API `/api/stats?days=7` |
| **Бэкап** | Экспорт всей локальной базы в JSON и восстановление с подтверждением: грибы, эффекты, журнал, донаты, цели, награды. Секреты в файл не пишутся |
| **Аккаунты** | Регистрация/вход (bcrypt + JWT в httpOnly-cookie), CRUD грибов, эффектов и журнала |

---

## Скачать готовое приложение

Готовые сборки прикреплены к [GitHub Releases](https://github.com/cherdakmd/grib-tv/releases/latest).
Если положить файлы в `downloads/` и выполнить `npm run downloads:collect`, они появятся и на странице
**`/download`** — с размерами и sha256:

| Платформа | Файл | Что это |
| --- | --- | --- |
| **Linux** | `GribTV-1.2.2-linux-x64.AppImage` | Портативный образ: `chmod +x` и запуск, ничего не устанавливается |
| **Debian / Ubuntu / Mint** | `GribTV-1.2.2-linux-x64.deb` | `sudo apt install ./GribTV-1.2.2-linux-x64.deb` |
| **Fedora / RHEL / openSUSE** | rpm собирается локально: `npm run dist:linux` на Fedora/RHEL-хосте | В CI-релизах публикуются AppImage и deb (rpmbuild на Ubuntu-раннерах капризен) |
| **Windows 10/11 (установщик)** | `GribTV-Setup-1.2.0-win-x64.exe` | NSIS-установщик: ярлыки в меню и на рабочем столе, деинсталлятор, запуск после установки |
| **Windows 10/11 (portable)** | `GribTV-Portable-1.2.0-win-x64.exe` | Портативный exe: скачал → запустил, установка не нужна |
| **macOS (Intel / Apple Silicon)** | `GribTV-1.2.2-macos-x64.dmg` / `GribTV-1.2.2-macos-arm64.dmg` | Сборка без нотаризации: правый клик по приложению → «Открыть» |

### Установка на Windows 10/11

1. Скачайте `GribTV-Setup-1.2.0-win-x64.exe` со страницы [релизов](https://github.com/cherdakmd/grib-tv/releases/latest).
2. Запустите файл. Сборка не подписана, поэтому SmartScreen покажет предупреждение:
   «Подробнее» → «Выполнить в любом случае».
3. Установщик создаст ярлыки в меню «Пуск» и на рабочем столе, затем запустит приложение.
   При первом запуске открывается **мастер настройки**: аккаунт → гриб → Twitch → донаты → OBS.
   PostgreSQL не нужен — база встроена, демо-гриб создаётся сам.

Портативный вариант без установки — `GribTV-Portable-1.2.0-win-x64.exe`: скачал → запустил.
Настройки и база живут в папке пользователя (`%APPDATA%\GribTV`), их можно перенести вместе с exe.

### Установка на Linux

```bash
# 1. AppImage — самый простой путь
chmod +x GribTV-1.2.2-linux-x64.AppImage
./GribTV-1.2.2-linux-x64.AppImage
# если ругается на FUSE (Ubuntu 22.04+):
sudo apt install libfuse2t64 || sudo apt install libfuse2
# либо запуск без FUSE:
./GribTV-1.2.2-linux-x64.AppImage --appimage-extract-and-run

# 2. Debian / Ubuntu / Mint
sudo apt install ./GribTV-1.2.2-linux-x64.deb
grib-tv-desktop            # или «Гриб.TV» в меню приложений

# 3. Fedora / RHEL / openSUSE
sudo dnf install ./GribTV-1.2.2-linux-x64.rpm
```

Пакеты создают ярлык в меню приложений (категория AudioVideo) и иконку 🫧.
Приложение поднимает локальный сервер на `http://localhost:3789`, живёт в системном трее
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

Ссылка на скачивание: `https://github.com/cherdakmd/grib-tv/releases/latest`.
Текущий релиз — **v1.2.2** (Windows Setup/Portable, Linux AppImage/deb, macOS DMG).

Как пересобрать и опубликовать:

```bash
npm run build && npm run desktop:prepare   # сервер внутрь приложения
cd desktop && npm install
npm run dist:win      # портативный exe (собирается и с Linux, без wine)
npm run dist:linux    # AppImage + deb
cd .. && npm run downloads:collect          # downloads/ + manifest.json для страницы /download
```

---

## Быстрый старт (веб-режим)

```bash
git clone https://github.com/cherdakmd/grib-tv.git && cd grib-tv
npm ci
npm run build
npm start                     # http://localhost:3000

# для разработки вместо build/start:
npm run dev                   # http://localhost:3000
```

Без `DATABASE_URL` приложение поднимает **встроенную PGlite** в `./.grib-data` — PostgreSQL ставить
не нужно. Хотите внешнюю базу: скопируйте `.env.example` в `.env` и укажите `DATABASE_URL`.

Демо-аккаунт: **demo@grib.lab / demo1234** (или ник `demo`). Таблицы и демо-данные создаются сами при
первом запросе; `npm run db:push` нужен только при изменении схемы.

Продакшн и проверки:

```bash
npm run build        # продакшн-сборка (output: standalone)
npm run start        # запуск собранного приложения
npm run verify       # typegen + типы + линтер + сборка (то же, что CI)
npm run smoke        # дымовой тест собранного сервера: страницы, API, оверлей
```

### Собрать десктоп-приложение самому

```bash
npm ci
npm run build                 # Next.js standalone
npm run desktop:prepare       # сервер внутрь десктоп-оболочки
cd desktop && npm ci

npm run dist:win:nsis         # Windows: установщик (запускать на Windows)
# → desktop/dist/GribTV-Setup-1.2.0-win-x64.exe
npm run dist:win              # портативный exe (собирается и на Linux)
npm run dist:linux            # AppImage + deb
npm run dist:mac              # DMG (только на macOS)
```

Запустить без сборки установщика: `cd .. && npm run desktop:install && npm run desktop:start`
(после `build` и `desktop:prepare`). Нужен только Node.js 22 LTS и npm.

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
* при **первом запуске открывает мастер настройки** (`/setup`) — гриб, Twitch, донаты и OBS за пять шагов;
* открывает пульт в окне, добавляет **иконку в трей**: «Открыть пульт», «Показать / скрыть OBS-оверлей»,
  «Скопировать ссылку для OBS», «Мастер настройки», «Интеграции и OBS», «Открыть в браузере», «Папка настроек», «Выход»;
* умеет показывать оверлей **поверх всех окон** (прозрачное click-through окно) — удобно проверять алерты;
* **меню с горячими клавишами**: `Ctrl+Shift+O` — оверлей, `Ctrl+Shift+C` — ссылка для OBS,
  `Ctrl+1…6` — разделы (6 — мастер настройки), `F2` — мастер из меню «Справка»;
* помнит **размер и позицию окна** между запусками;
* если встроенный сервер неожиданно упал — предлагает перезапустить, открыть настройки или выйти;
* поддерживает одну копию приложения (single instance) и корректно гасит сервер при выходе.

Сборки: Windows — установщик NSIS (`dist:win:nsis`, он же по умолчанию в CI) и портативный exe (`dist:win`),
Linux — AppImage, deb и rpm, macOS — DMG (см. `desktop/electron-builder.yml`). Готовые файлы публикуются
на странице `/download` через `npm run downloads:collect`.
Иконка приложения — `desktop/icon.png` (сборщик сам делает из неё `.ico` / `.icns`).
Документация оболочки — [desktop/README.md](desktop/README.md).

---

## Интеграции

Ключи больше не нужно вписывать в `.env`: приложение само подсказывает шаги и хранит OAuth-приложения
в базе. Открывайте **`/setup`** для пошагового мастера или **`/integrations`** для тонкой настройки.

### Twitch

1. **Без ключей (по умолчанию).** IRC-релей подключается к `wss://irc-ws.chat.twitch.tv` под анонимным
   логином `justinfan…`, читает чат канала и передаёт **только команды** в движок эффектов.
2. **По токену (без приложения и redirect).** Вставьте user-токен с правом `chat:read` (например,
   `twitch token -u -s "chat:read chat:edit"`) в карточке Twitch — токен проверяется через
   `id.twitch.tv/oauth2/validate`, релей **сразу** переподключается от вашего имени (IRCv3 tags дают
   корректные display-name), статус показывает аккаунт. Read-only токены подходят: приложение только
   читает чат.
3. **По коду (Device Code Flow) — без redirect и без HTTPS.** Создайте приложение в
   [консоли Twitch](https://dev.twitch.tv/console/apps) с Client Type **Public** (OAuth Redirect URL консоль
   всё равно попросит — подойдёт `http://localhost`), сохраните в карточке приложения только **Client ID**
   (Secret не нужен) и нажмите **«Подключить по коду»**. Приложение покажет код, вы вводите его на
   `twitch.tv/activate` под аккаунтом стримера → «Authorize». Статус обновится сам, релей сразу
   переключится с анонимного на ваш аккаунт. Это самый простой путь для ПК и десктоп-приложения:
   никакого совпадения redirect URI и никаких сертификатов.
4. **Своё приложение (OAuth с redirect).** Создайте приложение в [консоли Twitch](https://dev.twitch.tv/console/apps),
   скопируйте Redirect URI из карточки, вставьте Client ID и Secret прямо на странице — кнопка
   «Подключить Twitch по OAuth» завершит поток, refresh-токен будет обновляться автоматически.
   Twitch принимает только `https://` (для деплоя) или строго `http://localhost` (для ПК) — адрес с
   `127.0.0.1` консоль отклоняет с ошибкой «URL-адреса должны использовать протокол HTTPS». Поэтому
   десктоп-приложение и пульт открываются на `http://localhost:3789`, а интерфейс всегда показывает
   redirect с `localhost`. Если воевать с redirect не хочется — используйте способ 3 (по коду).

Дополнительно работает EventSub-колбэк `POST /api/integrations/twitch/event`
(отвечает на `webhook_callback_verification` и принимает `channel.chat.message`).

### Донаты

1. **DonationAlerts OAuth.** Создайте клиент в [кабинете приложений](https://www.donationalerts.com/application/clients),
   Redirect URI — `http://localhost:3000/api/integrations/donationalerts/oauth/callback` (или адрес деплоя),
   вставьте Client ID/Secret в карточку «Своё приложение». Дальше — «Подключить DonationAlerts» и
   «Синхронизировать донаты»: токен хранится в базе и обновляется по `refresh_token`.
2. **Официальный вебхук** `POST /api/webhooks/donationalerts` — понимает объект доната и Centrifugo-обёртку,
   дедупликация по `id` → `da-<id>`. Если в настройках задан секрет, требуется заголовок `x-webhook-secret`.
3. **Универсальный вебхук** `POST /api/webhooks/donations?token=…` — для DonatePay, StreamElements и своих
   ботов: `{ "username": "Вася", "amount": 300, "currency": "RUB", "message": "На сахар!", "id": "order-42" }`.
   Токен генерируется на `/integrations`, его можно перегенерировать; в интерфейсе есть тестовый донат.

Пороги эффектов настраиваются в `/integrations`: `1 ₽` — поддержка, `100 ₽` — большая подача,
порог «царской подачи» (по умолчанию 300 ₽), `500 ₽` — пир-комбо (три случайных бесплатных эффекта),
`700 ₽` — реанимация SCOBY (если гриб токсичен), порог мифической мутации (по умолчанию 1000 ₽).
Там же задаются цель донатов за эфир (`0` — скрыть), её название и антиспам-лимит команд в минуту.

### Баллы канала (Channel Points)

1. Подключите Twitch с правом `channel:manage:redemptions` (OAuth-кнопка запрашивает его сразу; для
   токена из Twitch CLI: `twitch token -u -s "chat:read channel:manage:redemptions"`).
2. В `/integrations` → блок «Награды за баллы канала» выберите эффекты, названия и стоимость,
   нажмите «Сохранить план», затем «Создать в Twitch» — награды появятся в панели Twitch.
3. Искупления опрашиваются, пока приложение открыто (`Опрос` — вручную). Каждое выполняется один раз:
   `influence_events.external_id` хранит `twitch-redemption:<id>`, повторный опрос ничего не дублирует.
   После применения награда помечается `FULFILLED`.

Пока Twitch не подключён, карточка показывает понятную ошибку и список пресетов — это же проверяет
дымовой тест (`/api/channel-rewards`).

---

## Питомец: как он живёт

- **Рождение.** Новый гриб — спора. Таймер вылупления 45 минут, каждое действие заботы ускоряет
  его почти вдвое (чай, сахар, поглаживания, мытьё, донаты). Вылупление попадает в журнал.
- **Рост и старение.** Стадии: спора → новорождённый → малыш → юный → зрелый → старожил →
  мифический. Возраст идёт от даты рождения, с возрастом рост замедляется, а внешность седеет.
- **Уход.** Четыре шкалы: сытость, чистота, бодрость, настроение. Чат: `!чай`, `!сахар`,
  `!гладить`, `!играть`, `!помыть`, `!спать`, `!будить`. Стример — кнопками в пульте
  (без кулдаунов, `POST /api/care`).
- **Сон** включается командой или сам, когда бодрость на нуле: во сне рост быстрее.
- **Банка** наполняется от чая и постепенно испаряется; грязь оседает плёнкой на стекле.
- **Болезни.** Плесень (грязь + токсичность), перекис (брожение ≥ 92) и пересыхание (чая < 600 мл)
  видны на банке и в пульте. Лечатся `!лечить` плюс мытьём или подливом чая; старт и выздоровление
  попадают в журнал.
- **Голос стадии**: младенец лепечет, старожил ворчит, мифический вещает.
- **Няньки.** `/stats` показывает топ зрителей по заботе с уровнями: Помощник → Няня → Хранитель →
  Легенда заботы.
- **Память.** Питомец запоминает зрителей: кто кормил и лечил — тому тёплые реплики, кто травил —
  тому колкости. Витрина в `/stats`, API `/api/memory`.
- **Болтовня.** Гриб говорит сам: пузырь с репликой в пульте и на оверлее, интервал настраивается
  в студии. Плюс втрое больше реплик на каждую команду.
- **Плохие поступки** остаются за донатами: `toxin` кислит и злит гриб, мифическая мутация
  перекрашивает его навсегда.

## Цели, статистика и бэкап

- **Цели.** `/goals` → «Новая цель»: выберите метрику (донаты, команды, эффекты, мутации, зрители),
  порог и награду. Прогресс всегда честный: он считается из журнала с момента старта цели.
  Активная цель показывается в пульте и в оверлее (`/overlay?jar=0&goals=1`).
- **Статистика.** `/stats` — переключатель периода, график активности, топы и настроение эфира.
  Те же данные: `GET /api/stats?days=30`.
- **Донаты.** DonationAlerts подключается по OAuth (своё приложение в кабинете DonationAlerts) или через
  универсальный вебхук `/api/webhooks/donations?token=…`. После подключения донаты подтягиваются сами:
  сервер опрашивает API раз в 30 секунд, кнопка «Синхронизировать» нужна только для ручной проверки.
- **Диагностика.** `/integrations#doctor` → «Проверить всё»: показывает, на каком звене рвётся
  цепочка «зритель → гриб» (токен, права, релей, донаты, баллы канала, журнал).
- **Бэкап.** `/integrations` → «Резервная копия»: «Скачать копию» отдаёт JSON, восстановление —
  выбор файла + слово `ВОССТАНОВИТЬ`. Настройки интеграций и токены не затрагиваются.

## Студия оверлея

`/overlay-studio` — конструктор виджета для OBS:

- элементы: банка, имя, стадия, возраст, настроение, болезни, шкалы (любые из 7 метрик), чат,
  алерты, цель, болтовня, цифры эффектов, тени;
- оформление: угол на экране, масштаб, ширина банки, акцент и цвет текста, прозрачность панелей,
  радиус, масштаб шрифта, фон, длительность алерта, строки чата, интервал реплик;
- пресеты сохраняются в базе и открываются ссылкой `/overlay?preset=<id>`;
- всё то же самое можно прописать в URL вручную (см. комментарий в `src/app/(overlay)/overlay/page.tsx`).

## Внешний вид банки

<img src="docs/screenshots/jar-real.jpg" alt="Реалистичная банка с грибом" width="260" align="right" />

Банка с грибом — не картинка, а SVG-сцена, которая собирается из состояния питомца.

| Стиль | Что видно | Где переключить |
| --- | --- | --- |
| **Реалистичный** (по умолчанию) | Стекло с бликами и преломлением, чай с каустиками и пузырьками, объёмная плёнка SCOBY с ростовыми кольцами и пеной, ткань на горле, бумажная этикетка, капли конденсата | Студия SCOBY → «Внешность» → «Стиль графики» |
| **Мультяшный** | Прежняя рисованная банка с толстым контуром | там же |
| **Пиксельный** | 8-битная сцена: сетка 4×4, ступенчатые контуры, дизеринг в чае, пошаговые анимации, пиксельная спора с процентами | там же |
| **Неоновый** | Тёмный корпус, светящиеся трубки вместо контуров, сканлайн в чае, мерцающая вывеска-этикетка | там же |

<p>
  <img src="docs/screenshots/jar-pixel.jpg" width="170" alt="Пиксельный стиль банки" />
  <img src="docs/screenshots/jar-neon.jpg" width="170" alt="Неоновый стиль банки" />
</p>

Анимации работают сами: желе покачивается и «дышит», глаза моргают, по стеклу раз в
11 секунд пробегает блик, в чае всплывают пылинки, капля конденсата стекает по стенке.
При `prefers-reduced-motion` анимации отключаются. Один и тот же компонент рисует банку
в пульте, коллекции, студии и OBS-оверлее, поэтому стиль совпадает везде.

## Переменные окружения

| Переменная | Обязательна | Назначение |
| --- | --- | --- |
| `DATABASE_URL` | нет | `postgresql://…` — внешняя база; пусто или `pglite:<путь>` — встроенная PGlite |
| `GRIB_DATA_DIR` | нет | папка встроенной базы (по умолчанию `./.grib-data`, в десктопе — `userData/database`) |
| `AUTH_SECRET` | нет | секрет подписи JWT-сессий (по умолчанию встроенный dev-секрет) |
| `APP_URL` | нет | внешний адрес приложения (для OAuth redirect) |
| `TWITCH_CLIENT_ID` / `TWITCH_CLIENT_SECRET` | нет | OAuth-приложение Twitch (резервный вариант — ключи можно ввести в UI) |
| `TWITCH_REDIRECT_URI` | нет | переопределение redirect URI Twitch |
| `DONATIONALERTS_CLIENT_ID` / `DONATIONALERTS_CLIENT_SECRET` | нет | OAuth-приложение DonationAlerts (или ввод в UI) |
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
| `GET/PATCH` | `/api/integrations/settings` | Настройки канала, порогов, релея, цели донатов и антиспама |
| `GET/POST` | `/api/channel-rewards` | Награды за баллы канала: статус, `save`, `sync`, `poll` |
| `GET/POST/PATCH/DELETE` | `/api/goals` | Эфирные цели: список с прогрессом, создание, смена статуса, удаление |
| `GET` | `/api/stats?days=7` | Статистика эфира за 1/7/30/90 дней |
| `GET/POST` | `/api/backup` | Скачать резервную копию базы / восстановить из неё |
| `GET/PUT/DELETE` | `/api/integrations/apps` | OAuth-приложения (Client ID/Secret) Twitch и DonationAlerts |
| `GET` | `/api/integrations/setup` | Состояние мастера, подключения и токен универсального вебхука |
| `PATCH` | `/api/integrations/setup` | Прогресс мастера, флаг OBS, перегенерация токена |
| `GET/POST/DELETE` | `/api/integrations/twitch` | Статус + подключение по токену / обновление / отключение |
| `POST` | `/api/integrations/twitch/device` | Device Code Flow: `start` (код + ссылка) и `poll` (ожидание подтверждения) |
| `GET` | `/api/integrations/twitch/oauth/start` | Начать OAuth-поток Twitch |
| `GET` | `/api/integrations/twitch/oauth/callback` | Завершить OAuth-поток Twitch |
| `GET/POST` | `/api/integrations/twitch/relay` | Статус / старт-стоп IRC-релея |
| `POST` | `/api/integrations/twitch/event` | EventSub-колбэк |
| `GET` | `/api/integrations/donationalerts` | Статус OAuth |
| `GET` | `/api/integrations/donationalerts/oauth/start` | Начать OAuth-поток |
| `GET` | `/api/integrations/donationalerts/oauth/callback` | Завершить OAuth-поток |
| `POST/DELETE` | `/api/integrations/donationalerts/sync` | Синхронизация донатов / отключение |
| `POST` | `/api/webhooks/donationalerts` | Вебхук DonationAlerts (Centrifugo, секрет) |
| `POST` | `/api/webhooks/donations` | Универсальный вебхук донатов по токену |
| `GET` | `/api/download/[file]` | Отдача установщиков из `downloads/` (HTTP Range) |
| `GET` | `/api/health` | Healthcheck + ленивый бут (сид, схема, авто-старт релея) |

---

## Структура

```
src/
  app/
    (site)/            # пульт: главная, /setup (мастер), грибы, студия, эффекты, журнал, интеграции, вход
    (overlay)/overlay  # прозрачный OBS-виджет
    api/               # REST: действия, CRUD, интеграции, вебхуки, auth
  components/          # MushroomTank (SVG), MushroomStudio (редактор), SetupWizard,
                       # Simulator, OverlayClient, integrations/* (карточки Twitch и донатов)
  db/                  # схема Drizzle + bootstrap.ts (авто-создание таблиц)
  lib/                 # game.ts (движок + внешность), server.ts (пайплайн влияния), setup.ts,
                       # integrations/apps.ts (ключи в UI), integrations/twitch.ts,
                       # integrations/donations.ts (универсальный вебхук), twitch-relay.ts,
                       # donationalerts.ts, auth.ts, seed.ts
desktop/               # Electron-оболочка + конфиг electron-builder
docs/                  # ARCHITECTURE.md (как всё связано) + screenshots/
scripts/               # prepare-desktop.mjs, smoke.mjs, collect-artifacts.mjs, publish-github.sh
drizzle/               # сгенерированные миграции (справочно)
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
