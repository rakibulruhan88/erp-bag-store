# Bag Store ERP — Phase 1 Development Plan

তারিখ: 2026-12-12 · অবস্থা: খসড়া, অনুমোদনের অপেক্ষায়

এই file-টা Phase 1-এর কাজের মূল নকশা। Client যে প্রস্তাবনায় রাজি হয়েছেন (`Bag-Business-System-Proposal-Bangla.pdf`), তার ওপর ভিত্তি করে লেখা। একমাত্র পরিবর্তন: **VAT/Tax বাদ**, software-এ কোনো tax-এর হিসাব থাকবে না।

প্রতিটা milestone আলাদা session-এ করা হবে। নতুন session শুরু করলে আগে এই file আর `CLAUDE.md` পড়ে নিতে হবে।

---

## ১. Phase 1-এ কী থাকছে, কী থাকছে না

**থাকছে**

- Head Office, ১টা warehouse, ১টা কারখানা, ৩টা দোকান (একই market-এ)
- Product, variant (color/size/material), barcode ও label print, Excel থেকে bulk import
- প্রতিটা location-এর আলাদা stock, অন্য দোকানের stock দেখা
- Warehouse থেকে দোকানে transfer, আর customer দাঁড়িয়ে থাকা অবস্থায় দোকান থেকে দোকানে তাৎক্ষণিক transfer
- Supplier, purchase order, মাল বুঝে নেওয়া (GRN), ফেরত, supplier-এর বাকি
- কারখানার তৈরি bag warehouse-এ তোলা (শুধু receipt, কাঁচামালের হিসাব ছাড়া)
- POS: scan করে বিক্রি, discount, ভাগ করে payment, বাকিতে বিক্রি, hold/resume, ফেরত ও বদল, receipt ও A4 invoice, দিনের cash মেলানো
- Wholesale: আলাদা দাম, পরিমাণ অনুযায়ী দাম, challan, বাকির সীমা
- Customer-এর তথ্য, বাকি ও বাকি আদায়
- User, role, permission, 2FA, device নিয়ন্ত্রণ, approval, audit log
- Owner dashboard ও মূল report, Excel export
- খাতা থেকে শুরুর stock ও বাকি তোলা, staff training

**থাকছে না (পরের phase)**

- পুরো production: কাঁচামাল, BOM, production order, costing (Phase 2)
- পুরো accounts: খরচ, cash/bank খাতা, লাভ-ক্ষতি (Phase 2)
- Staff, হাজিরা, বেতন, commission (Phase 2)
- SMS (Phase 2)
- Mobile app (Phase 3)
- Online order, courier, loyalty point (client চাইলে পরে)
- VAT/Tax (বাদ)

---

## ২. Technology

| অংশ            | যা ব্যবহার হবে                                                                 | কারণ                                                                            |
| -------------- | ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| Repo           | pnpm workspace + Turborepo (monorepo)                                         | Web, API আর shared code এক জায়গায়; পরে mobile app একই repo-তে যোগ হবে           |
| Backend        | NestJS (TypeScript), REST API, OpenAPI                                        | Module ভিত্তিক গোছানো কাঠামো; OpenAPI থেকে web ও mobile-এর typed client তৈরি হবে |
| Database       | PostgreSQL 17, Prisma ORM                                                     | Transaction ও row lock দিয়ে stock আর টাকার হিসাব নির্ভুল রাখা যায়                 |
| Web            | Next.js (App Router), React, TypeScript                                       | Admin panel আর POS একই app-এ                                                    |
| UI             | Tailwind CSS, shadcn/ui, TanStack Query, TanStack Table, react-hook-form, zod | দ্রুত, পরিচ্ছন্ন, keyboard দিয়ে চালানো সহজ                                          |
| Validation     | zod (web আর API দুই জায়গায় একই schema, `packages/shared`)                      | এক জায়গায় নিয়ম, দুই জায়গায় ব্যবহার                                                |
| Background job | pg-boss (PostgreSQL-ভিত্তিক queue)                                             | Redis ছাড়াই import, export, পরে SMS; server-এ একটা service কম                   |
| Realtime       | NestJS WebSocket gateway                                                      | Transfer request আর approval-এর notification সাথে সাথে পৌঁছাবে                   |
| Test           | Vitest (unit), আসল PostgreSQL-এ integration test, Playwright (e2e)            | Stock আর টাকার logic test ছাড়া merge হবে না                                     |
| Deploy         | Docker Compose, Nginx, Cloudflare                                             | এক command-এ চালু; staging আর production একই রকম                                 |

Version: scaffold করার দিন যেটা latest stable, সেটা নিয়ে `package.json`-এ pin করা হবে। Machine-এ Node 24, pnpm 10, Docker আর git আগে থেকেই আছে।

---

## ৩. Folder কাঠামো

```
bag-store-erp/
├── apps/
│   ├── api/                 NestJS backend
│   │   ├── prisma/          schema.prisma, migrations, seed
│   │   └── src/
│   │       ├── common/      guards, interceptors, decorators, errors
│   │       ├── modules/
│   │       │   ├── auth/            login, session, 2FA, device
│   │       │   ├── access/          users, roles, permissions
│   │       │   ├── locations/
│   │       │   ├── catalog/         category, brand, product, variant, price, label
│   │       │   ├── inventory/       stock ledger, levels, adjustment, count
│   │       │   ├── transfers/
│   │       │   ├── purchasing/      supplier, PO, GRN, return, payment
│   │       │   ├── production/      Phase 1: শুধু finished goods receipt
│   │       │   ├── sales/           POS sale, payment, return, register
│   │       │   ├── customers/       profile, ledger, collection
│   │       │   ├── approvals/
│   │       │   ├── audit/
│   │       │   ├── notifications/
│   │       │   ├── reports/
│   │       │   └── imports/
│   │       └── main.ts
│   └── web/                 Next.js frontend
│       └── src/
│           ├── app/
│           │   ├── (auth)/          login, 2FA
│           │   ├── (admin)/         dashboard, catalog, inventory, purchase, reports, settings
│           │   └── pos/             POS screen (পুরো পর্দা, keyboard-first)
│           ├── components/
│           ├── features/            module অনুযায়ী UI ও hooks
│           └── lib/                 api client, auth, i18n
├── packages/
│   ├── shared/              zod schema, permission-এর নাম, enum, constant
│   └── api-client/          OpenAPI থেকে তৈরি typed client (web, পরে mobile)
├── infra/                   docker-compose, nginx, backup script
├── docs/
├── CLAUDE.md
└── package.json
```

---

## ৪. মূল নকশার সিদ্ধান্ত

এই সিদ্ধান্তগুলোর ওপর পুরো system দাঁড়িয়ে। কোড শুরুর পর বদলানো ব্যয়বহুল, তাই আগে ঠিক করা।

### ৪.১ Stock: ledger + level

- `stock_movements` হলো stock-এর খাতা। প্রতিটা নড়াচড়া (কেনা, বিক্রি, ফেরত, transfer, adjustment, production, opening) এখানে একটা row। এটা **append-only**: কখনো edit বা delete হবে না, ভুল হলে উল্টো entry দিতে হবে।
- `stock_levels` (location + variant প্রতি একটা row) এখনকার পরিমাণ রাখে। Movement আর level **একই database transaction-এ** বদলাবে, level-এর row lock (`SELECT ... FOR UPDATE`) নিয়ে।
- Database-এ `CHECK (qty_on_hand >= 0)`। Stock না থাকলে বিক্রি আটকাবে। বাস্তবে মাল আছে কিন্তু system-এ নেই, এমন হলে manager-এর approval নিয়ে adjustment করে তারপর বিক্রি।
- সব stock বদলানোর কাজ একটাই service দিয়ে যাবে (`InventoryService.post()`)। অন্য কোনো module সরাসরি `stock_levels` বদলাবে না।
- যেকোনো সময় ledger যোগ করে level-এর সাথে মিলিয়ে দেখার একটা reconciliation job থাকবে।

### ৪.২ খরচ (cost) ও লাভ

- প্রতিটা variant-এর **moving average cost**, পুরো company-র জন্য একটাই (দোকানভেদে আলাদা না, কারণ দাম সব দোকানে এক আর মাল দোকানে-দোকানে ঘোরে)।
- কেনা বা production receipt-এ average নতুন করে হিসাব হবে। Transfer-এ cost বদলাবে না।
- বিক্রির সময়ের cost `sale_items`-এ লিখে রাখা হবে। লাভের report এখান থেকেই আসবে, পরে cost বদলালেও পুরনো বিক্রির লাভ বদলাবে না।
- কেনা দাম আর লাভ দেখার আলাদা permission (`cost.view`)। API response থেকেই field বাদ যাবে, শুধু UI-তে লুকানো না।

### ৪.৩ টাকা

- সব টাকার field `NUMERIC(14,2)`, কোডে `Decimal`। কোথাও float না।
- একটাই currency: BDT। Cash-এ টাকায় round করার setting থাকবে।
- Tax-এর কোনো field থাকবে না।

### ৪.৪ Transfer

দুই রকম, একই table:

| ধরন                                           | ধাপ                                                                                                 |
| --------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| নিয়মিত (warehouse থেকে দোকান)                 | Request → Approve → Dispatch (উৎস থেকে stock কমে, "পথে" থাকে) → Receive (গন্তব্যে stock বাড়ে)         |
| তাৎক্ষণিক (দোকান থেকে দোকান, customer অপেক্ষায়) | Cashier request পাঠায় → উৎস দোকানের staff confirm করে মাল দেয় → চাওয়া দোকানের staff বুঝে নেয় → বিক্রি |

- তাৎক্ষণিক transfer-এ আলাদা approval ধাপ নেই, দুই দোকানের confirm-ই যথেষ্ট (client এভাবেই চেয়েছেন)।
- Request পাঠালে উৎস দোকানের screen-এ সাথে সাথে notification আসবে (WebSocket)।
- কম পেলে বা নষ্ট পেলে receive-এর সময় পরিমাণ কম লেখা যাবে, বাকিটা discrepancy হিসেবে manager-এর কাছে যাবে।
- Dispatch হয়েছে কিন্তু receive হয়নি, এমন মাল কোনো location-এর stock-এ গোনা হবে না। "পথে থাকা" পরিমাণ transfer-এর অবস্থা থেকে হিসাব হবে, আর stock-এর মূল্যের report-এ আলাদা লাইনে দেখাবে।

### ৪.৫ দাম

- প্রতিটা variant-এর `retail_price` আর `wholesale_price`, সব দোকানে এক।
- Wholesale-এ পরিমাণ অনুযায়ী দাম (`price_tiers`: কমপক্ষে কত পিস, কত দাম)।
- Permission থাকলে wholesale bill-এ হাতে দাম বদলানো যাবে, audit log-এ থাকবে।
- দাম বদলের ইতিহাস `price_history`-তে।

### ৪.৬ Document ও নম্বর

- বিক্রি, কেনা, transfer কোনোটাই delete হবে না। বাতিল করতে হলে কারণ লিখে **void** (permission ও approval লাগবে), stock আর খাতায় উল্টো entry পড়বে।
- নম্বর location আর ধরন অনুযায়ী ধারাবাহিক: `S1-INV-000123`, `WH-GRN-000045`। `counters` table-এ row lock দিয়ে, যাতে ফাঁক বা duplicate না হয়।
- POS প্রতিটা বিক্রির সাথে একটা idempotency key পাঠাবে। Internet ঝামেলায় একই request দুবার গেলেও বিক্রি একবারই হবে।

### ৪.৭ Login ও নিরাপত্তা

প্রস্তাবনার Security section-এর প্রতিটা কথা এখানে বাস্তবায়নের রূপে:

| প্রতিশ্রুতি           | বাস্তবায়ন                                                                                                                                                                                                                                                                                                                                                          |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| শক্ত password, hash | Argon2id; কমপক্ষে ১০ অক্ষর, username থাকা চলবে না, বহুল ব্যবহৃত password বাতিল; ৫ বার ভুলে ১৫ মিনিট account বন্ধ                                                                                                                                                                                                                                                         |
| 2FA                | Owner, Head Office Manager, Store Manager, Accountant-এর জন্য বাধ্যতামূলক TOTP (authenticator app); ১০টা recovery code; গোপন key AES-256-GCM দিয়ে encrypt করা; ৫ বার ভুলে ১৫ মিনিট বন্ধ                                                                                                                                                                                |
| Session            | Server-এ রাখা session (`@nestjs/authentication`); browser-এ শুধু একটা random token-এর cookie (`__Host-sid`: `HttpOnly`, `Secure`, `SameSite=Lax`), database-এ তার SHA-256 hash; নিষ্ক্রিয় থাকলে ২ ঘণ্টায়, আর যেকোনো অবস্থায় ১৬ ঘণ্টায় logout; role বদল বা user বন্ধ করলে পরের request-এই কার্যকর; owner যেকোনো session বাতিল করতে পারবেন। Mobile app-এর সময় token যোগ হবে। |
| Permission         | প্রতিটা endpoint-এ guard; permission role-এ, role user-এ, location ধরে                                                                                                                                                                                                                                                                                             |
| Device             | POS শুধু নিবন্ধিত device থেকে; নতুন device-এ login হলে owner-কে notification                                                                                                                                                                                                                                                                                          |
| ঝুঁকির কাজে approval | দাম বদল, সীমার বেশি discount, void, stock adjustment: manager-এর PIN বা approval request                                                                                                                                                                                                                                                                          |
| HTTPS              | Cloudflare + Nginx, TLS 1.3, HSTS                                                                                                                                                                                                                                                                                                                                 |
| Data encrypt       | Server-এর disk encrypt করা; backup আলাদা key দিয়ে encrypt; customer-এর phone number field-level AES-256-GCM, খোঁজার জন্য HMAC blind index                                                                                                                                                                                                                           |
| OWASP Top 10       | Prisma-র parameterized query, zod validation, React-এর escaping + CSP, CSRF-এর জন্য SameSite cookie ও custom header, Helmet                                                                                                                                                                                                                                        |
| আক্রমণ ঠেকানো       | Rate limit, ভুল password-এ lockout, Cloudflare WAF                                                                                                                                                                                                                                                                                                                 |
| Server             | শুধু 80/443 খোলা, SSH key, database বাইরে থেকে বন্ধ, স্বয়ংক্রিয় security update                                                                                                                                                                                                                                                                                        |
| Audit log          | `audit_logs` append-only; application-এর database user-এর এই table-এ UPDATE/DELETE-এর অধিকার থাকবে না                                                                                                                                                                                                                                                             |
| Backup             | প্রতি রাতে encrypted `pg_dump`, আলাদা জায়গায় (object storage), ৬০ দিন; মাসে একবার restore করে দেখা                                                                                                                                                                                                                                                                 |
| Testing            | প্রতি release-এ dependency scan; চালুর আগে security test                                                                                                                                                                                                                                                                                                            |

Phone number encrypt করার ফল: পুরো number দিয়ে খোঁজা যাবে, number-এর অংশ দিয়ে না। নাম দিয়ে খোঁজা স্বাভাবিকভাবেই চলবে।

### ৪.৮ Design-এর নিয়ম

> **2026-12-16 থেকে বদলেছে:** নিচের Shopify-ধাঁচের চেহারা (রং, bevel, font, মাপ) আর চলে না। এখনকার নিয়ম `CLAUDE.md`-এর "Design rules"-এ। Emoji, glow, gradient না থাকা, `tabular-nums`, keyboard, খালি/loading/error অবস্থার নিয়মগুলো আগের মতোই আছে।

লক্ষ্য: দেখে যেন মনে হয় অভিজ্ঞ designer-এর হাতে বানানো পেশাদার business software, AI দিয়ে বানানো template না। চেহারা Shopify admin-এর এখনকার dashboard-এর ধাঁচে (Shopify-র logo বা নাম ব্যবহার না করে)।

**রং**

- পাতার পটভূমি হালকা ধূসর (`#f1f1f1`), তার ওপর সাদা card। উপরে পুরো চওড়া কালো top bar (`#1a1a1a`), বাঁয়ে ধূসর menu rail (`#ebebeb`), বাছাই করা menu সাদা।
- মূল button গাঢ় ধূসর (`#303030`), আলাদা কোনো brand রং নেই। Link আর focus নীল (`#005bd3`)।
- সবুজ, হলুদ, লাল, নীল শুধু অবস্থা বোঝাতে (badge, সতর্কবার্তা), সাজানোর জন্য না।
- Glow, glassmorphism, বেগুনি-নীল রঙের ছড়াছড়ি, gradient লেখা: কোনোটাই না।
- সব রং `globals.css`-এর token থেকে। Component-এ সরাসরি hex লেখা যাবে না। Light আর dark দুই theme-ই token দিয়ে (Shopify-র dark theme নেই, আমাদেরটা একই ধূসর ধারায় বানানো)।

**Surface ও hover**

- Card: সাদা, ১২px radius, নিচে হালকা রেখার মতো shadow (`shadow-card`)। Button আর input ৮px radius।
- মূল আর সাধারণ button-এ Shopify-র মতো হালকা bevel (`shadow-button`, `shadow-button-primary`)। এটা button-এর স্থির চেহারা।
- Hover-এ কোনো shadow যোগ হবে না, উপরে ওঠা (lift) বা বড় হওয়া (scale) হবে না। Hover মানে শুধু রঙের সামান্য বদল।
- ভেসে থাকা জিনিসে (dropdown, dialog, toast) `shadow-overlay`।

**লেখা**

- Latin আর সংখ্যায় Inter (Shopify admin-এর font), Bangla-য় Noto Sans Bengali। দুটোই project-এর ভেতরে রাখা (self-hosted)।
- মূল লেখা ১৩px (Bangla-য় ১৪px), শিরোনাম ৬৫০ ওজনের, button আর menu ৫৫০।
- Table আর টাকার অঙ্কে সমান চওড়া সংখ্যা (`tabular-nums`), ডান দিকে সারিবদ্ধ।
- Screen-এ কোনো emoji না। Icon শুধু `lucide-react` থেকে, এক মাপে, এক stroke-এ।
- ঘন কিন্তু পড়তে আরামদায়ক: এটা সারাদিন ব্যবহারের software, landing page না।

**Animation**

- মসৃণ কিন্তু ছোট: ১৫০ থেকে ২০০ms, `ease-out` ধরনের curve। Sidebar খোলা-বন্ধ, dropdown, dialog, page বদল, theme বদল।
- Bounce, spring-এর লাফ, ঘোরা, মনোযোগ টানা animation না। POS-এ scan আর টাইপের সময় কোনো animation কাজ আটকাবে না।
- যতটা সম্ভব শুধু `opacity` আর `transform` animate হবে, যাতে ধীর computer-এও আটকে না যায়। একমাত্র ব্যতিক্রম sidebar-এর চওড়া হওয়া বা সরু হওয়া।
- `prefers-reduced-motion` চালু থাকলে animation বন্ধ।

**ব্যবহার**

- সব কাজ keyboard দিয়ে করা যাবে, focus স্পষ্ট দেখা যাবে।
- খালি অবস্থা, loading আর error-এর জন্য প্রতিটা screen-এ নির্দিষ্ট নকশা থাকবে।

### ৪.৯ অন্যান্য

- **একটা company, একটা deployment।** Multi-tenant না। অন্য client-কে দিতে হলে আলাদা deployment।
- **সময়:** database-এ UTC, দেখানো হবে Asia/Dhaka-য়।
- **Barcode:** নিজস্ব SKU থেকে Code 128। Scanner keyboard-এর মতো কাজ করে, আলাদা driver লাগবে না।
- **Print:** receipt (80mm) আর A4 invoice browser-এর print দিয়ে, নির্দিষ্ট CSS template। Label-এর মাপ setting থেকে বদলানো যাবে, printer কেনার পর চূড়ান্ত হবে।
- **ছবি:** server-এর disk-এ, ছোট মাপে রূপান্তর করে। Storage-এর কোড আলাদা interface-এ, পরে object storage-এ সরানো সহজ হবে।
- **খোঁজা:** নাম আর SKU-তে `pg_trgm` index, barcode-এ হুবহু মিল। কয়েক হাজার variant-এ তাৎক্ষণিক ফল।
- **Realtime ছাড়া বাকি সব সাধারণ REST।** POS online-only, internet না থাকলে বিক্রি বন্ধ (প্রস্তাবনায় backup internet-এর কথা বলা আছে)।

---

## ৫. Database-এর মূল table

| ভাগ        | Table                                                                                                                                                                                                             |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| প্রতিষ্ঠান   | `locations` (STORE / WAREHOUSE / FACTORY / HQ), `settings`, `counters`                                                                                                                                            |
| Access     | `users`, `roles`, `permissions`, `role_permissions`, `user_roles` (location সহ), `sessions`, `devices`, `totp_secrets`, `approval_requests`, `audit_logs`, `notifications`                                        |
| Catalog    | `categories` (tree), `brands`, `colors`, `sizes`, `materials`, `products`, `product_variants`, `product_images`, `collections`, `product_collections`, `price_tiers`, `price_history`                             |
| Stock      | `stock_levels`, `stock_movements`, `transfers`, `transfer_items`, `stock_adjustments`, `stock_adjustment_items`, `stock_counts`, `stock_count_items`                                                              |
| কেনা       | `suppliers`, `purchase_orders`, `purchase_order_items`, `goods_receipts`, `goods_receipt_items`, `purchase_returns`, `purchase_return_items`, `supplier_payments`, `supplier_ledger_entries`                      |
| Production | `production_receipts`, `production_receipt_items`                                                                                                                                                                 |
| বিক্রি      | `customers` (RETAIL / WHOLESALE, credit limit), `sales`, `sale_items`, `sale_payments`, `sale_returns`, `sale_return_items`, `held_sales`, `payment_methods`, `promotions`, `register_sessions`, `cash_movements` |
| বাকি       | `customer_payments`, `customer_ledger_entries`                                                                                                                                                                    |
| Import     | `import_jobs`                                                                                                                                                                                                     |

নিয়ম: প্রতিটা table-এ `id` (UUID v7), `created_at`, `created_by`; লেনদেনের table-এ `location_id`; খাতার table (`*_ledger_entries`, `stock_movements`, `audit_logs`) append-only।

---

## ৬. Role ও permission

Permission-এর নাম `module.action` ধরনের (`sale.create`, `sale.void`, `discount.override`, `cost.view`, `transfer.request`, `transfer.confirm`, `stock.adjust`, `price.update`)। Role হলো permission-এর সেট, owner চাইলে বদলাতে পারবেন। শুরুতে এই ৭টা role তৈরি থাকবে:

| Role                | Location    | মূল permission                                                                              |
| ------------------- | ----------- | ------------------------------------------------------------------------------------------ |
| Owner               | সব          | সব কিছু                                                                                     |
| Head Office Manager | সব          | কেনা, দাম, transfer approve, সব report                                                     |
| Store Manager       | নিজের দোকান | বিক্রি, ফেরত, void approve, discount approve, stock count, transfer confirm, দোকানের report |
| Cashier / Salesman  | নিজের দোকান | বিক্রি, customer যোগ, অন্য দোকানের stock দেখা, transfer request; `cost.view` নেই             |
| Warehouse Keeper    | Warehouse   | GRN, production receipt, transfer dispatch, adjustment request                             |
| Production Manager  | কারখানা     | Production receipt তৈরি                                                                    |
| Accountant          | সব          | Supplier ও customer payment, বাকির report, cost দেখা                                       |

---

## ৭. Milestone

প্রতিটা milestone শেষে চালু অবস্থায় দেখানো যাবে। "শেষ মানে" অংশের সব কিছু না হলে পরের milestone শুরু হবে না।

### M0 — ভিত্তি

- Monorepo, NestJS ও Next.js scaffold, Prisma, Docker Compose (PostgreSQL), lint, format, test চালানোর ব্যবস্থা
- `CLAUDE.md` (নিয়ম ও command), `.env.example`, git repo
- Web-এর মূল কাঠামো: layout, sidebar, theme, ভাষার ব্যবস্থা
- API-র সাধারণ অংশ: error-এর ধরন, pagination, OpenAPI, typed client তৈরি
- CI (GitHub Actions): lint, type check, test

**শেষ মানে:** `pnpm dev` দিলে web আর API চলে, health check সবুজ, CI পাস।

### M1 — Login, user, permission

- Location তৈরি (HQ, warehouse, কারখানা, ৩ দোকান) seed-এ
- User, role, permission, location অনুযায়ী role
- Login, logout, session, refresh, lockout, password বদল
- TOTP 2FA ও recovery code
- Device নিবন্ধন, নতুন device-এর notification
- Audit log-এর ভিত্তি ও দেখার screen
- User ও role ব্যবস্থাপনার UI

**শেষ মানে:** ৭টা role দিয়ে login করে প্রত্যেকে শুধু নিজের অনুমোদিত জিনিস দেখে; permission ছাড়া API ডাকলে 403; test-এ প্রমাণিত।

### M2 — Product ও barcode

- Category, brand, color, size, material, collection
- Product ও variant তৈরি, ছবি, দাম, wholesale tier
- SKU ও barcode তৈরি, label print
- Excel import: template, যাচাই, ভুলের তালিকা, preview, তারপর চূড়ান্ত
- দাম বদল (approval সহ) ও ইতিহাস
- দ্রুত খোঁজা
- Label: এখনকার stock যত কপি, label-এ দোকানের নাম, বাড়তি মাপ (40×20, 50×30, 62×29) _(NexaStore তুলনা থেকে)_
- Product তালিকায় "cost নেই" filter; product পাতায় প্রতি পিসে লাভ ও margin সাথে সাথে _(NexaStore তুলনা থেকে)_

**শেষ মানে:** ৫,০০০ variant import করে নাম, SKU বা barcode দিয়ে এক সেকেন্ডের কম সময়ে পাওয়া যায়; label ছাপা যায়।

### M3 — Stock-এর মূল অংশ

- `InventoryService`: ledger, level, lock, average cost
- শুরুর stock তোলা (Excel ও হাতে)
- Stock adjustment (কারণ ও approval সহ)
- Stock count: scanner দিয়ে গোনা, পার্থক্য দেখা, approve করলে adjustment
- Stock-এর screen: location অনুযায়ী, সব location পাশাপাশি, কম stock-এর তালিকা
- Reconciliation job
- Excel: আগের product update (শুধু update, বা add+update), দামের তালিকা ও পুরো catalogue export, stock count sheet export করে গুনে আবার তোলা, import/export-এর ইতিহাস _(NexaStore তুলনা থেকে)_
- Stock-এর মূল্য: cost-এ ও বিক্রয় দামে, সব বিক্রি হলে সম্ভাব্য লাভ, category ও location অনুযায়ী _(NexaStore তুলনা থেকে)_

**শেষ মানে:** একসাথে অনেক request দিয়েও (concurrency test) stock কখনো ঋণাত্মক হয় না, ledger আর level সবসময় মেলে।

### M4 — কেনা, supplier, production receipt

- Supplier ও তার খাতা
- Purchase order, আংশিক GRN, purchase return
- Supplier payment ও বাকি
- কারখানা থেকে তৈরি bag warehouse-এ তোলা (cost সহ)
- Purchase-এ supplier-এর bill নম্বর, supplier-এর ছাড়, পরিবহন খরচ, এখন কত দেওয়া হলো; bill থেকে সরাসরি label print; payment void না করে bill void করা যাবে না _(NexaStore তুলনা থেকে)_
- To Restock পাতা: গত ৩০ দিনের বিক্রি, শেষ কবে কেনা, supplier ধরে, কত কিনতে হবে, purchase draft, Excel, "Copy for WhatsApp" _(NexaStore তুলনা থেকে)_

**শেষ মানে:** PO থেকে GRN করলে warehouse-এ stock আর average cost ঠিকভাবে বদলায়, supplier-এর বাকি মেলে।

### M5 — Transfer

- নিয়মিত transfer: request, approve, dispatch, receive, discrepancy
- তাৎক্ষণিক transfer: POS থেকে request, উৎস দোকানে realtime notification, দুই পক্ষের confirm
- "পথে থাকা" stock দেখা, transfer-এর ইতিহাস

**শেষ মানে:** দুই browser-এ দুই দোকান খুলে পুরো তাৎক্ষণিক transfer এক মিনিটের মধ্যে করা যায়; e2e test আছে।

### M6 — POS (খুচরা বিক্রি)

- Register session: খোলা, cash ঢোকানো/বের করা, বন্ধ করে মেলানো
- POS screen: scan, খোঁজা, cart, পরিমাণ, keyboard shortcut
- Discount (item ও bill), সীমার বেশি হলে manager-এর PIN
- Promotion (তারিখ ধরে category বা product-এ ছাড়)
- Payment: cash, card, bKash, Nagad, Rocket, bank, ভাগ করে
- Hold ও resume
- Receipt ও A4 invoice
- Stock না থাকলে অন্য দোকানে আছে কি না সেখান থেকেই দেখা ও request
- Cashier-এর সর্বনিম্ন দাম (এর নিচে শুধু manager/owner); role-এ ছাড়ের সীমা % আর সর্বোচ্চ টাকা দুটোই; রাউন্ড ফিগার ছাড়ের বোতাম _(NexaStore তুলনা থেকে)_
- Receipt-এর শেষ লাইন (যেমন বদলানোর নিয়ম), setting থেকে _(NexaStore তুলনা থেকে)_
- দিন শেষের হিসাব owner-এর কাছে (বিক্রি, লাভ, cash থাকার কথা ও গোনা, পার্থক্য); পার্থক্য নির্দিষ্ট টাকার বেশি হলে সতর্কবার্তা _(NexaStore তুলনা থেকে)_

**শেষ মানে:** scanner দিয়ে ৫টা item-এর বিক্রি ৩০ সেকেন্ডে শেষ হয়; একই request দুবার গেলেও বিক্রি একটাই; cash মেলানোর হিসাব ঠিক।

### M7 — Customer, বাকি, ফেরত

- Customer-এর তথ্য, কেনাকাটার ইতিহাস
- বাকিতে বিক্রি, customer-এর খাতা, বাকি আদায়
- ফেরত ও বদল (আগের বিক্রির সাথে যুক্ত), টাকা ফেরত বা বাকি থেকে সমন্বয়
- বিক্রি void (approval সহ)
- ফেরতের সময়সীমা: বিক্রির N দিনের মধ্যে cashier নিতে পারবে, পরে শুধু manager, কারণসহ (receipt-এর শেষ লাইনের সাথে মিলিয়ে) _(NexaStore তুলনা থেকে)_
- একই customer দুবার থাকলে merge _(NexaStore তুলনা থেকে)_
- বাকির খাতা থেকে WhatsApp-এ তাগাদা (`wa.me` link, কোনো খরচ বা API নেই) _(NexaStore তুলনা থেকে)_

**শেষ মানে:** বাকি, আদায়, ফেরত মিলিয়ে customer-এর খাতার balance সবসময় সঠিক; ফেরতের মাল stock-এ ফেরে।

### M8 — Wholesale

- Wholesale customer, বাকির সীমা
- পরিমাণ অনুযায়ী দাম, permission থাকলে হাতে দাম
- Wholesale invoice ও challan
- বাকির বয়স (কত দিনের বাকি)
- প্রতি customer-এর দামের তালিকা: খুচরা বা wholesale _(NexaStore তুলনা থেকে)_
- Pack (ডজন/carton) হিসেবে বিক্রি, stock পিসে থাকবে: client নিশ্চিত করলে _(NexaStore তুলনা থেকে)_

**শেষ মানে:** সীমা পার হলে বিক্রি আটকায় (approval ছাড়া); invoice ও challan ছাপা যায়।

### M9 — Dashboard ও report

- Owner dashboard: আজকের বিক্রি, লাভ, stock-এর মূল্য, দোকান অনুযায়ী
- বিক্রি (দোকান, দিন, product, category, salesman, payment), বেশি ও কম চলা bag
- Stock, transfer, কেনা, supplier-এর বাকি, customer-এর বাকি, দৈনিক cash
- মোট লাভ (বিক্রি বিয়োগ cost)
- Excel export
- Report-এর উপরে এক-দুই লাইনের সারাংশ ("এই মাসে লাভ এত, গত মাসের চেয়ে এত বেশি"); আগের সময়ের সাথে তুলনা _(NexaStore তুলনা থেকে)_
- সতর্কবার্তা: cost-এর নিচে বিক্রি হওয়া মাল _(NexaStore তুলনা থেকে)_
- Audit log CSV export; উপরের bar-এ দ্রুত কাজের shortcut (POS, নতুন product) আর ⌘K খোঁজা _(NexaStore তুলনা থেকে)_

**শেষ মানে:** প্রতিটা report-এর সংখ্যা হাতে করা হিসাবের সাথে মেলে (test data দিয়ে যাচাই)।

### M10 — পাকা করা ও চালু

- Server তৈরি, Docker deploy, Cloudflare, backup ও restore-এর মহড়া
- Security test, load test (৩ দোকানে একসাথে বিক্রি)
- Staging-এ client-এর পরীক্ষা (UAT)
- আসল product, শুরুর stock, customer ও supplier-এর বাকি তোলা
- Staff training, user guide (Bangla)
- চালু, প্রথম সপ্তাহ পাশে থাকা

**শেষ মানে:** ৩ দোকান আসল বিক্রি software-এ করছে, backup থেকে restore প্রমাণিত।

### সময়ের আনুমানিক ধারণা

M0 থেকে M9 প্রতিটা মোটামুটি এক সপ্তাহ, M10 দুই সপ্তাহ: সব মিলিয়ে **১১ থেকে ১৩ সপ্তাহ**। NexaStore তুলনা থেকে যোগ হওয়া feature-গুলোর জন্য আরও প্রায় ১ থেকে ১.৫ সপ্তাহ। এটা অনুমান, client-এর feedback কত দ্রুত আসে আর hardware কবে আসে তার ওপর বদলাবে।

---

## ৮. কাজের নিয়ম

- প্রতিটা milestone নিজের branch-এ, শেষ হলে `main`-এ merge।
- Stock, টাকা, permission-এর প্রতিটা logic-এর test থাকবে। Test ছাড়া এই অংশের কোড merge হবে না।
- Database-এর প্রতিটা পরিবর্তন Prisma migration দিয়ে, হাতে না।
- কোনো secret repo-তে না, `.env`-এ।
- প্রতিটা milestone শেষে staging-এ তুলে client-কে দেখানো।
- এক milestone, এক session। শুরুতে এই file আর `CLAUDE.md` পড়া।

---

## ৯. ধরে নেওয়া বিষয় (client নিশ্চিত করলে ভালো)

Client-এর কাছ থেকে এখনো উত্তর আসেনি, তাই আপাতত এভাবে ধরা হয়েছে। ভুল হলে সংশ্লিষ্ট milestone-এর আগে জানালে বদলানো সহজ।

| বিষয়                      | যা ধরা হয়েছে                                                                                              | কোন milestone-এ লাগবে |
| ------------------------- | --------------------------------------------------------------------------------------------------------- | --------------------- |
| প্রতি দোকানে counter       | ১ থেকে ৩টা; system-এ সংখ্যার সীমা নেই                                                                      | M6                    |
| কারখানা                   | নিজেদের; Phase 1-এ শুধু তৈরি bag তোলা                                                                       | M4                    |
| Wholesale-এর দাম          | নির্দিষ্ট wholesale দাম + পরিমাণ অনুযায়ী ধাপ, দরকারে হাতে বদল                                                | M8                    |
| Wholesale কোথা থেকে বিক্রি | Warehouse আর দোকান, দুই জায়গা থেকেই                                                                        | M8                    |
| Stock শূন্য হলে বিক্রি       | আটকাবে; manager adjustment করলে তবে বিক্রি                                                                 | M3, M6                |
| খুচরা বাকি                 | Customer-এর নাম ও phone ছাড়া বাকিতে বিক্রি হবে না                                                          | M7                    |
| অন্য দোকানে ফেরত           | এক দোকানে কেনা মাল ৩ দোকানের যেকোনোটায় ফেরত বা বদল করা যাবে; মাল যে দোকানে ফেরত এল, সেখানকার stock-এ ঢুকবে | M7                    |
| পুরনো বাকি                 | খাতার আগের বাকি (customer ও supplier) "opening balance" entry হিসেবে খাতায় উঠবে                           | M4, M7, M10           |

---

## ১০. সিদ্ধান্ত

**নেওয়া হয়েছে**

- **Software-এর ভাষা: Bangla আর English দুটোই** (2026-12-12)। প্রতিটা user নিজের ভাষা বেছে নেবে, পছন্দটা তার profile-এ থাকবে। Default Bangla। Screen-এর কোনো লেখা কোডে সরাসরি থাকবে না, সব `next-intl`-এর message file (`bn.json`, `en.json`) থেকে আসবে। সংখ্যা, টাকা আর তারিখ ভাষা অনুযায়ী দেখাবে। Receipt আর invoice-এর ভাষা setting থেকে ঠিক করা যাবে। Product-এর নাম যে ভাষায় লেখা হবে সেভাবেই থাকবে, অনুবাদ হবে না। **হালনাগাদ (2026-12-12): default ভাষা English; Bangla user নিজে বেছে নিতে পারে।**

**হালনাগাদ (2026-12-13): 2FA আর বাধ্যতামূলক নয়।** Owner, manager আর accountant-কে sign-in-এর সময় চালু করতে বলা হয়, কিন্তু "এখন না" চেপে বাদ দেওয়া যায়, আর যে কেউ বন্ধও করতে পারেন। নিচের নিরাপত্তা table-এর 2FA লাইন এই হালনাগাদের আগের।

- **পরে অনেক ব্যবসার জন্য (multi-tenant) হতে পারে** (2026-12-12)। এখন system এক client-এর জন্য, multi-tenant বানানো হচ্ছে না। কিন্তু developer পরে একই software অনেক দোকানের কাছে বিক্রি করতে পারেন, তাই এমন কিছু করা হবে না যা সেই পথ কঠিন করে:
  - ব্যবসার নাম, ঠিকানা, logo, receipt-এর লেখা, নিয়ম (ছাড়ের সীমা, ফেরতের দিন ইত্যাদি) code-এ নয়, settings table-এ।
  - নতুন unique নিয়ম (code, নম্বর, নাম) এমনভাবে লেখা যাতে পরে ব্যবসা অনুযায়ী ভাগ করা যায়; একটা "পুরো system-এ একটাই" ধরে নেওয়া global জিনিস যোগ করার আগে ভাবতে হবে।
  - File-এর key, counter আর job-এ কোনো জায়গায় ব্যবসা একটাই, এমন ধরে নেওয়া হবে না।
  - Client-এর ব্যবসার নিজস্ব জিনিস (bag-এর option, তাদের দোকানের নাম) seed বা setting-এ থাকবে, schema-য় নয়।
  - এই code অন্য ব্যবসায় বিক্রি করার আগে client-এর সাথে code-এর মালিকানা নিয়ে চুক্তি দেখে নিতে হবে।

**এখনো বাকি**

1. **GitHub:** private repo কোন account-এ হবে? (ততদিন git শুধু local-এ চলবে।)
2. **Server:** আগের VPS-এই, নাকি এই project-এর জন্য নতুন VPS? (Staging-এর জন্য M1-এর পর থেকে লাগবে।)
