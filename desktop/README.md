# Гриб.TV — десктоп-приложение (Electron)

Оболочка для ПК стримера: поднимает встроенный сервер Гриб.TV локально, открывает пульт в окне,
живёт в системном трее и помогает вывести прозрачный оверлей в OBS.

## Состав

| Файл | Назначение |
| --- | --- |
| `main.cjs` | главный процесс: конфиг, запуск встроенного сервера, окно, трей, оверлей поверх окон, IPC |
| `preload.cjs` | безопасный мост `window.gribDesktop` для веб-интерфейса и окна настройки |
| `setup.html` | окно «База данных»: встроенная база или внешняя PostgreSQL (показывается только по запросу или при ошибке внешней базы) |
| `electron-builder.yml` | сборка установщиков (Windows NSIS, macOS DMG, Linux AppImage/deb) |
| `icon.png`, `build/icon.png` | иконка приложения (из неё сборщик делает `.ico`/`.icns`) |
| `runtime/` | копия Next.js standalone-сервера (создаётся `npm run desktop:prepare`) |

## Запуск из репозитория

```bash
# в корне проекта
npm install
npm run build             # output: standalone
npm run desktop:prepare   # копирует сервер в desktop/runtime

cd desktop
npm install               # electron + electron-builder
npm start                 # запуск приложения
```

По умолчанию приложение стартует на **встроенной базе** (PGlite) — PostgreSQL не нужен. Чтобы принудительно
использовать внешнюю базу, задайте переменную окружения:

```bash
DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:5432/app_db npm start
```

## Как это работает

1. `main.cjs` выбирает базу: внешняя, если задан `DATABASE_URL` или выбрана в меню «База данных»
   (`config.json` → `dbMode: "external"`), иначе — **встроенная PGlite** в `userData/database`.
2. Показывает заставку, находит свободный порт (по умолчанию `3789`) и запускает `runtime/server.js` через
   Electron в режиме Node (`ELECTRON_RUN_AS_NODE=1`), передавая `PORT`, `HOSTNAME=127.0.0.1`, `DATABASE_URL`
   (пусто для встроенной базы), `GRIB_DATA_DIR`, `APP_URL`.
3. Ждёт `GET /api/health` (до 90 секунд). Этот же запрос лениво создаёт таблицы и демо-данные, поэтому
   свежая база поднимается сама.
4. Открывает пульт `http://localhost:3789` (именно `localhost`, а не `127.0.0.1`: Twitch принимает такой
   redirect по HTTP, а `127.0.0.1` отклоняет), добавляет иконку в трей.
5. **При первом запуске** вместо пульта открывает мастер настройки `/setup` (гриб → Twitch → донаты →
   OBS). Флаг `setupWizardShown` пишется в `config.json`, поэтому дальше приложение стартует сразу с пульта.
   Мастер всегда доступен из трея, меню «Гриб.TV → Мастер настройки» (`Ctrl+6`) и «Справка» (`F2`).
6. При выходе аккуратно гасит дочерний сервер.

Трей-меню: «Открыть пульт», «Показать OBS-оверлей поверх окон», «Скопировать ссылку для OBS»,
«Мастер настройки», «Интеграции и OBS», «Открыть в браузере», «Папка настроек», «Выход».

Меню приложения: разделы `Ctrl+1…6` (6 — мастер), горячие клавиши `Ctrl+Shift+O` (оверлей) и
`Ctrl+Shift+C` (ссылка для OBS), «База данных» (встроенная/внешняя) и «Справка».

## Сборка установщиков

```bash
npm run dist           # таргеты текущей ОС из electron-builder.yml
npm run dist:win       # Windows: портативный exe (собирается и с Linux, без wine)
npm run dist:win:nsis  # Windows: установщик NSIS (лучше собирать на Windows; в CI — основной)
npm run dist:mac       # macOS: DMG (нужен macOS для подписи)
npm run dist:linux     # Linux: AppImage + deb
```

Имена Windows-сборок с версии 1.2.0 фиксированы:

| Таргет | Файл | Что внутри |
| --- | --- | --- |
| NSIS (основной) | `GribTV-Setup-<version>-win-x64.exe` | ярлыки в меню и на рабочем столе, деинсталлятор, запуск после установки, данные пользователя не удаляются при удалении |
| Portable | `GribTV-Portable-<version>-win-x64.exe` | один exe без установки |

> SmartScreen на неподписанной сборке покажет предупреждение: «Подробнее» → «Выполнить в любом случае».

Готовые файлы появятся в `desktop/dist/`. Каждый билд содержит `resources/runtime` — встроенный сервер,
так что установленное приложение не требует Node.js и интернета (шрифты и ассеты упакованы).

### Публикация сборок на странице «Скачать»

```bash
# в корне репозитория, после сборки установщиков
npm run downloads:collect
```

Скрипт `scripts/collect-artifacts.mjs` копирует `.exe` / `.AppImage` / `.deb` / `.dmg` из `desktop/dist`
в `<repo>/downloads`, считает sha256 и пишет `manifest.json`. После этого страница `/download` показывает
файлы с размерами и хэшами, а `/api/download/<файл>` отдаёт их с поддержкой докачки (HTTP Range).

> Портативный exe собирается и с Linux: `npm run dist:win` отключает патч ресурсов exe
> (`--config.win.signAndEditExecutable=false`), поэтому `wine` не нужен. На Windows/в CI ресурсы
> патчатся штатно — иконка и версия попадают в файл. Для NSIS-установщика используйте Windows
> или CI (`npm run dist:win:nsis`). DMG собирается только на macOS.

## Мост для веб-интерфейса

В окне приложения доступен объект:

```js
await window.gribDesktop.info();          // { version, origin, port, packaged, platform }
await window.gribDesktop.copyObsUrl();    // скопировать OBS-ссылку в буфер обмена
await window.gribDesktop.openOverlayPreview();
await window.gribDesktop.saveConfig({ dbUrl: "postgresql://…" });
```

В браузере (вне приложения) объект отсутствует — код должен проверять его наличие.
