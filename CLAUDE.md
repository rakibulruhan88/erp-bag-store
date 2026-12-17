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
- `infra/` Docker Compose for the local database; `infra/production/` the
  production stack (Dockerfile, Compose, Caddy, backup and restore scripts).
  How to run it: `docs/DEPLOY.md`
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
| `pnpm --filter @bag-erp/api test:load`                      | Three stores selling at once; prints timings               |

The e2e tests (`apps/api/test`) run against a real PostgreSQL database named
`bagerp_test`, which they erase: start the database with `pnpm db:up` first.
Local sign-in accounts and their dev-only passwords are in `apps/api/.env.example`.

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
- **Keep the door open to multi-tenancy.** The system serves one business now,
  but may later be sold to many. Business-specific values (name, address,
  receipt text, rules such as discount caps or return days) live in settings,
  never in code; do not add new "one per system" assumptions in unique keys,
  counters, file keys or jobs without noting it. See plan section 10.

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
- **Every route declares its access rule**, with exactly one of `@PublicRoute()`,
  `@AuthenticatedOnly()` or `@RequirePermissions(...)` from
  `src/modules/auth/access.decorators.ts`. A route with none is refused (deny by
  default). Never use the package's bare `@Public()`. A handler that acts on one
  location also checks `hasPermission(user, permission, locationId)` itself.
  For something that belongs to the whole business (the catalogue, prices,
  the media library) use `@RequireGlobalPermissions(...)`: the role must apply
  everywhere, not at one store.
- `PermissionsGuard` is the only global access guard; it runs authentication
  first. In a guard, read the user from `request.user`; `AuthenticationContext`
  works only inside handlers and services.
- Sign-in, sessions and (later) 2FA come from `@nestjs/authentication`. Do not
  hand-roll session or token code. Its store is `PrismaAuthStore`; the package's
  contract tests run against it in `test/auth-store.e2e-spec.ts`.
- **Two-step sign-in is optional** (the owner's decision, 2026-12-13). A role
  with `requiresMfa` only makes the web app ask at sign-in; "Skip for now" goes
  on without it, and anyone may turn it off. A route that changes something
  sensitive adds `@SecondStepIfSetUp()`: a user who has two-step set up must
  have given the code in this session (`user.mfa.verified`); a user without
  it is not stopped. Never use the package's `@Authenticate({ mfa: true })`,
  which would lock out everyone who skipped it. The most sensitive actions
  on two-step itself ask for a fresh code (`MfaService.verifyTotp`).
- Record security-relevant and business-changing actions with `AuditService`,
  inside the same transaction as the change. Never put a secret in an entry.
- Add a permission in `packages/shared/src/permissions.ts`, give it to the
  system roles in `roles.ts`, then run `pnpm db:seed`.
- Machine-readable failure causes go in `reason` via `rejection()`; the web app
  translates them (`src/lib/api-error.ts` and the `errors` messages).
- Administration follows three rules, implemented in `UsersService`: reach (act
  only on users whose every role sits where you hold the permission), no
  escalation (never grant more than you hold), and not yourself. Reuse them;
  do not write a second, looser version elsewhere.
- Prices change only through `ProductsService.changePrices()`, which writes
  `price_history` (append-only). Product codes and SKUs come from
  `CountersService`; never compute one from a row count.
- Uploads go through `MediaService.upload()` only. A file's type comes from
  its bytes (`file-signature.ts`), never its name; only the types in
  `MEDIA_TYPES` are stored; paths are built only by `MediaStorage` from keys
  it generated. Files are served by the API behind the session, never from a
  public folder.
- Branding: the logo and square icon are the `business.branding` setting
  (`SettingsService.branding()`, media ids). `BrandingController`
  (`/branding`, `/branding/logo`, `/branding/icon`, `@PublicRoute()`) is the
  only place a media file is served without a session, and only those two
  pictures. A file used as logo or icon cannot be deleted (`MEDIA_IN_USE`).
  The web app reads it once per page (`getBranding()`, root layout) and shows
  it with `BrandMark`, `useBrandName()` and `PrintedLogo`; never hard-code the
  software's name or initials in a screen.
- Product import (`modules/catalog/import`) reads `.xlsx` only: the parser is
  pure and unit-tested, the service checks against the database, and an
  import with any issue saves nothing. Keep the example file
  (`import-template.ts`) importable as it is; a test checks it.
- `InventoryService.post(tx, posting)` runs inside the caller's transaction:
  open one, post, and write the document (adjustment, sale, receipt) in the
  same transaction. It locks level rows (FOR UPDATE) and then variant rows
  (FOR NO KEY UPDATE, never FOR UPDATE: see the comment there). Only
  OPENING, PURCHASE and PRODUCTION carry a cost and move the average.
- What is owed to a supplier changes only through `SupplierLedger.post()`
  (`supplier_ledger_entries`, append-only), in the same transaction as the
  receipt or payment. Goods arrive through `GoodsReceiptsService.receive()`,
  which shares discount and transport into each unit's cost
  (`landedUnitCosts`). Purchase prices, bills and balances are stripped from
  responses for users without `cost.view` (or `supplier.pay` for balances).
- Returns to suppliers are credited at cost, never at a typed price: the
  receipt's landed cost, or today's average without a receipt. A receipt
  with posted payments or returns cannot be voided until those are.
- Transfers (`modules/stock-transfers`, `stock_transfers`) move stock only
  through `InventoryService.post()`: TRANSFER_OUT when sent, TRANSFER_IN when
  received or when a shortfall is settled back or found. Goods sent and not
  received are in no location's stock. The receiver is never the sender, and
  a shortfall is settled by a `stock.approve` holder at the destination who
  did not receive it. After every change the service publishes a notice
  through `TransferEventsService` (server-sent events at
  `/stock-transfers/events`); notices are hints, screens read the API again.
- A sale (`modules/sales`) is priced on the server from the catalogue with
  `priceSale()` from `packages/shared/src/sales.ts`, the same function the
  POS screen uses; a total that differs from the screen's `expectedTotal` is
  refused (`PRICE_CHANGED`). The discount is held to `discountLimitAt()`
  (role limits, `discount.give`). Payments must add up to the total. The
  `idempotencyKey` makes a repeated request return the first sale. Stock
  leaves through `InventoryService.post()` (SALE) in the same transaction.
  A sale needs the seller's open shift at that store (`ShiftsService`).
  Sale lines, payments and drawer cash movements are append-only.
- Promotions (`modules/promotions`) are applied per line by the server with
  `bestPromotion()` and `promoDiscountFor()`, the same functions the counter
  uses; they are not the seller's discount, so the limit is measured on
  `afterPromo`. A variant's `minPrice` is checked with `belowMinimum()`
  against the seller's discounts only. Going over the limit or below a floor
  needs a manager's approval PIN (`ApprovalsService`).
- What a customer owes changes only through `CustomerLedger.post()`
  (`customer_ledger_entries`, append-only), in the same transaction as the
  sale or payment, after `CustomerLedger.lock()` has locked the customer row.
  A sale's CREDIT payment needs a customer and `credit.give` at that store.
  A payment (`CustomerPaymentsService.collect()`) never exceeds the balance;
  cash goes into the receiver's open shift, which counts it as `collected`.
  Customers belong to the whole business. Their phone is stored only
  encrypted (`FieldCipher`, key `DATA_ENCRYPTION_KEY`), found by
  `phone_hash` or `phone_last4`; never log or audit the number.
- Goods come back from a sale only through `SaleReturnsService.create()`
  (`sale_returns`, append-only), at any store with `sale.return`. A piece is
  worth its line's share of what was paid (`lineShares()`, `returnValue()` in
  `packages/shared/src/returns.ts`, the same numbers the screen shows); the
  worth splits into `toAccount` (a RETURN ledger entry, never more than owed),
  `refund` (cash from the actor's open drawer) and `exchange` (a slip spent as
  an EXCHANGE sale payment with `returnId`; `lockSlips()` locks it). The sale
  row is locked `FOR UPDATE` while a return is made. Past `returnDays` a
  return needs a reason and `sale.return_late` or a manager's PIN.
- A sale is voided only while its shift is open and before any return, by a
  `sale.void` holder other than the seller or with their PIN
  (`ApprovalsService.approveAction()`); stock comes back as SALE_VOID, credit
  as a SALE_VOID ledger entry. A customer payment is voided by a
  `customer_payment_voids` row (the payment is append-only) plus a
  PAYMENT_VOID entry; anything that counts payments filters `void: null`.
- A sale with a customer keeps `customer_due_before`, read under
  `CustomerLedger.lock()` in the sale's transaction; the sale returns
  `customerDue` (before, this bill's credit, after), shown on the receipt,
  the A4 invoice and the sale page when anything was or is owed. A customer
  payment returns `balanceBefore` and `balanceAfter` for its printed receipt.
- Customers are merged with a MERGE entry pair (`other_customer_id`); sales
  move, the duplicate is switched off with `merged_into_id`.
- Wholesale is a price list, not a separate sale flow: a sale's `priceList`
  comes from its customer's kind on the server (never from the screen), and
  each line is priced with `listPriceFor()` (`packages/shared/src/wholesale.ts`,
  the same function the counter uses): retail, or the wholesale price and its
  quantity steps (`price_tiers`, replaced only through
  `ProductsService.setTiers()`, checked with `tierProblem()`). Promotions apply
  to retail only. A price typed by hand (`lines[].unitPrice`) is allowed only on
  a wholesale sale with `sale.price_override`; `list_price` keeps the list's
  price, and `belowMinimum()` is measured against the list price.
- A customer's `creditLimit` and `creditDays` are set only with `credit.limit`
  (left out of an update: kept). Credit past the limit needs `credit.over_limit`
  or that holder's PIN, checked again under `CustomerLedger.lock()`. Aging
  (`CustomersService.aging()`, `ageBalance()`) treats payments as settling the
  oldest debts first.
- Reports (`modules/reports`) only read. They count POSTED sales in the shop's
  calendar (UTC+6), at the locations where the reader holds `sale.view`;
  profit and losses only with `cost.view`. Group totals share the bill
  discount into lines so they add up. Every export records itself with
  `TransfersService.record()`. The audit trail leaves as CSV only through
  `AuditQueryService.csv()`, every cell through `csvCell()` (formula-safe),
  and the export is itself audited.
- The stock list (`StockQueryService.levels()`) pages by product: a page
  holds whole products and `totalItems` counts products, so the Inventory
  screen can fold a product's variants under one row (`StockTable`,
  grouping in `features/inventory/stock-groups.ts`).
- "Today" is always the shop's calendar day: `shopToday()` / `addDays()`
  from `packages/shared`, in the API, the web app and the tests. Never
  `new Date().toISOString().slice(0, 10)`: between midnight and 6 a.m. in
  Dhaka that is still yesterday.
- Places (`modules/locations`) are added, changed, closed, reopened and
  deleted only through `LocationsService` (Settings › Stores and places,
  `settings.manage` everywhere, audited `location.*`). A code never changes
  (it is in document numbers; `LOCATION_CODE_PATTERN`, a database check).
  Closing (`isActive = false`) is refused while the place holds stock, has an
  open shift, unfinished transfers, staff, an open count or a pending
  correction; new work at a closed place is refused by `assertStockLocation()`
  and the shift check. Only a place nothing points at can be deleted (every
  relation is `onDelete: Restrict`); the head office is never closed or
  deleted. The seed creates the starting places on an empty database only.
  A place's own `phone` and `address` replace the business's on its receipts
  (`SettingsService.businessProfileAt()`).
- Shifts, and so sales, open at a store or the warehouse
  (`SELLING_LOCATION_TYPES`), never at the factory or head office.
- SMS (`modules/sms`) goes out only through `SmsService`: it logs every
  message (`sms_messages`, phone encrypted) and sends it with a job on the
  `sms-send` queue, never inside a sale's or payment's transaction
  (`afterSale()`, `afterPayment()` never throw). Gateway clients live in
  `sms/gateways` (BulkSMSBD, smsgat, Alpha, Automas); their keys are kept
  encrypted in `sms_gateways`, checked with the gateway before saving, and
  never returned or audited. Tests fake `fetch`; never call a real gateway.
  Texts come from `SMS_TEMPLATE_DEFS` and `renderSms()` in `packages/shared`.
- Queues other than the stock check are added with `JobsService.register()`
  in a module's `onModuleInit`, and fed with `JobsService.send()`.
- A sale and a cash collection lock their shift `FOR SHARE`; closing takes it
  `FOR UPDATE`, so the drawer count includes every sale that got in.
- An approval (`saleApprovalSchema`) is a PIN typed at the counter or
  `{ requestId }`: a request the counter sent (`ApprovalRequestsService`,
  `approval_requests`) and a manager elsewhere approved. It holds only for
  the cart or return whose `saleFingerprint()` / `returnFingerprint()` it
  was asked for, only for the asker, for `APPROVAL_MINUTES` after approval,
  and once: `ApprovalsService.consume()` marks it USED inside the sale's or
  return's transaction. What the approver sees is worked out by the server
  (`SalesService.assess()`, a dry run of the sale), and only someone who
  could approve it with a PIN sees or decides it.
- Every second-person rule (`CANNOT_DECIDE_OWN`, `RECEIVER_IS_SENDER`) lets
  the actor through when `SettingsService.maySelfApprove(actor)` is true: an
  owner, while the `controls` setting `ownerSelfApproval` is on (the default,
  for an owner running the office alone). The audit entry then carries
  `selfApproved: true`, and the document's `can`/`canDecide` flags agree. A
  new rule of this kind must do the same.
- A stock count moves no stock. Submitting it writes one adjustment request
  through `AdjustmentsService.createRequest()` in the same transaction; a
  location has at most one open count (partial unique index). Scans add to
  the line in one SQL statement so several devices can count together.
- A stock document is decided by someone other than its requester
  (`CANNOT_DECIDE_OWN`). Location-scoped stock routes check the permission at
  that location with `assertAt()` from `inventory/stock-scope.ts`.
- Appearance: a person's own theme, light/dark and text size are the
  `users` columns `theme`, `color_mode`, `font_scale` (null = the business
  default), changed through `PATCH /auth/preferences` and returned as
  `AuthUser.appearance`. The business's look is the `appearance` setting
  (`SettingsService.appearance()`). What a person sees is worked out only by
  `resolveAppearance()` in `packages/shared/src/appearance.ts`; do not
  re-implement the lock or festival rule anywhere else.
  The page is drawn in the look kept in the `appearance` cookie
  (`src/lib/appearance.ts`, read by the root layout); `AppearanceSync` in the
  `(app)` layout corrects it and rewrites the cookie. Sizes must be in `rem`
  (never `px` for text), so the text-size setting scales everything.
- The business's own details and rules live in the `settings` table, read and
  written only through `SettingsService` (`GET/PUT /settings/business`).
  Changing them needs `settings.manage`. Never hard-code a business name.
- Profit shown in the UI is computed with `unitProfit()` from
  `packages/shared/src/money.ts` (exact, bigint). Anything that reveals cost,
  even which items lack one, is for `cost.view` only.
- Spreadsheets are read with `readSheetRows()` and written with
  `sheetBuffer()` (`src/common/spreadsheet`); uploads use `SheetUpload()`.
  Every import and export records itself with `TransfersService.record()`
  (`data_transfers`, append-only). A sheet with any issue saves nothing.
- Background work runs on pg-boss through `JobsService` (`modules/jobs`),
  in the database's `pgboss` schema. `JOBS_ENABLED=false` in the e2e tests
  (only `test/jobs.e2e-spec.ts` turns it on, with `vi.hoisted`) and in
  `pnpm openapi`.
- The API closes every connection when it stops (`forceCloseConnections` in
  `main.ts`) and live streams end on `shuttingDown`; otherwise an idle socket
  keeps the old process alive and a restart or deploy hangs.
- Do not add NestJS Observe or any other service that sends data to a third
  party without the user's decision.
- Cost, profit and supplier money are business-wide: check them with
  `hasGlobalPermission(actor, PERMISSIONS.COST_VIEW)` (or `SUPPLIER_PAY`),
  never `hasPermission` without a location, which a grant at one store would
  satisfy. The same goes for routes over the whole business
  (`@RequireGlobalPermissions`).
- An exchange slip made out to a customer pays only for that customer's sale
  (`lockSlips(tx, ids, customerId)`); slip lookups are throttled.
- Approval PINs: `ApprovalsService.takeAttempt()` counts each try in one SQL
  statement before the PIN is checked, so parallel guesses cannot pass the
  lock. Keep any new secret check the same way.
- A reminder SMS carries the template unless the sender holds `sms.manage`
  globally; one per customer per 12 hours.
- `UsersService.manageable()` refuses a target who holds more than the actor
  could grant (`USER_OUTRANKS_YOU`); a non-owner cannot change the discount
  limit of a role they hold.
- Customers' and suppliers' opening balances come in from a sheet through
  `OpeningBalancesService` (`modules/opening-balances`), all rows in one
  transaction via `CustomersService.insert()` / `SuppliersService.insert()`,
  the same code that adds one.
- Every production build gets a new `DEPLOYMENT_ID` (passed to Next.js as
  `NEXT_DEPLOYMENT_ID`), so a page left open from the previous version reloads
  instead of calling server actions that no longer exist. A client component
  that awaits a server action in a sign-in or similar flow handles a failure.
- `TRUST_PROXY` says which proxies may report a visitor's address
  (`loopback` locally, `loopback, uniquelocal` in the Compose stack); never
  widen it. `RATE_LIMIT_PER_MINUTE` is per internet address, shared by every
  counter on one connection.

## Web conventions

- **Two languages, English (default) and Bangla.** No hard-coded UI text: every
  string comes from `src/messages/bn.json` and `en.json`, which must have the
  same keys (a test enforces it). Write Bangla the way people speak, keeping
  the words they already say in English (stock, barcode, invoice, report).
- Format money, numbers and durations with `src/lib/format.ts`.
- Read anything a person types as money or a count with `readAmount()`,
  `readCount()` or `cleanAmount()` from `packages/shared` (Bangla digits,
  commas, ৳, Tk and spaces all work). Never `Number(...)` or `parseInt` on
  typed text, and no `type="number"` inputs (they refuse Bangla digits): use
  `inputMode="numeric"` or `"decimal"`. An amount that cannot be read is
  refused with a message, never saved as 0.
- A page or form with unsaved work calls `useLeaveGuard(dirty)` (`src/lib`) and
  renders what it returns: leaving through a link then asks first. Mark a
  form as changed after the event (`setTimeout`), never in a capture handler.
- Call the backend through `@bag-erp/api-client` only: `serverApi()` in server
  components (it forwards the visitor's cookie and address), `browserApi` in
  client components. The one exception is `src/lib/upload.ts`, which sends
  files (media uploads with progress, and the product import).
- Categories have a list and a page of their own (`/categories`,
  `CategoryEditor`), shaped like the product page. A product is in exactly one
  category; products are moved in with `moveProductsToCategory`.
- A product is created and edited on one page, `ProductEditor`
  (`src/features/catalog/editor`). Its rules (which variants exist, what is
  dirty, what is sent) live in `draft.ts` and are unit-tested; keep logic
  there, not in the components. It saves the page with `saveProduct` and
  prices with `changeProductPrices`.
- A label's barcode is Code 128 of `scanCodeOf(variant)`: the maker's barcode,
  else our SKU. Barcodes may not look like a SKU (`SKU_PATTERN`). Anything for
  paper renders into a `.print-root` portal (see `features/labels`).
- Pictures and videos are chosen with `<MediaPicker>` and shown with
  `<MediaThumb>` / `<MediaGallery>` (`src/features/media`). Dialogs use
  `<Dialog>` from `components/ui`.
- `getCurrentUser()` returns `null` only on a 401. If the API cannot be
  reached it throws, and `app/error.tsx` offers "Try again": an API restart
  must never look like a sign-out.
- Screens inside `(app)` get the user from `requireUser()`; check a permission
  with `userCan()` and render `<AccessDenied />` when it is missing. Hiding a
  screen is a courtesy only: the API is what enforces access.
- Lists are server components that read filters and the page from the address
  (`searchParams`) and use `<Pagination>`; forms are client components.
- Anything that takes something away goes through `<ConfirmButton>`, which says
  in plain words what will happen.
- Names that come from data but have a translation (built-in roles, permissions,
  audit actions) go through `src/lib/labels.ts`.
- Server components by default; `'use client'` only where state or events need it.

## Design rules

Full version: `docs/DEVELOPMENT-PLAN.md` section 4.8. The product must look
professionally designed, never AI-generated.

- The look is our own (2026-12-16, the owner's decision; it replaced the
  Shopify-admin brief): a dark petrol frame down the side and across the top
  with the page set into it, neutral pages, flat ink buttons, one accent
  (petrol) for links, selection and charts. Type is Anek, one family drawn for
  Latin and Bangla; Bangla digits come from Noto (`Bangla Figures`), because
  Anek's are not one width.
- Two things are the product's own and stay rare: the **hang tag**
  (`LocationDot`, a place's colour) and the **day slip** (`DaySlip`, today's
  sales as a till slip; paper in dark too). Do not add other ornaments.
- Printed papers are built from `features/pos/paper.tsx`: `Roll` for the
  80 mm roll (it measures the content and sets a real page height; `80mm auto`
  is not valid CSS), `A4` with `SheetHead` for sheets, `TotalTag` for the total.
  Black on white only, nothing that needs background printing, and a voided
  sale always prints its void mark.
- Figures on the dashboard are ruled lines (`Ledger`), not cards.
- **Phone first.** Below 1024px there is no side menu: `TabBar` (home, sales,
  sell, stock, menu) and `MobileMenu`. Below 768px a `<Table>` turns each row
  into a short entry with its column names (`stack={false}` for a page that
  folds its own rows), dialogs are sheets from the foot of the screen, fields
  and buttons are 44px tall with 16px text. Filters above a list use
  `<FilterForm>`: choosing applies at once. Something fixed to the foot of the
  screen uses `above-tabs`. Check every screen at 360, 390, 820 and 1024px:
  nothing may pass the edge.
- Colours only from the tokens in `apps/web/src/app/globals.css`. Status
  colours are for status only. No glow, glass or decorative gradients.
- Colour themes (`docs/THEMES.md`): Classic is `:root` / `.dark` in
  `globals.css`; every theme (Classic too, for sample cards) is a
  `[data-theme]` rule in `themes.css`, so any element with `data-theme`
  (plus `dark`) shows that theme. The rules are
  generated from the recipes in `packages/shared/src/themes.ts` with
  `pnpm --filter @bag-erp/web themes:css` (never edit it by hand; a test
  checks it matches). Every theme must pass `THEME_CHECKS` in light and dark.
  Themes change only the shared tokens; status colours, the delete red and
  print pages stay the same in every theme. A new colour token must be added
  to `THEME_TOKENS` and to every theme.
- The Custom theme is built from the business colour with `customTheme()`
  and written into the page by `CustomThemeStyle` (in `PageLook`); it is not
  in themes.css. Location dots are `<LocationDot locationId>` (colours from
  `LOCATION_MARK_COLORS`, generated into themes.css as `--mark-*`); always
  keep the place name beside a dot.
- Content sits on `<Card>` (`shadow-card`, `rounded-lg`). Buttons and inputs are
  `rounded-md`; use the `Button`, `Input`, `Field`, `StatusBadge` components.
- Hover changes colour only; a press shrinks a button by 2%. No shadow appears
  on hover and nothing lifts.
- `shadow-overlay` is for things that float (menus, dialogs, toasts).
- Icons from `lucide-react` only. No emoji.
- Menu sections open and close on a click of their name (`rows-open` /
  `rows-closed`, a grid-row height transition); all start open, closed ones
  are kept in the `nav-closed` cookie, and the section holding the current
  page, and every section in the icon rail, always shows its items.
- Nothing shows a horizontal scrollbar. Tables use `<Table>`, whose wrapper
  `slide-x` slides on a narrow screen with no bar and a soft shadow on the
  side where more columns are; a page's table should fit a 1024px screen
  (stack secondary details under the main one, as Stock history does). Tab
  rows wrap (`flex-wrap`) instead of scrolling.
- Scroll areas that sit beside the page (the menu, side panels) use
  `scroll-quiet` (thin, visible only on hover); a rail too narrow for a bar
  uses `scroll-hidden`. Both in `globals.css`.
- Numbers in tables use `tabular-nums` and align right.
- Motion is short and smooth: 150–200ms, `ease-standard`, opacity and transform.
  No bounce. Nothing animates in the way of POS scanning or typing.
- At the counter a printable key pressed while no typing field and no
  dialog or menu has focus moves focus to the search box first
  (`belongsToSearch()` in `features/pos/scan-focus.ts`), so a scan works
  after the cashier pressed any button. Keep new counter controls compatible.
- Every screen designs its empty, loading and error states.
- The top bar's search (`components/shell/command-palette.tsx`, ⌘K or
  Ctrl+K) lists only what `navGroupsFor(user)` and the user's permissions
  allow; a new screen added to the menu appears in it by itself.
- Charts use Recharts (`src/components/charts`): `TrendChart` for money over
  days (this period plus the period before in grey, crosshair tooltip, table
  view), `RankedBars` for comparing parts, `StatTile` for a figure with its
  change (arrow and sign, never colour alone). Colours only from the
  `--chart-*` tokens (validated with the dataviz skill's validator for light
  and dark); no entrance animation, no pie or donut, no dual axis.

### Frontend skills (load them for every UI change)

Load `frontend-design:frontend-design`, `hzblj-skills:tailwind`,
`hzblj-skills:ui-interactions`, `hzblj-skills:ui-motion` and
`hzblj-skills:ui-surfaces` before building or changing a screen. The rules
above win where a skill disagrees. How they apply here:

- No arbitrary Tailwind values (`[13px]`, `[550]`, `[-1px]`). Use the named
  tokens in `globals.css`: `font-medium` (500) and `font-semibold` (600),
  `text-control` (15px) and `text-2xs` (11px), `grid-cols-main-aside` for a
  page with a side column, on-scale steps (`size-4.5`, `-mb-px`). A new font
  size token must also be added to `src/lib/cn.ts`, or tailwind-merge drops
  a text colour next to it (a test guards this).
- Codes, document numbers and SKUs use the interface font with
  `tabular-nums` and `whitespace-nowrap`, never a monospace face. Monospace is
  kept only for things typed back by hand: 2FA keys, recovery codes,
  temporary passwords, and the audit log's raw values.
- No entrance animation on page changes. Motion answers an action: dialogs,
  menus, notices and the save bar. Something that leaves plays the shorter
  `animate-leave` before it is removed.
- A small close or icon button that floats on its own gets a 40px hit area
  (`after:size-10`); the top bar keeps its 32px buttons, which sit too close
  together for that.
- Action words stay the same through a flow ("Send" → "Sending…" → "sent");
  a dialog's dismiss button must not repeat its action word (use
  `dismissLabel`). Buttons that change label while working keep their width
  (`min-w-24`). An empty list offers the action that fills it.
- No `as` casts in components; narrow with a type check or a Zod schema.
- Check every changed screen in the browser, light and dark, before calling
  it done.

## Working on this machine (for Claude Code sessions)

- The Bash sandbox blocks `pnpm install/add`, Docker, Prisma migrate/seed, the
  e2e tests, `next build` and git writes. Run those with the sandbox off; run
  pnpm sandboxed and it leaves a stray `../.pnpm-store`.
- Prisma 7's `migrate dev` does not regenerate the client: run
  `pnpm --filter @bag-erp/api db:generate` after it, and after `pnpm openapi`
  build the client with `pnpm --filter @bag-erp/api-client build`.
- `head` is broken here; use `sed -n '1,20p'`. Use `</dev/null` with
  `prisma migrate dev` so it never waits on a prompt.
- Dev servers start from `/Users/ruhan/Projects/.claude/launch.json`. If port
  3000 is taken, use `erp-api-3100` + `erp-web-3100` (the API then trusts
  `http://localhost:3100`).
- Signing in as owner, `ho.manager`, a store manager or the accountant shows
  the two-step setup; choose "Skip for now" for a browser check. If you do
  enrol one for a test, delete that user's `mfa_*` rows and sessions
  afterwards so the user can enrol their own phone. The session cookie is `__Host-bagerp-sid` (`SESSION_COOKIE` in `packages/shared`) (Secure), so curl
  must send it by hand with `-H 'Cookie: ...'` over plain http.
