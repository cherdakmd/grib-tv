# Как участвовать в разработке Гриб.TV

Спасибо, что заглянули! Ниже — всё, что нужно, чтобы поднять проект локально,
внести изменение и прислать PR.

## Что понадобится

| Инструмент | Версия | Зачем |
| --- | --- | --- |
| Node.js | 22+ | веб-часть и сборка |
| npm | 10+ | зависимости |
| PostgreSQL | 14+ | база (или Docker: `postgres:16`) |
| Electron | ставится `npm install` в `desktop/` | только для десктоп-приложения |
| wine | опционально | кросс-сборка Windows-exe с Linux |

## Быстрый старт

```bash
git clone https://github.com/<owner>/<repo>.git && cd <repo>
cp .env.example .env          # укажите DATABASE_URL
npm ci
npm run dev                   # http://localhost:3000
```

Таблицы и демо-данные создаются сами при первом запросе (`src/db/bootstrap.ts` +
`src/lib/seed.ts`), поэтому `drizzle-kit push` нужен только если вы меняете схему
и хотите применить её без перезапуска. Демо-аккаунт: `demo@grib.lab` / `demo1234`.

База в Docker:

```bash
docker run -d --name grib-db -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=app_db -p 5432:5432 postgres:16
```

## Команды

| Команда | Что делает |
| --- | --- |
| `npm run dev` | дев-сервер Next.js |
| `npm run build` / `npm run start` | продакшн-сборка и запуск |
| `npm run verify` | typegen + проверка типов + линтер + сборка (то же, что CI) |
| `npm run smoke` | поднимает собранный сервер и проверяет страницы/API (нужен `npm run build`) |
| `npm run lint` | ESLint |
| `npm run db:push` | применить схему из `src/db/schema.ts` к базе |
| `npm run db:generate` | сгенерировать SQL в `drizzle/` |
| `npm run db:studio` | Drizzle Studio (просмотр таблиц) |
| `npm run desktop:prepare` | собрать runtime для десктоп-приложения в `desktop/runtime` |
| `npm run downloads:collect` | собрать установщики из `desktop/dist` в `downloads/` + manifest |
| `npm --prefix desktop install` | поставить Electron и electron-builder |
| `npm --prefix desktop start` | запустить десктоп-приложение из исходников |

## Структура

```
src/app/(site)/…      страницы пульта стримера (главная, грибы, эффекты, журнал, интеграции, скачать)
src/app/(overlay)/…   прозрачный OBS-виджет /overlay
src/app/api/…         REST: /actions, /mushrooms, /effects, /events, /integrations/*, /webhooks/*, /download/*
src/lib/game.ts       движок: эффекты, команды чата, тик брожения, реакции (изоморфный)
src/lib/server.ts     пайплайн влияния applyInfluence() — одна точка для чата, кнопок и донатов
src/lib/twitch-relay.ts       анонимный IRC-релей чата (ws)
src/lib/donationalerts.ts     OAuth 2.0 + поллинг /api/v1/alerts/donations
src/components/…      UI (MushroomTank — SVG-банка, Simulator, OverlayClient, ObsSources…)
src/db/…              схема Drizzle + bootstrap.ts (идемпотентный DDL для свежих БД)
desktop/…             Electron-оболочка (main.cjs, preload.cjs, setup.html, electron-builder.yml)
scripts/…             prepare-desktop, collect-artifacts, publish-github
docs/ARCHITECTURE.md  как всё связано: потоки данных, БД, интеграции, сборка
```

Подробнее — в [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Правила кода

- **TypeScript strict** — без `any` в новом коде; общие типы DTO лежат в `src/lib/game.ts`.
- **Серверные модули** (`db`, `fs`, `ws`, `jose`) не импортируются в клиентские компоненты.
- **Один пайплайн влияния**: любое воздействие (чат, кнопка, донат, вебхук) идёт через
  `applyInfluence()` в `src/lib/server.ts` — не добавляйте побочных путей изменения гриба.
- **Схема БД**: изменения — в `src/db/schema.ts`, затем `npm run db:generate`; не забудьте
  добавить идемпотентные `ADD COLUMN IF NOT EXISTS` в `src/db/bootstrap.ts`, чтобы
  существующие установки обновлялись сами.
- **Тексты интерфейса** — на русском, без англицизмов там, где есть устоявшийся термин.
- **Комментарии** — по делу: объясняют «почему», а не «что».
- Перед PR: `npm run verify && npm run smoke`.

## Типовые задачи

**Новый эффект (команда чата или донат).** Проще всего через UI: «Эффекты» → «Новый эффект»
(код, иконка, дельты, кулдаун, порог суммы). Если эффект нужен «из коробки» — добавьте его в
`DEFAULT_EFFECTS` (`src/lib/game.ts`), в алиасы `EFFECT_ALIASES` (команда чата) и, при
необходимости, в `effectForAmount()` (сопоставление суммы доната).

**Новая страница.** Создайте файл в `src/app/(site)/…` — layout с шапкой и подвалом применится сам.
Для полноэкранных виджетов используйте группу `(overlay)`.

**Миграция БД.** `src/db/schema.ts` → `npm run db:generate` → применить `npm run db:push`
→ продублировать безопасные DDL-инструкции в `src/db/bootstrap.ts`.

**Изменения в десктоп-оболочке.** Правьте `desktop/main.cjs` / `preload.cjs` / `setup.html`,
затем:

```bash
npm run build && npm run desktop:prepare
npm --prefix desktop start          # запуск из исходников
cd desktop && npm run dist:linux    # или dist:win / dist:mac
```

## Коммиты и ветки

- Ветка по умолчанию — `main` (защищена, изменения только через PR).
- Рабочие ветки: `feat/…`, `fix/…`, `docs/…`, `chore/…`.
- Сообщения коммитов — [Conventional Commits](https://www.conventionalcommits.org/ru/):
  `feat(effects): эффект «Потрясти банку»`, `fix(overlay): чат-тикер не перекрывает банку`,
  `chore(deps): обновление зависимостей`.
- Один PR — одна логическая задача. Описание заполняйте по шаблону.

## Релизы

Релиз собирается автоматически по тегу:

```bash
npm version patch --no-git-tag-version    # поднять версию в package.json и desktop/package.json
git commit -am "chore(release): 1.0.1"
git tag v1.0.1 && git push origin main --tags
```

Workflow `.github/workflows/release.yml` соберёт AppImage, deb, rpm, Windows (NSIS + portable)
и macOS DMG и прикрепит их к GitHub Release. CI (`.github/workflows/ci.yml`) на каждом push
проверяет типы, линтер, сборку и поднимает встроенный сервер для дымового теста.

## Вопросы

Открывайте issue с меткой `question` — или начните обсуждение в PR. Мы за дружелюбный тон:
см. [Кодекс поведения](CODE_OF_CONDUCT.md).
