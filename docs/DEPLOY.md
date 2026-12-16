# Server-এ চালানো: কাজের নিয়ম (Runbook)

এই file developer-এর জন্য। এখানে আছে কীভাবে system-টা একটা VPS-এ বসাতে হয়, update দিতে হয়, backup নিতে হয় আর backup থেকে ফেরাতে হয়। সব file `infra/production/` folder-এ।

## কী কী চলে

একটা server-এ Docker Compose দিয়ে পাঁচটা অংশ চলে:

| অংশ       | কাজ                                                                        |
| --------- | -------------------------------------------------------------------------- |
| `db`      | PostgreSQL 17। বাইরে থেকে এতে ঢোকা যায় না, শুধু ভেতরের অংশগুলো পৌঁছায়।         |
| `migrate` | প্রতিবার চালু হওয়ার সময় database-এর নতুন migration আর seed বসিয়ে বন্ধ হয়ে যায়। |
| `api`     | NestJS API। ছবি আর video থাকে `media` volume-এ।                            |
| `web`     | Next.js-এর পাতাগুলো।                                                        |
| `caddy`   | HTTPS। Let's Encrypt থেকে নিজে certificate নেয় আর নবায়ন করে।               |

Database-এ দুটো আলাদা user থাকে। `bagerp_owner` table-গুলোর মালিক, migration চলে এটা দিয়ে। `bagerp_app` দিয়ে API চলে: এটা row পড়তে-লিখতে পারে, কিন্তু table বদলাতে বা audit log মুছতে (TRUNCATE) পারে না।

## Server কেমন লাগবে

- Ubuntu 24.04, অন্তত 2 vCPU, 4 GB RAM, 40 GB SSD (ছবি-video বেশি হলে আরও জায়গা)
- একটা domain বা subdomain, যেমন `erp.dokan-name.com`, যার A record server-এর IP-তে
- Port 80 আর 443 খোলা (Caddy ব্যবহার করলে)
- Docker Engine আর Docker Compose plugin

Load test-এ এই Mac-এ ৬টা counter মিলে সেকেন্ডে প্রায় ১০০টা বিক্রি হয়েছে, প্রতিটা ০.১৩ সেকেন্ডের মধ্যে। তিন দোকানের আসল চাপ এর চেয়ে অনেক কম, তাই ছোট VPS-ই যথেষ্ট।

## প্রথমবার বসানো

1. Server-এ Docker বসান (Docker-এর official নিয়মে), তারপর code আনুন:

   ```bash
   git clone <repository> /opt/bag-erp
   ```

2. Setting-এর file বানান আর ভরুন:

   ```bash
   cd /opt/bag-erp
   cp infra/production/.env.example infra/production/.env
   chmod 600 infra/production/.env
   ```

   প্রতিটা password আর key আলাদা করে বানান:

   ```bash
   openssl rand -hex 32
   ```

   `WEB_ORIGIN`-এ পুরো ঠিকানা (`https://erp.dokan-name.com`) আর `SITE_ADDRESS`-এ শুধু domain দিন।

3. চালু করুন:

   ```bash
   DEPLOYMENT_ID=$(date +%Y%m%d%H%M%S) docker compose -f infra/production/docker-compose.yml up -d --build
   ```

   `DEPLOYMENT_ID` প্রতিবার নতুন হতে হবে: update-এর সময় যাদের পাতা খোলা ছিল, তাদের পাতা তাহলে নিজে থেকে নতুন version-এ reload হয়, পুরনো পাতা থেকে sign-in বা অন্য কাজ "Something went wrong" দেখায় না।

   প্রথমবার build হতে কয়েক মিনিট লাগে। এরপর দেখুন সব ঠিক আছে কি না:

   ```bash
   docker compose -f infra/production/docker-compose.yml ps
   curl https://erp.dokan-name.com/api/v1/health
   ```

4. `owner` নামে আর `.env`-এর `SEED_OWNER_PASSWORD` দিয়ে ঢুকুন। প্রথমবারেই নতুন password দিতে হবে। তারপর Settings-এ দোকানের নাম, phone আর ঠিকানা বসান।

5. **`.env` file-টার একটা copy server-এর বাইরে নিরাপদ জায়গায় রাখুন** (password manager বা আলাদা encrypted drive)। `DATA_ENCRYPTION_KEY` হারালে backup থাকলেও customer-দের phone নম্বর আর পড়া যাবে না, আর `MFA_ENCRYPTION_KEY` হারালে সবাইকে 2FA আবার চালু করতে হবে। এই দুটো key কখনো বদলাবেন না।

## Server-এ আগে থেকেই Nginx থাকলে (aaPanel ইত্যাদি)

Caddy আর Nginx একসাথে port 80/443 নিতে পারবে না। তখন:

1. `.env`-এ `COMPOSE_PROFILES=` ফাঁকা রাখুন। তাহলে Caddy চলবে না।
2. API আর web শুধু server-এর ভেতরে `127.0.0.1:4000` আর `127.0.0.1:3000`-এ খোলা থাকে।
3. `infra/production/nginx.conf.example` দেখে site-এর config বসান, আর certificate panel থেকে নিন।

এই config-এ তিনটা জিনিস বাদ দেওয়া যাবে না:

- `/api/`-এ `client_max_body_size 270m`, নইলে বড় video upload আটকে যাবে
- `proxy_buffering off`, নইলে transfer-এর তাৎক্ষণিক notification দেরিতে আসবে
- `X-Forwarded-For $remote_addr` (যোগ করা নয়, বদলে দেওয়া), নইলে কেউ নিজের ঠিকানা লুকিয়ে sign-in-এর সীমা এড়াতে পারবে

## Cloudflare

প্রথমে Cloudflare-এ DNS record-টা "DNS only" (ধূসর মেঘ) রাখুন। Proxy (কমলা মেঘ) চালু করলে সব visitor-এর ঠিকানা Cloudflare-এর ঠিকানা দেখাবে: audit log-এ ভুল ঠিকানা উঠবে, আর এক ঠিকানার request-এর সীমা সবার ওপর একসাথে পড়বে। Proxy চালু করতে চাইলে আগে Caddy-কে Cloudflare-এর ঠিকানাগুলো trust করাতে আর `CF-Connecting-IP` পড়াতে হবে। সেটা আলাদা কাজ, তখন করে নেব।

## Update দেওয়া

```bash
cd /opt/bag-erp
git pull
DEPLOYMENT_ID=$(date +%Y%m%d%H%M%S) docker compose -f infra/production/docker-compose.yml up -d --build
```

`migrate` নিজেই নতুন migration বসায়, তারপর API নতুন করে চালু হয়। Update দেওয়ার আগে হাতে একটা backup নিয়ে নিন (নিচে দেখুন)। দোকান খোলা থাকার সময় update দেবেন না: এক মিনিটের মতো API বন্ধ থাকে।

## Backup

`infra/production/scripts/backup.sh` প্রতিবার একটা folder বানায়। তাতে থাকে:

- `db.dump`: পুরো database, job-এর queue সহ (প্রতি রাতে পুরোটা; ছোট, শুরুতে কয়েকশো KB)
- `media/`: সব ছবি আর video
- `SHA256SUMS`: প্রতিটা file ঠিক আছে কি না যাচাইয়ের জন্য

**জায়গা কম লাগে:** `media/` আগের রাতের backup-এর সাথে hard link করা (`rsync --link-dest`)। যে ছবি আগেই backup হয়েছে সেটা আর নতুন জায়গা নেয় না; প্রতি রাতে শুধু সেদিন তোলা নতুন file-এর জায়গা লাগে। তাই ১৪টা backup মানে ছবির ১৪টা copy নয়, একটা copy আর ১৪ দিনের database।

**Disk ভরে যাবে না:** লেখার আগে script হিসাব করে কত জায়গা লাগবে। Disk-এ তার চেয়ে `MIN_FREE_MB` (default 2048 MB) বেশি খালি না থাকলে কিছু না লিখে থেমে যায়, আর log-এ কারণ লেখে। প্রতিবার শেষে log-এ লেখে database কত বড়, নতুন ছবি কত, সব backup মিলে কত, আর disk-এ কত খালি।

১৪ দিনের পুরনো folder নিজে থেকে মুছে যায় (`KEEP_DAYS` দিয়ে বদলানো যায়)। Script শুধু Linux server-এ চলে (Mac-এর Docker Desktop volume নিজের VM-এ রাখে)। আগের `media.tar.gz` ধরনের backup-ও `restore.sh` দিয়ে ফেরানো যায়।

প্রতি রাতে চালাতে root-এর crontab-এ (`sudo crontab -e`) এই লাইনটা দিন। Server-এর ঘড়ি UTC হলে বাংলাদেশের রাত ৩:৩০ মানে 21:30:

```text
30 21 * * * BACKUP_DIR=/var/backups/bag-erp /opt/bag-erp/infra/production/scripts/backup.sh >> /var/log/bag-erp-backup.log 2>&1
```

অর্থাৎ রাত ২:৩০-এর stock মেলানোর (`JOBS_TIMEZONE`, Asia/Dhaka) পরে। Server-এর ঘড়ি দেখতে `date`।

**একই server-এ রাখা backup যথেষ্ট নয়।** Disk নষ্ট হলে বা server হারালে সেটাও যাবে। তাই `/var/backups/bag-erp` প্রতিদিন অন্য কোথাও copy করুন, যেমন `rclone` দিয়ে Google Drive, Backblaze B2 বা অন্য একটা server-এ। কোথায় রাখবেন সেটা client-এর সাথে ঠিক করে নিন।

## Backup থেকে ফেরানো

```bash
cd /opt/bag-erp
infra/production/scripts/restore.sh /var/backups/bag-erp/2026-12-13_033000
```

Script প্রথমে file-গুলো যাচাই করে, তারপর `RESTORE` টাইপ করতে বলে। এরপর API বন্ধ করে, database আর ছবি backup দিয়ে বদলে দেয়, তারপর আবার চালু করে। নতুন server-এ ফেরাতে হলে আগে "প্রথমবার বসানো"-র ১ থেকে ৩ ধাপ **পুরনো `.env` দিয়েই** করুন, তারপর restore চালান।

**মহড়া (2026-12-13, এই Mac-এ):** production-এর মতো stack চালিয়ে owner-এর password বদলেছি, একজন customer (phone আর ৳১,২৩৪.৫০ বাকি সহ) আর একটা ছবি যোগ করেছি। তারপর backup নিয়ে সব container আর volume মুছে খালি stack চালু করেছি, আর restore দিয়েছি। ফলাফল:

- বদলানো password দিয়ে sign-in হয়েছে
- Customer-এর phone পড়া গেছে আর বাকি ঠিক আছে
- ছবিটা byte ধরে হুবহু ফিরেছে
- API-র database user তখনো audit log মুছতে পারে না

Server-এ চালু হওয়ার পর প্রথম মাসে, আর তারপর প্রতি তিন মাসে একবার, একটা আলাদা খালি server-এ এই মহড়া আবার করুন।

## চালু করার আগে যাচাইয়ের তালিকা

- [ ] `.env`-এর সব মান নতুন করে বানানো, `.env.example`-এর কিছু নয়
- [ ] `.env`-এর copy server-এর বাইরে নিরাপদে রাখা
- [ ] `https://` দিয়ে site খোলে, certificate ঠিক আছে
- [ ] Owner-এর password বদলানো, owner-এর 2FA চালু
- [ ] Settings-এ দোকানের নাম, phone, ঠিকানা, receipt-এর শেষ লাইন
- [ ] দোকান, warehouse আর কারখানার নাম ঠিক করা
- [ ] প্রত্যেক staff-এর নিজের user, ঠিক role আর ঠিক দোকানে
- [ ] Manager-দের approval PIN বসানো
- [ ] Backup-এর cron চালু, রাতে একবার চলেছে, অন্য জায়গায় copy হয়েছে
- [ ] একটা restore-এর মহড়া হয়েছে
- [ ] SMS gateway-এর key দিয়ে test SMS গেছে, তারপর test mode বন্ধ
- [ ] Receipt printer, barcode scanner আর label printer প্রতিটা counter-এ পরীক্ষা করা

## Setting-এর তালিকা

`infra/production/.env`-এ:

| নাম                                                         | কী                                                                                                            |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `WEB_ORIGIN`                                                | মানুষ যে ঠিকানা লেখে, `https://` সহ                                                                            |
| `SITE_ADDRESS`                                              | Caddy যে domain-এর certificate নেবে                                                                           |
| `COMPOSE_PROFILES`                                          | `caddy`, অথবা Nginx থাকলে ফাঁকা                                                                                |
| `POSTGRES_PASSWORD`, `OWNER_DB_PASSWORD`, `APP_DB_PASSWORD` | Database-এর তিনটা password                                                                                    |
| `MFA_ENCRYPTION_KEY`, `DATA_ENCRYPTION_KEY`                 | Encryption key। কখনো বদলাবেন না।                                                                              |
| `SEED_OWNER_PASSWORD`                                       | প্রথম owner-এর password। প্রথম sign-in-এ বদলাতে হয়।                                                             |
| `RATE_LIMIT_PER_MINUTE`                                     | এক internet ঠিকানা থেকে মিনিটে কত request (শুরুতে ১২০০)। তিন দোকান এক connection-এ থাকলে সবাই মিলে এটা ভাগ করে। |
| `SESSION_IDLE_TTL`, `SESSION_ABSOLUTE_TTL`                  | কতক্ষণ কাজ না করলে, আর সব মিলিয়ে কতক্ষণ পরে sign out (শুরুতে 2h আর 16h)                                           |
