# STRICT ZERO-WASTE CLI RULES (MANDATORY)
- NEVER call `ReadFile`, `SearchText`, or `FindFiles` unless exact file paths and line numbers are explicitly given in the prompt.
- NEVER run `npm run build` or shell commands unless explicitly asked.
- Always build new features as small, self-contained files (< 120 lines) with minimal 1–3 line edits to existing files.
- NEVER read: `src/hooks/useChessGame.ts`, `src/data/ecoOpenings.ts`, `package-lock.json`, `dist/`, `node_modules/`, `android/`.
