# Сторонние компоненты

Гриб.TV — MIT (см. `LICENSE`). Часть зависимостей идёт с другими лицензиями.

## eSpeak-NG (фонетизатор)

- **Пакет:** `@echogarden/espeak-ng-emscripten` (сборка [eSpeak-NG](https://github.com/espeak-ng/espeak-ng)
  в WebAssembly, порт [Echogarden](https://github.com/echogarden-project/espeak-ng-emscripten)).
- **Лицензия:** GPL-3.0 (`COPYING` внутри пакета).
- **Что делает:** превращает текст в фонемы IPA. Сами голоса — нейросетевые (Piper), но обучены
  они на фонемах eSpeak, поэтому без него русское произношение разваливается.
- **GPL-3.0 требует**, чтобы распространение программы вместе с этим компонентом сопровождалось
  доступом к исходному коду под совместимой лицензией: исходники Гриб.TV открыты в этом
  репозитории, сам движок не изменялся и лежит отдельным пакетом в `node_modules`. Если нужна
  MIT-сборка без GPL-обязательств — есть три пути: вынести фонетизатор в отдельный процесс,
  оставить только системный Web Speech или взять фонетизатор с разрешительной лицензией.

## ONNX Runtime (движок нейросетевых голосов)

- **Пакет:** `onnxruntime-node` (Microsoft, [onnxruntime](https://github.com/microsoft/onnxruntime)).
- **Лицензия:** MIT. Нативные библиотеки под Windows / macOS / Linux кладутся рядом с сервером
  (`node_modules/onnxruntime-node/bin`), в установщик попадает только нужная платформа.
- **Что делает:** считает модели голосов (ONNX) в `/api/voice/tts`.

## Голоса Piper

- **Проект:** [Piper](https://github.com/rhasspy/piper) (MIT), каталог моделей —
  [rhasspy/piper-voices](https://huggingface.co/rhasspy/piper-voices).
- **Модели голосов** (`ru_RU-irina-medium`, `ru_RU-dmitri-medium`, `ru_RU-denis-medium`,
  `ru_RU-ruslan-medium` и другие) распространяются отдельно от кода и **каждая со своей
  лицензией** — чаще всего CC BY 4.0 или MIT; условия указаны в карточке голоса в каталоге
  piper-voices. Модели не входят в репозиторий и не поставляются с установщиком: приложение
  скачивает их по нажатию кнопки или принимает файлом от пользователя.
- **Зеркала для скачивания:** `hf-mirror.com` (публичное зеркало Hugging Face) и наборы
  [Rotem12/piper-voices](https://github.com/Rotem12/piper-voices) на GitHub — там те же файлы
  из `rhasspy/piper-voices` упакованы в `.zip` вместе с конфигом, карточкой модели и лицензией.
  Гриб.TV только скачивает эти файлы и не перелицензирует их: условия каждого голоса остаются
  прежними, карточка модели кладётся рядом с файлами.
- **Что делает:** собственно звук голоса (VITS в ONNX, 22 кГц).

## Прочее

- Next.js, React, Drizzle ORM, Electron, lucide-react — MIT / Apache-2.0.
- `@electric-sql/pglite` (встроенная база) — Apache-2.0.
