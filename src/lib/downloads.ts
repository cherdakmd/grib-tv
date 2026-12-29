import { readFileSync, statSync } from "node:fs";
import path from "node:path";

// ===========================================================================
// downloads.ts — locates desktop-app installers collected by the build script.
// Installers live in <repo>/downloads and are streamed by /api/download/[file].
// ===========================================================================

export type InstallerFile = {
  file: string;
  platform: "windows" | "macos" | "linux" | "other";
  label: string;
  kind: string;
  arch: string;
  size: number;
  sha256: string;
};

export type DownloadManifest = {
  version: string;
  generatedAt: string;
  files: InstallerFile[];
};

export const MAX_DOWNLOAD_BYTES = 512 * 1024 * 1024;

/** Roots where installers may live (dev server, standalone, packaged app). */
export function downloadRoots(): string[] {
  const cwd = process.cwd();
  return [
    path.join(cwd, "downloads"),
    path.join(cwd, "..", "downloads"),
    path.join(cwd, "..", "..", "downloads"),
    path.join(cwd, "public", "downloads"),
  ];
}

/** Resolves a whitelisted installer file on disk. */
export function resolveInstallerFileName(name: string): string | null {
  if (!/^[A-Za-z0-9._-]{3,120}$/.test(name)) return null;
  const manifest = readDownloadManifest();
  if (manifest && manifest.files.length > 0) {
    const allowed = manifest.files.some((f) => f.file === name);
    if (!allowed) return null;
  }
  return resolveInstallerPath(name);
}

function resolveInstallerPath(name: string): string | null {
  for (const root of downloadRoots()) {
    const candidate = path.join(/*turbopackIgnore: true*/ root, name);
    try {
      const st = statSync(/*turbopackIgnore: true*/ candidate);
      if (st.isFile() && st.size <= MAX_DOWNLOAD_BYTES) return candidate;
    } catch {
      /* try next root */
    }
  }
  return null;
}

export function readDownloadManifest(): DownloadManifest | null {
  for (const root of downloadRoots()) {
    try {
      const raw = readFileSync(/*turbopackIgnore: true*/ path.join(/*turbopackIgnore: true*/ root, "manifest.json"), "utf8");
      const parsed = JSON.parse(raw) as DownloadManifest;
      if (parsed && Array.isArray(parsed.files)) return parsed;
    } catch {
      /* try next root */
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// GitHub Releases — запасной (и основной для сайта) источник установщиков.
// Сборки публикует release-workflow по тегу; страница /download показывает их
// напрямую, даже если папка downloads/ на сервере пуста. Ответ кэшируется на
// 10 минут, при недоступности GitHub страница просто остаётся с инструкцией.
// ---------------------------------------------------------------------------
export type ReleaseAsset = {
  file: string;
  platform: InstallerFile["platform"];
  kind: string;
  arch: string;
  size: number;
  url: string;
};

export type LatestRelease = {
  tag: string;
  htmlUrl: string;
  publishedAt: string | null;
  assets: ReleaseAsset[];
};

const RELEASES_REPO = "cherdakmd/grib-tv";

/** Определяет платформу и тип установщика по имени файла релиза. */
export function classifyReleaseAsset(name: string): Pick<ReleaseAsset, "platform" | "kind" | "arch"> | null {
  const n = name.toLowerCase();
  if (n.startsWith("gribtv-source") || n.endsWith(".bundle")) {
    return { platform: "other", kind: "Исходники (git bundle)", arch: "—" };
  }
  const arch = n.includes("arm64") ? "arm64" : n.includes("x64") || n.includes("amd64") || n.includes("x86_64") ? "x64" : "—";
  if (n.endsWith(".exe")) {
    if (n.includes("portable")) return { platform: "windows", kind: "Portable EXE", arch: arch === "—" ? "x64" : arch };
    if (n.includes("setup")) return { platform: "windows", kind: "Установщик (NSIS)", arch: arch === "—" ? "x64" : arch };
    return { platform: "windows", kind: "EXE", arch: arch === "—" ? "x64" : arch };
  }
  if (n.endsWith(".msi")) return { platform: "windows", kind: "MSI", arch };
  if (n.endsWith(".dmg")) return { platform: "macos", kind: "DMG", arch: arch === "—" ? "x64" : arch };
  if (n.endsWith(".appimage")) return { platform: "linux", kind: "AppImage", arch: arch === "—" ? "x64" : arch };
  if (n.endsWith(".deb")) return { platform: "linux", kind: "Debian / Ubuntu (.deb)", arch: arch === "—" ? "x64" : arch };
  if (n.endsWith(".rpm")) return { platform: "linux", kind: "Fedora / RHEL (.rpm)", arch };
  if (n.endsWith(".zip") || n.endsWith(".tar.gz")) return { platform: "other", kind: "Архив", arch };
  return null;
}

type GitHubReleaseJson = {
  tag_name?: string;
  html_url?: string;
  published_at?: string | null;
  assets?: Array<{ name?: string; size?: number; browser_download_url?: string }>;
};

export async function fetchLatestRelease(): Promise<LatestRelease | null> {
  try {
    const res = await fetch(`https://api.github.com/repos/${RELEASES_REPO}/releases/latest`, {
      headers: { Accept: "application/vnd.github+json", "User-Agent": "grib-tv-download-page" },
      next: { revalidate: 600 },
    });
    if (!res.ok) return null;
    const j = (await res.json()) as GitHubReleaseJson;
    const tag = j.tag_name?.trim();
    if (!tag) return null;
    const assets: ReleaseAsset[] = [];
    for (const a of j.assets ?? []) {
      const name = a.name?.trim();
      const url = a.browser_download_url?.trim();
      if (!name || !url) continue;
      const meta = classifyReleaseAsset(name);
      if (!meta) continue;
      assets.push({ file: name, ...meta, size: Number(a.size) || 0, url });
    }
    if (assets.length === 0) return null;
    return { tag, htmlUrl: j.html_url ?? `https://github.com/${RELEASES_REPO}/releases/latest`, publishedAt: j.published_at ?? null, assets };
  } catch {
    return null;
  }
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "—";
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} КБ`;
  return `${(bytes / 1024 / 1024).toFixed(1)} МБ`;
}
