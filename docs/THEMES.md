# রঙের theme, আলো আর লেখার আকার: কাজের পরিকল্পনা

_শুরু: 2026-12-15। এই file-এ theme-এর কাজের সব সিদ্ধান্ত লেখা থাকবে। কাজ এগোলে এখানেই হালনাগাদ হবে।_

ফিরে যাওয়ার জায়গা: কাজ শুরুর আগের অবস্থা commit `3c34987`-এ রাখা আছে (`m1-auth` branch)।

## কী চাওয়া হয়েছে

- ১০টা রঙের theme, প্রতিটার light আর dark দুই রূপ। এখনকার রং থাকবে ১ নম্বরে, default হিসেবে।
- Owner সবার জন্য default theme ঠিক করবেন। প্রত্যেক user চাইলে নিজের account-এ অন্যটা বাছবেন।
- মানুষের মনস্তত্ত্ব মাথায় রেখে রং: কেউ সাধারণ চান, কেউ রঙিন, কেউ minimal।
- প্রতিটা theme light আর dark দুইয়েই নিখুঁতভাবে কাজ করবে।

আলোচনায় যোগ হওয়া (owner রাজি, "সব করব", শুধু theme-গুলো দলে ভাগ করা বাদ):

1. চাপার আগেই দেখা (live preview), পছন্দ হলে Save, না হলে Cancel।
2. রং আর আলো আলাদা পছন্দ: রং ১০টা থেকে, আলো Light / Dark / Auto।
3. পছন্দ user-এর account-এ জমা, browser-এ নয়: অন্য computer বা phone-এও একই।
4. লেখার আকার: slider, ৮০% থেকে ১৫০%, ৫% করে, default ১০০%।
5. প্রতিটা জায়গার (দোকান, warehouse) নিজস্ব রঙের চিহ্ন।
6. Owner চাইলে সবার theme আটকে রাখতে পারবেন।
7. নিজের brand রং থেকে theme (১১ নম্বর: Custom)।
8. উৎসবের theme: owner নির্দিষ্ট দিন পর্যন্ত সবার জন্য একটা theme চালু করবেন।

## যা বদলাবে না (সব theme-এ এক)

- **অবস্থার রং:** সবুজ (ঠিক আছে), হলুদ (কম, সতর্কতা), লাল (সমস্যা, শেষ)। Rose বা Sunrise theme-এ লাল বা কমলা দেখে কেউ যেন "সমস্যা" না ভাবেন, তাই theme-এর মূল রং আর অবস্থার রং আলাদা রাখা হবে, আর অবস্থার সাথে সবসময় লেখা বা চিহ্ন থাকবে।
- **ছাপার কাগজ:** receipt, A4 invoice, challan, label সবসময় সাদা কাগজে কালো।
- **POS-এর মোট টাকা আর ফেরতের অঙ্ক:** সব theme-এ সর্বোচ্চ contrast।
- **নকশার নিয়ম:** hover-এ শুধু রং বদলায়, কোনো ছায়া বা লাফ নেই; gradient বা glow নেই।

## ১০টা theme

| #   | নাম      | মেজাজ                               | মূল রং                              |
| --- | -------- | ----------------------------------- | ---------------------------------- |
| 1   | Classic  | নিরপেক্ষ, মনোযোগ (এখনকারটা, default) | কালো-ধূসর, নীল link                 |
| 2   | Ocean    | ভরসা, শান্ত                          | গাঢ় নীল                            |
| 3   | Forest   | টাকা, স্থির, চোখে আরাম               | সবুজ                                |
| 4   | Sunrise  | উৎসাহ, বিক্রির শক্তি                  | কমলা                               |
| 5   | Rose     | উষ্ণ, আপন                            | গোলাপি                             |
| 6   | Royal    | দামি, premium                       | বেগুনি                              |
| 7   | Leather  | চামড়ার ব্যাগ, হাতের কাজ              | বাদামি                             |
| 8   | Minimal  | কোনো রং নেই, শুধু সাদা-কালো           | সাদা-কালো                          |
| 9   | Mint     | তাজা, পরিষ্কার                       | teal                               |
| 10  | Festival | রঙিন, উৎসব                          | বেগুনি bar, গোলাপি button, সবুজ link |
| 11  | Custom   | দোকানের নিজের brand রং              | owner-এর দেওয়া এক রং থেকে তৈরি     |

## রং কীভাবে কাজ করবে (প্রযুক্তি)

- এখন সব রং `apps/web/src/app/globals.css`-এর variable থেকে আসে (`--background`, `--accent`, `--topbar` …), আর component-এ রং প্রায় কোথাও সরাসরি লেখা নেই। তাই theme মানে শুধু এই variable-গুলোর মান বদলানো।
- `<html>`-এ `data-theme="ocean"` আর `class="dark"`: দুটো মিলে ঠিক হয় কোন মান খাটবে। Classic-এর মান এখনকার `:root` আর `.dark`-ই থাকবে।
- রংগুলো হাতে লেখা নয়। `packages/shared/src/themes.ts`-এ প্রতিটা theme-এর একটা "recipe" আছে: কয়েকটা বাছাই করা রং (OKLCH-এ, যেটা চোখের দেখার সাথে মেলে)। সেখান থেকে পুরো ২৪টা রং তৈরি হয়, তারপর contrast-এর প্রতিটা জোড়া WCAG-এর সূত্রে মাপা হয়, আর কোনোটা কম হলে লেখার রং ধাপে ধাপে গাঢ় বা হালকা করে পাস করানো হয়। Custom theme-ও এই একই builder দিয়ে তৈরি হবে।
- `apps/web/src/app/themes.css` এই recipe থেকে তৈরি করা file (`pnpm --filter @bag-erp/web themes:css`)। হাতে বদলাবেন না; একটা test দেখে যে file আর recipe মেলে।
- মূল button-এর রং delete button-এর লালের মতো যেন না দেখায়: রঙিন হলে hue-তে অন্তত ২৫° দূরে (test আছে)। তাই Sunrise কমলা-amber, আর Leather বাদামি-হলুদের দিকে।
- প্রতিটা theme যা বদলায়: পটভূমি, card, হালকা ঘর, border, লেখা, মলিন লেখা, মূল button, link, focus-এর দাগ, উপরের bar, বাঁয়ের menu, chart-এর মূল রং।
- যা বদলায় না: অবস্থার রং (success, warning, danger, info), critical button-এর লাল, ছায়ার মাপ।
- লেখার আকার: `<html>`-এর font-size শতাংশে (৮০–১৫০)। সব মাপ `rem`-এ, তাই লেখা, ঘর, button সব একসাথে বড়-ছোট হয়।

## Contrast-এর মাপ (প্রতিটা theme-এর light ও dark-এ যাচাই)

WCAG 2.2 অনুযায়ী, script দিয়ে মেপে, অনুমানে নয়:

| জোড়া                                                | ন্যূনতম     |
| --------------------------------------------------- | --------- |
| লেখা: পটভূমি, card, menu, হালকা ঘরের ওপর             | 7:1 (AAA) |
| মলিন লেখা: card আর পটভূমির ওপর                       | 4.5:1     |
| Link: card আর পটভূমির ওপর                            | 4.5:1     |
| মূল button-এর লেখা: button-এর ওপর                    | 4.5:1     |
| উপরের bar-এর লেখা: bar আর তার hover-এর ওপর          | 4.5:1     |
| ঘরের border, focus-এর দাগ, chart-এর রং: card-এর ওপর | 3:1       |

রঙে-দুর্বল চোখের জন্য: link আর অবস্থা শুধু রঙে নয়, লেখা আর চিহ্নেও বোঝানো থাকবে (এখনও আছে)।

## পছন্দ কোথায় জমা থাকবে

**User-এর account-এ (`users` table, নতুন তিনটা ঘর):**

- `theme`: কোন theme। ফাঁকা মানে "ব্যবসার default মেনে চলো"।
- `color_mode`: light, dark বা system (Auto)। ফাঁকা মানে ব্যবসার default।
- `font_scale`: ৮০ থেকে ১৫০, ৫-এর গুণিতক। ফাঁকা মানে ১০০।

**ব্যবসার setting-এ (`settings` table, নতুন key `appearance`, owner বদলান):**

- default theme আর default আলো
- theme আটকানো আছে কি না (lock)
- উৎসবের theme আর তার শেষ দিন
- Custom theme-এর brand রং

**প্রতিটা জায়গায় (`locations` table, নতুন ঘর `mark_color`):** নির্দিষ্ট ৮টা রং থেকে একটা। প্রতিটা রং আগে থেকে light আর dark-এ মেপে বাছা।

**কার পর্দায় কোন theme (একটা হিসাব, `packages/shared`-এ, test সহ):**

1. Owner lock চালু থাকলে: উৎসব চলছে তো উৎসবের theme, না হলে default।
2. Lock বন্ধ থাকলে: user নিজে বাছলে সেটা; না বাছলে উৎসব চলছে তো উৎসবের theme, না হলে default।
3. আলো আর লেখার আকার সবসময় user-এর নিজের। Lock শুধু রং আটকায়, কারণ dark mode আর বড় লেখা অনেকের চোখের দরকার।

**পর্দায় রং যাতে ঝলক না দেয়:** sign in আর পছন্দ বদলানোর সময় একটা cookie-তে চূড়ান্ত theme আর লেখার আকার রাখা হবে, আর পাতা server থেকেই সেই রঙে আসবে (ভাষার জন্য যেমন এখন হয়)।

## পর্দা

**নিজের account → Appearance (সবাই):**

- ১১টা theme-এর ছোট ছবি, প্রতিটায় light ও dark। চাপলেই পুরো software সেই রঙে বদলায়।
- আলো: Light / Dark / Auto।
- লেখার আকার: slider, পাশে নমুনা লেখা।
- নিচে Save আর Cancel; Cancel চাপলে বা পাতা ছেড়ে গেলে আগের পছন্দে ফেরে।
- "ব্যবসার default মেনে চলুন" বাছার উপায়।
- Owner lock করলে রঙের অংশে লেখা থাকবে কেন বাছা যাচ্ছে না।

**Settings → Appearance for everyone (owner):** default theme, default আলো, lock, উৎসবের theme ও শেষ দিন, Custom brand রং (পাশে contrast-এর ফল), প্রতিটা জায়গার রঙের চিহ্ন।

**জায়গার রঙের চিহ্ন যেখানে দেখাবে:** POS-এর উপরের bar-এ দোকানের নামের পাশে, inventory-র column-এর মাথায়, বিক্রি আর transfer-এর তালিকায় দোকানের নামের পাশে, আর যিনি একটাই জায়গায় কাজ করেন তাঁর উপরের bar-এ।

## কাজের ধাপ (একটা একটা করে, প্রতিটার পর যাচাই)

1. ✅ এখনকার ব্যবস্থা বোঝা, এই পরিকল্পনা লেখা।
2. ✅ ১০টা palette-এর মান ঠিক করা, script দিয়ে সব contrast মাপা, app-এ বসানো (`themes.css`)। ২০টা অবস্থার (১০ theme × light/dark) প্রতিটা contrast জোড়া পাস করে; browser-এ সব কয়টা দেখা হয়েছে। এখনো কেউ বাছতে পারে না: সেটা পরের ধাপগুলোতে।
3. ✅ Database, API আর হিসাব: user-এর পছন্দ, ব্যবসার `appearance` setting; test।
   - `users`-এ `theme`, `color_mode`, `font_scale` (database-এর নিজের check-ও আছে: আলো শুধু light/dark/system, লেখা ৮০–১৫০, ৫ করে)। পুরনো বা অচেনা theme-এর নাম পড়লে "default মেনে চলো" ধরা হয়।
   - `PATCH /auth/preferences`: যা পাঠানো হয় শুধু তাই বদলায়; `null` মানে ব্যবসার default-এ ফেরা। `GET /auth/me`-র `appearance`-এ user-এর নিজের পছন্দ।
   - `GET /settings/appearance` (যে কেউ sign in করা), `PUT /settings/appearance` (`settings.manage`, audit-এ `settings.appearance`)। Custom theme বাছলে brand রং লাগবেই।
   - কার পর্দায় কী: `resolveAppearance()` (`packages/shared/src/appearance.ts`), web এটা server-এ চালাবে।
   - জায়গার রং (`locations.mark_color`) ধাপ ৭-এ, পর্দার সাথে একসাথে।
4. ✅ Server থেকে সঠিক রঙে পাতা আসা (cookie), লেখার আকার।
   - `appearance` cookie-তে শেষবারের চেহারা ("ocean.dark.110")। Server সেটা পড়ে `<html>`-এ `data-theme` আর লেখার আকার বসায়, phone-এর browser bar-এর রংও theme-এর উপরের bar থেকে নেয়; তাই পাতা প্রথম থেকেই ঠিক রঙে আসে, ঝলক দেয় না।
   - App-এর ভেতরে `AppearanceSync` account আর ব্যবসার setting থেকে `resolveAppearance()` দিয়ে আসল চেহারা বের করে; cookie বা browser-এর মনে রাখা আলো পুরনো হলে ঠিক করে দেয় (অন্য computer, owner default বদলালেন, উৎসব শেষ হলো)।
   - উপরের bar-এর আলো/অন্ধকার menu এখন বাছাই account-এ জমা রাখে।
   - Body-র লেখা `px` থেকে `rem`-এ (১০০%-এ আগের মতোই ১৩px), যাতে লেখার আকারের সাথে সব একসাথে বড়-ছোট হয়। মূল button-এর চারপাশের দাগ এখন theme-এর button-এর রং নেয় (Classic-এ আগের মতোই)।
5. ✅ নিজের Appearance পাতা, live preview সহ (`/account/appearance`, উপরে ডানে নিজের নামের menu থেকে)।
   - প্রতিটা theme একটা ছোট নমুনা পর্দায় দেখায়, সেই theme-এর আসল রঙে (`ThemeSample`, নিজের বাক্সে `data-theme`); প্রথমে "ব্যবসার default"।
   - লাইট / ডার্ক / ডিভাইস অনুযায়ী, আর লেখার আকারের slider (৮০–১৫০%, ৫ করে, "১০০%-এ ফেরান")।
   - যা বাছেন সাথে সাথে পুরো পাতায় দেখায়, কিন্তু Save না চাপলে জমা হয় না; Discard বা পাতা ছেড়ে গেলে আগেরটা ফেরে। Save না করে চলে যেতে চাইলে জিজ্ঞেস করে।
   - Owner lock দিলে theme বাছার জায়গায় লেখা থাকে কোন theme সবার জন্য ঠিক করা; উৎসব চললে তার শেষ দিনও দেখায়।
   - উপরের bar-এর menu-র নাম "Theme" থেকে "Light or dark" (বাংলায় "লাইট না ডার্ক"), যাতে রঙের theme-এর সাথে গুলিয়ে না যায়।
6. ✅ Owner-এর Appearance: Settings পাতায় "চেহারা আর রং" অংশ (`settings.manage`)। সবার জন্য theme (নমুনা card), শুরুতে লাইট না ডার্ক, "সবার জন্য একই theme" switch, আর উৎসবের theme (theme আর শেষ দিন; শেষ দিন পেরোলে save হয় না)। Save করলেই সবার পর্দায় খাটে।
7. ✅ জায়গার রঙের চিহ্ন। ৮টা রং (`LOCATION_MARKS`, `packages/shared/src/location-marks.ts`), প্রতিটা light আর dark-এ সব theme-এর পটভূমিতে অন্তত ৩:১ (test আছে)। `locations.mark_color` (database-এর check সহ)। `GET /locations/marks` (সবাই), `PUT /locations/:id/mark` (`settings.manage`, audit `location.mark`)। Settings › "জায়গার রং"-এ প্রতিটা জায়গার পাশে ৮টা রং আর "কোনোটা না"; চাপলেই save। বিন্দু দেখায়: Inventory-র column-এর মাথায়, counter-এর উপরের bar-এ, বিক্রির তালিকায়, transfer-এর তালিকা আর পাতায়। নাম সবসময় পাশে লেখা থাকে। Counter (`(pos)`) এখন নিজের layout পায়, তাই সেখানেও চেহারা আর বিন্দু একই।
8. ✅ Custom theme: এক রং থেকে পুরো light ও dark theme (`customRecipe()` / `customTheme()`), contrast যাচাই সহ। উপরের bar ব্যবসার আসল রং নেয়; লালের ২৫°-এর মধ্যে হলে button আর link ৩২° সরে যায় (Delete-এর মতো না দেখাতে)। ১১টা রকমের রং (লাল, হলুদ, প্রায় কালো, প্রায় সাদা, ধূসর…) দিয়ে test। রংটা page-এ `<style>` হয়ে আসে (`CustomThemeStyle`), কারণ এটা setting থেকে আসে; owner-এর form-এ লিখতে লিখতেই নমুনা বদলায়। Phone-এর browser bar Custom-এ Classic-এর রং নেয়।
9. ✅ Browser-এ দেখা: ১০টা theme light ও dark-এ Dashboard-এ; আর counter (Minimal light, Royal dark), Sales report-এর chart (Festival light, Ocean dark), ⌘K dialog (Forest light, Sunrise dark), product পাতা (Leather dark, Mint light), Customers আর Settings। সব ঠিক। (হাতে class বদলে পরীক্ষা করলে `color-scheme`-ও বদলাতে হয়, আর রঙের ১৫০ms transition শেষ হওয়ার আগে screenshot নিলে ঘর ধূসর দেখায়; আসল ব্যবহারে এই সমস্যা নেই।)
10. ✅ হালনাগাদ: PROGRESS, CLAUDE.md, user guide (`docs/USER-GUIDE.md`)।
