#!/usr/bin/env bash
# Publish ГРИБ.TV to GitHub in one go:
#   1. creates the GitHub repository (if it does not exist yet)
#   2. commits the project (.gitignore keeps secrets, node_modules and installers out)
#   3. pushes `main` and the version tag (v1.0.0 …)
#   4. the tag triggers .github/workflows/desktop-release.yml, which builds
#      Windows / macOS / Linux installers and attaches them to a Release.
#
# Usage:
#   GITHUB_TOKEN=ghp_xxx GITHUB_OWNER=your-login ./scripts/publish-github.sh
# Optional: GITHUB_REPO (default: grib-tv)
#
# The token needs the "repo" scope (classic token) or Contents + Administration
# (fine-grained). It is passed as a request header and never written to git config.
set -euo pipefail

: "${GITHUB_TOKEN:?Set GITHUB_TOKEN (personal access token with the repo scope)}"
: "${GITHUB_OWNER:?Set GITHUB_OWNER (your GitHub username)}"
REPO="${GITHUB_REPO:-grib-tv}"
API="https://api.github.com"

cd "$(dirname "$0")/.."
VERSION="$(node -p "require('./desktop/package.json').version")"
TAG="v${VERSION}"

echo "→ Repository: ${GITHUB_OWNER}/${REPO}  ·  version: ${TAG}"

# 1) create the repository if needed
status="$(curl -s -o /dev/null -w '%{http_code}' \
  -H "Authorization: Bearer ${GITHUB_TOKEN}" -H "Accept: application/vnd.github+json" \
  "${API}/repos/${GITHUB_OWNER}/${REPO}")"
if [ "${status}" = "404" ]; then
  echo "→ Creating repository ${GITHUB_OWNER}/${REPO}"
  curl -sf -X POST \
    -H "Authorization: Bearer ${GITHUB_TOKEN}" -H "Accept: application/vnd.github+json" \
    "${API}/user/repos" \
    -d "{\"name\":\"${REPO}\",\"description\":\"ГРИБ.TV — симулятор чайного гриба для стримеров\",\"private\":false}" \
    > /dev/null
elif [ "${status}" != "200" ]; then
  echo "✗ GitHub API returned HTTP ${status}. Check the token and GITHUB_OWNER." >&2
  exit 1
fi

# 2) commit
if [ ! -d .git ]; then
  git init -b main > /dev/null
fi
git add -A
if [ -z "$(git rev-parse --verify HEAD 2>/dev/null || true)" ] || ! git diff --cached --quiet; then
  git -c user.name="${GIT_AUTHOR_NAME:-GribTV}" -c user.email="${GIT_AUTHOR_EMAIL:-hello@grib.tv}" \
    commit -q -m "ГРИБ.TV ${TAG}: web app + desktop app"
  echo "→ Committed"
fi

# 3) push branch and tag (token goes in an HTTP header, not in the remote URL)
git remote remove origin 2>/dev/null || true
git remote add origin "https://github.com/${GITHUB_OWNER}/${REPO}.git"
BASIC="$(printf 'x-access-token:%s' "${GITHUB_TOKEN}" | base64 | tr -d '\n')"
AUTH=(-c "http.https://github.com/.extraheader=AUTHORIZATION: basic ${BASIC}")

git "${AUTH[@]}" push -u origin main
if ! git rev-parse -q --verify "refs/tags/${TAG}" > /dev/null; then
  git tag -a "${TAG}" -m "ГРИБ.TV ${TAG}"
fi
git "${AUTH[@]}" push origin "refs/tags/${TAG}"

echo
echo "✓ Готово."
echo "  Код:        https://github.com/${GITHUB_OWNER}/${REPO}"
echo "  Сборки:     https://github.com/${GITHUB_OWNER}/${REPO}/actions  (≈15–25 минут)"
echo "  Релиз:      https://github.com/${GITHUB_OWNER}/${REPO}/releases/tag/${TAG}"
echo
echo "  Чтобы страница /download на сайте вела на релизы, задай в окружении:"
echo "  DESKTOP_RELEASES_URL=https://github.com/${GITHUB_OWNER}/${REPO}/releases"
