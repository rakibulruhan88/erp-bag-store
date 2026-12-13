# NexaStore admin বনাম আমাদের system

**দেখা হয়েছে:** 2026-12-12, `zara.nexastorebd.com/admin` (একটা কাপড়ের দোকানের demo/চালু account, owner হিসেবে login করা)।
**কীভাবে:** শুধু দেখা। কোনো কিছু save, delete, পাঠানো বা shift বন্ধ করা হয়নি। এই file-এ ওদের কোনো customer বা staff-এর তথ্য রাখা হয়নি।

অবস্থা বোঝার চিহ্ন: **আছে** = আমাদের system-এ তৈরি; **M4 … M10** = Phase 1-এর plan-এ আছে, ওই milestone-এ হবে; **Phase 2/3** = প্রস্তাবনায় পরের ধাপে; **নেই** = কোথাও নেই।

---

## ১. এক নজরে

**NexaStore কী:** একটা দোকানের জন্য বানানো SaaS (মাসিক ভাড়া, ৳২,৪৯০ "Business" plan)। একসাথে online store, POS, Facebook/WhatsApp chat আর AI উত্তর, courier, marketing, আর পুরো double-entry হিসাব। কাপড়, মুদি, electronics, cosmetics সব ধরনের দোকানের জন্য সাজানো।

**সবচেয়ে বড় পার্থক্য: ওদের branch বা store নেই।**

- পুরো admin ঘুরে কোথাও দোকান বা location বেছে নেওয়ার জায়গা পাইনি। Inventory-তে stock একটাই সংখ্যা; POS-এ শুধু একাধিক counter (terminal) আছে।
- মানে এক দোকানে কয়েকটা counter চালানো যায়, কিন্তু ৩টা দোকান আর একটা warehouse আলাদা stock নিয়ে চালানো যায় না।
- আমাদের client-এর মূল চাহিদা ঠিক এটাই: পাশের দোকানে bag আছে কি না দেখা আর সাথে সাথে transfer। এটা NexaStore দিয়ে হবে না।

**ওদের যা বেশি:** online store ও courier, chat inbox ও AI, marketing, পুরো হিসাব (accounts), packs/units, warranty ও serial, আর অনেক ছোট ছোট সুবিধা (নিচে বিস্তারিত)।

**আমাদের যা বেশি:** একাধিক দোকান ও warehouse, transfer, কারখানা, নিরাপত্তা (2FA বাধ্যতামূলক, চার চোখের approval), একসাথে অনেক বিক্রিতেও নির্ভুল stock-এর খাতা, পরিষ্কার audit log।

---

## ২. ওদের পুরো menu

| ভাগ                | পাতা                                                                                                                                            |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Dashboard          | Overview, Sales Report, Analytics                                                                                                               |
| Orders             | All Orders, Incomplete Checkouts, Order Queue, Shipments, Courier Payments, Dispatch Review, Refunds & Returns, Blocklist, Warranty Lookup      |
| Catalog            | Products, Add Product, Inventory, To Restock, Purchases, Categories, Brands, Units & Options, Print Labels, Import/Export, Reviews, Product Q&A |
| Customers          | Customers                                                                                                                                       |
| Inbox & AI         | Inbox, AI Knowledge, Teach the AI, Chat Report, Contact Form                                                                                    |
| Marketing          | Discounts, Messages, Gift Cards, Loyalty & Referrals, Landing Pages, Performance                                                                |
| Point of Sale      | Checkout, Shift history, Terminals & Payments                                                                                                   |
| হিসাব (সহজ)        | আজকের হিসাব, খরচ, আয়, ক্যাশ ও ব্যাংক, বাকির খাতা, পাওনা ও দেনা, রিপোর্ট, ভ্যাট                                                                      |
| Finance Accountant | Dashboard, Expenses, Courier Settlements, Receivables, Customer Credit, Wallet Transfers, Owner Capital, VAT, Manual Income, Approvals          |
| Books              | Journal Entries, Reconciliation, Inventory Adjustments, Full Reports                                                                            |
| Setup              | Chart of Accounts, Fiscal Periods, Suppliers, Failed Jobs, Guide                                                                                |
| Storefront         | Customizer, Blog Posts, Media Library, Search Insights, Domain                                                                                  |
| Settings           | General, Online Store, Storefront & Brand, Policies & Legal, Shipping & Couriers, Payments & POS, Accounts, Integrations, Notifications         |
| Team               | Admins, Roles, API Keys, Audit Logs                                                                                                             |
| Account            | Plan & Billing, Plan Usage, Support, My account                                                                                                 |

উপরের bar-এ: POS, Manual order, Add product, Orders-এর shortcut; ⌘K দিয়ে খোঁজা; notification আর message।

---

## ৩. ভাগ ধরে বিস্তারিত তুলনা

### ৩.১ Product ও catalog

| Feature                                                                | NexaStore                                        | আমাদের                                      | Bag business-এ দরকার?                                                     |
| ---------------------------------------------------------------------- | ------------------------------------------------ | ------------------------------------------- | ------------------------------------------------------------------------- |
| Product, variant (৩টা option পর্যন্ত)                                    | আছে                                              | আছে (Color, Size, Material)                 | হ্যাঁ                                                                       |
| প্রতিটা variant-এর নিজের দাম, cost, wholesale, SKU, barcode             | আছে                                              | আছে                                         | হ্যাঁ                                                                       |
| ছবি (৮টা), library থেকে বাছা                                           | আছে, video নেই                                   | আছে, video-সহ                               | হ্যাঁ                                                                       |
| Category ও sub-category, brand                                         | আছে; brand merge আছে                             | আছে; merge নেই                              | merge ছোট কাজ, ভালো                                                       |
| "Was price" (কাটা দাম)                                                 | আছে                                              | নেই                                         | Online না থাকলে কম দরকার; label-এ কাটা দাম ছাপার জন্য কাজে লাগে            |
| **Cashier-এর সর্বনিম্ন দাম ("Last price")**                              | আছে: cashier এর নিচে বেচতে পারে না, manager পারে | নেই (M6-এ discount সীমা আর manager PIN আছে) | **হ্যাঁ**, দরদামের দোকানে খুব কাজের                                          |
| Wholesale দাম + "কত পিস থেকে"                                          | আছে, এক ধাপ                                      | M8 (ধাপে ধাপে দাম)                          | হ্যাঁ                                                                       |
| Packs (box, dozen, carton)                                             | আছে: stock পিসে, pack বেচলে তার মাপ কমে          | নেই                                         | **Wholesale-এ সম্ভবত হ্যাঁ** (ডজন/carton); client-কে জিজ্ঞেস করতে হবে         |
| kg, litre, metre-এ বিক্রি, দশমিক পরিমাণ                                 | আছে                                              | নেই (শুধু পিস)                                | Bag-এ না; কারখানার কাঁচামালে (Phase 2) লাগবে                               |
| Product পাতায় প্রতি পিসে লাভ আর margin সাথে সাথে                        | আছে                                              | নেই                                         | হ্যাঁ, ছোট কাজ                                                              |
| Product পাতায় কেনার ইতিহাস আর stock-এর ইতিহাস                          | আছে                                              | stock card আছে; কেনার ইতিহাস M4             | হ্যাঁ                                                                       |
| Product পাতা থেকে stock বদলানো (adjustment হিসেবে লেখা হয়)             | আছে                                              | ইচ্ছা করে নেই; adjustment আলাদা, approval সহ | না, আমাদের নিয়মই নিরাপদ                                                   |
| Warranty আর serial/IMEI                                                | আছে                                              | নেই                                         | সাধারণত না; trolley/luggage-এ warranty দিলে লাগতে পারে (client-কে জিজ্ঞেস) |
| Badge ("Eid Special"), featured                                        | আছে                                              | নেই                                         | Online store ছাড়া না                                                      |
| SEO, chat-assistant-এর উত্তর                                            | আছে                                              | নেই                                         | না (online নেই)                                                           |
| Product তালিকায় filter: low stock, hidden, **cost নেই**, সম্প্রতি বদলানো | আছে                                              | আংশিক                                       | "cost নেই" filter ছোট কিন্তু দরকারি                                         |
| Product লেখা paste করে নিজে ভরা (Bangla/English)                       | আছে                                              | নেই                                         | না                                                                        |
| Units & Options-এ দোকানের ধরন অনুযায়ী তৈরি তালিকা                       | আছে                                              | নেই                                         | না (আমাদের একটাই ধরন)                                                     |
| Reviews, Product Q&A                                                   | আছে                                              | নেই                                         | না (online নেই)                                                           |

### ৩.২ Barcode label

| Feature                                                 | NexaStore | আমাদের                  | দরকার?                                         |
| ------------------------------------------------------- | --------- | ----------------------- | ---------------------------------------------- |
| মাপ: 50×30, 40×20, 62×29 (Brother), A4 30-up, নিজের মাপ | আছে       | 38×25, 50×25, A4 sheet  | মাপ যোগ করা সহজ; printer কেনার পর ঠিক হবে      |
| কয়টা ছাপবে: হাতে, বা **এখনকার stock যত**                | আছে       | শুধু হাতে                 | **হ্যাঁ**, শুরুর সময় সব মালে label লাগাতে খুব কাজের |
| Label-এ কাটা দাম, দোকানের নাম                           | আছে       | নাম, variant, দাম, SKU  | দোকানের নাম ভালো সংযোজন                        |
| কেনার bill থেকে সরাসরি label                            | আছে       | নেই (M4-এ যোগ করা উচিত) | **হ্যাঁ**                                        |
| Pack-এর label                                           | আছে       | নেই                     | Pack নিলে লাগবে                                |

### ৩.৩ Import ও export

| Feature                                           | NexaStore            | আমাদের                      | দরকার?                                       |
| ------------------------------------------------- | -------------------- | --------------------------- | -------------------------------------------- |
| Excel template, Bangla নির্দেশনা                   | আছে, ৪ ধরনের দোকানের | আছে, একটা                   | যথেষ্ট                                        |
| শুধু নতুন product তোলা                               | আছে                  | আছে                         | হ্যাঁ                                          |
| **আগের product বদলানো (update), add+update**      | আছে                  | নেই                         | **হ্যাঁ**, দাম একসাথে বদলাতে                   |
| **Stock count sheet export করে, গুনে, আবার তোলা**  | আছে                  | নেই (M3 ভাগ ২-এ count আসছে) | **হ্যাঁ**                                      |
| Export: পুরো catalogue, দামের তালিকা, Excel বা CSV | আছে                  | নেই                         | হ্যাঁ, wholesale customer-কে দামের তালিকা দিতে |
| Import/export-এর ইতিহাস                           | আছে                  | নেই                         | ভালো, ছোট                                    |
| সীমা                                              | 10 MB, ১০,০০০ row    | 2 MB, ১০,০০০ row            | ঠিক আছে                                      |

### ৩.৪ Stock

| Feature                                                                                                         | NexaStore                               | আমাদের                         | দরকার?                                                    |
| --------------------------------------------------------------------------------------------------------------- | --------------------------------------- | ------------------------------ | --------------------------------------------------------- |
| একাধিক দোকান/warehouse-এর আলাদা stock                                                                           | **নেই**                                 | **আছে**                        | মূল চাহিদা                                                 |
| অন্য দোকানে কয়টা আছে দেখা                                                                                        | নেই                                     | আছে                            | মূল চাহিদা                                                 |
| Transfer, তাৎক্ষণিক transfer                                                                                     | নেই                                     | M5                             | মূল চাহিদা                                                 |
| Stock-এর মূল্য cost-এ আর বিক্রয় দামে, সব বিক্রি হলে লাভ, category অনুযায়ী                                            | আছে                                     | M9                             | **হ্যাঁ**, owner-এর খুব পছন্দের সংখ্যা; আগে আনা যায়            |
| Out of stock / কম stock তালিকা                                                                                  | আছে                                     | আছে                            | হ্যাঁ                                                       |
| **To Restock:** গত ৩০ দিনে কত বিক্রি, শেষ কবে কেনা, supplier ধরে, purchase draft, Excel, **"Copy for WhatsApp"** | আছে                                     | নেই                            | **হ্যাঁ**, supplier-কে WhatsApp-এ order পাঠানো এদেশে সাধারণ |
| Adjustment (ক্ষতি, হারানো, গুনে কম)                                                                               | আছে, সরাসরি post, expense account-এ যায় | আছে, **চার চোখের approval** সহ | আমাদেরটা নিরাপদ; হিসাবের অংশ Phase 2                      |
| "গুনতে কম পড়েছে"-র কারণ                                                                                          | আছে                                     | আছে                            | —                                                         |
| Concurrency-তে stock ঋণাত্মক না হওয়ার প্রমাণ                                                                      | জানা নেই                                | আছে, test-সহ                   | —                                                         |

### ৩.৫ কেনা ও supplier

| Feature                                                                                  | NexaStore             | আমাদের                      | দরকার?                                        |
| ---------------------------------------------------------------------------------------- | --------------------- | --------------------------- | --------------------------------------------- |
| Supplier, খোলা bill, মোট দেনা, **মেয়াদ পেরোনো দেনা**                                     | আছে                   | M4                          | হ্যাঁ                                           |
| Purchase bill: supplier-এর bill নম্বর, তারিখ, scan করে যোগ, supplier-এর ছাড়, এখন কত দিলাম | আছে                   | M4                          | হ্যাঁ, সব নিতে হবে                              |
| **পরিবহন খরচ**                                                                           | আছে, খরচ হিসেবে লেখে  | নেই                         | হ্যাঁ; cost-এর সাথে যোগ হবে কি না সিদ্ধান্ত লাগবে |
| Bill-এ আগের ও পরের গড় cost দেখানো                                                        | আছে                   | আমাদের খাতায় আছে, screen M4 | হ্যাঁ                                           |
| Supplier-কে ফেরত                                                                         | আছে                   | M4                          | হ্যাঁ                                           |
| Bill void (আগে payment void করতে হয়)                                                     | আছে                   | M4-এ একই নিয়ম রাখা উচিত     | হ্যাঁ                                           |
| মাল নয় এমন bill (ভাড়া, মেরামত) supplier-এর নামে                                          | আছে                   | Phase 2 (accounts)          | Phase 2                                       |
| Purchase order, আংশিক GRN                                                                | **নেই** (সরাসরি bill) | M4                          | কারখানা আর বড় supplier-এর জন্য আমাদেরটা ভালো   |
| কারখানা থেকে তৈরি মাল তোলা                                                               | নেই                   | M4                          | মূল চাহিদা                                     |

### ৩.৬ POS (খুচরা বিক্রি)

| Feature                                                                           | NexaStore                     | আমাদের                          | দরকার?                                     |
| --------------------------------------------------------------------------------- | ----------------------------- | ------------------------------- | ------------------------------------------ |
| Product grid ছবিসহ, category chip, scan (F2), খোঁজা (⌘K)                           | আছে                           | M6                              | হ্যাঁ                                        |
| Walk-in বা নিবন্ধিত customer                                                       | আছে                           | M6/M7                           | হ্যাঁ                                        |
| Bill-এ ছাড়: ৫%, ১০%, টাকায়, **রাউন্ড ফিগার**                                       | আছে                           | M6 (item ও bill)                | রাউন্ড ফিগার বোতামটা নেওয়ার মতো             |
| **Role অনুযায়ী ছাড়ের সীমা: % আর সর্বোচ্চ টাকা দুটোই** (cashier ১০%, সর্বোচ্চ ৳৫০০)      | আছে                           | M6-এ সীমা আছে, টাকার সর্বোচ্চ নেই | **হ্যাঁ**, দুটো মিলিয়ে নিতে হবে               |
| ভাগ করে payment (cash + card)                                                     | আছে                           | M6                              | হ্যাঁ                                        |
| Cash in/out, বাকি আদায় POS থেকে                                                   | আছে                           | M6/M7                           | হ্যাঁ                                        |
| Shift খোলা-বন্ধ: কত থাকার কথা, কত গোনা হলো, কম/বেশি, manager approval, CSV         | আছে                           | M6                              | হ্যাঁ                                        |
| **দিন শেষের হিসাব owner-এর কাছে** (বিক্রি, লাভ, cash-এর পার্থক্য) bell-এ, SMS, email | আছে                           | নেই                             | **হ্যাঁ**, owner বাসায় বসে দেখবেন            |
| **Cash কম/বেশি নির্দিষ্ট টাকার বেশি হলে সতর্কবার্তা**                                 | আছে                           | নেই                             | **হ্যাঁ**                                    |
| Receipt-এর ভাষা আলাদা, Till-এর ভাষা আলাদা                                         | আছে                           | M6 (setting-এ আছে plan-এ)       | হ্যাঁ                                        |
| **Receipt-এর শেষ লাইন** ("বিক্রিত মাল ৭ দিনের মধ্যে বদলানো যাবে")                   | আছে                           | নেই                             | **হ্যাঁ**, ছোট কাজ                           |
| **ফেরতের সময়সীমা:** N দিনের মধ্যে cashier, পরে শুধু manager, কারণসহ                  | আছে                           | M7-এ নিয়ম নেই                   | **হ্যাঁ**                                    |
| Receipt WhatsApp-এ link, SMS-এ                                                    | আছে                           | নেই                             | WhatsApp link বিনা খরচে, ভালো; SMS Phase 2 |
| Phone-এ POS (phone till)                                                          | আছে                           | Phase 3 (mobile app)            | পরে                                        |
| একাধিক terminal, প্রতিটার নিজের cash account                                       | আছে                           | M6 (register)                   | হ্যাঁ                                        |
| Offline-এ শেষ কয়টা মাল counter-এর জন্য রাখা                                        | আছে (online order-এর বিপরীতে) | নেই                             | না (online নেই)                            |
| Hold ও resume                                                                     | দেখিনি                        | M6                              | হ্যাঁ                                        |
| অন্য দোকানে আছে কি না POS থেকে দেখে request                                        | নেই                           | M6/M5                           | মূল চাহিদা                                  |

### ৩.৭ Customer, বাকি, ফেরত

| Feature                                              | NexaStore | আমাদের | দরকার?                                          |
| ---------------------------------------------------- | --------- | ------ | ----------------------------------------------- |
| Customer তালিকা, বাকি, order যুক্ত করা                 | আছে       | M7     | হ্যাঁ                                             |
| **প্রতি customer-এর দামের তালিকা: খুচরা বা wholesale** | আছে       | M8     | হ্যাঁ                                             |
| **একই customer দুবার থাকলে merge**                    | আছে       | নেই    | হ্যাঁ, ছোট                                        |
| **বাকির খাতা থেকে WhatsApp-এ তাগাদা**                | আছে       | নেই    | **হ্যাঁ**, `wa.me` link দিয়ে বিনা খরচে করা যায়    |
| বাকির বয়স (কত দিনের)                                 | আছে       | M8     | হ্যাঁ                                             |
| Refund আর return আলাদা tab                           | আছে       | M7     | হ্যাঁ                                             |
| SMS/email-এর অনুমতি (opt-in)                          | আছে       | নেই    | SMS এলে লাগবে (Phase 2)                         |
| Loyalty, referral, gift card                         | আছে       | নেই    | Client loyalty বাদ দিয়েছেন; gift card দরকার নেই |

### ৩.৮ Dashboard ও report

| Feature                                                                                          | NexaStore | আমাদের     | দরকার?                                              |
| ------------------------------------------------------------------------------------------------ | --------- | ---------- | --------------------------------------------------- |
| আজকের বিক্রি, order, catalog, কম stock, সাম্প্রতিক লেনদেন                                           | আছে       | M9         | হ্যাঁ                                                 |
| বিক্রির report: তারিখ, channel, payment method, সবচেয়ে বেশি বিক্রি                                 | আছে       | M9         | হ্যাঁ, সাথে **দোকান অনুযায়ী** (ওদের নেই)               |
| Analytics: ৭/৩০/৯০ দিনের ধারা, বারবার কেনা customer, চলে যাওয়া customer                          | আছে       | নেই        | পরে, ভালো সংযোজন                                    |
| **"In short" লেখা:** "এই মাসে লাভ এত, গত মাসের চেয়ে এত বেশি, supplier-এর এত দেনা মেয়াদ পেরিয়েছে" | আছে       | নেই        | **হ্যাঁ**, owner-এর জন্য সবচেয়ে কাজের, M9-এ নেওয়া উচিত |
| **সতর্কবার্তা: cost-এর নিচে বিক্রি হয়েছে এমন মাল**                                                  | আছে       | নেই        | **হ্যাঁ**                                             |
| আগের মাস বা গত বছরের একই সময়ের সাথে তুলনা                                                         | আছে       | নেই        | হ্যাঁ, M9                                             |
| CSV, PDF                                                                                         | আছে       | M9-এ Excel | হ্যাঁ                                                 |

### ৩.৯ হিসাব (accounts) — ওদের সবচেয়ে শক্ত অংশ

ওরা একই হিসাব দুই রূপে দেখায়:

- **হিসাব (সহজ):** দোকানদারের ভাষায়, Bangla-English পাশাপাশি। আজকের হিসাব, খরচ, আয়, ক্যাশ ও ব্যাংক, বাকির খাতা, পাওনা ও দেনা, রিপোর্ট।
- **Finance Accountant আর Books:** পেছনে পুরো double-entry: chart of accounts (কোড ১০০০–৫৭০০), journal entry, প্রতিটা shift বন্ধ, adjustment, ফেরত নিজে থেকে journal হয়ে যায়। Balance sheet, cash flow, ratio, fiscal period বন্ধ করে lock, bank/wallet statement-এর সাথে মেলানো, টাকা বের হওয়ার approval queue।

| Feature                                                                            | NexaStore | আমাদের                           | দরকার?                           |
| ---------------------------------------------------------------------------------- | --------- | -------------------------------- | -------------------------------- |
| খরচ (ভাড়া, বেতন, বিদ্যুৎ, পরিবহন, চা-নাস্তা, মেরামত, বিজ্ঞাপন), কোন account থেকে দেওয়া | আছে       | Phase 2                          | হ্যাঁ                              |
| বিক্রি ছাড়া অন্য আয়                                                                  | আছে       | Phase 2                          | হ্যাঁ                              |
| Cash, ব্যাংক, bKash/Nagad account আর তাদের মধ্যে টাকা সরানো (fee-সহ)                 | আছে       | Phase 2                          | হ্যাঁ                              |
| **মালিক টাকা দিলেন/নিলেন** (লাভ-ক্ষতিতে পড়ে না)                                     | আছে       | Phase 2                          | **হ্যাঁ**, এদেশের দোকানে খুব সাধারণ |
| লাভ-ক্ষতি, balance sheet, cash flow, ratio                                          | আছে       | Phase 2 (M9-এ শুধু মোট লাভ)        | হ্যাঁ                              |
| মাস বন্ধ করে lock                                                                   | আছে       | নেই                              | হ্যাঁ, accounts এলে                |
| টাকা বের হওয়ার approval                                                            | আছে       | নেই (আমাদের stock-এ চার চোখ আছে) | হ্যাঁ                              |
| Bank statement মেলানো                                                              | আছে       | নেই                              | পরে                              |
| Module-এর ভেতরে Bangla guide পাতা                                                  | আছে       | নেই                              | হ্যাঁ, user guide (M10)-এর সাথে    |
| VAT                                                                                | আছে       | **বাদ** (client-এর সিদ্ধান্ত)      | না                               |

**আমার মত:** Phase 2-এর accounts ওদের মতোই বানানো উচিত: উপরে সহজ Bangla screen, পেছনে double-entry খাতা। আমাদের stock-এর খাতা আর cost আগে থেকেই ঠিকভাবে রাখা হচ্ছে, তাই journal বসানো সহজ হবে।

### ৩.১০ Online order, courier, marketing, chat (Phase 1-এ নেই)

এগুলো client এখন বাদ দিয়েছেন। পরে চাইলে কী কী লাগবে, তার তালিকা:

| Feature                                                                       | NexaStore-এ কী আছে               | বানানো যাবে?                                                 |
| ----------------------------------------------------------------------------- | -------------------------------- | ------------------------------------------------------------ |
| Online store, theme customizer, blog, domain, SEO                             | পুরো storefront, দেখে দেখে সাজানো | হ্যাঁ, বড় কাজ (৪–৬ সপ্তাহ)                                      |
| Order queue: confirm → pack → পাঠানো, ঢাকার ভেতর/বাইরে, ঝুঁকি                   | আছে                              | হ্যাঁ                                                          |
| Courier: Pathao, Steadfast, RedX, Paperfly, eCourier, SA Paribahan, Sundarban | booking, tracking import         | হ্যাঁ, Pathao/Steadfast/RedX-এর merchant API আছে               |
| Courier-এর COD টাকা মেলানো                                                    | parcel টিক দিয়ে settlement       | হ্যাঁ                                                          |
| Fake order চেক, blocklist, অসম্পূর্ণ checkout                                    | আছে                              | হ্যাঁ                                                          |
| Online payment (SSLCommerz), হাতে bKash/Nagad TrxID যাচাই                     | আছে                              | হ্যাঁ                                                          |
| Facebook, Instagram, WhatsApp-এর message এক inbox-এ, AI উত্তর, chat থেকে order | আছে                              | হ্যাঁ, তবে Meta-র app review আর AI-র খরচ লাগে; সবচেয়ে কঠিন অংশ |
| Discount campaign, coupon, landing page, বিজ্ঞাপনের ROAS, Meta Pixel, GA4      | আছে                              | হ্যাঁ                                                          |
| Customer-দের একসাথে SMS/email                                                 | আছে                              | হ্যাঁ, SMS gateway-এর খরচ লাগে (Phase 2)                       |

### ৩.১১ Team, নিরাপত্তা, settings

| Feature                                                      | NexaStore                                                                      | আমাদের                                        | মন্তব্য                                   |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------ | --------------------------------------------- | --------------------------------------- |
| Role তৈরি, permission টিক দিয়ে                               | আছে, ৫৫টা permission                                                           | আছে                                           | সমান                                    |
| **Role-এ ছাড়ের সীমা (% আর ৳)**                               | আছে                                                                            | নেই                                           | M6-এ নিতে হবে                           |
| Location অনুযায়ী permission (এই দোকানে manager, ওই দোকানে না) | **নেই**                                                                        | **আছে**                                       | আমাদের সুবিধা                            |
| 2FA                                                          | আছে, কিন্তু **দুই admin-এরই বন্ধ**                                                 | **বাধ্যতামূলক** owner/manager/accountant-এর জন্য | আমাদেরটা শক্ত                            |
| Audit log                                                    | আছে, কিন্তু বেশিরভাগ HTTP-স্তরের শব্দ ("cache invalidated", "POST /admin/theme/…") | ব্যবসার ঘটনা ধরে, আগে-পরের মান সহ              | আমাদেরটা পড়তে সহজ                       |
| Audit log CSV export                                         | আছে                                                                            | নেই                                           | ছোট, নেওয়ার মতো                         |
| Sign-in session দেখা ও বন্ধ                                   | দেখিনি                                                                         | আছে                                           | —                                       |
| Notification: Discord/Telegram/Slack hook                    | আছে                                                                            | নেই                                           | পরে; M5-এ transfer-এর notification আসছে |
| API key, Failed jobs পাতা, Plan & Billing, Usage             | আছে (SaaS-এর জন্য)                                                              | নেই                                           | আমাদের দরকার নেই (একটাই client)         |

---

## ৪. ওদের ভালো design/UX ধারণা, যেগুলো আমরা নিতে পারি

1. **প্রতিটা ঘরের নিচে সহজ ব্যাখ্যা:** "Cost না রাখলে ফাঁকা রাখুন, বিক্রি যোগ হবে কিন্তু লাভ দেখাবে না।" নতুন staff-এর জন্য খুব কাজের।
2. **হিসাবের পাতায় Bangla আর English পাশাপাশি** ("মাসের শুরুতে বাকি / Owed at the start")। আমরা ভাষা বদলের ব্যবস্থা রেখেছি, তবে accounts-এ পাশাপাশি দেখানো বিবেচনা করা যায়।
3. **Report-এর উপরে এক-দুই লাইনের সারাংশ** ("In short")।
4. **ভুল কাজ আটকানোর ব্যাখ্যা:** "মাল কেনা adjustment না, purchase-এ লিখুন, না হলে cost দুবার গোনা হবে।"
5. **Product পাতায় লাভ সাথে সাথে:** "প্রতি পিসে ৳৩০০ লাভ (৩৩.৩%), stock-এর মূল্য ৳৪,২০০।"
6. **প্রতিটা module-এ Bangla guide।**
7. **উপরের bar-এ দ্রুত কাজের shortcut** (POS, নতুন product, order) আর ⌘K খোঁজা।

## ৫. ওদের দুর্বলতা (আমাদের এড়াতে হবে)

- একাধিক দোকান বা warehouse নেই।
- 2FA বাধ্যতামূলক না; দুই admin-এরই বন্ধ।
- Stock adjustment এক ধাপে, approval ছাড়া; product পাতা থেকেই stock বদলানো যায়।
- Audit log-এ শব্দ বেশি, আসল ঘটনা খুঁজে পাওয়া কঠিন।
- কিছু তালিকা ২০০ row-এ থেমে যায়।
- Purchase order বা আংশিক মাল গ্রহণ নেই।

---

## ৬. সুপারিশ: কোনটা কখন

### এখনই Phase 1-এর milestone-এ যোগ করা উচিত (ছোট কাজ, বড় লাভ)

| #   | Feature                                                                          | কোথায়           |
| --- | -------------------------------------------------------------------------------- | --------------- |
| 1   | Label: এখনকার stock যত কপি, দোকানের নাম, বাড়তি মাপ                               | M2 (ছোট সংযোজন) |
| 2   | Product তালিকায় "cost নেই" filter; product পাতায় লাভ ও margin                    | M2              |
| 3   | Excel: আগের product update, দামের তালিকা ও catalogue export, stock count sheet   | M3 ভাগ ২        |
| 4   | Stock-এর মূল্য (cost ও বিক্রয় দামে), সম্ভাব্য লাভ, category অনুযায়ী                    | M3 ভাগ ২ বা M9  |
| 5   | To Restock পাতা: ৩০ দিনের বিক্রি, supplier ধরে, Excel, "Copy for WhatsApp"        | M4              |
| 6   | Purchase: supplier-এর bill নম্বর, পরিবহন খরচ, ছাড়, bill থেকে label, void-এর নিয়ম  | M4              |
| 7   | Cashier-এর সর্বনিম্ন দাম; role-এ ছাড়ের সীমা % আর ৳ দুটোই; রাউন্ড ফিগার ছাড়           | M6              |
| 8   | Receipt-এর শেষ লাইন; দিন শেষের হিসাব owner-এর কাছে; cash-এর পার্থক্যে সতর্কবার্তা    | M6              |
| 9   | ফেরতের সময়সীমা (N দিন, পরে manager); customer merge; বাকির WhatsApp তাগাদা       | M7              |
| 10  | প্রতি customer-এর দামের তালিকা (খুচরা/wholesale); pack (ডজন/carton) যদি client চান | M8              |
| 11  | "In short" সারাংশ, cost-এর নিচে বিক্রির সতর্কবার্তা, আগের সময়ের সাথে তুলনা           | M9              |
| 12  | Audit log CSV export, উপরের bar-এ shortcut                                       | যেকোনো সময়      |

এগুলো সব মিলিয়ে Phase 1-এ আনুমানিক **১ থেকে ১.৫ সপ্তাহ** বাড়বে।

**অবস্থা:** 2026-12-12-এ developer রাজি হয়েছেন; ১২টাই [DEVELOPMENT-PLAN.md](DEVELOPMENT-PLAN.md)-এর milestone-এ যোগ করা হয়েছে।

### Phase 2

- ওদের মতো accounts: সহজ Bangla screen, পেছনে double-entry (খরচ, আয়, cash/bank/wallet, মালিকের টাকা, পাওনা-দেনা, লাভ-ক্ষতি, মাস lock, টাকা বের হওয়ার approval)।
- SMS (বিক্রির receipt, বাকির তাগাদা, দিন শেষের হিসাব)।
- Analytics (বারবার কেনা customer ইত্যাদি)।

### Client চাইলে, পরে

- Online store, courier, online payment, fake-order চেক।
- Facebook/WhatsApp inbox আর AI উত্তর।
- Marketing (coupon, landing page, বিজ্ঞাপনের হিসাব)।

### দরকার নেই

- VAT (client বাদ দিয়েছেন)।
- kg/litre-এ বিক্রি (bag পিসে বিক্রি হয়; কাঁচামাল Phase 2-এ আলাদা)।
- Gift card, loyalty, reviews, Q&A, blog।
- SaaS-এর জিনিস: plan, billing, usage, API key, দোকানের ধরন অনুযায়ী template।

### Client-কে জিজ্ঞেস করতে হবে

1. Wholesale-এ কি ডজন বা carton হিসেবে বিক্রি হয়? (pack feature লাগবে কি না)
2. কোনো bag-এ (যেমন trolley/luggage) warranty দেন কি?
3. দিন শেষের হিসাব কি SMS-এ চান, নাকি software-এর notification যথেষ্ট?

---

## ৭. যা দেখা হয়নি

এগুলো খোলা হয়নি বা ভেতরে ঢোকা হয়নি: Inbox-এর chat, discount তৈরির form, landing page builder, manual order পাতা, customer-এর বিস্তারিত পাতা, chart of accounts-এর পাতা, courier account আর POS terminal-এর tab, storefront-এর brand ও policy পাতা, support, my account। POS-এর একটা shift খোলা ছিল, সেটা ছোঁয়া হয়নি।
