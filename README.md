# ISP Management

Production-oriented ISP management monorepo. The current repository state is the **Phase 0 architecture baseline**; no business feature has been represented as a fake UI or mock API.

Read [architecture](docs/architecture.md), [ERD](docs/erd.md), [API contract](docs/api-contract.md), and [roadmap](docs/roadmap.md) before implementing Phase 1.

## Local preview (Phase 1A)

The frontend includes a complete local preview mode by default. It does not require MySQL or Docker and uses local browser data, so the full UI can be inspected safely:

```powershell
cd "D:\fsi app"
pnpm install
pnpm --filter @isp/frontend dev
```

Open `http://localhost:5173`, then choose **Preview / Demo Login**. Set `VITE_DEMO_MODE=false` in the frontend environment to use the real API instead. The Profile Settings page includes a development-only reset for preview data.

## Local prerequisites

Node 22+, pnpm 11+, and Docker Compose. Copy `.env.example` to `.env`, replace every placeholder secret (including `SEED_ADMIN_PASSWORD`), then start infrastructure with `docker compose up --build`. Use `pnpm db:migrate`, `pnpm db:seed`, and `pnpm dev` for local development. Run `pnpm test` after configuring a separate test database; never point tests at production.

## Planned structure

`apps/frontend` contains the React application. `apps/backend` owns Express, Prisma, jobs, and integrations. Shared contracts/types remain in `packages`. Operational configuration and backup/deployment assets reside in `infrastructure`. See the directory placeholders in the repository for the intended modular boundaries.
