# AI Chess Coach — Agent Rules

- Target Platform: Mobile-first web app packaged for Android using Capacitor (`@capacitor/core` and `@capacitor/android`). Keep Vite + React + TypeScript + Tailwind CSS (do NOT migrate to React Native or Kotlin).
- Rules: Never ask Gemini to calculate raw tactics alone; always feed Stockfish evaluation + best move into the coach prompt. Keep `GEMINI_API_KEY` server-side in `api/coach.ts` or env vars. Prefix `/api/coach` calls with `import.meta.env.VITE_API_BASE_URL || ""`. Write Vitest unit tests.
