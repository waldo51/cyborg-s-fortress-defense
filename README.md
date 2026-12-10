<img src="public/favicon.svg" width="64" height="64" alt="Cyborg’s Fortress Defense icon">

# Cyborg’s Fortress Defense

Offline-first mobile defend-the-wall tower defense Progressive Web App (PWA). Command an Automaton Collective outpost defending a fortified Fabricator Wall against relentless waves of human Shock Troops.

## Architecture

- **`src/engine/`** — Pure TypeScript deterministic simulation loop (`400x720` logical arena, zero React/DOM/Canvas/IndexedDB imports, enforced via ESLint).
- **`src/persistence/`** — IndexedDB save/load layer (`wall-defense-db`) with schema migrations, JSON export/import, and automatic in-memory fallback.
- **`src/renderer/`** — High-DPI HTML5 Canvas 2D renderer with `OffscreenCanvas` static backdrop caching and zero-allocation fixed object pools (`ParticlePool`).
- **`src/audio/`** — Web Audio API procedural SFX synthesizer and mobile haptics driven exclusively by `GameEvent[]`.
- **`src/ui/`** — Mobile-first locked-portrait (`100dvh`) React 18 + Tailwind CSS shell with throttled HUD syncing (~12.5 Hz), `touch-action: none` playfield aiming, and a thumb-accessible upgrade console.

## Commands

```bash
npm install
npm run dev            # Start Vite dev server
npm run typecheck      # Strict TypeScript check (tsc --noEmit)
npm run lint           # ESLint + layer boundary enforcement
npm run test           # Headless Vitest suite
npm run test:coverage  # Vitest with v8 coverage report
npm run build          # Production PWA build (Workbox SW + manifest)
```

## Deployment

`.github/workflows/deploy.yml` runs typecheck, lint, tests, and builds production assets with `VITE_BASE_PATH="/<repo>/"` before deploying to GitHub Pages on pushes to `main`.
