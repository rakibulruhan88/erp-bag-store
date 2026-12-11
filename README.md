# Bag Store ERP

Business management system for a multi-store bag business.

- Plan: [docs/DEVELOPMENT-PLAN.md](docs/DEVELOPMENT-PLAN.md)
- Progress: [docs/PROGRESS.md](docs/PROGRESS.md)
- Commands and conventions: [CLAUDE.md](CLAUDE.md)

## Quick start

Requires Node 24, pnpm 10 and Docker.

```bash
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env.local
pnpm install
pnpm db:up
pnpm --filter @bag-erp/api db:generate
pnpm db:deploy
pnpm dev
```

Web: http://localhost:3000 · API: http://localhost:4000/api/v1/health · API docs: http://localhost:4000/api/docs
