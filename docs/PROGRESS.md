# Progress

এই file-এ project-এর অগ্রগতি লেখা থাকে। প্রতিটা কাজের session শেষে আপডেট হয়।
পুরো পরিকল্পনা: [DEVELOPMENT-PLAN.md](DEVELOPMENT-PLAN.md)

**শেষ আপডেট:** 2026-12-16
**কোথায় চলছে:** শুধু local (developer-এর Mac)। VPS বা staging-এ এখনো কিছু ওঠেনি।
**এখনকার branch:** `m1-auth`
**GitHub:** https://github.com/rakibulruhan88/erp-bag-store (public)

## Milestone

| ধাপ | কাজ                                                 | অবস্থা                                            |
| --- | --------------------------------------------------- | ------------------------------------------------ |
| M0  | ভিত্তি: project কাঠামো, database, দুই ভাষার web shell | শেষ                                              |
| M1  | Login, user, role, 2FA, audit log                   | শেষ (device নিবন্ধন M6-এ)                         |
| M2  | Product, variant, barcode, Excel import             | শেষ (শুধু দামের approval client-এর উত্তরের অপেক্ষায়) |
| M3  | Stock-এর মূল অংশ                                     | শেষ                                              |
| M4  | কেনা, supplier, production receipt                  | শেষ                                              |
| M5  | Transfer (নিয়মিত ও তাৎক্ষণিক)                        | শেষ                                              |
| M6  | POS: খুচরা বিক্রি                                     | শেষ                                              |
| M7  | Customer, বাকি, ফেরত ও বদল                          | শেষ (ভাগ ১ ও ২)                                  |
| M8  | Wholesale                                           | শেষ (ডজন/carton client-এর উত্তরের অপেক্ষায়)        |
| M9  | Dashboard ও report                                  | শেষ                                              |
| M10 | Server, security test, data তোলা, training, চালু     | চলছে (server-এর বাইরের কাজ শেষ)                  |

## বাকি কাজ: এক নজরে

_শেষ হালনাগাদ 2026-12-13। প্রতিটা milestone-এর পুরো বিবরণ [DEVELOPMENT-PLAN.md](DEVELOPMENT-PLAN.md)-এর ৭ নম্বর অংশে।_

### ১. Phase 1-এ বানানো বাকি

| ধাপ | যা বাকি                                                                                                                                                                                                                                                 |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| M10 | VPS কিনে সেখানে বসানো ([DEPLOY.md](DEPLOY.md) ধরে); সেখানে একবার restore-এর মহড়া; backup অন্য জায়গায় copy করার ব্যবস্থা; client-এর পরীক্ষা (UAT); client-এর আসল data তোলা; staff training ([USER-GUIDE.md](USER-GUIDE.md) দিয়ে); চালু ও প্রথম সপ্তাহ পাশে থাকা |

### ২. Client-এর উত্তরের অপেক্ষায়

- দাম বদলের approval (কে চাইবে, কে অনুমোদন দেবে)
- Wholesale-এ ডজন বা carton হিসেবে বিক্রি (pack feature লাগবে কি না)
- প্রশ্নগুলোর তালিকা নিচে "Client-এর কাছ থেকে এখনো জানা বাকি" অংশে

### ৩. Developer-এর সিদ্ধান্ত বাকি

- Staging আর production কোন VPS-এ হবে (M10-এর আগে লাগবে)
- `main` branch-এ আনা: M1 থেকে M10-এর প্রথম ভাগ পর্যন্ত সব কাজ 2026-12-13-এ GitHub-এর `m1-auth` branch-এ push হয়েছে। `main`-এ এখনো শুধু M0; merge করা হবে কি না developer ঠিক করবেন
- পরে অনেক দোকানের কাছে বিক্রি (multi-tenant): এখন কিছু করার নেই, শুধু সেই পথ খোলা রাখা হচ্ছে; বিক্রির আগে client-এর সাথে code-এর মালিকানার চুক্তি দেখতে হবে

### ৪. যাচাই বাকি

- Bangla ভাষায় M2 আর M3-এর নতুন পাতাগুলো
- Microsoft Excel বা Google Sheets-এ বানানো আসল file দিয়ে product import
- আসল label printer আর scanner দিয়ে ছাপা ও পড়া (hardware এখনো কেনা হয়নি)
- Store manager-এর চোখে (শুধু নিজের দোকান) stock-এর পাতা
- শত শত item একসাথে শুরুর stock-এ
- GitHub Actions-এ CI সবুজ কি না (M0-এর push-এর পর দেখা হয়নি)
- Root থেকে এক command-এ `pnpm dev`

### ৫. Client-কে যা কিনতে হবে (M6-এর আগে)

Computer, barcode scanner, receipt printer, label printer, cash drawer, UPS, বিকল্প internet। কোন model, সেটা আলাদা করে ঠিক করতে হবে।

### ৬. Phase 1-এর পরে

- **Phase 2:** পুরো হিসাব (সহজ Bangla screen, পেছনে double-entry: খরচ, আয়, cash/bank/wallet, মালিকের টাকা, পাওনা-দেনা, লাভ-ক্ষতি, মাস lock); পুরো production (কাঁচামাল, BOM, costing); staff, হাজিরা, বেতন, commission; SMS; analytics
- **Phase 3:** Mobile app (React Native), একই API-তে
- **Client চাইলে:** online store, courier, online payment, Facebook/WhatsApp inbox ও AI, marketing ([NEXASTORE-COMPARISON.md](NEXASTORE-COMPARISON.md) দেখুন)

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

## M1-এর কাজ

**ভাগ ১: login, session, permission, audit (শেষ)**

- [x] Table: `locations`, `users`, `roles`, `role_permissions`, `user_roles`, `auth_sessions`, `audit_logs`
- [x] Seed: ৬টা location, ৭টা system role, owner, আর local-এ প্রতি role-এর একজন demo user
- [x] Sign in, sign out, নিজের তথ্য, password বদল, ভাষার পছন্দ
- [x] Password Argon2id দিয়ে hash; ৫ বার ভুলে ১৫ মিনিট account বন্ধ; rate limit
- [x] Session database-এ, cookie-তে শুধু token; অন্য site থেকে আসা request বাতিল (CSRF)
- [x] Permission guard: প্রতিটা route-কে নিজের নিয়ম ঘোষণা করতে হয়, না করলে বন্ধ
- [x] Audit log: append-only, database trigger দিয়ে edit ও delete বন্ধ
- [x] Web: login পাতা, password বদলের পাতা, user menu, permission অনুযায়ী menu, "অনুমতি নেই" পাতা
- [x] Test: API-র ৪৫টা e2e test আসল PostgreSQL-এ (package-এর session-store contract test সহ)

যা যাচাই হয়নি: password বদলের পাতা browser-এ চালিয়ে দেখা হয়নি (API test-এ প্রমাণিত); rate limit-এর আলাদা test নেই (test চলার সময় বন্ধ থাকে, তবে চালু অবস্থায় 429 দিতে দেখা গেছে)।

**ভাগ ২: 2FA আর session (শেষ, device বাদে)**

- [x] Authenticator app দিয়ে দুই ধাপে sign in (TOTP), QR code সহ setup
- [x] ১০টা recovery code, একবারই দেখানো হয়, প্রতিটা একবার কাজ করে; নতুন করে বানানো যায়
- [x] Owner, Head Office Manager, Store Manager আর Accountant-এর জন্য বাধ্যতামূলক: চালু না করা পর্যন্ত আর কিছু করা যায় না, আর নিজে বন্ধ করতে পারেন না
- [x] ৫ বার ভুল code দিলে ১৫ মিনিট সব code বাতিল; একই code দুবার চলে না
- [x] 2FA-র গোপন key database-এ encrypt করা (AES-256-GCM)
- [x] নতুন phone-এ সরানো, আর (role বাধ্য না করলে) বন্ধ করা
- [x] "নিরাপত্তা" পাতা: 2FA-র অবস্থা, কোথায় কোথায় sign in আছে, একটা বা বাকি সব জায়গা থেকে sign out
- [x] Test: API-র e2e test এখন ৭৯টা; package-এর 2FA store contract test (race সহ) পাস
- [ ] POS-এর জন্য device নিবন্ধন আর নতুন device-এ login হলে owner-কে জানানো (M6-এ POS-এর সাথে হবে, কারণ তখনই এটা কাজে লাগে আর notification-এর ব্যবস্থাও তখন তৈরি হবে)

যা যাচাই হয়নি: recovery code দিয়ে login, নতুন recovery code বানানো, নতুন phone-এ সরানো আর 2FA বন্ধ করা browser-এ চালিয়ে দেখা হয়নি (API test-এ প্রমাণিত)। Browser-এ দেখা হয়েছে: setup, QR code, recovery code দেখানো, code দিয়ে login, নিরাপত্তার পাতা।

**ভাগ ৩: user, role আর audit log-এর screen (শেষ)**

- [x] User তালিকা (খোঁজা, চালু/বন্ধ filter, পাতা ভাগ), নতুন user, বিস্তারিত পাতা
- [x] নতুন user-এর জন্য software নিজে একবারের password বানায়; প্রথম login-এ user-কে নিজের password ঠিক করতে হয়
- [x] Role দেওয়া ও বদলানো, account বন্ধ ও আবার চালু, password reset, 2FA reset, lock খোলা, সব জায়গা থেকে sign out
- [x] নিয়ম: নিজের দায়িত্বের জায়গার বাইরের user দেখা বা বদলানো যায় না; নিজের চেয়ে বেশি ক্ষমতার role দেওয়া যায় না; owner-কে শুধু owner বদলাতে পারেন; নিজের role, বন্ধ করা বা reset নিজে করা যায় না
- [x] Role: software-এর সাথে আসা ৭টা role শুধু দেখা যায়; নিজের role বানানো, বদলানো, মোছা যায়
- [x] User, role বা অন্যের session নিয়ন্ত্রণের permission থাকলে সেই role-এ 2FA নিজে থেকেই বাধ্যতামূলক
- [x] যেকোনো পরিবর্তনের জন্য দুই ধাপে sign in করা session লাগে
- [x] Audit log দেখার screen: ঘটনার ধরন আর তারিখ দিয়ে filter, আগের ও পরের মান সহ বিস্তারিত
- [x] Test: API-র e2e test এখন ১২৩টা

যা যাচাই হয়নি: browser-এ দেখা হয়েছে user তালিকা, নতুন user, বিস্তারিত পাতা, account বন্ধ করা, role তালিকা ও নতুন role-এর form, audit log। Role সংরক্ষণ ও মোছা, role বদলানো, password reset, 2FA reset আর audit log-এর filter browser-এ চালিয়ে দেখা হয়নি (API test-এ প্রমাণিত)।

## M2-এর কাজ

**ভাগ ১: category, brand, product, variant, দাম, খোঁজা (শেষ)**

- [x] Table: `categories` (এক স্তরের sub-category), `brands`, `attribute_values` (color, size, material), `products`, `product_variants`, `price_history`, `counters`
- [x] Product-এর code (`P00001`) আর variant-এর SKU (`P00001-01`) software নিজে বসায়; একসাথে অনেকে তৈরি করলেও নম্বর মেলে না
- [x] দাম: খুচরা আর wholesale, টাকা সবসময় দশমিক string, শূন্য বা wholesale > খুচরা হলে database নিজেই আটকায়
- [x] দাম বদল: আলাদা permission (`price.update`) + দুই ধাপে sign in করা session; প্রতিটা বদল `price_history`-তে (append-only, trigger দিয়ে edit ও delete বন্ধ) আর audit log-এ
- [x] খোঁজা: নাম (Bangla সহ), code, SKU, barcode; trigram index; POS-এর জন্য `variants/search` (barcode বা পুরো SKU দিলে ঠিক সেটাই)
- [x] নতুন permission: `catalog.view` (সবাই), `catalog.manage`, `price.update` (Owner আর Head Office Manager)। Product তালিকা পুরো ব্যবসার, তাই বদলাতে সব জায়গার role লাগে (`@RequireGlobalPermissions`)
- [x] Web: "Category ও brand" পাতা, product তালিকা (খোঁজা, filter, পাতা ভাগ), নতুন product-এর form, product-এর পাতা (বিবরণ, variant, দাম বদল, দামের ইতিহাস)
- [x] Test: catalogue-এর ৩৭টা e2e test

**ছবি ও video, file picker (শেষ)**

- [x] Table: `media_files`, `product_media`। একটা product-এ সর্বোচ্চ ২০টা ছবি/video, ক্রম সহ; প্রথমটা cover। একই file কয়েকটা product-এ ব্যবহার করা যায়
- [x] Upload-এর নিরাপত্তা: file-এর ধরন ঠিক হয় তার নিজের প্রথম byte থেকে (নাম বা browser-এর দাবি থেকে নয়); শুধু JPG, PNG, WebP, GIF, MP4, MOV, WebM; SVG/HTML/PDF/program বাতিল; ছবি সত্যিই decode হতে হয়; disk-এ নাম random, user-এর দেওয়া নাম কখনো path হয় না
- [x] সীমা: ছবি ২০ MB, video ২৫০ MB; video সরাসরি disk-এ যায়, memory-তে নয়
- [x] ছবির ছোট preview (৪৮০px WebP) নিজে থেকে তৈরি হয়; তালিকায় সেটাই দেখায়
- [x] File দেখতে sign in লাগে (`catalog.view`); response private cache, `nosniff`, sandbox CSP; video-র জন্য range request
- [x] File মোছা: শুধু যেটা কোনো product-এ নেই (screen ভাগ ২-এ Files পাতায় যোগ হয়েছে)
- [x] Web: Shopify-র ধাঁচের file picker (খোঁজা, ধরন অনুযায়ী filter, button বা টেনে এনে upload, progress, একাধিক বাছাই), product-এর পাতায় gallery (টেনে বা তীর দিয়ে ক্রম বদল, সরানো, বড় করে দেখা), নতুন product-এর form-এ একই gallery, তালিকায় cover ছবি
- [x] Test: media-র ২৩টা e2e test + file-signature-এর unit test। তখন পর্যন্ত মোট ২৭৩টা test পাস

যা যাচাই হয়নি: বড় (১০০ MB+) video-র upload browser-এ চালানো হয়নি; নতুন product-এর form-এ gallery browser-এ চালানো হয়নি (একই component product-এর পাতায় চালানো হয়েছে); iPhone-এর HEIC ছবি নেওয়া হয় না (JPG-তে বদলে দিতে হবে); English ভাষায় আর dark theme-এ নতুন screen-গুলো দেখা হয়নি।

**Shopify-র ধাঁচের product পাতা (শেষ)**

- [x] নতুন product আর edit, দুটোই একই পাতা: বাঁয়ে নাম, বর্ণনা, ছবি, দাম, variant; ডানে অবস্থা, category, brand
- [x] কিছু বদলালে উপরের কালো bar-এ "পরিবর্তন সংরক্ষণ হয়নি" + বাদ দিন / সংরক্ষণ করুন; save না করা পর্যন্ত কিছুই যায় না
- [x] Variant option থেকে তৈরি হয়: Color, Size, Material বেছে মান দিলে সব combination নিজে থেকে row হয়; নতুন মান লিখলে তালিকায় তৈরি হয়ে যায়
- [x] দুই বা তার বেশি option থাকলে প্রথমটা দিয়ে দল; দলের দাম বসালে তার সব variant-এ বসে; নতুন variant আগের common দাম নিয়ে আসে
- [x] যে combination বানাবেন না, সেটা "বাদ দিন"; আগে বাদ দেওয়াটা পরে "যোগ করুন"। আছে এমন variant মোছা যায় না, বন্ধ করা যায়
- [x] API: `PUT products/:id/page` (বিবরণ, ছবি, variant সব একসাথে, নয়তো কিছুই না) আর `PUT products/:id/prices` (কয়েকটা variant-এর দাম একসাথে; আলাদা permission, দুই ধাপে sign in, দামের ইতিহাসে লেখা)
- [x] Test: মোট ২৯১টা পাস (API e2e ১৯৩, editor-এর হিসাবের ৮টা unit test সহ)

যা যাচাই হয়নি: cashier-এর চোখে নতুন পাতা (শুধু দেখা); একটাই variant-ওয়ালা product-এর edit; edit পাতায় ছবি বদলে save; দামের permission ছাড়া user; English আর dark theme; phone-এর মাপ। Shopify থেকে ভিন্ন: option তিনটাই (Color, Size, Material), বর্ণনায় rich text নেই, variant-এর আলাদা ছবি নেই।

**English default, Shopify-র ধাঁচের category পাতা (শেষ)**

- [x] Default ভাষা এখন English: নতুন visitor, নতুন user আর আগের সব account। User চাইলে নিজে Bangla বেছে নিতে পারে
- [x] Category-র তালিকা (ছবি, নাম, product-এর সংখ্যা, অবস্থা; sub-category ভেতরে সরানো; খোঁজা)
- [x] Category-র পাতা Shopify-র collection পাতার মতো: বাঁয়ে নাম, বর্ণনা, product-এর তালিকা; ডানে অবস্থা, ছবি, কোন category-র নিচে; উপরে save bar
- [x] "Add products": খুঁজে টিক দিয়ে product এই category-তে আনা যায়; প্রতিটার পাশে লেখা থাকে এখন কোথায় আছে
- [x] Category-তে বর্ণনা আর ছবি (media library থেকে, শুধু ছবি); category-তে ব্যবহার হওয়া ছবি মোছা যায় না
- [x] Brand, color, size, material আলাদা "Brands and options" পাতায়
- [x] Test: মোট ২৯৩টা পাস (API e2e ১৯৫)

যা যাচাই হয়নি: নতুন category তৈরি করে save (পাতা খোলে, save চালানো হয়নি; একই save পুরনো category-তে চালানো হয়েছে); cashier-এর চোখে category পাতা; ভাষা Bangla-য় বদলে নতুন পাতাগুলো; dark theme। Shopify থেকে ভিন্ন: একটা product একটাই category-তে থাকে, তাই category থেকে "সরিয়ে দেওয়া" নেই, অন্য category-তে নিতে হয়; automated (শর্ত দিয়ে) collection নেই।

**ভাগ ২: barcode label আর File পাতা (শেষ)**

- [x] Barcode: item-এ আগে থেকে ছাপা barcode থাকলে সেটা, না থাকলে আমাদের SKU (`P00001-01`), Code 128 হিসেবে। আলাদা নম্বর বানাতে হয় না, scan করলে দুটোতেই item পাওয়া যায়
- [x] ছাপা barcode আমাদের SKU-র মতো (`P00042-01`) হতে পারে না, যাতে একটা scan-এ দুটো item না আসে (API আর পাতা দুটোতেই আটকায়)
- [x] "Barcode labels" পাতা: scan করে বা নাম/SKU দিয়ে খুঁজে item যোগ, প্রতিটার কয়টা label, preview, তারপর browser-এর print। Product-এর পাতা থেকে "Print" দিলে সব চালু variant একটা করে নিয়ে খোলে
- [x] Label-এর মাপ: roll 50×25 mm, roll 38×25 mm, A4 sheet 3×8 (70×37 mm); নাম, দাম, code দেখাবে কি না। এই পছন্দ ওই browser-এ মনে থাকে (printer-টা ওখানেই)
- [x] "Files" পাতা (Shopify-র Content › Files-এর মতো): সব ছবি/video, মাপ, তারিখ, কোথায় ব্যবহার; upload button আর টেনে আনা; অব্যবহৃত file বাছাই করে একসাথে মোছা
- [x] Test: মোট ২৯৪টা পাস (API e2e ১৯৬)। Browser-এর নিজস্ব barcode reader দিয়ে ৫টা label-এর barcode পড়িয়ে দেখা হয়েছে, সবগুলো ঠিক পড়েছে

যা যাচাই হয়নি: আসল label printer আর scanner দিয়ে ছাপা ও পড়া (hardware এখনো কেনা হয়নি); A4 sheet-এর ছাপা; Bangla ভাষায় নতুন পাতা দুটো। ৩৮ mm label-এ লম্বা code ঘন হয়, scan না হলে ৫০ mm নিতে হবে (পাতায় লেখা আছে)।
**ভাগ ৩ (বাকি):** Excel import, wholesale-এর ধাপ, দাম বদলের approval, ৫,০০০ variant দিয়ে গতির পরীক্ষা

**ভাগ ৩: Excel থেকে import আর গতির পরীক্ষা (শেষ)**

- [x] Products পাতায় "Import" button: Shopify-র মতো dialog, যেখানে উদাহরণ file download, file বাছাই বা টেনে আনা, তারপর preview, তারপর import
- [x] উদাহরণ file (.xlsx): "Products" sheet-এ ৩টা নমুনা product (৬টা variant), আর "How to fill" sheet-এ প্রতিটা column কীভাবে পূরণ করতে হয় (English ও বাংলা)। এই file যেমন আছে তেমনই import হয় (test-এ প্রমাণিত)
- [x] File-এর নিয়ম: প্রতিটা variant একটা row; একই নামের row মানে একই product। Column-এর ক্রম বা বড়/ছোট হাতের অক্ষর যা-ই হোক, নাম দেখে পড়া হয়। "1,500", "৳ ১৫০০" সবই দাম হিসেবে চলে
- [x] Preview: কয়টা product আর variant হবে, তালিকায় কী কী নতুন যোগ হবে (category, brand, color...), প্রথম কয়েকটা product; ভুল থাকলে row, column আর কী সমস্যা তার তালিকা
- [x] একটাও ভুল থাকলে কিছুই import হয় না; import হলে সব একসাথে, নয়তো কিছুই না। শুধু নতুন product তোলে, আগে থেকে থাকা নামের product-এ ভুল দেখায়
- [x] নিরাপত্তা: শুধু .xlsx, সর্বোচ্চ 2 MB আর 10,000 row; খোলার আগে zip-এর ভেতরের মাপ দেখা হয় (ছোট file খুলে বিশাল হওয়া আটকাতে); অনুমতি সব জায়গার catalogue ব্যবস্থাপনা
- [x] গতি: ১,০০০ product আর ৫,০০০ variant import হয়েছে প্রায় ১.১ সেকেন্ডে; তারপর নাম, SKU, barcode দিয়ে খোঁজায় ৭–২০ মিলিসেকেন্ড (লক্ষ্য ছিল এক সেকেন্ডের কম)। এটা test হিসেবে থেকে গেছে
- [x] Test: মোট ৩০৭টা পাস (API e2e ২০৪, parser-এর unit test ৫টা)

যা যাচাই হয়নি: আসল Excel (Microsoft Excel বা Google Sheets) দিয়ে বানানো file (test-এর file একটা library দিয়ে বানানো); Bangla ভাষায় import dialog। এখনো নেই: Excel দিয়ে আগের product বদলানো (update), Excel-এ product export।

**ভাগ ৪ (NexaStore তুলনা থেকে, শেষ):**

- [x] Settings পাতা (owner-এর জন্য, `settings.manage`, 2FA লাগে): দোকানের নাম, phone, ঠিকানা। `settings` table-এ থাকে, code-এ নয়; সবাই পড়তে পারে (label, পরে receipt)। বদল audit log-এ যায়
- [x] Label: নতুন মাপ 50×30, 40×20, 62×29 (Brother); ছোট label-এ ছোট লেখা; label-এর উপরে ব্যবসার নাম (Settings-এ নাম থাকলে)
- [x] Label: "Stock অনুযায়ী কপি": একটা জায়গা বেছে এক click-এ প্রতিটা item-এর কপি = সেখানকার stock (সর্বোচ্চ ৫০০)। নতুন API `GET /inventory/quantities` (এক অনুরোধে সর্বোচ্চ ২০০ variant, web ভাগ করে পাঠায়)
- [x] Product তালিকায় "Cost নেই" filter (চালু variant-এর গড় cost নেই); শুধু `cost.view` থাকলে, না থাকলে API 403 দেয়
- [x] Product পাতায় প্রতিটা variant-এ "প্রতি পিসে লাভ ৳… · margin %", দাম লেখার সাথে সাথে বদলায়; লোকসান হলে লাল; cost না থাকলে "Cost এখনো নেই"। হিসাব `unitProfit()` দিয়ে, পয়সা পর্যন্ত নির্ভুল (bigint), unit test আছে
- [x] Test: ১৩টা নতুন e2e + ৫টা unit test। মোট ৩৫৬টা test পাস; lint, typecheck, build পাস
- [x] Browser-এ যাচাই: Settings-এ নাম save; label-এ Warehouse-এর stock থেকে কপি ৬ আর ৪; 40×20 label-এর ৬টা barcode browser-এর barcode reader দিয়ে পড়া গেছে; product পাতায় লাভ ৳৩৩০ (৩৪.৭%), দাম ৬০০ লিখলে লাল "Loss ৳20.00" (Discard করে বাতিল); "Cost নেই" filter

যা যাচাই হয়নি: আসল printer-এ নতুন মাপগুলো ছাপা; Bangla ভাষায় নতুন অংশ; ৫০০-র বেশি stock-এ কপির সীমা (code আছে, browser-এ চালানো হয়নি)। পরীক্ষার পরে owner-এর 2FA আর নমুনা ব্যবসার নাম মুছে দেওয়া হয়েছে।

**M2-তে বাকি, client-এর উত্তরের অপেক্ষায়:** wholesale-এর দাম ধাপে ধাপে (কত পিস নিলে কত দাম), আর দাম বদলের approval (কে চাইবে, কে অনুমোদন দেবে)। দুটোই client-এর কাছে করা প্রশ্নের উত্তরের ওপর নির্ভর করে।

## M3-এর কাজ

**ভাগ ১: stock-এর খাতা, শুরুর stock, adjustment, stock-এর screen (শেষ)**

- [x] Table: `stock_levels` (জায়গা + variant প্রতি এখনকার পরিমাণ, কম-stock-এর সীমা), `stock_movements` (খাতা, append-only), `stock_adjustments` আর তার item; variant-এ company-জুড়ে গড় cost (`avg_cost`, ৪ দশমিক ঘর)
- [x] `InventoryService.post()`: stock বদলানোর একমাত্র পথ। খাতা আর level একই transaction-এ; row lock নির্দিষ্ট ক্রমে; stock শূন্যের নিচে গেলে পুরো posting বাতিল, কোন SKU কোথায় কম পড়ল তা জানিয়ে; database-এর CHECK দ্বিতীয় পাহারা
- [x] গড় cost: শুরুর stock, কেনা আর কারখানা থেকে আসা মাল cost নিয়ে এলে নতুন গড় হয়; বিক্রি, adjustment বা transfer-এ বদলায় না; প্রতিটা নড়াচড়ায় তখনকার cost লেখা থাকে
- [x] Concurrency test: ১০টা stock-এর ওপর একসাথে ২৫টা অনুরোধে ঠিক ১০টা সফল, stock কখনো ঋণাত্মক হয়নি; একসাথে ২০টা আগমনে কোনোটা হারায়নি; উল্টো ক্রমে একই item ধরলেও deadlock হয়নি
- [x] Test-এ একটা সত্যিকারের deadlock ধরা পড়েছিল (একই bag দুই জায়গায় একসাথে ঢুকলে): variant-এর lock `FOR NO KEY UPDATE` করে ঠিক করা হয়েছে, ব্যাখ্যা code-এ লেখা
- [x] Reconciliation: খাতা যোগ করে প্রতিটা level-এর সাথে মেলানো; "System status" পাতায় ফল দেখায়; খাতা এড়িয়ে level বদলালে ধরা পড়ে (test-এ প্রমাণিত)
- [x] শুরুর stock: জায়গা বেছে scan বা খুঁজে item, পরিমাণ আর এক পিসের cost (ঐচ্ছিক); নিশ্চিত করলেই stock যোগ হয়। আলাদা permission (`stock.opening`) আর দুই ধাপে sign in লাগে
- [x] Adjustment: কারণ (নষ্ট, হারানো/চুরি, পাওয়া গেছে, গোনার পর ঠিক করা, অন্য) আর নোট সহ অনুরোধ; অনুরোধে stock বদলায় না; নিজে ছাড়া অন্য কেউ (`stock.approve`, ওই জায়গায়, দুই ধাপে sign in) approve করলে তবে বদলায়; reject-এ কারণ লাগে; একবার সিদ্ধান্ত হলে আর বদলায় না
- [x] নতুন permission: `stock.view` (সবাই; সব জায়গার পরিমাণ দেখা যায়, কিন্তু ইতিহাস আর adjustment শুধু নিজের জায়গার), `stock.adjust`, `stock.approve`, `stock.opening`। Cost শুধু `cost.view`-ওয়ালারা দেখেন, API-র উত্তর থেকেই বাদ যায়
- [x] Screen: "Inventory" (সব জায়গা পাশাপাশি, বা এক জায়গা আলাদা: পরিমাণ, কম-stock-এর সীমা সেখানেই বসানো যায়, অবস্থা), "কম stock" আর "stock নেই" filter, "Adjustments" (তালিকা, অনুরোধ, approve/reject), "Stock history" (খাতা), শুরুর stock-এর form, product পাতায় "Stock" card
- [x] Test: মোট ৩৩৫টা পাস (API e2e ২৩২: খাতার ১৪টা, stock-এর HTTP ১৪টা সহ)

যা যাচাই হয়নি: Bangla ভাষায় নতুন পাতাগুলো; store manager-এর চোখে (নিজের দোকান) browser-এ; শুরুর stock-এর অনেক item (শত শত) একসাথে browser-এ।

**ভাগ ২ক: stock গোনা আর stock-এর মূল্য (শেষ)**

- [x] Stock গোনা (`stock_counts`, `stock_count_items`): এক জায়গায় একসাথে একটাই খোলা গোনা (database-এর partial unique index দিয়ে)। নম্বর `CNT-00001`
- [x] Scan করলে ১ যোগ হয় (database-এ এক statement-এ), তাই কয়েকজন আলাদা device থেকে একসাথে গুনতে পারেন; হাতে সংখ্যা ঠিক করা, item সরানো
- [x] খোলা অবস্থায় "system-এ এখন কত" আর "এখনো গোনা হয়নি কয়টা item, কত পিস" দেখায়
- [x] জমা: system-এর সংখ্যা তখনই ধরে রাখা হয়, পার্থক্যগুলো নিয়ে একটা adjustment-এর অনুরোধ (কারণ "Count correction") তৈরি হয়। গোনা নিজে stock বদলায় না; আরেকজন approve করলে তবে বদলায় (চার চোখের নিয়ম আগের মতো)। কোনো পার্থক্য না থাকলে অনুরোধ হয় না
- [x] "পুরো জায়গা গোনা হয়েছে" টিক দিলে যা কেউ scan করেননি সেগুলো ০ ধরা হয় (সতর্কবার্তাসহ)
- [x] গোনা বাতিল করা যায়; adjustment পাতায় কোন গোনা থেকে এসেছে তার link
- [x] Stock-এর মূল্য পাতা (`cost.view` লাগে): কেনা দামে, খুচরা দামে, সব বিক্রি হলে লাভ, পিস; জায়গা আর category অনুযায়ী (sub-category মূল category-তে যোগ হয়)। Cost নেই এমন পিস cost আর লাভে ধরা হয় না, সেটা পাতায় লেখা থাকে। সব যোগফল PostgreSQL-এর NUMERIC-এ
- [x] Test: গোনার ১১টা আর মূল্যের ৪টা নতুন e2e (একসাথে ২০টা scan-এ ২০ গোনা, approve-এর পর stock মেলে, নিজের গোনা নিজে approve করা যায় না, অন্য দোকানের manager দেখতে পান না)। মোট ৩৭১টা test পাস; lint, typecheck, build পাস
- [x] Browser-এ যাচাই: warehouse keeper হিসেবে গোনা শুরু, barcode লিখে Enter চেপে scan (৩ + ১), হাতে ৬ বসানো, জমা দিয়ে ADJ-00003 (Blue −৩) তৈরি; head office manager হিসেবে মূল্যের পাতা, সংখ্যা হাতে মিলিয়ে দেখা (যেমন Store 1-এ cost-এ ৳১১,২২৬); warehouse keeper-এর কাছে মূল্যের পাতা বন্ধ

যা যাচাই হয়নি: আসল scanner দিয়ে গোনা; দুই device থেকে একসাথে browser-এ গোনা (API test-এ প্রমাণিত); Bangla ভাষায় নতুন পাতা। Local database-এ CNT-00001 আর তার ADJ-00003 (approve-এর অপেক্ষায়) নমুনা হিসেবে রয়ে গেছে।

**ভাগ ২খ: background job, রাতের মেলানো, Excel-এর কাজ (শেষ)**

- [x] Background job: pg-boss (PostgreSQL-এর ভেতরেই queue, আলাদা `pgboss` schema), তাই Redis বা অন্য কোনো service লাগে না। একাধিক API চালু থাকলেও একটা job একবারই চলে
- [x] প্রতি রাত ২:৩০-এ (Asia/Dhaka) সব stock খাতার সাথে মেলানো হয়; ফল `reconciliation_runs`-এ জমা থাকে, গরমিল পেলে audit log-এ লেখা হয়। Server বন্ধ থাকায় কোনো রাত বাদ পড়লে চালু হওয়ার পর একবার চলে। System পাতায় "রাতের stock মেলানো" card
- [x] Import ও export পাতা (Shopify-র মতো, নতুন menu "Import & export"): catalogue, দামের তালিকা, stock গোনার sheet download; নতুন product, দাম ও barcode update, শুরুর stock, গোনা sheet; সব ঢোকা-বের হওয়ার ইতিহাস (`data_transfers`, append-only)
- [x] Catalogue export-এ import-এর একই column আর SKU, তাই বদলে আবার তোলা যায়। দাম আর barcode update: SKU দেখে মেলানো, ফাঁকা ঘর মানে বদল নেই, preview-তে "এখন → নতুন" দেখায়, একটা ভুলেও কিছু বদলায় না। দাম বদলের জন্য `price.update` লাগে, আর প্রতিটা বদল দামের ইতিহাসে কারণসহ ("Excel update: file-এর নাম") লেখা হয়
- [x] শুরুর stock-এর sheet: একটা জায়গার সব চালু item আগে থেকে লেখা থাকে, শুধু Quantity আর Unit cost বসাতে হয়; preview-র পর এক click-এ শুরুর stock হিসেবে ওঠে (form-এর ৫০০ লাইনের সীমা ছাড়াই)
- [x] গোনার sheet: সব item, system-এ কত, আর ফাঁকা "Counted" column; ভরা sheet খোলা গোনার পাতা থেকে তোলা যায় (SKU বা barcode দিয়ে item খোঁজা)
- [x] Products পাতায় "দাম update" button
- [x] Test: background job-এর ৪টা (আসল queue চালিয়ে) আর sheet-এর ১১টা নতুন e2e। মোট ৩৮৬টা test পাস; lint, typecheck, build পাস
- [x] Browser-এ যাচাই: Import & export পাতা; তিনটা download ঠিক file দেয়; "দাম update" dialog-এ একটা দাম ৯৫০ → ৯৯০ preview আর apply, ইতিহাসে চারটা ঘটনা; শুরুর stock dialog আর তার sheet download; System পাতার রাতের card ("এখনো চলেনি")

যা যাচাই হয়নি: browser-এ ভরা শুরুর stock sheet বা গোনা sheet তোলা (API test-এ প্রমাণিত); আসল রাত ২:৩০-এর চলা (test-এ job হাতে চালিয়ে দেখা হয়েছে); Microsoft Excel-এ export file খুলে দেখা; Bangla ভাষায় নতুন পাতা। পরীক্ষার পর Kids Cartoon Backpack Blue-এর দাম আবার ৯৫০ করা হয়েছে (দামের ইতিহাসে দুটো বদল রয়ে গেছে)।

## M4-এর কাজ

**ভাগ ১: supplier, purchase order, মাল গ্রহণ, payment (শেষ)**

- [x] Supplier: code `SUP-0001`, নাম, phone, ঠিকানা, payment-এর সময় (দিন), চালু/বন্ধ; তৈরির সময় খাতার আগের বাকি
- [x] Supplier-এর খাতা (`supplier_ledger_entries`, append-only): আগের বাকি, bill, payment, bill বাতিল, payment বাতিল। দেনা = সব entry-র যোগফল। মেয়াদ পেরোনো = যত bill-এর শোধের দিন পার হয়েছে, তা থেকে সব payment বাদ (পুরনো bill আগে শোধ ধরা হয়)
- [x] Supplier পাতা: দেনা, মেয়াদ পেরোনো, খাতা (প্রতিটা লাইনের পর কত দেনা), payment-এর তালিকা ও বাতিল; তালিকায় "শুধু মেয়াদ পেরোনো" filter
- [x] Purchase order `PO-00001`: draft → order দেওয়া → আংশিক এসেছে → সব এসেছে; বাকি আর না এলে "বন্ধ"; কিছু না এলে "বাতিল"। Draft বদলানো যায়
- [x] মাল গ্রহণ `GRN-00001`: order থেকে (পরিমাণ শুধু, দাম order-এর) বা সরাসরি (দাম লিখে)। Order-এ যা বাকি তার বেশি নেওয়া যায় না (database-এর CHECK-ও আছে)। Supplier-এর bill নম্বর, bill-এর তারিখ, শোধের তারিখ (bill + payment-এর দিন)
- [x] ছাড় আর পরিবহন খরচ মালের দামের অনুপাতে ভাগ হয়ে প্রতিটা item-এর আসল cost হয় (৪ দশমিক ঘর), সেটাই গড় cost-এ যায়। Unit test আছে
- [x] গ্রহণের সময়ই কিছু payment (`SPY-00001`) দেওয়া যায়; bill-এর চেয়ে বেশি নয়
- [x] বাতিল (কারণসহ, 2FA লাগে): payment বাতিল করলে টাকা আবার দেনায় ফেরে। মাল গ্রহণ বাতিল করলে মাল stock থেকে বের হয় (না থাকলে বাতিল হয় না), bill বাতিল হয়, order-এর হিসাব ফেরে; এর ওপর payment থাকলে আগে সেটা বাতিল করতে হয়
- [x] কে কী দেখে: warehouse keeper আর store manager নিজের জায়গার order/মাল দেখেন ও order থেকে মাল নেন, কিন্তু দাম, ছাড়, পরিবহন, দেনা দেখেন না (API থেকেই সরানো)। Supplier যোগ ও order দেওয়া head office-এর; payment accountant ও head office-এর
- [x] নতুন permission: `purchase.view`, `purchase.order`, `purchase.receive`, `purchase.void`, `supplier.pay` (শেষ দুটোয় 2FA বাধ্যতামূলক)
- [x] Bill থেকে সরাসরি label: যত পিস এসেছে তত কপি
- [x] Test: purchasing-এর ১৩টা e2e আর cost ভাগের ৬টা unit test। মোট ৪০৬টা test পাস; lint, typecheck, build পাস
- [x] Browser-এ যাচাই: supplier যোগ (আগের বাকি ৳৫,০০০, ১৫ দিন), order (১০ × ৳৬৪০), ৬টা গ্রহণ ৳১২০ পরিবহনসহ → প্রতিটার cost ৳৬৬০, শোধের তারিখ ১৫ দিন পরে, দেনা ৳৮,৯৬০, order "আংশিক", গড় cost ৳৬৩৬; bill থেকে ৬টা label; bKash-এ ৳৫,০০০ payment → দেনা ৳৩,৯৬০, মেয়াদ পেরোনো ৳০

যা যাচাই হয়নি: browser-এ warehouse keeper হিসেবে মাল নেওয়া (API test-এ প্রমাণিত); browser-এ বাতিল; Bangla ভাষায় নতুন পাতা। Local database-এ নমুনা হিসেবে Padma Bag House, PO-00001 (আংশিক), GRN-00001 আর SPY-00001 রয়ে গেছে।

**ভাগ ২: supplier-কে ফেরত, কারখানার মাল, To Restock (শেষ)**

- [x] Supplier-কে ফেরত `PRT-00001`: bill থেকে (সেই bill-এ যা এসেছিল তার বেশি নয়, আগের ফেরত বাদ দিয়ে) বা bill ছাড়া। কেউ দাম লেখেন না: bill থেকে হলে সেই bill-এর আসল cost-এ, bill ছাড়া হলে আজকের গড় cost-এ বাদ যায় (cost না থাকলে bill ছাড়া ফেরত হয় না)। Stock কমে, supplier-এর খাতায় ফেরত। Warehouse-এর লোক টাকা না দেখেই ফেরত দিতে পারেন
- [x] ফেরত বাতিল: মাল আবার stock-এ, বাদ দেওয়া টাকা আবার দেনায়। কোনো bill-এর বিপরীতে ফেরত থাকলে আগে সেটা বাতিল না করে bill বাতিল হয় না
- [x] কারখানা থেকে তৈরি bag `PRD-00001`: যেকোনো stock-এর জায়গায়, তৈরির খরচসহ (খরচ শুধু যাঁরা cost দেখেন তাঁরা দেন; দিলে গড় cost বদলায়, না দিলে শুধু stock বাড়ে)। যিনি তুলেছেন তিনি ছাড়া অন্য কেউ (`stock.approve`) বাতিল করেন। নতুন permission `production.receive` (production manager, warehouse keeper, head office)
- [x] Stock-এর ইতিহাসে নতুন ধরন: মাল গ্রহণ বাতিল, ফেরত বাতিল, কারখানার রেকর্ড বাতিল
- [x] To Restock পাতা: জায়গা আর supplier বেছে; কম-stock সীমায় বা নিচে থাকা, বা ৩০ দিনের বিক্রির চেয়ে কম থাকা item। কত কিনতে হবে = কম-stock সীমার দ্বিগুণ বা ৩০ দিনের বিক্রি (যেটা বেশি) − যা আছে − যা order-এ আছে। শেষ কবে, কার কাছ থেকে, কত দামে কেনা (দাম শুধু cost দেখলে)। Supplier ধরে ভাগ করা; প্রতিটা ভাগ থেকে এক click-এ purchase order (আগে থেকে ভরা), "Copy for WhatsApp" (browser না দিলে হাতে copy করার বাক্স), Excel download
- [x] মাল গ্রহণের পাতায় "Supplier-কে ফেরত" button, আর প্রতিটা লাইনে কতটা ফেরত গেছে
- [x] Test: ৮টা নতুন e2e। মোট ৪১৪টা test পাস; lint, typecheck, build পাস
- [x] Browser-এ যাচাই: GRN-00001 থেকে ২টা ফেরত → ৳১,৩২০ বাদ (৬৬০ করে), দেনা ৳২,৬৪০; কারখানা থেকে ৩টা Blue ৳৭০০ করে → গড় cost ৳৭০০; To Restock-এ Red: আছে ১০, সীমা ১৫, order-এ ৪ → কিনতে ১৬; "Create order" দিয়ে ১৬ × ৳৬৬০ ভরা order form (save করা হয়নি); WhatsApp-এর লেখা

যা যাচাই হয়নি: আসল WhatsApp-এ পাঠানো; production manager হিসেবে browser-এ; Bangla ভাষায় নতুন পাতা। ৩০ দিনের বিক্রি M6 (POS) না আসা পর্যন্ত সবসময় ০। Local database-এ নমুনা হিসেবে PRT-00001, PRD-00001 আর Red ব্যাগের Warehouse-এ কম-stock সীমা ১৫ রয়ে গেছে।

## M5-এর কাজ

**Transfer: নিয়মিত আর তাৎক্ষণিক (শেষ)**

- [x] একই table-এ দুই ধরনের transfer `TRF-00001`:
  - **নিয়মিত** (যেমন warehouse থেকে দোকানে): চাওয়া → approve → পাঠানো → বুঝে নেওয়া
  - **তাৎক্ষণিক** (customer অপেক্ষায়, যেকোনো stock-এর জায়গা থেকে দোকানে): চাওয়া → পাঠানো → বুঝে নেওয়া, approve-এর ধাপ নেই
- [x] পাঠানোর সাথে সাথে উৎসের stock থেকে কমে; বুঝে নেওয়া পর্যন্ত মাল কোনো জায়গার stock-এ নেই ("পথে আছে")। Stock-এর মূল্যের পাতায় "পথে আছে" আলাদা লাইনে, পাঠানোর সময়ের গড় cost-এ
- [x] যা চাওয়া হয়েছে তার কম পাঠানো যায়, বেশি না; যা পাঠানো হয়েছে তার কম বুঝে নেওয়া যায়, বেশি না। কম এলে transfer "কম এসেছে" অবস্থায় থাকে, গন্তব্যের manager (`stock.approve`, যিনি বুঝে নিয়েছেন তিনি ছাড়া) ঠিক করেন বাকিটার কী হলো: হারিয়েছে (বাদ), পাঠানোই হয়নি (উৎসে ফেরত), পরে পাওয়া গেছে (গন্তব্যে যোগ)
- [x] পাঠানোর আগে বাতিল করা যায় (যিনি চেয়েছেন, চাওয়া দোকান, বা যে দোকানের কাছে চাওয়া হয়েছে সে "না" বলতে পারে), কারণ লিখে। পাঠানোর পরে বাতিল হয় না
- [x] যিনি পাঠিয়েছেন তিনি নিজে বুঝে নিতে পারেন না। দুজন একসাথে পাঠাতে চাপলে একবারই পাঠানো হয়
- [x] নতুন permission: `transfer.view`, `transfer.request`, `transfer.approve`, `transfer.send`, `transfer.receive`। Cashier, store manager, warehouse keeper, production manager নিজের জায়গায় চাইতে, পাঠাতে, বুঝে নিতে পারেন; approve head office-এর। Accountant শুধু দেখেন
- [x] **সাথে সাথে notification:** উপরের কালো bar-এ ঘণ্টা-চিহ্ন, তাতে "আমার কাজ বাকি"-র সংখ্যা। কেউ মাল চাইলে বা পাঠালে যাঁর পরের কাজ, তাঁর screen-এ কোণে বার্তা আসে; অন্য দোকান তাৎক্ষণিক মাল চাইলে ছোট দুটো শব্দও হয়, আর বার্তাটা নিজে থেকে চলে যায় না। Transfer-এর পাতা খোলা থাকলে নিজে থেকেই হালনাগাদ হয়
- [x] পাতা: Transfer-এর তালিকা (সব / আমার কাজ বাকি / পথে আছে / কম এসেছে), নতুন transfer, **অন্য দোকানে খুঁজুন** (scan করলে কোন জায়গায় কয়টা আছে, এক click-এ চাওয়া), আর transfer-এর পাতা (গুনে পাঠানো, গুনে বুঝে নেওয়া, নিষ্পত্তি, ধাপের ইতিহাস)
- [x] নতুন demo user `cashier.s2` (Store 2-এর cashier), দুই দোকানের transfer দেখানোর জন্য
- [x] Test: ১৮টা নতুন e2e (দুই দোকানের পুরো তাৎক্ষণিক transfer, approve, কম আসা ও তিন রকম নিষ্পত্তি, permission, একসাথে দুজন পাঠানো, notification কার কাছে যায়, audit log)। মোট ৪৩২টা test পাস; lint, typecheck, build পাস
- [x] Browser-এ যাচাই: Store 2-এর cashier "অন্য দোকানে খুঁজুন" থেকে warehouse-এর কাছে ৩টা Red চাইলেন → warehouse পাঠাল → Store 2-এর screen-এ সাথে সাথে বার্তা এল, পাতা নিজে থেকে "গুনে বুঝে নিন"-এ বদলাল → বুঝে নিলেন। তারপর Store 1-এর cashier Store 2-এর কাছে ১টা চাইলেন → Store 2-এর screen-এ সাথে সাথে বার্তা ও ঘণ্টায় ১ → পাঠাল → Store 1 বুঝে নিল। চাওয়া থেকে বুঝে নেওয়া পর্যন্ত ৩৭ সেকেন্ড। Stock মিলেছে: Warehouse ১০→৭, Store 2 ০→৩→২, Store 1 ৩→৪। Bangla-তে transfer-এর পাতা দেখা হয়েছে

যা যাচাই হয়নি: দুটো আলাদা computer-এ (এখানে Store 1-এর কাজ API দিয়ে করা হয়েছে); শব্দটা আসলে শোনা যায় কি না; কম আসার নিষ্পত্তি browser-এ (API test-এ প্রমাণিত); phone-এর মাপ। Local database-এ নমুনা হিসেবে TRF-00001 আর TRF-00002 রয়ে গেছে।

## M6-এর কাজ

**ভাগ ১: counter-এ বিক্রি (শেষ)**

- [x] **Shift:** দোকানে drawer-এর cash গুনে shift খোলা `SH-00001`; একজনের একসাথে একটাই খোলা shift (database-এর নিয়ম); কারণ লিখে cash রাখা ও তোলা (drawer-এ যা থাকার কথা তার বেশি তোলা যায় না); বন্ধের সময় গোনা cash লিখলে সাথে সাথে দেখায় কম না বেশি, পার্থক্য shift-এ থেকে যায়
- [x] **POS পাতা `/pos`:** পুরো পর্দা, app-এর menu ছাড়া। বড় scan-এর ঘর (একই item আবার scan করলে সংখ্যা বাড়ে, নতুন লাইন মুহূর্তের জন্য হালকা রঙে দেখায়); পরিমাণ বাড়ানো-কমানো; প্রতি লাইনে ছাড় ও bill-এ ছাড়, ১০/৫০/১০০-এ গোল করার button; এই দোকানে কয়টা আছে, কম থাকলে লালে; ছয় রকম payment (cash, card, bKash, Nagad, Rocket, bank), ভাগ করে নেওয়া যায়, transaction ID; নেওয়া cash থেকে ফেরতের হিসাব; Keyboard: F2 খোঁজা, F4 bill-এ ছাড়, Ctrl+Enter বিক্রি শেষ, তারপর Enter নতুন বিক্রি
- [x] **দাম আর ছাড় server ঠিক করে:** দাম সবসময় catalogue থেকে; screen-এর মোট না মিললে (কেউ মাঝে দাম বদলালে) বিক্রি আটকায়, screen নতুন দাম এনে জানায়। ছাড় role-এর সীমার ভেতরে: % আর টাকা দুটোই (cashier শুরুতে 5% বা ৳200, store manager 15% বা ৳2000, head office-এ সীমা নেই)। ছাড়ের অনুমতি (`discount.give`) না থাকলে কোনো ছাড় নয়
- [x] **একই বিক্রি দুবার হয় না:** প্রতিটা বিক্রির সাথে একটা key যায়; internet-এর ঝামেলায় একই request দুবার গেলেও (একসাথে গেলেও) বিক্রি একটাই, stock একবারই কমে
- [x] Payment মিলে মোট টাকার সমান না হলে বা নেওয়া cash কম হলে বিক্রি হয় না; stock না থাকলে বিক্রি হয় না
- [x] বিক্রির লাইন, payment আর drawer-এর cash-এর হিসাব পরে বদলানো বা মোছা যায় না (database trigger)
- [x] **Receipt (80 mm):** ব্যবসার নাম, ঠিকানা, phone, নম্বর, সময়, cashier, item, ছাড়, মোট, payment, ফেরত, আর শেষ লাইন Settings থেকে। চাইলে প্রতিটা বিক্রির পর নিজে থেকে print
- [x] **বিক্রির তালিকা `/sales`** (নম্বর, দোকান, তারিখ দিয়ে খোঁজা) আর **বিক্রির পাতা** (item, ছাড়, payment, ফেরত, cost দেখার অনুমতি থাকলে লাভ; receipt আবার print)
- [x] **Settings:** receipt-এর শেষ লাইন। **Role পাতা:** ছাড়ের সীমা, built-in role-এও বদলানো যায় (owner-এর কোনো সীমা নেই)
- [x] নতুন permission: `sale.create`, `sale.view`, `discount.give`; নতুন demo বা পুরনো role-এ দেওয়া হয়েছে
- [x] সব dialog-এ এখন form থাকলে cursor সরাসরি প্রথম ঘরে যায় (আগে close button-এ যেত)
- [x] Test: বিক্রি ও shift-এর ১৩টা e2e, role-এর ছাড়ের সীমার ১টা, cart ও টাকার হিসাবের ১২টা unit test। মোট ৪৬৪টা test পাস; lint, typecheck, build পাস
- [x] Browser-এ যাচাই (light ও dark): Store 1-এর cashier shift খুললেন (৳2,000), Red ব্যাগ scan দুবার (সংখ্যা ২ হলো), crossbody SKU দিয়ে যোগ, bill-এ ৳250 ছাড় দিতে গেলে "সীমার বেশি" লাল লেখা আর button বন্ধ, ৳150 দিলে চলল; card-এ ৳1,000 আর cash ৳2,000, নেওয়া ৳2,500 → Ctrl+Enter → INV-00001, ফেরত ৳500 বড় করে; receipt-এর লেখা ঠিক; Enter → নতুন বিক্রি; shift বন্ধ করতে ৳3,950 গোনা → "Short ৳50" লালে, বন্ধের পর সারাংশ

যা যাচাই হয়নি: আসল thermal printer-এ ছাপা; scanner দিয়ে ৫টা item ৩০ সেকেন্ডে (keyboard দিয়ে scan-এর মতো করে দেখা হয়েছে); phone বা tablet-এর মাপে POS; Bangla ভাষায় POS। Local database-এ নমুনা হিসেবে SH-00001 (বন্ধ, ৳50 কম) আর INV-00001 রয়ে গেছে।

**ভাগ ২ক: অনুমোদন, hold, অন্য দোকান, invoice, দিনের হিসাব (শেষ)**

- [x] **Manager-এর PIN দিয়ে অনুমোদন:** cashier সীমার বেশি ছাড় দিলে "Manager-এর অনুমোদন নিন"; manager username আর ৪-৬ অঙ্কের PIN দেন; বিক্রি শেষ করার সময় server যাচাই করে। Manager-এর নিজের সীমাও এই ছাড় ছুঁতে হবে; বিক্রেতা নিজে অনুমোদন দিতে পারেন না; ৫ বার ভুল PIN দিলে ১৫ মিনিট বন্ধ। কে অনুমোদন দিয়েছেন তা বিক্রি আর audit log-এ থাকে
- [x] **PIN বসানো:** নিজের Security পাতায়, password দিয়ে নিশ্চিত করে। PIN password-এর মতোই hash হয়ে থাকে
- [x] **Hold ও resume:** বিক্রি আটকে রাখা যায় (customer অন্য কিছু আনতে গেলে), "আটকে রাখা (n)" থেকে আবার খোলা যায়; এই browser-এই থাকে, সর্বোচ্চ ১০টা; stock আটকে রাখে না
- [x] **POS থেকেই অন্য দোকান:** দোকানে কম থাকলে লাইনের পাশে "অন্য দোকান" → কোন জায়গায় কয়টা আছে → এক click-এ যতটা কম ততটা চাওয়া (তাৎক্ষণিক transfer); দোকানে যা আছে তার বেশি দিয়ে বিক্রি শেষ করা যায় না, কারণসহ লেখা দেখায়
- [x] **A4 invoice:** বিক্রির পাতা থেকে; receipt আর invoice একসাথে কখনো ছাপা হয় না
- [x] **দিনের হিসাব `/sales/day`:** দিন বেছে প্রতিটা দোকানের মোট, বিক্রির সংখ্যা, ছাড়, payment অনুযায়ী ভাগ, লাভ (cost দেখার অনুমতি থাকলে), আর সেদিনের প্রতিটা shift-এর থাকার কথা, গোনা, পার্থক্য। Settings-এ "গরমিলের সীমা" দিলে তার বেশি পার্থক্যের shift লাল দাগানো
- [x] বিক্রি শেষে ফেরত না থাকলে বড় করে মোট টাকা দেখায় (আগে ৳0.00 দেখাত)
- [x] Test: ৩টা অনুমোদনের, ১টা দিনের হিসাবের e2e, hold-এর ২টা unit test। মোট ৪৭০টা test পাস; lint, typecheck, build পাস
- [x] Browser-এ যাচাই: head office manager নিজের PIN বসালেন; cashier Red ৩টা scan → "এখানে মাত্র ২টা" আর "অন্য দোকান" → Warehouse ৭, Store 2 ২ দেখাল; ২টা করে ৳300 ছাড় → সীমার বেশি → manager-এর PIN → "অনুমোদন দিয়েছেন ho.manager" → INV-00002; বিক্রির পাতায় অনুমোদনকারীর নাম; hold করে আবার খোলা; দিনের হিসাবে তিনটা shift আর পার্থক্য; A4 invoice-এর লেখা

যা যাচাই হয়নি: আসল printer-এ A4 invoice; গরমিলের সীমা পেরোনো shift-এর লাল দাগ browser-এ (test-এ প্রমাণিত); Bangla-তে নতুন অংশ। Local database-এ নমুনা: INV-00002, SH-00002 (owner-এর, সম্ভবত আপনার পরীক্ষা), SH-00003 (আমার পরীক্ষায় শুরুর cash ভুলে ০ ছিল, তাই +৳1,000), ho.manager-এর পরীক্ষার PIN।

**ভাগ ২খ: promotion আর সর্বনিম্ন দাম (শেষ), M6 শেষ**

- [x] **Promotion পাতা `/promotions`:** নাম, কত % ছাড় (৯০% পর্যন্ত), প্রথম ও শেষ দিন, কিসে (একটা category, যার ভেতরের sub-category-ও পড়ে; একটা product; বা সব কিছু), কোথায় (সব দোকান বা একটা)। অবস্থা: চলছে, আসছে, শেষ; কয় লাইনে লেগেছে; "এখনই শেষ করুন"। নতুন permission `promotion.manage` (head office)
- [x] **Counter নিজে থেকে লাগায়:** প্রতিটা item-এ সবচেয়ে বেশি ছাড়ের চলতি promotion; লাইনের নিচে সবুজে "Eid offer, 10% off", ডানে "Promotions −৳…"। Promotion cashier-এর নিজের ছাড় নয়: তাঁর সীমা মাপা হয় promotion বাদ দিয়ে যা থাকে তার ওপর। Server একই হিসাব আবার করে, screen-এর ওপর ভরসা করে না
- [x] **প্রতিটা item-এর সর্বনিম্ন দাম:** product পাতায় আলাদা card ("সর্বনিম্ন বিক্রয় দাম"), দাম বদলের অনুমতি লাগে; দামের ইতিহাসে "সর্বনিম্ন" হিসেবে থাকে; খুচরা দামের বেশি হতে পারে না। Cashier-এর ছাড়ে এর নিচে গেলে লাইনে লাল "সর্বনিম্ন দামের নিচে" আর manager-এর PIN লাগে। Promotion নিজে দাম এর নিচে নামালে PIN লাগে না (ওটা দোকানের নিজের সিদ্ধান্ত)
- [x] Receipt, A4 invoice আর বিক্রির পাতায় promotion-এর নাম ও ছাড়; দিনের হিসাবের "ছাড়"-এ promotion-ও ধরা
- [x] Test: promotion ও সর্বনিম্ন দামের ৩টা e2e, shared হিসাবের ৫টা আর cart-এর ১টা unit test। মোট ৪৭৯টা test পাস; lint, typecheck, build পাস
- [x] Browser-এ যাচাই: head office manager "Eid offer" ১০% Backpack-এ চালু করলেন (Kids sub-category-তেও লাগল); Kids Cartoon Red-এর সর্বনিম্ন দাম ৳900; cashier Red scan → "Eid offer, 10% off", মোট ৳855, সতর্কবার্তা নেই; bill-এ ৳1 ছাড় → "সর্বনিম্ন দামের নিচে" আর "Manager-এর অনুমোদন নিন"

যা যাচাই হয়নি: Store 1-এ Red শেষ হয়ে যাওয়ায় promotion-সহ বিক্রি browser-এ শেষ করা যায়নি (API test-এ প্রমাণিত); Bangla-তে নতুন অংশ। Local database-এ নমুনা: "Eid offer" (আজকের জন্য, Backpack), Red-এর সর্বনিম্ন দাম ৳900, SH-00004।

## M7-এর কাজ

**ভাগ ১: customer, বাকিতে বিক্রি, বাকি আদায় (শেষ)**

- [x] **Customer তালিকা `/customers`:** নাম, phone, code বা নম্বরের শেষ ৪ সংখ্যা দিয়ে খোঁজা; tab: সবাই, বাকি আছে (সবচেয়ে বেশি বাকি আগে), বন্ধ করা; উপরে "Customer-দের কাছে মোট বাকি"। Menu-তে বিক্রির অংশে "Customers"
- [x] **Customer যোগ ও বদল:** নাম, mobile নম্বর (+880, ফাঁকা বা dash যেভাবেই লেখা হোক, 01XXXXXXXXX আকারে রাখা হয়), ঠিকানা, নোট, ধরন (খুচরা / Wholesale), আর খাতা থেকে "আগের বাকি"। একই নম্বর দুজনের হতে পারে না; code `CUS-00001` software দেয়
- [x] **Phone নম্বর database-এ encrypt করা (AES-256-GCM),** পরিকল্পনার নিরাপত্তা অংশ অনুযায়ী। পুরো নম্বর দিয়ে খোঁজা হয় একটা keyed hash দিয়ে, শেষ ৪ সংখ্যা আলাদা রাখা; audit log-এ নম্বর কখনো যায় না। নতুন key `DATA_ENCRYPTION_KEY`
- [x] **Customer-এর পাতা:** এখন কত বাকি, মোট কেনাকাটা, মোট শোধ; বাকির খাতা (প্রতিটা লাইনের পর কত বাকি, কোন দোকান, কে করেছেন, বিক্রির link); সাম্প্রতিক কেনাকাটা; "WhatsApp-এ মনে করিয়ে দিন" (wa.me link, লেখা আগে থেকে ভরা, পাঠানো আপনার হাতে, কোনো খরচ নেই)
- [x] **POS-এ বাকিতে বিক্রি:** checkout-এর উপরে "Customer যোগ করুন" (নাম বা নম্বর দিয়ে খোঁজা, কীবোর্ডে ↑↓ Enter, না পেলে সেখান থেকেই নতুন customer); payment-এ নতুন "বাকি"; পুরো বা কিছু অংশ বাকি (যেমন cash ১০০০ + বাকি ২৫০); customer ছাড়া বাকি দিলে বিক্রি আটকে লেখা দেখায়। বিক্রি শেষে "{নাম}-এর নামে বাকি ৳২৫০"। Receipt আর A4 invoice-এ customer-এর নাম
- [x] **বাকি আদায়:** customer-এর পাতা থেকে "বাকি আদায়": cash, card, bKash, Nagad, Rocket, Bank; "পুরো বাকি" button; কোন দোকানে নেওয়া হলো। Cash নিলে নিজের খোলা shift-এর drawer-এ যায় আর shift বন্ধের হিসাবে "বাকি আদায়" হিসেবে ধরা হয়; অন্য পদ্ধতিতে shift লাগে না। বাকির চেয়ে বেশি নেওয়া যায় না; দুজন একসাথে নিলেও না। একই অনুরোধ দুবার গেলেও আদায় একবারই হয়। নম্বর `CPY-00001`
- [x] **বিক্রির তালিকা ও পাতা:** কে কিনেছেন দেখায়; customer-এর পাতা থেকে "সব কেনাকাটা"। দিনের হিসাবে "Customer-দের কাছ থেকে আদায়" আলাদা লাইনে, বাকিতে বিক্রি payment-এর ভাগে "বাকি"
- [x] **খাতা বদলানো বা মোছা যায় না** (database trigger), supplier-এর খাতার মতো। প্রতিটা বাকি, আদায় আর customer যোগ audit log-এ
- [x] **Permission (নতুন চারটা):** customer দেখা, customer যোগ ও বদল, বাকিতে বিক্রি (দোকান ধরে), বাকি আদায় (দোকান ধরে)। Cashier, store manager, head office manager চারটাই পান; accountant দেখা আর আদায়
- [x] Shift-এর একটা পুরনো ফাঁক বন্ধ: বিক্রি বা cash আদায় চলাকালীন shift বন্ধ হলে সেই টাকা হিসাবে বাদ পড়তে পারত; এখন বিক্রি আর আদায় shift-টা lock করে রাখে, বন্ধ করা অপেক্ষা করে
- [x] Test: customer, বাকি আর আদায়ের ১৪টা e2e (একসাথে দুটো আদায়, একই অনুরোধ দুবার, অন্য দোকানে আদায়, খাতা বদলানো যায় না ইত্যাদি), phone নম্বর আর encrypt-এর ৯টা unit test। মোট ৫১২টা test পাস; lint, typecheck, build পাস
- [x] Browser-এ যাচাই: cashier "Rahim Bag Corner" যোগ করলেন, phone "+880 1711-223344", আগের বাকি ৳1,200 → পাতায় ৳1,200; POS-এ "বাকি" বাছলে customer ছাড়া আটকে গেল; শেষ ৪ সংখ্যা "3344" দিয়ে খুঁজে Enter; ৳1,250-এর বিক্রি: cash ৳1,000 + বাকি ৳250 → INV-00003, "Rahim Bag Corner-এর নামে বাকি ৳250"; customer-এর পাতা থেকে cash-এ ৳450 আদায় → CPY-00001, "এখনো বাকি ৳1,000.00"; খাতা: 1,200 → 1,450 → 1,000; "বাকি আছে" tab আর মোট বাকি; WhatsApp-এর লেখা; Bangla-তে customer-এর পাতা; light আর dark

যা যাচাই হয়নি: আসল WhatsApp-এ পাঠানো; Bangla-তে POS-এর customer অংশ; phone-এর মাপে নতুন পাতা। Hold করা বিক্রিতে customer মনে থাকে না (আবার বাছতে হয়)। Local database-এ নমুনা: CUS-00001 Rahim Bag Corner (বাকি ৳1,000), INV-00003, CPY-00001, cashier.s1-এর খোলা SH-00005।

**SMS (WhatsApp-এর বদলে, 2026-12-13, আপনার অনুরোধে)**

Lovera-র SMS ব্যবস্থা থেকে নেওয়া (gateway-এর code, template editor-এর ধরন), ERP-র কাঠামোয় বসানো।

- [x] **৪টা বাংলাদেশি gateway:** BulkSMSBD, smsgat.com, Alpha SMS, Automas SMS। প্রতিটার API key আলাদা রাখা, তাই gateway বদলে আবার ফেরা যায়। Key আগে gateway দিয়ে যাচাই হয় (কিছু পাঠানো হয় না), তারপর encrypt করে রাখা হয় (`DATA_ENCRYPTION_KEY`); browser-এ বা audit log-এ কখনো যায় না, শুধু শেষ ৪ অক্ষর দেখায়
- [x] **Masking ও non-masking:** Sender ID-তে অক্ষর থাকলে masking (দোকানের নাম দেখায়, operator অনুমোদন দেয়, খরচ বেশি), শুধু সংখ্যা হলে non-masking; পাশে লেখা দেখায় কোনটা। প্রতিটা gateway-এর জন্য sender ID-র নিয়মও লেখা
- [x] **SMS › Settings:** SMS চালু/বন্ধ, test mode (gateway শুধু যাচাই করে, পাঠায় না, টাকা কাটে না), gateway বাছাই, sender ID, key যুক্ত/বদল/সরানো, balance দেখা, test SMS
- [x] **SMS › লেখা (template), lovera-র মতো:** চারটা: বিক্রির পর ধন্যবাদ (শুরুতে বন্ধ), বাকিতে কেনা (চালু), বাকি আদায় (চালু), বাকির তাগাদা (হাতে পাঠানো)। প্রতিটা চালু/বন্ধ; variable চেপে বসানো (নাম, বাকি, invoice নম্বর, দোকানের নাম ইত্যাদি); phone-এর মতো preview; কয়টা SMS লাগবে তা গোনা, Bangla হলে প্রতি SMS ৭০ অক্ষর বলে সতর্কবার্তা; অচেনা variable লাল; শুরুর লেখায় ফেরা; test পাঠানো
- [x] **নিজে থেকে পাঠানো:** customer বেছে বিক্রি হলে (বাকি থাকলে "বাকিতে কেনা", নাহলে "ধন্যবাদ"), আর বাকি আদায়ের পর। বিক্রি বা আদায় শেষ হওয়ার পর background job দিয়ে যায়, তাই SMS কখনো বিক্রি আটকায় না। Gateway সাময়িক বন্ধ থাকলে ৫ বার পর্যন্ত আবার চেষ্টা; smsgat আর Alpha থেকে পরে জেনে নেওয়া পৌঁছেছে কি না
- [x] **Customer-এর পাতায় "SMS-এ তাগাদা দিন"** (WhatsApp-এর বদলে): লেখা template থেকে ভরা আসে, cashier দেখে বদলাতে পারেন, তারপর পাঠান; ফল সাথে সাথে দেখায়
- [x] **SMS › তালিকা:** সব SMS, অবস্থা অনুযায়ী filter (অপেক্ষায়, পাঠানো, পৌঁছেছে, যায়নি, test, শুধু রাখা…); প্রতিটার পাতায় কোন customer, কোন বিক্রি, কে পাঠিয়েছেন, gateway কী বলেছে, "আবার পাঠান"
- [x] Key না থাকলে SMS হারায় না, "শুধু রাখা" হিসেবে তালিকায় থাকে। একজন customer-কে দিনে ১২টার বেশি SMS যায় না (ভুলে খরচ বাড়া ঠেকাতে)। Phone নম্বর log-এও encrypt করা
- [x] নতুন permission `sms.manage` (owner আর head office manager)। তাগাদা পাঠাতে লাগে বাকি আদায়ের অনুমতি
- [x] Background job-এর ব্যবস্থায় যেকোনো module নিজের queue যোগ করতে পারে (`JobsService.register()` / `send()`)
- [x] Test: নকল gateway দিয়ে ১০টা e2e (আসল কোনো SMS যায়নি): key যাচাই ও encrypt, template, বাকিতে কেনা আর আদায়ের SMS-এর লেখা, বন্ধ থাকলে কিছু না যাওয়া, তাগাদা, gateway বন্ধে আবার চেষ্টা, ভুল sender ID-তে ব্যর্থ, test mode, key ছাড়া শুধু রাখা; লেখা ও SMS গোনার ৮টা unit test। মোট ৫২৯টা test পাস; lint, typecheck, build পাস
- [x] Browser-এ যাচাই: owner হিসেবে SMS › Settings (sender ID "BagHouse" লিখতে masking লেখা আর save bar, চালু করে save); লেখার তালিকা; "বাকিতে কেনা"-র editor, Bangla যোগ করতে ২টা SMS আর সতর্কবার্তা; customer-এর পাতায় তাগাদার dialog (gateway না থাকায় "আগে gateway যুক্ত করুন"); SMS তালিকার ফাঁকা অবস্থা; light আর dark

যা যাচাই হয়নি: **আসল gateway দিয়ে SMS পাঠানো** (client-এর gateway account আর API key লাগবে; আমি নকল key দিয়ে আসল gateway-এ কিছু পাঠাইনি); delivery report; Bangla-য় SMS পাতা। Settings-এ ব্যবসার নাম আর phone এখনো বসানো নেই, তাই SMS-এ `{shop_name}` ফাঁকা থাকবে; SMS পাতায় এ নিয়ে সতর্কবার্তা দেখায়। পরীক্ষার পর SMS settings আগের অবস্থায় (বন্ধ) ফিরিয়ে দিয়েছি।

**নতুন কর্মীর চোখে ৪১টা সমস্যা ঠিক করা (2026-12-13)**

পুরো app পড়ে আর browser-এ নতুন cashier ও manager-এর মতো চালিয়ে ৪১টা বিভ্রান্তির জায়গা পাওয়া গিয়েছিল ([UX-AUDIT.md](UX-AUDIT.md))। সবগুলো ঠিক করা হয়েছে। মূল বদল:

- [x] **একটাই সংখ্যা পড়ার নিয়ম** (`readAmount`, `readCount`, `cleanAmount`, `toLatinDigits` — `packages/shared/src/money.ts`): Bangla সংখ্যা, কমা, ৳, Tk, /-, ফাঁকা সব বোঝে; POS, কেনা, stock, product, settings, promotion, customer, user-এর phone, PIN সব জায়গায়। সংখ্যার ঘর `type="number"` থেকে লেখার ঘর (সংখ্যার keypad সহ), যাতে Bangla সংখ্যা চলে
- [x] **POS:** পরিমাণের ঘর মুছে নতুন লেখা যায় (Enter বা বাইরে click-এ নেয়); অচেনা barcode-এ ঘর খালি হয়ে লাল লেখা; ছাড় না বুঝলে কারণ দেখায় (শতাংশ চলে না); ফাঁকা payment লাইন বাদ যায়; খোলা বিক্রি browser-এ জমা থাকে (reload বা Admin-এ গেলে হারায় না, বিক্রির পর খালি হয়); hold-এ customer থাকে, ১১তম hold বলে দেয়; বিক্রি শেষের পর scan করলে নতুন বিক্রি শুরু; shift বন্ধের আগে cart-এর সতর্কবার্তা; অনুমোদনের dialog আসল কারণ বলে; PIN না বসানো manager-কে তা বলে (`APPROVAL_NO_PIN`); cash তোলায় কত থাকার কথা বলে; বন্ধ customer খুঁজলে দেখায়
- [x] **Save না করে চলে যাওয়া:** product, category, SMS আর stock-কেনার সব form-এ menu বা পেছনের তীরে চাপলে জিজ্ঞেস করে (`useLeaveGuard`)। Product-এর সর্বনিম্ন দাম এখন পাতার Save-এর সাথেই
- [x] **Stock ও কেনা:** adjustment-এ কারণ অনুযায়ী +১/−১, কারণ বদলালে চিহ্ন উল্টায়, stock-এর নিচে গেলে পাঠানোর আগেই আটকায়; মাল গ্রহণে ভুল ছাড়/পরিবহন/payment-এ save আটকায়; order আর transfer গ্রহণে পরিমাণ ফাঁকা থেকে শুরু, "বাকি সব এসেছে" button; "একটার দাম" ও লাইনের মোট; গোনায় Enter-এর পর আবার scan-এর ঘরে; dashboard-এ "আপনার অনুমোদনের অপেক্ষায়" আর PIN না থাকলে মনে করানো
- [x] **Product, user, settings:** দামের ভুলে কোন রঙ/সাইজ বলে; category না থাকলে link; নতুন user-এ নাম, role, phone আলাদা করে বলে; role পাতায় "সব জায়গা"-র নিয়ম; বন্ধ ঘর আর button-এর কারণ; SMS sender ID-র নিয়ম; 2FA, SKU, Posted-এর মতো শব্দ সহজ করা
- [x] **API বন্ধ হয়ে থাকার সমস্যা (login-এর "Something went wrong"):** code বদলানোর পর API নতুন করে চালু হতে গিয়ে আটকে থাকত, কারণ খোলা সংযোগ পুরনো process ধরে রাখত। এখন বন্ধ হওয়ার সময় সব সংযোগ কেটে দেয় (`forceCloseConnections`), notification stream-ও শেষ হয়। Server-এ deploy-এর সময়ও এটা কাজে লাগবে
- [x] Browser-এ আবার যাচাই: পরিমাণ ১→৩, অচেনা barcode-এর পর সঠিক scan, "10%"-এর কারণ, "১০০" ছাড়, reload-এ cart থাকা ও বিক্রির পর খালি হওয়া, cash ফাঁকা রেখে card-এ বিক্রি (INV-00007), "Found"-এ +১, "৬০০" দাম ও "৳300" পরিবহন (মোট ৳900), save না করে চলে যেতে জিজ্ঞেস, Bangla সংখ্যা আর dash-সহ phone (CUS-00002)
- [x] যাচাইয়ের সময় নিজের একটা ভুল ধরা পড়ে ঠিক হয়েছে: "পাতা বদলেছে" চিহ্ন বসানোর সময় form-এর প্রথম অক্ষরটা মুছে যাচ্ছিল
- [x] মোট ৫৪৮টা test পাস; lint, typecheck, build পাস

**ভাগ ২: ফেরত, বদল, void, আদায় বাতিল, merge (শেষ, 2026-12-13)**

- [x] **মাল ফেরত (`/sales/[id]/return`):** বিক্রির পাতা থেকে "মাল ফেরত নিন"। প্রতিটা item-এর পাশে কতটা বাকি আছে ফেরত দেওয়ার, আর এখন কতটা আসছে (Bangla সংখ্যাও চলে)। একটা পিসের দাম = লাইনটা আসলে কত টাকায় বিক্রি হয়েছিল (bill-এর ছাড় দামের অনুপাতে ভাগ করে), ভাগে ভাগে ফেরত নিলেও শেষে ঠিক ততটাই, এক পয়সাও কম-বেশি নয় (`lineShares`, `returnValue` — API আর screen একই হিসাব)
- [x] **Customer কীভাবে পাবেন:** তিনটার একটা — টাকা ফেরত (cash, card, bKash…; cash যায় নিজের খোলা drawer থেকে, drawer-এ না থাকলে আটকায়), বদলের slip, বা বাকি থেকে বাদ (যতটা বাকি তার বেশি নয়; বাকির চেয়ে বেশি হলে বাকিটা টাকা ফেরত)
- [x] **যেকোনো দোকানে ফেরত:** মাল যে দোকানে ফেরত আসে সেখানের stock-এ ওঠে (একই বাজারে তিন দোকান)
- [x] **বদলের slip (exchange):** ফেরতের দাম একটা slip-এ (RET-00001) থাকে। POS-এ "বদলের slip দিয়ে দাম নিন"-এ নম্বর লিখলে slip-এর টাকা payment হিসেবে বসে, বাকিটা cash বা অন্য কিছুতে। Slip আজ বা অন্য দিন, যেকোনো দোকানে চলে; একবারের বেশি খরচ হয় না (লক করে হিসাব); যে বিক্রিতে খরচ হয়েছিল সেটা void হলে slip-এর টাকা ফেরে। ফেরতের পাতা থেকে "Counter-এ ব্যবহার করুন" চাপলে POS slip নম্বর বসিয়ে খোলে
- [x] **ফেরতের সময়সীমা:** Settings-এ "কত দিনের মধ্যে ফেরত নেওয়া যাবে" (শুরুতে ৭ দিন, ফাঁকা = সীমা নেই)। দিন পেরোলে কারণ লিখতে হয়, আর store manager বা তার উপরের কেউ নিজে, নাহলে manager-এর PIN দিয়ে অনুমোদন
- [x] **বিক্রি void:** ভুল বিক্রির জন্য, শুধু ওই বিক্রির shift খোলা থাকতে। মাল তাকে ফেরে, cash drawer-এর হিসাব থেকে বাদ, বাকির অংশ খাতা থেকে কমে। যিনি বিক্রি করেছেন তিনি ছাড়া `sale.void` আছে এমন কেউ করেন, নাহলে তাঁর PIN দিয়ে অনুমোদন; কারণ লাগে। ফেরত হয়ে যাওয়া বা shift বন্ধ হওয়া বিক্রি void হয় না (তখন ফেরত নিতে হয়)
- [x] **বাকি আদায় বাতিল:** customer-এর খাতায় প্রতিটা আদায়ের পাশে "বাতিল" (কারণসহ)। যিনি আদায় নিয়েছিলেন তিনি নিজে পারেন না। আদায়টা বদলায় না, আলাদা "বাতিল" রেকর্ড হয়; খাতায় টাকা আবার বাকিতে যোগ হয়। Cash-এর আদায় শুধু তার shift খোলা থাকতে
- [x] **Customer merge:** একই মানুষের দুটো record হলে "একই customer-এর আরেকটা record merge করুন"। বাকি খাতায় দুটো লাইন হয়ে সরে আসে (খাতা কখনো বদলায় না), কেনাকাটা সরে আসে, পুরনো record বন্ধ হয়ে "merge হয়ে গেছে" দেখায়। শুধু head office (পুরো ব্যবসার অনুমতি)
- [x] Shift-এর drawer হিসাবে ফেরতের cash বাদ যায়; void হওয়া বিক্রি আর বাতিল আদায় গোনা হয় না। দিনের হিসাবে ফেরত (কয়টা, কত টাকা) আর কোন পদ্ধতিতে কত ফেরত দেওয়া হলো; লাভ থেকে ফেরতের লাভ বাদ
- [x] নতুন permission: `sale.return` (cashier পর্যন্ত), `sale.return_late` ও `sale.void` (store manager, head office), `customer.payment_void` (store manager, head office, accountant), `customer.merge` (head office)
- [x] Database: ফেরত, ফেরতের লাইন আর আদায় বাতিল কখনো বদলানো বা মোছা যায় না (trigger); টাকার ভাগ যোগফলে মেলে, cash ফেরত মানে drawer আছে, দেরিতে ফেরত মানে কারণ আছে — সব CHECK constraint দিয়ে
- [x] Test: ১১টা নতুন e2e (দামের ভাগ পয়সা পর্যন্ত, অন্য দোকানে ফেরত, drawer-এ টাকা কম, বাকি থেকে বাদ, slip একবারই খরচ, void-এ slip ফেরে, দেরিতে ফেরত, void-এর অনুমোদন ও বাধা, আদায় বাতিল, merge, দিনের হিসাব) আর ৯টা unit test। মোট ৫৬৮টা test পাস; lint, typecheck, build পাস
- [x] Browser-এ যাচাই (owner): INV-00007 থেকে "১" লিখে একটা ব্যাগ ফেরত → ৳1,216.67 (৩৬৫০ ÷ ৩), বদলের slip RET-00001; "Counter-এ ব্যবহার করুন" → POS-এ slip বসানো; একটা ব্যাগ scan, slip ৳1,216.67 + cash ৳33.33 → INV-00008; বিক্রির পাতায় "Exchange slip (RET-00001)"; void dialog (manager-এর username আর PIN-এর ঘর); customer-এর পাতায় আদায় বাতিল আর merge-এর dialog (কিছু বাতিল বা merge করিনি); dark theme-এ ফেরতের পাতা

যা যাচাই হয়নি: browser-এ আসলে void করা (manager-এর PIN লাগে; API test-এ প্রমাণিত); ফেরতের রসিদ ছাপা (এখনো নেই, ফেরতের পাতাটা দেখানো যায়); Bangla ভাষায় নতুন পাতাগুলো; phone-এর মাপে ফেরতের পাতা।

## M8-এর কাজ (Wholesale)

- [x] **দামের তালিকা customer ধরে:** customer "Wholesale" হলে বিক্রি নিজে থেকেই wholesale দামে হয় (POS আর API একই `listPriceFor()` দিয়ে); অন্য সবাই খুচরা দামে। বিক্রিতে `price_list` আর প্রতিটা লাইনে তালিকার দাম (`list_price`) থাকে।
- [x] **পরিমাণ অনুযায়ী দাম (`price_tiers`):** product পাতায় "পরিমাণ অনুযায়ী wholesale দাম" card, প্রতি variant-এ সর্বোচ্চ ৫টা ধাপ (যেমন ১০ পিস থেকে ৳৭৮০)। প্রতিটা ধাপ wholesale দামের নিচে, আর বেশি পিসে দাম কখনো বেশি নয় (`tierProblem()`)। পরে wholesale দাম কমালে ধাপ কখনো তার চেয়ে বেশি দাম ধরে না। বদল audit log-এ (`price.tiers`)। পাতার Save দিয়েই save হয়।
- [x] **POS-এ wholesale:** wholesale customer বাছলে উপরে নীল লেখা, দাম বদলে যায়, promotion লাগে না, লাইনের নিচে "আর ৯টা নিলে প্রতিটা ৳৭৮০"। Customer card-এ "Wholesale" চিহ্ন আর সীমার কতটা বাকি।
- [x] **হাতে দাম:** নতুন permission `sale.price_override` (head office, store manager)। শুধু wholesale বিক্রিতে, লাইনের দামের ঘরে লেখা যায়; নিচে "তালিকায় ৳৭৮০" দেখায়। সর্বনিম্ন দাম তালিকার দাম ধরে মাপা হয়, তাই হাতে কমালে manager-এর PIN লাগে। Audit log-এ কোন লাইনে কত থেকে কত।
- [x] **বাকির সীমা:** customer-এ `credit_limit` আর পরিশোধের দিন (`credit_days`), বসাতে নতুন permission `credit.limit` (head office)। সীমা পার হলে বিক্রি আটকায় (`CREDIT_LIMIT_EXCEEDED`), `credit.over_limit` থাকলে (head office, store manager) নিজেই পারেন, নইলে তাঁদের PIN। Server customer lock করে আবার যাচাই করে।
- [x] **বাকির বয়স (`/customers/aging`):** ০–৩০, ৩১–৬০, ৬১–৯০, ৯০+ দিন; আদায় সবসময় সবচেয়ে পুরনো বাকি থেকে কাটে (একটা window query)। পরিশোধের দিন পেরোনো বাকি আলাদা। খোঁজা, খুচরা/wholesale বাছাই, "মেয়াদ পেরোনো" আর "সীমা পার" tab। Customer পাতায়ও সীমার bar আর বয়সের ভাগ।
- [x] **Warehouse থেকে বিক্রি:** shift এখন দোকান আর warehouse দুই জায়গায় খোলা যায় (কারখানায় নয়), তাই warehouse থেকে wholesale বিক্রি POS দিয়েই হয়।
- [x] **Invoice ও challan:** A4 invoice-এ "Bill to" (customer-এর নাম, ঠিকানা, phone), wholesale হলে শিরোনাম "Wholesale invoice"। নতুন A4 delivery challan: দাম ছাড়া, মোট পিস, "যিনি দিলেন / যিনি বুঝে নিলেন" সই। বিক্রির পাতায় customer থাকলে "Challan ছাপুন"।
- [x] Customer তালিকায় "Wholesale" tab আর "সীমা পার" চিহ্ন; menu-তে "বাকির বয়স"।
- [x] Test: API-তে ৭টা নতুন (wholesale.e2e-spec.ts), shared-এ ১০টা, POS cart-এ ৩টা। মোট ৫৮৮টা test, lint, typecheck, build পাস।

**Browser-এ যাচাই (owner, light ও dark):** Kids Cartoon Red-এ wholesale ৳৮২০ আর ১০ পিস থেকে ৳৭৮০ বসিয়ে save; Karim Bag Traders (wholesale, সীমা ৳১০,০০০, ৩০ দিন, আগের বাকি ৳৮,৫০০) যোগ করা; POS-এ ১ পিসে ৳৮২০, ১২ পিসে ৳৭৮০, promotion বাদ; হাতে ৳৭৬০ দিলে "তালিকায় ৳৭৮০" আর manager-এর অনুমোদন চায়; aging পাতা (English ও Bangla); challan আর A4 invoice-এর ছাপার রূপ।

**যা দেখা হয়নি:** browser-এ সীমা পার হয়ে manager-এর PIN চাওয়া (owner-এর নিজেরই অনুমতি আছে; API test-এ প্রমাণিত); browser-এ warehouse থেকে বিক্রি শেষ করা (API test-এ প্রমাণিত); আসল printer-এ challan।

**Local database-এ নমুনা:** Karim Bag Traders (CUS-00003); Kids Cartoon Red-এর wholesale ৳৮২০ আর ১০ পিস থেকে ৳৭৮০।

## M9-এর কাজ (ভাগ ১: dashboard ও বিক্রির report)

- [x] **Chart library:** Recharts 3.11.3 (MIT), আপনার কথামতো। Dataviz skill মেনে সাজানো: একটা নীল রং (validator দিয়ে light ও dark দুই theme-এ যাচাই), আগের সময় ধূসর পাতলা লাইনে, ১px হালকা grid, entrance animation নেই, hover-এ তারিখ ধরে crosshair আর tooltip, প্রতিটা chart-এর "Table হিসেবে দেখুন"।
- [x] **API `GET /reports/sales`:** বিক্রি, সংখ্যা, পিস, ছাড়, ফেরত, মোট (ফেরত বাদে), বাকিতে বিক্রি, লাভ (cost বাদে, ফেরতের লাভ ফিরিয়ে); একই দৈর্ঘ্যের আগের সময়ের সাথে তুলনা; প্রতিদিনের ধারা; জায়গা, payment, category, product, বিক্রেতা অনুযায়ী (লাইনের ভাগে bill-এর ছাড় ধরে, তাই যোগফল মেলে); কম চলা মাল (stock আছে কিন্তু কম বিক্রি); cost-এর নিচে বিক্রি হওয়া লাইন। দোকানের মানুষ শুধু নিজের দোকান দেখেন; লাভ আর লোকসান শুধু `cost.view` থাকলে। সর্বোচ্চ ৩৬৬ দিন।
- [x] **Excel export (`/reports/sales/export`):** সারাংশ, দিন, জায়গা, category, বেশি বিক্রি, বিক্রেতা, আলাদা sheet-এ; Import & export-এর ইতিহাসে ওঠে।
- [x] **বিক্রির report পাতা (`/reports/sales`, menu: Report › বিক্রির report):** উপরে এক সারিতে সময় (আজ, গতকাল, ৭ দিন, ৩০ দিন, এই মাস, গত মাস, বা নিজের তারিখ) আর জায়গা; এক লাইনের সারাংশ ("মোট বিক্রি ৳…, আগের সময়ের চেয়ে …% বেশি; লাভ ৳…"); ৬টা মূল সংখ্যা, প্রতিটায় আগের সময়ের তুলনা (তীর আর চিহ্নসহ, শুধু রঙে নয়); দিন অনুযায়ী chart; cost-এর নিচে বিক্রির লাল সতর্কতা; জায়গা, payment, বেশি বিক্রি, category, বিক্রেতা অনুযায়ী bar; কম চলা মালের table।
- [x] **Owner dashboard:** আজকের বিক্রি (গতকালের তুলনায়), আজকের লাভ, customer-দের কাছে পাওনা, stock-এর মূল্য (cost আর খুচরা দামে); গত ৩০ দিনের chart আগের ৩০ দিনের সাথে; আজ জায়গা অনুযায়ী; ৩০ দিনে সবচেয়ে বেশি বিক্রি। যার যে অনুমতি, সে সেটুকুই দেখে।
- [x] Test: `reports.e2e-spec.ts`-এ ৩টা; হাতে করা হিসাবের সাথে মিলিয়ে (দুই দোকান, bill-এর ছাড়, ফেরত, cost-এর নিচে বিক্রি, আগের দিন)। মোট ৫৯১টা test, lint, typecheck, build পাস।

**Browser-এ যাচাই (owner, light ও dark):** dashboard, ৩০ দিন আর ৭ দিনের report, chart-এর tooltip, সব ভাগ, Excel download (৮ KB file)।

**যা দেখা হয়নি:** Bangla-তে report পাতা; phone-এর মাপে; store manager-এর চোখে (শুধু নিজের দোকান; API test-এ প্রমাণিত); অনেক মাসের আসল data নিয়ে chart (local data-তে বিক্রি শুধু আজকের)।

## M10-এর কাজ (ভাগ ১: server ছাড়া যা করা যায়)

- [x] **Production Docker:** `infra/production/` (Dockerfile, docker-compose, Caddyfile, `.env.example`, Nginx-এর নমুনা)। পাঁচটা অংশ: PostgreSQL, migrate (migration আর seed বসিয়ে বন্ধ হয়), API, web (Next.js standalone), Caddy (Let's Encrypt দিয়ে HTTPS)। Server-এ আগে থেকে Nginx (aaPanel) থাকলে Caddy বাদ দিয়ে চালানো যায়।
- [x] **Database-এ দুই user:** `bagerp_owner` table-এর মালিক (migration এটা দিয়ে), `bagerp_app` দিয়ে API চলে। API-র user table বদলাতে বা audit log TRUNCATE করতে পারে না; এটা পরীক্ষা করে দেখা হয়েছে।
- [x] **Visitor-এর ঠিকানা:** `TRUST_PROXY` setting। Docker-এর ভেতরে proxy-কে trust করা হয়, বাইরের কেউ `X-Forwarded-For` দিয়ে ঠিকানা লুকাতে পারে না (পরীক্ষা: 1.2.3.4 পাঠিয়ে audit-এ আসল ঠিকানাই উঠেছে)।
- [x] **এই Mac-এ production-এর মতো চালিয়ে দেখা:** HTTPS-এ sign-in, `__Host-sid` cookie Secure, owner-কে প্রথমবার password বদলাতে বলে, HSTS আর অন্য security header আছে।
- [x] **Backup আর restore:** `scripts/backup.sh` (database dump, ছবি-video, checksum, ১৪ দিন রাখা) আর `scripts/restore.sh`। **মহড়া সফল:** data বানিয়ে backup, তারপর সব container আর volume মুছে খালি stack, restore। বদলানো password দিয়ে sign-in, customer-এর phone আর বাকি, ছবি byte ধরে হুবহু ফিরেছে।
- [x] **Security পর্যালোচনা** (আলাদা agent দিয়ে পুরো API), পাওয়া সমস্যা ঠিক করা হয়েছে:
  - বদলের slip ক্রমিক নম্বরের, তাই যেকোনো cashier অন্যের slip খুঁজে খরচ করতে পারত। এখন customer-এর নামের slip শুধু সেই customer-এর বিক্রিতে চলে, আর slip খোঁজা মিনিটে ২০ বারে সীমিত।
  - Manager-এর PIN: একসাথে অনেক অনুমান পাঠালে ৫ বারের সীমা পার হয়ে যেত। এখন প্রতিটা চেষ্টা PIN মেলানোর আগে এক SQL-এ গোনা হয়; ১২টা একসাথে পাঠালে ঠিক ৫টা যাচাই হয়, বাকি আটকে যায়।
  - বাকির তাগাদা SMS-এ cashier নিজের লেখা পাঠাতে পারত (দোকানের নামে যা খুশি)। এখন শুধু template যায়; নিজের লেখা পারেন শুধু যিনি SMS দেখাশোনা করেন (`sms.manage`)। এক customer-কে ১২ ঘণ্টায় একবারের বেশি তাগাদা নয়।
  - Cost, লাভ আর supplier-এর টাকা দেখা, supplier-কে payment, stock-এর মূল্য: এক দোকানের অনুমতি দিয়ে পুরো ব্যবসারটা খুলে যেত (শুধু custom role-এ)। এখন পুরো ব্যবসার অনুমতি লাগে।
  - নিজের চেয়ে বেশি অধিকারের user-এর password reset, 2FA reset, বন্ধ বা unlock করা যায় না (`USER_OUTRANKS_YOU`); owner ছাড়া কেউ নিজের role-এর ছাড়ের সীমা বাড়াতে পারে না।
  - `?overdue=true` দিয়ে টাকা দেখার অনুমতি ছাড়া কে মেয়াদ পেরোনো supplier তা বোঝা যেত; এখন সেটা বন্ধ।
- [x] **Rate limit:** এক internet ঠিকানা থেকে মিনিটে ৩০০ request ছিল; তিন দোকান একই market-এর connection-এ থাকলে ব্যস্ত সময়ে আটকে যেতে পারত। এখন `RATE_LIMIT_PER_MINUTE` setting, শুরুতে ১২০০। Sign-in আর PIN-এর কড়া সীমা আলাদা, বদলায়নি।
- [x] **Load test** (`pnpm --filter @bag-erp/api test:load`): ৩ দোকানে ২টা করে counter একসাথে বিক্রি, সাথে head office বারবার report পড়ছে। ৯০০ বিক্রি ৯.১ সেকেন্ডে (সেকেন্ডে প্রায় ১০০); বিক্রি p50 ৪৭ ms, p95 ১৩০ ms; report p95 ৩২ ms। একটাও ব্যর্থ হয়নি, প্রতিটা item-এর stock হুবহু মিলেছে, stock মেলানোয় কোনো গরমিল নেই। এটা এই Mac-এ, server-এ আবার চালাতে হবে।
- [x] **Customer আর supplier-এর পুরনো বাকি Excel থেকে** (Import & export পাতা): sheet download, পূরণ, preview, তারপর এক transaction-এ সব। Bangla সংখ্যা, কমা, ৳ আর +880 নম্বর পড়ে; একই phone দুবার বা আগে থেকে থাকা phone ধরে; একটা ভুল থাকলে কিছুই ঢোকে না। পুরো ব্যবসার অনুমতি লাগে।
- [x] Import & export পাতার শিরোনাম ভুল করে "Transfers" দেখাচ্ছিল (M5-এর text-এর সাথে মিলে গিয়েছিল); ঠিক করা হয়েছে।
- [x] **বারবার sign out হয়ে যাওয়া ঠিক করা:** দুটো কারণ ছিল। (১) Sign-in cookie-র নাম ছিল library-র default `__Host-sid`; browser localhost-এর cookie সব port-এ ভাগ করে, তাই এই Mac-এ একই নামের cookie ব্যবহার করা আরেকটা project (port 3100-এ) চালালে একটায় ঢুকলে অন্যটা থেকে বের হয়ে যেত। এখন নাম `__Host-bagerp-sid`। (২) API আবার চালু হওয়ার কয়েক সেকেন্ডে (code বদল বা deploy) কোনো পাতা খুললে সেটা sign-in পাতায় পাঠাত। এখন শুধু API "sign in নেই" (401) বললে sign-in পাতা আসে; API না পাওয়া গেলে "এই পাতা খোলা যায়নি" দেখায়, "Try again" চাপলে পাতা খোলে, sign in থেকেই যায়। Browser-এ API বন্ধ করে আর চালু করে যাচাই করা হয়েছে। Cookie-র নাম বদলানোয় সবাইকে একবার নতুন করে sign in করতে হবে।
- [x] **Invoice-এ আগের বাকি (client-এর অনুরোধ):** প্রতিটা বিক্রিতে customer-এর তখনকার বাকি (`customer_due_before`) customer-এর lock-এর মধ্যে পড়ে বিক্রির সাথেই রাখা হয়। Receipt, A4 invoice আর বিক্রির পাতায় দেখায় "আগের বাকি", "এই bill-এ বাকি", "এখন মোট বাকি"। রাখা থাকে বলে মাস পরে reprint করলেও একই সংখ্যা আসে। যাঁর আগে বাকি নেই আর পুরো টাকা দিয়েছেন, তাঁর receipt আগের মতো সাধারণ থাকে। এই বদলের আগের বিক্রিতে এটা দেখায় না।
- [x] **বাকি আদায়ের রসিদ:** "Take payment"-এর পর "Print receipt", আর customer-এর খাতায় প্রতিটা আদায়ের নিচে "Receipt"। ৮০ mm রসিদে আগের বাকি, কত দিলেন (কোন পদ্ধতিতে), এখন কত বাকি, কে নিলেন। Browser-এ যাচাই: INV-00011 (আগের ৳১,৯৫০ + এই bill ৳১,০৫০ = ৳৩,০০০) আর CPY-00002 (৳৩,০০০ থেকে ৳১,০০০ দিয়ে ৳২,০০০)।
- [x] **Menu-র scrollbar:** বাঁয়ের menu-তে মোটা ধূসর scrollbar দেখতে খারাপ লাগছিল (client-এর Mac-এ সবসময় scrollbar দেখানো চালু থাকলে)। এখন খোলা menu-তে পাতলা bar, শুধু mouse রাখলে দেখা যায়; সরু icon-এর rail-এ কোনো bar নেই। দুই অবস্থাতেই scroll করা যায়।
- [x] **পাশাপাশি scroll বাদ:** কোথাও আর horizontal scrollbar দেখায় না। ১০২৪ আর ১২৮০ px-এ সব পাতা মেপে দেখা হয়েছে, শুধু Stock history পাতা চওড়া হতো; সেটার কয়েকটা তথ্য এক ঘরে নিচে নিচে বসিয়ে এখন এঁটে যায়। আর "Reference"-এ আগে শুধু "sale" লেখা থাকত, এখন আসল নম্বর (INV-…, TRF-…, RET-…) link সহ। ফোনের মতো সরু পর্দায় table আঙুল বা trackpad দিয়ে পাশে সরে, কোনো bar নেই, যেদিকে আরও column আছে সেদিকে হালকা ছায়া। Customer, aging আর transfer-এর tab-এর সারি scroll না করে দুই লাইনে নেমে আসে।
- [x] **Menu-র অংশ খোলা-বন্ধ:** Sales, Reports, Stock, Purchasing ইত্যাদি অংশের নামে চাপলে নিচের item-গুলো মসৃণভাবে লুকায় বা খোলে (২০০ ms)। শুরুতে সব খোলা; কেউ যা বন্ধ করেন, browser সেটা মনে রাখে। যে অংশের পাতা এখন খোলা, সেটা বন্ধ হয় না; সরু icon-এর menu-তে সব item সবসময় দেখায়।
- [x] **১ admin + ৩ cashier দিয়ে চালানো:** client এখন admin আর তিন দোকানের তিনজন cashier দিয়ে চালাবেন; বাকি role পরে লোক নিলে দেওয়া হবে। দুজনের নিয়মের সাতটা জায়গায় (stock-এর হিসাব বদল আর গোনা, বিক্রি বাতিল, আদায় বাতিল, কারখানার এন্ট্রি বাতিল, transfer অনুমোদন, নিজের পাঠানো মাল বুঝে নেওয়া, কম আসা মালের নিষ্পত্তি) owner নিজের কাজ নিজে অনুমোদন দিতে পারেন; audit log-এ `selfApproved: true` থাকে। Settings › "Checks on corrections"-এ switch, শুরুতে চালু; আরেকজন manager এলে বন্ধ করলে আবার দুজনের নিয়ম। Cashier-দের জন্য নিয়ম আগের মতো। Browser-এ: owner-এর নিজের ADJ-00004-এ Approve/Reject দেখায়, reject করলে audit-এ selfApproved। বাকি দুটো ফাঁক (দূর থেকে অনুমোদন, cashier-এর দোকানে stock গোনা) এখনো খোলা।
- [x] **দূর থেকে অনুমোদন:** cashier সীমার বেশি ছাড়, সর্বনিম্ন দামের নিচে, বাকির সীমা পার, বা দেরিতে ফেরতের সময় "Admin-কে জিজ্ঞেস করুন" চাপেন। Admin-এর উপরের bar-এ ঢাল-চিহ্নে সংখ্যা আর শব্দ আসে; খুলে দেখেন কে, কোন দোকান, কী জিনিস, কত ছাড় আর মোট, তারপর Approve বা Decline। Cashier-এর screen ২ সেকেন্ডে উত্তর পায়, বিক্রি শেষ হয়, কাউকে PIN বলতে হয় না। নিরাপত্তা: অনুমোদন শুধু ঠিক সেই cart-এর জন্য (cart বদলালে আবার চাইতে হয়), শুধু যিনি চেয়েছেন তাঁর জন্য, ১৫ মিনিট, একবার; বিক্রির transaction-এর ভেতরেই "ব্যবহৃত" হয়, তাই বিক্রি ব্যর্থ হলে অনুমোদন নষ্ট হয় না। যাঁর নিজের ছাড়ের সীমা এই ছাড় ঢাকে না, তিনি অনুরোধ দেখেনও না। PIN দিয়ে অনুমোদনও আগের মতো আছে। Test-এ ধরা একটা ফাঁক: একই দোকানের আরেক cashier প্রথমে অনুরোধ অনুমোদন করতে পারত; এখন পারেন না। Browser-এ: cashier.s1-এর ৳৩০০ ছাড়ের অনুরোধ owner-এর screen-এ এসেছে, Approve করা গেছে। Cashier-এর দিকের dialog browser-এ দেখা হয়নি (একই browser-এ দুজন একসাথে ঢোকা যায় না)। বিক্রি বাতিল এর মধ্যে নেই: admin যেকোনো জায়গা থেকে Sales পাতায় নিজেই বাতিল করতে পারেন।
- [x] **লেখা:** [DEPLOY.md](DEPLOY.md) (server-এ বসানো, update, backup, restore, চালুর আগের তালিকা) আর [USER-GUIDE.md](USER-GUIDE.md) (cashier, manager, warehouse, owner-এর জন্য Bangla নির্দেশিকা)।
- [x] Test: নতুন `access-scope.e2e-spec.ts`, `opening-balances.e2e-spec.ts`, আর slip, PIN, SMS-এর নতুন test।

**Browser-এ যাচাই:** customer-এর বাকি import (preview, যোগ, ইতিহাস), light ও dark।

**জানা বিষয়:** Prisma-র নিজের database adapter একটা transaction-এ একসাথে query পাঠায়, তাই pg driver একটা deprecation warning দেয়। এখন ক্ষতি নেই, তবে pg 9-এ যাওয়ার আগে Prisma-র adapter আগে update করতে হবে।

**যা দেখা হয়নি:** আসল VPS-এ (VPS এখনো ঠিক হয়নি); supplier import browser-এ (test-এ প্রমাণিত); নতুন dialog Bangla-তে।

## M9-এর কাজ (ভাগ ২: বাকি report, audit CSV, দ্রুত খোঁজা)

- [x] **Stock report (`/reports/stock`):** এখন কত পিস আছে, cost আর খুচরা দামে মূল্য, কম-stock সীমায় নামা মাল; সময় ধরে কোন কারণে কত পিস ঢুকেছে আর বের হয়েছে (opening, কেনা, কারখানা, transfer, বিক্রি, ফেরত…); দিন অনুযায়ী chart; transfer: পাঠানো, বুঝে নেওয়া, এখন পথে, কম এসেছে। `stock.view` যেখানে আছে শুধু সেখানকার।
- [x] **কেনার report (`/reports/purchases`):** মাল গ্রহণ (bill), supplier-কে দেওয়া, ফেরত দেওয়া, আগের সময়ের তুলনা; এখন মোট দেনা আর মেয়াদ পেরোনো (supplier খাতার একই নিয়মে); দিন অনুযায়ী chart; supplier অনুযায়ী table। কেনা পুরো ব্যবসার, তাই সব জায়গায় `purchase.view` আর `cost.view` লাগে।
- [x] **দৈনিক cash (`/reports/cash`):** দিন আর দোকান ধরে: শুরুর cash, cash বিক্রি, আদায়, ফেরত, রাখা/তোলা, থাকার কথা, গোনা, পার্থক্য (shift-এর নিজের হিসাব `ShiftsService.read()` থেকেই); যে shift-এর গোনা মেলেনি তার লাল তালিকা; দিন অনুযায়ী নেওয়া cash-এর chart।
- [x] **Audit log CSV (`/audit-logs/export`):** audit পাতার একই filter দিয়ে, সর্বোচ্চ ৫০,০০০ লাইন, ঢাকার সময়ে; Excel-এ Bangla ঠিক পড়ার জন্য UTF-8 BOM; `=`, `+`, `-`, `@` দিয়ে শুরু হওয়া ঘর নিরাপদ করা (spreadsheet formula injection); নামানোটাও audit log-এ ওঠে।
- [x] **উপরের bar:** মাঝখানে Shopify-র মতো খোঁজার ঘর ("Search ⌘K"); ⌘K বা Ctrl+K চাপলে যেকোনো জায়গা থেকে খোলে। পাতা, দ্রুত কাজ (POS, নতুন product, নতুন transfer, নতুন purchase order), product, customer আর বিক্রির নম্বর খোঁজা যায়; ↑ ↓ Enter Esc দিয়ে চালানো যায়; যার যে অনুমতি সে সেটুকুই দেখে। পাশে POS খোলার shortcut।
- [x] Menu: Report-এর নিচে বিক্রির report, দৈনিক cash, Stock report, কেনার report।
- [x] Test: `reports.e2e-spec.ts`-এ নতুন ৪টা (stock, কেনা, cash, audit CSV) আর CSV ঘরের unit test; হাতে মেলানো সংখ্যা দিয়ে। মোট ৫৯৭টা test, lint, typecheck, build পাস।

**Browser-এ যাচাই (owner, light ও dark):** ⌘K-এ product, পাতা আর বিক্রির নম্বর খোঁজা; দৈনিক cash, stock আর কেনার report; audit CSV নামানো (১৭০ লাইন)।

**যা দেখা হয়নি:** Bangla-তে নতুন পাতা; phone-এর মাপে; store manager হিসেবে browser-এ (API test-এ প্রমাণিত)।

## Frontend skill দিয়ে পর্যালোচনা (M5-এর পর)

Install করা frontend skill (frontend-design, tailwind, ui-interactions, ui-motion, ui-surfaces) load করে M5-এর পাতা আর app-এর সাধারণ অংশ যাচাই করা হয়েছে। যা বদলানো হয়েছে:

- [x] Arbitrary মাপ (`font-[550]`, `text-[13px]` ইত্যাদি) পুরো app-এ নাম দেওয়া token দিয়ে বদলানো: `font-medium`, `font-semibold`, `text-control`, `text-2xs`, `grid-cols-main-aside`। ৮৬টা file
- [x] Document নম্বর আর SKU এখন monospace-এর বদলে Inter-এ সমান-চওড়া অঙ্কে (Shopify-র মতো), আর এক লাইনে থাকে। 2FA key, recovery code, সাময়িক password আর audit log-এ monospace রাখা হয়েছে, কারণ ওগুলো হাতে লিখে মেলাতে হয়
- [x] প্রতিটা পাতা খোলার সময়ের ঝাপসা-হয়ে-আসা animation বাদ। Animation এখন শুধু কাজের উত্তরে: dialog, menu, notification, save bar
- [x] Notification: Shopify-র toast-এর মতো কালো, বন্ধ হওয়ার সময় নরমভাবে মিলিয়ে যায়, বন্ধ করার button-এ বড় click করার জায়গা; নিজে কিছু করলে ঘণ্টার সংখ্যা সাথে সাথে বদলায়
- [x] Transfer-এর পাতা: ধাপের timeline নতুন করে (কোনো আন্দাজি মাপ ছাড়া), বাতিল transfer-এ "পাঠানো" column নেই, "না করুন" dialog-এর শিরোনাম আর button-এর লেখা মিলিয়ে, ফাঁকা তালিকায় "অন্য দোকানে খুঁজুন" button
- [x] **একটা bug ধরা পড়ে ঠিক হয়েছে:** নতুন লেখার মাপের token-কে class মেলানোর library রঙ ভেবে নিচ্ছিল, তাতে মূল button-এর লেখা অদৃশ্য হচ্ছিল। ঠিক করে test যোগ করা হয়েছে
- [x] Skill-এর নিয়ম কীভাবে এই project-এ মানা হবে, তা `CLAUDE.md`-তে লেখা; প্রতিটা UI কাজের আগে skill load হবে

Shopify-র নিয়ম যেখানে skill-এর আগে রাখা হয়েছে: চাপ দিলে button ছোট হয় না (শুধু রং বদলায়); উপরের bar-এর button ৩২px থাকে। Skill-এর `tv()` library-তে না গিয়ে আগের `cva` রাখা হয়েছে।

যা বাকি: M5-এর বাইরের পুরনো পাতায় আরও কিছু arbitrary মাপ আছে (যেমন `max-w-[400px]`, `z-[45]`); পরের UI কাজে ধরে ধরে বদলানো হবে।

**2FA ঐচ্ছিক আর নতুন sign-in পাতা (2026-12-13):** API-তে `@Authenticate({ mfa: true })`-এর বদলে নিজস্ব নিয়ম (৩০টা route), নতুন unit test আর ৮টা পুরনো test নতুন নিয়মে লেখা। Browser-এ যাচাই: owner দিয়ে ঢুকে "Skip for now", তারপর users পাতা খোলা আর business-এর setting save করা গেছে; চোখ-চিহ্ন চাপলে password দেখা যায়। মোট ৪৩৮টা test পাস।

## Pilot-এর আগের ছোট বদল

- **2026-12-15, Inventory পাতা product ধরে:** এখন একটা product এক লাইনে, শুরুতে বন্ধ থাকে; লাইনে প্রতিটা জায়গার মোট আর সব মিলিয়ে মোট। চাপলে তার variant-গুলো খোলে। খোঁজা বা Low/Out বাছলে খোলা অবস্থায় আসে। এক জায়গা বাছলে product লাইনে "কয়টা variant-এ মাল কম" দেখায়। এক রকমের product আগের মতোই এক লাইনে। API (`/inventory/levels`) এখন পাতা ভাগ করে product ধরে, তাই একটা product-এর variant দুই পাতায় ভাগ হয় না; `totalItems` product গোনে। Test: API-তে ১টা নতুন, web-এ grouping-এর ২টা।

- **2026-12-15, মাঝরাতের তারিখের bug ঠিক:** রাত ১২টা থেকে সকাল ৬টা পর্যন্ত (বাংলাদেশ সময়) আজকের তারিখে মাল গ্রহণ বা supplier-কে payment দিলে "ভবিষ্যতের তারিখ" বলে আটকাত, কারণ `assertNotFuture()` UTC-র "আজ" ধরত। এখন দোকানের নিজের calendar (`shopToday()`)। মাল গ্রহণ আর payment form-এ আগে থেকে বসানো তারিখও তখন গতকালের দেখাত; সেটাও ঠিক। Export file-এর নামের তারিখও এখন দোকানের calendar-এ। purchasing আর production-এর e2e test-ও UTC-তে তারিখ গুনত (তাই bug ধরা পড়েনি); সেগুলো এখন `shopToday()`/`addDays()`। নতুন unit test ৩টা, মাঝরাতের পরের সময় দিয়ে।
- **2026-12-16, counter-এ scan যেকোনো জায়গা থেকে:** client-এর 2D scanner দিয়ে test-এ দেখা গেল, Cash/Card বা + বোতামে চাপার পর scan করলে code কোথাও যেত না; আগে খোঁজার ঘরে click করতে হতো। এখন counter-এ কোনো লেখার ঘর (দাম, ছাড়, টাকা নেওয়া) বা dialog খোলা না থাকলে যেকোনো অক্ষর বা সংখ্যা চাপলেই cursor খোঁজার ঘরে চলে যায়, তাই scan সোজা cart-এ ওঠে (`features/pos/scan-focus.ts`, test ৪টা)। অন্য ঘরে লেখা বা dialog-এর টাইপ আগের মতোই থাকে। Browser window-ই যদি সামনে না থাকে (যেমন অন্য app-এ click করা), তখন scan সেই app-এ যায়; counter PC-তে শুধু ERP খোলা রাখতে হবে। Test-এর barcode পাতা: repo-র বাইরে, শুধু test-এর জন্য।
- **2026-12-16, client-কে দেখানোর জন্য VPS-এ চালু:** `https://erp.alifaleather.com` (Namecheap-এ `erp` A record → 158.69.49.65, aaPanel-এর VPS)। আগে থেকে Nginx থাকায় Caddy বন্ধ (`COMPOSE_PROFILES=` ফাঁকা); API `127.0.0.1:4000`, web `127.0.0.1:3300` (3000 অন্য app-এর)। Code rsync করে `/home/ruhan/bag-erp`-এ (commit ছাড়া, এই Mac-এর working tree থেকে); `.env` সেখানেই `infra/production/.env`, server-এ বানানো নতুন key দিয়ে। Build/চালু: root হয়ে `bash /home/ruhan/deploy-bag-erp.sh` (log `/home/ruhan/deploy-bag-erp.log`)। Nginx config `/home/ruhan/erp-nginx.conf` থেকে `apply-erp-nginx.sh` দিয়ে aaPanel-এর site-এ বসানো (panel-এর আসলটা `.panel-default.bak`); SSL aaPanel-এর Let's Encrypt, Force HTTPS চালু। বাকি: `.env`-এর copy server-এর বাইরে রাখা, owner-এর প্রথম sign-in-এ নতুন password, demo data।
- **2026-12-16, রাতের backup চালু (VPS):** root-এর cron, বাংলাদেশ সময় রাত ৩:৩০ (server UTC, তাই `30 21 * * *`), `/var/backups/bag-erp`-এ, log `/var/log/bag-erp-backup.log`। Backup-এর ধরন বদলানো হলো জায়গা বাঁচাতে: ছবি-video আর প্রতি রাতে পুরো `media.tar.gz` নয়, `media/` folder আগের backup-এর সাথে hard link (শুধু নতুন file জায়গা নেয়); database পুরো, ১৪ দিন রাখা; disk-এ যথেষ্ট খালি (`MIN_FREE_MB`, 2048) না থাকলে কিছু না লিখে থামে। `restore.sh` নতুন `media/` আর পুরনো `media.tar.gz` দুটোই পড়ে। Server-এ দুবার চালিয়ে দেখা: প্রতিটা ২৮৪ KB, checksum ঠিক। নতুন ধরনের backup থেকে restore-এর মহড়া এখনো হয়নি; ছবি ওঠার পর hard link-এর জায়গা বাঁচানোও বাস্তবে দেখা বাকি। Backup এখনো শুধু একই server-এ; বাইরে copy বাকি।
- **2026-12-16, test-এর জন্য ১০টা নমুনা product (VPS):** `apps/api/src/scripts/demo-catalog.ts`, owner হয়ে সেই একই service দিয়ে (`ProductsService.create()`, `AdjustmentsService.opening()`), তাই code, SKU, দাম, শুরুর stock আর audit সব নিয়মমতো। ৫টা category, ২৮টা variant। Stock আছে ৬টায় (Classic Laptop Backpack, Kids School Backpack, Leather Office Bag, Ladies Tote Bag, Travel Duffel Bag, Men Leather Wallet; WH, S1, S2, S3-এ ভাগ করে, cost সহ), নেই ৪টায় (Executive Briefcase, Mini Crossbody Bag, Trolley Cabin Bag, Ladies Long Wallet)। একই নামের product থাকলে বাদ দেয়, তাই দুবার চালালে কিছু যোগ হয় না। আগে এই Mac-এ আলাদা খালি database-এ দুবার চালিয়ে দেখা। Server-এ চালানো: `/home/ruhan/demo-catalog.sh` (root)। আসল ব্যবসার data-য় চালানো যাবে না; client-এর আসল data তোলার আগে এগুলো বন্ধ করতে হবে।
- **2026-12-16, update-এর পরে sign-in-এ "Something went wrong" ঠিক:** server নতুন করে build হওয়ার আগে খোলা login পাতা থেকে sign-in করলে password ঠিক থাকলেও এই বার্তা আসত। কারণ পুরনো পাতা ভাষা বসানোর server action ডাকছিল, যেটা নতুন build-এ নেই (Next.js: "Failed to find Server Action")। ঠিক করা হলো দুইভাবে: (১) `sign-in-form.tsx`-এ ওই ধাপ আটকালে পাতা পুরো reload করে পরের পাতায় যায় (sign-in তখন হয়েই গেছে); (২) প্রতিটা deploy-এ নতুন `NEXT_DEPLOYMENT_ID` (`DEPLOYMENT_ID=$(date +%Y%m%d%H%M%S)`, Dockerfile আর compose-এ, turbo-র `globalEnv`-এ), যাতে পুরনো version-এর পাতা নিজে থেকে নতুনটায় reload হয়। Server-এ চালু, পাতায় `data-dpl-id` বসেছে। সঠিক password দিয়ে sign-in user-কে দেখে নিতে হবে।
- **2026-12-16, ব্যবসার logo আর icon:** Settings › Logo আর icon: media library থেকে logo (চওড়া বা চারকোনা) আর চারকোনা icon বাছা যায় (`business.branding` setting, audit `settings.branding`)। Logo দেখা যায় উপরের bar-এ, sign-in পাতায়, receipt-এ (সাদা-কালো), payment receipt, A4 invoice আর challan-এ; না থাকলে ব্যবসার নামের আদ্যক্ষর। Browser-এর tab-এর icon: icon, না থাকলে logo, না থাকলে সাধারণ একটা default (`public/default-icon.svg`)। Tab-এর নাম আর উপরের bar-এ ব্যবসার নাম (Settings-এর নাম), না থাকলে "Bag Store ERP"; আগে "BS" আর নাম code-এ বসানো ছিল। Sign-in-এর আগে দেখাতে হয় বলে `/branding`, `/branding/logo`, `/branding/icon` session ছাড়া খোলা, কিন্তু শুধু ওই দুটো ছবি। Logo বা icon হিসেবে থাকা ছবি media library থেকে মোছা যায় না। নতুন e2e test ৬টা (`branding.e2e-spec.ts`), shared-এ `brandInitials()`-এর test ৪টা।
- **2026-12-16, দোকান আর জায়গা নিজে চালানো:** Settings › Stores and places (আগের "Colours for places"-এর জায়গায়): নতুন দোকান/warehouse/কারখানা যোগ, নাম-রং-phone-ঠিকানা বদল, বন্ধ, আবার খোলা, আর কখনো ব্যবহার না হওয়া জায়গা মোছা। Code একবার দিলে বদলায় না (document নম্বরে থাকে; database-এ check)। বন্ধ করা যায় না যতক্ষণ stock, খোলা shift, অসমাপ্ত transfer, staff, খোলা গোনা বা অপেক্ষমাণ সংশোধন থাকে; বন্ধ জায়গায় নতুন কাজ আগের `assertStockLocation()` আর shift-এর check-ই আটকায়। Head office বন্ধ বা মোছা যায় না। দোকানের নিজের phone-ঠিকানা থাকলে সেই দোকানের receipt, invoice, challan-এ সেটাই ছাপে (`businessProfileAt()`, `GET /settings/business?locationId=`)। Seed এখন শুধু খালি database-এ শুরুর জায়গা বানায়, তাই প্রতি deploy-এ মোছা দোকান ফিরে আসে না। Migration `location_contacts` (phone, address, code-এর format check)। নতুন e2e test ১২টা (`locations.e2e-spec.ts`), shared-এ ৩টা। Browser-এ যোগ, বন্ধ, stock থাকা দোকান বন্ধের আটকানো আর মোছা দেখা হয়েছে, light আর dark।
- **2026-12-18, Unslop redesign live-এ:** আলাদা session-এ করা redesign (নতুন font Anek Bangla/Latin, dashboard, phone-এর menu আর নিচের tab bar, receipt/invoice/challan-এর নতুন কাগজ, 80mm receipt-এর মাপ মেপে কাটা, receipt-এ বিক্রির নম্বরের barcode) যাচাই করে `erp.alifaleather.com`-এ তোলা হলো। যাচাই: lint, typecheck, shared ২১০, web ৬২, API e2e ৪৪২ test পাস, production build সফল; browser-এ dashboard, counter, Inventory, Sales, বিক্রির পাতা, Settings, receipt আর phone-এর মাপ (পাশে scroll নেই) দেখা। আসল receipt printer-এ ছাপা এখনো দেখা হয়নি। Update-এর আগে server-এ backup নেওয়া হয়েছে। এই redesign এখনো commit হয়নি।

## রঙের theme (চলছে, পরিকল্পনা `docs/THEMES.md`)

- **2026-12-15, ফেরার জায়গা:** theme-এর কাজের আগে সব কাজ commit `3c34987`-এ রাখা (branch `m1-auth`)। সমস্যা হলে এখানে ফেরা যাবে।
- **2026-12-15, ধাপ ২ শেষ: ১০টা palette।** Classic (এখনকারটা, default), Ocean, Forest, Sunrise, Rose, Royal, Leather, Minimal, Mint, Festival; প্রতিটার light আর dark। রং আসে `packages/shared/src/themes.ts`-এর recipe থেকে; contrast WCAG সূত্রে মেপে নিজে থেকে ঠিক হয় (লেখা ৭:১, মলিন লেখা ও link ৪.৫:১, border/focus/chart ৩:১, উপরের bar-এর খোঁজার লেখাও)। `apps/web/src/app/themes.css` তৈরি করা file (`pnpm --filter @bag-erp/web themes:css`), একটা test দেখে recipe-র সাথে মেলে কি না। অবস্থার রং (সবুজ/হলুদ/লাল) আর ছাপার কাগজ কোনো theme-এ বদলায় না। Test: shared-এ ২৭টা। এখনো বাছার উপায় নেই; পরের ধাপে database, API আর Appearance পাতা।
- **2026-12-15, ধাপ ৩ শেষ: database আর API।** `users`-এ তিনটা নতুন ঘর (`theme`, `color_mode`, `font_scale`, migration `user_appearance`, database-এর check সহ)। `PATCH /auth/preferences` এখন ভাষার সাথে theme, আলো আর লেখার আকারও নেয় (শুধু যা পাঠানো হয়, `null` = default)। ব্যবসার `appearance` setting: `GET/PUT /settings/appearance` (বদলাতে `settings.manage`, audit হয়)। কার পর্দায় কোন theme: `resolveAppearance()`, lock থাকলে সবার এক রং, উৎসবের theme শেষ দিনের পর নিজে থেকে বন্ধ, আলো আর লেখার আকার সবসময় নিজের। Test: shared-এ ১১টা, API e2e-তে ১৭টা নতুন। এখনো পর্দায় কিছু বদলায়নি।
- **2026-12-15, ধাপ ৪ শেষ: পাতা server থেকেই সঠিক রঙে।** `appearance` cookie থেকে root layout `<html>`-এ `data-theme` আর লেখার আকার বসায় (browser bar-এর রংও); `(app)` layout-এ `AppearanceSync` account আর ব্যবসার setting মিলিয়ে চেহারা ঠিক রাখে আর cookie হালনাগাদ করে; আলো/অন্ধকার menu account-এ জমা রাখে। Body-র লেখা `rem`-এ। Browser-এ যাচাই: কিছু না বাছলে Classic অপরিবর্তিত; Ocean + ১২৫% server-এর HTML-এই আসে; অন্য computer-এর পুরনো memory account মেনে ঠিক হয়; lock চালু থাকলে নিজের theme সরে ব্যবসার theme আসে কিন্তু আলো নিজেরটাই থাকে; উৎসবের দিনে উৎসবের theme। পরীক্ষার পর সব আগের মতো ফিরিয়ে দেওয়া। Test: web-এ ১১টা নতুন।
- **2026-12-15, ধাপ ৫ শেষ: নিজের Appearance পাতা** (`/account/appearance`, নিজের নামের menu-তে)। Theme-এর নমুনা card আসল রঙে, লাইট/ডার্ক, লেখার আকারের slider; বাছলেই পুরো পাতায় দেখায়, Save-এ জমা, Discard-এ ফেরে, save না করে গেলে জিজ্ঞেস করে। Lock আর উৎসবের কথা পাতায় লেখা থাকে। Classic-এরও এখন `themes.css`-এ নিয়ম আছে (নমুনা card-এর জন্য)। Browser-এ English আর বাংলায়, লাইট আর ডার্কে দেখা; পরীক্ষার পর account আগের মতো।
- **2026-12-15, ধাপ ৬ শেষ: owner-এর চেহারার setting** (Settings › চেহারা আর রং): সবার জন্য theme, শুরুতে লাইট/ডার্ক, lock, উৎসবের theme আর শেষ দিন। Browser-এ উৎসব চালু করে save করতেই পুরো app Festival theme-এ গেল; পরে আবার Classic-এ ফেরানো।
- **2026-12-15, ধাপ ৭ শেষ: জায়গার রঙের বিন্দু।** ৮টা রং, সব theme-এ মাপা; `locations.mark_color` (migration `location_mark`); Settings › জায়গার রং; বিন্দু Inventory, counter, বিক্রি আর transfer-এ। `PageLook` (চেহারা + বিন্দু) এখন app shell আর counter দুই জায়গাতেই। Local database-এ পরীক্ষার রং রাখা আছে: WH ধূসর, S1 নীল, S2 গোলাপি, S3 সবুজ। Test: shared-এ ৮টা, API e2e-তে ৫টা নতুন।
- **2026-12-15, ধাপ ৮–১০ শেষ: Custom theme, browser-এ সব দেখা, docs।** Owner ব্যবসার রং দিলে Custom theme (উপরের bar সেই রঙে, button/link পড়ার মতো করে; লাল হলে button একটু সরে)। Browser-এ সবুজ আর লাল দুই রং দিয়ে চালিয়ে দেখা, তারপর setting আগের মতো। Counter, report, dialog আর product পাতা কয়েকটা theme-এ light/dark-এ দেখা। User guide-এ "নিজের পছন্দের রং আর লেখার আকার" আর owner-এর "চেহারা আর রং", "জায়গার রং"। **রঙের theme-এর কাজ শেষ।**

## পাঁচটা স্ক্রিনের অডিট ও মেরামত (2026-12-15)

চেহারার ধাঁচ, রং আর theme বদলায়নি; শুধু ব্যবহারের সমস্যা ঠিক হয়েছে। API বা database-এ কোনো বদল নেই।

- **Counter:** "মোট", "নেওয়া cash" আর ফেরত এখন ডান পাশের নিচে সবসময় দেখা যায়, payment ভাগ করলেও। Search-এর ফলাফলে দাম (wholesale customer হলে wholesale দাম)। একাধিক মিল থাকলে Enter বা ↑↓ একটা সারি দাগায়, আবার Enter চাপলে যোগ হয়; scan কখনো না-বাছা মাল যোগ করে না (সব `VariantSearchBox`-এ একই)। Phone-এ cart দুই লাইনে ভাঁজ হয়, কিছু পর্দার বাইরে যায় না। +/− আর payment-এর button ৪০px।
- **Dashboard:** অঙ্কগুলো সবার উপরে, PIN-এর ছোট বার্তা নিচে; আজকের লাভে গতকালের তুলনা; উপরে আজকের তারিখ; বিক্রি না থাকলে "আজ জায়গা অনুযায়ী" card আসে না।
- **Inventory:** নজরে রাখা মাল কম বা শূন্য হলে সংখ্যার পাশে চিহ্ন (শুধু রং নয়); phone-এ মোট নামের নিচে; filter মোছার button (`ClearFilter`)।
- **বিক্রি:** customer ধরে filter থাকলে তা লেখা থাকে; filter-এ warehouse-ও আছে; কিছু না মিললে সঠিক বার্তা; payment সবসময় একই ক্রমে; phone-এ মোট সবসময় দেখা যায়।
- **Settings:** দোকানের তথ্য আর receipt-এর form-এ save না করে গেলে জিজ্ঞেস করে; পড়া যায় না এমন টাকা বা দিনের ভুল সেই ঘরের নিচেই (`Field`-এর `error`); জায়গার রং এক লাইনে, save হলে জানায়।
- **বাংলায়** এই স্ক্রিনগুলোর মিশে থাকা ইংরেজি সংখ্যা এখন বাংলা।
- Browser-এ light ও dark, 1440/1366/1024/390px-এ দেখা (Classic theme)। দেখা হয়নি: বিক্রি শেষ হওয়ার পরের পর্দা, আর Settings-এ save-এর পরের বার্তা (আসল data বদলাত)।

## নতুন চেহারা ও পুরো mobile responsive (2026-12-16)

Owner আগের design-এর নিয়ম তুলে নিতে বলেছেন (Shopify-ধাঁচ আর নেই)। API, database আর হিসাবের কোনো নিয়ম বদলায়নি।

- **চেহারা:** গাঢ় petrol খোলসের ভেতরে পাতা, সমতল কালো button, Anek font (বাংলা আর English একই পরিবার), জায়গার রঙে hang tag, Dashboard-এ দিনের বিক্রির ছাপা slip (`DaySlip`)। Classic theme-এর রং বদলেছে; বাকি ৯টা theme আর Custom নতুন খোলসে আগের রঙেই চলে।
- **Phone ও tablet (1024px-এর নিচে):** নিচে tab bar (Home, Sales, Sell, Stock, Menu) আর সব পাতার menu sheet।
- **Phone (768px-এর নিচে):** সব `<Table>`-এর সারি ঘরের নামসহ ছোট entry হয়; dialog নিচ থেকে ওঠে; ঘর আর button ৪৪px; লেখার ঘরে ১৬px, যাতে iPhone zoom না করে। Filter বাছলেই খাটে (`FilterForm`)।
- **মাপা হয়েছে:** ৫০টার বেশি পাতা 390px-এ, কিছু পাতা 360, 820 আর 1024-এ; কোনো পাতা পাশে বেরোয় না। আসল phone-এ এখনো দেখা হয়নি।
- **Dashboard-এর ডান পাশ:** আলাদা card-এর বদলে হিসাবের খাতার মতো দাগটানা পাতা (`Ledger`, `LedgerRow`); প্রতিটা লাইন চাপলে তার পাতায় যায়। "আপনার অপেক্ষায়" অংশে অনুমোদনের কাজ।
- **Phone-এর Menu:** উপরে রোজকার চারটা কাজ, নিচে বিভাগ ধরে তালিকা, একবারে একটা খোলে।
- **ছাপার কাগজ:** receipt, A4 invoice, challan আর টাকা জমার রসিদ নতুন করে সাজানো (`features/pos/paper.tsx`); মোট টাকা hang tag-এর ভেতরে; receipt-এ বিক্রির নম্বরের barcode; বাতিল বিক্রির কাগজে "বাতিল" লেখা থাকে।
- **ঠিক হওয়া ভুল:** receipt-এর `@page { size: 80mm auto }` CSS-এ চলে না বলে browser বাদ দিত, তাই PDF হতো বড় কাগজে। এখন `Roll` লেখার উচ্চতা মেপে 80mm × ঠিক ততটুকু কাগজ বসায়। কাগজের লেখা আর ব্যবহারকারীর লেখার আকার মেনে ছোট-বড় হয় না।
- PDF বানিয়ে দেখা: receipt (English, বাংলা), এক আর দুই পাতার invoice, challan, টাকা জমার রসিদ। আসল thermal printer-এ এখনো ছাপা হয়নি।

## সিদ্ধান্তের খাতা

| তারিখ      | সিদ্ধান্ত                                                                                                                                                                                                                                                                                                                                                                                                  |
| ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-12-12 | Client প্রস্তাবনায় রাজি। VAT/Tax পুরোপুরি বাদ।                                                                                                                                                                                                                                                                                                                                                               |
| 2026-12-12 | Software Bangla ও English দুই ভাষায়, user নিজে বাছবে, default Bangla।                                                                                                                                                                                                                                                                                                                                     |
| 2026-12-12 | Design: পেশাদার, AI-র ছাপ ছাড়া; hover-এ shadow না; ছোট মসৃণ animation।                                                                                                                                                                                                                                                                                                                                    |
| 2026-12-12 | TypeScript 6.0 (7.0 না): NestJS, ESLint আর Next-এর tooling এখনো 7 সমর্থন করে না।                                                                                                                                                                                                                                                                                                                          |
| 2026-12-12 | Prisma 7.10 (8.0 না): 8 এখনো release candidate।                                                                                                                                                                                                                                                                                                                                                          |
| 2026-12-12 | NestJS-এর নিজস্ব zod validation আর security header ব্যবহার, আলাদা library (`nestjs-zod`, `helmet`) লাগেনি।                                                                                                                                                                                                                                                                                                 |
| 2026-12-12 | NestJS-এর scaffold-এ থাকা NestJS Observe (বাইরের telemetry service) যোগ করা হয়নি।                                                                                                                                                                                                                                                                                                                        |
| 2026-12-12 | টাকা আর সংখ্যা দুই ভাষাতেই লাখ-কোটির হিসাবে ভাগ হবে (১২,৫০,০০০): Bangla-য় বাংলা অঙ্ক, English-এ ইংরেজি অঙ্ক।                                                                                                                                                                                                                                                                                                 |
| 2026-12-12 | ESLint 9 (10 না): Next-এর lint plugin এখনো 10 সমর্থন করে না।                                                                                                                                                                                                                                                                                                                                              |
| 2026-12-12 | Development-এ শুধু database Docker-এ; API আর web সরাসরি Node-এ (দ্রুত reload)। Server-এ তিনটাই Docker-এ চলবে।                                                                                                                                                                                                                                                                                                |
| 2026-12-12 | Code GitHub-এ `rakibulruhan88/erp-bag-store` repo-তে, public (user-এর সিদ্ধান্ত)। M0 সরাসরি `main`-এ; M1 থেকে প্রতিটা milestone নিজের branch-এ।                                                                                                                                                                                                                                                             |
| 2026-12-12 | Login আর session NestJS-এর নিজস্ব `@nestjs/authentication` দিয়ে, হাতে বানানো নয়। Access + refresh token-এর বদলে server-এ রাখা session: সাথে সাথে বাতিল করা যায়।                                                                                                                                                                                                                                           |
| 2026-12-12 | Password hash Argon2id (`@node-rs/argon2`), package-এর default scrypt নয়, কারণ client-কে Argon2 বলা হয়েছে।                                                                                                                                                                                                                                                                                               |
| 2026-12-12 | Permission-এর তালিকা code-এ (`packages/shared`), আলাদা table-এ নয়। Role-এর permission `role_permissions` table-এ।                                                                                                                                                                                                                                                                                        |
| 2026-12-12 | Login-এ ভুল হলে সবসময় একই উত্তর (username নেই, password ভুল বা account বন্ধ, যা-ই হোক), যাতে কোন username আছে তা বোঝা না যায়।                                                                                                                                                                                                                                                                                |
| 2026-12-12 | Design Shopify admin-এর এখনকার dashboard-এর ধাঁচে: ধূসর পাতা, সাদা card, কালো top bar, গাঢ় ধূসর button; Latin-এ Inter, Bangla-য় Noto Sans Bengali। আগের সবুজ accent, IBM Plex Sans আর Hind Siliguri বাদ।                                                                                                                                                                                                     |
| 2026-12-12 | 2FA বাধ্যতামূলক চারটা role-এ: Owner, Head Office Manager, Store Manager, Accountant। Cashier, Warehouse Keeper আর Production Manager-এর জন্য ঐচ্ছিক।                                                                                                                                                                                                                                                         |
| 2026-12-12 | Device নিবন্ধন M1 থেকে M6-এ সরানো হলো (POS-এর সাথে)।                                                                                                                                                                                                                                                                                                                                                      |
| 2026-12-12 | Software-এর সাথে আসা role বদলানো যায় না (code-এর সাথে মিলিয়ে চলে)। অন্য রকম দরকার হলে owner নিজের role বানাবেন।                                                                                                                                                                                                                                                                                           |
| 2026-12-12 | নতুন বা reset করা account-এর password software নিজে বানায় (১২ অক্ষর), administrator ঠিক করেন না। একবারই দেখানো হয়।                                                                                                                                                                                                                                                                                         |
| 2026-12-12 | Product-এর code আর SKU software নিজে বসায় (`P00001`, `P00001-01`); barcode আলাদা, ঐচ্ছিক।                                                                                                                                                                                                                                                                                                                 |
| 2026-12-12 | Category এক স্তরের sub-category পর্যন্ত (Backpack › School)। Category, brand, color, size, material মোছা যায় না, শুধু বন্ধ করা যায়।                                                                                                                                                                                                                                                                            |
| 2026-12-12 | দাম বদলাতে আলাদা permission আর দুই ধাপে sign in লাগে; দামের ইতিহাস কখনো মোছা বা বদলানো যায় না।                                                                                                                                                                                                                                                                                                            |
| 2026-12-12 | ছবি ও video server-এর disk-এ (`MEDIA_DIR`), sign in ছাড়া দেখা যায় না। Online store এলে public ছবির ব্যবস্থা তখন হবে।                                                                                                                                                                                                                                                                                       |
| 2026-12-12 | File picker Shopify-র picker-এর মতো কাজ করে ও দেখায়, তবে নিজেদের code আর design token দিয়ে; Shopify-র logo বা asset নেই।                                                                                                                                                                                                                                                                                 |
| 2026-12-12 | Product-এর পাতা Shopify-র এখনকার নকশার ধাঁচে; variant option থেকে তৈরি হয়। Option তিন ধরনেই সীমিত (Color, Size, Material), যাতে report আর filter ঠিক থাকে।                                                                                                                                                                                                                                                |
| 2026-12-12 | পাতার save আর দামের save আলাদা দুই ধাপ: দাম বদলের জন্য আলাদা অনুমতি ও ইতিহাস লাগে। দাম আটকালে বাকিটা save হয়ে থাকে, দামগুলো পাতায় থেকে যায়।                                                                                                                                                                                                                                                                  |
| 2026-12-12 | Default ভাষা English (user-এর সিদ্ধান্ত); Bangla user নিজে বেছে নিতে পারে। আগের "default Bangla" সিদ্ধান্ত বাতিল।                                                                                                                                                                                                                                                                                            |
| 2026-12-12 | Category-র পাতা Shopify-র collection পাতার ধাঁচে, কিন্তু একটা product একটাই category-তে থাকে (report-এর হিসাব পরিষ্কার রাখতে)। একাধিক collection পরে চাইলে আলাদা করে যোগ হবে।                                                                                                                                                                                                                                |
| 2026-12-12 | Barcode = ছাপা barcode থাকলে সেটা, না হলে SKU, Code 128-এ। EAN-13 নম্বর বানানো হয়নি: বাইরের দোকানে বিক্রি না হলে GS1 নম্বর লাগে না।                                                                                                                                                                                                                                                                         |
| 2026-12-12 | Label print browser-এর print দিয়ে (আলাদা printer driver বা app লাগে না); label-এর মাপ ও কী দেখাবে প্রতিটা computer-এর browser মনে রাখে।                                                                                                                                                                                                                                                                   |
| 2026-12-12 | Excel import শুধু নতুন product তোলে; একটা ভুলেও পুরো file আটকায় (আংশিক import হয় না)। নতুন category, brand, color ইত্যাদি import নিজেই তৈরি করে, preview-তে আগে দেখিয়ে।                                                                                                                                                                                                                                         |
| 2026-12-12 | Excel পড়া আর লেখার জন্য `read-excel-file` ও `write-excel-file` (MIT, নিয়মিত হালনাগাদ); `xlsx` (SheetJS)-এর npm-এর version পুরনো ও নিরাপত্তা-ত্রুটিযুক্ত বলে নেওয়া হয়নি।                                                                                                                                                                                                                                         |
| 2026-12-12 | Stock adjustment-এ চার চোখের নিয়ম: যিনি অনুরোধ করেন তিনি নিজে approve করতে পারেন না, owner-ও না। শুরুর stock ব্যতিক্রম: অনুমতিপ্রাপ্ত কেউ দিলে সাথে সাথে বসে।                                                                                                                                                                                                                                                    |
| 2026-12-12 | Unit cost আর গড় cost ৪ দশমিক ঘরে রাখা হয় (`NUMERIC(18,4)`), যাতে বারবার গড় করতে গিয়ে পয়সা হারায় না; টাকার অঙ্ক আগের মতোই ২ ঘরে।                                                                                                                                                                                                                                                                           |
| 2026-12-12 | Stock-এর পরিমাণ পূর্ণসংখ্যা (পিস)। ব্যাগের দোকানে ভাঙা পরিমাণ লাগে না; কাঁচামালের (মিটার, কেজি) জন্য Phase 2-এ আলাদা করে ভাবা হবে।                                                                                                                                                                                                                                                                             |
| 2026-12-12 | NexaStore admin-এর সাথে তুলনা ([NEXASTORE-COMPARISON.md](NEXASTORE-COMPARISON.md)) থেকে ১২টা feature Phase 1-এ যোগ: M2, M3, M4, M6, M7, M8, M9-এ ভাগ করে plan-এ লেখা ("NexaStore তুলনা থেকে" চিহ্নসহ)। আনুমানিক ১ থেকে ১.৫ সপ্তাহ বাড়বে। Online store, courier, chat/AI, marketing এখনো বাদ; accounts Phase 2-এ ওদের মতো সহজ screen + double-entry।                                                           |
| 2026-12-12 | এখন এক client-এর জন্য, কিন্তু পরে অনেক ব্যবসার (multi-tenant) product হতে পারে: এমন কিছু করা হবে না যা সেই পথ কঠিন করে (plan-এর ১০ নম্বর অংশে নিয়মগুলো)।                                                                                                                                                                                                                                                        |
| 2026-12-12 | ব্যবসার তথ্য (নাম, phone, ঠিকানা) `settings` table-এ, বদলাতে পারেন শুধু `settings.manage` থাকলে (এখন শুধু owner)। পরে receipt-এর লেখা, ছাড়ের সীমা, ফেরতের দিনও এখানেই যাবে।                                                                                                                                                                                                                                    |
| 2026-12-12 | কোন product-এর cost নেই, সেটাও cost-এর তথ্য: তাই "Cost নেই" filter আর product পাতার লাভ শুধু `cost.view` থাকলে।                                                                                                                                                                                                                                                                                             |
| 2026-12-12 | Stock গোনা নিজে stock বদলায় না: জমা দিলে পার্থক্য একটা adjustment-এর অনুরোধ হয়, যা আরেকজন approve করেন। এক জায়গায় একসাথে একটাই খোলা গোনা। Scan যোগ হয় (বসানো নয়), যাতে কয়েকজন একসাথে গুনতে পারেন।                                                                                                                                                                                                            |
| 2026-12-12 | রাতের reconciliation আর Excel-এর কাজ ভাগ ২খ-তে, pg-boss বসানোর সাথে, কারণ দুটোতেই background job লাগে।                                                                                                                                                                                                                                                                                                    |
| 2026-12-12 | Excel import/export সরাসরি (request-এর ভেতরেই) চলে, background job-এ নয়: এই আকারে (কয়েক হাজার row) এক-দুই সেকেন্ড লাগে। Background job শুধু রাতের মেলানোয়; পরে SMS-এ লাগবে।                                                                                                                                                                                                                                  |
| 2026-12-12 | Excel দিয়ে update শুধু দাম আর barcode বদলায়; নাম, category বা option বদল product পাতা থেকে। ফাঁকা ঘর মানে বদল নেই, তাই Excel দিয়ে wholesale দাম মোছা যায় না।                                                                                                                                                                                                                                                |
| 2026-12-12 | পরিবহন খরচ আর supplier-এর ছাড় মালের cost-এর অংশ (দামের অনুপাতে ভাগ), আলাদা খরচ নয়। তাই লাভের হিসাব আসল কেনা দামে হয়।                                                                                                                                                                                                                                                                                      |
| 2026-12-12 | Warehouse keeper আর store manager শুধু order থেকে মাল নেন, দাম দেখেন না; order ছাড়া মাল নিতে cost দেখার অনুমতি লাগে।                                                                                                                                                                                                                                                                                        |
| 2026-12-12 | Document নম্বর পুরো ব্যবসায় একটা ধারায় (`PO-00001`, `GRN-00001`, `SPY-00001`), plan-এর মতো জায়গা অনুযায়ী (`WH-GRN-…`) নয়, আগের ADJ/CNT-এর সাথে মিলিয়ে।                                                                                                                                                                                                                                                       |
| 2026-12-12 | মাল গ্রহণ বাতিল করলে মাল এখনকার গড় cost-এ বের হয়, গড় বদলায় না; পুরনো গড় ফিরিয়ে আনা হয় না।                                                                                                                                                                                                                                                                                                                  |
| 2026-12-12 | শোধের দিন UTC ধরে গোনা (দিন শেষ হলে মেয়াদ পেরোয়); বাংলাদেশ সময়ের সাথে ৬ ঘণ্টার পার্থক্য থাকতে পারে।                                                                                                                                                                                                                                                                                                         |
| 2026-12-12 | Supplier-কে ফেরতে কেউ দাম লেখেন না: bill থেকে হলে সেই bill-এর cost, নইলে আজকের গড় cost। তাই warehouse-এর লোক টাকা না দেখেই ফেরত দিতে পারেন, আর ভুল দামে ফেরতের সুযোগ থাকে না।                                                                                                                                                                                                                              |
| 2026-12-12 | কারখানার মাল যেকোনো stock-এর জায়গায় তোলা যায়; production manager-এর permission শুধু কারখানায়, তাই তিনি কারখানায় তোলেন, warehouse-এ নেওয়া M5-এর transfer দিয়ে।                                                                                                                                                                                                                                              |
| 2026-12-13 | Promotion cashier-এর ছাড় নয়: cashier-এর সীমা promotion বাদ দিয়ে যা থাকে তার ওপর মাপা হয়। একাধিক promotion মিললে সবচেয়ে বেশি %-টা লাগে, যোগ হয় না। এখন শুধু % ছাড়; "একটা কিনলে একটা ফ্রি" ধরনের নয়।                                                                                                                                                                                                          |
| 2026-12-13 | সর্বনিম্ন দামের নিয়ম শুধু বিক্রেতার দেওয়া ছাড়ে খাটে; promotion দাম এর নিচে নামালে সেটা মেনে নেওয়া হয়, কারণ promotion দোকানের নিজের সিদ্ধান্ত।                                                                                                                                                                                                                                                                   |
| 2026-12-13 | সীমার বেশি ছাড়ে অনুমোদন manager-এর username আর ছোট PIN দিয়ে (password নয়), কারণ counter-এ password লেখা নিরাপদ নয় আর দ্রুত হওয়া দরকার। PIN hash করা, ৫ বার ভুলে ১৫ মিনিট বন্ধ।                                                                                                                                                                                                                                |
| 2026-12-13 | Hold করা বিক্রি শুধু সেই browser-এ থাকে (server-এ নয়): একই counter-এ শেষ করা হয়, stock আটকে রাখার দরকার নেই।                                                                                                                                                                                                                                                                                                |
| 2026-12-13 | বিক্রির নম্বর (`INV-`) আর shift-এর নম্বর (`SH-`) আগের মতো পুরো ব্যবসায় একটাই ধারা, দোকান অনুযায়ী আলাদা নয় (আগের "নম্বর global" সিদ্ধান্তের সাথে মিলিয়ে)।                                                                                                                                                                                                                                                          |
| 2026-12-13 | ছাড়ের সীমা role-এ থাকে (% আর টাকা), built-in role-এও owner বদলাতে পারেন; seed শুধু নতুন installation-এ শুরুর মান বসায়, পরে বদলানো মান মোছে না। একজনের কয়েকটা role থাকলে প্রতিটা দিকে সবচেয়ে উদার সীমা ধরা হয়।                                                                                                                                                                                                  |
| 2026-12-13 | বিক্রিতে দাম সবসময় server-এর catalogue থেকে; screen যে মোট দেখিয়েছিল তা না মিললে বিক্রি আটকায় (`PRICE_CHANGED`), যাতে customer-কে বলা দাম আর খাতার দাম আলাদা না হয়।                                                                                                                                                                                                                                        |
| 2026-12-13 | একজনের একসময়ে একটাই খোলা shift; shift ছাড়া বিক্রি হয় না। Drawer-এ যা থাকার কথা = শুরুর cash + cash-এ বিক্রি + রাখা − তোলা।                                                                                                                                                                                                                                                                                   |
| 2026-12-13 | **2FA আর বাধ্যতামূলক নয় (আপনার সিদ্ধান্ত)।** Sign-in-এর পর 2FA চালু করার পাতায় "এখন না" button; বাদ দিলেও সব কাজ করা যায়, আর যে কেউ 2FA বন্ধ করতে পারেন। যিনি 2FA চালু রেখেছেন, সংবেদনশীল কাজে তাঁর session-এ code দেওয়া থাকতে হয়। মনে রাখার মতো: client-কে প্রস্তাবনায় owner আর manager-এর জন্য বাধ্যতামূলক 2FA-র কথা বলা হয়েছিল; এটা তাঁকে জানানো দরকার।                                                             |
| 2026-12-13 | Sign-in পাতা নতুন করে: মাঝখানে একটা card, উপরে ব্যবসার চিহ্ন (Shopify-র sign-in-এর মতো), বড় ঘর, password দেখার চোখ-চিহ্ন (sign-in আর password বদলের পাতায়), Caps Lock চালু থাকলে সতর্কবার্তা, password ভুলে গেলে কী করতে হবে তার এক লাইন।                                                                                                                                                                        |
| 2026-12-13 | সাথে সাথে notification-এর জন্য WebSocket-এর বদলে server-sent events (SSE)। কারণ: notification শুধু server থেকে browser-এ যায়; SSE সাধারণ HTTP, session cookie দিয়েই চলে, Next.js আর Nginx-এর ভেতর দিয়ে আলাদা ব্যবস্থা ছাড়াই যায়, আর browser নিজে থেকে আবার সংযোগ করে। Stream ৫ মিনিট পর বন্ধ হয়ে আবার খোলে, তাতে session বাতিল হলে notification-ও বন্ধ হয়। Notification শুধু ইঙ্গিত; পাতা সবসময় API থেকে আবার পড়ে। |
| 2026-12-13 | নিয়মিত transfer যিনি চাইছেন তাঁর যদি উৎস থেকে approve করার অনুমতি থাকে, চাওয়ার সাথেই approve হয়। কারণ: পাঠানো আর বুঝে নেওয়া দুই আলাদা মানুষ করেন, এটাই transfer-এর মূল নিয়ন্ত্রণ; head office-কে নিজের চাওয়া approve করাতে আরেকজন খুঁজতে হবে না।                                                                                                                                                                   |
| 2026-12-13 | তাৎক্ষণিক transfer শুধু দোকানে যায় (customer যেখানে), তবে যেকোনো stock-এর জায়গা থেকে, যেমন একই market-এর warehouse থেকেও।                                                                                                                                                                                                                                                                                   |
| 2026-12-13 | কম আসা মালের নিষ্পত্তিতে "বাদ দেওয়া" কোনো stock নড়ায় না (মাল আগেই উৎস থেকে বেরিয়ে গেছে); কারণ আর কে করেছেন transfer আর audit log-এ থাকে।                                                                                                                                                                                                                                                                   |
| 2026-12-13 | পরিকল্পনায় "POS থেকে তাৎক্ষণিক transfer" ছিল; POS (M6) এখনো নেই, তাই এখন "অন্য দোকানে খুঁজুন" পাতা থেকে। M6-এ POS-এর ভেতর থেকে এই একই কাজ ডাকা হবে।                                                                                                                                                                                                                                                            |
| 2026-12-13 | Customer পুরো ব্যবসার, দোকানের নয়: Store 1-এ যোগ করা customer Store 2-এও পাওয়া যায়, বাকির খাতাও একটাই। বাকিতে বিক্রি আর আদায়ের অনুমতি দোকান ধরে।                                                                                                                                                                                                                                                             |
| 2026-12-13 | Cashier-ও বাকিতে বিক্রি করতে পারেন (built-in role-এ), কারণ এই দোকানে বাকি রোজকার কাজ আর customer counter-এই থাকেন। চাইলে owner বাকি ছাড়া একটা নতুন role বানিয়ে দিতে পারেন।                                                                                                                                                                                                                                 |
| 2026-12-13 | বাকির চেয়ে বেশি আদায় নেওয়া যায় না (অগ্রিম জমা এখন নেই)। দরকার হলে পরে "অগ্রিম" যোগ করা যাবে। বাকির সীমা (credit limit) M8-এ wholesale-এর সাথে।                                                                                                                                                                                                                                                             |
| 2026-12-13 | Cash-এ আদায় নিতে নিজের খোলা shift লাগে, যাতে drawer-এর হিসাব মেলে; bKash, bank ইত্যাদিতে লাগে না (যেমন accountant অফিস থেকে নেন)।                                                                                                                                                                                                                                                                         |
| 2026-12-13 | Customer-এর phone নম্বর encrypt করে রাখা, খোঁজা keyed hash আর শেষ ৪ সংখ্যা দিয়ে; নাম দিয়ে সাধারণভাবে খোঁজা যায় (নাম encrypt নয়)।                                                                                                                                                                                                                                                                             |
| 2026-12-13 | বাকির তাগাদা WhatsApp-এর বদলে SMS-এ (আপনার সিদ্ধান্ত)। চারটা বাংলাদেশি gateway (BulkSMSBD, smsgat.com, Alpha SMS, Automas), masking ও non-masking দুটোই; code আর template editor lovera থেকে নেওয়া। পরিকল্পনার "বাইরের service-এ data পাঠানো" নিয়মের সিদ্ধান্ত এটা: customer-এর নম্বর আর লেখা বাছাই করা gateway-এ যায়।                                                                                          |
| 2026-12-13 | SMS নিজে থেকে যায় শুধু বিক্রিতে customer বাছাই থাকলে আর বাকি আদায়ের পর; "বিক্রির পর ধন্যবাদ" শুরুতে বন্ধ (প্রতিটা বিক্রিতে খরচ), "বাকিতে কেনা" আর "বাকি আদায়" চালু। শুরুর লেখা English, কারণ Bangla-য় প্রতি SMS ৭০ অক্ষর ধরে আর খরচ দ্বিগুণ হয়; চাইলে বদলানো যায়।                                                                                                                                                         |
| 2026-12-13 | SMS নতুন install-এ বন্ধ আর test mode চালু থাকে, যাতে key বসানোর সময় ভুলে কাউকে SMS না যায়।                                                                                                                                                                                                                                                                                                                   |
| 2026-12-13 | POS-এ cash-এর ঘরে বিলের চেয়ে বেশি লিখলে (যেমন বিল ৳1,250, লেখা ১৫০০) সেটাকে customer-এর হাতে দেওয়া টাকা ধরা হয়: বিলে ৳1,250, ফেরত ৳250, ঘরের নিচে লেখা দেখায়। আগে এতে "বেশি টাকা" বলে বিক্রি আটকে যেত। শুধু cash-এ এমন হয়; card বা bKash-এ বেশি দিলে আগের মতোই আটকায়।                                                                                                                                       |
| 2026-12-13 | ফেরতের দাম = লাইনটা আসলে কত টাকায় বিক্রি হয়েছিল, bill-এর ছাড় দামের অনুপাতে লাইনে ভাগ করে। আজকের দাম বা তালিকার দাম নয়, যাতে customer যা দিয়েছিলেন তার বেশি ফেরত না পান।                                                                                                                                                                                                                                    |
| 2026-12-13 | বদল = ফেরত + নতুন বিক্রি, মাঝখানে "বদলের slip"। একসাথে না করে দুই ধাপে রাখা হয়েছে, কারণ এতে slip অন্য দিনও চলে আর কিছু হারায় না; slip-এর অব্যবহৃত টাকা থেকে যায়। Slip-এর বাকি টাকা পরে নগদে ফেরত দেওয়ার উপায় এখনো নেই।                                                                                                                                                                                          |
| 2026-12-13 | যেকোনো দোকানে ফেরত নেওয়া যায় (একই বাজার)। মাল যে দোকানে আসে সেখানের stock-এ ওঠে।                                                                                                                                                                                                                                                                                                                         |
| 2026-12-13 | বিক্রি void শুধু shift খোলা থাকতে (ভুল ধরার জন্য); পরে হলে ফেরত। একবার ফেরত হয়ে গেলে void নয়। ফেরত নিজে void হয় না এখন; ভুল ফেরত হলে নতুন বিক্রি করতে হবে।                                                                                                                                                                                                                                                       |
| 2026-12-13 | Customer merge-এ খাতা বদলানো হয় না: পুরনো record-এ balance বাদ, নতুনটায় যোগ, দুটো লাইন। পুরনো record-এর আদায়গুলো তার নিজের পাতায় থাকে (append-only টেবিল); কেনাকাটা নতুনটায় সরে আসে।                                                                                                                                                                                                                           |
| 2026-12-13 | Wholesale দাম customer ধরে, আলাদা screen নয়: customer "Wholesale" হলে POS-এ নিজে থেকেই wholesale দাম। এক বিক্রির পথ থাকায় shift, cash, বাকি, ফেরত সব আগের মতোই কাজ করে।                                                                                                                                                                                                                                   |
| 2026-12-13 | Wholesale বিক্রিতে promotion লাগে না (promotion খুচরা offer); wholesale-এর নিজের দাম আর ধাপ আছে।                                                                                                                                                                                                                                                                                                           |
| 2026-12-13 | সর্বনিম্ন দাম wholesale-এও মানা হয়, তবে তালিকার দাম ধরে: wholesale দাম নিজেই সর্বনিম্নের নিচে হলে সেই দামে বিক্রিতে PIN লাগে না, তার নিচে হাতে বা ছাড়ে নামালে লাগে।                                                                                                                                                                                                                                           |
| 2026-12-13 | বাকির সীমা ঠিক করে head office (`credit.limit`); সীমা পার হলে store manager নিজেই বিক্রি করতে পারেন বা PIN দিয়ে cashier-কে অনুমতি দেন (`credit.over_limit`)। সীমা খুচরা customer-এও দেওয়া যায়।                                                                                                                                                                                                              |
| 2026-12-13 | বাকির বয়স: আদায় সবসময় সবচেয়ে পুরনো বাকি থেকে কাটে (FIFO)। Merge হওয়া বাকির তারিখ merge-এর দিন ধরা হয়।                                                                                                                                                                                                                                                                                                     |
| 2026-12-13 | Warehouse-এও shift খোলা যায়, যাতে warehouse থেকে wholesale বিক্রি POS দিয়ে হয়। Built-in "Warehouse keeper" role-এ বিক্রির অনুমতি দেওয়া হয়নি; head office বা যাঁকে owner অনুমতি দেবেন তিনি বিক্রি করবেন।                                                                                                                                                                                                        |
| 2026-12-13 | পুরনো বিক্রির `list_price` = বিক্রির দাম ধরা হয়েছে (তখন সব খুচরা, হাতে দাম ছিল না); migration-এ শুধু একবার append-only trigger থামিয়ে ভরা হয়েছে।                                                                                                                                                                                                                                                               |
| 2026-12-13 | Chart-এর জন্য Recharts (আপনার কথায় library)। বেশিরভাগ chart এক রঙের; দোকান, payment, product-এর তুলনা পাশাপাশি bar-এ, pie/donut নয় (কাছাকাছি সংখ্যা bar-এ ভালো পড়া যায়)।                                                                                                                                                                                                                                    |
| 2026-12-13 | Report-এ "বিক্রি" মানে customer যা দিয়েছেন (সব ছাড় বাদে); "মোট" মানে তার থেকে ফেরত বাদ। ফেরত যেদিন আসে সেদিনের হিসাবে কাটে। লাভ = মোট − বিক্রি হওয়া মালের cost + ফেরত আসা মালের cost। কোনো মালের cost না থাকলে লাভ "—" দেখায়, ভুল সংখ্যা নয়।                                                                                                                                                                 |
| 2026-12-13 | তুলনা সবসময় ঠিক আগের সমান দিনের সাথে (৭ দিনের report হলে তার আগের ৭ দিন)।                                                                                                                                                                                                                                                                                                                                 |
| 2026-12-13 | দৈনিক cash-এ দিন মানে shift যেদিন খোলা হয়েছে। খোলা shift-এর cash "থাকার কথা"-য় ধরা হয়, কিন্তু গোনা আর পার্থক্যে শুধু বন্ধ shift।                                                                                                                                                                                                                                                                                |
| 2026-12-13 | Audit log CSV-তে সর্বোচ্চ ৫০,০০০ লাইন (filter দিয়ে কমানো যায়); নামানোটা নিজেও audit log-এ ওঠে। Import & export-এর ইতিহাসে নয়, কারণ ওটা spreadsheet-এর জন্য।                                                                                                                                                                                                                                                 |
| 2026-12-13 | Production-এ Docker Compose: PostgreSQL, migrate, API, web, Caddy এক server-এ। HTTPS Caddy দিয়ে; Nginx আগে থেকে থাকলে Caddy বাদ। Cloudflare শুরুতে শুধু DNS (proxy বন্ধ), যাতে visitor-এর আসল ঠিকানা থাকে।                                                                                                                                                                                                    |
| 2026-12-13 | Database-এ দুই user: migration-এর জন্য owner, API-র জন্য row পড়া-লেখার user। API audit log TRUNCATE বা table বদলাতে পারে না।                                                                                                                                                                                                                                                                                |
| 2026-12-13 | Backup প্রতি রাত ৩:৩০-এ (stock মেলানোর পরে), ১৪ দিন রাখা; অন্য জায়গায় copy করা বাধ্যতামূলক, কোথায় সেটা client-এর সাথে ঠিক হবে।                                                                                                                                                                                                                                                                               |
| 2026-12-13 | এক internet ঠিকানা থেকে মিনিটে ১২০০ request (আগে ৩০০), কারণ তিন দোকান একই connection-এ থাকতে পারে।                                                                                                                                                                                                                                                                                                       |
| 2026-12-13 | কোনো customer-এর নামে দেওয়া বদলের slip শুধু সেই customer-এর বিক্রিতে চলে; walk-in customer-এর slip যার হাতে তার।                                                                                                                                                                                                                                                                                            |
| 2026-12-13 | বাকির তাগাদার লেখা বদলাতে পারেন শুধু `sms.manage`-ধারী; অন্যরা template পাঠান। এক customer-কে ১২ ঘণ্টায় একবার।                                                                                                                                                                                                                                                                                               |
| 2026-12-13 | Cost/লাভ দেখা, supplier payment আর stock-এর মূল্য পুরো ব্যবসার অনুমতি চায়, এক দোকানের নয়।                                                                                                                                                                                                                                                                                                                     |
| 2026-12-13 | Customer আর supplier-এর পুরনো বাকি Excel থেকে আনা যায়; একই phone-এর customer দুবার নয়।                                                                                                                                                                                                                                                                                                                     |

## Server-এ তোলার সময় মনে রাখতে হবে (M10)

- SMS gateway-এর key server-এর `.env`-এ নয়, SMS › Settings থেকে দেওয়া হয় আর `DATA_ENCRYPTION_KEY` দিয়ে encrypt হয়ে database-এ থাকে। Server থেকে gateway-এর ঠিকানায় (bulksmsbd.net, client.smsgat.com, api.sms.net.bd, api.automas.com.bd) বাইরে যাওয়ার পথ খোলা থাকতে হবে; কোনো gateway IP whitelist চাইলে server-এর IP দিতে হবে।

- `DATA_ENCRYPTION_KEY` নিজে বানাতে হবে (`openssl rand -base64 32`), আর backup-এর সাথে নিরাপদে আলাদা করে রাখতে হবে। হারালে customer-দের phone নম্বর আর পড়া যাবে না; কখনো বদলানো যাবে না (আগে নতুন key দিয়ে আবার encrypt করার কাজ না লিখে)।

- Nginx `/api`-কে সরাসরি API-তে পাঠাবে আর `X-Forwarded-For` বসাবে, না হলে rate limit সব user-কে এক ঠিকানা হিসেবে গুনবে।
- Application-এর database user-এর `audit_logs`-এ `TRUNCATE`-এর অধিকার থাকবে না (trigger শুধু UPDATE আর DELETE আটকায়)।
- `SEED_OWNER_PASSWORD` নিজের শক্ত password দিয়ে বসাতে হবে; `SEED_DEMO_USERS` বসানো যাবে না।
- `MFA_ENCRYPTION_KEY` নিজে বানাতে হবে (`openssl rand -base64 32`) আর নিরাপদে রাখতে হবে। হারালে সবাইকে আবার 2FA চালু করতে হবে; `.env.example`-এর মানটা কখনো ব্যবহার করা যাবে না।
- `MEDIA_DIR` web root-এর বাইরের একটা folder-এ, আর সেটা প্রতিদিনের backup-এ থাকতে হবে (database-এর সাথে মিলিয়ে)।
- Nginx-এ `/api`-র জন্য `client_max_body_size 260m` আর upload-এর timeout বাড়াতে হবে, না হলে বড় video আটকে যাবে।
- Background job-এর queue একই database-এর `pgboss` schema-তে থাকে, database-এর backup-এ এটাও যায়। `JOBS_TIMEZONE` দোকানের সময় (default Asia/Dhaka)। একাধিক API process চালালে সবগুলোতে `JOBS_ENABLED=true` রাখা যায়, job একবারই চলে।
- Transfer-এর notification (`/api/v1/stock-transfers/events`) একটা খোলা HTTP stream: Nginx-এ এই পথের জন্য `proxy_buffering off` আর `proxy_read_timeout` অন্তত ৬০ সেকেন্ড দিতে হবে। Notification এখন একটা API process-এর memory-তে; একাধিক API process চালালে PostgreSQL LISTEN/NOTIFY দিয়ে ভাগ করতে হবে।

## বাকি সিদ্ধান্ত

- Staging আর production কোন VPS-এ হবে

## Client-এর কাছ থেকে এখনো জানা বাকি

- প্রতি দোকানে কয়টা counter আর কতজন staff
- কারখানা নিজেদের কি না, কাঁচামালের হিসাব software-এ রাখবেন কি না
- Wholesale-এর দাম নির্দিষ্ট তালিকা থেকে, নাকি প্রতিবার আলাদা
- Phase 1 কবে চালু চান
- Wholesale-এ ডজন বা carton হিসেবে বিক্রি হয় কি না (pack feature লাগবে কি না)
- কোনো bag-এ (যেমন trolley/luggage) warranty দেন কি না
- দিন শেষের হিসাব SMS-এ চান, নাকি software-এর notification যথেষ্ট
