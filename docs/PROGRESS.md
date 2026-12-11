# Progress

এই file-এ project-এর অগ্রগতি লেখা থাকে। প্রতিটা কাজের session শেষে আপডেট হয়।
পুরো পরিকল্পনা: [DEVELOPMENT-PLAN.md](DEVELOPMENT-PLAN.md)

**শেষ আপডেট:** 2026-12-12
**কোথায় চলছে:** শুধু local (developer-এর Mac)। VPS বা staging-এ এখনো কিছু ওঠেনি।
**এখনকার branch:** `main`
**GitHub:** https://github.com/rakibulruhan88/erp-bag-store (public)

## Milestone

| ধাপ | কাজ                                                 | অবস্থা   |
| --- | --------------------------------------------------- | ------- |
| M0  | ভিত্তি: project কাঠামো, database, দুই ভাষার web shell | শেষ     |
| M1  | Login, user, role, 2FA, audit log                   | শুরু হয়নি |
| M2  | Product, variant, barcode, Excel import             | শুরু হয়নি |
| M3  | Stock-এর মূল অংশ, শুরুর stock, stock count             | শুরু হয়নি |
| M4  | কেনা, supplier, production receipt                  | শুরু হয়নি |
| M5  | Transfer (নিয়মিত ও তাৎক্ষণিক)                        | শুরু হয়নি |
| M6  | POS: খুচরা বিক্রি                                     | শুরু হয়নি |
| M7  | Customer, বাকি, ফেরত ও বদল                          | শুরু হয়নি |
| M8  | Wholesale                                           | শুরু হয়নি |
| M9  | Dashboard ও report                                  | শুরু হয়নি |
| M10 | Server, security test, data তোলা, training, চালু     | শুরু হয়নি |

## M0-এর কাজ

- [x] Git repo, monorepo কাঠামো (pnpm + Turborepo)
- [x] Shared package: ভাষা, error-এর ধরন, pagination, permission-এর নাম
- [x] API-র কোড লেখা: config যাচাই, error-এর এক রকম shape, security header, request id, health check, OpenAPI
- [x] Package install আর database (Docker) চালু
- [x] প্রথম database migration (`settings` table) আর seed
- [x] Web shell: layout, sidebar, light ও dark theme, Bangla ও English
- [x] API-র typed client তৈরি (OpenAPI থেকে)
- [x] Lint, typecheck, test (৩৩টা), build সব পাস
- [x] Browser-এ দুই ভাষা, দুই theme, sidebar আর phone-এর মাপে দেখে যাচাই
- [x] `CLAUDE.md`, README আর CI workflow
- [x] Git commit আর GitHub-এ push
- [ ] GitHub Actions-এর CI পাস করেছে কি না দেখা

যা যাচাই হয়নি: root থেকে এক command-এ `pnpm dev` (API আর web আলাদা করে চালিয়ে দেখা হয়েছে), আর GitHub Actions-এর workflow (প্রথম push-এর পর ফল দেখা বাকি)।

## সিদ্ধান্তের খাতা

| তারিখ      | সিদ্ধান্ত                                                                                                                                      |
| ---------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-12-12 | Client প্রস্তাবনায় রাজি। VAT/Tax পুরোপুরি বাদ।                                                                                                   |
| 2026-12-12 | Software Bangla ও English দুই ভাষায়, user নিজে বাছবে, default Bangla।                                                                         |
| 2026-12-12 | Design: পেশাদার, AI-র ছাপ ছাড়া; hover-এ shadow না; ছোট মসৃণ animation।                                                                        |
| 2026-12-12 | TypeScript 6.0 (7.0 না): NestJS, ESLint আর Next-এর tooling এখনো 7 সমর্থন করে না।                                                              |
| 2026-12-12 | Prisma 7.10 (8.0 না): 8 এখনো release candidate।                                                                                              |
| 2026-12-12 | NestJS-এর নিজস্ব zod validation আর security header ব্যবহার, আলাদা library (`nestjs-zod`, `helmet`) লাগেনি।                                     |
| 2026-12-12 | NestJS-এর scaffold-এ থাকা NestJS Observe (বাইরের telemetry service) যোগ করা হয়নি।                                                            |
| 2026-12-12 | টাকা আর সংখ্যা দুই ভাষাতেই লাখ-কোটির হিসাবে ভাগ হবে (১২,৫০,০০০): Bangla-য় বাংলা অঙ্ক, English-এ ইংরেজি অঙ্ক।                                     |
| 2026-12-12 | ESLint 9 (10 না): Next-এর lint plugin এখনো 10 সমর্থন করে না।                                                                                  |
| 2026-12-12 | Development-এ শুধু database Docker-এ; API আর web সরাসরি Node-এ (দ্রুত reload)। Server-এ তিনটাই Docker-এ চলবে।                                    |
| 2026-12-12 | Code GitHub-এ `rakibulruhan88/erp-bag-store` repo-তে, public (user-এর সিদ্ধান্ত)। M0 সরাসরি `main`-এ; M1 থেকে প্রতিটা milestone নিজের branch-এ। |

## বাকি সিদ্ধান্ত

- Staging আর production কোন VPS-এ হবে

## Client-এর কাছ থেকে এখনো জানা বাকি

- প্রতি দোকানে কয়টা counter আর কতজন staff
- কারখানা নিজেদের কি না, কাঁচামালের হিসাব software-এ রাখবেন কি না
- Wholesale-এর দাম নির্দিষ্ট তালিকা থেকে, নাকি প্রতিবার আলাদা
- Phase 1 কবে চালু চান
