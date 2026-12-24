# 🍄 ГРИБ.TV — десктопное приложение

Установочная программа для стримера: пульт управления чайным грибом, Twitch-бот,
локальный сервер OBS-оверлеев и синхронизация DonationAlerts — всё на своём ПК.

## Установка (для стримеров)

| Система | Файл | Как поставить |
|---|---|---|
| Windows 10/11 | `GribTV-Setup-<версия>.exe` | Запусти и следуй мастеру. Portable-версия (`GribTV-Portable-<версия>.exe`) не требует установки |
| macOS 12+ | `GribTV-<версия>-arm64.dmg` (Apple Silicon M1+) или `GribTV-<версия>-x64.dmg` (Intel) | Перетащи в «Программы». Первый запуск: правый клик → «Открыть» |
| Linux | `GribTV-<версия>-linux.AppImage` / `.deb` | `chmod +x *.AppImage && ./GribTV-*.AppImage` или `sudo apt install ./GribTV-*.deb` |

Установщики публикуются на странице `/download` сайта и в GitHub Releases.

**Linux, AppImage не запускается с ошибкой про FUSE?** Установи `libfuse2` (`sudo apt install libfuse2`)
или запусти без FUSE: `./GribTV-*.AppImage --appimage-extract-and-run`.

## Что внутри

- **Симулятор** — живой SCOBY с брожением в реальном времени, команды чата,
  тестовые донаты и бесплатные действия с кулдаунами.
- **Грибы и эффекты** — полный CRUD: создание, редактирование, удаление, вывод в эфир.
- **Twitch** — встроенный бот на IRC (tmi.js): `!чай`, `!сахар`, `!гладить`,
  `!поговорить`, `!спой`, `!трясти`, `!имя <имя>`.
- **DonationAlerts** — OAuth-вход и синхронизация донатов через API
  (`/api/v1/alerts/donations`), дедупликация по id.
- **OBS** — локальные оверлеи `http://127.0.0.1:8765/overlay` (полный),
  `/overlay/alert`, `/overlay/chat`, `/overlay/widget`.
- **Данные** — JSON-файл в профиле пользователя (`%APPDATA%/gribtv-desktop`,
  `~/.config/gribtv-desktop` и т.д.). Не в папке установки.
- Одна копия приложения за раз; закрытие окна прячет его в трей, оверлеи продолжают работать.

## Разработка

```bash
cd desktop
npm install
npm start            # Electron-окно с пультом
npm run server       # только локальный сервер (без окна), для отладки
```

## Сборка установщиков

```bash
npm run dist:linux   # AppImage + deb        — собирается на Linux
npm run dist:win     # Setup.exe + Portable   — нативно на Windows (или CI)
npm run dist:mac     # .dmg                   — нативно на macOS (или CI)
```

Windows и macOS-установщики лучше собирать на нативных машинах: кроссплатформенная
сборка Windows-инсталлятора с Linux требует Wine, который не всегда работает.
Для этого есть GitHub Actions workflow `.github/workflows/desktop-release.yml`.

## Выпуск новой версии

1. Увеличь `version` в `desktop/package.json`.
2. Создай тег и запушь его: `git tag v1.0.1 && git push origin v1.0.1`.
3. Workflow соберёт `.exe`, `.dmg`, `AppImage`, `deb` и прикрепит их к релизу.
4. Укажи адрес релизов в переменной окружения сайта `DESKTOP_RELEASES_URL`
   (например, `https://github.com/<owner>/<repo>/releases/latest`) — кнопки на `/download`
   начнут вести на них.

Для подписи (чтобы не было предупреждений SmartScreen и Gatekeeper) добавь сертификаты
в секреты репозитория и уберите `CSC_IDENTITY_AUTO_DISCOVERY=false` из workflow.

## Подключение

### Twitch
Вкладка «Интеграции» → канал → «Подключить». Бот заходит в IRC анонимно и
обрабатывает команды чата тем же движком, что и сайт.

### DonationAlerts
1. Создай приложение на https://www.donationalerts.com/dashboard/apps
   (scope: `oauth-user-show oauth-donation-index oauth-donation-subscribe`).
2. «Интеграции» → Client ID, Client Secret. Redirect URI по умолчанию —
   `http://127.0.0.1:8765/da-callback` (добавь его в настройки приложения DonationAlerts).
3. «Открыть авторизацию» → войди → на странице-подсказке скопируй код →
   «Обменять код» → «Синхронизировать донаты».

## OBS

1. Источник → Media Sources → Browser.
2. URL: `http://127.0.0.1:8765/overlay`, разрешение 1920×1080, 30 FPS,
   включи «Transparent background» и «Refresh browser when scene becomes active».

## Структура

```
desktop/
  package.json            Electron, tmi.js, electron-updater, electron-builder
  src/
    main.js               Electron: окно, трей, меню, одна копия, автообновление
    preload.js            contextBridge → window.gribAPI
    server.js             Локальный HTTP-сервер (панель, API, оверлеи, OAuth-callback)
    engine.js             Движок симуляции (порт веб-движка)
    store.js              JSON-хранилище в профиле пользователя
    influence.js          Единый пайплайн влияния (чат / кнопки / донаты)
    twitch-bot.js         IRC-бот на tmi.js
    donationalerts.js     OAuth + синхронизация донатов
  renderer/index.html     Панель управления (вкладки)
  overlay/                OBS-оверлеи (full / alert / chat / widget)
  assets/                 icon.svg / icon.png (512×512) для всех платформ
```
