# 🚀 دليل النشر الكامل — موقع ولوحة تحكم بلد الخير

> **دليل خطوة بخطوة** من شراء الاستضافة حتى إطلاق الموقع أونلاين.
> مكتوب للمشغل غير التقني — كل خطوة موضحة بالتفصيل.

---

## 📋 المتطلبات الأساسية

قبل البدء، ستحتاج إلى:

1. **بطاقة بنكية / PayPal** لشراء الاستضافة والدومين
2. **بريد إلكتروني** فعال (للحسابات)
3. **نسخة الملف** `balad-alkheir-complete-v10.zip` (الموقع كامل + قاعدة بيانات seeded)
4. **متصفح إنترنت** + برنامج رفع الملفات (FileZilla أو WinSCP)

---

## 🎯 ما الذي سننشئه؟

```
المستخدم →  https://baladalkheir.org  →  Caddy (HTTPS, SSL)  →  Next.js (port 3000)  →  SQLite (db/custom.db)
                                            ↑
                                     إعادة التوجيه التلقائي www → apex
```

- **الموقع العام**: `https://baladalkheir.org` (الصفحة الرئيسية، التبرع، المدونة، المعرض)
- **لوحة التحكم**: `https://baladalkheir.org/panel-XXXXXXXX/login` (مسار سري غير قابل للتخمين)
- **قاعدة البيانات**: SQLite (ملف واحد، لا تحتاج خادم منفصل)
- **SSL**: تلقائي عبر Let's Encrypt (مجاني، يتجدد نفسه)

---

## 📦 الخطوة 1: شراء الاستضافة (VPS)

### لماذا VPS وليس استضافة مشتركة؟

الموقع مبني على **Next.js 16 + Bun** — يتطلب:
- **Node.js 20+** أو **Bun 1.2+** (وقت التشغيل)
- **ذاكرة 1GB على الأقل** (sharp يحتاج لمعالجة الصور)
- **صلاحية تشغيل خدمة في الخلفية** (systemd)

الاستضافة المشتركة (cPanel, HostGator, Namecheap shared) لا تدعم هذه المتطلبات. تحتاج **VPS** (خادم افتراضي خاص).

### أفضل مزودي VPS لهذا المشروع:

| المزود | الخطة | السعر/شهر | المميزات | الرابط |
|--------|------|-----------|----------|--------|
| **Hetzner** | CX22 (2 vCPU, 4GB RAM) | ~$4.5 | أرخص، أوروبا، ممتاز | hetzner.com/cloud |
| **DigitalOcean** | Basic Droplet (1GB) | $6 | سهل، SSH keys، snapshots | digitalocean.com |
| **Vultr** | Cloud Compute (1GB) | $6 | خوادم في الشرق الأوسط | vultr.com |
| **Linode/Akamai** | Nanode (1GB) | $5 | موثوق، دعم 24/7 | linode.com |
| **Contabo** | VPS S (4GB) | ~$6 | ذاكرة أكبر بسعر منخفض | contabo.com |

> **التوصية**: ابدأ بـ **Hetzner CX22** (4GB RAM، 2 vCPU، ~$4.5/شهر) — أداء ممتاز وسعر منخفض. الذاكرة 4GB ضرورية لمعالجة الصور عبر sharp + تشغيل Next.js.

### خطوات الشراء (Hetzner كمثال):

1. اذهب إلى **https://console.hetzner.cloud**
2. أنشئ حساب جديد (بريد + كلمة مرور + تأكيد الهاتف)
3. اضغط **"Add Server"**
4. اختر:
   - **Location**: Falkenstein (ألمانيا) أو Helsinki (فنلندا) — أقرب للسودان
   - **Image**: Ubuntu 24.04 LTS
   - **Type**: CX22 (2 vCPU Intel, 4GB RAM, 40GB disk) — ~$4.5/شهر
   - **SSH Key**: أضف مفتاحك العام (أنشئ واحد إن لم يكن لديك عبر `ssh-keygen -t ed25519`)
   - **Name**: `baladalkheir-prod`
5. اضغط **"Create & Buy now"**
6. احفظ **IP العام** (مثل `49.12.x.x`) — ستحتاجه لاحقاً

### 💡 إذا كنت تفضل DigitalOcean:

1. اذهب إلى **https://cloud.digitalocean.com**
2. أنشئ حساب + أضف بطاقة
3. **Create → Droplets →**
   - Region: Frankfurt
   - Image: Ubuntu 24.04 LTS
   - Size: Basic $6/mo (1GB RAM, 25GB SSD)
   - Authentication: SSH Key
   - Hostname: `baladalkheir-prod`
4. **Create Droplet**

---

## 🌐 الخطوة 2: شراء الدومين

### المزودون الموصى بهم:

| المزود | السعر/.org | السعر/.com | المميزات | الرابط |
|--------|-----------|-----------|----------|--------|
| **Cloudflare Registrar** | ~$10 | ~$10 | أرخص، DNS مجاني، CDN | dash.cloudflare.com |
| **Namecheap** | ~$10 | ~$9 | سهل، WHOISguard مجاني | namecheap.com |
| **Porkbun** | ~$9 | ~$10 | أرخص، واجهة بسيطة | porkbun.com |

> **التوصية**: استخدم **Cloudflare Registrar** + **Cloudflare DNS** (مجاني + CDN + حماية DDoS).

### خطوات شراء الدومين (Cloudflare):

1. اذهب إلى **https://dash.cloudflare.com**
2. أنشئ حساب
3. على اليمين: **Registrar → Register Domain**
4. ابحث عن `baladalkheir.org` (أو الدومين الذي تريده)
5. أضفه للسلة + ادفع (~$10/سنة)
6. اتبع رسائل التحقق عبر البريد
7. بعد التفعيل، اذهب إلى **DNS → Records** لإضافة سجلات DNS (الخطوة 6)

---

## 🔧 الخطوة 3: إعداد الخادم (SSH)

### 3.1 الاتصال بالخادم

من جهازك المحلي (Linux/Mac — على Windows استخدم WSL أو PuTTY):

```bash
# استبدل 49.12.x.x بـ IP الخادم الذي حصلت عليه
ssh root@49.12.x.x
```

اقبل بصمة المفتاح (yes) — أنت الآن داخل الخادم.

### 3.2 تحديث النظام + إعداد المستخدم

```bash
# تحديث الحزم
apt update && apt upgrade -y

# إنشاء مستخدم غير root (أفضل ممارسة أمنية)
adduser balad
# أعطه كلمة مرور قوية، اترك باقي الحقول فارغة

# إعطائه صلاحيات sudo
usermod -aG sudo balad

# نسخ مفتاح SSH للمستخدم الجديد (لكي تسجل دخول باسمه)
rsync --archive --chown=balad:balad ~/.ssh /home/balad

# تسجيل الخروج من root
exit
```

### 3.3 الدخول باسم المستخدم الجديد + تأمين SSH

```bash
ssh balad@49.12.x.x
```

عدّل إعدادات SSH لتعطيل دخول root المباشر:

```bash
sudo nano /etc/ssh/sshd_config
```

ابحث عن السطرين وعدّلهما:
```
PermitRootLogin no
PasswordAuthentication no  # فقط إذا أضفت SSH key بالفعل
```

احفظ (Ctrl+O, Enter, Ctrl+X) وأعد تشغيل SSH:

```bash
sudo systemctl restart ssh
```

### 3.3 تفعيل الجدار الناري (UFW)

```bash
sudo ufw allow OpenSSH
sudo ufw allow 80      # HTTP
sudo ufw allow 443     # HTTPS
sudo ufw enable
sudo ufw status
```

> **مهم**: لا تفتح المنفذ 3000 (Next.js) للعامة — Caddy سيتولى الوكيل العكسي.

---

## 📦 الخطوة 4: تثبيت متطلبات التشغيل

### 4.1 تثبيت Bun (وقت تشغيل المشروع)

```bash
# تثبيت Bun (وقت تشغيل JS سريع، مطلوب للمشروع)
curl -fsSL https://bun.sh/install | bash

# تفعيل bun في الـ shell الحالي
source ~/.bashrc

# التحقق
bun --version  # يجب أن يظهر 1.2+ على الأقل
```

### 4.2 تثبيت أدوات النظام

```bash
# أدوات ضرورية (معالجة الصور، OpenSSL، curl، git، unzip)
sudo apt install -y unzip curl git openssl libvips-dev
```

### 4.3 تثبيت Caddy (الوكيل العكسي + SSL التلقائي)

```bash
# إضافة مستودع Caddy الرسمي
sudo apt install -y debian-keyring debian-archive-keyring apt-transport-https
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | sudo gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' | sudo tee /etc/apt/sources.list.d/caddy-stable.list

sudo apt update
sudo apt install -y caddy

# التحقق
caddy version  # v2.x
```

---

## 📤 الخطوة 5: رفع المشروع إلى الخادم

### 5.1 إنشاء مجلد المشروع

```bash
ssh balad@49.12.x.x  # إذا لم تكن داخل الخادم
mkdir -p ~/balad-alkheir
cd ~/balad-alkheir
```

### 5.2 رفع الملف عبر SCP (من جهازك المحلي)

من جهازك المحلي (في نافذة طرفية جديدة):

```bash
# استبدل 49.12.x.x بـ IP خادمك
# استبدل المسار بمكان ملف ZIP على جهازك
scp ~/Downloads/balad-alkheir-complete-v10.zip balad@49.12.x.x:~/
```

أو استخدم **FileZilla** (واجهة رسومية):
1. حمّل FileZilla من filezilla-project.org
2. المضيف: `sftp://49.12.x.x`
3. المستخدم: `balad`
4. كلمة المرور: (التي عينتها)
5. المنفذ: 22
6. اسحب ملف ZIP من اليسار (جهازك) إلى اليمين (`/home/balad/`)

### 5.3 فك الضغط + تثبيت التبعيات

على الخادم:

```bash
cd ~
unzip balad-alkheir-complete-v10.zip
# سينشئ مجلد balad-alkheir/
cd balad-alkheir

# تثبيت التبعيات (قد يستغرق 1-2 دقيقة)
bun install

# إعداد قاعدة البيانات (موجودة بالفعل seeded — فقط تحقق)
bun run db:push
# اكتب y للتأكيد إذا طُلب

# توليد manifest الأمان (يحمي الملفات الحساسة)
bun run integrity:generate
```

### 5.4 إعداد ملف البيئة (.env)

```bash
# الملف .env موجود بالفعل ومُعبأ بأسرار قوية + مسار سري
# تحقق من محتواه:
cat .env
```

يجب أن ترى شيء مثل:
```
DATABASE_URL=file:../db/custom.db
PIN_TOKEN_SECRET=<64 hex chars>
TWO_FACTOR_ENCRYPTION_KEY=<64 hex chars>
SESSION_TOKEN_KEY=<64 hex chars>
ADMIN_SECRET_PATH=/panel-af709629fba4
```

> **⚠️ مهم**: احفظ `ADMIN_SECRET_PATH` في مكان آمن — هذا هو الرابط السري للوحة التحكم.

### 5.5 إعادة توليد الأسرار للإنتاج (موصى به)

```bash
# توليد أسرار جديدة قوية 256-bit
NEW_PIN=$(openssl rand -hex 32)
NEW_2FA=$(openssl rand -hex 32)
NEW_SESSION=$(openssl rand -hex 32)

# تعديل ملف .env (استبدل القيم)
sed -i "s|^PIN_TOKEN_SECRET=.*|PIN_TOKEN_SECRET=$NEW_PIN|" .env
sed -i "s|^TWO_FACTOR_ENCRYPTION_KEY=.*|TWO_FACTOR_ENCRYPTION_KEY=$NEW_2FA|" .env
sed -i "s|^SESSION_TOKEN_KEY=.*|SESSION_TOKEN_KEY=$NEW_SESSION|" .env

# تحقق
cat .env
```

---

## 🏗️ الخطوة 6: البناء + اختبار التشغيل

### 6.1 بناء نسخة الإنتاج

```bash
cd ~/balad-alkheir
bun run build
# يستغرق 2-3 دقائق
# سينشئ مجلد .next/standalone/ (خادم مستقل)
```

### 6.2 اختبار التشغيل (قبل تفعيل الخدمة الدائمة)

```bash
# تشغيل مؤقت للاختبار
bun run start &
sleep 5

# اختبار من الخادم نفسه
curl -sS http://localhost:3000/ | head -20
# يجب أن ترى HTML

# إيقاف العملية
kill %1
```

---

## ⚙️ الخطوة 7: تشغيل المشروع كخدمة دائمة (systemd)

بدلاً من تشغيل `bun run start` يدوياً (الذي يتوقف عند إغلاق SSH)، سننشئ خدمة systemd تشتغل تلقائياً + تعيد التشغيل عند الفشل.

### 7.1 إنشاء ملف الخدمة

```bash
sudo nano /etc/systemd/system/balad-alkheir.service
```

ألصق المحتوى التالي (استبدل `balad` باسم المستخدم إن اختلف):

```ini
[Unit]
Description=Balad Alkheir Next.js Production Server
After=network.target

[Service]
Type=simple
User=balad
WorkingDirectory=/home/balad/balad-alkheir
EnvironmentFile=/home/balad/balad-alkheir/.env
ExecStart=/home/balad/.bun/bin/bun .next/standalone/server.js
Restart=on-failure
RestartSec=5
StandardOutput=journal
StandardError=journal

# الأمان
NoNewPrivileges=true
ProtectSystem=strict
ProtectHome=read-only
ReadWritePaths=/home/balad/balad-alkheir

[Install]
WantedBy=multi-user.target
```

احفظ (Ctrl+O, Enter, Ctrl+X).

### 7.2 تفعيل + تشغيل الخدمة

```bash
# إعادة تحميل systemd
sudo systemctl daemon-reload

# تفعيل التشغيل التلقائي عند الإقلاع
sudo systemctl enable balad-alkheir

# تشغيل الخدمة الآن
sudo systemctl start balad-alkheir

# التحقق من الحالة
sudo systemctl status balad-alkheir
# يجب أن يظهر "active (running)"
```

### 7.3 فحص السجلات (في أي وقت)

```bash
# السجلات المباشرة
sudo journalctl -u balad-alkheir -f

# آخر 50 سطر
sudo journalctl -u balad-alkheir -n 50

# سجلات اليوم فقط
sudo journalctl -u balad-alkheir --since today
```

---

## 🌐 الخطوة 8: إعداد Caddy (الوكيل العكسي + SSL)

### 8.1 تعديل ملف Caddyfile

```bash
sudo nano /etc/caddy/Caddyfile
```

احذف المحتوى الحالي وألصق (استبدل `baladalkheir.org` بدومينك):

```caddy
# ==========================================
# Balad Alkheir — production reverse proxy
# Caddy يحصل على شهادة SSL تلقائياً من Let's Encrypt
# ويعيد توجيه HTTP → HTTPS
# ==========================================

# الدومين الأساسي + www
baladalkheir.org, www.baladalkheir.org {
    # توجيه كل الطلبات إلى Next.js على المنفذ 3000
    reverse_proxy localhost:3000 {
        header_up Host {host}
        header_up X-Forwarded-For {remote_host}
        header_up X-Forwarded-Proto {scheme}
        header_up X-Real-IP {remote_host}
    }

    # رؤوس أمنية إضافية
    header {
        Strict-Transport-Security "max-age=63072000; includeSubDomains; preload"
        X-Content-Type-Options "nosniff"
        X-Frame-Options "DENY"
        Referrer-Policy "strict-origin-when-cross-origin"
        Permissions-Policy "camera=(), microphone=(), geolocation=(), payment=()"
    }

    # ضغط gzip
    encode gzip zstd

    # سجلات الوصول
    log {
        output file /var/log/caddy/balad-alkheir.log
        format json
    }
}
```

احفظ (Ctrl+O, Enter, Ctrl+X).

### 8.2 تحقق + إعادة تحميل Caddy

```bash
# تحقق من صحة Caddyfile
sudo caddy validate --config /etc/caddy/Caddyfile

# إعادة تحميل Caddy
sudo systemctl reload caddy

# الحالة
sudo systemctl status caddy
```

---

## 🔗 الخطوة 9: إعداد DNS + ربط الدومين

### 9.1 توجيه الدومين إلى الخادم

#### إذا كنت تستخدم Cloudflare DNS:

1. اذهب إلى **dash.cloudflare.com** → اختر دومينك
2. **DNS → Records → Add Record**
3. أضف سجلين:

| النوع | الاسم | المحتوى | Proxy status | TTL |
|------|------|---------|--------------|-----|
| **A** | `@` | `49.12.x.x` (IP خادمك) | DNS only | Auto |
| **A** | `www` | `49.12.x.x` | DNS only | Auto |

> **مهم**: اختر **"DNS only"** (المجاني الرمادي، ليس البرتقالي "Proxied") — Caddy على خادمك سيتولى SSL. إذا فعّلت Cloudflare Proxy، Caddy لن يستلم IP الحقيقي للزائر (يحتاج إعداد إضافي).

4. اضغط **Save**

#### إذا كنت تستخدم Namecheap:

1. اذهب إلى **Domain List → Manage → Advanced DNS**
2. أضف:
   - Type: **A Record**, Host: `@`, Value: `49.12.x.x`, TTL: Automatic
   - Type: **A Record**, Host: `www`, Value: `49.12.x.x`, TTL: Automatic
3. احفظ

### 9.2 انتظار انتشار DNS (5-30 دقيقة)

```bash
# من جهازك المحلي — تحقق من انتشار DNS
dig baladalkheir.org +short
# يجب أن يظهر IP خادمك بعد بضع دقائق

# أو استخدم أداة أونلاين:
# https://dnschecker.org/#A/baladalkheir.org
```

### 9.3 التحقق من SSL التلقائي

بمجرد أن ينتشر DNS، Caddy سيطلب شهادة SSL تلقائياً من Let's Encrypt. تحقق:

```bash
# سجلات Caddy (ابحث عن "certificate obtained")
sudo journalctl -u caddy -f | grep -i certificate
```

في غضون 1-2 دقيقة سترى:
```
certificate obtained successfully identifier=baladalkheir.org
```

### 9.4 الاختبار النهائي

من متصفحك:

```
https://baladalkheir.org
```

يجب أن يفتح الموقع العام بقفل HTTPS أخضر في شريط العنوان. 🎉

---

## 🔐 الخطوة 10: الوصول إلى لوحة التحكم + تأمينها

### 10.1 الدخول إلى لوحة التحكم

لوحة التحكم تعمل على المسار السري (موجود في `.env`):

```
https://baladalkheir.org/panel-af709629fba4/login
```

(استبدل `/panel-af709629fba4` بقيمة `ADMIN_SECRET_PATH` من ملف `.env` على خادمك)

> **⚠️ مهم**: هذا الرابط سري — لا تشاركه. أي شخص يفتح `/admin` المتوقع يرى صفحة 404 (الحماية من الاكتشاف).

### 10.2 بيانات الدخول الافتراضية

```
المستخدم: admin
كلمة المرور: admin123
رمز PIN: 123456
```

### 10.3 خطوات التأمين الإلزامية بعد أول دخول:

> **🔒 حماية إلزامية على مستوى الخادم (جديد v12)**: عند تسجيل الدخول
> بكلمة المرور الافتراضية، يرفض النظام **أي** عملية إدارية (قراءة
> البيانات أو تعديلها) حتى تغيّر كلمة المرور — سيُوجَّه تلقائياً إلى
> صفحة التغيير الخاصة، وبعد التغيير تُفتح كل الوظائف فوراً. المسار
> `/admin` وواجهات `/api/admin/*` تُخفى تماماً عن الزوّار بدون جلسة
> صالحة (حتى مع كوكيز مزيفة).

1. **تغيير كلمة المرور** (إلزامي — تُفتح اللوحة بعده مباشرة):
   - بعد أول دخول سيُوجَّه تلقائياً إلى صفحة **التغيير الإلزامي**
     (أو يدوياً: **الإعدادات → الأمان → تغيير كلمة المرور**)
   - أدخل كلمة المرور الحالية (admin123) + الجديدة (12+ حرف،
     أحرف + أرقام + رموز)

2. **تغيير رمز PIN** (يُطلب قبل العمليات الحساسة):
   - اذهب إلى: **الإعدادات → الأمان → تغيير PIN**
   - أدخل PIN جديد من **6 أرقام** (ممنوع: 123456, 111111, 987654, 121212)
   - النظام يرفض PINs الضعيفة تلقائياً

3. **تفعيل المصادقة الثنائية (2FA)** (موصى به بشدة):
   - اذهب إلى: **الإعدادات → الأمان → تفعيل 2FA**
   - امسح رمز QR بتطبيق Google Authenticator / Authy
   - أدخل الرمز المُولّد + احفظ أكواد النسخ الاحتياطي في مكان آمن

4. **حفظ المسار السري**:
   - احفظ `ADMIN_SECRET_PATH` في مدير كلمات مرور (Bitwarden, 1Password)
   - إذا أردت تغييره: عدّل `.env` على الخادم + أعد تشغيل الخدمة:
     ```bash
     sudo systemctl restart balad-alkheir
     ```

### 10.4 إنشاء حسابات إدارية إضافية

من **المسؤولون → إضافة مسؤول**:
- أنشئ حساباً لكل فرد في الفريق
- عيّن **الدور** (محرر، مدير محتوى، مدير عام) — الصلاحيات محددة تلقائياً
- لا تستخدم حساب `admin` الرئيسي للعمل اليومي

---

## 🔄 الخطوة 11: النسخ الاحتياطي + الصيانة

### 11.1 نسخ احتياطي يومي (Cron)

```bash
# إنشاء سكربت النسخ الاحتياطي
mkdir -p ~/backups
nano ~/backup.sh
```

ألصق:

```bash
#!/bin/bash
set -e
DATE=$(date +%Y%m%d_%H%M%S)
BACKUP_DIR=~/backups
mkdir -p $BACKUP_DIR

# نسخ قاعدة البيانات + مجلد public/uploads (صور المتبرعين)
cd ~/balad-alkheir
tar -czf $BACKUP_DIR/balad-alkheir-$DATE.tar.gz \
    db/custom.db \
    public/uploads/ \
    .env

# حذف النسخ الأقدم من 30 يوم
find $BACKUP_DIR -name "balad-alkheir-*.tar.gz" -mtime +30 -delete

echo "Backup done: $BACKUP_DIR/balad-alkheir-$DATE.tar.gz"
```

اجعله قابلاً للتنفيذ + جدوله:

```bash
chmod +x ~/backup.sh

# تشغيل يومياً 3 صباحاً
crontab -e
# ألصق السطر التالي:
0 3 * * * /home/balad/backup.sh >> /home/balad/backup.log 2>&1
```

### 11.2 النسخ الاحتياطي خارج الموقع (Off-site) — موصى به

للحماية من فشل الخادم، ارفع النسخ إلى **Backblaze B2** أو **AWS S3**:

```bash
# تثبيت rclone (أداة مزامنة التخزين السحابي)
curl https://rclone.org/install.sh | sudo bash
rclone config  # أضف حساب B2/S3

# إضافة للنسخ الاحتياطي
echo "rclone copy ~/backups remote:balad-alkheir-backups/" >> ~/backup.sh
```

### 11.3 مراقبة الأداء

```bash
# استخدام الموارد (CPU, RAM, disk)
htop

# مساحة القرص
df -h

# حالة الخدمة
sudo systemctl status balad-alkheir

# سجلات الأخطاء
sudo journalctl -u balad-alkheir -p err --since "1 hour ago"
```

### 11.4 تحديث المشروع (عند إصدار جديد)

```bash
cd ~/balad-alkheir

# 1. نسخة احتياطية قبل التحديث
~/backup.sh

# 2. إيقاف الخدمة
sudo systemctl stop balad-alkheir
# ملاحظة (v13): الإيقاف أصبح "رشيقاً" — عند استلام SIGTERM يوقف النظام
# مجدول الصيانة تلقائياً، يغلق اتصال قاعدة البيانات نظيفاً، و يمنح
# الطلبات الجارية نافذة 5 ثوانٍ لإكمالها قبل الخروج (لا يُقطع شيء في المنتصف).

# 3. رفع النسخة الجديدة (استبدل الملفات)
# (ارفع ZIP جديد + فك الضغط فوق المجلد الحالي، أو rsync)

# 4. تثبيت التبعيات الجديدة
bun install

# 5. بناء الإنتاج
bun run build

# 6. إعادة تشغيل الخدمة
sudo systemctl start balad-alkheir

# 7. التحقق
sudo systemctl status balad-alkheir
curl -sS http://localhost:3000/ | head -5
```

---

## 🆘 الخطوة 12: استكشاف الأخطاء + الدعم

### المشاكل الشائعة + حلولها:

| المشكلة | السبب المحتمل | الحل |
|---------|--------------|------|
| الموقع لا يفتح (502 Bad Gateway) | خدمة Next.js متوقفة | `sudo systemctl status balad-alkheir` + `sudo systemctl start balad-alkheir` |
| SSL لا يعمل | DNS لم ينتشر بعد | انتظر 5-30 دقيقة، تحقق: `dig domain.com +short` |
| لوحة التحكم تظهر 404 | مسار سري خاطئ | تحقق من `.env`: `cat .env \| grep ADMIN_SECRET_PATH` |
| "PIN_MUST_CHANGE" عند الحذف | لم تغير PIN الافتراضي | اذهب للإعدادات → الأمان → تغيير PIN |
| رفع الصور يعطي خطأ | ذاكرة غير كافية لـ sharp | زود ذاكرة VPS أو قلل `MAX_PROOF_IMAGE_BYTES` |
| 2FA لا يقبل الرمز | توقيت الخادم غير متزامن | `sudo apt install ntp && sudo systemctl enable ntp` |

### فحص سجلات الأخطاء:

```bash
# سجلات Next.js (الأخطاء فقط)
sudo journalctl -u balad-alkheir -p err -f

# سجلات Caddy (طلبات + SSL)
sudo journalctl -u caddy -f

# سجلات النظام
sudo journalctl -xe
```

### إعادة التشغيل الكامل:

```bash
# إعادة تشغيل كل من Next.js + Caddy
sudo systemctl restart balad-alkheir
sudo systemctl reload caddy
```

---

## ✅ قائمة التحقق النهائية (Pre-launch Checklist)

قبل الإعلان عن الموقع، تأكد:

- [ ] **DNS**: `dig baladalkheir.org +short` يظهر IP خادمك
- [ ] **SSL**: `https://baladalkheir.org` يفتح بقفل أخضر
- [ ] **HTTP → HTTPS**: `http://` يعيد التوجيه لـ `https://`
- [ ] **www → apex**: `www.baladalkheir.org` يعيد التوجيه لـ `baladalkheir.org`
- [ ] **الموقع العام**: الصفحة الرئيسية، التبرع، المدونة، المعرض — كلها تعمل
- [ ] **لوحة التحكم**: المسار السري يعمل (ولكن `/admin` يعطي 404)
- [ ] **تسجيل الدخول**: admin/admin123 يعمل (ثم تغيير كلمة المرور **إلزامي خدمياً**)
- [ ] **PIN مُغيّر**: لم تعد تستخدم 123456
- [ ] **2FA مُفعّل**: حسابك محمي بالمصادقة الثنائية
- [ ] **نموذج التبرع**: إرسال إثبات ينجح (جرّب بنفسك)
- [ ] **النسخ الاحتياطي**: سكربت `~/backup.sh` يعمل + مجدول في cron
- [ ] **النسخ الاحتياطي شامل الآن**: التصدير من **الإعدادات → البيانات**
      يشمل إثباتات التبرع (السجل المالي) والمكاتب والألبومات — جرّب
      استيراد نسخة على بيئة تجريبية للتأكد.
- [ ] **الصيانة التلقائية**: التنظيف الدوري (جلسات منتهية، إشعارات
      مقروءة، سلة المحذوفات بعد 30 يوماً) يعمل تلقائياً كل 6 ساعات —
      يمكنك ضبط الفترة عبر `MAINTENANCE_INTERVAL_HOURS` في `.env`
- [ ] **الجدار الناري**: UFW مفعّل (OpenSSH + 80 + 443 فقط)
- [ ] **تحديثات النظام**: `sudo apt update && sudo apt upgrade -y` تم

---

## 📞 الدعم + الموارد

- **دليل الاستخدام داخل اللوحة**: اضغط "دليل الاستخدام" في القائمة الجانبية للوحة التحكم
- **تقرير الأمان الكامل**: `SECURITY-AUDIT-REPORT.md` داخل ملف ZIP
- **سجل العمل**: `worklog.md` (16 مهمة موثقة)
- **مشاكل تقنية**: راجع `sudo journalctl -u balad-alkheir -f` أولاً

---

## 📊 التكلفة الإجمالية المتوقعة

| البند | التكلفة |
|------|---------|
| VPS Hetzner CX22 (4GB RAM) | $4.50/شهر |
| الدومين .org (Cloudflare) | $10/سنة |
| DNS + CDN (Cloudflare) | مجاني |
| SSL (Let's Encrypt) | مجاني |
| **الإجمالي السنوي** | **~$64/سنة** (~5,300 جنيه سوداني) |

---

🎉 **تهانينا!** موقع بلد الخير الآن يعمل أونلاين على `https://baladalkheir.org` + لوحة التحكم على المسار السري. المتبرعون يستطيعون التبرع + إرسال الإثباتات، والإدارة تستطيع إدارة كل شيء من اللوحة.

---

## 🌩️ النشر على منصة Vercel (vercel.com)

> **قسم تكميلي**: يشرح تشغيل المشروع نفسه على منصة Vercel — أسرع طريقة
> لرؤية الموقع أونلاين، وخيار قوي للموقع العام. لكن المنصة **Serverless**
> وتختلف معمارياً عن VPS الموصوف في الخطوات 1–12 أعلاه. اقرأ القسم
> التالي بعناية قبل اختيار مسارك.

### 1) نظرة عامة ومتى تختار Vercel

**Vercel** هي منصة استضافة Serverless من الشركة المطوّرة لـ Next.js
نفسها: تربط مستودع GitHub، وتبني وتنشر تلقائياً مع كل `git push`، مع
HTTPS وCDN عالمي وشهادات تلقائية — كل ذلك بدون خادم تديره أو تصونه.

هذه مناسبة تماماً **للموقع العام** (سرعة عالمية، تحديث فوري). لكن هذا
التطبيق **متكامل (Full-Stack)** وليس موقعاً ثابتاً: قاعدة بياناته SQLite
ملف محلي (`db/custom.db`)، وصوره ووسائطه تُكتب على القرص
(`public/uploads/`)، وعدادات حمايته (تحديد المعدل وقفل المحاولات) في
ذاكرة العملية. هذه الثلاثة تتصرف بشكل مختلف على Vercel:

#### الفرق المعماري الأول: نظام ملفات مؤقت (Ephemeral Filesystem)

على VPS (الطريقة أعلاه) الملفات دائمة: `db/custom.db` و
`public/uploads/` يعيشان بين إعادة التشغيل والنسخ الاحتياطي. على Vercel
يعمل كل نشر (Deployment) داخل نظام ملفات للقراءة والكتابة **يُمحى
بالكامل** مع كل نشر جديد أو تمدد أفقي — أي ملف كُتب وقت التشغيل (صف
قاعدة بيانات جديد، صورة مرفوعة) يختفي، وتعود نسخة الملفات كما كانت في
المستودع.

#### الفرق المعماري الثاني: عزل النسخ (Serverless Isolates)

بدلاً من عملية واحدة طويلة العمر تشغّلها عبر systemd، ينفّذ الكود في
نسخ (Instances) متعددة قصيرة العمر، قد تعمل في مناطق مختلفة في نفس
اللحظة. الذاكرة الداخلية **غير مشتركة** بين النسخ: عدادات تحديد المعدل
ومحاولات الدخول الفاشلة تُحسب لكل نسخة على حدة (الحماية تضعف ولا
تختفي). كذلك المجدول الدوري للصيانة (يعمل كل 6 ساعات عبر
`src/instrumentation.ts`) مصمم لعملية طويلة العمر — على Serverless لا
يوجد عمر طويل أصلاً.

#### الفرق المعماري الثالث: حد حجم جسم الطلب (~4.5MB)

دوال Vercel Serverless ترفض أي طلب HTTP بحجم يتجاوز **حوالي 4.5MB**
قبل أن يصل إلى التطبيق إطلاقاً. بينما مسارات الرفع في هذا التطبيق
صُممت لما هو أكبر بكثير: فيديو حتى 250MB (MAX_VIDEO_SIZE)، صور الوسائط
حتى 10MB (MAX_IMAGE_SIZE)، وإثباتات المتبرعين حتى 5MB. على Vercel كل
ما يتجاوز الحد يفشل بخطأ **413** من المنصة نفسها قبل فحص حدود التطبيق.

> **الخلاصة العملية**:
> - للتجربة والعرض → **الطريقة الأولى** أدناه (~10 دقائق).
> - للإنتاج الكامل على Vercel → **الطريقة الثانية** (تغييران مقصودان).
> - للنظام الكامل كما هو دون أي تعديل للكود → **VPS + Caddy** (الخطوات
>   1–12 أعلاه) — وهي الطريقة الموصى بها رسمياً.

---

### 2) الطريقة الأولى (الأسرع — تشغيل كامل مع قيود)

> **الهدف**: تشغيل كامل للموقع العام + لوحة التحكم خلال دقائق، ببيانات
> تجريبية **مؤقتة**. مناسبة للتجربة والعرض والتعريف بالنظام —
> **غير مناسبة لبيانات إنتاج حقيقية** (القيود مرقّمة في 2.6).

#### 2.1 رفع الكود إلى مستودع GitHub

من مجلد المشروع على جهازك:

```bash
cd balad-alkheir

# 1) تأكد أن الأسرار لن تُرفع:
cat .gitignore
# .env* مستثنى بالفعل — ملف .env لا يدخل المستودع أبداً.
git status

# 2) مهم: مفتاح توقيع manifest الأمان .integrity-key لا يجب أن
#    يدخل المستودع — على Vercel سنستخدم متغير البيئة
#    INTEGRITY_SIGNING_KEY بدلاً منه (انظر 2.3):
echo ".integrity-key" >> .gitignore

# 3) استبعد مخرجات التسليم الكبيرة وملفات WAL العابرة قبل الالتزام
#    (لا داعي لدخولها GitHub ولا أن تبنيها Vercel):
#    download/  و  upload/  و  public/*.zip  و  db/custom.db-wal  و  db/custom.db-shm

# 4) إن كان WAL غير فارغ، ادمجه في ملف القاعدة أولاً ثم احذف ملفيه:
bun run db:push
rm -f db/custom.db-wal db/custom.db-shm

git add -A
git commit -m "Balad Alkheir — ready for Vercel"
git remote add origin https://github.com/<اسم-حسابك>/balad-alkheir.git
git push -u origin main
```

ملاحظتان:

- ملف قاعدة البيانات `db/custom.db` **يدخل المستودع عمداً** — هو ما
  يجعل أول نشر يعمل ببيانات جاهزة (seeded).
- إن كان المستودع خاصاً (Private) فلا مشكلة — Vercel يصل إليه عبر
  صلاحية GitHub التي تمنحها له عند الاستيراد.

#### 2.2 إنشاء المشروع في Vercel

1. اذهب إلى **https://vercel.com** وسجّل الدخول عبر **Continue with
   GitHub** (أو أنشئ حساباً ثم اربط GitHub من الإعدادات).
2. من لوحة التحكم: **Add New → Project**.
3. اختر مستودع `balad-alkheir` ثم **Import**.
4. يكتشف Vercel الإطار تلقائياً (**Framework Preset: Next.js**) — لا
   تغيّر شيء في Root Directory.
5. قبل الضغط على Deploy، افتح **Build & Output Settings** واضبط:
   - **Install Command**: `bun install`
   - **Build Command**: `bun run build`
     (بدلاً من الافتراضي `next build` — السبب في 2.4)
6. أضف متغيرات البيئة أولاً (التالي)، ثم اضغط **Deploy** — أو انشر
   الآن وأضفها ثم **Redeploy**.

#### 2.3 متغيرات البيئة (Environment Variables)

من: **Project → Settings → Environment Variables** — أضف واحداً
واحداً (بـ Production وPreview معاً):

| المتغير | القيمة | ملاحظات |
|---------|--------|---------|
| `DATABASE_URL` | `file:../db/custom.db` | نفس قيمة `.env` في المشروع (المسار نسبي إلى مجلد `prisma/`) |
| `PIN_TOKEN_SECRET` | ناتج `openssl rand -hex 32` | سر رموز PIN |
| `TWO_FACTOR_ENCRYPTION_KEY` | ناتج `openssl rand -hex 32` (قيمة مختلفة) | سر تشفير أسرار 2FA |
| `SESSION_TOKEN_KEY` | ناتج `openssl rand -hex 32` (قيمة مختلفة) | سر توقيع رموز الجلسات |
| `ADMIN_SECRET_PATH` | مثل `/panel-a3f8c92e41d7` | المسار السري للوحة التحكم |
| `TRUST_XFF_DEPTH` | `1` | **إلزامي على Vercel** — انظر أدناه |
| `MAINTENANCE_SCHEDULER` | `off` | موصى به على Serverless |
| `INTEGRITY_SIGNING_KEY` | ناتج `openssl rand -hex 32` | مفتاح توقيع manifest الأمان — انظر أدناه |

توليد القيم السرية (كرّرها لكل قيمة على حدة):

```bash
openssl rand -hex 32

# ولمسار لوحة تحكم عشوائي:
echo "/panel-$(openssl rand -hex 6)"
```

شرح المتغيرات الحساسة:

- **`DATABASE_URL`** — القيمة نفسها الموجودة في `.env` عند تسليم
  المشروع. ⚠️ على Vercel ملف القاعدة **مؤقت**: لكل نسخة من الدالة
  نسختها من الملف، وكل نشر جديد (Redeploy) يستبدل الملف بنسخة
  المستودع الأصلية. أي بيانات أُنشئت من اللوحة (منشورات، إثباتات
  تبرع، حسابات، إعدادات) **تُفقد مع كل نشر جديد** ومع التمدد لمناطق
  أخرى. هذه الطريقة **للتجربة والعرض فقط — ليست بيانات إنتاج**.
- **الأسرار الثلاثة** (`PIN_TOKEN_SECRET`,
  `TWO_FACTOR_ENCRYPTION_KEY`, `SESSION_TOKEN_KEY`) — ولّد قيماً
  جديدة 256-بت لكل واحد (لا تعِد استخدام قيم بيئة التطوير).
- **`ADMIN_SECRET_PATH`** — لوحة التحكم لن تُفتح إلا عبر
  `https://<project>.vercel.app/panel-<random>/login`؛ أي زائر
  للمسار المتوقع `/admin` يرى صفحة 404 مقنّعة بالتصميم نفسه.
- **`TRUST_XFF_DEPTH=1`** — **إلزامي على Vercel**: الطلب يمر عبر طبقة
  بروكسي واحدة تُلحق عنوان الزائر الحقيقي في ترويسة `X-Forwarded-For`.
  دالة `getClientIP()` في `src/lib/security.ts` لا تثق إلا بعمق
  بروكسي مضبوط صراحة (التعليق التوثيقي في الملف: "depth 1 = one
  trusted proxy in front of the app, e.g. Vercel" — تُقرأ من مدخل
  البروكسي المُلحق من جهة اليمين). بدونها تصبح عدادات تحديد المعدل
  وقفل المحاولات وقائمة IP المسموح مرتبطة بعنوان بروكسي واحد
  للجميع. (وإن مرّرت الموقع عبر Cloudflare Proxy إضافية فاضبطها
  `2`.)
- **`MAINTENANCE_SCHEDULER=off`** — موصى به: المجدول الدوري
  (تنظيف الجلسات المنتهية وسلة المحذوفات كل 6 ساعات) مصمم لعملية
  طويلة العمر؛ على Serverless لا معنى له. (بقية متغيرات الصيانة
  الاختيارية مثل `MAINTENANCE_INTERVAL_HOURS` و
  `TRASH_RETENTION_DAYS` تصبح غير ذات تأثير عند إيقاف المجدول.)
- **`INTEGRITY_SIGNING_KEY`** — مولّد manifest الأمان
  (`scripts/generate-integrity-manifest.ts` — يعمل عبر خطاف
  `prebuild`) والمتحقق وقت التشغيل
  (`src/lib/integrity-verifier.ts`) يقرآن نفس متغير البيئة هذا.
  على VPS يكفي ملف `.integrity-key` المحلي؛ على Vercel الملف لا
  يصل إلى وقت التشغيل، لذا ثبّت المفتاح كمتغير بيئة (متاح لبناء
  التشغيل معاً) حتى ينجح التحقق ويبقى النظام خارج الإغلاق الأمني
  (503).

> **ملاحظة تقنية (تضمين ملفات وقت التشغيل):** المتحقق يعيد حساب هاش
> ملفات المصدر المحمية وقت التشغيل من جذر المشروع، وPrisma يفتح
> `db/custom.db`. حزم دوال Vercel تتتبع الملفات المستخدمة تلقائياً وقد
> لا تشمل هذه المسارات. إن ظهر بعد النشر خطأ "Database connection
> error" أو 503، أضف إلى `next.config.ts`:
>
> ```ts
> outputFileTracingIncludes: {
>   "/**": [
>     "./.next/integrity-manifest.json",
>     "./db/custom.db",
>     "./src/lib/*.ts",
>     "./src/lib/services/*.ts",
>     "./src/proxy.ts",
>     "./src/app/api/admin/upload/route.ts",
>   ],
> },
> ```

#### 2.4 البناء وPrisma

- **Vercel يبني مشروعات Next.js عبر أمر البناء الافتراضي `next
  build`**. خطاف `prebuild` في `package.json` — الذي يولّد **manifest
  الأمان الموقّع** `.next/integrity-manifest.json` قبل البناء — يرتبط
  بأمر `bun run build`. لهذا ضبطنا Build Command إلى `bun run build`
  في 2.2 ليُشغَّل الخطاف تلقائياً. بعد أول بناء، تحقق من سجل البناء
  (Deployment Logs) أن خطوة توليد الـ manifest ظهرت قبل `next build`.
- **Prisma**: عند تثبيت التبعيات (`bun install`) تشغّل حزمة
  `@prisma/client` خطاف postinstall الذي يولّد عميل Prisma تلقائياً —
  لا خطوة يدوية مطلوبة عادةً.
- إن فشل البناء بسبب Prisma (عميل غير مولّد)، غيّر Build Command إلى:

  ```
  bun run db:generate && bun run build
  ```

  أو أضف سطر `"postinstall": "prisma generate"` إلى `scripts` في
  `package.json`.
- أوامر `cp` داخل سكربت البناء (نسخ مخرجات standalone) لا تضر شيئاً
  على Vercel — المنصة تنشر بطريقتها الخاصة وتتجاهل تلك النسخ.

#### 2.5 أول تشغيل + الدخول إلى لوحة التحكم

1. راقب سجل النشر حتى يظهر **"Deployment ready"**.
2. افتح `https://<project>.vercel.app` — الموقع العام يعمل (الصفحة
   الرئيسية، التبرع، المدونة، المعرض).
3. لوحة التحكم على المسار السري فقط:

   ```
   https://<project>.vercel.app/panel-<random>/login
   ```

   (اجمع عنوان المشروع + قيمة `ADMIN_SECRET_PATH` + `/login`).
   المسار `/admin` التقليدي يعطي 404 — هذا سلوك مقصود.
4. سجّل الدخول ببيانات التسليم الافتراضية:

   ```
   المستخدم: admin
   كلمة المرور: admin123
   رمز PIN: 123456
   ```

5. ⚠️ **التدوير الإلزامي**: بمجرد الدخول بكلمة المرور الافتراضية يرفض
   النظام أي عملية إدارية ويوجّهك تلقائياً إلى صفحة تغيير كلمة المرور
   (سياسة صارمة: 10–128 حرفاً بأحرف كبيرة وصغيرة ورقم ورمز). بعد
   التغيير تنفتح كل الوظائف، ثم غيّر PIN وفعّل 2FA من
   **الإعدادات → الأمان** — كما في الخطوة 10 أعلاه.
6. جرّب رفع صورة صغيرة (أقل من 4MB) من **الوسائط** — يعمل ✅، لكن
   تذكّر أنها ستختفي مع النشر التالي (القيد 2).

#### 2.6 القيود الصريحة (اقرأها قبل الاعتماد على هذه الطريقة)

1. **بيانات SQLite تُصفَّر مع كل نشر وتمدد**: القاعدة ملف داخل حزمة
   مؤقتة — كل Redeploy يستعيدها من المستودع. **للعرض والتجربة فقط،
   ليست بيانات إنتاج.**
2. **الرفع إلى `public/uploads` مؤقت**: الصور والفيديوهات التي ترفعها
   اللوحة أو المتبرعون تُكتب على القرص المحلي للنسخة — تختفي بعد كل
   نشر، وقد تختلف بين النسخ في نفس اللحظة.
3. **حد جسم الطلب ~4.5MB**: مسار رفع الفيديو (المصمم حتى 250MB)
   سيفشل بخطأ 413 على Vercel، والصور الأكبر من ~4.5MB مرفوضة أيضاً
   (رغم أن حد التطبيق نفسه 10MB لوسائط اللوحة و5MB لإثباتات
   المتبرعين — المنصة ترفض قبل وصول الطلب).
4. **عدادات تحديد المعدل والقفل في الذاكرة هي لكل نسخة**: الحماية
   تعمل لكن أضعف على Serverless (المحاولات الموزّعة على عدة نسخ لا
   تُجمع في عدّاد واحد).
5. **الجلسات وقائمة IP المسموح تعمل كالمعتاد ✅**: كلاهما مخزّن في
   قاعدة البيانات (جدولا `AdminSession` و`IpWhitelist`) لا في
   الذاكرة، فلا يتأثران بالعزل.

---

### 3) الطريقة الثانية (الإنتاجية على Vercel)

تغييران مقصودان يجعلان التطبيق جاهزاً للإنتاج بالكامل على Vercel:
**قاعدة بيانات مُستضافة** + **تخزين كائنات للملفات**. بعد هذين
التغييرين تختفي القيود 1 و2 و3 أعلاه.

#### 3.1 قاعدة البيانات → Postgres مُستضاف (Neon أو Supabase)

1. أنشئ قاعدة بيانات على **Neon** (neon.tech — الموصى بها، خطة
   مجانية سخية وبلا خادم تديره) أو **Supabase** (supabase.com).
2. انسخ **Connection string** من لوحة المزود — من النمط:

   ```
   postgresql://user:password@host/dbname?sslmode=require
   ```

3. عدّل `prisma/schema.prisma` (محرك القاعدة فقط):

   ```prisma
   datasource db {
     provider = "postgresql"   // كانت "sqlite"
     url      = env("DATABASE_URL")
   }
   ```

4. حدّث `DATABASE_URL` في Vercel (وفي `.env` على جهازك) إلى سلسلة
   الاتصال أعلاه.
5. **قبل النشر**، من جهازك المحلي أنشئ الجداول في القاعدة السحابية:

   ```bash
   bunx prisma db push
   ```

   النشر الأول بدون هذه الخطوة سيعمل لكن كل صفحة ستقرأ من قاعدة
   فارغة.
6. **نقل بياناتك القائمة من SQLite**: لا يوجد ترحيل تلقائي بين
   المحركين — استخدم ميزة التصدير/الاستيراد المدمجة في اللوحة
   (**الإعدادات → البيانات → تصدير** من النسخة القديمة، ثم استيراد
   الملف في النسخة الجديدة)؛ التصدير يشمل إثباتات التبرع والمكاتب
   والألبومات وكل المحتوى.

> ⚠️ لا تعد استخدام `file:../db/custom.db` بعد التحول — قيمة واحدة
> صحيحة: سلسلة Postgres.

#### 3.2 الرفع → تخزين كائنات (Cloudflare R2 / AWS S3 / Cloudinary)

- أنشئ Bucket على **Cloudflare R2** (بلا رسوم خروج — ممتاز للوسائط)
  أو **AWS S3** أو **Cloudinary**.
- **التعديل المطلوب في الكود** — مسارا الرفع الحاليان يكتبان على
  القرص المحلي عبر `writeFile`:
  - `src/app/api/admin/upload/route.ts` — وسائط اللوحة (بعد فحص
    البصمات وإعادة ترميز sharp يكتب إلى `public/uploads/…` ويعيد
    المسار `/uploads/…`).
  - `src/app/api/donations/proof/route.ts` — إثباتات المتبرعين (نفس
    النمط إلى `public/uploads/images`).

  استبدل كل `writeFile` بعميل التخزين (مثل `@aws-sdk/client-s3` —
  متوافق مع R2 مباشرة) وأعد رابط CDN العام المطلق
  (`https://…`) بدل المسار النسبي — خط أنابيب الفحص وإعادة الترميز
  (sharp) يبقى كما هو قبله.
- **الباقي يتبع تلقائياً ✅**: مدقق روابط الوسائط في `src/lib/security.ts`
  (`sanitizeMediaUrl`) يقبل الروابط المطلقة `https://` في حقول
  الوسائط والأغلفة، ومكوّنات العرض تعرض الروابط الخارجية كما هي (قائمة
  `remotePatterns` في `next.config.ts` فارغة عمداً لأسباب أمنية،
  والروابط الخارجية تُعرض مباشرة) — فلا حاجة لتعديل بقية التطبيق.

#### 3.3 ما يبقى كما هو

أبقِ المتغيرات التالية من الطريقة الأولى بدون تغيير:

- `TRUST_XFF_DEPTH=1` (قراءة IP الحقيقي عبر بروكسي Vercel)
- `ADMIN_SECRET_PATH` (المسار السري)
- الأسرار الثلاثة (`PIN_TOKEN_SECRET` / `TWO_FACTOR_ENCRYPTION_KEY` /
  `SESSION_TOKEN_KEY`)
- `INTEGRITY_SIGNING_KEY` (توقيع manifest الأمان)
- `MAINTENANCE_SCHEDULER=off` (يبقى موصى به — انظر 3.4)

#### 3.4 الصيانة الدورية (Retention) على Serverless

التنظيف التلقائي (جلسات منتهية، إشعارات مقروءة، سلة المحذوفات بعد 30
يوماً) يحتاج مشغلاً خارج عمر الدالة القصير. أمامك خياران:

1. **الأسهل (بدون كود)**: شغّل التنظيف يدوياً من اللوحة عند الحاجة —
   نفس ما يفعله المسؤول على VPS مع فارق التكرار.
2. **Vercel Cron Jobs**: ميزة مجدولة تضرب نقطة نهاية على فترة
   منتظمة. انتبه أن نقطة التنظيف `/api/admin/activity/retention`
   **محمية بمصادقة مدير النظام** (`requireSuperAdmin`) — الاستدعاء
   المجرد من Cron سيرفض. تفعيلها الآلي (بدون جلسة مسؤول) يتطلب
   تعديلاً صغيراً في الكود (قبول ترويسة سرّية للـ Cron) — قرار يعود
   لمطوّر التطبيق، والخيار 1 يغني عنه عملياً.

> **النتيجة**: مع Postgres مُستضاف + تخزين كائنات للوسائط، يصبح
> التطبيق **جاهزاً للإنتاج بالكامل على Vercel** — بيانات دائمة مشتركة
> بين كل النسخ والمناطق، ووسائط دائمة على CDN، والحماية (الجلسات،
> قائمة IP، المسار السري، 2FA) تعمل كما صُممت.

---

### 4) مقارنة سريعة: Vercel مقابل VPS (الطريقة الموصى بها رسمياً)

| المعيار | Vercel (Serverless) | VPS + Caddy (الخطوات 1–12 أعلاه) |
|---------|---------------------|----------------------------------|
| **التكلفة** | مجاني للتجربة؛ خطة Pro عند النمو (~$20/شهر) — مع Postgres/تخزين خارجيين في الطريقة الإنتاجية | Hetzner CX22 ~$4.5/شهر + دومين ~$10/سنة (~$64/سنة إجمالاً) |
| **بقاء البيانات** | يتطلب Postgres + تخزين كائنات خارجيين (الطريقة الثانية) — وإلا مؤقت يُصفَّر مع كل نشر | ✅ دائم افتراضياً: SQLite محلية + نسخ احتياطي بملف واحد |
| **رفع الملفات الكبيرة** | ✗ حد ~4.5MB لجسم الطلب — مسار الفيديو 250MB غير ممكن | ✅ حتى 300MB للرفع المجمّع كما صُمم المسار |
| **التحكم** | محدود: لا systemd ولا Caddy ولا ضبط جدار ناري أو منافذ | ✅ كامل: المنافذ، السجلات، التحديثات، نقاط التراجع |
| **الصيانة** | ✅ شبه معدومة — المنصة تتولى البناء والنشر والشهادات | تحتاج متابعة دورية (تحديثات apt، مراقبة، نسخ احتياطي مجدول) |

**التوصية:**

- **للموقع العام فقط** أو تجربة سريعة أو عرض للجهات الممولة → **Vercel
  ممتاز** (الطريقة الأولى للعرض، الثانية للإنتاج).
- **للنظام الكامل** — قاعدة بيانات + رفع وسائط + مجدول صيانة طويل
  العمر + بلا حد لحجم الرفع → **VPS + ملف Caddyfile المرفق**
  (الطريقة الموصوفة تفصيلاً في الخطوات 1–12 من هذا الدليل). فهي تحافظ
  على SQLite المحلية والرفع المحلي والمجدول الدوري كما صُمم التطبيق،
  وبتكلفة سنوية أقل من اشتراك Pro.

---

### 5) أسئلة شائعة

**س: لماذا تختفي البيانات بعد كل نشر على Vercel؟**
ج: لأن نظام الملفات هناك مؤقت — قاعدة SQLite ملف (`db/custom.db`)
داخل حزمة كل نشر، وكل Redeploy يستبدله بنسخة المستودع الأصلية.
هذا سلوك المنصة لا خطأ في التطبيق. الحل الدائم: الطريقة الثانية
(Postgres مُستضاف مثل Neon/Supabase).

**س: لماذا فشل رفع صورة أو فيديو كبير؟**
ج: دوال Vercel Serverless ترفض أجسام الطلبات الأكبر من ~4.5MB بخطأ
**413** قبل وصول الطلب للتطبيق — رغم أن التطبيق نفسه يسمح بأكبر من
ذلك (10MB لصور الوسائط، 5MB لإثباتات المتبرعين، 250MB للفيديو).
للوسائط الكبيرة: VPS (بلا حد)، أو تخزين كائنات مع رفع مباشر من
المتصفح إلى Bucket.

**س: كيف أصل إلى لوحة التحكم على Vercel؟**
ج: عبر المسار السري فقط: عنوان المشروع + قيمة `ADMIN_SECRET_PATH`
+ `/login` — مثال:
`https://balad-alkheir.vercel.app/panel-a3f8c92e41d7/login`.
المسار المتوقع `/admin` يعطي صفحة 404 مقنّعة — بالتصميم. احتفظ
بالمسار في مدير كلمات المرور.

**س: هل المسار السري للوحة التحكم (stealth admin path) يعمل على Vercel؟**
ج: نعم ✅ — الحماية مبنية داخل التطبيق نفسه في `src/proxy.ts`
(طبقة الوكيل في Next.js 16)، لا تعتمد على Caddy أو الخادم، فتعمل
كما هي على Vercel وVPS سواء.

**س: كيف أضيف نطاقاً مخصصاً (مثل baladalkheir.org)؟**
ج: في Vercel: **Project → Settings → Domains → Add** — أدخل النطاق
(و`www`). ثم اتبع ما تعرضه اللوحة: إمّا تحويل DNS إلى Vercel DNS
(غيّر nameservers لدى مسجّل النطاق)، أو أضف سجلات A/ALIAS/CNAME
بالقيم المعروضة. تصدر شهادة HTTPS تلقائياً خلال دقائق. أبقِ
`TRUST_XFF_DEPTH=1` (بروكسي Vercel طبقة واحدة)؛ وإن أضفت Cloudflare
Proxy فوقه فاضبط القيمة `2`.

**س: الموقع يرجع 503 أو "Database connection error" بعد النشر — ما السبب؟**
ج: غالباً بوابة الأمان: المتحقق `src/lib/integrity-verifier.ts`
يعيد حساب هاش ملفات المصدر المحمية وقت التشغيل ويقارنها بـ manifest
موقّع — إن لم يتوفر المفتاح أو الملفات في حزمة الدالة يدخل النظام
إغلاقاً أمنياً fail-closed. الحل: ثبّت `INTEGRITY_SIGNING_KEY` كمتغير
بيئة (القيمة نفسها وقت البناء والتشغيل)، وتأكد من تضمين الملفات عبر
`outputFileTracingIncludes` (الملاحظة التقنية في 2.3)، ثم Redeploy.

---

> **خلاصة القسم**: Vercel = أسرع طريق للموقع العام أونلاين، ويصل
> للإنتاجية الكاملة مع Postgres + تخزين كائنات (الطريقة الثانية).
> للنظام الكامل بلا تعديلات: VPS + Caddy كما في الخطوات 1–12 —
> **وهي التوصية الرسمية لهذا المشروع**.
