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

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "—";
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} КБ`;
  return `${(bytes / 1024 / 1024).toFixed(1)} МБ`;
}
