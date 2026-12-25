import { defineConfig, globalIgnores } from "eslint/config";
import nextCoreWebVitals from "eslint-config-next/core-web-vitals";

export default defineConfig([
  // Keep the starter on the flat config export that actually runs under the pinned ESLint/Next toolchain.
  ...nextCoreWebVitals,
  globalIgnores([".next/**", "out/**", "build/**", "next-env.d.ts", "desktop/**", "downloads/**", "scripts/**"]),
  {
    files: ["src/**/*.{ts,tsx}"],
    rules: {
      // Клиентские компоненты намеренно синхронизируют состояние с внешними
      // источниками (localStorage, window.location, IntersectionObserver,
      // fetch-поллинг). Для них setState в эффекте — штатный паттерн,
      // поэтому правило понижено до предупреждения.
      "react-hooks/set-state-in-effect": "warn",
    },
  },
]);
