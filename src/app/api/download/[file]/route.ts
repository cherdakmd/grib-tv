import { createReadStream, statSync } from "node:fs";
import { Readable } from "node:stream";
import { apiError } from "@/lib/server";
import { resolveInstallerFileName } from "@/lib/downloads";

export const dynamic = "force-dynamic";

// Streams desktop-app installers with HTTP Range support (resumable downloads).
export async function GET(req: Request, ctx: { params: Promise<{ file: string }> }) {
  const { file } = await ctx.params;
  const resolved = resolveInstallerFileName(file);
  if (!resolved) return apiError(404, "Установщик не найден. Скачайте сборку со страницы «Скачать».");

  let size = 0;
  try {
    size = statSync(resolved).size;
  } catch {
    return apiError(404, "Установщик недоступен.");
  }

  const range = req.headers.get("range");
  const baseHeaders: Record<string, string> = {
    "Content-Type": "application/octet-stream",
    "Content-Disposition": `attachment; filename="${file}"`,
    "Accept-Ranges": "bytes",
    "Cache-Control": "public, max-age=3600",
  };

  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
    if (match) {
      const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2] || 0));
      const end = match[1] && match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
      if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || start >= size) {
        return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
      }
      const stream = createReadStream(resolved, { start, end });
      return new Response(Readable.toWeb(stream) as unknown as ReadableStream, {
        status: 206,
        headers: {
          ...baseHeaders,
          "Content-Length": String(end - start + 1),
          "Content-Range": `bytes ${start}-${end}/${size}`,
        },
      });
    }
  }

  const stream = createReadStream(resolved);
  return new Response(Readable.toWeb(stream) as unknown as ReadableStream, {
    status: 200,
    headers: { ...baseHeaders, "Content-Length": String(size) },
  });
}
