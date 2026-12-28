import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Emits .next/standalone — the self-contained Node server bundled into the
  // desktop app (Electron) so a streamer can install Гриб.TV on their PC.
  output: "standalone",
  // Keep native / socket libraries outside the bundler.
  serverExternalPackages: [
    "ws",
    "pg",
    "bcryptjs",
    "@electric-sql/pglite",
    "@echogarden/espeak-ng-emscripten",
    // Нейросетевой голос: нативная библиотека с бинарниками под каждую ОС.
    "onnxruntime-node",
  ],
  // Движок речи грузит словари из своего пакета (24 МБ .data) — их надо
  // протащить в standalone, иначе в собранном приложении голос промолчит.
  outputFileTracingIncludes: {
    "/api/voice/tts": [
      "./node_modules/@echogarden/espeak-ng-emscripten/**",
      "./node_modules/onnxruntime-node/**",
    ],
    "/api/voice/install": ["./node_modules/onnxruntime-node/**"],
  },
  // Базовые заголовки безопасности: браузер не должен угадывать типы файлов и
  // сливать адрес приложения наружу. X-Frame-Options не ставим осознанно —
  // оверлей иногда встраивают в предпросмотр.
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "X-DNS-Prefetch-Control", value: "off" },
        ],
      },
    ];
  },
  // Installers served from /downloads must never be traced into the standalone
  // bundle (they are distributed via the web page, not shipped inside the app).
  outputFileTracingExcludes: {
    "*": ["./downloads/**/*", "./desktop/**/*", "./scripts/**/*", "./drizzle/**/*"],
  },
};

export default nextConfig;
