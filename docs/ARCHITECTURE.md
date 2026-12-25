# Архитектура Гриб.TV

Документ для разработчиков: как устроены слои, почему приняты такие решения и где что менять.

## Общая картина

```
                    Зритель Twitch                Донатер DA            Стример
                         │                            │                    │
              IRC-релей (ws) / EventSub      OAuth + поллинг / вебхук      │
                         │                            │                    │
                         └──────────────┬─────────────┘                    │
                                        ▼                                  ▼
                             POST /api/actions ◄──── пульт (React) ──── веб-интерфейс
                                        │                                  │
                                        ▼                                  │
                         applyInfluence() — единый пайплайн               │
                    (гриб, эффект, дельты, кулдаун, запись в журнал)      │
                                        │                                  │
                    ┌───────────────────┼───────────────────┐              │
                    ▼                   ▼                   ▼              ▼
             influence_events      donations          mushrooms      app_settings
                    └─────────────── PostgreSQL (Drizzle) ──────────┘
                                        │
                                        ▼
                        GET /api/mushrooms/active (бандл) ──► пульт (поллинг 4 c)
                                                          └──► /overlay (поллинг 2.5 c)
```

Приложение — один Next.js-процесс (App Router), который умеет работать и как сайт, и как
встроенный сервер внутри Electron. Отдельного бэкенда и брокера нет: состояние живёт в PostgreSQL,
а «реалтайм» сделан коротким поллингом бандла симулятора.

## Слои

| Слой | Где | Ответственность |
| --- | --- | --- |
| Движок (изоморфный) | `src/lib/game.ts` | типы DTO, каталог эффектов по умолчанию, парсер команд чата, тик брожения, применение дельт, мутации, реплики, форматирование |
| Пайплайн влияния | `src/lib/server.ts` | `applyInfluence()` — единственная точка изменения гриба; запросы/мапперы DTO; `getActiveMushroomRow()`, `tickAndPersist()` |
| Интеграции | `src/lib/twitch-relay.ts`, `src/lib/donationalerts.ts` | IRC-релей чата на `ws`, OAuth 2.0 и поллинг донатов |
| Доступ к данным | `src/db/schema.ts`, `src/db/index.ts`, `src/db/bootstrap.ts` | Drizzle-схема, пул `pg`, идемпотентный DDL для свежих/старых БД |
| Аутентификация | `src/lib/auth.ts` | bcrypt-хеши, JWT (`jose`) в httpOnly-cookie, `getSession()` |
| Начальные данные | `src/lib/seed.ts` | идемпотентный сид: демо-стример, 3 гриба, 10 эффектов, история эфира |
| HTTP-слой | `src/app/api/**` | тонкие route-хендлеры: валидация входа → вызов сервиса → JSON |
| UI пульта | `src/app/(site)/**`, `src/components/**` | серверные страницы + клиентские острова (Simulator, формы, панели) |
| OBS-оверлей | `src/app/(overlay)/**`, `src/components/OverlayClient.tsx` | прозрачный виджет, свои query-параметры, без шапки и подвала |
| Десктоп | `desktop/main.cjs`, `preload.cjs`, `setup.html` | запуск встроенного сервера, трей, меню, окно настройки БД, оверлей поверх окон |

## Пайплайн влияния

`applyInfluence(input)` в `src/lib/server.ts` — сердце приложения. Вход:

```ts
{ source: "web" | "twitch_chat" | "donation_alerts" | "twitch_pubsub" | "system",
  actorName?, message?, effectCode?, amount?, currency?, externalId?, mushroomId?, userId? }
```

Шаги:

1. **Идемпотентность.** Если передан `externalId` (например `da-<id>`), проверяем `donations` —
   повторная доставка вебхука возвращает `{ duplicate: true }`, ничего не меняя.
2. **Выбор гриба.** Явный `mushroomId` или активный гриб (`is_active = true`).
3. **Тик времени.** `tickAndPersist()` догоняет брожение за прошедшие секунды.
4. **Определение эффекта.** Явный `effectCode` → сумма доната (`effectForAmount`) → парсер команды
   чата (`parseChat`) → `chat`/`help`/`rename`.
5. **Кулдаун.** Для бесплатных действий — серверная проверка по `(гриб, автор, эффект, время)`.
6. **Применение.** Дельты к характеристикам, мутация окраски/стадии, переименование.
7. **Запись.** Строка в `influence_events` (с дельтами и репликой) и, для донатов, в `donations`.
8. **Ответ.** `{ mushroom, event, donationId, reaction }` — клиент сразу обновляет UI.

Добавляя новое воздействие, расширяйте шаг 4, а не создавайте параллельный путь изменения гриба.

## Модель данных

| Таблица | Назначение | Ключевые поля |
| --- | --- | --- |
| `users` | стримеры и зрители | `email`, `username`, `password_hash`, `role`, `twitch_channel` |
| `mushrooms` | культуры SCOBY | характеристики, `stage`, `mutation`, `liquid_color`, `is_active` |
| `effects` | каталог воздействий (CRUD) | `code`, `source`, `min_amount`, `cooldown_seconds`, `deltas` (jsonb), `special` |
| `influence_events` | журнал эфира | `source`, `actor_name`, `effect_code`, `deltas`, `reaction`, `created_at` |
| `donations` | нормализованные донаты | `external_id` (уникальный), `amount`, `currency`, `status` |
| `app_settings` | настройки стрима (одна строка) | канал, пороги сумм, валюта, флаги релея |
| `integration_tokens` | OAuth-токены провайдеров | `provider` (уникальный), `access_token`, `expires_at`, `last_sync_at` |

Особенности:

- `effects.deltas` и `influence_events.deltas` — `jsonb`: движок читает произвольные ключи
  (`health`, `happiness`, `fermentation`, `growth`, `sugarGrams`, `volumeMl`).
- `mushrooms.growth` — `double precision` (плавный рост), остальные характеристики — целые.
- Удаление гриба каскадно чистит его события; ссылки на пользователя/эффект — `set null`,
  чтобы журнал не терялся.

## Схема и миграции

Два механизма работают вместе:

- `drizzle-kit push/generate` — для разработки (`npm run db:push`, `db:generate`);
- `src/db/bootstrap.ts` — идемпотентный DDL, который выполняется один раз при первом запросе
  (см. `ensureSeed()`), создаёт таблицы в пустой базе и добавляет новые колонки в существующие.

Поэтому при изменении схемы нужно **и** обновить `schema.ts`, **и** добавить безопасные
`CREATE TABLE IF NOT EXISTS` / `ADD COLUMN IF NOT EXISTS` в `bootstrap.ts`. Это позволяет
десктоп-приложению подниматься на любой пустой базе без ручных миграций.

## Аутентификация

- Регистрация/вход: `POST /api/auth/{register,login,logout}` (`src/app/api/auth/[action]/route.ts`).
- Пароли — bcrypt (10 раундов), сессия — JWT HS256 (`jose`) в httpOnly-cookie `grib_session`
  на 30 дней; секрет берётся из `AUTH_SECRET`.
- `getSession()` вызывается в серверных компонентах и route-хендлерах. Write-эндпоинты
  (`POST/PATCH/DELETE` грибов, эффектов, журнала, настроек, релея) требуют сессию; чтение
  симулятора и `POST /api/actions` открыты, чтобы зрители могли влиять без регистрации.

## Реалтайм без WebSocket

- Пульт (`Simulator.tsx`) опрашивает `GET /api/mushrooms/active` раз в 4 секунды.
- Оверлей (`OverlayClient.tsx`) — раз в 2.5 секунды; новые события определяет по `id`,
  проигрывает алерты и всплывающие дельты, не перезагружая страницу.
- Сервер отдаёт компактный бандл: гриб + 30 последних событий + каталог эффектов + настройки.
- Такой подход переживает сон ноутбука и перезапуск сервера (клиент просто ждёт следующий опрос),
  не требует общего состояния в памяти и одинаково работает за любым прокси.

## Внешние интеграции

**Twitch.** `connectTwitchRelay(channel)` открывает `wss://irc-ws.chat.twitch.tv:443` под
анонимным `justinfan…`, отвечает на `PING`, разбирает `PRIVMSG` и передаёт **только команды**
в `applyInfluence({ source: "twitch_chat" })`. Статус — в глобальном объекте процесса
(`relayStatus()`), чтобы переживать горячую перезагрузку модулей. Дополнительно есть EventSub-колбэк
для продакшн-развёртываний.

**DonationAlerts.** OAuth 2.0 authorization code: `/api/integrations/donationalerts/oauth/start`
ставит state-cookie и уводит на `donationalerts.com/oauth/authorize`; `callback` меняет код на
токен и сохраняет в `integration_tokens`. `POST …/sync` забирает `/api/v1/alerts/donations?page=1`
и применяет новые алерты (дедупликация по `da-<id>`). Вебхук `/api/webhooks/donationalerts`
работает без OAuth и принимает как «плоский» объект доната, так и Centrifugo-обёртку.

## Десктоп-приложение

```
Electron main ──► spawn(electron, ["runtime/server.js"], ELECTRON_RUN_AS_NODE=1, PORT, DATABASE_URL)
      │                       │
      │                       └─ Next standalone: страницы пульта, API, /overlay
      ├─ BrowserWindow(pult)  ──http://127.0.0.1:3789
      ├─ Tray + Menu (горячие клавиши, OBS-ссылка, оверлей поверх окон)
      ├─ setup.html (первый запуск) ── IPC: app:test-config / app:save-config
      └─ preload.cjs ── window.gribDesktop (версия, info, copyObsUrl, openOverlayPreview…)
```

- Порт выбирается свободный (по умолчанию 3789), `HOSTNAME=127.0.0.1` — наружу не слушаем.
- Конфиг — `userData/config.json` (строка подключения, порт, размеры окна).
- Если встроенный сервер упал — диалог «Перезапустить / Настройки / Выход».
- Сборка: `next build` (`output: "standalone"`) → `desktop:prepare` копирует рантайм в
  `desktop/runtime` → `electron-builder` упаковывает его в `resources/runtime`.

### Грабли упаковки (важно знать)

Turbopack выносит `serverExternalPackages` (`pg`, `ws`, `bcryptjs`) в синтетические пакеты
`.next/node_modules/<pkg>-<hash>` **абсолютными симлинками** на `node_modules` машины сборки.
Скопированные в приложение, они «повисают», и сервер падает с
`Failed to load external module pg-…`. `scripts/prepare-desktop.mjs` переписывает такие ссылки
в относительные (`../../node_modules/<pkg>`) и проверяет, что абсолютных не осталось.
Тот же сценарий ловит `npm run smoke` и CI.

## Тестирование и проверки

- `npm run verify` — typegen, `tsc --noEmit`, ESLint, `next build`.
- `npm run smoke` — поднимает собранный сервер (standalone) на свободном порту и проверяет:
  `/api/health`, страницы `/`, `/download`, `/mushrooms`, `/effects`, `/history`, `/integrations`,
  `/login`, `/overlay`, бандл `/api/mushrooms/active`, применение команды чата и прозрачность
  оверлея. Работает без браузера — только `fetch`, поэтому годится для CI.
- Автотестов бизнес-логики пока нет: движок (`src/lib/game.ts`) чистый и изоморфный —
  это первое место, куда стоит добавить unit-тесты (`node --test` или vitest).

## Куда развивать дальше

- Баллы канала Twitch (PubSub/Helix) как бесплатный ресурс зрителя.
- DonationAlerts WebSocket (Centrifugo) вместо поллинга; обновление токена по `refresh_token`.
- Хранение агрегатов (топ донатеров, история стадий) отдельными таблицами.
- Автотесты движка и e2e на Playwright для пульта и оверлея.
- Подпись сборок (Windows — сертификат, macOS — нотаризация) в release-workflow.
