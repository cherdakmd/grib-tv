#!/usr/bin/env node
/**
 * release-notes.mjs — тело GitHub-релиза из CHANGELOG.
 *
 * Раньше «Что нового» было захардкожено в release.yml и отставало от версии
 * (релиз 1.23.0 приходил с заметками про 1.21.0). Теперь берём верхнюю секцию
 * CHANGELOG.md, поэтому релиз всегда рассказывает про себя.
 *
 * Запуск: node scripts/release-notes.mjs > release-notes.md
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
const changelog = readFileSync(join(root, "CHANGELOG.md"), "utf8");

/** Верхняя секция CHANGELOG: от первого «## [версия]» до следующего такого заголовка. */
function latestSection(text) {
  const start = text.search(/^## \[/m);
  if (start < 0) return "";
  const rest = text.slice(start);
  const next = rest.slice(3).search(/^## \[/m);
  const body = next < 0 ? rest : rest.slice(0, next + 3);
  return body.trim();
}

const section = latestSection(changelog);
/** Секция без заголовка версии: он и так в «Что нового в X». */
const sectionBody = section.split("\n").slice(1).join("\n").replace(/^\s+/, "");

const intro = `# Гриб.TV ${pkg.version}

Десктоп-приложение со звуком, голосом и оверлеем для OBS. Ниже — что нового и как
поставить сборку.

## Как установить

**Linux**
- \`*.AppImage\` — портативный запуск: \`chmod +x\` и двойной клик
  (если не стартует — доставьте FUSE: \`sudo apt install libfuse2t64\` / \`libfuse2\`)
- \`*.deb\` — \`sudo apt install ./GribTV-*.deb\`

**Windows 10/11**
- \`GribTV-Setup-*.exe\` — установщик (ярлыки, деинсталлятор, запуск после установки)
- \`GribTV-Portable-*.exe\` — портативный запуск без установки
- При первом запуске открывается **мастер настройки**: гриб → баллы канала → донаты → OBS
- **Все настройки в одном разделе**: \`/settings\` — звук, голос и реплики, оверлей,
  интеграции, питомец, данные и аккаунт
- Сборка не подписана: SmartScreen → «Подробнее» → «Выполнить в любом случае»

**macOS**
- \`*.dmg\` — сборка без нотаризации: правый клик → «Открыть»

**Веб-версия** — \`npm install && npm run build && npm start\`; база (PGlite) создаётся
сама, демо-аккаунт: \`demo@grib.lab\` / \`demo1234\`.

`;

const footer = `
---

Полный список изменений — [CHANGELOG.md](https://github.com/cherdakmd/grib-tv/blob/main/CHANGELOG.md).
`;

process.stdout.write(`${intro}\n## Что нового в ${pkg.version}\n\n${sectionBody}\n${footer}`);
