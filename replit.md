# FLEXXUP AI

AI-powered fitness trainer app with MediaPipe pose detection, real-time rep counting, workout tracking, personalized diet plans, and an AI coaching chatbot.

## Run & Operate

- `pnpm --filter @workspace/api-server run dev` — run the API server (port 8080)
- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run typecheck:libs` — typecheck libs only (faster)
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from the OpenAPI spec
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev only)
- Required env: `DATABASE_URL` — Postgres connection string
- Required env: `AI_INTEGRATIONS_OPENAI_BASE_URL`, `AI_INTEGRATIONS_OPENAI_API_KEY` — auto-provisioned via Replit AI Integrations (OpenAI)

## Stack

- pnpm workspaces, Node.js 24, TypeScript 5.9
- Frontend: React 19, Vite, TailwindCSS v4, shadcn/ui, framer-motion, wouter
- API: Express 5
- DB: PostgreSQL + Drizzle ORM
- AI: OpenAI via Replit AI Integrations (`@workspace/integrations-openai-ai-server`)
- Pose detection: MediaPipe Tasks Vision (`@mediapipe/tasks-vision`)
- Validation: Zod (`zod/v4`), `drizzle-zod`
- API codegen: Orval (from OpenAPI spec)
- Build: esbuild (CJS bundle)

## Where things live

- `lib/api-spec/openapi.yaml` — source-of-truth API contract
- `lib/api-zod/src/generated/api.ts` — generated Zod schemas (do not edit manually)
- `lib/api-client-react/src/generated/` — generated React Query hooks (do not edit manually)
- `lib/db/src/schema/` — Drizzle ORM table definitions (userProfile, workouts, bodyMetrics, conversations, messages)
- `lib/integrations-openai-ai-server/src/client.ts` — OpenAI SDK client (env-vars auto-configured)
- `artifacts/api-server/src/routes/` — all Express route handlers
- `artifacts/flexxup-ai/src/pages/` — all React pages (onboarding, home, workout, tracker, history, progress, diet, chat)
- `artifacts/flexxup-ai/src/lib/pose-engine.ts` — MediaPipe pose analysis engine (937 lines)
- `artifacts/flexxup-ai/src/lib/achievements.ts` — achievement system
- `artifacts/flexxup-ai/src/index.css` — CSS theme variables (dark theme with cyan primary)

## Architecture decisions

- Contract-first API: OpenAPI spec → Orval codegen → Zod validators + React Query hooks
- Pose detection runs entirely client-side (MediaPipe WASM, no server round-trips)
- AI routes use SSE streaming so diet/workout plan and chat stream token-by-token
- Single user profile (no auth) — app stores one row in `user_profile` table, upserts on save
- Progressive overload: workout rep counts auto-adjust ±2 based on last session success

## Product

- **Onboarding**: Collects height, weight, age, goal, activity level, sleep, hunger, experience → computes BMI + metabolism estimate
- **Workout**: Choose type (full body / lower / upper), creates a session with adaptive reps
- **Tracker**: Real-time MediaPipe pose detection → counts reps, scores form, awards XP and achievements
- **Progress**: Streak tracking, total reps, weekly stats, weight history chart
- **Diet**: Quick macros card + AI-generated 7-day Indian food diet plan (streaming)
- **Chat**: YEAHBABY! AI coaching chatbot (streaming, profile-aware)
- **History**: Past workout log

## Gotchas

- Always run `pnpm --filter @workspace/api-spec run codegen` after editing `openapi.yaml`, before editing routes
- After codegen, fix `lib/api-zod/src/index.ts` to only export `./generated/api` (not `./generated/types`)
- MediaPipe WASM files load from CDN — tracker page requires internet access
- AI routes use `gpt-4o-mini` model via OpenAI AI Integrations proxy

## Bugs Fixed During Migration

1. **AI model name** (`ai.ts`): `gpt-5-mini` → `gpt-4o-mini` (the original name didn't resolve correctly)
2. **Streak reset** (`progress.ts`): Loop now checks if today has a workout before starting; if not, starts from yesterday — prevents active streaks from showing 0 after midnight
3. **Calorie formula** (`diet.ts`): Replaced `weight × multiplier` with proper Mifflin-St Jeor TDEE (BMR × activity factor), with goal adjustment (−500 fat loss / +300 muscle gain) and metabolism offset
4. **Metabolism threshold** (`users.ts`): Changed `score > 2` to `score >= 2`, added medium activity (+1) and sleep quality bonuses so "fast" metabolism is actually achievable

## Pointers

- See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details
