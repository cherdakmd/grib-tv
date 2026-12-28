# Архитектура Гриб.TV

Документ для разработчиков: как устроены слои, почему приняты такие решения и где что менять.

## Общая картина

```
                    Зритель Twitch                Донатер DA            Стример
                         │                            │                    │
           Баллы канала (Helix + EventSub)   OAuth + поллинг / вебхук      │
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

| Слой                    | Где                                                                                                                                    | Ответственность                                                                                                                                                  |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Движок (изоморфный)     | `src/lib/game.ts`                                                                                                                      | типы DTO, каталог эффектов, настроение и токсичность, правила «только донаты и баллы», тик брожения, применение дельт, мутации, реплики (включая токсичные), форматирование |
| Twitch по коду          | `src/lib/integrations/twitch-device.ts`                                                                                                | Device Code Flow: сессии `device_code` в памяти, опрос `/oauth2/token`, сохранение токена с правом наград                                                        |
| Награды за баллы        | `src/lib/twitch-rewards.ts`                                                                                                            | Helix `custom_rewards`: создание/обновление наград, опрос `UNFULFILLED`, `applyInfluence` + `FULFILLED`, статус для `/integrations`                              |
| Питомец (тамагочи)      | `src/lib/game.ts`                                                                                                                      | стадии и возраст, сытость/чистота/бодрость, сон, испарение, вылупление                                                                                           |
| Объём банки             | `src/lib/jar.ts` (`JAR_CAPACITY_ML`, `jarStateOf`, `spoilFactorFor`, `jarLossPerHour`), `game.ts` (`applyTick`/`applyDeltas`, `isDead`) | 3 литра — потолок: перелив даёт порчу ×5 и слив через край, испарение сушит, сушь убивает; смерть ставит `died_at`, отпаивание снимает и теряет 6 % роста         |
| Коллекция               | `src/lib/cosmetics.ts` (`COSMETICS`, `isUnlocked`, `collectionProgress`), `src/components/Wardrobe.tsx`, `CosmeticLayer.tsx`, `/look`   | 43 предмета (шляпки, наряды, стёкла, реплики), открываются прогрессом питомца; рендер — отдельный SVG-слой 320×400 поверх любой из пяти отрисовок                 |
| Настройки (хаб)         | `src/app/(site)/settings/page.tsx` → `src/components/SettingsHub.tsx` (`SECTIONS`, `Spoiler` на `<details>`, `LinkRow`), баннер `MovedToSettings` в `(site)/layout.tsx` | один экран вместо семи: разделы `sound`/`voice`/`overlay`/`integrations`/`pet`/`data`/`account`, якоря `#settings-*`; старые маршруты живы, сверху баннер со ссылкой на раздел |
| Голос: нейросеть       | `src/lib/voice/piper.ts` (реестр моделей, манифест, кэш ONNX-сессий, очередь инференса, `piperSpeak`), `src/lib/voice/engine.ts` (eSpeak-NG WASM — только фонемы IPA), `src/lib/voice/index.ts` (`synthesizeWav`), `src/app/api/voice/{tts,catalog,install}/route.ts`, `src/instrumentation.ts` (прогрев словарей и модели) | голоса Piper (VITS в ONNX, 22 кГц) считает `onnxruntime-node`; текст → фонемы через eSpeak (`text_to_phonemes`), id фонем — из `phoneme_id_map` конфига голоса; темп = `length_scale` (1/rate); модели лежат в `GRIB_VOICES_DIR` (`<данные>/voices`), ставятся из каталога (`POST /api/voice/install {preset}` → 202 с фоновой задачей, прогресс по `GET ?job=`; каталог из 24 голосов в 5 группах, источники проверяются параллельно: HF, hf-mirror.com, GitHub-набор `.zip` + прокси; свой сетевой клиент `src/lib/voice/net.ts` — DNS-фолбэк на публичные резолверы, HTTP-прокси, таймауты и русские ошибки, `src/lib/voice/zip.ts` — чтение архива без зависимостей), по ссылке (`{url}`) или файлом (multipart `onnx`+`json`); после прогрева 0.17–0.2 с на фразу |
| Память питомца          | `src/lib/memory.ts` (`pet_memory`)                                                                                                     | kindness/harm по зрителям, тон реплик                                                                                                                            |
| Конфиг оверлея          | `src/lib/overlay.ts` (`OverlayConfig` v2, `DEFAULT_BLOCKS`, `BLOCK_META`, `blockTheme`)                                                | 6 независимых блоков (jar/info/stats/goal/alerts/feed) со своими `pos/width/scale/font/fontScale/accent/textColor/panel/radius`; разбор и сборка URL, пресеты, совместимость со старыми `pos`/`width` |
| Студия оверлея          | `src/components/OverlayStudio.tsx`, `/overlay-studio`                                                                                  | редактор по вкладкам: блоки, сбор средств (полоса/кольцо), донат-всплывашки (свой заголовок, стиль, анимация, звук), лента, сцена, звук и голос, пресеты, демо-донат |
| Рост питомца            | `src/lib/game.ts` → `applyTick`, `GROWTH_PER_SECOND`, `growthPace`, `nextStage`, `hoursToNextStage`                                    | непрерывный прирост при хорошем уходе (~2 суток на полный путь), слои SCOBY по возрасту, пороги стадий в `STAGES`                                                |
| Расписание роста        | `applyTick(m, dt, { live })`, `isLiveNow`, `OFFLINE_GROWTH_FACTOR = 0.35`, `LIVE_WINDOW_MINUTES = 10`                                  | полная скорость, если в банке была жизнь за 10 минут (последняя запись `influence_events`); в тишине — 35 %                                                      |
| Журнал роста            | `growth_log` в `mushrooms` (JSON `[{t, g}]`), `withGrowthPoint` / `parseGrowthLog` / `growthDelta`, `src/components/GrowthChart.tsx`   | точка раз в 15 минут, до 240 точек, график на `/stats`; `StatsDTO.now` из `getStats` — чтобы рендер был чистым                                                   |
| Недельная сводка        | `growthDaily`, `growthWeekSummary` в `src/lib/game.ts`, `src/components/GrowthWeek.tsx`                                                | прирост по локальным дням из журнала, конец суток — 23:59:59.999; неполные дни (первый в журнале и сегодняшний) помечаются полосками                             |
| Звук | `src/lib/sound.ts` (25 сигналов, 7 тембров, `cueForEvent`, `donationCue`/`DONATION_TIERS`, `SoundBindings`/`resolveCue`/`cueToPlay`, `SOUND_PRESETS`, `soundSummary`), `src/lib/sound-engine.ts` (Web Audio: шина `master → лимитер → выход`, процедурный зал, даккинг, анализатор, троттлинг), `src/lib/use-sound.ts` (хуки), `SoundStudio` на `/sound` | синтез без медиафайлов; **своя раскладка**: событию → любой сигнал или «без звука»; **громкость по группам** (`groupVolume`, итог = `cueVolume` × микшер); **микшер**: `reverb`, `stereo`, `duckVoice`/`duckLevel` (сигналы уходят вниз под фразу голоса); настройки в `app_settings.sound`, локальная копия в localStorage; оверлей слушает `?sound=1&vol=&pack=&rev=&stereo=&duck=` |
| Анимации реакций | `src/lib/reactions.ts` (`TANK_REACTIONS`, `tankReactionFor`, `actionClass`), `src/components/TankReactions.tsx`, `src/lib/use-tank-reaction.ts` | 25 реакций по кодам эффектов, 5 движений банки; частицы — детерминированная раскладка (без `Math.random` в рендере), классы и keyframes — `globals.css` |
| Ошибки и границы | `src/app/error.tsx`, `src/app/global-error.tsx`, `src/app/not-found.tsx` | падение рендера показывает русскую страницу с «Попробовать снова» и кодом ошибки вместо системного «Application error»; `/global-error` работает даже при падении корневого layout и верстается инлайном |
| Проверка звука | `npm run sound:check` (`scripts/sound-check.ts`) | Web Audio подменяется заглушкой (`DynamicsCompressor`, `Convolver`, `StereoPanner`, `Analyser`, `setTargetAtTime`): 200 связок «тембр × сигнал», тишина при громкости 0, резюм спящего контекста, лимитер и зал в шине, отключение панорамы в моно, троттлинг чата против донатов, нормализация микшера, пресеты, разбор `rev/stereo/duck` в ссылке оверлея, покрытие всех 21 эффекта `DEFAULT_EFFECTS` и четырёх ступеней донатов; гоняется в CI |
| Отрисовка банки         | `src/components/MushroomTank.tsx` → `mushroom/RealTank.tsx` / `ToonTank.tsx` / `PixelTank.tsx` / `NeonTank.tsx` / `WatercolorTank.tsx` | выбирает стиль по `look.art` (`real` / `toon` / `pixel` / `neon` / `watercolor`), геометрия из `src/lib/game.ts`, общие функции рисования — `mushroom/shapes.ts` |
| Анимации сцены          | `src/app/globals.css` (`jelly-sway`, `eye-lid`, `caustic-*`, `glass-sweep`, `mote`, `droplet-slide`, `tank-aura`, `ambient-spore`, `react-*`, `tank-jolt/shake/tilt/pulse/glow`) | только transform/opacity, отключаются при `prefers-reduced-motion`                                                                                               |
| Болезни и лечение       | `src/lib/game.ts` (`ailmentsOf`), `src/lib/server.ts` (`syncAilments`)                                                                 | состояния выводятся из показателей, переходы пишутся в журнал                                                                                                    |
| Уведомления             | `src/lib/telegram.ts` (`notifyTelegram`, `sendTelegramMessage`), `/api/integrations/telegram`, `TelegramCard`                          | токен `@BotFather` + chat id в `integration_tokens` (provider `telegram`), наружу — маска; события: стадия, вылупление, болезнь; сбой отправки не ломает тик     |
| Забота с пульта         | `src/app/api/care/route.ts`, `src/components/TamagotchiPanel.tsx`                                                                      | кнопки ухода без кулдаунов и антиспама                                                                                                                           |
| Жизненный цикл в движке | `src/lib/server.ts`                                                                                                                    | `hatchIfReady`, системные события «стадия выросла», ускорение споры заботой                                                                                      |
| Цели эфира              | `src/lib/goals.ts`                                                                                                                     | метрики и прогресс из журнала, авто-закрытие с системным событием                                                                                                |
| Статистика эфира        | `src/lib/stats.ts`                                                                                                                     | агрегаты за период: донаты, награды за баллы (поле `commands` для совместимости), зрители, мутации, настроение                                                    |
| Резервные копии         | `src/lib/backup.ts`                                                                                                                    | экспорт без секретов и полное восстановление с подтверждением                                                                                                    |
| Тарифы и платное        | `src/lib/plans.ts` (`PLANS`, `hasEntitlement`, `cloudSlots`, `PLAN_LIMITS`), `users.plan`, `docs/CLOUD.md`                              | единственная проверка возможностей; механика игры бесплатна всегда, платными будут косметика сверх базовой, облачные слоты и премиальные голоса; оплаты пока нет |
| Статистика донатов      | `src/lib/donations-stats.ts`                                                                                                           | цель эфира и топ донатеров из таблицы `donations` (без кэша, по текущей валюте)                                                                                  |
| Пайплайн влияния        | `src/lib/server.ts`                                                                                                                    | `applyInfluence()` — единственная точка изменения гриба; запросы/мапперы DTO; `getActiveMushroomRow()`, `tickAndPersist()`                                       |
| Интеграции              | `src/lib/integrations/apps.ts`, `integrations/twitch.ts`, `integrations/donations.ts`, `donationalerts.ts`, `twitch-rewards.ts`        | ключи OAuth-приложений из UI, Twitch OAuth/токен, авто-обновление токенов, награды за баллы (Helix + EventSub), поллинг и вебхуки донатов                        |
| Мастер настройки        | `src/lib/setup.ts`, `/setup`, `SetupWizard.tsx`                                                                                        | пошаговый установщик: состояние шагов выводится из реальных данных, прогресс — в `app_settings`                                                                  |
| Доступ к данным         | `src/db/schema.ts`, `src/db/index.ts`, `src/db/bootstrap.ts`                                                                           | Drizzle-схема, пул `pg`, идемпотентный DDL для свежих/старых БД                                                                                                  |
| Аутентификация          | `src/lib/auth.ts`                                                                                                                      | bcrypt-хеши, JWT (`jose`) в httpOnly-cookie, `getSession()`                                                                                                      |
| Начальные данные        | `src/lib/seed.ts`                                                                                                                      | идемпотентный сид: демо-стример, 3 гриба, 10 эффектов, история эфира                                                                                             |
| HTTP-слой               | `src/app/api/**`                                                                                                                       | тонкие route-хендлеры: валидация входа → вызов сервиса → JSON                                                                                                    |
| UI пульта               | `src/app/(site)/**`, `src/components/**`                                                                                               | серверные страницы + клиентские острова (Simulator, формы, панели)                                                                                               |
| OBS-оверлей             | `src/app/(overlay)/**`, `src/components/OverlayClient.tsx`                                                                             | прозрачный виджет, свои query-параметры, без шапки и подвала                                                                                                     |
| Десктоп                 | `desktop/main.cjs`, `preload.cjs`, `setup.html`                                                                                        | запуск встроенного сервера, трей, меню, окно настройки БД, оверлей поверх окон                                                                                   |

## Пайплайн влияния

`applyInfluence(input)` в `src/lib/server.ts` — сердце приложения. Вход:

```ts
{ source: "web" | "donation_alerts" | "twitch_pubsub" | "channel_points" | "system",
  actorName?, message?, effectCode?, amount?, currency?, externalId?, mushroomId?, userId?, ownerControl? }
```

Шаги:

1. **Идемпотентность.** Если передан `externalId` (например `da-<id>`), проверяем `donations` —
   повторная доставка вебхука возвращает `{ duplicate: true }`, ничего не меняя.
2. **Выбор гриба.** Явный `mushroomId` или активный гриб (`is_active = true`).
3. **Тик времени.** `tickAndPersist()` догоняет брожение за прошедшие секунды.
4. **Определение эффекта.** Явный `effectCode` → сумма доната (`effectForAmount`). Если нет ни того,
   ни другого (например пришло сообщение чата) — `400 commands_disabled`: гриб слушает только донаты
   и награды за баллы канала.
5. **Кулдаун.** Для бесплатных действий — серверная проверка по `(гриб, автор, эффект, время)`.
6. **Применение.** Дельты к характеристикам, мутация окраски/стадии, переименование.
7. **Запись.** Строка в `influence_events` (с дельтами и репликой) и, для донатов, в `donations`.
8. **Ответ.** `{ mushroom, event, donationId, reaction }` — клиент сразу обновляет UI.

Добавляя новое воздействие, расширяйте шаг 4, а не создавайте параллельный путь изменения гриба.

## Модель данных

| Таблица              | Назначение                     | Ключевые поля                                                                                                                                                                                                                                                                 |
| -------------------- | ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `users`              | стримеры и зрители             | `email`, `username`, `password_hash`, `role`, `twitch_channel`                                                                                                                                                                                                                |
| `mushrooms`          | культуры SCOBY                 | характеристики, `stage`, `mutation`, `liquid_color`, `is_active`; внешность: `jar_shape`, `scoby_tone`, `eye_style`, `accessory`, `pattern`, `fizz`, `art` (стиль графики: `real`/`toon`/`pixel`/`neon`/`watercolor`), `neon_accent`, `neon_scan`, `pixel_palette`, `tagline` |
| `effects`            | каталог воздействий (CRUD)     | `code`, `source`, `min_amount`, `cooldown_seconds`, `deltas` (jsonb), `special`                                                                                                                                                                                               |
| `influence_events`   | журнал эфира                   | `source`, `actor_name`, `effect_code`, `deltas`, `reaction`, `created_at`                                                                                                                                                                                                     |
| `donations`          | нормализованные донаты         | `external_id` (уникальный), `amount`, `currency`, `status`                                                                                                                                                                                                                    |
| `app_settings`       | настройки стрима (одна строка) | канал, пороги сумм, валюта, флаги релея, прогресс мастера (`setup_step`, `setup_completed_at`, `setup_overlay_done`), токен универсального вебхука                                                                                                                            |
| `provider_apps`      | OAuth-приложения провайдеров   | `provider` (уникальный), `client_id`, `client_secret`, `redirect_uri`                                                                                                                                                                                                         |
| `integration_tokens` | токены провайдеров             | `provider` (уникальный), `access_token`, `refresh_token`, `expires_at`, `meta` (`login`, `mode`, `scopes`), `last_sync_at`                                                                                                                                                    |

Особенности:

- `effects.deltas` и `influence_events.deltas` — `jsonb`: движок читает произвольные ключи
  (`health`, `happiness`, `fermentation`, `growth`, `sugarGrams`, `volumeMl`).
- `mushrooms.growth` — `double precision` (плавный рост), остальные характеристики — целые.
- `mushrooms.growth_log` — `text` с JSON-массивом точек `{t, g}` (раз в 15 минут, ≤ 240 точек):
  график истории роста на `/stats` и восстановление при бэкапе. Старые базы получают колонку
  через идемпотентный `ADD COLUMN IF NOT EXISTS` в `src/db/bootstrap.ts`.
- Внешность гриба хранится текстовыми ключами (`JAR_SHAPES`, `SCOBY_TONES`, `EYE_STYLES`,
  `ACCESSORIES`, `PATTERNS` в `game.ts`) и нормализуется `normalizeLook()` на входе API — мусор
  из запросов не попадает в базу, а рендер всегда получает валидный пресет.
- Токен Telegram-бота лежит в `integration_tokens.access_token` (provider `telegram`), chat id и
  переключатели — в `meta`; наружу отдаётся только маска и флаг «включено». Ошибки отправки
  пишутся в `meta.lastError`, чтобы карточка не врала «всё хорошо».
- Звук живёт в `app_settings.sound` (JSON: `enabled`, `volume`, `pack`, `groups`, `groupVolume`, `bindings`, `reverb`, `stereo`, `duckVoice`, `duckLevel`) — одной строкой,
  чтобы пульт и оверлей читали одно и то же; локальная копия в localStorage нужна только для
  мгновенной реакции без перезагрузки.
- `provider_apps.client_secret` хранится в локальной базе (десктоп) или в БД деплоя; наружу
  отдаётся только маска и флаг `hasSecret`. Для серверных установок по-прежнему работают
  переменные окружения — `getCredentials()` смешивает источники (БД приоритетнее).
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

**Приложения и токены.** Оба провайдера настраиваются без `.env`:

```
/setup или /integrations
   │  Client ID + Secret + Redirect URI
   ▼
PUT /api/integrations/apps ──► provider_apps (БД) ◄── env fallback (TWITCH_*, DONATIONALERTS_*)
   │
   ├─ Twitch: GET /api/integrations/twitch/oauth/start → authorize → callback → refresh_token
   │          или POST /api/integrations/twitch { token } → validate → meta {login, mode:"manual"}
   │
   └─ DonationAlerts: /api/integrations/donationalerts/oauth/start → callback → refresh_token
```

`getCredentials(provider)` в `src/lib/integrations/apps.ts` — единственное место, где решается,
откуда взять ключи: сначала строка в `provider_apps`, затем переменные окружения. Секреты никогда
не уходят в браузер: DTO содержит `clientId`, маску секрета и `hasSecret`.

**Twitch.** IRC-релея больше нет (1.15.0): чат не читается и не пишется, команд нет. Токен нужен
только ради наград за баллы — `getTwitchAccessToken()` обновляет access token по `refresh_token`,
когда до истечения остаётся меньше 5 минут. Выкупы приходят двумя путями: опрос
`/channel_points/custom_rewards/redemptions?status=UNFULFILLED` (`pollRewardRedemptions`) и EventSub-колбэк
`/api/integrations/twitch/event` (при заданном `TWITCH_EVENTSUB_SECRET` колбэк проверяет
HMAC-подпись и свежесть сообщения); оба используют один и тот же `externalId` `twitch-redemption:<id>`,
поэтому повторная доставка не двигает гриб дважды.

**Голос: какой движок говорит.** `parseVoice` (`src/lib/voice/catalog.ts`) — единственное место, где
решается смысл строки голоса: `""` — Piper с голосом по умолчанию, `piper:<id>` — конкретная модель,
`system` — осознанно выбранный Web Speech, любое имя — конкретный системный голос (старые настройки).
Пустая строка раньше означала системный голос, из-за чего при отсутствии русского системного голоса
гриб говорил украинским. `defaultVoiceId()` (`src/lib/voice/piper.ts`) предпочитает русскую модель,
`listPiperVoices()` сортирует русские первыми, а `pickVoice()` в `use-speech.ts` не берёт чужой голос:
нет русского — молчим и показываем подсказку. Диагностика (`voice-engine`) сообщает, какой голос
реально заговорит, и предупреждает про нерусскую модель.

**Голос: рамки синтеза.** `/api/voice/tts` доступен без входа (его зовёт оверлей в OBS), поэтому
`src/lib/voice/guard.ts` держит не больше двух одновременных синтезов и 90 запросов в минуту на
адрес: перегрузка отвечает 429 с `Retry-After` вместо того, чтобы растянуть эфир.

**Донаты.**

- `syncDonationAlerts()` берёт валидный токен (`getDaAccessToken` → refresh при необходимости),
  тянет `/api/v1/alerts/donations?page=1` и применяет новые алерты (дедупликация `da-<id>`).
- `/api/webhooks/donationalerts` принимает официальный объект и Centrifugo-обёртку; если в настройках
  задан `da_webhook_secret`, обязателен `x-webhook-secret` / `?secret=`.
- `/api/webhooks/donations?token=…` — универсальный путь: `normalizeGenericDonation()` понимает
  `name/donor/username`, `amount/sum/value`, `comment/text`, `id/external_id`; токен — случайные
  18 байт (`grib_…`), сравнение constant-time, перегенерация — на `/integrations`.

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

- Порт выбирается свободный (по умолчанию 3789), `HOSTNAME=127.0.0.1` — наружу не слушаем, но окно
  и все ссылки используют `http://localhost:<порт>`: Twitch OAuth принимает HTTP-redirect только для
  `localhost`, а `127.0.0.1` консоль отклоняет. Chromium пинится к IPv4 через `host-resolver-rules`.
- При первом запуске (`config.setupWizardShown !== true`) главное окно открывает `/setup`;
  мастер доступен из трея, меню (`Ctrl+6`, `F2`) и с главной страницы сайта.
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
  `/setup`, `/login`, `/overlay`, бандл `/api/mushrooms/active`, OAuth-приложения и статус Twitch,
  вход демо-аккаунтом, шаги мастера с токеном вебхука, сохранение внешности гриба, универсальный
  вебхук (401 без токена → 200 с токеном), эффект из пульта, отказ чат-командам (`400 commands_disabled`),
  донат без `effectCode`, награду за баллы и прозрачность оверлея. Работает без
  браузера — только `fetch`, поэтому годится для CI.
- Автотестов бизнес-логики пока нет: движок (`src/lib/game.ts`) чистый и изоморфный —
  это первое место, куда стоит добавить unit-тесты (`node --test` или vitest).

## Куда развивать дальше

- Больше реакций и живых сцен: сейчас на каждый эффект одна вспышка — можно добавить вариации.
- DonationAlerts WebSocket (Centrifugo) вместо поллинга (refresh-токен уже реализован).
- Хранение агрегатов (топ донатеров, история стадий) отдельными таблицами.
- Шифрование `provider_apps.client_secret` ключом из `AUTH_SECRET` (сейчас — доверенная БД).
- Автотесты движка и e2e на Playwright для пульта и оверлея.
- Подпись сборок (Windows — сертификат, macOS — нотаризация) в release-workflow.
