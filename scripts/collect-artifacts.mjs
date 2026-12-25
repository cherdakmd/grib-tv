#!/usr/bin/env node
/**
 * collect-artifacts.mjs — собирает установщики из desktop/dist в downloads/,
 * считает sha256 и пишет manifest.json для страницы /download.
 *
 * Коллектор «аддитивный»: если в dist собрана только часть платформ, ранее
 * опубликованные файлы других платформ остаются в downloads/ и в манифесте.
 *
 * Запуск: npm run downloads:collect (после сборки установщиков в desktop/)
 */
import { createHash } from "node:crypto";
import { createReadStream, copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, extname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dist = join(root, "desktop", "dist");
const out = join(root, "downloads");
const manifestPath = join(out, "manifest.json");

const SKIP_DIRS = new Set(["linux-unpacked", "win-unpacked", "mac", "mac-arm64", "builder-debug.yml", "builder-effective-config.yaml", "latest.yml", "latest-linux.yml", "latest-linux-arm64.yml"]);

// Platform metadata per installer extension. `friendly` builds the published
// file name so the download page shows predictable names.
const EXT_KINDS = {
  ".exe": { platform: "windows", kind: "Портативный exe", label: "Windows 10/11 (x64)" },
  ".AppImage": { platform: "linux", kind: "AppImage (портативный)", label: "Linux" },
  ".deb": { platform: "linux", kind: "Пакет .deb", label: "Debian / Ubuntu / Mint" },
  ".rpm": { platform: "linux", kind: "Пакет .rpm", label: "Fedora / RHEL / openSUSE" },
  ".dmg": { platform: "macos", kind: "DMG-образ", label: "macOS" },
};

function walk(dir, acc = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue;
      walk(full, acc);
    } else if (entry.isFile()) {
      acc.push(full);
    }
  }
  return acc;
}

function sha256(path) {
  return new Promise((resolve, reject) => {
    const hash = createHash("sha256");
    createReadStream(path)
      .on("data", (chunk) => hash.update(chunk))
      .on("end", () => resolve(hash.digest("hex")))
      .on("error", reject);
  });
}

function archOf(name) {
  const lower = name.toLowerCase();
  if (lower.includes("arm64")) return "arm64";
  if (lower.includes("amd64") || lower.includes("x86_64") || lower.includes("x64")) return "x64";
  return "x64";
}

function friendlyName(ext, base, version, arch) {
  if (ext === ".exe") {
    return base.toLowerCase().includes("portable")
      ? `GribTV-Portable-${version}-win-${arch}.exe`
      : `GribTV-Setup-${version}-win-${arch}.exe`;
  }
  if (ext === ".AppImage") return `GribTV-${version}-linux-${arch}.AppImage`;
  if (ext === ".deb") return `GribTV-${version}-linux-${arch}.deb`;
  if (ext === ".rpm") return `GribTV-${version}-linux-${arch}.rpm`;
  if (ext === ".dmg") return `GribTV-${version}-macos-${arch}.dmg`;
  return base;
}

function kindOf(ext, base, fallback) {
  if (ext === ".exe") return base.toLowerCase().includes("portable") ? "Портативный exe" : "Установщик (NSIS)";
  return fallback;
}

const version = JSON.parse(readFileSync(join(root, "desktop", "package.json"), "utf8")).version;
const hasDist = existsSync(dist);

// --- collect fresh builds from dist ----------------------------------------
const fresh = [];
if (hasDist) {
  for (const file of walk(dist)) {
    const ext = extname(file);
    const meta = EXT_KINDS[ext];
    if (!meta) continue;
    const base = file.split(/[\\/]/).pop();
    const arch = archOf(base);
    fresh.push({
      src: file,
      file: friendlyName(ext, base, version, arch),
      arch,
      platform: meta.platform,
      label: meta.label,
      kind: kindOf(ext, base, meta.kind),
    });
  }
}

if (fresh.length === 0 && !existsSync(manifestPath)) {
  console.error("✗ В desktop/dist не нашлось установщиков (.exe / .AppImage / .deb / .rpm / .dmg).");
  console.error("  Соберите их: cd desktop && npm run dist:linux | dist:win | dist:mac");
  process.exit(1);
}

mkdirSync(out, { recursive: true });

// --- copy fresh files, keep already published ones --------------------------
const published = new Map();
if (existsSync(manifestPath)) {
  try {
    const prev = JSON.parse(readFileSync(manifestPath, "utf8"));
    for (const entry of prev.files ?? []) {
      if (existsSync(join(out, entry.file))) published.set(entry.file, entry);
    }
  } catch {
    /* ignore broken manifest — it will be rewritten */
  }
}

for (const item of fresh) {
  const dest = join(out, item.file);
  copyFileSync(item.src, dest);
  published.set(item.file, {
    file: item.file,
    platform: item.platform,
    label: item.label,
    kind: item.kind,
    arch: item.arch,
    size: statSync(dest).size,
    sha256: await sha256(dest),
  });
}

// --- rebuild manifest (hashes recomputed for everything on disk) ------------
const order = { windows: 0, linux: 1, macos: 2, other: 3 };
const files = [];
for (const entry of published.values()) {
  const abs = join(out, entry.file);
  if (!existsSync(abs)) continue;
  files.push({ ...entry, size: statSync(abs).size, sha256: await sha256(abs) });
}
files.sort((a, b) => (order[a.platform] ?? 9) - (order[b.platform] ?? 9) || a.file.localeCompare(b.file));

// Drop stale files that are no longer referenced.
for (const name of readdirSync(out)) {
  if (name === "manifest.json") continue;
  if (!files.some((f) => f.file === name)) rmSync(join(out, name), { force: true });
}

writeFileSync(manifestPath, JSON.stringify({ version, generatedAt: new Date().toISOString(), files }, null, 2), "utf8");

for (const f of files) {
  const mb = (f.size / 1024 / 1024).toFixed(1);
  console.log(`✓ ${f.file}  ${mb} МБ  sha256:${f.sha256.slice(0, 12)}…`);
}
console.log(`✓ downloads/manifest.json · ${files.length} файлов · версия ${version}`);
