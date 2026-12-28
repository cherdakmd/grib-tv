"use client";

import { useEffect } from "react";

// ===========================================================================
// global-error.tsx — последняя линия обороны: рендерится, когда падает даже
// корневой layout (тогда обычная error.tsx уже не работает). Стилей приложения
// здесь нет, поэтому верстаем инлайном и без внешних шрифтов.
// ===========================================================================

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("Критическая ошибка:", error);
  }, [error]);

  return (
    <html lang="ru">
      <body
        style={{
          margin: 0,
          minHeight: "100vh",
          display: "grid",
          placeItems: "center",
          background: "#fbf6ec",
          color: "#2f2410",
          fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
          padding: "24px",
        }}
      >
        <div style={{ maxWidth: 520, textAlign: "center" }}>
          <p style={{ fontSize: 12, letterSpacing: "0.28em", textTransform: "uppercase", color: "#8a7a52" }}>
            Гриб.TV
          </p>
          <h1 style={{ fontSize: 30, fontWeight: 800, margin: "12px 0 10px" }}>Приложение не запустилось</h1>
          <p style={{ fontSize: 15, lineHeight: 1.6, color: "#5b4a2a" }}>
            Что-то сломалось на самом верхнем уровне. Нажмите «Повторить» — данные и настройки остались на месте.
            Если не помогает, перезапустите приложение.
          </p>
          {error.digest && (
            <p style={{ fontFamily: "ui-monospace, monospace", fontSize: 12, color: "#8a7a52" }}>
              код ошибки: {error.digest}
            </p>
          )}
          <button
            type="button"
            onClick={reset}
            style={{
              marginTop: 22,
              padding: "14px 28px",
              borderRadius: 16,
              border: "none",
              background: "linear-gradient(90deg, #4f7a3a, #7fb069)",
              color: "#fff",
              fontSize: 14,
              fontWeight: 800,
              letterSpacing: "0.04em",
              textTransform: "uppercase",
              cursor: "pointer",
            }}
          >
            Повторить
          </button>
        </div>
      </body>
    </html>
  );
}
