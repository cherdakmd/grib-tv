import { subscribeOverlay, type OverlayUpdateKind } from "@/lib/overlay-bus";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// ===========================================================================
// GET /api/overlay/stream — Server-Sent Events для OBS-оверлея.
//
// Оверлей подключается один раз (EventSource) и получает:
//   event: hello   → поток открыт (можно сверяться со сценой);
//   event: update  → { kind: "scene" | "settings" | "preset", ts } — редактор
//                    или настройки сохранили изменения, пора перечитать сцену;
//   : ping         → комментарий-сердцебиение раз в 20 секунд (прокси и OBS
//                    не рвут «молчащее» соединение).
//
// Роут ничего не пишет и не требует входа: он отдаёт только факт изменения,
// а сами данные оверлей берёт из /api/overlay-scenes и /api/mushrooms/active.
// ===========================================================================

const HEARTBEAT_MS = 20_000;

export async function GET(request: Request) {
  const encoder = new TextEncoder();
  let cleanup: (() => void) | null = null;

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let closed = false;
      const send = (chunk: string) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(chunk));
        } catch {
          closed = true;
        }
      };

      // Браузер переподключается через 2 секунды, если OBS усыпил вкладку.
      send("retry: 2000\n\n");
      send(`event: hello\ndata: ${JSON.stringify({ ts: Date.now() })}\n\n`);

      const unsubscribe = subscribeOverlay((kind: OverlayUpdateKind) => {
        send(`event: update\ndata: ${JSON.stringify({ kind, ts: Date.now() })}\n\n`);
      });
      const heartbeat = setInterval(() => send(`: ping ${Date.now()}\n\n`), HEARTBEAT_MS);

      let done = false;
      cleanup = () => {
        if (done) return;
        done = true;
        closed = true;
        clearInterval(heartbeat);
        unsubscribe();
        try {
          controller.close();
        } catch {
          /* поток уже закрыт клиентом */
        }
      };
      request.signal.addEventListener("abort", () => cleanup?.());
    },
    cancel() {
      cleanup?.();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      // nginx и подобные прокси не должны копить поток в буфере.
      "X-Accel-Buffering": "no",
    },
  });
}
