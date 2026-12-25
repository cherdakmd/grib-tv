#!/usr/bin/env bash
# publish-github.sh — публикация репозитория Гриб.TV на GitHub.
#
# Использование:
#   ./scripts/publish-github.sh <owner> <repo> [--public]
#
# Что делает:
#   1. инициализирует git-репозиторий и делает коммит исходников;
#   2. создаёт репозиторий на GitHub (если установлен gh CLI) и пушит main;
#   3. без gh CLI — печатает готовые команды для пуша (нужен токен).
#
# Установщики (папка downloads/) в git не попадают: файлы больше 100 МБ
# GitHub не принимает. Их собирает GitHub Actions (.github/workflows/release.yml)
# и прикрепляет к Release по тегу вида v1.0.0.
set -euo pipefail

OWNER="${1:-}"
REPO="${2:-}"
VISIBILITY="--private"
if [ "${3:-}" = "--public" ]; then VISIBILITY="--public"; fi

if [ -z "$OWNER" ] || [ -z "$REPO" ]; then
  echo "Использование: $0 <owner> <repo> [--public]"
  echo "Пример:        $0 my-twitch-name grib-tv --public"
  exit 1
fi

cd "$(dirname "$0")/.."

# --- 1. git init + commit ---------------------------------------------------
if [ ! -d .git ]; then
  git init -b main
fi
git config user.name  "${GIT_AUTHOR_NAME:-Гриб.TV}"
git config user.email "${GIT_AUTHOR_EMAIL:-hello@grib.tv}"

git add -A
if git diff --cached --quiet; then
  echo "• Изменений для коммита нет"
else
  git commit -m "Гриб.TV: симулятор чайного гриба для Twitch и DonationAlerts (веб + OBS-оверлей + десктоп)"
  echo "✓ Коммит создан"
fi

# --- 2. создать репозиторий и запушить --------------------------------------
REMOTE="https://github.com/${OWNER}/${REPO}.git"

if command -v gh >/dev/null 2>&1; then
  if gh auth status >/dev/null 2>&1; then
    echo "• Создаю репозиторий ${OWNER}/${REPO} через gh…"
    gh repo create "${OWNER}/${REPO}" ${VISIBILITY} --source=. --remote=origin --push
    echo "✓ Готово: https://github.com/${OWNER}/${REPO}"
  else
    echo "! gh CLI не авторизован. Выполните: gh auth login — и запустите скрипт снова."
    exit 1
  fi
else
  TOKEN="${GH_TOKEN:-${GITHUB_TOKEN:-}}"
  if [ -n "$TOKEN" ]; then
    echo "• gh CLI не найден, пушу по токену из переменной окружения…"
    git remote remove origin 2>/dev/null || true
    git remote add origin "https://${TOKEN}@github.com/${OWNER}/${REPO}.git"
    git push -u origin main
    git remote set-url origin "$REMOTE"
    echo "✓ Готово: https://github.com/${OWNER}/${REPO}"
  else
    cat <<EOF

Репозиторий подготовлен локально. Осталось залить его на GitHub:

  1) Создайте пустой репозиторий ${OWNER}/${REPO} на https://github.com/new
     (без README и .gitignore — они уже есть в проекте).

  2) Выполните в папке проекта:

       git remote add origin ${REMOTE}
       git push -u origin main

  Альтернатива — установить GitHub CLI (https://cli.github.com) и запустить:

       gh auth login
       ./scripts/publish-github.sh ${OWNER} ${REPO} ${3:-}

После пуша установщики соберутся сами: создайте тег и отправьте его —

       git tag v1.0.0 && git push origin v1.0.0

GitHub Actions (.github/workflows/release.yml) соберёт AppImage, deb, rpm,
Windows (NSIS + portable) и macOS DMG и прикрепит их к Release.
EOF
  fi
fi
