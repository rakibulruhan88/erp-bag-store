# Bag Store ERP

Business management system for a bag business: 3 stores in one market, a
warehouse and a factory, retail and wholesale. Web first, mobile app later on
the same API.

**Before any work, read `docs/DEVELOPMENT-PLAN.md`** (scope, design decisions,
tables, milestones) and `docs/PROGRESS.md` (what is done, decisions log). Both
are written in Bangla with English technical terms. Update `docs/PROGRESS.md`
at the end of every working session.

Explain things to the user in Bangla script (not romanised); keep code and
technical terms in English.

## Layout

- `apps/api` NestJS 12 REST API (ESM), Prisma 7, PostgreSQL 17
- `apps/web` Next.js 16 App Router, Tailwind 4, next-intl
- `packages/shared` Zod schemas, enums and permission names used by both apps
- `packages/api-client` typed client generated from the API's OpenAPI document
- `infra/` Docker Compose for the local database
- `docs/` plan, progress, client proposal

## Commands

Run from the repository root.

| Command                                                     | What it does                                               |
| ----------------------------------------------------------- | ---------------------------------------------------------- |
| `pnpm install`                                              | Install everything                                         |
| `pnpm db:up` / `pnpm db:down`                               | Start / stop local PostgreSQL (Docker, port 54329)         |
| `pnpm db:migrate`                                           | Create and apply a migration after editing `schema.prisma` |
| `pnpm --filter @bag-erp/api db:generate`                    | Regenerate the Prisma client                               |
| `pnpm db:seed`                                              | Seed required data (safe to rerun)                         |
| `pnpm dev`                                                  | Web on :3000, API on :4000, shared packages in watch mode  |
| `pnpm openapi`                                              | Regenerate `apps/api/openapi.json` and the typed client    |
| `pnpm lint` / `pnpm typecheck` / `pnpm test` / `pnpm build` | Checks; all must pass before a merge                       |
| `pnpm format`                                               | Prettier                                                   |

First run: copy `apps/api/.env.example` to `apps/api/.env` and
`apps/web/.env.example` to `apps/web/.env.local`, then `pnpm db:up`,
`pnpm --filter @bag-erp/api db:generate`, `pnpm db:deploy`, `pnpm dev`.

After changing any route or request/response schema, run `pnpm openapi` and
commit the regenerated files.

## Rules that must not be broken

- **Stock** changes only through `InventoryService.post()`. No other code
  writes `stock_levels`. `stock_movements` is append-only.
- **Money** is `NUMERIC(14,2)` in the database and `Decimal` in code. Never a
  float. Currency is BDT only.
- **No VAT or tax** anywhere. The client removed it from scope.
- **No hard deletes** of sales, purchases or transfers. Void with a reason and
  post reversing entries.
- **Ledgers and `audit_logs` are append-only.**
- **Every endpoint checks permission on the server.** Hiding a button is not
  access control. Cost price and profit are stripped from responses for users
  without `cost.view`.
- **Schema changes go through Prisma migrations**, never by hand.
- **No secrets in the repository.** Only `*.example` env files are committed.
- **Tests are required** for stock, money and permission logic.

## API conventions

- NestJS 12 is ESM: relative imports end in `.js`; use `import.meta.dirname`.
- Validate with Zod through `@Body({ schema })`, `@Query({ schema })`,
  `@Param('id', { schema })`. Schemas shared with the web app live in
  `packages/shared`.
- Document response bodies with `responseSchema()` from
  `src/common/openapi/zod-schema.ts`.
- Errors always leave in the `ApiError` shape (`packages/shared/src/errors.ts`)
  via `ApiExceptionFilter`. Throw Nest HTTP exceptions; never leak internals.
- Routes are under `/api/v1`. List endpoints use `paginationQuerySchema`.
- Do not add NestJS Observe or any other service that sends data to a third
  party without the user's decision.

## Web conventions

- **Two languages, Bangla (default) and English.** No hard-coded UI text: every
  string comes from `src/messages/bn.json` and `en.json`, which must have the
  same keys (a test enforces it). Write Bangla the way people speak, keeping
  the words they already say in English (stock, barcode, invoice, report).
- Format money, numbers and durations with `src/lib/format.ts`.
- Call the backend through `@bag-erp/api-client` only.
- Server components by default; `'use client'` only where state or events need it.

## Design rules

Full version: `docs/DEVELOPMENT-PLAN.md` section 4.8. The product must look
professionally designed, never AI-generated.

- Colours only from the tokens in `apps/web/src/app/globals.css`. One accent,
  neutral greys, status colours for status only. No gradients, glow or glass.
- 1px borders separate surfaces. The only shadow is `shadow-overlay`, for
  things that float (menus, dialogs, toasts).
- **Hover changes colour only.** No hover shadow, lift or scale.
- Small radius (`rounded-md`). Icons from `lucide-react` only. No emoji.
- Numbers in tables use `tabular-nums` and align right.
- Motion is short and smooth: 150–200ms, `ease-standard`, opacity and transform.
  No bounce. Nothing animates in the way of POS scanning or typing.
- Every screen designs its empty, loading and error states.
