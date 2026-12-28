#!/usr/bin/env node
/**
 * prepare-desktop.mjs — собирает runtime для десктоп-приложения:
 * копирует Next.js standalone-сервер, статику и public в desktop/runtime,
 * а также чинит симлинки Turbopack, чтобы сборка работала с любого пути.
 *
 * Запуск: npm run desktop:prepare (после npm run build)
 */
import { cpSync, existsSync, lstatSync, mkdirSync, readdirSync, readlinkSync, realpathSync, renameSync, rmSync, statSync, symlinkSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const standalone = join(root, ".next", "standalone");
const target = join(root, "desktop", "runtime");

if (!existsSync(join(standalone, "server.js"))) {
  console.error("✗ Не найден .next/standalone/server.js — сначала выполните: npm run build (output: standalone).");
  process.exit(1);
}

// Сборка после предыдущего prepare трассирует desktop/runtime и копирует его
// внутрь standalone — так runtime начинает вкладываться сам в себя и установщик
// растёт на десятки мегабайт. Чистим источник и приёмник.
rmSync(join(standalone, "desktop"), { recursive: true, force: true });
rmSync(target, { recursive: true, force: true });
mkdirSync(target, { recursive: true });
cpSync(standalone, target, { recursive: true, verbatimSymlinks: true });
rmSync(join(target, "desktop"), { recursive: true, force: true });

// Static assets and public folder must sit inside the standalone root.
const staticSrc = join(root, ".next", "static");
if (existsSync(staticSrc)) {
  mkdirSync(join(target, ".next"), { recursive: true });
  cpSync(staticSrc, join(target, ".next", "static"), { recursive: true });
}

// Документация (в том числе инструкция по ИИ-репликам) должна лежать рядом с
// приложением: вкладка «ИИ-реплики» ссылается на docs/AI-REPLIKI.md.
const docsSrc = join(root, "docs");
if (existsSync(docsSrc)) {
  cpSync(docsSrc, join(target, "docs"), { recursive: true });
}

const publicSrc = join(root, "public");
if (existsSync(publicSrc)) {
  cpSync(publicSrc, join(target, "public"), { recursive: true });
}

// Installers are distributed through the /download web page — never ship them
// inside the desktop app (Next's output tracer may have copied them).
rmSync(join(target, "downloads"), { recursive: true, force: true });

// ---------------------------------------------------------------------------
// Turbopack externals: serverExternalPackages (pg, ws, bcryptjs) are emitted as
// synthetic packages under .next/node_modules/<pkg>-<hash> which are ABSOLUTE
// symlinks into the build machine's standalone node_modules. Copied elsewhere
// (desktop app, another PC) they dangle and the server fails with
// "Failed to load external module pg-…". Rewrite them to relative links that
// point at the runtime's own node_modules.
// ---------------------------------------------------------------------------
// Embedded PostgreSQL (PGlite) loads its .wasm/.data files from disk at
// runtime; ship the whole package so nothing is lost to output tracing.
const pgliteSrc = join(root, "node_modules", "@electric-sql", "pglite");
if (existsSync(pgliteSrc)) {
  const pgliteDst = join(target, "node_modules", "@electric-sql", "pglite");
  rmSync(pgliteDst, { recursive: true, force: true });
  mkdirSync(dirname(pgliteDst), { recursive: true });
  cpSync(pgliteSrc, pgliteDst, { recursive: true, dereference: true });
}

// Collect synthetic links, including scoped ones (.next/node_modules/@scope/pkg-<hash>).
const syntheticLinks = [];
const syntheticDir = join(target, ".next", "node_modules");
if (existsSync(syntheticDir)) {
  for (const name of readdirSync(syntheticDir)) {
    const full = join(syntheticDir, name);
    if (name.startsWith("@") && lstatSync(full).isDirectory()) {
      for (const inner of readdirSync(full)) syntheticLinks.push({ linkPath: join(full, inner), scope: name, name: inner });
    } else {
      syntheticLinks.push({ linkPath: full, scope: null, name });
    }
  }
}

let fixedLinks = 0;
{
  for (const { linkPath, scope, name } of syntheticLinks) {
    const stat = lstatSync(linkPath);
    if (!stat.isSymbolicLink()) continue;

    let realTarget = null;
    try {
      realTarget = realpathSync(linkPath);
    } catch {
      /* dangling link — derive the package name from the synthetic name */
    }

    const bare = name.replace(/-[0-9a-f]{6,}$/i, "");
    const pkgName = scope ? `${scope}/${bare}` : realTarget ? basename(realTarget) : bare;
    const localPkg = join(target, "node_modules", pkgName);
    const up = scope ? ["..", "..", ".."] : ["..", ".."];

    if (existsSync(localPkg)) {
      rmSync(linkPath, { force: true });
      symlinkSync(join(...up, "node_modules", pkgName), linkPath, "dir");
      fixedLinks += 1;
    } else if (realTarget && existsSync(realTarget)) {
      // Package was not copied into the runtime node_modules — dereference it.
      const tmp = `${linkPath}.copy`;
      rmSync(tmp, { recursive: true, force: true });
      cpSync(realTarget, tmp, { recursive: true, dereference: true });
      rmSync(linkPath, { force: true });
      renameSync(tmp, linkPath);
      fixedLinks += 1;
    } else {
      console.warn(`! Не удалось починить симлинк ${name} (цель не найдена)`);
    }
  }
}

// Safety net: report any remaining absolute symlinks (they would break outside
// this build machine).
let absoluteLinks = 0;
(function scan(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isSymbolicLink()) {
      try {
        if (readlinkSync(full).startsWith("/")) absoluteLinks += 1;
      } catch {
        /* ignore */
      }
    } else if (entry.isDirectory()) {
      scan(full);
    }
  }
})(target);

const size = (p) => {
  try {
    return `${(statSync(p).size / 1024 / 1024).toFixed(1)} МБ`;
  } catch {
    return "?";
  }
};

console.log(`✓ desktop/runtime готов: server.js (${size(join(target, "server.js"))})`);
console.log(`  внешние модули Turbopack: исправлено ссылок — ${fixedLinks}${absoluteLinks ? `, осталось абсолютных: ${absoluteLinks}` : ", абсолютных ссылок нет"}`);
console.log("  Дальше: cd desktop && npm install && npm start   (или npm run dist для установщика)");

// ---------------------------------------------------------------------------
// ONNX Runtime (движок нейросетевых голосов) приезжает с бинарниками сразу под
// все платформы — это ~160 МБ. В установщик нужен только свой: остальные
// каталоги выкидываем, чтобы десктоп не распухал.
// ---------------------------------------------------------------------------
const ortRoot = join(target, "node_modules", "onnxruntime-node", "bin");
if (existsSync(ortRoot)) {
  const plat = process.platform === "win32" ? "win32" : process.platform === "darwin" ? "darwin" : "linux";
  const arch = process.arch === "arm64" ? "arm64" : process.arch === "ia32" ? "x86" : "x64";
  let pruned = 0;
  for (const bucket of readdirSync(ortRoot)) {
    const bucketPath = join(ortRoot, bucket);
    if (!statSync(bucketPath).isDirectory()) continue;
    for (const platform of readdirSync(bucketPath)) {
      const platformPath = join(bucketPath, platform);
      if (!statSync(platformPath).isDirectory()) continue;
      if (platform === plat) {
        for (const inner of readdirSync(platformPath)) {
          if (inner !== arch) {
            rmSync(join(platformPath, inner), { recursive: true, force: true });
            pruned += 1;
          }
        }
      } else {
        rmSync(platformPath, { recursive: true, force: true });
        pruned += 1;
      }
    }
  }
  console.log(`  onnxruntime-node: оставлено ${plat}/${arch}, убрано каталогов — ${pruned}`);
}
