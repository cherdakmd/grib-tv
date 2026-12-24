# 🍄 ГРИБ.TV — симулятор чайного гриба для стримеров

Живой SCOBY, которым управляют зрители. Команды Twitch-чата кормят гриба, донаты DonationAlerts
запускают щедрые эффекты и мутации. Всё это выводится в OBS через оверлеи, а управлять можно
из веб-сайта или десктоп-приложения.

[![CI](https://github.com/OWNER/grib-tv/actions/workflows/ci.yml/badge.svg)](https://github.com/OWNER/grib-tv/actions/workflows/ci.yml)
[![Desktop release](https://github.com/OWNER/grib-tv/actions/workflows/desktop-release.yml/badge.svg)](https://github.com/OWNER/grib-tv/actions/workflows/desktop-release.yml)

> Замени `OWNER` на свой логин GitHub в бейджах выше.

## Что входит

| Часть | Что делает | Где |
|---|---|---|
| **Веб-сайт** | Симулятор, CRUD грибов и эффектов, журнал, интеграции, OBS-гайд | `src/` (Next.js 16, React 19, Tailwind 4) |
| **База** | Пользователи, грибы, эффекты, события, донаты, настройки | PostgreSQL + Drizzle ORM (`src/db/`) |
| **OBS-оверлеи** | Полный, донат-алерт, чат, виджет — прозрачный фон для Browser Source | `src/app/(obs)/`, `desktop/overlay/` |
| **Интеграции** | Twitch OAuth, EventSub-вебхук, DonationAlerts OAuth, вебхук донатов | `src/app/api/` |
| **Десктоп-приложение** | Electron: пульт, Twitch-бот, локальные оверлеи, DonationAlerts | `desktop/` |
| **Релизы** | Установщики Windows / macOS / Linux по тегу | `.github/workflows/desktop-release.yml` |

Подробнее об устройстве — в [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Быстрый старт (разработка)

Нужны: **Node.js 22+**, **Docker** (или свой PostgreSQL 16), **git**.

```bash
git clone https://github.com/OWNER/grib-tv.git
cd grib-tv

cp .env.example .env         # при необходимости поправь значения
docker compose up -d         # PostgreSQL на localhost:5432
npm install
npm run db:push              # создать таблицы
npm run dev                  # http://localhost:3000
```

Демо-аккаунт: **demo@grib.lab / demo1234** (его создаёт сид при первом запуске).

### Десктоп-приложение в разработке

```bash
cd desktop
npm install
npm start                    # окно пульта + локальный сервер на 127.0.0.1:8765
npm test                     # юнит-тесты движка
```

## Команды

| Команда | Что делает |
|---|---|
| `npm run dev` | Сайт в режиме разработки |
| `npm run build` / `npm start` | Production-сборка и запуск |
| `npm run db:push` | Синхронизировать схему `src/db/schema.ts` с базой |
| `npm run typecheck` | Проверка типов TypeScript |
| `npm run lint` | ESLint (правила Next.js и React) |
| `npm test` | Тесты десктоп-движка |
| `npm run check` | typecheck + lint + тесты — перед коммитом |
| `npm run desktop:start` | Запустить десктоп-приложение |
| `npm run desktop:dist` | Собрать AppImage и deb (Linux) |

## Переменные окружения

Полный список с комментариями — в [`.env.example`](.env.example).

| Переменная | Обязательна | Назначение |
|---|---|---|
| `DATABASE_URL` | да | Строка подключения к PostgreSQL |
| `AUTH_SECRET` | да в продакшене | Ключ подписи сессий (JWT). Без него используется небезопасный dev-ключ |
| `TWITCH_CLIENT_ID` / `_SECRET` / `TWITCH_REDIRECT_URI` | нет | Вход через Twitch |
| `DONATIONALERTS_CLIENT_ID` / `_SECRET` / `_REDIRECT_URI` | нет | Вход через DonationAlerts |
| `DESKTOP_RELEASES_URL` | нет | Страница релизов с установщиками (кнопки на `/download`) |

Секреты никогда не коммитятся: `.env` и `.env.local` уже в `.gitignore`.

## Структура репозитория

```
src/
  app/
    (site)/        страницы сайта (шапка и подвал)
    (obs)/         OBS-оверлеи (без шапки, прозрачный фон)
    api/           REST API, вебхуки, OAuth
  components/      UI-компоненты (симулятор, формы, оверлеи)
  db/              схема Drizzle и подключение к PostgreSQL
  lib/             движок игры (game.ts), сервисы, авторизация, сид
desktop/           Electron-приложение (отдельный npm-проект)
scripts/           публикация на GitHub
.github/workflows/ CI (проверки) и релизы (установщики)
docs/              документация для разработчиков
```

## Выпуск версии

1. Обнови версию в `package.json` и `desktop/package.json`, запиши изменения в [CHANGELOG.md](CHANGELOG.md).
2. Проверь: `npm run check` и `cd desktop && npm test`.
3. Создай тег и запушь его:
   ```bash
   git tag -a v1.1.0 -m "ГРИБ.TV v1.1.0"
   git push origin v1.1.0
   ```
4. Workflow `desktop-release` соберёт установщики для Windows, macOS и Linux и прикрепит их к релизу.

Первая публикация с нуля — скриптом [`scripts/publish-github.sh`](scripts/publish-github.sh):
`GITHUB_TOKEN=… GITHUB_OWNER=… ./scripts/publish-github.sh`.

## Известные ограничения

- Подпись вебхуков не проверяется: EventSub (Twitch) и вебхук DonationAlerts пока принимают любой запрос. Перед открытым продакшеном нужно проверять подпись (см. [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md#безопасность)).
- Донаты DonationAlerts на сайте подтягиваются вручную (кнопка «Синхронизировать»), в десктопе тоже по кнопке.
- Установщики не подписаны сертификатами: Windows SmartScreen и macOS Gatekeeper покажут предупреждение.
- Демо-аккаунт и dev-ключ `AUTH_SECRET` предназначены только для локальной разработки.

## Лицензия

MIT — см. [LICENSE](LICENSE). Вклад приветствуется, см. [CONTRIBUTING.md](CONTRIBUTING.md).
